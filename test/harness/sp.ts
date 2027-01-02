import type { SubProjectId } from '../../src/core/ids';

/** Dependencies transcribed from the §10 headers of the master spec. */
export const SP_DEPS: Readonly<Record<SubProjectId, readonly SubProjectId[]>> = {
  SP0: [],
  SP1: ['SP0'],
  SP2a: ['SP1'],
  SP2b: ['SP2a'],
  SP3a: ['SP2b'],
  SP3b: ['SP3a'],
  SP3c: ['SP3b'],
  SP3d: ['SP3c'],
  SP3e: ['SP3d'],
  SP4a: ['SP3b'],
  SP4b: ['SP4a'],
  SP4c: ['SP4b'],
  SP5a: ['SP4b', 'SP4c'],
  SP5b: ['SP5a'],
  SP5c: ['SP5b'],
  SP6a: ['SP3c', 'SP5c'],
  SP6b: ['SP6a'],
  SP7a: ['SP6b', 'SP5a'],
  SP7b: ['SP7a'],
  SP7c: ['SP7b'],
  SP7d: ['SP7c'],
  SP7e: ['SP7d', 'SP5c'],
  SP7f: ['SP7d'],
  SP8a: ['SP4a'],
  SP8b1: ['SP7a', 'SP8a'],
  SP8b2: ['SP8b1'],
  SP8b3: ['SP8b2'],
  SP8c1: ['SP7a', 'SP5a'],
  SP8c2: ['SP8c1'],
  SP8c3: ['SP8c1'],
  SP8d: ['SP8a', 'SP5a'],
  SP9: ['SP8b3', 'SP8a', 'SP8d'],
  SP10: ['SP9'],
  SP11: ['SP10'],
  SP12: ['SP11'],
};

export const SP_ORDER = Object.keys(SP_DEPS) as SubProjectId[];

/**
 * Append-only list of started sub-projects. Each SP appends its id in its first commit, or, when its rows cannot pass
 * before its behaviour lands, in the push that lands it (SP7f's, its spec §14). Part of the locked governance state.
 */
export const STARTED_SPS: readonly SubProjectId[] = ['SP0', 'SP1', 'SP2a', 'SP2b', 'SP3a', 'SP3b', 'SP3c', 'SP3d', 'SP3e', 'SP4a', 'SP4b', 'SP4c', 'SP5a', 'SP5b', 'SP5c', 'SP6a', 'SP6b', 'SP7a', 'SP7b', 'SP7c', 'SP7d', 'SP7f', 'SP7e', 'SP8a', 'SP8b1', 'SP8c1'];

export function spIndex(sp: SubProjectId): number {
  return SP_ORDER.indexOf(sp);
}

/**
 * The SP3a spec §9 rule for `CURRENT_SP`: the last SP of the longest prefix of `order` whose members
 * have all started (null when the first has not). An SP running alongside an earlier unstarted one
 * (SP4a before SP3c, SP3d or SP3e) therefore does not advance it.
 */
export function currentSpOf(started: readonly SubProjectId[], order: readonly SubProjectId[] = SP_ORDER): SubProjectId | null {
  let last: SubProjectId | null = null;
  for (const sp of order) {
    if (!started.includes(sp)) break;
    last = sp;
  }
  return last;
}

export function validateStarted(
  started: readonly string[],
  deps: Readonly<Record<SubProjectId, readonly SubProjectId[]>> = SP_DEPS,
): string[] {
  const errors: string[] = [];
  const seen = new Set<string>();
  for (const sp of started) {
    if (seen.has(sp)) { errors.push(`duplicate ${sp}`); continue; }
    if (!(sp in deps)) { errors.push(`unknown ${sp}`); continue; }
    for (const dep of deps[sp as SubProjectId]) {
      if (!seen.has(dep)) errors.push(`${sp} started before its dependency ${dep}`);
    }
    seen.add(sp);
  }
  return errors;
}
