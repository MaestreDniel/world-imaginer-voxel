/**
 * The colours of grass and leaves by climate (SP8a spec §2.2, §4.5): each of our colours sits at one climate point
 * (temperature, humidity), and between points they are blended by the inverse of the distance, to the third power, in
 * sRGB. A tinted tile is painted in the meadow's colours and multiplied by climate ÷ meadow in linear light.
 */
import { climateOfByte } from '../core/climateByte';
import { fnv1a64Bytes, hex64 } from '../core/hash';
import type { FlatColor } from './flatColors';
import { LINEAR_OF_BYTE } from './painters/core/palette';

const LINEAR = LINEAR_OF_BYTE;
const CLIMATE = climateOfByte;
const FNV = fnv1a64Bytes;
const HEX = hex64;

export type TintKind = 'grass' | 'foliage';

export interface ClimatePoint {
  readonly name: string;
  /** Temperature and humidity, each −1 … 1. */
  readonly t: number;
  readonly h: number;
  readonly grass: FlatColor;
  readonly foliage: FlatColor;
}

/** The user's choice of 2026-12-29, the medium strength (SP8a spec §2.2). The meadow, whose colours the tiles hold, is first. */
export const CLIMATE_POINTS: readonly ClimatePoint[] = Object.freeze([
  { name: 'Meadow and plains', t: 0, h: -0.4, grass: [95, 159, 53], foliage: [74, 126, 42] },
  { name: 'Cool meadow', t: 0, h: 0, grass: [88, 152, 56], foliage: [67, 118, 44] },
  { name: 'Savanna', t: 0.4, h: -0.4, grass: [160, 151, 70], foliage: [138, 128, 56] },
  { name: 'Taiga', t: -0.4, h: 0, grass: [92, 138, 104], foliage: [74, 114, 86] },
  { name: 'Forest', t: 0.2, h: 0.4, grass: [68, 131, 57], foliage: [50, 100, 44] },
  { name: 'Dark forest', t: 0.1, h: 0.8, grass: [50, 102, 50], foliage: [38, 78, 38] },
  { name: 'Swamp', t: 0.5, h: 0.8, grass: [108, 122, 54], foliage: [82, 95, 42] },
  { name: 'Jungle', t: 0.8, h: 0.6, grass: [56, 146, 38], foliage: [40, 110, 30] },
]);

/** Under this squared distance a climate is the point itself. */
const AT_POINT = 1e-9;

/** The colour at a climate: sRGB 0 … 255, not rounded. */
export function climateColor(kind: TintKind, t: number, h: number): [number, number, number] {
  const sum: [number, number, number] = [0, 0, 0];
  let weights = 0;
  for (const p of CLIMATE_POINTS) {
    const [r, g, b] = p[kind];
    const d2 = (t - p.t) * (t - p.t) + (h - p.h) * (h - p.h);
    if (d2 < AT_POINT) return [r, g, b];
    const w = 1 / (d2 * Math.sqrt(d2));
    weights += w;
    sum[0] += w * r;
    sum[1] += w * g;
    sum[2] += w * b;
  }
  return [sum[0] / weights, sum[1] / weights, sum[2] / weights];
}

/** What a tinted pixel's linear light is multiplied by: the climate's colour, as a byte, over the meadow's. */
export function tintRatio(kind: TintKind, t: number, h: number): [number, number, number] {
  const meadow = CLIMATE_POINTS[0]![kind];
  const [r, g, b] = climateColor(kind, t, h);
  return [
    LINEAR[Math.round(r)]! / LINEAR[meadow[0]]!,
    LINEAR[Math.round(g)]! / LINEAR[meadow[1]]!,
    LINEAR[Math.round(b)]! / LINEAR[meadow[2]]!,
  ];
}

/** A colour map's side: one texel for each byte of T (x) and of H (y). */
const MAP_SIDE = 256;
/** The maps' layers: the grass's, then the foliage's. */
const MAP_KINDS: readonly TintKind[] = ['grass', 'foliage'];

/** The two colour maps the shader reads, 256 × 256 × 2 RGBA8: `climateColor` at each pair of climate bytes, rounded sRGB. */
export function climateMaps(): Uint8Array {
  const out = new Uint8Array(4 * MAP_SIDE * MAP_SIDE * MAP_KINDS.length);
  let i = 0;
  for (const kind of MAP_KINDS) {
    for (let y = 0; y < MAP_SIDE; y++) {
      const h = CLIMATE(y);
      for (let x = 0; x < MAP_SIDE; x++) {
        const [r, g, b] = climateColor(kind, CLIMATE(x), h);
        out[i++] = Math.round(r);
        out[i++] = Math.round(g);
        out[i++] = Math.round(b);
        out[i++] = 255;
      }
    }
  }
  return out;
}

/** 16 hex digits of the two maps' bytes: the textures' lock's `climate`. */
export function climateFingerprint(): string {
  return HEX(FNV(climateMaps()));
}
