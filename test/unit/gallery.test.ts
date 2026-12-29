import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { cellHash, turnsOf, variantOf } from '../../src/core/placement';
import { TILE_NAMES } from '../../src/core/tiles';
import { CLIMATE_POINTS } from '../../src/textures/climateColors';
import { mayTurn, TILE_INFO } from '../../src/textures/layers';
import { paintTile, tileFingerprint } from '../../src/textures/paint';
import { turnTile } from '../../src/textures/painters/core/sheet';
import { tilePixels } from '../../src/ui/common/tilePixels';
import { changedTiles, galleryBlocks, galleryFocus, wallPixels } from '../../src/ui/textures/galleryModel';
import { mountGalleryPage } from '../../src/ui/textures/galleryPage';
import { REGISTRY } from '../../src/world/blocks/index';
import { installDom } from './fixtures/domShim';

// The gallery at `/?textures` (SP8a spec §5): what it shows, without a DOM, then the page.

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

describe('the gallery\'s page', () => {
  let dom: ReturnType<typeof installDom>;
  beforeEach(() => {
    vi.useFakeTimers();
    dom = installDom();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });
  const mount = (search = 'textures') => mountGalleryPage(dom.body as unknown as HTMLElement, new URLSearchParams(search));
  /** The `putImageData` calls on the canvases of one block's section, or of the page. */
  const puts = (key?: string): number =>
    (key === undefined ? dom.body : dom.el(`gallery-${key}`)).querySelectorAll('canvas').reduce((n, c) => n + c.canvasCalls.putImageData, 0);

  test('mounting makes one section per block, under its group, and paints nothing before the first step', () => {
    const page = mount();
    expect(dom.body.querySelectorAll('section').map((s) => s.id)).toEqual(galleryBlocks().map((b) => `gallery-${b.key}`));
    expect(dom.body.querySelectorAll('h2').map((h) => h.textContent)).toEqual(['Building', 'Wool', 'Terrain', 'Fluids']);
    expect(dom.el('gallery-climate').options.map((o) => o.value)).toEqual(CLIMATE_POINTS.map((p) => p.name));
    expect(puts()).toBe(0);
    vi.advanceTimersToNextTimer();
    expect(puts()).toBeGreaterThan(0);
    page.dispose();
  });

  test('after all steps every picture is drawn and the status says that the tiles match', () => {
    const page = mount();
    vi.runAllTimers();
    const status = dom.el('gallery-status');
    expect(status.dataset.state).toBe('done');
    expect(status.textContent).toBe('All tiles match the record');
    expect(dom.el('gallery-times').textContent).toMatch(/^Painted in \d+ ms\. Slowest: \w+ [\d.]+ ms, \w+ [\d.]+ ms, \w+ [\d.]+ ms$/);
    expect(dom.body.querySelectorAll('canvas').filter((c) => c.canvasCalls.putImageData !== 1)).toEqual([]);
    page.dispose();
  });

  test('choosing the savanna redraws the grass block and not the stone', () => {
    const page = mount();
    vi.runAllTimers();
    const before = { grass: puts('grass_block'), stone: puts('stone') };
    const climate = dom.el('gallery-climate');
    climate.value = 'Savanna';
    climate.dispatchEvent(new Event('change'));
    expect(puts('grass_block')).toBeGreaterThan(before.grass);
    expect(puts('stone')).toBe(before.stone);
    page.dispose();
  });

  test('`?textures=<key>` scrolls to that block', () => {
    const page = mount('textures=stone');
    expect(dom.el('gallery-stone').scrolledIntoView).toHaveLength(1);
    expect(dom.el('gallery-dirt').scrolledIntoView).toHaveLength(0);
    page.dispose();
  });

  test('dispose() leaves no timer', () => {
    const page = mount();
    vi.advanceTimersToNextTimer();
    expect(vi.getTimerCount()).toBe(1);
    page.dispose();
    expect(vi.getTimerCount()).toBe(0);
  });

  test('a painter that throws shows its message in its section, and the rest go on', async () => {
    // Fresh modules: `paintTile` keeps what it painted for the tests above.
    vi.resetModules();
    const { PAINTERS } = await import('../../src/textures/painters/index');
    vi.spyOn(PAINTERS, 'stone').mockImplementation(() => { throw new Error('no stone today'); });
    const fresh = await import('../../src/ui/textures/galleryPage');
    const page = fresh.mountGalleryPage(dom.body as unknown as HTMLElement, new URLSearchParams('textures'));
    vi.runAllTimers();
    expect(dom.el('gallery-stone').textContent).toContain('no stone today');
    expect(puts('stone')).toBe(0);
    expect(puts('dirt')).toBeGreaterThan(0);
    expect(dom.el('gallery-status').textContent).toBe('Differ from the record: stone');
    page.dispose();
  });
});
