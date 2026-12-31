import { expect, test } from 'vitest';
import { TILE_ID, TILE_NAMES } from '../../src/core/tiles';
import { FLAT_COLORS, LAVA_COLOR } from '../../src/textures/flatColors';
import {
  FIRST_LAYER, HILL_TURNED, LAYER_COUNT, LAYER_TILE, LOG_END_COLOR, mayTurn, storedTurns, TILE_INFO,
} from '../../src/textures/layers';
import { TURN_MODE } from '../../src/textures/look';
import { AIR, REGISTRY } from '../../src/world/blocks/index';

// The tile names, the layer table and the faces (SP8a spec §4.1).
const layersMode = TURN_MODE === 'layers';

test('names are unique, missing is 0, and the count is the plan\'s', () => {
  expect(new Set(TILE_NAMES).size).toBe(TILE_NAMES.length);
  expect(TILE_ID.missing).toBe(0);
  TILE_NAMES.forEach((n, i) => expect(TILE_ID[n]).toBe(i));
  expect([TILE_NAMES.length, LAYER_COUNT]).toEqual([87, layersMode ? 303 : 258]);
  // The memory's budget (SP8a spec §4.1), not a card's limit: WebGL2 promises 256, which `capabilityRules.ts` checks.
  expect(LAYER_COUNT).toBeLessThanOrEqual(384);
});

test('layers follow one another with no gap, and LAYER_TILE is their inverse', () => {
  let next = 0;
  for (const t of TILE_NAMES) {
    expect(FIRST_LAYER[TILE_ID[t]], t).toBe(next);
    const n = TILE_INFO[t].variants * storedTurns(t);
    for (let l = next; l < next + n; l++) expect(LAYER_TILE[l], t).toBe(TILE_ID[t]);
    next += n;
  }
  expect(next).toBe(LAYER_COUNT);
});

test('tiles with a direction never turn', () => {
  for (const t of ['sand', 'red_sand', 'sandstone', 'sandstone_top', 'red_sandstone', 'oak_planks', 'oak_log', 'oak_log_turned', 'oak_log_end', 'bricks', 'deepslate', 'grass_side', 'podzol_side', 'terracotta', 'lava'] as const) expect(mayTurn(t), t).toBe(false);
  for (const t of HILL_TURNED) expect(mayTurn(t), t).toBe(true);
});

test('every face of a non-air state has a tile, and every tile a face', () => {
  const seen = new Set<number>();
  for (let s = 0; s < REGISTRY.stateCount; s++) for (let f = 0; f < 6; f++) {
    const id = REGISTRY.FACE_TEX[6 * s + f]!;
    if (s === AIR) { expect(id).toBe(0); continue; }
    expect(id, `state ${s} face ${f}`).toBeGreaterThan(0);
    seen.add(id);
  }
  expect(TILE_NAMES.filter((_, i) => !seen.has(i))).toEqual(['missing', 'lava']);
});

test('faces of a log', () => {
  const names = (key: string) => {
    const s = REGISTRY.parseStateKey(key);
    return Array.from(REGISTRY.FACE_TEX.subarray(6 * s, 6 * s + 6), (id) => TILE_NAMES[id]);
  };
  // North, east, south, west, up, down.
  expect(names('oak_log[axis=y]')).toEqual(['oak_log', 'oak_log', 'oak_log', 'oak_log', 'oak_log_end', 'oak_log_end']);
  expect(names('oak_log[axis=x]')).toEqual(['oak_log_turned', 'oak_log_end', 'oak_log_turned', 'oak_log_end', 'oak_log_turned', 'oak_log_turned']);
  expect(names('oak_log[axis=z]')).toEqual(['oak_log_end', 'oak_log_turned', 'oak_log_end', 'oak_log_turned', 'oak_log', 'oak_log']);
});

test('targets', () => {
  expect(TILE_INFO.grass_top.target).toEqual(FLAT_COLORS.get('grass_block'));
  expect(TILE_INFO.oak_log_end.target).toEqual(LOG_END_COLOR);
  expect(TILE_INFO.lava.target).toEqual(LAVA_COLOR);
  expect(TILE_INFO.grass_side.target).toEqual([106, 109, 54]);
  expect(TILE_INFO.podzol_top.target).toEqual([97, 64, 31]);
  expect(TILE_INFO.podzol_side.target).toEqual([116, 82, 53]);
  expect(TILE_INFO.torch.target).toEqual([178, 133, 70]);
  expect(TILE_INFO.wall_torch.target).toEqual([178, 133, 70]);
  expect(TILE_INFO.torch_top.target).toEqual([204, 164, 92]);
});
