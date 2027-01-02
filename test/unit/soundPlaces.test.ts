/**
 * The places, mixed as the game plays them, against the chosen ones (SP8c1 spec §8.2); then the mixer itself, and the
 * tool's `levels` and `clips`, on made-up places. Too far from the chosen place: `node test/tools/sound.ts levels --key
 * ambient.<place>` prints its `level`s; what is still off is the recipes'.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { PLACES, type PlaceId, type SoundKey } from '../../src/audio/keys';
import { createMoments } from '../../src/audio/model/moments';
import { createMover, SKY_DB } from '../../src/audio/model/movement';
import { unitBytes, unitRefs } from '../../src/audio/model/stock';
import { PLACE_SPECS } from '../../src/audio/places/index';
import { createRand } from '../../src/audio/rand';
import { GAINS } from '../../src/audio/synth/draws';
import { allRefs, makeSound, RECIPES, soundPrint, type Recipe } from '../../src/audio/synth/index';
import { through } from '../../src/audio/synth/echoes';
import { kitAt, type Kit } from '../../src/audio/synth/kit';
import type { BedSpec, LooseSpec, PlaceSpec, Rate } from '../../src/audio/types';
import { ECHO_DB } from '../../src/sound/echoes';
import { compare, type Figure, FIGURES } from '../harness/soundFigures';
import { soundName } from '../harness/soundLock';
import { loudness, peakDb, THIRDS, thirds } from '../harness/soundMeasure';
import { madeOnce, mixLayer, mixPlace } from '../harness/soundMixer';
import { levelTarget, meanThirds, placeLevels, run } from '../harness/soundToolRun';

const RATE = 48000;
const MIX = { seconds: 120, seed: 1 } as const;
/** dB: a place's thirds. */
const OFF = 3;
type Misses = Readonly<Record<string, readonly [db: number, why: string]>>;
/**
 * The thirds of a place that stay further off, '<place>@<Hz>': by how many dB, and why. Each was told to the user; one that
 * moves by over 0.5 dB fails.
 */
const MISSES: Misses = {};

/** What is wrong with a place's thirds: those too far off, and the recorded ones that moved. */
function wrongThirds(place: string, got: readonly number[], figure: Figure, misses: Misses): string[] {
  const left = new Set(Object.keys(misses).filter((key) => key.startsWith(`${place}@`))), wrong: string[] = [];
  // The worst third, then the worst of the others, until none is too far and none recorded is left.
  for (let f = figure; f.thirds.some(Number.isFinite);) {
    const { worst, atHz } = compare(got, f, 63), key = `${place}@${atHz}`, was = misses[key]?.[0];
    if (worst <= OFF && left.size === 0) break;
    if (was === undefined ? worst > OFF : Math.abs(worst - was) > 0.5) wrong.push(`${key}: ${worst.toFixed(2)} dB off`);
    left.delete(key);
    f = { ...f, thirds: f.thirds.with(THIRDS.indexOf(atHz), -Infinity) };
  }
  return [...wrong, ...[...left].map((key) => `${key}: no such third`)];
}

const SPECS = Object.values(PLACE_SPECS);

type Heard = { thirds: readonly number[]; level: ReturnType<typeof loudness> };
const heard = new Map<PlaceId, Heard>();
/** What a place's mix measures, each mixed once: its samples are not kept. */
function hear(place: PlaceId): Heard {
  let h = heard.get(place);
  if (h === undefined) {
    const mix = mixPlace(place, MIX);
    heard.set(place, h = { thirds: thirds(mix, RATE), level: loudness(mix, RATE) });
  }
  return h;
}

/** A place's layers of single sounds, a run's last one among them, and how many come a minute. */
const singles = (spec: PlaceSpec): { layer: string; variants: number; perMinute: number }[] => spec.loose.flatMap((l) => {
  const end = l.run?.end;
  return [{ layer: l.layer, variants: l.variants, perMinute: l.perMinute },
    ...(end === undefined ? [] : [{ layer: end.layer, variants: end.variants, perMinute: l.perMinute * end.chance }])];
});

describe.each(SPECS.map((spec) => [spec.place, spec] as const))('%s', (place, spec) => {
  test('mixed for 120 s: its thirds, its loudness and its loudest moment are the chosen place\'s', () => {
    const figure = FIGURES[`place.${place}`]!, { thirds: got, level } = hear(place);
    expect(wrongThirds(place, got, figure, MISSES)).toEqual([]);
    // The abyss is nearly all silence: its loudest moment says what there is to say.
    if (place !== 'abyss') expect(Math.abs(level.integrated - figure.lufs), `${level.integrated.toFixed(2)} LUFS`).toBeLessThanOrEqual(0.5);
    expect(Math.abs(level.max - figure.loudest), `loudest ${level.max.toFixed(2)} LUFS`).toBeLessThanOrEqual(3);
  });

  test('its loose sounds: as many a minute as chosen; their variants, averaged, near the chosen ones: 2 dB in the mean, 5 at most', () => {
    for (const { layer, perMinute } of singles(spec)) {
      const figure = FIGURES[`loose.${place}.${layer}`]!, c = compare(meanThirds(`ambient.${place}.${layer}`), figure, 100);
      const what = `${layer}: mean ${c.mean.toFixed(2)}, worst ${c.worst.toFixed(2)} at ${c.atHz} Hz`;
      // The figure has one decimal.
      expect(Math.abs(perMinute - figure.perMinute![layer]!), layer).toBeLessThanOrEqual(0.05);
      expect(c.mean, what).toBeLessThanOrEqual(2);
      expect(c.worst, what).toBeLessThanOrEqual(5);
    }
  });

  test('the echo of its loose sounds lies 13 dB under them where the echo is the player\'s (D §6)', () => {
    for (const l of spec.loose) {
      if (l.echo?.to !== 'place') continue;
      const { to, db: share } = l.echo;
      const loudest = (echo: LooseSpec['echo']): number => loudness(mixLayer({ ...spec, loose: [{ ...l, echo }] }, l.layer, { seconds: 40, seed: 1 }), RATE).max;
      // 100 dB up, the dry sound is nothing beside its echo.
      const under = loudest(null) - (loudest({ to, db: share + 100 }) - 100);
      expect(Math.abs(under - 13), `${l.layer}: ${under.toFixed(2)} dB under`).toBeLessThanOrEqual(1);
    }
  });

  test('its recipes give what its row says: rate, seconds, channels and variants', () => {
    const check = (layer: string, rate: Rate, seconds: number, variants: number, stereo = false): void => {
      const key: SoundKey = `ambient.${place}.${layer}`;
      expect(RECIPES.get(key)?.variants, layer).toBe(variants);
      for (let variant = 0; variant < variants; variant++) {
        const s = madeOnce({ key, variant });
        expect([s.rate, s.channels.length], `${layer}#${variant}`).toEqual([rate, stereo ? 2 : 1]);
        for (const x of s.channels) expect(Math.abs(x.length - seconds * rate), `${layer}#${variant}`).toBeLessThanOrEqual(1);
      }
    };
    for (const b of spec.beds) check(b.layer, b.rate, b.seconds, 1, b.stereo);
    for (const l of spec.loose) {
      check(l.layer, l.rate, l.seconds, l.variants, l.stereo);
      if (l.run?.end !== undefined) check(l.run.end.layer, l.rate, l.run.end.seconds, l.run.end.variants, l.stereo);
    }
  });

  // With one, `atLevel` would take it for a bed and give it no ceiling.
  test('a loose sound has at least two variants', () => {
    for (const { layer, variants } of singles(spec)) expect(variants, layer).toBeGreaterThanOrEqual(2);
  });
});

test('the abyss: its knocks are made 4 dB under its drops', () => {
  expect([0, 1, 2, 3].map((variant) => levelTarget({ key: 'ambient.abyss.far', variant }))).toEqual([-30, -30, -34, -34].map((to) => ({ by: 'max', db: to })));
});

test('the night wood is as loud on a cold night, without its crickets, within 1 dB', () => {
  const warm = hear('forest-night').level.integrated, cold = loudness(mixPlace('forest-night', { ...MIX, coldNight: true }), RATE).integrated;
  expect(cold).not.toBe(warm);
  expect(Math.abs(cold - warm), `${warm.toFixed(2)} and ${cold.toFixed(2)} LUFS`).toBeLessThanOrEqual(1);
});

/** Hz: the octaves a moving colour is held in, each from its number to twice it. */
const OCTAVES = [100, 200, 400, 800, 1600, 3200] as const;
/**
 * dB, in blocks of 0.2 s, one each 0.1: `x`, 48 kHz, from 100 Hz up, then each of `OCTAVES`, by the filters the
 * trial's 1.5 dB was read with. They are 12 dB an octave: where the swell is low, the top octave holds much of what lies under it.
 */
function colour(x: Float32Array): number[][] {
  const k = kitAt(RATE), hop = RATE / 10, over = OCTAVES.map((hz) => k.hp(x, hz)), bands = [over[0]!, ...OCTAVES.map((hz, i) => k.lp(over[i]!, 2 * hz))];
  return Array.from({ length: x.length / hop - 1 }, (_, i) => bands.map((band) => db(rms(band, i * hop, (i + 2) * hop))));
}
/**
 * dB by `OCTAVES`: how far `got` lies over `want` on average, over the blocks of `want` within 25 dB of its loudest; then
 * over those of them where `swell`, by the 0.01 s, is above 0.5: the brightest loop is all but silent in the others.
 */
function colourOff(got: Float32Array, want: Float32Array, swell: readonly number[]): [all: number[], high: number[]] {
  const a = colour(got), b = colour(want), top = Math.max(...b.map(([all]) => all!));
  const loud = b.map((_, i) => i).filter((i) => b[i]![0]! > top - 25), high = loud.filter((i) => swell[(i + 1) * 10]! > 0.5);
  const mean = (at: readonly number[]): number[] => OCTAVES.map((_, o) => at.reduce((sum, i) => sum + a[i]![o + 1]! - b[i]![o + 1]!, 0) / at.length);
  return [mean(loud), mean(high)];
}

/** A filter that moves, as the trial's: what it makes of pink noise, its colour and its strength at each driver, 0…1. */
interface OneFilter {
  readonly make: (k: Kit, x: Float32Array, hz: Float32Array) => Float32Array;
  readonly hz: (driver: number) => number;
  readonly strength: (driver: number) => number;
  /** Strength to driver. */
  readonly driver: (strength: number) => number;
}
/** Holds the three loops `<loops>0` to `<loops>2` of a place, under its mover's gains for 40 s, to one filter that moves: 1.5 dB an octave. */
function holdToOne(spec: PlaceSpec, loops: string, one: OneFilter): void {
  const at = [0, 1, 2].map((i) => spec.beds.findIndex((b) => b.layer === `${loops}${i}`)), o = { seconds: 40, seed: 1 }, k = kitAt(RATE);
  // What `GAINS` took from each loop, its `level` gives back: one number is left for the three.
  const over = at.map((i) => spec.beds[i]!.level + GAINS[`ambient.${spec.place}.${spec.beds[i]!.layer}`]![0]!);
  for (const v of over) expect(Math.abs(v - over[0]!)).toBeLessThan(0.02);
  const three = at.map((i) => mixLayer(spec, spec.beds[i]!.layer, o)[0]).reduce((a, x) => k.add([a], [x]));
  // The driver out of the gains: they cross with equal power.
  const mover = createMover(spec, createRand(o.seed).fork('movement')), n = o.seconds * RATE, steps = o.seconds * 100;
  const drivers = Array.from({ length: steps + 1 }, (_, s) => one.driver(Math.hypot(...at.map((i) => mover.gain(i, 0, s / 100)))));
  expect(Math.min(...drivers)).toBeLessThan(0.05);
  expect(Math.max(...drivers)).toBeGreaterThan(0.8);
  const filter = one.make(k, k.pink(n, createRand(2)), k.draw(drivers.map(one.hz), steps, n));
  const moving = k.gain(filter, k.draw(drivers.map((v) => 10 ** (over[0]! / 20) * one.strength(v)), steps, n));
  colourOff(three, moving, drivers).forEach((off, i) => {
    const what = `${['by octave', 'the driver above 0.5'][i]}: ${off.map((v) => v.toFixed(2)).join(' ')} dB`;
    expect.soft(Math.max(...off.map(Math.abs)), what).toBeLessThanOrEqual(1.5);
  });
}

test('the surf: three loops under the waves\' gains sound as one filter that moves from 380 to 1,900 Hz: 1.5 dB an octave', () => {
  holdToOne(PLACE_SPECS.coast!, 'surf', {
    make: (k, x, hz) => k.lp(k.hp(x, 200), hz), hz: (e) => 380 * 5 ** e,
    strength: (e) => 0.09 + 0.91 * e, driver: (v) => (v - 0.09) / 0.91,
  });
});

test('the mountain\'s wind: three loops under the spells\' gains sound as one band that moves from 480 to 1,700 Hz: 1.5 dB an octave', () => {
  holdToOne(PLACE_SPECS.mountain!, 'wind', {
    make: (k, x, hz) => k.hp(k.onePole(k.bp(x, hz, 0.7), 4500), 260), hz: (g) => 480 * (1700 / 480) ** g,
    strength: (g) => 10 ** (g - 1), driver: (v) => 1 + Math.log10(v),
  });
});

test('the mountain\'s horn slides: its loudest third where the wind is above 0.9 lies over that where it is under 0.1', () => {
  const spec = PLACE_SPECS.mountain!, horn = spec.beds.findIndex((b) => b.layer === 'horn'), o = { seconds: 120, seed: 1 };
  const mix = mixLayer(spec, 'horn', o), mover = createMover(spec, createRand(o.seed).fork('movement'));
  // Its gain is 0.03 + 0.97 g^1.2.
  const wind = Array.from({ length: o.seconds * 10 }, (_, s) => ((mover.gain(horn, 0, (s + 0.5) / 10) - 0.03) / 0.97) ** (1 / 1.2));
  const loudest = (heard: (g: number) => boolean): number => {
    const tenths = wind.flatMap((g, s) => (heard(g) ? [s] : [])), tenth = RATE / 10;
    expect(tenths.length, 'tenths of a second').toBeGreaterThan(10);
    const x = mix.map((side) => {
      const y = new Float32Array(tenths.length * tenth);
      tenths.forEach((s, i) => y.set(side.subarray(s * tenth, (s + 1) * tenth), i * tenth));
      return y;
    });
    const all = thirds(x, RATE);
    return THIRDS[all.indexOf(Math.max(...all))]!;
  };
  expect(loudest((g) => g > 0.9)).toBeGreaterThan(loudest((g) => g < 0.1));
});

test('the high wind is as loud as a place: −20 LUFS within 0.5 dB', () => {
  const { integrated } = loudness(mixPlace('sky', MIX), RATE);
  expect(Math.abs(integrated + 20), `${integrated.toFixed(2)} LUFS`).toBeLessThanOrEqual(0.5);
});

test('the sixteen places have a row, and only the abyss has no bed', () => {
  expect(Object.keys(PLACE_SPECS).sort()).toEqual([...PLACES].sort());
  expect(SPECS.filter(({ beds }) => beds.length === 0).map(({ place: id }) => id)).toEqual(['abyss']);
});

test('the furnace: its deep layer and its body tremble as one', () => {
  // dB each 0.05 s, over the lap.
  const [deep, body] = ['deep', 'body'].map((layer) => {
    const [x] = madeOnce({ key: `ambient.volcano.${layer}`, variant: 0 }).channels, e = Array.from({ length: 130 }, (_, i) => db(rms(x!, i * 600, (i + 1) * 600)));
    const mean = e.reduce((a, v) => a + v, 0) / e.length;
    return e.map((v) => v - mean);
  }) as [number[], number[]];
  const like = (shift: number): number => deep.reduce((sum, v, i) => sum + v * body[(i + shift) % 130]!, 0) / (130 * rms(Float32Array.from(deep)) * rms(Float32Array.from(body)));
  const others = Array.from({ length: 110 }, (_, i) => like(i + 10));
  expect(like(0), `${like(0).toFixed(2)}, elsewhere at most ${Math.max(...others).toFixed(2)}`).toBeGreaterThan(Math.max(...others));
});

test('the embers, before `vary`, peak at −6 dBFS in the mix', () => {
  const spec = PLACE_SPECS.volcano!, even = { ...spec, loose: spec.loose.map((l): LooseSpec => ({ ...l, vary: [0, 0] })) };
  expect(Math.abs(peakDb(mixLayer(even, 'ember', MIX)) + 6)).toBeLessThan(0.5);
});

test('a sound through a space: as multiplied out, and cut where asked', () => {
  const k = kitAt(8000), r = createRand(1), x = k.white(700, r), ir = [k.white(900, r), k.white(900, r)] as const;
  for (const n of [500, 1200, 1700]) through(x, ir, n).forEach((y, c) => {
    expect(y.length).toBe(n);
    for (let i = 0; i < n; i += 37) {
      const want = x.reduce((sum, v, j) => sum + v * (ir[c]![i - j] ?? 0), 0);
      expect(Math.abs(y[i]! - want), `${n}: ${c} ${i}`).toBeLessThan(1e-6);
    }
  });
});

test('the jungle\'s drops, pressed in their recipe as no layer has a limiter: with their echo they stay under -8 dBFS in the mix', () => {
  for (const seed of [1, 2, 3]) {
    const mix = mixLayer(PLACE_SPECS.jungle!, 'pat', { ...MIX, seed }), peak = peakDb(mix);
    expect(peak, `seed ${seed}: ${peak.toFixed(2)} dBFS`).toBeLessThanOrEqual(-8);
  }
});

test('the jungle fits in 2.5 MB', () => {
  expect(unitBytes('jungle')).toBeLessThanOrEqual(2_500_000);
});

test('a row for each `ambient.` recipe, and a recipe for each layer of a row', () => {
  const names = (refs: readonly { key: SoundKey; variant: number }[]): string[] => refs.map(soundName).sort();
  expect(names(allRefs().filter(({ key }) => key.startsWith('ambient.')))).toEqual(names(PLACES.flatMap((id) => unitRefs(id))));
  for (const [id, spec] of Object.entries(PLACE_SPECS)) expect(spec.place).toBe(id);
});

test('a recorded miss stays within 0.5 dB of its number, under 3 dB too; any other third over 3 dB is wrong', () => {
  // Far enough down not to move the loudness both are brought to.
  const figure: Figure = { thirds: THIRDS.map((hz) => (hz === 63 || hz === 80 ? -15 : 0)), lufs: 0, loudest: 0 };
  const wrong = (at63: number, at80: number, misses: Misses): string[] =>
    wrongThirds('cave', figure.thirds.map((v, i) => v - ([at63, at80][i] ?? 0)), figure, misses).map((line) => line.split(':')[0]!);
  const recorded: Misses = { 'cave@63': [3.2, ''], 'coast@80': [9, ''] };
  expect(wrong(0, 0, {})).toEqual([]);
  expect(wrong(3.2, 0, {})).toEqual(['cave@63']);
  for (const now of [2.8, 3.2, 3.6]) expect(wrong(now, 2.95, recorded), `${now}`).toEqual([]);
  for (const now of [0, 2.6, 3.8]) expect(wrong(now, 2.95, recorded), `${now}`).toEqual(['cave@63']);
  expect(wrong(3.2, 4, recorded)).toEqual(['cave@80']);
  expect(wrong(0, 0, { 'cave@64': [3.2, ''] })).toEqual(['cave@64']);
});

// ---- made-up places

const undo: (() => void)[] = [];
afterEach(() => { while (undo.length > 0) undo.pop()!(); });

/** Puts a row in a table until the test ends. */
function plant<T>(table: Record<string, T>, key: string, value: T | undefined): void {
  const was = table[key];
  const set = (v: T | undefined): void => { if (v === undefined) delete table[key]; else table[key] = v; };
  set(value);
  undo.push(() => set(was));
}
const plantPlace = (place: PlaceId, spec: PlaceSpec | undefined): void => plant(PLACE_SPECS as Record<string, PlaceSpec>, place, spec);
function plantRecipe(key: SoundKey, variants: number, make: Recipe): void {
  const bank = RECIPES as Map<SoundKey, { variants: number; make: Recipe }>, was = bank.get(key);
  bank.set(key, { variants, make });
  undo.push(() => { if (was === undefined) bank.delete(key); else bank.set(key, was); });
}

const PLACE = 'meadow';
/** Noise at −26 LUFS, near enough. */
const noise: Recipe = (r) => ({ rate: 12000, channels: [kitAt(12000).toRms(kitAt(12000).white(12000 * 5, r), 0.042)] });
/** 1000 Hz on the left, 1500 on the right. */
const SINES: Recipe = () => ({
  rate: 12000, channels: [1000, 1500].map((hz) => Float32Array.from({ length: 12000 }, (_, i) => 0.05 * Math.sin(2 * Math.PI * hz * i / 12000))),
});
const SINE: Recipe = (r, v) => ({ rate: 12000, channels: [SINES(r, v).channels[0]!] });
/** A noise that falls 60 dB in 0.12 s. */
const knock: Recipe = (r) => {
  const k = kitAt(48000), n = k.secs(0.2);
  return { rate: 48000, channels: [k.fade(k.gain(k.white(n, r), k.decay(n, { t60: 0.12 })))] };
};
/** Another knock on each side. */
const knocks: Recipe = (r, v) => ({ rate: 48000, channels: [0, 1].map(() => knock(r, v).channels[0]!) });
const bed = (o: Partial<BedSpec> = {}): BedSpec =>
  ({ layer: 'planted', rate: 12000, seconds: 5, level: 0, width: 0.9, movement: { kind: 'still' }, depth: 0, hop: true, ...o });
const loose = (o: Partial<LooseSpec> = {}): LooseSpec => ({
  layer: 'knock', rate: 48000, variants: 2, seconds: 0.2, perMinute: 6, minGap: 4, level: 0, vary: [0, 0], pan: 0, echo: null, run: null, ...o,
});
const place = (beds: readonly BedSpec[], list: readonly LooseSpec[] = []): PlaceSpec => ({ place: PLACE, beds, loose: list });
const db = (x: number): number => 20 * Math.log10(x);
const alike = (a: readonly Float32Array[], b: readonly Float32Array[]): boolean => soundPrint({ rate: RATE, channels: a }) === soundPrint({ rate: RATE, channels: b });
function rms(x: Float32Array, from = 0, to = x.length): number {
  let e = 0;
  for (let i = from; i < to; i++) e += x[i]! * x[i]!;
  return Math.sqrt(e / (to - from));
}
/** The level of `hz` in `x`. */
function tone(x: Float32Array, hz: number): number {
  // Two turning points, the window's and the tone's, each by one turn a sample.
  const a = 2 * Math.PI / x.length, b = 2 * Math.PI * hz / RATE, ac = Math.cos(a), as = Math.sin(a), bc = Math.cos(b), bs = Math.sin(b);
  let re = 0, im = 0, c = 1, s = 0, p = 1, q = 0;
  for (let i = 0; i < x.length; i++) {
    const v = (0.5 - 0.5 * c) * x[i]!;
    re += v * p;
    im += v * q;
    [c, s] = [c * ac - s * as, c * as + s * ac];
    [p, q] = [p * bc - q * bs, p * bs + q * bc];
  }
  return db(4 * Math.hypot(re, im) / x.length + 1e-12);
}

/**
 * Both sides of `wet` begin with what one of the two knocks gives, multiplied out: at pitch 1, at the player's gain for
 * that echo, through the high-pass for a cave.
 */
function firstEcho(to: 'place' | 'air', wet: readonly Float32Array[], first: number, side: number): void {
  const k = kitAt(RATE), id = to === 'place' ? 'cave' : 'air', ir = makeSound({ key: `echo.${id}`, variant: 0 }).channels;
  const off = [0, 1].map((variant) => {
    const { channels } = makeSound({ key: `ambient.${PLACE}.knock`, variant });
    return [0, 1].map((c) => {
      const x = channels[c] ?? channels[0]!, sent = to === 'place' ? k.hp(x, 300) : x;
      return Math.max(...[1200, 5000, 20_000].map((j) => {
        const back = sent.reduce((sum, v, i) => sum + v * (ir[c]![j - i] ?? 0), 0) * side * 10 ** (ECHO_DB[id] / 20);
        return Math.abs(wet[c]![first - 1 + j]! - back);
      }));
    });
  });
  const played = off[0]![0]! < off[1]![0]! ? 0 : 1;
  for (const c of [0, 1]) {
    expect(off[played]![c], `${to} ${c}`).toBeLessThan(1e-7);
    expect(off[1 - played]![c], `${to} ${c}`).toBeGreaterThan(1e-5);
  }
}

describe('the mixer', () => {
  test('the same seed the same bytes; another seed others; a place is its layers added', () => {
    plantRecipe(`ambient.${PLACE}.planted`, 1, noise);
    plantRecipe(`ambient.${PLACE}.knock`, 2, knock);
    const spec = place([bed({ movement: { kind: 'drift', hz: [0.03, 0.12], apart: true }, depth: 6 })], [loose({ vary: [-2, 2], pan: 0.6, echo: { to: 'air', db: -3 } })]);
    plantPlace(PLACE, spec);
    const o = { seconds: 20, seed: 1 }, mix = mixPlace(PLACE, o);
    expect(mix.map((x) => x.length)).toEqual([20 * RATE, 20 * RATE]);
    expect(alike(mixPlace(PLACE, o), mix)).toBe(true);
    expect(alike(mixPlace(PLACE, { ...o, seed: 2 }), mix)).toBe(false);
    const a = mixLayer(spec, 'planted', o), b = mixLayer(spec, 'knock', o);
    expect(Math.max(...mix.map((x, c) => x.reduce((m, v, i) => Math.max(m, Math.abs(v - a[c]![i]! - b[c]![i]!)), 0)))).toBeLessThan(1e-6);
  });

  test('a place or a layer that is not there', () => {
    plantPlace(PLACE, undefined);
    expect(() => mixPlace(PLACE, MIX)).toThrow(RangeError);
    expect(() => mixLayer(place([bed()]), 'other', MIX)).toThrow(RangeError);
  });

  test('a bed is at its level from the first second to the last, its pieces crossing with equal power', () => {
    plantRecipe(`ambient.${PLACE}.planted`, 1, noise);
    const at = (o: Partial<BedSpec>): [Float32Array, Float32Array] => mixLayer(place([bed(o)]), 'planted', { seconds: 20, seed: 1 });
    const dry = loudness(makeSound({ key: `ambient.${PLACE}.planted`, variant: 0 }).channels, 12000).integrated;
    for (const width of [0.5, 1]) {
      const mix = at({ level: 6, width });
      expect(Math.abs(loudness(mix, RATE).integrated - dry - 6), `${width}`).toBeLessThan(0.3);
      for (const x of mix) for (let s = 0, whole = rms(x); s < 20; s++) expect(Math.abs(db(rms(x, s * RATE, (s + 1) * RATE) / whole)), `${width}: second ${s}`).toBeLessThan(0.6);
    }
  });

  test('a mono bed: one voice to each side, at its own pitch; a stereo one: both voices on both, the second at 0.97', () => {
    plantRecipe(`ambient.${PLACE}.planted`, 1, SINE);
    const o = { seconds: 20, seed: 1 }, one = mixLayer(place([bed({ seconds: 1, width: 1 })]), 'planted', o);
    for (const x of one) expect([tone(x, 1000) > -35, tone(x, 970) < -60], 'mono').toEqual([true, true]);
    plantRecipe(`ambient.${PLACE}.planted`, 1, SINES);
    const two = mixLayer(place([bed({ seconds: 1, width: 0, stereo: true })]), 'planted', o);
    // Each channel on its own side.
    two.forEach((x, c) => {
      const [own, other] = c === 0 ? [1000, 1500] : [1500, 1000];
      expect([tone(x, own!) > -35, tone(x, 0.97 * own!) > -35, tone(x, other!) < -60], `stereo ${c}`).toEqual([true, true, true]);
    });
  });

  test('`width`: how much of each voice the other side has', () => {
    plantRecipe(`ambient.${PLACE}.planted`, 1, noise);
    for (const width of [0, 0.3, 0.7, 1]) {
      const [l, r] = mixLayer(place([bed({ width })]), 'planted', { seconds: 10, seed: 1 });
      // Two voices alike in power, at -width and width: the sides are as like as this.
      const like = l.reduce((sum, v, i) => sum + v * r[i]!, 0) / (l.length * rms(l) * rms(r));
      expect(Math.abs(like - Math.sin((1 - width) * Math.PI / 2)), `${width}: ${like}`).toBeLessThan(0.03);
    }
  });

  test('the horn slides with its mover', () => {
    plantRecipe(`ambient.${PLACE}.planted`, 1, SINE);
    const spec = place([bed({ seconds: 1, width: 1, movement: { kind: 'spell', part: 'horn', at: 0 } })]);
    const [x] = mixLayer(spec, 'planted', { seconds: 40, seed: 1 }), mover = createMover(spec, createRand(1).fork('movement'));
    const pitches = Array.from({ length: 39 }, (_, s) => mover.pitch(0, s + 0.05));
    expect(Math.max(...pitches) / Math.min(...pitches)).toBeGreaterThan(1.15);
    pitches.forEach((pitch, s) => {
      // 0.1 s: its zeros, counted from the first to the last.
      const zeros: number[] = [];
      for (let i = s * RATE + 1; i < (s + 0.1) * RATE; i++) if (x[i - 1]! < 0 !== x[i]! < 0) zeros.push(i);
      const hz = (zeros.length - 1) / 2 * RATE / (zeros.at(-1)! - zeros[0]!);
      expect(Math.abs(hz / (1000 * pitch) - 1), `second ${s}: ${hz} Hz`).toBeLessThan(0.02);
    });
  });

  test('a drift moves the level, each side by itself where it is `apart`', () => {
    plantRecipe(`ambient.${PLACE}.planted`, 1, noise);
    const sides = (apart: boolean): number[][] => mixLayer(place([bed({ width: 1, movement: { kind: 'drift', hz: [0.03, 0.12], apart }, depth: 12 })]), 'planted',
      { seconds: 60, seed: 1 }).map((x) => Array.from({ length: 60 }, (_, s) => db(rms(x, s * RATE, (s + 1) * RATE))));
    for (const apart of [true, false]) {
      const [l, r] = sides(apart) as [number[], number[]];
      expect(Math.max(...l) - Math.min(...l)).toBeGreaterThan(5);
      const most = Math.max(...l.map((v, s) => Math.abs(v - r[s]!)));
      if (apart) expect(most).toBeGreaterThan(3); else expect(most).toBeLessThan(1);
    }
  });

  test('`coldNight` silences `warmNights`, and it alone', () => {
    plantRecipe(`ambient.${PLACE}.planted`, 1, noise);
    plantRecipe(`ambient.${PLACE}.crickets`, 1, noise);
    const spec = place([bed(), bed({ layer: 'crickets', warmNights: true })]), o = { seconds: 5, seed: 1 };
    plantPlace(PLACE, spec);
    expect(alike(mixPlace(PLACE, { ...o, coldNight: true }), mixLayer(spec, 'planted', o))).toBe(true);
    expect(alike(mixPlace(PLACE, o), mixLayer(spec, 'planted', o))).toBe(false);
    expect(rms(mixLayer(spec, 'crickets', { ...o, coldNight: true })[0])).toBe(0);
  });

  test('shots multiplied out: each at its moment and pitch, at `level` and its own dB, to its side; two channels as they are', () => {
    const o = { seconds: 20, seed: 1 }, run = { count: [2, 3], gap: [0.3, 0.5], fall: [-9, -3], end: { layer: 'last', variants: 2, seconds: 0.2, chance: 0.7, db: -4 } } as const;
    for (const make of [knock, knocks]) {
      for (const layer of ['knock', 'last'] as const) plantRecipe(`ambient.${PLACE}.${layer}`, 2, make);
      const l = loose({ perMinute: 20, minGap: 1, level: 5, vary: [-6, 0], pan: 0.9, run, ...(make === knocks && { stereo: true }) });
      const want = [0, 1].map(() => new Float32Array(o.seconds * RATE)), moments = createMoments(l, createRand(o.seed).fork(l.layer), 0);
      const layers = new Set<string>();
      for (let shots = moments.next(); shots[0]!.at < o.seconds; shots = moments.next()) for (const { layer, variant, at, pitch, db: own, pan } of shots) {
        layers.add(layer);
        const { channels } = makeSound({ key: `ambient.${PLACE}.${layer}`, variant }), from = Math.round(at * RATE), angle = (pan + 1) * Math.PI / 4;
        want.forEach((y, c) => {
          const x = channels[c] ?? channels[0]!, gain = 10 ** ((l.level + own) / 20) * (channels.length === 2 ? 1 : c === 0 ? Math.cos(angle) : Math.sin(angle));
          for (let i = 0; i * pitch < x.length - 1 && from + i < y.length; i++) {
            const k = Math.floor(i * pitch), part = i * pitch - k;
            y[from + i]! += gain * ((1 - part) * x[k]! + part * x[k + 1]!);
          }
        });
      }
      expect([...layers].sort()).toEqual(['knock', 'last']);
      mixLayer(place([], [l]), 'knock', o).forEach((x, c) => {
        expect(rms(x), `${c}`).toBeGreaterThan(1e-4);
        expect(x.reduce((m, v, i) => Math.max(m, Math.abs(v - want[c]![i]!)), 0), `${make.name} ${c}`).toBeLessThan(1e-5);
      });
    }
  });

  test('an echo sounds after its shot, at its share of it; a shot at `level`, to its side', () => {
    plantRecipe(`ambient.${PLACE}.knock`, 2, knock);
    const mix = (o: Partial<LooseSpec>): [Float32Array, Float32Array] => mixLayer(place([], [loose(o)]), 'knock', { seconds: 12, seed: 1 });
    const dry = mix({}), first = dry[0].findIndex((v) => v !== 0), end = first + 0.25 * RATE;
    expect(first).toBeGreaterThan(0);
    for (const to of ['place', 'air'] as const) {
      const wetOf = (share: number): Float32Array[] => mix({ echo: { to, db: share } }).map((x, c) => x.map((v, i) => v - dry[c]![i]!));
      const wet = wetOf(0);
      for (const x of wet) {
        expect(rms(x, 0, first), to).toBeLessThan(1e-9);
        expect(db(rms(x, end, end + 0.2 * RATE)), to).toBeGreaterThan(-70);
      }
      expect(loudness(wetOf(-6), RATE).max - loudness(wet, RATE).max, to).toBeCloseTo(-6, 1);
      firstEcho(to, wet, first, Math.SQRT1_2);
    }
    expect(loudness(mix({ level: 6 }), RATE).max - loudness(dry, RATE).max).toBeCloseTo(6, 1);
    // The sides' power is the same wherever it lies.
    const panned = mix({ pan: 1 });
    expect(Math.abs(loudness(panned, RATE).max - loudness(dry, RATE).max)).toBeLessThan(1.5);
    expect(Math.abs(db(rms(panned[0]) / rms(panned[1])))).toBeGreaterThan(0.1);
  });

  test('an echo of two channels: each side from its own', () => {
    plantRecipe(`ambient.${PLACE}.knock`, 2, knocks);
    const mix = (echo: LooseSpec['echo']): [Float32Array, Float32Array] => mixLayer(place([], [loose({ stereo: true, echo })]), 'knock', { seconds: 12, seed: 1 });
    const dry = mix(null), first = dry[0].findIndex((v) => v !== 0);
    for (const to of ['place', 'air'] as const) firstEcho(to, mix({ to, db: 0 }).map((x, c) => x.map((v, i) => v - dry[c]![i]!)), first, 1);
  });

  test('the sky is the mountain\'s lowest wind, steady, at `SKY_DB` whatever its level there', () => {
    plantRecipe('ambient.mountain.wind0', 1, noise);
    const wind = bed({ layer: 'wind0', level: 2, movement: { kind: 'spell', part: 'wind', at: 0 } });
    plantPlace('mountain', { place: 'mountain', beds: [wind], loose: [] });
    const sky = mixPlace('sky', { seconds: 30, seed: 1 });
    const own = loudness(makeSound({ key: 'ambient.mountain.wind0', variant: 0 }).channels, 12000).integrated;
    expect(Math.abs(loudness(sky, RATE).integrated - own - SKY_DB)).toBeLessThan(0.3);
    for (let s = 0, whole = rms(sky[0]); s < 30; s++) expect(Math.abs(db(rms(sky[0], s * RATE, (s + 1) * RATE) / whole)), `second ${s}`).toBeLessThan(0.6);
    plantPlace('mountain', undefined);
    expect(() => mixPlace('sky', MIX)).toThrow(RangeError);
  });
});

/** What `f` gave, and printed. */
function printed<T>(f: () => T): { code: T; out: string; err: string } {
  const out: string[] = [], err: string[] = [];
  const log = vi.spyOn(console, 'log').mockImplementation((line: string) => { out.push(line); });
  const error = vi.spyOn(console, 'error').mockImplementation((line: string) => { err.push(line); });
  try {
    return { code: f(), out: out.join('\n'), err: err.join('\n') };
  } finally {
    log.mockRestore();
    error.mockRestore();
  }
}

/** Runs the tool. */
const tool = (argv: readonly string[]): { code: number; out: string; err: string } => printed(() => run(argv));

describe('the tool', () => {
  test('`levels` gives each layer of a place its `level`, once GAINS are in: with them the place is at its loudness', () => {
    const figures = FIGURES as Record<string, Figure>, none = { thirds: [], loudest: NaN };
    // At −26 and −30 LUFS already: no row of GAINS to write.
    const levelled = (make: Recipe, by: 'integrated' | 'max', to: number): Recipe => (r, v) => {
      const s = make(r, v), g = 10 ** ((to - loudness(s.channels, s.rate)[by]) / 20);
      return { ...s, channels: s.channels.map((x) => x.map((a) => a * g)) };
    };
    plantRecipe(`ambient.${PLACE}.planted`, 1, levelled(noise, 'integrated', -26));
    plantRecipe(`ambient.${PLACE}.knock`, 2, levelled(knock, 'max', -30));
    for (const key of Object.keys(FIGURES)) if (key.includes(`.${PLACE}.`)) plant(figures, key, undefined);
    plant(figures, `place.${PLACE}`, { ...none, lufs: -21 });
    plant(figures, `layer.${PLACE}.planted`, { ...none, lufs: -22 });
    plant(figures, `loose.${PLACE}.knock`, { ...none, lufs: -28, loudest: -28 });
    const row = (a: number, b: number): PlaceSpec => place([bed({ level: a, movement: { kind: 'drift', hz: [0.03, 0.12], apart: true }, depth: 6 })],
      [loose({ level: b, vary: [-2, 2], pan: 0.6, echo: { to: 'place', db: 0 } })]);
    const short = { seconds: 20, seed: 1 }, { code, out } = printed(() => placeLevels(row(0, 0), short));
    expect(code).toBe(true);
    const [a, b] = [/^ {2}planted: (\S+)$/m.exec(out)!, /^ {2}knock: (\S+)$/m.exec(out)!].map((m) => Number(m[1])) as [number, number];
    const now = row(a, b), even = { ...now, loose: [{ ...now.loose[0]!, vary: [0, 0] as const }] };
    plantPlace(PLACE, now);
    expect(Math.abs(loudness(mixPlace(PLACE, short), RATE).integrated + 21)).toBeLessThan(0.05);
    // The layers keep their distance: each was at its own figure before both moved alike.
    const bedNow = loudness(mixLayer(now, 'planted', short), RATE).integrated, knockNow = loudness(mixLayer(even, 'knock', short), RATE).max;
    expect(Math.abs(bedNow + 22 - (knockNow + 28))).toBeLessThan(0.05);

    // A recipe that is not at its level yet: GAINS first.
    plantRecipe(`ambient.${PLACE}.planted`, 1, levelled(noise, 'integrated', -40));
    const early = tool(['levels', '--key', `ambient.${PLACE}`]);
    expect(early.out).toContain(`${PLACE}: put these GAINS in, then run this again for its levels`);
    expect(early.out).not.toMatch(/^ {2}knock: /m);
  });

  test('`levels` of loops with one figure for them all: together they reach it, as far apart as their recipes put them', () => {
    const none = { thirds: [], loudest: NaN }, gains = GAINS as Record<string, readonly number[]>, short = { seconds: 20, seed: 1 };
    ['wind0', 'wind1'].forEach((layer, i) => {
      plantRecipe(`ambient.${PLACE}.${layer}`, 1, noise);
      plant(gains, `ambient.${PLACE}.${layer}`, [[-3], [4]][i]!);
    });
    const figures = FIGURES as Record<string, Figure>;
    for (const key of Object.keys(FIGURES)) if (key.includes(`.${PLACE}.`)) plant(figures, key, undefined);
    for (const key of [`place.${PLACE}`, `layer.${PLACE}.wind`]) plant(figures, key, { ...none, lufs: -21 });
    const row = (a: number, b: number): PlaceSpec => place([bed({ layer: 'wind0', level: a }), bed({ layer: 'wind1', level: b })]);
    const { code, out } = printed(() => placeLevels(row(1, 2), short));
    expect(code).toBe(true);
    const [a, b] = [/^ {2}wind0: (\S+)$/m.exec(out)!, /^ {2}wind1: (\S+)$/m.exec(out)!].map((m) => Number(m[1])) as [number, number];
    expect(a - b).toBeCloseTo(7, 1);
    plantPlace(PLACE, row(a, b));
    expect(Math.abs(loudness(mixPlace(PLACE, short), RATE).integrated + 21)).toBeLessThan(0.05);
  });

  test('`levels` of a layer without a figure gives 1, and says which', () => {
    plantRecipe(`ambient.${PLACE}.planted`, 1, (r, v) => {
      const s = noise(r, v), g = 10 ** ((-26 - loudness(s.channels, s.rate).integrated) / 20);
      return { ...s, channels: [s.channels[0]!.map((a) => a * g)] };
    });
    plantPlace(PLACE, place([bed()]));
    plant(FIGURES as Record<string, Figure>, `layer.${PLACE}.planted`, undefined);
    const { code, err } = tool(['levels', '--key', `ambient.${PLACE}`]);
    expect(code).toBe(1);
    expect(err).toContain(`${PLACE}.planted: no figure`);
  });

  describe('`clips`', () => {
    const temp = (): string => {
      const dir = mkdtempSync(join(tmpdir(), 'wiv-clips-'));
      undo.push(() => rmSync(dir, { recursive: true }));
      return dir;
    };
    /** A 16-bit file's head and its samples. */
    const wav = (path: string): { channels: number; rate: number; x: Int16Array } => {
      const b = readFileSync(path);
      expect([b.toString('latin1', 0, 4), b.toString('latin1', 8, 16), b.toString('latin1', 36, 40)]).toEqual(['RIFF', 'WAVEfmt ', 'data']);
      expect([b.readUInt32LE(4), b.readUInt16LE(20), b.readUInt16LE(34), b.readUInt32LE(40)]).toEqual([b.length - 8, 1, 16, b.length - 44]);
      const channels = b.readUInt16LE(22), rate = b.readUInt32LE(24);
      expect([b.readUInt32LE(28), b.readUInt16LE(32)]).toEqual([rate * channels * 2, channels * 2]);
      return { channels, rate, x: new Int16Array(b.buffer.slice(b.byteOffset + 44, b.byteOffset + b.length)) };
    };

    test('in a git work tree, in a folder still to be made there too: 2, and nothing is written', () => {
      // A repository of its own: should this fail, no audio lands in this one.
      const dir = temp();
      execFileSync('git', ['init', '-q', dir]);
      for (const to of [dir, join(dir, 'new', 'clips')]) {
        const { code, err } = tool(['clips', '--out', to, '--seconds', '1']);
        expect(code).toBe(2);
        expect(err).toContain('git work tree');
      }
      expect(readdirSync(dir)).toEqual(['.git']);
    });

    test('a wrong command line gives 2', () => {
      const dir = temp();
      for (const more of [[], ['--out', dir, '--place', 'moon'], ['--out', dir, '--seconds', '0'], ['--out', dir, '--key', 'block.'], ['--out', dir, '--place', 'abyss', '--blocks', 'x']]) {
        expect(tool(['clips', ...more]).code, more.join(' ')).toBe(2);
      }
      expect(readdirSync(dir)).toEqual([]);
    });

    test('a file a place, at its own loudness; the night wood twice, and the sky', () => {
      for (const id of PLACES) plantPlace(id, undefined);
      for (const key of ['ambient.forest-night.crickets', 'ambient.forest-night.planted', 'ambient.mountain.wind0'] as const) plantRecipe(key, 1, noise);
      plantPlace('forest-night', { place: 'forest-night', beds: [bed(), bed({ layer: 'crickets', warmNights: true })], loose: [] });
      const dir = join(temp(), 'new');
      expect(tool(['clips', '--out', dir, '--seconds', '2']).code).toBe(0);
      expect(readdirSync(dir).sort()).toEqual(['forest-night-cold.wav', 'forest-night.wav']);
      for (const [name, coldNight] of [['forest-night', false], ['forest-night-cold', true]] as const) {
        const { channels, rate, x } = wav(join(dir, `${name}.wav`)), [l, r] = mixPlace('forest-night', { seconds: 2, seed: 1, coldNight });
        expect([channels, rate, x.length]).toEqual([2, RATE, 2 * 2 * RATE]);
        for (const i of [0, 1, 999, 50_000]) {
          expect(Math.abs(x[2 * i]! - l[i]! * 32767), `${name} ${i}`).toBeLessThanOrEqual(0.51);
          expect(Math.abs(x[2 * i + 1]! - r[i]! * 32767), `${name} ${i}`).toBeLessThanOrEqual(0.51);
        }
      }
      plantPlace('mountain', { place: 'mountain', beds: [bed({ layer: 'wind0' })], loose: [] });
      expect(tool(['clips', '--out', dir, '--seconds', '1', '--place', 'sky']).code).toBe(0);
      expect(existsSync(join(dir, 'sky.wav'))).toBe(true);
      expect(existsSync(join(dir, 'mountain.wav'))).toBe(false);
      // A place still without a row is none to write.
      expect(tool(['clips', '--out', dir, '--place', 'river']).code).toBe(1);
    });

    test('`--blocks`: a file a set, and water and lava', () => {
      for (const id of PLACES) plantPlace(id, undefined);
      const dir = temp();
      expect(tool(['clips', '--out', dir, '--blocks']).code).toBe(0);
      expect(readdirSync(dir).sort()).toEqual(['abyss', 'ash', 'dirt', 'glass', 'grass', 'gravel', 'lava', 'mud', 'sand', 'snow', 'stone', 'water', 'wood', 'wool']
        .map((set) => `block-${set}.wav`));
      const { channels, rate, x } = wav(join(dir, 'block-stone.wav')), step = makeSound({ key: 'block.stone.step', variant: 1 }).channels[0]!;
      expect([channels, rate]).toEqual([1, RATE]);
      // The second step lies 0.35 s after the first, which is over by then.
      expect(step.length).toBeGreaterThan(1000);
      const from = Math.round(0.35 * RATE), first = makeSound({ key: 'block.stone.step', variant: 0 }).channels[0]!;
      for (const i of [400, 500, 900]) expect(Math.abs(x[from + i]! - 32767 * (step[i]! + (first[from + i] ?? 0)))).toBeLessThanOrEqual(0.51);
    });
  });
});
