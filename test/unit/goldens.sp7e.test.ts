/**
 * The SP7e golden (SP7e spec §11), chained into `allGoldenKeys` after SP7a's (SP8b1's follows): `sp7e.registry` is SP3a §6.4's
 * registry byte stream over obsidian, state 65, written out here (a fixed range, as `sp6b.registry`'s, so states
 * appended later never change it). The key matches `test/goldens.json`.
 */
import { expect, test } from 'vitest';
import { fnv1a64Bytes, hex64 } from '../../src/core/hash';
import { allGoldenKeys, computeAnyGolden } from '../../src/metrics/sp2aGoldens';
import { computeSp7eGolden, sp7eGoldenKeys, sp7eRegistryDigest } from '../../src/metrics/sp7eGoldens';
import { BLOCK_DEFS } from '../../src/world/blocks/defs';
import { buildRegistry, type BlockDef } from '../../src/world/blocks/registry';
import { SOLID_TABLES } from '../harness/blockFixtures';
import { expectGolden } from '../harness/goldens';

const ascii = (s: string): number[] => [...s].map((c) => c.charCodeAt(0));
const u16 = (v: number): number[] => [v & 255, v >> 8];

/** SP3a §6.4's byte stream for state 65, written out: name, 0, type u16, OPACITY 15, PASS 1, SHAPE 1, FULL_FACES 63,
 *  EMIT 0, CARVABLE 0, REPLACEABLE 0, COLLIDE 1, FLUID_MODE 0, TINT 0, SOUND stone 1, FACE_TEX 12 × 0. */
const BYTES = new Uint8Array([...ascii('obsidian'), 0, ...u16(57), 15, 1, 1, 63, 0, 0, 0, 1, 0, 0, 1, ...Array<number>(12).fill(0)]);

test('one SP7e key, chained into allGoldenKeys after SP7a\'s (SP8b1\'s 1 follows): 70 goldens', () => {
  expect(sp7eGoldenKeys()).toEqual(['sp7e.registry']);
  expect(allGoldenKeys().slice(-2, -1)).toEqual(['sp7e.registry']);
  expect(allGoldenKeys()).toHaveLength(70);
  for (const bad of ['sp7e.registry.x', 'sp7e.nope']) {
    expect(() => computeSp7eGolden(bad)).toThrow(/unknown golden/);
    expect(() => computeAnyGolden(bad)).toThrow(/unknown golden/);
  }
});

test('sp7e.registry covers id 65 only: an appended type does not change it, another value of obsidian does; fewer than 66 states are refused', () => {
  const appended: BlockDef = { name: 'granite', ...SOLID_TABLES };
  expect(sp7eRegistryDigest(buildRegistry([...BLOCK_DEFS, appended]))).toBe(sp7eRegistryDigest());
  const carved: BlockDef[] = BLOCK_DEFS.map((d) => (d.name === 'obsidian' ? { ...d, carvable: true } : d));
  expect(sp7eRegistryDigest(buildRegistry(carved))).not.toBe(sp7eRegistryDigest());
  expect(() => sp7eRegistryDigest(buildRegistry(BLOCK_DEFS.slice(0, 57)))).toThrow(RangeError);
});

test('sp7e.registry is the digest of those bytes', () => {
  expect(sp7eRegistryDigest()).toBe(hex64(fnv1a64Bytes(BYTES)));
  expectGolden('sp7e.registry', computeAnyGolden('sp7e.registry'));
});
