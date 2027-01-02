/**
 * How the beds' levels move (SP8c1 spec §5.3): drifts, the furnace's press, the mountain's spells of wind and the coast's
 * waves. Each is pure in the audio clock's `t`: what is random is drawn when the mover is made.
 */
import { detCos, detExp, detPow, detSin } from '../../core/detMath';
import type { BedSpec, Movement, PlaceSpec, Rand, Span } from '../types';

/** dB: the high wind is the mountain's `wind0` at this gain, with no mover. */
export const SKY_DB = 6;

export interface Mover {
  /** The bed's gain at `t`, a factor of at most 1; side 0 is the left voice, 1 the right. */
  gain(bed: number, side: 0 | 1, t: number): number;
  /** The bed's pitch at `t`, a factor: the horn's moves, the others' is 1. */
  pitch(bed: number, t: number): number;
}

type Curve = (t: number) => number;
type Part<K extends 'spell' | 'wave'> = Extract<Movement, { kind: K }>['part'];

const TAU = 2 * Math.PI;
/** dB to a factor. `synth/kit.ts` has the same, but the page's bundle may not hold `synth/`. */
const factor = (d: number): number => detExp(d * 0.11512925464970229);
const ONE: Curve = () => 1;

const SINES = 5;
/** 0…1: five sines whose speeds, spread over `hz`, have nothing in common; the slow ones weigh more. */
function slowCurve(r: Rand, [a, b]: Span): Curve {
  const hz = new Float64Array(SINES);
  const phase = new Float64Array(SINES);
  const weight = new Float64Array(SINES);
  let weights = 0;
  for (let i = 0; i < SINES; i++) {
    hz[i] = a * detPow(b / a, (i + r()) / SINES);
    phase[i] = r();
    weight[i] = 1 / Math.sqrt(hz[i]!);
    weights += weight[i]!;
  }
  return (t) => {
    let sum = 0;
    for (let i = 0; i < SINES; i++) {
      const turns = hz[i]! * t + phase[i]!;
      sum += weight[i]! * detSin(TAU * (turns - Math.floor(turns)));
    }
    return 0.5 + 0.5 * Math.max(-1, Math.min(1, (1.5 * sum) / weights));
  };
}

/** Starts that come round after their last stretch. */
interface Lap { readonly starts: Float64Array; readonly period: number }

function lapOf(stretches: readonly number[]): Lap {
  const starts = new Float64Array(stretches.length);
  let period = 0;
  stretches.forEach((s, i) => {
    starts[i] = period;
    period += s;
  });
  return { starts, period };
}

const inLap = (lap: Lap, t: number): number => t - lap.period * Math.floor(t / lap.period);

/** The last start at or before `x`, a time within the lap. */
function startBefore({ starts }: Lap, x: number): number {
  let low = 0;
  let high = starts.length - 1;
  while (low < high) {
    const mid = (low + high + 1) >> 1;
    if (starts[mid]! <= x) low = mid;
    else high = mid - 1;
  }
  return low;
}

/** A colour's share as the driver `v`, 0…1, goes through the three loops at 0, 0.5 and 1: they cross with equal power. */
const share = (v: number, at: number): number => detCos((Math.min(1, Math.abs(2 * v - 2 * at)) * Math.PI) / 2);

/** A round of the mountain: strong wind, then calm. Seconds and strength; the last point is the next round's first. */
const SPELL = [[0, 0.35], [3, 1], [11, 1], [17.5, 0], [24.2, 0], [32, 1], [37, 1], [40, 0.35]] as const;
const ROUNDS = 64;
const WIND_DB = 20;

/** The wind's strength, 0…1. */
function spellCurve(r: Rand): Curve {
  const points = SPELL.length - 1;
  const lap = lapOf(Array.from({ length: ROUNDS * points }, (_, i) =>
    (SPELL[(i % points) + 1]![0] - SPELL[i % points]![0]) * r.range(0.8, 1.25)));
  const storm = slowCurve(r.fork('storm'), [0.045, 0.55]);
  const rest = slowCurve(r.fork('rest'), [0.075, 0.15]);
  return (t) => {
    const x = inLap(lap, t);
    const i = startBefore(lap, x);
    const start = lap.starts[i]!;
    const end = i + 1 < lap.starts.length ? lap.starts[i + 1]! : lap.period;
    const a = SPELL[i % points]![1];
    const b = SPELL[(i % points) + 1]![1];
    const e = a + ((b - a) * (x - start)) / (end - start);
    return e * (0.5 + 0.5 * detPow(storm(t), 1.1)) + (1 - e) * 0.26 * rest(t);
  };
}

const WAVES = 256;
const RISE_S = 2.6;
const FALL_S = 4.6;
/** The foam starts this long before the crest, is up after `FOAM_RISE_S` and gone after `FOAM_S`. */
const FOAM_LEAD_S = 0.5;
const FOAM_RISE_S = 1.1;
const FOAM_S = 6.1;

/** Up in a line to 1 in `rise` seconds and down to 0 at `end`; 0 outside. */
function hump(x: number, rise: number, end: number): number {
  if (x <= 0 || x >= end) return 0;
  return x < rise ? x / rise : (end - x) / (end - rise);
}

/** What the coast's layers follow, 0…1: the swell of the waves and the foam on their crests. */
interface Sea { readonly swell: Curve; readonly foam: Curve }

function seaOf(r: Rand): Sea {
  const lap = lapOf(Array.from({ length: WAVES }, () => r.range(6.8, 7.5)));
  const strength = Float64Array.from({ length: WAVES }, () => r.range(0.75, 1));
  const swellOf = (wave: number, x: number): number => detPow(strength[wave]! * hump(x, RISE_S, RISE_S + FALL_S), 1.5);
  const foamOf = (wave: number, x: number): number => {
    const u = hump(x - RISE_S + FOAM_LEAD_S, FOAM_RISE_S, FOAM_S);
    return strength[wave]! * u * u;
  };
  /** The wave that has come and the one before it: an older one is over. */
  const both = (of: (wave: number, x: number) => number): Curve => (t) => {
    const x = inLap(lap, t);
    const wave = startBefore(lap, x);
    const before = wave === 0 ? WAVES - 1 : wave - 1;
    const since = x - lap.starts[wave]!;
    const apart = wave === 0 ? lap.period - lap.starts[before]! : lap.starts[wave]! - lap.starts[before]!;
    return Math.min(1, of(wave, since) + of(before, since + apart));
  };
  return { swell: both(swellOf), foam: both(foamOf) };
}

function windGain(part: Part<'spell'>, at: number, strength: Curve): Curve {
  if (part === 'horn') return (t) => 0.03 + 0.97 * detPow(strength(t), 1.2);
  return (t) => {
    const g = strength(t);
    return share(g, at) * factor(WIND_DB * (g - 1));
  };
}

function seaGain(part: Part<'wave'>, at: number, { swell, foam }: Sea): Curve {
  if (part === 'foam') return (t) => Math.min(1, foam(t) + 0.03);
  if (part === 'wash') return (t) => 0.15 + 0.85 * (1 - swell(t));
  return (t) => {
    const e = swell(t);
    return share(e, at) * (0.09 + 0.91 * e);
  };
}

/** The movements of a place's beds, by their index. */
export function createMover(spec: PlaceSpec, r: Rand): Mover {
  /** One press, one wind and one sea for all the layers that follow them. */
  let press: Curve | undefined;
  let wind: Curve | undefined;
  let sea: Sea | undefined;
  const sides = ({ layer, movement: m, depth }: BedSpec): readonly [Curve, Curve] => {
    const swing = (s: Curve): Curve => (t) => factor(depth * (s(t) - 1));
    const same = (c: Curve): readonly [Curve, Curve] => [c, c];
    switch (m.kind) {
      case 'still': return same(ONE);
      case 'drift': {
        const own = r.fork(layer);
        const left = swing(slowCurve(own.fork('0'), m.hz));
        return m.apart ? [left, swing(slowCurve(own.fork('1'), m.hz))] : same(left);
      }
      case 'press': return same(swing(press ??= slowCurve(r.fork('press'), m.hz)));
      case 'spell': return same(windGain(m.part, m.at, wind ??= spellCurve(r.fork('spell'))));
      case 'wave': return same(seaGain(m.part, m.at, sea ??= seaOf(r.fork('wave'))));
    }
  };
  const gains = spec.beds.map(sides);
  const pitches = spec.beds.map(({ movement: m }): Curve => {
    if (m.kind !== 'spell' || m.part !== 'horn') return ONE;
    const strength = wind!;
    return (t) => detPow(1.35, strength(t));
  });
  return {
    gain: (bed, side, t) => gains[bed]![side](t),
    pitch: (bed, t) => pitches[bed]!(t),
  };
}
