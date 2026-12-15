/**
 * The task worker's timing constants (SP7d spec §4.2, D18): a leaf with no imports, so the Node worker harness reads
 * them without reaching the task handler.
 */

/** A worker whose limbo is not empty after a drain retries every this many ms (SP4b spec §2.5). */
export const LIMBO_RETRY_MS = 16;
