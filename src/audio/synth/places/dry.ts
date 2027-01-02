/** The layers of the desert, the snow and the savanna (SP8c1 spec §4.2), ported from the trial. Their levels are the tables'. */
import type { Rand } from '../../types';
import type { Recipe } from '../index';
import { db, kitAt, type Kit } from '../kit';
import { air, blades, hiss, leaves, saw } from '../layers';

const KIT = kitAt;
const DB = db;
const AIR = air;
const BLADES = blades;
const HISS = hiss;
const LEAVES = leaves;
const SAW = saw;

const LOOP = { loop: true } as const;

// ---- desert

/** Warm low air. */
const desertAir: Recipe = (r) => {
  const k = KIT(12000);
  return { rate: k.rate, channels: [AIR(k, k.secs(5.3), r, { f: [330, 430], q: 0.55, top: 1500, cut: 170 })] };
};

/** Far above the air, a thin hiss of sand and the grains that touch in it. */
const desertSand: Recipe = (r) => {
  const k = KIT(48000), n = k.secs(4.1);
  const veil = HISS(k, n, r.fork('1'), { f: [3500, 4900], speed: [4, 16], grain: 0.3 });
  const grains = BLADES(k, n, r.fork('2'), { f: [3100, 4800], dur: [0.012, 0.03], rate: 320 });
  return { rate: k.rate, channels: [k.onePole(k.lp(k.add([veil, DB(-26.5)], [grains, DB(-28.5)]), 6000, LOOP), 9000, LOOP)] };
};

// ---- snow

/** Hz: snow swallows what is over it. The trial's 2,300 left the place 3.2 dB short at 4 kHz. */
const MUFFLED = 2900;

/** A veil of air, muffled, with a small unrest of its own: by `amount`, from 0.8 to `to` Hz. */
function veil(k: Kit, x: Float32Array, r: Rand, to: number, amount: number): Float32Array {
  const unrest = k.drift(x.length, r.fork('u'), { from: 0.8, to, lo: 1 - amount, hi: 1 + amount });
  return k.gain(k.lp(x, MUFFLED, { q: 0.6, loop: true }), unrest);
}

const snowLow: Recipe = (r) => {
  const k = KIT(24000), x = AIR(k, k.secs(5.2), r, { f: [1250, 1500], q: 0.7, top: 2600, cut: 740 });
  return { rate: k.rate, channels: [veil(k, x, r, 4, 0.24)] };
};

const snowHigh: Recipe = (r) => {
  const k = KIT(24000), x = AIR(k, k.secs(4.4), r.fork('2'), { f: [1900, 2200], q: 0.7, top: 3000, cut: 1000 });
  return { rate: k.rate, channels: [veil(k, x, r.fork('3'), 5, 0.4)] };
};

/** A cushion of snow leaves a branch: it slips, lands dull, and some powder comes after. */
const snowFall: Recipe = (r) => {
  const k = KIT(24000), n = k.secs(2.2);
  const part = (name: string, hz: number, q: number, curve: readonly (readonly [number, number])[]): Float32Array =>
    k.gain(k.bp(k.pink(n, r.fork(name)), hz, q), k.points(n, curve));
  const slip = part('slip', 1000, 0.6, [[0, 0], [0.45, 0.6], [0.75, 0.2], [1, 0]]);
  const land = k.lp(part('land', 330, 0.5, [[0.58, 0], [0.74, 1.2], [0.95, 0.5], [1.35, 0]]), 700);
  const powder = part('powder', 1500, 0.5, [[0.7, 0], [0.98, 0.6], [1.45, 0.25], [2.2, 0]]);
  return { rate: k.rate, channels: [k.fade(k.hp(k.add([slip], [land], [powder]), 130), { in: 0.02, out: 0.2 })] };
};

// ---- savanna

/** Warm wide air. */
const savannaWarm: Recipe = (r) => {
  const k = KIT(16000);
  return { rate: k.rate, channels: [AIR(k, k.secs(4.3), r.fork('w'), { f: [430, 540], q: 0.45, top: 1900, cut: 230 })] };
};

/** Dry blades that touch. */
const savannaDry: Recipe = (r) => {
  const k = KIT(48000);
  return { rate: k.rate, channels: [LEAVES(k, k.secs(4.7), r.fork('d'), { f: [2000, 3900], dur: [0.015, 0.05], rate: 150, q: 1.1, under: -7, top: 4300 })] };
};

/** Thicker stems under them. */
const savannaStems: Recipe = (r) => {
  const k = KIT(16000);
  return { rate: k.rate, channels: [LEAVES(k, k.secs(5.2), r.fork('s'), { f: [1100, 2000], dur: [0.05, 0.13], rate: 48, under: -8, top: 3000 })] };
};

/** Far cicadas, two at a time, around `f` Hz. */
const cicada = (seconds: number, f: number, name: string): Recipe => (r) => {
  const k = KIT(24000), n = k.secs(seconds);
  const one = SAW(k, n, r.fork(`a${name}`), { f: f * 0.92, q: 7, rate: 50, sharp: 2.2 });
  const other = SAW(k, n, r.fork(`b${name}`), { f: f * 1.13, q: 7, rate: 57, sharp: 2.2 });
  const y = k.lp(k.hp(k.add([one], [other, 0.7]), 1500, LOOP), 4500, { q: 0.55, loop: true });
  return { rate: k.rate, channels: [k.toRms(k.add([y, 0.8], [k.smear(y), 0.5]))] };
};

/** Their rows in `RECIPES`. */
export const DRY_RECIPES = [
  ['ambient.desert.air', { variants: 1, make: desertAir }],
  ['ambient.desert.sand', { variants: 1, make: desertSand }],
  ['ambient.snow.low', { variants: 1, make: snowLow }],
  ['ambient.snow.high', { variants: 1, make: snowHigh }],
  ['ambient.snow.snow', { variants: 3, make: snowFall }],
  ['ambient.savanna.warm', { variants: 1, make: savannaWarm }],
  ['ambient.savanna.dry', { variants: 1, make: savannaDry }],
  ['ambient.savanna.stems', { variants: 1, make: savannaStems }],
  ['ambient.savanna.cicada0', { variants: 1, make: cicada(3.7, 3700, '0') }],
  ['ambient.savanna.cicada1', { variants: 1, make: cicada(4.4, 3950, '1') }],
] as const;
