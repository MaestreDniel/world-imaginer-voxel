/**
 * The texture gallery, `/?textures` (SP8a spec §5): every block's tiles as the game paints them, in the inventory's
 * groups. A block's section has one row per tile: the face at 8 ×, its variants at 3 ×, its six levels at one size, and a
 * wall of 5 × 5 blocks at 2 ×. The page paints for itself, one tile per idle step, so it needs no worker, WebGL or shared
 * memory. At the end `#gallery-status` (`data-state="done"`) says whether the tiles match `test/textures.lock.json`, and
 * `#gallery-times` how long the painting took. The climate recolours only the tinted tiles. `?textures=<key>` scrolls to
 * that block and paints it first. All text goes through `textContent`.
 */
import lock from '../../../test/textures.lock.json';
import type { TileName } from '../../core/tiles';
import { CLIMATE_POINTS, type ClimatePoint } from '../../textures/climateColors';
import { TILE_INFO } from '../../textures/layers';
import { LEVELS, paintTile } from '../../textures/paint';
import { mipLevels } from '../../textures/painters/core/mips';
import { N } from '../../textures/painters/core/sheet';
import { el } from '../common/dom';
import { tilePixels } from '../common/tilePixels';
import { GROUP_TITLES } from '../palette';
import './gallery.css';
import { changedTiles, galleryBlocks, galleryFocus, wallPixels, type GalleryBlock, type GalleryFace } from './galleryModel';

/** The wall's side, in blocks. */
const WALL = 5;

/** One tile in one block's section. */
interface TileRow {
  readonly tile: TileName;
  readonly root: HTMLElement;
  draw(climate: ClimatePoint): void;
}

/** Runs `run` when the browser is idle, or soon where it cannot tell (Safari); the result cancels it. */
function whenIdle(run: () => void): () => void {
  if (typeof requestIdleCallback === 'function') {
    const id = requestIdleCallback(() => run());
    return () => cancelIdleCallback(id);
  }
  const id = setTimeout(run, 0);
  return () => clearTimeout(id);
}

const errorText = (e: unknown): string => (e instanceof Error ? e.message : String(e));

/** An empty canvas of `size` × `size` pixels; the CSS gives its class the size on the page. */
function picture(className: string, size: number): HTMLCanvasElement {
  const canvas = el('canvas', className);
  canvas.width = size;
  canvas.height = size;
  return canvas;
}

function show(canvas: HTMLCanvasElement, rgba: Uint8ClampedArray): void {
  const context = canvas.getContext('2d');
  if (context === null) throw new Error('this browser gives no 2D canvas');
  context.putImageData(new ImageData(new Uint8ClampedArray(rgba), canvas.width, canvas.height), 0, 0);
}

function figure(canvas: HTMLCanvasElement, caption: string): HTMLElement {
  const f = el('figure');
  f.append(canvas, el('figcaption', '', caption));
  return f;
}

/** A titled line of small pictures, which wraps where it does not fit. */
function strip(title: string, figures: readonly HTMLElement[]): HTMLElement {
  const box = el('div');
  const line = el('div', 'gallery-strip');
  line.append(...figures);
  box.append(el('h4', '', title), line);
  return box;
}

function tileRow({ label, tile }: GalleryFace): TileRow {
  const { variants: count, cutout } = TILE_INFO[tile];
  const face = picture('gallery-face', N);
  const variants = Array.from({ length: count }, () => picture('gallery-variant', N));
  const levels = Array.from({ length: LEVELS }, (_, k) => picture('gallery-level', N >> k));
  const wall = picture('gallery-wall', WALL * N);
  const small = el('div', 'gallery-small');
  small.append(
    strip(count === 1 ? '1 variant' : `${count} variants`, variants.map((c, i) => figure(c, `Variant ${i + 1}`))),
    strip('Smaller levels, for seeing it from afar', levels.map((c) => figure(c, `${c.width} × ${c.width}`))),
  );
  const root = el('div', 'gallery-tile');
  root.append(figure(face, `${label}: ${tile}`), small, figure(wall, `Wall of ${WALL} × ${WALL} blocks`));
  return {
    tile,
    root,
    draw(climate) {
      const painted = paintTile(tile);
      show(face, tilePixels(tile, painted[0]!, climate));
      variants.forEach((c, i) => show(c, tilePixels(tile, painted[i]!, climate)));
      mipLevels(painted[0]!, cutout).forEach((level, k) => show(levels[k]!, tilePixels(tile, level, climate)));
      show(wall, wallPixels(tile, WALL, WALL, climate));
    },
  };
}

export function mountGalleryPage(root: HTMLElement, q: URLSearchParams): { dispose(): void } {
  const blocks = galleryBlocks();
  const shownTiles = new Set(blocks.flatMap((b) => b.faces.map((f) => f.tile)));

  const climateSelect = el('select');
  climateSelect.id = 'gallery-climate';
  climateSelect.append(...CLIMATE_POINTS.map((p) => new Option(p.name, p.name)));
  const climateLabel = el('label', 'gallery-field');
  climateLabel.append(el('span', '', 'Climate of the grass and leaves'), climateSelect);
  const status = el('p', '', 'Painting the tiles…');
  status.id = 'gallery-status';
  status.dataset.state = 'painting';
  status.setAttribute('role', 'status');
  const times = el('p');
  times.id = 'gallery-times';
  const heading = el('div');
  heading.append(el('h1', '', 'Textures'), el('p', '', `${blocks.length} blocks, ${shownTiles.size} tiles of ${N} × ${N} pixels`));
  const state = el('div', 'gallery-state');
  state.append(status, times);
  const toolbar = el('header', 'gallery-toolbar');
  toolbar.append(heading, climateLabel, state);

  // One section per block, under its group's heading.
  const rows: TileRow[] = [];
  const sections = new Map<string, HTMLElement>();
  const section = (b: GalleryBlock): HTMLElement => {
    const s = el('section', 'gallery-block');
    s.id = `gallery-${b.key}`;
    const own = b.faces.map(tileRow);
    rows.push(...own);
    s.append(el('h3', '', b.title), ...own.map((r) => r.root));
    sections.set(b.key, s);
    return s;
  };
  const main = el('main');
  for (const group of new Set(blocks.map((b) => b.group))) {
    main.append(el('h2', '', GROUP_TITLES[group]), ...blocks.filter((b) => b.group === group).map(section));
  }
  const page = el('div', 'gallery');
  page.append(toolbar, main);
  root.append(page);

  const focus = galleryFocus(q);
  if (focus !== null) sections.get(focus)!.scrollIntoView();

  const climate = (): ClimatePoint => CLIMATE_POINTS.find((p) => p.name === climateSelect.value)!;
  const painted = new Map<TileName, number>();
  climateSelect.addEventListener('change', () => {
    // A tile still to be painted takes the climate at its step.
    for (const r of rows) if (TILE_INFO[r.tile].tint !== 'none' && painted.has(r.tile)) r.draw(climate());
  });

  // The focused block's tiles first, then the page's order.
  const focused = blocks.find((b) => b.key === focus)?.faces.map((f) => f.tile) ?? [];
  const queue = [...new Set([...focused, ...shownTiles])];
  const paint = (tile: TileName): void => {
    const own = rows.filter((r) => r.tile === tile);
    try {
      const start = performance.now();
      paintTile(tile);
      const ms = performance.now() - start;
      for (const r of own) r.draw(climate());
      painted.set(tile, ms);
    } catch (e) {
      for (const r of own) r.root.append(el('p', 'gallery-error', `${tile} could not be painted: ${errorText(e)}`));
    }
  };
  const finish = (): void => {
    const changed = changedTiles(lock);
    const slowest = [...painted].sort((a, b) => b[1] - a[1]).slice(0, 3);
    const total = [...painted.values()].reduce((sum, ms) => sum + ms, 0);
    times.textContent = `Painted in ${Math.round(total)} ms. Slowest: ${slowest.map(([t, ms]) => `${t} ${ms.toFixed(1)} ms`).join(', ')}`;
    status.textContent = changed.length === 0 ? 'All tiles match the record' : `Differ from the record: ${changed.join(', ')}`;
    status.dataset.state = 'done';
  };
  let cancel: (() => void) | null = null;
  const step = (): void => {
    cancel = null;
    const tile = queue.shift();
    if (tile === undefined) return finish();
    paint(tile);
    cancel = whenIdle(step);
  };
  cancel = whenIdle(step);

  return {
    dispose() {
      cancel?.();
      cancel = null;
      page.remove();
    },
  };
}
