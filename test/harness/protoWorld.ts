/**
 * The settle's hand-built proto windows, shared by `settle.test.ts` and SP7c's rule tests (the SP7c plan, Task 10: the
 * rules build on the settle's fixtures): `ProtoWorld`, a `SettleSource` over arrays, and the windows `planeWorld`,
 * `rockWorld`, `staircaseWorld` and `randomProtoWorld`, moved unchanged from `settle.test.ts`.
 */
import { CAVE_BIOME, MIN_Y } from '../../src/core/constants';
import { Xoshiro128 } from '../../src/core/rng';
import type { SettleSource } from '../../src/gen/fluids/settle';
import { LAVA_SOURCE, NO_FLUID, WATER_SOURCE } from '../../src/world/blocks/fluid';
import { AIR, STONE } from '../../src/world/blocks/index';

/** The abyss's cave byte (nibble 3 in bits 4-7). */
const ABYSS_CAVE = CAVE_BIOME.abyss << 4;

/**
 * A hand-built proto window over arrays: x0 ≤ x < x0 + W, z0 ≤ z < z0 + W, the band yLo ≤ y < yLo + H stored, stone
 * below the band and air above it; no fluid and cave byte 0 outside the band.
 */
export class ProtoWorld implements SettleSource {
  readonly x0: number;
  readonly z0: number;
  readonly x1: number;
  readonly z1: number;
  readonly W: number;
  readonly yLo: number;
  readonly H: number;
  readonly blocks: Int32Array;
  readonly fluids: Uint8Array;
  readonly caves: Uint8Array;
  constructor(x0: number, z0: number, W: number, yLo: number, H: number, fill: (y: number) => number) {
    this.x0 = x0;
    this.z0 = z0;
    this.x1 = x0 + W;
    this.z1 = z0 + W;
    this.W = W;
    this.yLo = yLo;
    this.H = H;
    this.blocks = new Int32Array(W * W * H);
    this.fluids = new Uint8Array(W * W * H);
    this.caves = new Uint8Array(W * W * H);
    for (let y = 0; y < H; y++) this.blocks.fill(fill(yLo + y), y * W * W, (y + 1) * W * W);
  }
  private index(x: number, y: number, z: number): number {
    if (x < this.x0 || x >= this.x1 || z < this.z0 || z >= this.z1) throw new Error(`read outside the window at ${x},${y},${z}`);
    return y < this.yLo || y >= this.yLo + this.H ? -1 : ((y - this.yLo) * this.W + (z - this.z0)) * this.W + (x - this.x0);
  }
  block(x: number, y: number, z: number): number {
    const i = this.index(x, y, z);
    return i >= 0 ? this.blocks[i]! : y < this.yLo ? STONE : AIR;
  }
  fluid(x: number, y: number, z: number): number { const i = this.index(x, y, z); return i >= 0 ? this.fluids[i]! : NO_FLUID; }
  cave(x: number, y: number, z: number): number { const i = this.index(x, y, z); return i >= 0 ? this.caves[i]! : 0; }
  setBlock(x: number, y: number, z: number, state: number): this { this.blocks[this.index(x, y, z)] = state; return this; }
  setFluid(x: number, y: number, z: number, byte: number): this { this.blocks[this.index(x, y, z)] = AIR; this.fluids[this.index(x, y, z)] = byte; return this; }
  setCave(x: number, y: number, z: number, byte: number): this { this.caves[this.index(x, y, z)] = byte; return this; }
  /** The packed key of (x, y, z), as `settleWindow`'s seeds. */
  key(x: number, y: number, z: number): number { return ((y - MIN_Y) * this.W + (z - this.z0)) * this.W + (x - this.x0); }
  /** Every proto fluid voxel of the band, packed as `settleWindow`'s seeds. */
  seeds(): Int32Array {
    const out: number[] = [];
    for (let y = this.yLo; y < this.yLo + this.H; y++) {
      for (let z = this.z0; z < this.z1; z++) {
        for (let x = this.x0; x < this.x1; x++) if (this.fluid(x, y, z) !== NO_FLUID) out.push(this.key(x, y, z));
      }
    }
    return Int32Array.from(out);
  }
}

/** A stone plane (y ≤ 0) under air, the window centred on the origin. */
export const planeWorld = (): ProtoWorld => new ProtoWorld(-16, -16, 32, -4, 24, (y) => (y <= 0 ? STONE : AIR));
/** Solid stone everywhere: the test carves its passages. */
export const rockWorld = (x0 = -16): ProtoWorld => new ProtoWorld(x0, -16, 32, -4, 24, () => STONE);

/**
 * A staircase corridor along +x at z = 0 in solid rock (one block down every 2 blocks): the fluid's row at x is
 * y = 12 − ⌊x/2⌋ (x ≥ 0), with air above it up to y 13; a source of `byte` at (0, 12, 0), stone west of it.
 */
export function staircaseWorld(byte: number): ProtoWorld {
  const w = rockWorld(-4);
  for (let x = 0; x < 28; x++) for (let y = 12 - (x >> 1); y <= 13; y++) w.setBlock(x, y, 0, AIR);
  return w.setFluid(0, 12, 0, byte);
}

/**
 * A random window 32 × 48 × 32 (y 0 … 47): stone up to a stepped height with random holes, water and lava sources on
 * random air voxels (some in pairs two apart, for the new-source rule), and abyss nibbles on some air voxels. With
 * `lava: false` (SP7c's water-only windows, the SP7c plan, Task 11) the default window is built and then its lava
 * voxels are cleared to air without fluid, so every other voxel is the default's; `water: false` (SP7e's lava-only
 * windows) does the same with its water.
 */
export function randomProtoWorld(seed: number, o: { lava?: boolean; water?: boolean } = {}): ProtoWorld {
  const rng = new Xoshiro128(seed);
  const w = new ProtoWorld(100, -40, 32, 0, 48, () => AIR);
  const heights = new Int32Array(64);
  for (let i = 0; i < 64; i++) heights[i] = 8 + rng.nextInt(24);
  for (let z = -40; z < -8; z++) {
    for (let x = 100; x < 132; x++) {
      const h = heights[((z + 40) >> 2) * 8 + ((x - 100) >> 2)]!;
      for (let y = 0; y < h; y++) if (rng.nextInt(100) >= 14 || y === 0) w.setBlock(x, y, z, STONE);
    }
  }
  const air = (): [number, number, number] => {
    for (;;) {
      const x = 100 + rng.nextInt(32);
      const y = 1 + rng.nextInt(40);
      const z = -40 + rng.nextInt(32);
      if (w.block(x, y, z) === AIR && w.fluid(x, y, z) === NO_FLUID) return [x, y, z];
    }
  };
  for (let i = 0; i < 300; i++) { const [x, y, z] = air(); w.setCave(x, y, z, ABYSS_CAVE); }
  for (let i = 0; i < 14; i++) { const [x, y, z] = air(); w.setFluid(x, y, z, WATER_SOURCE); }
  for (let i = 0; i < 5; i++) { const [x, y, z] = air(); w.setFluid(x, y, z, LAVA_SOURCE); }
  for (let i = 0; i < 6; i++) {
    const [x, y, z] = air();
    if (x + 2 < 132 && w.block(x + 2, y, z) === AIR) w.setFluid(x, y, z, WATER_SOURCE).setFluid(x + 2, y, z, WATER_SOURCE);
  }
  if (o.lava === false) for (let i = 0; i < w.fluids.length; i++) if (w.fluids[i] === LAVA_SOURCE) w.fluids[i] = NO_FLUID;
  if (o.water === false) for (let i = 0; i < w.fluids.length; i++) if (w.fluids[i] === WATER_SOURCE) w.fluids[i] = NO_FLUID;
  return w;
}
