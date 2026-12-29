/**
 * The reveal manager (SP7b spec §4.5, §5.1-§5.2, D22; the plan's Spec correction 6), on a fake backend that records
 * every write, over synthetic payloads whose reveal arrays are built as the mesher builds them (grouped by row, each
 * row by show key, its hide order a permutation; `payloadProblem` checks each). The camera sits at column (0, 0) unless
 * a case moves it; a spring column starts when it lies in the simulation disc and every column of its 3 × 3 inside the
 * MESH disc is shown (§5.2). The fixture's fall lists, per hop h of its spring offset, a side quad (show h, never
 * hidden) at quad 2h and, but for the last hop, a down cap (show h, hide h + 1) at quad 2h + 1 (rulings P29).
 */
import { describe, expect, test } from 'vitest';
import { REVEAL_NEVER } from '../../src/core/constants';
import { colKey } from '../../src/core/coords';
import { packRevealEntry } from '../../src/core/revealEntry';
import { ROW_INTS, type ColumnMeshPayload } from '../../src/mesh/column';
import { createRevealManager, type RevealManager } from '../../src/render/reveal';
import { LAVA_SOURCE, NO_FLUID, WATER_SOURCE, packFluid, FLUID_WATER } from '../../src/world/blocks/fluid';
import { fakePayload, revealFall as fall, revealPayload as payload, type FakeRow } from './fixtures/payloads';

const WATER = 2;
const LAVA = 0;
/** The centre offset: a column's own spring. */
const SELF = 4;
const keyOf = (offset: number, hop: number): number => (offset << 12) | hop;
/** The offset of spring column (sx, sz) seen from column (cx, cz). */
const offsetOf = (cx: number, cz: number, sx: number, sz: number): number => (sx - cx + 1) + 3 * (sz - cz + 1);

/** The row a fall of `hops` hops needs. */
const fallRow = (hops: number, pass: 0 | 2 = WATER, sy = 5): FakeRow => ({ sy, pass, quads: 2 * hops - 1 });

interface Write { readonly cx: number; readonly cz: number; readonly row: number; readonly quads: number[]; readonly originals: number[] | null }

/** A manager over a recording backend; `env` holds the simulation distance, the RD and what `remesh` returns; `cap` its `writeCap`. */
function harness(o: { sim?: number; rd?: number; cap?: number } = {}) {
  const writes: Write[] = [];
  const visible = new Map<string, boolean>();
  // `refused`: columns whose writes the backend refuses (not drawn: `writeQuads` false, nothing recorded).
  const env = { sim: o.sim ?? 6, rd: o.rd ?? 12, remeshOk: true, remeshes: [] as string[], refused: new Set<string>() };
  const m = createRevealManager({
    backend: {
      writeQuads(cx, cz, row, quads, from, n, originals) {
        if (env.refused.has(`${cx},${cz}`)) return false;
        const q = [...quads.subarray(from, from + n)];
        writes.push({ cx, cz, row, quads: q, originals: originals === null ? null : [...originals.subarray(6 * from, 6 * (from + n))] });
        for (const x of q) visible.set(`${cx},${cz},${row},${x}`, originals !== null);
        return true;
      },
    },
    remesh: (cx, cz) => {
      env.remeshes.push(`${cx},${cz}`);
      return env.remeshOk;
    },
    simDistance: () => env.sim,
    rd: () => env.rd,
    ...(o.cap === undefined ? {} : { writeCap: o.cap }),
  });
  const staged = new Set<string>();
  const cam = { cx: 0, cz: 0 };
  return {
    m, env, writes, cam,
    /** Stages and shows `p`. */
    put(p: ColumnMeshPayload): void {
      m.staged(p);
      m.shown(p.cx, p.cz);
      staged.add(`${p.cx},${p.cz}`);
    },
    /** Shows an empty payload on every column of (cx, cz)'s 3 × 3 not shown yet, but those `skip` names. */
    around(cx: number, cz: number, skip: (x: number, z: number) => boolean = () => false): void {
      for (let dz = -1; dz <= 1; dz++) {
        for (let dx = -1; dx <= 1; dx++) {
          const [x, z] = [cx + dx, cz + dz];
          if (staged.has(`${x},${z}`) || skip(x, z)) continue;
          m.staged(fakePayload(x, z, []));
          m.shown(x, z);
          staged.add(`${x},${z}`);
        }
      }
    },
    /** One drawn frame of `s` seconds from the camera's column; the writes it made. */
    step(s = 0.25): Write[] {
      const before = writes.length;
      m.step(s, 16 * cam.cx + 8, 16 * cam.cz + 8);
      return writes.slice(before);
    },
    /** The quads of a row currently drawn, sorted. */
    shownQuads(cx: number, cz: number, row = 0): number[] {
      return [...visible].filter(([k, v]) => v && k.startsWith(`${cx},${cz},${row},`)).map(([k]) => Number(k.split(',')[3])).sort((a, b) => a - b);
    },
  };
}
type Harness = ReturnType<typeof harness>;

/** Quads written by `ws`, summed. */
const quadsIn = (ws: readonly Write[]): number => ws.reduce((n, w) => n + w.quads.length, 0);
/** The quads `ws` showed (written with originals) and hid, each sorted. */
const shownIn = (ws: readonly Write[]): number[] => ws.filter((w) => w.originals !== null).flatMap((w) => w.quads).sort((a, b) => a - b);
const hiddenIn = (ws: readonly Write[]): number[] => ws.filter((w) => w.originals === null).flatMap((w) => w.quads).sort((a, b) => a - b);
/** Side quads 0 … h shown and the cap of hop h: a fall's drawn quads at hop h. */
const fallAt = (h: number, hops: number): number[] => [...Array.from({ length: h + 1 }, (_, k) => 2 * k), ...(h < hops - 1 ? [2 * h + 1] : [])].sort((a, b) => a - b);
/** A fall of `hops` hops in spring column (sx, sz)'s own column, its 3 × 3 shown; live. */
function springAt(t: Harness, sx: number, sz: number, hops = 10, pass: 0 | 2 = WATER): ColumnMeshPayload {
  const p = payload(sx, sz, [fallRow(hops, pass)], fall(SELF, hops));
  t.put(p);
  t.around(sx, sz);
  return p;
}

/** The walks' quads a frame (lever 30b, SP7b spec §11; rulings R31): the manager's default `writeCap`. */
const WALK_CAP = 512;
/** A row of `n` quads in spring column (sx, sz)'s own column, every one shown at hop 0 and never hidden; its 3 × 3 shown. */
function wideAt(t: Harness, sx: number, sz: number, n: number): ColumnMeshPayload {
  const listed = Array.from({ length: n }, (_, quad) => ({ row: 0, quad, show: keyOf(SELF, 0), hide: REVEAL_NEVER }));
  const p = payload(sx, sz, [{ sy: 5, pass: WATER, quads: n }], listed);
  t.put(p);
  t.around(sx, sz);
  return p;
}
/** Quads 0 … n − 1. */
const upTo = (n: number): number[] => Array.from({ length: n }, (_, k) => k);

describe('the reveal manager: T0 (SP7b spec §5.2)', () => {
  test('a spring column inside the simulation disc whose 3 × 3 is shown starts at the first live frame, not before setLive(true); its hop-0 quads are the first written', () => {
    const t = harness();
    springAt(t, 0, 0);
    expect(t.step()).toEqual([]);
    expect(t.step()).toEqual([]);
    expect(t.m.clockS).toBe(0.5);
    t.m.setLive(true);
    const ws = t.step();
    expect(shownIn(ws)).toEqual([0, 1]);
    expect(hiddenIn(ws)).toEqual([]);
    expect(t.m.writesThisFrame).toBe(2);
    expect(t.m.active).toBe(1);
  });

  test('outside the disc (sim 6, the spring column at dx 7) it stays unseen and its quads hidden; raising simDistance to 8 starts it the next frame', () => {
    const t = harness();
    t.m.setLive(true);
    springAt(t, 7, 0);
    for (let i = 0; i < 8; i++) expect(t.step()).toEqual([]);
    expect(t.m.active).toBe(0);
    t.env.sim = 8;
    expect(shownIn(t.step())).toEqual([0, 1]);
  });

  test('a waiting set with no member in the simulation disc costs no Map lookup in the whole step a frame, so none for its 3 × 3 (the near test first, Task 36 R2); the camera come near, it starts that frame', () => {
    const t = harness();
    t.m.setLive(true);
    // Spring column (8, 0): outside sim 6's disc, inside RD 12's, its 3 × 3 shown.
    springAt(t, 8, 0);
    t.step();
    // Counted over the whole step, not ready() alone: a stronger bound than the 3 × 3 check needs (SP7b rulings R43).
    const get = Map.prototype.get;
    let gets = 0;
    Map.prototype.get = function (this: Map<unknown, unknown>, key: unknown) {
      gets++;
      return get.call(this, key);
    };
    try {
      for (let i = 0; i < 10; i++) expect(t.step()).toEqual([]);
    } finally {
      Map.prototype.get = get;
    }
    expect([gets, t.m.active]).toEqual([0, 0]);
    t.cam.cx = 3;
    expect(t.step().map((w) => [w.cx, w.cz, w.quads])).toEqual([[8, 0, [0, 1]]]);
    expect(t.m.active).toBe(1);
  });

  test('one column of the 3 × 3 not shown → not started; once shown, it starts; a 3 × 3 column outside the MESH disc does not block', () => {
    const t = harness();
    t.m.setLive(true);
    t.put(payload(0, 0, [fallRow(10)], fall(SELF, 10)));
    t.around(0, 0, (x, z) => x === 1 && z === -1);
    for (let i = 0; i < 4; i++) expect(t.step()).toEqual([]);
    t.around(0, 0);
    expect(shownIn(t.step())).toEqual([0, 1]);
    // RD 2: the spring column at dx 2 needs only its 3 × 3's columns within (2 + 0.5)² of the camera's: x 3 is outside.
    const near = harness({ sim: 2, rd: 2 });
    near.m.setLive(true);
    near.put(payload(2, 0, [fallRow(10)], fall(SELF, 10)));
    near.around(2, 0, (x) => x === 3);
    expect(shownIn(near.step())).toEqual([0, 1]);
  });

  test('a column with no non-empty row counts as shown once shown fires for it (staged first, or reported with nothing staged)', () => {
    const t = harness();
    t.m.setLive(true);
    t.put(payload(0, 0, [fallRow(10)], fall(SELF, 10)));
    t.around(0, 0, (x, z) => x === 1 && z === 0);
    t.m.staged(fakePayload(1, 0, []));
    expect(t.step()).toEqual([]);
    t.m.shown(1, 0);
    expect(shownIn(t.step())).toEqual([0, 1]);
    const u = harness();
    u.m.setLive(true);
    u.put(payload(0, 0, [fallRow(10)], fall(SELF, 10)));
    u.around(0, 0, (x, z) => x === 0 && z === 1);
    expect(u.step()).toEqual([]);
    u.m.shown(0, 1);
    expect(shownIn(u.step())).toEqual([0, 1]);
  });

  test('the simulation distance changed live (Review Focus 4): 40 unseen sets in a 16-chunk disc start in the frame simDistance goes 6 → 16, writing only their hop-0 quads (writesThisFrame min(their count, 512), nearest columns first); lowered to 2, running walks continue to done and an unseen set at dx 4 does not start', () => {
    const t = harness({ rd: 16 });
    t.m.setLive(true);
    const springs: Array<[number, number]> = [];
    for (let z = -15; z <= 15 && springs.length < 40; z += 3) {
      for (let x = -15; x <= 15 && springs.length < 40; x += 3) {
        const d = Math.hypot(x, z);
        if (d > 7 && d < 14) springs.push([x, z]);
      }
    }
    expect(springs).toHaveLength(40);
    for (const [x, z] of springs) springAt(t, x, z);
    for (let i = 0; i < 4; i++) expect(t.step()).toEqual([]);
    t.env.sim = 16;
    const ws = t.step();
    expect(t.m.writesThisFrame).toBe(Math.min(80, WALK_CAP));
    expect(quadsIn(ws)).toBe(80);
    expect(hiddenIn(ws)).toEqual([]);
    expect(new Set(ws.map((w) => `${w.cx},${w.cz}`)).size).toBe(40);
    for (const w of ws) expect(w.quads).toEqual([0, 1]);
    expect(t.m.active).toBe(40);

    // The same 40 sets each listing 21 quads at hop 0 (840 in all): the raise writes 512, the nearest columns first (24
    // whole and 8 quads of the 25th), no hidden quad; the next frame the 328 left. Meanwhile active counts the walks
    // behind beside the 40 revealing sets.
    const v = harness({ rd: 16 });
    v.m.setLive(true);
    for (const [x, z] of springs) wideAt(v, x, z, 21);
    for (let i = 0; i < 4; i++) expect(v.step()).toEqual([]);
    v.env.sim = 16;
    const raised = v.step();
    expect([v.m.writesThisFrame, quadsIn(raised)]).toEqual([Math.min(840, WALK_CAP), WALK_CAP]);
    expect(hiddenIn(raised)).toEqual([]);
    const perCol = new Map<string, number>();
    for (const w of raised) perCol.set(`${w.cx},${w.cz}`, (perCol.get(`${w.cx},${w.cz}`) ?? 0) + w.quads.length);
    expect([...perCol.values()].sort((a, b) => b - a)).toEqual([...Array(24).fill(21), 8]);
    const dist2 = (k: string): number => k.split(',').map(Number).reduce((n, c) => n + c * c, 0);
    const written = [...perCol.keys()].map(dist2);
    const unwritten = springs.map(([x, z]) => `${x},${z}`).filter((k) => !perCol.has(k)).map(dist2);
    expect(Math.max(...written)).toBeLessThanOrEqual(Math.min(...unwritten));
    expect(v.m.active).toBe(41);
    const rest = v.step();
    expect([v.m.writesThisFrame, quadsIn(rest), hiddenIn(rest).length]).toEqual([328, 328, 0]);
    for (const [x, z] of springs) expect(v.shownQuads(x, z), `${x},${z}`).toEqual(upTo(21));
    expect(v.m.active).toBe(40);

    // Ten sets revealing within 6 of the camera, and one at dx 4 whose 3 × 3 is still missing a column.
    const u = harness({ rd: 16 });
    u.m.setLive(true);
    const ten: Array<[number, number]> = [[-6, 0], [-3, -3], [-3, 3], [0, -6], [0, 6], [3, -3], [3, 3], [6, 0], [0, -3], [-3, 0]];
    for (const [x, z] of ten) springAt(u, x, z, 20);
    u.put(payload(4, 2, [fallRow(10)], fall(SELF, 10)));
    u.around(4, 2, (x, z) => x === 5 && z === 3);
    u.step();
    expect(u.m.active).toBe(10);
    u.env.sim = 2;
    u.around(4, 2);
    for (let i = 0; i < 40; i++) u.step();
    expect(u.m.active).toBe(0);
    for (const [x, z] of ten) {
      expect(u.shownQuads(x, z)).toEqual(Array.from({ length: 20 }, (_, k) => 2 * k));
      expect(u.m.revealDone(x, z) & (1 << SELF)).not.toBe(0);
    }
    expect(u.shownQuads(4, 2)).toEqual([]);
    // (4, 2)'s own spring is not done (its 3 × 3 holds the done (3, 3), offset 6).
    expect(u.m.revealDone(4, 2)).toBe(1 << offsetOf(4, 2, 3, 3));
  });
});

describe('the reveal manager: staging and writes at "now" (SP7b spec §4.3, §4.5)', () => {
  test('staged writes 0 over each listed quad\'s six indices in p.index and keeps the originals, which a show writes back; the same payload object staged twice keeps the first originals', () => {
    const t = harness();
    t.m.setLive(true);
    const p = payload(0, 0, [{ sy: 4, pass: WATER, quads: 3 }, fallRow(4)], fall(SELF, 4, 1));
    const before = [...p.index];
    const rowStart = p.rows[ROW_INTS + 4]!;
    t.m.staged(p);
    // Row 0 (unlisted) unchanged; row 1's listed quads (all 7) zeroed.
    expect([...p.index.subarray(0, rowStart)]).toEqual(before.slice(0, rowStart));
    expect([...p.index.subarray(rowStart)]).toEqual(Array(42).fill(0));
    t.m.shown(0, 0);
    t.around(0, 0);
    t.m.staged(p);
    expect([...p.index.subarray(rowStart)]).toEqual(Array(42).fill(0));
    t.m.shown(0, 0);
    const ws = t.step();
    expect(ws).toHaveLength(1);
    expect(ws[0]!).toEqual({ cx: 0, cz: 0, row: 1, quads: [0, 1], originals: before.slice(rowStart, rowStart + 12) });
  });

  test('a late payload, staged 3 s after its set\'s T0, has every quad due at 3 s written at shown and none of the others', () => {
    const t = harness();
    t.m.setLive(true);
    springAt(t, 0, 0, 20);
    t.step();
    for (let i = 0; i < 12; i++) t.step();
    expect(t.m.clockS).toBe(3.25);
    const before = t.writes.length;
    // Column (0, 1) lists 20 hops of the spring at (0, 0) (its offset 1): at 3 s the hop is 12.
    t.put(payload(0, 1, [fallRow(20)], fall(offsetOf(0, 1, 0, 0), 20)));
    const ws = t.writes.slice(before);
    expect(hiddenIn(ws)).toEqual([]);
    expect(shownIn(ws)).toEqual(fallAt(12, 20));
  });

  test('the walks: each 4 Hz water step writes exactly the quads whose key came (2 shows + 1 cap hidden, P29), runs of adjacent quads as one call; lava at 0.67 Hz', () => {
    const t = harness();
    t.m.setLive(true);
    springAt(t, 0, 0);
    const first = t.step();
    expect(first).toEqual([{ cx: 0, cz: 0, row: 0, quads: [0, 1], originals: expect.any(Array) as unknown as number[] }]);
    for (let h = 1; h < 10; h++) {
      const ws = t.step();
      expect(shownIn(ws), `hop ${h}`).toEqual(h < 9 ? [2 * h, 2 * h + 1] : [18]);
      expect(hiddenIn(ws), `hop ${h}`).toEqual([2 * h - 1]);
      expect(t.m.writesThisFrame).toBe(h < 9 ? 3 : 2);
      expect(t.shownQuads(0, 0)).toEqual(fallAt(h, 10));
    }
    const lava = harness();
    lava.m.setLive(true);
    springAt(lava, 0, 0, 10, LAVA);
    expect(shownIn(lava.step())).toEqual([0, 1]);
    // 1.5 s per hop: six frames of 0.25 s, the sixth writing hop 1.
    for (let i = 0; i < 5; i++) expect(lava.step()).toEqual([]);
    const ws = lava.step();
    expect([shownIn(ws), hiddenIn(ws)]).toEqual([[2, 3], [1]]);
  });

  test('the clock (Review Focus 1): step(0.25) after a 30 s gap advances 0.25 s; at hop 200 of 400 it writes only hop 201\'s quads, writesThisFrame min(their count, 512)', () => {
    const t = harness();
    t.m.setLive(true);
    springAt(t, 0, 0, 400);
    t.step();
    for (let i = 0; i < 200; i++) t.step();
    expect(t.shownQuads(0, 0)).toEqual(fallAt(200, 400));
    const clock = t.m.clockS;
    const ws = t.step(0.25);
    expect(t.m.clockS - clock).toBe(0.25);
    expect([shownIn(ws), hiddenIn(ws)]).toEqual([[402, 403], [401]]);
    expect(t.m.writesThisFrame).toBe(Math.min(3, WALK_CAP));

    // Hop 201 listing 703 quads (its side and cap shown, hop 200's cap hidden, and 700 more of a second row shown): 512
    // written (row 0's 3, then 509 of row 1's, each quad's six indices in one write), the 191 left the next frame after
    // hop 202's 3.
    const w = harness();
    w.m.setLive(true);
    const extra = Array.from({ length: 700 }, (_, quad) => ({ row: 1, quad, show: keyOf(SELF, 201), hide: REVEAL_NEVER }));
    w.put(payload(0, 0, [fallRow(400), { sy: 6, pass: WATER, quads: 700 }], [...fall(SELF, 400), ...extra]));
    w.around(0, 0);
    w.step();
    for (let i = 0; i < 200; i++) w.step();
    const wide = w.step(0.25);
    expect([w.m.writesThisFrame, quadsIn(wide)]).toEqual([Math.min(703, WALK_CAP), WALK_CAP]);
    for (const x of wide) expect(x.originals === null || x.originals.length === 6 * x.quads.length).toBe(true);
    const row0 = wide.filter((x) => x.row === 0);
    expect([shownIn(row0), hiddenIn(row0)]).toEqual([[402, 403], [401]]);
    expect(w.shownQuads(0, 0, 1)).toEqual(upTo(509));
    const next = w.step(0.25);
    expect([w.m.writesThisFrame, quadsIn(next)]).toEqual([194, 194]);
    expect(next[0]!.row).toBe(0);
    expect(w.shownQuads(0, 0)).toEqual(fallAt(202, 400));
    expect(w.shownQuads(0, 0, 1)).toEqual(upTo(700));
  });

  test('unlinked adjacent flows at different start times: a cap shown by A\'s key and hidden by B\'s is drawn exactly while A has arrived and B has not, B starting 2 s before or 2 s after A', () => {
    // The cap at (0, 0) row 0 quad 0: show A's hop 4, hide B's hop 4 (A the spring column (0, 0), B (1, 0)).
    const run = (bFirst: boolean): boolean[] => {
      const t = harness();
      t.m.setLive(true);
      t.put(payload(0, 0, [{ sy: 5, pass: WATER, quads: 1 }], [{ row: 0, quad: 0, show: keyOf(SELF, 4), hide: keyOf(offsetOf(0, 0, 1, 0), 4) }]));
      // Whichever 3 × 3 is completed first starts first: A needs x −1, B needs x 2.
      t.around(0, 0, (x) => x === -1);
      t.around(1, 0, (x) => x === 2);
      const seen: boolean[] = [];
      for (let i = 0; i < 40; i++) {
        if (i === 0) bFirst ? t.around(1, 0) : t.around(0, 0);
        if (i === 8) bFirst ? t.around(0, 0) : t.around(1, 0);
        t.step();
        seen.push(t.shownQuads(0, 0).includes(0));
      }
      return seen;
    };
    // B at frame 0 and A at frame 8: A arrives (hop 4) at frame 12, B at frame 4: never drawn.
    expect(run(true).some((v) => v)).toBe(false);
    // A at frame 0 (hop 4 at frame 4), B at frame 8 (hop 4 at frame 12): drawn on frames 4 … 11.
    expect(run(false).flatMap((v, i) => (v ? [i] : []))).toEqual([4, 5, 6, 7, 8, 9, 10, 11]);
  });

  test('a row listing two offsets\' flows: each offset\'s show and cap-hide walks start at its own entries, so every step writes exactly the newly due quads of both, whichever starts first', () => {
    // Row 0 of column (0, 0): A's fall (spring (0, 0), offset 4) at quads 0 … 10, B's (spring (1, 0), offset 5) at
    // quads 11 … 21, 6 hops each. Sorted by show key, B's entries follow A's; by hide key, B's caps follow A's.
    const hops = 6;
    const span = 2 * hops - 1;
    const B = offsetOf(0, 0, 1, 0);
    const run = (bFirst: boolean): void => {
      const t = harness();
      t.m.setLive(true);
      const listed = [...fall(SELF, hops), ...fall(B, hops).map((l) => ({ ...l, quad: l.quad + span }))];
      t.put(payload(0, 0, [{ sy: 5, pass: WATER, quads: 2 * span }], listed));
      // Whichever 3 × 3 is completed first starts first: A needs x −1, B needs x 2.
      t.around(0, 0, (x) => x === -1);
      t.around(1, 0, (x) => x === 2);
      const startA = bFirst ? 3 : 0;
      const startB = bFirst ? 0 : 3;
      const drawnAt = (i: number): number[] => {
        const out: number[] = [];
        if (i >= startA) out.push(...fallAt(Math.min(i - startA, hops - 1), hops));
        if (i >= startB) out.push(...fallAt(Math.min(i - startB, hops - 1), hops).map((q) => q + span));
        return out.sort((a, b) => a - b);
      };
      let prev: number[] = [];
      for (let i = 0; i < 12; i++) {
        if (i === 0) bFirst ? t.around(1, 0) : t.around(0, 0);
        if (i === 3) bFirst ? t.around(0, 0) : t.around(1, 0);
        const ws = t.step();
        const now = drawnAt(i);
        const label = `${bFirst ? 'B' : 'A'} first, frame ${i}`;
        expect(shownIn(ws), label).toEqual(now.filter((q) => !prev.includes(q)));
        expect(hiddenIn(ws), label).toEqual(prev.filter((q) => !now.includes(q)));
        expect(t.shownQuads(0, 0), label).toEqual(now);
        prev = now;
      }
    };
    run(false);
    run(true);
  });
});

describe('the reveal manager: the walks\' 512 quads a frame (lever 30b, SP7b spec §11; rulings R31)', () => {
  test('two columns of 600 quads due at one hop: the nearer column\'s 512 first; the camera moved, the now-nearer column\'s; then the 88 left of each, nearest first; nothing written twice or lost', () => {
    const t = harness({ sim: 8 });
    t.m.setLive(true);
    wideAt(t, 1, 0, 600);
    wideAt(t, 5, 0, 600);
    const first = t.step();
    expect([t.m.writesThisFrame, quadsIn(first)]).toEqual([WALK_CAP, WALK_CAP]);
    expect(first.every((w) => w.cx === 1)).toBe(true);
    expect(t.shownQuads(1, 0)).toEqual(upTo(512));
    // Two sets revealing, and the walks behind.
    expect(t.m.active).toBe(3);
    t.cam.cx = 6;
    const second = t.step();
    expect([t.m.writesThisFrame, quadsIn(second)]).toEqual([WALK_CAP, WALK_CAP]);
    expect(second.every((w) => w.cx === 5)).toBe(true);
    const third = t.step();
    expect([t.m.writesThisFrame, quadsIn(third)]).toEqual([176, 176]);
    const firstFar = third.findIndex((w) => w.cx === 1);
    expect(firstFar).toBeGreaterThan(0);
    expect(third.slice(0, firstFar).every((w) => w.cx === 5)).toBe(true);
    expect(quadsIn(third.filter((w) => w.cx === 1))).toBe(88);
    const keys = [...first, ...second, ...third].flatMap((w) => w.quads.map((q) => `${w.cx},${q}`));
    expect(new Set(keys).size).toBe(1200);
    for (const x of [1, 5]) expect(t.shownQuads(x, 0), `${x}`).toEqual(upTo(600));
    expect(t.step()).toEqual([]);
  });

  test('a set done while its walks are behind (2,001 quads at hop 0): they carry on at 512 a frame past done and the static remesh, and active stays above 0 until the last write', () => {
    const t = harness();
    t.m.setLive(true);
    wideAt(t, 0, 0, 2001);
    t.step();
    expect([t.m.writesThisFrame, t.m.active]).toEqual([WALK_CAP, 2]);
    t.step();
    expect([t.m.writesThisFrame, t.m.active]).toEqual([WALK_CAP, 2]);
    // Done at the third frame (T0 + one step passed): no longer revealing, its remesh issued, its walks still behind.
    t.step();
    expect([t.m.writesThisFrame, t.env.remeshes, t.m.remeshesQueued, t.m.active]).toEqual([WALK_CAP, ['0,0'], 0, 1]);
    t.step();
    expect([t.m.writesThisFrame, t.m.active]).toEqual([465, 0]);
    expect(t.shownQuads(0, 0)).toEqual(upTo(2001));
    expect(t.step()).toEqual([]);
  });
});

describe('the reveal manager: linked sets (also pinned, Review Focus preamble; SP7b spec §5.1-§5.2)', () => {
  // The camera at column (−2, 0), sim 2: A (0, 0) at distance 2 is inside the disc, B (1, 0) at 3 is not.
  const linked = () => {
    const t = harness({ sim: 2 });
    t.cam.cx = -2;
    t.m.setLive(true);
    t.put(payload(0, 0, [fallRow(10)], fall(SELF, 10), [[SELF, offsetOf(0, 0, 1, 0)]]));
    t.put(payload(1, 0, [fallRow(10)], fall(SELF, 10)));
    return t;
  };

  test('{A, B} linked by a payload\'s revealLinks, A inside the disc and B outside: both start in the same frame once both 3 × 3s are shown, neither while B\'s misses a column', () => {
    const t = linked();
    t.around(0, 0);
    t.around(1, 0, (x, z) => x === 2 && z === 1);
    for (let i = 0; i < 4; i++) expect(t.step()).toEqual([]);
    t.around(1, 0);
    const ws = t.step();
    expect(ws.map((w) => [w.cx, w.cz, shownIn([w])])).toEqual([[0, 0, [0, 1]], [1, 0, [0, 1]]].sort());
    for (let h = 1; h < 10; h++) {
      const next = t.step();
      expect(next.filter((w) => w.cx === 0).flatMap((w) => w.quads).sort()).toEqual(next.filter((w) => w.cx === 1).flatMap((w) => w.quads).sort());
    }
    expect(t.m.revealDone(0, 0)).toBe(0);
  });

  test('a third spring column C linked after the set started joins at the set\'s T0, its quads due at once written in that frame', () => {
    const t = linked();
    t.around(0, 0);
    t.around(1, 0);
    // C (1, 1), outside the disc, with its own fall in its column: unseen.
    t.put(payload(1, 1, [fallRow(20)], fall(SELF, 20)));
    t.around(1, 1);
    t.step();
    for (let i = 0; i < 8; i++) t.step();
    expect(t.shownQuads(1, 1)).toEqual([]);
    // Column (0, 1) is restaged with a table linking A (its offset 1) and C (its offset 5): C joins A's set at hop 8.
    t.put(payload(0, 1, [], [], [[offsetOf(0, 1, 0, 0), offsetOf(0, 1, 1, 1)]], [offsetOf(0, 1, 0, 0)]));
    const ws = t.step();
    expect(shownIn(ws.filter((w) => w.cx === 1 && w.cz === 1))).toEqual(fallAt(9, 20));
    expect(hiddenIn(ws.filter((w) => w.cx === 1 && w.cz === 1))).toEqual([]);
    expect(t.shownQuads(0, 0)).toEqual(fallAt(9, 10));
  });

  test('two started sets that become linked take the earlier T0: the later one\'s parts already due appear at once', () => {
    const t = harness();
    t.m.setLive(true);
    springAt(t, 0, 0, 20);
    // D (2, 0) waits for its 3 × 3 (x 3) until 2 s later.
    t.put(payload(2, 0, [fallRow(20)], fall(SELF, 20)));
    t.around(2, 0, (x) => x === 3);
    t.step();
    for (let i = 0; i < 8; i++) t.step();
    t.around(2, 0);
    t.step();
    for (let i = 0; i < 2; i++) t.step();
    expect(t.shownQuads(0, 0)).toEqual(fallAt(11, 20));
    expect(t.shownQuads(2, 0)).toEqual(fallAt(2, 20));
    // Column (1, 0) restaged with a table linking A (its offset 3) and D (its offset 5).
    t.put(payload(1, 0, [], [], [[offsetOf(1, 0, 0, 0), offsetOf(1, 0, 2, 0)]], [offsetOf(1, 0, 2, 0)]));
    const ws = t.step();
    expect(t.shownQuads(2, 0)).toEqual(fallAt(12, 20));
    expect(t.shownQuads(0, 0)).toEqual(fallAt(12, 20));
    // D jumps from hop 2 to 12: sides 3 … 12 and cap 12 shown, cap 2 hidden.
    expect(shownIn(ws.filter((w) => w.cx === 2))).toEqual([...Array.from({ length: 10 }, (_, k) => 6 + 2 * k), 25].sort((a, b) => a - b));
    expect(hiddenIn(ws.filter((w) => w.cx === 2))).toEqual([5]);
  });
});

describe('the reveal manager: a done set linked late (SP7b spec §5.2; rulings P35)', () => {
  test('a done set linked to an unseen one plays from the done set\'s T0: the newcomer\'s quads already due show at once, and the merged set is not done until its last arrival', () => {
    const t = harness();
    t.m.setLive(true);
    springAt(t, 0, 0, 4);
    // B (1, 1), outside the 3 × 3 rule's reach until its column (2, 2) shows: unseen.
    t.put(payload(1, 1, [fallRow(30)], fall(SELF, 30)));
    t.around(1, 1, (x, z) => x === 2 && z === 2);
    t.step();
    for (let i = 0; i < 15; i++) t.step();
    expect(t.m.revealDone(0, 0)).toBe(1 << SELF);
    expect(t.shownQuads(1, 1)).toEqual([]);
    // Column (0, 1) restaged with a table linking A (its offset 1) and B (its offset 5): B joins at A's T0, hop 16.
    t.put(payload(0, 1, [], [], [[offsetOf(0, 1, 0, 0), offsetOf(0, 1, 1, 1)]], [offsetOf(0, 1, 1, 1)]));
    expect(t.m.revealDone(0, 0) & (1 << SELF)).toBe(0);
    const ws = t.step();
    expect(shownIn(ws.filter((w) => w.cx === 1))).toEqual(fallAt(16, 30));
    expect(t.m.active).toBe(1);
    // Hop 29 at 7.5 s from A's T0: done once the clock passes T0 + 7.75 s, 15 frames on.
    for (let i = 0; i < 14; i++) t.step();
    expect(t.m.revealDone(1, 1)).toBe(0);
    t.step();
    // The merged set is done as a whole: B and A (offset 0 from (1, 1)).
    expect(t.m.revealDone(1, 1)).toBe((1 << SELF) | (1 << offsetOf(1, 1, 0, 0)));
    expect(t.shownQuads(0, 0)).toEqual([0, 2, 4, 6]);
  });
});

describe('the reveal manager: payloads that list nothing', () => {
  test('a payload without reveal arrays (a cast fake) or with empty ones lists nothing: staged and shown write nothing and change no index', () => {
    const t = harness();
    t.m.setLive(true);
    const bare = fakePayload(0, 0, [{ sy: 4, pass: WATER, quads: 2 }]);
    const { reveal: _r, revealOrder: _o, revealVoxels: _v, revealMax: _m, revealLinks: _l, ...cast } = bare;
    const index = [...bare.index];
    t.put(cast as unknown as ColumnMeshPayload);
    t.put(fakePayload(1, 0, [{ sy: 4, pass: WATER, quads: 2 }]));
    t.around(0, 0);
    for (let i = 0; i < 4; i++) expect(t.step()).toEqual([]);
    expect([...bare.index]).toEqual(index);
    expect([t.m.active, t.m.revealDone(0, 0)]).toEqual([0, 0]);
  });
});

describe('the reveal manager: done and the static remesh (SP7b spec §4.5, §5.1; rulings P28)', () => {
  /** The spring column (0, 0)'s 10-hop fall listed in its own column and in (0, 1) and (1, 0). */
  const three = () => {
    const t = harness();
    t.m.setLive(true);
    springAt(t, 0, 0);
    t.put(payload(0, 1, [fallRow(10)], fall(offsetOf(0, 1, 0, 0), 10)));
    t.put(payload(1, 0, [fallRow(10)], fall(offsetOf(1, 0, 0, 0), 10)));
    return t;
  };

  test('after maxArrivalS + 0.25 s the set is done, its rows written final once, and its listing columns are passed to remesh one per frame (3 columns → 3 frames), never twice; revealDone then has its bit; active 0 → > 0 → 0', () => {
    const t = three();
    expect(t.m.active).toBe(0);
    t.step();
    expect(t.m.active).toBe(1);
    // The largest arrival is hop 9 (2.25 s): done once the clock passes T0 + 2.5 s (strictly), at the 11th frame after
    // T0's; the walk wrote hop 9 (the final state) at the 9th.
    for (let i = 0; i < 10; i++) t.step();
    expect(t.m.revealDone(0, 0)).toBe(0);
    expect(t.env.remeshes).toEqual([]);
    expect(t.m.active).toBe(1);
    const final = t.step();
    expect(t.m.revealDone(0, 0)).toBe(1 << SELF);
    expect(t.m.revealDone(0, 1)).toBe(1 << offsetOf(0, 1, 0, 0));
    expect(t.m.revealDone(1, 1)).toBe(1 << offsetOf(1, 1, 0, 0));
    expect(final).toEqual([]);
    const fullFall = Array.from({ length: 10 }, (_, k) => 2 * k);
    for (const [x, z] of [[0, 0], [0, 1], [1, 0]] as const) expect(t.shownQuads(x, z), `${x},${z}`).toEqual(fullFall);
    expect(t.env.remeshes).toHaveLength(1);
    expect(t.m.active).toBe(2);
    expect(t.step()).toEqual([]);
    expect(t.env.remeshes).toHaveLength(2);
    expect(t.step()).toEqual([]);
    expect(t.env.remeshes).toHaveLength(3);
    expect(t.m.active).toBe(0);
    for (let i = 0; i < 10; i++) expect(t.step()).toEqual([]);
    expect(t.env.remeshes.sort()).toEqual(['0,0', '0,1', '1,0']);
    expect(t.m.remeshesQueued).toBe(0);
  });

  test('a payload of a listing column meshed before done, staged and shown after it, is written final and remesh is called once more for that column', () => {
    const t = three();
    for (let i = 0; i < 14; i++) t.step();
    expect(t.env.remeshes).toHaveLength(3);
    const before = t.writes.length;
    t.put(payload(0, 1, [fallRow(10)], fall(offsetOf(0, 1, 0, 0), 10)));
    expect(shownIn(t.writes.slice(before))).toEqual(Array.from({ length: 10 }, (_, k) => 2 * k));
    expect(hiddenIn(t.writes.slice(before))).toEqual([]);
    expect(t.m.active).toBe(1);
    t.step();
    expect(t.env.remeshes).toEqual(expect.arrayContaining(['0,1']));
    expect(t.env.remeshes.filter((k) => k === '0,1')).toHaveLength(2);
    // The static payload lists nothing of the done set: no further remesh.
    t.put(payload(0, 1, [fallRow(10)], []));
    for (let i = 0; i < 4; i++) t.step();
    expect(t.env.remeshes).toHaveLength(4);
    expect(t.m.active).toBe(0);
  });

  test('a remesh that returns false drops its column (not retried) and active falls to 0', () => {
    const t = three();
    t.env.remeshOk = false;
    for (let i = 0; i < 12; i++) t.step();
    expect(t.env.remeshes).toHaveLength(1);
    expect(t.m.active).toBe(2);
    t.step();
    t.step();
    expect(t.m.active).toBe(0);
    for (let i = 0; i < 6; i++) t.step();
    expect(t.env.remeshes).toHaveLength(3);
  });

  test('freed and re-entered (also pinned, Review Focus preamble): removed on every listing column, then staged + shown 20 s later, written at hop ⌊(20 + elapsed)·4⌋, never restarted; a done set\'s re-staged payload is written final', () => {
    const t = harness();
    t.m.setLive(true);
    springAt(t, 0, 0, 200);
    t.step();
    for (let i = 0; i < 8; i++) t.step();
    expect(t.shownQuads(0, 0)).toEqual(fallAt(8, 200));
    t.m.removed(0, 0);
    for (let i = 0; i < 80; i++) expect(t.step()).toEqual([]);
    const before = t.writes.length;
    t.put(payload(0, 0, [fallRow(200)], fall(SELF, 200)));
    expect(shownIn(t.writes.slice(before))).toEqual(fallAt(Math.floor((20 + 2) * 4), 200));
    // Done after hop 199 + one step; then freed and re-entered: written final.
    for (let i = 0; i < 120; i++) t.step();
    expect(t.m.revealDone(0, 0)).toBe(1 << SELF);
    t.m.removed(0, 0);
    t.step();
    const again = t.writes.length;
    t.put(payload(0, 0, [fallRow(200)], fall(SELF, 200)));
    expect(shownIn(t.writes.slice(again))).toEqual(Array.from({ length: 200 }, (_, k) => 2 * k));
    expect(hiddenIn(t.writes.slice(again))).toEqual([]);
  });
});

describe('the reveal manager: seen (SP7b spec §5.3-§5.5, D5, D7)', () => {
  /** The side quads of a fall of `hops` hops: its final state (every side shown, every cap hidden). */
  const sides = (hops: number): number[] => Array.from({ length: hops }, (_, k) => 2 * k);
  /** 40 spring columns 7 to 14 chunks from (0, 0), 3 apart. */
  const forty = (): Array<[number, number]> => {
    const out: Array<[number, number]> = [];
    for (let z = -15; z <= 15 && out.length < 40; z += 3) {
      for (let x = -15; x <= 15 && out.length < 40; x += 3) {
        const d = Math.hypot(x, z);
        if (d > 7 && d < 14) out.push([x, z]);
      }
    }
    return out;
  };

  test('openDisc after 40 staged payloads (an opened world at the lift): every set they reference is done and written final, and none starts later; a payload staged afterwards of a set it marked is written final', () => {
    const t = harness({ rd: 16 });
    const springs = forty();
    expect(springs).toHaveLength(40);
    for (const [x, z] of springs) springAt(t, x, z);
    expect(t.writes).toEqual([]);
    t.m.openDisc();
    for (const [x, z] of springs) expect(t.m.revealDone(x, z) & (1 << SELF), `${x},${z}`).not.toBe(0);
    // Written final at the next frame (400 quads, under the 512 cap): every side shown, no cap.
    const ws = t.step();
    expect(quadsIn(ws)).toBe(400);
    expect(hiddenIn(ws)).toEqual([]);
    for (const [x, z] of springs) expect(t.shownQuads(x, z), `${x},${z}`).toEqual(sides(10));
    // Live: nothing starts or is written again; the listing columns are remeshed static, all asked for in the step above.
    t.m.setLive(true);
    for (let i = 0; i < 45; i++) expect(t.step()).toEqual([]);
    expect(t.m.active).toBe(0);
    expect(t.env.remeshes).toHaveLength(40);
    // A column beside the first spring listing that spring's fall, staged after the lift: written final at shown.
    const [x0, z0] = springs[0]!;
    const before = t.writes.length;
    t.put(payload(x0, z0 + 1, [fallRow(10)], fall(offsetOf(x0, z0 + 1, x0, z0), 10)));
    expect(shownIn(t.writes.slice(before))).toEqual(sides(10));
    expect(hiddenIn(t.writes.slice(before))).toEqual([]);
  });

  test('openDisc is over in one frame, however many falls it finishes: 1,200 quads of 40 columns (over the 512 cap) written final and every static remesh asked for, so nothing is active when the loading screen is gone; the next edit is capped again, its remeshes one per frame', () => {
    const t = harness({ rd: 16 });
    const springs = forty();
    for (const [x, z] of springs) springAt(t, x, z, 30);
    t.m.openDisc();
    t.m.setLive(true);
    const ws = t.step();
    expect(quadsIn(ws)).toBe(1200);
    expect(hiddenIn(ws)).toEqual([]);
    for (const [x, z] of springs) expect(t.shownQuads(x, z), `${x},${z}`).toEqual(sides(30));
    expect(new Set(t.env.remeshes).size).toBe(40);
    expect(t.env.remeshes).toHaveLength(40);
    expect(t.m.active).toBe(0);
    for (let i = 0; i < 5; i++) expect(t.step()).toEqual([]);
    expect(t.env.remeshes).toHaveLength(40);
    // Two unseen falls of 600 quads finished by an edit: 512 written and one column asked for in the frame after it.
    const u = harness({ rd: 16 });
    u.m.openDisc();
    u.step();
    wideAt(u, 9, 0, 600);
    wideAt(u, 0, 9, 600);
    u.m.markEdited([colKey(9, 0), colKey(0, 9)]);
    expect(quadsIn(u.step())).toBe(WALK_CAP);
    expect(u.env.remeshes).toHaveLength(1);
  });

  test('a set made done by openDisc, linked later by a payload\'s revealLinks to an unseen set, stays shown (never re-hidden) and the merged set is done at the next step (rulings P35)', () => {
    const t = harness();
    springAt(t, 0, 0, 4);
    t.m.openDisc();
    t.m.setLive(true);
    t.step();
    expect(t.shownQuads(0, 0)).toEqual(sides(4));
    // B (1, 1), unseen: its 3 × 3 misses column (2, 2).
    t.put(payload(1, 1, [fallRow(30)], fall(SELF, 30)));
    t.around(1, 1, (x, z) => x === 2 && z === 2);
    for (let i = 0; i < 4; i++) t.step();
    expect(t.shownQuads(1, 1)).toEqual([]);
    const before = t.writes.length;
    // Column (0, 1) restaged with a table linking A (its offset 1) and B (its offset 5).
    t.put(payload(0, 1, [], [], [[offsetOf(0, 1, 0, 0), offsetOf(0, 1, 1, 1)]], [offsetOf(0, 1, 1, 1)]));
    t.step();
    const ws = t.writes.slice(before);
    expect(hiddenIn(ws.filter((w) => w.cx === 0 && w.cz === 0))).toEqual([]);
    expect(t.shownQuads(0, 0)).toEqual(sides(4));
    expect(t.m.revealDone(1, 1)).toBe((1 << SELF) | (1 << offsetOf(1, 1, 0, 0)));
    expect(t.shownQuads(1, 1)).toEqual(sides(30));
    expect(hiddenIn(ws)).toEqual([]);
    // Never re-hidden afterwards.
    for (let i = 0; i < 8; i++) expect(hiddenIn(t.step())).toEqual([]);
    expect(t.shownQuads(0, 0)).toEqual(sides(4));
  });

  test('setEdited: a staged payload of a column the test accepts (E) sets every spring column it references done at its staged, written final at shown; a column the test rejects reveals as before', () => {
    const t = harness();
    t.m.setEdited((cx, cz) => cx === 0 && cz === 1);
    t.m.setLive(true);
    // E (0, 1) lists the fall of the spring column (0, 0) (its offset 1) and holds a voxel of (1, 1)'s (its offset 5).
    const e = payload(0, 1, [fallRow(10)], fall(offsetOf(0, 1, 0, 0), 10), [], [offsetOf(0, 1, 1, 1)]);
    t.m.staged(e);
    expect(t.m.revealDone(0, 1)).toBe((1 << offsetOf(0, 1, 0, 0)) | (1 << offsetOf(0, 1, 1, 1)));
    const before = t.writes.length;
    t.m.shown(0, 1);
    expect(shownIn(t.writes.slice(before))).toEqual(sides(10));
    expect(hiddenIn(t.writes.slice(before))).toEqual([]);
    // (0, 0)'s own column, staged afterwards (the test rejects it): written final too, its set being done.
    const own = t.writes.length;
    t.put(payload(0, 0, [fallRow(10)], fall(SELF, 10)));
    expect(shownIn(t.writes.slice(own))).toEqual(sides(10));
    // A spring column whose payloads the test rejects starts as before at its first ready frame.
    springAt(t, 3, 0);
    t.step();
    expect(t.shownQuads(3, 0)).toEqual([0, 1]);
    expect(t.m.revealDone(3, 0) & (1 << SELF)).toBe(0);
  });

  test('a new world (no openDisc): the spawn\'s sets, staged before the lift, start together at the first live frame', () => {
    const t = harness();
    const spawn: Array<[number, number]> = [[0, 0], [3, 0], [0, 3], [-3, -3]];
    for (const [x, z] of spawn) springAt(t, x, z);
    expect(t.step()).toEqual([]);
    t.m.setLive(true);
    const ws = t.step();
    expect(ws.map((w) => `${w.cx},${w.cz}`).sort()).toEqual(spawn.map(([x, z]) => `${x},${z}`).sort());
    for (const w of ws) expect([w.quads, w.originals !== null]).toEqual([[0, 1], true]);
    expect(t.m.active).toBe(4);
  });

  test('clear (a terrain Apply): the map, the sets and every row\'s state dropped; a payload staged afterwards at the same spring column starts as unseen at a new T0, its old neighbours not counted as shown', () => {
    const t = harness();
    t.m.setLive(true);
    springAt(t, 0, 0, 4);
    for (let i = 0; i < 8; i++) t.step();
    expect(t.m.revealDone(0, 0)).toBe(1 << SELF);
    springAt(t, 3, 0, 20);
    t.step();
    expect(t.m.active).toBeGreaterThan(0);
    t.m.clear();
    expect([t.m.revealDone(0, 0), t.m.revealDone(3, 0), t.m.active, t.m.remeshesQueued]).toEqual([0, 0, 0, 0]);
    // The revealing (3, 0) is not walked on, and nothing is remeshed.
    const remeshes = t.env.remeshes.length;
    for (let i = 0; i < 4; i++) expect(t.step()).toEqual([]);
    // The new world's (0, 0): unseen at shown (nothing written), not started while its 3 × 3 is only the old world's.
    const before = t.writes.length;
    t.put(payload(0, 0, [fallRow(4)], fall(SELF, 4)));
    expect(t.writes.slice(before)).toEqual([]);
    for (let i = 0; i < 4; i++) expect(t.step()).toEqual([]);
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (dx === 0 && dz === 0) continue;
        t.m.staged(fakePayload(dx, dz, []));
        t.m.shown(dx, dz);
      }
    }
    const clock = t.m.clockS;
    expect(shownIn(t.step())).toEqual([0, 1]);
    // A new T0 (this frame's clock): hop 1 at the next frame, done 4 frames on, remeshed then.
    expect([shownIn(t.step()), t.m.clockS - clock]).toEqual([[2, 3], 0.5]);
    for (let i = 0; i < 4; i++) t.step();
    expect(t.m.revealDone(0, 0)).toBe(1 << SELF);
    expect(t.env.remeshes.slice(remeshes)).toEqual(['0,0']);
  });

  test('markEdited on a column of a revealing set whose member M lies outside the MESH disc (Review Focus 5): the set is done, its listed quads written shown and caps hidden at most 512 per frame over successive frames, nearest columns first; M\'s payload staged later is written final and revealDone(M) has M\'s bit', () => {
    // RD 3 from column (0, 0): A (3, 0) is inside the MESH disc (9 ≤ 12.25), M (4, 0) outside (16).
    const t = harness({ rd: 3 });
    t.m.setLive(true);
    const M = offsetOf(3, 0, 4, 0);
    t.put(payload(3, 0, [fallRow(400)], fall(SELF, 400), [[SELF, M]]));
    t.put(payload(2, 0, [fallRow(400)], fall(offsetOf(2, 0, 3, 0), 400)));
    for (const [x, z] of [[2, -1], [2, 1], [3, -1], [3, 1]] as const) t.put(fakePayload(x, z, []));
    t.step();
    for (let i = 0; i < 3; i++) t.step();
    expect(t.shownQuads(2, 0)).toEqual(fallAt(3, 400));
    expect(t.shownQuads(3, 0)).toEqual(fallAt(3, 400));
    t.m.markEdited([colKey(2, 0)]);
    expect(t.m.revealDone(3, 0)).toBe((1 << SELF) | (1 << M));
    expect(t.m.revealDone(4, 0) & (1 << SELF)).not.toBe(0);
    // 397 quads to write in each column (sides 4 … 399 shown, cap 3 hidden): (2, 0), the nearer, first.
    const first = t.step();
    expect(t.m.writesThisFrame).toBe(512);
    expect(quadsIn(first)).toBe(512);
    const firstFar = first.findIndex((w) => w.cx === 3);
    expect(first.slice(0, firstFar).every((w) => w.cx === 2)).toBe(true);
    expect(quadsIn(first.filter((w) => w.cx === 2))).toBe(397);
    expect(quadsIn(first.filter((w) => w.cx === 3))).toBe(115);
    const second = t.step();
    expect([t.m.writesThisFrame, quadsIn(second)]).toEqual([282, 282]);
    expect(second.every((w) => w.cx === 3)).toBe(true);
    expect(t.step()).toEqual([]);
    for (const x of [2, 3]) expect(t.shownQuads(x, 0), `${x}`).toEqual(sides(400));
    expect(hiddenIn([...first, ...second])).toEqual([7, 7]);
    // M's own column, meshed late: written final at shown.
    const before = t.writes.length;
    t.put(payload(4, 0, [fallRow(400)], fall(SELF, 400)));
    expect(shownIn(t.writes.slice(before))).toEqual(sides(400));
    expect(hiddenIn(t.writes.slice(before))).toEqual([]);
    expect(t.m.revealDone(4, 0) & (1 << SELF)).not.toBe(0);
    for (let i = 0; i < 4; i++) t.step();
    expect([...t.env.remeshes].sort()).toEqual(['2,0', '3,0', '4,0']);
  });

  test('active counts the pending finishing writes (rulings R19 item (b)): after markEdited it stays above 0 until the last capped write, also once the static remesh is issued', () => {
    const t = harness();
    t.m.setLive(true);
    springAt(t, 0, 0, 700);
    t.step();
    expect(t.m.active).toBe(1);
    t.m.markEdited([colKey(0, 0)]);
    // The set done (no longer revealing): one static remesh queued, one column with writes pending.
    expect([t.m.active, t.m.remeshesQueued]).toEqual([2, 1]);
    t.step();
    // 700 to write (sides 1 … 699, cap 0): 512 now; the remesh issued.
    expect([t.m.writesThisFrame, t.env.remeshes.length, t.m.remeshesQueued, t.m.active]).toEqual([512, 1, 0, 1]);
    t.step();
    expect([t.m.writesThisFrame, t.m.active]).toEqual([188, 0]);
    expect(t.shownQuads(0, 0)).toEqual(sides(700));
  });

  test('a finishing sweep over a record whose revealing set\'s walk wrote this frame writes each quad once and counts it once (rulings R22)', () => {
    // Column (0, 0) lists Y's fall (spring (−1, 0), offset 3) at quads 0 … 8 and A's (spring (1, 0), offset 5) at 9 … 17;
    // the edit at (2, 0) finishes A (column (1, 0) references it) but not Y, whose walk writes hop 4 in the same frame.
    const t = harness();
    t.m.setLive(true);
    const hops = 5;
    const span = 2 * hops - 1;
    const Y = offsetOf(0, 0, -1, 0);
    const A = offsetOf(0, 0, 1, 0);
    const listed = [...fall(Y, hops), ...fall(A, hops).map((l) => ({ ...l, quad: l.quad + span }))];
    t.put(payload(0, 0, [{ sy: 5, pass: WATER, quads: 2 * span }], listed));
    t.put(payload(1, 0, [], [], [], [SELF]));
    for (const x of [-1, 0, 1, 2]) t.around(x, 0);
    t.step();
    for (let i = 0; i < 3; i++) t.step();
    expect(t.shownQuads(0, 0)).toEqual([...fallAt(3, hops), ...fallAt(3, hops).map((q) => q + span)].sort((a, b) => a - b));
    t.m.markEdited([colKey(2, 0)]);
    const ws = t.step();
    const keys = ws.flatMap((w) => w.quads.map((q) => `${w.cx},${w.cz},${w.row},${q}`));
    expect(new Set(keys).size).toBe(keys.length);
    // Y's hop 4 (side 8 shown, cap 7 hidden; no cap at the last hop) and A finished (side 17 shown, cap 16 hidden).
    expect([shownIn(ws), hiddenIn(ws)]).toEqual([[8, 17], [7, 16]]);
    expect(t.m.writesThisFrame).toBe(4);
  });

  test('a set done after the finishing sweep passed its quads (linked by a later payload to a set a pass finished, rulings P35) has them written by its walk before any remesh (Task 36 D1)', () => {
    // Column C (0, 0) lists B's fall (spring (−1, 0), offset 3) at quads 0 … 2 and E's (spring (1, 0), offset 5) at 3 … 5;
    // column (1, 0) lists E's. Not live: B stays unseen. The edit at (2, 0) finishes E; with a cap of 1 quad a frame C's
    // sweep passes B's hidden quads and stops after E's first.
    const t = harness({ cap: 1 });
    const B = offsetOf(0, 0, -1, 0);
    const E = offsetOf(0, 0, 1, 0);
    t.put(payload(0, 0, [{ sy: 5, pass: WATER, quads: 6 }], [...fall(B, 2), ...fall(E, 2).map((l) => ({ ...l, quad: l.quad + 3 }))]));
    t.put(payload(1, 0, [fallRow(2)], fall(SELF, 2)));
    t.m.markEdited([colKey(2, 0)]);
    t.step();
    expect(t.shownQuads(0, 0)).toEqual([3]);
    // Column (0, 1) staged with a table linking B (its offset 0) and E (its offset 2): the merged set has T0 −∞ and is
    // done at the next step, while C's sweep is still pending.
    t.put(payload(0, 1, [], [], [[offsetOf(0, 1, -1, 0), offsetOf(0, 1, 1, 0)]], [offsetOf(0, 1, -1, 0)]));
    for (let i = 0; i < 20; i++) t.step();
    expect(t.m.revealDone(0, 0)).toBe((1 << B) | (1 << E));
    // The harness swaps in no remesh: B's side quads 0 and 2 are drawn by the reveal's own writes, its cap hidden.
    expect(t.shownQuads(0, 0)).toEqual([0, 2, 3, 5]);
    expect(t.m.active).toBe(0);
  });

  test('a set done by its clock while the walks are behind, in a column whose finishing sweep passed its quads before they came, has them written by its walk (Task 36 D1)', () => {
    // A cap of 4 quads a frame. D (0, 0), the camera's column, lists W's 40 quads at hop 0 (its own spring): its walk
    // stays behind for 10 frames, so the walks reach no farther column meanwhile. C (1, 0) lists its own spring B's quad
    // 0 at hop 1 and E's (spring (2, 0), offset 5) quads 1 … 80 at hop 0; the edit at (4, 0) finishes E (column (3, 0)
    // lists it), so C's sweep, 4 a frame, passes B's quad before hop 1 and runs 20 frames, past B's done at frame 4.
    const t = harness({ cap: 4 });
    t.m.setLive(true);
    wideAt(t, 0, 0, 40);
    const E = offsetOf(1, 0, 2, 0);
    const listed = [
      { row: 0, quad: 0, show: keyOf(SELF, 1), hide: REVEAL_NEVER },
      ...Array.from({ length: 80 }, (_, k) => ({ row: 0, quad: 1 + k, show: keyOf(E, 0), hide: REVEAL_NEVER })),
    ];
    t.put(payload(1, 0, [{ sy: 5, pass: WATER, quads: 81 }], listed));
    t.around(1, 0);
    t.put(payload(3, 0, [fallRow(1)], fall(offsetOf(3, 0, 2, 0), 1)));
    t.m.markEdited([colKey(4, 0)]);
    t.step();
    // B started with W; the sweep passed B's quad 0 (hop 1 not come) and wrote E's quads 1 … 4.
    expect(t.shownQuads(1, 0)).toEqual([1, 2, 3, 4]);
    for (let i = 0; i < 30; i++) t.step();
    expect(t.m.revealDone(1, 0) & (1 << SELF)).not.toBe(0);
    expect(t.shownQuads(0, 0)).toEqual(upTo(40));
    expect(t.shownQuads(1, 0)).toEqual(upTo(81));
    expect(t.m.active).toBe(0);
  });

  test('a write the backend refuses takes nothing from the finishing writes\' 512 a frame (rulings R22)', () => {
    // The Review Focus 5 fixture: 397 quads to write in (2, 0) and in (3, 0); (2, 0), the nearer, is refused.
    const t = harness({ rd: 3 });
    t.m.setLive(true);
    const M = offsetOf(3, 0, 4, 0);
    t.put(payload(3, 0, [fallRow(400)], fall(SELF, 400), [[SELF, M]]));
    t.put(payload(2, 0, [fallRow(400)], fall(offsetOf(2, 0, 3, 0), 400)));
    for (const [x, z] of [[2, -1], [2, 1], [3, -1], [3, 1]] as const) t.put(fakePayload(x, z, []));
    t.step();
    for (let i = 0; i < 3; i++) t.step();
    t.m.markEdited([colKey(2, 0)]);
    t.env.refused.add('2,0');
    const ws = t.step();
    expect(ws.every((w) => w.cx === 3)).toBe(true);
    expect([t.m.writesThisFrame, quadsIn(ws)]).toEqual([397, 397]);
    expect(t.shownQuads(3, 0)).toEqual(Array.from({ length: 400 }, (_, k) => 2 * k));
  });

  test('a teleport (the camera 300 blocks away in one frame) changes no state: a revealing set walks on hop by hop, a done set stays done, and an unseen spring at the destination waits for its 3 × 3', () => {
    const t = harness();
    t.m.setLive(true);
    springAt(t, 0, 0, 4);
    for (let i = 0; i < 8; i++) t.step();
    springAt(t, 3, 0, 40);
    t.step();
    for (let i = 0; i < 3; i++) t.step();
    expect(t.shownQuads(3, 0)).toEqual(fallAt(3, 40));
    t.put(payload(19, 0, [fallRow(10)], fall(SELF, 10)));
    t.cam.cx = 19;
    const ws = t.step();
    expect(ws.every((w) => w.cx === 3 && w.cz === 0)).toBe(true);
    expect([shownIn(ws), hiddenIn(ws)]).toEqual([[8, 9], [7]]);
    expect(t.m.revealDone(0, 0)).toBe(1 << SELF);
    expect(t.shownQuads(19, 0)).toEqual([]);
    t.around(19, 0);
    expect(shownIn(t.step().filter((w) => w.cx === 19))).toEqual([0, 1]);
  });
});

describe('the reveal manager: what the player touches (SP7b spec §7, D8)', () => {
  const FALLING = packFluid(FLUID_WATER, 0, true);
  /** The column voxel index of world voxel (x, y, z). */
  const indexOf = (x: number, y: number, z: number): number => (y + 64) * 256 + (z & 15) * 16 + (x & 15);
  /** `p` with its `revealVoxels` the entries [x, y, z, hop, offset], sorted by index as K's table is. */
  const withVoxels = (p: ColumnMeshPayload, entries: ReadonlyArray<readonly [number, number, number, number, number]>): ColumnMeshPayload => ({
    ...p,
    revealVoxels: Uint32Array.from(entries.map(([x, y, z, hop, off]) => packRevealEntry(indexOf(x, y, z), hop, off)).sort((a, b) => (a & 0x1ffff) - (b & 0x1ffff))),
  });
  /** A falling column of the spring's own fall at (x, 70 … 89, z) of column (cx, cz), hop 89 − y, plus a hop-12 voxel at y 50. */
  const fallVoxels = (cx: number, cz: number): Array<[number, number, number, number, number]> => {
    const [x, z] = [16 * cx + 3, 16 * cz + 5];
    return [...Array.from({ length: 20 }, (_, i): [number, number, number, number, number] => [x, 70 + i, z, 19 - i, SELF]), [x, 50, z, 12, SELF]];
  };

  test('an unseen set\'s listed voxel reads NO_FLUID (also in a column at negative coordinates); an unlisted voxel and a voxel holding no fluid read the byte', () => {
    const t = harness();
    for (const [cx, cz] of [[0, 0], [-1, -2]] as const) {
      t.put(withVoxels(payload(cx, cz, [fallRow(20)], fall(SELF, 20)), fallVoxels(cx, cz)));
      t.around(cx, cz);
      const [x, z] = [16 * cx + 3, 16 * cz + 5];
      expect(t.m.revealDone(cx, cz) & (1 << SELF)).toBe(0);
      for (const y of [50, 70, 80, 89]) expect(t.m.fluidAt(x, y, z, FALLING), `${cx},${cz} y ${y}`).toBe(NO_FLUID);
      expect(t.m.fluidAt(x, 71, z, LAVA_SOURCE)).toBe(NO_FLUID);
      // Unlisted: the next x, and y 90 above the fall.
      expect(t.m.fluidAt(x + 1, 80, z, WATER_SOURCE)).toBe(WATER_SOURCE);
      expect(t.m.fluidAt(x, 90, z, WATER_SOURCE)).toBe(WATER_SOURCE);
      expect(t.m.fluidAt(x, 80, z, NO_FLUID)).toBe(NO_FLUID);
    }
  });

  test('a revealing set\'s voxel of hop 12 reads NO_FLUID before 3.0 s and the byte from 3.0 s (water, 5 ticks a hop); a lava byte there waits for 18 s (30 ticks a hop)', () => {
    const t = harness();
    t.m.setLive(true);
    // A 100-hop fall listed (25 s), so the set still reveals at 18 s.
    t.put(withVoxels(payload(0, 0, [fallRow(100)], fall(SELF, 100)), fallVoxels(0, 0)));
    t.around(0, 0);
    // T0 at this step's clock; then 11 steps: 2.75 s.
    t.step();
    for (let i = 0; i < 11; i++) t.step();
    expect(t.m.active).toBe(1);
    expect(t.m.fluidAt(3, 50, 5, FALLING)).toBe(NO_FLUID);
    // Hop 11 (y 78) has come, hop 12 (y 77) not.
    expect(t.m.fluidAt(3, 78, 5, FALLING)).toBe(FALLING);
    expect(t.m.fluidAt(3, 77, 5, FALLING)).toBe(NO_FLUID);
    t.step();
    expect(t.m.fluidAt(3, 50, 5, FALLING)).toBe(FALLING);
    expect(t.m.fluidAt(3, 77, 5, FALLING)).toBe(FALLING);
    expect(t.m.fluidAt(3, 50, 5, LAVA_SOURCE)).toBe(NO_FLUID);
    // 18 s from T0: 72 steps of 0.25 s in all.
    for (let i = 0; i < 59; i++) t.step();
    expect(t.m.fluidAt(3, 50, 5, LAVA_SOURCE)).toBe(NO_FLUID);
    t.step();
    expect(t.m.fluidAt(3, 50, 5, LAVA_SOURCE)).toBe(LAVA_SOURCE);
    expect(t.m.active).toBe(1);
  });

  test('a done set\'s voxel reads the byte: done by its walk, and done by openDisc while unseen', () => {
    const t = harness();
    t.m.setLive(true);
    t.put(withVoxels(payload(0, 0, [fallRow(20)], fall(SELF, 20)), fallVoxels(0, 0)));
    t.around(0, 0);
    for (let i = 0; i < 30; i++) t.step();
    expect(t.m.revealDone(0, 0) & (1 << SELF)).not.toBe(0);
    for (const y of [50, 70, 89]) expect(t.m.fluidAt(3, y, 5, FALLING)).toBe(FALLING);
    const u = harness();
    u.put(withVoxels(payload(0, 0, [fallRow(20)], fall(SELF, 20)), fallVoxels(0, 0)));
    u.around(0, 0);
    expect(u.m.fluidAt(3, 89, 5, FALLING)).toBe(NO_FLUID);
    u.m.openDisc();
    expect(u.m.fluidAt(3, 89, 5, FALLING)).toBe(FALLING);
  });

  test('a voxel of a column with no active reveal reads the byte with no binary search (a spy on the revealing column\'s entries)', () => {
    const t = harness();
    t.m.setLive(true);
    let reads = 0;
    const entries = withVoxels(payload(0, 0, [fallRow(20)], fall(SELF, 20)), fallVoxels(0, 0)).revealVoxels;
    const spy = new Proxy(entries, {
      get(target, key) {
        if (typeof key === 'string' && /^\d+$/.test(key)) reads++;
        return Reflect.get(target, key) as unknown;
      },
    });
    t.put({ ...payload(0, 0, [fallRow(20)], fall(SELF, 20)), revealVoxels: spy });
    t.around(0, 0);
    // Column (1, 0) shown with a static payload (lists nothing), column (5, 5) never staged.
    t.step();
    reads = 0;
    expect(t.m.fluidAt(20, 80, 5, FALLING)).toBe(FALLING);
    expect(t.m.fluidAt(85, 80, 85, FALLING)).toBe(FALLING);
    expect(t.m.fluidAt(-13, 80, 5, WATER_SOURCE)).toBe(WATER_SOURCE);
    expect(reads).toBe(0);
    // The spy sees the revealing column's search.
    expect(t.m.fluidAt(3, 50, 5, FALLING)).toBe(NO_FLUID);
    expect(reads).toBeGreaterThan(0);
  });
});
