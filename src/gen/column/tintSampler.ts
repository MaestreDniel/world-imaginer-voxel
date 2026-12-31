/**
 * D's tint sampler (SP8a spec §4.5): T and H of every block column of a chunk column as bytes, for aux A's `tintTH`.
 * It samples T and H alone (4 of the climate's 12 noises, `sampleTH`) at the column's 5 × 5 quart corners and reads them
 * bilinearly in `readField`'s order, so each byte is the column sample's own; the edge corners are the neighbour
 * column's, so the values run on across the border. It never reads `ctx.columns`: D runs without a column sample, and a
 * cache warm in the bench and cold in the game would hide its cost. D's ice (SP8b1 spec §4.4) reads the same T as a double.
 */
import { climateByte } from '../../core/climateByte';
import type { GenContext } from '../context';
import { sampleTH, type ClimateTH } from './climate';

const BYTE = climateByte;
const SAMPLE_TH = sampleTH;

/** Corners per side, and the 5 × 5 samples of the run, row-major (z, then x). */
const SIDE = 5;
const T = new Float64Array(SIDE * SIDE);
const H = new Float64Array(SIDE * SIDE);
const TH: ClimateTH = { T: 0, H: 0 };

/** The field at cell corner `k` and fractions (fx, fz): `readField`'s lerp, x first. */
function lerp2(a: Float64Array, k: number, fx: number, fz: number): number {
  const v00 = a[k]!;
  const v01 = a[k + SIDE]!;
  const top = v00 + (a[k + 1]! - v00) * fx;
  const bottom = v01 + (a[k + SIDE + 1]! - v01) * fx;
  return top + (bottom - top) * fz;
}

/**
 * Writes column (cx, cz)'s 768 tint bytes into `out`: [T, H, 0] at 3 × (16 lz + lx). With `temperature` (256 doubles), T of
 * each block column too, at 16 lz + lx, before any height term.
 */
export function writeTint(ctx: GenContext, cx: number, cz: number, out: Uint8Array, temperature: Float64Array | null = null): void {
  for (let j = 0; j < SIDE; j++) {
    for (let i = 0; i < SIDE; i++) {
      SAMPLE_TH(ctx, 16 * cx + 4 * i, 16 * cz + 4 * j, TH);
      T[j * SIDE + i] = TH.T;
      H[j * SIDE + i] = TH.H;
    }
  }
  let o = 0;
  for (let lz = 0; lz < 16; lz++) {
    const row = (lz >> 2) * SIDE;
    const fz = (lz & 3) / 4;
    for (let lx = 0; lx < 16; lx++) {
      const k = row + (lx >> 2);
      const fx = (lx & 3) / 4;
      const t = lerp2(T, k, fx, fz);
      if (temperature !== null) temperature[(lz << 4) | lx] = t;
      out[o++] = BYTE(t);
      out[o++] = BYTE(lerp2(H, k, fx, fz));
      out[o++] = 0;
    }
  }
}
