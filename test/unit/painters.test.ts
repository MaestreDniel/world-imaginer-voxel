import { describe, expect, test } from 'vitest';
import { TILE_NAMES, type TileName } from '../../src/core/tiles';
import { TILE_INFO } from '../../src/textures/layers';
import { paintTile } from '../../src/textures/paint';
import { LINEAR_OF_BYTE } from '../../src/textures/painters/core/palette';
import { turnTile } from '../../src/textures/painters/core/sheet';
import { isStandIn, PAINTERS } from '../../src/textures/painters/index';
import { coloursOf, edgeExcess, linearMeanOf, meanOf, pixelGap } from '../harness/tileRules';

// The rules every tile must meet (SP8a spec §2.4), checked on what its painter gives.

/** The largest difference between two colours' channels. */
const apart = (a: readonly number[], b: readonly number[]) => Math.max(...a.map((v, c) => Math.abs(v - b[c]!)));

test.each(TILE_NAMES.filter((t) => t !== 'missing'))('%s meets the tile rules', (t) => {
  const { variants, turns, cutout, tint, edges, maxColours, target } = TILE_INFO[t];
  const tiles = PAINTERS[t](t);
  expect(tiles.map((p) => p.length), `${t}: bytes of each variant`).toEqual(Array.from({ length: variants }, () => 4096));

  const failures: string[] = [];
  const atMost = (what: string, value: number, bound: number) => { if (!(value <= bound)) failures.push(`${t} ${what}: ${value} > ${bound}`); };
  const atLeast = (what: string, value: number, bound: number) => { if (!(value >= bound)) failures.push(`${t} ${what}: ${value} < ${bound}`); };
  const means = tiles.map((p) => meanOf(p, cutout));
  const linearTarget = target.map((b) => 255 * LINEAR_OF_BYTE[b]!);

  tiles.forEach((p, v) => {
    atMost(`variant ${v}, mean against the target`, apart(means[v]!, target), 10);
    atMost(`variant ${v}, linear mean against the target`, apart(linearMeanOf(p, cutout), linearTarget), 12);
    atMost(`variant ${v}, colours`, coloursOf(p, cutout), maxColours);
    for (let i = 0; i < 1024; i++) {
      const alpha = p[4 * i + 3]!;
      const right = cutout ? alpha === 0 || alpha === 255 : tint === 'none' ? alpha === 128 : alpha >= 128;
      if (!right) failures.push(`${t} variant ${v}, alpha at ${i % 32},${i >> 5}: ${alpha}`);
      if (cutout && alpha === 0) atMost(`variant ${v}, clear pixel ${i % 32},${i >> 5} against the mean`, apart([...p.subarray(4 * i, 4 * i + 3)], means[v]!), 1);
    }
    for (let w = 0; w < v; w++) {
      atMost(`variants ${w} and ${v}, means`, apart(means[w]!, means[v]!), 2);
      if (!isStandIn(t)) atLeast(`variants ${w} and ${v}, pixel gap`, pixelGap(tiles[w]!, p), 1);
    }
  });

  // Every variant beside every variant, itself included; a tile that turns, after each pair of quarter turns too.
  const turned = tiles.map((p) => (turns ? [0, 1, 2, 3] : [0]).map((q) => turnTile(p, q)));
  for (const axis of ['x', 'y'] as const) {
    if (edges !== 'all' && edges !== axis) continue;
    turned.forEach((as, v) => turned.forEach((bs, w) => as.forEach((a, q) => bs.forEach((b, r) =>
      atMost(`variant ${v} turned ${q} beside ${w} turned ${r} on ${axis}, edge excess`, edgeExcess(a, b, axis), 0)))));
  }
  expect(failures).toEqual([]);

  PAINTERS[t](t).forEach((p, v) => expect(p, `${t} variant ${v}: the same bytes again`).toEqual(tiles[v]));
});

test('every tile has a painter, and no other name; `missing` is not a stand-in', () => {
  expect(Object.keys(PAINTERS).sort()).toEqual([...TILE_NAMES].sort());
  expect(isStandIn('missing')).toBe(false);
});

describe('the hill: earth and grass (SP8a task 9a)', () => {
  const paintTile = (t: TileName) => PAINTERS[t](t);
  const alphas = (t: TileName) => paintTile(t).map((p) => p.filter((_, i) => i % 4 === 3));
  test('every tile is painted', () =>
    expect((['dirt', 'stone', 'grass_top', 'grass_side'] as const).filter(isStandIn)).toEqual([]));
  test('the whole grass top takes the tint', () => {
    for (const [v, a] of alphas('grass_top').entries()) expect(a.filter((x) => x !== 255).length, `variant ${v}`).toBe(0);
  });
  test('the grass side: tinted at the top, earth at the foot, the fringe deep and uneven', () => {
    for (const [v, a] of alphas('grass_side').entries()) {
      expect(new Set(a), `variant ${v}`).toEqual(new Set([128, 255]));
      expect(a.subarray(0, 3 * 32).every((x) => x === 255), `variant ${v}: rows 0-2`).toBe(true);
      expect(a.subarray(24 * 32).every((x) => x === 128), `variant ${v}: rows 24-31`).toBe(true);
      const depth = Array.from({ length: 32 }, (_, x) => Array.from({ length: 32 }, (_, y) => a[y * 32 + x]!).lastIndexOf(255) + 1);
      expect(Math.max(...depth) - Math.min(...depth), `variant ${v}`).toBeGreaterThanOrEqual(5);
    }
  });
  test('its earth is the dirt block\'s own', () => {
    const colours = (p: Uint8Array, a: number) => new Set(Array.from({ length: 1024 }, (_, i) => i)
      .filter((i) => p[4 * i + 3] === a).map((i) => p.subarray(4 * i, 4 * i + 3).join()));
    const dirt = new Set(paintTile('dirt').flatMap((p) => [...colours(p, 128)]));
    for (const p of paintTile('grass_side')) for (const c of colours(p, 128)) expect(dirt.has(c), c).toBe(true);
  });
});

describe('the hill: sands, gravel, snow (SP8a task 9b)', () => {
  test('every tile is painted', () =>
    expect(TILE_NAMES.filter((t) => TILE_INFO[t].family === 'hill' && isStandIn(t))).toEqual([]));
});

describe('the other earths (SP8a task 12a)', () => {
  test('every tile is painted', () => expect((['coarse_dirt', 'podzol_top', 'podzol_side', 'mud', 'clay', 'red_sand', 'red_sandstone', 'red_sandstone_top'] as const).filter(isStandIn)).toEqual([]));
  test('the podzol\'s side is litter over the dirt block\'s own earth', () => {
    const row = (p: Uint8Array, y: number) => Array.from({ length: 32 }, (_, x) => p.subarray(4 * (32 * y + x), 4 * (32 * y + x) + 3).join());
    const dirt = new Set(paintTile('dirt').flatMap((p) => Array.from({ length: 32 }, (_, y) => row(p, y)).flat()));
    for (const [v, p] of paintTile('podzol_side').entries()) {
      expect(row(p, 0).filter((c) => dirt.has(c)), `variant ${v}: litter above`).toEqual([]);
      for (let y = 20; y < 32; y++) expect(row(p, y).every((c) => dirt.has(c)), `variant ${v}, row ${y}`).toBe(true);
    }
  });
  test('red is not the yellow one in another colour', () => {
    const order = (t: TileName) => { const p = paintTile(t)[0]!; const m = meanOf(p, false)[0]; return Array.from({ length: 1024 }, (_, i) => p[4 * i]! > m); };
    for (const [a, b] of [['sand', 'red_sand'], ['sandstone', 'red_sandstone']] as const) {
      const [p, q] = [order(a), order(b)];
      expect(p.filter((x, i) => x !== q[i]).length, b).toBeGreaterThan(200);
    }
  });
});

describe('the other ground (SP8a task 12b)', () => {
  const ground = TILE_NAMES.filter((t) => TILE_INFO[t].family === 'ground');
  test('every tile is painted', () => expect(ground.filter(isStandIn)).toEqual([]));
  test('each terracotta has its own drawing', () => {
    const clay = ground.filter((t) => t.endsWith('terracotta'));
    expect(clay).toHaveLength(7);
    const dark = clay.map((t) => { const p = paintTile(t)[0]!; const m = meanOf(p, false)[1]; return Array.from({ length: 1024 }, (_, i) => (p[4 * i + 1]! < m - 2 ? 1 : 0)).join(''); });
    expect(new Set(dark).size).toBe(7);
  });
});
