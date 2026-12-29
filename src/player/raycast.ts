/**
 * The block raycast (SP5a spec §3.5, D8): an Amanatides-Woo DDA from the eye along the look (`lookVectorInto`), up to
 * `REACH_WALK` blocks walking or `REACH_FLY` flying, over the store's view-free reads (`blockAt`, `fluidAt`), inside
 * the frame's second read section. Three modes:
 * - `'block'` (break, place, pick) passes through air and fluids and hits any other state: a state with a box of its
 *   own (a torch, a ladder, a crossed plant: `world/blocks/aimBoxes.ts`) where the ray meets that box (one past the
 *   box goes on), any other state where the ray enters its cell. A plant may lean 1/8 of a block out of its voxel:
 *   that part is hit only by a ray that goes on into the voxel. One that never crosses the voxel, or meets that part
 *   after leaving it, misses, also when the next cell is air.
 * - `'fluid'` (the empty bucket, §4.2) stops at the first voxel with fluid before any block (a waterlogged ladder
 *   included, the whole cell) and misses at the first other non-air state, one with a box where the ray meets its box.
 * - `'pour'` (a full bucket, SP7e spec §7.6) is `'block'`, except that the first voxel with lava ends the ray too, hit
 *   as `'fluid'` hits it, so the bucket pours on top of a pool and not at its floor. With the eye in a voxel of lava
 *   (its whole cell, not the lava's surface) it passes through lava as through water.
 *
 * In every mode a −1 read (an unpublished column) ends the ray with no hit, and so does a cell below the world's floor
 * (y −64): the store reads `BEDROCK` there (its padded border), which is no voxel an edit can reach. A hit reports
 * the voxel, the face the ray entered by (`FACE_*`: a ray moving +x enters by the west face), the point and the state.
 * An eye inside a hit (a full cell or a box holding the eye) hits at the eye, by the face the look's main axis enters
 * (the face looking back along it). Allocates nothing: the result goes into the caller's one reused `RayHit`; the frame
 * passes its ray in an array (`castRayFrom`).
 */
import { MIN_Y } from '../core/constants';
import { aimBox } from '../world/blocks/aimBoxes';
import { FLUID_LAVA, fluidType, hasFluid } from '../world/blocks/fluid';
import { AIR } from '../world/blocks/index';
import { FACE_DOWN, FACE_EAST, FACE_NORTH, FACE_SOUTH, FACE_UP, FACE_WEST } from '../world/blocks/kinds';
import type { VoxelStore } from '../world/store/store';

/** Blocks of reach walking and flying (SP5a spec §3.5). */
export const REACH_WALK = 6;
export const REACH_FLY = 10;

/** What ends the ray (the module comment). */
export type RayMode = 'block' | 'fluid' | 'pour';

/** The raycast's result, one object the caller reuses. Only `hit` is meaningful after a miss. */
export interface RayHit {
  hit: boolean;
  /** The hit voxel. */
  x: number;
  y: number;
  z: number;
  /** `FACE_*` of the hit face. */
  face: number;
  /** The hit point. */
  px: number;
  py: number;
  pz: number;
  /** The hit voxel's state. */
  state: number;
}

/** A `RayHit` to reuse; the point's fields start as doubles, so writing a hit point never changes the object's shape. */
export function createRayHit(): RayHit {
  return { hit: false, x: 0, y: 0, z: 0, face: FACE_UP, px: 0.5, py: 0.5, pz: 0.5, state: AIR };
}

const AIR_ = AIR;
const AIM_BOX = aimBox;
const HAS_FLUID = hasFluid;
const FLUID_TYPE = fluidType;
const LAVA_ = FLUID_LAVA;
const FLOOR = MIN_Y;
/** The box of the current state, in eighths (`aimBox`'s output). */
const box = new Float64Array(6);
/** The face `boxEntry` found, beside its returned distance. */
let boxFace = 0;

/**
 * Where the ray o + t·d (`ray`, as `castRayFrom`'s) meets `box` in the voxel (x, y, z): t ≥ 0, or −1 when it misses it.
 * A box holding o gives 0 and `startFace`; otherwise `boxFace` is the face the ray enters by. It reads the doubles from
 * the arrays: passed one by one they would be boxed wherever TurboFan does not inline this call.
 */
function boxEntry(ray: Float64Array, x: number, y: number, z: number, startFace: number): number {
  const ox = ray[0]!;
  const oy = ray[1]!;
  const oz = ray[2]!;
  const dx = ray[3]!;
  const dy = ray[4]!;
  const dz = ray[5]!;
  const x0 = x + box[0]! / 8;
  const y0 = y + box[1]! / 8;
  const z0 = z + box[2]! / 8;
  const x1 = x + box[3]! / 8;
  const y1 = y + box[4]! / 8;
  const z1 = z + box[5]! / 8;
  let near = -Infinity;
  let far = Infinity;
  let face = startFace;
  if (dx === 0) {
    if (ox < x0 || ox > x1) return -1;
  } else {
    const a = ((dx > 0 ? x0 : x1) - ox) / dx;
    const b = ((dx > 0 ? x1 : x0) - ox) / dx;
    if (a > near) { near = a; face = dx > 0 ? FACE_WEST : FACE_EAST; }
    if (b < far) far = b;
  }
  if (dy === 0) {
    if (oy < y0 || oy > y1) return -1;
  } else {
    const a = ((dy > 0 ? y0 : y1) - oy) / dy;
    const b = ((dy > 0 ? y1 : y0) - oy) / dy;
    if (a > near) { near = a; face = dy > 0 ? FACE_DOWN : FACE_UP; }
    if (b < far) far = b;
  }
  if (dz === 0) {
    if (oz < z0 || oz > z1) return -1;
  } else {
    const a = ((dz > 0 ? z0 : z1) - oz) / dz;
    const b = ((dz > 0 ? z1 : z0) - oz) / dz;
    if (a > near) { near = a; face = dz > 0 ? FACE_NORTH : FACE_SOUTH; }
    if (b < far) far = b;
  }
  if (near > far || far < 0) return -1;
  if (near <= 0) {
    boxFace = startFace;
    return 0;
  }
  boxFace = face;
  return near;
}

function setHit(out: RayHit, x: number, y: number, z: number, face: number, t: number,
  ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, state: number): RayHit {
  out.hit = true;
  out.x = x;
  out.y = y;
  out.z = z;
  out.face = face;
  out.px = ox + dx * t;
  out.py = oy + dy * t;
  out.pz = oz + dz * t;
  out.state = state;
  return out;
}

/** `castRay`'s scalars, written into one array for `castRayFrom`. */
const RAY = new Float64Array(6);

/**
 * Casts the ray from (ox, oy, oz) along the unit vector (dx, dy, dz) up to `reach` blocks and writes the result into
 * `out` (returned). `read` is a Published-only reader: `blockAt` −1 for a column that is not Published.
 */
export function castRay(
  read: Pick<VoxelStore, 'blockAt' | 'fluidAt'>,
  ox: number, oy: number, oz: number, dx: number, dy: number, dz: number,
  reach: number, mode: RayMode, out: RayHit,
): RayHit {
  RAY[0] = ox;
  RAY[1] = oy;
  RAY[2] = oz;
  RAY[3] = dx;
  RAY[4] = dy;
  RAY[5] = dz;
  return castRayFrom(read, RAY, reach, mode, out);
}

/**
 * `castRay` with the ray read from `ray` (ox, oy, oz, dx, dy, dz): the frame's aim writes the eye and the look into
 * one reused array, since six doubles passed to a call TurboFan does not inline are boxed at the call (16 B each, about
 * 96 B a frame: over a third of the frame step's boxing budget, `zeroAlloc.test.ts`).
 */
export function castRayFrom(
  read: Pick<VoxelStore, 'blockAt' | 'fluidAt'>, ray: Float64Array, reach: number, mode: RayMode, out: RayHit,
): RayHit {
  const ox = ray[0]!;
  const oy = ray[1]!;
  const oz = ray[2]!;
  const dx = ray[3]!;
  const dy = ray[4]!;
  const dz = ray[5]!;
  out.hit = false;
  const fluidMode = mode === 'fluid';
  const ax = Math.abs(dx);
  const ay = Math.abs(dy);
  const az = Math.abs(dz);
  // The face the look's main axis enters by: the start cell's face, and an eye inside a box's.
  const startFace = ax >= ay && ax >= az ? (dx > 0 ? FACE_WEST : FACE_EAST)
    : ay >= az ? (dy > 0 ? FACE_DOWN : FACE_UP)
    : (dz > 0 ? FACE_NORTH : FACE_SOUTH);
  let x = Math.floor(ox);
  let y = Math.floor(oy);
  let z = Math.floor(oz);
  const sx = dx > 0 ? 1 : dx < 0 ? -1 : 0;
  const sy = dy > 0 ? 1 : dy < 0 ? -1 : 0;
  const sz = dz > 0 ? 1 : dz < 0 ? -1 : 0;
  // The distance along the ray between two x, y or z boundaries, and to the next one: Infinity on an axis the ray does
  // not move along (1 / 0, and (1 − 0) · Infinity). Computed with no arithmetic inside a branch on the sign: a branch
  // the look's signs never took has no type feedback, and TurboFan then keeps the distance tagged, boxing each step's
  // sum (16 B a step, a fixed downward look's DDA about 200 B a frame).
  const ddx = 1 / ax;
  const ddy = 1 / ay;
  const ddz = 1 / az;
  let tx = ((dx >= 0 ? 1 : 0) - sx * (ox - x)) * ddx;
  let ty = ((dy >= 0 ? 1 : 0) - sy * (oy - y)) * ddy;
  let tz = ((dz >= 0 ? 1 : 0) - sz * (oz - z)) * ddz;
  // Mode 'pour' stops at lava, unless the eye's own voxel holds it.
  const lavaStops = mode === 'pour' && FLUID_TYPE(read.fluidAt(x, y, z)) !== LAVA_;
  // Where the ray enters the current cell, and by which face.
  let t = 0;
  let face = startFace;
  while (t <= reach) {
    // Below the world's floor the store's padded bedrock is no voxel: an edit there is out of the world.
    if (y < FLOOR) return out;
    const s = read.blockAt(x, y, z);
    if (s < 0) return out;
    if (fluidMode || lavaStops) {
      const fluid = read.fluidAt(x, y, z);
      if (fluidMode ? HAS_FLUID(fluid) : FLUID_TYPE(fluid) === LAVA_) return setHit(out, x, y, z, face, t, ox, oy, oz, dx, dy, dz, s);
    }
    if (s !== AIR_) {
      if (AIM_BOX(s, x, z, box)) {
        const tb = boxEntry(ray, x, y, z, startFace);
        // No later than where the ray leaves this cell: where a plant leans out of it, the next cell's block is in
        // front.
        if (tb >= 0 && tb <= reach && tb <= tx && tb <= ty && tb <= tz) {
          return fluidMode ? out : setHit(out, x, y, z, boxFace, tb, ox, oy, oz, dx, dy, dz, s);
        }
      } else {
        return fluidMode ? out : setHit(out, x, y, z, face, t, ox, oy, oz, dx, dy, dz, s);
      }
    }
    if (tx < ty && tx < tz) {
      x += sx;
      t = tx;
      tx += ddx;
      face = sx > 0 ? FACE_WEST : FACE_EAST;
    } else if (ty < tz) {
      y += sy;
      t = ty;
      ty += ddy;
      face = sy > 0 ? FACE_DOWN : FACE_UP;
    } else {
      z += sz;
      t = tz;
      tz += ddz;
      face = sz > 0 ? FACE_NORTH : FACE_SOUTH;
    }
  }
  return out;
}
