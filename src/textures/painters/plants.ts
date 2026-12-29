/** The painters of what has holes, leaves and plants (SP8a spec §4.4, §4.6). */
import { detCos, detSin } from '../../core/detMath';
import type { FlatColor } from '../flatColors';
import { drawn } from './core/drawn';
import { sites } from './core/marks';
import { stream } from './core/noise';
import { CLEAR, type Ramp } from './core/palette';
import { edgeDistance, N, type Sheet } from './core/sheet';
import type { Painter } from './core/standIn';

const COS = detCos;
const SIN = detSin;
const SITES = sites;
const STREAM = stream;
const EDGE = edgeDistance;
const SIDE = N;
const LAST = SIDE - 1;
const DRAWN = drawn;
const HOLE = CLEAR;

// ---------------------------------------------------------------- oak leaves

/** The deep shade, then vein, dark half and light half of the three depths, and the nearest leaves' gleam. */
const FOLIAGE: Ramp = [
  [32, 66, 26],
  [42, 82, 32], [48, 92, 33], [56, 102, 35],
  [54, 98, 32], [66, 116, 37], [78, 132, 41],
  [74, 120, 38], [92, 148, 47], [108, 168, 54], [126, 186, 66],
];
const SHADE = 0;
/** Where each depth's three tones begin in the ramp, the furthest first. */
const TONES = [1, 4, 7] as const;
const GLEAM = 10;
/** The distance between the places of each depth: closer along the edge, so the sky shows further in, where each variant has its own. */
const EDGE_GAPS = [4.6, 7, 8.4] as const;
const INNER_GAPS = [8.4, 7.6, 8.4] as const;

/** Half the width of a leaf, pixel by pixel from its stalk: the lobes are its bulges. Two grown leaves and a young one. */
const LOBES = [
  [0.4, 0.4, 1.6, 2.7, 1.6, 3.4, 3.6, 2.2, 3.0, 2.3, 1.0],
  [0.4, 1.7, 2.6, 1.5, 3.1, 3.3, 2.0, 2.4, 1.0],
  [0.4, 1.8, 1.2, 2.7, 2.6, 1.5, 0.7],
] as const;
const YOUNG = 2;

/** A pixel of a leaf and its part: 0 the vein, 1 the half in the shade, 2 the one in the light, from the upper left. */
type LeafPixel = readonly [x: number, y: number, part: number];

/** The leaf that grows from (x, y) at `angle`. */
function leafAt(x: number, y: number, angle: number, lobes: readonly number[]): readonly LeafPixel[] {
  const cos = COS(angle), sin = SIN(angle);
  const lit = 0.6 * sin - 0.8 * cos > 0 ? 1 : -1;
  const reach = lobes.length + 1;
  const out: LeafPixel[] = [];
  for (let b = Math.floor(y) - reach; b <= y + reach; b++) for (let a = Math.floor(x) - reach; a <= x + reach; a++) {
    const along = Math.round((a - x) * cos + (b - y) * sin), across = (b - y) * cos - (a - x) * sin;
    const half = lobes[along];
    if (half === undefined || Math.abs(across) > half) continue;
    out.push([a, b, Math.abs(across) <= 0.5 && along < lobes.length - 2 ? 0 : across * lit > 0 ? 2 : 1]);
  }
  return out;
}

/**
 * The crown of an oak from close by: small lobed leaves in overlapping sprays, the nearest catching the light, the ones
 * behind in shade, and gaps where the sky shows through.
 */
const oakLeaves = DRAWN(FOLIAGE, (s) => {
  /** Lays a leaf over what is there; what it covers grows darker below it and to its right. */
  const lay = (leaf: readonly LeafPixel[], depth: number, r: () => number): void => {
    const own = new Set(leaf.map(([a, b]) => (b & LAST) * SIDE + (a & LAST)));
    for (const [a, b] of leaf) for (const [i, j] of [[1, 0], [0, 1], [1, 1]] as const) {
      const below = s.get(a + i, b + j);
      if (below === HOLE || own.has((b + j & LAST) * SIDE + (a + i & LAST))) continue;
      s.set(a + i, b + j, below < TONES[1] ? SHADE : below < TONES[2] ? TONES[0] : TONES[1]);
    }
    for (const [a, b, part] of leaf) s.set(a, b, depth === 2 && part === 2 && r() < 0.15 ? GLEAM : TONES[depth]! + part);
  };
  for (let depth = 0; depth < 3; depth++) {
    for (const shared of [false, true]) for (const at of SITES(s, { gap: (shared ? EDGE_GAPS : INNER_GAPS)[depth]!, band: 2.6, turned: false, salt: depth })) {
      if (at.shared !== shared) continue;
      const r = STREAM(at.seed);
      // Two leaves of a spray fan out from one twig, most of them hanging; one alone at the edge, where all variants meet.
      const heading = Math.PI / 2 + 3.6 * (r() - 0.5);
      for (const side of shared ? [0] : [-1, 1]) {
        for (let tries = 0; tries < 6; tries++) {
          const angle = heading + side * (0.5 + 0.4 * r()) + tries * (r() - 0.5);
          const lobes = LOBES[tries > 3 ? YOUNG : Math.floor(LOBES.length * r())]!;
          const back = shared ? 0.5 * lobes.length : 2;
          const leaf = leafAt(at.x - back * COS(angle), at.y - back * SIN(angle), angle, lobes);
          // Only the leaves that all variants share may reach the edge.
          if (!shared && leaf.some(([a, b]) => EDGE(a, b) < 2)) continue;
          lay(leaf, depth, r);
          break;
        }
      }
    }
  }
  // A gap of one or two pixels would only sparkle: it closes, but on the edge, where all variants meet.
  const gapsBy = (x: number, y: number): [number, number][] =>
    ([[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]] as [number, number][]).filter(([a, b]) => s.get(a, b) === HOLE);
  s.each((x, y) => {
    if (s.get(x, y) !== HOLE || EDGE(x, y) === 0) return undefined;
    const by = gapsBy(x, y);
    if (by.length > 1 || by.some(([a, b]) => EDGE(a, b) === 0 || gapsBy(a, b).length > 1)) return undefined;
    for (const [a, b] of by) s.set(a, b, SHADE);
    return SHADE;
  });
});

// ---------------------------------------------------------------- the crossed plants

/** What sets a pixel of a plant's sheet: beyond the sheet there is nothing to draw on, and nothing wraps. */
type Pen = (x: number, y: number, v: number) => void;
const penOf = (s: Sheet): Pen => (x, y, v) => {
  const a = Math.floor(x), b = Math.floor(y);
  if (a >= 0 && a < SIDE && b >= 0 && b < SIDE) s.set(a, b, v);
};
/** The ground: a stalk's foot stands on the sheet's last row. */
const GROUND = SIDE - 0.1;

/** A point of a line that grows, the way it heads there (0 is up, positive to the right) and its place `t`, 0 … 1. */
interface Point { readonly x: number; readonly y: number; readonly heading: number; readonly t: number }

/** A line that grows `length` pixels from (x, y), half a pixel a point, and bends `bend` radians on its way, most near its tip. */
function grow(x: number, y: number, heading: number, length: number, bend: number): readonly Point[] {
  const steps = Math.round(2 * length);
  const line: Point[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    line.push({ x, y, heading, t });
    x += 0.5 * SIN(heading);
    y -= 0.5 * COS(heading);
    heading += 2 * t * bend / steps;
  }
  return line;
}

/** Lays a drawing in letters with its upper left corner at (x, y); `flip` mirrors it. */
function letters(pen: Pen, x: number, y: number, rows: readonly string[], tones: Readonly<Record<string, number>>, flip = false): void {
  rows.forEach((row, j) => [...row].forEach((c, i) => {
    if (c !== '.') pen(x + (flip ? row.length - 1 - i : i), y + j, tones[c]!);
  }));
}

// ---------------------------------------------------------------- short grass

/** From the shade at the foot to the lightest blade, then the two tones of a seed head. */
const MEADOW_GRASS: Ramp = [
  [26, 58, 12], [40, 82, 18], [58, 108, 26], [80, 142, 38], [102, 172, 52], [126, 198, 70],
  [140, 170, 80], [180, 204, 118],
];
const GRAIN = 6;

/** A blade: `tone` is its right half's, in the shade; the left one catches the light, and below row `dark` the tuft shades it. */
function blade(pen: Pen, line: readonly Point[], width: number, tone: number, dark: number): void {
  for (const { x, y, heading, t } of line) {
    const half = 0.5 * width * (1 - t * t);
    const nx = COS(heading), ny = SIN(heading);
    for (let q = -half; q <= half; q += 0.5) {
      pen(x + q * nx, y + q * ny, y > dark ? tone - 1 : q < 0 || half < 0.5 && t > 0.6 ? tone + 1 : tone);
    }
  }
}

/** A tuft of meadow grass: long arching blades behind, short bright ones in front, and a seed head or two. */
const shortGrass = DRAWN(MEADOW_GRASS, (s) => {
  const r = STREAM(s.own);
  const pen = penOf(s);
  const tuft = (count: number, spread: number, lo: number, hi: number, width: number, tone: number): void => {
    for (let i = 0; i < count; i++) {
      // Its place across the tuft, −1 … 1: the outer blades are shorter and lean out.
      const u = (2 * i + 0.4 + 1.2 * r()) / count - 1;
      const line = grow(16 + spread * u, GROUND, 0.32 * u + 0.24 * (r() - 0.5), (lo + (hi - lo) * r()) * (1 - 0.38 * u * u), 0.7 * u + 0.5 * (r() - 0.5));
      blade(pen, line, width, tone, 28 + 3 * r());
    }
  };
  tuft(7, 8, 20, 26, 1.6, 1);
  // The seed heads stand over the blades: a thin stalk, and grains by turns on either side of its end.
  for (let i = 0; i <= s.variant % 2; i++) {
    const side = (s.variant + i) % 2 === 0 ? 1 : -1;
    const straw = grow(16 + side * (2 + 2 * r()), GROUND, side * (0.1 + 0.08 * r()), 24.5 - 3 * i + r(), side * 0.35);
    straw.forEach(({ x, y, t }, k) => {
      pen(x, y, t < 0.7 ? 2 : GRAIN);
      if (t >= 0.7 && t < 0.97 && k % 3 === 0) pen(x + (k % 2 === 0 ? 1 : -1), y, GRAIN + 1);
    });
  }
  tuft(8, 10, 13, 19, 2, 2);
  tuft(6, 10.5, 6, 13, 2, 3);
});

// ---------------------------------------------------------------- fern

/** The shaded rib, then dark and light leaflet of the fronds behind, at the sides and in front, and the curled one's. */
const BRACKEN: Ramp = [
  [30, 66, 14],
  [40, 82, 18], [52, 100, 22],
  [54, 104, 24], [72, 130, 32],
  [70, 126, 30], [96, 160, 44],
  [84, 138, 40], [122, 178, 62],
];

/** The rolled tip of a frond that opens to the left. */
const CROZIER = [
  '..bbb.',
  '.b...a',
  'b..b.a',
  'b.ab.a',
  '.b...a',
  '..bb.a',
];

/** Fronds that arch out of one crown, a rib with paired leaflets that shorten towards the tip, one still curled. */
const fern = DRAWN(BRACKEN, (s) => {
  const r = STREAM(s.own);
  const pen = penOf(s);
  const jitter = (by: number): number => by * (2 * r() - 1);
  /** A frond in the two tones from `tone` on: the leaflets on its upper side take the light. */
  const frond = (x: number, heading: number, length: number, bend: number, reach: number, tone: number): void => {
    const rib = grow(x, GROUND, heading, length, bend);
    rib.forEach((p, k) => {
      if (k < 7 || k % 5 !== 2) return;
      const long = reach * Math.min(1, 0.45 + 2.2 * p.t) * (1 - 0.82 * p.t * p.t);
      for (const side of [-1, 1]) {
        const away = p.heading + side * 1.05;
        const lit = side * p.heading <= 0.1 ? 1 : 0;
        for (let d = 1; d <= long; d += 0.5) {
          pen(p.x + d * SIN(away), p.y - d * COS(away) + 0.03 * d * d, tone + (d > 0.4 * long ? lit : 0));
        }
      }
    });
    for (const p of rib) pen(p.x, p.y, p.t > 0.8 ? tone : tone === 5 ? 3 : 0);
  };
  const turn = s.variant === 1 ? -1 : 1;
  frond(15, -0.42 + jitter(0.08), 22 + jitter(2), -0.5, 4.6, 1);
  frond(17, 0.42 + jitter(0.08), 22 + jitter(2), 0.5, 4.6, 1);
  frond(15, -0.95 + jitter(0.12), 14.5 + jitter(1.5), -0.5, 3.8, 3);
  frond(17, 0.95 + jitter(0.12), 14.5 + jitter(1.5), 0.5, 3.8, 3);
  frond(16, turn * 0.09 + jitter(0.07), 25 + jitter(1), turn * 0.35, 5.4, 5);
  // The young one, rolled up like a watch spring, in the clear between two grown ones.
  const young = grow(16 - turn, GROUND, -turn * 0.2, 19, -turn * (0.1 + 0.1 * r()));
  for (const p of young) pen(p.x, p.y, 7);
  const top = young[young.length - 1]!;
  letters(pen, Math.floor(top.x) - (turn > 0 ? 5 : 0), Math.floor(top.y) - 4, CROZIER, { a: 7, b: 8 }, turn < 0);
});

// ---------------------------------------------------------------- the two flowers

/**
 * How far a flower's mean stands off its target. Less red: bright petals among green leaves weigh more in linear light,
 * so at the target itself the flower would turn too red from afar. More green and less blue: fresh leaves, not dusty ones.
 * Measure after any retouch: in linear light the third dandelion's red stands 11.6 off and its blue 11.7, where the
 * bound is 12.
 */
const FLOWER_LEAN: FlatColor = [-8, 4, -6.5];

/** A stalk two pixels wide, the left one in the light, from its foot at `x` up to (`tx`, `ty`); gives its left column by row. */
function stalk(pen: Pen, x: number, tx: number, ty: number, light: number, dark: number): (y: number) => number {
  const at = (y: number): number => {
    const t = (LAST - y) / (LAST - ty);
    return Math.round(x + (tx - x) * t * (0.55 + 0.45 * t));
  };
  for (let y = ty; y <= LAST; y++) {
    pen(at(y), y, light);
    pen(at(y) + 1, y, dark);
  }
  return at;
}

/**
 * The pen of a flower's leaves, which stand behind what is drawn. The petals' colour and the leaves' green are far apart,
 * so the leaves grow only until the greens (palette indices up to `green`) have `share` pixels for each one of the
 * petals' (up to `petal`): then the variants, whose flowers differ, keep one mean colour. A seed clock's tones, over
 * `petal`, are not counted: the third dandelion asks for a larger `share` instead.
 */
function leafPen(s: Sheet, green: number, petal: number, share: number): Pen {
  let left = 0;
  for (const v of s.px) if (v <= petal) left += v > green ? share : -1;
  const pen = penOf(s);
  return (x, y, v) => {
    const a = Math.floor(x), b = Math.floor(y);
    if (left < 1 || a < 0 || a >= SIDE || b < 0 || b >= SIDE || s.get(a, b) !== HOLE) return;
    pen(a, b, v);
    left--;
  };
}

/** The leaves' four greens from the shade up, the pale hollow stalk's two, the rays' four, the seed clock's four. */
const DANDELION: Ramp = [
  [62, 100, 36], [80, 126, 44], [96, 146, 50], [116, 166, 62],
  [100, 128, 58], [134, 164, 88],
  [196, 126, 26], [232, 172, 30], [246, 208, 48], [255, 236, 128],
  [112, 90, 58], [150, 145, 118], [216, 210, 170], [255, 252, 234],
];
const SUN = { b: 6, o: 7, y: 8, w: 9, g: 1, h: 2 };
/** An open head from the side: narrow rays that fan out of the green cup, the outer and lower ones in the shade. */
const HEAD = [
  '...w.y.w...',
  '.y.yw.yw.o.',
  '..ywyywyyo.',
  'wyywyywyyoy',
  '.yywyywyoy.',
  'yyoyyoyyoyo',
  '.oyoyyoyoo.',
  '..oyoyoob.b',
  '...obobb...',
  '...hhghg...',
  '....hgg....',
];
/** A smaller one that opens, its rays still upright. */
const OPENING = [
  '.y.w.',
  'wywyo',
  'oyyoy',
  '.oyo.',
  '.hhg.',
  '..hg.',
];
/** A closed one, only the tips of the rays out of its green scales. */
const CLOSED = [
  '.y.w.',
  '.wyo.',
  '.yyo.',
  'hhhgg',
  'hhghg',
  '.hhg.',
];
/** A smaller open head, more in the shade, beside the seed clock. */
const LESSER = [
  '...y.w.y...',
  '.y.yyoyy.o.',
  '..yyoywyo..',
  '.oyyoyoyoo.',
  'yoywoyyoyoo',
  '.oyoyyoyoo.',
  '..ooyoyoo..',
  '...obobb...',
  '...hhghg...',
  '....hgg....',
];
/** Gone to seed, the clock of the approved sketch (the user's choice): white tufts round the brown seeds at its heart. */
const CLOCK = [
  '...w.w.w...',
  '.w.lw.lw.w.',
  '...lwlwl...',
  'w.wlmlmlw.w',
  '..lmmkmml..',
  'w.lmkkkml.w',
  '..lmmkmml..',
  '.w.lmlml.w.',
  '...l.g.l...',
  '.....h.....',
];
const FLUFF = { k: 10, m: 11, l: 12, w: 13, g: 1, h: 2 };

/** Half a toothed leaf's width along its rib: teeth that point back to the root, wider towards the blunt tip. */
const TEETH = [0.6, 0.6, 2, 0.6, 0.8, 2.8, 0.7, 1, 3.2, 0.8, 1.2, 2.8, 1.6, 0.7];

/** A leaf of the rosette from column `x`, just over the ground: it rises, bows over and lies down with its tip. */
function toothed(pen: Pen, x: number, heading: number, length: number, bend: number, tone: number): void {
  for (const p of grow(x, GROUND - 1.9, heading, length, bend)) {
    const half = TEETH[Math.min(TEETH.length - 1, Math.floor(p.t * TEETH.length))]! * (length / 14);
    const nx = COS(p.heading), ny = SIN(p.heading);
    const upper = p.heading > 0 ? -1 : 1;
    for (let q = -half; q <= half; q += 0.5) {
      const side = q * upper;
      pen(p.x + q * nx, p.y + q * ny, side > 0.6 ? tone + 1 : side < -0.6 ? tone - 1 : tone);
    }
  }
}

/** The rosette's pairs of leaves: the lit one in front first, then those behind it, which show where nothing is drawn yet. */
const ROSETTE = [[1.1, 12.8, 0.8, 2], [0.75, 14, 0.7, 1], [0.4, 13, 0.7, 1]] as const;
/** One pair more, for the plant with the seed clock: its white weighs so much that it takes more green to stay in the tile rules. */
const FULLER = [...ROSETTE, [0.9, 14, 0.8, 1]] as const;

/**
 * A flat rosette of toothed leaves, a hollow leafless stalk, and a head of many narrow rays; the third plant's second
 * head has gone to seed. Its mean stands apart from the others' (spec §2.4 rule 3), so the first two settle the ramp.
 */
const dandelion = DRAWN(DANDELION, (s) => {
  const pen = penOf(s);
  const [big, small] = ([[[12, 3], [23, 13]], [[19, 1], [7, 12]], [[10, 8], [23, 4]]] as const)[s.variant]!;
  const flip = s.variant === 1;
  const seeds = s.variant === 2;
  const second = seeds ? CLOCK : flip ? OPENING : CLOSED;
  stalk(pen, flip ? 14 : 17, small[0], small[1] + second.length, 5, 4);
  letters(pen, small[0] - (second[0]!.length >> 1), small[1], second, seeds ? FLUFF : SUN, flip);
  const head = seeds ? LESSER : HEAD;
  stalk(pen, flip ? 16 : 15, big[0], big[1] + head.length, 5, 4);
  letters(pen, big[0] - (head[0]!.length >> 1), big[1], head, SUN, flip);
  const r = STREAM(s.own);
  const leaves = leafPen(s, 5, 9, seeds ? 5 : 3.5);
  for (const [heading, length, bend, tone] of seeds ? FULLER : ROSETTE) {
    for (const side of [-1, 1]) toothed(leaves, 16 + side, side * (heading + 0.16 * (r() - 0.5)), length + r(), side * bend, tone);
  }
}, { lean: FLOWER_LEAN, settledBy: 2 });

/** The leaves' four greens from the shade up, the petals' three, the blotch at their foot, the heart and its pale lid. */
const POPPY_RAMP: Ramp = [
  [48, 78, 32], [66, 104, 40], [84, 128, 50], [104, 150, 66],
  [150, 30, 32], [192, 46, 38], [218, 84, 62],
  [104, 20, 32], [44, 26, 36], [126, 142, 82],
];
const RED = { g: 1, h: 2, d: 4, r: 5, l: 6, x: 7, k: 8, p: 9 };
/** An open flower from a little above: two petals behind, two in front that lap over them, their rims crumpled. */
const OPEN = [
  '.....rllr......',
  '...rrllrrdrr...',
  '..rllrrrrdrrrr.',
  '.rllrrdrrdrrrrd',
  '.rlrrdxxxxdrrrd',
  'rllrdxkpkkxdrrd',
  'rlrrrxkkppkxrrd',
  'rrrddxkpkkxrrdd',
  '.rrllrdxxddllr.',
  '..rlllrrdrlrrd.',
  '...rrrrrdrrrd..',
  '.....ddr.ddd...',
];
/** One from the side, still half shut: a cup of two petals. */
const CUP = [
  '..rr.rr..',
  '.rllrlrr.',
  'rllrdlrrd',
  'rlrrdrrrd',
  '.rrdrrdd.',
  '..dxxdd..',
  '...hhg...',
];
/** A bud that nods on its bent stalk, its two scales split over the red. */
const NODDING = [
  '.hhg..',
  'h..hg.',
  '..hhgg',
  '..hrgg',
  '..hrdg',
  '..hrdg',
  '...rd.',
];

/** A leaf cut into slips: a thin rib with narrow lobes on both sides, that point ahead. */
function slips(pen: Pen, x: number, heading: number, length: number, bend: number, tone: number): void {
  const rib = grow(x, GROUND, heading, length, bend);
  rib.forEach((p, k) => {
    pen(p.x, p.y, tone);
    if (k % 5 !== 4 || p.t > 0.92) return;
    for (const side of [-1, 1]) {
      const away = p.heading + 0.75 * side;
      const long = 3.6 * (1 - 0.6 * p.t);
      for (let d = 1; d <= long; d += 0.5) pen(p.x + d * SIN(away), p.y - d * COS(away), side * p.heading < 0 ? tone + 1 : tone - 1);
    }
  });
}

/** Four papery petals round a dark heart on a thin hairy stalk, a nodding bud, leaves cut into slips. */
const poppy = DRAWN(POPPY_RAMP, (s) => {
  const pen = penOf(s);
  const r = STREAM(s.own);
  const flip = s.variant === 1;
  const [big, small] = ([[[12, 2], [24, 14]], [[19, 1], [7, 12]], [[10, 6], [24, 5]]] as const)[s.variant]!;
  const hairy = (x: number, tx: number, ty: number): void => {
    const at = stalk(pen, x, tx, ty, 2, 1);
    for (let y = ty + 2; y < 27; y += 3) pen(at(y) + (y % 2 === 0 ? -1 : 2), y, y % 2 === 0 ? 2 : 1);
  };
  if (s.variant === 2) {
    hairy(17, small[0], small[1] + CUP.length);
    letters(pen, small[0] - 4, small[1], CUP, RED);
  } else {
    hairy(flip ? 14 : 17, small[0] - (flip ? 0 : 1), small[1] + 1);
    letters(pen, small[0] - (flip ? 5 : 0), small[1] - 1, NODDING, RED, flip);
  }
  hairy(flip ? 16 : 15, big[0], big[1] + OPEN.length);
  letters(pen, big[0] - 7, big[1], OPEN, RED, flip);
  const leaves = leafPen(s, 3, 6, 1.45);
  for (const [heading, length, bend, tone] of [[1.2, 13, 0.3, 2], [0.75, 13, 0.5, 1], [0.4, 9, 0.5, 1]] as const) {
    for (const side of [-1, 1]) slips(leaves, 16 + side, side * (heading + 0.2 * (r() - 0.5)), length + r(), side * bend, tone);
  }
}, { lean: FLOWER_LEAN });

export type PlantTile = 'oak_leaves' | 'short_grass' | 'fern' | 'dandelion' | 'poppy';

export const PLANTS: Readonly<Record<PlantTile, Painter>> = {
  oak_leaves: oakLeaves,
  short_grass: shortGrass,
  fern,
  dandelion,
  poppy,
};
