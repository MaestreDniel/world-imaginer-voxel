import { spawnSync, type ChildProcess } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runInNewContext } from 'node:vm';
import { describe, expect, test } from 'vitest';
import { snapFrameTime } from '../../src/render/frameTiming';
import { BENCH_FRAME_CAPACITY, BENCH_SHOTS } from '../../src/ui/world/bench';
import { parseWorldQuery } from '../../src/ui/world/query';
import { BENCH_UNIT_BANDS } from '../harness/benchUnitBands';
import { legRunProblem, screenFailures } from '../harness/benchFiles';
import { BENCH_UNITS, cellProvenance, staleCells, type BenchUnit } from '../harness/browserMap';
import { buildImpactMap } from '../harness/impactMap';
import {
  ASSETS, BENCH_PART_PATHS, benchLine, chromeArgs, drawnByProblem, endOfRunWarnings, ENTER_END_PATH, ENTER_NEW_WORLD_PATH, enterLine, enterOrder, enterPaths, enterSummary, flightLine, gpuMatches, launchEnv, machineTelemetry, MEASURE_LOAD_MAX, outputName,
  nativeWayland, newWorldLeg, PACE_FRAMES, PACE_PROBE, PACE_TARGET_MS, PACE_TOLERANCE_MS, PACE_WARMUP_FRAMES, paceProblem, parseMeasureArgs, PLACE_ATTEMPTS, placeWindow, pollResult, provenanceKeys, RESULT_TIMEOUT_MS, routePath, shaderCacheOf, SHOTS, viewportProblem,
  legExitCode, legRunFile, LegRunLost, LINK_STATE, LINK_WAIT, linkFrames, linkPath, linkProblem, lostOutputName, lostRunFile, runLegs, scriptFile, snapFrameMs, soundProblem, toolFields, waitLinkReady, type LegIo, type LinkState,
  unitBandVerdict, unitRoutePath, watchPage, windowCheck, windowProblem, withTimeout, type EnterPair, type MeasureArgs, type WindowBounds,
} from '../tools/measureChrome';

/**
 * The leg calibration (SP7d Task 26 Step 9: each unit alone on a fresh page), the source of the sentinel bands of every
 * unit but L7-L14, except the edges of four parts (`mediumGpuMB`, `waterFancyGpuMs`, `floodMainP95`,
 * `floodEditVisibleP95`) widened for the water-motion batch (the user's approval, 2026-12-24), whose
 * source is in the header of `benchUnitBands.ts` and SP7f §17. L7-L14's bands come from SP7f's cells (SP7f §10, §17).
 * `benchFiles.test.ts` reads the gated cells from `assets/sp8b1/`, else `assets/sp8a/`, else `assets/sp7e/`; the bands are read from `assets/sp7f/`.
 */
const CALIBRATION = '../../docs/superpowers/specs/assets/sp7d/bench-iris-chrome-legs-L0-L6+L7-L14+LW+LR+L15.json';
/** The gated whole-script cell measured on the same tree (bench2, SP7d Task 26 Step 8). */
const WHOLE_CELL = '../../docs/superpowers/specs/assets/sp7d/bench-iris-chrome.json';

const IRIS = 'ANGLE (Intel, Mesa Intel(R) Iris(R) Xe Graphics (ADL GT2), OpenGL 4.6)';
const RTX = 'ANGLE (NVIDIA Corporation, NVIDIA GeForce RTX 3060 Laptop GPU/PCIe/SSE2, OpenGL 4.5)';
const SWIFTSHADER = 'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device …))';

const args = (o: Partial<MeasureArgs>): MeasureArgs => ({
  route: 'spike', gpu: 'iris', workers: null, skipBuild: false, renderer: null, probeOnly: false, shot: null, ozoneX11: false, simRd: false, sound: false, legs: null, link: null, name: null, rd: null, ...o,
});

describe('measureChrome: arguments (SP4a spec §9.5)', () => {
  test('the route, the GPU and 4 workers; --probe-only sets probeOnly', () => {
    expect(parseMeasureArgs(['--route', 'flight', '--gpu', 'rtx', '--workers', '4']))
      .toEqual({ route: 'flight', gpu: 'rtx', workers: 4, skipBuild: false, renderer: null, probeOnly: false, shot: null, ozoneX11: false, simRd: false, sound: false, legs: null, link: null, name: null, rd: null });
    expect(parseMeasureArgs(['--route', 'spike', '--gpu', 'iris', '--probe-only']).probeOnly).toBe(true);
    expect(parseMeasureArgs(['--route', 'spike', '--gpu', 'iris', '--skip-build', '--renderer', 'mesh']))
      .toEqual({ route: 'spike', gpu: 'iris', workers: null, skipBuild: true, renderer: 'mesh', probeOnly: false, shot: null, ozoneX11: false, simRd: false, sound: false, legs: null, link: null, name: null, rd: null });
  });

  test('--gpu defaults to the gate machine, the Iris Xe', () => {
    expect(parseMeasureArgs(['--route', 'flight']).gpu).toBe('iris');
  });

  test('an unknown flag, a missing --route, --gpu amd, --workers 3 and a bad --renderer throw', () => {
    expect(() => parseMeasureArgs(['--route', 'spike', '--what'])).toThrow(/unknown argument --what/);
    expect(() => parseMeasureArgs(['--gpu', 'iris'])).toThrow(/--route/);
    expect(() => parseMeasureArgs(['--route', 'spike', '--gpu', 'amd'])).toThrow(/--gpu/);
    expect(() => parseMeasureArgs(['--route', 'flight', '--workers', '3'])).toThrow(/--workers/);
    expect(() => parseMeasureArgs(['--route', 'walk'])).toThrow(/--route/);
    expect(() => parseMeasureArgs(['--route', 'spike', '--renderer', 'webgpu'])).toThrow(/--renderer/);
    expect(() => parseMeasureArgs(['--route'])).toThrow(/--route needs a value/);
  });

  test('--workers 4 belongs to the flight and bench routes (the spike file has no -w4 name)', () => {
    expect(() => parseMeasureArgs(['--route', 'spike', '--workers', '4'])).toThrow(/--workers/);
  });

  test('the load limit is a 1-minute load average of 2', () => {
    expect(MEASURE_LOAD_MAX).toBe(2);
  });
});

describe('measureChrome: the bench route (SP4b spec §8.3, §8.7)', () => {
  test('parseMeasureArgs([\'--route\', \'bench\', \'--workers\', \'4\'])', () => {
    expect(parseMeasureArgs(['--route', 'bench', '--workers', '4']))
      .toEqual({ route: 'bench', gpu: 'iris', workers: 4, skipBuild: false, renderer: null, probeOnly: false, shot: null, ozoneX11: false, simRd: false, sound: false, legs: null, link: null, name: null, rd: null });
    expect(parseMeasureArgs(['--route', 'bench', '--gpu', 'iris', '--probe-only']).probeOnly).toBe(true);
    expect(parseMeasureArgs(['--route', 'bench', '--shot', 'fly96', '--renderer', 'mesh']))
      .toEqual({ route: 'bench', gpu: 'iris', workers: null, skipBuild: false, renderer: 'mesh', probeOnly: false, shot: 'fly96', ozoneX11: false, simRd: false, sound: false, legs: null, link: null, name: null, rd: null });
  });

  test('--shot fly96 is refused without --route bench and without --renderer; an unknown shot is refused', () => {
    expect(() => parseMeasureArgs(['--route', 'flight', '--shot', 'fly96', '--renderer', 'batch'])).toThrow(/--shot applies to --route bench only/);
    expect(() => parseMeasureArgs(['--route', 'bench', '--shot', 'fly96'])).toThrow(/--shot needs --renderer batch\|mesh/);
    expect(() => parseMeasureArgs(['--route', 'bench', '--shot', 'fly200', '--renderer', 'batch'])).toThrow(/--shot must be one of/);
    expect(() => parseMeasureArgs(['--route', 'bench', '--shot'])).toThrow(/--shot needs a value/);
  });

  test('the shot names mirror bench.ts\'s, SP4c\'s four live shots and SP5a\'s four review scenes included (SP4c spec §8.7, SP5a spec §6.5)', () => {
    expect(SHOTS).toEqual(BENCH_SHOTS);
    expect(SHOTS.slice(-8, -4)).toEqual(['apply-before', 'apply-mid', 'apply-after', 'teleport']);
    expect(SHOTS.slice(-4)).toEqual(['build-day', 'build-night', 'walk-water', 'glass-water']);
    expect(parseMeasureArgs(['--route', 'bench', '--shot', 'apply-mid', '--renderer', 'mesh']).shot).toBe('apply-mid');
    expect(parseMeasureArgs(['--route', 'bench', '--shot', 'build-night', '--renderer', 'batch']).shot).toBe('build-night');
  });

  test('outputName for the bench, w4 and shot cases', () => {
    expect(outputName(args({ route: 'bench', gpu: 'iris' }))).toBe('bench-iris-chrome.json');
    expect(outputName(args({ route: 'bench', gpu: 'rtx' }))).toBe('bench-rtx-chrome.json');
    expect(outputName(args({ route: 'bench', gpu: 'iris', workers: 4 }))).toBe('bench-iris-chrome-w4.json');
    expect(outputName(args({ route: 'bench', gpu: 'iris', renderer: 'mesh' }))).toBe('bench-iris-chrome-mesh.json');
    expect(outputName(args({ route: 'bench', gpu: 'iris', renderer: 'batch', shot: 'fly96' }))).toBe('review-fly96-batch.png');
    expect(outputName(args({ route: 'bench', gpu: 'iris', renderer: 'mesh', shot: 'rd12back' }))).toBe('review-rd12back-mesh.png');
    expect(outputName(args({ route: 'bench', gpu: 'iris', renderer: 'mesh', shot: 'apply-mid' }))).toBe('review-apply-mid-mesh.png');
    expect(outputName(args({ route: 'bench', gpu: 'iris', renderer: 'batch', shot: 'teleport' }))).toBe('review-teleport-batch.png');
    // SP5a's review scenes (spec §6.5): the renderer in the name, as every shot's.
    expect(outputName(args({ route: 'bench', gpu: 'iris', renderer: 'batch', shot: 'glass-water' }))).toBe('review-glass-water-batch.png');
    expect(outputName(args({ route: 'bench', gpu: 'iris', renderer: 'batch', shot: 'build-day' }))).toBe('review-build-day-batch.png');
  });

  test('routePath with every flag', () => {
    expect(routePath(args({ route: 'bench' }))).toBe('/?bench=medium');
    expect(routePath(args({ route: 'bench', workers: 4 }))).toBe('/?bench=medium&workers=4');
    expect(routePath(args({ route: 'bench', workers: 4, renderer: 'mesh', shot: 'rd8' }))).toBe('/?bench=medium&workers=4&renderer=mesh&shot=rd8');
  });

  test('--sim rd (SP7b spec §13.4): the bench route only; it appends &sim=rd to the path and -sim-rd to the file name, so the gated cell is never overwritten', () => {
    expect(parseMeasureArgs(['--route', 'bench', '--sim', 'rd']))
      .toEqual({ route: 'bench', gpu: 'iris', workers: null, skipBuild: false, renderer: null, probeOnly: false, shot: null, ozoneX11: false, simRd: true, sound: false, legs: null, link: null, name: null, rd: null });
    expect(parseMeasureArgs(['--route', 'bench']).simRd).toBe(false);
    for (const route of ['flight', 'enter', 'spike']) {
      expect(() => parseMeasureArgs(['--route', route, '--sim', 'rd'])).toThrow(/--sim rd applies to --route bench only/);
    }
    expect(() => parseMeasureArgs(['--route', 'bench', '--sim', '6'])).toThrow(/--sim takes only rd/);
    expect(() => parseMeasureArgs(['--route', 'bench', '--sim'])).toThrow(/--sim needs a value/);
    expect(routePath(args({ route: 'bench', simRd: true }))).toBe('/?bench=medium&sim=rd');
    expect(routePath(args({ route: 'bench', workers: 4, simRd: true }))).toBe('/?bench=medium&workers=4&sim=rd');
    expect(outputName(args({ route: 'bench', gpu: 'iris', simRd: true }))).toBe('bench-iris-chrome-sim-rd.json');
    expect(outputName(args({ route: 'bench', gpu: 'iris', workers: 4, simRd: true }))).toBe('bench-iris-chrome-w4-sim-rd.json');
    expect(outputName(args({ route: 'bench', gpu: 'iris' }))).toBe('bench-iris-chrome.json');
  });

  test('--sound (SP8c1 spec §9): the bench route only, with `--legs` and `--sim rd` too, never with a shot; its file is its own and its Chrome is mute', () => {
    const parse = (line: string): MeasureArgs => parseMeasureArgs(line.split(' '));
    expect(parse('--route bench').sound).toBe(false);
    expect(outputName(parse('--route bench --gpu iris --legs L7-L14 --sound'))).toBe('bench-iris-chrome-legs-L0-L6+L7-L14-sound.json');
    expect(outputName(parse('--route bench --sound'))).toBe('bench-iris-chrome-sound.json');
    expect(outputName(parse('--route bench --workers 4 --renderer mesh --sim rd --sound'))).toBe('bench-iris-chrome-w4-mesh-sim-rd-sound.json');
    expect(routePath(parse('--route bench --sound'))).toBe('/?bench=medium&sound=1');
    expect(unitRoutePath(parse('--route bench --legs L0-L6 --sound'), 'L0-L6')).toBe('/?bench=medium&sound=1&legs=L0-L6');
    for (const route of ['flight', 'enter', 'spike']) expect(() => parse(`--route ${route} --sound`)).toThrow('--sound applies to --route bench only');
    expect(() => parse('--route bench --shot fly96 --renderer batch --sound')).toThrow('--sound is not taken with --shot');
    const flags = ['--mute-audio', '--autoplay-policy=no-user-gesture-required'];
    expect(chromeArgs(parse('--route bench --sound'), '/tmp/wi10-x')).toEqual(expect.arrayContaining(flags));
    expect(chromeArgs(parse('--route bench'), '/tmp/wi10-x').filter((f) => flags.includes(f))).toEqual([]);
  });

  test('`soundProblem`: fewer sounds than the script asked for, none asked, or no `sound` at all; the units that ask for none have none', () => {
    const all = { asked: 185, played: 185 };
    expect(soundProblem('L0-L6', { stream: { sound: all } })).toBeNull();
    expect(soundProblem('L0-L6', { stream: { sound: { asked: 185, played: 184 } } })).toContain('184 of 185');
    expect(soundProblem('L0-L6', { stream: { sound: { asked: 0, played: 0 } } })).toContain('0 of 0');
    expect(soundProblem('L0-L6', { stream: {} })).toContain('no `stream.sound`');
    expect(soundProblem('L7-L14', { edit: { sound: { asked: 117, played: 116 } } })).toContain('116 of 117');
    expect(soundProblem('L7-L14', { stream: { sound: all } })).toContain('no `edit.sound`');
    expect(soundProblem('LW', {})).toBeNull();
    // The whole script's page has both.
    expect(soundProblem(null, { stream: { sound: all }, edit: { sound: all } })).toBeNull();
    expect(soundProblem(null, { stream: { sound: all }, edit: {} })).toContain('no `edit.sound`');
  });

  test('the result poll\'s timeout covers the whole bench script at its caps (883 s at 240 Hz, SP7d\'s re-posed L15 included) with 10 minutes to spare for the load (SP7b rulings R33 (6))', () => {
    expect(RESULT_TIMEOUT_MS).toBeGreaterThanOrEqual((Math.floor(BENCH_FRAME_CAPACITY / 240) + 600) * 1000);
  });

  test('every route writes to assets/sp8c1 since SP8c1; the older files stay where they are', () => {
    expect(ASSETS).toBe('docs/superpowers/specs/assets/sp8c1');
  });

  test('the bench summary line, read defensively', () => {
    expect(benchLine({ stream: { frames: { p95: 4.167, over33: 0 }, drawCalls: { max: 61 }, main: { p95: 2.1 }, gpuMB: 74.5, partialColumnFrames: 0 } }))
      .toBe('stream frame p95 4.167 ms, over 33 ms 0, draw calls max 61, main p95 2.1 ms, GPU MB 74.5, partial column frames 0');
    expect(benchLine(null)).toBe('stream frame p95 n/a, over 33 ms n/a, draw calls max n/a, main p95 n/a, GPU MB n/a, partial column frames n/a');
  });
});

/** A load's record (`window.__wiEnterResult`): an unsaved load has no storage figures. */
const loadOf = (revealMs: number, saved: boolean) => ({
  revealMs, idbOpenMs: saved ? revealMs / 100 : null, loadMs: saved ? revealMs / 20 : null, decodeMs: saved ? revealMs / 40 : null,
});

describe('measureChrome: the enter route (SP5b spec §6.2)', () => {
  test('`--route enter` parses; `--workers` and `--shot` refuse it', () => {
    expect(parseMeasureArgs(['--route', 'enter', '--gpu', 'rtx']))
      .toEqual({ route: 'enter', gpu: 'rtx', workers: null, skipBuild: false, renderer: null, probeOnly: false, shot: null, ozoneX11: false, simRd: false, sound: false, legs: null, link: null, name: null, rd: null });
    expect(parseMeasureArgs(['--route', 'enter']).gpu).toBe('iris');
    expect(() => parseMeasureArgs(['--route', 'enter', '--workers', '4'])).toThrow(/--workers 4 applies to --route flight or bench only/);
    expect(() => parseMeasureArgs(['--route', 'enter', '--shot', 'fly96', '--renderer', 'batch'])).toThrow(/--shot applies to --route bench only/);
    // The cell is the probe's renderer, as G1.enter reads it.
    expect(() => parseMeasureArgs(['--route', 'enter', '--renderer', 'mesh'])).toThrow(/--renderer does not apply to --route enter/);
    // A cold driver shader cache, as the flight and the bench.
    expect(shaderCacheOf(args({ route: 'enter' }))).toBe('cold');
    expect(routePath(args({ route: 'enter' }))).toBe('/?bench=enter');
    expect(ENTER_END_PATH).toBe('/?bench=enter&phase=end');
  });

  test('the enter route\'s new-world leg opens `/?enterBench=1&db=wi10-bench` and records `newWorldRevealMs`', async () => {
    expect(ENTER_NEW_WORLD_PATH).toBe('/?enterBench=1&db=wi10-bench');
    // The menu at that URL opens `wi10-bench`, and its Create's world URL carries both keys (the page's query honours `db` with `enterBench=1`).
    const q = parseWorldQuery(new URL(ENTER_NEW_WORLD_PATH, 'http://localhost/').searchParams);
    expect([q.enterBench, q.db, q.world]).toEqual([true, 'wi10-bench', null]);
    const steps: string[] = [];
    const ms = await newWorldLeg({
      open: async (path) => { steps.push(`open ${path}`); },
      click: async (id) => { steps.push(`click #${id}`); },
      result: async () => { steps.push('result'); return { revealMs: 2345.5, idbOpenMs: 3, loadMs: 12, decodeMs: 0.5 }; },
    });
    expect(steps).toEqual(['open /?enterBench=1&db=wi10-bench', 'click #start-new', 'click #new-create', 'result']);
    expect(ms).toBe(2345.5);
    // The page's `{ error }` stops the leg.
    await expect(newWorldLeg({ open: async () => {}, click: async () => {}, result: () => Promise.reject(new Error('the new world: the world did not load')) }))
      .rejects.toThrow(/the world did not load/);
    // The run's summary carries it.
    expect(enterSummary([], { gpu: 'iris', renderer: IRIS, shaderCache: 'cold', newWorldRevealMs: ms }).newWorldRevealMs).toBe(2345.5);
  });

  test('`outputName({ route: \'enter\', gpu: \'iris\' })` is `enter-iris-chrome.json` in `assets/sp8c1/`', () => {
    expect(outputName(args({ route: 'enter', gpu: 'iris' }))).toBe('enter-iris-chrome.json');
    expect(outputName(args({ route: 'enter', gpu: 'rtx' }))).toBe('enter-rtx-chrome.json');
    expect(ASSETS).toBe('docs/superpowers/specs/assets/sp8c1');
  });

  test('`enterRatio` of pairs whose first is 10× slower is the median of the five kept pairs\' ratios (the first discarded)', () => {
    const unsaved = [1000, 100, 104, 98, 102, 120];
    const saved = [1100, 105, 112, 101, 108, 140];
    const firstSlow = [10_000, ...unsaved.slice(1)];
    const pairs: EnterPair[] = firstSlow.map((u, i) => ({ unsaved: loadOf(u, false), saved: loadOf(i === 0 ? 10 * saved[0]! : saved[i]!, true) }));
    const s = enterSummary(pairs, { gpu: 'iris', renderer: IRIS, shaderCache: 'cold', newWorldRevealMs: null });
    // Kept: unsaved 100, 104, 98, 102, 120 → 102; saved 105, 112, 101, 108, 140 → 108.
    expect(s.kept).toBe(5);
    expect(s.medianUnsavedMs).toBe(102);
    expect(s.medianSavedMs).toBe(108);
    // The kept pairs' ratios b/a: 1.05, 1.0769, 1.0306, 1.0588, 1.1667; their median is pair 5's, 108 / 102.
    expect(s.pairRatios.slice(1)).toEqual([105 / 100, 112 / 104, 101 / 98, 108 / 102, 140 / 120]);
    expect(s.pairRatios[0]).toBeCloseTo(1.1, 12);
    expect(s.enterRatio).toBe(108 / 102);
    expect(s.pairs).toEqual(pairs);
    // The (b) loads' storage figures: medians over the kept pairs.
    expect([s.idbOpenMs, s.loadMs, s.decodeMs]).toEqual([1.08, 108 / 20, 108 / 40]);
    expect({ gpu: s.gpu, renderer: s.renderer, shaderCache: s.shaderCache, newWorldRevealMs: s.newWorldRevealMs }).toEqual({ gpu: 'iris', renderer: IRIS, shaderCache: 'cold', newWorldRevealMs: null });
    // The slow first pair changes nothing: the same kept pairs after a fast first pair give the same figures.
    const fast = enterSummary([{ unsaved: loadOf(1, false), saved: loadOf(1, true) }, ...pairs.slice(1)], { gpu: 'iris', renderer: IRIS, shaderCache: 'cold', newWorldRevealMs: null });
    expect([fast.enterRatio, fast.medianUnsavedMs, fast.medianSavedMs]).toEqual([s.enterRatio, s.medianUnsavedMs, s.medianSavedMs]);
    // The one-line summary (ruling P9), `n/a` where a figure is missing.
    expect(enterLine(s)).toBe('enterRatio 1.059, median (a) 102.0 ms, median (b) 108.0 ms, (b) idbOpen 1.1 ms, load 5.4 ms, decode 2.7 ms');
    expect(enterLine(enterSummary([], { gpu: 'iris', renderer: null, shaderCache: 'cold', newWorldRevealMs: null })))
      .toBe('enterRatio n/a, median (a) n/a, median (b) n/a, (b) idbOpen n/a, load n/a, decode n/a');
  });

  test('a clock step between the legs\' medians: `enterRatio` is the median of the per-pair ratios (1.05), not median (b) / median (a) (about 2)', () => {
    // Run 2 of the early measurement: the machine's clock halves after pair 3's (a), so median (a) falls before the step
    // and median (b) after it; each pair's two loads run back to back and keep their 1.05.
    const pairs: EnterPair[] = [[4000, 4200], [3400, 3570], [3400, 3570], [3400, 6825], [6500, 6825], [6500, 6825]]
      .map(([a, b]) => ({ unsaved: loadOf(a!, false), saved: loadOf(b!, true) }));
    const s = enterSummary(pairs, { gpu: 'iris', renderer: IRIS, shaderCache: 'cold', newWorldRevealMs: null });
    expect([s.medianUnsavedMs, s.medianSavedMs]).toEqual([3400, 6825]);
    expect(s.medianSavedMs! / s.medianUnsavedMs!).toBeGreaterThan(2);
    expect(s.enterRatio).toBeCloseTo(1.05, 12);
    // A pair without both loads gives no ratio, and the median reads the others; none at all gives null.
    const missing = enterSummary([pairs[0]!, { unsaved: loadOf(0, false), saved: loadOf(10, true) }, { unsaved: { ...loadOf(1, false), revealMs: null }, saved: loadOf(1, true) }, ...pairs.slice(1, 4)],
      { gpu: 'iris', renderer: IRIS, shaderCache: 'cold', newWorldRevealMs: null });
    expect(missing.pairRatios.slice(1, 3)).toEqual([null, null]);
    expect(missing.enterRatio).toBeCloseTo(1.05, 12);
    expect(enterSummary(pairs.slice(0, 1), { gpu: 'iris', renderer: IRIS, shaderCache: 'cold', newWorldRevealMs: null }).enterRatio).toBeNull();
  });

  test('the legs alternate within each pair: (a) then (b), then (b) then (a)', () => {
    expect(Array.from({ length: 6 }, (_, i) => enterOrder(i))).toEqual([
      ['unsaved', 'saved'], ['saved', 'unsaved'], ['unsaved', 'saved'], ['saved', 'unsaved'], ['unsaved', 'saved'], ['saved', 'unsaved'],
    ]);
  });

  test('each load\'s telemetry: the mean `scaling_cur_freq` over the CPUs in MHz and `x86_pkg_temp` in °C, null when unreadable', () => {
    const files = new Map<string, string>([
      ['/sys/devices/system/cpu/cpu0/cpufreq/scaling_cur_freq', '2400000\n'],
      ['/sys/devices/system/cpu/cpu1/cpufreq/scaling_cur_freq', '1200000\n'],
      ['/sys/devices/system/cpu/cpu11/cpufreq/scaling_cur_freq', '900000\n'],
      // Not a CPU directory: never read.
      ['/sys/devices/system/cpu/cpufreq/scaling_cur_freq', '1\n'],
      ['/sys/class/thermal/thermal_zone0/type', 'acpitz\n'],
      ['/sys/class/thermal/thermal_zone0/temp', '30000\n'],
      ['/sys/class/thermal/thermal_zone5/type', 'x86_pkg_temp\n'],
      ['/sys/class/thermal/thermal_zone5/temp', '55500\n'],
    ]);
    const dirs = new Map<string, string[]>([
      // cpu2 has no cpufreq (offline): skipped.
      ['/sys/devices/system/cpu', ['cpu0', 'cpu1', 'cpu11', 'cpu2', 'cpufreq', 'cpuidle', 'online']],
      ['/sys/class/thermal', ['cooling_device0', 'thermal_zone0', 'thermal_zone5']],
    ]);
    const fs = {
      list: (dir: string) => { const d = dirs.get(dir); if (d === undefined) throw new Error(`ENOENT ${dir}`); return d; },
      read: (path: string) => { const f = files.get(path); if (f === undefined) throw new Error(`ENOENT ${path}`); return f; },
    };
    expect(machineTelemetry(fs)).toEqual({ cpuMHz: 1500, pkgTempC: 55.5 });
    // No sysfs (another OS, a sandbox): both null, nothing thrown.
    const none = { list: () => { throw new Error('EACCES'); }, read: () => { throw new Error('EACCES'); } };
    expect(machineTelemetry(none)).toEqual({ cpuMHz: null, pkgTempC: null });
    // A garbled reading is skipped, not averaged as NaN.
    files.set('/sys/devices/system/cpu/cpu1/cpufreq/scaling_cur_freq', 'n/a\n');
    files.set('/sys/class/thermal/thermal_zone5/temp', '\n');
    expect(machineTelemetry(fs)).toEqual({ cpuMHz: 1650, pkgTempC: null });
  });

  test('the (a) and (b) URLs carry the same pose', () => {
    const setup = { worldId: 'e1d0c9a8-0000-4000-8000-000000000001', pose: { x: -123, y: 120, z: 456, yaw: 45, pitch: -20 } };
    const p = enterPaths(setup);
    expect(p.unsaved).toBe('/?at=-123,456&y=120&yaw=45&pitch=-20&rd=12&enterBench=1');
    expect(p.saved).toBe(`/?world=${setup.worldId}&rd=12&enterBench=1&db=wi10-bench`);
    // (a) opens unsaved at the pose; (b) opens the saved world, whose state holds the same pose (bench.test.ts).
    const a = parseWorldQuery(new URLSearchParams(p.unsaved.slice(1)));
    expect({ x: a.at?.x, z: a.at?.z, y: a.y, yaw: a.yaw, pitch: a.pitch }).toEqual(setup.pose);
    expect([a.rd, a.enterBench, a.world, a.db]).toEqual([12, true, null, null]);
    const b = parseWorldQuery(new URLSearchParams(p.saved.slice(1)));
    expect([b.world, b.rd, b.enterBench, b.db, b.at, b.y, b.yaw, b.pitch]).toEqual([setup.worldId, 12, true, 'wi10-bench', null, null, null, null]);
  });
});

describe('measureChrome: file names and routes', () => {
  test('outputName follows spec §1.2 and §9.5', () => {
    expect(outputName(args({ route: 'spike', gpu: 'iris' }))).toBe('spike-chrome-iris.json');
    expect(outputName(args({ route: 'spike', gpu: 'rtx' }))).toBe('spike-chrome-rtx.json');
    expect(outputName(args({ route: 'flight', gpu: 'iris' }))).toBe('flight-iris-chrome.json');
    expect(outputName(args({ route: 'flight', gpu: 'rtx' }))).toBe('flight-rtx-chrome.json');
    expect(outputName(args({ route: 'flight', gpu: 'iris', workers: 4 }))).toBe('flight-iris-chrome-w4.json');
  });

  test('a forced renderer never overwrites the probe-selected file', () => {
    expect(outputName(args({ route: 'flight', gpu: 'iris', renderer: 'mesh' }))).toBe('flight-iris-chrome-mesh.json');
    expect(outputName(args({ route: 'spike', gpu: 'rtx', renderer: 'batch' }))).toBe('spike-chrome-rtx-batch.json');
  });

  test('routePath: the spike or the flight, then &workers=4 and &renderer= when given', () => {
    expect(routePath(args({ route: 'spike' }))).toBe('/?spike=batch');
    expect(routePath(args({ route: 'flight' }))).toBe('/?flight=sp4a');
    expect(routePath(args({ route: 'flight', workers: 4, renderer: 'mesh' }))).toBe('/?flight=sp4a&workers=4&renderer=mesh');
    expect(routePath(args({ route: 'spike', renderer: 'batch' }))).toBe('/?spike=batch&renderer=batch');
  });

  test('provenanceKeys (SP7d D21): the bench\'s units, the flight and enter cells, nothing for the spike', () => {
    expect(provenanceKeys(args({ route: 'bench' }))).toEqual(BENCH_UNITS);
    expect(provenanceKeys(args({ route: 'flight' }))).toEqual(['flight']);
    expect(provenanceKeys(args({ route: 'enter' }))).toEqual(['enter']);
    expect(provenanceKeys(args({ route: 'spike' }))).toEqual([]);
    // A leg run fingerprints only the units it ran (plan Task 7; SP7d Task 27a, whole-branch review bench-chrome-3).
    expect(provenanceKeys(parseMeasureArgs(['--route', 'bench', '--legs', 'L15']))).toEqual(['L0-L6', 'L15']);
    expect(provenanceKeys(parseMeasureArgs(['--route', 'bench', '--legs', 'L0-L6,L7-L14,LW,LR,L15']))).toEqual(BENCH_UNITS);
  });
});

describe('measureChrome: --legs (SP7d §6.2)', () => {
  test('the units in `BENCH_UNITS` order, the sentinel L0-L6 first; refused when unknown, repeated, off the bench or beside --shot, --sim or --workers', () => {
    expect(parseMeasureArgs(['--route', 'bench', '--legs', 'L15']).legs).toEqual(['L0-L6', 'L15']);
    expect(parseMeasureArgs(['--route', 'bench', '--legs', 'L0-L6']).legs).toEqual(['L0-L6']);
    expect(parseMeasureArgs(['--route', 'bench', '--legs', 'L15,LW']).legs).toEqual(['L0-L6', 'LW', 'L15']);
    expect(() => parseMeasureArgs(['--route', 'bench', '--legs', 'L9'])).toThrow('--legs takes units L0-L6, L7-L14, LW, LR, L15, not L9');
    expect(() => parseMeasureArgs(['--route', 'bench', '--legs', 'L15,L15'])).toThrow('--legs takes units L0-L6, L7-L14, LW, LR, L15, not L15');
    expect(() => parseMeasureArgs(['--route', 'flight', '--legs', 'L15'])).toThrow('--legs applies to --route bench only');
    expect(() => parseMeasureArgs(['--route', 'bench', '--legs', 'L15', '--workers', '4'])).toThrow('--legs is not taken with --shot, --sim or --workers');
    expect(() => parseMeasureArgs(['--route', 'bench', '--legs', 'L15', '--sim', 'rd'])).toThrow('--legs is not taken with --shot, --sim or --workers');
    expect(() => parseMeasureArgs(['--route', 'bench', '--legs', 'L15', '--shot', 'fly96', '--renderer', 'batch'])).toThrow('--legs is not taken with --shot, --sim or --workers');
    expect(parseMeasureArgs(['--route', 'bench']).legs).toBeNull();
  });

  test('the leg run\'s file is never a gated name; each unit\'s page is the route\'s with &legs=<unit>', () => {
    expect(outputName(parseMeasureArgs(['--route', 'bench', '--legs', 'L15']))).toBe('bench-iris-chrome-legs-L0-L6+L15.json');
    // A forced --renderer adds -<renderer>, as on the other routes, so it never overwrites the probe's renderer's file
    // (the committed calibration among them; SP7d Task 27a, whole-branch review bench-chrome-2).
    expect(outputName(parseMeasureArgs(['--route', 'bench', '--legs', 'L15', '--renderer', 'mesh']))).toBe('bench-iris-chrome-legs-L0-L6+L15-mesh.json');
    expect(outputName(parseMeasureArgs(['--route', 'bench', '--legs', 'L0-L6,L7-L14,LW,LR,L15'])))
      .toBe('bench-iris-chrome-legs-L0-L6+L7-L14+LW+LR+L15.json');
    expect(outputName(parseMeasureArgs(['--route', 'bench', '--legs', 'L0-L6,L7-L14,LW,LR,L15', '--renderer', 'batch'])))
      .toBe('bench-iris-chrome-legs-L0-L6+L7-L14+LW+LR+L15-batch.json');
    expect(unitRoutePath(parseMeasureArgs(['--route', 'bench', '--legs', 'L15']), 'L15')).toBe('/?bench=medium&legs=L15');
    expect(unitRoutePath(parseMeasureArgs(['--route', 'bench', '--legs', 'LW', '--renderer', 'mesh']), 'LW')).toBe('/?bench=medium&renderer=mesh&legs=LW');
    // The page reads the same parameter (`&legs=`), one unit per page load.
    expect(new URLSearchParams('?bench=medium&legs=L15').get('legs')).toBe('L15');
  });
});

describe('the sentinel bands (SP7d §5.2)', () => {
  /** A unit's page JSON holding `values` (part → number) at each part's path (`BENCH_PART_PATHS`). */
  const pageOf = (values: Readonly<Record<string, number>>): Record<string, unknown> => {
    const page: Record<string, unknown> = {};
    for (const [part, v] of Object.entries(values)) {
      const path = BENCH_PART_PATHS[part]!;
      let o = page;
      for (const k of path.slice(0, -1)) o = (o[k] ??= {}) as Record<string, unknown>;
      o[path.at(-1)!] = v;
    }
    return page;
  };
  /** A deep copy of `page` with `v` at `path`. */
  const setAt = (page: unknown, path: readonly string[], v: number): unknown => {
    const copy = structuredClone(page) as Record<string, unknown>;
    let o = copy;
    for (const k of path.slice(0, -1)) o = o[k] as Record<string, unknown>;
    o[path.at(-1)!] = v;
    return copy;
  };
  const inside = (unit: BenchUnit): Record<string, number> =>
    Object.fromEntries(Object.entries(BENCH_UNIT_BANDS[unit]).map(([part, [lo, hi]]) => [part, (lo + hi) / 2]));

  test('a band per unit of `BENCH_UNITS`, each part with a path in the page JSON and lo ≤ hi', () => {
    expect(Object.keys(BENCH_UNIT_BANDS)).toEqual([...BENCH_UNITS]);
    for (const unit of BENCH_UNITS) {
      const parts = Object.entries(BENCH_UNIT_BANDS[unit]);
      expect(parts.length, unit).toBeGreaterThan(0);
      for (const [part, [lo, hi]] of parts) {
        expect(BENCH_PART_PATHS[part], `${unit} ${part}`).toBeDefined();
        expect(lo, `${unit} ${part}`).toBeLessThanOrEqual(hi);
      }
    }
  });

  test('unitBandVerdict: a unit JSON inside every band is in band; a part past its band, or missing, is named', () => {
    for (const unit of BENCH_UNITS) {
      expect(unitBandVerdict(unit, pageOf(inside(unit)))).toEqual({ unit, inBand: true, outside: [] });
      const [part, [, hi]] = Object.entries(BENCH_UNIT_BANDS[unit])[0]!;
      expect(unitBandVerdict(unit, pageOf({ ...inside(unit), [part]: hi + 1 }))).toEqual({ unit, inBand: false, outside: [part] });
      const { [part]: _gone, ...rest } = inside(unit);
      expect(unitBandVerdict(unit, pageOf(rest)).outside, `${unit}: ${part} missing`).toEqual([part]);
    }
    // The bands are a parameter: a page in band for a wider band is out for a narrower one.
    const narrow = { ...BENCH_UNIT_BANDS, L15: { floodTickP95: [0, 1] as const } };
    expect(unitBandVerdict('L15', pageOf({ floodTickP95: 2 }), narrow)).toEqual({ unit: 'L15', inBand: false, outside: ['floodTickP95'] });
    expect(unitBandVerdict('L15', pageOf({ floodTickP95: 0.5 }), narrow)).toEqual({ unit: 'L15', inBand: true, outside: [] });
  });

  test('the same code reads in band: the calibration\'s units but L7-L14, the committed whole-script cell and bench1 (Task 26 review I-1)', () => {
    const legs = JSON.parse(readFileSync(new URL(CALIBRATION, import.meta.url), 'utf8')) as { units: Record<BenchUnit, unknown> };
    const whole: unknown = JSON.parse(readFileSync(new URL(WHOLE_CELL, import.meta.url), 'utf8'));
    // L7-L14's band holds SP7f's readings, not SP7d's (`benchFiles.test.ts`).
    for (const unit of BENCH_UNITS.filter((u) => u !== 'L7-L14')) {
      expect(unitBandVerdict(unit, legs.units[unit]), `${unit} alone (the calibration)`).toEqual({ unit, inBand: true, outside: [] });
      expect(unitBandVerdict(unit, whole), `${unit} in the whole script (bench2)`).toEqual({ unit, inBand: true, outside: [] });
    }
    // bench1 (the same tree, 13 min before bench2; its file is git-ignored): the parts where it read furthest from the
    // other two, with bench2's figures for the rest of the unit.
    expect(unitBandVerdict('L15', setAt(whole, BENCH_PART_PATHS.floodMainP95!, 1.885)).outside).toEqual([]);
    expect(unitBandVerdict('L15', setAt(whole, BENCH_PART_PATHS.floodTickP95!, 1.285)).outside).toEqual([]);
    expect(unitBandVerdict('L0-L6', setAt(whole, BENCH_PART_PATHS.mediumStreamOver33!, 1)).outside).toEqual([]);
    // A reading on a band's edge but for binary rounding is in band: the same 0.55 ms reads 0.5500000007 in bench2 and
    // 0.5499999998 in SP7c's w4 cell (`cullMainMaxMs`); a reading a rounding step (0.001) past is not.
    const [lo, hi] = BENCH_UNIT_BANDS['L7-L14'].cullMainMaxMs!;
    const l7 = pageOf(inside('L7-L14'));
    expect(unitBandVerdict('L7-L14', setAt(l7, BENCH_PART_PATHS.cullMainMaxMs!, lo - 1e-9)).outside).toEqual([]);
    expect(unitBandVerdict('L7-L14', setAt(l7, BENCH_PART_PATHS.cullMainMaxMs!, hi + 1e-9)).outside).toEqual([]);
    expect(unitBandVerdict('L7-L14', setAt(l7, BENCH_PART_PATHS.cullMainMaxMs!, lo - 0.001)).outside).toEqual(['cullMainMaxMs']);
    expect(unitBandVerdict('L7-L14', setAt(l7, BENCH_PART_PATHS.cullMainMaxMs!, hi + 0.001)).outside).toEqual(['cullMainMaxMs']);
  });
});

describe('measureChrome: the expected GPU', () => {
  test('gpuMatches names the Iris Xe or the RTX, never the other GPU or SwiftShader', () => {
    expect(gpuMatches('iris', IRIS)).toBe(true);
    expect(gpuMatches('rtx', RTX)).toBe(true);
    expect(gpuMatches('iris', RTX)).toBe(false);
    expect(gpuMatches('rtx', IRIS)).toBe(false);
    expect(gpuMatches('iris', SWIFTSHADER)).toBe(false);
    expect(gpuMatches('rtx', SWIFTSHADER)).toBe(false);
    expect(gpuMatches('rtx', '')).toBe(false);
  });

  test('launchEnv: the Iris Xe gets no variables; the RTX gets the offload variables unless PRIME is on nvidia (ruling P6)', () => {
    const offload = { __NV_PRIME_RENDER_OFFLOAD: '1', __GLX_VENDOR_LIBRARY_NAME: 'nvidia', __VK_LAYER_NV_optimus: 'NVIDIA_only' };
    expect(launchEnv('iris', 'on-demand', 'warm')).toEqual({});
    expect(launchEnv('iris', null, 'warm')).toEqual({});
    expect(launchEnv('rtx', 'nvidia', 'warm')).toEqual({});
    expect(launchEnv('rtx', 'on-demand', 'warm')).toEqual(offload);
    expect(launchEnv('rtx', null, 'warm')).toEqual(offload);
  });

  test('launchEnv on a cold shader cache: the Iris Xe gets MESA_SHADER_CACHE_DISABLE=true, the RTX __GL_SHADER_DISK_CACHE=0 beside its offload variables (rulings R11)', () => {
    const offload = { __NV_PRIME_RENDER_OFFLOAD: '1', __GLX_VENDOR_LIBRARY_NAME: 'nvidia', __VK_LAYER_NV_optimus: 'NVIDIA_only' };
    expect(launchEnv('iris', 'on-demand', 'cold')).toEqual({ MESA_SHADER_CACHE_DISABLE: 'true' });
    expect(launchEnv('iris', null, 'cold')).toEqual({ MESA_SHADER_CACHE_DISABLE: 'true' });
    expect(launchEnv('rtx', 'nvidia', 'cold')).toEqual({ __GL_SHADER_DISK_CACHE: '0' });
    expect(launchEnv('rtx', 'on-demand', 'cold')).toEqual({ ...offload, __GL_SHADER_DISK_CACHE: '0' });
  });

  test('shaderCacheOf: cold for the flight and the bench (its shots included), warm for the spike (rulings R11)', () => {
    expect(shaderCacheOf(args({ route: 'flight' }))).toBe('cold');
    expect(shaderCacheOf(args({ route: 'flight', gpu: 'rtx', workers: 4 }))).toBe('cold');
    expect(shaderCacheOf(args({ route: 'bench' }))).toBe('cold');
    expect(shaderCacheOf(args({ route: 'bench', shot: 'fly96', renderer: 'mesh' }))).toBe('cold');
    expect(shaderCacheOf(args({ route: 'spike' }))).toBe('warm');
  });
});

describe('measureChrome: the headful window', () => {
  test('chromeArgs: 1920 × 1080 at scale 1, fullscreen, the GPU blocklist ignored, no SwiftShader and no headless', () => {
    for (const a of [args({}), args({ route: 'flight', gpu: 'rtx', workers: 4 })]) {
      const c = chromeArgs(a, '/tmp/wi10-x');
      expect(c).toContain('--window-size=1920,1080');
      expect(c).toContain('--force-device-scale-factor=1');
      expect(c).toContain('--ignore-gpu-blocklist');
      expect(c).toContain('--disable-backgrounding-occluded-windows');
      expect(c).toContain('--start-fullscreen');
      expect(c.filter((f) => /swiftshader/i.test(f))).toEqual([]);
      expect(c.filter((f) => f.startsWith('--headless'))).toEqual([]);
    }
  });

  test('chromeArgs for --gpu rtx adds --use-angle=vulkan and --enable-features=Vulkan,VulkanFromANGLE', () => {
    for (const a of [args({ gpu: 'rtx' }), args({ route: 'flight', gpu: 'rtx', workers: 4 })]) {
      const c = chromeArgs(a, '/tmp/wi10-x');
      expect(c).toContain('--use-angle=vulkan');
      expect(c).toContain('--enable-features=Vulkan,VulkanFromANGLE');
    }
  });

  test('chromeArgs for --gpu iris has no --use-angle and no --enable-features', () => {
    for (const a of [args({}), args({ route: 'flight', workers: 4 })]) {
      const c = chromeArgs(a, '/tmp/wi10-x');
      expect(c.filter((f) => f.startsWith('--use-angle'))).toEqual([]);
      expect(c.filter((f) => f.startsWith('--enable-features'))).toEqual([]);
    }
  });

  test('at most one --enable-features flag', () => {
    // Chrome keeps only the last --enable-features, so a second one would silently drop the first one's features.
    for (const gpu of ['iris', 'rtx'] as const) {
      expect(chromeArgs(args({ gpu }), '/tmp/wi10-x').filter((f) => f.startsWith('--enable-features')).length).toBeLessThanOrEqual(1);
    }
  });

  test('viewportProblem: null only for exactly 1920 × 1080 at dpr 1 (ruling P7)', () => {
    expect(viewportProblem({ innerWidth: 1920, innerHeight: 1080, devicePixelRatio: 1 })).toBeNull();
    expect(viewportProblem({ innerWidth: 1920, innerHeight: 987, devicePixelRatio: 1 })).toMatch(/1920.*987/);
    expect(viewportProblem({ innerWidth: 1920, innerHeight: 1080, devicePixelRatio: 1.25 })).toMatch(/1\.25/);
  });
});

describe('measureChrome: the window on the panel eDP-1 (ruling P59)', () => {
  const FULL_EDP = { left: 0, top: 0, width: 1920, height: 1080, windowState: 'fullscreen' } as const;
  const FULL_HDMI = { left: 1920, top: 0, width: 1920, height: 1080, windowState: 'fullscreen' } as const;
  const MAXIMIZED = { left: 0, top: 35, width: 1920, height: 1045, windowState: 'maximized' } as const;

  test('windowProblem: null only for a fullscreen window at (0, 0), and otherwise the bounds and the state', () => {
    expect(windowProblem(FULL_EDP)).toBeNull();
    expect(windowProblem(FULL_HDMI)).toMatch(/fullscreen at 1920,0/);
    expect(windowProblem(MAXIMIZED)).toMatch(/maximized at 0,35/);
    expect(windowProblem({ left: 0, top: 0, width: 1920, height: 1080, windowState: 'normal' })).toMatch(/normal/);
    expect(windowProblem({ windowState: 'fullscreen' })).not.toBeNull();
  });

  /** A fake window: `read` returns `states` in turn (the last one repeats); `set` and `sleep` are recorded. */
  const fakeWindow = (states: readonly WindowBounds[]) => {
    const sets: WindowBounds[] = [];
    let reads = 0;
    return {
      sets,
      reads: () => reads,
      control: {
        read: async () => states[Math.min(reads++, states.length - 1)]!,
        set: async (b: WindowBounds) => { sets.push(b); },
        sleep: async () => undefined,
      },
    };
  };
  const SEQUENCE = [{ windowState: 'normal' }, { left: 0, top: 0, width: 1920, height: 1080 }, { windowState: 'fullscreen' }];

  test('placeWindow leaves a window already fullscreen at (0, 0) alone', async () => {
    const w = fakeWindow([FULL_EDP]);
    expect(await placeWindow(w.control)).toEqual({ bounds: FULL_EDP, attempts: 0 });
    expect(w.sets).toEqual([]);
  });

  test('placeWindow moves a window fullscreen on HDMI-1 or maximized: normal, then (0, 0) 1920 × 1080, then fullscreen', async () => {
    for (const start of [FULL_HDMI, MAXIMIZED]) {
      // The window keeps its start bounds until the sequence's fullscreen step, then reads fullscreen at (0, 0).
      let placed = false;
      const w = fakeWindow([start]);
      w.control.read = async () => (placed ? FULL_EDP : start);
      w.control.set = async (b: WindowBounds) => { w.sets.push(b); if (b.windowState === 'fullscreen') placed = true; };
      expect(await placeWindow(w.control)).toEqual({ bounds: FULL_EDP, attempts: 1 });
      expect(w.sets).toEqual(SEQUENCE);
    }
  });

  test('placeWindow retries when a sequence does not take, and stops at PLACE_ATTEMPTS with the last bounds and the count', async () => {
    const stuck = { left: 0, top: 0, width: 1761, height: 991, windowState: 'normal' } as const;
    const w = fakeWindow([stuck]);
    expect(await placeWindow(w.control)).toEqual({ bounds: stuck, attempts: 3 });
    expect(PLACE_ATTEMPTS).toBe(3);
    expect(w.sets).toEqual([...SEQUENCE, ...SEQUENCE, ...SEQUENCE]);
  });

  test('placeWindow: a second attempt that takes ends the retries', async () => {
    let fullscreens = 0;
    const w = fakeWindow([MAXIMIZED]);
    w.control.read = async () => (fullscreens >= 2 ? FULL_EDP : MAXIMIZED);
    w.control.set = async (b: WindowBounds) => { w.sets.push(b); if (b.windowState === 'fullscreen') fullscreens++; };
    expect(await placeWindow(w.control)).toEqual({ bounds: FULL_EDP, attempts: 2 });
    expect(w.sets).toEqual([...SEQUENCE, ...SEQUENCE]);
  });
});

describe('measureChrome: a shot\'s checks (final review GOV-8)', () => {
  const FULL_EDP = { left: 0, top: 0, width: 1920, height: 1080, windowState: 'fullscreen' } as const;
  const VIEWPORT = { innerWidth: 1920, innerHeight: 1080, devicePixelRatio: 1 } as const;
  const clean = { loadAvg1After: 0.4, window: FULL_EDP, viewport: VIEWPORT, consoleErrors: [], displayIntervalMs: 4.166, nativeWayland: false } as const;

  test('drawnByProblem: null only when exactly one canvas names the --renderer in data-renderer', () => {
    expect(drawnByProblem('batch', ['batch'])).toBeNull();
    expect(drawnByProblem('mesh', ['mesh'])).toBeNull();
    expect(drawnByProblem('mesh', ['batch'])).toMatch(/data-renderer.*batch.*not mesh/);
    expect(drawnByProblem('batch', [])).toMatch(/no canvas/);
    expect(drawnByProblem('batch', ['batch', 'batch'])).toMatch(/2 canvases/);
  });

  test('endOfRunWarnings: none on a clean run; the load, the window, the viewport and the console each warn', () => {
    expect(endOfRunWarnings(clean, 'cell')).toEqual([]);
    expect(endOfRunWarnings({ ...clean, loadAvg1After: MEASURE_LOAD_MAX }, 'shot')).toEqual([]);
    expect(endOfRunWarnings({ ...clean, loadAvg1After: 2.5 }, 'shot'))
      .toEqual(['the load average rose to 2.50 during the run; rerun this shot on a quiet machine']);
    const moved = endOfRunWarnings({ ...clean, window: { left: 1920, top: 0, width: 1920, height: 1080, windowState: 'fullscreen' } }, 'shot');
    expect(moved).toHaveLength(1);
    expect(moved[0]).toMatch(/^at the end of the run the window is fullscreen at 1920,0 .*; rerun this shot$/);
    const small = endOfRunWarnings({ ...clean, viewport: { innerWidth: 1920, innerHeight: 987, devicePixelRatio: 1 } }, 'cell');
    expect(small).toHaveLength(1);
    expect(small[0]).toMatch(/^at the end of the run the viewport is 1920x987@1.*; rerun this cell$/);
    expect(endOfRunWarnings({ ...clean, consoleErrors: ['exception: x', 'log: y'] }, 'cell'))
      .toEqual(['2 console error(s):\nexception: x\nlog: y']);
  });
});

describe('measureChrome under Wayland: the pacing gate and the window check (SP7b spec §1.3)', () => {
  const FULL_HDMI = { left: 1920, top: 0, width: 1920, height: 1080, windowState: 'fullscreen' } as const;
  const VIEWPORT = { innerWidth: 1920, innerHeight: 1080, devicePixelRatio: 1 } as const;
  const WAYLAND_ENV = { WAYLAND_DISPLAY: 'wayland-0', DISPLAY: ':0' } as const;
  const intervals = (ms: number) => Array.from({ length: 240 }, () => ms);

  test('the gate is 4.165 ± 0.05 ms (240 Hz on eDP-1)', () => {
    expect(PACE_TARGET_MS).toBe(4.165);
    expect(PACE_TOLERANCE_MS).toBe(0.05);
  });

  test('paceProblem: null for 240 intervals at 4.166; 4.10 and 4.23 are problems; 6.964 names HDMI-1; an empty list is a problem', () => {
    expect(paceProblem(intervals(4.166))).toBeNull();
    expect(paceProblem(intervals(4.10))).toMatch(/^the display interval is 4\.100 ms, not 4\.165 ± 0\.05 \(240 Hz eDP-1\)/);
    expect(paceProblem(intervals(4.23))).toMatch(/4\.230 ms, not 4\.165 ± 0\.05/);
    const hdmi = paceProblem(intervals(6.964));
    expect(hdmi).toMatch(/6\.964 ms/);
    expect(hdmi).toMatch(/≈ 6\.96 ms means HDMI-1/);
    expect(paceProblem([])).not.toBeNull();
    // The median decides: a few long frames (a GC, a compositor hiccup) do not fail a 240 Hz display.
    expect(paceProblem([...intervals(4.166).slice(0, 230), ...Array.from({ length: 10 }, () => 8.333)])).toBeNull();
  });

  test('the pre-run probe: 240 requestAnimationFrame intervals after 60 warm-up frames', async () => {
    expect([PACE_WARMUP_FRAMES, PACE_FRAMES]).toEqual([60, 240]);
    // The page script on a fake display: the warm-up frames at 16.7 ms, then 4.1667 ms frames.
    let t = 0;
    let frames = 0;
    const requestAnimationFrame = (cb: (now: number) => void) => {
      t += frames++ <= PACE_WARMUP_FRAMES ? 16.7 : 4.1667;
      queueMicrotask(() => cb(t));
    };
    const got = await (runInNewContext(PACE_PROBE, { requestAnimationFrame }) as Promise<number[]>);
    expect(got).toHaveLength(240);
    expect(got.every((ms) => Math.abs(ms - 4.1667) < 1e-9)).toBe(true);
    expect(paceProblem(got)).toBeNull();
  });

  test('endOfRunWarnings: the run\'s own displayIntervalMs 6.96 warns; 4.166 and null (no interval in the result) do not', () => {
    const clean = { loadAvg1After: 0.4, window: { left: 0, top: 0, width: 1920, height: 1080, windowState: 'fullscreen' }, viewport: VIEWPORT, consoleErrors: [], nativeWayland: false } as const;
    expect(endOfRunWarnings({ ...clean, displayIntervalMs: 4.166 }, 'cell')).toEqual([]);
    expect(endOfRunWarnings({ ...clean, displayIntervalMs: null }, 'cell')).toEqual([]);
    const slow = endOfRunWarnings({ ...clean, displayIntervalMs: 6.96 }, 'cell');
    expect(slow).toHaveLength(1);
    expect(slow[0]).toMatch(/displayIntervalMs.*6\.960 ms.*HDMI-1.*; rerun this cell$/);
  });

  test('under a Wayland env without --ozone-platform x11 the window check is skipped (a window at 1920,0 passes); with it, or under X11, the old rule holds', () => {
    const native = nativeWayland(WAYLAND_ENV, parseMeasureArgs(['--route', 'bench']));
    expect(native).toBe(true);
    expect(windowCheck(FULL_HDMI, native)).toBeNull();
    const x11 = parseMeasureArgs(['--route', 'bench', '--ozone-platform', 'x11']);
    expect(x11.ozoneX11).toBe(true);
    expect(nativeWayland(WAYLAND_ENV, x11)).toBe(false);
    expect(windowCheck(FULL_HDMI, nativeWayland(WAYLAND_ENV, x11))).toMatch(/fullscreen at 1920,0/);
    expect(windowProblem(FULL_HDMI)).toMatch(/fullscreen at 1920,0/);
    // An X11 session (no WAYLAND_DISPLAY, or an empty one) keeps the rule too.
    expect(nativeWayland({ DISPLAY: ':0' }, parseMeasureArgs(['--route', 'bench']))).toBe(false);
    expect(nativeWayland({ DISPLAY: ':0', WAYLAND_DISPLAY: '' }, parseMeasureArgs(['--route', 'bench']))).toBe(false);
    // The end-of-run window warning follows the same rule.
    const end = { loadAvg1After: 0.4, window: FULL_HDMI, viewport: VIEWPORT, consoleErrors: [], displayIntervalMs: 4.166 } as const;
    expect(endOfRunWarnings({ ...end, nativeWayland: true }, 'cell')).toEqual([]);
    expect(endOfRunWarnings({ ...end, nativeWayland: false }, 'cell')[0]).toMatch(/fullscreen at 1920,0/);
  });

  test('--ozone-platform x11 (the XWayland fallback) passes --ozone-platform=x11 to Chrome; it takes only x11', () => {
    expect(chromeArgs(args({ ozoneX11: true }), '/tmp/wi10-x')).toContain('--ozone-platform=x11');
    expect(chromeArgs(args({}), '/tmp/wi10-x').filter((f) => f.startsWith('--ozone-platform'))).toEqual([]);
    expect(() => parseMeasureArgs(['--route', 'bench', '--ozone-platform', 'wayland'])).toThrow(/--ozone-platform takes only x11/);
    expect(() => parseMeasureArgs(['--route', 'bench', '--ozone-platform'])).toThrow(/--ozone-platform needs a value/);
  });
});

describe('measureChrome: the flight summary line (ruling P9)', () => {
  test('frame p95, draw calls max and main p95, n/a where a field is missing', () => {
    expect(flightLine({ frames: { p95: 16.667 }, drawCalls: { max: 84 }, main: { p95: 2.5 } })).toBe('frame p95 16.667 ms, draw calls max 84, main p95 2.5 ms');
    expect(flightLine({ frames: {} })).toBe('frame p95 n/a, draw calls max n/a, main p95 n/a');
    expect(flightLine(null)).toBe('frame p95 n/a, draw calls max n/a, main p95 n/a');
  });
});

describe('measureChrome: the result poll never hangs (Task 2 review, Important 1)', () => {
  const never = () => new Promise<never>(() => undefined);
  const fast = { pollMs: 1, callTimeoutMs: 20, timeoutMs: 60_000 };

  test('withTimeout passes a value through and rejects a promise that never settles', async () => {
    await expect(withTimeout(Promise.resolve(7), 20, 'x')).resolves.toBe(7);
    await expect(withTimeout(never(), 20, 'Runtime.evaluate')).rejects.toThrow(/Runtime\.evaluate timed out after 20 ms/);
  });

  test('pollResult returns the first non-null result', async () => {
    const reads = [null, null, '{"verdict":"pass"}'];
    await expect(pollResult({ ...fast, read: async () => reads.shift() ?? null, dead: () => null })).resolves.toBe('{"verdict":"pass"}');
  });

  test('a read that never settles (the closed socket) is bounded, and a dead Chrome then fails the poll', async () => {
    let calls = 0;
    const t0 = Date.now();
    await expect(pollResult({ ...fast, read: () => { calls++; return never(); }, dead: () => (calls > 0 ? 'Chrome exited (null) during the run' : null) }))
      .rejects.toThrow(/Chrome exited/);
    expect(calls).toBe(1);
    expect(Date.now() - t0).toBeLessThan(5000);
  });

  test('a dead page is refused before any read', async () => {
    let calls = 0;
    await expect(pollResult({ ...fast, read: async () => { calls++; return null; }, dead: () => 'the page crashed (Inspector.targetCrashed)' }))
      .rejects.toThrow(/targetCrashed/);
    expect(calls).toBe(0);
  });

  test('the overall timeout still fires when every read hangs, and names the last read error', async () => {
    await expect(pollResult({ pollMs: 1, callTimeoutMs: 10, timeoutMs: 60, read: never, dead: () => null }))
      .rejects.toThrow(/no result within 60 ms; last read error: Runtime\.evaluate timed out after 10 ms/);
    await expect(pollResult({ pollMs: 1, callTimeoutMs: 10, timeoutMs: 30, read: () => Promise.reject(new Error('page error: boom')), dead: () => null }))
      .rejects.toThrow(/last read error: page error: boom/);
  });

  test('watchPage: Chrome exiting, the target crashing or DevTools detaching mark the page lost and reject `lost`', async () => {
    const fake = () => {
      const listeners = new Map<string, (p: Record<string, unknown>) => void>();
      const proc = Object.assign(new EventEmitter(), { exitCode: null as number | null, signalCode: null as string | null });
      return { cdp: { on: (m: string, fn: (p: Record<string, unknown>) => void) => { listeners.set(m, fn); } }, listeners, proc };
    };
    {
      const f = fake();
      const w = watchPage(f.cdp, f.proc as unknown as ChildProcess);
      expect(w.dead()).toBeNull();
      f.listeners.get('Inspector.targetCrashed')!({});
      expect(w.dead()).toMatch(/crashed/);
      await expect(w.lost).rejects.toThrow(/crashed/);
    }
    {
      const f = fake();
      const w = watchPage(f.cdp, f.proc as unknown as ChildProcess);
      f.proc.exitCode = 0;
      f.proc.emit('exit', 0, null);
      expect(w.dead()).toMatch(/Chrome exited/);
      await expect(w.lost).rejects.toThrow(/Chrome exited/);
    }
    {
      const f = fake();
      const w = watchPage(f.cdp, f.proc as unknown as ChildProcess);
      f.listeners.get('Inspector.detached')!({ reason: 'target_closed' });
      expect(w.dead()).toMatch(/detached.*target_closed/);
    }
    {
      const f = fake();
      const w = watchPage(f.cdp, f.proc as unknown as ChildProcess);
      f.proc.signalCode = 'SIGKILL';
      expect(w.dead()).toMatch(/Chrome exited/);
    }
  });
});

describe('measureChrome: the leg run\'s errors and warnings (SP7f §10; SP7d Task 8\'s M-1 to M-3)', () => {
  /** A unit's page JSON with every part of its band at the band's middle, and its own display interval. */
  const inBand = (unit: BenchUnit, displayIntervalMs = 4.166): Record<string, unknown> => {
    const page: Record<string, unknown> = { route: 'bench=medium', unit, displayIntervalMs };
    for (const [part, [lo, hi]] of Object.entries(BENCH_UNIT_BANDS[unit])) {
      const path = BENCH_PART_PATHS[part]!;
      let o = page;
      for (const k of path.slice(0, -1)) o = (o[k] ??= {}) as Record<string, unknown>;
      o[path.at(-1)!] = (lo + hi) / 2;
    }
    return page;
  };
  /** The same page with its unit's first band part past the band's top. */
  const outOfBand = (unit: BenchUnit): Record<string, unknown> => {
    const page = inBand(unit);
    const [part, [, hi]] = Object.entries(BENCH_UNIT_BANDS[unit])[0]!;
    const path = BENCH_PART_PATHS[part]!;
    let o = page;
    for (const k of path.slice(0, -1)) o = o[k] as Record<string, unknown>;
    o[path.at(-1)!] = hi + 1;
    return page;
  };
  /**
   * A fake page per unit: each run of `unit` answers the next of `answers[unit]` (a JSON, or an Error thrown); `dead`
   * is the page's state after each call (`PageWatch.dead`), null by default.
   */
  const fakeIo = (answers: Partial<Record<BenchUnit, ReadonlyArray<unknown>>>, dead: (calls: readonly BenchUnit[]) => string | null = () => null): LegIo & { readonly calls: BenchUnit[] } => {
    const calls: BenchUnit[] = [];
    return {
      calls,
      dead: () => dead(calls),
      run: async (unit) => {
        const k = calls.filter((c) => c === unit).length;
        calls.push(unit);
        const a = answers[unit]?.[k];
        if (a === undefined) throw new Error(`no answer ${k} for ${unit}`);
        if (a instanceof Error) throw a;
        return JSON.stringify(a);
      },
    };
  };

  test('a leg run with sound (SP8c1 spec §9): each unit\'s problem is printed after it, goes into the file and makes the exit code 1; a silent run looks for none', async () => {
    const page = (unit: BenchUnit, block: 'stream' | 'edit', played: number): Record<string, unknown> => {
      const p = inBand(unit);
      return { ...p, [block]: { ...(p[block] as object | undefined), sound: { asked: 100, played } } };
    };
    const answers = { 'L0-L6': [page('L0-L6', 'stream', 100)], 'L7-L14': [page('L7-L14', 'edit', 99)], LW: [inBand('LW')] };
    const log: string[] = [];
    const r = await runLegs(fakeIo(answers), ['L0-L6', 'L7-L14', 'LW'], (l) => log.push(l), soundProblem);
    expect(Object.keys(r.soundProblems ?? {})).toEqual(['L7-L14']);
    const said = log.findIndex((l) => l.includes('99 of 100'));
    expect(said).toBeGreaterThan(log.findIndex((l) => l.startsWith('L7-L14:')));
    expect(said).toBeLessThan(log.findIndex((l) => l.startsWith('LW:')));
    expect(legExitCode(r)).toBe(1);
    expect(legRunFile(r, ['L0-L6', 'L7-L14', 'LW'], {} as Parameters<typeof legRunFile>[2])).toMatchObject({ soundProblems: r.soundProblems });
    const silent = await runLegs(fakeIo(answers), ['L0-L6', 'L7-L14', 'LW']);
    expect(silent).not.toHaveProperty('soundProblems');
    expect(legExitCode(silent)).toBe(0);
  });

  test('a unit that publishes { error } is run once more; erring again it is in errors, out of band, the other units still run, and the exit code is 1 (M-2)', async () => {
    const io = fakeIo({ 'L0-L6': [inBand('L0-L6')], LW: [{ route: 'bench=medium', error: 'boom' }, { route: 'bench=medium', error: 'boom again' }], L15: [inBand('L15')] });
    const log: string[] = [];
    const r = await runLegs(io, ['L0-L6', 'LW', 'L15'], (l) => log.push(l));
    expect(io.calls).toEqual(['L0-L6', 'LW', 'LW', 'L15']);
    expect(r.errors).toEqual({ LW: 'boom again' });
    expect(r.bandVerdicts.LW!.inBand).toBe(false);
    expect(r.bandVerdicts.LW!.rerun).toBe(true);
    expect(r.firstRuns.LW).toEqual({ route: 'bench=medium', error: 'boom' });
    expect(r.units.LW).toEqual({ route: 'bench=medium', error: 'boom again' });
    expect([r.bandVerdicts['L0-L6']!.inBand, r.bandVerdicts.L15!.inBand]).toEqual([true, true]);
    expect(Object.keys(r.units)).toEqual(['L0-L6', 'LW', 'L15']);
    expect(legExitCode(r)).toBe(1);
    expect(log.some((l) => l.startsWith('LW: error again: boom again'))).toBe(true);
    // A live page that gave no result (the poll's timeout) is the unit's error too.
    const late = await runLegs(fakeIo({ 'L0-L6': [new Error('no result within 25 min'), new Error('no result within 25 min')] }), ['L0-L6']);
    expect(late.errors).toEqual({ 'L0-L6': 'no result within 25 min' });
    expect(legExitCode(late)).toBe(1);
  });

  test('a page or Chrome lost stops the leg run: it rejects with the reason and runs no later unit (Step 3b, tools-runlegs)', async () => {
    // The tab crashed during LW: LW is not re-run against the dead target, and L15 never runs.
    const crashed = fakeIo(
      { 'L0-L6': [inBand('L0-L6')], LW: [new Error('no result: the page crashed (Inspector.targetCrashed)')], L15: [inBand('L15')] },
      (calls) => (calls.includes('LW') ? 'the page crashed (Inspector.targetCrashed)' : null),
    );
    await expect(runLegs(crashed, ['L0-L6', 'LW', 'L15'])).rejects.toThrow(/LW: the page can no longer answer \(the page crashed \(Inspector\.targetCrashed\)\); the leg run stops: no result: the page crashed/);
    expect(crashed.calls).toEqual(['L0-L6', 'LW']);
    // Chrome exited between two units: the next unit does not start.
    const exited = fakeIo({ 'L0-L6': [inBand('L0-L6')], LW: [inBand('LW')] }, (calls) => (calls.length > 0 ? 'Chrome exited (0) during the run' : null));
    await expect(runLegs(exited, ['L0-L6', 'LW'])).rejects.toThrow(/LW: the page can no longer answer \(Chrome exited \(0\) during the run\); the leg run stops/);
    expect(exited.calls).toEqual(['L0-L6']);
  });

  /** The error a leg run rejects with. */
  const lostOf = async (run: Promise<unknown>): Promise<LegRunLost> => {
    const e = await run.then(() => null, (x: unknown) => x);
    expect(e).toBeInstanceOf(LegRunLost);
    return e as LegRunLost;
  };
  const DEAD = 'the page crashed (Inspector.targetCrashed)';

  test('a leg run that loses its page rejects with the units it had measured (SP7f rulings R64)', async () => {
    // LW reads out of band, and the page is lost while it runs again: its first JSON is kept, and it is no unit measured.
    const io = fakeIo({ 'L0-L6': [inBand('L0-L6')], LW: [outOfBand('LW'), new Error('gone')] }, (calls) => (calls.length > 2 ? DEAD : null));
    const e = await lostOf(runLegs(io, ['L0-L6', 'LW', 'L15']));
    expect([e.unit, e.why]).toEqual(['LW', DEAD]);
    expect(e.run.units).toEqual({ 'L0-L6': inBand('L0-L6') });
    expect(e.run.firstRuns).toEqual({ LW: outOfBand('LW') });
    expect(Object.keys(e.run.bandVerdicts)).toEqual(['L0-L6']);
    // Lost before anything was measured: nothing to write.
    expect((await lostOf(runLegs(fakeIo({}, () => DEAD), ['L0-L6']))).measured).toBe(false);
    expect(e.measured).toBe(true);
  });

  test('the file of a lost leg run has a name of its own and passes for no whole run: G1 and F2 refuse it, and every key of it is stale (SP7f rulings R64)', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'lost-legs-'));
    try {
      const git = (...args: string[]): void => {
        const r = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...args], { cwd: dir, encoding: 'utf8' });
        expect(r.status, r.stderr).toBe(0);
      };
      mkdirSync(join(dir, 'src/sim'), { recursive: true });
      writeFileSync(join(dir, 'index.html'), '<script type="module" src="/src/main.ts"></script>\n');
      writeFileSync(join(dir, 'src/main.ts'), "import { a } from './sim/a';\nexport const m = a;\n");
      writeFileSync(join(dir, 'src/sim/a.ts'), 'export const a = 1;\n');
      git('init', '-q');
      git('add', '.');
      git('commit', '-q', '-m', 'base');
      const map = buildImpactMap(dir);
      const tool = toolFields({
        loadAvg1Before: 0.3, loadAvg1After: 0.4, chromeVersion: 'Chrome', shaderCache: 'cold', ozonePlatform: 'wayland', paceProbeMs: 4.166,
        window: { left: 0, top: 0, width: 1920, height: 1080, windowState: 'fullscreen' }, viewport: { innerWidth: 1920, innerHeight: 1080, devicePixelRatio: 1 },
        consoleErrors: [], provenance: cellProvenance(dir, map, BENCH_UNITS, { renderer: 'r', panelHz: 240 }),
      });
      // Every unit but the last measured, on the same tree: as near a whole run as a lost one comes.
      const answers = Object.fromEntries(BENCH_UNITS.map((u) => [u, [inBand(u)]]));
      const e = await lostOf(runLegs(fakeIo(answers, (calls) => (calls.length === 4 ? DEAD : null)), BENCH_UNITS));
      const whole = await runLegs(fakeIo(answers), BENCH_UNITS);
      const file = JSON.parse(JSON.stringify(lostRunFile(e, BENCH_UNITS, tool))) as Record<string, unknown>;
      expect(file.lost).toEqual({ unit: 'L15', why: DEAD });
      expect(file).toMatchObject({ measuredBy: 'measureChrome', selectedLegs: [...BENCH_UNITS], units: e.run.units });
      expect(Object.keys(e.run.units)).toEqual(BENCH_UNITS.slice(0, 4));
      // G1's and F2's own check of the files they gate, and the end of the run that nobody read.
      expect(legRunProblem(file)).not.toBeNull();
      expect(screenFailures(file)).toEqual(['no window recorded', 'no viewport recorded']);
      // In a committed cell's place, the whole run's file of the same tree stands; the lost one's never does.
      const cells = [{ file: 'cell.json', keys: BENCH_UNITS }];
      writeFileSync(join(dir, 'cell.json'), JSON.stringify(legRunFile(whole, BENCH_UNITS, tool)));
      expect(staleCells(dir, map, cells)).toEqual([]);
      writeFileSync(join(dir, 'cell.json'), JSON.stringify(file));
      expect(staleCells(dir, map, cells)).toEqual(BENCH_UNITS.map((key) => ({ file: 'cell.json', key, reason: 'fingerprint' })));
      // Nor does it take the place of a whole leg run's file.
      const a = parseMeasureArgs(['--route', 'bench', '--legs', 'L15']);
      expect(lostOutputName(a)).toBe('bench-iris-chrome-legs-L0-L6+L15-lost.json');
      expect(lostOutputName(a)).not.toBe(outputName(a));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test('a unit out of band then in band keeps its first JSON in firstRuns and exits 0; an error then in band too', async () => {
    const r = await runLegs(fakeIo({ 'L0-L6': [outOfBand('L0-L6'), inBand('L0-L6')], LR: [{ error: 'once' }, inBand('LR')] }), ['L0-L6', 'LR']);
    expect(r.firstRuns).toEqual({ 'L0-L6': outOfBand('L0-L6'), LR: { error: 'once' } });
    expect(r.units).toEqual({ 'L0-L6': inBand('L0-L6'), LR: inBand('LR') });
    expect(r.bandVerdicts['L0-L6']).toEqual({ unit: 'L0-L6', inBand: true, outside: [], rerun: true });
    expect(r.errors).toEqual({});
    expect(legExitCode(r)).toBe(0);
    // Out of band twice: data, never a gate (SP7d spec §6.2): exit 0.
    const twice = await runLegs(fakeIo({ 'L0-L6': [outOfBand('L0-L6'), outOfBand('L0-L6')] }), ['L0-L6']);
    expect(twice.bandVerdicts['L0-L6']!.inBand).toBe(false);
    expect(legExitCode(twice)).toBe(0);
  });

  test('intervals holds each unit\'s own displayIntervalMs, and the warnings use it (M-3)', async () => {
    const r = await runLegs(fakeIo({ 'L0-L6': [inBand('L0-L6', 4.166)], LW: [inBand('LW', 6.96)], L15: [{ error: 'a' }, { error: 'b' }] }), ['L0-L6', 'LW', 'L15']);
    expect(r.intervals).toEqual({ 'L0-L6': 4.166, LW: 6.96, L15: null });
    const clean = { loadAvg1After: 0.4, window: { left: 0, top: 0, width: 1920, height: 1080, windowState: 'fullscreen' }, viewport: { innerWidth: 1920, innerHeight: 1080, devicePixelRatio: 1 }, consoleErrors: [], nativeWayland: false } as const;
    const w = endOfRunWarnings({ ...clean, displayIntervalMs: null, unitIntervals: r.intervals }, 'cell');
    expect(w).toHaveLength(1);
    expect(w[0]).toMatch(/^LW's own displayIntervalMs: the display interval is 6\.960 ms.*HDMI-1.*; rerun this cell$/);
    expect(endOfRunWarnings({ ...clean, displayIntervalMs: null, unitIntervals: { 'L0-L6': 4.166 } }, 'cell')).toEqual([]);
  });

  test('one helper builds the tool fields for the whole script and the leg run: the same keys (M-1)', async () => {
    const tool = toolFields({
      loadAvg1Before: 0.3, loadAvg1After: 0.4, chromeVersion: 'Chrome', shaderCache: 'cold', ozonePlatform: 'wayland', paceProbeMs: 4.166,
      window: {}, viewport: { innerWidth: 1920, innerHeight: 1080, devicePixelRatio: 1 }, consoleErrors: ['x'], provenance: null,
    });
    expect(tool.measuredBy).toBe('measureChrome');
    const run = await runLegs(fakeIo({ 'L0-L6': [inBand('L0-L6')] }), ['L0-L6']);
    const script = scriptFile({ route: 'bench=medium', stream: {} }, tool);
    const legs = legRunFile(run, ['L0-L6'], tool);
    const toolKeys = Object.keys(tool).sort();
    expect(Object.keys(script).filter((k) => !['route', 'stream'].includes(k)).sort()).toEqual(toolKeys);
    expect(Object.keys(legs).filter((k) => !['selectedLegs', 'units', 'bandVerdicts', 'intervals', 'errors', 'firstRuns'].includes(k)).sort()).toEqual(toolKeys);
    // The tool's fields win over a page's own of the same name; the leg run's file names its units, verdicts, intervals and errors.
    expect(scriptFile({ measuredBy: 'page' }, tool).measuredBy).toBe('measureChrome');
    expect(legs).toMatchObject({ selectedLegs: ['L0-L6'], units: run.units, bandVerdicts: run.bandVerdicts, intervals: run.intervals, errors: {} });
    expect('firstRuns' in legs).toBe(false);
  });
});

describe('measureChrome: --route link, frames at a link (SP7f §10)', () => {
  const linkArgs = ['--route', 'link', '--link', '/?at=-128,-23&y=64.5&yaw=80.8&pitch=-5.2&profile=cave_heavy', '--name', 'wallFront5', '--rd', '12'];

  test('it parses; it refuses a missing --link, --name or --rd, an RD other than 12 or 16, and the three off the link route', () => {
    const a = parseMeasureArgs(linkArgs);
    expect([a.route, a.link, a.name, a.rd]).toEqual(['link', '/?at=-128,-23&y=64.5&yaw=80.8&pitch=-5.2&profile=cave_heavy', 'wallFront5', 12]);
    expect(parseMeasureArgs([...linkArgs.slice(0, -1), '16']).rd).toBe(16);
    const without = (flag: string): string[] => { const i = linkArgs.indexOf(flag); return [...linkArgs.slice(0, i), ...linkArgs.slice(i + 2)]; };
    expect(() => parseMeasureArgs(without('--link'))).toThrow('--route link needs --link <path>, --name <id> and --rd 12|16');
    expect(() => parseMeasureArgs(without('--name'))).toThrow('--route link needs --link <path>, --name <id> and --rd 12|16');
    expect(() => parseMeasureArgs(without('--rd'))).toThrow('--route link needs --link <path>, --name <id> and --rd 12|16');
    expect(() => parseMeasureArgs([...linkArgs.slice(0, -1), '14'])).toThrow('--rd must be 12 or 16, not 14');
    expect(() => parseMeasureArgs(['--route', 'link', '--link', 'at=1,2', '--name', 'x', '--rd', '12'])).toThrow('--link must be a page path starting with /?, not at=1,2');
    expect(() => parseMeasureArgs(['--route', 'link', '--link', '/?at=1,2', '--name', '../x', '--rd', '12'])).toThrow('--name must be letters, digits and -, not ../x');
    expect(() => parseMeasureArgs(['--route', 'bench', '--rd', '12'])).toThrow('--link, --name and --rd apply to --route link only');
    expect(() => parseMeasureArgs(['--route', 'flight', '--name', 'x'])).toThrow('--link, --name and --rd apply to --route link only');
    expect(() => parseMeasureArgs([...linkArgs, '--workers', '4'])).toThrow('--workers 4 applies to --route flight or bench only');
    expect(() => parseMeasureArgs([...linkArgs, '--renderer', 'batch'])).toThrow('--renderer does not apply to --route link');
  });

  test('the page is the link with the hook and the RD; the file is frames-<gpu>-chrome-<name>-rd<rd>.json, never a gated cell', () => {
    const a = parseMeasureArgs(linkArgs);
    expect(linkPath(a)).toBe('/?at=-128%2C-23&y=64.5&yaw=80.8&pitch=-5.2&profile=cave_heavy&wiTest=1&rd=12');
    // The link's own rd is replaced by --rd.
    expect(linkPath(parseMeasureArgs(['--route', 'link', '--link', '/?at=1,2&rd=8', '--name', 'x', '--rd', '16']))).toBe('/?at=1%2C2&rd=16&wiTest=1');
    // The world page reads the link's pose and the RD from it (`parseWorldQuery`).
    expect(parseWorldQuery(new URLSearchParams(linkPath(a).slice(1)))).toMatchObject({ at: { x: -128, z: -23 }, y: 64.5, rd: 12 });
    // A review link as the spec's §12 writes it (`sp7fLink`): its fragment (the profile and seed) is kept as it is.
    const hash = '#eyJwYXRjaCI6e30sInByb2ZpbGUiOiJjYXZlX2hlYXZ5Iiwic2VlZCI6IjQyIiwidiI6MSwidmlldyI6eyJicHAiOjY0LCJsYXllciI6ImJpb21lIiwieCI6MCwieiI6MH19';
    const spec = parseMeasureArgs(['--route', 'link', '--link', `/?at=-128,-23&y=64.5&yaw=80.8&pitch=-5.2&rd=12${hash}`, '--name', 'wallFront5', '--rd', '16']);
    expect(linkPath(spec)).toBe(`/?at=-128%2C-23&y=64.5&yaw=80.8&pitch=-5.2&rd=16&wiTest=1${hash}`);
    expect(new URL(linkPath(spec), 'http://localhost/').hash).toBe(hash);
    expect(outputName(a)).toBe('frames-iris-chrome-wallFront5-rd12.json');
    expect(outputName(parseMeasureArgs([...linkArgs.slice(0, -1), '16', '--gpu', 'rtx']))).toBe('frames-rtx-chrome-wallFront5-rd16.json');
    expect(provenanceKeys(a)).toEqual([]);
    expect(shaderCacheOf(a)).toBe('cold');
  });

  test('linkFrames: the p95 and the count over 33 ms of the rAF intervals, and the intervals', () => {
    const intervals = [...Array.from({ length: 2280 }, () => 4.166), ...Array.from({ length: 119 }, () => 8.33), 40];
    const f = linkFrames(intervals, null);
    expect(f.frameP95).toBeCloseTo(4.166, 9);
    expect(f.over33).toBe(1);
    expect(f.frames).toEqual(intervals);
    expect(linkFrames([...Array.from({ length: 2000 }, () => 4.166), ...Array.from({ length: 400 }, () => 16.66)], null).frameP95).toBeCloseTo(16.66, 9);
    expect(linkFrames([], 4.166)).toEqual({ frameP95: null, over33: 0, frames: [] });
  });

  test('linkFrames reads G1\'s statistic: p95 and over33 on the frame times snapped to the probe\'s interval; the raw frames kept (Step 3b)', () => {
    // A 4-interval frame read 16.76 raw at 240 Hz snaps to 4 × 4.166 = 16.664: G1 passes it (≤ 16.7) where the raw read fails.
    const jittered = [...Array.from({ length: 2000 }, () => 4.166), ...Array.from({ length: 400 }, () => 16.76)];
    const f = linkFrames(jittered, 4.166);
    expect(f.frameP95).toBeCloseTo(16.664, 9);
    expect(f.frames).toEqual(jittered);
    expect(linkFrames(jittered, null).frameP95).toBeCloseTo(16.76, 9);
    // An 8-interval frame at 60 Hz arriving at 32.6 ms snaps to 2 × 16.667 = 33.334 and counts in over33, as G1 counts it.
    expect(linkFrames([16.667, 32.6, 16.667], 16.667).over33).toBe(1);
    expect(linkFrames([16.667, 32.6, 16.667], null).over33).toBe(0);
    // A delta more than 1 ms from every multiple stays as read.
    expect(linkFrames([40], 4.166)).toEqual({ frameP95: 40, over33: 1, frames: [40] });
  });

  test('the tool\'s snap mirrors src\'s snapFrameTime on a table of deltas (tools cannot import src/)', () => {
    const deltas = [0, 0.5, 3.2, 4.166, 5.2, 8.3, 12.5, 16.664, 16.76, 17.7, 20, 32.6, 33, 33.4, 34.5, 40, 100, Number.NaN, Number.POSITIVE_INFINITY];
    for (const interval of [4.166, 6.944, 16.667, 0, -1, Number.NaN]) {
      for (const d of deltas) expect(Object.is(snapFrameMs(d, interval), snapFrameTime(d, interval)), `${d} at ${interval}`).toBe(true);
    }
  });
});

describe('measureChrome: the link\'s wait fails fast and waits for the reveals (Step 3b, tools-link-ready)', () => {
  const at = (rd: number, filled: number, revealActive: number): LinkState => ({ failed: null, attach: null, rd, filled, revealActive });
  const unattached: LinkState = { failed: null, attach: '__wiTest: the world page is not attached yet (it attaches after the reveal)', rd: null, filled: null, revealActive: null };
  /** A fake link page: each read answers the next state of `script` (the last one repeated), on a fake clock `sleep` moves. */
  const fakeLink = (script: readonly LinkState[], dead: (reads: number) => string | null = () => null) => {
    let clock = 0;
    let reads = 0;
    return {
      get reads() { return reads; },
      get clock() { return clock; },
      read: async () => script[Math.min(reads++, script.length - 1)]!,
      dead: () => dead(reads),
      sleep: async (ms: number) => { clock += ms; },
      now: () => clock,
    };
  };

  test('linkProblem: a clamped rd() names it; a failed page names its text; an unattached hook past its bound names its message', () => {
    expect(linkProblem(at(8, 8, 0), 16, 0, LINK_WAIT.attachMs)).toBe(
      "the page runs at rd() 8, not the requested RD 16 (the page clamped ?rd under a smaller store reservation's cap)",
    );
    expect(linkProblem(at(16, 16, 0), 16, 0, LINK_WAIT.attachMs)).toBeNull();
    expect(linkProblem(at(16, 9, 2), 16, 0, LINK_WAIT.attachMs)).toBeNull();
    expect(linkProblem({ ...unattached, failed: 'The world stopped. WorkerFailed' }, 16, 0, LINK_WAIT.attachMs)).toBe('the page failed: The world stopped. WorkerFailed');
    expect(linkProblem(unattached, 16, LINK_WAIT.attachMs, LINK_WAIT.attachMs)).toBeNull();
    expect(linkProblem(unattached, 16, LINK_WAIT.attachMs + 1, LINK_WAIT.attachMs)).toBe(
      'the test hook did not attach within 2 min: __wiTest: the world page is not attached yet (it attaches after the reveal)',
    );
  });

  test('a clamped RD fails at its first attached read, naming rd(), not after the 10-minute bound', async () => {
    const io = fakeLink([unattached, at(8, 3, 1)]);
    await expect(waitLinkReady(io, 16)).rejects.toThrow(/rd\(\) 8, not the requested RD 16/);
    expect(io.reads).toBe(2);
  });

  test('ready only once the disc is filled at rd(), a reveal has started, and the reveals have ended', async () => {
    // The second state is what the old single sample took as ready: filled, and no reveal started yet.
    const script = [unattached, at(16, 10, 0), at(16, 16, 0), at(16, 16, 0), at(16, 16, 3), at(16, 16, 1), at(16, 16, 0)];
    const io = fakeLink(script);
    await waitLinkReady(io, 16);
    expect(io.reads).toBe(script.length);
  });

  test('no reveal starts within REVEAL_START_MS: ready after that bound (a link with no spring in its simulation distance)', async () => {
    const io = fakeLink([at(12, 12, 0)]);
    await waitLinkReady(io, 12);
    expect(LINK_WAIT.revealStartMs).toBe(3000);
    expect(io.clock).toBeGreaterThanOrEqual(LINK_WAIT.pollMs + LINK_WAIT.revealStartMs);
    expect(io.clock).toBeLessThanOrEqual(LINK_WAIT.pollMs + LINK_WAIT.revealStartMs + LINK_WAIT.revealPollMs);
  });

  test('a disc that unfills starts the wait for a reveal again (SP7f rulings R64)', async () => {
    // Filled once, unfilled for 6 polls, longer than the bound, then filled for good; no reveal ever starts.
    const io = fakeLink([at(12, 12, 0), ...Array<LinkState>(6).fill(at(12, 11, 0)), at(12, 12, 0)]);
    await waitLinkReady(io, 12);
    // From the refill on, the whole bound again.
    expect(io.clock).toBeGreaterThanOrEqual(LINK_WAIT.pollMs * 7 + LINK_WAIT.revealStartMs);
  });

  test('a failed page fails at once with its text; an unattached hook fails past its bound with its message', async () => {
    const failed = fakeLink([{ ...unattached, failed: 'The world stopped. The store is full' }]);
    await expect(waitLinkReady(failed, 16)).rejects.toThrow('the page failed: The world stopped. The store is full');
    expect(failed.reads).toBe(1);
    const silent = fakeLink([unattached]);
    await expect(waitLinkReady(silent, 16)).rejects.toThrow(/^the test hook did not attach within 2 min: __wiTest: the world page is not attached yet/);
    expect(silent.clock).toBeLessThan(LINK_WAIT.timeoutMs);
  });

  test('a page lost fails at once; a disc never filled fails at the overall bound', async () => {
    const lost = fakeLink([unattached], (reads) => (reads >= 1 ? 'Chrome exited (0) during the run' : null));
    await expect(waitLinkReady(lost, 16)).rejects.toThrow('no result: Chrome exited (0) during the run');
    expect(lost.reads).toBe(1);
    const slow = fakeLink([at(16, 15, 0)]);
    await expect(waitLinkReady(slow, 16)).rejects.toThrow('no result within 10 min');
  });

  test('LINK_STATE reads the hook, a throwing hook\'s message and a failure panel\'s text in the page', () => {
    const page = (wiTest: unknown, panels: Record<string, { hidden?: boolean; textContent: string }> = {}) => runInNewContext(LINK_STATE, {
      window: wiTest === undefined ? {} : { __wiTest: wiTest },
      document: { getElementById: (id: string) => panels[id] ?? null },
    }) as LinkState;
    expect(page({ rd: () => 8, filled: () => 8, revealActive: () => 0 })).toEqual(at(8, 8, 0));
    const throwing = () => { throw new Error('__wiTest: the world page is not attached yet (it attaches after the reveal)'); };
    expect(page({ rd: throwing, filled: throwing, revealActive: throwing })).toEqual(unattached);
    expect(page(undefined).attach).toMatch(/no __wiTest hook/);
    expect(page({ rd: throwing, filled: throwing, revealActive: throwing }, { 'world-failed': { textContent: 'The world stopped.  WorkerFailed \n Copy details' } }).failed)
      .toBe('The world stopped. WorkerFailed Copy details');
    expect(page(undefined, { 'loading-fail': { hidden: true, textContent: 'x' } }).failed).toBeNull();
    expect(page(undefined, { 'loading-fail': { hidden: false, textContent: 'Loading failed' } }).failed).toBe('Loading failed');
    expect(page(undefined, { 'error-screen': { textContent: 'WebGL2 is not available' } }).failed).toBe('WebGL2 is not available');
  });
});
