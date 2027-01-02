import { describe, expect, test } from 'vitest';
import { effectiveSimDistance } from '../../src/engine/renderDistance';
import { AMBIENCE_TURNS, loadSettings, normalizeSettings, saveSettings, SETTINGS_DEFAULTS, SETTINGS_KEY, type WorldSettings } from '../../src/ui/settings';

/** The sound's defaults (SP8c1 spec §7.2), which an older stored object takes. */
const SOUND = { volumes: { master: 100, effects: 100, ambience: 50 }, muted: false, ambienceTurns: 'frequent' as const };

/** A storage holding `text` under the settings key. */
const holding = (text: string | null) => ({ getItem: (k: string) => (k === SETTINGS_KEY ? text : null) });

function memoryStorage(): Pick<Storage, 'getItem' | 'setItem'> & { readonly items: Map<string, string> } {
  const items = new Map<string, string>();
  return { items, getItem: (k) => items.get(k) ?? null, setItem: (k, v) => { items.set(k, v); } };
}

describe('loadSettings (SP4a spec §7.4, D31)', () => {
  test('the key and the defaults', () => {
    expect(SETTINGS_KEY).toBe('wi.world.settings');
    expect(SETTINGS_DEFAULTS).toEqual({ rd: null, fpsCap: 0, fov: 70, sensitivity: 1, brightness: 0.3, mapMode: 'full', watchLive: true, holdRepeat: false, nightVision: false, water: 'fancy', simDistance: 6, ...SOUND });
  });

  test('defaults with a null storage, with a throwing storage and with bad JSON', () => {
    expect(loadSettings(null)).toEqual(SETTINGS_DEFAULTS);
    expect(loadSettings({ getItem: () => { throw new Error('SecurityError'); } })).toEqual(SETTINGS_DEFAULTS);
    expect(loadSettings(holding('{rd: 8'))).toEqual(SETTINGS_DEFAULTS);
    expect(loadSettings(holding(null))).toEqual(SETTINGS_DEFAULTS);
    for (const text of ['42', 'null', '"x"', '[8, 60]']) expect(loadSettings(holding(text)), text).toEqual(SETTINGS_DEFAULTS);
  });

  test('{rd: 99, fov: \'x\', brightness: 2, fpsCap: 75} → {rd: 16, fov: 70, brightness: 1, fpsCap: 0}', () => {
    expect(loadSettings(holding(JSON.stringify({ rd: 99, fov: 'x', brightness: 2, fpsCap: 75 }))))
      .toEqual({ ...SETTINGS_DEFAULTS, rd: 16, fov: 70, sensitivity: 1, brightness: 1, fpsCap: 0 });
  });

  test('each field clamps to its range; a missing or wrong-typed field falls back to its default', () => {
    expect(loadSettings(holding(JSON.stringify({ rd: 1, fpsCap: 144, fov: 10, sensitivity: 0, brightness: -1 }))))
      .toEqual({ ...SETTINGS_DEFAULTS, rd: 4, fpsCap: 144, fov: 50, sensitivity: 0.1, brightness: 0 });
    expect(loadSettings(holding(JSON.stringify({ fov: 120, sensitivity: 9 })))).toMatchObject({ fov: 100, sensitivity: 5 });
    expect(loadSettings(holding(JSON.stringify({ rd: 7.6 }))).rd).toBe(8);
    expect(loadSettings(holding(JSON.stringify({ rd: null }))).rd).toBeNull();
    expect(loadSettings(holding(JSON.stringify({ rd: '8', fpsCap: '60', sensitivity: true, brightness: null }))))
      .toEqual(SETTINGS_DEFAULTS);
    for (const cap of [0, 30, 60, 120, 144]) expect(loadSettings(holding(JSON.stringify({ fpsCap: cap }))).fpsCap).toBe(cap);
  });

  test('mapMode and watchLive kept through normalizeSettings; a bad value (\'half\', 1) defaults; an old stored object without them gets the defaults (SP4c spec §2.5)', () => {
    expect(normalizeSettings({ ...SETTINGS_DEFAULTS, mapMode: 'split', watchLive: false })).toEqual({ ...SETTINGS_DEFAULTS, mapMode: 'split', watchLive: false });
    expect(normalizeSettings({ mapMode: 'full', watchLive: true })).toMatchObject({ mapMode: 'full', watchLive: true });
    for (const bad of ['half', 1]) {
      const s = normalizeSettings({ mapMode: bad, watchLive: bad });
      expect(s.mapMode, String(bad)).toBe('full');
      expect(s.watchLive, String(bad)).toBe(true);
    }
    // SP4b's stored object (no mapMode, no watchLive): its fields kept, the two new ones at their defaults.
    const old = { rd: 8, fpsCap: 60, fov: 85, sensitivity: 1.7, brightness: 0.55 };
    expect(loadSettings(holding(JSON.stringify(old)))).toEqual({ ...old, mapMode: 'full', watchLive: true, holdRepeat: false, nightVision: false, water: 'fancy', simDistance: 6, ...SOUND });
  });

  test('`holdRepeat` false for a missing or non-boolean value; a boolean kept (SP5a spec §4.1, D6)', () => {
    expect(normalizeSettings({}).holdRepeat).toBe(false);
    for (const bad of [undefined, null, 1, 'true', {}]) expect(normalizeSettings({ holdRepeat: bad }).holdRepeat, String(bad)).toBe(false);
    expect(normalizeSettings({ ...SETTINGS_DEFAULTS, holdRepeat: true })).toEqual({ ...SETTINGS_DEFAULTS, holdRepeat: true });
    expect(normalizeSettings({ holdRepeat: false }).holdRepeat).toBe(false);
    // SP4c's stored object (no holdRepeat): its fields kept, the setting off.
    const sp4c = { rd: 8, fpsCap: 60, fov: 85, sensitivity: 1.7, brightness: 0.55, mapMode: 'split', watchLive: false };
    expect(loadSettings(holding(JSON.stringify(sp4c)))).toEqual({ ...sp4c, holdRepeat: false, nightVision: false, water: 'fancy', simDistance: 6, ...SOUND });
  });

  test('`nightVision`: a stored object without it normalises to false; a non-boolean defaults; true survives a round trip (SP6a spec §6.2, D15)', () => {
    expect(normalizeSettings({}).nightVision).toBe(false);
    for (const bad of [undefined, null, 1, 'true', {}]) expect(normalizeSettings({ nightVision: bad }).nightVision, String(bad)).toBe(false);
    // SP5c's stored object (no nightVision): its fields kept, night vision off.
    const sp5c = { rd: 8, fpsCap: 60, fov: 85, sensitivity: 1.7, brightness: 0.55, mapMode: 'split', watchLive: false, holdRepeat: true };
    expect(loadSettings(holding(JSON.stringify(sp5c)))).toEqual({ ...sp5c, nightVision: false, water: 'fancy', simDistance: 6, ...SOUND });
    const storage = memoryStorage();
    saveSettings(storage, { ...SETTINGS_DEFAULTS, nightVision: true });
    expect(JSON.parse(storage.items.get(SETTINGS_KEY)!)).toMatchObject({ nightVision: true });
    expect(loadSettings(storage)).toEqual({ ...SETTINGS_DEFAULTS, nightVision: true });
    saveSettings(storage, loadSettings(storage));
    expect(loadSettings(storage).nightVision).toBe(true);
  });

  test('`water`: a stored object without it normalises to \'fancy\'; \'fast\' kept; anything else \'fancy\' (SP7a spec §7, D10)', () => {
    expect(normalizeSettings({}).water).toBe('fancy');
    expect(normalizeSettings({ water: 'fast' }).water).toBe('fast');
    expect(normalizeSettings({ water: 'fancy' }).water).toBe('fancy');
    for (const bad of [undefined, null, 0, 1, true, 'Fast', 'fabulous', '', {}]) expect(normalizeSettings({ water: bad }).water, String(bad)).toBe('fancy');
    // SP6b's stored object (no water): its fields kept, Fancy (Medium's tier).
    const sp6b = { rd: 8, fpsCap: 60, fov: 85, sensitivity: 1.7, brightness: 0.55, mapMode: 'split', watchLive: false, holdRepeat: true, nightVision: true };
    expect(loadSettings(holding(JSON.stringify(sp6b)))).toEqual({ ...sp6b, water: 'fancy', simDistance: 6, ...SOUND });
    const storage = memoryStorage();
    saveSettings(storage, { ...SETTINGS_DEFAULTS, water: 'fast' });
    expect(JSON.parse(storage.items.get(SETTINGS_KEY)!)).toMatchObject({ water: 'fast' });
    expect(loadSettings(storage)).toEqual({ ...SETTINGS_DEFAULTS, water: 'fast' });
  });

  test('`simDistance`: a stored object without it normalises to 6; 1 → 2, 17 → 16, 7.4 → 7, \'x\' → 6; the effective value is min(stored, RD) (SP7b spec §8, D10)', () => {
    expect(SETTINGS_DEFAULTS.simDistance).toBe(6);
    expect(normalizeSettings({}).simDistance).toBe(6);
    expect(normalizeSettings({ simDistance: 1 }).simDistance).toBe(2);
    expect(normalizeSettings({ simDistance: 17 }).simDistance).toBe(16);
    expect(normalizeSettings({ simDistance: 7.4 }).simDistance).toBe(7);
    expect(normalizeSettings({ simDistance: 'x' }).simDistance).toBe(6);
    for (const bad of [undefined, null, Number.NaN, Number.POSITIVE_INFINITY, true, '8', {}]) expect(normalizeSettings({ simDistance: bad }).simDistance, String(bad)).toBe(6);
    // SP7a's stored object (no simDistance): its fields kept, the default 6, with no migration.
    const sp7a = { rd: 8, fpsCap: 60, fov: 85, sensitivity: 1.7, brightness: 0.55, mapMode: 'split', watchLive: false, holdRepeat: true, nightVision: true, water: 'fast' };
    expect(loadSettings(holding(JSON.stringify(sp7a)))).toEqual({ ...sp7a, simDistance: 6, ...SOUND });
    const storage = memoryStorage();
    saveSettings(storage, { ...SETTINGS_DEFAULTS, simDistance: 10 });
    expect(JSON.parse(storage.items.get(SETTINGS_KEY)!)).toMatchObject({ simDistance: 10 });
    expect(loadSettings(storage)).toEqual({ ...SETTINGS_DEFAULTS, simDistance: 10 });
    expect(effectiveSimDistance(10, 8)).toBe(8);
    expect(effectiveSimDistance(4, 12)).toBe(4);
  });
});

describe('the sound\'s settings (SP8c1 spec §7.2)', () => {
  test('`volumes` and `muted`: old settings take the defaults; each volume a whole number in 0-100, a bad one its own default; only a boolean mutes', () => {
    expect(normalizeSettings({ rd: 8 })).toMatchObject({ rd: 8, ...SOUND });
    expect(normalizeSettings({ volumes: { master: 140, effects: 33.4, ambience: 'x' }, muted: 1 }))
      .toMatchObject({ volumes: { master: 100, effects: 33, ambience: 50 }, muted: false });
    expect(normalizeSettings({ volumes: { master: -1, effects: 0, weather: 20 }, muted: true }))
      .toMatchObject({ volumes: { master: 0, effects: 0, ambience: 50 }, muted: true });
    expect(Object.keys(normalizeSettings({ volumes: { weather: 20 } }).volumes)).toEqual(['master', 'effects', 'ambience']);
    for (const bad of [undefined, null, 40, 'loud', [10, 20, 30], { master: Number.NaN, effects: null, ambience: '20' }]) {
      expect(normalizeSettings({ volumes: bad }).volumes, JSON.stringify(bad)).toEqual(SOUND.volumes);
    }
    for (const bad of [undefined, null, 1, 'true', {}]) expect(normalizeSettings({ muted: bad }).muted, String(bad)).toBe(false);
  });

  test('`ambienceTurns`: \'frequent\' for settings stored before it and for an unknown value; each of the four kept (SP8c1 spec §5.6)', () => {
    // As stored before it: the volumes and the mute, and nothing of the turns.
    expect(normalizeSettings({ volumes: { master: 80, effects: 30, ambience: 10 }, muted: true }))
      .toMatchObject({ volumes: { master: 80, effects: 30, ambience: 10 }, muted: true, ambienceTurns: 'frequent' });
    for (const bad of [undefined, null, 0, true, 'Always', 'sometimes', '', ['always'], {}]) expect(normalizeSettings({ ambienceTurns: bad }).ambienceTurns, String(bad)).toBe('frequent');
    expect(AMBIENCE_TURNS).toEqual(['always', 'frequent', 'standard', 'never']);
    for (const often of AMBIENCE_TURNS) {
      const storage = memoryStorage();
      saveSettings(storage, { ...SETTINGS_DEFAULTS, ambienceTurns: often });
      expect(loadSettings(storage)).toEqual({ ...SETTINGS_DEFAULTS, ambienceTurns: often });
    }
  });

  test('the defaults cannot be changed through their volumes', () => {
    expect(Object.isFrozen(SETTINGS_DEFAULTS)).toBe(true);
    expect(Object.isFrozen(SETTINGS_DEFAULTS.volumes)).toBe(true);
  });
});

describe('saveSettings', () => {
  test('a round-trip', () => {
    const storage = memoryStorage();
    const s: WorldSettings = { rd: 10, fpsCap: 60, fov: 85, sensitivity: 1.7, brightness: 0.55, mapMode: 'split', watchLive: false, holdRepeat: true, nightVision: true, water: 'fast', simDistance: 9, volumes: { master: 80, effects: 0, ambience: 65 }, muted: true, ambienceTurns: 'standard' };
    saveSettings(storage, s);
    expect([...storage.items.keys()]).toEqual(['wi.world.settings']);
    expect(loadSettings(storage)).toEqual(s);
    saveSettings(storage, SETTINGS_DEFAULTS);
    expect(loadSettings(storage)).toEqual(SETTINGS_DEFAULTS);
  });

  test('a throwing storage (quota, private mode) and a null storage are ignored', () => {
    expect(() => saveSettings({ setItem: () => { throw new Error('QuotaExceededError'); } }, SETTINGS_DEFAULTS)).not.toThrow();
    expect(() => saveSettings(null, SETTINGS_DEFAULTS)).not.toThrow();
  });
});
