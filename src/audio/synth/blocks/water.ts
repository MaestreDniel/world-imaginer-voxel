/** Water (SP8c1 spec §4.2): a splash with small bubbles, and an arm's stroke. Ported as chosen by ear. */
import { detExp, detPow } from '../../../core/detMath';
import type { Rand } from '../../types';
import type { Kit } from '../kit';
import { breath, bubbles, churn, crumbs, hump, row, sum } from './shared';

const EXP = detExp;
const POW = detPow;
const BREATH = breath;
const BUBBLES = bubbles;
const CHURN = churn;
const CRUMBS = crumbs;
const HUMP = hump;
const ROW = row;
const SUM = sum;

function splash(k: Kit, r: Rand): Float32Array {
  const n = k.secs(1.15);
  const wash = BREATH(k, k.bp(k.white(n, r), k.points(n, [[0, 750], [0.09, 1900], [0.9, 1100]]), 0.5), (t) => Math.min(1, t / 0.022) * EXP(-5.4 * t));
  return SUM(n, [
    [k.gain(wash, CHURN(k, n, r)), 1],
    [k.gain(k.lp(k.pink(n, r), 480), k.decay(n, { attack: 0.012, t60: 0.3 })), 7],
    [BUBBLES(k, n, r, { count: 3, when: (u) => 0.05 + 0.07 * u, amp: () => 0.12, f: [330, 560], t60: [0.13, 0.2] })],
    [BUBBLES(k, n, r, { count: 34, when: (u) => 0.08 + 0.75 * POW(u, 1.4), amp: (t) => 0.17 * EXP(-2.6 * t), f: [480, 2000], t60: [0.025, 0.08] })],
    [CRUMBS(k, n, r, { count: 60, when: (u) => 0.03 + 0.6 * POW(u, 1.3), amp: (t) => EXP(-3.5 * t), dur: [0.004, 0.016], fc: [1500, 4200] }), -14],
  ]);
}

function stroke(k: Kit, r: Rand, p: number): Float32Array {
  const n = k.secs(0.85), h = HUMP(0, 0.2, 0.7);
  const wash = BREATH(k, k.bp(k.pink(n, r), k.points(n, [[0, 450 * p], [0.22, 1250 * p], [0.75, 600 * p]]), 0.7), h);
  return SUM(n, [
    [k.gain(wash, CHURN(k, n, r)), 6],
    [BUBBLES(k, n, r, { count: 15, when: (u) => 0.12 + 0.55 * u, amp: (t) => 0.09 * h(t), f: [420, 1500], t60: [0.03, 0.09] })],
  ]);
}

/** Its rows in `RECIPES`. */
export const WATER_RECIPES = [
  ROW('fluid.water.splash', splash, { hp: 70, out: 0.012 }), ROW('fluid.water.stroke', stroke, { hp: 70, out: 0.012 }),
];
