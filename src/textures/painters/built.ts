/** The painters of what is built (SP8a spec §2.4, §4.4). */
import { detCos, detSin, detSmoothstep } from '../../core/detMath';
import { TILE_INFO } from '../layers';
import { nearestTwo, sites, type Site } from './core/marks';
import { stream, tileNoise, unit } from './core/noise';
import { settle, toRgba, type Ramp } from './core/palette';
import { edgeDistance, N, sheet, turnPoint, turnTile, type Sheet } from './core/sheet';
import { standIn, type Painter } from './core/standIn';

const COS = detCos;
const SIN = detSin;
const SMOOTHSTEP = detSmoothstep;
const INFO = TILE_INFO;
const NEAREST = nearestTwo;
const SITES = sites;
const STREAM = stream;
const NOISE = tileNoise;
const UNIT = unit;
const SETTLE = settle;
const RGBA = toRgba;
const EDGE = edgeDistance;
const SIDE = N;
const LAST = SIDE - 1;
const SHEET = sheet;
const TURN = turnPoint;
const TURN_TILE = turnTile;
const STAND_IN = standIn;

/** A painter that draws each variant on a sheet of its own; one settled ramp colours them all. */
function drawn(ramp: Ramp, draw: (s: Sheet) => void, drawing = 0): Painter {
  return (tile) => {
    const { variants, target } = INFO[tile];
    const drawings = Array.from({ length: variants }, (_, v) => {
      const s = SHEET(tile, v, drawing);
      draw(s);
      return s.px;
    });
    const settled = SETTLE(ramp, drawings, target);
    return drawings.map((px) => RGBA(px, settled));
  };
}

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

// ---------------------------------------------------------------- cobblestone

/** Two damp joints, then the rim, the face and the light of the three families: cool, plum, green-grey. */
const COBBLE: Ramp = [
  [38, 36, 56], [55, 52, 72],
  [77, 80, 93], [101, 104, 113], [129, 132, 135],
  [91, 79, 84], [119, 107, 101], [146, 134, 118],
  [78, 83, 87], [103, 108, 108], [132, 137, 129],
];

/** One brush stroke on a stone's face, in the stone's frame: `v` across the strokes, `from` … `to` along them. */
interface Stroke { readonly from: number; readonly to: number; readonly v: number; readonly half: number; readonly light: boolean; readonly own: boolean }

interface Stone {
  readonly at: Site;
  /** Its place after the turn. */
  readonly x: number;
  readonly y: number;
  readonly size: number;
  readonly stretch: number;
  /** The long axis, and the way its strokes go. */
  readonly long: readonly [cos: number, sin: number];
  readonly way: readonly [cos: number, sin: number];
  readonly strokes: readonly Stroke[];
  /** Its rim's colour if it shows on the outer ring, which all variants share, and if it does not. */
  readonly family: number;
  readonly ownFamily: number;
}

function stoneOf(s: Sheet, at: Site): Stone {
  const r = STREAM(at.seed), own = STREAM((at.seed ^ s.own) + at.q);
  const [x, y] = TURN(at.x, at.y, at.q);
  const long = r() * Math.PI, way = r() * 2 * Math.PI;
  const size = 0.8 + 0.45 * r(), stretch = 0.95 + 0.35 * r();
  const familyOf = (v: number): number => 2 + 3 * Math.floor(3 * v);
  const lit = Math.floor(3 * r());
  const strokes = Array.from({ length: 9 }, (_, k): Stroke => {
    const q = k < 4 ? r : own; // the first four are the same in every variant
    const half = 2.5 + 1.8 * q(), middle = 3 * (q() - 0.5);
    return {
      from: middle - half, to: middle + half, v: 1.8 * ((k * 2) % 5 - 2) + 1.2 * (q() - 0.5), half: 0.9 + 0.6 * q(),
      light: k % 3 === lit, own: k >= 4,
    };
  });
  return {
    at, x, y, size, stretch, long: [COS(long), SIN(long)], way: [COS(way), SIN(way)], strokes,
    // The stone in the middle is of another family in each variant, or the same spots would stand in rows on a wall.
    family: familyOf(r()), ownFamily: at.shared ? familyOf(own()) : 2 + 3 * s.variant,
  };
}

/** Where a pixel lies: its stone, the offset from the stone's middle before its turn, and how far inside its joint. */
function stoneAt(s: Sheet, stones: readonly Stone[], x: number, y: number): readonly [stone: number, dx: number, dy: number, inside: number] {
  let stone = 0, px = 0, py = 0, near = Infinity, second = Infinity, third = Infinity;
  stones.forEach((p, i) => {
    let dx = x - p.x, dy = y - p.y;
    dx -= SIDE * Math.round(dx / SIDE);
    dy -= SIDE * Math.round(dy / SIDE);
    for (let q = 0; q < p.at.q; q++) [dx, dy] = [dy, -dx];
    const u = (dx * p.long[0] + dy * p.long[1]) / p.stretch, v = (dy * p.long[0] - dx * p.long[1]) * p.stretch;
    const d = Math.sqrt(u * u + v * v) / p.size;
    if (d < near) { third = second; second = near; near = d; stone = i; px = dx; py = dy; }
    else if (d < second) { third = second; second = d; }
    else if (d < third) third = d;
  });
  // Where three stones meet, both joints count, which rounds the corner.
  const a = second - near, b = third - near;
  return [stone, px, py, (a === 0 ? 0 : a * b / Math.sqrt(a * a + b * b)) + 0.8 * s.field(x, y, 8, 8, 1)];
}

/** Field stones laid by hand: a few big rounded stones, each its own colour, sunk in dark damp joints. */
const cobblestone = drawn(COBBLE, (s) => {
  const stones = SITES(s, { gap: 8.6, band: 6 }).map((at) => stoneOf(s, at));
  const onRing = new Set<number>();
  for (let i = 0; i < SIDE; i++) for (const [x, y] of [[i, 0], [i, LAST], [0, i], [LAST, i]] as const) {
    const [stone, , , inside] = stoneAt(s, stones, x, y);
    if (inside >= 1.1) onRing.add(stone);
  }
  s.each((x, y) => {
    const [i, dx, dy, inside] = stoneAt(s, stones, x, y);
    if (inside < 1.1) return s.field(x, y, 4, 4, 2) > 0.1 ? 1 : 0;
    const { way, strokes, family, ownFamily } = stones[i]!;
    const shown = onRing.has(i), rim = shown ? family : ownFamily;
    if (inside < 2.5) return rim;
    // The face: strokes that all go one way, the later ones over the earlier.
    const u = dx * way[0] + dy * way[1], v = dy * way[0] - dx * way[1];
    let light = false;
    for (const k of strokes) {
      if (k.own && shown && EDGE(x, y) < 2.5 + 1.5 * s.field(x, y, 8, 8, 3)) continue;
      if (u >= k.from && u <= k.to && Math.abs(v - k.v) <= k.half) light = k.light;
    }
    return rim + (light ? 2 : 1);
  });
}, 3);

// ---------------------------------------------------------------- oak_planks

const OAK: Ramp = [
  [88, 63, 35], [123, 95, 54], [146, 115, 67], [151, 120, 70], [157, 126, 75],
  [163, 131, 80], [169, 137, 85], [175, 143, 90], [183, 151, 96], [200, 169, 113],
];
/** The boards from their lit first row to the groove; the last one wraps. `tone` is a place in the ramp. */
const BOARDS = [{ top: 5, high: 12, tone: 5.4 }, { top: 17, high: 9, tone: 6.7 }, { top: 26, high: 11, tone: 4.4 }] as const;
/** Where a variant's board ends against the next one, if any does. */
const BUTTS = [{ board: 0, column: 21 }, undefined, { board: 1, column: 9 }] as const;

/** Three planed boards of uneven width, with a lit upper edge, a dark groove, plane strokes and long thin fibres. */
const oakPlanks = drawn(OAK, (s) => {
  const common = STREAM(s.shared), own = STREAM(s.own);
  const planed = new Float64Array(SIDE * SIDE), fibre = new Float64Array(SIDE * SIDE);
  BOARDS.forEach(({ top, high }, b) => {
    const at = (row: number, x: number): number => ((top + row) & LAST) * SIDE + (x & LAST);
    const stroke = (r: () => number, row: number, from: number, length: number): void => {
      const tone = r() < 0.55 ? -1.3 : 1.3;
      for (let i = 0; i < length; i++) planed[at(row, from + i)]! += tone;
    };
    for (let row = 2; row < high - 2; row++) {
      // The shared strokes cross the side edges, the own ones stay inside.
      if (common() < 0.5) stroke(common, row, 25 + Math.floor(5 * common()), 8 + Math.floor(5 * common()));
      if (own() < 0.75) stroke(own, row, 7 + Math.floor(7 * own()), 6 + Math.floor(9 * own()));
    }
    const thread = (r: () => number, from: number, length: number): void => {
      let row = 2 + Math.floor((high - 4) * r());
      const slip = r() < 0.5 ? Math.floor(length * (0.3 + 0.4 * r())) : -1, side = r() < 0.5 ? -1 : 1;
      const tone = r() < 0.65 ? -2.1 : 1.9;
      for (let i = 0; i < length; i++) {
        if (i === slip) row = clamp(row + side, 2, high - 3);
        fibre[at(row, from + i)] = tone;
      }
    };
    thread(common, 19 + Math.floor(6 * common()), 15 + Math.floor(6 * common()));
    for (let k = b === 1 ? 2 : 3; k > 0; k--) {
      const length = 13 + Math.floor(11 * own());
      thread(own, 3 + Math.floor((27 - length) * own()), length);
    }
  });
  const butt = BUTTS[s.variant];
  s.each((x, y) => {
    const b = BOARDS.findIndex((o) => ((y - o.top) & LAST) < o.high);
    const { top, high, tone } = BOARDS[b]!;
    const row = (y - top) & LAST;
    if (row === high - 1) return 0;
    if (butt?.board === b) {
      if (x === butt.column) return 0;
      if (Math.abs(x - butt.column) === 3 && (row === 2 || row === high - 3)) return 1; // the pegs
    }
    if (row === 0) return 9;
    if (row === high - 2) return 2;
    const i = y * SIDE + x;
    return clamp(Math.round(tone + planed[i]! + fibre[i]!), 3, 8);
  });
});

// ---------------------------------------------------------------- oak_log, oak_log_turned

/** Furrow, flank, four tones of plate, lichen. */
const BARK: Ramp = [[52, 38, 20], [73, 55, 28], [92, 71, 36], [108, 84, 42], [124, 98, 51], [141, 113, 61], [118, 113, 67]];

/** Oak bark: long plates split by deep furrows that part and join. */
const oakLog = drawn(BARK, (s) => {
  const plates = SITES(s, { gap: 4.1, band: 1.2, turned: false, sy: 6 });
  s.each((x, y) => {
    const [i, near, second] = NEAREST(plates, x + 1.5 * s.field(x, y, 4, 6, 1, 'all'), y, { sy: 6 });
    const rise = (second - near) / 2 + 0.35 * s.field(x, y, 9, 9, 2, 'all');
    if (rise < 0.35) return 0;
    if (rise < 0.75) return 1;
    const v = 0.9 * s.field(x, y, 16, 5, 3, 'all') + 0.5 * (UNIT(plates[i]!.seed, 5) - 0.5) + 0.6 * SMOOTHSTEP(0.7, 1.9, rise);
    return v < -0.05 ? 2 : v < 0.55 ? 3 : v < 1.1 ? 4 : 5;
  });
  const r = STREAM(s.own);
  const onPlate = (x: number, y: number, v: number): void => { if (s.get(x, y) > 1) s.set(x, y, v); };
  for (let k = 0; k < 4; k++) {
    const x = 3 + Math.floor(23 * r()), y = 3 + Math.floor(26 * r()), length = 2 + Math.floor(3 * r());
    for (let i = 0; i < length; i++) onPlate(x + i, y, 1);
  }
  if (s.variant === 1) return;
  const x = 6 + Math.floor(19 * r()), y = 6 + Math.floor(19 * r());
  for (const [i, j] of [[0, 0], [1, 0], [0, 1], [1, -1], [-1, 1], [0, 3]] as const) onPlate(x + i, y + j, 6);
}, 27);

// ---------------------------------------------------------------- oak_log_end

/** Two barks, the dark line, three late woods, two early woods. */
const SAWN: Ramp = [[70, 52, 28], [98, 75, 40], [118, 93, 50], [150, 117, 70], [171, 138, 86], [188, 156, 102], [202, 171, 117], [211, 182, 129]];

const square = (v: number): number => v * v;
const sixth = (v: number): number => v * v * v * v * v * v;

/** Sawn oak: uneven rings round a heart that is off centre, with drying cracks and a rim of bark. */
const oakLogEnd = drawn(SAWN, (s) => {
  const r = STREAM(s.own), middle = LAST / 2;
  const off = 1 + 1.5 * r(), to = 2 * Math.PI * r();
  const heart = [off * COS(to), off * SIN(to)] as const;
  // From the heart outwards: how far each wood reaches. A year is pale early wood, then a line of late wood.
  const woods: { readonly reach: number; readonly colour: number }[] = [{ reach: 1.2, colour: 2 }];
  for (let from = 1.2; from < 14;) {
    const year = 2.3 * (0.85 + 0.3 * r()), old = from < 5 ? 1 : 0;
    woods.push({ reach: from + 0.3 * year, colour: 7 - old }, { reach: from + 0.62 * year, colour: 6 - old });
    from += year;
    woods.push({ reach: from, colour: 3 + Math.floor(r() * (old ? 2 : 3)) });
  }
  // The first crack leaves the heart; the others come in from the rim.
  const first = 2 * Math.PI * r();
  const cracks = [[first, 0, 6.5], [first + 1.7 + r(), 8, 16], [first + 3.6 + r(), 9.5, 16]]
    .map(([angle, from, end]) => ({ cos: COS(angle!), sin: SIN(angle!), from: from!, end: end! }));
  s.each((x, y) => {
    const a = x - middle, b = y - middle;
    const rim = NOISE(x, y, 8, 8, s.shared) * 0.5, squarish = sixth(a) + sixth(b);
    if (squarish > sixth(14.7 - rim)) return UNIT(x >> 1, y >> 1, s.shared) < 0.4 ? 0 : 1;
    if (squarish > sixth(13.6 - rim)) return 2;
    const u = a - heart[0], v = b - heart[1];
    for (const { cos, sin, from, end } of cracks) {
      const along = u * cos + v * sin;
      if (along >= from && along <= end && Math.abs(v * cos - u * sin) < 0.6) return 2;
    }
    // Round near the heart, the rings turn squarish and centred towards the rim.
    const wave = 0.9 * NOISE(x, y, 4, 4, s.own);
    for (const { reach, colour } of woods) {
      const f = SMOOTHSTEP(3, 14, reach), size = Math.max(0.5, reach - wave);
      const p = (a - heart[0] * (1 - f)) / size, q = (b - heart[1] * (1 - f)) / size;
      if ((1 - f) * (square(p) + square(q)) + f * (sixth(p) + sixth(q)) <= 1) return colour;
    }
    return 6;
  });
}, 89);

// ---------------------------------------------------------------- bricks

/** Three mortars, four tones of brick, three of a brick that burnt. */
const FIRED: Ramp = [
  [184, 158, 138], [205, 181, 158], [160, 132, 114],
  [150, 62, 50], [166, 71, 56], [180, 83, 64], [194, 98, 76],
  [108, 44, 42], [124, 52, 48], [139, 61, 54],
];

/** Hand-made bricks, a long one and a short one by turns; the short ones took more fire. */
const bricks = drawn(FIRED, (s) => {
  s.each((x, y) => {
    const course = ((y + 3) & LAST) >> 3, v = (y + 3) & 7, odd = course % 2 === 1;
    let u = (x - (odd ? 22 : 6)) & LAST;
    const long = u < 20, wide = long ? 19 : 11;
    if (!long) u -= 20;
    // A brick that crosses the tile's edge is the same in every variant.
    const shared = course === 0 || long === odd;
    const seed = shared ? s.shared : s.own, brick = 2 * course + (long ? 1 : 0);
    const corner = (u === 0 || u === wide - 1) && (v === 0 || v === 6);
    if (v === 7 || u === wide || (corner && UNIT(seed, brick, 2 + (u === 0 ? 0 : 1) + (v === 0 ? 0 : 2)) < 0.45)) {
      const m = UNIT(x, y, s.shared);
      return m < 0.2 ? 2 : m < 0.75 ? 0 : 1;
    }
    const n = NOISE(x, y, 11, 11, seed + 5) + 0.7 * NOISE(x, y, 5, 8, seed + 6);
    const blotch = n < -0.45 ? 0 : n < 0.45 ? 1 : 2;
    if (!shared && !long && course === 1 + 2 * s.variant) return 7 + blotch;
    // Where no brick burnt, the long one of the variant is darker, so that all variants are as bright.
    const pale = !long ? false : shared ? UNIT(seed, brick, 1) < 0.5 : s.variant < 2;
    return (pale ? 4 : 3) + blotch;
  });
}, 12);

export type BuiltTile =
  | 'cobblestone' | 'oak_planks' | 'oak_log' | 'oak_log_turned' | 'bricks' | 'glass' | 'ladder' | 'oak_log_end'
  | 'torch' | 'wall_torch' | 'torch_top';

export const BUILT: Readonly<Record<BuiltTile, Painter>> = {
  cobblestone,
  oak_planks: oakPlanks,
  oak_log: oakLog,
  // The same bark, lying.
  oak_log_turned: () => oakLog('oak_log').map((p) => TURN_TILE(p, 1)),
  bricks,
  glass: STAND_IN,
  ladder: STAND_IN,
  oak_log_end: oakLogEnd,
  torch: STAND_IN,
  wall_torch: STAND_IN,
  torch_top: STAND_IN,
};
