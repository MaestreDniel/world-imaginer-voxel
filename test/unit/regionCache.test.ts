import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeEach, describe, expect, test } from 'vitest';
import { fnv1a64, fnv1a64Bytes, hex64, type Hash64 } from '../../src/core/hash';
import { seedFromInput } from '../../src/core/seed';
import { genKey, stageHashes } from '../../src/core/stage/hash';
import { ambientGenOptions } from '../../src/gen/context';
import { fillColumnD, regionHash } from '../../src/metrics/region';
import { WATER_SOURCE } from '../../src/world/blocks/fluid';
import { AIR, ICE, OBSIDIAN, STONE } from '../../src/world/blocks/index';
import {
  finalAt, protoAt, REC_AUX_B, REC_GEN_BLOCK_MASK, REC_GEN_BLOCKS, REC_GEN_FLUID, REC_GEN_FLUID_MASK, REC_REVEAL,
} from '../../src/world/store/columnTable';
import { FINAL_BLOCKS, FINAL_FLUID, uniformCode } from '../../src/world/store/section';
import { createStore, type VoxelStore } from '../../src/world/store/store';
import {
  encodeRegionDump, parseRegionDump, rebuildRegion, REGION_CACHE_DIR, REGION_CACHE_FORMAT, REGION_CACHE_PRUNE_MS, regionCacheKey,
  regionCachePath, SRC_KEY_SCOPE, srcKey, srcKeyOf, type RegionCacheHeader,
} from '../harness/cache';
import { ctxFor, paramsWith } from '../harness/gen';
import { featuresOf, pick } from '../harness/genOptions';
import { genRegion, litRegionHash, type GenRegionOptions } from '../harness/region';

const MiB = 1 << 20;
const DIR = fileURLToPath(new URL('../.cache/regionCacheUnit/', import.meta.url));
const SCRATCH = fileURLToPath(new URL('../.cache/regionCacheUnitSrc/', import.meta.url));
/** The dump's header bytes (format 7: `features` at offset 44); the first column's record follows. */
const HEAD = 48;

/**
 * Byte offset and size of the first dense slot (a block slot at descriptor 3·sy, else a fluid or cave slot) of the dump's
 * first column.
 */
function firstDenseSlot(b: Buffer): [number, number] {
  const d0 = HEAD + 4 * 16;
  for (let i = 0; i < 72; i++) if (b.readInt32LE(d0 + 4 * i) >= 0) return [d0 + 4 * 72, i % 3 === 0 ? 8192 : 4096];
  throw new Error('the first column has no dense slot');
}

const header = (over: Partial<RegionCacheHeader> = {}): RegionCacheHeader => ({
  genKey: [1, 2], srcKey: [3, 4], cx0: -2, cz0: 5, w: 3, h: 2, upTo: 'T', features: 0, ...over,
});

describe('the cache key (§6.1)', () => {
  test('REGION_CACHE_FORMAT is 7 (SP8b1 spec §4.5: the generated-block layer\'s sections and the features word joined the dump); the dumps live in test/.cache/regions/<hex64 of the key>.bin', () => {
    expect(REGION_CACHE_FORMAT).toBe(7);
    expect(REGION_CACHE_DIR).toBe(fileURLToPath(new URL('../.cache/regions/', import.meta.url)));
    const h = header();
    expect(regionCachePath(h)).toBe(join(REGION_CACHE_DIR, `${hex64(regionCacheKey(h))}.bin`));
    expect(regionCachePath(h, '/x/y')).toBe(join('/x/y', `${hex64(regionCacheKey(h))}.bin`));
  });

  test('the key is genKey + srcKey + format + region + upTo + features', () => {
    const h = header();
    expect(regionCacheKey(h)).toEqual(fnv1a64(`${hex64([1, 2])}|${hex64([3, 4])}|${REGION_CACHE_FORMAT}|-2|5|3|2|T|0`));
    expect(regionCacheKey(header({ features: 9 }))).toEqual(fnv1a64(`${hex64([1, 2])}|${hex64([3, 4])}|${REGION_CACHE_FORMAT}|-2|5|3|2|T|9`));
    const others: Array<Partial<RegionCacheHeader>> = [
      { genKey: [1, 3] }, { srcKey: [4, 4] }, { cx0: -1 }, { cz0: 6 }, { w: 2 }, { h: 3 }, { upTo: 'D' }, { features: 1 },
    ];
    const all = new Set([hex64(regionCacheKey(h)), ...others.map((o) => hex64(regionCacheKey(header(o))))]);
    expect(all.size).toBe(others.length + 1);
  });
});

describe('srcKey (§6.1)', () => {
  test('SRC_KEY_SCOPE includes src/light/, src/mesh/ and src/workers/worldJobs.ts', () => {
    expect([...SRC_KEY_SCOPE]).toEqual([
      'src/core/', 'src/world/', 'src/gen/', 'src/light/', 'src/mesh/', 'src/metrics/region.ts', 'src/workers/worldJobs.ts', 'test/harness/cache.ts',
    ]);
  });

  test('FNV-1a 64 of the sorted paths and bytes: any change in scope is a new key, outside scope none', () => {
    rmSync(SCRATCH, { recursive: true, force: true });
    const put = (rel: string, text: string) => {
      mkdirSync(join(SCRATCH, rel, '..'), { recursive: true });
      writeFileSync(join(SCRATCH, rel), text);
    };
    put('src/core/a.ts', 'export const A = 1;\n');
    put('src/core/deep/b.ts', 'export const B = 2;\n');
    put('src/world/w.ts', 'w');
    put('src/gen/g.ts', 'g');
    put('src/metrics/region.ts', 'r');
    put('src/metrics/other.ts', 'o');
    put('src/ui/u.ts', 'u');
    put('test/harness/cache.ts', 'c');
    const k0 = hex64(srcKeyOf(SCRATCH));
    expect(hex64(srcKeyOf(SCRATCH))).toBe(k0);
    const changes: Array<[string, () => void, () => void, boolean]> = [
      ['a byte in src/core', () => put('src/core/deep/b.ts', 'export const B = 3;\n'), () => put('src/core/deep/b.ts', 'export const B = 2;\n'), true],
      ['a new file in src/gen', () => put('src/gen/h.ts', ''), () => rmSync(join(SCRATCH, 'src/gen/h.ts')), true],
      ['a renamed file', () => renameSync(join(SCRATCH, 'src/world/w.ts'), join(SCRATCH, 'src/world/v.ts')), () => renameSync(join(SCRATCH, 'src/world/v.ts'), join(SCRATCH, 'src/world/w.ts')), true],
      ['metrics/region.ts', () => put('src/metrics/region.ts', 'r2'), () => put('src/metrics/region.ts', 'r'), true],
      ['test/harness/cache.ts', () => put('test/harness/cache.ts', 'c2'), () => put('test/harness/cache.ts', 'c'), true],
      ['bytes moved across a file boundary', () => { put('src/core/a.ts', 'export const A = 1;\nx'); put('src/core/deep/b.ts', 'export const B = 2;'); },
        () => { put('src/core/a.ts', 'export const A = 1;\n'); put('src/core/deep/b.ts', 'export const B = 2;\n'); }, true],
      ['another metrics file', () => put('src/metrics/other.ts', 'o2'), () => put('src/metrics/other.ts', 'o'), false],
      ['src/ui', () => put('src/ui/u.ts', 'u2'), () => put('src/ui/u.ts', 'u'), false],
    ];
    for (const [what, change, undo, differs] of changes) {
      change();
      expect(hex64(srcKeyOf(SCRATCH)) !== k0, what).toBe(differs);
      undo();
      expect(hex64(srcKeyOf(SCRATCH)), `${what} undone`).toBe(k0);
    }
    rmSync(SCRATCH, { recursive: true, force: true });
  });

  test('srcKey() is the repository key', () => {
    expect(srcKey()).toEqual(srcKeyOf(fileURLToPath(new URL('../../', import.meta.url))));
  });
});

describe('genRegion with the cache (§6.1)', () => {
  const params = paramsWith();
  const base: GenRegionOptions = {
    seed: '42', params, cx0: 3, cz0: -1, w: 2, h: 2, upTo: 'T', order: 'spiral', threads: 1, cache: true, cacheDir: DIR,
  };
  const keyOf = (o: GenRegionOptions, src: Hash64 = srcKey()): RegionCacheHeader => ({
    genKey: genKey(seedFromInput(o.seed), stageHashes(o.params)), srcKey: src, cx0: o.cx0, cz0: o.cz0, w: o.w, h: o.h, upTo: 'T',
    features: featuresOf(ambientGenOptions()),
  });
  const files = () => (existsSync(DIR) ? readdirSync(DIR).sort() : []);

  beforeEach(() => rmSync(DIR, { recursive: true, force: true }));
  afterAll(() => rmSync(DIR, { recursive: true, force: true }));

  test('cache: false (the default) never reads or writes a dump', async () => {
    const r = await genRegion({ ...base, cache: false });
    expect(r.cacheHit).toBe(false);
    const { cache: _c, ...noCache } = base;
    expect((await genRegion(noCache)).cacheHit).toBe(false);
    expect(files()).toEqual([]);
  });

  test('a miss generates and writes the dump; a hit rebuilds the same region through the writer API', async () => {
    const cold = await genRegion({ ...base, cache: false });
    const a = await genRegion(base);
    expect(a.cacheHit).toBe(false);
    expect(files()).toEqual([`${hex64(regionCacheKey(keyOf(base)))}.bin`]);
    const b = await genRegion(base);
    expect(b.cacheHit).toBe(true);
    expect(b.view.hash()).toBe(cold.view.hash());
    expect(b.columnsPerThread).toEqual([0]);
    expect(b.timings.perColumnMs.length).toBe(4);
    for (let cz = -1; cz < 1; cz++) {
      for (let cx = 3; cx < 5; cx++) {
        const dense = (d: Int32Array) => [...d].map((x) => (x >= 0 ? 'dense' : x));
        expect(dense(b.view.descriptors(cx, cz))).toEqual(dense(cold.view.descriptors(cx, cz)));
        const base2 = b.view.store.table.find(cx, cz);
        expect(b.view.store.table.status(base2)).toBe(1);
        expect(b.view.store.table.blockVersion(base2)).toBe(1);
      }
    }
    for (const [x, z] of [[48, -16], [79, 15], [60, -3]] as const) {
      for (let y = -64; y < 320; y += 7) expect(b.view.block(x, y, z)).toBe(cold.view.block(x, y, z));
      expect(b.view.biome(x, z)).toBe(cold.view.biome(x, z));
      expect(b.view.worldSurfaceWG(x, z)).toBe(cold.view.worldSurfaceWG(x, z));
    }
    // The live slots are exactly the dense entries plus the aux slots (nothing leaked by the rebuild).
    let dense = 0;
    let denseBytes = 0;
    for (let cz = -1; cz < 1; cz++) {
      for (let cx = 3; cx < 5; cx++) {
        const d = b.view.descriptors(cx, cz);
        // Per section: blocks, fluid, cave (SP6a spec §3.3); the fluid and cave slots are byte slots.
        for (let sy = 0; sy < 24; sy++) {
          if (d[3 * sy]! >= 0) dense++;
          if (d[3 * sy + 1]! >= 0) denseBytes++;
          if (d[3 * sy + 2]! >= 0) denseBytes++;
        }
      }
    }
    const s = b.view.store;
    expect(s.blockPool.slotCount() - s.blockPool.freeCount()).toBe(dense);
    // Each of the 4 columns holds an aux A and an aux B slot.
    expect(s.bytePool.slotCount() - s.bytePool.freeCount()).toBe(denseBytes + 8);
  });

  test('a changed srcKey is a miss and writes its own dump', async () => {
    await genRegion(base);
    const other: Hash64 = [0x12345678, 0x9abcdef0];
    const r = await genRegion({ ...base, srcKey: other });
    expect(r.cacheHit).toBe(false);
    expect(files()).toEqual([`${hex64(regionCacheKey(keyOf(base)))}.bin`, `${hex64(regionCacheKey(keyOf(base, other)))}.bin`].sort());
    expect((await genRegion({ ...base, srcKey: other })).cacheHit).toBe(true);
    expect((await genRegion(base)).cacheHit).toBe(true);
  });

  test('a header that disagrees with the key is a miss and the file is overwritten', async () => {
    const shifted = { ...base, cx0: 4 };
    await genRegion(shifted);
    const right = regionCachePath(keyOf(base), DIR);
    // The dump of another region under this key's name.
    copyFileSync(regionCachePath(keyOf(shifted), DIR), right);
    const wrong = readFileSync(right);
    const r = await genRegion(base);
    expect(r.cacheHit).toBe(false);
    expect(readFileSync(right).equals(wrong)).toBe(false);
    const again = await genRegion(base);
    expect(again.cacheHit).toBe(true);
    expect(again.view.hash()).toBe(r.view.hash());
  });

  test.each([
    ['a changed header field (format)', (b: Buffer) => { b.writeUInt32LE(b.readUInt32LE(4) + 1, 4); return b; }],
    ['a changed header field (w)', (b: Buffer) => { b.writeUInt32LE(3, 32); return b; }],
    ['a changed header field (features)', (b: Buffer) => { b.writeUInt32LE(1, 44); return b; }],
    ['a truncated file', (b: Buffer) => b.subarray(0, b.length - 1)],
    ['an empty file', () => Buffer.alloc(0)],
    ['a column record of another column', (b: Buffer) => { b.writeInt32LE(b.readInt32LE(HEAD) + 64, HEAD); return b; }],
    ['a dense slot overwritten with one value (same length)', (b: Buffer) => { const [o, n] = firstDenseSlot(b); b.fill(0, o, o + n); return b; }],
    ['one flipped bit in a dense slot (same length)', (b: Buffer) => { b[firstDenseSlot(b)[0] + 100]! ^= 1; return b; }],
    ['one flipped bit in the last column\'s aux A bytes (same length)', (b: Buffer) => { b[b.length - 8 - 4096 - 2048]! ^= 4; return b; }],
    ['one flipped bit in the last column\'s aux B bytes (same length)', (b: Buffer) => { b[b.length - 8 - 2048]! ^= 4; return b; }],
    ['a trailing byte appended', (b: Buffer) => Buffer.concat([b, Buffer.alloc(1)])],
  ] as const)('%s is a miss and the file is rewritten', async (_what, damage) => {
    const first = await genRegion(base);
    const path = regionCachePath(keyOf(base), DIR);
    const good = readFileSync(path);
    const out = damage(Buffer.from(good));
    writeFileSync(path, out);
    const r = await genRegion(base);
    expect(r.cacheHit).toBe(false);
    expect(r.view.hash()).toBe(first.view.hash());
    expect(readFileSync(path).equals(good)).toBe(true);
    expect(statSync(path).size).toBe(good.length);
  });

  test('the header: magic, format, genKey, srcKey, cx0, cz0, w, h, upTo, features; then the first record', async () => {
    await genRegion(base);
    const b = readFileSync(regionCachePath(keyOf(base), DIR));
    const k = keyOf(base);
    expect(b.toString('latin1', 0, 4)).toBe('WIRC');
    expect([b.readUInt32LE(4), b.readUInt32LE(8), b.readUInt32LE(12), b.readUInt32LE(16), b.readUInt32LE(20)])
      .toEqual([REGION_CACHE_FORMAT, k.genKey[0], k.genKey[1], k.srcKey[0], k.srcKey[1]]);
    expect([b.readInt32LE(24), b.readInt32LE(28), b.readUInt32LE(32), b.readUInt32LE(36), b.toString('latin1', 40, 44)]).toEqual([3, -1, 2, 2, 'T\0\0\0']);
    expect(b.readUInt32LE(44)).toBe(pick(0, 15));
    // Column (3, −1) first: record ints 0-3 are cx, cz, status Proto, epoch 0.
    expect([b.readInt32LE(HEAD), b.readInt32LE(HEAD + 4), b.readInt32LE(HEAD + 8), b.readInt32LE(HEAD + 12)]).toEqual([3, -1, 1, 0]);
    // The last 8 bytes are the FNV-1a 64 (lo, hi) of everything before them.
    expect([b.readUInt32LE(b.length - 8), b.readUInt32LE(b.length - 4)]).toEqual([...fnv1a64Bytes(b.subarray(0, b.length - 8))]);
  });

  test('a hit refreshes the dump\'s mtime, so the prune grace counts from its last use', async () => {
    await genRegion(base);
    const path = regionCachePath(keyOf(base), DIR);
    const old = new Date(Date.now() - 2 * REGION_CACHE_PRUNE_MS);
    utimesSync(path, old, old);
    expect(statSync(path).mtimeMs).toBeLessThan(Date.now() - REGION_CACHE_PRUNE_MS);
    expect((await genRegion(base)).cacheHit).toBe(true);
    expect(statSync(path).mtimeMs).toBeGreaterThan(Date.now() - REGION_CACHE_PRUNE_MS);
    // A dump of another srcKey written now therefore keeps it: it is no longer old.
    await genRegion({ ...base, srcKey: [9, 9] });
    expect(existsSync(path)).toBe(true);
  });

  test('writing a dump deletes the dumps of other srcKeys untouched for REGION_CACHE_PRUNE_MS; this srcKey\'s and recent ones stay', async () => {
    expect(REGION_CACHE_PRUNE_MS).toBe(15 * 60 * 1000);
    const k1: Hash64 = [1, 1];
    const k2: Hash64 = [2, 2];
    const at = (o: Partial<GenRegionOptions>, src: Hash64) => regionCachePath(keyOf({ ...base, ...o }, src), DIR);
    const age = (path: string) => { const t = new Date(Date.now() - 2 * REGION_CACHE_PRUNE_MS); utimesSync(path, t, t); };
    await genRegion({ ...base, srcKey: k1 });
    await genRegion({ ...base, cx0: 4, srcKey: k1 });
    await genRegion({ ...base, srcKey: k2 });
    // Every dump is recent: nothing is deleted, whatever its srcKey.
    expect(files()).toHaveLength(3);
    // An old dump of k1, an old dump of k2, an old file that is no dump, a foreign file and a temporary file.
    age(at({}, k1));
    age(at({}, k2));
    writeFileSync(join(DIR, 'junk.bin'), 'not a dump');
    age(join(DIR, 'junk.bin'));
    writeFileSync(join(DIR, 'notes.txt'), 'kept');
    age(join(DIR, 'notes.txt'));
    writeFileSync(join(DIR, 'x.bin.1.2.tmp'), 'in flight');
    age(join(DIR, 'x.bin.1.2.tmp'));
    // A miss of k2 writes its dump and deletes what can never hit again: the old k1 dump and the junk.
    expect((await genRegion({ ...base, cz0: 0, srcKey: k2 })).cacheHit).toBe(false);
    const left = [at({}, k2), at({ cx0: 4 }, k1), at({ cz0: 0 }, k2)].map((p) => p.slice(DIR.length)).concat(['notes.txt', 'x.bin.1.2.tmp']);
    expect(files()).toEqual(left.sort());
    // The old dump of k2 (this srcKey) stayed and still hits; k1's recent dump goes once it is old too.
    expect((await genRegion({ ...base, srcKey: k2 })).cacheHit).toBe(true);
    age(at({ cx0: 4 }, k1));
    await genRegion({ ...base, cx0: 5, srcKey: k2 });
    expect(existsSync(at({ cx0: 4 }, k1))).toBe(false);
    expect(existsSync(at({}, k2))).toBe(true);
  });

  test('a format-3 dump is ignored', async () => {
    const first = await genRegion(base);
    const path = regionCachePath(keyOf(base), DIR);
    // A dump relabelled as format 3 and summed again: well-formed but for its format (format 3 had no cave channel).
    const two = Buffer.from(readFileSync(path));
    two.writeUInt32LE(3, 4);
    const sum = fnv1a64Bytes(two.subarray(0, two.length - 8));
    two.writeUInt32LE(sum[0], two.length - 8);
    two.writeUInt32LE(sum[1], two.length - 4);
    const k = keyOf(base);
    // Under its format-3 name it is never read, and once it is old the next write prunes it.
    const name2 = `${hex64(fnv1a64(`${hex64(k.genKey)}|${hex64(k.srcKey)}|3|${k.cx0}|${k.cz0}|${k.w}|${k.h}|${k.upTo}`))}.bin`;
    expect(name2).not.toBe(path.slice(DIR.length));
    writeFileSync(join(DIR, name2), two);
    // Under this format's name it is a miss, and the dump is rewritten.
    writeFileSync(path, two);
    const r = await genRegion(base);
    expect(r.cacheHit).toBe(false);
    expect(r.view.hash()).toBe(first.view.hash());
    expect(readFileSync(path).readUInt32LE(4)).toBe(REGION_CACHE_FORMAT);
    const old = new Date(Date.now() - 2 * REGION_CACHE_PRUNE_MS);
    utimesSync(join(DIR, name2), old, old);
    await genRegion({ ...base, cx0: 4 });
    expect(existsSync(join(DIR, name2))).toBe(false);
    expect((await genRegion(base)).cacheHit).toBe(true);
  });
});

describe('the dump of D and L regions (SP4a spec §9.2, format 3; ruling P31)', () => {
  const o: GenRegionOptions = { seed: '42', params: paramsWith(), cx0: -7, cz0: 2, w: 2, h: 1, upTo: 'L', order: 'spiral', threads: 1 };
  const header = (upTo: 'D' | 'L'): RegionCacheHeader => ({ genKey: [5, 6], srcKey: [7, 8], cx0: -7, cz0: 2, w: 2, h: 1, upTo, features: 0 });

  test.each(['D', 'L'] as const)('upTo %s: the dump holds R at its status with the final light and aux A, and rebuilds it exactly', async (upTo) => {
    const src = (await genRegion({ ...o, upTo })).view.store;
    const h = header(upTo);
    const bytes = encodeRegionDump(src, h);
    const b = Buffer.from(bytes);
    // Column (−7, 2) first: cx, cz, status (Decorated 2 or Published 3), epoch 0, blockVersion 2, lightVersion 0 or 1.
    expect([0, 4, 8, 12, 16, 20].map((at) => b.readInt32LE(HEAD + at)))
      .toEqual([-7, 2, upTo === 'L' ? 3 : 2, 0, 2, upTo === 'L' ? 1 : 0]);
    const cols = parseRegionDump(bytes, h)!;
    expect(cols).not.toBeNull();
    // The other header (upTo) is a miss.
    expect(parseRegionDump(bytes, header(upTo === 'L' ? 'D' : 'L'))).toBeNull();
    const dst = createStore({ shared: false, maxBlockBytes: 64 * (1 << 20), maxByteBytes: 64 * (1 << 20) });
    rebuildRegion(dst, cols);
    for (let cx = -7; cx < -5; cx++) {
      const [bs, bd] = [src.table.find(cx, 2), dst.table.find(cx, 2)];
      expect([dst.table.status(bd), dst.table.blockVersion(bd), dst.table.lightVersion(bd)])
        .toEqual([src.table.status(bs), src.table.blockVersion(bs), src.table.lightVersion(bs)]);
      const [fs, fd] = [src.final(cx, 2)!, dst.final(cx, 2)!];
      for (let sy = 0; sy < 24; sy++) {
        const [ls, ld] = [fs.sectionLight(sy), fd.sectionLight(sy)];
        expect(typeof ld).toBe(typeof ls);
        expect(typeof ld === 'number' ? ld : [...ld]).toEqual(typeof ls === 'number' ? ls : [...ls]);
        // D shares the proto into the final set, the fluid of the sections its settle changed aside (the generated-fluid
        // layer's, SP7a D23), and the rebuild does the same.
        expect(dst.table.ints[finalAt(bd, sy)]).toBe(dst.table.ints[protoAt(bd, sy)]);
        const settled = ((src.table.ints[bs + REC_GEN_FLUID_MASK]! >>> sy) & 1) !== 0;
        expect(dst.table.ints[finalAt(bd, sy) + 2]).toBe(dst.table.ints[settled ? bd + REC_GEN_FLUID + sy : protoAt(bd, sy) + 1]);
        expect(dst.table.ints[finalAt(bd, sy) + 4]).toBe(dst.table.ints[protoAt(bd, sy) + 2]);
        const [ff, fe] = [fs.sectionFluid(sy), fd.sectionFluid(sy)];
        expect(typeof fe === 'number' ? fe : [...fe]).toEqual(typeof ff === 'number' ? ff : [...ff]);
      }
      const aux = (v: typeof fs) => [...new Uint8Array(v.aux()!.worldSurfaceWG.buffer, v.aux()!.worldSurfaceWG.byteOffset, 4096)];
      expect(aux(fd)).toEqual(aux(fs));
    }
    expect(litRegionHash(dst, -7, 2, 2, 1)).toBe(litRegionHash(src, -7, 2, 2, 1));
    // The rebuilt region dumps to the same layout (slot ids aside, which depend on the allocation order).
    const again = Buffer.from(encodeRegionDump(dst, h));
    expect(again.length).toBe(b.length);
    expect(again.readInt32LE(HEAD + 8)).toBe(b.readInt32LE(HEAD + 8));
    // One flipped bit in the last column's last dense slot (same length) is a miss.
    const damaged = Buffer.from(b);
    damaged[damaged.length - 8 - 2 * 4096 - 100]! ^= 1;
    expect(parseRegionDump(damaged, h)).toBeNull();
  });

  /**
   * A 5 × 5 around (0, 0) built through setProto: stone below y 60, air above, a water source at (8, 75, 8) of the
   * centre in a stone face (lx ≥ 8, y 60 … 79) that falls west into the open (a spring by its shape, SP7b spec §3.4);
   * D settles the centre, and its step 2b gives it a reveal slot (SP7b D19).
   */
  function springColumn(): VoxelStore {
    const src = createStore({ shared: false, maxBlockBytes: 16 * MiB, maxByteBytes: 16 * MiB });
    const blocks = new Uint16Array(4096);
    const fluid = new Uint8Array(4096);
    for (let cz = -2; cz <= 2; cz++) {
      for (let cx = -2; cx <= 2; cx++) {
        const w = src.claimColumn(cx, cz, 0);
        for (let sy = 0; sy < 24; sy++) {
          for (let i = 0; i < 4096; i++) {
            const lx = i & 15, lz = (i >> 4) & 15, y = 16 * sy + (i >> 8) - 64;
            const centre = cx === 0 && cz === 0;
            const spring = centre && lx === 8 && lz === 8 && y === 75;
            blocks[i] = y < 60 || (centre && lx >= 8 && y < 80 && !spring) ? STONE : AIR;
            fluid[i] = spring ? WATER_SOURCE : 0;
          }
          w.setProto(sy, blocks, fluid);
        }
        w.auxB().seedSections[0] = cx === 0 && cz === 0 ? 1 << ((75 + 64) >> 4) : 0;
        w.aux();
        w.commit(1);
      }
    }
    expect(fillColumnD(src, ctxFor('42'), 0, 0, () => false)).toBe(true);
    return src;
  }

  test('a settled D column round-trips (SP7a D23, rulings P1, P10): final fluid, the generated-fluid layer and its mask, generated(), the versions and the proto hash equal', () => {
    const src = springColumn();
    const bs = src.table.find(0, 0);
    const mask = src.table.ints[bs + REC_GEN_FLUID_MASK]!;
    expect(mask, 'D settled at least one section').not.toBe(0);
    const hd: RegionCacheHeader = { genKey: [5, 6], srcKey: [7, 8], cx0: 0, cz0: 0, w: 1, h: 1, upTo: 'D', features: 0 };
    const dst = createStore({ shared: false, maxBlockBytes: 16 * MiB, maxByteBytes: 16 * MiB });
    rebuildRegion(dst, parseRegionDump(encodeRegionDump(src, hd), hd)!);
    const bd = dst.table.find(0, 0);
    expect([dst.table.status(bd), dst.table.blockVersion(bd), dst.table.lightVersion(bd), dst.table.ints[bd + REC_GEN_FLUID_MASK]])
      .toEqual([src.table.status(bs), src.table.blockVersion(bs), src.table.lightVersion(bs), mask]);
    expect(hex64(regionHash(dst, 0, 0, 1, 1))).toBe(hex64(regionHash(src, 0, 0, 1, 1)));
    const [fs, fd, gs, gd] = [src.final(0, 0)!, dst.final(0, 0)!, src.generated(0, 0)!, dst.generated(0, 0)!];
    for (let sy = 0; sy < 24; sy++) {
      const settled = ((mask >>> sy) & 1) !== 0;
      // The layer references the final fluid entry in a settled section; elsewhere the final fluid is the proto's.
      expect(dst.table.ints[bd + REC_GEN_FLUID + sy]).toBe(settled ? dst.table.ints[finalAt(bd, sy) + 2] : -1);
      if (!settled) expect(dst.table.ints[finalAt(bd, sy) + 2]).toBe(dst.table.ints[protoAt(bd, sy) + 1]);
      const [a, b] = [fs.sectionFluid(sy), fd.sectionFluid(sy)];
      expect(typeof b).toBe(typeof a);
      expect(typeof b === 'number' ? b : [...b]).toEqual(typeof a === 'number' ? a : [...a]);
      const [ga, gb] = [gs.sectionFluid(sy), gd.sectionFluid(sy)];
      expect(typeof gb === 'number' ? gb : [...gb]).toEqual(typeof ga === 'number' ? ga : [...ga]);
    }
    expect(gd.fluid(7, 70, 8)).toBe(fs.fluid(7, 70, 8));
    expect(gd.fluid(7, 70, 8)).not.toBe(0);
    // A final fluid entry that is neither the proto's nor the layer's is refused.
    const settledSy = 31 - Math.clz32(mask & -mask);
    const keep = src.table.ints[bs + REC_GEN_FLUID + settledSy]!;
    src.table.ints[bs + REC_GEN_FLUID + settledSy] = -1;
    expect(() => encodeRegionDump(src, hd)).toThrow(/generated-fluid layer/);
    src.table.ints[bs + REC_GEN_FLUID + settledSy] = keep;
  });

  test('a dump of a region holding a spring column round-trips its reveal slot\'s words after aux B (SP7b D19, spec §3.5, format 6); REC_REVEAL\'s presence joins the rebuild check', () => {
    const src = springColumn();
    const words = src.final(0, 0)!.revealTable()!;
    expect(words, 'the spring column holds a reveal slot').not.toBeNull();
    expect(words.length).toBeGreaterThan(3);
    const hd: RegionCacheHeader = { genKey: [5, 6], srcKey: [7, 8], cx0: 0, cz0: 0, w: 1, h: 1, upTo: 'D', features: 0 };
    const b = Buffer.from(encodeRegionDump(src, hd));
    // The slot's 3 + count words are the column's last bytes, after its 4096 aux B bytes.
    const at = b.length - 8 - 4 * words.length;
    expect([...new Uint32Array(b.buffer.slice(b.byteOffset + at, b.byteOffset + at + 4 * words.length))]).toEqual([...words]);
    const cols = parseRegionDump(b, hd)!;
    expect(cols).not.toBeNull();
    const dst = createStore({ shared: false, maxBlockBytes: 16 * MiB, maxByteBytes: 16 * MiB });
    rebuildRegion(dst, cols);
    const bd = dst.table.find(0, 0);
    expect(dst.table.ints[bd + REC_REVEAL]).toBeGreaterThanOrEqual(0);
    expect([...dst.final(0, 0)!.revealTable()!]).toEqual([...words]);
    // A record whose int 14 says −1 beside a restored slot (or the converse) fails the rebuild check.
    const again = parseRegionDump(b, hd)!;
    again[0]!.record[REC_REVEAL] = -1;
    const other = createStore({ shared: false, maxBlockBytes: 16 * MiB, maxByteBytes: 16 * MiB });
    expect(() => rebuildRegion(other, again)).toThrow(/record int 14/);
  });

  test('a dump whose record has int 14 ≥ 0 but no reveal slot block is refused (a miss)', () => {
    const src = springColumn();
    const n = src.final(0, 0)!.revealTable()!.length;
    const hd: RegionCacheHeader = { genKey: [5, 6], srcKey: [7, 8], cx0: 0, cz0: 0, w: 1, h: 1, upTo: 'D', features: 0 };
    const b = Buffer.from(encodeRegionDump(src, hd));
    expect(b.readInt32LE(HEAD + 4 * REC_REVEAL)).toBeGreaterThanOrEqual(0);
    // The same dump without the slot's words, summed again: well-formed but for the missing block.
    const cut = Buffer.alloc(b.length - 4 * n);
    b.copy(cut, 0, 0, b.length - 8 - 4 * n);
    const sum = fnv1a64Bytes(cut.subarray(0, cut.length - 8));
    cut.writeUInt32LE(sum[0], cut.length - 8);
    cut.writeUInt32LE(sum[1], cut.length - 4);
    expect(parseRegionDump(cut, hd)).toBeNull();
    // The column's record relabelled −1 over the same bytes is a miss too (a slot block no record names).
    const relabelled = Buffer.from(b);
    relabelled.writeInt32LE(-1, HEAD + 4 * REC_REVEAL);
    const sum2 = fnv1a64Bytes(relabelled.subarray(0, relabelled.length - 8));
    relabelled.writeUInt32LE(sum2[0], relabelled.length - 8);
    relabelled.writeUInt32LE(sum2[1], relabelled.length - 4);
    expect(parseRegionDump(relabelled, hd)).toBeNull();
  });

  test("a dump of R needs R at upTo's status; 'MESH' is never dumped", async () => {
    const t = (await genRegion({ ...o, upTo: 'T' })).view.store;
    expect(() => encodeRegionDump(t, header('L'))).toThrow(/not at status Published/);
    expect(() => encodeRegionDump(t, { ...header('L'), upTo: 'MESH' })).toThrow(/MESH/);
  });
});

describe('the dump with aux B (SP3b spec §7, format 2; the 72 proto descriptors of format 4)', () => {
  const MiB = 1 << 20;
  const h: RegionCacheHeader = { genKey: [5, 6], srcKey: [7, 8], cx0: 0, cz0: 0, w: 3, h: 1, upTo: 'T', features: 0 };
  /** Column 0 has aux A and aux B, column 1 aux A only, column 2 neither; every section uniform (no dense slot). */
  const source = (): VoxelStore => {
    const s = createStore({ shared: false, maxBlockBytes: 4 * MiB, maxByteBytes: 4 * MiB });
    for (let cx = 0; cx < 3; cx++) {
      const w = s.claimColumn(cx, 0, 2);
      for (let sy = 0; sy < 24; sy++) w.setProto(sy, new Uint16Array(4096).fill(sy < 4 ? 1 : 0), new Uint8Array(4096));
      if (cx < 2) {
        const a = w.aux();
        a.worldSurfaceWG[3] = 70 + cx;
        a.tintTH[767] = 9;
      }
      if (cx === 0) {
        const b = w.auxB();
        b.caveBiomeQ[0] = 1;
        b.caveBiomeQ[1535] = 2;
        b.surfaceBiomeQ[15] = 3;
      }
      w.commit(1);
    }
    return s;
  };

  test('per column: record, descriptors, dense slots, 4096 aux A bytes, then 4096 aux B bytes (zeros when absent)', () => {
    const b = Buffer.from(encodeRegionDump(source(), h));
    const col = 4 * (16 + 72) + 4096 + 4096;
    expect(b.length).toBe(HEAD + 3 * col + 8);
    const auxA = (k: number) => HEAD + k * col + 4 * 88;
    const auxB = (k: number) => auxA(k) + 4096;
    expect(b.readInt16LE(auxA(0) + 6)).toBe(70);
    expect(b.readInt16LE(auxA(1) + 6)).toBe(71);
    expect([b[auxB(0)], b[auxB(0) + 1535], b[auxB(0) + 1536 + 15]]).toEqual([1, 2, 3]);
    let other = 0;
    for (let i = 0; i < 4096; i++) if (i !== 0 && i !== 1535 && i !== 1551 && b[auxB(0) + i] !== 0) other++;
    expect(other).toBe(0);
    for (const k of [1, 2]) expect(b.subarray(auxB(k), auxB(k) + 4096).every((x) => x === 0)).toBe(true);
    expect(b.subarray(auxA(2), auxA(2) + 4096).every((x) => x === 0)).toBe(true);
  });

  test('a rebuild restores aux B where the column had one and allocates none where it had none', () => {
    const src = source();
    const cols = parseRegionDump(encodeRegionDump(src, h), h)!;
    expect(cols).not.toBeNull();
    const dst = createStore({ shared: false, maxBlockBytes: 4 * MiB, maxByteBytes: 4 * MiB });
    rebuildRegion(dst, cols);
    for (let cx = 0; cx < 3; cx++) {
      const [a, b] = [src.proto(cx, 0)!, dst.proto(cx, 0)!];
      const bytesB = (v: typeof a) => {
        const x = v.auxB();
        return x === null ? null : [...new Uint8Array(x.caveBiomeQ.buffer, x.caveBiomeQ.byteOffset, 4096)];
      };
      expect(bytesB(b), `column ${cx}`).toEqual(bytesB(a));
      expect(b.aux() === null, `column ${cx}`).toBe(a.aux() === null);
      expect(b.aux()?.worldSurfaceWG[3]).toBe(a.aux()?.worldSurfaceWG[3]);
      expect(dst.table.ints[dst.table.find(cx, 0) + REC_AUX_B]! >= 0).toBe(cx === 0);
    }
    // Exactly the aux slots of the source: two aux A, one aux B (every section is uniform).
    expect(dst.bytePool.slotCount() - dst.bytePool.freeCount()).toBe(3);
    // The dump of the rebuilt region is the dump of the source.
    expect(Buffer.from(encodeRegionDump(dst, h)).equals(Buffer.from(encodeRegionDump(src, h)))).toBe(true);
  });
});

describe('the dump with the cave channel (SP6a spec §3.3, format 4)', () => {
  const MiB = 1 << 20;
  const h: RegionCacheHeader = { genKey: [5, 6], srcKey: [7, 8], cx0: 2, cz0: -1, w: 2, h: 1, upTo: 'T', features: 0 };
  /** A T region written through setProto with cave bytes (T writes no tag before SP6a's Task 11): dense, uniform and absent. */
  const source = (): VoxelStore => {
    const s = createStore({ shared: false, maxBlockBytes: 4 * MiB, maxByteBytes: 4 * MiB });
    for (let cx = 2; cx < 4; cx++) {
      const w = s.claimColumn(cx, -1, 0);
      for (let sy = 0; sy < 24; sy++) {
        const blocks = new Uint16Array(4096).fill(sy < 8 ? 1 : 0);
        const fluid = new Uint8Array(4096);
        const cave = new Uint8Array(4096);
        if (sy === 4 + cx) for (let i = 0; i < 4096; i += 3) cave[i] = 1 + ((i + cx) % 9);
        if (sy === 2) cave.fill(6);
        w.setProto(sy, blocks, fluid, sy === 20 ? undefined : cave);
      }
      w.aux().worldSurfaceWG[0] = 9;
      w.commit(1);
    }
    return s;
  };

  test('a hit of a region with a non-zero cave section reads back the same cave() values and the same hash()', () => {
    const src = source();
    const bytes = encodeRegionDump(src, h);
    const cols = parseRegionDump(bytes, h)!;
    expect(cols).not.toBeNull();
    const dst = createStore({ shared: false, maxBlockBytes: 4 * MiB, maxByteBytes: 4 * MiB });
    rebuildRegion(dst, cols);
    for (let cx = 2; cx < 4; cx++) {
      const [a, b] = [src.proto(cx, -1)!, dst.proto(cx, -1)!];
      expect(b.sectionCave(2)).toBe(6);
      expect(b.sectionCave(4 + cx)).toBeInstanceOf(Uint8Array);
      for (let sy = 0; sy < 24; sy++) {
        for (let i = 0; i < 4096; i += 7) {
          const [lx, y, lz] = [i & 15, -64 + 16 * sy + (i >> 8), (i >> 4) & 15];
          expect(b.cave(lx, y, lz)).toBe(a.cave(lx, y, lz));
        }
      }
    }
    expect(hex64(regionHash(dst, 2, -1, 2, 1))).toBe(hex64(regionHash(src, 2, -1, 2, 1)));
    // One dense cave slot per column, one aux A each, nothing else in the byte pool.
    expect(dst.bytePool.slotCount() - dst.bytePool.freeCount()).toBe(4);
    // The rebuilt region dumps to the same bytes.
    expect(Buffer.from(encodeRegionDump(dst, h)).equals(Buffer.from(bytes))).toBe(true);
  });

  test('the layout: 72 proto descriptors (blocks, fluid, cave per section), then each dense cave slot\'s 4096 bytes in descriptor order', () => {
    const src = source();
    const b = Buffer.from(encodeRegionDump(src, h));
    const col = 4 * (16 + 72) + 4096 + 4096 + 4096;
    expect(b.length).toBe(HEAD + 2 * col + 8);
    const d0 = HEAD + 4 * 16;
    const base = src.table.find(2, -1);
    for (let i = 0; i < 72; i++) expect(b.readInt32LE(d0 + 4 * i), `descriptor ${i}`).toBe(src.table.ints[protoAt(base, 0) + i]);
    expect(b.readInt32LE(d0 + 4 * (3 * 2 + 2))).toBe(-7); // section 2: uniform cave 6
    expect(b.readInt32LE(d0 + 4 * (3 * 6 + 2))).toBeGreaterThanOrEqual(0); // section 6: dense
    expect(b.readInt32LE(d0 + 4 * (3 * 20 + 2))).toBe(-1); // section 20: absent, uniform 0
    const slot = b.subarray(d0 + 4 * 72, d0 + 4 * 72 + 4096);
    expect([...slot]).toEqual([...(src.proto(2, -1)!.sectionCave(6) as Uint8Array)]);
  });

  test('a D region\'s final cave is shared with its proto, like the blocks and fluid, and rebuilds shared', async () => {
    const o: GenRegionOptions = { seed: '42', params: paramsWith(), cx0: 0, cz0: 0, w: 1, h: 1, upTo: 'D', order: 'spiral', threads: 1 };
    const src = (await genRegion(o)).view.store;
    const hd: RegionCacheHeader = { genKey: [5, 6], srcKey: [7, 8], cx0: 0, cz0: 0, w: 1, h: 1, upTo: 'D', features: 0 };
    const base = src.table.find(0, 0);
    // A final cave entry that is not its proto's is refused, as the blocks and fluid are.
    const keep = src.table.ints[finalAt(base, 3) + 4]!;
    src.table.ints[finalAt(base, 3) + 4] = -5;
    expect(() => encodeRegionDump(src, hd)).toThrow(/not the proto's/);
    src.table.ints[finalAt(base, 3) + 4] = keep;
    const dst = createStore({ shared: false, maxBlockBytes: 16 * MiB, maxByteBytes: 16 * MiB });
    rebuildRegion(dst, parseRegionDump(encodeRegionDump(src, hd), hd)!);
    const bd = dst.table.find(0, 0);
    for (let sy = 0; sy < 24; sy++) expect(dst.table.ints[finalAt(bd, sy) + 4]).toBe(dst.table.ints[protoAt(bd, sy) + 2]);
  });
});

describe('the dump with the generated-block layer (SP8b1 spec §4.5, format 7)', () => {
  const h: RegionCacheHeader = { genKey: [5, 6], srcKey: [7, 8], cx0: 0, cz0: 0, w: 1, h: 1, upTo: 'D', features: 0 };
  /** Voxel index of (lx, ly, lz) in a section. */
  const vi = (lx: number, ly: number, lz: number) => (ly << 8) | (lz << 4) | lx;
  const store = () => createStore({ shared: false, maxBlockBytes: 4 * MiB, maxByteBytes: 4 * MiB });
  /** The sections D writes: one ice voxel, one obsidian voxel, all ice; and one with settled fluid only. */
  const [ICED, ROCK, SOLID_ICE, FLOW] = [7, 5, 6, 8];
  const BLOCK_MASK = (1 << ICED) | (1 << ROCK) | (1 << SOLID_ICE);
  const FLUID_MASK = BLOCK_MASK | (1 << FLOW);

  /** T: stone in sections 0 to 4, water sources in 5 and 6 and the lower half of 7, air above. D as named above. */
  function source(): VoxelStore {
    const s = store();
    const tFluid = (sy: number): Uint8Array => {
      const f = new Uint8Array(4096);
      if (sy === 5 || sy === 6) f.fill(WATER_SOURCE);
      if (sy === 7) f.fill(WATER_SOURCE, 0, 8 << 8);
      return f;
    };
    const w = s.claimColumn(0, 0, 0);
    for (let sy = 0; sy < 24; sy++) w.setProto(sy, new Uint16Array(4096).fill(sy < 5 ? STONE : AIR), tFluid(sy));
    w.commit(1);
    const d = s.reopenColumn(0, 0, 1);
    d.clearGeneratedFluid();
    for (let sy = 0; sy < 24; sy++) d.shareFinal(sy, new Uint8Array(4096));
    const put = (sy: number, blocks: Uint16Array, fluid: Uint8Array) => {
      d.replaceBlocks(sy, blocks, fluid);
      d.setGeneratedBlocks(sy);
      d.setGeneratedFluid(sy);
    };
    const one = (sy: number, at: number, state: number) => {
      const blocks = new Uint16Array(4096).fill(AIR);
      const fluid = tFluid(sy);
      blocks[at] = state;
      fluid[at] = 0;
      put(sy, blocks, fluid);
    };
    one(ICED, vi(3, 7, 4), ICE);
    one(ROCK, vi(9, 2, 1), OBSIDIAN);
    put(SOLID_ICE, new Uint16Array(4096).fill(ICE), new Uint8Array(4096));
    const flow = new Uint8Array(4096);
    flow[vi(1, 0, 1)] = WATER_SOURCE | 2;
    d.replaceFluid(FLOW, flow);
    d.setGeneratedFluid(FLOW);
    d.commit(2);
    return s;
  }

  /** The dump `b` summed again after a change. */
  const summed = (b: Buffer): Buffer => {
    const sum = fnv1a64Bytes(b.subarray(0, b.length - 8));
    b.writeUInt32LE(sum[0], b.length - 8);
    b.writeUInt32LE(sum[1], b.length - 4);
    return b;
  };

  test('a dump under one features word is a miss for another; the two have two paths', () => {
    const other = { ...h, features: 12 };
    expect(regionCachePath(other)).not.toBe(regionCachePath(h));
    const bytes = encodeRegionDump(source(), other);
    expect(Buffer.from(bytes).readUInt32LE(44)).toBe(12);
    expect(parseRegionDump(bytes, other)).not.toBeNull();
    expect(parseRegionDump(bytes, h)).toBeNull();
  });

  test('a column with ice, contact rock and settled fluid round-trips: final and generated blocks and fluid, both masks, the versions, the layer\'s slots', () => {
    const src = source();
    const bs = src.table.find(0, 0);
    expect([src.table.ints[bs + REC_GEN_BLOCK_MASK], src.table.ints[bs + REC_GEN_FLUID_MASK]]).toEqual([BLOCK_MASK, FLUID_MASK]);
    const dst = store();
    rebuildRegion(dst, parseRegionDump(encodeRegionDump(src, h), h)!);
    const bd = dst.table.find(0, 0);
    const { ints } = dst.table;
    expect([ints[bd + REC_GEN_BLOCK_MASK], ints[bd + REC_GEN_FLUID_MASK]]).toEqual([BLOCK_MASK, FLUID_MASK]);
    expect([dst.table.status(bd), dst.table.blockVersion(bd), dst.table.lightVersion(bd)])
      .toEqual([src.table.status(bs), src.table.blockVersion(bs), src.table.lightVersion(bs)]);
    const plain = (v: number | ArrayLike<number>) => (typeof v === 'number' ? v : Array.from(v));
    for (const read of ['final', 'generated'] as const) {
      const [a, b] = [src[read](0, 0)!, dst[read](0, 0)!];
      for (let sy = 0; sy < 24; sy++) {
        expect(plain(b.sectionBlocks(sy)), `${read} blocks ${sy}`).toEqual(plain(a.sectionBlocks(sy)));
        expect(plain(b.sectionFluid(sy)), `${read} fluid ${sy}`).toEqual(plain(a.sectionFluid(sy)));
      }
    }
    // The layers reference the final entries in the sections their masks hold, and nothing elsewhere.
    for (let sy = 0; sy < 24; sy++) {
      const f = finalAt(bd, sy);
      expect(ints[bd + REC_GEN_BLOCKS + sy], `block layer ${sy}`).toBe((BLOCK_MASK >>> sy) & 1 ? ints[f + FINAL_BLOCKS] : -1);
      expect(ints[bd + REC_GEN_FLUID + sy], `fluid layer ${sy}`).toBe((FLUID_MASK >>> sy) & 1 ? ints[f + FINAL_FLUID] : -1);
    }
    expect(dst.blockPool.refcount(ints[bd + REC_GEN_BLOCKS + ICED]!)).toBe(2);
    expect(ints[bd + REC_GEN_BLOCKS + SOLID_ICE]).toBe(uniformCode(ICE));
    const g = dst.generated(0, 0)!;
    expect([g.block(3, 55, 4), g.block(9, 18, 1), g.block(0, 40, 0)]).toEqual([ICE, OBSIDIAN, ICE]);
  });

  test('two refusals: a final blocks entry that is neither the proto\'s nor the layer\'s, and a section of the block mask that the fluid mask lacks', () => {
    const src = source();
    const base = src.table.find(0, 0);
    const { ints } = src.table;
    const refusedWith = (at: number, value: number) => {
      const keep = ints[at]!;
      ints[at] = value;
      expect(() => encodeRegionDump(src, h)).toThrow(/generated-block layer/);
      ints[at] = keep;
    };
    // In a section of the mask, and in one outside it.
    refusedWith(base + REC_GEN_BLOCKS + ICED, -1);
    refusedWith(finalAt(base, 12) + FINAL_BLOCKS, uniformCode(STONE));
    refusedWith(base + REC_GEN_FLUID_MASK, FLUID_MASK & ~(1 << SOLID_ICE));
    expect(() => encodeRegionDump(src, h)).not.toThrow();
  });

  test('the block sections follow the settled fluid ones; a mask over 24 bits, one the fluid mask lacks or a state outside 0 to 65,535 is a miss', () => {
    const b = Buffer.from(encodeRegionDump(source(), h));
    // From the end: the checksum, aux B and aux A, then the block sections 5 (dense), 6 (uniform) and 7 (dense).
    const at7 = b.length - 8 - 2 * 4096 - (4 + 8192);
    const at6 = at7 - 4;
    const at5 = at6 - (4 + 8192);
    expect(b.readInt32LE(at5)).toBeGreaterThanOrEqual(0);
    expect(b.readUInt16LE(at5 + 4 + 2 * vi(9, 2, 1))).toBe(OBSIDIAN);
    expect(b.readInt32LE(at6)).toBe(uniformCode(ICE));
    expect(b.readInt32LE(at7)).toBeGreaterThanOrEqual(0);
    expect(b.readUInt16LE(at7 + 4 + 2 * vi(3, 7, 4))).toBe(ICE);
    // Just before them, section 8's settled fluid (dense).
    expect(b[at5 - 4096 + vi(1, 0, 1)]).toBe(WATER_SOURCE | 2);
    const changed = (at: number, value: number) => {
      const c = Buffer.from(b);
      c.writeInt32LE(value, at);
      return parseRegionDump(summed(c), h);
    };
    expect(changed(at6, uniformCode(0xffff))).not.toBeNull();
    expect(changed(at6, uniformCode(0x10000))).toBeNull();
    const mask = HEAD + 4 * REC_GEN_BLOCK_MASK;
    expect(b.readInt32LE(mask)).toBe(BLOCK_MASK);
    expect(changed(mask, BLOCK_MASK)).not.toBeNull();
    expect(changed(mask, BLOCK_MASK | (1 << 24))).toBeNull();
    // Section 9 in place of section 6 keeps the length, but the fluid mask does not hold it.
    expect(changed(mask, (BLOCK_MASK & ~(1 << SOLID_ICE)) | (1 << 9))).toBeNull();
  });

  test('the rebuild check compares record int 15', () => {
    const cols = parseRegionDump(encodeRegionDump(source(), h), h)!;
    cols[0]!.record[REC_GEN_BLOCK_MASK] = BLOCK_MASK & ~(1 << ROCK);
    expect(() => rebuildRegion(store(), cols)).toThrow(/record int 15/);
  });
});

describe('the CI region cache steps (SP3b spec §7; one per metrics job since the parallel CI jobs)', () => {
  const CI = readFileSync(fileURLToPath(new URL('../../.github/workflows/ci.yml', import.meta.url)), 'utf8');
  /** Each job under `jobs:` with its steps: each `- ` item of its `steps:` list with its indented lines. */
  const jobs = CI.slice(CI.indexOf('\njobs:\n')).split(/\n {2}(?=[a-z][\w-]*:\n)/).slice(1).map((text) => ({
    name: text.slice(0, text.indexOf(':')),
    steps: text.includes('steps:') ? text.slice(text.indexOf('steps:')).split(/\n\s{6}- /).slice(1) : [],
  }));
  const isCache = (s: string): boolean => /^uses: actions\/cache@/.test(s);
  const runsMetrics = (s: string): boolean => /--project metrics-|(metric|fast)Shards\.mjs run/.test(s) && /^(run|name):/.test(s);
  const metricJobs = jobs.filter((j) => j.steps.some(runsMetrics));

  test('every metrics tier runs in a job (every metrics-fast shard, every metrics-quick shard) and only those jobs cache', () => {
    expect(metricJobs.map((j) => j.name).sort()).toEqual(['metrics-fast', 'metrics-quick', 'metrics-quick-whole']);
    // The quick shards run under two job keys (SP7d Task 27e, rulings R47): the ones feeding metrics-merge and the others.
    for (const name of ['metrics-quick', 'metrics-quick-whole']) {
      expect(metricJobs.find((j) => j.name === name)!.steps.some((s) => /metricShards\.mjs run "\$SHARD"/.test(s)), name).toBe(true);
    }
    expect(metricJobs.find((j) => j.name === 'metrics-fast')!.steps.some((s) => /fastShards\.mjs run "\$SHARD"/.test(s))).toBe(true);
    for (const j of jobs) if (!metricJobs.includes(j)) expect(j.steps.filter(isCache), j.name).toEqual([]);
  });

  test('one actions/cache step per metrics job: the dumps only, before its metrics run, with no restore-keys and a key of its own', () => {
    const keys: string[] = [];
    for (const j of metricJobs) {
      const cache = j.steps.flatMap((s, i) => (isCache(s) ? [i] : []));
      expect(cache, j.name).toHaveLength(1);
      const step = j.steps[cache[0]!]!;
      // The dumps directory and nothing else: the bundled workers (test/.cache/taskHandler*, …) are rebuilt from the code.
      expect(step.match(/^\s*path:\s*(.+)$/m)?.[1]?.trim(), j.name).toBe('test/.cache/regions');
      expect(step, j.name).not.toMatch(/restore-keys/);
      expect(j.steps.findIndex(runsMetrics), j.name).toBeGreaterThan(cache[0]!);
      keys.push(step.match(/^\s*key:\s*(.+)$/m)?.[1] ?? '');
    }
    expect(fileURLToPath(new URL('../.cache/regions/', import.meta.url))).toBe(REGION_CACHE_DIR);
    // Each job (and each shard of the matrix) restores and saves its own dumps.
    expect(keys.find((k) => k.includes('-metrics-fast-${{ matrix.shard }}-'))).toBeDefined();
    expect(keys.filter((k) => k.includes('-metrics-quick-${{ matrix.shard }}-'))).toHaveLength(2);
  });

  test('each key hashes every file a dump\'s srcKey reads (a srcKey change is always a new key) and the lock file', () => {
    for (const j of metricJobs) {
      const key = j.steps.find(isCache)!.match(/^\s*key:\s*(.+)$/m)?.[1] ?? '';
      const globs = [...(key.match(/hashFiles\(([^)]*)\)/)?.[1] ?? '').matchAll(/'([^']+)'/g)].map((m) => m[1]!);
      expect(globs, j.name).toContain('package-lock.json');
      const covered = (path: string): boolean => globs.some((g) => (g.endsWith('/**') ? path.startsWith(g.slice(0, -2)) : g === path));
      for (const entry of SRC_KEY_SCOPE) expect(covered(entry), `${j.name}: ${entry}`).toBe(true);
    }
  });
});
