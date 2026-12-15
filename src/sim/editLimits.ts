/**
 * The edit batch's size caps (SP5c spec §3.3, §5; SP7d spec §4.2, D18): a leaf with no imports, so `workers/`,
 * `persist/` and `ui/` read the caps without reaching the sim's edit path.
 */

/**
 * The most edits one batch may hold (SP5c spec §3.3, §5; D31 kept it at 32,768): a cut, paste or move changes at most
 * this many voxels, and `parseToSim`'s `edits` guard refuses a longer batch. Declared once here, in this leaf that
 * `workers/`, `persist/` and `ui/` may all value-import (`workers/` cannot import `ui/`; SP7d D18), and imported by
 * `protocol.ts`, `blockHistory.ts`, `pasteBatch.ts` and `saves.ts` (`sim/edits.ts` re-exports it for its other users).
 */
export const MAX_STEP_EDITS = 32_768;

/** The longest side of a box the sim reads for a `copy` (SP5c spec §3.3, D22): a clipboard is at most 64 a side. */
export const MAX_COPY_SIDE = 64;
