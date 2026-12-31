/**
 * The world saved by version 11 (`test/harness/v11World.ts`, SP8b1 spec §4.11): the fixture is the save its literals
 * describe, and the page's open gives every saved entry back. No case names today's version, so all hold on any
 * later one.
 */
import { expect, test } from 'vitest';
import { colKeyCx, colKeyCz } from '../../src/core/coords';
import { decodeColumnDiff } from '../../src/persist/diffCodec';
import { createMemoryKV } from '../../src/persist/memory';
import { createSaves } from '../../src/persist/saves';
import { openPersistWorld } from '../harness/persistWorld';
import { readV11World, V11, v11Entries, type V11Entry } from '../harness/v11World';

const lines = (entries: readonly V11Entry[]): string[] => entries.map((e) => e.join()).sort();

test('the fixture is a version 11 save whose entries are the literals, at rest', () => {
  const { world, cols } = readV11World().dump;
  expect([world.generatorVersion, world.schemaVersion, world.seedText, world.profile]).toEqual([11, 8, V11.seed, V11.profile]);
  const saved: V11Entry[] = [];
  for (const c of cols) {
    const { diff, ticks } = decodeColumnDiff(c.bytes, world.stateTable.length);
    expect(ticks).toEqual([]);
    diff.value.forEach((value, i) => {
      const idx = diff.idx[i]!;
      saved.push([16 * colKeyCx(c.key) + (idx & 15), 16 * diff.sy[i]! - 64 + (idx >> 8), 16 * colKeyCz(c.key) + ((idx >> 4) & 15), value]);
    });
  }
  expect(saved).toHaveLength(160);
  expect(lines(saved)).toEqual(lines(v11Entries()));
});

test.each([['at the hut', V11.hutCentre], ['on land', V11.centre]] as const)('the version 11 world opens with every saved entry in place: %s', async (_, [cx, cz]) => {
  const { world, state, cols } = readV11World().dump;
  const kv = createMemoryKV();
  const player = { ...state.player!, x: 16 * cx + 8.5, z: 16 * cz + 7.5 };
  expect((await createSaves(kv).create(world, { ...state, player })).status).toBe('complete');
  expect((await kv.write(cols.map((c) => ({ op: 'put' as const, store: 'diffs' as const, key: [world.id, c.key], value: c.bytes })))).status).toBe('complete');
  const entries = v11Entries();
  const here = entries.filter(([x, , z]) => Math.abs((x >> 4) - cx) <= 4 && Math.abs((z >> 4) - cz) <= 4);
  expect(here).toHaveLength(cx === V11.centre[0] ? 64 : 96);
  const w = await openPersistWorld({ kv, worldId: world.id, rd: 4 });
  try {
    expect([w.centre.cx, w.centre.cz]).toEqual([cx, cz]);
    expect([w.opened.loaded.entries, w.opened.loaded.skippedColumns]).toEqual([entries.length, 0]);
    w.store.enterRead();
    try {
      expect(here.map(([x, y, z]): V11Entry => [x, y, z, ((w.store.blockAt(x, y, z) << 8) | w.store.fluidAt(x, y, z)) >>> 0])).toEqual(here);
    } finally {
      w.store.exitRead();
    }
    // The sim holds them all, the other site's too: none dropped for what is generated under it.
    let held = 0;
    for (const c of cols) held += (await w.settle(w.simClient.diff(colKeyCx(c.key), colKeyCz(c.key)), 'a column\'s diff'))!.value.length;
    expect(held).toBe(entries.length);
  } finally {
    w.dispose();
  }
});
