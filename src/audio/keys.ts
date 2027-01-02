/** The sounds' names, how many variants each has, and their seeds (SP8c1 spec §4.1, §4.2, §8.1). */
import { deriveSeed, type Seed64 } from '../core/hash';
import { seedFromInput } from '../core/seed';

/** Ten of the blocks' `SOUND` groups, and two of our own: `mud` and `ash`. */
export const SOUND_SETS = ['stone', 'grass', 'sand', 'wood', 'snow', 'glass', 'dirt', 'gravel', 'abyss', 'wool', 'mud', 'ash'] as const;
export const BLOCK_ACTS = ['step', 'break', 'place'] as const;
export const ECHO_IDS = ['tunnel', 'cave', 'air'] as const;
export const PLACES = ['meadow', 'forest', 'forest-night', 'jungle', 'swamp', 'savanna', 'desert', 'snow', 'mountain', 'coast',
  'river', 'volcano', 'cave', 'lush-cave', 'dripstone-cave', 'abyss'] as const;
/** What has a weight in the mix, in the order of a weight's index; 'sky' is the high wind. */
export const UNITS = [...PLACES, 'sky'] as const;

export type SoundSet = (typeof SOUND_SETS)[number];
export type BlockAct = (typeof BLOCK_ACTS)[number];
export type EchoId = (typeof ECHO_IDS)[number];
export type PlaceId = (typeof PLACES)[number];
export type UnitId = (typeof UNITS)[number];
export type FluidKind = 'water' | 'lava';
export type SoundKey = `block.${SoundSet}.${BlockAct}` | `fluid.${FluidKind}.${'splash' | 'stroke'}` | `echo.${EchoId}` | `ambient.${PlaceId}.${string}`;

/** Each block key by its set and act, so that a step builds no string. */
export const BLOCK_KEY = Object.fromEntries(SOUND_SETS.map((set) =>
  [set, Object.fromEntries(BLOCK_ACTS.map((act) => [act, `block.${set}.${act}`]))],
)) as Readonly<Record<SoundSet, Readonly<Record<BlockAct, SoundKey>>>>;

const ACT_VARIANTS: Readonly<Record<BlockAct, number>> = { step: 4, break: 2, place: 2 };

const VARIANTS: ReadonlyMap<SoundKey, number> = new Map<SoundKey, number>([
  ...SOUND_SETS.flatMap((set) => BLOCK_ACTS.map((act) => [BLOCK_KEY[set][act], ACT_VARIANTS[act]] as const)),
  ['fluid.water.splash', 3], ['fluid.water.stroke', 3], ['fluid.lava.splash', 1], ['fluid.lava.stroke', 2],
  ...ECHO_IDS.map((id) => [`echo.${id}`, 1] as const),
]);

/** How many variants a key has. An `ambient.` key throws: its place's table holds the number. */
export function variantsOf(key: SoundKey): number {
  const n = VARIANTS.get(key);
  if (n === undefined) throw new RangeError(`${key}: no number of variants here`);
  return n;
}

/** Every sound's seed comes from this and its key, never from the world. */
export const AUDIO_SEED: Seed64 = seedFromInput('sp8c-audio');

/** The seed of one draw of a variant. */
export function soundSeed(key: SoundKey, variant: number, draw: number): number {
  return deriveSeed(AUDIO_SEED, `${key}/${variant}/${draw}`);
}
