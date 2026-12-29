/** The painters of what has holes, leaves and plants (SP8a spec §4.4, §4.6). */
import { standIn, type Painter } from './core/standIn';

const STAND_IN = standIn;

export type PlantTile = 'oak_leaves' | 'short_grass' | 'fern' | 'dandelion' | 'poppy';

export const PLANTS: Readonly<Record<PlantTile, Painter>> = {
  oak_leaves: STAND_IN,
  short_grass: STAND_IN,
  fern: STAND_IN,
  dandelion: STAND_IN,
  poppy: STAND_IN,
};
