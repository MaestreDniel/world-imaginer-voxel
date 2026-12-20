/**
 * A world saved at `GENERATOR_VERSION` 10, beside water fronts the distance cap of that version cut (SP7f Task 1; its
 * spec §9, D7): seed '42', cave_heavy, kept in `test/fixtures/world-v10.json` so that a later generator can open it
 * (`test/integration/caveSavedWorld.test.ts`). It holds a stone in the path the uncapped stream takes from `V10.front`;
 * a finite residue near that path's end; a dam on another stream, whose water was still receding at the save, so the
 * record holds ticks.
 *
 * The fixture is JSON (plan: `.wiworld` is compressed, so it cannot be reviewed nor scanned), each column's
 * `ColumnDiffV1` bytes in base64. Its maker ran the version 10 generator and sim, so it went with them: commit 3994e6ce
 * holds it (`makeV10World` and `writeV10World`, in this file).
 */
import { readFileSync } from 'node:fs';
import type { StateRecord, WorldDump, WorldRecord } from '../../src/persist/saves';

type Pos = readonly [number, number, number];

/**
 * The world's places: its region in columns; `front`, the cut end of a permanent stream (fed from (−116, 81, −4));
 * `stone` and `residue`, dry at version 10, on the path the uncapped stream takes from `front` and near its end;
 * `damFront`, the cut end of another stream (fed from (−100, 69, −8)), so its dam does not stop the first; `centre`, the
 * column the player saves at.
 */
export const V10 = {
  seed: '42', profile: 'cave_heavy', region: { cx0: -16, cz0: -9, w: 17, h: 17 },
  front: [-113, 48, 5], stone: [-113, 40, 9], residue: [-113, 28, 12], damFront: [-105, 57, -1], centre: [-8, -1],
} as const;

export interface V10World {
  readonly dump: WorldDump;
  /** The dam's stone. */
  readonly dam: Pos;
  /** The voxels generated wet that the dam had left dry at the save. */
  readonly receded: readonly Pos[];
}

const FIXTURE = new URL('../fixtures/world-v10.json', import.meta.url);

/** The fixture's JSON: a `V10World` with each column's bytes in base64. */
interface V10File {
  readonly world: WorldRecord;
  readonly state: StateRecord;
  readonly dam: Pos;
  readonly receded: readonly Pos[];
  readonly cols: readonly { readonly key: number; readonly bytes: string }[];
}

/** The committed world, in fresh objects on every call. */
export function readV10World(): V10World {
  const f = JSON.parse(readFileSync(FIXTURE, 'utf8')) as V10File;
  const cols = f.cols.map((c) => ({ key: c.key, bytes: new Uint8Array(Buffer.from(c.bytes, 'base64')) }));
  return { dump: { world: f.world, state: f.state, history: null, cols }, dam: f.dam, receded: f.receded };
}
