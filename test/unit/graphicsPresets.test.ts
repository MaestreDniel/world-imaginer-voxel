import { afterEach, expect, test, vi } from 'vitest';
import { MEDIUM } from '../../src/core/params/graphicsPresets';

test('MEDIUM holds the fields of the Medium row that are read today (SP4a spec §6.10, D17)', () => {
  expect(MEDIUM).toEqual({
    rd: 12, uploadBudgetMs: 2, uploadSections: 32, ao: true, smoothLight: true, water: 'fancy', pixelRatioCap: 1, fogBand: 64, simDistance: 6,
    audioVoices: 24,
  });
});

test('MEDIUM.water is \'fancy\': the Medium row\'s water tier (master §4.16; SP7a spec §7, D10)', () => {
  expect(MEDIUM.water).toBe('fancy');
});

test('MEDIUM.simDistance is 6: the Medium row\'s simulation distance (master §4.16; SP7b spec §8, D10)', () => {
  expect(MEDIUM.simDistance).toBe(6);
});

afterEach(() => {
  vi.doUnmock('../../src/core/params/graphicsPresets');
  vi.resetModules();
});
test('the cap on the voices is the preset\'s `audioVoices` (master §4.16; SP8c1 spec §7.1)', async () => {
  vi.resetModules();
  vi.doMock('../../src/core/params/graphicsPresets', () => ({ MEDIUM: { ...MEDIUM, audioVoices: 3 } }));
  expect((await import('../../src/sound/voices')).VOICES_MAX).toBe(3);
});

test('MEDIUM is frozen', () => {
  expect(Object.isFrozen(MEDIUM)).toBe(true);
});
