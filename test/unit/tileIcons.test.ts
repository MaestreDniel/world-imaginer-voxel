import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { TILE_ID, TILE_NAMES, type TileName } from '../../src/core/tiles';
import type { Slot } from '../../src/player/interaction';
import { FIRST_LAYER, LAYER_COUNT, LAYER_TILE, TILE_INFO } from '../../src/textures/layers';
import type { PaintedTiles } from '../../src/textures/paint';
import { createTileIcons, iconTile } from '../../src/ui/common/tileIcons';
import { REGISTRY } from '../../src/world/blocks/index';
import { PLACEABLE } from '../../src/world/blocks/tags';
import { installDom } from './fixtures/domShim';

/** One 32 × 32 layer, in bytes. */
const LAYER = 4096;
const BUCKETS: readonly Slot[] = [{ fluid: 'water' }, { fluid: 'lava' }, { tool: 'emptyBucket' }];
const block = (type: string): Slot => ({ type, pinned: {} });

/**
 * Tiles that no painter made: each layer has its own colours, an opaque tile alpha 128 (255 on every fifth pixel, as a
 * tint mask) and a cutout one a hole on every third pixel. So the test does not depend on what is painted yet.
 */
function ownTiles(): PaintedTiles {
  const level0 = new Uint8Array(LAYER_COUNT * LAYER);
  for (let layer = 0; layer < LAYER_COUNT; layer++) {
    const { cutout } = TILE_INFO[TILE_NAMES[LAYER_TILE[layer]!]!];
    for (let p = 0; p < 1024; p++) {
      const alpha = cutout ? (p % 3 === 0 ? 0 : 255) : (p % 5 === 0 ? 255 : 128);
      level0.set([layer, p & 255, (layer * 7 + p) & 255, alpha], layer * LAYER + p * 4);
    }
  }
  return { levels: [level0] };
}

describe('the painted pictures of the hotbar and the inventory (SP8a spec §2.1, §4.7)', () => {
  let dom: ReturnType<typeof installDom>;
  /** Every picture put on a canvas, in order. */
  let drawn: { data: Uint8ClampedArray; width: number; height: number; x: number; y: number }[];
  /** The options of every 2D context asked for. */
  let options: (CanvasRenderingContext2DSettings | undefined)[];
  let has2d: boolean;
  beforeEach(() => {
    dom = installDom();
    drawn = [];
    options = [];
    has2d = true;
    const create = dom.document.createElement.bind(dom.document);
    vi.spyOn(dom.document, 'createElement').mockImplementation((tag) => {
      const e = create(tag);
      if (tag !== 'canvas') return e;
      return Object.assign(e, {
        getContext: (kind: string, o?: CanvasRenderingContext2DSettings) => {
          options.push(o);
          return has2d && kind === '2d'
            ? { putImageData: ({ data, width, height }: ImageData, x: number, y: number) => { drawn.push({ data: data.slice(), width, height, x, y }); } }
            : null;
        },
        toDataURL: () => `data:image/png;base64,${e.width}x${e.height}-${drawn.length}`,
      });
    });
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  test('iconTile: the top of a cube, the side of anything else; none for a bucket; no placeable type is missing', () => {
    const expected: Record<string, TileName> = {
      grass_block: 'grass_top', oak_log: 'oak_log_end', stone: 'stone', sandstone: 'sandstone_top', torch: 'torch', ladder: 'ladder',
      fern: 'fern', oak_leaves: 'oak_leaves',
    };
    expect(Object.fromEntries(Object.keys(expected).map((type) => [type, iconTile(block(type))]))).toEqual(expected);
    expect(BUCKETS.map(iconTile)).toEqual([null, null, null]);
    const placeable = REGISTRY.TYPE_NAMES.filter((_, t) => PLACEABLE[t] === 1);
    expect(placeable).toHaveLength(75);
    expect(placeable.filter((type) => (iconTile(block(type)) ?? 'missing') === 'missing')).toEqual([]);
  });

  test('the picture is variant 0 of the tile: stone opaque, the fern with its clear pixels', () => {
    const painted = ownTiles();
    const icons = createTileIcons(painted);
    const variant0 = (t: TileName): Uint8Array => painted.levels[0]!.subarray(LAYER * FIRST_LAYER[TILE_ID[t]]!, LAYER * (FIRST_LAYER[TILE_ID[t]]! + 1));
    expect(icons.urlOf(block('stone'))).toBe('data:image/png;base64,32x32-1');
    expect(icons.urlOf(block('fern'))).toBe('data:image/png;base64,32x32-2');
    expect(drawn.map(({ width, height, x, y }) => [width, height, x, y])).toEqual([[32, 32, 0, 0], [32, 32, 0, 0]]);
    expect([...drawn[0]!.data]).toEqual([...variant0('stone')].map((v, i) => (i % 4 === 3 ? 255 : v)));
    expect([...drawn[1]!.data]).toEqual([...variant0('fern')]);
    expect(drawn[1]!.data.filter((v, i) => i % 4 === 3 && v === 0)).toHaveLength(342);
  });

  test('each type is drawn once', () => {
    const icons = createTileIcons(ownTiles());
    const url = icons.urlOf(block('stone'));
    expect(icons.urlOf(block('stone'))).toBe(url);
    expect(drawn).toHaveLength(1);
    expect(icons.urlOf(block('dirt'))).not.toBe(url);
    expect(drawn).toHaveLength(2);
    // The canvas stays in memory: read back from the GPU, the inventory's 61 pictures took 69 ms, not 7.
    expect(options).toEqual([{ willReadFrequently: true }, { willReadFrequently: true }]);
  });

  test('null for the buckets, before the painting, and without a 2D canvas', () => {
    const icons = createTileIcons(ownTiles());
    expect(BUCKETS.map((s) => icons.urlOf(s))).toEqual([null, null, null]);
    expect(createTileIcons(null).urlOf(block('stone'))).toBeNull();
    has2d = false;
    expect(icons.urlOf(block('stone'))).toBeNull();
    expect(drawn).toEqual([]);
  });
});
