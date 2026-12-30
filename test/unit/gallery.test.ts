import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { cellHash, turnsOf, variantOf } from '../../src/core/placement';
import { TILE_NAMES } from '../../src/core/tiles';
import { CLIMATE_POINTS } from '../../src/textures/climateColors';
import { mayTurn, TILE_INFO } from '../../src/textures/layers';
import { paintTile, tileFingerprint } from '../../src/textures/paint';
import { turnTile } from '../../src/textures/painters/core/sheet';
import { tilePixels } from '../../src/ui/common/tilePixels';
import { cardFace, changedTiles, galleryBlocks, galleryFocus, wallPixels } from '../../src/ui/textures/galleryModel';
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
  test('a block has its title, its group and the colour of the climate it takes', () => {
    const of = (key: string) => { const b = galleryBlocks().find((g) => g.key === key)!; return [b.title, b.group, b.tint]; };
    expect(['stone', 'grass_block', 'oak_leaves', 'lava'].map(of)).toEqual([
      ['Stone', 'terrain', null], ['Grass block', 'terrain', 'grass'], ['Oak leaves', 'terrain', 'foliage'], ['Lava', 'fluids', null],
    ]);
  });
  test('a card shows the top of a tinted block, else the first face', () => {
    const face = (key: string) => cardFace(galleryBlocks().find((b) => b.key === key)!).tile;
    expect([face('grass_block'), face('stone'), face('oak_log'), face('podzol')]).toEqual(['grass_top', 'stone', 'oak_log', 'podzol_side']);
  });
  test('the focus is a known key or null', () => {
    const f = (q: string) => galleryFocus(new URLSearchParams(q));
    expect([f('textures=stone'), f('textures'), f('textures=nope')]).toEqual(['stone', null, null]);
  });
  test('the wall takes variants and turns from core/placement, the highest row on top', () => {
    for (const t of ['stone', 'oak_planks'] as const) {
      const wall = wallPixels(t, 3, 4, null);
      for (const [x, y] of [[0, 0], [2, 1], [1, 2]] as const) {
        const h = cellHash(x, y, 0);
        const own = tilePixels(t, turnTile(paintTile(t)[variantOf(h, TILE_INFO[t].variants)]!, mayTurn(t) ? turnsOf(h) : 0), null);
        const got = new Uint8ClampedArray(own.length);
        for (let row = 0; row < 32; row++) {
          const from = 4 * (((3 - y) * 32 + row) * 96 + x * 32);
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
  test('a masked pixel takes the climate, an unmasked one keeps its colour, half a mask lies between, all leave opaque', () => {
    expect([...tilePixels('grass_side', px(95, 159, 53, 255), savanna)]).toEqual([160, 151, 70, 255]);
    expect([...tilePixels('grass_side', px(122, 88, 58, 128), savanna)]).toEqual([122, 88, 58, 255]);
    expect([...tilePixels('grass_side', px(95, 159, 53, 192), savanna)]).toEqual([133, 155, 62, 255]); // half way in linear light
    expect([...tilePixels('grass_side', px(95, 159, 53, 255), null)]).toEqual([95, 159, 53, 255]);
  });
  test('a cutout tile keeps its holes', () => expect(tilePixels('glass', px(180, 216, 221, 0), null)[3]).toBe(0));
});

describe('the gallery\'s page', () => {
  let dom: ReturnType<typeof installDom>;
  let replaceState: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    vi.useFakeTimers();
    dom = installDom();
    replaceState = vi.fn();
    vi.stubGlobal('history', { replaceState });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });
  const mount = (search = 'textures') => mountGalleryPage(dom.body as unknown as HTMLElement, new URLSearchParams(search));
  const keys = galleryBlocks().map((b) => b.key);
  const card = (key: string) => dom.el(`gallery-card-${key}`);
  /** The keys of the cards that show, in the page's order. */
  const cards = (): string[] => dom.body.querySelectorAll('button')
    .filter((b) => b.id.startsWith('gallery-card-') && !b.hidden && !b.parentElement!.parentElement!.hidden).map((b) => b.id.slice('gallery-card-'.length));
  /** The ids of the open details: at most one. */
  const details = (): string[] => dom.body.querySelectorAll('section').map((s) => s.id);
  /** The `putImageData` calls on the canvases under the element with this id, or on the page's. */
  const puts = (id?: string): number =>
    (id === undefined ? dom.body : dom.el(id)).querySelectorAll('canvas').reduce((n, c) => n + c.canvasCalls.putImageData, 0);
  const press = (key: string): void => { dom.document.dispatchEvent(Object.assign(new Event('keydown', { cancelable: true }), { key })); };
  const search = (text: string): void => {
    dom.el('gallery-search').value = text;
    dom.el('gallery-search').dispatchEvent(new Event('input'));
  };
  /** The last address written, once the writer's pause is over. */
  const address = (): unknown => {
    vi.runAllTimers();
    return replaceState.mock.calls.at(-1)?.[2];
  };

  test('mounting makes one card per block, under its group, no detail, and paints nothing before the first step', () => {
    const page = mount();
    expect(cards()).toEqual(keys);
    expect(cards().map((k) => card(k).textContent)).toEqual(galleryBlocks().map((b) => b.title));
    expect(details()).toEqual([]);
    expect(dom.el('gallery-detail').hidden).toBe(true);
    expect(dom.body.querySelectorAll('h2').map((h) => h.textContent)).toEqual(['Building', 'Wool', 'Terrain', 'Ores', 'Fluids']);
    expect(dom.el('gallery-climate').options.map((o) => o.value)).toEqual(CLIMATE_POINTS.map((p) => p.name));
    expect(puts()).toBe(0);
    vi.advanceTimersToNextTimer();
    expect(puts()).toBeGreaterThan(0);
    page.dispose();
  });

  test('a card that the search hides is not drawn: gallery.css gives `[hidden]` display none over every other display', () => {
    const css = readFileSync(new URL('../../src/ui/textures/gallery.css', import.meta.url), 'utf8');
    expect(css).toMatch(/^\.gallery \.gallery-card \{ display: block;/m);
    expect(css).toMatch(/^\.gallery \[hidden\] \{ display: none !important; \}$/m);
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

  test('a click on a card shows its block\'s faces, variants, wall and levels, and no other block\'s', () => {
    const page = mount();
    vi.runAllTimers();
    card('stone').click();
    expect(details()).toEqual(['gallery-stone']);
    expect(dom.el('gallery-detail').hidden).toBe(false);
    const text = dom.el('gallery-stone').textContent;
    const variants = TILE_INFO.stone.variants;
    for (const part of ['Stone', 'All faces: stone', `Variant ${variants}`, 'Wall of 5 × 5 blocks', '32 × 32', '1 × 1']) expect(text).toContain(part);
    // The face, its variants, the six levels and the wall.
    expect(dom.el('gallery-stone').querySelectorAll('canvas').map((c) => c.canvasCalls.putImageData)).toEqual(Array(1 + variants + 6 + 1).fill(1));
    expect(address()).toBe('?textures=stone');
    card('dirt').click();
    expect(details()).toEqual(['gallery-dirt']);
    page.dispose();
  });

  test('Next and Previous go round the blocks; Escape and Close close, and give the focus back to the card', () => {
    const page = mount();
    card('stone').click();
    expect(dom.document.activeElement.id).toBe('gallery-detail');
    const after = keys[keys.indexOf('stone') + 1]!;
    dom.el('gallery-next').click();
    expect(details()).toEqual([`gallery-${after}`]);
    expect(address()).toBe(`?textures=${after}`);
    press('Escape');
    expect(details()).toEqual([]);
    expect(dom.el('gallery-detail').hidden).toBe(true);
    expect(dom.document.activeElement).toBe(card(after));
    expect(address()).toBe('?textures');
    card(keys[0]!).click();
    dom.el('gallery-previous').click();
    expect(details()).toEqual([`gallery-${keys.at(-1)}`]);
    dom.el('gallery-next').click();
    expect(details()).toEqual([`gallery-${keys[0]}`]);
    dom.el('gallery-close').click();
    expect(details()).toEqual([]);
    expect(dom.document.activeElement).toBe(card(keys[0]!));
    page.dispose();
  });

  test('`?textures=<key>` opens that block at once, painted and scrolled to, before the first step', () => {
    const page = mount('textures=stone');
    expect(details()).toEqual(['gallery-stone']);
    expect(dom.el('gallery-stone').querySelectorAll('canvas').filter((c) => c.canvasCalls.putImageData !== 1)).toEqual([]);
    expect(puts('gallery-card-stone')).toBe(1);
    expect(puts('gallery-card-dirt')).toBe(0);
    expect(dom.el('gallery-detail').scrolledIntoView).toHaveLength(1);
    vi.runAllTimers();
    expect(dom.el('gallery-status').textContent).toBe('All tiles match the record');
    expect(dom.body.querySelectorAll('canvas').filter((c) => c.canvasCalls.putImageData !== 1)).toEqual([]);
    page.dispose();
  });

  test('the search keeps the cards whose title or key holds the text, and says when there is none', () => {
    const page = mount();
    search(' WOOL ');
    expect(cards()).toHaveLength(16);
    expect(dom.el('gallery-none').textContent).toBe('');
    search('oak_log');
    expect(cards()).toEqual(['oak_log']);
    search('zzz');
    expect(cards()).toEqual([]);
    expect(dom.el('gallery-none').textContent).toBe('No block matches “zzz”');
    search('');
    expect(cards()).toEqual(keys);
    expect(dom.el('gallery-none').textContent).toBe('');
    page.dispose();
  });

  test('with a search, Next stays among the cards shown; a new search closes the detail and keeps the focus', () => {
    const page = mount();
    search('wool');
    const wools = cards();
    card(wools.at(-1)!).click();
    dom.el('gallery-next').click();
    expect(details()).toEqual([`gallery-${wools[0]}`]);
    dom.el('gallery-search').focus();
    search('stone');
    expect(details()).toEqual([]);
    expect(dom.document.activeElement.id).toBe('gallery-search');
    expect(address()).toBe('?textures');
    page.dispose();
  });

  test('choosing the savanna redraws grass\'s card and open detail, and not stone\'s card', () => {
    const page = mount();
    vi.runAllTimers();
    card('grass_block').click();
    const read = () => ({ card: puts('gallery-card-grass_block'), detail: puts('gallery-grass_block'), stone: puts('gallery-card-stone') });
    const before = read();
    const climate = dom.el('gallery-climate');
    climate.value = 'Savanna';
    climate.dispatchEvent(new Event('change'));
    expect(read().card).toBe(before.card + 1);
    expect(read().detail).toBeGreaterThan(before.detail);
    expect(read().stone).toBe(before.stone);
    page.dispose();
  });

  test('dispose() leaves no timer and no key listener', () => {
    const added = vi.spyOn(dom.document, 'addEventListener');
    const removed = vi.spyOn(dom.document, 'removeEventListener');
    const page = mount();
    vi.advanceTimersToNextTimer();
    card('stone').click();
    expect(vi.getTimerCount()).toBeGreaterThan(0);
    expect(added.mock.calls.map((c) => c[0])).toEqual(['keydown']);
    page.dispose();
    expect(vi.getTimerCount()).toBe(0);
    expect(removed.mock.calls.map((c) => [c[0], c[1]])).toEqual(added.mock.calls.map((c) => [c[0], c[1]]));
    expect(dom.body.children).toEqual([]);
  });

  test('a painter that throws shows its message on its card and in its detail, and the rest go on', async () => {
    // Fresh modules: `paintTile` keeps what it painted for the tests above.
    vi.resetModules();
    const { PAINTERS } = await import('../../src/textures/painters/index');
    vi.spyOn(PAINTERS, 'stone').mockImplementation(() => { throw new Error('no stone today'); });
    const fresh = await import('../../src/ui/textures/galleryPage');
    const page = fresh.mountGalleryPage(dom.body as unknown as HTMLElement, new URLSearchParams('textures'));
    vi.runAllTimers();
    expect(card('stone').textContent).toContain('no stone today');
    expect(puts('gallery-card-stone')).toBe(0);
    expect(puts('gallery-card-dirt')).toBe(1);
    expect(dom.el('gallery-status').textContent).toBe('Differ from the record: stone');
    card('stone').click();
    expect(dom.el('gallery-stone').textContent).toContain('no stone today');
    page.dispose();
  });
});
