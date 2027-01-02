/** When the loose sounds come, and how each sounds (SP8c1 spec §5.3): no beat, no pile, never a variant twice running. */
import { detExp, detLog } from '../../core/detMath';
import type { LooseSpec, Rand, Span } from '../types';

/** One sound to play. */
export interface Shot {
  readonly layer: string;
  readonly variant: number;
  /** On the audio clock. */
  readonly at: number;
  /** A factor. */
  readonly pitch: number;
  /** On top of the layer's level. */
  readonly db: number;
  /** −1 left … 1 right. */
  readonly pan: number;
}

export interface Moments {
  /**
   * The next event: one sound, or a run of them. `at` rises within a run, and from one event's first sound to the next
   * one's; a long run may still be playing when the next event starts.
   */
  next(): readonly Shot[];
}

const PITCH: Span = [0.94, 1.06];
/** No gap is longer than this many mean ones. */
const LONGEST = 3;
/** A gap this near the one before, as a part of it, would be heard as a beat. */
const BEAT = 0.15;

/** The θ of an exponential wait that, cut at `longest`, lasts `mean` on average. */
function waitScale(mean: number, longest: number): number {
  let low = 0;
  let high = longest;
  for (let i = 0; i < 60; i++) {
    const mid = (low + high) / 2;
    if (mid - longest / (detExp(longest / mid) - 1) < mean) low = mid;
    else high = mid;
  }
  return (low + high) / 2;
}

/** The moments of a loose sound from `from` on. `perMinute` counts events, a run being one. */
export function createMoments(l: LooseSpec, r: Rand, from: number): Moments {
  const mean = 60 / l.perMinute;
  const longestWait = LONGEST * mean - l.minGap;
  const scale = waitScale(mean - l.minGap, longestWait);
  /** The part of an uncut exponential that lies before the cut. */
  const kept = 1 - detExp(-longestWait / scale);
  let at = from + mean * r();
  let gap = 0;
  let variant = -1;
  let endVariant = -1;

  const nextGap = (): number => {
    let g: number;
    do g = l.minGap - scale * detLog(1 - kept * r());
    while (gap > 0 && Math.abs(g / gap - 1) < BEAT);
    return g;
  };
  const other = (count: number, last: number): number => {
    let v: number;
    do v = r.int(0, count - 1);
    while (v === last && count > 1);
    return v;
  };
  const shot = (layer: string, v: number, when: number, db: number, pan: number): Shot =>
    ({ layer, variant: v, at: when, pitch: r.range(...PITCH), db, pan });

  return {
    next() {
      const pan = r.range(-l.pan, l.pan);
      const db = r.range(...l.vary);
      const shots: Shot[] = [];
      const own = (when: number, fall: number): void => {
        variant = other(l.variants, variant);
        shots.push(shot(l.layer, variant, when, db + fall, pan));
      };
      if (l.run === null) own(at, 0);
      else {
        const { count, gap: between, fall, end } = l.run;
        let when = at;
        for (let left = r.int(...count); left > 0; left--) {
          own(when, r.range(...fall));
          when += r.range(...between);
        }
        if (end && r.chance(end.chance)) {
          endVariant = other(end.variants, endVariant);
          shots.push(shot(end.layer, endVariant, when, db + end.db, pan));
        }
      }
      gap = nextGap();
      at += gap;
      return shots;
    },
  };
}
