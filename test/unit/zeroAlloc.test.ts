/**
 * Zero allocation at rest (SP4b spec §3.10, D25, §8.5): without movement or arriving results, the coordinator's
 * `update` and the page's frame step allocate nothing; nor do the frame's parts on their own (the clock with the FPS
 * limiter and the slow-frame notice, the fly step, the upload budget, the GPU estimate the bench reads every frame).
 * Each is warmed up, then measured over N more.
 *
 * SP4c's per-tick additions are inside the same rule (SP4c spec §4.10): the frame step runs, as the world page wires it,
 * the controls-owner check, the apply control's `tick` (at rest: its one adopt made, nothing configured since),
 * `setAuxPolicy` on a real pool with unchanged values, and on rendered frames the map overlay's `tick`, measured with the
 * map hidden and shown in split mode, where the arrow follows the camera through the tool's `setPlayer` (a fake
 * `MapCanvas` over the real `arrowRedrawWanted`). The coordinator's `apply` has its own test. Those hooks are also measured
 * each on its own under the 26 B bound: the frame step's budget has room for a small object per tick.
 *
 * SP5a's per-frame additions (SP5a spec §3.5, §4.1, §4.3, D25) are pinned per module below (the build HUD's refresh,
 * the hold repeat's tick, the walk step's reads) and together in the frame step, as the world page wires them: the
 * page's aim (the DDA, the hold repeat's tick, the queued clicks, the outline through the real `Selection` at a fixed
 * target) and the build HUD's refresh over the hotbar, flying and walking on a Published stone floor (the walk step).
 * SP5c's volume box (spec §6.1, D3) is pinned on its own: its `set` writes both lines' matrices and colours in place;
 * so is the ghost's `place` (spec §6.2, D25), which writes its matrix and the `ghostTurns` uniform only.
 * SP5c's selection tool (spec §1.2, §1.3, §10.5) is in the page's aim from SP5a's tests on, as the page wires it (the
 * tool's clicks, its reach, `createSelectActions` as the aim's `selection`), off until its own test turns it on with
 * both corners set: then the frame step writes the box and the label only when the tool's state changes.
 * SP7b's reveal manager (spec §4.5, D22) is pinned on its own, its `step` over a fake backend while 32 sets reveal,
 * and at rest with an unseen set outside the simulation disc but inside RD (Task 36 R1), the page's simulation
 * distance read through its closure.
 *
 * This measures allocation, not retention (the plan's spec correction to §8.5): `terrainHeap.test.ts` runs `gc()`
 * twice before every reading, which collects the short-lived per-call objects D25 bans. Here, after a double `gc()`,
 * the N calls run in `CHUNKS` chunks; before each a minor gc empties the young generation, the heap is read, a
 * `v8.GCProfiler` is started, the chunk's calls run, and the heap is read again with no gc in between. A chunk counts
 * only when the profiler recorded no GC (a scavenge would hide what the calls allocated) and is run again otherwise, up
 * to 3 tries, each retry after a full gc (which ends a marking in progress; Task 52, minors-7); if every try saw a GC
 * the test fails (its message counts the GCs by type), since a scavenge during a chunk at rest already means far more
 * allocation than the bound. The chunks' growths are summed over the N calls. Up to 3 attempts, the next one taken when
 * an attempt read over the bound: an allocation in the code repeats on every attempt, while a function TurboFan has not
 * yet installed (it compiles on a background thread, slower under load) reads high once and then settles, the earlier
 * attempts having warmed it up further. The heap is summed without V8's JIT spaces (`code_*`, `trusted_*`: what the
 * compiler installs there depends on its background threads, `terrainHeap.test.ts`); `new_space`, where short-lived
 * objects land, is counted. The harness and the coordinator at rest live in `fixtures/heapGrowth.ts`; the Apply case is
 * also measured with no TurboFan inlining in `zeroAllocNoInline.test.ts` (SP6a Task 52d: under load TurboFan compiled
 * `apply` with none of its callees inlined, and the doubles they returned were boxed).
 *
 * The bound, 256 KB over N = 10,000 calls, is under 26 B per call: one object per call fails it (measured on Node 24:
 * a double boxed as a HeapNumber 16 B, a closure's context 40 B, a 3-element array more). The whole frame step has a
 * boxing budget instead (`FRAME_STEP_ALLOC_MAX`, rulings R7). No wall-clock bound, so the tests tolerate a loaded
 * machine; 120 s timeouts. The coordinator is filled once and its frame step warmed up once, shared by the `update` and
 * the frame-step tests (rulings R7: the file stays under 25 s under the full suite's load).
 */
import v8 from 'node:v8';
import { BatchedMesh, Color, PerspectiveCamera, type Camera, type Material, type Mesh, type WebGLRenderer } from 'three';
import { afterAll, describe, expect, test, vi } from 'vitest';
import { REVEAL_NEVER } from '../../src/core/constants';
import { packRevealEntry } from '../../src/core/revealEntry';
import { colKey } from '../../src/core/coords';
import { hex64 } from '../../src/core/hash';
import { MEDIUM } from '../../src/core/params/graphicsPresets';
import { genKey, stageHashes } from '../../src/core/stage/hash';
import { OPENING_T, TIME_SPEEDS } from '../../src/daynight/dayNight';
import { createCoordinator, createCoordinatorCounts, type Coordinator, type CoordinatorCounts } from '../../src/engine/coordinator';
import { appliedDraftOf, type WorldStage } from '../../src/engine/invalidation';
import type { SessionState, WorldSession } from '../../src/engine/session';
import { createThrottle } from '../../src/engine/throttle';
import { createUploadBudget } from '../../src/engine/uploadBudget';
import { createWorkerPool, type WorkerLike } from '../../src/engine/workerPool';
import { SPEED_DEFAULT, stepFly, toggleMode, type FlyState } from '../../src/player/fly';
import { createHotbar } from '../../src/player/hotbar';
import type { Action } from '../../src/player/keymap';
import { castRayFrom, createRayHit } from '../../src/player/raycast';
import { EYE, createWalkState, setFeet, walkTick, type WalkReader, type WalkState } from '../../src/player/walk';
import { firstOrigin } from '../../src/render/floatingOrigin';
import { createFpsLimiter } from '../../src/render/fpsLimiter';
import { createGhost, type Ghost } from '../../src/render/ghost';
import { createMaterialSystem } from '../../src/render/materials/index';
import {
  applyRenderDistance, createCullStep, createXrayControl, gpuEstimateOf, stepReveal, XRAY_CLEAR, type GpuEstimate, type WorldRenderer,
} from '../../src/render/renderer';
import { createSectionRenderer, createSectionRendererCounts } from '../../src/render/sectionRenderer';
import { REFUSED_RED, SELECTION_YELLOW, createSelection, createVolumeBox, type Selection } from '../../src/render/selection';
import { createRevealManager, type RevealManager } from '../../src/render/reveal';
import { createSky } from '../../src/render/sky';
import { createFlatColorArray } from '../../src/render/textureArray';
import { createTintTexture } from '../../src/render/tintTexture';
import { createFrameStats } from '../../src/ui/frameStats';
import { DEFAULT_MAP_STATE, openMapSession } from '../../src/ui/map/mapState';
import type { MapTool, MapToolDeps } from '../../src/ui/map/mapTool';
import type { MapCanvas } from '../../src/ui/map/mapView';
import { createReplayingCanvas, draftOf, type Configured, type DriverStatus, type PreviewDriver } from '../../src/ui/map/previewDriver';
import { coversWorld, createApplyControl, createEpochs, updateAuxPolicy } from '../../src/ui/world/applyControl';
import { mountBuildHud } from '../../src/ui/world/buildHud';
import { createFogEase } from '../../src/ui/world/fogEase';
import { createFrameClock, createFrameNotice } from '../../src/ui/world/frameNotice';
import { createFrameStep, createMaskedReader, type FrameStepDeps } from '../../src/ui/world/frameStep';
import { createHoldRepeat } from '../../src/ui/world/holdRepeat';
import { createMapOverlay, type MapOverlay } from '../../src/ui/world/mapOverlay';
import { createModifyMode, createModifySwitch } from '../../src/ui/world/modifyMode';
import { createPlaces, PLACE_COLOURS } from '../../src/ui/world/places';
import { AUTOSAVE_MS } from '../../src/ui/world/autosave';
import {
  aimReach, applyWaterSetting, createAim, createClickQueue, createPageAutosave, createPageXray, createSelectActions, createSimDisc, newWorldRecord, pageKeyName,
  revealSimDistance, toolClicks, type Aim, type GhostHost, type PageXray, type SelectActions,
} from '../../src/ui/world/worldPage';
import { SETTINGS_DEFAULTS, type WorldSettings } from '../../src/ui/settings';
import { createXrayStrip } from '../../src/ui/world/xrayStrip';
import { fakePayload, revealFall, revealPayload } from './fixtures/payloads';
import {
  ATTEMPTS, N, ZERO_ALLOC_MAX, allocationOver, applyLoop, expectAtRest, fakeWorld, filledCoordinator, flush, gc,
} from './fixtures/heapGrowth';
import { expectCarriedAtRest } from './fixtures/walkCurrent';
import { createClipboardStore, type ClipboardStore } from '../../src/ui/world/clipboardStore';
import { createSelectTool, type SelectTool } from '../../src/ui/world/selectTool';
import { UNITS } from '../../src/audio/keys';
import { createBiomeTable } from '../../src/audio/model/biomePlaces';
import { createDirector, type DirectorInput } from '../../src/audio/model/director';
import { createFeetTracker, type FeetInput } from '../../src/audio/model/feet';
import { createHeard, HEARD, listen, NONE, WHERE } from '../../src/audio/model/listen';
import { createTurns } from '../../src/audio/model/turns';
import { LAVA_SOURCE, WATER_SOURCE } from '../../src/world/blocks/fluid';
import { AIR, COBBLESTONE, GLASS, ICE, LADDER, STONE } from '../../src/world/blocks/index';
import { createStore, type VoxelStore } from '../../src/world/store/store';
import { PLACE_SPECS } from '../../src/audio/places/index';
import { createRand } from '../../src/audio/rand';
import type { Scene } from '../../src/audio/types';
import type { SoundWorkerLike } from '../../src/engine/soundClient';
import { SURFACE_BIOMES } from '../../src/gen/biomes/registry';
import { createWorldSound, movementHeld, type SoundFrame, type WorldSound } from '../../src/ui/world/worldSound';
import type { MakeSoundMsg } from '../../src/workers/protocol';
import { createFalseAudio } from '../harness/falseAudio';
import { installDom } from './fixtures/domShim';

/**
 * The map tool's chunk, faked (the real tool mounts only in the browser smoke, SP4c spec §1.2, §9): its `setPlayer`
 * forwards to a fake `MapCanvas` whose `setPlayer` is the real one's body (`mapView.ts`): the real `arrowRedrawWanted`
 * decides, the arrow drawn at once where the real canvas schedules a rAF draw. Its clock is the frame's timestamp
 * (`arrow.now`): Node's `performance.now()` allocates on each call (the upload budget's note below).
 */
const arrow = vi.hoisted(() => ({ now: (): number => 0, setPlayer: 0, draws: 0, mounts: 0, places: -1, dotDraws: 0 }));
vi.mock('../../src/ui/map/mapTool', async () => {
  const { arrowRedrawWanted } = await import('../../src/ui/map/viewMath');
  return {
    createMapTool(_host: HTMLElement, deps: MapToolDeps): MapTool {
      arrow.mounts++;
      // As the real tool: the dots drawn at the mount and redrawn only at a change of the places (`setPlaces` schedules).
      const mapPlaces = deps.places ?? null;
      arrow.places = mapPlaces === null ? -1 : mapPlaces.places.list.length;
      if (mapPlaces !== null) {
        arrow.dotDraws++;
        mapPlaces.places.subscribe(() => { arrow.dotDraws++; });
      }
      let view = deps.initialView;
      let drawnX = 0;
      let drawnZ = 0;
      let drawnYaw = 0;
      let drawnAt = Number.NEGATIVE_INFINITY;
      let arrowDrawn = false;
      const draw = (x: number, z: number, yawDeg: number): void => {
        arrow.draws++;
        arrowDrawn = true;
        drawnX = x;
        drawnZ = z;
        drawnYaw = yawDeg;
        drawnAt = arrow.now();
      };
      const canvas: Pick<MapCanvas, 'setPlayer'> = {
        setPlayer(x, z, yawDeg) {
          arrow.setPlayer++;
          if (arrowRedrawWanted(arrowDrawn, drawnX, drawnZ, drawnYaw, x, z, yawDeg, view.bpp, drawnAt, arrow.now)) draw(x, z, yawDeg);
        },
      };
      return {
        show(c) { if (c !== undefined) view = { ...view, x: c.x, z: c.z }; },
        hide() {},
        // As the real tool (`mapTool.ts`).
        setPlayer: (x, z, yawDeg) => canvas.setPlayer(x, z, yawDeg),
        get view() { return view; },
        notices: {} as MapTool['notices'],
        setView(v) { view = v; },
        setEditable() {},
        pin: () => null,
        onPin: () => () => {},
        // The Caves tab's state (SP6a spec §7.3): pushed on a change only, never per frame.
        setXray() {},
        dispose() {},
      };
    },
  };
});

/**
 * The whole frame step's bound: a boxing budget of 256 B per tick (rulings R7, SP4b spec §8.5, D25). The frame's fresh
 * doubles cross calls TurboFan does not inline, and V8 boxes each as a 16 B HeapNumber: the median interval, the
 * snapped frame time and the interval passed to `throttle.push`, the clock's `dt` and the limiter's median, the fly
 * step's `dtS`, `pump`'s fractional yaw, `origin.update`'s position, `fogStep`'s `dt`, and inside `setFrameUniforms` the
 * time and the day/dusk factors passed to the sky, the sun and the lightmap. About 10 per tick: 158 B per tick measured
 * on Node 24 once the code settles; the budget is 1.6 times that. These are V8's calling convention, not objects our
 * code creates: those fail the 26 B bounds of the parts below (the clock, the fly step, the budget, the GPU estimate,
 * `update`), and any one added per tick on top of the boxing (16-40 B and more) shows here as a rise of the reading.
 * SP5a's frame (the aim, the build HUD's refresh, the walk step) read 171 B per tick flying and 178 B walking (Node 24),
 * once the aim passes its ray to the DDA in an array (`castRayFrom`: six doubles boxed at a `castRay` call read 265 B).
 * With the world's sound (SP8c1 spec §4.4) the walking frame reads 212 to 254 B on the attempt that meets the bound.
 * While the feet took their place and the time as numbers in calls it read about as much (227 to 247 B), so this budget
 * does not show that boxing: `SOUND_ALLOC_MAX` does.
 */
const FRAME_STEP_ALLOC_MAX = 256 * N;
/**
 * The world's sound on its own, `listen` and `frame`: 8 B a call, under one boxed double (16 B) a frame. It settles at 3
 * to 4 B; while the feet took their place and the time as numbers in calls it settled at 18 to 50 B, in part under the
 * general 26 B.
 */
const SOUND_ALLOC_MAX = 8 * N;
/**
 * Calls before a cheap part's measurement. 10·N, not N: measured on Node 24 (V8 13.6), the throttle's `push` and the
 * limiter's `tick` are still in Maglev with a TurboFan job compiling concurrently after 10,000 calls, and a job finalised
 * inside the window counts its on-heap allocations (37-48 B per call over the next 10,000); after 100,000 they settle.
 * Those parts cost microseconds per 1,000 calls.
 */
const WARM_UP = 10 * N;
/**
 * The frame step's warm-up, run once for the shared fixture: N ticks. A frame step at rest costs tens of microseconds
 * (the coordinator's `update` and `counts` most of it), so 10·N ticks would cost seconds, and tens of seconds under the
 * full suite's load (rulings R7). After N ticks the first attempt reads about 193 B per tick, after 2·N the 158 B of
 * the settled code; warming the cheap parts on their own first changes nothing measurable.
 */
const FRAME_WARM_UP = N;
/** `apply` + `update` pairs measured (and warmed up) in the Apply test: each is a pass over the 4,096 slots and a rebuild. */
const APPLY_N = 1_000;
const TIMEOUT_MS = 120_000;
/**
 * The reveal manager's step: a quarter of a water hop (an arrival step every 5 calls), a constant so the harness boxes
 * nothing; and its warm-up, half of N: its sets must keep revealing through the warm-up and every attempt.
 */
const REVEAL_STEP_S = 0.05;
const REVEAL_WARM_UP = N / 2;

/** The capped case's `writeCap`: under the 96 quads the 32 sets bring due every arrival step (5 calls), over 96 / 5. */
const CAPPED_WRITES = 16;

/** Stages and shows the 32 revealing sets of the reveal-manager cases (SP7b spec §4.5), each spring column's 3 × 3 shown. */
function stage32Revealing(m: RevealManager): void {
  // Per set, in its spring column's one water row: pair j (0 … 3,999) a side quad 2j shown at hop j and a cap 2j + 1
  // shown at j, hidden at j + 1, so every arrival step (every 5 calls) writes 2 shows and a hide per set until hop
  // 4,000 (step 20,000). The hops run past the generator's bound of 511 (the keys hold 12 bits) and `revealMax` puts
  // the set's end at hop 20,000 (5,000 s), past the longest run `allocationOver` can make (5,000 warm-up calls and 3
  // attempts of 10 chunks tried up to 3 times: 95,001 steps of 0.05 s, 4,750 s), so every set is still revealing at
  // the end of any run (SP7b rulings R19 item (a)).
  const QUADS = 8000;
  const springs: Array<[number, number]> = [];
  for (let z = -9; z <= 9; z += 3) for (let x = -9; x <= 9; x += 3) if (springs.length < 32 && Math.hypot(x, z) <= 12) springs.push([x, z]);
  expect(springs).toHaveLength(32);
  const shown = new Set<string>();
  for (const [sx, sz] of springs) {
    const base = fakePayload(sx, sz, [{ sy: 5, pass: 2, quads: QUADS }]);
    const reveal = new Uint32Array(2 * QUADS);
    for (let k = 0; k < QUADS; k++) {
      const show = (4 << 12) | (k >> 1);
      reveal[2 * k] = k;
      reveal[2 * k + 1] = ((show << 16) | ((k & 1) === 1 ? show + 1 : REVEAL_NEVER)) >>> 0;
    }
    // The hide order: the caps by hop, then the sides (never hidden).
    const revealOrder = Uint16Array.from({ length: QUADS }, (_, i) => (i < QUADS / 2 ? 2 * i + 1 : 2 * (i - QUADS / 2)));
    const revealMax = new Uint16Array(18);
    revealMax[8] = 20_000;
    m.staged({ ...base, reveal, revealOrder, revealVoxels: new Uint32Array(0), revealMax, revealLinks: new Uint32Array(2) });
    m.shown(sx, sz);
    shown.add(`${sx},${sz}`);
  }
  for (const [sx, sz] of springs) {
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (shown.has(`${sx + dx},${sz + dz}`)) continue;
        m.staged(fakePayload(sx + dx, sz + dz, []));
        m.shown(sx + dx, sz + dz);
        shown.add(`${sx + dx},${sz + dz}`);
      }
    }
  }
}

/**
 * Timestamps as rAF hands them: numbers already boxed (a holey array of tagged values), so the harness passes each
 * without allocating; a timestamp computed per call would be boxed by the harness itself.
 */
function boxedTimes(stepMs: number, warmUp = WARM_UP): readonly number[] {
  // Each attempt's chunks may each be tried `ATTEMPTS` times.
  const t: unknown[] = new Array(warmUp + ATTEMPTS * ATTEMPTS * N);
  t[0] = {}; // a non-number first: the array stays in tagged (not double) elements
  for (let i = 0; i < t.length; i++) t[i] = (i + 1) * stepMs;
  return t as number[];
}

/** The camera at rest: fractional values, as at run time (whole numbers would be Smis, never boxed). */
const restingFly = (): FlyState => ({ x: 8.5, y: 100.5, z: 8.5, yaw: 37.5, pitch: -10.5, vx: 0, vy: 0, vz: 0, speed: SPEED_DEFAULT, mode: 'fly' });

/** The ready reply the workers send for a session state: hex stage hashes and genKey (`taskHandler.ts`). */
function readyOf(s: SessionState): Configured['ready'] {
  const h = stageHashes(s.params);
  const hex: Record<string, string> = {};
  for (const [k, v] of Object.entries(h)) hex[k] = hex64(v!);
  return { stageHashes: hex, genKey: hex64(genKey(s.seed, h)) };
}

/** A worker that takes every message and never answers: the frame step touches only the pool's aux policy. */
const idleWorker = (): WorkerLike => ({ postMessage() {}, onmessage: null, terminate() {} });

/** The frame step's warm-up once the map is shown in split mode (the arrow's path, the tool's `setPlayer`, is new). */
const SHOWN_WARM_UP = N;

interface AtRest {
  readonly fly: FlyState;
  readonly coordinator: Coordinator;
  /** The frame step's counts object (written every tick). */
  readonly counts: CoordinatorCounts;
  /** One frame step, at the next 144 Hz timestamp. */
  tick(): void;
  readonly state: { readonly t: number; readonly eyeSky: number; readonly nightVision: number; readonly seconds: number; readonly eyeFluid: number };
  /** Ticks run, rendered frames, lightmap rebuilds. */
  stats(): { ticks: number; rendered: number; lightmapBuilds: number };
  readonly t0: number;
  readonly sections: ReturnType<typeof createSectionRenderer>;
  /** The page's map overlay (SP4c spec §1.3), hidden until `showSplit`. */
  readonly overlay: MapOverlay;
  /** Opens the overlay in split mode, lets it mount the (fake) tool, takes the pointer lock and warms the frame up again. */
  showSplit(): Promise<void>;
  /** The `from` of each Apply or adopt the apply control made (`onApplied`). */
  readonly applied: ReadonlyArray<string | null>;
  /** The aux policy's inputs at rest: the pool's epoch, the control's generation, the pool's size. */
  policy(): { poolEpoch: number; generation: number; size: number };
  /**
   * SP4c's per-tick hooks alone, without the rest of the frame step, one call each: the owner check, the apply control's
   * tick, the aux policy over the frame step's counts and the overlay's tick.
   */
  readonly hooks: Readonly<Record<'ownerCheck' | 'applyTick' | 'auxPolicy' | 'overlayTick', () => void>>;
  /** The `hooks.ownerCheck` calls that found the world owning the controls. */
  owned(): number;
  /**
   * Switches SP5a's frame additions on (off until then, so the SP4c tests measure SP4c's frame), in `mode` (walking:
   * F's switch from the eye, and the look 30.5° down so the DDA reaches the floor), and warms the frame up again.
   */
  sp5a(mode: FlyState['mode']): void;
  readonly walk: WalkState;
  /** The page's aim (its last hit and outline box) and the outline it sets. */
  readonly aim: Aim;
  readonly selection: Selection;
  readonly hotbar: ReturnType<typeof createHotbar>;
  /** Edits the click queue posted (none at rest). */
  posts(): number;
  /** The selection tool (off until SP5c's test), its volume box, and its writes of the box, the label and the ghost. */
  readonly tool: SelectTool;
  readonly volumeBox: ReturnType<typeof createVolumeBox>;
  toolWrites(): { boxes: number; labels: number; ghost: number };
  /** The tool's actions as the aim's `selection`, its clipboard (memory only) and its real ghost (rulings P22). */
  readonly select: SelectActions;
  readonly clipboard: ClipboardStore;
  readonly ghost: Ghost;
  /** The target reader's timers: those set and not cleared, and running them; the target `copy`s posted. */
  pendingTimers(): number;
  runTimers(): void;
  copies(): number;
  /** Whether the sim's `copy` answers (all air) or never does (the default). */
  answerCopies(on: boolean): void;
  /** The map's session (the apply control's). */
  readonly session: WorldSession;
  /** Routes the apply control's `beforeApply` through `gate` (a saved world's modification mode), or back to always true (null). */
  setBeforeApply(gate: ((from: WorldStage | null) => boolean) | null): void;
  /** The page's X-ray (SP6a spec §5.3) over the renderer's control on the batch materials, off until its tests. */
  readonly xray: PageXray;
  /** The night-vision setting the frame step eases toward (SP6a spec §6.2), off until its test. */
  setNightVision(on: boolean): void;
  /** The water tier on the batch materials (`MaterialSystem.setWaterTier`, SP7a spec §7, D28): Fancy (1) by default. */
  setWaterTier(tier: 0 | 1): void;
  /** The water material's `waterTier` and `timeSeconds` uniforms, and the shared `eyeFluid` (SP7a spec §8). */
  waterState(): { tier: number; seconds: number; eyeFluid: number };
  /** The X-ray's uniforms (SP6b's colour mode included), the sky dome's visibility, the clear colour and the strip's element. */
  xrayState(): { on: number; yMin: number; yMax: number; mode: number; sky: boolean; clear: number; strip: ReturnType<ReturnType<typeof installDom>['el']> };
  /**
   * The frame's render step as a test wants it (null: none, as `renderer.render` is outside Node): called by `frame` after
   * the cave culler's step (SP6b's culling test lists its batches there, as three's `renderObject` does).
   */
  setRender(fn: (() => void) | null): void;
  /** The reveal manager `frame` steps (`WorldRenderer.setReveal`, SP7b spec §4.5): none until its test sets one. */
  setReveal(m: RevealManager | null): void;
  /** The store the frame reads: one column, meadow in its western half and desert in its eastern one. */
  readonly store: VoxelStore;
  /** The world's sound as the page wires it (SP8c1 spec §4.4): none until its test sets one. */
  setSound(s: WorldSound | null): void;
}

/**
 * The page's frame at rest, built and warmed up once for the file (rulings R7): a real coordinator filled at RD 12, the
 * real `createFrameStep` over it with `pump` on a real RegionBatch with nothing staged, a real batch `MaterialSystem`
 * (`setFrameUniforms`, the time at ×60), the floating origin and the camera, a real store with the camera's column
 * Published (the eye light is a real `lightAt` read) over a stone floor at y 99, the FPS limiter at 144 on 144 Hz
 * ticks, the slow-frame notice, frame stats, the fog easing, the throttle and the upload budget; SP5a's additions
 * (`sp5a`) once a test switches them on. `frame` is `WorldRenderer.frame` minus `renderer.render` (no GL context in
 * Node): the cave culler's step (SP6b, on a stepped clock), the translucent sort and the frame uniforms. Warmed up with `FRAME_WARM_UP` ticks, which also warms the
 * coordinator's `update` and `counts`.
 */
async function buildAtRest(): Promise<AtRest> {
  const fly = restingFly();
  const coordinator = await filledCoordinator({ x: fly.x, z: fly.z, yawDeg: fly.yaw });
  const counts = createCoordinatorCounts();

  const albedo = createFlatColorArray();
  const materials = createMaterialSystem({ variant: 'batch', ao: true, smoothLight: true }, albedo);
  const sections = createSectionRenderer('batch', materials);
  const origin = firstOrigin({ x: fly.x, z: fly.z });
  sections.setOrigin(origin.x, origin.y, origin.z);
  const camera = new PerspectiveCamera(70, 16 / 9, 0.1, 336);
  // The X-ray's control (SP6a spec §5.3) over the material system, a sky dome and a clear colour, as the renderer's:
  // the frame syncs its radius after the frame uniforms (`renderer.ts`); off until the X-ray test turns it on.
  const sky = { visible: true };
  const clearColor = new Color(0x87ceeb);
  let clearAlpha = 1;
  const clear = {
    getClearColor: (t: Color): Color => t.copy(clearColor),
    getClearAlpha: (): number => clearAlpha,
    setClearColor: (c: Color, a: number): void => {
      clearColor.copy(c);
      clearAlpha = a;
    },
  };
  const xrayControl = createXrayControl(materials, sky, clear as never, sections);
  // The load's RD reaches the cave culler (SP6b spec §8.2), as `createWorldRenderer` applies it.
  applyRenderDistance(camera, 12, sections.culler);
  // The cave culler's clock (SP6b spec §8.2): Node's `performance.now()` allocates on each call (the upload budget's note
  // below), so the boxed timestamps of this and the next ticks, one per call within a tick (`cullPolls`, reset by
  // `tick`): the frame's time, the slice's start, then a poll 6.9 ms on, past the 0.5 ms slice, so a walk runs 256 pops a
  // frame, sliced over frames.
  let cullPolls = 0;
  const cull = createCullStep(sections.culler, origin, camera, () => times[ticks + cullPolls++]!);
  let render: (() => void) | null = null;
  let reveal: RevealManager | null = null;
  const world: FrameStepDeps['world'] = {
    origin,
    camera,
    sections,
    frame(state) {
      // `WorldRenderer.frame`: the cave culler's step, then the reveal manager's (SP7b spec §4.5), before the draw (SP6b
      // spec §8.2).
      cull();
      stepReveal(reveal, state.stepS, origin, camera);
      sections.sortTranslucent(camera.position.x, camera.position.y, camera.position.z);
      materials.setFrameUniforms(state);
      materials.setOrigin(origin.x, origin.y, origin.z);
      xrayControl.syncRadius();
      if (render !== null) render();
    },
  };

  // A real store with the camera's column Published, so the eye's light is a real read (spec §2.4), with a stone floor
  // at y 99 (section 10's layer 3), its top half a block below the eye: what SP5a's walk stands on and its DDA aims at.
  // One water source at (8, 103, 8) (layer 7), above the eye, the walking body and every aim: the eye crosses its surface
  // (103 + 8/9) only in SP7a's crossing test (spec §8).
  const store = createStore({ shared: false, maxBlockBytes: 1 << 20, maxByteBytes: 1 << 20 });
  const w = store.claimColumn(0, 0, 0);
  // Its ground and its two biomes are for the sound alone (SP8c1 spec §6).
  w.aux().worldSurfaceWG.fill(100);
  w.aux().motionBlocking.fill(100);
  for (let i = 0; i < 256; i++) w.aux().surfaceBiome[i] = SURFACE_BIOMES.indexOf((i & 15) < 8 ? 'plains' : 'desert');
  const fluid10 = new Uint8Array(4096);
  fluid10[7 * 256 + 8 * 16 + 8] = WATER_SOURCE;
  w.setFinal(10, new Uint16Array(4096).fill(STONE, 3 * 256, 4 * 256), new Uint8Array(4096).fill(0xc0), fluid10);
  w.commit(3);

  const speed60 = TIME_SPEEDS.indexOf(60);
  expect(speed60).toBeGreaterThanOrEqual(0);
  const fog = createFogEase(12);
  const frames = createFrameStats();
  const state = { t: OPENING_T, brightness: 0.5, eyeSky: 15, rd: 12, fogBand: MEDIUM.fogBand, nightVision: 0, seconds: 0, eyeFluid: 0, stepS: 0 };
  let nightVision = false;
  const none: ReadonlySet<Action> = new Set();
  // A 144 Hz display under a cap of 144: the limiter's median runs on every tick and every tick renders. Enough
  // timestamps for the warm-ups and each frame-step test's attempts.
  // SP5a's two tests warm up again and measure on their own (`sp5a`); so do SP5c's tool tests (the box, the ghost).
  // SP6a's X-ray test and its night-vision test warm up and measure on their own too.
  // SP6b's culling test warms up and measures on its own too (and a few polls past the last tick: `cullPolls`).
  // SP7b's revealing-manager test warms up three times (SP5a's mode switch there and back, the manager) and measures.
  const times = boxedTimes(1000 / 144, FRAME_WARM_UP + SHOWN_WARM_UP + 10 * FRAME_WARM_UP + 5 * ATTEMPTS * ATTEMPTS * N + 1000);
  let ticks = 0;
  // The budget's clock is the tick's timestamp: Node's `performance.now()` allocates on each call (88 B measured),
  // the browser's does not concern this code.
  let clockNow = times[0]!;
  arrow.now = () => clockNow;
  let rendered = 0;
  let lightmapBuilds = 0;
  const lightmap = materials.lightmap.texture;
  let lastVersion = lightmap.version;
  const limiter = createFpsLimiter(144);

  // SP4c's frame additions (spec §4.10), as the world page wires them. A real pool for the aux policy, configured once
  // (generation 0, the coordinator's; its idle workers never answer, and the frame step touches only `setAuxPolicy`).
  const pool = createWorkerPool(4, idleWorker);
  const session = openMapSession(DEFAULT_MAP_STATE, () => [1, 2]);
  void pool.configure(session.state.seedText, session.state.params);
  // The real apply control over a fake driver that reports one configure of the applied draft: the first tick adopts it
  // (nothing rebuilds), so every measured tick runs at rest with nothing configured since the last Apply.
  const ready = readyOf(session.state);
  let report: ((c: Configured) => void) | null = null;
  const driver = {
    onConfigured(fn: (c: Configured) => void) {
      report = fn;
      return () => { report = null; };
    },
    status: { queued: false } as DriverStatus,
    change() {},
    setPreviewWanted() {},
  };
  const epochs = createEpochs();
  epochs.of(ready.genKey);
  const applied: Array<string | null> = [];
  let gate: ((from: WorldStage | null) => boolean) | null = null;
  const applyControl = createApplyControl({
    coordinator,
    driver,
    session,
    pool,
    clock: { now: () => clockNow },
    epochs,
    initial: appliedDraftOf(draftOf(session.state).seedKey, ready),
    initialGeneration: pool.epoch,
    beforeApply: (from) => (gate === null ? true : gate(from)),
    onApplied: ({ from }) => { applied.push(from); },
  });
  report!({ poolEpoch: pool.epoch, sessionEpoch: session.state.epoch, seedKey: draftOf(session.state).seedKey, ready, gesture: false, urgent: true });

  // The map overlay on the DOM shim over the fake tool's chunk; a 1,920 px window offers split mode (SP4c spec §2.2).
  const dom = installDom();
  const app = dom.document.createElement('div');
  const worldHost = dom.document.createElement('div');
  const canvas = dom.document.createElement('canvas');
  worldHost.append(canvas);
  app.append(worldHost);
  dom.body.append(app);
  const overlay = createMapOverlay({
    app: app as unknown as HTMLElement,
    worldHost: worldHost as unknown as HTMLElement,
    canvas: canvas as unknown as HTMLCanvasElement,
    session,
    pool,
    driver: driver as unknown as PreviewDriver,
    relay: createReplayingCanvas(),
    storage: null,
    settings: { mapMode: 'split', watchLive: true },
    save() {},
    world: { resize() {}, frame: (s) => world.frame(s) },
    frameState: () => state,
    limiter,
    userCap: () => 144,
    fly,
    input: { clear() {} },
    doc: dom.document as unknown as Document,
    // No preload timer runs: the first open imports the chunk.
    win: { innerWidth: 1920, setTimeout: () => 0, clearTimeout() {}, addEventListener() {}, removeEventListener() {} } as unknown as Window,
    now: () => clockNow,
    onTeleport: () => Promise.resolve(false),
    viewChanged() {},
    notices: { route() {}, show() {}, hide() {} },
    // No modification switch (SP5b spec §3.6), but a saved world's three places on the map (§3.7; ruling P18).
    modify: null,
    places: {
      places: createPlaces([
        { id: 'a', name: 'A', colour: 0, x: 8.5, y: 101, z: 30, yaw: 0, pitch: 0 },
        { id: 'b', name: 'B', colour: 4, x: -20, y: 90, z: 8.5, yaw: 90, pitch: 0 },
        { id: 'c', name: 'C', colour: 7, x: 40, y: 80, z: -12, yaw: 180, pitch: 0 },
      ], () => 'n'),
      colours: PLACE_COLOURS,
      toPlace() {},
      addAt: () => Promise.resolve(false),
    },
    // No Caves tab: its state is pushed on a change of the X-ray only, never per frame (SP6a spec §7.3).
    caves: null,
  });

  // SP4c's per-tick hooks, as the page's: the owner check (§2.3), the apply control before the update (§4.3), the aux
  // policy from the counts (§6.2), and on rendered frames the overlay's tick, which moves the arrow while shown (§1.5).
  const paused = (): boolean => overlay.owner === 'map';
  // The page's `beforeUpdate` (SP7c spec §5.2; Task 28's review m1): the sim disc at the camera column and the sim
  // distance in effect (the default 6 at RD 12), its views never answered, then the apply control. At rest the camera
  // column and the distance do not change, so `update` returns at once.
  const simDisc = createSimDisc({ sim: { view: () => new Promise<void>(() => {}) }, coordinator });
  const beforeUpdate = (): void => {
    simDisc.update(Math.floor(fly.x) >> 4, Math.floor(fly.z) >> 4, revealSimDistance(undefined, 6, 12));
    applyControl.tick();
  };
  const afterCounts = (c: CoordinatorCounts): void => updateAuxPolicy(pool, applyControl.generation, coversWorld(overlay), c, coordinator.regenerating);
  let owned = 0;

  // SP5a's frame additions (SP5a spec §3.5, §4.1, §4.3), as the world page wires them: the page's aim with the click
  // queue and the hold repeat (on, never pending; nothing is pressed at rest), the outline through the real `Selection`
  // (three's LineSegments needs no GL context), the pointer locked with the HUD, its clock in seconds from the tick's
  // timestamp; and on rendered frames the build HUD's refresh over the hotbar. Off until `sp5a`.
  const walk = createWalkState();
  const selection = createSelection();
  const hotbar = createHotbar(null);
  let posts = 0;
  // SP5c's selection tool as the page wires it (spec §1.2, §1.3): the actions over no-op stores and the real volume box,
  // the tool's clicks in the queue, and the actions as the aim's `selection`; off until SP5c's test.
  const tool = createSelectTool();
  const volumeBox = createVolumeBox();
  const toolWrites = { boxes: 0, labels: 0, ghost: 0 };
  // The ghost (rulings P22): a real `createGhost` over the batch material system (no WebGL), stepped on the tick's
  // clock; the ghost's box setters count only. The target reader's timers are the test's to run.
  const ghostMesh = createGhost(materials);
  const ghostClock = (): number => clockNow;
  const ghostHost: GhostHost = {
    setGhostBox: () => { toolWrites.ghost++; },
    hideGhostBox: () => { toolWrites.ghost++; },
    setGhost: (w, h, d, values) => {
      toolWrites.ghost++;
      ghostMesh.setClipboard(w, h, d, values);
    },
    ghostStep: () => ghostMesh.step(ghostClock),
    placeGhost: (x0, y0, z0, q) => {
      toolWrites.ghost++;
      ghostMesh.place(x0, y0, z0, q);
    },
    hideGhost: () => {
      toolWrites.ghost++;
      ghostMesh.hide();
    },
    ghostBuild: () => ghostMesh.build,
    setReplaced: () => { toolWrites.ghost++; },
    hideReplaced: () => { toolWrites.ghost++; },
  };
  const timerFns = new Map<number, () => void>();
  let timerId = 0;
  let copies = 0;
  let answer = false;
  const clipboard = createClipboardStore({ kv: () => Promise.resolve(null), notices: { show() {} } });
  const selectActions = createSelectActions({
    tool,
    sim: {
      copy: (b) => {
        copies++;
        return answer
          ? Promise.resolve({ type: 'copied', id: copies, values: new Uint32Array(b.w * b.h * b.d), generated: null, why: null })
          : new Promise<never>(() => {});
      },
    },
    editState: () => 0,
    clipboard,
    timers: {
      set: (f) => {
        timerFns.set(++timerId, f);
        return timerId;
      },
      clear: (id) => { timerFns.delete(id); },
    },
    actionPost: () => new Promise<never>(() => {}),
    notices: { show() {} },
    keyName: pageKeyName,
    view: {
      setSelectionBox: (x0, y0, z0, x1, y1, z1, c) => {
        toolWrites.boxes++;
        volumeBox.set(x0, y0, z0, x1, y1, z1, c);
      },
      hideSelectionBox: () => {
        toolWrites.boxes++;
        volumeBox.hide();
      },
      setSelectLabel: () => { toolWrites.labels++; },
    },
    ghost: ghostHost,
    origin,
    body: () => ({ minX: 0, minY: 0, minZ: 0, maxX: 0, maxY: 0, maxZ: 0 }),
    stopRepeat() {},
  });
  const clicks = createClickQueue({ post: () => { posts++; }, hotbar, fly, walk, editable: () => true, tool: toolClicks(tool, selectActions) });
  const holdRepeat = createHoldRepeat({ enabled: () => true, pending: () => false, queue: (b) => clicks.push(b) });
  const outlined: Pick<WorldRenderer, 'origin' | 'setOutline' | 'hideOutline'> = {
    origin,
    setOutline: (x0, y0, z0, x1, y1, z1) => selection.set(x0, y0, z0, x1, y1, z1),
    hideOutline: () => selection.hide(),
  };
  const pageAim = createAim({
    fly, world: outlined, locked: () => true, hud: true, clicks, repeat: { hold: holdRepeat, now: () => clockNow / 1000 },
    reach: () => aimReach(tool, fly), selection: selectActions,
  });
  const buildHud = mountBuildHud(app as unknown as HTMLElement, { hotbar, hud: true, locked: () => true });
  let sp5aOn = false;
  // SP6a's X-ray as the page wires it (spec §5.3, §7.2): its keys through the page's X-ray over the control and the
  // strip beside the build HUD; nothing of it runs per frame but the control's radius sync above.
  const xrayStrip = createXrayStrip(app as unknown as HTMLElement);
  const pageXray = createPageXray({
    // The renderer forwards the colour mode to the control (`WorldRenderer.setXrayColorMode`, SP6b spec §7.3).
    renderer: { ...xrayControl, setXrayColorMode: (m) => xrayControl.setColorMode(m) },
    strip: xrayStrip, notices: { show() {} }, cameraY: () => fly.y, keyName: pageKeyName,
  });

  // The world's sound (SP8c1 spec §4.4), as the page wires it: `aim` tells it of a pause, `listen` is the step's own, and
  // the frame comes after the render.
  let sound: WorldSound | null = null;
  const heardFrame: SoundFrame = { dtMs: 0, t: 0, eyeFluid: 0, paused: false, walk, walking: false, moving: false, x: 0, y: 0, z: 0 };
  const soundFrame = (dtMs: number): void => {
    if (sound === null) return;
    heardFrame.dtMs = dtMs;
    heardFrame.t = state.t;
    heardFrame.eyeFluid = state.eyeFluid;
    heardFrame.walking = fly.mode === 'walk';
    heardFrame.moving = movementHeld(none);
    heardFrame.x = fly.x;
    heardFrame.y = fly.y;
    heardFrame.z = fly.z;
    sound.frame(heardFrame);
  };

  const step = createFrameStep({
    fly,
    // Flying, the walk state is only held (rulings R22); SP5a's walk test steps it.
    walk,
    held: () => none,
    paused,
    stopped: () => false,
    clock: createFrameClock(limiter, createFrameNotice(() => {}, 12), 0),
    coordinator,
    counts,
    throttle: createThrottle({ max: 3 }),
    budget: createUploadBudget(MEDIUM.uploadBudgetMs, MEDIUM.uploadSections, () => clockNow),
    sections,
    world,
    store,
    // The masked readers consult the manager `frame` steps (SP7b spec §7, D8): the store's bytes while none is set.
    reveal: { fluidAt: (x, y, z, byte) => (reveal === null ? byte : reveal.fluidAt(x, y, z, byte)) },
    // The page's aim once SP5a's tests switch it on; SP4c's frame at rest has none.
    aim: (read, paused) => {
      heardFrame.paused = paused;
      if (sp5aOn) pageAim.aim(read, paused);
    },
    listen: (read) => { if (sound !== null) sound.listen(read, fly); },
    state,
    timeSpeed: () => TIME_SPEEDS[speed60]!,
    fogStep: (dtMs) => fog.step(dtMs, 12),
    nightVision: () => nightVision,
    beforeUpdate,
    afterCounts,
    onRendered: (dtMs) => {
      frames.push(dtMs);
      soundFrame(dtMs);
      overlay.tick(counts);
      if (sp5aOn) buildHud.refresh();
      rendered++;
      if (lightmap.version !== lastVersion) {
        lastVersion = lightmap.version;
        lightmapBuilds++;
      }
    },
  });
  const t0 = state.t;
  const tick = (): void => {
    clockNow = times[ticks++]!;
    cullPolls = 0;
    step.tick(clockNow);
  };
  for (let i = 0; i < FRAME_WARM_UP; i++) tick();
  return {
    fly, coordinator, counts, tick, state, t0, sections, overlay, applied,
    xray: pageXray,
    setRender(fn) { render = fn; },
    setReveal(m) { reveal = m; },
    store,
    setSound(s) { sound = s; },
    setNightVision(on) { nightVision = on; },
    setWaterTier(tier) { materials.setWaterTier(tier); },
    waterState: () => ({
      tier: materials.water.uniforms['waterTier']!.value as number,
      seconds: materials.water.uniforms['timeSeconds']!.value as number,
      eyeFluid: materials.water.uniforms['eyeFluid']!.value as number,
    }),
    xrayState: () => ({
      on: materials.xray.uniforms['xrayOn']!.value as number,
      yMin: materials.xray.uniforms['xrayYMin']!.value as number,
      yMax: materials.xray.uniforms['xrayYMax']!.value as number,
      mode: materials.xray.uniforms['xrayColorMode']!.value as number,
      sky: sky.visible,
      clear: clearColor.getHex(),
      strip: app.querySelector('#world-xray-strip')!,
    }),
    stats: () => ({ ticks, rendered, lightmapBuilds }),
    policy: () => ({ poolEpoch: pool.epoch, generation: applyControl.generation, size: pool.size }),
    hooks: {
      ownerCheck: () => { if (!paused()) owned++; },
      applyTick: beforeUpdate,
      auxPolicy: () => afterCounts(counts),
      overlayTick: () => overlay.tick(counts),
    },
    owned: () => owned,
    walk,
    aim: pageAim,
    selection,
    hotbar,
    posts: () => posts,
    tool,
    volumeBox,
    toolWrites: () => ({ ...toolWrites }),
    select: selectActions,
    clipboard,
    ghost: ghostMesh,
    pendingTimers: () => timerFns.size,
    runTimers() {
      const due = [...timerFns.values()];
      timerFns.clear();
      for (const f of due) f();
    },
    copies: () => copies,
    answerCopies(on) { answer = on; },
    session,
    setBeforeApply(g) { gate = g; },
    sp5a(mode) {
      sp5aOn = true;
      if (fly.mode !== mode) toggleMode(fly, walk);
      if (mode === 'walk') fly.pitch = -30.5;
      for (let i = 0; i < FRAME_WARM_UP; i++) tick();
    },
    async showSplit() {
      // The (mocked) chunk is loaded first, as the overlay's preload does 2 s after the reveal; the open's own import then
      // resolves from the module cache and mounts the tool within a few macrotasks.
      await import('../../src/ui/map/mapTool');
      overlay.open();
      const until = Date.now() + 10_000;
      while (overlay.tool === null && Date.now() < until) await new Promise<void>((resolve) => { setTimeout(resolve, 1); });
      // The user clicks the 3D half: the canvas takes the pointer lock and the world owns the controls (§2.3).
      dom.document.setPointerLock(canvas);
      for (let i = 0; i < SHOWN_WARM_UP; i++) tick();
    },
  };
}

afterAll(() => { vi.unstubAllGlobals(); });

let atRestOnce: Promise<AtRest> | undefined;
/** The shared fixture, built on first use (either test may run alone). */
const atRest = (): Promise<AtRest> => (atRestOnce ??= buildAtRest());

/**
 * SP4c's parts were at rest: the apply control made its one adopt (the same world, nothing rebuilt) and nothing since;
 * the world is not held, the map does not cover it and no T is pending, so every tick's `setAuxPolicy` was the pool's
 * default `('world', size)`, unchanged (SP4c spec §6.2); nothing is stale.
 */
function expectSp4cAtRest(f: AtRest): void {
  expect(f.applied).toEqual([null]);
  const p = f.policy();
  expect([p.poolEpoch, p.generation]).toEqual([0, 0]);
  expect(coversWorld(f.overlay)).toBe(false);
  expect(f.counts.T.done).toBe(f.counts.T.needed);
  expect(f.counts.stale).toBe(0);
}

/**
 * SP5a's frame at rest (`AtRest.sp5a` on): the frame step measured under the boxing budget, with `still` checked before
 * and after; every tick rendered, the DDA on the floor (a stone voxel at y 99) at the same target every frame, the
 * outline shown at a fixed box, no edit posted, the hotbar unchanged and the eye light the Published column's.
 */
function expectSp5aAtRest(f: AtRest, still: () => void): void {
  still();
  expect([f.aim.hit.hit, f.aim.hit.y, f.aim.hit.state]).toEqual([true, 99, STONE]);
  const target = [f.aim.hit.x, f.aim.hit.z];
  const box = [...f.aim.box];
  const before = f.stats();
  const g = allocationOver(f.tick, 0, FRAME_STEP_ALLOC_MAX);
  expectAtRest(g, FRAME_STEP_ALLOC_MAX);
  still();
  const after = f.stats();
  expect(after.rendered - before.rendered).toBe(g.calls);
  expect([f.aim.hit.hit, f.aim.hit.x, f.aim.hit.y, f.aim.hit.z]).toEqual([true, target[0], 99, target[1]]);
  expect([...f.aim.box]).toEqual(box);
  expect(f.selection.object.visible).toBe(true);
  expect(f.posts()).toBe(0);
  expect(f.hotbar.active).toBe(0);
  expect(f.state.eyeSky).toBe(0xc);
  expect(f.counts.T.done).toBe(f.counts.T.needed);
}

/** The world's sound over `store`, on the DOM shim and the false audio; its worker answers at once. Its ambience makes no pause, in which no bed would sound. */
function soundOver(store: VoxelStore): { sound: WorldSound; audio: ReturnType<typeof createFalseAudio>; notices: readonly string[]; stop(): void } {
  const before = globalThis.document as Document | undefined;
  installDom();
  vi.stubGlobal('window', new EventTarget());
  const audio = createFalseAudio();
  const worker: SoundWorkerLike = {
    onmessage: null, onerror: null, onmessageerror: null, terminate() {},
    postMessage(m: unknown) {
      const { id, key } = m as MakeSoundMsg;
      const channels = Array.from({ length: key.startsWith('echo.') ? 2 : 1 }, () => new Float32Array(480));
      this.onmessage?.({ data: { type: 'soundMade', id, rate: 48000, channels, print: 'x', ms: 1 } } as MessageEvent);
    },
  };
  const notices: string[] = [];
  const sound = createWorldSound({
    store, biomes: SURFACE_BIOMES, generated: () => 0, settings: { ...SETTINGS_DEFAULTS, ambienceTurns: 'always' },
    host: document.body, notice: (t) => notices.push(t), spawn: () => worker, context: () => audio.context, rand: createRand(1),
  });
  return {
    sound, audio, notices,
    stop() {
      sound.stop();
      vi.stubGlobal('window', undefined);
      if (before !== undefined) vi.stubGlobal('document', before);
    },
  };
}

/**
 * The clock stands still from here on: a bed's next piece, every 5 to 9 s, is made of the browser's objects. Its time is
 * boxed before, as `boxedTimes`' are: the harness would box it on each read.
 */
function stopClock(audio: ReturnType<typeof createFalseAudio>): void {
  const now: unknown[] = [{}, audio.context.currentTime];
  Object.defineProperty(audio.context, 'currentTime', { get: () => now[1] });
}

describe('zero allocation at rest (SP4b spec §3.10, D25)', () => {
  test('the GC profiler reports a scavenge (the measurement can see one)', () => {
    gc();
    const profiler = new v8.GCProfiler();
    profiler.start();
    let keep: unknown = null;
    // 64 MB of short-lived arrays: more than any young generation, so at least one scavenge runs.
    for (let i = 0; i < 1 << 20; i++) keep = new Array(8).fill(i);
    const stats = profiler.stop()?.statistics ?? [];
    expect(keep).toHaveLength(8);
    expect(stats.length).toBeGreaterThan(0);
    // And the measurement counts what a loop allocates: one 3-element array per call is far over the bound, on
    // every attempt.
    let sink: unknown = null;
    let i = 0;
    const g = allocationOver(() => { sink = [i, i, i++]; }, N, ZERO_ALLOC_MAX);
    expect(sink).toHaveLength(3);
    expect(g.gcs).toHaveLength(ATTEMPTS);
    expect(g.readings.every((b) => b > ZERO_ALLOC_MAX), `${g.readings.join(', ')}`).toBe(true);
  }, TIMEOUT_MS);

  test(`${N} coordinator.update calls at rest after a fill (fake jobs, no movement, no arriving results) grow the heap by less than 256 KB`, async () => {
    const { fly, coordinator: c } = await atRest();
    const cam = { x: fly.x, z: fly.z, yawDeg: fly.yaw };
    const counts = createCoordinatorCounts();
    // `update` and `counts` are warm from the fixture's frame steps; this warms the test's own call.
    const g = allocationOver(() => {
      c.update(cam);
      c.counts(counts);
    }, N / 10, ZERO_ALLOC_MAX);
    expect(counts.T.inFlight + counts.D.inFlight + counts.L.inFlight + counts.MESH.inFlight).toBe(0);
    expect(counts.T.done).toBe(counts.T.needed);
    expectAtRest(g);
  }, TIMEOUT_MS);

  test(`${N} coordinator.update calls at rest with an empty edit ring, after two edit remeshes (SP5a spec §2.6, D22), grow the heap by less than 256 KB`, async () => {
    // A coordinator of its own (the shared one stays at rest for the frame step), filled as `filledCoordinator` does.
    const fly = restingFly();
    const cam = { x: fly.x, z: fly.z, yawDeg: fly.yaw };
    const w = fakeWorld();
    const edited: string[] = [];
    const c = createCoordinator({
      jobs: w.jobs, store: w.store, sink: w.sink, throttle: createThrottle({ max: 3 }), rd: 12, rdMax: 16,
      retainAllProtos: true, strict: false, generation: 0, epoch: 1, onEvent: (e) => { throw new Error(`unexpected event ${e.kind}`); },
      onEditStaged: (cx, cz) => { edited.push(`${cx},${cz}`); },
    });
    for (let i = 0; i < 100 && !c.firstFill(); i++) {
      c.update(cam);
      await flush();
    }
    const counts = createCoordinatorCounts();
    const staged = w.staged();
    expect(staged).toBe(c.counts(counts).MESH.needed);
    // Two edits' remeshes, issued at once and settled: the ring drains empty.
    c.markEdited(Float64Array.of(colKey(0, 0), colKey(1, 0)));
    await flush();
    expect(w.staged()).toBe(staged + 2);
    expect(edited).toEqual(['0,0', '1,0']);
    const g = allocationOver(() => {
      c.update(cam);
      c.counts(counts);
    }, N / 10, ZERO_ALLOC_MAX);
    expect(counts.T.inFlight + counts.D.inFlight + counts.L.inFlight + counts.MESH.inFlight).toBe(0);
    expect([counts.dropped, counts.editDropped]).toEqual([0, 0]);
    expect(w.staged()).toBe(staged + 2);
    expectAtRest(g);
  }, TIMEOUT_MS);

  test(`${APPLY_N} × (coordinator.apply alternating epochs 2 and 3 under a held generation, then one update) after a fill grow the heap by less than 256 KB (SP4c spec §4.10)`, async () => {
    // A coordinator of its own (the shared one stays at rest for the frame step). The fake pool's generation is 0 and
    // each Apply is under generation 1, so the world holds: no job is issued and no promise made, while every Apply
    // resolves the pending payloads, marks the stale columns and rebuilds the heaps, and every update frees 16 of them
    // (their old meshes kept) and hides the stale meshes outside the MESH set.
    const fly = restingFly();
    const cam = { x: fly.x, z: fly.z, yawDeg: fly.yaw };
    const c = await filledCoordinator(cam);
    const counts = createCoordinatorCounts();
    const g = allocationOver(applyLoop(c, cam), APPLY_N, ZERO_ALLOC_MAX, APPLY_N);
    c.counts(counts);
    expect(counts.T.inFlight + counts.D.inFlight + counts.L.inFlight + counts.MESH.inFlight).toBe(0);
    expect(counts.epoch === 2 || counts.epoch === 3).toBe(true);
    expect(counts.stale).toBeGreaterThan(0);
    expectAtRest(g);
  }, TIMEOUT_MS);

  test(`${N} frame steps at rest with SP4c's additions, the map hidden (a real coordinator at rest, pump with nothing staged on a real RegionBatch, setFrameUniforms with the time at ×60, the FPS limiter and frame timing; the apply control's tick, setAuxPolicy on a real pool with unchanged values, the owner check, the overlay's tick) grow the heap by less than the boxing budget of 256 B per tick (SP4c spec §4.10)`, async () => {
    const f = await atRest();
    expect(f.overlay.shown).toBe(false);
    const g = allocationOver(f.tick, 0, FRAME_STEP_ALLOC_MAX);
    expectAtRest(g, FRAME_STEP_ALLOC_MAX);
    expectSp4cAtRest(f);
    expect([f.overlay.shown, f.overlay.owner, arrow.mounts, arrow.setPlayer]).toEqual([false, 'world', 0, 0]);
    // The frame really ran at rest: every tick rendered, the time ran (×60: a day per 20 s, so the lightmap rebuilt),
    // the eye read the Published column's sky light, nothing was staged or uploaded and nothing moved.
    const { ticks, rendered, lightmapBuilds } = f.stats();
    expect(ticks).toBeGreaterThanOrEqual(FRAME_WARM_UP + g.calls);
    expect(rendered).toBe(ticks);
    expect(f.state.t).not.toBe(f.t0);
    expect(lightmapBuilds).toBeGreaterThan(10);
    expect(f.state.eyeSky).toBe(0xc);
    expect(f.sections.counts(createSectionRendererCounts()).columnsStaged).toBe(0);
    expect([f.fly.x, f.fly.y, f.fly.z]).toEqual([8.5, 100.5, 8.5]);
    expect(f.counts.T.done).toBe(f.counts.T.needed);
  }, TIMEOUT_MS);

  test(`${N} frame steps at rest with SP4c's additions, the map shown in split mode (the arrow updated every rendered frame at a fixed camera, through the tool's setPlayer and the real arrowRedrawWanted) grow the heap by less than the boxing budget of 256 B per tick (SP4c spec §4.10)`, async () => {
    const f = await atRest();
    await f.showSplit();
    // Split shown with the pointer lock: the world owns, the 3D is visible, the cap is the user's (SP4c spec §2.3, §2.6).
    expect([f.overlay.shown, f.overlay.mode, f.overlay.owner, arrow.mounts]).toEqual([true, 'split', 'world', 1]);
    const before = f.stats();
    const setPlayerBefore = arrow.setPlayer;
    const g = allocationOver(f.tick, 0, FRAME_STEP_ALLOC_MAX);
    expectAtRest(g, FRAME_STEP_ALLOC_MAX);
    expectSp4cAtRest(f);
    const after = f.stats();
    // Every tick rendered and moved the arrow through the tool; the arrow was drawn once, at the opening, and never again
    // at a fixed camera.
    expect(after.rendered - before.rendered).toBe(g.calls);
    expect(arrow.setPlayer - setPlayerBefore).toBe(g.calls);
    expect(arrow.draws).toBe(1);
    expect([f.fly.x, f.fly.y, f.fly.z]).toEqual([8.5, 100.5, 8.5]);
    expect(f.sections.counts(createSectionRendererCounts()).columnsStaged).toBe(0);
    expect(f.counts.T.done).toBe(f.counts.T.needed);
  }, TIMEOUT_MS);

  test(`${N} × each of SP4c's per-tick hooks alone at rest, the map shown in split mode (the owner check, the apply control's tick, setAuxPolicy with unchanged values, the overlay's tick moving the arrow) grow the heap by less than 256 KB`, async () => {
    // The frame step's budget leaves about 90 B per tick over the boxing it measures, so one small object added per tick
    // by these hooks could hide under it; on their own they get the 26 B bound of the frame's other parts, each measured
    // on its own as those parts are. Not one closure calling all four: TurboFan inlines such a closure's callees up to a
    // cumulative bytecode budget (920 on Node 24), and the four hooks' trees do not fit. Which callee stays out of line
    // depends on the feedback and the optimized code the earlier tests left (and, under load, on the concurrent
    // compiler's timing); with the overlay's tick and the apply control's tick inlined first, the fake canvas's call to
    // `arrowRedrawWanted` stayed out of line and boxed the camera's mutable `x` and `z` (2 × 16 B HeapNumbers per call:
    // 345,480 B over N, the same on every attempt, whenever the file ran whole). That boxing is the harness closure's
    // calling convention, which the page does not have (it calls each hook from its own frame-step site, measured under
    // the boxing budget above), not an object the hooks create; one hook per closure fits the budget.
    const f = await atRest();
    if (!f.overlay.shown) await f.showSplit();
    const setPlayerBefore = arrow.setPlayer;
    let calls = 0;
    for (const [name, hook] of Object.entries(f.hooks)) {
      const g = allocationOver(hook, WARM_UP, ZERO_ALLOC_MAX);
      expect(g.bytes, `${name}: a chunk saw a GC on every try (GCs per attempt: ${g.gcs.join(', ')})`).not.toBeNaN();
      expect(g.bytes, `${name}: heap growth ${g.bytes} bytes over ${N} calls (attempts: ${g.readings.join(', ')})`)
        .toBeLessThan(ZERO_ALLOC_MAX);
      if (name === 'ownerCheck') expect(f.owned()).toBe(g.calls);
      if (name === 'overlayTick') calls = g.calls;
    }
    expectSp4cAtRest(f);
    expect([f.overlay.shown, f.overlay.mode, f.overlay.owner]).toEqual([true, 'split', 'world']);
    expect(arrow.setPlayer - setPlayerBefore).toBe(calls);
    expect(arrow.draws).toBe(1);
  }, TIMEOUT_MS);

  test(`${N} frame steps at rest with places on the map shown in split mode grow the heap by less than the boxing budget of 256 B per tick, the arrow and the dots drawn only at the opening (SP5b spec §3.7, D13; ruling P18)`, async () => {
    const f = await atRest();
    if (!f.overlay.shown) await f.showSplit();
    expect([f.overlay.shown, f.overlay.mode, f.overlay.owner, arrow.mounts, arrow.places]).toEqual([true, 'split', 'world', 1, 3]);
    // The dots were drawn once, at the mount; nothing in the frame step schedules them again.
    expect(arrow.dotDraws).toBe(1);
    const draws = arrow.draws;
    const g = allocationOver(f.tick, 0, FRAME_STEP_ALLOC_MAX);
    expectAtRest(g, FRAME_STEP_ALLOC_MAX);
    expectSp4cAtRest(f);
    expect([arrow.dotDraws, arrow.draws]).toEqual([1, draws]);
  }, TIMEOUT_MS);

  test(`${N} frame steps at rest flying on a Published floor with SP5a's additions (the DDA, the outline with a fixed target, the hotbar and the hold-repeat tick) grow the heap by less than the boxing budget of 256 B per tick (SP5a spec §3.5, D25)`, async () => {
    const f = await atRest();
    f.sp5a('fly');
    expectSp5aAtRest(f, () => {
      // The eye where SP4c's tests left it, the DDA on the floor's top 2.7 blocks ahead (pitch −10.5°, reach 10).
      expect([f.fly.mode, f.fly.x, f.fly.y, f.fly.z]).toEqual(['fly', 8.5, 100.5, 8.5]);
    });
  }, TIMEOUT_MS);

  test(`${N} frame steps at rest in walk mode on a Published floor (the walk step, the DDA, the outline with a fixed target, the hotbar and the hold-repeat tick) grow the heap by less than the boxing budget of 256 B per tick (SP5a spec §3.1, §3.5, D25)`, async () => {
    const f = await atRest();
    f.sp5a('walk');
    expectSp5aAtRest(f, () => {
      // F's feet at the eye − 1.62 met the floor and were lifted onto its top (D29); standing there, on the ground.
      // The sweep stops the feet a hair above the top (its 1e-7 clip, `physics.ts` EPS).
      expect([f.fly.mode, f.walk.x, f.walk.z, f.walk.onGround]).toEqual(['walk', 8.5, 8.5, true]);
      expect(f.walk.y).toBeCloseTo(100, 6);
      expect([f.walk.vx, f.walk.vz]).toEqual([0, 0]);
      expect([f.fly.x, f.fly.z]).toEqual([8.5, 8.5]);
      expect(f.fly.y).toBeCloseTo(f.walk.y + EYE, 12);
    });
  }, TIMEOUT_MS);

  test(`${N} frame steps at rest with the selection box shown (both corners set, the aim fixed) grow the heap by less than the boxing budget of 256 B per tick (SP5c spec §1.3, §6.1, §10.5)`, async () => {
    const f = await atRest();
    f.sp5a('walk');
    // Q, then the two corners around the aimed floor: the box written once at the next frame, then never at rest.
    f.tool.toggle();
    const at = { x: f.aim.hit.x, y: f.aim.hit.y, z: f.aim.hit.z };
    f.tool.mark(0, { x: at.x - 3, y: at.y - 2, z: at.z - 4 });
    f.tool.mark(2, { x: at.x + 5, y: at.y, z: at.z + 1 });
    try {
      for (let i = 0; i < FRAME_WARM_UP; i++) f.tick();
      expect(f.volumeBox.object.visible).toBe(true);
      const writes = f.toolWrites();
      expectSp5aAtRest(f, () => {
        expect([f.fly.mode, f.walk.onGround, f.tool.mode]).toEqual(['walk', true, 'select']);
      });
      expect(f.toolWrites()).toEqual(writes);
      expect(f.volumeBox.object.visible).toBe(true);
    } finally {
      f.tool.toggle();
      f.tick();
    }
    expect(f.volumeBox.object.visible).toBe(false);
  }, TIMEOUT_MS);

  test(`${N} frame steps at rest with the ghost shown at a fixed aim and turn (built and placed, its target read) grow the heap by less than the boxing budget of 256 B per tick (SP5c spec §2.5, §6.2, §6.4, §10.5, D25; rulings P22)`, async () => {
    const f = await atRest();
    f.sp5a('walk');
    // A 3 × 2 × 2 clipboard of stone and glass (memory only), Ctrl+V and one turn: the first frame anchors the ghost on
    // the aimed floor, the build finishes in a slice, the settle's target read is answered; then nothing changes.
    const values = new Uint32Array(12);
    for (let i = 0; i < 12; i++) values[i] = (i % 3 === 2 ? GLASS : STONE) << 8;
    await f.clipboard.write({ w: 3, h: 2, d: 2, values });
    f.answerCopies(true);
    try {
      await f.select.paste();
      f.select.turn(1);
      expect([f.tool.mode, f.tool.turns]).toEqual(['place', 1]);
      for (let i = 0; i < FRAME_WARM_UP; i++) f.tick();
      expect(f.pendingTimers()).toBe(1);
      f.runTimers();
      await new Promise<void>((resolve) => { setTimeout(resolve, 0); });
      expect(f.copies()).toBe(1);
      for (let i = 0; i < FRAME_WARM_UP; i++) f.tick();
      expect([f.ghost.build, f.ghost.object.visible]).toEqual(['ready', true]);
      expect(f.select.ghostState()).toMatchObject({ refusal: null, shown: true });
      const writes = f.toolWrites();
      expectSp5aAtRest(f, () => {
        expect([f.fly.mode, f.walk.onGround, f.tool.mode, f.tool.turns]).toEqual(['walk', true, 'place', 1]);
      });
      // Nothing written, anchored or read in the measured window.
      expect(f.toolWrites()).toEqual(writes);
      expect([f.pendingTimers(), f.copies(), f.ghost.object.visible]).toEqual([0, 1, true]);
    } finally {
      f.answerCopies(false);
      f.select.toggle();
      f.tick();
    }
    expect([f.tool.mode, f.ghost.object.visible, f.volumeBox.object.visible]).toEqual(['off', false, false]);
  }, TIMEOUT_MS);

  test(`${N} frame steps at rest in a saved world (autosave armed, its timer not firing) grow the heap by less than the boxing budget of 256 B per tick (SP5b spec §3.2, SP4b D25)`, async () => {
    const f = await atRest();
    // The page's autosave over the frame's pose, clock and hotbar, and an empty block history (SP5b spec §3.2, §3.4 step
    // 6): its 2,000 ms timer armed on a clock that never fires it, the page's events never sent. It has no per-frame
    // hook: the state is built at a post only.
    const intervals: Array<{ ms: number; cleared: boolean }> = [];
    let flushes = 0;
    /** The autosave's reads of the edit count: at its creation, then only at a tick, a trigger or a post. */
    let reads = 0;
    const autosave = createPageAutosave({
      worldId: 'w1',
      fly: f.fly,
      frame: f.state,
      speedIndex: () => 0,
      storedTime: null,
      hotbar: () => ({ v: 1, active: f.hotbar.active, slots: f.hotbar.slots }),
      blockHistory: { snapshot: () => ({ done: [], undone: [] }), version: 0 },
      sim: {
        flush: () => {
          flushes++;
          return new Promise<never>(() => {});
        },
      },
      settled: () => Promise.resolve(),
      editsSince: () => {
        reads++;
        return 0;
      },
      now: () => 0,
      clock: {
        now: () => 0,
        setInterval: (_f, ms) => intervals.push({ ms, cleared: false }) - 1,
        clearInterval: (id) => { intervals[id]!.cleared = true; },
        setTimeout: () => 0,
        clearTimeout() {},
      },
      events: { on: () => () => {}, hidden: () => false },
      onResult() {},
    });
    const opened = reads;
    f.sp5a('walk');
    expectSp5aAtRest(f, () => {
      expect([f.fly.mode, f.walk.onGround]).toEqual(['walk', true]);
    });
    // Armed and never fired: one interval of 2,000 ms, not cleared; nothing posted or checked during the frames.
    expect(intervals).toEqual([{ ms: AUTOSAVE_MS, cleared: false }]);
    expect([flushes, reads]).toEqual([0, opened]);
    autosave.dispose();
    expect(intervals[0]!.cleared).toBe(true);
  }, TIMEOUT_MS);

  test(`${N} frame steps at rest in a saved world with the modification mode on and nothing kept grow the heap by less than the boxing budget of 256 B per tick (SP5b spec §3.6, D26; ruling P18)`, async () => {
    const f = await atRest();
    // The mode over the map's session, its backup over a sim with entries: `beforeApply` would copy at a terrain change,
    // but with nothing configured since the last Apply the apply control never calls it.
    const sw = createModifySwitch();
    let asked = 0;
    let posted = 0;
    const mode = createModifyMode({
      session: f.session,
      tool: () => null,
      checkbox: sw.checkbox,
      backup: {
        sim: {
          hasAnyEntries: () => true,
          backup: () => {
            posted++;
            return new Promise<never>(() => {});
          },
        },
        kept: () => newWorldRecord('w1', 'My world', f.session.state, 1),
        applied: () => f.session.snapshot,
        build: () => { throw new Error('no backup at rest'); },
        newId: () => 'never',
        names: () => Promise.resolve([]),
        notices: { show() {} },
      },
    });
    mode.set(true);
    f.setBeforeApply((from) => {
      asked++;
      return mode.beforeApply(from);
    });
    const applied = f.applied.length;
    try {
      const g = allocationOver(f.tick, 0, FRAME_STEP_ALLOC_MAX);
      expectAtRest(g, FRAME_STEP_ALLOC_MAX);
      expect([asked, posted, f.applied.length, mode.on]).toEqual([0, 0, applied, true]);
      expect(f.counts.T.done).toBe(f.counts.T.needed);
    } finally {
      f.setBeforeApply(null);
      mode.dispose();
      f.session.setWritable(true);
    }
  }, TIMEOUT_MS);

  test(`${N} frame steps at rest with the X-ray on at a fixed band grow the heap by less than the boxing budget of 256 B per tick (SP6a §5.3)`, async () => {
    const f = await atRest();
    // X, then PageDown from every depth: the 32 blocks centred on the camera's y, written once; then nothing changes.
    f.xray.action('xray');
    f.xray.action('xrayDown');
    const c = Math.floor(f.fly.y);
    try {
      for (let i = 0; i < FRAME_WARM_UP; i++) f.tick();
      const x = f.xrayState();
      expect([x.on, x.yMin, x.yMax, x.sky, x.clear]).toEqual([1, c - 16, c + 15, false, new Color().setHex(XRAY_CLEAR, 'srgb').getHex()]);
      const text = x.strip.children[0]!.childNodes[0];
      expect([x.strip.hidden, x.strip.textContent.startsWith(`X-ray · y ${c - 16} … ${c + 15} · by cave type`)]).toEqual([false, true]);
      const before = f.stats();
      const g = allocationOver(f.tick, 0, FRAME_STEP_ALLOC_MAX);
      expectAtRest(g, FRAME_STEP_ALLOC_MAX);
      expectSp4cAtRest(f);
      expect(f.stats().rendered - before.rendered).toBe(g.calls);
      // The uniforms, the sky and the clear colour as they were; the strip's text never written in the frame.
      const y = f.xrayState();
      expect([y.on, y.yMin, y.yMax, y.sky, y.clear]).toEqual([x.on, x.yMin, x.yMax, x.sky, x.clear]);
      expect(y.strip.children[0]!.childNodes[0]).toBe(text);
    } finally {
      f.xray.action('xrayAll');
      f.xray.action('xray');
      f.tick();
    }
    const off = f.xrayState();
    expect([off.on, off.yMin, off.yMax, off.sky, off.strip.hidden]).toEqual([0, -64, 319, true, true]);
  }, TIMEOUT_MS);

  test(`${N} frame steps at rest with night vision on after its ease grow the heap by less than the boxing budget of 256 B per tick (SP6a spec §6.2, D15)`, async () => {
    const f = await atRest();
    expect(f.state.nightVision).toBe(0);
    f.setNightVision(true);
    try {
      // The ease (0.3 s, 44 ticks at 144 Hz) and the warm-up at nv 1.
      for (let i = 0; i < FRAME_WARM_UP; i++) f.tick();
      expect(f.state.nightVision).toBe(1);
      const before = f.stats();
      const g = allocationOver(f.tick, 0, FRAME_STEP_ALLOC_MAX);
      expectAtRest(g, FRAME_STEP_ALLOC_MAX);
      expectSp4cAtRest(f);
      const after = f.stats();
      expect(after.rendered - before.rendered).toBe(g.calls);
      expect(f.state.nightVision).toBe(1);
      // At nv 1 only the clock at ×60 rebuilds the lightmap (a 1/512 step of the day or dusk factor), not every frame.
      expect(after.lightmapBuilds - before.lightmapBuilds).toBeLessThan(g.calls);
    } finally {
      f.setNightVision(false);
      for (let i = 0; i < 100; i++) f.tick();
    }
    expect(f.state.nightVision).toBe(0);
  }, TIMEOUT_MS);

  test(`${N} frame steps at rest with Fancy water on grow the heap by less than the boxing budget of 256 B per tick, the ripple clock written every frame (SP7a spec §7, D28)`, async () => {
    const f = await atRest();
    // Fancy is the default (Medium's); the frames since the fixture's warm-up already wrote the clock.
    f.setWaterTier(1);
    expect(f.waterState().tier).toBe(1);
    const s0 = f.waterState().seconds;
    expect(s0).toBe(f.state.seconds);
    const before = f.stats();
    const g = allocationOver(f.tick, 0, FRAME_STEP_ALLOC_MAX);
    expectAtRest(g, FRAME_STEP_ALLOC_MAX);
    expectSp4cAtRest(f);
    expect(f.stats().rendered - before.rendered).toBe(g.calls);
    const w = f.waterState();
    expect(w.tier).toBe(1);
    // Written every frame (a wrap at 3,600 s may land inside the window, so only that it moved).
    expect(w.seconds).not.toBe(s0);
    expect(w.seconds).toBe(f.state.seconds);
  }, TIMEOUT_MS);

  test(`${N} frame steps crossing a water surface every 500 frames (20 crossings) grow the heap by less than the boxing budget of 256 B per tick, the eyeFluid uniform written every frame (SP7a spec §8, D29; Review Focus 3)`, async () => {
    const f = await atRest();
    // Flying (SP5a's and SP5c's tests leave the fixture walking), the eye moved every 500 frames between the fixture's
    // water source at (8, 103, 8), under its surface at 103 + 8/9, and the dry voxel above it; both in the camera's
    // section (sy 10), so the cave culler's cell does not change.
    const mode = f.fly.mode;
    f.sp5a('fly');
    const y0 = f.fly.y;
    const UNDER = 103.5;
    const ABOVE = 104.5;
    let k = 0;
    let changes = 0;
    let last = f.state.eyeFluid;
    const tick = (): void => {
      if (k++ % 500 === 0) f.fly.y = f.fly.y === UNDER ? ABOVE : UNDER;
      f.tick();
      if (f.state.eyeFluid !== last) {
        changes++;
        last = f.state.eyeFluid;
      }
    };
    try {
      for (let i = 0; i < FRAME_WARM_UP; i++) tick();
      expect(changes, 'the warm-up crossed the surface').toBe(FRAME_WARM_UP / 500);
      const crossed = changes;
      const before = f.stats();
      const g = allocationOver(tick, 0, FRAME_STEP_ALLOC_MAX);
      expectAtRest(g, FRAME_STEP_ALLOC_MAX);
      expectSp4cAtRest(f);
      expect(f.stats().rendered - before.rendered).toBe(g.calls);
      // One change of the eye's fluid per move (every frame renders), 20 per 10,000 frames, and the uniform follows it.
      expect(changes - crossed).toBe(g.calls / 500);
      expect(f.state.eyeFluid).toBe(f.fly.y === UNDER ? 1 : 0);
      expect(f.waterState().eyeFluid).toBe(f.state.eyeFluid);
    } finally {
      f.fly.y = y0;
      f.sp5a(mode);
    }
    expect(f.state.eyeFluid).toBe(0);
    expect(f.waterState().eyeFluid).toBe(0);
  }, TIMEOUT_MS);

  test(`${N} Water toggles (the page's applyWaterSetting, Fast and Fancy alternating) grow the heap by less than 256 KB, and frame steps after them stay within the boxing budget of 256 B per tick (SP7a spec §7, D10: a toggle writes one uniform, no remesh or relink)`, async () => {
    const f = await atRest();
    const fancy: WorldSettings = { ...SETTINGS_DEFAULTS, water: 'fancy' };
    const fast: WorldSettings = { ...SETTINGS_DEFAULTS, water: 'fast' };
    const renderer = { setWaterTier: (tier: 0 | 1) => f.setWaterTier(tier) };
    let k = 0;
    try {
      const g = allocationOver(() => {
        if ((k++ & 1) === 0) applyWaterSetting(fancy, fast, renderer);
        else applyWaterSetting(fast, fancy, renderer);
      }, WARM_UP, ZERO_ALLOC_MAX);
      expectAtRest(g);
      // The last call's tier: Fast after an odd count of calls, Fancy after an even one.
      expect(f.waterState().tier).toBe(k & 1 ? 0 : 1);
      // The frame at rest after the toggles: nothing was remeshed or rebuilt, so the steps stay at rest.
      f.setWaterTier(0);
      const before = f.stats();
      const h = allocationOver(f.tick, 0, FRAME_STEP_ALLOC_MAX);
      expectAtRest(h, FRAME_STEP_ALLOC_MAX);
      expectSp4cAtRest(f);
      expect(f.stats().rendered - before.rendered).toBe(h.calls);
      expect(f.waterState().tier).toBe(0);
    } finally {
      f.setWaterTier(1);
    }
    expect(f.waterState().tier).toBe(1);
  }, TIMEOUT_MS);

  test(`${N} frame steps at rest with culling on, walking and filtering, grow the heap by less than the boxing budget of 256 B per tick (SP6b §8.1, §8.3)`, async () => {
    const f = await atRest();
    const sections = f.sections;
    const c = sections.culler;
    // 5 × 5 columns around the camera's (0, 0), closed but for an open slab at sy 9-11 (the camera's section is sy 10),
    // each with opaque rows at sy 10 and 2 and a water row at sy 10, in four regions: every walk floods the slab and the
    // open (unrevealed) disc beyond, and never reaches sy 2 of these columns.
    const cols: Array<[number, number]> = [];
    for (let cz = -2; cz <= 2; cz++) for (let cx = -2; cx <= 2; cx++) cols.push([cx, cz]);
    for (const [cx, cz] of cols) {
      const p = fakePayload(cx, cz, [{ sy: 10, pass: 0, quads: 1 }, { sy: 2, pass: 0, quads: 1 }, { sy: 10, pass: 2, quads: 1 }]);
      for (let sy = 9; sy <= 11; sy++) p.connectivity[sy] = 0x7fff;
      sections.stage(p, 1);
    }
    const unbounded = { exhausted: () => false, spend() {}, structural: () => true };
    for (let i = 0; i < 100 && sections.pump(unbounded, 0, 0, 0) > 0; i++);
    const terrain = sections.root.children.filter((o) => o.userData['pass'] === 0 || o.userData['pass'] === 2) as BatchedMesh[];
    expect(terrain).toHaveLength(8);
    sections.root.updateMatrixWorld(true);
    // The render step: three's `renderObject` calls each batch's `onBeforeRender` (three's own list, then the filter), from a
    // camera above the columns that sees every row.
    const view = new PerspectiveCamera(90, 1, 0.1, 10_000);
    view.position.set(8, 600, 8);
    view.lookAt(8, 0, 8);
    view.updateMatrixWorld();
    const listAll = (cam: Camera): void => {
      for (let i = 0; i < terrain.length; i++) {
        const b = terrain[i]!;
        b.onBeforeRender(null as never, null as never, cam, b.geometry, b.material as Material, null as never);
      }
    };
    type List = { _multiDrawStarts: Int32Array; _multiDrawCounts: Int32Array; _multiDrawCount: number; _indirectTexture: { image: { data: Uint32Array } } };
    const listed = (): number => terrain.reduce((n, b) => n + (b as unknown as List)._multiDrawCount, 0);
    // three's own list, recorded once per batch and replayed into its arrays in the measured frames: three builds it with
    // an `Array.prototype.sort` and a render list that V8 reallocates each frame (about 10.7 KB a tick over these 8
    // batches, three's code like `renderer.render`, which the fixture leaves out), so the filter is measured on its own.
    const own = BatchedMesh.prototype.onBeforeRender;
    const recorded = new Map<BatchedMesh, { starts: Int32Array; counts: Int32Array; ids: Uint32Array; n: number }>();
    for (const b of terrain) {
      own.call(b, null as never, null as never, view, b.geometry, b.material as Material, null as never);
      const l = b as unknown as List;
      recorded.set(b, {
        starts: l._multiDrawStarts.slice(), counts: l._multiDrawCounts.slice(), ids: l._indirectTexture.image.data.slice(),
        n: l._multiDrawCount,
      });
    }
    expect(listed()).toBe(75);
    BatchedMesh.prototype.onBeforeRender = function (this: BatchedMesh) {
      const rec = recorded.get(this)!;
      const l = this as unknown as List;
      l._multiDrawStarts.set(rec.starts);
      l._multiDrawCounts.set(rec.counts);
      l._indirectTexture.image.data.set(rec.ids);
      l._multiDrawCount = rec.n;
    };
    f.setRender(() => listAll(view));
    // A walk owed every tick (the range toggled 12 ↔ 13): the next starts as soon as one completes.
    let k = 0;
    const tick = (): void => {
      c.setRadius(12 + (k++ & 1));
      f.tick();
    };
    try {
      for (let i = 0; i < FRAME_WARM_UP; i++) tick();
      expect(c.drawAll).toBe(false);
      const walks = c.walk.walkId;
      const before = f.stats();
      const g = allocationOver(tick, 0, FRAME_STEP_ALLOC_MAX);
      expectAtRest(g, FRAME_STEP_ALLOC_MAX);
      expectSp4cAtRest(f);
      expect(f.stats().rendered - before.rendered).toBe(g.calls);
      // Walking: walks completed, each sliced over several frames.
      const walked = c.walk.walkId - walks;
      expect(walked).toBeGreaterThan(1);
      expect(walked).toBeLessThan(g.calls / 4);
      // Filtering: the 25 rows at sy 2 dropped from three's 75 entries (the real list again).
      BatchedMesh.prototype.onBeforeRender = own;
      listAll(view);
      expect(listed()).toBe(50);
    } finally {
      BatchedMesh.prototype.onBeforeRender = own;
      f.setRender(null);
      for (const [cx, cz] of cols) sections.remove(cx, cz);
      c.setRadius(12);
      for (let i = 0; i < 200; i++) f.tick();
    }
    expect(sections.counts(createSectionRendererCounts())).toMatchObject({ columnsStaged: 0, columnsRemoving: 0, regions: 0 });
  }, TIMEOUT_MS);

  test(`${N} frame steps at rest with an idle reveal manager (SP7b spec §4.5, D22: live, wired to the real RegionBatch's writes and listeners, columns shown that list nothing) grow the heap by less than the boxing budget of 256 B per tick`, async () => {
    const f = await atRest();
    const sections = f.sections;
    const remeshes: string[] = [];
    const m = createRevealManager({
      backend: { writeQuads: (cx, cz, row, quads, from, n, originals) => sections.writeRevealQuads(cx, cz, row, quads, from, n, originals) },
      remesh: (cx, cz) => { remeshes.push(`${cx},${cz}`); return true; },
      simDistance: () => 6,
      rd: () => 12,
    });
    const unlisten = sections.addColumnListener(m);
    // A 3 × 3 of columns around the camera's, none listing a reveal quad: the manager's shown list holds them all.
    const cols: Array<[number, number]> = [];
    for (let cz = -1; cz <= 1; cz++) for (let cx = -1; cx <= 1; cx++) cols.push([cx, cz]);
    for (const [cx, cz] of cols) sections.stage(fakePayload(cx, cz, [{ sy: 6, pass: 0, quads: 1 }, { sy: 6, pass: 2, quads: 1 }]), 1);
    const unbounded = { exhausted: () => false, spend() {}, structural: () => true };
    for (let i = 0; i < 100 && sections.pump(unbounded, 0, 0, 0) > 0; i++);
    m.setLive(true);
    f.setReveal(m);
    try {
      for (let i = 0; i < FRAME_WARM_UP; i++) f.tick();
      const clock0 = m.clockS;
      const before = f.stats();
      const g = allocationOver(f.tick, 0, FRAME_STEP_ALLOC_MAX);
      expectAtRest(g, FRAME_STEP_ALLOC_MAX);
      expectSp4cAtRest(f);
      expect(f.stats().rendered - before.rendered).toBe(g.calls);
      // Stepped on every rendered frame, idle throughout.
      expect(m.clockS).toBeGreaterThan(clock0);
      expect([m.active, m.writesThisFrame, remeshes.length]).toEqual([0, 0, 0]);
    } finally {
      f.setReveal(null);
      unlisten();
      for (const [cx, cz] of cols) sections.remove(cx, cz);
      for (let i = 0; i < 200; i++) f.tick();
    }
    expect(sections.counts(createSectionRendererCounts())).toMatchObject({ columnsStaged: 0, columnsRemoving: 0, regions: 0 });
  }, TIMEOUT_MS);

  test(`${N} toggles of X at a fixed band grow the heap by less than 256 KB (SP6a spec §5.3: a toggle writes uniforms and the clear colour only)`, async () => {
    const f = await atRest();
    expect(f.xray.on).toBe(false);
    // The first X (the page's one notice) is behind the measurement, and the band is PageDown's from every depth.
    f.xray.action('xray');
    f.xray.action('xray');
    f.xray.action('xrayDown');
    const band = f.xray.band;
    const text = f.xrayState().strip.children[0]!.childNodes[0];
    const g = allocationOver(() => f.xray.action('xray'), WARM_UP, ZERO_ALLOC_MAX);
    expectAtRest(g);
    if (f.xray.on) f.xray.action('xray');
    const x = f.xrayState();
    expect([f.xray.on, f.xray.band, x.on, x.sky, x.strip.hidden]).toEqual([false, band, 0, true, true]);
    expect([x.yMin, x.yMax]).toEqual([band.yMin, band.yMax]);
    expect(x.strip.children[0]!.childNodes[0]).toBe(text);
    f.xray.action('xrayAll');
  }, TIMEOUT_MS);

  test(`${N} presses of C at a fixed band grow the heap by less than 256 KB (SP6b §7.3)`, async () => {
    const f = await atRest();
    expect([f.xray.on, f.xray.mode]).toEqual([false, 0]);
    // X on (the page's one notice behind the measurement) at PageDown's band; no Cross-section slice is shown (ruling
    // P52: a shown Voxels slice's repaint on C is an event outside this budget).
    f.xray.action('xray');
    f.xray.action('xrayDown');
    const band = f.xray.band;
    const strip = f.xrayState().strip;
    // A press writes one uniform, two legends' `hidden` and the line's own text node: no node is built.
    const nodes = [strip.children[0]!.childNodes[0], strip.children[1], strip.children[2]];
    try {
      const g = allocationOver(() => f.xray.action('xrayColor'), WARM_UP, ZERO_ALLOC_MAX);
      expectAtRest(g);
      if (f.xray.mode === 1) f.xray.action('xrayColor');
      const x = f.xrayState();
      expect([f.xray.on, f.xray.band, f.xray.mode, x.mode, x.on, x.yMin, x.yMax, strip.hidden]).toEqual([true, band, 0, 0, 1, band.yMin, band.yMax, false]);
      const after = [strip.children[0]!.childNodes[0], strip.children[1], strip.children[2]];
      nodes.forEach((n, i) => expect(after[i], `node ${i}`).toBe(n));
      expect([strip.children[1]!.hidden, strip.children[2]!.hidden]).toEqual([false, true]);
      expect(strip.children[0]!.textContent.endsWith('· by cave type')).toBe(true);
    } finally {
      if (f.xray.mode === 1) f.xray.action('xrayColor');
      f.xray.action('xrayAll');
      f.xray.action('xray');
    }
    const off = f.xrayState();
    expect([off.on, off.mode, off.yMin, off.yMax, off.strip.hidden]).toEqual([0, 0, -64, 319, true]);
  }, TIMEOUT_MS);

  test(`${N} frame-clock ticks (a cap of 144 on a 144 Hz display, the slow-frame notice past its 300 frames) grow the heap by less than 256 KB`, () => {
    const times = boxedTimes(1000 / 144);
    let suggested = 0;
    const clock = createFrameClock(createFpsLimiter(144), createFrameNotice(() => { suggested++; }, 12), 0);
    // It reads about 16 B per tick: the `dt` the clock returns, boxed across the call (rulings R7).
    let k = 0;
    let rendered = 0;
    const g = allocationOver(() => {
      if (clock.tick(times[k++]!) !== null) rendered++;
    }, WARM_UP, ZERO_ALLOC_MAX);
    expectAtRest(g);
    expect(rendered).toBe(g.calls);
    expect(suggested).toBe(0);
  }, TIMEOUT_MS);

  test(`${N} fly steps at rest (nothing held) grow the heap by less than 256 KB`, () => {
    const fly = restingFly();
    const none: ReadonlySet<Action> = new Set();
    const bounds = { yMin: -64, yMax: 400 } as const;
    const dts = boxedTimes(0);
    for (let i = 0; i < dts.length; i++) (dts as number[])[i] = 1 / 144;
    let k = 0;
    const g = allocationOver(() => { stepFly(fly, none, dts[k++]!, bounds); }, WARM_UP, ZERO_ALLOC_MAX);
    expectAtRest(g);
    expect([fly.x, fly.y, fly.z, fly.vx, fly.vy, fly.vz]).toEqual([8.5, 100.5, 8.5, 0, 0, 0]);
  }, TIMEOUT_MS);

  test(`${N} build-HUD refreshes at rest (the pointer lock held, the hotbar unchanged; the page calls one per rendered frame) grow the heap by less than 256 KB (SP5a spec §4.3, rulings R20)`, () => {
    // Mounted on a DOM shim of its own; the shared fixture's document is put back after, for the map overlay's elements.
    const before: unknown = Reflect.get(globalThis, 'document');
    const dom = installDom();
    const hotbar = createHotbar(null);
    const host = dom.document.createElement('div');
    const hud = mountBuildHud(host as unknown as HTMLElement, { hotbar, hud: true, locked: () => true });
    if (before !== undefined) vi.stubGlobal('document', before);
    let changes = 0;
    hotbar.subscribe(() => { changes++; });
    const g = allocationOver(() => { hud.refresh(); }, WARM_UP, ZERO_ALLOC_MAX);
    expectAtRest(g);
    // The first refresh showed the crosshair; every later one found nothing to change.
    expect(host.querySelector('#world-crosshair')!.hidden).toBe(false);
    expect([changes, hotbar.active]).toEqual([0, 0]);
    hud.dispose();
  }, TIMEOUT_MS);

  test(`${N} sets of a volume box (alternating colours) grow the heap by less than 256 KB (SP5c spec §6.1, D3)`, () => {
    // The page writes the selection's box in place when the tool's state changes; the ghost's box follows its anchor.
    const box = createVolumeBox();
    let k = 0;
    const g = allocationOver(() => {
      const i = k++;
      box.set(1234 + (i & 7), 70, -987, 1250, 80 + (i & 3), -970, (i & 1) === 0 ? SELECTION_YELLOW : REFUSED_RED);
    }, WARM_UP, ZERO_ALLOC_MAX);
    expectAtRest(g);
    expect(box.object.visible).toBe(true);
    box.dispose();
  }, TIMEOUT_MS);

  test(`${N} places of a built ghost (a waterlogged ladder, moved and turned through q 0-3) grow the heap by less than 256 KB (SP5c spec §6.2, §6.4, §10.5, D25)`, () => {
    // The page places the ghost when its anchor, turn or offset changes: both meshes' transforms and the `ghostTurns`
    // uniform only.
    const m = createMaterialSystem({ variant: 'mesh', ao: true, smoothLight: true }, createFlatColorArray());
    const ghost = createGhost(m);
    ghost.setClipboard(1, 1, 1, new Uint32Array([(LADDER << 8) | WATER_SOURCE]));
    ghost.step(() => 0);
    expect(ghost.build).toBe('ready');
    let k = 0;
    const g = allocationOver(() => {
      const i = k++;
      ghost.place(1234 + (i & 7), 70, -987, i & 3);
    }, WARM_UP, ZERO_ALLOC_MAX);
    expectAtRest(g);
    expect(ghost.object.visible).toBe(true);
    expect(ghost.fluids.visible).toBe(true);
    ghost.dispose();
    m.dispose();
  }, TIMEOUT_MS);

  test(`${N} hold-repeat ticks, idle and with LMB held while its reply is pending, grow the heap by less than 256 KB (SP5a spec §4.1, D6, rulings R20)`, () => {
    // The page's aim ticks it on every rendered frame; at rest nothing is held, and a held button waits for its reply.
    // The boxed frame times are passed as they are (their unit does not matter here: every repeat is due).
    const times = boxedTimes(1000 / 144);
    let queued = 0;
    const idle = createHoldRepeat({ enabled: () => true, pending: () => false, queue: () => { queued++; } });
    let k = 0;
    expectAtRest(allocationOver(() => { idle.tick(times[k++]!); }, WARM_UP, ZERO_ALLOC_MAX));
    const held = createHoldRepeat({ enabled: () => true, pending: () => true, queue: () => { queued++; } });
    held.down(0, 0);
    k = 0;
    expectAtRest(allocationOver(() => { held.tick(times[k++]!); }, WARM_UP, ZERO_ALLOC_MAX));
    // Only the press's own queue: the held button never repeated while its reply was pending.
    expect(queued).toBe(1);
  }, TIMEOUT_MS);

  test(`${N} blockAt, fluidAt and publishedAt calls (SP5a's walk-step reads, D25) grow the heap by less than 256 KB`, () => {
    // One Published column of dense sections at (2, −1), beside the absent (1, −1); the reads cycle through its
    // voxels, the heights outside −64 … 319 and the absent column.
    const s = createStore({ shared: true, maxBlockBytes: 8 << 20, maxByteBytes: 8 << 20 });
    const w = s.claimColumn(2, -1, 0);
    const blocks = new Uint16Array(4096);
    const fluid = new Uint8Array(4096);
    for (let i = 0; i < 4096; i++) {
      blocks[i] = i % 3;
      fluid[i] = i % 5 === 0 ? 0x10 : 0;
    }
    for (let sy = 0; sy < 24; sy++) w.setFinal(sy, blocks, new Uint8Array(4096), fluid);
    w.commit(3);
    let k = 0;
    let sum = 0;
    s.enterRead();
    const g = allocationOver(() => {
      const i = k++;
      const x = 32 + (i & 15) - (i & 64 ? 16 : 0);
      const y = (i % 400) - 72;
      const z = -16 + ((i >> 4) & 15);
      sum += s.blockAt(x, y, z) + s.fluidAt(x, y, z) + (s.publishedAt(x, z) ? 1 : 0);
    }, WARM_UP, ZERO_ALLOC_MAX);
    s.exitRead();
    expectAtRest(g);
    expect(sum).toBeGreaterThan(0);
  }, TIMEOUT_MS);

  test(`${N} calls of the listener (SP8c1 spec §6), on a loaded column beside an absent one, grow the heap by less than 256 KB`, () => {
    // One Published column at (2, −1): stones, ice and water here and there, the western half dark; every ray and grid row that
    // leaves it reads absent columns. The eye walks it, in and out of the world's heights, over the absent column too,
    // and jumps now and then. Its places are boxed before, as `boxedTimes`' are: read from an array of doubles, the
    // harness would box all three on each call.
    const s = createStore({ shared: true, maxBlockBytes: 8 << 20, maxByteBytes: 8 << 20 });
    const w = s.claimColumn(2, -1, 0);
    const blocks = new Uint16Array(4096);
    const light = new Uint8Array(4096);
    const fluid = new Uint8Array(4096);
    for (let i = 0; i < 4096; i++) {
      blocks[i] = (i & 15) < 8 && i % 7 === 0 ? STONE : i % 3 === 0 ? ICE : AIR;
      light[i] = (i & 15) < 8 ? 0 : 0xf0;
      fluid[i] = i % 5 === 0 ? WATER_SOURCE : 0;
    }
    for (let sy = 0; sy < 24; sy++) w.setFinal(sy, blocks, light, fluid);
    w.aux().surfaceBiome.fill(1);
    w.commit(3);
    const boxed = (f: (i: number) => number): readonly number[] => {
      const out: unknown[] = new Array(1024);
      out[0] = {};
      for (let i = 0; i < out.length; i++) out[i] = f(i);
      return out as number[];
    };
    const xs = boxed((i) => 32.5 + ((i >> 3) & 15) - (i % 97 === 0 ? 16 : 0));
    const ys = boxed((i) => ((i >> 4) % 8 === 7 ? 400.6 : (i >> 4) % 8 === 6 ? -80.4 : 65.6));
    const zs = boxed((i) => -15.5 + ((i >> 5) & 15));
    const waters = new Uint8Array(32).fill(1, 1, 3);
    const heard = createHeard();
    let k = 0;
    let answers = 0;
    let grids = 0;
    let ice = 0;
    s.enterRead();
    const g = allocationOver(() => {
      const i = k++ & 1023;
      listen(s, waters, xs[i]!, ys[i]!, zs[i]!, i === 1000, heard);
      answers += heard[HEARD.loaded]!;
      grids += heard[HEARD.passes]!;
      ice += heard[HEARD.ice]!;
    }, WARM_UP, ZERO_ALLOC_MAX);
    s.exitRead();
    expectAtRest(g);
    expect(answers).toBeGreaterThan(0);
    expect(grids).toBeGreaterThan(0);
    expect(ice).toBeGreaterThan(0);
  }, TIMEOUT_MS);

  test(`${N} steps of the director (SP8c1 spec §5.3), over four answers, by day and night, with places that come late and a jump with no answer, grow the heap by less than 256 KB`, () => {
    // A border of four biomes by the sea and a river; the same on high ground; a cave; a closed house. Each for 256 steps,
    // so that places move, wait for their turn and hold for the one that is not made; a jump now and then, to where there
    // is no answer for 200 steps, over the 3 s that the old place goes on.
    const t = createBiomeTable(['plains', 'forest', 'taiga', 'desert', 'ocean', 'river', 'jungle']);
    const answers = [0, 1, 2, 3].map((n) => {
      const h = createHeard();
      h.fill(NONE, HEARD.seaX, HEARD.landZ + 1);
      h[HEARD.loaded] = h[HEARD.passes] = h[HEARD.deep] = 1;
      h[HEARD.where] = n === 2 ? WHERE.cave : n === 3 ? WHERE.room : WHERE.open;
      h[HEARD.sky] = n < 2 ? 15 : 3;
      h[HEARD.blocked] = n < 2 ? 5 : 13;
      h[HEARD.mean] = 64 * 3 + n;
      h[HEARD.naturalY] = h[HEARD.groundY] = n === 1 ? 131 : 64;
      for (const at of [HEARD.seaX, HEARD.riverX, HEARD.landX]) h[at] = h[at + 1] = 20 + at;
      for (const b of n === 3 ? [6] : [0, 1, 2, 3]) h[HEARD.biome + b] = h[HEARD.near + b] = 10 + b;
      h[HEARD.cells] = n === 3 ? 16 : 46;
      return h;
    });
    const none = createHeard();
    const mountain = UNITS.indexOf('mountain');
    const d = createDirector(t);
    let k = 0;
    const input: DirectorInput = {
      heard: answers[0]!, x: 0.5, y: 65.6, z: 0.5, night: 0.25, dt: 1 / 60, jumped: false, ready: (u) => ((u + k) & 64) === 0,
    };
    let on = 0;
    let high = 0;
    const g = allocationOver(() => {
      const i = k++;
      const lap = i & 4095;
      input.heard = lap >= 1000 && lap < 1200 ? none : answers[(i >> 8) & 3]!;
      input.jumped = lap === 1000;
      const s = d.step(input);
      if (s.weight[mountain]! > 0) high++;
      for (let u = 0; u < s.weight.length; u++) if (s.weight[u]! > 0) on++;
    }, WARM_UP, ZERO_ALLOC_MAX);
    expectAtRest(g);
    expect(on).toBeGreaterThan(N);
    expect(high).toBeGreaterThan(0);
  }, TIMEOUT_MS);

  test(`${N} steps of the ambience's turns (SP8c1 spec §5.6), through all four states, over places entered, jumps and changes of the setting, grow the heap by less than 256 KB`, () => {
    const turns = createTurns(createRand(1), 'frequent');
    const scene: Scene = { weight: new Float32Array(UNITS.length), wanted: new Uint8Array(UNITS.length), warmNight: 0.5, tunnel: 0.25, cave: 0.75 };
    const places = ['meadow', 'forest', 'forest-night', 'desert'].map((u) => UNITS.indexOf(u as (typeof UNITS)[number]));
    const river = UNITS.indexOf('river');
    const settings = ['frequent', 'standard', 'never', 'frequent', 'always', 'standard'] as const;
    let k = 0;
    let [full, between, silent] = [0, 0, 0];
    const g = allocationOver(() => {
      // 30 frames a second; each setting for 273 s and each place for 68 s, a river beside it.
      const i = k++;
      if ((i & 8191) === 0) turns.set(settings[(i >> 13) % settings.length]!);
      const at = places[(i >> 11) & 3]!;
      scene.weight.fill(0);
      scene.wanted.fill(2);
      scene.weight[at] = 0.75;
      scene.weight[river] = 0.5;
      turns.step(scene, 1 / 30, (i & 16383) === 9000);
      const w = scene.weight[at]!;
      if (w === 0.75) full++;
      else if (w === 0) silent++;
      else between++;
    }, WARM_UP, ZERO_ALLOC_MAX);
    expectAtRest(g);
    for (const n of [full, between, silent]) expect(n).toBeGreaterThan(1000);
  }, TIMEOUT_MS);

  test(`${N} frames of the feet (SP8c1 spec §5.2), walking, landing, climbing and swimming, grow the heap by less than 256 KB`, () => {
    const feet = createFeetTracker();
    const blockAt = (x: number, y: number): number => (y >= 70 ? AIR : (x & 3) === 0 ? AIR : (x & 1) === 0 ? STONE : GLASS);
    const input: FeetInput = { x: 0.5, y: 70, z: 0.5, onGround: true, medium: 0, placed: 0, snapPending: false, walking: true, moving: true };
    let k = 0;
    const keys = ['block.glass.step', 'block.stone.step', 'block.wood.step', 'fluid.water.stroke', 'fluid.water.splash'];
    const counts = new Uint32Array(keys.length);
    const g = allocationOver(() => {
      // 64 frames each: on the ground, in the air and down, on a ladder, in water.
      const i = k++ & 255;
      const part = i >> 6;
      input.x = 0.5 + (k & 1023) * 0.11;
      input.y = part === 0 ? 70 : part === 1 ? 70 + (63 - (i & 63)) * 0.1 : 70.1 + (i & 63) * 0.13;
      input.onGround = part === 0 || i === 127;
      input.medium = part === 2 ? 3 : part === 3 ? 1 : 0;
      if ((k & 4095) === 0) input.placed++;
      const ask = feet.frame(input, blockAt, k / 60);
      if (ask !== null) for (let n = 0; n < keys.length; n++) if (keys[n] === ask.key) counts[n]!++;
    }, WARM_UP, ZERO_ALLOC_MAX);
    expectAtRest(g);
    for (let n = 0; n < keys.length; n++) expect(counts[n], keys[n]).toBeGreaterThan(100);
  }, TIMEOUT_MS);

  test(`${N} frames of the world's sound (SP8c1 spec §4.4), its \`listen\` and \`frame\` for a player at rest in a cave, all made and the bed sounding, grow the heap by less than 8 B per frame`, async () => {
    // A room cut in the stone of the eye's column; the columns around are absent, so that its rays meet both.
    const s = createStore({ shared: true, maxBlockBytes: 8 << 20, maxByteBytes: 8 << 20 });
    const w = s.claimColumn(0, 0, 0);
    const stone = new Uint16Array(4096).fill(STONE);
    const room = Uint16Array.from({ length: 4096 }, (_, i) => ((i & 15) >= 4 && (i & 15) < 12 && (i >> 8) >= 4 && (i >> 8) < 9 ? AIR : STONE));
    const dark = new Uint8Array(4096);
    for (let sy = 0; sy < 24; sy++) w.setFinal(sy, sy === 5 ? room : stone, dark, dark);
    w.aux().surfaceBiome.fill(9);
    w.aux().worldSurfaceWG.fill(320);
    w.commit(3);
    const { sound, audio, notices, stop } = soundOver(s);
    const walk = createWalkState();
    Object.assign(walk, { x: 8.5, y: 20, z: 8.5, onGround: true });
    const f: SoundFrame = { dtMs: 1000 / 144, t: 0.25, eyeFluid: 0, paused: false, walk, walking: true, moving: false, x: 8.5, y: 21.62, z: 8.5 };
    const frame = (): void => {
      s.enterRead();
      sound.listen(s, f);
      s.exitRead();
      sound.frame(f);
    };
    await flush();
    sound.revealed();
    for (let i = 0; i < 2000; i++) {
      frame();
      audio.advance(1 / 144);
    }
    expect(sound.counts()).toMatchObject({ contexts: 1, workers: 1, played: 0 });
    expect(sound.counts().beds).toBeGreaterThan(0);
    stopClock(audio);
    expectAtRest(allocationOver(frame, WARM_UP, SOUND_ALLOC_MAX), SOUND_ALLOC_MAX);
    expect(sound.counts().beds).toBeGreaterThan(0);
    expect(notices).toEqual([]);
    stop();
  }, TIMEOUT_MS);

  test(`${N} frame steps at rest in walk mode with the world's sound (its \`listen\` and \`frame\`, two places sounding at a border of meadow and desert) grow the heap by less than the boxing budget of 256 B per tick (SP8c1 spec §4.4, D25)`, async () => {
    const f = await atRest();
    const { sound, audio, notices, stop } = soundOver(f.store);
    await flush();
    sound.revealed();
    f.setSound(sound);
    try {
      // Its warm-up is the sound's too: all is made and both places have come in. Then the audio's clock runs for a while.
      f.sp5a('walk');
      for (let i = 0; i < 1000; i++) {
        f.tick();
        audio.advance(1 / 144);
      }
      // Both voices of each bed of both places.
      const beds = sound.counts().beds;
      expect(beds).toBe(PLACE_SPECS.meadow!.beds.length + PLACE_SPECS.desert!.beds.length);
      stopClock(audio);
      expectSp5aAtRest(f, () => { expect([f.fly.mode, f.walk.onGround]).toEqual(['walk', true]); });
      expect(sound.counts()).toMatchObject({ beds, contexts: 1, workers: 1, played: 0 });
      expect(notices).toEqual([]);
    } finally {
      f.setSound(null);
      stop();
    }
  }, TIMEOUT_MS);

  test(`${N} walk steps carried by moving water (a stream, then a fall, SP7e spec §8) grow the heap by less than 256 KB more than the same steps not carried`, () => {
    expectCarriedAtRest();
  }, TIMEOUT_MS);

  test(`moving allocates nothing: ${N} walk ticks that start inside new rock and are set beside grow the heap by less than 256 KB (SP7e spec §10.4)`, () => {
    // Solid rock below y 100, a corridor 2 high at y 64 open to the south only (the last side tried), cobblestone on the
    // body: every tick runs the 3 near lifts, its own cell and the 4 sides.
    const r: WalkReader = {
      blockAt: (x, y, z) => (y >= 100 || (x === 0 && z === 1 && (y === 64 || y === 65)) ? AIR : x === 0 && z === 0 && (y === 64 || y === 65) ? COBBLESTONE : STONE),
      fluidAt: () => 0,
      publishedAt: () => true,
      heightAt: () => 100,
    };
    const w = createWalkState();
    let beside = 0;
    const g = allocationOver(() => {
      setFeet(w, 0.5, 64, 0.5);
      walkTick(w, r, 0, 0, false, false, false);
      if (w.pz === 1.5) beside++;
    }, WARM_UP, ZERO_ALLOC_MAX);
    expectAtRest(g);
    expect([w.px, w.py, w.pz]).toEqual([0.5, 64, 1.5]);
    expect(beside).toBe(g.calls);
  }, TIMEOUT_MS);

  test(`${N} upload-budget frames (start, exhausted, structural) grow the heap by less than 256 KB`, () => {
    const times = boxedTimes(1000 / 144);
    let clockNow = times[0]!;
    const budget = createUploadBudget(MEDIUM.uploadBudgetMs, MEDIUM.uploadSections, () => clockNow);
    let k = 0;
    let granted = 0;
    const g = allocationOver(() => {
      clockNow = times[k++]!;
      budget.start();
      if (!budget.exhausted() && budget.structural()) granted++;
    }, WARM_UP, ZERO_ALLOC_MAX);
    expectAtRest(g);
    expect(granted).toBe(g.calls);
  }, TIMEOUT_MS);

  test(`${N} GPU estimates over the renderer's parts (the bench reads one per frame) grow the heap by less than 256 KB`, () => {
    const albedo = createFlatColorArray();
    const materials = createMaterialSystem({ variant: 'batch', ao: true, smoothLight: true }, albedo);
    const sections = createSectionRenderer('batch', materials);
    const sky = createSky(materials);
    const parts = { sections, sky: sky.geometry, textures: () => 1234, lightmap: materials.lightmap.texture, canvas: { width: 1920, height: 1080 } };
    const out: GpuEstimate = { sectionsBytes: 0, skyBytes: 0, textureBytes: 0, lightmapBytes: 0, drawingBufferBytes: 0 };
    const g = allocationOver(() => { gpuEstimateOf(parts, out); }, WARM_UP, ZERO_ALLOC_MAX);
    expectAtRest(g);
    expect(out.drawingBufferBytes).toBe(1920 * 1080 * 8);
    expect(out.textureBytes).toBe(1234);
    expect(out.skyBytes).toBeGreaterThan(0);
    sky.geometry.dispose();
    sections.dispose();
    materials.dispose();
    albedo.dispose();
  }, TIMEOUT_MS);

  test(`${N} tint uploads of two columns each (written, then sent by the frame) grow the heap by less than 256 KB (SP8a spec §4.5)`, () => {
    const tint = createTintTexture();
    let sent = 0;
    const gl = { TEXTURE_2D: 1, RGBA: 2, UNSIGNED_BYTE: 3 };
    const properties = { __webglTexture: {} };
    const renderer = {
      initTexture() {},
      properties: { get: () => properties },
      state: { bindTexture() {}, pixelStorei() {}, texSubImage2D() { sent++; } },
      getContext: () => gl,
    } as unknown as WebGLRenderer;
    const tintTH = new Uint8Array(768).fill(90);
    let k = 0;
    const g = allocationOver(() => {
      const i = k++;
      tint.writeColumn(i & 63, 3, tintTH);
      tint.writeColumn(i & 63, 4, tintTH);
      tint.upload(renderer);
    }, WARM_UP, ZERO_ALLOC_MAX);
    expectAtRest(g);
    expect(sent).toBe(2 * k);
    tint.dispose();
  }, TIMEOUT_MS);

  test(`${N} X-ray toggles on a RegionMesh with X-ray arenas in two regions (each one's visibility set) grow the heap by less than 256 KB (SP6a spec §5.3; Task 52, firefox-1; Task 52c)`, () => {
    const albedo = createFlatColorArray();
    const materials = createMaterialSystem({ variant: 'mesh', ao: true, smoothLight: true }, albedo);
    const sections = createSectionRenderer('mesh', materials);
    sections.stage(fakePayload(0, 0, [{ sy: 4, pass: 3, quads: 2 }]), 1);
    sections.stage(fakePayload(8, 0, [{ sy: 4, pass: 3, quads: 1 }]), 1);
    const unbounded = { exhausted: () => false, spend() {}, structural: () => true };
    for (let i = 0; i < 100 && sections.pump(unbounded, 0, 0, 0) > 0; i++);
    const arenas = sections.root.children.filter((o) => o.userData['pass'] === 3) as Mesh[];
    expect(arenas).toHaveLength(2);
    let k = 0;
    let shown = 0;
    const g = allocationOver(() => {
      sections.setXray(((k++) & 1) === 1);
      if (arenas[0]!.visible) shown++;
    }, WARM_UP, ZERO_ALLOC_MAX);
    expectAtRest(g);
    // Half the calls showed the arenas; the draw range stays the high-water mark.
    expect(shown).toBeGreaterThan(0);
    expect(arenas[0]!.geometry.drawRange.count).toBe(12);
    sections.dispose();
    materials.dispose();
    albedo.dispose();
  }, TIMEOUT_MS);

  test(`${N} frames on a RegionMesh with cave culling, \`drawAll\` changing every other frame so every terrain and water arena is re-applied, grow the heap by less than the boxing budget of 256 B per tick (SP6b spec §8.4; ruling P46)`, () => {
    const albedo = createFlatColorArray();
    const materials = createMaterialSystem({ variant: 'mesh', ao: true, smoothLight: true }, albedo);
    const sections = createSectionRenderer('mesh', materials);
    // A (0, 0) in region (0, 0) and B (12, 0) in region (1, 0), every pass at sy 10, every section closed; the camera in
    // A's section with RD 1: each walk reaches A and never region (1, 0).
    const rows = (): Array<{ sy: number; pass: 0 | 1 | 2 | 3; quads: number }> =>
      [0, 1, 2, 3].map((pass) => ({ sy: 10, pass: pass as 0 | 1 | 2 | 3, quads: 1 }));
    sections.stage(fakePayload(0, 0, rows()), 1);
    sections.stage(fakePayload(12, 0, rows()), 1);
    const unbounded = { exhausted: () => false, spend() {}, structural: () => true };
    for (let i = 0; i < 100 && sections.pump(unbounded, 0, 0, 0) > 0; i++);
    expect(sections.root.children.filter((o) => o.userData['pass'] !== 3)).toHaveLength(6);
    const culled = sections.root.children.find((o) => o.userData['pass'] === 0 && o.userData['rx'] === 1) as Mesh;
    const drawn = sections.root.children.find((o) => o.userData['pass'] === 0 && o.userData['rx'] === 0) as Mesh;
    const c = sections.culler;
    c.setRadius(1);
    c.setCamera(8.5, 100.5, 8.5);
    // A frame: culling switched every other frame (the bench's switch: off sets `drawAll`; on owes a walk, which completes
    // in the frame and clears it, `shown` moving), the culler's step, then `sortTranslucent`, where RegionMesh re-applies.
    let k = 0;
    let culledFrames = 0;
    const frame = (): void => {
      sections.setCulling((k++ & 2) === 0);
      c.frame(0, Number.POSITIVE_INFINITY, null, 0);
      sections.sortTranslucent(0.5, 100.5, 0.5);
      if (culled.geometry.drawRange.count === 0) culledFrames++;
    };
    const walks = c.walk.walkId;
    const g = allocationOver(frame, WARM_UP, FRAME_STEP_ALLOC_MAX);
    expectAtRest(g, FRAME_STEP_ALLOC_MAX);
    // Half the frames culled region (1, 0) (a walk each time culling came back on); region (0, 0) was always drawn.
    expect(culledFrames).toBeGreaterThan(g.calls / 4);
    expect(culledFrames).toBeLessThan((3 * g.calls) / 4);
    expect(c.walk.walkId - walks).toBeGreaterThan(g.calls / 8);
    expect(drawn.geometry.drawRange.count).toBe(6);
    sections.dispose();
    materials.dispose();
    albedo.dispose();
  }, TIMEOUT_MS);

  test(`${N} frames of a RegionMesh's water sort grow the heap by less than 256 KB while the camera moves inside a column, and the same while it crosses a column border on every frame, two arenas put in order again each time (three's own update-range records aside)`, () => {
    const albedo = createFlatColorArray();
    const materials = createMaterialSystem({ variant: 'mesh', ao: true, smoothLight: true }, albedo);
    const sections = createSectionRenderer('mesh', materials);
    // Two regions along z, water on 16 columns of each.
    for (let k = 0; k < 32; k++) sections.stage(fakePayload(2 * (k & 3), 2 * (k >> 2), [{ sy: 4, pass: 2, quads: 1 + (k % 5) }]), 1);
    const unbounded = { exhausted: () => false, spend() {}, structural: () => true };
    for (let i = 0; i < 100 && sections.pump(unbounded, 0, 0, 0) > 0; i++);
    const indices = sections.root.children.map((o) => (o as Mesh).geometry.getIndex()!);
    expect(indices).toHaveLength(2);
    let k = 0;
    const still = allocationOver(() => { sections.sortTranslucent(40 + (k++ & 7), 100.5, 40.5); }, WARM_UP, ZERO_ALLOC_MAX);
    expectAtRest(still);
    const before = indices.map((a) => a.version);
    // Three keeps an object per update range until its upload: one per arena reordered, as for every other write.
    let marked = 0;
    for (const a of indices) a.addUpdateRange = (_start, count) => { marked += count; };
    const crossing = allocationOver(() => { sections.sortTranslucent((k++ & 1) === 0 ? 40.5 : 56.5, 100.5, 40.5); }, WARM_UP, ZERO_ALLOC_MAX);
    expectAtRest(crossing);
    expect(marked).toBeGreaterThan(0);
    for (let i = 0; i < indices.length; i++) expect(indices[i]!.version - before[i]!).toBeGreaterThanOrEqual(crossing.calls - 1);
    sections.dispose();
    materials.dispose();
    albedo.dispose();
  }, TIMEOUT_MS);

  test(`${N} frame steps with a revealing manager and the eye in a revealing column (the masked readers: the eye's fluid, aim's DDA; a fake backend, its walks writing every water hop) grow the heap by less than the boxing budget of 256 B per tick (SP7b spec §7, D8)`, async () => {
    const f = await atRest();
    // Flying with SP5a's aim (the fixture's other tests may leave it walking); the eye in the fixture's water source at
    // (8, 103, 8), under its surface, as SP7a's crossing test puts it.
    const mode = f.fly.mode;
    f.sp5a('fly');
    const y0 = f.fly.y;
    let written = 0;
    const m = createRevealManager({
      backend: { writeQuads: (_cx, _cz, _row, _quads, _from, n) => { written += n; return true; } },
      remesh: () => true,
      simDistance: () => 6,
      rd: () => 12,
    });
    // Column (0, 0) lists its own spring's 1,000-hop fall in one water row (side 2j shown at hop j, cap 2j + 1 shown at
    // j and hidden at j + 1), `revealMax` putting the set's end at hop 20,000 (5,000 s, past any run's clock), and 301
    // voxel entries: the eye's (8, 103, 8) at hop 1,023 (255.75 s) and 300 more at y −30 … 44, so every eye read searches.
    const QUADS = 2000;
    const base = fakePayload(0, 0, [{ sy: 5, pass: 2, quads: QUADS }]);
    const reveal = new Uint32Array(2 * QUADS);
    for (let k = 0; k < QUADS; k++) {
      const show = (4 << 12) | (k >> 1);
      reveal[2 * k] = k;
      reveal[2 * k + 1] = ((show << 16) | ((k & 1) === 1 ? show + 1 : REVEAL_NEVER)) >>> 0;
    }
    const revealOrder = Uint16Array.from({ length: QUADS }, (_, i) => (i < QUADS / 2 ? 2 * i + 1 : 2 * (i - QUADS / 2)));
    const revealMax = new Uint16Array(18);
    revealMax[8] = 20_000;
    const entries = [packRevealEntry((103 + 64) * 256 + 8 * 16 + 8, 1023, 4)];
    for (let i = 0; i < 300; i++) entries.push(packRevealEntry((-30 + (i >> 2) + 64) * 256 + (i & 3) * 16 + 2, i, 4));
    const revealVoxels = Uint32Array.from(entries.sort((a, b) => a - b));
    m.staged({ ...base, reveal, revealOrder, revealVoxels, revealMax, revealLinks: new Uint32Array(2) });
    m.shown(0, 0);
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (dx === 0 && dz === 0) continue;
        m.staged(fakePayload(dx, dz, []));
        m.shown(dx, dz);
      }
    }
    m.setLive(true);
    f.setReveal(m);
    f.fly.y = 103.5;
    const masked = createMaskedReader({ blockAt: () => 0, fluidAt: () => WATER_SOURCE, publishedAt: () => true, heightAt: () => null }, m);
    try {
      f.tick();
      // T0 at this frame's clock.
      expect(m.active).toBe(1);
      const t0 = m.clockS;
      for (let i = 0; i < FRAME_WARM_UP; i++) f.tick();
      const before = f.stats();
      const writtenBefore = written;
      const g = allocationOver(f.tick, 0, FRAME_STEP_ALLOC_MAX);
      expectAtRest(g, FRAME_STEP_ALLOC_MAX);
      expectSp4cAtRest(f);
      expect(f.stats().rendered - before.rendered).toBe(g.calls);
      // Still revealing, its walks writing all along; the eye's water hidden until its hop (255.75 s from T0) comes.
      expect(m.active).toBe(1);
      expect(written).toBeGreaterThan(writtenBefore);
      const arrived = m.clockS - t0 >= 1023 * 0.25;
      expect(f.state.eyeFluid).toBe(arrived ? 1 : 0);
      expect(masked.fluidAt(8, 103, 8)).toBe(arrived ? WATER_SOURCE : 0);
    } finally {
      f.setReveal(null);
      f.fly.y = y0;
      f.sp5a(mode);
    }
    expect(f.state.eyeFluid).toBe(0);
  }, TIMEOUT_MS);

  test(`${N} masked fluidAt calls (a revealing column's search, a hit and a miss; an unseen column's; a done column's short-circuit; and a column the manager lacks) grow the heap by less than 256 KB (SP7b spec §7, D8; rulings R23)`, () => {
    const m = createRevealManager({ backend: { writeQuads: () => true }, remesh: () => true, simDistance: () => 6, rd: () => 12 });
    // Each column lists voxel i (y + 64 = i >> 4, z = i & 15, x 3) at hop i & 511 of its own spring (offset 4).
    const entries: number[] = [];
    for (let i = 0; i < 1000; i++) entries.push(packRevealEntry((i >> 4) * 256 + (i & 15) * 16 + 3, i & 511, 4));
    const revealVoxels = Uint32Array.from(entries);
    const stage = (cx: number, cz: number, endHop: number): void => {
      const revealMax = new Uint16Array(18);
      revealMax[8] = endHop;
      m.staged({ ...fakePayload(cx, cz, []), revealVoxels, revealMax, revealLinks: new Uint32Array(2) });
      m.shown(cx, cz);
    };
    // Column (−6, 0) done before the others are staged (an opened world's disc): its reads skip the search.
    stage(-6, 0, 511);
    m.openDisc();
    // Column (0, 0) revealing, its end at hop 20,000 (5,000 s) so no read meets it done; its 3 × 3 drawn, so it starts.
    stage(0, 0, 20_000);
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (dx === 0 && dz === 0) continue;
        m.staged(fakePayload(dx, dz, []));
        m.shown(dx, dz);
      }
    }
    // Column (6, 6) unseen: outside the simulation disc (72 > 6.5²), it never starts.
    stage(6, 6, 511);
    m.setLive(true);
    m.step(0, 8, 8);
    // Hop 256 reached (64 s at 4 hops a second): of the revealing column's voxels read, i ≤ 256 arrived, the rest not.
    m.step(64, 8, 8);
    expect(m.active).toBe(1);
    const store = { blockAt: () => 0, fluidAt: () => WATER_SOURCE, publishedAt: () => true, heightAt: () => null };
    const read = createMaskedReader(store, m);
    let sink = 0;
    let k = 0;
    const call = (): void => {
      // The revealing column's listed voxel i = (k & 31)·16 + (k & 15) (0 … 511: arrived or not), an unlisted one in the
      // same column, the unseen column's and the done column's listed voxels, and one in a column the manager lacks.
      const y = (k & 31) - 64;
      const z = k & 15;
      sink += read.fluidAt(3, y, z) + read.fluidAt(4, 0, 0) + read.fluidAt(99, y, 96 + z) + read.fluidAt(-93, y, z) + read.fluidAt(40, 0, 40);
      k++;
    };
    const g = allocationOver(call, WARM_UP, ZERO_ALLOC_MAX);
    expectAtRest(g);
    expect(m.active).toBe(1);
    expect(read.fluidAt(3, -64, 0)).toBe(WATER_SOURCE);
    expect(read.fluidAt(3, 31 - 64, 15)).toBe(0);
    expect(read.fluidAt(99, -64, 96)).toBe(0);
    expect(read.fluidAt(-93, 31 - 64, 15)).toBe(WATER_SOURCE);
    expect(sink).toBeGreaterThan(0);
  }, TIMEOUT_MS);

  test(`${N} full buckets' rays (mode 'pour', through the masked reader: over a pool, whose lava ends them, and from inside it) grow the heap by less than 256 KB (SP7e spec §7.6)`, () => {
    // Column (0, 0) seen whole, so the manager masks nothing there: stone up to y 66, water at y 70, lava at y 67 … 69.
    const m = createRevealManager({ backend: { writeQuads: () => true }, remesh: () => true, simDistance: () => 6, rd: () => 12 });
    m.staged(fakePayload(0, 0, []));
    m.shown(0, 0);
    m.openDisc();
    const read = createMaskedReader({
      blockAt: (_x, y) => (y <= 66 ? STONE : AIR), fluidAt: (_x, y) => (y === 70 ? WATER_SOURCE : y >= 67 && y < 70 ? LAVA_SOURCE : 0),
      publishedAt: () => true, heightAt: () => null,
    }, m);
    // The eye above the pool and inside it, the look straight down, as the click queue writes them.
    const above = Float64Array.of(8.5, 73.5, 8.5, 0, -1, 0);
    const inside = Float64Array.of(8.5, 68.5, 8.5, 0, -1, 0);
    const out = createRayHit();
    let sum = 0;
    let k = 0;
    const call = (): void => { sum += castRayFrom(read, (k++ & 1) === 0 ? above : inside, 10, 'pour', out).y; };
    const g = allocationOver(call, WARM_UP, ZERO_ALLOC_MAX);
    expectAtRest(g);
    expect(sum).toBeGreaterThan(0);
    expect([castRayFrom(read, above, 10, 'pour', out).y, castRayFrom(read, inside, 10, 'pour', out).y]).toEqual([69, 66]);
  }, TIMEOUT_MS);

  test(`${N} reveal-manager steps holding 32 revealing sets of 8,000 listed quads each (an arrival step and its writes every 5 calls, a fake backend) grow the heap by less than 256 KB (SP7b spec §4.5, D22)`, () => {
    let written = 0;
    const m = createRevealManager({
      backend: { writeQuads: (_cx, _cz, _row, _quads, _from, n) => { written += n; return true; } },
      remesh: () => true,
      simDistance: () => 16,
      rd: () => 16,
    });
    stage32Revealing(m);
    m.setLive(true);
    m.step(REVEAL_STEP_S, 8, 8);
    expect(m.active).toBe(32);
    const before = written;
    const g = allocationOver(() => { m.step(REVEAL_STEP_S, 8, 8); }, REVEAL_WARM_UP, ZERO_ALLOC_MAX);
    expectAtRest(g);
    // Still revealing whatever the run's length, and the walks wrote all along: two shows and a hide per set every 5
    // steps, up to the last key's step 20,000 (40,920 B read over N on Node 24; 287,904 quads written over 15,000
    // calls; the clock's summed steps may land a hop late, hence the slack).
    expect(m.active).toBe(32);
    expect(written - before).toBeGreaterThan((3 * 32 * Math.min(g.calls, 19_000)) / 5 - 3 * 32 * 3);
  }, TIMEOUT_MS);

  test(`${N} reveal-manager steps with the walks behind (the same 32 sets, \`writeCap\` 16 against 96 quads due an arrival step, the camera crossing a column border every 64 calls) grow the heap by less than 256 KB (SP7b spec §11's lever 30b; rulings R32 item (6))`, () => {
    // The capped path: every call the walks reach the cap (\`walkRoom\` refuses, the pending run flushed), stop where
    // they are and carry on next frame (\`behind\`); a camera move re-sorts the shown list nearest first (\`sortShown\`).
    let written = 0;
    const m = createRevealManager({
      backend: { writeQuads: (_cx, _cz, _row, _quads, _from, n) => { written += n; return true; } },
      remesh: () => true,
      simDistance: () => 16,
      rd: () => 16,
      writeCap: CAPPED_WRITES,
    });
    stage32Revealing(m);
    m.setLive(true);
    m.step(REVEAL_STEP_S, 8, 8);
    expect(m.writesThisFrame, 'the first step writes the cap of its 64 hop-0 shows').toBe(CAPPED_WRITES);
    expect(m.active, '32 revealing sets and the walks behind').toBe(33);
    let i = 0;
    let atCap = 0;
    const before = written;
    const g = allocationOver(() => {
      m.step(REVEAL_STEP_S, (i++ & 64) === 0 ? 8 : 24, 8);
      if (m.writesThisFrame === CAPPED_WRITES) atCap++;
    }, REVEAL_WARM_UP, ZERO_ALLOC_MAX);
    expectAtRest(g);
    // Hop 0's 64 shows take the first step and 3 calls, so the 4th call has none due; from hop 1 on, 96 quads come due
    // every 5 calls and 80 are written, so the walks stay behind until the last key's step 20,000 and catch up by about
    // call 24,000: every other call before then writes exactly the cap, never more.
    expect(atCap, 'calls at the cap').toBeGreaterThanOrEqual(Math.min(g.calls, 20_000) - 1);
    expect(written - before).toBeGreaterThanOrEqual(CAPPED_WRITES * (Math.min(g.calls, 20_000) - 1));
    expect(written - before).toBeLessThanOrEqual(CAPPED_WRITES * g.calls);
  }, TIMEOUT_MS);

  test(`${N} reveal-manager steps at rest holding an unseen set outside the simulation disc but inside the RD (the usual resting state: §5.2's start test every frame, through the page's simDistance closure over revealSimDistance; nothing starts or is written) grow the heap by less than 256 KB (SP7b spec §5.2, §8; Task 36 R1)`, () => {
    // The page's closure (worldPage.ts: the settings, the live RD or the load's); the start test calls it every frame.
    const settings: Pick<WorldSettings, 'simDistance'> = { simDistance: 6 };
    const rd = null as number | null;
    const loadRd = 12;
    let simCalls = 0;
    let written = 0;
    const m = createRevealManager({
      backend: { writeQuads: (_cx, _cz, _row, _quads, _from, n) => { written += n; return true; } },
      remesh: () => true,
      simDistance: () => {
        simCalls++;
        return revealSimDistance(undefined, settings.simDistance, rd ?? loadRd);
      },
      rd: () => rd ?? loadRd,
    });
    // Spring column (8, 0), 8 chunks from the camera's (0, 0): outside sim 6's disc, inside RD 12's; its 3 × 3 shown.
    m.staged(revealPayload(8, 0, [{ sy: 5, pass: 2, quads: 3 }], revealFall(4, 2)));
    m.shown(8, 0);
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (dx === 0 && dz === 0) continue;
        m.staged(fakePayload(8 + dx, dz, []));
        m.shown(8 + dx, dz);
      }
    }
    m.setLive(true);
    m.step(REVEAL_STEP_S, 8, 8);
    const before = simCalls;
    const g = allocationOver(() => { m.step(REVEAL_STEP_S, 8, 8); }, REVEAL_WARM_UP, ZERO_ALLOC_MAX);
    expectAtRest(g);
    // The start test ran on every step, and the set never started.
    expect(simCalls - before).toBe(g.calls);
    expect([m.active, written, m.revealDone(8, 0)]).toEqual([0, 0, 0]);
  }, TIMEOUT_MS);
});
