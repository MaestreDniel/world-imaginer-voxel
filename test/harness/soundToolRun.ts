/**
 * The sound tool's work (SP8c1 spec §4.2, §8.2); `test/tools/sound.ts` bundles it and runs it.
 *
 * - `levels [--key <prefix>]` measures every sound whose key begins so, and prints for each variant its level now, the one
 *   it should have and the gain that brings it there; then the rows of `GAINS` in `src/audio/synth/draws.ts`, to paste.
 *   A new row of `DRAWS` asks for a new one of `GAINS`. Then, for each whole place among them whose GAINS are in, the
 *   `level` of each layer for its row in `PLACE_SPECS`. Gives 1 when a sound cannot be brought to its level, or there is
 *   none, and when a layer or a place has no figure.
 * - `seeds --key <prefix> [--draws 16]` picks for each of those sounds, beds aside, the draws whose average comes nearest to
 *   the chosen sound's figure, and prints how near, then the rows of `DRAWS` and `GAINS`. Gives 1 when one has no figure.
 * - `clips --out <dir> [--place <id>] [--blocks] [--seconds 120]` writes a 16-bit WAV for each place, or for that one, at its
 *   own loudness: to listen to beside the chosen ones. `--blocks`: and one for each set of blocks, water and lava. Gives 2, and
 *   writes nothing, when the folder is in a git work tree: no audio enters a repository. Gives 1 when there is none to write.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { BLOCK_KEY, SOUND_SETS, soundSeed, UNITS, variantsOf, type BlockAct, type SoundKey, type SoundSet, type UnitId } from '../../src/audio/keys';
import { PLACE_SPECS } from '../../src/audio/places/index';
import { createRand } from '../../src/audio/rand';
import { DRAWS, GAINS } from '../../src/audio/synth/draws';
import { atLevel, makeSound, RECIPES } from '../../src/audio/synth/index';
import type { MadeSound, PlaceSpec, SoundRef } from '../../src/audio/types';
import { compare, FIGURES } from './soundFigures';
import { soundName } from './soundLock';
import { loudness, peakDb, thirds, toRate } from './soundMeasure';
import { madeOnce, mixLayer, mixPlace, type MixOptions } from './soundMixer';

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
/** dB under the loudest variant of its sound: the abyss's knocks, under its drops; an ember by its size, a speck faint and a knot of resin loud. */
const UNDER: ReadonlyMap<string, number> = new Map([
  ['ambient.abyss.far#2', 4], ['ambient.abyss.far#3', 4],
  ...[8.5, 7.5, 5.5, 2.5, 2, 0.5, 8.5, 0].map((db, variant) => [`ambient.volcano.ember#${variant}`, db] as const),
]);

/** A place's layer that plays on without a break: the `ambient.` key with one variant, as for `atLevel`. */
export const isBed = (key: SoundKey, variants: number): boolean => key.startsWith('ambient.') && variants === 1;

/** The level `GAINS` brings a sound to; null for an echo, whose level is the player's. Throws on a place's layer without a recipe. */
export function levelTarget(ref: SoundRef): LevelTarget | null {
  const { key } = ref, peak = PEAKS.get(key), under = UNDER.get(soundName(ref)) ?? 0;
  if (peak !== undefined) return { by: 'peak', db: peak - under };
  const [kind, of, act] = key.split('.');
  if (kind === 'echo') return null;
  if (kind === 'block') return { by: 'max', db: LEVEL[act as BlockAct] + TRIM[of as SoundSet] };
  if (kind === 'fluid') return { by: 'max', db: LEVEL[act as 'splash' | 'stroke'] };
  const row = RECIPES.get(key);
  if (row === undefined) throw new RangeError(`${key}: no such sound`);
  return isBed(key, row.variants) ? { by: 'integrated', db: BED } : { by: 'max', db: LOOSE - under };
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

const powersOf = new WeakMap<MadeSound, readonly number[]>();
/** The power in each third of a sound brought to one loudness, 0 LUFS in its loudest 0.4 s; taken once for each. */
function powers(s: MadeSound): readonly number[] {
  let p = powersOf.get(s);
  if (p === undefined) {
    const { max } = loudness(s.channels, s.rate);
    powersOf.set(s, p = thirds(s.channels, s.rate).map((v) => 10 ** ((v - max) / 10)));
  }
  return p;
}

/** dB: several sounds' power, averaged. */
const average = (list: readonly (readonly number[])[]): number[] =>
  list[0]!.map((_, i) => 10 * Math.log10(list.reduce((sum, p) => sum + p[i]!, 0) / list.length));

/** The thirds of a sound: its variants averaged in power, each brought to one loudness first, as in `FIGURES`. */
export function meanThirds(key: SoundKey): number[] {
  return average(Array.from({ length: RECIPES.get(key)?.variants ?? 1 }, (_, variant) => powers(madeOnce({ key, variant }))));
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

/** What the places are mixed at, here and in `test/unit/soundPlaces.test.ts`. */
const PLAYED = 48000;
const SEED = 1;
const MIX: MixOptions = { seconds: 120, seed: SEED };

/** A layer's own name, or that of the loops it is one of: `surf1` is of `surf` where the figures have it as one. */
function figureLayer(place: string, layer: string): string {
  const loops = layer.replace(/\d+$/, '');
  return FIGURES[`layer.${place}.${layer}`] === undefined && FIGURES[`layer.${place}.${loops}`] !== undefined ? loops : layer;
}

function addTo(out: Float32Array, x: Float32Array, gain: number): void {
  for (let i = 0; i < out.length; i++) out[i]! += x[i]! * gain;
}

/**
 * Prints the `level` of each layer of a place: first each as loud, in its place, as its figure, then all moved alike until the
 * place is as loud as its own. Loops with one figure for them all reach it together, and keep the distances their recipes
 * give them, which `GAINS` took away. False when a figure is missing.
 */
export function placeLevels(spec: PlaceSpec, o: MixOptions = MIX): boolean {
  const { place } = spec, whole = FIGURES[`place.${place}`], level = new Map<string, number>();
  const sum = [0, 1].map(() => new Float32Array(o.seconds * PLAYED));
  let missing = whole === undefined;
  if (missing) console.error(`${place}: no figure`);
  // A figure's `loudest` is a sound's own, before `vary`.
  const even: PlaceSpec = { ...spec, loose: spec.loose.map((l) => ({ ...l, vary: [0, 0] })) };
  const named = Map.groupBy([...spec.beds, ...spec.loose], ({ layer }) => figureLayer(place, layer));
  for (const [name, layers] of named) {
    const all = FIGURES[`layer.${place}.${name}`], one = FIGURES[`loose.${place}.${name}`];
    if (all === undefined && one === undefined) {
      console.error(`${place}.${name}: no figure`);
      missing = true;
      continue;
    }
    const loops = name !== layers[0]!.layer;
    const now = new Map(layers.map(({ layer, level: at }) => [layer, loops ? -(GAINS[`ambient.${place}.${layer}`]?.[0] ?? 0) : at]));
    const at = (s: PlaceSpec): PlaceSpec => ({ ...s, beds: s.beds.map((b) => ({ ...b, level: now.get(b.layer) ?? b.level })) });
    const mixed = (s: PlaceSpec): Float32Array[] => layers.map(({ layer }) => mixLayer(at(s), layer, o))
      .reduce((a, x) => (a.forEach((side, c) => addTo(side, x[c]!, 1)), a));
    const mix = mixed(spec), by = all === undefined ? 'max' : 'integrated', target = all?.lufs ?? one!.loudest;
    const is = loudness(all === undefined ? mixed(even) : mix, PLAYED)[by], more = target - is, gain = 10 ** (more / 20);
    for (const [layer, v] of now) level.set(layer, v + more);
    sum.forEach((x, c) => addTo(x, mix[c]!, gain));
    console.log(`${place}.${name}: ${is.toFixed(2)} LUFS (${by}) in its place, target ${target}`);
  }
  if (missing) return false;
  const is = loudness(sum, PLAYED).integrated, lacks = whole!.lufs - is;
  console.log(`${place}: then ${is.toFixed(2)} LUFS, target ${whole!.lufs}\n\nlevel, in the row of ${place}:`);
  for (const [layer, v] of level) console.log(`  ${layer}: ${Math.round((v + lacks) * 100) / 100}`);
  return true;
}

function levels(prefix: string): number {
  const rows: string[] = [], stale = new Set<SoundKey>();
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
    if (gains.some((g, variant) => Math.abs(g - (GAINS[key]?.[variant] ?? 0)) > NEAR)) stale.add(key);
  }
  if (rows.length === 0) {
    console.error(`no sound with a level of its own begins with '${prefix}'`);
    return 1;
  }
  console.log(`\nGAINS:\n${rows.join('\n')}`);
  for (const spec of Object.values(PLACE_SPECS)) {
    const of = `ambient.${spec.place}.`;
    if (!of.startsWith(prefix)) continue;
    console.log('');
    if ([...stale].some((key) => key.startsWith(of))) console.log(`${spec.place}: put these GAINS in, then run this again for its levels`);
    else if (!placeLevels(spec)) missed++;
  }
  return missed > 0 ? 1 : 0;
}

/** Whether a folder, made or still to be made, is in a git work tree; true too when git cannot tell. */
function inWorkTree(dir: string): boolean {
  let at = resolve(dir);
  while (!existsSync(at)) at = dirname(at);
  // Without the variables that would point git at another repository.
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_')));
  const git = spawnSync('git', ['-C', at, 'rev-parse', '--is-inside-work-tree'], { encoding: 'utf8', env: { ...env, LC_ALL: 'C' } });
  return git.status === 0 ? git.stdout.trim() === 'true' : !/not a git repository/.test(git.stderr ?? '');
}

/** A 16-bit WAV at 48 kHz. */
function wav(channels: readonly Float32Array[]): Buffer {
  const n = channels[0]!.length, frame = 2 * channels.length, b = Buffer.alloc(44 + n * frame);
  b.write('RIFF', 0, 'latin1');
  b.writeUInt32LE(b.length - 8, 4);
  b.write('WAVEfmt ', 8, 'latin1');
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(channels.length, 22);
  b.writeUInt32LE(PLAYED, 24);
  b.writeUInt32LE(PLAYED * frame, 28);
  b.writeUInt16LE(frame, 32);
  b.writeUInt16LE(16, 34);
  b.write('data', 36, 'latin1');
  b.writeUInt32LE(n * frame, 40);
  channels.forEach((x, c) => {
    for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, x[i]!)) * 32767), 44 + i * frame + 2 * c);
  });
  return b;
}

/** Seconds from one step to the next, and before a break, a place and a splash. */
const STEP_S = 0.35;
const REST_S = 0.8;

/** Four steps (strokes), then what else the set does. */
function blockClip(step: SoundKey, rest: readonly SoundKey[]): Float32Array {
  const list = [...Array.from({ length: 4 }, (_, i) => ({ key: step, variant: i % variantsOf(step), at: i * STEP_S })),
    ...rest.map((key, i) => ({ key, variant: 0, at: 3 * STEP_S + (i + 1) * REST_S }))]
    .map(({ at, ...ref }) => {
      const { rate, channels } = makeSound(ref);
      return { at: Math.round(at * PLAYED), x: toRate(channels[0]!, rate, PLAYED) };
    });
  const y = new Float32Array(Math.max(...list.map(({ at, x }) => at + x.length)));
  for (const { at, x } of list) x.forEach((v, i) => { y[at + i]! += v; });
  return y;
}

function clips(dir: string, place: UnitId | undefined, blocks: boolean, seconds: number): number {
  if (inWorkTree(dir)) {
    console.error(`${dir}: in a git work tree, where no audio may be`);
    return 2;
  }
  const o: MixOptions = { seconds, seed: SEED }, list: [string, () => readonly Float32Array[]][] = [];
  for (const u of place === undefined ? UNITS : [place]) {
    if (u === 'sky' ? PLACE_SPECS.mountain === undefined : PLACE_SPECS[u] === undefined) continue;
    list.push([u, () => mixPlace(u, o)]);
    if (u === 'forest-night') list.push([`${u}-cold`, () => mixPlace(u, { ...o, coldNight: true })]);
  }
  if (blocks) {
    for (const set of SOUND_SETS) list.push([`block-${set}`, () => [blockClip(BLOCK_KEY[set].step, [BLOCK_KEY[set].break, BLOCK_KEY[set].place])]]);
    for (const fluid of ['water', 'lava'] as const) list.push([`block-${fluid}`, () => [blockClip(`fluid.${fluid}.stroke`, [`fluid.${fluid}.splash`])]]);
  }
  if (list.length === 0) {
    console.error(`${place ?? 'no place'}: no row yet, so nothing to write`);
    return 1;
  }
  mkdirSync(dir, { recursive: true });
  for (const [name, make] of list) {
    const x = make(), path = join(dir, `${name}.wav`);
    writeFileSync(path, wav(x));
    console.log(`${path}: ${loudness(x, PLAYED).integrated.toFixed(1)} LUFS`);
  }
  return 0;
}

const USAGE = `node test/tools/sound.ts levels [--key <prefix>]
node test/tools/sound.ts seeds --key <prefix> [--draws 16]
node test/tools/sound.ts clips --out <dir> [--place <id>] [--blocks] [--seconds 120]`;

/** The options each command takes. */
const TAKES: Readonly<Record<string, readonly string[]>> = {
  levels: ['key'], seeds: ['key', 'draws'], clips: ['out', 'place', 'blocks', 'seconds'],
};

/** The command, ready to run. Throws `TypeError` when the command line is wrong. */
function parse(argv: readonly string[]): () => number {
  const { values, positionals } = parseArgs({
    args: [...argv], allowPositionals: true, options: {
      key: { type: 'string' }, draws: { type: 'string' },
      out: { type: 'string' }, place: { type: 'string' }, blocks: { type: 'boolean' }, seconds: { type: 'string' },
    },
  });
  const [command = ''] = positionals, takes = TAKES[command];
  if (positionals.length !== 1 || takes === undefined) throw new TypeError('one command');
  const other = Object.keys(values).find((name) => !takes.includes(name));
  if (other !== undefined) throw new TypeError(`\`${command}\` takes no --${other}`);
  const { key, draws = '16', out, place, blocks = false, seconds = '120' } = values;
  if (command === 'levels') return () => levels(key ?? '');
  if (command === 'seeds') {
    if (key === undefined) throw new TypeError('`seeds` needs --key');
    if (!/^[1-9]\d*$/.test(draws)) throw new TypeError(`--draws ${draws}: not a number of draws`);
    return () => seeds(key, Number(draws));
  }
  if (out === undefined || out === '') throw new TypeError('`clips` needs --out');
  if (!/^[1-9]\d*$/.test(seconds)) throw new TypeError(`--seconds ${seconds}: not a number of seconds`);
  const unit = UNITS.find((u) => u === place);
  if (place !== undefined && unit === undefined) throw new TypeError(`--place ${place}: no such place`);
  return () => clips(out, unit, blocks, Number(seconds));
}

/** Runs the tool; gives the exit code: 2 when the command line is wrong, or `clips` may not write there. What a recipe throws goes on, with its stack. */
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
