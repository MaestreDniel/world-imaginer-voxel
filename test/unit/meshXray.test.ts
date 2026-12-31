/**
 * The X-ray pass (SP6a spec §5.1, D10, D23): `meshXray` against a brute force on hand-built padded sections. A voxel is
 * hollow when its tag's low 4 bits are not 0 and its block is not an opaque full cube; a wall is each face of a hollow
 * voxel whose neighbour shows an opaque full face, kind = the hollow's tag's low 4 bits and biome its high 4 (SP6b spec
 * §7.1); the film is each up face of an opaque, ice or fluid voxel whose up neighbour is air (no fluid) with sky light 15,
 * kind 15, biome 0; a wall's `fluid` is its hollow voxel's fluid type (0 dry, 1 water, 2 lava; SP7a spec §10.1, D13),
 * the film's 0; quads merge greedily on (kind | biome << 4 | fluid << 8, face) only. The pass is the builder's pass 3;
 * passes 0-2 stay empty. Review Focus 2's placed stone and dug voxel are here on fixtures and in
 * `test/integration/caveSavedWorld.test.ts` on a real saved world. R1's `xrayFluid` (SP7a spec §10.1, §13.3) is checked
 * here on a hand-built 3 × 3 store's view.
 */
import { createHash } from 'node:crypto';
import { describe, expect, test } from 'vitest';
import { CAVE_BIOME, CAVE_FILM_KIND, CAVE_KIND } from '../../src/core/constants';
import { createMeshBuilder, type MeshBuilder } from '../../src/mesh/builder';
import { createMeshScratch, meshColumnPayload } from '../../src/mesh/column';
import { unpackXray } from '../../src/mesh/packing';
import { meshXray } from '../../src/mesh/xray';
import { AIR, FULL_FACES, GLASS, GRASS_BLOCK, ICE, PASS, STONE } from '../../src/world/blocks/index';
import { FLUID_FINITE, FLUID_LAVA, FLUID_NONE, FLUID_WATER, fluidType, hasFluid, LAVA_SOURCE, packFluid, WATER_SOURCE } from '../../src/world/blocks/fluid';
import { ALL_FACES, PASS_OPAQUE } from '../../src/world/blocks/kinds';
import { createPaddedSection, PAD_VOXELS, padIndex, type PaddedSection } from '../../src/world/store/padded';
import { createStore } from '../../src/world/store/store';
import { bruteXrayFaces, meshFaceCounts, xrayFluidMismatches, xrayKeyFields } from '../harness/refs';
import { regionView } from '../harness/regionView';
import { testRng } from '../harness/stats';
import { paddedFrom, quadsOf, type ReadQuad, type VoxelFn } from './fixtures/padded';

/** Per face (north, east, south, west, up, down): the normal axis (0 x, 1 y, 2 z) and its sign (master face order). */
const AXIS = [2, 0, 2, 0, 1, 1] as const;
const SIGN = [-1, 1, 1, -1, 1, -1] as const;
const NORMAL: ReadonlyArray<readonly [number, number, number]> = [[0, 0, -1], [1, 0, 0], [0, 0, 1], [-1, 0, 0], [0, 1, 0], [0, -1, 0]];
const OPPOSITE = [2, 3, 0, 1, 5, 4] as const;
const UP = 4;

const { cheese, spaghetti3d, worm } = CAVE_KIND;
const { lush, dripstone, abyss } = CAVE_BIOME;

/** A padded section with a cave channel: `cave` gives the tag byte per voxel over the whole 18³ (default 0). */
function section(block: VoxelFn, o: { light?: VoxelFn; fluid?: VoxelFn; cave?: VoxelFn } = {}): PaddedSection {
  const p = paddedFrom(block, o.light, o.fluid);
  const cave = o.cave ?? (() => 0);
  for (let y = -1; y < 17; y++) for (let z = -1; z < 17; z++) for (let x = -1; x < 17; x++) p.cave[padIndex(x, y, z)] = cave(x, y, z);
  return p;
}

interface Meshed {
  readonly b: MeshBuilder;
  readonly quads: ReadQuad[];
}

function mesh(p: PaddedSection): Meshed {
  const b = createMeshBuilder();
  meshXray(p, b);
  return { b, quads: quadsOf(b.view(3)) };
}

const faceOf = (q: ReadQuad): number => unpackXray(q.words[0]!).face;
const kindOf = (q: ReadQuad): number => unpackXray(q.words[0]!).kind;
const biomeOf = (q: ReadQuad): number => unpackXray(q.words[0]!).biome;
const fluidOf = (q: ReadQuad): number => unpackXray(q.words[0]!).fluid;

/**
 * The unit faces a quad covers, as `x,y,z,face,key` keys of the voxel that owns each face, key = kind | biome << 4 |
 * fluid << 8 (the kind alone when the biome and the fluid are 0).
 */
function unitFaces(q: ReadQuad): string[] {
  const f = faceOf(q);
  const k = kindOf(q) | biomeOf(q) << 4 | fluidOf(q) << 8;
  const a = AXIS[f]!;
  const plane = q.corners[0]![a]! / 8;
  const lo = [0, 1, 2].map((ax) => Math.min(...q.corners.map((c) => c[ax]!)) / 8);
  const hi = [0, 1, 2].map((ax) => Math.max(...q.corners.map((c) => c[ax]!)) / 8);
  lo[a] = SIGN[f]! > 0 ? plane - 1 : plane;
  hi[a] = lo[a]! + 1;
  const out: string[] = [];
  for (let y = lo[1]!; y < hi[1]!; y++) {
    for (let z = lo[2]!; z < hi[2]!; z++) {
      for (let x = lo[0]!; x < hi[0]!; x++) out.push(`${x},${y},${z},${f},${k}`);
    }
  }
  return out;
}

const allUnitFaces = (quads: readonly ReadQuad[]): string[] => quads.flatMap(unitFaces).sort();

/**
 * The brute force of spec §5.1, voxel by voxel over the section, under the registry's tables: a wall's key is the
 * hollow's whole tag byte (kind | biome << 4, SP6b spec §7.1) with the hollow's fluid type << 8 (SP7a spec §10.1), the
 * film's 15 (biome 0, fluid 0).
 */
function bruteFaces(p: PaddedSection): string[] {
  const opaqueFull = (s: number): boolean => PASS[s] === PASS_OPAQUE && FULL_FACES[s] === ALL_FACES;
  const out: string[] = [];
  for (let y = 0; y < 16; y++) {
    for (let z = 0; z < 16; z++) {
      for (let x = 0; x < 16; x++) {
        const i = padIndex(x, y, z);
        const s = p.blocks[i]!;
        const kind = p.cave[i]! & 15;
        if (kind !== 0 && !opaqueFull(s)) {
          for (let f = 0; f < 6; f++) {
            const [dx, dy, dz] = NORMAL[f]!;
            const n = p.blocks[padIndex(x + dx, y + dy, z + dz)]!;
            if (PASS[n] === PASS_OPAQUE && (FULL_FACES[n]! & (1 << OPPOSITE[f]!)) !== 0) {
              out.push(`${x},${y},${z},${f},${p.cave[i]! | fluidType(p.fluid[i]!) << 8}`);
            }
          }
        }
        if (opaqueFull(s) || s === ICE || hasFluid(p.fluid[i]!)) {
          const u = padIndex(x, y + 1, z);
          if (p.blocks[u] === AIR && !hasFluid(p.fluid[u]!) && p.light[u]! >> 4 === 15) out.push(`${x},${y},${z},${UP},${CAVE_FILM_KIND}`);
        }
      }
    }
  }
  return out.sort();
}

/** Every quad: four equal words with bits 13-31 clear, the position's fourth byte 0, the split along v0-v2 (no flip). */
function expectWellFormed(m: Meshed): void {
  const bad = m.quads.filter((q) => q.words.some((w) => w !== q.words[0]) || q.words[0]! >>> 13 !== 0
    || q.w.some((w) => w !== 0) || q.index.join() !== '0,1,2,0,2,3');
  expect(bad).toEqual([]);
  for (const pass of [0, 1, 2] as const) expect(m.b.view(pass).vertices).toBe(0);
}

/** `meshXray` equals the brute force and is well formed; returns the mesh. */
function checked(p: PaddedSection): Meshed {
  const m = mesh(p);
  expectWellFormed(m);
  expect(allUnitFaces(m.quads)).toEqual(bruteFaces(p));
  return m;
}

const inBox = (x: number, y: number, z: number, lo: number, hi: number): boolean =>
  x >= lo && x <= hi && y >= lo && y <= hi && z >= lo && z <= hi;
/** No sky anywhere (a buried section), so no film. */
const DARK: VoxelFn = () => 0;

describe('meshXray: walls (SP6a spec §5.1)', () => {
  test('one hollow voxel in stone: six walls, one per face, kind its tag, each a unit quad on the voxel\'s sides', () => {
    const p = section((x, y, z) => (x === 5 && y === 5 && z === 5 ? AIR : STONE), {
      light: DARK, cave: (x, y, z) => (x === 5 && y === 5 && z === 5 ? spaghetti3d : 0),
    });
    const m = checked(p);
    expect(m.quads).toHaveLength(6);
    expect(m.quads.map(faceOf).sort()).toEqual([0, 1, 2, 3, 4, 5]);
    for (const q of m.quads) expect(kindOf(q)).toBe(spaghetti3d);
    expect(allUnitFaces(m.quads)).toEqual([0, 1, 2, 3, 4, 5].map((f) => `5,5,5,${f},${spaghetti3d}`).sort());
    expect(m.b.view(3).vertices).toBe(24);
    expect(m.b.view(3).indices).toBe(36);
  });

  test('a 3 × 3 × 3 cheese void: six merged quads, one per face, each 3 × 3', () => {
    const p = section((x, y, z) => (inBox(x, y, z, 4, 6) ? AIR : STONE), {
      light: DARK, cave: (x, y, z) => (inBox(x, y, z, 4, 6) ? cheese : 0),
    });
    const m = checked(p);
    expect(m.quads).toHaveLength(6);
    expect(m.quads.map(faceOf).sort()).toEqual([0, 1, 2, 3, 4, 5]);
    for (const q of m.quads) {
      expect(kindOf(q)).toBe(cheese);
      expect(unitFaces(q)).toHaveLength(9);
    }
  });

  test('two kinds side by side: no merge across kinds and no face between the two hollows', () => {
    const p = section((x, y, z) => (y === 5 && z === 5 && (x === 5 || x === 6) ? AIR : STONE), {
      light: DARK, cave: (x, y, z) => (y === 5 && z === 5 ? (x === 5 ? cheese : x === 6 ? worm : 0) : 0),
    });
    const m = checked(p);
    expect(m.quads).toHaveLength(10);
    const faces = allUnitFaces(m.quads);
    expect(faces).not.toContain(`5,5,5,1,${cheese}`);
    expect(faces).not.toContain(`6,5,5,3,${worm}`);
    // The coplanar north faces of the two kinds stay two quads.
    expect(m.quads.filter((q) => faceOf(q) === 0).map(kindOf).sort()).toEqual([cheese, worm].sort());
  });

  test('a hollow voxel beside glass (a cutout block) or beside water: no wall there', () => {
    const at = (x: number, y: number, z: number): boolean => x === 5 && y === 5 && z === 5;
    const glass = section((x, y, z) => (at(x, y, z) ? AIR : at(x - 1, y, z) ? GLASS : STONE), {
      light: DARK, cave: (x, y, z) => (at(x, y, z) ? cheese : 0),
    });
    const g = checked(glass);
    expect(g.quads).toHaveLength(5);
    expect(g.quads.map(faceOf)).not.toContain(1);
    const water = section((x, y, z) => (at(x, y, z) || at(x - 1, y, z) ? AIR : STONE), {
      light: DARK, fluid: (x, y, z) => (at(x - 1, y, z) ? WATER_SOURCE : 0), cave: (x, y, z) => (at(x, y, z) ? cheese : 0),
    });
    const w = checked(water);
    expect(w.quads).toHaveLength(5);
    expect(w.quads.map(faceOf)).not.toContain(1);
  });

  test('a placed stone inside a tagged cave gets walls toward it; a dug, untagged voxel gets none (Review Focus 2)', () => {
    // The 3³ cheese void with its centre placed back as stone: the stone keeps T's cheese tag (`replaceBlocks` keeps the
    // section's cave entry), is not hollow itself, and each of its six hollow neighbours shows a wall toward it.
    const placed = section((x, y, z) => (inBox(x, y, z, 4, 6) && !(x === 5 && y === 5 && z === 5) ? AIR : STONE), {
      light: DARK, cave: (x, y, z) => (inBox(x, y, z, 4, 6) ? cheese : 0),
    });
    const m = checked(placed);
    const faces = allUnitFaces(m.quads);
    for (let f = 0; f < 6; f++) {
      const [dx, dy, dz] = NORMAL[f]!;
      expect(faces).toContain(`${5 + dx},${5 + dy},${5 + dz},${OPPOSITE[f]},${cheese}`);
    }
    expect(faces.filter((k) => k.startsWith('5,5,5,'))).toEqual([]);
    expect(faces).toHaveLength(6 * 9 + 6);
    // A dug voxel in rock: air, tag 0 (it was rock, not cave): no wall at all.
    const dug = section((x, y, z) => (x === 5 && y === 5 && z === 5 ? AIR : STONE), { light: DARK });
    expect(checked(dug).quads).toEqual([]);
  });

  test('only the tag\'s low 4 bits make a voxel hollow (bits 4-7 hold the cave biome)', () => {
    const at = (x: number, y: number, z: number): boolean => x === 5 && y === 5 && z === 5;
    const biomeOnly = section((x, y, z) => (at(x, y, z) ? AIR : STONE), { light: DARK, cave: (x, y, z) => (at(x, y, z) ? 0x30 : 0) });
    expect(checked(biomeOnly).quads).toEqual([]);
    const both = section((x, y, z) => (at(x, y, z) ? AIR : STONE), { light: DARK, cave: (x, y, z) => (at(x, y, z) ? 0x30 | worm : 0) });
    const m = checked(both);
    expect(m.quads).toHaveLength(6);
    for (const q of m.quads) expect([kindOf(q), biomeOf(q)]).toEqual([worm, 3]);
  });

  test('the section\'s border reads the padded neighbours, and border voxels themselves emit nothing', () => {
    // A hollow row along x = 0 … 2 at (y 5, z 5): stone beyond x = −1 shows a west wall; air there shows none.
    const row = (wallAtBorder: boolean): PaddedSection => section(
      (x, y, z) => (y === 5 && z === 5 && x >= (wallAtBorder ? 0 : -1) && x <= 2 ? AIR : STONE),
      { light: DARK, cave: (x, y, z) => (y === 5 && z === 5 && x >= -1 && x <= 2 ? cheese : 0) },
    );
    const walled = allUnitFaces(checked(row(true)).quads);
    expect(walled).toContain(`0,5,5,3,${cheese}`);
    const open = allUnitFaces(checked(row(false)).quads);
    expect(open).not.toContain(`0,5,5,3,${cheese}`);
    // The tagged border voxel (−1, 5, 5) owns no face of the section's mesh.
    expect(open.filter((k) => k.startsWith('-1,'))).toEqual([]);
    // Up and down: a hollow voxel at y 15 under stone at y 16 (the padded section above) has an up wall.
    const top = section((x, y, z) => (x === 3 && z === 3 && y === 15 ? AIR : STONE), {
      light: DARK, cave: (x, y, z) => (x === 3 && z === 3 && y === 15 ? cheese : 0),
    });
    expect(allUnitFaces(checked(top).quads)).toContain(`3,15,3,${UP},${cheese}`);
  });
});

describe('meshXray: the surface film (SP6a spec §5.1, D10)', () => {
  const grassBelow = (h: number): VoxelFn => (_x, y) => (y < h ? GRASS_BLOCK : AIR);

  test('a flat grass surface under sky 15: one merged film quad, kind 15, over the whole section', () => {
    const p = section(grassBelow(5));
    const m = checked(p);
    expect(m.quads).toHaveLength(1);
    expect(faceOf(m.quads[0]!)).toBe(UP);
    expect(kindOf(m.quads[0]!)).toBe(CAVE_FILM_KIND);
    expect(unitFaces(m.quads[0]!)).toHaveLength(256);
    for (const c of m.quads[0]!.corners) expect(c[1]).toBe(40);
  });

  test('under an overhang (sky < 15) the film has a gap; the overhang\'s own top carries film', () => {
    const under = (x: number, z: number): boolean => x >= 4 && x <= 7 && z >= 4 && z <= 7;
    const p = section((x, y, z) => (y < 5 || (y === 8 && under(x, z)) ? GRASS_BLOCK : AIR), {
      light: (x, y, z) => (y >= 5 && y < 8 && under(x, z) ? 0xD0 : 0xF0),
    });
    const m = checked(p);
    const faces = allUnitFaces(m.quads);
    expect(faces.filter((k) => k.endsWith(`,4,${CAVE_FILM_KIND}`) && k.split(',')[1] === '4')).toHaveLength(256 - 16);
    for (let z = 4; z <= 7; z++) for (let x = 4; x <= 7; x++) expect(faces).not.toContain(`${x},4,${z},${UP},${CAVE_FILM_KIND}`);
    expect(faces.filter((k) => k.split(',')[1] === '8')).toHaveLength(16);
  });

  test('a water surface carries film; the water below it and the stone under the water do not', () => {
    const p = section((_x, y) => (y < 3 ? STONE : AIR), { fluid: (_x, y) => (y >= 3 && y < 6 ? WATER_SOURCE : 0) });
    const m = checked(p);
    expect(m.quads).toHaveLength(1);
    const faces = unitFaces(m.quads[0]!);
    expect(faces).toHaveLength(256);
    for (const k of faces) expect(k.split(',')[1]).toBe('5');
  });

  test('the film reads the padded voxel above the section (y 16)', () => {
    const open = section(grassBelow(16));
    expect(checked(open).quads).toHaveLength(1);
    const roofed = section((_x, y) => (y < 16 ? GRASS_BLOCK : STONE));
    expect(checked(roofed).quads).toEqual([]);
  });

  test('a frozen sea carries film on the ice (D §4.10)', () => {
    const sea: VoxelFn = (_x, y) => (y < 3 ? STONE : y === 5 ? ICE : AIR);
    const m = checked(section(sea, { fluid: (_x, y) => (y === 3 || y === 4 ? WATER_SOURCE : 0) }));
    expect(m.quads).toHaveLength(1);
    expect([faceOf(m.quads[0]!), kindOf(m.quads[0]!)]).toEqual([UP, CAVE_FILM_KIND]);
    expect(unitFaces(m.quads[0]!)).toHaveLength(256);
    for (const c of m.quads[0]!.corners) expect(c[1]).toBe(48);
  });

  test('ice under sky 14, or under glass, carries none', () => {
    expect(checked(section((_x, y) => (y === 5 ? ICE : AIR), { light: () => 0xE0 })).quads).toHaveLength(0);
    expect(checked(section((_x, y) => (y === 5 ? ICE : y === 6 ? GLASS : AIR))).quads).toHaveLength(0);
  });
});

describe('meshXray: cave biomes (SP6b spec §7.1, D17)', () => {
  /** A cheese row at (y 5, z 5), x 4 … 7, in stone, its tag's biome `biome(x)`. */
  const row = (biome: (x: number) => number): PaddedSection => section(
    (x, y, z) => (y === 5 && z === 5 && x >= 4 && x <= 7 ? AIR : STONE),
    { light: DARK, cave: (x, y, z) => (y === 5 && z === 5 && x >= 4 && x <= 7 ? cheese | biome(x) << 4 : 0) },
  );

  test('a lush wall and a dripstone wall of one kind side by side: two quads per face, biome bits 1 and 2, nothing merged across the change', () => {
    const m = checked(row((x) => (x <= 5 ? lush : dripstone)));
    // North, south, up and down: one lush and one dripstone quad each; west lush, east dripstone.
    expect(m.quads).toHaveLength(10);
    for (const q of m.quads) expect(kindOf(q)).toBe(cheese);
    for (const f of [0, 2, 4, 5]) {
      const quads = m.quads.filter((q) => faceOf(q) === f);
      expect(quads.map(biomeOf).sort(), `face ${f}`).toEqual([lush, dripstone]);
      for (const q of quads) {
        const xs = unitFaces(q).map((k) => Number(k.split(',')[0]));
        expect(xs.sort(), `face ${f}, biome ${biomeOf(q)}`).toEqual(biomeOf(q) === lush ? [4, 5] : [6, 7]);
      }
    }
    expect(m.quads.filter((q) => faceOf(q) === 3).map(biomeOf)).toEqual([lush]);
    expect(m.quads.filter((q) => faceOf(q) === 1).map(biomeOf)).toEqual([dripstone]);
  });

  test('one biome\'s walls merge as before: the same quads as without a biome, the words carrying biome bits 1', () => {
    const plain = checked(row(() => 0));
    const green = checked(row(() => lush));
    expect(green.quads).toHaveLength(6);
    expect(green.quads.map((q) => q.corners)).toEqual(plain.quads.map((q) => q.corners));
    expect(green.quads.map((q) => q.words)).toEqual(plain.quads.map((q) => q.words.map((w) => (w | lush << 7) >>> 0)));
    for (const q of green.quads) expect([kindOf(q), biomeOf(q)]).toEqual([cheese, lush]);
  });

  test('the film\'s biome is 0: over placed grass in tagged voxels, and over tagged water whose walls carry their biome', () => {
    const grass = checked(section((_x, y) => (y < 5 ? GRASS_BLOCK : AIR), { cave: (_x, y) => (y < 5 ? cheese | abyss << 4 : 0) }));
    expect(grass.quads).toHaveLength(1);
    expect([kindOf(grass.quads[0]!), biomeOf(grass.quads[0]!)]).toEqual([CAVE_FILM_KIND, 0]);
    // Tagged water over stone: the water's down faces are lush walls, its surface the film.
    const water = checked(section((_x, y) => (y < 3 ? STONE : AIR), {
      fluid: (_x, y) => (y >= 3 && y < 6 ? WATER_SOURCE : 0), cave: (_x, y) => (y >= 3 && y < 6 ? cheese | lush << 4 : 0),
    }));
    expect(water.quads.map((q) => [faceOf(q), kindOf(q), biomeOf(q)]).sort()).toEqual([[UP, CAVE_FILM_KIND, 0], [5, cheese, lush]]);
  });

  test('a section with no nibble and no fluid in a tagged voxel meshes byte-identically to before (digest recorded with the pass 3 before SP7a)', () => {
    // SP6a's fixture (digest 17d929be… recorded before SP6b) held water in tagged voxels, whose walls SP7a tints and no
    // longer merges with dry ones (spec §10.1); the same draws with the fluid cleared in every tagged voxel, its digest
    // recorded on the X-ray pass before SP7a's fluid bits (Task 40, at 92997d3, where SP6a's fixture still read 17d929be…).
    const next = testRng(2026);
    const pick = (n: number): number => Math.floor(next() / 2 ** 32 * n);
    const STATES = [AIR, AIR, AIR, STONE, STONE, GRASS_BLOCK, GLASS] as const;
    const hash = createHash('sha256');
    for (let t = 0; t < 8; t++) {
      const p = createPaddedSection();
      for (let i = 0; i < PAD_VOXELS; i++) {
        const s = STATES[pick(STATES.length)]!;
        p.blocks[i] = s;
        p.fluid[i] = s === AIR && pick(4) === 0 ? WATER_SOURCE : 0;
        p.light[i] = (pick(2) === 0 ? 15 : pick(16)) << 4;
        p.cave[i] = pick(3) === 0 ? 0 : pick(16);
        if ((p.cave[i]! & 15) !== 0) p.fluid[i] = 0;
      }
      const v = mesh(p).b.view(3);
      expect(v.vertices).toBeGreaterThan(0);
      for (const a of [v.position, v.data, v.index]) hash.update(new Uint8Array(a.buffer, a.byteOffset, a.byteLength));
    }
    expect(hash.digest('hex')).toBe('8d2fc377d8a1533892cb105e9bf808bc53a53013112d355f9efc485d778e3688');
  });
});

describe('meshXray: the fluid tint (SP7a spec §10.1, D13)', () => {
  const box = (x: number, y: number, z: number, x0: number): boolean => x >= x0 && x <= x0 + 2 && y >= 4 && y <= 6 && z >= 4 && z <= 6;

  test('a flooded cave\'s walls carry fluid 1, a lava pool\'s 2, a dry cave\'s 0; kind and biome as before', () => {
    // Three 3³ voids in stone, apart: dry cheese at x 1-3, flooded spaghetti 3D at x 6-8, lava-filled worm at x 11-13.
    const kindAt = (x: number, y: number, z: number): number =>
      box(x, y, z, 1) ? cheese : box(x, y, z, 6) ? spaghetti3d | lush << 4 : box(x, y, z, 11) ? worm : 0;
    const p = section((x, y, z) => (kindAt(x, y, z) !== 0 ? AIR : STONE), {
      light: DARK,
      cave: kindAt,
      fluid: (x, y, z) => (box(x, y, z, 6) ? WATER_SOURCE : box(x, y, z, 11) ? LAVA_SOURCE : 0),
    });
    const m = checked(p);
    expect(m.quads).toHaveLength(18);
    const want = new Map<number, number[]>([[cheese, [FLUID_NONE, 0]], [spaghetti3d, [FLUID_WATER, lush]], [worm, [FLUID_LAVA, 0]]]);
    for (const q of m.quads) expect([fluidOf(q), biomeOf(q)], `kind ${kindOf(q)}`).toEqual(want.get(kindOf(q)));
    for (const k of [cheese, spaghetti3d, worm]) expect(m.quads.filter((q) => kindOf(q) === k)).toHaveLength(6);
  });

  test('a lava pool under dry air in one cave: the lava\'s walls carry 2, the dry air\'s 0; the side walls split at the pool\'s surface', () => {
    // One cheese void (x 5-7, y 4-6, z 4-6) with lava in its lowest layer (y 4).
    const p = section((x, y, z) => (box(x, y, z, 5) ? AIR : STONE), {
      light: DARK, cave: (x, y, z) => (box(x, y, z, 5) ? cheese : 0), fluid: (x, y, z) => (box(x, y, z, 5) && y === 4 ? LAVA_SOURCE : 0),
    });
    const m = checked(p);
    // Four sides × (the lava row, the two dry rows above), the dry ceiling, the lava floor.
    expect(m.quads).toHaveLength(10);
    for (const q of m.quads) {
      const ys = unitFaces(q).map((k) => Number(k.split(',')[1]));
      expect(fluidOf(q), `face ${faceOf(q)} at y ${ys.join()}`).toBe(ys.every((y) => y === 4) ? FLUID_LAVA : FLUID_NONE);
      expect(ys.every((y) => y === 4) || ys.every((y) => y > 4), 'a quad holds one fluid').toBe(true);
    }
    expect(m.quads.filter((q) => fluidOf(q) === FLUID_LAVA).map(faceOf).sort()).toEqual([0, 1, 2, 3, 5]);
  });

  test('two wall faces differing only in fluid do not merge: a flooded half and a dry half of one row, one tag', () => {
    // A cheese row (lush) at (y 5, z 5), x 4 … 7, in stone: x 4-5 hold water, x 6-7 are dry.
    const row = (wet: (x: number) => boolean): PaddedSection => section(
      (x, y, z) => (y === 5 && z === 5 && x >= 4 && x <= 7 ? AIR : STONE),
      {
        light: DARK,
        cave: (x, y, z) => (y === 5 && z === 5 && x >= 4 && x <= 7 ? cheese | lush << 4 : 0),
        fluid: (x, y, z) => (y === 5 && z === 5 && x >= 4 && x <= 7 && wet(x) ? WATER_SOURCE : 0),
      },
    );
    const half = checked(row((x) => x <= 5));
    // North, south, up and down: one flooded and one dry quad each; west flooded, east dry.
    expect(half.quads).toHaveLength(10);
    for (const f of [0, 2, 4, 5]) {
      const quads = half.quads.filter((q) => faceOf(q) === f);
      expect(quads.map(fluidOf).sort(), `face ${f}`).toEqual([FLUID_NONE, FLUID_WATER]);
      for (const q of quads) {
        const xs = unitFaces(q).map((k) => Number(k.split(',')[0]));
        expect(xs.sort(), `face ${f}, fluid ${fluidOf(q)}`).toEqual(fluidOf(q) === FLUID_WATER ? [4, 5] : [6, 7]);
      }
    }
    expect(half.quads.filter((q) => faceOf(q) === 3).map(fluidOf)).toEqual([FLUID_WATER]);
    expect(half.quads.filter((q) => faceOf(q) === 1).map(fluidOf)).toEqual([FLUID_NONE]);
    for (const q of half.quads) expect([kindOf(q), biomeOf(q)]).toEqual([cheese, lush]);
    // The same row all flooded or all dry: one quad per face, the dry row's words without fluid bits.
    const wet = checked(row(() => true));
    const dry = checked(row(() => false));
    expect([wet.quads.length, dry.quads.length]).toEqual([6, 6]);
    expect(wet.quads.map((q) => q.words)).toEqual(dry.quads.map((q) => q.words.map((w) => (w | FLUID_WATER << 11) >>> 0)));
  });

  test('bit 7 changes nothing (SP7c spec §2.2): sections with water bytes meshed again with each | 128 (and with half of them): payloads byte-identical', () => {
    // Random sections (seeded): stone, grass, glass and air, tagged hollows of every kind and biome, air holding water of
    // every level, falling or not, some unsettled, or lava; light sky 15 or dark, so films and walls both show.
    const next = testRng(7202);
    const pick = (n: number): number => Math.floor(next() / 2 ** 32 * n);
    const STATES = [AIR, AIR, AIR, STONE, STONE, GRASS_BLOCK, GLASS] as const;
    let wetWalls = 0;
    for (let t = 0; t < 8; t++) {
      const p = createPaddedSection();
      for (let i = 0; i < PAD_VOXELS; i++) {
        const s = STATES[pick(STATES.length)]!;
        p.blocks[i] = s;
        const f = pick(6);
        p.fluid[i] = s !== AIR || f > 2 ? 0 : f === 2 ? LAVA_SOURCE : packFluid(FLUID_WATER, pick(8), pick(2) === 0, pick(4) === 0);
        p.light[i] = (pick(2) === 0 ? 15 : pick(16)) << 4;
        p.cave[i] = pick(3) === 0 ? 0 : pick(256);
      }
      const want = mesh(p).b.view(3);
      wetWalls += quadsOf(want).filter((q) => fluidOf(q) === FLUID_WATER).length;
      const water = p.fluid.slice();
      // Every water byte flagged, then about half of them (flagged beside unflagged must still merge).
      for (const half of [false, true]) {
        for (let i = 0; i < PAD_VOXELS; i++) {
          p.fluid[i] = fluidType(water[i]!) === FLUID_WATER && (!half || pick(2) === 0) ? water[i]! | FLUID_FINITE : water[i]!;
        }
        const got = mesh(p).b.view(3);
        expect(got.vertices, `section ${t}, half ${half}`).toBe(want.vertices);
        for (const k of ['position', 'data', 'index'] as const) expect(got[k], `section ${t}, half ${half}: ${k}`).toEqual(want[k]);
      }
    }
    expect(wetWalls, 'walls tinted by water').toBeGreaterThan(0);
  });

  test('the film keeps fluid 0 over a flooded cave open to the sky; the water\'s down walls carry 1', () => {
    const water = checked(section((_x, y) => (y < 3 ? STONE : AIR), {
      fluid: (_x, y) => (y >= 3 && y < 6 ? WATER_SOURCE : 0), cave: (_x, y) => (y >= 3 && y < 6 ? cheese : 0),
    }));
    expect(water.quads.map((q) => [faceOf(q), kindOf(q), fluidOf(q)]).sort()).toEqual([[UP, CAVE_FILM_KIND, 0], [5, cheese, FLUID_WATER]]);
  });
});

describe('R1.xrayFluid on a hand-built view (SP7a spec §10.1, §13.3)', () => {
  /**
   * A 4 × 3 of committed columns: stone below y 40 and air above (sky 15 there, 0 below), and in column (1, 1) three caves
   * of y 4 … 7: a dry cheese room (x 18-20), a flooded spaghetti 3D room (x 23-25) and a worm room holding a lava pool in
   * its lowest layer (x 28-30), each z 20 … 22, plus a flooded cheese room across the seam to column (2, 1) (x 30-33,
   * z 26-27); columns (1, 1) and (2, 1) are interior.
   */
  function handBuilt() {
    const s = createStore({ shared: false, maxBlockBytes: 16 * (1 << 20), maxByteBytes: 16 * (1 << 20) });
    const blocks = new Uint16Array(4096);
    const fluid = new Uint8Array(4096);
    const light = new Uint8Array(4096);
    const cave = new Uint8Array(4096);
    const room = (x: number, y: number, z: number, x0: number, x1: number, z0: number, z1: number): boolean =>
      x >= x0 && x <= x1 && y >= 4 && y <= 7 && z >= z0 && z <= z1;
    for (let cz = 0; cz < 3; cz++) {
      for (let cx = 0; cx < 4; cx++) {
        const w = s.claimColumn(cx, cz, 0);
        for (let sy = 0; sy < 24; sy++) {
          for (let i = 0; i < 4096; i++) {
            const x = cx * 16 + (i & 15);
            const z = cz * 16 + ((i >> 4) & 15);
            const y = sy * 16 - 64 + (i >> 8);
            const dry = room(x, y, z, 18, 20, 20, 22);
            const flooded = room(x, y, z, 23, 25, 20, 22) || room(x, y, z, 30, 33, 26, 27);
            const lava = room(x, y, z, 28, 30, 20, 22);
            const hollow = dry || flooded || lava;
            blocks[i] = y >= 40 || hollow ? AIR : STONE;
            fluid[i] = flooded ? WATER_SOURCE : lava && y === 4 ? LAVA_SOURCE : 0;
            light[i] = y >= 40 ? 0xf0 : 0;
            cave[i] = dry ? cheese : flooded ? (x >= 30 ? cheese : spaghetti3d) : lava ? worm : 0;
          }
          w.setProto(sy, blocks, fluid, cave);
          w.shareFinal(sy, light);
        }
        w.commit(3);
      }
    }
    return s;
  }

  test('the mesh\'s X-ray faces equal bruteXrayFaces with their fluid, and xrayFluid (faces whose fluid ≠ their hollow voxel\'s fluid type, the film\'s ≠ 0) is 0 in both meshings', () => {
    const s = handBuilt();
    const view = regionView(s, 0, 0, 4, 3);
    for (const [cx, cz] of [[1, 1], [2, 1]] as const) {
      const brute = bruteXrayFaces(view, cx, cz);
      for (const o of [{ ao: true, smoothLight: true }, { ao: false, smoothLight: false }]) {
        const m = meshFaceCounts(meshColumnPayload(s.neighborhood(cx, cz), createMeshScratch(), o));
        expect(Buffer.from(m.xray.buffer).equals(Buffer.from(brute.buffer)), `(${cx}, ${cz})`).toBe(true);
        expect(xrayFluidMismatches(view, cx, cz, m.xray), `(${cx}, ${cz})`).toBe(0);
      }
    }
    // Not vacuous: column (1, 1) holds dry, flooded and lava walls and the film; the flooded room crosses into (2, 1).
    const fluids = (cx: number, cz: number): number[] => [...new Set([...bruteXrayFaces(view, cx, cz)].map((k) => xrayKeyFields(k).fluid))].sort();
    expect(fluids(1, 1)).toEqual([FLUID_NONE, FLUID_WATER, FLUID_LAVA]);
    expect(fluids(2, 1)).toEqual([FLUID_NONE, FLUID_WATER]);
    const kinds = [...bruteXrayFaces(view, 1, 1)].map((k) => xrayKeyFields(k));
    expect(kinds.some((f) => f.kind === CAVE_FILM_KIND && f.fluid === 0)).toBe(true);
    expect(kinds.filter((f) => f.kind === worm && f.fluid === FLUID_LAVA).length).toBeGreaterThan(0);
    expect(kinds.filter((f) => f.kind === worm && f.fluid === FLUID_NONE).length).toBeGreaterThan(0);
    // A face whose fluid bits are wrong is counted: the brute's keys with one wall's fluid flipped.
    const brute = bruteXrayFaces(view, 1, 1);
    const at = [...brute].findIndex((k) => xrayKeyFields(k).kind === spaghetti3d);
    const f = xrayKeyFields(brute[at]!);
    expect(f.fluid).toBe(FLUID_WATER);
    const wrong = Uint32Array.from(brute);
    wrong[at] = brute[at]! - FLUID_WATER * 2 ** 28;
    expect(xrayFluidMismatches(view, 1, 1, wrong)).toBe(1);
  });
});

test('meshXray equals the brute force on 24 random sections (stone, grass, glass, ice, water, air; random tags and sky)', () => {
  const next = testRng(1717);
  const pick = (n: number): number => Math.floor(next() / 2 ** 32 * n);
  const STATES = [AIR, AIR, AIR, STONE, STONE, GRASS_BLOCK, GLASS, ICE] as const;
  for (let t = 0; t < 24; t++) {
    // Every index of the 18³ padded view, border included, filled directly.
    const p = createPaddedSection();
    for (let i = 0; i < PAD_VOXELS; i++) {
      const s = STATES[pick(STATES.length)]!;
      p.blocks[i] = s;
      p.fluid[i] = s === AIR && pick(4) === 0 ? WATER_SOURCE : 0;
      p.light[i] = (pick(2) === 0 ? 15 : pick(16)) << 4;
      p.cave[i] = pick(3) === 0 ? 0 : pick(256);
    }
    const m = checked(p);
    expect(m.quads.length).toBeGreaterThan(0);
  }
});

test('meshXray adds to what the builder holds and a reset empties pass 3', () => {
  const p = section((x, y, z) => (x === 5 && y === 5 && z === 5 ? AIR : STONE), {
    light: DARK, cave: (x, y, z) => (x === 5 && y === 5 && z === 5 ? cheese : 0),
  });
  const b = createMeshBuilder();
  meshXray(p, b);
  meshXray(p, b);
  expect(b.view(3).vertices).toBe(48);
  b.reset();
  expect(b.view(3).vertices).toBe(0);
});
