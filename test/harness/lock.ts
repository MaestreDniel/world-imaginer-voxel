import { createHash } from 'node:crypto';
import type { SubProjectId } from '../../src/core/ids';
import type { SeamPins, ThresholdPart, ThresholdTable } from '../thresholds';
import { spIndex } from './sp';

export interface GovernanceState {
  thresholds: ThresholdTable;
  startedSps: readonly SubProjectId[];
  /** The counts pinned per tier and group, which C7's seam parts (SP7f spec §8.2) and `extraVoxels` (SP8b1 spec §6) are read over. */
  seamPins?: SeamPins;
}

export interface LockFile {
  sha256: string;
  canonical: unknown;
}

export type ChangeKind = 'LOOSEN' | 'TIGHTEN' | 'NEUTRAL';

export interface LockChange {
  path: string;
  detail: string;
  kind: ChangeKind;
}

export function canonicalize(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(canonicalize);
  if (v !== null && typeof v === 'object') {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(v).sort()) {
      const value = (v as Record<string, unknown>)[key];
      if (value !== undefined) out[key] = canonicalize(value);
    }
    return out;
  }
  return v;
}

export function canonicalJson(v: unknown): string {
  return JSON.stringify(canonicalize(v));
}

export function sha256(s: string): string {
  return createHash('sha256').update(s).digest('hex');
}

export function makeLock(state: GovernanceState): LockFile {
  const canonical = canonicalize(state);
  return { sha256: sha256(JSON.stringify(canonical)), canonical };
}

export function verifyLock(lock: LockFile): boolean {
  return sha256(canonicalJson(lock.canonical)) === lock.sha256;
}

function partChanges(path: string, prev: ThresholdPart, next: ThresholdPart): LockChange[] {
  const out: LockChange[] = [];
  if (prev.min !== next.min) {
    const loosen = next.min === undefined || (prev.min !== undefined && next.min < prev.min);
    out.push({ path, detail: `min ${prev.min ?? '—'}→${next.min ?? '—'}`, kind: loosen ? 'LOOSEN' : 'TIGHTEN' });
  }
  if (prev.max !== next.max) {
    const loosen = next.max === undefined || (prev.max !== undefined && next.max > prev.max);
    out.push({ path, detail: `max ${prev.max ?? '—'}→${next.max ?? '—'}`, kind: loosen ? 'LOOSEN' : 'TIGHTEN' });
  }
  for (const tier of ['fast', 'quick', 'full'] as const) {
    if (prev.maxOn?.[tier] === undefined && next.maxOn?.[tier] === undefined) continue;
    const a = prev.maxOn?.[tier] ?? prev.max;
    const b = next.maxOn?.[tier] ?? next.max;
    if (a === b) continue;
    const loosen = b === undefined || (a !== undefined && b > a);
    out.push({ path, detail: `max on ${tier} ${a ?? '—'}→${b ?? '—'}`, kind: loosen ? 'LOOSEN' : 'TIGHTEN' });
  }
  const tiers = (p: ThresholdPart): readonly string[] => p.tiers ?? ['fast', 'quick', 'full'];
  const before = tiers(prev);
  const after = tiers(next);
  if (before.length !== after.length || before.some((t) => !after.includes(t))) {
    const loosen = before.some((t) => !after.includes(t));
    const show = (p: ThresholdPart): string => (p.tiers === undefined ? 'all' : `[${p.tiers.join(', ')}]`);
    out.push({ path, detail: `tiers ${show(prev)}→${show(next)}`, kind: loosen ? 'LOOSEN' : 'TIGHTEN' });
  }
  if (prev.activeFrom !== next.activeFrom) {
    const loosen = spIndex(next.activeFrom) > spIndex(prev.activeFrom);
    out.push({ path, detail: `activeFrom ${prev.activeFrom}→${next.activeFrom}`, kind: loosen ? 'LOOSEN' : 'TIGHTEN' });
  }
  return out;
}

/** Each pinned count by its path, `SEAM_PINS.<tier>.<group>.<count>`. */
function seamPinsByPath(pins: SeamPins | undefined): Map<string, number> {
  const out = new Map<string, number>();
  for (const [tier, groups] of Object.entries(pins ?? {})) {
    for (const [group, pin] of Object.entries(groups ?? {}) as [string, Readonly<Record<string, number>>][]) {
      for (const [count, v] of Object.entries(pin)) out.set(`SEAM_PINS.${tier}.${group}.${count}`, v);
    }
  }
  return out;
}

/**
 * The pins' changes: one raised or removed loosens, one lowered or added tightens. An `extra` added loosens: it lets voxels
 * through that no group may hold without it.
 */
function seamPinChanges(prev: SeamPins | undefined, next: SeamPins | undefined): LockChange[] {
  const a = seamPinsByPath(prev);
  const b = seamPinsByPath(next);
  const out: LockChange[] = [];
  for (const path of [...new Set([...a.keys(), ...b.keys()])].sort()) {
    const pa = a.get(path);
    const pb = b.get(path);
    if (pa === pb) continue;
    if (pb === undefined) out.push({ path, detail: 'removed', kind: 'LOOSEN' });
    else if (pa === undefined) out.push({ path, detail: 'added', kind: path.endsWith('.extra') ? 'LOOSEN' : 'TIGHTEN' });
    else out.push({ path, detail: `${pa}→${pb}`, kind: pb > pa ? 'LOOSEN' : 'TIGHTEN' });
  }
  return out;
}

export function diffGovernance(prev: GovernanceState, next: GovernanceState): LockChange[] {
  const out: LockChange[] = [];
  const ids = [...new Set([...Object.keys(prev.thresholds), ...Object.keys(next.thresholds)])].sort();
  for (const id of ids) {
    const a = prev.thresholds[id as keyof ThresholdTable] ?? {};
    const b = next.thresholds[id as keyof ThresholdTable] ?? {};
    for (const part of [...new Set([...Object.keys(a), ...Object.keys(b)])].sort()) {
      const path = `${id}.${part}`;
      const pa = a[part];
      const pb = b[part];
      if (pa && !pb) {
        const wasActive = prev.startedSps.includes(pa.activeFrom);
        out.push({ path, detail: 'removed', kind: wasActive ? 'LOOSEN' : 'NEUTRAL' });
      } else if (!pa && pb) {
        out.push({ path, detail: 'added', kind: 'TIGHTEN' });
      } else if (pa && pb) {
        out.push(...partChanges(path, pa, pb));
      }
    }
  }
  out.push(...seamPinChanges(prev.seamPins, next.seamPins));
  for (const sp of prev.startedSps) if (!next.startedSps.includes(sp)) out.push({ path: 'startedSps', detail: `removed ${sp}`, kind: 'LOOSEN' });
  for (const sp of next.startedSps) if (!prev.startedSps.includes(sp)) out.push({ path: 'startedSps', detail: `added ${sp}`, kind: 'TIGHTEN' });
  return out;
}

export function formatChanges(changes: readonly LockChange[]): string {
  return changes.map((c) => `${c.kind.padEnd(7)} ${c.path}  ${c.detail}`).join('\n');
}
