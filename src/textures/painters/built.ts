/** The painters of what is built (SP8a spec §2.4, §4.4). */
import { standIn, type Painter } from './core/standIn';

const STAND_IN = standIn;

export type BuiltTile =
  | 'cobblestone' | 'oak_planks' | 'oak_log' | 'oak_log_turned' | 'bricks' | 'glass' | 'ladder' | 'oak_log_end'
  | 'torch' | 'wall_torch' | 'torch_top';

export const BUILT: Readonly<Record<BuiltTile, Painter>> = {
  cobblestone: STAND_IN,
  oak_planks: STAND_IN,
  oak_log: STAND_IN,
  oak_log_turned: STAND_IN,
  bricks: STAND_IN,
  glass: STAND_IN,
  ladder: STAND_IN,
  oak_log_end: STAND_IN,
  torch: STAND_IN,
  wall_torch: STAND_IN,
  torch_top: STAND_IN,
};
