/** The layers of grass and trees (SP8c1 spec §4.2), ported from the trial. Their levels are the tables'. */
import { detPow, detSin } from '../../../core/detMath';
import type { Recipe } from '../index';
import { db, kitAt } from '../kit';
import { air, blades, crickets, hiss, leaves } from '../layers';

const KIT = kitAt;
const DB = db;
const POW = detPow;
const SIN = detSin;
const AIR = air;
const BLADES = blades;
const CRICKETS = crickets;
const HISS = hiss;
const LEAVES = leaves;

const LOOP = { loop: true } as const;

// ---- the meadow

/** Grass in the breeze: a hiss, and blades that touch. Open, never sharp. */
const grass: Recipe = (r) => {
  const k = KIT(48000), n = k.secs(4.7);
  const x = k.add([HISS(k, n, r.fork('h'), { f: [2100, 4100] }), DB(-21.5)], [BLADES(k, n, r.fork('b'), { f: [1900, 4100], dur: [0.05, 0.13], rate: 110 }), DB(-24)]);
  return { rate: k.rate, channels: [k.lp(x, 5000, LOOP)] };
};
const meadowAir: Recipe = (r) => {
  const k = KIT(16000);
  return { rate: k.rate, channels: [AIR(k, k.secs(4), r, { f: [620, 780], q: 0.5, top: 3000, cut: 350 })] };
};

// ---- the forest

/** The crowns, high up: darker than grass, with more grain, and further away. */
const crown: Recipe = (r) => {
  const k = KIT(48000), n = k.secs(5), edge = { q: 0.6, loop: true } as const;
  const x = k.toRms(k.add(
    [HISS(k, n, r.fork('h'), { f: [800, 2300], speed: [3, 12], grain: 0.45 }), DB(-22)],
    [BLADES(k, n, r.fork('b'), { f: [900, 2900], dur: [0.03, 0.08], rate: 150, q: 1 }), DB(-21.5)],
  ));
  return { rate: k.rate, channels: [k.lp(k.hp(k.add([x, 0.8], [k.smear(x), 0.56]), 420, edge), 4600, edge)] };
};
const forestAir: Recipe = (r) => {
  const k = KIT(12000);
  return { rate: k.rate, channels: [AIR(k, k.secs(4.3), r, { f: [280, 360], q: 0.5, top: 1200, cut: 190 })] };
};

/** Two ways to creak: seconds, slips a second at the start and at the end, and the size of the trunk. Each twice. */
const CREAKS = [{ T: 0.8, from: 34, to: 19, body: 1 }, { T: 0.55, from: 27, to: 22, body: 0.86 }] as const;
/** A trunk's parts: Hz, strength, ring. Short ones: long rings run into one another and hoot. */
const TRUNK = [[247, 0.8, 0.026], [331, 0.8, 0.024], [437, 0.75, 0.021], [593, 0.7, 0.018], [797, 0.55, 0.015], [1090, 0.4, 0.012]] as const;
/** Wood that gives under its own weight: small uneven slips that ring a trunk. Dull, without an attack. */
const creak: Recipe = (r, variant) => {
  const k = KIT(12000), { T, from, to, body } = CREAKS[variant % CREAKS.length], n = k.secs(T + 0.3), x = new Float32Array(n);
  for (let t = 0.01; t < T;) {
    const u = t / T, a = POW(SIN(Math.PI * u), 1.3) * r.range(0.45, 1);
    k.put(x, k.gain(k.puff(r, { dur: r.range(0.006, 0.014), fc: r.range(420, 900), q: 0.7 }), a), k.secs(t));
    t += 1 / (from + (to - from) * u) * r.range(0.72, 1.3);
  }
  // The trial's 0.2 was at 48 kHz; a mode's gain grows with the rate.
  const ring = k.modal(k.gain(x, 0.2 * 48000 / k.rate), TRUNK.map(([f, a, t60]) => ({ f: f * body, a, t60 })));
  const low = k.hp(k.hp(k.lp(k.add([ring], [x, DB(-6)]), 1400), 190), 190);
  return { rate: k.rate, channels: [k.put(new Float32Array(k.secs(1.1)), k.fade(low, { in: 0.05, out: 0.15 }))] };
};

// ---- the forest at night

/** A low breeze, high in the crowns. */
const nightLow: Recipe = (r) => {
  const k = KIT(8000);
  return { rate: k.rate, channels: [AIR(k, k.secs(5.6), r, { f: [190, 240], q: 0.45, top: 700, cut: 110 })] };
};
const nightCrowns: Recipe = (r) => {
  const k = KIT(12000);
  return { rate: k.rate, channels: [AIR(k, k.secs(4.6), r, { f: [430, 520], q: 0.7, top: 1200, cut: 260 })] };
};
/** The trial's top was at 2,400 Hz, which leaves the place 3.2 dB short at 5 kHz; at 3,000 it is 2.3. */
const nightLeaves: Recipe = (r) => {
  const k = KIT(16000);
  return { rate: k.rate, channels: [LEAVES(k, k.secs(5), r, { f: [700, 1900], dur: [0.04, 0.1], rate: 100, under: -5, top: 3000 })] };
};
/** Two groups of far crickets: Hz, seconds from one call to the next, pulses, dB. */
const SINGERS = [
  [[3650, 0.62, 3, 0], [3480, 0.88, 4, -4], [3780, 0.79, 3, -7]],
  [[3920, 0.71, 3, -1], [4150, 0.55, 2, -5], [4320, 0.66, 3, -8], [3560, 0.95, 4, -7]],
] as const;
const singers = (group: 0 | 1, seconds: number): Recipe => (r) => {
  const k = KIT(24000);
  return { rate: k.rate, channels: [CRICKETS(k, k.secs(seconds), r, SINGERS[group])] };
};

/** A leaf that comes down through the others: 16 touches, the strongest halfway. */
const leaf: Recipe = (r) => {
  const k = KIT(16000), y = new Float32Array(k.secs(1.5));
  for (let i = 0, t = 0; i < 16; i++, t += r.range(0.03, 0.12)) {
    const touch = k.puff(r, { dur: r.range(0.03, 0.07), fc: r.log(900, 2000), q: 0.7 });
    k.put(y, touch, k.secs(t), r.range(-9, 0) - Math.abs(i - 7));
  }
  return { rate: k.rate, channels: [k.fade(y, { in: 0.001, out: 0.05 })] };
};

/** Their rows in `RECIPES`. */
export const WOOD_RECIPES = [
  ['ambient.meadow.grass', { variants: 1, make: grass }],
  ['ambient.meadow.air', { variants: 1, make: meadowAir }],
  ['ambient.forest.crown', { variants: 1, make: crown }],
  ['ambient.forest.air', { variants: 1, make: forestAir }],
  ['ambient.forest.creak', { variants: 2 * CREAKS.length, make: creak }],
  ['ambient.forest-night.low', { variants: 1, make: nightLow }],
  ['ambient.forest-night.crowns', { variants: 1, make: nightCrowns }],
  ['ambient.forest-night.leaves', { variants: 1, make: nightLeaves }],
  ['ambient.forest-night.cricket0', { variants: 1, make: singers(0, 4.7) }],
  ['ambient.forest-night.cricket1', { variants: 1, make: singers(1, 4) }],
  ['ambient.forest-night.leaf', { variants: 3, make: leaf }],
] as const;
