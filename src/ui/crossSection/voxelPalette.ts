/**
 * The Voxels palette (SP3a spec §5.2), a leaf of the cut line's Voxels mode (SP7d spec §4.2, D18): the colours of air,
 * every registry state, water darkening with depth and lava, and the sea-level line's y. `crossSection/voxels.ts`
 * (the page's slice, legend and plot) and the harness PNG slices (`test/harness/png.ts`) both import it, so the PNGs
 * and the page draw the same colours without the harness reaching the page's worker pool and protocol. It imports
 * only the core constants, the flat-colour table and the block registry.
 */
import { SEA_LEVEL } from '../../core/constants';
import { FLAT_COLORS, LAVA_COLOR } from '../../textures/flatColors';
import { FLUID_LAVA, FLUID_NONE, fluidType } from '../../world/blocks/fluid';
import { AIR, REGISTRY } from '../../world/blocks/index';

export type Rgb = readonly [number, number, number];

/** A block type's flat colour (SP4a spec §6.3, D14); every block type of the palette has one. */
function flat(name: string): Rgb {
  const c = FLAT_COLORS.get(name);
  if (c === undefined) throw new Error(`VOXEL_COLORS: no flat colour for ${name}`);
  return c;
}

/**
 * The Voxels palette. `sky` is air's colour, `seaLevel` the sea-level line, `water` a water surface, `lava` still lava
 * (`LAVA_COLOR`, SP5a spec §1.3); every other block type's colour sits under its type name (each state of a type takes
 * it), read from the flat-colour table (`textures/flatColors.ts`, SP4a spec §6.3, D14). `unknown` marks a state id
 * outside the registry (every registered type has a colour, pairwise ≥ 24 apart in summed |ΔRGB|, SP3c spec §8, SP5a
 * spec §1.3).
 */
export const VOXEL_COLORS = {
  sky: [168, 204, 255],
  seaLevel: [112, 150, 206],
  stone: flat('stone'),
  bedrock: flat('bedrock'),
  water: [40, 92, 222],
  lava: LAVA_COLOR,
  unknown: [255, 0, 255],
  // The SP3c terrain palette (SP3c spec §2.1, §6), in state order.
  grass_block: flat('grass_block'),
  dirt: flat('dirt'),
  coarse_dirt: flat('coarse_dirt'),
  podzol: flat('podzol'),
  mud: flat('mud'),
  sand: flat('sand'),
  red_sand: flat('red_sand'),
  sandstone: flat('sandstone'),
  red_sandstone: flat('red_sandstone'),
  gravel: flat('gravel'),
  clay: flat('clay'),
  calcite: flat('calcite'),
  snow_block: flat('snow_block'),
  packed_ice: flat('packed_ice'),
  deepslate: flat('deepslate'),
  terracotta: flat('terracotta'),
  white_terracotta: flat('white_terracotta'),
  orange_terracotta: flat('orange_terracotta'),
  yellow_terracotta: flat('yellow_terracotta'),
  brown_terracotta: flat('brown_terracotta'),
  red_terracotta: flat('red_terracotta'),
  light_gray_terracotta: flat('light_gray_terracotta'),
  // SP5a's building and terrain types (SP5a spec §1.1, §1.3), in state order.
  oak_planks: flat('oak_planks'),
  oak_log: flat('oak_log'),
  cobblestone: flat('cobblestone'),
  bricks: flat('bricks'),
  glass: flat('glass'),
  torch: flat('torch'),
  wall_torch: flat('wall_torch'),
  ladder: flat('ladder'),
  ice: flat('ice'),
  white_wool: flat('white_wool'),
  orange_wool: flat('orange_wool'),
  magenta_wool: flat('magenta_wool'),
  light_blue_wool: flat('light_blue_wool'),
  yellow_wool: flat('yellow_wool'),
  lime_wool: flat('lime_wool'),
  pink_wool: flat('pink_wool'),
  gray_wool: flat('gray_wool'),
  light_gray_wool: flat('light_gray_wool'),
  cyan_wool: flat('cyan_wool'),
  purple_wool: flat('purple_wool'),
  blue_wool: flat('blue_wool'),
  brown_wool: flat('brown_wool'),
  green_wool: flat('green_wool'),
  red_wool: flat('red_wool'),
  black_wool: flat('black_wool'),
  // SP6b's cave-biome types (SP6b spec §4), in state order.
  moss_block: flat('moss_block'),
  dripstone_block: flat('dripstone_block'),
  abyss_stone: flat('abyss_stone'),
  abyss_stone_veined: flat('abyss_stone_veined'),
  cracked_abyss_stone: flat('cracked_abyss_stone'),
  abyss_shale: flat('abyss_shale'),
  abyss_ash: flat('abyss_ash'),
  // SP7e's obsidian (SP7e spec §11).
  obsidian: flat('obsidian'),
  // SP8a's blocks with holes (SP8a spec §4.6), in state order.
  oak_leaves: flat('oak_leaves'),
  short_grass: flat('short_grass'),
  fern: flat('fern'),
  dandelion: flat('dandelion'),
  poppy: flat('poppy'),
  // SP8b1's ores (SP8b1 spec §4.3), in state order.
  coal_ore: flat('coal_ore'),
  iron_ore: flat('iron_ore'),
  copper_ore: flat('copper_ore'),
  gold_ore: flat('gold_ore'),
  lapis_ore: flat('lapis_ore'),
  diamond_ore: flat('diamond_ore'),
  ruby_ore: flat('ruby_ore'),
  deepslate_coal_ore: flat('deepslate_coal_ore'),
  deepslate_iron_ore: flat('deepslate_iron_ore'),
  deepslate_copper_ore: flat('deepslate_copper_ore'),
  deepslate_gold_ore: flat('deepslate_gold_ore'),
  deepslate_lapis_ore: flat('deepslate_lapis_ore'),
  deepslate_diamond_ore: flat('deepslate_diamond_ore'),
  deepslate_ruby_ore: flat('deepslate_ruby_ore'),
} as const satisfies Record<string, Rgb>;

const COLOR_OF_TYPE: Readonly<Record<string, Rgb | undefined>> = VOXEL_COLORS;
/**
 * Each registry state's colour, by state id: air's is the sky, any other state's its type's (unknown if none). Exported
 * for the legend (`voxels.ts`).
 */
export const STATE_RGB: readonly Rgb[] = Array.from({ length: REGISTRY.stateCount }, (_, s) =>
  s === AIR ? VOXEL_COLORS.sky : (COLOR_OF_TYPE[REGISTRY.typeName(REGISTRY.STATE_TYPE[s]!)] ?? VOXEL_COLORS.unknown));

/** The sea-level line's y. */
export const SEA_LEVEL_Y = SEA_LEVEL;
/** Water loses this share of its brightness per block of depth, down to `WATER_FLOOR`. */
const WATER_FADE = 1 / 48;
const WATER_FLOOR = 0.3;

/**
 * The colour of a voxel: its block state's; on air, lava's (`LAVA_COLOR`, SP5a spec §1.3) when the fluid byte holds
 * lava, or water's when it holds water, darkened with `depth` (blocks below the water surface, 0 at the surface).
 */
export function voxelRgb(state: number, fluid: number, depth: number): Rgb {
  if (state === AIR && fluidType(fluid) === FLUID_LAVA) return VOXEL_COLORS.lava;
  if (state === AIR && fluidType(fluid) !== FLUID_NONE) {
    const f = Math.max(WATER_FLOOR, 1 - Math.max(0, depth) * WATER_FADE);
    const [r, g, b] = VOXEL_COLORS.water;
    return [Math.round(r * f), Math.round(g * f), Math.round(b * f)];
  }
  return Number.isInteger(state) && state >= 0 && state < STATE_RGB.length ? STATE_RGB[state]! : VOXEL_COLORS.unknown;
}
