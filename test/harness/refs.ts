/**
 * Brute-force references for SP4a's light and meshing (SP4a spec §9.1, §9.2). `referenceLight` is the global light
 * reference of L1 (SP4a spec §4.1, §4.2): it shares no code with `light/initial.ts` beyond the rule's block side
 * (`fallBlocked`, `effOpacity`, `effEmit`) and works on a whole box with no heightmaps and no padding. `bruteFaces`
 * and `meshFaceCounts` are R1's two sides (ruling P32): every visible unit face by §5.2's rules, read voxel by voxel
 * through a `RegionView`, against the unit faces a column's mesh payload covers, decoded from its quads' corners. They
 * share no code with `mesh/` beyond the block tables. SP6a (spec §5.1, §10.4): `bruteXrayFaces`, the X-ray's walls and
 * film voxel by voxel, against the X-ray rows (pass 3) `meshFaceCounts` files apart (R1.xray), each wall with its
 * hollow's fluid type (SP7a spec §10.1), and `xrayFluidMismatches`, R1.xrayFluid's count. SP6a (spec §10.1):
 * `referenceCarve`, the global carver reference of `C7.carverReference`: every path whose box meets a region, carved
 * into the region's box from `carverPath` directly, with no path cache and no per-column window. SP6b (spec §12.4,
 * D22): `raycastVisible`, R3's raycast visibility reference: 3D DDA rays in cube-map directions from the eye, the
 * sections they enter; it shares no code with `render/culling/caveCulling.ts`. SP7a (spec §4.1, §13.4, D30):
 * `referenceSettle`, the global settle reference of `DT1.settleReference`: §4.1's rules through `fluidRules.ts`'
 * `ruleOffers` over a whole region's proto, layer by layer, sharing no code with `gen/fluids/settle.ts` (no window, seeds
 * or table); SP7a (spec §13.1, Task 23): `referenceSettleOrigins`, A2's origin of each voxel the
 * settle filled and the water/lava contacts, over the same fixed points (a spring's own voxels are its front by the
 * settle's kernel, `water.ts`' `springFront`). SP7b (spec §13.1, D23; Task 13): `referenceSettle` runs in two phases when
 * given the springs (the springs withheld, then added; the same bytes), and `referenceReveal`, F4's replay reference,
 * replays phase 2 by synchronous rounds per spring column from the standing world between them, over the same fixed
 * points (no second global settle); the replay shares no code with `gen/fluids/reveal.ts` (D's arrival BFS). SP7b (spec
 * §13.1, Task 15): `revealFinalFaces`, a reveal mesh's faces in its final state (every listed show quad on, every front
 * cap off), `F4.endFaces`' side against `bruteFaces`. SP7f: `windowedReference`, `referenceSettle` of one column over
 * the columns within the settle's radius of it. SP8b1 (its spec §4.8, §6): `referenceDecorate`, `referenceSettle` in
 * rounds, each contact of water and lava turned to rock (`rockedView`) and settled again, and `windowedDecorate`, the same
 * of one column over its window; the contact rule and the ice's (spec §4.4) are written here from the design and share no
 * code with `gen/`.
 */
import {
  CARVER_WINDOW_R, CAVE_FILM_KIND, CAVE_KIND, CORNER_DRY, CORNER_FULL, CORNER_SOLID, REVEAL_NEVER, caveBiomeOf, caveKindOf,
} from '../../src/core/constants';
import { deriveSeed, hash2 } from '../../src/core/hash';
import type { Params } from '../../src/core/params/schema';
import { seedFromInput } from '../../src/core/seed';
import { carveTest, densityTopOf, floorYAt, wetAt } from '../../src/gen/caves/carve';
import { carverParamsOf, carverPath, type CarverKind } from '../../src/gen/caves/carvers';
import { buildColumnSample, newColumnSample, readField } from '../../src/gen/column/columnStage';
import { createGenContext, noiseFor, type GenContext } from '../../src/gen/context';
import { createSettleScratch, type SettleFar } from '../../src/gen/fluids/settle';
import type { SpringList } from '../../src/gen/fluids/springs';
import { DEFAULT_MESH_TABLES, type MeshTables } from '../../src/mesh/greedy';
import { PACK_LAYOUT } from '../../src/mesh/packing';
import { MESH_PASS_CUTOUT, MESH_PASS_TRANSLUCENT, MESH_PASS_XRAY, type ColumnMeshPayload } from '../../src/mesh/column';
import * as fluids from '../../src/world/blocks/fluid';
import * as rules from '../../src/world/blocks/fluidRules';
import type { FluidRuleReader } from '../../src/world/blocks/fluidRules';
import { AIR, BEDROCK, COBBLESTONE, GLASS, ICE, OBSIDIAN, SHAPE, STONE } from '../../src/world/blocks/index';
import { ALL_FACES, FACE_DOWN, FACE_EAST, FACE_NORTH, FACE_SOUTH, FACE_UP, FACE_WEST, PASS_CUTOUT, PASS_OPAQUE, SHAPE_CROSS } from '../../src/world/blocks/kinds';
import { DEFAULT_LIGHT_TABLES, effEmit, effOpacity, fallBlocked, type LightTables } from '../../src/world/blocks/light';
import type { ColumnView, VoxelStore } from '../../src/world/store/store';
import type { RegionView } from './region';
import { HARNESS_SETTLE_RADIUS } from './regionView';
import { ORIGIN_AQUIFER, ORIGIN_SKY_OPEN, ORIGIN_SPRING, springFront } from './water';

// Read voxel by voxel, so as this module's own: vitest turns each read of an imported name into a getter's call.
const {
  FLUID_LAVA, FLUID_NONE, FLUID_WATER, NO_FLUID, fluidFalling, fluidFinite, fluidLevel, fluidType, hasFluid, packFluid, WATER_SOURCE,
} = fluids;
const {
  FLUID_VALUE_DRY, FLUID_VALUE_FALLING, FLUID_VALUE_SOURCE, cornerDrop, cornerHeight, isPassable, OFFER_STRIDE, ruleOffers, surfaceHeight,
} = rules;

/** The six faces as [face, dx, dy, dz, the opposite face]. */
const FACES: ReadonlyArray<readonly [number, number, number, number, number]> = [
  [FACE_NORTH, 0, 0, -1, FACE_SOUTH],
  [FACE_EAST, 1, 0, 0, FACE_WEST],
  [FACE_SOUTH, 0, 0, 1, FACE_NORTH],
  [FACE_WEST, -1, 0, 0, FACE_EAST],
  [FACE_UP, 0, 1, 0, FACE_DOWN],
  [FACE_DOWN, 0, -1, 0, FACE_UP],
];

/**
 * The light bytes (sky << 4 | block) of every voxel of the box x ∈ [x0, x0 + w), z ∈ [z0, z0 + h), y ∈ [−64, 320),
 * indexed `((y + 64)·h + (z − z0))·w + (x − x0)`, by the rule of SP4a spec §4.1 run globally over the box:
 * - the fall from y 319 per position: sky 15 down to the first voxel `fallBlocked` refuses (the voxel above y 319 is
 *   air);
 * - a plain FIFO BFS from every sky-15 voxel, then one from every voxel with `effEmit > 0`, crossing from u to v
 *   through face f unless `FULL_FACES[u]` has f or `FULL_FACES[v]` has the opposite face, entering v at
 *   `level(u) − max(1, effOpacity(v))` when that is above v's level.
 * Outside the box's x and z, and below y −64, is opaque. Above y 319 is air with sky 15, held as an extra layer at
 * y 320 that takes part in the BFS and is not returned.
 */
export function referenceLight(
  box: { x0: number; z0: number; w: number; h: number },
  blockAt: (x: number, y: number, z: number) => number,
  fluidAt: (x: number, y: number, z: number) => number,
  t: LightTables = DEFAULT_LIGHT_TABLES,
): Uint8Array {
  const { x0, z0, w, h } = box;
  const H = 385;
  const n = w * h * H;
  const at = (x: number, y: number, z: number) => (y * h + z) * w + x;
  const blocks = new Uint16Array(n);
  const fluid = new Uint8Array(n);
  const sky = new Uint8Array(n);
  const blk = new Uint8Array(n);
  for (let y = 0; y < H; y++) {
    for (let z = 0; z < h; z++) {
      for (let x = 0; x < w; x++) {
        const i = at(x, y, z);
        blocks[i] = y === 384 ? AIR : blockAt(x0 + x, y - 64, z0 + z);
        fluid[i] = y === 384 ? 0 : fluidAt(x0 + x, y - 64, z0 + z);
      }
    }
  }
  // The fall.
  for (let z = 0; z < h; z++) {
    for (let x = 0; x < w; x++) {
      sky[at(x, 384, z)] = 15;
      for (let y = 383; y >= 0; y--) {
        const i = at(x, y, z);
        if (fallBlocked(blocks[i]!, fluid[i]!, blocks[at(x, y + 1, z)]!, t)) break;
        sky[i] = 15;
      }
    }
  }
  const bfs = (level: Uint8Array): void => {
    const queue: number[] = [];
    for (let i = 0; i < n; i++) if (level[i]! > 0) queue.push(i);
    for (let head = 0; head < queue.length; head++) {
      const u = queue[head]!;
      const x = u % w;
      const z = Math.floor(u / w) % h;
      const y = Math.floor(u / (w * h));
      for (const [f, dx, dy, dz, opp] of FACES) {
        const vx = x + dx;
        const vy = y + dy;
        const vz = z + dz;
        if (vx < 0 || vx >= w || vz < 0 || vz >= h || vy < 0 || vy >= H) continue;
        const v = at(vx, vy, vz);
        if ((t.fullFaces[blocks[u]!]! >> f) & 1 || (t.fullFaces[blocks[v]!]! >> opp) & 1) continue;
        const nl = level[u]! - Math.max(1, effOpacity(blocks[v]!, fluid[v]!, t));
        if (nl > level[v]!) {
          level[v] = nl;
          queue.push(v);
        }
      }
    }
  };
  bfs(sky);
  for (let i = 0; i < n; i++) blk[i] = effEmit(blocks[i]!, fluid[i]!, t);
  bfs(blk);
  const out = new Uint8Array(w * h * 384);
  for (let i = 0; i < out.length; i++) out[i] = (sky[i]! << 4) | blk[i]!;
  return out;
}

/** A face's unit key (ruling P32): `((y + 64)·256 + lz·16 + lx)·6 + face`, (lx, y, lz) the voxel that owns the face. */
const faceKey = (lx: number, y: number, lz: number, face: number): number => ((y + 64) * 256 + lz * 16 + lx) * 6 + face;

/** The face codes of a plant's two sheets (`mesh/cross.ts`) are this one and the next. */
const FIRST_SHEET = 6;
/** The first key of the crossed plants' sheets, past every `faceKey`: a key from here on has no `% 6` face. */
export const PLANT_KEYS = 384 * 256 * 6;
/** A sheet's key (SP8a spec §4.6): `PLANT_KEYS + 2 · cell + (face − 6)`, `face` 6 or 7, (lx, y, lz) the plant's voxel. */
export const plantKey = (lx: number, y: number, lz: number, face: number): number =>
  PLANT_KEYS + 2 * ((y + 64) * 256 + lz * 16 + lx) + (face - FIRST_SHEET);

/**
 * Every visible unit face of column (cx, cz) of `view` by SP4a spec §5.2's rules, one sorted, unique key per face
 * (`faceKey`), in two categories (ruling P32):
 * - `opaque`: the faces of PASS opaque and cutout states (passes 0 and 1) against a neighbour that does not occlude
 *   them (PASS opaque with the facing bit in `fullFaces`), a cutout face also not against the same block. Leaves (the
 *   states `leaves` marks; SP8a spec §4.6): of the two faces where leaves touch leaves, only the one whose normal points
 *   up its axis, to +x, +y or +z; any other cutout block shows nothing where it touches a leaf, and a leaf shows its face
 *   to every other cutout block and to any fluid. A cutout block that is no leaf (SP5a spec §1.3, D12) shows no face to a
 *   voxel holding water or lava, nor glass one to ice, while ice shows its own to glass; but ice, solid towards fluids
 *   until SP8d (SP8b1 spec §4.4), shows its face there, and the fluid (water below, lava here) none to ice unless a leaf
 *   holds it, save a lowered top under the ice; a fluid voxel for which `listed`
 *   (world x, y, z) is true counts as dry there: a reveal mesh keeps the face toward a flow of an offset not yet done
 *   (SP7b spec §4.2, D30). Without `listed` no fluid is. Also in `opaque`: the faces of any other voxel holding lava
 *   against a neighbour that does not occlude them (SP5a spec §1.3: lava meshes in pass 0): one not holding lava; one
 *   holding lava, through a side face as a side strip only (SP7a spec §6.2-§6.3, below);
 * - `water`: the faces of water voxels (fluid type water) against a neighbour that does not occlude them (§5.6): one
 *   holding neither water nor lava; one holding lava, through the up face, through a side face as water's side strip
 *   (below), and through the down face where the lava's drawn top lies below the shared plane at any of its four
 *   corners (SP7a: lava's top at its corners); one holding water, through a side face as a side strip only (SP7a spec
 *   §6.2). A side strip shows when the neighbour's top corners on the shared edge are lower than this voxel's drawn top
 *   there, either corner strictly lower.
 * A crossed plant (`SHAPE` cross; SP8a spec §4.6) adds its two sheets to `opaque`, whatever is around it, as `plantKey`s,
 * all after the cubes' keys; it has no other face, hides none, and the fluid in its voxel shows as it would in air.
 * The up face of a voxel holding water or lava whose drawn top lies below its voxel's top at any of its four corners
 * shows against an occluding neighbour too (SP7a spec §6.2; rulings R27 item 3), by the rules above for a neighbour
 * holding no fluid.
 * A drawn top corner is read voxel by voxel by SP7a spec §6.1 for the voxel's fluid type: 1 (drop 0) when the voxel
 * holds the same fluid above it, is falling, or is a source under an occluder (ceiling-full, SP7b spec §9.2: PASS opaque
 * with its down face full above it); else `cornerDrop(cornerHeight(…))` of the 4 voxels around the corner at the
 * voxel's y, in the spec's world order (−x−z, +x−z, +x+z, −x+z), each `CORNER_FULL` when it holds that fluid with the
 * same fluid above or is such a source, its `surfaceHeight` when it holds that fluid, `CORNER_DRY` when passable
 * without fluid, else `CORNER_SOLID` (the other fluid included); finite water (bit 7) not drawn full has a flat top,
 * `cornerDrop(surfaceHeight(…))` on every corner (SP7c spec D15; rulings R55). A ceiling-full source's top is thus never below its
 * voxel's top, and an occluder hides it as a falling top's. Below y −64 is bedrock (opaque) and above y 319 air without fluid, as in
 * the padded view (§5.1). PASS translucent states are not counted (SP4a's world has none; SP8a meshes them), and the
 * `SHAPE` box states (torch, ladder), which `mesh/boxes.ts` draws as boxes, must not be in the view: they would count as
 * cubes. The column's four side neighbours must be in the view (RangeError otherwise), and with them, the view being a
 * rectangle, its diagonal neighbours, which the corners read.
 */
export function bruteFaces(
  view: RegionView, cx: number, cz: number, t: MeshTables = DEFAULT_MESH_TABLES, listed?: (x: number, y: number, z: number) => boolean,
): { opaque: Uint32Array; water: Uint32Array } {
  if (cx - 1 < view.cx0 || cx + 1 >= view.cx0 + view.w || cz - 1 < view.cz0 || cz + 1 >= view.cz0 + view.h) {
    throw new RangeError(`bruteFaces: column (${cx}, ${cz}) needs its four side neighbours inside the view`);
  }
  const { pass, fullFaces, leaves } = t;
  const blockAt = (x: number, y: number, z: number): number => (y < -64 ? BEDROCK : y > 319 ? AIR : view.block(x, y, z));
  const typeAt = (x: number, y: number, z: number): number => (y < -64 || y > 319 ? FLUID_NONE : fluidType(view.fluid(x, y, z)));
  /** Whether voxel (x, y, z), holding fluid, is a source under an occluder (ceiling-full, SP7b spec §9.2). */
  const ceilingFull = (x: number, y: number, z: number): boolean => {
    const b = view.fluid(x, y, z);
    if (fluidFalling(b) || fluidLevel(b) !== 0) return false;
    const above = blockAt(x, y + 1, z);
    return pass[above] === PASS_OPAQUE && ((fullFaces[above]! >> FACE_DOWN) & 1) !== 0;
  };
  /** A voxel's value in `cornerHeight` for fluid type `t`. */
  const code = (x: number, y: number, z: number, t: number): number => {
    const own = typeAt(x, y, z);
    if (own === t) return typeAt(x, y + 1, z) === t || ceilingFull(x, y, z) ? CORNER_FULL : surfaceHeight(view.fluid(x, y, z), false);
    return own === FLUID_NONE && isPassable(blockAt(x, y, z)) ? CORNER_DRY : CORNER_SOLID;
  };
  /**
   * The drawn top of voxel (x, y, z), holding fluid type `t`, at the corner point (X, Z), as a drop in ninths: finite
   * water's flat top at its own height on every corner (SP7c spec D15; rulings R55).
   */
  const topDrop = (x: number, y: number, z: number, t: number, X: number, Z: number): number => {
    if (fluidFalling(view.fluid(x, y, z)) || typeAt(x, y + 1, z) === t || ceilingFull(x, y, z)) return 0;
    if (t === FLUID_WATER && fluidFinite(view.fluid(x, y, z))) return cornerDrop(surfaceHeight(view.fluid(x, y, z), false));
    return cornerDrop(cornerHeight(code(X - 1, y, Z - 1, t), code(X, y, Z - 1, t), code(X, y, Z, t), code(X - 1, y, Z, t)));
  };
  /**
   * Whether voxel (x, y, z), holding fluid type `own`, shows a strip through its side (dx, dz): the neighbour, of type
   * `t`, lower at either shared corner.
   */
  const stripShows = (x: number, y: number, z: number, dx: number, dz: number, own: number, t: number): boolean => {
    for (const k of [0, 1]) {
      const X = dx > 0 ? x + 1 : dx < 0 ? x : x + k;
      const Z = dz > 0 ? z + 1 : dz < 0 ? z : z + k;
      if (topDrop(x + dx, y, z + dz, t, X, Z) > topDrop(x, y, z, own, X, Z)) return true;
    }
    return false;
  };
  /** Whether voxel (x, y, z), holding fluid type `t`, has its drawn top below its voxel's top at any of its four corners. */
  const topBelow = (x: number, y: number, z: number, t: number): boolean =>
    [[x, z], [x + 1, z], [x + 1, z + 1], [x, z + 1]].some(([X, Z]) => topDrop(x, y, z, t, X!, Z!) > 0);
  const isLeaf = (s: number): boolean => (leaves?.[s] ?? 0) !== 0;
  /**
   * Whether a cutout block of state `s` leaves out its face to a neighbour of state `ns`: `up` when it looks to +x, +y or
   * +z, `drowned` when the neighbour holds a fluid that is not `listed`.
   */
  const cutoutHidden = (s: number, ns: number, up: boolean, drowned: boolean): boolean =>
    (isLeaf(ns) ? !(isLeaf(s) && up) : !isLeaf(s) && (ns === s || (s === GLASS && ns === ICE) || (drowned && s !== ICE)));
  const opaque: number[] = [];
  const plants: number[] = [];
  const water: number[] = [];
  for (let y = -64; y < 320; y++) {
    for (let lz = 0; lz < 16; lz++) {
      for (let lx = 0; lx < 16; lx++) {
        const x = 16 * cx + lx;
        const z = 16 * cz + lz;
        const s = view.block(x, y, z);
        const ps = pass[s];
        const cross = SHAPE[s] === SHAPE_CROSS;
        if (cross) plants.push(plantKey(lx, y, lz, FIRST_SHEET), plantKey(lx, y, lz, FIRST_SHEET + 1));
        const solid = !cross && (ps === PASS_OPAQUE || ps === PASS_CUTOUT);
        const ft = fluidType(view.fluid(x, y, z));
        const wet = ft === FLUID_WATER;
        const lava = !solid && ft === FLUID_LAVA;
        if (!solid && !wet && !lava) continue;
        // FACES is in face order (north, east, south, west, up, down), so the keys come out sorted.
        for (const [f, dx, dy, dz, opp] of FACES) {
          const ns = blockAt(x + dx, y + dy, z + dz);
          const occluded = pass[ns] === PASS_OPAQUE && ((fullFaces[ns]! >> opp) & 1) !== 0;
          // A fluid's lowered top never reaches the plane it shares with the block above, so an occluder there does not
          // hide it (SP7a spec §6.2; rulings R27 item 3).
          if (occluded && !(dy > 0 && (wet || lava) && topBelow(x, y, z, ft))) continue;
          const nt = typeAt(x + dx, y + dy, z + dz);
          const drowned = nt !== FLUID_NONE && listed?.(x + dx, y + dy, z + dz) !== true;
          if (solid && !occluded && !(ps === PASS_CUTOUT && cutoutHidden(s, ns, dx + dy + dz > 0, drowned))) opaque.push(faceKey(lx, y, lz, f));
          // Ice draws the face between it and a fluid (SP8b1 spec §4.4), so the fluid shows only a lowered top under it.
          if (ns === ICE && !isLeaf(s) && (wet || lava) && !(dy > 0 && topBelow(x, y, z, ft))) continue;
          if (lava && (nt !== FLUID_LAVA || (dy === 0 && stripShows(x, y, z, dx, dz, FLUID_LAVA, FLUID_LAVA)))) opaque.push(faceKey(lx, y, lz, f));
          if (!wet) continue;
          const shows = nt === FLUID_NONE ? true
            : dy > 0 ? nt === FLUID_LAVA
              : dy < 0 ? nt === FLUID_LAVA && topBelow(x, y - 1, z, FLUID_LAVA)
                : stripShows(x, y, z, dx, dz, FLUID_WATER, nt);
          if (shows) water.push(faceKey(lx, y, lz, f));
        }
      }
    }
  }
  return { opaque: Uint32Array.from([...opaque, ...plants]), water: Uint32Array.from(water) };
}

/** Where an `xrayKey` holds its fluid: above every `faceKey`·256 + tag byte (below 384·256·6·256 < 2^28). */
const XRAY_KEY_FLUID = 2 ** 28;

/**
 * An X-ray face's key (SP6a spec §5.1; SP6b spec §7.1; SP7a spec §10.1): `fluid·2^28 + faceKey(lx, y, lz, face)·256 +
 * (kind | biome << 4)` (kind 1-9 a wall with its cave biome 0-3 and its hollow's fluid type 0-2, 15 the film with biome
 * and fluid 0), so a dry or film key keeps its pre-SP7a value.
 */
const xrayKey = (lx: number, y: number, lz: number, face: number, kind: number, biome: number, fluid: number): number =>
  fluid * XRAY_KEY_FLUID + faceKey(lx, y, lz, face) * 256 + (kind | biome << 4);

/**
 * An `xrayKey`'s fields: the owner voxel (lx, y, lz) of column-local x and z and world y, its face, kind, biome and fluid.
 */
export function xrayKeyFields(key: number): {
  lx: number; y: number; lz: number; face: number; kind: number; biome: number; fluid: number;
} {
  const fk = Math.floor((key % XRAY_KEY_FLUID) / 256);
  const cell = Math.floor(fk / 6);
  return {
    lx: cell % 16, y: Math.floor(cell / 256) - 64, lz: Math.floor(cell / 16) % 16, face: fk % 6, kind: key & 15, biome: (key >> 4) & 15,
    fluid: Math.floor(key / XRAY_KEY_FLUID),
  };
}

/**
 * Every X-ray unit face of column (cx, cz) of `view` by SP6a spec §5.1's rules, one sorted, unique `xrayKey` per face,
 * read voxel by voxel (the store's `cave` channel through the column's view, blocks, fluid and light through `view`):
 * - a voxel is hollow when its tag's kind (`cave & 15`) is not 0 and its block is not an opaque full cube (PASS opaque,
 *   `fullFaces` 63); each face of a hollow voxel whose neighbour is PASS opaque with the facing bit in `fullFaces` is a
 *   wall of the hollow's kind and cave biome (its tag's bits 4-7: the key is the whole byte, SP6b spec §7.1) and of the
 *   hollow's fluid type (0 dry, 1 water, 2 lava; SP7a spec §10.1);
 * - otherwise, the up face of an opaque full cube, of ice (SP8b1 spec §4.10) or of a voxel holding fluid whose up
 *   neighbour is air, holds no fluid and has sky light 15 is the surface film (kind 15, biome 0).
 * Below y −64 is bedrock and above y 319 air without fluid with sky 15, as in the padded view. The column's four side
 * neighbours must be in the view (RangeError otherwise).
 */
export function bruteXrayFaces(view: RegionView, cx: number, cz: number, t: MeshTables = DEFAULT_MESH_TABLES): Uint32Array {
  if (cx - 1 < view.cx0 || cx + 1 >= view.cx0 + view.w || cz - 1 < view.cz0 || cz + 1 >= view.cz0 + view.h) {
    throw new RangeError(`bruteXrayFaces: column (${cx}, ${cz}) needs its four side neighbours inside the view`);
  }
  const { pass, fullFaces } = t;
  const column = view.store.final(cx, cz) ?? view.store.proto(cx, cz);
  if (column === null) throw new Error(`bruteXrayFaces: column (${cx}, ${cz}) has no set in the store`);
  const blockAt = (x: number, y: number, z: number): number => (y < -64 ? BEDROCK : y > 319 ? AIR : view.block(x, y, z));
  const opaqueFull = (s: number): boolean => pass[s] === PASS_OPAQUE && fullFaces[s] === ALL_FACES;
  const out: number[] = [];
  for (let y = -64; y < 320; y++) {
    for (let lz = 0; lz < 16; lz++) {
      for (let lx = 0; lx < 16; lx++) {
        const x = 16 * cx + lx;
        const z = 16 * cz + lz;
        const s = view.block(x, y, z);
        const tag = column.cave(lx, y, lz);
        const kind = tag & 15;
        const hollow = kind !== 0 && !opaqueFull(s);
        const fluid = view.fluid(x, y, z);
        const filmBase = opaqueFull(s) || s === ICE || hasFluid(fluid);
        // FACES is in face order (north, east, south, west, up, down), so the dry keys come out sorted.
        for (const [f, dx, dy, dz, opp] of FACES) {
          if (hollow) {
            const ns = blockAt(x + dx, y + dy, z + dz);
            if (pass[ns] === PASS_OPAQUE && ((fullFaces[ns]! >> opp) & 1) !== 0) {
              out.push(xrayKey(lx, y, lz, f, kind, tag >> 4, fluidType(fluid)));
              continue;
            }
          }
          if (f !== FACE_UP || !filmBase) continue;
          const above = y + 1 > 319;
          const upBlock = above ? AIR : view.block(x, y + 1, z);
          const upFluid = above ? 0 : view.fluid(x, y + 1, z);
          const upLight = above ? 0xf0 : view.light(x, y + 1, z);
          if (upBlock === AIR && !hasFluid(upFluid) && upLight >> 4 === 15) out.push(xrayKey(lx, y, lz, f, CAVE_FILM_KIND, 0, 0));
        }
      }
    }
  }
  // Pushed in voxel order; a flooded or lava wall's key sorts after the dry ones (its fluid lies above the face key).
  return Uint32Array.from(out).sort();
}

/**
 * R1.xrayFluid's count over column (cx, cz) of `view` (SP7a spec §10.1, §13.3): the X-ray keys of `keys` (a column's
 * `meshFaceCounts`' `xray`) whose fluid ≠ the fluid type of their owner voxel (a wall's hollow voxel), or a film key's
 * fluid ≠ 0.
 */
export function xrayFluidMismatches(view: RegionView, cx: number, cz: number, keys: Uint32Array): number {
  let n = 0;
  for (const key of keys) {
    const f = xrayKeyFields(key);
    const want = f.kind === CAVE_FILM_KIND ? FLUID_NONE : fluidType(view.fluid(16 * cx + f.lx, f.y, 16 * cz + f.lz));
    if (f.fluid !== want) n++;
  }
  return n;
}

/**
 * The section-local voxel of the plant's sheet at vertices v … v + 3 of row r: face 6 stands from the voxel's −x−z corner
 * to its +x+z one, face 7 from −x+z to +x−z, both an eighth of a block inside its sides and one block high. Throws when
 * the four positions are not that sheet's.
 */
function sheetVoxel(p: ColumnMeshPayload, v: number, face: number, r: number): readonly [number, number, number] {
  const at = (k: number): readonly number[] => [0, 1, 2].map((a) => p.position[4 * (v + k) + a]!);
  const [lx, ly, lz] = at(0).map((c) => c >> 3) as [number, number, number];
  const [z0, z1] = face === FIRST_SHEET ? [1, 7] : [7, 1];
  const want = [[1, 0, z0], [7, 0, z1], [7, 8, z1], [1, 8, z0]].map(([x, y, z]) => [8 * lx + x!, 8 * ly + y!, 8 * lz + z!]);
  const got = [0, 1, 2, 3].map(at);
  if (got.join(';') !== want.join(';') || lx > 15 || ly > 15 || lz > 15) {
    throw new Error(`meshFaceCounts: row ${r} vertex ${v}: (${got.join('), (')}) is not a sheet of face ${face} in one voxel`);
  }
  return [lx, ly, lz];
}

/**
 * The unit faces the quads of a column mesh payload cover (ruling P32), as sorted `faceKey`s with duplicates kept (a
 * face two quads cover counts twice), in `bruteFaces`' categories: rows of passes 0 and 1 are `opaque`, pass 2
 * `water`; and the quads per category. The X-ray's rows (pass 3, SP6a spec §5.1) are in neither: they are `xray`, as
 * sorted `xrayKey`s (duplicates kept), decoded with `PACK_LAYOUT.xray` (face, kind, biome, SP6b spec §7.1, and fluid,
 * SP7a spec §10.1), with `quadsXray`. Each quad is the row's next four vertices; its face is its first vertex's `face`
 * field, its plane the corners' common coordinate P on the face's axis (in blocks), and it covers every unit cell
 * between its corners in the plane, owned by the voxel at P − 1 for a + face (east, south, up) and at P for a − face (an X-ray wall's owner is its
 * hollow voxel). Water tops sit at the voxel's full height (ruling P25), so they need no special case. A side quad
 * (face not up or down) whose four positions share one y Y is a side strip (SP7a spec §6.2, ruling P11; its heights
 * are in its words' drops): it covers its owner voxels' unit faces along its horizontal extent at y Y − 1, in its
 * row's category (a water strip of pass 2 in `water`, a `LAVA_LAYER` strip of pass 0 in `opaque`). A cutout quad of face
 * 6 or 7 is one sheet of a crossed plant (SP8a spec §4.6), its `plantKey` in `opaque` (`sheetVoxel`). Throws on any other
 * quad that is not an axis-aligned rectangle on whole blocks, or whose owner lies outside its section.
 */
export function meshFaceCounts(p: ColumnMeshPayload): {
  opaque: Uint32Array; water: Uint32Array; xray: Uint32Array; quadsOpaque: number; quadsWater: number; quadsXray: number;
} {
  const opaque: number[] = [];
  const water: number[] = [];
  const xray: number[] = [];
  let quadsOpaque = 0;
  let quadsWater = 0;
  let quadsXray = 0;
  const xrayKind = PACK_LAYOUT.xray.kind;
  const xrayBiome = PACK_LAYOUT.xray.biome;
  const xrayFluid = PACK_LAYOUT.xray.fluid;
  const lo = [0, 0, 0];
  const hi = [0, 0, 0];
  const at = [0, 0, 0];
  for (let r = 0; r < p.rows.length / 6; r++) {
    const [sy, pass, vertexStart, vertexCount] = [p.rows[6 * r]!, p.rows[6 * r + 1]!, p.rows[6 * r + 2]!, p.rows[6 * r + 3]!];
    if (vertexCount % 4 !== 0) throw new Error(`meshFaceCounts: row ${r} has ${vertexCount} vertices, not whole quads`);
    const isXray = pass === MESH_PASS_XRAY;
    const out = isXray ? xray : pass === MESH_PASS_TRANSLUCENT ? water : opaque;
    const faceField = isXray ? PACK_LAYOUT.xray.face : pass === MESH_PASS_TRANSLUCENT ? PACK_LAYOUT.fluid.face : PACK_LAYOUT.solid.face;
    for (let v = vertexStart; v < vertexStart + vertexCount; v += 4) {
      if (isXray) quadsXray++;
      else if (pass === MESH_PASS_TRANSLUCENT) quadsWater++;
      else quadsOpaque++;
      const face = (p.data[v]! >>> faceField.offset) & ((1 << faceField.bits) - 1);
      const kind = (p.data[v]! >>> xrayKind.offset) & ((1 << xrayKind.bits) - 1);
      const biome = (p.data[v]! >>> xrayBiome.offset) & ((1 << xrayBiome.bits) - 1);
      const fluid = (p.data[v]! >>> xrayFluid.offset) & ((1 << xrayFluid.bits) - 1);
      if (pass === MESH_PASS_CUTOUT && (face === FIRST_SHEET || face === FIRST_SHEET + 1)) {
        const [lx, ly, lz] = sheetVoxel(p, v, face, r);
        out.push(plantKey(lx, sy * 16 - 64 + ly, lz, face));
        continue;
      }
      const dir = FACES[face];
      if (dir === undefined) throw new Error(`meshFaceCounts: row ${r} vertex ${v}: face ${face}`);
      const [, dx, dy, dz] = dir;
      const axis = dx !== 0 ? 0 : dy !== 0 ? 1 : 2;
      const plus = dx + dy + dz > 0;
      for (let a = 0; a < 3; a++) {
        lo[a] = Infinity;
        hi[a] = -Infinity;
      }
      for (let k = 0; k < 4; k++) {
        for (let a = 0; a < 3; a++) {
          const c = p.position[4 * (v + k) + a]!;
          if (c % 8 !== 0) throw new Error(`meshFaceCounts: row ${r} vertex ${v + k}: position ${c} is not on a whole block`);
          lo[a] = Math.min(lo[a]!, c / 8);
          hi[a] = Math.max(hi[a]!, c / 8);
        }
      }
      if (lo[axis] !== hi[axis]) throw new Error(`meshFaceCounts: row ${r} vertex ${v}: the quad is not in a plane of its face ${face}`);
      // A side strip: every position at its owners' top, Y = ly + 1.
      if (axis !== 1 && lo[1] === hi[1]) lo[1] = hi[1]! - 1;
      const u = axis === 0 ? 1 : 0;
      const w = axis === 2 ? 1 : 2;
      at[axis] = plus ? lo[axis]! - 1 : lo[axis]!;
      for (at[u] = lo[u]!; at[u]! < hi[u]!; at[u]!++) {
        for (at[w] = lo[w]!; at[w]! < hi[w]!; at[w]!++) {
          const [lx, ly, lz] = at as [number, number, number];
          if (lx < 0 || lx > 15 || ly < 0 || ly > 15 || lz < 0 || lz > 15) {
            throw new Error(`meshFaceCounts: row ${r} vertex ${v}: owner (${lx}, ${ly}, ${lz}) outside section ${sy}`);
          }
          out.push(isXray ? xrayKey(lx, sy * 16 - 64 + ly, lz, face, kind, biome, fluid) : faceKey(lx, sy * 16 - 64 + ly, lz, face));
        }
      }
    }
  }
  return {
    opaque: Uint32Array.from(opaque).sort(), water: Uint32Array.from(water).sort(), xray: Uint32Array.from(xray).sort(),
    quadsOpaque, quadsWater, quadsXray,
  };
}

/** One R1 comparison: the merge-walk of a sorted mesh key list (duplicates kept) against sorted unique brute keys. */
export function faceDiff(mesh: Uint32Array, brute: Uint32Array): { hidden: number; missing: number } {
  let hidden = 0;
  let missing = 0;
  let i = 0;
  let j = 0;
  while (i < mesh.length || j < brute.length) {
    if (j >= brute.length || (i < mesh.length && mesh[i]! < brute[j]!)) {
      hidden++;
      i++;
    } else if (i >= mesh.length || brute[j]! < mesh[i]!) {
      missing++;
      j++;
    } else {
      const k = brute[j]!;
      i++;
      j++;
      while (i < mesh.length && mesh[i] === k) {
        hidden++;
        i++;
      }
    }
  }
  return { hidden, missing };
}

/**
 * A reveal mesh's unit faces in its final state (SP7b spec §13.1, `F4.endFaces`): `meshFaceCounts` of `p` without its
 * front caps (the listed quads whose hide key is not `REVEAL_NEVER`), every other quad counted as it is, so every listed
 * show quad is on; a plant's sheets are never listed, so they stay. A row's quad q is its vertices 4q … 4q + 3
 * (`MeshBuilder.quad`), which the quad's six indices are checked to name. Without caps it is `meshFaceCounts(p)`.
 */
export function revealFinalFaces(p: ColumnMeshPayload): ReturnType<typeof meshFaceCounts> {
  const caps = new Set<number>();
  for (let k = 0; 2 * k < p.reveal.length; k++) if ((p.reveal[2 * k + 1]! & 0xffff) !== REVEAL_NEVER) caps.add(p.reveal[2 * k]!);
  if (caps.size === 0) return meshFaceCounts(p);
  const rowCount = p.rows.length / 6;
  const rows = p.rows.slice();
  const position: number[] = [];
  const data: number[] = [];
  for (let r = 0; r < rowCount; r++) {
    const [vertexStart, vertexCount, indexStart] = [p.rows[6 * r + 2]!, p.rows[6 * r + 3]!, p.rows[6 * r + 4]!];
    rows[6 * r + 2] = data.length;
    for (let q = 0; 4 * q < vertexCount; q++) {
      const six = p.index.subarray(indexStart + 6 * q, indexStart + 6 * q + 6);
      if (Math.min(...six) !== 4 * q || Math.max(...six) !== 4 * q + 3) throw new Error(`revealFinalFaces: row ${r} quad ${q} does not name vertices ${4 * q} … ${4 * q + 3}`);
      if (caps.has(((r << 16) | q) >>> 0)) continue;
      for (let k = 0; k < 4; k++) {
        const v = vertexStart + 4 * q + k;
        position.push(p.position[4 * v]!, p.position[4 * v + 1]!, p.position[4 * v + 2]!, p.position[4 * v + 3]!);
        data.push(p.data[v]!);
      }
    }
    rows[6 * r + 3] = data.length - rows[6 * r + 2]!;
  }
  return meshFaceCounts({ ...p, position: Uint8Array.from(position), data: Uint32Array.from(data), rows });
}

/** The carver kinds in the window's order (`carve.ts`: worm, ravine, underground worm), with their `CAVE_KIND` tags. */
const CARVER_KINDS: ReadonlyArray<readonly [CarverKind, number]> = [
  ['worm', CAVE_KIND.worm], ['ravine', CAVE_KIND.ravine], ['undergroundWorm', CAVE_KIND.undergroundWorm],
];

/**
 * How far past the window `referenceCarve` looks for sources, in chunks: a path of a source up to R + 2 chunks from the
 * region whose box meets it is carved too, so a path that outgrew the window (`C7.reachOverflow`'s failure) shows here as
 * a voxel the stage did not carve.
 */
const REF_SOURCE_MARGIN = 2;

/**
 * The global carver reference (SP6a spec §2.4, §10.1; `C7.carverReference`): the carver kind (`CAVE_KIND` worm 6, ravine
 * 7, underground worm 8; 0 where no carver carves) of every voxel of the view's box, x ∈ [16·cx0, 16·(cx0 + w)),
 * z ∈ [16·cz0, 16·(cz0 + h)), y ∈ [−64, 320), indexed `((y + 64)·D + (z − z0))·W + (x − x0)` with W = 16·w, D = 16·h,
 * x0 = 16·cx0, z0 = 16·cz0. It shares with the T stage only `carverPath`, the per-voxel test `carveTest` (ruling P21),
 * `densityTopOf`, `wetAt` and `floorYAt`: no path cache, no window and no per-column carve.
 * - The paths: every source (kind, sx, sz) with sx in cx0 − R − 2 … cx0 + w − 1 + R + 2 (likewise sz) whose path's box
 *   meets the box, in one global order, sz then sx then the kind (worm, ravine, underground worm), each path's
 *   ellipsoids in index order. Restricted to one column's window this is the window's order, so a voxel takes the kind
 *   of the first source that carves it, as T's (§3.2 step 4).
 * - The pre-carve solidity, read from the region: a voxel is density-solid when its block is not air (T leaves a
 *   density-air voxel air or water and gives every density-solid voxel it keeps a block) or its tag's kind
 *   (`caveKindOf`; bits 4-7 hold the cave biome, SP6b spec §2.1) is a carver's (6-8: the voxels T carved). Only
 *   density-solid voxels are carved.
 * - σ_w's density top per position: `densityTopOf` over that solidity with `islands.enabled`'s island rule (the carve
 *   step's own top), never the harness's `preCaveTop`, which counts tagged noise air and differs wherever an entrance
 *   breaches the top. wet′ is `wetAt` over the position's column sample (`buildColumnSample`).
 * - σ_b's floorY per position (SP6b spec §5.2): `floorYAt` over the context's `caves.noises.floor` (`noiseFor`), so the
 *   carvers shrink to nothing at y ≤ floorY + 8 here as in T.
 * Reads `cx0`, `cz0`, `w`, `h`, `block` and `tag` only, so a test may pass a synthetic view.
 */
export function referenceCarve(
  view: Pick<RegionView, 'cx0' | 'cz0' | 'w' | 'h' | 'block' | 'tag'>, seed: string, params: Params,
): Uint8Array {
  const { cx0, cz0, w, h } = view;
  const W = 16 * w;
  const D = 16 * h;
  const x0 = 16 * cx0;
  const z0 = 16 * cz0;
  const x1 = x0 + W - 1;
  const z1 = z0 + D - 1;
  const ctx = createGenContext(seedFromInput(seed), params);
  const p = carverParamsOf(params);
  const islands = params.islands.enabled;
  const isCarverTag = (t: number): boolean => t === CAVE_KIND.worm || t === CAVE_KIND.ravine || t === CAVE_KIND.undergroundWorm;
  const densitySolid = (x: number, y: number, z: number): boolean => view.block(x, y, z) !== AIR || isCarverTag(caveKindOf(view.tag(x, y, z)));
  // Per position (z − z0)·W + (x − x0): wet′, the density top and floorY.
  const wet = new Float64Array(W * D);
  const top = new Int16Array(W * D);
  const floor = new Float64Array(W * D);
  const floorNoise = noiseFor(ctx, 'caves.noises.floor');
  const sample = newColumnSample();
  for (let cz = cz0; cz < cz0 + h; cz++) {
    for (let cx = cx0; cx < cx0 + w; cx++) {
      buildColumnSample(ctx, cx, cz, sample);
      for (let lz = 0; lz < 16; lz++) {
        for (let lx = 0; lx < 16; lx++) {
          const x = 16 * cx + lx;
          const z = 16 * cz + lz;
          const q = (z - z0) * W + (x - x0);
          wet[q] = wetAt(sample, x, z);
          top[q] = densityTopOf((y) => densitySolid(x, y, z), islands);
          floor[q] = floorYAt(p, floorNoise, x, z);
        }
      }
    }
  }
  /** 0: not decided; a carver tag: carved by that kind; NOT_SOLID: density air, never carved. */
  const NOT_SOLID = 255;
  const out = new Uint8Array(W * D * 384);
  const R = CARVER_WINDOW_R + REF_SOURCE_MARGIN;
  for (let sz = cz0 - R; sz <= cz0 + h - 1 + R; sz++) {
    for (let sx = cx0 - R; sx <= cx0 + w - 1 + R; sx++) {
      for (const [kind, tag] of CARVER_KINDS) {
        const path = carverPath(ctx.seed, kind, sx, sz, p);
        if (path === null) continue;
        const b = path.box;
        if (b[3]! < x0 - 1 || b[0]! > x1 + 1 || b[5]! < z0 - 1 || b[2]! > z1 + 1 || b[4]! < -64 || b[1]! > 320) continue;
        const ell = path.ell;
        for (let e = 0; e < path.count; e++) {
          const o = 6 * e;
          const ex = ell[o]!, ey = ell[o + 1]!, ez = ell[o + 2]!, rh = ell[o + 3]!, rv = ell[o + 4]!;
          // Every voxel whose centre lies in the ellipsoid's open box, widened by a block (the test decides).
          const xlo = Math.max(x0, Math.floor(ex - rh) - 1), xhi = Math.min(x1, Math.ceil(ex + rh) + 1);
          const zlo = Math.max(z0, Math.floor(ez - rh) - 1), zhi = Math.min(z1, Math.ceil(ez + rh) + 1);
          const ylo = Math.max(-63, Math.floor(ey - rv) - 1), yhi = Math.min(319, Math.ceil(ey + rv) + 1);
          for (let y = ylo; y <= yhi; y++) {
            for (let z = zlo; z <= zhi; z++) {
              for (let x = xlo; x <= xhi; x++) {
                const v = ((y + 64) * D + (z - z0)) * W + (x - x0);
                if (out[v] !== 0) continue;
                const q = (z - z0) * W + (x - x0);
                if (carveTest(p, path, e, x, y, z, wet[q]!, top[q]!, floor[q]!) !== 1) continue;
                out[v] = densitySolid(x, y, z) ? tag : NOT_SOLID;
              }
            }
          }
        }
      }
    }
  }
  for (let v = 0; v < out.length; v++) if (out[v] === NOT_SOLID) out[v] = 0;
  return out;
}

/** The world's y range: sections 0 … 23 span y −64 … 319. */
const RAY_Y_MIN = -64;
const RAY_Y_END = 320;

/**
 * R3's raycast visibility reference (SP6b spec §12.4, D22; master §6.1): from `eye`, one 3D DDA ray (Amanatides-Woo,
 * one axis step at a time, so a ray visits a 6-connected chain of voxels) per cube-map texel centre, 6 × faceRes²
 * directions (face axis ±1, the other two (2i + 1)/faceRes − 1), each out to `maxDist` blocks. A ray stops at the
 * first voxel `opaqueAt` calls opaque (R3 passes connectivity's predicate, PASS opaque with `fullFaces` 63,
 * `src/mesh/greedy.ts:151`, so cutout, partial shapes and water pass); a ray starting in an opaque voxel stops there.
 * Every section a ray enters, the stopping one included, is reported to `onSection(cx, sy, cz)` (sy 0 … 23), once per
 * entry of that ray, so a section seen by several rays is reported several times. Nothing outside y −64 … 319 is
 * reported or asked: a ray there continues (an eye above the world looks down into it) until it leaves that range
 * going away. A ray-sampled set is a lower bound of visibility (the rays are about 0.7° apart at faceRes 128).
 */
export function raycastVisible(
  opaqueAt: (x: number, y: number, z: number) => boolean,
  eye: readonly [number, number, number],
  maxDist: number,
  faceRes: number,
  onSection: (cx: number, sy: number, cz: number) => void,
): void {
  if (!Number.isInteger(faceRes) || faceRes < 1) throw new RangeError(`raycastVisible: faceRes ${faceRes} (a positive integer)`);
  const [ex, ey, ez] = eye;
  const x0 = Math.floor(ex);
  const y0 = Math.floor(ey);
  const z0 = Math.floor(ez);
  for (let face = 0; face < 6; face++) {
    const axis = face >> 1;
    const sign = (face & 1) === 0 ? 1 : -1;
    for (let j = 0; j < faceRes; j++) {
      const v = (2 * j + 1) / faceRes - 1;
      for (let i = 0; i < faceRes; i++) {
        const u = (2 * i + 1) / faceRes - 1;
        let dx = axis === 0 ? sign : u;
        let dy = axis === 1 ? sign : axis === 0 ? u : v;
        let dz = axis === 2 ? sign : v;
        const len = Math.sqrt(dx * dx + dy * dy + dz * dz);
        dx /= len;
        dy /= len;
        dz /= len;
        const stepX = dx > 0 ? 1 : dx < 0 ? -1 : 0;
        const stepY = dy > 0 ? 1 : dy < 0 ? -1 : 0;
        const stepZ = dz > 0 ? 1 : dz < 0 ? -1 : 0;
        const tDeltaX = stepX === 0 ? Infinity : Math.abs(1 / dx);
        const tDeltaY = stepY === 0 ? Infinity : Math.abs(1 / dy);
        const tDeltaZ = stepZ === 0 ? Infinity : Math.abs(1 / dz);
        let x = x0;
        let y = y0;
        let z = z0;
        let tMaxX = stepX > 0 ? (x + 1 - ex) / dx : stepX < 0 ? (x - ex) / dx : Infinity;
        let tMaxY = stepY > 0 ? (y + 1 - ey) / dy : stepY < 0 ? (y - ey) / dy : Infinity;
        let tMaxZ = stepZ > 0 ? (z + 1 - ez) / dz : stepZ < 0 ? (z - ez) / dz : Infinity;
        let lastX = Number.NaN;
        let lastY = Number.NaN;
        let lastZ = Number.NaN;
        for (;;) {
          if (y >= RAY_Y_MIN && y < RAY_Y_END) {
            const cx = x >> 4;
            const sy = (y - RAY_Y_MIN) >> 4;
            const cz = z >> 4;
            if (cx !== lastX || sy !== lastY || cz !== lastZ) {
              onSection(cx, sy, cz);
              lastX = cx;
              lastY = sy;
              lastZ = cz;
            }
            if (opaqueAt(x, y, z)) break;
          } else if ((y >= RAY_Y_END && stepY >= 0) || (y < RAY_Y_MIN && stepY <= 0)) {
            break;
          }
          let t: number;
          if (tMaxX < tMaxY) {
            if (tMaxX < tMaxZ) { t = tMaxX; x += stepX; tMaxX += tDeltaX; } else { t = tMaxZ; z += stepZ; tMaxZ += tDeltaZ; }
          } else if (tMaxY < tMaxZ) {
            t = tMaxY; y += stepY; tMaxY += tDeltaY;
          } else {
            t = tMaxZ; z += stepZ; tMaxZ += tDeltaZ;
          }
          if (t > maxDist) break;
        }
      }
    }
  }
}

/**
 * `referenceSettle`'s key of world voxel (x, y, z) of `view`'s box: `((y + 64)·D + (z − z0))·W + (x − x0)` with
 * W = 16·w, D = 16·h, x0 = 16·cx0, z0 = 16·cz0 (`referenceCarve`'s index).
 */
export function referenceSettleKey(view: Pick<RegionView, 'cx0' | 'cz0' | 'w' | 'h'>, x: number, y: number, z: number): number {
  return ((y + 64) * 16 * view.h + (z - 16 * view.cz0)) * 16 * view.w + (x - 16 * view.cx0);
}

/**
 * `referenceReveal`'s spring column of a chunk of `view`: its index `(cz − cz0)·w + (cx − cx0)` in the view, which
 * ascends with the world key (cz, then cx).
 */
export function referenceRevealColumn(view: Pick<RegionView, 'cx0' | 'cz0' | 'w'>, cx: number, cz: number): number {
  return (cz - view.cz0) * view.w + (cx - view.cx0);
}

/**
 * What `far` answers outside a region, each voxel asked once however many regions read it (SP7f): its proto fluid byte, −1
 * rock. Neighbouring columns' windows share most of the voxels beside them, and each answer is a few noise reads.
 */
const FAR_READS = new WeakMap<SettleFar, Map<number, number>>();

/** The layers from y −64 up to the highest one holding proto fluid in a column of the view: fluid never rises. */
function fluidLayers(view: RegionView): number {
  let top = 0;
  for (let cz = view.cz0; cz < view.cz0 + view.h; cz++) {
    for (let cx = view.cx0; cx < view.cx0 + view.w; cx++) {
      const v = view.store.proto(cx, cz);
      if (v === null) throw new Error(`referenceSettle: column (${cx}, ${cz}) has no proto set`);
      for (let sy = 23; 16 * sy + 16 > top; sy--) {
        const f = v.sectionFluid(sy);
        let i = typeof f === 'number' ? (hasFluid(f) ? 4095 : -1) : 4095;
        if (typeof f !== 'number') while (i >= 0 && !hasFluid(f[i]!)) i--;
        if (i < 0) continue;
        top = Math.max(top, 16 * sy + (i >> 8) + 1);
        break;
      }
    }
  }
  return top;
}

/** A view's protos in arrays, up to the highest layer with fluid, as the rules read them, and the run of the rules over them. */
interface ReferenceRegion {
  readonly view: RegionView;
  readonly W: number;
  readonly D: number;
  /** The layers the arrays hold, from y −64 (`fluidLayers`); above them no fluid is. */
  readonly layers: number;
  readonly x0: number;
  readonly z0: number;
  readonly blocks: Uint16Array;
  readonly fluid: Uint8Array;
  readonly cave: Uint8Array;
  readonly reader: FluidRuleReader;
  readonly index: (x: number, y: number, z: number) => number;
  readonly inside: (x: number, y: number, z: number) => boolean;
  /**
   * Applies the rules of `type` at the voxels of `from`, each at its `value`, and at every voxel an offer lowers, until none
   * is left (`referenceSettle`'s fixed point); `lowered` is told each voxel lowered.
   */
  readonly run: (type: number, value: Uint8Array, from: Iterable<number>, lowered?: (i: number) => void) => void;
}

/** Loads the view's protos (`ReferenceRegion`); with `far`, the voxels outside the region are read from it. */
function referenceRegion(view: RegionView, far: SettleFar | null): ReferenceRegion {
  const W = 16 * view.w;
  const D = 16 * view.h;
  const x0 = 16 * view.cx0;
  const z0 = 16 * view.cz0;
  const layer = W * D;
  const layers = fluidLayers(view);
  const n = layer * layers;
  const blocks = new Uint16Array(n);
  const fluid = new Uint8Array(n);
  const cave = new Uint8Array(n);
  for (let cz = view.cz0; cz < view.cz0 + view.h; cz++) {
    for (let cx = view.cx0; cx < view.cx0 + view.w; cx++) {
      const v = view.store.proto(cx, cz)!;
      const bx = 16 * (cx - view.cx0);
      const bz = 16 * (cz - view.cz0);
      for (let sy = 0; 16 * sy < layers; sy++) {
        const channels = [[v.sectionBlocks(sy), blocks], [v.sectionFluid(sy), fluid], [v.sectionCave(sy), cave]] as const;
        for (const [src, dst] of channels) {
          // The arrays start at 0.
          if (src === 0) continue;
          for (let ly = 0; ly < Math.min(16, layers - 16 * sy); ly++) {
            for (let lz = 0; lz < 16; lz++) {
              const at = ((16 * sy + ly) * D + bz + lz) * W + bx;
              if (typeof src === 'number') dst.fill(src, at, at + 16);
              else for (let lx = 0; lx < 16; lx++) dst[at + lx] = src[(ly * 16 + lz) * 16 + lx]!;
            }
          }
        }
      }
    }
  }
  const index = (x: number, y: number, z: number): number => ((y + 64) * D + (z - z0)) * W + (x - x0);
  const inside = (x: number, y: number, z: number): boolean => x >= x0 && x < x0 + W && z >= z0 && z < z0 + D && y >= -64 && y < layers - 64;
  const beyond = far === null ? null : FAR_READS.get(far) ?? new Map<number, number>();
  if (far !== null) FAR_READS.set(far, beyond!);
  const farAt = (x: number, y: number, z: number): number => {
    if (far === null || y < -64 || y >= 320) return -1;
    const k = ((y + 64) * 2 ** 21 + z + 2 ** 20) * 2 ** 21 + x + 2 ** 20;
    let v = beyond!.get(k);
    if (v === undefined) {
      v = far.solid(x, y, z) ? -1 : far.fluid(x, y, z);
      beyond!.set(k, v);
    }
    return v;
  };
  const reader: FluidRuleReader = {
    passable: (x, y, z) => (inside(x, y, z) ? isPassable(blocks[index(x, y, z)]!) : farAt(x, y, z) >= 0),
    protoFluid: (x, y, z) => (inside(x, y, z) ? (reader.passable(x, y, z) ? fluid[index(x, y, z)]! : NO_FLUID) : Math.max(NO_FLUID, farAt(x, y, z))),
    nibble: (x, y, z) => (inside(x, y, z) && reader.passable(x, y, z) ? caveBiomeOf(cave[index(x, y, z)]!) : 0),
  };
  const out = new Int32Array(9 * OFFER_STRIDE);
  /** The voxels in a list of `due`. */
  const waiting = new Uint8Array(n);
  const run: ReferenceRegion['run'] = (type, value, from, lowered) => {
    /** By layer: the voxels to apply the rules at. */
    const due: number[][] = Array.from({ length: layers }, () => []);
    const add = (i: number): void => {
      if (waiting[i] !== 0) return;
      waiting[i] = 1;
      due[Math.floor(i / layer)]!.push(i);
    };
    for (const i of from) add(i);
    // No offer rises, so a layer whose list has run out gains nothing from those below it: one pass down is all.
    for (let l = layers - 1; l >= 0; l--) {
      const list = due[l]!;
      for (let h = 0; h < list.length; h++) {
        const i = list[h]!;
        waiting[i] = 0;
        const x = x0 + (i % W);
        const z = z0 + (Math.floor(i / W) % D);
        const y = l - 64;
        const count = ruleOffers(type, reader, x, y, z, value[i]!, out);
        for (let o = 0; o < OFFER_STRIDE * count; o += OFFER_STRIDE) {
          const tx = x + out[o]!;
          const ty = y + out[o + 1]!;
          const tz = z + out[o + 2]!;
          if (far !== null && !inside(tx, ty, tz)) continue;
          if (!inside(tx, ty, tz)) throw new Error(`referenceSettle: an offer outside the region at (${tx}, ${ty}, ${tz})`);
          const t = index(tx, ty, tz);
          if (out[o + 3]! >= value[t]!) continue;
          value[t] = out[o + 3]!;
          add(t);
          lowered?.(t);
        }
      }
      due[l] = [];
    }
  };
  return { view, W, D, layers, x0, z0, blocks, fluid, cave, reader, index, inside, run };
}

/**
 * `referenceSettle`'s two fixed points over the view's region (`referenceSettle`'s doc states them), held up
 * to the highest layer with proto fluid (`fluidLayers`: the rules read no layer above the voxel they apply to); with
 * `springs`, each type in two phases with the replay between them (`referenceReveal`'s doc); with `withheld`, the proto
 * sources it names stand and are never applied; with `far`, the voxels outside the region are read from it
 * (`referenceSettle`'s doc).
 */
function referenceFixedPoints(
  view: RegionView, springs: SpringList | null, withheld: ((key: number) => boolean) | null = null, far: SettleFar | null = null,
  region: ReferenceRegion = referenceRegion(view, far),
): ReferenceFixedPoints {
  const { W, D, layers, x0, z0, blocks, fluid, cave, reader, index, inside, run } = region;
  const layer = W * D;
  const n = layer * layers;
  const out = new Int32Array(9 * OFFER_STRIDE);
  // The springs' voxels (two phases): withheld in phase 1, each its spring column's round 0 in the replay.
  const springColumn = new Map<number, number>();
  if (springs !== null) {
    for (let s = 0; s < springs.n; s++) {
      const k = springs.pos[s]!;
      if (k < 0 || k >= layer * 384) throw new RangeError(`referenceSettle: spring ${s}'s key ${k} lies outside the view`);
      // One above every fluid holds none: it gives nothing.
      if (k >= n) continue;
      springColumn.set(k, referenceRevealColumn(view, view.cx0 + ((k % W) >> 4), view.cz0 + ((Math.floor(k / W) % D) >> 4)));
    }
  }
  /** Bit 1 water, bit 2 lava: the voxels holding the type after its phase 1 (two phases only). */
  const standing = springs === null ? null : new Uint8Array(n);
  let replayMs = 0;
  /**
   * Whether a reveal entry at voxel key `t` may name spring column `c` at arrival `round` (SP7f spec §6.4): `c` lies in the
   * 3 × 3 of t's column and of every column whose mesh reads t (the next one where t lies on the border), and an entry's
   * 10 bits hold the round.
   */
  const names = (c: number, t: number, round: number): boolean => {
    if (round > 1023) return false;
    const x = t % W;
    const z = Math.floor(t / W) % D;
    const near = (spring: number, v: number): boolean => Math.abs(spring - ((v - 1) >> 4)) <= 1 && Math.abs(spring - ((v + 1) >> 4)) <= 1;
    return near(c % view.w, x) && near(Math.floor(c / view.w), z);
  };
  /**
   * One type's replay (two phases only), between its phase 1 (`value` holds the standing world) and its phase 2: per
   * spring column of the type in world-key order, synchronous double-buffered rounds of `ruleOffers` from its springs
   * as sources in round 0, each round applying the rules once to the voxels that improved in the round before, at the
   * value they held at the round's start; an offer is accepted when it is below the phase-1 value and the column's own
   * value so far (the settle's acceptance, each spring column alone, §3.2). A withheld spring's source is its column's
   * round 0, not a standing state (phase 1 never applies it), so it does not refuse another column's offer. Per voxel
   * the least round over the columns, ties to the lower world key (columns run ascending, a later one replaces only a
   * strictly earlier round), and the columns reaching it, ascending. A column `names` refuses at a voxel counts for none of
   * the three there; a voxel only such columns reach is `unnamed`.
   */
  const replay = (type: number, value: Uint8Array): ReferenceReplay => {
    const hops = new Map<number, number>();
    const columns = new Map<number, number>();
    const reach = new Map<number, number[]>();
    const unnamed = new Set<number>();
    const byColumn = new Map<number, number[]>();
    for (const [k, c] of springColumn) {
      if (fluidType(fluid[k]!) !== type) continue;
      const list = byColumn.get(c);
      if (list === undefined) byColumn.set(c, [k]);
      else list.push(k);
    }
    for (const c of [...byColumn.keys()].sort((a, b) => a - b)) {
      const own = new Map<number, number>();
      const first = new Map<number, number>();
      let front = byColumn.get(c)!;
      for (const k of front) {
        own.set(k, FLUID_VALUE_SOURCE);
        first.set(k, 0);
      }
      for (let r = 0; front.length > 0; r++) {
        const snap = front.map((k) => own.get(k)!);
        const next = new Set<number>();
        for (let f = 0; f < front.length; f++) {
          const i = front[f]!;
          const x = x0 + (i % W);
          const z = z0 + (Math.floor(i / W) % D);
          const y = Math.floor(i / layer) - 64;
          const count = ruleOffers(type, reader, x, y, z, snap[f]!, out);
          for (let o = 0; o < OFFER_STRIDE * count; o += OFFER_STRIDE) {
            const tx = x + out[o]!;
            const ty = y + out[o + 1]!;
            const tz = z + out[o + 2]!;
            if (far !== null && !inside(tx, ty, tz)) continue;
            if (!inside(tx, ty, tz)) throw new Error(`referenceReveal: an offer outside the region at (${tx}, ${ty}, ${tz})`);
            const t = index(tx, ty, tz);
            const v = out[o + 3]!;
            if (v >= (own.get(t) ?? FLUID_VALUE_DRY) || (!springColumn.has(t) && v >= value[t]!)) continue;
            own.set(t, v);
            if (!first.has(t)) first.set(t, r + 1);
            next.add(t);
          }
        }
        front = [...next];
      }
      for (const [t, round] of first) {
        if (!names(c, t, round)) {
          unnamed.add(t);
          continue;
        }
        const h = hops.get(t);
        if (h === undefined || round < h) {
          hops.set(t, round);
          columns.set(t, c);
        }
        const list = reach.get(t);
        if (list === undefined) reach.set(t, [c]);
        else list.push(c);
      }
    }
    for (const t of hops.keys()) unnamed.delete(t);
    return { hops, columns, reach, unnamed };
  };
  /**
   * Whether a source of `type` at voxel i can lower anything: every offer goes to the voxel below or to one beside, and fluid
   * enters neither rock nor what lies outside, and lowers no other source. With `far`, one on the region's edge always is
   * applied: what stands beside it lies outside, for the rule to ask.
   */
  const canGive = (type: number, i: number): boolean => {
    const x = i % W;
    const z = Math.floor(i / W) % D;
    if (far !== null && (x === 0 || x === W - 1 || z === 0 || z === D - 1)) return true;
    const takes = (j: number): boolean => isPassable(blocks[j]!) && fluidType(fluid[j]!) !== type;
    return (i >= layer && takes(i - layer)) || (x > 0 && takes(i - 1)) || (x < W - 1 && takes(i + 1)) || (z > 0 && takes(i - W)) || (z < D - 1 && takes(i + W));
  };
  /**
   * Per type: each voxel's value (dry where the type never came); with springs, phase 1 (the springs as sources, never
   * applied), the standing bit, the replay, then phase 2 (the springs applied).
   */
  const settled = (type: number): ReferenceTypeResult => {
    /** The type's standing bit (two phases only). */
    const bit = type === FLUID_WATER ? 1 : 2;
    const value = new Uint8Array(n).fill(FLUID_VALUE_DRY);
    const from: number[] = [];
    for (let i = 0; i < n; i++) {
      // The reader's proto: fluid where the block is not passable is none.
      if (fluid[i] === NO_FLUID || fluidType(fluid[i]!) !== type || !isPassable(blocks[i]!)) continue;
      value[i] = FLUID_VALUE_SOURCE;
      // A proto fluid voxel (a withheld spring's too) holds its type after phase 1.
      if (standing !== null) standing[i] = standing[i]! | bit;
      // A spring (phase 1) or a `withheld` source (both phases) stands and is never applied here.
      if (springColumn.has(i) || (withheld !== null && withheld(i))) continue;
      if (canGive(type, i)) from.push(i);
    }
    if (standing === null) {
      run(type, value, from);
      return { value, replay: null };
    }
    run(type, value, from, (i) => { standing[i] = standing[i]! | bit; });
    const t0 = performance.now();
    const rep = replay(type, value);
    replayMs += performance.now() - t0;
    run(type, value, [...springColumn.keys()].filter((k) => fluidType(fluid[k]!) === type));
    return { value, replay: rep };
  };
  const water = settled(FLUID_WATER);
  const lava = settled(FLUID_LAVA);
  return { view, W, D, layers, x0, z0, fluid, cave, water, lava, springs, standing, replayMs };
}

/** A type's replay over the region, keyed `referenceSettleKey` (`referenceReveal`'s fields, before the box and phase 2). */
interface ReferenceReplay {
  readonly hops: Map<number, number>;
  readonly columns: Map<number, number>;
  readonly reach: Map<number, number[]>;
  /** The voxels reached only by columns no entry may name there. */
  readonly unnamed: Set<number>;
}

/**
 * A type's settled `value` per voxel of the region (dry where it never came), and its replay (two phases only, else
 * null).
 */
interface ReferenceTypeResult {
  readonly value: Uint8Array;
  readonly replay: ReferenceReplay | null;
}

/**
 * `referenceSettle`'s fixed points over a view: the region's proto fluid and cave bytes, and each type's result; with
 * springs (two phases), those springs, the standing bits (bit 1 water, bit 2 lava: the type held after its phase 1)
 * and the replays' milliseconds.
 */
interface ReferenceFixedPoints {
  readonly view: RegionView;
  readonly W: number;
  readonly D: number;
  /** The layers the arrays hold, from y −64 (`fluidLayers`); above them no fluid is. */
  readonly layers: number;
  readonly x0: number;
  readonly z0: number;
  readonly fluid: Uint8Array;
  readonly cave: Uint8Array;
  readonly water: ReferenceTypeResult;
  readonly lava: ReferenceTypeResult;
  readonly springs: SpringList | null;
  readonly standing: Uint8Array | null;
  readonly replayMs: number;
}

/**
 * The fixed points of the last `referenceSettle` call, kept for `referenceReveal` (which reads them and keeps the slot)
 * and `referenceSettleOrigins` (which takes them and clears the slot) on the same view object, so a region worker that
 * asks all three settles each region once (SP7b rulings P11); the view's store must not change between the calls.
 */
let lastFixedPoints: ReferenceFixedPoints | null = null;

/**
 * The global settle reference (SP7a spec §4.1, §13.4, D30; `DT1.settleReference`): the settled byte of every voxel of
 * `box` (x0 ≤ x < x1, z0 ≤ z < z1, every y) whose byte differs from its proto byte, keyed `referenceSettleKey`. Slow
 * and plain, SP6a's `referenceCarve` pattern:
 * - **Reads.** The proto of every column of `view` (the store's proto set: blocks, fluid and cave bytes; D's final set
 *   may already hold the settle), loaded whole into arrays; `isPassable` over the block state, the proto fluid byte
 *   and the cave nibble (`caveBiomeOf`) as a `FluidRuleReader`, which reads `block` (passable false, fluid NO_FLUID,
 *   nibble 0) outside the region and wherever the voxel is not passable (rulings R7). No other window.
 * - **The rules** are `ruleOffers`, the one copy the settle calls.
 * - **The fixed point.** Water, then lava, each alone (§4.1's two fixed points): per voxel its least value code; every
 *   voxel holding the type's proto fluid starts as a source (§4.2), every other dry. At a voxel, `ruleOffers` once at its
 *   value, and an offer below the target's value lowers it. The rules read only the proto and the voxel's own value, so a
 *   voxel whose value did not change since its last application would offer exactly what it offered then: the rules are
 *   applied again only at a voxel just lowered, layer by layer from the top, each until its list runs out (no offer rises).
 *   The first list is the type's proto fluid, but for the sources with nothing round them that an offer could lower
 *   (`canGive`). No limit to a run (SP7f spec §6.1).
 * - **The bytes.** A voxel both types reached takes lava's byte with bit 6 set (a contact); else its type's `packFluid`
 *   (falling for the falling code, level 0 for a source, k for flowing 1 + k), never with bit 6.
 * - **Two phases** (SP7b spec §13.1, D17, D23; with `springs`, each `pos` keyed on this view, `water.ts`'
 *   `springsOfRegion`): per type, phase 1 is the fixed point with the springs' voxels as sources never applied
 *   (the standing world), then `referenceReveal`'s replay from it, then phase 2 applies the rules at the springs and runs
 *   on to convergence. The least fixed point does not depend on order, so the bytes are the one phase's (null).
 * - **Withheld sources** (SP7c spec §2.3, §12.1; Task 23: the permanent-only settle of `permanenceMismatch`'s
 *   reference): each proto fluid voxel whose key (`referenceSettleKey(view, …)`) `withheld` names stands as a
 *   source and is never applied, as phase 1 withholds the springs, with no phase 2 for it; null (the default) withholds
 *   nothing, so every other caller's bytes are unchanged.
 * - **What lies outside** (SP7f spec §6.3; with `far`): the voxels outside the region are read from it, always (no three
 *   steps as the settle's: its equality with D is the proof of the first two), and an offer out there is dropped, so no run
 *   leaves the region; null (the default) reads `block` there.
 * The fixed points are kept for a following `referenceReveal` and `referenceSettleOrigins` on the same view
 * (`lastFixedPoints`); a call with `withheld` leaves the slot as it was (its fixed points are not the settle's).
 */
export function referenceSettle(
  view: RegionView, box: { x0: number; z0: number; x1: number; z1: number }, springs: SpringList | null = null,
  withheld: ((key: number) => boolean) | null = null, far: SettleFar | null = null,
): Map<number, number> {
  const f = referenceFixedPoints(view, springs, withheld, far);
  if (withheld === null) lastFixedPoints = f;
  return settledBytes(f, f.fluid, box);
}

/** The byte of a voxel whose value of `type` is `value`; `contact`: bit 6. */
function settledByte(type: number, value: number, contact: boolean): number {
  return value === FLUID_VALUE_FALLING ? packFluid(type, 0, true, contact) : packFluid(type, value === FLUID_VALUE_SOURCE ? 0 : value - 1, false, contact);
}

/** The bytes the two fixed points give the voxels of `box` (§4.1's merge), where they are not `fluid`'s, by key. */
function settledBytes(
  f: Pick<ReferenceFixedPoints, 'W' | 'D' | 'layers' | 'x0' | 'z0' | 'water' | 'lava'>, fluid: Uint8Array,
  box: { x0: number; z0: number; x1: number; z1: number },
): Map<number, number> {
  const { W, D, layers, x0, z0, water, lava } = f;
  const result = new Map<number, number>();
  for (let y = -64; y < layers - 64; y++) {
    for (let z = Math.max(box.z0, z0); z < Math.min(box.z1, z0 + D); z++) {
      for (let x = Math.max(box.x0, x0); x < Math.min(box.x1, x0 + W); x++) {
        const i = ((y + 64) * D + (z - z0)) * W + (x - x0);
        const vw = water.value[i]!;
        const vl = lava.value[i]!;
        let byte: number;
        if (vl < FLUID_VALUE_DRY) byte = settledByte(FLUID_LAVA, vl, vw < FLUID_VALUE_DRY);
        else if (vw < FLUID_VALUE_DRY) byte = settledByte(FLUID_WATER, vw, false);
        else continue;
        if (byte !== fluid[i]) result.set(i, byte);
      }
    }
  }
  return result;
}

/**
 * The settled byte of each voxel of column (cx, cz) (world x, y, z) by the slow reference over the window D settles it
 * from (SP7f): `referenceSettle` over the (2·`radius` + 1)² columns round it, each with its proto set in the view's
 * store, outside which the voxels are `far`'s (SP7f spec §6.3; D's are `settleFarOf`'s) or, with null, all `block` (the
 * run without that rule); a voxel the settle leaves holds its proto byte (the proto set's, since the view reads a
 * decorated column's final one). The reader throws outside the column. The last `referenceSettle`'s fixed points stay in
 * their slot, so a call may come between it and `referenceReveal` or `referenceSettleOrigins`.
 */
export function windowedReference(
  view: RegionView, cx: number, cz: number, radius = HARNESS_SETTLE_RADIUS, far: SettleFar | null = null,
): (x: number, y: number, z: number) => number {
  const cut: RegionView = { ...view, cx0: cx - radius, cz0: cz - radius, w: 2 * radius + 1, h: 2 * radius + 1 };
  const kept = lastFixedPoints;
  let settled: Map<number, number>;
  try {
    settled = referenceSettle(cut, { x0: 16 * cx, z0: 16 * cz, x1: 16 * cx + 16, z1: 16 * cz + 16 }, null, null, far);
  } finally {
    lastFixedPoints = kept;
  }
  const proto = view.store.proto(cx, cz)!;
  return (x, y, z) => {
    if (x >> 4 !== cx || z >> 4 !== cz) throw new RangeError(`windowedReference: (${x}, ${y}, ${z}) outside column (${cx}, ${cz})`);
    return settled.get(referenceSettleKey(cut, x, y, z)) ?? proto.fluid(x & 15, y, z & 15);
  };
}

/**
 * `view` with the rocks of `rocks` (`referenceSettleKey(view, …)` → state) laid in its protos: `store.proto` answers the
 * rock's state and no fluid at their voxels, by voxel and by section, and the store's own proto everywhere else. Every
 * other reader of the store, and the view's own (`block`, `fluid`), are the ones they were. The sections with a rock are
 * copied at the first read of their column.
 */
export function rockedView(view: RegionView, rocks: ReadonlyMap<number, number>): RegionView {
  const W = 16 * view.w;
  const D = 16 * view.h;
  /** Per column of the view: the voxel index `((y + 64)·16 + lz)·16 + lx` → state of its rocks. */
  const byColumn = new Map<number, Map<number, number>>();
  for (const [k, state] of rocks) {
    const x = k % W;
    const z = Math.floor(k / W) % D;
    const c = (z >> 4) * view.w + (x >> 4);
    let own = byColumn.get(c);
    if (own === undefined) byColumn.set(c, own = new Map());
    own.set((Math.floor(k / (W * D)) * 16 + (z & 15)) * 16 + (x & 15), state);
  }
  const laid = new Map<number, ColumnView>();
  const lay = (base: ColumnView, own: ReadonlyMap<number, number>): ColumnView => {
    const blocks = new Map<number, Uint16Array>();
    const fluids = new Map<number, Uint8Array>();
    for (const [i, state] of own) {
      const sy = i >> 12;
      if (!blocks.has(sy)) {
        const b = base.sectionBlocks(sy);
        const f = base.sectionFluid(sy);
        blocks.set(sy, typeof b === 'number' ? new Uint16Array(4096).fill(b) : b.slice());
        fluids.set(sy, typeof f === 'number' ? new Uint8Array(4096).fill(f) : f.slice());
      }
      blocks.get(sy)![i & 4095] = state;
      fluids.get(sy)![i & 4095] = NO_FLUID;
    }
    const column = Object.create(base) as { -readonly [K in keyof ColumnView]: ColumnView[K] };
    const indexOf = (lx: number, y: number, lz: number): number => ((y + 64) * 16 + lz) * 16 + lx;
    column.block = (lx, y, lz) => own.get(indexOf(lx, y, lz)) ?? base.block(lx, y, lz);
    column.fluid = (lx, y, lz) => (own.has(indexOf(lx, y, lz)) ? NO_FLUID : base.fluid(lx, y, lz));
    column.sectionBlocks = (sy) => blocks.get(sy) ?? base.sectionBlocks(sy);
    column.sectionFluid = (sy) => fluids.get(sy) ?? base.sectionFluid(sy);
    return column;
  };
  const store = Object.create(view.store) as { -readonly [K in keyof VoxelStore]: VoxelStore[K] };
  store.proto = (cx, cz) => {
    const base = view.store.proto(cx, cz);
    if (base === null || cx < view.cx0 || cx >= view.cx0 + view.w || cz < view.cz0 || cz >= view.cz0 + view.h) return base;
    const c = (cz - view.cz0) * view.w + (cx - view.cx0);
    const own = byColumn.get(c);
    if (own === undefined) return base;
    let column = laid.get(c);
    if (column === undefined) laid.set(c, column = lay(base, own));
    return column;
  };
  return { ...view, store };
}

/** `referenceDecorate`'s result, keyed `referenceSettleKey(view, …)`: only the voxels of the box that differ from the proto. */
export interface ReferenceDecorated {
  /** The final fluid byte: 0 at a rock whose voxel held fluid. */
  readonly bytes: Map<number, number>;
  /** The final block. */
  readonly blocks: Map<number, number>;
}

/**
 * The contact rule (SP8b1 spec §4.8's table) at every voxel of a W × D region, every one decided on the same fluids: `lava`
 * and `water` hold a value code by voxel (`((y + 64)·D + z)·W + x`, from y −64 up to the highest layer with fluid), dry
 * where the type is not; a voxel both hold is lava. What lies outside is dry.
 * - a lava source with water beside or above it: obsidian;
 * - other lava with water beside or above it: cobblestone;
 * - water right below lava that does not turn itself: stone.
 */
function referenceContacts(lava: Uint8Array, water: Uint8Array, W: number, D: number): Map<number, number> {
  const n = lava.length;
  const wet = (i: number): boolean => water[i]! < FLUID_VALUE_DRY && lava[i]! === FLUID_VALUE_DRY;
  const rocks = new Map<number, number>();
  // Each row of the table has lava in it: the voxel that turns, or the one right above it.
  for (let i = 0; i < n; i++) {
    if (lava[i] === FLUID_VALUE_DRY) continue;
    const x = i % W;
    const z = Math.floor(i / W) % D;
    const up = i + W * D;
    const down = i - W * D;
    if ((up < n && wet(up)) || (x > 0 && wet(i - 1)) || (x < W - 1 && wet(i + 1)) || (z > 0 && wet(i - W)) || (z < D - 1 && wet(i + W))) {
      rocks.set(i, lava[i] === FLUID_VALUE_SOURCE ? OBSIDIAN : COBBLESTONE);
    } else if (down >= 0 && wet(down)) rocks.set(down, STONE);
  }
  return rocks;
}

/** How far beside its voxel a rule reads at most, one block to spare (`refsSettle.test.ts` records the reads). */
export const RULE_REACH = 5;

/**
 * Brings a fixed point of `type` over `region` to the one with the rock at `laid` too, which `region` already holds: the
 * values that may hang from what the rock changes go, the rest stands, and the rules run on.
 * - A rule reads its own layer and the one below, within `RULE_REACH` blocks: the holders whose rules can read a new rock are
 *   `readers`, and every other voxel offers what it offered.
 * - An offer goes below or beside. So whatever ran through a reader or a rock is found from them by steps below and beside
 *   over voxels that hold the type. All of those go dry, but for the protos' sources, which hang from nothing.
 * - A value that stays was therefore reached from a source through voxels that offer what they offered: it holds in the new
 *   world too, and none is too full. The rules then run at the readers and at each holder above or beside a voxel that went;
 *   no other voxel has an offer that is not met. Where nothing is left to lower is the least fixed point, whatever the order.
 */
function settleOn(region: ReferenceRegion, type: number, value: Uint8Array, laid: Iterable<number>): void {
  const { W, D, layers, fluid } = region;
  const layer = W * D;
  /** The voxels beside voxel i, and the one `rise` layers from it. */
  const around = (i: number, rise: 1 | -1): number[] => {
    const x = i % W;
    const z = Math.floor(i / W) % D;
    const l = Math.floor(i / layer) + rise;
    return [...(l >= 0 && l < layers ? [i + rise * layer] : []), ...(x > 0 ? [i - 1] : []), ...(x < W - 1 ? [i + 1] : []),
      ...(z > 0 ? [i - W] : []), ...(z < D - 1 ? [i + W] : [])];
  };
  const readers = new Set<number>();
  const gone: number[] = [];
  for (const k of laid) {
    if (value[k]! < FLUID_VALUE_DRY) gone.push(k);
    value[k] = FLUID_VALUE_DRY;
    const x = k % W;
    const z = Math.floor(k / W) % D;
    const l = Math.floor(k / layer);
    for (let rl = l; rl <= Math.min(l + 1, layers - 1); rl++) {
      for (let rz = Math.max(0, z - RULE_REACH); rz <= Math.min(D - 1, z + RULE_REACH); rz++) {
        for (let rx = Math.max(0, x - RULE_REACH); rx <= Math.min(W - 1, x + RULE_REACH); rx++) {
          const i = (rl * D + rz) * W + rx;
          if (value[i]! < FLUID_VALUE_DRY) readers.add(i);
        }
      }
    }
  }
  const spread = [...gone, ...readers];
  for (let h = 0; h < spread.length; h++) {
    for (const t of around(spread[h]!, -1)) {
      if (value[t]! === FLUID_VALUE_DRY || fluidType(fluid[t]!) === type) continue;
      value[t] = FLUID_VALUE_DRY;
      gone.push(t);
      spread.push(t);
    }
  }
  const from = new Set(readers);
  for (const k of gone) for (const i of around(k, 1)) from.add(i);
  region.run(type, value, [...from].filter((i) => value[i]! < FLUID_VALUE_DRY));
}

/**
 * Lays the ice of `box` over `out` (SP8b1 spec §4.4), after the settle and the contacts. `laid` is the view with the contact
 * rocks in its protos. In each position the first voxel from the top that is not dry air freezes when:
 * - it is source water in air now, and in T's output;
 * - no dry voxel that fluid can enter lies below it or beside it in `laid` (outside the region, in `far`; closed without);
 * - its temperature, the column sample's T less the lapse with height, is under the snow line, and from 0.024 below that line
 *   up it still is once the wobble of the patch noise and the position's hash is added.
 */
function referenceIce(
  laid: RegionView, box: { x0: number; z0: number; x1: number; z1: number }, out: ReferenceDecorated, far: SettleFar | null, ctx: GenContext,
): void {
  const { snowline, lapse, lapseBase } = ctx.params.surface;
  const patchNoise = ctx.noise.get('surface.noises.patch')!;
  const hashSeed = deriveSeed(ctx.seed, 'freeze');
  const inRegion = (x: number, z: number): boolean =>
    x >= 16 * laid.cx0 && x < 16 * (laid.cx0 + laid.w) && z >= 16 * laid.cz0 && z < 16 * (laid.cz0 + laid.h);
  const protoAt = (x: number, z: number): ColumnView => laid.store.proto(x >> 4, z >> 4)!;
  const open = (x: number, y: number, z: number): boolean => {
    if (y < -64) return false;
    if (!inRegion(x, z)) return far !== null && !far.solid(x, y, z) && far.fluid(x, y, z) === NO_FLUID;
    return isPassable(protoAt(x, z).block(x & 15, y, z & 15)) && protoAt(x, z).fluid(x & 15, y, z & 15) === NO_FLUID;
  };
  const samples = new Map<string, ReturnType<typeof newColumnSample>>();
  const temperatureAt = (x: number, z: number): number => {
    const key = `${x >> 4},${z >> 4}`;
    if (!samples.has(key)) samples.set(key, buildColumnSample(ctx, x >> 4, z >> 4, newColumnSample()));
    return readField(samples.get(key)!, 'T', x, z);
  };
  for (let z = box.z0; z < box.z1; z++) {
    for (let x = box.x0; x < box.x1; x++) {
      if (!inRegion(x, z)) continue;
      const proto = protoAt(x, z);
      const blockNow = (y: number): number => proto.block(x & 15, y, z & 15);
      const fluidNow = (y: number): number => out.bytes.get(referenceSettleKey(laid, x, y, z)) ?? proto.fluid(x & 15, y, z & 15);
      let y = 319;
      while (y >= -64 && blockNow(y) === AIR && fluidNow(y) === NO_FLUID) y--;
      if (y < -64 || blockNow(y) !== AIR || fluidNow(y) !== WATER_SOURCE || proto.fluid(x & 15, y, z & 15) !== WATER_SOURCE) continue;
      if (open(x, y - 1, z) || open(x - 1, y, z) || open(x + 1, y, z) || open(x, y, z - 1) || open(x, y, z + 1)) continue;
      let t = temperatureAt(x, z) - (y > lapseBase ? lapse * (y - lapseBase) : 0);
      if (t >= snowline - 0.024) {
        const wobble = 0.6 * patchNoise.z2(x, z) + 0.8 + 0.3 * (hash2(hashSeed, x, z) / 4294967296 - 0.5);
        if (t < snowline && wobble > 0) t += 0.012 * wobble;
      }
      if (t >= snowline) continue;
      const k = referenceSettleKey(laid, x, y, z);
      out.blocks.set(k, ICE);
      out.bytes.set(k, NO_FLUID);
    }
  }
}

/**
 * What D makes of the fluids of `box` (SP8b1 spec §4.4, §4.8, §6), slow and plain: the settle in rounds over the whole
 * view, not the box alone, since a rock far off can cut a flow that reaches it.
 * - **Round 0:** `referenceContacts` over the protos alone; those rocks are laid before anything runs.
 * - **Each round:** the fixed points with the rocks solid, then `referenceContacts` over every voxel. The new rocks are laid
 *   and the next round runs; a round that finds none is the last. A rock is never taken out, so it ends. The first round
 *   settles from nothing, as `referenceSettle`; each later one keeps what stands of the last (`settleOn`'s doc says why the
 *   result is the same as from nothing).
 * `springs` and `far` are `referenceSettle`'s. Contacts read what lies outside the view as dry, `far` or not: fluid that
 * stands out there turns nothing (§4.8 step 4). With `ctx`, which holds the temperature, the ice comes last
 * (`referenceIce`); null, for a view made by hand, lays none. It has no default, so that no caller forgets the ice.
 * The slot `referenceReveal` and `referenceSettleOrigins` read holds `view`'s fixed points when no rock was laid, else none: a
 * reader settles `rockedView(view, blocks)` itself.
 */
export function referenceDecorate(
  view: RegionView, box: { x0: number; z0: number; x1: number; z1: number }, springs: SpringList | null,
  far: SettleFar | null, ctx: GenContext | null,
): ReferenceDecorated {
  const region = referenceRegion(view, far);
  const { W, D, blocks, fluid } = region;
  /** The protos' fluid: `region`'s loses it where rock is laid. */
  const proto = fluid.slice();
  const rocks = new Map<number, number>();
  const lay = (more: ReadonlyMap<number, number>): void => {
    for (const [k, state] of more) {
      rocks.set(k, state);
      blocks[k] = state;
      fluid[k] = NO_FLUID;
    }
  };
  // The value codes of the protos alone: T lays no fluid but sources.
  const lavaStands = new Uint8Array(proto.length).fill(FLUID_VALUE_DRY);
  const waterStands = lavaStands.slice();
  for (let i = 0; i < proto.length; i++) {
    if (proto[i] !== NO_FLUID) (fluidType(proto[i]!) === FLUID_LAVA ? lavaStands : waterStands)[i] = FLUID_VALUE_SOURCE;
  }
  lay(referenceContacts(lavaStands, waterStands, W, D));
  const points = referenceFixedPoints(view, null, null, far, region);
  const [water, lava] = [points.water.value, points.lava.value];
  for (;;) {
    const more = referenceContacts(lava, water, W, D);
    if (more.size === 0) break;
    lay(more);
    settleOn(region, FLUID_WATER, water, more.keys());
    settleOn(region, FLUID_LAVA, lava, more.keys());
  }
  // The slot's fixed points are of the view without rock; with springs they are the two-phase ones.
  lastFixedPoints = rocks.size === 0 ? points : null;
  if (rocks.size === 0 && springs !== null) referenceSettle(view, box, springs, null, far);
  const inBox = (k: number): boolean => {
    const x = region.x0 + (k % W);
    const z = region.z0 + (Math.floor(k / W) % D);
    return x >= box.x0 && x < box.x1 && z >= box.z0 && z < box.z1;
  };
  const bytes = settledBytes(points, proto, box);
  for (const k of rocks.keys()) if (inBox(k) && hasFluid(proto[k]!)) bytes.set(k, NO_FLUID);
  const decorated: ReferenceDecorated = { bytes, blocks: new Map([...rocks].filter(([k]) => inBox(k))) };
  if (ctx !== null) referenceIce(rocks.size === 0 ? view : rockedView(view, rocks), box, decorated, far, ctx);
  return decorated;
}

/**
 * The final `(block << 8) | fluid` of each voxel of column (cx, cz) (world x, y, z) by `referenceDecorate` over the window D
 * decorates it from: the (2·`radius` + 1)² columns round it, each with its proto set in the view's store, `far` answering
 * outside, as `windowedReference` settles them. The reader throws outside the column. The last `referenceSettle`'s fixed
 * points stay in their slot.
 */
export function windowedDecorate(
  view: RegionView, cx: number, cz: number, radius: number, far: SettleFar | null, ctx: GenContext | null,
): (x: number, y: number, z: number) => number {
  const cut: RegionView = { ...view, cx0: cx - radius, cz0: cz - radius, w: 2 * radius + 1, h: 2 * radius + 1 };
  const kept = lastFixedPoints;
  let decorated: ReferenceDecorated;
  try {
    decorated = referenceDecorate(cut, { x0: 16 * cx, z0: 16 * cz, x1: 16 * cx + 16, z1: 16 * cz + 16 }, null, far, ctx);
  } finally {
    lastFixedPoints = kept;
  }
  const { bytes, blocks } = decorated;
  const proto = view.store.proto(cx, cz)!;
  return (x, y, z) => {
    if (x >> 4 !== cx || z >> 4 !== cz) throw new RangeError(`windowedDecorate: (${x}, ${y}, ${z}) outside column (${cx}, ${cz})`);
    const k = referenceSettleKey(cut, x, y, z);
    return ((blocks.get(k) ?? proto.block(x & 15, y, z & 15)) << 8) | (bytes.get(k) ?? proto.fluid(x & 15, y, z & 15));
  };
}

/**
 * The replay reference of the natural reveal (SP7b spec §13.1, D23; rulings P11, P12, P19), keyed
 * `referenceSettleKey(view, …)`: per voxel of `box` that gains its settled type's fluid only in phase 2 (its final type
 * lava where lava reached it, a contact included, else water; not held by that type after phase 1, the proto's fluid
 * and the springs' voxels included), from that type's replay alone (Task 11's review: the reach and the links are
 * counted per final type, as `arrivalTable`'s):
 * - `hops`: the least round in which a spring column's state is accepted there (§3.2's arrival hop);
 * - `columns`: that column (`referenceRevealColumn`), the lower world key on a tie;
 * - `reach`: every spring column reaching it, ascending (two or more link them, §3.5);
 * - `dropped`: those such columns reach but none an entry may name there (SP7f spec §6.4: a column outside the 3 × 3 of the
 *   voxel's column or of a neighbour whose mesh reads it, or a round past 1,023), which are in none of the three above; a
 *   column that may not be named counts in none of them anywhere.
 * The replay is `referenceSettle`'s (two phases, between each type's phase 1 and phase 2: its doc), over the fixed
 * points of the last `referenceSettle(view, …, springs)` call with this very view and `springs`, which it reads and
 * leaves in place for `referenceSettleOrigins`; it throws when the slot holds no such call (no second global settle,
 * §13.1). Such a voxel no spring column of its type reaches throws: phase 2's fixed point is the union of the
 * per-column ones (§3.2), so it would be a replay that misses a derivation.
 */
export function referenceReveal(
  view: RegionView, box: { x0: number; z0: number; x1: number; z1: number }, springs: SpringList,
): ReferenceReveal {
  const f = twoPhaseFixedPoints(view, springs, 'referenceReveal');
  const { W, D, layers, x0, z0, water, lava } = f;
  const standing = f.standing!;
  const hops = new Map<number, number>();
  const columns = new Map<number, number>();
  const reach = new Map<number, number[]>();
  const dropped = new Set<number>();
  for (let y = -64; y < layers - 64; y++) {
    for (let z = Math.max(box.z0, z0); z < Math.min(box.z1, z0 + D); z++) {
      for (let x = Math.max(box.x0, x0); x < Math.min(box.x1, x0 + W); x++) {
        const i = ((y + 64) * D + (z - z0)) * W + (x - x0);
        const lavaHere = lava.value[i]! < FLUID_VALUE_DRY;
        if (!lavaHere && water.value[i]! === FLUID_VALUE_DRY) continue;
        if ((standing[i]! & (lavaHere ? 2 : 1)) !== 0) continue;
        const rep = (lavaHere ? lava : water).replay!;
        const h = rep.hops.get(i);
        if (h === undefined && rep.unnamed.has(i)) {
          dropped.add(i);
          continue;
        }
        if (h === undefined) {
          throw new Error(`referenceReveal: (${x}, ${y}, ${z}) gains ${lavaHere ? 'lava' : 'water'} only in phase 2, and no spring column of its type reaches it`);
        }
        hops.set(i, h);
        columns.set(i, rep.columns.get(i)!);
        reach.set(i, rep.reach.get(i)!.slice());
      }
    }
  }
  return { hops, columns, reach, dropped };
}

/** `referenceReveal`'s result (its doc), keyed `referenceSettleKey(view, …)`. */
export interface ReferenceReveal {
  readonly hops: Map<number, number>;
  readonly columns: Map<number, number>;
  readonly reach: Map<number, number[]>;
  readonly dropped: Set<number>;
}

/** The milliseconds the replays of the last `referenceSettle(view, …, springs)` took (Task 13 Step 0's cost record). */
export function referenceReplayMs(view: RegionView, springs: SpringList): number {
  return twoPhaseFixedPoints(view, springs, 'referenceReplayMs').replayMs;
}

/** The slot's fixed points when the last `referenceSettle` was two-phase on this very view and springs, else throws. */
function twoPhaseFixedPoints(view: RegionView, springs: SpringList, who: string): ReferenceFixedPoints {
  const f = lastFixedPoints;
  if (f === null || f.view !== view || f.springs !== springs || f.standing === null) {
    throw new Error(`${who}: the last referenceSettle was not two-phase on this view with these springs (call referenceSettle(view, box, springs) first)`);
  }
  return f;
}

/**
 * The settle reference's origins and contacts (SP7a spec §13.1, §4.1's merge; A2 by origin), over the same fixed points
 * as `referenceSettle` (the last call's on this view object, else computed again), keyed `referenceSettleKey`, for the
 * voxels of `box`:
 * - `contacts` gains every voxel both fixed points reached (a contact: lava's byte with bit 6, §4.1's merge);
 * - `origins` gains each spring's voxel of `springs` (its `pos` keyed on this view, `water.ts`' `springsOfRegion`), and
 *   each voxel a fixed point reached whose proto holds no fluid (the voxels the settle filled), with its label
 *   (`water.ts`' `ORIGIN_*`): the spring's when a spring's own front (`springFront`, the spring's voxel alone as the
 *   settle's seed) reaches it; else that of its nearest proto source of its settled type (lava's at a contact): the
 *   least horizontal distance along the voxels that type's fixed point reached, a block sideways counting 1 and a
 *   block down 0 (a derivation's steps: falls, spreads and new sources never rise), sky-open water (an untagged
 *   source) before an aquifer's (a tagged one) at equal distance, the springs left out (their fronts decide). A voxel
 *   no other source reaches is a spring's too, past the window its front is read in (`SPRING_FRONT_R`, which holds the runs
 *   T accepts, SP7f spec §6.4, not those of a hand-built view); with no spring of its type it throws. A proto fluid voxel
 *   the map leaves out is its own nearest source (`water.ts`' `protoOrigin`).
 * The fixed points share no code with `gen/fluids/settle.ts`; the springs' fronts are its kernel's (`springFront`), as
 * the spring's own voxels are defined by it (§13.1).
 */
export function referenceSettleOrigins(
  view: RegionView, box: { x0: number; z0: number; x1: number; z1: number }, springs: SpringList, origins: Map<number, number>, contacts: Set<number>,
): void {
  const f = lastFixedPoints !== null && lastFixedPoints.view === view ? lastFixedPoints : referenceFixedPoints(view, null);
  lastFixedPoints = null;
  const { W, D, layers, x0, z0, fluid, cave, water, lava } = f;
  const layer = W * D;
  const n = layer * layers;
  const bx0 = Math.max(box.x0, x0) - x0, bx1 = Math.min(box.x1, x0 + W) - x0;
  const bz0 = Math.max(box.z0, z0) - z0, bz1 = Math.min(box.z1, z0 + D) - z0;
  const inBox = (i: number): boolean => {
    const x = i % W;
    const z = Math.floor(i / W) % D;
    return x >= bx0 && x < bx1 && z >= bz0 && z < bz1;
  };
  // The springs' voxels and the voxels of their own fronts.
  const springAt = new Set<number>();
  const springTypes = new Set<number>();
  const fed = new Set<number>();
  const scratch = createSettleScratch();
  const sink = {
    set: (x: number, y: number, z: number): void => { fed.add(((y + 64) * D + (z - z0)) * W + (x - x0)); },
  };
  for (let s = 0; s < springs.n; s++) {
    const k = springs.pos[s]!;
    if (k < 0 || k >= layer * 384) throw new RangeError(`referenceSettleOrigins: spring ${s}'s key ${k} lies outside the view`);
    springAt.add(k);
    springTypes.add(fluidType(fluid[k] ?? NO_FLUID));
    springFront(view, springs, s, scratch, sink);
  }
  // Per type, each reached voxel's nearest source label + 1 (0 unreached), by rings of distance; 4 marks a voxel expanded.
  const label = new Uint8Array(n);
  const labelType = (type: number, reached: Uint8Array): void => {
    label.fill(0);
    const reach = (i: number): boolean => reached[i]! < FLUID_VALUE_DRY;
    let ring: number[][] = [[], []];
    for (let i = 0; i < n; i++) {
      if (fluidType(fluid[i]!) !== type || springAt.has(i)) continue;
      label[i] = 1 + ((cave[i]! & 15) === 0 ? ORIGIN_SKY_OPEN : ORIGIN_AQUIFER);
    }
    for (let i = 0; i < n; i++) {
      if (label[i] === 0) continue;
      const x = i % W;
      const z = Math.floor(i / W) % D;
      const fresh = (j: number): boolean => reach(j) && label[j] === 0;
      if ((i >= layer && fresh(i - layer)) || (x > 0 && fresh(i - 1)) || (x < W - 1 && fresh(i + 1)) || (z > 0 && fresh(i - W)) || (z < D - 1 && fresh(i + W))) {
        ring[label[i]! - 1]!.push(i);
      }
    }
    while (ring[0]!.length + ring[1]!.length > 0) {
      const next: number[][] = [[], []];
      for (let l = 0; l < 2; l++) {
        const q = ring[l]!;
        for (let h = 0; h < q.length; h++) {
          const v = q[h]!;
          if (label[v] === 0) label[v] = 1 + l;
          if ((label[v]! & 3) !== 1 + l || (label[v]! & 4) !== 0) continue;
          label[v] = label[v]! | 4;
          const x = v % W;
          const z = Math.floor(v / W) % D;
          if (v >= layer && reach(v - layer) && label[v - layer] === 0) q.push(v - layer);
          for (const j of [x > 0 ? v - 1 : -1, x < W - 1 ? v + 1 : -1, z > 0 ? v - W : -1, z < D - 1 ? v + W : -1]) {
            if (j >= 0 && reach(j) && label[j] === 0) next[l]!.push(j);
          }
        }
      }
      ring = next;
    }
  };
  const record = (type: number): void => {
    for (let y = 0; y < layers; y++) {
      for (let z = bz0; z < bz1; z++) {
        for (let x = bx0; x < bx1; x++) {
          const i = (y * D + z) * W + x;
          const vl = lava.value[i]!;
          const vw = water.value[i]!;
          // The voxel's settled type: lava's where lava reached it (a contact too), else water's where water did.
          if ((vl < FLUID_VALUE_DRY ? FLUID_LAVA : vw < FLUID_VALUE_DRY ? FLUID_WATER : FLUID_NONE) !== type) continue;
          if (type === FLUID_LAVA && vw < FLUID_VALUE_DRY) contacts.add(i);
          if (springAt.has(i) || hasFluid(fluid[i]!)) continue;
          if (fed.has(i)) origins.set(i, ORIGIN_SPRING);
          else if (label[i] !== 0) origins.set(i, (label[i]! & 3) - 1);
          else if (springTypes.has(type)) origins.set(i, ORIGIN_SPRING);
          else throw new Error(`referenceSettleOrigins: the settled voxel (${x0 + x}, ${y - 64}, ${z0 + z}) has no source or spring of its type`);
        }
      }
    }
  };
  labelType(FLUID_WATER, water.value);
  record(FLUID_WATER);
  labelType(FLUID_LAVA, lava.value);
  record(FLUID_LAVA);
  for (const k of springAt) if (inBox(k)) origins.set(k, ORIGIN_SPRING);
}
