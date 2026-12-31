/**
 * The caves metric's region worker (SP6b spec §13 L6, ruling P6), bundled by
 * `buildNodeTaskWorker(dir, {entry: 'test/harness/caveRegionWorker.ts'})` and driven by `measureCaveRegions`
 * (`caveSites.ts`) with 4 of them; `test/metrics/caves.metric.ts` pools what they return. Never part of
 * `src/workers/protocol.ts`.
 *
 * Message: `{type: 'region', handles, site, params, stride, permanence?}`, one per region: the worker attaches the
 * shared store that `genRegion` filled from the region's cached dump (or generated and dumped), reads the region through `regionView`
 * with the debug readings (`pillar`, `terrainT`) on its own DensityContext of the region's seed and params, as
 * `genRegion`'s `debugTags` does, and answers `{type: 'measured', label, result}` with `measureCaveRegion`'s result,
 * the typed arrays' buffers transferred (`countsTransfer`). Anything that throws is answered `{type: 'error', message}`.
 *
 * `measureCaveRegion` is the metric's per-region pass, in one function so the worker and an in-process caller (the unit
 * test) run the same code: first (SP7a spec §13.1-§13.2, D30) the global settle reference over the region's T
 * (`settleRegion`: `referenceSettle` per tile of at most 16 × 16 chunks, each over itself grown by one chunk, the settle's
 * radius, so its working set stays near 0.5 GB per worker on a 32 × 32-chunk region and the overlay equals the whole
 * region's), whose parts read the interior, 2 chunks in from the edge (`interiorOf`); then the grid, the pre-cave tops and
 * the components once; C1-C6's counts (the default group
 * and `cave_heavy`'s regions), C7-C9's, C7's bottom counts (SP6b spec §12.3), B3's border counts (§12.2, with the cave
 * air per biome), `B3.abyssRockStraight`'s counts (§12.2, Task 28: the default group's regions and the biome region), the review
 * poses and SP6b's (`bottomCavern`; the default group's seed '42' default regions only), the biome region's poses and
 * T window (the biomes group's default-profile region, Task 27); then C7's construction counts, `regionCounts` against
 * `referenceCarve`, whose raw reference array never leaves the thread (ruling P6), except in the biomes group, whose
 * job registers no `carverReference`; then the A parts' counts (`water.ts`' `waterRegionCounts`, with the margin
 * barriers' probes), A2's by origin (`a2RegionCounts`, Task 23), A5's (`springFacts`, `a5RegionCounts`, with the steep
 * land of `steepMaskOf`, Task 24) and, on the seed '42' regions, SP7a's review poses (`waterExamples`, its `riverMouth`
 * tightened by `lowMaskOf`, SP7b spec §10, and A5's
 * `a5Examples`, by distance to the region's profile's spawn, found once). Before the settle, the region's springs are
 * found from its proto (`springsOfRegion`), and each settle tile also gives A2's origins and the water/lava contacts
 * (`referenceSettleOrigins`, over the tile's own fixed points). C7.waterWall reads the whole region's settle on the
 * interior (`wholeSettle`, SP7f, run once and read again by the seam measure: the tiles' settle differs from it at their
 * shared lines), its contacts and the proto's rules reader for the spread sides (`caveC7C9Counts`' `water`). SP7b (spec §13.1, D23; Task
 * 13): each settle tile runs in two phases with the replay's springs (`revealSpringList`) and gives the replay reference
 * (`referenceReveal`, over the tile's fixed points, before A2's origins take them; rulings P11), and after every part
 * that reads the view, since D turns its columns to their final sets (rulings P10), F4's caves parts (`measureF4`): D on
 * the interior columns near a spring, their tables against the replay, the listed voxels' bytes against each column's own
 * window settled by the slow reference, the isolated tables and the spring predicate (`f4RegionCounts`).
 * SP7c (spec §2.3, §12.1; Task 23): after F4, A2's permanence counts (`measurePermanence`): the sim's classifier over
 * the region's protos and settled bytes against `permanenceRef.ts`' reference, which settles the permanent sources alone.
 * SP7f (its spec §8.2; Task 3): last of all the seam measure (`measureSeams`, `seams.ts`): D on every interior column
 * still without its final set, its fluid against the whole region's settle (`wholeSettle`); the filled hollows
 * (`water.ts`' `pondCounts`) with the A parts.
 * SP8b1 (its spec §4.8, §6): with the contacts on, F4 and the seam measure compare D with the references that turn them to
 * rock (`windowedDecorate`, `wholeDecorate`), F4's replay runs again over the region with the rock laid
 * (`rockedReplay`), and the permanence counts read the flows after the contacts; every other part reads the settle alone, as
 * before.
 */
import './genOptionsSetup';
import type { Params } from '../../src/core/params/schema';
import { seedFromInput } from '../../src/core/seed';
import { findSpawn } from '../../src/gen/column/spawn';
import { ambientGenOptions, createGenContext, GEN_OPTIONS_OFF, type GenOptions } from '../../src/gen/context';
import { REVEAL_TICKS_LAVA, SIM_TPS } from '../../src/core/constants';
import { revealEntryHop, revealEntryIndex, revealEntryOffset, revealOffsetOf, revealPairBit } from '../../src/core/revealEntry';
import type { GenContext } from '../../src/gen/context';
import { createDensityContext } from '../../src/gen/density/context';
import { fillColumnD } from '../../src/metrics/region';
import { createPermanence, createSimSampler } from '../../src/sim/permanence';
import { FLUID_LAVA, FLUID_WATER, fluidType } from '../../src/world/blocks/fluid';
import { ICE } from '../../src/world/blocks/index';
import type { ColumnView } from '../../src/world/store/api';
import { createStore } from '../../src/world/store/store';
import { settleFarOf, type SpringList } from '../../src/gen/fluids/springs';
import { attachStore, type StoreHandles } from '../../src/world/store/store';
import {
  abyssRockCounts, barrierProbe, biomeTileMasks, CAP_AIR_Y, caveBiomeExamples, caveBorderCounts, caveBottomCounts, caveC7C9Counts, caveComponents, caveExamples, caveGridOf, caveRegionCounts, countsTransfer, flatWallDetail,
  landMask, localThickness, preCaveTops, ravinePathsOf, regionCounts, riverMaskOf, sp6bCaveExamples, wetMask,
  type AbyssRockCounts, type BiomeExampleId, type C7C9Options, type CarverRegionCounts, type CaveBorderCounts, type CaveBottomCounts, type CaveC7C9Counts, type CavePose, type CaveRegionCounts, type ExampleId,
  type Sp6bExampleId,
} from './caveMetrics';
import type { Site } from './caveSites';
import {
  referenceCarve, referenceReplayMs, referenceReveal, referenceRevealColumn, referenceSettle, referenceSettleKey, referenceSettleOrigins,
  rockedView, windowedDecorate, type ReferenceReveal,
} from './refs';
import { generatedInto, permanenceReference, permanenceRegionCounts, permanentFlowCodes, type PermanenceRegionCounts } from './permanenceRef';
import { HARNESS_SETTLE_RADIUS, regionView, type RegionView } from './regionView';
import { seamCount, wholeFinal, wholeSettle, type SeamCounts, type WholeFinal, type WholeSettle } from './seams';
import { settledView } from './settledView';
import { genContextWith } from './regionWorker';
import {
  a2RegionCounts, a5Examples, a5RegionCounts, loadWaterRegion, lowMaskOf, marginProbes, noLevelMaskOf, ORIGIN_SPRING, pondCounts, protoRuleReader,
  regionSpringList, regionVoxelOf, settledBytes, springFacts, springMatches, springsOfRegion, steepMaskOf, waterExamples, waterRegionCounts, type A2RegionCounts,
  type A5Examples, type A5RegionCounts, type PondCounts, type SettledBytes, type SpringMatches, type WaterBox, type WaterExampleId, type WaterRegionCounts,
} from './water';

/** One region's measurements (ruling P6): every field structured-cloneable. */
export interface CaveRegionResult {
  /**
   * C1-C6's counts: the default group's regions (default and large_biomes) and `cave_heavy`'s (its C1 and C2, SP6b spec
   * §12.3), else null.
   */
  readonly c16: CaveRegionCounts | null;
  readonly c79: CaveC7C9Counts;
  /**
   * C7's bottom counts (SP6b spec §12.3): the flat floors on the bedrock plane, all flat faces, the exposed bedrock and
   * the bedrock, and the accumulators of bottomFlatRatio, bottomFloorSpread and the records (Task 21).
   */
  readonly bottom: CaveBottomCounts;
  /**
   * B3's border counts (SP6b spec §12.2; Task 26): per biome pair and overall, the border faces per axis and plane
   * residue mod 4, the cave-air face pairs, the straight runs on every 4th layer, the planar patches and the skin by a
   * border, the cave air per biome (Task 28: `cave_heavy`'s shares).
   */
  readonly borders: CaveBorderCounts;
  /**
   * `B3.abyssRockStraight`'s counts (SP6b spec §12.2, Task 28; `abyssRockCounts`): the abyss rock's boundary edges on
   * walls, those in straight runs, the abyss walls; the default group's regions and the biome region only, else null.
   */
  readonly abyssRock: AbyssRockCounts | null;
  /** The review poses: the seed '42' default regions only, else null. */
  readonly examples: Record<ExampleId, CavePose | null> | null;
  /** SP6b's review poses (`bottomCavern`; rulings P17, P59): the seed '42' default regions only, else null. */
  readonly sp6bExamples: Record<Sp6bExampleId, CavePose | null> | null;
  /** The biome region's review poses (`caveBiomeExamples`, Task 27): the biomes group's biome region only, else null. */
  readonly biomeExamples: Record<BiomeExampleId, CavePose | null> | null;
  /**
   * The biome region's stored-nibble mask per 8 × 8-chunk tile (`biomeTileMasks`; ruling P33's T check, re-checked by the
   * metric): the biome region only, else null.
   */
  readonly biomeTiles: number[] | null;
  /**
   * The ms of the shared grid and components, of C1-C6 (with the thickness), of C7-C9, of the bottom, of the border
   * counts, of the abyss rock's counts, of the poses (every list, and the biome region's tile masks); SP7a: of the settle
   * reference (with the springs and A2's origins, Task 23) and of the A counts with SP7a's poses (A5's, Task 24, included);
   * SP7b (Task 13): of the replay inside the settle (`referenceReplayMs`) and of F4's D runs, isolated runs and counts.
   * SP7c (Task 23): of the permanence counts (the reference, its settle of the permanent sources and the runtime classes).
   * SP7f (Task 3): of the seam measure (the whole settle, the D runs left and the comparison).
   */
  readonly ms: {
    shared: number; c16: number; c79: number; bottom: number; borders: number; abyssRock: number; examples: number; settle: number; water: number;
    replay: number; f4: number; permanence: number; seams: number;
  };
  /**
   * C7's construction counts: `regionCounts(view, referenceCarve(…), capY, barrierProbe(…))` (SP7a: the aquifer's
   * barriers excluded), capY on floating_islands only; null in the
   * biomes group (its job registers no C7 call).
   */
  readonly carver: CarverRegionCounts | null;
  /** The A parts' counts on the interior (SP7a spec §13.1, `waterRegionCounts`); null for a region without an interior. */
  readonly water: WaterRegionCounts | null;
  /** A2's counts on the interior by origin, with the contacts (SP7a spec §13.1, `a2RegionCounts`; Task 23); null as `water`. */
  readonly a2: A2RegionCounts | null;
  /** SP7a's review poses (§13.9, `waterExamples`, nearest its profile's spawn): the seed '42' regions only, else null. */
  readonly waterExamples: Record<WaterExampleId, CavePose | null> | null;
  /**
   * A5's counts on the interior (SP7a spec §13.1, `a5RegionCounts`; Task 24: the springs and their falls, the abyss's
   * water); null as `water`.
   */
  readonly a5: A5RegionCounts | null;
  /** A5's review poses (§13.9, `a5Examples`, by distance to its profile's spawn): the seed '42' regions only, else null. */
  readonly a5Examples: A5Examples | null;
  /** F4's caves parts on the interior (SP7b spec §13.1, `f4RegionCounts`; Task 13); null as `water`. */
  readonly f4: F4RegionCounts | null;
  /**
   * The permanence counts on the interior (SP7c spec §2.3, §12.1; Task 23: `measurePermanence`, the runtime classes
   * against `permanenceRef.ts`' reference); null as `water`.
   */
  readonly permanence: PermanenceRegionCounts | null;
  /** The seam measure on the interior (SP7f spec §8.2, `seamCount`: D's output against the whole settle); null as `water`. */
  readonly seams: SeamCounts | null;
  /** The filled hollows (SP7f spec §5 D5, `pondCounts`); null as `water`. */
  readonly ponds: PondCounts | null;
  /** The worker's largest resident set sampled around the settle's tiles, in MB (`SettleReveal`'s; rulings P19). */
  readonly rssPeakMB: number;
}

export interface CaveRegionMsg {
  readonly type: 'region';
  readonly handles: StoreHandles;
  readonly site: Site;
  readonly params: Params;
  /** C7.switchWall's chunk stride. */
  readonly stride: number;
  /** Whether the region runs the permanence pass (`MeasureCaveRegionOptions`; default true). */
  readonly permanence?: boolean;
}

export type CaveRegionReply =
  | { type: 'measured'; label: string; result: CaveRegionResult }
  | { type: 'error'; message: string };

/** The chunks a region's interior lies in from each edge (SP7a spec §13.1: 2 chunks, beyond the settle's radius of 16). */
export const INTERIOR_CHUNKS = 2;
/** `settleRegion`'s tile, in chunks per axis. */
export const SETTLE_TILE_CHUNKS = 16;

/** The interior of the view's region (`INTERIOR_CHUNKS` in from each edge); null when the region is too small to hold one. */
export function interiorOf(view: Pick<RegionView, 'cx0' | 'cz0' | 'w' | 'h'>): WaterBox | null {
  if (view.w <= 2 * INTERIOR_CHUNKS || view.h <= 2 * INTERIOR_CHUNKS) return null;
  return {
    x0: 16 * (view.cx0 + INTERIOR_CHUNKS), z0: 16 * (view.cz0 + INTERIOR_CHUNKS),
    x1: 16 * (view.cx0 + view.w - INTERIOR_CHUNKS), z1: 16 * (view.cz0 + view.h - INTERIOR_CHUNKS),
  };
}

/** `settleRegion`'s A2 outputs (SP7a spec §13.1, Task 23): the region's springs in, the origins and contacts out. */
export interface SettleOrigins {
  /** The region's springs (`springsOfRegion` over the same view). */
  readonly springs: SpringList;
  /** Receive `referenceSettleOrigins`' labels and contacts over the whole region, keyed `referenceSettleKey(view, …)`. */
  readonly origins: Map<number, number>;
  readonly contacts: Set<number>;
}

/**
 * `settleRegion`'s replay (SP7b spec §13.1, D23; Task 13): its springs in, `referenceReveal`'s result over the whole
 * region out (keyed `referenceSettleKey(view, …)`, the columns as `referenceRevealColumn(view, …)`), with the cost.
 */
export interface SettleReveal {
  /** The replay's springs (`revealSpringList`: T's springs of the view, the adjacent ones left out). */
  readonly springs: SpringList;
  readonly hops: Map<number, number>;
  readonly columns: Map<number, number>;
  readonly reach: Map<number, number[]>;
  readonly dropped: Set<number>;
  /** The replays' milliseconds summed over the tiles (`referenceReplayMs`). */
  replayMs: number;
  /** The worker's largest resident set sampled around each tile's settle, in MB (rulings P19). */
  rssPeakMB: number;
}

/**
 * The global settle reference over the view's region (SP7a spec §13.4, D30), keyed `referenceSettleKey(view, …)`:
 * `referenceSettle` over each tile of at most `tile` × `tile` chunks (from the region's corner) grown by `radius` chunks
 * (the settle's radius in columns, SP7f) on every side inside the region, its entries on the tile kept. A run has no
 * limit (SP7f spec §6.1), so a tile's entries equal the whole region's only where no run enters the tile from beyond its
 * grown edge; one that does is missing from the tile, as from D's own window. Each tile's reference needs about
 * (tile + 2·radius)² / (w·h) of the whole one's memory (the unit test compares the two on a region with no such run).
 * With `withOrigins` (Task 23), each tile also runs `referenceSettleOrigins` on its grown view right after its
 * `referenceSettle` (so over the same fixed points), with the springs inside that view, its labels and contacts on the
 * tile kept. With `withReveal` (SP7b, Task 13; rulings P11), each tile's `referenceSettle` runs in two
 * phases with the replay's springs inside its grown view (the same bytes), and `referenceReveal` reads that tile's
 * fixed points right after it, before `referenceSettleOrigins` takes them, its hops, columns and reach on the tile
 * kept: one global settle per tile.
 */
export function settleRegion(
  view: RegionView, tile = SETTLE_TILE_CHUNKS, withOrigins: SettleOrigins | null = null, withReveal: SettleReveal | null = null,
  radius = HARNESS_SETTLE_RADIUS,
): Map<number, number> {
  const out = new Map<number, number>();
  const rss = (): void => {
    if (withReveal !== null) withReveal.rssPeakMB = Math.max(withReveal.rssPeakMB, Math.round(process.memoryUsage().rss / (1 << 20)));
  };
  for (let tz = 0; tz < view.h; tz += tile) {
    for (let tx = 0; tx < view.w; tx += tile) {
      const ax0 = Math.max(0, tx - radius);
      const az0 = Math.max(0, tz - radius);
      const sub: RegionView = {
        ...view, cx0: view.cx0 + ax0, cz0: view.cz0 + az0, w: Math.min(view.w, tx + tile + radius) - ax0, h: Math.min(view.h, tz + tile + radius) - az0,
      };
      const W = 16 * sub.w;
      const D = 16 * sub.h;
      const box = {
        x0: 16 * (view.cx0 + tx), z0: 16 * (view.cz0 + tz),
        x1: 16 * (view.cx0 + Math.min(view.w, tx + tile)), z1: 16 * (view.cz0 + Math.min(view.h, tz + tile)),
      };
      /** A key of `sub` as a key of `view`. */
      const toView = (k: number): number => {
        const x = 16 * sub.cx0 + (k % W);
        const z = 16 * sub.cz0 + (Math.floor(k / W) % D);
        return referenceSettleKey(view, x, Math.floor(k / (W * D)) - 64, z);
      };
      /** The springs of `list` inside the grown view, keyed on it. */
      const inSub = (list: SpringList): SpringList => {
        const springs: SpringList = { n: 0, pos: new Int32Array(list.n), kind: new Uint8Array(list.n), dir: new Uint8Array(list.n) };
        for (let i = 0; i < list.n; i++) {
          const [x, y, z] = regionVoxelOf(view, list.pos[i]!);
          if (x < 16 * sub.cx0 || x >= 16 * sub.cx0 + W || z < 16 * sub.cz0 || z >= 16 * sub.cz0 + D) continue;
          const j = springs.n++;
          springs.pos[j] = referenceSettleKey(sub, x, y, z);
          springs.kind[j] = list.kind[i]!;
          springs.dir[j] = list.dir[i]!;
        }
        return springs;
      };
      const revealSprings = withReveal === null ? null : inSub(withReveal.springs);
      rss();
      for (const [k, v] of referenceSettle(sub, box, revealSprings)) out.set(toView(k), v);
      if (withReveal !== null) {
        rss();
        const r = referenceReveal(sub, box, revealSprings!);
        /** A spring column of `sub` as one of `view`. */
        const columnToView = (c: number): number => referenceRevealColumn(view, sub.cx0 + (c % sub.w), sub.cz0 + Math.floor(c / sub.w));
        for (const [k, h] of r.hops) {
          const kv = toView(k);
          withReveal.hops.set(kv, h);
          withReveal.columns.set(kv, columnToView(r.columns.get(k)!));
          withReveal.reach.set(kv, r.reach.get(k)!.map(columnToView));
        }
        for (const k of r.dropped) withReveal.dropped.add(toView(k));
        withReveal.replayMs += referenceReplayMs(sub, revealSprings!);
      }
      if (withOrigins === null) continue;
      const springs = inSub(withOrigins.springs);
      const origins = new Map<number, number>();
      const contacts = new Set<number>();
      referenceSettleOrigins(sub, box, springs, origins, contacts);
      for (const [k, v] of origins) withOrigins.origins.set(toView(k), v);
      for (const k of contacts) withOrigins.contacts.add(toView(k));
    }
  }
  return out;
}

/**
 * The replay's springs (SP7b spec §3.4, §13.1): T's springs of `springs` (`springsOfRegion` over `view`) but those with
 * another of them among their 6 neighbours (two-faced, `A5.adjacentSprings`' rule), which fail D's predicate by design:
 * their flow is standing in D's phase 1 and shows complete, so the replay leaves them standing too.
 */
export function revealSpringList(view: Pick<RegionView, 'cx0' | 'cz0' | 'w' | 'h'>, springs: SpringList): SpringList {
  const all = new Set<number>();
  for (let i = 0; i < springs.n; i++) all.add(springs.pos[i]!);
  const out: SpringList = { n: 0, pos: new Int32Array(springs.n), kind: new Uint8Array(springs.n), dir: new Uint8Array(springs.n) };
  const x0 = 16 * view.cx0, z0 = 16 * view.cz0, x1 = x0 + 16 * view.w, z1 = z0 + 16 * view.h;
  const at = (x: number, y: number, z: number): boolean => x >= x0 && x < x1 && z >= z0 && z < z1 && y >= -64 && y < 320 && all.has(referenceSettleKey(view, x, y, z));
  for (let i = 0; i < springs.n; i++) {
    const [x, y, z] = regionVoxelOf(view, springs.pos[i]!);
    if (at(x, y + 1, z) || at(x, y - 1, z) || at(x + 1, y, z) || at(x - 1, y, z) || at(x, y, z + 1) || at(x, y, z - 1)) continue;
    const j = out.n++;
    out.pos[j] = springs.pos[i]!;
    out.kind[j] = springs.kind[i]!;
    out.dir[j] = springs.dir[i]!;
  }
  return out;
}

/**
 * F4's caves parts on one region's interior (SP7b spec §13.1, D23; Task 13), and the recorded figures' sums: every
 * field structured-cloneable and independent of the worker count.
 */
export interface F4RegionCounts {
  /**
   * Interior spring-flow voxels whose table hop differs from the replay's round, whose stored offset is not the
   * replay's column, or that one side lists and the other not, plus the interior columns whose link mask differs from
   * the replay's reach pairs. A truncated column's entries are not compared (its flow shows complete, by design:
   * `truncatedColumns`); its links are.
   */
  readonly arrivalMismatch: number;
  /**
   * Listed voxels that water wets without the springs: those whose origin (`referenceSettleOrigins`) is not a spring's
   * (`ORIGIN_SPRING`), and those the reference neither replays nor drops (held before phase 2, SP7f).
   */
  readonly standingAnimated: number;
  /** Listed voxels whose byte by the slow reference over the column's own 5 × 5 (`windowedDecorate`) differs from D's. */
  readonly finalBytes: number;
  /**
   * On the interior's columns holding entries, the differences between the table D writes from the column's own 5 × 5
   * on a fresh store and the region's (entries in one and not the other, plus 1 for the links, plus 1 for the
   * truncated bit).
   */
  readonly isolated: number;
  /** `springMatches`' misses (adjacent springs excluded) and false hits on the interior. */
  readonly springMisses: number;
  readonly springFalseHits: number;
  /** The interior's spring-flow voxels no entry may name (`referenceReveal`'s `dropped`; SP7f spec §6.4): shown complete. */
  readonly droppedEntries: number;
  /** Interior columns whose header has the truncated bit. */
  readonly truncatedColumns: number;
  /** The largest slot use of an interior column, 12 + 4·count (0 with no slot). */
  readonly tableBytesMax: number;
  /** The interior's columns holding a slot, and its columns (`tableColumnsShare` pools their sums). */
  readonly tableColumns: number;
  readonly interiorColumns: number;
  /** The interior's replayed voxels two or more spring columns reach. */
  readonly crossColumnMeets: number;
  /** The largest hop of a listed lava voxel, −1 with none (`lavaRevealMaxS` = its 1.5 s per hop). */
  readonly lavaHopMax: number;
  /** The sample: listed entries, replayed voxels, T's springs and the predicate's hits on the interior, adjacent springs. */
  readonly listed: number;
  readonly replayed: number;
  readonly tSprings: number;
  readonly hits: number;
  readonly adjacent: number;
  /** The interior columns D ran on (a spring in their 3 × 3), and the isolated D runs. */
  readonly decorated: number;
  readonly isolatedColumns: number;
}

/** `f4RegionCounts`' inputs, keyed on the view as `referenceSettleKey` and `referenceRevealColumn`. */
export interface F4Inputs {
  /** The interior (`interiorOf`), whole chunks. */
  readonly interior: WaterBox;
  /** D's reveal slot (its 3 + count words) per column holding one; a column absent holds no slot. */
  readonly tables: ReadonlyMap<number, Uint32Array>;
  /** The table D writes from each such column's own 5 × 5 on a fresh store (null: no slot), for `isolated`. */
  readonly isolated: ReadonlyMap<number, Uint32Array | null>;
  /** `referenceReveal`'s result over the region (`SettleReveal`'s). */
  readonly replay: ReferenceReveal;
  /** `referenceSettleOrigins`' labels over the region. */
  readonly origins: ReadonlyMap<number, number>;
  /**
   * Interior column (cx, cz)'s settled fluid byte at world voxel (x, y, z) by the slow reference over its own window
   * (`windowedDecorate`); asked once per column whose table lists entries and is not truncated.
   */
  readonly reference: (cx: number, cz: number) => (x: number, y: number, z: number) => number;
  /** D's settled fluid byte at world voxel (x, y, z) (the final set, no diff). */
  readonly final: (x: number, y: number, z: number) => number;
  /** `springMatches` on the interior. */
  readonly matches: SpringMatches;
  /** The interior columns D ran on (recorded). */
  readonly decorated: number;
}

/** The differences between two reveal slots' words (null: no slot): entries in one only, the links, the truncated bit. */
function slotDifferences(a: Uint32Array | null, b: Uint32Array | null): number {
  const entries = (t: Uint32Array | null): Set<number> => new Set(t === null ? [] : t.subarray(3));
  const ea = entries(a);
  const eb = entries(b);
  let n = 0;
  for (const e of ea) if (!eb.has(e)) n++;
  for (const e of eb) if (!ea.has(e)) n++;
  if ((a?.[1] ?? 0) !== (b?.[1] ?? 0) || (a?.[2] ?? 0) !== (b?.[2] ?? 0)) n++;
  if (((a?.[0] ?? 0) >>> 16 & 1) !== ((b?.[0] ?? 0) >>> 16 & 1)) n++;
  return n;
}

/** F4's caves parts over the interior's columns (`F4RegionCounts`' doc), from D's tables against the replay. */
export function f4RegionCounts(view: Pick<RegionView, 'cx0' | 'cz0' | 'w' | 'h'>, o: F4Inputs): F4RegionCounts {
  const W = 16 * view.w;
  const D = 16 * view.h;
  const { interior: b, replay } = o;
  const [icx0, icz0, icx1, icz1] = [b.x0 >> 4, b.z0 >> 4, b.x1 >> 4, b.z1 >> 4];
  // The replay's voxels by interior column.
  const byColumn = new Map<number, number[]>();
  for (const k of replay.hops.keys()) {
    const x = 16 * view.cx0 + (k % W);
    const z = 16 * view.cz0 + (Math.floor(k / W) % D);
    if (x < b.x0 || x >= b.x1 || z < b.z0 || z >= b.z1) continue;
    const c = referenceRevealColumn(view, x >> 4, z >> 4);
    const list = byColumn.get(c);
    if (list === undefined) byColumn.set(c, [k]);
    else list.push(k);
  }
  let droppedEntries = 0;
  for (const k of replay.dropped) {
    const x = 16 * view.cx0 + (k % W);
    const z = 16 * view.cz0 + (Math.floor(k / W) % D);
    if (x >= b.x0 && x < b.x1 && z >= b.z0 && z < b.z1) droppedEntries++;
  }
  let arrivalMismatch = 0, standingAnimated = 0, finalBytes = 0, isolated = 0, truncatedColumns = 0;
  let tableBytesMax = 0, tableColumns = 0, crossColumnMeets = 0, lavaHopMax = -1, listed = 0, replayed = 0, isolatedColumns = 0;
  for (let cz = icz0; cz < icz1; cz++) {
    for (let cx = icx0; cx < icx1; cx++) {
      const c = referenceRevealColumn(view, cx, cz);
      const words = o.tables.get(c) ?? null;
      const count = words === null ? 0 : words[0]! & 0xffff;
      const truncated = words !== null && ((words[0]! >>> 16) & 1) === 1;
      const keys = byColumn.get(c) ?? [];
      replayed += keys.length;
      if (words !== null) {
        tableColumns++;
        tableBytesMax = Math.max(tableBytesMax, 4 * (3 + count));
      }
      if (truncated) truncatedColumns++;
      if (!truncated) {
        const seen = new Set<number>();
        const settled = count === 0 ? null : o.reference(cx, cz);
        for (let i = 0; i < count; i++) {
          const e = words![3 + i]!;
          const index = revealEntryIndex(e);
          const x = 16 * cx + (index & 15);
          const y = (index >> 8) - 64;
          const z = 16 * cz + ((index >> 4) & 15);
          const k = referenceSettleKey(view, x, y, z);
          const hop = revealEntryHop(e);
          const off = revealEntryOffset(e);
          const spring = referenceRevealColumn(view, cx + (off % 3) - 1, cz + Math.floor(off / 3) - 1);
          listed++;
          seen.add(k);
          if (replay.hops.get(k) !== hop || replay.columns.get(k) !== spring) arrivalMismatch++;
          if (o.origins.get(k) !== ORIGIN_SPRING || (!replay.hops.has(k) && !replay.dropped.has(k))) standingAnimated++;
          const fin = o.final(x, y, z);
          if (settled!(x, y, z) !== fin) finalBytes++;
          if (fluidType(fin) === FLUID_LAVA) lavaHopMax = Math.max(lavaHopMax, hop);
        }
        for (const k of keys) if (!seen.has(k)) arrivalMismatch++;
      }
      // The replay's links: the pairs of offsets among each voxel's reaching columns.
      let lo = 0;
      let hi = 0;
      let outside = false;
      for (const k of keys) {
        const r = replay.reach.get(k)!;
        if (r.length >= 2) crossColumnMeets++;
        const offs = r.map((s) => {
          const dx = view.cx0 + (s % view.w) - cx;
          const dz = view.cz0 + Math.floor(s / view.w) - cz;
          if (Math.abs(dx) > 1 || Math.abs(dz) > 1) outside = true;
          return revealOffsetOf(Math.max(-1, Math.min(1, dx)), Math.max(-1, Math.min(1, dz)));
        }).sort((p, q) => p - q);
        for (let i = 0; i < offs.length; i++) {
          for (let j = i + 1; j < offs.length; j++) {
            const bit = revealPairBit(offs[i]!, offs[j]!);
            if (bit < 32) lo |= 1 << bit;
            else hi |= 1 << (bit - 32);
          }
        }
      }
      if (outside || (lo >>> 0) !== (words?.[1] ?? 0) || hi !== (words?.[2] ?? 0)) arrivalMismatch++;
      if (words !== null && (count > 0 || truncated)) {
        isolatedColumns++;
        isolated += slotDifferences(words, o.isolated.get(c) ?? null);
      }
    }
  }
  return {
    arrivalMismatch, standingAnimated, finalBytes, isolated, springMisses: o.matches.misses, springFalseHits: o.matches.falseHits,
    droppedEntries, truncatedColumns, tableBytesMax, tableColumns, interiorColumns: (icx1 - icx0) * (icz1 - icz0), crossColumnMeets, lavaHopMax,
    listed, replayed, tSprings: o.matches.tSprings, hits: o.matches.hits, adjacent: o.matches.adjacent, decorated: o.decorated,
    isolatedColumns,
  };
}

/** F4's caves parts pooled over regions (sums; the recorded figures as §13.1 names them). */
export function f4Parts(rs: readonly F4RegionCounts[]): {
  arrivalMismatch: number; standingAnimated: number; finalBytes: number; isolated: number; springMisses: number; springFalseHits: number;
  droppedEntries: number; truncatedColumns: number; tableBytesMax: number; tableColumnsShare: number; crossColumnMeets: number; lavaRevealMaxS: number;
} {
  const sum = (f: (r: F4RegionCounts) => number): number => rs.reduce((a, r) => a + f(r), 0);
  const interior = sum((r) => r.interiorColumns);
  return {
    arrivalMismatch: sum((r) => r.arrivalMismatch), standingAnimated: sum((r) => r.standingAnimated), finalBytes: sum((r) => r.finalBytes),
    isolated: sum((r) => r.isolated), springMisses: sum((r) => r.springMisses), springFalseHits: sum((r) => r.springFalseHits),
    droppedEntries: sum((r) => r.droppedEntries), truncatedColumns: sum((r) => r.truncatedColumns), tableBytesMax: Math.max(0, ...rs.map((r) => r.tableBytesMax)),
    tableColumnsShare: interior === 0 ? Number.NaN : sum((r) => r.tableColumns) / interior, crossColumnMeets: sum((r) => r.crossColumnMeets),
    lavaRevealMaxS: Math.max(0, ...rs.map((r) => r.lavaHopMax)) * (REVEAL_TICKS_LAVA / SIM_TPS),
  };
}

/** The parts of `measureCaveRegion` that read the grid (its own function, so the grid is released before the carver pass). */
function measureGrid(
  view: RegionView, site: Site, params: Params, stride: number, water: C7C9Options['water'],
): Omit<CaveRegionResult, 'carver' | 'water' | 'a2' | 'waterExamples' | 'a5' | 'a5Examples' | 'f4' | 'permanence' | 'seams' | 'ponds' | 'rssPeakMB' | 'ms'> & {
  ms: Omit<CaveRegionResult['ms'], 'settle' | 'water' | 'replay' | 'f4' | 'permanence' | 'seams'>;
} {
  // The default group (the default and large_biomes profiles; C7-C9's "default" group), `cave_heavy`'s regions (C1, C2
  // and C9 recorded on it, SP6b spec §12.3) and the biome region (the biomes group's default-profile region, §12.2).
  const isDefault = site.group === 'default';
  const caveHeavy = site.profile === 'cave_heavy';
  const biomeRegion = site.group === 'biomes' && site.profile === 'default';
  const t0 = performance.now();
  const grid = caveGridOf(view);
  const tops = preCaveTops(grid);
  const c = caveComponents(grid, tops);
  const t1 = performance.now();
  const pillar = (x: number, y: number, z: number): boolean => view.pillar(x, y, z);
  const thick = isDefault || caveHeavy ? localThickness(c, grid.w, grid.d) : null;
  const c16 = isDefault || caveHeavy ? caveRegionCounts(grid, pillar, ravinePathsOf(grid, site.seed, params), 128, { tops, c, thick }) : null;
  const t2 = performance.now();
  const land = landMask(grid);
  const river = riverMaskOf(grid, site.seed, params);
  const eligible = land.map((v, p) => (v === 1 && river[p] === 0 ? 1 : 0));
  const seaFloor = site.profile === 'archipelago' ? wetMask(grid) : null;
  const c79 = caveC7C9Counts(grid, tops, c, {
    T: isDefault ? (x, y, z) => view.terrainT(x, y, z) : null, stride, eligible, seaFloor, ...(water === undefined ? {} : { water }),
  });
  const t3 = performance.now();
  // C7.bottomPlane's flat faces are every position's (C7.flatWallShare's are the sea floor's on archipelago).
  const bottom = caveBottomCounts(grid, seaFloor === null ? c79.flat : flatWallDetail(grid), c);
  const t4 = performance.now();
  const borders = caveBorderCounts(grid);
  const t5 = performance.now();
  const abyssRock = isDefault || biomeRegion ? abyssRockCounts(grid) : null;
  const t6 = performance.now();
  const poses = isDefault && site.seed === '42' && site.profile === 'default';
  const examples = poses ? caveExamples(grid, tops, c, thick, pillar) : null;
  const sp6bExamples = poses ? sp6bCaveExamples(grid, c) : null;
  const biomeExamples = biomeRegion ? caveBiomeExamples(grid, c) : null;
  const biomeTiles = biomeRegion ? biomeTileMasks(grid) : null;
  const t7 = performance.now();
  return {
    c16, c79, bottom, borders, abyssRock, examples, sp6bExamples, biomeExamples, biomeTiles,
    ms: {
      shared: Math.round(t1 - t0), c16: Math.round(t2 - t1), c79: Math.round(t3 - t2), bottom: Math.round(t4 - t3),
      borders: Math.round(t5 - t4), abyssRock: Math.round(t6 - t5), examples: Math.round(t7 - t6),
    },
  };
}

/**
 * Runs `f` with the whole region's settle in `bytes.fl`, then puts the tiles' settle back: the two differ in few voxels,
 * and a second array of the region's size would cost each worker 100 MB.
 */
function withWholeSettle<T>(bytes: SettledBytes, whole: WholeSettle, f: () => T): T {
  const { fl, orig } = bytes;
  const tiles = new Map<number, number>();
  const put = (k: number, b: number): void => {
    if (fl[k] === b) return;
    tiles.set(k, fl[k]!);
    fl[k] = b;
  };
  for (const [k, b] of orig) if (!whole.bytes.has(k)) put(k, b);
  for (const [k, b] of whole.bytes) put(k, b);
  try {
    return f();
  } finally {
    for (const [k, b] of tiles) fl[k] = b;
  }
}

/**
 * `settleRegion`'s replay and origins over the view with the contact rock `rocks` laid (SP8b1 spec §4.8), as D's last round
 * leaves the protos: `springs` (T's of the view) without those that turned to rock. A spring beside one of those stays out
 * of the replay, as in D, which looks for its springs before any rock is laid.
 */
export function rockedReplay(
  view: RegionView, springs: SpringList, rocks: ReadonlyMap<number, number>,
): { readonly reveal: SettleReveal; readonly origins: ReadonlyMap<number, number> } {
  const left = (list: SpringList): SpringList => {
    const out: SpringList = { n: 0, pos: new Int32Array(list.n), kind: new Uint8Array(list.n), dir: new Uint8Array(list.n) };
    for (let i = 0; i < list.n; i++) {
      if (rocks.has(list.pos[i]!)) continue;
      const j = out.n++;
      out.pos[j] = list.pos[i]!;
      out.kind[j] = list.kind[i]!;
      out.dir[j] = list.dir[i]!;
    }
    return out;
  };
  const withOrigins: SettleOrigins = { springs: left(springs), origins: new Map(), contacts: new Set() };
  const reveal: SettleReveal = {
    springs: left(revealSpringList(view, springs)), hops: new Map(), columns: new Map(), reach: new Map(), dropped: new Set(), replayMs: 0, rssPeakMB: 0,
  };
  settleRegion(rockedView(view, rocks), SETTLE_TILE_CHUNKS, withOrigins, reveal);
  return { reveal, origins: withOrigins.origins };
}

const NEVER = (): boolean => false;
/** A section's 4096 entries from a view's section (its slot, or its uniform value). */
const fillSection = <T extends Uint16Array | Uint8Array>(dst: T, src: T | number): T => {
  if (typeof src === 'number') dst.fill(src);
  else dst.set(src);
  return dst;
};

/**
 * The reveal table D writes for (cx, cz) from its own window alone (F4's `isolated`, `DT1.settleIsolated`'s pattern;
 * rulings P10): the (2·`radius` + 1)² columns' proto sets (sections, aux A, aux B) copied into a fresh plain store at
 * Proto, D on the column there; a copy of its slot's words, or null with no slot.
 */
export function isolatedRevealTable(view: RegionView, ctx: GenContext, cx: number, cz: number, radius = HARNESS_SETTLE_RADIUS): Uint32Array | null {
  const store = createStore({ shared: false, maxBlockBytes: 64 << 20, maxByteBytes: 64 << 20 });
  const blocks = new Uint16Array(4096);
  const fluid = new Uint8Array(4096);
  const cave = new Uint8Array(4096);
  for (let z = cz - radius; z <= cz + radius; z++) {
    for (let x = cx - radius; x <= cx + radius; x++) {
      const v = view.store.proto(x, z);
      if (v === null) throw new Error(`isolatedRevealTable: column (${x}, ${z}) has no proto set`);
      const w = store.claimColumn(x, z, 0);
      for (let sy = 0; sy < 24; sy++) {
        w.setProto(sy, fillSection(blocks, v.sectionBlocks(sy)), fillSection(fluid, v.sectionFluid(sy)), fillSection(cave, v.sectionCave(sy)));
      }
      const a = v.aux();
      if (a !== null) {
        const dst = w.aux().worldSurfaceWG;
        new Uint8Array(dst.buffer, dst.byteOffset, 4096).set(new Uint8Array(a.worldSurfaceWG.buffer, a.worldSurfaceWG.byteOffset, 4096));
      }
      const ab = v.auxB();
      if (ab !== null) {
        const dst = w.auxB().caveBiomeQ;
        new Uint8Array(dst.buffer, dst.byteOffset, 4096).set(new Uint8Array(ab.caveBiomeQ.buffer, ab.caveBiomeQ.byteOffset, 4096));
      }
      w.commit(1);
    }
  }
  if (!fillColumnD(store, ctx, cx, cz, NEVER)) throw new Error(`isolatedRevealTable: D of (${cx}, ${cz}) stopped`);
  return store.final(cx, cz)!.revealTable()?.slice() ?? null;
}

/**
 * F4's caves parts on the region's interior (SP7b spec §13.1, D23; Task 13; rulings P10): run after every part
 * that reads the view, since the view reads a column's final set once it is Decorated. D (`fillColumnD`, the worker's
 * GenContext of the site's seed and params: the two-phase settle and step 2b) on each interior column whose 3 × 3
 * holds one of T's springs (`springs`; a column without one holds no flow of a spring, since a spring's run stays in
 * its 3 × 3, SP7f spec §6.4) on the region's store; each table holding entries against `isolatedRevealTable`; the
 * predicate against T's springs (`springMatches`); then `f4RegionCounts` against the replay, the listed voxels' bytes
 * against `windowedDecorate` with D's own reader outside the window (`settleFarOf`; SP7f spec §8.2, approval III). With
 * the contacts on (SP8b1 spec §4.8) the replay and the origins given are the protos', and those compared run again with the
 * rock laid (`rockedReplay`): `whole`'s, but in a column that lists entries the rock its own window gives by the slow
 * reference. A stream that enters that window from beyond it is missing from D (C7's seams), so the rock it would make, and
 * the lava it would cut, are not D's fault here: approval III's reason, again. The regions and their caches stay T-deep
 * (D writes only the worker's attached store, after the dump).
 */
function measureF4(
  view: RegionView, site: Site, params: Params, options: GenOptions, interior: WaterBox, springs: SpringList, replay: SettleReveal,
  origins: ReadonlyMap<number, number>, whole: WholeFinal,
): F4RegionCounts {
  const matches = springMatches(view, seedFromInput(site.seed), params, interior);
  const springChunks = new Set<number>();
  for (let i = 0; i < springs.n; i++) {
    const [x, , z] = regionVoxelOf(view, springs.pos[i]!);
    springChunks.add(referenceRevealColumn(view, x >> 4, z >> 4));
  }
  const ctx = genContextWith(site.seed, params, undefined, options);
  const tables = new Map<number, Uint32Array>();
  const isolated = new Map<number, Uint32Array | null>();
  let decorated = 0;
  for (let cz = interior.z0 >> 4; cz < interior.z1 >> 4; cz++) {
    for (let cx = interior.x0 >> 4; cx < interior.x1 >> 4; cx++) {
      let near = false;
      for (let dz = -1; dz <= 1 && !near; dz++) for (let dx = -1; dx <= 1 && !near; dx++) near = springChunks.has(referenceRevealColumn(view, cx + dx, cz + dz));
      if (!near) continue;
      if (!fillColumnD(view.store, ctx, cx, cz, NEVER)) throw new Error(`measureF4: D of (${cx}, ${cz}) stopped`);
      decorated++;
      const t = view.store.final(cx, cz)!.revealTable();
      if (t === null) continue;
      const c = referenceRevealColumn(view, cx, cz);
      tables.set(c, t.slice());
      if ((t[0]! & 0x1ffff) !== 0) isolated.set(c, isolatedRevealTable(view, ctx, cx, cz));
    }
  }
  const far = settleFarOf(ctx);
  /** Each listing column by its own window, `(block << 8) | fluid`, settled once. */
  const windows = new Map<number, (x: number, y: number, z: number) => number>();
  const windowOf = (cx: number, cz: number): (x: number, y: number, z: number) => number => {
    const c = referenceRevealColumn(view, cx, cz);
    let at = windows.get(c);
    if (at === undefined) windows.set(c, at = windowedDecorate(view, cx, cz, HARNESS_SETTLE_RADIUS, far, options, ctx));
    return at;
  };
  let replayed: { readonly reveal: ReferenceReveal; readonly origins: ReadonlyMap<number, number> } = { reveal: replay, origins };
  if (options.contacts) {
    const rocks = new Map(whole.rocks);
    for (const c of isolated.keys()) {
      const cx = view.cx0 + (c % view.w);
      const cz = view.cz0 + Math.floor(c / view.w);
      const at = windowOf(cx, cz);
      const proto = view.store.proto(cx, cz)!;
      for (let i = 0; i < 98304; i++) {
        const [x, y, z] = [16 * cx + (i & 15), (i >> 8) - 64, 16 * cz + ((i >> 4) & 15)];
        const block = at(x, y, z) >> 8;
        const k = referenceSettleKey(view, x, y, z);
        // Ice is no rock: the settle runs before it.
        if (block !== ICE && block !== proto.block(x & 15, y, z & 15)) rocks.set(k, block);
        else rocks.delete(k);
      }
    }
    if (rocks.size > 0) {
      const again = rockedReplay(view, springs, rocks);
      replayed = again;
      replay.rssPeakMB = Math.max(replay.rssPeakMB, again.reveal.rssPeakMB);
    }
  }
  return f4RegionCounts(view, {
    interior, tables, isolated, replay: replayed.reveal, origins: replayed.origins, matches, decorated,
    reference: (cx, cz) => {
      const value = windowOf(cx, cz);
      return (x, y, z) => value(x, y, z) & 0xFF;
    },
    final: (x, y, z) => view.store.final(x >> 4, z >> 4)!.fluid(x & 15, y, z & 15),
  });
}

/**
 * The permanence counts on the region's interior (SP7c spec §2.3 "Checked by permanenceMismatch", §12.1; Task 23), run
 * after F4 (with the contacts off it reads only the protos, which D leaves in place, and the settled bytes). The reference
 * (`permanenceReference`, over the region's protos, `springs` and the samples of the site's generator context) names
 * the reference-finite proto sources, and `permanentFlowCodes` the flows the others feed (SP7f spec §7.2). The runtime
 * side is the sim's classifier (`createPermanence`) over the store's protos (`hasProto` the store's presence test,
 * rulings R16), the region's generated values as `settledView` over `bytes` (the global settle reference's,
 * `settledBytes`' `fl`; null outside the region) and `createSimSampler` of the same context, asked for every interior
 * voxel holding settled water, then for every one holding lava (`permanenceRegionCounts`; SP7e spec §15). The lava is
 * counted on every tier and group (0.3-0.5 s a region on the laptop), though only some runs gate it (`permanenceLavaGated`).
 *
 * With the contacts on (SP8b1 spec §6) the flows are the ones after them, on both sides: the bytes and the rock of the
 * interior are D's (`generatedInto`, once its columns are decorated), those round it `whole`'s, as D has no window there;
 * they are written over `bytes.fl`, whose interior `measureSeams` writes again and whose rim nothing reads after this. The
 * sources' classes stay the raw protos'.
 */
function measurePermanence(
  view: RegionView, site: Site, params: Params, options: GenOptions, interior: WaterBox, springs: SpringList, settled: SettledBytes,
  whole: WholeFinal,
): PermanenceRegionCounts {
  const ctx = genContextWith(site.seed, params, undefined, options);
  const ref = permanenceReference(view, interior, springs, ctx);
  const store = view.store;
  const bytes = settled.fl;
  let laid = view;
  if (options.contacts) {
    for (const [k, b] of settled.orig) bytes[k] = b;
    for (const [k, b] of whole.bytes) bytes[k] = b;
    const rocks = new Map<number, number>();
    for (const [k, state] of whole.rocks) {
      const [x, , z] = regionVoxelOf(view, k);
      if (x < interior.x0 || x >= interior.x1 || z < interior.z0 || z >= interior.z1) rocks.set(k, state);
    }
    for (let cz = interior.z0 >> 4; cz < interior.z1 >> 4; cz++) {
      for (let cx = interior.x0 >> 4; cx < interior.x1 >> 4; cx++) {
        if (store.final(cx, cz) === null && !fillColumnD(store, ctx, cx, cz, NEVER)) throw new Error(`measurePermanence: D of (${cx}, ${cz}) stopped`);
      }
    }
    generatedInto(view, interior, bytes, rocks);
    laid = rockedView(view, rocks);
  }
  const generated = new Map<number, ColumnView>();
  const perm = createPermanence({
    proto: (cx, cz) => store.proto(cx, cz),
    hasProto: (cx, cz) => store.hasProto(cx, cz),
    // `generated` is the settled reference inside the region and null outside it: no column answers a proto's fluid.
    decorated: () => true,
    generated: (cx, cz) => {
      if (cx < view.cx0 || cx >= view.cx0 + view.w || cz < view.cz0 || cz >= view.cz0 + view.h || !store.hasProto(cx, cz)) return null;
      const key = (cz - view.cz0) * view.w + (cx - view.cx0);
      let v = generated.get(key);
      if (v === undefined) {
        v = settledView(laid, cx, cz, bytes);
        generated.set(key, v);
      }
      return v;
    },
    sample: createSimSampler(ctx),
  });
  return permanenceRegionCounts(
    view, interior, ref, bytes, (x, y, z) => perm.classOf(x, y, z), permanentFlowCodes(laid, ref, bytes), perm.stats,
    permanentFlowCodes(laid, ref, bytes, FLUID_LAVA),
  );
}

/**
 * The seam measure on the region's interior (SP7f spec §8.2; Task 3), the region's last pass: D on every interior column
 * `measureF4` left without its final set, then each interior voxel's final fluid byte against the whole region's
 * (`whole`, `wholeFinal`'s over the protos), over the view with its rock laid. The final bytes are written over the interior
 * of `bytes` (`settledBytes`' `fl`, which nothing reads after this), not into a second array of the region's size. At ice
 * the proto's byte is written: the whole settle knows no ice, and D freezes only water that stands as T left it.
 */
function measureSeams(
  view: RegionView, site: Site, params: Params, options: GenOptions, interior: WaterBox, bytes: Uint8Array, whole: WholeFinal,
): SeamCounts {
  const ctx = genContextWith(site.seed, params, undefined, options);
  for (let cz = interior.z0 >> 4; cz < interior.z1 >> 4; cz++) {
    for (let cx = interior.x0 >> 4; cx < interior.x1 >> 4; cx++) {
      if (view.store.final(cx, cz) === null && !fillColumnD(view.store, ctx, cx, cz, NEVER)) throw new Error(`measureSeams: D of (${cx}, ${cz}) stopped`);
      const col = view.store.final(cx, cz)!;
      for (let sy = 0; sy < 24; sy++) {
        const f = col.sectionFluid(sy);
        for (let row = 0; row < 256; row++) {
          const at = referenceSettleKey(view, 16 * cx, 16 * sy - 64 + (row >> 4), 16 * cz + (row & 15));
          if (typeof f === 'number') bytes.fill(f, at, at + 16);
          else bytes.set(f.subarray(16 * row, 16 * row + 16), at);
        }
        const b = col.sectionBlocks(sy);
        if (typeof b === 'number' ? b !== ICE : !b.includes(ICE)) continue;
        const p = view.store.proto(cx, cz)!.sectionFluid(sy);
        for (let i = 0; i < 4096; i++) {
          if ((typeof b === 'number' ? b : b[i]!) !== ICE) continue;
          bytes[referenceSettleKey(view, 16 * cx + (i & 15), 16 * sy - 64 + (i >> 8), 16 * cz + ((i >> 4) & 15))] = typeof p === 'number' ? p : p[i]!;
        }
      }
    }
  }
  return seamCount(rockedView(view, whole.rocks), interior, (x, y, z) => bytes[referenceSettleKey(view, x, y, z)]!, whole);
}

/** The generator options of a run: the ambient ones when none are given, a missing field off. */
const optionsOf = (o: Partial<GenOptions> | undefined): GenOptions => (o === undefined ? ambientGenOptions() : { ...GEN_OPTIONS_OFF, ...o });

/**
 * The seam measure alone on the region's interior (no other part of `measureCaveRegion`); null for a region without one.
 * `options` as `MeasureCaveRegionOptions`'.
 */
export function measureRegionSeams(view: RegionView, site: Site, params: Params, options?: Partial<GenOptions>): SeamCounts | null {
  const interior = interiorOf(view);
  if (interior === null) return null;
  const o = optionsOf(options);
  return measureSeams(view, site, params, o, interior, new Uint8Array(256 * view.w * view.h * 384), wholeFinal(view, o));
}

/** F4 alone on the region's interior, as `measureRegionSeams` is the seam measure alone. */
export function measureRegionF4(view: RegionView, site: Site, params: Params, options?: Partial<GenOptions>): F4RegionCounts | null {
  const interior = interiorOf(view);
  if (interior === null) return null;
  const o = optionsOf(options);
  const springs = regionSpringList(view, params);
  springsOfRegion(view, seedFromInput(site.seed), params, springs);
  const withOrigins: SettleOrigins = { springs, origins: new Map(), contacts: new Set() };
  const reveal: SettleReveal = {
    springs: revealSpringList(view, springs), hops: new Map(), columns: new Map(), reach: new Map(), dropped: new Set(), replayMs: 0, rssPeakMB: 0,
  };
  settleRegion(view, SETTLE_TILE_CHUNKS, withOrigins, reveal);
  return measureF4(view, site, params, o, interior, springs, reveal, withOrigins.origins, wholeFinal(view, o));
}

/** The permanence counts alone on the region's interior, as `measureRegionSeams` is the seam measure alone. */
export function measureRegionPermanence(view: RegionView, site: Site, params: Params, options?: Partial<GenOptions>): PermanenceRegionCounts | null {
  const interior = interiorOf(view);
  if (interior === null) return null;
  const o = optionsOf(options);
  const springs = regionSpringList(view, params);
  springsOfRegion(view, seedFromInput(site.seed), params, springs);
  const whole = wholeSettle(view);
  return measurePermanence(view, site, params, o, interior, springs, settledBytes(view, whole.bytes), wholeFinal(view, o, whole));
}

/** `measureCaveRegion`'s options. */
export interface MeasureCaveRegionOptions {
  /**
   * Whether to run the permanence pass (default true, so the metric gates every region): false gives `permanence` null
   * and `ms.permanence` 0 (SP7c Task 29b, rulings R21: the unit test runs the pass on one region only).
   */
  readonly permanence?: boolean;
  /** The generator options that F4's and the seam measure's D runs with (SP8b1 spec §4.11; default the ambient ones). */
  readonly options?: Partial<GenOptions>;
}

/**
 * One region's measurements (see the header) over `view`, which must carry the debug readings (`debugTags`, or a
 * DensityContext of the region's seed and params). `params` are the site's profile's, `stride` C7.switchWall's.
 */
export function measureCaveRegion(
  view: RegionView, site: Site, params: Params, stride: number, o: MeasureCaveRegionOptions = {},
): CaveRegionResult {
  const t0 = performance.now();
  const options = optionsOf(o.options);
  const interior = interiorOf(view);
  const springs = regionSpringList(view, params);
  springsOfRegion(view, seedFromInput(site.seed), params, springs);
  const withOrigins: SettleOrigins = { springs, origins: new Map(), contacts: new Set() };
  const reveal: SettleReveal = { springs: revealSpringList(view, springs), hops: new Map(), columns: new Map(), reach: new Map(), dropped: new Set(), replayMs: 0, rssPeakMB: 0 };
  const settled = settleRegion(view, SETTLE_TILE_CHUNKS, withOrigins, reveal);
  const bytes = settledBytes(view, settled);
  const t1 = performance.now();
  const whole = interior === null ? null : wholeSettle(view);
  const tWhole = performance.now();
  const measured = interior === null
    ? measureGrid(view, site, params, stride, undefined)
    : withWholeSettle(bytes, whole!, () => measureGrid(view, site, params, stride, {
      settled: (x, y, z) => bytes.fl[referenceSettleKey(view, x, y, z)]!, box: interior, rules: protoRuleReader(view), contacts: whole!.contacts,
    }));
  const carver = site.group === 'biomes'
    ? null
    : regionCounts(view, referenceCarve(view, site.seed, params), site.profile === 'floating_islands' ? CAP_AIR_Y : null, barrierProbe(site.seed, params));
  const t2 = performance.now();
  let counts: WaterRegionCounts | null = null;
  let a2: A2RegionCounts | null = null;
  let waterEx: CaveRegionResult['waterExamples'] = null;
  let a5: A5RegionCounts | null = null;
  let a5Ex: A5Examples | null = null;
  let ponds: PondCounts | null = null;
  if (interior !== null) {
    // The A counts and the poses read one load of the region (its grid, the settled bytes above, A1's labelling).
    const region = loadWaterRegion(view, settled, interior, bytes);
    counts = waterRegionCounts(view, settled, interior, params.aquifer.lavaLevel, marginProbes(site.seed, params), region);
    a2 = a2RegionCounts(view, settled, interior, withOrigins.origins, withOrigins.contacts, region);
    ponds = pondCounts(region, noLevelMaskOf(region.g, site.seed, params));
    // A5 (Task 24): the falls in the default group's regions, the truncated springs there and in the presets group's
    // amplified region ("the mountain regions", Spec correction 11), the lava falls in the biome region (and any region
    // with enough abyss air), the island falls where the profile has islands.
    const biomeRegion = site.group === 'biomes' && site.profile === 'default';
    const facts = springFacts(view, region, springs);
    a5 = a5RegionCounts(view, region, springs, facts, {
      steep: steepMaskOf(region.g, site.seed, params), waterfallRegion: site.group === 'default',
      truncatedRegion: site.group === 'default' || site.profile === 'amplified', biomeRegion, islandRegion: params.islands.enabled,
    });
    if (site.seed === '42') {
      const spawn = findSpawn(createGenContext(seedFromInput(site.seed), params));
      waterEx = waterExamples(view, settled, interior, spawn, (g) => riverMaskOf(g, site.seed, params), (g) => lowMaskOf(g, site.seed, params), region);
      a5Ex = a5Examples(region, facts, spawn, biomeRegion);
    }
  }
  const t3 = performance.now();
  // What D is compared with from here on: the whole region with the contacts turned to rock, when they are on.
  const final = interior === null ? null : wholeFinal(view, options, whole);
  const tFinal = performance.now();
  // F4 after every part that reads the view (rulings P10): D turns its columns to their final sets.
  const f4 = interior === null ? null : measureF4(view, site, params, options, interior, springs, reveal, withOrigins.origins, final!);
  const t4 = performance.now();
  // The permanence counts (SP7c, Task 23); skipped when not asked (Task 29b).
  const permanence = interior === null || o.permanence === false
    ? null
    : measurePermanence(view, site, params, options, interior, springs, bytes, final!);
  const t5 = performance.now();
  // The seam measure (SP7f, Task 3), last: it writes D's output over the settled bytes.
  const seams = interior === null ? null : measureSeams(view, site, params, options, interior, bytes.fl, final!);
  const t6 = performance.now();
  return {
    ...measured, carver, water: counts, a2, waterExamples: waterEx, a5, a5Examples: a5Ex, f4, permanence, seams, ponds, rssPeakMB: reveal.rssPeakMB,
    ms: {
      ...measured.ms, settle: Math.round(t1 - t0), water: Math.round(t3 - t2), replay: Math.round(reveal.replayMs), f4: Math.round(t4 - tFinal),
      permanence: permanence === null ? 0 : Math.round(t5 - t4), seams: Math.round(tWhole - t1 + tFinal - t3 + t6 - t5),
    },
  };
}

interface Reply {
  msg: CaveRegionReply;
  transfer: Transferable[];
}

export function createTaskHandler(): { handle(raw: unknown): Reply } {
  return {
    handle(raw) {
      try {
        const m = raw as { type?: unknown };
        if (m.type !== 'region') throw new Error(`cave region worker: unknown message '${String(m.type)}'`);
        const { handles, site, params, stride, permanence } = raw as CaveRegionMsg;
        const view = regionView(attachStore(handles), site.cx0, site.cz0, site.size, site.size, {
          debug: createDensityContext(genContextWith(site.seed, params)),
        });
        const result = measureCaveRegion(view, site, params, stride, permanence === undefined ? {} : { permanence });
        return { msg: { type: 'measured', label: site.label, result }, transfer: countsTransfer(result) };
      } catch (e) {
        return { msg: { type: 'error', message: e instanceof Error ? `${e.name}: ${e.message}\n${e.stack ?? ''}` : String(e) }, transfer: [] };
      }
    },
  };
}
