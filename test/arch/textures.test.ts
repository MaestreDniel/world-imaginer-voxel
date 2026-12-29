import { writeFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import {
  currentTextureLock, formatTextureLock, readTextureLock, TEXTURE_LOCK_PATH, textureLockDiff, type TextureLock,
} from '../harness/textureLock';

// SP8a spec §8. `npm run test:accept-textures` (ACCEPT_TEXTURES=1) rewrites the lock and prints the changed names; a
// commit that changes the lock names them in its message.
test('test/textures.lock.json holds the tile of every face, the tiles\' fingerprints and the climate\'s', () => {
  const current = currentTextureLock();
  if (process.env.ACCEPT_TEXTURES === '1') {
    const changed = textureLockDiff(readTextureLock(), current);
    if (changed.length > 0) writeFileSync(TEXTURE_LOCK_PATH, formatTextureLock(current));
    // Not `console.log`: vitest hides a passing test's console when an agent runs it.
    process.stdout.write(`${changed.length > 0 ? changed.join('\n') : 'no changes; lock unchanged'}\n`);
    return;
  }
  expect(textureLockDiff(readTextureLock(), current)).toEqual([]);
});

const GRASS = ['grass_side', 'grass_side', 'grass_side', 'grass_side', 'grass_top', 'dirt'];
const LOCK: TextureLock = {
  format: 1,
  faces: { stone: 'stone', grass_block: GRASS, dirt: 'dirt' },
  tiles: { stone: '0123456789abcdef', dirt: '0123456789abcdee' },
  climate: '0123456789abcdef',
};

test('textureLockDiff: equal locks give nothing, a changed face its name, a missing lock every name', () => {
  expect(textureLockDiff(LOCK, structuredClone(LOCK))).toEqual([]);
  expect(textureLockDiff(LOCK, { ...LOCK, faces: { ...LOCK.faces, grass_block: [...GRASS.slice(0, 5), 'stone'] } })).toEqual(['face grass_block']);
  expect(textureLockDiff(null, LOCK)).toEqual(['format', 'face stone', 'face grass_block', 'face dirt', 'tile stone', 'tile dirt', 'climate']);
});

test('textureLockDiff: faces, tiles, then climate, each in the order of the new lock, then the names only the old one has', () => {
  const next: TextureLock = { format: 1, faces: { sand: 'sand', stone: 'dirt', dirt: 'dirt' }, tiles: { sand: '0', stone: '1' } };
  expect(textureLockDiff(LOCK, next)).toEqual(['face sand', 'face stone', 'face grass_block', 'tile sand', 'tile stone', 'tile dirt', 'climate']);
});

test('formatTextureLock: two-space JSON, one entry a line, that parses back', () => {
  const text = formatTextureLock({ format: 1, faces: { stone: 'stone', grass_block: GRASS } });
  expect(text).toBe([
    '{',
    '  "format": 1,',
    '  "faces": {',
    '    "stone": "stone",',
    '    "grass_block": ["grass_side", "grass_side", "grass_side", "grass_side", "grass_top", "dirt"]',
    '  }',
    '}',
    '',
  ].join('\n'));
  expect(JSON.parse(formatTextureLock(LOCK))).toEqual(LOCK);
});
