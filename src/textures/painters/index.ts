/** Every tile's painter, joined from the families' files (SP8a spec §4.4). */
import type { TileName } from '../../core/tiles';
import { BUILT } from './built';
import { CAVE } from './cave';
import { standIn as flat, type Painter } from './core/standIn';
import { GROUND } from './ground';
import { HILL } from './hill';
import { LOOK } from './look';
import { PLANTS } from './plants';

export { standIn, type Painter } from './core/standIn';

const STAND_IN = flat;
const HILL_PAINTERS = HILL;
const CAVE_PAINTERS = CAVE;
const BUILT_PAINTERS = BUILT;
const GROUND_PAINTERS = GROUND;
const LOOK_PAINTERS = LOOK;
const PLANT_PAINTERS = PLANTS;

/** The ores wait for their painters (SP8b1 spec §4.3). */
const ORE_PAINTERS = {
  coal_ore: STAND_IN, iron_ore: STAND_IN, copper_ore: STAND_IN, gold_ore: STAND_IN,
  lapis_ore: STAND_IN, diamond_ore: STAND_IN, ruby_ore: STAND_IN,
  deepslate_coal_ore: STAND_IN, deepslate_iron_ore: STAND_IN, deepslate_copper_ore: STAND_IN,
  deepslate_gold_ore: STAND_IN, deepslate_lapis_ore: STAND_IN,
  deepslate_diamond_ore: STAND_IN, deepslate_ruby_ore: STAND_IN,
} satisfies Partial<Record<TileName, Painter>>;

/** `missing` is meant to be flat: its target is magenta, and it waits for no painter. */
const BASE: Readonly<Record<'missing', Painter>> = { missing: (tile) => STAND_IN(tile) };

export const PAINTERS: Readonly<Record<TileName, Painter>> = {
  ...BASE, ...HILL_PAINTERS, ...CAVE_PAINTERS, ...BUILT_PAINTERS, ...GROUND_PAINTERS, ...LOOK_PAINTERS, ...PLANT_PAINTERS,
  ...ORE_PAINTERS,
};

/** Whether the tile still waits for its painter. */
export function isStandIn(t: TileName): boolean {
  return PAINTERS[t] === STAND_IN;
}
