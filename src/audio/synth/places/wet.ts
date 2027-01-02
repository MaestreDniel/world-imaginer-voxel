/** The layers of the jungle, the swamp and the river (SP8c1 spec §4.2), ported from the trial. Their levels are the tables'. */
import { detCos, detSin } from '../../../core/detMath';
import type { Rand, Span } from '../../types';
import type { Recipe } from '../index';
import { db, kitAt, type Kit } from '../kit';
import { air, bubble, leaves, pat, saw } from '../layers';

const SIN = detSin;
const COS = detCos;
const KIT = kitAt;
const DB = db;
const AIR = air;
const BUBBLE = bubble;
const LEAVES = leaves;
const PAT = pat;
const SAW = saw;

const LOOP = { loop: true } as const;

type Pair = [Float32Array, Float32Array];

/** Both sides at 0.1 rms, by one gain. */
function both(k: Kit, [a, b]: Pair): Pair {
  const l = k.rms(a), r = k.rms(b), g = 0.1 / Math.sqrt((l * l + r * r) / 2);
  return [k.gain(a, g), k.gain(b, g)];
}

/** At 0.1 rms, its tips pressed to `tips` dB over that: the engine has no limiter for a layer. */
const pressed = (k: Kit, x: Pair, tips: number): Pair => k.limitPair(both(k, x), { ceiling: tips - 20, loop: true });

/** What a place at `pan` gives each side, with equal power; −1 left, 1 right. */
const sidesOf = (pan: number): readonly [number, number] => [COS((pan + 1) * Math.PI / 4), SIN((pan + 1) * Math.PI / 4)];

/** A lap of bubbles, none twice, each at a place of its own up to `width` from the middle. */
function bubbles(k: Kit, n: number, r: Rand, make: (s: Rand) => Float32Array, { rate, amount, level, width }: {
  readonly rate: number; readonly amount?: Float32Array; readonly level: Span; readonly width: number;
}): Pair {
  const o: Pair = [new Float32Array(n), new Float32Array(n)], s = r.fork('grain');
  for (const t of k.moments(n, r, { rate, amount })) {
    const x = make(s), g = DB(r.range(level[0], level[1])), [left, right] = sidesOf(r.range(-width, width)), [a, b] = o;
    for (let i = 0, j = t; i < x.length; i++) {
      a[j] += x[i] * g * left;
      b[j] += x[i] * g * right;
      if (++j === n) j = 0;
    }
  }
  return o;
}

// ---- jungle

/** Damp wide air. */
const jungleDamp: Recipe = (r) => {
  const k = KIT(12000);
  return { rate: k.rate, channels: [AIR(k, k.secs(5.5), r.fork('damp'), { f: [380, 460], q: 0.6, top: 1300, cut: 180 })] };
};

/** Close, heavy, wet leaves. */
const jungleBig: Recipe = (r) => {
  const k = KIT(16000);
  return { rate: k.rate, channels: [LEAVES(k, k.secs(5), r.fork('big'), { f: [600, 1500], dur: [0.035, 0.1], rate: 110, under: -6, top: 2200 })] };
};

/** Thin ones over them. */
const jungleSmall: Recipe = (r) => {
  const k = KIT(48000);
  return { rate: k.rate, channels: [LEAVES(k, k.secs(4), r.fork('small'), { f: [1700, 3600], dur: [0.015, 0.045], rate: 110, under: -7, top: 3800 })] };
};

/** Three far insects, each with its own pitch and speed. */
const insects = (seconds: number, at: number): Recipe => (r) => {
  const k = KIT(24000), n = k.secs(seconds), x = new Float32Array(n);
  for (let i = 0; i < 3; i++) {
    const s = r.fork(`saw${at}${i}`);
    const one = SAW(k, n, s, { f: s.log(2700, 4700), q: s.range(7, 12), rate: s.log(13, 38), sharp: s.range(1.2, 2.4) });
    k.place(x, one, 0, s.range(-6, 0));
  }
  const y = k.lp(k.hp(x, 1500, LOOP), 4600, { q: 0.55, loop: true });
  return { rate: k.rate, channels: [k.toRms(k.add([y, 0.8], [k.smear(y), 0.6]))] };
};

/** Its tip pressed to `tips` dB over its rms, so that no drop pokes out as a knock. Under 8 or so it only turns all of it down. */
const blunt = (k: Kit, x: Float32Array, tips: number): Float32Array => k.limit(k.toRms(x), { ceiling: tips - 20, ms: 4 });

/** A drop on a leaf. */
const junglePat: Recipe = (r) => {
  const k = KIT(24000);
  return { rate: k.rate, channels: [blunt(k, PAT(k, r, r.log(560, 1250)), 9)] };
};

/** The last drop of a run, in a puddle. */
const junglePuddle: Recipe = (r) => {
  const k = KIT(24000);
  return { rate: k.rate, channels: [blunt(k, BUBBLE(k, r, r.log(430, 760), { ring: 0.06, top: 1700 }), 8)] };
};

// ---- swamp

/** Low air that hardly moves. */
const swampStill: Recipe = (r) => {
  const k = KIT(8000);
  return { rate: k.rate, channels: [AIR(k, k.secs(5), r.fork('s'), { f: [300, 350], q: 0.5, top: 900, cut: 110 })] };
};

/** Reeds that touch. */
const swampReeds: Recipe = (r) => {
  const k = KIT(16000);
  return { rate: k.rate, channels: [LEAVES(k, k.secs(5.3), r.fork('r'), { f: [1500, 3300], dur: [0.08, 0.2], rate: 50, q: 1.3, under: -5, top: 3600 })] };
};

/** Thick water around `f` Hz, at its place `pan`: it leans on the stems and lets go. */
const water = (seconds: number, f: number, pan: number, name: string): Recipe => (r) => {
  const k = KIT(12000), n = k.secs(seconds), s = r.fork(name), lean = k.drift(n, s, { from: 0.1, to: 0.32 });
  const band = k.onePole(k.bp(k.pink(n, s), lean.map((v) => f * (0.9 + 0.25 * v)), 1.3, LOOP), 1100, LOOP);
  const x = k.gain(band, k.dbs(lean, (v) => 4.5 * (v - 1))), [left, right] = sidesOf(pan);
  return { rate: k.rate, channels: both(k, [k.gain(x, left), k.gain(x, right)]) };
};

/** Small bubbles, now and then; half as many a lap as are heard, as two voices play it. */
const swampSmall: Recipe = (r) => {
  const k = KIT(16000), make = (s: Rand): Float32Array => BUBBLE(k, s, s.log(330, 700), { ring: s.range(0.04, 0.08), top: 1300, breath: 0.6 });
  const x = bubbles(k, k.secs(5.8), r.fork('sm'), make, { rate: 0.8, level: [-14, 0], width: 0.9 });
  return { rate: k.rate, channels: pressed(k, x, 25.3) }; // 15.5 dB over its loudness
};

/** A heavy bubble; its length is that of the longest. */
const swampBubble: Recipe = (r) => {
  const k = KIT(16000);
  const x = BUBBLE(k, r, r.log(160, 290), { ring: r.range(0.1, 0.17), top: 1000, push: [0.014, 0.034], breath: 0.5 });
  return { rate: k.rate, channels: [k.put(new Float32Array(k.secs(0.322)), x)] };
};

// ---- river

/** `u·x`, where `u` is 1 − cos ω: nothing at the bottom, 2 at half the rate. On the lap. */
function rim(x: Float32Array): Float32Array {
  const n = x.length, y = new Float32Array(n);
  for (let i = 0; i < n; i++) y[i] = x[i] - 0.5 * (x[i > 0 ? i - 1 : n - 1] + x[i + 1 < n ? i + 1 : 0]);
  return y;
}
/** `x·(1 + a·u + b·u²)`: gives back what the filters near half the rate and the straight line between samples take from 4 kHz up. */
function edge(k: Kit, x: Float32Array, a: number, b: number): Float32Array {
  const d = rim(x);
  return b === 0 ? k.add([x], [d, a]) : k.add([x], [d, a], [rim(d), b]);
}
/**
 * A slow curve brought to the mean 0.5 and the spread `sd`, kept in `low`…`high`, then laid on `lo`…`hi`, in place: in a
 * short lap the kit's 0…1 swings more, by how much depends on the draw.
 */
function calm(c: Float32Array, { sd, low, high, lo = 0, hi = 1 }: {
  readonly sd: number; readonly low: number; readonly high: number; readonly lo?: number; readonly hi?: number;
}): Float32Array {
  const n = c.length;
  let mean = 0, spread = 0;
  for (let i = 0; i < n; i++) mean += c[i];
  mean /= n;
  for (let i = 0; i < n; i++) spread += (c[i] - mean) * (c[i] - mean);
  const g = sd / Math.sqrt(spread / n);
  for (let i = 0; i < n; i++) c[i] = lo + (hi - lo) * Math.min(high, Math.max(low, 0.5 + g * (c[i] - mean)));
  return c;
}

/** The stream's colours: Hz, width of the band, side, dB. */
const COLOURS = [
  [330, 0.7, -0.5, -6.3], [520, 1.1, 0.4, -2.65], [780, 1.2, -0.7, -3.1], [1150, 1.2, 0.7, -5.9], [1700, 1.1, -0.2, -7.8], [2600, 0.8, 0.3, -11.5],
] as const;
/** What the last colour's band loses of its air near half the rate. */
const AIR_BACK = 0.17;

/** Running water: each colour has its own side and its own quick, small unrest. */
const riverRun: Recipe = (r) => {
  const k = KIT(24000), n = k.secs(4.9), left = new Float32Array(n), right = new Float32Array(n);
  const noise = [k.pink(n, r.fork('l')), k.pink(n, r.fork('r'))] as const;
  COLOURS.forEach(([f, q, side, level], at) => {
    const s = r.fork(String(at)), from = Math.floor(n * at / COLOURS.length);
    const unrest = calm(k.drift(n, s.fork('m'), { from: 0.5, to: 5 }), { sd: 0.22, low: -0.6, high: 1.05 });
    const gain = k.dbs(unrest, (v) => level + 15 * (v - 1));
    const centre = k.drift(n, s.fork('c'), { from: 0.3, to: 2, lo: f * 0.88, hi: f * 1.14, log: true });
    // Each colour begins elsewhere in the same noise.
    const [a, b] = noise.map((w) => {
      const x = new Float32Array(n);
      x.set(w.subarray(from));
      x.set(w.subarray(0, from), n - from);
      const y = k.toRms(k.bp(x, centre, q, LOOP));
      return at === COLOURS.length - 1 ? k.add([y], [rim(rim(x)), AIR_BACK]) : y;
    });
    const [l, h] = sidesOf(side * 0.5);
    for (let i = 0; i < n; i++) {
      left[i] += l * gain[i] * (0.8 * a[i] + 0.2 * b[i]);
      right[i] += h * gain[i] * (0.2 * a[i] + 0.8 * b[i]);
    }
  });
  const [a, b] = [left, right].map((x) => edge(k, k.onePole(k.hp(x, 190, LOOP), 4200, LOOP), 0.1, 0.25));
  return { rate: k.rate, channels: both(k, [a, b]) };
};

const edged = (k: Kit, [a, b]: Pair): Pair => [edge(k, a, 0.1, 0), edge(k, b, 0.1, 0)];
/** A bubble of the river, cut where it has fallen 65 dB. */
const riverBubble = (k: Kit, s: Rand, f: Span, ring: Span, top: number, push: Span): Float32Array => {
  const hz = s.log(f[0], f[1]), rings = s.range(ring[0], ring[1]);
  return BUBBLE(k, s, hz, { ring: rings, top, push, breath: 0.5, seconds: rings * 1.2 + 0.025 });
};

/** The many small bubbles that one hears as clear water. */
const riverSmall: Recipe = (r) => {
  const k = KIT(24000), n = k.secs(5);
  const amount = calm(k.drift(n, r.fork('a'), { from: 0.2, to: 1.5 }), { sd: 0.185, low: -0.4, high: 1, lo: 0.35 });
  const x = bubbles(k, n, r, (s) => riverBubble(k, s, [420, 1500], [0.025, 0.06], 2400, [0.004, 0.011]), { rate: 37.5, amount, level: [-11, 0], width: 0.85 });
  return { rate: k.rate, channels: pressed(k, edged(k, x), 17.1) }; // 13.5 dB over its loudness
};

/** A few deeper ones. */
const riverBig: Recipe = (r) => {
  const k = KIT(8000), n = k.secs(5.8);
  const x = bubbles(k, n, r, (s) => riverBubble(k, s, [230, 460], [0.06, 0.11], 1300, [0.008, 0.02]), { rate: 3, level: [-14, 0], width: 0.7 });
  return { rate: k.rate, channels: pressed(k, edged(k, x), 18.8) }; // 14.3 dB over its loudness
};

/** Their rows in `RECIPES`. */
export const WET_RECIPES = [
  ['ambient.jungle.damp', { variants: 1, make: jungleDamp }],
  ['ambient.jungle.big', { variants: 1, make: jungleBig }],
  ['ambient.jungle.small', { variants: 1, make: jungleSmall }],
  ['ambient.jungle.insect0', { variants: 1, make: insects(3.2, 0) }],
  ['ambient.jungle.insect1', { variants: 1, make: insects(3.7, 1) }],
  ['ambient.jungle.insect2', { variants: 1, make: insects(4.4, 2) }],
  ['ambient.jungle.pat', { variants: 8, make: junglePat }],
  ['ambient.jungle.puddle', { variants: 3, make: junglePuddle }],
  ['ambient.swamp.still', { variants: 1, make: swampStill }],
  ['ambient.swamp.reeds', { variants: 1, make: swampReeds }],
  ['ambient.swamp.water0', { variants: 1, make: water(5.5, 520, -0.6, 'w0') }],
  ['ambient.swamp.water1', { variants: 1, make: water(4.6, 680, 0.6, 'w1') }],
  ['ambient.swamp.small', { variants: 1, make: swampSmall }],
  ['ambient.swamp.bubble', { variants: 8, make: swampBubble }],
  ['ambient.river.run', { variants: 1, make: riverRun }],
  ['ambient.river.small', { variants: 1, make: riverSmall }],
  ['ambient.river.big', { variants: 1, make: riverBig }],
] as const;
