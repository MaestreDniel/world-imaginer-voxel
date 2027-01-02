/**
 * Every sound of the bank but the echoes: no fault, and at its level (SP8c1 spec §4.2, §8.2). A wrong level:
 * `node test/tools/sound.ts levels --key <key>` prints the row for `GAINS`.
 */
import { describe, expect, test } from 'vitest';
import { BLOCK_ACTS, BLOCK_KEY, SOUND_SETS, type SoundKey } from '../../src/audio/keys';
import { makeSound, RECIPES } from '../../src/audio/synth/index';
import type { MadeSound, SoundRef } from '../../src/audio/types';
import { faults } from '../harness/soundMeasure';
import { isBed, levelOf, levelTarget } from '../harness/soundToolRun';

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
  // A group needs a test, and until the blocks come there is none.
  if (keys.length === 0) test('no sound yet but the echoes', () => expect([...RECIPES.keys()]).toEqual(['echo.tunnel', 'echo.cave', 'echo.air']));
  for (const [key, { variants }] of keys) {
    test(key, () => {
      for (let variant = 0; variant < variants; variant++) {
        const ref = { key, variant };
        expect(wrongs(ref, variants, makeSound(ref)), `${key}#${variant}`).toEqual([]);
      }
    });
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
  expect(of('ambient.volcano.ember')).toEqual({ by: 'peak', db: -7.5 });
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
