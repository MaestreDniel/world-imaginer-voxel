/**
 * The per-layer drain map (SP7c spec §3.4 step 3, "The map" and "Classes on the map"; Point 1 (a), D20): for a layer
 * y, a voxel's distance is the least, over the openings at y in the opening columns of its column's 3 × 3, of the
 * breadth-first distance from the opening through voxels at y holding finite water at a glance, each opening's search
 * inside its own column's 3 × 3 (48 × 48). Openings are passable, dry or finite at a glance, with room below at a
 * glance. The map reads only the `DrainView` of the tick's start, and a grid per (layer, opening column) is built at
 * its first query and kept for the tick. A distance over column P's 3 × 3 reads the world of P's 5 × 5 (`needs`); a
 * build that meets a column not Published is not built, and the read returns −1, counted in `missing` (Task 18).
 */
import { describe, expect, test } from 'vitest';
import { CAVE_KIND } from '../../src/core/constants';
import { colKey } from '../../src/core/coords';
import { createDrainMaps, drainCell, drainView, type DrainView } from '../../src/sim/drainMap';
import { CLASS_PERMANENT, createPermanence } from '../../src/sim/permanence';
import { FLUID_WATER, packFluid, WATER_SOURCE } from '../../src/world/blocks/fluid';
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
 * The `DrainView` of `w`'s current values as they are now (a snapshot), by the stepper's own rule (`drainView`): water
 * is permanent at a glance when its fluid byte has bit 7 clear and differs from the generated one, or equals it where
 * `openWater` holds.
 */
function viewOf(w: SimWorld, openWater: (x: number, y: number, z: number) => boolean): DrainView {
  const start = w.snapshot();
  return drainView(w, (x, y, z) => start.valueAt(x, y, z), openWater);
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

  test('needs names P\'s 5 × 5', () => {
    const m = createDrainMaps();
    const out = new Float64Array(32).fill(-1);
    expect(m.needs(2, -3, out)).toBe(25);
    const want: number[] = [];
    for (let cz = -5; cz <= -1; cz++) for (let cx = 0; cx <= 4; cx++) want.push(colKey(cx, cz));
    expect(want[0]).toBe(colKey(0, -5));
    expect(want[24]).toBe(colKey(4, -1));
    expect(Array.from(out.subarray(0, 25))).toEqual(want);
    expect(Array.from(out.subarray(25)), 'nothing past the 25').toEqual(new Array<number>(7).fill(-1));
  });

  test('a build with an unpublished column sets missing', () => {
    // Task 16's lake: column (0, 0)'s search from the west rim's opening reaches the lake's voxels in column (1, 1).
    const w = lakeWorld();
    const p = permanenceOf(w, 1);
    const open = (x: number, y: number, z: number): boolean => p.openWater(x, y, z);
    w.unpublish(1, 1);
    const m = createDrainMaps();
    m.beginTick(viewOf(w, open));
    expect(m.missing).toBe(0);
    expect(m.distance(5, 10, 10)).toBe(-1);
    expect(m.missing).toBe(1);
    expect(m.layersBuilt, 'that grid is not built').toBe(0);
    // Its own column (1, 1), not Published, holds no opening the map can read: a read of column (2, 2)'s voxel over
    // its 3 × 3 consults only it and columns outside the box, nothing met.
    expect(m.distance(40, 10, 40)).toBe(-1);
    expect(m.missing).toBe(1);
    // Published again after `beginTick`: its distance, nothing missing.
    w.publish(1, 1);
    m.beginTick(viewOf(w, open));
    expect(m.missing).toBe(0);
    expect(m.distance(5, 10, 10)).toBe(5);
    expect(m.missing).toBe(0);
    expect(m.layersBuilt).toBe(1);
  });

  test('the grids are kept for the tick', () => {
    // The lake with an opening in each of its six columns (0 … 2, 0 … 1): a hole dug under one lake voxel each, and
    // the west rim's dry opening in column (0, 0).
    const w = lakeWorld();
    for (const [x, z] of [[8, 8], [24, 8], [36, 8], [8, 18], [24, 18], [36, 18]] as const) w.setBlock(x, 9, z, AIR);
    const m = createDrainMaps();
    m.beginTick(lakeView(w));
    // 10,000 queries over the layer, each a voxel of column (1, 0) or a side of one, over (1, 0)'s 3 × 3.
    const reached = new Set<number>();
    for (let i = 0; i < 10_000; i++) {
      const x = 15 + ((i * 7) % 18);
      const z = -1 + (((i * 13) / 7 | 0) % 18);
      const d = m.distance(x, 10, z, 1, 0);
      if (d >= 0) reached.add(d);
    }
    expect(m.layersBuilt, 'at most the nine opening columns of (1, 0)\'s 3 × 3').toBeLessThanOrEqual(9);
    expect(m.layersBuilt, 'the six holding an opening').toBe(6);
    expect(reached.size, 'the queries met the lake').toBeGreaterThan(5);
    expect(m.missing).toBe(0);
    for (let i = 0; i < 10_000; i++) m.distance(15 + (i % 18), 10, -1 + ((i >> 4) % 18), 1, 0);
    expect(m.layersBuilt, 'kept for the tick').toBe(6);
  });
});

/**
 * The grids kept across ticks (rulings R26; `beginTick(v, true)`, the engine's derivation cache): a grid is built again
 * only once a write named to `invalidate` changed a `drainCell` bit it reads, and every answer is a fresh build's.
 */
describe('the drain map\'s grids kept across ticks (rulings R26)', () => {
  /** The lake with an opening in each of its six columns, as 'the grids are kept for the tick'. */
  const sixOpenings = (): SimWorld => {
    const w = lakeWorld();
    for (const [x, z] of [[8, 8], [24, 8], [36, 8], [8, 18], [24, 18], [36, 18]] as const) w.setBlock(x, 9, z, AIR);
    return w;
  };
  /** The query points: layers 9 … 11 over the lake and its rim. */
  const points: Array<[number, number, number]> = [];
  for (let y = 9; y <= 11; y++) for (let z = -1; z <= 22; z++) for (let x = -1; x <= 42; x++) points.push([x, y, z]);

  test('drainCell: a path, an opening\'s own test, room at a glance', () => {
    const g = (AIR << 8) | WATER_SOURCE;
    const none = null;
    expect(drainCell(AIR << 8, AIR << 8, none, 0, 0, 0), 'dry air: an opening\'s test, room').toBe(2 | 4);
    expect(drainCell(STONE << 8, STONE << 8, none, 0, 0, 0), 'stone').toBe(0);
    expect(drainCell(g, g, none, 0, 0, 0), 'untouched water, finite at a glance: a path and an opening\'s test, no room (8/8)').toBe(1 | 2);
    expect(drainCell(g, g, () => true, 0, 0, 0), 'untouched open water: permanent at a glance, room').toBe(4);
    expect(drainCell((AIR << 8) | finite(5), g, none, 0, 0, 0), 'finite 5/8').toBe(1 | 2 | 4);
    expect(drainCell((AIR << 8) | water(2), g, none, 0, 0, 0), 'permanent at a glance (another byte, bit 7 clear)').toBe(4);
  });

  test('keptStats counts what the maps keep: the grids with their buffers, the voxel-bit rows and the pool (rulings R37)', () => {
    const w = sixOpenings();
    const p = permanenceOf(w, 1);
    const open = (x: number, y: number, z: number): boolean => p.openWater(x, y, z);
    const m = createDrainMaps();
    expect(m.keptStats()).toEqual({ grids: 0, gridBytes: 0, rows: 0, rowBytes: 0, poolBytes: 0, bytes: 0 });
    m.beginTick(viewOf(w, open), true);
    for (const [x, y, z] of points) m.distance(x, y, z);
    const k = m.keptStats();
    expect(k.grids, 'one kept grid per opening column and layer built').toBe(m.layersBuilt);
    expect(k.gridBytes, 'a 48 × 48 Int16Array each').toBe(k.grids * 48 * 48 * 2);
    expect(k.rows).toBeGreaterThan(0);
    expect(k.rowBytes, '256 voxels each').toBe(k.rows * 256);
    expect(k.bytes).toBe(k.gridBytes + k.rowBytes + k.poolBytes);
    m.dropAll();
    expect([m.keptStats().grids, m.keptStats().rows], 'a terrain Apply forgets them').toEqual([0, 0]);
  });

  test('a tick with no write builds no grid and answers as before; a write\'s grids are built again', () => {
    const w = sixOpenings();
    const p = permanenceOf(w, 1);
    const open = (x: number, y: number, z: number): boolean => p.openWater(x, y, z);
    const m = createDrainMaps();
    m.beginTick(viewOf(w, open), true);
    const first = points.map(([x, y, z]) => m.distance(x, y, z));
    expect(m.layersBuilt).toBeGreaterThan(6);
    m.beginTick(viewOf(w, open), true);
    expect(points.map(([x, y, z]) => m.distance(x, y, z))).toEqual(first);
    expect(m.layersBuilt, 'every grid kept').toBe(0);
    // The west opening's rim voxel turns to stone: column (0, 0)'s grids at y 10 (its openings) are built again.
    w.write(0, 10, 10, STONE << 8);
    m.invalidate(0, 10, 10);
    m.beginTick(viewOf(w, open), true);
    const fresh = mapsOf(viewOf(w, open));
    expect(points.map(([x, y, z]) => m.distance(x, y, z))).toEqual(points.map(([x, y, z]) => fresh.distance(x, y, z)));
    expect(m.layersBuilt).toBeGreaterThan(0);
    expect(m.layersBuilt).toBeLessThan(fresh.layersBuilt);
  });

  test('kept grids answer as fresh builds through 300 random writes, each named with the drainCell bits it changed', () => {
    const w = sixOpenings();
    const p = permanenceOf(w, 1);
    const open = (x: number, y: number, z: number): boolean => p.openWater(x, y, z);
    const m = createDrainMaps();
    m.beginTick(viewOf(w, open), true);
    const values = [AIR << 8, STONE << 8, (AIR << 8) | finite(8), (AIR << 8) | finite(3), (AIR << 8) | finite(1), (AIR << 8) | water(2), (AIR << 8) | WATER_SOURCE];
    let s = 11;
    const rnd = (): number => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 2 ** 32; };
    let kept = 0;
    let built = 0;
    for (let round = 0; round < 30; round++) {
      // Ten writes between two ticks, inside the lake and its rim at layers 9 … 11.
      for (let k = 0; k < 10; k++) {
        const x = Math.floor(rnd() * 44) - 1;
        const y = 9 + Math.floor(rnd() * 3);
        const z = Math.floor(rnd() * 24) - 1;
        const before = w.value(x, y, z);
        const after = values[Math.floor(rnd() * values.length)]!;
        if (before < 0) continue;
        w.write(x, y, z, after);
        const g = w.generated(x, y, z);
        const bits = drainCell(after, g, open, x, y, z);
        m.invalidate(x, y, z, drainCell(before, g, open, x, y, z) ^ bits, bits);
      }
      const v = viewOf(w, open);
      m.beginTick(v, true);
      const fresh = mapsOf(v);
      // Queried in a varying order (a grid's first query in the tick builds it).
      const order = round % 2 === 0 ? points : [...points].reverse();
      const a = order.map(([x, y, z]) => m.distance(x, y, z));
      const b = order.map(([x, y, z]) => fresh.distance(x, y, z));
      expect(a, `round ${round}`).toEqual(b);
      kept += m.layersBuilt;
      built += fresh.layersBuilt;
    }
    expect(kept, 'the kept grids built fewer').toBeLessThan(built);
  });
});

describe('the drain map\'s layer reads and kept voxel bits (rulings R35)', () => {
  /** The lake with an opening in each of its six columns, as above. */
  const sixOpenings = (): SimWorld => {
    const w = lakeWorld();
    for (const [x, z] of [[8, 8], [24, 8], [36, 8], [8, 18], [24, 18], [36, 18]] as const) w.setBlock(x, 9, z, AIR);
    return w;
  };
  const points: Array<[number, number, number]> = [];
  for (let y = 9; y <= 11; y++) for (let z = -1; z <= 22; z++) for (let x = -1; x <= 42; x++) points.push([x, y, z]);
  /**
   * `viewOf` reading layers: the snapshot's start values and `w`'s generated values a layer at a time (`readLayer`,
   * `cellOf`), each call counted in `calls.layers`; and `cell` counted in `calls.cells`.
   */
  const layerViewOf = (w: SimWorld, open: (x: number, y: number, z: number) => boolean, calls: { layers: number; cells: number }): DrainView => {
    const start = w.snapshot();
    const world = {
      published: (cx: number, cz: number) => w.published(cx, cz),
      generated: (x: number, y: number, z: number) => w.generated(x, y, z),
      generatedLayer: (cx: number, cz: number, y: number, out: Int32Array, at: number) => {
        for (let i = 0; i < 256; i++) out[at + i] = w.generated(16 * cx + (i & 15), y, 16 * cz + (i >> 4));
      },
    };
    const v = drainView(world, (x, y, z) => start.valueAt(x, y, z), open, (cx, cz, y, out, at) => {
      calls.layers++;
      for (let i = 0; i < 256; i++) out[at + i] = start.valueAt(16 * cx + (i & 15), y, 16 * cz + (i >> 4));
    });
    const cell = v.cell;
    v.cell = (x, y, z) => { calls.cells++; return cell(x, y, z); };
    return v;
  };

  test('grids read through layers answer as voxel-by-voxel fresh builds through 300 random writes, kept across ticks', () => {
    const w = sixOpenings();
    const p = permanenceOf(w, 1);
    const open = (x: number, y: number, z: number): boolean => p.openWater(x, y, z);
    const calls = { layers: 0, cells: 0 };
    const m = createDrainMaps();
    m.beginTick(layerViewOf(w, open, calls), true);
    const values = [AIR << 8, STONE << 8, (AIR << 8) | finite(8), (AIR << 8) | finite(3), (AIR << 8) | finite(1), (AIR << 8) | water(2), (AIR << 8) | WATER_SOURCE];
    let s = 23;
    const rnd = (): number => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 2 ** 32; };
    for (let round = 0; round < 30; round++) {
      for (let k = 0; k < 10; k++) {
        const x = Math.floor(rnd() * 44) - 1;
        const y = 9 + Math.floor(rnd() * 3);
        const z = Math.floor(rnd() * 24) - 1;
        const before = w.value(x, y, z);
        const after = values[Math.floor(rnd() * values.length)]!;
        if (before < 0) continue;
        w.write(x, y, z, after);
        const g = w.generated(x, y, z);
        const bits = drainCell(after, g, open, x, y, z);
        // Unknown changes (−1, an edit's) on every third write.
        if (k % 3 === 0) m.invalidate(x, y, z);
        else m.invalidate(x, y, z, drainCell(before, g, open, x, y, z) ^ bits, bits);
      }
      m.beginTick(layerViewOf(w, open, calls), true);
      const fresh = mapsOf(viewOf(w, open));
      const order = round % 2 === 0 ? points : [...points].reverse();
      expect(order.map(([x, y, z]) => m.distance(x, y, z)), `round ${round}`).toEqual(order.map(([x, y, z]) => fresh.distance(x, y, z)));
    }
    expect(calls.cells, 'every voxel read through a layer').toBe(0);
    expect(calls.layers).toBeGreaterThan(0);
  });

  test('a grid built again reads again only the voxels a write named; a tick with none reads nothing', () => {
    const w = sixOpenings();
    const p = permanenceOf(w, 1);
    const open = (x: number, y: number, z: number): boolean => p.openWater(x, y, z);
    const calls = { layers: 0, cells: 0 };
    const m = createDrainMaps();
    const tick = (): number[] => {
      const v = viewOf(w, open);
      const cell = v.cell;
      v.cell = (x, y, z) => { calls.cells++; return cell(x, y, z); };
      m.beginTick(v, true);
      return points.map(([x, y, z]) => m.distance(x, y, z));
    };
    tick();
    expect(calls.cells).toBeGreaterThan(points.length / 3);
    calls.cells = 0;
    tick();
    expect(calls.cells, 'nothing written: every grid kept').toBe(0);
    // A lake voxel the west opening's search reaches turns to stone: its grids are built again over kept bits.
    w.write(5, 10, 10, STONE << 8);
    const g = w.generated(5, 10, 10);
    m.invalidate(5, 10, 10, drainCell(w.generated(5, 10, 10), g, open, 5, 10, 10) ^ drainCell(STONE << 8, g, open, 5, 10, 10), 0);
    const after = tick();
    expect(m.layersBuilt).toBeGreaterThan(0);
    expect(calls.cells, 'only the written voxel read again').toBe(1);
    expect(after).toEqual(points.map(([x, y, z]) => mapsOf(viewOf(w, open)).distance(x, y, z)));
    // Within one tick a write changes nothing the tick reads: a voxel's bits are read again only from the next tick on.
    calls.cells = 0;
    const v = viewOf(w, open);
    m.beginTick(v, true);
    w.write(6, 10, 10, STONE << 8);
    m.invalidate(6, 10, 10);
    expect(points.map(([x, y, z]) => m.distance(x, y, z)), 'this tick reads its start').toEqual(after);
    expect(calls.cells).toBe(0);
  });
});
