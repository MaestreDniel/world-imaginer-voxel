/**
 * The flat block colours (SP4a spec §6.3, D14): one sRGB colour per block type name, read by the Voxels palette
 * (`ui/crossSection/voxels.ts`) and the 3D flat-colour array (`render/textureArray.ts`). These are the SP3c terrain
 * palette (SP3c spec §2.1, §6), pairwise ≥ 24 apart in summed |ΔRGB| (SP3c spec §8), with packed_ice an ice blue
 * [100, 146, 226] (was [142, 180, 250]: 155 from the sky colour instead of 55). Air has no entry. SP5a appends its
 * 25 types (SP5a spec §1.3), each ≥ 24 from every other type, the sky, water, lava and unknown. The nine that are not
 * wool keep their values, which began as Minecraft's average colours; where one clashed with an older colour, the new
 * one moved (cobblestone from stone, bricks from terracotta, ladder from dirt, oak_log from coarse_dirt). The 16 wools
 * are SP8a's own colours (SP8a spec §2.2), natural dyes on fleece. SP6b appends its 7 cave-biome types (SP6b spec §4),
 * each ≥ 24 from every other type, the sky, water, lava and unknown; the abyss's rock stays darker than deepslate. SP7e
 * appends obsidian (SP7e spec §11), 30 from abyss_stone, its nearest. SP8a appends its five blocks with holes (SP8a
 * spec §4.6), each ≥ 24 from every other type, the sky, water, lava and unknown, and replaces the flat colours with
 * painted textures; this table stays as the average colour (SP11's LOD), and as each painted tile's target. SP8b1
 * appends its 14 ores (SP8b1 spec §4.3), a vivid colour near the mineral each and a deeper one in deepslate, ≥ 26 from
 * every other type, the sky, water, lava and unknown.
 */

/** An sRGB colour, 0-255 per channel. */
export type FlatColor = readonly [number, number, number];

const ENTRIES: readonly (readonly [string, FlatColor])[] = [
  ['stone', [125, 125, 125]],
  ['bedrock', [28, 28, 30]],
  // The SP3c terrain palette (SP3c spec §2.1, §6), in state order.
  ['grass_block', [95, 159, 53]],
  ['dirt', [122, 88, 58]],
  ['coarse_dirt', [100, 72, 50]],
  ['podzol', [91, 63, 24]],
  ['mud', [60, 57, 61]],
  ['sand', [219, 207, 160]],
  ['red_sand', [214, 120, 46]],
  ['sandstone', [190, 174, 120]],
  ['red_sandstone', [160, 80, 28]],
  ['gravel', [152, 143, 140]],
  ['clay', [160, 166, 180]],
  ['calcite', [222, 223, 218]],
  ['snow_block', [250, 253, 255]],
  ['packed_ice', [100, 146, 226]],
  ['deepslate', [78, 78, 84]],
  ['terracotta', [152, 94, 67]],
  ['white_terracotta', [214, 180, 168]],
  ['orange_terracotta', [184, 104, 40]],
  ['yellow_terracotta', [186, 133, 35]],
  ['brown_terracotta', [77, 51, 36]],
  ['red_terracotta', [143, 61, 47]],
  ['light_gray_terracotta', [135, 107, 98]],
  // SP5a's building and terrain types (SP5a spec §1.1, §1.3), in state order. A wall torch is a little deeper than a
  // torch, since every type keeps its own colour.
  ['oak_planks', [162, 130, 78]],
  ['oak_log', [109, 85, 42]],
  ['cobblestone', [100, 100, 100]],
  ['bricks', [168, 80, 70]],
  ['glass', [175, 213, 219]],
  ['torch', [250, 214, 90]],
  ['wall_torch', [236, 186, 72]],
  ['ladder', [150, 116, 60]],
  ['ice', [145, 183, 253]],
  ['white_wool', [242, 234, 216]],
  ['orange_wool', [234, 128, 54]],
  ['magenta_wool', [168, 52, 118]],
  ['light_blue_wool', [122, 170, 198]],
  ['yellow_wool', [222, 190, 50]],
  ['lime_wool', [156, 180, 62]],
  ['pink_wool', [222, 142, 150]],
  ['gray_wool', [112, 110, 118]],
  ['light_gray_wool', [186, 182, 170]],
  ['cyan_wool', [48, 134, 126]],
  ['purple_wool', [106, 62, 130]],
  ['blue_wool', [46, 78, 134]],
  ['brown_wool', [98, 59, 39]],
  ['green_wool', [60, 104, 66]],
  ['red_wool', [180, 48, 44]],
  ['black_wool', [24, 17, 12]],
  // SP6b's cave-biome types (SP6b spec §4), in state order.
  ['moss_block', [78, 112, 52]],
  ['dripstone_block', [150, 120, 96]],
  ['abyss_stone', [36, 34, 44]],
  ['abyss_stone_veined', [58, 48, 74]],
  ['cracked_abyss_stone', [50, 44, 46]],
  ['abyss_shale', [70, 64, 48]],
  ['abyss_ash', [92, 88, 86]],
  // SP7e's obsidian (SP7e spec §11).
  ['obsidian', [32, 16, 52]],
  // SP8a's blocks with holes (SP8a spec §4.6), in state order: leaves and plants in the meadow's colours.
  ['oak_leaves', [74, 126, 42]],
  ['short_grass', [84, 144, 40]],
  ['fern', [66, 118, 28]],
  ['dandelion', [131, 146, 58]],
  ['poppy', [131, 82, 44]],
  // SP8b1's ores (SP8b1 spec §4.3), in state order.
  ['coal_ore', [44, 50, 64]],
  ['iron_ore', [206, 172, 150]],
  ['copper_ore', [214, 104, 60]],
  ['gold_ore', [250, 204, 50]],
  ['lapis_ore', [44, 70, 186]],
  ['diamond_ore', [110, 226, 236]],
  ['ruby_ore', [214, 24, 72]],
  ['deepslate_coal_ore', [4, 6, 20]],
  ['deepslate_iron_ore', [178, 120, 98]],
  ['deepslate_copper_ore', [186, 80, 24]],
  ['deepslate_gold_ore', [202, 150, 16]],
  ['deepslate_lapis_ore', [26, 42, 130]],
  ['deepslate_diamond_ore', [60, 170, 190]],
  ['deepslate_ruby_ore', [142, 8, 48]],
];

/** The flat colour of each block type, by type name (every registry type but air). */
export const FLAT_COLORS: ReadonlyMap<string, FlatColor> = new Map(ENTRIES);

/** Still lava's colour (SP5a spec §1.3): lava is air plus a fluid byte, not a type, so it has no `FLAT_COLORS` entry. */
export const LAVA_COLOR: FlatColor = [207, 92, 20];
