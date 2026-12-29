/**
 * The column mesh payload (SP4a spec §5.8, D12): one `meshColumn` result, the 24 sections of a column in shared
 * buffers with one row per non-empty (section, pass). The renderer wraps subarrays per row; each row is master §2.5's
 * `SectionMesh`. This module holds the type, its structural check and the assembly, `meshColumnPayload`: per section
 * the trivial-section rule (§5.1), else the padded copy, `meshSolid`, `meshBoxes` (SP5a spec §1.3), `meshCross` (SP8a
 * spec §4.6), `fluidDepths` and `meshFluid` (ruling P24), SP6a's `meshXray` (the X-ray's pass 3, its spec §5.1) and
 * `connectivity15` (§5.7). The job's two levers (SP4b spec §3.13, D27): the nine views are fetched once per column, and
 * a section `fluidDepths` finds dry skips `meshFluid`. SP7b (spec §4.1, D21): for the spring offsets a MESH request's
 * `revealDone` leaves not done, the voxels the nine reveal tables list carry reveal keys into `meshFluid`, and the
 * payload lists their quads and the front caps (§4.2, D9); the voxels among them holding fluid are `meshSolid`'s and
 * `meshBoxes`' `listed` mask, so no cutout or box face is culled against a hidden flow (§4.2, D30).
 */
import { MIN_Y, REVEAL_ALWAYS as ALWAYS_KEY, REVEAL_HEADER_WORDS } from '../core/constants';
import { revealEntryHop, revealEntryIndex, revealEntryOffset } from '../core/revealEntry';
import { AIR, BEDROCK, FULL_FACES, PASS } from '../world/blocks/index';
import { hasFluid } from '../world/blocks/fluid';
import { ALL_FACES, PASS_OPAQUE } from '../world/blocks/kinds';
import type { ColumnView, NeighborhoodReader } from '../world/store/api';
import { copyPaddedSection, createPaddedSection, PAD_VOXELS, padIndex, type PaddedSection } from '../world/store/padded';
import { meshBoxes } from './boxes';
import { createMeshBuilder, type MeshBuilder, type MeshPass, type MeshView } from './builder';
import { connectivity15 } from './connectivity';
import { meshCross } from './cross';
import { createRevealQuadList, fluidDepths, meshFluid, type RevealQuadList, type RevealSection } from './fluid';
import { DEFAULT_MESH_TABLES, meshSolid, type MeshOptions } from './greedy';
import { meshXray } from './xray';

const AIR_STATE = AIR;
const BEDROCK_STATE = BEDROCK;
const PASS_OF = PASS;
const FULL_FACES_OF = FULL_FACES;
const OPAQUE = PASS_OPAQUE;
const FULL = ALL_FACES;
const isFluid = hasFluid;
const COPY_PADDED = copyPaddedSection;
const MESH_SOLID = meshSolid;
const MESH_BOXES = meshBoxes;
const MESH_CROSS = meshCross;
const MESH_FLUID = meshFluid;
const MESH_XRAY = meshXray;
const TABLES = DEFAULT_MESH_TABLES;
const FLUID_DEPTHS = fluidDepths;
const CONNECTIVITY = connectivity15;
const NEW_PADDED = createPaddedSection;
const NEW_BUILDER = createMeshBuilder;
const NEW_LIST = createRevealQuadList;
const PAD_INDEX = padIndex;
const ENTRY_INDEX = revealEntryIndex;
const ENTRY_HOP = revealEntryHop;
const ENTRY_OFFSET = revealEntryOffset;
const ALWAYS = ALWAYS_KEY;
const HEADER = REVEAL_HEADER_WORDS;

const PADDED_VOXELS = PAD_VOXELS;

/** The reveal keys' u16 sentinels (SP7b spec §4.1; defined in `core/constants.ts`, rulings P22). */
export { REVEAL_ALWAYS, REVEAL_NEVER } from '../core/constants';

/** The passes of a row (SP4a spec §5.2), and the X-ray's cave walls and surface film (SP6a spec §5.1, D23). */
export const MESH_PASS_OPAQUE = 0;
export const MESH_PASS_CUTOUT = 1;
export const MESH_PASS_TRANSLUCENT = 2;
export const MESH_PASS_XRAY = 3;

/** How far the vertex shader may shift a crossed plant (`crossShift`: a quarter of a block on x and on z), in blocks. */
export const CROSS_REACH = Math.SQRT2 / 4;

/** Int32s per row of `ColumnMeshPayload.rows`: sy, pass, vertexStart, vertexCount, indexStart, indexCount. */
export const ROW_INTS = 6;

const SECTIONS = 24;
const VERSION_COUNT = 18;

export interface ColumnMeshPayload {
  readonly cx: number;
  readonly cz: number;
  /** The 3 × 3 neighbourhood's block and light versions, read before the copy (18). */
  readonly versions: Int32Array;
  /** `connectivity15` per section, sy 0-23 (SP4a spec §5.7) (24). */
  readonly connectivity: Uint16Array;
  /** Uint8 × 4 per vertex: x·8, y·8, z·8, 0, section-local in 1/8-block units. */
  readonly position: Uint8Array;
  /** One `PACK_LAYOUT` word per vertex. */
  readonly data: Uint32Array;
  /** Six per quad, relative to the row's first vertex. */
  readonly index: Uint32Array;
  /** `ROW_INTS` per row: sy, pass, vertexStart, vertexCount, indexStart, indexCount. */
  readonly rows: Int32Array;
  /** Four per row: the bounding sphere x, y, z, r in section-local blocks. */
  readonly spheres: Float32Array;
  /**
   * The listed quads (SP7b spec §4.1, D21), two u32 each: `row << 16 | quad` (quad q of the row, its six indices at the
   * row's `indexStart + 6q`), then `show << 16 | hide`, each a u16 reveal key (offset << 12) | hop, `REVEAL_ALWAYS` as
   * show, `REVEAL_NEVER` as hide. Grouped by row in row order, each row's entries sorted by show key (offset, then hop;
   * `REVEAL_ALWAYS` last), ties in emit order.
   */
  readonly reveal: Uint32Array;
  /**
   * Per row, its listed quads' positions within the row's group of `reveal` (0 … m − 1), sorted by hide key (offset,
   * then hop; `REVEAL_NEVER` last), ties by position: entry k of the group holds the position of the k-th hide.
   */
  readonly revealOrder: Uint16Array;
  /** The centre column's table entries of the not-done offsets, sorted by index (the readers' masks, spec §7). */
  readonly revealVoxels: Uint32Array;
  /** 18 (or 0, below): per offset 0 … 8, the largest water hop listed, then the largest lava hop listed. */
  readonly revealMax: Uint16Array;
  /** 2 (or 0): the centre column's table's link mask, its header words 1-2 (0, 0 without a table). */
  readonly revealLinks: Uint32Array;
}

/**
 * The reveal fields of a payload that lists nothing (every offset done, or no listed voxel; rulings P23: `revealMax` and
 * `revealLinks` are empty exactly when `reveal` and `revealVoxels` are): payload literals spread it.
 */
export const NO_REVEAL = Object.freeze({
  reveal: new Uint32Array(0), revealOrder: new Uint16Array(0), revealVoxels: new Uint32Array(0), revealMax: new Uint16Array(0),
  revealLinks: new Uint32Array(0),
});

/** `revealMax`'s and `revealLinks`' lengths when the payload lists anything. */
const REVEAL_MAX_VALUES = 18;
const REVEAL_LINK_WORDS = 2;

/** Null when the payload's buffers are consistent, otherwise the first problem found. */
export function payloadProblem(p: ColumnMeshPayload): string | null {
  if (p.versions.length !== VERSION_COUNT) return `versions has ${p.versions.length} values, expected ${VERSION_COUNT}`;
  if (p.connectivity.length !== SECTIONS) return `connectivity has ${p.connectivity.length} values, expected ${SECTIONS}`;
  if (p.rows.length % ROW_INTS !== 0) return `rows has ${p.rows.length} values, not a multiple of ${ROW_INTS}`;
  const rowCount = p.rows.length / ROW_INTS;
  if (p.spheres.length !== 4 * rowCount) return `spheres has ${p.spheres.length} values, expected 4 × ${rowCount} rows`;
  const vertices = Math.min(p.data.length, Math.floor(p.position.length / 4));
  for (let r = 0; r < rowCount; r++) {
    const o = r * ROW_INTS;
    const sy = p.rows[o]!;
    const pass = p.rows[o + 1]!;
    const vertexStart = p.rows[o + 2]!;
    const vertexCount = p.rows[o + 3]!;
    const indexStart = p.rows[o + 4]!;
    const indexCount = p.rows[o + 5]!;
    if (sy < 0 || sy >= SECTIONS) return `row ${r}: sy ${sy} is outside 0…${SECTIONS - 1}`;
    if (pass < MESH_PASS_OPAQUE || pass > MESH_PASS_XRAY) return `row ${r}: pass ${pass} is outside 0…${MESH_PASS_XRAY}`;
    if (vertexStart < 0 || vertexCount < 0 || vertexStart + vertexCount > vertices) {
      return `row ${r}: vertex range ${vertexStart}+${vertexCount} is past the ${vertices} vertices (data ${p.data.length}, position ${p.position.length} / 4)`;
    }
    if (indexStart < 0 || indexCount < 0 || indexStart + indexCount > p.index.length) {
      return `row ${r}: index range ${indexStart}+${indexCount} is past index.length ${p.index.length}`;
    }
    for (let i = indexStart; i < indexStart + indexCount; i++) {
      if (p.index[i]! >= vertexCount) return `row ${r}: index ${p.index[i]} at ${i} is not below the row's vertexCount ${vertexCount}`;
    }
  }
  return revealProblem(p, rowCount);
}

/**
 * The reveal fields' problem (SP7b spec §4.1; rulings P23), or null: two values per listed quad and one `revealOrder`
 * entry each; `revealMax` 18 and `revealLinks` 2 values, or both empty exactly when `reveal` and `revealVoxels` are; each
 * listed row below the row count and its quad below the row's indexCount / 6; rows non-decreasing, each row's show
 * keys sorted; each row's `revealOrder` a permutation of its group's positions.
 */
function revealProblem(p: ColumnMeshPayload, rowCount: number): string | null {
  const r = p.reveal;
  if (r.length % 2 !== 0) return `reveal has ${r.length} values, not two per listed quad`;
  const n = r.length / 2;
  if (p.revealOrder.length !== n) return `revealOrder has ${p.revealOrder.length} values, expected one per listed quad (${n})`;
  const empty = n === 0 && p.revealVoxels.length === 0;
  if (p.revealMax.length !== (empty ? 0 : REVEAL_MAX_VALUES)) return `revealMax has ${p.revealMax.length} values, expected ${empty ? 0 : REVEAL_MAX_VALUES}`;
  if (p.revealLinks.length !== (empty ? 0 : REVEAL_LINK_WORDS)) return `revealLinks has ${p.revealLinks.length} values, expected ${empty ? 0 : REVEAL_LINK_WORDS}`;
  let start = 0;
  for (let k = 0; k <= n; k++) {
    const row = k < n ? r[2 * k]! >>> 16 : rowCount;
    const prev = k > start ? r[2 * (k - 1)]! >>> 16 : -1;
    if (k > start && row !== prev) {
      // The group [start, k) of row `prev` ends: its hide order must be a permutation of 0 … m − 1.
      if (row < prev) return `reveal entry ${k}: row ${row} after row ${prev}`;
      const m = k - start;
      const seen = new Uint8Array(m);
      for (let j = start; j < k; j++) {
        const at = p.revealOrder[j]!;
        if (at >= m || seen[at] === 1) return `revealOrder of row ${prev} is not a permutation of its ${m} listed quads (entry ${j}: ${at})`;
        seen[at] = 1;
      }
      start = k;
    }
    if (k === n) break;
    if (row >= rowCount) return `reveal entry ${k}: row ${row} is not below the ${rowCount} rows`;
    const quad = r[2 * k]! & 0xffff;
    const quads = p.rows[row * ROW_INTS + 5]! / 6;
    if (quad >= quads) return `reveal entry ${k}: quad ${quad} is past row ${row}'s ${quads} quads`;
    if (k > start && r[2 * k + 1]! >>> 16 < r[2 * k - 1]! >>> 16) {
      return `reveal entry ${k}: show key ${r[2 * k + 1]! >>> 16} of row ${row} below the previous ${r[2 * k - 1]! >>> 16}`;
    }
  }
  return null;
}

/** `connectivity15` of an all-air section (every pair) and of an all-opaque one (none) (SP4a spec §5.7). */
const ALL_PAIRS = 0x7FFF;
const NO_PAIRS = 0;
/** The passes a section's rows come in, in row order (the X-ray's last, SP6a spec §5.1). */
const PASSES: readonly MeshPass[] = [0, 1, 2, 3];
/** At most one row per section and pass: `appendRow` writes `rows` and `spheres` without growing them. */
const MAX_ROWS = PASSES.length * SECTIONS;
/** Vertices the column buffers hold before their first growth (a column's median is ≈ 1,500 quads, 6,000 vertices). */
const INITIAL_VERTICES = 8192;

/**
 * The column's output so far, reused across columns: grown by doubling, never shrunk. The payload copies exact
 * slices of it (ruling P27), so nothing of it is ever handed out.
 */
export interface ColumnBuffers {
  position: Uint8Array;
  data: Uint32Array;
  index: Uint32Array;
  /** `ROW_INTS` per row, at most one row per section and pass. */
  readonly rows: Int32Array;
  /** Four per row. */
  readonly spheres: Float32Array;
  vertices: number;
  indices: number;
  rowCount: number;
}

/**
 * The column's listed quads so far (SP7b spec §4.1), reused across columns and grown by doubling: per quad its row, its
 * index in the row and its show and hide keys, rows in row order (each section's quads join as its rows are appended).
 */
interface ListedQuads {
  n: number;
  row: Uint8Array;
  quad: Uint32Array;
  show: Uint16Array;
  hide: Uint16Array;
}

/**
 * The mesh job's worker-local scratch (allocated once per worker, reused for every column): the padded view, the
 * builder, `fluidDepths`' output (ruling P24), the column buffers, and SP7b's reveal scratch (spec §4.1).
 */
export interface MeshScratch {
  readonly padded: PaddedSection;
  readonly builder: MeshBuilder;
  /** The water depth of the section being meshed: 4096, section-local `y·256 + z·16 + x` (`fluidDepths`). */
  readonly depth: Uint8Array;
  readonly column: ColumnBuffers;
  /** The section's reveal keys: 18³ padded (`padIndex`), (offset << 12) | hop in the centre column's frame, else `REVEAL_ALWAYS`. */
  readonly revealKeys: Uint16Array;
  /** `meshFluid`'s reveal input over `revealKeys` and the section's quad list. */
  readonly reveal: RevealSection;
  /**
   * The section's D30 mask (SP7b spec §4.2): 18³ padded (`padIndex`), 1 where a padded voxel holds fluid listed for a
   * not-done offset in K's or a neighbour's table, else 0; `meshSolid`'s and `meshBoxes`' `listed`.
   */
  readonly revealListed: Uint8Array;
  /** The column's listed quads by row. */
  readonly listed: ListedQuads;
  /** The nine views' reveal tables, index (dx + 1) + 3·(dz + 1), null where a column holds none. */
  readonly tables: (Uint32Array | null)[];
}

export function createMeshScratch(): MeshScratch {
  const revealKeys = new Uint16Array(PADDED_VOXELS);
  return {
    padded: NEW_PADDED(),
    builder: NEW_BUILDER(),
    depth: new Uint8Array(4096),
    revealKeys,
    reveal: { keys: revealKeys, list: NEW_LIST() },
    revealListed: new Uint8Array(PADDED_VOXELS),
    listed: { n: 0, row: new Uint8Array(256), quad: new Uint32Array(256), show: new Uint16Array(256), hide: new Uint16Array(256) },
    tables: new Array<Uint32Array | null>(9).fill(null),
    column: {
      position: new Uint8Array(4 * INITIAL_VERTICES),
      data: new Uint32Array(INITIAL_VERTICES),
      index: new Uint32Array(INITIAL_VERTICES * 3 / 2),
      rows: new Int32Array(ROW_INTS * MAX_ROWS),
      spheres: new Float32Array(4 * MAX_ROWS),
      vertices: 0,
      indices: 0,
      rowCount: 0,
    },
  };
}

/** The trivial class of one section's descriptors: 1 uniform air without fluid, 2 a uniform opaque full cube, else 0. */
function classOf(blocks: Uint16Array | number, fluid: Uint8Array | number): 0 | 1 | 2 {
  if (typeof blocks !== 'number') return 0;
  if (blocks === AIR_STATE) return typeof fluid === 'number' && !isFluid(fluid) ? 1 : 0;
  // A fluid byte inside an opaque full cube draws nothing: every face of it is occluded.
  return PASS_OF[blocks] === OPAQUE && FULL_FACES_OF[blocks] === FULL ? 2 : 0;
}

/** The class below the world (`BEDROCK`) and above it (air without fluid), as `copyPaddedSection` reads them. */
const BELOW_CLASS = classOf(BEDROCK_STATE, 0);
const ABOVE_CLASS = classOf(AIR_STATE, 0);

function classAt(v: ColumnView, sy: number): 0 | 1 | 2 {
  if (sy < 0) return BELOW_CLASS;
  if (sy >= SECTIONS) return ABOVE_CLASS;
  return classOf(v.sectionBlocks(sy), v.sectionFluid(sy));
}

function finalOf(nb: NeighborhoodReader, dx: number, dz: number): ColumnView {
  const v = nb.final(dx, dz);
  if (v === null) throw new Error(`isTrivial: column (${nb.cx + dx}, ${nb.cz + dz}) has no final set`);
  return v;
}

/**
 * The trivial-section rule (SP4a spec §5.1; plan): 1 when section `sy` of the centre column is uniform air without
 * fluid and so are its six face neighbours (below the world counts as `BEDROCK`, above it as air), 2 when it and its six
 * neighbours are uniform opaque full cubes (PASS opaque, `FULL_FACES` 63; the states may differ), else 0. A trivial
 * section meshes to nothing, and its connectivity is 0x7FFF (1) or 0 (2). Reads the descriptors only, with no copy;
 * throws when a column it needs has no final set.
 */
export function isTrivial(nb: NeighborhoodReader, sy: number): 0 | 1 | 2 {
  if ((sy | 0) !== sy || sy < 0 || sy >= SECTIONS) throw new RangeError(`isTrivial: section ${sy} outside 0 … ${SECTIONS - 1}`);
  const c = finalOf(nb, 0, 0);
  const k = classAt(c, sy);
  if (k === 0 || classAt(c, sy - 1) !== k || classAt(c, sy + 1) !== k) return 0;
  if (classAt(finalOf(nb, 0, -1), sy) !== k || classAt(finalOf(nb, 1, 0), sy) !== k) return 0;
  if (classAt(finalOf(nb, 0, 1), sy) !== k || classAt(finalOf(nb, -1, 0), sy) !== k) return 0;
  return k;
}

/** Shared views for rounding a radius up to the next float32. */
const F32 = new Float32Array(1);
const U32 = new Uint32Array(F32.buffer);

/** The smallest float32 ≥ r (r ≥ 0, finite), so a stored radius never shrinks below the exact one. */
function f32Up(r: number): number {
  F32[0] = r;
  if (F32[0]! < r) U32[0] = U32[0]! + 1;
  return F32[0]!;
}

/** Room for `vertices` more vertices and `indices` more indices, doubling the column buffers as needed. */
function reserve(c: ColumnBuffers, vertices: number, indices: number): void {
  if (c.vertices + vertices > c.data.length) {
    let n = c.data.length;
    while (c.vertices + vertices > n) n *= 2;
    const position = new Uint8Array(4 * n);
    const data = new Uint32Array(n);
    position.set(c.position.subarray(0, 4 * c.vertices));
    data.set(c.data.subarray(0, c.vertices));
    c.position = position;
    c.data = data;
  }
  if (c.indices + indices > c.index.length) {
    let n = c.index.length;
    while (c.indices + indices > n) n *= 2;
    const index = new Uint32Array(n);
    index.set(c.index.subarray(0, c.indices));
    c.index = index;
  }
}

/**
 * Appends one pass of a section as a row: its vertices and indices (already relative to the pass's first vertex) and
 * its bounding sphere in section-local blocks, centred on the vertices' AABB with the half diagonal as radius, plus
 * `reach`, how far the shader may move them.
 */
function appendRow(c: ColumnBuffers, sy: number, pass: MeshPass, v: MeshView, reach: number): void {
  reserve(c, v.vertices, v.indices);
  c.position.set(v.position, 4 * c.vertices);
  c.data.set(v.data, c.vertices);
  c.index.set(v.index, c.indices);
  let x0 = 255, y0 = 255, z0 = 255, x1 = 0, y1 = 0, z1 = 0;
  const pos = v.position;
  for (let o = 0; o < pos.length; o += 4) {
    const x = pos[o]!;
    const y = pos[o + 1]!;
    const z = pos[o + 2]!;
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
    if (z < z0) z0 = z;
    if (z > z1) z1 = z;
  }
  const r = c.rowCount;
  const o = r * ROW_INTS;
  c.rows[o] = sy;
  c.rows[o + 1] = pass;
  c.rows[o + 2] = c.vertices;
  c.rows[o + 3] = v.vertices;
  c.rows[o + 4] = c.indices;
  c.rows[o + 5] = v.indices;
  // Positions are in 1/8 blocks: the centre (lo + hi) / 16 is exact in float32, the radius rounds up.
  c.spheres[4 * r] = (x0 + x1) / 16;
  c.spheres[4 * r + 1] = (y0 + y1) / 16;
  c.spheres[4 * r + 2] = (z0 + z1) / 16;
  c.spheres[4 * r + 3] = f32Up(Math.sqrt((x1 - x0) ** 2 + (y1 - y0) ** 2 + (z1 - z0) ** 2) / 16 + reach);
  c.vertices += v.vertices;
  c.indices += v.indices;
  c.rowCount = r + 1;
}

/**
 * A reader over `nb` whose `final(dx, dz)` returns the nine views fetched once (SP4b spec §3.13, D27; plan): the store's
 * `final` builds a view per call, which `isTrivial`, `copyPaddedSection` and `fluidDepths` would otherwise pay up to 15
 * times per section. An absent view is kept as null, so a reader that needs it throws as before. The views read the
 * store live (no copy), and the mesh job runs inside a read section, so they stay valid for the whole column.
 */
function finalsOnce(nb: NeighborhoodReader): NeighborhoodReader {
  const views: (ColumnView | null)[] = [];
  for (let dz = -1; dz <= 1; dz++) {
    for (let dx = -1; dx <= 1; dx++) views.push(nb.final(dx, dz));
  }
  return {
    cx: nb.cx,
    cz: nb.cz,
    proto: (dx, dz) => nb.proto(dx, dz),
    protoStamp: (dx, dz) => nb.protoStamp(dx, dz),
    final(dx, dz) {
      if ((dx !== -1 && dx !== 0 && dx !== 1) || (dz !== -1 && dz !== 0 && dz !== 1)) {
        throw new RangeError(`meshColumnPayload: neighbour (${dx}, ${dz}) outside the 3 × 3`);
      }
      return views[3 * (dz + 1) + dx + 1] ?? null;
    },
    versions: () => nb.versions(),
    versionsInto: (out) => nb.versionsInto(out),
  };
}

/** Every spring offset of the 3 × 3 done: the mask where no reveal manager exists (SP7b spec §4.1). */
const ALL_DONE = 0x1FF;
/** The column's lowest world y, and its voxels per y (a table entry's index is (y − Y_MIN)·256 + z·16 + x). */
const Y_MIN = MIN_Y;
const PER_Y = 256;

/**
 * Reads the nine views' reveal tables into `s.tables` (SP7b spec §3.5: the centre's for its own voxels, the
 * neighbours' for the padded border) and returns whether any holds an entry.
 */
function readTables(once: NeighborhoodReader, s: MeshScratch): boolean {
  let any = false;
  for (let k = 0; k < 9; k++) {
    const v = once.final((k % 3) - 1, ((k / 3) | 0) - 1);
    const t = v === null ? null : v.revealTable();
    s.tables[k] = t !== null && t.length > HEADER ? t : null;
    if (s.tables[k] !== null) any = true;
  }
  return any;
}

/** The first entry of `t` (a table, entries sorted by index from word 3) whose column voxel index is at least `index`. */
function firstEntryAt(t: Uint32Array, index: number): number {
  let lo = HEADER;
  let hi = t.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (ENTRY_INDEX(t[mid]!) < index) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/**
 * Fills `s.revealKeys` for section `sy` (SP7b spec §4.1): every voxel of the padded box (x, z −1 … 16, y −1 … 16 of the
 * section) that a table of the 3 × 3 lists for a spring offset not done in `revealDone` gets (offset << 12) | hop, its
 * offset in the centre column's frame (a neighbour's (dxn, dzn) seen from (cx + ndx, cz + ndz) is (dxn + ndx,
 * dzn + ndz), always in −1 … 1 within the pad, and a `RangeError` otherwise: a broken table); every other voxel
 * `REVEAL_ALWAYS`. Returns whether any voxel is keyed (the keys are written only then).
 */
function fillRevealKeys(s: MeshScratch, sy: number, revealDone: number): boolean {
  const keys = s.revealKeys;
  const y0 = Y_MIN + 16 * sy;
  // The padded box's entries lie between the first index at y0 − 1 and the last at y0 + 16.
  const last = (y0 + 16 - Y_MIN) * PER_Y + PER_Y - 1;
  let any = false;
  for (let k = 0; k < 9; k++) {
    const t = s.tables[k] ?? null;
    if (t === null) continue;
    const ndx = (k % 3) - 1;
    const ndz = ((k / 3) | 0) - 1;
    for (let i = firstEntryAt(t, (y0 - 1 - Y_MIN) * PER_Y); i < t.length; i++) {
      const e = t[i]!;
      const index = ENTRY_INDEX(e);
      if (index > last) break;
      const px = (index & 15) + 16 * ndx;
      const pz = ((index >> 4) & 15) + 16 * ndz;
      if (px < -1 || px > 16 || pz < -1 || pz > 16) continue;
      const o = ENTRY_OFFSET(e);
      const odx = (o % 3) - 1 + ndx;
      const odz = ((o / 3) | 0) - 1 + ndz;
      // D names no spring at a voxel a neighbour meshes outside its 3 × 3 (SP7f spec §6.4), so this is a broken table, never
      // skipped silently.
      if (odx < -1 || odx > 1 || odz < -1 || odz > 1) {
        throw new RangeError(`fillRevealKeys: column (${ndx}, ${ndz})'s entry at padded (${px}, ${pz}) names spring offset (${odx}, ${odz}), outside the 3 × 3`);
      }
      const ko = odx + 1 + 3 * (odz + 1);
      if ((revealDone >> ko & 1) !== 0) continue;
      if (!any) {
        keys.fill(ALWAYS);
        any = true;
      }
      keys[PAD_INDEX(px, (index >> 8) + Y_MIN - y0, pz)] = (ko << 12) | ENTRY_HOP(e);
    }
  }
  return any;
}

/**
 * Fills `s.revealListed` from the section's reveal keys (`fillRevealKeys`, written) and its padded fluid (SP7b spec §4.2,
 * D30): 1 where a voxel is keyed and holds fluid (an entry a diff dried lists nothing). Returns whether any is set.
 */
function fillRevealListed(s: MeshScratch): boolean {
  const keys = s.revealKeys;
  const fluid = s.padded.fluid;
  const out = s.revealListed;
  let any = false;
  for (let i = 0; i < PADDED_VOXELS; i++) {
    const on = keys[i] !== ALWAYS && isFluid(fluid[i]!);
    out[i] = on ? 1 : 0;
    if (on) any = true;
  }
  return any;
}

/** Room for `n` more listed quads, doubling the column's list as needed. */
function reserveListed(l: ListedQuads, n: number): void {
  if (l.n + n <= l.row.length) return;
  let cap = l.row.length;
  while (l.n + n > cap) cap *= 2;
  const row = new Uint8Array(cap);
  const quad = new Uint32Array(cap);
  const show = new Uint16Array(cap);
  const hide = new Uint16Array(cap);
  row.set(l.row.subarray(0, l.n));
  quad.set(l.quad.subarray(0, l.n));
  show.set(l.show.subarray(0, l.n));
  hide.set(l.hide.subarray(0, l.n));
  l.row = row;
  l.quad = quad;
  l.show = show;
  l.hide = hide;
}

/** Appends the section list's quads of `pass` to the column's listed quads as row `row`, in emit order. */
function listRow(l: ListedQuads, list: RevealQuadList, pass: MeshPass, row: number): void {
  reserveListed(l, list.n);
  for (let i = 0; i < list.n; i++) {
    if (list.pass[i] !== pass) continue;
    const n = l.n;
    l.row[n] = row;
    l.quad[n] = list.quad[i]!;
    l.show[n] = list.show[i]!;
    l.hide[n] = list.hide[i]!;
    l.n = n + 1;
  }
}

/** The payload's five reveal arrays (SP7b spec §4.1), fresh and exact (ruling P27). */
interface RevealArrays {
  readonly reveal: Uint32Array;
  readonly revealOrder: Uint16Array;
  readonly revealVoxels: Uint32Array;
  readonly revealMax: Uint16Array;
  readonly revealLinks: Uint32Array;
}

/** Five fresh empty reveal arrays: a payload that lists nothing. */
const noReveal = (): RevealArrays => ({
  reveal: new Uint32Array(0), revealOrder: new Uint16Array(0), revealVoxels: new Uint32Array(0), revealMax: new Uint16Array(0),
  revealLinks: new Uint32Array(0),
});

/** Raises `revealMax`'s entry for `key`'s offset and type (`lava` 0 water, 1 lava) to its hop; `REVEAL_ALWAYS` (or `NEVER`) raises nothing. */
function maxHop(revealMax: Uint16Array, key: number, lava: number): void {
  if (key === ALWAYS) return;
  const at = 2 * (key >>> 12) + lava;
  if ((key & 0xfff) > revealMax[at]!) revealMax[at] = key & 0xfff;
}

/** 2^24: an emit position below it sorts beneath a key in one float64 (rows × show keys × positions < 2^53). */
const POSITIONS = 16777216;

/**
 * The payload's reveal arrays from the column's listed quads and the centre table (`s.tables[4]`): `reveal` by row,
 * each row's entries stably sorted by show key; `revealOrder` per row by hide key; `revealVoxels` the centre's entries
 * of the not-done offsets; `revealMax` per offset the largest water (pass 2) and lava (pass 0) hop among the listed show
 * and hide keys; `revealLinks` the centre table's words 1-2. All empty when nothing is listed (rulings P23).
 */
function revealArrays(s: MeshScratch, revealDone: number, rows: Int32Array): RevealArrays {
  const l = s.listed;
  const centre = s.tables[4] ?? null;
  let voxels = 0;
  if (centre !== null) for (let i = HEADER; i < centre.length; i++) if ((revealDone >> ENTRY_OFFSET(centre[i]!) & 1) === 0) voxels++;
  const n = l.n;
  if (n === 0 && voxels === 0) return noReveal();
  const revealVoxels = new Uint32Array(voxels);
  if (centre !== null) {
    for (let i = HEADER, j = 0; i < centre.length; i++) if ((revealDone >> ENTRY_OFFSET(centre[i]!) & 1) === 0) revealVoxels[j++] = centre[i]!;
  }
  // Stable by (row, show): the emit position breaks ties.
  const order = new Float64Array(n);
  for (let i = 0; i < n; i++) order[i] = (l.row[i]! * 65536 + l.show[i]!) * POSITIONS + i;
  order.sort();
  const reveal = new Uint32Array(2 * n);
  const revealMax = new Uint16Array(REVEAL_MAX_VALUES);
  for (let k = 0; k < n; k++) {
    const i = order[k]! % POSITIONS;
    const show = l.show[i]!;
    const hide = l.hide[i]!;
    reveal[2 * k] = (l.row[i]! << 16 | l.quad[i]!) >>> 0;
    reveal[2 * k + 1] = (show << 16 | hide) >>> 0;
    // Water rows are the translucent pass, lava's the opaque one.
    const lava = rows[l.row[i]! * ROW_INTS + 1] === MESH_PASS_OPAQUE ? 1 : 0;
    maxHop(revealMax, show, lava);
    maxHop(revealMax, hide, lava);
  }
  // Per row, the group's positions by (hide, position): one u32 each, hide << 16 | position.
  const revealOrder = new Uint16Array(n);
  const byHide = new Uint32Array(n);
  for (let a = 0; a < n;) {
    const row = reveal[2 * a]! >>> 16;
    let b = a;
    while (b < n && reveal[2 * b]! >>> 16 === row) b++;
    for (let k = a; k < b; k++) byHide[k] = ((reveal[2 * k + 1]! & 0xffff) << 16 | (k - a)) >>> 0;
    byHide.subarray(a, b).sort();
    for (let k = a; k < b; k++) revealOrder[k] = byHide[k]! & 0xffff;
    a = b;
  }
  const revealLinks = centre === null ? new Uint32Array(REVEAL_LINK_WORDS) : centre.slice(1, 1 + REVEAL_LINK_WORDS);
  return { reveal, revealOrder, revealVoxels, revealMax, revealLinks };
}

/**
 * The mesh payload of the centre column of `nb` (SP4a spec §5.8), whose 3 × 3 holds final sets (the job checks they are
 * Published). `versions` is read first, before any copy. Per section: a trivial one (`isTrivial`) gets connectivity
 * 0x7FFF or 0 and no rows; any other is copied into the padded view and meshed (`meshSolid`, `meshBoxes`, `meshCross`, then
 * `fluidDepths` and, when the section holds fluid, `meshFluid` with `o.fluidKeyMask`, then SP6a's `meshXray` into pass 3), with
 * `connectivity15` and one row per non-empty pass, in (sy, pass) order. The column has one position, one data and one
 * index buffer, indices relative to each row's `vertexStart`. Every array of the payload is a fresh, exact, unshared copy (ruling P27): `s` is reused by the next
 * call, and the job transfers each buffer. The nine views are fetched once, after `versions` (SP4b spec §3.13, D27):
 * `nb.final` runs at most 9 times. A dry section's `meshFluid` would add nothing, so skipping it leaves the payload
 * byte-identical.
 *
 * `revealDone` (SP7b spec §4.1, D21; default all done, 0x1FF): bit (dx + 1) + 3·(dz + 1) set when the spring column
 * (cx + dx, cz + dz) is done. For the others, the voxels the nine views' reveal tables list (an absent table lists
 * nothing) carry reveal keys into `meshFluid` (`fillRevealKeys`), so their quads merge apart and are listed, each mapped
 * to its row as the row is appended; the payload's reveal arrays follow (`revealArrays`). With every listed offset done
 * no section is keyed: the payload is byte-identical to the one without tables and its reveal arrays are empty. A keyed
 * section's listed fluid voxels (`fillRevealListed`) are `meshSolid`'s and `meshBoxes`' mask (§4.2, D30).
 */
export function meshColumnPayload(nb: NeighborhoodReader, s: MeshScratch, o: MeshOptions, revealDone = ALL_DONE): ColumnMeshPayload {
  const versions = nb.versions();
  const once = finalsOnce(nb);
  const connectivity = new Uint16Array(SECTIONS);
  const c = s.column;
  c.vertices = 0;
  c.indices = 0;
  c.rowCount = 0;
  const keyed = (revealDone & ALL_DONE) !== ALL_DONE && readTables(once, s);
  const list = s.reveal.list;
  s.listed.n = 0;
  for (let sy = 0; sy < SECTIONS; sy++) {
    const t = isTrivial(once, sy);
    if (t !== 0) {
      connectivity[sy] = t === 1 ? ALL_PAIRS : NO_PAIRS;
      continue;
    }
    COPY_PADDED(once, sy, s.padded);
    s.builder.reset();
    const reveal = keyed && fillRevealKeys(s, sy, revealDone) ? s.reveal : null;
    const listed = reveal !== null && fillRevealListed(s) ? s.revealListed : null;
    MESH_SOLID(s.padded, o, s.builder, TABLES, listed);
    MESH_BOXES(s.padded, o, s.builder, TABLES, listed);
    const still = s.builder.quads(MESH_PASS_CUTOUT);
    MESH_CROSS(s.padded, o, s.builder, TABLES);
    const plants = s.builder.quads(MESH_PASS_CUTOUT) > still;
    list.n = 0;
    if (FLUID_DEPTHS(once, sy, s.depth)) MESH_FLUID(s.padded, s.depth, s.builder, TABLES, o.fluidKeyMask ?? 0, reveal);
    MESH_XRAY(s.padded, s.builder);
    connectivity[sy] = CONNECTIVITY(s.padded);
    for (const pass of PASSES) {
      const v = s.builder.view(pass);
      if (v.indices === 0) continue;
      appendRow(c, sy, pass, v, plants && pass === MESH_PASS_CUTOUT ? CROSS_REACH : 0);
      if (list.n > 0) listRow(s.listed, list, pass, c.rowCount - 1);
    }
  }
  const rows = c.rows.slice(0, ROW_INTS * c.rowCount);
  return {
    cx: nb.cx,
    cz: nb.cz,
    versions,
    connectivity,
    position: c.position.slice(0, 4 * c.vertices),
    data: c.data.slice(0, c.vertices),
    index: c.index.slice(0, c.indices),
    rows,
    spheres: c.spheres.slice(0, 4 * c.rowCount),
    ...(keyed ? revealArrays(s, revealDone, rows) : noReveal()),
  };
}
