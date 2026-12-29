/**
 * The byte form of a climate value (SP8a spec §4.5): T and H of aux A's `tintTH`, which the tint texture carries to the
 * shader. 1/120 a step from 0 at byte 128, so the climate points of the colour maps (tenths) are whole bytes and
 * [−1, 1] fits without clamping.
 */

/** The byte of a climate value: 128 + 120 v, rounded, clamped to 0 … 255. */
export function climateByte(v: number): number {
  return Math.min(255, Math.max(0, Math.round(128 + 120 * v)));
}

/** The climate value a byte stands for; `climateByte` gives the byte back. */
export function climateOfByte(b: number): number {
  return (b - 128) / 120;
}
