import { describe, expect, test } from 'vitest';
import { cellHash, turnsOf, variantOf } from '../../src/core/placement';
import { TILE_NAMES } from '../../src/core/tiles';
import { CLIMATE_POINTS } from '../../src/textures/climateColors';
import { mayTurn, TILE_INFO } from '../../src/textures/layers';
import { paintTile, tileFingerprint } from '../../src/textures/paint';
import { turnTile } from '../../src/textures/painters/core/sheet';
import { tilePixels } from '../../src/ui/common/tilePixels';
import { changedTiles, galleryBlocks, galleryFocus, wallPixels } from '../../src/ui/textures/galleryModel';
import { REGISTRY } from '../../src/world/blocks/index';

// The gallery at `/?textures` (SP8a spec §5): what it shows, without a DOM.

describe('the gallery\'s model', () => {
  test('every block type but air is there once, then lava', () => {
    const keys = galleryBlocks().map((b) => b.key);
    expect([...keys].sort()).toEqual([...REGISTRY.TYPE_NAMES.filter((n) => n !== 'air'), 'lava'].sort());
    expect(keys.at(-1)).toBe('lava');
    expect(keys[keys.indexOf('torch') + 1]).toBe('wall_torch');
  });
  test('every tile but missing is on some block', () => {
    const shown = new Set(galleryBlocks().flatMap((b) => b.faces.map((f) => f.tile)));
    expect(TILE_NAMES.filter((t) => t !== 'missing' && !shown.has(t))).toEqual([]);
  });
  test('equal faces are joined', () => {
    const faces = (key: string) => galleryBlocks().find((b) => b.key === key)!.faces.map((f) => [f.label, f.tile]);
    expect(faces('stone')).toEqual([['All faces', 'stone']]);
    expect(faces('grass_block')).toEqual([['Sides', 'grass_side'], ['Top', 'grass_top'], ['Bottom', 'dirt']]);
    expect(faces('oak_log')).toEqual([['Sides', 'oak_log'], ['Top and bottom', 'oak_log_end'], ['Lying', 'oak_log_turned']]);
  });
  test('the focus is a known key or null', () => {
    const f = (q: string) => galleryFocus(new URLSearchParams(q));
    expect([f('textures=stone'), f('textures'), f('textures=nope')]).toEqual(['stone', null, null]);
  });
  test('the wall takes variants and turns from core/placement, the highest row on top', () => {
    for (const t of ['stone', 'oak_planks'] as const) {
      const wall = wallPixels(t, 3, 3, null);
      for (const [x, y] of [[0, 0], [2, 1], [1, 2]] as const) {
        const h = cellHash(x, y, 0);
        const own = tilePixels(t, turnTile(paintTile(t)[variantOf(h, TILE_INFO[t].variants)]!, mayTurn(t) ? turnsOf(h) : 0), null);
        const got = new Uint8ClampedArray(own.length);
        for (let row = 0; row < 32; row++) {
          const from = 4 * (((2 - y) * 32 + row) * 96 + x * 32);
          got.set(wall.subarray(from, from + 128), row * 128);
        }
        expect(got, `${t} ${x},${y}`).toEqual(own);
      }
    }
  });
  test('changedTiles names what differs from the lock', () => {
    const tiles = Object.fromEntries(TILE_NAMES.map((t) => [t, tileFingerprint(t)]));
    expect(changedTiles({ tiles })).toEqual([]);
    expect(changedTiles({ tiles: { ...tiles, dirt: '0'.repeat(16) } })).toEqual(['dirt']);
  });
});

describe('tilePixels', () => {
  const px = (r: number, g: number, b: number, a: number): Uint8Array => Uint8Array.from([r, g, b, a]);
  const savanna = CLIMATE_POINTS.find((p) => p.t === 0.4 && p.h === -0.4)!;
  test('a masked pixel takes the climate, an unmasked one keeps its colour, both leave opaque', () => {
    expect([...tilePixels('grass_side', px(95, 159, 53, 255), savanna)]).toEqual([160, 151, 70, 255]);
    expect([...tilePixels('grass_side', px(122, 88, 58, 128), savanna)]).toEqual([122, 88, 58, 255]);
    expect([...tilePixels('grass_side', px(95, 159, 53, 255), null)]).toEqual([95, 159, 53, 255]);
  });
  test('a cutout tile keeps its holes', () => expect(tilePixels('glass', px(180, 216, 221, 0), null)[3]).toBe(0));
});
