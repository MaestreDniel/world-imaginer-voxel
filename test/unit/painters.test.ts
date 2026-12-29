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

describe('the caves (SP8a task 10)', () => {
  test('every tile is painted', () =>
    expect(TILE_NAMES.filter((t) => TILE_INFO[t].family === 'cave' && isStandIn(t))).toEqual([]));
  test('the abyss rocks stay darker than deepslate', () => {
    const top = (t: TileName) => Math.max(...paintTile(t).flatMap((p) => [...meanOf(p, false)]));
    for (const t of ['abyss_stone', 'abyss_stone_veined', 'cracked_abyss_stone', 'abyss_shale', 'abyss_shale_top'] as const) {
      expect(top(t), t).toBeLessThan(top('deepslate') - 4);
    }
  });
  test('the vein meets every side at its middle, in every variant', () => {
    const violet = (p: Uint8Array, x: number, y: number) => { const i = 4 * (32 * y + x); return p[i + 2]! - p[i + 1]!; };
    for (const [v, p] of paintTile('abyss_stone_veined').entries()) {
      for (const [name, at] of [['west', [0, 1]], ['east', [31, 1]], ['north', [1, 0]], ['south', [1, 31]]] as const) {
        const side = (k: number) => (name === 'west' || name === 'east' ? violet(p, at[0], k) : violet(p, k, at[1]));
        const middle = Math.max(side(15), side(16));
        const rest = [4, 8, 24, 28].map(side);
        expect(middle, `variant ${v}, ${name}`).toBeGreaterThan(Math.max(...rest));
      }
    }
  });
});

describe('wool, dripstone, obsidian (SP8a task 13)', () => {
  const look = TILE_NAMES.filter((t) => TILE_INFO[t].family === 'look');
  test('every tile is painted', () => expect(look.filter(isStandIn)).toEqual([]));
  test('the wools share one drawing', () => {
    const shape = (t: TileName) => paintTile(t).map((p) => {
      const seen = new Map<string, number>();
      return Array.from({ length: 1024 }, (_, i) => { const c = p.subarray(4 * i, 4 * i + 3).join(); if (!seen.has(c)) seen.set(c, seen.size); return seen.get(c); });
    });
    const white = shape('white_wool');
    for (const t of ['red_wool', 'gray_wool', 'yellow_wool'] as const) expect(shape(t), t).toEqual(white);
  });
  test('felt is almost smooth: its lightest and darkest pixels stay close', () => {
    for (const t of look.filter((n) => n.endsWith('_wool'))) for (const p of paintTile(t)) {
      const g = Array.from({ length: 1024 }, (_, i) => p[4 * i + 1]!);
      expect(Math.max(...g) - Math.min(...g), t).toBeLessThanOrEqual(48);
    }
  });
});
