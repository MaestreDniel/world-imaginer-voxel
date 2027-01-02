/** The sounds' names, how many variants each has and their seeds (SP8c1 spec §4.1, §4.2, §8.1). */
import { describe, expect, test } from 'vitest';
import { AUDIO_SEED, BLOCK_ACTS, BLOCK_KEY, ECHO_IDS, PLACES, SOUND_SETS, soundSeed, UNITS, variantsOf, type SoundKey } from '../../src/audio/keys';
import { seedFromInput } from '../../src/core/seed';

const FLUID_KEYS: readonly SoundKey[] = ['fluid.water.splash', 'fluid.water.stroke', 'fluid.lava.splash', 'fluid.lava.stroke'];

describe('variantsOf', () => {
  test('the blocks and the fluids make 105 sounds', () => {
    const blocks = SOUND_SETS.flatMap((s) => BLOCK_ACTS.map((a) => BLOCK_KEY[s][a]));
    expect(new Set(blocks).size).toBe(36);
    expect([...blocks, ...FLUID_KEYS].reduce((n, k) => n + variantsOf(k), 0)).toBe(105);
  });
  test('steps 4, breaks 2, places 2; water 3 and 3, lava 1 and 2; an echo 1', () => {
    for (const s of SOUND_SETS) expect(BLOCK_ACTS.map((a) => variantsOf(BLOCK_KEY[s][a])), s).toEqual([4, 2, 2]);
    expect(FLUID_KEYS.map(variantsOf)).toEqual([3, 3, 1, 2]);
    for (const e of ECHO_IDS) expect(variantsOf(`echo.${e}`), e).toBe(1);
  });
  test('an ambient key throws: its table says how many', () => {
    expect(() => variantsOf('ambient.cave.still')).toThrow(RangeError);
  });
});

test('BLOCK_KEY holds each block key by its set and act', () => {
  for (const s of SOUND_SETS) for (const a of BLOCK_ACTS) expect(BLOCK_KEY[s][a]).toBe(`block.${s}.${a}`);
});

test('the units are the sixteen places, then the high wind', () => {
  expect(PLACES).toHaveLength(16);
  expect(UNITS).toEqual([...PLACES, 'sky']);
});

describe('soundSeed', () => {
  test('two values, worked out apart from the code', () => {
    expect(AUDIO_SEED).toEqual(seedFromInput('sp8c-audio'));
    expect(soundSeed('block.grass.step', 0, 0)).toBe(1500462280);
    expect(soundSeed('echo.cave', 0, 7)).toBe(799646452);
  });
  test('the key, the variant and the draw each change it', () => {
    const seeds = [soundSeed('block.grass.step', 0, 0), soundSeed('block.sand.step', 0, 0), soundSeed('block.grass.step', 1, 0),
      soundSeed('block.grass.step', 0, 1), soundSeed('block.grass.step', 1, 1)];
    expect(new Set(seeds).size).toBe(seeds.length);
  });
});
