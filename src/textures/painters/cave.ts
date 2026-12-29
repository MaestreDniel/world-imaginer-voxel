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
      // What repeats on every block stays in the middle tones; the darker and paler flakes, and most of the warm ones,
      // are the variant's own.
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

type Point = readonly [x: number, y: number];

interface Slabs {
  /** The slabs' centres as they lie well inside: first the shared ones, then the variant's own. */
  readonly list: readonly Site[];
  /** The same centres as the rim sees them. */
  readonly rim: readonly Site[];
  /** Each pixel's slab, a place in `list`. */
  readonly of: Uint8Array;
  /** How much nearer its slab's centre is than the next one's. */
  readonly split: Float64Array;
}

/** Straight-sided cells. On the rim they are the same in every variant; further in, each variant moves the shared centres by up to `stray` pixels. */
function slabsOf(s: Sheet, places: readonly Site[], stray: number): Slabs {
  const DEEP = 9;
  const r = STREAM(s.own + 17);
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

/** From a slab's centre to a pixel, the short way around the wrap. */
function offCentre(at: Site, x: number, y: number): Point {
  const [cx, cy] = TURN(at.x, at.y, at.q);
  return [x - cx - SIDE * Math.round((x - cx) / SIDE), y - cy - SIDE * Math.round((y - cy) / SIDE)];
}

/** What the strokes of one slab have in common: how far they lie from the rock's tone, their heading and curl, and the side towards which the soot thins. */
interface Smoke { readonly depth: number; readonly heading: number; readonly curl: number; readonly thin: number }

/**
 * The abyss's rock: big slabs of about `tone`, each smoked by twelve long strokes. A stroke lies around any pixel of its
 * slab, never crosses into the next one, and is paler the further it lies towards the side where the soot thins.
 */
function abyssGround(s: Sheet, tone: number, rust: number): Slabs {
  const SHARED = 4, ALL = 12;
  const slabs = slabsOf(s, SITES(s, { gap: 11.5, band: 7.5 }), 5);
  s.each(() => tone);
  /** `count` strokes of a slab; its pixels, its centre and what they share are as they lie before the turn of `at`. */
  const smoke = (
    at: Site, slab: number, pixels: readonly Point[], centre: Site, count: number, { depth, heading, curl, thin }: Smoke,
  ): void => STAMP(s, [at], (r, put) => {
    const inside: Put = (x, y, v) => {
      const [a, b] = TURN(Math.round(x), Math.round(y), at.q);
      if (slabs.of[SIDE * (b & 31) + (a & 31)] === slab) put(x, y, v);
    };
    for (let k = 0; k < count; k++) {
      // One pixel out of each of `count` equal parts of the slab, so the strokes spread over all of it.
      const [x, y] = pixels[Math.floor(((k + r()) / count) * pixels.length)]!;
      const [dx, dy] = offCentre(centre, x, y);
      const pale = (dx * COS(thin) + dy * SIN(thin)) / 11 + between(r, -0.4, 0.4);
      const b = { x, y, angle: heading + between(r, -0.1, 0.1), length: between(r, 8, 17), width: between(r, 1.8, 4.2), bend: curl };
      // Rust that every block repeats would draw a grid, so all of it is among the variant's own strokes.
      if (!at.shared && r() < 1.4 * rust) stroke(r, inside, b, [1, 6], 1, 0.4);
      else stroke(r, inside, b, [0, 1, 2, 3, 4, 5], Math.max(1, Math.round(tone + depth + pale)), 0.4);
    }
  });
  const smokeOf = (seed: number, q: number, depth: number): Smoke =>
    ({ depth, heading: TAU * (UNIT(seed, 21) + q / 4), curl: 0.05 * (UNIT(seed, 22) - 0.5), thin: TAU * (UNIT(seed, 23) + q / 4) });
  const pixelsOf = (belongs: (x: number, y: number) => boolean): readonly Point[] =>
    Array.from({ length: SIDE * SIDE }, (_, i): Point => [i % SIDE, i >> 5]).filter(([x, y]) => belongs(x, y));
  slabs.list.forEach((at, slab) => {
    const alone = { x: at.x, y: at.y, q: 0, seed: s.own + 31 * slab + 1, shared: false };
    const pixels = pixelsOf((x, y) => slabs.of[SIDE * y + x] === slab && EDGE(x, y) > 1);
    smoke(alone, slab, pixels, at, at.shared ? ALL - SHARED : ALL, smokeOf(at.seed, at.q, between(STREAM(s.own + slab), -0.6, 0.7)));
  });
  // Over them, along the rim, the strokes that every variant has: those of one slab, at each of its quarter turns.
  const rim = pixelsOf((x, y) => EDGE(x, y) < 3 && NEAREST_TWO(slabs.rim, x, y)[0] === 0);
  slabs.rim.forEach((at, slab) => { if (at.shared) smoke(at, slab, rim, { ...at, q: 0 }, SHARED, smokeOf(at.seed, 0, 0)); });
  return slabs;
}

/**
 * The splits between the slabs, `reach` wide, open here and closed there. Every second slab has a flank that catches the
 * light: where a split runs along it, the slab's outermost pixels are a cold pale lip.
 */
function splits(s: Sheet, { of, split, list }: Slabs, reach: (x: number, y: number) => number): void {
  const ink = new Uint8Array(SIDE * SIDE);
  s.each((x, y) => {
    const run = s.field(x, y, 7, 7, 11);
    if (split[SIDE * y + x]! >= reach(x, y) || run < -0.2) return undefined;
    ink[SIDE * y + x] = 1;
    return run < 0.05 ? 1 : 0;
  });
  s.each((x, y) => {
    const slab = of[SIDE * y + x]!;
    if (slab % 2 === 0 || ink[SIDE * y + x] === 1 || EDGE(x, y) < 2) return undefined;
    const [dx, dy] = offCentre(list[slab]!, x, y), far = Math.sqrt(dx * dx + dy * dy) + 0.001, lit = TAU * UNIT(s.own, slab, 24);
    const outwards = SIDE * (y + Math.round(dy / far)) + x + Math.round(dx / far);
    if (dx * COS(lit) + dy * SIN(lit) < 0.3 * far || ink[outwards] === 0) return undefined;
    const run = s.field(x, y, 6, 6, 13);
    return run > 0.3 ? 7 : run > -0.25 ? 5 : undefined;
  });
}

/**
 * A broken line along a path, one point every half pixel: straight legs of about `leg` pixels, whose corners stand up to
 * `sway` pixels off the path. It keeps to the path at its start, and at its end when `home` is set.
 */
function broken(r: Chance, path: (t: number) => Point, length: number, leg: number, sway: number, home: boolean): readonly Point[] {
  const corners: Point[] = [path(0)];
  for (let along = leg; along < length - (home ? 0.5 * leg : 0); along += leg * between(r, 0.7, 1.3)) {
    const [ax, ay] = path(along / length - 0.02), [bx, by] = path(along / length + 0.02);
    const dx = bx - ax, dy = by - ay, free = Math.min(1, along / 5, home ? (length - along) / 5 : 1);
    const off = (free * between(r, -sway, sway)) / Math.sqrt(dx * dx + dy * dy);
    corners.push([(ax + bx) / 2 - dy * off, (ay + by) / 2 + dx * off]);
  }
  corners.push(path(1));
  const line: Point[] = [];
  for (let i = 1; i < corners.length; i++) {
    const [ax, ay] = corners[i - 1]!, [bx, by] = corners[i]!;
    const steps = Math.max(1, Math.ceil(2 * Math.sqrt((bx - ax) * (bx - ax) + (by - ay) * (by - ay))));
    for (let k = i === 1 ? 0 : 1; k <= steps; k++) line.push([ax + ((bx - ax) * k) / steps, ay + ((by - ay) * k) / steps]);
  }
  return line;
}

const ABYSS: Ramp = [[13, 9, 22], [21, 18, 32], [29, 26, 41], [38, 35, 50], [49, 46, 62], [65, 61, 80], [47, 36, 45], [96, 92, 114]];

// Rock black as soot, split into big slabs, long smoky strokes all one way in each slab; hairline splits, a cold pale
// lip here and there.
const abyssStone = painted(ABYSS, 1471, (s) => {
  splits(s, abyssGround(s, 2, 0.12), () => 0.9);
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

/** Where the vein crosses each side: the pixel by its middle that a quarter turn takes to the next side's. */
const NORTH: Point = [15, 0], EAST: Point = [31, 15], SOUTH: Point = [16, 31], WEST: Point = [0, 16];

/** The step from a pixel of the outer ring straight into the tile. */
const inwards = ([x, y]: Point): Point => (x === 0 ? [1, 0] : x === SIDE - 1 ? [-1, 0] : y === 0 ? [0, 1] : [0, -1]);

// The same rock with a vein of violet mineral that swells and thins.
const abyssStoneVeined = painted([...ABYSS, [56, 41, 82], [80, 57, 116], [112, 80, 158], [156, 122, 204]], 687, (s) => {
  splits(s, abyssGround(s, 2, 0.12), () => 0.9);
  const r = STREAM(s.own + 5);
  /** Mineral over rock, and richer mineral over poorer; on the outer two pixels only the poorest. */
  const mineral = (x: number, y: number, v: number): void => {
    const a = Math.round(x), b = Math.round(y), rich = EDGE(a, b) < 2 ? 8 : v;
    if (EDGE(a, b) >= 0 && s.get(a, b) < rich) s.set(a, b, rich);
  };
  /**
   * A vein from side to side: it enters and leaves square to them, is pulled `a` and then `b` pixels aside, and swells
   * into two lumps; a `poor` one stays a thread, and gives out on its way.
   */
  const vein = (from: Point, to: Point, a: number, b: number, poor = false): readonly Point[] => {
    const [ix, iy] = inwards(from), [jx, jy] = inwards(to), reach = between(r, 9, 12);
    const p1: Point = [from[0] + reach * ix - a * iy, from[1] + reach * iy + a * ix];
    const p2: Point = [to[0] + reach * jx - b * jy, to[1] + reach * jy + b * jx];
    const line = broken(r, (t) => {
      const u = 1 - t, k0 = u * u * u, k1 = 3 * u * u * t, k2 = 3 * u * t * t, k3 = t * t * t;
      return [k0 * from[0] + k1 * p1[0] + k2 * p2[0] + k3 * to[0], k0 * from[1] + k1 * p1[1] + k2 * p2[1] + k3 * to[1]];
    }, 36, 3.6, 1.7, true);
    const lumps = [[between(r, 0.22, 0.4), between(r, 1.1, 1.4)], [between(r, 0.6, 0.78), between(r, 0.6, 1)]] as const;
    line.forEach(([x, y], i) => {
      const t = i / (line.length - 1);
      if (poor && t > 0.75) return;
      const girth = poor ? 0 : Math.max(...lumps.map(([place, size]) => size * (1 - Math.abs(t - place) / 0.25)));
      const [ax, ay] = line[Math.max(0, i - 2)]!, [bx, by] = line[Math.min(line.length - 1, i + 2)]!;
      const long = Math.sqrt((bx - ax) * (bx - ax) + (by - ay) * (by - ay)) + 0.001;
      for (let side = -1; side <= 1; side++) {
        const left = girth - 0.75 * Math.abs(side); // what is left of the lump this far from its middle
        if (side !== 0 && left <= 0) continue;
        mineral(x - (side * (by - ay)) / long, y + (side * (bx - ax)) / long, left > 0.9 ? 11 : left > 0.35 ? 10 : 9);
      }
    });
    return line;
  };
  /** A rib: a thread of mineral that leaves the vein at `t`, to one side, and grows poorer until it ends. */
  const rib = (line: readonly Point[], t: number, side: 1 | -1, length: number): void => {
    const i = Math.floor(t * (line.length - 1)), [x, y] = line[i]!, [ax, ay] = line[i - 5]!, [bx, by] = line[i + 5]!;
    const long = Math.sqrt((bx - ax) * (bx - ax) + (by - ay) * (by - ay)) + 0.001, turn = side * between(r, 1.1, 1.5);
    const fx = ((bx - ax) * COS(turn) - (by - ay) * SIN(turn)) / long, fy = ((bx - ax) * SIN(turn) + (by - ay) * COS(turn)) / long;
    const thread = broken(r, (u) => [x + u * length * fx, y + u * length * fy], length, 3, 1.2, false);
    thread.forEach(([a, b], k) => {
      if (EDGE(Math.round(a), Math.round(b)) > 2) mineral(a, b, 10 - Math.floor((3 * k) / thread.length));
    });
  };
  /** Where no vein of this variant crosses a side, the next block's may: its end fades out within five pixels. */
  const stub = (from: Point): void => {
    const [ix, iy] = inwards(from), lean = r() < 0.5 ? -1 : 1, length = r() < 0.5 ? 3 : 4;
    for (let k = 0; k < length; k++) mineral(from[0] + k * ix - (k > 2 ? lean * iy : 0), from[1] + k * iy + (k > 2 ? lean * ix : 0), 8);
  };
  // Rich veins that turn a corner close into rings on a wall, so those run on across, and the only one that turns is poor.
  if (s.variant === 0) {
    const line = vein(WEST, EAST, -between(r, 8, 14), between(r, 0, 8));
    rib(line, 0.36, 1, between(r, 8, 11));
    rib(line, 0.64, -1, between(r, 5, 8));
  } else if (s.variant === 1) {
    rib(vein(WEST, EAST, between(r, 14, 20), between(r, 10, 16)), 0.55, 1, between(r, 7, 10));
  } else {
    rib(vein(WEST, SOUTH, -between(r, 2, 8), between(r, -3, 5), true), 0.45, -1, between(r, 9, 13));
    stub(EAST);
  }
  stub(NORTH);
  stub(SOUTH);
});

// The abyss's rock after a quake: the same slabs, warmer and duller, split by black jagged cracks that fork, open and close.
const crackedAbyssStone = painted(
  [[12, 8, 17], [27, 22, 29], [40, 35, 39], [51, 46, 48], [62, 56, 58], [79, 71, 70], [58, 43, 42], [99, 89, 86]], 385,
  (s) => {
    splits(s, abyssGround(s, 3, 0.18), (x, y) => 1.35 + 0.7 * s.field(x, y, 6, 6, 14));
    const r = STREAM(s.own + 7);
    const black: Point[] = [], lip: [number, number, number][] = [];
    /** One crack, with its worn lip on the side `flank`; a wide one gapes to the other side for 60 % of its way. 0 is a bare, thin one. */
    const crack = (from: Point, heading: number, length: number, flank: 1 | -1 | 0, wide: boolean): readonly Point[] => {
      const cos = COS(heading), sin = SIN(heading), wear = Math.floor(65536 * r());
      const line = broken(r, (t) => [from[0] + t * length * cos, from[1] + t * length * sin], length, 3, 1.6, false);
      line.forEach(([x, y], i) => {
        black.push([x, y]);
        if (wide && i < 0.6 * line.length) black.push([x + flank * sin, y - flank * cos]);
        const worn = UNIT(wear, i >> 3);
        if (flank !== 0 && worn < 0.6) lip.push([x - flank * sin, y + flank * cos, worn < 0.3 ? 7 : 5]);
      });
      return line;
    };
    const first = TAU * r(), mx = between(r, 12, 19), my = between(r, 12, 19);
    for (let k = 0; k < 3; k++) {
      const heading = first + 2.1 * k, flank = r() < 0.5 ? 1 : -1, length = between(r, 9, 15);
      const line = crack([mx + COS(heading), my + SIN(heading)], heading, length, flank, k < 2);
      // The branch leaves on the side without the lip.
      if (k < 2) crack(line[Math.floor(between(r, 0.3, 0.5) * line.length)]!, heading - flank * between(r, 0.6, 1), between(r, 5, 8), 0, false);
    }
    const put: Put = (x, y, v) => { if (EDGE(Math.round(x), Math.round(y)) >= 2) s.set(Math.round(x), Math.round(y), v); };
    for (const [x, y, v] of lip) put(x, y, v);
    for (const [x, y] of black) put(x, y, 0);
  },
);

// ---------------------------------------------------------------- the leaf's face

// The flat face of one of those leaves, with the outlines of the next ones under it.
const abyssShaleTop = painted(SHALE, 850, (s) => {
  const OLIVE = 6, OCHRE = 7;
  // Four plates run on over the block's edges, where they are the same in every variant; one or two of its own lie between them.
  const around = SITES(s, { gap: 10.5, band: 7 }).filter((at) => at.shared).slice(0, 4);
  const amid = SITES(s, { gap: 9, band: 6.5, salt: 3 }).filter((at) => !at.shared).slice(0, 2);
  const { of, split } = slabsOf(s, [...around, ...amid], 5);
  // A darker or a paler plate in every block would draw a grid, so one variant has the pale one, one the dark one, and the
  // rest differ only in hue, as the silt on the four does.
  const own = [[OCHRE, OLIVE], [4, OLIVE], [2, OCHRE]][s.variant]!;
  s.each((x, y) => {
    const i = SIDE * y + x, run = s.field(x, y, 8, 8, 11), silt = s.field(x, y, 6, 6, 12);
    const plate = own[of[i]! - 4] ?? (silt > 0.35 ? OCHRE : silt < -0.35 ? OLIVE : 3);
    // An outline is ink, thinner ink, a chipped pale edge, or worn away.
    return split[i]! < 1 && run > -0.35 ? (run > 0.25 ? 0 : run > -0.15 ? 1 : 4) : plate;
  });
  // A few ochre flecks.
  STAMP(s, SITES(s, { gap: 9, band: 2, salt: 9 }).filter((at) => !at.shared), (r, put, { x, y }) => {
    const v = r() < 0.6 ? 7 : 5;
    put(x, y, v);
    if (r() < 0.6) put(x + 1, y, v);
  });
});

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
