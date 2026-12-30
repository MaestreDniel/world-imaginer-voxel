/**
 * The layer table (SP8a spec §4.1): what each tile is, and its layers in the texture array. A tile's layers are
 * `first + variants × turn + variant`; in 'grad' mode only turn 0 is stored. The mesher writes a tile's first layer, and
 * the shader picks the variant and the turn.
 */
import { TILE_ID, TILE_NAMES } from '../core/tiles';
import type { TileName } from '../core/tiles';
import { FLAT_COLORS, LAVA_COLOR } from './flatColors';
import type { FlatColor } from './flatColors';
import { TURN_MODE } from './look';

const NAMES = TILE_NAMES;
const IDS = TILE_ID;
const FLAT = FLAT_COLORS;
const LAVA = LAVA_COLOR;
const MODE = TURN_MODE;

/**
 * The log end's colour (SP5a spec §1.3, D12): Minecraft's oak log top, lighter than `oak_log`'s bark on every channel
 * and ≥ 24 (summed |ΔRGB|) from every type, the sky, water, lava and unknown, so a log's axis shows.
 */
export const LOG_END_COLOR: FlatColor = [176, 145, 95];

/** The painters' families, a file each. */
export type Family = 'none' | 'hill' | 'cave' | 'built' | 'ground' | 'look' | 'plants' | 'ore';

export interface TileInfo {
  readonly family: Family;
  readonly variants: 1 | 2 | 3 | 4;
  /** The material has no direction. */
  readonly turns: boolean;
  /** Alpha is the hole; else alpha is the tint mask. */
  readonly cutout: boolean;
  readonly tint: 'none' | 'grass' | 'foliage';
  /** The axes on which copies meet (SP8a spec §2.4, rule 4). */
  readonly edges: 'all' | 'x' | 'y' | 'none';
  readonly maxColours: 12 | 16;
  /** The mean colour of every variant (SP8a spec §2.4, rule 1). */
  readonly target: FlatColor;
}

/** A tile's row: `target` is a colour, or the block whose flat colour it is (default: the block of the tile's own name). */
type Row = Partial<Omit<TileInfo, 'target'>> & Pick<TileInfo, 'family' | 'variants'> & { readonly target?: string | FlatColor };

const ROWS: Readonly<Record<TileName, Row>> = {
  missing: { family: 'none', variants: 1, target: [255, 0, 255] },

  grass_top: { family: 'hill', variants: 3, turns: true, tint: 'grass', target: 'grass_block' },
  dirt: { family: 'hill', variants: 3, turns: true },
  stone: { family: 'hill', variants: 3, turns: true },
  gravel: { family: 'hill', variants: 3, turns: true },
  snow_block: { family: 'hill', variants: 3, turns: true },
  sand: { family: 'hill', variants: 3 },
  sandstone: { family: 'hill', variants: 3 },
  sandstone_top: { family: 'hill', variants: 3, target: 'sandstone' },
  grass_side: { family: 'hill', variants: 3, tint: 'grass', edges: 'x', maxColours: 16, target: [106, 109, 54] },

  moss_block: { family: 'cave', variants: 3, turns: true },
  abyss_stone: { family: 'cave', variants: 3, turns: true },
  abyss_stone_veined: { family: 'cave', variants: 3, turns: true },
  cracked_abyss_stone: { family: 'cave', variants: 3, turns: true },
  abyss_shale_top: { family: 'cave', variants: 3, turns: true, target: 'abyss_shale' },
  abyss_ash: { family: 'cave', variants: 3, turns: true },
  deepslate: { family: 'cave', variants: 3 },
  abyss_shale: { family: 'cave', variants: 3 },

  cobblestone: { family: 'built', variants: 3, turns: true },
  oak_planks: { family: 'built', variants: 3 },
  oak_log: { family: 'built', variants: 3 },
  oak_log_turned: { family: 'built', variants: 3, target: 'oak_log' },
  bricks: { family: 'built', variants: 3 },
  // Its copies meet, but the frame's dark side lies against the next one's lit side: that step is the drawing.
  glass: { family: 'built', variants: 3, cutout: true, edges: 'none' },
  ladder: { family: 'built', variants: 1, cutout: true, edges: 'y' },
  oak_log_end: { family: 'built', variants: 3, target: LOG_END_COLOR },
  // Not the block's flat colour: the approved sketch's torch is half dark wood and half bright flame. Its mean in sRGB
  // lies under that in linear light, so the targets lie between the two, and the tiles are not settled on them.
  torch: { family: 'built', variants: 1, cutout: true, edges: 'none', maxColours: 16, target: [178, 133, 70] },
  wall_torch: { family: 'built', variants: 1, cutout: true, edges: 'none', maxColours: 16, target: [178, 133, 70] },
  torch_top: { family: 'built', variants: 1, cutout: true, edges: 'none', target: [204, 164, 92] },

  coarse_dirt: { family: 'ground', variants: 3, turns: true },
  // Not the block's flat colour, which looked olive once painted: the approved sketch's mean, a reddish brown.
  podzol_top: { family: 'ground', variants: 3, turns: true, target: [97, 64, 31] },
  mud: { family: 'ground', variants: 3, turns: true },
  clay: { family: 'ground', variants: 3, turns: true },
  calcite: { family: 'ground', variants: 3, turns: true },
  bedrock: { family: 'ground', variants: 3, turns: true },
  red_sand: { family: 'ground', variants: 3 },
  red_sandstone: { family: 'ground', variants: 3 },
  red_sandstone_top: { family: 'ground', variants: 3, target: 'red_sandstone' },
  ice: { family: 'ground', variants: 3 },
  packed_ice: { family: 'ground', variants: 3 },
  // The terracottas have level finger lines, a direction.
  terracotta: { family: 'ground', variants: 3 },
  white_terracotta: { family: 'ground', variants: 3 },
  orange_terracotta: { family: 'ground', variants: 3 },
  yellow_terracotta: { family: 'ground', variants: 3 },
  brown_terracotta: { family: 'ground', variants: 3 },
  red_terracotta: { family: 'ground', variants: 3 },
  light_gray_terracotta: { family: 'ground', variants: 3 },
  podzol_side: { family: 'ground', variants: 3, edges: 'x', maxColours: 16, target: [116, 82, 53] },
  // Never turned: its vertex flags hold the corner drop.
  lava: { family: 'ground', variants: 3, target: LAVA },

  white_wool: { family: 'look', variants: 3, turns: true },
  orange_wool: { family: 'look', variants: 3, turns: true },
  magenta_wool: { family: 'look', variants: 3, turns: true },
  light_blue_wool: { family: 'look', variants: 3, turns: true },
  yellow_wool: { family: 'look', variants: 3, turns: true },
  lime_wool: { family: 'look', variants: 3, turns: true },
  pink_wool: { family: 'look', variants: 3, turns: true },
  gray_wool: { family: 'look', variants: 3, turns: true },
  light_gray_wool: { family: 'look', variants: 3, turns: true },
  cyan_wool: { family: 'look', variants: 3, turns: true },
  purple_wool: { family: 'look', variants: 3, turns: true },
  blue_wool: { family: 'look', variants: 3, turns: true },
  brown_wool: { family: 'look', variants: 3, turns: true },
  green_wool: { family: 'look', variants: 3, turns: true },
  red_wool: { family: 'look', variants: 3, turns: true },
  black_wool: { family: 'look', variants: 3, turns: true },
  dripstone_top: { family: 'look', variants: 3, turns: true, target: 'dripstone_block' },
  obsidian: { family: 'look', variants: 3, turns: true },
  dripstone_block: { family: 'look', variants: 3 },

  oak_leaves: { family: 'plants', variants: 3, cutout: true, tint: 'foliage' },
  short_grass: { family: 'plants', variants: 3, cutout: true, tint: 'grass', edges: 'none' },
  fern: { family: 'plants', variants: 3, cutout: true, tint: 'grass', edges: 'none' },
  dandelion: { family: 'plants', variants: 3, cutout: true, edges: 'none', maxColours: 16 },
  poppy: { family: 'plants', variants: 3, cutout: true, edges: 'none', maxColours: 16 },

  // In stone, not the blocks' flat colours, which name the mineral: the approved sketches' means, mostly rock.
  coal_ore: { family: 'ore', variants: 3, turns: true, maxColours: 16, target: [102, 102, 104] },
  iron_ore: { family: 'ore', variants: 3, turns: true, maxColours: 16, target: [130, 125, 122] },
  copper_ore: { family: 'ore', variants: 3, turns: true, maxColours: 16, target: [134, 119, 111] },
  gold_ore: { family: 'ore', variants: 3, turns: true, maxColours: 16, target: [145, 134, 112] },
  lapis_ore: { family: 'ore', variants: 3, turns: true, maxColours: 16, target: [114, 116, 129] },
  diamond_ore: { family: 'ore', variants: 3, turns: true, maxColours: 16, target: [127, 135, 138] },
  ruby_ore: { family: 'ore', variants: 3, turns: true, maxColours: 16, target: [136, 110, 115] },
  // Deepslate has a direction, so a fourth variant stands in for the turns.
  deepslate_coal_ore: { family: 'ore', variants: 4, maxColours: 16, target: [62, 62, 68] },
  deepslate_iron_ore: { family: 'ore', variants: 4, maxColours: 16, target: [97, 91, 92] },
  deepslate_copper_ore: { family: 'ore', variants: 4, maxColours: 16, target: [99, 82, 78] },
  deepslate_gold_ore: { family: 'ore', variants: 4, maxColours: 16, target: [109, 98, 77] },
  deepslate_lapis_ore: { family: 'ore', variants: 4, maxColours: 16, target: [73, 77, 101] },
  deepslate_diamond_ore: { family: 'ore', variants: 4, maxColours: 16, target: [89, 97, 106] },
  deepslate_ruby_ore: { family: 'ore', variants: 4, maxColours: 16, target: [101, 69, 81] },
};

function infoOf(tile: TileName): TileInfo {
  const { target = tile, ...row } = ROWS[tile];
  const colour = typeof target === 'string' ? FLAT.get(target) : target;
  if (colour === undefined) throw new Error(`textures/layers: tile ${tile}: no flat colour of a block named ${String(target)}`);
  return Object.freeze({ turns: false, cutout: false, tint: 'none', edges: 'all', maxColours: 12, ...row, target: colour });
}

export const TILE_INFO: Readonly<Record<TileName, TileInfo>> = Object.freeze(
  Object.fromEntries(NAMES.map((t) => [t, infoOf(t)])) as Record<TileName, TileInfo>,
);

/** The tiles that 'layers' mode stores ready-turned: the hill's without a direction. */
export const HILL_TURNED: readonly TileName[] = Object.freeze(['grass_top', 'dirt', 'stone', 'gravel', 'snow_block'] as const);

/** Whether the game turns the tile, a quarter turn by block. */
export function mayTurn(t: TileName): boolean {
  return TILE_INFO[t].turns && (MODE === 'grad' || HILL_TURNED.includes(t));
}

/** The turns stored as layers: 4 only in 'layers' mode, for `HILL_TURNED`. */
export function storedTurns(t: TileName): 1 | 4 {
  return MODE === 'layers' && HILL_TURNED.includes(t) ? 4 : 1;
}

/** Each tile's first layer, by tile id. */
export const FIRST_LAYER: Uint16Array = new Uint16Array(NAMES.length);
let layers = 0;
for (const t of NAMES) {
  FIRST_LAYER[IDS[t]] = layers;
  layers += TILE_INFO[t].variants * storedTurns(t);
}

export const LAYER_COUNT: number = layers;

/** Each layer's tile id. */
export const LAYER_TILE: Uint16Array = new Uint16Array(LAYER_COUNT);
for (const t of NAMES) {
  const first = FIRST_LAYER[IDS[t]]!;
  LAYER_TILE.fill(IDS[t], first, first + TILE_INFO[t].variants * storedTurns(t));
}
