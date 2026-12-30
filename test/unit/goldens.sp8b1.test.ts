/**
 * The SP8b1 golden (SP8b1 spec §6), chained last into `allGoldenKeys` after SP7e's: `sp8b1.registry` is SP3a §6.4's
 * registry byte stream over the 14 ores, states 71 to 84, written out here (a fixed range, as `sp7e.registry`'s, so
 * states appended later never change it). The key matches `test/goldens.json`.
 */
import { expect, test } from 'vitest';
import { fnv1a64Bytes, hex64 } from '../../src/core/hash';
import { allGoldenKeys, computeAnyGolden } from '../../src/metrics/sp2aGoldens';
import { computeSp8b1Golden, sp8b1GoldenKeys, sp8b1RegistryDigest } from '../../src/metrics/sp8b1Goldens';
import { BLOCK_DEFS } from '../../src/world/blocks/defs';
import { buildRegistry, type BlockDef } from '../../src/world/blocks/registry';
import { SOLID_TABLES } from '../harness/blockFixtures';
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
