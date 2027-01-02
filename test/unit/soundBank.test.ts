/**
 * Every sound of the bank but the echoes: no fault, and at its level; the blocks' and the fluids' near the chosen ones
 * (SP8c1 spec §4.2, §8.2). A wrong level: `node test/tools/sound.ts levels --key <key>` prints the row for `GAINS`. Too far
 * from the chosen sound: `seeds --key <key>` prints the best draws.
 */
import { describe, expect, test } from 'vitest';
import { BLOCK_ACTS, BLOCK_KEY, SOUND_SETS, type SoundKey } from '../../src/audio/keys';
import { halved } from '../../src/audio/synth/blocks/shared';
import { RECIPES } from '../../src/audio/synth/index';
import type { MadeSound, SoundRef } from '../../src/audio/types';
import { compare, FIGURES } from '../harness/soundFigures';
import { faults, THIRDS, toRate } from '../harness/soundMeasure';
import { madeOnce } from '../harness/soundMixer';
import { isBed, levelOf, levelTarget, meanThirds } from '../harness/soundToolRun';

/** dB. */
const OFF = 0.2;

/** What is wrong with a sound, in words. */
function wrongs(ref: SoundRef, variants: number, s: MadeSound): string[] {
  const loop = isBed(ref.key, variants), list = s.channels.flatMap((x) => faults(x, { loop }));
  const target = levelTarget(ref);
  if (target === null) return [...list, 'no level'];
  const now = levelOf(s, target.by);
  return Math.abs(now - target.db) <= OFF ? list : [...list, `${target.by} ${now.toFixed(2)}, not ${target.db}`];
}

describe('each sound: no fault, and within 0.2 dB of its level', () => {
  const keys = [...RECIPES].filter(([key]) => !key.startsWith('echo.'));
  for (const [key, { variants }] of keys) {
    test(key, () => {
      for (let variant = 0; variant < variants; variant++) {
        const ref = { key, variant };
        expect(wrongs(ref, variants, madeOnce(ref)), `${key}#${variant}`).toEqual([]);
      }
    });
  }
});

/** Blocks, water and lava. */
const SINGLES = [...RECIPES].filter(([key]) => key.startsWith('block.') || key.startsWith('fluid.'));

describe('the variants of a sound, averaged, against the chosen one: 2 dB in the mean, 5 at the worst third', () => {
  test.each(SINGLES.map(([key]) => key).filter((key) => FIGURES[key] !== undefined))('%s', (key) => {
    const c = compare(meanThirds(key), FIGURES[key]!, 100), what = `mean ${c.mean.toFixed(2)}, worst ${c.worst.toFixed(2)} at ${c.atHz} Hz`;
    expect(c.mean, what).toBeLessThanOrEqual(2);
    expect(c.worst, what).toBeLessThanOrEqual(5);
  });
});

/** Octaves over 1 Hz: the middle of a sound's thirds, its variants averaged, each third by its power. */
function centre(key: SoundKey): number {
  const power = meanThirds(key).map((v) => 10 ** (v / 10)), total = power.reduce((sum, p) => sum + p, 0);
  return power.reduce((sum, p, i) => sum + p * Math.log2(THIRDS[i]!), 0) / total;
}
/** Octaves. */
const DULLER = 0.15;

test.each([['dirt', 'grass'], ['mud', 'dirt'], ['gravel', 'sand'], ['ash', 'sand'], ['abyss', 'stone'], ['wool', 'snow']] as const)(
  '%s is duller than %s, each act', (set, than) => {
    for (const act of BLOCK_ACTS) {
      expect(centre(BLOCK_KEY[than][act]) - centre(BLOCK_KEY[set][act]), act).toBeGreaterThanOrEqual(DULLER);
    }
  });

test('lava is duller than water', () => {
  for (const act of ['splash', 'stroke'] as const) {
    expect(centre(`fluid.water.${act}`) - centre(`fluid.lava.${act}`), act).toBeGreaterThanOrEqual(DULLER);
  }
});

/** Bytes: 7.5 MB, decimal as in `PLACES_MAX_BYTES`. */
const BANK_MAX_BYTES = 7_500_000;

test('105 sounds, at most 7.5 MB', () => {
  expect(SINGLES.reduce((sum, [, { variants }]) => sum + variants, 0)).toBe(105);
  const bytes = SINGLES.flatMap(([key, { variants }]) => Array.from({ length: variants }, (_, variant) => madeOnce({ key, variant }).channels))
    .flat().reduce((sum, x) => sum + x.byteLength, 0);
  expect(bytes).toBeLessThanOrEqual(BANK_MAX_BYTES);
});

test('a sound at half its rate, as Chrome plays it: within 1 dB up to 10 kHz; past its ends, silence', () => {
  for (const hz of [100, 1000, 4000, 6300, 8000, 10000]) {
    const turn = 2 * Math.PI * hz / 48000, x = Float32Array.from({ length: 4800 }, (_, i) => Math.sin(turn * i));
    const played = toRate(halved(x), 24000, 48000);
    let re = 0, im = 0;
    for (let i = 480; i < 4320; i++) [re, im] = [re + played[i]! * Math.cos(turn * i), im + played[i]! * Math.sin(turn * i)];
    expect(Math.abs(20 * Math.log10(Math.hypot(re, im) / 1920)), `${hz} Hz`).toBeLessThanOrEqual(1);
  }
  expect(halved(Float32Array.of(1, 1, 1, 1, 1))).toEqual(Float32Array.of(1.3, 1, 1.3));
});

/** The level of each 5 ms of a sound's first channel, one each `hop` ms, with 10 ms of silence before it: dB. */
function levels({ channels, rate }: MadeSound, hop: number): number[] {
  const x = channels[0]!, ms = rate / 1000, list: number[] = [];
  for (let at = -10 * ms; at < x.length; at += hop * ms) {
    let e = 0;
    for (let i = Math.max(0, at), end = Math.min(x.length, at + 5 * ms); i < end; i++) e += x[i]! * x[i]!;
    list.push(10 * Math.log10(e / (5 * ms) + 1e-9));
  }
  return list;
}

test('a step keeps its two contacts', () => {
  for (let variant = 0; variant < 4; variant++) {
    const level = levels(madeOnce({ key: 'block.stone.step', variant }), 1);
    // ms: where 5 ms are the most louder than the 5 before them.
    const rise = (from: number, to: number): { ms: number; db: number } => {
      let ms = from;
      const up = (i: number): number => level[i + 5]! - level[i]!;
      for (let i = from; i < to; i++) if (up(i) > up(ms)) ms = i;
      return { ms, db: up(ms) };
    };
    const heel = rise(0, 20), toe = rise(heel.ms + 50, heel.ms + 150);
    expect(toe.db, `${variant}`).toBeGreaterThan(6);
    // About as loud as the heel, as the limiter leaves them.
    expect(Math.max(...level) - Math.max(...level.slice(toe.ms + 5, toe.ms + 20)), `${variant}`).toBeLessThan(6);
    expect(toe.ms - heel.ms, `${variant}`).toBeGreaterThanOrEqual(88);
    expect(toe.ms - heel.ms, `${variant}`).toBeLessThanOrEqual(104);
  }
});

test('no sound of a block goes on after it has fallen 50 dB, nor ends while it is heard', () => {
  for (const [key, { variants }] of SINGLES) for (let variant = 0; variant < variants; variant++) {
    const level = levels(madeOnce({ key, variant }), 5), top = Math.max(...level);
    // What is left is the fade out, 15 ms at most.
    expect(level.length - 1 - level.findLastIndex((v) => v > top - 50), `${key}#${variant}`).toBeLessThanOrEqual(3);
    expect(level[level.length - 4]! - top, `${key}#${variant}`).toBeLessThan(-40);
  }
});

test('levelTarget: a block by its act and its material, a relative as its parent', () => {
  const of = (key: SoundKey): unknown => levelTarget({ key, variant: 0 });
  const TRIM = {
    stone: 0, wood: 0, glass: -1, sand: -1, grass: -1.5, snow: -1.5,
    dirt: -1.5, mud: -1.5, gravel: -1, ash: -1, abyss: 0, wool: -1.5,
  };
  for (const set of SOUND_SETS) {
    BLOCK_ACTS.forEach((act, i) => expect(of(BLOCK_KEY[set][act]), `${set} ${act}`).toEqual({ by: 'max', db: [-26, -23, -25][i]! + TRIM[set] }));
  }
  for (const fluid of ['water', 'lava'] as const) {
    expect(of(`fluid.${fluid}.splash`)).toEqual({ by: 'max', db: -23 });
    expect(of(`fluid.${fluid}.stroke`)).toEqual({ by: 'max', db: -27 });
  }
  expect(of('echo.cave')).toBeNull();
  // An ember by its size: the sixth variant is large, the eighth the largest, the first and the seventh specks.
  expect(Array.from({ length: 8 }, (_, variant) => levelTarget({ key: 'ambient.volcano.ember', variant })))
    .toEqual([-16, -15, -13, -10, -9.5, -8, -16, -7.5].map((db) => ({ by: 'peak', db })));
});

test('a bed is the `ambient.` key with one variant', () => {
  expect(isBed('ambient.forest.crown', 1)).toBe(true);
  expect(isBed('ambient.forest.creak', 4)).toBe(false);
  expect(isBed('fluid.lava.splash', 1)).toBe(false);
});

test('the check on a sound finds what is planted', () => {
  const ref = { key: 'block.stone.step', variant: 0 } as const;
  const tone = (a: number): Float32Array => Float32Array.from({ length: 48000 }, (_, i) => a * Math.sin(2 * Math.PI * 997 * i / 48000));
  const at = (...channels: Float32Array[]): string[] => wrongs(ref, 4, { rate: 48000, channels });
  // −20 dBFS is at −20 LUFS: 6 dB less, −26. The last sample is a step of the sine from 0.
  const good = tone(0.1 * 10 ** (-6 / 20));
  good[47999] = 0;
  expect(at(good)).toEqual([]);
  expect(at(good.map((v) => v * 10 ** (0.15 / 20)))).toEqual([]);
  expect(at(good.map((v) => v * 10 ** (0.35 / 20)))).toEqual(['max -25.65, not -26']);
  expect(at(good, good.map((v, i) => (i === 0 ? 0.01 : v)))).toEqual(['ends']);
  expect(wrongs({ key: 'echo.cave', variant: 0 }, 1, { rate: 48000, channels: [good] })).toEqual(['no level']);
});
