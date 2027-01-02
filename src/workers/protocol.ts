/**
 * Task-pool protocol (SP2a spec §5.1): plain messages, validated at both ends by hand-written guards.
 * The main thread sends configure / mapTile / point / spawn / stats / slice / surfaceProbe / selftest; the worker answers
 * ready / tile / pointResult / spawnResult / statsResult / sliceResult / surfaceProbeResult / selftestResult / error. selftest needs no configure.
 * Configure carries the pool's four per-scope epoch cells (SP4b spec §2.7; SP2b spec §2.2's abort cell before it), errors
 * carry the epoch of the message they answer (SP2b spec §2.3), biome tiles carry the biome id of every pixel (§5.3), and a
 * stats job returns the raw sums of one kind over a range of the kind's fixed point stream (§5.4) or, for crossSection, of
 * the points along its line (§4.5). A slice job (SP3a spec §5.1) returns the voxels of the vertical slice under a line, for a
 * range [from, to) of its 512 samples (SP3b spec §6: the pool splits a slice across its workers). A surfaceProbe job (SP3c
 * spec §6) returns one voxel's final state and its surface-rule branch path, for the Voxels mode's hover.
 * SP3d (spec §5): a fieldSlice job evaluates a range [from, to) of the sample columns of an n × n slice (density, a
 * density node, blocks or a rule mask, on a vertical or horizontal plane) and a fieldProbe job one voxel of the same
 * fields; the work bound's costs and budgets (core/constants.ts, re-exported here) and `planFieldSlice`, the one
 * implementation of the split and refusal math, serve the workers, the pool and the UI alike. A reply whose envelope
 * (type, jobId) reads but whose body fails its guard parses as `{bad, jobId, reason}`, so the pool can reject that job.
 * SP4a (spec §2.3): `attach` hands a worker the page's shared store once (answered `attached`, which has no job), and the
 * four world jobs `terrain`, `decorate`, `light` and `meshColumn` of one column answer `columnDone` or `meshColumnResult`;
 * the attach guard checks every buffer is a `SharedArrayBuffer` of the documented size (ruling P23), and the mesh reply's
 * table is checked against its buffers (`payloadProblem`).
 * SP4b (spec §2.7): every job but `selftest` carries two values, `epoch` (its configure generation: STALE_EPOCH when it is not
 * the worker's) and `scope` (the value of its phase's epoch cell at issue, `cellOf`: the worker stops it once the cell moves).
 * SP4b (spec §2.5, §2.6, §2.8, §3.7): `attach` carries the worker's reclaim `thread` (1 … 15) and is idempotent for the same
 * store id and thread; `terrain` may carry `protoOnly` (`T(protoOnly)`); STORE_CORRUPT is a world job's `StoreCorrupt`, and an
 * error's code must be an `ErrorCode`.
 * SP4c (spec §3.2, D12): a `landing` job reads the terrain cell and answers `landingResult`, the teleport's surface
 * (`landingSurface`) and the column's `surfaceWaterLevel` (−∞ allowed) at an integer block position (x, z); a position
 * outside the world window is the handler's BAD_ARGS.
 * SP5a (spec §2.1, D17): the sim worker's messages, apart from the pool's: `ToSim` (an `attach` as thread 15, a batch of
 * `edits`, a `diff` request with an `id`) and `FromSim` (`attached`, `edited`, `diff`, `error`), checked by `parseToSim`
 * and `parseFromSim`; the edit types come from `sim/edits.ts`, re-exported for the main thread's layers. A `decorate` may
 * carry `diff`, the column's edit entries for D's overlay (§2.5), checked by `parseToWorker`.
 * SP5c (spec §3.3, D22): `copy` asks the sim for a box's values (1 … `MAX_COPY_SIDE` a side; a corner outside the world
 * is not malformed, the sim answers it `outside`), answered `copied`; an `edits` batch holds at most `MAX_STEP_EDITS`, and a
 * bulk one comes packed in four transferred typed arrays (`PackedEditsMsg`, D28's lever 1).
 * SP6a (spec §7.3, D12, D16): a `findCave` job searches for the nearest cave of one kind from a voxel (`nearestCave` on
 * the attached store's loaded columns, within `radius` blocks and `budgetMs` ms; with `biome`, SP6b spec §9.3, D11, the
 * nearest cave voxel of that cave biome, `nearestCaveBiome`) and answers `caveFound`, its hit (null unless the reason
 * is `found`) and the reason it ended; there is no cancel message (the pool cancels its promise, and a running search
 * stops when its epoch cell moves). Only the shape is checked here; the ranges are the handler's BAD_ARGS
 * (`findCaveProblem`).
 * SP7c (spec §5.1, D23; Spec correction 3): the sim's tick loop adds `view` (the camera column and the simulation distance,
 * answered `viewed` with its sequence number), `simPause` and `simResume` (the generator's seed text and params, the
 * first at the first entry's reveal (rulings R63), then after each Apply; no reply), and the unsolicited `ticked` (no
 * id: the columns and entry changes the ticks made and the sim's figures), posted at most every `SIM_POST_MS` and before
 * any reply.
 * SP8a (spec §4.4): the painting worker's messages, apart from the pool's: `paintTiles`, answered once by `tilesPainted` or
 * `tilesFailed`, checked by `parseFromTextures`.
 * SP8c1 (spec §4.4): the sounds' worker's messages, apart from the pool's too: each `makeSound` answered by `soundMade` or
 * `soundFailed`, checked by `parseFromSounds`.
 */
import { MAP_LEVELS, MAP_TILE_PX, PART_BUDGET, SLICE_NS, type MapLevel } from '../core/constants';
import type { StageId } from '../core/ids';
import type { KnotPath } from '../core/spline/types';
import type { ColumnPoint } from '../gen/column/columnPoint';
import type { Spawn } from '../gen/column/spawn';
import type { ProbeField, SliceField } from '../gen/inspect/fieldSlice';
import { isLayerId, type LayerId } from '../gen/map/layers';
import type { SplineLeaf } from '../metrics/splineStats';
import { MAX_COPY_SIDE, MAX_STEP_EDITS } from '../sim/editLimits';
import type { Edit, EditRefusal } from '../sim/edits';
import { GATHER_MAX_VOXELS } from '../sim/simLimits';
import { payloadProblem, type ColumnMeshPayload } from '../mesh/column';
import type { HistoryWrite, StateRecord, WorldRecord } from '../persist/saves';
import { fluidFlagOk } from '../world/blocks/fluid';
import { REGISTRY } from '../world/blocks/index';
import type { ColumnDiff, ColumnView } from '../world/store/api';
import { COLUMN_TABLE_BYTES } from '../world/store/columnTable';
import { EPOCH_CELL, EPOCH_CELL_COUNT } from '../world/store/epochs';
import { BLOCK_SLOT_BYTES, BYTE_SLOT_BYTES, GROW_BYTES, type PoolHandles } from '../world/store/pool';
import { RECLAIM_BYTES, RECLAIM_THREADS, SIM_THREAD } from '../world/store/reclaim';
import { STATE_TABLE_SIZE, type StoreHandles } from '../world/store/store';

export { COLUMN_SAMPLE_COST, CORNER_SAMPLE_COST, CORNER_STEEP_COST, DRAFT_BUDGET, PART_BUDGET, REQUEST_BUDGET, SLICE_RULE_NA } from '../core/constants';

const LEVELS: readonly number[] = MAP_LEVELS;
const NS: readonly number[] = SLICE_NS;

/**
 * `epochs` is the pool's four per-scope epoch cells (SP4b spec §2.7: four Int32 in a 16-byte SharedArrayBuffer, terrain,
 * decorate, light and mesh; the store's `epochs` on the world page), or null without cross-origin isolation.
 */
export interface ConfigureMsg { readonly type: 'configure'; readonly epoch: number; readonly seedText: string; readonly params: unknown; readonly epochs: SharedArrayBuffer | null }
/**
 * What every job but `selftest` carries (SP4b spec §2.7): `epoch`, its configure generation, and `scope`, the value of its
 * phase's epoch cell (`cellOf`) when the pool issued it.
 */
interface Scoped { readonly jobId: number; readonly epoch: number; readonly scope: number }
/** `y` (an integer in −64 … 319): the height the caveBiome layer is painted at (SP6b spec §9.1); required for it, absent otherwise. */
export interface MapTileMsg extends Scoped { readonly type: 'mapTile'; readonly layer: LayerId; readonly level: MapLevel; readonly tx: number; readonly tz: number; readonly y?: number }
/**
 * `y` (absent, or an integer in −64 … 319): the height the map's hover reads the cave biome at, while the map shows the
 * caveBiome layer (SP6b Spec correction 24); the reply then carries `caveBiome`.
 */
export interface PointMsg extends Scoped { readonly type: 'point'; readonly x: number; readonly z: number; readonly y?: number }
export interface SpawnMsg extends Scoped { readonly type: 'spawn' }
export interface SelftestMsg { readonly type: 'selftest'; readonly jobId: number; readonly key: string }
/**
 * A stats job over points [from, to) of its kind's fixed stream. `args.len` is the Float64 length of the
 * kind's sum, which the kind's module in src/metrics exports (splineStatsLength, biomeSharesLength); the
 * worker replies BAD_ARGS when it does not match the configured params.
 */
interface StatsBase extends Scoped { readonly type: 'stats'; readonly from: number; readonly to: number }
/** The histogram and region shares of the node at `node` of a shape spline (spec §4.3). */
export interface SplineStatsMsg extends StatsBase { readonly kind: 'splineStats'; readonly args: { readonly len: number; readonly leaf: SplineLeaf; readonly node: KnotPath } }
/** Surface-biome counts, ties, outside and total (spec §5.5). */
export interface BiomeSharesMsg extends StatsBase { readonly kind: 'biomeShares'; readonly args: { readonly len: number } }
/** The profile along the line A = (ax, az) → B = (bx, bz) at its 512 points (spec §4.5). */
export interface CrossSectionMsg extends StatsBase {
  readonly kind: 'crossSection';
  readonly args: { readonly len: number; readonly ax: number; readonly az: number; readonly bx: number; readonly bz: number };
}
export type StatsMsg = SplineStatsMsg | BiomeSharesMsg | CrossSectionMsg;
export type StatsKind = StatsMsg['kind'];
export type StatsArgs<K extends StatsKind> = Extract<StatsMsg, { readonly kind: K }>['args'];
/**
 * Samples [from, to) of the vertical slice under the line A = (ax, az) → B = (bx, bz) (SP3a spec §5.1; the range: SP3b
 * spec §6). The ends and the range are only checked to be numbers here; an end outside the half-open world window,
 * A = B, or a range that is not integers with 0 ≤ from < to ≤ 512 is the handler's BAD_ARGS.
 */
export interface SliceMsg extends Scoped {
  readonly type: 'slice';
  readonly ax: number; readonly az: number; readonly bx: number; readonly bz: number;
  readonly from: number; readonly to: number;
}
/**
 * The final state and the surface-rule branch path of voxel (x, y, z) (SP3c spec §6). The position is only checked to be
 * numbers here; non-integers, a position outside the half-open world window or a y outside −64 … 319 is the handler's
 * BAD_ARGS (`surfaceProbeProblem`).
 */
export interface SurfaceProbeMsg extends Scoped { readonly type: 'surfaceProbe'; readonly x: number; readonly y: number; readonly z: number }
/** What a fieldSlice job evaluates (SP3d spec §5.1): `path` is the node path inside its leaf ('' for density, blocks and caves). */
interface FieldSliceArgs { readonly y: number; readonly n: number; readonly field: SliceField; readonly path: string }
/** A vertical plane along A = (ax, az) → B = (bx, bz); `y` is carried but unused. */
export interface VerticalFieldSlice extends FieldSliceArgs { readonly plane: 'vertical'; readonly ax: number; readonly az: number; readonly bx: number; readonly bz: number }
/** A horizontal XZ plane at `y`, centred on (cx, cz), of side `extent`. */
export interface HorizontalFieldSlice extends FieldSliceArgs { readonly plane: 'horizontal'; readonly cx: number; readonly cz: number; readonly extent: number }
/** A whole n × n field slice: the pool's `fieldSlice` request. */
export type FieldSliceSpec = VerticalFieldSlice | HorizontalFieldSlice;
/**
 * Sample columns [from, to) of a field slice (SP3d spec §5.1). Only the shape is checked here (types, the plane's keys
 * present and the other plane's absent, a known field, a path of at most FIELD_PATH_MAX characters); n, the segment or
 * the square, y, the field on its plane, the path, the range and the work bound are the handler's BAD_ARGS.
 */
export type FieldSliceMsg = FieldSliceSpec & Scoped & { readonly type: 'fieldSlice'; readonly from: number; readonly to: number };
/** The value of a field at voxel (x, y, z) (SP3d spec §5.3); the position, the path and the bound are the handler's BAD_ARGS. */
export interface FieldProbeSpec { readonly field: ProbeField; readonly path: string; readonly x: number; readonly y: number; readonly z: number }
export type FieldProbeMsg = FieldProbeSpec & Scoped & { readonly type: 'fieldProbe' };
/**
 * The page's shared store, sent once per worker before its configure (SP4a spec §2.3); answered `attached`, or a job-less
 * BAD_MESSAGE (handles the guard refuses, or a worker already attached to another store or as another thread). `thread`
 * (1 … 15) is the worker's index in the store's reclaim buffer and its pool lock word (SP4b spec §2.5, §2.6): the pool's
 * worker w attaches as w + 1. An attach repeating the worker's store id and thread is answered `attached` again (SP4b
 * spec §2.8), so a retried `attachStore` succeeds.
 */
export interface AttachMsg { readonly type: 'attach'; readonly handles: StoreHandles; readonly thread: number }
/** The four world jobs (SP4a spec §2.3): T, the D skeleton, the exact light and the column mesh. */
export type WorldJobType = 'terrain' | 'decorate' | 'light' | 'meshColumn';
/**
 * A world job on column (cx, cz) of the attached store; cx and cz are integers whose blocks lie in the world window.
 * `protoOnly` (terrain only, a boolean when present; SP4b spec §3.7): `T(protoOnly)`, which regenerates the freed proto of
 * a Decorated or Published column through `reopenProto`. `diff` (decorate only; SP5a spec §2.5): the column's edit
 * entries, which D overlays; equal lengths, `sy` < 24, `idx` < 4096 and every value's state (`value >>> 8`) a registry
 * state. The pool posts it without a transfer list, so it is cloned (a few KB). `revealDone` (meshColumn only, a number
 * when present; SP7b spec §4.1, D21): the 3 × 3's spring offsets already done, bit (dx + 1) + 3·(dz + 1); an integer
 * 0 … 511, anything else the handler's BAD_ARGS; absent, all done (0x1FF).
 */
export interface WorldJobMsg extends Scoped {
  readonly type: WorldJobType; readonly cx: number; readonly cz: number; readonly protoOnly?: boolean; readonly diff?: ColumnDiff;
  readonly revealDone?: number;
}
/**
 * The teleport's landing at block (x, z) (SP4c spec §3.2, D12): integers here (the guard refuses anything else; the
 * caller asks at the clicked block ⌊x⌋, ⌊z⌋); a position outside the half-open world window is the handler's BAD_ARGS.
 */
export type LandingMsg = Scoped & { readonly type: 'landing'; readonly x: number; readonly z: number };
/** The finder's radius in blocks (SP6a spec §7.3): the largest a `findCave` of a kind may ask, and the Caves tab's. */
export const FIND_RADIUS = 512;
/** The biome finder's radius in blocks (SP6b spec §9.3, D11): the largest a `findCave` with a `biome` may ask, and the tab's. */
export const FIND_BIOME_RADIUS = 1024;
/** The finder's time budget in ms (SP6a spec §7.3): the Caves tab's, and the largest a `findCave` may ask. */
export const FIND_BUDGET_MS = 2000;
/**
 * The nearest cave of kind `kind` from voxel (x, y, z) (SP6a spec §7.3, D12), or with `biome` the nearest cave voxel of
 * that cave biome (SP6b spec §9.3, D11; kind 0): numbers here; `findCaveProblem`'s ranges (kind 1-9, or kind 0 with
 * biome 1-3; integers with (x, z) in the world window; radius 1 … `FIND_RADIUS`, with a biome 1 … `FIND_BIOME_RADIUS`;
 * budgetMs in (0, `FIND_BUDGET_MS`]) are the handler's BAD_ARGS.
 */
export interface FindCaveMsg extends Scoped {
  readonly type: 'findCave'; readonly kind: number; readonly x: number; readonly y: number; readonly z: number;
  readonly radius: number; readonly budgetMs: number; readonly biome?: number;
}
export type ToWorker = ConfigureMsg | MapTileMsg | PointMsg | SpawnMsg | StatsMsg | SliceMsg | SurfaceProbeMsg | SelftestMsg | FieldSliceMsg | FieldProbeMsg
  | AttachMsg | WorldJobMsg | LandingMsg | FindCaveMsg;
/** Every job type that carries an `epoch` and a `scope` (SP4b spec §2.7): all but configure, attach and selftest. */
export type ScopedJobType = Exclude<ToWorker['type'], 'configure' | 'attach' | 'selftest'>;
/** Each scoped job type's epoch cell (a record, so a new job type cannot be left out). */
const CELL_OF: Readonly<Record<ScopedJobType, 0 | 1 | 2 | 3>> = Object.freeze({
  mapTile: EPOCH_CELL.terrain, point: EPOCH_CELL.terrain, spawn: EPOCH_CELL.terrain, stats: EPOCH_CELL.terrain, slice: EPOCH_CELL.terrain,
  surfaceProbe: EPOCH_CELL.terrain, fieldSlice: EPOCH_CELL.terrain, fieldProbe: EPOCH_CELL.terrain, terrain: EPOCH_CELL.terrain,
  decorate: EPOCH_CELL.decorate, light: EPOCH_CELL.light, meshColumn: EPOCH_CELL.mesh, landing: EPOCH_CELL.terrain,
  findCave: EPOCH_CELL.terrain,
});
/**
 * The epoch cell a job of `type` reads (SP4b spec §2.7): decorate 1, light 2, meshColumn 3, every other scoped type 0
 * (terrain, spawn, map tiles, stats, slices, field slices, probes, points, landing and findCave).
 */
export const cellOf = (type: ScopedJobType): 0 | 1 | 2 | 3 => CELL_OF[type];

export interface ReadyMsg { readonly type: 'ready'; readonly epoch: number; readonly stageHashes: Readonly<Partial<Record<StageId, string>>>; readonly genKey: string }
/** `ids` (256·256 ids, one per pixel) comes with layers 'biome' (biome ids) and 'caveBiome' (cave-biome ids, 255 above the ground) only. */
export interface TileMsg { readonly type: 'tile'; readonly jobId: number; readonly epoch: number; readonly rgba: ArrayBuffer; readonly ids?: ArrayBuffer }
/**
 * The cave biome a point job with a y answers (SP6b Spec correction 24), as the caveBiome layer's pixel there: `id` the
 * cave biome (`CAVE_BIOME`), 255 where y is above the point's surfaceEst; `depth` the picker's depth (Y0 − y) / D.
 */
export interface PointCaveBiome { readonly id: number; readonly depth: number }
export interface PointResultMsg { readonly type: 'pointResult'; readonly jobId: number; readonly epoch: number; readonly fields: ColumnPoint; readonly caveBiome?: PointCaveBiome }
/**
 * ABORTED: the job's epoch cell moved from its scope (the pool reads it as JobCancelled). BAD_ARGS: a stats job's arguments do
 * not fit the configured params. NOT_ATTACHED: a world job before `attach`. STORE_FULL: a world job's store pool is at its
 * maximum (`StoreFull`; the pool rejects with `StoreFullError`). STORE_CORRUPT: a world job met `StoreCorrupt` (a pool lock
 * held by a failed thread, SP4b spec §2.6; the pool rejects with `StoreCorruptError`, which is fatal).
 */
export type ErrorCode = 'BAD_MESSAGE' | 'BAD_PARAMS' | 'NOT_CONFIGURED' | 'STALE_EPOCH' | 'INTERNAL' | 'ABORTED' | 'BAD_ARGS' | 'NOT_ATTACHED' | 'STORE_FULL'
  | 'STORE_CORRUPT';
/** Every `ErrorCode` (a record, so a new code cannot be left out of the reply guard). */
const ERROR_CODES: Readonly<Record<ErrorCode, true>> = Object.freeze({
  BAD_MESSAGE: true, BAD_PARAMS: true, NOT_CONFIGURED: true, STALE_EPOCH: true, INTERNAL: true, ABORTED: true, BAD_ARGS: true,
  NOT_ATTACHED: true, STORE_FULL: true, STORE_CORRUPT: true,
});
/** `epoch` is the epoch of the message answered (a configure's or a job's), null when it had none. */
export interface ErrorMsg { readonly type: 'error'; readonly jobId: number | null; readonly epoch: number | null; readonly code: ErrorCode; readonly message: string }
export interface SpawnResultMsg { readonly type: 'spawnResult'; readonly jobId: number; readonly epoch: number; readonly spawn: Spawn }
/** `data` holds a Float64Array of the job's raw, unnormalised sums (transferred). */
export interface StatsResultMsg { readonly type: 'statsResult'; readonly jobId: number; readonly epoch: number; readonly kind: StatsKind; readonly data: ArrayBuffer }
/**
 * The voxels of samples [from, to) of a slice (transferred): `blocks` holds (to − from)·SLICE_ROWS u16 block states,
 * `fluid` as many fluid bytes and `cave` as many cave bytes (the store's cave channel, the kind per voxel, SP6a spec
 * §3.3, §7.4), sample (i, y) at `slicePartIndex(i, y, from, to)` (SP3b spec §6).
 */
export interface SliceResultMsg {
  readonly type: 'sliceResult'; readonly jobId: number; readonly epoch: number;
  readonly from: number; readonly to: number; readonly blocks: ArrayBuffer; readonly fluid: ArrayBuffer; readonly cave: ArrayBuffer;
}
/** One recomputed golden: the digest, or the error that stopped it. */
export interface SelftestResultMsg { readonly type: 'selftestResult'; readonly jobId: number; readonly key: string; readonly actual: string | null; readonly error: string | null }
/**
 * A voxel's final state id and its surface-rule branch path: the rule ids from `root` to the yielding leaf, [] for air,
 * water, y −64 and a stone no rule yields (SP3c spec §3.6).
 */
export interface SurfaceProbeResultMsg { readonly type: 'surfaceProbeResult'; readonly jobId: number; readonly epoch: number; readonly state: number; readonly path: readonly string[] }
/**
 * Sample columns [from, to) of a field slice of n (transferred), each sample column's n samples in row order at
 * (c − from)·n + k: Float64 values for density and node, u16 states plus u8 `fluid` for blocks, u8 for rule (0, 1 or
 * SLICE_RULE_NA) and for caves (0, the cave kinds 1-9 or CAVE_SLICE_SOLID, SP6a spec §7.4) with the u8 aquifer `fluid`
 * type and the i32 `aquifer` word (`kind << 24 | status`, SP7a spec §10.2); `fluid` is null but for blocks and caves,
 * `aquifer` but for caves (byte lengths: `fieldSliceBytes`).
 */
export interface FieldSliceResultMsg {
  readonly type: 'fieldSliceResult'; readonly jobId: number; readonly epoch: number;
  readonly n: number; readonly field: SliceField; readonly from: number; readonly to: number;
  readonly values: ArrayBuffer; readonly fluid: ArrayBuffer | null; readonly aquifer: ArrayBuffer | null;
}
/** A fieldProbe's value: any number (NaN and ±∞ are shown as such); 0, 1 or SLICE_RULE_NA for rule. */
export interface FieldProbeResultMsg { readonly type: 'fieldProbeResult'; readonly jobId: number; readonly epoch: number; readonly value: number }
/** The answer to an `attach` (no jobId, no epoch; ruling P28). */
export interface AttachedMsg { readonly type: 'attached' }
/**
 * A T, D or L job done (SP4a spec §2.3): its column and the job's time in ms. `versions` is the light job's 3 × 3
 * versions read before it (an Int32Array(18), 72 bytes, transferred), null for terrain and decorate.
 */
export interface ColumnDoneMsg {
  readonly type: 'columnDone'; readonly jobId: number; readonly epoch: number;
  readonly job: 'terrain' | 'decorate' | 'light'; readonly cx: number; readonly cz: number; readonly ms: number;
  readonly versions: ArrayBuffer | null;
}
/**
 * A column's mesh payload (SP4a spec §5.8), each of its twelve arrays as its own transferred buffer: versions Int32 × 18,
 * connectivity Uint16 × 24, position Uint8 × 4 per vertex, data Uint32 per vertex, index Uint32, rows Int32 × `ROW_INTS`
 * per row, spheres Float32 × 4 per row; SP7b's reveal lists (spec §4.1): reveal Uint32 × 2 per listed quad, revealOrder
 * Uint16 per listed quad, revealVoxels Uint32, revealMax Uint16 × 18 and revealLinks Uint32 × 2 (both empty when nothing
 * is listed). `payloadOfMeshResult` rebuilds the payload.
 */
export interface MeshColumnResultMsg {
  readonly type: 'meshColumnResult'; readonly jobId: number; readonly epoch: number; readonly cx: number; readonly cz: number; readonly ms: number;
  readonly versions: ArrayBuffer; readonly connectivity: ArrayBuffer; readonly position: ArrayBuffer; readonly data: ArrayBuffer;
  readonly index: ArrayBuffer; readonly rows: ArrayBuffer; readonly spheres: ArrayBuffer;
  readonly reveal: ArrayBuffer; readonly revealOrder: ArrayBuffer; readonly revealVoxels: ArrayBuffer; readonly revealMax: ArrayBuffer;
  readonly revealLinks: ArrayBuffer;
}
/**
 * A landing's answer (SP4c spec §3.2): `surface`, `landingSurface` at the job's (x, z) (an integer); `water`, the column's
 * `surfaceWaterLevel` (63 over ocean and river, the lake's level, −∞ elsewhere).
 */
export interface LandingResultMsg { readonly type: 'landingResult'; readonly jobId: number; readonly epoch: number; readonly surface: number; readonly water: number }
/** Why a cave search ended (SP6a spec §7.3; `nearestCave`'s `FindReason`). */
export type CaveFoundReason = 'found' | 'radius' | 'budget' | 'stopped';
/**
 * A `findCave`'s answer (SP6a spec §7.3): `hit`, the air voxel (integers, (x, z) in the world window, y in −63 … 319) and
 * its yaw (0, 90, 180 or 270), present exactly when `reason` is `found`.
 */
export interface CaveFoundMsg {
  readonly type: 'caveFound'; readonly jobId: number; readonly epoch: number;
  readonly hit: { readonly x: number; readonly y: number; readonly z: number; readonly yaw: number } | null;
  readonly reason: CaveFoundReason;
}
export type FromWorker = ReadyMsg | TileMsg | PointResultMsg | SpawnResultMsg | StatsResultMsg | SliceResultMsg | SurfaceProbeResultMsg | SelftestResultMsg | FieldSliceResultMsg | FieldProbeResultMsg | ErrorMsg
  | AttachedMsg | ColumnDoneMsg | MeshColumnResultMsg | LandingResultMsg | CaveFoundMsg;
/** A job's reply whose envelope (type, jobId) reads but whose body fails its guard (SP3d spec §5.1): the pool rejects job `jobId` with BAD_MESSAGE. */
export interface BadReply { readonly bad: true; readonly jobId: number; readonly reason: string }

/** Samples along a slice's line, A and B included (the cross-section's 512 points, SP2b spec §4.5). */
export const SLICE_POINTS = 512;
/** Rows of a slice: y 319 down to −64. */
export const SLICE_ROWS = 384;
/** Entries of a slice's blocks and fluid arrays: 512 × 384. */
export const SLICE_SAMPLES = SLICE_POINTS * SLICE_ROWS;
/** Index of sample (i, y) in a slice: row 0 is y 319, the order the Voxels mode draws in. */
export const sliceIndex = (i: number, y: number): number => (319 - y) * SLICE_POINTS + i;
/**
 * Index of sample (i, y), i ∈ [from, to), in a part of a slice (SP3b spec §6): the part holds samples [from, to) only,
 * row 0 at y 319. With from 0 and to 512 it is `sliceIndex`.
 */
export const slicePartIndex = (i: number, y: number, from: number, to: number): number => (319 - y) * (to - from) + (i - from);
/** Why [from, to) is not a range of a slice's samples (integers with 0 ≤ from < to ≤ 512), or null when it is. */
export const sliceRangeProblem = (from: number, to: number): string | null =>
  Number.isInteger(from) && Number.isInteger(to) && from >= 0 && from < to && to <= SLICE_POINTS
    ? null
    : `points [${from}, ${to}) are not integers with 0 ≤ from < to ≤ ${SLICE_POINTS}`;

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isInt = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v);
const isFiniteNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
/** Null, or the four per-scope epoch cells' buffer: a SharedArrayBuffer of 16 bytes (SP4b spec §2.7). */
const isEpochCells = (v: unknown): boolean => v === null || (typeof SharedArrayBuffer === 'function' && v instanceof SharedArrayBuffer && v.byteLength === 4 * EPOCH_CELL_COUNT);
/** A job's integer jobId, epoch and scope (SP4b spec §2.7). */
const scopedOk = (m: Record<string, unknown>): boolean => isInt(m['jobId']) && isInt(m['epoch']) && isInt(m['scope']);
/**
 * Every stats kind (a record, so a new kind cannot be left out) and how the pool runs a request of it (spec
 * §5.4): 'split' into pool.size slices whose sums it adds, or 'single', one job over the whole range.
 */
export const STATS_KINDS: Readonly<Record<StatsKind, 'split' | 'single'>> = Object.freeze({ splineStats: 'split', biomeShares: 'split', crossSection: 'single' });
const isStatsKind = (v: unknown): v is StatsKind => typeof v === 'string' && Object.hasOwn(STATS_KINDS, v);
const SEGMENT_KEYS = ['ax', 'az', 'bx', 'bz'] as const;
const SLICE_KEYS = [...SEGMENT_KEYS, 'from', 'to'] as const;
const VOXEL_KEYS = ['x', 'y', 'z'] as const;
/** The numbers a `findCave` carries. */
const FIND_KEYS = ['kind', 'x', 'y', 'z', 'radius', 'budgetMs'] as const;
/** The longest node path a fieldSlice or fieldProbe message may carry. */
export const FIELD_PATH_MAX = 512;
const SLICE_FIELDS: readonly string[] = ['density', 'node', 'blocks', 'rule', 'caves', 'biome3d'];
const PROBE_FIELDS: readonly string[] = ['density', 'node', 'rule'];
const PLANE_KEYS = { vertical: ['ax', 'az', 'bx', 'bz'], horizontal: ['cx', 'cz', 'extent'] } as const;
const FIELD_SLICE_KEYS = ['y', 'n', 'from', 'to'] as const;
const isPath = (v: unknown): v is string => typeof v === 'string' && v.length <= FIELD_PATH_MAX;
const fieldSliceOk = (m: Record<string, unknown>): boolean => {
  const plane = m['plane'];
  if (plane !== 'vertical' && plane !== 'horizontal') return false;
  const other = plane === 'vertical' ? PLANE_KEYS.horizontal : PLANE_KEYS.vertical;
  return scopedOk(m) && typeof m['field'] === 'string' && SLICE_FIELDS.includes(m['field']) && isPath(m['path'])
    && [...PLANE_KEYS[plane], ...FIELD_SLICE_KEYS].every((k) => typeof m[k] === 'number') && other.every((k) => !Object.hasOwn(m, k));
};
const fieldProbeOk = (m: Record<string, unknown>): boolean =>
  scopedOk(m) && typeof m['field'] === 'string' && PROBE_FIELDS.includes(m['field']) && isPath(m['path']) && VOXEL_KEYS.every((k) => typeof m[k] === 'number');

/**
 * The byte lengths of a fieldSlice reply's `values`, `fluid` and `aquifer` (0: null) for `columns` sample columns of n
 * samples.
 */
export function fieldSliceBytes(n: number, field: SliceField, columns: number): { readonly values: number; readonly fluid: number; readonly aquifer: number } {
  const samples = n * columns;
  switch (field) {
    case 'density': case 'node': return { values: 8 * samples, fluid: 0, aquifer: 0 };
    case 'blocks': return { values: 2 * samples, fluid: samples, aquifer: 0 };
    // SP6a's caves (spec §7.4): one byte per sample, with SP7a's aquifer fluid byte and Int32 word (spec §10.2).
    case 'caves': return { values: samples, fluid: samples, aquifer: 4 * samples };
    // rule and SP6b's biome3d (spec §9.2): one byte per sample.
    default: return { values: samples, fluid: 0, aquifer: 0 };
  }
}

/**
 * Whether a field's slices can be refused by the work bound (density, node, SP6a's caves, spec §7.4, and SP6b's biome3d,
 * spec §9.2); blocks and rule never are (spec §5.2).
 */
export const isRefusableField = (field: SliceField): boolean => field === 'density' || field === 'node' || field === 'caves' || field === 'biome3d';

/** Sample columns a part may hold: max(1, ⌊PART_BUDGET / columnCost⌋). */
const partColumns = (columnCost: number): number => Math.max(1, Math.floor(PART_BUDGET / columnCost));

/** A slice's split: k sample columns at most per part and the parts' ranges, or its refusal with the largest column cost accepted. */
export type FieldSlicePlan =
  | { readonly refused: false; readonly k: number; readonly ranges: ReadonlyArray<readonly [number, number]> }
  | { readonly refused: true; readonly limit: number };

/**
 * The split and refusal math of a field slice (SP3d spec §5.2), the only implementation (the pool, the UI's notices and the
 * bench call it): a part holds at most k = max(1, ⌊PART_BUDGET / columnCost⌋) sample columns, and the parts are
 * min(n, max(poolSize, ⌈n / k⌉)) equal contiguous ranges of [0, n), as `slice` and `stats` split. With a `budget` (density,
 * node and caves) the slice is refused when columnCost exceeds limit = min(PART_BUDGET, ⌊budget / n⌋), that is when one sample
 * column exceeds PART_BUDGET or n × columnCost exceeds the budget; `budget` null (blocks and rule) is never refused.
 * Depends only on its arguments. RangeError for n or poolSize not a positive integer, a columnCost not finite and
 * positive, or a budget not finite and positive.
 */
export function planFieldSlice(n: number, columnCost: number, poolSize: number, budget: number | null): FieldSlicePlan {
  if (!(Number.isSafeInteger(n) && n >= 1)) throw new RangeError(`planFieldSlice: n ${n} is not a positive integer`);
  if (!(Number.isFinite(columnCost) && columnCost > 0)) throw new RangeError(`planFieldSlice: column cost ${columnCost} is not finite and positive`);
  if (!(Number.isSafeInteger(poolSize) && poolSize >= 1)) throw new RangeError(`planFieldSlice: pool size ${poolSize} is not a positive integer`);
  if (budget !== null && !(Number.isFinite(budget) && budget > 0)) throw new RangeError(`planFieldSlice: budget ${budget} is not finite and positive`);
  if (budget !== null) {
    const limit = Math.min(PART_BUDGET, Math.floor(budget / n));
    if (columnCost > limit) return { refused: true, limit };
  }
  const k = partColumns(columnCost);
  const parts = Math.min(n, Math.max(poolSize, Math.ceil(n / k)));
  const ranges: Array<readonly [number, number]> = [];
  for (let i = 0; i < parts; i++) ranges.push([Math.floor((i * n) / parts), Math.floor(((i + 1) * n) / parts)]);
  return { refused: false, k, ranges };
}

/**
 * The worker's bound check of a part of `columns` sample columns of `columnCost` (SP3d spec §5.2), or null: a density,
 * node or caves part above PART_BUDGET in all (one sample column above it included), a blocks or rule part of more than k
 * sample columns (`planFieldSlice`'s k, so its parts always pass). A fieldProbe is a part of one column of one sample.
 */
export function fieldSlicePartProblem(columns: number, columnCost: number, field: SliceField): string | null {
  const k = partColumns(columnCost);
  if (isRefusableField(field)) return columnCost > PART_BUDGET || columns > k ? `too heavy: ${columns} × ${columnCost} work units exceed the part budget ${PART_BUDGET}` : null;
  return columns > k ? `too heavy: ${columns} sample columns of cost ${columnCost}, at most ${k} per part` : null;
}
/**
 * The shape of a stats job: a point range 0 ≤ from ≤ to and args with a positive integer len; splineStats
 * args also name a leaf (a string) and a node (an array of integers), crossSection args the ends of the line
 * (numbers). Whether the leaf, the node, the line, len and `to` fit the configured params is the handler's
 * check (BAD_ARGS).
 */
const statsOk = (m: Record<string, unknown>): boolean => {
  const from = m['from'];
  const to = m['to'];
  const args = m['args'];
  if (!scopedOk(m) || !isStatsKind(m['kind'])) return false;
  if (!isInt(from) || !isInt(to) || from < 0 || to < from) return false;
  if (!isObj(args) || !isInt(args['len']) || args['len'] < 1) return false;
  if (m['kind'] === 'crossSection') return SEGMENT_KEYS.every((k) => typeof args[k] === 'number');
  if (m['kind'] !== 'splineStats') return true;
  const node = args['node'];
  return typeof args['leaf'] === 'string' && Array.isArray(node) && node.every(isInt);
};

/** Half-width of the colKey window: x and z lie in the half-open [−2^19, 2^19) (SP2b spec §6.3). */
const WINDOW = 524288;
/** Whether block position (x, z) lies in the world window [−2^19, 2^19); false for NaN. */
export const pointInWindow = (x: number, z: number): boolean => x >= -WINDOW && x < WINDOW && z >= -WINDOW && z < WINDOW;
/** Why (x, z) is not a position a landing can read (integers in the half-open world window), or null when it is. */
export const landingProblem = (x: number, z: number): string | null =>
  Number.isInteger(x) && Number.isInteger(z) && pointInWindow(x, z) ? null : `(x, z) = (${x}, ${z}) is not an integer position in the world window`;
/**
 * Why a `findCave` is not a search the handler runs (SP6a spec §7.3), or null: `kind` an integer 1-9, or with `biome`
 * set (SP6b spec §9.3, D11) `kind` 0 and `biome` an integer 1-3; (x, y, z) integers with (x, z) in the half-open world
 * window; `radius` an integer in 1 … `FIND_RADIUS`, with `biome` 1 … `FIND_BIOME_RADIUS`; `budgetMs` a number in
 * (0, `FIND_BUDGET_MS`].
 */
export const findCaveProblem = (m: Pick<FindCaveMsg, 'kind' | 'x' | 'y' | 'z' | 'radius' | 'budgetMs' | 'biome'>): string | null => {
  const biome = m.biome;
  const maxRadius = biome === undefined ? FIND_RADIUS : FIND_BIOME_RADIUS;
  return biome === undefined && !(Number.isInteger(m.kind) && m.kind >= 1 && m.kind <= 9) ? `kind ${m.kind} is not a cave kind 1-9`
    : biome !== undefined && m.kind !== 0 ? `kind ${m.kind} is not 0 in a search of a cave biome`
      : biome !== undefined && !(Number.isInteger(biome) && biome >= 1 && biome <= 3) ? `biome ${biome} is not a cave biome 1-3`
        : !(Number.isInteger(m.x) && Number.isInteger(m.y) && Number.isInteger(m.z) && pointInWindow(m.x, m.z)) ? `(x, y, z) = (${m.x}, ${m.y}, ${m.z}) is not an integer voxel in the world window`
          : !(Number.isInteger(m.radius) && m.radius >= 1 && m.radius <= maxRadius) ? `radius ${m.radius} is not an integer in 1 … ${maxRadius}`
            : !(m.budgetMs > 0 && m.budgetMs <= FIND_BUDGET_MS) ? `budgetMs ${m.budgetMs} is not in (0, ${FIND_BUDGET_MS}]`
              : null;
};
/**
 * Why (x, y, z) is not a voxel a surfaceProbe can read (integers, (x, z) in the half-open world window, y in −64 … 319),
 * or null when it is.
 */
export const surfaceProbeProblem = (x: number, y: number, z: number): string | null =>
  !(Number.isInteger(x) && Number.isInteger(z) && pointInWindow(x, z)) ? `(x, z) = (${x}, ${z}) is not an integer position in the world window`
    : !(Number.isInteger(y) && y >= -64 && y <= 319) ? `y ${y} is not an integer in −64 … 319`
      : null;
/**
 * Whether tile column (or row) `t` of `level` lies in the world window: its blocks [t·s, (t+1)·s) with
 * s = 256 · level. Every level's s divides 2^19, so a tile starting inside the window ends inside it.
 */
export const tileInWindow = (t: number, level: number): boolean => {
  const start = t * MAP_TILE_PX * level;
  return start >= -WINDOW && start < WINDOW;
};
const tileOk = (t: unknown, level: number): boolean => isInt(t) && tileInWindow(t, level);

/** Whether column (cx, cz) is a pair of integers whose blocks lie in the world window (cx, cz ∈ [−2^15, 2^15)). */
const isColumn = (cx: unknown, cz: unknown): boolean => isInt(cx) && isInt(cz) && pointInWindow(16 * cx, 16 * cz);
const isShared = (v: unknown): v is SharedArrayBuffer => typeof SharedArrayBuffer === 'function' && v instanceof SharedArrayBuffer;
/**
 * A shared pool's handles of the documented sizes (ruling P23; `pool.ts`): `ctl` 16 bytes; `data`, `stack` and `refs`
 * growable, `data`'s maximum a positive multiple of `GROW_BYTES` and of `slotBytes`, `stack` and `refs` 4 bytes per slot of
 * it. Current lengths are never checked (another thread may grow the pool).
 */
const sharedPoolOk = (p: unknown, slotBytes: number): boolean => {
  if (!isObj(p) || p['shared'] !== true || p['slotBytes'] !== slotBytes) return false;
  const { data, ctl, stack, refs } = p as unknown as PoolHandles;
  if (!isShared(data) || !isShared(ctl) || !isShared(stack) || !isShared(refs)) return false;
  if (ctl.byteLength !== 16 || !data.growable || !stack.growable || !refs.growable) return false;
  const max = data.maxByteLength;
  if (!(max > 0 && max % GROW_BYTES === 0 && max % slotBytes === 0)) return false;
  const stackBytes = 4 * (max / slotBytes);
  return stack.maxByteLength === stackBytes && refs.maxByteLength === stackBytes;
};
/**
 * The attach guard (SP4a spec §2.3, ruling P23): a shared store whose nine state buffers (table, epochs, the reclaim
 * buffer of SP4b spec §2.5, and each pool's data, ctl, stack and refs) are `SharedArrayBuffer`s of the documented sizes,
 * and a 4096-entry `pass` table (a private copy on an ArrayBuffer, exempt from the kind rule).
 */
const storeHandlesOk = (h: unknown): boolean =>
  isObj(h) && h['shared'] === true
  && isShared(h['table']) && h['table'].byteLength === COLUMN_TABLE_BYTES
  && isShared(h['epochs']) && h['epochs'].byteLength === 4 * EPOCH_CELL_COUNT
  && isShared(h['reclaim']) && h['reclaim'].byteLength === RECLAIM_BYTES
  && sharedPoolOk(h['blocks'], BLOCK_SLOT_BYTES) && sharedPoolOk(h['bytes'], BYTE_SLOT_BYTES)
  && h['pass'] instanceof Uint8Array && h['pass'].length === STATE_TABLE_SIZE;

/** A worker's reclaim thread (SP4b spec §2.5): 1 … 15 (0 is the main thread). */
const isWorkerThread = (t: unknown): boolean => isInt(t) && t >= 1 && t < RECLAIM_THREADS;
/** `protoOnly` absent, or a boolean on a terrain job (SP4b spec §3.7). */
const protoOnlyOk = (m: Record<string, unknown>): boolean =>
  m['protoOnly'] === undefined || (m['type'] === 'terrain' && typeof m['protoOnly'] === 'boolean');
/** `revealDone` absent, or a number on a meshColumn job (SP7b spec §4.1; its range is the handler's BAD_ARGS). */
const revealDoneOk = (m: Record<string, unknown>): boolean =>
  m['revealDone'] === undefined || (m['type'] === 'meshColumn' && typeof m['revealDone'] === 'number');
/** Every value's state (`value >>> 8`) below the registry's `stateCount`. */
const diffStatesOk = (value: Uint32Array): boolean => {
  const n = REGISTRY.stateCount;
  for (let k = 0; k < value.length; k++) if (value[k]! >>> 8 >= n) return false;
  return true;
};
/**
 * `diff` absent, or on a decorate job (SP5a spec §2.5): a `Uint8Array` `sy`, `Uint16Array` `idx` and `Uint32Array`
 * `value` of one length, each `sy` < 24, `idx` < 4096 and state a registry state.
 */
const diffOk = (m: Record<string, unknown>): boolean => {
  const d = m['diff'];
  if (d === undefined) return true;
  if (m['type'] !== 'decorate' || !isObj(d)) return false;
  const { sy, idx, value } = d;
  return sy instanceof Uint8Array && idx instanceof Uint16Array && value instanceof Uint32Array
    && idx.length === sy.length && value.length === sy.length && diffEntriesOk(sy, idx) && diffStatesOk(value);
};

/** Validates a message sent to a worker; null when malformed. */
export function parseToWorker(m: unknown): ToWorker | null {
  if (!isObj(m)) return null;
  switch (m['type']) {
    case 'configure':
      return isInt(m['epoch']) && typeof m['seedText'] === 'string' && m['seedText'].trim() !== '' && 'params' in m && isEpochCells(m['epochs']) ? (m as unknown as ConfigureMsg) : null;
    case 'mapTile': {
      const level = m['level'];
      if (!scopedOk(m) || !isLayerId(m['layer'])) return null;
      if (!isInt(level) || !LEVELS.includes(level) || !tileOk(m['tx'], level) || !tileOk(m['tz'], level)) return null;
      const y = m['y'];
      if (m['layer'] === 'caveBiome' ? !(isInt(y) && y >= -64 && y <= 319) : y !== undefined) return null;
      return m as unknown as MapTileMsg;
    }
    case 'point': {
      const y = m['y'];
      if (y !== undefined && !(isInt(y) && y >= -64 && y <= 319)) return null;
      return scopedOk(m) && isFiniteNum(m['x']) && isFiniteNum(m['z']) && pointInWindow(m['x'], m['z']) ? (m as unknown as PointMsg) : null;
    }
    case 'spawn':
      return scopedOk(m) ? (m as unknown as SpawnMsg) : null;
    case 'stats':
      return statsOk(m) ? (m as unknown as StatsMsg) : null;
    case 'slice':
      return scopedOk(m) && SLICE_KEYS.every((k) => typeof m[k] === 'number') ? (m as unknown as SliceMsg) : null;
    case 'surfaceProbe':
      return scopedOk(m) && VOXEL_KEYS.every((k) => typeof m[k] === 'number') ? (m as unknown as SurfaceProbeMsg) : null;
    case 'selftest':
      return isInt(m['jobId']) && typeof m['key'] === 'string' ? (m as unknown as SelftestMsg) : null;
    case 'fieldSlice':
      return fieldSliceOk(m) ? (m as unknown as FieldSliceMsg) : null;
    case 'fieldProbe':
      return fieldProbeOk(m) ? (m as unknown as FieldProbeMsg) : null;
    case 'attach':
      return storeHandlesOk(m['handles']) && isWorkerThread(m['thread']) ? (m as unknown as AttachMsg) : null;
    case 'terrain': case 'decorate': case 'light': case 'meshColumn':
      return scopedOk(m) && isColumn(m['cx'], m['cz']) && protoOnlyOk(m) && revealDoneOk(m) && diffOk(m) ? (m as unknown as WorldJobMsg) : null;
    case 'landing':
      return scopedOk(m) && isInt(m['x']) && isInt(m['z']) ? (m as unknown as LandingMsg) : null;
    case 'findCave':
      return scopedOk(m) && FIND_KEYS.every((k) => typeof m[k] === 'number') && (m['biome'] === undefined || typeof m['biome'] === 'number')
        ? (m as unknown as FindCaveMsg) : null;
    default:
      return null;
  }
}

const CAVE_FOUND_REASONS: readonly string[] = ['found', 'radius', 'budget', 'stopped'];
const YAWS: readonly number[] = [0, 90, 180, 270];

/** Why a job reply's body (jobId aside) fails its guard, or null. */
type ReplyCheck = (m: Record<string, unknown>) => string | null;
const epochProblem = (m: Record<string, unknown>): string | null => (isInt(m['epoch']) ? null : 'epoch is not an integer');
const all = (...checks: ReadonlyArray<string | null>): string | null => checks.find((c) => c !== null) ?? null;

const tileCheck: ReplyCheck = (m) => {
  const ids = m['ids'];
  return all(epochProblem(m),
    m['rgba'] instanceof ArrayBuffer && m['rgba'].byteLength === 256 * 256 * 4 ? null : 'rgba is not an ArrayBuffer of 262144 bytes',
    ids === undefined || (ids instanceof ArrayBuffer && ids.byteLength === 256 * 256) ? null : 'ids is not an ArrayBuffer of 65536 bytes');
};
const statsCheck: ReplyCheck = (m) => {
  // The pool checks the length against the request's args.len (the protocol does not import metrics).
  const data = m['data'];
  return all(epochProblem(m), isStatsKind(m['kind']) ? null : `kind ${String(m['kind'])} is not a stats kind`,
    data instanceof ArrayBuffer && data.byteLength > 0 && data.byteLength % 8 === 0 ? null : 'data is not an ArrayBuffer of whole Float64 values');
};
const sliceCheck: ReplyCheck = (m) => {
  const from = m['from'];
  const to = m['to'];
  if (typeof from !== 'number' || typeof to !== 'number' || sliceRangeProblem(from, to) !== null) return `range [${String(from)}, ${String(to)}) is not a slice range`;
  const n = (to - from) * SLICE_ROWS;
  return all(epochProblem(m),
    m['blocks'] instanceof ArrayBuffer && m['blocks'].byteLength === 2 * n ? null : `blocks is not an ArrayBuffer of ${2 * n} bytes`,
    m['fluid'] instanceof ArrayBuffer && m['fluid'].byteLength === n ? null : `fluid is not an ArrayBuffer of ${n} bytes`,
    m['cave'] instanceof ArrayBuffer && m['cave'].byteLength === n ? null : `cave is not an ArrayBuffer of ${n} bytes`);
};
const surfaceProbeCheck: ReplyCheck = (m) => {
  const path = m['path'];
  const state = m['state'];
  return all(epochProblem(m), isInt(state) && state >= 0 ? null : 'state is not a non-negative integer',
    Array.isArray(path) && path.every((id) => typeof id === 'string') ? null : 'path is not an array of strings');
};
const bufferProblem = (name: string, v: unknown, bytes: number): string | null =>
  bytes === 0 ? (v === null ? null : `${name} is not null`)
    : !(v instanceof ArrayBuffer) ? `${name} is not an ArrayBuffer`
      : v.byteLength !== bytes ? `${name} of ${v.byteLength} bytes, expected ${bytes}` : null;
const fieldSliceCheck: ReplyCheck = (m) => {
  const { n, field, from, to } = m;
  if (typeof n !== 'number' || !NS.includes(n)) return `n ${String(n)} is not a slice size (${NS.join(', ')})`;
  if (typeof field !== 'string' || !SLICE_FIELDS.includes(field)) return `field ${String(field)} is not a slice field`;
  if (!isInt(from) || !isInt(to) || from < 0 || from >= to || to > n) return `samples [${String(from)}, ${String(to)}) are not integers with 0 ≤ from < to ≤ ${n}`;
  const b = fieldSliceBytes(n, field as SliceField, to - from);
  return all(epochProblem(m), bufferProblem('values', m['values'], b.values), bufferProblem('fluid', m['fluid'], b.fluid),
    bufferProblem('aquifer', m['aquifer'], b.aquifer));
};
const COLUMN_DONE_JOBS: readonly string[] = ['terrain', 'decorate', 'light'];
/** Bytes of a light job's or a mesh payload's 3 × 3 versions (Int32 × 18) and of a payload's connectivity (Uint16 × 24). */
const VERSIONS_BYTES = 72;
const CONNECTIVITY_BYTES = 48;
/** Bytes per row of a payload's table (Int32 × `ROW_INTS`) and of its spheres (Float32 × 4). */
const ROW_BYTES = 24;
const SPHERE_BYTES = 16;
/** Bytes per listed quad of `reveal` (Uint32 × 2) and of `revealOrder` (Uint16), and of a listing payload's `revealMax` (Uint16 × 18) and `revealLinks` (Uint32 × 2). */
const REVEAL_QUAD_BYTES = 8;
const REVEAL_ORDER_BYTES = 2;
const REVEAL_MAX_BYTES = 36;
const REVEAL_LINKS_BYTES = 8;
/** The column and the time a world reply carries. */
const columnProblem = (m: Record<string, unknown>): string | null =>
  all(epochProblem(m), isColumn(m['cx'], m['cz']) ? null : `cx, cz (${String(m['cx'])}, ${String(m['cz'])}) is not a column of the world window`,
    isFiniteNum(m['ms']) && m['ms'] >= 0 ? null : 'ms is not a finite non-negative number');
const columnDoneCheck: ReplyCheck = (m) => {
  const job = m['job'];
  if (typeof job !== 'string' || !COLUMN_DONE_JOBS.includes(job)) return `job ${String(job)} is not terrain, decorate or light`;
  return all(columnProblem(m), bufferProblem('versions', m['versions'], job === 'light' ? VERSIONS_BYTES : 0));
};
/** Why `v` is not an ArrayBuffer of a whole number of `unit`-byte items, or null. */
const unitsProblem = (name: string, v: unknown, unit: number): string | null =>
  v instanceof ArrayBuffer && v.byteLength % unit === 0 ? null : `${name} is not an ArrayBuffer of a multiple of ${unit} bytes`;
/** Why `v` is not an ArrayBuffer of exactly `bytes` bytes (0 included), or null. */
const exactProblem = (name: string, v: unknown, bytes: number): string | null =>
  v instanceof ArrayBuffer && v.byteLength === bytes ? null : `${name} is not an ArrayBuffer of ${bytes} bytes`;
const meshColumnCheck: ReplyCheck = (m) => {
  const shape = all(columnProblem(m),
    exactProblem('versions', m['versions'], VERSIONS_BYTES), exactProblem('connectivity', m['connectivity'], CONNECTIVITY_BYTES),
    unitsProblem('position', m['position'], 4), unitsProblem('data', m['data'], 4), unitsProblem('index', m['index'], 4),
    unitsProblem('rows', m['rows'], ROW_BYTES), unitsProblem('reveal', m['reveal'], REVEAL_QUAD_BYTES),
    unitsProblem('revealOrder', m['revealOrder'], REVEAL_ORDER_BYTES), unitsProblem('revealVoxels', m['revealVoxels'], 4),
    unitsProblem('revealMax', m['revealMax'], 2), unitsProblem('revealLinks', m['revealLinks'], 4));
  if (shape !== null) return shape;
  const r = m as unknown as MeshColumnResultMsg;
  // One Uint8 × 4 position and one Uint32 data word per vertex; one sphere per row; each row's pass 0 … 3, the X-ray's
  // pass 3 included (SP6a spec §5.1; `payloadProblem`). One revealOrder entry per listed quad; revealMax and revealLinks
  // empty or whole, as `payloadProblem` then checks against the lists (rulings P23).
  const listing = r.revealMax.byteLength !== 0;
  return all(r.position.byteLength === r.data.byteLength ? null : `position (${r.position.byteLength} bytes) and data (${r.data.byteLength} bytes) hold different vertex counts`,
    exactProblem('spheres', r.spheres, SPHERE_BYTES * (r.rows.byteLength / ROW_BYTES)),
    exactProblem('revealOrder', r.revealOrder, REVEAL_ORDER_BYTES * (r.reveal.byteLength / REVEAL_QUAD_BYTES)),
    exactProblem('revealMax', r.revealMax, listing ? REVEAL_MAX_BYTES : 0),
    exactProblem('revealLinks', r.revealLinks, listing ? REVEAL_LINKS_BYTES : 0))
    ?? payloadProblem(payloadOfMeshResult(r));
};
/** Why a point result's optional `caveBiome` is not `{ id: an integer 0-255, depth: a finite number }`, or null. */
const caveBiomeProblem = (m: Record<string, unknown>): string | null => {
  if (!('caveBiome' in m)) return null;
  const c = m['caveBiome'];
  return isObj(c) && isInt(c['id']) && c['id'] >= 0 && c['id'] <= 255 && isFiniteNum(c['depth']) ? null : 'caveBiome is not { id: an integer 0-255, depth: a finite number }';
};
/** Each job reply's body check; a reply type absent here (ready) has no job. */
const REPLY_CHECKS: Readonly<Record<string, ReplyCheck>> = Object.freeze({
  tile: tileCheck,
  pointResult: (m) => all(epochProblem(m), isObj(m['fields']) ? null : 'fields is not an object', caveBiomeProblem(m)),
  selftestResult: (m) => (typeof m['key'] === 'string' && (m['actual'] === null || typeof m['actual'] === 'string') && (m['error'] === null || typeof m['error'] === 'string')
    ? null : 'key, actual or error is not a string (or null)'),
  spawnResult: (m) => all(epochProblem(m), isObj(m['spawn']) ? null : 'spawn is not an object'),
  statsResult: statsCheck,
  sliceResult: sliceCheck,
  surfaceProbeResult: surfaceProbeCheck,
  fieldSliceResult: fieldSliceCheck,
  fieldProbeResult: (m) => all(epochProblem(m), typeof m['value'] === 'number' ? null : 'value is not a number'),
  columnDone: columnDoneCheck,
  meshColumnResult: meshColumnCheck,
  landingResult: (m) => {
    const water = m['water'];
    return all(epochProblem(m), isInt(m['surface']) ? null : 'surface is not an integer',
      water === -Infinity || isFiniteNum(water) ? null : 'water is not a finite number or −∞');
  },
  caveFound: (m) => {
    const reason = m['reason'];
    const hit = m['hit'];
    if (typeof reason !== 'string' || !CAVE_FOUND_REASONS.includes(reason)) return `reason ${String(reason)} is not found, radius, budget or stopped`;
    if (reason !== 'found') return all(epochProblem(m), hit === null ? null : `hit is not null with reason ${reason}`);
    if (!isObj(hit)) return all(epochProblem(m), 'hit is not an object with reason found');
    const { x, y, z, yaw } = hit;
    return all(epochProblem(m),
      isInt(x) && isInt(z) && pointInWindow(x, z) && isInt(y) && y > -64 && y <= 319 ? null : 'hit is not an integer voxel of the world above y −64',
      typeof yaw === 'number' && YAWS.includes(yaw) ? null : 'hit.yaw is not 0, 90, 180 or 270');
  },
  error: (m) => (m['epoch'] === null || isInt(m['epoch'])) && typeof m['code'] === 'string' && Object.hasOwn(ERROR_CODES, m['code']) && typeof m['message'] === 'string'
    ? null : 'epoch, code or message is malformed',
});

/**
 * Validates a worker reply: the reply; `{bad, jobId, reason}` when its envelope (a job reply type and an integer jobId)
 * reads but its body fails the guard (SP3d spec §5.1); null otherwise (not an object, an unknown type, no readable jobId,
 * a malformed ready).
 */
export function parseFromWorker(m: unknown): FromWorker | BadReply | null {
  if (!isObj(m)) return null;
  const type = m['type'];
  if (type === 'ready') return isInt(m['epoch']) && isObj(m['stageHashes']) && typeof m['genKey'] === 'string' ? (m as unknown as ReadyMsg) : null;
  if (type === 'attached') return m as unknown as AttachedMsg;
  if (typeof type !== 'string' || !Object.hasOwn(REPLY_CHECKS, type)) return null;
  const jobId = m['jobId'];
  if (type === 'error' && jobId === null) return REPLY_CHECKS[type]!(m) === null ? (m as unknown as ErrorMsg) : null;
  if (!isInt(jobId)) return null;
  const reason = REPLY_CHECKS[type]!(m);
  return reason === null ? (m as unknown as FromWorker) : { bad: true, jobId, reason: `${type}: ${reason}` };
}

/**
 * The column payload of a `meshColumnResult` (SP4a spec §5.8): whole-buffer typed views over its twelve transferred
 * buffers (ruling P27), its rows of every pass (the X-ray's pass 3 included, SP6a spec §5.1) as they came, and its
 * reveal lists (SP7b spec §4.1). The byte lengths must already be whole items (the reply guard checks them first).
 */
export function payloadOfMeshResult(m: MeshColumnResultMsg): ColumnMeshPayload {
  return {
    cx: m.cx, cz: m.cz,
    versions: new Int32Array(m.versions), connectivity: new Uint16Array(m.connectivity), position: new Uint8Array(m.position),
    data: new Uint32Array(m.data), index: new Uint32Array(m.index), rows: new Int32Array(m.rows), spheres: new Float32Array(m.spheres),
    reveal: new Uint32Array(m.reveal), revealOrder: new Uint16Array(m.revealOrder), revealVoxels: new Uint32Array(m.revealVoxels),
    revealMax: new Uint16Array(m.revealMax), revealLinks: new Uint32Array(m.revealLinks),
  };
}

// ---------------------------------------------------------------- the sim worker (SP5a spec §2.1, D17)

export type { Edit, EditRefusal } from '../sim/edits';

/**
 * A batch of voxel edits (§2.1), all or nothing: each at an integer (x, z) of the world window and y −64 … 319, `op`
 * 'set' or 'revert', `value` and `expect` u32 (`state << 8 | fluid`, the state below `REGISTRY.stateCount`). `id` matches
 * the `edited` reply to it.
 */
export interface EditsMsg { readonly type: 'edits'; readonly id: number; readonly edits: readonly Edit[] }
/**
 * A batch's packed form (SP5c spec §10.4, D28's lever 1): edit k at `xyz[3k]`, `xyz[3k + 1]`, `xyz[3k + 2]` (x, y, z),
 * `value[k]`, `expect[k]` and `revert[k]`, four typed arrays the client transfers, so a bulk batch's post clones no
 * object per edit. `revert[k]` is the edit's flags byte (SP7c spec §6.1, D12; SP7e spec §6.3): bit 0 a `revert` (else a
 * `set`), bit 1 (`PACKED_STILL`) `still`, bit 2 (`PACKED_TOOL`) `tool`, bit 3 (`PACKED_GENERATED`) `generatedExpect`; a
 * packed batch carries no other per-edit field, so a click (`looseFluid`, `bucket`) is never packed (clicks are 1-2
 * edits, below `PACKED_MIN_EDITS`). The guard checks every element as it checks an `Edit`, the flags byte at most 15.
 */
export interface PackedEdits {
  readonly xyz: Int32Array;
  readonly value: Uint32Array;
  readonly expect: Uint32Array;
  readonly revert: Uint8Array;
}
/** An `edits` batch in its packed form (D28's lever 1): the sim applies `unpackEdits(packed)`, as `EditsMsg`'s edits. */
export interface PackedEditsMsg { readonly type: 'edits'; readonly id: number; readonly packed: PackedEdits }
/**
 * The shortest batch the client posts packed: a bulk batch (`ui/world/editPath.ts`'s `BULK_MIN_EDITS`, a cut, paste or
 * move and their undo); a click's one or two edits go as objects.
 */
export const PACKED_MIN_EDITS = 3;

/** Bit 1 of a packed edit's flags byte (`PackedEdits.revert`): the edit is `still` (SP7c spec §6.1, D12). */
export const PACKED_STILL = 2;
/** Bit 2 of a packed edit's flags byte: the edit is a tool's (`tool`, SP7e spec §6.3). */
export const PACKED_TOOL = 4;
/** Bit 3 of a packed edit's flags byte: the edit expects the generated value (`generatedExpect`, SP7e spec §6.3). */
export const PACKED_GENERATED = 8;
/** Every bit of the flags byte: the most it may be. */
const PACKED_FLAGS = 1 | PACKED_STILL | PACKED_TOOL | PACKED_GENERATED;

/**
 * `edits` in their packed form, in fresh arrays (transferable); a `looseFluid` or `bucket` edit throws (`RangeError`:
 * the form has no bit for either, and clicks are never bulk).
 */
export function packEdits(edits: readonly Edit[]): PackedEdits {
  const n = edits.length;
  const xyz = new Int32Array(3 * n);
  const value = new Uint32Array(n);
  const expect = new Uint32Array(n);
  const revert = new Uint8Array(n);
  for (let k = 0; k < n; k++) {
    const e = edits[k]!;
    xyz[3 * k] = e.x;
    xyz[3 * k + 1] = e.y;
    xyz[3 * k + 2] = e.z;
    value[k] = e.value;
    expect[k] = e.expect;
    if (e.looseFluid === true) throw new RangeError(`packEdits: edit ${k} is looseFluid (a click is never packed)`);
    if (e.bucket !== undefined) throw new RangeError(`packEdits: edit ${k} is a bucket's (a click is never packed)`);
    revert[k] = (e.op === 'revert' ? 1 : 0) | (e.still === true ? PACKED_STILL : 0)
      | (e.tool === true ? PACKED_TOOL : 0) | (e.generatedExpect === true ? PACKED_GENERATED : 0);
  }
  return { xyz, value, expect, revert };
}

/** The edits a packed batch holds, in order (the sim's side of `packEdits`). */
export function unpackEdits(p: PackedEdits): Edit[] {
  const n = p.value.length;
  const out = new Array<Edit>(n);
  for (let k = 0; k < n; k++) {
    const f = p.revert[k]!;
    const e: { -readonly [K in keyof Edit]: Edit[K] } = { x: p.xyz[3 * k]!, y: p.xyz[3 * k + 1]!, z: p.xyz[3 * k + 2]!, op: (f & 1) === 1 ? 'revert' : 'set', value: p.value[k]!, expect: p.expect[k]! };
    if ((f & PACKED_STILL) !== 0) e.still = true;
    if ((f & PACKED_TOOL) !== 0) e.tool = true;
    if ((f & PACKED_GENERATED) !== 0) e.generatedExpect = true;
    out[k] = e;
  }
  return out;
}
/** A request for column (cx, cz)'s DiffStore entries (§2.5); `id` matches the `diff` reply to it. */
export interface DiffRequestMsg { readonly type: 'diff'; readonly id: number; readonly cx: number; readonly cz: number }
/**
 * The saved world's open (SP5b spec §2.3, §3.3, §3.4 step 3; D19, D22): the sim reads every `diffs` record of `worldId`
 * in database `db`, decodes it against `stateTable` (the stored table), remaps it to today's ids and fills its DiffStore,
 * then answers `loaded`. `flushSeq` and `updated` are the stored state's, `genKey` the world record's 16 hex digits (the
 * header genKey of the columns the sim flushes until a `record` replaces it). With `rewrite` (a stored table or a stored
 * schema number that differs from today's; the number: SP7e spec §12.1) the sim writes `worlds` ← `rewrite.world` and,
 * when the stored table is not a prefix of today's, every column re-encoded under today's ids and the history ←
 * `rewrite.history` (a whole write: its index and every step, SP5c spec §5), in one transaction before answering.
 * `fluidSim` is the world record's (SP7c §8.2, D38): false for a save from before SP7c, whose water entries without bit 7
 * gain it as they load, their columns marked dirty. `lavaSim` says the same of lava (SP7e §12.3).
 */
export interface LoadMsg {
  readonly type: 'load'; readonly id: number; readonly db: string; readonly worldId: string; readonly flushSeq: number;
  readonly genKey: string; readonly updated: number; readonly stateTable: readonly string[];
  readonly rewrite: { readonly world: WorldRecord; readonly history: HistoryWrite | null } | null;
  readonly fluidSim: boolean;
  readonly lavaSim: boolean;
}
/**
 * A save of the open world (SP5b spec §3.2, D18): the sim writes its dirty columns, `state` (its `flushSeq` the sim's:
 * the last committed + 1), the history when given and a pending `record`, in one transaction, and answers `flushed`. The
 * history is a `HistoryWrite` (SP5c spec §5, D28's lever 3): its index and only the steps whose records the page does
 * not know to be stored, so a flush after a large step or after the open carries no step already saved. `atStepEnd`
 * (SP7c §4.2, §5.5; Task 45h's review I1): the autosave timer's flush may wait for the open water step's commit (at most
 * a step's ticks), so it never splits a step; without it (the hide, close and leave flushes, `flushNow`) the sim commits
 * an open step at once and writes.
 */
export interface FlushMsg {
  readonly type: 'flush'; readonly id: number; readonly state: StateRecord; readonly history: HistoryWrite | null;
  readonly atStepEnd?: boolean;
}
/**
 * The open world's changed record (SP5b spec §3.1, §3.6): after an Apply or the older-generator open. No reply: the next
 * flush writes it, and its genKey heads every column flushed from now on (D21).
 */
export interface RecordMsg { readonly type: 'record'; readonly world: WorldRecord }
/**
 * The automatic backup's copy request (SP5b spec §3.6, D11, D26): in one transaction the sim writes the pending flush
 * (its dirty columns, with `state` and `history`, which is always a whole write, every step with its record: the sim
 * keeps none of its own) and
 * then the copy under `newId`: `newWorld` (the page's kept record with the copy's id, name and `backupOf`), `state` and
 * `history` under the new id, `state.updated` the original's last committed one, and every column of the DiffStore. A
 * backup arriving while a flush is in flight waits like a flush, absorbing a queued one. Answered `backedUp`.
 */
export interface BackupMsg {
  readonly type: 'backup'; readonly id: number; readonly newWorld: WorldRecord; readonly newId: string;
  readonly state: StateRecord; readonly history: HistoryWrite;
}
/**
 * A read of the box of w × h × d voxels from (x0, y0, z0) (SP5c spec §3.3, D22), answered `copied`: integers, each size
 * 1 … `MAX_COPY_SIDE`, `gen` a boolean (also the generated values). A box reaching outside the world is not malformed:
 * the sim answers it `outside`, so a ghost aimed past the world's edge never ends editing.
 */
export interface CopyMsg {
  readonly type: 'copy'; readonly id: number; readonly x0: number; readonly y0: number; readonly z0: number;
  readonly w: number; readonly h: number; readonly d: number; readonly gen: boolean;
}
/**
 * The camera's column and the simulation distance in effect (SP7c spec §5.1, §7; D23): posted when either changes, after
 * the page took the new disc's holds. The sim sets its disc and answers `viewed` with `seq` (an integer ≥ 0); `cx`, `cz`
 * a column in the window, `simDistance` an integer `SIM_MIN` … `RD_MAX` (2 … 16).
 */
export interface ViewMsg { readonly type: 'view'; readonly seq: number; readonly cx: number; readonly cz: number; readonly simDistance: number }
/**
 * A terrain Apply that regenerates columns starts (SP7c spec §8.3, D23): the sim stops ticking and drops every tick and
 * every class (SP7e spec §12.4); before the first `simResume` it drops nothing. No reply.
 */
export interface SimPauseMsg { readonly type: 'simPause' }
/**
 * The generator's seed text and params (SP7c spec §5.1, §8.3; D23, D29, Spec correction 3), guarded as `configure`'s
 * (a non-blank `seedText`, `params` present; the schema's check is the sim's, `BAD_PARAMS`): on every route with a sim,
 * the first at the first entry's reveal (rulings R63), then after each Apply. The sim builds its generator context from
 * them and ticks from the first; a `load` and edits before it still apply and schedule. No reply.
 */
export interface SimResumeMsg { readonly type: 'simResume'; readonly seedText: string; readonly params: unknown }
/**
 * What the main thread sends the sim: its store once, as thread 15 (an `AttachMsg` with `thread` 15 only), a saved
 * world's `load` (SP5b), then edits, diff requests and volume reads (`copy`, SP5c), and in a saved world `flush`,
 * `record` and `backup`; from SP7c `simResume` (the first at the first entry's reveal) and the tick loop's `view` and
 * `simPause`.
 */
export type ToSim = AttachMsg | LoadMsg | EditsMsg | PackedEditsMsg | DiffRequestMsg | CopyMsg | FlushMsg | RecordMsg | BackupMsg | ViewMsg | SimPauseMsg | SimResumeMsg;
/**
 * A batch's outcome (§2.1; `sim/edits.ts`'s `EditResult`): `prev[k]` and `next[k]` edit k's entry before and after it
 * (0xFFFFFFFF for none), `dirty` the colKeys to remesh (§2.6), `entryAdded` and `entryRemoved` the colKeys that
 * gained their first entry or lost their last in the batch (SP5b D20; both empty on a refusal); each array transferred.
 * `limboMax` and `subBatchMaxMs` are the sub-batches' figures (SP5c spec §3.2): the most entries in the sim thread's
 * limbo at the end of a sub-batch, and the longest sub-batch in ms (L12 records both per operation, §10.4).
 * SP7d (spec §9.3, D23): `gathered` holds x, y, z of each voxel the bucket's take gathered, in take order, and
 * `gatheredPrev[i]`, `gatheredNext[i]` voxel i's entry before and after, as `prev`/`next`; length 0 on every batch that
 * gathers nothing, at most `GATHER_MAX_VOXELS − 1` voxels; each transferred.
 * SP7e (spec §14): `pending` is the sim's queue after the batch (`FluidSim.pendingCount`), refused or not.
 * SP7e (spec §7.7): `takenFluid` (a fluid type, 0 … 2) and `takenEighths` (0 … 8) are what a one-edit batch that is an
 * empty bucket's take gave the bucket, one refused `permanent` included (the fluid it met and 8); 0 and 0 otherwise.
 */
export interface EditedMsg {
  readonly type: 'edited'; readonly id: number; readonly prev: Uint32Array; readonly next: Uint32Array; readonly dirty: Float64Array;
  readonly entryAdded: Float64Array; readonly entryRemoved: Float64Array; readonly refused: EditRefusal | null;
  readonly relightMs: number; readonly editMs: number; readonly limboMax: number; readonly subBatchMaxMs: number;
  readonly gathered: Int32Array; readonly gatheredPrev: Uint32Array; readonly gatheredNext: Uint32Array;
  readonly pending: number;
  readonly takenFluid: number; readonly takenEighths: number;
}
/**
 * Column (cx, cz)'s entries in canonical order (§2.4, §2.5): section `sy` (0 … 23), voxel `idx` (0 … 4095) and its
 * value, transferred; zero-length arrays when the column holds none (ruling R9).
 */
export interface DiffMsg {
  readonly type: 'diff'; readonly id: number; readonly cx: number; readonly cz: number;
  readonly sy: Uint8Array; readonly idx: Uint16Array; readonly value: Uint32Array;
}
/**
 * A `load`'s answer (SP5b spec §3.3, D20): `entryCols` the colKeys of the columns holding entries after the load (the
 * client's whole entry set, transferred), `entries` the entries over them, `unknownStates` the entries whose stored
 * state no longer exists (now air), `skippedColumns` the records that failed to decode, `decodeMs` the decode, remap and
 * DiffStore fill (ruling P12).
 */
export interface LoadedMsg {
  readonly type: 'loaded'; readonly id: number; readonly entryCols: Float64Array; readonly entries: number;
  readonly unknownStates: number; readonly skippedColumns: number; readonly decodeMs: number;
}
/**
 * A `flush`'s answer (SP5b spec §3.2, §3.3): committed, with the `flushSeq` written, the columns put or deleted and their
 * bytes, `syncMs` the synchronous part (take, encode, batch) and `commitMs` the write until it settled; or not, with the
 * KV's status and error name (D14 tells a full disk, `QuotaExceededError`, from a closed connection). A flush that a
 * newer one replaced while queued is answered with that one's outcome (ruling P4).
 */
export type FlushedMsg =
  | {
    readonly type: 'flushed'; readonly id: number; readonly ok: true; readonly flushSeq: number; readonly columns: number; readonly bytes: number;
    readonly syncMs: number; readonly commitMs: number;
  }
  | { readonly type: 'flushed'; readonly id: number; readonly ok: false; readonly status: 'abort' | 'closed'; readonly errorName: string | null };
/**
 * A `backup`'s answer (SP5b spec §3.3, §3.6): the copy and the pending flush committed (`error` null), or neither, with
 * `error` the KV's error name (`QuotaExceededError` for a full disk), or `'closed'` for a closed connection.
 */
export interface BackedUpMsg { readonly type: 'backedUp'; readonly id: number; readonly ok: boolean; readonly error: string | null }
/**
 * A `copy`'s answer (SP5c spec §3.3; `sim/edits.ts`'s `VolumeRead`): `values` the box's `state << 8 | fluid` in index
 * order `(y · d + z) · w + x` and, when asked, `generated` the cells' generated values, transferred, with `why` null;
 * or both null with `why` `'outside'` (nothing read) or `'unloaded'` (a column not Published, or its proto gone).
 */
export interface CopiedMsg {
  readonly type: 'copied'; readonly id: number; readonly values: Uint32Array | null; readonly generated: Uint32Array | null;
  readonly why: 'outside' | 'unloaded' | null;
}
/** A `view`'s answer (SP7c spec §5.1): the sim re-parked by the new disc, so the page may release the old holds. */
export interface ViewedMsg { readonly type: 'viewed'; readonly seq: number }
/**
 * The ticks' changes (SP7c spec §5.1, D23): unsolicited, no id, posted at most every `SIM_POST_MS` when something
 * changed and before any reply, and once more, with no column in it, when a tick empties a queue whose last count told
 * was above 0 (SP7e spec §14). `dirty` the colKeys to remesh; `entryAdded`/`entryRemoved` the colKeys whose entries
 * appeared or went since the last post, as `edited` carries them; `ticks` the ticks run since the last post, `tickP95Ms`
 * the busy ticks' p95 over the last 2 s (held ticks included, §2.3), `updates` and `deferred` the most of a tick since
 * the last post (rulings R59: a post follows a step's commit, so they show the step's peak; the last post's with no
 * such tick since; a quiet or nothing-due tick ends the window, its values kept, rulings R62, R65), `parked` the
 * parked entries now and `tps` the effective ticks per second. `busyMs`, `busyHeld` and `busyAgoMs` the busy ticks
 * (updates > 0, or held) run since the last post, oldest first: each one's duration, ms, 1 when it was held, else 0,
 * and its age at the post, ms (at most the newest 128 when more ran; SP7c spec §12.3: the page's whole-flood tick
 * p95, the user's reading (c) of 2026-12-10; the first post can carry busy ticks from long before it, so a reader
 * keeps its window's by their age, rulings R62). `pending` the sim's queue at the post (`FluidSim.pendingCount`; the
 * parked entries are not in it).
 */
export interface TickedMsg {
  readonly type: 'ticked'; readonly dirty: Float64Array; readonly entryAdded: Float64Array; readonly entryRemoved: Float64Array;
  readonly ticks: number; readonly tickP95Ms: number; readonly updates: number; readonly deferred: number; readonly parked: number; readonly tps: number;
  readonly pending: number; readonly busyMs: Float64Array; readonly busyHeld: Uint8Array; readonly busyAgoMs: Float64Array;
}
/**
 * What the sim answers; an `error`'s `jobId` is the id of the message it answers (null when unreadable or unsolicited),
 * its `epoch` null. `ticked` is unsolicited (SP7c).
 */
export type FromSim = AttachedMsg | LoadedMsg | EditedMsg | DiffMsg | CopiedMsg | FlushedMsg | BackedUpMsg | ErrorMsg | ViewedMsg | TickedMsg;

/** Every `EditRefusal` (a record, so a new refusal cannot be left out of the reply guard). */
const EDIT_REFUSALS: Readonly<Record<EditRefusal, true>> = Object.freeze({
  unloaded: true, changed: true, noProto: true, full: true, permanent: true, regenerating: true,
});
const isU32 = (v: unknown): v is number => isInt(v) && v >= 0 && v <= 0xFFFFFFFF;
/**
 * A u32 voxel value whose state (`v >>> 8`) is a registry state: D's guard (`diffStatesOk`) refuses any other, so an
 * entry the sim recorded from one would fail every later D of its column (SIM-3). Its fluid byte has bit 7 only on water
 * or lava (SP7c D37, SP7e §9.5): the column codec refuses it on any other byte, so a flushed entry holding it would make
 * its column unreadable (SP5b PER-1).
 */
const isVoxelValue = (v: unknown): v is number => isU32(v) && v >>> 8 < REGISTRY.stateCount && fluidFlagOk(v & 0xFF);
/** Absent or a boolean: an edit's flags (`looseFluid`, `still`, `tool`, `generatedExpect`). */
const optBool = (v: unknown): boolean => v === undefined || typeof v === 'boolean';
/**
 * One edit of a batch: integer coordinates inside the world, a known op, value and expect u32 with a registry state,
 * `looseFluid` and `still` (SP7c spec §6.1-§6.3), `tool` and `generatedExpect` (SP7e spec §6.3) absent or booleans,
 * `bucket` absent or `'take'` (SP7c spec §6.4).
 */
const editOk = (e: unknown): boolean =>
  isObj(e) && isInt(e['x']) && isInt(e['z']) && pointInWindow(e['x'], e['z']) && isInt(e['y']) && e['y'] >= -64 && e['y'] <= 319
  && (e['op'] === 'set' || e['op'] === 'revert') && isVoxelValue(e['value']) && isVoxelValue(e['expect'])
  && optBool(e['looseFluid']) && optBool(e['still']) && optBool(e['tool']) && optBool(e['generatedExpect'])
  && (e['bucket'] === undefined || e['bucket'] === 'take');

/**
 * A packed batch (D28's lever 1): the four typed arrays, at most `MAX_STEP_EDITS` edits, `xyz` three per edit, and every
 * element as `editOk` checks an edit (x and z in the window, y −64 … 319, the flags byte `revert` 0 … 15, value and
 * expect voxel values).
 */
const packedOk = (p: unknown): boolean => {
  if (!isObj(p)) return false;
  const { xyz, value, expect, revert } = p;
  if (!(xyz instanceof Int32Array) || !(value instanceof Uint32Array) || !(expect instanceof Uint32Array) || !(revert instanceof Uint8Array)) return false;
  const n = value.length;
  if (n > MAX_STEP_EDITS || xyz.length !== 3 * n || expect.length !== n || revert.length !== n) return false;
  for (let k = 0; k < n; k++) {
    const y = xyz[3 * k + 1]!;
    if (!pointInWindow(xyz[3 * k]!, xyz[3 * k + 2]!) || y < -64 || y > 319 || revert[k]! > PACKED_FLAGS || !isVoxelValue(value[k]) || !isVoxelValue(expect[k])) return false;
  }
  return true;
};

const isGenKeyHex = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f]{16}$/.test(v);
/** A step id of a `HistoryWrite`: an integer 0 … 2^32 − 1 (`STEP_ID_LIMIT`, so a world's steps lie in `worldRange`). */
const isStepId = (v: unknown): boolean => isInt(v) && v >= 0 && v < 2 ** 32;
/**
 * A `HistoryWrite` (SP5c spec §5, D28's lever 3): a string `worldId`, `done` and `undone` arrays of step ids with no id
 * twice, and `steps` an array of `{id, edits}` with an id the index names and an `edits` array (the records were built
 * and normalised on the main thread); `whole` also asks for a step for every id (a backup's, a rewrite's).
 */
const historyWriteOk = (h: unknown, whole: boolean): boolean => {
  if (!isObj(h) || typeof h['worldId'] !== 'string' || !Array.isArray(h['done']) || !Array.isArray(h['undone']) || !Array.isArray(h['steps'])) return false;
  const ids = new Set<unknown>();
  for (const id of [...(h['done'] as unknown[]), ...(h['undone'] as unknown[])]) {
    if (!isStepId(id) || ids.has(id)) return false;
    ids.add(id);
  }
  const carried = new Set<unknown>();
  for (const s of h['steps'] as unknown[]) {
    if (!isObj(s) || !ids.has(s['id']) || carried.has(s['id']) || !Array.isArray(s['edits'])) return false;
    carried.add(s['id']);
  }
  return !whole || carried.size === ids.size;
};

/**
 * A `load`'s scalars, its stored table an array of strings, `fluidSim` and `lavaSim` booleans, and `rewrite` null or
 * `{world, history}` with a string `world.id` and a null or whole `HistoryWrite` history.
 */
const loadOk = (m: Record<string, unknown>): boolean => {
  const rw = m['rewrite'];
  return isInt(m['id']) && typeof m['db'] === 'string' && typeof m['worldId'] === 'string' && isInt(m['flushSeq']) && m['flushSeq'] >= 0
    && isGenKeyHex(m['genKey']) && isFiniteNum(m['updated']) && isStrings(m['stateTable'])
    && typeof m['fluidSim'] === 'boolean' && typeof m['lavaSim'] === 'boolean'
    && (rw === null || (isObj(rw) && isObj(rw['world']) && typeof rw['world']['id'] === 'string' && (rw['history'] === null || historyWriteOk(rw['history'], true))));
};

/**
 * A `flush`'s id, its state an object with a string `worldId` and a finite `updated`, its history null or a
 * `HistoryWrite`, and `atStepEnd` absent or a boolean.
 */
const flushOk = (m: Record<string, unknown>): boolean => {
  const st = m['state'];
  const h = m['history'];
  return isInt(m['id']) && isObj(st) && typeof st['worldId'] === 'string' && isFiniteNum(st['updated'])
    && (h === null || historyWriteOk(h, false)) && (m['atStepEnd'] === undefined || typeof m['atStepEnd'] === 'boolean');
};

/**
 * A `backup`'s id, its `newWorld` an object whose string id is `newId` with a 16-hex-digit genKey and a string
 * `backupOf`, its state as a flush's, and its history a whole `HistoryWrite` (a step for every id), never null.
 */
const backupOk = (m: Record<string, unknown>): boolean => {
  const w = m['newWorld'];
  const st = m['state'];
  return isInt(m['id']) && typeof m['newId'] === 'string' && isObj(w) && w['id'] === m['newId'] && isGenKeyHex(w['genKey']) && typeof w['backupOf'] === 'string'
    && isObj(st) && typeof st['worldId'] === 'string' && isFiniteNum(st['updated'])
    && historyWriteOk(m['history'], true);
};

/** A box side of a `copy`: an integer 1 … `MAX_COPY_SIDE`. */
const isCopySide = (v: unknown): boolean => isInt(v) && v >= 1 && v <= MAX_COPY_SIDE;
/**
 * A `copy`'s id and corner integers, its sizes 1 … `MAX_COPY_SIDE`, `gen` a boolean. Whether the box lies in the world
 * is the sim's answer (`outside`), not the guard's: a read is harmless, and an `error` reply would latch the sim.
 */
const copyOk = (m: Record<string, unknown>): boolean =>
  isInt(m['id']) && isInt(m['x0']) && isInt(m['y0']) && isInt(m['z0']) && isCopySide(m['w']) && isCopySide(m['h']) && isCopySide(m['d'])
  && typeof m['gen'] === 'boolean';

/**
 * The simulation distance's range (SP7b spec §8, D10): `SIM_MIN` … `RD_MAX` of `engine/renderDistance.ts`, as literals
 * (`workers/` cannot import `engine/`); a protocol test pins them to those.
 */
const SIM_DISTANCE_MIN = 2;
const SIM_DISTANCE_MAX = 16;
/** A `view`'s sequence number an integer ≥ 0, its column in the window, its simulation distance an integer in range. */
const viewOk = (m: Record<string, unknown>): boolean => {
  const d = m['simDistance'];
  return isInt(m['seq']) && m['seq'] >= 0 && isColumn(m['cx'], m['cz']) && isInt(d) && d >= SIM_DISTANCE_MIN && d <= SIM_DISTANCE_MAX;
};

/** Validates a message sent to the sim; null when malformed. */
export function parseToSim(m: unknown): ToSim | null {
  if (!isObj(m)) return null;
  switch (m['type']) {
    case 'attach':
      return storeHandlesOk(m['handles']) && m['thread'] === SIM_THREAD ? (m as unknown as AttachMsg) : null;
    case 'load':
      return loadOk(m) ? (m as unknown as LoadMsg) : null;
    case 'edits': {
      if (m['packed'] !== undefined) return isInt(m['id']) && m['edits'] === undefined && packedOk(m['packed']) ? (m as unknown as PackedEditsMsg) : null;
      const edits = m['edits'];
      return isInt(m['id']) && Array.isArray(edits) && edits.length <= MAX_STEP_EDITS && edits.every(editOk) ? (m as unknown as EditsMsg) : null;
    }
    case 'diff':
      return isInt(m['id']) && isColumn(m['cx'], m['cz']) ? (m as unknown as DiffRequestMsg) : null;
    case 'copy':
      return copyOk(m) ? (m as unknown as CopyMsg) : null;
    case 'flush':
      return flushOk(m) ? (m as unknown as FlushMsg) : null;
    case 'record': {
      const w = m['world'];
      return isObj(w) && typeof w['id'] === 'string' && isGenKeyHex(w['genKey']) ? (m as unknown as RecordMsg) : null;
    }
    case 'backup':
      return backupOk(m) ? (m as unknown as BackupMsg) : null;
    case 'view':
      return viewOk(m) ? (m as unknown as ViewMsg) : null;
    case 'simPause':
      return m as unknown as SimPauseMsg;
    case 'simResume':
      return typeof m['seedText'] === 'string' && m['seedText'].trim() !== '' && 'params' in m ? (m as unknown as SimResumeMsg) : null;
    default:
      return null;
  }
}

/** Every `sy` below 24 and every `idx` below 4096. */
const diffEntriesOk = (sy: Uint8Array, idx: Uint16Array): boolean => {
  for (let k = 0; k < sy.length; k++) if (sy[k]! >= 24 || idx[k]! >= 4096) return false;
  return true;
};

/** Every value a voxel value of a registry state with bit 7 only on water or lava (SP7e §9.5; `isVoxelValue`). */
const voxelValuesOk = (a: Uint32Array): boolean => {
  const n = REGISTRY.stateCount;
  for (let k = 0; k < a.length; k++) if (a[k]! >>> 8 >= n || !fluidFlagOk(a[k]! & 0xFF)) return false;
  return true;
};
/** A `copied`'s `why`: null (read) or one of the two reasons. */
const COPY_WHYS: readonly unknown[] = [null, 'outside', 'unloaded'];
/**
 * A `copied`'s shape (SP5c spec §3.3): an integer id, `why` one of the three; with `why` null a `Uint32Array` `values` and
 * `generated` null or a `Uint32Array`, every value of both a registry state with bit 7 only on water or lava (SP7c D37,
 * SP7e §9.5); with a reason both null. The lengths, and whether `generated` was asked for, are the client's check (it
 * holds the request).
 */
const copiedOk = (m: Record<string, unknown>): boolean => {
  const { values, generated, why } = m;
  if (!isInt(m['id']) || !COPY_WHYS.includes(why)) return false;
  if (why !== null) return values === null && generated === null;
  return values instanceof Uint32Array && voxelValuesOk(values)
    && (generated === null || (generated instanceof Uint32Array && voxelValuesOk(generated)));
};

/** Validates a reply of the sim; null when malformed (the page treats it as the sim's failure, §2.1). */
export function parseFromSim(m: unknown): FromSim | null {
  if (!isObj(m)) return null;
  switch (m['type']) {
    case 'attached':
      return m as unknown as AttachedMsg;
    case 'loaded': {
      const count = (v: unknown): boolean => isInt(v) && v >= 0;
      return isInt(m['id']) && m['entryCols'] instanceof Float64Array && count(m['entries']) && count(m['unknownStates'])
        && count(m['skippedColumns']) && isFiniteNum(m['decodeMs'])
        ? (m as unknown as LoadedMsg) : null;
    }
    case 'edited': {
      const { prev, next, refused, gathered, gatheredPrev, gatheredNext, takenFluid, takenEighths } = m;
      return isInt(m['id']) && prev instanceof Uint32Array && next instanceof Uint32Array && next.length === prev.length
        && m['dirty'] instanceof Float64Array && m['entryAdded'] instanceof Float64Array && m['entryRemoved'] instanceof Float64Array
        && (refused === null || (typeof refused === 'string' && Object.hasOwn(EDIT_REFUSALS, refused)))
        && isFiniteNum(m['relightMs']) && isFiniteNum(m['editMs'])
        && isFiniteNum(m['limboMax']) && m['limboMax'] >= 0 && isFiniteNum(m['subBatchMaxMs']) && m['subBatchMaxMs'] >= 0
        // SP7d §9.3: 3n positions and n entries before and after, n ≤ GATHER_MAX_VOXELS − 1.
        && gathered instanceof Int32Array && gatheredPrev instanceof Uint32Array && gatheredNext instanceof Uint32Array
        && gatheredNext.length === gatheredPrev.length && gathered.length === 3 * gatheredPrev.length
        && gatheredPrev.length <= GATHER_MAX_VOXELS - 1
        && isInt(m['pending']) && m['pending'] >= 0
        // SP7e §7.7: a fluid type and at most a full block.
        && isInt(takenFluid) && takenFluid >= 0 && takenFluid <= 2 && isInt(takenEighths) && takenEighths >= 0 && takenEighths <= 8
        ? (m as unknown as EditedMsg) : null;
    }
    case 'diff': {
      const { sy, idx, value } = m;
      return isInt(m['id']) && isColumn(m['cx'], m['cz']) && sy instanceof Uint8Array && idx instanceof Uint16Array
        && value instanceof Uint32Array && idx.length === sy.length && value.length === sy.length && diffEntriesOk(sy, idx)
        ? (m as unknown as DiffMsg) : null;
    }
    case 'copied':
      return copiedOk(m) ? (m as unknown as CopiedMsg) : null;
    case 'flushed': {
      const count = (v: unknown): boolean => isInt(v) && v >= 0;
      if (!isInt(m['id'])) return null;
      if (m['ok'] === true) {
        return isInt(m['flushSeq']) && m['flushSeq'] >= 1 && count(m['columns']) && count(m['bytes']) && isFiniteNum(m['syncMs']) && isFiniteNum(m['commitMs'])
          ? (m as unknown as FlushedMsg) : null;
      }
      return m['ok'] === false && (m['status'] === 'abort' || m['status'] === 'closed') && (m['errorName'] === null || typeof m['errorName'] === 'string')
        ? (m as unknown as FlushedMsg) : null;
    }
    case 'backedUp':
      return isInt(m['id']) && ((m['ok'] === true && m['error'] === null) || (m['ok'] === false && typeof m['error'] === 'string'))
        ? (m as unknown as BackedUpMsg) : null;
    case 'error':
      return (m['jobId'] === null || isInt(m['jobId'])) && REPLY_CHECKS['error']!(m) === null ? (m as unknown as ErrorMsg) : null;
    case 'viewed':
      return isInt(m['seq']) && m['seq'] >= 0 ? (m as unknown as ViewedMsg) : null;
    case 'ticked': {
      const count = (v: unknown): boolean => isInt(v) && v >= 0;
      const amount = (v: unknown): boolean => isFiniteNum(v) && v >= 0;
      // The busy ticks: a duration ≥ 0, a held flag 0 or 1 and an age ≥ 0 each, the three arrays of one length.
      const busyOk = (ms: unknown, held: unknown, ago: unknown): boolean =>
        ms instanceof Float64Array && held instanceof Uint8Array && ago instanceof Float64Array && ms.length === held.length && ago.length === ms.length
        && ms.every((v) => amount(v)) && held.every((v) => v <= 1) && ago.every((v) => amount(v));
      return m['dirty'] instanceof Float64Array && m['entryAdded'] instanceof Float64Array && m['entryRemoved'] instanceof Float64Array
        && count(m['ticks']) && amount(m['tickP95Ms']) && count(m['updates']) && count(m['deferred']) && count(m['parked']) && amount(m['tps'])
        && count(m['pending'])
        && busyOk(m['busyMs'], m['busyHeld'], m['busyAgoMs'])
        ? (m as unknown as TickedMsg) : null;
    }
    default:
      return null;
  }
}

// ---------------------------------------------------------------- the painting worker (SP8a spec §4.4)

/** Asks the short-lived painting worker for every tile; it answers once. */
export interface PaintTilesMsg { readonly type: 'paintTiles' }
/** Every tile's layers with their mips, level 0 (32 px) first, the buffers transferred; `ms` is the worker's painting time. */
export interface TilesPaintedMsg { readonly type: 'tilesPainted'; readonly levels: readonly Uint8Array[]; readonly ms: number }
export interface TilesFailedMsg { readonly type: 'tilesFailed'; readonly error: string }

/** 32, 16, 8, 4, 2 and 1 px: `LEVELS` of `textures/paint.ts`, as a literal (nothing here imports `textures`). */
const TILE_LEVELS = 6;

/** A reply of the painting worker, or null. Only the shape is checked: the levels' lengths are the page's check when it makes the array. */
export function parseFromTextures(m: unknown): TilesPaintedMsg | TilesFailedMsg | null {
  if (!isObj(m)) return null;
  if (m['type'] === 'tilesPainted') {
    const levels = m['levels'];
    return Array.isArray(levels) && levels.length === TILE_LEVELS && levels.every((l) => l instanceof Uint8Array) && isFiniteNum(m['ms'])
      ? (m as unknown as TilesPaintedMsg) : null;
  }
  return m['type'] === 'tilesFailed' && typeof m['error'] === 'string' ? (m as unknown as TilesFailedMsg) : null;
}

// ---------------------------------------------------------------- the sounds' worker (SP8c1 spec §4.4)

/** Asks the sounds' worker for one sound; `variant` counts from 0. */
export interface MakeSoundMsg { readonly type: 'makeSound'; readonly id: number; readonly key: string; readonly variant: number }
/** The sound at its level, its buffers transferred; `print` is its fingerprint and `ms` the worker's time. */
export interface SoundMadeMsg {
  readonly type: 'soundMade'; readonly id: number; readonly rate: number; readonly channels: readonly Float32Array[]; readonly print: string; readonly ms: number;
}
/** `id` is the request's, or −1 when it had none. */
export interface SoundFailedMsg { readonly type: 'soundFailed'; readonly id: number; readonly error: string }

/** `Rate` of `audio/types.ts`, as literals (nothing here imports `audio`). */
const SOUND_RATES: readonly unknown[] = [8000, 12000, 16000, 24000, 48000];

/** A reply of the sounds' worker, or null: one or two channels of one length, not empty. */
export function parseFromSounds(m: unknown): SoundMadeMsg | SoundFailedMsg | null {
  if (!isObj(m) || !isInt(m['id'])) return null;
  if (m['type'] === 'soundMade') {
    const channels: unknown = m['channels'];
    if (!Array.isArray(channels) || channels.length < 1 || channels.length > 2) return null;
    const [first] = channels as readonly unknown[];
    const ok = first instanceof Float32Array && first.length > 0 && channels.every((x) => x instanceof Float32Array && x.length === first.length);
    return ok && SOUND_RATES.includes(m['rate']) && typeof m['print'] === 'string' && m['print'] !== '' && isFiniteNum(m['ms'])
      ? (m as unknown as SoundMadeMsg) : null;
  }
  return m['type'] === 'soundFailed' && typeof m['error'] === 'string' ? (m as unknown as SoundFailedMsg) : null;
}

// ---------------------------------------------------------------- the spike's shared store (SP4a spec §1.2 item 6)

/**
 * The store spike's messages (SP4a spec §1.1, §1.2 item 6; ruling P18), outside `ToWorker`: the page posts its store's
 * handles with `spikeWrite`; worker `index` attaches, claims columns (index, 0 … columnsPerWorker − 1), writes 24 dense
 * proto sections into each with `spikeSectionFill` and commits them. After every worker has answered, `spikeCrossRead`
 * asks it to check the columns (cx, 0 … columnsPerWorker − 1) another worker wrote.
 */
export interface SpikeWriteMsg { readonly type: 'spikeWrite'; readonly handles: StoreHandles; readonly index: number; readonly columnsPerWorker: number }
export interface SpikeCrossReadMsg { readonly type: 'spikeCrossRead'; readonly cx: number; readonly columnsPerWorker: number }
export type SpikeStoreToWorker = SpikeWriteMsg | SpikeCrossReadMsg;
/** `blockMiB` and `byteMiB` are the pools' byte lengths this worker sees after its writes. */
export interface SpikeWrittenMsg { readonly type: 'spikeWritten'; readonly index: number; readonly blockMiB: number; readonly byteMiB: number; readonly errors: readonly string[] }
export interface SpikeCrossCheckedMsg { readonly type: 'spikeCrossChecked'; readonly ok: number; readonly total: number; readonly errors: readonly string[] }
export type SpikeStoreFromWorker = SpikeWrittenMsg | SpikeCrossCheckedMsg;

/** A worker's columns lie on one torus row: at most 64 (`TORUS`, world/store/columnTable.ts). */
const SPIKE_COLUMNS_MAX = 64;

const isCount = (v: unknown): v is number => isInt(v) && v >= 1 && v <= SPIKE_COLUMNS_MAX;
const isStrings = (v: unknown): v is readonly string[] => Array.isArray(v) && v.every((e) => typeof e === 'string');
const isSize = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0;
/** The shape of `VoxelStore.handles()`; whether the buffers attach is `attachStore`'s check. */
const isStoreHandles = (v: unknown): v is StoreHandles =>
  isObj(v) && typeof v['shared'] === 'boolean' && isObj(v['blocks']) && isObj(v['bytes']) && typeof v['table'] === 'object' && v['table'] !== null
  && typeof v['epochs'] === 'object' && v['epochs'] !== null && typeof v['reclaim'] === 'object' && v['reclaim'] !== null
  && v['pass'] instanceof Uint8Array;

/** A store spike message to the worker, or null. */
export function parseSpikeStoreToWorker(m: unknown): SpikeStoreToWorker | null {
  if (!isObj(m)) return null;
  if (m['type'] === 'spikeWrite') {
    return isStoreHandles(m['handles']) && isInt(m['index']) && m['index'] >= 0 && isCount(m['columnsPerWorker']) ? (m as unknown as SpikeWriteMsg) : null;
  }
  if (m['type'] === 'spikeCrossRead') return isInt(m['cx']) && isCount(m['columnsPerWorker']) ? (m as unknown as SpikeCrossReadMsg) : null;
  return null;
}

/** A store spike reply, or null. */
export function parseSpikeStoreFromWorker(m: unknown): SpikeStoreFromWorker | null {
  if (!isObj(m) || !isStrings(m['errors'])) return null;
  if (m['type'] === 'spikeWritten') {
    return isInt(m['index']) && isSize(m['blockMiB']) && isSize(m['byteMiB']) ? (m as unknown as SpikeWrittenMsg) : null;
  }
  if (m['type'] === 'spikeCrossChecked') {
    const { ok, total } = m;
    return isInt(ok) && isInt(total) && ok >= 0 && ok <= total ? (m as unknown as SpikeCrossCheckedMsg) : null;
  }
  return null;
}

/**
 * The store spike's fill of section `sy` of column (cx, cz), shared by the writing worker, the reading worker and the
 * page: 4096 block states and 4096 fluid bytes that vary with the voxel (dense, never uniform) and with the column.
 */
export function spikeSectionFill(cx: number, cz: number, sy: number, blocks: Uint16Array, fluid: Uint8Array): void {
  for (let i = 0; i < 4096; i++) {
    blocks[i] = (i * 7 + cx * 131 + cz * 31 + sy * 17) & 4095;
    fluid[i] = (i + cx * 3 + cz * 5 + sy) & 255;
  }
}

/** Null when the proto set of (cx, cz) holds `spikeSectionFill`'s values in all 24 sections, otherwise the first problem. */
export function spikeColumnProblem(view: ColumnView | null, cx: number, cz: number): string | null {
  if (view === null) return `column (${cx}, ${cz}) is absent`;
  const blocks = new Uint16Array(4096);
  const fluid = new Uint8Array(4096);
  for (let sy = 0; sy < 24; sy++) {
    spikeSectionFill(cx, cz, sy, blocks, fluid);
    const b = view.sectionBlocks(sy);
    const f = view.sectionFluid(sy);
    if (typeof b === 'number' || typeof f === 'number') return `column (${cx}, ${cz}) section ${sy} is uniform`;
    for (let i = 0; i < 4096; i++) {
      if (b[i] !== blocks[i] || f[i] !== fluid[i]) return `column (${cx}, ${cz}) section ${sy} voxel ${i} differs`;
    }
  }
  return null;
}
