/** The painted tiles, put together as the texture array holds them, and their fingerprints (SP8a spec §4.1, §4.4, §8). */
import { fnv1a64Bytes, hex64 } from '../core/hash';
import { TILE_ID, TILE_NAMES } from '../core/tiles';
import type { TileName } from '../core/tiles';
import { FIRST_LAYER, LAYER_COUNT, storedTurns, TILE_INFO } from './layers';
import { mipLevels } from './painters/core/mips';
import { turnTile } from './painters/core/sheet';
import { PAINTERS, standIn } from './painters/index';

const FNV = fnv1a64Bytes;
const HEX = hex64;
const IDS = TILE_ID;
const NAMES = TILE_NAMES;
const FIRST = FIRST_LAYER;
const LAYERS = LAYER_COUNT;
const TURNS = storedTurns;
const INFO = TILE_INFO;
const MIPS = mipLevels;
const TURN = turnTile;
const PAINT = PAINTERS;
const STAND_IN = standIn;

/** 32, 16, 8, 4, 2, 1. */
export const LEVELS = 6;

export interface PaintedTiles {
  /** Level k: `LAYER_COUNT` × (32 >> k)² × 4 bytes, layer after layer. */
  readonly levels: readonly Uint8Array[];
}

const painted = new Map<TileName, readonly Uint8Array[]>();

/** All variants of a tile, kept after the first call. */
export function paintTile(t: TileName): readonly Uint8Array[] {
  let tiles = painted.get(t);
  if (tiles === undefined) painted.set(t, tiles = PAINT[t](t));
  return tiles;
}

/** The array from each tile's layers in order (`first + variants × turn + variant`), each layer its six levels. */
function assemble(layersOf: (t: TileName) => readonly (readonly Uint8Array[])[]): PaintedTiles {
  const levels = Array.from({ length: LEVELS }, (_, k) => new Uint8Array(LAYERS * (32 >> k) * (32 >> k) * 4));
  for (const t of NAMES) {
    layersOf(t).forEach((layer, i) => layer.forEach((level, k) => levels[k]!.set(level, (FIRST[IDS[t]]! + i) * level.length)));
  }
  return { levels };
}

/** Every tile painted, turned where its turns are stored, with its mips. */
export function buildTiles(): PaintedTiles {
  return assemble((t) => Array.from({ length: TURNS(t) }, (_, q) => q)
    .flatMap((q) => paintTile(t).map((rgba) => MIPS(TURN(rgba, q), INFO[t].cutout))));
}

/** Every tile its flat stand-in (`standIn`): what is drawn when the painting fails. */
export function flatTiles(): PaintedTiles {
  return assemble((t) => {
    // Where all texels are equal a smaller level is the tile's first bytes; a torch, clear beside its stick, needs its mips.
    const levels = STAND_IN(t).map((rgba) => (INFO[t].cutout
      ? MIPS(rgba, true)
      : Array.from({ length: LEVELS }, (_, k) => rgba.subarray(0, (32 >> k) * (32 >> k) * 4))));
    return Array.from({ length: TURNS(t) }, () => levels).flat();
  });
}

/** 16 hex digits of all variants' bytes, each with its six levels. */
export function tileFingerprint(t: TileName): string {
  const parts = paintTile(t).flatMap((rgba) => MIPS(rgba, INFO[t].cutout));
  const bytes = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    bytes.set(p, at);
    at += p.length;
  }
  return HEX(FNV(bytes));
}
