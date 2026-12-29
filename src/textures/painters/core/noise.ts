/** The painters' chance: seeds, streams and a value noise that repeats with the tile (SP8a spec §4.4). */
import { fnv1a32, hash3 } from '../../../core/hash';
import { Xoshiro128 } from '../../../core/rng';

const FNV = fnv1a32;
const HASH = hash3;
const Stream = Xoshiro128;

/** The seed a text names. */
export function seedOf(text: string): number {
  return FNV(text);
}

/** [0, 1), a pure hash of its arguments. */
export function unit(a: number, b: number, c = 0): number {
  return HASH(a, b, 0, c) / 4294967296;
}

/** A stream of numbers in [0, 1). */
export function stream(seed: number): () => number {
  const rng = new Stream(seed);
  return () => rng.nextFloat();
}

/** Value noise, −1 … 1, on a lattice of `cx` × `cy` cells a tile; repeats every 32 pixels both ways. */
export function tileNoise(x: number, y: number, cx: number, cy: number, seed: number): number {
  const fx = (x / 32 - Math.floor(x / 32)) * cx, fy = (y / 32 - Math.floor(y / 32)) * cy;
  const i = Math.floor(fx), j = Math.floor(fy);
  const tx = fx - i, ty = fy - j;
  const u = tx * tx * (3 - 2 * tx), v = ty * ty * (3 - 2 * ty);
  const i0 = i % cx, i1 = (i + 1) % cx, j0 = j % cy, j1 = (j + 1) % cy;
  const top = unit(i0, j0, seed) * (1 - u) + unit(i1, j0, seed) * u;
  const low = unit(i0, j1, seed) * (1 - u) + unit(i1, j1, seed) * u;
  return 2 * (top * (1 - v) + low * v) - 1;
}
