/**
 * The SP8b1 goldens (SP8b1 spec §6), chained last into `allGoldenKeys` after SP7e's:
 * - `sp8b1.registry` is SP3a §6.4's registry byte stream over the 14 ores, states 71 to 84, written out here (a fixed
 *   range, as `sp7e.registry`'s, so states appended later never change it). The key matches `test/goldens.json`.
 * - `sp8b1.region.D` hashes D's final blocks and fluid (`finalBlocksHash`) over `SP8B1_D_WINDOWS`, with every new step
 *   on. It is computed here and not in `sp8b1GoldenKeys` until the switch-on (Task 23b) records it.
 */
import { describe, expect, test } from 'vitest';
import { fnv1a64Bytes, hex64 } from '../../src/core/hash';
import { LAVA_LAKE_CHANCE } from '../../src/core/params/featureTables';
import { GEN_OPTIONS_ON } from '../../src/gen/context';
import { DEEPSLATE_ORES, STONE_ORES } from '../../src/gen/features/ores';
import { lavaLakeDraw } from '../../src/gen/fluids/lavaLakes';
import { fillColumnT, finalBlocksHash, genRegionDInProcess } from '../../src/metrics/region';
import { allGoldenKeys, computeAnyGolden } from '../../src/metrics/sp2aGoldens';
import { computeSp8b1Golden, SP8B1_D_WINDOWS, sp8b1GoldenKeys, sp8b1RegistryDigest } from '../../src/metrics/sp8b1Goldens';
import { BLOCK_DEFS } from '../../src/world/blocks/defs';
import { LAVA_SOURCE, WATER_SOURCE } from '../../src/world/blocks/fluid';
import { COBBLESTONE, ICE, OBSIDIAN, STONE } from '../../src/world/blocks/index';
import { buildRegistry, type BlockDef } from '../../src/world/blocks/registry';
import { createStore, type VoxelStore } from '../../src/world/store/store';
import { SOLID_TABLES } from '../harness/blockFixtures';
import { ctxFor } from '../harness/gen';
import { expectGolden } from '../harness/goldens';

const ascii = (s: string): number[] => [...s].map((c) => c.charCodeAt(0));
const u16 = (v: number): number[] => [v & 255, v >> 8];

/** What follows an ore's name and its 0 in SP3a §6.4's byte stream: type u16, OPACITY 15, PASS 1, SHAPE 1, FULL_FACES 63,
 *  EMIT 0, CARVABLE 0, REPLACEABLE 0, COLLIDE 1, FLUID_MODE 0, TINT 0, SOUND stone 1, FACE_TEX 12 × 0. */
const row = (type: number): number[] => [...u16(type), 15, 1, 1, 63, 0, 0, 0, 1, 0, 0, 1, ...Array<number>(12).fill(0)];

/** The byte stream of states 71 to 84, types 63 to 76, written out. */
const BYTES = new Uint8Array([
  ...ascii('coal_ore'), 0, ...row(63),
  ...ascii('iron_ore'), 0, ...row(64),
  ...ascii('copper_ore'), 0, ...row(65),
  ...ascii('gold_ore'), 0, ...row(66),
  ...ascii('lapis_ore'), 0, ...row(67),
  ...ascii('diamond_ore'), 0, ...row(68),
  ...ascii('ruby_ore'), 0, ...row(69),
  ...ascii('deepslate_coal_ore'), 0, ...row(70),
  ...ascii('deepslate_iron_ore'), 0, ...row(71),
  ...ascii('deepslate_copper_ore'), 0, ...row(72),
  ...ascii('deepslate_gold_ore'), 0, ...row(73),
  ...ascii('deepslate_lapis_ore'), 0, ...row(74),
  ...ascii('deepslate_diamond_ore'), 0, ...row(75),
  ...ascii('deepslate_ruby_ore'), 0, ...row(76),
]);

test('one SP8b1 key, last in allGoldenKeys: 70 goldens', () => {
  expect(sp8b1GoldenKeys()).toEqual(['sp8b1.registry']);
  expect(allGoldenKeys().slice(-1)).toEqual(['sp8b1.registry']);
  expect(allGoldenKeys()).toHaveLength(70);
  expect(new Set(allGoldenKeys()).size).toBe(70);
  for (const bad of ['sp8b1.registry.x', 'sp8b1.nope']) {
    expect(() => computeSp8b1Golden(bad)).toThrow(/unknown golden/);
    expect(() => computeAnyGolden(bad)).toThrow(/unknown golden/);
  }
});

test('sp8b1.registry covers ids 71 to 84 only: an appended type does not change it, another value of its first or last ore does, one of poppy (70) does not; fewer than 85 states are refused', () => {
  const appended: BlockDef = { name: 'granite', ...SOLID_TABLES };
  expect(sp8b1RegistryDigest(buildRegistry([...BLOCK_DEFS, appended]))).toBe(sp8b1RegistryDigest());
  const carved = (name: string): string => sp8b1RegistryDigest(buildRegistry(BLOCK_DEFS.map((d) => (d.name === name ? { ...d, carvable: true } : d))));
  for (const name of ['coal_ore', 'deepslate_ruby_ore']) expect(carved(name), name).not.toBe(sp8b1RegistryDigest());
  expect(carved('poppy')).toBe(sp8b1RegistryDigest());
  expect(() => sp8b1RegistryDigest(buildRegistry(BLOCK_DEFS.slice(0, 76)))).toThrow(RangeError);
});

test('sp8b1.registry is the digest of those bytes', () => {
  expect(sp8b1RegistryDigest()).toBe(hex64(fnv1a64Bytes(BYTES)));
  expectGolden('sp8b1.registry', computeAnyGolden('sp8b1.registry'));
});

const MiB = 1 << 20;

describe('finalBlocksHash (§6)', () => {
  const CX = -3, CZ = 5;
  /** Column (−3, 5) alone: section 0 stone, `blocks5` and `fluid5` D's output in section 5, the rest air. */
  function columnWith(blocks5: Uint16Array, fluid5: Uint8Array): VoxelStore {
    const s = createStore({ shared: false, maxBlockBytes: 4 * MiB, maxByteBytes: 4 * MiB });
    const w = s.claimColumn(CX, CZ, 0);
    w.setProto(0, new Uint16Array(4096).fill(STONE), new Uint8Array(4096));
    w.setProto(5, new Uint16Array(4096), new Uint8Array(4096));
    w.commit(1);
    const d = s.reopenColumn(CX, CZ, 1);
    for (let sy = 0; sy < 24; sy++) d.shareFinal(sy, new Uint8Array(4096));
    d.replaceBlocks(5, blocks5, fluid5);
    d.commit(2);
    return s;
  }
  const blocks = (at = -1, state = 0): Uint16Array => {
    const b = new Uint16Array(4096).fill(STONE, 0, 256);
    if (at >= 0) b[at] = state;
    return b;
  };
  const fluid = (at = -1, byte = 0): Uint8Array => {
    const f = new Uint8Array(4096).fill(WATER_SOURCE, 256, 512);
    if (at >= 0) f[at] = byte;
    return f;
  };
  const hashOf = (s: VoxelStore): string => hex64(finalBlocksHash(s, CX, CZ, 1, 1));

  test('is the FNV-1a 64 of each section\'s 4096 final states (u16 little-endian), then its 4096 final fluid bytes', () => {
    const all = new Uint8Array(24 * 3 * 4096);
    const words = new DataView(all.buffer);
    const b5 = blocks(3000, ICE);
    for (let i = 0; i < 4096; i++) {
      words.setUint16(2 * i, STONE, true);
      words.setUint16(5 * 3 * 4096 + 2 * i, b5[i]!, true);
    }
    all.set(fluid(), 5 * 3 * 4096 + 2 * 4096);
    expect(hashOf(columnWith(b5, fluid()))).toBe(hex64(fnv1a64Bytes(all)));
  });

  test('differs when one final block or one final fluid byte differs', () => {
    const base = hashOf(columnWith(blocks(), fluid()));
    expect(hashOf(columnWith(blocks(), fluid()))).toBe(base);
    const block = hashOf(columnWith(blocks(4095, ICE), fluid()));
    const byte = hashOf(columnWith(blocks(), fluid(4095, WATER_SOURCE)));
    expect(new Set([base, block, byte]).size).toBe(3);
  });

  test('throws on a column at Proto, whose final set does not exist yet', () => {
    const s = createStore({ shared: false, maxBlockBytes: 4 * MiB, maxByteBytes: 4 * MiB });
    s.claimColumn(CX, CZ, 0).commit(1);
    expect(() => finalBlocksHash(s, CX, CZ, 1, 1)).toThrow('finalBlocksHash: column (-3, 5) has no final set in the store');
  });
});

describe('sp8b1.region.D (§6)', () => {
  test('is 16 hex digits, twice the same, and not listed yet', () => {
    const digest = computeSp8b1Golden('sp8b1.region.D');
    expect(digest).toMatch(/^[0-9a-f]{16}$/);
    expect(computeSp8b1Golden('sp8b1.region.D')).toBe(digest);
    expect(sp8b1GoldenKeys()).not.toContain('sp8b1.region.D');
  });

  test('its windows hold ice, contact rock, a lava lake\'s lava, and one ore on both sides of a chunk border', () => {
    const ctx = ctxFor('42', {}, GEN_OPTIONS_ON);
    const ores: ReadonlySet<number> = new Set([...STONE_ORES, ...DEEPSLATE_ORES]);
    let ice = 0, rock = 0, pairs = 0;
    /** The last window's store: the lava lake's. */
    let lakeStore: VoxelStore | null = null;
    for (const [cx0, cz0] of SP8B1_D_WINDOWS) {
      const s = createStore({ shared: false, maxBlockBytes: 32 * MiB, maxByteBytes: 16 * MiB });
      genRegionDInProcess(s, ctx, cx0 - 2, cz0 - 2, 6, 6);
      lakeStore = s;
      for (let c = 0; c < 4; c++) {
        const cx = cx0 + (c & 1), cz = cz0 + (c >> 1);
        const final = s.final(cx, cz)!, proto = s.proto(cx, cz)!;
        const east = s.final(cx + 1, cz), south = s.final(cx, cz + 1);
        for (let y = -64; y < 320; y++) {
          for (let p = 0; p < 256; p++) {
            const x = p & 15, z = p >> 4;
            const b = final.block(x, y, z);
            if (b !== proto.block(x, y, z)) {
              if (b === ICE) ice++;
              else if (b === OBSIDIAN || b === COBBLESTONE || b === STONE) rock++;
            }
            if (!ores.has(b)) continue;
            if (x === 15 && east !== null && east.block(0, y, z) === b) pairs++;
            if (z === 15 && south !== null && south.block(x, y, 0) === b) pairs++;
          }
        }
      }
    }
    expect(ice).toBeGreaterThan(0);
    expect(rock).toBeGreaterThan(0);
    expect(pairs).toBeGreaterThan(0);

    // The lake: the third window's first chunk, whose lava T lays with the lakes on alone, and D leaves in place.
    const [cx, cz] = SP8B1_D_WINDOWS[2]!;
    expect(lavaLakeDraw(ctx.seed, cx, cz)).toBeLessThan(Math.max(...Object.values(LAVA_LAKE_CHANCE)));
    const lava = [{}, { lavaLakes: true }].map((options) => {
      const s = createStore({ shared: false, maxBlockBytes: 4 * MiB, maxByteBytes: 4 * MiB });
      fillColumnT(s, ctxFor('42', {}, options), cx, cz, () => false);
      const v = s.proto(cx, cz)!;
      const at = new Set<number>();
      for (let y = -64; y < 320; y++) for (let p = 0; p < 256; p++) if (v.fluid(p & 15, y, p >> 4) === LAVA_SOURCE) at.add((y + 64) * 256 + p);
      return at;
    });
    const lake = [...lava[1]!].filter((i) => !lava[0]!.has(i));
    expect(lake.length).toBeGreaterThanOrEqual(16);
    const final = lakeStore!.final(cx, cz)!;
    expect(lake.filter((i) => final.fluid(i & 15, (i >> 8) - 64, (i >> 4) & 15) !== LAVA_SOURCE)).toEqual([]);
  });
});
