/**
 * One of `surfaceFuzz.test.ts`'s fast-path fuzzes (SP6b spec §3.5), moved verbatim out of it by SP8c1 Task 24d so the two
 * run in different unit shards, as SP7c Task 35d did with `surfaceFuzzCaves.test.ts`: the run-top-gated floor leaves, 100 s
 * of that file's 250 s on an EPYC 7763 (run 53266917444). The ceiling-gated and water-gated fuzzes (82 and 66 s) stay
 * there. The describe's title is kept; `withCaveGates`, which the three files use, is in `test/harness/surfaceGates.ts`.
 */
import { describe, expect, test } from 'vitest';
import type { Condition, Rule } from '../../src/gen/surface/rules';
import { newSurfaceScan, scanColumn } from '../../src/gen/surface/scan';
import { compileSurfaceRules } from '../../src/gen/surface/compile';
import { resolveRules } from '../../src/gen/surface/source';
import { validateParamTrees } from '../../src/gen/trees';
import { DEFAULTS } from '../../src/core/params/defaults';
import { applyPatch } from '../../src/core/params/kit';
import { SCHEMA } from '../../src/core/params/schema';
import {
  randomSurfaceColumn, randomSurfaceRules, SCHEMA_SURFACE_NOISES, surfaceFuzzNoiseSource, surfaceFuzzSettings, withCaveBiomes,
} from '../harness/surfaceFuzz';
import { withCaveGates } from '../harness/surfaceGates';
import { testRng } from '../harness/stats';

const NOISES = surfaceFuzzNoiseSource();

describe('surfaceFuzz: random rule trees and hand-built columns (SP3c spec §3.4, §8)', () => {
  test('the fast path equals full evaluation with run-top-gated floor leaves (§3.5\'s islands lever, Task 25e) beside caveBiome-gated ones', () => {
    // 'fastPath' trees with cave gates, each with an islands-like branch in front (yAbove{m, runTop} over a floor
    // stoneDepth, sometimes under a ceiling gate, sometimes a second run-top gate), m one of the columns' run tops ± 2,
    // so runs lie below and above the class's gate; 32 hand-built columns whose tags hold every biome.
    const set = surfaceFuzzSettings([16, 3]);
    const cols = Array.from({ length: 32 }, (_, k) => withCaveBiomes(randomSurfaceColumn(testRng(1601 + k)), 1601 + k));
    const scans = cols.map((col) => scanColumn(newSurfaceScan(), set, col.sample, col.solid, col.water, col.biomes, col.tags, col.cave));
    const tops: number[] = [];
    for (const scan of scans) for (let p = 0; p < 256; p++) for (let r = scan.runFirst[p]!; r < scan.runFirst[p + 1]!; r++) tops.push(scan.runTop[r]!);
    const next = testRng(1600);
    const fast = new Uint16Array(98304), full = new Uint16Array(98304);
    const tally = { trees: 0, topClass: 0, floorSkip: 0, runsBelow: 0, runsAbove: 0, voxels: 0, fastEvaluated: 0 };
    for (let i = 0; tally.trees < 200; i++) {
      expect(i, 'too few accepted trees').toBeLessThan(2000);
      const base = withCaveGates(next, randomSurfaceRules(next, { style: 'fastPath', ceilingGates: true, noises: SCHEMA_SURFACE_NOISES }));
      const minY = Math.max(-64, Math.min(319, tops[next() % tops.length]! + (next() % 5) - 2));
      const gates: Condition[] = [{ kind: 'yAbove', minY, runTop: true }];
      if (next() % 3 === 0) gates.push({ kind: 'stoneDepth', side: 'ceiling', offset: next() % 120, addSurfaceDepth: false });
      if (next() % 4 === 0) gates.push({ kind: 'yAbove', minY: minY - 20 + (next() % 41), runTop: true });
      gates.push({ kind: 'stoneDepth', side: 'floor', offset: next() % 7, addSurfaceDepth: next() % 2 === 0 });
      let branch: Rule = { kind: 'sequence', rules: [
        { kind: 'condition', if: { kind: 'stoneDepth', side: 'floor', offset: 0, addSurfaceDepth: false }, then: { kind: 'block', state: 'grass_block' } },
        { kind: 'block', state: 'dirt' },
      ] };
      for (let g = gates.length - 1; g >= 0; g--) branch = { kind: 'condition', if: gates[g]!, then: branch };
      const tree: Rule = { kind: 'sequence', rules: next() % 2 === 0 ? [branch, base] : [base, branch] };
      const r = applyPatch(SCHEMA, DEFAULTS, { surface: { rules: tree } });
      if (!r.ok || validateParamTrees(r.value).length > 0) continue;
      const rules = resolveRules(r.value.surface.rules, r.value);
      tally.trees++;
      const c = compileSurfaceRules([16, 3], rules, NOISES, set);
      const fp = c.fastPath;
      if (fp !== null && fp.topFloorBound >= 0) {
        tally.topClass++;
        if (fp.floorBiomes >= 0 && fp.floorBound >= 0) tally.floorSkip++;
        for (const scan of scans) {
          for (let p = 0; p < 256; p++) {
            for (let q = scan.runFirst[p]!; q < scan.runFirst[p + 1]!; q++) {
              if (q === scan.skyRun[p]) continue;
              if (scan.runTop[q]! >= fp.topFloorMinY) tally.runsAbove++; else tally.runsBelow++;
            }
          }
        }
      }
      for (const [k, scan] of scans.entries()) {
        fast.fill(0);
        full.fill(0);
        tally.fastEvaluated += c.fillColumn(scan, fast, true);
        tally.voxels += c.fillColumn(scan, full, false);
        if (!Buffer.from(fast.buffer).equals(Buffer.from(full.buffer))) expect([i, k, Array.from(fast)]).toEqual([i, k, Array.from(full)]);
      }
    }
    // Most trees keep the run-top class (a tree whose other branch has no fast path has none); many keep the biome-gated
    // skip beside it; the non-sky runs lie on both sides of the gates; the fast fills evaluate a minority of the voxels.
    expect(tally.topClass).toBeGreaterThan(150);
    expect(tally.floorSkip).toBeGreaterThan(20);
    expect(tally.runsBelow).toBeGreaterThan(1000);
    expect(tally.runsAbove).toBeGreaterThan(1000);
    expect(tally.fastEvaluated).toBeLessThan(tally.voxels / 2);
  }, 360_000);
});
