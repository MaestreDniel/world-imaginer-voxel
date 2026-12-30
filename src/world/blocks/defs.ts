/**
 * The real block definitions (SP3a spec §2.2), in id order. Append-only: ids follow this order and are locked by
 * `test/stateIds.lock.json` (§2.3), so a new type goes at the end, and a type with lock entries never changes its
 * properties or default. SP3c appends the terrain palette (SP3c spec §2.1): 22 types without properties, state ids
 * 3 … 24, all opaque full cubes, carvable except `packed_ice`. SP5a appends 25 building and terrain types (SP5a spec
 * §1.1): 33 states, ids 25 … 57, none carvable or replaceable, with their full property sets (a locked type never
 * gains one). SP6b appends its cave-biome types (SP6b spec §4, D36): 7 terrain types without properties, state ids
 * 58 … 64, opaque full cubes, carvable, `EMIT` 0. SP7e appends `obsidian` (SP7e spec §11), state 65: an
 * opaque full cube, not carvable, which the generator never places. SP8a appends the blocks with holes (SP8a spec
 * §4.6), states 66 … 70: oak leaves and four crossed plants, placed by hand only. SP8b1 appends its 14 ores (SP8b1
 * spec §4.3), states 71 … 84: seven minerals in stone, then the same in deepslate, opaque full cubes, not carvable.
 *
 * `FACE_TEX` holds tile ids (`core/tiles.ts`, SP8a spec §4.1): most types show the tile of their own name on all six
 * faces, and air shows `missing`. `test/textures.lock.json` locks the faces. `SOUND` none is air's only (never played).
 */
import { TILE_ID } from '../../core/tiles';
import type { Sound, Tint } from './kinds';
import type { BlockDef, PropertyDef } from './registry';

const TILE = TILE_ID;

type FaceTex = BlockDef['faceTex'];

/** The tile of a block's own name, on all six faces. */
function ownTile(name: string): number {
  const id = (TILE as Readonly<Record<string, number | undefined>>)[name];
  if (id === undefined) throw new Error(`blocks/defs: no tile is named ${name}; give its faceTex`);
  return id;
}

/** Six faces in face order (north, east, south, west, up, down): one tile on the four sides, one above and one below. */
const sided = (side: number, up: number, down: number): readonly number[] => [side, side, side, side, up, down];

/**
 * A terrain palette type (SP3c spec §2.1): no properties; `OPACITY` 15, `PASS` opaque, `SHAPE` cube, `FULL_FACES` 63,
 * `EMIT` 0, `REPLACEABLE` false, `COLLIDE` cube, `FLUID_MODE` block; `CARVABLE` true and `FACE_TEX` its own tile
 * unless overridden.
 */
const terrain = (name: string, sound: Sound, tint: Tint, over: { readonly carvable?: boolean; readonly faceTex?: FaceTex } = {}): BlockDef => ({
  name,
  opacity: 15, pass: 'opaque', shape: 'cube', fullFaces: 63, emit: 0, carvable: over.carvable ?? true, replaceable: false,
  collide: 'cube', fluidMode: 'block', tint, sound, faceTex: over.faceTex ?? ownTile(name),
});

/**
 * An opaque full cube that no stage carves, SP5a's (SP5a spec §1.1), SP7e's obsidian and SP8b1's ores: `OPACITY` 15,
 * `PASS` opaque, `SHAPE` cube, `FULL_FACES` 63, `EMIT` 0, `CARVABLE` and `REPLACEABLE` false, `COLLIDE` cube,
 * `FLUID_MODE` block, `TINT` none, `FACE_TEX` its own tile unless given.
 */
const cube = (name: string, sound: Sound, faceTex: FaceTex = ownTile(name)): BlockDef => ({
  name,
  opacity: 15, pass: 'opaque', shape: 'cube', fullFaces: 63, emit: 0, carvable: false, replaceable: false,
  collide: 'cube', fluidMode: 'block', tint: 'none', sound, faceTex,
});

/**
 * A plant of two crossed sheets (SP8a spec §4.6): `OPACITY` 0, `PASS` cutout, `SHAPE` cross, `FULL_FACES` 0, `EMIT` 0,
 * `CARVABLE` and `REPLACEABLE` false, `COLLIDE` none, `FLUID_MODE` displace (flowing water washes it away), `SOUND`
 * grass, `FACE_TEX` its own tile.
 */
const plant = (name: string, tint: Tint): BlockDef => ({
  name,
  opacity: 0, pass: 'cutout', shape: 'cross', fullFaces: 0, emit: 0, carvable: false, replaceable: false,
  collide: 'none', fluidMode: 'displace', tint, sound: 'grass', faceTex: ownTile(name),
});

/** A block facing away from the wall it hangs on, default north (SP5a spec §1.1). */
const FACING: readonly PropertyDef[] = [{ name: 'facing', kind: 'facing4', default: 'north' }];

/**
 * A log's faces by its axis: the end on the two faces the axis meets, and the bark on the rest, turned where the axis
 * runs across the tile.
 */
const LOG_FACES: FaceTex = ({ axis }) => {
  if (axis === 'x') return [TILE.oak_log_turned, TILE.oak_log_end, TILE.oak_log_turned, TILE.oak_log_end, TILE.oak_log_turned, TILE.oak_log_turned];
  if (axis === 'z') return [TILE.oak_log_end, TILE.oak_log_turned, TILE.oak_log_end, TILE.oak_log_turned, TILE.oak_log, TILE.oak_log];
  return sided(TILE.oak_log, TILE.oak_log_end, TILE.oak_log_end);
};

export const BLOCK_DEFS: readonly BlockDef[] = Object.freeze([
  {
    name: 'air',
    opacity: 0, pass: 'none', shape: 'none', fullFaces: 0, emit: 0, carvable: false, replaceable: true,
    collide: 'none', fluidMode: 'displace', tint: 'none', sound: 'none', faceTex: TILE.missing,
  },
  {
    name: 'stone',
    opacity: 15, pass: 'opaque', shape: 'cube', fullFaces: 63, emit: 0, carvable: true, replaceable: false,
    collide: 'cube', fluidMode: 'block', tint: 'none', sound: 'stone', faceTex: TILE.stone,
  },
  {
    name: 'bedrock',
    opacity: 15, pass: 'opaque', shape: 'cube', fullFaces: 63, emit: 0, carvable: false, replaceable: false,
    collide: 'cube', fluidMode: 'block', tint: 'none', sound: 'stone', faceTex: TILE.bedrock,
  },
  // SP3c terrain palette (SP3c spec §2.1), state ids 3 … 24.
  terrain('grass_block', 'grass', 'grass', { faceTex: sided(TILE.grass_side, TILE.grass_top, TILE.dirt) }),
  terrain('dirt', 'dirt', 'none'),
  terrain('coarse_dirt', 'dirt', 'none'),
  terrain('podzol', 'dirt', 'none', { faceTex: sided(TILE.podzol_side, TILE.podzol_top, TILE.dirt) }),
  terrain('mud', 'dirt', 'none'),
  terrain('sand', 'sand', 'none'),
  terrain('red_sand', 'sand', 'none'),
  terrain('sandstone', 'stone', 'none', { faceTex: sided(TILE.sandstone, TILE.sandstone_top, TILE.sandstone_top) }),
  terrain('red_sandstone', 'stone', 'none', { faceTex: sided(TILE.red_sandstone, TILE.red_sandstone_top, TILE.red_sandstone_top) }),
  terrain('gravel', 'gravel', 'none'),
  terrain('clay', 'dirt', 'none'),
  terrain('calcite', 'stone', 'none'),
  terrain('snow_block', 'snow', 'none'),
  terrain('packed_ice', 'glass', 'none', { carvable: false }),
  terrain('deepslate', 'stone', 'none'),
  terrain('terracotta', 'stone', 'none'),
  terrain('white_terracotta', 'stone', 'none'),
  terrain('orange_terracotta', 'stone', 'none'),
  terrain('yellow_terracotta', 'stone', 'none'),
  terrain('brown_terracotta', 'stone', 'none'),
  terrain('red_terracotta', 'stone', 'none'),
  terrain('light_gray_terracotta', 'stone', 'none'),
  // SP5a's building and terrain types (SP5a spec §1.1), state ids 25 … 57. Glass and ice take FULL_FACES 0 so light
  // crosses them; torches and ladders use SHAPE box with provisional boxes (`mesh/boxes.ts`) until SP8d.
  cube('oak_planks', 'wood'),
  { ...cube('oak_log', 'wood', LOG_FACES), props: [{ name: 'axis', kind: 'axis', default: 'y' }] },
  cube('cobblestone', 'stone'),
  cube('bricks', 'stone'),
  {
    name: 'glass',
    opacity: 0, pass: 'cutout', shape: 'cube', fullFaces: 0, emit: 0, carvable: false, replaceable: false,
    collide: 'cube', fluidMode: 'block', tint: 'none', sound: 'glass', faceTex: TILE.glass,
  },
  {
    name: 'torch',
    opacity: 0, pass: 'cutout', shape: 'box', fullFaces: 0, emit: 14, carvable: false, replaceable: false,
    collide: 'none', fluidMode: 'displace', tint: 'none', sound: 'wood', faceTex: sided(TILE.torch, TILE.torch_top, TILE.oak_planks),
  },
  {
    name: 'wall_torch', props: FACING,
    opacity: 0, pass: 'cutout', shape: 'box', fullFaces: 0, emit: 14, carvable: false, replaceable: false,
    collide: 'none', fluidMode: 'displace', tint: 'none', sound: 'wood', faceTex: sided(TILE.wall_torch, TILE.torch_top, TILE.oak_planks),
  },
  {
    name: 'ladder', props: FACING,
    opacity: 0, pass: 'cutout', shape: 'box', fullFaces: 0, emit: 0, carvable: false, replaceable: false,
    collide: 'none', fluidMode: 'hold', tint: 'none', sound: 'wood', faceTex: TILE.ladder,
  },
  // Ice filters sky light as the master's OPACITY 1 says; it renders opaque in the cutout pass until SP8d.
  {
    name: 'ice',
    opacity: 1, pass: 'cutout', shape: 'cube', fullFaces: 0, emit: 0, carvable: false, replaceable: false,
    collide: 'cube', fluidMode: 'block', tint: 'none', sound: 'glass', faceTex: TILE.ice,
  },
  // The 16 wools, in Minecraft's order.
  cube('white_wool', 'wool'),
  cube('orange_wool', 'wool'),
  cube('magenta_wool', 'wool'),
  cube('light_blue_wool', 'wool'),
  cube('yellow_wool', 'wool'),
  cube('lime_wool', 'wool'),
  cube('pink_wool', 'wool'),
  cube('gray_wool', 'wool'),
  cube('light_gray_wool', 'wool'),
  cube('cyan_wool', 'wool'),
  cube('purple_wool', 'wool'),
  cube('blue_wool', 'wool'),
  cube('brown_wool', 'wool'),
  cube('green_wool', 'wool'),
  cube('red_wool', 'wool'),
  cube('black_wool', 'wool'),
  // SP6b's cave-biome types (SP6b spec §4, D36), state ids 58 … 64: lush and dripstone caves, then the abyss palette.
  terrain('moss_block', 'grass', 'none'),
  terrain('dripstone_block', 'stone', 'none', { faceTex: sided(TILE.dripstone_block, TILE.dripstone_top, TILE.dripstone_top) }),
  terrain('abyss_stone', 'abyss', 'none'),
  terrain('abyss_stone_veined', 'abyss', 'none'),
  terrain('cracked_abyss_stone', 'abyss', 'none'),
  terrain('abyss_shale', 'abyss', 'none', { faceTex: sided(TILE.abyss_shale, TILE.abyss_shale_top, TILE.abyss_shale_top) }),
  terrain('abyss_ash', 'abyss', 'none'),
  // SP7e's rock where water meets standing lava (SP7e spec §10.1, §11), state 65.
  cube('obsidian', 'stone'),
  // SP8a's blocks with holes (SP8a spec §4.6), states 66 … 70. Water can stand in a leaf's voxel (master §2.2, `hold`).
  {
    name: 'oak_leaves',
    opacity: 1, pass: 'cutout', shape: 'cube', fullFaces: 0, emit: 0, carvable: false, replaceable: false,
    collide: 'cube', fluidMode: 'hold', tint: 'foliage', sound: 'leaves', faceTex: TILE.oak_leaves,
  },
  plant('short_grass', 'grass'),
  plant('fern', 'grass'),
  plant('dandelion', 'none'),
  plant('poppy', 'none'),
  // SP8b1's ores (SP8b1 spec §4.3), states 71 … 84: in stone, then in deepslate.
  cube('coal_ore', 'stone'),
  cube('iron_ore', 'stone'),
  cube('copper_ore', 'stone'),
  cube('gold_ore', 'stone'),
  cube('lapis_ore', 'stone'),
  cube('diamond_ore', 'stone'),
  cube('ruby_ore', 'stone'),
  cube('deepslate_coal_ore', 'stone'),
  cube('deepslate_iron_ore', 'stone'),
  cube('deepslate_copper_ore', 'stone'),
  cube('deepslate_gold_ore', 'stone'),
  cube('deepslate_lapis_ore', 'stone'),
  cube('deepslate_diamond_ore', 'stone'),
  cube('deepslate_ruby_ore', 'stone'),
]);
