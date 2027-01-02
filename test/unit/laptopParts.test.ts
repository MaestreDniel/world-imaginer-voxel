/**
 * The laptop's parts (SP7e spec §16.2; `test/tools/laptopParts.ts`): the conditions' texts and their order, the names a
 * run writes, the table of the parts, and `runPart` in a temporary directory with a fake probe and fake commands (no
 * process is started here). And the pure parts of L8's tool (`olderBundle.ts`): the voxels it builds, the saved columns
 * it reads.
 */
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { checkConditions, closingLine, displayProblem, partText, PARTS, resultPath, runPart, type LaptopPart, type LedgerEntry, type Probe } from '../tools/laptopParts';
import { ASSETS, outputName, parseMeasureArgs } from '../tools/measureChrome';
import { builtVoxels, OLDER_RECORD, savedColumns } from '../tools/olderBundle';
import { MILESTONE_COMMANDS } from '../tools/select';
import { encodeColumnDiff } from '../../src/persist/diffCodec';
import { AIR, OBSIDIAN, REGISTRY } from '../../src/world/blocks/index';
import { BUCKET_LAVA, BUCKET_WATER } from '../../src/player/interaction';

const COAL_ORE = REGISTRY.parseStateKey('coal_ore');

/** A laptop plugged in, quiet and without the CPU cap. */
const healthy: Probe = {
  acOnline: () => true,
  clock: (threads) => (threads === 6 ? { ghz: 3, celsius: 70 } : { ghz: 2.25, celsius: 63 }),
  availableMb: () => 9_000,
  load1: () => 0.4,
  display: () => null,
  settle: () => null,
};

describe('the conditions', () => {
  test('a healthy laptop passes every condition', () => expect(checkConditions(['ac', 'memory', 'load', 'display', 'clock'], healthy)).toEqual([]));

  test('the clock is the last condition of every part, and the load comes before the display', () => {
    for (const p of PARTS) {
      expect(p.needs.indexOf('clock'), p.id).toBe(p.needs.includes('clock') ? p.needs.length - 1 : -1);
      if (p.needs.includes('display')) expect(p.needs.indexOf('load'), p.id).toBeLessThan(p.needs.indexOf('display'));
    }
  });

  test('a part started straight after another waits for the load, then looks at the screen; with a condition failed before, the load is read and not waited for', () => {
    // The 1-minute load is still 3.2 from the part before; the display probe refuses above 2, as `measureChrome.ts` does.
    let load = 3.2;
    const calls: string[] = [];
    const busy: Probe = {
      ...healthy,
      load1: () => load,
      display: () => { calls.push('display'); return load > 2 ? 'refused: the 1-minute load average is above 2' : null; },
      settle: () => { calls.push('settle'); load = 0.9; return null; },
    };
    expect(checkConditions(['ac', 'memory', 'load', 'display'], busy)).toEqual([]);
    expect(calls).toEqual(['settle', 'display']);
    calls.length = 0;
    load = 1.4;
    expect(checkConditions(['ac', 'load'], { ...busy, acOnline: () => false })).toEqual(['ac: not plugged in', 'load: 1.40, at most 1.00']);
    expect(calls).toEqual([]);
  });

  test('after the clock the load must fall again; a condition that failed before ends it without that wait', () => {
    const calls: string[] = [];
    const rec: Probe = {
      ...healthy,
      display: () => { calls.push('display'); return null; },
      clock: (n) => { calls.push(`clock ${n}`); return healthy.clock(n); },
      settle: () => { calls.push('settle'); return calls.includes('clock 20') ? 'load: 1.40 after 240 s, at most 1.00' : null; },
    };
    expect(checkConditions(['load', 'display', 'clock'], rec)).toEqual(['load: 1.40 after 240 s, at most 1.00']);
    expect(calls).toEqual(['settle', 'display', 'clock 6', 'clock 20', 'settle']);
    calls.length = 0;
    expect(checkConditions(['ac', 'load', 'clock'], { ...rec, acOnline: () => false })).toEqual(['ac: not plugged in']);
    expect(calls).toEqual([]);
  });

  test('a part already refused does not look at the screen: the probe would open Chrome for nothing', () => {
    const calls: string[] = [];
    const rec: Probe = {
      ...healthy,
      display: () => { calls.push('display'); return 'the screen is not at 240 Hz'; },
      settle: () => { calls.push('settle'); return 'load: 1.40 after 240 s, at most 1.00'; },
    };
    expect(checkConditions(['ac', 'memory', 'load', 'display', 'clock'], rec)).toEqual(['load: 1.40 after 240 s, at most 1.00']);
    expect(calls).toEqual(['settle']);
    calls.length = 0;
    expect(checkConditions(['ac', 'load', 'display'], { ...rec, acOnline: () => false })).toEqual(['ac: not plugged in']);
    expect(calls).toEqual([]);
  });

  test('20 threads at 1.3 GHz and 55 °C refuse: the cap is on', () => {
    expect(checkConditions(['clock'], { ...healthy, clock: (n) => (n === 20 ? { ghz: 1.3, celsius: 55 } : { ghz: 3, celsius: 70 }) }))
      .toEqual(['clock: 20 threads at 1.30 GHz and 55 °C: the CPU cap is on, ask the user for the reset']);
  });

  test('each condition that fails says so, in the order asked; the display when nothing before it failed', () => {
    const bad: Probe = { ...healthy, acOnline: () => false, availableMb: () => 5_999, load1: () => 1.01, display: () => 'the screen is not at 240 Hz' };
    expect(checkConditions(['ac', 'memory', 'load', 'display'], bad)).toEqual([
      'ac: not plugged in', 'memory: 5,999 MB available, 6,000 needed', 'load: 1.01, at most 1.00']);
    expect(checkConditions(['ac', 'memory', 'load', 'display'], { ...healthy, display: bad.display })).toEqual(['display: the screen is not at 240 Hz']);
  });

  test('a red display probe tells the line that names the cause, the last one only when there is none', () => {
    expect(displayProblem('built in 9 s\nrefused: the 1-minute load average 2.40 is above 2; keep the machine quiet\n 06:12 up 3 h, load 2.40\n', 1))
      .toBe('refused: the 1-minute load average 2.40 is above 2; keep the machine quiet');
    expect(displayProblem('built in 9 s\nError: Chrome has no page target\n    at main (measureChrome.ts:1503:39)\n    at run\n', 1))
      .toBe('Error: Chrome has no page target');
    expect(displayProblem('built in 9 s\nTypeError: fetch failed\n    at main (measureChrome.ts:1503:39)\n    at run\n', 1))
      .toBe('TypeError: fetch failed');
    expect(displayProblem('a warning, no Error: here\nKilled\n', 137)).toBe('Killed');
    expect(displayProblem('', 137)).toBe('the probe ended with 137');
  });
});

describe('the table', () => {
  test('the 18 parts once each, each with its text; only L0 has no command', () => {
    expect(PARTS.map((p) => p.id)).toEqual(['L0', 'L1', 'L2', 'L3', 'L4', 'L5', 'L6', 'LA', 'LS', 'L7', 'L8', 'FP1', 'FP2', 'FP3', 'FP4', 'FP5', 'FP6', 'FP7']);
    for (const p of PARTS) expect(p.what, p.id).not.toBe('');
    expect(PARTS.filter((p) => p.commands.length === 0).map((p) => p.id)).toEqual(['L0']);
  });

  test('L7 runs SP7e\'s, SP8a\'s, SP8b1\'s and SP8c1\'s review links alone, each with its readings, on one build; FP7 keeps the whole smoke', () => {
    expect(PARTS.find((p) => p.id === 'L7')!.commands).toEqual([
      'node test/tools/uiSmoke.ts --links sp7e', 'node test/tools/uiSmoke.ts --skip-build --links sp8a', 'node test/tools/uiSmoke.ts --skip-build --links sp8b1',
      'node test/tools/uiSmoke.ts --skip-build --links sp8c1',
    ]);
    // The later sets are read even when a link of an earlier one is red; no other part goes on.
    expect(PARTS.filter((p) => p.goesOn === true).map((p) => p.id)).toEqual(['L7']);
    // It reads frame times (`SP7E_FRAMES_S`), so it waits for a quiet machine.
    expect(PARTS.find((p) => p.id === 'L7')!.needs).toEqual(['memory', 'load']);
    // It takes no shots, so its text does not say so.
    expect(PARTS.find((p) => p.id === 'L7')!.what).toBe('the review links\' readings');
    expect(PARTS.find((p) => p.id === 'FP7')!.commands).toContain('node test/tools/uiSmoke.ts');
  });

  test('the artifacts are the files that the commands write', () => {
    for (const id of ['L3', 'L4', 'L5', 'L6', 'LA', 'LS'] as const) {
      const p = PARTS.find((q) => q.id === id)!;
      const argv = p.commands[0]!.split(' -- ')[1]!.split(' ');
      expect(p.artifacts, id).toEqual([`${ASSETS}/${outputName(parseMeasureArgs(argv))}`]);
    }
  });

  test('`--list` names each part with its commands, its length, its conditions and the files it writes', () => {
    const text = (id: string): string => partText(PARTS.find((p) => p.id === id)!);
    expect(text('L4').split('\n')).toEqual([
      'L4   the Chrome bench, 4 workers: about 11 min, after ac, memory, load, display, clock',
      '     $ npm run measure:chrome -- --route bench --gpu iris --workers 4',
      `     writes ${ASSETS}/bench-iris-chrome-w4.json`,
    ]);
    expect(text('L0')).toBe('L0   the conditions alone: 2 to 5 min, after ac, memory, load, clock');
    expect(text('L7')).not.toContain('writes');
    for (const p of PARTS) for (const c of p.commands) expect(partText(p), p.id).toContain(`$ ${c}`);
    for (const p of PARTS) expect(p.length, p.id).not.toBe('');
  });

  test('LS is LA with the sound on, and neither writes over the other', () => {
    const [la, ls] = ['LA', 'LS'].map((id) => PARTS.find((p) => p.id === id)!);
    expect(ls!.commands).toEqual(la!.commands.map((c) => `${c} --sound`));
    expect(ls!.needs).toEqual(la!.needs);
    expect(ls!.artifacts).not.toEqual(la!.artifacts);
  });

  test('FP1 gives npm test at most 6 workers: with no limit it was killed for memory under the 6 GB scope', () => {
    expect(PARTS.find((p) => p.id === 'FP1')!.commands).toEqual(['npm run typecheck', 'npm test -- --maxWorkers=6']);
  });

  test('FP3 to FP6 are the milestone pass\'s metrics-full lines, each once', () => {
    const lines = PARTS.filter((p) => ['FP3', 'FP4', 'FP5', 'FP6'].includes(p.id)).flatMap((p) => p.commands);
    expect([...lines].sort()).toEqual(MILESTONE_COMMANDS.filter((c) => c.includes('--project metrics-full')).sort());
  });
});

test('the result has its own name', () => expect(resultPath('LA', '7e84dedc00112233', new Date(2026, 11, 26, 9, 5, 7)))
  .toBe('.superpowers/sp8c1/runs/LA-7e84dedc-20261226-090507.json'));

describe('runPart', () => {
  const COMMIT = '7e84dedc00112233';
  const RUNS = '.superpowers/sp8c1/runs';
  const FIRST = `${RUNS}/L1-7e84dedc-20261226-090507`;
  const SECOND = `${RUNS}/L1-7e84dedc-20261226-090508`;
  const part = (o: Partial<LaptopPart> = {}): LaptopPart => ({ id: 'L1', what: 'a part', length: 'a second', commands: ['one'], needs: ['ac', 'clock'], artifacts: [], ...o });
  let root = '';
  let ran: string[] = [];
  beforeEach(() => { root = mkdtempSync(join(tmpdir(), 'wi10-laptop-parts-')); ran = []; });
  afterEach(() => { vi.restoreAllMocks(); rmSync(root, { recursive: true, force: true }); });

  /** `runPart` at 09:05:<second>, its commands answered by `answer`. */
  const run = (
    p: LaptopPart, second: number, answer: (command: string) => { code: number; output: string }, probe: Probe = healthy, dirty = false,
  ): LedgerEntry | null =>
    runPart(p, { probe, commit: COMMIT, dirty: () => dirty, now: () => new Date(2026, 11, 26, 9, 5, second), run: (c) => { ran.push(c); return answer(c); }, root });
  const text = (path: string): string => readFileSync(join(root, path), 'utf8');
  const ledger = (): LedgerEntry[] => text(`${RUNS}/ledger.jsonl`).trimEnd().split('\n').map((l) => JSON.parse(l) as LedgerEntry);
  /** Writes `out.json` with a modification time of its own, so two writes in one tick of the disk's clock still differ. */
  const writeOut = (body: string, second: number): void => {
    writeFileSync(join(root, 'out.json'), body);
    utimesSync(join(root, 'out.json'), second, second);
  };

  test('two runs of one part leave two results, the first as it was, and two ledger lines', () => {
    const a = run(part(), 7, () => ({ code: 0, output: 'first' }));
    const before = text(`${FIRST}.json`);
    const b = run(part(), 8, () => ({ code: 0, output: 'second' }));
    expect(text(`${FIRST}.json`)).toBe(before);
    expect(JSON.parse(before)).toMatchObject({ id: 'L1', commit: COMMIT, commands: [{ command: 'one', code: 0, output: 'first' }], copies: [], notWritten: [] });
    expect(JSON.parse(text(`${SECOND}.json`))).toMatchObject({ commands: [{ output: 'second' }] });
    expect(readdirSync(join(root, RUNS)).sort()).toEqual(['L1-7e84dedc-20261226-090507.json', 'L1-7e84dedc-20261226-090508.json', 'ledger.jsonl']);
    expect(ledger()).toEqual([a, b]);
    expect(a).toMatchObject({ id: 'L1', commit: COMMIT, ok: true, result: `${FIRST}.json` });
  });

  test('a result already there is never written over', () => {
    run(part(), 7, () => ({ code: 0, output: 'first' }));
    const before = text(`${FIRST}.json`);
    expect(() => run(part(), 7, () => ({ code: 0, output: 'second' }))).toThrow('EEXIST');
    expect(text(`${FIRST}.json`)).toBe(before);
    expect(ran).toEqual(['one']);
  });

  test('a command that ends with 1 leaves its output and a red ledger line, and the later commands do not run', () => {
    const long = Array.from({ length: 250 }, (_, i) => `line ${i + 1}`).join('\n');
    const e = run(part({ commands: ['one', 'two', 'three'] }), 7, (c) => (c === 'two' ? { code: 1, output: `${long}\n` } : { code: 0, output: 'fine' }));
    expect(ran).toEqual(['one', 'two']);
    const result = JSON.parse(text(`${FIRST}.json`)) as { commands: { command: string; code: number; output: string }[] };
    expect(result.commands.map((c) => [c.command, c.code])).toEqual([['one', 0], ['two', 1]]);
    const kept = result.commands[1]!.output.trimEnd().split('\n');
    expect([kept.length, kept[0], kept.at(-1)]).toEqual([200, 'line 51', 'line 250']);
    expect(e?.ok).toBe(false);
    expect(ledger()).toEqual([e]);
  });

  test('a part whose commands go on runs them all after a red one, and stays red', () => {
    const e = run(part({ commands: ['one', 'two', 'three'], goesOn: true }), 7, (c) => ({ code: c === 'one' ? 1 : 0, output: c }));
    expect(ran).toEqual(['one', 'two', 'three']);
    expect((JSON.parse(text(`${FIRST}.json`)) as { commands: { code: number }[] }).commands.map((c) => c.code)).toEqual([1, 0, 0]);
    expect(e?.ok).toBe(false);
    expect(ledger()).toEqual([e]);
  });

  test('the result is on disk after each command, before the next one ends', () => {
    const seen: number[] = [];
    run(part({ commands: ['one', 'two'] }), 7, () => {
      seen.push((JSON.parse(text(`${FIRST}.json`)) as { commands: unknown[] }).commands.length);
      return { code: 0, output: '' };
    });
    expect(seen).toEqual([0, 1]);
  });

  test('a failed condition, or a load that does not fall after the clock, runs nothing, writes nothing and says why', () => {
    const said = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const never = (): never => { throw new Error('a refused part ran a command'); };
    expect(run(part(), 7, never, { ...healthy, acOnline: () => false })).toBeNull();
    expect(run(part(), 8, never, { ...healthy, settle: () => 'load: 1.40 after 240 s, at most 1.00' })).toBeNull();
    expect(readdirSync(root)).toEqual([]);
    expect(said.mock.calls).toEqual([['L1 refused: ac: not plugged in'], ['L1 refused: load: 1.40 after 240 s, at most 1.00']]);
  });

  test('each run keeps its own copy of the file its command wrote, also when the command ended red', () => {
    const p = part({ artifacts: ['out.json'] });
    run(p, 7, () => { writeOut('first', 1_000); return { code: 0, output: '' }; });
    run(p, 8, () => { writeOut('second', 2_000); return { code: 1, output: '' }; });
    expect(text(`${FIRST}.out.json`)).toBe('first');
    expect(text(`${SECOND}.out.json`)).toBe('second');
    expect(JSON.parse(text(`${SECOND}.json`))).toMatchObject({ copies: [`${SECOND}.out.json`], notWritten: [] });
  });

  test('a command that does not write its file leaves no copy, also with an older one there, and the result names it', () => {
    const p = part({ artifacts: ['out.json'] });
    run(p, 7, () => ({ code: 0, output: '' }));
    writeOut('older', 1_000);
    run(p, 8, () => ({ code: 0, output: '' }));
    for (const r of [FIRST, SECOND]) {
      expect(existsSync(join(root, `${r}.out.json`)), r).toBe(false);
      expect(JSON.parse(text(`${r}.json`)), r).toMatchObject({ copies: [], notWritten: ['out.json'] });
    }
  });

  test('a copy that throws loses no output: the result and the ledger say it is not ok, and the later commands do not run', () => {
    const said = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const p = part({ commands: ['one', 'two'], artifacts: ['out.json', 'more.json'] });
    // The first artifact's copy finds its name taken; the second's is made.
    const e = run(p, 7, () => {
      writeOut('first', 1_000);
      writeFileSync(join(root, 'more.json'), 'more');
      mkdirSync(join(root, `${FIRST}.out.json`));
      return { code: 0, output: 'the figures' };
    });
    expect(ran).toEqual(['one']);
    const result = JSON.parse(text(`${FIRST}.json`)) as { copyErrors: string[] };
    expect(result).toMatchObject({ commands: [{ command: 'one', code: 0, output: 'the figures' }], copies: [`${FIRST}.more.json`], notWritten: [] });
    expect(result.copyErrors).toEqual([expect.stringMatching(/^out\.json: EEXIST/)]);
    expect(said.mock.calls).toEqual([[expect.stringMatching(/^L1 could not copy out\.json: EEXIST/)]]);
    expect(e?.ok).toBe(false);
    expect(ledger()).toEqual([e]);
  });

  test('the result is saved before the copies, so a run killed while copying keeps the output', () => {
    // A copy that fails says so on stderr between the two saves: what the file holds then is read there.
    let between: unknown = null;
    vi.spyOn(console, 'error').mockImplementation(() => { between = JSON.parse(text(`${FIRST}.json`)); });
    run(part({ artifacts: ['out.json'] }), 7, () => {
      writeOut('first', 1_000);
      mkdirSync(join(root, `${FIRST}.out.json`));
      return { code: 0, output: 'the figures' };
    });
    expect(between).toMatchObject({ commands: [{ output: 'the figures' }], copies: [], copyErrors: [] });
  });

  test('the result and the ledger\'s line say whether tracked files had changes when the part began', () => {
    run(part(), 7, () => ({ code: 0, output: '' }));
    run(part(), 8, () => ({ code: 0, output: '' }), healthy, true);
    expect(JSON.parse(text(`${FIRST}.json`))).toMatchObject({ dirty: false });
    expect(JSON.parse(text(`${SECOND}.json`))).toMatchObject({ dirty: true });
    expect(ledger()).toMatchObject([{ commit: COMMIT, dirty: false }, { commit: COMMIT, dirty: true }]);
  });

  test('the closing line names the files that were not written; the part is still ok', () => {
    const p = part({ artifacts: ['out.json', 'more.json'] });
    const none = run(p, 7, () => ({ code: 0, output: '' }))!;
    expect(closingLine(none, root)).toBe(`L1 ok in 0 s: ${FIRST}.json; not written: out.json, more.json`);
    const all = run(p, 8, () => { writeOut('x', 1_000); writeFileSync(join(root, 'more.json'), 'y'); return { code: 1, output: '' }; })!;
    expect(closingLine(all, root)).toBe(`L1 RED in 0 s: ${SECOND}.json`);
  });
});

describe('the older bundle\'s check (`olderBundle.ts`, L8)', () => {
  test('its record goes to SP8b1\'s folder, where the part takes its copy from', () => {
    expect(OLDER_RECORD).toEqual({ id: 'sp8b1.older-bundle', file: 'docs/superpowers/specs/assets/sp8b1/older-bundle.json' });
    expect(PARTS.find((p) => p.id === 'L8')!.artifacts).toEqual([OLDER_RECORD.file]);
  });

  test('one block that the older build does not know, `coal_ore`, stands by itself: nothing built touches it', () => {
    const built = builtVoxels(10, 100, -20);
    const ore = built.filter(([, , , state]) => state === COAL_ORE);
    expect(ore).toEqual([[expect.any(Number), expect.any(Number), expect.any(Number), COAL_ORE, 0]]);
    const [ox, oy, oz] = ore[0]!;
    for (const [x, y, z, state] of built) if (state !== COAL_ORE) expect(Math.abs(x - ox) + Math.abs(y - oy) + Math.abs(z - oz), `${x},${y},${z}`).toBeGreaterThan(1);
  });

  test('the small lava stands closed in: obsidian below and at its four sides, set before it, and no water on any face, nor on the water\'s way down', () => {
    const built = builtVoxels(10, 100, -20);
    const at = new Map(built.map(([x, y, z, state, fluid], i) => [`${x},${y},${z}`, { i, state, fluid }]));
    expect(at.size, 'each voxel once').toBe(built.length);
    const fluids = built.filter(([, , , , fluid]) => fluid !== 0);
    expect(fluids.map(([, , , state, fluid]) => [state, fluid])).toEqual([[AIR, BUCKET_LAVA], [AIR, BUCKET_WATER]]);
    const [[lx, ly, lz], [wx, wy, wz]] = fluids as unknown as [[number, number, number], [number, number, number]];
    const lava = at.get(`${lx},${ly},${lz}`)!.i;
    for (const [dx, dy, dz] of [[0, -1, 0], [-1, 0, 0], [1, 0, 0], [0, 0, -1], [0, 0, 1]] as const) {
      const wall = at.get(`${lx + dx},${ly + dy},${lz + dz}`);
      expect(wall, `${dx},${dy},${dz}`).toMatchObject({ state: OBSIDIAN, fluid: 0 });
      expect(wall!.i, 'set before the lava').toBeLessThan(lava);
    }
    // The water falls straight down its own column, which passes no face of the lava and meets nothing built.
    expect(Math.abs(wx - lx) + Math.abs(wz - lz)).toBeGreaterThan(1);
    expect(built.filter(([x, y, z]) => x === wx && z === wz && y !== wy)).toEqual([]);
  });

  test('`savedColumns` reads one world\'s entries and pending ticks out of the stored bytes; a dense section throws', () => {
    /** A column with `value` at one voxel per entry of `sy`, its section, as `databaseRecords` gives it. */
    const column = (sy: readonly number[], value: number, ticks: number): string => JSON.stringify({ $bytes: 'Uint8Array', hex: Buffer.from(encodeColumnDiff(
      { sy: Uint8Array.from(sy), idx: Uint16Array.from(sy, (_, i) => i), value: new Uint32Array(sy.length).fill(value) }, [1, 2],
      Array.from({ length: ticks }, (_, i) => ({ packedPos: i, dueOffset: 5 })),
    )).toString('hex') });
    const lava = (AIR << 8) | BUCKET_LAVA;
    const stores = (diffs: Array<[string, string]>) => ({ worlds: [], state: [], history: [], diffs, meta: [], historySteps: [] });
    const saved = stores([
      [JSON.stringify(['a', 1]), column([10, 11, 10], OBSIDIAN << 8, 0)], [JSON.stringify(['b', 1]), column([10], lava, 4)], [JSON.stringify(['a', 2]), column([10], lava, 2)],
    ]);
    expect(savedColumns(saved, 'a')).toEqual({ values: [OBSIDIAN << 8, OBSIDIAN << 8, OBSIDIAN << 8, lava], ticks: 2 });
    expect(savedColumns(saved, 'b')).toEqual({ values: [lava], ticks: 4 });
    expect(savedColumns(saved, 'c')).toEqual({ values: [], ticks: 0 });
    expect(() => savedColumns(stores([[JSON.stringify(['a', 1]), column(new Array<number>(4096).fill(10), lava, 0)]]), 'a')).toThrow('a dense section');
  });
});
