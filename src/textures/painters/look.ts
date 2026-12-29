/** The painters of the looks chosen from the options page: the wools, obsidian and dripstone (SP8a spec §2.4, §4.4). */
import { standIn, type Painter } from './core/standIn';

const STAND_IN = standIn;

export type LookTile =
  | 'white_wool' | 'orange_wool' | 'magenta_wool' | 'light_blue_wool' | 'yellow_wool' | 'lime_wool' | 'pink_wool'
  | 'gray_wool' | 'light_gray_wool' | 'cyan_wool' | 'purple_wool' | 'blue_wool' | 'brown_wool' | 'green_wool'
  | 'red_wool' | 'black_wool' | 'dripstone_top' | 'obsidian' | 'dripstone_block';

export const LOOK: Readonly<Record<LookTile, Painter>> = {
  white_wool: STAND_IN,
  orange_wool: STAND_IN,
  magenta_wool: STAND_IN,
  light_blue_wool: STAND_IN,
  yellow_wool: STAND_IN,
  lime_wool: STAND_IN,
  pink_wool: STAND_IN,
  gray_wool: STAND_IN,
  light_gray_wool: STAND_IN,
  cyan_wool: STAND_IN,
  purple_wool: STAND_IN,
  blue_wool: STAND_IN,
  brown_wool: STAND_IN,
  green_wool: STAND_IN,
  red_wool: STAND_IN,
  black_wool: STAND_IN,
  dripstone_top: STAND_IN,
  obsidian: STAND_IN,
  dripstone_block: STAND_IN,
};
