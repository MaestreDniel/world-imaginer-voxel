/**
 * The seam measure (SP7f spec §8.2, Task 3): D's own output against the settle of the whole region, which no window
 * cuts. Imports no `node:` module, so the region worker bundles it (`caveRegionWorker.ts`).
 *
 * - `sparseSettle` is §4.1's fixed point of one fluid, kept only at the voxels it reaches: rounds over a queue, each
 *   voxel with its least value code, the offers `ruleOffers`' (`simScenarios.ts`' `roundsReplay` does the same for the
 *   hops). `refs.ts`' `referenceSettle` holds dense arrays instead, about 1 GB for a 32 × 32-chunk
 *   region, hence `settleRegion`'s tiles; this needs no tile.
 * - `wholeSettle` runs it for water, then lava, over a view and merges the two as `referenceSettle` does.
 * - `wholeDecorate` (SP8b1 spec §4.8) does so in rounds, each contact of water and lava turned to rock and settled
 *   again: the region as D leaves its fluids.
 * - `seamCount` compares, per voxel of a box, the settled bytes a caller reads (`got`) with the whole settle's (`want`).
 *   Codes are the settle's: source 0 < falling 1 < flowing 1 + level < dry, the lower the fuller. Bit 6 aside:
 *   `missing` want wet and got dry, `weaker` the same fluid at a higher code, `extra` and `stronger` the reverse two,
 *   `wrongType` both wet with another fluid; a column holding one of the five is wrong. Bit 6 alone is `contactBit`,
 *   and makes no column wrong.
 * - `rockSeams` (SP8b1 spec §6) compares the contact rock itself: a voxel that is rock on one side and open and dry on the
 *   other holds no fluid on either, so none of the counts above sees it. Recorded, not gated; no column is wrong by it.
 * - A **cut front** is read on `got` alone, bit 6 aside: a wet voxel that is not its proto's byte and no water/lava
 *   contact, with a passable dry voxel below; or, when it falls or lies below its fluid's last level (water 7, lava 6),
 *   a passable dry voxel on a side the rule spreads to (`caveMetrics.ts`' `spreadSides`). Fronts are their
 *   26-connected groups per fluid. With contact rock the ground they are read over is a view with that rock laid
 *   (`rockedView`), `got`'s own in the box: a rock's voxel is an open one in the protos, and one that only the whole
 *   region has closes nothing for `got`.
 */
import * as fluids from '../../src/world/blocks/fluid';
import * as rules from '../../src/world/blocks/fluidRules';
import type { FluidRuleReader } from '../../src/world/blocks/fluidRules';
import { COBBLESTONE, OBSIDIAN, STONE } from '../../src/world/blocks/index';
import type { ColumnView } from '../../src/world/store/api';
import { spreadSides } from './caveMetrics';
import { referenceSettleKey } from './refs';
import type { RegionView } from './regionView';
import { protoRuleReader, regionVoxelOf, type WaterBox } from './water';

// Read voxel by voxel, so as this module's own: vitest turns each read of an imported name into a getter's call.
const { FLUID_LAVA, FLUID_NONE, FLUID_WATER, fluidFalling, fluidLevel, fluidType, hasFluid, NO_FLUID, packFluid } = fluids;
const { FLUID_VALUE_DRY, FLUID_VALUE_FALLING, FLUID_VALUE_SOURCE, isPassable, lastLevelOf, OFFER_STRIDE, ruleOffers } = rules;

/** A region settled whole: each changed voxel's byte and the water/lava contacts, keyed `referenceSettleKey(view, …)`. */
export interface WholeSettle {
  readonly bytes: ReadonlyMap<number, number>;
  readonly contacts: ReadonlySet<number>;
}

export interface SparseSettleOptions {
  /** The voxels the fluid may enter, by key (default all); the seeds are not asked. */
  readonly through?: (key: number) => boolean;
  /** A seed's own value code (default 0, a source). */
  readonly start?: (key: number) => number;
}

/** Bit 6 (`fluidUnsettled`). */
const BIT_6 = 64;
/** The horizontal sides in `fluidRules.ts`' order (N −z, E +x, S +z, W −x), `spreadSides`' mask bits. */
const SIDE_DX = [0, 1, 0, -1] as const;
const SIDE_DZ = [-1, 0, 1, 0] as const;

/**
 * §4.1's fixed point of `type` over the world `r` reads, from the proto sources `seeds` names: key → value code of
 * every voxel reached, the seeds among them (at 0, or at `start`'s code unless a better offer reaches them). A proto
 * source of the type that `seeds` leaves out stands and gives nothing (a withheld one, or one with nowhere to flow).
 * `at` and `keyOf` turn a key into its voxel and back.
 */
export function sparseSettle(
  type: number, r: FluidRuleReader, seeds: Iterable<number>, at: (key: number) => readonly [number, number, number],
  keyOf: (x: number, y: number, z: number) => number, o: SparseSettleOptions = {},
): Map<number, number> {
  const through = o.through ?? null;
  const values = new Map<number, number>();
  for (const k of seeds) values.set(k, o.start === undefined ? FLUID_VALUE_SOURCE : o.start(k));
  let front: Iterable<number> = [...values.keys()];
  const out = new Int32Array(9 * OFFER_STRIDE);
  for (let more = true; more;) {
    const next = new Set<number>();
    for (const k of front) {
      const [x, y, z] = at(k);
      const count = ruleOffers(type, r, x, y, z, values.get(k)!, out);
      for (let i = 0; i < OFFER_STRIDE * count; i += OFFER_STRIDE) {
        const tx = x + out[i]!;
        const ty = y + out[i + 1]!;
        const tz = z + out[i + 2]!;
        // A proto voxel of the type stands as a source, a withheld one too: no offer is below it.
        if (fluidType(r.protoFluid(tx, ty, tz)) === type) continue;
        const t = keyOf(tx, ty, tz);
        if (through !== null && !through(t)) continue;
        if (out[i + 3]! >= (values.get(t) ?? FLUID_VALUE_DRY)) continue;
        values.set(t, out[i + 3]!);
        next.add(t);
      }
    }
    front = next;
    more = next.size > 0;
  }
  return values;
}

/** The sections `openSources` scans a column by: its blocks and its proto fluid, as the rule reader reads them. */
export type SourceColumn = Pick<ColumnView, 'sectionBlocks' | 'sectionFluid'>;

/**
 * The view's proto fluid voxels with an open dry voxel (passable, no proto fluid) below or beside them, by type: the only
 * ones whose offers can change anything, so a sea adds its shore and not its volume. `withheld` ones are left out. They
 * are read from `columnOf`'s sections, by default the protos'; another world (`restState.ts`: the proto as it still
 * stands) gives its own, the ones `r` reads.
 */
export function openSources(
  view: RegionView, r: FluidRuleReader, withheld: ((key: number) => boolean) | null,
  columnOf: (cx: number, cz: number) => SourceColumn | null = (cx, cz) => view.store.proto(cx, cz),
): { water: number[]; lava: number[] } {
  const seeds = { water: [] as number[], lava: [] as number[] };
  for (let cz = view.cz0; cz < view.cz0 + view.h; cz++) {
    for (let cx = view.cx0; cx < view.cx0 + view.w; cx++) {
      const col = columnOf(cx, cz);
      if (col === null) throw new Error(`openSources: column (${cx}, ${cz}) has no proto set`);
      for (let sy = 0; sy < 24; sy++) {
        const f = col.sectionFluid(sy);
        if (typeof f === 'number' && !hasFluid(f)) continue;
        const b = col.sectionBlocks(sy);
        const fluidAt = (i: number): number => (typeof f === 'number' ? f : f[i]!);
        const passableAt = (i: number): boolean => isPassable(typeof b === 'number' ? b : b[i]!);
        const uniform = typeof f === 'number' && typeof b === 'number';
        for (let i = 0; i < 4096; i++) {
          const lx = i & 15;
          const lz = (i >> 4) & 15;
          const ly = i >> 8;
          // Inside a section of one value no neighbour is dry.
          if (uniform && lx > 0 && lx < 15 && lz > 0 && lz < 15 && ly > 0) continue;
          const byte = fluidAt(i);
          if (!hasFluid(byte) || !passableAt(i)) continue;
          const x = 16 * cx + lx;
          const y = 16 * sy - 64 + ly;
          const z = 16 * cz + lz;
          /** The neighbour, at index j of this section when `here`, else read through the view. */
          const dry = (here: boolean, j: number, nx: number, ny: number, nz: number): boolean => (
            here ? passableAt(j) && !hasFluid(fluidAt(j)) : r.passable(nx, ny, nz) && !hasFluid(r.protoFluid(nx, ny, nz)));
          if (!dry(ly > 0, i - 256, x, y - 1, z) && !dry(lz > 0, i - 16, x, y, z - 1) && !dry(lx < 15, i + 1, x + 1, y, z)
            && !dry(lz < 15, i + 16, x, y, z + 1) && !dry(lx > 0, i - 1, x - 1, y, z)) continue;
          const k = referenceSettleKey(view, x, y, z);
          if (withheld !== null && withheld(k)) continue;
          (fluidType(byte) === FLUID_WATER ? seeds.water : seeds.lava).push(k);
        }
      }
    }
  }
  return seeds;
}

/**
 * The view's whole region settled at once (no tile): `bytes` is `referenceSettle`'s overlay, the voxels whose byte
 * differs from the proto's, and `contacts` its water/lava contacts (`referenceSettleOrigins`'), which take lava's byte with
 * bit 6; no other voxel has it. With `withheld`, the proto sources it names (by key) stand and give nothing.
 */
export function wholeSettle(view: RegionView, withheld: ((key: number) => boolean) | null = null): WholeSettle {
  const r = protoRuleReader(view);
  const at = (k: number): [number, number, number] => regionVoxelOf(view, k);
  const keyOf = (x: number, y: number, z: number): number => referenceSettleKey(view, x, y, z);
  const seeds = openSources(view, r, withheld);
  const water = sparseSettle(FLUID_WATER, r, seeds.water, at, keyOf);
  const lava = sparseSettle(FLUID_LAVA, r, seeds.lava, at, keyOf);
  const bytes = new Map<number, number>();
  const contacts = new Set<number>();
  const merge = (type: number, values: ReadonlyMap<number, number>): void => {
    for (const [k, v] of values) {
      const [x, y, z] = at(k);
      if (hasFluid(r.protoFluid(x, y, z))) continue;
      const contact = type === FLUID_LAVA && water.has(k);
      if (contact) contacts.add(k);
      bytes.set(k, packFluid(type, v <= FLUID_VALUE_FALLING ? 0 : v - 1, v === FLUID_VALUE_FALLING, contact));
    }
  };
  merge(FLUID_WATER, water);
  merge(FLUID_LAVA, lava);
  return { bytes, contacts };
}

/** The five neighbours whose water turns a lava voxel: the one above and the four beside. */
const TURNS_LAVA = [[0, 1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]] as const;

/**
 * `wholeSettle` with the contacts turned to rock (SP8b1 spec §4.8): the pairs that touch in the protos first, then rounds
 * of the whole settle with the rock solid, each turning what touches in it, until a round turns nothing. `rocks` holds each
 * rock's state by key and `rounds` the settles run; `bytes` is 0 at a rock whose voxel held fluid, and no contact is left,
 * so `contacts` is empty. Where nothing touches it is `wholeSettle`. `referenceDecorate` (`refs.ts`) is the slow, dense one,
 * with a contact rule of its own.
 */
export function wholeDecorate(view: RegionView): WholeSettle & { readonly rocks: Map<number, number>; readonly rounds: number } {
  const p = protoRuleReader(view);
  const at = (k: number): [number, number, number] => regionVoxelOf(view, k);
  const keyOf = (x: number, y: number, z: number): number => referenceSettleKey(view, x, y, z);
  const [x0, z0] = [16 * view.cx0, 16 * view.cz0];
  const [x1, z1] = [x0 + 16 * view.w, z0 + 16 * view.h];
  const inside = (x: number, y: number, z: number): boolean => x >= x0 && x < x1 && z >= z0 && z < z1 && y >= -64 && y < 320;
  const rocks = new Map<number, number>();
  const isRock = (x: number, y: number, z: number): boolean => inside(x, y, z) && rocks.has(keyOf(x, y, z));
  const r: FluidRuleReader = {
    passable: (x, y, z) => !isRock(x, y, z) && p.passable(x, y, z),
    protoFluid: (x, y, z) => (isRock(x, y, z) ? NO_FLUID : p.protoFluid(x, y, z)),
    nibble: (x, y, z) => (isRock(x, y, z) ? 0 : p.nibble(x, y, z)),
  };
  /** Adds to `found` what the lava voxel (x, y, z) makes in the world `typeAt` reads: itself, or the water below it. */
  const turn = (found: Map<number, number>, typeAt: (x: number, y: number, z: number) => number, x: number, y: number, z: number, source: boolean): void => {
    if (TURNS_LAVA.some(([dx, dy, dz]) => typeAt(x + dx, y + dy, z + dz) === FLUID_WATER)) found.set(keyOf(x, y, z), source ? OBSIDIAN : COBBLESTONE);
    else if (typeAt(x, y - 1, z) === FLUID_WATER) found.set(keyOf(x, y - 1, z), STONE);
  };
  // What touches in the protos themselves: the settle need never visit it.
  const first = new Map<number, number>();
  for (let cz = view.cz0; cz < view.cz0 + view.h; cz++) {
    for (let cx = view.cx0; cx < view.cx0 + view.w; cx++) {
      const col = view.store.proto(cx, cz)!;
      for (let sy = 0; sy < 24; sy++) {
        const f = col.sectionFluid(sy);
        if (typeof f === 'number' && fluidType(f) !== FLUID_LAVA) continue;
        for (let i = 0; i < 4096; i++) {
          const byte = typeof f === 'number' ? f : f[i]!;
          if (fluidType(byte) !== FLUID_LAVA) continue;
          turn(first, (x, y, z) => fluidType(p.protoFluid(x, y, z)), 16 * cx + (i & 15), 16 * sy - 64 + (i >> 8), 16 * cz + ((i >> 4) & 15),
            codeOf(byte) === FLUID_VALUE_SOURCE);
        }
      }
    }
  }
  for (const [k, state] of first) rocks.set(k, state);
  for (let rounds = 1; ; rounds++) {
    // Asked of the protos: a source that only rock shuts in is among them, and gives nothing.
    const seeds = openSources(view, p, (k) => rocks.has(k));
    const water = sparseSettle(FLUID_WATER, r, seeds.water, at, keyOf);
    const lava = sparseSettle(FLUID_LAVA, r, seeds.lava, at, keyOf);
    const typeAt = (x: number, y: number, z: number): number => {
      if (!inside(x, y, z)) return FLUID_NONE;
      const k = keyOf(x, y, z);
      return lava.has(k) ? FLUID_LAVA : water.has(k) ? FLUID_WATER : fluidType(r.protoFluid(x, y, z));
    };
    const found = new Map<number, number>();
    const check = (x: number, y: number, z: number): void => {
      if (typeAt(x, y, z) !== FLUID_LAVA) return;
      // A voxel the lava did not reach is a proto source with nowhere to run.
      turn(found, typeAt, x, y, z, (lava.get(keyOf(x, y, z)) ?? FLUID_VALUE_SOURCE) === FLUID_VALUE_SOURCE);
    };
    // A contact the protos do not hold has a voxel that one of the two reached.
    for (const k of lava.keys()) check(...at(k));
    for (const k of water.keys()) {
      const [x, y, z] = at(k);
      check(x, y + 1, z);
      check(x, y - 1, z);
      check(x + 1, y, z);
      check(x - 1, y, z);
      check(x, y, z + 1);
      check(x, y, z - 1);
    }
    if (found.size > 0) {
      for (const [k, state] of found) rocks.set(k, state);
      continue;
    }
    const bytes = new Map<number, number>();
    for (const [type, values] of [[FLUID_WATER, water], [FLUID_LAVA, lava]] as const) {
      for (const [k, v] of values) {
        if (hasFluid(r.protoFluid(...at(k)))) continue;
        bytes.set(k, packFluid(type, v <= FLUID_VALUE_FALLING ? 0 : v - 1, v === FLUID_VALUE_FALLING, false));
      }
    }
    for (const k of rocks.keys()) if (hasFluid(p.protoFluid(...at(k)))) bytes.set(k, NO_FLUID);
    return { bytes, contacts: new Set(), rocks, rounds };
  }
}

/** What D is compared with, `wholeDecorate`'s: with no contact rock, `rocks` is empty. */
export interface WholeFinal extends WholeSettle {
  /** Each contact rock's state, by key. */
  readonly rocks: ReadonlyMap<number, number>;
}

/** `seamCount`'s counts (the module's doc defines them): plain numbers and the first examples, structured-cloneable. */
export interface SeamCounts {
  /** The columns compared, and those holding a voxel of one of the next five kinds. */
  columns: number;
  wrongColumns: number;
  missing: number;
  weaker: number;
  extra: number;
  stronger: number;
  wrongType: number;
  /** The voxels that differ in bit 6 alone. */
  contactBit: number;
  /** The contact rock that only the caller's world (D) has, that only the whole region has, and of another kind (`rockSeams`). */
  rockOnlyD: number;
  rockOnlyRegion: number;
  rockOther: number;
  /** The cut fronts and their voxels, per fluid. */
  waterFronts: number;
  waterFrontVoxels: number;
  lavaFronts: number;
  lavaFrontVoxels: number;
  /** The first 12 voxels of the five kinds, by y, z, x ascending, with both bytes. */
  examples: (readonly [x: number, y: number, z: number, got: number, want: number])[];
}

/** How many examples a `SeamCounts` keeps. */
const EXAMPLES = 12;

const emptySeams = (): SeamCounts => ({
  columns: 0, wrongColumns: 0, missing: 0, weaker: 0, extra: 0, stronger: 0, wrongType: 0, contactBit: 0,
  rockOnlyD: 0, rockOnlyRegion: 0, rockOther: 0,
  waterFronts: 0, waterFrontVoxels: 0, lavaFronts: 0, lavaFrontVoxels: 0, examples: [],
});

/** A byte's value code (bits 6 and 7 aside). */
export const codeOf = (b: number): number => (!hasFluid(b) ? FLUID_VALUE_DRY : fluidFalling(b) ? FLUID_VALUE_FALLING : fluidLevel(b) === 0 ? FLUID_VALUE_SOURCE : 1 + fluidLevel(b));

/** The 26-connected groups of the voxels `front` holds. */
function groupsOf(view: RegionView, front: ReadonlySet<number>): number {
  const x1 = 16 * (view.cx0 + view.w);
  const z1 = 16 * (view.cz0 + view.h);
  const seen = new Set<number>();
  let groups = 0;
  for (const k0 of front) {
    if (seen.has(k0)) continue;
    groups++;
    seen.add(k0);
    const queue = [k0];
    for (let q = 0; q < queue.length; q++) {
      const [x, y, z] = regionVoxelOf(view, queue[q]!);
      for (let dy = -1; dy <= 1; dy++) {
        for (let nz = Math.max(16 * view.cz0, z - 1); nz <= Math.min(z1 - 1, z + 1); nz++) {
          for (let nx = Math.max(16 * view.cx0, x - 1); nx <= Math.min(x1 - 1, x + 1); nx++) {
            const k = referenceSettleKey(view, nx, y + dy, nz);
            if (!front.has(k) || seen.has(k)) continue;
            seen.add(k);
            queue.push(k);
          }
        }
      }
    }
  }
  return groups;
}

/**
 * The counts over `box` (clipped to the view) of `got`, the settled fluid byte the caller reads at a world voxel,
 * against `whole` (`wholeSettle` or `wholeDecorate` over the same view). `got` is asked inside the box only: a front's
 * neighbour beyond it is the whole settle's. `ground` is the view the cut fronts are read over, `view` with the contact rock
 * of `got`'s world laid in the box and of `whole`'s beyond it; the bytes compared never depend on it. The rock counts stay
 * 0: they are `rockSeams`'.
 */
export function seamCount(
  view: RegionView, box: WaterBox, got: (x: number, y: number, z: number) => number, whole: WholeSettle, ground: RegionView = view,
): SeamCounts {
  const r = protoRuleReader(ground);
  const x0 = Math.max(box.x0, 16 * view.cx0);
  const z0 = Math.max(box.z0, 16 * view.cz0);
  const x1 = Math.min(box.x1, 16 * (view.cx0 + view.w));
  const z1 = Math.min(box.z1, 16 * (view.cz0 + view.h));
  const inBox = (x: number, z: number): boolean => x >= x0 && x < x1 && z >= z0 && z < z1;
  const s = emptySeams();
  const wrong = new Set<number>();
  const found: { k: number; e: SeamCounts['examples'][number] }[] = [];
  const compare = (k: number, x: number, y: number, z: number, g: number, w: number): void => {
    if (g === w) return;
    if (((g ^ w) & ~BIT_6) === 0) {
      s.contactBit++;
      return;
    }
    if (!hasFluid(g)) s.missing++;
    else if (!hasFluid(w)) s.extra++;
    else if (fluidType(g) !== fluidType(w)) s.wrongType++;
    else if (codeOf(g) > codeOf(w)) s.weaker++;
    else s.stronger++;
    wrong.add((z >> 4) * 65_536 + (x >> 4));
    found.push({ k, e: [x, y, z, g, w] });
  };
  for (const [k, w] of whole.bytes) {
    const [x, y, z] = regionVoxelOf(view, k);
    if (inBox(x, z)) compare(k, x, y, z, got(x, y, z), w);
  }
  /** Whether fluid could enter the voxel and none is there. */
  const open = (x: number, y: number, z: number): boolean => r.passable(x, y, z) && !hasFluid(
    inBox(x, z) ? got(x, y, z) : whole.bytes.get(referenceSettleKey(view, x, y, z)) ?? r.protoFluid(x, y, z));
  const cut = (g: number, x: number, y: number, z: number): boolean => {
    if (open(x, y - 1, z)) return true;
    if (!fluidFalling(g) && fluidLevel(g) >= lastLevelOf(fluidType(g))) return false;
    const sides = spreadSides(r, g, x, y, z);
    for (let f = 0; f < 4; f++) if ((sides & (1 << f)) !== 0 && open(x + SIDE_DX[f]!, y, z + SIDE_DZ[f]!)) return true;
    return false;
  };
  const waterFront = new Set<number>();
  const lavaFront = new Set<number>();
  for (let cz = z0 >> 4; 16 * cz < z1; cz++) {
    for (let cx = x0 >> 4; 16 * cx < x1; cx++) {
      s.columns++;
      const col = view.store.proto(cx, cz)!;
      for (let sy = 0; sy < 24; sy++) {
        const f = col.sectionFluid(sy);
        for (let ly = 0; ly < 16; ly++) {
          const y = 16 * sy - 64 + ly;
          for (let z = Math.max(z0, 16 * cz); z < Math.min(z1, 16 * cz + 16); z++) {
            for (let x = Math.max(x0, 16 * cx); x < Math.min(x1, 16 * cx + 16); x++) {
              const g = got(x, y, z);
              const p = typeof f === 'number' ? f : f[(ly << 8) | ((z & 15) << 4) | (x & 15)]!;
              if (g === p) continue;
              const k = referenceSettleKey(view, x, y, z);
              if (!whole.bytes.has(k)) compare(k, x, y, z, g, p);
              if (!hasFluid(g) || ((g ^ p) & ~BIT_6) === 0 || whole.contacts.has(k) || !cut(g, x, y, z)) continue;
              (fluidType(g) === FLUID_WATER ? waterFront : lavaFront).add(k);
            }
          }
        }
      }
    }
  }
  s.wrongColumns = wrong.size;
  s.examples = found.sort((a, b) => a.k - b.k).slice(0, EXAMPLES).map((v) => v.e);
  s.waterFrontVoxels = waterFront.size;
  s.waterFronts = groupsOf(view, waterFront);
  s.lavaFrontVoxels = lavaFront.size;
  s.lavaFronts = groupsOf(view, lavaFront);
  return s;
}

/** The contact rock of `got` (D's) against `want` (`wholeDecorate`'s `rocks`), key → state, over `box`. */
export function rockSeams(
  view: RegionView, box: WaterBox, got: ReadonlyMap<number, number>, want: ReadonlyMap<number, number>,
): Pick<SeamCounts, 'rockOnlyD' | 'rockOnlyRegion' | 'rockOther'> {
  const inBox = (k: number): boolean => {
    const [x, , z] = regionVoxelOf(view, k);
    return x >= box.x0 && x < box.x1 && z >= box.z0 && z < box.z1;
  };
  const out = { rockOnlyD: 0, rockOnlyRegion: 0, rockOther: 0 };
  for (const [k, state] of got) {
    if (!inBox(k)) continue;
    const other = want.get(k);
    if (other === undefined) out.rockOnlyD++;
    else if (other !== state) out.rockOther++;
  }
  for (const k of want.keys()) if (!got.has(k) && inBox(k)) out.rockOnlyRegion++;
  return out;
}

/** The counts of several regions: each summed, the examples the first 12 in the regions' order. */
export function poolSeams(rs: readonly SeamCounts[]): SeamCounts {
  const out = emptySeams();
  for (const r of rs) {
    for (const k of Object.keys(out) as (keyof SeamCounts)[]) if (k !== 'examples') out[k] += r[k];
    out.examples.push(...r.examples.slice(0, EXAMPLES - out.examples.length));
  }
  return out;
}

/** The pin of a seam count read at the final build (SP7f spec §8.2): the reading × 1.15, at least one above it. */
export function seamPinOf(reading: number): number {
  // In integers: 100 × 1.15 falls just short of 115 in floating point.
  return Math.max(Math.floor((reading * 115) / 100), reading + 1);
}

/**
 * C7's `extraVoxels` of one group (SP8b1 spec §6; the user, 2026-12-31): its voxels above the pin, so at most 0 passes.
 * A group without a pin reads NaN, which fails.
 */
export function extraOverPin(count: number, pin: number | undefined): number {
  return pin === undefined ? Number.NaN : count - pin;
}
