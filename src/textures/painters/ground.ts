/** The painters of other ground, and lava (SP8a spec §2.4, §4.4). */
import { detCos, detSin, detSmoothstep } from '../../core/detMath';
import { TILE_INFO } from '../layers';
import { sites, stamp, walk } from './core/marks';
import { stream } from './core/noise';
import { settle, toRgba, type Ramp } from './core/palette';
import { edgeDistance, N, type Sheet } from './core/sheet';
import { standIn, type Painter } from './core/standIn';
import { dirtRamp, dirtSheet, drawAll, sandPainter, sandstonePainter, sandstoneTopPainter, settled, shadeUnder } from './hill';

const COS = detCos;
const SIN = detSin;
const SMOOTHSTEP = detSmoothstep;
const INFO = TILE_INFO;
const SITES = sites;
const STAMP = stamp;
const WALK = walk;
const STREAM = stream;
const SETTLE = settle;
const RGBA = toRgba;
const EDGE = edgeDistance;
const SIDE = N;
const STAND_IN = standIn;
const DIRT_RAMP = dirtRamp;
const DIRT_SHEET = dirtSheet;
const DRAW_ALL = drawAll;
const SETTLED = settled;
const SHADE_UNDER = shadeUnder;
const SAND = sandPainter;
const SANDSTONE = sandstonePainter;
const SANDSTONE_TOP = sandstoneTopPainter;

const TAU = 6.283185307179586;

// Earth from the pits up, then three greys of stone.
const COARSE: Ramp = [
  [48, 33, 24], [70, 49, 34], [86, 61, 42], [100, 73, 50], [115, 85, 58], [131, 98, 68],
  [92, 81, 69], [115, 103, 88], [139, 126, 107],
];

/** Coarse earth: darker than dirt, broken into clods, with a few half-buried stones. */
function coarseDirt(s: Sheet): void {
  s.each((x, y) => {
    const v = s.field(x, y, 5, 5, 1) + 0.9 * s.field(x, y, 11, 11, 2);
    return v < 0.1 ? 2 : v < 0.8 ? 3 : 4;
  });
  // The tile turns, so each clod has its own lit side.
  const own = STREAM(s.own + 3);
  STAMP(s, SITES(s, { gap: 6.3, band: 3.6 }), (common, put, at) => {
    const x = Math.round(at.x), y = Math.round(at.y);
    // Only a clod on the joint must be the same in every block. One beside it is each block's own, and stays off the edge.
    const joint = at.shared && EDGE(x, y) < 2, r = joint ? common : own;
    const rock = !joint && r() < 0.36, radius = 1.3 + (rock ? 1.5 : 1.9) * r();
    const [dark, plain, pale] = rock ? [6, 7, 8] : r() < 0.4 ? [2, 3, 4] : [3, 4, 5];
    const lie = TAU * r(), stretch = 1.05 + 0.35 * r(), light = TAU * r();
    const cos = COS(lie), sin = SIN(lie), lx = COS(light), ly = SIN(light);
    const inside = (i: number, j: number): boolean => {
      const u = (i * cos + j * sin) / stretch, v = (j * cos - i * sin) * stretch;
      return u * u + v * v <= radius * radius;
    };
    for (let j = -5; j <= 5; j++) for (let i = -5; i <= 5; i++) {
      if (!joint && EDGE(x + i, y + j) < 1) continue;
      const facing = (i * lx + j * ly) / radius;
      if (inside(i, j)) put(x + i, y + j, facing > 0.45 ? pale! : facing < -0.45 ? dark! : plain!);
      else if (inside(i + lx, j + ly)) put(x + i, y + j, rock && facing < -1 ? 0 : 1); // its shade
    }
  });
  // Pits between the clods.
  const r = STREAM(s.own + 7);
  for (let k = 0; k < 7; k++) {
    const x = 3 + Math.floor(25 * r()), y = 3 + Math.floor(25 * r());
    s.set(x, y, 0);
    s.set(x + 1, y, 1);
    if (r() < 0.5) s.set(x, y + 1, 1);
  }
}

// The shade between the needles, two tones of old litter, needles from dull to fresh, and the dry leaf's red.
const LITTER: Ramp = [[54, 32, 18], [77, 48, 23], [94, 61, 27], [109, 74, 34], [132, 89, 43], [158, 111, 56], [134, 70, 36]];

/** The forest floor: fallen needles lying across one another in loose bundles, and a dry leaf here and there. */
function podzolTop(s: Sheet): void {
  s.each((x, y) => (s.field(x, y, 5, 5, 1) + 0.5 * s.field(x, y, 11, 11, 2) > -0.15 ? 2 : 1));
  // The lower layer crosses the joints, the same there in every block; the upper one is each block's own.
  bundles(s, 7, 3.6, 1, 0.75);
  bundles(s, 6.4, 0.5, 2, 0);
  if (s.variant < 2) dryLeaf(s, s.variant === 0 ? 10 : 21, s.variant === 0 ? 20 : 11, s.variant === 0 ? 0.6 : 2.5);
}

/** One layer of bundles, each two or three needles that open from one end, over their broken shade. */
function bundles(s: Sheet, gap: number, band: number, salt: number, dull: number): void {
  STAMP(s, SITES(s, { gap, band, salt }), (r, put, at) => {
    const lie = TAU * r(), needles = r() < 0.5 ? 2 : 3, length = 6 + 4 * r();
    const fresh = r(), front = fresh < dull ? 3 : fresh < 0.75 || at.shared ? 4 : 5;
    const x = at.x - 0.5 * length * COS(lie), y = at.y - 0.5 * length * SIN(lie);
    WALK(x + 1, y + 1, lie, 0.8 * length, 0.05, r, (a, b, t) => put(a, b, t > 0.25 && t < 0.6 ? 0 : 1));
    for (let k = needles - 1; k >= 0; k--) {
      const fan = 0.6 * (k - (needles - 1) / 2);
      WALK(x, y, lie + fan, length * (0.75 + 0.25 * r()), 0.04, r, (a, b) => put(a, b, k === 0 ? front : 3));
    }
  });
}

/** A small leaf round (x, y): pointed at both ends, its rib pale, with a shade under one flank. */
function dryLeaf(s: Sheet, x: number, y: number, lie: number): void {
  const cos = COS(lie), sin = SIN(lie);
  for (let j = -4; j <= 4; j++) for (let i = -4; i <= 4; i++) {
    const along = i * cos + j * sin, across = j * cos - i * sin;
    const half = 1.75 * (1 - (along * along) / 10); // half its width there
    if (half <= 0) continue;
    if (Math.abs(across) <= half) s.set(x + i, y + j, Math.abs(across) < 0.45 ? 5 : 6);
    else if (across > 0 && across <= half + 1) s.set(x + i, y + j, 0);
  }
}

let floor: readonly Uint8Array[] | undefined;

/** The forest floor's drawings, kept: the podzol's side needs them for its colours. */
function floorDrawings(): readonly Uint8Array[] {
  return floor ??= DRAW_ALL('podzol_top', podzolTop);
}

/** The litter's ramp, settled on the forest floor's colour. */
function litterRamp(): Ramp {
  return SETTLE(LITTER, floorDrawings(), INFO.podzol_top.target);
}

const podzolTopTile: Painter = () => {
  const ramp = litterRamp();
  return floorDrawings().map((px) => RGBA(px, ramp));
};

/** The dirt block's earth under a ragged edge of that litter. */
const podzolSide: Painter = () => {
  const earth = DIRT_RAMP(), ramp = [...earth, ...litterRamp()]; // not settled: both are other tiles' own colours
  return DRAW_ALL('podzol_side', (s) => {
    s.px.set(DIRT_SHEET(s.variant).px);
    layLitter(s, earth.length);
  }).map((px) => RGBA(px, ramp));
};

/** The litter over the sheet's earth, and its shade there; its colours begin at `first` in the palette. */
function layLitter(s: Sheet, first: number): void {
  const rim = Array.from({ length: SIDE }, (_, x) =>
    Math.round(5.6 + 2.4 * s.field(x, 0, 6, 1, 1, 'x') + 1.6 * s.field(x, 0, 16, 1, 3, 'x')));
  s.each((x, y) => {
    const left = rim[x]! - y; // rows of litter from here down
    return left > 0 ? first + (left <= 2 ? 1 : 2) : undefined;
  });
  // The needles on the joint are shared, and drawn last: they cross it.
  for (const shared of [false, true]) {
    const r = STREAM((shared ? s.shared : s.own) + 11);
    const needle = (x: number, y: number, lie: number, length: number, tone: (t: number) => number): void =>
      WALK(x, y, lie, length, 0.1, r, (a, b, t) => {
        if (b >= 0 && b < SIDE && (shared || (a > 0 && a < SIDE - 1))) s.set(a, b, first + tone(t));
      });
    for (let x = shared ? -2 : 3; x < (shared ? 0 : 26); x += 5) {
      const y = 1 + Math.floor(3 * r()), lie = 0.9 * r() - 0.45, tone = r() < 0.5 ? 3 : 4;
      needle(x, y + 1, lie, 5, () => 0);
      needle(x, y, lie, 5 + 2 * r(), () => tone);
    }
    for (let x = shared ? 0 : 3.5; x < (shared ? 1 : 29); x += 3.2) {
      const root = Math.round(x + 2 * r() - 1), tip = r() < 0.6 ? 4 : r() < 0.6 ? 3 : 5;
      needle(root, rim[root & (SIDE - 1)]! - 2.5, TAU / 4 + 1.6 * r() - 0.8, 3 + 3.5 * r(), (t) => (t > 0.35 ? tip : 3));
    }
  }
  SHADE_UNDER(s, first);
}

/**
 * How brightly a soft relief is lit at each pixel: its slope towards the light there. A slope changes sign when the
 * tile turns and would not meet the next block's, so near the edges it gives way to `rim`, folds that do.
 */
function relief(height: (x: number, y: number) => number, light: (x: number, y: number) => number, rim: (x: number, y: number) => number): Float64Array {
  const wide = SIDE + 2, h = new Float64Array(wide * wide); // one pixel more on each side
  for (let y = 0; y < wide; y++) for (let x = 0; x < wide; x++) h[y * wide + x] = height(x - 1, y - 1);
  const out = new Float64Array(SIDE * SIDE);
  for (let y = 0; y < SIDE; y++) for (let x = 0; x < SIDE; x++) {
    const i = (y + 1) * wide + x + 1, w = SMOOTHSTEP(-0.5, 3, EDGE(x, y));
    const angle = light(x, y), lx = COS(angle), ly = SIN(angle);
    const slope = 0.65 * ((h[i + 1]! - h[i - 1]!) * lx + (h[i + wide]! - h[i - wide]!) * ly);
    out[y * SIDE + x] = w * slope + (1 - w) * rim(x, y);
  }
  return out;
}

// Wet earth from the wrinkles up, then the water and its sheen.
const MUD: Ramp = [[38, 35, 38], [47, 44, 47], [55, 52, 55], [63, 59, 62], [73, 68, 70], [63, 64, 72], [80, 82, 92]];

/** Wet mud: slow, rounded folds with flat shallow pools that hold a cold sheen. */
function mud(s: Sheet): void {
  const height = (x: number, y: number): number => s.field(x, y, 5, 5, 1) + 0.35 * s.field(x, y, 9, 9, 2);
  const lit = relief(height, (x, y) => 2.1 * s.variant + 3 * s.field(x, y, 3, 3, 4), (x, y) => 0.45 * s.field(x, y, 7, 7, 3));
  s.each((x, y) => {
    const l = lit[y * SIDE + x]!;
    return l > 0.2 ? 4 : l < -0.3 ? 1 : l < -0.14 ? 2 : 3;
  });
  // Two holes where air came up, each with a lit lip.
  const r = STREAM(s.own + 5);
  for (let k = 0; k < 2; k++) {
    const x = 5 + Math.floor(21 * r()), y = 5 + Math.floor(21 * r());
    s.set(x, y, 0);
    s.set(x + 1, y, 1);
    s.set(x, y + 1, 4);
  }
  if (s.variant < 2) pool(s, height);
}

/** One shallow pool in the deepest hollow of the tile's middle: flat, dark at its far shore, with a slanted streak of sky. */
function pool(s: Sheet, height: (x: number, y: number) => number): void {
  let px = 0, py = 0, bed = Infinity;
  for (let y = 11; y <= 20; y++) for (let x = 11; x <= 20; x++) {
    const h = height(x, y);
    if (h < bed) { bed = h; px = x; py = y; }
  }
  // The water spreads from the deepest pixel, so it is one piece, and the falloff keeps it from running along a fold.
  const wet = new Set<number>();
  const spread = (x: number, y: number): void => {
    const d = (x - px) * (x - px) + (y - py) * (y - py), at = y * SIDE + x;
    if (wet.has(at) || EDGE(x, y) < 3 || height(x, y) >= bed + 0.95 - 0.03 * d) return;
    wet.add(at);
    for (const [i, j] of [[1, 0], [0, 1], [-1, 0], [0, -1]] as const) spread(x + i, y + j);
  };
  spread(px, py);
  for (const at of wet) {
    const x = at % SIDE, y = (at - x) / SIDE;
    s.set(x, y, !wet.has(at - SIDE) ? 1 : (x + 2 * y + Math.round(3 * s.field(x, y, 4, 4, 5))) % 13 < 2 ? 6 : 5);
  }
}

const CLAY: Ramp = [[139, 143, 160], [150, 155, 171], [156, 162, 176], [161, 167, 181], [166, 172, 185], [174, 180, 192]];

/** Clay, dense and smooth, wiped by a broad tool: long shallow swells, a few short nicks. */
function clay(s: Sheet): void {
  const height = (x: number, y: number): number => 1.2 * s.field(x, y, 3, 5, 1) + 0.35 * s.field(x, y, 6, 10, 2);
  const lit = relief(height, (x, y) => 1.2 + 1.5 * s.field(x, y, 3, 3, 4), (x, y) => 0.45 * s.field(x, y, 6, 6, 3));
  s.each((x, y) => {
    const l = lit[y * SIDE + x]!;
    return l > 0.4 ? 5 : l > 0.15 ? 4 : l < -0.4 ? 1 : l < -0.15 ? 2 : 3;
  });
  // A nick is a dark scratch with a lit lower lip.
  const r = STREAM(s.own + 5);
  for (let k = 0; k < 3; k++) {
    WALK(6 + 16 * r(), 6 + 19 * r(), 0.7 * r() - 0.35, 2 + 3 * r(), 0.1, r, (x, y) => {
      s.set(x, y, 0);
      s.set(x, y + 1, 5);
    });
  }
}

/** The sand's sister: short crescent ripples that lean, with dark iron grains. */
const redSand = SAND(
  [[166, 82, 28], [194, 101, 35], [206, 112, 41], [215, 121, 47], [226, 135, 58], [238, 152, 74]], { lean: 8, specks: 12 },
);

// From the joints up; the last is the pale lens where the iron has washed out.
const RED_ROCK: Ramp = [[106, 47, 16], [130, 61, 21], [148, 72, 25], [159, 80, 28], [168, 87, 32], [179, 97, 39], [192, 118, 62]];

/** Red dunes turned to rock: beds of other thicknesses, one thick one with slanted lines. */
const redSandstone = SANDSTONE(RED_ROCK, [0, 4, 6, 11, 20, 22, 28]);

/** One bed of the red rock seen from above, worn smooth. */
const redSandstoneTop = SANDSTONE_TOP(RED_ROCK);

export type GroundTile =
  | 'coarse_dirt' | 'podzol_top' | 'mud' | 'clay' | 'calcite' | 'bedrock' | 'red_sand' | 'red_sandstone'
  | 'red_sandstone_top' | 'ice' | 'packed_ice' | 'terracotta' | 'white_terracotta' | 'orange_terracotta'
  | 'yellow_terracotta' | 'brown_terracotta' | 'red_terracotta' | 'light_gray_terracotta' | 'podzol_side' | 'lava';

export const GROUND: Readonly<Record<GroundTile, Painter>> = {
  coarse_dirt: SETTLED(COARSE, coarseDirt),
  podzol_top: podzolTopTile,
  mud: SETTLED(MUD, mud),
  clay: SETTLED(CLAY, clay),
  calcite: STAND_IN,
  bedrock: STAND_IN,
  red_sand: redSand,
  red_sandstone: redSandstone,
  red_sandstone_top: redSandstoneTop,
  ice: STAND_IN,
  packed_ice: STAND_IN,
  terracotta: STAND_IN,
  white_terracotta: STAND_IN,
  orange_terracotta: STAND_IN,
  yellow_terracotta: STAND_IN,
  brown_terracotta: STAND_IN,
  red_terracotta: STAND_IN,
  light_gray_terracotta: STAND_IN,
  podzol_side: podzolSide,
  lava: STAND_IN,
};
