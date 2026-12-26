/**
 * SP7d's water constants (SP7d spec §9, D13): a sim-local leaf with no imports, kept out of `src/core/constants.ts` (a
 * global trigger of the impact map, D17) so a change here selects only what reads it.
 */

/**
 * Rule R-A′'s size test (SP7d spec §9.1, D11): a generated body of water or of lava whose connection search counted more
 * than this many voxels is permanent (strictly greater: a 1,000-voxel body that fits its footprint stays finite).
 */
export const PERMANENT_BODY_VOXELS = 1000;

/** The bucket's gather-take (SP7d spec §9.3, D5, D23): the largest Manhattan distance from the aimed voxel it gathers from. */
export const GATHER_RADIUS = 2;

/** The bucket's gather-take (SP7d spec §9.3, D23): the most voxels one take changes, the aimed one included. */
export const GATHER_MAX_VOXELS = 8;

/** Drying (SP7e spec §7.1): the most eighths that dry, the ticks at rest before the first goes, and between two. */
export const EVAPORATE_MAX_EIGHTHS = 2;
export const EVAPORATE_REST_TICKS = 600;
export const EVAPORATE_STEP_TICKS = 200;

/**
 * The clock's base (SP7e spec §9.2): a saved tick's or timer's offset counts from the last multiple of this many ticks,
 * six water steps, so a reload keeps the phase of water's steps and of lava's, every sixth of them.
 */
export const CLOCK_BASE_TICKS = 30;
