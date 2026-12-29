/** The painters of the looks chosen from the options page: the wools, obsidian and dripstone (SP8a spec §2.4, §4.4). */
import { detCos, detExp, detSin, detSmoothstep } from '../../core/detMath';
import type { TileName } from '../../core/tiles';
import type { FlatColor } from '../flatColors';
import { TILE_INFO } from '../layers';
import { sites, stamp, walk, type Site } from './core/marks';
import { stream, tileNoise, unit } from './core/noise';
import { settle, toneRamp, toRgba, type Ramp } from './core/palette';
import { edgeDistance, N, sheet, turnPoint, type Sheet } from './core/sheet';
import type { Painter } from './core/standIn';

const COS = detCos;
const SIN = detSin;
const EXP = detExp;
const SMOOTHSTEP = detSmoothstep;
const INFO = TILE_INFO;
const SITES = sites;
const STAMP = stamp;
const WALK = walk;
const STREAM = stream;
const NOISE = tileNoise;
const UNIT = unit;
const SETTLE = settle;
const TONES = toneRamp;
const RGBA = toRgba;
const EDGE = edgeDistance;
const SIDE = N;
const LAST = SIDE - 1;
const SHEET = sheet;
const TURN = turnPoint;

export type LookTile =
  | 'white_wool' | 'orange_wool' | 'magenta_wool' | 'light_blue_wool' | 'yellow_wool' | 'lime_wool' | 'pink_wool'
  | 'gray_wool' | 'light_gray_wool' | 'cyan_wool' | 'purple_wool' | 'blue_wool' | 'brown_wool' | 'green_wool'
  | 'red_wool' | 'black_wool' | 'dripstone_top' | 'obsidian' | 'dripstone_block';

type Chance = () => number;

const TAU = 6.283185307179586;
/** A variant's own marks stand at least this far inside the edge. */
const CLEAR_OF_EDGE = 4.5;

/** Which drawing of each look is used: picked by eye among those that keep the tile rules. */
const DRAWING = { felt: 137, dripstone_block: 457, dripstone_top: 84, obsidian: 1796 } as const;

const between = (r: Chance, lo: number, hi: number): number => lo + (hi - lo) * r();
const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
const wrapped = (v: number): number => v - SIDE * Math.floor(v / SIDE);
const pixel = (x: number, y: number): number => SIDE * wrapped(y) + wrapped(x);

/** The sheets of a look's variants. */
function sheetsOf(look: keyof typeof DRAWING, variants: number): readonly Sheet[] {
  return Array.from({ length: variants }, (_, v) => SHEET(look, v, DRAWING[look]));
}

/** The drawings in the colours of one ramp, settled on the tile's target. */
function coloured(tile: TileName, ramp: Ramp, drawings: readonly Uint8Array[]): readonly Uint8Array[] {
  const settled = SETTLE(ramp, drawings, INFO[tile].target);
  return drawings.map((px) => RGBA(px, settled));
}

/**
 * A speck for every pixel of every variant, −0.5 … 0.5 or a little more. The outer `rim` rings are the same in all
 * variants, on a turning tile after each quarter turn too. Inside, the variants' specks add up to nothing at every
 * pixel: no place is light or dark in all of them, so the inside draws no lattice on a wall, and only the rim comes
 * back at every block. Rim and inside each have mean 0, or the rim would frame every block.
 */
function specks(sheets: readonly Sheet[], rim: number, turned: boolean): readonly Float64Array[] {
  const n = sheets.length, even = Math.sqrt(n / (n - 1)); // keeps the contrast of the rim
  const out = sheets.map(() => new Float64Array(SIDE * SIDE));
  for (let y = 0; y < SIDE; y++) for (let x = 0; x < SIDE; x++) {
    const i = pixel(x, y);
    if (EDGE(x, y) < rim) {
      // The four places a turning pixel takes have one speck.
      const place = turned ? Math.min(...[0, 1, 2, 3].map((q) => pixel(...TURN(x, y, q)))) : i;
      const v = UNIT(place, 0, sheets[0]!.shared) - 0.5;
      for (const o of out) o[i] = v;
      continue;
    }
    const own = sheets.map((s) => UNIT(i, 0, s.own));
    const mean = own.reduce((a, b) => a + b, 0) / n;
    own.forEach((v, k) => { out[k]![i] = even * (v - mean); });
  }
  for (const o of out) for (const onRim of [true, false]) {
    const part = Array.from(o.keys()).filter((i) => EDGE(i % SIDE, Math.floor(i / SIDE)) < rim === onRim);
    const mean = part.reduce((sum, i) => sum + o[i]!, 0) / part.length;
    for (const i of part) o[i]! -= mean;
  }
  return out;
}

// ---------------------------------------------------------------- the wools

/** Dark loose fibre, two thinner places, the body, two thicker places, light loose fibre: lightness and warmth. */
const FELT_TONES = [[-0.054, -1], [-0.03, -1], [-0.014, -1], [0, 0], [0.014, 1], [0.03, 1], [0.052, 1]] as const;

/** One wool's tones; a dark dye needs wider steps, or its fibres would not show. */
function woolRamp(dye: FlatColor): Ramp {
  const light = (0.2126 * dye[0] + 0.7152 * dye[1] + 0.0722 * dye[2]) / 255;
  const wide = 1.5 - 0.5 * SMOOTHSTEP(0.08, 0.4, light);
  return TONES(dye, FELT_TONES.map(([lightness, warmth]) => [wide * lightness, warmth]));
}

/** How the fibres of a pixel near the edge lie, beyond what the noise says: with the side they are at, since blocks turn. */
const sideways = (x: number, y: number): number =>
  EDGE(x, y) < CLEAR_OF_EDGE && Math.min(x, LAST - x) < Math.min(y, LAST - y) ? TAU / 4 : 0;

/** Where the loose fibres lie, about five by five: some on the edges, the same on every block, and four by four inside. */
function fibresOf(s: Sheet): readonly Site[] {
  const onEdges = SITES(s, { gap: 9, band: CLEAR_OF_EDGE, salt: 3 }).filter((at) => at.shared);
  const r = STREAM(s.own + 3), cell = (LAST - 2 * CLEAR_OF_EDGE) / 4;
  const inside = Array.from({ length: 16 }, (_, i): Site => ({
    x: CLEAR_OF_EDGE + cell * ((i % 4) + r()), y: CLEAR_OF_EDGE + cell * (Math.floor(i / 4) + r()), q: 0,
    seed: Math.floor(4294967296 * r()), shared: false,
  }));
  return [...onEdges, ...inside];
}

function drawFelt(): readonly Uint8Array[] {
  const sheets = sheetsOf('felt', INFO.white_wool.variants);
  const grain = specks(sheets, 3, true);
  return sheets.map((s, v) => {
    // The pressed ground: each pixel takes the specks of the five along the way its fibres lie.
    s.each((x, y) => {
      const way = 1.1 + 3.4 * s.field(x, y, 5, 5, 1) + sideways(x, y);
      const cos = COS(way), sin = SIN(way);
      let sum = 0;
      for (let t = -2; t <= 2; t++) sum += grain[v]![pixel(Math.round(x + t * cos), Math.round(y + t * sin))]!;
      const thick = sum / 1.45 + 0.1 * s.field(x, y, 4, 4, 2), far = Math.abs(thick);
      return 3 + Math.sign(thick) * (far > 0.52 ? 2 : far > 0.2 ? 1 : 0);
    });
    // Loose fibres on it, one in five left out, each thinner towards its tip. Those on every block are fainter.
    STAMP(s, fibresOf(s), (r, put, at) => {
      if (r() < 0.2) return;
      const light = at.seed % 3 !== 0, angle = TAU * r(), length = between(r, 3.5, 7);
      const [root, tip] = light ? [at.shared ? 5 : 6, at.shared ? 4 : 5] : [at.shared ? 1 : 0, at.shared ? 2 : 1];
      WALK(at.x - (COS(angle) * length) / 2, at.y - (SIN(angle) * length) / 2, angle, length, 0.6, r,
        (x, y, t) => put(x, y, t < 0.7 ? root : tip));
    });
    return s.px;
  });
}

let felt: readonly Uint8Array[] | undefined;

// Pressed wool, almost smooth, with short loose fibres that cross in every direction.
const wool: Painter = (tile) => {
  felt ??= drawFelt(); // one drawing for the 16 colours
  return coloured(tile, woolRamp(INFO[tile].target), felt);
};

// ---------------------------------------------------------------- dripstone

/** The bottom of a pore, then the stone from dark to light; the second is also a shallow pore's. */
const DRIPSTONE: Ramp = [[98, 71, 73], [117, 88, 81], [134, 104, 87], [147, 117, 94], [159, 130, 102], [173, 146, 115], [192, 168, 136]];
const BODY = 3.1;

/** The blur's reach in pixels, and its weights: a sharp middle on a broad skirt, their squares adding up to 1. */
const REACH = 5;
const BLUR = blurKernel();

function blurKernel(): Float64Array {
  const width = 2 * REACH + 1, out = new Float64Array(width * width);
  for (const [sigma, share] of [[1.9, 0.55], [0.75, 0.7]] as const) {
    const part = out.map((_, i) => {
      const dx = (i % width) - REACH, dy = Math.floor(i / width) - REACH;
      return EXP(-(dx * dx + dy * dy) / (2 * sigma * sigma));
    });
    const size = Math.sqrt(part.reduce((sum, w) => sum + w * w, 0));
    part.forEach((w, i) => { out[i]! += (share * w) / size; });
  }
  const size = Math.sqrt(out.reduce((sum, w) => sum + w * w, 0));
  return out.map((w) => w / size);
}

/** The even stone, as tones for the marks to change: fine grain, softly limited so that no speck stands out. */
function stoneGrain(sheets: readonly Sheet[], turned: boolean): readonly Float64Array[] {
  return specks(sheets, 3, turned).map((raw) => raw.map((_, i) => {
    const x = i % SIDE, y = Math.floor(i / SIDE);
    let sum = 0, k = 0;
    for (let dy = -REACH; dy <= REACH; dy++) for (let dx = -REACH; dx <= REACH; dx++) sum += BLUR[k++]! * raw[pixel(x + dx, y + dy)]!;
    const v = Math.sqrt(12) * sum; // deviation 1
    const faint = 0.85 + 0.15 * SMOOTHSTEP(0, 5, EDGE(x, y)); // the rim comes back at every block
    return BODY + (1.15 * faint * v) / (1 + 0.25 * Math.abs(v));
  }));
}

/**
 * Hands out places inside the tile, never two in one row or one column. Of a few free ones it takes the farthest from
 * the caller's `others`.
 */
function placer(r: Chance): (others: readonly (readonly [number, number])[]) => readonly [number, number] {
  const free = (): number[] => Array.from({ length: SIDE }, (_, i) => i).filter((i) => Math.min(i + 0.5, SIDE - 0.5 - i) >= CLEAR_OF_EDGE);
  const columns = free(), rows = free();
  return (others) => {
    let best = [0, 0] as readonly [number, number], room = -1;
    for (let k = 0; k < 16; k++) {
      const i = Math.floor(r() * columns.length), j = Math.floor(r() * rows.length);
      const near = Math.min(SIDE * SIDE, ...others.map(([x, y]) => (x - columns[i]!) * (x - columns[i]!) + (y - rows[j]!) * (y - rows[j]!)));
      if (near > room) { room = near; best = [i, j]; }
    }
    return [columns.splice(best[0], 1)[0]!, rows.splice(best[1], 1)[0]!];
  };
}

/** The four sides of a pixel, clockwise from the right. */
const SIDES = [[1, 0], [0, 1], [-1, 0], [0, -1]] as const;

/** A pore of up to four pixels, one eaten into the next, with a pale lip on the side `lit`. */
function pore(s: Sheet, r: Chance, [x, y]: readonly [number, number], size: number, lit: number): void {
  const hole: [number, number][] = [[x, y]];
  for (let tries = 0; hole.length < size && tries < 12; tries++) {
    const [a, b] = hole[Math.floor(r() * hole.length)]!, [dx, dy] = SIDES[Math.floor(4 * r())]!;
    const next: [number, number] = [a + dx, b + dy];
    if (EDGE(...next) >= CLEAR_OF_EDGE - 0.5 && !hole.some(([c, d]) => c === next[0] && d === next[1])) hole.push(next);
  }
  const [lx, ly] = SIDES[lit]!;
  for (const [a, b] of hole) s.set(a + lx, b + ly, 5);
  hole.forEach(([a, b], i) => s.set(a, b, size > 2 && i < 2 ? 0 : 1));
}

/** Rounds the tones onto the sheet; the darkest colour is left to the pores. */
function lay(s: Sheet, tones: Float64Array): void {
  s.each((x, y) => clamp(Math.round(tones[pixel(x, y)]!), 1, 6));
}

const PORES = [7, 9, 5] as const;
const LINES = [7, 5, 8] as const;

// Even stone of fine grain, with small pores and short, faint growth lines.
const dripstoneBlock: Painter = (tile) => {
  const sheets = sheetsOf('dripstone_block', INFO[tile].variants), grain = stoneGrain(sheets, false);
  const r = STREAM(sheets[0]!.shared + 1);
  const forPore = placer(r), forLine = placer(r);
  sheets.forEach((s, v) => {
    const tones = grain[v]!, pores: (readonly [number, number])[] = [], lines: (readonly [number, number])[] = [];
    for (let i = 0; i < PORES[v]!; i++) pores.push(forPore(pores));
    for (let i = 0; i < LINES[v]!; i++) {
      const at = forLine([...lines, ...pores]), angle = TAU * r(), length = between(r, 4, 7.5);
      lines.push(at);
      const line = new Set<number>();
      WALK(at[0] - (COS(angle) * length) / 2, at[1] - (SIN(angle) * length) / 2, angle, length, 0.4, r, (x, y) => {
        if (EDGE(x, y) >= 1) line.add(pixel(x, y));
      });
      for (const p of line) {
        tones[p]! += 0.8;
        if (!line.has(p + SIDE)) tones[p + SIDE]! -= 0.4; // the faint dark foot
      }
    }
    lay(s, tones);
    pores.forEach((at, i) => pore(s, r, at, i < 2 ? 4 - i : 1 + Math.floor(2 * r()), 1));
  });
  return coloured(tile, DRIPSTONE, sheets.map((s) => s.px));
};

// The same stone cut across: faint growth rings round a point that is off centre.
const dripstoneTop: Painter = (tile) => {
  const sheets = sheetsOf('dripstone_top', INFO[tile].variants), grain = stoneGrain(sheets, true);
  const r = STREAM(sheets[0]!.shared + 1), place = placer(r);
  sheets.forEach((s, v) => {
    const tones = grain[v]!, rings = v === 1 ? 4 : 3;
    const heading = TAU * r(), off = between(r, 2.5, 4);
    const cx = LAST / 2 + off * COS(heading), cy = LAST / 2 + off * SIN(heading);
    const widest = LAST / 2 - off - 1, first = between(r, 2, 3);
    s.each((x, y) => {
      if (EDGE(x, y) < 2) return undefined;
      const dx = x - cx, dy = y - cy;
      const reach = Math.sqrt(dx * dx + dy * dy) + 1.1 * NOISE(x, y, 4, 4, s.own + 1);
      for (let k = 0; k < rings; k++) {
        const from = reach - (first + ((widest - first) * k) / (rings - 1));
        if (Math.abs(from) >= 1 || NOISE(x, y, 5, 5, s.own + 2 + k) < -0.15) continue; // a ring is broken here and there
        // As much dark as light, or the rings would make a pale disc on every block.
        tones[pixel(x, y)]! += from >= 0 ? 0.7 : -0.7;
      }
      return undefined;
    });
    lay(s, tones);
    const pores: (readonly [number, number])[] = [];
    for (let i = 0; i < 4; i++) {
      pores.push(place(pores));
      pore(s, r, pores[i]!, 1 + (i % 3), Math.floor(4 * r()));
    }
  });
  return coloured(tile, DRIPSTONE, sheets.map((s) => s.px));
};

// ---------------------------------------------------------------- obsidian

/** Black glass to dull violet; the last is the gleam's. */
const GLASS: Ramp = [[13, 5, 26], [21, 10, 37], [28, 14, 47], [36, 19, 58], [47, 27, 72], [62, 40, 92]];

/** The scar of one flake: its middle before its turn `q`, and the way the blow went. */
interface Shell {
  readonly x: number;
  readonly y: number;
  readonly q: number;
  readonly radius: number;
  readonly squash: number;
  readonly cos: number;
  readonly sin: number;
  readonly tone: number;
  /** How strong its light is. */
  readonly force: number;
}

function shell(r: Chance, own: boolean): Shell {
  const radius = own ? between(r, 3, 5.4) : between(r, 2.6, 4), angle = TAU * r();
  // An own scar lies whole inside the outer ring; the shared ones lie where those do not reach.
  const from = own ? Math.max(CLEAR_OF_EDGE - 0.5, radius + 1) : -0.5, to = LAST - from;
  let x = between(r, from, to), y = between(r, from, to);
  while (!own && EDGE(x, y) > 6) { x = between(r, from, to); y = between(r, from, to); }
  return {
    x, y, q: 0, radius, squash: between(r, 0.7, 1),
    cos: COS(angle), sin: SIN(angle), tone: own ? between(r, -0.5, 0.5) : between(r, -0.3, 0.3),
    force: own ? 1 : 0.8,
  };
}

/**
 * Gives each pixel of a scar once, unwrapped: how far out it lies, 0 in the middle and 1 at the rim; how far from the
 * blow, 0 … 1; and how many pixels to the side of the blow's way.
 */
function strike(h: Shell, put: (x: number, y: number, out: number, reach: number, side: number) => void): void {
  const [cx, cy] = TURN(h.x, h.y, h.q), far = Math.ceil(1.2 * h.radius);
  for (let y = Math.floor(cy) - far; y <= cy + far; y++) for (let x = Math.floor(cx) - far; x <= cx + far; x++) {
    let dx = x - cx, dy = y - cy;
    for (let q = 0; q < h.q; q++) [dx, dy] = [dy, -dx];
    const along = (dx * h.cos + dy * h.sin) / h.radius, side = (dy * h.cos - dx * h.sin) / h.radius;
    const across = side / (h.squash * (1 + 0.15 * along)); // narrow at the blow, broad at the far end
    const out = along * along + across * across;
    if (out <= 1) put(x, y, out, Math.sqrt((along + 1) * (along + 1) + side * side) / 2, side * h.radius);
  }
}

/**
 * The light on a scar, in tones: it rises from the dark hollow by the blow to the far end, and there a crescent one
 * pixel wide stands a clear step above it. Without that step a scar rounds to one or two tones and cannot be read.
 */
function sheen(h: Shell, out: number, reach: number): number {
  const lit = reach > 0.7 && h.radius * (1 - Math.sqrt(out)) < 1.1;
  return h.force * (2.8 * reach - 1.6 + (lit ? 0.7 : 0));
}
const glass = (tone: number): number => clamp(Math.round(2 + tone), 0, 4);

/** The 60 scars that every block has, each of 15 once a quarter turn: smaller and in weaker light. */
function sharedScars(seed: number): Uint8Array {
  const r = STREAM(seed), px = new Uint8Array(SIDE * SIDE).fill(2);
  for (let k = 0; k < 15; k++) {
    const h = shell(r, false), nearest = new Float64Array(SIDE * SIDE).fill(Infinity);
    // Where two turns of one scar overlap, the nearer wins, so the picture is the same after each turn.
    for (let q = 0; q < 4; q++) strike({ ...h, q }, (x, y, out, reach) => {
      const i = pixel(x, y);
      if (out >= nearest[i]!) return;
      nearest[i] = out;
      px[i] = glass(h.tone + sheen(h, out, reach));
    });
  }
  return px;
}

/** How many scars are a variant's own. */
const OWN_SCARS = 90;

// Volcanic glass chipped into many small curved flakes, very close dark tones, a faint gleam now and then.
const obsidian: Painter = (tile) => {
  const sheets = sheetsOf('obsidian', INFO[tile].variants), shared = sharedScars(sheets[0]!.shared);
  sheets.forEach((s, v) => {
    s.px.set(shared);
    const r = STREAM(s.own);
    // Each flake struck off cuts into the scars before it.
    for (let k = 1; k <= OWN_SCARS; k++) {
      const h = shell(r, true), gleams = v === 1 && k === OWN_SCARS;
      strike(h, (x, y, out, reach, side) => {
        const gleam = gleams && out > 0.6 && reach > 0.7 && Math.abs(side) < 2;
        s.set(x, y, gleam ? (Math.abs(side) < 1.2 ? 5 : 4) : glass(h.tone + sheen(h, out, reach)));
      });
    }
  });
  return coloured(tile, GLASS, sheets.map((s) => s.px));
};

export const LOOK: Readonly<Record<LookTile, Painter>> = {
  white_wool: wool,
  orange_wool: wool,
  magenta_wool: wool,
  light_blue_wool: wool,
  yellow_wool: wool,
  lime_wool: wool,
  pink_wool: wool,
  gray_wool: wool,
  light_gray_wool: wool,
  cyan_wool: wool,
  purple_wool: wool,
  blue_wool: wool,
  brown_wool: wool,
  green_wool: wool,
  red_wool: wool,
  black_wool: wool,
  dripstone_top: dripstoneTop,
  obsidian,
  dripstone_block: dripstoneBlock,
};
