/** Water (SP8c1 spec §4.2): a splash with small bubbles, and an arm's stroke. Ported as chosen by ear. */
import { detExp, detPow } from '../../../core/detMath';
import type { Rand } from '../../types';
import type { Kit } from '../kit';
import { breath, bubbles, churn, crumbs, hump, row, sum, type Act, type End } from './shared';

const EXP = detExp;
const POW = detPow;
const BREATH = breath;
const BUBBLES = bubbles;
const CHURN = churn;
const CRUMBS = crumbs;
const HUMP = hump;
const ROW = row;
const SUM = sum;

/** How the bubbles differ from water's, each a factor: how many, how long they last, and their Hz. */
export interface Drops { readonly share: number; readonly long: number; readonly pitch: number }

/** `p` moves the wash alone, and the bubbles have their own pitch; the relative of water is made from these. */
export function water({ share, long, pitch }: Drops): Readonly<Record<'splash' | 'stroke', Act>> {
  const drops = (k: Kit, n: number, r: Rand, o: Parameters<typeof BUBBLES>[3]): Float32Array => BUBBLES(k, n, r, {
    ...o, count: Math.round(o.count * share), f: [o.f[0] * pitch, o.f[1] * pitch], t60: [o.t60[0] * long, o.t60[1] * long],
  });
  return {
    splash(k, r, p) {
      const n = k.secs(1.15);
      const wash = BREATH(k, k.bp(k.white(n, r), k.points(n, [[0, 750 * p], [0.09, 1900 * p], [0.9, 1100 * p]]), 0.5), (t) => Math.min(1, t / 0.022) * EXP(-5.4 * t));
      return SUM(n, [
        [k.gain(wash, CHURN(k, n, r)), 1],
        [k.gain(k.lp(k.pink(n, r), 480 * p), k.decay(n, { attack: 0.012, t60: 0.3 })), 7],
        [drops(k, n, r, { count: 3, when: (u) => 0.05 + 0.07 * u, amp: () => 0.12, f: [330, 560], t60: [0.13, 0.2] })],
        [drops(k, n, r, { count: 34, when: (u) => 0.08 + 0.75 * POW(u, 1.4), amp: (t) => 0.17 * EXP(-2.6 * t), f: [480, 2000], t60: [0.025, 0.08] })],
        [CRUMBS(k, n, r, { count: 60, when: (u) => 0.03 + 0.6 * POW(u, 1.3), amp: (t) => EXP(-3.5 * t), dur: [0.004, 0.016], fc: [1500 * p, 4200 * p] }), -14],
      ]);
    },
    stroke(k, r, p) {
      const n = k.secs(0.85), h = HUMP(0, 0.2, 0.7);
      const wash = BREATH(k, k.bp(k.pink(n, r), k.points(n, [[0, 450 * p], [0.22, 1250 * p], [0.75, 600 * p]]), 0.7), h);
      return SUM(n, [
        [k.gain(wash, CHURN(k, n, r)), 6],
        [drops(k, n, r, { count: 15, when: (u) => 0.12 + 0.55 * u, amp: (t) => 0.09 * h(t), f: [420, 1500], t60: [0.03, 0.09] })],
      ]);
    },
  };
}

const WATER = water({ share: 1, long: 1, pitch: 1 });

/** Of its relative too. */
export const WATER_END: End = { hp: 70, out: 0.012 };

/** Its rows in `RECIPES`. */
export const WATER_RECIPES = [
  ROW('fluid.water.splash', WATER.splash, WATER_END), ROW('fluid.water.stroke', WATER.stroke, WATER_END),
];
