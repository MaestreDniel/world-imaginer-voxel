/**
 * The reveal keys and the payload's reveal lists (SP7b spec §4.1, D21; rulings P21-P23): `meshColumnPayload` with a
 * MESH request's `revealDone` over a hand-built 3 × 3 of columns (−1 … 1 on each axis) whose centre K holds Task 11's
 * straight fall (the spring at (7, 100, 8), its outlet east, above a stone plane at y 89), settled by D's own two-phase
 * settle and its table written by `setRevealTable`:
 * - all done (0x1FF), or the fall's offset 4 done: the payload is byte-identical to the one without tables, and lists
 *   nothing;
 * - nothing done: the falling column's sides are one quad per block per side (35; the landing has no strip, only its four
 *   caps, P21), no listed quad merges across two arrivals, each listed (row, q) names the quad on its voxel's face, the
 *   lists are grouped by row and sorted by show key, and `revealVoxels`, `revealMax` and `revealLinks` carry K's table;
 * - a lava fall in one section: its listed quads come after the terrain quads `meshSolid` put in the opaque row;
 * - a table entry whose voxel a diff dried emits nothing; `payloadProblem` refuses an unsorted list and a quad past its
 *   row;
 * - the worker's MESH job: the message's `revealDone` reaches the payload, whose twelve buffers round-trip through the
 *   reply guard and `payloadOfMeshResult`.
 * Task 15 (SP7b spec §4.2, D9, D30; rulings P21, P29): the front caps of each pair kind (the straight fall's down caps,
 * the landing's and the spill's side caps, a standing pool's up cap under a fall, two offsets meeting), a strip with its
 * cap cut below it on a synthetic falling voxel, a full-height cap and no strip beside a source drawn full by the same
 * fluid above or by a stone ceiling (Task 22's ceiling-full, SP7b spec §9.2: the spring under its rock too); the cutout
 * faces kept beside a listed fluid voxel (glass and a box state, inside the column and across its +x border); and
 * `revealFinalFaces` against `bruteFaces` (`F4.endFaces`). Task 23 (SP7b spec §9.3, D12): sloped tops of different
 * hops never merge, and sloped tops of one key merge (L1a and L1b) into one listed quad.
 */
import { describe, expect, test } from 'vitest';
import { MIN_Y, REVEAL_ALWAYS, REVEAL_NEVER } from '../../src/core/constants';
import { DEFAULTS } from '../../src/core/params/defaults';
import { MEDIUM as MEDIUM_PRESET } from '../../src/core/params/graphicsPresets';
import { packRevealEntry, revealEntryHop, revealEntryIndex, revealEntryOffset, revealPairBit } from '../../src/core/revealEntry';
import { arrivalTable, createRevealOut, createRevealScratch, findSprings, packRevealWords } from '../../src/gen/fluids/reveal';
import { createSettleScratch, settleWindow, type SettleSource } from '../../src/gen/fluids/settle';
import { meshBoxes } from '../../src/mesh/boxes';
import { createMeshBuilder } from '../../src/mesh/builder';
import {
  createMeshScratch, MESH_PASS_OPAQUE, MESH_PASS_TRANSLUCENT, meshColumnPayload, payloadProblem, ROW_INTS, type ColumnMeshPayload,
} from '../../src/mesh/column';
import { createRevealQuadList, meshFluid } from '../../src/mesh/fluid';
import { LAVA_LAYER, meshSolid, type MeshOptions } from '../../src/mesh/greedy';
import { unpackFluid, unpackSolid } from '../../src/mesh/packing';
import { FLUID_LAVA, FLUID_WATER, fluidType, hasFluid, LAVA_SOURCE, NO_FLUID, packFluid, WATER_SOURCE } from '../../src/world/blocks/fluid';
import { AIR, FLUID_MODE, GLASS, STONE, TORCH } from '../../src/world/blocks/index';
import { FACE_DOWN, FACE_EAST, FACE_NORTH, FACE_SOUTH, FACE_UP, FACE_WEST } from '../../src/world/blocks/kinds';
import { SECTIONS } from '../../src/world/store/columnTable';
import { copyPaddedSection, createPaddedSection, PAD_VOXELS, padIndex } from '../../src/world/store/padded';
import { createStore, type VoxelStore } from '../../src/world/store/store';
import { parseFromWorker, payloadOfMeshResult, type MeshColumnResultMsg } from '../../src/workers/protocol';
import { createTaskHandler } from '../../src/workers/taskHandler';
import { bruteFaces, meshFaceCounts, revealFinalFaces } from '../harness/refs';
import { regionView } from '../harness/regionView';
import { paddedFrom, quadsOf, type ReadQuad } from './fixtures/padded';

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

    test('the falling column\'s sides: one quad per block per side, 35 for (8, 91 … 99, 8) (the west face of (8, 99, 8) is against the stone under the spring), each within one voxel, hide REVEAL_NEVER; the landing\'s sides are its four caps (show 11, hide 12), no strip (rulings P21)', () => {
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
      const landing = listed.filter((l) => l.face < 4 && l.voxels.includes(at(8, 90, 8)));
      expect(landing.map((l) => l.face).sort()).toEqual([FACE_NORTH, FACE_EAST, FACE_SOUTH, FACE_WEST]);
      for (const l of landing) expect([l.show, l.hide]).toEqual([(OFFSET << 12) | 11, (OFFSET << 12) | 12]);
    });

    test('no listed quad merges across two arrivals: every voxel a listed quad covers holds that quad\'s key (the spill\'s flat tops of one hop merge only among themselves); caps are 1 × 1', () => {
      for (const l of listed.filter((q) => q.hide === REVEAL_NEVER)) {
        for (const v of l.voxels) expect(FALL_KEYS.get(v), `quad ${l.k} at ${v}`).toBe(l.show);
      }
      // The falling column's quads each lie within one voxel, and so does every cap.
      for (const l of listed.filter((q) => q.voxels.some((v) => /^8,(9[1-9]|100),8$/.test(v)))) expect(l.voxels, `quad ${l.k}`).toHaveLength(1);
      for (const l of listed.filter((q) => q.hide !== REVEAL_NEVER)) expect(l.voxels, `cap ${l.k}`).toHaveLength(1);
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

    test('`reveal` is grouped by row ascending, each row sorted by show key (the spring\'s cap, show REVEAL_ALWAYS, last in its row); `revealOrder` is each row\'s hide order, ties by position', () => {
      for (let k = 1; k < listed.length; k++) {
        const [a, b] = [listed[k - 1]!, listed[k]!];
        expect(b.row).toBeGreaterThanOrEqual(a.row);
        if (b.row === a.row) expect(b.show).toBeGreaterThanOrEqual(a.show);
      }
      const always = listed.filter((l) => l.show === REVEAL_ALWAYS);
      expect(always.map((l) => [l.voxels[0], l.face, l.hide])).toEqual([[at(7, 100, 8), FACE_EAST, (OFFSET << 12) | 1]]);
      expect(listed[always[0]!.k + 1]?.row ?? -1).not.toBe(always[0]!.row);
      let start = 0;
      for (let k = 1; k <= listed.length; k++) {
        if (k < listed.length && listed[k]!.row === listed[start]!.row) continue;
        const group = listed.slice(start, k);
        const byHide = group.map((l, i) => i).sort((a, b) => group[a]!.hide - group[b]!.hide || a - b);
        expect([...p.revealOrder.subarray(start, k)]).toEqual(byHide);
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
      // A cap (hide not REVEAL_NEVER) lies on its own voxel's face, which may be the spring's (unlisted).
      if (l.hide !== REVEAL_NEVER) continue;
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

/** The direction of each face (`mesh/faces.ts`' order: north −z, east +x, south +z, west −x, up, down). */
const DIRS: ReadonlyArray<readonly [number, number, number]> = [[0, 0, -1], [1, 0, 0], [0, 0, 1], [-1, 0, 0], [0, 1, 0], [0, -1, 0]];
/** The pair rule (spec §4.2): whether u (key `ku`) has a cap toward t (key `kt`), both of one fluid. */
const capRule = (ku: number, kt: number): boolean =>
  kt !== REVEAL_ALWAYS && ku !== kt && (ku === REVEAL_ALWAYS || ku >>> 12 !== kt >>> 12 || (ku & 0xfff) < (kt & 0xfff));
const keyOfHop = (hop: number, offset = OFFSET): number => (offset << 12) | hop;

/** Every quad of a payload row with its face, its world corners and each vertex's drop (water's `cornerDrop`, lava's `flags`). */
interface RowQuad { readonly q: number; readonly face: number; readonly corners: Array<[number, number, number]>; readonly drops: number[] }
function rowQuads(p: ColumnMeshPayload, row: number): RowQuad[] {
  const o = row * ROW_INTS;
  const [sy, pass, vertexStart, vertexCount] = [p.rows[o]!, p.rows[o + 1]!, p.rows[o + 2]!, p.rows[o + 3]!];
  const out: RowQuad[] = [];
  for (let q = 0; 4 * q < vertexCount; q++) {
    const corners: Array<[number, number, number]> = [];
    const drops: number[] = [];
    for (let k = 0; k < 4; k++) {
      const a = 4 * (vertexStart + 4 * q + k);
      corners.push([16 * p.cx + p.position[a]! / 8, MIN_Y + 16 * sy + p.position[a + 1]! / 8, 16 * p.cz + p.position[a + 2]! / 8]);
      const w = p.data[vertexStart + 4 * q + k]!;
      drops.push(pass === MESH_PASS_TRANSLUCENT ? unpackFluid(w).cornerDrop : unpackSolid(w).flags);
    }
    const w0 = p.data[vertexStart + 4 * q]!;
    out.push({ q, face: pass === MESH_PASS_TRANSLUCENT ? unpackFluid(w0).face : unpackSolid(w0).face, corners, drops });
  }
  return out;
}
/** A listed quad's vertices as `x,y,z` → drop. */
const dropsAt = (p: ColumnMeshPayload, l: Listed): Map<string, number> => {
  const q = rowQuads(p, l.row)[l.q]!;
  return new Map(q.corners.map((c, k) => [c.join(','), q.drops[k]!]));
};

/** A table's words from its entries [x, y, z, hop, offset] (column-local x, z) and its link pairs, sorted by index. */
function tableOf(entries: ReadonlyArray<readonly [number, number, number, number, number]>, links: ReadonlyArray<readonly [number, number]> = []): Uint32Array {
  const e = entries.map(([x, y, z, hop, offset]) => packRevealEntry((y - MIN_Y) * 256 + z * 16 + x, hop, offset)).sort((a, b) => (a & 0x1ffff) - (b & 0x1ffff));
  let lo = 0;
  let hi = 0;
  for (const [i, j] of links) {
    const bit = revealPairBit(i, j);
    if (bit < 32) lo = (lo | (1 << bit)) >>> 0;
    else hi |= 1 << (bit - 32);
  }
  return Uint32Array.of(e.length, lo, hi, ...e);
}

/**
 * A hand-built 3 × 3 of Published final sets around (0, 0), light 0xF0: `block(x, y, z)` (world), the fluid bytes of
 * `fluid` (`x,y,z` → byte, world) and the tables of `tables` (`cx,cz` → words).
 */
function handStore(block: (x: number, y: number, z: number) => number, fluid: ReadonlyMap<string, number>, tables: ReadonlyMap<string, Uint32Array>): VoxelStore {
  const s = createStore({ shared: false, maxBlockBytes: 32 * MiB, maxByteBytes: 32 * MiB });
  for (let cz = -1; cz <= 1; cz++) {
    for (let cx = -1; cx <= 1; cx++) {
      const w = s.claimColumn(cx, cz, 0);
      for (let sy = 0; sy < SECTIONS; sy++) {
        const blocks = new Uint16Array(4096);
        const bytes = new Uint8Array(4096);
        for (let i = 0; i < 4096; i++) {
          const [x, y, z] = [16 * cx + (i & 15), MIN_Y + 16 * sy + (i >> 8), 16 * cz + ((i >> 4) & 15)];
          blocks[i] = block(x, y, z);
          bytes[i] = fluid.get(at(x, y, z)) ?? NO_FLUID;
        }
        w.setFinal(sy, blocks, new Uint8Array(4096).fill(0xF0), bytes);
      }
      const t = tables.get(`${cx},${cz}`);
      if (t !== undefined) w.setRevealTable(t);
      w.commit(3);
    }
  }
  return s;
}

describe('front caps (SP7b spec §4.2, D9; rulings P21, P29)', () => {
  const p = mesh(withTable, 0);
  const listed = listedOf(p);
  const caps = listed.filter((l) => l.hide !== REVEAL_NEVER);
  const typeAt = (x: number, y: number, z: number): number => fluidType(withTable.final(Math.floor(x / 16), Math.floor(z / 16))!.fluid(x, y, z));

  test('the straight fall: every cap is one the pair rule names on K\'s voxels, and every such pair has its cap, 1 × 1 on u\'s face toward t (show key(u) or REVEAL_ALWAYS, hide key(t))', () => {
    const want: string[] = [];
    for (const [t, kt] of FALL_KEYS) {
      const [tx, ty, tz] = t.split(',').map(Number) as [number, number, number];
      DIRS.forEach(([dx, dy, dz], face) => {
        const [ux, uy, uz] = [tx - dx, ty - dy, tz - dz];
        if (ux < 0 || ux > 15 || uz < 0 || uz > 15 || typeAt(ux, uy, uz) !== FLUID_WATER) return;
        const ku = FALL_KEYS.get(at(ux, uy, uz)) ?? REVEAL_ALWAYS;
        if (capRule(ku, kt)) want.push(`${at(ux, uy, uz)}|${face}|${ku}|${kt}`);
      });
    }
    expect(want.length).toBeGreaterThan(100);
    expect(caps.map((l) => `${l.voxels.join(';')}|${l.face}|${l.show}|${l.hide}`).sort()).toEqual(want.sort());
    expect(payloadProblem(p)).toBeNull();
  });

  test('each falling voxel (and the outlet) has one cap, a down cap toward the voxel below: show hop(u), hide hop(u) + 1, its four drops 0', () => {
    for (let y = 91; y <= 100; y++) {
      const c = caps.filter((l) => l.voxels[0] === at(8, y, 8));
      expect(c.map((l) => [l.face, l.show, l.hide]), `y ${y}`).toEqual([[FACE_DOWN, keyOfHop(1 + 100 - y), keyOfHop(2 + 100 - y)]]);
      expect([...dropsAt(p, c[0]!).values()]).toEqual([0, 0, 0, 0]);
    }
  });

  test('the landing\'s four side caps (show 11, hide 12) are full height and no strip shares their faces; each spill voxel at hop m has its side caps toward its m + 1 neighbours', () => {
    const landing = caps.filter((l) => l.voxels[0] === at(8, 90, 8));
    expect(landing).toHaveLength(4);
    for (const l of landing) {
      expect(l.corners.map((c) => c[1]).sort()).toEqual([90, 90, 91, 91]);
      expect([...dropsAt(p, l).values()]).toEqual([0, 0, 0, 0]);
    }
    // The spill (y 90, the landing aside): each side cap steps one hop, and every (m, m + 1) side pair has one.
    const spill = caps.filter((l) => /^\d+,90,\d+$/.test(l.voxels[0]!) && l.voxels[0] !== at(8, 90, 8));
    for (const l of spill) {
      expect(l.face).toBeLessThan(4);
      expect(l.hide).toBe(l.show + 1);
    }
    let pairs = 0;
    for (const [v, kv] of FALL_KEYS) {
      const [x, y, z] = v.split(',').map(Number) as [number, number, number];
      if (y !== 90 || v === at(8, 90, 8)) continue;
      for (const [dx, , dz] of DIRS.slice(0, 4)) if (FALL_KEYS.get(at(x + dx, y, z + dz)) === kv + 1) pairs++;
    }
    expect(spill).toHaveLength(pairs);
  });

  test('the spring under its rock, drawn full (ceiling-full, SP7b spec §9.2; rulings P21): its cap toward the outlet (show REVEAL_ALWAYS, hide hop 1) is full height, no strip shares its face, the spring has no up face, and the outlet\'s top rises to the rock', () => {
    const cap = caps.find((l) => l.voxels[0] === at(7, 100, 8))!;
    expect([cap.face, cap.show, cap.hide]).toEqual([FACE_EAST, REVEAL_ALWAYS, keyOfHop(1)]);
    expect(cap.corners.map((c) => c[1]).sort()).toEqual([100, 100, 101, 101]);
    expect([...dropsAt(p, cap).values()]).toEqual([0, 0, 0, 0]);
    const row = rowQuads(p, cap.row);
    const within = (q: { corners: Array<[number, number, number]> }, x0: number, x1: number): boolean =>
      q.corners.every((c) => c[0] >= x0 && c[0] <= x1 && c[2] >= 8 && c[2] <= 9 && c[1] >= 100 && c[1] <= 101);
    // The cap is the only quad on the spring's east face (no strip: a corner beside a voxel drawn full is full) …
    expect(row.filter((q) => q.face === FACE_EAST && within(q, 8, 8))).toHaveLength(1);
    // … the spring's top is culled by the stone, and the outlet's top meets the stone's edge (drop 0 at x 8).
    expect(row.filter((q) => q.face === FACE_UP && within(q, 7, 8))).toEqual([]);
    const outletTop = listed.find((l) => l.voxels[0] === at(8, 100, 8) && l.face === FACE_UP)!;
    expect([dropsAt(p, outletTop).get('8,101,8'), dropsAt(p, outletTop).get('8,101,9')]).toEqual([0, 0]);
  });

  test('a standing pool under the fall: an up cap on the pool voxel the fall lands in (show REVEAL_ALWAYS, hide the landing\'s key, drops 0); the fall\'s lowest voxel has no down cap', () => {
    // Task 11's pool: proto sources at y 90, x 6 … 10, z 6 … 10, in a stone ring open on its west side.
    const h = straightFall();
    for (let x = 5; x <= 11; x++) for (let z = 5; z <= 11; z++) {
      if (x >= 6 && x <= 10 && z >= 6 && z <= 10) h.set(x, 90, z, AIR, WATER_SOURCE);
      else if (x !== 5 || z === 5 || z === 11) h.set(x, 90, z, STONE);
    }
    const pool = settled(h);
    const keys = keysOf(pool.words);
    expect(keys.has(at(8, 90, 8))).toBe(false);
    const landingKey = keys.get(at(8, 91, 8))!;
    expect(landingKey).toBe(keyOfHop(10));
    const q = mesh(storeOf(h, pool.bytes, pool.words), 0);
    expect(payloadProblem(q)).toBeNull();
    const qc = listedOf(q).filter((l) => l.hide !== REVEAL_NEVER);
    const up = qc.filter((l) => l.voxels[0] === at(8, 90, 8));
    expect(up.map((l) => [l.face, l.show, l.hide])).toEqual([[FACE_UP, REVEAL_ALWAYS, landingKey]]);
    expect([...dropsAt(q, up[0]!).values()]).toEqual([0, 0, 0, 0]);
    // Its other caps are sides toward the flow spreading over the pool at y 91.
    expect(qc.filter((l) => l.voxels[0] === at(8, 91, 8) && l.face === FACE_DOWN)).toEqual([]);
  });

  test('two flows of different offsets meeting: a cap in each direction at the meeting face, each hidden by the other\'s key; within each flow, caps toward the next hop only', () => {
    // At y 4 on stone (y ≤ 3) along z 8: K's own flow at x 4 … 7 (levels 1 … 4, hops 1 … 4, offset 4) and the east
    // spring column's at x 8 … 11 (levels 4 … 1, hops 4 … 1, offset 5), linked.
    const fluid = new Map<string, number>();
    const entries: Array<[number, number, number, number, number]> = [];
    for (let k = 1; k <= 4; k++) {
      fluid.set(at(3 + k, 4, 8), packFluid(FLUID_WATER, k));
      fluid.set(at(12 - k, 4, 8), packFluid(FLUID_WATER, k));
      entries.push([3 + k, 4, 8, k, 4], [12 - k, 4, 8, k, 5]);
    }
    const s = handStore((_x, y) => (y <= 3 ? STONE : AIR), fluid, new Map([['0,0', tableOf(entries, [[4, 5]])]]));
    const q = mesh(s, 0);
    expect(payloadProblem(q)).toBeNull();
    const c = listedOf(q).filter((l) => l.hide !== REVEAL_NEVER).map((l) => `${l.voxels[0]}|${l.face}|${l.show}|${l.hide}`).sort();
    expect(c).toEqual([
      `${at(4, 4, 8)}|${FACE_EAST}|${keyOfHop(1)}|${keyOfHop(2)}`, `${at(5, 4, 8)}|${FACE_EAST}|${keyOfHop(2)}|${keyOfHop(3)}`,
      `${at(6, 4, 8)}|${FACE_EAST}|${keyOfHop(3)}|${keyOfHop(4)}`,
      `${at(7, 4, 8)}|${FACE_EAST}|${keyOfHop(4)}|${keyOfHop(4, 5)}`, `${at(8, 4, 8)}|${FACE_WEST}|${keyOfHop(4, 5)}|${keyOfHop(4)}`,
      `${at(9, 4, 8)}|${FACE_WEST}|${keyOfHop(3, 5)}|${keyOfHop(4, 5)}`, `${at(10, 4, 8)}|${FACE_WEST}|${keyOfHop(2, 5)}|${keyOfHop(3, 5)}`,
      `${at(11, 4, 8)}|${FACE_WEST}|${keyOfHop(1, 5)}|${keyOfHop(2, 5)}`,
    ].sort());
    expect([...q.revealLinks]).toEqual([1 << revealPairBit(4, 5), 0]);
  });

  /** meshFluid on a hand-built padded section with reveal keys: the translucent quads and the listed ones (quad, show, hide). */
  function meshKeyed(p: ReturnType<typeof paddedFrom>, keyed: ReadonlyMap<number, number>): { quads: ReadQuad[]; listed: Array<{ quad: ReadQuad; show: number; hide: number }> } {
    const keys = new Uint16Array(PAD_VOXELS).fill(REVEAL_ALWAYS);
    for (const [i, k] of keyed) keys[i] = k;
    const list = createRevealQuadList();
    const b = createMeshBuilder();
    const depth = new Uint8Array(4096);
    for (let y = 0; y < 16; y++) for (let z = 0; z < 16; z++) for (let x = 0; x < 16; x++) depth[(y << 8) | (z << 4) | x] = hasFluid(p.fluid[padIndex(x, y, z)]!) ? 1 : 0;
    meshFluid(p, depth, b, undefined, 0, { keys, list });
    const quads = quadsOf(b.view(2));
    return { quads, listed: Array.from({ length: list.n }, (_, n) => ({ quad: quads[list.quad[n]!]!, show: list.show[n]!, hide: list.hide[n]! })) };
  }
  /** The quads whose face is east and whose plane is x = 9 at y 4 (positions in eighths): the unit face 8,4,8 east. */
  const onEast = (quads: readonly ReadQuad[]): ReadQuad[] =>
    quads.filter((q) => unpackFluid(q.words[0]!).face === FACE_EAST && q.corners.every((c) => c[0] === 72 && c[1] >= 32 && c[1] <= 40));
  /**
   * Two voxels at y 4 on a stone floor, (8, 4, 8) holding `a` and (9, 4, 8) holding `b`, the fluid `above` and the block
   * `ceiling` at (8, 5, 8).
   */
  const pair = (a: number, b: number, above = NO_FLUID, ceiling = AIR) => paddedFrom((x, y, z) => (y <= 3 ? STONE : x === 8 && y === 5 && z === 8 ? ceiling : AIR), () => 0xF0,
    (x, y, z) => (z !== 8 ? NO_FLUID : y === 4 ? (x === 8 ? a : x === 9 ? b : NO_FLUID) : y === 5 && x === 8 ? above : NO_FLUID));

  test('strip + cap: a falling voxel with no water above beside a lower listed voxel keeps its strip (listed with u, never hidden) and gets a cap from its bottom up to the strip\'s bottom vertices, never overlapping it', () => {
    // meshFluid.test.ts' strip case (the fall's corners at drop 2 on the shared edge), keyed: u hop 3, t hop 4.
    const { listed } = meshKeyed(pair(packFluid(FLUID_WATER, 0, true), packFluid(FLUID_WATER, 3)), new Map([[padIndex(8, 4, 8), keyOfHop(3)], [padIndex(9, 4, 8), keyOfHop(4)]]));
    const east = listed.filter((l) => onEast([l.quad]).length === 1);
    expect(east).toHaveLength(2);
    const strip = east.find((l) => l.quad.corners.every((c) => c[1] === 40))!;
    const cap = east.find((l) => l !== strip)!;
    expect([strip.show, strip.hide]).toEqual([keyOfHop(3), REVEAL_NEVER]);
    expect([cap.show, cap.hide]).toEqual([keyOfHop(3), keyOfHop(4)]);
    const drop = (q: ReadQuad, k: number): number => unpackFluid(q.words[k]!).cornerDrop;
    // Drawn heights in 1/72 block: 9·(position in eighths) − 8·drop. At each xz corner the cap's top meets the strip's bottom.
    for (const z of [64, 72]) {
      const sk = [0, 1, 2, 3].filter((k) => strip.quad.corners[k]![2] === z);
      const ck = [0, 1, 2, 3].filter((k) => cap.quad.corners[k]![2] === z);
      const stripBottom = Math.min(...sk.map((k) => 9 * strip.quad.corners[k]![1] - 8 * drop(strip.quad, k)));
      const capTop = Math.max(...ck.map((k) => 9 * cap.quad.corners[k]![1] - 8 * drop(cap.quad, k)));
      const capBottom = Math.min(...ck.map((k) => 9 * cap.quad.corners[k]![1] - 8 * drop(cap.quad, k)));
      expect(capTop, `z ${z / 8}`).toBe(stripBottom);
      expect(capBottom).toBe(9 * 32);
      expect(stripBottom).toBe(9 * 40 - 8 * 2);
    }
  });

  test.each([
    ['the same fluid above', WATER_SOURCE, AIR],
    ['a stone ceiling (the outlet under ceiling-full, SP7b spec §9.2)', NO_FLUID, STONE],
  ])('a source drawn full by %s beside a lower listed voxel: one full-height cap, no strip (rulings P21)', (_name, above, ceiling) => {
    const { quads, listed } = meshKeyed(pair(WATER_SOURCE, packFluid(FLUID_WATER, 1), above, ceiling), new Map([[padIndex(9, 4, 8), keyOfHop(1)]]));
    const east = onEast(quads);
    expect(east).toHaveLength(1);
    const cap = listed.find((l) => l.quad === east[0])!;
    expect([cap.show, cap.hide]).toEqual([REVEAL_ALWAYS, keyOfHop(1)]);
    expect(east[0]!.corners.map((c) => c[1]).sort()).toEqual([32, 32, 40, 40]);
    expect(east[0]!.words.map((w) => unpackFluid(w).cornerDrop)).toEqual([0, 0, 0, 0]);
  });

  /**
   * L1's fixtures (SP7b spec §9.3; meshFluid.test.ts'): at y 4 on a stone floor, stone around, `rows[r][c]` the voxel
   * (x0 + c, 4, z0 + r), '#' stone, 'S' a water source, '1' … '7' water of that level. The valley from (7, 7): level-3
   * rows z 8 and 9 two wide, (8, 4, 8) and (9, 4, 8) each sloped (1, 1, 4, 4); the two-axis ramp from (5, 7): its six
   * voxels x 6 … 8, z 8 … 9 on one plane, no two with one drop tuple.
   */
  const slabOf = (rows: readonly string[], x0: number, z0: number) => {
    const cell = (x: number, z: number): string => rows[z - z0]?.[x - x0] ?? '#';
    return paddedFrom((x, y, z) => (y <= 3 || (y === 4 && cell(x, z) === '#') ? STONE : AIR), () => 0xF0, (x, y, z) => {
      const c = y === 4 ? cell(x, z) : '#';
      return c === 'S' ? WATER_SOURCE : c >= '1' && c <= '7' ? packFluid(FLUID_WATER, Number(c)) : NO_FLUID;
    });
  };
  /** The up quads whose footprint holds the unit top of (x, 4, z). */
  const topsOver = (quads: readonly ReadQuad[], x: number, z: number): ReadQuad[] => quads.filter((q) => unpackFluid(q.words[0]!).face === FACE_UP
    && Math.min(...q.corners.map((c) => c[0])) <= 8 * x && Math.max(...q.corners.map((c) => c[0])) >= 8 * x + 8
    && Math.min(...q.corners.map((c) => c[2])) <= 8 * z && Math.max(...q.corners.map((c) => c[2])) >= 8 * z + 8);

  test('sloped tops (L1, SP7b spec §9.3): two of different hops never merge; two of one key merge into one listed quad', () => {
    const valley = slabOf(['#SS#', '#33#', '#33#', '#SS#'], 7, 7);
    const apart = meshKeyed(valley, new Map([[padIndex(8, 4, 8), keyOfHop(3)], [padIndex(9, 4, 8), keyOfHop(4)]]));
    const [a, b] = [topsOver(apart.quads, 8, 8), topsOver(apart.quads, 9, 8)];
    expect(a).toHaveLength(1);
    expect(b).toHaveLength(1);
    expect(a[0]).not.toBe(b[0]);
    expect(apart.listed.filter((l) => l.quad === a[0]).map((l) => [l.show, l.hide])).toEqual([[keyOfHop(3), REVEAL_NEVER]]);
    expect(apart.listed.filter((l) => l.quad === b[0]).map((l) => [l.show, l.hide])).toEqual([[keyOfHop(4), REVEAL_NEVER]]);
    const together = meshKeyed(valley, new Map([[padIndex(8, 4, 8), keyOfHop(3)], [padIndex(9, 4, 8), keyOfHop(3)]]));
    const one = topsOver(together.quads, 8, 8);
    expect(one).toHaveLength(1);
    expect(topsOver(together.quads, 9, 8)).toEqual(one);
    expect(together.listed.filter((l) => l.quad === one[0]).map((l) => [l.show, l.hide])).toEqual([[keyOfHop(3), REVEAL_NEVER]]);
    // The two-axis ramp (L1b): its six voxels at one hop merge into one listed quad; one voxel at another hop stays
    // its own quad, and no quad spans the two keys.
    const ramp = slabOf(['S####', '#113#', '#135#', '#4###'], 5, 7);
    const cells = [[6, 8], [7, 8], [8, 8], [6, 9], [7, 9], [8, 9]] as const;
    const oneKey = meshKeyed(ramp, new Map(cells.map(([x, z]) => [padIndex(x, 4, z), keyOfHop(5)])));
    const plane = topsOver(oneKey.quads, 6, 8);
    expect(plane).toHaveLength(1);
    for (const [x, z] of cells) expect(topsOver(oneKey.quads, x, z), `(${x}, ${z})`).toEqual(plane);
    expect(oneKey.listed.filter((l) => l.quad === plane[0]).map((l) => [l.show, l.hide])).toEqual([[keyOfHop(5), REVEAL_NEVER]]);
    const split = meshKeyed(ramp, new Map(cells.map(([x, z]) => [padIndex(x, 4, z), keyOfHop(x === 7 && z === 8 ? 6 : 5)])));
    const lone = topsOver(split.quads, 7, 8);
    expect(lone).toHaveLength(1);
    for (const [x, z] of cells) if (x !== 7 || z !== 8) expect(topsOver(split.quads, x, z)[0], `(${x}, ${z})`).not.toBe(lone[0]);
    expect(split.listed.filter((l) => l.quad === lone[0]).map((l) => [l.show, l.hide])).toEqual([[keyOfHop(6), REVEAL_NEVER]]);
  });

  test('without keys (a static mesh) no cap is emitted: meshFluid\'s output is unchanged', () => {
    const p2 = pair(packFluid(FLUID_WATER, 0, true), packFluid(FLUID_WATER, 3));
    const plain = createMeshBuilder();
    meshFluid(p2, new Uint8Array(4096).fill(1), plain);
    const keyedAlways = meshKeyed(p2, new Map());
    expect(keyedAlways.listed).toEqual([]);
    expect(keyedAlways.quads).toEqual(quadsOf(plain.view(2)));
  });
});

describe('cutout faces beside a hidden flow (SP7b spec §4.2, D30; Spec correction 7)', () => {
  // On stone (y ≤ 60), in section 8 (y 64 … 79): glass at (5, 70, 8) beside water at (6, 70, 8), listed in K's table (K's
  // own spring, offset 4, hop 3); glass at (15, 70, 4) beside water at (16, 70, 4) across K's +x border, listed in the
  // east column's table (its own offset 4, offset 5 in K's frame); a torch at (10, 70, 10) over water at (10, 69, 10),
  // listed in K's table; glass at (5, 70, 12) beside unlisted water at (6, 70, 12).
  const BLOCKS = new Map<string, number>([[at(5, 70, 8), GLASS], [at(15, 70, 4), GLASS], [at(10, 70, 10), TORCH], [at(5, 70, 12), GLASS]]);
  const FLUID = new Map<string, number>([[at(6, 70, 8), WATER_SOURCE], [at(16, 70, 4), WATER_SOURCE], [at(10, 69, 10), WATER_SOURCE], [at(6, 70, 12), WATER_SOURCE]]);
  const s = handStore((x, y, z) => BLOCKS.get(at(x, y, z)) ?? (y <= 60 ? STONE : AIR), FLUID, new Map([
    ['0,0', tableOf([[6, 70, 8, 3, 4], [10, 69, 10, 2, 4]])], ['1,0', tableOf([[0, 70, 4, 5, 4]])],
  ]));
  /** The cutout pass's faces of section 8 as `x,y,z,face`, the owner voxel by the face's plane (a box face inside its voxel by its floor). */
  const cutoutFaces = (p: ColumnMeshPayload): string[] => {
    const out: string[] = [];
    for (let r = 0; r < p.rows.length / ROW_INTS; r++) {
      if (p.rows[r * ROW_INTS]! !== 8 || p.rows[r * ROW_INTS + 1]! !== 1) continue;
      for (const q of rowQuads(p, r)) {
        const a = AXIS[q.face]!;
        const lo = [0, 1, 2].map((ax) => Math.floor(Math.min(...q.corners.map((c) => c[ax]!))));
        if (SIGN[q.face]! > 0 && Number.isInteger(q.corners[0]![a]!)) lo[a] = q.corners[0]![a]! - 1;
        out.push(`${lo.join(',')},${q.face}`);
      }
    }
    return out.sort();
  };
  const KEPT = [`5,70,8,${FACE_EAST}`, `15,70,4,${FACE_EAST}`, '10,70,10,5'];

  test('nothing done: a glass block keeps its face toward a listed water voxel inside the column and across its +x border, and the torch its bottom face (a box state); an unlisted fluid neighbour still culls', () => {
    const faces = cutoutFaces(mesh(s, 0));
    for (const k of KEPT) expect(faces, k).toContain(k);
    expect(faces).not.toContain(`5,70,12,${FACE_EAST}`);
    // Three glass faces kept or culled, the torch's eight pieces, the unlisted glass's five: 6 + 6 + 8 + 5.
    expect(faces).toHaveLength(25);
  });

  test('with the offsets done both faces are culled as today (the payload byte-identical to the one without tables); with only K\'s offset done, the border glass keeps its face', () => {
    const done = mesh(s, ALL_DONE);
    for (const k of KEPT) expect(cutoutFaces(done), k).not.toContain(k);
    expect(cutoutFaces(done)).toHaveLength(22);
    const plain = handStore((x, y, z) => BLOCKS.get(at(x, y, z)) ?? (y <= 60 ? STONE : AIR), FLUID, new Map());
    expect(bytesOf(done)).toEqual(bytesOf(mesh(plain, 0)));
    const kDone = cutoutFaces(mesh(s, 1 << OFFSET));
    expect(KEPT.filter((k) => kDone.includes(k))).toEqual([`15,70,4,${FACE_EAST}`]);
  });
});

describe('revealFinalFaces (SP7b spec §13.1: F4.endFaces)', () => {
  test('the straight fall: the reveal mesh\'s final faces (shows on, caps off) equal bruteFaces plus the kept cutout faces (none here): endFaces 0; the raw faces add the caps\'', () => {
    const brute = bruteFaces(regionView(withTable, -1, -1, 3, 3), 0, 0);
    const p = mesh(withTable, 0);
    const final = revealFinalFaces(p);
    expect([...final.water]).toEqual([...brute.water]);
    expect([...final.opaque]).toEqual([...brute.opaque]);
    // The caps cover faces the final state has inside the flow (a down cap's face, the spill's sides): the raw mesh has more.
    const caps = listedOf(p).filter((l) => l.hide !== REVEAL_NEVER).length;
    expect(caps).toBeGreaterThan(0);
    expect(meshFaceCounts(p).water.length).toBe(final.water.length + caps);
    expect(final.quadsWater).toBe(meshFaceCounts(p).quadsWater - caps);
    // The static mesh (every offset done) is R1's: equal to the brute force, and revealFinalFaces is meshFaceCounts there.
    const st = mesh(withTable, ALL_DONE);
    expect([...meshFaceCounts(st).water]).toEqual([...brute.water]);
    expect([...meshFaceCounts(st).opaque]).toEqual([...brute.opaque]);
    expect(revealFinalFaces(st)).toEqual(meshFaceCounts(st));
  });
});

describe('fillRevealKeys\' invariant (SP7b spec §3.5; rulings R18 item 5)', () => {
  // D gives no entry at a voxel on a column's border to a spring that the neighbour across it has outside its own 3 × 3
  // (SP7f spec §6.4, `arrivalTable`), so a neighbour's entry inside K's padded box names a spring column inside K's 3 × 3:
  // (0, 70, 4) of the east column at offset 5 (that column's own east neighbour) would be K's offset (2, 0), outside the
  // 3 × 3. A neighbour's entry outside the padded box is skipped as before.
  const tableStore = (east: Uint32Array): VoxelStore =>
    handStore((_x, y) => (y <= 60 ? STONE : AIR), new Map([[at(16, 70, 4), WATER_SOURCE], [at(21, 70, 4), WATER_SOURCE]]), new Map([['1,0', east]]));

  test('a neighbour\'s entry inside the padded box whose spring column falls outside K\'s 3 × 3 throws (a broken table), not dropped silently', () => {
    expect(() => mesh(tableStore(tableOf([[0, 70, 4, 5, 5]])), 0)).toThrow(/outside the 3 × 3/);
  });

  test('a neighbour\'s entry outside the padded box (column-local x 5 of the east column, padded x 21) is skipped, whatever its offset; one inside at an offset in the 3 × 3 meshes', () => {
    expect(listedOf(mesh(tableStore(tableOf([[5, 70, 4, 5, 5]])), 0))).toEqual([]);
    expect(() => mesh(tableStore(tableOf([[0, 70, 4, 5, 4], [5, 70, 4, 5, 5]])), 0)).not.toThrow();
  });
});
