/**
 * The harness reference of the permanence classes (SP7c spec §2.3 "Checked by permanenceMismatch", §12.1; Task 23;
 * Spec correction 10), written independently of `src/sim/permanence.ts` (never imported here) over a caves region's
 * arrays, plain and slow:
 * - **Untagged proto water** (cave byte 0) takes its class from the quart corner nearest the voxel in its own column's
 *   sample (`buildColumnSample`; the corner the aquifer filled it from, `aquifer.ts`: lattice (⌊(lx + 1)/4⌋,
 *   ⌊(lz + 1)/4⌋), ties to the lower corner), by `waterLevel`'s classes (`columnPoint.ts`): `lakeMask` 1 → a lake,
 *   classed with its body by the window search below (SP7d spec D12: a lake is a path); else river wet → a river,
 *   permanent; else the sea, permanent. The rivers' and the sea's water, springs excepted, is **open water**.
 * - **Springs**: T's springs of the region (`springsOfRegion`) holding water, permanent; those with another spring
 *   among their 6 neighbours (two-faced, `A5.adjacentSprings`' rule) fail SP7b's predicate by design, so the runtime's
 *   rule 1 classes them as untagged water, and so does the reference: by their corner, under the sea, river or lake
 *   parts (Task 48 Step 0, rulings R20 m3; before it they were left out of every part). Springs are not open water.
 * - **Tagged proto water** (cave byte ≠ 0) **and lake water**, Point 2 (b) and SP7d spec D12: per column C holding
 *   either, a breadth-first search over 6-neighbours from each tagged or lake water voxel of C, through tagged and lake
 *   proto water alike inside C's 3 × 3 (full height; clipped to the region for the region's outer ring, whose classes
 *   reach no interior voxel); a component joins when one of its voxels is a 6-neighbour, inside that window, of open
 *   water (a lake is a path, never a target). Rule R-A′ (SP7d spec D11, D15): C's voxels of a component are
 *   permanent when it joins, reaches the window's outer ring, holds more than `PERMANENT_BODY_VOXELS` voxels, or does
 *   not fit R-A′'s footprint on x or z (with a = ⌊min/16⌋ over its extent on the axis: min and max in column a, or max
 *   in column a + 1 with min ≥ 16a + 1 and max ≤ 16a + 30; region-local blocks, which keep ⌊min/16⌋'s columns); the
 *   rest of C's tagged and lake water is finite. Plain bitsets over the region and a window-local visited array, no
 *   cache. The interior columns' components are counted, and each permanent one unjoined under its first reason of
 *   R-A′ (in the order joined, bound, size, footprint, as the runtime's stats count them): bound hits, size, footprint.
 * - **Non-proto water** (a generated flow; SP7f spec §7.2): permanent when `permanentFlowCodes`, the settle of the
 *   proto sources the window search leaves permanent (`withheld` names the others) and of the **orphans**, through
 *   generated water only, gives it the value of its settled byte or a fuller one; else finite. Fuller is the window's
 *   doing: D sees 5 × 5 columns, and a source farther off, which the reference sees, can feed the flow more (C7's
 *   seams). An orphan is a flow no generated water gives its value, its feeder past the window it was settled in; one
 *   whose feeder a lava contact took is none.
 * - **The global flood** (`farSeaCaveShare`): one breadth-first search per body over the whole region, through tagged
 *   and lake water alike (the window searches' path, SP7d spec D12), joined when a voxel of it is a 6-neighbour of open
 *   water anywhere in the region. Under R-A′ a finite body lies inside every window it occupies with its 6-neighbours,
 *   so the flood joins none (SP7d spec §9.2).
 * - **Lava** (SP7e spec §9.1, §15; Task 33): the bodies of standing tagged lava, 6-connected over the whole region, are
 *   **small** when they hold at most `PERMANENT_BODY_VOXELS` voxels and lie strictly inside the 3 × 3 columns round
 *   every column they occupy (a body at that square's outermost blocks may go on past it), else endless; open water
 *   beside them changes nothing. Untagged lava is a spring's, endless. A generated flow of lava is endless by the same
 *   rule as water's (SP7e spec §9.1: SP7f spec §7.2): when the settle of the endless sources and of the orphans gives
 *   it the value of its settled byte or a fuller one, else small. A contact takes no lava flow's feeder, since it stays
 *   lava, so an orphan of lava has no exception. A region's whole settle feeds every lava flow; D's bytes can leave an
 *   orphan (below). A body the region's edge cuts is judged by what is inside, as water's: one that reaches the
 *   interior from there is longer than the 3 × 3, so endless either way.
 * - **Contact rock** (SP8b1 spec §4.5, §6): the sources' classes are read in the protos as T left them, as the runtime reads
 *   them. The flows are the ones that D left: `permanentFlowCodes` takes D's bytes and the view with its rock laid
 *   (`generatedInto`, `rockedView`), so a source under rock feeds nothing. Where two columns' windows disagree (C7's seams),
 *   D's bytes can hold a lava flow that nothing feeds, an orphan.
 * `permanenceRegionCounts` compares the runtime's classes against it over every interior voxel holding settled water or
 * lava.
 */
import { buildColumnSample, latticeIndex, newColumnSample, riverWetAt, type ColumnSample } from '../../src/gen/column/columnStage';
import type { GenContext } from '../../src/gen/context';
import type { SpringList } from '../../src/gen/fluids/springs';
import { PERMANENT_BODY_VOXELS } from '../../src/sim/simLimits';
import { FLUID_LAVA, FLUID_WATER, fluidType, fluidUnsettled, hasFluid } from '../../src/world/blocks/fluid';
import { OFFER_STRIDE, ruleOffers } from '../../src/world/blocks/fluidRules';
import { ICE } from '../../src/world/blocks/index';
import { referenceSettleKey } from './refs';
import type { RegionView } from './regionView';
import { codeOf, openSources, sparseSettle } from './seams';
import { protoRuleReader, regionVoxelOf, type WaterBox } from './water';

/**
 * One region's permanence counts on its interior (SP7c spec §12.1; Task 23): every field structured-cloneable and
 * independent of the worker count. Each `[n, mismatch]` is the class's voxels and those whose runtime class (a missing
 * one included, but a flow's: `flowMissing`) differs from the reference's.
 */
export interface PermanenceRegionCounts {
  /** T's water springs (adjacent ones left out): runtime not permanent. */
  spring: [n: number, mismatch: number];
  /** Untagged non-spring proto water at sea or lake corners (the sea/lake boundary, §10), two-faced springs included. */
  sea: [number, number];
  /** Untagged non-spring proto water at river corners. */
  river: [number, number];
  /** Tagged proto water, against its column's window search. */
  tagged: [number, number];
  /** Non-proto water that permanent water gives its value or more (`permanentFlowCodes`; reference permanent), and the rest (finite). */
  flowPermanent: [number, number];
  flowFinite: [number, number];
  /**
   * Of those two, the voxels the runtime gives no class: its walk needs a proto outside the region (a source in the
   * region's outermost ring reads its 3 × 3), as a tick would wait for it. Not a mismatch: no class is wrong.
   */
  flowMissing: number;
  /** Lava, standing and flowing together (SP7e spec §15), and the voxels of it the runtime gives no class: no mismatch. */
  lava: [number, number];
  lavaMissing: number;
  /**
   * The interior columns' search components, and the unjoined permanent ones under their first reason of R-A′ (SP7d
   * spec §9.1): reaching their window's outer ring, over `PERMANENT_BODY_VOXELS`, outside the footprint.
   */
  components: number;
  componentsAtBound: number;
  componentsBySize: number;
  componentsByFootprint: number;
  /** Interior tagged water the reference classifies finite, and of it the water whose global body joins open water. */
  taggedFinite: number;
  taggedFiniteJoinedGlobally: number;
  /** The runtime's connection searches (`Permanence.stats`) for the water, before the lava is asked, and the most voxels one visited. */
  searches: number;
  searchVisitsMax: number;
  /** Mismatches (and flows and lava with no class): world voxel, class, runtime class (1 permanent, 0 finite, −1 missing), reference class; ≤ 20 per class. */
  examples: Array<[x: number, y: number, z: number, cls: string, runtime: number, ref: number]>;
}

/** The reference's groups of a voxel of the region (`PermanenceReference.group`). */
export const GROUP_NONE = 0, GROUP_TAGGED = 1, GROUP_SEA = 2, GROUP_RIVER = 3, GROUP_LAKE = 4, GROUP_SPRING = 5, GROUP_ADJACENT_SPRING = 6, GROUP_LAVA = 7;

/** The reference over one region (`permanenceReference`), keyed as `referenceSettleKey(view, …)`. */
export interface PermanenceReference {
  /** The proto fluid's group at a key (`GROUP_*`; `GROUP_LAVA` all proto lava; `GROUP_NONE` without proto fluid). */
  group(key: number): number;
  /** Whether the reference classifies the proto fluid at `key` permanent (false without proto fluid). */
  protoPermanent(key: number): boolean;
  /**
   * Whether `permanentFlowCodes` withholds the proto source at `key`: tagged or lake water whose body the reference
   * classifies finite, or small lava.
   */
  withheld(key: number): boolean;
  /** Whether the tagged or lake water at `key` lies in a body that the global flood joins to open water. */
  joinedGlobally(key: number): boolean;
  /**
   * The interior columns' search components, and the unjoined permanent ones under their first reason of R-A′: the
   * bound hits, then by size, then by footprint.
   */
  readonly components: number;
  readonly componentsAtBound: number;
  readonly componentsBySize: number;
  readonly componentsByFootprint: number;
}

const WATER = FLUID_WATER;
const LAVA = FLUID_LAVA;
const HEIGHT = 384;
const Y0 = -64;

const bitAt = (a: Uint8Array, k: number): boolean => (a[k >> 3]! & (1 << (k & 7))) !== 0;
const setBit = (a: Uint8Array, k: number): void => { a[k >> 3]! |= 1 << (k & 7); };
const clearBit = (a: Uint8Array, k: number): void => { a[k >> 3]! &= ~(1 << (k & 7)); };

/** The six neighbour steps of the searches, in their order: +x, −x, +z, −z, +y, −y. */
const STEP_X = [1, -1, 0, 0, 0, 0] as const;
const STEP_Y = [0, 0, 0, 0, 1, -1] as const;
const STEP_Z = [0, 0, 1, -1, 0, 0] as const;

/** The corner (lattice index) the aquifer filled column voxel (lx, lz) from: the nearest quart corner, ties low. */
const cornerOf = (lx: number, lz: number): number => latticeIndex((lx + 1) >> 2, (lz + 1) >> 2);

/**
 * Whether an extent lo … hi on one axis fits rule R-A′'s footprint (SP7d spec D11): within the 16-block column holding
 * lo, or reaching into the next column while starting at least 1 past the first's start and ending at most 30 past it.
 * For a connected body that is the same as lying strictly inside the 3 columns round every one it occupies, off their
 * outermost blocks, where it may go on past them: the lava's rule (SP7e spec §9.1).
 */
const fitsFootprint = (lo: number, hi: number): boolean => {
  const a = Math.floor(lo / 16);
  if (hi < 16 * (a + 1)) return true;
  return lo >= 16 * a + 1 && hi <= 16 * a + 30;
};

/** The reference's group of untagged non-spring water at corner `k` of sample `s`, by `waterLevel`'s classes. */
const cornerGroup = (s: ColumnSample, k: number): number => (s.f.lakeMask[k] === 1 ? GROUP_LAKE : riverWetAt(s, k) ? GROUP_RIVER : GROUP_SEA);

/**
 * The reference over the view's region (the module comment): its groups from the proto and the samples (built from
 * `ctx` for the columns holding untagged water), the window searches of every column, the global flood, and the bodies of
 * tagged lava with the small ones among them. `springs` are `springsOfRegion`'s over the same view (keyed
 * `referenceSettleKey`); `interior` (`interiorOf`) names the columns whose components are counted.
 */
export function permanenceReference(view: RegionView, interior: WaterBox, springs: SpringList, ctx: GenContext): PermanenceReference {
  const W = 16 * view.w;
  const D = 16 * view.h;
  const layer = W * D;
  const n = layer * HEIGHT;
  const bytes = (n + 7) >> 3;
  const tagged = new Uint8Array(bytes);
  const open = new Uint8Array(bytes);
  const lake = new Uint8Array(bytes);
  /** The window searches' permanent voxels: tagged and lake water alike (SP7d D12), each by its own column's search. */
  const taggedPerm = new Uint8Array(bytes);
  const joined = new Uint8Array(bytes);
  /** All proto lava, the tagged lava no body has taken yet, and the small bodies' voxels. */
  const lava = new Uint8Array(bytes);
  const lavaLeft = new Uint8Array(bytes);
  const lavaSmall = new Uint8Array(bytes);
  const lavaTagged: number[] = [];

  // The springs: T's water springs, two-faced ones apart (classed below as untagged water by their corner).
  const all = new Set<number>();
  for (let i = 0; i < springs.n; i++) all.add(springs.pos[i]!);
  const springAt = new Map<number, number>();
  for (let i = 0; i < springs.n; i++) {
    const k = springs.pos[i]!;
    const x = k % W;
    const z = Math.floor(k / W) % D;
    const l = Math.floor(k / layer);
    const col = view.store.proto(view.cx0 + (x >> 4), view.cz0 + (z >> 4))!;
    if (fluidType(col.fluid(x & 15, l + Y0, z & 15)) !== WATER || !hasFluid(col.fluid(x & 15, l + Y0, z & 15))) continue;
    const near = (dx: number, dy: number, dz: number): boolean => {
      const xx = x + dx, zz = z + dz, ll = l + dy;
      return xx >= 0 && xx < W && zz >= 0 && zz < D && ll >= 0 && ll < HEIGHT && all.has((ll * D + zz) * W + xx);
    };
    const adjacent = near(1, 0, 0) || near(-1, 0, 0) || near(0, 1, 0) || near(0, -1, 0) || near(0, 0, 1) || near(0, 0, -1);
    springAt.set(k, adjacent ? GROUP_ADJACENT_SPRING : GROUP_SPRING);
  }

  // The groups from the proto: tagged, open (sea or river) and lake bits; the samples of the columns holding untagged water.
  const samples = new Map<number, ColumnSample>();
  const sampleOf = (cx: number, cz: number): ColumnSample => {
    const key = (cz - view.cz0) * view.w + (cx - view.cx0);
    let s = samples.get(key);
    if (s === undefined) {
      s = buildColumnSample(ctx, cx, cz, newColumnSample());
      samples.set(key, s);
    }
    return s;
  };
  /** Per column (view order), whether it holds tagged or lake water (its window search runs). */
  const hasTagged = new Uint8Array(view.w * view.h);
  /** The tagged and lake water voxels: the global flood's largest body. */
  let pathCount = 0;
  const icx0 = interior.x0 >> 4, icx1 = interior.x1 >> 4, icz0 = interior.z0 >> 4, icz1 = interior.z1 >> 4;
  for (let cz = view.cz0; cz < view.cz0 + view.h; cz++) {
    for (let cx = view.cx0; cx < view.cx0 + view.w; cx++) {
      const col = view.store.proto(cx, cz);
      if (col === null) throw new Error(`permanenceReference: column (${cx}, ${cz}) has no proto set`);
      const bx = 16 * (cx - view.cx0);
      const bz = 16 * (cz - view.cz0);
      for (let sy = 0; sy < 24; sy++) {
        const sf = col.sectionFluid(sy);
        if (typeof sf === 'number' && !hasFluid(sf)) continue;
        const sc = col.sectionCave(sy);
        for (let i = 0; i < 4096; i++) {
          const f = typeof sf === 'number' ? sf : sf[i]!;
          if (!hasFluid(f)) continue;
          const lx = i & 15;
          const lz = (i >> 4) & 15;
          const k = ((16 * sy + (i >> 8)) * D + bz + lz) * W + bx + lx;
          if (fluidType(f) === LAVA) {
            setBit(lava, k);
            if ((typeof sc === 'number' ? sc : sc[i]!) !== 0) {
              setBit(lavaLeft, k);
              lavaTagged.push(k);
            }
            continue;
          }
          if ((typeof sc === 'number' ? sc : sc[i]!) !== 0) {
            setBit(tagged, k);
            pathCount++;
            hasTagged[(cz - view.cz0) * view.w + (cx - view.cx0)] = 1;
            continue;
          }
          if (springAt.get(k) === GROUP_SPRING) continue;
          const g = cornerGroup(sampleOf(cx, cz), cornerOf(lx, lz));
          if (g === GROUP_LAKE) {
            // Lake water: a path of its column's window search, classed with its body there (SP7d D12).
            setBit(lake, k);
            pathCount++;
            hasTagged[(cz - view.cz0) * view.w + (cx - view.cx0)] = 1;
          } else {
            setBit(open, k);
          }
        }
      }
    }
  }

  // The bodies of tagged lava over the whole region, each small or endless as one.
  for (const k0 of lavaTagged) {
    if (!bitAt(lavaLeft, k0)) continue;
    const pool = [k0];
    clearBit(lavaLeft, k0);
    let minX = W, maxX = -1, minZ = D, maxZ = -1;
    for (let head = 0; head < pool.length; head++) {
      const k = pool[head]!;
      const x = k % W;
      const z = Math.floor(k / W) % D;
      const y = Math.floor(k / layer);
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minZ = Math.min(minZ, z);
      maxZ = Math.max(maxZ, z);
      for (let d = 0; d < 6; d++) {
        const nx = x + STEP_X[d]!, ny = y + STEP_Y[d]!, nz = z + STEP_Z[d]!;
        if (nx < 0 || nx >= W || nz < 0 || nz >= D || ny < 0 || ny >= HEIGHT) continue;
        const nk = (ny * D + nz) * W + nx;
        if (!bitAt(lavaLeft, nk)) continue;
        clearBit(lavaLeft, nk);
        pool.push(nk);
      }
    }
    const small = pool.length <= PERMANENT_BODY_VOXELS && fitsFootprint(minX, maxX) && fitsFootprint(minZ, maxZ);
    if (small) for (const k of pool) setBit(lavaSmall, k);
  }

  /** Whether region key `k` is a path of the searches: tagged proto water or lake water (SP7d D12). */
  const pathAt = (k: number): boolean => bitAt(tagged, k) || bitAt(lake, k);

  // The global flood: each body of tagged and lake water over the whole region, joined when it touches open water. It
  // runs before the window searches and marks the voxels it has seen in `taggedPerm`, cleared after it (the searches
  // fill it), so it needs no bitset of its own.
  const seen = taggedPerm;
  const body = new Int32Array(Math.max(1, pathCount));
  for (let k0 = 0; k0 < n; k0++) {
    if (!pathAt(k0) || bitAt(seen, k0)) continue;
    setBit(seen, k0);
    let tail = 0;
    body[tail++] = k0;
    let isJoined = false;
    for (let head = 0; head < tail; head++) {
      const k = body[head]!;
      const x = k % W;
      const z = Math.floor(k / W) % D;
      const y = Math.floor(k / layer);
      for (let d = 0; d < 6; d++) {
        const nx = x + STEP_X[d]!, ny = y + STEP_Y[d]!, nz = z + STEP_Z[d]!;
        if (nx < 0 || nx >= W || nz < 0 || nz >= D || ny < 0 || ny >= HEIGHT) continue;
        const nk = (ny * D + nz) * W + nx;
        if (pathAt(nk)) {
          if (!bitAt(seen, nk)) {
            setBit(seen, nk);
            body[tail++] = nk;
          }
        } else if (bitAt(open, nk)) {
          isJoined = true;
        }
      }
    }
    if (isJoined) for (let h = 0; h < tail; h++) setBit(joined, body[h]!);
  }
  seen.fill(0);

  // The window search of every column holding tagged or lake water (counted on the interior's columns): seeds and
  // path tagged ∪ lake, target open water.
  const visited = new Uint8Array(48 * 48 * HEIGHT);
  const queue = new Int32Array(48 * 48 * HEIGHT);
  let components = 0;
  let componentsAtBound = 0;
  let componentsBySize = 0;
  let componentsByFootprint = 0;
  for (let cz = view.cz0; cz < view.cz0 + view.h; cz++) {
    for (let cx = view.cx0; cx < view.cx0 + view.w; cx++) {
      if (hasTagged[(cz - view.cz0) * view.w + (cx - view.cx0)] === 0) continue;
      const counted = cx >= icx0 && cx < icx1 && cz >= icz0 && cz < icz1;
      const bx = 16 * (cx - view.cx0);
      const bz = 16 * (cz - view.cz0);
      // The window: C's 3 × 3 in region-local blocks, clipped to the region; its full extent for the bound.
      const wx0 = Math.max(0, bx - 16), wx1 = Math.min(W, bx + 32), wz0 = Math.max(0, bz - 16), wz1 = Math.min(D, bz + 32);
      const ww = wx1 - wx0;
      const wd = wz1 - wz0;
      visited.fill(0, 0, ww * wd * HEIGHT);
      const vi = (x: number, l: number, z: number): number => (l * wd + (z - wz0)) * ww + (x - wx0);
      for (let l = 0; l < HEIGHT; l++) {
        for (let lz = 0; lz < 16; lz++) {
          for (let lx = 0; lx < 16; lx++) {
            const x0 = bx + lx, z0 = bz + lz;
            const k0 = (l * D + z0) * W + x0;
            if (!pathAt(k0) || visited[vi(x0, l, z0)] === 1) continue;
            visited[vi(x0, l, z0)] = 1;
            let tail = 0;
            queue[tail++] = k0;
            let isJoined = false;
            let atBound = false;
            let minX = x0, maxX = x0, minZ = z0, maxZ = z0;
            for (let head = 0; head < tail; head++) {
              const k = queue[head]!;
              const x = k % W;
              const z = Math.floor(k / W) % D;
              const y = Math.floor(k / layer);
              if (x === bx - 16 || x === bx + 31 || z === bz - 16 || z === bz + 31) atBound = true;
              minX = Math.min(minX, x);
              maxX = Math.max(maxX, x);
              minZ = Math.min(minZ, z);
              maxZ = Math.max(maxZ, z);
              for (let d = 0; d < 6; d++) {
                const nx = x + STEP_X[d]!, ny = y + STEP_Y[d]!, nz = z + STEP_Z[d]!;
                if (nx < wx0 || nx >= wx1 || nz < wz0 || nz >= wz1 || ny < 0 || ny >= HEIGHT) continue;
                const nk = (ny * D + nz) * W + nx;
                if (pathAt(nk)) {
                  const v = vi(nx, ny, nz);
                  if (visited[v] === 0) {
                    visited[v] = 1;
                    queue[tail++] = nk;
                  }
                } else if (bitAt(open, nk)) {
                  isJoined = true;
                }
              }
            }
            // R-A′: joined, at the ring, over the size or outside the footprint (the component's `tail` voxels).
            const bySize = tail > PERMANENT_BODY_VOXELS;
            const byFootprint = !fitsFootprint(minX, maxX) || !fitsFootprint(minZ, maxZ);
            const permanent = isJoined || atBound || bySize || byFootprint;
            if (permanent) {
              for (let h = 0; h < tail; h++) {
                const k = queue[h]!;
                const x = k % W;
                const z = Math.floor(k / W) % D;
                if (x >= bx && x < bx + 16 && z >= bz && z < bz + 16) setBit(taggedPerm, k);
              }
            }
            if (counted) {
              // Each component under its first reason (joined, bound, size, footprint), as the runtime's stats count.
              components++;
              if (!isJoined) {
                if (atBound) componentsAtBound++;
                else if (bySize) componentsBySize++;
                else if (byFootprint) componentsByFootprint++;
              }
            }
          }
        }
      }
    }
  }

  const group = (k: number): number => {
    if (bitAt(tagged, k)) return GROUP_TAGGED;
    if (bitAt(lake, k)) return GROUP_LAKE;
    if (bitAt(lava, k)) return GROUP_LAVA;
    if (bitAt(open, k)) {
      const x = k % W;
      const z = Math.floor(k / W) % D;
      return cornerGroup(sampleOf(view.cx0 + (x >> 4), view.cz0 + (z >> 4)), cornerOf(x & 15, z & 15));
    }
    return springAt.get(k) ?? GROUP_NONE;
  };
  return {
    group,
    protoPermanent: (k) => {
      // Tagged and lake water by their body's class (the window search's `taggedPerm`).
      if (bitAt(tagged, k) || bitAt(lake, k)) return bitAt(taggedPerm, k);
      if (bitAt(lava, k)) return !bitAt(lavaSmall, k);
      if (bitAt(open, k)) return true;
      return springAt.get(k) === GROUP_SPRING;
    },
    withheld: (k) => bitAt(lavaSmall, k) || ((bitAt(tagged, k) || bitAt(lake, k)) && !bitAt(taggedPerm, k)),
    joinedGlobally: (k) => bitAt(joined, k),
    components,
    componentsAtBound,
    componentsBySize,
    componentsByFootprint,
  };
}

/**
 * Writes the generated fluid (`store.generated`) of `box`, whole decorated columns of the view, into `fl` (`settledBytes`'
 * array) and adds the contact rock D laid there to `rocks`, state by `referenceSettleKey(view, …)` as `rockedView` takes
 * it. Ice is no rock: its byte is the proto's, the water that froze.
 */
export function generatedInto(view: RegionView, box: WaterBox, fl: Uint8Array, rocks: Map<number, number>): void {
  for (let cz = box.z0 >> 4; 16 * cz < box.z1; cz++) {
    for (let cx = box.x0 >> 4; 16 * cx < box.x1; cx++) {
      const proto = view.store.proto(cx, cz);
      const gen = view.store.hasFinal(cx, cz) ? view.store.generated(cx, cz) : null;
      if (proto === null || gen === null) throw new Error(`generatedInto: column (${cx}, ${cz}) is not decorated`);
      for (let sy = 0; sy < 24; sy++) {
        const [f, b, pf, pb] = [gen.sectionFluid(sy), gen.sectionBlocks(sy), proto.sectionFluid(sy), proto.sectionBlocks(sy)];
        for (let i = 0; i < 4096; i++) {
          const k = referenceSettleKey(view, 16 * cx + (i & 15), 16 * sy + Y0 + (i >> 8), 16 * cz + ((i >> 4) & 15));
          const block = typeof b === 'number' ? b : b[i]!;
          const from = block === ICE ? pf : f;
          fl[k] = typeof from === 'number' ? from : from[i]!;
          if (block !== ICE && block !== (typeof pb === 'number' ? pb : pb[i]!)) rocks.set(k, block);
        }
      }
    }
  }
}

/**
 * The value code permanent water (`type` lava: endless lava) gives each voxel of the region's generated water (lava;
 * `fl`, `settledBytes`' array), by `referenceSettleKey(view, …)`; a voxel it does not reach has none. It is the settle
 * (`sparseSettle`) from the proto sources `ref.withheld` leaves standing, and from each orphan at its own code, through
 * voxels of the type only and never through a withheld source. Orphans are found over the whole region: every such voxel's
 * offers (a proto source's only where it feeds out) mark the neighbours whose own value they are, and a flow left
 * unmarked is one, unless it is water beside a water/lava contact (a lava byte with bit 6: the water that fed it is gone
 * from the bytes). Lava's are found the same way. With contact rock `view` is the rocked one and `fl` holds D's bytes.
 */
export function permanentFlowCodes(view: RegionView, ref: PermanenceReference, fl: Uint8Array, type: number = FLUID_WATER): Map<number, number> {
  const r = protoRuleReader(view);
  const at = (k: number): [number, number, number] => regionVoxelOf(view, k);
  const keyOf = (x: number, y: number, z: number): number => referenceSettleKey(view, x, y, z);
  const sources = (withheld: ((k: number) => boolean) | null): number[] => openSources(view, r, withheld)[type === LAVA ? 'lava' : 'water'];
  const isOfType = (k: number): boolean => fluidType(fl[k]!) === type;
  const flows: number[] = [];
  for (let k = 0; k < fl.length; k++) if (isOfType(k) && fluidType(r.protoFluid(...at(k))) !== type) flows.push(k);
  // Which flows some generated fluid of the type gives their own value.
  const fed = new Uint8Array((fl.length + 7) >> 3);
  const out = new Int32Array(9 * OFFER_STRIDE);
  const x0 = 16 * view.cx0, z0 = 16 * view.cz0, x1 = x0 + 16 * view.w, z1 = z0 + 16 * view.h;
  const inside = (x: number, y: number, z: number): boolean => x >= x0 && x < x1 && z >= z0 && z < z1 && y >= Y0 && y < Y0 + HEIGHT;
  const give = (k: number): void => {
    const [x, y, z] = at(k);
    const n = ruleOffers(type, r, x, y, z, codeOf(fl[k]!), out);
    for (let o = 0; o < n * OFFER_STRIDE; o += OFFER_STRIDE) {
      if (!inside(x + out[o]!, y + out[o + 1]!, z + out[o + 2]!)) continue;
      const t = keyOf(x + out[o]!, y + out[o + 1]!, z + out[o + 2]!);
      if (isOfType(t) && codeOf(fl[t]!) === out[o + 3]!) setBit(fed, t);
    }
  };
  for (const k of sources(null)) give(k);
  for (const k of flows) give(k);
  /** Water beside a contact, which took its feeder. */
  const besideContact = (k: number): boolean => {
    if (type !== WATER) return false;
    const [x, y, z] = at(k);
    return ([[0, 1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]] as const).some(([dx, dy, dz]) => {
      const b = inside(x + dx, y + dy, z + dz) ? fl[keyOf(x + dx, y + dy, z + dz)]! : 0;
      return fluidType(b) === LAVA && fluidUnsettled(b);
    });
  };
  const orphans = new Set(flows.filter((k) => !bitAt(fed, k) && !besideContact(k)));
  return sparseSettle(type, r, [...sources((k) => ref.withheld(k)), ...orphans], at, keyOf, {
    through: (k) => isOfType(k) && !ref.withheld(k),
    start: (k) => (orphans.has(k) ? codeOf(fl[k]!) : 0),
  });
}

/**
 * The class names of `PermanenceRegionCounts`' examples, by reference group and flow class. A two-faced spring holding
 * water takes its corner's group (its tagged, lake or open bit, Task 48 Step 0), so `group` never answers
 * `GROUP_ADJACENT_SPRING` for a counted voxel, and that group has no class here: `permanenceRegionCounts` throws on it.
 * Lava's are 'lava' (standing) and 'lavaFlow'.
 */
const CLASS_OF_GROUP = ['flow', 'tagged', 'sea', 'river', 'sea', 'spring'] as const;
/** The most examples kept per class. */
const EXAMPLES_PER_CLASS = 20;

/**
 * `PermanenceRegionCounts` over every interior voxel whose settled byte (`fl`, `settledBytes`' array) holds water: the
 * reference's class (`ref`; for non-proto water, permanent when `codes`, `permanentFlowCodes`' answer, holds its settled
 * byte's value or a fuller one) against `runtime(x, y, z)` (1 permanent, 0 finite, anything else missing: a mismatch, but for a flow,
 * counted in `flowMissing`). Adjacent springs count as untagged water by their corner. `stats` are the runtime
 * classifier's (`Permanence.stats`). Then every interior voxel holding lava, in the same order, on the same runtime:
 * `lavaCodes` is `permanentFlowCodes`' answer for lava, and one with no class counts in `lavaMissing`. The water comes
 * first and its `searches` are read before the lava is asked, so its counts do not depend on the lava's.
 */
export function permanenceRegionCounts(
  view: Pick<RegionView, 'cx0' | 'cz0' | 'w' | 'h'>, interior: WaterBox, ref: PermanenceReference, fl: Uint8Array,
  runtime: (x: number, y: number, z: number) => number, codes: ReadonlyMap<number, number>,
  stats: { readonly searches: number; readonly searchVisitsMax: number }, lavaCodes: ReadonlyMap<number, number>,
): PermanenceRegionCounts {
  const W = 16 * view.w;
  const D = 16 * view.h;
  const counts: Record<'spring' | 'sea' | 'river' | 'tagged' | 'flowPermanent' | 'flowFinite', [number, number]> = {
    spring: [0, 0], sea: [0, 0], river: [0, 0], tagged: [0, 0], flowPermanent: [0, 0], flowFinite: [0, 0],
  };
  /**
   * Whether the endless sources and the orphans feed the flow of byte `b` as much as D's byte says, or more (a smaller
   * code is fuller). One they feed less is held up by small water, so finite.
   */
  const fed = (code: number | undefined, b: number): boolean => code !== undefined && code <= codeOf(b);
  const examples: PermanenceRegionCounts['examples'] = [];
  const kept = new Map<string, number>();
  let flowMissing = 0;
  let taggedFinite = 0;
  let taggedFiniteJoinedGlobally = 0;
  const keep = (x: number, y: number, z: number, cls: string, rt: number, permanent: boolean): void => {
    const m = kept.get(cls) ?? 0;
    if (m >= EXAMPLES_PER_CLASS) return;
    kept.set(cls, m + 1);
    examples.push([x, y, z, cls, rt, permanent ? 1 : 0]);
  };
  /** The interior's lava voxels, by key. */
  const lavaKeys: number[] = [];
  // y outer, x inner: the region's index order (the runtime's classes do not depend on the order asked).
  for (let y = Y0; y < Y0 + HEIGHT; y++) {
    for (let z = interior.z0; z < interior.z1; z++) {
      for (let x = interior.x0; x < interior.x1; x++) {
        const k = ((y - Y0) * D + (z - 16 * view.cz0)) * W + (x - 16 * view.cx0);
        const b = fl[k]!;
        if (!hasFluid(b)) continue;
        if (fluidType(b) === LAVA) {
          lavaKeys.push(k);
          continue;
        }
        const g = ref.group(k);
        const rt = runtime(x, y, z);
        let cls: keyof typeof counts;
        let permanent: boolean;
        if (g === GROUP_NONE) {
          permanent = fed(codes.get(k), b);
          cls = permanent ? 'flowPermanent' : 'flowFinite';
        } else {
          permanent = ref.protoPermanent(k);
          const named = CLASS_OF_GROUP[g];
          if (named === undefined) throw new Error(`permanenceRegionCounts: group ${g} has no class, at (${x}, ${y}, ${z})`);
          cls = named as keyof typeof counts;
          if (g === GROUP_TAGGED && !permanent) {
            taggedFinite++;
            if (ref.joinedGlobally(k)) taggedFiniteJoinedGlobally++;
          }
        }
        const c = counts[cls];
        c[0]++;
        if (rt === (permanent ? 1 : 0)) continue;
        if (g === GROUP_NONE && rt !== 0 && rt !== 1) flowMissing++;
        else c[1]++;
        keep(x, y, z, cls, rt, permanent);
      }
    }
  }
  const { searches, searchVisitsMax } = stats;
  const lava: [number, number] = [lavaKeys.length, 0];
  let lavaMissing = 0;
  for (const k of lavaKeys) {
    const x = 16 * view.cx0 + (k % W);
    const z = 16 * view.cz0 + (Math.floor(k / W) % D);
    const y = Y0 + Math.floor(k / (W * D));
    const standing = ref.group(k) === GROUP_LAVA;
    const permanent = standing ? ref.protoPermanent(k) : fed(lavaCodes.get(k), fl[k]!);
    const rt = runtime(x, y, z);
    if (rt === (permanent ? 1 : 0)) continue;
    if (rt !== 0 && rt !== 1) lavaMissing++;
    else lava[1]++;
    keep(x, y, z, standing ? 'lava' : 'lavaFlow', rt, permanent);
  }
  return {
    ...counts, flowMissing, lava, lavaMissing, components: ref.components, componentsAtBound: ref.componentsAtBound, componentsBySize: ref.componentsBySize,
    componentsByFootprint: ref.componentsByFootprint, taggedFinite, taggedFiniteJoinedGlobally,
    searches, searchVisitsMax, examples,
  };
}

/**
 * The permanence parts pooled over regions (sums; the shares over the pooled counts). `connectSearchAtBound` reads NaN
 * with no component; `farSeaCaveShare` reads 0 with no finite tagged water (SP7d plan: an empty population joins
 * nothing, so its gate cannot fail on it spuriously). `permanenceLava` is lava's mismatches and its voxels with no class,
 * together; NaN over regions with no lava.
 */
export function permanenceParts(rs: readonly PermanenceRegionCounts[]): {
  permanenceSpring: number; permanenceSea: number; permanenceRiver: number; permanenceTagged: number; permanenceLava: number;
  spring: [number, number]; sea: [number, number]; river: [number, number]; tagged: [number, number];
  flowPermanent: [number, number]; flowFinite: [number, number]; flowMissing: number;
  connectSearchAtBound: number; farSeaCaveShare: number; components: number; componentsBySize: number; componentsByFootprint: number;
  taggedFinite: number; searches: number; visitsMax: number;
} {
  const pair = (f: (r: PermanenceRegionCounts) => [number, number]): [number, number] => [
    rs.reduce((a, r) => a + f(r)[0], 0), rs.reduce((a, r) => a + f(r)[1], 0),
  ];
  const sum = (f: (r: PermanenceRegionCounts) => number): number => rs.reduce((a, r) => a + f(r), 0);
  const spring = pair((r) => r.spring), sea = pair((r) => r.sea), river = pair((r) => r.river), tagged = pair((r) => r.tagged);
  const components = sum((r) => r.components);
  const taggedFinite = sum((r) => r.taggedFinite);
  return {
    permanenceSpring: spring[1], permanenceSea: sea[1], permanenceRiver: river[1], permanenceTagged: tagged[1],
    permanenceLava: sum((r) => r.lava[0]) === 0 ? Number.NaN : sum((r) => r.lava[1] + r.lavaMissing),
    spring, sea, river, tagged, flowPermanent: pair((r) => r.flowPermanent), flowFinite: pair((r) => r.flowFinite),
    flowMissing: sum((r) => r.flowMissing),
    connectSearchAtBound: components === 0 ? Number.NaN : sum((r) => r.componentsAtBound) / components,
    farSeaCaveShare: taggedFinite === 0 ? 0 : sum((r) => r.taggedFiniteJoinedGlobally) / taggedFinite,
    components, componentsBySize: sum((r) => r.componentsBySize), componentsByFootprint: sum((r) => r.componentsByFootprint),
    taggedFinite, searches: sum((r) => r.searches), visitsMax: Math.max(0, ...rs.map((r) => r.searchVisitsMax)),
  };
}
