/** The painters of the hill: grass, earth, stone, sand and snow (SP8a spec §2.4, §4.4). */
import { standIn, type Painter } from './core/standIn';

const STAND_IN = standIn;

export type HillTile =
  | 'grass_top' | 'dirt' | 'stone' | 'gravel' | 'snow_block' | 'sand' | 'sandstone' | 'sandstone_top' | 'grass_side';

export const HILL: Readonly<Record<HillTile, Painter>> = {
  grass_top: STAND_IN,
  dirt: STAND_IN,
  stone: STAND_IN,
  gravel: STAND_IN,
  snow_block: STAND_IN,
  sand: STAND_IN,
  sandstone: STAND_IN,
  sandstone_top: STAND_IN,
  grass_side: STAND_IN,
};
