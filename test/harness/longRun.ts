/**
 * A run of more than 1,023 steps that fits in one column and its border (SP7f Task 9): the fixture of the reveal's hop limit
 * (`revealEntry.ts`' 10 bits), shared by the arrival's tests (`revealArrival.test.ts`) and the replay's
 * (`refsReveal.test.ts`).
 */

/** The step on which the run enters the column west of its spring's, and the voxels it fills there. */
export const LONG_RUN_FIRST = 1020;
export const LONG_RUN_WEST = 8;

/**
 * The run's voxels, in the order its water reaches them (index i in hop i + 1): a 1-wide corridor in rock from the outlet
 * (x0 + 2, 200, 1) of a spring at (x0 + 1, 200, 1), x0 the west border of the spring's column. It goes round the column's
 * z 1 … 14, x x0 + 1 … x0 + 14, one block down every 6 cells, 16 times and on to (x0 + 1, ·, 12), then west along z 12
 * into the next column, where it ends after `LONG_RUN_WEST` voxels.
 */
export function longRun(x0: number): Array<[number, number, number]> {
  const out: Array<[number, number, number]> = [];
  let y = 200;
  let cells = 0;
  const step = (x: number, z: number): void => {
    out.push([x, y, z]);
    if (++cells % 6 === 0) out.push([x, --y, z]);
  };
  const [lo, hi] = [x0 + 1, x0 + 14];
  let [x, z] = [lo + 1, 1];
  for (let loops = 0; loops < 16 || x !== lo || z !== 12;) {
    step(x, z);
    if (z === 1 && x < hi) x++;
    else if (x === hi && z < 14) z++;
    else if (z === 14 && x > lo) x--;
    else z--;
    if (x === lo && z === 1) loops++;
  }
  for (x = lo; out.filter(([vx]) => vx < x0).length < LONG_RUN_WEST; x--) step(x, 12);
  return out;
}
