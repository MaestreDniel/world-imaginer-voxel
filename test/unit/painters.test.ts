import { describe, expect, test } from 'vitest';
import { TILE_NAMES, type TileName } from '../../src/core/tiles';
import { TILE_INFO } from '../../src/textures/layers';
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

describe('the built blocks: wood and stone (SP8a task 11a)', () => {
  const paintTile = (t: TileName) => PAINTERS[t](t);
  test('every tile is painted', () =>
    expect((['oak_planks', 'oak_log', 'oak_log_turned', 'oak_log_end', 'cobblestone', 'bricks'] as const).filter(isStandIn)).toEqual([]));
  test('the lying bark is the bark, turned', () =>
    expect(paintTile('oak_log_turned')).toEqual(paintTile('oak_log').map((p) => turnTile(p, 1))));
});

describe('the built blocks: glass, ladder, torches (SP8a task 11b)', () => {
  const paintTile = (t: TileName) => PAINTERS[t](t);
  const solid = (t: TileName, v = 0) => (x: number, y: number) => paintTile(t)[v]![4 * (32 * y + x) + 3] === 255;
  const all = (fn: (x: number, y: number) => void) => { for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) fn(x, y); };
  const band = (k: number) => k < 8 || (k >= 12 && k < 20) || k >= 24;
  test('every tile is painted', () =>
    expect(TILE_NAMES.filter((t) => TILE_INFO[t].family === 'built' && isStandIn(t))).toEqual([]));
  test('the torches fill their boxes and nothing else', () => {
    const [torch, wall, top] = [solid('torch'), solid('wall_torch'), solid('torch_top')];
    all((x, y) => {
      expect(torch(x, y), `torch ${x},${y}`).toBe(x >= 12 && x < 20 && y >= 12);
      expect(wall(x, y), `wall_torch ${x},${y}`).toBe(band(x) && y >= 4 && y < 24);
      expect(top(x, y), `torch_top ${x},${y}`).toBe(band(x) && band(y));
    });
  });
  test('the wall torch is the same stick three times', () => {
    const p = paintTile('wall_torch')[0]!;
    const stick = (x0: number) => Array.from({ length: 32 }, (_, y) => [...p.subarray(4 * (32 * y + x0), 4 * (32 * y + x0 + 8))]);
    expect(stick(12)).toEqual(stick(0));
    expect(stick(24)).toEqual(stick(0));
  });
  test('the ladder: two unbroken rails where the sketch has them, nothing at the sides', () => {
    const s = solid('ladder');
    for (let y = 0; y < 32; y++) {
      for (const x of [5, 6, 7, 8, 23, 24, 25, 26]) expect(s(x, y), `${x},${y}`).toBe(true);
      for (const x of [0, 1, 2, 3, 28, 29, 30, 31]) expect(s(x, y), `${x},${y}`).toBe(false);
    }
    expect([s(16, 7), s(4, 11), s(27, 11)]).toEqual([false, true, true]);
  });
  test('glass: a closed frame of one tone, at least 80 % clear', () => {
    for (let v = 0; v < 3; v++) {
      const s = solid('glass', v);
      let clear = 0;
      const ring = new Set<string>();
      all((x, y) => {
        if (!s(x, y)) clear++;
        if (x % 31 === 0 || y % 31 === 0) ring.add(paintTile('glass')[v]!.subarray(4 * (32 * y + x), 4 * (32 * y + x) + 4).join());
      });
      expect(ring.size, `variant ${v}`).toBe(1);
      expect(clear / 1024, `variant ${v}`).toBeGreaterThanOrEqual(0.8);
    }
  });
});
