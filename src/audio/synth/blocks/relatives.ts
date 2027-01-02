/**
 * Those made from another's recipe (SP8c1 spec §5.1), lower and duller, each with its own seeds. Nobody has chosen them
 * by ear, so they have no figure to be near to.
 */
import { BLOCK_ACTS, type BlockAct } from '../../keys';
import { STONE, STONE_END } from './hard';
import { row, rows, type Act } from './shared';
import { grass, GRASS_END, LOOSE_END, sand, SNOW } from './soft';
import { water, WATER_END } from './water';

const ACTS = BLOCK_ACTS;
const GRASS = grass;
const ROW = row;
const ROWS = rows;
const SAND = sand;
const SNOWS = SNOW;
const STONES = STONE;
const WATER = water;
const OF_STONE = STONE_END;
const OF_GRASS = GRASS_END;
const OF_LOOSE = LOOSE_END;
const OF_WATER = WATER_END;

/** `act` at `pitch` times its own; `top`: a low-pass, Hz. */
const lower = (act: Act, pitch: number, top?: number): Act => (k, r, p) => {
  const x = act(k, r, p * pitch);
  return top === undefined ? x : k.lp(x, top);
};
const all = (acts: Readonly<Record<BlockAct, Act>>, pitch: number, top?: number): Readonly<Record<BlockAct, Act>> =>
  Object.fromEntries(ACTS.map((act) => [act, lower(acts[act], pitch, top)])) as Record<BlockAct, Act>;

/** Kept at 24 kHz, which is enough for what a low-pass closes (SP8c1 spec §4.2). Gravel has none, and stays at 48. */
const DULL = true;

const LAVA = WATER({ share: 1 / 3, long: 2, pitch: 0.55 });

/** Their rows in `RECIPES`. */
export const RELATIVE_RECIPES = [
  ...ROWS('dirt', all(GRASS({ pitch: 0.9, low: 3 }), 0.9, 1800), () => OF_GRASS, DULL),
  ...ROWS('mud', all(GRASS({ pitch: 0.75, low: 3 }), 0.75, 1100), () => OF_GRASS, DULL),
  ...ROWS('gravel', all(SAND({ share: 0.5, long: 1.8, pitch: 0.65 }), 0.65), () => OF_LOOSE),
  ...ROWS('ash', all(SAND({ share: 1, long: 1, pitch: 0.8 }), 0.8, 2200), () => OF_LOOSE, DULL),
  ...ROWS('abyss', all(STONES, 0.78, 1500), OF_STONE, DULL),
  ...ROWS('wool', all(SNOWS, 0.95, 800), () => OF_LOOSE, DULL),
  ROW('fluid.lava.splash', lower(LAVA.splash, 0.55, 900), OF_WATER, DULL), ROW('fluid.lava.stroke', lower(LAVA.stroke, 0.55, 900), OF_WATER, DULL),
];
