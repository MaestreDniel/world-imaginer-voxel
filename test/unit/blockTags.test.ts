import { describe, expect, test } from 'vitest';
import { FULL_FACES, OAK_LEAVES, OBSIDIAN, OPACITY, PASS, REGISTRY, SHAPE, STONE, TYPE_NAMES } from '../../src/world/blocks/index';
import { MAX_STATES } from '../../src/world/blocks/registry';
import {
  CATEGORY, CATEGORY_BUILDING, CATEGORY_NONE, CATEGORY_ORDER, CATEGORY_ORE, CATEGORY_TERRAIN, CATEGORY_VALUES, CATEGORY_WOOL, CLIMBABLE,
  displayName, LEAVES, ORE_SUFFIX, PLACEABLE, REACTION_ROCK, SLIPPERY,
} from '../../src/world/blocks/tags';

/** The type names whose entry in a per-type table is `code`. */
const named = (table: Readonly<Uint8Array>, code = 1): string[] => TYPE_NAMES.filter((_, t) => table[t] === code);

const WOOLS = [
  'white_wool', 'orange_wool', 'magenta_wool', 'light_blue_wool', 'yellow_wool', 'lime_wool', 'pink_wool', 'gray_wool',
  'light_gray_wool', 'cyan_wool', 'purple_wool', 'blue_wool', 'brown_wool', 'green_wool', 'red_wool', 'black_wool',
];
/** The SP3c terrain palette (SP3c spec §2.1), in id order. */
const SP3C = [
  'grass_block', 'dirt', 'coarse_dirt', 'podzol', 'mud', 'sand', 'red_sand', 'sandstone', 'red_sandstone', 'gravel',
  'clay', 'calcite', 'snow_block', 'packed_ice', 'deepslate', 'terracotta', 'white_terracotta', 'orange_terracotta',
  'yellow_terracotta', 'brown_terracotta', 'red_terracotta', 'light_gray_terracotta',
];
/** SP6b's seven types (SP6b spec §4, D36), in id order. */
const SP6B = ['moss_block', 'dripstone_block', 'abyss_stone', 'abyss_stone_veined', 'cracked_abyss_stone', 'abyss_shale', 'abyss_ash'];
/** SP8a's five types (SP8a spec §4.6), in id order. */
const SP8A = ['oak_leaves', 'short_grass', 'fern', 'dandelion', 'poppy'];
/** SP8b1's 14 ores (SP8b1 spec §4.3), in id order. */
const SP8B1 = [
  'coal_ore', 'iron_ore', 'copper_ore', 'gold_ore', 'lapis_ore', 'diamond_ore', 'ruby_ore',
  'deepslate_coal_ore', 'deepslate_iron_ore', 'deepslate_copper_ore', 'deepslate_gold_ore', 'deepslate_lapis_ore',
  'deepslate_diamond_ore', 'deepslate_ruby_ore',
];

describe('block tags, per type (SP5a spec §1.1)', () => {
  test('every table holds one entry per type id', () => {
    for (const table of [PLACEABLE, CATEGORY, SLIPPERY, CLIMBABLE, REACTION_ROCK]) {
      expect(table).toBeInstanceOf(Uint8Array);
      expect(table.length).toBe(REGISTRY.typeCount);
    }
  });

  test('PLACEABLE is false only for air and wall_torch', () => {
    expect(named(PLACEABLE, 0)).toEqual(['air', 'wall_torch']);
    expect(named(PLACEABLE)).toHaveLength(75);
  });

  test('CATEGORY: building the 7 of spec §1.1, wool the 16, terrain stone, bedrock, ice, the 22 SP3c types, SP6b\'s 7, obsidian and SP8a\'s 5, ore SP8b1\'s 14, none air and wall_torch', () => {
    expect(CATEGORY_VALUES).toEqual(['none', 'building', 'wool', 'terrain', 'ore']);
    expect([CATEGORY_NONE, CATEGORY_BUILDING, CATEGORY_WOOL, CATEGORY_TERRAIN, CATEGORY_ORE]).toEqual([0, 1, 2, 3, 4]);
    expect(CATEGORY_ORDER).toEqual(['building', 'wool', 'terrain', 'ore']);
    expect(named(CATEGORY, CATEGORY_BUILDING)).toEqual(['oak_planks', 'oak_log', 'cobblestone', 'bricks', 'glass', 'torch', 'ladder']);
    expect(named(CATEGORY, CATEGORY_WOOL)).toEqual(WOOLS);
    expect(named(CATEGORY, CATEGORY_TERRAIN).sort()).toEqual(['stone', 'bedrock', 'ice', ...SP3C, ...SP6B, 'obsidian', ...SP8A].sort());
    expect(named(CATEGORY, CATEGORY_NONE)).toEqual(['air', 'wall_torch']);
    // A placeable type has a category, and a category other than none holds only placeable types.
    for (let t = 0; t < REGISTRY.typeCount; t++) expect(CATEGORY[t] !== CATEGORY_NONE, TYPE_NAMES[t]).toBe(PLACEABLE[t] === 1);
  });

  test('SP6b\'s seven types are placeable and land in the creative palette\'s terrain category, after the older terrain types (SP6b spec D36)', () => {
    for (const name of SP6B) {
      const t = REGISTRY.typeId(name);
      expect(PLACEABLE[t], name).toBe(1);
      expect(CATEGORY[t], name).toBe(CATEGORY_TERRAIN);
      expect([SLIPPERY[t], CLIMBABLE[t]], name).toEqual([0, 0]);
    }
    expect(named(CATEGORY, CATEGORY_TERRAIN).slice(-13, -6)).toEqual(SP6B);
    expect(displayName(REGISTRY.typeId('cracked_abyss_stone'))).toBe('Cracked abyss stone');
  });

  test('obsidian (SP7e spec §11) is placeable, the last of the terrain category before SP8a\'s five, and a full opaque cube like stone', () => {
    const t = REGISTRY.typeId('obsidian');
    expect([PLACEABLE[t], CATEGORY[t], SLIPPERY[t], CLIMBABLE[t]]).toEqual([1, CATEGORY_TERRAIN, 0, 0]);
    expect(named(CATEGORY, CATEGORY_TERRAIN).slice(-6)).toEqual(['obsidian', ...SP8A]);
    expect(displayName(t)).toBe('Obsidian');
    for (const table of [OPACITY, PASS, SHAPE, FULL_FACES]) expect(table[OBSIDIAN]).toBe(table[STONE]);
  });

  test('SP8b1\'s 14 ores, the types whose name ends with `ORE_SUFFIX`, are placeable and make the ore category (SP8b1 spec §4.3)', () => {
    expect(ORE_SUFFIX).toBe('_ore');
    expect(TYPE_NAMES.filter((n) => n.endsWith(ORE_SUFFIX))).toEqual(SP8B1);
    expect(named(CATEGORY, CATEGORY_ORE)).toEqual(SP8B1);
    for (const name of SP8B1) expect(PLACEABLE[REGISTRY.typeId(name)], name).toBe(1);
    expect(displayName(REGISTRY.typeId('deepslate_ruby_ore'))).toBe('Deepslate ruby ore');
  });

  test('REACTION_ROCK is what water and lava make where they meet: cobblestone, stone and obsidian, type 57 (SP7e spec §6.3, §10.1)', () => {
    expect(named(REACTION_ROCK).sort()).toEqual(['cobblestone', 'obsidian', 'stone']);
    expect(REACTION_ROCK[57]).toBe(1);
  });

  test('LEAVES, by state, is 1 at oak_leaves (66) alone (SP8a spec §4.6)', () => {
    expect(LEAVES).toBeInstanceOf(Uint8Array);
    expect(LEAVES.length).toBe(MAX_STATES);
    expect(OAK_LEAVES).toBe(66);
    expect([...LEAVES].flatMap((v, s) => (v === 0 ? [] : [[s, v]]))).toEqual([[66, 1]]);
  });

  test('SLIPPERY is ice and packed_ice; CLIMBABLE is ladder', () => {
    expect(named(SLIPPERY).sort()).toEqual(['ice', 'packed_ice']);
    expect(named(CLIMBABLE)).toEqual(['ladder']);
    for (const table of [PLACEABLE, SLIPPERY, CLIMBABLE]) expect(table.every((v) => v === 0 || v === 1)).toBe(true);
  });

  test('displayName: the type name with _ as a space and its first letter upper case', () => {
    const id = (n: string): number => REGISTRY.typeId(n);
    expect(displayName(id('oak_planks'))).toBe('Oak planks');
    expect(displayName(id('light_blue_wool'))).toBe('Light blue wool');
    expect(displayName(id('grass_block'))).toBe('Grass block');
    expect(displayName(id('stone'))).toBe('Stone');
    expect(displayName(id('light_gray_terracotta'))).toBe('Light gray terracotta');
    expect(() => displayName(REGISTRY.typeCount)).toThrow(RangeError);
    expect(() => displayName(-1)).toThrow(RangeError);
  });
});
