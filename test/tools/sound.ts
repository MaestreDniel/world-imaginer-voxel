/**
 * The sound tool (SP8c1 spec §4.2, §8.2; not in CI): `node test/tools/sound.ts seeds --key <prefix> [--draws 16]`, then
 * `levels [--key <prefix>]`; `clips --out <dir> [--place <id>] [--blocks] [--seconds 120]` writes WAVs, outside any repository.
 * Plain Node cannot import `src/` (extensionless imports), so it bundles `test/harness/soundToolRun.ts`, where the
 * commands are, with Vite and runs that.
 */
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'vite';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
/** One level under `test/`, as `test/harness/` is, so that paths from `import.meta.url` hold in the bundle. */
const OUT_DIR = `${ROOT}test/.cache`;
const BUNDLE = 'soundTool.mjs';

await build({
  configFile: false, root: ROOT, logLevel: 'silent',
  build: {
    ssr: 'test/harness/soundToolRun.ts', outDir: OUT_DIR, emptyOutDir: false, minify: false, copyPublicDir: false,
    rollupOptions: { output: { format: 'es', entryFileNames: BUNDLE } },
  },
});
const { run } = await import(pathToFileURL(`${OUT_DIR}/${BUNDLE}`).href) as typeof import('../harness/soundToolRun.ts');
process.exitCode = run(process.argv.slice(2));
