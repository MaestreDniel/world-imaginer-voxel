/** Which drawing of each tile is used, and the painter of a tile whose colours are one settled ramp (SP8a spec §2.4, §4.4). */
import type { TileName } from '../../../core/tiles';
import type { FlatColor } from '../../flatColors';
import { TILE_INFO } from '../../layers';
import { CLEAR, settle, toRgba, type Ramp } from './palette';
import { sheet, type Sheet } from './sheet';
import type { Painter } from './standIn';

const INFO = TILE_INFO;
const HOLE = CLEAR;
const SETTLE = settle;
const RGBA = toRgba;
const SHEET = sheet;

/**
 * Which drawing of each tile is used, 0 when not named. The marks at the edges are the same in every block, so in many
 * drawings they show as a grid on a wall; these were picked by eye among the evenest that keep the tile rules.
 * `painters/look.ts` has its own, since the 16 wools share one.
 */
const DRAWINGS: Readonly<Partial<Record<TileName, number>>> = {
  grass_top: 202, dirt: 158, stone: 8501, gravel: 6519, snow_block: 681, sand: 35, sandstone: 888, sandstone_top: 810,
  grass_side: 392,
  moss_block: 557, abyss_stone: 1471, abyss_stone_veined: 687, cracked_abyss_stone: 385, abyss_shale_top: 850,
  abyss_ash: 220, deepslate: 351, abyss_shale: 387,
  cobblestone: 86239, oak_log: 44, oak_log_end: 50, bricks: 57,
  coarse_dirt: 1402, podzol_top: 463, mud: 216, clay: 1555,
  podzol_side: 606, red_sand: 874, red_sandstone: 1236, red_sandstone_top: 1935,
  calcite: 1029, bedrock: 920, packed_ice: 1695, ice: 717, lava: 2962,
  terracotta: 1082, white_terracotta: 539, orange_terracotta: 1213, yellow_terracotta: 1464, brown_terracotta: 60,
  red_terracotta: 1446, light_gray_terracotta: 471,
  oak_leaves: 1561, short_grass: 144, fern: 31, dandelion: 14, poppy: 537,
};

/** A new sheet of the tile's drawing, clear at first on a cutout tile. */
export function sheetOf(tile: TileName, variant: number): Sheet {
  const s = SHEET(tile, variant, DRAWINGS[tile]);
  if (INFO[tile].cutout) s.px.fill(HOLE);
  return s;
}

/** Every variant of the tile, drawn on its own sheet. */
export function drawAll(tile: TileName, draw: (s: Sheet) => void): readonly Uint8Array[] {
  return Array.from({ length: INFO[tile].variants }, (_, v) => {
    const s = sheetOf(tile, v);
    draw(s);
    return s.px;
  });
}

export interface DrawnOptions {
  /** Alpha by palette index; when not given, 255 on a cutout tile and 128, untinted, on any other. */
  readonly alpha?: (i: number) => number;
  /** How far the drawings' mean stands off the target, inside what the tile rules allow. */
  readonly lean?: FlatColor;
  /** How many of the drawings, from the first, settle the ramp; all when not given. The others take it as it comes. */
  readonly settledBy?: number;
}

/** The painter that draws every variant and colours them all with one ramp, settled on the tile's target. */
export function drawn(ramp: Ramp, draw: (s: Sheet) => void, { alpha, lean = [0, 0, 0], settledBy }: DrawnOptions = {}): Painter {
  return (tile) => {
    const { target, cutout } = INFO[tile];
    const drawings = drawAll(tile, draw);
    const colours = SETTLE(ramp, drawings.slice(0, settledBy), [target[0] + lean[0], target[1] + lean[1], target[2] + lean[2]]);
    return drawings.map((px) => RGBA(px, colours, alpha ?? (cutout ? () => 255 : undefined)));
  };
}
