/**
 * The reveal manager (SP7b spec §4.5, §5.1-§5.2, D22; the plan's Spec correction 6), on a fake backend that records
 * every write, over synthetic payloads whose reveal arrays are built as the mesher builds them (grouped by row, each
 * row by show key, its hide order a permutation; `payloadProblem` checks each). The camera sits at column (0, 0) unless
 * a case moves it; a spring column starts when it lies in the simulation disc and every column of its 3 × 3 inside the
 * MESH disc is shown (§5.2). The fixture's fall lists, per hop h of its spring offset, a side quad (show h, never
 * hidden) at quad 2h and, but for the last hop, a down cap (show h, hide h + 1) at quad 2h + 1 (rulings P29).
 */
import { describe, expect, test } from 'vitest';
import { REVEAL_ALWAYS, REVEAL_NEVER } from '../../src/core/constants';
import { packRevealEntry, revealPairBit } from '../../src/core/revealEntry';
import { payloadProblem, ROW_INTS, type ColumnMeshPayload } from '../../src/mesh/column';
import { createRevealManager, type RevealManager } from '../../src/render/reveal';
import { fakePayload, type FakeRow } from './fixtures/payloads';

const WATER = 2;
const LAVA = 0;
/** The centre offset: a column's own spring. */
const SELF = 4;
const keyOf = (offset: number, hop: number): number => (offset << 12) | hop;
/** The offset of spring column (sx, sz) seen from column (cx, cz). */
const offsetOf = (cx: number, cz: number, sx: number, sz: number): number => (sx - cx + 1) + 3 * (sz - cz + 1);

interface Listed { readonly row: number; readonly quad: number; readonly show: number; readonly hide: number }

/** A fall of `hops` hops of `offset` in row `row`: per hop h the side quad 2h (show h) and the cap 2h + 1 (show h, hide h + 1). */
function fall(offset: number, hops: number, row = 0): Listed[] {
  const out: Listed[] = [];
  for (let h = 0; h < hops; h++) {
    out.push({ row, quad: 2 * h, show: keyOf(offset, h), hide: REVEAL_NEVER });
    if (h < hops - 1) out.push({ row, quad: 2 * h + 1, show: keyOf(offset, h), hide: keyOf(offset, h + 1) });
  }
  return out;
}
/** The row a fall of `hops` hops needs. */
const fallRow = (hops: number, pass: 0 | 2 = WATER, sy = 5): FakeRow => ({ sy, pass, quads: 2 * hops - 1 });

/**
 * Column (cx, cz)'s payload with `rows` and the listed quads, its reveal arrays as `revealArrays` writes them; `links`
 * the offset pairs of the centre table's link mask, `voxels` extra `revealVoxels` entries (column voxel 0 at hop 1).
 */
function payload(cx: number, cz: number, rows: FakeRow[], listed: readonly Listed[], links: ReadonlyArray<readonly [number, number]> = [], voxels: readonly number[] = []): ColumnMeshPayload {
  const base = fakePayload(cx, cz, rows);
  const sorted = listed.map((l, i) => ({ ...l, i })).sort((a, b) => a.row - b.row || a.show - b.show || a.i - b.i);
  const n = sorted.length;
  const reveal = new Uint32Array(2 * n);
  const revealOrder = new Uint16Array(n);
  const revealMax = new Uint16Array(18);
  sorted.forEach((l, k) => {
    reveal[2 * k] = ((l.row << 16) | l.quad) >>> 0;
    reveal[2 * k + 1] = ((l.show << 16) | l.hide) >>> 0;
    const lava = base.rows[l.row * ROW_INTS + 1] === LAVA ? 1 : 0;
    for (const key of [l.show, l.hide]) {
      if (key === REVEAL_ALWAYS) continue;
      const at = 2 * (key >>> 12) + lava;
      revealMax[at] = Math.max(revealMax[at]!, key & 0xfff);
    }
  });
  for (let a = 0; a < n;) {
    let b = a;
    while (b < n && sorted[b]!.row === sorted[a]!.row) b++;
    const positions = Array.from({ length: b - a }, (_, k) => k).sort((x, y) => sorted[a + x]!.hide - sorted[a + y]!.hide || x - y);
    revealOrder.set(positions, a);
    a = b;
  }
  const words = new Uint32Array(2);
  for (const [i, j] of links) {
    const bit = revealPairBit(Math.min(i, j), Math.max(i, j));
    words[bit >> 5] = (words[bit >> 5]! | (1 << (bit & 31))) >>> 0;
  }
  const revealVoxels = Uint32Array.from(voxels.map((off) => packRevealEntry(0, 1, off)));
  const empty = n === 0 && revealVoxels.length === 0;
  const p: ColumnMeshPayload = {
    ...base, reveal, revealOrder, revealVoxels, revealMax: empty ? new Uint16Array(0) : revealMax, revealLinks: empty ? new Uint32Array(0) : words,
  };
  const problem = payloadProblem(p);
  if (problem !== null) throw new Error(`payload(${cx}, ${cz}): ${problem}`);
  return p;
}

interface Write { readonly cx: number; readonly cz: number; readonly row: number; readonly quads: number[]; readonly originals: number[] | null }

/** A manager over a recording backend; `env` holds the simulation distance, the RD and what `remesh` returns. */
function harness(o: { sim?: number; rd?: number } = {}) {
  const writes: Write[] = [];
  const visible = new Map<string, boolean>();
  const env = { sim: o.sim ?? 6, rd: o.rd ?? 12, remeshOk: true, remeshes: [] as string[] };
  const m = createRevealManager({
    backend: {
      writeQuads(cx, cz, row, quads, from, n, originals) {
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

  test('the simulation distance changed live (Review Focus 4): 40 unseen sets in a 16-chunk disc start in the frame simDistance goes 6 → 16, writing only their hop-0 quads; lowered to 2, running walks continue to done and an unseen set at dx 4 does not start', () => {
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
    expect(t.m.writesThisFrame).toBe(80);
    expect(quadsIn(ws)).toBe(80);
    expect(hiddenIn(ws)).toEqual([]);
    expect(new Set(ws.map((w) => `${w.cx},${w.cz}`)).size).toBe(40);
    for (const w of ws) expect(w.quads).toEqual([0, 1]);
    expect(t.m.active).toBe(40);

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

  test('the clock (Review Focus 1): step(0.25) after a 30 s gap advances 0.25 s; at hop 200 of 400 it writes only hop 201\'s quads, writesThisFrame their count', () => {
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
    expect(t.m.writesThisFrame).toBe(3);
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
