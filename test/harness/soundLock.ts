/**
 * The sounds' lock (SP8c1 spec §8.1): `test/sounds.lock.json` holds the fingerprint of every variant of every sound, over
 * its rate and its samples' bytes. It is a lock and not a golden: a changed recipe needs no new `GENERATOR_VERSION`.
 * `npm run test:accept-sounds` rewrites it, and `test/unit/soundLock.test.ts` fails while the file and the code differ.
 */
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { allRefs, makeSound, soundPrint } from '../../src/audio/synth/index';
import type { SoundRef } from '../../src/audio/types';

export interface SoundLock {
  readonly format: 1;
  /** `<key>#<variant>` → 16 hex digits, in the order of `allRefs`. */
  readonly sounds: Readonly<Record<string, string>>;
}

export const SOUND_LOCK_PATH: string = fileURLToPath(new URL('../sounds.lock.json', import.meta.url));

/** A sound's name in the lock. */
export const soundName = ({ key, variant }: SoundRef): string => `${key}#${variant}`;

/** The lock the code gives now: every sound is made. */
export function currentSoundLock(): SoundLock {
  return { format: 1, sounds: Object.fromEntries(allRefs().map((ref) => [soundName(ref), soundPrint(makeSound(ref))])) };
}

/** Reads the lock; null when the file does not exist. */
export function readSoundLock(path = SOUND_LOCK_PATH): SoundLock | null {
  return existsSync(path) ? (JSON.parse(readFileSync(path, 'utf8')) as SoundLock) : null;
}

/** The names whose prints differ: in the order of `b`, then those only `a` has. A missing lock, or one of another format, has none. */
export function soundLockDiff(a: SoundLock | null, b: SoundLock): string[] {
  const old = a?.format === b.format ? a.sounds : {};
  return [...new Set([...Object.keys(b.sounds), ...Object.keys(old)])].filter((name) => old[name] !== b.sounds[name]);
}

/** The file's text: JSON at two spaces, one sound a line. */
export function formatSoundLock(l: SoundLock): string {
  return `${JSON.stringify(l, null, 2)}\n`;
}
