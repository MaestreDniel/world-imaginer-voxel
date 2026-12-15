/**
 * The impact map's import rules (SP7d spec §4.2, D18). Three hub edges are cut into leaf modules, so `protocol`,
 * `persist`, `ui/world` and the PNG harness stop reaching the sim, the task handler and the cross-section UI through
 * a constant or a palette; a leaf imports nothing but other leaves and the prefixes `LEAVES` allows it. The map's own
 * modules stay loadable by plain Node (spec §4.1, "Dependency-free").
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { buildImpactMap } from '../harness/impactMap';
import { extractEdges, resolveTarget, ROOT } from './scan';

/**
 * Each leaf → the path prefixes its value closure may reach besides itself and other leaves. `voxelPalette.ts` may also
 * reach the block registry and the flat-colour table (plan: spec §4.2's rule names only `core/` constants; `voxelRgb`
 * needs `REGISTRY` and the flat colours, which import nothing of the sim, UI or workers).
 */
const LEAVES: Readonly<Record<string, readonly string[]>> = {
  'src/sim/editLimits.ts': [],
  'src/workers/workerLimits.ts': [],
  'src/ui/crossSection/voxelPalette.ts': ['src/core/', 'src/textures/flatColors.ts', 'src/world/blocks/'],
};

/**
 * The modules plain Node loads before `npm ci` (spec §4.1, "Dependency-free"): they import only Node built-ins and each
 * other, with `.ts` on every relative specifier (Tasks 5-7 append `browserMap.ts`, `sentinels.ts`, `test/tools/select.ts`).
 */
const PLAIN_NODE = ['test/harness/impactMap.ts', 'test/harness/metricCalls.ts', 'test/arch/scan.ts'];

const MAP = buildImpactMap(ROOT);

/** The resolved repo targets of `from`'s non-type edges, one hop. */
function valueTargets(from: string): string[] {
  const out: string[] = [];
  for (const e of extractEdges(from, readFileSync(join(ROOT, from), 'utf8'))) {
    if (e.kind === 'type' || e.kind === 'type-import-expr') continue;
    const t = resolveTarget(from, e.spec, e.kind, ROOT);
    if (t.kind === 'repo') out.push(t.path);
  }
  return out;
}

test('leaves stay leaves (SP7d D18)', () => {
  for (const [leaf, prefixes] of Object.entries(LEAVES)) {
    expect(existsSync(join(ROOT, leaf)), `${leaf} exists`).toBe(true);
    const outside = [...MAP.closureOf(leaf)].filter((f) => f !== leaf && !(f in LEAVES) && !prefixes.some((p) => f.startsWith(p)));
    expect(outside, leaf).toEqual([]);
  }
});

test('the three hub edges stay cut (SP7d D18)', () => {
  const cut: ReadonlyArray<readonly [string, string]> = [
    ['src/workers/protocol.ts', 'src/sim/edits.ts'], ['src/persist/saves.ts', 'src/sim/edits.ts'],
    ['src/ui/world/blockHistory.ts', 'src/sim/edits.ts'], ['src/ui/world/pasteBatch.ts', 'src/sim/edits.ts'],
    ['test/harness/nodeWorker.ts', 'src/workers/taskHandler.ts'], ['test/harness/png.ts', 'src/ui/crossSection/voxels.ts'],
  ];
  for (const [from, to] of cut) expect(valueTargets(from), `${from} → ${to}`).not.toContain(to);
});

test('the map modules import only Node built-ins and each other (SP7d §4.1)', () => {
  const problems: string[] = [];
  for (const file of PLAIN_NODE) {
    for (const e of extractEdges(file, readFileSync(join(ROOT, file), 'utf8'))) {
      // A `new URL(…, import.meta.url)` names data or a directory, not a module.
      if (e.kind === 'url') continue;
      const t = resolveTarget(file, e.spec, e.kind, ROOT);
      if (t.kind !== 'builtin' && !(t.kind === 'repo' && PLAIN_NODE.includes(t.path))) problems.push(`${file}:${e.line} ${e.kind} '${e.spec}'`);
      if (e.spec.startsWith('.') && !e.spec.endsWith('.ts')) problems.push(`${file}:${e.line} '${e.spec}' has no .ts extension`);
    }
  }
  expect(problems).toEqual([]);
});
