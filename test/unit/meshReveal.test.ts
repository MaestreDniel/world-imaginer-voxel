/**
 * The reveal keys and the payload's reveal lists (SP7b spec §4.1, D21; rulings P21-P23): `meshColumnPayload` with a
 * MESH request's `revealDone` over a hand-built 3 × 3 of columns (−1 … 1 on each axis) whose centre K holds Task 11's
 * straight fall (the spring at (7, 100, 8), its outlet east, above a stone plane at y 89), settled by D's own two-phase
 * settle and its table written by `setRevealTable`:
 * - all done (0x1FF), or the fall's offset 4 done: the payload is byte-identical to the one without tables, and lists
 *   nothing;
 * - nothing done: the falling column's sides are one quad per block per side (35, the landing without a strip, P21), no
 *   listed quad merges across two arrivals, each listed (row, q) names the quad on its voxel's face, the lists are
 *   grouped by row and sorted by show key, and `revealVoxels`, `revealMax` and `revealLinks` carry K's table;
 * - a lava fall in one section: its listed quads come after the terrain quads `meshSolid` put in the opaque row;
 * - a table entry whose voxel a diff dried emits nothing; `payloadProblem` refuses an unsorted list and a quad past its
 *   row;
 * - the worker's MESH job: the message's `revealDone` reaches the payload, whose twelve buffers round-trip through the
 *   reply guard and `payloadOfMeshResult`.
 */
import { describe, expect, test } from 'vitest';
import { MIN_Y, REVEAL_ALWAYS, REVEAL_NEVER } from '../../src/core/constants';
import { DEFAULTS } from '../../src/core/params/defaults';
import { MEDIUM as MEDIUM_PRESET } from '../../src/core/params/graphicsPresets';
import { revealEntryHop, revealEntryIndex, revealEntryOffset } from '../../src/core/revealEntry';
import { arrivalTable, createRevealOut, createRevealScratch, findSprings, packRevealWords } from '../../src/gen/fluids/reveal';
import { createSettleScratch, settleWindow, type SettleSource } from '../../src/gen/fluids/settle';
import { meshBoxes } from '../../src/mesh/boxes';
import { createMeshBuilder } from '../../src/mesh/builder';
import {
  createMeshScratch, MESH_PASS_OPAQUE, MESH_PASS_TRANSLUCENT, meshColumnPayload, payloadProblem, ROW_INTS, type ColumnMeshPayload,
} from '../../src/mesh/column';
import { LAVA_LAYER, meshSolid, type MeshOptions } from '../../src/mesh/greedy';
import { unpackFluid, unpackSolid } from '../../src/mesh/packing';
import { FLUID_LAVA, FLUID_WATER, fluidType, LAVA_SOURCE, NO_FLUID, WATER_SOURCE } from '../../src/world/blocks/fluid';
import { AIR, FLUID_MODE, STONE } from '../../src/world/blocks/index';
import { FACE_EAST, FACE_NORTH, FACE_SOUTH, FACE_WEST } from '../../src/world/blocks/kinds';
import { SECTIONS } from '../../src/world/store/columnTable';
import { copyPaddedSection, createPaddedSection } from '../../src/world/store/padded';
import { createStore, type VoxelStore } from '../../src/world/store/store';
import { parseFromWorker, payloadOfMeshResult, type MeshColumnResultMsg } from '../../src/workers/protocol';
import { createTaskHandler } from '../../src/workers/taskHandler';

const MiB = 1 << 20;
const MEDIUM: MeshOptions = { ao: true, smoothLight: true };
/** The settle's window (as Task 11's tests), and K's box. */
const X0 = -40;
const X1 = 56;
const W = X1 - X0;
const K = Int32Array.of(0, 0, 16, 16);
const keyOf = (x: number, y: number, z: number): number => ((y - MIN_Y) * W + (z - X0)) * W + (x - X0);
const at = (x: number, y: number, z: number): string => `${x},${y},${z}`;
/** The fall's spring column is K: offset (0 + 1) + 3·(0 + 1). */
const OFFSET = 4;
const ALL_DONE = 0x1FF;

interface Cell { block: number; fluid: number }

/** A hand-built proto: `base(x, y, z)` everywhere with no fluid, then the set cells (Task 11's fixtures). */
class Hand {
  readonly cells = new Map<number, Cell>();
  readonly base: (x: number, y: number, z: number) => number;
  constructor(base: (x: number, y: number, z: number) => number) { this.base = base; }
  set(x: number, y: number, z: number, block: number, fluid = NO_FLUID): this {
    this.cells.set(keyOf(x, y, z), { block, fluid });
    return this;
  }
  /** A spring of `fluid` at (x, y, z), its outlet toward (dx, dz): stone above, below and on its three other sides. */
  spring(x: number, y: number, z: number, dx: number, dz: number, fluid: number): this {
    this.set(x, y, z, AIR, fluid).set(x, y + 1, z, STONE).set(x, y - 1, z, STONE);
    for (const [sx, sz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) if (sx !== dx || sz !== dz) this.set(x + sx, y, z + sz, STONE);
    return this;
  }
  get src(): SettleSource {
    const cells = this.cells;
    const base = this.base;
    return {
      x0: X0, z0: X0, x1: X1, z1: X1,
      block: (x, y, z) => cells.get(keyOf(x, y, z))?.block ?? base(x, y, z),
      fluid: (x, y, z) => cells.get(keyOf(x, y, z))?.fluid ?? NO_FLUID,
      cave: () => 0,
    };
  }
  seeds(): Int32Array {
    return Int32Array.from([...this.cells].filter(([, c]) => c.fluid !== NO_FLUID).map(([k]) => k)).sort();
  }
}

/** Stone at y ≤ `top`, air above. */
const plane = (top: number) => (_x: number, y: number): number => (y <= top ? STONE : AIR);
/** Task 11's straight fall: a spring at (7, 100, 8) of K, its outlet east, above a stone plane at y 89. */
const straightFall = (): Hand => new Hand(plane(89)).spring(7, 100, 8, 1, 0, WATER_SOURCE);
/** A lava fall inside section 9 (y 80 … 95): a lava spring at (7, 92, 8), its outlet east, above a stone plane at y 83. */
const lavaFall = (): Hand => new Hand(plane(83)).spring(7, 92, 8, 1, 0, LAVA_SOURCE);

/** D's two-phase settle over K and K's reveal table (`findSprings`, `settleWindow`, `arrivalTable`, `packRevealWords`). */
function settled(h: Hand): { bytes: Map<number, number>; words: Uint32Array } {
  const src = h.src;
  const seeds = h.seeds();
  const found = new Int32Array(16);
  const springs = found.slice(0, findSprings(src, seeds, seeds.length, found));
  expect(springs.length).toBe(1);
  const bytes = new Map<number, number>();
  const fk: number[] = [];
  const ft: number[] = [];
  settleWindow(src, seeds, seeds.length, K, { set: (x, y, z, byte) => bytes.set(keyOf(x, y, z), byte) }, createSettleScratch(), () => false,
    FLUID_MODE, springs, springs.length, { flow: (x, y, z, type) => { fk.push(keyOf(x, y, z)); ft.push(type); } });
  const out = createRevealOut();
  arrivalTable(src, springs, springs.length, K, Int32Array.from(fk), Uint8Array.from(ft), fk.length, out, createRevealScratch());
  const words = new Uint32Array(3 + out.count);
  packRevealWords(out, words);
  return { bytes, words };
}

/**
 * The 3 × 3 as Published final sets (light 0xF0): the hand's blocks, its fluid with the settled bytes over it (the
 * voxels in `dry` without fluid, as a diff would leave them), and K's table `words` when given.
 */
function storeOf(h: Hand, bytes: Map<number, number>, words: Uint32Array | null, dry: ReadonlySet<string> = new Set(), shared = false): VoxelStore {
  const s = createStore({ shared, maxBlockBytes: 32 * MiB, maxByteBytes: 32 * MiB });
  const blocks = new Uint16Array(4096);
  const fluid = new Uint8Array(4096);
  const light = new Uint8Array(4096).fill(0xF0);
  for (let cz = -1; cz <= 1; cz++) {
    for (let cx = -1; cx <= 1; cx++) {
      const w = s.claimColumn(cx, cz, 0);
      for (let sy = 0; sy < SECTIONS; sy++) {
        for (let i = 0; i < 4096; i++) {
          const x = 16 * cx + (i & 15);
          const y = MIN_Y + 16 * sy + (i >> 8);
          const z = 16 * cz + ((i >> 4) & 15);
          const k = keyOf(x, y, z);
          const c = h.cells.get(k);
          blocks[i] = c?.block ?? h.base(x, y, z);
          fluid[i] = dry.has(at(x, y, z)) ? NO_FLUID : bytes.get(k) ?? c?.fluid ?? NO_FLUID;
        }
        w.setFinal(sy, blocks, light, fluid);
      }
      if (cx === 0 && cz === 0 && words !== null) w.setRevealTable(words);
      w.commit(3);
    }
  }
  return s;
}

/** The payload's twelve arrays as bytes, for byte-for-byte comparisons. */
const bytesOf = (p: ColumnMeshPayload): Uint8Array[] =>
  [p.versions, p.connectivity, p.position, p.data, p.index, p.rows, p.spheres, p.reveal, p.revealOrder, p.revealVoxels, p.revealMax, p.revealLinks]
    .map((a) => new Uint8Array(a.buffer, a.byteOffset, a.byteLength));

/** K's table as voxel → reveal key ((offset << 12) | hop). */
function keysOf(words: Uint32Array): Map<string, number> {
  const m = new Map<string, number>();
  for (let i = 3; i < words.length; i++) {
    const e = words[i]!;
    const index = revealEntryIndex(e);
    m.set(at(index & 15, (index >> 8) + MIN_Y, (index >> 4) & 15), (revealEntryOffset(e) << 12) | revealEntryHop(e));
  }
  return m;
}

/** A listed quad read back from the payload: its row's section and pass, its face, its four vertices and the voxels it covers. */
interface Listed {
  readonly k: number;
  readonly row: number;
  readonly q: number;
  readonly sy: number;
  readonly pass: number;
  readonly show: number;
  readonly hide: number;
  readonly face: number;
  /** The six indices' distinct vertices (row-relative) and their world positions (blocks, full height). */
  readonly verts: number[];
  readonly corners: Array<[number, number, number]>;
  readonly vertexCount: number;
  /** The voxels whose face it is ("x,y,z"). */
  readonly voxels: string[];
}

/** The face's normal axis (0 x, 1 y, 2 z) and sign, in `mesh/faces.ts`' face order (N −z, E +x, S +z, W −x, up, down). */
const AXIS = [2, 0, 2, 0, 1, 1] as const;
const SIGN = [-1, 1, 1, -1, 1, -1] as const;

function listedOf(p: ColumnMeshPayload): Listed[] {
  const out: Listed[] = [];
  for (let k = 0; 2 * k < p.reveal.length; k++) {
    const row = p.reveal[2 * k]! >>> 16;
    const q = p.reveal[2 * k]! & 0xffff;
    const o = row * ROW_INTS;
    const [sy, pass, vertexStart, vertexCount, indexStart] = [p.rows[o]!, p.rows[o + 1]!, p.rows[o + 2]!, p.rows[o + 3]!, p.rows[o + 4]!];
    const verts = [...new Set(p.index.subarray(indexStart + 6 * q, indexStart + 6 * q + 6))];
    const corners = verts.map((v): [number, number, number] => {
      const a = 4 * (vertexStart + v);
      return [16 * p.cx + p.position[a]! / 8, MIN_Y + 16 * sy + p.position[a + 1]! / 8, 16 * p.cz + p.position[a + 2]! / 8];
    });
    const word = p.data[vertexStart + verts[0]!]!;
    const face = pass === MESH_PASS_TRANSLUCENT ? unpackFluid(word).face : unpackSolid(word).face;
    // The covered voxels: along the normal the voxel inside the plane; across it the quad's cells (a strip, all four
    // positions at its voxel's top, covers the cell below).
    const lo = [0, 1, 2].map((a) => Math.min(...corners.map((c) => c[a]!)));
    const hi = [0, 1, 2].map((a) => Math.max(...corners.map((c) => c[a]!)));
    const range = (a: number): number[] => {
      if (a === AXIS[face]) return [SIGN[face] > 0 ? lo[a]! - 1 : lo[a]!];
      if (hi[a] === lo[a]) return [hi[a]! - 1];
      return Array.from({ length: hi[a]! - lo[a]! }, (_, i) => lo[a]! + i);
    };
    const voxels: string[] = [];
    for (const x of range(0)) for (const y of range(1)) for (const z of range(2)) voxels.push(at(x, y, z));
    out.push({ k, row, q, sy, pass, show: p.reveal[2 * k + 1]! >>> 16, hide: p.reveal[2 * k + 1]! & 0xffff, face, verts, corners, vertexCount, voxels });
  }
  return out;
}

/** The straight fall settled once: the store with K's table (its link words set to test values), and one without. */
const FALL = settled(straightFall());
const LINKS = [0x21, 0x9];
const FALL_WORDS = Uint32Array.from(FALL.words, (w, i) => (i === 1 || i === 2 ? LINKS[i - 1]! : w));
const FALL_KEYS = keysOf(FALL.words);
const withTable = storeOf(straightFall(), FALL.bytes, FALL_WORDS);
const withoutTable = storeOf(straightFall(), FALL.bytes, null);
const mesh = (s: VoxelStore, revealDone?: number): ColumnMeshPayload => meshColumnPayload(s.neighborhood(0, 0), createMeshScratch(), MEDIUM, revealDone);

describe('the reveal keys and the payload\'s reveal lists (SP7b spec §4.1, D21)', () => {
  test('the fixture: K\'s table is Task 11\'s straight fall (the outlet hop 1, the fall 1 + k, the landing 11, the spill 11 + d ≤ 18), all offset 4', () => {
    expect(FALL_KEYS.size).toBe(1 + 9 + 113);
    expect(FALL_KEYS.get(at(8, 100, 8))).toBe((OFFSET << 12) | 1);
    for (let y = 91; y <= 99; y++) expect(FALL_KEYS.get(at(8, y, 8))).toBe((OFFSET << 12) | (1 + 100 - y));
    expect(FALL_KEYS.get(at(8, 90, 8))).toBe((OFFSET << 12) | 11);
    expect(FALL_KEYS.get(at(15, 90, 8))).toBe((OFFSET << 12) | 18);
    expect([FALL.words[1], FALL.words[2]]).toEqual([0, 0]);
  });

  test('revealDone 0x1FF: the payload equals the one without tables byte for byte, and lists nothing', () => {
    const p = mesh(withTable, ALL_DONE);
    expect(bytesOf(p)).toEqual(bytesOf(mesh(withoutTable)));
    expect(bytesOf(mesh(withTable))).toEqual(bytesOf(p));
    expect([p.reveal.length, p.revealOrder.length, p.revealVoxels.length, p.revealMax.length, p.revealLinks.length]).toEqual([0, 0, 0, 0, 0]);
    expect(payloadProblem(p)).toBeNull();
  });

  test('done bit 4 set: nothing of offset 4 is listed and the column merges as today (byte-identical to all done)', () => {
    expect(bytesOf(mesh(withTable, 1 << OFFSET))).toEqual(bytesOf(mesh(withTable, ALL_DONE)));
    // Any other offset not done changes nothing either: K's table lists only offset 4.
    expect(bytesOf(mesh(withTable, ALL_DONE & ~1))).toEqual(bytesOf(mesh(withTable, ALL_DONE)));
  });

  describe('revealDone 0', () => {
    const p = mesh(withTable, 0);
    const listed = listedOf(p);

    test('payloadProblem is null and the payload lists quads', () => {
      expect(payloadProblem(p)).toBeNull();
      expect(listed.length).toBeGreaterThan(0);
    });

    test('the falling column\'s sides: one quad per block per side, 35 for (8, 91 … 99, 8) (the west face of (8, 99, 8) is against the stone under the spring), each within one voxel, hide REVEAL_NEVER; the landing has no strip (rulings P21)', () => {
      const sides = listed.filter((l) => l.face < 4 && l.voxels.some((v) => /^8,(9[1-9]),8$/.test(v)));
      expect(sides).toHaveLength(35);
      for (const l of sides) {
        expect(l.voxels, `quad ${l.k}`).toHaveLength(1);
        const [, y] = l.voxels[0]!.split(',').map(Number) as [number, number, number];
        expect(l.show).toBe((OFFSET << 12) | (1 + 100 - y));
        expect(l.hide).toBe(REVEAL_NEVER);
        expect(l.pass).toBe(MESH_PASS_TRANSLUCENT);
      }
      for (let y = 91; y <= 99; y++) {
        const faces = sides.filter((l) => l.voxels[0] === at(8, y, 8)).map((l) => l.face).sort();
        expect(faces, `y ${y}`).toEqual(y === 99 ? [FACE_NORTH, FACE_EAST, FACE_SOUTH] : [FACE_NORTH, FACE_EAST, FACE_SOUTH, FACE_WEST]);
      }
      expect(listed.filter((l) => l.face < 4 && l.voxels.includes(at(8, 90, 8)))).toEqual([]);
    });

    test('no listed quad merges across two arrivals: every voxel a listed quad covers holds that quad\'s key (the spill\'s flat tops of one hop merge only among themselves)', () => {
      for (const l of listed) {
        for (const v of l.voxels) expect(FALL_KEYS.get(v), `quad ${l.k} at ${v}`).toBe(l.show);
      }
      // The falling column's quads each lie within one voxel.
      for (const l of listed.filter((q) => q.voxels.some((v) => /^8,(9[1-9]|100),8$/.test(v)))) expect(l.voxels, `quad ${l.k}`).toHaveLength(1);
    });

    test('each listed (row, q): the six indices at the row\'s indexStart + 6q name 4 distinct vertices of the row, on the plane of the listed voxel\'s face, the voxel holding water', () => {
      for (const l of listed) {
        expect(l.verts, `quad ${l.k}`).toHaveLength(4);
        for (const v of l.verts) expect(v).toBeLessThan(l.vertexCount);
        const a = AXIS[l.face]!;
        const [vx, vy, vz] = l.voxels[0]!.split(',').map(Number) as [number, number, number];
        const plane = [vx, vy, vz][a]! + (SIGN[l.face]! > 0 ? 1 : 0);
        for (const c of l.corners) expect(c[a], `quad ${l.k}`).toBe(plane);
        for (const v of l.voxels) {
          const [x, y, z] = v.split(',').map(Number) as [number, number, number];
          expect(fluidType(withTable.final(0, 0)!.fluid(x, y, z)), v).toBe(FLUID_WATER);
        }
      }
    });

    test('`reveal` is grouped by row ascending, each row sorted by show key (REVEAL_ALWAYS last); `revealOrder` is each row\'s hide order (all REVEAL_NEVER: the identity)', () => {
      for (let k = 1; k < listed.length; k++) {
        const [a, b] = [listed[k - 1]!, listed[k]!];
        expect(b.row).toBeGreaterThanOrEqual(a.row);
        if (b.row === a.row) expect(b.show).toBeGreaterThanOrEqual(a.show);
      }
      expect(listed.every((l) => l.show !== REVEAL_ALWAYS)).toBe(true);
      let start = 0;
      for (let k = 1; k <= listed.length; k++) {
        if (k < listed.length && listed[k]!.row === listed[start]!.row) continue;
        expect([...p.revealOrder.subarray(start, k)]).toEqual(Array.from({ length: k - start }, (_, i) => i));
        start = k;
      }
      // The sections 9 (y 80 … 95) and 10 (y 96 … 111) hold the fall, both in their translucent rows.
      expect([...new Set(listed.map((l) => `${l.sy}:${l.pass}`))].sort()).toEqual(['10:2', '9:2']);
    });

    test('`revealVoxels` equals K\'s entries (offset 4, not done); `revealMax[2·4]` is 18 (the deepest water hop), `revealMax[2·4 + 1]` 0, every other offset 0; `revealLinks` equals the slot\'s words 1-2', () => {
      expect([...p.revealVoxels]).toEqual([...FALL.words.subarray(3)]);
      const max = new Array<number>(18).fill(0);
      max[2 * OFFSET] = 18;
      expect([...p.revealMax]).toEqual(max);
      expect([...p.revealLinks]).toEqual(LINKS);
    });

    test('payloadProblem refuses an unsorted list, a listed quad past its row, a row past the rows and a hide order that is no permutation', () => {
      const k = listed.findIndex((l, i) => i > 0 && l.row === listed[i - 1]!.row && l.show !== listed[i - 1]!.show);
      expect(k).toBeGreaterThan(0);
      const unsorted = p.reveal.slice();
      [unsorted[2 * k - 1], unsorted[2 * k + 1]] = [unsorted[2 * k + 1]!, unsorted[2 * k - 1]!];
      expect(payloadProblem({ ...p, reveal: unsorted })).toMatch(/^reveal entry \d+: show key/);
      const past = p.reveal.slice();
      const first = listed[0]!;
      past[0] = (first.row << 16 | (p.rows[first.row * ROW_INTS + 5]! / 6)) >>> 0;
      expect(payloadProblem({ ...p, reveal: past })).toMatch(/^reveal entry 0: quad \d+ is past row \d+'s \d+ quads/);
      const beyond = p.reveal.slice();
      for (let i = 0; i < beyond.length; i += 2) beyond[i] = (p.rows.length / ROW_INTS << 16) >>> 0;
      expect(payloadProblem({ ...p, reveal: beyond })).toMatch(/is not below the \d+ rows/);
      const order = p.revealOrder.slice();
      order[1] = order[0]!;
      expect(payloadProblem({ ...p, revealOrder: order })).toMatch(/^revealOrder of row \d+ is not a permutation/);
      // rulings P23: revealMax 18 and revealLinks 2 while anything is listed, both empty otherwise.
      expect(payloadProblem({ ...p, revealMax: p.revealMax.slice(1) })).toMatch(/^revealMax has 17 values, expected 18/);
      expect(payloadProblem({ ...p, revealLinks: new Uint32Array(0) })).toMatch(/^revealLinks has 0 values, expected 2/);
      expect(payloadProblem({ ...mesh(withTable), revealMax: new Uint16Array(18) })).toMatch(/^revealMax has 18 values, expected 0/);
    });
  });

  test('an entry whose voxel a diff dried emits no quad (its entry still in `revealVoxels`)', () => {
    const dried = storeOf(straightFall(), FALL.bytes, FALL_WORDS, new Set([at(15, 90, 8)]));
    const p = mesh(dried, 0);
    expect(payloadProblem(p)).toBeNull();
    const listed = listedOf(p);
    expect(listed.length).toBeGreaterThan(0);
    expect(listed.filter((l) => l.voxels.includes(at(15, 90, 8)))).toEqual([]);
    expect(listedOf(mesh(withTable, 0)).filter((l) => l.voxels.includes(at(15, 90, 8))).length).toBeGreaterThan(0);
    expect([...p.revealVoxels]).toEqual([...FALL.words.subarray(3)]);
  });

  test('the worker\'s MESH job with revealDone 0: the reply passes the guard and its buffers rebuild the payload meshColumnPayload gives with the handler\'s Medium options; without revealDone, all done', () => {
    const s = storeOf(straightFall(), FALL.bytes, FALL_WORDS, new Set(), true);
    const h = createTaskHandler();
    expect(h.handle({ type: 'attach', handles: s.handles(), thread: 1 }).msg).toEqual({ type: 'attached' });
    expect(h.handle({ type: 'configure', epoch: 0, seedText: '42', params: DEFAULTS, epochs: null }).msg.type).toBe('ready');
    const job = { type: 'meshColumn', jobId: 7, epoch: 0, scope: 0, cx: 0, cz: 0 };
    for (const revealDone of [0, undefined]) {
      const r = h.handle(revealDone === undefined ? job : { ...job, revealDone });
      expect(r.transfer).toHaveLength(12);
      const m = parseFromWorker(r.msg);
      expect(m !== null && !('bad' in m) && m.type === 'meshColumnResult').toBe(true);
      const p = payloadOfMeshResult(m as MeshColumnResultMsg);
      const direct = meshColumnPayload(s.neighborhood(0, 0), createMeshScratch(), { ao: MEDIUM_PRESET.ao, smoothLight: MEDIUM_PRESET.smoothLight }, revealDone);
      expect(bytesOf(p)).toEqual(bytesOf(direct));
      expect(p.reveal.length > 0).toBe(revealDone === 0);
    }
  });

  test('lava: a lava fall beside stone in one section: the opaque row\'s listed quads (LAVA_LAYER) have q ≥ the terrain quads meshSolid emitted first; revealMax holds its lava hops', () => {
    const lava = settled(lavaFall());
    const s = storeOf(lavaFall(), lava.bytes, lava.words);
    const p = mesh(s, 0);
    expect(payloadProblem(p)).toBeNull();
    const listed = listedOf(p);
    expect(listed.length).toBeGreaterThan(0);
    expect(new Set(listed.map((l) => `${l.sy}:${l.pass}`))).toEqual(new Set([`9:${MESH_PASS_OPAQUE}`]));
    // The terrain quads of section 9's opaque pass, meshed by hand as the payload does before the fluid.
    const padded = createPaddedSection();
    copyPaddedSection(s.neighborhood(0, 0), 9, padded);
    const b = createMeshBuilder();
    meshSolid(padded, MEDIUM, b);
    meshBoxes(padded, MEDIUM, b);
    const terrain = b.quads(0);
    expect(terrain).toBeGreaterThan(0);
    const row = listed[0]!.row;
    const vertexStart = p.rows[row * ROW_INTS + 2]!;
    const lavaKeys = keysOf(lava.words);
    for (const l of listed) {
      expect(l.q, `quad ${l.k}`).toBeGreaterThanOrEqual(terrain);
      expect(unpackSolid(p.data[vertexStart + l.verts[0]!]!).layer).toBe(LAVA_LAYER);
      for (const v of l.voxels) {
        expect(lavaKeys.get(v), v).toBe(l.show);
        const [x, y, z] = v.split(',').map(Number) as [number, number, number];
        expect(fluidType(s.final(0, 0)!.fluid(x, y, z))).toBe(FLUID_LAVA);
      }
    }
    // The outlet hop 1, the fall y 91 … 85 hops 2 … 8, the landing (8, 84, 8) 9, the spill 9 + d (d ≤ 3): 12 the deepest.
    const max = new Array<number>(18).fill(0);
    max[2 * OFFSET + 1] = 12;
    expect([...p.revealMax]).toEqual(max);
    expect(Math.max(...[...lavaKeys.values()].map((key) => key & 0xfff))).toBe(12);
  });
});
