/**
 * SP7d's water constants (SP7d spec §9, D13): a sim-local leaf with no imports, kept out of `src/core/constants.ts` (a
 * global trigger of the impact map, D17) so a change here selects only what reads it.
 */

/**
 * Rule R-A′'s size test (SP7d spec §9.1, D11): a generated body of water or of lava whose connection search counted more
 * than this many voxels is permanent (strictly greater: a 1,000-voxel body that fits its footprint stays finite).
 */
export const PERMANENT_BODY_VOXELS = 1000;

/**
 * The bucket's gather-take (SP7d spec §9.3, D5, D23): the largest Manhattan distance from the aimed voxel it gathers
 * from. 2 until SP7e (its spec §7.5, Task 21): with drying on, a film was still on a lake's bank a minute after the take.
 * 4 shortens the film's stay and does not end it by itself: 1 of 63 and 1 of 122 takes were still wet at 60 s.
 */
export const GATHER_RADIUS = 4;

/** The bucket's gather-take (SP7d spec §9.3, D23): the most voxels one take changes, the aimed one included. */
export const GATHER_MAX_VOXELS = 8;

/** Drying (SP7e spec §7.1): the most eighths that dry, the ticks at rest before the first goes, and between two. */
export const EVAPORATE_MAX_EIGHTHS = 2;
export const EVAPORATE_REST_TICKS = 600;
export const EVAPORATE_STEP_TICKS = 200;

/** Small lava's share (SP7e spec §9.4): the eighths of one, given while the side holds at least two shares less. */
export const LAVA_SHARE_EIGHTHS = 1;

/**
 * The clock's base (SP7e spec §9.2): a saved tick's or timer's offset counts from the last multiple of this many ticks,
 * six water steps, so a reload keeps the phase of water's steps and of lava's, every sixth of them.
 */
export const CLOCK_BASE_TICKS = 30;

/** Lava's step, spread over its ticks (SP7e spec §9.6): the fewest evaluations a tick of it takes while that many are due. */
export const LAVA_TICK_MIN = 32;

/** Lava beside a flood (SP7e spec §9.7): of the 1,280 places of a step of lava's, those kept for entries of lava's turn. */
export const LAVA_STEP_PLACES = 160;

/** Notes on columns left behind (SP7e spec §9.7): the rings kept around the simulated area, and the most dropped in a tick. */
export const NOTES_KEEP_RINGS = 2;
export const NOTES_DROPS_PER_TICK = 4;
