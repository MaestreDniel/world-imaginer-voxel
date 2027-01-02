import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { defaultRenderDistance, RD_MAX, reservationRdCap } from '../../src/engine/renderDistance';
import type { CapabilityReport } from '../../src/engine/capabilityRules';
import { SETTINGS_DEFAULTS, SETTINGS_KEY, loadSettings, saveSettings, type WorldSettings } from '../../src/ui/settings';
import { TURNS } from '../../src/audio/model/turns';
import { VOLUME_KINDS } from '../../src/sound/volumes';
import { GREYED_NOTE, GREYED_ROWS, mountSettingsPanel } from '../../src/ui/settingsPanel';
import { installDom, type FakeElement } from './fixtures/domShim';

const MIB = 1 << 20;
const REPORT: CapabilityReport = {
  secureContext: true, pageIsolated: true, workerProbe: 'ok', workerIsolated: true, sabShared: true,
  growableSab: true, reservation: { blockBytes: 768 * MIB, byteBytes: 512 * MIB },
  webgl2: true, multiDraw: true, timerQuery: true, maxArrayTextureLayers: 2048, maxTextureSize: 16384,
  renderer: 'Mesa Intel(R) Graphics (ADL GT2)', vendor: 'Intel', hardwareConcurrency: 20, deviceMemory: 8,
};

describe('mountSettingsPanel (SP5b spec §1.4, D9; the rows moved from the help, SP4a spec §7.4)', () => {
  let dom: ReturnType<typeof installDom>;
  beforeEach(() => { dom = installDom(); });
  afterEach(() => { vi.unstubAllGlobals(); });

  /** The screen as the world mounts it: rdMax and "Default (n)" from the report, unless given. */
  function mount(over: { settings?: WorldSettings; report?: CapabilityReport; rdMax?: number | null; defaultRd?: number | null } = {}) {
    const report = over.report ?? REPORT;
    const o = {
      settings: over.settings ?? SETTINGS_DEFAULTS,
      onSettings: vi.fn<(s: WorldSettings) => void>(),
      // The page's rdMax (SP4b spec §5): min(16, the reservation's cap).
      rdMax: over.rdMax === undefined ? Math.min(RD_MAX, reservationRdCap(report.reservation)) : over.rdMax,
      defaultRd: over.defaultRd === undefined ? defaultRenderDistance(report) : over.defaultRd,
      onClose: vi.fn(),
    };
    const panel = mountSettingsPanel(dom.body as unknown as HTMLElement, o);
    return { panel, o };
  }

  const change = (id: string, value: string, type = 'change') => {
    const input = dom.el(id);
    input.value = value;
    input.dispatchEvent(new Event(type));
  };
  const esc = () => {
    const e = Object.assign(new Event('keydown', { cancelable: true }), { code: 'Escape', key: 'Escape' });
    dom.document.dispatchEvent(e);
    return e;
  };

  test('three tabs, Graphics shown first and one section at a time: RD, FPS cap, FOV and brightness under Graphics; sensitivity and hold to repeat under Controls; the volumes and Mute under Audio', () => {
    mount();
    expect(dom.el('settings-tab-graphics').textContent).toBe('Graphics');
    expect(dom.el('settings-tab-controls').textContent).toBe('Controls');
    expect(dom.el('settings-tab-audio').textContent).toBe('Audio');
    const graphics = dom.el('settings-graphics');
    const controls = dom.el('settings-controls');
    const audio = dom.el('settings-audio');
    const shown = () => [graphics, controls, audio].map((s) => !s.hidden);
    const selected = () => ['graphics', 'controls', 'audio'].map((t) => dom.el(`settings-tab-${t}`).getAttribute('aria-selected'));
    expect(shown()).toEqual([true, false, false]);
    for (const id of ['setting-rd', 'setting-fps-cap', 'setting-fov', 'setting-brightness']) expect(graphics.querySelector(`#${id}`), id).not.toBeNull();
    for (const id of ['setting-sensitivity', 'setting-hold-repeat']) expect(controls.querySelector(`#${id}`), id).not.toBeNull();
    for (const id of [...VOLUME_KINDS.map((k) => `setting-volume-${k.id}`), 'setting-ambience-turns', 'setting-muted']) expect(audio.querySelector(`#${id}`), id).not.toBeNull();
    dom.el('settings-tab-controls').click();
    expect(shown()).toEqual([false, true, false]);
    dom.el('settings-tab-audio').click();
    expect(shown()).toEqual([false, false, true]);
    expect(selected()).toEqual(['false', 'false', 'true']);
    dom.el('settings-tab-graphics').click();
    expect(shown()).toEqual([true, false, false]);
    expect(selected()).toEqual(['true', 'false', 'false']);
  });

  test('Audio: a slider for each of VOLUME_KINDS, 0 to 100, with its value and its hint, then "Ambience plays", "Mute (K)" and nothing else (SP8c1 spec §7.2)', () => {
    mount({ settings: { ...SETTINGS_DEFAULTS, volumes: { master: 80, effects: 100, ambience: 25 } } });
    const rows = dom.el('settings-audio').children;
    expect(rows.map((r) => r.querySelectorAll('span').map((sp) => sp.textContent))).toEqual([
      ['Master', '80 %'], ['Effects', '100 %', 'Blocks, steps and water'], ['Ambience', '25 %'],
      ['Ambience plays', '2 to 3 min, then 30 to 60 s of silence'], ['Mute (K)'],
    ]);
    for (const [i, k] of VOLUME_KINDS.entries()) {
      const input = dom.el(`setting-volume-${k.id}`);
      expect(rows[i]!.querySelector(`#${input.id}`), k.id).toBe(input);
      expect([input.type, input.value, ...['min', 'max', 'step'].map((a) => input.getAttribute(a))], k.id)
        .toEqual(['range', ['80', '100', '25'][i], '0', '100', '1']);
    }
  });

  test('a volume\'s slider calls onSettings with the whole new volumes and changes nothing else; Mute likewise (SP8c1 spec §7.2)', () => {
    const { o } = mount();
    change('setting-volume-effects', '40', 'input');
    expect(o.onSettings).toHaveBeenCalledTimes(1);
    expect(o.onSettings).toHaveBeenLastCalledWith({ ...SETTINGS_DEFAULTS, volumes: { master: 100, effects: 40, ambience: 50 } });
    expect(dom.el('settings-audio').textContent).toContain('40 %');
    // The screen's copy has it: another slider sends both.
    change('setting-volume-ambience', '0', 'input');
    expect(o.onSettings).toHaveBeenLastCalledWith({ ...SETTINGS_DEFAULTS, volumes: { master: 100, effects: 40, ambience: 0 } });
    const box = dom.el('setting-muted') as FakeElement & { checked: boolean };
    expect([box.type, box.checked]).toEqual(['checkbox', false]);
    box.checked = true;
    box.dispatchEvent(new Event('change'));
    expect(o.onSettings).toHaveBeenCalledTimes(3);
    expect(o.onSettings).toHaveBeenLastCalledWith({ ...SETTINGS_DEFAULTS, volumes: { master: 100, effects: 40, ambience: 0 }, muted: true });
  });

  test('"Ambience plays": Always, Frequent, Standard and Never, Frequent to start with; the hint says what the chosen one does, with TURNS\' own numbers; a change calls onSettings and is saved (SP8c1 spec §5.6)', () => {
    const items = new Map<string, string>();
    const storage = { getItem: (k: string) => items.get(k) ?? null, setItem: (k: string, v: string) => { items.set(k, v); } };
    const { o } = mount({ settings: loadSettings(storage) });
    o.onSettings.mockImplementation((s) => saveSettings(storage, s));
    const select = dom.el('setting-ambience-turns');
    expect(select.tagName).toBe('SELECT');
    expect(select.options.map((op) => [op.value, op.textContent])).toEqual([['always', 'Always'], ['frequent', 'Frequent'], ['standard', 'Standard'], ['never', 'Never']]);
    expect(select.value).toBe('frequent');
    const hint = () => dom.el('settings-audio').children[VOLUME_KINDS.length]!.querySelectorAll('span')[1]!.textContent;
    // The words below are for these numbers; the seconds are told in whole minutes where both are.
    expect(TURNS).toEqual({ frequent: { on: [120, 180], off: [30, 60] }, standard: { on: [60, 120], off: [120, 180] } });
    const seen = [hint()];
    for (const often of ['standard', 'always', 'never', 'frequent'] as const) {
      change('setting-ambience-turns', often);
      expect(o.onSettings).toHaveBeenLastCalledWith({ ...SETTINGS_DEFAULTS, ambienceTurns: often });
      expect(loadSettings(storage).ambienceTurns).toBe(often);
      seen.push(hint());
    }
    expect(o.onSettings).toHaveBeenCalledTimes(4);
    expect(seen).toEqual([
      '2 to 3 min, then 30 to 60 s of silence', '1 to 2 min, then 2 to 3 min of silence', 'Without a pause', 'Blocks, steps and water still sound',
      '2 to 3 min, then 30 to 60 s of silence',
    ]);
    // A saved one shows on the next page, and a volume's change sends it back.
    change('setting-ambience-turns', 'never');
    dom.body.replaceChildren();
    const again = mount({ settings: loadSettings(storage) });
    expect([dom.el('setting-ambience-turns').value, hint()]).toEqual(['never', 'Blocks, steps and water still sound']);
    change('setting-volume-master', '70', 'input');
    expect(again.o.onSettings).toHaveBeenLastCalledWith({ ...SETTINGS_DEFAULTS, ambienceTurns: 'never', volumes: { master: 70, effects: 100, ambience: 50 } });
  });

  test('setMuted(on) only ticks the box and the screen\'s copy, without calling onSettings (K follows into the screen)', () => {
    const { panel, o } = mount();
    const box = dom.el('setting-muted') as FakeElement & { checked: boolean };
    panel.setMuted(true);
    expect(box.checked).toBe(true);
    expect(o.onSettings).not.toHaveBeenCalled();
    change('setting-volume-master', '70', 'input');
    expect(o.onSettings).toHaveBeenLastCalledWith({ ...SETTINGS_DEFAULTS, muted: true, volumes: { master: 70, effects: 100, ambience: 50 } });
    panel.setMuted(false);
    expect(box.checked).toBe(false);
    expect(o.onSettings).toHaveBeenCalledTimes(1);
  });

  test('changing RD calls onSettings with the new rd', () => {
    const { o } = mount();
    change('setting-rd', '8');
    expect(o.onSettings).toHaveBeenCalledTimes(1);
    expect(o.onSettings).toHaveBeenLastCalledWith({ ...SETTINGS_DEFAULTS, rd: 8 });
    change('setting-rd', '');
    expect(o.onSettings).toHaveBeenLastCalledWith({ ...SETTINGS_DEFAULTS, rd: null });
  });

  test('the RD choices run from 4 to the reservation\'s cap, after "Default (n)"; the saved rd is selected', () => {
    const small = { ...REPORT, reservation: { blockBytes: 384 * MIB, byteBytes: 256 * MIB } };
    mount({ settings: { ...SETTINGS_DEFAULTS, rd: 6 }, report: small });
    const select = dom.el('setting-rd');
    expect(select.options.map((op) => op.value)).toEqual(['', '4', '5', '6', '7', '8']);
    expect(select.options[0]!.textContent).toBe('Default (8)');
    expect(select.value).toBe('6');
  });

  test('the RD label is "Render distance" (no "(reloads)": it applies live, SP4b spec §5)', () => {
    mount();
    const labels = dom.el('settings-graphics').querySelectorAll('span').map((sp) => sp.textContent);
    expect(labels).toContain('Render distance');
    expect(dom.el('settings-graphics').textContent).not.toContain('reloads');
  });

  test('the select\'s maximum is rdMax', () => {
    mount({ rdMax: 10 });
    expect(dom.el('setting-rd').options.map((op) => op.value)).toEqual(['', '4', '5', '6', '7', '8', '9', '10']);
    dom.body.replaceChildren();
    mount();
    expect(dom.el('setting-rd').options.at(-1)!.value).toBe('16');
  });

  test('from the start screen the RD\'s first option is `Default` and the last 16', () => {
    const { o } = mount({ rdMax: null, defaultRd: null, settings: { ...SETTINGS_DEFAULTS, rd: 14 } });
    const select = dom.el('setting-rd');
    expect(select.options[0]!.textContent).toBe('Default');
    expect(select.options[0]!.value).toBe('');
    expect(select.options.at(-1)!.value).toBe('16');
    expect(select.options.map((op) => op.value)).toEqual(['', ...Array.from({ length: 13 }, (_, i) => String(4 + i))]);
    expect(select.value).toBe('14');
    change('setting-rd', '16');
    expect(o.onSettings).toHaveBeenLastCalledWith({ ...SETTINGS_DEFAULTS, rd: 16 });
  });

  test('setRd(10) updates #setting-rd without calling onSettings', () => {
    const { panel, o } = mount({ settings: { ...SETTINGS_DEFAULTS, rd: 12 } });
    expect(dom.el('setting-rd').value).toBe('12');
    panel.setRd(10);
    expect(dom.el('setting-rd').value).toBe('10');
    expect(o.onSettings).not.toHaveBeenCalled();
    // The screen's copy moved with it: a later FOV change sends rd 10, not the stale 12.
    change('setting-fov', '90', 'input');
    expect(o.onSettings).toHaveBeenLastCalledWith({ ...SETTINGS_DEFAULTS, rd: 10, fov: 90 });
    panel.setRd(null);
    expect(dom.el('setting-rd').value).toBe('');
    expect(o.onSettings).toHaveBeenCalledTimes(1);
  });

  test('the FPS cap, FOV, sensitivity and brightness each call onSettings with the whole new settings', () => {
    const { o } = mount();
    change('setting-fps-cap', '60');
    expect(o.onSettings).toHaveBeenLastCalledWith({ ...SETTINGS_DEFAULTS, fpsCap: 60 });
    change('setting-fov', '90', 'input');
    expect(o.onSettings).toHaveBeenLastCalledWith({ ...SETTINGS_DEFAULTS, fpsCap: 60, fov: 90 });
    change('setting-sensitivity', '2.5', 'input');
    change('setting-brightness', '0.8', 'input');
    expect(o.onSettings).toHaveBeenLastCalledWith({ ...SETTINGS_DEFAULTS, rd: null, fpsCap: 60, fov: 90, sensitivity: 2.5, brightness: 0.8 });
    expect(dom.el('settings-graphics').textContent).toContain('90°');
    expect(dom.el('settings-controls').textContent).toContain('×2.5');
    // The ranges (SP4a spec §7.4: field of view 50-100°).
    const range = (id: string) => [dom.el(id).getAttribute('min'), dom.el(id).getAttribute('max'), dom.el(id).getAttribute('step')];
    expect(range('setting-fov')).toEqual(['50', '100', '1']);
    expect(range('setting-sensitivity')).toEqual(['0.1', '5', '0.1']);
    expect(range('setting-brightness')).toEqual(['0', '1', '0.05']);
    expect(dom.el('setting-fps-cap').options.map((op) => op.value)).toEqual(['0', '30', '60', '120', '144']);
  });

  test('"Hold mouse button to repeat": a checkbox, off by default; the checkbox round-trips through `wi.world.settings` (SP5a spec §4.1, D6)', () => {
    const items = new Map<string, string>();
    const storage = { getItem: (k: string) => items.get(k) ?? null, setItem: (k: string, v: string) => { items.set(k, v); } };
    const { o } = mount({ settings: loadSettings(storage) });
    // The page saves every change it is sent (`applySettings` → `saveSettings`).
    o.onSettings.mockImplementation((s) => saveSettings(storage, s));
    const box = dom.el('setting-hold-repeat') as FakeElement & { checked: boolean };
    expect([box.tagName, box.type, box.checked]).toEqual(['INPUT', 'checkbox', false]);
    const labels = dom.el('settings-controls').querySelectorAll('span').map((sp) => sp.textContent);
    expect(labels).toContain('Hold mouse button to repeat');
    box.checked = true;
    box.dispatchEvent(new Event('change'));
    expect(o.onSettings).toHaveBeenLastCalledWith({ ...SETTINGS_DEFAULTS, holdRepeat: true });
    expect(JSON.parse(items.get(SETTINGS_KEY)!)).toMatchObject({ holdRepeat: true });
    // A new page reads it back checked; unchecking it saves false.
    dom.body.replaceChildren();
    const again = mount({ settings: loadSettings(storage) });
    again.o.onSettings.mockImplementation((s) => saveSettings(storage, s));
    const box2 = dom.el('setting-hold-repeat') as FakeElement & { checked: boolean };
    expect(box2.checked).toBe(true);
    box2.checked = false;
    box2.dispatchEvent(new Event('change'));
    expect(loadSettings(storage)).toEqual(SETTINGS_DEFAULTS);
  });

  test('"Night vision (L)": a checkbox right after Brightness under Graphics, off by default; a change calls onSettings with the whole new settings (SP6a spec §6.2, D15)', () => {
    const { o } = mount();
    const graphics = dom.el('settings-graphics');
    const box = dom.el('setting-night-vision') as FakeElement & { checked: boolean };
    expect([box.tagName, box.type, box.checked]).toEqual(['INPUT', 'checkbox', false]);
    // The rows in order: the night-vision row directly after the brightness row, before the greyed rows.
    const rows = graphics.children;
    const brightnessRow = rows.findIndex((r) => r.querySelector('#setting-brightness') !== null);
    const nvRow = rows.findIndex((r) => r.querySelector('#setting-night-vision') !== null);
    expect(brightnessRow).toBeGreaterThanOrEqual(0);
    expect(nvRow).toBe(brightnessRow + 1);
    expect(rows[nvRow]!.querySelectorAll('span').map((sp) => sp.textContent)).toEqual(['Night vision (L)']);
    expect(rows.at(-1)).toBe(dom.el('settings-greyed'));
    box.checked = true;
    box.dispatchEvent(new Event('change'));
    expect(o.onSettings).toHaveBeenLastCalledWith({ ...SETTINGS_DEFAULTS, nightVision: true });
    // The screen's copy has it: a later brightness change sends it on.
    change('setting-brightness', '0.5', 'input');
    expect(o.onSettings).toHaveBeenLastCalledWith({ ...SETTINGS_DEFAULTS, nightVision: true, brightness: 0.5 });
    // A saved setting shows checked.
    dom.body.replaceChildren();
    mount({ settings: { ...SETTINGS_DEFAULTS, nightVision: true } });
    expect((dom.el('setting-night-vision') as FakeElement & { checked: boolean }).checked).toBe(true);
  });

  test('setNightVision(on) sets the checkbox and the screen\'s copy without calling onSettings (L follows into the screen)', () => {
    const { panel, o } = mount();
    const box = dom.el('setting-night-vision') as FakeElement & { checked: boolean };
    panel.setNightVision(true);
    expect(box.checked).toBe(true);
    expect(o.onSettings).not.toHaveBeenCalled();
    // A later FOV change sends nightVision true, not the stale false.
    change('setting-fov', '90', 'input');
    expect(o.onSettings).toHaveBeenLastCalledWith({ ...SETTINGS_DEFAULTS, fov: 90, nightVision: true });
    panel.setNightVision(false);
    expect(box.checked).toBe(false);
    expect(o.onSettings).toHaveBeenCalledTimes(1);
  });

  test('"Water": a Fast / Fancy select right after Night vision and before the greyed rows under Graphics, Fancy by default, in step with the setting; a change calls onSettings with the whole new settings, live (SP7a spec §7, D10)', () => {
    const items = new Map<string, string>();
    const storage = { getItem: (k: string) => items.get(k) ?? null, setItem: (k: string, v: string) => { items.set(k, v); } };
    const { o } = mount({ settings: loadSettings(storage) });
    o.onSettings.mockImplementation((s) => saveSettings(storage, s));
    const graphics = dom.el('settings-graphics');
    const select = dom.el('setting-water');
    expect(select.tagName).toBe('SELECT');
    expect(select.options.map((op) => [op.value, op.textContent])).toEqual([['fast', 'Fast'], ['fancy', 'Fancy']]);
    expect(select.value).toBe('fancy');
    // The rows in order: Night vision, Water, then the greyed rows.
    const rows = graphics.children;
    const nvRow = rows.findIndex((r) => r.querySelector('#setting-night-vision') !== null);
    const waterRow = rows.findIndex((r) => r.querySelector('#setting-water') !== null);
    expect(nvRow).toBeGreaterThanOrEqual(0);
    expect(waterRow).toBe(nvRow + 1);
    expect(rows[waterRow]!.querySelectorAll('span').map((sp) => sp.textContent)).toEqual(['Water']);
    expect(rows[waterRow + 1]).toBe(dom.el('settings-greyed'));
    expect(select.disabled).toBe(false);
    // A change is reported at once (live) and saved by the owner.
    change('setting-water', 'fast');
    expect(o.onSettings).toHaveBeenCalledTimes(1);
    expect(o.onSettings).toHaveBeenLastCalledWith({ ...SETTINGS_DEFAULTS, water: 'fast' });
    expect(loadSettings(storage).water).toBe('fast');
    // The screen's copy has it: a later FOV change sends it on.
    change('setting-fov', '90', 'input');
    expect(o.onSettings).toHaveBeenLastCalledWith({ ...SETTINGS_DEFAULTS, water: 'fast', fov: 90 });
    change('setting-water', 'fancy');
    expect(o.onSettings).toHaveBeenLastCalledWith({ ...SETTINGS_DEFAULTS, fov: 90 });
    // A saved Fast shows selected on the next page.
    change('setting-water', 'fast');
    dom.body.replaceChildren();
    mount({ settings: loadSettings(storage) });
    expect(dom.el('setting-water').value).toBe('fast');
  });

  /** The Simulation distance row's choices as shown: each option's text. */
  const simTexts = () => dom.el('setting-sim-distance').options.map((op) => op.textContent);
  const range = (lo: number, hi: number) => Array.from({ length: hi - lo + 1 }, (_, i) => String(lo + i));
  /** The option a select shows: the first whose value is the select's (a browser's rule for `select.value = v`). */
  const simShownText = () => {
    const sim = dom.el('setting-sim-distance');
    return sim.options.find((op) => op.value === sim.value)?.textContent;
  };

  test('"Simulation distance": at RD 12 "Default (6)", 2 … 12; at RD 4 "Default (4)", 2 … 4; a stored 10 shown as 4 at RD 4 and as 10 again at RD 12, the stored choice kept (SP7b spec §8, D10)', () => {
    mount({ settings: { ...SETTINGS_DEFAULTS, rd: 12 } });
    const sim = dom.el('setting-sim-distance');
    expect(sim.tagName).toBe('SELECT');
    expect(simTexts()).toEqual(['Default (6)', ...range(2, 12)]);
    // Default's value is '6' (MEDIUM.simDistance, rulings P34): a stored 6 shows Default, the first option valued '6'.
    expect(sim.options.map((op) => op.value)).toEqual(['6', ...range(2, 12)]);
    expect(sim.value).toBe('6');
    expect(simShownText()).toBe('Default (6)');
    dom.body.replaceChildren();
    mount({ settings: { ...SETTINGS_DEFAULTS, rd: 4 } });
    expect(simTexts()).toEqual(['Default (4)', ...range(2, 4)]);
    expect(dom.el('setting-sim-distance').options.map((op) => op.value)).toEqual(['6', ...range(2, 4)]);
    expect(dom.el('setting-sim-distance').value).toBe('6');
    expect(simShownText()).toBe('Default (4)');
    // A stored 10 at RD 4 shows as 4; RD back to 12 shows 10 again, and the stored choice was never changed.
    dom.body.replaceChildren();
    const at4 = mount({ settings: { ...SETTINGS_DEFAULTS, rd: 4, simDistance: 10 } });
    expect(dom.el('setting-sim-distance').value).toBe('4');
    change('setting-rd', '12');
    expect(simTexts()).toEqual(['Default (6)', ...range(2, 12)]);
    expect(dom.el('setting-sim-distance').value).toBe('10');
    expect(at4.o.onSettings).toHaveBeenLastCalledWith({ ...SETTINGS_DEFAULTS, rd: 12, simDistance: 10 });
    // Rebuilt when the RD changes elsewhere too (a notice's "Lower to RD n", `setRd`), without calling onSettings.
    at4.panel.setRd(4);
    expect(simTexts()).toEqual(['Default (4)', ...range(2, 4)]);
    expect(dom.el('setting-sim-distance').value).toBe('4');
    expect(at4.o.onSettings).toHaveBeenCalledTimes(1);
  });

  test('"Simulation distance" sits right after "Render distance" under Graphics; a change writes `wi.world.settings`, live through onSettings (SP7b spec §8, D10)', () => {
    const items = new Map<string, string>();
    const storage = { getItem: (k: string) => items.get(k) ?? null, setItem: (k: string, v: string) => { items.set(k, v); } };
    const { o } = mount({ settings: loadSettings(storage) });
    o.onSettings.mockImplementation((s) => saveSettings(storage, s));
    const rows = dom.el('settings-graphics').children;
    const rdRow = rows.findIndex((r) => r.querySelector('#setting-rd') !== null);
    const simRow = rows.findIndex((r) => r.querySelector('#setting-sim-distance') !== null);
    expect(rdRow).toBeGreaterThanOrEqual(0);
    expect(simRow).toBe(rdRow + 1);
    expect(rows[simRow]!.querySelectorAll('span').map((sp) => sp.textContent)).toEqual(['Simulation distance']);
    change('setting-sim-distance', '9');
    expect(o.onSettings).toHaveBeenCalledTimes(1);
    expect(o.onSettings).toHaveBeenLastCalledWith({ ...SETTINGS_DEFAULTS, simDistance: 9 });
    expect(JSON.parse(items.get(SETTINGS_KEY)!)).toMatchObject({ simDistance: 9 });
    // "Default" (value '6') stores the default and stays shown as Default; a new page reads a stored choice back selected.
    change('setting-sim-distance', '6');
    expect(o.onSettings).toHaveBeenLastCalledWith({ ...SETTINGS_DEFAULTS, simDistance: 6 });
    expect(loadSettings(storage).simDistance).toBe(6);
    expect(simShownText()).toBe('Default (6)');
    change('setting-sim-distance', '3');
    dom.body.replaceChildren();
    mount({ settings: loadSettings(storage) });
    expect(dom.el('setting-sim-distance').value).toBe('3');
  });

  test('"Simulation distance" mounted as the start screen does (rdMax and defaultRd null): RD Default offers 2 … 16 and "Default (6)"; a stored RD 8 offers 2 … 8 and shows a stored 10 as 8; defaultRd 8 offers 2 … 8 (SP7b spec §8, D10)', () => {
    mount({ rdMax: null, defaultRd: null, settings: { ...SETTINGS_DEFAULTS, rd: null } });
    expect(simTexts()).toEqual(['Default (6)', ...range(2, 16)]);
    dom.body.replaceChildren();
    mount({ rdMax: null, defaultRd: null, settings: { ...SETTINGS_DEFAULTS, rd: 8, simDistance: 10 } });
    expect(simTexts()).toEqual(['Default (6)', ...range(2, 8)]);
    expect(dom.el('setting-sim-distance').value).toBe('8');
    dom.body.replaceChildren();
    mount({ rdMax: null, defaultRd: 8, settings: { ...SETTINGS_DEFAULTS, rd: null } });
    expect(simTexts()).toEqual(['Default (6)', ...range(2, 8)]);
  });

  test('"Simulation distance" is bounded by rdMax too: a stored RD 16 with rdMax 8 offers 2 … 8 and shows a stored 12 as 8 (SP7b spec §8, D10; rulings P33)', () => {
    const { o } = mount({ rdMax: 8, settings: { ...SETTINGS_DEFAULTS, rd: 16, simDistance: 12 } });
    expect(simTexts()).toEqual(['Default (6)', ...range(2, 8)]);
    expect(dom.el('setting-sim-distance').value).toBe('8');
    // Shown as 8, stored 12: nothing is written until the user changes the row.
    expect(o.onSettings).not.toHaveBeenCalled();
  });

  test('the greyed rows are disabled and change nothing', () => {
    const { o } = mount();
    const greyed = dom.el('settings-greyed');
    // Below the Graphics rows.
    const graphics = dom.el('settings-graphics');
    expect(greyed.parentElement).toBe(graphics);
    expect(graphics.children.at(-1)).toBe(greyed);
    expect(greyed.querySelectorAll('span').map((sp) => sp.textContent)).toEqual(['Fog distance', 'Clouds', 'Shadows', 'Quality preset']);
    expect(GREYED_ROWS).toEqual(['Fog distance', 'Clouds', 'Shadows', 'Quality preset']);
    expect(greyed.textContent).toContain(GREYED_NOTE);
    expect(GREYED_NOTE).toBe('Coming in SP11');
    const controls = [...greyed.querySelectorAll('input'), ...greyed.querySelectorAll('select')];
    expect(controls).toHaveLength(4);
    const quality = greyed.querySelectorAll('select')[0]!;
    expect(quality.options.map((op) => op.textContent)).toEqual(['Low', 'Medium', 'High', 'Ultra']);
    for (const c of controls) {
      expect(c.disabled, c.tagName).toBe(true);
      // No id: no setting behind them.
      expect(c.id, c.tagName).toBe('');
      c.value = '1';
      c.dispatchEvent(new Event('change'));
      c.dispatchEvent(new Event('input'));
    }
    expect(o.onSettings).not.toHaveBeenCalled();
  });

  test('open shows it; close hides it and calls onClose once', () => {
    const { panel, o } = mount();
    const overlay = dom.el('settings-panel');
    expect(overlay.hidden).toBe(true);
    expect(panel.isOpen).toBe(false);
    panel.open();
    expect(overlay.hidden).toBe(false);
    expect(panel.isOpen).toBe(true);
    dom.el('settings-close').click();
    expect(overlay.hidden).toBe(true);
    expect(panel.isOpen).toBe(false);
    expect(o.onClose).toHaveBeenCalledTimes(1);
    panel.close();
    expect(o.onClose).toHaveBeenCalledTimes(1);
  });

  test('Esc closes and is consumed', () => {
    const { panel, o } = mount();
    // Closed, the screen leaves Esc alone: the map's drawer, or the browser, gets it.
    expect(esc().defaultPrevented).toBe(false);
    expect(o.onClose).not.toHaveBeenCalled();
    panel.open();
    const other = Object.assign(new Event('keydown', { cancelable: true }), { code: 'KeyQ', key: 'q' });
    dom.document.dispatchEvent(other);
    expect(panel.isOpen).toBe(true);
    expect(other.defaultPrevented).toBe(false);
    // `installShortcuts` (on window, after the document) ignores a default-prevented key.
    expect(esc().defaultPrevented).toBe(true);
    expect(panel.isOpen).toBe(false);
    expect(dom.el('settings-panel').hidden).toBe(true);
    expect(o.onClose).toHaveBeenCalledTimes(1);
    // The listener goes with the screen: a later Esc is not consumed and does not call onClose again.
    expect(esc().defaultPrevented).toBe(false);
    expect(o.onClose).toHaveBeenCalledTimes(1);
  });

  test('dispose removes the screen and its Esc listener without calling onClose', () => {
    const { panel, o } = mount();
    panel.open();
    panel.dispose();
    expect(dom.body.querySelector('#settings-panel')).toBeNull();
    expect(esc().defaultPrevented).toBe(false);
    expect(o.onClose).not.toHaveBeenCalled();
    expect(panel.isOpen).toBe(false);
  });
});
