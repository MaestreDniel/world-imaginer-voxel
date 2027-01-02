/** The layers of the coast and the volcano (SP8c1 spec §4.2), ported from the trial. Their levels are the tables'. */
import { detCos, detExp, detLog, detPow, detTanh } from '../../../core/detMath';
import { soundSeed } from '../../keys';
import { createRand } from '../../rand';
import type { Rand, Rate } from '../../types';
import type { Recipe } from '../index';
import { db, kitAt, type Kit } from '../kit';
import { narrow } from '../layers';

const KIT = kitAt;
const DB = db;
const COS = detCos;
const EXP = detExp;
const LOG = detLog;
const POW = detPow;
const TANH = detTanh;
const RAND = createRand;
const SEED = soundSeed;
const NARROW = narrow;

const TAU = 6.283185307179586;
const LOOP = { loop: true } as const;

// ---- the coast

/**
 * One colour of the surf: pink noise from 200 Hz to `top`. Not brought to one loudness: pink noise has the same power at each
 * frequency whatever the rate, so the three differ as one filter at three places does.
 */
const surf = (rate: Rate, seconds: number, top: number): Recipe => (r) => {
  const k = KIT(rate);
  return { rate, channels: [k.lp(k.hp(k.pink(k.secs(seconds), r), 200, LOOP), top, LOOP)] };
};
const foam: Recipe = (r) => {
  const k = KIT(24000);
  return { rate: k.rate, channels: [k.toRms(k.lp(k.hp(k.pink(k.secs(3.5), r), 1800, LOOP), 5200, LOOP))] };
};
/** The open sea, far out. */
const hush: Recipe = (r) => {
  const k = KIT(12000);
  return { rate: k.rate, channels: [k.toRms(k.lp(k.hp(k.pink(k.secs(4.6), r), 260, LOOP), 1500, LOOP))] };
};
/** What the water leaves between two waves: a breath with a pitch. */
const wash: Recipe = (r) => {
  const k = KIT(12000), n = k.secs(5.8);
  const x = k.add([NARROW(k, n, r.fork('a'), 277, 12)], [NARROW(k, n, r.fork('b'), 415, 12), DB(-1)], [NARROW(k, n, r.fork('c'), 554, 12), DB(-4)],
    [NARROW(k, n, r.fork('d'), 831, 12), DB(-9)]);
  return { rate: k.rate, channels: [k.smear(x, [61, 83, 127], 0.7)] };
};

// ---- the furnace: how it trembles

/** Points a second of a curve that trembles. A curve is a lap. */
const CURVE_HZ = 400;
/** A lick rises and dies this many times slower than a small flame's: they melt into one another. */
const CALM = 1.9;
/** Hz: the trembling fades out above this. */
const QUICK = 3.5;

const meanOf = (c: Float64Array): number => c.reduce((a, v) => a + v, 0) / c.length;

/** `m` points at mean 0 and deviation 1: every speed from `low` to `high` Hz at once, the quick ones weaker. */
function tremble(m: number, r: Rand, low: number, high: number, tilt = 0.5, quick = Infinity): Float64Array {
  const c = new Float64Array(m), lap = m / CURVE_HZ;
  for (let k = Math.max(1, Math.round(low * lap)); k <= high * lap; k++) {
    const h = k / lap / quick, a = POW(k, -tilt) * Math.sqrt(-LOG(1 - r())) / (1 + h * h * h * h), from = TAU * r();
    for (let i = 0; i < m; i++) c[i] += a * COS(TAU * k * i / m + from);
  }
  const mean = meanOf(c), deviation = Math.sqrt(c.reduce((a, v) => a + (v - mean) * (v - mean), 0) / m);
  return c.map((v) => (v - mean) / deviation);
}
/** `m` points at mean 1: gas that catches and burns out, at random, about `rate` times a second. */
function licks(m: number, r: Rand, rate: number): Float64Array {
  const c = new Float64Array(m), lazy = tremble(m, r.fork('lazy'), 0.1, 1.2), lap = m / CURVE_HZ;
  for (let t = r() / rate; t < lap;) {
    const size = EXP(1.1 * (r() + r() + r() - 1.5)), up = r.range(0.018, 0.04) * CALM, tau = r.range(0.028, 0.07) * CALM, at = Math.floor(t * CURVE_HZ);
    for (let i = 0; i < CURVE_HZ * 0.7 * CALM; i++) {
      const u = i / CURVE_HZ;
      c[(at + i) % m] += size * (u < up ? 0.5 - 0.5 * COS(Math.PI * u / up) : EXP((up - u) / tau));
    }
    t -= LOG(1 - r()) / (rate * EXP(0.45 * lazy[Math.min(m - 1, at)]));
  }
  const mean = meanOf(c);
  return c.map((v) => v / mean);
}
/** The mean of each point of a lap and those up to `w` from it. */
function around(c: Float64Array, w: number): Float64Array {
  const m = c.length, y = new Float64Array(m);
  let sum = 0;
  for (let i = -w; i <= w; i++) sum += c[(i + m) % m];
  for (let i = 0; i < m; i++) {
    y[i] = sum / (2 * w + 1);
    sum += c[(i + w + 1) % m] - c[(i - w + m) % m];
  }
  return y;
}
/** Takes `part` (0…1) of the wander slower than `seconds` out of a lap: low noise booms by itself, as wind and thunder do. */
function steady(k: Kit, x: Float32Array, m: number, seconds: number, part: number): Float32Array {
  const n = x.length, power = new Float64Array(m);
  for (let i = 0; i < m; i++) {
    let sum = 1e-12;
    for (let j = Math.floor(i * n / m), end = Math.floor((i + 1) * n / m); j < end; j++) sum += x[j] * x[j];
    power[i] = sum;
  }
  const w = Math.round(seconds * CURVE_HZ / 2), slow = around(around(power, w), w), mean = meanOf(slow);
  return k.gain(x, k.draw(slow.map((v) => POW(v / mean, -part / 2)), m, n));
}
/** Rounds what stands more than `over` times over the mean level. */
function blunt(k: Kit, x: Float32Array, over: number): Float32Array {
  const c = over * k.rms(x), y = new Float32Array(x.length);
  for (let i = 0; i < y.length; i++) y[i] = c * TANH(x[i] / c);
  return y;
}

// ---- the furnace: its beds

/** The one lap of its deep layer and its roar, which tremble together: the same draws for both, whatever each one's seed. */
const ROAR_S = 6.5;
const ROAR_POINTS = ROAR_S * CURVE_HZ;
function shared(k: Kit, n: number): Float32Array {
  const c = tremble(ROAR_POINTS, RAND(SEED('ambient.volcano.deep', 0, 0)).fork('shared'), 1.6, 13, 0.6, QUICK);
  return k.draw(c.map((v) => DB(0.75 * 1.5 * v)), ROAR_POINTS, n);
}
/** Licks that leave `floor` of the sound between two of them. */
const lit = (k: Kit, n: number, r: Rand, rate: number, floor: number): Float32Array =>
  k.draw(licks(ROAR_POINTS, r, rate).map((v) => floor + (1 - floor) * v), ROAR_POINTS, n);

const deep: Recipe = (r) => {
  const k = KIT(12000), n = k.secs(ROAR_S), x = k.lp(k.hp(k.brown(n, r), 62, LOOP), 210, LOOP);
  const burning = k.gain(steady(k, x, ROAR_POINTS, 0.1, 0.75), lit(k, n, r.fork('e'), 4.6, 0.85));
  return { rate: k.rate, channels: [k.toRms(blunt(k, k.gain(steady(k, burning, ROAR_POINTS, 0.4, 0.85), shared(k, n)), 2.6))] };
};

/** Tongues of fire: the middle in Hz, licks a second, dB. No two share a speed or a colour. */
const TONGUES = [[190, 5.2, 0], [255, 6.1, 0], [330, 7.4, -1], [430, 8.3, -1.5], [560, 9.7, -5.5], [740, 11.5, -7.5]] as const;
const body: Recipe = (r) => {
  const k = KIT(12000), n = k.secs(ROAR_S), x = new Float32Array(n);
  TONGUES.forEach(([f, rate, level], i) => {
    const s = r.fork(`t${i}`), e = lit(k, n, s.fork('e'), rate, 0.65);
    // A bigger lick is a little brighter.
    const tongue = k.onePole(k.bp(k.pink(n, s), f, 0.62, LOOP), e.map((v) => f * (1.2 + 0.9 * Math.min(v, 2.5))), LOOP);
    k.place(x, k.toRms(k.gain(tongue, e)), 0, level);
  });
  return { rate: k.rate, channels: [k.toRms(blunt(k, k.gain(steady(k, k.hp(x, 105, LOOP), ROAR_POINTS, 0.4, 0.85), shared(k, n)), 3))] };
};

/** A dry tick of `f` Hz that falls to a third in `tau` seconds. */
function tick(k: Kit, r: Rand, f: number, tau: number): Float32Array {
  const n = Math.max(16, k.secs(tau * 7 + 0.004)), x = k.onePole(k.onePole(k.bp(k.white(n, r), f, 0.55), f * 2), 4200);
  return k.fade(k.unit(k.gain(x, k.decay(n, { attack: Math.min(0.0015, tau * 0.4), t60: tau * 6.9 }))), { in: 0.0004, out: 0.004 });
}

/** The dry hot air over the fire, and a faint grain in it: dust that burns. */
const breath: Recipe = (r) => {
  const seconds = 3.8, k = KIT(24000), n = k.secs(seconds), m = seconds * CURVE_HZ;
  const own = k.draw(tremble(m, r.fork('own'), 4, 24, 0.3, QUICK * 1.5).map((v) => DB(0.7 * v)), m, n);
  const hot = k.toRms(k.gain(k.onePole(k.onePole(k.hp(k.pink(n, r.fork('br')), 850, LOOP), 2400, LOOP), 4200, LOOP), own));
  const s = r.fork('grit'), bank = k.many(24, () => tick(k, s, s.log(800, 2400), s.range(0.0025, 0.007)));
  return { rate: k.rate, channels: [k.add([hot], [k.sow(n, s.fork('t'), bank, { rate: 4, level: [-16, 0] }), 0.35 * 0.25])] };
};

// ---- the furnace: its loose sounds

/** The mouth of the furnace: a few near bounces on rock, ms and dB, and nothing after them. It adds 0.1 s. */
const BOUNCES = [[6, -17], [11, -19], [19, -22], [31, -25], [47, -28]] as const;
function pit(k: Kit, x: Float32Array): Float32Array {
  const y = k.put(new Float32Array(x.length + k.secs(0.1)), x), back = k.onePole(x, 2000);
  for (const [ms, level] of BOUNCES) k.put(y, back, k.secs(ms / 1000), level);
  return y;
}

/** 0: a speck; 1: a knot of resin. */
const EMBERS = [0.05, 0.15, 0.25, 0.35, 0.5, 0.8, 0.1, 1] as const;
/** A crack: a dull push of gas with the snap, and at times a thin spray after it. */
const ember: Recipe = (r, variant) => {
  const k = KIT(24000), size = EMBERS[variant], y = new Float32Array(k.secs(0.5));
  k.put(y, tick(k, r, r.log(2600, 3600) * POW(0.46, size), 0.0016 + 0.005 * size));
  if (size > 0.3) k.put(y, tick(k, r, r.range(260, 420), 0.012 + 0.012 * size), k.secs(0.001), -9 + 6 * size);
  if (r.chance(0.25 + 0.5 * size)) for (let left = r.int(2, 3 + Math.round(5 * size)), t = 0.02; left > 0; left--) {
    t += -LOG(1 - r()) * 0.035 + 0.006;
    if (t < 0.48) k.put(y, tick(k, r, r.log(1500, 3800), r.range(0.001, 0.003)), k.secs(t), r.range(-22, -11) - 20 * t);
  }
  return { rate: k.rate, channels: [k.unit(pit(k, k.onePole(y, 7000 * EXP(-1.386 * 0.35))))] };
};

/** Bubbles of very thick lava, 0 small … 1 big; `fire`: the gas catches; `spit`: specks that crackle. */
const BUBBLES = [
  { size: 0.8, fire: 0, spit: 0.7 }, { size: 1, fire: 1, spit: 0 }, { size: 0.55, fire: 0, spit: 0 }, { size: 0.9, fire: 0, spit: 0 }, { size: 0.65, fire: 0.8, spit: 0.6 },
] as const;
const bubble: Recipe = (r, variant) => {
  const k = KIT(16000), { size, fire, spit } = BUBBLES[variant], y = new Float32Array(k.secs(1.9));
  const pitch = 1.75 * POW(0.5, size) * r.range(0.9, 1.12), open = 0.16 + 0.39 * size + r.range(0, 0.06);
  const shaped = (x: Float32Array, list: readonly (readonly [number, number])[]): Float32Array => k.gain(x, k.points(x.length, list));
  const put = (x: Float32Array, t: number, level: number): void => { k.put(y, k.unit(x), k.secs(t), level); };
  // The skin swells: a dull push that grows, and stops when it opens.
  put(shaped(k.hp(k.lp(k.bp(k.pink(k.secs(0.7), r), 210 * pitch, 0.7), 520 * pitch), 100), [[0, 0], [open * 0.55, 0.45], [open, 1], [open + 0.05, 0]]),
    0, -1 + 3 * (1 - size));
  // It opens in one to three uneven tears: noise through a body too damped to ring, and a mouth that opens and closes.
  const modes = [[1, 0.9, 6], [r.range(1.55, 1.9), 1, 6.5], [r.range(2.5, 3), 0.75, 6], [r.range(3.9, 4.8), 0.4, 5]].map(([ratio, a, q]) => {
    const f = 232 * pitch * ratio;
    return { f, a: a * r.range(0.7, 1.2), t60: 2.2 * q / f };
  });
  const push = new Float32Array(k.secs(0.7)), tears = size > 0.5 ? r.int(1, 3) : r.int(1, 2);
  for (let j = 0, t = 0; j < tears; j++) {
    const up = r.range(0.012, 0.02) + 0.014 * size, m = k.secs(0.3);
    k.put(push, k.gain(k.white(m, r), k.decay(m, { attack: up, t60: r.range(0.08, 0.13) + 0.12 * size })), k.secs(t), j === 0 ? 0 : r.range(-11, -4.5));
    t += r.range(0.03, 0.06) + 0.05 * size * r();
  }
  const wide = 0.03 + 0.03 * size;
  const mouth = k.points(push.length, [[0, 260 * pitch], [wide, 2000 * Math.sqrt(pitch)], [wide + 0.09 + 0.1 * size, 480 * pitch], [0.7, 350 * pitch]]);
  put(k.saturate(k.unit(k.onePole(k.lp(k.hp(k.modal(push, modes), 110), mouth), 3200)), 1.6), open, 0);
  // The hot gas: a dry breath that darkens.
  const long = r.range(0.16, 0.26) + 0.34 * size, m = k.secs(long * 2.2);
  const gas = k.onePole(k.onePole(k.hp(k.pink(m, r), 480), k.points(m, [[0, 1500], [0.03, 2800], [long, 1000], [long * 2.2, 700]])), 3600);
  put(shaped(gas, [[0, 0], [0.025 + 0.02 * size, 1], [long * 0.5, 0.42], [long * 1.2, 0.12], [long * 2.2, 0]]), open + wide * 0.7, -7 + r.range(-3, 3));
  if (fire > 0) {
    const e = new Float32Array(k.secs(1.1));
    for (let j = 0, t = 0; j < 3; j++) {
      const flame = k.points(k.secs(0.6), [[0, 0], [r.range(0.05, 0.09), 1], [r.range(0.28, 0.5), 0]]);
      k.put(e, flame, k.secs(t), -3.5 * j + r.range(-2, 1));
      t += r.range(0.11, 0.22);
    }
    const burning = k.gain(k.onePole(k.bp(k.pink(e.length, r), r.range(360, 480), 0.55), 1500), e);
    put(k.fade(burning, { out: 0.1 }), open + r.range(0.05, 0.1), -8 + 6 * (fire - 1));
  }
  if (spit > 0) for (let left = 2 + Math.round(2 * spit * r()), t = r.range(0.14, 0.26); left > 0 && t <= 1.2; left--) {
    k.put(y, tick(k, r, r.log(1100, 2800), r.range(0.002, 0.0055)), k.secs(open + t), -8 + r.range(-9, 0) + 6 * (spit - 1));
    t += 0.03 - LOG(1 - r()) * 0.09;
  }
  return { rate: k.rate, channels: [k.unit(pit(k, k.onePole(k.fade(y, { in: 0.01, out: 0.15 }), 7500 * EXP(-1.204 * 0.2))))] };
};

/** Their rows in `RECIPES`. */
export const SHORE_RECIPES = [
  ['ambient.coast.surf0', { variants: 1, make: surf(8000, 5.5, 380) }],
  ['ambient.coast.surf1', { variants: 1, make: surf(12000, 5, 850) }],
  ['ambient.coast.surf2', { variants: 1, make: surf(24000, 4.3, 1900) }],
  ['ambient.coast.foam', { variants: 1, make: foam }],
  ['ambient.coast.hush', { variants: 1, make: hush }],
  ['ambient.coast.wash', { variants: 1, make: wash }],
  ['ambient.volcano.deep', { variants: 1, make: deep }],
  ['ambient.volcano.body', { variants: 1, make: body }],
  ['ambient.volcano.breath', { variants: 1, make: breath }],
  ['ambient.volcano.ember', { variants: EMBERS.length, make: ember }],
  ['ambient.volcano.bubble', { variants: BUBBLES.length, make: bubble }],
] as const;
