/** Every sound by its key and variant, made from its recipe and brought to its level (SP8c1 spec §4.1, §4.2, §8.1). */
import { createFnv64, hex64 } from '../../core/hash';
import { soundSeed, type SoundKey } from '../keys';
import { createRand } from '../rand';
import type { MadeSound, Rand, SoundRef } from '../types';
import { HARD_RECIPES } from './blocks/hard';
import { RELATIVE_RECIPES } from './blocks/relatives';
import { SOFT_RECIPES } from './blocks/soft';
import { WATER_RECIPES } from './blocks/water';
import { DRAWS, GAINS } from './draws';
import { ECHO_RECIPES } from './echoes';
import { db, kitAt } from './kit';
import { CAVE_RECIPES } from './places/caves';
import { DRY_RECIPES } from './places/dry';
import { MOUNTAIN_RECIPES } from './places/mountain';
import { SHORE_RECIPES } from './places/shore';
import { WET_RECIPES } from './places/wet';
import { WOOD_RECIPES } from './places/woods';

const KIT = kitAt;
const DB = db;
const FNV = createFnv64;
const HEX = hex64;
const RAND = createRand;
const SEED = soundSeed;
const DRAW_OF = DRAWS;
const GAIN_OF = GAINS;
const ECHOES = ECHO_RECIPES;
const HARD = HARD_RECIPES;
const WATER = WATER_RECIPES;
const SOFT = SOFT_RECIPES;
const RELATIVES = RELATIVE_RECIPES;
const CAVES = CAVE_RECIPES;
const WOODS = WOOD_RECIPES;
const SHORE = SHORE_RECIPES;
const DRY = DRY_RECIPES;
const WET = WET_RECIPES;
const MOUNTAIN = MOUNTAIN_RECIPES;

/** A variant's sound, before its level; `variant` counts from 0. */
export type Recipe = (r: Rand, variant: number) => MadeSound;

/** Each recipe file adds its rows here. */
export const RECIPES: ReadonlyMap<SoundKey, { readonly variants: number; readonly make: Recipe }> = new Map([
  ...ECHOES, ...HARD, ...WATER, ...SOFT, ...RELATIVES, ...CAVES, ...WOODS, ...SHORE, ...DRY, ...WET, ...MOUNTAIN,
]);

/** dBFS. A game full of sounds needs the room over it. */
const CEILING = -7.5;

/** Every variant of every key, in the order of `RECIPES`. */
export function allRefs(): SoundRef[] {
  return [...RECIPES].flatMap(([key, { variants }]) => Array.from({ length: variants }, (_, variant) => ({ key, variant })));
}

/**
 * The gain, then, for a single sound that is over it still, the ceiling; two channels are turned down as one. A bed is
 * left alone, as the limiter would open its seam; of the `ambient.` keys it is the one with a single variant.
 */
export function atLevel(key: SoundKey, variants: number, s: MadeSound, gainDb: number): MadeSound {
  const k = KIT(s.rate), g = DB(gainDb), channels = gainDb === 0 ? s.channels : s.channels.map((x) => k.gain(x, g));
  const single = key.startsWith('block.') || key.startsWith('fluid.') || (key.startsWith('ambient.') && variants > 1);
  if (!single || channels.every((x) => k.peak(x) <= DB(CEILING))) return { rate: s.rate, channels };
  const [a, b] = channels, o = { ceiling: CEILING };
  return { rate: s.rate, channels: b === undefined ? [k.limit(a, o)] : k.limitPair([a, b], o) };
}

/** The sound of `ref`: always the same bytes. `draw`: the one `DRAWS` names. Throws on an unknown key or variant. */
export function makeSound({ key, variant }: SoundRef, draw: number = DRAW_OF[key]?.[variant] ?? 0): MadeSound {
  const row = RECIPES.get(key);
  if (row === undefined) throw new RangeError(`${key}: no such sound`);
  if (!Number.isInteger(variant) || variant < 0 || variant >= row.variants) throw new RangeError(`${key}: no variant ${variant}`);
  return atLevel(key, row.variants, row.make(RAND(SEED(key, variant, draw)), variant), GAIN_OF[key]?.[variant] ?? 0);
}

/** 16 hex digits of the rate, the channel count and the samples' bytes, little end first as every engine here keeps them. */
export function soundPrint(s: MadeSound): string {
  const h = FNV().updateU32LE(s.rate).updateU32LE(s.channels.length);
  for (const x of s.channels) h.update(new Uint8Array(x.buffer, x.byteOffset, x.byteLength));
  return HEX(h.digest());
}
