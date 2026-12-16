/**
 * SP7d's water constants (SP7d spec §9, D13): a sim-local leaf with no imports, kept out of `src/core/constants.ts` (a
 * global trigger of the impact map, D17) so a change here selects only what reads it.
 */

/**
 * Rule R-A′'s size test (SP7d spec §9.1, D11): a generated water body whose connection search counted more than this
 * many voxels is permanent (strictly greater: a 1,000-voxel body that fits its footprint stays finite).
 */
export const PERMANENT_BODY_VOXELS = 1000;

/** The bucket's gather-take (SP7d spec §9.3, D5, D23): the largest Manhattan distance from the aimed voxel it gathers from. */
export const GATHER_RADIUS = 2;

/** The bucket's gather-take (SP7d spec §9.3, D23): the most voxels one take changes, the aimed one included. */
export const GATHER_MAX_VOXELS = 8;
