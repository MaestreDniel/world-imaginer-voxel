/**
 * The frozen tables of T's features (SP8b1 spec §4.1, §4.7, §4.9): the ore rows and their tries, the biomes that give
 * ruby its further tries, and the chance of a lava lake per chunk by biome. `ORE_AMOUNTS` and `LAVA_LAKES_AMOUNT` are
 * the defaults of the parameters; sizes, heights and lake chances have no parameter.
 */

/** The ores, in the order of their states (`STONE_ORES`, `DEEPSLATE_ORES`). */
export const ORE_NAMES = Object.freeze(['coal', 'iron', 'copper', 'gold', 'lapis', 'diamond', 'ruby'] as const);
export type OreName = (typeof ORE_NAMES)[number];

/** The rows, in the order their veins are laid; `iron_upper` is the mountains' iron. */
export const ORE_ROW_NAMES = Object.freeze(['coal', 'iron', 'iron_upper', 'copper', 'gold', 'lapis', 'diamond', 'ruby'] as const);
export type OreRowName = (typeof ORE_ROW_NAMES)[number];

export interface OreRow {
  readonly name: OreRowName;
  readonly ore: OreName;
  /** Mean voxels of a whole vein. */
  readonly size: number;
  /** The y band of the vein centres, a triangle with its peak in the middle; half its width is a multiple of 16. */
  readonly lo: number;
  readonly hi: number;
}

const row = (name: OreRowName, ore: OreName, size: number, lo: number, hi: number): OreRow => Object.freeze({ name, ore, size, lo, hi });

/** One row per `ORE_ROW_NAMES` entry, same order. */
export const ORE_ROWS: readonly OreRow[] = Object.freeze([
  row('coal', 'coal', 14, 0, 160),
  row('iron', 'iron', 8, -40, 56),
  row('iron_upper', 'iron', 8, 64, 288),
  row('copper', 'copper', 10, -8, 88),
  row('gold', 'gold', 7, -64, 0),
  row('lapis', 'lapis', 6, -32, 0),
  row('diamond', 'diamond', 5, -112, 0),
  row('ruby', 'ruby', 4, 4, 36),
]);

export interface OreAmounts {
  /** Multiplies every row's tries: 1 the table, 0 none. */
  readonly amount: number;
  /** Veins a chunk by row; `ruby_hot` are ruby's further tries, which place under `HOT_BIOMES` only. */
  readonly tries: Readonly<Record<OreRowName | 'ruby_hot', number>>;
}

export const ORE_AMOUNTS: OreAmounts = Object.freeze({
  amount: 1,
  tries: Object.freeze({ coal: 14, iron: 10, iron_upper: 34, copper: 9, gold: 7, lapis: 5, diamond: 12, ruby: 2, ruby_hot: 6 }),
});

/** The surface biomes under which ruby's hot tries place. */
export const HOT_BIOMES = Object.freeze(['desert', 'savanna', 'badlands', 'volcano'] as const);

/** A lava lake's value in a feature column's `marks` (lava, rim and bed); an ore's is its row index + 1, 1 to 8. */
export const MARK_LAVA_LAKE = 9;

/**
 * Chance of a lava lake per chunk, by the biome at the lake's centre; no other biome has one. It is the chance of the
 * draw, which does not know the terrain: 0.00507 (19.8 lakes a km², at 256 m² a chunk) ÷ the room, as 1 / N. The room is
 * the share of chunks inside the biome where T finds a place for a lake, read by `test/tools/lavaLakeRoom.ts` over 1,800
 * chunks of three seeds each: desert 31.8 %, savanna 29.9 %, badlands 15.8 %, windswept hills 14.4 %, stony peaks 5.7 %.
 */
export const LAVA_LAKE_CHANCE = Object.freeze({
  desert: 1 / 63, savanna: 1 / 59, badlands: 1 / 31, windswept_hills: 1 / 28, stony_peaks: 1 / 11,
});

/** Multiplies every chance of `LAVA_LAKE_CHANCE`. */
export const LAVA_LAKES_AMOUNT = 1;
