/**
 * A world saved at `GENERATOR_VERSION` 11, with edits where version 12 changes the ground (SP8b1 spec §4.11): seed '42',
 * default, kept in `test/fixtures/world-v11.json` (60 KB, nearly all its params) so that a later generator can open it
 * (`test/unit/v11World.test.ts`). It holds, on land, bricks in a voxel of lava that becomes contact rock (obsidian); a
 * wall whose foot lies in the ground that becomes a lava lake; a torch on a cave wall and a block broken beside it, both
 * where diamond ore appears; and, far away, a stone hut whose floor lies in the top layer of a sea that freezes round it.
 * Each place was read in both worlds when the fixture was made: version 11's, and version 12's as built at 90cb52fa.
 *
 * The fixture is JSON (plan: `.wiworld` is compressed, so it cannot be reviewed nor scanned), each column's
 * `ColumnDiffV1` bytes in base64. Its maker was a throwaway script on commit 1a5fde88, the last of version 11 on `main`.
 * Its steps, with that commit's own code:
 * 1. Per site, `storeSimRunOf` (`test/harness/simScenarios.ts`) over 13 × 13 columns, 1 thread, no cache: the land's from
 *    column (−196, −115), the sea's from (164, −191).
 * 2. Each entry of `v11Entries` as a click (`StoreSimRun.edit`, `looseFluid`), what the store held as `expect`; a block
 *    that stood there was broken first. Then ticks until nothing was pending: the entries are the clicks', no more, and
 *    no tick is left.
 * 3. The touched columns through `encodeColumnSections`, ascending by key; the record of `newWorldRecord` and the state of
 *    `newState`, with the player over `V11.centre`. Every time field is 0, so two runs gave the same file.
 */
import { readFileSync } from 'node:fs';
import type { StateRecord, WorldDump, WorldRecord } from '../../src/persist/saves';
import { AIR, BRICKS, COBBLESTONE, STONE, WALL_TORCH } from '../../src/world/blocks/index';

/**
 * The world's places. `contact`: a lava source at version 11, water north of it. `wall`: 16 long, east from (`x0`, `z`),
 * each position from its top ground block (`ground`) up to `top`; the lake's lava takes `ground` at x −3016 … −3011, and
 * its rim is cobblestone at x −3010, where the saved entry therefore equals what version 12 generates.
 * `torch`: air of a cave, on the wall south of it, which becomes ore. `broken`: deepslate that becomes ore. `hut`: its
 * north-west floor corner, the floor in the sea's top layer; `door` in its south wall. `centre` and `hutCentre`: the
 * column the player saves at, and the hut's.
 */
export const V11 = {
  seed: '42', profile: 'default',
  contact: [-3035, -32, -1699],
  wall: { x0: -3024, z: -1752, top: 107, ground: [103, 103, 103, 103, 103, 104, 104, 105, 105, 105, 105, 105, 105, 105, 105, 104] },
  torch: [-3053, -35, -1750], broken: [-3052, -34, -1749],
  hut: { x0: 2726, y0: 63, z0: -2954, side: 5, height: 5, door: [[2728, 64, -2950], [2728, 65, -2950]] },
  centre: [-190, -109], hutCentre: [170, -185],
} as const;

/** A saved entry: a voxel and its value (`block << 8 | fluid`). */
export type V11Entry = readonly [x: number, y: number, z: number, value: number];

/** Every entry of the save, 160 in all: `V11`'s places with their blocks. */
export function v11Entries(): V11Entry[] {
  const { contact, wall, torch, broken, hut } = V11;
  const out: V11Entry[] = [[...contact, BRICKS << 8], [...torch, WALL_TORCH << 8], [...broken, AIR << 8]];
  wall.ground.forEach((ground, i) => {
    for (let y = ground; y <= wall.top; y++) out.push([wall.x0 + i, y, wall.z, COBBLESTONE << 8]);
  });
  const last = hut.side - 1;
  for (let y = 0; y < hut.height; y++) {
    for (let z = 0; z <= last; z++) {
      for (let x = 0; x <= last; x++) {
        const at = [hut.x0 + x, hut.y0 + y, hut.z0 + z] as const;
        const shell = y === 0 || y === hut.height - 1 || x === 0 || x === last || z === 0 || z === last;
        if (shell && !hut.door.some((d) => d.join() === at.join())) out.push([...at, STONE << 8]);
      }
    }
  }
  return out;
}

export interface V11World {
  readonly dump: WorldDump;
}

const FIXTURE = new URL('../fixtures/world-v11.json', import.meta.url);

/** The fixture's JSON: a `V11World` with each column's bytes in base64. */
interface V11File {
  readonly world: WorldRecord;
  readonly state: StateRecord;
  readonly cols: readonly { readonly key: number; readonly bytes: string }[];
}

/** The committed world, in fresh objects on every call. */
export function readV11World(): V11World {
  const f = JSON.parse(readFileSync(FIXTURE, 'utf8')) as V11File;
  const cols = f.cols.map((c) => ({ key: c.key, bytes: new Uint8Array(Buffer.from(c.bytes, 'base64')) }));
  return { dump: { world: f.world, state: f.state, history: null, cols } };
}
