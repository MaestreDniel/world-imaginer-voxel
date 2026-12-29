/** The painters of the hill: grass, earth, stone, sand and snow (SP8a spec §2.4, §4.4). */
import { detCos, detSin } from '../../core/detMath';
import { TILE_INFO } from '../layers';
import { sites, stamp, walk } from './core/marks';
import { stream, unit } from './core/noise';
import { settle, toRgba, type Ramp } from './core/palette';
import { edgeDistance, N, sheet, type Sheet } from './core/sheet';
import { standIn, type Painter } from './core/standIn';

const STAND_IN = standIn;
const COS = detCos;
const SIN = detSin;
const INFO = TILE_INFO;
const SITES = sites;
const STAMP = stamp;
const WALK = walk;
const STREAM = stream;
const UNIT = unit;
const SETTLE = settle;
const RGBA = toRgba;
const EDGE = edgeDistance;
const SHEET = sheet;
const SIDE = N;

const TAU = 6.283185307179586;

/**
 * Which drawing of each tile is used. The marks at the edges are the same in every block, so in many drawings they show
 * as a grid on a wall; these were picked by eye among the evenest.
 */
const DRAWING = { grass_top: 202, dirt: 158, stone: 167, grass_side: 2 };

/** Every variant of the tile, drawn on its own sheet. */
function drawAll(tile: keyof typeof DRAWING, draw: (s: Sheet) => void): readonly Uint8Array[] {
  return Array.from({ length: INFO[tile].variants }, (_, v) => {
    const s = SHEET(tile, v, DRAWING[tile]);
    draw(s);
    return s.px;
  });
}

/** The painter of a tile of one material: its ramp settled on the tile's target. */
function settled(tile: keyof typeof DRAWING, ramp: Ramp, draw: (s: Sheet) => void, alpha?: (i: number) => number): Painter {
  return () => {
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

// Greens from the shade up, then the dry straw.
const GRASS: Ramp = [[72, 124, 46], [82, 140, 50], [95, 159, 53], [106, 172, 58], [122, 188, 66], [136, 168, 64]];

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
  [124, 110, 95], [150, 134, 114], [168, 136, 98],
];

/** Earth: soft crumbs of a few sizes, a few small stones and a rootlet. */
export function dirtGround(s: Sheet): void {
  s.each((x, y) => {
    const v = s.field(x, y, 5, 5, 1) + 0.8 * s.field(x, y, 11, 11, 2);
    return v < -0.45 ? 2 : v < 0.5 ? 3 : 4;
  });
  // The shared marks are the fainter ones: they stand at every joint, and strong they would draw a grid.
  STAMP(s, SITES(s, { gap: 4.6, band: 3 }), (r, put, at) => {
    const x = Math.round(at.x), y = Math.round(at.y);
    const kind = r(), lit = Math.floor(4 * r());
    if (kind < 0.13) {
      if (at.shared) return;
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
  const r = STREAM(s.own + 7);
  WALK(9 + 13 * r(), 17 + 4 * r(), 0.3 + 0.8 * r() + 1.1 * s.variant, 6.5, 0.7, r, (x, y) => inside(s, x, y, 8));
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
  // A solid band, one pixel deeper here and there.
  s.each((x, y) => {
    const deep = UNIT(x, 1, x < 4 || x > SIDE - 5 ? s.shared : s.own) < 0.5 ? 4 : 3;
    return y >= deep ? undefined : GREEN + (s.field(x, y, 9, 4, 2, 'x') > -0.3 ? 3 : 2);
  });
  // Tufts every 3.5 px: the own ones first, then the shared ones, which hang over the left and right edges.
  for (const [seed, first, count] of [[s.own, 5.5, 7], [s.shared, -1.5, 2]] as const) {
    const r = STREAM(seed + 11);
    for (let tuft = 0; tuft < count; tuft++) {
      const root = first + 3.5 * tuft + 2 * (r() - 0.5), size = r(), blades = r() < 0.5 ? 4 : 5;
      for (let b = 0; b < blades; b++) {
        const across = b / (blades - 1) - 0.5, spread = Math.abs(across);
        const length = (5 + 6.5 * size) * (1 - 0.6 * spread) + 2 * r();
        const tone = 2 + Math.floor(3 * r());
        WALK(root + 3 * across, 4 + r(), TAU / 4 - 1.1 * across + 0.2 * (r() - 0.5), length, 0.25, r, (x, y, t) => {
          if (seed === s.own && (x < 1 || x > SIDE - 2)) return;
          s.set(x, y, GREEN + (t < 0.25 ? 3 : t > 0.75 ? Math.min(4, tone + 1) : tone));
        });
      }
    }
  }
  // A short gap between blades is deep green; a longer one lets the earth through.
  const hung = s.px.map((i) => (i >= GREEN ? 1 : 0));
  s.each((x, y) => {
    if (hung[y * SIDE + x] === 1) return undefined;
    let above = 1, below = 1;
    while (above < 4 && hung[(y - above) * SIDE + x] === 0) above++;
    while (below < 4 && hung[(y + below) * SIDE + x] === 0) below++;
    if (above + below > 4 || y + below >= SIDE) return undefined;
    return GREEN + (y < 7 || UNIT(x, y, s.shared) < 0.4 ? 2 : above === 1 ? 0 : 1);
  });
  // Two pixels of shade under the blades, on the earth.
  const grass = s.px.map((i) => (i >= GREEN ? 1 : 0));
  s.each((x, y) => {
    if (grass[y * SIDE + x] === 1) return undefined;
    if (grass[(y - 1) * SIDE + x] === 1) return 0;
    return grass[(y - 2) * SIDE + x] === 1 ? 1 : undefined;
  });
}

export type HillTile =
  | 'grass_top' | 'dirt' | 'stone' | 'gravel' | 'snow_block' | 'sand' | 'sandstone' | 'sandstone_top' | 'grass_side';

export const HILL: Readonly<Record<HillTile, Painter>> = {
  grass_top: settled('grass_top', GRASS, grassTop, () => 255),
  dirt: settled('dirt', DIRT, dirtGround),
  stone: settled('stone', STONE, stone),
  gravel: STAND_IN,
  snow_block: STAND_IN,
  sand: STAND_IN,
  sandstone: STAND_IN,
  sandstone_top: STAND_IN,
  grass_side: grassSide,
};
