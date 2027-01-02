/**
 * The sound tool's work (SP8c1 spec §4.2, §8.2); `test/tools/sound.ts` bundles it and runs it.
 *
 * - `levels [--key <prefix>]` measures every sound whose key begins so, and prints for each variant its level now, the one
 *   it should have and the gain that brings it there; then the rows of `GAINS` in `src/audio/synth/draws.ts`, to paste.
 *   A new row of `DRAWS` asks for a new one of `GAINS`. Gives 1 when a sound cannot be brought to its level, or there is none.
 */
import { parseArgs } from 'node:util';
import { soundSeed, type BlockAct, type SoundKey, type SoundSet } from '../../src/audio/keys';
import { createRand } from '../../src/audio/rand';
import { DRAWS } from '../../src/audio/synth/draws';
import { atLevel, makeSound, RECIPES } from '../../src/audio/synth/index';
import type { MadeSound, SoundRef } from '../../src/audio/types';
import { soundName } from './soundLock';
import { loudness, peakDb } from './soundMeasure';

/** What a level is: LUFS of the whole, LUFS of its loudest 0.4 s, or dBFS of its largest sample. */
export interface LevelTarget { readonly by: 'integrated' | 'max' | 'peak'; readonly db: number }

/** The levels the user heard, by act; then how much less by material: a relative as its parent. */
const LEVEL: Readonly<Record<BlockAct | 'splash' | 'stroke', number>> = { step: -26, break: -23, place: -25, splash: -23, stroke: -27 };
const TRIM: Readonly<Record<SoundSet, number>> = {
  stone: 0, abyss: 0, wood: 0, glass: -1, sand: -1, gravel: -1, ash: -1, grass: -1.5, dirt: -1.5, mud: -1.5, snow: -1.5, wool: -1.5,
};
const BED = -26;
const LOOSE = -30;
/** An ember is a crack with little in it: its loudest 0.4 s would say nothing. */
const PEAKS: ReadonlyMap<SoundKey, number> = new Map([['ambient.volcano.ember', -7.5]]);

/** A place's layer that plays on without a break: the `ambient.` key with one variant, as for `atLevel`. */
export const isBed = (key: SoundKey, variants: number): boolean => key.startsWith('ambient.') && variants === 1;

/** The level `GAINS` brings a sound to; null for an echo, whose level is the player's. Throws on a place's layer without a recipe. */
export function levelTarget({ key }: SoundRef): LevelTarget | null {
  const peak = PEAKS.get(key);
  if (peak !== undefined) return { by: 'peak', db: peak };
  const [kind, of, act] = key.split('.');
  if (kind === 'echo') return null;
  if (kind === 'block') return { by: 'max', db: LEVEL[act as BlockAct] + TRIM[of as SoundSet] };
  if (kind === 'fluid') return { by: 'max', db: LEVEL[act as 'splash' | 'stroke'] };
  const row = RECIPES.get(key);
  if (row === undefined) throw new RangeError(`${key}: no such sound`);
  return isBed(key, row.variants) ? { by: 'integrated', db: BED } : { by: 'max', db: LOOSE };
}

/** A sound's level, measured as its target is. */
export const levelOf = (s: MadeSound, by: LevelTarget['by']): number => (by === 'peak' ? peakDb(s.channels) : loudness(s.channels, s.rate)[by]);

/** dB: near enough to the level. The limiter takes some of a gain back, so it may go round this many times. */
const NEAR = 0.05;
const ROUNDS = 5;

/** The gain, dB at two decimals, that brings `raw`, a sound as its recipe gives it, to its level; `db`: what it has then. */
export function gainTo(key: SoundKey, variants: number, raw: MadeSound, target: LevelTarget): { gainDb: number; db: number } {
  let gainDb = 0, db = levelOf(raw, target.by);
  for (let i = 0; i < ROUNDS && Number.isFinite(db) && Math.abs(target.db - db) > (i === 0 ? 0 : NEAR); i++) {
    gainDb = Math.round((gainDb + target.db - db) * 100) / 100;
    db = levelOf(atLevel(key, variants, raw, gainDb), target.by);
  }
  return { gainDb, db };
}

function levels(prefix: string): number {
  const rows: string[] = [];
  let missed = 0;
  for (const [key, { variants, make }] of RECIPES) {
    if (!key.startsWith(prefix) || levelTarget({ key, variant: 0 }) === null) continue;
    const gains: number[] = [];
    for (let variant = 0; variant < variants; variant++) {
      const ref = { key, variant }, target = levelTarget(ref)!, unit = target.by === 'peak' ? 'dBFS' : 'LUFS';
      const raw = make(createRand(soundSeed(key, variant, DRAWS[key]?.[variant] ?? 0)), variant);
      const { gainDb, db } = gainTo(key, variants, raw, target), near = Math.abs(db - target.db) <= NEAR;
      if (!near) missed++;
      gains.push(gainDb);
      console.log(`${soundName(ref)}: ${levelOf(makeSound(ref), target.by).toFixed(2)} ${unit} (${target.by}), target ${target.db}, `
        + `gain ${gainDb.toFixed(2)}${near ? '' : `: no nearer than ${db.toFixed(2)}`}`);
    }
    rows.push(`  '${key}': [${gains.join(', ')}],`);
  }
  if (rows.length === 0) {
    console.error(`no sound with a level of its own begins with '${prefix}'`);
    return 1;
  }
  console.log(`\nGAINS:\n${rows.join('\n')}`);
  return missed > 0 ? 1 : 0;
}

const USAGE = 'node test/tools/sound.ts levels [--key <prefix>]';

/** Runs the tool; gives the exit code: 2 when the command line is wrong. What a recipe throws goes on, with its stack. */
export function run(argv: readonly string[]): number {
  let prefix: string;
  try {
    const { values, positionals } = parseArgs({ args: [...argv], allowPositionals: true, options: { key: { type: 'string', default: '' } } });
    if (positionals.length !== 1 || positionals[0] !== 'levels') throw new TypeError('one command');
    prefix = values.key;
  } catch (e) {
    if (!(e instanceof TypeError)) throw e;
    console.error(`${e.message}\n${USAGE}`);
    return 2;
  }
  return levels(prefix);
}
