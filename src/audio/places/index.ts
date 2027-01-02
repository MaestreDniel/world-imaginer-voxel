/** Every place's beds and loose sounds, a row a place (SP8c1 spec §4.1, §5.3). A place without a row is silent. */
import type { PlaceTable } from '../types';
import { CAVES } from './caves';
import { DRY } from './dry';
import { MOUNTAIN } from './mountain';
import { SHORE } from './shore';
import { WET } from './wet';
import { WOODS } from './woods';

export const PLACE_SPECS: PlaceTable = { ...CAVES, ...WOODS, ...SHORE, ...DRY, ...WET, ...MOUNTAIN };
