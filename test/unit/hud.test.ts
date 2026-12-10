import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { OPENING_T } from '../../src/daynight/dayNight';
import { formatClock, mountWorldHud, SIM_HUD_FIGURES, simLine, timeSpeedLabel, type HudData, type SimHudFigures } from '../../src/ui/hud';
import { bandSet, XRAY_ALL } from '../../src/ui/world/xrayStrip';
import { installDom } from './fixtures/domShim';

const DATA: HudData = {
  frame: { fps: 60, p50: 16.7, p95: 17.2, count: 120 },
  stages: {
    T: { done: 825, needed: 825, inFlight: 0, queued: 0 },
    D: { done: 705, needed: 705, inFlight: 0, queued: 0 },
    L: { done: 593, needed: 593, inFlight: 0, queued: 0 },
    MESH: { done: 489, needed: 489, inFlight: 0, queued: 0 },
  },
  stale: 0,
  needed: 489,
  sections: 3512,
  revealed: 489,
  genCap: 5,
  dropped: 0,
  failed: 0,
  drawCalls: 640,
  triangles: 1_420_000,
  position: { x: 12.3, y: 80, z: -40.5 },
  mode: 'fly',
  speed: 12,
  time: OPENING_T,
  timeSpeed: 10,
  rdTarget: 12,
  rdFog: 12,
  workers: 6,
  liveWorkers: 6,
  regions: 20,
  gpuMB: 92.44,
  sectionRenderer: 'batch',
  renderer: 'ANGLE (Intel, Mesa Intel(R) Xe Graphics (TGL GT2), OpenGL 4.6)',
  edit: null,
  xray: null,
  sim: null,
};

describe('formatClock and timeSpeedLabel (SP4a spec §6.5, §6.9)', () => {
  test('t 0 is sunrise at 06:00, the opening is 08:00, t 0.5 is 18:00, t 0.75 is midnight', () => {
    expect(formatClock(0)).toBe('06:00');
    expect(formatClock(OPENING_T)).toBe('08:00');
    expect(formatClock(0.5)).toBe('18:00');
    expect(formatClock(0.75)).toBe('00:00');
    expect(formatClock(0.999999)).toBe('05:59');
  });

  test('×1, ×10, ×60 and paused', () => {
    expect([1, 10, 60, 0].map(timeSpeedLabel)).toEqual(['×1', '×10', '×60', 'paused']);
  });
});

describe('mountWorldHud (SP4a spec §6.9, D30)', () => {
  let dom: ReturnType<typeof installDom>;
  beforeEach(() => {
    dom = installDom();
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });
  const mount = (read: () => HudData) => mountWorldHud(dom.body as unknown as HTMLElement, read);

  test('the text names the section renderer, the clock 08:00 and ×10, and the counts', () => {
    mount(() => DATA);
    const text = dom.body.textContent;
    expect(text).toContain('batch');
    expect(text).toContain('08:00');
    expect(text).toContain('×10');
    for (const part of ['T 825', 'D 705', 'L 593', 'meshed 489', 'sections 3512', 'draw calls 640', 'triangles 1.42 M']) {
      expect(text).toContain(part);
    }
    expect(text).toContain('60 fps · p50 16.7 ms · p95 17.2 ms');
    expect(text).toContain('RD 12');
    expect(text).toContain('workers 6/6');
    expect(text).toContain('12.0 blocks/s');
    expect(text).toContain('Mesa Intel(R) Xe Graphics');
  });

  test('the streaming counts (SP4b spec §7.3): per stage done / needed, in flight and queued; revealed, genCap, dropped, failed, the RDs, workers, regions and the GPU estimate', () => {
    mount(() => ({
      ...DATA,
      stages: {
        T: { done: 700, needed: 825, inFlight: 2, queued: 120 },
        D: { done: 600, needed: 705, inFlight: 1, queued: 90 },
        L: { done: 500, needed: 593, inFlight: 0, queued: 80 },
        MESH: { done: 400, needed: 489, inFlight: 3, queued: 70 },
      },
      revealed: 388,
      genCap: 2,
      dropped: 4,
      failed: 1,
      rdTarget: 12,
      rdFog: 10.25,
      liveWorkers: 5,
      regions: 23,
      gpuMB: 101.26,
    }));
    const text = dom.body.textContent;
    for (const part of [
      'T 700/825', 'D 600/705', 'L 500/593', 'meshed 400/489',
      'in flight / queued T 2/120 · D 1/90 · L 0/80 · MESH 3/70',
      'revealed 388', 'genCap 2', 'dropped 4', 'failed 1', 'RD 12 (fog 10.3)', 'workers 5/6', 'regions 23', 'GPU 101.3 MB',
    ]) expect(text).toContain(part);
  });

  test('stale 0: no line; stale 12 of 349: `stale 12 / 349` (SP4c spec §4.5, D26); back to 0, the line goes', () => {
    let stale = 0;
    mount(() => ({ ...DATA, stale, needed: 349 }));
    expect(dom.body.textContent).not.toContain('stale');
    stale = 12;
    vi.advanceTimersByTime(250);
    expect(dom.body.textContent).toContain('stale 12 / 349');
    const lines = dom.body.children[0]!.children.map((r) => r.textContent);
    expect(lines).toContain('stale 12 / 349');
    stale = 0;
    vi.advanceTimersByTime(250);
    expect(dom.body.textContent).not.toContain('stale');
    expect(dom.body.children[0]!.children.map((r) => r.textContent)).toHaveLength(lines.length - 1);
  });

  test('X-ray off: no line; on: the strip\'s line, `X-ray · y −64 … 319 · by cave type` at every depth, then the band\'s, after the stale line; off again, the line goes (SP6a spec §7.2)', () => {
    let xray: HudData['xray'] = null;
    mount(() => ({ ...DATA, stale: 12, needed: 349, xray }));
    const rows = (): string[] => dom.body.children[0]!.children.map((r) => r.textContent);
    expect(dom.body.textContent).not.toContain('X-ray');
    const before = rows().length;
    xray = { band: XRAY_ALL, mode: 0 };
    vi.advanceTimersByTime(250);
    expect(rows()).toHaveLength(before + 1);
    const at = rows().indexOf('X-ray · y \u221264 … 319 · by cave type');
    expect(at).toBeGreaterThan(0);
    expect(rows()[at - 1]).toBe('stale 12 / 349');
    xray = { band: bandSet(-40, -9), mode: 0 };
    vi.advanceTimersByTime(250);
    expect(rows()).toContain('X-ray · y \u221240 … \u22129 · by cave type');
    xray = null;
    vi.advanceTimersByTime(250);
    expect(dom.body.textContent).not.toContain('X-ray');
    expect(rows()).toHaveLength(before);
  });

  test('the X-ray\'s line names its mode (SP6b spec §7.3, D7): `· by cave biome` in biome mode, in the same row, back to `· by cave type`', () => {
    let xray: HudData['xray'] = { band: XRAY_ALL, mode: 1 };
    mount(() => ({ ...DATA, xray }));
    const rows = (): string[] => dom.body.children[0]!.children.map((r) => r.textContent);
    const at = rows().indexOf('X-ray · y \u221264 … 319 · by cave biome');
    expect(at).toBeGreaterThan(0);
    expect(rows().some((r) => r.endsWith('· by cave type'))).toBe(false);
    xray = { band: bandSet(-40, -9), mode: 1 };
    vi.advanceTimersByTime(250);
    expect(rows()[at]).toBe('X-ray · y \u221240 … \u22129 · by cave biome');
    xray = { band: bandSet(-40, -9), mode: 0 };
    vi.advanceTimersByTime(250);
    expect(rows()[at]).toBe('X-ray · y \u221240 … \u22129 · by cave type');
  });

  test('position and column; mesh, paused and an unreported renderer string', () => {
    mount(() => ({ ...DATA, position: { x: -0.5, y: 64.25, z: 31.9 }, sectionRenderer: 'mesh', timeSpeed: 0, renderer: null }));
    const text = dom.body.textContent;
    expect(text).toContain('x -0.5 y 64.3 z 31.9');
    expect(text).toContain('column -1, 1');
    expect(text).toContain('mesh');
    expect(text).toContain('paused');
    expect(text).toContain('not reported');
  });

  test('flying: `Fly · x …` and the speed in blocks/s; walk mode: `Walk · x …` and `speed walking` (SP5a spec §4.6, D16)', () => {
    const rows = (i: number): string[] => dom.body.children[i]!.children.map((r) => r.textContent);
    mount(() => DATA);
    expect(rows(0)).toContain('Fly · x 12.3 y 80.0 z -40.5 · column 0, -3');
    expect(rows(0)).toContain('speed 12.0 blocks/s · 08:00 ×10');
    // The HUD mounts as its container's first item (SP6b spec §9.5), so the second one is child 0.
    mount(() => ({ ...DATA, mode: 'walk' }));
    expect(rows(0)).toContain('Walk · x 12.3 y 80.0 z -40.5 · column 0, -3');
    expect(rows(0)).toContain('speed walking · 08:00 ×10');
    expect(rows(0).join('\n')).not.toContain('blocks/s');
    expect(rows(1)).toContain('Fly · x 12.3 y 80.0 z -40.5 · column 0, -3');
  });

  test('no edits: no edit line; 12 edits p95 31.4: `edit p95 31 ms (12)` (SP5a spec §4.6, master §4.12)', () => {
    let edit: HudData['edit'] = null;
    mount(() => ({ ...DATA, edit }));
    expect(dom.body.textContent).not.toContain('edit');
    const before = dom.body.children[0]!.children.length;
    edit = { p95: 31.4, count: 12 };
    vi.advanceTimersByTime(250);
    const lines = dom.body.children[0]!.children.map((r) => r.textContent);
    expect(lines).toContain('edit p95 31 ms (12)');
    expect(lines).toHaveLength(before + 1);
    // Below the speed line, which it follows.
    expect(lines[lines.indexOf('edit p95 31 ms (12)') - 1]).toMatch(/^speed /);
  });

  test('the key hints come from the key map', () => {
    mount(() => DATA);
    expect(dom.body.textContent).toContain('F3');
    expect(dom.body.textContent).toContain('H / F1');
  });

  test('it updates every 250 ms', () => {
    let speed = 12;
    const read = vi.fn(() => ({ ...DATA, speed }));
    mount(read);
    expect(read).toHaveBeenCalledTimes(1);
    speed = 48;
    vi.advanceTimersByTime(249);
    expect(read).toHaveBeenCalledTimes(1);
    expect(dom.body.textContent).toContain('12.0 blocks/s');
    vi.advanceTimersByTime(1);
    expect(read).toHaveBeenCalledTimes(2);
    expect(dom.body.textContent).toContain('48.0 blocks/s');
  });

  test('toggle hides and shows it (no reads while hidden); dispose removes it and stops the updates', () => {
    const read = vi.fn(() => DATA);
    const hud = mount(read);
    const box = dom.body.children[0]!;
    hud.toggle();
    expect(box.hidden).toBe(true);
    vi.advanceTimersByTime(1000);
    expect(read).toHaveBeenCalledTimes(1);
    hud.toggle();
    expect(box.hidden).toBe(false);
    expect(read).toHaveBeenCalledTimes(2);
    hud.dispose();
    expect(dom.body.children).toEqual([]);
    vi.advanceTimersByTime(1000);
    expect(read).toHaveBeenCalledTimes(2);
  });
});

describe('the sim line (SP7c spec §12.4, D13)', () => {
  const S: SimHudFigures = { tps: 20, tickP95Ms: 1.2, updates: 340, deferred: 0 };

  test('the figures: `sim 20.0 TPS · tick p95 1.2 ms · 340 upd`, then ` · +57 deferred` when the cap holds work back', () => {
    expect(simLine(S, true)).toBe('sim 20.0 TPS · tick p95 1.2 ms · 340 upd');
    expect(simLine({ ...S, deferred: 57 }, true)).toBe('sim 20.0 TPS · tick p95 1.2 ms · 340 upd · +57 deferred');
    expect(simLine({ tps: 12.5, tickP95Ms: 3.04, updates: 256, deferred: 2711 }, true)).toBe('sim 12.5 TPS · tick p95 3.0 ms · 256 upd · +2711 deferred');
  });

  test('cut-line item 1 taken (figures false): only `sim · +57 deferred`, and no line with nothing deferred (3a)', () => {
    expect(simLine({ ...S, deferred: 57 }, false)).toBe('sim · +57 deferred');
    expect(simLine(S, false)).toBeNull();
  });

  describe('mounted', () => {
    let dom: ReturnType<typeof installDom>;
    beforeEach(() => {
      dom = installDom();
      vi.useFakeTimers();
    });
    afterEach(() => {
      vi.useRealTimers();
      vi.unstubAllGlobals();
    });
    const rows = (): string[] => dom.body.children[0]!.children.map((r) => r.textContent);
    // Deferred work, so the line shows whichever way `SIM_HUD_FIGURES` is set.
    const SET: SimHudFigures = { ...S, deferred: 57 };
    const LINE = simLine(SET, SIM_HUD_FIGURES)!;

    test('sim null: no line; set: right after `edit p95 …`; back to null: gone', () => {
      let sim: HudData['sim'] = null;
      const hud = mountWorldHud(dom.body as unknown as HTMLElement, () => ({ ...DATA, edit: { p95: 31.4, count: 12 }, sim }));
      expect(rows().some((r) => r.startsWith('sim'))).toBe(false);
      const before = rows().length;
      sim = SET;
      vi.advanceTimersByTime(250);
      expect(rows()).toHaveLength(before + 1);
      expect(rows()[rows().indexOf(LINE) - 1]).toBe('edit p95 31 ms (12)');
      sim = null;
      vi.advanceTimersByTime(250);
      expect(rows().some((r) => r.startsWith('sim'))).toBe(false);
      expect(rows()).toHaveLength(before);
      hud.dispose();
    });

    test('without an edit, right after the speed line', () => {
      const hud = mountWorldHud(dom.body as unknown as HTMLElement, () => ({ ...DATA, sim: SET }));
      expect(rows()[rows().indexOf(LINE) - 1]).toMatch(/^speed /);
      hud.dispose();
    });

    test('figures on (SP7c §18: cut-line item 1 not taken): the full line', () => {
      expect(SIM_HUD_FIGURES).toBe(true);
      expect(LINE).toBe('sim 20.0 TPS · tick p95 1.2 ms · 340 upd · +57 deferred');
    });
  });
});
