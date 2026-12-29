/** The painters of the caves (SP8a spec §2.4, §4.4): brush strokes, flakes and pads, not noise. */
import { detCos, detSin } from '../../core/detMath';
import { TILE_INFO } from '../layers';
import { nearestTwo, sites, stamp, walk, type Site } from './core/marks';
import { stream, tileNoise, unit } from './core/noise';
import { settle, toRgba, type Ramp } from './core/palette';
import { edgeDistance, N, sheet, turnPoint, type Sheet } from './core/sheet';
import type { Painter } from './core/standIn';

const COS = detCos;
const SIN = detSin;
const INFO = TILE_INFO;
const NEAREST_TWO = nearestTwo;
const SITES = sites;
const STAMP = stamp;
const WALK = walk;
const STREAM = stream;
const NOISE = tileNoise;
const UNIT = unit;
const SETTLE = settle;
const TO_RGBA = toRgba;
const EDGE = edgeDistance;
const SIDE = N;
const SHEET = sheet;
const TURN = turnPoint;

export type CaveTile =
  | 'moss_block' | 'abyss_stone' | 'abyss_stone_veined' | 'cracked_abyss_stone' | 'abyss_shale_top' | 'abyss_ash'
  | 'deepslate' | 'abyss_shale';

type Chance = () => number;
type Put = (x: number, y: number, v: number) => void;

const TAU = 6.283185307179586;

/** A painter from a ramp and what draws one variant on its sheet. `drawing` was chosen by eye among those that meet the tile rules. */
function painted(ramp: Ramp, drawing: number, draw: (s: Sheet) => void): Painter {
  return (tile) => {
    const { variants, target } = INFO[tile];
    const drawings = Array.from({ length: variants }, (_, v) => {
      const s = SHEET(tile, v, drawing);
      draw(s);
      return s.px;
    });
    const settled = SETTLE(ramp, drawings, target);
    return drawings.map((px) => TO_RGBA(px, settled));
  };
}

/** From `lo` to `hi`. */
const between = (r: Chance, lo: number, hi: number): number => lo + (hi - lo) * r();
/** The tone at `i`, or the nearest there is. */
const toneAt = (tones: readonly number[], i: number): number => tones[Math.max(0, Math.min(tones.length - 1, i))]!;

// ---------------------------------------------------------------- strokes and flakes

interface Band { readonly x: number; readonly y: number; readonly angle: number; readonly length: number; readonly width: number; readonly bend: number }

/**
 * A curved band centred near (x, y), blunt at both ends. Gives each pixel once, with its place `along` the band, its
 * offset `across` it (positive to the right of the heading, so below when it heads east) and the half width there; the
 * right flank reaches `under` pixels further.
 */
function sweep(b: Band, under: number, put: (x: number, y: number, along: number, across: number, half: number) => void): void {
  const STEP = 0.4;
  const seen = new Map<number, [number, number, number, number, number]>();
  let angle = b.angle - (b.bend * b.length) / 2;
  let x = b.x - (COS(b.angle) * b.length) / 2, y = b.y - (SIN(b.angle) * b.length) / 2;
  for (let along = 0; along <= b.length; along += STEP) {
    const cos = COS(angle), sin = SIN(angle);
    const half = (b.width / 2) * Math.min(1, 0.4 + along / 4, 0.4 + (b.length - along) / 4);
    for (let across = -half; across <= half + under; across += STEP) {
      const a = Math.round(x - sin * across), c = Math.round(y + cos * across), key = 1024 * (c + 256) + a + 256;
      const old = seen.get(key);
      if (old === undefined || Math.abs(across) < Math.abs(old[3])) seen.set(key, [a, c, along, across, half]);
    }
    x += STEP * cos;
    y += STEP * sin;
    angle += STEP * b.bend;
  }
  seen.forEach((p) => put(...p));
}

/** One brush stroke: its bristles run along it, each with its tone and its ragged end; often one flank is lit and the other shaded. */
function stroke(r: Chance, put: Put, b: Band, tones: readonly number[], tone: number, dry: number): void {
  const lanes = Math.ceil(b.width) + 1;
  const ends = Array.from({ length: lanes }, () => 1 - dry * r());
  const shift = Array.from({ length: lanes }, () => (r() < 0.2 ? (r() < 0.5 ? -1 : 1) : 0));
  const lit = r() < 0.5 ? 0 : lanes - 1;
  if (b.width > 2 && r() < 0.35) { shift[lit] = 1; shift[lanes - 1 - lit] = -1; }
  const chips = Math.floor(r() * 65536);
  sweep(b, 0, (x, y, along, across) => {
    const lane = Math.max(0, Math.min(lanes - 1, Math.floor((across / b.width + 0.5) * lanes))), t = along / b.length;
    if (t > ends[lane]! || (t > 0.6 && UNIT(chips, lane, Math.floor(along / 2)) < 0.5 * dry)) return;
    put(x, y, toneAt(tones, tone + shift[lane]!));
  });
}

/** A thin leaf of rock: flat, ink under its lower flank (`tones[0]`), and a paler upper edge that breaks off in runs. */
function flake(r: Chance, put: Put, b: Band, tones: readonly number[], tone: number): void {
  const phase = 8 * r(), run = between(r, 2.5, 5), gap = between(r, 1, 3);
  sweep(b, 0.9, (x, y, along, across, half) => {
    const pale = across < 0.9 - half && along > 0.8 && along < b.length - 1.5 && (along + phase) % (run + gap) < run;
    put(x, y, across > half ? tones[0]! : toneAt(tones, pale ? tone + 1 : tone));
  });
}

/** The marks in three layers, so that the shared ones do not all lie on top: some of the variant's own, the shared, the rest. */
function layers(s: Sheet, list: readonly Site[], draw: (r: Chance, put: Put, at: Site) => void): void {
  const own = list.filter((at) => !at.shared), half = own.length >> 1;
  STAMP(s, [...list.filter((at) => at.shared), ...own.slice(0, half)], draw);
  // What lies over the shared marks stops raggedly before the outer ring.
  STAMP(s, own.slice(half), (r, put, at) => draw(r, (x, y, v) => {
    if (EDGE(Math.round(x), Math.round(y)) >= 1 + 2.5 * UNIT(at.seed, Math.round(x) >> 1, Math.round(y) >> 1)) put(x, y, v);
  }, at));
}

// Deep slate: leaves of rock pressed on a slant, ink blue between them, a dry warm edge here and there.
const deepslate = painted(
  [[37, 35, 56], [52, 53, 72], [66, 69, 86], [81, 85, 97], [98, 102, 108], [84, 77, 82], [98, 92, 91], [117, 112, 105]], 351,
  (s) => {
    s.each(() => 1);
    layers(s, SITES(s, { gap: 3.1, band: 4, turned: false, sx: 1.25 }), (r, put, at) => {
      // What repeats on every block stays in the middle tones; the darker, paler and warm flakes are the variant's own.
      const light = at.shared ? 0.4 * NOISE(at.x, at.y, 4, 4, s.shared) : 1.4 * NOISE(at.x, at.y, 4, 4, s.own);
      const tone = Math.max(1, Math.min(3, Math.round(2.1 + light + between(r, -0.7, 0.7))));
      const angle = -0.52 + 0.22 * NOISE(at.x, at.y, 3, 3, s.shared + 1);
      const b = { x: at.x, y: at.y, angle, length: between(r, 9, 18), width: between(r, 2.4, 4.4), bend: between(r, -0.015, 0.015) };
      if (r() < (at.shared ? 0.12 : 0.32)) flake(r, put, b, [0, 5, 6, 7], Math.min(2, tone));
      else flake(r, put, b, [0, 1, 2, 3, 4], tone);
    });
  },
);

// Mud pressed into thin level leaves that split off at the edge; olive and ochre, ink between the leaves.
const SHALE: Ramp = [[31, 25, 34], [47, 42, 41], [59, 54, 43], [73, 66, 47], [89, 81, 56], [109, 99, 69], [63, 63, 53], [82, 64, 46]];
const abyssShale = painted(SHALE, 387, (s) => {
  s.each(() => 1);
  layers(s, SITES(s, { gap: 2, band: 2.8, turned: false, sx: 2.6 }), (r, put, at) => {
    const light = at.shared ? 0 : NOISE(at.x, at.y, 3, 4, s.own);
    const tone = Math.max(2, Math.min(4, Math.round(2.8 + light + between(r, -0.6, 0.6))));
    const angle = 0.17 * NOISE(at.x, at.y, 3, 3, s.shared + 1) + between(r, -0.04, 0.04);
    const b = { x: at.x, y: at.y, angle, length: between(r, 10, 22), width: between(r, 1.8, 3.6), bend: 0 };
    const family = at.shared ? 1 : r();
    flake(r, put, b, family < 0.2 ? [0, 1, 6, 6, 4, 5] : family < 0.4 ? [0, 1, 7, 7, 4, 5] : [0, 1, 2, 3, 4, 5], tone);
  });
});

// ---------------------------------------------------------------- slabs

interface Slabs {
  /** The slabs' centres as they lie well inside: first the shared ones, a quarter turn apart, then the variant's own. */
  readonly list: readonly Site[];
  /** The same centres as the rim sees them. */
  readonly rim: readonly Site[];
  /** Each pixel's slab, a place in `list`. */
  readonly of: Uint8Array;
  /** How much nearer its slab's centre is than the next one's. */
  readonly split: Float64Array;
}

/** Straight-sided cells. On the rim they are the same in every variant; further in, each variant moves the shared centres by up to `stray` pixels. */
function slabsOf(s: Sheet, gap: number, band: number, stray: number): Slabs {
  const DEEP = 9;
  const places = SITES(s, { gap, band }), r = STREAM(s.own + 17);
  const moves = places.map(() => [between(r, -stray, stray), between(r, -stray, stray)] as const);
  const moved = Array.from({ length: DEEP + 1 }, (_, d) => places.map((at, i): Site =>
    at.shared ? { ...at, x: at.x + (moves[i]![0] * d) / DEEP, y: at.y + (moves[i]![1] * d) / DEEP } : at));
  const of = new Uint8Array(SIDE * SIDE), split = new Float64Array(SIDE * SIDE);
  for (let y = 0; y < SIDE; y++) for (let x = 0; x < SIDE; x++) {
    const [slab, near, second] = NEAREST_TWO(moved[Math.min(DEEP, EDGE(x, y))]!, x, y);
    of[SIDE * y + x] = slab;
    split[SIDE * y + x] = second - near;
  }
  return { list: moved[DEEP]!, rim: places, of, split };
}

// The flat face of one of those leaves, with the outlines of the next ones under it.
const abyssShaleTop = painted(SHALE, 147, (s) => {
  s.each(() => 2);
  /** A plate with four to six straight sides at unequal distances; its outline is thin and broken. */
  const plate = (tone: number, least: number, most: number) => (r: Chance, put: Put, { x, y }: Site): void => {
    const sides = 4 + Math.floor(3 * r()), phase = TAU * r(), grain = Math.floor(r() * 65536), reach = Math.ceil(1.4 * most);
    const walls = Array.from({ length: sides }, (_, i) => {
      const angle = phase + (TAU * (i + between(r, -0.25, 0.25))) / sides;
      return [COS(angle), SIN(angle), between(r, least, most), r()] as const;
    });
    for (let dy = -reach; dy <= reach; dy++) for (let dx = -reach; dx <= reach; dx++) {
      let left = Infinity, side = 0; // pixels to the nearest side
      walls.forEach(([cos, sin, far], i) => {
        const d = far - dx * cos - dy * sin;
        if (d < left) { left = d; side = i; }
      });
      if (left < 0) continue;
      // Some sides are inked, some only darker, and each has gaps.
      const [cos, sin, , pick] = walls[side]!, run = Math.floor((dx * sin - dy * cos + 40) / 3);
      put(x + dx, y + dy, left < 1 && UNIT(grain, side, run) < 0.72 ? (pick < 0.4 ? 0 : pick < 0.8 ? 1 : 2) : tone);
    }
  };
  STAMP(s, SITES(s, { gap: 11, band: 5 }).filter((at) => at.shared), plate(3, 8, 13));
  // Two of the variant's own over them, one paler and one darker.
  SITES(s, { gap: 7, band: 6, salt: 5 }).filter((at) => !at.shared).slice(0, 2).forEach((at, i) => STAMP(s, [at], plate(i === 0 ? 4 : 2, 4, 10)));
  // Faint silt on the plates, and a few ochre flecks.
  s.each((x, y) => {
    const v = s.get(x, y);
    return v > 2 && s.field(x, y, 9, 9, 4) > 0.5 ? v - 1 : undefined;
  });
  STAMP(s, SITES(s, { gap: 9, band: 2, salt: 9 }).filter((at) => !at.shared), (r, put, { x, y }) => {
    const v = r() < 0.6 ? 7 : 5;
    put(x, y, v);
    if (r() < 0.6) put(x + 1, y, v);
  });
});

/** The abyss's rock: big slabs around `tone`, each painted with twelve long smoky strokes that all go one way. */
function abyssGround(s: Sheet, tone: number, rust: number): Slabs {
  const slabs = slabsOf(s, 11.5, 7.5, 5);
  s.each(() => tone);
  /** The strokes `first` to `last` of one slab. */
  const smoke = (at: Site, slab: number, first: number, last: number, base: number): void => STAMP(s, [at], (r, put) => {
    const heading = TAU * UNIT(slabs.list[slab]!.seed, 7), cos = COS(heading), sin = SIN(heading);
    const inside: Put = (x, y, v) => {
      const [a, b] = TURN(Math.round(x), Math.round(y), at.q);
      if (slabs.of[SIDE * (b & 31) + (a & 31)] === slab) put(x, y, v);
    };
    for (let k = first; k < last; k++) {
      const aside = (((k * 5) % 12) - 5.5) * 1.6 + between(r, -0.8, 0.8), ahead = between(r, -6, 6);
      const b = {
        x: at.x + ahead * cos - aside * sin, y: at.y + ahead * sin + aside * cos,
        angle: heading + between(r, -0.16, 0.16), length: between(r, 8, 17), width: between(r, 1.8, 4.2), bend: between(r, -0.03, 0.03),
      };
      const shade = r();
      stroke(r, inside, b, r() < rust ? [1, 6, 6, 6] : [0, 1, 2, 3, 4, 5], Math.max(1, base + (shade < 0.25 ? -1 : shade < 0.75 ? 0 : 1)), 0.5);
    }
  });
  slabs.list.forEach((at, slab) => {
    const base = tone + (slab % 2);
    if (!at.shared) return smoke(at, slab, 0, 12, base);
    // Five strokes that every variant shares, at the slab's place on the rim, and seven of the variant's own.
    smoke(slabs.rim[slab]!, slab, 0, 5, tone);
    smoke({ ...at, shared: false, seed: s.own + 31 * slab + 1 }, slab, 5, 12, base);
  });
  return slabs;
}

/** Hairline splits between the slabs, open here and closed there, and a cold pale lip along some of every second slab. */
function hairlines(s: Sheet, { of, split }: Slabs): void {
  s.each((x, y) => {
    const i = SIDE * y + x, run = s.field(x, y, 5, 5, 11), gap = split[i]! + 0.4 * s.field(x, y, 8, 8, 12);
    if (gap < 0.9 && run > -0.2) return run > 0.05 ? 0 : 1;
    if (gap < 2 && run > 0.2 && of[i]! % 2 === 1 && EDGE(x, y) > 1) return run > 0.4 ? 7 : 5;
    return undefined;
  });
}

const ABYSS: Ramp = [[13, 9, 22], [21, 18, 32], [29, 26, 41], [38, 35, 50], [49, 46, 62], [65, 61, 80], [47, 36, 45], [96, 92, 114]];

// Rock black as soot, split into big slabs, long smoky strokes all one way in each slab; hairline splits, a cold pale
// lip here and there.
const abyssStone = painted(ABYSS, 321, (s) => {
  hairlines(s, abyssGround(s, 2, 0.12));
  if (s.variant !== 1) return;
  const r = STREAM(s.own + 3);
  const pixels: [number, number, number][] = [];
  WALK(between(r, 9, 13), between(r, 9, 22), between(r, -0.6, 0.6), between(r, 10, 16), 0.5, r, (x, y, t) => {
    if (EDGE(x, y) > 2) pixels.push([x, y, t]);
  });
  for (const [x, y, t] of pixels) if (t > 0.25 && t < 0.7) s.set(x, y - 1, 5);
  for (const [x, y] of pixels) s.set(x, y, 0);
});

// ---------------------------------------------------------------- the vein

type Point = readonly [x: number, y: number];
/** Where the vein crosses each side: the pixel by its middle that a quarter turn takes to the next side's. */
const NORTH: Point = [15, 0], EAST: Point = [31, 15], SOUTH: Point = [16, 31], WEST: Point = [0, 16];

/** A bent road through the points, in steps of about a third of a pixel. */
function road(r: Chance, points: readonly Point[], rough: number): readonly Point[] {
  let p = points;
  for (let k = 0, sway = rough; k < 3; k++, sway /= 2) {
    const finer: Point[] = [p[0]!];
    for (let i = 1; i < p.length; i++) {
      const [ax, ay] = p[i - 1]!, [bx, by] = p[i]!, dx = bx - ax, dy = by - ay, long = Math.sqrt(dx * dx + dy * dy);
      const off = long > 3 ? (between(r, -sway, sway) * Math.min(1, long / 9)) / long : 0;
      finer.push([(ax + bx) / 2 - dy * off, (ay + by) / 2 + dx * off], [bx, by]);
    }
    p = finer;
  }
  const line: Point[] = [];
  for (let i = 1; i < p.length; i++) {
    const [ax, ay] = p[i - 1]!, [bx, by] = p[i]!, steps = Math.ceil(3 * Math.max(Math.abs(bx - ax), Math.abs(by - ay), 0.1));
    for (let k = 0; k < steps; k++) line.push([ax + ((bx - ax) * k) / steps, ay + ((by - ay) * k) / steps]);
  }
  line.push(p[p.length - 1]!);
  return line;
}

// The same rock with a vein of violet mineral that swells and thins.
const abyssStoneVeined = painted([...ABYSS, [56, 41, 82], [80, 57, 116], [112, 80, 158], [156, 122, 204]], 319, (s) => {
  hairlines(s, abyssGround(s, 2, 0.12));
  const r = STREAM(s.own + 5);
  const near = (x: number, y: number): Point => [x + between(r, -2, 2), y + between(r, -2, 2)];
  /** The brightest violet wins. */
  const dab = (x: number, y: number, v: number): void => {
    const a = Math.round(x), b = Math.round(y);
    if (EDGE(a, b) >= 0 && s.get(a, b) < v) s.set(a, b, v);
  };
  /** Draws a road that swells around `swell` (0 … 1 along it). */
  const vein = (points: readonly Point[], swell: number, rough: number): readonly Point[] => {
    const line = road(r, points, rough);
    line.forEach(([x, y], i) => {
      const off = Math.abs(i / line.length - swell), rim = EDGE(Math.round(x), Math.round(y));
      dab(x, y, rim < 2 ? 8 : off < 0.12 ? 11 : off < 0.26 ? 10 : 9);
      if (rim < 3) return;
      if (off < 0.16) dab(x, y + 1, off < 0.07 ? 10 : 9);
      if (off < 0.05) dab(x, y - 1, 9);
    });
    return line;
  };
  /** A rib leaves the road at a sharp angle, bends back towards its heading and thins out. */
  const rib = (line: readonly Point[], t: number, side: 1 | -1, length: number): void => {
    const i = Math.max(6, Math.min(line.length - 7, Math.floor(t * line.length)));
    let [x, y] = line[i]!;
    const [ax, ay] = line[i - 6]!, [bx, by] = line[i + 6]!, long = Math.sqrt((bx - ax) * (bx - ax) + (by - ay) * (by - ay)) + 0.001;
    const fx = (bx - ax) / long, fy = (by - ay) / long;
    let turn = side * between(r, 0.8, 1.2);
    for (let along = 0; along < length; along += 0.4) {
      if (EDGE(Math.round(x), Math.round(y)) < 3) return;
      dab(x, y, along < 0.35 * length ? 10 : along < 0.7 * length ? 9 : 8);
      const cos = COS(turn), sin = SIN(turn);
      x += 0.4 * (fx * cos - fy * sin);
      y += 0.4 * (fx * sin + fy * cos);
      turn -= side * 0.035;
    }
  };
  /** A stub no road takes: it fades out within five pixels. */
  const stub = ([x, y]: Point, dx: number, dy: number): void => {
    for (let k = 0; k < 4; k++) if (k < 3 || r() < 0.5) dab(x + k * dx + (k > 1 ? dy : 0), y + k * dy + (k > 1 ? dx : 0), 8);
  };
  if (s.variant === 0) {
    const main = vein([WEST, near(7, 11), near(15, 8), near(24, 13), EAST], 0.42, 4);
    rib(main, 0.5, 1, between(r, 9, 12));
    rib(main, 0.72, -1, between(r, 6, 9));
  } else if (s.variant === 1) {
    const main = vein([WEST, near(6, 20), near(13, 24), near(22, 21), EAST], 0.64, 4);
    rib(main, 0.32, -1, between(r, 8, 12));
  } else {
    const low = vein([WEST, near(8, 18), near(12, 25), SOUTH], 0.35, 3);
    vein([NORTH, near(18, 7), near(24, 11), EAST], 0.55, 3);
    rib(low, 0.6, -1, between(r, 6, 9));
  }
  if (s.variant < 2) { stub(NORTH, 0, 1); stub(SOUTH, 0, -1); }
});

// The abyss's rock after a quake: the same slabs, warmer and duller, split by black jagged cracks that fork, open and close.
const crackedAbyssStone = painted(
  [[12, 8, 17], [27, 22, 29], [40, 35, 39], [51, 46, 48], [62, 56, 58], [79, 71, 70], [58, 43, 42], [99, 89, 86]], 125,
  (s) => {
    const { split } = abyssGround(s, 3, 0.18);
    // 0 whole rock, 1 a crack's thin side, 2 its black heart.
    const open = new Uint8Array(SIDE * SIDE);
    s.each((x, y) => {
      const i = SIDE * y + x, run = s.field(x, y, 5, 5, 11), gap = split[i]! + 1.1 * s.field(x, y, 10, 10, 12);
      const wide = 0.9 + 0.9 * run;
      if (run > -0.3 && gap < wide) open[i] = gap < 0.6 * wide ? 2 : 1;
      return undefined;
    });
    const r = STREAM(s.own + 7);
    /** One jagged crack: it swerves to alternate sides of its heading and ends two pixels from the edge. */
    const crack = (x: number, y: number, heading: number, length: number, wide: boolean, fork: boolean): void => {
      let side = r() < 0.5 ? 1 : -1, angle = heading + side * between(r, 0.2, 0.6), next = between(r, 2, 4), forked = !fork;
      for (let along = 0; along < length; along += 0.5) {
        const a = Math.round(x), b = Math.round(y);
        if (EDGE(a, b) < 2) return;
        open[SIDE * b + a] = 2;
        if (wide && along < 0.6 * length) {
          const i = Math.abs(SIN(angle)) > 0.7 ? SIDE * b + a + 1 : SIDE * (b + 1) + a;
          open[i] = Math.max(open[i]!, along < 0.3 * length ? 2 : 1);
        }
        if (along > next) {
          side = -side;
          angle = heading + side * between(r, 0.25, 0.75);
          next = along + between(r, 2, 4.5);
          if (!forked && along > 3) { forked = true; crack(x, y, heading + side * between(r, 0.9, 1.3), 0.5 * length, false, false); }
        }
        x += 0.5 * COS(angle);
        y += 0.5 * SIN(angle);
      }
    };
    const first = TAU * r();
    for (let k = 0; k < 3; k++) {
      const heading = first + 2.1 * k, off = between(r, 1.5, 4);
      crack(15.5 + off * COS(heading), 15.5 + off * SIN(heading), heading + between(r, -0.4, 0.4), between(r, 9, 15), k < 2, k < 2);
    }
    const at = (x: number, y: number): number => open[SIDE * (y & 31) + (x & 31)]!;
    s.each((x, y) => {
      const here = at(x, y);
      if (here > 0) return here === 2 ? 0 : 1;
      // The worn lip, on one side only, and never on the rim: there it would not survive a turn.
      if (EDGE(x, y) < 1 || at(x, y - 1) + at(x - 1, y) === 0 || at(x, y + 1) + at(x + 1, y) > 0) return undefined;
      const run = s.field(x, y, 5, 5, 13);
      return run > 0.35 ? 7 : run > -0.1 ? 5 : undefined;
    });
  },
);

// Cold powder lying in soft drifts, almost without contrast, with a few cinders and paler flakes sunk in it.
const abyssAsh = painted(
  [[56, 50, 60], [72, 67, 75], [82, 77, 81], [91, 87, 86], [100, 96, 91], [111, 106, 99], [127, 121, 113]], 220,
  (s) => {
    s.each(() => 3);
    const drift = TAU * UNIT(s.own, 1);
    layers(s, SITES(s, { gap: 4, band: 4.5 }), (r, put, at) => {
      const light = at.shared ? 0 : NOISE(at.x, at.y, 3, 3, s.own);
      const angle = at.shared ? TAU * r() : drift + 0.7 * NOISE(at.x, at.y, 2, 2, s.own + 1);
      const b = { x: at.x, y: at.y, angle, length: between(r, 7, 15), width: between(r, 2.6, 5.2), bend: between(r, -0.05, 0.05) };
      stroke(r, put, b, [2, 3, 4], Math.max(0, Math.min(2, Math.round(1.1 + 1.3 * light + between(r, -0.7, 0.7)))), at.shared ? 0.25 : 0.6);
    });
    let k = 0;
    // All the variant's own: a cinder that every block repeats would draw a grid.
    STAMP(s, SITES(s, { gap: 4.9, band: 2, salt: 9 }).filter((at) => !at.shared), (r, put, { x, y }) => {
      const kind = k++ % 3;
      if (kind === 0) { put(x, y, 0); put(x + 1, y, 0); if (r() < 0.6) put(x, y + 1, 1); if (r() < 0.5) put(x, y - 1, 5); }
      else if (kind === 1) { put(x, y, 6); put(x + 1, y, 5); if (r() < 0.5) put(x + 1, y + 1, 2); }
      else { put(x, y, 1); put(x + 1, y, 1); }
    });
  },
);

// Moss cushions: round pads crowding each other, teal in the clefts, lemon at the growing tips.
const mossBlock = painted(
  [[34, 62, 58], [47, 80, 55], [62, 98, 51], [77, 114, 49], [97, 133, 52], [122, 153, 62], [152, 174, 84]], 557,
  (s) => {
    s.each(() => 0);
    const pads = SITES(s, { gap: 5, band: 4 });
    layers(s, pads, (r, put, at) => {
      const { x, y } = at;
      const radius = between(r, 4.2, pads.indexOf(at) < 12 ? 8 : 6), tone = r() < 0.5 ? 3 : 4, tip = r() < 0.35 ? 2 : 1;
      const lobes = 6 + Math.floor(3 * r()), phase = TAU * r();
      const spokes = Array.from({ length: lobes }, (_, i): Point => [COS(phase + (TAU * i) / lobes), SIN(phase + (TAU * i) / lobes)]);
      // Where the pad catches the light: off its middle, to any side.
      const hx = between(r, -0.2, 0.2) * radius, hy = between(r, -0.2, 0.2) * radius;
      const reach = Math.ceil(radius) + 1;
      for (let dy = -reach; dy <= reach; dy++) for (let dx = -reach; dx <= reach; dx++) {
        const far = Math.sqrt(dx * dx + dy * dy);
        // A lobe is what lies within about 13 degrees of a spoke; there every step of the dome reaches further out.
        const lobe = spokes.some(([a, b]) => dx * a + dy * b >= 0.975 * far);
        const d = far / (radius * (lobe ? 1.06 : 0.94));
        if (d > 1.05) continue;
        const h = Math.sqrt((dx - hx) * (dx - hx) + (dy - hy) * (dy - hy)) / radius + (lobe ? -0.17 : 0.17);
        put(x + dx, y + dy, d > 0.93 ? 0 : h > 0.86 ? tone - 2 : h > 0.6 ? tone - 1 : h > 0.3 ? tone : h > 0.02 ? tone + 1 : tone + tip);
      }
    });
  },
);

export const CAVE: Readonly<Record<CaveTile, Painter>> = {
  moss_block: mossBlock,
  abyss_stone: abyssStone,
  abyss_stone_veined: abyssStoneVeined,
  cracked_abyss_stone: crackedAbyssStone,
  abyss_shale_top: abyssShaleTop,
  abyss_ash: abyssAsh,
  deepslate,
  abyss_shale: abyssShale,
};
