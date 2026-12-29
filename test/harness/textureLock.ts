/**
 * The textures' lock (SP8a spec §8): `test/textures.lock.json` holds the tile of every face, by state key and tile name,
 * so a new tile renumbers nothing, and the fingerprints of every painted tile and of the climate's colour maps. It is a
 * lock and not a golden: a brush stroke needs no new `GENERATOR_VERSION`. `npm run test:accept-textures` rewrites it,
 * and `test/arch/textures.test.ts` fails while the file and the code differ.
 */
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { TILE_NAMES } from '../../src/core/tiles';
import { climateFingerprint } from '../../src/textures/climateColors';
import { tileFingerprint } from '../../src/textures/paint';
import { AIR, REGISTRY } from '../../src/world/blocks/index';
import { FACE_COUNT } from '../../src/world/blocks/kinds';

export interface TextureLock {
  readonly format: 1;
  /** Canonical state key → the tile of all six faces, or six tiles in face order; every state but air, in state order. */
  readonly faces: Record<string, string | readonly string[]>;
  /** Tile name → the fingerprint of its bytes, in id order. */
  readonly tiles?: Record<string, string>;
  /** The fingerprint of the climate's colour maps. */
  readonly climate?: string;
}

export const TEXTURE_LOCK_PATH: string = fileURLToPath(new URL('../textures.lock.json', import.meta.url));

/** The lock the code gives now. */
export function currentTextureLock(): TextureLock {
  const faces: Record<string, string | readonly string[]> = {};
  for (let s = 0; s < REGISTRY.stateCount; s++) {
    if (s === AIR) continue;
    const names = Array.from(REGISTRY.FACE_TEX.subarray(FACE_COUNT * s, FACE_COUNT * (s + 1)), (id) => TILE_NAMES[id]!);
    faces[REGISTRY.stateKey(s)] = names.every((n) => n === names[0]) ? names[0]! : names;
  }
  const tiles: Record<string, string> = {};
  for (const t of TILE_NAMES) if (t !== 'missing') tiles[t] = tileFingerprint(t);
  return { format: 1, faces, tiles, climate: climateFingerprint() };
}

/** Reads the lock; null when the file does not exist. */
export function readTextureLock(path = TEXTURE_LOCK_PATH): TextureLock | null {
  return existsSync(path) ? (JSON.parse(readFileSync(path, 'utf8')) as TextureLock) : null;
}

/** The keys whose values differ, as `<kind> <key>`: in the order of `b`, then those only `a` has. */
function changedKeys(kind: string, a: Readonly<Record<string, unknown>> = {}, b: Readonly<Record<string, unknown>> = {}): string[] {
  const text = (v: unknown): string | undefined => JSON.stringify(v);
  return [...new Set([...Object.keys(b), ...Object.keys(a)])].filter((k) => text(a[k]) !== text(b[k])).map((k) => `${kind} ${k}`);
}

/** The names that differ between the lock `a` (null: none yet) and `b`: `format`, `face <state>`, `tile <name>`, `climate`. */
export function textureLockDiff(a: TextureLock | null, b: TextureLock): string[] {
  return [
    ...(a?.format === b.format ? [] : ['format']),
    ...changedKeys('face', a?.faces, b.faces),
    ...changedKeys('tile', a?.tiles, b.tiles),
    ...(a?.climate === b.climate ? [] : ['climate']),
  ];
}

/** The file's text: JSON at two spaces, one entry a line. */
export function formatTextureLock(l: TextureLock): string {
  const value = (v: string | readonly string[]): string =>
    typeof v === 'string' ? JSON.stringify(v) : `[${v.map((n) => JSON.stringify(n)).join(', ')}]`;
  const table = (t: Readonly<Record<string, string | readonly string[]>>): string =>
    `{\n${Object.entries(t).map(([k, v]) => `    ${JSON.stringify(k)}: ${value(v)}`).join(',\n')}\n  }`;
  const fields = [`"format": ${l.format}`, `"faces": ${table(l.faces)}`];
  if (l.tiles !== undefined) fields.push(`"tiles": ${table(l.tiles)}`);
  if (l.climate !== undefined) fields.push(`"climate": ${value(l.climate)}`);
  return `{\n${fields.map((f) => `  ${f}`).join(',\n')}\n}\n`;
}
