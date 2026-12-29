/**
 * The blocks' pictures in the hotbar and the inventory (SP8a spec §2.1, §4.7): variant 0 of the tile a block shows, read
 * from the painted tiles that the world already holds, so nothing is painted again and no worker starts. Each type is
 * drawn at its first use and its data URL kept.
 */
import { TILE_ID, TILE_NAMES, type TileName } from '../../core/tiles';
import type { Slot } from '../../player/interaction';
import { FIRST_LAYER } from '../../textures/layers';
import type { PaintedTiles } from '../../textures/paint';
import { DEFAULT_STATE, FACE_TEX, REGISTRY, SHAPE } from '../../world/blocks/index';
import { FACE_NORTH, FACE_UP, SHAPE_CUBE } from '../../world/blocks/kinds';
import { el } from './dom';
import { tilePixels } from './tilePixels';

/** A tile's side at level 0, in pixels. */
const SIDE = 32;
const LAYER_BYTES = SIDE * SIDE * 4;

export interface TileIcons {
  /** The slot's picture as a data URL; null for a bucket, without painted tiles and in a browser with no 2D canvas. */
  urlOf(slot: Slot): string | null;
}

/** The tile of a slot's picture, from its type's default state: a cube's top, any other shape's north face; null for a bucket. */
export function iconTile(slot: Slot): TileName | null {
  if (!('type' in slot)) return null;
  const state = DEFAULT_STATE[REGISTRY.typeId(slot.type)]!;
  return TILE_NAMES[FACE_TEX[state * 6 + (SHAPE[state] === SHAPE_CUBE ? FACE_UP : FACE_NORTH)]!]!;
}

/** The pictures of `painted`, the tiles the world shows; with null every slot keeps its flat colour, as the blocks do. */
export function createTileIcons(painted: PaintedTiles | null): TileIcons {
  const urls = new Map<string, string | null>();
  let canvas: HTMLCanvasElement | null = null;

  const draw = (level0: Uint8Array, tile: TileName): string | null => {
    if (canvas === null) {
      canvas = el('canvas');
      canvas.width = SIDE;
      canvas.height = SIDE;
    }
    // Kept in memory: `toDataURL` reads every picture back, which from the GPU takes about 1 ms each.
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (context === null) return null;
    const at = FIRST_LAYER[TILE_ID[tile]]! * LAYER_BYTES;
    const rgba = tilePixels(tile, level0.subarray(at, at + LAYER_BYTES), null);
    context.putImageData(new ImageData(new Uint8ClampedArray(rgba), SIDE, SIDE), 0, 0);
    return canvas.toDataURL();
  };

  return {
    urlOf(slot) {
      const tile = iconTile(slot);
      if (painted === null || tile === null || !('type' in slot)) return null;
      let url = urls.get(slot.type);
      if (url === undefined) urls.set(slot.type, url = draw(painted.levels[0]!, tile));
      return url;
    },
  };
}
