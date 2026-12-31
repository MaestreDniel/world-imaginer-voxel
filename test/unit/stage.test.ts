import { describe, expect, test } from 'vitest';
import { GENERATOR_VERSION } from '../../src/core/constants';
import { fnv1a64, hex64 } from '../../src/core/hash';
import { canonicalJSON } from '../../src/core/params/canonical';
import { DEFAULTS } from '../../src/core/params/defaults';
import { applyPatch, bool, buildSchema, group, num } from '../../src/core/params/kit';
import { SCHEMA } from '../../src/core/params/schema';
import { dirtyStages, genKey, paramsHash, stageHashes } from '../../src/core/stage/hash';
import { checkRegistry, prefixCovers, SCOPE_OF_STAGE, STAGES, type StageDef } from '../../src/core/stage/registry';
import { FIXTURE_DEFAULTS, FIXTURE_STAGES, PARAMS_FIXTURE } from '../../src/metrics/sp1Fixtures';

const ALL = STAGES.map((s) => s.id);

describe('registry', () => {
  test('the SP2a schema and stage list satisfy every invariant', () => {
    expect(checkRegistry(SCHEMA, STAGES)).toEqual([]);
    expect(ALL).toEqual(['climate', 'shape', 'surfaceEst', 'biome2d', 'terrain', 'decorate', 'light', 'mesh', 'lod', 'map']);
    // SP7f's one push: terrain 6 → 7, decorate 2 → 3 (its spec §6.7). SP8b1's: terrain 7 → 8, decorate 3 → 4 (its spec §4.11).
    expect(STAGES.map((s) => `${s.id}@${s.version}`)).toEqual(['climate@1', 'shape@3', 'surfaceEst@2', 'biome2d@2', 'terrain@8', 'decorate@4', 'light@1', 'mesh@1', 'lod@1', 'map@2']);
  });
  test('SP7a: terrain hashes the aquifer and springs groups (SP8b1 appends its two), version 8 since SP8b1; every aquifer.* and springs.* leaf\'s badge is Terrain', () => {
    const terrain = STAGES.find((s) => s.id === 'terrain')!;
    // SP7a's version 6, raised to 7 by SP7f's one push (its spec §6.7) and to 8 by SP8b1's (its spec §4.11).
    expect([terrain.version, terrain.params]).toEqual([8, ['density', 'surface', 'caves', 'aquifer', 'springs', 'ores', 'lavaLakes']]);
    // SP6a/SP6b's caves group stays the terrain stage's: every caves.* leaf's badge is Terrain, the caves.biomes.* among them.
    const caves = SCHEMA.leaves.filter((l) => l.path.startsWith('caves.'));
    expect(caves.filter((l) => l.path.startsWith('caves.biomes.')).length).toBe(15);
    // SP7a spec §1.9: the 15 aquifer leaves (each noise one leaf), all first hashed by the terrain stage.
    const aquifer = SCHEMA.leaves.filter((l) => l.path.startsWith('aquifer.'));
    expect(aquifer.length).toBe(15);
    // SP7a spec §3.5, D21 (Tasks 19-21): the water, island and lava springs' 5 leaves are Terrain scope, first hashed by the terrain stage.
    const springs = SCHEMA.leaves.filter((l) => l.path.startsWith('springs.'));
    expect(springs.map((l) => l.path)).toEqual(['springs.water.tries', 'springs.water.minFall', 'springs.island.tries', 'springs.lava.tries', 'springs.lava.minFall']);
    for (const { path, meta } of [...caves, ...aquifer, ...springs]) {
      const first = STAGES.find((s) => s.params.some((p) => prefixCovers(p, path)));
      expect([path, first?.id, meta.scope, SCOPE_OF_STAGE[first!.id]]).toEqual([path, 'terrain', 'terrain', 'terrain']);
    }
    // A cave edit dirties the terrain stage and what reads it, never the 2D stages (no map tile is redrawn); so do an
    // aquifer edit and a springs edit.
    for (const patch of [{ caves: { cheese: { offset: 0.2 } } }, { aquifer: { barrierBand: 35 } }, { springs: { water: { tries: 5 } } }] as const) {
      const moved = applyPatch(SCHEMA, DEFAULTS, patch);
      if (!moved.ok) throw new Error('bad patch');
      expect(dirtyStages(stageHashes(DEFAULTS), stageHashes(moved.value))).toEqual(['terrain', 'decorate', 'light', 'mesh']);
    }
  });
  test('SP8b1: the last two groups are ores and lavaLakes, eleven number leaves of Terrain scope that the terrain stage hashes (its spec §4.9)', () => {
    expect(Object.keys(DEFAULTS).slice(-3)).toEqual(['springs', 'ores', 'lavaLakes']);
    const leaves = SCHEMA.leaves.slice(-11);
    expect(leaves.map(({ path, leaf, meta }) => [path, leaf.kind, leaf.def, leaf.min, leaf.max, meta.step])).toEqual([
      ['ores.amount', 'number', 1, 0, 3, 0.05],
      ['ores.tries.coal', 'number', 14, 0, 64, 0.1],
      ['ores.tries.iron', 'number', 10, 0, 64, 0.1],
      ['ores.tries.iron_upper', 'number', 34, 0, 64, 0.1],
      ['ores.tries.copper', 'number', 9, 0, 64, 0.1],
      ['ores.tries.gold', 'number', 7, 0, 64, 0.1],
      ['ores.tries.lapis', 'number', 5, 0, 64, 0.1],
      ['ores.tries.diamond', 'number', 12, 0, 64, 0.1],
      ['ores.tries.ruby', 'number', 2, 0, 64, 0.1],
      ['ores.tries.ruby_hot', 'number', 6, 0, 64, 0.1],
      ['lavaLakes.amount', 'number', 1, 0, 10, 0.1],
    ]);
    expect(leaves.filter((l) => /^(ores|lavaLakes)\./.test(l.path))).toHaveLength(11);
    for (const { path, meta } of leaves) {
      const first = STAGES.find((s) => s.params.some((p) => prefixCovers(p, path)));
      expect([path, first?.id, meta.scope, meta.stage]).toEqual([path, 'terrain', 'terrain', 'terrain']);
    }
    for (const patch of [{ ores: { amount: 0 } }, { ores: { tries: { ruby_hot: 0 } } }, { lavaLakes: { amount: 2 } }] as const) {
      const moved = applyPatch(SCHEMA, DEFAULTS, patch);
      if (!moved.ok) throw new Error('bad patch');
      expect(dirtyStages(stageHashes(DEFAULTS), stageHashes(moved.value))).toEqual(['terrain', 'decorate', 'light', 'mesh']);
    }
  });
  test('prefixes match on dot boundaries', () => {
    expect(prefixCovers('climate', 'climate.C')).toBe(true);
    expect(prefixCovers('climate.C', 'climate.C')).toBe(true);
    expect(prefixCovers('climate.C', 'climate.CX')).toBe(false);
  });
  const T = buildSchema(group('T', 't', {
    a: group('A', 'a', { x: num(0, { label: 'x', doc: 'd', min: 0, max: 1, scope: 'climate', stage: 'climate' }) }),
    b: group('B', 'b', { y: bool(true, { label: 'y', doc: 'd', scope: 'live' }) }),
    c: group('C', 'c', { z: num(0, { label: 'z', doc: 'd', min: 0, max: 1, scope: 'decorate', stage: 'decorate' }) }),
  }));
  const st = (id: StageDef['id'], reads: StageDef['reads'], params: string[], version = 1): StageDef => ({ id, version, reads, params, checkpoint: 'none' });
  test.each<[string, StageDef[], string]>([
    ['duplicate stage', [st('climate', [], ['a']), st('climate', [], []), st('decorate', ['climate'], ['c'])], 'climate: duplicate stage'],
    ['reads a later stage', [st('climate', ['decorate'], ['a']), st('decorate', [], ['c'])], 'climate: reads decorate, which is not declared earlier'],
    ['bad version', [st('climate', [], ['a'], 0), st('decorate', [], ['c'])], 'climate: version must be an integer ≥ 1'],
    ['prefix matches nothing', [st('climate', [], ['a', 'nope']), st('decorate', [], ['c'])], 'climate: prefix "nope" matches no schema node'],
    ['live leaf hashed', [st('climate', [], ['a', 'b']), st('decorate', [], ['c'])], 'b.y: live leaf is hashed by climate'],
    ['home stage does not hash it', [st('climate', [], ['a']), st('decorate', [], [])], 'c.z: home stage decorate does not hash it'],
    ['scope differs from the first covering stage', [st('climate', [], ['a', 'c']), st('decorate', [], ['c'])], 'c.z: scope decorate but first hashed by climate (scope climate)'],
    ['light hosts params', [st('climate', [], ['a']), st('decorate', [], ['c']), st('light', [], ['a'])], 'light: hosts params, but light, lod and map host none'],
  ])('%s', (_name, stages, message) => {
    expect(checkRegistry(T, stages)).toContain(message);
  });
});

describe('stage hashes', () => {
  const H = stageHashes(DEFAULTS);
  test('preimages', () => {
    expect(hex64(H.climate!)).toBe(hex64(fnv1a64(`climate|1|${canonicalJSON({ climate: DEFAULTS.climate })}|`)));
    const shapeSlice = { islands: DEFAULTS.islands, lakes: DEFAULTS.lakes, rivers: DEFAULTS.rivers, shape: DEFAULTS.shape };
    expect(hex64(H.shape!)).toBe(hex64(fnv1a64(`shape|3|${canonicalJSON(shapeSlice)}|${hex64(H.climate!)}`)));
    expect(hex64(H.surfaceEst!)).toBe(hex64(fnv1a64(`surfaceEst|2|{}|${hex64(H.shape!)}`)));
    expect(hex64(H.biome2d!)).toBe(hex64(fnv1a64(`biome2d|2|${canonicalJSON({ biomes: DEFAULTS.biomes })}|${hex64(H.climate!)},${hex64(H.shape!)},${hex64(H.surfaceEst!)}`)));
  });
  test('every stage is hashed and none depends on the seed', () => {
    expect(Object.keys(H).sort()).toEqual([...ALL].sort());
    expect(stageHashes(DEFAULTS)).toEqual(H);
  });
  test('genKey preimage and seed dependence', () => {
    const seed = [42, 0] as const;
    expect(hex64(genKey(seed, H))).toBe(hex64(fnv1a64(`${GENERATOR_VERSION}|42|0|${hex64(H.decorate!)}`)));
    expect(hex64(genKey([43, 0], H))).not.toBe(hex64(genKey(seed, H)));
    expect(hex64(genKey([42, 1], H))).not.toBe(hex64(genKey(seed, H)));
  });
  test('dirtyStages: a climate edit dirties every stage; no edit dirties none', () => {
    const r = applyPatch(SCHEMA, DEFAULTS, { climate: { C: { octaves: 5 } } });
    if (!r.ok) throw new Error('setup');
    expect(dirtyStages(H, stageHashes(r.value))).toEqual(ALL);
    expect(dirtyStages(H, stageHashes(DEFAULTS))).toEqual([]);
  });
  test('paramsHash is fnv1a64 of the canonical JSON', () => {
    expect(hex64(paramsHash(DEFAULTS))).toBe(hex64(fnv1a64(canonicalJSON(DEFAULTS))));
  });
  test('the frozen params fixture hashes with its own two-stage list', () => {
    const FH = stageHashes(FIXTURE_DEFAULTS, FIXTURE_STAGES);
    expect(Object.keys(FH).sort()).toEqual(['climate', 'decorate']);
    expect(checkRegistry(PARAMS_FIXTURE, FIXTURE_STAGES)).toEqual([]);
    expect(() => genKey([1, 0], {})).toThrow(/decorate/);
  });
});
