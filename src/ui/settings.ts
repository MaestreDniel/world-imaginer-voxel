/**
 * The settings schema (SP4a spec §7.4, D31; SP5b spec §1.4): render distance, FPS cap, field of view, mouse sensitivity,
 * brightness, night vision (SP6a spec §6.2), the water tier (SP7a spec §7, D10), the simulation distance (SP7b spec
 * §8, D10), the sound's volumes and mute and how often its ambience plays (SP8c1 spec §7.2, §5.6), persisted in
 * `localStorage` behind try/catch (master §4.16), shared by every world of this browser. SP5b's Settings screen
 * (`settingsPanel.ts`) shows and changes them; the map's mode and Watch live stay in the map.
 */
import type { AmbienceTurns } from '../audio/model/turns';
import { MEDIUM } from '../core/params/graphicsPresets';
import { RD_MAX, RD_MIN, SIM_MIN } from '../engine/renderDistance';
import { VOLUME_KINDS, type VolumeKind, type Volumes } from '../sound/volumes';

export interface WorldSettings {
  /** null: the default (`defaultRenderDistance`); the page resolves it once under the reservation's cap (ruling P36). */
  rd: number | null;
  /** 0: no cap (the display's rate). */
  fpsCap: 0 | 30 | 60 | 120 | 144;
  /** Vertical field of view, degrees. */
  fov: number;
  sensitivity: number;
  brightness: number;
  /** The map's mode in the world (SP4c spec §2.2, §2.5, D16): full screen, or side by side with the 3D. */
  mapMode: 'full' | 'split';
  /** Mode A's "Watch live" (SP4c spec §2.1, §2.5): an Apply that rebuilds the world hides the map to show it. */
  watchLive: boolean;
  /** "Hold mouse button to repeat" (SP5a spec §4.1, D6): a held LMB or RMB repeats its action; off, one per click. */
  holdRepeat: boolean;
  /**
   * Night vision (SP6a spec §6.2, D15): L or Settings › Graphics; every light level shown at full brightness in its own
   * tint, eased over 0.3 s by the frame. Remembered in this browser like the brightness; off by default.
   */
  nightVision: boolean;
  /**
   * The water tier (SP7a spec §7, D10): Settings › Graphics' "Water", live (one uniform, `WorldRenderer.setWaterTier`).
   * Fancy by default, Medium's (master §4.16); remembered in this browser.
   */
  water: 'fast' | 'fancy';
  /**
   * The simulation distance in columns (SP7b spec §8, D10): Settings › Graphics' "Simulation distance", `SIM_MIN` …
   * `RD_MAX`, Medium's 6 by default; in effect min(it, the render distance in effect) (`effectiveSimDistance`), read
   * at use, so it is live. Remembered in this browser for every world, never in a save.
   */
  simDistance: number;
  /** The sound's volumes, 0 to 100 each, one for each of `VOLUME_KINDS` (SP8c1 spec §7.2): Settings › Audio. */
  volumes: Volumes;
  /** The sound off (SP8c1 spec §7.2): K or Settings › Audio. The volumes stay as they are. */
  muted: boolean;
  /** How often the ambience sounds (SP8c1 spec §5.6): Settings › Audio's "Ambience plays", live. */
  ambienceTurns: AmbienceTurns;
}

/** One volume for each of `VOLUME_KINDS`. */
const volumesFrom = (of: (kind: VolumeKind, start: number) => number): Volumes =>
  Object.fromEntries(VOLUME_KINDS.map((k) => [k.id, of(k.id, k.start)])) as Record<VolumeKind, number>;

/** The `localStorage` key. */
export const SETTINGS_KEY = 'wi.world.settings';

export const SETTINGS_DEFAULTS: Readonly<WorldSettings> = Object.freeze({
  rd: null, fpsCap: 0, fov: 70, sensitivity: 1, brightness: 0.3, mapMode: 'full', watchLive: true, holdRepeat: false,
  nightVision: false, water: MEDIUM.water, simDistance: MEDIUM.simDistance,
  volumes: Object.freeze(volumesFrom((_, start) => start)), muted: false, ambienceTurns: 'frequent',
});

/** The FPS caps offered, in order (spec §6.8). */
export const FPS_CAPS: readonly WorldSettings['fpsCap'][] = [0, 30, 60, 120, 144];

/** How often the ambience sounds, as offered, in order (SP8c1 spec §5.6). */
export const AMBIENCE_TURNS: readonly AmbienceTurns[] = ['always', 'frequent', 'standard', 'never'];

/** The ranges of the continuous settings (spec §7.4: field of view 50-100°). */
export const SETTING_RANGES = Object.freeze({
  fov: { min: 50, max: 100, step: 1 },
  sensitivity: { min: 0.1, max: 5, step: 0.1 },
  brightness: { min: 0, max: 1, step: 0.05 },
});

/** Every volume's range (SP8c1 spec §7.2). */
export const VOLUME_RANGE = Object.freeze({ min: 0, max: 100, step: 1 });

const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
const fieldsOf = (v: unknown): Record<string, unknown> =>
  (typeof v === 'object' && v !== null && !Array.isArray(v) ? v : {}) as Record<string, unknown>;

/**
 * Settings from any value: each field clamped to its range (rd an integer in 4-16, the cap one of `FPS_CAPS`, the map's
 * mode 'full' or 'split', Watch live, hold to repeat and night vision booleans, the water tier 'fast' or 'fancy', the
 * simulation distance an integer in 2-16, each volume an integer in 0-100, mute a boolean, the ambience's turns one of
 * `AMBIENCE_TURNS`); a field that is missing, non-numeric or of the wrong type takes its default (so an object stored
 * before SP4c gets the map's defaults, one stored before SP5a hold to repeat off, one stored before SP6a night vision
 * off, one stored before SP7a Fancy water, one stored before SP7b the simulation distance 6, and one stored before SP8c1
 * the sound on at its starting volumes and the ambience 'frequent', with no migration), and a non-object gives the
 * defaults.
 */
export function normalizeSettings(raw: unknown): WorldSettings {
  const o = fieldsOf(raw);
  const volumes = fieldsOf(o.volumes);
  const range = (key: keyof typeof SETTING_RANGES): number => {
    const v = o[key];
    return isNumber(v) ? clamp(v, SETTING_RANGES[key].min, SETTING_RANGES[key].max) : SETTINGS_DEFAULTS[key];
  };
  const cap = FPS_CAPS.find((c) => c === o.fpsCap);
  return {
    rd: isNumber(o.rd) ? clamp(Math.round(o.rd), RD_MIN, RD_MAX) : null,
    fpsCap: cap ?? SETTINGS_DEFAULTS.fpsCap,
    fov: range('fov'),
    sensitivity: range('sensitivity'),
    brightness: range('brightness'),
    mapMode: o.mapMode === 'split' || o.mapMode === 'full' ? o.mapMode : SETTINGS_DEFAULTS.mapMode,
    watchLive: typeof o.watchLive === 'boolean' ? o.watchLive : SETTINGS_DEFAULTS.watchLive,
    holdRepeat: typeof o.holdRepeat === 'boolean' ? o.holdRepeat : SETTINGS_DEFAULTS.holdRepeat,
    nightVision: typeof o.nightVision === 'boolean' ? o.nightVision : SETTINGS_DEFAULTS.nightVision,
    water: o.water === 'fast' || o.water === 'fancy' ? o.water : SETTINGS_DEFAULTS.water,
    simDistance: isNumber(o.simDistance) ? clamp(Math.round(o.simDistance), SIM_MIN, RD_MAX) : SETTINGS_DEFAULTS.simDistance,
    volumes: volumesFrom((kind, start) => {
      const v = volumes[kind];
      return isNumber(v) ? clamp(Math.round(v), VOLUME_RANGE.min, VOLUME_RANGE.max) : start;
    }),
    muted: typeof o.muted === 'boolean' ? o.muted : SETTINGS_DEFAULTS.muted,
    ambienceTurns: AMBIENCE_TURNS.find((a) => a === o.ambienceTurns) ?? SETTINGS_DEFAULTS.ambienceTurns,
  };
}

/** The saved settings; the defaults when the storage is null or throws (private mode, blocked site data) or the JSON is bad. */
export function loadSettings(storage: Pick<Storage, 'getItem'> | null): WorldSettings {
  if (storage === null) return { ...SETTINGS_DEFAULTS };
  try {
    const text = storage.getItem(SETTINGS_KEY);
    return normalizeSettings(text === null ? null : JSON.parse(text));
  } catch {
    return { ...SETTINGS_DEFAULTS };
  }
}

/** Saves the settings; anything the storage throws (quota, private mode) is ignored. */
export function saveSettings(storage: Pick<Storage, 'setItem'> | null, s: WorldSettings): void {
  if (storage === null) return;
  try {
    storage.setItem(SETTINGS_KEY, JSON.stringify(s));
  } catch {
    // The settings only last for this page then; nothing else depends on them being stored.
  }
}
