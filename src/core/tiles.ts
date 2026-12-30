/**
 * The tile names (SP8a spec §4.1): a tile's id is its place in the list, and 0 is "missing". `FACE_TEX` holds these ids
 * and the layer table (`textures/layers.ts`) gives each its texture-array layers. They live in `core` because `world`
 * and `textures` share no other layer. A new tile goes at the end; the lock (`test/textures.lock.json`) stores names, so
 * an id is never saved.
 */
export const TILE_NAMES = [
  'missing',
  // The hill.
  'grass_top', 'dirt', 'stone', 'gravel', 'snow_block', 'sand', 'sandstone', 'sandstone_top',
  'grass_side',
  // The caves.
  'moss_block', 'abyss_stone', 'abyss_stone_veined', 'cracked_abyss_stone', 'abyss_shale_top', 'abyss_ash', 'deepslate', 'abyss_shale',
  // What is built.
  'cobblestone', 'oak_planks', 'oak_log', 'oak_log_turned', 'bricks', 'glass', 'ladder',
  'oak_log_end',
  'torch', 'wall_torch',
  'torch_top',
  // Other ground, then lava.
  'coarse_dirt', 'podzol_top', 'mud', 'clay', 'calcite', 'bedrock', 'red_sand', 'red_sandstone', 'red_sandstone_top', 'ice', 'packed_ice',
  'terracotta', 'white_terracotta', 'orange_terracotta', 'yellow_terracotta', 'brown_terracotta', 'red_terracotta', 'light_gray_terracotta',
  'podzol_side',
  'lava',
  // The looks chosen from the options page: the wools, obsidian and dripstone.
  'white_wool', 'orange_wool', 'magenta_wool', 'light_blue_wool', 'yellow_wool', 'lime_wool', 'pink_wool', 'gray_wool',
  'light_gray_wool', 'cyan_wool', 'purple_wool', 'blue_wool', 'brown_wool', 'green_wool', 'red_wool', 'black_wool',
  'dripstone_top', 'obsidian', 'dripstone_block',
  // What has holes: leaves and plants.
  'oak_leaves', 'short_grass', 'fern', 'dandelion', 'poppy',
  // The ores, in stone and then in deepslate.
  'coal_ore', 'iron_ore', 'copper_ore', 'gold_ore', 'lapis_ore', 'diamond_ore', 'ruby_ore',
  'deepslate_coal_ore', 'deepslate_iron_ore', 'deepslate_copper_ore', 'deepslate_gold_ore',
  'deepslate_lapis_ore', 'deepslate_diamond_ore', 'deepslate_ruby_ore',
] as const;

export type TileName = (typeof TILE_NAMES)[number];

/** Each tile's id, its place in `TILE_NAMES`. */
export const TILE_ID: Readonly<Record<TileName, number>> = Object.freeze(
  Object.fromEntries(TILE_NAMES.map((name, id) => [name, id])) as Record<TileName, number>,
);
