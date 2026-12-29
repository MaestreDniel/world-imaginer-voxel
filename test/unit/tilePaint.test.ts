import { expect, test } from 'vitest';
import {
  cellHash, crossShift, PLACEMENT_PERIOD, slowVariation, turnsOf, variantOf,
} from '../../src/core/placement';
import { TILE_ID, TILE_NAMES, type TileName } from '../../src/core/tiles';
import { FIRST_LAYER, LAYER_COUNT, storedTurns, TILE_INFO } from '../../src/textures/layers';
import { buildTiles, flatTiles, LEVELS, paintTile, tileFingerprint, type PaintedTiles } from '../../src/textures/paint';
import { mipLevels } from '../../src/textures/painters/core/mips';
import { byteOfLinear, LINEAR_OF_BYTE } from '../../src/textures/painters/core/palette';
import { turnTile } from '../../src/textures/painters/core/sheet';

// Mips, the assembly of the tile array, block placement and the tiles' fingerprints (SP8a spec §4.3, §4.4, §8).

test('cellHash: pinned values, and a period of 1,024 also below zero', () => {
  expect(cellHash(0, 0, 0)).toBe(0);
  expect(cellHash(1, 2, 3)).toBe(2593612663);
  expect(cellHash(-1, 64, -1025)).toBe(9858148);
  expect(cellHash(511, 70, 512)).toBe(2050482422);
  expect(cellHash(-1, 64, -1025)).toBe(cellHash(1023, 64, 1023));
});

test('variants and turns are shared out evenly', () => {
  const variants = [0, 0, 0];
  const turns = [0, 0, 0, 0];
  for (let y = 0; y < 16; y++) for (let z = 0; z < 64; z++) for (let x = 0; x < 64; x++) {
    const h = cellHash(x, y, z);
    variants[variantOf(h, 3)]!++;
    turns[turnsOf(h)]!++;
  }
  const cells = 64 * 64 * 16;
  expect(variants).toHaveLength(3);
  expect(turns).toHaveLength(4);
  for (const n of variants) expect(Math.abs(n / cells - 1 / 3)).toBeLessThanOrEqual(0.01);
  for (const n of turns) expect(Math.abs(n / cells - 1 / 4)).toBeLessThanOrEqual(0.01);
});

test('crossShift stays within a quarter; slowVariation is smooth and repeats', () => {
  const out = new Float64Array(2);
  let least = Infinity, most = -Infinity;
  for (let z = -40; z < 40; z++) for (let x = -40; x < 40; x++) {
    crossShift(x, z, out);
    least = Math.min(least, out[0]!, out[1]!);
    most = Math.max(most, out[0]!, out[1]!);
  }
  expect([least, most]).toEqual([-0.25, 0.25]); // both ends are reached

  const P = PLACEMENT_PERIOD;
  const map = Float64Array.from({ length: P * P }, (_, i) => slowVariation(i % P, Math.floor(i / P)));
  let step = 0, low = 255, high = 0, wrong = 0;
  for (let z = 0; z < P; z++) for (let x = 0; x < P; x++) {
    const v = map[P * z + x]!;
    step = Math.max(step, Math.abs(map[P * z + (x + 1) % P]! - v), Math.abs(map[P * ((z + 1) % P) + x]! - v));
    low = Math.min(low, v);
    high = Math.max(high, v);
    if (!Number.isInteger(v) || slowVariation(x + P, z) !== v || slowVariation(x, z - P) !== v) wrong++;
  }
  expect(step).toBeLessThanOrEqual(6);
  expect(low).toBeGreaterThanOrEqual(1);
  expect(high).toBeLessThanOrEqual(255);
  expect(high - low, 'it does vary').toBeGreaterThan(200);
  expect(wrong, 'not a whole number, or different one period on').toBe(0);
});

test('Review Focus 5: a one-pixel green line keeps its colour and its share at every level', () => {
  const green = [60, 140, 30];
  for (const columns of [[15], [3, 4, 9, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30]]) {
    const rgba = new Uint8Array(4096);                                   // clear black
    for (let y = 0; y < 32; y++) for (const x of columns) rgba.set([...green, 255], 4 * (32 * y + x));
    mipLevels(rgba, true).forEach((level, k) => {
      const n = level.length / 4;
      const covered = Array.from({ length: n }, (_, i) => i).filter((i) => level[4 * i + 3]! >= 128);
      expect(covered.length, `level ${k}`).toBe(Math.round(columns.length / 32 * n));
      for (const i of covered) for (let c = 0; c < 3; c++) expect(Math.abs(level[4 * i + c]! - green[c]!), `level ${k}`).toBeLessThanOrEqual(1);
    });
  }
});

/** The share of a level that is drawn: its alpha sampled bilinearly at 256 × 256 points, as the GPU does, half or more. */
const drawnShare = (level: Uint8Array): number => {
  const side = Math.sqrt(level.length / 4);
  const alpha = (x: number, y: number): number => level[4 * (side * ((y + side) % side) + (x + side) % side) + 3]!;
  let drawn = 0;
  for (let j = 0; j < 256; j++) for (let i = 0; i < 256; i++) {
    const u = (i + 0.5) / 256 * side - 0.5, v = (j + 0.5) / 256 * side - 0.5;
    const x = Math.floor(u), y = Math.floor(v), s = u - x, t = v - y;
    const upper = alpha(x, y) * (1 - s) + alpha(x + 1, y) * s;
    const lower = alpha(x, y + 1) * (1 - s) + alpha(x + 1, y + 1) * s;
    if (upper * (1 - t) + lower * t >= 127.5) drawn++; // the shader discards alpha < 0.5
  }
  return drawn / (256 * 256);
};

test('Review Focus 5: between the texels too, levels 1 to 3 draw the share of level 0', () => {
  const shapes: Record<string, (x: number, y: number) => boolean> = {
    'one-pixel line': (x) => x === 15,
    'block of a torch': (x, y) => x >= 12 && x < 20 && y >= 12,
  };
  for (const [name, covers] of Object.entries(shapes)) {
    const rgba = new Uint8Array(4096);
    for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) if (covers(x, y)) rgba.set([60, 140, 30, 255], 4 * (32 * y + x));
    const levels = mipLevels(rgba, true);
    const whole = drawnShare(levels[0]!);
    for (const k of [1, 2, 3]) expect(Math.abs(drawnShare(levels[k]!) - whole), `${name}, level ${k}`).toBeLessThanOrEqual(0.01);
  }
});

test('a framed pane keeps one whole line at each joint down to 8 × 8, and its share at 16 × 16', () => {
  paintTile('glass').forEach((rgba, v) => {
    const levels = mipLevels(rgba, true);
    for (const k of [1, 2]) {
      const side = 32 >> k;
      const drawn = (x: number, y: number): boolean => levels[k]![4 * (side * y + x) + 3]! >= 128;
      const line = Array.from({ length: side }, (_, i) => i);
      expect(line.every((i) => drawn(i, 0) && drawn(0, i)), `variant ${v}, level ${k}: top and left`).toBe(true);
    }
    // The top row and the left column are 15 of the 64 pixels, and no more is drawn: from afar the frame does not thicken.
    const covered = (k: number): number => levels[k]!.filter((a, i) => i % 4 === 3 && a >= 128).length;
    expect(covered(2), `variant ${v}, level 2`).toBeLessThanOrEqual(15);
    // The levels below keep the plain share of the tile's drawn pixels.
    for (const k of [3, 4, 5]) expect(covered(k), `variant ${v}, level ${k}`).toBe(Math.round(covered(0) / 1024 * (32 >> k) ** 2));
    expect(Math.abs(drawnShare(levels[1]!) - drawnShare(rgba)), `variant ${v}: share`).toBeLessThanOrEqual(0.01);
  });
});

test('opaque: the 1 × 1 level is the linear mean of the tile, ± 1; a mask of 128 stays 128', () => {
  const rgba = new Uint8Array(4096);
  const sum = [0, 0, 0];
  for (let i = 0; i < 1024; i++) {
    const h = cellHash(i, 0, 7);
    const colour = [h & 255, (h >>> 8) & 255, (h >>> 16) & 127];
    rgba.set([...colour, 128], 4 * i);
    colour.forEach((b, c) => { sum[c]! += LINEAR_OF_BYTE[b]!; });
  }
  const levels = mipLevels(rgba, false);
  expect(levels.map((l) => l.length)).toEqual([4096, 1024, 256, 64, 16, 4]);
  expect(levels[0]).toEqual(rgba);
  for (let c = 0; c < 3; c++) expect(Math.abs(levels[5]![c]! - byteOfLinear(sum[c]! / 1024)), `channel ${c}`).toBeLessThanOrEqual(1);
  levels.forEach((l, k) => expect(l.filter((_, i) => i % 4 === 3).every((a) => a === 128), `level ${k}`).toBe(true));
});

/** One layer of one level. */
const layerOf = (tiles: PaintedTiles, k: number, layer: number): Uint8Array => {
  const bytes = 4 * (32 >> k) * (32 >> k);
  return tiles.levels[k]!.subarray(bytes * layer, bytes * (layer + 1));
};
const lengths = (tiles: PaintedTiles): number[] => tiles.levels.map((l) => l.length);
const LENGTHS = [32, 16, 8, 4, 2, 1].map((side) => LAYER_COUNT * side * side * 4);
const same = (a: Uint8Array, b: Uint8Array): boolean => a.length === b.length && a.every((v, i) => v === b[i]);

test('buildTiles: six levels of LAYER_COUNT layers; layer first + variants × turn + variant is turnTile(variant, turn)', () => {
  const tiles = buildTiles();
  expect(LEVELS).toBe(6);
  expect(lengths(tiles)).toEqual(LENGTHS);
  for (const t of TILE_NAMES) {
    const { variants, cutout } = TILE_INFO[t];
    const painted = paintTile(t);
    expect(painted, t).toHaveLength(variants);
    expect(paintTile(t), `${t}: kept after the first call`).toBe(painted);
    for (let q = 0; q < storedTurns(t); q++) painted.forEach((rgba, v) => {
      const turned = turnTile(rgba, q);
      const layer = FIRST_LAYER[TILE_ID[t]]! + variants * q + v;
      expect(same(layerOf(tiles, 0, layer), turned), `${t} variant ${v} turn ${q}`).toBe(true);
      mipLevels(turned, cutout).forEach((level, k) =>
        expect(same(layerOf(tiles, k, layer), level), `${t} variant ${v} turn ${q} level ${k}`).toBe(true));
    });
  }
});

const TORCHES: readonly TileName[] = ['torch', 'wall_torch', 'torch_top'];

test('flatTiles: a torch\'s stand-in is a stick four pixels wide at the three places where a face cuts it, not its whole sheets', () => {
  const tiles = flatTiles();
  const stick = (k: number): boolean => k < 4 || (k >= 14 && k < 18) || k >= 28;
  for (const t of TORCHES) {
    const levels = Array.from({ length: LEVELS }, (_, k) => layerOf(tiles, k, FIRST_LAYER[TILE_ID[t]]!));
    for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
      const drawn = stick(x) && (t !== 'torch_top' || stick(y));
      expect([...levels[0]!.subarray(4 * (32 * y + x), 4 * (32 * y + x) + 4)], `${t} ${x},${y}`).toEqual([...TILE_INFO[t].target, drawn ? 255 : 0]);
    }
    mipLevels(levels[0]!, true).forEach((level, k) => expect(same(levels[k]!, level), `${t} level ${k}`).toBe(true));
  }
});

test('flatTiles: every texel of every other tile is the target at every level; alpha 255 on grass_top and cutout tiles, 128 elsewhere', () => {
  const tiles = flatTiles();
  expect(lengths(tiles)).toEqual(LENGTHS);
  const wrong = new Set<TileName>();
  for (const t of TILE_NAMES) {
    if (TORCHES.includes(t)) continue; // the test above
    const { variants, cutout, target } = TILE_INFO[t];
    const texel = [...target, cutout || t === 'grass_top' ? 255 : 128];
    for (let l = 0; l < variants * storedTurns(t); l++) for (let k = 0; k < LEVELS; k++) {
      if (!layerOf(tiles, k, FIRST_LAYER[TILE_ID[t]]! + l).every((b, i) => b === texel[i % 4])) wrong.add(t);
    }
  }
  expect([...wrong]).toEqual([]);
});

test('a fingerprint is 16 hex digits, repeats, and differs between stone and dirt', () => {
  const stone = tileFingerprint('stone');
  expect(stone).toMatch(/^[0-9a-f]{16}$/);
  expect(tileFingerprint('stone')).toBe(stone);
  expect(tileFingerprint('dirt')).not.toBe(stone);
});
