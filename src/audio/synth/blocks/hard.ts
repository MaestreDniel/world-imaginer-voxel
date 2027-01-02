/** Stone, wood and glass (SP8c1 spec §4.2): a thick slab, a hollow board, a thin pane. Ported as chosen by ear. */
import { detExp } from '../../../core/detMath';
import { BLOCK_ACTS, BLOCK_KEY, type BlockAct } from '../../keys';
import type { Rand } from '../../types';
import type { Kit } from '../kit';
import { body, breath, burst, hit, late, rough, row, sum, taps, thump, type Act, type Blow, type End, type Mode } from './shared';

const EXP = detExp;
const ACTS = BLOCK_ACTS;
const KEY = BLOCK_KEY;
const BODY = body;
const BREATH = breath;
const BURST = burst;
const HIT = hit;
const LATE = late;
const ROUGH = rough;
const ROW = row;
const SUM = sum;
const TAPS = taps;
const THUMP = thump;

type Layer = readonly [x: Float32Array, level: number];

// ---- stone: a thick slab under a heavy boot. Dull, low, whole; nothing loose on it.
const SLAB: readonly Mode[] = [[248, 0.3, 0.046], [352, 0.55, 0.042], [486, 0.8, 0.038], [655, 0.9, 0.033], [870, 0.8, 0.028], [1160, 0.6, 0.023],
  [1540, 0.4, 0.018]];
const slab = (k: Kit, n: number, r: Rand, p: number, blows: readonly Blow[], level: number): Layer =>
  [BODY(k, TAPS(k, n, blows), r, p, SLAB, { loose: 0.07, level: [0.55, 1.2] }), level];
/** The dull breath of a contact. */
const dull = (k: Kit, n: number, r: Rand, at: number, fc: number, t60: number, level: number): Layer =>
  [BREATH(k, k.bp(k.pink(n, r), fc, 0.45), HIT(at, 0.003, t60)), level];

/** `p` moves the slab alone; the relative of stone is made from these. */
export const STONE: Readonly<Record<BlockAct, Act>> = {
  /** Heel and toe. */
  step(k, r, p) {
    const n = k.secs(0.34), toe = r.range(0.088, 0.104);
    return SUM(n, [
      slab(k, n, r, p, [[0.001, 0.85]], 2), slab(k, n, r, p * 1.12, [[toe, 1.1, 0.27]], 2),
      [THUMP(k, n, { f0: 160, f1: 105, t60: 0.08 }), -16],
      dull(k, n, r, 0, 900, 0.05, 6), dull(k, n, r, toe, 1000, 0.055, -4),
    ]);
  },
  /** Three lumps come loose and settle, unevenly. */
  break(k, r, p) {
    const n = k.secs(0.85), a = r.range(0.15, 0.17), b = r.range(0.215, 0.235), c = r.range(0.43, 0.46);
    return SUM(n, [
      slab(k, n, r, p * 0.78, [[0.001, 0.8], [0.018, 1, 0.6]], 3), slab(k, n, r, p * 0.98, [[a, 0.9, 0.62]], 2),
      slab(k, n, r, p * 0.86, [[b, 0.95, 0.5]], 2), slab(k, n, r, p * 1.1, [[c, 1, 0.26]], 2),
      [THUMP(k, n, { f0: 150, f1: 90, t60: 0.14 }), -14], [THUMP(k, n, { f0: 130, f1: 95, t60: 0.1, at: a }), -20],
      [BREATH(k, k.bp(k.pink(n, r), 620, 0.5), (t) => Math.min(1, t / 0.01) * EXP(-7 * t)), 1],
      dull(k, n, r, 0, 800, 0.09, 6), dull(k, n, r, a, 900, 0.07, 2), dull(k, n, r, b, 800, 0.07, 0), dull(k, n, r, c, 900, 0.06, -5),
    ]);
  },
  place(k, r, p) {
    const n = k.secs(0.4);
    return SUM(n, [
      slab(k, n, r, p * 0.8, [[0.001, 0.95], [0.034, 1.1, 0.35]], 2), [THUMP(k, n, { f0: 150, f1: 95, t60: 0.1 }), -15],
      dull(k, n, r, 0, 800, 0.07, 6),
    ]);
  },
};

// ---- wood: a board over empty space. A dull blow, and the long low answer of the air under it.
/** Close and uneven, and they die fairly fast: longer or fewer ones sing like a marimba. */
const HOLLOW: readonly Mode[] = [[151, 0.3, 0.13], [207, 0.55, 0.145], [251, 0.6, 0.14], [306, 0.8, 0.145], [372, 0.85, 0.135], [421, 0.75, 0.13],
  [503, 0.75, 0.12], [611, 0.65, 0.1], [735, 0.55, 0.08], [925, 0.45, 0.07], [1200, 0.3, 0.05], [1560, 0.18, 0.035]];
/** A board that falls rings shorter. */
const FALLEN: readonly Mode[] = HOLLOW.map(([f, a, t60]) => [f, a, t60 * 0.75]);
const CRACK: readonly Mode[] = [[820, 0.6, 0.045], [1330, 0.55, 0.032], [2050, 0.3, 0.022]];
const board = (
  k: Kit, n: number, r: Rand, p: number, blows: readonly Blow[], loose: number, modes: readonly Mode[] = HOLLOW,
): Layer => [BODY(k, ROUGH(k, n, r, blows), r, p, modes, { loose, level: [0.6, 1.15] }), 0];
const cavity = (k: Kit, n: number, r: Rand, fc: number, t60: number, at = 0): Float32Array =>
  LATE(k, k.gain(k.bp(k.pink(n, r), fc, 2.2), k.decay(n, { attack: 0.006, t60 })), at);

const WOOD: Readonly<Record<BlockAct, Act>> = {
  step(k, r, p) {
    const n = k.secs(0.42), toe = r.range(0.084, 0.1);
    return SUM(n, [
      board(k, n, r, p, [[0.001, 1.2]], 0.04), board(k, n, r, p * 1.16, [[toe, 1, 0.5]], 0.05),
      [cavity(k, n, r, 300 * p, 0.19), 1], [cavity(k, n, r, 350 * p, 0.14, toe), -6], [BURST(k, n, r, { fc: 900, t60: 0.02 }), -14],
    ]);
  },
  /** The box gives way in three knocks, then three boards fall. */
  break(k, r) {
    const n = k.secs(0.9);
    return SUM(n, [
      board(k, n, r, 0.88, [[0.001, 1.1], [0.034, 1.2, 0.7]], 0.05), board(k, n, r, 1.2, [[0.106, 1, 0.6]], 0.05),
      [cavity(k, n, r, 290, 0.23), 1],
      [BODY(k, TAPS(k, n, [[0.001, 0.4], [0.017, 0.4, 0.7], [0.046, 0.4, 0.6], [0.071, 0.4, 0.4]]), r, 1, CRACK, { loose: 0.08, level: [0.6, 1.15] }), -4],
      ...([[0.215, 1.3, 0.5], [0.29, 1.62, 0.3], [0.5, 1.12, 0.22]] as const).map(([t, p, a]) =>
        board(k, n, r, p, [[t + r.range(-0.012, 0.012), 1, a], [t + r.range(0.03, 0.065), 1.1, a * 0.35]], 0.06, FALLEN)),
    ]);
  },
  place(k, r) {
    const n = k.secs(0.46);
    return SUM(n, [
      board(k, n, r, 0.9, [[0.001, 1], [0.052, 1.1, 0.45]], 0.04), [cavity(k, n, r, 270, 0.2), 1], [BURST(k, n, r, { fc: 850, t60: 0.02 }), -14],
    ]);
  },
};

// ---- glass: a light pane. A clear short tinkle, few pieces, air between them.
/** Each mode is a close pair: a real pane is never quite even, and one clean sine would sound electronic. */
const PANE: readonly Mode[] = [[1610, 0.3, 0.085], [1688, 0.24, 0.075], [2290, 0.36, 0.1], [2397, 0.32, 0.08], [2980, 0.42, 0.09], [3120, 0.32, 0.075],
  [3790, 0.4, 0.07], [4420, 0.32, 0.06], [5180, 0.22, 0.05]];
const pane = (k: Kit, n: number, r: Rand, p: number, blows: readonly Blow[], loose: number, level: number, modes: readonly Mode[] = PANE): Layer =>
  [BODY(k, TAPS(k, n, blows), r, p, modes, { loose, level: [0.6, 1.15] }), level];
/** The touch itself: a speck of noise, without which the ring is a synthesizer's bell. `a`: a factor. */
const tick = (k: Kit, n: number, r: Rand, at: number, a: number): Layer =>
  [k.gain(BURST(k, n, r, { fc: r.range(3200, 4300), q: 0.7, attack: 0.0006, t60: 0.014, at }), a), 0];

const GLASS: Readonly<Record<BlockAct, Act>> = {
  step(k, r, p) {
    const n = k.secs(0.36), toe = r.range(0.072, 0.09), q = r.range(1.1, 1.2);
    return SUM(n, [
      pane(k, n, r, p, [[0.001, 0.26]], 0.05, -2), pane(k, n, r, p * q, [[toe, 0.3, 0.45]], 0.06, -2, PANE.slice(0, 7)),
      tick(k, n, r, 0, 0.32), tick(k, n, r, toe, 0.14),
      pane(k, n, r, p, [[0.001, 0.7], [toe, 0.8, 0.4]], 0.03, -3, [[640, 0.35, 0.03], [1050, 0.4, 0.028]]),
    ]);
  },
  break(k, r) {
    const n = k.secs(1.05), pieces: (readonly [t: number, p: number, a: number])[] = [];
    for (let t = 0.03, i = 0; i < 10 && t < 0.8; i++, t += r.log(0.018, 0.19)) pieces.push([t, r.log(1.02, 1.65), 0.8 * EXP(-1.9 * t) * r.range(0.4, 1.15)]);
    return SUM(n, [
      pane(k, n, r, 0.9, [[0.001, 0.3], [0.009, 0.3, 0.6]], 0.05, 0), [BURST(k, n, r, { fc: 2800, t60: 0.035, q: 0.6 }), -12],
      pane(k, n, r, 1, [[0.001, 0.8]], 0.03, -2, [[620, 0.5, 0.035], [1080, 0.5, 0.03]]),
      ...pieces.map(([t, , a]) => tick(k, n, r, t, 0.22 * a)),
      ...pieces.map(([t, p, a]) => pane(k, n, r, p, [[t, 0.28, a]], 0.09, 0, PANE.filter(([f]) => f * p < 5700 && r.chance(0.7)))),
    ]);
  },
  place(k, r) {
    const n = k.secs(0.42);
    return SUM(n, [
      pane(k, n, r, 0.97, [[0.001, 0.32], [0.05, 0.32, 0.5], [0.086, 0.32, 0.2]], 0.05, 0),
      pane(k, n, r, 1, [[0.001, 0.9]], 0.03, -2, [[520, 0.45, 0.04], [860, 0.45, 0.035]]),
    ]);
  },
};

/** `ceiling`: stone's blows are short and strong. Each lies just under what its level needs, as less pressing is nearer to the chosen one. */
const PRESSED: Readonly<Record<BlockAct, number>> = { step: -13, break: -7, place: -13 };
const rows = (set: 'stone' | 'wood' | 'glass', acts: Readonly<Record<BlockAct, Act>>, end: (act: BlockAct) => End): ReturnType<typeof ROW>[] =>
  ACTS.map((act) => ROW(KEY[set][act], acts[act], end(act)));

/** Their rows in `RECIPES`. */
export const HARD_RECIPES = [
  ...rows('stone', STONE, (act) => ({ hp: 65, out: 0.012, ceiling: PRESSED[act] })),
  ...rows('wood', WOOD, () => ({ hp: 70, out: 0.015 })), ...rows('glass', GLASS, () => ({ hp: 70, out: 0.015 })),
];
