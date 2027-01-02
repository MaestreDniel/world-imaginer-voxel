import { describe, expect, test } from 'vitest';
import { UNITS, type UnitId } from '../../src/audio/keys';
import { createBiomeTable } from '../../src/audio/model/biomePlaces';
import { createDirector } from '../../src/audio/model/director';
import { createHeard, HEARD, listen, NONE, WHERE, type ListenReader, type WaterKinds } from '../../src/audio/model/listen';
import type { Scene } from '../../src/audio/types';
import { SURFACE_BIOMES, type SurfaceBiome } from '../../src/gen/biomes/registry';
import { FLUID_LAVA, FLUID_WATER, LAVA_SOURCE, WATER_SOURCE } from '../../src/world/blocks/fluid';
import { AIR, ICE, PACKED_ICE, REGISTRY, STONE } from '../../src/world/blocks/index';
import { createStore } from '../../src/world/store/store';

const ABYSS_STONE = REGISTRY.parseStateKey('abyss_stone');
/** Cave bytes: a cave kind in bits 0-3, the cave biome in bits 4-7. */
const PLAIN_CAVE = 0x01;
const LUSH_CAVE = 0x11;
const ABYSS_CAVE = 0x31;

describe('caveAt and surfaceBiomeAt (SP8c1 spec §6)', () => {
  test('the cave byte and the surface biome of a Published column, at negative x too; -1 where it is not Published; no throw at any y', () => {
    const s = createStore({ shared: false, maxBlockBytes: 8 << 20, maxByteBytes: 8 << 20 });
    for (const cx of [2, -3]) {
      const w = s.claimColumn(cx, -1, 0);
      const cave = new Uint8Array(4096);
      // y 20 is section 5's fifth layer; the voxel is local (5, 7).
      cave[(4 << 8) | (7 << 4) | 5] = LUSH_CAVE + cx;
      // What a read with no range check would find, so that its zeros are not luck. At y 320 and 400 it runs on into the
      // proto set: section 1's fluid and section 9's cave. At y -65 it takes the empty generated-block mask for slot 0,
      // the first dense channel written (this cave), at its top layer.
      cave.fill(9, 15 << 8);
      const caves = new Map([[0, 7], [9, 8], [23, 7]]);
      for (let sy = 0; sy < 24; sy++) {
        const uniform = caves.get(sy);
        w.setProto(sy, new Uint16Array(4096), new Uint8Array(4096).fill(sy === 1 ? WATER_SOURCE : 0),
          sy === 5 ? cave : uniform === undefined ? undefined : new Uint8Array(4096).fill(uniform));
        w.shareFinal(sy, new Uint8Array(4096));
      }
      w.aux().surfaceBiome[(7 << 4) | 5] = 20 + cx;
      w.commit(3);
    }
    const z = -16 + 7;
    for (const cx of [2, -3]) {
      const x = 16 * cx + 5;
      expect(s.caveAt(x, 20, z)).toBe(LUSH_CAVE + cx);
      expect(s.caveAt(x + 1, 20, z)).toBe(0);
      expect(s.caveAt(x, 21, z)).toBe(0);
      expect([s.caveAt(x, 319, z), s.caveAt(x, -64, z)]).toEqual([7, 7]);
      expect([s.caveAt(x, 320, z), s.caveAt(x, 400, z), s.caveAt(x, -65, z)]).toEqual([0, 0, 0]);
      expect(() => s.lightAt(x, 400, z)).toThrow(RangeError);
      expect(s.surfaceBiomeAt(x, z)).toBe(20 + cx);
      expect(s.surfaceBiomeAt(x, z + 1)).toBe(0);
    }
    const absent = 16 * 9;
    expect([s.caveAt(absent, 20, z), s.caveAt(absent, 400, z), s.surfaceBiomeAt(absent, z)]).toEqual([-1, -1, -1]);
    // Claimed and decorated, not yet Published: no answer either.
    const w = s.claimColumn(9, -1, 0);
    w.commit(2);
    expect([s.caveAt(absent, 20, z), s.surfaceBiomeAt(absent, z)]).toEqual([-1, -1]);
  });

  test('a Published column without aux A has no biome', () => {
    const s = createStore({ shared: false, maxBlockBytes: 8 << 20, maxByteBytes: 8 << 20 });
    s.claimColumn(0, 0, 0).commit(3);
    expect([s.caveAt(3, 20, 3), s.surfaceBiomeAt(3, 3)]).toEqual([0, -1]);
  });
});

/** Biome ids of these tests, and what water each is. */
const PLAINS = 0, SEA = 1, DEEP = 2, RIVER = 3, FOREST = 4;
const WATERS: WaterKinds = new Uint8Array([0, 1, 2, 3, 0]);

interface Fake {
  block?: (x: number, y: number, z: number) => number;
  /** The sky light 0-15. */
  sky?: (x: number, y: number, z: number) => number;
  fluid?: (x: number, y: number, z: number) => number;
  cave?: () => number;
  biome?: (x: number, z: number) => number;
  published?: (x: number, z: number) => boolean;
  /** `worldSurfaceWG`: the height of the natural ground (y + 1 of its highest block). */
  natural?: (x: number, z: number) => number;
  /** `motionBlocking`. */
  ground?: number;
}

/** A reader over functions. `lightAt` throws outside -64 … 319, as the store's does. */
function reader(f: Fake): ListenReader {
  const published = f.published ?? (() => true);
  return {
    blockAt: (x, y, z) => (published(x, z) ? f.block?.(x, y, z) ?? AIR : -1),
    fluidAt: (x, y, z) => (published(x, z) ? f.fluid?.(x, y, z) ?? 0 : 0),
    lightAt(x, y, z) {
      if (y < -64 || y > 319) throw new RangeError(`lightAt y ${y}`);
      // The low half is block light: it must not count.
      return published(x, z) ? ((f.sky?.(x, y, z) ?? 15) << 4) | 14 : -1;
    },
    caveAt: (x, _y, z) => (published(x, z) ? f.cave?.() ?? 0 : -1),
    surfaceBiomeAt: (x, z) => (published(x, z) ? f.biome?.(x, z) ?? PLAINS : -1),
    publishedAt: published,
    heightAt: (kind, x, z) => (published(x, z) ? (kind === 'worldSurfaceWG' ? f.natural?.(x, z) ?? 64 : f.ground ?? 64) : null),
  };
}

const calls = (n: number, r: ListenReader, heard: Int32Array, x = 0.5, y = 65.6, z = 0.5): Int32Array => {
  for (let i = 0; i < n; i++) listen(r, WATERS, x, y, z, false, heard);
  return heard;
};
const settle = (r: ListenReader, heard = createHeard(), x = 0.5, y = 65.6, z = 0.5): Int32Array => calls(40, r, heard, x, y, z);
const NAMES = Object.keys(WHERE);
const where = (h: Int32Array): string => NAMES[h[HEARD.where]!]!;

const FIELD: Fake = { block: (_x, y) => (y < 64 ? STONE : AIR), sky: (_x, y) => (y < 64 ? 0 : 15) };
/** A shell of stone 3 blocks from (0, 65, 0), standing on the field; `hole` opens it. */
const shell = (hole: (x: number, y: number, z: number) => boolean, sky: () => number): Fake => ({
  block: (x, y, z) => (y < 64 || (Math.max(Math.abs(x), Math.abs(y - 65), Math.abs(z)) === 3 && !hole(x, y, z)) ? STONE : AIR),
  sky: (x, y, z) => (Math.max(Math.abs(x), Math.abs(y - 65), Math.abs(z)) < 3 ? sky() : 15),
});
/** A cliff of `rock` west of x 0, its top at y 90, with a tunnel 1 wide and 2 high dug into it at y 64. */
const tunnel = (rock: number, cave: () => number = () => 0): Fake => ({
  block: (x, y, z) => (y < 64 || (x < 0 && y < 90 && !(z === 0 && (y === 64 || y === 65))) ? rock : AIR),
  sky: (x, y, z) => (x >= 0 ? (y < 64 ? 0 : 15) : y >= 90 ? 15 : z === 0 && (y === 64 || y === 65) ? Math.max(0, 15 + x) : 0),
  natural: (x) => (x < 0 ? 90 : 64),
  cave,
});

describe('where the listener is (SP8c1 spec §6)', () => {
  const PLACES: ReadonlyArray<readonly [string, string, Fake, number]> = [
    ['open field', 'open', FIELD, 0.5],
    ['yard of walls, no roof', 'open', shell((_x, y) => y === 68, () => 15), 0.5],
    ['closed house', 'room', shell(() => false, () => 0), 0.5],
    ['tunnel, 6 blocks in', 'cave', tunnel(STONE), -5.5],
    ['tunnel, 1 block in', 'open', tunnel(STONE), -0.5],
    ['dug tunnel in abyss rock', 'abyss', tunnel(ABYSS_STONE), -25.5],
    ['cave byte abyss', 'abyss', tunnel(STONE, () => ABYSS_CAVE), -25.5],
  ];
  test.each(PLACES)('%s: %s', (_name, expected, fake, x) => {
    const h = settle(reader(fake), createHeard(), x);
    expect(where(h)).toBe(expected);
    expect(h[HEARD.loaded]).toBe(1);
  });

  test('abyss rock counts only in the dark and with over half of the rays', () => {
    // 7 of the 14 rays (west, down, north and the 4 corners that go west) end on abyss rock, then an eighth.
    const box = (south: number): Fake => ({
      block: (x, y, z) => (x < 0 || y < 65 || (z < 0 && x === 0) ? ABYSS_STONE : z > 0 && x === 0 ? south : x > 0 || y > 65 ? STONE : AIR),
      sky: () => 0, natural: () => 90,
    });
    const seven = settle(reader(box(STONE)));
    expect([where(seven), seven[HEARD.blocked]]).toEqual(['cave', 14]);
    expect(where(settle(reader(box(ABYSS_STONE))))).toBe('abyss');
    expect(where(settle(reader({ ...box(ABYSS_STONE), sky: () => 1 })))).toBe('cave');
    // A natural cave of another kind, whatever its walls.
    expect(where(settle(reader({ ...box(ABYSS_STONE), cave: () => PLAIN_CAVE })))).toBe('cave');
  });

  test('a house that opens stays a room until sky 14 or half the rays', () => {
    let light = 0;
    let open = 0;
    // 1: the east wall (its ray and the two corners that rise), the roof and a window to the north, 9 rays left shut;
    // 2: windows to the south and the west, 7; 3: the west wall's northern half (a corner that rises), 6.
    const r = reader(shell((x, y, z) => (open >= 1 && (x === 3 || y === 68 || (x === 0 && z === -3)))
      || (open >= 2 && ((x === 0 && z === 3) || (x === -3 && z === 0))) || (open >= 3 && x === -3 && z < 0), () => light));
    const h = settle(r);
    const at = (sky: number, holes: number): readonly [string, number] => {
      light = sky;
      open = holes;
      settle(r, h);
      return [where(h), h[HEARD.blocked]!];
    };
    expect(at(0, 0)).toEqual(['room', 14]);
    expect(at(13, 0)).toEqual(['room', 14]);
    expect(at(14, 0)).toEqual(['open', 14]);
    expect(at(12, 0), 'it does not close again at 12').toEqual(['open', 14]);
    at(12, 1);
    expect(at(11, 1), 'nor at 11 with 9 rays').toEqual(['open', 9]);
    expect(at(11, 0)).toEqual(['room', 14]);
    expect(at(11, 1)).toEqual(['room', 9]);
    expect(at(11, 2)).toEqual(['room', 7]);
    expect(at(11, 3)).toEqual(['open', 6]);
  });

  test('sky 11 and 10 of the 14 rays shut a place in; sky 12 or 9 rays do not', () => {
    // No east wall (its ray and the two corners that rise) and no roof; then a window to the north as well.
    const ten = (x: number, y: number): boolean => x === 3 || y === 68;
    const nine = (x: number, y: number, z: number): boolean => ten(x, y) || (x === 0 && z === -3);
    const of = (hole: (x: number, y: number, z: number) => boolean, sky: number): readonly [string, number] => {
      const h = settle(reader(shell(hole, () => sky)));
      return [where(h), h[HEARD.blocked]!];
    };
    expect(of(ten, 11)).toEqual(['room', 10]);
    expect(of(ten, 12)).toEqual(['open', 10]);
    expect(of(nine, 11)).toEqual(['open', 9]);
  });

  test('a dug tunnel keeps the last kind of cave; the first one is plain', () => {
    let cave = 0;
    let rock = STONE;
    const r = reader({ ...tunnel(STONE, () => cave), block: (x, y, z) => (tunnel(rock).block!(x, y, z)) });
    const h = settle(r, createHeard(), -25.5);
    expect([where(h), h[HEARD.caveBiome]]).toEqual(['cave', 0]);
    cave = LUSH_CAVE;
    expect(settle(r, h, -25.5)[HEARD.caveBiome]).toBe(1);
    cave = 0;
    expect([where(settle(r, h, -25.5)), h[HEARD.caveBiome]]).toEqual(['cave', 1]);
    // The abyss is not a kind a tunnel in plain rock can keep.
    rock = ABYSS_STONE;
    expect([where(settle(r, h, -25.5)), h[HEARD.caveBiome]]).toEqual(['abyss', 3]);
    rock = STONE;
    expect([where(settle(r, h, -25.5)), h[HEARD.caveBiome]]).toEqual(['cave', 1]);
    // Nor is the abyss of a natural cave.
    cave = ABYSS_CAVE;
    expect([where(settle(r, h, -25.5)), h[HEARD.caveBiome]]).toEqual(['abyss', 3]);
    cave = 0;
    expect([where(settle(r, h, -25.5)), h[HEARD.caveBiome]]).toEqual(['cave', 1]);
    cave = PLAIN_CAVE;
    expect(settle(r, h, -25.5)[HEARD.caveBiome]).toBe(0);
  });

  test.each([400, -65, -100])('y %i: no throw; over 319 open', (y) => {
    const r = reader({ block: (_x, by) => (by < -64 ? STONE : by < 64 ? STONE : AIR), sky: (_x, by) => (by < 64 ? 0 : 15), cave: () => 0 });
    const h = settle(r, createHeard(), 0.5, y);
    if (y > 319) expect([where(h), h[HEARD.sky], h[HEARD.blocked], h[HEARD.mean]]).toEqual(['open', 15, 0, 24 * 64]);
    else expect([h[HEARD.sky], h[HEARD.blocked]]).toEqual([0, 14]);
    // Out of a cave and up: open at once, not shut in any more.
    expect(where(settle(reader(tunnel(STONE)), h, -25.5))).toBe('cave');
    if (y > 319) expect(where(settle(r, h, 0.5, y))).toBe('open');
  });

  test('a ray is shut by a block that stops the player, or where it ends in the dark', () => {
    // No walls within 24 blocks, no light: a great cavern. Mean 24 blocks, all shut.
    const dark = settle(reader({ sky: () => 0, natural: () => 200 }));
    expect([where(dark), dark[HEARD.blocked], dark[HEARD.mean]]).toEqual(['cave', 14, 24 * 64]);
    // Plants and torches stop no ray.
    const grass = settle(reader({ block: () => REGISTRY.parseStateKey('short_grass') }));
    expect([grass[HEARD.blocked], grass[HEARD.mean]]).toEqual([0, 24 * 64]);
    // A cell of 1 block: 6 rays of half a block and 8 of 0.768.
    const cell = settle(reader({ block: (x, y, z) => (x === 0 && y === 65 && z === 0 ? AIR : STONE), sky: () => 0 }));
    expect([cell[HEARD.blocked], cell[HEARD.mean]]).toEqual([14, 42]);
    // A wall 20 blocks away stops the ray that reaches it.
    const wall = settle(reader({ block: (x) => (x === 20 ? STONE : AIR) }));
    expect([wall[HEARD.blocked], wall[HEARD.mean]]).toEqual([1, Math.round((13 * 24 + 19.5) * 64 / 14)]);
    // A corner ray rises 0.6 of its side: it meets a ceiling 6 blocks up, whose face is 5.5 away, 5.5 / 0.6 blocks along
    // x and z; one 10 blocks up is beyond its 24 blocks, and only the ray straight up ends there.
    const ceiling = (up: number): Int32Array => settle(reader({ block: (_x, y) => (y === 65 + up ? STONE : AIR) }));
    const low = ceiling(6);
    expect([low[HEARD.blocked], low[HEARD.mean]]).toEqual([5, Math.round((9 * 24 + 5.5 + 4 * (5.5 / 0.6) * Math.hypot(1, 0.6, 1)) * 64 / 14)]);
    expect([ceiling(9)[HEARD.blocked], ceiling(10)[HEARD.blocked]]).toEqual([5, 1]);
    // No ray slips out through a corner whose post is missing.
    const posts = settle(reader(shell((x, _y, z) => Math.abs(x) === 3 && Math.abs(z) === 3, () => 0)));
    expect(posts[HEARD.blocked]).toBe(14);
  });

  test('a column that is not published keeps the last answer, loaded 0', () => {
    let there = true;
    const r = reader({ ...tunnel(STONE, () => LUSH_CAVE), published: () => there });
    const h = settle(r, createHeard(), -25.5);
    const before = h.slice(0, HEARD.near + 32);
    there = false;
    settle(r, h, -25.5);
    before[HEARD.loaded] = 0;
    expect(h.slice(0, HEARD.near + 32)).toEqual(before);
    there = true;
    calls(6, r, h, -25.5);
    expect(h[HEARD.loaded]).toBe(0);
    calls(1, r, h, -25.5);
    expect([h[HEARD.loaded], where(h)]).toEqual([1, 'cave']);
  });

  test('a column beside one that is not published: its rays end by the eye\'s own light', () => {
    const edge = { published: (x: number) => x < 5 };
    expect(settle(reader({ ...edge, sky: () => 15 }))[HEARD.blocked]).toBe(0);
    expect(settle(reader({ ...edge, sky: () => 0, natural: () => 200 }))[HEARD.blocked]).toBe(14);
  });

  test('the eye in a fluid: the last place stays; the first answer is judged as if it were dry', () => {
    let fluid = 0;
    let fake = tunnel(STONE);
    const r = reader({
      block: (x, y, z) => fake.block!(x, y, z), sky: (x, y, z) => fake.sky!(x, y, z),
      natural: (x, z) => fake.natural?.(x, z) ?? 64, ground: 90, fluid: () => fluid,
    });
    const h = settle(r, createHeard(), -25.5);
    expect([where(h), h[HEARD.fluid]]).toEqual(['cave', 0]);
    fluid = WATER_SOURCE;
    fake = FIELD;
    expect([where(settle(r, h, 0.5)), h[HEARD.fluid]]).toEqual(['cave', FLUID_WATER]);
    fluid = LAVA_SOURCE;
    expect([where(settle(r, h, 0.5)), h[HEARD.fluid]]).toEqual(['cave', FLUID_LAVA]);
    fluid = 0;
    expect([where(settle(r, h, 0.5)), h[HEARD.fluid]]).toEqual(['open', 0]);
    fluid = WATER_SOURCE;
    fake = tunnel(STONE);
    expect(where(settle(r, createHeard(), -25.5))).toBe('cave');
  });

  /**
   * Water up to y 63 over a floor, between steep banks, its light falling by one a block: sky light 8 at y 57 (the
   * shapes of (742, 57.5, 1658) and (734, 57.5, 1650) in the review links' world, both heard as a cave). `along`: open
   * to the north and the south.
   */
  const pond = (floor: number, along: boolean): Fake => {
    const rock = (x: number, y: number, z: number): boolean =>
      y < floor || (y < 64 && Math.max(Math.abs(x), along ? 0 : Math.abs(z)) > 3 + (y - 57) / 2);
    return {
      block: (x, y, z) => (rock(x, y, z) ? STONE : AIR), fluid: (x, y, z) => (y < 64 && !rock(x, y, z) ? WATER_SOURCE : 0),
      sky: (_x, y) => Math.max(0, Math.min(15, y - 49)),
    };
  };

  test.each([['a pond', pond(56, false)], ['a channel', pond(55, true)]] as const)('a world that opens under the water of %s is no cave', (_name, fake) => {
    const h = settle(reader(fake), createHeard(), 0.5, 57.5);
    // Dark and shut in enough for a cave: it is the column of water that says otherwise.
    expect([h[HEARD.fluid], h[HEARD.sky]]).toEqual([FLUID_WATER, 8]);
    expect(h[HEARD.blocked]).toBeGreaterThanOrEqual(10);
    expect([where(h), h[HEARD.loaded]]).toEqual(['open', 1]);
    // Dry, the same place is a hole to the ear, as before.
    expect(where(settle(reader({ ...fake, fluid: () => 0 }), createHeard(), 0.5, 57.5))).toBe('cave');
  });

  test('a world that opens in a flooded cave is in a cave: a natural one, or anything over the water', () => {
    const at = (fake: Fake): readonly [string, number] => {
      const h = settle(reader(fake), createHeard(), 0.5, 57.5);
      return [where(h), h[HEARD.caveBiome]!];
    };
    const open = pond(56, false);
    // The cave byte alone, under open water.
    expect(at({ ...open, cave: () => LUSH_CAVE })).toEqual(['cave', 1]);
    expect(at({ ...open, cave: () => ABYSS_CAVE })).toEqual(['abyss', 3]);
    // No byte: a roof of rock over the water; air under a roof; lava.
    const roof = (from: number, to: number): Fake => ({
      ...open, block: (x, y, z) => (y >= from && y < to ? STONE : open.block!(x, y, z)), fluid: (x, y, z) => (y >= from ? 0 : open.fluid!(x, y, z)),
      natural: () => to, ground: to,
    });
    expect(at(roof(60, 70))).toEqual(['cave', 0]);
    expect(at(roof(66, 70))).toEqual(['cave', 0]);
    expect(at({ ...open, fluid: () => LAVA_SOURCE })).toEqual(['cave', 0]);
  });

  test('once there is an answer, open water changes nothing', () => {
    const h = settle(reader(tunnel(STONE)), createHeard(), -25.5);
    expect(where(settle(reader(pond(56, false)), h, 0.5, 57.5))).toBe('cave');
  });

  test('the natural ground and the ground under the eye', () => {
    const h = settle(reader({ ...FIELD, natural: () => -3, ground: 91 }));
    expect([h[HEARD.naturalY], h[HEARD.groundY]]).toEqual([-3, 91]);
    // The topmost block of the ground is below it, the air over it is not.
    const shut: Fake = { block: () => STONE, sky: () => 0, natural: () => 65 };
    expect(where(settle(reader(shut), createHeard(), 0.5, 64.9))).toBe('cave');
    expect(where(settle(reader(shut), createHeard(), 0.5, 65))).toBe('room');
  });
});

describe('the biomes and the water around (SP8c1 spec §5.3, §6)', () => {
  const wet = (_x: number, y: number): number => (y <= 63 ? WATER_SOURCE : 0);
  /** Sea from x 20, deep from x 40, a river at z -30 … -20, forest west of x -40, plains between. */
  const coast = (x: number, z: number): number => (x >= 40 ? DEEP : x >= 20 ? SEA : z >= -30 && z <= -20 ? RIVER : x < -40 ? FOREST : PLAINS);

  test('nearest sea, river, land; deep; `near` counts a biome 60 blocks away, `biome` does not', () => {
    const h = settle(reader({ ...FIELD, biome: coast, fluid: wet }));
    // The points lie 4 apart from the eye's block, (0, 0).
    expect([h[HEARD.seaX], h[HEARD.seaZ], h[HEARD.deep]]).toEqual([20, 0, 0]);
    expect([h[HEARD.riverX], h[HEARD.riverZ]]).toEqual([0, -20]);
    expect([h[HEARD.landX], h[HEARD.landZ]]).toEqual([0, 0]);
    // 49 points of a grid of 4 lie within 16 blocks.
    expect([h[HEARD.cells], h[HEARD.biome + PLAINS], h[HEARD.biome + FOREST]]).toEqual([49, 49, 0]);
    expect(h[HEARD.near + FOREST]).toBeGreaterThan(0);
    expect([h[HEARD.near + SEA], h[HEARD.near + RIVER], h[HEARD.near + DEEP]], 'open water is not land').toEqual([0, 0, 0]);
    const out = settle(reader({ ...FIELD, biome: coast, fluid: wet }), createHeard(), 60.5, 65.6, 0.5);
    expect([out[HEARD.seaX], out[HEARD.deep], out[HEARD.cells]]).toEqual([60, 1, 0]);
    expect([out[HEARD.landX], out[HEARD.landZ]]).toEqual([16, 0]);
  });

  test('a drained or covered sea is not water: it is land of its own biome', () => {
    const seas: ReadonlyArray<readonly [string, Fake]> = [
      ['drained', { fluid: () => 0 }],
      ['covered', { block: (_x, y) => (y === 63 ? STONE : AIR), fluid: (_x, y) => (y < 63 ? WATER_SOURCE : 0) }],
      ['lava', { fluid: () => LAVA_SOURCE }],
    ];
    for (const [name, f] of seas) {
      const h = settle(reader({ ...f, biome: () => SEA }));
      expect([h[HEARD.seaX], h[HEARD.seaZ], h[HEARD.deep], h[HEARD.landX], h[HEARD.landZ]], name).toEqual([NONE, NONE, 0, 0, 0]);
      expect([h[HEARD.cells], h[HEARD.biome + SEA], h[HEARD.near + SEA]], name).toEqual([49, 49, 33 * 33]);
      expect([h[HEARD.ice], h[HEARD.nearIce]], name).toEqual([0, 0]);
    }
    // Water under another biome (a lake in the plains) is land to the ear.
    const lake = settle(reader({ fluid: wet, biome: () => PLAINS }));
    expect([lake[HEARD.seaX], lake[HEARD.riverX], lake[HEARD.near + PLAINS]]).toEqual([NONE, NONE, 33 * 33]);
  });

  const TABLE = createBiomeTable(SURFACE_BIOMES);
  const bio = (b: SurfaceBiome): number => SURFACE_BIOMES.indexOf(b);
  /** Listener and director together from a world's first frame, at (x, y, z); the scene after each of `n` frames. */
  const play = (r: ListenReader, x: number, y: number, z: number, n: number, dt = 1 / 60, each?: (s: Scene, frame: number) => void): Scene => {
    const heard = createHeard();
    const input = { heard, x, y, z, night: 0, dt, jumped: false, ready: () => true };
    const director = createDirector(TABLE);
    let scene = director.step(input);
    for (let i = 1; i <= n; i++) {
      listen(r, TABLE.water, x, y, z, false, heard);
      scene = director.step(input);
      each?.(scene, i);
    }
    return scene;
  };
  const weight = (s: Scene, u: UnitId): number => s.weight[UNITS.indexOf(u)]!;

  test('a world that opens 18 blocks under the open sea: the coast, with no roof over it and no cave\'s echo', () => {
    // Floor at y 40, water up to 64, its light falling by one a block: at y 45 the sky is 0 and the rays end on the floor.
    const sea: Fake = {
      block: (_x, y) => (y < 40 ? STONE : AIR), fluid: (_x, y) => (y >= 40 && y < 64 ? WATER_SOURCE : 0),
      sky: (_x, y) => Math.max(0, Math.min(15, y - 49)), biome: () => bio('ocean'),
    };
    for (const [y, far] of [[45.5, 17.5], [50.5, 12.5]] as const) {
      const s = play(reader(sea), 0.5, y, 0.5, 600);
      // Only the distance to the surface is left.
      expect(weight(s, 'coast'), `y ${y}`).toBeCloseTo(Math.sqrt((64 - far) / 56), 2);
      expect([s.cave, s.tunnel], `y ${y}`).toEqual([0, 0]);
    }
  });

  test('the first ambience sounds within 1 s at 30 frames a second, and at 20', () => {
    for (const fps of [30, 20]) {
      let first = Infinity;
      play(reader({ ...FIELD, biome: () => bio('plains') }), 0.5, 65.6, 0.5, 2 * fps, 1 / fps, (s, i) => { if (first === Infinity && s.weight.some((w) => w > 0)) first = i / fps; });
      expect(first, `${fps} frames a second`).toBeLessThanOrEqual(1);
    }
  });

  /** Ice at the sea's level over water, as the world makes it. */
  const sheet = (ice: number): Fake => ({ block: (_x, y) => (y === 63 ? ice : AIR), fluid: (_x, y) => (y < 63 ? WATER_SOURCE : 0) });

  test('ice at the sea\'s level over any water biome is land, counted as ice and not as its biome', () => {
    for (const ice of [ICE, PACKED_ICE]) {
      for (const b of [SEA, DEEP, RIVER]) {
        const h = settle(reader({ ...sheet(ice), biome: () => b }));
        expect([h[HEARD.seaX], h[HEARD.riverX], h[HEARD.landX], h[HEARD.landZ]]).toEqual([NONE, NONE, 0, 0]);
        expect([h[HEARD.cells], h[HEARD.ice], h[HEARD.nearIce], h[HEARD.biome + b], h[HEARD.near + b]]).toEqual([49, 49, 33 * 33, 0, 0]);
      }
    }
    // A land biome keeps its own sound, ice or not: a frozen lake in the plains is plains.
    const lake = settle(reader({ ...sheet(ICE), biome: () => PLAINS }));
    expect([lake[HEARD.ice], lake[HEARD.nearIce], lake[HEARD.biome + PLAINS]]).toEqual([0, 0, 49]);
  });

  test('the ice of any sea or river sounds like snow; drained, nothing; half open water, snow and coast (SP8c1 spec §5.4, §14)', () => {
    /** What sounds after 10 s on the ice at (0, 64, 0), by name. */
    const sounds = (b: SurfaceBiome, f: Fake): string[] => {
      const scene = play(reader({ ...f, biome: () => bio(b) }), 0.5, 65.6, 0.5, 600);
      return UNITS.filter((_u, i) => scene.weight[i]! > 0);
    };
    for (const b of ['ocean', 'deep_ocean', 'warm_ocean', 'river', 'frozen_ocean', 'frozen_river'] as const) {
      expect(sounds(b, sheet(ICE)), b).toEqual(['snow']);
      expect(sounds(b, sheet(PACKED_ICE)), b).toEqual(['snow']);
    }
    for (const b of ['ocean', 'deep_ocean', 'river'] as const) expect(sounds(b, { fluid: () => 0 }), b).toEqual([]);
    const half: Fake = {
      block: (x, y) => (y === 63 && x < 30 ? ICE : AIR), fluid: (x, y) => (y < 63 || (y === 63 && x >= 30) ? WATER_SOURCE : 0),
    };
    expect(sounds('ocean', half).sort()).toEqual(['coast', 'snow']);
  });

  test('one hole in the ice is no sea, wherever one stands beside it; the open water past the ice is', () => {
    const hole = (b: SurfaceBiome): Fake => {
      const open = (x: number, z: number): boolean => x === 0 && z === 0;
      return {
        block: (x, y, z) => (y === 63 && !open(x, z) ? ICE : AIR), fluid: (x, y, z) => (y < 63 || (y === 63 && open(x, z)) ? WATER_SOURCE : 0),
        biome: () => bio(b),
      };
    };
    // Each offset of the grid of 4 blocks.
    for (let x = 0; x < 4; x++) for (let z = 0; z < 4; z++) {
      const h = createHeard();
      for (let i = 0; i < 40; i++) listen(reader(hole('frozen_ocean')), TABLE.water, x + 0.5, 65.6, z + 0.5, false, h);
      expect([h[HEARD.seaX], h[HEARD.ice], h[HEARD.nearIce], h[HEARD.cells]], `${x}, ${z}`).toEqual([NONE, 49, 33 * 33, 49]);
    }
    for (const b of ['frozen_ocean', 'ocean', 'frozen_river'] as const) {
      const s = play(reader(hole(b)), 4.5, 65.6, 0.5, 600);
      expect([weight(s, 'snow'), weight(s, 'coast'), weight(s, 'river')], b).toEqual([1, 0, 0]);
    }
    // Ice up to 19 and open water from 20 on, to each side: the point at 20 has ice beside it, the next one has not.
    for (const at of [[24, 0], [-24, 0], [0, 24], [0, -24]] as const) {
      const on = (x: number, z: number): number => (x * at[0] + z * at[1]) / 24;
      const edge: Fake = {
        block: (x, y, z) => (y === 63 && on(x, z) < 20 ? ICE : AIR),
        fluid: (x, y, z) => (y < 63 || (y === 63 && on(x, z) >= 20) ? WATER_SOURCE : 0),
      };
      const sea = settle(reader({ ...edge, biome: () => SEA }));
      expect([sea[HEARD.seaX], sea[HEARD.seaZ]]).toEqual(at);
      const river = settle(reader({ ...edge, biome: () => RIVER }));
      expect([river[HEARD.riverX], river[HEARD.riverZ]]).toEqual(at);
    }
  });

  test('points that are not published count nowhere', () => {
    const h = settle(reader({ ...FIELD, published: (x) => x >= -2 }));
    expect(h[HEARD.near + PLAINS]).toBe(17 * 33);
  });
});

describe('a few reads a frame', () => {
  test('an answer after 7 calls; the first grid after 17 and the next ones after 33, and nothing of them before; `jumped` starts afresh', () => {
    const r = reader({ ...tunnel(STONE, () => LUSH_CAVE), biome: () => FOREST });
    const h = createHeard();
    const empty = h.slice(0, HEARD.near + 32);
    expect([h[HEARD.loaded], h[HEARD.passes], h[HEARD.seaX], h[HEARD.riverZ], h[HEARD.landX]]).toEqual([0, 0, NONE, NONE, NONE]);
    calls(6, r, h, -25.5);
    expect(h.slice(0, HEARD.near + 32)).toEqual(empty);
    calls(1, r, h, -25.5);
    // The ray along the tunnel ends 24 blocks on, near its mouth, in the light.
    expect([h[HEARD.loaded], where(h), h[HEARD.caveBiome], h[HEARD.blocked]]).toEqual([1, 'cave', 1, 13]);
    const grid = (): Int32Array => h.slice(HEARD.passes, HEARD.near + 32);
    calls(9, r, h, -25.5);
    expect(grid()).toEqual(empty.slice(HEARD.passes));
    calls(1, r, h, -25.5);
    expect([h[HEARD.passes], h[HEARD.cells], h[HEARD.near + FOREST]]).toEqual([1, 49, 33 * 33]);
    calls(32, r, h, -25.5);
    expect(h[HEARD.passes]).toBe(1);
    calls(1, r, h, -25.5);
    expect([h[HEARD.passes], h[HEARD.near + FOREST]]).toEqual([2, 33 * 33]);
    // A teleport in the middle of both: nothing of the old place is left, and both start again.
    calls(3, r, h, -25.5);
    const field = reader(FIELD);
    listen(field, WATERS, 1000.5, 65.6, -7.5, true, h);
    expect(h.slice(0, HEARD.near + 32)).toEqual(empty);
    calls(5, field, h, 1000.5, 65.6, -7.5);
    expect(h[HEARD.loaded]).toBe(0);
    calls(1, field, h, 1000.5, 65.6, -7.5);
    expect([h[HEARD.loaded], where(h), h[HEARD.caveBiome], h[HEARD.passes]]).toEqual([1, 'open', 0, 0]);
    calls(9, field, h, 1000.5, 65.6, -7.5);
    expect(h[HEARD.passes]).toBe(0);
    calls(1, field, h, 1000.5, 65.6, -7.5);
    expect([h[HEARD.passes], h[HEARD.near + FOREST], h[HEARD.near + PLAINS], h[HEARD.landX], h[HEARD.landZ]]).toEqual([1, 0, 33 * 33, 1000, -8]);
  });

  test('a teleport to a column that is not published forgets the old place too', () => {
    const h = settle(reader(tunnel(STONE)), createHeard(), -25.5);
    listen(reader({ published: () => false }), WATERS, 0.5, 65.6, 0.5, true, h);
    expect(h).toEqual(createHeard());
  });

  test('a grid keeps the centre it began with', () => {
    const r = reader({ ...FIELD, biome: () => PLAINS });
    const h = createHeard();
    for (let i = 0; i < 17; i++) listen(r, WATERS, 0.5 + i, 65.6, 0.5, false, h);
    expect([h[HEARD.passes], h[HEARD.landX], h[HEARD.landZ], h[HEARD.near + PLAINS]]).toEqual([1, 0, 0, 33 * 33]);
    for (let i = 17; i < 17 + 33; i++) listen(r, WATERS, 0.5 + i, 65.6, 0.5, false, h);
    expect([h[HEARD.passes], h[HEARD.landX], h[HEARD.landZ], h[HEARD.near + PLAINS]]).toEqual([2, 17, 0, 33 * 33]);
  });
});
