/** The layers of the mountain (SP8c1 spec §4.2), ported from the trial. Their levels are the tables'. */
import type { Rate } from '../../types';
import type { Recipe } from '../index';
import { db, kitAt } from '../kit';
import { narrow } from '../layers';

const KIT = kitAt;
const DB = db;
const NARROW = narrow;

const LOOP = { loop: true } as const;

/**
 * One colour of the wind: a band of pink noise round `f`. Not brought to one loudness, as the coast's surf: the three differ
 * as one filter at three places does.
 */
const wind = (rate: Rate, seconds: number, f: number): Recipe => (r) => {
  const k = KIT(rate), band = k.bp(k.pink(k.secs(seconds), r), f, 0.7, LOOP);
  return { rate, channels: [k.hp(k.onePole(band, 4500, LOOP), 260, LOOP)] };
};
/** A far horn of air, at the pitch of a calm: the player slides it with the wind. */
const horn: Recipe = (r) => {
  const k = KIT(12000), n = k.secs(5.5);
  const x = k.add([NARROW(k, n, r.fork('a'), 430, 20)], [NARROW(k, n, r.fork('b'), 645, 20), DB(-3)], [NARROW(k, n, r.fork('c'), 860, 20), DB(-7)]);
  return { rate: k.rate, channels: [k.smear(x, [61, 83, 127], 0.7)] };
};

/** Their rows in `RECIPES`. */
export const MOUNTAIN_RECIPES = [
  ['ambient.mountain.wind0', { variants: 1, make: wind(12000, 5, 480) }],
  ['ambient.mountain.wind1', { variants: 1, make: wind(16000, 4.6, 900) }],
  ['ambient.mountain.wind2', { variants: 1, make: wind(24000, 3.7, 1700) }],
  ['ambient.mountain.horn', { variants: 1, make: horn }],
] as const;
