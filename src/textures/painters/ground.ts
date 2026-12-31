/** The painters of other ground, and lava (SP8a spec §2.4, §4.4). */
import { detCos, detSin, detSmoothstep } from '../../core/detMath';
import { TILE_INFO } from '../layers';
import { drawAll, drawn } from './core/drawn';
import { nearestTwo, sites, stamp, walk, type Site } from './core/marks';
import { stream, tileNoise, unit } from './core/noise';
import { settle, toneRamp, toRgba, type Ramp, type Tone } from './core/palette';
import { edgeDistance, N, turnPoint, type Sheet } from './core/sheet';
import type { Painter } from './core/standIn';
import { dirtRamp, dirtSheet, sandPainter, sandstonePainter, sandstoneTopPainter, shadeUnder } from './hill';

const COS = detCos;
const SIN = detSin;
const SMOOTHSTEP = detSmoothstep;
const INFO = TILE_INFO;
const SITES = sites;
const STAMP = stamp;
const WALK = walk;
const NEAREST = nearestTwo;
const STREAM = stream;
const NOISE = tileNoise;
const UNIT = unit;
const SETTLE = settle;
const TONES = toneRamp;
const RGBA = toRgba;
const EDGE = edgeDistance;
const TURN = turnPoint;
const SIDE = N;
const DIRT_RAMP = dirtRamp;
const DIRT_SHEET = dirtSheet;
const DRAW_ALL = drawAll;
const DRAWN = drawn;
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
      needle(root, rim[shared ? 0 : root & (SIDE - 1)]! - 2.5, TAU / 4 + 1.6 * r() - 0.8, 3 + 3.5 * r(), (t) => (t > 0.35 ? tip : 3));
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

/** Where a pixel lies in the block round its nearest place. */
interface Spot {
  readonly at: Site;
  /** The offset from that place, before the place's own turn. */
  readonly dx: number;
  readonly dy: number;
  readonly near: number;
  /** How much farther the second place is: about 0 at the block's rim, and most in its middle. */
  readonly depth: number;
  /** On the line between two blocks, one pixel wide. */
  readonly joint: boolean;
  /** Not on that line, but touching it. */
  readonly rim: boolean;
}

/** Fills the sheet with blocks that touch, one round each place; `tone` colours a pixel by where it lies in its block. */
function fitted(
  s: Sheet, list: readonly Site[], shape: (x: number, y: number) => { sx?: number; sy?: number; slant?: number },
  tone: (spot: Spot, x: number, y: number) => number,
): void {
  const at = (x: number, y: number): number => (y & (SIDE - 1)) * SIDE + (x & (SIDE - 1));
  const cells = Array.from({ length: SIDE * SIDE }, (_, i) => {
    const x = i % SIDE, y = (i - x) / SIDE;
    return NEAREST(list, x, y, shape(x, y));
  });
  const around = (x: number, y: number): readonly number[] => [at(x + 1, y), at(x, y + 1), at(x - 1, y), at(x, y - 1)];
  const depth = cells.map(([, near, second]) => second - near);
  // Of two neighbours in different blocks the one nearer to their border is the joint: the same after a quarter turn.
  const joint = cells.map(([site], i) =>
    around(i % SIDE, Math.floor(i / SIDE)).some((j) => cells[j]![0] !== site && depth[i]! <= depth[j]!));
  s.each((x, y) => {
    const i = at(x, y), [site, near] = cells[i]!, place = list[site]!, [a, b] = TURN(place.x, place.y, place.q);
    let dx = x - a, dy = y - b;
    dx -= SIDE * Math.round(dx / SIDE);
    dy -= SIDE * Math.round(dy / SIDE);
    for (let q = 0; q < place.q; q++) [dx, dy] = [dy, -dx];
    const rim = !joint[i] && around(x, y).some((j) => joint[j]);
    return tone({ at: place, dx, dy, near, depth: depth[i]!, joint: joint[i]!, rim }, x, y);
  });
}

const CALCITE: Ramp = [[190, 192, 192], [206, 208, 206], [215, 217, 214], [223, 224, 219], [231, 231, 225], [244, 244, 239]];

/** The way the crystals point. */
const LEAN = 1.05;

/** Long pale crystals that lean together; the joints only hinted. */
function calcite(s: Sheet): void {
  // A lean does not survive a quarter turn, so the crystals at the edges are as wide as long.
  const shape = (x: number, y: number): { sx: number; sy: number; slant: number } => {
    const long = 1 + 0.35 * SMOOTHSTEP(0, 5, EDGE(x, y));
    return { sx: long, sy: 1 / long, slant: LEAN };
  };
  fitted(s, SITES(s, { gap: 6.4, band: 3.6 }), shape, ({ at, dx, dy, joint, rim }, x, y) => {
    // Two faces meet in a ridge along the crystal, and the one in the light is a tone paler. Either can be.
    const turn = UNIT(at.seed, 2), side = at.shared ? TAU * turn : LEAN + (turn < 0.5 ? TAU / 4 : -TAU / 4);
    const face = 2 + Math.floor(2 * UNIT(at.seed, 1)), facing = dx * COS(side) + dy * SIN(side);
    const hint = s.field(x, y, 6, 6, 2);
    if (joint && hint > -0.3) return hint > 0.6 ? 0 : hint > 0.1 ? 1 : 2;
    if (rim && facing > 1 && hint > 0.35) return 5;
    return facing > 0.3 ? face + 1 : face;
  });
}

const BEDROCK: Ramp = [[2, 2, 4], [20, 20, 23], [27, 27, 30], [33, 33, 37], [41, 41, 46], [63, 63, 71]];

/** A few huge wedged blocks with black joints and a cold edge of light. Nothing small. */
function bedrock(s: Sheet): void {
  // One block lies on the corner where four tiles meet: without it four joints would cross there, on every corner.
  const gap = 10.5, corner: Site = { x: -0.5, y: -0.5, q: 0, seed: s.shared, shared: true };
  const fromCorner = (v: number): number => Math.min(v + 0.5, SIDE - 0.5 - v);
  const clear = ({ x, y }: Site): boolean => fromCorner(x) * fromCorner(x) + fromCorner(y) * fromCorner(y) > gap * gap;
  const list = [corner, ...SITES(s, { gap, band: 5 }).filter(clear)];
  fitted(s, list, () => ({}), ({ at, dx, dy, near, depth, joint, rim }, x, y) => {
    if (joint) return 0;
    // Each variant lights the blocks its own way, the shared ones too: the same light at every joint would show.
    const side = TAU * UNIT(at.seed, at.q, s.own), facing = (dx * COS(side) + dy * SIN(side)) / near;
    if (rim && facing > 0.5) return s.field(x, y, 6, 6, 2) > 0 ? 5 : 4;
    // The crown is flat; what falls away from it, far from the light, is a tone darker.
    return (UNIT(at.seed, 1) < 0.5 ? 2 : 3) + (depth < 5 && facing < -0.2 ? -1 : 0);
  });
}

// The faces' three tones, close together, and the glint.
const PACKED_ICE: Ramp = [[91, 136, 217], [101, 147, 226], [111, 157, 234], [136, 179, 242]];

/**
 * Glacier ice pressed into broad splinters that have grown together: where two meet there is a tone's step and no more,
 * and a short glint on a few. No dark joint and no white rim: the user found it too cracked with them.
 */
function packedIce(s: Sheet): void {
  const slant = -0.75, stretch = 1.7, cos = COS(slant), sin = SIN(slant);
  const shape = { sx: stretch, sy: 1 / stretch, slant };
  fitted(s, SITES(s, { gap: 11, band: 4.4, turned: false }), () => shape, ({ at, dx, dy, rim }, x, y) => {
    const along = (dx * cos + dy * sin) / stretch, across = (dy * cos - dx * sin) * stretch; // below 0 towards the upper left
    // A glint lies on the middle of an upper long side, on some of the variant's own splinters: a shared one would show at
    // every joint. The first variant has none: its own lay where the third's does, and they drew rows on a wall.
    if (s.variant > 0 && rim && !at.shared && across < 0 && Math.abs(along) < 2.2 && EDGE(x, y) >= 2 && UNIT(at.seed, 3) < 0.5) return 3;
    // A ridge runs over the splinter, and its upper face is a tone lighter.
    const tilt = 0.5 * (UNIT(at.seed, 2) - 0.5);
    return (UNIT(at.seed, 1) < 0.4 ? 0 : 1) + (across < tilt * along ? 1 : 0);
  });
}

// A bubble's shade, the sheet's three tones, and the marks. The marks stand little over the lightest reflection: whiter
// ones, at the same places in every block, drew rows and columns a block apart on a frozen sea.
const ICE: Ramp = [[132, 173, 247], [138, 178, 250], [145, 183, 252], [153, 189, 253], [162, 196, 254]];

/** Lake ice: a smooth pale sheet with slanted reflections; one variant has a pale crack, the others trapped air. */
function ice(s: Sheet): void {
  s.each((x, y) => {
    const along = x + y + 4 * s.field(x, y, 3, 3, 2, 'all');
    const v = 0.55 * SIN(2 * TAU * along / SIDE) + 0.5 * s.field(x, y, 4, 4, 1, 'all');
    return v < -0.42 ? 1 : v < 0.42 ? 2 : 3;
  });
  const r = STREAM(s.own + 5);
  const cracked = s.variant === 0;
  if (cracked) iceCrack(s, r);
  // Marks well apart, or two would join into a figure; and none by the crack, whose pixels have x + y of 29 or 30.
  const places = SITES(s, { gap: 6.5, band: 4.5, turned: false, salt: 4 })
    .filter((at) => !at.shared && !(cracked && Math.abs(at.x + at.y - 29) < 9));
  places.slice(0, cracked ? 2 : 6).forEach((at, k) => {
    const x = Math.round(at.x), y = Math.round(at.y);
    if (cracked || k >= 4) {
      // A glint, on the slant of the reflections.
      const long = 2 + Math.floor(3 * r());
      for (let i = 0; i < long; i++) s.set(x - 1 + i, y + 1 - i, 4);
      return;
    }
    // A bubble: its bright cap, and its shade below.
    s.set(x, y, 4);
    if (r() < 0.5) s.set(x + 1, y, 4);
    s.set(x + 1, y + 1, 0);
  });
}

/**
 * The pale crack: a short hairline that rises to the right in three runs, near the slant of the reflections, and closes
 * for a moment at each bend. It passes among the reflections, because a mark that stands out shows again all over a wall.
 */
function iceCrack(s: Sheet, r: () => number): void {
  let x = 9, y = 21;
  for (let run = 0; run < 3; run++) {
    const lie = (run === 1 ? -0.55 : -0.95) + 0.3 * (r() - 0.5);
    let ex = x, ey = y;
    WALK(x, y, lie, 4 + 1.5 * r(), 0.05, r, (a, b, t) => {
      if ((run === 2 || t < 0.7) && EDGE(a, b) >= 3) s.set(a, b, 4);
      ex = a; ey = b;
    });
    x = ex; y = ey;
  }
}

/** Fired clay's tones: pinhole, groove, its shade, the body, the light, the lip, then a cool and a warm stain. */
const FIRED: readonly Tone[] = [[-0.07, -1], [-0.035, -1], [-0.015, 0], [0, 0], [0.014, 0], [0.032, 1], [-0.006, -1], [0.005, 1]];

/** Fired clay, almost smooth: short lines left by the fingers that come and go, a pinhole or two. */
function firedClay(s: Sheet): void {
  // The wet hand wiped the wall: low flat smears, one over another, each a shade off the body.
  s.px.fill(3);
  STAMP(s, SITES(s, { gap: 3.4, band: 1.6, turned: false, sx: 2.6, salt: 21 }), (r, put, at) => {
    const kind = r(), tone = kind < 0.3 ? 2 : kind < 0.6 ? 4 : kind < 0.8 ? 6 : 7;
    const long = 3.5 + 3.5 * r(), high = 0.9 + 1.2 * r(), lean = 0.24 * (r() - 0.5);
    for (let j = -4; j <= 4; j++) for (let i = -8; i <= 8; i++) {
      const u = i / long, v = (j - lean * i) / high;
      if (u * u + v * v <= 1) put(at.x + i, at.y + j, tone);
    }
  });
  // Six level grooves, unevenly apart. In some a touch of the finger crosses the joint, alike in every block; the others
  // are each block's own, and stand up to a row off, or the grooves would draw courses on a wall.
  const common = STREAM(s.shared + 22), own = STREAM(s.own + 22);
  const steps = Array.from({ length: 6 }, () => 1 + 0.7 * common()), all = steps.reduce((sum, v) => sum + v, 0);
  let down = 0;
  steps.forEach((step, k) => {
    const row = 2 + Math.floor((27 * (down + 0.5 * step)) / all);
    down += step;
    const before = 3 + Math.floor(9 * common()), after = 2 + Math.floor(8 * common()), press = 0.55 + 0.45 * common();
    const crosses = common() < 0.55;
    if (crosses) touch(s, k, row, SIDE - before, before + after, press);
    const end = crosses ? SIDE - before - 2 : 29;
    for (let x = (crosses ? after + 2 : 3) + Math.floor(9 * own()); x < end - 4; x += 3 + Math.floor(9 * own())) {
      const long = Math.min(6 + Math.floor(11 * own()), end - x);
      touch(s, k, Math.max(3, Math.min(26, row + Math.floor(3 * own()) - 1)), x, long, 0.3 + 0.7 * own());
      x += long;
    }
  });
  pinholes(s);
}

/** One touch of a finger along groove `k`: it bites soon, then lifts slowly, and pushes up a lip under its deep part. */
function touch(s: Sheet, k: number, row: number, from: number, long: number, press: number): void {
  for (let i = 0; i < long; i++) {
    const x = (from + i) % SIDE, t = (i + 0.5) / long;
    const depth = press * (t < 0.25 ? 4 * t : (4 / 3) * (1 - t)) + 0.25 * s.field(x, k, 5, 6, 23, 'x');
    if (depth < 0.12) continue;
    const y = row + (s.field(x, k, 2, 6, 24, 'x') > 0.15 ? 1 : 0); // the sway
    s.set(x, y, depth > 0.36 ? 1 : 2);
    if (depth > 0.28) s.set(x, y + 1, depth > 0.52 ? 5 : 4);
  }
}

/** A pinhole or two where a bubble burst in the fire, on smooth clay if there is any; the rim under it is lit. */
function pinholes(s: Sheet): void {
  const r = STREAM(s.own + 25);
  const smooth = (x: number, y: number): boolean => [-1, 0, 1, 2].every((j) => [-1, 0, 1].every((i) => {
    const v = s.get(x + i, y + j);
    return v !== 1 && v !== 5;
  }));
  const places = SITES(s, { gap: 8, band: 6, turned: false, salt: 26 }).filter((at) => !at.shared)
    .map((at) => [Math.round(at.x), Math.round(at.y)] as const);
  const clear = places.filter(([x, y]) => smooth(x, y));
  (clear.length > 0 ? clear : places).slice(0, r() < 0.5 ? 1 : 2).forEach(([x, y]) => {
    s.set(x, y, 0);
    s.set(x, y + 1, 5);
  });
}

/** The one painter of the seven terracottas: the drawing comes from the tile's name, the tones from its block's colour. */
const terracotta: Painter = (tile) => DRAWN(TONES(INFO[tile].target, FIRED), firedClay)(tile);

// Three tones of crust, the glow at its rim, then the melt from orange to yellow.
const LAVA: Ramp = [
  [96, 30, 22], [134, 42, 18], [168, 56, 14], [200, 74, 12], [226, 98, 14], [241, 126, 20], [250, 160, 36], [255, 200, 78],
];

/** Plates of cooling crust adrift on the melt. */
function lava(s: Sheet): void {
  // Where the melt runs hot its channels are wide. Each variant has its own hot places, and as much heat as the others.
  let mean = 0;
  for (let y = 0; y < SIDE; y++) for (let x = 0; x < SIDE; x++) mean += NOISE(x, y, 4, 4, s.own + 1) / (SIDE * SIDE);
  const heat = (x: number, y: number): number => {
    const own = SMOOTHSTEP(2, 7, EDGE(x, y));
    return (1 - own) * NOISE(x, y, 3, 3, s.shared + 1) + own * (NOISE(x, y, 4, 4, s.own + 1) - mean);
  };
  // Six plates in every variant of the drawing in use.
  const plates = SITES(s, { gap: 10.9, band: 5, turned: false });
  s.each((x, y) => {
    // The places are looked up a little aside, so no channel runs straight.
    const [, near, second] = NEAREST(plates, x + 1.6 * NOISE(x, y, 5, 5, s.shared + 3), y + 1.6 * NOISE(x, y, 5, 5, s.shared + 4));
    const crust = second - near + NOISE(x, y, 8, 8, s.shared + 2) - 3.5 * heat(x, y);
    return crust < -0.6 ? 7 : crust < 0.9 ? 6 : crust < 2.3 ? 5 : crust < 3.6 ? 4 : crust < 4.6 ? 3 : 2;
  });
  // The crust wrinkles as it drifts: strokes that stay on the plates, thin at both ends.
  const plate = s.px.map((v) => (v <= 2 ? 1 : 0));
  STAMP(s, SITES(s, { gap: 4, band: 2.5, turned: false, salt: 7 }), (r, put, at) => {
    const tone = Math.floor(3.4 * r()), long = 4 + 5 * r(), wide = r() < 0.6;
    const on = (x: number, y: number): void => { if (plate[(y & (SIDE - 1)) * SIDE + (x & (SIDE - 1))] === 1) put(x, y, tone); };
    WALK(at.x - long / 2, at.y, 1.2 * r() - 0.6, long, 0.25, r, (x, y, t) => {
      on(x, y);
      if (wide && t > 0.25 && t < 0.8) on(x, y + 1);
    });
  });
}

export type GroundTile =
  | 'coarse_dirt' | 'podzol_top' | 'mud' | 'clay' | 'calcite' | 'bedrock' | 'red_sand' | 'red_sandstone'
  | 'red_sandstone_top' | 'ice' | 'packed_ice' | 'terracotta' | 'white_terracotta' | 'orange_terracotta'
  | 'yellow_terracotta' | 'brown_terracotta' | 'red_terracotta' | 'light_gray_terracotta' | 'podzol_side' | 'lava';

export const GROUND: Readonly<Record<GroundTile, Painter>> = {
  coarse_dirt: DRAWN(COARSE, coarseDirt),
  podzol_top: podzolTopTile,
  mud: DRAWN(MUD, mud),
  clay: DRAWN(CLAY, clay),
  calcite: DRAWN(CALCITE, calcite),
  bedrock: DRAWN(BEDROCK, bedrock),
  red_sand: redSand,
  red_sandstone: redSandstone,
  red_sandstone_top: redSandstoneTop,
  ice: DRAWN(ICE, ice),
  packed_ice: DRAWN(PACKED_ICE, packedIce),
  terracotta,
  white_terracotta: terracotta,
  orange_terracotta: terracotta,
  yellow_terracotta: terracotta,
  brown_terracotta: terracotta,
  red_terracotta: terracotta,
  light_gray_terracotta: terracotta,
  podzol_side: podzolSide,
  lava: DRAWN(LAVA, lava),
};
