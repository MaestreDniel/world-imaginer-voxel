import { REVEAL_ALWAYS, REVEAL_NEVER } from '../../../src/core/constants';
import { packRevealEntry, revealPairBit } from '../../../src/core/revealEntry';
import { NO_REVEAL, payloadProblem, ROW_INTS, type ColumnMeshPayload } from '../../../src/mesh/column';

/** One row of a fake payload: section sy, pass, and its quad count (4 vertices and 6 indices per quad). */
export interface FakeRow {
  readonly sy: number;
  readonly pass: 0 | 1 | 2 | 3;
  readonly quads: number;
}

const QUAD = [0, 1, 2, 0, 2, 3] as const;

/**
 * The bounding sphere of row `r` of a fake payload, in section-local blocks: distinct per row so a test can tell the
 * rows' geometries apart (SP4a spec §5.8's `spheres`).
 */
export function fakeSphere(r: number, row: FakeRow): [number, number, number, number] {
  return [4 + (r % 5), 6 + row.pass, 8 + (row.sy % 4), 9 + (row.quads % 4)];
}

/**
 * A column payload with the given rows, valid under `payloadProblem` (it throws otherwise): each quad is a unit square
 * at a row-dependent spot of the section, every vertex's `data` word is its row number, versions and connectivity are
 * zeros (SP4a spec §5.8).
 */
export function fakePayload(cx: number, cz: number, rows: Array<{ sy: number; pass: 0 | 1 | 2 | 3; quads: number }>): ColumnMeshPayload {
  const vertexCount = rows.reduce((n, r) => n + 4 * r.quads, 0);
  const position = new Uint8Array(4 * vertexCount);
  const data = new Uint32Array(vertexCount);
  const index = new Uint32Array(6 * (vertexCount / 4));
  const table = new Int32Array(ROW_INTS * rows.length);
  const spheres = new Float32Array(4 * rows.length);
  let v = 0;
  let i = 0;
  rows.forEach((row, r) => {
    table.set([row.sy, row.pass, v, 4 * row.quads, i, 6 * row.quads], ROW_INTS * r);
    spheres.set(fakeSphere(r, row), 4 * r);
    for (let q = 0; q < row.quads; q++) {
      const x = 8 * ((q + r) % 16);
      const y = 8 * ((q * 3 + row.sy) % 16);
      const corners = [[x, y, 0], [x + 8, y, 0], [x + 8, y + 8, 0], [x, y + 8, 0]] as const;
      for (let k = 0; k < 4; k++) position.set([...corners[k]!, 0], 4 * (v + 4 * q + k));
      for (let k = 0; k < 6; k++) index[i + 6 * q + k] = 4 * q + QUAD[k]!;
    }
    data.fill(r, v, v + 4 * row.quads);
    v += 4 * row.quads;
    i += 6 * row.quads;
  });
  const p: ColumnMeshPayload = {
    cx, cz, versions: new Int32Array(18), connectivity: new Uint16Array(24), position, data, index, rows: table, spheres, ...NO_REVEAL,
  };
  const problem = payloadProblem(p);
  if (problem !== null) throw new Error(`fakePayload(${cx}, ${cz}): ${problem}`);
  return p;
}

/** A reveal key (SP7b spec §4.1): spring offset `offset` of the 3 × 3, (dx + 1) + 3·(dz + 1), at hop `hop`. */
export const revealKey = (offset: number, hop: number): number => (offset << 12) | hop;

/** One listed quad of a reveal payload (SP7b spec §4.1): its row, its quad in the row, its show and hide keys. */
export interface Listed {
  readonly row: number;
  readonly quad: number;
  readonly show: number;
  readonly hide: number;
}

/**
 * A fall of `hops` hops of spring offset `offset` in row `row`: per hop h a side quad 2h (show h, never hidden) and, but
 * for the last hop, a down cap 2h + 1 (show h, hide h + 1; rulings P29). Its row holds 2·hops − 1 quads.
 */
export function revealFall(offset: number, hops: number, row = 0): Listed[] {
  const out: Listed[] = [];
  for (let h = 0; h < hops; h++) {
    out.push({ row, quad: 2 * h, show: revealKey(offset, h), hide: REVEAL_NEVER });
    if (h < hops - 1) out.push({ row, quad: 2 * h + 1, show: revealKey(offset, h), hide: revealKey(offset, h + 1) });
  }
  return out;
}

/** The quads of a `revealFall` of `hops` hops hidden at hop h (−1: before its start): all but the sides 0 … h and the cap of hop h. */
export function revealFallHidden(hops: number, h: number): Set<number> {
  const hidden = new Set<number>();
  for (let q = 0; q < 2 * hops - 1; q++) if (q % 2 === 0 ? q / 2 > h : (q - 1) / 2 !== h) hidden.add(q);
  return hidden;
}

/**
 * Column (cx, cz)'s fake payload over `rows` listing `listed`, its reveal arrays as the mesher writes them (SP7b spec
 * §4.1; `payloadProblem` checks them, and this throws otherwise): grouped by row, each row by show key (ties in `listed`'s
 * order), its hide order a permutation by hide key; `revealMax` per offset its largest water and lava hop listed;
 * `links` the offset pairs of the centre table's link mask; `voxels` extra `revealVoxels` entries, one per offset named
 * (column voxel 0 at hop 1). With nothing listed and no voxel, `revealMax` and `revealLinks` are empty (rulings P23).
 */
export function revealPayload(
  cx: number,
  cz: number,
  rows: FakeRow[],
  listed: readonly Listed[],
  links: ReadonlyArray<readonly [number, number]> = [],
  voxels: readonly number[] = [],
): ColumnMeshPayload {
  const base = fakePayload(cx, cz, rows);
  const sorted = listed.map((l, i) => ({ ...l, i })).sort((a, b) => a.row - b.row || a.show - b.show || a.i - b.i);
  const n = sorted.length;
  const reveal = new Uint32Array(2 * n);
  const revealOrder = new Uint16Array(n);
  const revealMax = new Uint16Array(18);
  sorted.forEach((l, k) => {
    reveal[2 * k] = ((l.row << 16) | l.quad) >>> 0;
    reveal[2 * k + 1] = ((l.show << 16) | l.hide) >>> 0;
    // Lava's rows are the opaque pass.
    const lava = base.rows[l.row * ROW_INTS + 1] === 0 ? 1 : 0;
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
  if (problem !== null) throw new Error(`revealPayload(${cx}, ${cz}): ${problem}`);
  return p;
}
