/**
 * The caves-biomes job's unit tests (SP6b spec §12.2-§12.3, §12.8; Task 27), moved verbatim out of `cavesMetric.test.ts`
 * by SP7c Task 35c (spec §1; rulings R25) so the two halves run in different unit shards: this describe's biome-region
 * scan (30 tiles of 8 × 8 chunks up to T) is about a fifth of that file's time; the worker-threads describe, which stays
 * there, holds most of the rest. `rock` and `carve` are duplicated from it (two small fixture builders).
 */
import { describe, expect, test } from 'vitest';
import { CAVE_BIOME, CAVE_KIND } from '../../src/core/constants';
import {
  BIOME_BORDER_VIEW, BIOME_CEILING_MAX, BIOME_EXAMPLE_IDS, BIOME_EYE_HEADROOM, BIOME_SKIN, BIOME_SKIN_REACH, BIOME_VIEW_MIN, biomeTileMasks, BORDER_PAIR_MIN, BORDER_SAMPLE_PAIRS, borderSampleProblems, caveBiomeExamples,
  emptyBorderCounts, type CavePose,
  BIOME_MASK, BIOME_SHIFT, BORDER_PAIR_NAMES, caveBorderParts, cellAt, CLS_ABYSS, CLS_CLAY, CLS_DRIPSTONE, CLS_MOSS, FLUID_BIT, SOLID_BIT, TAG_MASK,
  caveComponents, emptyCaveGrid, GRID_Y0, preCaveTops, setCell, type CaveGrid,
} from '../harness/caveMetrics';
import {
  BIOME_REGION, BIOME_SCAN_MIN_POINTS, BIOME_SCAN_SKIPPED, BIOME_TILE_ALL, biomeClimateHolds, biomeRegionClimate, biomeTiles, findBiomeRegion,
  firstBiomeTile, permanenceLavaGated, tileBiomeMask, type CaveGroup,
} from '../harness/caveSites';
import { THRESHOLDS } from '../thresholds';

const K = CAVE_KIND;

/** A w × d grid at (x0, z0) of rock from y −64 to `top` (air above). */
function rock(w: number, d: number, top: number, x0 = 0, z0 = 0): CaveGrid {
  const g = emptyCaveGrid(x0, z0, w, d);
  for (let y = GRID_Y0; y <= top; y++) for (let z = z0; z < z0 + d; z++) for (let x = x0; x < x0 + w; x++) setCell(g, x, y, z, 0, true);
  return g;
}

/** Carves the box [x0, x1] × [y0, y1] × [z0, z1] (inclusive) into air of `tag`. */
function carve(g: CaveGrid, tag: number, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): void {
  for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) setCell(g, x, y, z, tag, false);
}

describe("the caves-biomes job: the biome region, the pair minimum, the biome poses (SP6b spec §12.2-§12.3, §12.8; Task 27)", () => {
  const B = CAVE_BIOME;
  /** A cave-air `tag` of kind cheese in `biome` (the stored byte: the kind, the biome in the high nibble). */
  const tagOf = (biome: number): number => K.cheese | (biome << 4);

  test('BIOME_REGION is the scan\'s first candidate holding the three biomes: the climate check (each raw box ≥ 8 of 64 points), then a T tile holding nibbles 1, 2 and 3 (ruling P33)', async () => {
    const scan = await findBiomeRegion('42', (cx0, cz0) => tileBiomeMask('42', cx0, cz0, 'cavesMetricBiomeTiles'));
    expect(scan.region).toEqual(BIOME_REGION);
    expect(scan.skipped).toEqual(BIOME_SCAN_SKIPPED);
    // Its tile (1, 2), the 10th in sp6a.region.T.caves' order.
    expect(scan.tile).toEqual([BIOME_REGION[0] + 8, BIOME_REGION[1] + 16]);
    expect(biomeTiles(BIOME_REGION[0], BIOME_REGION[1])[9]).toEqual(scan.tile);
    const climate = biomeRegionClimate('42', BIOME_REGION[0], BIOME_REGION[1]);
    expect(climate).toEqual({ lush: 11, dripstone: 47, abyss: 39 });
    expect(biomeClimateHolds(climate)).toBe(true);
    // The first candidate holding the T window with one point per box, R(−11, 11), fails the eighth (lush 1).
    expect(biomeRegionClimate('42', -104, 72)).toEqual({ lush: 1, dripstone: 52, abyss: 37 });
    expect(biomeClimateHolds({ lush: BIOME_SCAN_MIN_POINTS - 1, dripstone: 64, abyss: 64 })).toBe(false);
    for (const [cx0, cz0] of BIOME_SCAN_SKIPPED) expect(biomeClimateHolds(biomeRegionClimate('42', cx0, cz0)), `(${cx0}, ${cz0})`).toBe(true);
  }, 900_000); // 30 tiles of 8 × 8 chunks up to T, no region cache: about 30 s alone on the laptop

  test('A2.permanenceLava: on quick the biomes group is the one whose run gates it; every group on full, none on fast (SP7e §15, §16.1)', () => {
    const groups: readonly CaveGroup[] = ['default', 'presets', 'biomes'];
    const gating = (tier: 'fast' | 'quick' | 'full'): CaveGroup[] => groups.filter((g) => permanenceLavaGated(tier, [g]));
    expect(gating('quick')).toEqual(['biomes']);
    expect(gating('full')).toEqual(groups);
    expect(gating('fast')).toEqual([]);
    // A run of every group (no METRICS_CAVE_GROUPS) holds the biomes group.
    expect(permanenceLavaGated('quick', groups)).toBe(true);
    expect(permanenceLavaGated('fast', groups)).toBe(false);
    expect(THRESHOLDS.A2?.permanenceLava).toEqual({ max: 0, activeFrom: 'SP7e', tiers: ['quick', 'full'] });
  });

  test('biomeTileMasks: per tile, in sp6a.region.T.caves\' order (rows from low z), the stored biomes as bits; firstBiomeTile', () => {
    // A 64 × 64-block grid read in tiles of 2 × 2 chunks: tile (1, 0) holds lush and abyss, tile (0, 1) all three.
    const g = rock(64, 64, -40, -32, 32);
    setCell(g, -32 + 40, -50, 32 + 5, tagOf(B.lush), false);
    setCell(g, -32 + 41, -50, 32 + 5, tagOf(B.abyss), false);
    for (const b of [B.lush, B.dripstone, B.abyss]) setCell(g, -32 + 3 + b, -45, 32 + 40, tagOf(b), false);
    const masks = biomeTileMasks(g, 2);
    // Every tile holds plain (bit 0: the rock's nibble 0).
    expect(masks).toEqual([0b1, 0b1011, 0b1111, 0b1]);
    expect(firstBiomeTile(masks)).toBe(2);
    expect(firstBiomeTile([0b1011, 0b0111])).toBe(-1);
    expect(BIOME_TILE_ALL).toBe(0b1110);
    expect(() => biomeTileMasks(g, 3)).toThrow(RangeError);
  });

  test('a biome | plain pair with 1,999 border faces fails with "insufficient sample"; 2,000 passes; lush | dripstone is recorded', () => {
    const base = caveBorderParts([emptyBorderCounts()]);
    const withFaces = (faces: Record<string, number>) => ({
      pairs: Object.fromEntries(BORDER_PAIR_NAMES.map((n) => [n, { ...base.pairs[n]!, borderFaces: faces[n] ?? 0 }])),
    });
    const enough = { 'lush|plain': 2000, 'dripstone|plain': 5000, 'abyss|plain': 2000 };
    expect(BORDER_PAIR_MIN).toBe(2000);
    expect(BORDER_SAMPLE_PAIRS).toEqual(['lush|plain', 'dripstone|plain', 'abyss|plain']);
    expect(borderSampleProblems(withFaces(enough))).toEqual([]);
    expect(borderSampleProblems(withFaces({ ...enough, 'lush|plain': 1999 }))).toEqual(['B3 lush|plain: 1999 border faces < 2000 (insufficient sample)']);
    expect(borderSampleProblems(withFaces({ ...enough, 'abyss|plain': 1999 }))[0]).toContain('insufficient sample');
    // lush | dripstone holds none: recorded, not a problem.
    expect(withFaces(enough).pairs['lush|dripstone']!.borderFaces).toBe(0);
    // A job with no biome at all fails every biome | plain pair.
    expect(borderSampleProblems(base)).toHaveLength(3);
  });

  describe('caveBiomeExamples on a hand-built grid', () => {
    // A rock grid at (16, −32) with one room x 2 … 29, z 2 … 29 (grid-local), y −40 … −35 under a rock ceiling at −34:
    // plain at x 2 … 9, lush at 10 … 15, dripstone at 16 … 21, abyss at 22 … 29; and a tall pocket of lush (too small for
    // a cave) below it. The skins (ruling U13): moss_block in the floor's rock (y −41) under x 10 … 15, z 20 … 29, and
    // dripstone_block in the ceiling (y −34) over x 16 … 21, z 2 … 5; no abyss rock.
    const X0 = 16;
    const Z0 = -32;
    const g = rock(32, 32, 0, X0, Z0);
    const biomeOfX = (x: number): number => (x < 10 ? B.plain : x < 16 ? B.lush : x < 22 ? B.dripstone : B.abyss);
    for (let y = -40; y <= -35; y++) for (let z = 2; z <= 29; z++) for (let x = 2; x <= 29; x++) setCell(g, X0 + x, y, Z0 + z, tagOf(biomeOfX(x)), false);
    carve(g, tagOf(B.lush), X0 + 5, X0 + 6, -50, -46, Z0 + 5, Z0 + 6);
    for (let z = 20; z <= 29; z++) for (let x = 10; x <= 15; x++) setCell(g, X0 + x, -41, Z0 + z, 0, true, false, CLS_MOSS);
    for (let z = 2; z <= 5; z++) for (let x = 16; x <= 21; x++) setCell(g, X0 + x, -34, Z0 + z, 0, true, false, CLS_DRIPSTONE);
    const c = caveComponents(g, preCaveTops(g));
    const poses = caveBiomeExamples(g, c, 1000);
    const cellOfVoxel = (v: readonly [number, number, number]): number => g.cells[cellAt(g, v[0], v[1], v[2])]!;
    const biomeAt = (v: readonly [number, number, number]): number => (cellOfVoxel(v) & BIOME_MASK) >> BIOME_SHIFT;
    const standsOnFloor = (p: CavePose): boolean => {
      const [x, y, z] = p.voxel;
      const at = cellOfVoxel([x, y, z]);
      return (at & TAG_MASK) !== 0 && (at & (SOLID_BIT | FLUID_BIT)) === 0
        && (cellOfVoxel([x, y - 1, z]) & SOLID_BIT) !== 0 && (cellOfVoxel([x, y + 1, z]) & SOLID_BIT) === 0;
    };

    test('each biome pose stands in cave air of its biome on a floor face with room and a clear view, the most skin within reach (ties to the first in index order), eye at its centre, yaw along the floor', () => {
      expect(Object.keys(poses)).toEqual([...BIOME_EXAMPLE_IDS]);
      expect([BIOME_SKIN_REACH, BIOME_EYE_HEADROOM, BIOME_CEILING_MAX, BIOME_VIEW_MIN]).toEqual([12, 3, 12, 8]);
      expect(BIOME_SKIN).toEqual([[], [CLS_MOSS, CLS_CLAY], [CLS_DRIPSTONE], [CLS_ABYSS]]);
      // lush: every voxel whose box (±12) holds all 60 moss voxels ties; the first of them in index order (the lowest y,
      // then z, then x) is (10, −40, 17), not the zone's first floor voxel (10, −40, 2). dripstone: the box holds the 24
      // ceiling voxels from z ≤ 14; z = 2 has rock beside the voxel (the room's wall), so the first is (16, −40, 3). The
      // abyss has no skin: every roomy voxel ties at 0, and the first, by the wall rule too, is (22, −40, 3).
      for (const [id, biome, x, z] of [['lush', B.lush, 10, 17], ['dripstone', B.dripstone, 16, 3], ['abyss', B.abyss, 22, 3]] as const) {
        const p = poses[id]!;
        expect(p, id).not.toBeNull();
        expect(standsOnFloor(p), id).toBe(true);
        expect(biomeAt(p.voxel), id).toBe(biome);
        expect(p.voxel, id).toEqual([X0 + x, -40, Z0 + z]);
        expect([p.x, p.y, p.z], id).toEqual([X0 + x + 0.5, -39.5, Z0 + z + 0.5]);
        expect(p.pitch, id).toBe(0);
        expect(p.component, id).toBe(6 * 28 * 28);
      }
      // The longest straight run along the floor: from (10, 17) along +x (90°: 19 voxels, against 15 along −z); from
      // (16, 3) and (22, 3) along +z (180°: 26 voxels).
      expect([poses.lush!.yaw, poses.dripstone!.yaw, poses.abyss!.yaw]).toEqual([90, 180, 180]);
    });

    test('a biome pose needs headroom, a ceiling within BIOME_CEILING_MAX and a view of BIOME_VIEW_MIN', () => {
      // A stalactite two above lush's pick takes its headroom: the next voxel of the tie in index order, (11, −40, 17).
      const low = rock(32, 32, 0, X0, Z0);
      for (let y = -40; y <= -35; y++) for (let z = 2; z <= 29; z++) for (let x = 2; x <= 29; x++) setCell(low, X0 + x, y, Z0 + z, tagOf(biomeOfX(x)), false);
      for (let z = 20; z <= 29; z++) for (let x = 10; x <= 15; x++) setCell(low, X0 + x, -41, Z0 + z, 0, true, false, CLS_MOSS);
      setCell(low, X0 + 10, -38, Z0 + 17, 0, true);
      expect(caveBiomeExamples(low, caveComponents(low, preCaveTops(low)), 1000).lush!.voxel).toEqual([X0 + 11, -40, Z0 + 17]);
      // A room 14 voxels high (y −40 … −27): no ceiling within 12 of the floor, so no biome pose; the border pose stays.
      const tall = rock(32, 32, 0, X0, Z0);
      for (let y = -40; y <= -27; y++) for (let z = 2; z <= 29; z++) for (let x = 2; x <= 29; x++) setCell(tall, X0 + x, y, Z0 + z, tagOf(biomeOfX(x)), false);
      const tp = caveBiomeExamples(tall, caveComponents(tall, preCaveTops(tall)), 1000);
      expect([tp.lush, tp.dripstone, tp.abyss]).toEqual([null, null, null]);
      expect(tp.biomeBorder).not.toBeNull();
      // A lush gallery 3 high in a deeper grid (z 0 … 95), x 10 … x1, z za … zb: 5 wide and 80 long, its roomy voxels
      // (x 11 … 13, z ≥ 1) see 78 voxels along +z, the first (11, −40, 1); 2 wide, none has the 3 × 3 clear; a 7 × 7
      // room (x, z 10 … 16) has the 3 × 3 at x, z 11 … 15, but no straight run of 8 from any of them.
      const gal = (x1: number, za: number, zb: number) => {
        const r = rock(32, 96, 0, X0, Z0);
        for (let y = -40; y <= -38; y++) for (let z = za; z <= zb; z++) for (let x = 10; x <= x1; x++) setCell(r, X0 + x, y, Z0 + z, tagOf(B.lush), false);
        return caveBiomeExamples(r, caveComponents(r, preCaveTops(r)), 100).lush;
      };
      expect(gal(14, 0, 79)!.voxel).toEqual([X0 + 11, -40, Z0 + 1]);
      expect(gal(14, 0, 79)!.yaw).toBe(180);
      expect(gal(11, 0, 79)).toBeNull();
      expect(gal(16, 10, 16)).toBeNull();
    });

    test('biomeBorder stands in plain cave air on a floor face and its view crosses a border face into a biome', () => {
      const p = poses.biomeBorder!;
      expect(p).not.toBeNull();
      expect(standsOnFloor(p)).toBe(true);
      expect(biomeAt(p.voxel)).toBe(B.plain);
      expect(p.voxel).toEqual([X0 + 2, -40, Z0 + 2]);
      expect(p.yaw).toBe(90);
      // Walk the view: consecutive cave-air voxels along the yaw, one with plain and the next with a biome (a border face).
      const step: Record<number, readonly [number, number]> = { 0: [0, -1], 90: [1, 0], 180: [0, 1], 270: [-1, 0] };
      const [dx, dz] = step[p.yaw]!;
      let crossed = -1;
      for (let s = 0; s < BIOME_BORDER_VIEW && crossed < 0; s++) {
        const a: [number, number, number] = [p.voxel[0] + dx * s, p.voxel[1], p.voxel[2] + dz * s];
        const b: [number, number, number] = [a[0] + dx, a[1], a[2] + dz];
        if ((cellOfVoxel(b) & SOLID_BIT) !== 0) break;
        if (biomeAt(a) === B.plain && biomeAt(b) !== B.plain) crossed = s;
      }
      expect(crossed).toBe(7);
    });

    test('a grid without a biome, or without a cave as large as `cavern`, gives null poses', () => {
      const plain = rock(32, 32, 0, X0, Z0);
      carve(plain, tagOf(B.plain), X0 + 2, X0 + 29, -40, -35, Z0 + 2, Z0 + 29);
      const pc = caveComponents(plain, preCaveTops(plain));
      expect(caveBiomeExamples(plain, pc, 1000)).toEqual({ lush: null, dripstone: null, abyss: null, biomeBorder: null });
      // The room (4,704 voxels) is no cave at C4's 10,000 (the default).
      expect(caveBiomeExamples(g, c)).toEqual({ lush: null, dripstone: null, abyss: null, biomeBorder: null });
    });
  });
});
