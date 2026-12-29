/** The painters of the hill: grass, earth, stone, sand and snow (SP8a spec §2.4, §4.4). */
import { detCos, detSin } from '../../core/detMath';
import type { TileName } from '../../core/tiles';
import { TILE_INFO } from '../layers';
import { sites, stamp, walk } from './core/marks';
import { stream, tileNoise, unit } from './core/noise';
import { settle, toRgba, type Ramp } from './core/palette';
import { edgeDistance, N, sheet, turnPoint, type Sheet } from './core/sheet';
import type { Painter } from './core/standIn';

const COS = detCos;
const SIN = detSin;
const INFO = TILE_INFO;
const SITES = sites;
const STAMP = stamp;
const WALK = walk;
const STREAM = stream;
const NOISE = tileNoise;
const UNIT = unit;
const SETTLE = settle;
const RGBA = toRgba;
const EDGE = edgeDistance;
const SHEET = sheet;
const TURN = turnPoint;
const SIDE = N;

const TAU = 6.283185307179586;

/**
 * Which drawing of each tile is used. The marks at the edges are the same in every block, so in many drawings they show
 * as a grid on a wall; these were picked by eye among the evenest.
 */
const DRAWING: Partial<Record<TileName, number>> = {
  grass_top: 202, dirt: 158, stone: 167, gravel: 6519, snow_block: 681, sand: 35, sandstone: 888, sandstone_top: 810,
  grass_side: 392,
  coarse_dirt: 1402, podzol_top: 463, mud: 216, clay: 1555,
  podzol_side: 606, red_sand: 874, red_sandstone: 1236, red_sandstone_top: 1935,
  calcite: 1029, bedrock: 920, packed_ice: 9233, ice: 717, lava: 2962,
  terracotta: 1082, white_terracotta: 539, orange_terracotta: 1213, yellow_terracotta: 1464, brown_terracotta: 60,
  red_terracotta: 1446, light_gray_terracotta: 471,
};

/** Every variant of the tile, drawn on its own sheet. */
export function drawAll(tile: TileName, draw: (s: Sheet) => void): readonly Uint8Array[] {
  return Array.from({ length: INFO[tile].variants }, (_, v) => {
    const s = SHEET(tile, v, DRAWING[tile]);
    draw(s);
    return s.px;
  });
}

/** The painter of a tile of one material: its ramp settled on the tile's target. */
export function settled(ramp: Ramp, draw: (s: Sheet) => void, alpha?: (i: number) => number): Painter {
  return (tile) => {
    const drawings = drawAll(tile, draw);
    const colours = SETTLE(ramp, drawings, INFO[tile].target);
    return drawings.map((px) => RGBA(px, colours, alpha));
  };
}

/** Sets a pixel of an own mark, which stays 3 px inside the tile. */
function inside(s: Sheet, x: number, y: number, v: number): void {
  if (EDGE(x, y) >= 3) s.set(x, y, v);
}

/** The four neighbours, clockwise from the right. */
const AROUND = [[1, 0], [0, 1], [-1, 0], [0, -1]] as const;

// Greens from the shade up, then the dry straw, close to the green: a yellower one turns orange in the savanna.
const GRASS: Ramp = [[72, 124, 46], [82, 140, 50], [95, 159, 53], [106, 172, 58], [122, 188, 66], [126, 176, 64]];

/** Grass from above: tufts of blades that open round their root, with shade between them, over an even sward. */
function grassTop(s: Sheet): void {
  s.each((x, y) => (s.field(x, y, 6, 6, 1) > -0.1 ? 3 : 2));
  STAMP(s, SITES(s, { gap: 6.6, band: 3.8 }), (r, put, at) => {
    const x = Math.round(at.x), y = Math.round(at.y);
    const lean = r() * TAU, open = 3.6 + 1.6 * r(), blades = r() < 0.5 ? 5 : 6;
    const small = r() < 0.45, reach = (small ? 2.4 : 3.8) + 1.6 * r();
    // The shade fills the fan the blades open, and is deepest round the root.
    const lx = COS(lean), ly = SIN(lean), fan = COS(open / 2), depth = small ? 3 : 9;
    for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) {
      const d = i * i + j * j;
      if (d < depth && i * lx + j * ly >= fan * Math.sqrt(d)) put(x + i, y + j, d <= (small ? 0 : 1) ? 0 : 1);
    }
    for (let b = 0; b < blades; b++) {
      WALK(x, y, lean + (b / (blades - 1) - 0.5) * open, reach + 1.6 * r(), 0.4, r, (px, py, t) => {
        if (t > 0) put(px, py, t < 0.2 ? 1 : t < 0.45 ? 3 : 4);
      });
    }
  });
  const r = STREAM(s.own + 5);
  if (s.variant === 1) {
    // One clover: three round leaves of 2 × 2 px on a dark heart, in a faint shade: a strong one stood out on the wall.
    const x = 14, y = 19;
    const leaves = [[0, -3], [-2, 0], [2, 0]] as const;
    for (const [i, j] of leaves) for (let b = -1; b <= 2; b++) for (let a = -1; a <= 2; a++) {
      if ((a === -1 || a === 2) !== (b === -1 || b === 2)) s.set(x + i + a, y + j + b, 2);
    }
    for (const [i, j] of leaves) for (let k = 0; k < 4; k++) s.set(x + i + (k & 1), y + j + (k >> 1), 4);
    for (const [i, j] of [[0, -1], [1, -1], [0, 0], [1, 0]] as const) s.set(x + i, y + j, 1);
  } else {
    WALK(9 + 12 * r(), 9 + 12 * r(), s.variant === 0 ? 0.9 : 2.5, 4, 0.4, r, (x, y) => inside(s, x, y, 5));
  }
}

// Earth from the pits up, then two greys of small stones and the rootlet.
const DIRT: Ramp = [
  [78, 53, 34], [96, 67, 43], [111, 79, 51], [122, 88, 58], [133, 98, 66], [146, 110, 76],
  [120, 103, 85], [139, 121, 100], [156, 123, 86],
];

/**
 * Earth: soft crumbs of a few sizes, a small stone or two, a rootlet. The eye catches the stones and the rootlet first, so
 * no variant has both, one has neither, and their tones stay near the earth's: in every block they drew rows on a wall.
 */
export function dirtGround(s: Sheet): void {
  s.each((x, y) => {
    const v = s.field(x, y, 5, 5, 1) + 0.8 * s.field(x, y, 11, 11, 2);
    return v < -0.45 ? 2 : v < 0.5 ? 3 : 4;
  });
  // The shared marks are the fainter ones: they stand at every joint, and strong they would draw a grid.
  STAMP(s, SITES(s, { gap: 4.6, band: 3 }), (r, put, at) => {
    const x = Math.round(at.x), y = Math.round(at.y);
    const kind = r(), lit = Math.floor(4 * r());
    if (kind < 0.13 && at.shared) return;
    if (kind < 0.13 && s.variant === 0) {
      // A small stone in its own shade, pale on its lit flank.
      const w = r() < 0.5 ? 2 : 3;
      for (let j = -1; j <= 2; j++) for (let i = -1; i <= w; i++) {
        const outX = i < 0 || i === w, outY = j < 0 || j === 2;
        if (outX && outY) continue;
        const [lx, ly] = AROUND[lit]!;
        const pale = lx === 0 ? (ly < 0 ? j === 0 : j === 1) : lx < 0 ? i === 0 : i === w - 1;
        put(x + i, y + j, outX || outY ? 1 : pale ? 7 : 6);
      }
    } else if (kind < 0.6) {
      // A crumb: it grows from its middle, light, with a broken dark foot on the side away from the light.
      const crumb: [number, number][] = [[x, y]];
      const has = (a: number, b: number): boolean => crumb.some(([c, d]) => c === a && d === b);
      const size = 3 + Math.floor(4 * r());
      for (let tries = 0; crumb.length < size && tries < 24; tries++) {
        const [a, b] = crumb[Math.floor(crumb.length * r())]!, [i, j] = AROUND[Math.floor(4 * r())]!;
        if (Math.abs(a + i - x) <= 1 && Math.abs(b + j - y) <= 1 && !has(a + i, b + j)) crumb.push([a + i, b + j]);
      }
      for (const [a, b] of crumb) for (const side of [lit + 2, lit + 3]) {
        const [i, j] = AROUND[side & 3]!;
        if (!has(a + i, b + j)) put(a + i, b + j, r() < 0.7 || at.shared ? 2 : 1);
      }
      for (const [a, b] of crumb) put(a, b, r() < 0.3 ? 5 : 4);
    } else if (kind < 0.85) {
      // A pit.
      put(x, y, at.shared ? 1 : 0);
      for (const side of [lit, lit + 1]) if (r() < 0.6) put(x + AROUND[side & 3]![0], y + AROUND[side & 3]![1], at.shared ? 2 : 1);
    }
  });
  if (s.variant !== 1) return;
  const r = STREAM(s.own + 7);
  WALK(9 + 13 * r(), 17 + 4 * r(), 1.4 + 0.8 * r(), 6.5, 0.7, r, (x, y) => inside(s, x, y, 8));
}

/** The dirt block's own drawing of a variant, for the tiles that show its earth. */
export function dirtSheet(variant: number): Sheet {
  const s = SHEET('dirt', variant, DRAWING.dirt);
  dirtGround(s);
  return s;
}

/** Dirt's ramp, settled on the dirt block's colour. */
export function dirtRamp(): Ramp {
  return SETTLE(DIRT, drawAll('dirt', dirtGround), INFO.dirt.target);
}

const STONE: Ramp = [[88, 86, 82], [106, 104, 100], [117, 115, 110], [125, 123, 118], [133, 131, 125], [142, 139, 132], [158, 153, 142]];

/** Bare rock: broad mineral patches of nearly the same grey, a few grains, and a short crack, a pale thread or a pit. */
function stone(s: Sheet): void {
  s.each((x, y) => {
    const v = s.field(x, y, 4, 4, 1) + 0.55 * s.field(x, y, 9, 9, 2);
    return v < -0.5 ? 2 : v < 0.3 ? 3 : 4;
  });
  STAMP(s, SITES(s, { gap: 5.2, band: 3.5 }), (r, put, at) => {
    const kind = r(), beside = r();
    // The shared grains are the faintest: they stand at every joint.
    const v = at.shared ? (kind < 0.25 ? 2 : -1) : kind < 0.3 ? 1 : kind < 0.62 ? 5 : kind < 0.75 ? 6 : -1;
    if (v < 0) return;
    put(at.x, at.y, v);
    if (beside < 0.3) put(at.x + 1, at.y, v);
    else if (beside < 0.6) put(at.x, at.y + 1, v);
  });
  // One thing happens in each variant, and only one of them is a crack: on every block it would draw a grid.
  const r = STREAM(s.own + 3);
  if (s.variant === 0) crack(s, r);
  else if (s.variant === 1) {
    WALK(23, 7, 2.2, 12, 0.5, r, (x, y, t) => { if (t < 0.42 || t > 0.6) inside(s, x, y, 5); });
  } else {
    // A pit, with a chip or two beside it.
    for (const [x, y] of [[9, 21], [10, 21], [9, 22]] as const) s.set(x, y, 0);
    for (const [x, y] of [[10, 22], [11, 21], [9, 20], [7, 24], [13, 19]] as const) s.set(x, y, 1);
    for (const [x, y] of [[10, 23], [11, 22]] as const) s.set(x, y, 5);
  }
}

/** A crack of 15 px in four runs with a kink between them, dark in the middle and thin at the ends, and one twig. */
function crack(s: Sheet, r: () => number): void {
  const line: [number, number][] = [];
  let x = 4, y = 13;
  for (let run = 0; run < 4; run++) {
    const angle = 0.75 + (run % 2 === 0 ? 0.5 : -0.5) + 0.4 * (r() - 0.5);
    WALK(x, y, angle, 3.75, 0.1, r, (a, b) => { line.push([a, b]); x = a; y = b; });
  }
  const [tx, ty] = line[Math.floor(0.45 * line.length)]!;
  WALK(tx, ty, r() < 0.5 ? -0.3 : 1.8, 4, 0.6, r, (a, b) => inside(s, a, b, 1));
  line.forEach(([a, b], i) => {
    const t = i / (line.length - 1);
    inside(s, a, b, t < 0.15 || t > 0.8 ? 1 : 0);
    if (r() < 0.25) inside(s, a + 1, b - 1, 5); // the broken lip catches the light
  });
}

const BLADES: Ramp = [[69, 115, 38], [77, 128, 43], [84, 141, 47], [90, 150, 50], [95, 158, 53]];
/** The first green in the grass side's palette, after the earth's colours. */
const GREEN = DIRT.length;

/** The same earth cut upright, with the meadow's blades hanging over it. */
const grassSide: Painter = () => {
  const ramp = [...dirtRamp(), ...BLADES]; // not settled: the earth is the dirt block's own
  return drawAll('grass_side', (s) => {
    s.px.set(dirtSheet(s.variant).px);
    hangBlades(s);
  }).map((px) => RGBA(px, ramp, (i) => (i >= GREEN ? 255 : 128)));
};

/** The meadow's blades over the sheet's earth, and their shade on it. */
function hangBlades(s: Sheet): void {
  // The turf's edge, solid, in upright streaks of two greens.
  s.each((x, y) => {
    const deep = s.field(x, 0, 13, 1, 1, 'x') < 0 ? 3 : 4;
    return y < deep ? GREEN + (s.field(x, y, 16, 2, 3, 'x') < -0.2 ? 2 : 3) : undefined;
  });
  // A tuft every 3.5 px. The one on the joint is shared, and drawn last: it hangs over both edges.
  const r = STREAM(s.own);
  for (let k = 1; k <= 8; k++) hangTuft(s, 3.5 * k, false, r);
  hangTuft(s, 0, true, STREAM(s.shared));
  shadeUnder(s, GREEN);
}

/**
 * Two pixels of shade on the earth, under what hangs over it: each column is followed down from the last pixel of the
 * cover, whose colours begin at `first` in the palette. The earth's own begin with its two darkest.
 */
export function shadeUnder(s: Sheet, first: number): void {
  for (let x = 0; x < SIDE; x++) {
    let below = 0;
    for (let y = 0; y < SIDE; y++) {
      if (s.get(x, y) >= first) below = 0;
      else if (below < 2) s.set(x, y, below++);
    }
  }
}

/** One tuft: its blades part at the root, then droop until they hang straight, over the deep green behind them. */
function hangTuft(s: Sheet, middle: number, shared: boolean, r: () => number): void {
  const root = middle + 1.4 * r() - 0.7, size = r(), count = r() < 0.5 ? 4 : 5;
  const blades = Array.from({ length: count }, (_, i) => {
    const side = i / (count - 1) - 0.5; // in tuft widths from its middle
    const long = (5 + 6.5 * size) * (1 - 0.6 * Math.abs(side)) + 2 * r();
    return { side, long: Math.round(long), front: r() };
  }).sort((a, b) => a.front - b.front);
  const hang = (side: number, d: number, v: number): void => {
    const x = Math.round(root + side * (3.2 + 2.4 * d / (d + 3)));
    if (shared || (x > 0 && x < SIDE - 1)) s.set(x, 3 + d, GREEN + v);
  };
  for (const { side, long } of blades) for (let d = 0; d < 0.7 * long; d++) {
    hang(side - 0.12, d, 1);
    hang(side + 0.12, d, 1);
  }
  // The blades in front are lighter, and every tip is lit.
  blades.forEach(({ side, long }, i) => {
    const green = i === 0 ? 1 : i < count - 1 ? 2 : 3;
    for (let d = 0; d <= long; d++) hang(side, d, d < long - 1 ? green : green + 1);
  });
}

// The violet of the gaps, then grey, rosy and ochre pebbles: each in shade, plain and lit.
const GRAVEL: Ramp = [
  [114, 104, 113],
  [137, 137, 145], [154, 155, 158], [174, 175, 175],
  [149, 132, 127], [170, 153, 143], [189, 173, 161],
  [149, 136, 117], [174, 159, 131], [190, 177, 152],
];

/** Where the light falls on a pebble: the tone, shade to lit, of a pixel at `d` of its radius and (dx, dy) from its middle. */
type Light = (d: number, dx: number, dy: number) => 0 | 1 | 2;

/** A light from any side; it leaves a bright lip on half of the pebbles. */
function lightFrom(r: () => number): Light {
  const side = TAU * r(), lip = r() < 0.5, lx = COS(side), ly = SIN(side);
  return (d, dx, dy) => {
    const facing = (dx * lx + dy * ly) / Math.sqrt(dx * dx + dy * dy + 0.01);
    return d > 0.68 && facing < -0.1 ? 0 : lip && d > 0.5 && facing > 0.75 ? 2 : 1;
  };
}

/**
 * River gravel: small pebbles of many colours heaped on each other, wet and violet in the gaps.
 *
 * Where blocks meet, all of them must show the same outlines and colours. The light is every block's own even there: it
 * only shades a pebble's rim, and the same light at every joint would draw a grid on the wall.
 */
function gravel(s: Sheet): void {
  // What the pebbles cover so far: the shared ones alone, which must not depend on the variant, and all of them.
  const rim = new Uint8Array(SIDE * SIDE), heap = new Uint8Array(SIDE * SIDE);
  const common = STREAM(s.shared), mine = STREAM(s.own);
  cornerPebble(s, mine, [rim, heap]);
  // 30 big ones, then 24 small. A shared pebble lies four times, once a quarter turn, across the edges or beside them.
  let laid = 0;
  for (const [ring, inner, most] of [[4, 14, 5], [2, 15, 4.2]] as const) {
    for (let k = 0; k < ring; k++) layPebble(s, common, mine, laid++ % 3, most, rim, [rim, heap]);
    for (let k = 0; k < inner; k++) layPebble(s, mine, mine, k % 3, most, heap, [heap]);
  }
  // Slivers left between pebbles are gaps too.
  const before = s.px.slice();
  const covered = (x: number, y: number): number => (before[(y & (SIDE - 1)) * SIDE + (x & (SIDE - 1))] === 0 ? 0 : 1);
  s.each((x, y) => (covered(x + 1, y) + covered(x, y + 1) + covered(x - 1, y) + covered(x, y - 1) < 2 ? 0 : undefined));
}

/**
 * The lowest pebble lies on the corners, where four blocks meet, a quarter of it in each. Its outline is uneven but the
 * same after every turn, and the others lie over its rim: whole and round, it would stand out on every corner.
 *
 * From 1 px inside, the field that shapes it is partly the variant's own, and it marks `rim`: with a new drawing, check
 * that the shared pebbles stand alike in every variant.
 */
function cornerPebble(s: Sheet, mine: () => number, marks: readonly Uint8Array[]): void {
  const radius = 5.2;
  for (let q = 0; q < 4; q++) {
    const light = lightFrom(mine);
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
      const [a, b] = TURN(x, y, q), i = b * SIDE + a;
      const d = Math.sqrt((x + 0.5) * (x + 0.5) + (y + 0.5) * (y + 0.5)) / radius + 0.4 * s.field(a, b, 9, 9, 5);
      if (d >= 1 + 0.5 / radius) continue;
      s.px[i] = d < 1 ? 1 + light(d, x + 0.5, y + 0.5) : 0;
      if (d < 1) for (const m of marks) m[i] = 1;
    }
  }
}

/** Lays one pebble where the fewest pixels under it are covered already, out of a few places. */
function layPebble(
  s: Sheet, r: () => number, mine: () => number, family: number, most: number, under: Uint8Array, marks: readonly Uint8Array[],
): void {
  const shared = marks.length > 1;
  const radius = 2.7 + (most - 2.7) * r(), stretch = Math.sqrt(1.05 + 0.35 * r());
  const long = radius * stretch, wide = radius / stretch;
  const lie = TAU * r(), seed = Math.floor(1e6 * r());
  const cos = COS(lie), sin = SIN(lie);
  /** Each pixel of the oval at (cx, cy) out to `far`: its distance from the middle, 1 on the outline, and its offset. */
  const over = (cx: number, cy: number, far: number, fn: (x: number, y: number, d: number, dx: number, dy: number) => void): void => {
    const box = Math.ceil(long * far);
    for (let y = Math.round(cy) - box; y <= cy + box; y++) for (let x = Math.round(cx) - box; x <= cx + box; x++) {
      const dx = x - cx, dy = y - cy;
      const u = (dx * cos + dy * sin) / long, v = (dy * cos - dx * sin) / wide;
      const d = u * u + v * v;
      if (d < far * far) fn(x, y, Math.sqrt(d), dx, dy);
    }
  };
  const at = (x: number, y: number): number => (y & (SIDE - 1)) * SIDE + (x & (SIDE - 1));
  let best: readonly [number, number] = [0, 0], least = Infinity;
  for (let tries = 0; tries < 5; tries++) {
    // Along the edge a shared pebble keeps clear of its own copies: overlapped, they would draw a rosette on the wall.
    const room = shared ? long + 0.3 : 3 + 0.85 * radius;
    const x = shared ? room + Math.max(0, SIDE / 2 - 2 * room) * r() : room + (SIDE - 1 - 2 * room) * r();
    const y = shared ? 4.5 * r() - 0.5 : room + (SIDE - 1 - 2 * room) * r();
    const place = [shared && r() < 0.5 ? SIDE - 1 - x : x, y] as const;
    let taken = 0, all = 0;
    over(place[0], place[1], 1, (a, b) => { all++; taken += under[at(a, b)]!; });
    if (taken / all < least) { least = taken / all; best = place; }
  }
  // A shared pebble that stays clear of the edge has a colour of its own in each block.
  let crosses = false;
  if (shared) over(best[0], best[1], 1.16, (_x, y) => { if (y < 1) crosses = true; });
  for (let q = 0; q < (shared ? 4 : 1); q++) {
    const light = lightFrom(mine), colour = shared && !crosses ? Math.floor(3 * mine()) : family;
    over(best[0], best[1], 1.4, (x, y, oval, dx, dy) => {
      const d = oval + 0.13 * NOISE(x, y, 11, 11, seed) - 0.03; // no pebble is a clean oval
      if (d >= 1 + 0.5 / wide || (!shared && EDGE(x, y) < 3)) return;
      const i = at(...TURN(x, y, q));
      s.px[i] = d < 1 ? 1 + 3 * colour + light(d, dx, dy) : 0; // the gap round it
      if (d < 1) for (const m of marks) m[i] = 1;
    });
  }
}

const SNOW: Ramp = [[222, 233, 247], [234, 241, 251], [243, 247, 254], [250, 252, 255], [255, 255, 255]];

/** Settled snow: almost flat, with shallow blue hollows and single glints. */
function snow(s: Sheet): void {
  s.each((x, y) => {
    const v = s.field(x, y, 4, 4, 1) + 0.5 * s.field(x, y, 8, 8, 2);
    return v < -0.75 ? 1 : v < -0.35 ? 2 : v < 0.45 ? 3 : 4;
  });
  STAMP(s, SITES(s, { gap: 7, band: 4 }), (r, put, at) => {
    if (at.shared || r() < 0.35) return; // a shared one would show at every joint
    // A hollow: an oval two or three pixels across, bluest in its heart.
    const wide = 1.3 + 1.1 * r(), high = 1.1 + 0.7 * r(), deep = r() < 0.6;
    for (let j = -2; j <= 2; j++) for (let i = -3; i <= 3; i++) {
      const d = (i * i) / (wide * wide) + (j * j) / (high * high);
      if (d < 1.3) put(at.x + i, at.y + j, deep && d < 0.4 ? 1 : 2);
    }
  });
  // A glint is one white grain and the blue one it shades.
  const r = STREAM(s.own + 9);
  for (let k = 0; k < 4; k++) {
    const x = 4 + Math.floor(24 * r()), y = 4 + Math.floor(24 * r()), [i, j] = AROUND[Math.floor(4 * r())]!;
    inside(s, x, y, 4);
    inside(s, x + i, y + j, 0);
  }
}

/** Loose grains: one tone down on a share of the pixels, one up on as many. */
function grain(s: Sheet, x: number, y: number, share: number): number {
  const u = UNIT(x, y, s.own);
  return u < share ? -1 : u >= 1 - share ? 1 : 0;
}

const SAND: Ramp = [[186, 168, 120], [203, 189, 141], [212, 199, 152], [220, 208, 161], [228, 217, 173], [236, 227, 187]];

/**
 * Dry sand: fine grain and low wind ripples that break off and start again. Six tones, from the dark specks up. `lean`
 * is how many pixels a ripple climbs along the tile: a multiple of 8, the ripples' period, or they would not meet.
 */
export function sandPainter(ramp: Ramp, { lean = 0, specks = 7 }: { lean?: number; specks?: number } = {}): Painter {
  return settled(ramp, (s) => {
    s.each((x, y) => {
      const at = (y + 3.4 * s.field(x, y, 3, 2, 1, 'all') + (lean * x) / SIDE) / 8, phase = at - Math.floor(at);
      const ripple = s.field(x, y, 4, 5, 2, 'all') <= -0.25 ? 0 : phase < 0.2 ? 1 : phase > 0.8 ? -1 : 0;
      return 3 + ripple + grain(s, x, y, 0.09);
    });
    const r = STREAM(s.own + 11);
    for (let k = 0; k < specks; k++) s.set(3 + Math.floor(26 * r()), 3 + Math.floor(26 * r()), k % 3 === 0 ? 0 : 1);
  });
}

// From the joints up; the last is the rust.
const SANDSTONE: Ramp = [[139, 119, 76], [161, 143, 94], [179, 162, 109], [190, 174, 120], [200, 185, 132], [211, 198, 147], [201, 160, 101]];
const RUST = 6;

/**
 * Old dunes turned to rock: level beds of uneven thickness, one of them with slanted bedding, and small pits. Seven
 * tones: the joints and pits, five of rock, and the rust. `beds` are the rows where the beds begin, the first 0.
 */
export function sandstonePainter(ramp: Ramp, beds: readonly number[] = [0, 5, 7, 14, 16, 21, 27, 29]): Painter {
  const thick = beds.map((top, i) => (beds[i + 1] ?? SIDE) - top);
  const dune = thick.indexOf(Math.max(...thick));
  return settled(ramp, (s) => {
    const tones = STREAM(s.shared);
    // The palest and the darkest are thin beds, by turns: a thick one would show as a stripe in every block of a wall.
    let thin = 0;
    const tone = thick.map((t, i) => (i === dune ? 4 : t < 4 ? (thin++ % 2 === 0 ? 5 : 2) : tones() < 0.5 ? 3 : 4));
    s.each((x, y) => {
      const level = (y + Math.round(1.3 * s.field(x, y, 3, 1, 1, 'all')) + SIDE) % SIDE;
      let bed = beds.length - 1;
      while (beds[bed]! > level) bed--;
      const row = level - beds[bed]!;
      const joint = row > 0 ? -1 : s.field(x, beds[bed]!, 6, 16, 2, 'all');
      if (joint > -0.2) return joint > 0.4 && bed > 0 ? 0 : 1; // broken, and darkest where it is widest
      const streak = s.field(x, y, 4, 16, 3, 'all');
      // The dune's own slopes, buried: they climb a row every two pixels.
      const slope = bed === dune ? ((x + 2 * row) % 8 < 2 ? -1 : 0) : streak < -0.45 ? -1 : 0;
      return Math.max(1, Math.min(5, tone[bed]! + slope + grain(s, x, y, 0.05)));
    });
    const r = STREAM(s.own + 13);
    pits(s, r);
    if (s.variant !== 1) {
      // A lens of rust, thin at both ends.
      const x = 11 + 9 * r(), y = s.variant === 0 ? 11 : 24;
      for (let j = 0; j < 2; j++) for (let i = -5; i <= 5; i++) {
        if (Math.abs(i) <= 2.6 + 1.4 * j + r()) inside(s, Math.round(x) + i, y + j, RUST);
      }
    }
  });
}

/** Four small pits, each with its lit lower lip. */
function pits(s: Sheet, r: () => number): void {
  for (let k = 0; k < 4; k++) {
    const x = 4 + Math.floor(23 * r()), y = 4 + Math.floor(23 * r()), w = r() < 0.5 ? 1 : 2;
    for (let i = 0; i < w; i++) {
      s.set(x + i, y, 0);
      s.set(x + i, y + 1, 5);
    }
  }
}

/** One bed of that rock seen from above, worn smooth. */
export function sandstoneTopPainter(ramp: Ramp): Painter {
  return settled(ramp, (s) => {
    s.each((x, y) => {
      const v = s.field(x, y, 4, 4, 1, 'all');
      return (v < -0.5 ? 2 : v < 0.35 ? 3 : 4) + grain(s, x, y, 0.05);
    });
    pits(s, STREAM(s.own + 13));
  });
}

export type HillTile =
  | 'grass_top' | 'dirt' | 'stone' | 'gravel' | 'snow_block' | 'sand' | 'sandstone' | 'sandstone_top' | 'grass_side';

export const HILL: Readonly<Record<HillTile, Painter>> = {
  grass_top: settled(GRASS, grassTop, () => 255),
  dirt: settled(DIRT, dirtGround),
  stone: settled(STONE, stone),
  gravel: settled(GRAVEL, gravel),
  snow_block: settled(SNOW, snow),
  sand: sandPainter(SAND),
  sandstone: sandstonePainter(SANDSTONE),
  sandstone_top: sandstoneTopPainter(SANDSTONE),
  grass_side: grassSide,
};
