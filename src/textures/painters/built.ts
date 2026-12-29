/** The painters of what is built (SP8a spec §2.4, §4.4). */
import { detCos, detSin, detSmoothstep } from '../../core/detMath';
import type { TileName } from '../../core/tiles';
import { TILE_INFO } from '../layers';
import { nearestTwo, sites, type Site } from './core/marks';
import { stream, tileNoise, unit } from './core/noise';
import { CLEAR, settle, toneRamp, toRgba, type Ramp } from './core/palette';
import { edgeDistance, N, sheet, turnPoint, turnTile, type Sheet } from './core/sheet';
import type { Painter } from './core/standIn';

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
const TONES = toneRamp;
const EDGE = edgeDistance;
const SIDE = N;
const LAST = SIDE - 1;
const SHEET = sheet;
const TURN = turnPoint;
const TURN_TILE = turnTile;
const HOLE = CLEAR;

/** Which drawing of a tile is used, 0 when not named: picked by eye among those that keep the tile rules. */
const DRAWINGS: Readonly<Partial<Record<TileName, number>>> = { cobblestone: 86239, oak_log: 44, oak_log_end: 50, bricks: 57 };

/** A painter that draws each variant on a sheet of its own, clear at first on a cutout tile; one settled ramp colours them all. */
function drawn(ramp: Ramp, draw: (s: Sheet) => void): Painter {
  return (tile) => {
    const { variants, target, cutout } = INFO[tile];
    const drawings = Array.from({ length: variants }, (_, v) => {
      const s = SHEET(tile, v, DRAWINGS[tile]);
      if (cutout) s.px.fill(HOLE);
      draw(s);
      return s.px;
    });
    const settled = SETTLE(ramp, drawings, target);
    return drawings.map((px) => RGBA(px, settled, cutout ? () => 255 : undefined));
  };
}

const square = (v: number): number => v * v;
const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

// ---------------------------------------------------------------- cobblestone

/** Two damp joints, then the rim, the face and the light of the three families: cool, plum, green-grey. */
const COBBLE: Ramp = [
  [33, 34, 60], [51, 51, 77],
  [69, 76, 98], [89, 99, 123], [119, 128, 144],
  [87, 79, 88], [114, 107, 105], [141, 134, 120],
  [73, 81, 95], [97, 106, 119], [126, 133, 140],
];

/** One brush stroke on a stone's face, in the stone's frame: `v` across the strokes, `from` … `to` along them. */
interface Stroke { readonly from: number; readonly to: number; readonly v: number; readonly half: number; readonly light: boolean }

/** A stone, or the part in this tile of a stone that crosses the tile's edge. */
interface Stone {
  /** It lies across the tile's edge, in the same colour in every variant. */
  readonly crosses: boolean;
  /** All variants show it at this place on the outer ring. */
  readonly shared: boolean;
  /** Its middle on the outer ring, and the quarter turns that all of it has made. */
  readonly x: number;
  readonly y: number;
  readonly q: number;
  /** How far this variant moves it further in. */
  readonly moved: readonly [x: number, y: number];
  /** Its size on the outer ring, and further in. */
  readonly ring: number;
  readonly size: number;
  readonly stretch: number;
  /** The long axis, and the way its strokes go. */
  readonly long: readonly [cos: number, sin: number];
  readonly way: readonly [cos: number, sin: number];
  readonly strokes: readonly Stroke[];
  /** Its rim's colour. */
  readonly family: number;
}

const COOL = 2, PLUM = 5, GREEN = 8;
/** The distance between two stones, how near the edge those lie whose places all variants share, and how far in the others. */
const GAP = 8.8, BAND = 4, DEEP = 8;
/** The stones that cross the edges: one where four blocks meet, a smaller one in the middle of each edge. `clear` keeps others off. */
const CROSSING = [
  { x: -0.5, y: -0.5, size: 0.95, clear: 8.5, family: GREEN },
  { x: 15.5, y: -0.5, size: 0.8, clear: 6.5, family: COOL },
] as const;
/** How far a variant moves the part of a crossing stone, and a stone near the edge; and the depth at which it is all moved. */
const PART_MOVE = 2.5, MOVE = 4.5, MOVED_AT = 5;
/** The families of each variant's other stones, in the order they are placed. */
const DEALT = [[COOL, COOL, PLUM, PLUM, COOL, PLUM], [GREEN, COOL, PLUM, PLUM, COOL, PLUM], [PLUM, COOL, COOL, PLUM, PLUM, COOL]] as const;

/** A stone at a place; `r` gives its shape. Its strokes, and how far it is moved, are the variant's own. */
function stoneOf(at: { readonly x: number; readonly y: number; readonly q: number; readonly shared: boolean }, r: () => number, own: () => number, family: number, ring?: number): Stone {
  const [x, y] = TURN(at.x, at.y, at.q);
  const long = r() * Math.PI, way = own() * 2 * Math.PI;
  const size = 0.8 + 0.45 * r(), stretch = 0.95 + 0.35 * r();
  const lit = Math.floor(3 * own());
  const reach = ring !== undefined ? PART_MOVE : at.shared ? MOVE : 0;
  const move = (): number => reach * (2 * own() - 1);
  const moved = [move(), move()] as const;
  const strokes = Array.from({ length: 9 }, (_, k): Stroke => {
    const half = 2.5 + 1.8 * own(), middle = 3 * (own() - 0.5);
    return { from: middle - half, to: middle + half, v: 1.8 * ((k * 2) % 5 - 2) + 1.2 * (own() - 0.5), half: 0.9 + 0.6 * own(), light: k % 3 === lit };
  });
  return {
    crosses: ring !== undefined, shared: at.shared, x, y, q: at.q, moved, ring: ring ?? size, size, stretch,
    long: [COS(long), SIN(long)], way: [COS(way), SIN(way)], strokes, family,
  };
}

/**
 * The nine stones of a variant. The tile turns, so what crosses its edges must look the same after each quarter turn, in
 * every variant: that repeats at each block, and draws a grid when it is all of one colour, when joints run along the
 * edges, or when the stones that cross are alike, which makes a chequer of them. So only three stones cross, of two
 * colours and two sizes, and only on the outer ring are they fixed: further in, each of their parts (four quarters, four
 * halves) has a shape of its own. The six others show no more than their rim on the ring: each variant moves and colours
 * them as it likes.
 */
function stonesOf(s: Sheet): readonly Stone[] {
  const own = STREAM(s.own);
  const parts = [0, 1, 2, 3].flatMap((q) => CROSSING.map((c) => {
    const [x, y] = TURN(c.x, c.y, q);
    return { ...c, x, y };
  }));
  const free = (at: Site): boolean => {
    const [x, y] = TURN(at.x, at.y, at.q);
    return (at.shared || EDGE(x, y) >= DEEP) && parts.every((c) => square(x - c.x) + square(y - c.y) > square(c.clear));
  };
  const families = DEALT[s.variant]!;
  return [
    ...parts.map((c) => stoneOf({ x: c.x, y: c.y, q: 0, shared: true }, own, own, c.family, c.size)),
    ...SITES(s, { gap: GAP, band: BAND }).filter(free).map((at, i) => stoneOf(at, STREAM(at.seed), own, families[i % families.length]!)),
  ];
}

/** Where a pixel lies: its stone, the offset from the stone's middle before its turn, and how far inside its joint. */
function stoneAt(s: Sheet, stones: readonly Stone[], x: number, y: number): readonly [stone: number, dx: number, dy: number, inside: number] {
  let stone = 0, px = 0, py = 0, near = Infinity, second = Infinity, third = Infinity;
  const depth = EDGE(x, y), w = SMOOTHSTEP(0, MOVED_AT, depth); // 0 on the ring, which is the same in every variant
  stones.forEach((p, i) => {
    if (depth === 0 && !p.shared) return;
    let dx = x - p.x - p.moved[0] * w, dy = y - p.y - p.moved[1] * w;
    if (!p.crosses) { // a crossing stone's other parts stand in the list
      dx -= SIDE * Math.round(dx / SIDE);
      dy -= SIDE * Math.round(dy / SIDE);
    }
    for (let q = 0; q < p.q; q++) [dx, dy] = [dy, -dx];
    const stretch = p.crosses ? 1 + (p.stretch - 1) * w : p.stretch;
    const u = (dx * p.long[0] + dy * p.long[1]) / stretch, v = (dy * p.long[0] - dx * p.long[1]) * stretch;
    const d = Math.sqrt(u * u + v * v) / (p.ring + (p.size - p.ring) * w);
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
  const stones = stonesOf(s);
  s.each((x, y) => {
    const [i, dx, dy, inside] = stoneAt(s, stones, x, y);
    if (inside < 1.1) return s.field(x, y, 4, 4, 2) > 0.1 ? 1 : 0;
    const { crosses, way, strokes, family } = stones[i]!;
    if (EDGE(x, y) === 0 && !crosses) return COOL; // the next block does not know this stone's colour
    if (inside < 2.5) return family;
    // The face: strokes that all go one way, the later ones over the earlier; none comes near the tile's edge.
    if (EDGE(x, y) < 1.5 + 0.9 * s.field(x, y, 8, 8, 3)) return family + 1;
    const u = dx * way[0] + dy * way[1], v = dy * way[0] - dx * way[1];
    let light = false;
    for (const k of strokes) if (u >= k.from && u <= k.to && Math.abs(v - k.v) <= k.half) light = k.light;
    return family + (light ? 2 : 1);
  });
});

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
const BARK: Ramp = [...TONES([110, 85, 44], [[-0.17, 0], [-0.105, 0], [-0.05, 0], [0, 0], [0.045, 0], [0.09, 1]]), [112, 111, 70]];

/** Oak bark: long plates split by deep furrows that part and join. */
const oakLog = drawn(BARK, (s) => {
  const plates = SITES(s, { gap: 4.1, band: 1.2, turned: false, sy: 6 });
  s.each((x, y) => {
    // The plates sway as they climb, which makes the furrows part and join.
    const [i, near, second] = NEAREST(plates, x + 1.7 * s.field(x, y, 3, 5, 1, 'all'), y, { sy: 6 });
    const deep = (second - near) / 2;
    if (deep < 0.35) return 0;
    if (deep < 0.75) return 1;
    // Each plate has weathered to a tone of its own; its crest is worn paler, and dark grain runs up it.
    const weathered = UNIT(plates[i]!.seed, 1) < 0.5 ? 3 : 4, grain = s.field(x, y, 16, 3, 2, 'all');
    return clamp(weathered + (near < 0.7 ? 1 : 0) - (grain < -0.3 ? 1 : 0) - (deep < 1.1 ? 1 : 0), 2, 5);
  });
  const r = STREAM(s.own);
  /** A place on a plate, clear of the edges. */
  const onPlate = (): readonly [x: number, y: number] => {
    let x = 0, y = 0;
    do { x = 6 + Math.floor(20 * r()); y = 4 + Math.floor(24 * r()); } while (s.get(x, y) < 3);
    return [x, y];
  };
  // Short cross cracks: each opens from a place on a plate towards both furrows.
  for (let k = 0; k < 4; k++) {
    const [x, y] = onPlate();
    for (const side of [-1, 1]) for (let i = side < 0 ? 1 : 0; i < 3 && s.get(x + side * i, y) > 1; i++) s.set(x + side * i, y, 1);
  }
  if (s.variant === 1) return;
  // Lichen: a small patch that grows from one place and stays on its plate.
  const patch = [onPlate()];
  for (let k = 0; k < 40 && patch.length < 7; k++) {
    const [x, y] = patch[Math.floor(patch.length * r())]!;
    const next = r() < 0.5 ? [x, y + (r() < 0.5 ? 1 : -1)] as const : [x + (r() < 0.5 ? 1 : -1), y] as const;
    if (s.get(...next) > 1 && !patch.some(([a, b]) => a === next[0] && b === next[1])) patch.push(next);
  }
  for (const [x, y] of patch) s.set(x, y, 6);
});

// ---------------------------------------------------------------- oak_log_end

/** Two barks, the dark line, two late woods, three early woods. */
const SAWN: Ramp = TONES([176, 145, 95], [[-0.27, 0], [-0.21, 0], [-0.17, 0], [-0.09, 1], [-0.05, 1], [0, 1], [0.045, 0], [0.085, 0]]);

const sixth = (v: number): number => v * v * v * v * v * v;

/** Sawn oak: uneven rings round a heart that is off centre, with drying cracks and a rim of bark. */
const oakLogEnd = drawn(SAWN, (s) => {
  const r = STREAM(s.own), middle = LAST / 2;
  const off = 1 + 1.5 * r(), to = 2 * Math.PI * r();
  const heart = [off * COS(to), off * SIN(to)] as const;
  // The rings from the heart outwards, as far as each wood reaches: a year is wood that darkens, then a thin dark line.
  const woods: { readonly reach: number; readonly colour: number }[] = [{ reach: 1.1, colour: 2 }];
  for (let from = 1.1; from < 14;) {
    const year = 2.3 * (0.8 + 0.4 * r()), early = from < 5 ? 6 : 7;
    woods.push({ reach: from + year / 2, colour: early }, { reach: from + year - 0.9, colour: early - 1 });
    from += year;
    woods.push({ reach: from, colour: r() < 0.6 ? 3 : 4 });
  }
  // Drying cracks part the disc in three. The first leaves the heart; the others come in from the rim, where they gape.
  const first = 2 * Math.PI * r();
  const cracks = [0, 1, 2].map((k) => {
    const angle = first + (k + 0.5 * (r() - 0.5)) * 2 * Math.PI / 3, tip = k === 0 ? 7 : 8 + 2 * r();
    return { cos: COS(angle), sin: SIN(angle), tip, inner: k === 0 };
  });
  s.each((x, y) => {
    const a = x - middle, b = y - middle, squarish = sixth(a) + sixth(b);
    // The bark is thicker at some places than at others.
    const thick = 0.6 * Math.max(0, NOISE(x, y, 10, 10, s.shared));
    if (squarish > sixth(14.7 - thick)) return NOISE(x, y, 16, 16, s.shared + 1) < 0 ? 0 : 1;
    if (squarish > sixth(13.6 - thick)) return 2;
    const u = a - heart[0], v = b - heart[1];
    for (const { cos, sin, tip, inner } of cracks) {
      const along = u * cos + v * sin, open = inner ? tip - along : along - tip;
      if (along >= 0 && open >= 0 && Math.abs(v * cos - u * sin) < Math.min(0.75, 0.4 + 0.1 * open)) return 2;
    }
    // The first rings are round and lie about the heart; each later one is squarer and nearer the disc's middle.
    const uneven = 0.07 * NOISE(x, y, 5, 5, s.own);
    for (const { reach, colour } of woods) {
      const out = Math.min(1, reach / 13.6), squarer = out * out, size = reach * (1 + uneven);
      const p = (a - heart[0] * (1 - squarer)) / size, q = (b - heart[1] * (1 - squarer)) / size;
      if ((1 - squarer) * (square(p) + square(q)) + squarer * (sixth(p) + sixth(q)) <= 1) return colour;
    }
    return 6;
  });
});

// ---------------------------------------------------------------- bricks

/** Three mortars, four tones of brick, three of a brick that burnt. */
const FIRED: Ramp = [
  ...TONES([184, 158, 138], [[0, 0], [0.07, 0], [-0.09, 0]]),
  ...TONES([170, 74, 58], [[-0.06, 0], [-0.02, 0], [0.025, 0], [0.075, 1]]),
  ...TONES([142, 60, 50], [[-0.03, 0], [0, 0], [0.03, 0]]),
];

/**
 * The tones of each variant's own bricks: the short one of the second course, the long one of the third, the short one of
 * the last. One brick in all of them is burnt (8), and not by much: a very dark one in the same places drew a grid.
 */
const OWN_BRICKS = [[8, 5, 5], [4, 5, 4], [5, 4, 5]] as const;

/** Hand-made bricks, a long one and a short one by turns; the short ones that cross into the next tile took more fire. */
const bricks = drawn(FIRED, (s) => {
  // Sandy mortar everywhere, then the bricks on it.
  s.each((x, y) => {
    const sand = NOISE(x, y, 16, 16, s.shared);
    return sand < -0.4 ? 2 : sand < 0.35 ? 0 : 1;
  });
  for (let course = 0; course < 4; course++) for (const long of [true, false]) {
    const top = 8 * course - 3, left = (course % 2 === 0 ? 6 : 22) + (long ? 0 : 20), wide = long ? 19 : 11;
    // A brick that crosses the tile's edge is the same in every variant.
    const shared = course === 0 || (left < SIDE && left + wide > SIDE);
    const r = STREAM((shared ? s.shared : s.own) + 2 * course + (long ? 1 : 2));
    const tone = shared ? (long ? 5 : 4) : OWN_BRICKS[s.variant]![course - 1]!;
    const at = (u: number, v: number): readonly [x: number, y: number] => [left + u, top + v];
    for (let u = 0; u < wide; u++) for (let v = 0; v < 7; v++) {
      const corner = (u === 0 || u === wide - 1) && (v === 0 || v === 6);
      if (!corner || r() >= 0.45) s.set(...at(u, v), tone);
    }
    // The clay was pressed into its mould by hand: flat dabs that took the fire a little more or less.
    for (let k = long ? 6 : 4; k > 0; k--) {
      const from = Math.floor(wide * r()) - 2, row = Math.floor(6 * r()), length = 4 + Math.floor(5 * r()), high = 2 + Math.floor(2 * r());
      const dab = tone + (k % 2 === 0 ? 1 : -1);
      for (let v = row; v < Math.min(7, row + high); v++) for (let u = Math.max(0, from + v - row); u < Math.min(wide, from + length); u++) {
        if (s.get(...at(u, v)) > 2) s.set(...at(u, v), dab);
      }
    }
  }
});

// ---------------------------------------------------------------- glass

/** The corners where light meets shade, the frame in the light and in the shade, the glints. */
const PANE: Ramp = [[180, 216, 221], [214, 238, 240], [136, 181, 191], [226, 244, 245]];
/** Each variant's glints: the upper end, from which it runs down to the left, and the length. */
const GLINTS = [[[21, 5, 8], [22, 8, 5]], [[12, 16, 7], [25, 9, 6]], [[14, 6, 5], [16, 7, 8]]] as const;

/** A pane in a frame one pixel wide, with one or two short slanted glints. */
const glass = drawn(PANE, (s) => {
  // The light falls from the upper left: the frame is lit above and on the left, and dark below and on the right. It is
  // the same in every variant.
  s.each((x, y) => (EDGE(x, y) > 0 ? undefined : x + y === LAST ? 0 : x + y < LAST ? 1 : 2));
  // A touch of putty in the two corners where both sides are lit, or both dark.
  for (const [x, y, v] of [[1, 1, 1], [2, 1, 0], [1, 2, 0]] as const) {
    s.set(x, y, v);
    s.set(LAST - x, LAST - y, v === 1 ? 2 : 0);
  }
  for (const [x, y, length] of GLINTS[s.variant]!) for (let i = 0; i < length; i++) s.set(x - i, y + i, 3);
});

// ---------------------------------------------------------------- ladder

/** Four woods from the shade to the light, the deep shade, and the cord in the light and in the shade. */
const HEWN: Ramp = [[114, 83, 40], [147, 112, 57], [172, 135, 73], [196, 158, 92], [80, 57, 29], [206, 184, 136], [158, 134, 92]];
/** The left column of each rail, and the top row of each rung. */
const RAILS = [5, 23] as const, RUNGS = [2, 10, 18, 26] as const;
/** The first and the last column of a rung: further out it would show on the plate's narrow sides. */
const RUNG_FROM = 4, RUNG_TO = 27;

/** Two hewn rails and four round rungs that pass over them, each tied with a turn of cord. */
const ladder = drawn(HEWN, (s) => {
  const r = STREAM(s.own);
  for (const left of RAILS) {
    // The axe left flat facets, one below the other all the way round the tile, each cut a little aslant.
    let tone = 1;
    for (let from = 0; from < SIDE;) {
      const long = 4 + Math.floor(4 * r()), to = SIDE - from - long < 4 ? SIDE : from + long;
      for (let y = from; y < to; y++) {
        s.set(left, y, 2 + (tone & 1));
        s.set(left + 1, y, tone);
        s.set(left + 2, y + 1, tone);
        s.set(left + 3, y, 4);
      }
      tone = tone === 1 ? (r() < 0.5 ? 0 : 2) : 1;
      from = to;
    }
  }
  RUNGS.forEach((top, k) => {
    // Round wood: lit above, dark below, and a shadow where it lies on a rail.
    for (let x = RUNG_FROM; x <= RUNG_TO; x++) {
      s.set(x, top, 3);
      s.set(x, top + 1, 1);
      s.set(x, top + 2, 0);
      if (s.get(x, top + 3) !== HOLE) s.set(x, top + 3, 4);
    }
    // The ends turn away from the light; feet have worn the middle here and there.
    s.set(RUNG_FROM, top, 2);
    s.set(RUNG_TO, top, 1);
    s.set(RUNG_TO, top + 1, 0);
    for (const [row, tone] of [[0, 2], [1, 2], [1, 0]] as const) {
      const from = 10 + Math.floor(8 * r()), long = 2 + Math.floor(4 * r());
      for (let i = 0; i < long; i++) s.set(from + i, top + row, tone);
    }
    // The cord goes over the rung aslant, by turns to the left and to the right.
    RAILS.forEach((left, side) => {
      for (let i = 0; i < 5; i++) {
        const across = i >> 1, x = left + ((k + side) % 2 === 0 ? across : 2 - across);
        s.set(x, top - 1 + i, i < 3 ? 5 : 6);
        s.set(x + 1, top - 1 + i, i < 2 ? 5 : 6);
      }
    });
  });
});

// ---------------------------------------------------------------- torch, wall_torch, torch_top

/**
 * The torch of the approved sketch, pixel by pixel (ruling R22: the user chose this very drawing, which is our own): the
 * flame, the rag, the stick.
 */
const TORCH_DRAWING = [
  '..r...', '..or..', '.ryo..', '.oyor.', 'royyo.', 'oywyor', 'oywwyo', 'rywwyr', 'ggyygo',
  'ccgckk', 'kcckkk', 'ccckck',
  '.eabd.', '.eaab.', '.eabd.', '.eabb.', '.aabd.', '.eabd.', '.eaab.', '.eabd.', '.aabd.',
] as const;
/** Its colours: four of the flame from white to red, the glow on the rag, two of the rag, four woods from light to shade. */
const TORCH_LETTERS = 'wyorgckeabd';
/** The sketch's, with its lights a little lower and its darks a little higher: its mean in linear light left the target's bound. */
const TORCH_COLOURS: Ramp = [
  [255, 250, 214], [248, 218, 108], [242, 166, 52], [212, 101, 30], [248, 194, 80],
  [98, 79, 66], [68, 54, 48],
  [176, 122, 62], [142, 96, 46], [112, 73, 37], [84, 55, 32],
];
/** The drawing's first column and row on the tile, and its width. */
const TORCH_X = 13, TORCH_Y = 11, TORCH_WIDE = 6;

/**
 * The three torch tiles are not settled: `settle` puts the mean in sRGB on the target, and then the mean in linear light,
 * far above it on a tile half dark and half bright, leaves its bound of 12. Their targets lie between the two means.
 */
const unsettled = (ramp: Ramp, draw: (x: number, y: number) => number): Uint8Array[] => {
  const px = new Uint8Array(SIDE * SIDE);
  for (let y = 0; y < SIDE; y++) for (let x = 0; x < SIDE; x++) px[y * SIDE + x] = draw(x, y);
  return [RGBA(px, ramp, () => 255)];
};

/** The torch's palette index at a pixel of its tile. */
const torchAt = (x: number, y: number): number => {
  const letter = TORCH_DRAWING[y - TORCH_Y]?.[x - TORCH_X] ?? '.';
  return letter === '.' ? HOLE : TORCH_LETTERS.indexOf(letter);
};

/** A split stick, a rag soaked in pitch tied round its head, and a flame that leans. */
const torch: Painter = () => unsettled(TORCH_COLOURS, torchAt);

/**
 * Where a column or a row lies across a torch, 0 … 5, at the three places where a face can cut it: in the middle of the
 * block, and against a wall on either side, centred on pixels 2, 16 and 30; the outer two lose the column that lies
 * inside the wall. 6 and more is beside the torch.
 */
const placeOf = (k: number): number => (k + 1) % 14;
/** How much higher a wall torch hangs than a torch stands, in pixels. */
const HANGS = 8;

/** The same torch, held by the wall. */
const wallTorch: Painter = () => unsettled(TORCH_COLOURS, (x, y) =>
  (placeOf(x) < TORCH_WIDE ? torchAt(TORCH_X + placeOf(x), y + HANGS) : HOLE));

/** Two smouldering rags, then the flame's edge, its body and its heart. */
const EMBER: Ramp = [[140, 96, 60], [116, 80, 52], [244, 170, 64], [252, 214, 104], [255, 240, 170]];

/** The burning head seen from above. */
const torchTop: Painter = () => unsettled(EMBER, (x, y) => {
  const i = placeOf(x), j = placeOf(y), last = TORCH_WIDE - 1;
  if (i > last || j > last) return HOLE;
  if (i === 0 || i === last || j === 0 || j === last) return (i + j) % 2;
  const inner = (k: number): boolean => k === 2 || k === 3;
  return inner(i) && inner(j) ? 4 : !inner(i) && !inner(j) ? 2 : 3;
});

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
  glass,
  ladder,
  oak_log_end: oakLogEnd,
  torch,
  wall_torch: wallTorch,
  torch_top: torchTop,
};
