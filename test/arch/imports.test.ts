import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';
import { checkImports } from './rules/imports';
import { listFiles, resolveTarget, ROOT, scanFile, scanTree, sortViolations, SOURCE_EXTS } from './scan';

const fixture = (name: string) => fileURLToPath(new URL(`./fixtures/imports/${name}`, import.meta.url));
const brief = (root: string) => sortViolations(checkImports(scanTree(root), root)).map((v) => `${v.file}:${v.line} ${v.rule}`);

test('good fixture tree has no violations', () => {
  expect(brief(fixture('good'))).toEqual([]);
});

test('bad fixture tree reports every violation', () => {
  expect(brief(fixture('bad'))).toEqual([
    'src/core/bad-dynamic.ts:1 dynamic-nonliteral',
    'src/core/bad-type-expr.ts:1 type-import-expr',
    'src/core/bad-world.ts:1 layer',
    'src/engine/bad-three.ts:1 three-outside-render',
    'src/gen/bad-value-api.ts:1 layer',
    'src/light/bad-slab.ts:1 layer',
    'src/main.ts:1 worker-import',
    'src/render/bad-gen-type.ts:1 layer',
    'src/strange/bad-layer.ts:1 unknown-layer',
    'src/ui/bad-dir-materials.ts:1 materials-outside-render',
    'src/ui/bad-materials.ts:1 materials-outside-render',
    'src/ui/bad-test-import.ts:1 test-import',
    'src/ui/bad-worker-edge.ts:1 worker-edge',
    'src/ui/bad-worker-js.ts:1 worker-import',
  ]);
});

test('the repository follows the layer table', () => {
  expect(sortViolations(checkImports(scanTree(ROOT), ROOT))).toEqual([]);
});

test('?map does not import the lab (SP2b spec §1.5: shared helpers live in ui/common)', () => {
  const found = scanTree(ROOT).filter((f) => f.path.startsWith('src/ui/map/')).flatMap((f) => f.edges
    .filter((e) => { const t = resolveTarget(f.path, e.spec, e.kind, ROOT); return t.kind === 'repo' && t.path.startsWith('src/ui/lab/'); })
    .map((e) => `${f.path}:${e.line} ${e.spec}`));
  expect(found).toEqual([]);
});

test('no metrics module or golden builder imports `gen/fluids/reveal.ts` directly (SP7b spec §3.5)', () => {
  // The reveal table is hashed by no golden: `src/metrics/**`, the golden harness and the golden tests may reach it only
  // through D (`metrics/sp7aGoldens.ts` → `metrics/region.ts` → D imports it by design).
  const goldenTests = listFiles(ROOT, 'test/unit', SOURCE_EXTS).filter((p) => /^test\/unit\/goldens\.[^/]+\.test\.ts$/.test(p));
  const files = [
    ...scanTree(ROOT).filter((f) => f.path.startsWith('src/metrics/')),
    ...['test/harness/goldens.ts', ...goldenTests].map((p) => scanFile(ROOT, p)),
  ];
  expect(files.some((f) => f.path === 'src/metrics/sp7aGoldens.ts')).toBe(true);
  expect(goldenTests).toContain('test/unit/goldens.sp7a.test.ts');
  const found = files.flatMap((f) => f.edges
    .filter((e) => { const t = resolveTarget(f.path, e.spec, e.kind, ROOT); return t.kind === 'repo' && t.path === 'src/gen/fluids/reveal.ts'; })
    .map((e) => `${f.path}:${e.line} ${e.spec}`));
  expect(found).toEqual([]);
});

test('sim/ value-imports from gen/ only gen/context.ts, gen/column/columnStage.ts, gen/fluids/reveal.ts, gen/fluids/settle.ts and gen/pipeline/finalHeightmaps.ts (SP7c D29)', () => {
  // The sim builds its own generator context for the column point (the classifier's quart corners), reads the springs by
  // SP7b's predicate through a settle source, and patches heightmaps after an edit (SP5a's `edits.ts`).
  const allowed = new Set([
    'src/gen/context.ts', 'src/gen/column/columnStage.ts', 'src/gen/fluids/reveal.ts', 'src/gen/fluids/settle.ts',
    'src/gen/pipeline/finalHeightmaps.ts',
  ]);
  const edges = scanTree(ROOT).filter((f) => f.path.startsWith('src/sim/')).flatMap((f) => f.edges
    .filter((e) => e.kind !== 'type')
    .flatMap((e) => {
      const t = resolveTarget(f.path, e.spec, e.kind, ROOT);
      return t.kind === 'repo' && t.path.startsWith('src/gen/') ? [{ at: `${f.path}:${e.line} ${e.spec}`, from: f.path, to: t.path }] : [];
    }));
  expect(edges.filter((e) => !allowed.has(e.to)).map((e) => e.at)).toEqual([]);
  // Not vacuous: SP5a's heightmap patch and the classifier's column sample are seen.
  expect(edges.some((e) => e.from === 'src/sim/edits.ts' && e.to === 'src/gen/pipeline/finalHeightmaps.ts')).toBe(true);
  expect(edges.some((e) => e.from === 'src/sim/permanence.ts' && e.to === 'src/gen/column/columnStage.ts')).toBe(true);
});
