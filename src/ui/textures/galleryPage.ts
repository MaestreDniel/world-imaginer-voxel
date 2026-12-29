/**
 * The texture gallery, `/?textures` (SP8a spec §5): every block's tiles as the game paints them. The page is an index: in
 * the inventory's groups, one card per block with its most telling face at 3 ×, and a search over their titles and keys. A
 * card, or `?textures=<key>`, opens its block's detail above the groups, one at a time, with one row per tile: the face at
 * 8 ×, its variants at 3 ×, its six levels at one size, and a wall of 5 × 5 blocks at 2 ×. Previous and Next go round the
 * cards shown, Close and Escape close the detail, and the address names the open block.
 *
 * The page paints for itself, one tile per idle step, so it needs no worker, WebGL or shared memory; a detail opened
 * before its tiles' turn paints them at once. Every tile is painted, whatever is open or found. At the end
 * `#gallery-status` (`data-state="done"`) says whether the tiles match `test/textures.lock.json`, and `#gallery-times` how
 * long the painting took. The climate recolours only the tinted tiles. All text goes through `textContent`.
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
import { createUrlWriter } from '../common/urlWriter';
import { GROUP_TITLES } from '../palette';
import './gallery.css';
import { cardFace, changedTiles, galleryBlocks, galleryFocus, galleryMatches, wallPixels, type GalleryBlock, type GalleryFace } from './galleryModel';

/** The wall's side, in blocks. */
const WALL = 5;

/** The pictures of one tile on one card, or in one row of the detail. */
interface TilePictures {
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

function tileRow({ label, tile }: GalleryFace): TilePictures {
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

/** A block's card: a button with one face and the title. */
interface Card extends TilePictures {
  readonly block: GalleryBlock;
  readonly root: HTMLButtonElement;
}

function button(id: string, text = ''): HTMLButtonElement {
  const b = el('button', '', text);
  b.id = id;
  b.type = 'button';
  return b;
}

function blockCard(block: GalleryBlock): Card {
  const { tile } = cardFace(block);
  const face = picture('gallery-card-face', N);
  const root = button(`gallery-card-${block.key}`);
  root.className = 'gallery-card';
  root.append(face, el('span', '', block.title));
  return { block, tile, root, draw: (climate) => show(face, tilePixels(tile, paintTile(tile)[0]!, climate)) };
}

/** A control of the toolbar under its name. */
function field(name: string, control: HTMLElement): HTMLElement {
  const label = el('label', 'gallery-field');
  label.append(el('span', '', name), control);
  return label;
}

export function mountGalleryPage(root: HTMLElement, q: URLSearchParams): { dispose(): void } {
  const blocks = galleryBlocks();
  /** The tiles still to be painted, in the page's order. */
  const queue = new Set(blocks.flatMap((b) => b.faces.map((f) => f.tile)));

  const search = el('input');
  search.id = 'gallery-search';
  search.type = 'search';
  search.autocomplete = 'off';
  const climateSelect = el('select');
  climateSelect.id = 'gallery-climate';
  climateSelect.append(...CLIMATE_POINTS.map((p) => new Option(p.name, p.name)));
  const status = el('p', '', 'Painting the tiles…');
  status.id = 'gallery-status';
  status.dataset.state = 'painting';
  status.setAttribute('role', 'status');
  const times = el('p');
  times.id = 'gallery-times';
  const heading = el('div');
  heading.append(el('h1', '', 'Textures'), el('p', '', `${blocks.length} blocks, ${queue.size} tiles of ${N} × ${N} pixels`));
  const state = el('div', 'gallery-state');
  state.append(status, times);
  const toolbar = el('header', 'gallery-toolbar');
  toolbar.append(heading, field('Search by name', search), field('Climate of the grass and leaves', climateSelect), state);

  // The detail: its buttons stay, so that they keep the focus, and the open block's section is made anew.
  const previous = button('gallery-previous', 'Previous');
  const next = button('gallery-next', 'Next');
  const closeButton = button('gallery-close', 'Close');
  const bar = el('div', 'gallery-bar');
  bar.append(previous, next, closeButton);
  const detail = el('div');
  detail.id = 'gallery-detail';
  detail.hidden = true;
  detail.tabIndex = -1;
  detail.setAttribute('role', 'region');
  detail.append(bar);

  // The index: the cards under their groups' headings.
  const none = el('p');
  none.id = 'gallery-none';
  none.setAttribute('role', 'status');
  const cards = blocks.map(blockCard);
  const groups = [...new Set(blocks.map((b) => b.group))].map((group) => {
    const own = cards.filter((c) => c.block.group === group);
    const grid = el('div', 'gallery-grid');
    grid.append(...own.map((c) => c.root));
    const box = el('div');
    box.append(el('h2', '', GROUP_TITLES[group]), grid);
    return { box, own };
  });
  const main = el('main');
  main.append(detail, none, ...groups.map((g) => g.box));
  const page = el('div', 'gallery');
  page.append(toolbar, main);
  root.append(page);

  const climate = (): ClimatePoint => CLIMATE_POINTS.find((p) => p.name === climateSelect.value)!;
  const drawn = new WeakSet<TilePictures>();
  /** Draws the pictures; where they cannot be, their place says why. */
  const draw = (p: TilePictures): void => {
    try {
      p.draw(climate());
      drawn.add(p);
    } catch (e) {
      p.root.append(el('span', 'gallery-error', `${p.tile} could not be painted: ${errorText(e)}`));
    }
  };
  const painted = new Map<TileName, number>();
  /** Paints a tile whose turn has not come yet, and draws its cards. */
  const paint = (tile: TileName): void => {
    if (!queue.delete(tile)) return;
    try {
      const start = performance.now();
      paintTile(tile);
      painted.set(tile, performance.now() - start);
    } catch {
      // `draw` meets the same error and shows it.
    }
    for (const c of cards) if (c.tile === tile) draw(c);
  };

  const url = createUrlWriter((u) => history.replaceState(null, '', u));
  let open: { readonly card: Card; readonly section: HTMLElement; readonly rows: readonly TilePictures[] } | null = null;
  const openDetail = (card: Card): void => {
    if (open === null) document.addEventListener('keydown', onKeyDown);
    else open.section.remove();
    const { key, title, faces } = card.block;
    const section = el('section', 'gallery-block');
    section.id = `gallery-${key}`;
    const rows = faces.map(tileRow);
    section.append(el('h3', '', title), ...rows.map((r) => r.root));
    open = { card, section, rows };
    detail.append(section);
    detail.setAttribute('aria-label', title);
    detail.hidden = false;
    detail.scrollIntoView();
    for (const r of rows) {
      paint(r.tile);
      draw(r);
    }
  };
  /** Closes the detail; returns the card of the block it showed. */
  const closeDetail = (): Card | null => {
    if (open === null) return null;
    const { card, section } = open;
    open = null;
    document.removeEventListener('keydown', onKeyDown);
    section.remove();
    detail.hidden = true;
    url.set('?textures');
    return card;
  };
  const go = (card: Card): void => {
    openDetail(card);
    url.set(`?textures=${card.block.key}`);
  };
  /** Opens the card `by` places on among those shown, round the ends. */
  const step = (by: number): void => {
    const shown = cards.filter((c) => !c.root.hidden);
    go(shown[(shown.indexOf(open!.card) + by + shown.length) % shown.length]!);
  };
  const back = (): void => closeDetail()?.root.focus();
  function onKeyDown(e: KeyboardEvent): void {
    if (e.key !== 'Escape') return;
    e.preventDefault();
    back();
  }
  for (const c of cards) {
    c.root.addEventListener('click', () => {
      go(c);
      detail.focus({ preventScroll: true });
    });
  }
  previous.addEventListener('click', () => step(-1));
  next.addEventListener('click', () => step(1));
  closeButton.addEventListener('click', back);

  search.addEventListener('input', () => {
    // The detail would stand between the box and what it finds.
    closeDetail();
    for (const c of cards) c.root.hidden = !galleryMatches(c.block, search.value);
    for (const g of groups) g.box.hidden = g.own.every((c) => c.root.hidden);
    none.textContent = groups.every((g) => g.box.hidden) ? `No block matches “${search.value.trim()}”` : '';
  });
  climateSelect.addEventListener('change', () => {
    // A tile still to be painted takes the climate at its step.
    for (const p of [...cards, ...(open?.rows ?? [])]) if (TILE_INFO[p.tile].tint !== 'none' && drawn.has(p)) draw(p);
  });

  const focus = galleryFocus(q);
  if (focus !== null) openDetail(cards.find((c) => c.block.key === focus)!);

  const finish = (): void => {
    const changed = changedTiles(lock);
    const slowest = [...painted].sort((a, b) => b[1] - a[1]).slice(0, 3);
    const total = [...painted.values()].reduce((sum, ms) => sum + ms, 0);
    times.textContent = `Painted in ${Math.round(total)} ms. Slowest: ${slowest.map(([t, ms]) => `${t} ${ms.toFixed(1)} ms`).join(', ')}`;
    status.textContent = changed.length === 0 ? 'All tiles match the record' : `Differ from the record: ${changed.join(', ')}`;
    status.dataset.state = 'done';
  };
  let cancel: (() => void) | null = null;
  const paintNext = (): void => {
    cancel = null;
    const [tile] = queue;
    if (tile === undefined) return finish();
    paint(tile);
    cancel = whenIdle(paintNext);
  };
  cancel = whenIdle(paintNext);

  return {
    dispose() {
      cancel?.();
      cancel = null;
      document.removeEventListener('keydown', onKeyDown);
      url.dispose();
      page.remove();
    },
  };
}
