import v8 from 'node:v8';
import { runInNewContext } from 'node:vm';
import { describe, expect, test } from 'vitest';
import { SETTLE_RADIUS } from '../../src/core/constants';
import { colKey, colKeyCx, colKeyCz, inSimDisc } from '../../src/core/coords';
import { MEDIUM } from '../../src/core/params/graphicsPresets';
import { STAGE_BONUS, streamScore } from '../../src/core/streamScore';
import {
  FAILED_FATAL, FREES_PER_FRAME, MESH_REMOVALS_PER_FRAME, PROTO_FREES_PER_FRAME, createCoordinator, createCoordinatorCounts, phaseName,
  progressFraction, worldJobsOf,
  type Coordinator, type CoordinatorCounts, type CoordinatorJobs, type JobOutcome, type ReadThrough, type StreamCamera,
  type StreamEvent, type StreamSink, type StreamStore,
} from '../../src/engine/coordinator';
import { KEEP_VOXELS_EXTRA, M_D, M_KEEP_MESH, M_KEEP_VOXELS, M_L, M_MESH, M_T, membershipTable, stageOffsets, type Stage } from '../../src/engine/rings';
import { createSimClient, SimFailed, type SimWorkerLike } from '../../src/engine/simClient';
import { createThrottle, type Throttle } from '../../src/engine/throttle';
import { JobCancelled, StoreCorruptError, StoreFullError, WorkerFailed, type ColumnDone, type WorkerPool } from '../../src/engine/workerPool';
import { writeFinalHeightmaps } from '../../src/gen/pipeline/finalHeightmaps';
import { centreSection, createLightScratch, DEFAULT_LIGHT_TABLES, lightRegion } from '../../src/light/initial';
import { createMeshScratch, meshColumnPayload, type ColumnMeshPayload } from '../../src/mesh/column';
import { createMaterialSystem } from '../../src/render/materials/index';
import { createSectionRenderer } from '../../src/render/sectionRenderer';
import { createFlatColorArray } from '../../src/render/textureArray';
import { createDiffStore } from '../../src/sim/diffStore';
import { applyEdits, createEditScratch } from '../../src/sim/edits';
import { WATER_SOURCE } from '../../src/world/blocks/fluid';
import { AIR, GLASS, ICE, STONE, TORCH } from '../../src/world/blocks/index';
import type { ColumnDiff } from '../../src/world/store/api';
import { SECTIONS } from '../../src/world/store/columnTable';
import { lightIndex } from '../../src/world/store/padded';
import { StoreCorrupt } from '../../src/world/store/pool';
import { createStore, type VoxelStore } from '../../src/world/store/store';
import { createSimApplyGate, createSimDisc, simHoldSet } from '../../src/ui/world/worldPage';
import { fakePayload } from './fixtures/payloads';
import { fakeGate, pumpAll, rowsOf } from './sectionRendererContract';

const RANK: Record<Stage, number> = { T: 1, D: 2, L: 3, MESH: 4 };
const FLAG: Record<Stage, number> = { T: M_T, D: M_D, L: M_L, MESH: M_MESH };

interface Issued { readonly stage: Stage; readonly cx: number; readonly cz: number }
interface Pending extends Issued {
  /** The versions the job read at its start (L and MESH), which a test may tamper with before it settles. */
  readonly versions: Int32Array;
  readonly resolve: () => void;
  readonly reject: (e: unknown) => void;
}

const slotOf = (cx: number, cz: number): number => (cx & 63) + 64 * (cz & 63);

/** How far a stage's job reads, in columns: D its settle window (SP7f), L and MESH their 3 × 3. */
const REACH: Record<Stage, number> = { T: 0, D: SETTLE_RADIUS, L: 1, MESH: 1 };

interface FakeOptions {
  /** N, the live workers (mutable through `fake.live`). */
  readonly workers?: number;
  /** An error to reject the job with, or null (asked once per settle). */
  readonly failOf?: (j: Issued) => unknown;
  /** Called on the recorded versions just before the job resolves. */
  readonly tamper?: (j: Issued, v: Int32Array) => void;
  /** Jobs resolve inside `run` (as replies arriving at once). */
  readonly sync?: boolean;
  readonly throttle?: Throttle;
  /** Whether the pending job at index i is running (`cancel` rejects only the others); the first one by default. */
  readonly runningOf?: (j: Issued, i: number) => boolean;
  /**
   * A T claims its record when it is issued, as `fillColumnT` does (an uncommitted record, status 0, read as absent),
   * so a rejected T leaves its record claimed, as a T whose worker died does (rulings R14).
   */
  readonly claims?: boolean;
  /** A MESH's payload, read when it is issued (as a worker reads the store when the job runs); null: the fake's own. */
  readonly payloadOf?: (cx: number, cz: number) => ColumnMeshPayload | null;
  /** The sink's `uploading` (a staged payload not yet shown, SP7c Task 45b); absent: the sink has none. */
  readonly uploading?: (cx: number, cz: number) => boolean;
}

/**
 * The world as the coordinator sees it: a store model of records (one per torus slot: the column holding it and its
 * status, 1 Proto … 3 Published; block and light versions; the proto's alive bit), fake jobs that settle on a manual
 * tick and commit into the model when they resolve, and a sink. Every issue is checked against the prerequisites (D
 * also against live protos), the record's holder, the caps (with the throttle's cap at that moment) and the columns
 * already busy; every free against the pending jobs that read the column (the pins, SP4b spec §3.5); every stage
 * against the columns the sink holds at the coordinator's epoch (staged at most once per epoch, SP4c spec §4.4) and
 * against a pending payload not resolved since (no `unstage` or remove), and every remove against the unrevealed ones.
 * The pool's generation (`fake.generation`) is the test's to move; each job resolves with the generation it was issued
 * under (SP4c spec §4.6). A T's record carries the coordinator's epoch at its issue, and every D, L and MESH is checked
 * against the epochs of the columns it reads (`REACH`; all the applied one); a MESH is a violation only for a column
 * the sink holds at the applied epoch (one showing another epoch's mesh gets its MESH: the swap). The sink keeps each held column's shown and
 * pending epochs; `unstage` answers `fake.unstageReturns` (true: the pending payload is dropped; false: it is shown).
 * An edit remesh (SP5a spec §2.6, D22) is issued past the caps, so the caps are checked on the other jobs only; a column
 * passed to `markEdited` (`fake.edited`, set by `make`) may be meshed and staged again at the same epoch, once. A sim
 * remesh (SP7c spec §5.3, D25) is issued past the caps too, and its payload (marked `sim`) may be staged again at the
 * same epoch.
 */
function fakeWorld(fo: FakeOptions = {}) {
  const fake = {
    live: fo.workers ?? 4,
    /** `epoch`: the coordinator's epoch when the record's T was issued (SP4c spec §4.4); absent for a test's own records. */
    records: new Map<number, { cx: number; cz: number; status: number; block: number; light: number; alive?: boolean; epoch?: number }>(),
    pending: [] as Pending[],
    issued: [] as Issued[],
    /** Whether each job of `issued` was issued as an edit remesh (same indices). */
    issuedEdit: [] as boolean[],
    /** Whether each job of `issued` was issued as a sim remesh (same indices; SP7c spec §5.3, D25). */
    issuedSim: [] as boolean[],
    violations: [] as string[],
    frees: [] as Array<readonly [number, number]>,
    protoFrees: [] as Array<readonly [number, number]>,
    /** The indices in `issued` of the T(protoOnly) jobs. */
    protoOnly: [] as number[],
    cancels: 0,
    stages: [] as Array<{ readonly cx: number; readonly cz: number; readonly seq: number }>,
    removes: [] as Array<readonly [number, number]>,
    /** The columns staged and not removed since (colKey). */
    revealed: new Set<number>(),
    /** The epoch each held column will show once its uploads finish, its target (colKey → epoch, SP4c spec §4.4). */
    revealedEpoch: new Map<number, number>(),
    /** The epoch of the payload the sink shows for each column and of one staged and not yet resolved (colKey → epoch). */
    shown: new Map<number, number>(),
    staged: new Map<number, number>(),
    /** The coordinator's epoch at each stage (same indices as `stages`). */
    stageEpochs: [] as number[],
    /** What `unstage` answers (true: the pending payload was dropped; false: it is already shown), moved by the test. */
    unstageReturns: (_cx: number, _cz: number): boolean => false,
    /** Reads the coordinator's epoch at a stage (`make` sets it once the coordinator exists). */
    epochNow: (): number => 1,
    /** Reads the coordinator's `regenerating` at an issue (`make` sets it once the coordinator exists). */
    regeneratingNow: (): boolean => false,
    /** The pool's generation (`jobs.generation()`), moved by the test (SP4c spec §4.2). */
    generation: 0,
    /** The generation each job of `issued` was issued under (same indices). */
    issuedGen: [] as number[],
    unstages: [] as Array<readonly [number, number]>,
    /** Every stage and remove in order, as `+colKey` and `-colKey`. */
    sinkOps: [] as number[],
    events: [] as StreamEvent[],
    /** `issued.length` when each event arrived. */
    eventIssued: [] as number[],
    /** Thrown by the next `freeColumn` (once). */
    freeThrows: null as unknown,
    /** The columns passed to `markEdited` and not staged since (colKey): each may be meshed and staged again, once. */
    edited: new Set<number>(),
    /** The payload each column was last staged with (colKey). */
    lastPayload: new Map<number, ColumnMeshPayload>(),
    /** The `onEditStaged` calls, in order. */
    editStaged: [] as Array<readonly [number, number]>,
  };
  const throttle = fo.throttle ?? createThrottle({ max: Math.max(1, fake.live - 1) });
  const statusAt = (cx: number, cz: number): number => {
    const r = fake.records.get(slotOf(cx, cz));
    return r !== undefined && r.cx === cx && r.cz === cz ? r.status : 0;
  };
  const inFlight: Record<Stage, number> = { T: 0, D: 0, L: 0, MESH: 0 };
  let total = 0;

  const store: StreamStore = {
    versionsInto(cx, cz, out) {
      for (let dz = -1; dz <= 1; dz++) {
        for (let dx = -1; dx <= 1; dx++) {
          const k = 2 * (3 * (dz + 1) + (dx + 1));
          const r = fake.records.get(slotOf(cx + dx, cz + dz));
          const held = r !== undefined && r.cx === cx + dx && r.cz === cz + dz && r.status > 0;
          out[k] = held ? r.block : -1;
          out[k + 1] = held ? r.light : -1;
        }
      }
    },
    holder(cx, cz) {
      const r = fake.records.get(slotOf(cx, cz));
      return r === undefined ? 'free' : r.cx === cx && r.cz === cz ? 'self' : 'other';
    },
    freeColumn(cx, cz) {
      if (fake.freeThrows !== null) { const e = fake.freeThrows; fake.freeThrows = null; throw e; }
      const r = fake.records.get(slotOf(cx, cz));
      if (r === undefined || r.cx !== cx || r.cz !== cz) return;
      const reader = fake.pending.find((p) => (p.cx === cx && p.cz === cz) || (p.stage !== 'T' && Math.abs(p.cx - cx) <= REACH[p.stage] && Math.abs(p.cz - cz) <= REACH[p.stage]));
      if (reader !== undefined) violations(`(${cx}, ${cz}) freed under ${reader.stage} at (${reader.cx}, ${reader.cz})`);
      fake.records.delete(slotOf(cx, cz));
      fake.frees.push([cx, cz]);
    },
    freeProto(cx, cz) {
      const r = fake.records.get(slotOf(cx, cz));
      if (r === undefined || r.cx !== cx || r.cz !== cz) { violations(`freeProto of the absent (${cx}, ${cz})`); return; }
      if (r.status < 2) violations(`freeProto of (${cx}, ${cz}) at status ${r.status}`);
      if (r.alive === false) violations(`freeProto of (${cx}, ${cz}) twice`);
      const reader = fake.pending.find((p) => (p.cx === cx && p.cz === cz) || (p.stage === 'D' && Math.abs(p.cx - cx) <= REACH.D && Math.abs(p.cz - cz) <= REACH.D));
      if (reader !== undefined) violations(`proto of (${cx}, ${cz}) freed under ${reader.stage} at (${reader.cx}, ${reader.cz})`);
      r.alive = false;
      fake.protoFrees.push([cx, cz]);
    },
  };
  const aliveAt = (cx: number, cz: number): boolean => {
    const r = fake.records.get(slotOf(cx, cz));
    return r !== undefined && r.cx === cx && r.cz === cz && r.alive !== false;
  };

  const commit = (stage: Stage, cx: number, cz: number, protoOnly: boolean, epoch: number): void => {
    const s = slotOf(cx, cz);
    if (protoOnly) fake.records.get(s)!.alive = true;
    else if (stage === 'T') fake.records.set(s, { cx, cz, status: 1, block: 1, light: 0, alive: true, epoch });
    else if (stage === 'D') { const r = fake.records.get(s)!; r.status = 2; r.block++; }
    else if (stage === 'L') { const r = fake.records.get(s)!; r.status = 3; r.light++; }
  };

  const epochAt = (cx: number, cz: number): number | undefined => {
    const r = fake.records.get(slotOf(cx, cz));
    return r !== undefined && r.cx === cx && r.cz === cz ? r.epoch : undefined;
  };
  const check = (stage: Stage, cx: number, cz: number, protoOnly: boolean, epoch: number, edit: boolean, sim: boolean): void => {
    const what = `${stage} at (${cx}, ${cz})`;
    if (fake.pending.some((p) => p.cx === cx && p.cz === cz)) violations(`${what} issued for a busy column`);
    if (protoOnly) {
      if (stage !== 'T') violations(`${what} with protoOnly`);
      if (statusAt(cx, cz) < 2) violations(`T(protoOnly) at (${cx}, ${cz}) with its column at ${statusAt(cx, cz)}`);
      if (aliveAt(cx, cz)) violations(`T(protoOnly) at (${cx}, ${cz}) over a live proto`);
    } else if (stage === 'T') {
      if (store.holder(cx, cz) !== 'free') violations(`${what} issued with its record held (SlotBusy)`);
    } else {
      const need = RANK[stage] - 1;
      if (statusAt(cx, cz) !== need) violations(`${what} issued with its column at ${statusAt(cx, cz)}`);
      const r = REACH[stage];
      for (let dz = -r; dz <= r; dz++) {
        for (let dx = -r; dx <= r; dx++) {
          if (statusAt(cx + dx, cz + dz) < need) violations(`${what} before (${cx + dx}, ${cz + dz}) reached ${need}`);
          if (stage === 'D' && !aliveAt(cx + dx, cz + dz)) violations(`${what} with no live proto at (${cx + dx}, ${cz + dz})`);
          // Every column the job reads generated under the applied epoch (SP4c spec §4.4).
          const e = epochAt(cx + dx, cz + dz);
          if (e !== undefined && e !== epoch) violations(`${what} at epoch ${epoch} with (${cx + dx}, ${cz + dz}) at epoch ${e}`);
        }
      }
      // A column the sink holds at the applied epoch needs no MESH; one showing another epoch's mesh gets one (the swap).
      // An edited column is meshed again at the same epoch (SP5a spec §2.6), and so is one the sim changed (SP7c §5.3).
      const k = colKey(cx, cz);
      if (stage === 'MESH' && fake.revealed.has(k) && fake.revealedEpoch.get(k) === epoch && !fake.edited.has(k) && !sim) violations(`${what} issued for a column held at epoch ${epoch}`);
    }
    if (edit && stage !== 'MESH') violations(`${what} issued as an edit`);
    if (sim && stage !== 'MESH') violations(`${what} issued as a sim remesh`);
    // An edit remesh is issued past the caps (SP5a spec §2.6), counted in them, so the other jobs still yield to it; a
    // sim remesh too (SP7c spec §5.3).
    if (edit || sim) return;
    // Each cap is checked when a job it bounds is issued (a cap that drops, as N does, binds the next such issue).
    const N = fake.live;
    // While the world regenerates (SP6a, Task 48e lever b), T, D and L may take the idle MESH slot: one more, at most N.
    const boost = fake.regeneratingNow();
    const genCap = boost ? Math.min(N, throttle.cap() + 1) : throttle.cap();
    if (stage !== 'MESH' && inFlight.T + inFlight.D + inFlight.L > genCap) violations(`${inFlight.T + inFlight.D + inFlight.L} T + D + L in flight above genCap ${genCap}`);
    if (stage === 'T' && inFlight.T > (boost ? N : Math.max(1, N - 1))) violations(`${inFlight.T} T in flight`);
    if (stage === 'MESH' && inFlight.MESH > N) violations(`${inFlight.MESH} MESH in flight`);
    if (total > N) violations(`${total} jobs in flight`);
  };
  const violations = (v: string): void => { fake.violations.push(v); };

  const outcome = (stage: Stage, cx: number, cz: number, versions: Int32Array, generation: number, read: ColumnMeshPayload | null, sim: boolean): JobOutcome => {
    const v = stage === 'L' || stage === 'MESH' ? versions : null;
    // A sim remesh's own payload is marked, so the sink may stage it again at the same epoch (SP7c spec §5.3).
    const payload = stage === 'MESH' ? (read ?? ({ cx, cz, versions: v, ...(sim ? { sim } : {}) } as unknown as ColumnMeshPayload)) : null;
    return { versions: v, payload, generation };
  };

  const jobs: CoordinatorJobs = {
    run(stage, cx, cz, protoOnly, edit, sim = false) {
      if (protoOnly) fake.protoOnly.push(fake.issued.length);
      fake.issued.push({ stage, cx, cz });
      fake.issuedEdit.push(edit);
      fake.issuedSim.push(sim);
      const generation = fake.generation;
      fake.issuedGen.push(generation);
      inFlight[stage]++;
      total++;
      const epoch = fake.epochNow();
      check(stage, cx, cz, protoOnly, epoch, edit, sim);
      if (fo.claims === true && stage === 'T' && !protoOnly) fake.records.set(slotOf(cx, cz), { cx, cz, status: 0, block: 1, light: 0 });
      const versions = new Int32Array(18);
      store.versionsInto(cx, cz, versions);
      const read = stage === 'MESH' ? fo.payloadOf?.(cx, cz) ?? null : null;
      return new Promise<JobOutcome>((resolve, reject) => {
        const done = () => { inFlight[stage]--; total--; };
        const p: Pending = {
          stage, cx, cz, versions,
          resolve: () => {
            done();
            fo.tamper?.({ stage, cx, cz }, versions);
            commit(stage, cx, cz, protoOnly, epoch);
            resolve(outcome(stage, cx, cz, versions, generation, read, sim));
          },
          reject: (e) => { done(); reject(e); },
        };
        if (fo.sync === true) p.resolve();
        else fake.pending.push(p);
      });
    },
    cancel(pred) {
      fake.cancels++;
      // The running jobs (the first pending one by default) finish; the others are queued and leave with JobCancelled.
      const running = fo.runningOf ?? ((_: Issued, i: number) => i === 0);
      const keep: Pending[] = [];
      fake.pending.forEach((p, i) => {
        if (!running(p, i) && pred(p.stage, p.cx, p.cz)) p.reject(new JobCancelled());
        else keep.push(p);
      });
      fake.pending.splice(0, fake.pending.length, ...keep);
    },
    liveWorkers: () => fake.live,
    generation: () => fake.generation,
  };
  const sink: StreamSink = {
    stage(p, seq) {
      // Staged at most once per epoch (SP4c spec §4.4): a stage over a column held at the same epoch, with no remove
      // since, is a violation; over a column held at another epoch it is the swap.
      const k = colKey(p.cx, p.cz);
      const epoch = fake.epochNow();
      // An edited column is restaged once at the same epoch (SP5a spec §2.6): the renderers replace a pending payload. So
      // is a sim remesh's payload (SP7c spec §5.3).
      const edited = fake.edited.delete(k) || (p as { readonly sim?: boolean }).sim === true;
      if (!edited && fake.revealed.has(k) && fake.revealedEpoch.get(k) === epoch) violations(`(${p.cx}, ${p.cz}) staged again at epoch ${epoch} while held (D16)`);
      // A payload staged and not resolved since (no unstage, no remove) is still pending: staging over it would leave
      // the column with two pending seqs (SP4c spec §4.4: `stage` only with `stagedEpoch` 0).
      if (!edited && fake.staged.has(k)) violations(`(${p.cx}, ${p.cz}) staged at epoch ${epoch} over a pending payload of epoch ${fake.staged.get(k)}`);
      fake.lastPayload.set(k, p);
      fake.revealed.add(k);
      fake.revealedEpoch.set(k, epoch);
      fake.staged.set(k, epoch);
      fake.stages.push({ cx: p.cx, cz: p.cz, seq });
      fake.stageEpochs.push(epoch);
      fake.sinkOps.push(k + 1);
    },
    unstage(cx, cz) {
      fake.unstages.push([cx, cz]);
      const k = colKey(cx, cz);
      const pending = fake.staged.get(k);
      if (!fake.revealed.has(k) || pending === undefined) {
        violations(`unstage of (${cx}, ${cz}) with no pending payload`);
        return false;
      }
      fake.staged.delete(k);
      const dropped = fake.unstageReturns(cx, cz);
      if (!dropped) {
        // Already shown: the target stays.
        fake.shown.set(k, pending);
        return false;
      }
      const shown = fake.shown.get(k);
      if (shown === undefined) {
        // A first reveal dropped: the sink holds nothing for the column any more.
        fake.revealed.delete(k);
        fake.revealedEpoch.delete(k);
      } else {
        fake.revealedEpoch.set(k, shown);
      }
      return true;
    },
    remove(cx, cz) {
      if (!fake.revealed.delete(colKey(cx, cz))) violations(`remove of the unstaged (${cx}, ${cz})`);
      fake.revealedEpoch.delete(colKey(cx, cz));
      fake.shown.delete(colKey(cx, cz));
      fake.staged.delete(colKey(cx, cz));
      fake.removes.push([cx, cz]);
      fake.sinkOps.push(-(colKey(cx, cz) + 1));
    },
    ...(fo.uploading === undefined ? {} : { uploading: fo.uploading }),
  };
  /** Settles the pending job at index i (FIFO by default). */
  const settle = (i = 0): void => {
    const p = fake.pending.splice(i, 1)[0]!;
    const fail = fo.failOf?.(p) ?? null;
    if (fail !== null) p.reject(fail);
    else p.resolve();
  };
  return { fake, store, jobs, sink, throttle, settle };
}

type World = ReturnType<typeof fakeWorld>;

interface MakeOptions extends FakeOptions {
  readonly rd?: number;
  readonly rdMax?: number;
  readonly strict?: boolean;
  readonly retainAllProtos?: boolean;
  /** The first configure's epoch (SP4c spec §4.10; the page's is 1). */
  readonly epoch?: number;
  /** The coordinator's jobs over the fake world's (an adapter between them); the fake's own by default. */
  readonly jobsOf?: (inner: CoordinatorJobs) => CoordinatorJobs;
  /** The coordinator's clock (SP7c: the sim ring's throttle); `performance.now` by default. */
  readonly now?: () => number;
  /** Each sim MESH issued (SP7c spec §12.3, L15's remesh rate). */
  readonly onSimIssue?: (cx: number, cz: number, nowMs: number) => void;
  /** The coordinator's sink over the fake world's (an adapter, or a real section renderer's); the fake's own by default. */
  readonly sinkOf?: (inner: StreamSink) => StreamSink;
}

function make(mo: MakeOptions = {}): { w: World; c: Coordinator } {
  const w = fakeWorld(mo);
  const inner = createCoordinator({
    jobs: mo.jobsOf?.(w.jobs) ?? w.jobs, store: w.store, sink: mo.sinkOf?.(w.sink) ?? w.sink, throttle: w.throttle, rd: mo.rd ?? 4, rdMax: mo.rdMax ?? 16,
    retainAllProtos: mo.retainAllProtos ?? true, strict: mo.strict ?? false,
    generation: w.fake.generation, epoch: mo.epoch ?? 1,
    onEvent: (e) => { w.fake.events.push(e); w.fake.eventIssued.push(w.fake.issued.length); },
    onEditStaged: (cx, cz) => { w.fake.editStaged.push([cx, cz]); },
    now: mo.now,
    onSimIssue: mo.onSimIssue,
  });
  // The fake reads the coordinator's epoch (`counts().epoch`) at every issue and stage; only `apply` moves it, so it is
  // read once after each `apply` rather than counted over the 4,096 slots per job.
  const counts = createCoordinatorCounts();
  let epoch = inner.counts(counts).epoch;
  w.fake.epochNow = () => epoch;
  w.fake.regeneratingNow = () => inner.regenerating;
  const c: Coordinator = {
    ...inner,
    get regenerating() { return inner.regenerating; },
    apply(a) {
      inner.apply(a);
      epoch = inner.counts(counts).epoch;
    },
    markEdited(keys) {
      for (let i = 0; i < keys.length; i++) w.fake.edited.add(keys[i]!);
      inner.markEdited(keys);
    },
    requestRemesh(cx, cz) {
      // A static remesh queued (SP7b spec §4.5) is meshed and staged again at the same epoch, once, as an edit's is; one
      // absorbed by a MESH in flight adds nothing.
      const k = colKey(cx, cz);
      const had = w.fake.edited.has(k);
      if (!w.fake.pending.some((p) => p.stage === 'MESH' && p.cx === cx && p.cz === cz)) w.fake.edited.add(k);
      const queued = inner.requestRemesh(cx, cz);
      if (!queued && !had) w.fake.edited.delete(k);
      return queued;
    },
  };
  return { w, c };
}

/** The camera at the centre of column (cx, cz). */
const cam = (cx: number, cz: number, yawDeg = 0): StreamCamera => ({ x: cx * 16 + 8, z: cz * 16 + 8, yawDeg });

const flush = () => new Promise<void>((r) => setImmediate(r));

/** A small LCG for a reproducible settle order. */
function lcg(seed: number) {
  let s = seed >>> 0;
  return (n: number) => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s % n; };
}

/** Settles every pending job (and the ones they lead to) in FIFO or LCG order. */
async function settleAll(w: World, order: 'fifo' | number = 'fifo'): Promise<void> {
  const pick = order === 'fifo' ? () => 0 : lcg(order);
  await flush();
  while (w.fake.pending.length > 0) {
    w.settle(pick(w.fake.pending.length));
    await flush();
  }
}

/** One update at `at`, then every job settled. */
async function fill(w: World, c: Coordinator, at: StreamCamera, order: 'fifo' | number = 'fifo'): Promise<void> {
  c.update(at);
  await settleAll(w, order);
}

const perStage = (log: readonly Issued[]): Record<Stage, number> => {
  const n: Record<Stage, number> = { T: 0, D: 0, L: 0, MESH: 0 };
  for (const j of log) n[j.stage]++;
  return n;
};

const read = (c: Coordinator): CoordinatorCounts => c.counts(createCoordinatorCounts());

/** Whether (cx, cz) lies in `stage`'s set around (ccx, ccz) at rd. */
function inSet(stage: Stage, cx: number, cz: number, ccx: number, ccz: number, rd: number): boolean {
  const R = rd + KEEP_VOXELS_EXTRA;
  const dx = cx - ccx;
  const dz = cz - ccz;
  if (Math.abs(dx) > R || Math.abs(dz) > R) return false;
  return (membershipTable(rd)[(dz + R) * (2 * R + 1) + dx + R]! & FLAG[stage]) !== 0;
}

describe('createCoordinator: validation (SP4b spec §3.13, §7.6)', () => {
  test('rd is validated before anything else: rd 3, 17 with rdMax 16, 4.5 and rdMax 26 throw RangeError', () => {
    const touched: string[] = [];
    const jobs: CoordinatorJobs = {
      run: () => { touched.push('run'); return Promise.reject(new Error('run')); },
      cancel: () => { touched.push('cancel'); },
      liveWorkers: () => { touched.push('liveWorkers'); return 4; },
      generation: () => { touched.push('generation'); return 0; },
    };
    const store: StreamStore = {
      versionsInto: () => { touched.push('versionsInto'); },
      holder: () => { touched.push('holder'); return 'free'; },
      freeColumn: () => { touched.push('freeColumn'); },
      freeProto: () => { touched.push('freeProto'); },
    };
    const sink: StreamSink = {
      stage: () => { touched.push('stage'); }, unstage: () => { touched.push('unstage'); return false; }, remove: () => { touched.push('remove'); },
    };
    const throttle = createThrottle({ max: 3 });
    const at = (rd: number, rdMax: number) => () => createCoordinator({
      jobs, store, sink, throttle, rd, rdMax, retainAllProtos: true, strict: true, generation: 0, epoch: 1, onEvent: () => { touched.push('onEvent'); },
    });
    for (const [rd, rdMax] of [[3, 16], [17, 16], [4.5, 16], [12, 26], [Number.NaN, 16], [4, 3.5]] as const) expect(at(rd, rdMax), `rd ${rd}, rdMax ${rdMax}`).toThrow(RangeError);
    expect(touched).toEqual([]);
    expect(at(16, 16)).not.toThrow();
    expect(at(4, 25)).not.toThrow();
    expect(touched).toEqual([]);
  });
});

describe('createCoordinator: the fill (SP4b spec §3.1-§3.3, §3.6, §3.11)', () => {
  test('a fill at RD 4 around (0, 0) issues exactly 277 T, 157 D, 109 L and 69 MESH and stages 69 payloads; at RD 12, 953 / 705 / 593 / 489', async () => {
    for (const [rd, want, order] of [[4, { T: 277, D: 157, L: 109, MESH: 69 }, 'fifo'], [12, { T: 953, D: 705, L: 593, MESH: 489 }, 2026]] as const) {
      const { w, c } = make({ rd });
      expect(c.firstFill()).toBe(false);
      await fill(w, c, cam(0, 0), order);
      expect(w.fake.violations).toEqual([]);
      expect(perStage(w.fake.issued)).toEqual(want);
      expect(w.fake.stages.length).toBe(want.MESH);
      expect(new Set(w.fake.stages.map((s) => colKey(s.cx, s.cz))).size).toBe(want.MESH);
      expect(w.fake.stages.every((s) => s.seq === 0)).toBe(true);
      const n = read(c);
      for (const st of ['T', 'D', 'L', 'MESH'] as const) expect(n[st]).toEqual({ needed: want[st], done: want[st], inFlight: 0, queued: 0 });
      expect([n.dropped, n.failed, n.rd, n.genCap]).toEqual([0, 0, rd, 3]);
      expect(c.firstFill()).toBe(true);
      expect(w.fake.events).toEqual([]);
    }
  });

  test('the first job is the T of the lowest score (the view term ahead of the centre); MESH at the centre is issued before any T at distance 13', async () => {
    // Spec §3.3's score puts the columns just ahead below the centre's 0 (at yaw 0: (±1, −2) score √5 − 6/√5 ≈ −0.447),
    // so SP4a's "first job is T at the centre" no longer holds; every T is issued in (score, colKey) order.
    const { w, c } = make({ rd: 12 });
    await fill(w, c, cam(3, -2), 5);
    expect(w.fake.violations).toEqual([]);
    const log = w.fake.issued;
    const keyOf = (j: Issued) => streamScore(j.cx - 3, j.cz + 2, 0, -1, STAGE_BONUS.T);
    const ts = log.filter((j) => j.stage === 'T');
    expect(ts[0]).toEqual({ stage: 'T', cx: 2, cz: -4 });
    for (let i = 1; i < ts.length; i++) {
      const [a, b] = [ts[i - 1]!, ts[i]!];
      expect(keyOf(b) > keyOf(a) || (keyOf(b) === keyOf(a) && colKey(b.cx, b.cz) > colKey(a.cx, a.cz)), `T ${i}`).toBe(true);
    }
    // Among the four columns at distance 3 on the axes, the one straight ahead (−z at yaw 0) comes first.
    const at3 = [[3, -5], [6, -2], [3, 1], [0, -2]].map(([x, z]) => ts.findIndex((j) => j.cx === x && j.cz === z));
    expect(Math.min(...at3)).toBe(at3[0]);
    const meshCentre = log.findIndex((j) => j.stage === 'MESH' && j.cx === 3 && j.cz === -2);
    const farT = log.findIndex((j) => j.stage === 'T' && Math.hypot(j.cx - 3, j.cz + 2) >= 13);
    expect(meshCentre).toBeGreaterThanOrEqual(0);
    expect(farT).toBeGreaterThan(meshCentre);
  });

  test('the view term: at yaw 90 with columns (4, 0) and (−4, 0) both T-eligible, (4, 0) is issued first; (−3, 0) after (4, 0)', async () => {
    const { w, c } = make({ rd: 8 });
    await fill(w, c, cam(0, 0, 90));
    const t = (x: number) => w.fake.issued.findIndex((j) => j.stage === 'T' && j.cx === x && j.cz === 0);
    expect(t(4)).toBeGreaterThanOrEqual(0);
    expect(t(4)).toBeLessThan(t(-3));
    expect(t(-3)).toBeLessThan(t(-4));
    expect(read(c).yawDeg).toBe(90);
  });

  test('the cross-stage tie-break: an L at d 3 (score 2.0) and a T at d 2 (score 2.0) tie, broken by colKey (§7.6 hand-over)', async () => {
    // Only the 7 × 7 that L at (lx, 0) needs (its 3 × 3 at D, each D's 5 × 5 at T) is free to claim; every other record
    // of the T set, the d-2 column (tx, 0) included, is held by a far column. The cap is held at 0 when the last D
    // settles, so the L waits in its heap; then (tx, 0) is freed, a turn rebuilds the heaps, and the cap opens: the next
    // job is the smaller colKey's. The turn faces away from the L (d 3 takes the view term, d 2 does not), so they tie.
    for (const [lx, tx, first] of [[3, -2, 'T'], [-3, 2, 'L']] as const) {
      let cap = 3;
      const stub: Throttle = { push() {}, cap: () => cap, setMax() {}, max: 3 };
      const { w, c } = make({ rd: 4, throttle: stub });
      const x0 = lx > 0 ? 0 : -6;
      const turn = lx > 0 ? 225 : 135;
      const [fx, fz] = [Math.sin((turn * Math.PI) / 180), -Math.cos((turn * Math.PI) / 180)];
      for (const [dx, dz] of stageOffsets(4).T) {
        if (dx >= x0 && dx <= x0 + 6 && dz >= -3 && dz <= 3) continue;
        w.fake.records.set(slotOf(dx, dz), { cx: dx + 64, cz: dz, status: 1, block: 1, light: 0 });
      }
      c.update(cam(0, 0, 180));
      let dSettled = 0;
      await flush();
      while (w.fake.pending.length > 0) {
        if (w.fake.pending[0]!.stage === 'D' && dSettled++ === 8) cap = 0;
        w.settle();
        await flush();
      }
      expect(perStage(w.fake.issued)).toEqual({ T: 49, D: 9, L: 0, MESH: 0 });
      expect(read(c).L.queued).toBe(1);
      w.fake.records.delete(slotOf(tx, 0));
      c.update(cam(0, 0, turn));
      expect(read(c).T.queued).toBe(1);
      expect(w.fake.issued.length).toBe(58);
      cap = 1;
      c.update(cam(0, 0, turn));
      expect(streamScore(lx, 0, fx, fz, STAGE_BONUS.L)).toBe(streamScore(tx, 0, fx, fz, STAGE_BONUS.T));
      expect(w.fake.issued[58]).toEqual(first === 'T' ? { stage: 'T', cx: tx, cz: 0 } : { stage: 'L', cx: lx, cz: 0 });
    }
  });

  test('D is never issued before its 5 × 5 are at Proto, L before Decorated, MESH before Published (an invariant at every issue)', async () => {
    for (const [workers, order] of [[2, 'fifo'], [4, 7], [6, 12345]] as const) {
      const { w, c } = make({ rd: 8, workers });
      await fill(w, c, cam(-20, 9, 135), order);
      expect(w.fake.violations).toEqual([]);
      expect(c.firstFill()).toBe(true);
    }
  });

  test('D waits for the whole settle window: with every proto of (0, 0)\'s 5 × 5 in but (2, 0)\'s, its D is not issued; when that T lands, it is', async () => {
    const isLast = (p: Issued): boolean => p.stage === 'T' && p.cx === 2 && p.cz === 0;
    const { w, c } = make({ rd: 4 });
    c.update(cam(0, 0));
    await flush();
    for (let i = 0; (i = w.fake.pending.findIndex((p) => !isLast(p))) >= 0;) { w.settle(i); await flush(); }
    expect(w.fake.pending.map((p) => [p.stage, p.cx, p.cz])).toEqual([['T', 2, 0]]);
    for (let dz = -2; dz <= 2; dz++) {
      for (let dx = -2; dx <= 2; dx++) {
        const status = w.fake.records.get(slotOf(dx, dz))?.status ?? 0;
        if (dx === 2 && dz === 0) expect(status).toBe(0);
        else expect(status, `(${dx}, ${dz})`).toBeGreaterThanOrEqual(1);
      }
    }
    expect(issuedOf(w, 'D', 0, 0)).toBe(0);
    await settleAll(w);
    expect(issuedOf(w, 'D', 0, 0)).toBe(1);
    expect(w.fake.violations).toEqual([]);
    expect(c.firstFill()).toBe(true);
  });

  test('caps: never more than genCap T + D + L, max(1, N − 1) T, N MESH, N in total', async () => {
    for (const [workers, order] of [[1, 'fifo'], [2, 3], [3, 'fifo'], [5, 99], [6, 'fifo']] as const) {
      const { w, c } = make({ rd: 6, workers });
      await fill(w, c, cam(0, 0), order);
      expect(w.fake.violations, `N ${workers}`).toEqual([]);
      expect(c.firstFill()).toBe(true);
    }
    // A throttle dropped to 2 under N = 6 holds T + D + L at 2 while MESH may take the rest.
    const throttle = createThrottle({ max: 5 });
    for (let i = 0; i < 60 * 3; i++) throttle.push(30, true, 4.167);
    expect(throttle.cap()).toBe(2);
    const { w, c } = make({ rd: 6, workers: 6, throttle });
    let maxGen = 0;
    c.update(cam(0, 0));
    await flush();
    const pick = lcg(11);
    while (w.fake.pending.length > 0) {
      maxGen = Math.max(maxGen, w.fake.pending.filter((p) => p.stage !== 'MESH').length);
      w.settle(pick(w.fake.pending.length));
      await flush();
    }
    expect(w.fake.violations).toEqual([]);
    expect(maxGen).toBe(2);
    expect(read(c).genCap).toBe(2);
  });

  test('the refill (SP6a, Task 48e lever b): while the world regenerates and no MESH job waits, T, D and L take the idle MESH slot (N in flight, not N − 1); a waiting MESH finds T + D + L at the unboosted cap after every settle, so it takes the next slot that frees; outside a regeneration the caps are SP4b\'s', async () => {
    let allWaits = 0;
    for (const [workers, order] of [[2, 7], [4, 'fifo'], [4, 13], [6, 1]] as const) {
      const { w, c } = make({ rd: 6, workers });
      await fill(w, c, cam(0, 0), order === 'fifo' ? 'fifo' : order);
      const at = `N ${workers}, order ${order}`;
      expect(c.regenerating, at).toBe(false);
      // The first fill never went past N − 1 T + D + L (the fake checks every issue against the unboosted caps).
      expect(w.fake.violations, at).toEqual([]);
      applyTo(w, c, 2);
      expect(c.regenerating, at).toBe(true);
      const k = createCoordinatorCounts();
      const pick = order === 'fifo' ? () => 0 : lcg(order);
      let maxGen = 0;
      let maxT = 0;
      let waits = 0;
      for (let u = 0; u < 400 && c.regenerating; u++) {
        c.update(cam(0, 0));
        await flush();
        while (w.fake.pending.length > 0) {
          const gen = w.fake.pending.filter((p) => p.stage !== 'MESH').length;
          maxGen = Math.max(maxGen, gen);
          maxT = Math.max(maxT, w.fake.pending.filter((p) => p.stage === 'T').length);
          w.settle(pick(w.fake.pending.length));
          await flush();
          // The bound: after a settle (and its pump) a waiting MESH never finds the boosted slot held.
          c.counts(k);
          if (k.MESH.queued > 0) {
            waits++;
            expect(k.T.inFlight + k.D.inFlight + k.L.inFlight, `${at}: T + D + L with a MESH waiting`).toBeLessThanOrEqual(w.throttle.cap());
          }
        }
        c.counts(k);
      }
      expect(w.fake.violations, at).toEqual([]);
      expect([k.stale, c.regenerating], `${at}: the refill done`).toEqual([0, false]);
      expect(maxGen, `${at}: T + D + L took the MESH slot`).toBe(workers);
      expect(maxT, `${at}: T took the MESH slot`).toBe(workers);
      allWaits += waits;
      // Streaming again after the refill: a crossing's new columns under SP4b's caps.
      const mark = w.fake.issued.length;
      await fill(w, c, cam(2, 0), order === 'fifo' ? 'fifo' : order);
      expect(w.fake.issued.length, `${at}: the crossing issued jobs`).toBeGreaterThan(mark);
      expect(w.fake.violations, at).toEqual([]);
    }
    // The bound was exercised: a MESH waited after some settles (all N slots busy).
    expect(allWaits).toBeGreaterThan(0);
  });

  test('the refill\'s bound where a T outranks the waiting MESH (Task 52, minors-1): the camera turning 180° at every update during the refill re-scores the heaps, so a T ahead (score d − 3) can rank below a ready MESH behind (d − 1.5); after every settle a waiting MESH still finds T + D + L at the unboosted cap, because the boost needs an empty MESH heap (dropping `heapLen[3] === 0` fails here)', async () => {
    for (const workers of [2, 3] as const) {
      const { w, c } = make({ rd: 6, workers });
      await fill(w, c, cam(0, 0, 0));
      applyTo(w, c, 2);
      const k = createCoordinatorCounts();
      let waits = 0;
      for (let u = 0; u < 2000 && c.regenerating; u++) {
        c.update(cam(0, 0, u % 2 === 0 ? 0 : 180));
        await flush();
        // Two settles per update, the oldest job first: the turn's rebuild lands between them.
        for (let i = 0; i < 2 && w.fake.pending.length > 0; i++) {
          w.settle(0);
          await flush();
          c.counts(k);
          if (k.MESH.queued === 0) continue;
          waits++;
          expect(k.T.inFlight + k.D.inFlight + k.L.inFlight, `N ${workers}, update ${u}: T + D + L with a MESH waiting`)
            .toBeLessThanOrEqual(w.throttle.cap());
        }
      }
      expect(w.fake.violations, `N ${workers}`).toEqual([]);
      expect(waits, `N ${workers}: a MESH waited`).toBeGreaterThan(0);
      expect([read(c).stale, c.regenerating], `N ${workers}: the refill done`).toEqual([0, false]);
    }
  });

  test('regenerating (SP6a, Task 48e): set by `apply`, kept while a stale MESH-set column has a job left, cleared by the counts pass that finds none; never set by `adopt` or a crossing', async () => {
    const { w, c } = make({ rd: 4, workers: 4 });
    await fill(w, c, cam(0, 0));
    c.adopt(w.fake.generation);
    expect(c.regenerating).toBe(false);
    await fill(w, c, cam(1, 0));
    expect(c.regenerating).toBe(false);
    applyTo(w, c, 2);
    expect(c.regenerating).toBe(true);
    // A counts pass with the refill pending keeps it.
    const k = read(c);
    expect(k.stale).toBeGreaterThan(0);
    expect(c.regenerating).toBe(true);
    await settleDown(w, c, cam(1, 0), () => 0);
    expect(c.regenerating).toBe(true);
    expect(read(c).stale).toBe(0);
    expect(c.regenerating).toBe(false);
    expect(w.fake.violations).toEqual([]);
  });

  test('regenerating after a refill with a skipped column (Task 52, runtime-2): its neighbours stay stale for good, the first counts pass with no job clears it, and it stays cleared while the player moves on and world jobs run beside that stale count (the page\'s aux hold reads it)', async () => {
    const boom = new Error('INTERNAL: boom');
    let failing = false;
    const { w, c } = make({ rd: 4, failOf: (j) => (failing && j.stage === 'D' && j.cx === 1 && j.cz === 1 ? boom : null) });
    await fill(w, c, cam(0, 0));
    failing = true;
    applyTo(w, c, 2);
    expect(c.regenerating).toBe(true);
    await settleDown(w, c, cam(0, 0), () => 0);
    expect(w.fake.events).toEqual([{ kind: 'skipped', cx: 1, cz: 1 }]);
    const k = read(c);
    // The skipped column's MESH-set neighbours: stale, with no job left that would regenerate them.
    expect(k.stale).toBeGreaterThan(0);
    expect(c.regenerating).toBe(false);
    // The player moves on: new columns' jobs queue and run while that stale count stays.
    c.update(cam(1, 0));
    await flush();
    c.counts(k);
    expect(k.stale).toBeGreaterThan(0);
    expect(k.T.inFlight + k.T.queued + k.D.inFlight + k.D.queued + k.L.inFlight + k.L.queued + k.MESH.inFlight + k.MESH.queued).toBeGreaterThan(0);
    expect(c.regenerating).toBe(false);
    await settleDown(w, c, cam(1, 0), () => 0);
    expect(c.regenerating).toBe(false);
    expect(w.fake.violations).toEqual([]);
  });

  test('re-centring on a crossing: after moving one column east the sets follow and no job outside its set is issued', async () => {
    const { w, c } = make({ rd: 4 });
    await fill(w, c, cam(0, 0));
    const before = w.fake.issued.length;
    await fill(w, c, cam(1, 0));
    expect(w.fake.violations).toEqual([]);
    const after = w.fake.issued.slice(before);
    for (const j of after) expect(inSet(j.stage, j.cx, j.cz, 1, 0, 4), `${j.stage} at (${j.cx}, ${j.cz})`).toBe(true);
    const offs = stageOffsets(4);
    const fresh = (st: Stage) => offs[st].filter(([dx, dz]) => !inSet(st, dx + 1, dz, 0, 0, 4)).length;
    expect(perStage(after)).toEqual({ T: fresh('T'), D: fresh('D'), L: fresh('L'), MESH: fresh('MESH') });
    expect(fresh('MESH')).toBe(9);
    const n = read(c);
    expect([n.T.done, n.D.done, n.L.done, n.MESH.done]).toEqual([277, 157, 109, 69]);
    expect([n.cx, n.cz]).toEqual([1, 0]);
    expect(w.fake.stages.length).toBe(69 + 9);
    expect(c.firstFill()).toBe(true);
  });

  test('a turn below 30° rebuilds nothing; above 30° the forward columns come first', async () => {
    const run = async (turnTo: number) => {
      const { w, c } = make({ rd: 8, workers: 2 });
      c.update(cam(0, 0, 0));
      await flush();
      for (let i = 0; i < 30; i++) { w.settle(); await flush(); }
      const mark = w.fake.issued.length;
      c.update(cam(0, 0, turnTo));
      const yaw = read(c).yawDeg;
      await settleAll(w);
      return { log: w.fake.issued, mark, yaw };
    };
    const still = await run(0);
    const small = await run(20);
    expect(small.yaw).toBe(0);
    expect(small.log).toEqual(still.log);
    const big = await run(200);
    expect(big.yaw).toBe(200);
    // After the rebuild every T follows the new view's (score, colKey) order; before it, the old one's.
    const ordered = (log: readonly Issued[], yaw: number) => {
      const [fx, fz] = [Math.sin((yaw * Math.PI) / 180), -Math.cos((yaw * Math.PI) / 180)];
      const ts = log.filter((j) => j.stage === 'T');
      const key = (j: Issued) => streamScore(j.cx, j.cz, fx, fz, STAGE_BONUS.T);
      return ts.every((b, i) => i === 0 || key(b) > key(ts[i - 1]!) || (key(b) === key(ts[i - 1]!) && colKey(b.cx, b.cz) > colKey(ts[i - 1]!.cx, ts[i - 1]!.cz)));
    };
    expect(ordered(still.log.slice(still.mark), 0)).toBe(true);
    expect(ordered(big.log.slice(big.mark), 200)).toBe(true);
    expect(ordered(big.log.slice(big.mark), 0)).toBe(false);
    // The first T after the turn lies ahead: forward at yaw 200 is (sin 200°, −cos 200°) ≈ (−0.34, 0.94).
    const nextT = big.log.slice(big.mark).find((j) => j.stage === 'T')!;
    expect(nextT.cx * Math.sin((200 * Math.PI) / 180) - nextT.cz * Math.cos((200 * Math.PI) / 180)).toBeGreaterThan(0);
  });
});

describe('createCoordinator: intake (SP4b spec §3.6, D16)', () => {
  test('a MESH whose versions moved is dropped and requeued (dropped 1)', async () => {
    let once = true;
    const { w, c } = make({
      rd: 5,
      tamper: (j, v) => { if (j.stage === 'MESH' && j.cx === 1 && j.cz === 0 && once) { once = false; v[9] = v[9]! + 1; } },
    });
    await fill(w, c, cam(0, 0));
    expect(w.fake.violations).toEqual([]);
    expect(read(c).dropped).toBe(1);
    expect(w.fake.issued.filter((j) => j.stage === 'MESH' && j.cx === 1 && j.cz === 0).length).toBe(2);
    expect(w.fake.stages.filter((s) => s.cx === 1 && s.cz === 0).length).toBe(1);
    expect(c.firstFill()).toBe(true);
  });

  test('an L whose lightVersions moved but blockVersions did not is accepted; one whose blockVersions moved is dropped', async () => {
    const light = make({ rd: 5, tamper: (j, v) => { if (j.stage === 'L') for (let k = 1; k < 18; k += 2) v[k] = v[k]! + 7; } });
    await fill(light.w, light.c, cam(0, 0));
    expect(read(light.c).dropped).toBe(0);
    expect(light.c.firstFill()).toBe(true);
    let once = true;
    const block = make({ rd: 5, tamper: (j, v) => { if (j.stage === 'L' && j.cx === -1 && j.cz === 2 && once) { once = false; v[8] = 3; } } });
    await fill(block.w, block.c, cam(0, 0));
    expect(read(block.c).dropped).toBe(1);
    expect(block.w.fake.issued.filter((j) => j.stage === 'L' && j.cx === -1 && j.cz === 2).length).toBe(2);
    expect(block.c.firstFill()).toBe(true);
  });

  test('a MESH of an old meshSeq is dropped: its column left keepMesh and came back while it ran', async () => {
    const isK = (p: Issued) => p.stage === 'MESH' && p.cx === 4 && p.cz === 0;
    // K's MESH is running, so the crossing's cancellation leaves it to finish.
    const { w, c } = make({ rd: 4, runningOf: (j, i) => isK(j) || i === 0 });
    c.update(cam(0, 0));
    await flush();
    // Settle until K's MESH runs alone among MESH jobs (another MESH in flight could be superseded by the trip too).
    for (;;) {
      const other = w.fake.pending.findIndex((p) => p.stage === 'MESH' && !isK(p));
      if (other < 0 && w.fake.pending.some(isK)) break;
      w.settle(other >= 0 ? other : w.fake.pending.findIndex((p) => !isK(p)));
      await flush();
    }
    // (4, 0) is 6 columns from (10, 0): beyond keepMesh (RD + 1), still inside the window, so the slot keeps it.
    c.update(cam(10, 0));
    c.update(cam(0, 0));
    w.settle(w.fake.pending.findIndex(isK));
    await flush();
    expect(read(c).dropped).toBe(1);
    expect(w.fake.stages.some((s) => s.cx === 4 && s.cz === 0)).toBe(false);
    await settleAll(w);
    expect(w.fake.violations).toEqual([]);
    expect(w.fake.stages.filter((s) => s.cx === 4 && s.cz === 0)).toEqual([{ cx: 4, cz: 0, seq: 1 }]);
    expect(read(c).dropped).toBe(1);
  });

  test('a result for a column the slot no longer tracks is dropped (a T whose slot moved on: its record is freed)', async () => {
    const { w, c } = make({ rd: 4 });
    c.update(cam(0, 0));
    await flush();
    const k = w.fake.pending[0]!;
    expect(k.stage).toBe('T');
    // 64 columns east every slot's window column is 64 columns east of its old one; K is still Absent, so its slot follows.
    c.update(cam(64, 0));
    w.settle(0);
    await flush();
    expect(read(c).dropped).toBe(1);
    expect(w.fake.frees).toEqual([[k.cx, k.cz]]);
    expect(w.fake.issued.some((j) => j.stage === 'T' && j.cx === k.cx + 64 && j.cz === k.cz)).toBe(true);
    expect(w.fake.issued.some((j) => j.stage === 'D')).toBe(false);
    expect(w.fake.violations).toEqual([]);
  });

  test('a column is staged at most once per epoch: over a fill, a crossing back and forth and an LCG settle order, sink.stage is called at most once per (column, meshSeq)', async () => {
    const { w, c } = make({ rd: 6, workers: 5 });
    const pick = lcg(4242);
    await fill(w, c, cam(0, 0), 4242);
    const path = [cam(1, 0), cam(2, 1), cam(1, 0), cam(0, 0), cam(-1, 0), cam(0, 0)];
    for (const at of path) {
      c.update(at);
      await flush();
      for (let i = 0; i < 40 && w.fake.pending.length > 0; i++) { w.settle(pick(w.fake.pending.length)); await flush(); }
    }
    await settleAll(w, 77);
    // The fake's sink flags a stage of a column held at the same epoch and not removed since (D16, SP4c §4.4); (2, 1) takes (−6, 0) beyond keepMesh,
    // so a column is staged again only after its mesh unload, under the next meshSeq.
    expect(w.fake.violations).toEqual([]);
    const seen = new Set(w.fake.stages.map((s) => `${s.cx},${s.cz},${s.seq}`));
    expect(seen.size).toBe(w.fake.stages.length);
    expect(w.fake.removes.length).toBeGreaterThan(0);
    // What is revealed at the end: the MESH set around (0, 0), and nothing beyond keepMesh (RD + 1).
    for (const [dx, dz] of stageOffsets(6).MESH) expect(w.fake.revealed.has(colKey(dx, dz)), `(${dx}, ${dz})`).toBe(true);
    const keep = new Set(w.fake.stages.filter((m) => m.cx * m.cx + m.cz * m.cz <= 7.5 * 7.5).map((m) => colKey(m.cx, m.cz)));
    for (const k of w.fake.revealed) expect(keep.has(k)).toBe(true);
    expect(c.firstFill()).toBe(true);
  });

  test('firstFill is false until the last MESH column of the set is staged', async () => {
    const { w, c } = make({ rd: 4 });
    c.update(cam(5, 5));
    await flush();
    const pick = lcg(9);
    while (w.fake.pending.length > 0) {
      expect(c.firstFill()).toBe(w.fake.stages.length === 69);
      w.settle(pick(w.fake.pending.length));
      await flush();
    }
    expect(w.fake.stages.length).toBe(69);
    expect(c.firstFill()).toBe(true);
  });

  test('every settle issues the next job: with fakes that settle synchronously, a fill at RD 4 completes within one update', async () => {
    const { w, c } = make({ rd: 4, sync: true });
    c.update(cam(0, 0));
    await flush();
    expect(perStage(w.fake.issued)).toEqual({ T: 277, D: 157, L: 109, MESH: 69 });
    expect(c.firstFill()).toBe(true);
    expect(w.fake.violations).toEqual([]);
  });
});

describe('createCoordinator: dispose and strict mode (SP4b spec §3.6, D12)', () => {
  test('update after dispose is a no-op; dispose cancels queued jobs', async () => {
    const { w, c } = make({ rd: 4 });
    c.update(cam(0, 0));
    await flush();
    for (let i = 0; i < 120; i++) { w.settle(); await flush(); }
    expect(w.fake.pending.length).toBeGreaterThan(1);
    expect(w.fake.records.size).toBeGreaterThan(0);
    c.dispose();
    expect(w.fake.cancels).toBe(1);
    // The fake's first pending job is running; every other one was queued and is cancelled.
    expect(w.fake.pending.length).toBe(1);
    await flush();
    const issued = w.fake.issued.length;
    c.update(cam(0, 0));
    c.update(cam(3, 3, 90));
    expect(w.fake.issued.length).toBe(issued);
    w.settle();
    await flush();
    expect(w.fake.issued.length).toBe(issued);
    // Every column is freed once nothing reads it: the store holds no record.
    expect([...w.fake.records.values()]).toEqual([]);
    expect(w.fake.events).toEqual([]);
    c.dispose();
    expect(w.fake.cancels).toBe(1);
  });

  test('strict: one INTERNAL, one JobCancelled, one dropped MESH and liveWorkers 2 → 1 each emit fatal (stage and column in the message, the rejection as cause) with no retry and no further issue', async () => {
    const boom = new Error('INTERNAL: boom');
    const cancelled = new JobCancelled();
    const cases: Array<{ readonly name: string; readonly o: MakeOptions; readonly at?: number; readonly message: RegExp; readonly cause: unknown; readonly job?: Issued }> = [
      { name: 'INTERNAL', o: { failOf: (j) => (j.stage === 'D' && j.cx === 1 && j.cz === -1 ? boom : null) }, message: /^D at \(1, -1\) failed: INTERNAL: boom$/, cause: boom, job: { stage: 'D', cx: 1, cz: -1 } },
      { name: 'JobCancelled', o: { failOf: (j) => (j.stage === 'MESH' && j.cx === 0 && j.cz === 0 ? cancelled : null) }, message: /^MESH at \(0, 0\) failed: job cancelled$/, cause: cancelled, job: { stage: 'MESH', cx: 0, cz: 0 } },
      { name: 'dropped', o: { tamper: (j, v) => { if (j.stage === 'MESH' && j.cx === 1 && j.cz === 0) v[9] = v[9]! + 1; } }, message: /^dropped result: MESH at \(1, 0\): recorded versions/, cause: null, job: { stage: 'MESH', cx: 1, cz: 0 } },
      { name: 'liveWorkers', o: { workers: 2 }, at: 40, message: /^a worker failed: 1 of 2 workers live$/, cause: null },
    ];
    for (const k of cases) {
      const { w, c } = make({ rd: 4, strict: true, ...k.o });
      c.update(cam(0, 0));
      await flush();
      let settled = 0;
      while (w.fake.events.length === 0 && w.fake.pending.length > 0) {
        if (k.at !== undefined && settled === k.at) w.fake.live = 1;
        w.settle();
        settled++;
        await flush();
      }
      expect(w.fake.events, k.name).toEqual([{ kind: 'fatal', message: expect.stringMatching(k.message), cause: k.cause }]);
      const issued = w.fake.issued.length;
      await settleAll(w);
      c.update(cam(0, 0));
      await flush();
      expect(w.fake.issued.length, k.name).toBe(issued);
      expect(w.fake.events.length).toBe(1);
      if (k.job !== undefined) {
        const j = k.job;
        expect(w.fake.issued.filter((i) => i.stage === j.stage && i.cx === j.cx && i.cz === j.cz).length, k.name).toBe(1);
      }
      expect(c.firstFill()).toBe(false);
    }
  });

  test('not strict: a JobCancelled requeues; setStrict(true) makes the next rejection fatal', async () => {
    let n = 0;
    const { w, c } = make({ rd: 4, failOf: (j) => (j.stage === 'L' && j.cx === 0 && j.cz === 0 && n++ < 2 ? new JobCancelled() : null) });
    await fill(w, c, cam(0, 0));
    expect(w.fake.events).toEqual([]);
    expect(w.fake.issued.filter((j) => j.stage === 'L' && j.cx === 0 && j.cz === 0).length).toBe(3);
    expect(c.firstFill()).toBe(true);
    const boom = new Error('boom');
    const s = make({ rd: 4, failOf: (j) => (j.stage === 'T' && j.cx === 1 && j.cz === 1 ? boom : null) });
    s.c.setStrict(true);
    await fill(s.w, s.c, cam(0, 0));
    expect(s.w.fake.events).toEqual([{ kind: 'fatal', message: 'T at (1, 1) failed: boom', cause: boom }]);
  });
});

describe('createCoordinator: Review Focus 2-4 (SP4b plan)', () => {
  test('Review Focus 2: a turn from 355° to 5° counts 10° (no rebuild); 350° → 25° counts 35° (a rebuild); 10° → 340° counts 30° (no rebuild)', () => {
    for (const [from, to, rebuilt] of [[355, 5, false], [350, 25, true], [10, 340, false], [5, 355, false], [25, 350, true], [340, 10, false], [0, 31, true], [0, 329, true]] as const) {
      const { c } = make({ rd: 4 });
      c.update(cam(0, 0, from));
      expect(read(c).yawDeg).toBe(from);
      c.update(cam(0, 0, to));
      expect(read(c).yawDeg, `${from} → ${to}`).toBe(rebuilt ? to : from);
    }
  });

  test('Review Focus 3: a fill around column (−31,249, −31,249) at RD 4 issues 277 / 157 / 109 / 69 jobs, and a crossing one column west there classifies every slot as the same crossing around (0, 0)', async () => {
    const run = async (cx: number, cz: number) => {
      const { w, c } = make({ rd: 4 });
      await fill(w, c, cam(cx, cz, 30));
      const filled = perStage(w.fake.issued);
      await fill(w, c, cam(cx - 1, cz, 30));
      expect(w.fake.violations).toEqual([]);
      const n = read(c);
      return {
        filled,
        // The whole log relative to the first centre, and the counts relative to the last.
        log: w.fake.issued.map((j) => [j.stage, j.cx - cx, j.cz - cz]),
        stages: w.fake.stages.map((s) => [s.cx - cx, s.cz - cz, s.seq]),
        counts: { ...n, cx: n.cx - cx, cz: n.cz - cz },
      };
    };
    const far = await run(-31249, -31249);
    const zero = await run(0, 0);
    expect(far.filled).toEqual({ T: 277, D: 157, L: 109, MESH: 69 });
    expect(far.counts.cx).toBe(-1);
    expect(far).toEqual(zero);
  });

  test('Review Focus 4: rotating the yaw by 45° every frame for 200 frames while jobs settle in LCG order never issues a job for a busy column nor the same (stage, column) twice before it settles; the fill completes', async () => {
    const { w, c } = make({ rd: 6, workers: 4 });
    const pick = lcg(31337);
    let yaw = 0;
    let frames = 0;
    while (frames < 200 || !c.firstFill()) {
      c.update(cam(0, 0, yaw));
      yaw = (yaw + 45) % 360;
      for (let i = pick(4); i > 0 && w.fake.pending.length > 0; i--) w.settle(pick(w.fake.pending.length));
      await flush();
      frames++;
      expect(frames).toBeLessThan(5000);
    }
    expect(w.fake.violations).toEqual([]);
    expect(w.fake.stages.length).toBe(stageOffsets(6).MESH.length);
    expect(perStage(w.fake.issued)).toEqual({ T: stageOffsets(6).T.length, D: stageOffsets(6).D.length, L: stageOffsets(6).L.length, MESH: stageOffsets(6).MESH.length });
  });
});

/** Counts the removes, frees and proto frees since the previous call. */
function deltas(w: World) {
  let r = w.fake.removes.length;
  let f = w.fake.frees.length;
  let p = w.fake.protoFrees.length;
  return () => {
    const out = { removes: w.fake.removes.length - r, frees: w.fake.frees.length - f, protoFrees: w.fake.protoFrees.length - p };
    r = w.fake.removes.length;
    f = w.fake.frees.length;
    p = w.fake.protoFrees.length;
    return out;
  };
}

const has = (list: ReadonlyArray<readonly [number, number]>, cx: number, cz: number): boolean => list.some(([x, z]) => x === cx && z === cz);
const issuedOf = (w: World, stage: Stage, cx: number, cz: number): number => w.fake.issued.filter((j) => j.stage === stage && j.cx === cx && j.cz === cz).length;

describe('createCoordinator: pins, unloads and collisions (SP4b spec §3.5, D3)', () => {
  test('the per-frame bounds: 64 mesh removals, 16 column frees, 16 proto frees, 32 failed columns', () => {
    expect([MESH_REMOVALS_PER_FRAME, FREES_PER_FRAME, PROTO_FREES_PER_FRAME, FAILED_FATAL]).toEqual([64, 16, 16, 32]);
  });

  test('hysteresis at RD 4 after a fill: one column east and back removes no mesh and frees only the T set\'s corners (6 columns each way, at Proto, then farther than keepVoxels\' RD + 6.5); two columns east removes 9 meshes and frees 16 columns in that update', async () => {
    const { w, c } = make({ rd: 4 });
    await fill(w, c, cam(0, 0));
    const corners = [[-8, -6], [-8, 6], [-7, -7], [-7, 7], [-6, -8], [-6, 8]] as const;
    const sorted = (cols: ReadonlyArray<readonly [number, number]>): string[] => cols.map(([x, z]) => `${x},${z}`).sort();
    for (const [x, z] of corners) expect([w.fake.records.get(slotOf(x, z))?.status, inSet('D', x, z, 0, 0, 4)]).toEqual([1, false]);
    await fill(w, c, cam(1, 0));
    expect(sorted(w.fake.frees)).toEqual(sorted(corners));
    await fill(w, c, cam(0, 0));
    c.update(cam(0, 0));
    expect(w.fake.removes).toEqual([]);
    // Back at (0, 0): the mirrored corners of the T set around (1, 0).
    expect(sorted(w.fake.frees.slice(6))).toEqual(sorted(corners.map(([x, z]) => [1 - x, z] as const)));
    const f0 = w.fake.frees.length;
    c.update(cam(2, 0));
    expect(w.fake.removes.length).toBe(9);
    expect(w.fake.frees.length - f0).toBe(16);
    for (const [x, z] of w.fake.removes) expect((x - 2) ** 2 + z * z, `remove (${x}, ${z})`).toBeGreaterThan(5.5 * 5.5);
    for (const [x, z] of w.fake.frees.slice(f0)) expect((x - 2) ** 2 + z * z, `free (${x}, ${z})`).toBeGreaterThan(10.5 * 10.5);
    await settleAll(w);
    c.update(cam(2, 0));
    expect([w.fake.removes.length, w.fake.frees.length - f0]).toEqual([9, 16]);
    expect(w.fake.violations).toEqual([]);
    expect(c.firstFill()).toBe(true);
  });

  test('pins block frees: a column outside keepVoxels with an L of its neighbour in flight is freed only in the update after that L settles', async () => {
    const isJ = (j: Issued) => j.stage === 'L' && j.cx === -5 && j.cz === 0;
    const { w, c } = make({ rd: 4, runningOf: (j, i) => isJ(j) || i === 0 });
    c.update(cam(0, 0));
    await flush();
    // Every job but L at J = (−5, 0) settles; that L stays in flight, pinning its 3 × 3.
    for (;;) {
      const i = w.fake.pending.findIndex((p) => !isJ(p));
      if (i < 0) break;
      w.settle(i);
      await flush();
    }
    expect(w.fake.pending.map((p) => [p.stage, p.cx, p.cz])).toEqual([['L', -5, 0]]);
    // From (5, 0), K = (−6, 0) lies 11 columns away, beyond keepVoxels (RD + 6); J itself is 10 away and stays.
    const pinned = [[-6, -1], [-6, 0], [-6, 1]] as const;
    for (let i = 0; i < 3; i++) {
      c.update(cam(5, 0));
      await flush();
      while (w.fake.pending.some((p) => !isJ(p))) { w.settle(w.fake.pending.findIndex((p) => !isJ(p))); await flush(); }
    }
    expect(w.fake.frees.length).toBeGreaterThan(0);
    for (const [x, z] of pinned) expect(has(w.fake.frees, x, z), `(${x}, ${z}) freed under the L`).toBe(false);
    w.settle(w.fake.pending.findIndex(isJ));
    await flush();
    for (const [x, z] of pinned) expect(has(w.fake.frees, x, z)).toBe(false);
    c.update(cam(5, 0));
    for (const [x, z] of pinned) expect(has(w.fake.frees, x, z), `(${x}, ${z}) freed after the L`).toBe(true);
    expect(has(w.fake.frees, -5, 0)).toBe(false);
    expect(w.fake.violations).toEqual([]);
  });

  test('a record collision waits for the far column\'s free: after a fill at RD 4 around (0, 0) and a jump to (64, 0), every new T collides, collisionWaits > 0, the frees take 18 updates (17 × 16 + 5) and the meshes 2 (64 + 5), the first T issued after the jump is the lowest-score one with (64, 0) among the first four, and the T jobs issued after the jump come in nondecreasing score order', async () => {
    const { w, c } = make({ rd: 4 });
    await fill(w, c, cam(0, 0));
    expect(read(c).collisionWaits).toBe(0);
    const mark = w.fake.issued.length;
    const d = deltas(w);
    const frees: number[] = [];
    const removes: number[] = [];
    for (let i = 0; i < 20; i++) {
      c.update(cam(64, 0));
      const n = d();
      frees.push(n.frees);
      removes.push(n.removes);
      await settleAll(w);
    }
    expect(frees).toEqual([...Array<number>(17).fill(16), 5, 0, 0]);
    expect(removes).toEqual([64, 5, ...Array<number>(18).fill(0)]);
    // Every T of the new set waited on a record its old column held (the same torus slots, 64 columns west).
    expect(read(c).collisionWaits).toBe(277);
    const ts = w.fake.issued.slice(mark).filter((j) => j.stage === 'T');
    expect(ts.length).toBe(277);
    const key = (j: Issued) => streamScore(j.cx - 64, j.cz, 0, -1, STAGE_BONUS.T);
    const lowest = [...ts].sort((a, b) => key(a) - key(b) || colKey(a.cx, a.cz) - colKey(b.cx, b.cz))[0]!;
    expect(ts[0]).toEqual(lowest);
    expect(ts.slice(0, 4).some((j) => j.cx === 64 && j.cz === 0)).toBe(true);
    for (let i = 1; i < ts.length; i++) expect(key(ts[i]!), `T ${i}`).toBeGreaterThanOrEqual(key(ts[i - 1]!));
    expect(w.fake.violations).toEqual([]);
    expect(c.firstFill()).toBe(true);
    expect(read(c).dropped).toBe(0);
  });

  test('cancel on leaving range: queued T jobs of columns that left the T set are cancelled through jobs.cancel; an in-flight one settles and is judged at intake (a T of a column outside keepVoxels is freed by the unload rule)', async () => {
    const { w, c } = make({ rd: 4 });
    c.update(cam(0, 0));
    await flush();
    const first = w.fake.pending.map((p) => [p.stage, p.cx, p.cz] as const);
    expect(first.length).toBe(3);
    expect(first.every(([st]) => st === 'T')).toBe(true);
    const [running, ...queued] = first;
    // (12, 0): the three columns near (0, 0) leave the T set and keepVoxels; the slots keep them (inside the window).
    c.update(cam(12, 0));
    expect(w.fake.cancels).toBe(1);
    await flush();
    expect(w.fake.pending.map((p) => [p.stage, p.cx, p.cz])[0]).toEqual(running);
    for (const [, x, z] of queued) expect(w.fake.pending.some((p) => p.cx === x && p.cz === z)).toBe(false);
    w.settle(0);
    await flush();
    expect(has(w.fake.frees, running![1], running![2])).toBe(false);
    c.update(cam(12, 0));
    expect(has(w.fake.frees, running![1], running![2])).toBe(true);
    await settleAll(w);
    for (const [, x, z] of first) expect(issuedOf(w, 'T', x, z), `T at (${x}, ${z})`).toBe(1);
    expect(w.fake.events).toEqual([]);
    expect(read(c).dropped).toBe(0);
    expect(w.fake.violations).toEqual([]);
    expect(c.firstFill()).toBe(true);
  });

  test('setRenderDistance(12) then setRenderDistance(10) before the next update: counts show MESH needed 349 (Review Focus 5)', async () => {
    const { w, c } = make({ rd: 8 });
    await fill(w, c, cam(0, 0));
    const mark = w.fake.issued.length;
    c.setRenderDistance(12);
    c.setRenderDistance(10);
    expect(read(c).MESH.needed).toBe(349);
    expect(read(c).rd).toBe(10);
    await fill(w, c, cam(0, 0));
    expect(read(c).MESH).toEqual({ needed: 349, done: 349, inFlight: 0, queued: 0 });
    const after = w.fake.issued.slice(mark);
    for (const j of after) expect(inSet(j.stage, j.cx, j.cz, 0, 0, 10), `${j.stage} at (${j.cx}, ${j.cz})`).toBe(true);
    expect(perStage(after).MESH).toBe(349 - stageOffsets(8).MESH.length);
    expect(c.firstFill()).toBe(true);
    expect(w.fake.violations).toEqual([]);
  });

  test('setRenderDistance after a full RD 12 fill: to 8 removes 196 meshes over 4 updates (64, 64, 64, 4) and frees 288 columns over 18 updates (18 × 16); back to 12 needs 489 MESH again; 3 and 17 throw', async () => {
    const { w, c } = make({ rd: 12 });
    await fill(w, c, cam(0, 0));
    expect(() => c.setRenderDistance(3)).toThrow(RangeError);
    expect(() => c.setRenderDistance(17)).toThrow(RangeError);
    expect(() => c.setRenderDistance(8.5)).toThrow(RangeError);
    expect(read(c).rd).toBe(12);
    c.setRenderDistance(8);
    const d = deltas(w);
    const frees: number[] = [];
    const removes: number[] = [];
    for (let i = 0; i < 20; i++) {
      c.update(cam(0, 0));
      const n = d();
      frees.push(n.frees);
      removes.push(n.removes);
      await settleAll(w);
    }
    expect(removes).toEqual([64, 64, 64, 4, ...Array<number>(16).fill(0)]);
    expect(frees).toEqual([...Array<number>(18).fill(16), 0, 0]);
    for (const [x, z] of w.fake.frees) expect(x * x + z * z).toBeGreaterThan(14.5 * 14.5);
    expect(w.fake.issued.length).toBe(953 + 705 + 593 + 489);
    expect(read(c).MESH).toEqual({ needed: stageOffsets(8).MESH.length, done: stageOffsets(8).MESH.length, inFlight: 0, queued: 0 });
    const mark = w.fake.issued.length;
    c.setRenderDistance(12);
    expect(read(c).MESH.needed).toBe(489);
    await fill(w, c, cam(0, 0));
    expect(read(c).MESH).toEqual({ needed: 489, done: 489, inFlight: 0, queued: 0 });
    expect(perStage(w.fake.issued.slice(mark)).MESH).toBe(196);
    expect(perStage(w.fake.issued.slice(mark)).T).toBe(288);
    expect(c.firstFill()).toBe(true);
    expect(w.fake.violations).toEqual([]);
  });
});

describe('createCoordinator: errors after the reveal (SP4b spec §3.6, D12)', () => {
  test('strict first, then D12: a strict coordinator emits fatal on one INTERNAL with no retry; after setStrict(false) one INTERNAL requeues', async () => {
    const boom = new Error('INTERNAL: boom');
    let n = 0;
    const failOf = (j: Issued) => (j.stage === 'D' && j.cx === 0 && j.cz === 0 && n++ === 0 ? boom : null);
    const strict = make({ rd: 4, strict: true, failOf });
    await fill(strict.w, strict.c, cam(0, 0));
    expect(strict.w.fake.events).toEqual([{ kind: 'fatal', message: 'D at (0, 0) failed: INTERNAL: boom', cause: boom }]);
    expect(issuedOf(strict.w, 'D', 0, 0)).toBe(1);
    n = 0;
    const loose = make({ rd: 4, strict: true, failOf });
    loose.c.setStrict(false);
    await fill(loose.w, loose.c, cam(0, 0));
    expect(loose.w.fake.events).toEqual([]);
    expect(issuedOf(loose.w, 'D', 0, 0)).toBe(2);
    expect(read(loose.c).failed).toBe(0);
    expect(loose.c.firstFill()).toBe(true);
  });

  test('retries and the skipped column: one INTERNAL requeues, a second marks it failed and emits one skipped event; its neighbours\' dependent jobs wait; 33 failed columns emit fatal', async () => {
    const boom = new Error('INTERNAL: boom');
    const { w, c } = make({ rd: 4, failOf: (j) => (j.stage === 'D' && j.cx === 1 && j.cz === 1 ? boom : null) });
    await fill(w, c, cam(0, 0));
    expect(issuedOf(w, 'D', 1, 1)).toBe(2);
    expect(w.fake.events).toEqual([{ kind: 'skipped', cx: 1, cz: 1 }]);
    expect(read(c).failed).toBe(1);
    // No L whose 3 × 3 holds (1, 1), no MESH whose 3 × 3 holds one of those: 109 − 9 L and 69 − 25 MESH.
    expect(w.fake.issued.some((j) => j.stage === 'L' && Math.abs(j.cx - 1) <= 1 && Math.abs(j.cz - 1) <= 1)).toBe(false);
    expect(perStage(w.fake.issued)).toEqual({ T: 277, D: 157 + 1, L: 100, MESH: 44 });
    expect(c.firstFill()).toBe(false);
    c.update(cam(0, 0));
    await settleAll(w);
    expect(issuedOf(w, 'D', 1, 1)).toBe(2);
    expect(w.fake.violations).toEqual([]);
    // 33 columns whose T always fails: the first emits skipped, the 33rd fatal; 32 are not fatal.
    for (const k of [32, 33]) {
      const bad = new Set(stageOffsets(4).T.slice(0, k).map(([x, z]) => colKey(x, z)));
      const many = make({ rd: 4, failOf: (j) => (j.stage === 'T' && bad.has(colKey(j.cx, j.cz)) ? boom : null) });
      await fill(many.w, many.c, cam(0, 0));
      const kinds = many.w.fake.events.map((e) => e.kind);
      expect(kinds, `${k} failed`).toEqual(k > FAILED_FATAL ? ['skipped', 'fatal'] : ['skipped']);
      if (k > FAILED_FATAL) expect(many.w.fake.events[1]).toEqual({ kind: 'fatal', message: expect.stringMatching(/^33 columns failed/), cause: boom });
      else expect(read(many.c).failed).toBe(32);
    }
  });

  test('isSkipped names the column its slot tracks while marked failed: true for (1, 1), false for its neighbours and for (65, 1) on the same slot, false again once its voxels unload (final review UI-4)', async () => {
    const { w, c } = make({ rd: 4, failOf: (j) => (j.stage === 'D' && j.cx === 1 && j.cz === 1 ? new Error('INTERNAL: boom') : null) });
    expect(c.isSkipped(1, 1)).toBe(false);
    await fill(w, c, cam(0, 0));
    expect(read(c).failed).toBe(1);
    expect(c.isSkipped(1, 1)).toBe(true);
    expect([c.isSkipped(0, 0), c.isSkipped(1, 0), c.isSkipped(2, 2), c.isSkipped(65, 1), c.isSkipped(1, -63)]).toEqual([false, false, false, false, false]);
    for (let i = 0; i < 20 && !has(w.fake.frees, 1, 1); i++) await fill(w, c, cam(20, 0));
    expect(has(w.fake.frees, 1, 1)).toBe(true);
    expect(c.isSkipped(1, 1)).toBe(false);
  });

  test('a failed column flown beyond keepVoxels and back is regenerated from scratch', async () => {
    let failing = true;
    const { w, c } = make({ rd: 4, failOf: (j) => (failing && j.stage === 'D' && j.cx === 1 && j.cz === 1 ? new Error('INTERNAL: boom') : null) });
    await fill(w, c, cam(0, 0));
    expect(read(c).failed).toBe(1);
    // (20, 0): (1, 1) lies 19 columns away, beyond keepVoxels (RD + 6) and inside the window, so its slot keeps it.
    for (let i = 0; i < 20 && !has(w.fake.frees, 1, 1); i++) await fill(w, c, cam(20, 0));
    expect(has(w.fake.frees, 1, 1)).toBe(true);
    expect(read(c).failed).toBe(0);
    failing = false;
    for (let i = 0; i < 20 && (i === 0 || !c.firstFill()); i++) await fill(w, c, cam(0, 0));
    expect(read(c).cx).toBe(0);
    expect(c.firstFill()).toBe(true);
    expect(issuedOf(w, 'T', 1, 1)).toBe(2);
    expect(issuedOf(w, 'D', 1, 1)).toBe(3);
    expect(w.fake.events).toEqual([{ kind: 'skipped', cx: 1, cz: 1 }]);
    expect(read(c).failed).toBe(0);
    expect(w.fake.violations).toEqual([]);
  });

  test('StoreFull pauses T, counts 1, emits storeFull with lowerRd 10 at RD 12 and leaves the RD unchanged; the next voxel unload resumes T', async () => {
    // X is the T issued last at yaw 0 (the largest score), so the far west columns are generated when it meets StoreFull.
    const tKey = ([x, z]: readonly [number, number]) => streamScore(x, z, 0, -1, STAGE_BONUS.T);
    const [xx, xz] = [...stageOffsets(12).T].sort((a, b) => tKey(b) - tKey(a) || colKey(b[0], b[1]) - colKey(a[0], a[1]))[0]!;
    let once = true;
    const { w, c } = make({ rd: 12, failOf: (j) => (once && j.stage === 'T' && j.cx === xx && j.cz === xz ? (once = false, new StoreFullError('STORE_FULL: blocks full')) : null) });
    await fill(w, c, cam(0, 0));
    expect(w.fake.events).toEqual([{ kind: 'storeFull', lowerRd: 10 }]);
    const n = read(c);
    expect([n.storeFull, n.rd]).toEqual([1, 12]);
    // T jobs already in flight finish; none is issued after the StoreFull reply.
    expect(w.fake.issued.slice(w.fake.eventIssued[0]).some((j) => j.stage === 'T')).toBe(false);
    const tBefore = perStage(w.fake.issued).T;
    expect(read(c).T.done).toBe(952);
    for (let i = 0; i < 3; i++) await fill(w, c, cam(0, 0));
    expect(perStage(w.fake.issued).T).toBe(tBefore);
    expect(issuedOf(w, 'T', xx, xz)).toBe(1);
    expect(w.fake.frees).toEqual([]);
    // Three columns east the far west columns leave keepVoxels: the first free resumes T.
    c.update(cam(3, 0));
    expect(w.fake.frees.length).toBeGreaterThan(0);
    await settleAll(w);
    expect(perStage(w.fake.issued).T).toBeGreaterThan(tBefore);
    expect(issuedOf(w, 'T', xx, xz)).toBe(2);
    for (let i = 0; i < 20 && !c.firstFill(); i++) await fill(w, c, cam(3, 0));
    expect(c.firstFill()).toBe(true);
    expect(w.fake.events.length).toBe(1);
    expect(read(c).storeFull).toBe(1);
    expect(read(c).rd).toBe(12);
    expect(w.fake.violations).toEqual([]);
  });

  test('caps follow liveWorkers: 4 → 3 sets genCap\'s max to 2; 2 → 1 keeps generating with genCap 1 and at most one job in flight; 0 emits fatal; the job rejected with WorkerFailed is requeued with no retry counted', async () => {
    const a = make({ rd: 4, workers: 4 });
    a.c.update(cam(0, 0));
    await flush();
    expect([a.w.throttle.max, read(a.c).genCap]).toEqual([3, 3]);
    a.w.fake.live = 3;
    a.w.settle();
    await flush();
    expect([a.w.throttle.max, read(a.c).genCap]).toEqual([2, 2]);
    await settleAll(a.w);
    expect(a.w.fake.violations).toEqual([]);
    expect(a.c.firstFill()).toBe(true);

    const b = make({ rd: 4, workers: 2 });
    b.c.update(cam(0, 0));
    await flush();
    for (let i = 0; i < 20; i++) { b.w.settle(); await flush(); }
    b.w.fake.live = 1;
    b.w.settle();
    await flush();
    expect(read(b.c).genCap).toBe(1);
    let most = 0;
    while (b.w.fake.pending.length > 0) {
      b.w.settle();
      await flush();
      most = Math.max(most, b.w.fake.pending.length);
    }
    expect(most).toBe(1);
    expect(b.c.firstFill()).toBe(true);
    expect(b.w.fake.violations).toEqual([]);
    expect(b.w.fake.events).toEqual([]);

    const z = make({ rd: 4, workers: 2 });
    z.c.update(cam(0, 0));
    await flush();
    z.w.fake.live = 0;
    z.w.settle();
    await flush();
    expect(z.w.fake.events).toEqual([{ kind: 'fatal', message: 'no live worker is left', cause: null }]);

    // WorkerFailed, then INTERNAL, then success: the WorkerFailed counted no retry, so the INTERNAL still requeues.
    let k = 0;
    const errs = [new WorkerFailed('worker 2 failed'), new Error('INTERNAL: boom')];
    const r = make({ rd: 4, failOf: (j) => (j.stage === 'D' && j.cx === 0 && j.cz === 0 && k < 2 ? errs[k++]! : null) });
    await fill(r.w, r.c, cam(0, 0));
    expect(issuedOf(r.w, 'D', 0, 0)).toBe(3);
    expect(r.w.fake.events).toEqual([]);
    expect(read(r.c).failed).toBe(0);
    expect(r.c.firstFill()).toBe(true);
  });

  test('StoreCorruptError emits fatal (and StoreCorrupt from a free)', async () => {
    const corrupt = new StoreCorruptError('STORE_CORRUPT: the lock owner failed');
    const { w, c } = make({ rd: 4, failOf: (j) => (j.stage === 'L' && j.cx === 0 && j.cz === 0 ? corrupt : null) });
    await fill(w, c, cam(0, 0));
    expect(w.fake.events).toEqual([{ kind: 'fatal', message: 'L at (0, 0) failed: STORE_CORRUPT: the lock owner failed', cause: corrupt }]);
    expect(issuedOf(w, 'L', 0, 0)).toBe(1);
    const dead = new StoreCorrupt('the pool lock is held by thread 2, which failed');
    const f = make({ rd: 4 });
    await fill(f.w, f.c, cam(0, 0));
    f.w.fake.freeThrows = dead;
    f.c.update(cam(30, 0));
    expect(f.w.fake.events).toEqual([{ kind: 'fatal', message: expect.stringMatching(/^unload failed: /), cause: dead }]);
  });

  test('a T rejected with WorkerFailed that leaves its record claimed frees it before the requeue: the T is issued again and the fill completes (rulings R14)', async () => {
    let once = true;
    const { w, c } = make({ rd: 4, claims: true, failOf: (j) => (once && j.stage === 'T' && j.cx === 0 && j.cz === 0 ? (once = false, new WorkerFailed('worker 2 of 4 failed: error event')) : null) });
    await fill(w, c, cam(0, 0));
    expect(once).toBe(false);
    expect(has(w.fake.frees, 0, 0)).toBe(true);
    expect(issuedOf(w, 'T', 0, 0)).toBe(2);
    expect(perStage(w.fake.issued)).toEqual({ T: 278, D: 157, L: 109, MESH: 69 });
    expect(c.firstFill()).toBe(true);
    expect(w.fake.events).toEqual([]);
    const n = read(c);
    expect([n.failed, n.dropped, n.collisionWaits]).toEqual([0, 0, 0]);
    expect(w.fake.violations).toEqual([]);
  });

  test('a T rejected with BAD_MESSAGE (an INTERNAL failure) that leaves its record claimed frees it: the retry is issued and the fill completes (rulings R14)', async () => {
    let once = true;
    const { w, c } = make({ rd: 4, claims: true, failOf: (j) => (once && j.stage === 'T' && j.cx === 1 && j.cz === -1 ? (once = false, new Error('BAD_MESSAGE: versions is not null or an ArrayBuffer of 72 bytes')) : null) });
    await fill(w, c, cam(0, 0));
    expect(once).toBe(false);
    expect(has(w.fake.frees, 1, -1)).toBe(true);
    expect(issuedOf(w, 'T', 1, -1)).toBe(2);
    expect(c.firstFill()).toBe(true);
    expect(w.fake.events).toEqual([]);
    expect([read(c).failed, read(c).collisionWaits]).toEqual([0, 0]);
    expect(w.fake.violations).toEqual([]);
  });

  test('a T rejected with WorkerFailed after its slot moved on to a window column frees its record: the new column\'s T claims the torus record and the fill around the new centre completes (rulings R14)', async () => {
    const isT00 = (j: Issued) => j.stage === 'T' && j.cx === 0 && j.cz === 0;
    let failNow = false;
    const { w, c } = make({ rd: 4, claims: true, runningOf: (j, i) => isT00(j) || i === 0, failOf: (j) => (failNow && isT00(j) ? new WorkerFailed('worker 1 of 4 failed: error event') : null) });
    c.update(cam(0, 0));
    await flush();
    // Every job but T(0, 0) settles; T(0, 0) stays in flight with its record claimed.
    for (;;) {
      const i = w.fake.pending.findIndex((p) => !isT00(p));
      if (i < 0) break;
      w.settle(i);
      await flush();
    }
    expect(w.fake.pending.map((p) => [p.stage, p.cx, p.cz])).toEqual([['T', 0, 0]]);
    expect(w.store.holder(0, 0)).toBe('self');
    // The jump: slot 0 now tracks (64, 0), whose record (0, 0) still claims; then the T's worker dies.
    c.update(cam(64, 0));
    await flush();
    failNow = true;
    w.settle(w.fake.pending.findIndex(isT00));
    await flush();
    expect(has(w.fake.frees, 0, 0)).toBe(true);
    for (let i = 0; i < 20 && !c.firstFill(); i++) await fill(w, c, cam(64, 0));
    expect(issuedOf(w, 'T', 0, 0)).toBe(1);
    expect(issuedOf(w, 'T', 64, 0)).toBe(1);
    expect(read(c).MESH).toEqual({ needed: 69, done: 69, inFlight: 0, queued: 0 });
    expect(c.firstFill()).toBe(true);
    expect(w.fake.events).toEqual([]);
    expect(w.fake.violations).toEqual([]);
  });

  test('a StoreCorrupt from a failed T\'s free (its dead worker held the pool lock) emits fatal (rulings R14)', async () => {
    const dead = new StoreCorrupt('the pool lock is held by thread 2, which failed');
    let once = true;
    const r = make({
      rd: 4, claims: true,
      failOf: (j) => {
        if (!once || j.stage !== 'T' || j.cx !== 0 || j.cz !== 0) return null;
        once = false;
        r.w.fake.freeThrows = dead;
        return new WorkerFailed('worker 2 of 4 failed: error event');
      },
    });
    await fill(r.w, r.c, cam(0, 0));
    expect(r.w.fake.events).toEqual([{ kind: 'fatal', message: expect.stringMatching(/^T at \(0, 0\): intake failed: /), cause: dead }]);
    expect(issuedOf(r.w, 'T', 0, 0)).toBe(1);
  });
});

describe('createCoordinator: proto retention (SP4b spec §3.7, D11)', () => {
  test('proto retention on: a Decorated column outside the proto ring with no D needing it has its proto freed; a D that needs it issues T(protoOnly) first; a status-1 column outside the ring keeps its proto and is decorated when it re-enters the D set', async () => {
    const { w, c } = make({ rd: 7, retainAllProtos: false });
    const d = deltas(w);
    let most = 0;
    const settle = async (at: StreamCamera, n: number) => {
      for (let i = 0; i < n; i++) {
        c.update(at);
        most = Math.max(most, d().protoFrees);
        await settleAll(w);
      }
    };
    await settle(cam(0, 0), 30);
    expect(c.firstFill()).toBe(true);
    // After the fill, the L set's protos go (outside the ring, every D-set neighbour decorated); the ring keeps the rest.
    const L7 = new Set(stageOffsets(7).L.map(([x, z]) => colKey(x, z)));
    expect(new Set(w.fake.protoFrees.map(([x, z]) => colKey(x, z)))).toEqual(L7);
    expect(w.fake.protoFrees.length).toBe(L7.size);
    expect(most).toBe(PROTO_FREES_PER_FRAME);
    // RD 4: (9, 0) is Decorated, outside RD 4's ring (the T set minus the L set) with no D-set column in its 5 × 5: freed.
    // (10, 0) is at Proto (status 1): it keeps its proto though outside the ring.
    c.setRenderDistance(4);
    await settle(cam(0, 0), 30);
    expect(has(w.fake.protoFrees, 9, 0)).toBe(true);
    expect(has(w.fake.protoFrees, 10, 0)).toBe(false);
    expect(w.fake.records.get(slotOf(10, 0))).toMatchObject({ cx: 10, cz: 0, status: 1, alive: true });
    // RD 8: (10, 0) enters the D set; its 5 × 5 holds (9, −1), (9, 0), (9, 1), and (8, 0) two columns in, Decorated
    // without a proto.
    const mark = w.fake.issued.length;
    c.setRenderDistance(8);
    await settle(cam(0, 0), 30);
    expect(c.firstFill()).toBe(true);
    const at = (st: Stage, x: number, z: number) => w.fake.issued.findIndex((j, i) => i >= mark && j.stage === st && j.cx === x && j.cz === z);
    const dAt = at('D', 10, 0);
    expect(dAt).toBeGreaterThan(0);
    for (const [x, z] of [[9, -1], [9, 0], [9, 1], [8, 0]] as const) {
      const t = at('T', x, z);
      expect(t, `T(protoOnly) at (${x}, ${z})`).toBeGreaterThan(0);
      expect(w.fake.protoOnly).toContain(t);
      expect(t).toBeLessThan(dAt);
    }
    expect(w.fake.protoOnly.length).toBeGreaterThan(0);
    expect(w.fake.violations).toEqual([]);
    expect(w.fake.events).toEqual([]);
  });

  test('retainAllProtos frees no proto and runs no T(protoOnly)', async () => {
    const { w, c } = make({ rd: 6 });
    await fill(w, c, cam(0, 0));
    c.setRenderDistance(4);
    for (let i = 0; i < 20; i++) await fill(w, c, cam(0, 0));
    c.setRenderDistance(7);
    for (let i = 0; i < 20; i++) await fill(w, c, cam(0, 0));
    expect(c.firstFill()).toBe(true);
    expect(w.fake.protoFrees).toEqual([]);
    expect(w.fake.protoOnly).toEqual([]);
    expect(w.fake.violations).toEqual([]);
  });
});

/** Whether (cx, cz) carries membership flag `flag` around (ccx, ccz) at rd. */
function hasFlag(flag: number, cx: number, cz: number, ccx: number, ccz: number, rd: number): boolean {
  const R = rd + KEEP_VOXELS_EXTRA;
  const dx = cx - ccx;
  const dz = cz - ccz;
  if (Math.abs(dx) > R || Math.abs(dz) > R) return false;
  return (membershipTable(rd)[(dz + R) * (2 * R + 1) + dx + R]! & flag) !== 0;
}

/**
 * SP4b's done counts for the fake's model (SP4b spec §7.3): the columns of each stage's set around (ccx, ccz) whose
 * record (held by that column) reached the stage after it (T ≥ Proto, D ≥ Decorated, L Published), MESH those the sink
 * holds.
 */
function sp4bDone(w: World, ccx: number, ccz: number, rd: number): Record<Stage, number> {
  const R = rd + KEEP_VOXELS_EXTRA;
  const n: Record<Stage, number> = { T: 0, D: 0, L: 0, MESH: 0 };
  for (let cz = ccz - R; cz <= ccz + R; cz++) {
    for (let cx = ccx - R; cx <= ccx + R; cx++) {
      const r = w.fake.records.get(slotOf(cx, cz));
      const status = r !== undefined && r.cx === cx && r.cz === cz ? r.status : 0;
      if (inSet('T', cx, cz, ccx, ccz, rd) && status >= 1) n.T++;
      if (inSet('D', cx, cz, ccx, ccz, rd) && status >= 2) n.D++;
      if (inSet('L', cx, cz, ccx, ccz, rd) && status >= 3) n.L++;
      if (inSet('MESH', cx, cz, ccx, ccz, rd) && w.fake.revealed.has(colKey(cx, cz))) n.MESH++;
    }
  }
  return n;
}

const doneOf = (k: CoordinatorCounts): Record<Stage, number> => ({ T: k.T.done, D: k.D.done, L: k.L.done, MESH: k.MESH.done });

describe('createCoordinator: the generation gate, the per-column epoch and the sink\'s column (SP4c spec §4.2, §4.4-§4.6)', () => {
  test('the gate: with the fake pool\'s generation moved to g + 1 and not adopted, 50 updates issue no world job (the heaps kept); adopt(g + 1) resumes issuing, and frees, stages and unstages nothing', async () => {
    const { w, c } = make({ rd: 4 });
    c.update(cam(0, 0));
    await flush();
    for (let i = 0; i < 40; i++) { w.settle(); await flush(); }
    // The map configures a draft: the pool's generation moves; the jobs already issued finish (their settles pump).
    w.fake.generation = 1;
    await settleAll(w);
    const n = w.fake.issued.length;
    const held = read(c);
    const queued = (k: CoordinatorCounts): number => k.T.queued + k.D.queued + k.L.queued + k.MESH.queued;
    expect(queued(held)).toBeGreaterThan(0);
    for (let i = 0; i < 50; i++) {
      c.update(cam(0, 0));
      await flush();
    }
    expect(w.fake.issued.length).toBe(n);
    expect(queued(read(c))).toBe(queued(held));
    const side = (): number[] => [w.fake.frees.length, w.fake.stages.length, w.fake.unstages.length, w.fake.removes.length];
    const before = side();
    c.adopt(1);
    expect(side()).toEqual(before);
    expect(read(c).epoch).toBe(1);
    // Issuing resumes at the next update, every job under the adopted generation.
    c.update(cam(0, 0));
    expect(w.fake.issued.length).toBeGreaterThan(n);
    await settleAll(w);
    expect(w.fake.issuedGen.slice(n).every((g) => g === 1)).toBe(true);
    expect(w.fake.violations).toEqual([]);
    expect(c.firstFill()).toBe(true);
    expect(w.fake.unstages).toEqual([]);
  });

  test('D7: a D issued at g whose reply resolves (generation g) after the fake pool moved to g + 1 and adopt(g + 1) advances its column to Decorated, and its L is issued at g + 1', async () => {
    const { w, c } = make({ rd: 4 });
    c.update(cam(0, 0));
    await flush();
    const isD = (p: Issued): boolean => p.stage === 'D' && inSet('L', p.cx, p.cz, 0, 0, 4);
    while (!w.fake.pending.some(isD)) { w.settle(); await flush(); }
    const i = w.fake.pending.findIndex(isD);
    const d = w.fake.pending[i]!;
    const n = w.fake.issued.length;
    w.fake.generation = 1;
    const before = read(c).D.done;
    w.settle(i);
    await flush();
    // Recorded as the store stands (its column at Decorated), whatever generation it ran under.
    expect(read(c).D.done).toBe(before + 1);
    expect(read(c).dropped).toBe(0);
    await settleAll(w);
    expect(w.fake.issued.length).toBe(n);
    c.adopt(1);
    await fill(w, c, cam(0, 0));
    expect(w.fake.violations).toEqual([]);
    const at = (st: Stage): number[] => w.fake.issued.flatMap((j, k) => (j.stage === st && j.cx === d.cx && j.cz === d.cz ? [k] : []));
    expect(at('D')).toHaveLength(1);
    expect(at('L')).toHaveLength(1);
    expect(w.fake.issuedGen[at('L')[0]!]).toBe(1);
    expect(read(c).dropped).toBe(0);
    expect(c.firstFill()).toBe(true);
  });

  test('the sink\'s column: over a fill and a crossing of 10 columns, every sink.remove names a column the sink was staged with, and the held set equals the columns staged and not removed since: it holds the MESH set around the final camera and lies within keepMesh (RD + 1)', async () => {
    const rd = 6;
    const { w, c } = make({ rd, workers: 5 });
    const pick = lcg(4242);
    await fill(w, c, cam(0, 0), 4242);
    for (let x = 1; x <= 10; x++) {
      c.update(cam(x, 0));
      await flush();
      for (let i = 0; i < 30 && w.fake.pending.length > 0; i++) { w.settle(pick(w.fake.pending.length)); await flush(); }
    }
    for (let i = 0; i < 5; i++) await fill(w, c, cam(10, 0), 99);
    expect(w.fake.violations).toEqual([]);
    const held = new Set<number>();
    const strays: number[] = [];
    for (const op of w.fake.sinkOps) {
      if (op > 0) held.add(op - 1);
      else if (!held.delete(-op - 1)) strays.push(-op - 1);
    }
    expect(strays).toEqual([]);
    expect(w.fake.removes.length).toBeGreaterThan(0);
    expect([...held].sort((a, b) => a - b)).toEqual([...w.fake.revealed].sort((a, b) => a - b));
    for (const [dx, dz] of stageOffsets(rd).MESH) expect(held.has(colKey(10 + dx, dz)), `(${10 + dx}, ${dz})`).toBe(true);
    const outside = w.fake.stages.filter((m) => held.has(colKey(m.cx, m.cz)) && !hasFlag(M_KEEP_MESH, m.cx, m.cz, 10, 0, rd));
    expect(outside).toEqual([]);
    expect(c.firstFill()).toBe(true);
  });

  test('counts: through the first fill counts.stale is 0, counts.epoch is the options\' epoch (1) and every stage\'s done equals SP4b\'s for the same fill', async () => {
    const { w, c } = make({ rd: 6 });
    c.update(cam(0, 0));
    await flush();
    const k = createCoordinatorCounts();
    const pick = lcg(31);
    let steps = 0;
    while (w.fake.pending.length > 0) {
      c.counts(k);
      expect([k.stale, k.epoch]).toEqual([0, 1]);
      expect(doneOf(k), `after ${steps} settles`).toEqual(sp4bDone(w, 0, 0, 6));
      w.settle(pick(w.fake.pending.length));
      await flush();
      steps++;
    }
    c.counts(k);
    expect([k.stale, k.epoch]).toEqual([0, 1]);
    expect(doneOf(k)).toEqual({ T: k.T.needed, D: k.D.needed, L: k.L.needed, MESH: k.MESH.needed });
    expect(doneOf(k)).toEqual(sp4bDone(w, 0, 0, 6));
    // Another first epoch (3): the columns are current under it, so the counts are the same.
    const other = make({ rd: 4, epoch: 3 });
    await fill(other.w, other.c, cam(0, 0));
    const k3 = read(other.c);
    expect([k3.stale, k3.epoch]).toEqual([0, 3]);
    expect(doneOf(k3)).toEqual({ T: 277, D: 157, L: 109, MESH: 69 });
    expect(other.w.fake.violations).toEqual([]);
  });
});

/** The map configured a draft and the world applies it (SP4c spec §4.3): the pool's generation moves, then `apply`. */
function applyTo(w: World, c: Coordinator, epoch: number): void {
  w.fake.generation++;
  c.apply({ epoch, generation: w.fake.generation, from: 'T' });
}

/** `updates` × (one update at `at`, then up to `settles` jobs settled in `pick`'s order). */
async function steps(w: World, c: Coordinator, at: StreamCamera, pick: (n: number) => number, updates: number, settles: number): Promise<void> {
  for (let u = 0; u < updates; u++) {
    c.update(at);
    await flush();
    for (let i = 0; i < settles && w.fake.pending.length > 0; i++) { w.settle(pick(w.fake.pending.length)); await flush(); }
  }
}

/** Updates at `at`, each followed by every job settled in `pick`'s order, until an update changes nothing. */
async function settleDown(w: World, c: Coordinator, at: StreamCamera, pick: (n: number) => number): Promise<void> {
  const size = (): number => w.fake.issued.length + w.fake.frees.length + w.fake.removes.length + w.fake.unstages.length;
  for (let u = 0; u < 1000; u++) {
    const before = size();
    c.update(at);
    await flush();
    while (w.fake.pending.length > 0) { w.settle(pick(w.fake.pending.length)); await flush(); }
    if (size() === before) return;
  }
  throw new Error('the world did not settle in 1,000 updates');
}

/** The colKeys of `stage`'s set around (ccx, ccz). */
const setKeys = (stage: Stage, rd: number, ccx: number, ccz: number): number[] => stageOffsets(rd)[stage].map(([dx, dz]) => colKey(ccx + dx, ccz + dz));

/** The columns the sink still holds after replaying `sinkOps`, and the removes that named no held column. */
function replaySink(w: World): { held: Set<number>; strays: number[] } {
  const held = new Set<number>();
  const strays: number[] = [];
  for (const op of w.fake.sinkOps) {
    if (op > 0) held.add(op - 1);
    else if (!held.delete(-op - 1)) strays.push(-op - 1);
  }
  return { held, strays };
}

/** The T key `pushUnload` gives a stale column inside keepVoxels (its own T score from the rebuild at (ccx, ccz), yaw 0). */
const tKey = (cx: number, cz: number, ccx: number, ccz: number, rd: number): number =>
  hasFlag(M_T, cx, cz, ccx, ccz, rd) ? streamScore(cx - ccx, cz - ccz, 0, -1, STAGE_BONUS.T) : Infinity;

/** Whether (cx, cz) sorts after (or with) (px, pz) under `key`, ties by colKey (the heaps' order). */
const notBefore = (key: (x: number, z: number) => number, px: number, pz: number, cx: number, cz: number): boolean =>
  key(cx, cz) > key(px, pz) || (key(cx, cz) === key(px, pz) && colKey(cx, cz) > colKey(px, pz));

describe('createCoordinator: apply, "old meshes kept on Apply" (SP4c spec §4.4, §4.5, §8.5)', () => {
  test('old meshes are kept on Apply (master §6.3): after apply, no MESH-set column is removed from the sink before its new payload is staged, and each stale column\'s next stage happens under the new epoch', async () => {
    const rd = 6;
    const { w, c } = make({ rd, workers: 5 });
    await fill(w, c, cam(0, 0), 4242);
    const mesh = setKeys('MESH', rd, 0, 0);
    for (const k of mesh) expect(w.fake.revealedEpoch.get(k)).toBe(1);
    const ops = w.fake.sinkOps.length;
    const staged = w.fake.stages.length;
    applyTo(w, c, 2);
    const pick = lcg(4242);
    await steps(w, c, cam(0, 0), pick, 40, 8);
    await settleDown(w, c, cam(0, 0), pick);
    expect(w.fake.violations).toEqual([]);
    expect(w.fake.events).toEqual([]);
    const inMesh = new Set(mesh);
    expect(w.fake.sinkOps.slice(ops).filter((op) => op < 0 && inMesh.has(-op - 1))).toEqual([]);
    const next = new Map<number, number>();
    for (let i = staged; i < w.fake.stages.length; i++) {
      const k = colKey(w.fake.stages[i]!.cx, w.fake.stages[i]!.cz);
      if (!next.has(k)) next.set(k, w.fake.stageEpochs[i]!);
    }
    for (const k of mesh) expect(next.get(k), `the first stage of ${k} after the Apply`).toBe(2);
    for (const k of mesh) expect(w.fake.revealedEpoch.get(k)).toBe(2);
    const n = read(c);
    expect([n.stale, n.epoch, n.MESH.done]).toEqual([0, 2, n.MESH.needed]);
    expect(doneOf(n)).toEqual({ T: n.T.needed, D: n.D.needed, L: n.L.needed, MESH: n.MESH.needed });
  });

  test('stale frees go nearest first (each update\'s frees in non-decreasing T score, as pushUnload keys them), ≤ 16 per update, and only at zero pins', async () => {
    const rd = 6;
    const { w, c } = make({ rd, workers: 5 });
    await fill(w, c, cam(0, 0), 4242);
    applyTo(w, c, 2);
    const pick = lcg(17);
    const key = (x: number, z: number): number => tKey(x, z, 0, 0, rd);
    const perUpdate: number[] = [];
    for (let u = 0; u < 200 && read(c).stale > 0; u++) {
      const f0 = w.fake.frees.length;
      c.update(cam(0, 0));
      const frees = w.fake.frees.slice(f0);
      perUpdate.push(frees.length);
      for (let i = 1; i < frees.length; i++) {
        const [px, pz] = frees[i - 1]!;
        const [x, z] = frees[i]!;
        expect(notBefore(key, px, pz, x, z), `update ${u}: (${x}, ${z}) freed after (${px}, ${pz})`).toBe(true);
      }
      await flush();
      // A few jobs settle per update, so jobs are in flight (pinning their 3 × 3) while the next frees run.
      for (let i = 0; i < 6 && w.fake.pending.length > 0; i++) { w.settle(pick(w.fake.pending.length)); await flush(); }
    }
    expect(perUpdate[0]).toBe(FREES_PER_FRAME);
    expect(Math.max(...perUpdate)).toBeLessThanOrEqual(FREES_PER_FRAME);
    expect(perUpdate.filter((n) => n === FREES_PER_FRAME).length).toBeGreaterThan(5);
    await settleDown(w, c, cam(0, 0), pick);
    // The fake flags a free under a pending job that reads or writes the column (its pins, or busy).
    expect(w.fake.violations).toEqual([]);
    expect(read(c).stale).toBe(0);
  });

  test('a stale column busy at apply is freed after its job settles', async () => {
    const rd = 6;
    const { w, c } = make({ rd, workers: 5 });
    c.update(cam(0, 0));
    await flush();
    while (!w.fake.pending.some((p) => p.stage === 'D')) { w.settle(); await flush(); }
    const y = w.fake.pending.find((p) => p.stage === 'D')!;
    const isY = (p: Issued): boolean => p.stage === 'D' && p.cx === y.cx && p.cz === y.cz;
    applyTo(w, c, 2);
    const f0 = w.fake.frees.length;
    for (let u = 0; u < 6; u++) {
      c.update(cam(0, 0));
      await flush();
      for (let i = 0; i < 30; i++) {
        const j = w.fake.pending.findIndex((p) => !isY(p));
        if (j < 0) break;
        w.settle(j);
        await flush();
      }
    }
    // The frees passed Y (columns of a larger T key went), but Y, busy, stayed.
    const key = (x: number, z: number): number => tKey(x, z, 0, 0, rd);
    expect(w.fake.frees.slice(f0).some(([x, z]) => notBefore(key, y.cx, y.cz, x, z))).toBe(true);
    expect(has(w.fake.frees.slice(f0), y.cx, y.cz)).toBe(false);
    expect(w.fake.violations).toEqual([]);
    w.settle(w.fake.pending.findIndex(isY));
    await flush();
    const f1 = w.fake.frees.length;
    await settleDown(w, c, cam(0, 0), lcg(5));
    expect(has(w.fake.frees.slice(f1), y.cx, y.cz)).toBe(true);
    expect(w.fake.records.get(slotOf(y.cx, y.cz))).toMatchObject({ cx: y.cx, cz: y.cz, status: 3, epoch: 2 });
    expect(w.fake.violations).toEqual([]);
    const n = read(c);
    expect([n.stale, n.MESH.done]).toEqual([0, n.MESH.needed]);
  });

  test('a column at the applied epoch is never freed (an undo keeps it)', async () => {
    const rd = 6;
    const { w, c } = make({ rd, workers: 5 });
    await fill(w, c, cam(0, 0), 4242);
    applyTo(w, c, 2);
    const pick = lcg(99);
    await steps(w, c, cam(0, 0), pick, 3, 20);
    // The columns still at epoch 1 (never freed under 2) are current again after the undo.
    const kept = [...w.fake.records.values()].filter((r) => r.epoch === 1).map((r) => [r.cx, r.cz] as const);
    expect(kept.length).toBeGreaterThan(100);
    applyTo(w, c, 1);
    const f0 = w.fake.frees.length;
    const mark = w.fake.issued.length;
    await settleDown(w, c, cam(0, 0), pick);
    expect(w.fake.violations).toEqual([]);
    const frees = w.fake.frees.slice(f0);
    expect(frees.length).toBeGreaterThan(0);
    for (const [x, z] of kept) {
      expect(has(frees, x, z), `(${x}, ${z}) freed`).toBe(false);
      expect(w.fake.issued.slice(mark).some((j) => j.cx === x && j.cz === z && j.stage === 'T'), `(${x}, ${z}) regenerated`).toBe(false);
    }
    const n = read(c);
    expect([n.stale, n.epoch]).toEqual([0, 1]);
    expect(doneOf(n)).toEqual({ T: n.T.needed, D: n.D.needed, L: n.L.needed, MESH: n.MESH.needed });
  });

  test('no D, L or MESH is issued while its 3 × 3 is not all at the applied epoch (the fake checks every issue against its records\' epochs)', async () => {
    const rd = 6;
    const { w, c } = make({ rd, workers: 5 });
    await fill(w, c, cam(0, 0), 4242);
    const mark = w.fake.issued.length;
    applyTo(w, c, 2);
    const pick = lcg(3);
    await steps(w, c, cam(0, 0), pick, 10, 12);
    applyTo(w, c, 3);
    await settleDown(w, c, cam(0, 0), pick);
    expect(w.fake.violations).toEqual([]);
    const after = perStage(w.fake.issued.slice(mark));
    expect(after.D).toBeGreaterThan(0);
    expect(after.L).toBeGreaterThan(0);
    expect(after.MESH).toBeGreaterThan(0);
    expect(read(c).stale).toBe(0);
  });

  test('a terrain Apply while D waits: with the new protos of (0, 0)\'s 5 × 5 all in but (2, 0), still of the old epoch, its D is not issued; when the new (2, 0) lands, it is', async () => {
    const { w, c } = make({ rd: 4, workers: 5 });
    await fill(w, c, cam(0, 0));
    // A hold keeps (2, 0), and only it, from being freed: it stays loaded with its old proto alive.
    c.simHold(2, 0);
    applyTo(w, c, 2);
    const mark = w.fake.issued.length;
    const newD = (): number => w.fake.issued.slice(mark).filter((j) => j.stage === 'D' && j.cx === 0 && j.cz === 0).length;
    await settleDown(w, c, cam(0, 0), lcg(21));
    for (let dz = -2; dz <= 2; dz++) {
      for (let dx = -2; dx <= 2; dx++) {
        const r = w.fake.records.get(slotOf(dx, dz))!;
        if (dx === 2 && dz === 0) expect([r.epoch, r.status, r.alive]).toEqual([1, 3, true]);
        else expect([r.epoch, r.status >= 1], `(${dx}, ${dz})`).toEqual([2, true]);
      }
    }
    expect(newD()).toBe(0);
    c.simUnhold(2, 0);
    await settleDown(w, c, cam(0, 0), lcg(22));
    expect(newD()).toBe(1);
    expect(w.fake.violations).toEqual([]);
    const n = read(c);
    expect([n.stale, n.MESH.done]).toEqual([0, n.MESH.needed]);
  });

  test('a MESH in flight at apply and settling after it is not staged (dropped, as its seq is superseded)', async () => {
    const { w, c } = make({ rd: 6, workers: 5 });
    c.update(cam(0, 0));
    await flush();
    while (!w.fake.pending.some((p) => p.stage === 'MESH')) { w.settle(); await flush(); }
    const i = w.fake.pending.findIndex((p) => p.stage === 'MESH');
    const m = w.fake.pending[i]!;
    applyTo(w, c, 2);
    const staged = w.fake.stages.length;
    const dropped = read(c).dropped;
    w.settle(i);
    await flush();
    expect(w.fake.stages.slice(staged).some((s) => s.cx === m.cx && s.cz === m.cz)).toBe(false);
    expect(read(c).dropped).toBe(dropped + 1);
    await settleDown(w, c, cam(0, 0), lcg(8));
    expect(w.fake.violations).toEqual([]);
    const at = w.fake.stages.flatMap((s, k) => (s.cx === m.cx && s.cz === m.cz ? [w.fake.stageEpochs[k]] : []));
    expect(at).toEqual([2]);
  });

  test('stale meshes outside the MESH set are removed after apply, ≤ 64 per update', async () => {
    // A fill at RD 12, then RD 11: the meshes between the RD 11 disc and its keepMesh (RD + 1 = the RD 12 disc) stay
    // shown outside the MESH set (SP4b's hysteresis), more than 64 of them.
    const { w, c } = make({ rd: 12 });
    await fill(w, c, cam(0, 0));
    c.setRenderDistance(11);
    await fill(w, c, cam(0, 0));
    expect(w.fake.removes).toEqual([]);
    const mesh = new Set(setKeys('MESH', 11, 0, 0));
    const ring = [...w.fake.revealed].filter((k) => !mesh.has(k));
    expect(ring.length).toBeGreaterThan(MESH_REMOVALS_PER_FRAME);
    expect(w.fake.violations).toEqual([]);
    applyTo(w, c, 2);
    const d = deltas(w);
    c.update(cam(0, 0));
    const first = w.fake.removes.slice(-d().removes);
    c.update(cam(0, 0));
    expect(d().removes).toBe(ring.length - MESH_REMOVALS_PER_FRAME);
    expect(first.length).toBe(MESH_REMOVALS_PER_FRAME);
    for (const [x, z] of w.fake.removes) expect(mesh.has(colKey(x, z)), `(${x}, ${z}) removed`).toBe(false);
    expect(new Set(w.fake.removes.map(([x, z]) => colKey(x, z)))).toEqual(new Set(ring));
    await settleDown(w, c, cam(0, 0), lcg(12));
    expect(w.fake.violations).toEqual([]);
    expect([...w.fake.revealed].every((k) => mesh.has(k))).toBe(true);
    expect(read(c).stale).toBe(0);
  });

  test('adopt frees and stages nothing; an Apply of the epoch already applied frees nothing', async () => {
    for (const how of ['adopt', 'apply'] as const) {
      const { w, c } = make({ rd: 4 });
      await fill(w, c, cam(0, 0));
      const side = (): number[] => [w.fake.issued.length, w.fake.frees.length, w.fake.stages.length, w.fake.unstages.length, w.fake.removes.length];
      const before = side();
      if (how === 'adopt') {
        w.fake.generation++;
        c.adopt(w.fake.generation);
      } else {
        applyTo(w, c, 1);
      }
      for (let i = 0; i < 5; i++) await fill(w, c, cam(0, 0));
      expect(side(), how).toEqual(before);
      const n = read(c);
      expect([n.stale, n.epoch], how).toEqual([0, 1]);
      expect(doneOf(n), how).toEqual({ T: 277, D: 157, L: 109, MESH: 69 });
      expect(w.fake.violations).toEqual([]);
    }
  });

  test('the sink column: apply, let 30 stale columns be freed with their old meshes kept, then move the camera 40 columns (and teleport 640) before they regenerate: every column the fake sink holds is tracked by its slot or was removed, and the removals name the old columns', async () => {
    for (const to of [40, 640]) {
      const rd = 6;
      const { w, c } = make({ rd, workers: 5 });
      await fill(w, c, cam(0, 0), 4242);
      const old = [...w.fake.revealed];
      // Applied under a generation the pool does not hold yet: the frees run (in `update`) and nothing is issued, so the
      // freed columns keep their old meshes and do not regenerate.
      c.apply({ epoch: 2, generation: 1, from: 'T' });
      const f0 = w.fake.frees.length;
      const n = w.fake.issued.length;
      c.update(cam(0, 0));
      c.update(cam(0, 0));
      const freed = w.fake.frees.slice(f0);
      expect(freed.length).toBeGreaterThanOrEqual(30);
      expect(w.fake.issued.length).toBe(n);
      for (const [x, z] of freed) expect(w.fake.revealed.has(colKey(x, z)), `(${x}, ${z}) kept its mesh`).toBe(true);
      expect(w.fake.removes).toEqual([]);
      w.fake.generation = 1;
      // The move's classification removes each kept mesh before its slot follows another column (C1), outside the
      // 64 mesh removals of the frame, so they are all gone after the first update there.
      c.update(cam(to, 0));
      for (const [x, z] of freed) expect(has(w.fake.removes, x, z), `(${x}, ${z}) removed at the move (to ${to})`).toBe(true);
      await settleDown(w, c, cam(to, 0), lcg(4242));
      expect(w.fake.violations, `to ${to}`).toEqual([]);
      expect(w.fake.events).toEqual([]);
      const { held, strays } = replaySink(w);
      expect(strays).toEqual([]);
      expect([...held].sort((a, b) => a - b)).toEqual([...w.fake.revealed].sort((a, b) => a - b));
      // Tracked by its slot: every held column lies in keepMesh around the camera (inside the window, where a slot's
      // window column is the column itself).
      const keep = new Set(w.fake.stages.filter((s) => hasFlag(M_KEEP_MESH, s.cx, s.cz, to, 0, rd)).map((s) => colKey(s.cx, s.cz)));
      for (const k of held) expect(keep.has(k), `${k} held outside keepMesh around (${to}, 0)`).toBe(true);
      const removed = new Set(w.fake.removes.map(([x, z]) => colKey(x, z)));
      for (const [x, z] of freed) expect(removed.has(colKey(x, z)), `(${x}, ${z}) removed`).toBe(true);
      for (const k of old) expect(removed.has(k)).toBe(true);
      for (const k of setKeys('MESH', rd, to, 0)) expect(w.fake.revealedEpoch.get(k)).toBe(2);
    }
  });

  test('a first reveal dropped at apply (unstage true with nothing shown): the sink holds nothing for the column, so no later move removes it, and it is meshed again at the new epoch', async () => {
    const rd = 6;
    const { w, c } = make({ rd, workers: 5 });
    c.update(cam(0, 0));
    await flush();
    const pick = lcg(23);
    while (w.fake.stages.length < 20) { w.settle(pick(w.fake.pending.length)); await flush(); }
    const held = w.fake.revealed.size;
    w.fake.unstageReturns = () => true;
    applyTo(w, c, 2);
    expect(w.fake.unstages).toHaveLength(held);
    expect(w.fake.revealed.size).toBe(0);
    await settleDown(w, c, cam(40, 0), pick);
    expect(w.fake.violations).toEqual([]);
    expect(w.fake.events).toEqual([]);
    expect(w.fake.removes).toEqual([]);
    for (const k of setKeys('MESH', rd, 40, 0)) expect(w.fake.revealedEpoch.get(k)).toBe(2);
    const n = read(c);
    expect([n.stale, n.MESH.done]).toEqual([0, n.MESH.needed]);
  });

  test('the mesh epochs (1): right after a teleport and during the first fill counts.stale is 0 (Absent columns are needed, not stale)', async () => {
    const { w, c } = make({ rd: 6, workers: 5 });
    const k = createCoordinatorCounts();
    const pick = lcg(61);
    for (const at of [cam(0, 0), cam(640, 0)]) {
      c.update(at);
      await flush();
      expect(c.counts(k).stale).toBe(0);
      for (let u = 0; u < 60; u++) {
        while (w.fake.pending.length > 0) {
          w.settle(pick(w.fake.pending.length));
          await flush();
          expect(c.counts(k).stale).toBe(0);
        }
        c.update(at);
        await flush();
        expect(c.counts(k).stale).toBe(0);
      }
      expect(c.counts(k).MESH.done).toBe(k.MESH.needed);
    }
    expect(w.fake.violations).toEqual([]);
  });

  test('the mesh epochs (2): apply A → B, X freed with its A mesh shown, undo to A before X\'s B payload is staged: X regenerates as A, is marked meshed without a MESH, and MESH done reaches needed', async () => {
    const rd = 6;
    const { w, c } = make({ rd, workers: 5 });
    await fill(w, c, cam(0, 0), 4242);
    const mark = w.fake.issued.length;
    const staged = w.fake.stages.length;
    applyTo(w, c, 2);
    const f0 = w.fake.frees.length;
    c.update(cam(0, 0));
    const [xx, xz] = w.fake.frees[f0]!;
    const x = colKey(xx, xz);
    expect(w.fake.revealedEpoch.get(x)).toBe(1);
    expect(w.fake.shown.get(x)).toBe(1);
    // Undo to A at once: X's B T may be in flight, its B payload is not staged.
    applyTo(w, c, 1);
    const undo = w.fake.issued.length;
    await settleDown(w, c, cam(0, 0), lcg(4242));
    expect(w.fake.violations).toEqual([]);
    expect(w.fake.events).toEqual([]);
    expect(w.fake.records.get(slotOf(xx, xz))).toMatchObject({ cx: xx, cz: xz, status: 3, epoch: 1 });
    expect(w.fake.issued.slice(undo).some((j) => j.stage === 'T' && j.cx === xx && j.cz === xz)).toBe(true);
    expect(w.fake.issued.slice(mark).some((j) => j.stage === 'MESH' && j.cx === xx && j.cz === xz)).toBe(false);
    expect(w.fake.stages.slice(staged).some((s) => s.cx === xx && s.cz === xz)).toBe(false);
    expect(w.fake.removes.some(([a, b]) => a === xx && b === xz)).toBe(false);
    expect(w.fake.revealedEpoch.get(x)).toBe(1);
    const n = read(c);
    expect([n.stale, n.epoch, n.MESH.done]).toEqual([0, 1, n.MESH.needed]);
  });

  test('the mesh epochs (3): X\'s B payload staged, then an undo whose unstage returns true: X still shows A and no MESH is issued for it; with unstage returning false (B already shown), X\'s shown epoch becomes B and it re-meshes as A', async () => {
    for (const drops of [true, false]) {
      const rd = 6;
      const { w, c } = make({ rd, workers: 5 });
      await fill(w, c, cam(0, 0), 4242);
      const staged = w.fake.stages.length;
      applyTo(w, c, 2);
      const f0 = w.fake.frees.length;
      c.update(cam(0, 0));
      // X: the first column freed; run until its B payload is staged.
      const [xx, xz] = w.fake.frees[f0]!;
      const x = colKey(xx, xz);
      const pick = lcg(4242);
      const stagedB = (): boolean => w.fake.stages.slice(staged).some((s) => s.cx === xx && s.cz === xz);
      for (let u = 0; u < 200 && !stagedB(); u++) {
        await flush();
        for (let i = 0; i < 4 && w.fake.pending.length > 0 && !stagedB(); i++) { w.settle(pick(w.fake.pending.length)); await flush(); }
        if (!stagedB()) c.update(cam(0, 0));
      }
      expect(stagedB()).toBe(true);
      expect([w.fake.shown.get(x), w.fake.staged.get(x)]).toEqual([1, 2]);
      w.fake.unstageReturns = (cx, cz) => drops && cx === xx && cz === xz;
      const undo = w.fake.issued.length;
      const s0 = w.fake.stages.length;
      applyTo(w, c, 1);
      expect(has(w.fake.unstages, xx, xz)).toBe(true);
      expect(w.fake.revealedEpoch.get(x), `drops ${drops}`).toBe(drops ? 1 : 2);
      expect(w.fake.shown.get(x)).toBe(drops ? 1 : 2);
      await settleDown(w, c, cam(0, 0), pick);
      expect(w.fake.violations, `drops ${drops}`).toEqual([]);
      expect(w.fake.events).toEqual([]);
      const meshes = w.fake.issued.slice(undo).filter((j) => j.stage === 'MESH' && j.cx === xx && j.cz === xz).length;
      const stagesX = w.fake.stages.flatMap((s, k) => (k >= s0 && s.cx === xx && s.cz === xz ? [w.fake.stageEpochs[k]] : []));
      if (drops) {
        expect(meshes).toBe(0);
        expect(stagesX).toEqual([]);
      } else {
        expect(meshes).toBe(1);
        expect(stagesX).toEqual([1]);
      }
      expect(w.fake.records.get(slotOf(xx, xz))).toMatchObject({ cx: xx, cz: xz, status: 3, epoch: 1 });
      expect(w.fake.revealedEpoch.get(x)).toBe(1);
      const n = read(c);
      expect([n.stale, n.epoch, n.MESH.done]).toEqual([0, 1, n.MESH.needed]);
    }
  });

  test('Review Focus 1: apply A → B, 20 updates, apply C, 20 updates, apply B again, jobs settling in LCG order (seed 4242): every MESH-set column ends shown at B, stage is never called with stagedEpoch ≠ 0, the fake sink never shows two seqs for a column, counts.stale reaches 0, and no column is freed while pinned or busy', async () => {
    const rd = 6;
    const { w, c } = make({ rd, workers: 5 });
    await fill(w, c, cam(0, 0), 4242);
    const pick = lcg(4242);
    applyTo(w, c, 2);
    // After the first Apply some B payloads wait for their reveal at the next one (dropped) and some are shown.
    const coin = lcg(7);
    w.fake.unstageReturns = () => coin(2) === 0;
    await steps(w, c, cam(0, 0), pick, 20, 10);
    expect(read(c).stale).toBeGreaterThan(0);
    applyTo(w, c, 3);
    await steps(w, c, cam(0, 0), pick, 20, 10);
    expect(read(c).stale).toBeGreaterThan(0);
    applyTo(w, c, 2);
    await settleDown(w, c, cam(0, 0), pick);
    // The fake flags a free under a pin or a job, a stage over a pending payload or at an epoch already held, and a D, L
    // or MESH whose 3 × 3 is not at the applied epoch; the coordinator's own stage assertion would be a fatal event.
    expect(w.fake.violations).toEqual([]);
    expect(w.fake.events).toEqual([]);
    expect(w.fake.unstages.length).toBeGreaterThan(0);
    // Never two seqs for a column: each (column, seq) staged once, and never over a pending payload (above).
    expect(new Set(w.fake.stages.map((s) => `${s.cx},${s.cz},${s.seq}`)).size).toBe(w.fake.stages.length);
    for (const k of setKeys('MESH', rd, 0, 0)) expect(w.fake.revealedEpoch.get(k), `${k}`).toBe(2);
    const n = read(c);
    expect([n.stale, n.epoch]).toEqual([0, 2]);
    expect(doneOf(n)).toEqual({ T: n.T.needed, D: n.D.needed, L: n.L.needed, MESH: n.MESH.needed });
  });

  test('Review Focus 5: teleport 640 columns east at RD 6, 10 updates later apply epoch 2: no ghost, every old-place column removed, every MESH-set column ends shown at epoch 2, stage never over a pending payload, and the first 16 T after the Apply are nearest-first from the new place', async () => {
    const rd = 6;
    const { w, c } = make({ rd, workers: 5 });
    await fill(w, c, cam(0, 0), 4242);
    const old = [...w.fake.revealed];
    const pick = lcg(4242);
    await steps(w, c, cam(640, 0), pick, 10, 10);
    const mark = w.fake.issued.length;
    applyTo(w, c, 2);
    await settleDown(w, c, cam(640, 0), pick);
    expect(w.fake.violations).toEqual([]);
    expect(w.fake.events).toEqual([]);
    const { held, strays } = replaySink(w);
    expect(strays).toEqual([]);
    const keep = new Set(w.fake.stages.filter((s) => hasFlag(M_KEEP_MESH, s.cx, s.cz, 640, 0, rd)).map((s) => colKey(s.cx, s.cz)));
    for (const k of held) expect(keep.has(k), `${k} held outside keepMesh around (640, 0)`).toBe(true);
    const removed = new Set(w.fake.removes.map(([x, z]) => colKey(x, z)));
    for (const k of old) expect(removed.has(k)).toBe(true);
    for (const k of setKeys('MESH', rd, 640, 0)) expect(w.fake.revealedEpoch.get(k)).toBe(2);
    const ts = w.fake.issued.slice(mark).filter((j) => j.stage === 'T').slice(0, 16);
    expect(ts).toHaveLength(16);
    const key = (x: number, z: number): number => streamScore(x - 640, z, 0, -1, STAGE_BONUS.T);
    for (let i = 1; i < ts.length; i++) expect(notBefore(key, ts[i - 1]!.cx, ts[i - 1]!.cz, ts[i]!.cx, ts[i]!.cz), `T ${i}`).toBe(true);
    const n = read(c);
    expect([n.stale, n.epoch, n.MESH.done]).toEqual([0, 2, n.MESH.needed]);
  });

  test('a column skipped at T under one draft is retried under the next applied one: apply clears the failed mark and retries of a stage-0 column, so the world settles with nothing stale (final review ENG-2)', async () => {
    let failing = false;
    const boom = new Error('INTERNAL: boom');
    const { w, c } = make({ rd: 4, failOf: (j) => (failing && j.stage === 'T' && j.cx === 1 && j.cz === 1 ? boom : null) });
    await fill(w, c, cam(0, 0));
    const pick = lcg(4242);
    // Draft 2 makes (1, 1)'s T fail twice: the column is skipped, its 3 × 3 never reaches D or MESH under epoch 2.
    failing = true;
    applyTo(w, c, 2);
    await settleDown(w, c, cam(0, 0), pick);
    expect(w.fake.events).toEqual([{ kind: 'skipped', cx: 1, cz: 1 }]);
    expect(c.isSkipped(1, 1)).toBe(true);
    // Stuck until the next Apply: stale, with no job in flight or queued (the overlay's signal that nothing regenerates,
    // final review WLD-3).
    const stuck = read(c);
    expect(stuck.stale).toBeGreaterThan(0);
    expect([stuck.T, stuck.D, stuck.L, stuck.MESH].map((k) => k.inFlight + k.queued)).toEqual([0, 0, 0, 0]);
    const ts = issuedOf(w, 'T', 1, 1);
    // Draft 3 generates (1, 1) fine: the Apply retries it, and the world settles at epoch 3 with nothing stale.
    failing = false;
    applyTo(w, c, 3);
    await settleDown(w, c, cam(0, 0), pick);
    expect(c.isSkipped(1, 1)).toBe(false);
    expect(issuedOf(w, 'T', 1, 1)).toBeGreaterThan(ts);
    const n = read(c);
    expect([n.stale, n.failed, n.epoch]).toEqual([0, 0, 3]);
    expect(doneOf(n)).toEqual({ T: n.T.needed, D: n.D.needed, L: n.L.needed, MESH: n.MESH.needed });
    for (const k of setKeys('MESH', 4, 0, 0)) expect(w.fake.revealedEpoch.get(k)).toBe(3);
    expect(w.fake.violations).toEqual([]);
    expect(w.fake.events).toEqual([{ kind: 'skipped', cx: 1, cz: 1 }]);
  });
});

/** The 3 × 3 around (cx, cz). */
const around = (cx: number, cz: number): Array<readonly [number, number]> => {
  const out: Array<readonly [number, number]> = [];
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) out.push([cx + dx, cz + dz]);
  return out;
};

/** The fake's record of (cx, cz), when that column holds it. */
const recordOf = (w: World, cx: number, cz: number) => {
  const r = w.fake.records.get(slotOf(cx, cz));
  return r !== undefined && r.cx === cx && r.cz === cz ? r : undefined;
};

/**
 * An edit as the sim writes it (SP5a spec §2.2, §2.3): the edited column's block version and its 3 × 3's light versions
 * move, so a job that read them before is dropped at intake.
 */
function editRecords(w: World, cx: number, cz: number): void {
  recordOf(w, cx, cz)!.block++;
  for (const [x, z] of around(cx, cz)) {
    const r = recordOf(w, x, z);
    if (r !== undefined) r.light++;
  }
}

describe('createCoordinator: the edit gate and the sim\'s pins (SP5a spec §2.1, §2.7)', () => {
  test('after the fill, editState of a column 2 inside the MESH set is 0; of a MESH-edge column whose neighbours are Published and unmeshed, 0; of an L-ring column (its 3 × 3 holds Decorated D-ring columns) or a column with an absent neighbour, 1 (rulings R13)', async () => {
    const rd = 6;
    const { w, c } = make({ rd });
    await fill(w, c, cam(0, 0));
    expect(c.editState(0, 0)).toBe(0);
    const R = rd + KEEP_VOXELS_EXTRA + 1;
    let edges = 0;
    let rings = 0;
    let absents = 0;
    for (let cz = -R; cz <= R; cz++) {
      for (let cx = -R; cx <= R; cx++) {
        const nine = around(cx, cz);
        const statuses = nine.map(([x, z]) => recordOf(w, x, z)?.status ?? 0);
        // The gate from the fake's records: all nine Published (every record is at the applied epoch, 1).
        const want = statuses.every((s) => s === 3) ? 0 : 1;
        expect(c.editState(cx, cz), `(${cx}, ${cz})`).toBe(want);
        if (inSet('MESH', cx, cz, 0, 0, rd)) {
          expect(want, `(${cx}, ${cz}) in the MESH set`).toBe(0);
          if (nine.some(([x, z]) => !inSet('MESH', x, z, 0, 0, rd))) {
            edges++;
            // Its neighbours outside the MESH set are Published and unmeshed (the L ring).
            for (const [x, z] of nine.filter(([x, z]) => !inSet('MESH', x, z, 0, 0, rd))) expect(w.fake.revealed.has(colKey(x, z))).toBe(false);
          }
        } else if (inSet('L', cx, cz, 0, 0, rd)) {
          expect(statuses).toContain(2);
          expect(want, `(${cx}, ${cz}) in the L ring`).toBe(1);
          rings++;
        } else if (statuses.includes(0)) {
          expect(want).toBe(1);
          absents++;
        }
      }
    }
    expect([edges > 0, rings > 0, absents > 0]).toEqual([true, true, true]);
    expect(c.editState(100, 100)).toBe(1);
    expect(w.fake.violations).toEqual([]);
  });

  test('a MESH in flight on a column leaves its editState 0', async () => {
    const { w, c } = make({ rd: 4 });
    c.update(cam(0, 0));
    await flush();
    let seen = 0;
    while (w.fake.pending.length > 0) {
      for (const p of w.fake.pending) {
        if (p.stage !== 'MESH') continue;
        expect(c.editState(p.cx, p.cz), `MESH in flight at (${p.cx}, ${p.cz})`).toBe(0);
        seen++;
      }
      w.settle();
      await flush();
    }
    expect(seen).toBeGreaterThan(0);
    expect(w.fake.violations).toEqual([]);
  });

  test('after apply, a stale column\'s editState is 2 until a column of its 3 × 3 is freed, then 1 while any of them is regenerated, then 0 once all nine are Published at the new epoch (rulings R13)', async () => {
    const rd = 6;
    const { w, c } = make({ rd, workers: 5 });
    await fill(w, c, cam(0, 0), 4242);
    const [X, Z] = [2, 1];
    const nine = around(X, Z);
    expect(c.editState(X, Z)).toBe(0);
    applyTo(w, c, 2);
    const f0 = w.fake.frees.length;
    const seen: number[] = [];
    const check = (when: string): void => {
      const freed = nine.some(([x, z]) => has(w.fake.frees.slice(f0), x, z));
      const regenerated = nine.every(([x, z]) => recordOf(w, x, z)?.status === 3 && recordOf(w, x, z)?.epoch === 2);
      const want = regenerated ? 0 : freed ? 1 : 2;
      const got = c.editState(X, Z);
      expect(got, when).toBe(want);
      if (seen[seen.length - 1] !== got) seen.push(got);
    };
    check('at apply');
    const pick = lcg(31);
    for (let u = 0; u < 400 && seen[seen.length - 1] !== 0; u++) {
      c.update(cam(0, 0));
      check(`update ${u}`);
      await flush();
      for (let i = 0; i < 6 && w.fake.pending.length > 0; i++) {
        w.settle(pick(w.fake.pending.length));
        await flush();
        check(`update ${u}, settle ${i}`);
      }
    }
    expect(seen).toEqual([2, 1, 0]);
    expect(w.fake.violations).toEqual([]);
  });

  test('a pinned column beyond keepVoxels is not freed over 50 updates; after simUnpin it is freed in the next update', async () => {
    const rd = 4;
    const { w, c } = make({ rd });
    await fill(w, c, cam(0, 0));
    expect(c.editState(-4, 0)).toBe(0);
    c.simPin(-4, 0);
    // From (7, 0) the columns 11 or more to the west lie beyond keepVoxels (RD + 6).
    const beyond = around(-4, 0).filter(([x, z]) => !hasFlag(M_KEEP_VOXELS, x, z, 7, 0, rd));
    expect(beyond.length).toBe(6);
    for (let u = 0; u < 50; u++) await fill(w, c, cam(7, 0));
    expect(w.fake.frees.length).toBeGreaterThan(0);
    for (const [x, z] of beyond) expect(has(w.fake.frees, x, z), `(${x}, ${z}) freed while pinned`).toBe(false);
    c.simUnpin(-4, 0);
    const f0 = w.fake.frees.length;
    c.update(cam(7, 0));
    const frees = w.fake.frees.slice(f0);
    for (const [x, z] of beyond) expect(has(frees, x, z), `(${x}, ${z}) freed after simUnpin`).toBe(true);
    expect(frees.length).toBe(beyond.length);
    expect(w.fake.violations).toEqual([]);
  });

  test('Review Focus 5: a stale column pinned at apply is freed after simUnpin with no camera move, then regenerated', async () => {
    const rd = 6;
    const { w, c } = make({ rd, workers: 5 });
    await fill(w, c, cam(0, 0), 4242);
    expect(c.editState(0, 0)).toBe(0);
    c.simPin(0, 0);
    applyTo(w, c, 2);
    const f0 = w.fake.frees.length;
    const pick = lcg(7);
    await settleDown(w, c, cam(0, 0), pick);
    // Every other stale column was freed; the pinned nine were not, and stay stale.
    expect(w.fake.frees.length - f0).toBeGreaterThan(100);
    const nine = around(0, 0);
    for (const [x, z] of nine) {
      expect(has(w.fake.frees.slice(f0), x, z), `(${x}, ${z}) freed while pinned`).toBe(false);
      expect(recordOf(w, x, z)).toMatchObject({ status: 3, epoch: 1 });
    }
    expect(c.editState(0, 0)).toBe(2);
    expect(read(c).stale).toBeGreaterThanOrEqual(9);
    c.simUnpin(0, 0);
    const f1 = w.fake.frees.length;
    c.update(cam(0, 0));
    const frees = w.fake.frees.slice(f1);
    for (const [x, z] of nine) expect(has(frees, x, z), `(${x}, ${z}) freed after simUnpin`).toBe(true);
    await settleDown(w, c, cam(0, 0), pick);
    for (const [x, z] of nine) expect(recordOf(w, x, z), `(${x}, ${z}) regenerated`).toMatchObject({ status: 3, epoch: 2 });
    expect(c.editState(0, 0)).toBe(0);
    const n = read(c);
    expect([n.stale, n.MESH.done]).toEqual([0, n.MESH.needed]);
    expect(w.fake.violations).toEqual([]);
  });

  test('simUnpinAll releases 3 overlapping pins and the frees follow', async () => {
    const rd = 4;
    const { w, c } = make({ rd });
    await fill(w, c, cam(0, 0));
    const pins = [[-4, 0], [-4, 1], [-3, 0]] as const;
    for (const [x, z] of pins) {
      expect(c.editState(x, z), `(${x}, ${z})`).toBe(0);
      c.simPin(x, z);
    }
    const beyond = new Map<number, readonly [number, number]>();
    for (const [px, pz] of pins) {
      for (const [x, z] of around(px, pz)) if (!hasFlag(M_KEEP_VOXELS, x, z, 7, 0, rd)) beyond.set(colKey(x, z), [x, z]);
    }
    expect(beyond.size).toBe(8);
    for (let u = 0; u < 50; u++) await fill(w, c, cam(7, 0));
    for (const [x, z] of beyond.values()) expect(has(w.fake.frees, x, z), `(${x}, ${z}) freed while pinned`).toBe(false);
    c.simUnpinAll();
    const f0 = w.fake.frees.length;
    c.update(cam(7, 0));
    const frees = w.fake.frees.slice(f0);
    for (const [x, z] of beyond.values()) expect(has(frees, x, z), `(${x}, ${z}) freed after simUnpinAll`).toBe(true);
    expect(frees.length).toBe(beyond.size);
    expect(w.fake.violations).toEqual([]);
  });

  test('simUnpinAll then simUnpin of the same 3 × 3 leaves every count 0 and the column freeable in the next update', async () => {
    const rd = 4;
    const { w, c } = make({ rd });
    await fill(w, c, cam(0, 0));
    c.simPin(-4, 0);
    const beyond = around(-4, 0).filter(([x, z]) => !hasFlag(M_KEEP_VOXELS, x, z, 7, 0, rd));
    for (let u = 0; u < 50; u++) await fill(w, c, cam(7, 0));
    for (const [x, z] of beyond) expect(has(w.fake.frees, x, z)).toBe(false);
    c.simUnpinAll();
    // The late reply's simUnpin: a count at 0 stays 0 (a wrap to 65535 would pin the columns for ever).
    c.simUnpin(-4, 0);
    const f0 = w.fake.frees.length;
    c.update(cam(7, 0));
    const frees = w.fake.frees.slice(f0);
    for (const [x, z] of beyond) expect(has(frees, x, z), `(${x}, ${z}) freed`).toBe(true);
    expect(frees.length).toBe(beyond.length);
    expect(w.fake.violations).toEqual([]);
  });

  test('no L is issued for a column whose 3 × 3 includes a Published edited column while editState is 0 (an L needs a Decorated column, which the gate excludes): 200 random pinned edits during a fill drop no L, and each column\'s L is issued exactly once', async () => {
    const rd = 6;
    const { w, c } = make({ rd, workers: 5 });
    const pick = lcg(2027);
    // The step's action from its own generator, modulo a prime: the low bits of one LCG drawn twice per step alternate.
    const action = lcg(4243);
    const candidates = stageOffsets(rd).T;
    const inFlightEdits: Array<readonly [number, number]> = [];
    const near = (a: Issued, x: number, z: number): boolean => Math.abs(a.cx - x) <= 1 && Math.abs(a.cz - z) <= 1;
    let posted = 0;
    let duringFill = 0;
    let checked = 0;
    /** Every L issued since the last check: none reads a column with an edit in flight. */
    const checkIssued = (): void => {
      for (; checked < w.fake.issued.length; checked++) {
        const j = w.fake.issued[checked]!;
        if (j.stage !== 'L') continue;
        for (const [x, z] of inFlightEdits) expect(near(j, x, z), `L at (${j.cx}, ${j.cz}) issued beside the edit at (${x}, ${z})`).toBe(false);
      }
    };
    c.update(cam(0, 0));
    await flush();
    for (let step = 0; step < 100_000; step++) {
      checkIssued();
      if (posted === 200 && inFlightEdits.length === 0 && w.fake.pending.length === 0) break;
      const r = action(1009);
      if (r < 252 && posted < 200) {
        const open = candidates.filter(([dx, dz]) => c.editState(dx, dz) === 0);
        if (open.length === 0) continue;
        const [x, z] = open[pick(open.length)]!;
        // The edit's 3 × 3 is Published, so no L in flight reads the edited column.
        for (const p of w.fake.pending) if (p.stage === 'L') expect(near(p, x, z), `edit at (${x}, ${z}) beside the L at (${p.cx}, ${p.cz})`).toBe(false);
        c.simPin(x, z);
        editRecords(w, x, z);
        inFlightEdits.push([x, z]);
        posted++;
        if (!c.firstFill()) duringFill++;
      } else if (r < 504 && inFlightEdits.length > 0) {
        const [x, z] = inFlightEdits.splice(pick(inFlightEdits.length), 1)[0]!;
        c.simUnpin(x, z);
      } else if (w.fake.pending.length > 0) {
        w.settle(pick(w.fake.pending.length));
        await flush();
      } else {
        c.update(cam(0, 0));
        await flush();
      }
    }
    expect(posted).toBe(200);
    expect(duringFill).toBeGreaterThan(100);
    await settleDown(w, c, cam(0, 0), pick);
    checkIssued();
    for (const [dx, dz] of stageOffsets(rd).L) expect(issuedOf(w, 'L', dx, dz), `L issues at (${dx}, ${dz})`).toBe(1);
    expect(w.fake.issued.filter((j) => j.stage === 'L').length).toBe(stageOffsets(rd).L.length);
    const n = read(c);
    expect(doneOf(n)).toEqual({ T: n.T.needed, D: n.D.needed, L: n.L.needed, MESH: n.MESH.needed });
    expect(w.fake.violations).toEqual([]);
    expect(w.fake.events).toEqual([]);
  });

  test('editState allocates nothing (the zeroAlloc.test.ts pattern: under 256 KB over 10,000 calls)', async () => {
    // Two filled coordinators, the second applied to epoch 2 with no update since (every column stale, none freed): a 0,
    // a 1 and a 2 (the scan's every exit).
    const a = make({ rd: 4 });
    await fill(a.w, a.c, cam(0, 0));
    const b = make({ rd: 4 });
    await fill(b.w, b.c, cam(0, 0));
    applyTo(b.w, b.c, 2);
    const cs = [a.c, a.c, b.c, b.c] as const;
    const xs = Int32Array.of(0, 100, 0, 9);
    const zs = Int32Array.of(0, 100, 0, 0);
    expect(Array.from(xs, (x, i) => cs[i]!.editState(x, zs[i]!))).toEqual([0, 1, 2, 1]);
    v8.setFlagsFromString('--expose-gc');
    const gc = runInNewContext('gc') as (o?: { type: 'major' | 'minor' }) => void;
    const JIT_SPACE = /^(code|trusted|shared_trusted)_/;
    const heapUsed = (): number => {
      let b = 0;
      for (const s of v8.getHeapSpaceStatistics()) if (!JIT_SPACE.test(s.space_name)) b += s.space_used_size;
      return b;
    };
    let acc = 0;
    let k = 0;
    const call = (): void => {
      const j = k & 3;
      k++;
      acc += cs[j]!.editState(xs[j]!, zs[j]!);
    };
    for (let i = 0; i < 100_000; i++) call();
    const readings: number[] = [];
    for (let t = 0; t < 3; t++) {
      gc();
      gc();
      const before = heapUsed();
      const profiler = new v8.GCProfiler();
      profiler.start();
      for (let i = 0; i < 10_000; i++) call();
      const after = heapUsed();
      const gcs = profiler.stop()?.statistics.length ?? 0;
      if (gcs > 0) continue;
      readings.push(after - before);
      if (after - before < 256 * 1024) break;
    }
    expect(acc).toBeGreaterThan(0);
    expect(readings.length, 'every attempt saw a GC').toBeGreaterThan(0);
    expect(readings[readings.length - 1]!, `heap growth over 10,000 calls (attempts: ${readings.join(', ')})`).toBeLessThan(256 * 1024);
  });
});

/** Stone at and below y 69, air above (the canned store of `simEdits.test.ts`). */
const CANNED_TOP = 69;

/**
 * A canned 7 × 7 store (columns −3 … 3), as `simEdits.test.ts`'s 5 × 5: every column claimed, its proto written and
 * shared into the final set with the light of one `lightRegion` over the same flat world, the final heightmaps written,
 * then committed Published, protos kept. Edits in column (0, 0) dirty at most its 5 × 5, whose 3 × 3s it holds.
 */
function cannedStore7(): VoxelStore {
  const s = createStore({ shared: false, maxBlockBytes: 32 * 1024 * 1024, maxByteBytes: 32 * 1024 * 1024 });
  const scratch = createLightScratch();
  const r = scratch.region;
  r.blocks.fill(AIR);
  r.blocks.fill(STONE, lightIndex(-15, -64, -15), lightIndex(-15, CANNED_TOP + 1, -15));
  r.fluid.fill(0);
  r.lightBlocking.fill(CANNED_TOP + 1);
  lightRegion(scratch, DEFAULT_LIGHT_TABLES, true);
  const light = Array.from({ length: SECTIONS }, (_, sy) => centreSection(scratch, sy).slice());
  const blocks = Array.from({ length: SECTIONS }, (_, sy) => {
    const b = new Uint16Array(4096);
    for (let ly = 0; ly < 16; ly++) b.fill(sy * 16 - 64 + ly <= CANNED_TOP ? STONE : AIR, ly << 8, (ly + 1) << 8);
    return b;
  });
  const fluid = new Uint8Array(4096);
  for (let cz = -3; cz <= 3; cz++) {
    for (let cx = -3; cx <= 3; cx++) {
      const w = s.claimColumn(cx, cz, 0);
      for (let sy = 0; sy < SECTIONS; sy++) {
        w.setProto(sy, blocks[sy]!, fluid);
        w.shareFinal(sy, light[sy]!);
      }
      writeFinalHeightmaps((_lx, y) => (y <= CANNED_TOP ? STONE : AIR), () => 0, w.aux());
      w.commit(3);
    }
  }
  return s;
}

/** The first difference between two column payloads' meshes, or null when they are byte-identical. */
function payloadDiff(a: ColumnMeshPayload, b: ColumnMeshPayload): string | null {
  if (a.cx !== b.cx || a.cz !== b.cz) return `column (${a.cx}, ${a.cz}) against (${b.cx}, ${b.cz})`;
  const bytes = (v: ArrayBufferView): Buffer => Buffer.from(v.buffer, v.byteOffset, v.byteLength);
  // The content, not `versions`: a neighbour's edit moves the versions of a column whose mesh it leaves unchanged.
  for (const k of ['connectivity', 'position', 'data', 'index', 'rows', 'spheres'] as const) {
    if (!bytes(a[k]).equals(bytes(b[k]))) return k;
  }
  return null;
}

/** The pending job of `w` at (cx, cz) of `stage`, and its index. */
const pendingAt = (w: World, stage: Stage, cx: number, cz: number): number => w.fake.pending.findIndex((p) => p.stage === stage && p.cx === cx && p.cz === cz);

/** The stages of (cx, cz) the sink received, in order. */
const stagesOf = (w: World, cx: number, cz: number) => w.fake.stages.filter((s) => s.cx === cx && s.cz === cz);

describe('createCoordinator: edit remeshes, the edit queue and restaging (SP5a spec §2.6, D22)', () => {
  test('markEdited of a meshed column with total at N, inFlight[3] at N and the fake pool\'s generation moved: its MESH is issued in the same call with edit true', async () => {
    const { w, c } = make({ rd: 4, workers: 4 });
    c.update(cam(0, 0));
    await flush();
    // FIFO until some columns are staged, then the generation jobs first, so the MESHes fill their cap and `total`.
    let X: readonly [number, number] | null = null;
    for (let i = 0; i < 10_000 && X === null && w.fake.pending.length > 0; i++) {
      const n = read(c);
      if (n.MESH.inFlight === 4 && n.T.inFlight + n.D.inFlight + n.L.inFlight === 0) {
        const s = w.fake.stages.find((st) => pendingAt(w, 'MESH', st.cx, st.cz) < 0 && c.editState(st.cx, st.cz) === 0);
        if (s !== undefined) X = [s.cx, s.cz];
      }
      if (X !== null) break;
      const gen = w.fake.pending.findIndex((p) => p.stage !== 'MESH');
      w.settle(w.fake.stages.length < 10 || gen < 0 ? 0 : gen);
      await flush();
    }
    expect(X).not.toBeNull();
    const [x, z] = X!;
    expect(read(c).MESH.inFlight).toBe(4);
    w.fake.generation++;
    const before = w.fake.issued.length;
    c.markEdited([colKey(x, z)]);
    expect(w.fake.issued.slice(before)).toEqual([{ stage: 'MESH', cx: x, cz: z }]);
    expect(w.fake.issuedEdit[before]).toBe(true);
    const n = read(c);
    expect([n.MESH.inFlight, n.T.inFlight + n.D.inFlight + n.L.inFlight]).toEqual([5, 0]);
    // The other MESHes settle; the gate holds the stream until the world adopts the generation.
    await settleAll(w);
    expect(stagesOf(w, x, z).length).toBe(2);
    expect(w.fake.editStaged).toEqual([[x, z]]);
    c.adopt(w.fake.generation);
    await settleDown(w, c, cam(0, 0), lcg(7));
    const done = read(c);
    expect(doneOf(done)).toEqual({ T: done.T.needed, D: done.D.needed, L: done.L.needed, MESH: done.MESH.needed });
    expect([done.dropped, done.editDropped]).toEqual([0, 0]);
    expect(w.fake.violations).toEqual([]);
    expect(w.fake.events).toEqual([]);
  });

  test('a busy slot is issued at its settle', async () => {
    const { w, c } = make({ rd: 4 });
    await fill(w, c, cam(0, 0));
    const before = w.fake.issued.length;
    c.markEdited([colKey(1, 2)]);
    expect(w.fake.issued.length).toBe(before + 1);
    c.markEdited([colKey(1, 2)]);
    // Busy: it waits on the edit queue, nothing more is issued.
    expect(w.fake.issued.length).toBe(before + 1);
    w.settle();
    await flush();
    // The first result is dropped (its editSeq moved) and the queue issues the slot again at that settle.
    expect(read(c).editDropped).toBe(1);
    expect(w.fake.issued.slice(before)).toEqual([{ stage: 'MESH', cx: 1, cz: 2 }, { stage: 'MESH', cx: 1, cz: 2 }]);
    expect(w.fake.issuedEdit.slice(before)).toEqual([true, true]);
    await settleAll(w);
    expect(stagesOf(w, 1, 2).length).toBe(2);
    expect(w.fake.editStaged).toEqual([[1, 2]]);
    expect(read(c).dropped).toBe(0);
    expect(w.fake.violations).toEqual([]);
  });

  test('a MESH in flight when markEdited runs is dropped at intake (editDropped 1, dropped unchanged) and the slot meshes again', async () => {
    const { w, c } = make({ rd: 4 });
    c.update(cam(0, 0));
    await flush();
    let i = -1;
    while (w.fake.pending.length > 0 && (i = w.fake.pending.findIndex((p) => p.stage === 'MESH')) < 0) { w.settle(); await flush(); }
    expect(i).toBeGreaterThanOrEqual(0);
    const { cx, cz } = w.fake.pending[i]!;
    const before = w.fake.issued.length;
    c.markEdited([colKey(cx, cz)]);
    expect(w.fake.issued.length).toBe(before);
    w.settle(i);
    await flush();
    const n = read(c);
    expect([n.editDropped, n.dropped]).toEqual([1, 0]);
    expect(stagesOf(w, cx, cz)).toEqual([]);
    const again = w.fake.issued.findIndex((j, k) => k >= before && j.stage === 'MESH' && j.cx === cx && j.cz === cz);
    expect(again).toBeGreaterThanOrEqual(0);
    expect(w.fake.issuedEdit[again]).toBe(true);
    await settleDown(w, c, cam(0, 0), lcg(3));
    expect(stagesOf(w, cx, cz).length).toBe(1);
    expect(w.fake.editStaged).toEqual([[cx, cz]]);
    const done = read(c);
    expect(doneOf(done)).toEqual({ T: done.T.needed, D: done.D.needed, L: done.L.needed, MESH: done.MESH.needed });
    expect([done.editDropped, done.dropped]).toEqual([1, 0]);
    expect(w.fake.violations).toEqual([]);
    expect(w.fake.events).toEqual([]);
  });

  test('a MESH settling after the sim\'s publish but before its reply (the slot\'s simPins > 0, its versions moved) counts in editDropped, not dropped, and is not fatal while strict', async () => {
    const { w, c } = make({ rd: 4, strict: true });
    c.update(cam(0, 0));
    await flush();
    let i = -1;
    const open = (): number => w.fake.pending.findIndex((p) => p.stage === 'MESH' && c.editState(p.cx, p.cz) === 0);
    while (w.fake.pending.length > 0 && (i = open()) < 0) { w.settle(); await flush(); }
    expect(i).toBeGreaterThanOrEqual(0);
    const { cx, cz } = w.fake.pending[i]!;
    // The edit is posted (its 3 × 3 pinned) and published: the edited column's block version moves. Every MESH that
    // read it is in the pinned 3 × 3, and no L reads it (the gate: its 3 × 3 is Published).
    c.simPin(cx, cz);
    recordOf(w, cx, cz)!.block++;
    const raced = w.fake.pending.filter((p) => Math.abs(p.cx - cx) <= 1 && Math.abs(p.cz - cz) <= 1);
    expect(raced.every((p) => p.stage === 'MESH')).toBe(true);
    w.settle(i);
    await flush();
    let n = read(c);
    expect([n.editDropped, n.dropped]).toEqual([1, 0]);
    expect(w.fake.events).toEqual([]);
    // The other raced MESHes settle while it is pinned: edit drops too.
    for (const p of raced.slice(1)) {
      const k = w.fake.pending.indexOf(p);
      if (k >= 0) { w.settle(k); await flush(); }
    }
    n = read(c);
    expect([n.editDropped, n.dropped]).toEqual([raced.length, 0]);
    // The reply: unpinned, and the dirty column marked.
    c.simUnpin(cx, cz);
    c.markEdited([colKey(cx, cz)]);
    await settleDown(w, c, cam(0, 0), lcg(5));
    n = read(c);
    expect(doneOf(n)).toEqual({ T: n.T.needed, D: n.D.needed, L: n.L.needed, MESH: n.MESH.needed });
    expect(n.dropped).toBe(0);
    expect(stagesOf(w, cx, cz).length).toBe(1);
    expect(w.fake.editStaged).toEqual([[cx, cz]]);
    expect(w.fake.events).toEqual([]);
    expect(w.fake.violations).toEqual([]);
  });

  test('Review Focus 1: 10 markEdited of one column 20 ms apart, each MESH settling 30 ms after issue: never two MESHes of the slot in flight, every raced result in editDropped, no `staged over a pending payload` throw, the column ends staged with the 10th editSeq, onEditStaged called for it', async () => {
    const { w, c } = make({ rd: 4 });
    await fill(w, c, cam(0, 0));
    const [first] = stagesOf(w, 0, 0);
    expect(stagesOf(w, 0, 0).length).toBe(1);
    const stages0 = w.fake.stages.length;
    const issued0 = w.fake.issued.length;
    /** The time each pending job settles: 30 ms after its issue. */
    const due = new Map<Pending, number>();
    let t = 0;
    const stamp = (): void => { for (const p of w.fake.pending) if (!due.has(p)) due.set(p, t + 30); };
    let marks = 0;
    for (;;) {
      const nextMark = marks < 10 ? 20 * marks : Infinity;
      let next: Pending | null = null;
      for (const p of w.fake.pending) if (next === null || due.get(p)! < due.get(next)!) next = p;
      const nextSettle = next === null ? Infinity : due.get(next)!;
      if (nextMark === Infinity && nextSettle === Infinity) break;
      if (nextMark <= nextSettle) {
        t = nextMark;
        // Each edit as the sim publishes it, then its reply's markEdited.
        editRecords(w, 0, 0);
        c.markEdited([colKey(0, 0)]);
        marks++;
      } else {
        t = nextSettle;
        w.settle(w.fake.pending.indexOf(next!));
        await flush();
      }
      stamp();
      expect(w.fake.pending.filter((p) => p.cx === 0 && p.cz === 0).length, `MESHes of (0, 0) in flight at ${t} ms`).toBeLessThanOrEqual(1);
    }
    const issued = w.fake.issued.slice(issued0);
    expect(issued.every((j) => j.stage === 'MESH' && j.cx === 0 && j.cz === 0)).toBe(true);
    expect(w.fake.issuedEdit.slice(issued0).every((e) => e)).toBe(true);
    expect(issued.length).toBeGreaterThan(1);
    const n = read(c);
    // Every result but the last raced a later markEdited.
    expect([n.editDropped, n.dropped]).toEqual([issued.length - 1, 0]);
    expect(w.fake.stages.slice(stages0)).toEqual([{ cx: 0, cz: 0, seq: first!.seq + 10 }]);
    expect(w.fake.editStaged).toEqual([[0, 0]]);
    expect(w.fake.events).toEqual([]);
    expect(w.fake.violations).toEqual([]);
  });

  test('Review Focus 4: after each of 200 random edits through a real store and applyEdits (border and corner ones included), every column of the edited column\'s 3 × 3 (and every column of dirty) re-meshed from scratch equals the payload the fake sink was last staged with', async () => {
    const real = cannedStore7();
    const meshScratch = createMeshScratch();
    const inside = (cx: number, cz: number): boolean => Math.abs(cx) <= 2 && Math.abs(cz) <= 2;
    // The columns within 2 of (0, 0) are meshed from the real store when issued (a worker reads the store as it runs).
    const { w, c } = make({ rd: 4, payloadOf: (cx, cz) => (inside(cx, cz) ? meshColumnPayload(real.neighborhood(cx, cz), meshScratch, MEDIUM) : null) });
    await fill(w, c, cam(0, 0));
    const diffs = createDiffStore();
    const editScratch = createEditScratch();
    const rnd = lcg(5151);
    const local = (): number => { const r = rnd(10); return r < 3 ? 0 : r < 6 ? 15 : rnd(16); };
    const valueAt = (x: number, y: number, z: number): number => (real.blockAt(x, y, z) << 8) | real.fluidAt(x, y, z);
    const realVersions = (): number[] => {
      const out: number[] = [];
      for (let cz = -3; cz <= 3; cz++) {
        for (let cx = -3; cx <= 3; cx++) {
          const base = real.table.find(cx, cz);
          out.push(real.table.blockVersion(base), real.table.lightVersion(base));
        }
      }
      return out;
    };
    const placed = [STONE << 8, GLASS << 8, TORCH << 8, ICE << 8, (AIR << 8) | WATER_SOURCE];
    const otherScratch = createMeshScratch();
    let borders = 0;
    let corners = 0;
    for (let e = 0; e < 200; e++) {
      const lx = local();
      const lz = local();
      const edge = (v: number): boolean => v === 0 || v === 15;
      if (edge(lx) && edge(lz)) corners++;
      else if (edge(lx) || edge(lz)) borders++;
      const y = CANNED_TOP - 3 + rnd(8);
      const now = valueAt(lx, y, lz);
      const value = now === AIR << 8 ? placed[rnd(placed.length)]! : AIR << 8;
      // The page's edit path: pin, the sim's batch, the versions it published, the reply's unpin and markEdited.
      c.simPin(0, 0);
      const v0 = realVersions();
      const r = applyEdits(real, diffs, editScratch, [{ x: lx, y, z: lz, op: 'set', value, expect: now }], () => 0);
      expect(r.refused, `edit ${e}`).toBeNull();
      const v1 = realVersions();
      for (let k = 0; k < 49; k++) {
        const rec = recordOf(w, (k % 7) - 3, Math.floor(k / 7) - 3)!;
        rec.block += v1[2 * k]! - v0[2 * k]!;
        rec.light += v1[2 * k + 1]! - v0[2 * k + 1]!;
      }
      c.simUnpin(0, 0);
      c.markEdited(r.dirty);
      await settleAll(w, 6000 + e);
      const check = new Set<number>(around(0, 0).map(([x, z]) => colKey(x, z)));
      for (const k of r.dirty) check.add(k);
      for (const k of check) {
        const [x, z] = [colKeyCx(k), colKeyCz(k)];
        expect(inside(x, z), `edit ${e}: dirty (${x}, ${z})`).toBe(true);
        const fresh = meshColumnPayload(real.neighborhood(x, z), otherScratch, MEDIUM);
        expect(payloadDiff(fresh, w.fake.lastPayload.get(k)!), `edit ${e} at (${lx}, ${y}, ${lz}): (${x}, ${z})`).toBeNull();
      }
    }
    expect([borders > 20, corners > 20]).toEqual([true, true]);
    const n = read(c);
    expect([n.dropped, n.editDropped]).toEqual([0, 0]);
    expect(w.fake.violations).toEqual([]);
    expect(w.fake.events).toEqual([]);
  }, 120_000);

  test('an edit MESH for a column that left keepMesh before issue is not issued', async () => {
    const { w, c } = make({ rd: 4 });
    await fill(w, c, cam(0, 0));
    const meshes = issuedOf(w, 'MESH', 0, 0);
    c.markEdited([colKey(0, 0)]);
    c.markEdited([colKey(0, 0)]);
    // In flight, the second waits on the edit queue; the camera moves 7 columns east: (0, 0) leaves keepMesh (RD + 1),
    // still inside keepVoxels (RD + 6).
    expect(issuedOf(w, 'MESH', 0, 0)).toBe(meshes + 1);
    c.update(cam(7, 0));
    w.settle(pendingAt(w, 'MESH', 0, 0));
    await flush();
    await settleDown(w, c, cam(7, 0), lcg(11));
    expect(issuedOf(w, 'MESH', 0, 0)).toBe(meshes + 1);
    expect(stagesOf(w, 0, 0).length).toBe(1);
    expect(w.fake.removes.some(([x, z]) => x === 0 && z === 0)).toBe(true);
    expect(read(c).editDropped).toBe(1);
    expect(w.fake.violations).toEqual([]);
  });

  test('the generation gate still holds every stream job while the edit ring drains', async () => {
    const { w, c } = make({ rd: 4 });
    await fill(w, c, cam(0, 0));
    // A draft configured and not applied, then a crossing that needs new T, D, L and MESH jobs.
    w.fake.generation++;
    const before = w.fake.issued.length;
    c.update(cam(1, 0));
    expect(w.fake.issued.length).toBe(before);
    const cols = [[0, 0], [1, 0], [0, 1]] as const;
    c.markEdited(cols.map(([x, z]) => colKey(x, z)));
    expect(w.fake.issued.slice(before)).toEqual(cols.map(([x, z]) => ({ stage: 'MESH', cx: x, cz: z })));
    for (let u = 0; u < 20; u++) {
      while (w.fake.pending.length > 0) { w.settle(); await flush(); }
      c.update(cam(1, 0));
      await flush();
    }
    expect(w.fake.issued.length).toBe(before + 3);
    expect(w.fake.issuedEdit.slice(before)).toEqual([true, true, true]);
    expect(w.fake.editStaged).toEqual(cols);
    c.adopt(w.fake.generation);
    c.update(cam(1, 0));
    expect(w.fake.issued.length).toBeGreaterThan(before + 3);
    expect(w.fake.violations).toEqual([]);
  });
});

describe('createCoordinator: requestRemesh, the static remesh after a reveal (SP7b spec §4.5)', () => {
  test('on a MESH-done column it issues one MESH on the world lane (edit false: the pool\'s priority 0), not the edit lane; its payload stages as an ordinary remesh (a swap with a newer seq, no onEditStaged), and the column is meshed again afterwards only by a new request', async () => {
    const { w, c } = make({ rd: 4 });
    await fill(w, c, cam(0, 0));
    const seq0 = stagesOf(w, 1, 2).at(-1)!.seq;
    const before = w.fake.issued.length;
    expect(c.requestRemesh(1, 2)).toBe(true);
    expect(w.fake.issued.slice(before)).toEqual([{ stage: 'MESH', cx: 1, cz: 2 }]);
    expect(w.fake.issuedEdit.slice(before)).toEqual([false]);
    await settleAll(w);
    const staged = stagesOf(w, 1, 2);
    expect(staged).toHaveLength(2);
    expect(staged[1]!.seq).toBeGreaterThan(seq0);
    expect(w.fake.editStaged).toEqual([]);
    // Meshed: nothing more is issued for it.
    await fill(w, c, cam(0, 0));
    expect(w.fake.issued.length).toBe(before + 1);
    expect(read(c)).toMatchObject({ dropped: 0, editDropped: 0 });
    expect(w.fake.violations).toEqual([]);
    expect(w.fake.events).toEqual([]);
  });

  test('the remesh waits under the ordinary MESH caps (an edit\'s MESH is issued past them): with one worker and an edit\'s MESH in flight it is queued, and issued at that MESH\'s settle', async () => {
    const { w, c } = make({ rd: 4, workers: 1 });
    await fill(w, c, cam(0, 0));
    const before = w.fake.issued.length;
    c.markEdited([colKey(0, 1)]);
    expect(w.fake.issued.slice(before)).toEqual([{ stage: 'MESH', cx: 0, cz: 1 }]);
    expect(c.requestRemesh(1, 2)).toBe(true);
    // Total at N (1): nothing more is issued until the edit's MESH settles.
    expect(w.fake.issued.length).toBe(before + 1);
    expect(read(c).MESH.queued).toBe(1);
    // A second request while the first waits stays that one: still one queued, one MESH issued below.
    expect(c.requestRemesh(1, 2)).toBe(true);
    expect(read(c).MESH.queued).toBe(1);
    w.settle();
    await flush();
    expect(w.fake.issued.slice(before)).toEqual([{ stage: 'MESH', cx: 0, cz: 1 }, { stage: 'MESH', cx: 1, cz: 2 }]);
    expect(w.fake.issuedEdit.slice(before)).toEqual([true, false]);
    await settleAll(w);
    expect(stagesOf(w, 1, 2)).toHaveLength(2);
    expect(w.fake.editStaged).toEqual([[0, 1]]);
    expect(w.fake.violations).toEqual([]);
  });

  test('false for an untracked column and for a tracked column not MESH-done; two requests before the job runs issue one MESH (a MESH in flight absorbs the second)', async () => {
    const { w, c } = make({ rd: 4 });
    expect(c.requestRemesh(0, 0)).toBe(false);
    c.update(cam(0, 0));
    await flush();
    // Tracked, its T in flight: not MESH-done.
    expect(c.requestRemesh(0, 0)).toBe(false);
    expect(c.requestRemesh(100, 100)).toBe(false);
    await settleAll(w);
    const before = w.fake.issued.length;
    expect(c.requestRemesh(2, 0)).toBe(true);
    expect(c.requestRemesh(2, 0)).toBe(true);
    expect(w.fake.issued.slice(before)).toEqual([{ stage: 'MESH', cx: 2, cz: 0 }]);
    await settleAll(w);
    expect(stagesOf(w, 2, 0)).toHaveLength(2);
    expect(w.fake.issued.length).toBe(before + 1);
    expect(read(c)).toMatchObject({ dropped: 0, editDropped: 0 });
    expect(w.fake.violations).toEqual([]);
  });
});

describe('createCoordinator: the sim\'s holds and the throttled sim remesh (SP7c spec §5.2, §5.3, D24, D25)', () => {
  /** The MESH issues of (cx, cz) from index `from` of `issued`: their indices. */
  const meshIssues = (w: World, cx: number, cz: number, from: number): number[] => {
    const out: number[] = [];
    w.fake.issued.forEach((j, i) => { if (i >= from && j.stage === 'MESH' && j.cx === cx && j.cz === cz) out.push(i); });
    return out;
  };

  test('a held column is not freeable, and its MESH is staged', async () => {
    const rd = 4;
    const { w, c } = make({ rd });
    c.update(cam(0, 0));
    await flush();
    let i = -1;
    while (w.fake.pending.length > 0 && (i = w.fake.pending.findIndex((p) => p.stage === 'MESH')) < 0) { w.settle(); await flush(); }
    expect(i).toBeGreaterThanOrEqual(0);
    const { cx, cz } = w.fake.pending[i]!;
    // A hold, unlike the edit's pin, never drops a MESH result (D24).
    c.simHold(cx, cz);
    w.settle(i);
    await flush();
    expect(stagesOf(w, cx, cz)).toHaveLength(1);
    expect(read(c)).toMatchObject({ editDropped: 0, dropped: 0 });
    await settleAll(w);
    // 12 columns east, the held column and its west neighbour lie beyond keepVoxels (RD + 6): the neighbour is freed,
    // the held column is not.
    const at = cam(cx + 12, cz);
    expect([hasFlag(M_KEEP_VOXELS, cx, cz, cx + 12, cz, rd), hasFlag(M_KEEP_VOXELS, cx - 1, cz, cx + 12, cz, rd)]).toEqual([false, false]);
    for (let u = 0; u < 50 && !has(w.fake.frees, cx - 1, cz); u++) await fill(w, c, at);
    expect(has(w.fake.frees, cx - 1, cz)).toBe(true);
    for (let u = 0; u < 5; u++) await fill(w, c, at);
    expect(has(w.fake.frees, cx, cz)).toBe(false);
    expect(read(c)).toMatchObject({ editDropped: 0, dropped: 0 });
    expect(w.fake.violations).toEqual([]);
    expect(w.fake.events).toEqual([]);
  });

  test('simUnhold to 0 queues its unloads again', async () => {
    const rd = 4;
    const { w, c } = make({ rd });
    await fill(w, c, cam(0, 0));
    c.simHold(-4, 0);
    c.simHold(-4, 0);
    // A column never held: its count stays 0 (no wrap to 65,535), so it is freed as usual.
    c.simUnhold(-4, 1);
    // From (7, 0) the columns 11 or more to the west lie beyond keepVoxels (RD + 6).
    expect([hasFlag(M_KEEP_VOXELS, -4, 0, 7, 0, rd), hasFlag(M_KEEP_VOXELS, -4, 1, 7, 0, rd)]).toEqual([false, false]);
    for (let u = 0; u < 50 && !has(w.fake.frees, -4, 1); u++) await fill(w, c, cam(7, 0));
    expect(has(w.fake.frees, -4, 1)).toBe(true);
    for (let u = 0; u < 5; u++) await fill(w, c, cam(7, 0));
    expect(has(w.fake.frees, -4, 0)).toBe(false);
    // One hold left: still kept.
    c.simUnhold(-4, 0);
    await fill(w, c, cam(7, 0));
    expect(has(w.fake.frees, -4, 0)).toBe(false);
    // The last: the slot's unloads are queued again, and the next update frees it with no camera move.
    c.simUnhold(-4, 0);
    const f0 = w.fake.frees.length;
    c.update(cam(7, 0));
    expect(has(w.fake.frees.slice(f0), -4, 0)).toBe(true);
    expect(w.fake.violations).toEqual([]);
  });

  test('a hold on a column whose torus slot still tracks another column (a jump by 64) does not keep that column: it is freed, and the held column loads, meshes and stays unfreeable', async () => {
    const rd = 4;
    const { w, c } = make({ rd });
    await fill(w, c, cam(0, 0));
    // The page holds the new disc before `view` (spec §5.2): (64, 0) shares (0, 0)'s slot, which still tracks (0, 0).
    c.simHold(64, 0);
    for (let u = 0; u < 60 && stagesOf(w, 65, 0).length === 0; u++) await fill(w, c, cam(64, 0));
    expect(has(w.fake.frees, 0, 0)).toBe(true);
    expect([stagesOf(w, 64, 0).length, stagesOf(w, 63, 0).length, stagesOf(w, 65, 0).length]).toEqual([1, 1, 1]);
    // The hold keeps the column it names: 12 columns east, (63, 0) is freed and (64, 0) is not, until its unhold.
    const at = cam(76, 0);
    expect([hasFlag(M_KEEP_VOXELS, 64, 0, 76, 0, rd), hasFlag(M_KEEP_VOXELS, 63, 0, 76, 0, rd)]).toEqual([false, false]);
    for (let u = 0; u < 50 && !has(w.fake.frees, 63, 0); u++) await fill(w, c, at);
    expect(has(w.fake.frees, 63, 0)).toBe(true);
    for (let u = 0; u < 5; u++) await fill(w, c, at);
    expect(has(w.fake.frees, 64, 0)).toBe(false);
    c.simUnhold(64, 0);
    const f0 = w.fake.frees.length;
    c.update(at);
    expect(has(w.fake.frees.slice(f0), 64, 0)).toBe(true);
    expect(read(c)).toMatchObject({ editDropped: 0 });
    expect(w.fake.violations).toEqual([]);
  });

  test('markSimEdited queues on the sim ring, served after the edit ring', async () => {
    let t = 0;
    const { w, c } = make({ rd: 4, now: () => t });
    await fill(w, c, cam(0, 0));
    // B's first sim remesh, at 0 ms: issued at once, `sim` true (the pool's aux lane at SIM_MESH_PRIORITY), not `edit`.
    let before = w.fake.issued.length;
    c.markSimEdited([colKey(0, 1)]);
    expect(w.fake.issued.slice(before)).toEqual([{ stage: 'MESH', cx: 0, cz: 1 }]);
    expect([w.fake.issuedEdit[before], w.fake.issuedSim[before]]).toEqual([false, true]);
    await settleAll(w);
    expect(stagesOf(w, 0, 1)).toHaveLength(2);
    // At 10 ms B changes again (due at 100 ms); A is edited twice: its first edit MESH runs, the second waits on the edit ring.
    t = 10;
    before = w.fake.issued.length;
    c.markSimEdited([colKey(0, 1)]);
    c.markEdited([colKey(1, 0)]);
    c.markEdited([colKey(1, 0)]);
    expect(w.fake.issued.slice(before)).toEqual([{ stage: 'MESH', cx: 1, cz: 0 }]);
    // At 200 ms A's MESH settles (an edit drop): that pump drains the edit ring first, then the sim ring.
    t = 200;
    w.settle(pendingAt(w, 'MESH', 1, 0));
    await flush();
    expect(w.fake.issued.slice(before)).toEqual([{ stage: 'MESH', cx: 1, cz: 0 }, { stage: 'MESH', cx: 1, cz: 0 }, { stage: 'MESH', cx: 0, cz: 1 }]);
    expect(w.fake.issuedEdit.slice(before)).toEqual([true, true, false]);
    expect(w.fake.issuedSim.slice(before)).toEqual([false, false, true]);
    await settleAll(w);
    expect(stagesOf(w, 0, 1)).toHaveLength(3);
    expect(w.fake.editStaged).toEqual([[1, 0]]);
    expect(read(c)).toMatchObject({ dropped: 0, editDropped: 1, simDropped: 0 });
    expect(w.fake.violations).toEqual([]);
    expect(w.fake.events).toEqual([]);
  });

  test('onSimIssue is called once per sim MESH issued, with its column', async () => {
    let t = 0;
    const calls: Array<[number, number, number]> = [];
    const { w, c } = make({ rd: 4, now: () => t, onSimIssue: (cx, cz, nowMs) => { calls.push([cx, cz, nowMs]); } });
    await fill(w, c, cam(0, 0));
    // No sim MESH yet: the fill's MESHes and an edit's are not the sim's.
    c.markEdited([colKey(1, 0)]);
    await settleAll(w);
    expect(calls).toEqual([]);
    // Two columns marked at 5 ms: two sim MESHes issued at once (`SIM_MESH_IN_FLIGHT` 2), each reported with its column.
    t = 5;
    let before = w.fake.issued.length;
    c.markSimEdited([colKey(0, 1), colKey(-1, 2)]);
    expect(w.fake.issuedSim.slice(before)).toEqual([true, true]);
    expect(calls).toEqual([[0, 1, 5], [-1, 2, 5]]);
    await settleAll(w);
    // (0, 1) again at 50 ms: throttled (`SIM_REMESH_MS` 100 since its last issue), so not issued and not reported.
    t = 50;
    c.markSimEdited([colKey(0, 1)]);
    expect(calls).toHaveLength(2);
    // At 120 ms the ring serves it: reported once, at the issue's time.
    t = 120;
    before = w.fake.issued.length;
    c.markSimEdited([colKey(3, -1)]);
    const sims = w.fake.issued.slice(before).filter((_, i) => w.fake.issuedSim[before + i]);
    expect(calls.slice(2)).toEqual(sims.map((j) => [j.cx, j.cz, 120]));
    expect(calls.slice(2).map(([cx, cz]) => `${cx},${cz}`).sort()).toEqual(['0,1', '3,-1']);
    await settleAll(w);
    // One call per sim MESH issued, never for a stage's or an edit's MESH.
    expect(calls).toHaveLength(w.fake.issuedSim.filter((s) => s).length);
    expect(w.fake.violations).toEqual([]);
  });

  test('a sim MESH in flight past 100 ms is not superseded by the next markSimEdited', async () => {
    let t = 0;
    const { w, c } = make({ rd: 4, now: () => t });
    await fill(w, c, cam(0, 0));
    const seq0 = stagesOf(w, 2, 0).at(-1)!.seq;
    const i0 = w.fake.issued.length;
    c.markSimEdited([colKey(2, 0)]);
    expect(meshIssues(w, 2, 0, i0)).toHaveLength(1);
    // 150 ms later, still in flight, the sim changes the column again: marked for after its settle, its seq kept.
    t = 150;
    c.markSimEdited([colKey(2, 0)]);
    expect(meshIssues(w, 2, 0, i0)).toHaveLength(1);
    w.settle(pendingAt(w, 'MESH', 2, 0));
    await flush();
    // Staged with the seq bumped once, at its issue (D25), not dropped.
    expect(stagesOf(w, 2, 0).map((st) => st.seq)).toEqual([seq0, seq0 + 1]);
    expect(read(c)).toMatchObject({ dropped: 0, editDropped: 0, simDropped: 0 });
    // Due (150 ms since its issue): the change during the flight is issued at that settle.
    expect(meshIssues(w, 2, 0, i0)).toHaveLength(2);
    await settleAll(w);
    expect(stagesOf(w, 2, 0).map((st) => st.seq)).toEqual([seq0, seq0 + 1, seq0 + 2]);
    expect(meshIssues(w, 2, 0, i0).map((i) => w.fake.issuedSim[i])).toEqual([true, true]);
    expect(w.fake.violations).toEqual([]);
    expect(w.fake.events).toEqual([]);
  });

  test('a sim MESH waits while its column\'s last payload is still uploading (`sink.uploading`, Task 45b): the slot stays on the ring past 100 ms, other columns are served, and the first pump after the payload is shown issues it once', async () => {
    let t = 0;
    const uploading = new Set<number>();
    const { w, c } = make({ rd: 4, now: () => t, uploading: (cx, cz) => uploading.has(colKey(cx, cz)) });
    await fill(w, c, cam(0, 0));
    const i0 = w.fake.issued.length;
    c.markSimEdited([colKey(2, 0)]);
    await settleAll(w);
    expect(meshIssues(w, 2, 0, i0)).toHaveLength(1);
    // Its payload is staged and its rows upload; 200 ms later the sim changes it again, and another column too.
    uploading.add(colKey(2, 0));
    t = 200;
    c.markSimEdited([colKey(2, 0), colKey(-1, 2)]);
    expect(meshIssues(w, 2, 0, i0)).toHaveLength(1);
    expect(meshIssues(w, -1, 2, i0)).toHaveLength(1);
    await settleAll(w);
    // Still uploading over three more frames, each due by the ring's clock: not issued.
    for (let f = 0; f < 3; f++) {
      t += 100;
      c.update(cam(0, 0));
      await settleAll(w);
    }
    expect(meshIssues(w, 2, 0, i0)).toHaveLength(1);
    // Shown: the next frame's pump issues it, once, as a sim MESH.
    uploading.delete(colKey(2, 0));
    c.update(cam(0, 0));
    const issues = meshIssues(w, 2, 0, i0);
    expect(issues).toHaveLength(2);
    expect(w.fake.issuedSim[issues[1]!]).toBe(true);
    await settleAll(w);
    c.update(cam(0, 0));
    expect(meshIssues(w, 2, 0, i0)).toHaveLength(2);
    expect(stagesOf(w, 2, 0)).toHaveLength(3);
    expect(read(c)).toMatchObject({ dropped: 0, editDropped: 0, simDropped: 0 });
    expect(w.fake.violations).toEqual([]);
    expect(w.fake.events).toEqual([]);
  });

  test('Task 45b (O49: the fall cut by a block never came back in view): over the real section renderer at a row budget a frame, a far column the sim changes every frame, whose rows take longer to upload than its next sim MESH takes to come, is still shown, since its payload is not staged again while it uploads', async () => {
    let t = 0;
    const near = colKey(0, 0);
    const far = colKey(2, 2);
    // The camera's column 4 rows, the far one 12, every other column 1: a frame's 6 rows upload the near column and
    // part of the far one, so the far one needs at least three frames, while the ring's 100 ms are two (frames of 50 ms).
    const rowsAt = (cx: number, cz: number): number => (colKey(cx, cz) === near ? 4 : colKey(cx, cz) === far ? 12 : 1);
    const r = createSectionRenderer('batch', createMaterialSystem({ variant: 'batch', ao: true, smoothLight: true }, createFlatColorArray()));
    const shown = new Map<number, number>();
    const staged = new Map<number, number>();
    r.onColumnRevealed = (cx, cz) => { shown.set(colKey(cx, cz), (shown.get(colKey(cx, cz)) ?? 0) + 1); };
    const { w, c } = make({
      rd: 4, now: () => t,
      payloadOf: (cx, cz) => fakePayload(cx, cz, rowsOf(rowsAt(cx, cz), 0)),
      sinkOf: () => ({
        stage: (p, seq) => { staged.set(colKey(p.cx, p.cz), (staged.get(colKey(p.cx, p.cz)) ?? 0) + 1); r.stage(p, seq); },
        unstage: (cx, cz) => r.unstage(cx, cz),
        remove: (cx, cz) => r.remove(cx, cz),
        uploading: (cx, cz) => r.uploading(cx, cz),
      }),
    });
    await fill(w, c, cam(0, 0));
    pumpAll(r, 0, 0, 0);
    expect([shown.get(near), shown.get(far)]).toEqual([1, 1]);
    // The flood: both columns change at every frame's ticks; each frame meshes what the ring gives, then uploads 6 rows.
    for (let f = 0; f < 40; f++) {
      t += 50;
      c.markSimEdited([near, far]);
      c.update(cam(0, 0));
      await settleAll(w);
      r.pump(fakeGate(6), 0, 0, 0);
    }
    // The far column's sim payloads are shown (5 in the 40 frames; staged again at every due frame, it showed none),
    // each staged one shown before the next is staged (at most the last still uploading). The pump's releases of the
    // replaced rows and its one structural operation a frame share the 6 rows, so both columns run below the ring's pace.
    const farShown = shown.get(far)! - 1;
    const farStaged = staged.get(far)! - 1;
    expect(farShown).toBeGreaterThanOrEqual(4);
    expect(farStaged - farShown).toBeLessThanOrEqual(1);
    // The near column keeps its own pace (16 shown), each of its payloads shown too.
    expect(shown.get(near)! - 1).toBeGreaterThanOrEqual(12);
    expect(staged.get(near)! - shown.get(near)!).toBeLessThanOrEqual(1);
    expect(read(c)).toMatchObject({ dropped: 0, simDropped: 0 });
    r.dispose();
  });

  test('staging a sim MESH at the same epoch does not throw \'staged over a pending payload\'', async () => {
    const { w, c } = make({ rd: 4 });
    await fill(w, c, cam(0, 0));
    // Each column holds a payload staged at the applied epoch (`stagedEpoch` 1): the sim's MESH stages over it.
    c.markSimEdited([colKey(0, 0), colKey(-1, 2)]);
    await settleAll(w);
    expect([stagesOf(w, 0, 0).length, stagesOf(w, -1, 2).length]).toEqual([2, 2]);
    expect(w.fake.events).toEqual([]);
    // The coordinator still issues (no fatal stopped it).
    expect(c.requestRemesh(1, 1)).toBe(true);
    await settleAll(w);
    expect(stagesOf(w, 1, 1)).toHaveLength(2);
    expect(w.fake.violations).toEqual([]);
  });

  test('a sim change during flight re-issues after the payload stages', async () => {
    let t = 0;
    const { w, c } = make({ rd: 4, now: () => t });
    await fill(w, c, cam(0, 0));
    const i0 = w.fake.issued.length;
    c.markSimEdited([colKey(-2, 1)]);
    t = 20;
    c.markSimEdited([colKey(-2, 1)]);
    expect(meshIssues(w, -2, 1, i0)).toHaveLength(1);
    // Settled at 40 ms: staged; the change waits for 100 ms after the issue.
    t = 40;
    w.settle(pendingAt(w, 'MESH', -2, 1));
    await flush();
    expect(stagesOf(w, -2, 1)).toHaveLength(2);
    c.update(cam(0, 0));
    expect(meshIssues(w, -2, 1, i0)).toHaveLength(1);
    t = 100;
    c.update(cam(0, 0));
    expect(meshIssues(w, -2, 1, i0)).toHaveLength(2);
    await settleAll(w);
    expect(stagesOf(w, -2, 1)).toHaveLength(3);
    expect(read(c)).toMatchObject({ dropped: 0, editDropped: 0, simDropped: 0 });
    expect(w.fake.violations).toEqual([]);
  });

  test('simDropped counts a sim MESH whose versions moved, requeued', async () => {
    let t = 0;
    const { w, c } = make({ rd: 4, now: () => t });
    await fill(w, c, cam(0, 0));
    const i0 = w.fake.issued.length;
    c.markSimEdited([colKey(1, -1)]);
    // The sim publishes the column again while its MESH runs: its block version moves.
    recordOf(w, 1, -1)!.block++;
    w.settle(pendingAt(w, 'MESH', 1, -1));
    await flush();
    expect(read(c)).toMatchObject({ simDropped: 1, dropped: 1, editDropped: 0 });
    expect(stagesOf(w, 1, -1)).toHaveLength(1);
    // Requeued on the sim ring: issued again once 100 ms have passed since the dropped one's issue.
    c.update(cam(0, 0));
    expect(meshIssues(w, 1, -1, i0)).toHaveLength(1);
    t = 100;
    c.update(cam(0, 0));
    expect(meshIssues(w, 1, -1, i0).map((i) => w.fake.issuedSim[i])).toEqual([true, true]);
    await settleAll(w);
    expect(stagesOf(w, 1, -1)).toHaveLength(2);
    expect(read(c)).toMatchObject({ simDropped: 1, dropped: 1, editDropped: 0 });
    expect(w.fake.violations).toEqual([]);
    expect(w.fake.events).toEqual([]);
  });

  test('at most 2 sim MESH in flight', async () => {
    const { w, c } = make({ rd: 4 });
    await fill(w, c, cam(0, 0));
    const cols = [[-1, -1], [0, -1], [1, -1], [-1, 0], [0, 0]] as const;
    const i0 = w.fake.issued.length;
    c.markSimEdited(cols.map(([x, z]) => colKey(x, z)));
    expect(w.fake.pending.length).toBe(2);
    expect(read(c).MESH.inFlight).toBe(2);
    while (w.fake.pending.length > 0) {
      w.settle();
      await flush();
      expect(w.fake.pending.length).toBeLessThanOrEqual(2);
    }
    // Each issued once, in the order marked, all sim remeshes.
    expect(w.fake.issued.slice(i0)).toEqual(cols.map(([x, z]) => ({ stage: 'MESH', cx: x, cz: z })));
    expect(w.fake.issuedSim.slice(i0)).toEqual(cols.map(() => true));
    for (const [x, z] of cols) expect(stagesOf(w, x, z)).toHaveLength(2);
    expect(w.fake.violations).toEqual([]);
  });

  test('a sim MESH settled by an edit drop, an epoch drop, a failure or a cancel frees its in-flight place', async () => {
    let t = 0;
    /** The error each column's next MESH settles with (taken once). */
    const fails = new Map<number, unknown>();
    const { w, c } = make({
      rd: 4, now: () => t,
      failOf: (j) => {
        const e = j.stage === 'MESH' ? fails.get(colKey(j.cx, j.cz)) ?? null : null;
        fails.delete(colKey(j.cx, j.cz));
        return e;
      },
    });
    await fill(w, c, cam(0, 0));
    const sims = (): Array<readonly [number, number]> => w.fake.pending.filter((p) => {
      const i = w.fake.issued.findLastIndex((j) => j.stage === 'MESH' && j.cx === p.cx && j.cz === p.cz);
      return p.stage === 'MESH' && w.fake.issuedSim[i] === true;
    }).map((p) => [p.cx, p.cz] as const);
    const [A, B, C, D, E, F, G] = [[-1, 0], [0, 0], [1, 0], [-1, 1], [0, 1], [1, 1], [-1, 2]] as const;
    c.markSimEdited([colKey(...A), colKey(...B), colKey(...C)]);
    expect(sims()).toEqual([A, B]);
    // An edit drop: A edited while its sim MESH runs; its settle frees a place, C is issued.
    c.markEdited([colKey(...A)]);
    w.settle(pendingAt(w, 'MESH', ...A));
    await flush();
    expect(read(c).editDropped).toBe(1);
    expect(sims()).toEqual([B, C]);
    w.settle(pendingAt(w, 'MESH', ...A));
    await flush();
    // A failure (INTERNAL, requeued): D takes B's place.
    fails.set(colKey(...B), new Error('INTERNAL'));
    w.settle(pendingAt(w, 'MESH', ...B));
    await flush();
    c.markSimEdited([colKey(...D)]);
    expect(sims()).toEqual([C, D]);
    // A cancel: E takes C's place.
    fails.set(colKey(...C), new JobCancelled());
    w.settle(pendingAt(w, 'MESH', ...C));
    await flush();
    c.markSimEdited([colKey(...E)]);
    expect(sims()).toEqual([D, E]);
    // Epoch drops: D and E settle under another applied epoch, then the world returns to epoch 1 (an undo with nothing
    // freed): F and G take both places.
    applyTo(w, c, 2);
    w.settle(pendingAt(w, 'MESH', ...D));
    await flush();
    w.settle(pendingAt(w, 'MESH', ...E));
    await flush();
    applyTo(w, c, 1);
    expect(read(c)).toMatchObject({ dropped: 2, editDropped: 1, simDropped: 0 });
    c.markSimEdited([colKey(...F), colKey(...G)]);
    expect(sims()).toEqual([F, G]);
    await settleAll(w);
    for (const [x, z] of [F, G]) expect(stagesOf(w, x, z)).toHaveLength(2);
    // The failed and the cancelled sim MESH were requeued on the sim ring: issued again 100 ms after their issue.
    const i1 = w.fake.issued.length;
    t = 100;
    c.update(cam(0, 0));
    expect(w.fake.issued.slice(i1)).toEqual([{ stage: 'MESH', cx: B[0], cz: B[1] }, { stage: 'MESH', cx: C[0], cz: C[1] }]);
    expect(w.fake.issuedSim.slice(i1)).toEqual([true, true]);
    await settleAll(w);
    for (const [x, z] of [B, C]) expect(stagesOf(w, x, z)).toHaveLength(2);
    expect(w.fake.violations).toEqual([]);
    expect(w.fake.events).toEqual([]);
  });

  test('drainSim ends when its only queued slot is busy (one pump returns)', async () => {
    let t = 0;
    const { w, c } = make({ rd: 4, now: () => t });
    await fill(w, c, cam(0, 0));
    const i0 = w.fake.issued.length;
    c.markSimEdited([colKey(0, 2)]);
    t = 150;
    // Due and busy: one pump visits it once, marks it to the back and returns.
    c.markSimEdited([colKey(0, 2)]);
    c.update(cam(0, 0));
    expect(w.fake.issued.length).toBe(i0 + 1);
    w.settle(pendingAt(w, 'MESH', 0, 2));
    await flush();
    expect(meshIssues(w, 0, 2, i0)).toHaveLength(2);
    await settleAll(w);
    expect(stagesOf(w, 0, 2)).toHaveLength(3);
    expect(w.fake.violations).toEqual([]);
  });

  test('a staged slot with simWanted gets no world-heap MESH; only drainSim issues it', async () => {
    let t = 0;
    const { w, c } = make({ rd: 4, now: () => t });
    await fill(w, c, cam(0, 0));
    const i0 = w.fake.issued.length;
    c.markSimEdited([colKey(1, 1)]);
    await settleAll(w);
    // At 10 ms the sim changes it again: wanted, not due until 100 ms.
    t = 10;
    c.markSimEdited([colKey(1, 1)]);
    // The world heap considers it again: a turn rebuilds every heap, and a neighbour's static remesh settles around it.
    c.update(cam(0, 0, 90));
    expect(c.requestRemesh(2, 1)).toBe(true);
    await settleAll(w);
    c.update(cam(0, 0, 180));
    await settleAll(w);
    expect(meshIssues(w, 1, 1, i0)).toHaveLength(1);
    t = 100;
    c.update(cam(0, 0, 180));
    await settleAll(w);
    const issues = meshIssues(w, 1, 1, i0);
    expect(issues.map((i) => w.fake.issuedSim[i])).toEqual([true, true]);
    expect(stagesOf(w, 1, 1)).toHaveLength(3);
    expect(w.fake.violations).toEqual([]);
    expect(w.fake.events).toEqual([]);
  });

  describe('a sim MESH that is dropped, or whose payload is, leaves its column wanted (the lost redraw)', () => {
    /** Frames of 50 ms: each an update, then every job settled. */
    const frames = async (w: World, c: Coordinator, clock: { t: number }, n: number, at = cam(0, 0)): Promise<void> => {
      for (let f = 0; f < n; f++) {
        clock.t += 50;
        c.update(at);
        await settleAll(w);
      }
    };

    /** A filled world at RD 4, X's sim MESH in flight and an edit in E posted (its 3 × 3 pinned); that MESH then settles. */
    const raced = async (X: readonly [number, number], E: readonly [number, number], touch?: (w: World) => void) => {
      const clock = { t: 0 };
      const { w, c } = make({ rd: 4, now: () => clock.t });
      await fill(w, c, cam(0, 0));
      const from = w.fake.issued.length;
      c.markSimEdited([colKey(...X)]);
      c.simPin(...E);
      touch?.(w);
      w.settle(pendingAt(w, 'MESH', ...X));
      await flush();
      expect(read(c)).toMatchObject({ editDropped: 1, dropped: 0, simDropped: 0 });
      expect(stagesOf(w, ...X)).toHaveLength(1);
      /** The answer: unpinned, then the reply's dirty columns (none when refused). */
      const answer = (dirty: ReadonlyArray<readonly [number, number]>): void => {
        c.simUnpin(...E);
        c.markEdited(dirty.map(([x, z]) => colKey(x, z)));
      };
      const issues = (): Array<'edit' | 'sim' | 'world'> => meshIssues(w, ...X, from).map((i) => (w.fake.issuedEdit[i] ? 'edit' : w.fake.issuedSim[i] ? 'sim' : 'world'));
      const clean = (): void => { expect(w.fake.violations).toEqual([]); expect(w.fake.events).toEqual([]); };
      return { w, c, clock, answer, issues, clean };
    };

    test.each([
      ['an edit in the same column, refused', [0, 0], []],
      ['an edit in a neighbour whose answer names only the neighbour', [1, 0], [[1, 0]]],
      ['an edit in a corner neighbour, refused', [1, 1], []],
    ] as const)('%s: the column is meshed again exactly once', async (_name, E, dirty) => {
      const { w, c, clock, answer, issues, clean } = await raced([0, 0], E);
      answer(dirty);
      await frames(w, c, clock, 40);
      expect(issues()).toEqual(['sim', 'sim']);
      expect(stagesOf(w, 0, 0)).toHaveLength(2);
      clean();
    });

    test('light only (the sim moved the column\'s light, the edit a neighbour\'s): meshed again exactly once', async () => {
      const { w, c, clock, answer, issues, clean } = await raced([0, 0], [1, 0], (v) => { recordOf(v, 0, 0)!.light++; });
      answer([[1, 0]]);
      await frames(w, c, clock, 40);
      expect(issues()).toEqual(['sim', 'sim']);
      expect(stagesOf(w, 0, 0)).toHaveLength(2);
      clean();
    });

    test('the sim fails while the edit waits (`simUnpinAll`, no answer): meshed again exactly once', async () => {
      const { w, c, clock, issues, clean } = await raced([0, 0], [1, 0]);
      c.simUnpinAll();
      await frames(w, c, clock, 40);
      expect(issues()).toEqual(['sim', 'sim']);
      clean();
    });

    test('an answer that names the column: its edit MESH, issued in the same call, is the remesh; no second one follows', async () => {
      const { w, c, clock, answer, issues, clean } = await raced([0, 0], [0, 0]);
      answer([[0, 0]]);
      expect(issues()).toEqual(['sim', 'edit']);
      await frames(w, c, clock, 40);
      expect(issues()).toEqual(['sim', 'edit']);
      expect(stagesOf(w, 0, 0)).toHaveLength(2);
      expect(w.fake.editStaged).toEqual([[0, 0]]);
      clean();
    });

    test('an edit whose answer takes 2 s: no MESH of the pinned column meanwhile (each would be dropped), other columns served, and the answer\'s edit MESH finds the slot free', async () => {
      const { w, c, clock, answer, issues, clean } = await raced([0, 0], [0, 0]);
      for (let f = 0; f < 40; f++) {
        c.markSimEdited([colKey(0, 0), colKey(3, 0)]);
        await frames(w, c, clock, 1);
      }
      expect(issues()).toEqual(['sim']);
      expect(read(c).editDropped).toBe(1);
      expect(stagesOf(w, 3, 0).length).toBeGreaterThan(15);
      answer([[0, 0]]);
      expect(issues()).toEqual(['sim', 'edit']);
      await frames(w, c, clock, 40);
      expect(issues()).toEqual(['sim', 'edit']);
      clean();
    });

    test('an edit MESH that took the sim\'s want and fails leaves it wanted: one more MESH, then none', async () => {
      const { w, c, clock, answer, issues, clean } = await raced([0, 0], [0, 0]);
      answer([[0, 0]]);
      const i = pendingAt(w, 'MESH', 0, 0);
      w.fake.pending.splice(i, 1)[0]!.reject(new JobCancelled());
      await flush();
      await frames(w, c, clock, 40);
      expect(issues()).toHaveLength(3);
      expect(stagesOf(w, 0, 0)).toHaveLength(2);
      clean();
    });

    test('a slot recycled meanwhile: the want goes with its column, the slot\'s new column is meshed once, by the stream', async () => {
      const { w, c, clock, answer, issues, clean } = await raced([0, 0], [0, 0]);
      answer([]);
      // 64 columns east: the slot of (0, 0) comes to track (64, 0).
      await frames(w, c, clock, 60, cam(64, 0));
      expect(has(w.fake.frees, 0, 0)).toBe(true);
      const all = meshIssues(w, 64, 0, 0);
      expect(all.map((i) => w.fake.issuedSim[i])).toEqual([false]);
      expect(issues().length).toBeLessThanOrEqual(2);
      clean();
    });

    test('a column that leaves keepMesh and comes back still shown (its MESH superseded meanwhile): meshed again exactly once', async () => {
      const clock = { t: 0 };
      const { w, c } = make({ rd: 12, now: () => clock.t });
      await fill(w, c, cam(0, 0));
      // To RD 4: 64 meshes hidden a frame, the needed columns' slots first, then by colKey; X goes last.
      const k = setKeys('MESH', 12, 0, 0).reduce((a, b) => Math.max(a, b));
      const X = [colKeyCx(k), colKeyCz(k)] as const;
      const from = w.fake.issued.length;
      c.markSimEdited([k]);
      c.setRenderDistance(4);
      c.update(cam(0, 0));
      c.setRenderDistance(12);
      c.update(cam(0, 0));
      expect(has(w.fake.removes, ...X)).toBe(false);
      w.settle(pendingAt(w, 'MESH', ...X));
      await flush();
      expect(stagesOf(w, ...X)).toHaveLength(1);
      await frames(w, c, clock, 40);
      expect(meshIssues(w, ...X, from).map((i) => w.fake.issuedSim[i])).toEqual([true, true]);
      expect(stagesOf(w, ...X)).toHaveLength(2);
      expect(w.fake.violations).toEqual([]);
    });

    test.each([['at once', 0], ['after its turn on the ring came and went', 4]] as const)('an Apply undone %s, the MESH dropped by the other epoch: meshed again exactly once', async (_name, late) => {
      const clock = { t: 0 };
      const { w, c } = make({ rd: 4, now: () => clock.t });
      await fill(w, c, cam(0, 0));
      const from = w.fake.issued.length;
      // Held, so its column is not freed under the other epoch.
      c.simHold(0, 0);
      c.markSimEdited([colKey(0, 0)]);
      applyTo(w, c, 2);
      w.settle(pendingAt(w, 'MESH', 0, 0));
      await flush();
      await frames(w, c, clock, late);
      applyTo(w, c, 1);
      await frames(w, c, clock, 60);
      expect(meshIssues(w, 0, 0, from).map((i) => w.fake.issuedSim[i])).toEqual([true, true]);
      expect(stagesOf(w, 0, 0)).toHaveLength(2);
      expect(w.fake.violations).toEqual([]);
      expect(w.fake.events).toEqual([]);
    });

    test('an Apply undone after the column was freed with its mesh kept: regenerated, it keeps that mesh, so the want is still served, exactly once', async () => {
      const clock = { t: 0 };
      const { w, c } = make({ rd: 4, now: () => clock.t });
      await fill(w, c, cam(0, 0));
      const from = w.fake.issued.length;
      c.markSimEdited([colKey(0, 0)]);
      applyTo(w, c, 2);
      w.settle(pendingAt(w, 'MESH', 0, 0));
      await flush();
      const f0 = w.fake.frees.length;
      c.update(cam(0, 0));
      expect(has(w.fake.frees.slice(f0), 0, 0)).toBe(true);
      applyTo(w, c, 1);
      await frames(w, c, clock, 60);
      expect(recordOf(w, 0, 0)).toMatchObject({ status: 3, epoch: 1 });
      expect(meshIssues(w, 0, 0, from).map((i) => w.fake.issuedSim[i])).toEqual([true, true]);
      expect(stagesOf(w, 0, 0)).toHaveLength(2);
      expect(w.fake.violations).toEqual([]);
      expect(w.fake.events).toEqual([]);
    });

    test('an Apply that drops the sim\'s staged payload before it is shown, then undone: meshed again exactly once; a payload already shown is not', async () => {
      for (const drops of [true, false]) {
        const clock = { t: 0 };
        const { w, c } = make({ rd: 4, now: () => clock.t });
        await fill(w, c, cam(0, 0));
        // Every first payload shown (`unstage` false).
        applyTo(w, c, 2);
        applyTo(w, c, 1);
        const from = w.fake.issued.length;
        c.markSimEdited([colKey(0, 0)]);
        await settleAll(w);
        expect(stagesOf(w, 0, 0)).toHaveLength(2);
        w.fake.unstageReturns = () => drops;
        applyTo(w, c, 2);
        applyTo(w, c, 1);
        await frames(w, c, clock, 40);
        expect(meshIssues(w, 0, 0, from), `drops ${drops}`).toHaveLength(drops ? 2 : 1);
        expect(w.fake.violations).toEqual([]);
        expect(w.fake.events).toEqual([]);
      }
    });

    test('a sim payload shown, its column regenerated under an Apply, and the Apply undone before the new mesh shows: the mesh shown has the sim\'s change, no MESH follows', async () => {
      const clock = { t: 0 };
      const { w, c } = make({ rd: 4, now: () => clock.t });
      await fill(w, c, cam(0, 0));
      c.markSimEdited([colKey(0, 0)]);
      await settleAll(w);
      expect(stagesOf(w, 0, 0)).toHaveLength(2);
      // The Apply finds the sim's payload shown (`unstage` false); the regenerated column's own is staged, not shown.
      applyTo(w, c, 2);
      await frames(w, c, clock, 60);
      expect(stagesOf(w, 0, 0)).toHaveLength(3);
      expect(w.fake.revealedEpoch.get(colKey(0, 0))).toBe(2);
      w.fake.unstageReturns = () => true;
      const from = w.fake.issued.length;
      applyTo(w, c, 1);
      await frames(w, c, clock, 60);
      expect(recordOf(w, 0, 0)).toMatchObject({ status: 3, epoch: 1 });
      expect(w.fake.revealedEpoch.get(colKey(0, 0))).toBe(1);
      expect(meshIssues(w, 0, 0, from)).toEqual([]);
      expect(w.fake.violations).toEqual([]);
      expect(w.fake.events).toEqual([]);
    });
  });
});

describe('progressFraction and phaseName (SP4a spec §8.3, over the coordinator counts)', () => {
  const p = (done: Partial<Record<Stage, number>>): CoordinatorCounts => {
    const c = createCoordinatorCounts();
    for (const st of ['T', 'D', 'L', 'MESH'] as const) {
      c[st].needed = 10;
      c[st].done = done[st] ?? 0;
    }
    return c;
  };

  test('the fraction is 0.2·T + 0.05·D + 0.25·L + 0.35·MESH + 0.15·uploads, each done/needed', () => {
    expect(progressFraction(p({ T: 10 }), 0, 4)).toBeCloseTo(0.2, 12);
    expect(progressFraction(p({ T: 10, D: 10 }), 0, 4)).toBeCloseTo(0.25, 12);
    expect(progressFraction(p({ T: 10, D: 10, L: 5 }), 0, 4)).toBeCloseTo(0.375, 12);
    expect(progressFraction(p({ T: 10, D: 10, L: 10, MESH: 10 }), 2, 4)).toBeCloseTo(0.925, 12);
    expect(progressFraction(p({ T: 10, D: 10, L: 10, MESH: 10 }), 4, 4)).toBe(1);
    expect(progressFraction(createCoordinatorCounts(), 0, 0)).toBe(0);
  });

  test('the phase is the earliest stage still running: Generating (T, D), Lighting, Meshing, then Preparing the view', () => {
    expect(phaseName(p({ T: 9 }), 0, 0)).toBe('Generating');
    expect(phaseName(p({ T: 10, D: 9, L: 3 }), 0, 0)).toBe('Generating');
    expect(phaseName(p({ T: 10, D: 10, L: 3 }), 0, 0)).toBe('Lighting');
    expect(phaseName(p({ T: 10, D: 10, L: 10, MESH: 9 }), 0, 0)).toBe('Meshing');
    expect(phaseName(p({ T: 10, D: 10, L: 10, MESH: 10 }), 4, 4)).toBe('Preparing the view');
  });

  test('a fill\'s counts rise monotonically to a fraction of 1 with the uploads done', async () => {
    const { w, c } = make({ rd: 6 });
    c.update(cam(0, 0));
    await flush();
    const counts = createCoordinatorCounts();
    let last = progressFraction(c.counts(counts), 0, 1);
    expect(last).toBe(0);
    expect(phaseName(counts, 0, 1)).toBe('Generating');
    while (w.fake.pending.length > 0) {
      w.settle();
      await flush();
      const f = progressFraction(c.counts(counts), 0, 1);
      expect(f).toBeGreaterThanOrEqual(last);
      last = f;
    }
    expect(last).toBeCloseTo(0.85, 12);
    expect(progressFraction(counts, 5, 5)).toBe(1);
    expect(phaseName(counts, 0, 5)).toBe('Preparing the view');
  });
});

describe('worldJobsOf (ruling P30, SP4b spec §3.13)', () => {
  const done = (cx: number, cz: number, versions: Int32Array | null): ColumnDone => ({ cx, cz, ms: 3, versions, generation: 0 });
  /** A reply issued under generation 5 (SP4c spec §4.6: the outcome carries the job's generation, not the pool's now). */
  const done5 = (cx: number, cz: number, versions: Int32Array | null): ColumnDone => ({ cx, cz, ms: 3, versions, generation: 5 });
  const lightVersions = Int32Array.from({ length: 18 }, (_, i) => i + 1);
  const payload = { cx: 4, cz: 5, versions: Int32Array.from({ length: 18 }, (_, i) => 100 + i) } as unknown as ColumnMeshPayload;
  const calls: string[] = [];
  let live = 3;
  let epoch = 0;
  const pool = {
    get epoch() { return epoch; },
    terrain: (cx: number, cz: number, protoOnly?: boolean) => { calls.push(`terrain ${cx} ${cz} ${String(protoOnly)}`); return Promise.resolve(done(cx, cz, null)); },
    decorate: (cx: number, cz: number) => { calls.push(`decorate ${cx} ${cz}`); return Promise.resolve(done(cx, cz, null)); },
    light: (cx: number, cz: number) => { calls.push(`light ${cx} ${cz}`); return Promise.resolve(done(cx, cz, lightVersions)); },
    meshColumn: (cx: number, cz: number, o?: { readonly edit?: boolean; readonly sim?: boolean; readonly revealDone?: number }) => {
      calls.push(o === undefined ? `meshColumn ${cx} ${cz}` : `meshColumn ${cx} ${cz} ${JSON.stringify(o)}`);
      return Promise.resolve({ payload, generation: 0 });
    },
    cancelWorld: (pred: (stage: Stage, cx: number, cz: number) => boolean) => { calls.push(`cancelWorld ${String(pred('T', 0, 0))}`); },
    liveWorkers: () => live,
  } as unknown as WorkerPool;

  test('T, D, L and MESH map to terrain, decorate, light and meshColumn', async () => {
    calls.length = 0;
    const jobs = worldJobsOf(pool);
    expect(await jobs.run('T', 1, -2, false, false)).toEqual({ versions: null, payload: null, generation: 0 });
    expect(await jobs.run('D', 1, -2, false, false)).toEqual({ versions: null, payload: null, generation: 0 });
    const l = await jobs.run('L', 1, -2, false, false);
    expect(l.versions).toBe(lightVersions);
    expect(l.payload).toBeNull();
    const m = await jobs.run('MESH', 4, 5, false, false);
    expect(m.payload).toBe(payload);
    expect(m.versions).toBe(payload.versions);
    expect(calls).toEqual(['terrain 1 -2 false', 'decorate 1 -2', 'light 1 -2', 'meshColumn 4 5']);
  });

  test('T with protoOnly runs terrain(cx, cz, true) (SP4b spec §3.7)', async () => {
    calls.length = 0;
    expect(await worldJobsOf(pool).run('T', 3, 4, true, false)).toEqual({ versions: null, payload: null, generation: 0 });
    expect(calls).toEqual(['terrain 3 4 true']);
  });

  test('an edit MESH runs meshColumn(cx, cz, { edit: true }) (SP5a spec §2.6, D22)', async () => {
    calls.length = 0;
    const m = await worldJobsOf(pool).run('MESH', 4, 5, false, true);
    expect(m.payload).toBe(payload);
    expect(calls).toEqual(['meshColumn 4 5 {"edit":true}']);
  });

  test('a sim MESH runs meshColumn(cx, cz, { sim: true }); with `revealDoneOf`, { edit: false, sim: true, revealDone } (SP7c spec §5.3, D25)', async () => {
    calls.length = 0;
    expect((await worldJobsOf(pool).run('MESH', 4, 5, false, false, true)).payload).toBe(payload);
    expect((await worldJobsOf(pool, null, () => 7).run('MESH', 4, 5, false, false, true)).payload).toBe(payload);
    expect(calls).toEqual(['meshColumn 4 5 {"sim":true}', 'meshColumn 4 5 {"edit":false,"sim":true,"revealDone":7}']);
  });

  test('with `revealDoneOf` (SP7b spec §4.1, D21), every MESH passes { edit, revealDone } with its value for the column; T, D and L are unchanged', async () => {
    calls.length = 0;
    const asked: string[] = [];
    const jobs = worldJobsOf(pool, null, (cx, cz) => { asked.push(`${cx} ${cz}`); return cx === 4 ? 0x1EF : 3; });
    expect((await jobs.run('MESH', 4, 5, false, false)).payload).toBe(payload);
    expect((await jobs.run('MESH', 6, 5, false, true)).payload).toBe(payload);
    await jobs.run('T', 1, 2, false, false);
    expect(calls).toEqual(['meshColumn 4 5 {"edit":false,"revealDone":495}', 'meshColumn 6 5 {"edit":true,"revealDone":3}', 'terrain 1 2 false']);
    expect(asked).toEqual(['4 5', '6 5']);
  });

  test('cancel is cancelWorld and liveWorkers the pool\'s', () => {
    calls.length = 0;
    const jobs = worldJobsOf(pool);
    jobs.cancel(() => true);
    expect(calls).toEqual(['cancelWorld true']);
    expect(jobs.liveWorkers()).toBe(3);
    live = 1;
    expect(jobs.liveWorkers()).toBe(1);
  });

  test('generation() is the pool\'s epoch now, and each outcome carries the generation its reply was issued under (SP4c spec §4.2, §4.6)', async () => {
    const jobs = worldJobsOf(pool);
    expect(jobs.generation()).toBe(0);
    epoch = 6;
    expect(jobs.generation()).toBe(6);
    const old = {
      epoch: 6,
      terrain: (cx: number, cz: number) => Promise.resolve(done5(cx, cz, null)),
      decorate: (cx: number, cz: number) => Promise.resolve(done5(cx, cz, null)),
      light: (cx: number, cz: number) => Promise.resolve(done5(cx, cz, lightVersions)),
      meshColumn: () => Promise.resolve({ payload, generation: 5 }),
    } as unknown as WorkerPool;
    const j = worldJobsOf(old);
    for (const st of ['T', 'D', 'L', 'MESH'] as const) expect((await j.run(st, 1, 2, false, false)).generation, st).toBe(5);
    epoch = 0;
  });

  test('rejections pass through unchanged', async () => {
    const full = new StoreFullError('blocks full');
    const cancelled = new JobCancelled();
    const failing = {
      terrain: () => Promise.reject(full),
      decorate: () => Promise.reject(cancelled),
      light: () => Promise.reject(full),
      meshColumn: () => Promise.reject(cancelled),
    } as unknown as WorkerPool;
    const jobs = worldJobsOf(failing);
    await expect(jobs.run('T', 0, 0, false, false)).rejects.toBe(full);
    await expect(jobs.run('D', 0, 0, false, false)).rejects.toBe(cancelled);
    await expect(jobs.run('L', 0, 0, false, false)).rejects.toBe(full);
    await expect(jobs.run('MESH', 0, 0, false, false)).rejects.toBe(cancelled);
  });

  /** One edit entry: stone at section 4, voxel 17. */
  const DIFF: ColumnDiff = { sy: Uint8Array.of(4), idx: Uint16Array.of(17), value: Uint32Array.of(STONE << 8) };
  /** A pool whose `decorate` records its `diff` argument; the other jobs answer as `pool`'s. */
  const diffPool = () => {
    const decorates: Array<{ readonly cx: number; readonly cz: number; readonly diff: ColumnDiff | undefined }> = [];
    const p = {
      epoch: 0,
      scopeOf: () => 0,
      terrain: (cx: number, cz: number) => Promise.resolve(done(cx, cz, null)),
      decorate: (cx: number, cz: number, diff?: ColumnDiff) => { decorates.push({ cx, cz, diff }); return Promise.resolve(done(cx, cz, null)); },
      light: (cx: number, cz: number) => Promise.resolve(done(cx, cz, lightVersions)),
      meshColumn: () => Promise.resolve({ payload, generation: 0 }),
      cancelWorld: () => {},
      liveWorkers: () => 3,
    } as unknown as WorkerPool;
    return { p, decorates };
  };
  /** A read-through whose entry set is `keys`, recording each `diff` request; `answer` settles it. */
  const readThrough = (keys: ReadonlyArray<readonly [number, number]>, answer: (cx: number, cz: number) => Promise<ColumnDiff | null>) => {
    const asked: Array<readonly [number, number]> = [];
    const rt: ReadThrough = {
      hasEntries: (cx, cz) => has(keys, cx, cz),
      diff: (cx, cz) => { asked.push([cx, cz]); return answer(cx, cz); },
    };
    return { rt, asked };
  };

  test('a D on a column with entries awaits the diff and passes it; a D on another column passes none and does not call `diff` (SP5a spec §2.5, D21)', async () => {
    let answer: ((d: ColumnDiff | null) => void) | null = null;
    const { rt, asked } = readThrough([[1, -2]], () => new Promise<ColumnDiff | null>((resolve) => { answer = resolve; }));
    const { p, decorates } = diffPool();
    const jobs = worldJobsOf(p, rt);
    const d = jobs.run('D', 1, -2, false, false);
    await flush();
    // Asked once, and the D waits for the answer.
    expect(asked).toEqual([[1, -2]]);
    expect(decorates).toEqual([]);
    answer!(DIFF);
    expect(await d).toEqual({ versions: null, payload: null, generation: 0 });
    expect(decorates).toHaveLength(1);
    expect(decorates[0]!.diff).toBe(DIFF);
    // Another column: today's path, decorate called inside run (no wait) with no diff.
    const other = jobs.run('D', 2, -2, false, false);
    expect(decorates[1]).toEqual({ cx: 2, cz: -2, diff: undefined });
    await other;
    // T, L and MESH of the column with entries do not ask either.
    await jobs.run('T', 1, -2, false, false);
    await jobs.run('L', 1, -2, false, false);
    await jobs.run('MESH', 1, -2, false, false);
    expect(asked).toEqual([[1, -2]]);
    expect(decorates).toHaveLength(2);
  });

  test.each<[string, (p: { epoch: number; decorateScope: number }) => void]>([
    ['pool epoch (a configure)', (p) => { p.epoch++; p.decorateScope++; }],
    ['decorate scope (a bumpScope)', (p) => { p.decorateScope++; }],
  ])('a D whose %s moves while its diff is pending rejects JobCancelled and decorate is not called; an unmoved one decorates (SIM-4)', async (_n, move) => {
    const decorates: Array<readonly [number, number]> = [];
    const state = { epoch: 3, decorateScope: 3 };
    const p = {
      get epoch() { return state.epoch; },
      scopeOf: (phase: string) => { expect(phase).toBe('decorate'); return state.decorateScope; },
      decorate: (cx: number, cz: number) => { decorates.push([cx, cz]); return Promise.resolve(done(cx, cz, null)); },
    } as unknown as WorkerPool;
    const answers: Array<(d: ColumnDiff | null) => void> = [];
    const { rt } = readThrough([[1, -2]], () => new Promise<ColumnDiff | null>((resolve) => { answers.push(resolve); }));
    const jobs = worldJobsOf(p, rt);
    for (const diff of [DIFF, null]) {
      const d = jobs.run('D', 1, -2, false, false);
      await flush();
      move(state);
      answers.shift()!(diff);
      await expect(d).rejects.toBeInstanceOf(JobCancelled);
    }
    expect(decorates).toEqual([]);
    // Unmoved since the run: the D decorates.
    const d = jobs.run('D', 1, -2, false, false);
    await flush();
    answers.shift()!(DIFF);
    await d;
    expect(decorates).toEqual([[1, -2]]);
  });

  test('a read-through whose `diff` resolves null (the sim failed) runs D without an overlay (SP5a spec §2.1, §2.5)', async () => {
    const { rt, asked } = readThrough([[1, -2]], () => Promise.resolve(null));
    const { p, decorates } = diffPool();
    expect(await worldJobsOf(p, rt).run('D', 1, -2, false, false)).toEqual({ versions: null, payload: null, generation: 0 });
    expect(asked).toEqual([[1, -2]]);
    expect(decorates).toEqual([{ cx: 1, cz: -2, diff: undefined }]);
  });
});

/**
 * The fake world's jobs as the pool `worldJobsOf` adapts (`ColumnDone` and `MeshColumnDone`), recording each
 * decorate's `diff` argument: the coordinator then runs over the page's adapter and its read-through.
 */
function poolOver(inner: CoordinatorJobs, decorates: Array<{ readonly cx: number; readonly cz: number; readonly diff: ColumnDiff | undefined }>) {
  const column = (cx: number, cz: number) => (o: JobOutcome): ColumnDone => ({ cx, cz, ms: 1, versions: o.versions, generation: o.generation });
  return {
    get epoch() { return inner.generation(); },
    // No epoch cells: a phase's scope is the generation.
    scopeOf: () => inner.generation(),
    terrain: (cx: number, cz: number, protoOnly = false) => inner.run('T', cx, cz, protoOnly, false).then(column(cx, cz)),
    decorate: (cx: number, cz: number, diff?: ColumnDiff) => {
      decorates.push({ cx, cz, diff });
      return inner.run('D', cx, cz, false, false).then(column(cx, cz));
    },
    light: (cx: number, cz: number) => inner.run('L', cx, cz, false, false).then(column(cx, cz)),
    meshColumn: (cx: number, cz: number, o?: { readonly edit: boolean }) => (
      inner.run('MESH', cx, cz, false, o?.edit === true).then((r) => ({ payload: r.payload!, generation: r.generation }))
    ),
    cancelWorld: (pred: (stage: Stage, cx: number, cz: number) => boolean) => inner.cancel(pred),
    liveWorkers: () => inner.liveWorkers(),
  } satisfies Pick<WorkerPool, 'epoch' | 'scopeOf' | 'terrain' | 'decorate' | 'light' | 'meshColumn' | 'cancelWorld' | 'liveWorkers'>;
}

describe('worldJobsOf over the sim client: the sim failure path (SP5a spec §2.1, §2.5, §6.3)', () => {
  test('sim failure: with a fake sim that never answers, simClient\'s failure resolves every pending wait null, so each held D runs and settles; simUnpinAll then lets the frees follow (a pinned column beyond keepVoxels freed in the next update)', async () => {
    const rd = 4;
    const posted: Array<Record<string, unknown>> = [];
    const worker: SimWorkerLike = {
      onmessage: null,
      onerror: null,
      postMessage: (m) => { posted.push(m as Record<string, unknown>); },
      terminate: () => {},
    };
    let c: Coordinator | null = null;
    // The page's failure handler (§2.1): every sim pin released, synchronously, before the waits settle.
    const sim = createSimClient(() => worker, { onFailure: () => c!.simUnpinAll() });
    const decorates: Array<{ readonly cx: number; readonly cz: number; readonly diff: ColumnDiff | undefined }> = [];
    const made = make({ rd, workers: 5, jobsOf: (inner) => worldJobsOf(poolOver(inner, decorates), sim) });
    const w = made.w;
    c = made.c;
    await fill(w, c, cam(0, 0));
    // No entries yet: every D ran with no diff and no diff was asked.
    expect(decorates.length).toBeGreaterThan(0);
    expect(decorates.every((d) => d.diff === undefined)).toBe(true);
    expect(posted).toEqual([]);
    // Three columns the camera reaches from (7, 0), not tracked yet, hold entries: the sim's one answered batch (a
    // reply delivered by hand) names them; it answers nothing after it.
    const entries: Array<readonly [number, number]> = [];
    for (let x = 8; x <= 15 && entries.length < 3; x++) if (inSet('D', x, 0, 7, 0, rd) && recordOf(w, x, 0) === undefined) entries.push([x, 0]);
    expect(entries.length).toBe(3);
    const edit = { x: 8, y: 70, z: 8, op: 'set', value: STONE << 8, expect: 0 } as const;
    expect(c.editState(0, 0)).toBe(0);
    c.simPin(0, 0);
    const first = sim.edits([edit]);
    worker.onmessage!({ data: {
      type: 'edited', id: posted.at(-1)!['id'], prev: new Uint32Array(1).fill(0xFFFFFFFF), next: new Uint32Array(1).fill(STONE << 8),
      dirty: new Float64Array([colKey(0, 0)]), entryAdded: new Float64Array(entries.map(([x, z]) => colKey(x, z))),
      entryRemoved: new Float64Array(0), refused: null, relightMs: 0.5, editMs: 1, limboMax: 0, subBatchMaxMs: 1, pending: 0,
      gathered: new Int32Array(0), gatheredPrev: new Uint32Array(0), gatheredNext: new Uint32Array(0),
      takenFluid: 0, takenEighths: 0,
    } });
    expect((await first).refused).toBeNull();
    c.simUnpin(0, 0);
    // A second edit at (-4, 0) is never answered: its 3 × 3 stays pinned.
    expect(c.editState(-4, 0)).toBe(0);
    c.simPin(-4, 0);
    const lost = sim.edits([{ ...edit, x: -56 }]).then(() => null, (e: unknown) => e);
    const beyond = around(-4, 0).filter(([x, z]) => !hasFlag(M_KEEP_VOXELS, x, z, 7, 0, rd));
    expect(beyond.length).toBe(6);
    for (let u = 0; u < 50; u++) await fill(w, c, cam(7, 0));
    // Each D on a column with entries asked once and is held: in flight for the coordinator, never run.
    const asked = posted.filter((m) => m['type'] === 'diff').map((m) => [m['cx'] as number, m['cz'] as number] as const);
    expect(asked.length).toBe(3);
    for (const [x, z] of entries) {
      expect(has(asked, x, z), `(${x}, ${z}) asked`).toBe(true);
      expect(w.fake.issued.some((j) => j.stage === 'D' && j.cx === x && j.cz === z), `D at (${x}, ${z}) run`).toBe(false);
      expect(recordOf(w, x, z)?.status, `(${x}, ${z})`).toBe(1);
    }
    expect(read(c).D.inFlight).toBe(3);
    for (const [x, z] of beyond) expect(has(w.fake.frees, x, z), `(${x}, ${z}) freed while pinned`).toBe(false);
    const f0 = w.fake.frees.length;
    const d0 = decorates.length;
    worker.onerror!(new Error('the sim died'));
    expect(sim.failed).toBe(true);
    expect(await lost).toBeInstanceOf(SimFailed);
    // Every wait resolved null: each held D ran with no overlay.
    const ran = decorates.slice(d0);
    expect(ran.length).toBe(3);
    for (const [x, z] of entries) expect(ran.filter((d) => d.cx === x && d.cz === z), `(${x}, ${z})`).toEqual([{ cx: x, cz: z, diff: undefined }]);
    // The pins are released: the next update frees the pinned columns beyond keepVoxels.
    c.update(cam(7, 0));
    const frees = w.fake.frees.slice(f0);
    for (const [x, z] of beyond) expect(has(frees, x, z), `(${x}, ${z}) freed after the failure`).toBe(true);
    // Each held D settles and the world fills.
    await settleAll(w);
    for (let u = 0; u < 5; u++) await fill(w, c, cam(7, 0));
    for (const [x, z] of entries) expect(recordOf(w, x, z)?.status, `(${x}, ${z}) Published`).toBe(3);
    const n = read(c);
    expect([n.D.inFlight, n.D.done, n.MESH.done]).toEqual([0, n.D.needed, n.MESH.needed]);
    // Later Ds ask nothing: the entry set emptied.
    expect(posted.filter((m) => m['type'] === 'diff').length).toBe(3);
    expect(w.fake.violations).toEqual([]);
  });
});

describe('createCoordinator: the simulation distance\'s holds at the RD ring (SP7c spec §5.2, §7, D9, D24; Spec correction 4)', () => {
  /** The colKeys of the fake's records (the loaded columns). */
  const loaded = (w: World): number[] => [...w.fake.records.values()].map((r) => colKey(r.cx, r.cz));

  test('at RD 4 with sim 2 and with sim 4, and at RD 16 with sim 16, every column of `simHoldSet(cam, sim)` held through `simHold` is in the L set and not freeable', async () => {
    for (const [rd, sim] of [[4, 2], [4, 4], [16, 16]] as const) {
      const at = `RD ${rd}, sim ${sim}`;
      const set = [...simHoldSet(0, 0, sim)];
      // The sets (SP7b §8): with the sim distance ≤ RD every disc column is in the MESH set, its 3 × 3 in the L set.
      for (const k of set) {
        const [x, z] = [colKeyCx(k), colKeyCz(k)];
        expect(inSet('L', x, z, 0, 0, rd), `${at}: (${x}, ${z}) in the L set`).toBe(true);
        if (inSimDisc(x, z, sim)) expect(inSet('MESH', x, z, 0, 0, rd), `${at}: (${x}, ${z}) in the MESH set`).toBe(true);
      }
      const { w, c } = make({ rd });
      await fill(w, c, cam(0, 0));
      for (const k of set) {
        expect(recordOf(w, colKeyCx(k), colKeyCz(k))?.status, `${at}: (${colKeyCx(k)}, ${colKeyCz(k)}) Published`).toBe(3);
        c.simHold(colKeyCx(k), colKeyCz(k));
      }
      // Then every column the coordinator would keep without the holds goes: at RD 16 the render distance drops to 4
      // (keepVoxels 10: the disc reaches 17); at RD 4 the camera jumps 30 columns east (keepVoxels 10: the old window, x ≤
      // 10, lies beyond it, in torus slots the new window does not use).
      const old = loaded(w);
      const cam1 = rd === 16 ? cam(0, 0) : cam(30, 0);
      if (rd === 16) c.setRenderDistance(4);
      const keep = (k: number): boolean => hasFlag(M_KEEP_VOXELS, colKeyCx(k), colKeyCz(k), cam1.x >> 4, cam1.z >> 4, 4);
      const gone = old.filter((k) => !keep(k) && !set.includes(k));
      expect(gone.length, `${at}: columns to free`).toBeGreaterThan(0);
      for (let u = 0; u < 200 && gone.some((k) => recordOf(w, colKeyCx(k), colKeyCz(k)) !== undefined); u++) await fill(w, c, cam1);
      for (const k of gone) expect(recordOf(w, colKeyCx(k), colKeyCz(k)), `${at}: (${colKeyCx(k)}, ${colKeyCz(k)}) freed`).toBeUndefined();
      for (const k of set) {
        expect(has(w.fake.frees, colKeyCx(k), colKeyCz(k)), `${at}: held (${colKeyCx(k)}, ${colKeyCz(k)}) not freed`).toBe(false);
        expect(recordOf(w, colKeyCx(k), colKeyCz(k))?.status).toBe(3);
      }
      expect(read(c)).toMatchObject({ editDropped: 0 });
      expect(w.fake.violations, at).toEqual([]);
    }
  });

  test('a one-column camera move through `createSimDisc` keeps the old set held until `viewed` resolves', async () => {
    const { w, c } = make({ rd: 4 });
    await fill(w, c, cam(0, 0));
    const viewed: Array<() => void> = [];
    const disc = createSimDisc({ sim: { view: () => new Promise<void>((resolve) => { viewed.push(resolve); }) }, coordinator: c });
    disc.update(0, 0, 2);
    viewed[0]!();
    await flush();
    const s0 = [...simHoldSet(0, 0, 2)];
    const s1 = [...simHoldSet(1, 0, 2)];
    const left = s0.filter((k) => !s1.includes(k));
    expect([disc.held, left.length]).toEqual([45, 7]);
    // The camera moves one column east; the sim's answer is still out. Meanwhile every column the coordinator would
    // keep without the holds goes (the coordinator's camera 30 columns away stands for the pressure of a teleport or a
    // render-distance drop): the union of both sets stays.
    disc.update(1, 0, 2);
    expect(disc.held).toBe(45 + 7);
    const far = cam(30, 0);
    for (let u = 0; u < 60; u++) await fill(w, c, far);
    expect(w.fake.frees.length, 'the old window freed around the union').toBeGreaterThan(100);
    for (const k of [...s0, ...s1]) expect(has(w.fake.frees, colKeyCx(k), colKeyCz(k)), `(${colKeyCx(k)}, ${colKeyCz(k)}) kept before viewed`).toBe(false);
    // `viewed`: the old set's leftovers are released and freed at the next update; the new set stays.
    viewed[1]!();
    await flush();
    expect(disc.held).toBe(45);
    const f0 = w.fake.frees.length;
    c.update(far);
    const frees = w.fake.frees.slice(f0);
    expect(frees.map(([x, z]) => colKey(x, z)).sort((a, b) => a - b)).toEqual([...left].sort((a, b) => a - b));
    for (const k of s1) expect(recordOf(w, colKeyCx(k), colKeyCz(k))?.status, `(${colKeyCx(k)}, ${colKeyCz(k)}) kept`).toBe(3);
    expect(w.fake.violations).toEqual([]);
  });

  test('an Apply under the disc\'s holds (SP7c spec §5.2, §8.3): a held stale column is never freed and keeps `regenerating` set, so the sim\'s gate cannot resume before the page lifts the holds; lifted, every stale column is freed and refilled and `regenerating` clears', async () => {
    const { w, c } = make({ rd: 4 });
    await fill(w, c, cam(0, 0));
    const set = [...simHoldSet(0, 0, 2)];
    for (const k of set) c.simHold(colKeyCx(k), colKeyCz(k));
    const f0 = w.fake.frees.length;
    applyTo(w, c, 2);
    await settleDown(w, c, cam(0, 0), () => 0);
    // Nothing is left to run, yet the refill is not done: the held columns wait for the page's lift.
    for (const k of set) expect(has(w.fake.frees.slice(f0), colKeyCx(k), colKeyCz(k)), `(${colKeyCx(k)}, ${colKeyCz(k)}) kept while held`).toBe(false);
    expect(read(c).stale).toBeGreaterThan(0);
    expect(c.regenerating).toBe(true);
    for (const k of set) c.simUnhold(colKeyCx(k), colKeyCz(k));
    await settleDown(w, c, cam(0, 0), () => 0);
    for (const k of set) expect(has(w.fake.frees.slice(f0), colKeyCx(k), colKeyCz(k)), `(${colKeyCx(k)}, ${colKeyCz(k)}) freed once lifted`).toBe(true);
    expect([read(c).stale, c.regenerating]).toEqual([0, false]);
    expect(w.fake.violations).toEqual([]);
    expect(w.fake.events).toEqual([]);
  });

  test('the page\'s Apply over the fake pool (`createSimDisc` + `createSimApplyGate`, SP7c spec §5.2, §8.3): `simPause`, then the lift\'s `view`; the holds go only at its `viewed` (three frames late here), the refill completes, then the disc is held again and viewed before `simResume`', async () => {
    const { w, c } = make({ rd: 4 });
    await fill(w, c, cam(0, 0));
    const posts: string[] = [];
    const viewed: Array<() => void> = [];
    const sim = {
      view: (cx: number, cz: number, d: number) => {
        posts.push(`view ${cx},${cz},${d}`);
        return new Promise<void>((resolve) => { viewed.push(resolve); });
      },
      simPause: () => { posts.push('simPause'); },
      simResume: (seedText: string) => { posts.push(`simResume ${seedText}`); },
    };
    const disc = createSimDisc({ sim, coordinator: c });
    disc.update(0, 0, 2);
    viewed[0]!();
    await flush();
    expect(disc.held).toBe(45);
    const gate = createSimApplyGate({ sim, disc, params: () => ({ seedText: 'applied', params: {} }) });
    gate.applying();
    applyTo(w, c, 2);
    expect(posts).toEqual(['view 0,0,2', 'simPause', 'view 0,0,2']);
    let frames = 0;
    for (; frames < 400 && !posts.includes('simResume applied'); frames++) {
      // The sim's answer to the lift's view comes three frames late: the gate must not resume meanwhile.
      if (frames === 3) {
        expect([disc.held, c.regenerating, posts.length]).toEqual([45, true, 3]);
        viewed[1]!();
        await flush();
        expect(disc.held).toBe(0);
      }
      c.update(cam(0, 0));
      await flush();
      while (w.fake.pending.length > 0) { w.settle(0); await flush(); }
      read(c);
      disc.update(0, 0, 2);
      gate.frame(c.regenerating);
    }
    expect(posts).toEqual(['view 0,0,2', 'simPause', 'view 0,0,2', 'view 0,0,2', 'simResume applied']);
    expect([read(c).stale, c.regenerating, disc.held]).toEqual([0, false, 45]);
    expect(frames).toBeGreaterThan(4);
    expect(w.fake.violations).toEqual([]);
    expect(w.fake.events).toEqual([]);
  });

  test('a hold never makes a MESH an edit drop', async () => {
    const { w, c } = make({ rd: 4 });
    c.update(cam(0, 0));
    await flush();
    /** The first pending MESH (settling the jobs before it in FIFO order until one is pending). */
    const nextMesh = async (): Promise<Pending> => {
      let i = -1;
      while (w.fake.pending.length > 0 && (i = w.fake.pending.findIndex((p) => p.stage === 'MESH')) < 0) { w.settle(); await flush(); }
      expect(i).toBeGreaterThanOrEqual(0);
      return w.fake.pending[i]!;
    };
    // The page holds the disc's 3 × 3 around a MESH in flight: its result is staged, nothing dropped.
    const a = await nextMesh();
    const held = [...simHoldSet(a.cx, a.cz, 2)];
    for (const k of held) c.simHold(colKeyCx(k), colKeyCz(k));
    w.settle(w.fake.pending.indexOf(a));
    await flush();
    expect(stagesOf(w, a.cx, a.cz)).toHaveLength(1);
    expect(read(c)).toMatchObject({ editDropped: 0, dropped: 0 });
    // An edit's pin over another MESH in flight drops it (SP5a spec §2.6): the hold is not a pin.
    const b = await nextMesh();
    c.simPin(b.cx, b.cz);
    w.settle(w.fake.pending.indexOf(b));
    await flush();
    expect(stagesOf(w, b.cx, b.cz)).toHaveLength(0);
    expect(read(c)).toMatchObject({ editDropped: 1 });
    c.simUnpin(b.cx, b.cz);
    for (const k of held) c.simUnhold(colKeyCx(k), colKeyCz(k));
    await settleAll(w);
    expect(stagesOf(w, b.cx, b.cz)).toHaveLength(1);
    expect(w.fake.violations).toEqual([]);
    expect(w.fake.events).toEqual([]);
  });
});
