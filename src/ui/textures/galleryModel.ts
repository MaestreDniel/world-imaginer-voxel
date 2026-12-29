/**
 * What the gallery at `/?textures` shows (SP8a spec §5), without a DOM. It has no list of its own: the blocks are the
 * inventory's and the registry's, and the tiles, variants and turns are the game's.
 */
import { cellHash, turnsOf, variantOf } from '../../core/placement';
import { TILE_NAMES, type TileName } from '../../core/tiles';
import { slotName } from '../../player/hotbar';
import type { ClimatePoint, TintKind } from '../../textures/climateColors';
import { mayTurn, TILE_INFO } from '../../textures/layers';
import { paintTile, tileFingerprint } from '../../textures/paint';
import { N, turnTile } from '../../textures/painters/core/sheet';
import { FACE_DOWN, FACE_UP } from '../../world/blocks/kinds';
import { DEFAULT_STATE, FACE_TEX, REGISTRY, STATE_TYPE } from '../../world/blocks/index';
import { tilePixels } from '../common/tilePixels';
import { paletteGroups, type PaletteGroup } from '../palette';

export interface GalleryFace {
  /** The faces that show the tile, equal ones joined: 'All faces', 'Sides', 'Top', … */
  readonly label: string;
  readonly tile: TileName;
}

export interface GalleryBlock {
  /** The block's type name, or 'lava'. */
  readonly key: string;
  readonly title: string;
  readonly group: PaletteGroup;
  /** The climate colour its tinted faces take; null when no face is tinted. */
  readonly tint: TintKind | null;
  readonly faces: readonly GalleryFace[];
}

/** The tiles of a state's faces, in face order. */
function tilesOf(state: number): TileName[] {
  return Array.from({ length: 6 }, (_, f) => TILE_NAMES[FACE_TEX[state * 6 + f]!]!);
}

/** The faces of one state, equal ones joined. */
function joinedFaces(state: number): GalleryFace[] {
  const tiles = tilesOf(state);
  const up = tiles[FACE_UP]!, down = tiles[FACE_DOWN]!;
  if (new Set(tiles).size === 1) return [{ label: 'All faces', tile: up }];
  const sides = new Set(tiles.filter((_, f) => f !== FACE_UP && f !== FACE_DOWN));
  return [
    ...[...sides].map((tile) => ({ label: 'Sides', tile })),
    ...(up === down ? [{ label: 'Top and bottom', tile: up }] : [{ label: 'Top', tile: up }, { label: 'Bottom', tile: down }]),
  ];
}

/** The faces of a type's default state, then the tiles that only another state shows (the lying log's). */
function facesOf(type: number): GalleryFace[] {
  const faces = joinedFaces(DEFAULT_STATE[type]!);
  const others = new Set<TileName>();
  for (let s = 0; s < REGISTRY.stateCount; s++) if (STATE_TYPE[s] === type) for (const t of tilesOf(s)) others.add(t);
  for (const { tile } of faces) others.delete(tile);
  return [...faces, ...[...others].map((tile) => ({ label: 'Lying', tile }))];
}

function block(key: string, title: string, group: PaletteGroup, faces: readonly GalleryFace[]): GalleryBlock {
  const tint = faces.map((f) => TILE_INFO[f.tile].tint).find((t) => t !== 'none') ?? null;
  return { key, title, group, tint, faces };
}

/** Every block type but air, in the inventory's groups and order; the wall torch, which it leaves out, after the torch; lava last. */
export function galleryBlocks(): readonly GalleryBlock[] {
  const ofType = (key: string, group: PaletteGroup): GalleryBlock =>
    block(key, slotName({ type: key, pinned: {} }), group, facesOf(REGISTRY.typeId(key)));
  const blocks = paletteGroups('').flatMap(({ group, items }) =>
    items.flatMap((slot) => ('type' in slot ? (slot.type === 'torch' ? ['torch', 'wall_torch'] : [slot.type]) : []))
      .map((key) => ofType(key, group)));
  // Lava is a fluid, not a type: `slotName` would call it "Lava bucket".
  return [...blocks, block('lava', 'Lava', 'fluids', [{ label: 'Surface', tile: 'lava' }])];
}

/** The face a block's card shows: the top of a tinted block, which holds its climate's colour, else the first face. */
export function cardFace(b: GalleryBlock): GalleryFace {
  return (b.tint === null ? undefined : b.faces.find((f) => f.label === 'Top')) ?? b.faces[0]!;
}

/** Whether the gallery's search for `text` keeps a block: its title or its key holds it, ignoring case. */
export function galleryMatches(b: GalleryBlock, text: string): boolean {
  const t = text.trim().toLowerCase();
  return b.title.toLowerCase().includes(t) || b.key.includes(t);
}

/** The block that `?textures=<key>` names; null for none or an unknown name. */
export function galleryFocus(q: URLSearchParams): string | null {
  const key = q.get('textures');
  return galleryBlocks().some((b) => b.key === key) ? key : null;
}

/**
 * RGBA of a wall of `w` × `h` blocks (x, y, 0) of one tile, each with the variant and the turn the game gives it. The
 * top row of the picture is the highest block.
 */
export function wallPixels(t: TileName, w: number, h: number, climate: ClimatePoint | null): Uint8ClampedArray {
  const variants = paintTile(t);
  const out = new Uint8ClampedArray(w * h * N * N * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const hash = cellHash(x, y, 0);
    const tile = tilePixels(t, turnTile(variants[variantOf(hash, variants.length)]!, mayTurn(t) ? turnsOf(hash) : 0), climate);
    for (let row = 0; row < N; row++) {
      out.set(tile.subarray(row * N * 4, (row + 1) * N * 4), 4 * N * (((h - 1 - y) * N + row) * w + x));
    }
  }
  return out;
}

/**
 * The tiles whose fingerprint differs from the recorded one (`test/textures.lock.json`), that it lacks, or whose painter
 * throws; never `missing`, which the lock leaves out.
 */
export function changedTiles(lock: { readonly tiles?: Readonly<Record<string, string>> }): TileName[] {
  return TILE_NAMES.filter((t) => {
    if (t === 'missing') return false;
    try {
      return lock.tiles?.[t] !== tileFingerprint(t);
    } catch {
      return true;
    }
  });
}
