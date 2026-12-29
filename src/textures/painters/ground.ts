/** The painters of other ground, and lava (SP8a spec §2.4, §4.4). */
import { standIn, type Painter } from './core/standIn';

const STAND_IN = standIn;

export type GroundTile =
  | 'coarse_dirt' | 'podzol_top' | 'mud' | 'clay' | 'calcite' | 'bedrock' | 'red_sand' | 'red_sandstone'
  | 'red_sandstone_top' | 'ice' | 'packed_ice' | 'terracotta' | 'white_terracotta' | 'orange_terracotta'
  | 'yellow_terracotta' | 'brown_terracotta' | 'red_terracotta' | 'light_gray_terracotta' | 'podzol_side' | 'lava';

export const GROUND: Readonly<Record<GroundTile, Painter>> = {
  coarse_dirt: STAND_IN,
  podzol_top: STAND_IN,
  mud: STAND_IN,
  clay: STAND_IN,
  calcite: STAND_IN,
  bedrock: STAND_IN,
  red_sand: STAND_IN,
  red_sandstone: STAND_IN,
  red_sandstone_top: STAND_IN,
  ice: STAND_IN,
  packed_ice: STAND_IN,
  terracotta: STAND_IN,
  white_terracotta: STAND_IN,
  orange_terracotta: STAND_IN,
  yellow_terracotta: STAND_IN,
  brown_terracotta: STAND_IN,
  red_terracotta: STAND_IN,
  light_gray_terracotta: STAND_IN,
  podzol_side: STAND_IN,
  lava: STAND_IN,
};
