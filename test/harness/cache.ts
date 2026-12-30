/**
 * The region cache (SP3a spec §6.1, SP4a spec §9.2): a dump of a generated region's columns under
 * `test/.cache/regions/<hex64 of the key>.bin`, keyed by `genKey + srcKey + REGION_CACHE_FORMAT + (cx0, cz0, w, h) +
 * upTo + features`. `srcKey` is the FNV-1a 64 of the sorted paths and bytes of the code the dump depends on, read at
 * test time, so any code change is a miss without a hand-bumped constant; `REGION_CACHE_FORMAT` changes with the dump
 * layout. A dump holds the region's w × h columns at the status their `upTo` reaches (T Proto, D Decorated, L
 * Published; ruling P31), never the rings around it; upTo 'MESH' is never dumped (`genRegion` meshes the cached 'L'
 * region grown by one ring). A hit rebuilds each column through the writer API, so uniform and dense decisions are made
 * again by the same code and the versions are bumped by the same commits as a generated column's: `claimColumn`,
 * `setProto` per section with the expanded data (the cave channel's included), the aux A and aux B bytes, `commit(1)`;
 * then, at Decorated or above, D's writes replayed: `reopenColumn(1)`, `shareFinal(sy, zeros)` per section, then
 * `replaceFluid` and `setGeneratedFluid` for each section the generated-fluid mask holds (the settled fluid, SP7a D23),
 * or `replaceBlocks`, `setGeneratedBlocks` and `setGeneratedFluid` where the generated-block mask holds it too (ice and
 * contact rock, SP8b1 spec §4.5), `setRevealTable` with the reveal slot's words when the column has one (SP7b D19) and
 * `commit(2)`; then, at Published, `reopenColumn(2)`, `setLight` per section and `commit(3)`. A hit refreshes the
 * dump's mtime, so the prune grace below counts from its last use.
 *
 * Dump layout (little-endian): a 48-byte header (magic `WIRC`, format u32, genKey lo/hi u32, srcKey lo/hi u32, cx0, cz0
 * i32, w, h u32, upTo as 4 ASCII bytes padded with 0, features u32), then per column, cz outer and cx inner: record
 * ints 0-15 (i32), the 24 proto descriptors (blocks, fluid, cave: 24 × `PROTO_INTS` = 72 i32), the dense slots they
 * reference in descriptor order (8192 bytes per block slot, 4096 per fluid or cave slot); at Decorated or above, for
 * each section the generated-fluid mask (record int 13, `REC_GEN_FLUID_MASK`) holds, in section order, the final fluid
 * descriptor (i32) and the dense slot it references (4096 bytes, none for a uniform entry); then, for each section the
 * generated-block mask (record int 15, `REC_GEN_BLOCK_MASK`) holds, in section order, the final blocks descriptor (i32)
 * and the dense slot it references (8192 bytes, none for a uniform entry); at Published only, the 24 final light
 * descriptors (24 i32) and the dense light slots they reference (4096 bytes each); then the 4096 aux A bytes (the whole
 * slot: the T fields and D's final heightmaps), then the 4096 aux B bytes (each zeros when the column has no such slot;
 * the record ints say whether it has one); then, when record int 14 (`REC_REVEAL`) is ≥ 0 (D's reveal table, at
 * Decorated or above), the slot's 3 header words and its entries (3 + the header's count u32, SP7b spec §3.5); last,
 * the FNV-1a 64 (lo, hi u32) of every byte before it. The final cave, and the final fluid and blocks outside their
 * masks, are not dumped: D shares the proto into the final set (SP4a spec §3.1; the cave channel is shared like the
 * blocks, SP6a spec §3.3) and replaces only the fluid of the sections its settle changed and the blocks and fluid of
 * those where it lays ice or contact rock, each referenced by the generated-fluid and generated-block layers (SP7a spec
 * §4.2, D23; SP8b1 spec §4.5); a dump of a column whose final cave is not its proto entry, whose final fluid or blocks
 * differ from the proto's outside their mask or from the layer's inside it, or whose generated-block mask holds a
 * section the generated-fluid mask lacks, throws (a diff overlay needs a new format). Format 1 had no aux B bytes
 * (SP3a); format 2 adds them (SP3b spec §7); format 3 adds the D and L statuses and the final light (SP4a spec §9.2);
 * format 4 adds the proto cave channel (SP6a spec §3.3); format 5 adds the settled final fluid of the masked sections
 * (SP7a D23, rulings P1, P10); format 6 adds the reveal slot's words (SP7b spec §3.5, D19), so a hit never hands the
 * mesh parts a missing or foreign table, and `REC_REVEAL`'s presence joins the rebuild check; format 7 adds the
 * generated-block layer's sections and the header's features word (SP8b1 spec §4.5). Anything that disagrees with the
 * expected header, the layout or the checksum is a miss (a damaged dump is never rebuilt); the caller regenerates and
 * overwrites.
 *
 * Every code change is a new `srcKey`, so the dumps of earlier code can never hit again: writing a dump deletes the
 * `.bin` files of its directory that are not dumps of this format and `srcKey` and were not modified for
 * `REGION_CACHE_PRUNE_MS` (the grace keeps a concurrent run of other code from losing the dump it just wrote).
 */
import {
  closeSync, existsSync, mkdirSync, openSync, readdirSync, readFileSync, readSync, renameSync, statSync, unlinkSync, utimesSync, writeFileSync,
} from 'node:fs';
import { dirname, join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { threadId } from 'node:worker_threads';
import { REVEAL_ENTRIES_MAX, REVEAL_HEADER_WORDS } from '../../src/core/constants';
import { createFnv64, fnv1a64, hex64, type Hash64 } from '../../src/core/hash';
import {
  finalAt, protoAt, REC_AUX_A, REC_AUX_B, REC_BLOCK_VERSION, REC_CLAIMED, REC_CX, REC_CZ, REC_GEN_BLOCK_MASK, REC_GEN_BLOCKS,
  REC_GEN_FLUID, REC_GEN_FLUID_MASK, REC_LIGHT_VERSION, REC_REVEAL, REC_STATUS, STATUS_DECORATED, STATUS_PROTO, STATUS_PUBLISHED,
} from '../../src/world/store/columnTable';
import {
  FINAL_BLOCKS, FINAL_CAVE, FINAL_FLUID, FINAL_LIGHT, PROTO_BLOCKS, PROTO_CAVE, PROTO_FLUID, PROTO_INTS,
} from '../../src/world/store/section';
import type { VoxelStore } from '../../src/world/store/store';

/** Bumped whenever the dump layout changes. */
export const REGION_CACHE_FORMAT = 7;
/** A dump that cannot hit for the current code is deleted once it has not been modified for this long (15 min). */
export const REGION_CACHE_PRUNE_MS = 15 * 60 * 1000;

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
export const REGION_CACHE_DIR = fileURLToPath(new URL('../.cache/regions/', import.meta.url));

/** What `srcKey` hashes, relative to the repository root: directories end with '/'. */
export const SRC_KEY_SCOPE: readonly string[] = Object.freeze([
  'src/core/', 'src/world/', 'src/gen/', 'src/light/', 'src/mesh/', 'src/metrics/region.ts', 'src/workers/worldJobs.ts', 'test/harness/cache.ts',
]);

/** The last stage `genRegion` runs (SP4a spec §9.2): T, the D skeleton, the light, or the column meshes. */
export type RegionUpTo = 'T' | 'D' | 'L' | 'MESH';

/** The status a dump's columns hold for each `upTo` that is dumped ('MESH' never is). */
const DUMP_STATUS: Readonly<Record<string, number>> = Object.freeze({ T: STATUS_PROTO, D: STATUS_DECORATED, L: STATUS_PUBLISHED });
const STATUS_NAMES = ['Absent', 'Proto', 'Decorated', 'Published'] as const;

/** The status of the columns of a dump of `upTo`; throws for 'MESH', which is never dumped. */
function dumpStatus(upTo: RegionUpTo): number {
  const s = DUMP_STATUS[upTo];
  if (s === undefined) throw new Error(`region cache: upTo '${upTo}' is never dumped (MESH meshes the cached 'L' region)`);
  return s;
}

export interface RegionCacheHeader {
  readonly genKey: Hash64;
  readonly srcKey: Hash64;
  readonly cx0: number;
  readonly cz0: number;
  readonly w: number;
  readonly h: number;
  readonly upTo: RegionUpTo;
  /** The generator options the region was made with, one bit each (SP8b1); 0 with all of them off. */
  readonly features: number;
}

const MAGIC = 'WIRC';
const HEADER_BYTES = 48;
const RECORD_HEAD = 16;
/** The 24 proto descriptors: blocks, fluid and cave per section (SP6a spec §3.3). */
const DESCRIPTORS = 24 * PROTO_INTS;
const COLUMN_HEAD_BYTES = 4 * (RECORD_HEAD + DESCRIPTORS);
/** The 24 final light descriptors of a Published column. */
const LIGHT_DESCRIPTORS = 24;
const LIGHT_HEAD_BYTES = 4 * LIGHT_DESCRIPTORS;
const BLOCK_SLOT = 8192;
const FLUID_SLOT = 4096;
const CAVE_SLOT = 4096;
const AUX_BYTES = 4096;
const LIGHT_SLOT = 4096;
/** The trailing FNV-1a 64 of the dump. */
const CHECKSUM_BYTES = 8;
const LITTLE_ENDIAN = new Uint8Array(new Uint16Array([1]).buffer)[0] === 1;

/**
 * FNV-1a 64 over the files of `scope` under `root` (directories recursively), sorted by their '/'-separated path
 * relative to `root`: per file its path (UTF-8), a 0 byte, its length (u32 LE) and its bytes. Missing entries are
 * skipped.
 */
export function srcKeyOf(root: string, scope: readonly string[] = SRC_KEY_SCOPE): Hash64 {
  const files: string[] = [];
  for (const entry of scope) {
    const abs = join(root, entry);
    if (!existsSync(abs)) continue;
    if (!entry.endsWith('/')) {
      files.push(entry);
      continue;
    }
    for (const rel of readdirSync(abs, { recursive: true, encoding: 'utf8' })) {
      if (statSync(join(abs, rel)).isFile()) files.push(entry + rel.split(sep).join('/'));
    }
  }
  files.sort();
  const fnv = createFnv64();
  for (const path of files) {
    const bytes = readFileSync(join(root, path));
    fnv.update(Buffer.from(path, 'utf8')).updateU8(0).updateU32LE(bytes.length).update(bytes);
  }
  return fnv.digest();
}

let repoSrcKey: Hash64 | null = null;

/** `srcKeyOf` the repository, computed once per process. */
export function srcKey(): Hash64 {
  repoSrcKey ??= srcKeyOf(ROOT);
  return repoSrcKey;
}

export function regionCacheKey(h: RegionCacheHeader): Hash64 {
  return fnv1a64(`${hex64(h.genKey)}|${hex64(h.srcKey)}|${REGION_CACHE_FORMAT}|${h.cx0}|${h.cz0}|${h.w}|${h.h}|${h.upTo}|${h.features}`);
}

export function regionCachePath(h: RegionCacheHeader, dir: string = REGION_CACHE_DIR): string {
  return join(dir, `${hex64(regionCacheKey(h))}.bin`);
}

function checkHost(): void {
  if (!LITTLE_ENDIAN) throw new Error('region cache: block slots are dumped as native u16, which needs a little-endian host');
}

function writeHeader(b: Buffer, h: RegionCacheHeader): void {
  b.write(MAGIC, 0, 'latin1');
  b.writeUInt32LE(REGION_CACHE_FORMAT, 4);
  b.writeUInt32LE(h.genKey[0], 8);
  b.writeUInt32LE(h.genKey[1], 12);
  b.writeUInt32LE(h.srcKey[0], 16);
  b.writeUInt32LE(h.srcKey[1], 20);
  b.writeInt32LE(h.cx0, 24);
  b.writeInt32LE(h.cz0, 28);
  b.writeUInt32LE(h.w, 32);
  b.writeUInt32LE(h.h, 36);
  b.write(h.upTo.padEnd(4, '\0'), 40, 'latin1');
  b.writeUInt32LE(h.features, 44);
}

/**
 * The record base of (cx, cz), which must hold it at `status` (what the dump's `upTo` leaves: Proto, Decorated or
 * Published) with, at Decorated or above, its final cave shared with its proto entry, its final fluid the proto's
 * outside the generated-fluid mask and the layer's entry inside it (D's settle, SP7a D23), and its final blocks likewise
 * by the generated-block mask (SP8b1 spec §4.5), which holds only sections of the fluid one.
 */
function columnBase(store: VoxelStore, cx: number, cz: number, status: number): number {
  const base = store.table.find(cx, cz);
  if (base < 0 || store.table.status(base) !== status) {
    throw new Error(`region cache: column (${cx}, ${cz}) is not at status ${STATUS_NAMES[status] ?? status}`);
  }
  if (status >= STATUS_DECORATED) {
    const ints = store.table.ints;
    for (let sy = 0; sy < 24; sy++) {
      const p = protoAt(base, sy);
      const f = finalAt(base, sy);
      const settled = ((ints[base + REC_GEN_FLUID_MASK]! >>> sy) & 1) !== 0;
      const placed = ((ints[base + REC_GEN_BLOCK_MASK]! >>> sy) & 1) !== 0;
      if (placed && !settled) {
        throw new Error(`region cache: column (${cx}, ${cz}) section ${sy} is in the generated-block layer's mask but not in the generated-fluid layer's`);
      }
      const blocks = placed ? ints[base + REC_GEN_BLOCKS + sy] : ints[p + PROTO_BLOCKS];
      if (ints[f + FINAL_BLOCKS] !== blocks) {
        throw new Error(`region cache: column (${cx}, ${cz}) section ${sy}: the final blocks are neither the proto's nor the generated-block layer's`);
      }
      const fluid = settled ? ints[base + REC_GEN_FLUID + sy] : ints[p + PROTO_FLUID];
      if (ints[f + FINAL_FLUID] !== fluid || ints[f + FINAL_CAVE] !== ints[p + PROTO_CAVE]) {
        throw new Error(`region cache: column (${cx}, ${cz}) section ${sy}: the final cave is not the proto's, or the final fluid is neither the proto's nor the generated-fluid layer's`);
      }
    }
  }
  return base;
}

/** The dump of the region `h` describes, read from `store`; its columns must be at `h.upTo`'s status. */
export function encodeRegionDump(store: VoxelStore, h: RegionCacheHeader): Uint8Array {
  checkHost();
  const status = dumpStatus(h.upTo);
  const lit = status === STATUS_PUBLISHED;
  const ints = store.table.ints;
  let size = HEADER_BYTES + CHECKSUM_BYTES;
  for (let cz = h.cz0; cz < h.cz0 + h.h; cz++) {
    for (let cx = h.cx0; cx < h.cx0 + h.w; cx++) {
      const base = columnBase(store, cx, cz, status);
      size += COLUMN_HEAD_BYTES + 2 * AUX_BYTES + (lit ? LIGHT_HEAD_BYTES : 0);
      if (ints[base + REC_REVEAL]! >= 0) size += 4 * store.proto(cx, cz)!.revealTable()!.length;
      for (let sy = 0; sy < 24; sy++) {
        const p = protoAt(base, sy);
        if (ints[p + PROTO_BLOCKS]! >= 0) size += BLOCK_SLOT;
        if (ints[p + PROTO_FLUID]! >= 0) size += FLUID_SLOT;
        if (ints[p + PROTO_CAVE]! >= 0) size += CAVE_SLOT;
        if (lit && ints[finalAt(base, sy) + FINAL_LIGHT]! >= 0) size += LIGHT_SLOT;
        if (((settledMask(ints, base, status) >>> sy) & 1) !== 0) size += 4 + (ints[finalAt(base, sy) + FINAL_FLUID]! >= 0 ? FLUID_SLOT : 0);
        if (((placedMask(ints, base, status) >>> sy) & 1) !== 0) size += 4 + (ints[finalAt(base, sy) + FINAL_BLOCKS]! >= 0 ? BLOCK_SLOT : 0);
      }
    }
  }
  const b = Buffer.alloc(size);
  writeHeader(b, h);
  let o = HEADER_BYTES;
  for (let cz = h.cz0; cz < h.cz0 + h.h; cz++) {
    for (let cx = h.cx0; cx < h.cx0 + h.w; cx++) {
      const base = columnBase(store, cx, cz, status);
      for (let i = 0; i < RECORD_HEAD; i++, o += 4) b.writeInt32LE(Atomics.load(ints, base + i), o);
      const d0 = protoAt(base, 0);
      for (let i = 0; i < DESCRIPTORS; i++, o += 4) b.writeInt32LE(ints[d0 + i]!, o);
      for (let sy = 0; sy < 24; sy++) {
        const p = protoAt(base, sy);
        if (ints[p + PROTO_BLOCKS]! >= 0) {
          const v = store.blockPool.u16(ints[p + PROTO_BLOCKS]!);
          b.set(new Uint8Array(v.buffer, v.byteOffset, BLOCK_SLOT), o);
          o += BLOCK_SLOT;
        }
        if (ints[p + PROTO_FLUID]! >= 0) {
          b.set(store.bytePool.u8(ints[p + PROTO_FLUID]!), o);
          o += FLUID_SLOT;
        }
        if (ints[p + PROTO_CAVE]! >= 0) {
          b.set(store.bytePool.u8(ints[p + PROTO_CAVE]!), o);
          o += CAVE_SLOT;
        }
      }
      const mask = settledMask(ints, base, status);
      for (let sy = 0; sy < 24; sy++) {
        if (((mask >>> sy) & 1) === 0) continue;
        const fc = ints[finalAt(base, sy) + FINAL_FLUID]!;
        b.writeInt32LE(fc, o);
        o += 4;
        if (fc >= 0) {
          b.set(store.bytePool.u8(fc), o);
          o += FLUID_SLOT;
        }
      }
      const placed = placedMask(ints, base, status);
      for (let sy = 0; sy < 24; sy++) {
        if (((placed >>> sy) & 1) === 0) continue;
        const bc = ints[finalAt(base, sy) + FINAL_BLOCKS]!;
        b.writeInt32LE(bc, o);
        o += 4;
        if (bc >= 0) {
          const v = store.blockPool.u16(bc);
          b.set(new Uint8Array(v.buffer, v.byteOffset, BLOCK_SLOT), o);
          o += BLOCK_SLOT;
        }
      }
      if (lit) {
        for (let sy = 0; sy < 24; sy++, o += 4) b.writeInt32LE(ints[finalAt(base, sy) + FINAL_LIGHT]!, o);
        for (let sy = 0; sy < 24; sy++) {
          const l = ints[finalAt(base, sy) + FINAL_LIGHT]!;
          if (l < 0) continue;
          b.set(store.bytePool.u8(l), o);
          o += LIGHT_SLOT;
        }
      }
      if (ints[base + REC_AUX_A]! >= 0) {
        const a = store.proto(cx, cz)!.aux()!.worldSurfaceWG;
        b.set(new Uint8Array(a.buffer, a.byteOffset, AUX_BYTES), o);
      }
      o += AUX_BYTES;
      if (ints[base + REC_AUX_B]! >= 0) {
        // The aux B fields tile the slot from caveBiomeQ (offset 0) on.
        const a = store.proto(cx, cz)!.auxB()!.caveBiomeQ;
        b.set(new Uint8Array(a.buffer, a.byteOffset, AUX_BYTES), o);
      }
      o += AUX_BYTES;
      if (ints[base + REC_REVEAL]! >= 0) {
        // The reveal table (SP7b D19): its header and entries, as the view reads them.
        const t = store.proto(cx, cz)!.revealTable()!;
        for (let i = 0; i < t.length; i++, o += 4) b.writeUInt32LE(t[i]!, o);
      }
    }
  }
  const sum = checksum(b.subarray(0, o));
  b.writeUInt32LE(sum[0], o);
  b.writeUInt32LE(sum[1], o + 4);
  o += CHECKSUM_BYTES;
  if (o !== size) throw new Error(`region cache: wrote ${o} of ${size} bytes`);
  return b;
}

const checksum = (bytes: Uint8Array): Hash64 => createFnv64().update(bytes).digest();

/** The generated-fluid mask of the record at `base` (0 below Decorated: a T dump holds no settled section). */
function settledMask(ints: Int32Array, base: number, status: number): number {
  return status >= STATUS_DECORATED ? ints[base + REC_GEN_FLUID_MASK]! : 0;
}

/** The generated-block mask of the record at `base`, likewise 0 below Decorated. */
function placedMask(ints: Int32Array, base: number, status: number): number {
  return status >= STATUS_DECORATED ? ints[base + REC_GEN_BLOCK_MASK]! : 0;
}

interface DumpColumn {
  readonly cx: number;
  readonly cz: number;
  readonly record: Int32Array;
  readonly descriptors: Int32Array;
  /** Per section: the dense slot's bytes, or null for a uniform entry. */
  readonly blocks: Array<Uint8Array | null>;
  readonly fluid: Array<Uint8Array | null>;
  /** The cave channel (SP6a spec §3.3), as `fluid`. */
  readonly cave: Array<Uint8Array | null>;
  /**
   * At Decorated or above, per section the generated-fluid mask holds: the final fluid descriptor and its dense slot's
   * bytes (null for a uniform entry); other sections undefined (SP7a D23).
   */
  readonly settled: Array<{ readonly descriptor: number; readonly bytes: Uint8Array | null } | undefined>;
  /** The final blocks of the sections the generated-block mask holds, as `settled` (SP8b1 spec §4.5). */
  readonly placed: Array<{ readonly descriptor: number; readonly bytes: Uint8Array | null } | undefined>;
  /** At Published: the 24 final light descriptors, and per section the dense light slot's bytes or null; else null. */
  readonly lightDescriptors: Int32Array | null;
  readonly light: Array<Uint8Array | null> | null;
  readonly aux: Uint8Array;
  readonly auxB: Uint8Array;
  /** The reveal slot's words (3 header words and the entries, SP7b D19) when record int 14 is ≥ 0, else null. */
  readonly reveal: Uint32Array | null;
}

/** The columns of a dump whose header and layout agree with `h`, or null (a miss). Reads nothing into a store. */
export function parseRegionDump(bytes: Uint8Array, h: RegionCacheHeader): DumpColumn[] | null {
  const all = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.length);
  if (all.length < HEADER_BYTES + CHECKSUM_BYTES) return null;
  const want = Buffer.alloc(HEADER_BYTES);
  writeHeader(want, h);
  if (!all.subarray(0, HEADER_BYTES).equals(want)) return null;
  // The payload must be the bytes the writer summed: a damaged slot or aux byte of the right length is a miss too.
  const b = all.subarray(0, all.length - CHECKSUM_BYTES);
  const sum = checksum(b);
  if (all.readUInt32LE(b.length) !== sum[0] || all.readUInt32LE(b.length + 4) !== sum[1]) return null;
  const status = DUMP_STATUS[h.upTo];
  if (status === undefined) return null;
  const lit = status === STATUS_PUBLISHED;
  const out: DumpColumn[] = [];
  let o = HEADER_BYTES;
  for (let cz = h.cz0; cz < h.cz0 + h.h; cz++) {
    for (let cx = h.cx0; cx < h.cx0 + h.w; cx++) {
      if (o + COLUMN_HEAD_BYTES > b.length) return null;
      const record = new Int32Array(RECORD_HEAD);
      for (let i = 0; i < RECORD_HEAD; i++, o += 4) record[i] = b.readInt32LE(o);
      const descriptors = new Int32Array(DESCRIPTORS);
      for (let i = 0; i < DESCRIPTORS; i++, o += 4) descriptors[i] = b.readInt32LE(o);
      if (record[REC_CX] !== cx || record[REC_CZ] !== cz || record[REC_STATUS] !== status || record[REC_CLAIMED] !== 1) return null;
      const blocks: Array<Uint8Array | null> = [];
      const fluid: Array<Uint8Array | null> = [];
      const cave: Array<Uint8Array | null> = [];
      for (let sy = 0; sy < 24; sy++) {
        const bc = descriptors[PROTO_INTS * sy + PROTO_BLOCKS]!;
        const fc = descriptors[PROTO_INTS * sy + PROTO_FLUID]!;
        const cc = descriptors[PROTO_INTS * sy + PROTO_CAVE]!;
        if (bc < -0x10000 || fc < -0x100 || cc < -0x100) return null;
        if (bc >= 0) {
          if (o + BLOCK_SLOT > b.length) return null;
          blocks.push(b.subarray(o, o + BLOCK_SLOT));
          o += BLOCK_SLOT;
        } else blocks.push(null);
        if (fc >= 0) {
          if (o + FLUID_SLOT > b.length) return null;
          fluid.push(b.subarray(o, o + FLUID_SLOT));
          o += FLUID_SLOT;
        } else fluid.push(null);
        if (cc >= 0) {
          if (o + CAVE_SLOT > b.length) return null;
          cave.push(b.subarray(o, o + CAVE_SLOT));
          o += CAVE_SLOT;
        } else cave.push(null);
      }
      const settled: Array<{ descriptor: number; bytes: Uint8Array | null } | undefined> = [];
      const mask = status >= STATUS_DECORATED ? record[REC_GEN_FLUID_MASK]! : 0;
      if (mask >>> 24 !== 0) return null;
      for (let sy = 0; sy < 24; sy++) {
        if (((mask >>> sy) & 1) === 0) {
          settled.push(undefined);
          continue;
        }
        if (o + 4 > b.length) return null;
        const descriptor = b.readInt32LE(o);
        o += 4;
        if (descriptor < -0x100) return null;
        if (descriptor >= 0) {
          if (o + FLUID_SLOT > b.length) return null;
          settled.push({ descriptor, bytes: b.subarray(o, o + FLUID_SLOT) });
          o += FLUID_SLOT;
        } else settled.push({ descriptor, bytes: null });
      }
      const placed: Array<{ descriptor: number; bytes: Uint8Array | null } | undefined> = [];
      const blockMask = status >= STATUS_DECORATED ? record[REC_GEN_BLOCK_MASK]! : 0;
      // Over 24 bits, or a section without its settled fluid (which the encoder refuses).
      if (blockMask >>> 24 !== 0 || (blockMask & ~mask) !== 0) return null;
      for (let sy = 0; sy < 24; sy++) {
        if (((blockMask >>> sy) & 1) === 0) {
          placed.push(undefined);
          continue;
        }
        if (o + 4 > b.length) return null;
        const descriptor = b.readInt32LE(o);
        o += 4;
        if (descriptor < -0x10000) return null;
        if (descriptor >= 0) {
          if (o + BLOCK_SLOT > b.length) return null;
          placed.push({ descriptor, bytes: b.subarray(o, o + BLOCK_SLOT) });
          o += BLOCK_SLOT;
        } else placed.push({ descriptor, bytes: null });
      }
      let lightDescriptors: Int32Array | null = null;
      let light: Array<Uint8Array | null> | null = null;
      if (lit) {
        if (o + LIGHT_HEAD_BYTES > b.length) return null;
        lightDescriptors = new Int32Array(LIGHT_DESCRIPTORS);
        for (let i = 0; i < LIGHT_DESCRIPTORS; i++, o += 4) lightDescriptors[i] = b.readInt32LE(o);
        light = [];
        for (let sy = 0; sy < 24; sy++) {
          const lc = lightDescriptors[sy]!;
          if (lc < -0x100) return null;
          if (lc >= 0) {
            if (o + LIGHT_SLOT > b.length) return null;
            light.push(b.subarray(o, o + LIGHT_SLOT));
            o += LIGHT_SLOT;
          } else light.push(null);
        }
      }
      if (o + 2 * AUX_BYTES > b.length) return null;
      const aux = b.subarray(o, o + AUX_BYTES);
      const auxB = b.subarray(o + AUX_BYTES, o + 2 * AUX_BYTES);
      o += 2 * AUX_BYTES;
      let reveal: Uint32Array | null = null;
      if (record[REC_REVEAL]! >= 0) {
        // Only D writes a reveal table; its block holds 3 + the header's count words.
        if (status < STATUS_DECORATED || o + 4 * REVEAL_HEADER_WORDS > b.length) return null;
        const count = b.readUInt32LE(o) & 0xffff;
        if (count > REVEAL_ENTRIES_MAX || o + 4 * (REVEAL_HEADER_WORDS + count) > b.length) return null;
        reveal = new Uint32Array(REVEAL_HEADER_WORDS + count);
        for (let i = 0; i < reveal.length; i++, o += 4) reveal[i] = b.readUInt32LE(o);
      }
      out.push({ cx, cz, record, descriptors, blocks, fluid, cave, settled, placed, lightDescriptors, light, aux, auxB, reveal });
    }
  }
  return o === b.length ? out : null;
}

/** The D skeleton's all-zero final light, which a rebuilt share stores as a uniform entry. */
const ZERO_LIGHT = new Uint8Array(4096);

/**
 * Rebuilds the parsed columns into `store` through the writer API (epoch from the dump; `commit(1)`, then D's writes,
 * the shares, the settled and placed sections with their layers and the reveal table, and `commit(2)` at Decorated or
 * above, then `setLight` and `commit(3)` at Published); returns the milliseconds per column, in dump order (row-major).
 * Throws when the store decides another uniform/dense layout, ends at other versions, or holds a reveal slot where the
 * dump has none (or none where it has one), than the dump records (a store change the format did not track).
 */
export function rebuildRegion(store: VoxelStore, cols: readonly DumpColumn[]): Float64Array {
  checkHost();
  const ms = new Float64Array(cols.length);
  const blocks = new Uint16Array(4096);
  const blockBytes = new Uint8Array(blocks.buffer);
  const fluid = new Uint8Array(4096);
  const cave = new Uint8Array(4096);
  const light = new Uint8Array(4096);
  const ints = store.table.ints;
  cols.forEach((c, k) => {
    const t0 = performance.now();
    const w = store.claimColumn(c.cx, c.cz, c.record[3]!);
    for (let sy = 0; sy < 24; sy++) {
      const bs = c.blocks[sy]!;
      const fs = c.fluid[sy]!;
      const cs = c.cave[sy]!;
      if (bs === null) blocks.fill(-1 - c.descriptors[PROTO_INTS * sy + PROTO_BLOCKS]!);
      else blockBytes.set(bs);
      if (fs === null) fluid.fill(-1 - c.descriptors[PROTO_INTS * sy + PROTO_FLUID]!);
      else fluid.set(fs);
      if (cs === null) cave.fill(-1 - c.descriptors[PROTO_INTS * sy + PROTO_CAVE]!);
      else cave.set(cs);
      w.setProto(sy, blocks, fluid, cave);
    }
    if (c.record[REC_AUX_A]! >= 0) {
      const a = w.aux().worldSurfaceWG;
      new Uint8Array(a.buffer, a.byteOffset, AUX_BYTES).set(c.aux);
    }
    if (c.record[REC_AUX_B]! >= 0) {
      const a = w.auxB().caveBiomeQ;
      new Uint8Array(a.buffer, a.byteOffset, AUX_BYTES).set(c.auxB);
    }
    w.commit(1);
    const status = c.record[REC_STATUS]!;
    if (status >= STATUS_DECORATED) {
      const d = store.reopenColumn(c.cx, c.cz, 1);
      d.clearGeneratedFluid();
      for (let sy = 0; sy < 24; sy++) d.shareFinal(sy, ZERO_LIGHT);
      for (let sy = 0; sy < 24; sy++) {
        const st = c.settled[sy];
        if (st === undefined) continue;
        if (st.bytes === null) fluid.fill(-1 - st.descriptor);
        else fluid.set(st.bytes);
        const pl = c.placed[sy];
        if (pl === undefined) d.replaceFluid(sy, fluid);
        else {
          if (pl.bytes === null) blocks.fill(-1 - pl.descriptor);
          else blockBytes.set(pl.bytes);
          d.replaceBlocks(sy, blocks, fluid);
          d.setGeneratedBlocks(sy);
        }
        d.setGeneratedFluid(sy);
      }
      if (c.reveal !== null) d.setRevealTable(c.reveal);
      d.commit(2);
    }
    if (status === STATUS_PUBLISHED) {
      const l = store.reopenColumn(c.cx, c.cz, 2);
      for (let sy = 0; sy < 24; sy++) {
        const ls = c.light![sy]!;
        if (ls === null) light.fill(-1 - c.lightDescriptors![sy]!);
        else light.set(ls);
        l.setLight(sy, light);
      }
      l.commit(3);
    }
    ms[k] = performance.now() - t0;
    const base = store.table.find(c.cx, c.cz);
    const d0 = protoAt(base, 0);
    const mismatch = (what: string, was: number, now: number): void => {
      if ((was >= 0) !== (now >= 0) || (was < 0 && was !== now)) {
        throw new Error(`region cache: column (${c.cx}, ${c.cz}) rebuilt ${what} as ${now}, the dump has ${was}`);
      }
    };
    for (let i = 0; i < DESCRIPTORS; i++) mismatch(`descriptor ${i}`, c.descriptors[i]!, ints[d0 + i]!);
    for (let sy = 0; sy < 24; sy++) {
      const st = c.settled[sy];
      if (st !== undefined) mismatch(`settled fluid descriptor ${sy}`, st.descriptor, ints[finalAt(base, sy) + FINAL_FLUID]!);
      const pl = c.placed[sy];
      if (pl !== undefined) mismatch(`placed blocks descriptor ${sy}`, pl.descriptor, ints[finalAt(base, sy) + FINAL_BLOCKS]!);
    }
    if (c.lightDescriptors !== null) {
      for (let sy = 0; sy < 24; sy++) mismatch(`light descriptor ${sy}`, c.lightDescriptors[sy]!, ints[finalAt(base, sy) + FINAL_LIGHT]!);
    }
    // The reveal slot's presence (SP7b D19): held on both sides or −1 on both.
    mismatch(`record int ${REC_REVEAL} (the reveal slot)`, c.record[REC_REVEAL]!, ints[base + REC_REVEAL]!);
    for (const at of [REC_BLOCK_VERSION, REC_LIGHT_VERSION, REC_GEN_FLUID_MASK, REC_GEN_BLOCK_MASK]) {
      if (ints[base + at] !== c.record[at]) {
        throw new Error(`region cache: column (${c.cx}, ${c.cz}) rebuilt record int ${at} as ${ints[base + at]}, the dump has ${c.record[at]}`);
      }
    }
  });
  return ms;
}

/**
 * On a hit, rebuilds the dump at `path` into `store`, sets the file's mtime to now (so `pruneRegionDumps`' grace
 * counts from the last use) and returns the milliseconds per column (row-major); null on a miss (no file or one that
 * cannot be read, another header, a malformed layout, a wrong checksum), in which case `store` is untouched.
 */
export function readRegionDump(store: VoxelStore, h: RegionCacheHeader, path: string): Float64Array | null {
  if (!existsSync(path)) return null;
  let bytes: Buffer;
  try {
    bytes = readFileSync(path);
  } catch {
    return null; // deleted or replaced under us: a miss
  }
  const cols = parseRegionDump(bytes, h);
  if (cols === null) return null;
  const ms = rebuildRegion(store, cols);
  try {
    const now = new Date();
    utimesSync(path, now, now);
  } catch {
    // deleted or replaced under us: the next run regenerates it
  }
  return ms;
}

/** The first HEADER_BYTES of a file, or null when it is shorter or cannot be read. */
function readHead(path: string): Buffer | null {
  let fd = -1;
  try {
    fd = openSync(path, 'r');
    const head = Buffer.alloc(HEADER_BYTES);
    return readSync(fd, head, 0, HEADER_BYTES, 0) === HEADER_BYTES ? head : null;
  } catch {
    return null;
  } finally {
    if (fd >= 0) closeSync(fd);
  }
}

/**
 * Deletes the `.bin` files of `dir` that can never hit for code whose srcKey is `src` (not a dump of this format, or a
 * dump of another srcKey: an earlier version of the code) and that were last modified at least `REGION_CACHE_PRUNE_MS`
 * before `now`. Dumps of `src` (other regions, seeds or params) and every other file are kept. Returns the deleted
 * names, sorted.
 */
export function pruneRegionDumps(dir: string, src: Hash64, now: number = Date.now()): string[] {
  if (!existsSync(dir)) return [];
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    if (!name.endsWith('.bin')) continue;
    const path = join(dir, name);
    const head = readHead(path);
    const live = head !== null && head.toString('latin1', 0, 4) === MAGIC && head.readUInt32LE(4) === REGION_CACHE_FORMAT
      && head.readUInt32LE(16) === src[0] && head.readUInt32LE(20) === src[1];
    if (live) continue;
    try {
      if (now - statSync(path).mtimeMs < REGION_CACHE_PRUNE_MS) continue;
      unlinkSync(path);
      out.push(name);
    } catch {
      // already gone (another process pruned it)
    }
  }
  return out.sort();
}

/**
 * Writes the dump of the region `h` describes to `path`, atomically (a temporary file, then a rename), then prunes the
 * dumps of its directory that can never hit again (`pruneRegionDumps`).
 */
export function writeRegionDump(store: VoxelStore, h: RegionCacheHeader, path: string): void {
  dumpStatus(h.upTo);
  const bytes = encodeRegionDump(store, h);
  mkdirSync(dirname(path), { recursive: true });
  const tmp = `${path}.${process.pid}.${threadId}.tmp`;
  writeFileSync(tmp, bytes);
  renameSync(tmp, path);
  pruneRegionDumps(dirname(path), h.srcKey);
}
