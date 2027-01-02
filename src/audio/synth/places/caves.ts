/** The layers of the places under the ground (SP8c1 spec §4.2), ported from the trial. Their levels are the tables'. */
import { detCos, detSin } from '../../../core/detMath';
import type { Rand } from '../../types';
import { impulse, through, type Space } from '../echoes';
import type { Recipe } from '../index';
import { db, kitAt, type Kit } from '../kit';
import { air, drop, leaves } from '../layers';

const KIT = kitAt;
const DB = db;
const COS = detCos;
const SIN = detSin;
const AIR = air;
const DROP = drop;
const LEAVES = leaves;
const IMPULSE = impulse;
const THROUGH = through;

const TAU = 6.283185307179586;

const LOOP = { loop: true } as const;

/** Still air: low and dark, so that a far drop is heard over it without being loud. */
const still: Recipe = (r) => {
  const k = KIT(12000), x = AIR(k, k.secs(6.8), r, { f: [310, 365], q: 0.6, top: 1500, cut: 190 });
  return { rate: k.rate, channels: [k.toRms(k.lp(x, 620, LOOP))] };
};

/** Hz, and how many splashes follow: a drop a row. */
const DROPS = [[1180, 2], [940, 2], [1420, 1], [1050, 3], [1120, 1], [980, 2]] as const;

/** A drop that falls far away, dry: its echo is the player's. */
const caveDrop: Recipe = (r, variant) => {
  const k = KIT(16000), [f, splashes] = DROPS[variant];
  return { rate: k.rate, channels: [DROP(k, r, f, { t60: r.range(0.1, 0.12), splashes })] };
};

// ---- the lush cave

const lushStill: Recipe = (r) => {
  const k = KIT(12000), x = AIR(k, k.secs(5.8), r, { f: [335, 385], q: 0.6, top: 1500, cut: 190 });
  return { rate: k.rate, channels: [k.toRms(k.lp(x, 600, LOOP))] };
};
/** Hanging leaves that stir. The trial's last low-pass was at 4,200 Hz, which leaves the place 2.6 dB short at 5 kHz; at 6,500 it is 1.3. */
const lushLeaves: Recipe = (r) => {
  const k = KIT(24000), x = LEAVES(k, k.secs(5), r, { f: [800, 2300], dur: [0.07, 0.18], rate: 45, q: 0.7, under: -3, top: 2600 });
  return { rate: k.rate, channels: [k.toRms(k.onePole(x, 6500, LOOP))] };
};
/** Hz: a drop each; every other one with a splash. */
const LUSH_DROPS = [860, 760, 960, 810, 900] as const;
/** A drop on leaves and moss: duller than the plain cave's. */
const lushDrop: Recipe = (r, variant) => {
  const k = KIT(16000);
  return { rate: k.rate, channels: [DROP(k, r, LUSH_DROPS[variant], { far: 1500, splashes: variant % 2 })] };
};

// ---- the dripstone cave

const dripstoneStill: Recipe = (r) => {
  const k = KIT(12000), x = AIR(k, k.secs(5.8), r, { f: [580, 700], q: 1.5, top: 1500, cut: 190 });
  return { rate: k.rate, channels: [k.toRms(k.lp(x, 1250, LOOP))] };
};
/** Four hanging stones, each with its own body, Hz, strength and ring: parts that fit no scale, in close pairs that blur the pitch. */
const STONES = [
  [[412, 0.6, 0.15], [655, 1, 0.13], [701, 0.7, 0.12], [1088, 0.55, 0.085], [1530, 0.4, 0.06], [2210, 0.2, 0.04]],
  [[538, 0.6, 0.16], [577, 0.6, 0.15], [823, 0.9, 0.15], [907, 1, 0.12], [1395, 0.5, 0.08], [1874, 0.35, 0.05], [2660, 0.15, 0.03]],
  [[364, 0.8, 0.13], [497, 1, 0.12], [559, 0.8, 0.1], [866, 0.6, 0.08], [1241, 0.4, 0.055], [1790, 0.2, 0.04]],
  [[689, 0.8, 0.15], [774, 0.7, 0.13], [1015, 0.9, 0.12], [1131, 0.9, 0.11], [1623, 0.5, 0.075], [2347, 0.25, 0.045]],
] as const;
/** Times the rings above: long enough to know one stone from another, too short for a chime. */
const RING = 1.75;
/** A drop that hits a hanging stone: a small wet slap that sets it going, and a late splash. Each stone twice. */
const dripstone: Recipe = (r, variant) => {
  const k = KIT(24000), x = new Float32Array(k.secs(0.6)), t60 = r.range(0.016, 0.026), m = k.secs(0.05);
  x.set(k.gain(k.white(m, r), k.decay(m, { attack: 0.002, t60 })));
  const ring = k.modal(x, STONES[variant % STONES.length].map(([f, a, t]) => ({ f, a: a * r.range(0.75, 1.2), t60: t * RING })));
  const y = k.put(new Float32Array(k.secs(0.65)), k.saturate(k.unit(ring), 3.5), k.secs(0.001));
  k.put(y, k.unit(k.puff(r, { dur: 0.022, fc: r.log(1100, 1700), q: 0.6 })), 0, -9);
  const late = k.secs(r.range(0.06, 0.12));
  k.put(y, k.unit(k.puff(r, { dur: 0.018, fc: r.log(1300, 2000), q: 0.7 })), late, -20);
  return { rate: k.rate, channels: [k.fade(k.onePole(k.hp(y, 280), 2800), { in: 0.001, out: 0.1 })] };
};

// ---- the abyss

/** A hollow too wide to see across. */
const DEEP: Space = { t60: 6.5, bright: 1.2, pre: 140, tone: 2600, echoes: [[260, -8, -0.8], [560, -11, 0.8], [980, -15, -0.4]] };
const FAR_S = 5.5;

/** Something heavy that falls into water, very far: a push of noise in a narrow body at 703 Hz, and a faint part over it. */
function farDrop(k: Kit, r: Rand): Float32Array {
  const x = new Float32Array(k.secs(0.45)), m = k.secs(0.15);
  x.set(k.gain(k.white(m, r), k.decay(m, { attack: 0.03, t60: 0.12 })));
  const body = [[0.955, 0.8, 1], [1, 1, 1], [1.04, 0.8, 0.9], [2.7, 0.12, 0.45]].map(([ratio, a, t]) => ({ f: 703 * ratio, a, t60: 0.25 * t }));
  return k.fade(k.hp(k.modal(x, body), 420), { in: 0.003, out: 0.05 });
}
/** Stone on stone: three parts that start softly. */
function knock(k: Kit, f: number, t60: number): Float32Array {
  const y = new Float32Array(k.secs(t60 * 1.15));
  for (const [ratio, a, ring, attack] of [[1, 1, 1, 0.016], [1.52, 0.3, 0.55, 0.014], [2.31, 0.16, 0.3, 0.012]]) {
    const fall = k.decay(y.length, { attack, t60: t60 * ring }), turn = TAU * f * ratio / k.rate;
    for (let i = 0; i < y.length; i++) y[i] += a * fall[i] * SIN(turn * i);
  }
  return k.fade(y, { in: 0.003, out: 0.05 });
}
/** Three knocks, each fainter: second, Hz, ring, dB. */
const KNOCKS = [
  [[0, 410, 0.25, 0], [0.42, 380, 0.2, -6], [0.7, 395, 0.2, -11]],
  [[0, 395, 0.25, 0], [0.5, 410, 0.2, -6], [0.74, 380, 0.2, -11]],
] as const;
function knocks(k: Kit, which: number): Float32Array {
  const y = new Float32Array(k.secs(1));
  for (const [at, f, t60, level] of KNOCKS[which]) k.put(y, knock(k, f, t60), k.secs(at), level);
  return y;
}
/** Where each lies, −1…1: two drops, then two knocks. */
const FAR_PANS = [-0.4, 0.4, 0.6, -0.6] as const;
/** Far off in the dark, heard more by what comes back than by itself. */
const far: Recipe = (r, variant) => {
  const k = KIT(12000), n = k.secs(FAR_S), drops = variant < 2, x = drops ? farDrop(k, r) : knocks(k, variant - 2);
  const back = THROUGH(x, IMPULSE(k, DEEP, r.fork('deep')), n), [wet, dry] = drops ? [2, -14] : [4, -20], turn = (FAR_PANS[variant] + 1) * Math.PI / 4;
  const side = (y: Float32Array, pan: number): Float32Array => k.fade(k.gain(k.put(k.gain(y, DB(wet)), x, 0, dry), pan), { in: 0.001, out: 1 });
  return { rate: k.rate, channels: [side(back[0], COS(turn)), side(back[1], SIN(turn))] };
};

/** Their rows in `RECIPES`. */
export const CAVE_RECIPES = [
  ['ambient.cave.still', { variants: 1, make: still }],
  ['ambient.cave.drop', { variants: DROPS.length, make: caveDrop }],
  ['ambient.lush-cave.still', { variants: 1, make: lushStill }],
  ['ambient.lush-cave.leaves', { variants: 1, make: lushLeaves }],
  ['ambient.lush-cave.drop', { variants: LUSH_DROPS.length, make: lushDrop }],
  ['ambient.dripstone-cave.still', { variants: 1, make: dripstoneStill }],
  ['ambient.dripstone-cave.stone', { variants: 2 * STONES.length, make: dripstone }],
  ['ambient.abyss.far', { variants: FAR_PANS.length, make: far }],
] as const;
