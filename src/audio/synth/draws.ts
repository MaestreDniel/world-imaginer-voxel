/**
 * Two tables the sound tool prints, never written by hand (SP8c1 spec §4.2, §8.2): `node test/tools/sound.ts seeds`
 * gives the rows of `DRAWS`, then `levels` those of `GAINS`.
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
};
