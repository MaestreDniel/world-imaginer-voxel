import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { CAVE_BIOME, CAVE_BIOME_COLORS, CAVE_KIND, caveKindOf, SEA_LEVEL } from '../../src/core/constants';
import { XRAY_COLORS } from '../../src/render/xrayPalette';
import { JobCancelled, type SliceResult, type SurfaceProbeResult, type WorkerPool } from '../../src/engine/workerPool';
import { segmentPointAt, type Segment } from '../../src/metrics/crossSection';
import { genRegionInProcess } from '../../src/metrics/region';
import { createSliceRequests, sectionStatus, SECTION_MODES } from '../../src/ui/crossSection/model';
import {
  blockName, caveBiomeRgb, caveRgb, createRuleReadout, createVoxelPainter, fluidText, RULE_WAITING, ruleSuffix, sliceRgba, sliceSummary, SEA_LEVEL_Y, VOXEL_COLORS, voxelCell, voxelLegend, voxelPlots,
  voxelPosition, voxelReadout, voxelRgb, type Rgb, type RuleCell,
} from '../../src/ui/crossSection/voxels';
import { toPx } from '../../src/ui/splineEditor/model';
import { FLUID_LAVA, FLUID_WATER, LAVA_SOURCE, packFluid, WATER_SOURCE } from '../../src/world/blocks/fluid';
import { LAVA_COLOR } from '../../src/textures/flatColors';
import {
  AIR, BEDROCK, DEEPSLATE, GRASS_BLOCK, GRAVEL, PACKED_ICE, REGISTRY, SNOW_BLOCK, STONE, TERRACOTTA, CALCITE,
} from '../../src/world/blocks/index';
import { createStore } from '../../src/world/store/store';
import { SLICE_POINTS, SLICE_SAMPLES, sliceIndex } from '../../src/workers/protocol';
import { createSliceJob } from '../../src/workers/sliceJob';
import { NIBBLE_REGION, nibbleOf } from '../harness/caveNibbles';
import * as png from '../harness/png';
import { ctxFor } from '../harness/gen';
import { regionView } from '../harness/region';

const MiB = 1 << 20;

/**
 * An empty slice (air, no fluid, no cave tag) and a writer of one sample column: `fill(i, y)` gives [state, fluid] or
 * [state, fluid, cave] for y −64 … 319.
 */
function slice(columns: Record<number, (y: number) => readonly [number, number] | readonly [number, number, number]> = {}): SliceResult {
  const blocks = new Uint16Array(SLICE_SAMPLES);
  const fluid = new Uint8Array(SLICE_SAMPLES);
  const cave = new Uint8Array(SLICE_SAMPLES);
  for (const [k, f] of Object.entries(columns)) {
    for (let y = -64; y <= 319; y++) {
      const [s, b, c = 0] = f(y);
      blocks[sliceIndex(Number(k), y)] = s;
      fluid[sliceIndex(Number(k), y)] = b;
      cave[sliceIndex(Number(k), y)] = c;
    }
  }
  return { blocks, fluid, cave };
}
/** Bedrock at −64, stone up to `top`, water sources up to `water`, air above. */
const ground = (top: number, water = -Infinity) => (y: number): readonly [number, number] =>
  y === -64 ? [BEDROCK, 0] : y <= top ? [STONE, 0] : y <= water ? [AIR, WATER_SOURCE] : [AIR, 0];
const pixel = (rgba: Uint8ClampedArray, i: number, y: number): number[] => Array.from(rgba.subarray(4 * sliceIndex(i, y), 4 * sliceIndex(i, y) + 4));
const opaque = (c: readonly [number, number, number]): number[] => [...c, 255];

describe('the Voxels palette (SP3a spec §5.2)', () => {
  test('one palette: the harness PNG slices use the cut line\'s colours', () => {
    expect(png.VOXEL_COLORS).toBe(VOXEL_COLORS);
    expect(png.voxelRgb).toBe(voxelRgb);
    expect(SEA_LEVEL_Y).toBe(SEA_LEVEL);
  });
  test('air sky, stone grey, bedrock near black, an unknown state magenta; a fluid on a block keeps the block\'s colour', () => {
    expect(voxelRgb(AIR, 0, 0)).toEqual(VOXEL_COLORS.sky);
    expect(voxelRgb(STONE, 0, 0)).toEqual(VOXEL_COLORS.stone);
    expect(voxelRgb(BEDROCK, 0, 0)).toEqual(VOXEL_COLORS.bedrock);
    expect(voxelRgb(STONE, WATER_SOURCE, 3)).toEqual(VOXEL_COLORS.stone);
    expect(voxelRgb(REGISTRY.stateCount, 0, 0)).toEqual(VOXEL_COLORS.unknown);
    expect(voxelRgb(4095, 0, 0)).toEqual(VOXEL_COLORS.unknown);
    expect(voxelRgb(-1, 0, 0)).toEqual(VOXEL_COLORS.unknown);
    const [r, g, b] = VOXEL_COLORS.stone;
    expect(r === g && g === b).toBe(true);
    expect(Math.max(...VOXEL_COLORS.bedrock)).toBeLessThan(40);
  });
  test('every registry state takes its type\'s colour; the non-air types are ≥ 24 apart from each other, sky, water, lava and unknown (SP3c spec §8, SP5a spec §1.3)', () => {
    const dist = (a: Rgb, b: Rgb): number => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]);
    const colors = VOXEL_COLORS as Readonly<Record<string, Rgb>>;
    expect(REGISTRY.stateCount).toBe(85);
    expect(REGISTRY.typeCount).toBe(77);
    const named: [string, Rgb][] = [
      ['sky (air)', VOXEL_COLORS.sky], ['water', VOXEL_COLORS.water], ['lava', VOXEL_COLORS.lava], ['unknown', VOXEL_COLORS.unknown],
    ];
    for (let s = 0; s < REGISTRY.stateCount; s++) {
      const c = voxelRgb(s, 0, 0);
      expect(c, REGISTRY.stateKey(s)).not.toEqual(VOXEL_COLORS.unknown);
      if (s === AIR) continue;
      // Per type, not per state: a log's three states, a wall torch's and a ladder's four share one colour.
      expect(c, REGISTRY.stateKey(s)).toBe(colors[REGISTRY.typeName(REGISTRY.STATE_TYPE[s]!)]);
    }
    for (let t = 0; t < REGISTRY.typeCount; t++) {
      const name = REGISTRY.typeName(t);
      if (name !== 'air') named.push([name, colors[name]!]);
    }
    expect(named).toHaveLength(4 + 76);
    const close: string[] = [];
    for (let i = 0; i < named.length; i++) {
      for (let j = i + 1; j < named.length; j++) {
        const d = dist(named[i]![1], named[j]![1]);
        if (d < 24) close.push(`${named[i]![0]} / ${named[j]![0]}: ${d}`);
      }
    }
    expect(close).toEqual([]);
    // The spec's hues: grass green, whites for snow and calcite, ice blue for packed ice, grey gravel and deepslate,
    // terracotta reddish-brown.
    const [gr, gg, gb] = voxelRgb(GRASS_BLOCK, 0, 0);
    expect(gg > gr && gg > gb).toBe(true);
    for (const s of [SNOW_BLOCK, CALCITE]) expect(Math.min(...voxelRgb(s, 0, 0))).toBeGreaterThanOrEqual(200);
    const [ir, ig, ib] = voxelRgb(PACKED_ICE, 0, 0);
    expect(ib > ig && ig > ir).toBe(true);
    for (const s of [GRAVEL, DEEPSLATE]) {
      const c = voxelRgb(s, 0, 0);
      expect(Math.max(...c) - Math.min(...c)).toBeLessThanOrEqual(12);
    }
    const [tr, tg, tb] = voxelRgb(TERRACOTTA, 0, 0);
    expect(tr > tg && tg > tb).toBe(true);
  });
  test('voxelLegend: every registry state in state order, labelled by its canonical key, in its voxel colour', () => {
    const legend = voxelLegend();
    expect(legend.map((k) => k.state)).toEqual(Array.from({ length: REGISTRY.stateCount }, (_, s) => s));
    expect(legend.map((k) => k.label)).toEqual([
      'air', 'stone', 'bedrock', 'grass_block', 'dirt', 'coarse_dirt', 'podzol', 'mud', 'sand', 'red_sand', 'sandstone',
      'red_sandstone', 'gravel', 'clay', 'calcite', 'snow_block', 'packed_ice', 'deepslate', 'terracotta', 'white_terracotta',
      'orange_terracotta', 'yellow_terracotta', 'brown_terracotta', 'red_terracotta', 'light_gray_terracotta',
      // SP5a's appended types (SP5a spec §1.1): 33 states at 25 … 57.
      'oak_planks', 'oak_log[axis=y]', 'oak_log[axis=x]', 'oak_log[axis=z]', 'cobblestone', 'bricks', 'glass', 'torch',
      'wall_torch[facing=north]', 'wall_torch[facing=east]', 'wall_torch[facing=south]', 'wall_torch[facing=west]',
      'ladder[facing=north]', 'ladder[facing=east]', 'ladder[facing=south]', 'ladder[facing=west]', 'ice',
      'white_wool', 'orange_wool', 'magenta_wool', 'light_blue_wool', 'yellow_wool', 'lime_wool', 'pink_wool', 'gray_wool',
      'light_gray_wool', 'cyan_wool', 'purple_wool', 'blue_wool', 'brown_wool', 'green_wool', 'red_wool', 'black_wool',
      // SP6b's appended types (SP6b spec §4): 7 states at 58 … 64.
      'moss_block', 'dripstone_block', 'abyss_stone', 'abyss_stone_veined', 'cracked_abyss_stone', 'abyss_shale', 'abyss_ash',
      // SP7e's appended type (SP7e spec §11): state 65.
      'obsidian',
      // SP8a's appended types (SP8a spec §4.6): 5 states at 66 … 70.
      'oak_leaves', 'short_grass', 'fern', 'dandelion', 'poppy',
      // SP8b1's appended types (SP8b1 spec §4.3): 14 states at 71 … 84.
      'coal_ore', 'iron_ore', 'copper_ore', 'gold_ore', 'lapis_ore', 'diamond_ore', 'ruby_ore',
      'deepslate_coal_ore', 'deepslate_iron_ore', 'deepslate_copper_ore', 'deepslate_gold_ore', 'deepslate_lapis_ore',
      'deepslate_diamond_ore', 'deepslate_ruby_ore',
    ]);
    expect(legend).toHaveLength(85);
    for (const k of legend) expect(k.rgb).toEqual(voxelRgb(k.state, 0, 0));
    expect(legend[0]!.rgb).toEqual(VOXEL_COLORS.sky);
  });
  test('water is blue and darkens by 1/48 per block below its surface, down to 30 %', () => {
    const [r, g, b] = VOXEL_COLORS.water;
    expect(b).toBeGreaterThan(Math.max(r, g));
    expect(voxelRgb(AIR, WATER_SOURCE, 0)).toEqual(VOXEL_COLORS.water);
    expect(voxelRgb(AIR, WATER_SOURCE, -2)).toEqual(VOXEL_COLORS.water);
    expect(voxelRgb(AIR, WATER_SOURCE, 24)).toEqual([r, g, b].map((v) => Math.round(v * 0.5)));
    expect(voxelRgb(AIR, WATER_SOURCE, 34)).toEqual([r, g, b].map((v) => Math.round(v * 0.3)));
    expect(voxelRgb(AIR, WATER_SOURCE, 300)).toEqual([r, g, b].map((v) => Math.round(v * 0.3)));
  });
});

describe('still lava in the Voxels palette (SP5a spec §1.3)', () => {
  test('the Voxels palette shows lava as LAVA_COLOR', () => {
    expect(VOXEL_COLORS.lava).toBe(LAVA_COLOR);
    // Lava is never darkened by depth, and a level that is not a source draws the same.
    for (const depth of [0, 5, 40]) expect(voxelRgb(AIR, LAVA_SOURCE, depth)).toEqual(LAVA_COLOR);
    expect(voxelRgb(AIR, packFluid(FLUID_LAVA, 3), 0)).toEqual(LAVA_COLOR);
    // A slice: lava 50 … 52 over water 40 … 49 over stone; the water's depth counts from its own surface at 49.
    const rgba = sliceRgba(slice({
      3: (y) => (y >= 50 && y <= 52 ? [AIR, LAVA_SOURCE] : y >= 40 && y <= 49 ? [AIR, WATER_SOURCE] : y < 40 ? [STONE, 0] : [AIR, 0]),
    }));
    for (const y of [50, 51, 52]) expect(pixel(rgba, 3, y)).toEqual(opaque(LAVA_COLOR));
    expect(pixel(rgba, 3, 49)).toEqual(opaque(voxelRgb(AIR, WATER_SOURCE, 0)));
    expect(pixel(rgba, 3, 40)).toEqual(opaque(voxelRgb(AIR, WATER_SOURCE, 9)));
  });
});

describe('sliceRgba: one pixel per sample, row 0 at y 319', () => {
  test('colours by sample; water depth counts from the top of each run of fluid in its sample column', () => {
    const s = slice({
      0: ground(40, 63),
      // Water 100 … 90, stone 89 … 80 (an overhang), water 79 … 70: the lower run has its own surface.
      5: (y) => (y <= 100 && y >= 90) || (y <= 79 && y >= 70) ? [AIR, WATER_SOURCE] : y < 90 && y >= 80 ? [STONE, 0] : [AIR, 0],
      // A block holding water (waterlogged) is drawn as the block.
      9: (y) => y === 10 ? [STONE, WATER_SOURCE] : [AIR, 0],
      511: ground(200),
    });
    const rgba = sliceRgba(s);
    expect(rgba).toBeInstanceOf(Uint8ClampedArray);
    expect(rgba.length).toBe(4 * SLICE_SAMPLES);
    for (let k = 3; k < rgba.length; k += 4) if (rgba[k] !== 255) throw new Error(`alpha ${rgba[k]} at byte ${k}`);
    expect(pixel(rgba, 0, -64)).toEqual(opaque(VOXEL_COLORS.bedrock));
    expect(pixel(rgba, 0, 40)).toEqual(opaque(VOXEL_COLORS.stone));
    expect(pixel(rgba, 0, 63)).toEqual(opaque(voxelRgb(AIR, WATER_SOURCE, 0)));
    expect(pixel(rgba, 0, 41)).toEqual(opaque(voxelRgb(AIR, WATER_SOURCE, 22)));
    expect(pixel(rgba, 0, 64)).toEqual(opaque(VOXEL_COLORS.sky));
    expect(pixel(rgba, 0, 319)).toEqual(opaque(VOXEL_COLORS.sky));
    expect(pixel(rgba, 5, 100)).toEqual(opaque(voxelRgb(AIR, WATER_SOURCE, 0)));
    expect(pixel(rgba, 5, 90)).toEqual(opaque(voxelRgb(AIR, WATER_SOURCE, 10)));
    expect(pixel(rgba, 5, 85)).toEqual(opaque(VOXEL_COLORS.stone));
    expect(pixel(rgba, 5, 79)).toEqual(opaque(voxelRgb(AIR, WATER_SOURCE, 0)));
    expect(pixel(rgba, 5, 70)).toEqual(opaque(voxelRgb(AIR, WATER_SOURCE, 9)));
    expect(pixel(rgba, 9, 10)).toEqual(opaque(VOXEL_COLORS.stone));
    expect(pixel(rgba, 511, 200)).toEqual(opaque(VOXEL_COLORS.stone));
    expect(pixel(rgba, 511, 201)).toEqual(opaque(VOXEL_COLORS.sky));
    expect(pixel(rgba, 300, 0)).toEqual(opaque(VOXEL_COLORS.sky));
  });
  test('dry air with a cave tag is drawn in its kind\'s X-ray colour (SP6a §7.4, D13): tag 1 amber, tag 0 sky', () => {
    const hex = (h: string): number[] => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
    // Column 2: a cheese room 10 … 20 (tag 1), a worm 30 … 32 (tag 6) under stone; a flooded cave 40 … 42 (water, tag 2);
    // stone tagged 7 (a tag on a block draws the block); air above 60 untagged.
    const s = slice({
      2: (y) => (y >= 10 && y <= 20 ? [AIR, 0, CAVE_KIND.cheese] : y >= 30 && y <= 32 ? [AIR, 0, CAVE_KIND.worm]
        : y >= 40 && y <= 42 ? [AIR, WATER_SOURCE, CAVE_KIND.spaghetti3d] : y === 50 ? [STONE, 0, CAVE_KIND.ravine] : y < 60 ? [STONE, 0] : [AIR, 0]),
    });
    const rgba = sliceRgba(s);
    expect(XRAY_COLORS[CAVE_KIND.cheese]).toBe('#ffb000');
    for (const y of [10, 15, 20]) expect(pixel(rgba, 2, y)).toEqual([0xff, 0xb0, 0x00, 255]);
    expect(pixel(rgba, 2, 31)).toEqual([...hex(XRAY_COLORS[CAVE_KIND.worm]!), 255]);
    expect(pixel(rgba, 2, 41)).toEqual(opaque(voxelRgb(AIR, WATER_SOURCE, 1)));
    expect(pixel(rgba, 2, 50)).toEqual(opaque(VOXEL_COLORS.stone));
    expect(pixel(rgba, 2, 100)).toEqual(opaque(VOXEL_COLORS.sky));
    expect(pixel(rgba, 3, 15)).toEqual(opaque(VOXEL_COLORS.sky));
    for (let k = 1; k <= 9; k++) expect([...caveRgb(k)]).toEqual(hex(XRAY_COLORS[k]!));
    for (const k of [0, 10, 15, 16, 1.5]) expect(caveRgb(k)).toBe(VOXEL_COLORS.unknown);
  });

  test('a real slice across a coast equals the harness PNG colours of the same voxels (depth below worldSurfaceWG)', () => {
    // Seed '42', default profile: sea at (−2000, −2000), land at (−1963, −2000) (Task 9's columns).
    const line: Segment = { ax: -2030.5, az: -2007.25, bx: -1950.75, bz: -1990.5 };
    const ctx = ctxFor('42');
    const r = createSliceJob().run(ctx, 0, line, () => false);
    if (r === null) throw new Error('slice stopped');
    const rgba = sliceRgba(r);
    const store = createStore({ shared: false, maxBlockBytes: 32 * MiB, maxByteBytes: 16 * MiB });
    const cx0 = -128;
    const cz0 = -126;
    genRegionInProcess(store, ctx, cx0, cz0, 7, 2);
    const view = regionView(store, cx0, cz0, 7, 2);
    let water = 0, fromSurface = 0, tinted = 0;
    for (let i = 0; i < SLICE_POINTS; i++) {
      const [px, pz] = segmentPointAt(line, i);
      const x = Math.floor(px);
      const z = Math.floor(pz);
      // The depth counts from the top of the voxel's run of water (sliceRgba's rule): the harness's worldSurfaceWG − 1 − y
      // in the sea's own run, from the cave's ceiling in a flooded cave under the sea floor (SP6a) or under an overhang.
      let runTop = 0;
      let wet = false;
      for (let y = 319; y >= -64; y--) {
        const isWater = view.fluid(x, y, z) !== 0;
        if (isWater && !wet) runTop = y;
        wet = isWater;
        // Dry cave air takes its kind's colour (SP6a §7.4): the store's cave channel, which the slice carries.
        const tag = view.tag(x, y, z);
        if (r.cave[sliceIndex(i, y)] !== tag) throw new Error(`sample (${i}, ${y}) at (${x}, ${z}): cave ${r.cave[sliceIndex(i, y)]} ≠ the store's ${tag}`);
        const dryCave = tag !== 0 && view.block(x, y, z) === AIR && view.fluid(x, y, z) === 0;
        const want = dryCave ? caveRgb(caveKindOf(tag)) : png.voxelRgb(view.block(x, y, z), view.fluid(x, y, z), isWater ? runTop - y : 0);
        if (dryCave) tinted++;
        const got = pixel(rgba, i, y);
        if (got[0] !== want[0] || got[1] !== want[1] || got[2] !== want[2]) throw new Error(`sample (${i}, ${y}) at (${x}, ${z}): ${got} ≠ ${want}`);
        if (isWater) water++;
        if (isWater && runTop === view.worldSurfaceWG(x, z) - 1) fromSurface++;
      }
    }
    expect(water).toBeGreaterThan(1000);
    // Most water lies in the sea's own run, where the two depths agree.
    expect(fromSurface).toBeGreaterThan(0.9 * water);
    console.log(`MEASUREMENT: the coast slice's dry cave air drawn by kind: ${tinted} samples`);
  });
});

describe('the Voxels plot and hover (SP3a spec §5.2)', () => {
  const box = { left: 10, top: 20, width: 1024, height: 768 };
  test('voxelPlots: cells over 512 × [−64, 320); distances put point i at the centre of its pixel column', () => {
    const { cells, distance } = voxelPlots(box, 1022);
    expect(cells).toEqual({ ...box, xMin: 0, xMax: 512, yMin: -64, yMax: 320 });
    expect(toPx(distance, 0, 0).px).toBe(11);
    expect(toPx(distance, 1022, 0).px).toBeCloseTo(1033, 9);
    expect(toPx(distance, 2 * 100, 0).px).toBeCloseTo(10 + 2 * 100 + 1, 9);
    expect(toPx(cells, 0, 320).py).toBe(20);
    expect(toPx(cells, 0, -64).py).toBe(788);
  });
  test('voxelCell: the sample (i, y) under a pixel; clamped within 2 px of the plot, null further out', () => {
    const { cells } = voxelPlots(box, 100);
    expect(voxelCell(cells, 10, 20)).toEqual({ i: 0, y: 319 });
    expect(voxelCell(cells, 11.9, 21.9)).toEqual({ i: 0, y: 319 });
    expect(voxelCell(cells, 12, 22)).toEqual({ i: 1, y: 318 });
    expect(voxelCell(cells, 1033.9, 787.9)).toEqual({ i: 511, y: -64 });
    expect(voxelCell(cells, 1035, 789)).toEqual({ i: 511, y: -64 });
    expect(voxelCell(cells, 8.5, 400)).toEqual({ i: 0, y: 129 });
    expect(voxelCell(cells, 7.9, 400)).toBeNull();
    expect(voxelCell(cells, 500, 17.9)).toBeNull();
    expect(voxelCell(cells, 500, 790.1)).toBeNull();
    expect(voxelCell(cells, Number.NaN, 400)).toBeNull();
    const at63 = toPx(cells, 0, 63.5).py;
    expect(voxelCell(cells, 500, at63)?.y).toBe(63);
  });
  test('blockName: the state\'s canonical key; fluidText: type, level, source and falling', () => {
    expect([blockName(AIR), blockName(STONE), blockName(BEDROCK), blockName(4095)]).toEqual(['air', 'stone', 'bedrock', 'unknown state 4095']);
    expect(fluidText(0)).toBe('no fluid');
    expect(fluidText(WATER_SOURCE)).toBe('water, level 0 (source)');
    expect(fluidText(packFluid(FLUID_WATER, 3, true))).toBe('water, level 3, falling');
    expect(fluidText(packFluid(FLUID_LAVA, 0))).toBe('lava, level 0 (source)');
    expect(fluidText(packFluid(3, 5))).toBe('fluid 3, level 5');
  });
  test('voxelReadout: the integer (⌊xᵢ⌋, y, ⌊zᵢ⌋), the block, the fluid and the point', () => {
    const line: Segment = { ax: -3, az: 0, bx: 7, bz: 5 };
    const s = slice({ 0: ground(10, 63), 511: ground(70) });
    expect(voxelReadout(line, s, 0, 63)).toBe('(-3, 63, 0) · air · water, level 0 (source) · point 0, 0.0 blocks from A');
    expect(voxelReadout(line, s, 0, 64)).toBe('(-3, 64, 0) · air · no fluid · point 0, 0.0 blocks from A');
    expect(voxelReadout(line, s, 511, 70)).toBe('(7, 70, 5) · stone · no fluid · point 511, 11.2 blocks from A');
    // Point 1 is (−3 + 10/511, 5/511): its block is (−3, 0).
    expect(voxelReadout(line, s, 1, -64)).toBe('(-3, -64, 0) · air · no fluid · point 1, 0.0 blocks from A');
    const neg: Segment = { ax: -0.5, az: -10.5, bx: -0.5, bz: -20.5 };
    expect(voxelReadout(neg, s, 0, 0).startsWith('(-1, 0, -11) · ')).toBe(true);
  });
  test('sliceSummary: the ground top range and the water along the line', () => {
    const cols: Record<number, (y: number) => readonly [number, number]> = {};
    for (let i = 0; i < SLICE_POINTS; i++) cols[i] = i < 128 ? ground(40, 63) : ground(i < 256 ? 70 : 90);
    expect(sliceSummary(slice(cols))).toBe('ground top y 40 to 90 · water on 25.0 % of the line, up to 23 deep');
    expect(sliceSummary(slice({}))).toBe('no ground · no water');
    const dry: Record<number, (y: number) => readonly [number, number]> = {};
    for (let i = 0; i < SLICE_POINTS; i++) dry[i] = ground(-64);
    expect(sliceSummary(slice(dry))).toBe('ground top y -64 to -64 · no water');
  });
});

describe('the Voxels requests (SP3a spec §5.2: the profile\'s rules)', () => {
  test('the modes and their status lines', () => {
    expect(SECTION_MODES).toEqual(['profile', 'voxels']);
    expect(sectionStatus('none', false, true, 'voxels')).toBe('the slice follows when the preview settles');
    expect(sectionStatus('none', true, true, 'voxels')).toBe('computing…');
    expect(sectionStatus('stale', false, true, 'voxels')).toBe('stale: updates when the preview settles');
    expect(sectionStatus('none', false, false, 'voxels')).toBe('no line: press Cut line in the toolbar, then click A and B on the map');
  });

  interface SliceCall { readonly segment: Segment; resolve(v: SliceResult): void; reject(e: unknown): void }
  const harness = () => {
    const calls: SliceCall[] = [];
    const session = { state: { epoch: 7 }, inGesture: false };
    const failures: string[] = [];
    let visible = true;
    const pool: Pick<WorkerPool, 'slice'> = {
      slice: (segment) => new Promise<SliceResult>((resolve, reject) => { calls.push({ segment, resolve, reject }); }),
    };
    const r = createSliceRequests({ session, pool, visible: () => visible, changed: () => undefined, failed: (m) => { failures.push(m); } });
    return { r, calls, session, failures, show: (v: boolean) => { visible = v; } };
  };
  const flush = () => new Promise<void>((done) => { setTimeout(done, 0); });
  const LINE: Segment = { ax: 0, az: 0, bx: 100, bz: 0 };

  test('one pool.slice per session epoch and line, only when settled, on screen, outside a gesture and with a line', async () => {
    const h = harness();
    h.r.request(true);
    h.r.setLine(LINE);
    h.r.request(false);
    h.show(false);
    h.r.request(true);
    h.show(true);
    h.session.inGesture = true;
    h.r.request(true);
    expect(h.calls).toHaveLength(0);
    h.session.inGesture = false;
    h.r.request(true);
    h.r.request(true);
    expect(h.calls.map((c) => c.segment)).toEqual([LINE]);
    expect(h.r.pending).toBe(7);
    const s = slice({ 0: ground(10) });
    h.calls[0]!.resolve(s);
    await flush();
    expect([h.r.pending, h.r.shown?.epoch, h.r.shown?.value]).toEqual([null, 7, s]);
    h.r.request(true);
    expect(h.calls).toHaveLength(1);
    h.session.state = { epoch: 8 };
    h.r.request(true);
    expect(h.calls).toHaveLength(2);
  });
  test('JobCancelled keeps the last slice silently, another error reports it; a new line drops the slice', async () => {
    const h = harness();
    h.r.setLine(LINE);
    h.r.request(true);
    const s = slice();
    h.calls[0]!.resolve(s);
    await flush();
    h.session.state = { epoch: 8 };
    h.r.request(true);
    h.calls[1]!.reject(new JobCancelled());
    await flush();
    expect([h.r.shown?.value, h.r.pending, h.failures]).toEqual([s, null, []]);
    h.r.request(true);
    h.calls[2]!.reject(new Error('BAD_ARGS: B is A'));
    await flush();
    expect([h.r.shown?.value, h.failures]).toEqual([s, ['BAD_ARGS: B is A']]);
    h.r.setLine({ ...LINE, bx: 50 });
    expect([h.r.shown, h.r.pending]).toEqual([null, null]);
  });
  test('a slice superseded by a param edit or a new line is never shown, even when it settles after its successor', async () => {
    const h = harness();
    h.r.setLine(LINE);
    h.r.request(true); // call 0, epoch 7
    h.session.state = { epoch: 8 }; // a param edit while it runs
    h.r.request(true); // call 1, epoch 8
    expect(h.r.pending).toBe(8);
    const s8 = slice({ 0: ground(20) });
    h.calls[1]!.resolve(s8);
    await flush();
    expect([h.r.shown?.epoch, h.r.shown?.value, h.r.pending]).toEqual([8, s8, null]);
    // The superseded slice settles late: dropped.
    h.calls[0]!.resolve(slice({ 0: ground(10) }));
    await flush();
    expect([h.r.shown?.epoch, h.r.shown?.value]).toEqual([8, s8]);
    // Superseded before its successor settles: dropped too, and the successor stays pending.
    h.session.state = { epoch: 9 };
    h.r.request(true); // call 2
    h.session.state = { epoch: 10 };
    h.r.request(true); // call 3
    h.calls[2]!.resolve(slice({ 0: ground(30) }));
    await flush();
    expect([h.r.shown?.epoch, h.r.shown?.value, h.r.pending]).toEqual([8, s8, 10]);
    // A new line while call 3 runs: its late failure is not reported, and only the new line's slice is shown.
    const other: Segment = { ...LINE, bx: 50 };
    h.r.setLine(other);
    h.r.request(true); // call 4
    h.calls[3]!.reject(new Error('INTERNAL: boom'));
    await flush();
    expect([h.failures, h.r.shown, h.r.pending]).toEqual([[], null, 10]);
    const s10 = slice({ 0: ground(40) });
    h.calls[4]!.resolve(s10);
    await flush();
    expect([h.r.line, h.r.shown?.epoch, h.r.shown?.value, h.r.pending]).toEqual([other, 10, s10, null]);
    expect(h.calls.map((c) => c.segment)).toEqual([LINE, LINE, LINE, LINE, other]);
  });
});


describe('the Voxels hover rule id (SP3c spec §6: a surfaceProbe job, the map hover\'s pattern)', () => {
  const GRASS = ['root', 'root.rules[1]', 'root.rules[1].then', 'root.rules[1].then.rules[3]', 'root.rules[1].then.rules[3].then',
    'root.rules[1].then.rules[3].then.rules[6]', 'root.rules[1].then.rules[3].then.rules[6].then', 'root.rules[1].then.rules[3].then.rules[6].then.rules[7]'];
  const flush = () => new Promise<void>((done) => { setTimeout(done, 0); });
  interface Probe { readonly x: number; readonly y: number; readonly z: number; resolve(r: SurfaceProbeResult): void; reject(e: unknown): void }
  const harness = () => {
    const probes: Probe[] = [];
    const shown: Array<[RuleCell, string]> = [];
    const session = { epoch: 7 };
    const pool: Pick<WorkerPool, 'surfaceProbe'> = {
      surfaceProbe: (x, y, z) => new Promise<SurfaceProbeResult>((resolve, reject) => { probes.push({ x, y, z, resolve, reject }); }),
    };
    const rules = createRuleReadout(pool, () => session.epoch, (cell, suffix) => { shown.push([cell, suffix]); });
    return { rules, probes, shown, session };
  };
  const cell = (x: number, y: number, z: number, epoch = 7): RuleCell => ({ epoch, x, y, z });
  const at = (p: Probe) => [p.x, p.y, p.z];

  test('ruleSuffix: the last id of the path (the yielding leaf), or none for []', () => {
    expect(RULE_WAITING).toBe(' · rule …');
    expect(ruleSuffix([])).toBe(' · rule none');
    expect(ruleSuffix(GRASS)).toBe(' · rule root.rules[1].then.rules[3].then.rules[6].then.rules[7]');
    expect(ruleSuffix(['root', 'root.rules[2]', 'root.rules[2].then'])).toBe(' · rule root.rules[2].then');
    // A voxel the vein pass wrote (SP8b1 §4.10): the probe's path is its row alone.
    expect(ruleSuffix(['ores.iron_upper'])).toBe(' · rule ores.iron_upper');
  });
  test('voxelPosition: the readout\'s integer voxel (⌊xᵢ⌋, y, ⌊zᵢ⌋), the one the slice job samples', () => {
    const line: Segment = { ax: -3, az: 0, bx: 7, bz: 5 };
    expect(voxelPosition(line, 0, 63)).toEqual({ x: -3, y: 63, z: 0 });
    expect(voxelPosition(line, 511, 70)).toEqual({ x: 7, y: 70, z: 5 });
    expect(voxelPosition(line, 1, -64)).toEqual({ x: -3, y: -64, z: 0 });
    expect(voxelPosition({ ax: -0.5, az: -10.5, bx: -0.5, bz: -20.5 }, 0, 0)).toEqual({ x: -1, y: 0, z: -11 });
    for (const i of [0, 100, 255, 511]) {
      const [px, pz] = segmentPointAt(line, i);
      const v = voxelPosition(line, i, 12);
      expect(voxelReadout(line, slice(), i, 12).startsWith(`(${v.x}, 12, ${v.z}) · `)).toBe(true);
      expect([v.x, v.z]).toEqual([Math.floor(px), Math.floor(pz)]);
    }
  });
  test('a hovered voxel shows … at once and its rule when the probe answers; the same voxel again needs no probe', async () => {
    const h = harness();
    expect(h.rules.hover(cell(1, 70, 2))).toBe(RULE_WAITING);
    expect(h.rules.hover(cell(1, 70, 2))).toBe(RULE_WAITING);
    expect(h.probes.map(at)).toEqual([[1, 70, 2]]);
    h.probes[0]!.resolve({ state: 3, path: GRASS });
    await flush();
    expect(h.shown).toEqual([[cell(1, 70, 2), ruleSuffix(GRASS)]]);
    expect(h.rules.hover(cell(1, 70, 2))).toBe(ruleSuffix(GRASS));
    expect(h.probes).toHaveLength(1);
    expect(h.rules.hover(cell(1, 71, 2))).toBe(RULE_WAITING);
    h.probes[1]!.resolve({ state: 0, path: [] });
    await flush();
    expect(h.shown.at(-1)).toEqual([cell(1, 71, 2), ' · rule none']);
  });
  test('latest wins: one probe in flight; an answer for a cell the pointer left is dropped and only the newest cell is probed next', async () => {
    const h = harness();
    h.rules.hover(cell(1, 1, 1));
    h.rules.hover(cell(2, 2, 2));
    h.rules.hover(cell(3, 3, 3));
    expect(h.probes.map(at)).toEqual([[1, 1, 1]]);
    h.probes[0]!.resolve({ state: 1, path: [] });
    await flush();
    expect(h.shown).toEqual([]);
    expect(h.probes.map(at)).toEqual([[1, 1, 1], [3, 3, 3]]);
    h.probes[1]!.resolve({ state: 3, path: GRASS });
    await flush();
    expect(h.shown).toEqual([[cell(3, 3, 3), ruleSuffix(GRASS)]]);
    expect(h.probes).toHaveLength(2);
  });
  test('back on the cell in flight before it answers: its answer is shown and nothing more is probed', async () => {
    const h = harness();
    h.rules.hover(cell(1, 1, 1));
    h.rules.hover(cell(2, 2, 2));
    expect(h.rules.hover(cell(1, 1, 1))).toBe(RULE_WAITING);
    h.probes[0]!.resolve({ state: 3, path: GRASS });
    await flush();
    expect(h.shown).toEqual([[cell(1, 1, 1), ruleSuffix(GRASS)]]);
    expect(h.probes).toHaveLength(1);
  });
  test('off the slice (null) nothing is shown or probed; the answer in flight is dropped', async () => {
    const h = harness();
    expect(h.rules.hover(null)).toBe('');
    h.rules.hover(cell(1, 1, 1));
    h.rules.hover(cell(2, 2, 2));
    expect(h.rules.hover(null)).toBe('');
    h.probes[0]!.resolve({ state: 3, path: GRASS });
    await flush();
    expect([h.shown, h.probes.length]).toEqual([[], 1]);
  });
  test('a slice of an older session epoch (stale) gets no rule; an answer that lands after the epoch moved is dropped', async () => {
    const h = harness();
    expect(h.rules.hover(cell(1, 1, 1, 6))).toBe('');
    expect(h.probes).toHaveLength(0);
    h.rules.hover(cell(1, 1, 1));
    h.session.epoch = 8;
    h.probes[0]!.resolve({ state: 3, path: GRASS });
    await flush();
    expect(h.shown).toEqual([]);
    // Not remembered either: the slice of epoch 8 at the same voxel asks again.
    expect(h.rules.hover(cell(1, 1, 1, 8))).toBe(RULE_WAITING);
    expect(h.probes).toHaveLength(2);
  });
  test('JobCancelled at the same epoch probes again; any other error is shown as the rule and not retried', async () => {
    const h = harness();
    h.rules.hover(cell(5, 6, 7));
    h.probes[0]!.reject(new JobCancelled());
    await flush();
    expect([h.shown, h.probes.map(at)]).toEqual([[], [[5, 6, 7], [5, 6, 7]]]);
    h.probes[1]!.reject(new Error('BAD_ARGS: y 400'));
    await flush();
    expect(h.shown).toEqual([[cell(5, 6, 7), ' · rule failed: BAD_ARGS: y 400']]);
    expect(h.probes).toHaveLength(2);
    h.rules.hover(cell(1, 1, 1));
    h.session.epoch = 8;
    h.probes[2]!.reject(new JobCancelled());
    await flush();
    expect(h.probes).toHaveLength(3);
  });
  test('a cell whose probe failed keeps its failure text and is not probed again at the same epoch', async () => {
    const h = harness();
    expect(h.rules.hover(cell(5, 6, 7))).toBe(RULE_WAITING);
    h.probes[0]!.reject(new Error('INTERNAL: boom'));
    await flush();
    expect(h.shown).toEqual([[cell(5, 6, 7), ' · rule failed: INTERNAL: boom']]);
    // The pointer keeps moving inside the same voxel: the failure stays and no job is sent.
    expect(h.rules.hover(cell(5, 6, 7))).toBe(' · rule failed: INTERNAL: boom');
    expect(h.rules.hover(cell(5, 6, 7))).toBe(' · rule failed: INTERNAL: boom');
    expect(h.probes).toHaveLength(1);
    // A failure that lands after the pointer left is kept as an answer is: back on that voxel, no new job.
    h.rules.hover(cell(1, 1, 1));
    h.rules.hover(cell(2, 2, 2));
    h.probes[1]!.reject(new Error('WorkerFailed: worker 0 exited'));
    await flush();
    expect(h.probes.map(at)).toEqual([[5, 6, 7], [1, 1, 1], [2, 2, 2]]);
    expect(h.rules.hover(cell(1, 1, 1))).toBe(' · rule failed: WorkerFailed: worker 0 exited');
    expect(h.probes).toHaveLength(3);
    // A new epoch (a reconfigure) probes the failed voxel again.
    h.probes[2]!.resolve({ state: 3, path: GRASS });
    await flush();
    h.session.epoch = 8;
    expect(h.rules.hover(cell(1, 1, 1, 8))).toBe(RULE_WAITING);
    expect(h.probes.map(at)).toEqual([[5, 6, 7], [1, 1, 1], [2, 2, 2], [1, 1, 1]]);
  });
  test('dispose: a probe that answers later shows nothing and runs nothing; later hovers probe nothing (SP4c spec §1.2)', async () => {
    const { rules, probes, shown } = harness();
    rules.hover(cell(1, 2, 3));
    rules.hover(cell(4, 5, 6));
    rules.dispose();
    probes[0]!.reject(new JobCancelled());
    await flush();
    expect(rules.hover(cell(7, 8, 9))).toBe('');
    expect([probes.length, shown]).toEqual([1, []]);
  });
});

describe('the Voxels mode reads the cave kind (SP6b spec §2.1, Spec correction 15; Task 8)', () => {
  test('a column with every nibble set gives the same kind-level outputs as with them cleared: the Voxels mode\'s colours, from the slice job\'s unmasked copy, masked at the read', () => {
    // A cut across the nibble fixture's region (seed '42'), through the caverns' column (546, 25857).
    const { seed, cx0, cz0, size } = NIBBLE_REGION;
    const line: Segment = { ax: 16 * cx0 + 2.5, az: 16 * cz0 + 7.25, bx: 16 * (cx0 + size) - 2.75, bz: 16 * (cz0 + size) - 9.5 };
    const r = createSliceJob().run(ctxFor(seed), 0, line, () => false);
    if (r === null) throw new Error('slice stopped');
    // The copy carries the whole byte (the Voxels mode's biome colours need it, Task 46): the nibble on every tagged sample.
    const cave = r.cave.slice();
    let tinted = 0;
    for (let i = 0; i < SLICE_POINTS; i++) {
      const [px, pz] = segmentPointAt(line, i);
      for (let y = -64; y <= 319; y++) {
        const k = sliceIndex(i, y);
        if (cave[k] === 0) continue;
        cave[k] |= nibbleOf(Math.floor(px), Math.floor(pz));
        if (r.blocks[k] === AIR && r.fluid[k] === 0) tinted++;
      }
    }
    expect(tinted).toBeGreaterThan(0);
    expect(cave).not.toEqual(r.cave);
    const want = sliceRgba(r);
    const got = sliceRgba({ ...r, cave });
    const diff: number[] = [];
    for (let k = 0; k < SLICE_SAMPLES && diff.length < 10; k++) if (got[4 * k] !== want[4 * k] || got[4 * k + 1] !== want[4 * k + 1] || got[4 * k + 2] !== want[4 * k + 2]) diff.push(k);
    expect(diff).toEqual([]);
    expect(got).toEqual(want);
  }, 120_000); // the slice job across the fixture region: about 0.3 s alone, more under load
});

describe('the Voxels mode by cave biome (SP6b spec §9.2, D10): it follows the X-ray\'s colour mode', () => {
  const hex = (h: string): number[] => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const LUSH_CHEESE = CAVE_KIND.cheese | (CAVE_BIOME.lush << 4);
  /** Column 2: a lush cheese room 10 … 20, an abyss worm 30 … 32, a flooded lush cave 40 … 42, lush-tagged stone at 50. */
  const biomeSlice = (): SliceResult => slice({
    2: (y) => (y >= 10 && y <= 20 ? [AIR, 0, LUSH_CHEESE] : y >= 30 && y <= 32 ? [AIR, 0, CAVE_KIND.worm | (CAVE_BIOME.abyss << 4)]
      : y >= 40 && y <= 42 ? [AIR, WATER_SOURCE, LUSH_CHEESE] : y === 50 ? [STONE, 0, LUSH_CHEESE] : y < 60 ? [STONE, 0] : [AIR, 0]),
  });

  test('in biome mode a lush cave voxel is #4dff7a\'s colour, in type mode its kind\'s; water, blocks and sky alike in both', () => {
    expect(CAVE_BIOME_COLORS[CAVE_BIOME.lush]).toBe('#4dff7a');
    const s = biomeSlice();
    const byType = sliceRgba(s, 0);
    const byBiome = sliceRgba(s, 1);
    expect(sliceRgba(s)).toEqual(byType);
    for (const y of [10, 15, 20]) {
      expect(pixel(byBiome, 2, y)).toEqual([0x4d, 0xff, 0x7a, 255]);
      expect(pixel(byType, 2, y)).toEqual([...hex(XRAY_COLORS[CAVE_KIND.cheese]!), 255]);
    }
    expect(pixel(byBiome, 2, 31)).toEqual([...hex(CAVE_BIOME_COLORS[CAVE_BIOME.abyss]!), 255]);
    expect(pixel(byType, 2, 31)).toEqual([...hex(XRAY_COLORS[CAVE_KIND.worm]!), 255]);
    for (const [i, y] of [[2, 41], [2, 50], [2, 55], [2, 100], [3, 15]] as const) expect(pixel(byBiome, i, y)).toEqual(pixel(byType, i, y));
    for (let b = 0; b < 4; b++) expect([...caveBiomeRgb(b)]).toEqual(hex(CAVE_BIOME_COLORS[b]!));
    for (const b of [4, 15, -1, 1.5]) expect(caveBiomeRgb(b)).toBe(VOXEL_COLORS.unknown);
  });

  test('the painter (the Cross-section\'s canvas): pressing C with a slice shown repaints once; the same slice in the same mode never; a new slice once', () => {
    const puts: Uint8ClampedArray[] = [];
    let mode: 0 | 1 = 0;
    const painter = createVoxelPainter((rgba) => { puts.push(rgba); }, () => mode);
    const s = biomeSlice();
    expect(painter.paint(s)).toBe(true);
    expect([puts.length, painter.mode]).toEqual([1, 0]);
    expect(puts[0]).toEqual(sliceRgba(s, 0));
    // A redraw of the same slice (a resize, a session change) repaints nothing.
    expect(painter.paint(s)).toBe(false);
    expect(puts.length).toBe(1);
    // C: the mode flips, the next paint of the shown slice repaints it once, in biome mode.
    mode = 1;
    expect(painter.paint(s)).toBe(true);
    expect(painter.paint(s)).toBe(false);
    expect([puts.length, painter.mode]).toEqual([2, 1]);
    expect(puts[1]).toEqual(sliceRgba(s, 1));
    expect(pixel(puts[1]!, 2, 15)).toEqual([0x4d, 0xff, 0x7a, 255]);
    // A new slice is painted once in the mode of the moment; C back, once more.
    const t = biomeSlice();
    expect(painter.paint(t)).toBe(true);
    mode = 0;
    expect(painter.paint(t)).toBe(true);
    expect(painter.paint(t)).toBe(false);
    expect(puts.length).toBe(4);
    expect(puts[3]).toEqual(sliceRgba(t, 0));
  });

  test('the wiring: the Cross-section paints through the painter with its `xrayColorMode` dep and redraws when the mode changed; the world\'s map hands it the page\'s mode and refreshes it at every X-ray change (C\'s `changed`)', () => {
    const src = (path: string): string => readFileSync(new URL(`../../src/${path}`, import.meta.url), 'utf8');
    const section = src('ui/crossSection/section.ts');
    expect(section).toContain('xrayColorMode?(): 0 | 1;');
    expect(section).toMatch(/createVoxelPainter\(\s*\(rgba\) => canvas\.getContext\('2d'\)\?\.putImageData\(new ImageData\(rgba, SLICE_POINTS, SLICE_ROWS\), 0, 0\),\s*deps\.xrayColorMode,\s*\)/);
    expect(section).toContain('painter.paint(s);');
    expect(section).not.toContain('sliceRgba(');
    // The draw key holds the colour mode, so a refresh after C reaches the painter; `refresh` is that redraw.
    expect(section).toContain("const colors = mode === 'voxels' ? deps.xrayColorMode?.() ?? 0 : 0;");
    expect(section).toContain('drawn.colors === colors');
    expect(section).toContain('refresh: () => render(),');
    const tool = src('ui/map/mapTool.ts');
    // Task 47 (SP6b §9.3) adds the tool's three other links to the Omit and passes the mode to the Caves tab's `set`.
    expect(tool).toContain("export type MapCaves = Omit<CavesTabDeps, 'openSlice' | 'showCaveBiomes' | 'revealParameters' | 'revealBiomeParameters' | 'highlightCaveBiome'> & { xrayColorMode?(): 0 | 1 };");
    expect(tool).toContain('...(mapCaves?.xrayColorMode === undefined ? {} : { xrayColorMode: () => mapCaves.xrayColorMode!() }),');
    expect(tool).toMatch(/setXray: \(on, band, radius\) => \{\s*cavesTab\?\.set\(on, band, radius, xrayColorMode\(\)\);[^}]*section\.refresh\(\);\s*\}/);
    const page = src('ui/world/worldPage.ts');
    expect(page).toContain('xrayColorMode: () => pageXray.mode,');
    // C calls `changed` (pushXray), which reaches the map's setXray.
    expect(page).toContain('const pushXray = (): void => mapRef?.setXray(pageXray.on, pageXray.band, xrayRadiusOf(liveRd));');
    expect(page).toMatch(/case 'xrayColor':[\s\S]*?o\.changed\?\.\(\);\s*break;/);
  });

  test('on ?map (no colour-mode dep) the mode is 0: by kind', () => {
    const puts: Uint8ClampedArray[] = [];
    const painter = createVoxelPainter((rgba) => { puts.push(rgba); });
    const s = biomeSlice();
    expect(painter.paint(s)).toBe(true);
    expect(painter.paint(s)).toBe(false);
    expect([puts.length, painter.mode]).toEqual([1, 0]);
    expect(puts[0]).toEqual(sliceRgba(s, 0));
  });
});
