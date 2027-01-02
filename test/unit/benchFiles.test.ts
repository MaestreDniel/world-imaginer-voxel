import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import {
  enterFileFailures, floodFigures, legRunProblem, paintFailures, pasteFailures, pasteGateOf, persistFailures, revealFigures, screenFailures, type EnterFileOf, type FloodOf,
  type PaintOf, type PasteOf, type PersistOf, type RevealOf,
} from '../harness/benchFiles';
import { BENCH_UNITS, type BenchUnit } from '../harness/browserMap';
import { unitBandVerdict } from '../tools/measureChrome';
import { ANISOTROPY } from '../../src/textures/look';

/** The RTX cells measured in SP6a (SP6b and SP7a measure no RTX cell, SP6b spec §12.6, SP7a spec §13.6). */
const ASSETS_SP6A = new URL('../../docs/superpowers/specs/assets/sp6a/', import.meta.url);
/** SP7b's cells (SP7b spec §1.3, §13.4): the sim = RD run and SP7b's RTX bench cell (both recorded). */
const ASSETS_SP7B = new URL('../../docs/superpowers/specs/assets/sp7b/', import.meta.url);
/** SP7c's cells (SP7c spec §12.3): the RTX bench file's fourth choice. */
const ASSETS_SP7C = new URL('../../docs/superpowers/specs/assets/sp7c/', import.meta.url);
/** SP7d's cells (SP7d spec §6.3, Task 26): the RTX bench file's third choice. */
const ASSETS_SP7D = new URL('../../docs/superpowers/specs/assets/sp7d/', import.meta.url);
/** SP7f's cells (SP7f spec §10, Task 23): the leg run that `benchUnitBands.ts` cites and the whole script beside it are read from here. */
const ASSETS_SP7F = new URL('../../docs/superpowers/specs/assets/sp7f/', import.meta.url);
/** SP7e's cells (SP7e spec §14, Task 55), all four gated ones: a cell not re-measured since is read from here. */
const ASSETS_SP7E = new URL('../../docs/superpowers/specs/assets/sp7e/', import.meta.url);
/** The gated Iris Xe Chrome cells, re-measured with SP8a's painted blocks (SP8a spec §9, Task 25): a cell not re-measured since. */
const ASSETS_SP8A = new URL('../../docs/superpowers/specs/assets/sp8a/', import.meta.url);
/** The same cells measured on SP8b1's world (SP8b1 spec §7): a cell not re-measured since. */
const ASSETS_SP8B1 = new URL('../../docs/superpowers/specs/assets/sp8b1/', import.meta.url);
/**
 * The same cells measured on SP8c1's code (SP8c1 spec §9), once they are committed; the run with sound, `-sound`, is not read. A gated read takes
 * `assets/sp8c1/<file>` when that file is there, else `assets/sp8b1/<file>`, else `assets/sp8a/<file>`, else `assets/sp7e/<file>`; older copies in
 * `assets/sp7f/`, `assets/sp7d/`, `assets/sp7c/`, `assets/sp7b/`, `assets/sp7a/` and `assets/sp6b/` are not read.
 */
const ASSETS_SP8C1 = new URL('../../docs/superpowers/specs/assets/sp8c1/', import.meta.url);
/** Where the gated Iris Xe `file` is read: the first of `assets/sp8c1/`, `assets/sp8b1/` and `assets/sp8a/` that holds it, else `assets/sp7e/`. */
const irisDir = (file: string): URL => [ASSETS_SP8C1, ASSETS_SP8B1, ASSETS_SP8A].find((d) => existsSync(new URL(file, d))) ?? ASSETS_SP7E;
const read = <T>(file: string, dir: URL = irisDir(file)): T => JSON.parse(readFileSync(new URL(file, dir), 'utf8')) as T;
/** The RTX bench file: the newest measured, SP8c1's, SP8b1's, SP8a's, SP7e's, SP7f's, SP7d's, SP7c's, else SP7b's (SP7b spec §13.4, recorded), else SP6a's. */
const RTX_BENCH_DIR = [ASSETS_SP8C1, ASSETS_SP8B1, ASSETS_SP8A, ASSETS_SP7E, ASSETS_SP7F, ASSETS_SP7D, ASSETS_SP7C, ASSETS_SP7B].find((d) => existsSync(new URL('bench-rtx-chrome.json', d))) ?? ASSETS_SP6A;

const FULL = { window: { width: 1920, height: 1080, windowState: 'fullscreen' }, viewport: { innerWidth: 1920, innerHeight: 1080, devicePixelRatio: 1 } };

/** Six pairs whose (a) is 100 ms and (b) the given ms: ratios b / 100. */
function enterFile(saved: readonly number[], over: Partial<EnterFileOf> = {}): EnterFileOf {
  const pairs = saved.map((b) => ({ unsaved: { revealMs: 100 }, saved: { revealMs: b } }));
  const pairRatios = saved.map((b) => b / 100);
  const kept = pairRatios.slice(1).sort((x, y) => x - y);
  const m = kept.length >> 1;
  const enterRatio = kept.length % 2 === 1 ? kept[m]! : (kept[m - 1]! + kept[m]!) / 2;
  return { gpu: 'iris', pairs, pairRatios, enterRatio, ...FULL, ...over };
}

describe('the committed browser files\' derived figures (SP5b spec §6.2; final review GOV-4)', () => {
  test('the four gated Iris Xe Chrome cells are read from assets/sp8c1/ when measured there, else from assets/sp8b1/, else from assets/sp8a/, else from assets/sp7e/', () => {
    for (const file of ['bench-iris-chrome.json', 'bench-iris-chrome-w4.json', 'flight-iris-chrome.json', 'enter-iris-chrome.json']) {
      expect(existsSync(new URL(file, ASSETS_SP8A)), `assets/sp8a/${file} (npm run measure:chrome)`).toBe(true);
      const newest = [ASSETS_SP8C1, ASSETS_SP8B1].find((d) => existsSync(new URL(file, d)));
      expect(irisDir(file), file).toBe(newest ?? ASSETS_SP8A);
      expect(existsSync(new URL(file, ASSETS_SP7E)), `assets/sp7e/${file}, the last fallback`).toBe(true);
    }
    expect(irisDir('no-such-cell.json')).toBe(ASSETS_SP7E);
  });

  test('screenFailures: fullscreen 1920 × 1080 and a 1920 × 1080 @ 1 viewport pass; the RTX enter cell\'s end state does not', () => {
    expect(screenFailures(FULL)).toEqual([]);
    expect(screenFailures({ window: { width: 1919, height: 1079, windowState: 'normal' }, viewport: { innerWidth: 1875, innerHeight: 948, devicePixelRatio: 1 } })).toEqual([
      'window normal, not fullscreen', 'window 1919 × 1079, not 1920 × 1080', 'viewport 1875 × 948 @ 1, not 1920 × 1080 @ 1',
    ]);
    expect(screenFailures({})).toEqual(['no window recorded', 'no viewport recorded']);
    expect(screenFailures({ ...FULL, viewport: { innerWidth: 1920, innerHeight: 1080, devicePixelRatio: 2 } })).toEqual(['viewport 1920 × 1080 @ 2, not 1920 × 1080 @ 1']);
  });

  test('enterFileFailures: the gated Iris file passes; the RTX file is not the Iris\'s (SP5c\'s stayed fullscreen)', () => {
    expect(enterFileFailures(read<EnterFileOf>('enter-iris-chrome.json'))).toEqual([]);
    expect(enterFileFailures(read<EnterFileOf>('enter-rtx-chrome.json', ASSETS_SP6A))).toEqual(['gpu rtx, not iris']);
  });

  test('enterFileFailures: six pairs and ratios, each (b) / (a), and `enterRatio` the median of pairRatios[1..5]', () => {
    expect(enterFileFailures(enterFile([150, 105, 104, 102, 106, 108]))).toEqual([]);
    // Five pairs (an older build) and the ratios cut to match.
    const five = enterFile([105, 104, 102, 106, 108]);
    expect(enterFileFailures(five)).toEqual(['5 pairs, not 6', '5 pairRatios, not 6']);
    // A stored ratio that is not its pair's (b) / (a).
    const swapped = enterFile([150, 105, 104, 102, 106, 108]);
    expect(enterFileFailures({ ...swapped, pairRatios: swapped.pairRatios.map((r, i) => (i === 2 ? 1 / r! : r)) })[0]).toMatch(/^pairRatios\[2\] 0\.96\d*, not \(b\) \/ \(a\) 1\.04$/);
    // The ratio of the medians (the statistic before rulings R8), or a median over all six, is refused.
    expect(enterFileFailures({ ...swapped, enterRatio: 1.07 })).toEqual(['enterRatio 1.07, not the median of pairRatios[1..5] 1.05']);
    expect(enterFileFailures({ ...swapped, enterRatio: (1.05 + 1.06) / 2 })).toHaveLength(1);
    // A pair with no (b) reveal: its ratio null, and the median over the other four.
    const missing = enterFile([150, 105, 104, 102, 106, 108]);
    const pairs = missing.pairs.map((p, i) => (i === 5 ? { unsaved: p.unsaved, saved: { revealMs: null } } : p));
    const pairRatios = missing.pairRatios.map((r, i) => (i === 5 ? null : r));
    expect(enterFileFailures({ ...missing, pairs, pairRatios, enterRatio: (1.04 + 1.05) / 2 })).toEqual([]);
    expect(enterFileFailures({ ...missing, pairs, pairRatios: missing.pairRatios, enterRatio: (1.04 + 1.05) / 2 })[0]).toBe('pairRatios[5] 1.08, not (b) / (a) null');
    // Measured on another GPU, or out of fullscreen.
    expect(enterFileFailures(enterFile([150, 105, 104, 102, 106, 108], { gpu: 'rtx' }))).toEqual(['gpu rtx, not iris']);
    expect(enterFileFailures(enterFile([150, 105, 104, 102, 106, 108], { window: { width: 1920, height: 1080, windowState: 'normal' } }))).toEqual(['window normal, not fullscreen']);
  });

  test('persistFailures: the committed bench files\' added parts are their parts\' differences', () => {
    for (const [file, dir] of [['bench-iris-chrome.json', irisDir('bench-iris-chrome.json')], ['bench-iris-chrome-w4.json', irisDir('bench-iris-chrome-w4.json')], ['bench-rtx-chrome.json', RTX_BENCH_DIR]] as const) {
      expect(persistFailures(read<{ persist: PersistOf }>(file, dir).persist), file).toEqual([]);
    }
  });

  test('persistFailures: `over33Added`, `p95AddedMs` and `editVisibleAddedMs` recomputed from L11a-L11d', () => {
    const part = (p95: number, over33: number, editVisibleP95: number | null) => ({ p95, over33, editVisibleP95 });
    const p: PersistOf = {
      L11a: part(4, 1, 20), L11b: part(8, 3, 30), L11c: part(4, 0, 10), L11d: part(4, 1, 40),
      over33Added: 3, p95AddedMs: 2, editVisibleAddedMs: 20,
    };
    expect(persistFailures(p)).toEqual([]);
    expect(persistFailures({ ...p, over33Added: 1 })).toEqual(['over33Added 1, not L11b + L11d − L11a − L11c 3']);
    // L11b's p95 alone (a different statistic) in place of the means' difference.
    expect(persistFailures({ ...p, p95AddedMs: 4 })).toEqual(['p95AddedMs 4, not the "on" mean p95 − the "off" mean 2']);
    expect(persistFailures({ ...p, editVisibleAddedMs: 25 })).toEqual(['editVisibleAddedMs 25, not the "on" mean editVisibleP95 − the "off" mean 20']);
    // A part with no `editVisibleP95`: the difference is null, and a stored number is refused.
    const none = { ...p, L11c: part(4, 0, null) };
    expect(persistFailures({ ...none, editVisibleAddedMs: null })).toEqual([]);
    expect(persistFailures(none)).toEqual(['editVisibleAddedMs 20, not the "on" mean editVisibleP95 − the "off" mean null']);
  });
});

/** A `paste` block with every operation 'ok' and shown: L12b's 28 at 100 + i ms, L12c's 12 at 1,000 + 10 i ms. */
function pasteBlock(over: Partial<PasteOf> = {}): PasteOf {
  const op = (part: string, i: number, pasteVisibleMs: number | null) => ({ op: i % 2 === 0 ? 'paste' : 'undo', part, answer: 'ok', pasteVisibleMs });
  const ops = [
    ...Array.from({ length: 28 }, (_, i) => op('L12b', i, 100 + i)),
    ...Array.from({ length: 12 }, (_, i) => op('L12c', i, 1000 + 10 * i)),
  ];
  const part = (p95: number | null, over33: number, ghostSliceMaxMs: number | null) => ({ p95, over33, ghostSliceMaxMs });
  return {
    L12a: part(4.165, 0, null), L12b: part(4.17, 0, 1.2), L12c: part(8.33, 1, 0.8), L12d: part(5, 2, 2.5),
    ops, timedOut: [], stoppedBy: null, ...over,
  };
}

describe('the committed bench files\' `paste` block and `G2.paste`\'s parts (SP5c spec §10.4, D28)', () => {
  test('pasteGateOf: the six parts from L12a-L12d and L12b\'s and L12c\'s operations', () => {
    const g = pasteGateOf(pasteBlock());
    expect(g.pasteOver33, 'L12b\'s + L12c\'s over33').toBe(1);
    expect(g.sweepOver33, 'L12d\'s over33').toBe(2);
    expect(g.pasteP95AddedMs, 'the largest of L12b-L12d\'s p95 minus L12a\'s').toBeCloseTo(8.33 - 4.165, 9);
    // Nearest rank: the 27th of 28 (ceil(0.95 · 28) = 27), 100 + 26.
    expect(g.housePasteVisibleP95, 'the nearest-rank p95 of L12b\'s 28').toBe(126);
    expect(g.maxPasteVisibleMax, 'L12c\'s largest').toBe(1110);
    expect(g.ghostSliceMaxMs, 'the longest slice of any part').toBe(2.5);
    // L12c\'s and L12d\'s operations do not enter the house\'s p95, nor L12b\'s the maximum.
    const b = pasteBlock();
    const slow = { ...b, ops: b.ops.map((o) => (o.part === 'L12c' ? { ...o, pasteVisibleMs: 5 } : o)) };
    expect(pasteGateOf(slow).housePasteVisibleP95).toBe(126);
    expect(pasteGateOf(slow).maxPasteVisibleMax).toBe(5);
  });

  test('pasteFailures: a whole L12 passes; a stopped, timed-out, short, refused or unshown one does not', () => {
    expect(pasteFailures(pasteBlock())).toEqual([]);
    expect(pasteFailures(pasteBlock({ stoppedBy: 'L12b\'s paste (operation 3): Can\'t paste here' }))).toEqual(['stoppedBy L12b\'s paste (operation 3): Can\'t paste here']);
    expect(pasteFailures(pasteBlock({ timedOut: ['L12c'] }))).toEqual(['timedOut L12c']);
    const b = pasteBlock();
    expect(pasteFailures({ ...b, ops: b.ops.slice(1) })).toEqual(['27 L12b operations, not 28']);
    expect(pasteFailures({ ...b, ops: b.ops.slice(0, -1) })).toEqual(['11 L12c operations, not 12']);
    expect(pasteFailures({ ...b, ops: b.ops.map((o, i) => (i === 3 ? { ...o, answer: 'full' } : o)) })).toEqual(['1 L12b operations not \'ok\'']);
    expect(pasteFailures({ ...b, ops: b.ops.map((o, i) => (i === 30 ? { ...o, pasteVisibleMs: null } : o)) })).toEqual(['1 L12c operations never shown']);
    expect(pasteFailures({ ...b, L12a: { ...b.L12a, p95: null } })).toEqual(['L12a\'s frame p95 not measured']);
    const noSlices = { ...b, L12b: { ...b.L12b, ghostSliceMaxMs: null }, L12c: { ...b.L12c, ghostSliceMaxMs: null }, L12d: { ...b.L12d, ghostSliceMaxMs: null } };
    expect(pasteFailures(noSlices)).toEqual(['no ghost build slice timed']);
    expect(Number.isNaN(pasteGateOf(noSlices).ghostSliceMaxMs), 'a missing figure gates as NaN').toBe(true);
  });

  test('pasteFailures: the committed Iris Xe Chrome bench file\'s L12 ran whole', () => {
    expect(pasteFailures(read<{ paste: PasteOf }>('bench-iris-chrome.json').paste)).toEqual([]);
  });
});

describe('revealFigures: the reveal leg LR\'s block (SP7b spec §13.4, D24)', () => {
  /** A fixture bench's `reveal` block, as `bench.ts`' summarizeBench writes it after a whole LR. */
  const lr = (over: Partial<RevealOf> = {}): { reveal: RevealOf } => ({
    reveal: {
      simDistance: 6, refillMs: 4200, revealP95: 4.17, revealOver33: 0, revealMainP95: 1.9, revealGpuMB: 120.5, revealStepMainP95: 0.31,
      revealWritesPerFrame: { max: 512, mean: 37.5 }, revealUploadKB: 12, revealRemeshes: 41, revealMainKB: 1536, timedOut: [], teleportError: null, ...over,
    },
  });

  test('a whole LR: no failure; G1\'s four parts and the recorded figures as the block holds them', () => {
    expect(revealFigures(lr())).toEqual({
      failures: [],
      gate: { revealP95: 4.17, revealOver33: 0, revealMainP95: 1.9, revealGpuMB: 120.5 },
      recorded: { simDistance: 6, refillMs: 4200, revealStepMainP95: 0.31, revealWritesPerFrame: { max: 512, mean: 37.5 }, revealUploadKB: 12, revealRemeshes: 41, revealMainKB: 1536 },
    });
    // The sim = RD run's block: the same parts, its distance recorded.
    expect(revealFigures(lr({ simDistance: 12, revealOver33: 2 })).gate.revealOver33).toBe(2);
    expect(revealFigures(lr({ simDistance: 12 })).recorded!.simDistance).toBe(12);
  });

  test('a block that cannot be gated: none (a file from before SP7b), a refill at its cap, a failed teleport, a part not measured; a missing part gates as NaN', () => {
    const none = revealFigures({});
    expect([none.failures, none.recorded]).toEqual([['no reveal block (LR)'], null]);
    expect(Object.values(none.gate).every((v) => Number.isNaN(v))).toBe(true);
    expect(revealFigures(lr({ timedOut: ['refill'], refillMs: null })).failures).toEqual(['timedOut refill']);
    expect(revealFigures(lr({ teleportError: 'Error: NO_LANDING' })).failures).toEqual(['teleportError Error: NO_LANDING']);
    const unmeasured = revealFigures(lr({ revealP95: null, revealMainP95: null, revealGpuMB: null }));
    expect(unmeasured.failures).toEqual(['revealP95 not measured', 'revealMainP95 not measured', 'revealGpuMB not measured']);
    expect([Number.isNaN(unmeasured.gate.revealP95), Number.isNaN(unmeasured.gate.revealMainP95), Number.isNaN(unmeasured.gate.revealGpuMB)]).toEqual([true, true, true]);
  });
  test('the committed Iris Xe Chrome bench files\' LR ran whole: the gated cell at the default simulation distance, the sim = RD run at the RD', () => {
    const gated = read<{ reveal?: RevealOf }>('bench-iris-chrome.json');
    expect(revealFigures(gated).failures).toEqual([]);
    expect(gated.reveal!.simDistance).toBe(6);
    const simRd = read<{ rd: number; reveal?: RevealOf }>('bench-iris-chrome-sim-rd.json', ASSETS_SP7B);
    expect(revealFigures(simRd).failures).toEqual([]);
    expect(simRd.reveal!.simDistance).toBe(simRd.rd);
  });
});

describe('floodFigures: the flood leg L15\'s block (SP7c spec §12.3)', () => {
  /** A fixture bench's `flood` block, as `bench.ts`' summarizeBench writes it after a whole L15. */
  const l15 = (over: Partial<FloodOf> = {}): { flood: FloodOf } => ({
    flood: {
      refillMs: 3800, floodP95: 4.17, floodOver33: 0, floodMainP95: 2.4, floodTickP95: 1.88, floodTickWindowP95Max: 7.5, floodBusyTicks: 262, floodHeldTicks: 41,
      floodRemeshHzMax: 10, simDropped: 2, floodEditVisibleP95: 31.5, deferredMax: 812, posts: 199, rimRefused: null, clicksRefused: 0, timedOut: [], teleportError: null,
      ...over,
    },
  });

  test('a whole L15, every part measured: no failure; G1\'s five parts and the recorded figures as the block holds them (the tick part the whole flood\'s busy-tick p95, the largest 2 s-window p95 recorded beside it: the user\'s reading (c), 2026-12-10)', () => {
    expect(floodFigures(l15())).toEqual({
      failures: [],
      gate: { floodP95: 4.17, floodOver33: 0, floodMainP95: 2.4, floodTickP95: 1.88, floodEditVisibleP95: 31.5 },
      recorded: {
        refillMs: 3800, floodTickWindowP95Max: 7.5, floodBusyTicks: 262, floodHeldTicks: 41, floodRemeshHzMax: 10, simDropped: 2, deferredMax: 812, posts: 199,
        clicksRefused: 0,
      },
    });
  });

  test('a rim break the edit path did not accept is a failure (no flood ran, so the parts would gate an undisturbed world), even with every part measured; refused clicks are recorded, not a failure', () => {
    for (const why of ['changed', 'unloaded', 'Error: SIM_DIED', 'no reply']) {
      const refused = floodFigures(l15({ rimRefused: why }));
      expect(refused.failures, why).toEqual([`rimRefused ${why}`]);
    }
    const clicks = floodFigures(l15({ clicksRefused: 2 }));
    expect(clicks.failures).toEqual([]);
    expect(clicks.recorded!.clicksRefused).toBe(2);
  });

  test('a block that cannot be gated: a null `floodTickP95` (no busy tick carried by a `ticked` post) is a failure and gates as NaN; none (a file from before SP7c), a refill at its cap, a failed teleport, the other parts not measured', () => {
    const noTick = floodFigures(l15({ floodTickP95: null }));
    expect(noTick.failures).toEqual(['floodTickP95 not measured']);
    expect(Number.isNaN(noTick.gate.floodTickP95)).toBe(true);
    const none = floodFigures({});
    expect([none.failures, none.recorded]).toEqual([['no flood block (L15)'], null]);
    expect(Object.values(none.gate).every((v) => Number.isNaN(v))).toBe(true);
    expect(floodFigures(l15({ timedOut: ['refill'], refillMs: null })).failures).toEqual(['timedOut refill']);
    expect(floodFigures(l15({ teleportError: 'Error: NO_LANDING' })).failures).toEqual(['teleportError Error: NO_LANDING']);
    const unmeasured = floodFigures(l15({ floodP95: null, floodMainP95: null, floodEditVisibleP95: null }));
    expect(unmeasured.failures).toEqual(['floodP95 not measured', 'floodMainP95 not measured', 'floodEditVisibleP95 not measured']);
  });
});

describe('a leg run is never a gated cell (SP7d §6.2)', () => {
  test('a file with `selectedLegs` or a non-null `unit` is refused; the whole script\'s (`unit: null`, or a file from before SP7d) is not', () => {
    expect(legRunProblem({})).toBeNull();
    expect(legRunProblem({ unit: null })).toBeNull();
    expect(legRunProblem({ unit: 'L15' })).toBe('a leg run is never a gated cell, SP7d §6.2');
    expect(legRunProblem({ selectedLegs: ['L0-L6', 'L15'] })).toBe('a leg run is never a gated cell, SP7d §6.2');
  });
});

describe('a cell is measured with the painted tiles (SP8a spec §9, R33)', () => {
  const PAINTING = 'console.error: The tiles could not be painted: TextureError: a reply could not be read';
  const UPLOAD = 'console.error: The painted tiles could not be uploaded: Error: 256 layers, 209 expected';
  /** A line that Chrome logs on every load of the enter route. */
  const LEAVE = 'log: Blocked attempt to show a \'beforeunload\' confirmation panel for a frame that never had a user gesture since its load.';
  const painted: PaintOf = { load: { paintMs: 317, tileAnisotropy: ANISOTROPY }, consoleErrors: [] };

  test('a bench cell needs the tile array\'s anisotropy of `look.ts` and a finite `paintMs`', () => {
    expect(paintFailures('bench', painted)).toEqual([]);
    // The upload threw: painted, but the flat array stayed.
    expect(paintFailures('bench', { ...painted, load: { paintMs: 317, tileAnisotropy: null } })).toEqual([`tileAnisotropy null, not ${ANISOTROPY}`]);
    // Uploaded without the anisotropy, which logs nothing.
    expect(paintFailures('bench', { ...painted, load: { paintMs: 317, tileAnisotropy: 1 } })).toEqual([`tileAnisotropy 1, not ${ANISOTROPY}`]);
    for (const paintMs of [null, undefined, Number.NaN]) {
      expect(paintFailures('bench', { ...painted, load: { paintMs, tileAnisotropy: ANISOTROPY } }), String(paintMs)).toEqual([`paintMs ${String(paintMs)}, not a finite number`]);
    }
    expect(paintFailures('bench', { consoleErrors: [] })).toEqual(['paintMs undefined, not a finite number', `tileAnisotropy undefined, not ${ANISOTROPY}`]);
  });

  test('the flight needs its `paintMs` alone; the enter cell has neither field', () => {
    expect(paintFailures('flight', { load: { paintMs: 326 }, consoleErrors: [] })).toEqual([]);
    expect(paintFailures('flight', { load: { paintMs: null }, consoleErrors: [] })).toEqual(['paintMs null, not a finite number']);
    expect(paintFailures('enter', { consoleErrors: [LEAVE] })).toEqual([]);
  });

  test('no cell has a console line of a failed painting or upload, nor lacks the lines; any other line passes', () => {
    for (const route of ['bench', 'flight', 'enter'] as const) {
      expect(paintFailures(route, { ...painted, consoleErrors: [LEAVE] }), route).toEqual([]);
      expect(paintFailures(route, { ...painted, consoleErrors: [LEAVE, PAINTING] }), route).toEqual([PAINTING]);
      expect(paintFailures(route, { ...painted, consoleErrors: [UPLOAD, LEAVE] }), route).toEqual([UPLOAD]);
      expect(paintFailures(route, { load: painted.load! }), route).toEqual(['no consoleErrors recorded']);
    }
  });

  test('the two messages are the page\'s own words (`worldPage.ts`)', () => {
    const page = readFileSync(new URL('../../src/ui/world/worldPage.ts', import.meta.url), 'utf8');
    for (const line of [PAINTING, UPLOAD]) {
      const words = /^console\.error: ([^:]+:)/.exec(line)![1]!;
      expect(page, words).toContain(`console.error('${words}', e);`);
    }
  });

  test('SP8a\'s four committed cells pass; SP7e\'s, from before the painted tiles, would not', () => {
    const cells = [['bench', 'bench-iris-chrome.json'], ['bench', 'bench-iris-chrome-w4.json'], ['flight', 'flight-iris-chrome.json'], ['enter', 'enter-iris-chrome.json']] as const;
    for (const [route, file] of cells) expect(paintFailures(route, read<PaintOf>(file, ASSETS_SP8A)), file).toEqual([]);
    for (const [route, file] of cells.slice(0, 3)) expect(paintFailures(route, read<PaintOf>(file, ASSETS_SP7E)), file).not.toEqual([]);
  });
});

describe('the sentinel bands on the committed cells (SP7f §10, §17; SP7d\'s calibration, the source of the other units\' bands but the four parts widened since, is pinned in `measureChrome.test.ts`)', () => {
  const legs = read<{ units: Record<BenchUnit, unknown>; firstRuns: Partial<Record<BenchUnit, unknown>> }>('bench-iris-chrome-legs-L0-L6+L7-L14+LW+LR+L15.json', ASSETS_SP7F);
  /** The whole script on the water-motion batch's code (SP7f §17, "After SP7f"): one of the twelve runs the widened parts come from. */
  const whole = read<unknown>('bench-iris-chrome.json', ASSETS_SP7F);

  test('L7-L14\'s band, re-derived on SP7f\'s first session and widened in three parts since: its first run alone and the committed whole script read in band; its second run misses only the X-ray toggle\'s one skipped frame, a frame part, whose band stays', () => {
    expect(unitBandVerdict('L7-L14', legs.firstRuns['L7-L14']).outside).toEqual([]);
    expect(unitBandVerdict('L7-L14', whole).outside).toEqual([]);
    expect(unitBandVerdict('L7-L14', legs.units['L7-L14']).outside).toEqual(['xrayToggleMaxMs']);
  });

  test('every other unit, alone and in the committed whole script, reads inside its band (SP7d\'s, widened in four parts since)', () => {
    for (const unit of BENCH_UNITS.filter((u) => u !== 'L7-L14')) {
      expect(unitBandVerdict(unit, legs.units[unit]).outside, `${unit} alone`).toEqual([]);
      expect(unitBandVerdict(unit, whole).outside, `${unit} in the whole script`).toEqual([]);
    }
  });
});
