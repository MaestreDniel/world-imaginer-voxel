/** The sheet a variant is drawn on: 32 × 32 palette indices, their seeds, and the quarter turns (SP8a spec §4.4). */
import { detSmoothstep } from '../../../core/detMath';
import { seedOf, tileNoise } from './noise';

const SMOOTHSTEP = detSmoothstep;
const SEED = seedOf;
const NOISE = tileNoise;

/** A tile's side in pixels. */
export const N = 32;
const LAST = N - 1;
/** From this many pixels inside the edge, a variant's noise is its own. */
const RIM = 9;

export interface Sheet {
  /** N × N palette indices. */
  readonly px: Uint8Array;
  /** The seed of all variants. */
  readonly shared: number;
  /** The seed of this one. */
  readonly own: number;
  readonly variant: number;
  /** Coordinates wrap, here and in `set`. */
  get(x: number, y: number): number;
  set(x: number, y: number, v: number): void;
  /** Sets every pixel to what `fn` gives; undefined keeps it. */
  each(fn: (x: number, y: number) => number | undefined): void;
  /**
   * Noise shared at the edges and own inside, so any variant meets any other. 'turn' (default) also survives quarter
   * turns, 'all' does not, 'x' shares left and right only.
   */
  field(x: number, y: number, cx: number, cy: number, salt: number, mode?: 'turn' | 'all' | 'x'): number;
}

/** A new sheet, all 0. `drawing` picks another drawing of the same tile. */
export function sheet(tile: string, variant: number, drawing = 0): Sheet {
  const px = new Uint8Array(N * N);
  const shared = SEED(`${tile}#${drawing}`);
  const own = SEED(`${tile}#${drawing}/${variant}`);
  return {
    px, shared, own, variant,
    get: (x, y) => px[(y & LAST) * N + (x & LAST)]!,
    set: (x, y, v) => { px[(y & LAST) * N + (x & LAST)] = v; },
    each: (fn) => {
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        const v = fn(x, y);
        if (v !== undefined) px[y * N + x] = v;
      }
    },
    field: (x, y, cx, cy, salt, mode = 'turn') => {
      const w = SMOOTHSTEP(0, RIM, mode === 'x' ? Math.min(x, LAST - x) : edgeDistance(x, y)); // 0 on the rim
      const mine = NOISE(x, y, cx, cy, own + salt);
      if (w === 1) return mine;
      let common = 0;
      if (mode === 'turn') {
        // The sum over the four turns looks the same after each.
        for (let q = 0; q < 4; q++) {
          const [a, b] = turnPoint(x, y, q);
          common += NOISE(a, b, cx, cy, shared + salt);
        }
        common *= 0.55;
      } else common = NOISE(x, y, cx, cy, shared + salt);
      return 0.9 * (common * (1 - w) + mine * w) / Math.sqrt(w * w + (1 - w) * (1 - w)); // keeps the contrast even
    },
  };
}

/** How many pixels (x, y) lies inside the nearest edge; 0 on the outer ring. */
export function edgeDistance(x: number, y: number): number {
  return Math.min(x, y, LAST - x, LAST - y);
}

/** (x, y) after `q` quarter turns, clockwise as seen: each takes (x, y) to (31 − y, x). */
export function turnPoint(x: number, y: number, q: number): [number, number] {
  for (let i = q & 3; i > 0; i--) [x, y] = [LAST - y, x];
  return [x, y];
}

/** An RGBA tile after `q` quarter turns, clockwise as seen. */
export function turnTile(rgba: Uint8Array, q: number): Uint8Array {
  const out = new Uint8Array(rgba.length);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const [a, b] = turnPoint(x, y, q);
    const from = 4 * (y * N + x), to = 4 * (b * N + a);
    for (let c = 0; c < 4; c++) out[to + c] = rgba[from + c]!;
  }
  return out;
}
