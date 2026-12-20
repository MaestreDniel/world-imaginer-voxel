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
 * - **Non-proto water** (a settled flow, a fall): permanent when the permanent-only settle (`settleRegion` with every
 *   reference-finite proto source withheld: tagged or lake water whose body the window search classed finite, as SP7b's
 *   phase 1 withholds the springs; the region worker runs it with `withheld`) gives its settled byte exactly; else
 *   finite (recorded, not gated: rule 2's flow classes). Beside them `flowClass` (SP7f, Task 4), the same question with
 *   no distance cap.
 * - **The global flood** (`farSeaCaveShare`): one breadth-first search per body over the whole region, through tagged
 *   and lake water alike (the window searches' path, SP7d spec D12), joined when a voxel of it is a 6-neighbour of open
 *   water anywhere in the region. Under R-A′ a finite body lies inside every window it occupies with its 6-neighbours,
 *   so the flood joins none (SP7d spec §9.2).
 * `permanenceRegionCounts` compares the runtime's classes against it over every interior voxel holding settled water.
 */
import { buildColumnSample, latticeIndex, newColumnSample, riverWetAt, type ColumnSample } from '../../src/gen/column/columnStage';
import type { GenContext } from '../../src/gen/context';
import type { SpringList } from '../../src/gen/fluids/springs';
import { PERMANENT_BODY_VOXELS } from '../../src/sim/simLimits';
import { FLUID_WATER, fluidType, hasFluid } from '../../src/world/blocks/fluid';
import type { RegionView } from './regionView';
import { codeOf } from './seams';
import type { WaterBox } from './water';

/**
 * One region's permanence counts on its interior (SP7c spec §12.1; Task 23): every field structured-cloneable and
 * independent of the worker count. Each `[n, mismatch]` is the class's voxels and those whose runtime class (a missing
 * one included) differs from the reference's.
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
  /** Non-proto water the permanent-only settle reproduces (reference permanent), and the rest (reference finite). */
  flowPermanent: [number, number];
  flowFinite: [number, number];
  /**
   * The flows that stay permanent without a distance cap (SP7f spec §8.2; Task 4): the non-proto water whose generated
   * value the uncapped settle gives (`permanentOnlyCodes`), and those the runtime classes finite (a missing class is not
   * one). They overlap the two above, so the sum over the classes leaves them out.
   */
  flowClass: [number, number];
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
  /** The runtime's connection searches (`Permanence.stats`) and the most voxels one visited. */
  searches: number;
  searchVisitsMax: number;
  /** Mismatches: world voxel, class, runtime class (1 permanent, 0 finite, −1 missing), reference class; ≤ 20 per class. */
  examples: Array<[x: number, y: number, z: number, cls: string, runtime: number, ref: number]>;
}

/** The reference's groups of a voxel of the region (`PermanenceReference.group`). */
export const GROUP_NONE = 0, GROUP_TAGGED = 1, GROUP_SEA = 2, GROUP_RIVER = 3, GROUP_LAKE = 4, GROUP_SPRING = 5, GROUP_ADJACENT_SPRING = 6;

/** The reference over one region (`permanenceReference`), keyed as `referenceSettleKey(view, …)`. */
export interface PermanenceReference {
  /** The proto water's group at a key (`GROUP_*`; `GROUP_NONE` without proto water). */
  group(key: number): number;
  /** Whether the reference classifies the proto water at `key` permanent (false without proto water). */
  protoPermanent(key: number): boolean;
  /**
   * Whether the permanent-only settle withholds the proto source at `key`: tagged or lake water whose body the reference
   * classifies finite.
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
  /**
   * The proto water the reference classifies permanent (open water, springs, permanent tagged and lake water) in the
   * columns within one chunk of the interior: with none, no water the permanent-only settle derives reaches the
   * interior (a voxel's settled byte reads the proto within 16 blocks, the settle's radius, `settleRegion`'s doc).
   */
  readonly permanentSourcesNear: number;
  /**
   * The columns holding those sources, as a box of chunks (cx0 ≤ cx < cx1, likewise z), null with none: permanent water
   * lies within 12 blocks (the cap) of its source, so within one chunk of the box (the permanent-only settle's extent).
   */
  readonly nearBox: { cx0: number; cz0: number; cx1: number; cz1: number } | null;
}

const WATER = FLUID_WATER;
const HEIGHT = 384;
const Y0 = -64;

const bitAt = (a: Uint8Array, k: number): boolean => (a[k >> 3]! & (1 << (k & 7))) !== 0;
const setBit = (a: Uint8Array, k: number): void => { a[k >> 3]! |= 1 << (k & 7); };

/** The six neighbour steps of the searches, in their order: +x, −x, +z, −z, +y, −y. */
const STEP_X = [1, -1, 0, 0, 0, 0] as const;
const STEP_Y = [0, 0, 0, 0, 1, -1] as const;
const STEP_Z = [0, 0, 1, -1, 0, 0] as const;

/** The corner (lattice index) the aquifer filled column voxel (lx, lz) from: the nearest quart corner, ties low. */
const cornerOf = (lx: number, lz: number): number => latticeIndex((lx + 1) >> 2, (lz + 1) >> 2);

/**
 * Whether an extent lo … hi on one axis fits rule R-A′'s footprint (SP7d spec D11): within the 16-block column holding
 * lo, or reaching into the next column while starting at least 1 past the first's start and ending at most 30 past it.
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
 * `ctx` for the columns holding untagged water), the window searches of every column, and the global flood. `springs`
 * are `springsOfRegion`'s over the same view (keyed `referenceSettleKey`); `interior` (`interiorOf`) names the columns
 * whose components are counted.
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
  let permanentSourcesNear = 0;
  const icx0 = interior.x0 >> 4, icx1 = interior.x1 >> 4, icz0 = interior.z0 >> 4, icz1 = interior.z1 >> 4;
  /** Whether column (cx, cz) lies within one chunk of the interior. */
  const nearInterior = (cx: number, cz: number): boolean => cx >= icx0 - 1 && cx <= icx1 && cz >= icz0 - 1 && cz <= icz1;
  const box = { cx0: Infinity, cz0: Infinity, cx1: -Infinity, cz1: -Infinity };
  /** Counts a permanent proto source of column (cx, cz) when the column lies within one chunk of the interior. */
  const nearSource = (cx: number, cz: number): void => {
    if (!nearInterior(cx, cz)) return;
    permanentSourcesNear++;
    box.cx0 = Math.min(box.cx0, cx);
    box.cz0 = Math.min(box.cz0, cz);
    box.cx1 = Math.max(box.cx1, cx + 1);
    box.cz1 = Math.max(box.cz1, cz + 1);
  };
  for (let cz = view.cz0; cz < view.cz0 + view.h; cz++) {
    for (let cx = view.cx0; cx < view.cx0 + view.w; cx++) {
      const col = view.store.proto(cx, cz);
      if (col === null) throw new Error(`permanenceReference: column (${cx}, ${cz}) has no proto set`);
      const bx = 16 * (cx - view.cx0);
      const bz = 16 * (cz - view.cz0);
      for (let sy = 0; sy < 24; sy++) {
        const sf = col.sectionFluid(sy);
        if (typeof sf === 'number' && !(hasFluid(sf) && fluidType(sf) === WATER)) continue;
        const sc = col.sectionCave(sy);
        for (let i = 0; i < 4096; i++) {
          const f = typeof sf === 'number' ? sf : sf[i]!;
          if (!hasFluid(f) || fluidType(f) !== WATER) continue;
          const lx = i & 15;
          const lz = (i >> 4) & 15;
          const k = ((16 * sy + (i >> 8)) * D + bz + lz) * W + bx + lx;
          if ((typeof sc === 'number' ? sc : sc[i]!) !== 0) {
            setBit(tagged, k);
            pathCount++;
            hasTagged[(cz - view.cz0) * view.w + (cx - view.cx0)] = 1;
            continue;
          }
          if (springAt.get(k) === GROUP_SPRING) {
            nearSource(cx, cz);
            continue;
          }
          const g = cornerGroup(sampleOf(cx, cz), cornerOf(lx, lz));
          if (g === GROUP_LAKE) {
            // Lake water: a path of its column's window search, classed with its body there (SP7d D12).
            setBit(lake, k);
            pathCount++;
            hasTagged[(cz - view.cz0) * view.w + (cx - view.cx0)] = 1;
          } else {
            setBit(open, k);
            nearSource(cx, cz);
          }
        }
      }
    }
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
                if (x >= bx && x < bx + 16 && z >= bz && z < bz + 16) {
                  setBit(taggedPerm, k);
                  nearSource(cx, cz);
                }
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
      if (bitAt(open, k)) return true;
      return springAt.get(k) === GROUP_SPRING;
    },
    withheld: (k) => (bitAt(tagged, k) || bitAt(lake, k)) && !bitAt(taggedPerm, k),
    joinedGlobally: (k) => bitAt(joined, k),
    components,
    componentsAtBound,
    componentsBySize,
    componentsByFootprint,
    permanentSourcesNear,
    nearBox: permanentSourcesNear === 0 ? null : box,
  };
}

/**
 * The class names of `PermanenceRegionCounts`' examples, by reference group and flow class. A two-faced spring holding
 * water takes its corner's group (its tagged, lake or open bit, Task 48 Step 0), so `group` never answers
 * `GROUP_ADJACENT_SPRING` for a counted voxel, and that group has no class here: `permanenceRegionCounts` throws on it.
 */
const CLASS_OF_GROUP = ['flow', 'tagged', 'sea', 'river', 'sea', 'spring'] as const;
/** The most examples kept per class. */
const EXAMPLES_PER_CLASS = 20;

/**
 * `PermanenceRegionCounts` over every interior voxel whose settled byte (`fl`, `settledBytes`' array) holds water: the
 * reference's class (`ref`; for non-proto water, permanent when `permanentOnly`, the permanent-only settle's entries,
 * holds exactly its settled byte) against `runtime(x, y, z)` (1 permanent, 0 finite, anything else missing: a
 * mismatch). Adjacent springs count as untagged water by their corner. `uncapped` holds the value code of every voxel the
 * uncapped settle of the same sources reaches through generated water (`flowClass`). `stats` are the runtime
 * classifier's (`Permanence.stats`).
 */
export function permanenceRegionCounts(
  view: Pick<RegionView, 'cx0' | 'cz0' | 'w' | 'h'>, interior: WaterBox, ref: PermanenceReference, fl: Uint8Array,
  runtime: (x: number, y: number, z: number) => number, permanentOnly: ReadonlyMap<number, number>,
  uncapped: ReadonlyMap<number, number>, stats: { readonly searches: number; readonly searchVisitsMax: number },
): PermanenceRegionCounts {
  const W = 16 * view.w;
  const D = 16 * view.h;
  const counts: Record<'spring' | 'sea' | 'river' | 'tagged' | 'flowPermanent' | 'flowFinite', [number, number]> = {
    spring: [0, 0], sea: [0, 0], river: [0, 0], tagged: [0, 0], flowPermanent: [0, 0], flowFinite: [0, 0],
  };
  const flowClass: [number, number] = [0, 0];
  const examples: PermanenceRegionCounts['examples'] = [];
  const kept = new Map<string, number>();
  let taggedFinite = 0;
  let taggedFiniteJoinedGlobally = 0;
  // y outer, x inner: the region's index order (the runtime's classes do not depend on the order asked).
  for (let y = Y0; y < Y0 + HEIGHT; y++) {
    for (let z = interior.z0; z < interior.z1; z++) {
      for (let x = interior.x0; x < interior.x1; x++) {
        const k = ((y - Y0) * D + (z - 16 * view.cz0)) * W + (x - 16 * view.cx0);
        const b = fl[k]!;
        if (!hasFluid(b) || fluidType(b) !== WATER) continue;
        const g = ref.group(k);
        const rt = runtime(x, y, z);
        let cls: keyof typeof counts;
        let permanent: boolean;
        if (g === GROUP_NONE) {
          permanent = permanentOnly.get(k) === b;
          cls = permanent ? 'flowPermanent' : 'flowFinite';
          if (uncapped.get(k) === codeOf(b)) {
            flowClass[0]++;
            if (rt === 0) flowClass[1]++;
          }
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
        c[1]++;
        const m = kept.get(cls) ?? 0;
        if (m < EXAMPLES_PER_CLASS) {
          kept.set(cls, m + 1);
          examples.push([x, y, z, cls, rt, permanent ? 1 : 0]);
        }
      }
    }
  }
  return {
    ...counts, flowClass, components: ref.components, componentsAtBound: ref.componentsAtBound, componentsBySize: ref.componentsBySize,
    componentsByFootprint: ref.componentsByFootprint, taggedFinite, taggedFiniteJoinedGlobally,
    searches: stats.searches, searchVisitsMax: stats.searchVisitsMax, examples,
  };
}

/**
 * The permanence parts pooled over regions (sums; the shares over the pooled counts). `connectSearchAtBound` reads NaN
 * with no component; `farSeaCaveShare` reads 0 with no finite tagged water (SP7d plan: an empty population joins
 * nothing, so its gate cannot fail on it spuriously).
 */
export function permanenceParts(rs: readonly PermanenceRegionCounts[]): {
  permanenceSpring: number; permanenceSea: number; permanenceRiver: number; permanenceTagged: number;
  spring: [number, number]; sea: [number, number]; river: [number, number]; tagged: [number, number];
  flowPermanent: [number, number]; flowFinite: [number, number]; flowClass: [number, number];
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
    spring, sea, river, tagged, flowPermanent: pair((r) => r.flowPermanent), flowFinite: pair((r) => r.flowFinite),
    flowClass: pair((r) => r.flowClass),
    connectSearchAtBound: components === 0 ? Number.NaN : sum((r) => r.componentsAtBound) / components,
    farSeaCaveShare: taggedFinite === 0 ? 0 : sum((r) => r.taggedFiniteJoinedGlobally) / taggedFinite,
    components, componentsBySize: sum((r) => r.componentsBySize), componentsByFootprint: sum((r) => r.componentsByFootprint),
    taggedFinite, searches: sum((r) => r.searches), visitsMax: Math.max(0, ...rs.map((r) => r.searchVisitsMax)),
  };
}
