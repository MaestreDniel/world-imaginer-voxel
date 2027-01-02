/** The pieces a bed's voice plays one after another, so that its lap is not heard coming round (SP8c1 spec §5.3). */
import type { Rand } from '../types';

/** Seconds in which a piece gives way to the next: it sounds for `len` and then this. */
export const CROSS_S = 1.5;
const SHORTEST_S = 5;
const LONGEST_S = 9;

export interface Piece {
  /** On the audio clock. */
  readonly at: number;
  /** Where in the lap it starts, in seconds. */
  readonly from: number;
  /** From its start to the next one's. */
  readonly len: number;
}

/** The piece after `last`, where that one ends, or now if that is past; the first (`last` null) starts now. */
export function nextPiece(r: Rand, lap: number, last: Piece | null, now: number): Piece {
  const at = last === null ? now : Math.max(now, last.at + last.len);
  return { at, from: lap * r(), len: r.range(SHORTEST_S, LONGEST_S) };
}
