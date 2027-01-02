/**
 * The sounds' worker's logic (SP8c1 spec §4.4), pure like `textureHandler.ts`: the clock comes in, and a test calls it in
 * Node. It never throws: every failure is a `soundFailed`. The one file of `src/` that imports the recipes, so that the
 * page's bundle holds none.
 */
import type { SoundKey } from '../audio/keys';
import { makeSound, soundPrint } from '../audio/synth/index';
import type { MakeSoundMsg, SoundFailedMsg, SoundMadeMsg } from './protocol';

const text = (e: unknown): string => (e instanceof Error ? `${e.name}: ${e.message}` : String(e));

/** The request's id, for the answer to a malformed one too; −1: it has none. */
const idOf = (m: unknown): number =>
  (typeof m === 'object' && m !== null && 'id' in m && typeof m.id === 'number' && Number.isInteger(m.id) ? m.id : -1);

/** The shape alone: `makeSound` refuses a key or a variant there is not. */
const isMakeSound = (m: unknown): m is MakeSoundMsg =>
  typeof m === 'object' && m !== null && 'type' in m && m.type === 'makeSound' && idOf(m) !== -1
  && 'key' in m && typeof m.key === 'string' && 'variant' in m && typeof m.variant === 'number';

/** Makes one sound; its channels' buffers are to be transferred. */
export function handleSounds(m: unknown, now: () => number): { msg: SoundMadeMsg | SoundFailedMsg; transfer: ArrayBuffer[] } {
  const id = idOf(m);
  if (!isMakeSound(m)) return { msg: { type: 'soundFailed', id, error: 'malformed message' }, transfer: [] };
  try {
    const start = now();
    const s = makeSound({ key: m.key as SoundKey, variant: m.variant });
    const print = soundPrint(s);
    return {
      msg: { type: 'soundMade', id, rate: s.rate, channels: s.channels, print, ms: now() - start },
      transfer: s.channels.map((x) => x.buffer as ArrayBuffer),
    };
  } catch (e) {
    return { msg: { type: 'soundFailed', id, error: text(e) }, transfer: [] };
  }
}
