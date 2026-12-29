import { describe, expect, test } from 'vitest';
import type { FlatColor } from '../../src/textures/flatColors';
import { nearestTwo, sites, stamp, walk, type Site } from '../../src/textures/painters/core/marks';
import { stream, tileNoise, unit } from '../../src/textures/painters/core/noise';
import { byteOfLinear, CLEAR, LINEAR_OF_BYTE, settle, toneRamp, toRgba, type Ramp } from '../../src/textures/painters/core/palette';
import { edgeDistance, N, sheet, turnPoint, turnTile } from '../../src/textures/painters/core/sheet';
import { coloursOf, edgeExcess, linearMeanOf, meanOf, pixelGap } from '../harness/tileRules';

// The painters' tools (SP8a spec §2.4, §4.4) and the measures of the tile rules.

const wrapped = (d: number) => d - 32 * Math.round(d / 32);
const eachPixel = (fn: (x: number, y: number) => void) => { for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) fn(x, y); };
/** An RGBA tile from a colour (and alpha, 255 when not given) per pixel. */
function tile(colour: (x: number, y: number) => readonly number[]): Uint8Array {
  const out = new Uint8Array(4096);
  eachPixel((x, y) => { const [r, g, b, a = 255] = colour(x, y); out.set([r!, g!, b!, a], 4 * (32 * y + x)); });
  return out;
}

test('LINEAR_OF_BYTE is the sRGB curve, and byteOfLinear its inverse', () => {
  expect(LINEAR_OF_BYTE[0]).toBe(0);
  expect(LINEAR_OF_BYTE[128]).toBeCloseTo(0.2158605, 7);
  expect(LINEAR_OF_BYTE[188]).toBeCloseTo(0.5028865, 7);
  expect(LINEAR_OF_BYTE[255]).toBe(1);
  for (let b = 0; b < 256; b++) expect(byteOfLinear(LINEAR_OF_BYTE[b]!)).toBe(b);
  expect(byteOfLinear(0.5)).toBe(188);
});

test('noise repeats every 32 and stays within −1 … 1', () => {
  for (const [cx, cy] of [[5, 5], [11, 7]] as const) eachPixel((x, y) => {
    const v = tileNoise(x, y, cx, cy, 42);
    expect(tileNoise(x + 32, y, cx, cy, 42), `${x},${y}`).toBe(v);
    expect(tileNoise(x, y - 32, cx, cy, 42), `${x},${y}`).toBe(v);
    expect(Math.abs(v), `${x},${y}`).toBeLessThanOrEqual(1);
  });
});

test('four quarter turns are the identity; one takes the top row to the right column', () => {
  const t = tile((x, y) => [x, y, 7, 128 + x]);
  expect(turnTile(t, 4)).toEqual(t);
  let four = t;
  for (let q = 0; q < 4; q++) four = turnTile(four, 1);
  expect(four).toEqual(t);
  expect(turnTile(t, 2)).toEqual(turnTile(turnTile(t, 1), 1));
  expect(turnTile(t, 3)).toEqual(turnTile(turnTile(t, 2), 1));
  const one = turnTile(t, 1);
  for (let x = 0; x < 32; x++) {
    expect(turnPoint(x, 0, 1)).toEqual([31, x]);
    expect([...one.subarray(4 * (32 * x + 31), 4 * (32 * x + 31) + 4)]).toEqual([x, 0, 7, 128 + x]);
  }
  expect(turnPoint(3, 5, 4)).toEqual([3, 5]);
});

test('field: variants agree on the outer ring and differ in the middle; "turn" gives the ring the same value after a quarter turn', () => {
  const [a, b] = [sheet('t', 0), sheet('t', 1)];
  for (const mode of ['turn', 'all', 'x'] as const) {
    let apart = 0;
    eachPixel((x, y) => {
      const [u, v] = [a.field(x, y, 5, 7, 3, mode), b.field(x, y, 5, 7, 3, mode)];
      if (mode === 'x' ? x % 31 === 0 : edgeDistance(x, y) === 0) expect(u, `${mode} ${x},${y}`).toBe(v);
      if (edgeDistance(x, y) >= 9) apart += Math.abs(u - v) / (14 * 14);
    });
    expect(apart, mode).toBeGreaterThan(0.2);
  }
  // 'x' shares the left and right edges only, and 'turn' is the default.
  expect(a.field(15, 0, 5, 7, 3, 'x')).not.toBe(b.field(15, 0, 5, 7, 3, 'x'));
  expect(a.field(4, 9, 5, 7, 3)).toBe(a.field(4, 9, 5, 7, 3, 'turn'));
  for (let x = 0; x < 32; x++) for (let q = 1; q < 4; q++) {
    const [p, r] = turnPoint(x, 0, q);
    expect(a.field(p, r, 5, 7, 3), `${x} turned ${q}`).toBeCloseTo(a.field(x, 0, 5, 7, 3), 12);
  }
});

test('sites: every pair at least gap apart around the wrap; shared sites the same for all variants, in groups of four when turned', () => {
  for (const o of [{ gap: 5 }, { gap: 4.6, band: 3, salt: 2 }, { gap: 4.1, band: 1.2, turned: false, sy: 6 }, { gap: 5, turned: false, sx: 1.35 }]) {
    const { gap, band = 0.6 * gap, turned = true, sx = 1, sy = 1 } = { sx: 1, sy: 1, ...o };
    const lists = [0, 1, 2].map((v) => sites(sheet('t', v), o));
    for (const list of lists) {
      const centres = list.map((p) => turnPoint(p.x, p.y, p.q));
      centres.forEach(([x, y], i) => centres.slice(0, i).forEach(([a, b]) =>
        expect(Math.hypot(wrapped(x - a) / sx, wrapped(y - b) / sy)).toBeGreaterThanOrEqual(gap - 1e-9)));
      const depth = (p: Site) => Math.min(Math.min(p.x, 31 - p.x) / sx, Math.min(p.y, 31 - p.y) / sy);
      for (const p of list) expect(depth(p) <= band).toBe(p.shared);
      expect(list.filter((p) => !p.shared).every((p) => p.q === 0)).toBe(true);
      expect(new Set(list.map((p) => `${p.seed}/${p.q}`)).size).toBe(list.length);
    }
    const shared = lists.map((list) => list.filter((p) => p.shared));
    expect(shared[0]!.length).toBeGreaterThan(0);
    expect(shared[1]).toEqual(shared[0]);
    expect(shared[2]).toEqual(shared[0]);
    const own = lists.map((list) => list.filter((p) => !p.shared));
    expect(own[0]!.length).toBeGreaterThan(0);
    expect(own[1]).not.toEqual(own[0]);
    if (!turned) { expect(shared[0]!.every((p) => p.q === 0)).toBe(true); continue; }
    expect(shared[0]!.length % 4).toBe(0);
    shared[0]!.forEach((p, i) => expect(p).toEqual({ ...shared[0]![i - (i % 4)]!, q: i % 4 }));
  }
});

test('stamp: an own mark never touches the outer ring; a shared one wraps', () => {
  const at = (x: number, y: number, shared: boolean, q = 0): Site => ({ x, y, q, seed: 9, shared });
  const square = (_: () => number, put: (x: number, y: number, v: number) => void, p: Site) => {
    for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) put(p.x + i, p.y + j, p.shared ? 2 : 1);
  };
  const s = sheet('t', 0);
  stamp(s, [at(1.2, 1.4, false), at(30, 30, false)], square);
  eachPixel((x, y) => { if (edgeDistance(x, y) === 0) expect(s.get(x, y), `${x},${y}`).toBe(0); });
  expect([s.get(1, 1), s.get(4, 4), s.get(5, 5), s.get(27, 27), s.get(30, 30)]).toEqual([1, 1, 0, 1, 1]);
  // The shared marks lie over the own ones whatever the list's order, and wrap.
  stamp(s, [at(0, 0, true), at(4, 4, false)], square);
  expect([s.get(31, 31), s.get(29, 0), s.get(28, 0), s.get(3, 3), s.get(4, 4)]).toEqual([2, 2, 0, 2, 1]);
  // A mark is drawn before its turn: the pixel right of the place lies below it after one.
  const t = sheet('t', 0);
  stamp(t, [at(10, 0, true, 1)], (_, put, p) => { put(p.x, p.y, 1); put(p.x + 1, p.y, 2); });
  expect([t.get(31, 10), t.get(31, 11)]).toEqual([1, 2]);
  // Each mark draws from its own seed.
  let first = -1;
  stamp(t, [at(10, 10, false)], (r) => { first = r(); });
  expect(first).toBe(stream(9)());
});

test('walk: neighbouring pixels only, no doubled corner, t from 0 to 1', () => {
  for (let k = 0; k < 200; k++) {
    const pts: [number, number, number][] = [];
    walk(16, 16, k * 0.37, 2 + (k % 20), (k % 5) * 0.4, stream(k), (x, y, t) => pts.push([x, y, t]));
    const step = (i: number, j: number) => Math.max(Math.abs(pts[i]![0] - pts[j]![0]), Math.abs(pts[i]![1] - pts[j]![1]));
    expect(pts.length, `${k}`).toBeGreaterThan(1);
    expect(pts[0], `${k}`).toEqual([16, 16, 0]);
    expect(pts.at(-1)![2], `${k}`).toBe(1);
    for (let i = 0; i < pts.length; i++) {
      expect(pts[i]!.every((v, c) => c === 2 || Number.isInteger(v)), `${k}`).toBe(true);
      if (i > 0) { expect(step(i, i - 1), `${k} at ${i}`).toBe(1); expect(pts[i]![2]).toBeGreaterThan(pts[i - 1]![2]); }
      if (i > 1) expect(step(i, i - 2), `${k} at ${i}`).toBe(2);
    }
  }
  // Straight on: one pixel a unit of length.
  const row: number[] = [];
  walk(4, 7, 0, 6, 0, stream(1), (x, y) => { expect(y).toBe(7); row.push(x); });
  expect(row).toEqual([4, 5, 6, 7, 8, 9, 10]);
});

test('settle: the drawings\' common mean is the target within 1 on each channel; CLEAR pixels have no weight', () => {
  const ramp: Ramp = [[78, 53, 34], [122, 88, 58], [168, 136, 98], [250, 240, 230]];
  const drawings = [3, 4].map((seed) => Uint8Array.from({ length: 1024 }, (_, i) => Math.floor(4 * unit(i, 0, seed))));
  const holes = drawings.map((px, k) => px.map((v, i) => (i % 3 === k ? CLEAR : v)));
  for (const [set, target] of [[drawings, [122, 88, 58]], [holes, [60, 57, 61]], [drawings, [214, 180, 168]]] as [Uint8Array[], FlatColor][]) {
    const out = settle(ramp, set, target);
    expect(out).toHaveLength(ramp.length);
    expect(out.flat().every((v) => Number.isInteger(v) && v >= 0 && v <= 255)).toBe(true);
    const all = set.flatMap((px) => [...px]).filter((v) => v !== CLEAR);
    for (let c = 0; c < 3; c++) expect(Math.abs(all.reduce((t, v) => t + out[v]![c]!, 0) / all.length - target[c]!)).toBeLessThanOrEqual(1);
  }
});

test('toRgba: a CLEAR pixel has alpha 0 and the covered pixels\' mean colour; alpha is 128 when not given', () => {
  const px = new Uint8Array(1024).fill(CLEAR);
  px.fill(0, 0, 100);
  px.fill(1, 100, 400);
  const ramp: Ramp = [[10, 20, 30], [50, 100, 200]];
  const out = toRgba(px, ramp);
  expect(out).toHaveLength(4096);
  expect([...out.subarray(0, 4)]).toEqual([10, 20, 30, 128]);
  expect([...out.subarray(400, 404)]).toEqual([50, 100, 200, 128]);
  expect([...out.subarray(1600, 1604)]).toEqual([40, 80, 158, 0]); // (100 × 30 + 300 × 200) / 400 = 157.5
  const given = toRgba(px, ramp, (i) => 200 + i);
  expect([given[3], given[403], given[1603]]).toEqual([200, 201, 0]);
});

test('nearestTwo equals a brute force over the nine wrapped copies, turned sites included, with sx 1.35, sy 1 and slant −0.75', () => {
  const list = sites(sheet('t', 0), { gap: 6.4 });
  expect(list.some((p) => p.q > 0)).toBe(true);
  for (const o of [{ sx: 1.35, sy: 1, slant: -0.75 }, { sx: 1.7, slant: -0.75 }, { sy: 6 }, {}]) {
    const { sx, sy, slant } = { sx: 1, sy: 1, slant: 0, ...o };
    const [cos, sin] = [Math.cos(-slant), Math.sin(-slant)];
    eachPixel((x, y) => {
      const all = list.map((p, i) => {
        const [a, b] = turnPoint(p.x, p.y, p.q);
        let d = Infinity;
        for (const ox of [-32, 0, 32]) for (const oy of [-32, 0, 32]) {
          const [dx, dy] = [x - a + ox, y - b + oy];
          d = Math.min(d, Math.hypot((dx * cos - dy * sin) / sx, (dx * sin + dy * cos) / sy));
        }
        return [i, d] as const;
      }).sort((p, q) => p[1] - q[1]);
      const [site, near, second] = nearestTwo(list, x, y, o);
      expect(near, `${x},${y}`).toBeCloseTo(all[0]![1], 6);
      expect(second, `${x},${y}`).toBeCloseTo(all[1]![1], 6);
      if (all[1]![1] - all[0]![1] > 1e-6) expect(site, `${x},${y}`).toBe(all[0]![0]);
    });
  }
});

test('toneRamp: [0, 0] is the base within 1; tones come out in the order of their lightness; [0, −1] has less red and more blue than [0, 0]', () => {
  for (const base of [[152, 94, 67], [77, 51, 36], [36, 34, 44], [214, 180, 168]] as FlatColor[]) {
    const [same, cool, warm, ...steps] = toneRamp(base, [[0, 0], [0, -1], [0, 1], [-0.07, 0], [-0.035, 0], [-0.015, 0], [0.014, 0], [0.032, 0]]);
    for (let c = 0; c < 3; c++) expect(Math.abs(same![c]! - base[c]!), `${base}`).toBeLessThanOrEqual(1);
    expect(cool![0], `${base}`).toBeLessThan(same![0]);
    expect(cool![2], `${base}`).toBeGreaterThan(same![2]);
    expect(warm![0], `${base}`).toBeGreaterThan(same![0]);
    expect(warm![2], `${base}`).toBeLessThan(same![2]);
    const light = [...steps.slice(0, 3), same!, ...steps.slice(3)].map(([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b);
    for (let i = 1; i < light.length; i++) expect(light[i], `${base} tone ${i}`).toBeGreaterThan(light[i - 1]!);
  }
});

describe('the measures of the tile rules', () => {
  const grey = (v: number) => tile(() => [v, v, v]);

  test('edgeExcess: a flat tile has excess −0.5; two flat tiles 10 apart 9.5', () => {
    for (const axis of ['x', 'y'] as const) {
      expect(edgeExcess(grey(100), grey(100), axis)).toBe(-0.5);
      expect(edgeExcess(grey(100), grey(110), axis)).toBe(9.5);
    }
    // A ramp along x: 2 a step inside, 62 where it starts again; along y it is flat.
    const ramp = tile((x) => [2 * x, 2 * x, 2 * x]);
    expect(edgeExcess(ramp, ramp, 'x')).toBeCloseTo(62 - 2.9, 9);
    expect(edgeExcess(ramp, ramp, 'y')).toBe(-0.5);
    // Steps to or from a clear pixel do not count.
    expect(edgeExcess(tile((x) => (x < 16 ? [100, 100, 100] : [0, 0, 0, 0])), grey(200), 'x')).toBe(-0.5);
  });

  test('meanOf of a half-clear cutout tile ignores the clear half', () => {
    const half = tile((_, y) => (y < 16 ? [200, 100, 50] : [0, 0, 0, 0]));
    expect(meanOf(half, true)).toEqual([200, 100, 50]);
    expect(meanOf(half, false)).toEqual([100, 50, 25]);
    for (let c = 0; c < 3; c++) expect(linearMeanOf(half, true)[c]).toBeCloseTo(255 * LINEAR_OF_BYTE[[200, 100, 50][c]!]!, 9);
    expect([coloursOf(half, true), coloursOf(half, false)]).toEqual([1, 2]);
  });

  test('pixelGap is the mean difference where either tile is covered', () => {
    expect(pixelGap(grey(100), grey(103))).toBe(3);
    const hole = (v: number) => tile((x) => (x < 8 ? [v, v, v] : x < 16 ? [90, 90, 90] : [90, 90, 90, 0]));
    expect(pixelGap(hole(90), hole(94))).toBe(2);
    expect(pixelGap(hole(90), grey(94))).toBe(4);
  });
});

test('a sheet: coordinates wrap, `each` keeps a pixel it gives nothing, another drawing has other seeds', () => {
  const s = sheet('t', 1);
  expect([s.px.length, s.variant, N]).toEqual([1024, 1, 32]);
  s.set(-1, 32, 5);
  expect([s.px[31], s.get(31, 0), s.get(63, -32)]).toEqual([5, 5, 5]);
  s.each((x, y) => (x === 31 && y === 0 ? undefined : 3));
  expect([s.get(31, 0), s.get(30, 0)]).toEqual([5, 3]);
  expect(sheet('t', 0).shared).toBe(s.shared);
  expect(sheet('t', 0).own).not.toBe(s.own);
  expect(sheet('t', 1, 2).shared).not.toBe(s.shared);
});
