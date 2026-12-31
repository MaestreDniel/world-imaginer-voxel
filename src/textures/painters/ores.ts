/**
 * The ores (SP8b1 spec §4.3): each is its host rock's own tile with the mineral laid over it, so the rock goes on from block
 * to block without a joint. No mark touches the outer ring, and the variants lay theirs in different places.
 */
import { detCos, detSin } from '../../core/detMath';
import type { FlatColor } from '../flatColors';
import { seedOf, stream, tileNoise, unit } from './core/noise';
import { N } from './core/sheet';
import type { Painter } from './core/standIn';
import { CAVE } from './cave';
import { HILL } from './hill';

const COS = detCos;
const SIN = detSin;
const SEED = seedOf;
const STREAM = stream;
const NOISE = tileNoise;
const UNIT = unit;
const SIDE = N;
const HILL_PAINTERS = HILL;
const CAVE_PAINTERS = CAVE;

type Ore = 'coal' | 'iron' | 'copper' | 'gold' | 'lapis' | 'diamond' | 'ruby';
type Host = 'stone' | 'deepslate';

type Chance = () => number;
type Put = (x: number, y: number, v: number) => void;

const TAU = 6.283185307179586;
const between = (r: Chance, lo: number, hi: number): number => lo + (hi - lo) * r();

/** No mineral on the pixel. */
const NONE = 255;
/** The rock's shade beside the mineral; the mineral in shade, plain, lit and gleaming; its companion, dark and light. */
const SHADE = 0, DARK = 1, BODY = 2, LIT = 3, GLEAM = 4, MATE = 5, MATE_LIT = 6;

/** Six colours a mineral, from DARK to MATE_LIT. */
const COLOURS: Readonly<Record<Ore, readonly FlatColor[]>> = {
  // Pitch coal: black with a cold gloss.
  coal: [[22, 21, 26], [38, 37, 44], [66, 66, 77], [138, 141, 154], [30, 29, 35], [52, 51, 60]],
  // Pale iron in its own rust.
  iron: [[152, 136, 126], [200, 187, 174], [224, 215, 204], [248, 245, 238], [98, 58, 44], [134, 82, 60]],
  // Native copper going green.
  copper: [[142, 62, 34], [198, 94, 48], [230, 132, 76], [252, 188, 138], [44, 118, 96], [86, 168, 136]],
  gold: [[164, 104, 18], [222, 160, 30], [248, 202, 62], [255, 240, 158], [190, 128, 22], [236, 182, 44]],
  // Lazurite with flecks of pyrite.
  lapis: [[22, 38, 104], [36, 64, 160], [62, 100, 206], [122, 156, 236], [204, 170, 84], [236, 212, 134]],
  diamond: [[92, 150, 186], [148, 208, 228], [200, 238, 246], [255, 255, 255], [118, 178, 208], [226, 248, 252]],
  // Crimson, on the pink side: the copper is orange.
  ruby: [[104, 8, 38], [172, 16, 56], [222, 42, 86], [255, 164, 184], [136, 10, 46], [244, 92, 126]],
};

const SHADE_OF: Readonly<Record<Host, FlatColor>> = { stone: [102, 100, 98], deepslate: [40, 39, 56] };

/** What the dark slate asks for: the coal blacker with a stronger gloss, the lapis lighter. */
const IN_SLATE: Readonly<Partial<Record<Ore, readonly FlatColor[]>>> = {
  coal: [[10, 9, 13], [20, 19, 25], [48, 48, 60], [156, 160, 178], [14, 13, 18], [34, 34, 43]],
  lapis: [[30, 50, 130], [46, 78, 186], [78, 118, 224], [142, 174, 244], [204, 170, 84], [236, 212, 134]],
};

// ---------------------------------------------------------------- shapes

/** The way to the light, the same for the marks of a tile. */
const LX = -0.6, LY = -0.8;

type Point = readonly [x: number, y: number];

/** A cut stone: a convex outline, clockwise as seen, whose sides rise to a flat table; `table` 1 has none, 0 is all table. */
function gem(outline: readonly Point[], table: number, top: number, put: Put, lean = 0): void {
  const cx = outline.reduce((a, p) => a + p[0], 0) / outline.length + lean * LX;
  const cy = outline.reduce((a, p) => a + p[1], 0) / outline.length + lean * LY;
  const sides = outline.map((p, i) => {
    const q = outline[(i + 1) % outline.length]!;
    const dx = q[0] - p[0], dy = q[1] - p[1], len = Math.sqrt(dx * dx + dy * dy);
    const nx = -dy / len, ny = dx / len; // inwards
    const room = (cx - p[0]) * nx + (cy - p[1]) * ny;
    const facing = -(nx * LX + ny * LY);
    return { p, nx, ny, room, tone: facing > 0.35 ? LIT : facing < -0.3 ? DARK : BODY };
  });
  for (let y = 0; y < SIDE; y++) for (let x = 0; x < SIDE; x++) {
    let low = Infinity, tone = BODY;
    for (const s of sides) {
      const h = ((x - s.p[0]) * s.nx + (y - s.p[1]) * s.ny) / s.room;
      if (h < low) { low = h; tone = s.tone; }
    }
    if (low >= 0) put(x, y, low > table ? top : tone);
  }
}

/** A pixel set's relief: lit on the side of the light, dark on the other. */
function relief(mask: Uint8Array, put: Put, deep = 1.5): void {
  const on = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < SIDE && y < SIDE && mask[SIDE * y + x] === 1;
  for (let y = 0; y < SIDE; y++) for (let x = 0; x < SIDE; x++) {
    if (!on(x, y)) continue;
    const toLight = on(Math.round(x + deep * LX), Math.round(y + deep * LY));
    const away = on(Math.round(x - deep * LX), Math.round(y - deep * LY));
    put(x, y, !away ? DARK : !toLight ? LIT : BODY);
  }
}

/** Balls run together into one body. */
function balls(list: readonly (readonly [x: number, y: number, r: number])[], seed: number, uneven: number): Uint8Array {
  const mask = new Uint8Array(SIDE * SIDE);
  for (let y = 0; y < SIDE; y++) for (let x = 0; x < SIDE; x++) {
    let f = 0;
    for (const [a, b, r] of list) {
      const d = ((x - a) * (x - a) + (y - b) * (y - b)) / (r * r);
      f += 1 / (d * d + 0.01);
    }
    if (f * (1 + uneven * NOISE(x, y, 9, 9, seed)) >= 1) mask[SIDE * y + x] = 1;
  }
  return mask;
}

/** `count` places at least `gap` apart and `margin` inside the edge. */
function places(r: Chance, count: number, gap: number, margin: number): Point[] {
  const out: Point[] = [];
  let need = gap;
  for (let tries = 0; out.length < count && tries < 4000; tries++) {
    if (tries % 200 === 199) need *= 0.93;
    const x = between(r, margin, SIDE - 1 - margin), y = between(r, margin, SIDE - 1 - margin);
    if (out.every(([a, b]) => (x - a) * (x - a) + (y - b) * (y - b) >= need * need)) out.push([x, y]);
  }
  return out;
}

// ---------------------------------------------------------------- the minerals

/** Each mineral has its own shape: the user's choice of three styles. */
const SHAPES: Readonly<Record<Ore, (r: Chance, put: Put, host: Host) => void>> = {
  // Rounded lumps heaped by twos and threes, each with a small hard gloss.
  coal: (r, put) => {
    for (const [x, y] of places(r, 3, 16.5, 6)) {
      const way = TAU * r();
      for (let k = 2; k >= 0; k--) {
        const a = way + k * 2.1, far = k === 0 ? 0 : 3.9, radius = k === 0 ? between(r, 3.6, 4.2) : between(r, 2.5, 3.1);
        const cx = x + far * COS(a), cy = y + far * SIN(a);
        const lump = balls([[cx, cy, radius]], Math.floor(1e6 * r()), 0.5);
        lump.forEach((v, i) => { if (v === 1) for (const [p, q] of [[0, 1], [1, 0]] as const) put((i % SIDE) + p, Math.floor(i / SIDE) + q, DARK); });
        relief(lump, put, 1.2);
        put(Math.round(cx - 0.32 * radius), Math.round(cy - 0.42 * radius), GLEAM);
        if (k === 0) put(Math.round(cx - 0.32 * radius) + 1, Math.round(cy - 0.42 * radius), GLEAM);
      }
    }
  },
  // Pale ragged metal, pitted and half eaten by its own rust.
  iron: (r, put) => {
    places(r, 3, 16.5, 6).forEach(([x, y], k) => {
      const a = TAU * r(), seed = Math.floor(1e6 * r()), far = between(r, 3.8, 4.6);
      const list: [number, number, number][] = [[x, y, between(r, 2.7, 3.1)], [x + far * COS(a), y + far * SIN(a), between(r, 1.8, 2.4)]];
      if (k < 2) list.push([x + 4.2 * COS(a + 2.2), y + 4.2 * SIN(a + 2.2), 1.8]);
      const rust = (p: number, q: number): number => (NOISE(p, q, 13, 13, seed + 4) < 0 ? MATE : MATE_LIT);
      balls(list.map(([p, q, s]) => [p + 0.4, q + 0.6, s + 0.6] as const), seed, 1.3).forEach((v, i) => {
        if (v === 1) put(i % SIDE, Math.floor(i / SIDE), rust(i % SIDE, Math.floor(i / SIDE)));
      });
      const metal = balls(list, seed, 1.1);
      metal.forEach((v, i) => { if (v === 1 && NOISE(i % SIDE, Math.floor(i / SIDE), 12, 12, seed + 7) > 0.5) metal[i] = 0; });
      relief(metal, put, 1.2);
      put(Math.round(x - 1), Math.round(y - 1), GLEAM);
    });
  },
  // Knobbly branches of metal, green where the damp has reached them.
  copper: (r, put) => {
    for (const [x, y] of places(r, 3, 16.5, 6)) {
      const seed = Math.floor(1e6 * r()), way = TAU * r();
      const list: [number, number, number][] = [[x, y, 2.6]];
      for (let k = 0; k < 3; k++) {
        const a = way + k * between(r, 1.8, 2.4);
        list.push([x + 3.4 * COS(a), y + 3.4 * SIN(a), 1.9]);
        if (k < 2) list.push([x + 6 * COS(a + 0.4), y + 6 * SIN(a + 0.4), 1.5]);
      }
      const body = balls(list, seed, 0.3);
      relief(body, put, 1.2);
      body.forEach((v, i) => {
        const p = i % SIDE, q = Math.floor(i / SIDE);
        if (v === 1 && NOISE(p, q, 7, 7, seed + 1) > 0.32) put(p, q, UNIT(i, seed) < 0.45 ? MATE : MATE_LIT);
      });
      put(Math.round(x - 1), Math.round(y - 1), GLEAM);
    }
  },
  // Thin leaves of gold, two or three nearly side by side, one flank bright. On the dark slate no group has three: seen from
  // afar, so much bright gold would lift the whole tile.
  gold: (r, put, host) => {
    places(r, 4, 15, 5.5).forEach(([x, y], group) => {
      const way = TAU * r(), count = group === 0 && host === 'stone' ? 3 : 2;
      for (let k = 0; k < count; k++) {
        const a = way + 0.5 * (k - 0.5) + between(r, -0.25, 0.25), long = k === 1 ? between(r, 9, 11) : between(r, 5.5, 7.5), cos = COS(a), sin = SIN(a);
        const off = 3.6 * (k - (count - 1) / 2), slide = between(r, -2, 2);
        const cx = x + slide * cos - off * sin, cy = y + slide * sin + off * cos, thick = k === 1 ? 1.7 : 1.35;
        for (let j = -7; j <= 7; j++) for (let i = -7; i <= 7; i++) {
          const p = Math.round(cx) + i, q = Math.round(cy) + j;
          const u = (p - cx) * cos + (q - cy) * sin, v = (q - cy) * cos - (p - cx) * sin;
          const half = thick * (1 - (2.6 * u * u) / (long * long));
          if (Math.abs(v) > half || Math.abs(u) > long / 2) continue;
          const up = v * (cos * LY - sin * LX); // over 0 on the flank to the light
          put(p, q, up > 0.55 ? (Math.abs(u + 0.8) < 1.1 ? GLEAM : LIT) : up < -0.75 ? DARK : up > -0.2 ? LIT : BODY);
        }
      }
    });
  },
  // Soft-edged clouds of blue, mottled, with flecks of pyrite.
  lapis: (r, put) => {
    for (const [x, y] of places(r, 3, 16.5, 6)) {
      const a = TAU * r(), seed = Math.floor(1e6 * r());
      const cloud = balls([[x, y, 3.9], [x + 4 * COS(a), y + 4 * SIN(a), 2.7]], seed, 1.6);
      cloud.forEach((v, i) => {
        if (v === 0) return;
        const p = i % SIDE, q = Math.floor(i / SIDE), h = NOISE(p, q, 10, 10, seed + 2) + 0.5 * NOISE(p, q, 16, 16, seed + 3);
        put(p, q, h < -0.45 ? DARK : h < 0.35 ? BODY : h < 0.95 ? LIT : GLEAM);
      });
      for (let k = 0; k < 3; k++) {
        const p = Math.round(x + between(r, -2.6, 2.6)), q = Math.round(y + between(r, -2.6, 2.6));
        put(p, q, MATE_LIT);
        if (k < 2) put(p + (k === 0 ? 1 : 0), q + k, MATE);
      }
    }
  },
  // Sharp double pyramids, tall and icy.
  diamond: (r, put) => {
    places(r, 5, 12.5, 5).forEach(([x, y], k) => {
      const high = k < 2 ? 5.2 : k < 4 ? 3.9 : 3, wide = 0.74 * high, a = between(r, -0.45, 0.45), cos = COS(a), sin = SIN(a);
      const at = (u: number, v: number): Point => [x + u * cos - v * sin, y + u * sin + v * cos];
      const waist = -0.16 * high;
      gem([at(0, -high), at(wide, waist), at(0, high), at(-wide, waist)], 1, LIT, put, 0.9);
      // The edge that catches the light, from the tip down.
      for (let t = 0; t < 0.55 * high; t += 0.5) {
        const [p, q] = at(-0.3 * t * 0.4, -high + 1 + t);
        put(Math.round(p), Math.round(q), GLEAM);
      }
    });
  },
  // Six-sided tablets with a bright flat face, as corundum grows.
  ruby: (r, put) => {
    places(r, 4, 15, 5.2).forEach(([x, y], k) => {
      const radius = k < 2 ? between(r, 5.1, 5.6) : between(r, 3.5, 4), turn = TAU * r(), squash = between(r, 0.78, 0.92), lie = TAU * r();
      const cos = COS(lie), sin = SIN(lie);
      gem(Array.from({ length: 6 }, (_, i) => {
        const a = turn + (TAU * i) / 6, u = radius * COS(a), v = radius * squash * SIN(a);
        return [x + u * cos - v * sin, y + u * sin + v * cos] as const;
      }), 0.46, MATE_LIT, put, 0.4);
      put(Math.round(x - 1), Math.round(y - 1), GLEAM);
      if (k < 2) put(Math.round(x), Math.round(y - 1), GLEAM);
    });
  },
};

// ---------------------------------------------------------------- the tiles

/**
 * Each variant's layout, by the number that names its stream: picked once out of 2,000, so the game searches for nothing.
 * None puts mineral on the outer ring. An ore's variants lie within 1.8 of each other in mean colour, and were
 * chosen to share as few places as they can and to leave little of a bare band along the tile's edge, which would show as
 * a grid; some of both remains.
 */
const LAYOUTS: Readonly<Record<Host, Readonly<Record<Ore, readonly number[]>>>> = {
  stone: {
    coal: [1067, 3, 8],
    iron: [1577, 756, 1747],
    copper: [916, 1223, 1314],
    gold: [460, 768, 1831],
    lapis: [168, 1333, 1420],
    diamond: [248, 296, 597],
    ruby: [1597, 307, 1621],
  },
  // Four, as deepslate never turns; the fourth lies on the rock's first drawing again.
  deepslate: {
    coal: [914, 1668, 790, 583],
    iron: [930, 113, 2, 1951],
    copper: [1434, 1536, 501, 1928],
    gold: [184, 713, 955, 1696],
    lapis: [1030, 342, 1000, 1997],
    diamond: [1281, 888, 1561, 1201],
    ruby: [1066, 168, 1943, 817],
  },
};

/** The mineral of one layout and the rock's shade beside it, as palette indices, NONE on bare rock. */
function oreMarks(ore: Ore, host: Host, variant: number, layout: number): Uint8Array {
  const px = new Uint8Array(SIDE * SIDE).fill(NONE);
  SHAPES[ore](STREAM(SEED(`ore/2/${ore}/${host}/${variant}/${layout}`)), (x, y, v) => { px[SIDE * y + x] = v; }, host);
  // The shade falls on the side away from the light: the mineral lies in the rock, not on it.
  const mineral = px.slice();
  for (let y = 1; y < SIDE - 1; y++) for (let x = 1; x < SIDE - 1; x++) {
    const i = SIDE * y + x;
    if (mineral[i] === NONE && (mineral[i - SIDE] !== NONE || mineral[i - 1] !== NONE)) px[i] = SHADE;
  }
  return px;
}

/** The ore's tiles: `rock` is the host's painted variants. */
function paintOre(ore: Ore, host: Host, rock: readonly Uint8Array[]): readonly Uint8Array[] {
  const colours = [SHADE_OF[host], ...((host === 'deepslate' ? IN_SLATE[ore] : undefined) ?? COLOURS[ore])];
  return LAYOUTS[host][ore].map((layout, v) => {
    const out = rock[v % rock.length]!.slice();
    oreMarks(ore, host, v, layout).forEach((c, i) => { if (c !== NONE) out.set(colours[c]!, 4 * i); });
    return out;
  });
}

const inStone = (ore: Ore): Painter => () => paintOre(ore, 'stone', HILL_PAINTERS.stone('stone'));
const inDeepslate = (ore: Ore): Painter => () => paintOre(ore, 'deepslate', CAVE_PAINTERS.deepslate('deepslate'));

export type OreTile = `${'' | 'deepslate_'}${Ore}_ore`;

export const ORE_PAINTERS: Readonly<Record<OreTile, Painter>> = {
  coal_ore: inStone('coal'),
  iron_ore: inStone('iron'),
  copper_ore: inStone('copper'),
  gold_ore: inStone('gold'),
  lapis_ore: inStone('lapis'),
  diamond_ore: inStone('diamond'),
  ruby_ore: inStone('ruby'),
  deepslate_coal_ore: inDeepslate('coal'),
  deepslate_iron_ore: inDeepslate('iron'),
  deepslate_copper_ore: inDeepslate('copper'),
  deepslate_gold_ore: inDeepslate('gold'),
  deepslate_lapis_ore: inDeepslate('lapis'),
  deepslate_diamond_ore: inDeepslate('diamond'),
  deepslate_ruby_ore: inDeepslate('ruby'),
};
