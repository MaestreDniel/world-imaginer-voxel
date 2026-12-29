/** The painters of the caves (SP8a spec §2.4, §4.4). */
import { standIn, type Painter } from './core/standIn';

const STAND_IN = standIn;

export type CaveTile =
  | 'moss_block' | 'abyss_stone' | 'abyss_stone_veined' | 'cracked_abyss_stone' | 'abyss_shale_top' | 'abyss_ash'
  | 'deepslate' | 'abyss_shale';

export const CAVE: Readonly<Record<CaveTile, Painter>> = {
  moss_block: STAND_IN,
  abyss_stone: STAND_IN,
  abyss_stone_veined: STAND_IN,
  cracked_abyss_stone: STAND_IN,
  abyss_shale_top: STAND_IN,
  abyss_ash: STAND_IN,
  deepslate: STAND_IN,
  abyss_shale: STAND_IN,
};
