import { describe, expect, test } from 'vitest';
import { CURRENT_SP, SUB_PROJECTS } from '../../src/core/ids';
import { currentSpOf, SP_DEPS, SP_ORDER, STARTED_SPS, spIndex, validateStarted } from '../harness/sp';

describe('started sub-projects', () => {
  test('the committed list is valid', () => {
    expect(validateStarted(STARTED_SPS)).toEqual([]);
  });

  test('the current SP has started', () => {
    expect(STARTED_SPS).toContain(CURRENT_SP);
  });

  test('CURRENT_SP follows the SP3a §9 rule: the last SP of the longest fully started prefix', () => {
    expect(CURRENT_SP).toBe(currentSpOf(STARTED_SPS));
  });

  test('SP8c1 has started (its spec §8.3); SP8b1 stays the current SP, as SP8b2 has not', () => {
    expect(STARTED_SPS.slice(-3)).toEqual(['SP8a', 'SP8b1', 'SP8c1']);
    expect(CURRENT_SP).toBe('SP8b1');
    expect(currentSpOf(STARTED_SPS)).toBe('SP8b1');
  });

  test('SP8d (block shapes) needs SP8a and SP5a, and SP9 needs SP8d', () => {
    expect(SP_DEPS.SP8d).toEqual(['SP8a', 'SP5a']);
    expect(SP_DEPS.SP9).toContain('SP8d');
  });

  test('currentSpOf stops at the first unstarted SP (SP4a alongside SP3c, SP3d and SP3e)', () => {
    const upTo3b = ['SP0', 'SP1', 'SP2a', 'SP2b', 'SP3a', 'SP3b'] as const;
    expect(currentSpOf([])).toBeNull();
    expect(currentSpOf(['SP0', 'SP1'])).toBe('SP1');
    expect(currentSpOf([...upTo3b, 'SP4a'])).toBe('SP3b');
    expect(currentSpOf([...upTo3b, 'SP4a', 'SP3c'])).toBe('SP3c');
    expect(currentSpOf([...upTo3b, 'SP4a', 'SP3c', 'SP3d'])).toBe('SP3d');
    expect(currentSpOf([...upTo3b, 'SP4a', 'SP3c', 'SP3d', 'SP3e'])).toBe('SP4a');
  });

  test('SP_DEPS covers all 35 sub-projects and SP_ORDER follows it', () => {
    expect(SP_ORDER).toEqual([
      'SP0', 'SP1', 'SP2a', 'SP2b', 'SP3a', 'SP3b', 'SP3c', 'SP3d', 'SP3e', 'SP4a', 'SP4b', 'SP4c', 'SP5a', 'SP5b', 'SP5c',
      'SP6a', 'SP6b', 'SP7a', 'SP7b', 'SP7c', 'SP7d', 'SP7e', 'SP7f', 'SP8a', 'SP8b1', 'SP8b2', 'SP8b3',
      'SP8c1', 'SP8c2', 'SP8c3', 'SP8d', 'SP9', 'SP10', 'SP11', 'SP12',
    ]);
    // SP7b was split into SP7b, SP7c and SP7d, in that order (SP7b spec §15.1); SP7c into SP7c and SP7e, SP7e after SP7d
    // (SP7c spec §15.1); SP7d into SP7d and SP7f, SP7f after SP7e (SP7d spec §13).
    expect(SP_ORDER.indexOf('SP7c')).toBe(SP_ORDER.indexOf('SP7b') + 1);
    expect(SP_ORDER.indexOf('SP7e')).toBe(SP_ORDER.indexOf('SP7d') + 1);
    expect(SP_ORDER.indexOf('SP7f')).toBe(SP_ORDER.indexOf('SP7e') + 1);
    expect(SP_ORDER.indexOf('SP7f') + 1).toBe(SP_ORDER.indexOf('SP8a'));
    for (const sp of SP_ORDER) for (const dep of SP_DEPS[sp]) expect(spIndex(dep)).toBeLessThan(spIndex(sp));
    expect(SP_ORDER).toEqual([...SUB_PROJECTS]);
    expect([SP_DEPS.SP2a, SP_DEPS.SP2b]).toEqual([['SP1'], ['SP2a']]);
    expect([
      SP_DEPS.SP3a, SP_DEPS.SP3b, SP_DEPS.SP3c, SP_DEPS.SP3d, SP_DEPS.SP3e, SP_DEPS.SP4a, SP_DEPS.SP4b, SP_DEPS.SP4c,
      SP_DEPS.SP5a, SP_DEPS.SP5b, SP_DEPS.SP5c, SP_DEPS.SP6a,
    ]).toEqual([
      ['SP2b'], ['SP3a'], ['SP3b'], ['SP3c'], ['SP3d'], ['SP3b'], ['SP4a'], ['SP4b'], ['SP4b', 'SP4c'], ['SP5a'], ['SP5b'], ['SP3c', 'SP5c'],
    ]);
    expect([SP_DEPS.SP6a, SP_DEPS.SP6b, SP_DEPS.SP7a, SP_DEPS.SP7b, SP_DEPS.SP7c, SP_DEPS.SP7d, SP_DEPS.SP7e, SP_DEPS.SP7f]).toEqual([
      ['SP3c', 'SP5c'], ['SP6a'], ['SP6b', 'SP5a'], ['SP7a'], ['SP7b'], ['SP7c'], ['SP7d', 'SP5c'], ['SP7d'],
    ]);
    // SP8b needed SP7a and SP8a (the controller's call (i), SP7b spec §16 item 20); since its split SP8b1 does, and SP8b2
    // and SP8b3 follow in a chain that SP9 waits for (SP8b1 spec §11).
    expect([SP_DEPS.SP8b1, SP_DEPS.SP8b2, SP_DEPS.SP8b3]).toEqual([['SP7a', 'SP8a'], ['SP8b1'], ['SP8b2']]);
    expect(SP_DEPS.SP9).toEqual(['SP8b3', 'SP8a', 'SP8d']);
    // SP8c was split into SP8c1 (effects and ambience), SP8c2 (placed sounds) and SP8c3 (music and packs); the last two
    // need SP8c1 alone (SP8c1 spec §12).
    expect([SP_DEPS.SP8c1, SP_DEPS.SP8c2, SP_DEPS.SP8c3]).toEqual([['SP7a', 'SP5a'], ['SP8c1'], ['SP8c1']]);
  });

  test('duplicates and unknown ids are rejected', () => {
    expect(validateStarted(['SP0', 'SP0'])).toEqual(['duplicate SP0']);
    expect(validateStarted(['SP0', 'SP99'])).toEqual(['unknown SP99']);
  });

  test('an SP cannot start before its dependencies', () => {
    expect(validateStarted(['SP0', 'SP2a'])).toEqual(['SP2a started before its dependency SP1']);
    expect(validateStarted(['SP0', 'SP1', 'SP2b'])).toEqual(['SP2b started before its dependency SP2a']);
  });

  test('parallel SPs: SP8c1 before SP8b1 is fine once SP7a and SP5a have started', () => {
    const path = ['SP0', 'SP1', 'SP2a', 'SP2b', 'SP3a', 'SP3b', 'SP4a', 'SP4b', 'SP4c', 'SP3c', 'SP8a', 'SP5a', 'SP5b', 'SP5c', 'SP6a', 'SP6b', 'SP7a', 'SP8c1', 'SP8b1'];
    expect(validateStarted(path)).toEqual([]);
  });

  test('parallel SPs: SP8c1 without SP7a is rejected', () => {
    const path = ['SP0', 'SP1', 'SP2a', 'SP2b', 'SP3a', 'SP3b', 'SP4a', 'SP4b', 'SP4c', 'SP5a', 'SP8c1'];
    expect(validateStarted(path)).toEqual(['SP8c1 started before its dependency SP7a']);
  });

  test('SP8c2 and SP8c3 need SP8c1, and SP8c3 does not need SP8c2', () => {
    const path = ['SP0', 'SP1', 'SP2a', 'SP2b', 'SP3a', 'SP3b', 'SP4a', 'SP4b', 'SP4c', 'SP3c', 'SP5a', 'SP5b', 'SP5c', 'SP6a', 'SP6b', 'SP7a'];
    expect(validateStarted([...path, 'SP8c3'])).toEqual(['SP8c3 started before its dependency SP8c1']);
    expect(validateStarted([...path, 'SP8c2'])).toEqual(['SP8c2 started before its dependency SP8c1']);
    expect(validateStarted([...path, 'SP8c1', 'SP8c3', 'SP8c2'])).toEqual([]);
  });

  test('parallel SPs: SP3c, SP3d and SP3e may start after SP4a; SP4a and SP3c need SP3b, SP3d needs SP3c, SP3e needs SP3d', () => {
    const upTo3a = ['SP0', 'SP1', 'SP2a', 'SP2b', 'SP3a'];
    expect(validateStarted([...upTo3a, 'SP3b', 'SP4a', 'SP3c', 'SP3d', 'SP3e'])).toEqual([]);
    expect(validateStarted([...upTo3a, 'SP4a'])).toEqual(['SP4a started before its dependency SP3b']);
    expect(validateStarted([...upTo3a, 'SP3c'])).toEqual(['SP3c started before its dependency SP3b']);
    expect(validateStarted([...upTo3a, 'SP3b', 'SP3d'])).toEqual(['SP3d started before its dependency SP3c']);
    expect(validateStarted([...upTo3a, 'SP3b', 'SP4a', 'SP3c', 'SP3e'])).toEqual(['SP3e started before its dependency SP3d']);
  });

  test('SP6a needs SP3c and SP5c, not SP3d', () => {
    const upTo3b = ['SP0', 'SP1', 'SP2a', 'SP2b', 'SP3a', 'SP3b'];
    const sp5 = ['SP5a', 'SP5b', 'SP5c'];
    expect(validateStarted([...upTo3b, 'SP4a', 'SP4b', 'SP4c', ...sp5, 'SP6a'])).toEqual(['SP6a started before its dependency SP3c']);
    expect(validateStarted([...upTo3b, 'SP4a', 'SP4b', 'SP4c', ...sp5, 'SP3c', 'SP6a'])).toEqual([]);
  });

  test('SP7a needs SP6b; SP7b needs SP7a; SP7c needs SP7b; SP7d needs SP7c; SP7e needs SP7d and SP5c; SP7f needs SP7d', () => {
    const upTo5c = ['SP0', 'SP1', 'SP2a', 'SP2b', 'SP3a', 'SP3b', 'SP3c', 'SP3d', 'SP3e', 'SP4a', 'SP4b', 'SP4c', 'SP5a', 'SP5b', 'SP5c'];
    const upTo6b = [...upTo5c, 'SP6a', 'SP6b'];
    const upTo7a = [...upTo6b, 'SP7a'];
    expect(validateStarted([...upTo5c, 'SP6b'])).toEqual(['SP6b started before its dependency SP6a']);
    expect(validateStarted([...upTo5c, 'SP6a', 'SP7a'])).toEqual(['SP7a started before its dependency SP6b']);
    expect(validateStarted([...upTo6b, 'SP7b'])).toEqual(['SP7b started before its dependency SP7a']);
    expect(validateStarted([...upTo6b, 'SP7a', 'SP7b'])).toEqual([]);
    expect(validateStarted([...upTo7a, 'SP7c'])).toEqual(['SP7c started before its dependency SP7b']);
    expect(validateStarted([...upTo7a, 'SP7b', 'SP7d'])).toEqual(['SP7d started before its dependency SP7c']);
    expect(validateStarted([...upTo7a, 'SP7b', 'SP7c', 'SP7d'])).toEqual([]);
    expect(validateStarted([...upTo7a, 'SP7b', 'SP7c', 'SP7e'])).toEqual(['SP7e started before its dependency SP7d']);
    expect(validateStarted([...upTo7a, 'SP7b', 'SP7c', 'SP7d', 'SP7e'])).toEqual([]);
    expect(validateStarted([...upTo7a, 'SP7b', 'SP7c', 'SP7f'])).toEqual(['SP7f started before its dependency SP7d']);
    expect(validateStarted([...upTo7a, 'SP7b', 'SP7c', 'SP7d', 'SP7f', 'SP7e'])).toEqual([]);
  });
});
