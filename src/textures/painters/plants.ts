/** The painters of what has holes, leaves and plants (SP8a spec §4.4, §4.6). */
import { detCos, detSin } from '../../core/detMath';
import type { TileName } from '../../core/tiles';
import { TILE_INFO } from '../layers';
import { sites } from './core/marks';
import { stream } from './core/noise';
import { CLEAR, settle, toRgba, type Ramp } from './core/palette';
import { edgeDistance, N, sheet, type Sheet } from './core/sheet';
import { standIn, type Painter } from './core/standIn';

const COS = detCos;
const SIN = detSin;
const INFO = TILE_INFO;
const SITES = sites;
const STREAM = stream;
const SETTLE = settle;
const RGBA = toRgba;
const EDGE = edgeDistance;
const SIDE = N;
const LAST = SIDE - 1;
const SHEET = sheet;
const HOLE = CLEAR;
const STAND_IN = standIn;

/** Which drawing of a tile is used, 0 when not named: picked by eye among those that keep the tile rules. */
const DRAWINGS: Readonly<Partial<Record<TileName, number>>> = { oak_leaves: 1561 };

/** A painter that draws each variant on a clear sheet of its own; one settled ramp colours them all. */
function drawn(ramp: Ramp, draw: (s: Sheet) => void): Painter {
  return (tile) => {
    const { variants, target } = INFO[tile];
    const drawings = Array.from({ length: variants }, (_, v) => {
      const s = SHEET(tile, v, DRAWINGS[tile]);
      s.px.fill(HOLE);
      draw(s);
      return s.px;
    });
    const settled = SETTLE(ramp, drawings, target);
    return drawings.map((px) => RGBA(px, settled, () => 255));
  };
}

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
const oakLeaves = drawn(FOLIAGE, (s) => {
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

export type PlantTile = 'oak_leaves' | 'short_grass' | 'fern' | 'dandelion' | 'poppy';

export const PLANTS: Readonly<Record<PlantTile, Painter>> = {
  oak_leaves: oakLeaves,
  short_grass: STAND_IN,
  fern: STAND_IN,
  dandelion: STAND_IN,
  poppy: STAND_IN,
};
