import { describe, expect, test } from 'vitest';
import { cellHash, turnsOf, variantOf } from '../../src/core/placement';
import { TILE_NAMES, type TileName } from '../../src/core/tiles';
import { CLIMATE_POINTS, tintRatio } from '../../src/textures/climateColors';
import { TILE_INFO } from '../../src/textures/layers';
import { paintTile } from '../../src/textures/paint';
import { byteOfLinear, LINEAR_OF_BYTE } from '../../src/textures/painters/core/palette';
import { turnTile } from '../../src/textures/painters/core/sheet';
import { isStandIn, PAINTERS } from '../../src/textures/painters/index';
import { coloursOf, edgeExcess, linearMeanOf, meanOf, pixelGap } from '../harness/tileRules';

// The rules every tile must meet (SP8a spec §2.4), checked on what its painter gives.

/** The largest difference between two colours' channels. */
const apart = (a: readonly number[], b: readonly number[]) => Math.max(...a.map((v, c) => Math.abs(v - b[c]!)));

/** How far apart a tile's variants' means may lie, where it is not 2 (SP8a spec §2.4 rule 3). */
const MEANS_APART: Readonly<Partial<Record<TileName, number>>> = {
  // The user chose the white seed clock of the third dandelion: its blue stands 12.98 over the second one's.
  dandelion: 13,
};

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
    // Every pixel is judged; the wrong ones of a kind make one line, with their count and the first of them.
    const wrongAlpha: string[] = [], wrongClear: string[] = [];
    for (let i = 0; i < 1024; i++) {
      const alpha = p[4 * i + 3]!;
      const right = cutout ? alpha === 0 || alpha === 255 : tint === 'none' ? alpha === 128 : alpha >= 128;
      if (!right) wrongAlpha.push(`${i % 32},${i >> 5}: ${alpha}`);
      if (cutout && alpha === 0) {
        const off = apart([...p.subarray(4 * i, 4 * i + 3)], means[v]!);
        if (!(off <= 1)) wrongClear.push(`${i % 32},${i >> 5}: ${off} > 1`);
      }
    }
    if (wrongAlpha.length > 0) failures.push(`${t} variant ${v}, alpha: ${wrongAlpha.length} wrong pixels, the first at ${wrongAlpha[0]}`);
    if (wrongClear.length > 0) failures.push(`${t} variant ${v}, clear pixels against the mean: ${wrongClear.length} wrong, the first at ${wrongClear[0]}`);
    for (let w = 0; w < v; w++) {
      atMost(`variants ${w} and ${v}, means`, apart(means[w]!, means[v]!), MEANS_APART[t] ?? 2);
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
  test('deepslate: no warm chip stands at the same place in every variant (SP8b1, R48)', () => {
    // As painted, the ramp's three warm tones are 9 to 17 redder than they are blue; no tone of the slate itself is redder than blue.
    const warm = (p: Uint8Array, i: number) => p[4 * i]! - p[4 * i + 2]! >= 6;
    const tiles = paintTile('deepslate'), texels = Array.from({ length: 1024 }, (_, i) => i);
    for (const [v, p] of tiles.entries()) expect(texels.filter((i) => warm(p, i)).length, `variant ${v}: its own chips`).toBeGreaterThan(0);
    expect(texels.filter((i) => tiles.every((p) => warm(p, i))).map((i) => `${i % 32},${i >> 5}`)).toEqual([]);
    // Any two share some by chance: 96 before R48, 49 at the most now.
    const shared = tiles.flatMap((p, v) => tiles.slice(v + 1).map((q) => texels.filter((i) => warm(p, i) && warm(q, i)).length));
    expect(Math.max(...shared), `shared by two variants: ${shared.join(', ')}`).toBeLessThanOrEqual(49);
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

describe('the hill: earth and grass (SP8a task 9a)', () => {
  const alphas = (t: TileName) => paintTile(t).map((p) => p.filter((_, i) => i % 4 === 3));
  test('every tile is painted', () =>
    expect((['dirt', 'stone', 'grass_top', 'grass_side'] as const).filter(isStandIn)).toEqual([]));
  test('the whole grass top takes the tint', () => {
    for (const [v, a] of alphas('grass_top').entries()) expect(a.filter((x) => x !== 255).length, `variant ${v}`).toBe(0);
  });
  test('no colour of the grass top turns orange in the savanna', () => {
    const { t, h } = CLIMATE_POINTS.find((p) => p.name === 'Savanna')!;
    const ratio = tintRatio('grass', t, h);
    const byte = (p: Uint8Array, i: number, c: number) => byteOfLinear(LINEAR_OF_BYTE[p[4 * i + c]!]! * ratio[c]!);
    for (const [v, p] of paintTile('grass_top').entries()) {
      const redOverGreen = Array.from({ length: 1024 }, (_, i) => byte(p, i, 0) / byte(p, i, 1));
      // 1.3 is this test's own bound, not the design's.
      expect(Math.max(...redOverGreen), `variant ${v}`).toBeLessThan(1.3);
    }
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

describe('stone and packed ice are smooth (SP8a spec §15.2, the user on 2026-12-30)', () => {
  // Steps and distances are in levels of 255, over the mean of the three channels. Before, the largest step was 37 to 52
  // in the stone and 80 in the ice, the mean step 1.8 to 2.0 and 8.9 to 10.1, and 10 to 24 and 148 to 171 pixels lay far.
  // The stone the user chose, two greys without grain, has a mean step of 0.34 to 0.40.
  test.each([['stone', 10, 1.2, 0.3, 0], ['packed_ice', 40, 3, 1.5, 24]] as const)(
    '%s: no step over %d between neighbours, a mean step of at most %d but at least %d, at most %d pixels over 16 from the mean',
    (t, largest, most, least, far) => {
      for (const [v, p] of paintTile(t).entries()) {
        const tone = Array.from({ length: 1024 }, (_, i) => (p[4 * i]! + p[4 * i + 1]! + p[4 * i + 2]!) / 3);
        const mean = tone.reduce((a, b) => a + b, 0) / 1024;
        const steps = tone.flatMap((a, i) => [...(i % 32 < 31 ? [Math.abs(a - tone[i + 1]!)] : []), ...(i < 992 ? [Math.abs(a - tone[i + 32]!)] : [])]);
        const meanStep = steps.reduce((a, b) => a + b, 0) / steps.length;
        expect.soft(Math.max(...steps), `variant ${v}: the largest step`).toBeLessThanOrEqual(largest);
        expect.soft(meanStep, `variant ${v}: the mean step`).toBeLessThanOrEqual(most);
        expect.soft(meanStep, `variant ${v}: not a flat colour`).toBeGreaterThanOrEqual(least);
        expect.soft(tone.filter((a) => Math.abs(a - mean) > 16).length, `variant ${v}: pixels far from the mean`).toBeLessThanOrEqual(far);
      }
    });

  test('what the stone repeats in every block stays under 1.3 levels, so a far wall shows no grid', () => {
    // The mean of all variants and turns. It was 1.68 in the stone with dots, 2.25 with its greys 7 apart, and the chosen stone gives 1.16.
    const all = paintTile('stone').flatMap((p) => [0, 1, 2, 3].map((q) => turnTile(p, q)));
    const common = Array.from({ length: 1024 }, (_, i) => all.reduce((sum, p) => sum + p[4 * i + 1]!, 0) / all.length);
    const mean = common.reduce((a, b) => a + b, 0) / 1024;
    expect(Math.sqrt(common.reduce((sum, a) => sum + (a - mean) ** 2, 0) / 1024)).toBeLessThan(1.3);
  });

  test('no spot where four blocks of stone meet: round the corner, what all blocks share spans under 2.2 levels', () => {
    // The mean of all variants and turns, over 3 × 3 pixels, up to 7 px from the corner. It spanned 3.2 with a spot there.
    const all = paintTile('stone').flatMap((p) => [0, 1, 2, 3].map((q) => turnTile(p, q)));
    const common = (x: number, y: number) => all.reduce((sum, p) => sum + p[4 * ((y & 31) * 32 + (x & 31)) + 1]!, 0) / all.length;
    const near: number[] = [];
    for (let y = -8; y < 8; y++) for (let x = -8; x < 8; x++) {
      if (Math.hypot(x + 0.5, y + 0.5) >= 7.5) continue;
      let sum = 0;
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) sum += common(x + i, y + j);
      near.push(sum / 9);
    }
    expect(Math.max(...near) - Math.min(...near)).toBeLessThan(2.2);
  });

  test('no dark dot on a wall of stone: none stands more than 3 levels under all that lies two pixels round it', () => {
    // A wall of 12 × 8 blocks by the game's own variants and turns; the ring of 5 × 5 pixels holds a dot of up to 3 × 3.
    // The user saw the grid in the dashes of two pixels, 14 levels dark, that lay in the same places of every block.
    const tiles = paintTile('stone').map((p) => [0, 1, 2, 3].map((q) => turnTile(p, q)));
    const [wide, high] = [12 * 32, 8 * 32];
    const wall = Array.from({ length: wide * high }, (_, i) => {
      const x = i % wide, y = Math.floor(i / wide), h = cellHash(x >> 5, 7 - (y >> 5), 0);
      return tiles[variantOf(h, tiles.length)]![turnsOf(h)]![4 * ((y & 31) * 32 + (x & 31)) + 1]!;
    });
    let deepest = -Infinity, dots = 0;
    for (let y = 2; y < high - 2; y++) for (let x = 2; x < wide - 2; x++) {
      let ring = Infinity;
      for (let k = -2; k <= 2; k++) for (const [i, j] of [[k, -2], [k, 2], [-2, k], [2, k]] as const) ring = Math.min(ring, wall[(y + j) * wide + x + i]!);
      const under = ring - wall[y * wide + x]!;
      deepest = Math.max(deepest, under);
      if (under > 3) dots++;
    }
    expect({ dots, deepest: Math.max(3, deepest) }).toEqual({ dots: 0, deepest: 3 });
  });

  test('no pixel of the packed ice glints in two variants, and one variant has no glint, so the glints draw no rows', () => {
    const glints = paintTile('packed_ice').map((p) => Array.from({ length: 1024 }, (_, i) => i).filter((i) => p[4 * i]! > 125));
    expect(glints.map((g) => g.length > 0)).toEqual([false, true, true]);
    expect(glints[1]!.filter((i) => glints[2]!.includes(i))).toEqual([]);
  });
});

test('no mark of the ice stands more than 12 levels from its sheet, so a frozen sea shows no rows of them (SP8b1 §4.4)', () => {
  // Levels of 255, over the mean of the three channels. The white crack, glints and bubbles stood 21 over the mean, and the
  // bubbles' shade 21 under it: at 24 m they drew the blocks in straight rows and columns.
  for (const [v, p] of paintTile('ice').entries()) {
    const tone = Array.from({ length: 1024 }, (_, i) => (p[4 * i]! + p[4 * i + 1]! + p[4 * i + 2]!) / 3);
    const mean = tone.reduce((a, b) => a + b, 0) / 1024;
    const most = Math.max(...tone.map((a) => Math.abs(a - mean)));
    expect.soft(most, `variant ${v}`).toBeLessThanOrEqual(12);
    expect.soft(most, `variant ${v}: the marks are still there`).toBeGreaterThan(8);
  }
});

describe('gravel blends in a little better (SP8a spec §15.2, the user on 2026-12-30)', () => {
  // Levels of 255. Tone is the mean of the three channels, warmth is red less blue.
  const spread = (a: readonly number[]) => { const m = a.reduce((x, y) => x + y, 0) / a.length; return Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / a.length); };
  const tones = (p: Uint8Array) => Array.from({ length: 1024 }, (_, i) => (p[4 * i]! + p[4 * i + 1]! + p[4 * i + 2]!) / 3);
  const warmth = (p: Uint8Array) => Array.from({ length: 1024 }, (_, i) => p[4 * i]! - p[4 * i + 2]!);

  test('its pebbles are close in colour and its gaps and lips soft, but they are still pebbles', () => {
    // Before, the tones spread by 19.5 to 20.8 and the warmth by 17.0 to 17.9. The stone's tones spread by about 2.
    for (const [v, p] of paintTile('gravel').entries()) {
      expect.soft(spread(tones(p)), `variant ${v}: tones`).toBeLessThan(15);
      expect.soft(spread(tones(p)), `variant ${v}: still pebbles`).toBeGreaterThan(9);
      expect.soft(spread(warmth(p)), `variant ${v}: warmth`).toBeLessThan(10);
    }
  });

  test('what it repeats in every block is fainter, so a wall shows less of the grid', () => {
    // The mean of all variants and turns. Before, it spread by 12.4 in tone and 10.1 in warmth.
    const all = paintTile('gravel').flatMap((p) => [0, 1, 2, 3].map((q) => turnTile(p, q)));
    const common = (of: (p: Uint8Array) => number[]) => { const each = all.map(of); return Array.from({ length: 1024 }, (_, i) => each.reduce((sum, a) => sum + a[i]!, 0) / each.length); };
    expect.soft(spread(common(tones)), 'tone').toBeLessThan(9);
    expect.soft(spread(common(warmth)), 'warmth').toBeLessThan(5);
  });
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
  test('the podzol\'s side meets the next block alike in every variant', () => {
    const joint = (p: Uint8Array) => [31, 0].map((x) => Array.from({ length: 32 }, (_, y) => p.subarray(4 * (32 * y + x), 4 * (32 * y + x) + 3).join()));
    const [first, ...others] = paintTile('podzol_side').map(joint);
    others.forEach((o, k) => expect(o, `variant ${k + 1}`).toEqual(first));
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

describe('the built blocks: wood and stone (SP8a task 11a)', () => {
  test('every tile is painted', () =>
    expect((['oak_planks', 'oak_log', 'oak_log_turned', 'oak_log_end', 'cobblestone', 'bricks'] as const).filter(isStandIn)).toEqual([]));
  test('the lying bark is the bark, turned', () =>
    expect(paintTile('oak_log_turned')).toEqual(paintTile('oak_log').map((p) => turnTile(p, 1))));
});

describe('cobblestone is pieces of the stone (SP8a spec §15.2, the user on 2026-12-30)', () => {
  const pixels = (t: TileName) => paintTile(t).map((p) => Array.from({ length: 1024 }, (_, i) => [...p.subarray(4 * i, 4 * i + 3)]));
  const mean = (a: readonly number[]) => a.reduce((x, y) => x + y, 0) / a.length;
  const stone = pixels('stone').flat();
  const channel = (c: number) => mean(stone.map((p) => p[c]!));
  // In levels of 255. Before, the ochre stones stood 30 off the stone's tint and the joints 10.
  test('every colour has the stone\'s tint, and the lighter half of it the stone\'s light', () => {
    const [r, g, b] = [channel(0), channel(1), channel(2)];
    for (const [v, p] of pixels('cobblestone').entries()) {
      const off = p.map((q) => Math.max(Math.abs(q[0]! - q[1]! - (r - g)), Math.abs(q[2]! - q[1]! - (b - g))));
      expect.soft(Math.max(...off), `variant ${v}: the furthest from the stone's tint`).toBeLessThanOrEqual(3);
      const lighter = p.map(mean).sort((a, c) => c - a).slice(0, 512);
      expect.soft(Math.abs(mean(lighter) - mean([r, g, b])), `variant ${v}: the lighter half against the stone`).toBeLessThanOrEqual(8);
    }
  });
  test('it stays rough: its tones spread by at least 18 levels round their mean', () => {
    for (const [v, p] of pixels('cobblestone').entries()) {
      const tone = p.map(mean), m = mean(tone);
      expect(Math.sqrt(mean(tone.map((a) => (a - m) ** 2))), `variant ${v}`).toBeGreaterThanOrEqual(18);
    }
  });
});

describe('the built blocks: glass, ladder, torches (SP8a task 11b)', () => {
  const solid = (t: TileName, v = 0) => (x: number, y: number) => paintTile(t)[v]![4 * (32 * y + x) + 3] === 255;
  const all = (fn: (x: number, y: number) => void) => { for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) fn(x, y); };
  test('every tile is painted', () =>
    expect(TILE_NAMES.filter((t) => TILE_INFO[t].family === 'built' && isStandIn(t))).toEqual([]));
  /** The torch of the approved sketch (ruling R22), a letter a colour, from column 13 and row 11 on. */
  const DRAWN = [
    '..r...', '..or..', '.ryo..', '.oyor.', 'royyo.', 'oywyor', 'oywwyo', 'rywwyr', 'ggyygo',
    'ccgckk', 'kcckkk', 'ccckck',
    '.eabd.', '.eaab.', '.eabd.', '.eabb.', '.aabd.', '.eabd.', '.eaab.', '.eabd.', '.aabd.',
  ];
  /** Where a column or a row lies in the torch, 0 … 5, at its three places on a tile; 6 and more is beside it. */
  const place = (k: number) => (k + 1) % 14;
  const colourAt = (t: TileName) => { const p = paintTile(t)[0]!; return (x: number, y: number) => p.subarray(4 * (32 * y + x), 4 * (32 * y + x) + 3).join(); };
  const count = (s: (x: number, y: number) => boolean) => { let n = 0; all((x, y) => { if (s(x, y)) n++; }); return n; };
  test('the torch is the sketch\'s drawing, a colour a letter, and nothing else', () => {
    const [s, colour] = [solid('torch'), colourAt('torch')];
    const byLetter = new Map<string, Set<string>>();
    all((x, y) => {
      const letter = DRAWN[y - 11]?.[x - 13] ?? '.';
      expect(s(x, y), `${x},${y}`).toBe(letter !== '.');
      if (letter !== '.') byLetter.set(letter, (byLetter.get(letter) ?? new Set()).add(colour(x, y)));
    });
    expect(count(s)).toBe(93);
    for (const [letter, seen] of byLetter) expect(seen.size, letter).toBe(1);
    expect(new Set([...byLetter.values()].flatMap((seen) => [...seen])).size).toBe(byLetter.size);
  });
  test('the wall torch is the same torch three times, 8 rows higher, the outer two cut by the wall', () => {
    const [torch, wall] = [solid('torch'), solid('wall_torch')];
    const [a, b] = [colourAt('torch'), colourAt('wall_torch')];
    const alpha = paintTile('wall_torch')[0]!;
    all((x, y) => {
      const u = 13 + place(x);
      const covered = place(x) < 6 && y < 24 && torch(u, y + 8);
      expect(wall(x, y), `${x},${y}`).toBe(covered);
      if (covered) expect(b(x, y), `${x},${y}`).toBe(a(u, y + 8));
      else expect(alpha[4 * (32 * y + x) + 3], `${x},${y}`).toBe(0);
    });
    expect(count(wall)).toBe(264);
  });
  test('the torch from above: a dark ring of rag round the bright heart, at the same places', () => {
    const [s, p] = [solid('torch_top'), paintTile('torch_top')[0]!];
    all((x, y) => {
      const [i, j] = [place(x), place(y)];
      expect(s(x, y), `${x},${y}`).toBe(i < 6 && j < 6);
      if (i >= 6 || j >= 6) return;
      const red = p[4 * (32 * y + x)]!;
      if (i === 0 || i === 5 || j === 0 || j === 5) expect(red, `${x},${y}`).toBeLessThanOrEqual(140);
      else expect(red, `${x},${y}`).toBeGreaterThanOrEqual(244);
    });
    expect(count(s)).toBe(256);
  });
  test('the ladder: two unbroken rails where the sketch has them, nothing at the sides', () => {
    const s = solid('ladder');
    for (let y = 0; y < 32; y++) {
      for (const x of [5, 6, 7, 8, 23, 24, 25, 26]) expect(s(x, y), `${x},${y}`).toBe(true);
      for (const x of [0, 1, 2, 3, 28, 29, 30, 31]) expect(s(x, y), `${x},${y}`).toBe(false);
    }
    expect([s(16, 7), s(4, 11), s(27, 11)]).toEqual([false, true, true]);
  });
  test('glass: a closed frame one pixel wide, lit above and on the left, dark below and on the right, at least 80 % clear', () => {
    const tiles = paintTile('glass');
    const at = (v: number, x: number, y: number) => [...tiles[v]!.subarray(4 * (32 * y + x), 4 * (32 * y + x) + 4)];
    const touches = ['1,1', '2,1', '1,2', '30,30', '29,30', '30,29'];
    for (let v = 0; v < tiles.length; v++) {
      const s = solid('glass', v);
      let clear = 0;
      const second: string[] = [];
      const [lit, dark] = [new Set<string>(), new Set<string>()];
      all((x, y) => {
        if (!s(x, y)) clear++;
        const deep = Math.min(x, y, 31 - x, 31 - y);
        if (deep === 0) {
          expect(s(x, y), `variant ${v}: the frame at ${x},${y}`).toBe(true);
          // Any variant meets any other: a side's pixels are the same in all of them.
          expect(at(v, x, y), `variant ${v}: the frame at ${x},${y}`).toEqual(at(0, x, y));
        }
        if (deep === 1 && s(x, y)) second.push(`${x},${y}`);
      });
      for (let k = 1; k < 31; k++) {
        for (const c of [at(v, k, 0), at(v, 0, k)]) lit.add(c.join());
        for (const c of [at(v, k, 31), at(v, 31, k)]) dark.add(c.join());
      }
      expect(second.filter((p) => !touches.includes(p)), `variant ${v}: the second ring`).toEqual([]);
      expect([lit.size, dark.size], `variant ${v}: one tone a side`).toEqual([1, 1]);
      const [l, d] = [at(v, 1, 0), at(v, 1, 31)];
      for (let c = 0; c < 3; c++) expect(l[c]! - d[c]!, `variant ${v}: light against dark, channel ${c}`).toBeGreaterThan(24);
      expect(clear / 1024, `variant ${v}`).toBeGreaterThanOrEqual(0.8);
    }
  });
});

describe('leaves (SP8a task 19)', () => {
  const leaves = paintTile('oak_leaves');
  test('the tile is painted', () => expect(isStandIn('oak_leaves')).toBe(false));
  test('leaves cover 80 to 92 of 100 pixels, in 8 to 12 colours', () => {
    for (const [v, p] of leaves.entries()) {
      const share = p.filter((a, i) => i % 4 === 3 && a === 255).length / 1024;
      expect(share, `variant ${v}`).toBeGreaterThanOrEqual(0.8);
      expect(share, `variant ${v}`).toBeLessThanOrEqual(0.92);
      expect(coloursOf(p, true), `variant ${v}`).toBeGreaterThanOrEqual(8);
      expect(coloursOf(p, true), `variant ${v}`).toBeLessThanOrEqual(12);
    }
  });
  test('what touches the edge is the same in every variant, the gaps further in are not', () => {
    // A clear pixel holds its own variant's mean colour, so only its hole is compared.
    const at = (p: Uint8Array, i: number) => (p[4 * i + 3] === 0 ? 'clear' : p.subarray(4 * i, 4 * i + 3).join());
    const ring = Array.from({ length: 1024 }, (_, i) => i).filter((i) => i < 32 || i >= 992 || i % 32 === 0 || i % 32 === 31);
    const holes = leaves.map((p) => Array.from({ length: 1024 }, (_, i) => p[4 * i + 3] === 0));
    for (const v of [1, 2]) {
      expect(ring.map((i) => at(leaves[v]!, i)), `variant ${v}`).toEqual(ring.map((i) => at(leaves[0]!, i)));
      expect(holes[v]!.filter((h, i) => h !== holes[0]![i]).length, `variant ${v}`).toBeGreaterThan(100);
    }
  });
});

describe('the crossed plants (SP8a task 20)', () => {
  /** The least and the most of the sheet that a plant covers, and its clear rows at the top. */
  const PLANTS = [['short_grass', 0.25, 0.45, 4], ['fern', 0.25, 0.45, 4], ['dandelion', 0.2, 0.4, 0], ['poppy', 0.2, 0.4, 0]] as const;
  const drawn = (p: Uint8Array, x: number, y: number) => p[4 * (32 * y + x) + 3] === 255;
  const across = Array.from({ length: 32 }, (_, x) => x);
  test('every tile is painted', () => expect(PLANTS.map(([t]) => t).filter(isStandIn)).toEqual([]));
  test.each(PLANTS)('%s covers its share, keeps its top rows clear and stands on the ground', (t, least, most, rows) => {
    for (const [v, p] of paintTile(t).entries()) {
      const share = p.filter((a, i) => i % 4 === 3 && a === 255).length / 1024;
      expect(share, `variant ${v}`).toBeGreaterThanOrEqual(least);
      expect(share, `variant ${v}`).toBeLessThanOrEqual(most);
      for (let y = 0; y < rows; y++) expect(across.some((x) => drawn(p, x, y)), `variant ${v}, row ${y}`).toBe(false);
      expect(across.some((x) => drawn(p, x, 31)), `variant ${v}, the ground`).toBe(true);
    }
  });
  test('the third dandelion has a white seed clock, the other two have none', () => {
    const white = paintTile('dandelion').map((p) =>
      Array.from({ length: 1024 }, (_, i) => p.subarray(4 * i, 4 * i + 4)).filter(([r, g, b, a]) => a === 255 && Math.min(r!, g!, b!) >= 230).length);
    expect(white.slice(0, 2)).toEqual([0, 0]);
    expect(white[2]).toBeGreaterThanOrEqual(12);
  });
  test('no plant is cut off at the sheet\'s sides: their columns are clear', () => {
    for (const [t] of PLANTS) for (const [v, p] of paintTile(t).entries()) {
      expect(across.filter((y) => drawn(p, 0, y) || drawn(p, 31, y)), `${t} variant ${v}`).toEqual([]);
    }
  });
});

const ORES = ['coal', 'iron', 'copper', 'gold', 'lapis', 'diamond', 'ruby'] as const;
const same = (p: Uint8Array, q: Uint8Array, i: number) => [0, 1, 2, 3].every((c) => p[4 * i + c] === q[4 * i + c]);
const all = Array.from({ length: 1024 }, (_, i) => i);
const ring = all.filter((i) => i % 32 === 0 || i % 32 === 31 || i < 32 || i >= 992);
describe.each([['stone', ''], ['deepslate', 'deepslate_']] as const)('the ores in %s (SP8b1 §4.3)', (host, prefix) => {
  test.each(ORES)('%s: painted; the outer ring is the rock\'s own; 15 to 36 % of the tile is not', (ore) => {
    const t = `${prefix}${ore}_ore` as TileName, rock = paintTile(host);
    expect(isStandIn(t)).toBe(false);
    paintTile(t).forEach((p, v) => {
      const r = rock[v % rock.length]!;
      expect(ring.filter((i) => !same(p, r, i)), `variant ${v}`).toEqual([]);
      const marked = all.filter((i) => !same(p, r, i)).length / 1024;
      expect(marked, `variant ${v}`).toBeGreaterThan(0.15);
      expect(marked, `variant ${v}`).toBeLessThan(0.36);
    });
  });
});
test('every ore is painted', () => expect(TILE_NAMES.filter((t) => TILE_INFO[t].family === 'ore' && isStandIn(t))).toEqual([]));
