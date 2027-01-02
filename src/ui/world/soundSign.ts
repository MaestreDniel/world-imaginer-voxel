/**
 * The small sign that asks for a click while the browser holds the sound back (SP8c1 spec §7.2). Chrome needs it for less
 * than a moment, so `styles.css` lets it appear only after 0.5 s; it lets clicks through.
 */
import { el } from '../common/dom';

/** Mounts it in `host`, hidden. */
export function mountSoundSign(host: HTMLElement): { show(on: boolean): void; dispose(): void } {
  const box = el('div', 'sound-sign', 'Click to turn the sound on');
  box.id = 'sound-sign';
  box.hidden = true;
  host.append(box);
  return {
    show(on) { box.hidden = !on; },
    dispose() { box.remove(); },
  };
}
