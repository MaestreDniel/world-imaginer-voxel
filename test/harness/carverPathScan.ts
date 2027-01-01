/**
 * C7's pure parts (SP6a spec §10.1: `reachOverflow`, `endTaper`) over the carver paths of 100,000 source chunks, three
 * parameter cases and the three kinds. Out of `test/metrics/caves.metric.ts` since SP8b1 (its spec §8), so that worker
 * threads read them in slices (`scanCarverPathsThreaded`, caveSites.ts, through `carverPathWorker.ts`). Pure: no `node:`.
 */
import { CARVER_WINDOW_R } from '../../src/core/constants';
import { fnv1a32 } from '../../src/core/hash';
import { Xoshiro128 } from '../../src/core/rng';
import { seedFromInput } from '../../src/core/seed';
import { carverPath, type CarverKind, type CarverParams, type CarverPath } from '../../src/gen/caves/carvers';
import { CARVER_DEFAULTS, CARVER_MAXIMA } from './carverParams';

export const KINDS: readonly CarverKind[] = ['worm', 'ravine', 'undergroundWorm'];
/** The source chunks of each case and kind. */
export const SOURCES = 100_000;
const SOURCE_SPAN = 65_536;
const WORLD_SEED = seedFromInput('42');

/** `SOURCES` source chunks in [−65,536, 65,536)², the same for every kind and case. */
function sourceChunks(): Int32Array {
  const rng = new Xoshiro128(fnv1a32('C7.sources'));
  const out = new Int32Array(2 * SOURCES);
  for (let i = 0; i < out.length; i++) out[i] = rng.nextInt(2 * SOURCE_SPAN) - SOURCE_SPAN;
  return out;
}

/** `p` with the three chances at 1: every source has its path. */
function always(p: CarverParams): CarverParams {
  return {
    ...p,
    worms: { ...p.worms, chance: 1 },
    undergroundWorms: { ...p.undergroundWorms, chance: 1 },
    ravines: { ...p.ravines, chance: 1 },
  };
}

/** The maxima with no turning and no branch: each path runs straight and level (Task 25's straightest case). */
const STRAIGHT: CarverParams = {
  ...CARVER_MAXIMA,
  worms: {
    ...CARVER_MAXIMA.worms, branchChance: 0, lengthVar: 0,
    shape: { ...CARVER_MAXIMA.worms.shape, pitchKeep: 0, yawStep: 0, pitchStep: 0 },
  },
  ravines: { ...CARVER_MAXIMA.ravines, vRotation: 0 },
};

const finite = (a: Float64Array | null): boolean => {
  if (a === null) return true;
  for (let i = 0; i < a.length; i++) if (!Number.isFinite(a[i]!)) return false;
  return true;
};

/** Whether ellipsoids i and j of `path` share their centre. */
function sameCentre(path: CarverPath, i: number, j: number): boolean {
  const e = path.ell;
  return e[6 * i] === e[6 * j] && e[6 * i + 1] === e[6 * j + 1] && e[6 * i + 2] === e[6 * j + 2];
}

/**
 * A path's segments as [from, to) ellipsoid ranges, the room excluded: the trunk alone, or the trunk then its two
 * branches; null when `ell` does not read as `carvers.ts`' layout.
 */
function segmentsOf(path: CarverPath): Array<[number, number]> | null {
  const n = path.count;
  // A room is the first ellipsoid at the first step's centre (consecutive steps move one block, so never share one).
  const r = path.kind !== 'ravine' && n >= 2 && sameCentre(path, 0, 1) ? 1 : 0;
  let fork = -1;
  for (let j = r; j + 1 < n; j++) {
    if (sameCentre(path, j, j + 1)) {
      fork = j;
      break;
    }
  }
  if (fork < 0) return [[r, n]];
  const rest = n - (fork + 1);
  if (path.kind === 'ravine' || rest % 2 !== 0) return null;
  const b = rest / 2;
  if (!sameCentre(path, fork, fork + 1 + b)) return null;
  return [[r, fork + 1], [fork + 1, fork + 1 + b], [fork + 1 + b, n]];
}

function median(values: Float64Array): number {
  const s = values.slice().sort();
  const m = s.length >> 1;
  return s.length % 2 === 1 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}

/** What `endTaper` counts over the paths it is shown. */
export interface TaperCounts { bad: number; ends: number; rooms: number; branched: number; readonly examples: string[] }

/** Path ends that are not tapered (§10.1's `endTaper`; the start room and the branch points excluded): `path`'s, added to `t`. */
export function endTaper(t: TaperCounts, path: CarverPath, kind: CarverKind, sx: number, sz: number): void {
  const segs = segmentsOf(path);
  if (segs === null) {
    t.bad++;
    if (t.examples.length < 10) t.examples.push(`${kind} (${sx}, ${sz}): ell does not read as a trunk and two branches`);
    return;
  }
  if (segs[0]![0] === 1) t.rooms++;
  if (segs.length === 3) t.branched++;
  const first = segs[0]![0];
  for (const col of [3, 4]) {
    const steps = new Float64Array(path.count - first);
    for (let k = first; k < path.count; k++) steps[k - first] = path.ell[6 * k + col]!;
    const med = median(steps);
    /** The end `end` against the up to 4 ellipsoids of [from, to) next to it inward (`dir`) and the median. */
    const check = (end: number, from: number, to: number, dir: 1 | -1): void => {
      t.ends++;
      const v = path.ell[6 * end + col]!;
      let tapered = v <= med;
      for (let k = 1; k <= 4 && tapered; k++) {
        const j = end + dir * k;
        if (j >= from && j < to && v > path.ell[6 * j + col]!) tapered = false;
      }
      if (!tapered) {
        t.bad++;
        if (t.examples.length < 10) t.examples.push(`${kind} (${sx}, ${sz}) end ${end} col ${col}`);
      }
    };
    const [t0, t1] = segs[0]!;
    check(t0, t0, t1, 1);
    if (segs.length === 1) check(t1 - 1, t0, t1, -1);
    for (const [b0, b1] of segs.slice(1)) check(b1 - 1, b0, b1, -1);
  }
}

/** The three cases, each with its chances at 1. */
export const PATH_CASES = [['defaults', CARVER_DEFAULTS], ['maxima', CARVER_MAXIMA], ['straightest', STRAIGHT]] as const;

/**
 * What a scan counts. `reach`: paths whose box leaves the chunks within R of the source chunk, or with a value that is
 * not finite (`overflow`), of `paths`, and how far the others reach (`deepest`). `taper`: `endTaper` over the defaults'.
 */
export interface PathScan {
  readonly reach: { overflow: number; paths: number; deepest: number; examples: string[] };
  readonly taper: TaperCounts;
}

let sources: Int32Array | null = null;

/** The sources i0 … i1 − 1 of case `c` (an index into `PATH_CASES`) and `kind`: each path made once and read for both counts. */
export function scanCarverPaths(c: number, kind: CarverKind, i0: number, i1: number): PathScan {
  const src = (sources ??= sourceChunks());
  const [name, p] = PATH_CASES[c]!;
  const q = always(p);
  const R = CARVER_WINDOW_R;
  const { reach, taper } = mergePathScans([]);
  for (let i = i0; i < i1; i++) {
    const sx = src[2 * i]!;
    const sz = src[2 * i + 1]!;
    const path = carverPath(WORLD_SEED, kind, sx, sz, q);
    if (path === null) continue;
    reach.paths++;
    if (p === CARVER_DEFAULTS) endTaper(taper, path, kind, sx, sz);
    const b = path.box;
    const inside = b[0]! >= 16 * (sx - R) && b[3]! <= 16 * (sx + R + 1) && b[2]! >= 16 * (sz - R) && b[5]! <= 16 * (sz + R + 1);
    if (!inside || !finite(path.ell) || !finite(path.box) || !finite(path.widthSq)) {
      reach.overflow++;
      if (reach.examples.length < 10) reach.examples.push(`${name} ${kind} (${sx}, ${sz}) box ${Array.from(b).join(', ')}`);
      continue;
    }
    reach.deepest = Math.max(reach.deepest, 16 * sx + 16 - b[0]!, b[3]! - 16 * sx, 16 * sz + 16 - b[2]!, b[5]! - 16 * sz);
  }
  return { reach, taper };
}

/** The counts of slices of one scan, given in its order (case, kind, source): the whole scan's, its first ten examples. */
export function mergePathScans(scans: readonly PathScan[]): PathScan {
  const sum = (of: (s: PathScan) => number): number => scans.reduce((n, s) => n + of(s), 0);
  return {
    reach: {
      overflow: sum((s) => s.reach.overflow), paths: sum((s) => s.reach.paths), deepest: scans.reduce((m, s) => Math.max(m, s.reach.deepest), 0),
      examples: scans.flatMap((s) => s.reach.examples).slice(0, 10),
    },
    taper: {
      bad: sum((s) => s.taper.bad), ends: sum((s) => s.taper.ends), rooms: sum((s) => s.taper.rooms), branched: sum((s) => s.taper.branched),
      examples: scans.flatMap((s) => s.taper.examples).slice(0, 10),
    },
  };
}
