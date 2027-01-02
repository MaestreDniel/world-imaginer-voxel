/**
 * How often the ambience sounds (SP8c1 spec §5.6): a stretch of sound, a fade out, a silence, a fade in, and again. Pure,
 * on the time it is given, no allocation. It works on the director's scene, which is filled afresh each frame: the
 * weights alone, and `wanted` once the setting has silenced them for good.
 *
 * A place entered in a silence or a fade out is heard: it starts a new stretch. In a stretch of sound the director
 * crosses the places, and the turns go on.
 */
import { UNITS, type UnitId } from '../keys';
import type { Rand, Scene } from '../types';

/** How often the ambience sounds. */
export type AmbienceTurns = 'always' | 'frequent' | 'standard' | 'never';

/** Seconds of sound and of silence, drawn anew each time, evenly. */
export const TURNS: Readonly<Record<'frequent' | 'standard', { readonly on: readonly [number, number]; readonly off: readonly [number, number] }>> = {
  frequent: { on: [120, 180], off: [30, 60] },
  standard: { on: [60, 120], off: [120, 180] },
};

export interface Turns {
  /** Once a frame, after the director: multiplies the scene's weights by the turn's gain, in place. */
  step(scene: Scene, dt: number, jumped: boolean): void;
  set(often: AmbienceTurns): void;
}

/** Seconds of a whole fade; one that starts half way takes its part. */
const FADE_OUT_S = 8;
const FADE_IN_S = 5;
/** Seconds on end in another place until it counts as entered. */
const ENTER_S = 2;

const SOUND = 0, FADE_OUT = 1, SILENCE = 2, FADE_IN = 3;

const unitOf = (u: UnitId): number => UNITS.indexOf(u);
const FOREST = unitOf('forest');
const FOREST_NIGHT = unitOf('forest-night');
/** It is over the land, and no place of its own. */
const RIVER = unitOf('river');
const NO_PLACE = -1;

/** The place of a scene: its strongest unit, the forest and its night being one with the power of both. */
function placeOf(w: Float32Array): number {
  let at = NO_PLACE;
  let most = 0;
  for (let u = 0; u < w.length; u++) {
    if (u === RIVER || u === FOREST_NIGHT) continue;
    let power = w[u]! * w[u]!;
    if (u === FOREST) power += w[FOREST_NIGHT]! * w[FOREST_NIGHT]!;
    if (power > most) {
      most = power;
      at = u;
    }
  }
  return at;
}

// The numbers with a fraction, in an array: a closure's own would be boxed at each write.
/** Seconds left of a stretch of sound or silence; how far in the sound is, 0…1, before its curve; seconds in `other`; of this step. */
const LEFT = 0, IN = 1, OTHER_S = 2, DT = 3;

/** Rand as `createRand` gives it. */
export function createTurns(rand: Rand, often: AmbienceTurns): Turns {
  const now = new Float64Array(4);
  let setting = often;
  let state = SOUND;
  /** The place the player is in, and another one that is not entered yet. */
  let place = NO_PLACE;
  let other = NO_PLACE;

  /** A stretch of sound or of silence begins. */
  function begin(to: typeof SOUND | typeof SILENCE): void {
    state = to;
    now[IN] = to === SOUND ? 1 : 0;
    if (setting === 'always' || setting === 'never') {
      now[LEFT] = Infinity;
      return;
    }
    const span = to === SOUND ? TURNS[setting].on : TURNS[setting].off;
    now[LEFT] = rand.range(span[0], span[1]);
  }

  /** Whether another place has just been entered. Followed in every state, so that a silence knows where it began. */
  function entered(w: Float32Array): boolean {
    const at = placeOf(w);
    if (at !== other) now[OTHER_S] = 0;
    other = at === place ? NO_PLACE : at;
    if (other === NO_PLACE) return false;
    now[OTHER_S]! += now[DT]!;
    if (now[OTHER_S]! < ENTER_S) return false;
    place = other;
    other = NO_PLACE;
    return true;
  }

  function advance(): void {
    if (state === SOUND || state === SILENCE) {
      now[LEFT]! -= now[DT]!;
      if (now[LEFT]! <= 0) state = state === SOUND ? FADE_OUT : FADE_IN;
    } else if (state === FADE_OUT) {
      now[IN]! -= now[DT]! / FADE_OUT_S;
      if (now[IN]! <= 0) begin(SILENCE);
    } else {
      now[IN]! += now[DT]! / FADE_IN_S;
      if (now[IN]! >= 1) begin(SOUND);
    }
  }

  function turn({ weight, wanted }: Scene, jumped: boolean): void {
    const enters = entered(weight) || jumped;
    if (enters && setting !== 'never' && (state === SILENCE || state === FADE_OUT)) state = FADE_IN;
    advance();
    if (state === SILENCE) {
      weight.fill(0);
      if (setting === 'never') wanted.fill(0);
    } else if (state !== SOUND) {
      // Flat at both ends, so that neither is heard as a corner; 1.5 times a straight line's slope at the most.
      const x = now[IN]!;
      const gain = x * x * (3 - 2 * x);
      for (let u = 0; u < weight.length; u++) weight[u]! *= gain;
    }
  }

  begin(often === 'never' ? SILENCE : SOUND);

  return {
    // No more than this, so that it is compiled into its caller: the seconds of a call to it would be boxed each frame.
    step(scene, dt, jumped) {
      now[DT] = dt > 0 ? dt : 0; // NaN too
      turn(scene, jumped);
    },
    set(to) {
      if (to === setting) return;
      const from = setting;
      setting = to;
      // A fade that is at its end already, from a silence or a sound, begins the new stretch at the next step.
      if (to === 'never') {
        state = FADE_OUT;
      } else if (to === 'always' || from === 'never') {
        state = FADE_IN;
      } else if (from === 'always') {
        if (state === SOUND) begin(SOUND);
      } else if (state === SOUND || state === SILENCE) {
        now[LEFT] = Math.min(now[LEFT]!, TURNS[to][state === SOUND ? 'on' : 'off'][1]);
      }
    },
  };
}
