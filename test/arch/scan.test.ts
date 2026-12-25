import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { blankJs, extractEdges, layerOf, resolveTarget, scanFile } from './scan';

describe('blankJs', () => {
  test('blanks comments and optionally string contents, keeping line numbers', () => {
    const src = "a // c\nb /* x\ny */ 'str' `t`";
    expect(blankJs(src, { strings: false })).toBe("a     \nb     \n     'str' `t`");
    expect(blankJs(src, { strings: true })).toBe("a     \nb     \n     '   ' ` `");
  });

  test('// inside a string is not a comment', () => {
    expect(blankJs("x = 'http://a'; // c", { strings: false })).toBe("x = 'http://a';     ");
  });
});

describe('layerOf', () => {
  test('first segment under src, main.ts is main, others null', () => {
    expect(layerOf('src/gen/density/x.ts')).toBe('gen');
    expect(layerOf('src/main.ts')).toBe('main');
    expect(layerOf('src/other.ts')).toBeNull();
    expect(layerOf('test/x.ts')).toBeNull();
  });
});

describe('extractEdges', () => {
  test('static, type-only, inline type, side-effect, export-from and multi-line imports', () => {
    const src = [
      "import { a } from './a';",
      "import type { B } from './b';",
      "import { type C } from './c';",
      "import './d.css';",
      "export * from './e';",
      "export type { F } from './f';",
      'import {',
      '  g,',
      "} from './g';",
    ].join('\n');
    expect(extractEdges('src/ui/x.ts', src)).toEqual([
      { spec: './a', kind: 'value', line: 1 },
      { spec: './b', kind: 'type', line: 2 },
      { spec: './c', kind: 'value', line: 3 },
      { spec: './g', kind: 'value', line: 7 },
      { spec: './d.css', kind: 'value', line: 4 },
      { spec: './e', kind: 'value', line: 5 },
      { spec: './f', kind: 'type', line: 6 },
    ]);
  });

  test('dynamic, type-import expression, non-literal, worker, url, glob and reference edges', () => {
    const src = [
      "const m = await import('./m');",
      "type T = import('./t').T;",
      'const n = import(name);',
      "new Worker(new URL('../workers/w.worker.ts', import.meta.url), { type: 'module' });",
      "const u = new URL('./asset.png', import.meta.url);",
      "import.meta.glob('./g/*.ts');",
      '/// <reference path="./r.d.ts" />',
    ].join('\n');
    expect(extractEdges('src/engine/x.ts', src)).toEqual([
      { spec: './m', kind: 'value', line: 1 },
      { spec: './t', kind: 'type-import-expr', line: 2 },
      { spec: '', kind: 'dynamic-nonliteral', line: 3 },
      { spec: '../workers/w.worker.ts', kind: 'worker', line: 4 },
      { spec: './asset.png', kind: 'url', line: 5 },
      { spec: './g/*.ts', kind: 'glob', line: 6 },
      { spec: './r.d.ts', kind: 'reference', line: 7 },
    ]);
  });

  test('imports mentioned in comments are ignored', () => {
    expect(extractEdges('src/ui/x.ts', "// import { a } from './a';\n/* import './b'; */")).toEqual([]);
  });

  test('css and html edges', () => {
    expect(extractEdges('src/ui/s.css', "@import './base.css';\n.a { background: url('./i.png'); }")).toEqual([
      { spec: './base.css', kind: 'css', line: 1 },
      { spec: './i.png', kind: 'css', line: 2 },
    ]);
    expect(extractEdges('index.html', '<script type="module" src="/src/main.ts"></script>')).toEqual([
      { spec: '/src/main.ts', kind: 'html', line: 1 },
    ]);
  });
});

describe('resolveTarget', () => {
  test('relative specifiers resolve to repo paths with .ts appended', () => {
    expect(resolveTarget('src/gen/x.ts', '../world/store/api', 'type')).toEqual({ kind: 'repo', path: 'src/world/store/api.ts' });
    expect(resolveTarget('src/ui/x.ts', './styles.css', 'value')).toEqual({ kind: 'repo', path: 'src/ui/styles.css' });
    expect(resolveTarget('src/main.ts', '../test/goldens.json', 'value')).toEqual({ kind: 'repo', path: 'test/goldens.json' });
    expect(resolveTarget('src/render/x.ts', './shader.glsl?raw', 'value')).toEqual({ kind: 'repo', path: 'src/render/shader.glsl' });
  });

  test('escapes, urls, absolute paths, builtins and bare names', () => {
    expect(resolveTarget('src/core/a.ts', '../../../outside', 'value')).toEqual({ kind: 'escape' });
    expect(resolveTarget('src/core/a.ts', 'https://esm.sh/three', 'value')).toEqual({ kind: 'url' });
    expect(resolveTarget('src/core/a.ts', '//cdn.example.com/x.js', 'value')).toEqual({ kind: 'url' });
    expect(resolveTarget('src/core/a.ts', '/abs/x', 'value')).toEqual({ kind: 'absolute' });
    expect(resolveTarget('index.html', '/src/main.ts', 'html')).toEqual({ kind: 'repo', path: 'src/main.ts' });
    expect(resolveTarget('test/x.ts', 'node:fs', 'value')).toEqual({ kind: 'builtin' });
    expect(resolveTarget('src/render/x.ts', 'three/addons/x.js', 'value')).toEqual({ kind: 'bare', name: 'three/addons/x.js' });
  });

  test('with a root, a directory import falls back to its index.ts and a missing .js falls back to its .ts sibling', () => {
    const dir = mkdtempSync(join(tmpdir(), 'scan-root-'));
    mkdirSync(join(dir, 'src/render/materials'), { recursive: true });
    writeFileSync(join(dir, 'src/render/materials/index.ts'), 'export {};\n');
    mkdirSync(join(dir, 'src/workers'), { recursive: true });
    writeFileSync(join(dir, 'src/workers/task.worker.ts'), 'export {};\n');

    // without a root, resolution stays purely lexical (.ts appended, disk never touched)
    expect(resolveTarget('src/ui/x.ts', '../render/materials', 'value')).toEqual({ kind: 'repo', path: 'src/render/materials.ts' });
    expect(resolveTarget('src/ui/x.ts', '../workers/task.worker.js', 'value')).toEqual({ kind: 'repo', path: 'src/workers/task.worker.js' });

    // with a root, the on-disk fallbacks kick in
    expect(resolveTarget('src/ui/x.ts', '../render/materials', 'value', dir)).toEqual({ kind: 'repo', path: 'src/render/materials/index.ts' });
    expect(resolveTarget('src/ui/x.ts', '../workers/task.worker.js', 'value', dir)).toEqual({ kind: 'repo', path: 'src/workers/task.worker.ts' });

    // a lexical target that already exists on disk is left untouched
    expect(resolveTarget('src/ui/x.ts', '../render/materials/index', 'value', dir)).toEqual({ kind: 'repo', path: 'src/render/materials/index.ts' });

    // a specifier that already ends in a known extension falls back to the module of that name (`water.glsl.ts`)
    writeFileSync(join(dir, 'src/render/materials/water.glsl.ts'), 'export {};\n');
    expect(resolveTarget('src/render/materials/index.ts', './water.glsl', 'value', dir)).toEqual({ kind: 'repo', path: 'src/render/materials/water.glsl.ts' });
    expect(resolveTarget('src/render/materials/index.ts', './gone.glsl', 'value', dir)).toEqual({ kind: 'repo', path: 'src/render/materials/gone.glsl' });
    writeFileSync(join(dir, 'src/render/materials/raw.glsl'), '');
    expect(resolveTarget('src/render/materials/index.ts', './raw.glsl?raw', 'value', dir)).toEqual({ kind: 'repo', path: 'src/render/materials/raw.glsl' });
  });
});

describe('regressions: scanner must not fail open', () => {
  test('a non-literal dynamic import is itself flagged, never silently dropped', () => {
    expect(extractEdges('src/engine/y.ts', "import('./a' + x);")).toEqual([
      { spec: '', kind: 'dynamic-nonliteral', line: 1 },
    ]);
    expect(extractEdges('src/engine/y.ts', "import('./a.json', { with: { type: 'json' } });")).toEqual([
      { spec: './a.json', kind: 'value', line: 1 },
    ]);
  });

  test('a template literal with interpolation is a non-literal dynamic import, not a literal spec', () => {
    expect(extractEdges('src/engine/y.ts', 'import(`./x/${n}.ts`);')).toEqual([
      { spec: '', kind: 'dynamic-nonliteral', line: 1 },
    ]);
  });

  test('type-position dynamic import without member access is type-import-expr; runtime forms stay value', () => {
    expect(extractEdges('src/engine/y.ts', "let v: typeof import('./t');")).toEqual([
      { spec: './t', kind: 'type-import-expr', line: 1 },
    ]);
    expect(extractEdges('src/engine/y.ts', "type M = import('./t');")).toEqual([
      { spec: './t', kind: 'type-import-expr', line: 1 },
    ]);
    expect(extractEdges('src/engine/y.ts', "const m = await import('./m');")).toEqual([
      { spec: './m', kind: 'value', line: 1 },
    ]);
    expect(extractEdges('src/engine/y.ts', "import('./m').then((mod) => mod);")).toEqual([
      { spec: './m', kind: 'value', line: 1 },
    ]);
  });

  test('a bare ":" before a dynamic import is not a type position: object values, ternary branches and switch cases stay value', () => {
    expect(extractEdges('src/engine/y.ts', "const obj = { mod: import('./x') };")).toEqual([
      { spec: './x', kind: 'value', line: 1 },
    ]);
    expect(extractEdges('src/engine/y.ts', "cond ? import('./x') : import('./y');")).toEqual([
      { spec: './x', kind: 'value', line: 1 },
      { spec: './y', kind: 'value', line: 1 },
    ]);
    expect(extractEdges('src/engine/y.ts', 'switch (k) { case 1: import(\'./x\'); break; }')).toEqual([
      { spec: './x', kind: 'value', line: 1 },
    ]);
  });

  test('a regex literal is not mistaken for a string, and does not open a fake block comment', () => {
    expect(blankJs("s.replace(/'/g, \"\");\neval(x);\nconst t = 'a';", { strings: true }))
      .toBe("s.replace(/'/g, \"\");\neval(x);\nconst t = ' ';");
    const src = "/a\\/*/;\nimport x from '../../../../etc/passwd';";
    expect(blankJs(src, { strings: false })).toBe(src);
    expect(extractEdges('src/core/z.ts', src)).toEqual([
      { spec: '../../../../etc/passwd', kind: 'value', line: 2 },
    ]);
  });

  test('template literal interpolation is scanned as code, not blanked as string content', () => {
    expect(blankJs('const s = `a${eval(x)}b`;', { strings: true })).toBe('const s = ` ${eval(x)} `;');
  });

  test('import-like text inside a string or template literal is not a fake edge', () => {
    const src = [
      "const msg = `use import type instead of import('${spec}')`;",
      'const s = "import x from \'./y\'";',
      'const w = \'new Worker(new URL("./w.ts", import.meta.url))\';',
    ].join('\n');
    expect(extractEdges('src/engine/y.ts', src)).toEqual([]);
  });

  test('extension matching is case-insensitive', () => {
    expect(extractEdges('src/ui/X.TS', "import { a } from './a';")).toEqual([
      { spec: './a', kind: 'value', line: 1 },
    ]);
    const dir = mkdtempSync(join(tmpdir(), 'scan-ext-'));
    writeFileSync(join(dir, 'X.TS'), "import { a } from './a';\n");
    expect(scanFile(dir, 'X.TS').edges).toEqual([{ spec: './a', kind: 'value', line: 1 }]);
  });
});
