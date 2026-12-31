/**
 * U2's liveness tests (`src/metrics/liveness.ts`) for SP7a's aquifer leaves (its spec §1.9, §13.7, Task 13) and U2's
 * full-tier audit over all of SP7a's leaves (Task 30). The springs' leaf groups (§3.5: the water springs', Task 19; the
 * island springs', §3.3, Task 20; the lava springs', §3.4, Task 21; the plan's Spec correction 5: each leaf group lands
 * with its reader and its witnesses) are in `livenessSp7aWater.test.ts`, `livenessSp7aIsland.test.ts` and
 * `livenessSp7aLava.test.ts` (split by leaf group in SP7b Task 8's lever 8c, its spec §2). In the `liveness` shard of
 * CI's unit jobs (`.github/scripts/unitShards.mjs`); the pins and helpers it shares with the other liveness files are in
 * `fixtures/liveness.ts`, those of SP7a's in `fixtures/livenessSp7a.ts`.
 */
import { describe, expect, test } from 'vitest';
import { SEA_LEVEL } from '../../src/core/constants';
import { DEFAULTS } from '../../src/core/params/defaults';
import { getPath } from '../../src/core/params/kit';
import { SCHEMA } from '../../src/core/params/schema';
import { checkRegistry, prefixCovers, STAGES } from '../../src/core/stage/registry';
import { aquiferWitness, CAVE_SLOTS, caveSlotLeaves, intendedClass, leafLiveness, perturbations, u2Leaves } from '../../src/metrics/liveness';
import { resolveProfile } from '../../src/core/params/profiles';
import { seedFromInput } from '../../src/core/seed';
import { createGenContext } from '../../src/gen/context';
import { AQUIFER_LEAVES, CTX, FEATURE_LEAVES, ISLAND_SPRING_LEAVES, LAVA_SPRING_LEAVES, SPRING_LEAVES, U2_LEAVES, columns, leaf, pinnedCaves } from './fixtures/liveness';
import { caveAirFacts, ISLAND_SPRING_VERDICT, LAVA_SPRING_VERDICT, SPRING_VERDICT, springsAccepted, VERDICT } from './fixtures/livenessSp7a';

/** Each leaf's own witness, searched past the class columns (`aquiferWitness(CTX, path, all)`). */
const WITNESS: Readonly<Record<(typeof AQUIFER_LEAVES)[number], string>> = {
  'aquifer.enabled': 'aquifer witness column (-23718, 24314)',
  'aquifer.surfaceBand': 'aquifer witness column (-24882, 19024)',
  'aquifer.thresholds.fullInland': 'aquifer witness column (-29063, 7580)',
  'aquifer.thresholds.fullOcean': 'aquifer witness column (-24882, 19024)',
  'aquifer.thresholds.partialInland': 'aquifer witness column (2268, -18044)',
  'aquifer.thresholds.partialOcean': 'aquifer witness column (-24882, 19024)',
  'aquifer.lavaMaxLevel': 'aquifer witness column (-24882, 19024)',
  'aquifer.lavaThreshold': 'aquifer witness column (-7222, 14133)',
  'aquifer.lavaLevel': 'aquifer witness column (-23718, 24314)',
  'aquifer.barrierBand': 'aquifer witness column (-23718, 24314)',
  'aquifer.abyssMargin': 'aquifer witness column (23901, 1718)',
  'aquifer.noises.floodedness': 'aquifer witness column (-23718, 24314)',
  'aquifer.noises.spread': 'aquifer witness column (-24882, 19024)',
  'aquifer.noises.lava': 'aquifer witness column (26606, -27568)',
  'aquifer.noises.barrier': 'aquifer witness column (-24882, 19024)',
};

describe('the aquifer\'s leaves in U2 (SP7a spec §1.9, §13.7; Task 13, Spec correction 5)', () => {
  test('the 15 aquifer leaves join SP6b\'s 193 (208; the springs\' follow), each a U2 leaf of the T stage meant for the cave class, in no cave slot\'s acceptance', () => {
    expect(SCHEMA.leaves.filter((l) => l.path.startsWith('aquifer.')).map((l) => l.path)).toEqual([...AQUIFER_LEAVES]);
    const covered = new Set(u2Leaves().map((l) => l.path));
    const springs = SPRING_LEAVES.length + ISLAND_SPRING_LEAVES.length + LAVA_SPRING_LEAVES.length;
    const sp7a = U2_LEAVES - FEATURE_LEAVES.length; // SP8b1's ores and lava lakes came after
    expect([covered.size, U2_LEAVES, sp7a, sp7a - springs, sp7a - springs - AQUIFER_LEAVES.length]).toEqual([224, 224, 213, 208, 193]);
    const slotted = new Set(CAVE_SLOTS.flatMap((slot) => caveSlotLeaves(slot).map((l) => l.path)));
    for (const p of AQUIFER_LEAVES) {
      expect([p, covered.has(p), leaf(p).meta.scope, leaf(p).meta.stage, intendedClass(p), slotted.has(p)]).toEqual([p, true, 'terrain', 'terrain', 'cave', false]);
      // First hashed by the terrain stage (its params gain 'aquifer', SP7a §15.3).
      expect(STAGES.find((s) => s.params.some((q) => prefixCovers(q, p)))?.id).toBe('terrain');
    }
    expect(checkRegistry(SCHEMA, STAGES)).toEqual([]);
  });

  test('each of the 15 is decided: live on its pinned column, and its bounded aquifer witness finds a column whose tagged air holds what it acts on', () => {
    const all = [...columns(), ...pinnedCaves()];
    const lines: string[] = [];
    for (const p of AQUIFER_LEAVES) {
      const r = leafLiveness(CTX, p, all);
      lines.push(`${p}: ${r.live ? 'live' : 'DEAD'} via ${r.via}`);
      expect([p, r.live, r.via]).toEqual([p, true, VERDICT[p]]);
      const w = aquiferWitness(CTX, p, all);
      lines.push(`${p}: witness ${w.via} (draws ${w.draws}, examined ${w.examined}, checks ${w.checks})`);
      expect([p, w.via]).toEqual([p, WITNESS[p]]);
      expect(w.checks, p).toBeLessThanOrEqual(64);
      expect(w.examined, p).toBeLessThanOrEqual(256);
      expect(w.draws, p).toBeLessThanOrEqual(32768);
      // The witness column's tagged air holds what the leaf acts on (re-derived from a fresh T column).
      const [cx, cz] = w.via!.slice('aquifer witness column ('.length, -1).split(', ').map(Number) as [number, number];
      const steps = perturbations(leaf(p), getPath(DEFAULTS, p)) as number[];
      // The margin's witness: a tagged voxel outside the abyss in the margin at the widest m and not at the narrowest.
      const { lowest, band } = caveAirFacts(cx, cz, p === 'aquifer.abyssMargin');
      if (p === 'aquifer.abyssMargin') expect(band, p).toBeGreaterThan(0);
      else if (p === 'aquifer.lavaLevel') expect(lowest, p).toBeLessThan(Math.max(DEFAULTS.aquifer.lavaLevel, ...steps));
      else if (p === 'aquifer.lavaMaxLevel') expect(lowest, p).toBeLessThanOrEqual(Math.max(DEFAULTS.aquifer.lavaMaxLevel, ...steps));
      else if (p === 'aquifer.lavaThreshold' || p === 'aquifer.noises.lava') expect(lowest, p).toBeLessThanOrEqual(DEFAULTS.aquifer.lavaMaxLevel);
      else expect(lowest, p).toBeLessThanOrEqual(63);
    }
    console.log(`the aquifer's leaves:\n${lines.join('\n')}`);
    expect(() => aquiferWitness(CTX, 'caves.cheese.offset')).toThrow('not an aquifer leaf');
  }, 600_000);
});

/**
 * U2's full-tier audit over SP7a's leaves (SP7a spec §13.7, Task 30; the plan's leaf table, "U2 decides it on"): each new
 * leaf's deciding column, the one U2 reports (the verdicts above, each pinned against `leafLiveness`), is the witness the
 * leaf table names for it: the status leaves, the thresholds, `surfaceBand`, `barrierBand` and the floodedness, spread
 * and barrier noises on a column with cave air at or below y 63, under land (every lattice offset above sea level) for
 * some and under the sea (every lattice offset below it) for others; the lava leaves on a deep cell (cave air at or below
 * `aquifer.lavaMaxLevel`); `aquifer.lavaLevel` on a gully (cave air below it: −50 since Task 27n, rulings R23);
 * `abyssMargin` on an abyss-margin column (a tagged voxel outside the abyss in the margin's band between its steps); the
 * springs' leaves on a mountain, an island (floating_islands) and an abyss witness (their springs step accepts a spring
 * of the kind at the defaults). No leaf group is left to a column the table does not name.
 */
type WitnessKind = 'land' | 'sea' | 'deep' | 'gully' | 'margin' | 'mountain' | 'island' | 'abyss';
const LEAF_TABLE: Readonly<Record<string, readonly [via: string, kind: WitnessKind]>> = {
  'aquifer.enabled': [VERDICT['aquifer.enabled'], 'land'],
  'aquifer.surfaceBand': [VERDICT['aquifer.surfaceBand'], 'sea'],
  'aquifer.thresholds.fullInland': [VERDICT['aquifer.thresholds.fullInland'], 'land'],
  'aquifer.thresholds.fullOcean': [VERDICT['aquifer.thresholds.fullOcean'], 'sea'],
  'aquifer.thresholds.partialInland': [VERDICT['aquifer.thresholds.partialInland'], 'land'],
  'aquifer.thresholds.partialOcean': [VERDICT['aquifer.thresholds.partialOcean'], 'sea'],
  'aquifer.lavaMaxLevel': [VERDICT['aquifer.lavaMaxLevel'], 'deep'],
  'aquifer.lavaThreshold': [VERDICT['aquifer.lavaThreshold'], 'deep'],
  'aquifer.lavaLevel': [VERDICT['aquifer.lavaLevel'], 'gully'],
  'aquifer.barrierBand': [VERDICT['aquifer.barrierBand'], 'land'],
  'aquifer.abyssMargin': [VERDICT['aquifer.abyssMargin'], 'margin'],
  'aquifer.noises.floodedness': [VERDICT['aquifer.noises.floodedness'], 'land'],
  'aquifer.noises.spread': [VERDICT['aquifer.noises.spread'], 'land'],
  'aquifer.noises.lava': [VERDICT['aquifer.noises.lava'], 'deep'],
  'aquifer.noises.barrier': [VERDICT['aquifer.noises.barrier'], 'land'],
  'springs.water.tries': [SPRING_VERDICT['springs.water.tries'], 'mountain'],
  'springs.water.minFall': [SPRING_VERDICT['springs.water.minFall'], 'mountain'],
  'springs.island.tries': [ISLAND_SPRING_VERDICT['springs.island.tries'], 'island'],
  'springs.lava.tries': [LAVA_SPRING_VERDICT['springs.lava.tries'], 'abyss'],
  'springs.lava.minFall': [LAVA_SPRING_VERDICT['springs.lava.minFall'], 'abyss'],
};

describe('U2\'s full-tier audit over SP7a\'s leaves (SP7a spec §13.7; Task 30)', () => {
  test('every new leaf\'s deciding column is the witness the plan\'s leaf table names: cave air under land and sea, a deep cell, a gully, an abyss margin; a mountain, an island and an abyss', () => {
    const leaves = [...AQUIFER_LEAVES, ...SPRING_LEAVES, ...ISLAND_SPRING_LEAVES, ...LAVA_SPRING_LEAVES];
    expect(Object.keys(LEAF_TABLE)).toEqual(leaves);
    expect(leaves.length).toBe(U2_LEAVES - FEATURE_LEAVES.length - 193);
    // The status leaves' columns lie both under land and under the sea.
    expect(new Set(Object.values(LEAF_TABLE).map(([, k]) => k))).toEqual(new Set(['land', 'sea', 'deep', 'gully', 'margin', 'mountain', 'island', 'abyss']));
    const fi = createGenContext(seedFromInput('42'), resolveProfile('floating_islands'));
    const lines: string[] = [];
    for (const p of leaves) {
      const [via, kind] = LEAF_TABLE[p]!;
      const [cx, cz] = via.slice(via.lastIndexOf('(') + 1, -1).split(', ').map(Number) as [number, number];
      if (kind === 'mountain' || kind === 'island' || kind === 'abyss') {
        const n = springsAccepted(kind === 'island' ? fi : CTX, cx, cz, kind === 'mountain' ? 0 : kind === 'island' ? 1 : 2);
        lines.push(`${p}: ${via}, ${kind}, ${n} accepted`);
        expect([p, n > 0]).toEqual([p, true]);
        continue;
      }
      const { lowest, band, offsets } = caveAirFacts(cx, cz, kind === 'margin');
      const lo = Math.min(...offsets), hi = Math.max(...offsets);
      lines.push(`${p}: ${via}, ${kind}, lowest cave air ${lowest}, offset ${lo.toFixed(1)} … ${hi.toFixed(1)}${kind === 'margin' ? `, ${band} in the margin's band` : ''}`);
      if (kind === 'land') expect([p, lowest <= SEA_LEVEL, lo > SEA_LEVEL]).toEqual([p, true, true]);
      else if (kind === 'sea') expect([p, lowest <= SEA_LEVEL, hi < SEA_LEVEL]).toEqual([p, true, true]);
      else if (kind === 'deep') expect([p, lowest <= DEFAULTS.aquifer.lavaMaxLevel]).toEqual([p, true]);
      else if (kind === 'gully') expect([p, lowest < DEFAULTS.aquifer.lavaLevel]).toEqual([p, true]);
      else expect([p, band > 0]).toEqual([p, true]);
    }
    console.log(`SP7a's leaves, each deciding column and its witness:\n${lines.join('\n')}`);
  }, 600_000);
});
