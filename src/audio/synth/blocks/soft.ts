/** Grass, sand and snow (SP8c1 spec §4.2): blades and earth, a loose dune, fresh powder. Ported as chosen by ear. */
import { detExp, detPow } from '../../../core/detMath';
import type { BlockAct } from '../../keys';
import type { Rand } from '../../types';
import type { Kit } from '../kit';
import { breath, crumbs, hump, rows, sum, thump, type Act, type Curve, type End } from './shared';

const EXP = detExp;
const POW = detPow;
const BREATH = breath;
const CRUMBS = crumbs;
const HUMP = hump;
const ROWS = rows;
const SUM = sum;
const THUMP = thump;

type Acts = Readonly<Record<BlockAct, Act>>;
type Crumbs = Parameters<typeof CRUMBS>[3];

/** A hump bent by a power: slower at its ends. */
const bent = (a: number, m: number, b: number, power: number): Curve => {
  const h = HUMP(a, m, b);
  return (t) => {
    const v = h(t);
    return v <= 0 ? 0 : POW(v, power);
  };
};

// ---- grass: the foot presses the earth, and the blades give way round it.
/** `p` moves the earth and the breath of the blades; `pitch`, a factor, each small sound; `low`: dB on the low blow of a break and a place. */
export function grass({ pitch, low }: { readonly pitch: number; readonly low: number }): Acts {
  const blades = (k: Kit, n: number, r: Rand, o: Crumbs): Float32Array => CRUMBS(k, n, r, { ...o, fc: [o.fc[0] * pitch, o.fc[1] * pitch] });
  return {
    step(k, r, p) {
      const n = k.secs(0.32), h = HUMP(0, r.range(0.04, 0.06), 0.2);
      return SUM(n, [
        [k.gain(k.lp(k.pink(n, r), 620 * p), k.decay(n, { attack: 0.007, t60: 0.085 })), 9],
        [blades(k, n, r, { count: 42, when: (u) => 0.004 + 0.19 * u, amp: h, dur: [0.006, 0.024], fc: [1300, 4300] }), -7],
        [BREATH(k, k.bp(k.pink(n, r), 2100 * p, 0.6), h), -1],
      ]);
    },
    break(k, r, p) {
      const n = k.secs(0.6);
      return SUM(n, [
        [k.gain(k.lp(k.pink(n, r), 800 * p), k.decay(n, { attack: 0.004, t60: 0.15 })), 11],
        [blades(k, n, r, { count: 36, when: (u) => 0.01 + 0.38 * POW(u, 1.5), amp: (t) => EXP(-5 * t), dur: [0.01, 0.035], fc: [320, 1500] }), -1],
        [blades(k, n, r, { count: 50, when: (u) => 0.28 * u, amp: HUMP(0, 0.05, 0.3), dur: [0.006, 0.022], fc: [1300, 4000] }), -8],
        [THUMP(k, n, { f0: 170, f1: 85, t60: 0.12 }), -12 + low],
      ]);
    },
    place(k, r, p) {
      const n = k.secs(0.36);
      return SUM(n, [
        [k.gain(k.bp(k.pink(n, r), 560 * p, 0.5), k.decay(n, { attack: 0.005, t60: 0.13 })), 11],
        [blades(k, n, r, { count: 26, when: (u) => 0.01 + 0.18 * u, amp: (t) => EXP(-7 * t), dur: [0.008, 0.025], fc: [500, 2600] }), -5],
        [THUMP(k, n, { f0: 200, f1: 120, t60: 0.09 }), -15 + low],
      ]);
    },
  };
}

// ---- sand: a dune, fine and loose. The foot sinks without a blow, and the sand runs down after it.
/** How the grains differ from sand's, each a factor: how many, how long, and their Hz. */
export interface Grains { readonly share: number; readonly long: number; readonly pitch: number }

/** `p` moves what flows; the grains have their own pitch. Nothing much is above 6 kHz, or four steps join in one hiss. */
export function sand({ share, long, pitch }: Grains): Acts {
  const grains = (k: Kit, n: number, r: Rand, o: Omit<Crumbs, 'q'>): Float32Array => CRUMBS(k, n, r, {
    ...o, q: 1, count: Math.round(o.count * share), dur: [o.dur[0] * long, o.dur[1] * long], fc: [o.fc[0] * pitch, o.fc[1] * pitch],
  });
  return {
    /** It ends before the next one. */
    step(k, r, p) {
      const n = k.secs(0.345), toe = r.range(0.085, 0.1), sink = HUMP(0, 0.045, 0.14), press = HUMP(toe - 0.03, toe + 0.02, 0.2);
      const run = bent(toe - 0.06, toe + 0.035, 0.335, 1.7), flow: Curve = (t) => 0.5 * sink(t) + run(t);
      return SUM(n, [
        [BREATH(k, k.bp(k.pink(n, r), 430 * p, 0.6), (t) => sink(t) + 0.4 * press(t)), -9],
        [k.lp(BREATH(k, k.bp(k.white(n, r), k.points(n, [[0, 2600 * p], [0.12, 3300 * p], [0.32, 4200 * p]]), 0.9), flow), 6000), -5],
        [grains(k, n, r, { count: 150, when: (u) => 0.01 + 0.31 * u, amp: flow, dur: [0.0015, 0.004], fc: [2600, 4800] }), -17],
      ]);
    },
    /** It pours away. */
    break(k, r, p) {
      const n = k.secs(0.95), h = bent(0, 0.09, 0.9, 1.7);
      return SUM(n, [
        [k.lp(BREATH(k, k.bp(k.white(n, r), k.points(n, [[0, 2200 * p], [0.25, 3100 * p], [0.9, 4000 * p]]), 0.8), h), 6000), -4],
        [grains(k, n, r, { count: 380, when: (u) => 0.86 * u, amp: h, dur: [0.0015, 0.005], fc: [2400, 4800] }), -14],
        [BREATH(k, k.bp(k.pink(n, r), 420 * p, 0.6), HUMP(0, 0.05, 0.26)), -4],
      ]);
    },
    place(k, r, p) {
      const n = k.secs(0.55), h = bent(0, 0.05, 0.48, 1.6);
      return SUM(n, [
        [k.lp(BREATH(k, k.bp(k.white(n, r), k.points(n, [[0, 2200 * p], [0.45, 3700 * p]]), 0.8), h), 6000), -5],
        [BREATH(k, k.bp(k.pink(n, r), 480 * p, 0.6), HUMP(0, 0.03, 0.17)), -2],
        [grains(k, n, r, { count: 130, when: (u) => 0.44 * u, amp: h, dur: [0.0015, 0.005], fc: [2400, 4700] }), -14],
      ]);
    },
  };
}

// ---- snow: fresh powder. A soft breath of air and flakes; no creak, no crack.
/** A breath of pink noise round `fc`, closed at `top` Hz. */
const soft = (k: Kit, n: number, r: Rand, fc: number, top: number, h: Curve): Float32Array => BREATH(k, k.lp(k.bp(k.pink(n, r), fc, 0.5), top), h);
const flakes = (k: Kit, n: number, r: Rand, fc: number, h: Curve): Float32Array => BREATH(k, k.bp(k.white(n, r), fc, 0.5), h);

export const SNOW: Acts = {
  step(k, r, p) {
    const n = k.secs(0.38), toe = r.range(0.135, 0.15), a = bent(0, 0.032, 0.13, 1.4), b = bent(toe - 0.075, toe, 0.32, 1.9);
    return SUM(n, [
      [soft(k, n, r, 400 * p, 1100, a), 5], [soft(k, n, r, 520 * p, 1300, b), -1], [flakes(k, n, r, 2600 * p, (t) => 0.4 * a(t) + b(t)), -20],
    ]);
  },
  /** A soft heap gives way and falls in on itself. */
  break(k, r, p) {
    const n = k.secs(0.75), a = bent(0, 0.045, 0.2, 1.4), b = bent(0.13, 0.24, 0.62, 2);
    return SUM(n, [
      [soft(k, n, r, 430 * p, 1200, a), 6], [soft(k, n, r, 340 * p, 1000, b), 2], [flakes(k, n, r, 2500 * p, (t) => 0.5 * a(t) + b(t)), -19],
    ]);
  },
  place(k, r, p) {
    const n = k.secs(0.4), a = bent(0, 0.025, 0.24, 1.8);
    return SUM(n, [[soft(k, n, r, 360 * p, 1000, a), 6], [flakes(k, n, r, 2400 * p, a), -22]]);
  },
};

export const GRASS_END: End = { hp: 105, out: 0.012 };
/** Sand's and snow's. */
export const LOOSE_END: End = { hp: 95, out: 0.012 };

/** Their rows in `RECIPES`. */
export const SOFT_RECIPES = [
  ...ROWS('grass', grass({ pitch: 1, low: 0 }), () => GRASS_END),
  ...ROWS('sand', sand({ share: 1, long: 1, pitch: 1 }), () => LOOSE_END), ...ROWS('snow', SNOW, () => LOOSE_END),
];
