/**
 * Two tables the sound tool prints (SP8c1 spec §4.2, §8.2): `node test/tools/sound.ts seeds` gives the rows of `DRAWS`,
 * but where a row says otherwise, then `levels` those of `GAINS`. `seeds` does not look at how a sound ends: one of its
 * draws in each act of grass stops while it is heard, and `test/unit/soundBank.test.ts` refuses it.
 */
import type { SoundKey } from '../keys';

/** The draw of each variant, chosen so that their average is nearest to the chosen sound's; absent: 0. */
export const DRAWS: Readonly<Partial<Record<SoundKey, readonly number[]>>> = {
  'block.stone.step': [3, 2, 13, 9],
  'block.stone.break': [12, 2],
  'block.stone.place': [6, 14],
  'block.wood.step': [0, 9, 0, 1],
  'block.wood.break': [0, 15],
  'block.wood.place': [4, 3],
  'block.glass.step': [4, 8, 3, 15],
  // With `--draws 32`: the best of 16 lie 5.6 dB off at 3,150 Hz.
  'block.glass.break': [16, 22],
  'block.glass.place': [15, 5],
  'fluid.water.splash': [5, 1, 8],
  'fluid.water.stroke': [10, 6, 6],
  // Grass: not the nearest that `seeds` prints, one of which in each act stops while it is heard. These do not, and are near.
  'block.grass.step': [9, 0, 0, 12],
  'block.grass.break': [4, 11],
  'block.grass.place': [10, 0],
  'block.sand.step': [15, 12, 4, 11],
  'block.sand.break': [9, 8],
  'block.sand.place': [3, 4],
  'block.snow.step': [3, 8, 0, 0],
  'block.snow.break': [10, 14],
  'block.snow.place': [10, 2],
  // Dirt has no figure: these draws do not stop while they are heard, as the first would.
  'block.dirt.step': [0, 2, 3, 3],
  'block.dirt.break': [0, 1],
  'ambient.cave.drop': [10, 1, 3, 6, 5, 6],
};

/** The gain of each variant, dB, that brings it to its level; absent: 0. */
export const GAINS: Readonly<Partial<Record<SoundKey, readonly number[]>>> = {
  'block.stone.step': [6.27, 6.52, 6.59, 6.16],
  'block.stone.break': [0.18, 0.13],
  'block.stone.place': [6.07, 6.73],
  'block.wood.step': [-8.22, -6.84, -6.53, -8.43],
  'block.wood.break': [-9.64, -8.43],
  'block.wood.place': [-6.44, -5.81],
  'block.glass.step': [-4.47, -5.07, -3.38, -4.31],
  'block.glass.break': [-8.2, -8.06],
  'block.glass.place': [-4.88, -4.25],
  'fluid.water.splash': [2.31, 1.72, 1.14],
  'fluid.water.stroke': [-5.77, -4.51, -5.08],
  'block.grass.step': [-4.38, -3.59, -3.8, -5.35],
  'block.grass.break': [-3.34, -3.72],
  'block.grass.place': [0.12, 0.36],
  'block.sand.step': [2.35, 2.6, 2.44, 2.62],
  'block.sand.break': [1.27, 1.05],
  'block.sand.place': [1.86, 1.52],
  'block.snow.step': [-0.22, -0.56, 0.77, 0.78],
  'block.snow.break': [-1.28, -0.97],
  'block.snow.place': [0.03, -0.38],
  'block.dirt.step': [1.08, 1.09, -0.34, 0.57],
  'block.dirt.break': [-2.33, -0.89],
  'block.dirt.place': [-0.02, -0.09],
  'block.mud.step': [2.59, 2.66, 2.87, 3.65],
  'block.mud.break': [1.23, 0.6],
  'block.mud.place': [2.04, 0.9],
  'block.gravel.step': [3.66, 4.09, 3.71, 3.9],
  'block.gravel.break': [2.87, 2.63],
  'block.gravel.place': [3.19, 2.79],
  'block.ash.step': [7.74, 8.13, 7.93, 7.96],
  'block.ash.break': [6.29, 6.24],
  'block.ash.place': [5.37, 5.44],
  'block.abyss.step': [6.3, 5.52, 5.95, 6.67],
  'block.abyss.break': [0.46, 0.77],
  'block.abyss.place': [6.28, 6.19],
  'block.wool.step': [0.43, -1.08, 0.95, 0.51],
  'block.wool.break': [0.31, -0.15],
  'block.wool.place': [-0.66, 1.55],
  'fluid.lava.splash': [7.77],
  'fluid.lava.stroke': [-2.71, -1.59],
  'ambient.cave.still': [-8.22],
  'ambient.cave.drop': [-14.98, -13.62, -11.4, -13.41, -14.02, -14.14],
};
