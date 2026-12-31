import { describe, expect, test } from 'vitest';
import { canonicalJson, diffGovernance, formatChanges, makeLock, verifyLock, type GovernanceState } from '../harness/lock';
import { evaluateMetric } from '../harness/metric';
import { extraOverPin, seamPinOf } from '../harness/seams';
import { SEAM_PINS } from '../thresholds';

const base: GovernanceState = {
  thresholds: { T1: { band: { max: 0.25, activeFrom: 'SP3a' }, span: { min: 60, activeFrom: 'SP3a' } } },
  startedSps: ['SP0', 'SP1', 'SP2a', 'SP2b', 'SP3a'],
};

describe('canonical JSON and lock', () => {
  test('keys are sorted and undefined fields dropped', () => {
    expect(canonicalJson({ b: 1, a: { d: undefined, c: [2, { z: 1, y: 2 }] } })).toBe('{"a":{"c":[2,{"y":2,"z":1}]},"b":1}');
  });

  test('a lock verifies and detects tampering', () => {
    const lock = makeLock(base);
    expect(verifyLock(lock)).toBe(true);
    expect(verifyLock({ ...lock, sha256: '0'.repeat(64) })).toBe(false);
  });
});

describe('diffGovernance', () => {
  const edit = (f: (s: GovernanceState) => void): GovernanceState => {
    const s = structuredClone(base) as GovernanceState;
    f(s);
    return s;
  };

  test('no change → empty diff', () => {
    expect(diffGovernance(base, structuredClone(base) as GovernanceState)).toEqual([]);
  });

  test('raising a max loosens, lowering it tightens', () => {
    expect(diffGovernance(base, edit((s) => { s.thresholds.T1!.band!.max = 0.3; }))).toEqual([
      { path: 'T1.band', detail: 'max 0.25→0.3', kind: 'LOOSEN' },
    ]);
    expect(diffGovernance(base, edit((s) => { s.thresholds.T1!.band!.max = 0.2; }))[0]!.kind).toBe('TIGHTEN');
  });

  test('lowering a min loosens; a later activeFrom loosens', () => {
    expect(diffGovernance(base, edit((s) => { s.thresholds.T1!.span!.min = 50; }))[0]).toEqual(
      { path: 'T1.span', detail: 'min 60→50', kind: 'LOOSEN' },
    );
    expect(diffGovernance(base, edit((s) => { s.thresholds.T1!.span!.activeFrom = 'SP6a'; }))[0]).toEqual(
      { path: 'T1.span', detail: 'activeFrom SP3a→SP6a', kind: 'LOOSEN' },
    );
  });

  test('restricting a part to fewer tiers loosens; widening its tiers tightens; the lock records them', () => {
    expect(diffGovernance(base, edit((s) => { s.thresholds.T1!.band!.tiers = ['full']; }))).toEqual([
      { path: 'T1.band', detail: 'tiers all→[full]', kind: 'LOOSEN' },
    ]);
    const fullOnly = edit((s) => { s.thresholds.T1!.band!.tiers = ['full']; });
    expect(diffGovernance(fullOnly, edit((s) => { s.thresholds.T1!.band!.tiers = ['quick', 'full']; }))).toEqual([
      { path: 'T1.band', detail: 'tiers [full]→[quick, full]', kind: 'TIGHTEN' },
    ]);
    expect(diffGovernance(fullOnly, base)).toEqual([{ path: 'T1.band', detail: 'tiers [full]→all', kind: 'TIGHTEN' }]);
    expect(diffGovernance(fullOnly, edit((s) => { s.thresholds.T1!.band!.tiers = ['quick']; }))[0]!.kind).toBe('LOOSEN');
    expect(diffGovernance(base, edit((s) => { s.thresholds.T1!.band!.tiers = ['fast', 'quick', 'full']; }))).toEqual([]);
    expect(makeLock(fullOnly).sha256).not.toBe(makeLock(base).sha256);
  });

  test('a tier\'s own max (maxOn) loosens when it is raised, or added over max; lowered or dropped it tightens; the lock records it', () => {
    const at = (quick: number): GovernanceState => edit((s) => { s.thresholds.T1!.band!.maxOn = { quick }; });
    expect(diffGovernance(base, at(0.3))).toEqual([{ path: 'T1.band', detail: 'max on quick 0.25→0.3', kind: 'LOOSEN' }]);
    expect(diffGovernance(at(0.3), at(0.4))).toEqual([{ path: 'T1.band', detail: 'max on quick 0.3→0.4', kind: 'LOOSEN' }]);
    expect(diffGovernance(at(0.4), at(0.3))[0]!.kind).toBe('TIGHTEN');
    expect(diffGovernance(at(0.3), base)).toEqual([{ path: 'T1.band', detail: 'max on quick 0.3→0.25', kind: 'TIGHTEN' }]);
    // A tier's own max that goes with the row's max loosens too.
    expect(diffGovernance(at(0.3), edit((s) => { delete s.thresholds.T1!.band!.max; })).map((c) => `${c.kind} ${c.detail}`)).toEqual(['LOOSEN max 0.25→—', 'LOOSEN max on quick 0.3→—']);
    expect(makeLock(at(0.3)).sha256).not.toBe(makeLock(base).sha256);
  });

  test('removing an active part loosens; adding a part tightens', () => {
    expect(diffGovernance(base, edit((s) => { delete s.thresholds.T1!.span; }))[0]).toEqual(
      { path: 'T1.span', detail: 'removed', kind: 'LOOSEN' },
    );
    expect(diffGovernance(base, edit((s) => { s.thresholds.C1 = { default: { min: 0.05, activeFrom: 'SP6a' } }; }))[0]).toEqual(
      { path: 'C1.default', detail: 'added', kind: 'TIGHTEN' },
    );
  });

  test('removing a started SP loosens; adding one tightens', () => {
    expect(diffGovernance(base, edit((s) => { s.startedSps = ['SP0', 'SP1', 'SP2a', 'SP2b']; }))).toEqual([
      { path: 'startedSps', detail: 'removed SP3a', kind: 'LOOSEN' },
    ]);
    expect(diffGovernance(base, edit((s) => { s.startedSps = [...s.startedSps, 'SP4a']; }))).toEqual([
      { path: 'startedSps', detail: 'added SP4a', kind: 'TIGHTEN' },
    ]);
  });

  test('a seam pin raised or removed loosens; lowered or added tightens; the lock records it', () => {
    const at = (columns: number): GovernanceState => ({ ...base, seamPins: { quick: { default: { columns, voxels: 1093, fronts: 9, extra: 99 } } } });
    expect(diffGovernance(at(16), at(17))).toEqual([{ path: 'SEAM_PINS.quick.default.columns', detail: '16→17', kind: 'LOOSEN' }]);
    expect(diffGovernance(at(16), at(15))[0]!.kind).toBe('TIGHTEN');
    expect(diffGovernance(at(16), base).map((c) => c.kind)).toEqual(['LOOSEN', 'LOOSEN', 'LOOSEN', 'LOOSEN']);
    expect(diffGovernance(base, at(16)).filter((c) => !c.path.endsWith('.extra')).map((c) => c.kind)).toEqual(['TIGHTEN', 'TIGHTEN', 'TIGHTEN']);
    expect(makeLock(at(16)).sha256).not.toBe(makeLock(at(17)).sha256);
  });

  test('a pin of extra voxels raised, added or removed loosens; lowered tightens; fast holds it alone', () => {
    const at = (extra: number): GovernanceState => ({ ...base, seamPins: { fast: { biomes: { extra } } } });
    const path = 'SEAM_PINS.fast.biomes.extra';
    expect(diffGovernance(at(152), at(153))).toEqual([{ path, detail: '152→153', kind: 'LOOSEN' }]);
    expect(diffGovernance(at(152), at(151))).toEqual([{ path, detail: '152→151', kind: 'TIGHTEN' }]);
    // Without its pin a group fails, so a new one lets voxels through that nothing allowed before.
    expect(diffGovernance(base, at(152))).toEqual([{ path, detail: 'added', kind: 'LOOSEN' }]);
    expect(diffGovernance(at(152), base)).toEqual([{ path, detail: 'removed', kind: 'LOOSEN' }]);
    expect(makeLock(at(152)).sha256).not.toBe(makeLock(at(153)).sha256);
  });

  test('C7.extraVoxels: at the pin passes, one over fails; a missing pin fails', () => {
    const errors = (count: number, pin: number | undefined): string[] =>
      evaluateMetric('C7', ['extraVoxels'], { extraVoxels: extraOverPin(count, pin) }, undefined, undefined, 'fast').errors;
    const pin = SEAM_PINS.fast!.biomes!.extra;
    expect(errors(pin, pin)).toEqual([]);
    expect(errors(pin - 1, pin)).toEqual([]);
    expect(errors(pin + 1, pin)).toEqual(['C7.extraVoxels = 1 > max 0']);
    expect(errors(0, undefined)).toEqual(['C7.extraVoxels = NaN (not a number)']);
  });

  test('the pins of extra voxels are the user\'s (2026-12-31; SP8b1 spec §6): each tier\'s worst group 152, 189, 326', () => {
    const extra = (tier: 'fast' | 'quick' | 'full') => Object.fromEntries(Object.entries(SEAM_PINS[tier]!).map(([g, p]) => [g, p.extra]));
    expect([extra('fast'), extra('quick'), extra('full')]).toEqual([
      { default: 0, biomes: 152 }, { default: 99, presets: 40, biomes: 189 }, { default: 138, presets: 41, biomes: 326 },
    ]);
  });

  test('seamPinOf: reading × 1.15, at least one above', () => {
    expect([0, 5, 14, 20, 45, 951].map(seamPinOf)).toEqual([1, 6, 16, 23, 51, 1093]);
  });

  test('formatChanges prints one tagged line per change', () => {
    expect(formatChanges([{ path: 'T1.band', detail: 'max 0.25→0.3', kind: 'LOOSEN' }])).toBe('LOOSEN  T1.band  max 0.25→0.3');
  });
});
