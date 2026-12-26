import { describe, expect, test } from 'vitest';
import {
  CAVE_BIOME, CORNER_DRY, CORNER_FULL, CORNER_SOLID, FLUID_LAST_LEVEL_LAVA, FLUID_LAST_LEVEL_WATER, FLUID_SEARCH_LAVA,
  FLUID_SEARCH_WATER, FLUID_STEP_LAVA, FLUID_STEP_WATER,
} from '../../src/core/constants';
import {
  FLUID_FINITE, FLUID_LAVA, FLUID_WATER, fluidFinite, fluidType, LAVA_SOURCE, NO_FLUID, packFluid, volumeOf, WATER_SOURCE,
} from '../../src/world/blocks/fluid';
import {
  cornerDrop, cornerHeight, FLUID_VALUE_DRY, FLUID_VALUE_FALLING, FLUID_VALUE_SOURCE, isPassable, lastLevelOf, nearestDropDirs,
  nearestDropDirsFor, nearestRoomDirs, nextLevel, occludesDown, OFFER_STRIDE, ruleOffers, searchOf, shareEighths, splitV0V2, stepOf,
  surfaceHeight, type FluidRuleReader, type PassableReader, type RoomReader,
} from '../../src/world/blocks/fluidRules';
import { AIR, GLASS, STONE, TORCH } from '../../src/world/blocks/index';
import { FACE_EAST, FACE_NORTH, FACE_SOUTH, FACE_WEST } from '../../src/world/blocks/kinds';

const N = 1 << FACE_NORTH;
const E = 1 << FACE_EAST;
const S = 1 << FACE_SOUTH;
const W = 1 << FACE_WEST;
const ALL = N | E | S | W;
const ABYSS = CAVE_BIOME.abyss;
/** The settle's value of flowing level k (source 0 < falling 1 < flowing 1 + k). */
const flowing = (k: number): number => 1 + k;

/**
 * A hand-built world: every voxel passable unless listed solid (or `solidBelow` puts it under the plane y = 0), proto
 * fluid and cave nibbles by position.
 */
class Grid implements FluidRuleReader {
  readonly solid = new Set<string>();
  readonly open = new Set<string>();
  readonly fluid = new Map<string, number>();
  readonly nibbles = new Map<string, number>();
  readonly solidBelow: boolean;
  constructor(solidBelow = true) { this.solidBelow = solidBelow; }
  static key(x: number, y: number, z: number): string { return `${x},${y},${z}`; }
  setSolid(x: number, y: number, z: number): this { this.solid.add(Grid.key(x, y, z)); this.open.delete(Grid.key(x, y, z)); return this; }
  setOpen(x: number, y: number, z: number): this { this.open.add(Grid.key(x, y, z)); this.solid.delete(Grid.key(x, y, z)); return this; }
  setFluid(x: number, y: number, z: number, byte: number): this { this.fluid.set(Grid.key(x, y, z), byte); return this; }
  setNibble(x: number, y: number, z: number, nibble: number): this { this.nibbles.set(Grid.key(x, y, z), nibble); return this; }
  passable(x: number, y: number, z: number): boolean {
    const k = Grid.key(x, y, z);
    if (this.open.has(k)) return true;
    if (this.solid.has(k)) return false;
    return !(this.solidBelow && y < 0);
  }
  protoFluid(x: number, y: number, z: number): number { return this.fluid.get(Grid.key(x, y, z)) ?? NO_FLUID; }
  nibble(x: number, y: number, z: number): number { return this.nibbles.get(Grid.key(x, y, z)) ?? 0; }
}

/** The offers as `dx,dy,dz,value` strings, sorted, and their count. */
function offers(type: number, r: FluidRuleReader, x: number, y: number, z: number, value: number): { list: string[]; count: number } {
  const out = new Int32Array(9 * OFFER_STRIDE);
  const count = ruleOffers(type, r, x, y, z, value, out);
  const list: string[] = [];
  for (let i = 0; i < count; i++) list.push(Array.from(out.subarray(i * OFFER_STRIDE, (i + 1) * OFFER_STRIDE)).join(','));
  return { list: list.sort(), count };
}

describe('fluidRules: the numbers (SP7a spec §4.1, D22)', () => {
  test('searches 4 / 2, steps 1 / 2, last levels 7 / 6', () => {
    expect([FLUID_SEARCH_WATER, FLUID_SEARCH_LAVA]).toEqual([4, 2]);
    expect([FLUID_STEP_WATER, FLUID_STEP_LAVA, FLUID_LAST_LEVEL_WATER, FLUID_LAST_LEVEL_LAVA]).toEqual([1, 2, 7, 6]);
    expect([searchOf(FLUID_WATER), stepOf(FLUID_WATER), lastLevelOf(FLUID_WATER)]).toEqual([4, 1, 7]);
    expect([searchOf(FLUID_LAVA), stepOf(FLUID_LAVA), lastLevelOf(FLUID_LAVA)]).toEqual([2, 2, 6]);
  });

  test('nextLevel: water +1 up to 7, lava 0 → 2 → 4 → 6, −1 past the last level', () => {
    for (let k = 0; k < 7; k++) expect(nextLevel(FLUID_WATER, k)).toBe(k + 1);
    expect(nextLevel(FLUID_WATER, 7)).toBe(-1);
    expect([0, 2, 4, 6].map((k) => nextLevel(FLUID_LAVA, k))).toEqual([2, 4, 6, -1]);
  });

  test('the value order: source < falling < flowing 1 … 7 < dry', () => {
    expect(FLUID_VALUE_SOURCE).toBeLessThan(FLUID_VALUE_FALLING);
    expect(FLUID_VALUE_FALLING).toBeLessThan(flowing(1));
    expect(flowing(FLUID_LAST_LEVEL_WATER)).toBeLessThan(FLUID_VALUE_DRY);
  });
});

describe('fluidRules: passability (D22)', () => {
  test('AIR and hold / displace states pass, block states stop fluid (a synthetic modes table)', () => {
    // State 0 (AIR) reads `block` in this table: AIR passes whatever its row says.
    const modes = new Uint8Array([0, 0, 1, 2]);
    expect(AIR).toBe(0);
    expect(isPassable(AIR, modes)).toBe(true);
    expect(isPassable(1, modes)).toBe(false);
    expect(isPassable(2, modes)).toBe(true);
    expect(isPassable(3, modes)).toBe(true);
  });

  test('with the registry\'s FLUID_MODE: AIR passes, stone stops', () => {
    expect(isPassable(AIR)).toBe(true);
    expect(isPassable(STONE)).toBe(false);
  });
});

describe('fluidRules: surface and corner heights (SP7a spec §6.1, §6.2)', () => {
  test('surfaceHeight: (8 − level)/9, 1 when falling or with the same fluid above', () => {
    expect(surfaceHeight(WATER_SOURCE, false)).toBe(8 / 9);
    for (let k = 1; k <= 7; k++) expect(surfaceHeight(packFluid(FLUID_WATER, k), false)).toBe((8 - k) / 9);
    // Small lava stands at any of the eight levels (SP7e spec §9.4).
    for (let k = 0; k <= 7; k++) expect(surfaceHeight(packFluid(FLUID_LAVA, k), false)).toBe((8 - k) / 9);
    expect(surfaceHeight(packFluid(FLUID_WATER, 0, true), false)).toBe(1);
    expect(surfaceHeight(packFluid(FLUID_LAVA, 0, true), false)).toBe(1);
    expect(surfaceHeight(WATER_SOURCE, true)).toBe(1);
    expect(surfaceHeight(packFluid(FLUID_WATER, 5), true)).toBe(1);
  });

  test('surfaceHeight under an occluder (ceiling-full, SP7b spec §9.2, D11): a source 1, a flowing level as before', () => {
    expect(surfaceHeight(WATER_SOURCE, false, true)).toBe(1);
    expect(surfaceHeight(packFluid(FLUID_WATER, 1), false, true)).toBe(7 / 9);
    expect(surfaceHeight(LAVA_SOURCE, false, true)).toBe(1);
    expect(surfaceHeight(packFluid(FLUID_LAVA, 2), false, true)).toBe(6 / 9);
    expect(surfaceHeight(packFluid(FLUID_WATER, 0, true), false, true)).toBe(1);
    // Without an occluder (the default) a source keeps its 8/9.
    expect(surfaceHeight(WATER_SOURCE, false, false)).toBe(8 / 9);
    expect(surfaceHeight(LAVA_SOURCE, false)).toBe(8 / 9);
  });

  test('occludesDown: a PASS opaque state with its down face full (stone); not air, glass, a torch or an unpublished −1', () => {
    expect(occludesDown(STONE)).toBe(true);
    for (const s of [AIR, GLASS, TORCH, -1]) expect(occludesDown(s), `state ${s}`).toBe(false);
  });

  test('the corner codes', () => {
    expect([CORNER_DRY, CORNER_SOLID, CORNER_FULL]).toEqual([-1, -2, 2]);
  });

  test('cornerHeight and cornerDrop: the weighted mean, h ≥ 0.8 weighing 10, dry 0 with weight 1, solid not counted', () => {
    const src = 8 / 9;
    expect(cornerHeight(src, src, src, src)).toBeCloseTo(8 / 9, 12);
    expect(cornerDrop(cornerHeight(src, src, src, src))).toBe(1);
    const sourceDry = cornerHeight(src, CORNER_DRY, CORNER_DRY, CORNER_DRY);
    expect(sourceDry).toBeCloseTo((10 * 8 / 9) / 13, 12);
    expect(sourceDry).toBeCloseTo(0.6838, 4);
    expect(cornerDrop(sourceDry)).toBe(3);
    const mixed = cornerHeight(src, 7 / 9, CORNER_DRY, CORNER_DRY);
    expect(mixed).toBeCloseTo((10 * 8 / 9 + 7 / 9) / 13, 12);
    expect(mixed).toBeCloseTo(0.7436, 4);
    expect(cornerDrop(mixed)).toBe(2);
    expect(cornerHeight(src, CORNER_SOLID, CORNER_SOLID, CORNER_SOLID)).toBeCloseTo(8 / 9, 12);
    const thin = cornerHeight(1 / 9, CORNER_DRY, CORNER_DRY, CORNER_DRY);
    expect(thin).toBeCloseTo((1 / 9) / 4, 12);
    expect(cornerDrop(thin)).toBe(8); // round(8.75) = 9, clamped to 8
    expect(cornerHeight(CORNER_SOLID, CORNER_SOLID, CORNER_SOLID, CORNER_SOLID)).toBe(0);
    for (let i = 0; i < 4; i++) {
      const h = [src, CORNER_DRY, CORNER_SOLID, 2 / 9];
      h[i] = CORNER_FULL;
      expect(cornerHeight(h[0]!, h[1]!, h[2]!, h[3]!)).toBe(1);
    }
    expect(cornerDrop(1)).toBe(0);
    expect(cornerDrop(0)).toBe(8);
  });

  test('splitV0V2: the diagonal joining the corners with the lower summed height, ties to v0-v2', () => {
    expect(splitV0V2(1, 0, 1, 0)).toBe(false);
    expect(splitV0V2(0, 1, 0, 1)).toBe(true);
    expect(splitV0V2(0.5, 0.5, 0.5, 0.5)).toBe(true);
    expect(splitV0V2(1, 0.25, 0, 0.75)).toBe(true);
  });
});

describe('fluidRules: nearestDropDirs (SP7a spec §4.1)', () => {
  /** A stone plane under y = 0 with holes at the given (x, z): each makes the voxel above it a drop. */
  const plane = (...holes: Array<[number, number]>): Grid => {
    const g = new Grid();
    for (const [x, z] of holes) g.setOpen(x, -1, z);
    return g;
  };

  test('a drop 3 east only → E; drops 3 east and 3 west → E|W', () => {
    expect(nearestDropDirs(FLUID_WATER, plane([3, 0]), 0, 0, 0)).toBe(E);
    expect(nearestDropDirs(FLUID_WATER, plane([3, 0], [-3, 0]), 0, 0, 0)).toBe(E | W);
    expect(nearestDropDirs(FLUID_WATER, plane([3, 0], [-2, 0]), 0, 0, 0)).toBe(W);
  });

  test('a drop off the axis reaches the sides that lie on a shortest path', () => {
    expect(nearestDropDirs(FLUID_WATER, plane([2, 2]), 0, 0, 0)).toBe(E | S);
  });

  test('beyond the search: a drop 5 away → 0 for water; lava: 3 away → 0, 2 away → its side', () => {
    expect(nearestDropDirs(FLUID_WATER, plane([5, 0]), 0, 0, 0)).toBe(0);
    expect(nearestDropDirs(FLUID_WATER, plane([4, 0]), 0, 0, 0)).toBe(E);
    expect(nearestDropDirs(FLUID_LAVA, plane([3, 0]), 0, 0, 0)).toBe(0);
    expect(nearestDropDirs(FLUID_LAVA, plane([0, 2]), 0, 0, 0)).toBe(S);
    expect(nearestDropDirs(FLUID_LAVA, plane([-1, 0]), 0, 0, 0)).toBe(W);
  });

  test('a wall between the voxel and the drop (no passable path) → 0', () => {
    const g = plane([3, 0]);
    for (let z = -6; z <= 6; z++) g.setSolid(2, 0, z);
    expect(nearestDropDirs(FLUID_WATER, g, 0, 0, 0)).toBe(0);
  });

  test('the path goes round a wall within the search', () => {
    // A wall block at (1, 0); the drop at (2, 0): the shortest paths go N or S round it, 4 steps.
    const g = plane([2, 0]).setSolid(1, 0, 0);
    expect(nearestDropDirs(FLUID_WATER, g, 0, 0, 0)).toBe(N | S);
    expect(nearestDropDirs(FLUID_LAVA, g, 0, 0, 0)).toBe(0);
  });

  test('no drop in reach on an open plane → 0', () => {
    const r: PassableReader = { passable: (_x, y) => y >= 0 };
    expect(nearestDropDirs(FLUID_WATER, r, 0, 0, 0)).toBe(0);
  });
});

describe('fluidRules: the nearest-drop search skips the fluid\'s own proto sources (SP7a spec §4.1, D22; rulings R21)', () => {
  /**
   * A pool of proto water sources 2 deep (y 0 and −1) over the stone plane, x −5 … −1, z −2 … 2; on its dry +x side
   * the plane at y 0 for 2 blocks, then a 1-block step down at x 2 (z −2 … 2): (2, 0, z) is a drop 3 blocks from the
   * shore source (−1, 0, 0). Every pool voxel at y 0 lies over water, which counted as a drop at distance 1 before R21.
   */
  const pool = (): Grid => {
    const g = new Grid();
    for (let x = -5; x <= -1; x++) {
      for (let z = -2; z <= 2; z++) g.setFluid(x, 0, z, WATER_SOURCE).setOpen(x, -1, z).setFluid(x, -1, z, WATER_SOURCE);
    }
    for (let z = -2; z <= 2; z++) g.setOpen(2, -1, z);
    return g;
  };

  test('a shore source of a pool finds the step on its dry side, 3 away, not the pool\'s own voxels over water', () => {
    const g = pool();
    expect(nearestDropDirsFor(FLUID_WATER, g, -1, 0, 0)).toBe(E);
    // ruleOffers' spread takes the same sides: one level-1 offer toward the step, none into the pool.
    expect(offers(FLUID_WATER, g, -1, 0, 0, FLUID_VALUE_SOURCE).list).toEqual([`1,0,0,${flowing(1)}`]);
  });

  test('a source inside the pool has no searchable side: no drop (0), so it offers to every open side (its own sources)', () => {
    const g = pool();
    expect(nearestDropDirsFor(FLUID_WATER, g, -3, 0, 0)).toBe(0);
    expect(offers(FLUID_WATER, g, -3, 0, 0, FLUID_VALUE_SOURCE).count).toBe(4);
  });

  test('a pool enclosed by solid still spreads nothing outward: every offer targets one of its own sources', () => {
    const g = new Grid().setOpen(4, -1, 0);
    for (let x = -1; x <= 1; x++) for (let z = -1; z <= 1; z++) g.setFluid(x, 0, z, WATER_SOURCE);
    for (let x = -2; x <= 2; x++) for (let z = -2; z <= 2; z++) if (Math.abs(x) === 2 || Math.abs(z) === 2) g.setSolid(x, 0, z);
    expect(nearestDropDirsFor(FLUID_WATER, g, 1, 0, 0)).toBe(0);
    const o = offers(FLUID_WATER, g, 1, 0, 0, FLUID_VALUE_SOURCE);
    expect(o.count).toBeGreaterThan(0);
    for (const t of o.list) {
      const [dx, , dz] = t.split(',').map(Number);
      expect(g.protoFluid(1 + dx!, 0, dz!)).toBe(WATER_SOURCE);
    }
  });

  test('a flowing or falling proto water voxel is still walked through; a proto source in its place is not', () => {
    // The drop at (2, 0, 0); the path east crosses (1, 0, 0).
    for (const byte of [packFluid(FLUID_WATER, 3), packFluid(FLUID_WATER, 0, true)]) {
      const g = new Grid().setOpen(2, -1, 0).setFluid(1, 0, 0, byte);
      expect(nearestDropDirsFor(FLUID_WATER, g, 0, 0, 0)).toBe(E);
    }
    // A source at (1, 0, 0) closes the east side: the shortest paths go round it, N or S, 4 steps.
    const g = new Grid().setOpen(2, -1, 0).setFluid(1, 0, 0, WATER_SOURCE);
    expect(nearestDropDirsFor(FLUID_WATER, g, 0, 0, 0)).toBe(N | S);
  });

  test('lava skips its own proto sources: a lava shore source finds a drop 2 away on its dry side', () => {
    const g = new Grid().setOpen(1, -1, 0);
    for (const x of [-2, -1]) g.setFluid(x, 0, 0, LAVA_SOURCE).setOpen(x, -1, 0).setFluid(x, -1, 0, LAVA_SOURCE);
    expect(nearestDropDirsFor(FLUID_LAVA, g, -1, 0, 0)).toBe(E);
    expect(offers(FLUID_LAVA, g, -1, 0, 0, FLUID_VALUE_SOURCE).list).toEqual([`1,0,0,${flowing(2)}`]);
  });

  test('the drop test is unchanged: the fluid\'s own proto source under a searched voxel makes it a drop', () => {
    // A flowing voxel at (0, 0, 0) over stone; a proto source at (2, −1, 0) under open air at (2, 0, 0).
    const g = new Grid().setOpen(2, -1, 0).setFluid(2, -1, 0, WATER_SOURCE);
    expect(nearestDropDirsFor(FLUID_WATER, g, 0, 0, 0)).toBe(E);
  });
});

describe('fluidRules: ruleOffers, one step of §4.1\'s rules (D22)', () => {
  test('a source on a plane: four level-1 offers', () => {
    const g = new Grid().setFluid(0, 0, 0, WATER_SOURCE);
    const o = offers(FLUID_WATER, g, 0, 0, 0, FLUID_VALUE_SOURCE);
    expect(o.list).toEqual([`-1,0,0,${flowing(1)}`, `0,0,-1,${flowing(1)}`, `0,0,1,${flowing(1)}`, `1,0,0,${flowing(1)}`]);
  });

  test('lava\'s step: a lava source offers level 2', () => {
    const g = new Grid().setFluid(0, 0, 0, LAVA_SOURCE);
    const o = offers(FLUID_LAVA, g, 0, 0, 0, FLUID_VALUE_SOURCE);
    expect(o.count).toBe(4);
    for (const t of o.list) expect(t.split(',').slice(3)).toEqual([`${flowing(2)}`]);
    // Lava's last level offers nothing sideways.
    expect(offers(FLUID_LAVA, g, 5, 0, 5, flowing(6)).count).toBe(0);
  });

  test('flowing water spreads its level + 1 toward the nearest drop only', () => {
    const g = new Grid().setOpen(3, -1, 0);
    const o = offers(FLUID_WATER, g, 0, 0, 0, flowing(2));
    expect(o.list).toEqual([`1,0,0,${flowing(3)}`]);
    expect(offers(FLUID_WATER, g, 0, 0, 0, flowing(7)).count).toBe(0);
  });

  test('a falling voxel over a passable voxel: one falling offer, no spread', () => {
    const g = new Grid(false);
    const o = offers(FLUID_WATER, g, 0, 5, 0, FLUID_VALUE_FALLING);
    expect(o.list).toEqual([`0,-1,0,${FLUID_VALUE_FALLING}`]);
  });

  test('a falling voxel landed on solid spreads as a source would (level 1)', () => {
    const g = new Grid();
    const o = offers(FLUID_WATER, g, 0, 0, 0, FLUID_VALUE_FALLING);
    expect(o.list).toEqual([`-1,0,0,${flowing(1)}`, `0,0,-1,${flowing(1)}`, `0,0,1,${flowing(1)}`, `1,0,0,${flowing(1)}`]);
  });

  test('a flowing voxel over a proto source of its fluid spreads over it and offers no fall', () => {
    const g = new Grid(false).setFluid(0, -1, 0, WATER_SOURCE);
    const o = offers(FLUID_WATER, g, 0, 0, 0, flowing(1));
    expect(o.count).toBe(4);
    expect(o.list.every((t) => t.startsWith('-1,0,0') || t.startsWith('1,0,0') || t.startsWith('0,0,'))).toBe(true);
  });

  test('new sources: a passable proto-dry voxel between two proto sources over stone is offered as a source', () => {
    const g = new Grid().setFluid(-1, 0, 0, WATER_SOURCE).setFluid(1, 0, 0, WATER_SOURCE);
    const o = offers(FLUID_WATER, g, -1, 0, 0, FLUID_VALUE_SOURCE);
    expect(o.list).toContain(`1,0,0,${FLUID_VALUE_SOURCE}`);
    expect(o.list).toContain(`1,0,0,${flowing(1)}`);
    expect(o.count).toBe(5);
    // Over air the gap is no new source; nor with one proto source; nor for lava.
    const overAir = new Grid().setFluid(-1, 0, 0, WATER_SOURCE).setFluid(1, 0, 0, WATER_SOURCE).setOpen(0, -1, 0);
    expect(offers(FLUID_WATER, overAir, -1, 0, 0, FLUID_VALUE_SOURCE).list).not.toContain(`1,0,0,${FLUID_VALUE_SOURCE}`);
    const single = new Grid().setFluid(-1, 0, 0, WATER_SOURCE);
    expect(offers(FLUID_WATER, single, -1, 0, 0, FLUID_VALUE_SOURCE).list).not.toContain(`1,0,0,${FLUID_VALUE_SOURCE}`);
    const lava = new Grid().setFluid(-1, 0, 0, LAVA_SOURCE).setFluid(1, 0, 0, LAVA_SOURCE);
    expect(offers(FLUID_LAVA, lava, -1, 0, 0, FLUID_VALUE_SOURCE).list.some((t) => t.endsWith(`,${FLUID_VALUE_SOURCE}`))).toBe(false);
    // Over a proto water source the gap is a new source too.
    const overSource = new Grid(false).setFluid(-1, 0, 0, WATER_SOURCE).setFluid(1, 0, 0, WATER_SOURCE).setFluid(0, -1, 0, WATER_SOURCE)
      .setSolid(-1, -1, 0);
    expect(offers(FLUID_WATER, overSource, -1, 0, 0, FLUID_VALUE_SOURCE).list).toContain(`1,0,0,${FLUID_VALUE_SOURCE}`);
  });

  test('the maximal case: nine offers (the fall, four spreads, four new sources), none lost in 36 ints', () => {
    const g = new Grid().setFluid(0, 0, 0, WATER_SOURCE).setOpen(0, -1, 0);
    for (const [dx, dz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const) g.setFluid(dx, 0, dz, WATER_SOURCE);
    const out = new Int32Array(36);
    const ret = ruleOffers(FLUID_WATER, g, 0, 0, 0, FLUID_VALUE_SOURCE, out);
    expect(ret).toBe(9);
    const list: string[] = [];
    for (let i = 0; i < 9; i++) list.push(Array.from(out.subarray(i * OFFER_STRIDE, (i + 1) * OFFER_STRIDE)).join(','));
    expect(list.sort()).toEqual([
      `-1,0,0,${FLUID_VALUE_SOURCE}`, `-1,0,0,${flowing(1)}`, `0,-1,0,${FLUID_VALUE_FALLING}`, `0,0,-1,${FLUID_VALUE_SOURCE}`,
      `0,0,-1,${flowing(1)}`, `0,0,1,${FLUID_VALUE_SOURCE}`, `0,0,1,${flowing(1)}`, `1,0,0,${FLUID_VALUE_SOURCE}`,
      `1,0,0,${flowing(1)}`,
    ].sort());
  });

  test('no abyss stop (rulings R23): water offers into nibble-3 air as into any other (the fall, the spread)', () => {
    const g = new Grid().setFluid(0, 0, 0, WATER_SOURCE).setNibble(1, 0, 0, ABYSS);
    const o = offers(FLUID_WATER, g, 0, 0, 0, FLUID_VALUE_SOURCE);
    expect(o.count).toBe(4);
    expect(o.list).toContain(`1,0,0,${flowing(1)}`);
    const fall = new Grid(false).setNibble(0, 4, 0, ABYSS);
    expect(offers(FLUID_WATER, fall, 0, 5, 0, FLUID_VALUE_FALLING)).toEqual({ list: [`0,-1,0,${FLUID_VALUE_FALLING}`], count: 1 });
    // A new source between two proto sources in abyss air, as anywhere.
    const pair = new Grid().setFluid(-1, 0, 0, WATER_SOURCE).setFluid(1, 0, 0, WATER_SOURCE).setNibble(0, 0, 0, ABYSS);
    expect(offers(FLUID_WATER, pair, -1, 0, 0, FLUID_VALUE_SOURCE).list).toContain(`1,0,0,${FLUID_VALUE_SOURCE}`);
    const lava = new Grid().setFluid(0, 0, 0, LAVA_SOURCE).setNibble(1, 0, 0, ABYSS);
    expect(offers(FLUID_LAVA, lava, 0, 0, 0, FLUID_VALUE_SOURCE).list).toContain(`1,0,0,${flowing(2)}`);
  });

  test('the other type\'s proto fluid counts as block', () => {
    // Water beside proto lava: no offer into it.
    const g = new Grid().setFluid(0, 0, 0, WATER_SOURCE).setFluid(1, 0, 0, LAVA_SOURCE);
    const o = offers(FLUID_WATER, g, 0, 0, 0, FLUID_VALUE_SOURCE);
    expect(o.count).toBe(3);
    expect(o.list.some((t) => t.startsWith('1,0,0'))).toBe(false);
    // Falling water over proto lava: no fall; it has landed, so it spreads (level 1).
    const over = new Grid(false).setFluid(0, -1, 0, LAVA_SOURCE);
    const landed = offers(FLUID_WATER, over, 0, 0, 0, FLUID_VALUE_FALLING);
    expect(landed.list).toEqual([`-1,0,0,${flowing(1)}`, `0,0,-1,${flowing(1)}`, `0,0,1,${flowing(1)}`, `1,0,0,${flowing(1)}`]);
    // Lava beside proto water likewise; and the drop search does not pass through it.
    const lava = new Grid().setFluid(0, 0, 0, LAVA_SOURCE).setFluid(-1, 0, 0, WATER_SOURCE).setOpen(1, -1, 0).setFluid(1, -1, 0, WATER_SOURCE);
    // (1, 0, 0)'s voxel below holds proto water: block for lava, so it is no drop and lava spreads to every open side.
    expect(offers(FLUID_LAVA, lava, 0, 0, 0, FLUID_VALUE_SOURCE).list).toEqual([`0,0,-1,${flowing(2)}`, `0,0,1,${flowing(2)}`, `1,0,0,${flowing(2)}`]);
  });
});

describe('fluidRules: voxels the reader does not know (SP7f spec §6.3)', () => {
  /** A corridor along x (z 0) over stone, unknown from x = `edge` on (read as rock). */
  class EdgeGrid extends Grid {
    allow = false;
    readonly edge: number;
    constructor(edge: number) {
      super();
      this.edge = edge;
      for (let x = -8; x <= 8; x++) this.setSolid(x, 0, -1).setSolid(x, 0, 1);
    }
    known(x: number, _z: number): boolean { return x < this.edge; }
    override passable(x: number, y: number, z: number): boolean { return this.known(x, z) && super.passable(x, y, z); }
  }
  /** The return, and the offers behind it as `offers` lists them. */
  const ask = (g: EdgeGrid, value: number, allow: boolean): { ret: number; list: string[] } => {
    g.allow = allow;
    const out = new Int32Array(9 * OFFER_STRIDE);
    const ret = ruleOffers(FLUID_WATER, g, 0, 0, 0, value, out);
    const list: string[] = [];
    for (let i = 0; i < (ret & 15); i++) list.push(Array.from(out.subarray(i * OFFER_STRIDE, (i + 1) * OFFER_STRIDE)).join(','));
    return { ret, list: list.sort() };
  };
  const EAST = `1,0,0,${flowing(2)}`;
  const WEST = `-1,0,0,${flowing(2)}`;

  test.each([
    // [the drop's x, unknown from x, the offers every content gives, those some content gives, whether they differ]
    { drop: null, edge: 2, sure: [EAST], allowed: [WEST, EAST], bit: 16 },
    { drop: -3, edge: 2, sure: [], allowed: [WEST, EAST], bit: 16 },
    { drop: -3, edge: 3, sure: [WEST], allowed: [WEST, EAST], bit: 16 },
    { drop: -3, edge: 4, sure: [WEST], allowed: [WEST], bit: 0 },
  ])('the search: drop at $drop, unknown from $edge', ({ drop, edge, sure, allowed, bit }) => {
    const g = new EdgeGrid(edge);
    if (drop !== null) g.setOpen(drop, -1, 0);
    expect(ask(g, flowing(1), false)).toEqual({ ret: sure.length + bit, list: sure });
    expect(ask(g, flowing(1), true)).toEqual({ ret: allowed.length + bit, list: allowed });
  });

  test('a new source: an unknown neighbour is no source, and the offer is uncertain where it would make the second', () => {
    // The drop at distance 1 settles the spread (west), so the bit is the new source's at (1, 0, 0).
    const g = new EdgeGrid(2).setFluid(0, 0, 0, WATER_SOURCE).setOpen(-1, -1, 0) as EdgeGrid;
    const west = `-1,0,0,${flowing(1)}`;
    expect(ask(g, FLUID_VALUE_SOURCE, false)).toEqual({ ret: 17, list: [west] });
    expect(ask(g, FLUID_VALUE_SOURCE, true)).toEqual({ ret: 18, list: [west, `1,0,0,${FLUID_VALUE_SOURCE}`] });
    // One block further the neighbour is known and dry: nothing is uncertain.
    const far = new EdgeGrid(3).setFluid(0, 0, 0, WATER_SOURCE).setOpen(-1, -1, 0) as EdgeGrid;
    expect(ask(far, FLUID_VALUE_SOURCE, false)).toEqual({ ret: 1, list: [west] });
  });
});

describe('fluidRules: the finite share and the room search (SP7c §3.4)', () => {
  /** `shareEighths(n, sides, out, lead)` as [out in FACES order (N, E, S, W), kept], `sides` checked unmodified. */
  const share = (n: number, sides: number[], lead?: number): [number[], number] => {
    const s = Int32Array.from(sides);
    const out = new Int32Array(4).fill(99);
    const kept = lead === undefined ? shareEighths(n, s, out) : shareEighths(n, s, out, lead);
    expect(Array.from(s), 'sides unmodified').toEqual(sides);
    return [Array.from(out), kept];
  };

  test('shareEighths(8, [0, 0, 0, 0]) gives W 2, E 2, N 1, S 1 and keeps 2', () => {
    // Each eighth to the least, ties W, E, N, S, while the receiver holds ≤ giver − 2; "2, 2, 2, 1, kept 1" would leave
    // the giver below a receiver, against §3.4.
    expect(share(8, [0, 0, 0, 0])).toEqual([[1, 2, 1, 2], 2]);
  });

  test('shareEighths: a fuller side, a side that is no candidate, too little to give, a lone candidate, a larger lead', () => {
    expect(share(5, [3, 0, -1, 0])).toEqual([[0, 1, 0, 2], 2]);
    expect(share(1, [0, 0, 0, 0])).toEqual([[0, 0, 0, 0], 1]);
    expect(share(8, [7, 7, 7, 7])).toEqual([[0, 0, 0, 0], 8]);
    expect(share(3, [0, -1, -1, -1])).toEqual([[1, 0, 0, 0], 2]);
    expect(share(8, [0, 0, 0, 0], 3), 'lead 3: W 2, E 1, N 1, S 1').toEqual([[1, 1, 1, 2], 3]);
  });

  test('shareEighths conserves volume and never leaves the giver below a receiver', () => {
    for (let n = 0; n <= 8; n++) {
      for (const sides of [[0, 0, 0, 0], [1, 2, 3, 4], [-1, 0, -1, 6], [5, 5, -1, -1], [-1, -1, -1, -1]]) {
        const [out, kept] = share(n, sides);
        expect(kept + out.reduce((a, b) => a + b, 0), `${n} ${sides}`).toBe(n);
        for (let f = 0; f < 4; f++) {
          if (sides[f]! < 0) expect(out[f], 'no candidate receives nothing').toBe(0);
          else if (out[f]! > 0) expect(sides[f]! + out[f]!, `${n} ${sides} side ${f}`).toBeLessThanOrEqual(kept);
        }
      }
    }
  });

  /**
   * A `Grid` whose `room` is §3.4's for finite water alone: passable and dry, or holding finite water (bit 7) below 8/8.
   * Proto bytes stand for current values here.
   */
  class RoomGrid extends Grid implements RoomReader {
    room(x: number, y: number, z: number): boolean {
      if (!this.passable(x, y, z)) return false;
      const b = this.protoFluid(x, y, z);
      return fluidType(b) === 0 || (fluidFinite(b) && volumeOf(b) < 8);
    }
  }
  const FULL = WATER_SOURCE | FLUID_FINITE;

  /** A full finite lake at y −1, x and z −5 … 5, under the open layer y 0 (the plane y < −1 stone). */
  const lake = (): RoomGrid => {
    const g = new RoomGrid();
    for (let x = -5; x <= 5; x++) for (let z = -5; z <= 5; z++) g.setOpen(x, -1, z).setFluid(x, -1, z, FULL);
    return g;
  };

  test('nearestRoomDirs: a hole 3 east → E only', () => {
    const g = new RoomGrid().setOpen(3, -1, 0);
    expect(g.room(3, -1, 0)).toBe(true);
    expect(nearestRoomDirs(g, 0, 0, 0)).toBe(E);
    // The rules' search otherwise: the nearest, round a wall, nothing beyond the reach.
    expect(nearestRoomDirs(new RoomGrid().setOpen(3, -1, 0).setOpen(-2, -1, 0), 0, 0, 0)).toBe(W);
    expect(nearestRoomDirs(new RoomGrid().setOpen(2, -1, 0).setSolid(1, 0, 0), 0, 0, 0)).toBe(N | S);
    expect(nearestRoomDirs(new RoomGrid().setOpen(5, -1, 0), 0, 0, 0)).toBe(0);
    expect(nearestRoomDirs(new RoomGrid().setOpen(3, -1, 0), 0, 0, 0, 2), 'reach 2').toBe(0);
  });

  test('water below a full lake is not a drop', () => {
    const g = lake();
    // Every voxel below the searched layer is passable, so the rules' drop test would take every side at distance 1.
    expect(nearestDropDirs(FLUID_WATER, g, 0, 0, 0)).toBe(ALL);
    expect(nearestRoomDirs(g, 0, 0, 0)).toBe(0);
  });

  test('finite 4/8 below a side is a drop', () => {
    const g = lake().setFluid(1, -1, 0, packFluid(FLUID_WATER, 4, false, false, true));
    expect(nearestRoomDirs(g, 0, 0, 0)).toBe(E);
    // Below the voxel itself does not count: the search starts at its sides.
    expect(nearestRoomDirs(lake().setFluid(0, -1, 0, packFluid(FLUID_WATER, 4, false, false, true)), 0, 0, 0)).toBe(0);
  });

  test('nearestRoomDirs: reach 1 … 4, a RangeError beyond', () => {
    const g = new RoomGrid().setOpen(1, -1, 0);
    expect(nearestRoomDirs(g, 0, 0, 0, 1)).toBe(E);
    expect(nearestRoomDirs(g, 0, 0, 0, 4)).toBe(E);
    expect(() => nearestRoomDirs(g, 0, 0, 0, 5)).toThrow(RangeError);
    expect(() => nearestRoomDirs(g, 0, 0, 0, 0)).toThrow(RangeError);
  });
});
