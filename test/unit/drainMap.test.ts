/**
 * The per-layer drain map (SP7c spec §3.4 step 3, "The map" and "Classes on the map"; Point 1 (a), D20): for a layer
 * y, a voxel's distance is the least, over the openings at y in the opening columns of its column's 3 × 3, of the
 * breadth-first distance from the opening through voxels at y holding finite water at a glance, each opening's search
 * inside its own column's 3 × 3 (48 × 48). Openings are passable, dry or finite at a glance, with room below at a
 * glance. The map reads only the `DrainView` of the tick's start, and a grid per (layer, opening column) is built at
 * its first query and kept for the tick.
 */
import { describe, expect, test } from 'vitest';
import { CAVE_KIND } from '../../src/core/constants';
import { createDrainMaps, type DrainView } from '../../src/sim/drainMap';
import { CLASS_PERMANENT, createPermanence } from '../../src/sim/permanence';
import { FLUID_FINITE, FLUID_WATER, fluidType, packFluid, WATER_SOURCE } from '../../src/world/blocks/fluid';
import { AIR, STONE } from '../../src/world/blocks/index';
import { createSimWorld, uniformSample, type SimWorld } from '../harness/simWorld';

const water = (level: number): number => packFluid(FLUID_WATER, level);
/** The finite byte of n eighths (bit 7, level 8 − n). */
const finite = (n: number): number => packFluid(FLUID_WATER, 8 - n, false, false, true);

/**
 * The fixture: a 64 × 64 box at x0 = z0 = −16 (columns −1 … 2), stone up to y 10 under air; a one-layer lake of proto
 * water sources at y 10, x 1 … 40, z 1 … 20, rimmed by the stone around it; the opening a dry voxel at (0, 10, 10) in
 * the west rim with air below it at (0, 9, 10). With `tagged`, the lake's voxels carry a cave byte (aquifer water) and
 * untagged water at (1, 10, 0) in the north rim joins them to the sea.
 */
function lakeWorld(o: { tagged?: boolean } = {}): SimWorld {
  const w = createSimWorld({ x0: -16, y0: 4, z0: -16, w: 64, h: 12, d: 64 }, (y) => (y <= 10 ? STONE : AIR));
  for (let z = 1; z <= 20; z++) {
    for (let x = 1; x <= 40; x++) {
      w.setFluid(x, 10, z, WATER_SOURCE);
      if (o.tagged === true) w.setCave(x, 10, z, CAVE_KIND.cheese);
    }
  }
  if (o.tagged === true) w.setFluid(1, 10, 0, WATER_SOURCE);
  w.setBlock(0, 10, 10, AIR).setBlock(0, 9, 10, AIR);
  return w;
}

/** The classifier over `w`'s columns, every corner a lake's (`lakeMask` 1) or the sea's (0). */
const permanenceOf = (w: SimWorld, lakeMask: 0 | 1) =>
  createPermanence({ ...w.columnViews(), sample: uniformSample({ lakeMask, surfaceWaterLevel: 10 }) });

/**
 * The `DrainView` of `w`'s current values as they are now (a snapshot), by Task 16's rule: water is permanent at a
 * glance when its fluid byte has bit 7 clear and differs from the generated one, or equals it where `openWater` holds.
 */
function viewOf(w: SimWorld, openWater: (x: number, y: number, z: number) => boolean): DrainView {
  const start = w.snapshot();
  return {
    published: (cx, cz) => w.published(cx, cz),
    startValue: (x, y, z) => start.valueAt(x, y, z),
    permanentAtAGlance: (x, y, z) => {
      const sv = start.valueAt(x, y, z);
      if (sv < 0 || fluidType(sv & 0xFF) !== FLUID_WATER || (sv & FLUID_FINITE) !== 0) return false;
      const g = w.generated(x, y, z);
      return g >= 0 && ((sv & 0xFF) !== (g & 0xFF) || openWater(x, y, z));
    },
  };
}

/** The lake's view with its classifier's open water (`lakeMask` 1: the lake is finite at a glance). */
const lakeView = (w: SimWorld): DrainView => {
  const p = permanenceOf(w, 1);
  return viewOf(w, (x, y, z) => p.openWater(x, y, z));
};

/** A fresh map set bound to `v`. */
function mapsOf(v: DrainView) {
  const m = createDrainMaps();
  m.beginTick(v);
  return m;
}

describe('the per-layer drain map (SP7c spec §3.4 step 3, Point 1 (a))', () => {
  test('one opening at the lake\'s rim: distances are the BFS through finite water, only inside the opening column\'s 3 × 3', () => {
    const m = mapsOf(lakeView(lakeWorld()));
    expect(m.distance(1, 10, 10)).toBe(1);
    expect(m.distance(31, 10, 10)).toBe(31);
    expect(m.distance(31, 10, 1), 'Manhattan through the lake').toBe(40);
    expect(m.distance(32, 10, 10), 'outside column (0, 0)\'s 3 × 3').toBe(-1);
    expect(m.distance(0, 10, 10), 'the opening').toBe(0);
    // The rim and the air above are no path; the layer below has no opening.
    expect(m.distance(0, 10, 9)).toBe(-1);
    expect(m.distance(1, 9, 10)).toBe(-1);
    // `cx`, `cz` name the 3 × 3 whose opening columns count: column (2, 0)'s leaves out the opening's column (0, 0).
    expect(m.distance(31, 10, 10, 2, 0)).toBe(-1);
    expect(m.distance(31, 10, 10, 1, 0)).toBe(31);
  });

  test('two openings → the least', () => {
    const w = lakeWorld();
    // A second opening in the south rim, column (1, 1), with air below.
    w.setBlock(20, 10, 21, AIR).setBlock(20, 9, 21, AIR);
    const m = mapsOf(lakeView(w));
    expect(m.distance(20, 10, 20)).toBe(1);
    expect(m.distance(20, 10, 21)).toBe(0);
    expect(m.distance(1, 10, 10)).toBe(1);
    // Between the two: (10, 10, 15) is 10 + 5 from the west opening, 10 + 6 from the south one.
    expect(m.distance(10, 10, 15)).toBe(15);
    expect(m.distance(15, 10, 18)).toBe(8);
  });

  test('the map depends on the start view alone', () => {
    const w = lakeWorld();
    w.setBlock(20, 10, 21, AIR).setBlock(20, 9, 21, AIR);
    const v = lakeView(w);
    const points: Array<[number, number, number]> = [];
    for (let z = -1; z <= 22; z++) for (let x = -1; x <= 42; x++) points.push([x, 10, z]);
    const first = mapsOf(v);
    const forward = points.map(([x, y, z]) => first.distance(x, y, z));
    // The current values change (half the lake drained, the opening filled): the view is the start's.
    for (let z = 1; z <= 10; z++) for (let x = 1; x <= 40; x++) w.write(x, 10, z, AIR << 8);
    w.write(0, 10, 10, (AIR << 8) | finite(8));
    const second = mapsOf(v);
    const backward = [...points].reverse().map(([x, y, z]) => second.distance(x, y, z)).reverse();
    expect(backward).toEqual(forward);
    // The same instance on a new tick over the same view, queried in reverse too.
    first.beginTick(v);
    expect([...points].reverse().map(([x, y, z]) => first.distance(x, y, z)).reverse()).toEqual(forward);
    expect(forward.filter((d) => d >= 0).length, 'the reached voxels: the openings and the lake inside the 3 × 3s').toBeGreaterThan(600);
  });

  test('water permanent at a glance is not a path', () => {
    const w = lakeWorld();
    // A strip across the lake at x = 10 holding permanent water (bit 7 clear, not the generated byte).
    for (let z = 1; z <= 20; z++) w.write(10, 10, z, (AIR << 8) | water(1));
    const m = mapsOf(lakeView(w));
    expect(m.distance(9, 10, 10)).toBe(9);
    expect(m.distance(10, 10, 10)).toBe(-1);
    expect(m.distance(11, 10, 10)).toBe(-1);
    expect(m.distance(30, 10, 5)).toBe(-1);
  });

  test('the sea-connected cave water reads finite on the map', () => {
    const w = lakeWorld({ tagged: true });
    const p = permanenceOf(w, 0);
    // Joined to the sea inside its column's 3 × 3: permanent by its exact class, finite at a glance.
    expect(p.classOf(1, 10, 1)).toBe(CLASS_PERMANENT);
    expect(p.classOf(5, 10, 10)).toBe(CLASS_PERMANENT);
    expect(p.openWater(5, 10, 10)).toBe(false);
    expect(p.openWater(1, 10, 0), 'the sea').toBe(true);
    const m = mapsOf(viewOf(w, (x, y, z) => p.openWater(x, y, z)));
    expect(m.distance(1, 10, 10)).toBe(1);
    expect(m.distance(31, 10, 10)).toBe(31);
    expect(m.distance(1, 10, 0), 'the sea is no path').toBe(-1);
  });

  test('room below at a glance', () => {
    // Over 8/8 finite water the dry rim voxel is not an opening: no distance anywhere.
    const full = lakeWorld();
    full.write(0, 9, 10, (AIR << 8) | finite(8));
    const a = mapsOf(lakeView(full));
    expect(a.distance(0, 10, 10)).toBe(-1);
    expect(a.distance(1, 10, 10)).toBe(-1);
    expect(a.layersBuilt, 'no opening, no grid').toBe(0);
    // Over 7/8 it is.
    const part = lakeWorld();
    part.write(0, 9, 10, (AIR << 8) | finite(7));
    const b = mapsOf(lakeView(part));
    expect(b.distance(0, 10, 10)).toBe(0);
    expect(b.distance(1, 10, 10)).toBe(1);
    // Over permanent water at a glance (it absorbs what falls) it is too; over stone it is not.
    const perm = lakeWorld();
    perm.write(0, 9, 10, (AIR << 8) | water(2));
    expect(mapsOf(lakeView(perm)).distance(0, 10, 10)).toBe(0);
    const rock = lakeWorld();
    rock.setBlock(0, 9, 10, STONE);
    expect(mapsOf(lakeView(rock)).distance(0, 10, 10)).toBe(-1);
    // A finite voxel with room below is an opening itself: the lake's (5, 10, 5) over a dug hole.
    const dug = lakeWorld();
    dug.setBlock(0, 9, 10, STONE).setBlock(5, 9, 5, AIR);
    const d = mapsOf(lakeView(dug));
    expect(d.distance(5, 10, 5)).toBe(0);
    expect(d.distance(7, 10, 6)).toBe(3);
    expect(d.distance(0, 10, 10), 'the old opening, over stone').toBe(-1);
  });

  test('layersBuilt counts the grids built in the tick', () => {
    const m = createDrainMaps();
    const v = lakeView(lakeWorld());
    m.beginTick(v);
    expect(m.layersBuilt).toBe(0);
    for (const [x, z] of [[1, 10], [31, 1], [5, 5], [0, 10], [40, 20], [-5, -5]] as const) m.distance(x, 10, z);
    expect(m.layersBuilt, 'one layer of one opening column').toBe(1);
    // y 11: the air above the dry opening, which has room below, is the layer's one opening.
    expect(m.distance(0, 11, 10)).toBe(0);
    expect(m.layersBuilt, 'another layer').toBe(2);
    m.distance(1, 10, 10);
    m.distance(0, 11, 10);
    expect(m.layersBuilt, 'kept for the tick').toBe(2);
    m.beginTick(v);
    expect(m.layersBuilt, 'a new tick').toBe(0);
    expect(m.distance(1, 10, 10)).toBe(1);
    expect(m.layersBuilt).toBe(1);
  });
});
