/**
 * Where the listener is (SP8c1 spec §6): in the open, in a room, in a cave or in the abyss, how shut in and how large the
 * place is, and which biomes and waters lie around. Pure, whole numbers, no allocation: it writes into one array.
 *
 * `listen` runs once a frame inside a read section and does a frame's share: two of 14 fixed rays and one row of a grid
 * of 33 × 33 points, 4 blocks apart; two rows while there is no whole grid yet. So a full answer takes 7 calls, the first
 * grid 17 and each later one 33; each is written whole at its last call, and nothing of it before.
 *
 * The answer, in this order: the eye's column is not Published, the last answer stays; the eye is in a fluid, the last
 * place stays (spec §5.5), and with none before, open water up to the surface is the open; the abyss, by the cave byte or,
 * where there is none, by the rock the rays end on in the dark; shut in, a cave below the natural ground and a room at or
 * above it; else open. It is harder to leave "shut in" than to enter it, so the edge of a cave does not flicker.
 */
import { CAVE_BIOME, caveBiomeOf, SEA_LEVEL } from '../../core/constants';
import { FLUID_WATER, fluidType } from '../../world/blocks/fluid';
import { COLLIDE, ICE, PACKED_ICE, SOUND } from '../../world/blocks/index';
import { SOUND_ABYSS } from '../../world/blocks/kinds';
import type { At } from '../types';

/** What `listen` reads, by the store's own names and rules (`VoxelStore`): −1 or null where a column is not Published. */
export interface ListenReader {
  readonly blockAt: At;
  readonly fluidAt: At;
  /** Throws outside y −64 … 319, as the store's does: `listen` never asks there. */
  readonly lightAt: At;
  readonly caveAt: At;
  surfaceBiomeAt(x: number, z: number): number;
  publishedAt(x: number, z: number): boolean;
  heightAt(kind: 'worldSurfaceWG' | 'motionBlocking', x: number, z: number): number | null;
}

export const WHERE = { open: 0, room: 1, cave: 2, abyss: 3 } as const;

/**
 * Indices into the answer. `mean` is a length, in 1/64 block; heights and places are in blocks; `NONE` in a place: not in
 * the grid.
 */
export const HEARD = {
  /** One of `WHERE`. */
  where: 0,
  /** `CAVE_BIOME`: abyss where `where` is, else the kind of the last natural cave (plain before the first). */
  caveBiome: 1,
  /** Sky light at the eye, 0-15. */
  sky: 2,
  /** Rays shut, of 14. */
  blocked: 3,
  /** The mean length of the 14 rays, an open one counting 24 blocks. */
  mean: 4,
  /** 0, `FLUID_WATER` or `FLUID_LAVA`: the eye's voxel. */
  fluid: 5,
  /** 1: the answer is the eye's column's. 0: there is none yet (here, or since a jump), or the last one is kept. */
  loaded: 6,
  /** `worldSurfaceWG` and `motionBlocking` at the eye's column (y + 1 of the highest block). */
  naturalY: 7,
  groundY: 8,
  /** Whole grids read since the start or the last jump. Everything below is the last whole grid's. */
  passes: 9,
  /** The points nearest the grid's centre: open sea, open river, anything else. */
  seaX: 10,
  seaZ: 11,
  riverX: 12,
  riverZ: 13,
  landX: 14,
  landZ: 15,
  /** 1: the nearest sea is deep. */
  deep: 16,
  /** Land points within 16 blocks. */
  cells: 17,
  /** + a biome's id, under 32: its land points within 16 blocks. */
  biome: 18,
  /** + id: the same over the whole grid. */
  near: 50,
  /** Points of a water biome under ice at the sea's level, within 16 blocks: in `cells`, and not under their biome. */
  ice: 82,
  /** The same over the whole grid. */
  nearIce: 83,
} as const;

export const NONE = 0x7fffffff;

/** By biome id: 0 land, 1 sea, 2 deep sea, 3 river. */
export type WaterKinds = Uint8Array;
const DEEP_SEA = 2;
const RIVER = 3;

const BIOMES = 32;
/** The answer's length. The grid in the making uses the same indices, `PASS` further on. */
const PASS = HEARD.nearIce + 1;
/** The listener's own state, after both. */
const RAY = 2 * PASS;
const SHUT = RAY + 1;
const SUM = RAY + 2;
/** Rays that ended on abyss rock. */
const ON_ABYSS = RAY + 3;
/** The kind of the last natural cave that is not the abyss. */
const KIND = RAY + 4;
/** 1 once there has been an answer. */
const KNOWN = RAY + 5;
const ROW = RAY + 6;
const CENTRE_X = RAY + 7;
const CENTRE_Z = RAY + 8;
/** Squared distances from the centre to the nearest points of the grid in the making. */
const SEA_D2 = RAY + 9;
const RIVER_D2 = RAY + 10;
const LAND_D2 = RAY + 11;
const LENGTH = RAY + 12;

const RAYS = 14;
const RAYS_A_CALL = 2;
const REACH = 24;
/** Lengths are in 1/64 block. */
const UNIT = 64;
/** Shut in from sky light 11 down and 0.7 of the rays; out of it at sky light 14, or under half of them. */
const SHUT_SKY = 11;
const SHUT_RAYS = 10;
const OPEN_SKY = 14;
const KEEP_RAYS = 7;
/** Over half of the rays. */
const ABYSS_RAYS = 7;
const Y_LOW = -64;
const Y_HIGH = 319;

const GRID = 33;
const GRID_STEP = 4;
const GRID_HALF = ((GRID - 1) / 2) * GRID_STEP;
const CLOSE_D2 = 16 * 16;

/**
 * The rays: 6 axes and the 8 corners (±1, ±0.6, ±1). Each leaves the centre of the eye's voxel, so the voxels it crosses
 * are always the same: 4 numbers each, the voxel's offset and the length at which the ray enters it, in `UNIT`s.
 * `RAY_AT[i]` … `RAY_AT[i + 1]` are ray i's.
 */
const RAY_VOXELS: readonly number[][] = (() => {
  const out: number[][] = [];
  const axes = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
  for (const [dx, dy, dz] of axes) {
    const ray: number[] = [];
    for (let k = 1; k - 0.5 <= REACH; k++) ray.push(k * dx!, k * dy!, k * dz!, (k - 0.5) * UNIT);
    out.push(ray);
  }
  // Along a corner ray x and z grow by 1 where y grows by 0.6. In sixths of that, x and z cross a voxel's side at 3, 9,
  // 15 … and y at 5, 15, 25 …: whole numbers, so ties are exact. At a tie it crosses one side after the other and never
  // an edge, so it slips through no corner.
  const sixth = Math.sqrt(1 + 0.6 * 0.6 + 1) / 6;
  for (let c = 0; c < 8; c++) {
    const ray: number[] = [];
    let x = 0, y = 0, z = 0;
    for (;;) {
      const tx = 6 * x + 3, ty = 10 * y + 5, tz = 6 * z + 3;
      const t = Math.min(tx, ty, tz);
      if (t * sixth > REACH) break;
      if (tx === t) x++;
      else if (tz === t) z++;
      else y++;
      ray.push(c & 1 ? -x : x, c & 2 ? -y : y, c & 4 ? -z : z, Math.round(t * sixth * UNIT));
    }
    out.push(ray);
  }
  return out;
})();
const VOXELS = Int32Array.from(RAY_VOXELS.flat());
const RAY_AT = Int32Array.from({ length: RAYS + 1 }, (_v, i) => RAY_VOXELS.slice(0, i).reduce((n, r) => n + r.length, 0));

/** Nothing heard yet: no answer, no grid, both from their start. */
function reset(heard: Int32Array): void {
  heard.fill(0);
  for (let i = HEARD.seaX; i <= HEARD.landZ; i++) heard[i] = NONE;
}

/** The answer, then the listener's own state. */
export function createHeard(): Int32Array {
  const heard = new Int32Array(LENGTH);
  reset(heard);
  return heard;
}

/** Sky light 0-15 at any y: 15 above the world, 0 below it, `last` where the column is not Published. */
function skyAt(r: ListenReader, x: number, y: number, z: number, last: number): number {
  if (y > Y_HIGH) return 15;
  if (y < Y_LOW) return 0;
  const v = r.lightAt(x, y, z);
  return v < 0 ? last : v >> 4;
}

/** Casts ray `i`: shut by a block that stops the player, or where it ends at its full length in the dark. */
function castRay(r: ListenReader, i: number, x: number, y: number, z: number, heard: Int32Array): void {
  const end = RAY_AT[i + 1]!;
  for (let k = RAY_AT[i]!; k < end; k += 4) {
    const state = r.blockAt(x + VOXELS[k]!, y + VOXELS[k + 1]!, z + VOXELS[k + 2]!);
    // −1 (not Published) stops nothing: the ray ends by the light the eye has.
    if (state < 0 || COLLIDE[state] === 0) continue;
    heard[SHUT]!++;
    heard[SUM]! += VOXELS[k + 3]!;
    if (SOUND[state] === SOUND_ABYSS) heard[ON_ABYSS]!++;
    return;
  }
  heard[SUM]! += REACH * UNIT;
  const tip = end - 4;
  if (skyAt(r, x + VOXELS[tip]!, y + VOXELS[tip + 1]!, z + VOXELS[tip + 2]!, skyAt(r, x, y, z, 15)) === 0) heard[SHUT]!++;
}

/** Whether the voxels from the eye up to the top of its column, as it is now, are all water. */
function underOpenWater(r: ListenReader, x: number, y: number, z: number, top: number): boolean {
  for (let at = y; at < top; at++) {
    if (fluidType(r.fluidAt(x, at, z)) !== FLUID_WATER || COLLIDE[r.blockAt(x, at, z)] !== 0) return false;
  }
  return true;
}

/** The answer, from the 14 rays and what the eye's own voxel and column say now. */
function answer(r: ListenReader, x: number, y: number, z: number, heard: Int32Array): void {
  const sky = skyAt(r, x, y, z, heard[HEARD.sky]!);
  const cave = r.caveAt(x, y, z);
  const fluid = fluidType(r.fluidAt(x, y, z));
  const blocked = heard[SHUT]!;
  const naturalY = r.heightAt('worldSurfaceWG', x, z) ?? heard[HEARD.naturalY]!;
  heard[HEARD.sky] = sky;
  heard[HEARD.blocked] = blocked;
  heard[HEARD.mean] = Math.round(heard[SUM]! / RAYS);
  heard[HEARD.fluid] = fluid;
  heard[HEARD.naturalY] = naturalY;
  heard[HEARD.groundY] = r.heightAt('motionBlocking', x, z) ?? heard[HEARD.groundY]!;
  heard[HEARD.loaded] = 1;
  // In a fluid the last place goes on. With none before (a world that opens under water), the water's own dimming would
  // make a cave of a pond: under open water it is the open, but in a natural cave. Else judge it as if it were dry.
  if (fluid !== 0 && heard[KNOWN] === 1) return;
  heard[KNOWN] = 1;
  if (fluid === FLUID_WATER && cave <= 0 && underOpenWater(r, x, y, z, heard[HEARD.groundY]!)) {
    heard[HEARD.where] = WHERE.open;
    heard[HEARD.caveBiome] = heard[KIND]!;
    return;
  }
  const biome = caveBiomeOf(cave);
  if (cave > 0 && biome !== CAVE_BIOME.abyss) heard[KIND] = biome;
  if (cave > 0 ? biome === CAVE_BIOME.abyss : sky === 0 && heard[ON_ABYSS]! > ABYSS_RAYS) {
    heard[HEARD.where] = WHERE.abyss;
    heard[HEARD.caveBiome] = CAVE_BIOME.abyss;
    return;
  }
  const shutIn = heard[HEARD.where] === WHERE.open
    ? sky <= SHUT_SKY && blocked >= SHUT_RAYS
    : sky < OPEN_SKY && blocked >= KEEP_RAYS;
  heard[HEARD.where] = !shutIn ? WHERE.open : y < naturalY ? WHERE.cave : WHERE.room;
  heard[HEARD.caveBiome] = heard[KIND]!;
}

/** Notes (px, pz) at squared distance d2 where it is nearer than the one noted. `at` is the index of its x. */
function nearest(heard: Int32Array, at: number, d2At: number, px: number, pz: number, d2: number): boolean {
  if (d2 >= heard[d2At]!) return false;
  heard[d2At] = d2;
  heard[PASS + at] = px;
  heard[PASS + at + 1] = pz;
  return true;
}

const isIce = (state: number): boolean => state === ICE || state === PACKED_ICE;

/** Whether one of the 4 voxels beside (x, z) at the sea's level is ice: a hole in it, or its edge, and no open water. */
function besideIce(r: ListenReader, x: number, z: number): boolean {
  return isIce(r.blockAt(x - 1, SEA_LEVEL, z)) || isIce(r.blockAt(x + 1, SEA_LEVEL, z))
    || isIce(r.blockAt(x, SEA_LEVEL, z - 1)) || isIce(r.blockAt(x, SEA_LEVEL, z + 1));
}

/** One row of the grid. The first takes the centre, the last hands the whole grid over. */
function readRow(r: ListenReader, water: WaterKinds, x: number, z: number, heard: Int32Array): void {
  const row = heard[ROW]!;
  if (row === 0) {
    heard.fill(0, PASS + HEARD.seaX, 2 * PASS);
    heard.fill(NONE, PASS + HEARD.seaX, PASS + HEARD.landZ + 1);
    heard.fill(NONE, SEA_D2, LAND_D2 + 1);
    heard[CENTRE_X] = x;
    heard[CENTRE_Z] = z;
  }
  const dz = row * GRID_STEP - GRID_HALF;
  const pz = heard[CENTRE_Z]! + dz;
  for (let dx = -GRID_HALF; dx <= GRID_HALF; dx += GRID_STEP) {
    const px = heard[CENTRE_X]! + dx;
    const id = r.surfaceBiomeAt(px, pz);
    if (id < 0 || id >= BIOMES) continue;
    const d2 = dx * dx + dz * dz;
    const kind = water[id]!;
    // A frozen, drained or covered sea has no water at the sea's level: it is land, the frozen one as ice and the others
    // of their own biome.
    let near: number = HEARD.near + id;
    let close: number = HEARD.biome + id;
    if (kind !== 0) {
      const open = fluidType(r.fluidAt(px, SEA_LEVEL, pz)) === FLUID_WATER;
      // Its neighbours are read only where it would be the nearest: few points are, and the others change nothing.
      if (open && !(d2 < heard[kind === RIVER ? RIVER_D2 : SEA_D2]! && besideIce(r, px, pz))) {
        if (kind === RIVER) nearest(heard, HEARD.riverX, RIVER_D2, px, pz, d2);
        else if (nearest(heard, HEARD.seaX, SEA_D2, px, pz, d2)) heard[PASS + HEARD.deep] = kind === DEEP_SEA ? 1 : 0;
        continue;
      }
      if (open || isIce(r.blockAt(px, SEA_LEVEL, pz))) {
        near = HEARD.nearIce;
        close = HEARD.ice;
      }
    }
    nearest(heard, HEARD.landX, LAND_D2, px, pz, d2);
    heard[PASS + near]!++;
    if (d2 > CLOSE_D2) continue;
    heard[PASS + close]!++;
    heard[PASS + HEARD.cells]!++;
  }
  if (row + 1 < GRID) {
    heard[ROW] = row + 1;
    return;
  }
  heard.copyWithin(HEARD.seaX, PASS + HEARD.seaX, 2 * PASS);
  heard[HEARD.passes]!++;
  heard[ROW] = 0;
}

/**
 * A frame's share, for the eye at (x, y, z), any y: two rays and a row of the grid, or two of the first grid's. Call it
 * inside a read section.
 * `jumped` (a teleport) forgets the old place: the answer and the grid start afresh, `loaded` and `passes` 0.
 */
export function listen(r: ListenReader, water: WaterKinds, x: number, y: number, z: number, jumped: boolean, heard: Int32Array): void {
  if (jumped) reset(heard);
  const bx = Math.floor(x);
  const by = Math.floor(y);
  const bz = Math.floor(z);
  if (!r.publishedAt(bx, bz)) {
    // The last answer stays. Rays cast before the gap are dropped; the grid keeps its centre and goes on after it.
    heard[HEARD.loaded] = 0;
    heard[RAY] = 0;
    return;
  }
  let ray = heard[RAY]!;
  if (ray === 0) heard.fill(0, SHUT, ON_ABYSS + 1);
  for (let n = 0; n < RAYS_A_CALL; n++) castRay(r, ray++, bx, by, bz, heard);
  if (ray === RAYS) {
    answer(r, bx, by, bz, heard);
    ray = 0;
  }
  heard[RAY] = ray;
  readRow(r, water, bx, bz, heard);
  // The open is not known before the first grid, so nothing sounds there: 33 frames are over 1 s at 30 a second.
  if (heard[HEARD.passes] === 0) readRow(r, water, bx, bz, heard);
}
