import { describe, expect, test } from 'vitest';
import { PLACES, UNITS, type PlaceId, type UnitId } from '../../src/audio/keys';
import { createBiomeTable } from '../../src/audio/model/biomePlaces';
import { createDirector, type DirectorInput } from '../../src/audio/model/director';
import { createHeard, HEARD, NONE, WHERE } from '../../src/audio/model/listen';
import { createRand } from '../../src/audio/rand';
import type { Scene } from '../../src/audio/types';
import { CAVE_BIOME, CAVE_BIOME_NAMES } from '../../src/core/constants';
import { SURFACE_BIOMES, type SurfaceBiome } from '../../src/gen/biomes/registry';
import { FLUID_WATER } from '../../src/world/blocks/fluid';

const TABLE = createBiomeTable(SURFACE_BIOMES);
const id = (b: SurfaceBiome): number => SURFACE_BIOMES.indexOf(b);
const unit = (u: UnitId): number => UNITS.indexOf(u);
const dB = (d: number): number => 10 ** (d / 20);

describe('the biome table (SP8c1 spec §5.4)', () => {
  const PLACE_OF: Readonly<Record<SurfaceBiome, PlaceId>> = {
    ocean: 'coast', deep_ocean: 'coast', warm_ocean: 'coast', frozen_ocean: 'snow',
    beach: 'coast', snowy_beach: 'snow', stony_shore: 'coast',
    river: 'river', frozen_river: 'snow',
    plains: 'meadow', meadow: 'meadow', forest: 'forest', birch_forest: 'forest', dark_forest: 'forest', taiga: 'forest',
    snowy_taiga: 'snow', snowy_plains: 'snow',
    desert: 'desert', savanna: 'savanna', swamp: 'swamp', jungle: 'jungle', badlands: 'desert',
    windswept_hills: 'mountain', snowy_slopes: 'snow', stony_peaks: 'mountain', jagged_peaks: 'mountain', frozen_peaks: 'mountain',
    volcano: 'volcano',
  };
  const WATER: Partial<Record<SurfaceBiome, number>> = { ocean: 1, warm_ocean: 1, frozen_ocean: 1, deep_ocean: 2, river: 3, frozen_river: 3 };

  test('each of the 28 biomes has its place, its water, its nights and its high ground', () => {
    expect(SURFACE_BIOMES).toHaveLength(28);
    for (const b of SURFACE_BIOMES) {
      const i = id(b);
      expect([b, PLACES[TABLE.place[i]!], TABLE.water[i], TABLE.coldNight[i], TABLE.high[i]])
        .toEqual([b, PLACE_OF[b], WATER[b] ?? 0, b === 'taiga' ? 1 : 0, WATER[b] === undefined && b !== 'volcano' ? 1 : 0]);
    }
  });

  test('the ids are the given order; an unknown name throws, and so do more names than the listener counts', () => {
    const t = createBiomeTable(['volcano', 'river']);
    expect([[...t.place].map((p) => PLACES[p]), [...t.water]]).toEqual([['volcano', 'river'], [0, 3]]);
    for (const name of ['the_moon', 'toString', '']) expect(() => createBiomeTable(['plains', name])).toThrow(RangeError);
    expect(() => createBiomeTable(new Array<string>(33).fill('plains'))).toThrow(RangeError);
  });
});

type Counts = Partial<Record<SurfaceBiome, number>>;
type Spot = readonly [number, number];
interface Over {
  where?: number; caveBiome?: number; sky?: number; blocked?: number;
  /** In blocks. */
  mean?: number;
  fluid?: number; loaded?: number; passes?: number;
  /** The natural ground; and what stands on the eye's column, where the player built there. */
  naturalY?: number; groundY?: number;
  sea?: Spot; river?: Spot; land?: Spot | null; deep?: number;
  biomes?: Counts;
  /** What the whole grid has besides `biomes`. */
  near?: Counts;
  /** Points of sea ice in the whole grid, none of them close. */
  nearIce?: number;
}

/** The listener's answer, by hand: in the open on a plain at y 64, unless `over` says otherwise. */
function scene(over: Over = {}, heard = createHeard()): Int32Array {
  heard.fill(0);
  heard.fill(NONE, HEARD.seaX, HEARD.landZ + 1);
  heard[HEARD.where] = over.where ?? WHERE.open;
  heard[HEARD.caveBiome] = over.caveBiome ?? CAVE_BIOME.plain;
  heard[HEARD.sky] = over.sky ?? 15;
  heard[HEARD.blocked] = over.blocked ?? 5;
  heard[HEARD.mean] = Math.round((over.mean ?? 16) * 64);
  heard[HEARD.fluid] = over.fluid ?? 0;
  heard[HEARD.loaded] = over.loaded ?? 1;
  heard[HEARD.passes] = over.passes ?? 1;
  heard[HEARD.naturalY] = over.naturalY ?? 64;
  heard[HEARD.groundY] = over.groundY ?? heard[HEARD.naturalY]!;
  for (const [at, spot] of [[HEARD.seaX, over.sea], [HEARD.riverX, over.river], [HEARD.landX, over.land === undefined ? [0, 0] : over.land]] as const) {
    if (spot) heard.set(spot, at);
  }
  heard[HEARD.deep] = over.deep ?? 0;
  for (const [b, n] of Object.entries(over.biomes ?? { plains: 49 })) {
    heard[HEARD.biome + id(b as SurfaceBiome)] = n;
    heard[HEARD.near + id(b as SurfaceBiome)] = n;
    heard[HEARD.cells]! += n;
  }
  for (const [b, n] of Object.entries(over.near ?? {})) heard[HEARD.near + id(b as SurfaceBiome)] = n;
  heard[HEARD.nearIce] = over.nearIce ?? 0;
  return heard;
}

const FPS = 60;
/** A director at 60 steps a second; `away` holds the units that are not made. */
function stage(over: Over = {}) {
  const director = createDirector(TABLE);
  const away = new Set<UnitId>();
  const input: DirectorInput = { heard: scene(over), x: 0, y: 65, z: 0, night: 0, dt: 1 / FPS, jumped: false, ready: (u) => !away.has(UNITS[u]!) };
  let s!: Scene;
  return {
    input, away,
    hear(o: Over): void { scene(o, input.heard); },
    /** Steps on. `each` sees every step. */
    run(seconds: number, each?: (s: Scene) => void): Scene {
      for (let i = Math.round(seconds / input.dt); i > 0; i--) {
        s = director.step(input);
        input.jumped = false;
        each?.(s);
      }
      return s;
    },
    weight: (u: UnitId): number => s.weight[unit(u)]!,
    wanted: (u: UnitId): number => s.wanted[unit(u)]!,
    /** What sounds, by name. */
    on: (): string[] => UNITS.filter((_u, i) => s.weight[i]! > 0),
  };
}
const SETTLE = 12;
const FOREST: Over = { biomes: { forest: 49 } };
const DESERT: Over = { biomes: { desert: 49 } };
const ABYSS: Over = { where: WHERE.abyss, caveBiome: CAVE_BIOME.abyss, sky: 0, blocked: 14 };
const squares = (s: Scene, but: readonly UnitId[] = []): number =>
  UNITS.reduce((sum, u, i) => (but.includes(u) ? sum : sum + s.weight[i]! ** 2), 0);

describe('the director: what sounds where (SP8c1 spec §5.3)', () => {
  test('a border of 60 and 40 % gives both, and the squares add up to 1', () => {
    const p = stage({ biomes: { plains: 30, desert: 20 } });
    const s = p.run(SETTLE);
    expect(p.on()).toEqual(['meadow', 'desert']);
    expect(p.weight('meadow') ** 2).toBeCloseTo(0.6, 5);
    expect(p.weight('desert') ** 2).toBeCloseTo(0.4, 5);
    expect(squares(s)).toBeCloseTo(1, 5);
  });

  test('a drained sea is silent, a frozen one is snow', () => {
    const p = stage({ biomes: { ocean: 49 } });
    p.run(SETTLE);
    expect(p.on()).toEqual([]);
    p.hear({ biomes: { ocean: 20, river: 5, frozen_ocean: 25 } });
    p.run(SETTLE);
    expect(p.on()).toEqual(['snow']);
    expect(p.weight('snow') ** 2).toBeCloseTo(0.5, 5);
  });

  test('the wood turns at night; taiga without crickets: warmNight 0', () => {
    const p = stage({ biomes: { forest: 20, dark_forest: 29 } });
    p.run(SETTLE);
    expect(p.on()).toEqual(['forest']);
    p.input.night = 0.25;
    p.run(SETTLE);
    expect([p.weight('forest') ** 2, p.weight('forest-night') ** 2].map((v) => +v.toFixed(4))).toEqual([0.75, 0.25]);
    p.input.night = 1;
    expect(p.run(SETTLE).warmNight).toBe(1);
    expect(p.on()).toEqual(['forest-night']);
    p.hear({ biomes: { taiga: 49 } });
    expect(p.run(1).warmNight).toBeGreaterThan(0.5); // not at once: the night wood goes on sounding
    expect(p.run(SETTLE).warmNight).toBe(0);
    expect(p.weight('forest-night')).toBe(1);
    p.hear({ biomes: { taiga: 10, birch_forest: 30, plains: 9 } });
    expect(p.run(SETTLE).warmNight).toBeCloseTo(0.75, 5);
    // The night is the woods' alone.
    p.hear({ biomes: { jungle: 49 } });
    p.run(SETTLE);
    expect(p.on()).toEqual(['jungle']);
  });

  test('ground at 150 is mountain, at 110 is not; an eye at 150 over a plain is not', () => {
    const p = stage({ naturalY: 110 });
    p.input.y = 111;
    p.run(SETTLE);
    expect(p.on()).toEqual(['meadow']);
    p.hear({ naturalY: 130 });
    p.input.y = 131;
    p.run(SETTLE);
    expect([p.weight('meadow') ** 2, p.weight('mountain') ** 2].map((v) => +v.toFixed(4))).toEqual([0.5, 0.5]);
    p.hear({ naturalY: 150 });
    p.input.y = 151;
    p.run(SETTLE);
    expect(p.on()).toEqual(['mountain']);
    p.hear({ naturalY: 150, biomes: { volcano: 49 } });
    p.run(SETTLE);
    expect(p.on()).toEqual(['volcano']);
    p.hear({ naturalY: 64 });
    p.input.y = 150;
    p.run(SETTLE);
    expect(p.on()).toEqual(['meadow', 'sky']);
  });

  test('a bridge or a tower at 160 over a plain is no mountain, under it or on it; on it, and beside it, the high wind', () => {
    const p = stage({ naturalY: 64, groundY: 160 });
    p.run(SETTLE);
    expect([p.on(), p.weight('meadow')]).toEqual([['meadow'], 1]);
    for (const groundY of [160, 64]) {
      p.hear({ naturalY: 64, groundY });
      p.input.y = 161.6;
      p.run(SETTLE);
      expect(p.on()).toEqual(['sky']);
      expect(p.weight('sky')).toBeCloseTo(0.631, 3);
    }
  });

  test('sea: nothing at 64 blocks, alone at 8; the deep one 4 dB less when land is 64 away', () => {
    const p = stage({ sea: [64, 0] });
    p.input.y = 63;
    p.run(SETTLE);
    expect(p.on()).toEqual(['meadow']);
    p.hear({ sea: [36, 0] });
    const s = p.run(SETTLE);
    expect(p.weight('coast') ** 2).toBeCloseTo(0.5, 5);
    expect(squares(s)).toBeCloseTo(1, 5);
    p.hear({ sea: [8, 0] });
    p.run(SETTLE);
    expect([p.on(), p.weight('coast')]).toEqual([['coast'], 1]);
    // The distance is straight, height included.
    p.hear({ sea: [0, 0], naturalY: 99 });
    p.input.y = 99;
    p.run(SETTLE);
    expect(p.weight('coast') ** 2).toBeCloseTo(0.5, 5);
    p.input.y = 65;
    for (const [land, deep, down] of [[64, 1, -4], [48, 1, -2], [32, 1, 0], [64, 0, 0], [null, 1, -4]] as const) {
      p.hear({ sea: [0, 0], deep, land: land === null ? null : [0, land], biomes: {} });
      p.run(SETTLE);
      expect(p.on()).toEqual(['coast']);
      expect(p.weight('coast')).toBeCloseTo(dB(down), 4);
    }
  });

  test('a river adds to the land and takes nothing from it', () => {
    const p = stage({ river: [0, 8] });
    p.input.y = 63;
    p.run(SETTLE);
    expect([p.weight('meadow'), p.weight('river')]).toEqual([1, 1]);
    p.hear({ river: [0, 36] });
    p.run(SETTLE);
    expect(p.weight('meadow')).toBe(1);
    expect(p.weight('river') ** 2).toBeCloseTo(0.5, 5);
  });

  test('climb to y 400: places 0, sky 0.63, and back', () => {
    const p = stage();
    p.input.y = 64 + 24;
    p.run(SETTLE);
    expect(p.on()).toEqual(['meadow']);
    p.input.y = 64 + 60;
    p.run(SETTLE);
    expect(p.weight('meadow') ** 2).toBeCloseTo(0.5, 5);
    p.input.y = 400;
    p.run(SETTLE);
    expect(p.on()).toEqual(['sky']);
    expect(p.weight('sky')).toBeCloseTo(0.631, 3);
    p.input.y = 65;
    p.run(SETTLE);
    expect([p.on(), p.weight('meadow')]).toEqual([['meadow'], 1]);
  });

  test('roof: -15 dB in a closed house, 0 in a cave, where the cave is 1', () => {
    const p = stage();
    p.run(SETTLE);
    p.hear({ where: WHERE.room, sky: 0, blocked: 14 });
    const before = p.weight('meadow');
    p.run(1 / FPS);
    expect(before - p.weight('meadow')).toBeLessThan(0.06); // no step: it goes down over 0.7 s
    p.run(SETTLE);
    expect(p.weight('meadow')).toBeCloseTo(dB(-15), 4);
    p.hear({ where: WHERE.room, sky: 9, blocked: 7 });
    p.run(SETTLE);
    expect(p.weight('meadow')).toBeCloseTo(dB(-15 * 0.4 * 0.5), 4);
    p.hear({ where: WHERE.cave, sky: 0, blocked: 14 });
    p.run(SETTLE);
    expect([p.on(), p.weight('cave')]).toEqual([['cave'], 1]);
  });

  test.each([['plain', 'cave'], ['lush', 'lush-cave'], ['dripstone', 'dripstone-cave'], ['abyss', 'abyss']] as const)('%s cave: %s at 1, alone', (kind, place) => {
    const p = stage({ where: kind === 'abyss' ? WHERE.abyss : WHERE.cave, caveBiome: CAVE_BIOME_NAMES.indexOf(kind), sky: 0, blocked: 14, sea: [0, 0], river: [0, 0] });
    p.input.y = 20;
    p.run(SETTLE);
    expect([p.on(), p.weight(place)]).toEqual([[place], 1]);
  });

  test('echo: tunnel alone at mean 2 blocks, cave alone at 8, both 0 in a field', () => {
    const p = stage({ blocked: 7 });
    let s = p.run(SETTLE);
    expect([s.tunnel, s.cave]).toEqual([0, 0]);
    for (const [mean, tunnel, cave] of [[1, 1, 0], [2, 1, 0], [4, Math.SQRT1_2, Math.SQRT1_2], [8, 0, 1], [24, 0, 1]] as const) {
      p.hear({ where: WHERE.cave, sky: 0, blocked: 14, mean });
      s = p.run(SETTLE);
      expect(s.tunnel).toBeCloseTo(tunnel, 5);
      expect(s.cave).toBeCloseTo(cave, 5);
    }
    p.hear({ where: WHERE.room, sky: 6, blocked: 7, mean: 2 });
    expect(p.run(SETTLE).tunnel).toBeCloseTo(0.3, 5);
    p.hear({});
    expect(p.run(0.7).tunnel).toBeCloseTo(0.3 / Math.E, 2); // smoothed over 0.7 s
  });
});

describe('the director: how it moves (SP8c1 spec §5.3)', () => {
  test('a whole change takes 3.5 s, on the power, and the squares go on adding up to 1; 1 s for the first answer and after a jump', () => {
    const p = stage();
    p.run(0.5);
    expect(p.weight('meadow') ** 2).toBeCloseTo(0.5, 2);
    p.run(0.6);
    expect(p.weight('meadow')).toBe(1);
    p.hear(FOREST);
    p.run(1.75, (s) => { expect(squares(s)).toBeCloseTo(1, 5); });
    expect(p.weight('forest') ** 2).toBeCloseTo(0.5, 2);
    p.run(1.7);
    expect(p.on()).toEqual(['meadow', 'forest']);
    p.run(0.1);
    expect(p.on()).toEqual(['forest']);
    p.hear(DESERT);
    p.input.jumped = true;
    p.run(0.5);
    expect(p.weight('desert') ** 2).toBeCloseTo(0.5, 2);
    p.run(0.55);
    expect(p.on()).toEqual(['desert']);
    // And slow again from there.
    p.hear(FOREST);
    p.run(1.75);
    expect(p.weight('forest') ** 2).toBeCloseTo(0.5, 2);
  });

  test('before an answer, silence; after a jump nothing changes until there is one: the rays for a cave, the whole grid for the open', () => {
    const p = stage({ loaded: 0, passes: 0, biomes: {} });
    let s = p.run(1);
    expect([p.on(), [...s.wanted].some((w) => w > 0)]).toEqual([[], false]);
    p.hear({ loaded: 1, passes: 0, biomes: {} });
    p.run(1);
    expect(p.on()).toEqual([]);
    p.hear(FOREST);
    p.run(2);
    expect(p.on()).toEqual(['forest']);
    p.input.jumped = true;
    p.hear({ loaded: 0, passes: 0, biomes: {} });
    p.run(0.2);
    p.hear({ loaded: 1, passes: 0, biomes: {} });
    p.run(0.4);
    expect(p.weight('forest')).toBe(1);
    // Late as it is, the answer still takes 1 s.
    p.hear({ ...ABYSS, passes: 0 });
    s = p.run(1 / FPS);
    expect(p.wanted('abyss')).toBe(2);
    p.run(1.05);
    expect(p.on()).toEqual(['abyss']);
  });

  test('after a jump to where there is no answer yet, the old place goes on for 3 s and its fade, then silence until there is one', () => {
    const p = stage({ ...FOREST, river: [0, 0] });
    p.input.y = 63;
    p.run(SETTLE);
    p.input.jumped = true;
    p.hear({ loaded: 0, passes: 0, biomes: {} });
    p.run(2.95);
    expect([p.weight('forest'), p.weight('river'), p.wanted('forest')]).toEqual([1, 1, 2]);
    // A second jump on the way begins no new wait.
    p.input.jumped = true;
    p.run(0.05 + 0.5);
    expect(p.weight('forest') ** 2).toBeCloseTo(0.5, 1);
    p.run(0.6);
    expect([p.on(), p.wanted('forest')]).toEqual([[], 1]);
    p.run(20);
    expect(p.on()).toEqual([]);
    p.hear({ ...ABYSS, passes: 0 });
    p.run(1.05);
    expect([p.on(), p.weight('abyss')]).toEqual([['abyss'], 1]);
    // With no jump the last answer stays, however long the gap.
    p.hear({ loaded: 0, biomes: {} });
    p.run(20);
    expect([p.on(), p.weight('abyss')]).toEqual([['abyss'], 1]);
  });

  test('a column that is not loaded and a fluid keep the last place, its roof and its echo; a world that opens under water has its place', () => {
    const p = stage({ biomes: { plains: 49 }, sky: 6, blocked: 7, mean: 8 });
    const before = p.run(SETTLE);
    const [weight, echo] = [p.weight('meadow'), before.cave];
    for (const over of [{ loaded: 0 }, { fluid: FLUID_WATER }]) {
      p.hear({ ...FOREST, ...over, sky: 0, blocked: 14, mean: 2, sea: [0, 0] });
      const s = p.run(SETTLE);
      expect(p.on()).toEqual(['meadow']);
      expect(p.weight('meadow')).toBeCloseTo(weight, 5);
      expect([s.cave, s.tunnel].map((v) => +v.toFixed(4))).toEqual([+echo.toFixed(4), 0]);
    }
    const q = stage({ sea: [0, 0], biomes: {}, fluid: FLUID_WATER });
    q.run(2);
    expect(q.on()).toEqual(['coast']);
    q.input.jumped = true;
    q.hear({ ...FOREST, fluid: FLUID_WATER });
    q.run(2);
    expect(q.on()).toEqual(['forest']);
  });

  test('the weakest of four is left out; a fourth place waits at 0 until one of the three is there', () => {
    const p = stage({ biomes: { plains: 20, desert: 15, jungle: 10, swamp: 5 } });
    p.run(SETTLE);
    expect(p.on()).toEqual(['meadow', 'jungle', 'desert']);
    expect(p.wanted('swamp')).toBe(1);
    p.hear({ biomes: { plains: 20, desert: 15, swamp: 15 } });
    let waited = 0;
    p.run(SETTLE, (s) => {
      expect(UNITS.filter((_u, i) => s.weight[i]! > 0).length).toBeLessThanOrEqual(3);
      if (s.weight[unit('swamp')] === 0) waited++;
    });
    expect(waited / FPS).toBeGreaterThan(0.5);
    expect(p.on()).toEqual(['meadow', 'swamp', 'desert']);
    // The high wind is not counted.
    p.input.y = 64 + 60;
    p.run(SETTLE);
    expect(p.on()).toEqual(['meadow', 'swamp', 'desert', 'sky']);
  });

  // Lit as the open, so that no roof comes down on the old places and the squares are the power alone.
  const CAVE: Over = { where: WHERE.cave };
  test.each([
    ['plains 47, desert 1, jungle 1, then a cave', { biomes: { plains: 47, desert: 1, jungle: 1 } }, 0, CAVE, 'cave'],
    ['the same, then savanna', { biomes: { plains: 47, desert: 1, jungle: 1 } }, 0, { biomes: { savanna: 49 } }, 'savanna'],
    ['three alike, then a cave', { biomes: { plains: 16, desert: 16, jungle: 16 } }, 0, CAVE, 'cave'],
    ['a wood at dusk by a river, then a cave', { ...FOREST, river: [0, 0] }, 0.5, CAVE, 'cave'],
  ] as const)('from three places to a fourth there is no hole: %s', (_name, from, night, to, place) => {
    for (const [jumped, most] of [[false, 4.05], [true, 1.2]] as const) {
      const p = stage(from);
      p.input.y = 63;
      p.input.night = night;
      p.run(SETTLE);
      expect(p.on()).toHaveLength(3);
      p.hear(to);
      p.input.jumped = jumped;
      let least = 1;
      let high = 0;
      p.run(most, (s) => {
        least = Math.min(least, squares(s, ['river']));
        high = Math.max(high, UNITS.filter((_u, i) => s.weight[i]! > 0).length);
      });
      expect(least).toBeGreaterThan(0.99);
      expect(high).toBe(3);
      expect([p.on(), p.weight(place)]).toEqual([[place], 1]);
    }
  });

  test('from three places to three others: two cross with the strongest, the third comes when it is gone', () => {
    const p = stage({ biomes: { plains: 47, desert: 1, jungle: 1 } });
    p.run(SETTLE);
    p.hear({ biomes: { savanna: 24, swamp: 15, volcano: 10 } });
    let least = 1;
    p.run(4.5, (s) => { least = Math.min(least, squares(s)); });
    expect(least).toBeGreaterThan(0.75);
    expect(p.on()).toEqual(['swamp', 'savanna', 'volcano']);
    expect(squares(p.run(1))).toBeCloseTo(1, 5);
  });

  test('after a jump, a place that waited is as fast as the rest', () => {
    const p = stage({ biomes: { plains: 20, desert: 15, jungle: 14 } });
    p.run(SETTLE);
    p.hear({ biomes: { plains: 20, desert: 15, swamp: 14 } });
    p.input.jumped = true;
    p.run(0.25);
    expect(p.weight('swamp')).toBe(0);
    p.run(0.4); // 0.3 s for the jungle to go, 0.3 s for the swamp to come
    expect(p.weight('swamp') ** 2).toBeCloseTo(14 / 49, 5);
  });

  test('the deep sea falls over 0.7 s, not at once', () => {
    const p = stage({ sea: [0, 0], deep: 1, land: [0, 32], biomes: {} });
    p.run(SETTLE);
    p.hear({ sea: [0, 0], deep: 1, land: [0, 64], biomes: {} });
    p.run(1 / FPS);
    expect(p.weight('coast')).toBeGreaterThan(0.98);
    p.run(0.7 - 1 / FPS);
    expect(p.weight('coast')).toBeCloseTo(dB(-4) + (1 - dB(-4)) / Math.E, 2);
  });

  test('384 blocks a second over borders: `wanted` 2 only after 0.5 s, never a fourth place; at once for the first answer and after `jumped`', () => {
    const p = stage();
    p.run(1 / FPS);
    expect(p.wanted('meadow')).toBe(2);
    p.run(5);
    // A biome each 100 blocks, seen by a grid each 33 frames or not, always gone again within 0.27 s.
    const over: SurfaceBiome[] = ['desert', 'jungle', 'swamp', 'savanna', 'volcano', 'snowy_plains'];
    for (let i = 0; i < 60; i++) {
      p.hear({ biomes: { [over[i % over.length]!]: 30, [over[(i + 2) % over.length]!]: 10, [over[(i + 3) % over.length]!]: 9 }, near: { badlands: 3 } });
      p.run(100 / 384, (s) => {
        expect(s.wanted.filter((w) => w === 2).length).toBeLessThanOrEqual(3);
        expect(UNITS.filter((_u, k) => s.weight[k]! > 0).length).toBeLessThanOrEqual(3);
      });
    }
    const q = stage();
    q.run(5);
    for (let i = 0; i < 60; i++) {
      q.hear({ biomes: { [over[i % over.length]!]: 49 } });
      q.run(100 / 384, (s) => { expect([...s.wanted]).not.toContain(2); });
    }
    q.hear(DESERT);
    q.run(0.45);
    expect(q.wanted('desert')).toBe(1);
    q.run(0.1);
    expect(q.wanted('desert')).toBe(2);
    q.hear({ ...FOREST });
    q.input.jumped = true;
    q.run(1 / FPS);
    expect([q.wanted('forest'), q.wanted('desert')]).toEqual([2, 0]);
  });

  test('a place that never comes: the old one is silent after 3 s and its fade', () => {
    const p = stage(FOREST);
    p.run(SETTLE);
    p.away.add('abyss');
    p.hear(ABYSS);
    p.input.y = 20;
    // Held for 3 s: only the roof comes down on it.
    p.run(2.9);
    expect(p.weight('forest')).toBeGreaterThanOrEqual(dB(-15));
    p.run(0.1 + 1.75);
    expect(p.weight('forest')).toBeCloseTo(dB(-15) * Math.SQRT1_2, 2);
    expect(p.run(1.85).wanted[unit('abyss')]).toBe(2);
    expect(p.on()).toEqual([]);
    p.away.clear();
    p.run(4);
    expect([p.on(), p.weight('abyss')]).toEqual([['abyss'], 1]);
  });

  test('a river stays with its land while the next place is not made, and goes with it', () => {
    const p = stage({ ...FOREST, river: [0, 0] });
    p.input.y = 63;
    p.run(SETTLE);
    p.away.add('cave');
    p.hear(CAVE);
    p.run(2.9);
    expect([p.weight('forest'), p.weight('river')]).toEqual([1, 1]);
    p.run(0.1 + 1.75);
    expect(p.weight('forest') ** 2).toBeCloseTo(0.5, 1);
    expect(p.weight('river')).toBeCloseTo(p.weight('forest'), 5);
    p.run(1.85);
    expect(p.on()).toEqual([]);
    // A river that goes on takes nothing from what the land may hold.
    const q = stage({ ...FOREST, river: [0, 0] });
    q.input.y = 63;
    q.run(SETTLE);
    q.away.add('desert');
    q.hear({ ...DESERT, river: [0, 0] });
    q.run(2.9);
    expect([q.weight('forest'), q.weight('river')]).toEqual([1, 1]);
  });

  test('the 3 s are from the first want, whatever is wanted next', () => {
    const p = stage(FOREST);
    p.run(SETTLE);
    for (const u of ['desert', 'swamp', 'abyss'] as const) p.away.add(u);
    for (const over of [DESERT, { biomes: { swamp: 49 } }, ABYSS, DESERT, ABYSS]) {
      p.hear(over);
      p.run(1.4);
    }
    expect(p.on()).toEqual([]);
  });

  test('what is ready comes at once, and what is there holds only the part of the missing', () => {
    const p = stage(FOREST);
    p.away.add('desert');
    p.run(SETTLE);
    p.hear({ biomes: { plains: 25, desert: 25 } });
    p.run(2.5, (s) => { expect(squares(s)).toBeCloseTo(1, 5); });
    expect([p.weight('forest') ** 2, p.weight('meadow') ** 2].map((v) => +v.toFixed(3))).toEqual([0.5, 0.5]);
    p.away.clear();
    p.run(SETTLE);
    expect(p.on()).toEqual(['meadow', 'desert']);
    // With nothing there yet, nothing is waited for.
    const q = stage({ biomes: { plains: 25, desert: 25 } });
    q.away.add('desert');
    q.run(1);
    expect(q.weight('meadow') ** 2).toBeCloseTo(0.5, 5);
  });

  test('ahead: the plain cave, and a desert 50 blocks away', () => {
    const p = stage({ near: { desert: 12 } });
    const wanted = (): string[] => UNITS.filter((u) => p.wanted(u) === 1);
    p.run(SETTLE);
    expect([wanted(), p.wanted('meadow')]).toEqual([['desert', 'cave'], 2]);
    p.hear({ near: { ocean: 9 }, sea: [60, 0], river: [0, 60] });
    p.input.y = 120;
    p.run(SETTLE);
    expect(wanted()).toEqual(['coast', 'river', 'cave']);
    p.input.y = 65;
    p.hear({ near: { ocean: 9, river: 2 } }); // drained: nothing to make
    p.run(SETTLE);
    expect(wanted()).toEqual(['cave']);
    p.hear({ near: { taiga: 1 } });
    p.run(SETTLE);
    expect(wanted()).toEqual(['forest', 'forest-night', 'cave']);
    p.hear(FOREST);
    p.run(SETTLE);
    expect([wanted(), p.wanted('forest')]).toEqual([['forest-night', 'cave'], 2]);
    p.hear({ ...FOREST, where: WHERE.cave, sky: 0, blocked: 14 });
    p.run(SETTLE);
    expect([wanted(), p.wanted('cave')]).toEqual([['forest', 'forest-night'], 2]);
  });

  test('ahead: snow, from sea ice that is not close yet', () => {
    const p = stage({ nearIce: 1 });
    p.run(SETTLE);
    expect([p.input.heard[HEARD.ice], p.on(), p.wanted('snow')]).toEqual([0, ['meadow'], 1]);
    p.hear({});
    p.run(SETTLE);
    expect(p.wanted('snow')).toBe(0);
  });

  test('10 h of random scenes: at most 3 places over 0, land and sea squares at most 1, no NaN', () => {
    const r = createRand(19);
    const p = stage();
    p.input.dt = 1 / 20; // 720,000 steps
    const river = unit('river');
    const count = (): Counts => Object.fromEntries(Array.from({ length: r.int(0, 5) }, () => [r.pick(SURFACE_BIOMES), r.int(1, 20)]));
    const spot = (): Spot | undefined => (r.chance(0.3) ? [r.int(-64, 64), r.int(-64, 64)] : undefined);
    const seen = new Set<number>();
    let worst = 0;
    let most = 0;
    let bad = 0;
    const check = (s: Scene): void => {
      let places = 0;
      let sum = 0;
      for (let u = 0; u < UNITS.length; u++) {
        const w = s.weight[u]!;
        if (!(w >= 0 && w <= 1)) bad++;
        if (w > 0) {
          seen.add(u);
          if (u < PLACES.length) places++;
          if (u !== river) sum += w * w;
        }
      }
      if (!(s.tunnel >= 0 && s.tunnel <= 1 && s.cave >= 0 && s.cave <= 1 && s.warmNight >= 0 && s.warmNight <= 1)) bad++;
      if (places > most) most = places;
      if (sum > worst) worst = sum;
    };
    for (let left = 36_000; left > 0;) {
      const seconds = Math.min(left, r.chance(0.5) ? r.range(0.1, 2) : r.range(2, 30));
      left -= Math.max(seconds, 0.05);
      const where = r.int(0, 3);
      p.hear({
        where, caveBiome: where === WHERE.abyss ? CAVE_BIOME.abyss : r.int(0, 2), sky: r.int(0, 15), blocked: r.int(0, 14), mean: r.range(0.5, 24),
        fluid: r.chance(0.1) ? FLUID_WATER : 0, loaded: r.chance(0.9) ? 1 : 0, passes: r.int(0, 3), naturalY: r.int(40, 200),
        sea: spot(), river: spot(), land: spot() ?? null, deep: r.int(0, 1), biomes: count(), near: count(),
      });
      p.input.x = r.range(-32, 32);
      p.input.y = r.chance(0.2) ? r.range(-70, 420) : r.range(40, 120);
      p.input.night = r.chance(0.5) ? r.int(0, 1) : r();
      p.input.jumped = r.chance(0.1);
      if (r.chance(0.5)) p.away.clear();
      else for (let i = r.int(1, 8); i > 0; i--) p.away.add(r.pick(UNITS));
      p.run(seconds, check);
    }
    expect([bad, most]).toEqual([0, 3]);
    expect(worst).toBeGreaterThan(0.99);
    expect(worst).toBeLessThanOrEqual(1 + 1e-6);
    expect(seen.size).toBe(UNITS.length);
  });
});
