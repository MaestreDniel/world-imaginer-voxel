import { describe, expect, test } from 'vitest';
import type { RegenScope } from '../../src/core/ids';
import type { NoiseDef } from '../../src/core/noise/types';
import { q15 } from '../../src/core/params/canonical';
import { DEFAULTS } from '../../src/core/params/defaults';
import { applyPatch, bool, buildSchema, getPath, group, NOISE_KEYS, num, patchAt, type Issue } from '../../src/core/params/kit';
import { metaOf } from '../../src/core/params/meta';
import { PROFILE_IDS, resolveProfile } from '../../src/core/params/profiles';
import { SCHEMA, type Params } from '../../src/core/params/schema';
import { WorldSession, type SessionResult } from '../../src/engine/session';
import { paramLints } from '../../src/ui/paramPanel/lints';
import {
  amplitudeItemChange, amplitudesToggle, boolShown, boolWrite, controlTip, issueLines, modifiedMarks, modifiedText, NOISE_FIELD_DOCS, NOISE_NUMBER_FIELDS, noiseFieldControl,
  noiseFieldLock, octavesChange, PANEL_KINDS, panelTree, parseFieldText, scopeBadge, sliderPosition, sliderPositions, sliderToValue,
  valueToSlider, type ControlSpec, type SectionSpec,
} from '../../src/ui/paramPanel/model';

const sectionsOf = (s: SectionSpec): SectionSpec[] => [s, ...s.sections.flatMap(sectionsOf)];
const controlsOf = (s: SectionSpec): ControlSpec[] => sectionsOf(s).flatMap((x) => x.controls);
const parentOf = (path: string): string => (path.includes('.') ? path.slice(0, path.lastIndexOf('.')) : '');
const control = (path: string): ControlSpec => {
  const c = controlsOf(panelTree()).find((x) => x.path === path);
  if (c === undefined) throw new Error(`no control ${path}`);
  return c;
};
const sliders = (): ControlSpec[] => controlsOf(panelTree()).filter((c) => c.kind === 'number' || c.kind === 'int' || c.kind === 'noise');
const noiseAt = (path: string): NoiseDef => getPath(DEFAULTS, path) as NoiseDef;
const params = (patch: unknown): Params => {
  const r = applyPatch(SCHEMA, DEFAULTS, patch);
  if (!r.ok) throw new Error(JSON.stringify(r.issues));
  return r.value;
};

describe('panel tree', () => {
  test('one section per group and one control per leaf, under its parent, in schema order', () => {
    const root = panelTree();
    expect(root.path).toBe('');
    expect(root.label).toBe('Parameters');
    expect(root.controls).toEqual([]);
    expect(root.sections.map((s) => s.path)).toEqual(['climate', 'shape', 'rivers', 'lakes', 'biomes', 'density', 'surface', 'islands', 'caves', 'aquifer', 'springs', 'ores', 'lavaLakes']);
    const groups = SCHEMA.nodes.filter((n) => n.node.tag === 'group').map((n) => n.path);
    expect(sectionsOf(root).map((s) => s.path).sort()).toEqual([...groups].sort());
    expect(controlsOf(root).map((c) => c.path).sort()).toEqual(SCHEMA.leaves.map((l) => l.path).sort());
    const order = new Map(SCHEMA.nodes.map((n, i) => [n.path, i] as const));
    for (const s of sectionsOf(root)) {
      const node = SCHEMA.byPath.get(s.path)!;
      expect(node.tag).toBe('group');
      if (node.tag === 'group') expect([s.label, s.doc]).toEqual([node.label, node.doc]);
      for (const list of [s.controls.map((c) => c.path), s.sections.map((x) => x.path)]) {
        for (const p of list) expect(parentOf(p)).toBe(s.path);
        const idx = list.map((p) => order.get(p)!);
        expect(idx).toEqual([...idx].sort((a, b) => a - b));
      }
    }
  });

  test('SP3e spec §2.1: the Islands section, before SP6a\'s Caves, SP7a\'s Aquifer and Springs and SP8b1\'s Ores and Lava lakes, holds the schema\'s first bool leaf as a checkbox control', () => {
    const islands = panelTree().sections.at(-6)!;
    expect([islands.path, islands.label]).toEqual(['islands', 'Islands']);
    expect(islands.controls.map((c) => [c.path, c.kind])).toEqual([
      ['islands.enabled', 'bool'], ['islands.noise', 'noise'], ['islands.lo', 'number'], ['islands.hi', 'number'],
    ]);
    expect(islands.sections).toEqual([]);
    expect(boolShown(DEFAULTS, 'islands.enabled')).toBe(false);
  });

  test('SP6a spec §4 (D9): the Caves section, before SP7a\'s Aquifer and Springs, with its sub-sections in the spec\'s order and sizes first', () => {
    const caves = panelTree().sections.at(-5)!;
    expect([caves.path, caves.label, caves.controls]).toEqual(['caves', 'Caves', []]);
    // Tasks 6 and 7's sub-groups, the carvers' (Task 27) before Limits.
    expect(caves.sections.map((s) => [s.path, s.label])).toEqual([
      ['caves.cheese', 'Cheese'], ['caves.spaghetti3d', 'Spaghetti 3D'], ['caves.spaghetti2d', 'Spaghetti 2D'], ['caves.noodles', 'Noodles'],
      ['caves.pillars', 'Pillars'], ['caves.entrances', 'Entrances'], ['caves.worms', 'Worms'], ['caves.undergroundWorms', 'Underground worms'],
      ['caves.ravines', 'Ravines'], ['caves.limits', 'Limits'], ['caves.noises', 'Cave noises'], ['caves.floor', 'Floor'], ['caves.biomes', 'Cave biomes'],
    ]);
    // Each family's depth band (minY, maxY; Task 8) after its sizes.
    expect(caves.sections[0]!.controls.map((c) => c.path)).toEqual(['caves.cheese.offset', 'caves.cheese.regional', 'caves.cheese.layerAmp', 'caves.cheese.roofDepth', 'caves.cheese.minY', 'caves.cheese.maxY']);
    // The spaghetti families' sizes first, then their band scales as a sub-section.
    const s3 = caves.sections[1]!, s2 = caves.sections[2]!;
    expect(s3.controls.map((c) => c.path)).toEqual(['caves.spaghetti3d.thickness', 'caves.spaghetti3d.thicknessVar', 'caves.spaghetti3d.regional', 'caves.spaghetti3d.minY', 'caves.spaghetti3d.maxY']);
    expect(s3.sections.map((s) => [s.path, s.label, s.controls.map((c) => c.path.split('.').at(-1))])).toEqual([['caves.spaghetti3d.scales', 'Scales', ['s0', 's1', 's2', 's3']]]);
    expect(s2.controls.map((c) => c.path)).toEqual(['caves.spaghetti2d.thickness', 'caves.spaghetti2d.layerAmp', 'caves.spaghetti2d.minY', 'caves.spaghetti2d.maxY']);
    expect(s2.sections.map((s) => [s.path, s.label, s.controls.map((c) => c.path.split('.').at(-1))])).toEqual([['caves.spaghetti2d.scales', 'Scales', ['s0', 's1', 's2', 's3', 's4']]]);
    expect(caves.sections[3]!.controls.map((c) => c.path)).toEqual(['caves.noodles.thickness', 'caves.noodles.ridgeMul', 'caves.noodles.regional', 'caves.noodles.threshold', 'caves.noodles.minY', 'caves.noodles.maxY']);
    expect(caves.sections[5]!.controls.map((c) => c.path)).toEqual(['caves.entrances.offset', 'caves.entrances.threshold', 'caves.entrances.minY', 'caves.entrances.maxY']);
    // The worms' sizes first, then their chances, rooms and starts, the drift constants as a sub-section (Task 27).
    const worms = caves.sections[6]!;
    expect(worms.controls.map((c) => c.path.split('.').at(-1))).toEqual([
      'chance', 'length', 'lengthVar', 'radiusMin', 'radiusMax', 'vRatioMin', 'vRatioMax', 'floorMin', 'floorMax', 'branchChance',
      'roomChance', 'roomYScaleMin', 'roomYScaleMax', 'startYMin', 'startYMax',
    ]);
    expect(worms.sections.map((s) => [s.path, s.label, s.controls.length])).toEqual([['caves.worms.shape', 'Shape', 7]]);
    expect(caves.sections[7]!.controls.map((c) => c.path.split('.').at(-1))).toEqual(['chance', 'startYMin', 'startYMax', 'maxY']);
    expect(caves.sections[8]!.controls.length).toBe(10);
    expect(caves.sections[9]!.controls.map((c) => c.path)).toEqual(['caves.limits.surfaceDepth', 'caves.limits.waterDepth', 'caves.limits.bandSpan', 'caves.limits.capTop']);
    // SP6b spec §6.1 (Task 17; Spec correction 12, ruling P18; Task 19): the Caves section ends Cave noises (the floor
    // noise last), Floor (Floor y, Floor relief, Floor softness), Cave biomes; Cave biomes shows its four leaves first (a
    // section's own controls precede its sub-sections), then Lush, Dripstone, Abyss and Noises.
    expect(caves.sections.at(-3)!.controls.at(-1)!.path).toBe('caves.noises.floor');
    const floor = caves.sections.at(-2)!;
    expect(floor.controls.map((c) => [c.path, c.label])).toEqual([['caves.floor.y', 'Floor y'], ['caves.floor.amp', 'Floor relief'], ['caves.floor.span', 'Floor softness']]);
    expect(floor.sections).toEqual([]);
    const biomes = caves.sections.at(-1)!;
    expect(biomes.controls.map((c) => c.path)).toEqual(['caves.biomes.depthScale', 'caves.biomes.borderWarp', 'caves.biomes.depthWarp', 'caves.biomes.edgeJitter']);
    expect(biomes.sections.map((s) => [s.path, s.label, s.controls.map((c) => c.path.split('.').at(-1))])).toEqual([
      ['caves.biomes.lush', 'Lush', ['hMin', 'depthMin', 'depthMax']],
      ['caves.biomes.dripstone', 'Dripstone', ['cMin', 'depthMin', 'depthMax']],
      ['caves.biomes.abyss', 'Abyss', ['eMax', 'cMin', 'depthMin']],
      ['caves.biomes.noises', 'Noises', ['border', 'depth']],
    ]);
    for (const c of controlsOf(caves)) expect([c.path, c.scope]).toEqual([c.path, 'terrain']);
    // Every caves.* control's badge reads Terrain (the terrain stage reads `caves`, SP6a spec §4).
    for (const c of controlsOf(caves)) expect([c.path, scopeBadge(c.scope).label]).toEqual([c.path, 'Terrain']);
  });

  test('SP7a spec §1.9, §3.5 (Task 30): the root goes on Caves, Aquifer, Springs; Aquifer\'s own leaves, then Thresholds and Noises; Springs\' Water, Island edges, Lava', () => {
    const root = panelTree();
    expect(root.sections.slice(-5).map((s) => [s.path, s.label])).toEqual([['caves', 'Caves'], ['aquifer', 'Aquifer'], ['springs', 'Springs'], ['ores', 'Ores'], ['lavaLakes', 'Lava lakes']]);
    const aquifer = root.sections.at(-4)!;
    expect(aquifer.controls.map((c) => [c.path, c.kind])).toEqual([
      ['aquifer.enabled', 'bool'], ['aquifer.surfaceBand', 'int'], ['aquifer.lavaMaxLevel', 'int'], ['aquifer.lavaThreshold', 'number'],
      ['aquifer.lavaLevel', 'int'], ['aquifer.barrierBand', 'number'], ['aquifer.abyssMargin', 'number'],
    ]);
    expect(aquifer.sections.map((s) => [s.path, s.label, s.controls.map((c) => c.path.split('.').at(-1)), s.sections])).toEqual([
      ['aquifer.thresholds', 'Thresholds', ['fullInland', 'fullOcean', 'partialInland', 'partialOcean'], []],
      ['aquifer.noises', 'Noises', ['floodedness', 'spread', 'lava', 'barrier'], []],
    ]);
    const springs = root.sections.at(-3)!;
    expect(springs.controls).toEqual([]);
    // No springs.water.minY nor springs.island.minFall (Tasks 19-20's Spec corrections, rulings R17, R18).
    expect(springs.sections.map((s) => [s.path, s.label, s.controls.map((c) => c.path.split('.').at(-1)), s.sections])).toEqual([
      ['springs.water', 'Water', ['tries', 'minFall'], []],
      ['springs.island', 'Island edges', ['tries'], []],
      ['springs.lava', 'Lava', ['tries', 'minFall'], []],
    ]);
    // Every aquifer.* and springs.* control's badge reads Terrain (D21: a change re-runs T).
    for (const c of [...controlsOf(aquifer), ...controlsOf(springs)]) expect([c.path, scopeBadge(c.scope).label]).toEqual([c.path, 'Terrain']);
  });

  test("a section's own controls come before its sub-sections (climate: the fields, then Warps)", () => {
    const climate = panelTree().sections[0]!;
    expect(climate.controls.map((c) => c.path)).toEqual([
      'climate.scaleMul', 'climate.C', 'climate.E', 'climate.W', 'climate.T', 'climate.H', 'climate.R',
    ]);
    expect(climate.sections.map((s) => s.path)).toEqual(['climate.warp']);
    expect(climate.sections[0]!.sections.map((s) => s.path)).toEqual(['climate.warp.shift', 'climate.warp.C', 'climate.warp.R']);
    expect(climate.sections[0]!.sections[0]!.controls.map((c) => c.path)).toEqual(['climate.warp.shift.amplitude', 'climate.warp.shift.noise']);
  });

  test('controls carry the leaf metadata; a noise control has the wavelength range, step 1 and its dims', () => {
    for (const { path, meta } of SCHEMA.leaves) {
      const c = control(path);
      expect([c.kind, c.label, c.doc, c.unit, c.scope, c.stage, c.min, c.max])
        .toEqual([meta.kind, meta.label, meta.doc, meta.unit, meta.scope, meta.stage, meta.min, meta.max]);
      expect(c.step).toBe(meta.kind === 'noise' ? 1 : meta.step);
      expect(c.dims).toBe(meta.dims);
    }
    expect(control('climate.C')).toMatchObject({ kind: 'noise', min: 64, max: 20000, step: 1, dims: 2, scale: 'log' });
    expect(control('rivers.widthNoise')).toMatchObject({ kind: 'noise', min: 16, max: 8192, step: 1, dims: 2, scale: 'log' });
  });

  test('scale: log when min > 0 and max / min ≥ 20, and for every noise wavelength; linear otherwise', () => {
    const log = controlsOf(panelTree()).filter((c) => c.scale === 'log').map((c) => c.path);
    expect(log.sort()).toEqual([
      // The aquifer's barrier band, 1 … 64, and its four noises (SP7a Task 13).
      'aquifer.barrierBand', 'aquifer.noises.barrier', 'aquifer.noises.floodedness', 'aquifer.noises.lava', 'aquifer.noises.spread',
      // The cave-biome noises (SP6b Task 17).
      'caves.biomes.noises.border', 'caves.biomes.noises.depth',
      // The floor's softness, 1 … 32 blocks (SP6b Task 19).
      'caves.floor.span',
      // The band span, 1 … 32 blocks (SP6a Task 8).
      'caves.limits.bandSpan',
      'caves.noises.cheese', 'caves.noises.cheeseRegional', 'caves.noises.entrance', 'caves.noises.entranceA', 'caves.noises.entranceB',
      // The floor noise (SP6b Task 19).
      'caves.noises.floor',
      'caves.noises.layer', 'caves.noises.noodleRidgeA', 'caves.noises.noodleRidgeB', 'caves.noises.noodleThickness', 'caves.noises.noodleToggle',
      'caves.noises.pillar', 'caves.noises.pillarRare', 'caves.noises.pillarThickness', 'caves.noises.roughness', 'caves.noises.roughnessMod',
      'caves.noises.spag2d', 'caves.noises.spag2dElevation', 'caves.noises.spag2dRarity', 'caves.noises.spag2dThickness', 'caves.noises.spag3dA',
      'caves.noises.spag3dB', 'caves.noises.spag3dRarity', 'caves.noises.spag3dThickness', 'caves.noises.spagRegional',
      // The spaghetti band scales, 1/16 … 16 (SP6a Task 7).
      'caves.spaghetti2d.scales.s0', 'caves.spaghetti2d.scales.s1', 'caves.spaghetti2d.scales.s2', 'caves.spaghetti2d.scales.s3', 'caves.spaghetti2d.scales.s4',
      'caves.spaghetti3d.scales.s0', 'caves.spaghetti3d.scales.s1', 'caves.spaghetti3d.scales.s2', 'caves.spaghetti3d.scales.s3',
      // The worms' radius and height factors, 0.1 … 2 and 0.1 … 3 (SP6a Task 27).
      'caves.worms.radiusMax', 'caves.worms.radiusMin', 'caves.worms.vRatioMax', 'caves.worms.vRatioMin',
      'climate.C', 'climate.E', 'climate.H', 'climate.R', 'climate.T', 'climate.W', 'climate.scaleMul',
      'climate.warp.C.noise', 'climate.warp.R.noise', 'climate.warp.shift.noise',
      'density.noises.detail', 'density.noises.islands', 'density.noises.jag', 'density.noises.overhang',
      'islands.noise',
      'lakes.cell', 'lakes.depthMin', 'lakes.radius', 'lakes.rimNoise', 'lakes.rimWidth', 'lakes.warpNoise',
      'rivers.widthMin', 'rivers.widthNoise',
      // The springs' least fall, 2 … 64 (SP7a Task 19).
      'springs.water.minFall',
      'surface.noises.bandOffset', 'surface.noises.cavePatch', 'surface.noises.depth', 'surface.noises.patch', 'surface.noises.strataOffset',
    ]);
    // ratio 15 (ringFrac 0.1 … 1.5), min 0 (zoomJitter, the detail amplitudes, the surface knobs), negative min (coastFadeLo, the surface heights), splines and the table stay linear
    for (const p of ['lakes.ringFrac', 'biomes.zoomJitter', 'density.detailAmpLo', 'density.detailAmpHi', 'rivers.coastFadeLo', 'rivers.valleyFloor', 'shape.offset', 'biomes.table',
      'surface.depthMul', 'surface.snowline', 'surface.lapse', 'surface.lapseBase', 'surface.cliffSteep', 'surface.cliffMinY', 'surface.patchThreshold']) {
      expect(control(p).scale).toBe('linear');
    }
  });
});

describe('slider mapping', () => {
  test('the ends of every slider are the range ends', () => {
    for (const c of sliders()) {
      expect(sliderToValue(c, 0)).toBe(c.min);
      expect(sliderToValue(c, 1)).toBe(c.max);
      expect(valueToSlider(c, c.min!)).toBe(0);
      expect(valueToSlider(c, c.max!)).toBe(1);
    }
  });

  test('log mapping (scaleMul 0.25 … 16) and linear mapping (coastFadeLo −1 … 1)', () => {
    const s = control('climate.scaleMul');
    expect(sliderToValue(s, 0.5)).toBe(2);
    expect(valueToSlider(s, 2)).toBeCloseTo(0.5, 12);
    expect(valueToSlider(s, 1)).toBeCloseTo(1 / 3, 12);
    expect(valueToSlider(s, 4)).toBeCloseTo(2 / 3, 12);
    const f = control('rivers.coastFadeLo');
    expect(sliderToValue(f, 0.5)).toBe(0);
    expect(sliderToValue(f, 0.25)).toBe(-0.5);
    expect(valueToSlider(f, -0.12)).toBeCloseTo(0.44, 12);
  });

  test('slider values stay in range, on the step grid, q15-stable, and map back to themselves', () => {
    for (const c of sliders()) {
      for (let k = 0; k <= 97; k++) {
        const v = sliderToValue(c, k / 97);
        expect(v).toBeGreaterThanOrEqual(c.min!);
        expect(v).toBeLessThanOrEqual(c.max!);
        expect(q15(v)).toBe(v);
        const n = (v - c.min!) / c.step!;
        expect(Math.abs(n - Math.round(n))).toBeLessThan(1e-6);
        expect(sliderToValue(c, valueToSlider(c, v))).toBe(v);
      }
    }
  });

  test('t and v outside the range clamp; NaN maps to the start', () => {
    const c = control('lakes.radius');
    expect(sliderToValue(c, -3)).toBe(8);
    expect(sliderToValue(c, 7)).toBe(1024);
    expect(sliderToValue(c, Number.NaN)).toBe(8);
    expect(valueToSlider(c, 1)).toBe(0);
    expect(valueToSlider(c, 5000)).toBe(1);
    expect(valueToSlider(c, Number.NaN)).toBe(0);
    expect(valueToSlider(control('climate.scaleMul'), 0)).toBe(0);
  });

  test('an int control rounds; a control without a step is not snapped', () => {
    const base = control('rivers.valleyFloor');
    const i: ControlSpec = { path: 'x', kind: 'int', label: 'x', doc: '', min: 1, max: 16, scale: 'linear', scope: 'terrain' };
    expect(sliderToValue(i, 0.5)).toBe(9);
    expect(sliderToValue(i, 0.35)).toBe(6);
    const free: ControlSpec = { ...base, step: undefined };
    expect(sliderToValue(free, 0.5)).toBe(95.5);
    expect(sliderToValue(base, 0.5)).toBe(96);
  });

  test('controls without a slider throw', () => {
    expect(() => sliderToValue(control('shape.offset'), 0.5)).toThrow(/no slider/);
    expect(() => valueToSlider(control('biomes.table'), 0)).toThrow(/no slider/);
  });
});

describe('scope badges and tooltips', () => {
  test('every scope has a badge; Climate and Terrain use the spec text', () => {
    const scopes: RegenScope[] = ['live', 'remesh', 'decorate', 'terrain', 'climate'];
    expect(scopes.map((s) => scopeBadge(s).label)).toEqual(['Live', 'Remesh', 'Decorate', 'Terrain', 'Climate']);
    for (const s of scopes) expect(scopeBadge(s).tip.length).toBeGreaterThan(0);
    expect(scopeBadge('climate').tip).toBe('recomputes everything');
    expect(scopeBadge('terrain').tip).toBe('recomputes shape and biomes, keeps raw climate');
  });

  test("today's panel shows only Climate and Terrain badges", () => {
    expect([...new Set(controlsOf(panelTree()).map((c) => scopeBadge(c.scope).label))].sort()).toEqual(['Climate', 'Terrain']);
  });

  test('the tooltip holds the doc, the range with its unit, and the path', () => {
    expect(controlTip(control('rivers.widthMin'))).toBe('Channel width where the width noise is lowest.\nRange: 1 … 64 blocks\nPath: rivers.widthMin');
    expect(controlTip(control('climate.scaleMul'))).toBe(
      'Zooms every climate wavelength, warp wavelength and warp amplitude (large_biomes = 4).\nRange: 0.25 … 16\nPath: climate.scaleMul',
    );
    expect(controlTip(control('climate.C'))).toBe('Ocean ↔ inland.\nWavelength: 64 … 20000 blocks\nPath: climate.C');
    expect(controlTip(control('biomes.table'))).toBe(
      'Climate box, sign(W) filter and tie-break priority of every box-picked surface biome.\nPath: biomes.table',
    );
  });
});

describe('noise sub-block', () => {
  test('switching amplitudes to a list writes q15(persistence^i); switching back writes null', () => {
    const c = noiseAt('climate.C');
    expect(c.amplitudes).toBeNull();
    const list = amplitudesToggle(c, true);
    expect(list).toEqual({ amplitudes: [1, 0.5, 0.25, 0.125, 0.0625, 0.03125] });
    expect(amplitudesToggle({ ...c, amplitudes: list.amplitudes! }, false)).toEqual({ amplitudes: null });
    expect(amplitudesToggle({ ...c, persistence: 0.3, octaves: 3 }, true)).toEqual({ amplitudes: [1, 0.3, 0.09] });
  });

  test('items below 1e-6 are written as 0', () => {
    const d = { ...noiseAt('lakes.rimNoise'), persistence: 0.05, octaves: 16 };
    expect(amplitudesToggle(d, true)).toEqual({
      amplitudes: [1, 0.05, 0.0025, 0.000125, 0.00000625, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    });
  });

  test('the toggle keeps every noise leaf valid at the extreme persistence and octaves', () => {
    for (const { path, leaf } of SCHEMA.leaves) {
      if (leaf.kind !== 'noise') continue;
      for (const persistence of [0.05, 0.1, 0.5, 0.97, 1]) {
        for (const octaves of [1, 7, 16]) {
          // From no list (SP6a's entrance noise has a default list, which a toggle on keeps).
          const d: NoiseDef = { ...noiseAt(path), persistence, octaves, amplitudes: null };
          const patch = { persistence, octaves, ...amplitudesToggle(d, true) };
          for (const a of patch.amplitudes!) expect(a === 0 || Math.abs(a) >= 1e-6).toBe(true);
          expect(applyPatch(SCHEMA, DEFAULTS, patchAt(path, patch)).ok).toBe(true);
        }
      }
    }
  });

  test('a toggle to the current state changes nothing', () => {
    const c = noiseAt('climate.C');
    expect(amplitudesToggle(c, false)).toEqual({});
    expect(amplitudesToggle({ ...c, amplitudes: [1, 0, 0, 0, 0, 0] }, true)).toEqual({});
  });

  test('an octaves change resizes an active list in the same patch: truncated, or extended with 0', () => {
    const d: NoiseDef = { ...noiseAt('climate.E'), octaves: 3, amplitudes: [1, 0.5, 0.25] };
    expect(octavesChange(d, 2)).toEqual({ octaves: 2, amplitudes: [1, 0.5] });
    expect(octavesChange(d, 5)).toEqual({ octaves: 5, amplitudes: [1, 0.5, 0.25, 0, 0] });
    expect(octavesChange(d, 3)).toEqual({ octaves: 3, amplitudes: [1, 0.5, 0.25] });
    expect(d.amplitudes).toEqual([1, 0.5, 0.25]);
    const r = applyPatch(SCHEMA, DEFAULTS, patchAt('climate.E', { ...d, ...octavesChange(d, 5) }));
    expect(r.ok).toBe(true);
  });

  test('without a list, or with an octaves value the validator refuses, only octaves is written', () => {
    const e = noiseAt('climate.E');
    expect(octavesChange(e, 9)).toEqual({ octaves: 9 });
    const d: NoiseDef = { ...e, octaves: 3, amplitudes: [1, 0.5, 0.25] };
    for (const bad of [0, 17, 2.5, Number.NaN]) expect(octavesChange(d, bad)).toEqual({ octaves: bad });
  });

  test('fields a rule fixes are locked with the reason', () => {
    const c = control('climate.C');
    const def = noiseAt('climate.C');
    expect(def).toMatchObject({ remap: 'uniform', double: true });
    expect(noiseFieldLock(c, def, 'yScale')).toBe('a 2D noise has yScale 1');
    expect(noiseFieldLock(c, def, 'double')).toBe("remap 'uniform' needs double: true");
    expect(noiseFieldLock(c, def, 'remap')).toBeNull();
    const rim = control('lakes.rimNoise');
    const rimDef = noiseAt('lakes.rimNoise');
    expect(rimDef).toMatchObject({ remap: 'none', double: true });
    expect(noiseFieldLock(rim, rimDef, 'double')).toBeNull();
    expect(noiseFieldLock(rim, rimDef, 'remap')).toBeNull();
    expect(noiseFieldLock(rim, { ...rimDef, double: false }, 'remap')).toBe("remap 'uniform' needs double: true");
    const rim3: ControlSpec = { ...rim, dims: 3 };
    expect(noiseFieldLock(rim3, rimDef, 'yScale')).toBeNull();
    expect(noiseFieldLock(rim3, rimDef, 'remap')).toBe("remap 'uniform' is for 2D noises");
    for (const f of ['wavelength', 'octaves', 'persistence', 'lacunarity', 'amplitudes', 'clampSigma'] as const) {
      expect(noiseFieldLock(c, def, f)).toBeNull();
    }
  });
});

describe('density noises (SP3b spec §1.1)', () => {
  test('the remap of a density noise is locked at \'none\', 2D jag included: the schema refuses \'uniform\'', () => {
    for (const path of ['density.noises.jag', 'density.noises.overhang', 'density.noises.detail']) {
      const c = control(path);
      expect(c.remapNone, path).toBe(true);
      expect(noiseFieldLock(c, noiseAt(path), 'remap'), path).toBe("a density noise keeps remap 'none'");
    }
    // The other noises are unchanged: the 2D jag would otherwise offer 'uniform' (double is true).
    expect(control('lakes.rimNoise').remapNone).toBeUndefined();
    expect(noiseFieldLock(control('density.noises.jag'), noiseAt('density.noises.jag'), 'double')).toBeNull();
  });
});

describe('cross-field lints', () => {
  test('the defaults have no lint', () => {
    expect(paramLints(DEFAULTS)).toEqual([]);
  });

  test('each inverted or equal pair gives one warning naming both leaves', () => {
    expect(paramLints(params({ rivers: { coastFadeLo: 0.1, coastFadeHi: -0.1 } }))).toEqual([{
      paths: ['rivers.coastFadeLo', 'rivers.coastFadeHi'],
      message: 'Coast fade start (0.1) should be below Coast fade end (-0.1): valleys switch on as a step instead of fading in from the coast.',
    }]);
    expect(paramLints(params({ rivers: { altFadeLo: 150, altFadeHi: 150 } }))).toEqual([{
      paths: ['rivers.altFadeLo', 'rivers.altFadeHi'],
      message: 'Gorge start (150) should be below Gorge end (150): channels turn into dry gorges as a step instead of fading.',
    }]);
    expect(paramLints(params({ lakes: { offsetMin: 210 } }))).toEqual([{
      paths: ['lakes.offsetMin', 'lakes.offsetMax'],
      message: 'Lowest centre (210) should be below Highest centre (200): lakes (almost) never form.',
    }]);
  });

  test('several lints come in a fixed order; a fixed pair clears its lint', () => {
    const all = params({ rivers: { coastFadeLo: 0.5, altFadeHi: 64 }, lakes: { offsetMax: 0 } });
    expect(paramLints(all).map((l) => l.paths[0])).toEqual(['rivers.coastFadeLo', 'rivers.altFadeLo', 'lakes.offsetMin']);
    expect(paramLints(params({ rivers: { coastFadeLo: 0.5, coastFadeHi: 0.6 } }))).toEqual([]);
  });
});

/**
 * SP6a spec §4's caves pairs, in the schema's order: every family's depth band, then every carver's drawn range; then
 * SP6b's (its spec §6.1, Task 17): lush's and dripstone's depth range.
 */
const INVERTED = 'the range is inverted: the family narrows across it';
const EMPTY = 'the range is empty';
const NEVER_OCCURS = 'the biome never occurs';
const CAVE_PAIRS: ReadonlyArray<readonly [lo: string, hi: string, effect: string]> = [
  ...['cheese', 'spaghetti3d', 'spaghetti2d', 'noodles', 'entrances'].map((f) => [`caves.${f}.minY`, `caves.${f}.maxY`, INVERTED] as const),
  ...['radius', 'vRatio', 'floor', 'roomYScale', 'startY'].map((l) => [`caves.worms.${l}Min`, `caves.worms.${l}Max`, EMPTY] as const),
  ['caves.undergroundWorms.startYMin', 'caves.undergroundWorms.startYMax', EMPTY],
  ...['length', 'startY'].map((l) => [`caves.ravines.${l}Min`, `caves.ravines.${l}Max`, EMPTY] as const),
  ...['lush', 'dripstone'].map((b) => [`caves.biomes.${b}.depthMin`, `caves.biomes.${b}.depthMax`, NEVER_OCCURS] as const),
];
/** A patch setting the leaf at `path` to `v`. */
const at = (path: string, v: unknown): unknown => patchAt(path, v);
/** Two patches deep-merged (the second's leaves win). */
const mergePatch = (a: unknown, b: unknown): unknown => {
  if (typeof a !== 'object' || a === null || typeof b !== 'object' || b === null) return b;
  const out: Record<string, unknown> = { ...(a as Record<string, unknown>) };
  for (const [k, v] of Object.entries(b as Record<string, unknown>)) out[k] = k in out ? mergePatch(out[k], v) : v;
  return out;
};

describe('cross-field lints of the caves (SP6a spec §4, D8)', () => {
  test('the pairs are every minY/maxY and every *Min/*Max sibling pair under caves.* in the schema', () => {
    const paths = new Set(SCHEMA.leaves.map((l) => l.meta.path).filter((p) => p.startsWith('caves.')));
    const pairs: string[] = [];
    for (const p of paths) {
      if (p.endsWith('.minY') && paths.has(`${p.slice(0, -4)}maxY`)) pairs.push(p);
      else if (/[a-zA-Z]Min$/.test(p) && paths.has(`${p.slice(0, -3)}Max`)) pairs.push(p);
    }
    expect(pairs.sort()).toEqual(CAVE_PAIRS.map(([lo]) => lo).sort());
    expect(CAVE_PAIRS).toHaveLength(15);
  });

  test.each(CAVE_PAIRS)('%s ≥ %s gives one lint, "%s"; one below clears it', (lo, hi, effect) => {
    const b = getPath(DEFAULTS, hi) as number;
    expect(getPath(DEFAULTS, lo) as number).toBeLessThan(b);
    expect(paramLints(params(at(lo, b)))).toEqual([{
      paths: [lo, hi], message: `${metaOf(lo)!.label} (${b}) should be below ${metaOf(hi)!.label} (${b}): ${effect}.`,
    }]);
    const below = metaOf(lo)!.kind === 'int' ? b - 1 : b - 0.05;
    expect(paramLints(params(at(lo, below)))).toEqual([]);
  });

  test('the messages name the leaves and the effect', () => {
    expect(paramLints(params({ caves: { cheese: { minY: 100, maxY: 50 } } }))).toEqual([{
      paths: ['caves.cheese.minY', 'caves.cheese.maxY'],
      message: 'Lowest y (100) should be below Highest y (50): the range is inverted: the family narrows across it.',
    }]);
    expect(paramLints(params({ caves: { ravines: { lengthMin: 120 } } }))).toEqual([{
      paths: ['caves.ravines.lengthMin', 'caves.ravines.lengthMax'],
      message: 'Shortest (120) should be below Longest (112): the range is empty.',
    }]);
    // SP6b spec §6.1: lush's depthMin 0.9 with its depthMax 0.9.
    expect(paramLints(params({ caves: { biomes: { lush: { depthMin: 0.9 } } } }))).toEqual([{
      paths: ['caves.biomes.lush.depthMin', 'caves.biomes.lush.depthMax'],
      message: 'Shallowest depth (0.9) should be below Deepest depth (0.9): the biome never occurs.',
    }]);
  });

  test('worms.lengthVar ≥ worms.length warns that some worms are 1 step long; below it, nothing', () => {
    expect(paramLints(params({ caves: { worms: { length: 64, lengthVar: 64 } } }))).toEqual([{
      paths: ['caves.worms.lengthVar', 'caves.worms.length'],
      message: 'Length variation (64) should be below Length (64): some worms are 1 step long.',
    }]);
    expect(paramLints(params({ caves: { worms: { length: 40, lengthVar: 64 } } })).map((l) => l.paths)).toEqual([['caves.worms.lengthVar', 'caves.worms.length']]);
    expect(paramLints(params({ caves: { worms: { length: 64, lengthVar: 63 } } }))).toEqual([]);
  });

  test('islands.enabled on with capTop above 180 warns (D8): default + islands on fires, floating_islands (capTop 180) does not', () => {
    const lint = {
      paths: ['islands.enabled', 'caves.limits.capTop'],
      message: 'Islands are on with Cap top (344) above 180: caves may detach runs above y 180; the island rules then treat them as islands.',
    };
    expect(paramLints(params({ islands: { enabled: true } }))).toEqual([lint]);
    expect(paramLints(params({ islands: { enabled: true }, caves: { limits: { capTop: 181 } } })).map((l) => l.paths)).toEqual([lint.paths]);
    expect(paramLints(params({ islands: { enabled: true }, caves: { limits: { capTop: 180 } } }))).toEqual([]);
    expect(paramLints(params({ caves: { limits: { capTop: 344 } } }))).toEqual([]);
    const floating = resolveProfile('floating_islands');
    expect([floating.islands.enabled, floating.caves.limits.capTop]).toEqual([true, 180]);
    expect(paramLints(floating)).toEqual([]);
    // floating_islands with the islands switched off and the cap lifted: no island rules, no lint.
    const off = applyPatch(SCHEMA, floating, { islands: { enabled: false }, caves: { limits: { capTop: 344 } } });
    if (!off.ok) throw new Error(JSON.stringify(off.issues));
    expect(paramLints(off.value)).toEqual([]);
  });

  test('max(detailAmpLo, detailAmpHi) × the detail noise\'s clampSigma ≥ 16 warns (Task 52, determinism-1); below 16, nothing', () => {
    const detail = (lo: number, hi: number, clampSigma: number) =>
      paramLints(params({ density: { detailAmpLo: lo, detailAmpHi: hi, noises: { detail: { clampSigma } } } }));
    const lint = (leaf: string, amp: number, clampSigma: number, reach: number) => ({
      paths: ['density.detailAmpLo', 'density.detailAmpHi', 'density.noises.detail'],
      message: `${metaOf(leaf)!.label} (${amp}) × Detail noise's clampSigma (${clampSigma}) lets |detail| reach ${reach} blocks, `
        + 'but detail is dropped where T ≥ 16, so the air it opens just short of T = 16 ends in a flat cut there (from 8, rock it raises 8 or more blocks above the surface is not carved).',
    });
    // The defaults: 1.5 × 3 = 4.5.
    expect([DEFAULTS.density.detailAmpLo, DEFAULTS.density.detailAmpHi, noiseAt('density.noises.detail').clampSigma]).toEqual([0.6, 1.5, 3]);
    expect(detail(0.6, 4, 4)).toEqual([lint('density.detailAmpHi', 4, 4, 16)]);
    expect(detail(0.6, 3.95, 4)).toEqual([]);
    expect(detail(8, 1.5, 2)).toEqual([lint('density.detailAmpLo', 8, 2, 16)]);
    expect(detail(7.95, 1.5, 2)).toEqual([]);
    // At the default clampSigma 3: 5.35 × 3 = 16.05 fires, 5.3 × 3 = 15.9 does not.
    expect(detail(0.6, 5.35, 3)).toEqual([lint('density.detailAmpHi', 5.35, 3, 16.05)]);
    expect(detail(0.6, 5.3, 3)).toEqual([]);
    expect(detail(8, 8, 8)).toEqual([lint('density.detailAmpHi', 8, 8, 64)]);
  });

  test('no built-in profile has a lint', () => {
    for (const id of PROFILE_IDS) expect([id, paramLints(resolveProfile(id))]).toEqual([id, []]);
  });

  test('the caves lints come after the earlier pairs, in a fixed order: the bands, the carvers\' ranges, lengthVar, the island cap, the detail reach', () => {
    let patch: unknown = { lakes: { offsetMin: 210 }, islands: { enabled: true }, caves: { worms: { lengthVar: 64, length: 64 } }, density: { detailAmpHi: 8 } };
    for (const [lo, hi] of CAVE_PAIRS) patch = mergePatch(patch, at(lo, getPath(DEFAULTS, hi)));
    expect(paramLints(params(patch)).map((l) => l.paths[0])).toEqual([
      'lakes.offsetMin', ...CAVE_PAIRS.map(([lo]) => lo), 'caves.worms.lengthVar', 'islands.enabled', 'density.detailAmpLo',
    ]);
  });
});

describe('panel controls (Task 17): kinds, slider positions, typed values, issues', () => {
  test("every control of today's schema has a panel control kind (SP3d: json, the trees' link to the Density tab; SP3e: bool, a checkbox)", () => {
    expect(PANEL_KINDS).toEqual(['number', 'int', 'noise', 'spline', 'boxTable', 'json', 'bool']);
    expect(controlsOf(panelTree()).filter((c) => c.kind === 'json').map((c) => [c.path, c.label])).toEqual([
      ['density.defs', 'Density expression'], ['surface.rules', 'Surface rules'],
    ]);
    for (const c of controlsOf(panelTree())) expect(PANEL_KINDS).toContain(c.kind);
  });

  test('a linear stepped slider has one position per step (at most 1000); log sliders have 1000', () => {
    expect(sliderPositions(control('rivers.coastFadeLo'))).toBe(200);
    expect(sliderPositions(control('biomes.zoomJitter'))).toBe(40);
    expect(sliderPositions(control('lakes.offsetMin'))).toBe(384);
    expect(sliderPositions(control('climate.warp.C.amplitude'))).toBe(1000);
    expect(sliderPositions(control('climate.scaleMul'))).toBe(1000);
    expect(sliderPositions(control('climate.C'))).toBe(1000);
    expect(sliderPositions({ ...control('lakes.offsetMin'), min: 0, max: 5000 })).toBe(1000);
    expect(sliderPositions({ ...control('lakes.offsetMin'), step: undefined })).toBe(1000);
    expect(() => sliderPositions(control('shape.offset'))).toThrow(/no slider/);
  });

  test('on a linear stepped slider every keyboard step moves to the next value of the step grid', () => {
    const linear = [...sliders(), ...NOISE_NUMBER_FIELDS.map((f) => noiseFieldControl(control('climate.C'), f))].filter((c) => c.scale === 'linear');
    // 34 before SP3c, + the 7 number and int leaves of the surface group, + islands.lo and islands.hi (SP3e), + SP6a's 8
    // caves number leaves (Task 6), + its 8 linear spaghetti and noodle leaves (Task 7; the band scales are log), + the 10
    // band ends minY and maxY (Task 8; the band span 1 … 32 is log), + capTop and waterDepth (Task 9), + 32 of the 36
    // carver leaves (Task 27; the worms' radius and height factors are log), + the noodles' threshold (the user's check),
    // + SP6b's 13 cave-biome number and int leaves (Task 17: the 9 box bounds and the four border leaves), + the floor's
    // y and amp (Task 19; its span 1 … 32 is log), + SP7a's 9 aquifer number and int leaves (Task 13: surfaceBand, the
    // four thresholds, lavaMaxLevel, lavaThreshold, lavaLevel, abyssMargin; the barrier band 1 … 64 is log), + its
    // water springs' tries 0 … 32 (Task 19; minFall 2 … 64 is log), + the island springs' tries 0 … 32 (Task 20), + the
    // lava springs' tries 0 … 64 and minFall 2 … 32 (Task 21; ratio 16, linear), + SP8b1's 11 of the ores and lava lakes.
    expect(linear.length).toBe(143);
    for (const c of linear) {
      const n = sliderPositions(c);
      expect(n).toBe(Math.round((c.max! - c.min!) / c.step!));
      for (let k = 0; k <= n; k++) expect(sliderToValue(c, k / n)).toBe(q15(c.min! + k * c.step!));
    }
  });

  test('the thumb keeps its position while that position shows the draft value, else moves to the nearest', () => {
    const c = control('lakes.radius');
    const n = sliderPositions(c);
    // a keyboard step from 8 that does not reach 9 keeps its place
    expect(sliderToValue(c, 1 / n)).toBe(8);
    expect(sliderPosition(c, n, 1, 8)).toBe(1);
    expect(sliderPosition(c, n, 0, 8)).toBe(0);
    // a value written elsewhere (the field, undo, a reset) moves the thumb: log(64 / 8) / log(1024 / 8) = 3/7
    expect(sliderPosition(c, n, 1, 64)).toBe(429);
    expect(sliderPosition(c, n, Number.NaN, 8)).toBe(0);
    expect(sliderPosition(c, n, 2.5, 8)).toBe(0);
    expect(sliderPosition(c, n, 2000, 1024)).toBe(1000);
    // a typed value off the slider's grid sits at the nearest position
    expect(sliderPosition(control('climate.scaleMul'), 1000, 500, 2.01)).toBe(501);
  });

  test('a typed value is the number its trimmed text spells, else the trimmed text', () => {
    expect(parseFieldText(' 0.25 ')).toBe(0.25);
    expect(parseFieldText('1e3')).toBe(1000);
    expect(parseFieldText('-.5')).toBe(-0.5);
    expect(parseFieldText('Infinity')).toBe(Number.POSITIVE_INFINITY);
    expect(parseFieldText('NaN')).toBeNaN();
    expect(parseFieldText('abc')).toBe('abc');
    expect(parseFieldText('0,5')).toBe('0,5');
    expect(parseFieldText('   ')).toBe('');
  });

  test('issue lines: the message at the control, the relative path under its leaf, the full path elsewhere', () => {
    const issues: Issue[] = [
      { path: 'climate.C.octaves', code: 'OUT_OF_RANGE', message: '0 outside [1, 16]' },
      { path: 'climate.C.amplitudes', code: 'AMPLITUDES_ZERO', message: 'at least one amplitude must be non-zero' },
      { path: 'climate.C.amplitudes[1]', code: 'NOT_NUMBER', message: 'expected a number, got "x"' },
      { path: 'climate.Cx', code: 'UNKNOWN_KEY', message: 'unknown key "Cx"' },
    ];
    expect(issueLines(issues, 'climate.C.octaves', 'climate.C')).toEqual([
      '0 outside [1, 16]',
      'amplitudes: at least one amplitude must be non-zero',
      'amplitudes[1]: expected a number, got "x"',
      'climate.Cx: unknown key "Cx"',
    ]);
    expect(issueLines(issues.slice(1, 3), 'climate.C.amplitudes', 'climate.C')).toEqual([
      'at least one amplitude must be non-zero',
      'amplitudes[1]: expected a number, got "x"',
    ]);
    expect(issueLines([], 'lakes.p', 'lakes.p')).toEqual([]);
  });

  test('a section header counts its modified leaves', () => {
    expect([0, 1, 12].map(modifiedText)).toEqual(['', '1 modified', '12 modified']);
  });

  test('a numeric noise field is a slider control over its NOISE_FIELD_RANGES range, at <leaf>.<field>', () => {
    const c = control('climate.C');
    expect(NOISE_NUMBER_FIELDS).toEqual(['octaves', 'persistence', 'lacunarity', 'yScale', 'clampSigma']);
    expect(noiseFieldControl(c, 'octaves')).toEqual({
      path: 'climate.C.octaves', kind: 'int', label: 'octaves', doc: NOISE_FIELD_DOCS.octaves, min: 1, max: 16, step: 1,
      scale: 'linear', scope: c.scope, stage: c.stage,
    });
    // the §3.2 scale rule applies to the fields too: persistence spans a ratio of 20, yScale 10 000
    expect(noiseFieldControl(c, 'persistence')).toMatchObject({ kind: 'number', min: 0.05, max: 1, step: 0.01, scale: 'log' });
    expect(noiseFieldControl(c, 'lacunarity')).toMatchObject({ kind: 'number', min: 1.1, max: 4, step: 0.01, scale: 'linear' });
    expect(noiseFieldControl(c, 'yScale')).toMatchObject({ kind: 'number', min: 0.01, max: 100, step: 0.01, scale: 'log' });
    expect(noiseFieldControl(c, 'clampSigma')).toMatchObject({ kind: 'number', min: 1, max: 8, step: 0.1, scale: 'linear' });
    expect(NOISE_NUMBER_FIELDS.map((f) => sliderPositions(noiseFieldControl(c, f)))).toEqual([15, 1000, 290, 1000, 70]);
    for (const k of NOISE_KEYS) expect(NOISE_FIELD_DOCS[k].length).toBeGreaterThan(0);
    // the wavelength row is the leaf's own log slider under its field path
    expect(noiseFieldControl(c, 'wavelength')).toEqual({ ...c, path: 'climate.C.wavelength', label: 'wavelength', doc: NOISE_FIELD_DOCS.wavelength });
    expect(controlTip(noiseFieldControl(c, 'wavelength'))).toBe('Wavelength of the first octave, in blocks.\nWavelength: 64 … 20000 blocks\nPath: climate.C.wavelength');
    expect(controlTip(noiseFieldControl(c, 'octaves'))).toBe('Number of octaves summed in each stack.\nRange: 1 … 16\nPath: climate.C.octaves');
  });

  test('an amplitude item edit replaces that item of the active list; without a list or outside it, nothing', () => {
    const d: NoiseDef = { ...noiseAt('climate.E'), octaves: 3, amplitudes: [1, 0.5, 0.25] };
    expect(amplitudeItemChange(d, 1, 0.75)).toEqual({ amplitudes: [1, 0.75, 0.25] });
    expect(amplitudeItemChange(d, 2, 'x')).toEqual({ amplitudes: [1, 0.5, 'x'] });
    expect(d.amplitudes).toEqual([1, 0.5, 0.25]);
    expect(amplitudeItemChange(d, 3, 1)).toEqual({});
    expect(amplitudeItemChange(d, -1, 1)).toEqual({});
    expect(amplitudeItemChange(d, 0.5, 1)).toEqual({});
    expect(amplitudeItemChange(noiseAt('climate.E'), 0, 1)).toEqual({});
  });

  test('typed values reach the session as the panel writes them; refusals come back as the validator issue text', () => {
    const w = new WorldSession(() => [7, 1] as const, { seedText: '1' });
    const lines = (r: SessionResult, at: string, base = at) => (r.ok ? [] : issueLines(r.issues, at, base));
    const typed = (path: string, text: string) => w.set(path, parseFieldText(text));
    expect(lines(typed('lakes.p', ' 0.25 '), 'lakes.p')).toEqual([]);
    expect([w.state.params.lakes.p, w.modified('lakes.p')]).toEqual([0.25, true]);
    expect(lines(typed('lakes.p', '5'), 'lakes.p')).toEqual(['5 outside [0, 1]']);
    expect(lines(typed('lakes.p', 'abc'), 'lakes.p')).toEqual(['expected a number, got "abc"']);
    expect(lines(typed('lakes.p', ''), 'lakes.p')).toEqual(['expected a number, got ""']);
    expect(lines(typed('lakes.p', '1e999'), 'lakes.p')).toEqual(['expected a finite number, got Infinity']);
    expect(lines(typed('rivers.widthVar', '2.5'), 'rivers.widthVar')).toEqual([]);
    expect(w.state.params.lakes.p).toBe(0.25);
    expect(lines(w.set('climate.C', { octaves: parseFieldText('2.5') }), 'climate.C.octaves', 'climate.C')).toEqual(['expected an integer, got 2.5']);
    expect(lines(w.set('climate.C', amplitudesToggle(w.state.params.climate.C, true)), 'climate.C.amplitudes', 'climate.C')).toEqual([]);
    const def = w.state.params.climate.C;
    expect(def.amplitudes).toEqual([1, 0.5, 0.25, 0.125, 0.0625, 0.03125]);
    expect(lines(w.set('climate.C', amplitudeItemChange(def, 2, parseFieldText('1e-7'))), 'climate.C.amplitudes', 'climate.C'))
      .toEqual(['amplitudes[2]: |1e-7| is below 0.000001; use 0 to silence an octave']);
    expect(lines(w.set('climate.C', amplitudeItemChange(def, 0, parseFieldText('x'))), 'climate.C.amplitudes', 'climate.C'))
      .toEqual(['amplitudes[0]: expected a number, got "x"']);
    expect(lines(w.set('climate.C', { amplitudes: [1, 0, 0, 0, 0, 0] }), 'climate.C.amplitudes', 'climate.C')).toEqual([]);
    expect(lines(w.set('climate.C', octavesChange(w.state.params.climate.C, 1)), 'climate.C.octaves', 'climate.C')).toEqual([]);
    expect(w.state.params.climate.C).toMatchObject({ octaves: 1, amplitudes: [1] });
    expect(lines(w.set('climate.C', amplitudeItemChange(w.state.params.climate.C, 0, 0)), 'climate.C.amplitudes', 'climate.C'))
      .toEqual(['at least one amplitude must be non-zero']);
  });
});

describe('bool leaves (SP3e spec §2.1, D10): the checkbox control', () => {
  const FLAG_DOC = 'A synthetic switch.';
  const S = buildSchema(group('Test', 'test schema', {
    g: group('G', 'a group', {
      n: num(0.5, { label: 'n', doc: 'a number', min: 0, max: 1, step: 0.05, scope: 'terrain', stage: 'shape' }),
      flag: bool(false, { label: 'Flag', doc: FLAG_DOC, scope: 'terrain', stage: 'shape' }),
    }),
  }));
  const flag = (): ControlSpec => {
    const c = controlsOf(panelTree(S)).find((x) => x.path === 'g.flag');
    if (c === undefined) throw new Error('no control g.flag');
    return c;
  };

  test("a bool leaf's panel tree entry is a bool control with a panel kind, no range and no slider", () => {
    expect(panelTree(S).sections.map((s) => s.path)).toEqual(['g']);
    expect(controlsOf(panelTree(S)).map((c) => [c.path, c.kind])).toEqual([['g.n', 'number'], ['g.flag', 'bool']]);
    expect(flag()).toEqual({ path: 'g.flag', kind: 'bool', label: 'Flag', doc: FLAG_DOC, scale: 'linear', scope: 'terrain', stage: 'shape' });
    expect(PANEL_KINDS).toContain(flag().kind);
    expect(controlTip(flag())).toBe(`${FLAG_DOC}\nPath: g.flag`);
    expect(() => sliderPositions(flag())).toThrow(/no slider for g\.flag \(bool\)/);
  });

  test('the checkbox commits its checked state and shows the draft value', () => {
    expect(boolWrite(true)).toBe(true);
    expect(boolWrite(false)).toBe(false);
    expect(boolShown({ g: { n: 0.5, flag: true } }, 'g.flag')).toBe(true);
    expect(boolShown(S.defaults, 'g.flag')).toBe(false);
    expect(() => boolShown({ g: { flag: 1 } }, 'g.flag')).toThrow(/g\.flag is not a bool/);
    expect(() => boolShown({ g: {} }, 'g.flag')).toThrow(/g\.flag is not a bool/);
  });

  test('the modified dot is lit and reset enabled exactly while the leaf differs from the profile', () => {
    expect(modifiedMarks(true)).toEqual({ dot: true, resetDisabled: false });
    expect(modifiedMarks(false)).toEqual({ dot: false, resetDisabled: true });
  });
});
