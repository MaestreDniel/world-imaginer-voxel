/**
 * The column table (SP3a spec §3.2, master §2.3): a fixed buffer of 64 × 64 records of 256 int32, one per torus
 * slot `(cx & 63) + 64·(cz & 63)`. A record holds at most one column; `claimed` (int 11) says whether it is held,
 * and cx, cz say by which column. `status`, `epoch`, `claimed`, the versions, protoFlags and the generation are read
 * and written with Atomics.
 *
 * Record layout: 0-3 cx, cz, status, epoch; 4-5 blockVersion, lightVersion (never reset by a claim: monotone over
 * the record's life, SP4b spec §2.3); 6 protoFlags (bit 0 `PROTO_ALIVE`, bit 1 pinnedByTuning reserved for SP8b2);
 * 7-8 aux A and aux B slots (−1 when not allocated); 9-10 unsettledCount, diffFlag; 11 claimed; 12 the claim
 * generation (`REC_GEN`, SP4b spec §2.2); 13 the generated-fluid mask (`REC_GEN_FLUID_MASK`, bit sy set when the
 * layer holds section sy); 14 the reveal table (`REC_REVEAL`, a byte-pool slot or −1; SP7b D19); 15 the
 * generated-block mask (`REC_GEN_BLOCK_MASK`, as int 13's); 16-135 the final section descriptors (24 × 5: blocks,
 * light, fluid, meta, cave); 136-207 the proto descriptors (24 × 3: blocks, fluid, cave); 208-231 the generated-fluid
 * layer (24 fluid entries, `REC_GEN_FLUID`); 232-255 the generated-block layer (24 block entries, `REC_GEN_BLOCKS`).
 * The cave entries are SP6a's (its spec §3.3): the record grew from 160 ints, the table from 2.6 to 3.4 MB. The fluid
 * layer is SP7a's (its spec D23, Spec correction 10): D's settled fluid of each section it changed, before the diff
 * overlay, a reference to a fluid slot (retained) or a uniform code; the record grew from 208 ints, the table from 3.4
 * to 3.8 MB. The block layer is SP8b1's (its spec §4.5): D's blocks of each section where it changed one, kept the same
 * way; the record grew from 232 ints, the table from 3.8 to 4.2 MB.
 *
 * A free record has cx = cz = `NO_COLUMN`, and a claim writes cx and cz only after it holds the record, so `find`
 * never matches a record that is free or being taken by another column. The generation is even while the record is
 * free and odd while it is held; `claim` bumps it last and `unclaim` first, so `find` returns a base only when it
 * read the same odd generation before and after checking `claimed`, cx and cz, and a writer whose record was freed
 * and claimed again, by any column, sees its generation changed (`WriterStale`).
 *
 * The table only keeps records: releasing the slots a record references is the store's job (`section.ts`), done
 * before `unclaim`.
 */

export const TORUS = 64;
export const RECORD_INTS = 256;
export const RECORD_COUNT = TORUS * TORUS;
export const COLUMN_TABLE_BYTES = RECORD_COUNT * RECORD_INTS * 4;
/** Sections per column (y −64 … 319). */
export const SECTIONS = 24;

export const REC_CX = 0;
export const REC_CZ = 1;
export const REC_STATUS = 2;
export const REC_EPOCH = 3;
export const REC_BLOCK_VERSION = 4;
export const REC_LIGHT_VERSION = 5;
export const REC_PROTO_FLAGS = 6;
export const REC_AUX_A = 7;
export const REC_AUX_B = 8;
export const REC_UNSETTLED = 9;
export const REC_DIFF_FLAG = 10;
export const REC_CLAIMED = 11;
/** The claim generation (SP4b spec §2.2): even while free, odd while held; bumped by `claim` and `unclaim`. */
export const REC_GEN = 12;
/** The generated-fluid mask (SP7a D23): bit sy set when the layer holds section sy; published by `status`, as descriptors are. */
export const REC_GEN_FLUID_MASK = 13;
/**
 * The reveal table (SP7b D19, spec §3.5): the byte-pool slot of the column's spring-flow arrivals (D's step 2b), or −1
 * when the column has none; published by `status` with D's commit, as descriptors are, and freed with the column.
 */
export const REC_REVEAL = 14;
/** The generated-block mask (SP8b1 spec §4.5): bit sy set when the block layer holds section sy; published as the fluid one is. */
export const REC_GEN_BLOCK_MASK = 15;
export const REC_FINAL = 16;
export const REC_PROTO = 136;
/** The generated-fluid layer (SP7a D23): 24 fluid entries, one per section (`section.ts`' encoding), −1 when not held. */
export const REC_GEN_FLUID = 208;
/** The generated-block layer (SP8b1 spec §4.5): 24 block entries, one per section, −1 when not held. */
export const REC_GEN_BLOCKS = 232;

export const STATUS_ABSENT = 0;
export const STATUS_PROTO = 1;
export const STATUS_DECORATED = 2;
export const STATUS_PUBLISHED = 3;

/** protoFlags bit 0 (SP4b spec §2.4): the proto set is alive; `proto()` is null when clear. Bit 1 (pinnedByTuning) is SP8b2's. */
export const PROTO_ALIVE = 1;

/** cx and cz of a free record: outside every coordinate range, so a stale record never matches a lookup. */
export const NO_COLUMN = 0x7fffffff;

const FINAL_STRIDE = 5;
const PROTO_STRIDE = 3;

/** A claim found its record held (by another column or by the same one); free the holder first. */
export class SlotBusy extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SlotBusy';
  }
}

/**
 * A writer used after its record was freed, or freed and claimed again by any column (SP4b spec §2.2): the record's
 * generation, `claimed`, cx or cz is no longer what the writer captured at its claim or reopen.
 */
export class WriterStale extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'WriterStale';
  }
}

/** Int offset of the record of (cx, cz): its torus slot times `RECORD_INTS`. */
export function recordBase(cx: number, cz: number): number {
  return ((cx & 63) + 64 * (cz & 63)) * RECORD_INTS;
}

/** Int offset of section `sy`'s final descriptor (blocks, light, fluid, meta, cave) in the record at `base`. */
export function finalAt(base: number, sy: number): number {
  return base + REC_FINAL + FINAL_STRIDE * sy;
}

/** Int offset of section `sy`'s proto descriptor (blocks, fluid, cave) in the record at `base`. */
export function protoAt(base: number, sy: number): number {
  return base + REC_PROTO + PROTO_STRIDE * sy;
}

export interface ColumnTable {
  readonly buffer: SharedArrayBuffer | ArrayBuffer;
  /** Every record, `RECORD_INTS` per record; descriptors are plain ints published by `status` (Atomics). */
  readonly ints: Int32Array;
  /**
   * Takes the record of (cx, cz) (compare-exchange of `claimed` 0 → 1; `SlotBusy` if held), resets it to its initial
   * values (status Absent, protoFlags 0, descriptors and layer entries −1, meta 0, masks 0, aux ids and the reveal slot
   * −1; the versions are kept, SP4b spec §2.3), writes cx, cz and `epoch`, then bumps the generation (odd). Returns the
   * record's base.
   */
  claim(cx: number, cz: number, epoch: number): number;
  /**
   * The base of the record holding (cx, cz), or −1 when the record is free or holds another column: the generation
   * is read before and after `claimed`, cx and cz, and must be odd and unchanged (SP4b spec §2.2).
   */
  find(cx: number, cz: number): number;
  /** Writes the initial values into every field but cx, cz, epoch, `claimed`, the versions and the generation; releases nothing. */
  clear(base: number): void;
  /**
   * Bumps the generation (even), stores cx and cz `NO_COLUMN`, then `claimed` 0. The caller has released every slot
   * the record referenced.
   */
  unclaim(base: number): void;
  /** The record's claim generation (SP4b spec §2.2): even while free, odd while held. */
  generation(base: number): number;
  status(base: number): number;
  setStatus(base: number, status: number): void;
  epoch(base: number): number;
  blockVersion(base: number): number;
  lightVersion(base: number): number;
  /** `Atomics.add` of 1; returns the new version. */
  bumpBlockVersion(base: number): number;
  bumpLightVersion(base: number): number;
}

/** The initial values of every field but cx, cz, epoch, `claimed`, the versions (monotone, SP4b D5) and the generation. */
function clearRecord(ints: Int32Array, base: number): void {
  Atomics.store(ints, base + REC_STATUS, STATUS_ABSENT);
  Atomics.store(ints, base + REC_PROTO_FLAGS, 0);
  ints[base + REC_AUX_A] = -1;
  ints[base + REC_AUX_B] = -1;
  ints[base + REC_REVEAL] = -1;
  ints[base + REC_UNSETTLED] = 0;
  ints[base + REC_DIFF_FLAG] = 0;
  ints[base + REC_GEN_FLUID_MASK] = 0;
  ints[base + REC_GEN_BLOCK_MASK] = 0;
  for (let sy = 0; sy < SECTIONS; sy++) {
    const f = finalAt(base, sy);
    ints[f] = -1;
    ints[f + 1] = -1;
    ints[f + 2] = -1;
    ints[f + 3] = 0;
    ints[f + 4] = -1;
    const p = protoAt(base, sy);
    ints[p] = -1;
    ints[p + 1] = -1;
    ints[p + 2] = -1;
    ints[base + REC_GEN_FLUID + sy] = -1;
    ints[base + REC_GEN_BLOCKS + sy] = -1;
  }
}

/** A new table, every record free. `shared` picks a `SharedArrayBuffer` (several threads) or an `ArrayBuffer`. */
export function createColumnTable(shared: boolean): ColumnTable {
  const buffer = shared ? new SharedArrayBuffer(COLUMN_TABLE_BYTES) : new ArrayBuffer(COLUMN_TABLE_BYTES);
  const ints = new Int32Array(buffer);
  for (let rec = 0; rec < RECORD_COUNT; rec++) {
    const base = rec * RECORD_INTS;
    ints[base + REC_CX] = NO_COLUMN;
    ints[base + REC_CZ] = NO_COLUMN;
    clearRecord(ints, base);
  }
  return attachColumnTable(buffer);
}

/** The table over an existing buffer (`createColumnTable(...).buffer`, possibly from another thread). */
export function attachColumnTable(buffer: SharedArrayBuffer | ArrayBuffer): ColumnTable {
  if (buffer.byteLength !== COLUMN_TABLE_BYTES) {
    throw new RangeError(`columnTable: buffer of ${buffer.byteLength} bytes, expected ${COLUMN_TABLE_BYTES}`);
  }
  const ints = new Int32Array(buffer);
  return {
    buffer,
    ints,
    claim(cx, cz, epoch) {
      const base = recordBase(cx, cz);
      if (Atomics.compareExchange(ints, base + REC_CLAIMED, 0, 1) !== 0) {
        throw new SlotBusy(`column (${cx}, ${cz}): record held by (${Atomics.load(ints, base + REC_CX)}, ${Atomics.load(ints, base + REC_CZ)})`);
      }
      clearRecord(ints, base);
      Atomics.store(ints, base + REC_CX, cx);
      Atomics.store(ints, base + REC_CZ, cz);
      Atomics.store(ints, base + REC_EPOCH, epoch);
      Atomics.add(ints, base + REC_GEN, 1);
      return base;
    },
    find(cx, cz) {
      const base = recordBase(cx, cz);
      const g1 = Atomics.load(ints, base + REC_GEN);
      if ((g1 & 1) === 0) return -1;
      if (Atomics.load(ints, base + REC_CLAIMED) !== 1) return -1;
      if (Atomics.load(ints, base + REC_CX) !== cx || Atomics.load(ints, base + REC_CZ) !== cz) return -1;
      return Atomics.load(ints, base + REC_GEN) === g1 ? base : -1;
    },
    clear: (base) => clearRecord(ints, base),
    unclaim(base) {
      Atomics.add(ints, base + REC_GEN, 1);
      Atomics.store(ints, base + REC_CX, NO_COLUMN);
      Atomics.store(ints, base + REC_CZ, NO_COLUMN);
      Atomics.store(ints, base + REC_CLAIMED, 0);
    },
    generation: (base) => Atomics.load(ints, base + REC_GEN),
    status: (base) => Atomics.load(ints, base + REC_STATUS),
    setStatus(base, status) {
      Atomics.store(ints, base + REC_STATUS, status);
    },
    epoch: (base) => Atomics.load(ints, base + REC_EPOCH),
    blockVersion: (base) => Atomics.load(ints, base + REC_BLOCK_VERSION),
    lightVersion: (base) => Atomics.load(ints, base + REC_LIGHT_VERSION),
    bumpBlockVersion: (base) => Atomics.add(ints, base + REC_BLOCK_VERSION, 1) + 1,
    bumpLightVersion: (base) => Atomics.add(ints, base + REC_LIGHT_VERSION, 1) + 1,
  };
}
