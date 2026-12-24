import type { Group } from 'three';
import type { ColumnMeshPayload } from '../mesh/column';
import type { CaveCuller } from './culling/caveCulling';
import type { MaterialSystem } from './materials/index';
import { createRegionBatch } from './regionBatch';
import { createRegionMesh } from './regionMesh';

export { regionOf } from './regionGrid';

/**
 * The section renderers (SP4a spec §6.2; SP4b spec §4.1): the interface the page talks to, and the choice between
 * RegionBatch (one `BatchedMesh` per region and pass, wherever `WEBGL_multi_draw` exists) and RegionMesh (one buffer
 * per region and pass, `regionMesh.ts`). Both share the payload, the materials' GLSL and the column staging
 * (`regionGrid.ts`): columns enter and leave for as long as the page runs, their rows are uploaded nearest-first under
 * the frame's `UploadGate`, and a column is shown in the call that uploads its last row, all its rows at once.
 *
 * Geometry is in 1/8-block units. Each region's object carries the region origin `(rx·128, −64, rz·128)` minus the
 * floating origin, so a rebase moves regions, not instances (SP4b spec §4.2): on RegionBatch each row's instance matrix
 * is `T(the section's offset in its region) · S(1/8)`, on RegionMesh the positions are region-local.
 */

export type SectionRendererKind = 'batch' | 'mesh';

/**
 * The frame's upload budget as the section renderer sees it (SP4b spec §3.9): declared here because render may not
 * import engine; engine's `UploadBudget` satisfies it structurally. `structural()` asks for the frame's structural
 * operation: granted once a frame and only while no row was spent in it; on every call under the loading budget.
 */
export interface UploadGate {
  exhausted(): boolean;
  spend(rows: number): void;
  structural(): boolean;
}

/**
 * A structural operation (SP4b spec §3.9, D13): a region's object created or grown in vertices and indices, its
 * instance table grown or its buffers optimised (RegionBatch), its arena compacted (RegionMesh); an idle batch's
 * buffers compacted and shrunk to its use (RegionBatch, SP6a spec §5.1, Task 48).
 */
export type StructuralKind = 'create' | 'grow' | 'instances' | 'optimize' | 'compact' | 'shrink';

/**
 * R7's probe (SP4b spec §8.1; SP4c spec §5.1), read from three's objects: `columns` the column records the staging
 * lists (staged, a swap's `prev`, and removed with rows still held), `partial` those showing some but not all of their
 * non-empty rows (a swap's `prev` included), `mixed` the columns showing rows of two seqs.
 */
export interface RevealProbe {
  columns: number;
  partial: number;
  mixed: number;
}

export interface SectionRendererCounts {
  /** Columns staged and not removed (complete and revealed ones included). */
  columnsStaged: number;
  /** Staged columns whose every row is uploaded. */
  columnsComplete: number;
  /**
   * Staged columns shown in their objects (inside the hidden root while reveals are held); a column showing its `prev`
   * during a swap counts, so a swap does not change it.
   */
  columnsRevealed: number;
  /** Removed or replaced columns (a swap's `prev` once swapped out) whose rows are not all released yet. */
  columnsRemoving: number;
  /** Regions holding a staged column or rows to release. */
  regions: number;
  /** Rows held by the region objects (one per section and pass), with their vertices and indices. */
  rows: number;
  vertices: number;
  indices: number;
  /** Structural operations since the renderer was created, and their main-thread ms. */
  structuralOps: number;
  structuralMs: number;
  /**
   * The structural operation the last `pump` performed (the last one, under the loading budget) and its object's
   * bytes after it; reset at the start of each pump (the bench's structural frames, SP4b spec §8.3).
   */
  lastStructural: StructuralKind | null;
  lastStructuralBytes: number;
  /**
   * The reveal's index bytes marked for upload since the renderer was created (SP7b spec §13.4, rulings P53): every update
   * range a `writeRevealQuads` adds, its count × the index array's `BYTES_PER_ELEMENT` (the bench's LR reads its increase
   * per frame, `revealUploadKB`).
   */
  revealUploadBytes: number;
}

export function createSectionRendererCounts(): SectionRendererCounts {
  return {
    columnsStaged: 0, columnsComplete: 0, columnsRevealed: 0, columnsRemoving: 0, regions: 0, rows: 0, vertices: 0,
    indices: 0, structuralOps: 0, structuralMs: 0, lastStructural: null, lastStructuralBytes: 0, revealUploadBytes: 0,
  };
}

export function createRevealProbe(): RevealProbe {
  return { columns: 0, partial: 0, mixed: 0 };
}

/**
 * A subscriber to the staging's column events (SP7b spec §4.5: the reveal manager): `staged` in `stage`, before the
 * record is attached and before any of its rows uploads (so the listener may rewrite `p.index`); `shown` once the
 * column's newest record is drawn, right after its reveal or its swap in the pump (or in the `stage` call of a
 * replacement with no non-empty row), a column with no non-empty row included; `removed` in `remove`, after the column
 * is hidden. `unstage` fires nothing.
 */
export interface ColumnListener {
  staged(p: ColumnMeshPayload): void;
  shown(cx: number, cz: number): void;
  removed(cx: number, cz: number): void;
}

export interface SectionRenderer {
  readonly kind: SectionRendererKind;
  /** Holds every region object; hidden by `holdReveals(true)` until `revealAll` (the first entry, SP4b spec §3.11). */
  readonly root: Group;
  /**
   * The cave culler the staging owns and feeds (SP6b spec §8.1): the renderer's frame step gives it the camera and its
   * walk's slice, `setRenderDistance` its range and `warmUp` its hold. RegionBatch filters its terrain batches' draw
   * lists by it (§8.3).
   */
  readonly culler: CaveCuller;
  /**
   * Queues a column's payload with the coordinator's `meshSeq` (SP4c spec §5.1, D9). On a revealed column it stages a
   * replacement whose `prev` is the shown payload: `prev` stays visible and counted in its region while the new rows
   * upload hidden, and the pump that uploads the last of them hides `prev` and shows them in one call (the swap), then
   * releases `prev`'s rows under the gate; a replacement with no non-empty row hides `prev` at once, in this call. On
   * an unrevealed column the staged payload is replaced (its uploaded rows are released under the gate); during a swap
   * the pending replacement is replaced and `prev` kept.
   */
  stage(p: ColumnMeshPayload, seq: number): void;
  /**
   * Drops the column's staged, unrevealed payload (SP4c spec §5.1): its uploaded rows are hidden and released under the
   * gate, and whatever the column shows stays (during a swap `prev` is the column's record again). True when a payload
   * was dropped; false when the column's payload is shown with nothing pending, or the column is not staged. Never
   * fires `onColumnRevealed`.
   */
  unstage(cx: number, cz: number): boolean;
  /**
   * Hides the column at once (during a swap both `prev` and the replacement); `pump` releases its rows under the gate.
   * A column that is not staged is ignored.
   */
  remove(cx: number, cz: number): void;
  /**
   * The frame's uploads (SP4b spec §3.9): restores culling on the objects with no pending update range, performs the
   * nearest column's structural operation before any release when the gate grants it, releases removed rows, uploads
   * staged rows nearest-first from column (cx, cz) and the yaw (`streamScore`'s MESH score), and reveals every column
   * whose last row it uploaded (a replacement swaps with its `prev`). Returns the rows spent (released and uploaded).
   */
  pump(gate: UploadGate, cx: number, cz: number, yawDeg: number): number;
  /** `true` hides the root and holds the culler: complete columns are revealed inside it, and `revealAll` shows it. */
  holdReveals(hold: boolean): void;
  /** Shows the root and releases the culler's hold, in this one call. */
  revealAll(): void;
  /**
   * Whether column (cx, cz) shows: revealed, with the root visible (the fog's filled radius, SP4b spec §5); true through
   * a swap, while `prev` shows.
   */
  isRevealed(cx: number, cz: number): boolean;
  /**
   * Whether column (cx, cz) holds a staged payload not yet shown, its rows still uploading: from its `stage` until the
   * pump that reveals or swaps it in; false once shown, after `unstage` or `remove`, and for a column never staged. The
   * coordinator's sim remesh waits on it (SP7c spec §5.3, Task 45b): a payload staged again while it uploads restarts
   * its upload, so a column restaged faster than the nearest-first pump reaches it would never show.
   */
  uploading(cx: number, cz: number): boolean;
  /**
   * Adds to `root` a hidden stand-in for each pass no region object draws yet: one triangle over the pass's material, on
   * this renderer's own object kind (a `BatchedMesh` or a region mesh), so the load's compile links every pass's program
   * even when the spawn has no geometry of that pass (`compileScene`, rulings R11; a program first linked mid-flight
   * stalls that frame). The call it returns removes and frees them; a second call does nothing. They are no region:
   * counts, `gpuBytes` and the probe never see them.
   */
  addStandIns(): () => void;
  /** Sets the floating origin (blocks): moves each region's object, O(regions). */
  setOrigin(x: number, y: number, z: number): void;
  /**
   * The X-ray's state (SP6a spec §5.3; Task 48 lever 4c, on RegionMesh Task 52 and 52c), off until called: while it is
   * off the X-ray objects draw nothing. RegionBatch's batches do it through a zero multi-draw count (no per-instance
   * cull or list); they stay visible, so three keeps uploading their rows and the first toggle uploads nothing.
   * RegionMesh's arenas are made invisible, so three skips them (no draw call); their rows are uploaded the first frame
   * they are shown again. Changes no count, byte, reveal or probe; allocates nothing. The culler walks nothing while it
   * is on (SP6b spec §8.2).
   */
  setXray(on: boolean): void;
  /** The bench's switch for cave culling (SP6b spec §8): off, everything draws and the culler walks nothing. */
  setCulling(on: boolean): void;
  /**
   * Orders translucent geometry back to front from the camera at (camX, camY, camZ), given in the frame of
   * `camera.position`, that is relative to the current floating origin (ruling P17). A no-op on RegionBatch, where
   * `BatchedMesh` sorts its instances itself; RegionMesh orders its regions by centre and the water columns
   * inside each from the camera's column.
   */
  sortTranslucent(camX: number, camY: number, camZ: number): void;
  /**
   * The sections cave culling left undrawn in the last frame (SP6b spec §8.5, §12.6: L13's culled sections; rulings P55,
   * P58), one per section and pass of passes 0-2: on RegionBatch the entries its filter dropped from three's lists
   * (after three's frustum culling) since the frame's `sortTranslucent`; on RegionMesh the rows of the arenas region
   * culling gives the draw range (0, 0). 0 while the X-ray is on or culling is off.
   */
  culledSections(): number;
  /**
   * The cave-culling filter's main-thread ms in the last frame on the clock `createSectionRenderer` was given (0 without
   * one): RegionBatch's filter over its batches' lists, RegionMesh's re-apply of region culling (`cullMainMeanMs`'s and
   * `cullMainMaxMs`' filter part, SP6b spec §8.5).
   */
  cullFilterMs(): number;
  counts(out: SectionRendererCounts): SectionRendererCounts;
  /** The allocated geometry bytes: every live region object's attribute and index arrays (SP4b spec §8.4). */
  gpuBytes(): number;
  probe(out: RevealProbe): RevealProbe;
  /**
   * Called in the call that reveals a column (SP11's fill mask): once per first reveal and once per swap, in the pump
   * that swaps (for a replacement with no non-empty row, in the `stage` call that hides `prev`); never by `unstage`.
   */
  onColumnRevealed: ((cx: number, cz: number) => void) | null;
  /**
   * Adds a column listener (SP7b spec §4.5), called after those added before it; the call it returns removes it.
   * `onColumnRevealed` stays the bench's and the edit probe's own.
   */
  addColumnListener(l: ColumnListener): () => void;
  /**
   * The reveal manager's write (SP7b spec §4.3-§4.5): quads `quads[from … from + n)` of payload row `row` of the record
   * column (cx, cz) draws (the live record once revealed; during a swap its `prev`, still shown), each to its six
   * original indices (row-relative, `originals[6i … 6i + 5]` for `quads[i]`) rebased by the row's first vertex, or with
   * `originals` null to the hidden state, six copies of that vertex. False, writing nothing, when no such record
   * exists, the backend has no reveal writes, or the row is not shown.
   */
  writeRevealQuads(cx: number, cz: number, row: number, quads: Uint32Array, from: number, n: number, originals: Uint32Array | null): boolean;
  /** Frees every geometry and object and empties `root`; the materials stay the system's. */
  dispose(): void;
}

/** RegionBatch where `WEBGL_multi_draw` exists, RegionMesh where it is missing; `override` (`?renderer`) wins. */
export function selectSectionRenderer(report: { readonly multiDraw: boolean }, override: SectionRendererKind | null): SectionRendererKind {
  return override ?? (report.multiDraw ? 'batch' : 'mesh');
}

/**
 * The section renderer of `kind`; `materials` must be the system of the same variant. `cullClock` (ms) times its
 * cave-culling filter (`cullFilterMs`); null leaves it untimed.
 */
export function createSectionRenderer(kind: SectionRendererKind, materials: MaterialSystem, cullClock: (() => number) | null = null): SectionRenderer {
  if (materials.variant !== kind) {
    throw new Error(`a '${kind}' section renderer needs the '${kind}' material variant, got '${materials.variant}'`);
  }
  return kind === 'mesh' ? createRegionMesh(materials, cullClock) : createRegionBatch(materials, cullClock);
}
