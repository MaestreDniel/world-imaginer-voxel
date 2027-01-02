/**
 * The Settings screen (SP5b spec §1.4, D9), over the start screen (its Settings) or over the world (G, and the help's
 * "Settings (G)"); it replaces the help's settings block (SP4a spec §7.4, D31). Three tabs: **Graphics**, the render
 * distance (applied live since SP4b, spec §5), the simulation distance (SP7b spec §8, D10), the FPS cap, the field of
 * view, the brightness, "Night vision (L)" (SP6a spec §6.2, D15) and "Water" (Fast / Fancy, SP7a spec §7, D10), then the
 * rows SP11 fills, greyed (disabled elements with no setting behind them); **Controls**, the mouse sensitivity and "Hold
 * mouse button to repeat" (SP5a spec §4.1); **Audio**, a volume for each of `VOLUME_KINDS` (`#setting-volume-<kind>`),
 * "Ambience plays" (`#setting-ambience-turns`; SP8c1 spec §5.6) and "Mute (K)" (`#setting-muted`; SP8c1 spec
 * §7.2). The rows keep the help's ids (`#setting-rd`, `#setting-fps-cap`,
 * `#setting-fov`, `#setting-brightness`, `#setting-sensitivity`, `#setting-hold-repeat`), night vision's is
 * `#setting-night-vision`, the water's `#setting-water` and the simulation distance's `#setting-sim-distance`. Every
 * change applies at once: `onSettings` gets the whole new settings, which its owner keeps in this browser
 * (`wi.world.settings`, `settings.ts`). The render distance's choices are "Default (n)" and 4 … `rdMax` in the
 * world; from the start screen, where no capability probe runs, "Default" with no number and 4 … 16. The simulation
 * distance's are "Default (6)" (or "Default (n)" when the RD in effect n is below 6) and 2 … the RD in effect (the
 * stored RD, else the default RD, else the RD select's last choice), rebuilt when the RD changes. Esc closes it and is
 * consumed. All text goes through `textContent`.
 */
import { TURNS, type AmbienceTurns } from '../audio/model/turns';
import { RD_MAX, RD_MIN, SIM_MIN } from '../engine/renderDistance';
import { VOLUME_KINDS } from '../sound/volumes';
import { el } from './common/dom';
import { AMBIENCE_TURNS, FPS_CAPS, normalizeSettings, SETTING_RANGES, SETTINGS_DEFAULTS, VOLUME_RANGE, type WorldSettings } from './settings';

export interface SettingsPanelOptions {
  readonly settings: WorldSettings;
  /**
   * Called with the whole new settings after each change; every one applies live. An rd change is the page's cue to
   * apply the render distance live and save it (SP4b spec §5); `setRd` never calls it.
   */
  onSettings(s: WorldSettings): void;
  /**
   * The RD select's last choice: in the world min(16, the accepted reservation's cap) (SP4b spec §5); null from the
   * start screen (16).
   */
  readonly rdMax: number | null;
  /** The number "Default" names (`defaultRenderDistance`): the world's; null from the start screen ("Default"). */
  readonly defaultRd: number | null;
  /** Called once each time the screen closes. */
  onClose(): void;
}

export interface SettingsPanel {
  open(): void;
  close(): void;
  readonly isOpen: boolean;
  /**
   * Shows `rd` (null: "Default") in `#setting-rd` and the screen's copy of the settings, without calling
   * `onSettings`: a render distance applied elsewhere (a notice's "Lower to RD n") is what a later FOV or brightness
   * change sends back (SP4b spec §5: nothing changes the saved RD except the user). The simulation distance's choices
   * follow it (SP7b spec §8).
   */
  setRd(rd: number | null): void;
  /**
   * Shows night vision `on` in `#setting-night-vision` and the screen's copy of the settings, without calling
   * `onSettings`: L changed it (SP6a spec §6.2), so the checkbox follows and a later change sends it back.
   */
  setNightVision(on: boolean): void;
  /**
   * Shows mute `on` in `#setting-muted` and the screen's copy of the settings, without calling `onSettings`: K changed it
   * (SP8c1 spec §7.2).
   */
  setMuted(on: boolean): void;
  /** Removes the screen and its Esc listener; `onClose` is not called. */
  dispose(): void;
}

/** The rows SP11 fills (SP5b spec D9; master §4.16), shown disabled with no setting behind them. */
export const GREYED_ROWS: readonly string[] = ['Fog distance', 'Clouds', 'Shadows', 'Quality preset'];
/** The greyed rows' note. */
export const GREYED_NOTE = 'Coming in SP11';
const QUALITY_PRESETS = ['Low', 'Medium', 'High', 'Ultra'] as const;
/** The Water row's choices (SP7a spec §7, D10): the setting's value and its label. */
const WATER_TIERS: readonly (readonly [WorldSettings['water'], string])[] = [['fast', 'Fast'], ['fancy', 'Fancy']];

/** The labels of "Ambience plays" (SP8c1 spec §5.6). */
const TURN_LABELS: Readonly<Record<AmbienceTurns, string>> = { always: 'Always', frequent: 'Frequent', standard: 'Standard', never: 'Never' };

/** A range of seconds in words, in minutes where both its ends are whole ones. */
function spanText([from, to]: readonly [number, number]): string {
  return from % 60 === 0 && to % 60 === 0 ? `${from / 60} to ${to / 60} min` : `${from} to ${to} s`;
}

/** What each choice of "Ambience plays" does. */
function turnsHint(often: AmbienceTurns): string {
  if (often === 'always') return 'Without a pause';
  if (often === 'never') return 'Blocks, steps and water still sound';
  return `${spanText(TURNS[often].on)}, then ${spanText(TURNS[often].off)} of silence`;
}

/** The RD choices: "Default (n)" (or "Default"), then RD_MIN … rdMax (SP4b spec §5). */
function rdSelect(defaultRd: number | null, rdMax: number): HTMLSelectElement {
  const select = el('select');
  select.id = 'setting-rd';
  const def = el('option', '', defaultRd === null ? 'Default' : `Default (${defaultRd})`);
  def.value = '';
  select.append(def);
  for (let n = RD_MIN; n <= rdMax; n++) {
    const opt = el('option', '', String(n));
    opt.value = String(n);
    select.append(opt);
  }
  return select;
}

/** Selects `rd` in the RD select ('' for null, "Default"); a saved rd above `rdMax` shows as `rdMax`. */
function showRd(select: HTMLSelectElement, rd: number | null, rdMax: number): void {
  select.value = rd === null ? '' : String(Math.min(rd, rdMax));
}

/**
 * The simulation distance's bound (SP7b spec §8, D10): the RD in effect, which is the stored rd, else the default RD
 * ("Default (n)"'s n), else `rdMax` (the start screen's Default), never above `rdMax`.
 */
function simBound(rd: number | null, defaultRd: number | null, rdMax: number): number {
  return Math.min(rd ?? defaultRd ?? rdMax, rdMax);
}

/**
 * The simulation distance's choices under `bound`: "Default (n)" (n the default clamped to the bound), then SIM_MIN …
 * bound; `sim` selected, a value above the bound as the bound (the stored choice kept). Default's value is the default's
 * own ('6'), so a stored 6 selects it: the first option with that value, and at a bound below 6 the only one.
 */
function showSim(select: HTMLSelectElement, sim: number, bound: number): void {
  const def = SETTINGS_DEFAULTS.simDistance;
  const first = el('option', '', `Default (${Math.min(def, bound)})`);
  first.value = String(def);
  const options = [first];
  for (let n = SIM_MIN; n <= bound; n++) {
    const opt = el('option', '', String(n));
    opt.value = String(n);
    options.push(opt);
  }
  select.replaceChildren(...options);
  select.value = String(sim === def ? def : Math.min(sim, bound));
}

function fpsSelect(cap: WorldSettings['fpsCap']): HTMLSelectElement {
  const select = el('select');
  select.id = 'setting-fps-cap';
  for (const c of FPS_CAPS) {
    const opt = el('option', '', c === 0 ? 'Off (the display\'s rate)' : `${c} fps`);
    opt.value = String(c);
    select.append(opt);
  }
  select.value = String(cap);
  return select;
}

function rangeInput(id: string, r: { readonly min: number; readonly max: number; readonly step: number }, value: number): HTMLInputElement {
  const input = el('input');
  input.id = id;
  input.type = 'range';
  input.setAttribute('min', String(r.min));
  input.setAttribute('max', String(r.max));
  input.setAttribute('step', String(r.step));
  input.value = String(value);
  return input;
}

const percent = (v: number): string => `${v} %`;

const showValue: Readonly<Record<keyof typeof SETTING_RANGES, (v: number) => string>> = {
  fov: (v) => `${v}°`,
  sensitivity: (v) => `×${v.toFixed(1)}`,
  brightness: (v) => percent(Math.round(v * 100)),
};

function settingRow(label: string, control: HTMLElement, value?: HTMLElement): HTMLElement {
  const row = el('label', 'help-setting');
  row.append(el('span', 'help-setting-label', label), control);
  if (value !== undefined) row.append(value);
  return row;
}

/** The greyed rows: a disabled slider, two disabled checkboxes and a disabled Low…Ultra select, none listened to. */
function greyedRows(): HTMLElement {
  const section = el('div', 'settings-greyed');
  section.id = 'settings-greyed';
  const [fog, clouds, shadows, quality] = GREYED_ROWS;
  const fogInput = el('input');
  fogInput.type = 'range';
  const cloudsBox = el('input');
  cloudsBox.type = 'checkbox';
  const shadowsBox = el('input');
  shadowsBox.type = 'checkbox';
  const preset = el('select');
  for (const p of QUALITY_PRESETS) preset.append(el('option', '', p));
  for (const c of [fogInput, cloudsBox, shadowsBox, preset]) {
    c.disabled = true;
    c.setAttribute('aria-disabled', 'true');
  }
  section.append(
    settingRow(fog!, fogInput),
    settingRow(clouds!, cloudsBox),
    settingRow(shadows!, shadowsBox),
    settingRow(quality!, preset),
    el('p', 'settings-greyed-note', GREYED_NOTE),
  );
  section.style.opacity = '0.5';
  return section;
}

export function mountSettingsPanel(host: HTMLElement, o: SettingsPanelOptions): SettingsPanel {
  let settings = normalizeSettings(o.settings);
  let isOpen = false;
  const rdMax = o.rdMax ?? RD_MAX;
  const change = (patch: Partial<WorldSettings>): void => {
    settings = normalizeSettings({ ...settings, ...patch });
    o.onSettings({ ...settings });
  };

  const overlay = el('div', 'world-help settings-panel');
  overlay.id = 'settings-panel';
  overlay.hidden = true;
  const closeButton = el('button', 'help-close', 'Close');
  closeButton.id = 'settings-close';
  closeButton.type = 'button';
  closeButton.addEventListener('click', () => close());

  // Graphics.
  const graphics = el('section', 'help-settings');
  graphics.id = 'settings-graphics';
  const rd = rdSelect(o.defaultRd, rdMax);
  showRd(rd, settings.rd, rdMax);
  // The simulation distance (SP7b spec §8, D10): right after the RD, offered up to the RD in effect and rebuilt when it
  // changes; live (the page's reveal manager reads it each frame).
  const sim = el('select');
  sim.id = 'setting-sim-distance';
  const simShown = (): void => showSim(sim, settings.simDistance, simBound(settings.rd, o.defaultRd, rdMax));
  simShown();
  sim.addEventListener('change', () => {
    change({ simDistance: Number(sim.value) });
    simShown(); // a picked 6 shows as Default, as a stored 6 does
  });
  rd.addEventListener('change', () => {
    change({ rd: rd.value === '' ? null : Number(rd.value) });
    simShown();
  });
  const fps = fpsSelect(settings.fpsCap);
  fps.addEventListener('change', () => change({ fpsCap: Number(fps.value) as WorldSettings['fpsCap'] }));
  graphics.append(settingRow('Render distance', rd), settingRow('Simulation distance', sim), settingRow('FPS cap', fps));

  // Controls.
  const controls = el('section', 'help-settings');
  controls.id = 'settings-controls';

  const ranges: [HTMLElement, string, keyof typeof SETTING_RANGES, string][] = [
    [graphics, 'setting-fov', 'fov', 'Field of view'],
    [graphics, 'setting-brightness', 'brightness', 'Brightness'],
    [controls, 'setting-sensitivity', 'sensitivity', 'Mouse sensitivity'],
  ];
  for (const [section, id, key, label] of ranges) {
    const input = rangeInput(id, SETTING_RANGES[key], settings[key]);
    const shown = el('span', 'help-setting-value', showValue[key](settings[key]));
    input.addEventListener('input', () => {
      change({ [key]: Number(input.value) });
      shown.textContent = showValue[key](settings[key]);
    });
    section.append(settingRow(label, input, shown));
  }
  // Night vision (SP6a spec §6.2, D15): right after the brightness; L changes it too (`setNightVision`).
  const nightVision = el('input');
  nightVision.id = 'setting-night-vision';
  nightVision.type = 'checkbox';
  nightVision.checked = settings.nightVision;
  nightVision.addEventListener('change', () => change({ nightVision: nightVision.checked }));
  graphics.append(settingRow('Night vision (L)', nightVision));
  // The water tier (SP7a spec §7, D10): right after night vision, live (the page writes one uniform).
  const water = el('select');
  water.id = 'setting-water';
  for (const [value, text] of WATER_TIERS) {
    const opt = el('option', '', text);
    opt.value = value;
    water.append(opt);
  }
  water.value = settings.water;
  water.addEventListener('change', () => change({ water: water.value as WorldSettings['water'] }));
  graphics.append(settingRow('Water', water));
  graphics.append(greyedRows());
  // Hold to repeat (SP5a spec §4.1, D6): off by default, remembered with the other settings.
  const holdRepeat = el('input');
  holdRepeat.id = 'setting-hold-repeat';
  holdRepeat.type = 'checkbox';
  holdRepeat.checked = settings.holdRepeat;
  holdRepeat.addEventListener('change', () => change({ holdRepeat: holdRepeat.checked }));
  controls.append(settingRow('Hold mouse button to repeat', holdRepeat));

  // Audio (SP8c1 spec §7.2): a slider for each kind of sound, how often the ambience plays (§5.6), then Mute; K changes
  // it too (`setMuted`).
  const audio = el('section', 'help-settings');
  audio.id = 'settings-audio';
  for (const { id, label, hint } of VOLUME_KINDS) {
    const input = rangeInput(`setting-volume-${id}`, VOLUME_RANGE, settings.volumes[id]);
    const shown = el('span', 'help-setting-value', percent(settings.volumes[id]));
    input.addEventListener('input', () => {
      change({ volumes: { ...settings.volumes, [id]: Number(input.value) } });
      shown.textContent = percent(settings.volumes[id]);
    });
    const row = settingRow(label, input, shown);
    if (hint !== '') row.append(el('span', 'help-setting-hint', hint));
    audio.append(row);
  }
  const turns = el('select');
  turns.id = 'setting-ambience-turns';
  for (const often of AMBIENCE_TURNS) {
    const opt = el('option', '', TURN_LABELS[often]);
    opt.value = often;
    turns.append(opt);
  }
  turns.value = settings.ambienceTurns;
  const turnsShown = el('span', 'help-setting-hint', turnsHint(settings.ambienceTurns));
  turns.addEventListener('change', () => {
    change({ ambienceTurns: turns.value as AmbienceTurns });
    turnsShown.textContent = turnsHint(settings.ambienceTurns);
  });
  const turnsRow = settingRow('Ambience plays', turns);
  turnsRow.append(turnsShown);
  audio.append(turnsRow);
  const muted = el('input');
  muted.id = 'setting-muted';
  muted.type = 'checkbox';
  muted.checked = settings.muted;
  muted.addEventListener('change', () => change({ muted: muted.checked }));
  audio.append(settingRow('Mute (K)', muted));

  // The tabs: one section shown at a time, Graphics first.
  const tab = (id: string, text: string, section: HTMLElement): HTMLButtonElement => {
    const b = el('button', 'help-link', text);
    b.id = id;
    b.type = 'button';
    b.addEventListener('click', () => select(section));
    return b;
  };
  const pages: readonly (readonly [HTMLButtonElement, HTMLElement])[] = [
    [tab('settings-tab-graphics', 'Graphics', graphics), graphics],
    [tab('settings-tab-controls', 'Controls', controls), controls],
    [tab('settings-tab-audio', 'Audio', audio), audio],
  ];
  const select = (section: HTMLElement): void => {
    for (const [button, page] of pages) {
      page.hidden = page !== section;
      button.setAttribute('aria-selected', String(page === section));
    }
  };
  select(graphics);
  const tabs = el('nav', 'help-links');
  tabs.setAttribute('role', 'tablist');
  tabs.append(...pages.map(([button]) => button));

  const head = el('header', 'help-head');
  head.append(el('h2', '', 'Settings'), closeButton);
  overlay.append(head, tabs, graphics, controls, audio);
  host.append(overlay);

  // Esc closes the screen, and is consumed, as the help's (final review C-M3, WLD-1): in mode B the map owns the
  // controls while the screen is open, and its window shortcut, which skips a default-prevented key, would otherwise
  // also close its drawer or cut tool with the same press.
  const onKeyDown = (e: KeyboardEvent): void => {
    if (e.code !== 'Escape' && e.key !== 'Escape') return;
    e.preventDefault();
    close();
  };

  function close(): void {
    if (!isOpen) return;
    isOpen = false;
    overlay.hidden = true;
    document.removeEventListener('keydown', onKeyDown);
    o.onClose();
  }

  return {
    open() {
      if (!isOpen) document.addEventListener('keydown', onKeyDown);
      isOpen = true;
      overlay.hidden = false;
    },
    close,
    get isOpen() {
      return isOpen;
    },
    setRd(value) {
      settings = normalizeSettings({ ...settings, rd: value });
      showRd(rd, settings.rd, rdMax);
      simShown();
    },
    setNightVision(on) {
      settings = normalizeSettings({ ...settings, nightVision: on });
      nightVision.checked = settings.nightVision;
    },
    setMuted(on) {
      settings = normalizeSettings({ ...settings, muted: on });
      muted.checked = settings.muted;
    },
    dispose() {
      if (isOpen) document.removeEventListener('keydown', onKeyDown);
      isOpen = false;
      overlay.remove();
    },
  };
}
