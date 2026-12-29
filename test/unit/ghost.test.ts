/**
 * The ghost's mesh (SP5c spec §6.2, §6.4, D11, D25): `render/ghost.ts` meshes the clipboard cell by cell (16³) through
 * the section mesher, sliced on an injected clock, into one geometry uploaded once, and places it by its matrix. No
 * WebGL: the material system builds without a context, and the geometry is read as three holds it. The replaced-cell
 * overlay (§6.3) is read through its instance matrices. Its fluids (SP7e spec §13) are a mesh of their own, built in the
 * same slices.
 */
import * as v8 from 'node:v8';
import { runInNewContext } from 'node:vm';
import { FrontSide, Matrix4, Quaternion, Vector3, type BufferAttribute, type Material, type MeshBasicMaterial } from 'three';
import { describe, expect, test } from 'vitest';
import { PACK_LAYOUT } from '../../src/mesh/packing';
import {
  GHOST_FLUID_OPACITY, GHOST_MAX_QUADS, GHOST_SLICE_MS, REPLACED_GROW, REPLACED_MAX, REPLACED_OPACITY, createGhost, createReplacedOverlay,
  type Ghost,
} from '../../src/render/ghost';
import { createMaterialSystem } from '../../src/render/materials/index';
import { WATER_SHALLOW } from '../../src/render/materials/uniforms';
import { GHOST_ORDER, REFUSED_RED, VOLUME_DIM_ORDER } from '../../src/render/selection';
import { createFlatColorArray } from '../../src/render/textureArray';
import { LAVA_COLOR } from '../../src/textures/flatColors';
import { FLUID_LAVA, FLUID_WATER, LAVA_SOURCE, packFluid } from '../../src/world/blocks/fluid';
import { AIR, FERN, GLASS, REGISTRY, STONE } from '../../src/world/blocks/index';
import { layerOf } from './fixtures/padded';

const WALL_TORCH = REGISTRY.parseStateKey('wall_torch[facing=north]');
const LADDER = REGISTRY.parseStateKey('ladder[facing=north]');
const SOLID = PACK_LAYOUT.solid;
const wordLayer = (word: number): number => (word >>> SOLID.layer.offset) & 0x3FF;
const faceOf = (word: number): number => (word >>> SOLID.face.offset) & 7;

const materials = () => createMaterialSystem({ variant: 'mesh', ao: true, smoothLight: true }, createFlatColorArray());

/** A clipboard of W × H × D values `state << 8`, index `(y · d + z) · w + x`, from `stateAt`. */
function clip(w: number, h: number, d: number, stateAt: (x: number, y: number, z: number) => number): Uint32Array {
  const v = new Uint32Array(w * h * d);
  for (let y = 0; y < h; y++) for (let z = 0; z < d; z++) for (let x = 0; x < w; x++) v[(y * d + z) * w + x] = stateAt(x, y, z) << 8;
  return v;
}

/** Steps with a clock that never advances, until the build ends. */
function buildAll(g: Ghost): void {
  for (let i = 0; i < 10_000 && g.build === 'building'; i++) g.step(() => 0);
}

function quadsOf(g: Ghost): number {
  const p = g.object.geometry.getAttribute('position') as BufferAttribute | undefined;
  return p === undefined ? 0 : p.count / 4;
}

function fluidQuads(g: Ghost): number {
  const p = g.fluids.geometry.getAttribute('position') as BufferAttribute | undefined;
  return p === undefined ? 0 : p.count / 4;
}

describe('the ghost\'s mesh (SP5c spec §6.2, D25)', () => {
  test('the constants: one slice past 1 ms at most, 131,072 quads', () => {
    expect(GHOST_SLICE_MS).toBe(1);
    expect(GHOST_MAX_QUADS).toBe(131_072);
  });

  test('a new ghost is empty and hidden, drawn with the ghost material at `GHOST_ORDER`', () => {
    const m = materials();
    const g = createGhost(m);
    expect(g.build).toBe('empty');
    expect(g.object.visible).toBe(false);
    expect(g.object.material).toBe(m.ghost);
    expect(g.object.renderOrder).toBe(GHOST_ORDER);
    g.step(() => { throw new Error('no clock read while empty'); });
    expect(g.build).toBe('empty');
    g.dispose();
  });

  test('a 1 × 1 × 1 stone clipboard builds 6 quads', () => {
    const g = createGhost(materials());
    g.setClipboard(1, 1, 1, clip(1, 1, 1, () => STONE));
    expect(g.build).toBe('building');
    buildAll(g);
    expect(g.build).toBe('ready');
    const geo = g.object.geometry;
    const pos = geo.getAttribute('position') as BufferAttribute;
    expect(pos.array).toBeInstanceOf(Uint16Array);
    expect(pos.itemSize).toBe(4);
    expect(quadsOf(g)).toBe(6);
    expect(geo.getIndex()!.count).toBe(36);
    expect(geo.getIndex()!.array).toBeInstanceOf(Uint32Array);
    expect(geo.getAttribute('data').array).toBeInstanceOf(Uint32Array);
    // Every corner on the unit cell's surface, in 1/8-block units.
    for (let i = 0; i < pos.count; i++) {
      for (const c of [pos.getX(i), pos.getY(i), pos.getZ(i)]) expect([0, 8]).toContain(c);
    }
    const data = geo.getAttribute('data') as BufferAttribute;
    for (let i = 0; i < data.count; i++) expect(wordLayer(data.getX(i))).toBe(layerOf(STONE, faceOf(data.getX(i))));
    // Meshed as above the world: sky 15, block 0.
    for (let i = 0; i < data.count; i++) expect((data.getX(i) >>> SOLID.sky.offset) & 15).toBe(15);
    g.dispose();
  });

  test('a glass pane and a wall torch build cutout and box quads into the one geometry', () => {
    const g = createGhost(materials());
    // Glass at x 0, air at x 1, a wall torch at x 2.
    g.setClipboard(3, 1, 1, clip(3, 1, 1, (x) => (x === 0 ? GLASS : x === 2 ? WALL_TORCH : AIR)));
    buildAll(g);
    expect(g.build).toBe('ready');
    const geo = g.object.geometry;
    expect(geo.groups).toEqual([]);
    expect(geo.getIndex()!.count).toBe(6 * quadsOf(g));
    const data = geo.getAttribute('data') as BufferAttribute;
    const pos = geo.getAttribute('position') as BufferAttribute;
    let glass = 0;
    let torch = 0;
    for (let q = 0; q < data.count / 4; q++) {
      const word = data.getX(4 * q);
      if (wordLayer(word) === layerOf(GLASS, faceOf(word))) {
        glass++;
        for (let k = 0; k < 4; k++) expect(pos.getX(4 * q + k)).toBeLessThanOrEqual(8);
      } else if (wordLayer(word) === layerOf(WALL_TORCH, faceOf(word))) {
        torch++;
        for (let k = 0; k < 4; k++) {
          expect(pos.getX(4 * q + k)).toBeGreaterThanOrEqual(16);
          expect(pos.getX(4 * q + k)).toBeLessThanOrEqual(24);
        }
      } else throw new Error(`unexpected layer ${wordLayer(word)}`);
    }
    expect([glass, torch]).toEqual([6, 8]);
    expect(quadsOf(g)).toBe(14);
    g.dispose();
  });

  test('a 1 × 1 × 1 fern builds 2 quads', () => {
    const g = createGhost(materials());
    g.setClipboard(1, 1, 1, clip(1, 1, 1, () => FERN));
    buildAll(g);
    expect(g.build).toBe('ready');
    expect(quadsOf(g)).toBe(2);
    const data = g.object.geometry.getAttribute('data') as BufferAttribute;
    expect(Array.from({ length: data.count }, (_, i) => faceOf(data.getX(i)))).toEqual([6, 6, 6, 6, 7, 7, 7, 7]);
    g.dispose();
  });

  test('the blocks\' sphere holds a fern the shader shifts: the box\'s half diagonal and a quarter of a block on x and on z', () => {
    const g = createGhost(materials());
    g.setClipboard(1, 1, 1, clip(1, 1, 1, () => FERN));
    buildAll(g);
    const { center, radius } = g.object.geometry.boundingSphere!;
    expect(center.toArray()).toEqual([4, 4, 4]);
    expect(radius).toBeCloseTo(8 * (Math.sqrt(3) / 2 + Math.SQRT2 / 4), 10);
    g.dispose();
  });

  test('the blocks\' mesh takes no fluid: a water cell is air to the ghost, and glass shows its face beside it', () => {
    const g = createGhost(materials());
    const v = clip(2, 1, 1, (x) => (x === 0 ? GLASS : AIR));
    v[1] = (AIR << 8) | 16; // a water source
    g.setClipboard(2, 1, 1, v);
    buildAll(g);
    expect(quadsOf(g)).toBe(6);
    const data = g.object.geometry.getAttribute('data') as BufferAttribute;
    for (let i = 0; i < data.count; i++) expect(wordLayer(data.getX(i))).toBe(layerOf(GLASS, faceOf(data.getX(i))));
    expect(fluidQuads(g)).toBe(6);
    g.dispose();
  });

  test('a solid 64³ clipboard on an injected clock advancing 0.3 ms per cell: each slice stops after the cell that crosses 1 ms (4 cells), 64 cells in 16 slices, uploaded once at the end; `lastSliceMs` recorded per slice', () => {
    const g = createGhost(materials());
    g.setClipboard(64, 64, 64, clip(64, 64, 64, () => STONE));
    // The clock: 0.3 ms later at each read; the build reads it once per slice, once per cell and once after the upload.
    let t = 0;
    let reads = 0;
    const now = (): number => {
      reads++;
      const v = t;
      t += 0.3;
      return v;
    };
    const empty = g.object.geometry;
    const perSlice: number[] = [];
    const slices: number[] = [];
    const geometries = new Set([empty]);
    let steps = 0;
    while (g.build === 'building') {
      const before = reads;
      g.step(now);
      steps++;
      perSlice.push(reads - before);
      slices.push(g.lastSliceMs);
      geometries.add(g.object.geometry);
      if (g.build === 'building') {
        expect(g.object.geometry, 'nothing uploaded before the last cell').toBe(empty);
        expect(g.object.geometry.getAttribute('position')).toBeUndefined();
      }
      expect(steps).toBeLessThanOrEqual(64);
    }
    expect(g.build).toBe('ready');
    expect(steps).toBe(16);
    // The slice's first read, then one per cell: 4 cells (0.3, 0.6, 0.9, then 1.2 crosses 1 ms) and, in the last, one
    // read after the upload.
    expect(perSlice).toEqual([...Array<number>(15).fill(5), 6]);
    for (let s = 0; s < 15; s++) expect(slices[s]).toBeCloseTo(1.2, 9);
    expect(slices[15]).toBeCloseTo(1.5, 9);
    // One upload: the empty geometry, then the built one.
    expect(geometries.size).toBe(2);
    // The outer faces only, each cell's side one merged 16 × 16 quad: 6 sides × 16.
    expect(quadsOf(g)).toBe(96);
    // Each cell's quads at its own offset: the corners span the whole box, 0 … 512 eighths on every axis.
    const pos = g.object.geometry.getAttribute('position') as BufferAttribute;
    const ends = (get: (i: number) => number): [number, number] => {
      let lo = Infinity;
      let hi = -Infinity;
      for (let i = 0; i < pos.count; i++) {
        lo = Math.min(lo, get(i));
        hi = Math.max(hi, get(i));
      }
      return [lo, hi];
    };
    expect([ends((i) => pos.getX(i)), ends((i) => pos.getY(i)), ends((i) => pos.getZ(i))]).toEqual([[0, 512], [0, 512], [0, 512]]);
    const corners = new Set<string>();
    for (let i = 0; i < pos.count; i++) corners.add(`${pos.getX(i)},${pos.getY(i)},${pos.getZ(i)}`);
    for (const c of corners) for (const v of c.split(',')) expect(Number(v) % 128, `corner ${c} on a cell boundary`).toBe(0);
    // A step after the build reads no clock.
    const before = reads;
    g.step(now);
    expect(reads).toBe(before);
    g.dispose();
  });

  test('a clipboard whose quads pass 131,072 (a 64³ checkerboard) ends `\'tooMany\'` with no geometry', () => {
    const g = createGhost(materials());
    g.setClipboard(64, 64, 64, clip(64, 64, 64, (x, y, z) => (((x + y + z) & 1) === 0 ? STONE : AIR)));
    buildAll(g);
    expect(g.build).toBe('tooMany');
    expect(g.object.geometry.getAttribute('position')).toBeUndefined();
    expect(g.object.geometry.getIndex()).toBeNull();
    g.place(0, 64, 0, 0);
    expect(g.object.visible, 'no preview: the box only').toBe(false);
    g.dispose();
  });

  test('`setClipboard` during a build restarts it', () => {
    const g = createGhost(materials());
    g.setClipboard(64, 64, 64, clip(64, 64, 64, () => STONE));
    let t = 0;
    g.step(() => (t += 0.3));
    expect(g.build).toBe('building');
    g.setClipboard(1, 1, 1, clip(1, 1, 1, () => GLASS));
    expect(g.build).toBe('building');
    expect(g.lastSliceMs).toBe(0);
    buildAll(g);
    expect(g.build).toBe('ready');
    expect(quadsOf(g)).toBe(6);
    const data = g.object.geometry.getAttribute('data') as BufferAttribute;
    for (let i = 0; i < data.count; i++) expect(wordLayer(data.getX(i))).toBe(layerOf(GLASS, faceOf(data.getX(i))));
    g.dispose();
  });

  test('`setClipboard` checks its sizes and length', () => {
    const g = createGhost(materials());
    expect(() => g.setClipboard(0, 1, 1, new Uint32Array(0))).toThrow(RangeError);
    expect(() => g.setClipboard(65, 1, 1, new Uint32Array(65))).toThrow(RangeError);
    expect(() => g.setClipboard(2, 2, 2, new Uint32Array(7))).toThrow(RangeError);
    g.dispose();
  });

  test('hidden until placed: `place` shows a ready ghost, `hide` hides it, a new clipboard hides it until placed again', () => {
    const g = createGhost(materials());
    g.setClipboard(1, 1, 1, clip(1, 1, 1, () => STONE));
    g.place(3, 70, 4, 0);
    expect(g.object.visible, 'nothing to draw while building').toBe(false);
    buildAll(g);
    expect(g.object.visible, 'placed before it was ready').toBe(true);
    g.hide();
    expect(g.object.visible).toBe(false);
    g.place(3, 70, 4, 1);
    expect(g.object.visible).toBe(true);
    g.setClipboard(2, 1, 1, clip(2, 1, 1, () => STONE));
    expect(g.object.visible).toBe(false);
    buildAll(g);
    expect(g.object.visible).toBe(false);
    g.place(3, 70, 4, 0);
    expect(g.object.visible).toBe(true);
    g.dispose();
  });

  test('`place` for q 0-3 maps the centre of cell (x, y, z) to the world cell §2.6 gives ((D − 1 − z, y, x) for q 1), checked through `object.matrixWorld`', () => {
    const m = materials();
    const g = createGhost(m);
    const W = 5;
    const H = 2;
    const D = 3;
    g.setClipboard(W, H, D, clip(W, H, D, () => STONE));
    buildAll(g);
    const [x0, y0, z0] = [100, 64, -40];
    /** §2.6's turn applied q times to (x, z) in a w × d box. */
    const turned = (x: number, z: number, q: number): [number, number] => {
      let [tx, tz, w, d] = [x, z, W, D];
      for (let k = 0; k < q; k++) [tx, tz, w, d] = [d - 1 - tz, tx, d, w];
      void w;
      return [tx, tz];
    };
    const v = new Vector3();
    for (let q = 0; q < 4; q++) {
      g.place(x0, y0, z0, q);
      expect(m.ghost.uniforms['ghostTurns']!.value, 'the face remap follows the turn').toBe(q);
      g.object.updateMatrixWorld(true);
      for (let y = 0; y < H; y++) {
        for (let z = 0; z < D; z++) {
          for (let x = 0; x < W; x++) {
            v.set(8 * (x + 0.5), 8 * (y + 0.5), 8 * (z + 0.5)).applyMatrix4(g.object.matrixWorld);
            const [tx, tz] = turned(x, z, q);
            expect([Math.floor(v.x), Math.floor(v.y), Math.floor(v.z)], `q ${q}, cell (${x}, ${y}, ${z})`).toEqual([x0 + tx, y0 + y, z0 + tz]);
          }
        }
      }
    }
    g.dispose();
  });
});

describe('the ghost\'s fluids (SP7e spec §13)', () => {
  const WATER = (AIR << 8) | 16;
  /** A clipboard of whole values. */
  const cells = (w: number, h: number, d: number, at: (x: number, y: number, z: number) => number): Uint32Array => {
    const v = new Uint32Array(w * h * d);
    for (let y = 0; y < h; y++) for (let z = 0; z < d; z++) for (let x = 0; x < w; x++) v[(y * d + z) * w + x] = at(x, y, z);
    return v;
  };
  const built = (w: number, h: number, d: number, v: Uint32Array): Ghost => {
    const g = createGhost(materials());
    g.setClipboard(w, h, d, v);
    buildAll(g);
    expect(g.build).toBe('ready');
    return g;
  };
  /** The highest y of the fluids' corners, in blocks. */
  const top = (g: Ghost): number => {
    const p = g.fluids.geometry.getAttribute('position') as BufferAttribute;
    let y = 0;
    for (let i = 0; i < p.count; i++) y = Math.max(y, p.getY(i));
    return y / 72;
  };

  test('a clipboard of fluid only is drawn: a 4 × 1 × 3 slab of water, its outer faces at 8/9', () => {
    const g = built(4, 1, 3, cells(4, 1, 3, () => WATER));
    expect(fluidQuads(g)).toBe(2 * (4 * 3 + 4 + 3));
    expect(top(g)).toBeCloseTo(8 / 9, 12);
    expect(quadsOf(g)).toBe(0);
    g.place(0, 64, 0, 0);
    expect(g.fluids.visible).toBe(true);
    g.hide();
    expect(g.fluids.visible).toBe(false);
  });
  test('heights: lava at 4/8 stands 4/9 high, water under water and under a full block 1', () => {
    expect(top(built(1, 1, 1, cells(1, 1, 1, () => (AIR << 8) | packFluid(FLUID_LAVA, 4))))).toBeCloseTo(4 / 9, 12);
    const deep = built(1, 2, 1, cells(1, 2, 1, () => WATER));
    expect([fluidQuads(deep), top(deep)]).toEqual([10, expect.closeTo(1 + 8 / 9, 12)]);
    expect(top(built(1, 2, 1, cells(1, 2, 1, (_x, y) => (y === 0 ? WATER : STONE << 8))))).toBe(1);
  });
  /** Water or lava of `n` eighths (level 8 − n), its surface at n/9: 8n units of 1/72 block. */
  const eighths = (n: number, type = FLUID_WATER): number => (AIR << 8) | packFluid(type, 8 - n);
  /** A quad: its outward direction, then its least and its greatest corner, in 1/72 blocks. */
  interface Quad { readonly facing: string; readonly lo: readonly number[]; readonly hi: readonly number[] }
  const quadList = (g: Ghost): Quad[] => {
    const pos = g.fluids.geometry.getAttribute('position') as BufferAttribute;
    const index = g.fluids.geometry.getIndex()!;
    return Array.from({ length: pos.count / 4 }, (_, q) => {
      const at = (i: number): Vector3 => new Vector3().fromBufferAttribute(pos, i);
      const [a, b, c] = [0, 1, 2].map((k) => at(index.getX(6 * q + k)));
      const n = b!.sub(a!).cross(c!.sub(a!)).normalize().toArray().map((v) => Math.round(v));
      const axis = n.findIndex((v) => v !== 0);
      const corners = [0, 1, 2, 3].map((k) => at(4 * q + k).toArray());
      const ends = (f: (...v: number[]) => number): number[] => [0, 1, 2].map((k) => f(...corners.map((v) => v[k]!)));
      return { facing: `${n[axis]! < 0 ? '-' : '+'}${'xyz'[axis]}`, lo: ends(Math.min), hi: ends(Math.max) };
    });
  };
  /** The side quads that do not start at a voxel's floor: the steps. */
  const steps = (g: Ghost): Quad[] => quadList(g).filter((q) => !q.facing.endsWith('y') && q.lo[1]! % 72 !== 0);
  /** Every quad has an area, and no two in one plane share any, whichever way they face. */
  const expectNoOverlap = (g: Ghost): void => {
    const all = quadList(g);
    for (const [i, a] of all.entries()) {
      const flat = 'xyz'.indexOf(a.facing[1]!);
      const across = [0, 1, 2].filter((k) => k !== flat);
      expect(across.every((k) => a.lo[k]! < a.hi[k]!), `quad ${i} has an area`).toBe(true);
      for (const b of all.slice(i + 1)) {
        if (b.facing[1] !== a.facing[1] || b.lo[flat] !== a.lo[flat]) continue;
        const shared = across.every((k) => Math.max(a.lo[k]!, b.lo[k]!) < Math.min(a.hi[k]!, b.hi[k]!));
        expect(shared, `${JSON.stringify(a)} over ${JSON.stringify(b)}`).toBe(false);
      }
    }
  };

  test('a step between two heights: water of 8 eighths beside 4 beside 4 draws one quad, from the lower top to the higher, facing the lower; equal tops draw none', () => {
    const g = built(3, 1, 1, cells(3, 1, 1, (x) => eighths(x === 0 ? 8 : 4)));
    // 3 tops, 3 bottoms, 3 to the north, 3 to the south, 2 ends, 1 step.
    expect(fluidQuads(g)).toBe(3 + 3 + 3 + 3 + 2 + 1);
    expect(steps(g)).toEqual([{ facing: '+x', lo: [72, 32, 0], hi: [72, 64, 72] }]);
    expectNoOverlap(g);
  });
  test('a step of lava, 6 eighths beside 2, on each of the four sides', () => {
    for (const [w, d, high, step] of [
      [2, 1, 0, { facing: '+x', lo: [72, 16, 0], hi: [72, 48, 72] }], [2, 1, 1, { facing: '-x', lo: [72, 16, 0], hi: [72, 48, 72] }],
      [1, 2, 0, { facing: '+z', lo: [0, 16, 72], hi: [72, 48, 72] }], [1, 2, 1, { facing: '-z', lo: [0, 16, 72], hi: [72, 48, 72] }],
    ] as const) {
      const g = built(w, 1, d, cells(w, 1, d, (x, _y, z) => eighths(x + z === high ? 6 : 2, FLUID_LAVA)));
      // 2 tops, 2 bottoms, 4 long sides, 2 ends, 1 step.
      expect(fluidQuads(g), step.facing).toBe(2 + 2 + 4 + 2 + 1);
      expect(steps(g)).toEqual([step]);
      expectNoOverlap(g);
    }
  });
  test('a column two high beside one one high: the lower voxel is full to 1, so it steps down to the 8/9 beside it', () => {
    const g = built(2, 2, 1, cells(2, 2, 1, (x, y) => (x === 1 && y === 1 ? AIR << 8 : WATER)));
    // Low column 5 (all but the side to the high one), the high one's upper voxel 5 (no bottom), its lower 4, 1 step.
    expect(fluidQuads(g)).toBe(5 + 5 + 4 + 1);
    expect(steps(g)).toEqual([{ facing: '+x', lo: [72, 64, 0], hi: [72, 72, 72] }]);
    expectNoOverlap(g);
  });
  test('a voxel with the same fluid on all six sides still steps down to a side without fluid above it', () => {
    // 3 × 3 × 3 of water without the top layer's east voxel: the centre is buried, and stands 1 beside the 8/9 at its east.
    const g = built(3, 3, 3, cells(3, 3, 3, (x, y, z) => (x === 2 && y === 2 && z === 1 ? AIR << 8 : WATER)));
    // The box's 54 less the missing voxel's 2 (top and east), 3 sides and 1 top round the hole, 3 steps down to it.
    expect(fluidQuads(g)).toBe(54 - 2 + 3 + 1 + 3);
    const hole = steps(g).map((q) => [q.facing, q.lo[1], q.hi[1]]);
    expect(hole.sort()).toEqual([['+x', 136, 144], ['+z', 136, 144], ['-z', 136, 144]]);
    expectNoOverlap(g);
  });
  test('a full block above lifts a source to 1, not the flowing water beside it', () => {
    const g = built(2, 2, 1, cells(2, 2, 1, (x, y) => (y === 1 ? STONE << 8 : eighths(x === 0 ? 8 : 7))));
    expect(fluidQuads(g)).toBe(2 + 2 + 4 + 2 + 1);
    expect(steps(g)).toEqual([{ facing: '+x', lo: [72, 56, 0], hi: [72, 72, 72] }]);
  });
  test('falling water without water above it stands 1: level with the full voxel at its west, a step down to the 8/9 at its east, no slit and no face twice', () => {
    // West to east: a column two high, one falling voxel, one still voxel; air over the last two.
    const g = built(3, 2, 1, cells(3, 2, 1, (x, y) => (x === 0 ? WATER : y === 1 ? AIR << 8 : x === 1 ? (AIR << 8) | packFluid(FLUID_WATER, 0, true) : WATER)));
    // The column's lower voxel 4 and its upper 5 (no bottom), the falling one's top, bottom, 2 sides and step, the still one 5.
    expect(fluidQuads(g)).toBe(4 + 5 + 5 + 5);
    // Every face across x, west to east: the falling voxel has none at its west, and one at its east from 8/9 to 1.
    const across = quadList(g).filter((q) => q.facing.endsWith('x')).map((q) => [q.facing, q.lo[0], q.lo[1], q.hi[1]] as const);
    expect(across.sort((a, b) => a[1]! - b[1]! || a[2]! - b[2]!)).toEqual([['-x', 0, 0, 72], ['-x', 0, 72, 136], ['+x', 72, 72, 136], ['+x', 144, 64, 72], ['+x', 216, 0, 64]]);
    expect(quadList(g).filter((q) => q.facing === '+y').map((q) => [q.lo[0], q.lo[1]])).toEqual([[72, 72], [144, 64], [0, 136]]);
    expectNoOverlap(g);
  });
  test('a step across the border of two 16³ cells: beside it, and with the higher column\'s second voxel in the cell above', () => {
    const row = built(18, 1, 1, cells(18, 1, 1, (x) => (x === 15 ? eighths(8) : x === 16 ? eighths(4) : AIR << 8)));
    expect(fluidQuads(row)).toBe(2 + 2 + 4 + 2 + 1);
    expect(steps(row)).toEqual([{ facing: '+x', lo: [16 * 72, 32, 0], hi: [16 * 72, 64, 72] }]);
    expectNoOverlap(row);
    // Two high (y 15 and 16) at z 16, one high at z 15.
    const tall = built(1, 18, 18, cells(1, 18, 18, (_x, y, z) => ((z === 16 && (y === 15 || y === 16)) || (z === 15 && y === 15) ? WATER : AIR << 8)));
    expect(fluidQuads(tall)).toBe(5 + 5 + 4 + 1);
    expect(steps(tall)).toEqual([{ facing: '-z', lo: [0, 15 * 72 + 64, 16 * 72], hi: [72, 16 * 72, 16 * 72] }]);
    expectNoOverlap(tall);
  });
  test('the clipboard\'s edge: outside is air, so an outer side is whole from its floor, and no step is taken from the next row', () => {
    // (1, 0) is the high one; the voxel after it in the clipboard's index is (0, 1), a low one that is not beside it.
    const g = built(2, 1, 2, cells(2, 1, 2, (x, _y, z) => eighths(x === 1 && z === 0 ? 8 : 4)));
    // 4 tops, 4 bottoms, 8 outer sides, the high one's 2 steps.
    expect(fluidQuads(g)).toBe(4 + 4 + 8 + 2);
    expect(steps(g)).toEqual([{ facing: '-x', lo: [72, 32, 0], hi: [72, 64, 72] }, { facing: '+z', lo: [72, 32, 72], hi: [144, 64, 72] }]);
    expect(quadList(g).filter((q) => q.facing === '+x').map((q) => [q.lo[0], q.lo[1], q.hi[1]])).toEqual([[144, 0, 64], [144, 0, 32]]);
    expectNoOverlap(g);
  });
  test('the steps count in the limit: a 64 × 1 × 64 layer of 8 and 4 eighths by turns draws one quad for each pair of sides', () => {
    const mixed = (x: number, z: number): number => eighths((x + z) % 2 === 0 ? 8 : 4);
    const one = built(64, 1, 64, cells(64, 1, 64, (x, _y, z) => mixed(x, z)));
    // 4,096 tops and bottoms, 256 outer sides, 2 · 64 · 63 pairs.
    const layer = 2 * 4096 + 4 * 64 + 2 * 64 * 63;
    expect(fluidQuads(one)).toBe(layer);
    // Nine such layers apart: 148,608 quads, over the limit; without their steps, 76,032.
    expect([9 * layer > GHOST_MAX_QUADS, 9 * (layer - 2 * 64 * 63) < GHOST_MAX_QUADS]).toEqual([true, true]);
    const g = createGhost(materials());
    g.setClipboard(64, 17, 64, cells(64, 17, 64, (x, y, z) => (y % 2 === 0 ? mixed(x, z) : AIR << 8)));
    buildAll(g);
    expect([g.build, fluidQuads(g)]).toEqual(['tooMany', 0]);
    g.dispose();
  });
  test('water beside lava: both faces drawn, each in its tint', () => {
    const g = built(2, 1, 1, cells(2, 1, 1, (x) => (x === 0 ? WATER : (AIR << 8) | LAVA_SOURCE)));
    expect(fluidQuads(g)).toBe(12);
    const c = g.fluids.geometry.getAttribute('color') as BufferAttribute;
    expect(new Set(Array.from({ length: c.count }, (_, i) => [c.getX(i), c.getY(i), c.getZ(i)].map((v) => Math.round(v * 255)).join())).size).toBe(2);
    // The water's six faces first (x 0 … 1), then the lava's (x 1 … 2); each corner's bytes the sRGB tint in linear.
    const p = g.fluids.geometry.getAttribute('position') as BufferAttribute;
    const linear = (tint: readonly number[]): number[] =>
      [...tint.map((v) => Math.round(255 * (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4))), 255];
    const [water, lava] = [linear(WATER_SHALLOW), linear(LAVA_COLOR)];
    for (let i = 0; i < 48; i++) {
      expect(i < 24 ? [0, 72] : [72, 144], `corner ${i}`).toContain(p.getX(i));
      expect([...(c.array as Uint8Array).subarray(4 * i, 4 * i + 4)], `corner ${i}`).toEqual(i < 24 ? water : lava);
    }
  });
  test('a waterlogged ladder: its boxes in the blocks\' mesh, its water in the fluids\'', () => {
    const g = built(1, 1, 1, cells(1, 1, 1, () => (LADDER << 8) | 16));
    expect(quadsOf(g)).toBeGreaterThan(0);
    expect(fluidQuads(g)).toBe(6);
  });
  test('no fluid: nothing to draw, also when placed', () => {
    const g = built(1, 1, 1, cells(1, 1, 1, () => STONE << 8));
    g.place(0, 64, 0, 0);
    expect([g.object.visible, g.fluids.visible, fluidQuads(g)]).toEqual([true, false, 0]);
  });
  test('the fluids turn and move with the blocks', () => {
    const g = built(5, 2, 3, cells(5, 2, 3, () => WATER));
    for (let q = 0; q < 4; q++) {
      g.place(100, 64, -40, q);
      expect(g.fluids.position.toArray()).toEqual(g.object.position.toArray());
      expect(g.fluids.rotation.y).toBe(g.object.rotation.y);
      expect(g.fluids.scale.x).toBe(1 / 72);
    }
  });
  test('a 64³ box of water is built in the slices the blocks take: 4 cells each at 0.3 ms a cell', () => {
    const g = createGhost(materials());
    g.setClipboard(64, 64, 64, cells(64, 64, 64, () => WATER));
    let t = 0;
    const now = (): number => (t += 0.3);
    let steps = 0;
    while (g.build === 'building') { g.step(now); steps++; }
    expect([g.build, steps, fluidQuads(g)]).toEqual(['ready', 16, 6 * 64 * 64]);
  });
  test('both kinds count in the limit: single cells of water apart from each other end `tooMany`, and so do blocks and water each under it alone', () => {
    const g = createGhost(materials());
    g.setClipboard(64, 64, 64, cells(64, 64, 64, (x, y, z) => ((x + y + z) % 2 === 0 ? WATER : AIR << 8)));
    buildAll(g);
    expect([g.build, fluidQuads(g), g.fluids.visible]).toEqual(['tooMany', 0, false]);
    // Ten layers of single cells hold 64 · 64 / 2 · 10 · 6 quads. The upper ten pass the limit, whichever kind they are.
    const alone = 122_880;
    expect(alone).toBeLessThan(GHOST_MAX_QUADS);
    const layers = (low: number, high: number): Uint32Array =>
      cells(64, 26, 64, (x, y, z) => ((x + y + z) % 2 !== 0 ? AIR << 8 : y < 10 ? low : y < 16 ? AIR << 8 : high));
    const [stone, air] = [STONE << 8, AIR << 8];
    for (const [low, high, want] of [
      [stone, air, ['ready', alone, 0, true, false]], [air, WATER, ['ready', 0, alone, true, true]],
      [stone, WATER, ['tooMany', 0, 0, false, false]], [WATER, stone, ['tooMany', 0, 0, false, false]],
    ] as const) {
      g.setClipboard(64, 26, 64, layers(low, high));
      buildAll(g);
      g.place(0, 64, 0, 0);
      expect([g.build, quadsOf(g), fluidQuads(g), g.object.visible, g.fluids.visible], `${low} under ${high}`).toEqual(want);
    }
    g.dispose();
  });
  test('without quads the fluids\' geometry has a built one\'s 4-part position and colour, so the load\'s compile links one program for both', () => {
    const g = createGhost(materials());
    /** `[itemSize, count]` of the attributes three's program key reads. */
    const read = (): unknown[] => ['color', 'position'].map((name) => {
      const a = g.fluids.geometry.getAttribute(name) as BufferAttribute | undefined;
      return [a?.itemSize, a?.count];
    });
    expect(read(), 'a new ghost').toEqual([[4, 0], [4, 0]]);
    g.setClipboard(1, 1, 1, cells(1, 1, 1, () => WATER));
    buildAll(g);
    expect(read(), 'built').toEqual([[4, 24], [4, 24]]);
    g.setClipboard(1, 1, 1, cells(1, 1, 1, () => WATER));
    expect(read(), 'cleared by a new clipboard').toEqual([[4, 0], [4, 0]]);
    g.dispose();
  });
  test('the material is drawn a little toward the eye, so a surface level with the world\'s water does not fight it; the blocks\' is not', () => {
    const g = createGhost(materials());
    const offset = (m: Material): unknown[] => [m.polygonOffset, m.polygonOffsetFactor, m.polygonOffsetUnits];
    // The slope part covers the eye close over the water, where units alone leave streaks. It is kept small: it grows with
    // the distance, and at -1 it draws the surface through the block that hides it.
    expect(offset(g.fluids.material as Material)).toEqual([true, -1 / 8, -1]);
    expect(offset(g.object.material as Material)).toEqual([false, 0, 0]);
    g.dispose();
  });
  test('the material and the geometry: see-through and unlit, every quad\'s front outward, bounds of the whole box', () => {
    const g = built(1, 1, 1, cells(1, 1, 1, () => WATER));
    const m = g.fluids.material as MeshBasicMaterial;
    expect(GHOST_FLUID_OPACITY).toBe(0.5);
    expect([m.name, m.vertexColors, m.transparent, m.opacity, m.depthWrite, m.side]).toEqual(['ghostFluids', true, true, 0.5, false, FrontSide]);
    expect(g.fluids.renderOrder).toBe(GHOST_ORDER);
    const geo = g.fluids.geometry;
    const pos = geo.getAttribute('position') as BufferAttribute;
    const color = geo.getAttribute('color') as BufferAttribute;
    const index = geo.getIndex()!;
    expect([pos.array.constructor, pos.itemSize, color.array.constructor, color.itemSize, color.normalized, index.array.constructor])
      .toEqual([Uint16Array, 4, Uint8Array, 4, true, Uint32Array]);
    expect([geo.boundingBox!.min.toArray(), geo.boundingBox!.max.toArray()]).toEqual([[0, 0, 0], [72, 72, 72]]);
    const corner = (i: number): Vector3 => new Vector3().fromBufferAttribute(pos, index.getX(i));
    const centre = new Vector3(36, 32, 36);
    const normals = new Set<string>();
    for (let t = 0; t < index.count; t += 3) {
      const [a, b, c] = [corner(t), corner(t + 1), corner(t + 2)];
      const n = b.clone().sub(a).cross(c.sub(a)).normalize();
      expect(n.dot(a.sub(centre)), `triangle ${t / 3}`).toBeGreaterThan(0);
      normals.add(n.toArray().map((v) => Math.round(v) + 0).join());
    }
    expect(normals.size).toBe(6);
    g.dispose();
  });
});

describe('the replaced cells (SP5c spec §6.3, D11)', () => {
  /** n distinct cells of a 64³ box as x, y, z offset triples: cell i at (i mod 64, ⌊i / 4096⌋, ⌊i / 64⌋ mod 64). */
  const cellsOf = (n: number): Int32Array => {
    const c = new Int32Array(3 * n);
    for (let i = 0; i < n; i++) {
      c[3 * i] = i % 64;
      c[3 * i + 1] = Math.floor(i / 4096);
      c[3 * i + 2] = Math.floor(i / 64) % 64;
    }
    return c;
  };

  test('the constants and the overlay: 4,096 cubes of 256 KB of matrices, red at 0.3 through terrain, at `VOLUME_DIM_ORDER`, hidden until set', () => {
    expect([REPLACED_MAX, REPLACED_OPACITY, REPLACED_GROW]).toEqual([4096, 0.3, 0.01]);
    const r = createReplacedOverlay();
    expect(r.object.isInstancedMesh).toBe(true);
    expect(r.object.instanceMatrix.array.length).toBe(16 * 4096);
    expect(r.object.instanceMatrix.array.byteLength).toBe(256 * 1024);
    expect(r.object.renderOrder).toBe(VOLUME_DIM_ORDER);
    expect(r.object.visible).toBe(false);
    expect(r.object.count).toBe(0);
    const m = r.object.material as MeshBasicMaterial;
    expect(m.isMeshBasicMaterial).toBe(true);
    expect([m.color.getHex(), m.opacity, m.transparent, m.depthTest, m.depthWrite]).toEqual([REFUSED_RED, 0.3, true, false, false]);
    // A unit cube from (0, 0, 0) to (1, 1, 1): an instance's matrix grows and places it.
    r.object.geometry.computeBoundingBox();
    const b = r.object.geometry.boundingBox!;
    expect([b.min.toArray(), b.max.toArray()]).toEqual([[0, 0, 0], [1, 1, 1]]);
    r.dispose();
  });

  test('`setReplaced` with 5,000 cells draws 4,096 (`count`), each instance matrix at its cell grown by 0.01', () => {
    const r = createReplacedOverlay();
    const buffer = r.object.instanceMatrix.array;
    const cells = cellsOf(5000);
    const [x0, y0, z0] = [-20, 61, 7];
    r.set(x0, y0, z0, cells, 5000);
    expect(r.object.count).toBe(4096);
    expect(r.object.visible).toBe(true);
    expect(r.object.instanceMatrix.array, 'the buffer allocated once').toBe(buffer);
    const m = new Matrix4();
    const p = new Vector3();
    const q = new Quaternion();
    const s = new Vector3();
    const lo = new Vector3();
    const hi = new Vector3();
    for (let i = 0; i < 4096; i++) {
      r.object.getMatrixAt(i, m);
      m.decompose(p, q, s);
      const [cx, cy, cz] = [x0 + cells[3 * i]!, y0 + cells[3 * i + 1]!, z0 + cells[3 * i + 2]!];
      expect(s.toArray().map((v) => Math.round(v * 1e6) / 1e6), `cell ${i}'s size`).toEqual([1.02, 1.02, 1.02]);
      expect(q.w, `cell ${i} unrotated`).toBeCloseTo(1, 9);
      // The cube's corners: the cell grown by 0.01 on every side.
      lo.set(0, 0, 0).applyMatrix4(m);
      hi.set(1, 1, 1).applyMatrix4(m);
      for (const [v, want] of [[lo.x, cx - 0.01], [lo.y, cy - 0.01], [lo.z, cz - 0.01], [hi.x, cx + 1.01], [hi.y, cy + 1.01], [hi.z, cz + 1.01]] as const) {
        expect(v, `cell ${i}`).toBeCloseTo(want, 4);
      }
    }
    // A smaller fill draws its own count over the same buffer; a count of 0 hides the overlay.
    r.set(0, 0, 0, cells, 40);
    expect([r.object.count, r.object.visible]).toEqual([40, true]);
    expect(r.object.instanceMatrix.array).toBe(buffer);
    r.set(0, 0, 0, cells, 0);
    expect([r.object.count, r.object.visible]).toEqual([0, false]);
    r.set(0, 0, 0, cells, 3);
    r.hide();
    expect(r.object.visible).toBe(false);
    r.dispose();
  });

  test('1,000 fills grow the heap by less than 256 KB', () => {
    v8.setFlagsFromString('--expose-gc');
    const gc = runInNewContext('gc') as () => void;
    // The heap's used bytes without V8's code spaces (`zeroAlloc.test.ts`'s reading).
    const used = (): number => {
      let n = 0;
      for (const sp of v8.getHeapSpaceStatistics()) if (!/^(code|trusted|shared_trusted)_/.test(sp.space_name)) n += sp.space_used_size;
      return n;
    };
    const r = createReplacedOverlay();
    const cells = cellsOf(REPLACED_MAX);
    const fill = (i: number): void => r.set(i & 15, 64, -(i & 7), cells, REPLACED_MAX - (i & 255));
    for (let i = 0; i < 200; i++) fill(i);
    const readings: number[] = [];
    for (let attempt = 0; attempt < 3; attempt++) {
      gc();
      gc();
      const before = used();
      for (let i = 0; i < 1000; i++) fill(i);
      readings.push(used() - before);
      if (readings.at(-1)! < 256 * 1024) break;
    }
    expect(readings.at(-1), `readings ${readings.join(', ')} B`).toBeLessThan(256 * 1024);
    r.dispose();
  });
});
