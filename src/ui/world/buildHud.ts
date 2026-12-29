/**
 * The build HUD (SP5a spec §4.3, D9), in `#world-host`: the crosshair `+` at the centre, shown while the canvas holds
 * the pointer lock; the hotbar, nine 40 × 40 px swatches 10 px above the bottom centre, each its block's painted picture
 * (SP8a spec §2.1) or a flat colour, the active one with a 2 px white border; and the slot's name 8 px above them for
 * `SLOT_NAME_MS` after a change of the hotbar (a timer `dispose` clears). Text only through `textContent`. Nothing is
 * mounted when `hud` is false (captures, panoramas).
 * SP5c (spec §1.3, D3): the selection tool's label `#world-select-label`, above the slot name, set by `setSelectLabel`
 * when the tool's state, its counts or a refusal change (never per frame) and hidden with the tool off.
 *
 * The swatches follow the hotbar through its `subscribe`; `refresh`, which the page calls on every rendered frame,
 * only shows or hides the crosshair when the lock changed, and allocates nothing.
 */
import { slotName, type Hotbar } from '../../player/hotbar';
import type { Slot } from '../../player/interaction';
import { FLAT_COLORS } from '../../textures/flatColors';
import { el } from '../common/dom';
import type { TileIcons } from '../common/tileIcons';
import { VOXEL_COLORS } from '../crossSection/voxels';

/** How long the slot's name shows after a change, ms. */
export const SLOT_NAME_MS = 1500;

/** The empty bucket's swatch: a bucket's metal grey (it is no block, so it has no flat colour). */
const EMPTY_BUCKET_RGB: readonly [number, number, number] = [170, 175, 182];

const css = (c: readonly [number, number, number]): string => `rgb(${c[0]}, ${c[1]}, ${c[2]})`;

/** A slot's swatch colour: the block's flat colour (`textures/flatColors.ts`), water's and lava's, the empty bucket's grey. */
export function swatchColor(slot: Slot): string {
  if ('type' in slot) return css(FLAT_COLORS.get(slot.type) ?? VOXEL_COLORS.unknown);
  if ('fluid' in slot) return css(slot.fluid === 'water' ? VOXEL_COLORS.water : VOXEL_COLORS.lava);
  return css(EMPTY_BUCKET_RGB);
}

/** Draws a slot's swatch, here and in the palette: its painted picture where `icons` has one, else its flat colour. */
export function paintSwatch(swatch: HTMLElement, slot: Slot, icons: TileIcons | undefined): void {
  const url = icons?.urlOf(slot) ?? null;
  swatch.style.background = url === null ? swatchColor(slot) : `center / cover no-repeat url("${url}")`;
  swatch.classList.toggle('pictured', url !== null);
}

export function mountBuildHud(host: HTMLElement, o: { hotbar: Hotbar; hud: boolean; locked(): boolean; icons?: TileIcons }): {
  refresh(): void;
  /** Shows the selection tool's label with `text` (written only when it differs), or hides it on null (SP5c §1.3). */
  setSelectLabel(text: string | null): void;
  dispose(): void;
} {
  if (!o.hud) return { refresh() {}, setSelectLabel() {}, dispose() {} };
  const { hotbar } = o;
  const cross = el('div', 'world-crosshair', '+');
  cross.id = 'world-crosshair';
  cross.hidden = true;
  const name = el('div', 'world-slot-name');
  name.id = 'world-slot-name';
  name.hidden = true;
  const label = el('div', 'world-select-label');
  label.id = 'world-select-label';
  label.hidden = true;
  const bar = el('div', 'world-hotbar');
  bar.id = 'world-hotbar';
  const swatches: HTMLElement[] = [];
  for (let i = 0; i < hotbar.slots.length; i++) {
    const s = el('div', 'world-hotbar-slot');
    swatches.push(s);
    bar.append(s);
  }
  host.append(cross, label, name, bar);

  const draw = (): void => {
    for (let i = 0; i < swatches.length; i++) {
      const s = swatches[i]!;
      const slot = hotbar.slots[i]!;
      paintSwatch(s, slot, o.icons);
      s.title = slotName(slot);
      s.classList.toggle('active', i === hotbar.active);
    }
  };
  draw();

  let nameTimer: ReturnType<typeof setTimeout> | null = null;
  const clearNameTimer = (): void => {
    if (nameTimer !== null) clearTimeout(nameTimer);
    nameTimer = null;
  };
  const unsubscribe = hotbar.subscribe(() => {
    draw();
    name.textContent = slotName(hotbar.slots[hotbar.active]!);
    name.hidden = false;
    clearNameTimer();
    nameTimer = setTimeout(() => {
      nameTimer = null;
      name.hidden = true;
    }, SLOT_NAME_MS);
  });

  let shownLocked = false;
  /** The label's text as last written, so the same text is not written twice. */
  let labelText = '';
  return {
    refresh() {
      const locked = o.locked();
      if (locked === shownLocked) return;
      shownLocked = locked;
      cross.hidden = !locked;
    },
    setSelectLabel(text) {
      if (text === null) {
        label.hidden = true;
        return;
      }
      if (text !== labelText) {
        labelText = text;
        label.textContent = text;
      }
      label.hidden = false;
    },
    dispose() {
      unsubscribe();
      clearNameTimer();
      cross.remove();
      label.remove();
      name.remove();
      bar.remove();
    },
  };
}
