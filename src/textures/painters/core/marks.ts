/** Marks on a sheet: where they stand, how they are stamped, and lines that wander (SP8a spec §4.4). */
import { detCos, detSin } from '../../../core/detMath';
import { hash3 } from '../../../core/hash';
import { stream } from './noise';
import { edgeDistance, N, turnPoint, type Sheet } from './sheet';

const COS = detCos;
const SIN = detSin;
const HASH = hash3;
const STREAM = stream;
const EDGE = edgeDistance;
const TURN = turnPoint;
const SIDE = N;

/** Places tried for each seed. */
const TRIES = 900;

/** A mark's place: (x, y) before its turn `q`, and the mark's own seed. */
export interface Site { readonly x: number; readonly y: number; readonly q: number; readonly seed: number; readonly shared: boolean }

export interface SiteOptions {
  /** The least distance between two places, around the wrap. */
  readonly gap: number;
  /** Shared places lie within this distance of the edge, own ones further in; default 0.6 × `gap`. */
  readonly band?: number;
  /** Each shared place stands four times, once a quarter turn (default). */
  readonly turned?: boolean;
  /** Distances are measured after dividing by these: with `sy` 6 a cell is six times longer than wide. */
  readonly sx?: number;
  readonly sy?: number;
  readonly salt?: number;
}

/** An offset along one axis, to the nearest wrapped copy. */
function wrapped(d: number): number {
  return d - SIDE * Math.round(d / SIDE);
}

/** Scattered places: the shared ones first, the same for all variants, then this variant's own. */
export function sites(s: Sheet, o: SiteOptions): readonly Site[] {
  const { gap, band = 0.6 * gap, turned = true, sx = 1, sy = 1, salt = 0 } = o;
  const taken: Site[] = [];
  const centres: [number, number][] = [];
  const free = (x: number, y: number): boolean => centres.every(([a, b]) => {
    const dx = wrapped(x - a) / sx, dy = wrapped(y - b) / sy;
    return dx * dx + dy * dy >= gap * gap;
  });
  for (const shared of [true, false]) {
    const seed = shared ? s.shared : s.own;
    const r = STREAM(seed + salt);
    const turns = shared && turned ? 4 : 1;
    for (let i = 0; i < TRIES; i++) {
      const x = r() * SIDE - 0.5, y = r() * SIDE - 0.5;
      const depth = Math.min(Math.min(x, SIDE - 1 - x) / sx, Math.min(y, SIDE - 1 - y) / sy);
      if (depth <= band !== shared) continue;
      const before = centres.length;
      for (let q = 0; q < turns; q++) {
        const [a, b] = TURN(x, y, q);
        if (!free(a, b)) break;
        centres.push([a, b]);
      }
      if (centres.length < before + turns) { centres.length = before; continue; } // all of its turns, or none
      const mark = HASH(seed, i, salt, 0);
      for (let q = 0; q < turns; q++) taken.push({ x, y, q, seed: mark, shared });
    }
  }
  return taken;
}

/**
 * The nearest site's place in the list, its distance and the second's (another site's), around the wrap; the offset is
 * turned by −slant and divided by (sx, sy) first.
 */
export function nearestTwo(
  list: readonly Site[], x: number, y: number, o: { sx?: number; sy?: number; slant?: number } = {},
): readonly [site: number, near: number, second: number] {
  const { sx = 1, sy = 1, slant = 0 } = o;
  const cos = COS(slant), sin = SIN(slant);
  // Upright, the nearest copy is the nearest on each axis; aslant, it can be any of the nine.
  const reach = slant === 0 ? 0 : SIDE;
  let site = -1, near = Infinity, second = Infinity;
  for (let i = 0; i < list.length; i++) {
    const p = list[i]!;
    const [a, b] = TURN(p.x, p.y, p.q);
    const dx = wrapped(x - a), dy = wrapped(y - b);
    let d = Infinity;
    for (let ox = -reach; ox <= reach; ox += SIDE) for (let oy = -reach; oy <= reach; oy += SIDE) {
      const u = ((dx + ox) * cos + (dy + oy) * sin) / sx, v = ((dy + oy) * cos - (dx + ox) * sin) / sy;
      d = Math.min(d, u * u + v * v);
    }
    if (d < near) { second = near; near = d; site = i; }
    else if (d < second) second = d;
  }
  return [site, Math.sqrt(near), Math.sqrt(second)];
}

/**
 * Draws a mark at each place, the own ones first and the shared ones over them. `put` takes the coordinates before the
 * mark's turn and rounds them. A shared mark wraps; an own one loses what falls on the outer ring or beyond.
 */
export function stamp(s: Sheet, list: readonly Site[], draw: (r: () => number, put: (x: number, y: number, v: number) => void, at: Site) => void): void {
  for (const shared of [false, true]) for (const at of list) {
    if (at.shared !== shared) continue;
    draw(STREAM(at.seed), (x, y, v) => {
      const a = Math.round(x), b = Math.round(y);
      if (!shared && EDGE(a, b) < 1) return;
      const [c, d] = TURN(a, b, at.q);
      s.set(c, d, v);
    }, at);
  }
}

/**
 * A line of `length` pixels that wanders: its direction turns by up to `bend` / 2 radians a pixel, at a rate drawn anew
 * now and then. Gives each pixel once a visit, with its place `t` along the line, 0 … 1.
 */
export function walk(x: number, y: number, angle: number, length: number, bend: number, r: () => number, put: (x: number, y: number, t: number) => void): void {
  const line: [number, number][] = [];
  const near = (p: readonly [number, number], a: number, b: number): boolean => Math.abs(a - p[0]) <= 1 && Math.abs(b - p[1]) <= 1;
  let rate = (r() - 0.5) * bend;
  for (let i = 0; i <= 2 * length; i++) {
    const a = Math.round(x), b = Math.round(y);
    // A pixel between two that already touch only cuts their corner.
    while (line.length > 1 && near(line[line.length - 2]!, a, b)) line.pop();
    const last = line[line.length - 1];
    if (last === undefined || last[0] !== a || last[1] !== b) line.push([a, b]);
    x += 0.5 * COS(angle);
    y += 0.5 * SIN(angle);
    angle += 0.5 * rate;
    if (r() < 0.12) rate = (r() - 0.5) * bend;
  }
  line.forEach(([a, b], i) => put(a, b, line.length > 1 ? i / (line.length - 1) : 0));
}
