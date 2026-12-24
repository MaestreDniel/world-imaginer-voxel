import { Box3, BufferAttribute, BufferGeometry, DynamicDrawUsage, Group, Mesh, Sphere } from 'three';
import { MESH_PASS_CUTOUT, MESH_PASS_OPAQUE, MESH_PASS_TRANSLUCENT, MESH_PASS_XRAY, ROW_INTS } from '../mesh/column';
import { torusSlot, type CaveCuller } from './culling/caveCulling';
import type { MaterialSystem } from './materials/index';
import {
  createStreamingRenderer, GROWTH, regionOrigin, RESERVATION, rowBounds, rowIsEmpty, SECTION_UNITS, UNITS,
  type RegionBackend, type StagedColumn, type StagingRegion,
} from './regionGrid';
import type { SectionRenderer, StructuralKind } from './sectionRenderer';
import { XRAY_ORDER } from './selection';

/**
 * RegionMesh (SP4a spec §6.2, D2; SP4b spec §4.3, D15): the section renderer where `WEBGL_multi_draw` is missing
 * (Firefox). Per region and pass one `Mesh` over one `BufferGeometry`, the arena: `position` Uint16 × 4 region-local
 * 1/8-block units (`x + lx·128`, `y + sy·128`, `z + lz·128`, `w` 0), `data` Uint32 copied unchanged and a Uint32 index,
 * of RegionBatch's reservations (opaque 131,072 vertices and 196,608 indices: 2,359,296 bytes), created at the
 * region's first row of that pass (a structural operation) and drawn from index 0 to the index high-water mark, water
 * from its first shown index to its last. The mesh matrix is `T(regionOrigin − floatingOrigin) · S(1/8)`; three culls
 * the region on the union of its shown columns' spheres; translucent regions are drawn back to front by region centre
 * and the columns inside each back to front from the camera's column (`sortTranslucent`; "Water's draw order" below).
 *
 * Each column's rows of a pass take one vertex range and one index range (a span), first-fit from free lists sorted by
 * start and coalesced on release, taken whole at the column's first row of the pass (a water span has no index place
 * until it is shown). Uploading a row writes its vertices (positions rewritten region-local, `data` copied) into the
 * span; the span's indices stay zero (degenerate triangles draw nothing) until the reveal frame writes them rebased.
 * `remove` zeroes a shown span's indices at once (the hiding: O(the column's indices), no merge), and `pump` releases
 * its rows under the gate, freeing both ranges with the last. Every range write is `addUpdateRange(start, count)` plus
 * `needsUpdate = true`. A span that fits nowhere waits for the frame's structural operation: compaction in place when
 * the arena's free space is ≥ 40 % and would hold it, else growth × 1.5 into a new geometry (three cannot resize an
 * attribute), the old one disposed in the same call. No path re-merges a region. A shown column's replacement (SP4c spec
 * §5.3) takes spans of its own beside the shown ones, its indices zero until the swap, which zeroes the old spans'
 * indices and writes the new in one call.
 *
 * Water's draw order (2026-12-24). Water writes depth and is drawn in one pass, so which layers blend at a pixel follows
 * the order of the index buffer. In a water arena (pass 2) the shown spans therefore lie in a fixed order, `drawn`:
 * descending |cx − ccx| + |cz − ccz| from the camera's column (ccx, ccz), then cz, then cx. Along any ray from the camera
 * that sum grows by one at each column border, so no column is drawn after one in front of it, and the order never
 * depends on edits. The regions' order by centre agrees with it: a ray enters a region across a plane that has the
 * camera and the region it leaves on its near side, where that region's centre is the nearer of the two (they mirror
 * each other). The order inside a region depends only on the camera's column clamped to the region (`viewX`, `viewZ`):
 * outside, a step changes every sum by the same amount. So `sortTranslucent` reorders an arena only when that clamped
 * column changes, writes only between the first and the last span that changed places, and leaves an arena that draws
 * nothing for the frame it is drawn again. Spans keep gaps, zero like all free index space, and the arena's leftover
 * space lies before the first and after the last (the draw range starts at the first). A shown span goes into the gap at
 * its place, for a swap the hole its old span left; when that is too small, its neighbours give up their gaps, the
 * cheaper side first, and only that window is laid out again (`layOut`). Only water's index places are managed so: its
 * vertices are first fit, and a span reserves its index count, not a place, from its first row to its release, so the
 * shown spans always fit. A reveal's write moves nothing.
 *
 * SP6a (spec §5.1, §5.2): a fourth arena per region, the X-ray's pass 3 over `materials.xray`, at `renderOrder`
 * `XRAY_ORDER`; it is not translucent, so `sortTranslucent` never orders it (its additive blend needs no order). While
 * the X-ray is off (`setXray`, Task 48 lever 4c as on RegionBatch; Task 52, ruled in Task 52c) these arenas are
 * invisible (`mesh.visible` follows the X-ray, set at creation and by `setXray`): three's render call skips them, so
 * they cost no draw call (a zero draw range would still issue one: r186's `renderBufferDirect` returns early only on
 * a negative count) and no vertex work. Their draw range stays `(0, the index high-water mark)` and their rows keep
 * being written into their arrays; three uploads them when they are next listed (the first frame after a toggle on),
 * and `rowVisible` reads them as the X-ray on would (the probe asks about reveals, not the pass's toggle; RegionBatch's
 * read the same). While hidden an attribute keeps at most `HIDDEN_RANGES_MAX` update ranges: past that it is sent whole
 * at its next upload, so a long session with the X-ray off holds no growing range list. Before Task 52, the GPU ran
 * the X-ray vertex shader over every arena's whole range each frame only to collapse it (spec D23): at RD 12, 892,634
 * triangles beside the opaque 1,835,658 on Firefox.
 *
 * SP6b (spec §7.4, §8.4, D24): while the X-ray is on the terrain and water arenas (passes 0-2) draw nothing: their draw
 * range is (0, 0), never `visible = false`, so three keeps listing and uploading them (a draw call is still issued, as
 * above) and their rows keep being written; the materials' vertex collapse stays as a second guard. Every draw-range
 * write goes through one function, `applyDrawRange`, which derives the range from the X-ray's state and the arena's low
 * and high-water marks (the low one 0 but for water), so no span writer (the upload's first row, a compaction, a growth,
 * the last row's release) can undo it for a frame; a reveal or a hide moves water's marks, and through the same function
 * its draw range, and no other pass's. `rowVisible` reads the span's shown state, not the draw range.
 *
 * SP6b (spec §8.4, D23): region culling. A terrain or water arena whose region holds no live column with a section the
 * staging's cave culler draws (`setCuller`; its draw rule, spec §8.1) gets the draw range (0, 0) through
 * `applyDrawRange`, never `visible = false` (three keeps uploading its rows; D23); the X-ray arenas keep their toggle and
 * are never culled. The verdict is taken per region on each frame where the culler's `shown` or `drawAll` changed (the
 * plan's Spec correction 23), in `sortTranslucent`, the renderer's step after the culler's and before three's render,
 * and every terrain and water arena's range is re-applied then; between such frames no span writer and no reveal
 * changes it. O(arenas × columns × 24) on such a frame, nothing otherwise; no allocation. `rowVisible` ignores it, and
 * the reveal state (the indices) is untouched. The frame's figures (SP6b spec §8.5, §12.6; ruling P58), written by
 * `sortTranslucent` into a preallocated pair: the rows of the shown spans in the terrain and water arenas region culling
 * set to (0, 0) (`culledSections`, counted while any region is culled) and the re-apply's ms on the clock
 * `createRegionMesh` is given (`cullFilterMs`; none: untimed).
 *
 * SP7b (spec §4.4, D20): the reveal manager's writes (`writeQuads`, through the staging's `writeRevealQuads`). A row's
 * listed quads arrive zeroed in the payload (the manager's `staged`), so the reveal frame's writer, unchanged, rebases
 * them to six copies of their row's first vertex, never a literal 0, which compaction's rebase keeps in range and growth
 * copies. A write goes only to a shown span (false otherwise): quad q of row r at the span's `i0 + ids[2r] + 6q`, each
 * of its six original indices plus the row's first vertex (`v0` plus the vertex counts of the pass's earlier rows, as
 * the reveal frame lays them out), or six copies of that vertex, one update range per contiguous run (`mark`, so
 * `HIDDEN_RANGES_MAX` applies), drawn unculled until three has uploaded it; no draw range is written. `rowVisible` reads
 * the span's shown state, not its indices (the plan's Spec correction 8): a row whose every quad is listed and hidden is
 * drawn, so R7's probe never counts its column partial.
 */

/** A region's half extent in blocks: 8 columns across, 24 sections (384 blocks) high. */
const REGION_HALF_XZ = 64;
const REGION_HALF_Y = 192;
/** An arena whose free space reaches this share of its capacity is compacted instead of grown. */
const COMPACT_AT = 0.4;
/** The gap a water span gets where there is space to spare, as a share of the laid-out spans' mean index count. */
const WATER_GAP = 0.25;
/** Columns across a region. */
const REGION_COLUMNS = 8;
/**
 * The update ranges an attribute of an invisible arena (an X-ray arena while the X-ray is off: three uploads nothing of
 * it) keeps; the write past them drops them and sends the attribute whole at its next upload (Task 52c).
 */
export const HIDDEN_RANGES_MAX = 256;

const PASSES = [MESH_PASS_OPAQUE, MESH_PASS_CUTOUT, MESH_PASS_TRANSLUCENT, MESH_PASS_XRAY] as const;
/** Sections per column: a section's index in the culler is `torusSlot(cx, cz)·24 + sy`. */
const SECTIONS = 24;

/**
 * A first-fit free list (SP4b spec §4.3): the free ranges `[starts[k], starts[k] + sizes[k])`, sorted by start, never
 * empty and never adjacent (a release merges with its neighbours); `free` is the sum of the sizes.
 */
export interface FreeList {
  readonly starts: number[];
  readonly sizes: number[];
  free: number;
}

/** A free list over `[0, capacity)`, all of it free. */
export function createFreeList(capacity: number): FreeList {
  return capacity > 0 ? { starts: [0], sizes: [capacity], free: capacity } : { starts: [], sizes: [], free: 0 };
}

/** The start of the first free range that holds `n`, or −1. */
export function firstFit(f: FreeList, n: number): number {
  for (let k = 0; k < f.starts.length; k++) if (f.sizes[k]! >= n) return f.starts[k]!;
  return -1;
}

/** Takes `n` from the start of the first free range that holds it: its start, or −1 (nothing taken). */
export function takeFirstFit(f: FreeList, n: number): number {
  for (let k = 0; k < f.starts.length; k++) {
    const size = f.sizes[k]!;
    if (size < n) continue;
    const start = f.starts[k]!;
    if (size === n) {
      f.starts.splice(k, 1);
      f.sizes.splice(k, 1);
    } else {
      f.starts[k] = start + n;
      f.sizes[k] = size - n;
    }
    f.free -= n;
    return start;
  }
  return -1;
}

/** Frees `[start, start + n)`, merged with the free ranges it touches; a range already free (in part) throws. */
export function giveRange(f: FreeList, start: number, n: number): void {
  if (n <= 0) return;
  let k = 0;
  while (k < f.starts.length && f.starts[k]! < start) k++;
  const prevEnd = k > 0 ? f.starts[k - 1]! + f.sizes[k - 1]! : Number.NEGATIVE_INFINITY;
  const next = k < f.starts.length ? f.starts[k]! : Number.POSITIVE_INFINITY;
  if (prevEnd > start || start + n > next) throw new Error(`range [${start}, ${start + n}) is already free in part`);
  const withPrev = prevEnd === start;
  const withNext = start + n === next;
  if (withPrev && withNext) {
    f.sizes[k - 1] = f.sizes[k - 1]! + n + f.sizes[k]!;
    f.starts.splice(k, 1);
    f.sizes.splice(k, 1);
  } else if (withPrev) {
    f.sizes[k - 1] = f.sizes[k - 1]! + n;
  } else if (withNext) {
    f.starts[k] = start;
    f.sizes[k] = f.sizes[k]! + n;
  } else {
    f.starts.splice(k, 0, start);
    f.sizes.splice(k, 0, n);
  }
  f.free += n;
}

/** After a compaction: `[used, capacity)` is the one free range. */
function resetFreeList(f: FreeList, used: number, capacity: number): void {
  f.starts.length = 0;
  f.sizes.length = 0;
  if (capacity > used) {
    f.starts.push(used);
    f.sizes.push(capacity - used);
  }
  f.free = capacity - used;
}

type Column = StagedColumn<MeshRegion>;

/**
 * One column's rows of one pass in an arena: a vertex range and an index range, taken whole at its first row (water
 * reserves only its index count then, and gets a place when it is shown).
 */
interface Span {
  readonly column: Column;
  readonly pass: number;
  v0: number;
  readonly vn: number;
  /** The index range's start; −1 for a water span that is not shown (it has no place, and no indices in the arena). */
  i0: number;
  readonly iN: number;
  /** The vertices and indices of the rows written so far (the next row goes at `v0 + vUsed`, `i0 + iUsed`). */
  vUsed: number;
  iUsed: number;
  /** Rows written and not released: the ranges are freed with the last. */
  held: number;
  /** The indices are written (revealed and not removed); otherwise the index range holds zeros. */
  shown: boolean;
  /** The written rows' bounds in the region (1/8 blocks). */
  readonly sphere: Sphere;
  readonly box: Box3;
  /** The vertex move of the compaction in progress. */
  dv: number;
}

interface Arena {
  readonly mesh: Mesh;
  /** The staging's region it draws: its live columns decide region culling. */
  readonly region: StagingRegion<MeshRegion>;
  /** The region origin in blocks: `(rx·128, −64, rz·128)`. */
  readonly origin: readonly [number, number, number];
  position: BufferAttribute;
  data: BufferAttribute;
  index: BufferAttribute;
  readonly vertices: FreeList;
  /** The free index ranges; a water arena keeps only the count, `free` (what its spans have not reserved). */
  readonly indices: FreeList;
  /** A water arena's shown spans in draw order, their index ranges ascending; null for the other passes. */
  readonly drawn: Span[] | null;
  /** The camera's column clamped to the region, 0 … 7 on each axis: the one `drawn` is ordered from (water only). */
  viewX: number;
  viewZ: number;
  /** Spans holding ranges (live columns, and removed ones with rows held). */
  readonly spans: Span[];
  /** The draw range's end: the end of the highest index range taken, in a water arena of the last shown span's. */
  highWater: number;
  /** The draw range's start: a water arena's first shown index, 0 for the other passes. */
  lowWater: number;
  /**
   * Per attribute (position, data, index): its next upload must send the whole array (after a compaction), so a write
   * adds no range until three's upload callback clears the flag.
   */
  readonly whole: [boolean, boolean, boolean];
  /** The geometry's culling sphere and box: the union of the shown spans'. */
  readonly sphere: Sphere;
  readonly box: Box3;
  /** Squared distance from the camera to the region centre, written by `sortTranslucent` (translucent arenas only). */
  d2: number;
  /** In the unculled list: written since three last uploaded all of it. */
  unculled: boolean;
}

interface MeshRegion {
  /** By pass; null until the region's first row of that pass. */
  readonly passes: Array<Arena | null>;
  /** Region culling (SP6b spec §8.4): its terrain and water arenas draw nothing; taken in re-apply `cullPass`. */
  culled: boolean;
  cullPass: number;
}

/** The geometry's position, data and index buffers in bytes. */
function bytesOf(g: BufferGeometry): number {
  return g.getAttribute('position').array.byteLength + g.getAttribute('data').array.byteLength + g.getIndex()!.array.byteLength;
}

/** An empty arena geometry of `vertices` and `indices` (the index zero: every triangle degenerate). */
function arenaGeometry(vertices: number, indices: number): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Uint16Array(4 * vertices), 4).setUsage(DynamicDrawUsage));
  g.setAttribute('data', new BufferAttribute(new Uint32Array(vertices), 1).setUsage(DynamicDrawUsage));
  g.setIndex(new BufferAttribute(new Uint32Array(indices), 1).setUsage(DynamicDrawUsage));
  g.setDrawRange(0, 0);
  return g;
}

const scratchSphere = new Sphere();
const scratchBox = new Box3();

/** RegionMesh over `materials`; `clock` (ms) times region culling's re-apply (`cullFilterMs`), null leaves it untimed. */
export function createRegionMesh(materials: MaterialSystem, clock: (() => number) | null = null): SectionRenderer {
  if (materials.variant !== 'mesh') throw new Error(`RegionMesh needs the 'mesh' material variant, got '${materials.variant}'`);
  const materialOf: Record<number, MaterialSystem['terrainOpaque']> = {
    [MESH_PASS_OPAQUE]: materials.terrainOpaque,
    [MESH_PASS_CUTOUT]: materials.terrainCutout,
    [MESH_PASS_TRANSLUCENT]: materials.water,
    [MESH_PASS_XRAY]: materials.xray,
  };
  const root = new Group();
  root.name = 'regionMesh';
  const built: Arena[] = [];
  const translucent: Arena[] = [];
  const unculled: Arena[] = [];
  const origin = [0, 0, 0];
  // The pass, vertices and indices of the last need found (columnNeed, rowNeed), for `structural`.
  let needPass = 0;
  let needVertices = 0;
  let needIndices = 0;
  // The X-ray's state (`setXray`): off, the X-ray arenas are invisible (three skips them: no draw call); on, the terrain
  // and water arenas draw nothing (`applyDrawRange`).
  let xrayShown = false;
  // The staging's cave culler (`setCuller`), the `shown` and `drawAll` the regions' culling was last taken from (a fresh
  // culler's: no walk completed, everything drawn), and the re-apply's count (`MeshRegion.cullPass`).
  let culler: CaveCuller | null = null;
  let cullShown = 0;
  let cullDrawAll = true;
  let cullPass = 0;
  // Whether the last re-apply culled any region, and the frame's figures written by `sortTranslucent`: [the culled
  // arenas' rows, the re-apply's ms] (a typed array: a double kept in a closure would be boxed on each write).
  let anyCulled = false;
  const cullStats = new Float64Array(2);
  // [the reveal's index bytes marked for upload since creation] (SP7b spec §13.4, rulings P53; a closure double would box).
  const revealBytes = new Float64Array(1);
  // The camera's column at the last `sortTranslucent` (a new water arena is ordered from it), and `layOut`'s copy of the
  // spans it moves, as large as the largest water index (made with it, so no frame allocates).
  let camCx = 0;
  let camCz = 0;
  let moving = new Uint32Array(0);

  const passOf = (c: Column, r: number): number => c.p.rows[r * ROW_INTS + 1]!;

  const place = (a: Arena): void => {
    a.mesh.position.set(a.origin[0] - origin[0]!, a.origin[1] - origin[1]!, a.origin[2] - origin[2]!);
  };
  /** Written in this call: drawn unculled until three has uploaded it (SP4b spec §3.9). */
  const touch = (a: Arena): void => {
    a.mesh.frustumCulled = false;
    if (!a.unculled) {
      a.unculled = true;
      unculled.push(a);
    }
  };
  /**
   * Marks `[start, start + count)` of attribute `k` (0 position, 1 data, 2 index) for three's next upload; on an
   * invisible arena, which three does not upload, past `HIDDEN_RANGES_MAX` ranges the attribute goes whole instead.
   */
  const mark = (a: Arena, k: 0 | 1 | 2, start: number, count: number): void => {
    const attribute = k === 0 ? a.position : k === 1 ? a.data : a.index;
    if (!a.whole[k]) {
      if (!a.mesh.visible && attribute.updateRanges.length >= HIDDEN_RANGES_MAX) {
        attribute.clearUpdateRanges();
        a.whole[k] = true;
      } else attribute.addUpdateRange(start, count);
    }
    attribute.needsUpdate = true;
  };
  /**
   * Three's upload of an attribute sends its ranges, or the whole array (its first upload, or no range after a
   * compaction), and then calls back: no range is left pending either way (r186's first upload keeps them).
   */
  const watchUploads = (a: Arena): void => {
    [a.position, a.data, a.index].forEach((attribute, k) => {
      attribute.onUpload(() => {
        attribute.clearUpdateRanges();
        a.whole[k] = false;
      });
    });
  };
  const pending = (a: Arena): boolean =>
    a.whole[0] || a.whole[1] || a.whole[2]
    || a.position.updateRanges.length > 0 || a.data.updateRanges.length > 0 || a.index.updateRanges.length > 0;

  const spanOf = (a: Arena, c: Column): Span | null => {
    for (let k = 0; k < a.spans.length; k++) if (a.spans[k]!.column === c) return a.spans[k]!;
    return null;
  };
  /** The vertices and indices of the column's non-empty rows of `pass` (its span's size), into needVertices/Indices. */
  const sizeOf = (c: Column, pass: number): void => {
    needVertices = 0;
    needIndices = 0;
    for (let r = 0, o = 0; r < c.rows; r++, o += ROW_INTS) {
      if (c.p.rows[o + 1] !== pass || rowIsEmpty(c.p, r)) continue;
      needVertices += c.p.rows[o + 3]!;
      needIndices += c.p.rows[o + 5]!;
    }
  };
  /** Whether `n` indices fit: a range free for them, or in a water arena, which can close its gaps, the count. */
  const indicesFit = (a: Arena, n: number): boolean => (a.drawn === null ? firstFit(a.indices, n) >= 0 : a.indices.free >= n);
  /**
   * The operation a span of needVertices and needIndices needs in `a`, or null when one fits: compaction when the free
   * space is ≥ 40 % of the arena (vertices and indices) and would hold the span (so it is fragmented), else growth.
   */
  const fitNeed = (a: Arena): StructuralKind | null => {
    if (firstFit(a.vertices, needVertices) >= 0 && indicesFit(a, needIndices)) return null;
    const v = a.vertices.free;
    const i = a.indices.free;
    const compact = v >= COMPACT_AT * a.data.count && i >= COMPACT_AT * a.index.count && v >= needVertices && i >= needIndices;
    return compact ? 'compact' : 'grow';
  };
  /** The operation the column's span of `pass` needs, or null (it has one, or one fits). */
  const passNeed = (c: Column, pass: number): StructuralKind | null => {
    const a = c.region.data.passes[pass] ?? null;
    needPass = pass;
    if (a === null) return 'create';
    if (spanOf(a, c) !== null) return null;
    sizeOf(c, pass);
    return fitNeed(a);
  };

  /** The arena's culling bounds: the union of its shown spans' (≤ 64 columns), recomputed on a reveal or a hide. */
  const bound = (a: Arena): void => {
    a.sphere.makeEmpty();
    a.box.makeEmpty();
    for (const s of a.spans) {
      if (!s.shown) continue;
      a.sphere.union(s.sphere);
      a.box.union(s.box);
    }
  };
  /**
   * The arena's draw range, its one writer (SP6b spec §8.4): (0, 0) for a terrain or water arena while the X-ray is on
   * (D24) or its region is culled (D23), else from the low to the high-water mark. An X-ray arena keeps its high-water
   * range; its toggle is `mesh.visible`.
   */
  const applyDrawRange = (a: Arena): void => {
    const drawsNothing = a.mesh.userData['pass'] !== MESH_PASS_XRAY && (xrayShown || a.region.data.culled);
    a.mesh.geometry.setDrawRange(drawsNothing ? 0 : a.lowWater, drawsNothing ? 0 : a.highWater - a.lowWater);
  };
  /** Some live column of region `g` has a section `k` draws (SP6b spec §8.1's rule): at most 64 × 24 reads. */
  const regionDrawn = (g: StagingRegion<MeshRegion>, k: CaveCuller): boolean => {
    const columns = g.columns;
    for (let i = 0; i < columns.length; i++) {
      const c = columns[i]!;
      const base = torusSlot(c.cx, c.cz) * SECTIONS;
      for (let sy = 0; sy < SECTIONS; sy++) if (k.drawnAt(base + sy)) return true;
    }
    return false;
  };
  /**
   * Region culling's re-apply (SP6b spec §8.4, the plan's Spec correction 23): on a frame where the culler's `shown` or
   * `drawAll` changed, each region with a terrain or water arena is judged again (once) and every such arena's draw
   * range re-applied, so a culled arena comes back the frame a walk reaches it or `drawAll` is set; otherwise nothing.
   */
  const applyCulling = (): void => {
    const k = culler;
    if (k === null || (k.shown === cullShown && k.drawAll === cullDrawAll)) return;
    cullShown = k.shown;
    cullDrawAll = k.drawAll;
    cullPass++;
    anyCulled = false;
    for (let i = 0; i < built.length; i++) {
      const a = built[i]!;
      if (a.mesh.userData['pass'] === MESH_PASS_XRAY) continue;
      const g = a.region;
      if (g.data.cullPass !== cullPass) {
        g.data.cullPass = cullPass;
        g.data.culled = !k.drawAll && !regionDrawn(g, k);
      }
      if (g.data.culled) anyCulled = true;
      applyDrawRange(a);
    }
  };
  /** The rows of the shown spans in the terrain and water arenas of culled regions (`culledSections`). */
  const culledRows = (): number => {
    let n = 0;
    for (let i = 0; i < built.length; i++) {
      const a = built[i]!;
      if (a.mesh.userData['pass'] === MESH_PASS_XRAY || !a.region.data.culled) continue;
      const spans = a.spans;
      for (let j = 0; j < spans.length; j++) if (spans[j]!.shown) n += spans[j]!.held;
    }
    return n;
  };
  const setHighWater = (a: Arena): void => {
    let hw = 0;
    if (a.drawn === null) {
      for (const s of a.spans) hw = Math.max(hw, s.i0 + s.iN);
    } else if (a.drawn.length > 0) {
      const last = a.drawn[a.drawn.length - 1]!;
      a.lowWater = a.drawn[0]!.i0;
      hw = last.i0 + last.iN;
    } else a.lowWater = 0;
    a.highWater = hw;
    applyDrawRange(a);
  };

  /** Water: the camera's column clamped to the arena's region (every column outside gives the order of the nearest one). */
  const viewOf = (cam: number, r: number): number => Math.min(REGION_COLUMNS - 1, Math.max(0, cam - REGION_COLUMNS * r));
  /** Water: whether column `x` is drawn after `y`: it is nearer to the camera's column, or as near with the higher cz, cx. */
  const drawnAfter = (a: Arena, x: Column, y: Column): boolean => {
    const dx = Math.abs((x.cx & 7) - a.viewX) + Math.abs((x.cz & 7) - a.viewZ);
    const dy = Math.abs((y.cx & 7) - a.viewX) + Math.abs((y.cz & 7) - a.viewZ);
    return dx !== dy ? dx < dy : x.cz !== y.cz ? x.cz > y.cz : x.cx > y.cx;
  };
  /** Water: the index space the drawn spans [l, r) have between their neighbours: its start and its end. */
  const roomStart = (a: Arena, l: number): number => (l > 0 ? a.drawn![l - 1]!.i0 + a.drawn![l - 1]!.iN : 0);
  const roomEnd = (a: Arena, r: number): number => (r < a.drawn!.length ? a.drawn![r]!.i0 : a.index.count);
  /**
   * Water: lays the drawn spans [l, r) out in their order over the space between their neighbours, which holds them, with
   * even gaps of at most `WATER_GAP` where the space is open (the arena's ends, whose leftover stays outside). Places are
   * whole quads (6 indices), so a triangle never straddles two spans. A span without a place (`i0` −1) only gets one.
   * One update range, from the first index touched to the last.
   */
  const layOut = (a: Arena, l: number, r: number): void => {
    const drawn = a.drawn!;
    const index = a.index.array as Uint32Array;
    const n = r - l;
    let sum = 0;
    let lo = a.index.count;
    let hi = 0;
    for (let k = l; k < r; k++) {
      const s = drawn[k]!;
      sum += s.iN;
      if (s.i0 < 0) continue;
      lo = Math.min(lo, s.i0);
      hi = Math.max(hi, s.i0 + s.iN);
    }
    const start = roomStart(a, l);
    const end = roomEnd(a, r);
    const free = end - start - sum;
    const even = free / (n + 1);
    const first = l === 0;
    const last = r === drawn.length;
    const gap = 6 * Math.floor((first || last ? Math.min(even, (WATER_GAP * sum) / n) : even) / 6);
    let at = start + gap;
    if (first) at = 6 * Math.floor((last ? (free - gap * (n - 1)) / 2 : free - gap * n) / 6);
    const from = lo;
    for (let k = from; k < hi; k++) moving[k - from] = index[k]!;
    if (hi > from) index.fill(0, from, hi);
    lo = Math.min(lo, at);
    for (let k = l; k < r; k++) {
      const s = drawn[k]!;
      if (s.i0 >= 0) for (let j = 0, src = s.i0 - from; j < s.iN; j++) index[at + j] = moving[src + j]!;
      s.i0 = at;
      at += s.iN;
      hi = Math.max(hi, at);
      at += gap;
    }
    mark(a, 2, lo, hi - lo);
    touch(a);
  };
  /**
   * Water: gives span `s`, about to be shown, its place in the draw order. The window of spans laid out again grows from
   * `s` alone, by the cheaper neighbour, until its space holds it; the whole arena always does (`indicesFit`).
   */
  const placeWater = (a: Arena, s: Span): void => {
    const drawn = a.drawn!;
    let k = drawn.length;
    while (k > 0 && drawnAfter(a, drawn[k - 1]!.column, s.column)) k--;
    drawn.splice(k, 0, s);
    let l = k;
    let r = k + 1;
    let sum = s.iN;
    while (roomEnd(a, r) - roomStart(a, l) < sum) {
      const before = l > 0 ? drawn[l - 1]!.iN : Number.POSITIVE_INFINITY;
      const after = r < drawn.length ? drawn[r]!.iN : Number.POSITIVE_INFINITY;
      if (before <= after) l--;
      else r++;
      sum += Math.min(before, after);
    }
    layOut(a, l, r);
    setHighWater(a);
  };
  /**
   * Water: the drawn spans put in order for a new `viewX`, `viewZ` (an insertion sort in place), and those from the first
   * that changed places to the last laid out again; nothing is written when none did.
   */
  const reorderWater = (a: Arena): void => {
    const drawn = a.drawn!;
    let l = drawn.length;
    let r = 0;
    for (let i = 1; i < drawn.length; i++) {
      const s = drawn[i]!;
      let j = i - 1;
      for (; j >= 0 && drawnAfter(a, drawn[j]!.column, s.column); j--) drawn[j + 1] = drawn[j]!;
      if (j + 1 === i) continue;
      drawn[j + 1] = s;
      l = Math.min(l, j + 1);
      r = i + 1;
    }
    if (r === 0) return;
    layOut(a, l, r);
    setHighWater(a);
  };

  /** A new arena of the pass's reservation in the column's region (structural). */
  const create = (c: Column, pass: number): Arena => {
    const g = c.region;
    const [vertices, indices] = RESERVATION[pass]!;
    const geometry = arenaGeometry(vertices, indices);
    const sphere = new Sphere().makeEmpty();
    const box = new Box3();
    geometry.boundingSphere = sphere;
    geometry.boundingBox = box;
    const mesh = new Mesh(geometry, materialOf[pass]);
    mesh.name = `region ${g.rx},${g.rz} pass ${pass}`;
    mesh.userData['rx'] = g.rx;
    mesh.userData['rz'] = g.rz;
    mesh.userData['pass'] = pass;
    if (pass === MESH_PASS_XRAY) {
      mesh.renderOrder = XRAY_ORDER;
      mesh.visible = xrayShown;
    }
    mesh.scale.setScalar(1 / UNITS);
    const a: Arena = {
      mesh, region: g, origin: regionOrigin(g.rx, g.rz),
      position: geometry.getAttribute('position') as BufferAttribute,
      data: geometry.getAttribute('data') as BufferAttribute,
      index: geometry.getIndex()!,
      vertices: createFreeList(vertices), indices: createFreeList(indices), spans: [], highWater: 0, lowWater: 0,
      drawn: pass === MESH_PASS_TRANSLUCENT ? [] : null, viewX: viewOf(camCx, g.rx), viewZ: viewOf(camCz, g.rz),
      whole: [false, false, false], sphere, box, d2: 0, unculled: false,
    };
    watchUploads(a);
    place(a);
    g.data.passes[pass] = a;
    built.push(a);
    if (pass === MESH_PASS_TRANSLUCENT) {
      translucent.push(a);
      if (indices > moving.length) moving = new Uint32Array(indices);
    }
    root.add(mesh);
    touch(a);
    return a;
  };

  /**
   * Compaction in place (structural): the spans move down in vertex order and in index order (`copyWithin`; a shown
   * span's index values are rebased by its vertex move), the stale index tail is zeroed (water's spans keep their index
   * places: only the values are rebased), and every attribute is uploaded whole (`clearUpdateRanges()`, then
   * `needsUpdate`); no array is reallocated.
   */
  const compact = (a: Arena): void => {
    const position = a.position.array as Uint16Array;
    const data = a.data.array as Uint32Array;
    const index = a.index.array as Uint32Array;
    a.spans.sort((x, y) => x.v0 - y.v0);
    let v = 0;
    for (const s of a.spans) {
      s.dv = v - s.v0;
      if (s.dv !== 0) {
        position.copyWithin(4 * v, 4 * s.v0, 4 * (s.v0 + s.vn));
        data.copyWithin(v, s.v0, s.v0 + s.vn);
        s.v0 = v;
      }
      v += s.vn;
    }
    if (a.drawn === null) {
      a.spans.sort((x, y) => x.i0 - y.i0);
      let i = 0;
      for (const s of a.spans) {
        if (i !== s.i0) index.copyWithin(i, s.i0, s.i0 + s.iN);
        s.i0 = i;
        i += s.iN;
      }
      // Free index space holds zeros, so a span taken there is hidden until its reveal.
      index.fill(0, i, a.highWater);
      resetFreeList(a.indices, i, a.index.count);
    }
    for (const s of a.spans) if (s.shown && s.dv !== 0) for (let k = s.i0; k < s.i0 + s.iN; k++) index[k] = index[k]! + s.dv;
    resetFreeList(a.vertices, v, a.data.count);
    setHighWater(a);
    [a.position, a.data, a.index].forEach((attribute, k) => {
      attribute.clearUpdateRanges();
      attribute.needsUpdate = true;
      a.whole[k] = true;
    });
    touch(a);
  };

  /**
   * Growth × 1.5 (structural): a new geometry with new attributes, the spans copied in at the same places (the whole
   * old arrays: free index space is zero), `mesh.geometry = next` and the old geometry disposed in the same call.
   */
  const grow = (a: Arena): void => {
    const prev = a.mesh.geometry;
    const vertices = a.data.count;
    const indices = a.index.count;
    const next = arenaGeometry(Math.ceil(vertices * GROWTH), Math.ceil(indices * GROWTH));
    (next.getAttribute('position').array as Uint16Array).set(a.position.array as Uint16Array);
    (next.getAttribute('data').array as Uint32Array).set(a.data.array as Uint32Array);
    (next.getIndex()!.array as Uint32Array).set(a.index.array as Uint32Array);
    next.boundingSphere = a.sphere;
    next.boundingBox = a.box;
    a.position = next.getAttribute('position') as BufferAttribute;
    a.data = next.getAttribute('data') as BufferAttribute;
    a.index = next.getIndex()!;
    a.whole.fill(false);
    watchUploads(a);
    giveRange(a.vertices, vertices, a.data.count - vertices);
    giveRange(a.indices, indices, a.index.count - indices);
    if (a.drawn !== null && a.index.count > moving.length) moving = new Uint32Array(a.index.count);
    a.mesh.geometry = next;
    prev.dispose();
    setHighWater(a);
    touch(a);
  };

  const backend: RegionBackend<MeshRegion> = {
    newRegion: () => ({ passes: [null, null, null, null], culled: false, cullPass: 0 }),
    columnNeed(c) {
      for (const pass of PASSES) {
        let any = false;
        for (let r = c.uploaded; r < c.rows && !any; r++) any = passOf(c, r) === pass && !rowIsEmpty(c.p, r);
        if (!any) continue;
        const k = passNeed(c, pass);
        if (k !== null) return k;
      }
      return null;
    },
    rowNeed(c, r) {
      return passNeed(c, passOf(c, r));
    },
    structural(c, kind) {
      const pass = needPass;
      if (kind === 'create') return bytesOf(create(c, pass).mesh.geometry);
      const a = c.region.data.passes[pass] ?? null;
      if (a === null) throw new Error(`no pass ${pass} arena in region (${c.region.rx}, ${c.region.rz}) for '${kind}'`);
      if (kind === 'compact') compact(a);
      else if (kind === 'grow') grow(a);
      else throw new Error(`RegionMesh has no '${kind}' (RegionBatch's)`);
      return bytesOf(a.mesh.geometry);
    },
    upload(c, r) {
      const o = r * ROW_INTS;
      const p = c.p;
      const pass = p.rows[o + 1]!;
      const a = c.region.data.passes[pass]!;
      let s = spanOf(a, c);
      if (s === null) {
        // The column's first row of the pass takes the whole span (rowNeed found that it fits); water's index range is
        // counted now and placed at the reveal.
        sizeOf(c, pass);
        const fits = indicesFit(a, needIndices);
        const v0 = takeFirstFit(a.vertices, needVertices);
        if (v0 < 0 || !fits) throw new Error(`column (${c.cx}, ${c.cz}) found no pass ${pass} range`);
        let i0 = -1;
        if (a.drawn === null) i0 = takeFirstFit(a.indices, needIndices);
        else a.indices.free -= needIndices;
        s = {
          column: c, pass, v0, vn: needVertices, i0, iN: needIndices, vUsed: 0, iUsed: 0, held: 0, shown: false,
          sphere: new Sphere().makeEmpty(), box: new Box3(), dv: 0,
        };
        a.spans.push(s);
        if (a.drawn === null && i0 + needIndices > a.highWater) {
          a.highWater = i0 + needIndices;
          applyDrawRange(a);
        }
      }
      const vertexStart = p.rows[o + 2]!;
      const vertexCount = p.rows[o + 3]!;
      const indexCount = p.rows[o + 5]!;
      // The section's place in its region: cx − rx·8, the same as cx & 7 for negative cx too.
      const ox = (c.cx & 7) * SECTION_UNITS;
      const oy = p.rows[o]! * SECTION_UNITS;
      const oz = (c.cz & 7) * SECTION_UNITS;
      const position = a.position.array as Uint16Array;
      const v = s.v0 + s.vUsed;
      for (let k = 0, src = 4 * vertexStart, dst = 4 * v; k < vertexCount; k++, src += 4, dst += 4) {
        position[dst] = p.position[src]! + ox;
        position[dst + 1] = p.position[src + 1]! + oy;
        position[dst + 2] = p.position[src + 2]! + oz;
        position[dst + 3] = 0;
      }
      (a.data.array as Uint32Array).set(p.data.subarray(vertexStart, vertexStart + vertexCount), v);
      mark(a, 0, 4 * v, 4 * vertexCount);
      mark(a, 1, v, vertexCount);
      c.ids[2 * r] = s.iUsed;
      c.ids[2 * r + 1] = indexCount;
      s.vUsed += vertexCount;
      s.iUsed += indexCount;
      s.held++;
      // The section's sphere and its cube clipped to the section, at the section's place in the region; `union`
      // copies into the empty sphere (radius −1) the first time.
      rowBounds(p, r, ox, oy, oz, scratchSphere, scratchBox);
      s.sphere.union(scratchSphere);
      s.box.union(scratchBox);
      touch(a);
    },
    reveal(c) {
      for (const pass of PASSES) {
        const a = c.region.data.passes[pass] ?? null;
        const s = a === null ? null : spanOf(a, c);
        if (a === null || s === null) continue;
        // The pass's rows lie in payload order from v0: each row's indices rebased by its first vertex.
        if (a.drawn === null) mark(a, 2, s.i0, s.iN);
        else placeWater(a, s);
        const index = a.index.array as Uint32Array;
        let v = s.v0;
        for (let r = c.released, o = r * ROW_INTS; r < c.uploaded; r++, o += ROW_INTS) {
          if (c.p.rows[o + 1] !== pass || c.ids[2 * r]! < 0) continue;
          const indexStart = c.p.rows[o + 4]!;
          const indexCount = c.p.rows[o + 5]!;
          for (let k = 0, dst = s.i0 + c.ids[2 * r]!; k < indexCount; k++, dst++) index[dst] = c.p.index[indexStart + k]! + v;
          v += c.p.rows[o + 3]!;
        }
        s.shown = true;
        bound(a);
        touch(a);
      }
    },
    hide(c) {
      for (const pass of PASSES) {
        const a = c.region.data.passes[pass] ?? null;
        const s = a === null ? null : spanOf(a, c);
        if (a === null || s === null || !s.shown) continue;
        (a.index.array as Uint32Array).fill(0, s.i0, s.i0 + s.iN);
        mark(a, 2, s.i0, s.iN);
        s.shown = false;
        if (a.drawn !== null) {
          a.drawn.splice(a.drawn.indexOf(s), 1);
          s.i0 = -1;
          setHighWater(a);
        }
        bound(a);
        touch(a);
      }
    },
    swap(prev, next) {
      // The swap (SP4c spec §5.3): `prev`'s index ranges zeroed and `next`'s rebased indices written in this one
      // call, two update ranges per pass (pinned by `regionMesh.test.ts`; water's overlap when `next` fits in the hole
      // `prev` leaves, and three merges them); the culling sphere follows the shown spans.
      backend.hide(prev);
      backend.reveal(next);
    },
    release(c, r) {
      if (c.ids[2 * r]! < 0) return;
      const a = c.region.data.passes[passOf(c, r)]!;
      const s = spanOf(a, c)!;
      c.ids[2 * r] = -1;
      c.ids[2 * r + 1] = -1;
      if (--s.held > 0) return;
      // The last row: both ranges back to the free lists (the index range holds zeros: never shown, or hidden).
      giveRange(a.vertices, s.v0, s.vn);
      if (a.drawn === null) giveRange(a.indices, s.i0, s.iN);
      else a.indices.free += s.iN;
      a.spans.splice(a.spans.indexOf(s), 1);
      setHighWater(a);
    },
    writeQuads(c, r, quads, from, n, originals) {
      if (c.ids[2 * r]! < 0) return false;
      const pass = passOf(c, r);
      const a = c.region.data.passes[pass] ?? null;
      const s = a === null ? null : spanOf(a, c);
      if (a === null || s === null || !s.shown) return false;
      if (n === 0) return true;
      const base = s.i0 + c.ids[2 * r]!;
      // The whole slice is checked before any quad is written, so a stray quad leaves no write without its range.
      const quadsIn = c.ids[2 * r + 1]! / 6;
      for (let i = from; i < from + n; i++) {
        const q = quads[i]!;
        if (!(q < quadsIn)) throw new RangeError(`reveal write: quad ${q} of row ${r} of column (${c.cx}, ${c.cz}), which holds ${quadsIn}`);
      }
      // The row's first vertex: the pass's rows lie in payload order from v0, as `reveal` lays them out.
      let v = s.v0;
      for (let k = c.released, o = k * ROW_INTS; k < r; k++, o += ROW_INTS) if (c.p.rows[o + 1] === pass && c.ids[2 * k]! >= 0) v += c.p.rows[o + 3]!;
      const index = a.index.array as Uint32Array;
      let runStart = 0;
      let runEnd = -1;
      for (let i = from; i < from + n; i++) {
        const at = base + 6 * quads[i]!;
        if (originals === null) index.fill(v, at, at + 6);
        else for (let k = 0; k < 6; k++) index[at + k] = v + originals[6 * i + k]!;
        if (at !== runEnd) {
          if (runEnd >= 0) {
            mark(a, 2, runStart, runEnd - runStart);
            revealBytes[0] += (runEnd - runStart) * index.BYTES_PER_ELEMENT;
          }
          runStart = at;
        }
        runEnd = at + 6;
      }
      mark(a, 2, runStart, runEnd - runStart);
      revealBytes[0] += (runEnd - runStart) * index.BYTES_PER_ELEMENT;
      touch(a);
      return true;
    },
    rowVisible(c, r) {
      if (c.ids[2 * r]! < 0) return false;
      const pass = passOf(c, r);
      const a = c.region.data.passes[pass] ?? null;
      // An X-ray arena's visibility is the X-ray's toggle, not a reveal: its rows read as they would with it on.
      if (a === null || !root.visible || !(a.mesh.visible || pass === MESH_PASS_XRAY) || a.mesh.parent !== root) return false;
      // The span's shown state, not its indices: a held row whose every quad is listed and hidden is drawn (SP7b).
      const s = spanOf(a, c);
      return s !== null && s.shown;
    },
    settle() {
      for (let i = unculled.length - 1; i >= 0; i--) {
        const a = unculled[i]!;
        if (pending(a)) continue;
        a.mesh.frustumCulled = true;
        a.unculled = false;
        const last = unculled.pop()!;
        if (i < unculled.length) unculled[i] = last;
      }
    },
    disposeRegion(g) {
      for (const a of g.data.passes) {
        if (a === null) continue;
        root.remove(a.mesh);
        a.mesh.geometry.dispose();
        built.splice(built.indexOf(a), 1);
        const t = translucent.indexOf(a);
        if (t >= 0) translucent.splice(t, 1);
        if (a.unculled) unculled.splice(unculled.indexOf(a), 1);
      }
      g.data.passes.fill(null);
    },
    hasPass(pass) {
      for (let i = 0; i < built.length; i++) if (built[i]!.mesh.userData['pass'] === pass) return true;
      return false;
    },
    standIn(pass) {
      // A Mesh over an arena geometry of one triangle, like a region's, over the pass's material.
      const geometry = arenaGeometry(3, 3);
      geometry.setDrawRange(0, 3);
      const mesh = new Mesh(geometry, materialOf[pass]);
      mesh.name = `stand-in pass ${pass}`;
      mesh.scale.setScalar(1 / UNITS);
      mesh.visible = false;
      return { object: mesh, dispose: () => geometry.dispose() };
    },
    setOrigin(x, y, z) {
      origin[0] = x;
      origin[1] = y;
      origin[2] = z;
      // The geometry's bounds are region-local, so the mesh matrix is all that moves.
      for (const a of built) place(a);
    },
    setXray(on) {
      xrayShown = on;
      // The X-ray arenas' toggle; the terrain and water arenas' draw ranges re-derived (D24).
      for (let i = 0; i < built.length; i++) {
        const a = built[i]!;
        if (a.mesh.userData['pass'] === MESH_PASS_XRAY) a.mesh.visible = on;
        else applyDrawRange(a);
      }
    },
    setCuller(k) {
      culler = k;
      // Judged again at the next frame's re-apply; detached, every region is drawn at once.
      cullShown = -1;
      if (k !== null) return;
      anyCulled = false;
      for (let i = 0; i < built.length; i++) {
        built[i]!.region.data.culled = false;
        applyDrawRange(built[i]!);
      }
    },
    sortTranslucent(camX, camY, camZ) {
      // The renderer's step before three's render, every frame after the culler's (SP6b spec §8.4): region culling first,
      // timed, then the frame's culled rows.
      const t0 = clock === null ? 0 : clock();
      applyCulling();
      cullStats[1] = clock === null ? 0 : clock() - t0;
      cullStats[0] = anyCulled ? culledRows() : 0;
      camCx = Math.floor((camX + origin[0]!) / 16);
      camCz = Math.floor((camZ + origin[2]!) / 16);
      // Region centres in the camera's frame: regionOrigin + (64, 192, 64) − floatingOrigin (ruling P17).
      for (let i = 0; i < translucent.length; i++) {
        const a = translucent[i]!;
        const dx = a.origin[0] + REGION_HALF_XZ - origin[0]! - camX;
        const dy = a.origin[1] + REGION_HALF_Y - origin[1]! - camY;
        const dz = a.origin[2] + REGION_HALF_XZ - origin[2]! - camZ;
        a.d2 = dx * dx + dy * dy + dz * dz;
        // Its columns, when the camera's column seen from the region changed; an arena that draws nothing waits.
        const vx = viewOf(camCx, a.region.rx);
        const vz = viewOf(camCz, a.region.rz);
        if ((vx === a.viewX && vz === a.viewZ) || xrayShown || a.region.data.culled) continue;
        a.viewX = vx;
        a.viewZ = vz;
        reorderWater(a);
      }
      // An insertion sort in place, stable as `Array.prototype.sort`, over an order that is mostly the last frame's:
      // `Array.prototype.sort` allocates its merge state on every call (about 840 B a frame on Node 24), which the frame
      // step at rest may not (SP4b D25; ruling P46's case runs this step).
      for (let i = 1; i < translucent.length; i++) {
        const a = translucent[i]!;
        let j = i - 1;
        for (; j >= 0 && fartherFirst(translucent[j]!, a) > 0; j--) translucent[j + 1] = translucent[j]!;
        translucent[j + 1] = a;
      }
      // three draws the transparent list by ascending renderOrder before depth: the farthest region gets 0. Only the
      // water's arenas are listed: the X-ray's keep `XRAY_ORDER`, above every one of them (SP6a spec §5.2).
      for (let k = 0; k < translucent.length; k++) translucent[k]!.mesh.renderOrder = k;
    },
    culledSections() {
      return cullStats[0]!;
    },
    revealUploadBytes() {
      return revealBytes[0]!;
    },
    cullFilterMs() {
      return cullStats[1]!;
    },
    gpuBytes() {
      let n = 0;
      for (const a of built) n += bytesOf(a.mesh.geometry);
      return n;
    },
  };
  return createStreamingRenderer<MeshRegion>('mesh', root, backend);
}

/** Farthest first; equal distances keep a stable order by region. */
const fartherFirst = (a: Arena, b: Arena): number =>
  b.d2 - a.d2 || a.origin[2] - b.origin[2] || a.origin[0] - b.origin[0];
