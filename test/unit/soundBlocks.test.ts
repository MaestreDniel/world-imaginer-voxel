/** The sound of each block state (SP8c1 spec §4.1, §5.1). */
import { describe, expect, test } from 'vitest';
import { SOUND_SETS, type SoundSet } from '../../src/audio/keys';
import { STATE_CUT_S, STATE_DB, STATE_SET, STATE_STEP_DB, STATE_STEPS } from '../../src/audio/model/blockSounds';
import { AIR, COLLIDE, REGISTRY, SHAPE } from '../../src/world/blocks/index';
import { SHAPE_CROSS } from '../../src/world/blocks/kinds';

/** Every state of the types `is` takes. */
const statesOf = (is: (name: string) => boolean): number[] =>
  Array.from({ length: REGISTRY.stateCount }, (_, s) => s).filter((s) => is(REGISTRY.TYPE_NAMES[REGISTRY.STATE_TYPE[s]!]!));
const named = (...names: string[]): number[] => statesOf((n) => names.includes(n));
const of = (name: string): SoundSet | undefined => SOUND_SETS[STATE_SET[REGISTRY.parseStateKey(name)]!];

const PLANTS = named('short_grass', 'fern', 'dandelion', 'poppy');
const TORCHES = named('torch', 'wall_torch');
const WOOLS = statesOf((n) => n.endsWith('_wool'));
const LADDERS = named('ladder');
const ICES = named('ice', 'packed_ice');

describe('the set', () => {
  test('every state but air has a set', () => {
    for (let s = 0; s < REGISTRY.stateCount; s++) expect(STATE_SET[s] === 255, String(s)).toBe(s === AIR);
  });

  test.each([
    ['stone', 'stone'], ['obsidian', 'stone'], ['deepslate_ruby_ore', 'stone'], ['grass_block', 'grass'], ['moss_block', 'grass'],
    ['oak_leaves', 'grass'], ['fern', 'grass'], ['sand', 'sand'], ['oak_planks', 'wood'], ['torch', 'wood'], ['snow_block', 'snow'],
    ['glass', 'glass'], ['ice', 'glass'], ['packed_ice', 'glass'], ['red_wool', 'wool'], ['mud', 'mud'], ['clay', 'mud'], ['dirt', 'dirt'],
    ['podzol', 'dirt'], ['gravel', 'gravel'], ['abyss_ash', 'ash'], ['abyss_stone', 'abyss'], ['abyss_shale', 'abyss'],
  ] as const)('%s sounds as %s', (name, set) => {
    expect(of(name)).toBe(set);
  });

  test('each of the twelve sets has a block', () => {
    const used = new Set(Array.from(STATE_SET.subarray(0, REGISTRY.stateCount)).filter((i) => i !== 255));
    expect([...used].map((i) => SOUND_SETS[i]).sort()).toEqual([...SOUND_SETS].sort());
  });
});

describe('the level', () => {
  test('the groups hold what their names say', () => {
    expect([PLANTS, TORCHES, WOOLS, LADDERS, ICES].map((g) => g.length)).toEqual([4, 5, 16, 4, 2]);
  });

  test('the plants are the crossed shapes, and nothing else is', () => {
    expect(Array.from({ length: REGISTRY.stateCount }, (_, s) => s).filter((s) => SHAPE[s] === SHAPE_CROSS)).toEqual(PLANTS);
  });

  test('plants −6 dB and cut at 0.12 s; torches −6, wool −3; the rest 0 and whole', () => {
    for (let s = 0; s < REGISTRY.stateCount; s++) {
      const plant = PLANTS.includes(s);
      expect(STATE_DB[s], String(s)).toBe(plant || TORCHES.includes(s) ? -6 : WOOLS.includes(s) ? -3 : 0);
      expect(STATE_CUT_S[s], String(s)).toBe(plant ? Math.fround(0.12) : 0);
    }
  });

  test('ice, packed ice and the ladder step at −4, the rest at 0', () => {
    for (let s = 0; s < REGISTRY.stateCount; s++) {
      expect(STATE_STEP_DB[s], String(s)).toBe(ICES.includes(s) || LADDERS.includes(s) ? -4 : 0);
    }
  });
});

test('plants and torches are not stepped on; the ladder is, though it does not collide', () => {
  for (const s of [AIR, ...PLANTS, ...TORCHES]) expect(STATE_STEPS[s], String(s)).toBe(0);
  for (const s of LADDERS) expect([COLLIDE[s], STATE_STEPS[s]], String(s)).toEqual([0, 1]);
  for (let s = 0; s < REGISTRY.stateCount; s++) if (COLLIDE[s] !== 0) expect(STATE_STEPS[s], String(s)).toBe(1);
});
