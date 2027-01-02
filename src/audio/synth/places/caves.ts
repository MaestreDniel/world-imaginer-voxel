/** The layers of the places under the ground (SP8c1 spec §4.2), ported from the trial. Their levels are the tables'. */
import type { Recipe } from '../index';
import { kitAt } from '../kit';
import { air, drop } from '../layers';

const KIT = kitAt;
const AIR = air;
const DROP = drop;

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

/** Their rows in `RECIPES`. */
export const CAVE_RECIPES = [
  ['ambient.cave.still', { variants: 1, make: still }],
  ['ambient.cave.drop', { variants: DROPS.length, make: caveDrop }],
] as const;
