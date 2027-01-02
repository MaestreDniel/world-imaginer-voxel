/**
 * The sound tool's work (SP8c1 spec §4.2, §8.2); `test/tools/sound.ts` bundles it and runs it.
 *
 * - `levels [--key <prefix>]` measures every sound whose key begins so, and prints for each variant its level now, the one
 *   it should have and the gain that brings it there; then the rows of `GAINS` in `src/audio/synth/draws.ts`, to paste.
 *   A new row of `DRAWS` asks for a new one of `GAINS`. Gives 1 when a sound cannot be brought to its level, or there is none.
 * - `seeds --key <prefix> [--draws 16]` picks for each of those sounds, beds aside, the draws whose average comes nearest to
 *   the chosen sound's figure, and prints how near, then the rows of `DRAWS` and `GAINS`. Gives 1 when one has no figure.
 */
import { parseArgs } from 'node:util';
import { soundSeed, type BlockAct, type SoundKey, type SoundSet } from '../../src/audio/keys';
import { createRand } from '../../src/audio/rand';
import { DRAWS } from '../../src/audio/synth/draws';
import { atLevel, makeSound, RECIPES } from '../../src/audio/synth/index';
import type { MadeSound, SoundRef } from '../../src/audio/types';
import { compare, FIGURES } from './soundFigures';
import { soundName } from './soundLock';
import { loudness, peakDb, thirds } from './soundMeasure';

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

/** The power in each third of a sound brought to one loudness, 0 LUFS in its loudest 0.4 s. */
function powers(s: MadeSound): number[] {
  const { max } = loudness(s.channels, s.rate);
  return thirds(s.channels, s.rate).map((v) => 10 ** ((v - max) / 10));
}

/** dB: several sounds' power, averaged. */
const average = (list: readonly (readonly number[])[]): number[] =>
  list[0]!.map((_, i) => 10 * Math.log10(list.reduce((sum, p) => sum + p[i]!, 0) / list.length));

/** The thirds of a sound: its variants averaged in power, each brought to one loudness first, as in `FIGURES`. */
export function meanThirds(key: SoundKey): number[] {
  return average(Array.from({ length: RECIPES.get(key)?.variants ?? 1 }, (_, variant) => powers(makeSound({ key, variant }))));
}

/** The name in `FIGURES` of a block's, a fluid's or a loose sound. */
const figureKey = (key: SoundKey): string => key.replace(/^ambient\./, 'loose.');
/** Hz: blocks and loose sounds are compared from here. */
const FROM = 100;

/** What `pickDraws` found: a draw and its gain for each variant, and how far their average is from the figure, dB. */
export interface Picked { readonly draws: readonly number[]; readonly gains: readonly number[]; readonly mean: number; readonly worst: number; readonly atHz: number }

type Off = ReturnType<typeof compare>;

/**
 * A draw for each variant, of `draws`: from draw 0 for all, it changes one at a time to the best there is, the least mean and
 * then the least worst, until a round changes nothing. `off`: how far a set is from the figure.
 */
export function nearest(variants: number, draws: number, off: (set: readonly number[]) => Off): Off & { readonly draws: readonly number[] } {
  let best = Array.from({ length: variants }, () => 0), now = off(best);
  for (let changed = true; changed;) {
    changed = false;
    for (let variant = 0; variant < variants; variant++) for (let draw = 0; draw < draws; draw++) {
      const set = best.with(variant, draw), then = off(set);
      if (then.mean < now.mean || (then.mean === now.mean && then.worst < now.worst)) [best, now, changed] = [set, then, true];
    }
  }
  return { draws: best, ...now };
}

/** Of `draws` draws for each variant, those whose average is nearest to the sound's figure, by `nearest`. Throws without a figure. */
export function pickDraws(key: SoundKey, draws: number): Picked {
  const row = RECIPES.get(key), figure = FIGURES[figureKey(key)];
  if (row === undefined) throw new RangeError(`${key}: no such sound`);
  if (figure === undefined) throw new RangeError(`${key}: no figure`);
  // Each as the game would have it: at its level, under its ceiling.
  const made = Array.from({ length: row.variants }, (_, variant) => Array.from({ length: draws }, (_, draw) => {
    const raw = row.make(createRand(soundSeed(key, variant, draw)), variant), { gainDb } = gainTo(key, row.variants, raw, levelTarget({ key, variant })!);
    return { gainDb, powers: powers(atLevel(key, row.variants, raw, gainDb)) };
  }));
  const best = nearest(row.variants, draws, (set) => compare(average(set.map((draw, v) => made[v]![draw]!.powers)), figure, FROM));
  return { ...best, gains: best.draws.map((draw, v) => made[v]![draw]!.gainDb) };
}

const tableRow = (key: SoundKey, values: readonly number[]): string => `  '${key}': [${values.join(', ')}],`;

function seeds(prefix: string, draws: number): number {
  const drawRows: string[] = [], gainRows: string[] = [];
  let missing = 0;
  for (const [key, { variants }] of RECIPES) {
    // An echo has no draw to pick, and a bed is compared in its place.
    if (!key.startsWith(prefix) || key.startsWith('echo.') || isBed(key, variants)) continue;
    if (FIGURES[figureKey(key)] === undefined) {
      console.error(`${key}: no figure`);
      missing++;
      continue;
    }
    const p = pickDraws(key, draws);
    console.log(`${key}: mean ${p.mean.toFixed(2)} dB, worst ${p.worst.toFixed(2)} at ${p.atHz} Hz`);
    drawRows.push(tableRow(key, p.draws));
    gainRows.push(tableRow(key, p.gains));
  }
  if (drawRows.length > 0) console.log(`\nDRAWS:\n${drawRows.join('\n')}\n\nGAINS:\n${gainRows.join('\n')}`);
  else if (missing === 0) console.error(`no sound whose draws can be picked begins with '${prefix}'`);
  return missing > 0 || drawRows.length === 0 ? 1 : 0;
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
    rows.push(tableRow(key, gains));
  }
  if (rows.length === 0) {
    console.error(`no sound with a level of its own begins with '${prefix}'`);
    return 1;
  }
  console.log(`\nGAINS:\n${rows.join('\n')}`);
  return missed > 0 ? 1 : 0;
}

const USAGE = `node test/tools/sound.ts levels [--key <prefix>]
node test/tools/sound.ts seeds --key <prefix> [--draws 16]`;

/** The command, ready to run. Throws `TypeError` when the command line is wrong. */
function parse(argv: readonly string[]): () => number {
  const { values: { key, draws }, positionals } = parseArgs({
    args: [...argv], allowPositionals: true, options: { key: { type: 'string' }, draws: { type: 'string' } },
  });
  const [command] = positionals;
  if (positionals.length !== 1 || (command !== 'levels' && command !== 'seeds')) throw new TypeError('one command');
  if (command === 'levels') {
    if (draws !== undefined) throw new TypeError('`levels` takes no --draws');
    return () => levels(key ?? '');
  }
  if (key === undefined) throw new TypeError('`seeds` needs --key');
  if (draws !== undefined && !/^[1-9]\d*$/.test(draws)) throw new TypeError(`--draws ${draws}: not a number of draws`);
  return () => seeds(key, Number(draws ?? 16));
}

/** Runs the tool; gives the exit code: 2 when the command line is wrong. What a recipe throws goes on, with its stack. */
export function run(argv: readonly string[]): number {
  let command: () => number;
  try {
    command = parse(argv);
  } catch (e) {
    if (!(e instanceof TypeError)) throw e;
    console.error(`${e.message}\n${USAGE}`);
    return 2;
  }
  return command();
}
