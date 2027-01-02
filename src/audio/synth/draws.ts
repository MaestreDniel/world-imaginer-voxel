/**
 * Two tables the sound tool prints, never written by hand (SP8c1 spec §4.2, §8.2): `node test/tools/sound.ts seeds`
 * gives the rows of `DRAWS`, then `levels` those of `GAINS`.
 */
import type { SoundKey } from '../keys';

/** The draw of each variant, chosen so that their average is nearest to the chosen sound's; absent: 0. */
export const DRAWS: Readonly<Partial<Record<SoundKey, readonly number[]>>> = {};

/** The gain of each variant, dB, that brings it to its level; absent: 0. */
export const GAINS: Readonly<Partial<Record<SoundKey, readonly number[]>>> = {};
