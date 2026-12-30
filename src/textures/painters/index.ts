/** Every tile's painter, joined from the families' files (SP8a spec §4.4). */
import type { TileName } from '../../core/tiles';
import { BUILT } from './built';
import { CAVE } from './cave';
import { standIn as flat, type Painter } from './core/standIn';
import { GROUND } from './ground';
import { HILL } from './hill';
import { LOOK } from './look';
import { ORE_PAINTERS } from './ores';
import { PLANTS } from './plants';

export { standIn, type Painter } from './core/standIn';

const STAND_IN = flat;
const HILL_PAINTERS = HILL;
const CAVE_PAINTERS = CAVE;
const BUILT_PAINTERS = BUILT;
const GROUND_PAINTERS = GROUND;
const LOOK_PAINTERS = LOOK;
const PLANT_PAINTERS = PLANTS;
const ORES = ORE_PAINTERS;

/** `missing` is meant to be flat: its target is magenta, and it waits for no painter. */
const BASE: Readonly<Record<'missing', Painter>> = { missing: (tile) => STAND_IN(tile) };

export const PAINTERS: Readonly<Record<TileName, Painter>> = {
  ...BASE, ...HILL_PAINTERS, ...CAVE_PAINTERS, ...BUILT_PAINTERS, ...GROUND_PAINTERS, ...LOOK_PAINTERS, ...PLANT_PAINTERS,
  ...ORES,
};

/** Whether the tile still waits for its painter. */
export function isStandIn(t: TileName): boolean {
  return PAINTERS[t] === STAND_IN;
}
