/**
 * The older bundle's check (SP7e spec §12.1, §21; laptop part L8, not in CI): the build users have today
 * (`OLDER_COMMIT`) lists a world this build saved, refuses it, and leaves the database as it was. In a real headless
 * Chrome with software rendering, both builds on one origin, one after the other, since the database belongs to it.
 *
 * Run it with `node test/tools/laptopParts.ts L8`, or alone under H: `node test/tools/olderBundle.ts [--prove-red]`. In order:
 * 1. it refuses to start when a file the build reads is changed or untracked; it builds this checkout, and the older
 *    commit in a worktree of its own (a fresh temporary directory, removed at the end);
 * 2. this build creates a world, writes small lava walled in obsidian, water and one block of SP8b1's coal ore, which
 *    the older build does not know, into it, waits for a save that holds a pending tick, exports it, imports the file as a
 *    second world, and opens and closes that one;
 * 3. the six stores are read whole from a page of the origin that runs no app code (`NO_APP`);
 * 4. the older build, on the same port and profile: Load world lists both with `REFUSAL` and Delete only, and
 *    `/?world=<id>` of each goes back to the start screen with the same notice. Nothing in a row is clicked;
 * 5. the stores are read again: every hash is equal. The record goes to `OLDER_RECORD`, green or red.
 *
 * `--prove-red` shows that the check can fail: after 3 it sets the first world's `schemaVersion` back to 8 and reads the
 * stores again, so that what differs at the end is the older build's doing. It must end red, and writes no record.
 *
 * Exit 0 when every check passes, 1 when one fails or the run stops. Plain Node (type stripping), so this file imports
 * no `src/` module.
 */
import { execFileSync, type ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { connect, freePort, ignoredLog, npmBuild, ROOT, running, sleep, start, startChrome, startPreview, stopChild, stopStarted, type Cdp, type ChromeHandle } from './cdp.ts';
import {
  CDP_SEND_MS, createdWorldId, exportedFile, guardedCdp, importedNotice, leaveGuardLog, READY_EVAL_MS, savedWorldQuery, SMOKE_FULL_BUCKET, SWIFTSHADER_ARGS,
  VIEWPORT, WORLD_RD, type GuardedCdp,
} from './uiSmoke.ts';

/** What `main` serves before SP8a: schema 7, export file version 2. SP7e's record was read against 6f64dcac, schema 6. */
export const OLDER_COMMIT = '2461a186';

/** The record's id and its file, from the repository's root. SP7e's and SP8a's, each read against its own older build, stay in `assets/sp7e/` and `assets/sp8a/`. */
export const OLDER_RECORD = { id: 'sp8b1.older-bundle', file: 'docs/superpowers/specs/assets/sp8b1/older-bundle.json' } as const;
/** What a build reads: one of these changed or untracked, and the bundle is not the commit's. */
const BUILD_INPUTS = ['src', 'public', 'index.html', 'package.json', 'package-lock.json', 'vite.config.ts', 'tsconfig.json', 'tsconfig.base.json', 'tsconfig.worker.json'] as const;
/** A file both builds serve as it is; a path that does not exist would answer with the app. */
const NO_APP = 'panoramas/coast.webp';
/** `SAVES_DB` and its six stores (`STORES`, `src/persist/kv.ts`). */
const DB = 'wi10';
const STORES = ['worlds', 'state', 'history', 'diffs', 'meta', 'historySteps'] as const;
type StoreName = (typeof STORES)[number];

/** This build's `SCHEMA_VERSION`, and the older one's. */
const SCHEMA_NOW = 9;
const SCHEMA_OLDER = 8;
/**
 * The older build's notice for a schema number above its own, as its `invalidParamsReason` words it. `migrate`'s message,
 * "cannot migrate from version 9 (current 8)", is not shown anywhere.
 */
const REFUSAL = 'This world could not be opened: made by a newer version of world-imaginer-voxel';

const OBSIDIAN = 65;
/** The first of SP8b1's states, the first that the build before it does not have (SP8b1 Task 25 sets `OLDER_COMMIT` to that build). */
const COAL_ORE = 71;
/** Air with a full lava block that has bit 7 (small lava). */
const SMALL_LAVA = 0xA0;
/** The edits' height above the ground: the water has far to fall, so its ticks are pending when the world is saved. */
const ABOVE_GROUND = 60;
const EDIT_MAX_Y = 310;

/** A world's reveal under SwiftShader (uiSmoke's bound). */
const WORLD_MS = 240_000;
const MENU_MS = 30_000;
const SAVED_TICK_MS = 30_000;

/** A store's records in key order, each key and value in the canonical form of `databaseRecords`, as JSON. */
type Stores = Readonly<Record<StoreName, ReadonlyArray<readonly [key: string, value: string]>>>;

/** A voxel the new world gets: its place, its block state and its fluid byte. */
type BuiltVoxel = readonly [x: number, y: number, z: number, state: number, fluid: number];

interface OlderRow { readonly id: string; readonly listed: boolean; readonly text: string; readonly buttons: readonly string[] }
interface Direct { readonly id: string; readonly url: string; readonly notice: string }
interface NewWorld { readonly how: 'opened' | 'imported'; readonly id: string; readonly schemaVersion: number; readonly stateTableLength: number }

/**
 * What the new world gets around (x, y, z), in the air, in writing order: small lava at (x, y, z) in a cup of obsidian,
 * its floor and its four walls set first, so that it can neither fall nor share before the save; water three blocks east,
 * which falls straight down two blocks from the lava, so that they never touch and the lava never hardens; and coal
 * ore three blocks west, which touches neither.
 */
export function builtVoxels(x: number, y: number, z: number): readonly BuiltVoxel[] {
  const cup = [[0, -1, 0], [-1, 0, 0], [1, 0, 0], [0, 0, -1], [0, 0, 1]] as const;
  return [
    ...cup.map(([dx, dy, dz]): BuiltVoxel => [x + dx, y + dy, z + dz, OBSIDIAN, 0]),
    [x, y, z, 0, SMALL_LAVA],
    [x + 3, y, z, 0, SMOKE_FULL_BUCKET],
    [x - 3, y, z, COAL_ORE, 0],
  ];
}

// ---------------------------------------------------------------- the page side (sent as source text)

/**
 * Every record of `stores` in database `name`, read in one transaction. Canonical: an object's keys sorted, a typed
 * array or a buffer as its type and its bytes in hex; a value JSON has no word for is named, any other is an error.
 */
async function databaseRecords(name: string, stores: readonly string[]): Promise<Record<string, Array<[string, string]>>> {
  const bytes = (type: string, b: Uint8Array): unknown => ({ $bytes: type, hex: Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('') });
  const plain = (v: unknown): unknown => {
    if (v === null || typeof v === 'string' || typeof v === 'boolean') return v;
    if (typeof v === 'number') return Number.isFinite(v) && !Object.is(v, -0) ? v : { $number: Object.is(v, -0) ? '-0' : String(v) };
    if (v === undefined) return { $undefined: true };
    if (v instanceof ArrayBuffer) return bytes('ArrayBuffer', new Uint8Array(v));
    if (ArrayBuffer.isView(v)) return bytes(v.constructor.name, new Uint8Array(v.buffer, v.byteOffset, v.byteLength));
    if (Array.isArray(v)) return v.map(plain);
    if (Object.getPrototypeOf(v) === Object.prototype) return Object.fromEntries(Object.entries(v as object).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, x]) => [k, plain(x)]));
    throw new Error(`no canonical form for ${Object.prototype.toString.call(v)}`);
  };
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(name);
    // No such database: the abort makes the open fail instead of creating it.
    req.onupgradeneeded = () => req.transaction!.abort();
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  try {
    const held = [...db.objectStoreNames].sort().join();
    if (held !== [...stores].sort().join()) throw new Error(`${name} holds the stores ${held}`);
    const tx = db.transaction([...stores], 'readonly');
    const answer = <T>(r: IDBRequest<T>): Promise<T> => new Promise((resolve, reject) => { r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
    const read = await Promise.all(stores.map((s) => Promise.all([answer(tx.objectStore(s).getAllKeys()), answer(tx.objectStore(s).getAll())])));
    return Object.fromEntries(stores.map((s, i) => {
      const [keys, values] = read[i]!;
      return [s, keys.map((k, j): [string, string] => [JSON.stringify(plain(k)), JSON.stringify(plain(values[j]))])];
    }));
  } finally {
    db.close();
  }
}

/** Sets the `schemaVersion` of world `id`'s record (`--prove-red`). */
async function setSchemaVersion(name: string, id: string, schemaVersion: number): Promise<void> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(name);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('worlds', 'readwrite');
      const get = tx.objectStore('worlds').get(id);
      get.onsuccess = () => tx.objectStore('worlds').put({ ...(get.result as object), schemaVersion }, id);
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

// ---------------------------------------------------------------- driving a page

/** One page target: evaluation, and waits polled from here, so that they last across a page's own navigation. */
class Tab {
  readonly cdp: GuardedCdp;
  readonly targetId: string;
  constructor(cdp: GuardedCdp, targetId: string) {
    this.cdp = cdp;
    this.targetId = targetId;
  }

  async eval<T>(expression: string, ms = CDP_SEND_MS): Promise<T> {
    const r = await this.cdp.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, ms);
    const ex = r['exceptionDetails'] as { text?: string; exception?: { description?: string } } | undefined;
    if (ex !== undefined) throw new Error(`page: ${ex.exception?.description ?? ex.text ?? 'evaluation failed'}`);
    return (r['result'] as { value?: unknown }).value as T;
  }

  async until(pred: string, what: string, ms: number): Promise<void> {
    for (const t0 = Date.now(); Date.now() - t0 < ms; await sleep(200)) {
      if (await this.eval<boolean>(`document.readyState === 'complete' && Boolean(${pred})`, READY_EVAL_MS).catch(() => false)) return;
    }
    throw new Error(`no ${what} within ${ms / 1000} s`);
  }

  /** Loads `url` as a new document, through about:blank, so that `pred` is never read from the one before. */
  async goto(url: string, pred: string, what: string, ms: number): Promise<void> {
    await this.leave();
    await this.cdp.send('Page.navigate', { url });
    await this.until(`location.href !== 'about:blank' && (${pred})`, what, ms);
  }

  async leave(): Promise<void> {
    await this.cdp.send('Page.navigate', { url: 'about:blank' });
    await this.until(`location.href === 'about:blank'`, 'blank page', MENU_MS);
  }

  click(selector: string): Promise<boolean> {
    return this.eval(`(document.querySelector(${JSON.stringify(selector)}).click(), true)`);
  }
}

/** The page expression "the world is revealed", or a failure screen shows (`REVEALED` tells which). */
const SETTLED = `window.__wiWorld?.revealed === true || document.getElementById('loading-fail')?.hidden === false || document.getElementById('error-screen') !== null`;
const REVEALED = 'window.__wiWorld?.revealed === true';
const HOOK_READY = `(() => { try { __wiTest.worldId(); return true; } catch { return false; } })()`;
const START_NOTICE = `document.querySelector('#start-notice .notice-text')?.textContent ?? ''`;
const rowOf = (id: string): string => `#load-list .world-row[data-id="${id}"]`;

/** Opens world `id` with the hook at a small render distance. */
async function openWithHook(t: Tab, base: string, id: string): Promise<void> {
  await t.goto(`${base}${savedWorldQuery(id)}&rd=${WORLD_RD}`, SETTLED, `world ${id} settled`, WORLD_MS);
  if (!(await t.eval<boolean>(REVEALED))) throw new Error(`world ${id} did not open: ${await t.eval<string>('document.body.innerText')}`);
  await t.until(HOOK_READY, 'test hook', MENU_MS);
}

/** The Load world screen with its rows drawn. */
async function openLoadList(t: Tab, base: string): Promise<void> {
  await t.goto(base, `document.getElementById('start-load') !== null`, 'start screen', MENU_MS);
  await t.click('#start-load');
  await t.until(`document.getElementById('load-world')?.hidden === false && document.querySelector('#load-list .world-row') !== null`, 'Load world list', MENU_MS);
}

const readStores = (t: Tab): Promise<Stores> => t.eval<Stores>(`(${databaseRecords.toString()})(${JSON.stringify(DB)}, ${JSON.stringify(STORES)})`);

// ---------------------------------------------------------------- reading the records

const hashOf = (records: Stores[StoreName]): string => createHash('sha256').update(JSON.stringify(records)).digest('hex');

function worldRecord(stores: Stores, id: string): { readonly schemaVersion: number; readonly stateTable: readonly string[] } | null {
  const found = stores.worlds.find(([k]) => k === JSON.stringify(id));
  return found === undefined ? null : JSON.parse(found[1]) as { schemaVersion: number; stateTable: string[] };
}

/**
 * The entries (`state << 8 | fluid`) and the pending ticks of world `id`'s saved columns: `ColumnDiffV1`
 * (`src/persist/diffCodec.ts`) read without its checks, sparse sections only, which a handful of edits makes.
 */
export function savedColumns(stores: Stores, id: string): { readonly values: readonly number[]; readonly ticks: number } {
  const values: number[] = [];
  let ticks = 0;
  for (const [key, value] of stores.diffs) {
    if ((JSON.parse(key) as [string, number])[0] !== id) continue;
    const b = Buffer.from((JSON.parse(value) as { hex: string }).hex, 'hex');
    let at = 10;
    for (let s = b.readUInt8(9); s > 0; s--) {
      if (b.readUInt8(at + 1) !== 0) throw new Error(`a dense section in column ${key}`);
      const n = b.readUInt16LE(at + 2);
      at += 4;
      for (let e = 0; e < n; e++, at += 5) values.push(b.readUInt16LE(at + 2) * 256 + b.readUInt8(at + 4));
    }
    ticks += b.readUInt16LE(at);
  }
  return { values, ticks };
}

/** What a world's saved columns hold, for the log. */
function columnsText(stores: Stores, id: string): string {
  const { values, ticks } = savedColumns(stores, id);
  const some = values.slice(0, 12).map((v) => `${v >>> 8}/0x${(v & 0xFF).toString(16)}`).join(', ');
  return `${values.length} entries (state/fluid: ${some}${values.length > 12 ? ', …' : ''}), ${ticks} pending tick(s)`;
}

// ---------------------------------------------------------------- the run

const git = (...args: readonly string[]): string => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8' }).trim();

async function finished(c: ChildProcess, what: string): Promise<void> {
  const code = await new Promise<number | null>((r) => c.once('exit', (n) => r(n)));
  if (code !== 0) throw new Error(`${what} exited with ${code}`);
}

/** `OLDER_COMMIT` checked out at `dir` (an empty directory) and built there, with this checkout's modules if the lock files are equal. */
async function buildOlder(dir: string): Promise<void> {
  git('worktree', 'add', '--detach', dir, OLDER_COMMIT);
  if (git('diff', '--name-only', OLDER_COMMIT, 'HEAD', '--', 'package-lock.json') === '') symlinkSync(join(ROOT, 'node_modules'), join(dir, 'node_modules'));
  else await finished(start('npm', ['ci'], { cwd: dir, stdio: 'inherit' }), 'npm ci (the older commit)');
  await finished(start('npx', ['vite', 'build'], { cwd: dir, stdio: 'inherit' }), 'vite build (the older commit)');
}

/** Removes the older worktree: the link first, so that nothing can reach this checkout's modules through it. */
function removeOlder(dir: string): void {
  try {
    if (git('worktree', 'list', '--porcelain').split('\n').includes(`worktree ${dir}`)) {
      try { unlinkSync(join(dir, 'node_modules')); } catch { /* npm ci's directory, or none yet */ }
      git('worktree', 'remove', '--force', dir);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

class Checks {
  failed = 0;
  check(ok: boolean, what: string, detail?: unknown): void {
    if (!ok) this.failed++;
    console.log(`  ${ok ? 'PASS' : 'FAIL'} ${what}${ok || detail === undefined ? '' : `: ${JSON.stringify(detail)}`}`);
  }
}

/** Step 2: the ids of the world this build made and of its import. */
async function makeWorlds(t: Tab, base: string, downloads: string, c: Checks): Promise<{ readonly opened: string; readonly imported: string }> {
  await t.goto(base, `document.getElementById('start-new') !== null`, 'start screen', MENU_MS);
  await t.click('#start-new');
  await t.until(`document.getElementById('new-world')?.hidden === false`, 'New world screen', MENU_MS);
  await t.eval(`(document.getElementById('new-seed').value = '42', true)`);
  await t.click('#new-create');
  await t.until(`location.search.includes('world=') && (${SETTLED})`, 'new world', WORLD_MS);
  const opened = createdWorldId(await t.eval<string>('location.pathname + location.search'));
  if (opened === null) throw new Error('Create did not reach /?world=<id>');

  await openWithHook(t, base, opened);
  const at = await t.eval<[x: number, y: number, z: number] | null>(`(() => {
    const p = __wiTest.pose();
    const x = Math.floor(p.x) + 2, z = Math.floor(p.z) + 2;
    const top = __wiTest.heightAt(x, z);
    return top === null ? null : [x, Math.min(top + ${ABOVE_GROUND}, ${EDIT_MAX_Y}), z];
  })()`);
  if (at === null) throw new Error('the column to build in is not Published');
  const edits = await t.eval<string[]>(`(async () => {
    const out = [];
    for (const [x, y, z, state, fluid] of ${JSON.stringify(builtVoxels(...at))}) out.push(await __wiTest.edit(x, y, z, state, fluid));
    return out;
  })()`);
  c.check(edits.every((r) => r === 'ok'), 'small lava walled in obsidian, and water and coal ore away from it, are written', edits);
  let saved: ReturnType<typeof savedColumns> = { values: [], ticks: 0 };
  for (const t0 = Date.now(); saved.ticks === 0 && Date.now() - t0 < SAVED_TICK_MS; await sleep(100)) {
    const flushed = await t.eval<{ ok: boolean }>('__wiTest.flushNow()');
    if (!flushed.ok) throw new Error('flushNow() did not commit');
    saved = savedColumns(await readStores(t), opened);
  }
  c.check(saved.ticks > 0 && [OBSIDIAN * 256, COAL_ORE * 256, SMALL_LAVA].every((v) => saved.values.includes(v)),
    `the save holds the obsidian, the coal ore, the small lava and ${saved.ticks} pending tick(s)`, saved);
  const hash = await t.eval<string>('__wiTest.worldHash()');
  c.check(/^[0-9a-f]{16}$/.test(hash), `the save reads back whole (worldHash ${hash})`);

  await openLoadList(t, base);
  const row = rowOf(opened);
  const name = await t.eval<string>(`document.querySelector(${JSON.stringify(`${row} .world-name`)}).textContent`);
  const file = join(downloads, exportedFile(name));
  await t.click(`${row} .world-export`);
  for (let i = 0; i < 150 && !existsSync(file); i++) await sleep(100);
  if (!existsSync(file)) throw new Error(`Export did not download ${file}`);
  const input = await t.cdp.send('Runtime.evaluate', { expression: `document.getElementById('load-import-file')`, returnByValue: false });
  await t.cdp.send('DOM.setFileInputFiles', { files: [file], objectId: (input['result'] as { objectId: string }).objectId });
  const others = `[...document.querySelectorAll('#load-list .world-row')].map((r) => r.dataset.id).filter((id) => id !== ${JSON.stringify(opened)})`;
  await t.until(`document.getElementById('load-notice').textContent.includes(${JSON.stringify(importedNotice(name))}) && ${others}.length === 1`, 'imported world', MENU_MS);
  const imported = (await t.eval<string[]>(others))[0]!;
  await openWithHook(t, base, imported);
  await t.leave();
  return { opened, imported };
}

/** Step 4, the list: each world's row as the older build shows it. */
async function readOlderList(t: Tab, base: string, ids: readonly string[]): Promise<OlderRow[]> {
  await openLoadList(t, base);
  return t.eval<OlderRow[]>(`${JSON.stringify(ids)}.map((id) => {
    const row = [...document.querySelectorAll('#load-list .world-row')].find((r) => r.dataset.id === id);
    return { id, listed: row !== undefined, text: row?.textContent ?? '', buttons: [...(row?.querySelectorAll('button') ?? [])].map((b) => b.textContent) };
  })`);
}

/** Step 4, `/?world=<id>`: where the older build ends and what its start screen says (nothing, in a world it opened). */
async function openDirectly(t: Tab, base: string, id: string): Promise<Direct> {
  await t.goto(`${base}?world=${encodeURIComponent(id)}`, `(${START_NOTICE}) !== '' || ${SETTLED}`, `answer to /?world=${id}`, WORLD_MS);
  return { id, ...await t.eval<{ url: string; notice: string }>(`({ url: location.pathname + location.search, notice: ${START_NOTICE} })`) };
}

async function main(argv: readonly string[]): Promise<number> {
  const proveRed = argv.length === 1 && argv[0] === '--prove-red';
  if (argv.length > 0 && !proveRed) throw new Error('usage: node test/tools/olderBundle.ts [--prove-red]');
  const changed = git('status', '--porcelain', '--', ...BUILD_INPUTS);
  if (changed !== '') {
    console.error(`refused: the build reads files that are changed or untracked:\n${changed}`);
    return 1;
  }
  const head = git('rev-parse', 'HEAD');

  let chrome: ChromeHandle | null = null;
  let browser: Cdp | null = null;
  let profile: string | null = null;
  let older: string | null = null;
  const pageErrors: string[] = [];
  const cleanup = async (): Promise<void> => {
    try {
      if (browser !== null) await Promise.race([browser.send('Browser.close'), sleep(3000)]).catch(() => undefined);
      browser?.close();
      if (chrome !== null && running(chrome.proc)) await Promise.race([new Promise<void>((r) => chrome!.proc.once('exit', () => r())), sleep(5000)]);
      await stopStarted();
    } finally {
      if (profile !== null) rmSync(profile, { recursive: true, force: true });
      if (older !== null) removeOlder(older);
    }
  };
  const onSignal = (): void => { void cleanup().finally(() => process.exit(130)); };
  process.once('SIGINT', onSignal);
  process.once('SIGTERM', onSignal);
  try {
    const c = new Checks();
    console.log(`the two builds: ${head.slice(0, 8)} and ${OLDER_COMMIT}`);
    await npmBuild();
    older = realpathSync(mkdtempSync(join(tmpdir(), 'wi10-older-bundle-')));
    await buildOlder(older);

    const port = await freePort();
    const base = `http://127.0.0.1:${port}/`;
    const now = await startPreview(port);
    profile = mkdtempSync(join(tmpdir(), 'wi10-older-chrome-'));
    const downloads = join(profile, 'downloads');
    mkdirSync(downloads);
    chrome = await startChrome({ headless: true, profileDir: profile, args: [`--window-size=${VIEWPORT.width},${VIEWPORT.height}`, ...SWIFTSHADER_ARGS], env: {} });
    const devtools = `127.0.0.1:${chrome.port}`;
    const { Browser: version } = await (await fetch(`http://${devtools}/json/version`)).json() as { Browser: string };
    browser = await connect(chrome.wsUrl);
    const control = browser;
    await control.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: downloads });
    console.log(`${version} (pid ${chrome.proc.pid}), previews on ${base}`);

    const openTab = async (): Promise<Tab> => {
      const targetId = String((await control.send('Target.createTarget', { url: 'about:blank' }))['targetId']);
      const cdp = guardedCdp(await connect(`ws://${devtools}/devtools/page/${targetId}`), CDP_SEND_MS);
      cdp.on('Runtime.exceptionThrown', (e) => {
        const d = e['exceptionDetails'] as { text?: string; exception?: { description?: string } };
        pageErrors.push(`exception: ${d.exception?.description ?? d.text ?? ''}`);
      });
      cdp.on('Runtime.consoleAPICalled', (e) => {
        if (e['type'] !== 'error' && e['type'] !== 'assert') return;
        pageErrors.push(`console.${String(e['type'])}: ${(e['args'] as Array<{ value?: unknown; description?: string }>).map((a) => String(a.value ?? a.description)).join(' ')}`);
      });
      cdp.on('Log.entryAdded', (e) => {
        const entry = e['entry'] as { level: string; text: string; url?: string };
        if (entry.level !== 'error' || ignoredLog(entry.text, entry.url) || leaveGuardLog(entry.text, entry.url)) return;
        pageErrors.push(`log: ${entry.text}${entry.url === undefined ? '' : ` (${entry.url})`}`);
      });
      // A revealed world asks before it is left (its Ctrl+W guard).
      cdp.on('Page.javascriptDialogOpening', (e) => {
        if (e['type'] === 'beforeunload') void cdp.send('Page.handleJavaScriptDialog', { accept: true }).catch(() => undefined);
      });
      for (const domain of ['Runtime', 'Inspector', 'Page', 'Log', 'DOM', 'Network']) await cdp.send(`${domain}.enable`);
      await cdp.send('Emulation.setDeviceMetricsOverride', { width: VIEWPORT.width, height: VIEWPORT.height, deviceScaleFactor: 1, mobile: false });
      return new Tab(cdp, targetId);
    };
    const closeTab = async (t: Tab): Promise<void> => {
      await control.send('Target.closeTarget', { targetId: t.targetId });
      t.cdp.close();
    };
    /** The database read by a page that runs no app code, after `first` (`--prove-red`'s change) if given. */
    const readDatabase = async (first?: (t: Tab) => Promise<void>): Promise<Stores> => {
      const t = await openTab();
      await t.goto(`${base}${NO_APP}`, `document.contentType === 'image/webp'`, `/${NO_APP}`, MENU_MS);
      await first?.(t);
      const stores = await readStores(t);
      await closeTab(t);
      return stores;
    };

    console.log('the new build makes two worlds');
    const newTab = await openTab();
    const { opened, imported } = await makeWorlds(newTab, base, downloads, c);
    await closeTab(newTab);

    console.log('the database before');
    let before = await readDatabase();
    const ids = [opened, imported];
    const worlds = ids.map((id, i): NewWorld => {
      const w = worldRecord(before, id);
      return { how: i === 0 ? 'opened' : 'imported', id, schemaVersion: w?.schemaVersion ?? -1, stateTableLength: w?.stateTable.length ?? -1 };
    });
    for (const w of worlds) {
      console.log(`  ${w.how} ${w.id}: ${columnsText(before, w.id)}`);
      c.check(w.schemaVersion === SCHEMA_NOW, `the ${w.how} world's record says schema ${w.schemaVersion}, ${w.stateTableLength} states`);
      const { values } = savedColumns(before, w.id);
      c.check(values.includes(OBSIDIAN * 256) && values.includes(COAL_ORE * 256), `the ${w.how} world holds obsidian and coal ore`);
    }
    if (proveRed) {
      console.log(`--prove-red: ${opened} is set back to schema ${SCHEMA_OLDER}; what differs below is the older build's doing`);
      before = await readDatabase(async (t) => { await t.eval(`(${setSchemaVersion.toString()})(${JSON.stringify(DB)}, ${JSON.stringify(opened)}, ${SCHEMA_OLDER})`); });
    }

    console.log(`the older build, ${OLDER_COMMIT}`);
    await stopChild(now.proc);
    await startPreview(port, older);
    const olderTab = await openTab();
    await olderTab.cdp.send('Network.clearBrowserCache');
    await olderTab.cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
    const rows = await readOlderList(olderTab, base, ids);
    for (const r of rows) {
      c.check(r.listed && r.text.includes(REFUSAL), `Load world lists ${r.id}: "${r.text}"`);
      c.check(r.buttons.join() === 'Delete', `its only button is Delete (${r.buttons.join(', ')})`);
    }
    const direct: Direct[] = [];
    for (const id of ids) direct.push(await openDirectly(olderTab, base, id));
    for (const d of direct) c.check(createdWorldId(d.url) === null && d.notice === REFUSAL, `/?world=${d.id} ends at ${d.url}: "${d.notice}"`);
    await olderTab.leave();
    await closeTab(olderTab);

    console.log('the database after');
    const after = await readDatabase();
    const stores = Object.fromEntries(STORES.map((s) => [s, { records: before[s].length, hashBefore: hashOf(before[s]), hashAfter: hashOf(after[s]) }]));
    for (const s of STORES) {
      const { records, hashBefore, hashAfter } = stores[s]!;
      const was = new Map(before[s]);
      const is = new Map(after[s]);
      const differ = [...new Set([...was.keys(), ...is.keys()])].filter((k) => was.get(k) !== is.get(k)).map((k) => `${k} ${is.has(k) ? was.has(k) ? 'changed' : 'added' : 'gone'}`);
      c.check(hashBefore === hashAfter, `${s}: ${records} record(s), ${hashBefore.slice(0, 16)} before, ${hashAfter.slice(0, 16)} after`, differ);
    }
    if (proveRed) console.log(`  ${opened} now: ${columnsText(after, opened)}`);
    c.check(pageErrors.length === 0, `${pageErrors.length} page error(s)`, pageErrors);

    if (!proveRed) {
      const equal = STORES.every((s) => stores[s]!.hashBefore === stores[s]!.hashAfter);
      const record = {
        id: OLDER_RECORD.id, date: new Date().toISOString().slice(0, 10), head, olderCommit: OLDER_COMMIT, chrome: version, worlds, older: rows, direct, stores, equal, pageErrors,
      };
      const file = join(ROOT, OLDER_RECORD.file);
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, `${JSON.stringify(record, null, 2)}\n`);
      console.log(`wrote ${OLDER_RECORD.file}`);
    }
    console.log(`\nolder bundle: ${c.failed === 0 ? 'green' : `RED, ${c.failed} check(s) failed`}`);
    return c.failed === 0 ? 0 : 1;
  } finally {
    process.off('SIGINT', onSignal);
    process.off('SIGTERM', onSignal);
    await cleanup();
  }
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).then((code) => { process.exitCode = code; }, (e: unknown) => {
    console.error(e);
    process.exitCode = 1;
  });
}
