/**
 * The water and lava mesher (SP4a spec §5.2, §5.5, §5.6; master §4.4; rulings P24, P25; SP5a spec §1.3; SP7a spec
 * §6.1-§6.3, D9, D26), over one section's 18³ padded view, water into the translucent pass (2):
 * - **visibility:** a water voxel (fluid type water) draws a face against a neighbour that does not occlude it (PASS
 *   opaque with the facing bit in `fullFaces`) and is not water, so also against glass and the box states, whose own
 *   faces toward the water are the ones culled (`greedy.ts`, `boxes.ts`; SP5a spec §1.3); against ice only a lowered up
 *   face, below the plane they share: ice is drawn opaque, so it is solid towards fluids and draws the face between
 *   (`iceCovers`, SP8b1 spec §4.4), until SP8d makes it see-through; against lava its up face, and its down face unless
 *   that lava is drawn full (its top on the shared plane at all four corners); its up face even under an occluder when
 *   its top is lowered (not drawn full: below the shared plane, SP7a spec §6.2; rulings R27 item 3), as lava's; a
 *   source under an occluder (PASS opaque with its down face full) is drawn full instead (ceiling-full, SP7b spec §9.2,
 *   D11), so its top is culled as a falling top's and a flooded cave meets its rock; lowered flowing tops under rock
 *   stay drawn;
 * - **side strips** (SP7a spec §6.2): a water voxel's side toward water or lava is a strip where the neighbour's top
 *   corners on the shared edge are lower than this voxel's drawn top there: its bottom vertices at the neighbour's
 *   corner drops (this voxel's where the neighbour's is higher), its top vertices at this voxel's, all four positions at
 *   the voxel's top, one quad per voxel. Each fluid computes its corners counting the other as solid, so water and lava
 *   may differ on a shared corner; two voxels of one fluid share theirs (below), so a same-fluid strip only rises where
 *   a voxel is drawn full (the same fluid above, falling, or a source under an occluder) beside one that is not, and
 *   only beside a falling one in fact: a corner beside a voxel with the same fluid above or ceiling-full is full on
 *   both sides (SP7b rulings P21), or beside a finite flat top (below);
 * - **finite tops** (SP7c spec D15, §2.1; rulings R55, the user's B1 trial): a finite water voxel (bit 7) not drawn
 *   full (not falling, no water above, not ceiling-full) draws a flat top at its own `surfaceHeight`, n eighths at n/9
 *   (drop 9 − n on all four corners), whatever its neighbours hold; its neighbours still count it in their corners as
 *   today, so generated water draws today's corners. Where a flat top and a water neighbour's top differ on their shared
 *   edge, the higher one's side toward the lower is a strip down to the lower's top there (a neighbour's drop on that
 *   edge is its flat drop if it is a flat top, else the shared corner's), so a draining body draws stepped layers with
 *   no slopes and no cracks; finite water drawn full meshes as today. The mesher reads bit 7 for this and for the depth
 *   of a run over a fall or over air (below); its keys, light and faces otherwise ignore it as before;
 * - **height** (SP7a spec §6.1): positions stay at the voxel's full height, `8·(ly + 1)` at the top (positions are
 *   whole 1/8 units); the water shader lowers each corner by its `cornerDrop` ninths. A surface voxel (no water above,
 *   not falling; a finite one draws its flat top, above) takes on each top corner, of its top face and of its side
 *   faces, `cornerDrop(cornerHeight(…))` of the 4 voxels around that corner at its y, always read in one world order
 *   (−x−z, +x−z, +x+z, −x+z around the corner),
 *   so neighbouring voxels, and the sections either side of a border through their pads, compute the same double and
 *   share every corner exactly: a water voxel with water above, or a source under an occluder (ceiling-full), is
 *   `CORNER_FULL`, any other water voxel its `surfaceHeight`, a passable fluid-free voxel `CORNER_DRY` and anything else
 *   (solid, lava) `CORNER_SOLID`. A voxel with water above, a source under an occluder and a falling voxel are full
 *   height (drop 0 on every corner), so an open neighbour's top rises to the rock's edge; bottom corners are 0;
 * - **depth:** every face of voxel i carries `depth[i]` (`fluidDepths`: the column's vertical run of standing water,
 *   clamped to 15; `FALLING_DEPTH` for falling water, at least that right over it, and exactly that for a run of small
 *   water there or over a dry voxel water falls into) in its data word and its key;
 * - **light:** §5.3's smooth light per vertex, AO off, sampled in the plane of the voxel the face looks into, except a
 *   lowered top drawn under an occluder, sampled in its own voxel's plane (the occluder holds light 0; rulings R27
 *   item 3);
 * - **merge:** per axis and slice, the greedy keys `(face, depth, cornerDrop×4)`, `(sky×4, block×4)` and
 *   `(layer, tint)` (spec §5.6; the third key is constant in SP4a's world, where a water voxel's state is air, and
 *   keeps a merged quad's words exact if a waterlogged state ever meshes here). A flat top (four equal drops) merges
 *   greedily. Sloped tops merge only where coplanar (SP7b spec §9.3, D12): **L1a** they enter the same masks with
 *   `KA_SLOPED`, so `mergeSlice` merges identical (face, depth, four drops, light, key C) tuples, which neighbours
 *   share only along an axis where the drops do not change; **L1b** `mergeSloped` then grows rectangles over the
 *   slice's remaining 1 × 1 sloped tops while every member's four drops lie on one affine field in ninths and its other
 *   keys (face, depth, light, key C) equal the first member's. A top is split along the diagonal joining the two
 *   corners of lower summed height (`splitV0V2` over the drawn heights in ninths, ties v0-v2; SP7a spec §6.2), a merged
 *   sloped top over its rectangle's corners (planar: v0-v2); every other quad splits along v0-v2. A test-only
 *   `keyMask` (`FLUID_KEY_*`; R5's split, SP7a spec §6.5, D27) drops the parts it names from the merged flat faces'
 *   keys (key A's `depth` or its four `cornerDrop`s, or key B's light), so faces differing only there merge; the merged
 *   quad's words then carry 0 for those parts, which only a measurement reads. Sloped tops keep their whole keys
 *   whatever the mask (SP7b rulings P38), so they merge as in the unmasked mesh. The page never sets it
 *   (`MeshOptions.fluidKeyMask` absent: 0).
 *
 * Lava (SP5a spec §1.3; SP7a spec §6.3, D9, D26): a lava voxel draws a face against a neighbour that does not occlude
 * it and is not lava (so also against glass and the box states, whose faces toward it are culled; against ice as water;
 * against water from its bottom to its corners), and toward lava a side strip as water's, into the opaque pass (0) with
 * the solid word: `LAVA_LAYER` and its variants, water's smooth light, AO and tint 0, and in `flags` each vertex's
 * corner drop (0 … 8 ninths below the voxel's top, by the same §6.1 rule for lava: a source among sources at 8/9, drop
 * 1), which the terrain vertex shader subtracts for that layer as the water shader does `cornerDrop`. Positions stay at
 * full height; flat tops merge greedily, sloped tops only where coplanar, with water's split (as water's). Its block
 * light 15 makes it bright through the lightmap. The face tables, the corner light, the merge loop and the corner
 * positions are `mesh/faces.ts`'s, shared with `mesh/greedy.ts`.
 *
 * Front caps (SP7b spec §4.2, D9; reveal meshes only): same-fluid faces are culled, so where a keyed voxel's neighbour
 * of one fluid arrives later, the face between is missing while it is hidden. For every voxel u of the section and
 * neighbour t of the same fluid type whose keys differ, t listed (its key not `REVEAL_ALWAYS`): with the same spring
 * offset a cap where u is `REVEAL_ALWAYS` or u's hop is below t's; with different offsets a cap in each direction (each
 * is visited as its own (u, t)). The cap is u's face toward t as against a dry neighbour, listed with show = u's key and
 * hide = t's key: a side from u's bottom to u's own corner drops, or, where u's strip toward t is drawn (u drawn full, t
 * lower), from u's bottom up to the strip's bottom vertices, the strip staying as it is; a top at u's corners (all 0:
 * u has the same fluid above); a full down face. Its light is sampled in t's plane, as any face's. Caps are emitted 1 × 1
 * (`emitCap`), never through the merge masks, so their keys need no room in key C.
 */
import { CORNER_DRY, CORNER_FULL, CORNER_SOLID, MIN_Y, REVEAL_ALWAYS, REVEAL_NEVER } from '../core/constants';
import { FLUID_LAVA, FLUID_NONE, FLUID_WATER, fluidFalling, fluidFinite, fluidLevel, fluidType, hasFluid } from '../world/blocks/fluid';
import { cornerDrop, cornerHeight, isPassable, splitV0V2, surfaceHeight } from '../world/blocks/fluidRules';
import { ALL_FACES, PASS_OPAQUE } from '../world/blocks/kinds';
import type { ColumnView, NeighborhoodReader } from '../world/store/api';
import { PAD, type PaddedSection } from '../world/store/padded';
import type { MeshBuilder, MeshPass } from './builder';
import { AXIS_N, AXIS_U, AXIS_V, OPPOSITE, ORIGIN, SIGN, STRIDE, cornerLight, mergeSlice, quadCorners, type QuadSink } from './faces';
import { DEFAULT_MESH_TABLES, iceCovers, LAVA_LAYER, type MeshOptions, type MeshTables } from './greedy';
import { PACK_LAYOUT } from './packing';
import { LAYER_BITS } from './tiles';

// Imported values are read through top-level aliases: vitest's bench mode turns every read of an import binding into
// a tracked getter, which the per-face loops below would pay thousands of times per section (SP4a Task P1).
const WATER = FLUID_WATER;
const LAVA = FLUID_LAVA;
const NONE = FLUID_NONE;
const typeOf = fluidType;
const isFluid = hasFluid;
const isFalling = fluidFalling;
const finiteBit = fluidFinite;
const levelOf = fluidLevel;
const C_DRY = CORNER_DRY;
const C_FULL = CORNER_FULL;
const C_SOLID = CORNER_SOLID;
const CORNER_HEIGHT = cornerHeight;
const CORNER_DROP = cornerDrop;
const PASSABLE = isPassable;
const SPLIT_V0V2 = splitV0V2;
const SURFACE_HEIGHT = surfaceHeight;
const OPAQUE = PASS_OPAQUE;
const FULL = ALL_FACES;
const SIDE = PAD;
const AX_N = AXIS_N;
const AX_U = AXIS_U;
const AX_V = AXIS_V;
const OPP = OPPOSITE;
const ORIGIN_AT = ORIGIN;
const SIGNS = SIGN;
const STRIDES = STRIDE;
const CORNER_LIGHT = cornerLight;
const MERGE_SLICE = mergeSlice;
const QUAD_CORNERS = quadCorners;
const TABLES = DEFAULT_MESH_TABLES;
const ICE_COVERS = iceCovers;
const LAYOUT = PACK_LAYOUT;
const BITS_OF_LAYER = LAYER_BITS;
const LAVA_TILE = LAVA_LAYER;
const ALWAYS = REVEAL_ALWAYS;
const NEVER = REVEAL_NEVER;
const Y_MIN = MIN_Y;

const FLUID = LAYOUT.fluid;
const FACE_SHIFT = FLUID.face.offset;
const SKY_SHIFT = FLUID.sky.offset;
const BLOCK_SHIFT = FLUID.block.offset;
const DEPTH_SHIFT = FLUID.depth.offset;
const TINT_SHIFT = FLUID.tint.offset;
const DROP_SHIFT = FLUID.cornerDrop.offset;

/** Lava's words (the solid layout, SP5a spec §1.3): its layer and variants, the face, the light, the corner drop in `flags`. */
const SOLID = LAYOUT.solid;
const LAVA_BASE = (LAVA_TILE | BITS_OF_LAYER[LAVA_TILE]!) >>> 0;
const S_FACE_SHIFT = SOLID.face.offset;
const S_SKY_SHIFT = SOLID.sky.offset;
const S_BLOCK_SHIFT = SOLID.block.offset;
const S_FLAGS_SHIFT = SOLID.flags.offset;

/** Water's light per vertex: §5.3's smooth light, AO off. */
const SMOOTH: MeshOptions = Object.freeze({ ao: false, smoothLight: true });

/** The translucent pass (`MESH_PASS_TRANSLUCENT`) and the opaque one (`MESH_PASS_OPAQUE`), lava's. */
const PASS_WATER: MeshPass = 2;
const PASS_LAVA: MeshPass = 0;

/** The section-local (`depth`) strides per axis (0 x, 1 y, 2 z), and the padded stride of +y. */
const LOCAL = [1, 256, 16] as const;
const UP = SIDE * SIDE;

/** The face indices of up and down (`mesh/faces.ts`'s face order); the four side faces come before them. */
const FACE_UP = 4;
const FACE_DOWN = 5;
/** The down face's bit in `fullFaces`: a block whose down face is full occludes the fluid below it. */
const DOWN_BIT = 1 << FACE_DOWN;

/**
 * Key A's bits: face 0-2, depth 3-6, cornerDrop of v0 … v3 7-22 (four bits each), bit 23 "a lava face" (depth 0),
 * bit 24 "a sloped top" (SP7b), and bit 31 "a face here".
 */
const KA_DEPTH = 3;
const KA_DROP = 7;
const KA_LAVA = 1 << 23;
const KA_SLOPED = 1 << 24;
const KA_PRESENT = 0x80000000;
/** Key A's four cornerDrops. */
const KA_DROPS = 0xFFFF << KA_DROP;

/**
 * The parts of the merge keys a test-only `keyMask` can drop (R5's split by key, SP7a spec §6.5, D27): key A's `depth`,
 * key A's four `cornerDrop`s, key B's light (sky and block per vertex). Sloped tops merge only as L1a/L1b allow,
 * whatever the mask; side strips are one quad per voxel.
 */
export const FLUID_KEY_DEPTH = 1;
export const FLUID_KEY_DROP = 2;
export const FLUID_KEY_LIGHT = 4;

/**
 * The quads a reveal mesh lists (SP7b spec §4.1, D21), in emit order: per quad its pass, its index in that pass (the
 * builder's `quads(pass)` before it, so lava's count the terrain quads ahead of it in the opaque pass), its show key and
 * its hide key (u16 (offset << 12) | hop, `REVEAL_ALWAYS` / `REVEAL_NEVER`); `n` entries used, the arrays grown by
 * doubling.
 */
export interface RevealQuadList { n: number; pass: Uint8Array; quad: Uint32Array; show: Uint16Array; hide: Uint16Array }

/**
 * A section's reveal input to `meshFluid` (SP7b spec §4.1): `keys`, per padded voxel (18³, `padIndex`), its reveal key
 * (offset << 12) | hop for a voxel listed for a not-done spring offset, else `REVEAL_ALWAYS`; `list`, where the quads of
 * keyed voxels are listed.
 */
export interface RevealSection { readonly keys: Uint16Array; readonly list: RevealQuadList }

/** An empty `RevealQuadList` with room for `capacity` quads before its first growth. */
export function createRevealQuadList(capacity = 256): RevealQuadList {
  return { n: 0, pass: new Uint8Array(capacity), quad: new Uint32Array(capacity), show: new Uint16Array(capacity), hide: new Uint16Array(capacity) };
}

/** Doubles a list's capacity, keeping its entries. */
function growList(l: RevealQuadList): void {
  const n = 2 * Math.max(1, l.pass.length);
  const pass = new Uint8Array(n);
  const quad = new Uint32Array(n);
  const show = new Uint16Array(n);
  const hide = new Uint16Array(n);
  pass.set(l.pass);
  quad.set(l.quad);
  show.set(l.show);
  hide.set(l.hide);
  l.pass = pass;
  l.quad = quad;
  l.show = show;
  l.hide = hide;
}

/** The current call's reveal list (null without a `RevealSection`), which `emit` and `emitStrip` list through. */
let LIST: RevealQuadList | null = null;

/** The slice masks (index v·16 + u), reused by every call (the mesher runs one section at a time). */
const MASK_A = new Uint32Array(256);
const MASK_B = new Uint32Array(256);
const MASK_C = new Uint32Array(256);
/** L1b's slice masks (index v·16 + u): the sloped tops L1a left 1 × 1, their three keys (key A 0: none). */
const SLOPED_A = new Uint32Array(256);
const SLOPED_B = new Uint32Array(256);
const SLOPED_C = new Uint32Array(256);
const VERTS = new Uint16Array(4);
const CORNERS = new Uint8Array(12);
const WORDS = new Uint32Array(4);
/** A side strip's four vertex drops, in vertex order. */
const STRIP = new Uint8Array(4);

/**
 * Per section-local voxel (`y·256 + z·16 + x`), a fluid voxel's four top-corner drops for its own fluid type, 4 bits
 * each by xz corner: bits 0-3 (x, z), 4-7 (x + 1, z), 8-11 (x + 1, z + 1), 12-15 (x, z + 1); 0 for a voxel with the
 * same fluid above or falling. Written for every water and lava voxel of the section before the faces are read.
 */
const DROPS = new Uint16Array(4096);

/**
 * Per face and vertex (`f·4 + k`), the shift of that vertex's drop in its voxel's `DROPS` entry: 4 × its xz corner
 * when the vertex lies on the voxel's top, else 16 (which reads 0 from the 16-bit entry).
 */
const DROP_SHIFT_OF = new Uint8Array(24);
/** Per face and vertex (`f·4 + k`), the vertex's xz corner (`DROPS`' order), whether it lies on the top or not. */
const CORNER_OF = new Uint8Array(24);
for (let f = 0; f < 6; f++) {
  for (let k = 0; k < 4; k++) {
    const at = [0, 0, 0];
    at[AX_N[f]!] = SIGNS[f]! > 0 ? 1 : 0;
    at[AX_U[f]!] = k === 1 || k === 2 ? 1 : 0;
    at[AX_V[f]!] = k >= 2 ? 1 : 0;
    const corner = at[2] === 0 ? at[0]! : 3 - at[0]!;
    DROP_SHIFT_OF[f * 4 + k] = at[1] === 1 ? 4 * corner : 16;
    CORNER_OF[f * 4 + k] = corner;
  }
}
/** Per xz corner (`DROPS`' order), the padded offset from a voxel to the voxel whose −x−z corner it is. */
const CORNER_AT = [0, 1, 1 + SIDE, SIDE] as const;
/**
 * Per side face and vertex (`f·4 + k`), the vertex on the same xz corner at the other end of the side (a cap cut below a
 * strip takes each top vertex's drop from that bottom vertex of the strip).
 */
const PARTNER = new Uint8Array(24);
for (let f = 0; f < 4; f++) {
  for (let k = 0; k < 4; k++) {
    for (let k2 = 0; k2 < 4; k2++) {
      if (k2 !== k && CORNER_OF[f * 4 + k2] === CORNER_OF[f * 4 + k]) PARTNER[f * 4 + k] = k2;
    }
  }
}
/** A cap's four vertex drops, in vertex order. */
const CAP = new Uint8Array(4);

/**
 * Whether fluid voxel `q` (padded) is drawn full under a ceiling (ceiling-full, SP7b spec §9.2, D11): a source (level 0,
 * not falling) whose voxel above is PASS opaque with its down face full (`pass`, `full`: the call's tables).
 */
function ceilingFull(blocks: Uint16Array, fluid: Uint8Array, q: number, pass: Uint8Array, full: Uint8Array): boolean {
  const b = fluid[q]!;
  if (isFalling(b) || levelOf(b) !== 0) return false;
  const above = blocks[q + UP]!;
  return pass[above] === OPAQUE && (full[above]! & DOWN_BIT) !== 0;
}

/**
 * Whether fluid voxel `q` (padded), of fluid type `ft`, is drawn full (its top at the voxel's top on all four corners,
 * drop 0): falling, the same fluid above, or ceiling-full (SP7b rulings P31).
 */
function drawnFull(blocks: Uint16Array, fluid: Uint8Array, q: number, ft: number, pass: Uint8Array, full: Uint8Array): boolean {
  return isFalling(fluid[q]!) || typeOf(fluid[q + UP]!) === ft || ceilingFull(blocks, fluid, q, pass, full);
}

/**
 * The drop of a finite flat top (SP7c spec D15; rulings R55): its own `surfaceHeight` n/9 as a corner drop, 9 − n.
 */
function flatDrop(b: number): number {
  return CORNER_DROP(SURFACE_HEIGHT(b, false));
}

/**
 * A voxel's value in `cornerHeight` for fluid type `ft` (SP7a spec §6.1): `CORNER_FULL` for that fluid with the same
 * fluid above or ceiling-full (a falling voxel is not: its height 1 is averaged), the `surfaceHeight` of any other voxel
 * of that fluid, `CORNER_DRY` for a passable voxel without fluid, else `CORNER_SOLID` (the other fluid included).
 */
function heightCode(blocks: Uint16Array, fluid: Uint8Array, q: number, ft: number, pass: Uint8Array, full: Uint8Array): number {
  const b = fluid[q]!;
  const t = typeOf(b);
  if (t === ft) return typeOf(fluid[q + UP]!) === ft || ceilingFull(blocks, fluid, q, pass, full) ? C_FULL : SURFACE_HEIGHT(b, false);
  return t === NONE && PASSABLE(blocks[q]!) ? C_DRY : C_SOLID;
}

/**
 * The drop of fluid type `ft`'s top corner at the −x−z corner of padded voxel `q`, from the 4 voxels around it read in
 * one world order (−x−z, +x−z, +x+z, −x+z of the corner), so every voxel sharing the corner computes the same double.
 */
function cornerDropAt(blocks: Uint16Array, fluid: Uint8Array, q: number, ft: number, pass: Uint8Array, full: Uint8Array): number {
  return CORNER_DROP(CORNER_HEIGHT(
    heightCode(blocks, fluid, q - 1 - SIDE, ft, pass, full), heightCode(blocks, fluid, q - SIDE, ft, pass, full),
    heightCode(blocks, fluid, q, ft, pass, full), heightCode(blocks, fluid, q - 1, ft, pass, full),
  ));
}

/**
 * Fills `STRIP` with the side strip of fluid voxel `v` (padded; `drops` its `DROPS` entry) through side face `f`
 * toward padded `q`, which holds fluid type `nt` (SP7a spec §6.2): top vertices at `v`'s corner drops, bottom vertices
 * at `nt`'s corner drops on the shared edge where they are lower, else at `v`'s. Returns whether any bottom vertex lies
 * below its top one (a strip to draw). A neighbour drawn full (the same fluid above, falling, or ceiling-full) is never
 * lower; a finite flat top's drops on the edge are its flat drop (SP7c spec D15; rulings R55).
 */
function stripOf(
  blocks: Uint16Array, fluid: Uint8Array, f: number, v: number, q: number, nt: number, drops: number, pass: Uint8Array, full: Uint8Array,
): boolean {
  if (drawnFull(blocks, fluid, q, nt, pass, full)) return false;
  const flat = nt === WATER && finiteBit(fluid[q]!) ? flatDrop(fluid[q]!) : -1;
  let lower = false;
  for (let k = 0; k < 4; k++) {
    const c = CORNER_OF[f * 4 + k]!;
    const own = drops >>> (4 * c) & 15;
    STRIP[k] = own;
    if (DROP_SHIFT_OF[f * 4 + k] !== 16) continue;
    const nb = flat >= 0 ? flat : cornerDropAt(blocks, fluid, v + CORNER_AT[c]!, nt, pass, full);
    if (nb > own) {
      STRIP[k] = nb;
      lower = true;
    }
  }
  return lower;
}

/**
 * The four top-corner drops of padded voxel `q`, which holds fluid type `ft`, packed as a `DROPS` entry (SP7a spec
 * §6.1); 0 when it is drawn full (falling, the same fluid above, or ceiling-full: SP7b spec §9.2); a finite water
 * voxel's flat drop on all four (SP7c spec D15; rulings R55).
 */
function topDrops(blocks: Uint16Array, fluid: Uint8Array, q: number, ft: number, pass: Uint8Array, full: Uint8Array): number {
  if (drawnFull(blocks, fluid, q, ft, pass, full)) return 0;
  if (ft === WATER && finiteBit(fluid[q]!)) return flatDrop(fluid[q]!) * 0x1111;
  return cornerDropAt(blocks, fluid, q, ft, pass, full) | cornerDropAt(blocks, fluid, q + 1, ft, pass, full) << 4
    | cornerDropAt(blocks, fluid, q + 1 + SIDE, ft, pass, full) << 8 | cornerDropAt(blocks, fluid, q + SIDE, ft, pass, full) << 12;
}

/** Fills `DROPS` for every water and lava voxel of the padded section (SP7a spec §6.1, §6.3). */
function topCornerDrops(blocks: Uint16Array, fluid: Uint8Array, pass: Uint8Array, full: Uint8Array): void {
  for (let y = 0; y < 16; y++) {
    for (let z = 0; z < 16; z++) {
      for (let x = 0; x < 16; x++) {
        const q = ORIGIN_AT + y * UP + z * SIDE + x;
        const t = typeOf(fluid[q]!);
        if (t === WATER || t === LAVA) DROPS[(y << 8) | (z << 4) | x] = topDrops(blocks, fluid, q, t, pass, full);
      }
    }
  }
}

/**
 * Meshes the water of the padded section `p` into `b`'s translucent pass (pass 2) and its lava into the opaque pass
 * (pass 0), adding to what `b` holds (SP4a spec §5.6; SP5a spec §1.3; SP7a spec §6.1-§6.3). `depth` holds 4096
 * values, section-local `y·256 + z·16 + x` (`fluidDepths`; water's only); the padded view is used for face
 * visibility, light and the top corners' heights. `keyMask` (test-only, `FLUID_KEY_*`, default 0) drops those parts
 * from the merged faces' keys (header).
 *
 * With `reveal` (SP7b spec §4.1, D21), a fluid voxel whose key is not `REVEAL_ALWAYS` carries it in merge key C (water's
 * `kc` bits 13 and up as key + 1, lava's `kc` as key + 1, where a static quad's is 0; `fluidWords` reads only water's
 * bits 0-12, so no key bit reaches a vertex): its quads never merge with a static quad or another arrival, and every
 * quad whose key C carries a key, its strips included, is listed in `reveal.list` with show = the key and hide =
 * `REVEAL_NEVER`; and every front cap (header; spec §4.2, D9) is emitted and listed with show = u's key (or
 * `REVEAL_ALWAYS`) and hide = t's key. Without it (null, the default) every voxel is static, no cap is emitted, and the
 * output is unchanged.
 */
export function meshFluid(
  p: PaddedSection, depth: Uint8Array, b: MeshBuilder, t: MeshTables = TABLES, keyMask = 0, reveal: RevealSection | null = null,
): void {
  const { blocks, light, fluid } = p;
  const keys = reveal === null ? null : reveal.keys;
  LIST = reveal === null ? null : reveal.list;
  const pass = t.pass;
  const full = t.fullFaces;
  const tint = t.tint;
  const leaves = t.leaves;
  // The key bits a merged face keeps (all of them without a mask).
  const keepA = ~(((keyMask & FLUID_KEY_DEPTH) !== 0 ? 15 << KA_DEPTH : 0) | ((keyMask & FLUID_KEY_DROP) !== 0 ? 0xFFFF << KA_DROP : 0));
  const keepB = (keyMask & FLUID_KEY_LIGHT) !== 0 ? 0 : -1;
  /** 1 when the state is opaque for smooth light (PASS opaque, `fullFaces` 63), else 0. */
  const solid = (s: number): number => (pass[s] === OPAQUE && full[s] === FULL ? 1 : 0);
  // Whether the slice holds a sloped top L1a left 1 × 1, which the sink sets aside for L1b (SP7b spec §9.3).
  let loose = false;
  const sink: QuadSink = (f, d, i, j, w, h, ka, kb, kc) => {
    if ((ka & KA_SLOPED) !== 0 && w === 1 && h === 1) {
      const m = j * 16 + i;
      SLOPED_A[m] = ka;
      SLOPED_B[m] = kb;
      SLOPED_C[m] = kc;
      loose = true;
      return;
    }
    emit(f, d, i, j, w, h, ka, kb, kc, b);
  };
  topCornerDrops(blocks, fluid, pass, full);
  for (let f = 0; f < 6; f++) {
    const an = AX_N[f]!;
    const au = AX_U[f]!;
    const av = AX_V[f]!;
    const sa = STRIDES[an];
    const su = STRIDES[au];
    const sv = STRIDES[av];
    const la = LOCAL[an];
    const lu = LOCAL[au];
    const lv = LOCAL[av];
    const normal = SIGNS[f]! * sa;
    const oppBit = 1 << OPP[f]!;
    // Where each vertex's drop sits in its voxel's DROPS entry (16, a 0, for a vertex below the voxel's top).
    const sh0 = DROP_SHIFT_OF[f * 4]!;
    const sh1 = DROP_SHIFT_OF[f * 4 + 1]!;
    const sh2 = DROP_SHIFT_OF[f * 4 + 2]!;
    const sh3 = DROP_SHIFT_OF[f * 4 + 3]!;
    for (let d = 0; d < 16; d++) {
      let any = false;
      for (let j = 0; j < 16; j++) {
        for (let i = 0; i < 16; i++) {
          const m = j * 16 + i;
          MASK_A[m] = 0;
          const v = ORIGIN_AT + d * sa + i * su + j * sv;
          const ft = typeOf(fluid[v]!);
          if (ft !== WATER && ft !== LAVA) continue;
          const q = v + normal;
          const ns = blocks[q]!;
          const li = d * la + i * lu + j * lv;
          // An occluder hides the face, except a lowered top (DROPS ≠ 0), which never reaches the plane it shares with the
          // block above (SP7a spec §6.2; rulings R27 item 3): only a top drawn full (falling, the same fluid above, or a
          // source under this occluder: ceiling-full, SP7b spec §9.2) is culled. A lowered top drawn under an occluder takes
          // its light from its own voxel's plane, not the occluder's, which the light engine never enters (light 0).
          const occluded = pass[ns] === OPAQUE && (full[ns]! & oppBit) !== 0;
          // Ice hides it by the same rule (header), but light enters ice, so a lowered top under it keeps the ice's plane.
          if ((occluded || ICE_COVERS(ns, blocks[v]!, leaves)) && (f !== FACE_UP || DROPS[li] === 0)) continue;
          const nt = typeOf(fluid[q]!);
          // Toward the same fluid only a strip (one drawn full beside one that is not: falling, the same fluid above or
          // ceiling-full; two voxels of one fluid share their corners) or a front cap (t listed, header) can show; and
          // a strip where a finite flat top meets water, either side, its edge's drops differing (SP7c D15; rulings R55).
          const same = nt === ft;
          const rt = same && keys !== null ? keys[q]! : ALWAYS;
          const ownFull = same && f < FACE_UP && drawnFull(blocks, fluid, v, ft, pass, full);
          const flatSide = same && f < FACE_UP && ft === WATER && !ownFull && (finiteBit(fluid[v]!) || finiteBit(fluid[q]!));
          if (same && !ownFull && !flatSide && rt === ALWAYS) continue;
          // Water's surface under lava sits below lava's bottom face, on no shared plane, and stays; its down face over
          // lava stays unless that lava is drawn full, its top on the shared plane (SP7a spec §6.1: lava with water above
          // sits at its corners). Its top face is drawn only when no water is above (the skip above).
          if (nt === LAVA && !same && f === FACE_DOWN && topDrops(blocks, fluid, q, LAVA, pass, full) === 0) continue;
          const lava = ft === LAVA;
          // Lava's keys carry no depth and no state (its words hold neither).
          const dep = lava ? 0 : depth[li]!;
          const kind = lava ? KA_LAVA : 0;
          const drops = DROPS[li]!;
          const s = blocks[v]!;
          // A keyed voxel's reveal key rides key C as key + 1 (bits 13 up for water, the whole key for lava), so a static
          // quad's key C is today's.
          const rk = keys === null ? ALWAYS : keys[v]!;
          const kcStatic = lava ? 0 : s | tint[s]! << 10;
          const kc = rk === ALWAYS ? kcStatic : lava ? rk + 1 : kcStatic | (rk + 1) << 13;
          if (same) {
            const strip = (ownFull || flatSide) && stripOf(blocks, fluid, f, v, q, nt, drops, pass, full);
            // A front cap (header; SP7b spec §4.2): the keys differ, and u is static, earlier on the same offset, or on
            // another offset.
            const cap = rt !== ALWAYS && rt !== rk && (rk === ALWAYS || rk >>> 12 !== rt >>> 12 || (rk & 0xFFF) < (rt & 0xFFF));
            if (!strip && !cap) continue;
            const kb = CORNER_LIGHT(light, blocks, solid, SMOOTH, q, su, sv, VERTS);
            if (strip) {
              const ka = (KA_PRESENT | kind | f | dep << KA_DEPTH
                | STRIP[0]! << KA_DROP | STRIP[1]! << (KA_DROP + 4) | STRIP[2]! << (KA_DROP + 8) | STRIP[3]! << (KA_DROP + 12)) >>> 0;
              emitStrip(f, d, i, j, ka, kb, kc, b);
            }
            if (cap) {
              capDrops(blocks, fluid, f, v, ft, drops, strip, pass, full);
              const ka = (KA_PRESENT | kind | f | dep << KA_DEPTH
                | CAP[0]! << KA_DROP | CAP[1]! << (KA_DROP + 4) | CAP[2]! << (KA_DROP + 8) | CAP[3]! << (KA_DROP + 12)) >>> 0;
              emitCap(f, d, i, j, ka, kb, kcStatic, rk, rt, b);
            }
            continue;
          }
          // Water's side toward lava is a strip, drawn only where lava's shared corners are lower; lava's side toward
          // water is an ordinary side, from its bottom to its corners.
          if (f < FACE_UP && nt === LAVA && !lava) {
            if (!stripOf(blocks, fluid, f, v, q, nt, drops, pass, full)) continue;
            const ka = (KA_PRESENT | kind | f | dep << KA_DEPTH
              | STRIP[0]! << KA_DROP | STRIP[1]! << (KA_DROP + 4) | STRIP[2]! << (KA_DROP + 8) | STRIP[3]! << (KA_DROP + 12)) >>> 0;
            emitStrip(f, d, i, j, ka, CORNER_LIGHT(light, blocks, solid, SMOOTH, q, su, sv, VERTS), kc, b);
            continue;
          }
          const d0 = drops >>> sh0 & 15;
          const d1 = drops >>> sh1 & 15;
          const d2 = drops >>> sh2 & 15;
          const d3 = drops >>> sh3 & 15;
          const ka = (KA_PRESENT | kind | f | dep << KA_DEPTH
            | d0 << KA_DROP | d1 << (KA_DROP + 4) | d2 << (KA_DROP + 8) | d3 << (KA_DROP + 12)) >>> 0;
          const kb = CORNER_LIGHT(light, blocks, solid, SMOOTH, occluded ? v : q, su, sv, VERTS);
          // A sloped top (SP7a spec §6.2) enters the masks flagged, with its whole keys whatever `keyMask` (L1a, SP7b
          // spec §9.3, D12; rulings P38): it merges only with identical tuples, never with a flat top.
          const sloped = f === FACE_UP && (d0 !== d1 || d1 !== d2 || d2 !== d3);
          MASK_A[m] = sloped ? (ka | KA_SLOPED) >>> 0 : (ka & keepA) >>> 0;
          MASK_B[m] = sloped ? kb : (kb & keepB) >>> 0;
          MASK_C[m] = kc;
          any = true;
        }
      }
      if (any) MERGE_SLICE(f, d, MASK_A, MASK_B, MASK_C, sink);
      if (loose) {
        mergeSloped(f, d, b);
        loose = false;
      }
    }
  }
}

/**
 * L1b (SP7b spec §9.3, D12): over the slice's sloped tops L1a left 1 × 1 (`SLOPED_*`), in `mergeSlice`'s order (rows
 * along u, then extended along v), grows each rectangle while every member's four drops lie on the affine field
 * d(u, v) = d0 + gu·u + gv·v (in ninths) that its first member sets, and the member's other keys equal the first's:
 * key A's face, depth, kind and flags (so equal `depth`), key B (the light) and key C (so a reveal key merges only
 * with its own). A first member that is not planar (d0 + d2 ≠ d1 + d3) stays 1 × 1. Each rectangle is emitted through
 * `emit` with its corners' drops, so it is split by `splitV0V2` over them and listed as any quad; the masks are cleared
 * as their cells are taken.
 */
function mergeSloped(f: number, d: number, b: MeshBuilder): void {
  for (let j = 0; j < 16; j++) {
    for (let i = 0; i < 16;) {
      const m = j * 16 + i;
      const ka = SLOPED_A[m]!;
      if (ka === 0) {
        i++;
        continue;
      }
      const kb = SLOPED_B[m]!;
      const kc = SLOPED_C[m]!;
      const rest = ka & ~KA_DROPS;
      const d0 = ka >>> KA_DROP & 15;
      const gu = (ka >>> (KA_DROP + 4) & 15) - d0;
      const gv = (ka >>> (KA_DROP + 12) & 15) - d0;
      let w = 1;
      let h = 1;
      if ((ka >>> (KA_DROP + 8) & 15) === d0 + gu + gv) {
        while (i + w < 16 && onField(m + w, rest, kb, kc, d0 + gu * w, gu, gv)) w++;
        grow: while (j + h < 16) {
          const row = m + 16 * h;
          for (let k = 0; k < w; k++) if (!onField(row + k, rest, kb, kc, d0 + gu * k + gv * h, gu, gv)) break grow;
          h++;
        }
      }
      for (let y = 0; y < h; y++) SLOPED_A.fill(0, m + 16 * y, m + 16 * y + w);
      // A lone top keeps its own drops (planar or not); a rectangle takes the field's at its corners.
      const c1 = d0 + gu * w;
      const c3 = d0 + gv * h;
      const kr = w === 1 && h === 1 ? ka
        : (rest | d0 << KA_DROP | c1 << (KA_DROP + 4) | (c1 + gv * h) << (KA_DROP + 8) | c3 << (KA_DROP + 12)) >>> 0;
      emit(f, d, i, j, w, h, kr, kb, kc, b);
      i += w;
    }
  }
}

/**
 * Whether L1b's cell `m` holds a sloped top whose keys but the drops are `rest`, `kb` and `kc`, and whose four drops
 * (v0 … v3 at (u, v), (u + 1, v), (u + 1, v + 1), (u, v + 1)) lie on the field: `c0` at v0, gradients `gu`, `gv`.
 */
function onField(m: number, rest: number, kb: number, kc: number, c0: number, gu: number, gv: number): boolean {
  const ka = SLOPED_A[m]!;
  return ka !== 0 && (ka & ~KA_DROPS) === rest && SLOPED_B[m] === kb && SLOPED_C[m] === kc
    && (ka >>> KA_DROP & 15) === c0 && (ka >>> (KA_DROP + 4) & 15) === c0 + gu
    && (ka >>> (KA_DROP + 8) & 15) === c0 + gu + gv && (ka >>> (KA_DROP + 12) & 15) === c0 + gv;
}

/**
 * Writes one merged quad at full height (corners in 1/8 units): a water quad's four fluid data words from the keys
 * into the translucent pass, or a lava quad's four solid words (`LAVA_LAYER`, the face, the light, the drops in
 * `flags`) into the opaque pass; an up face split along the diagonal of lower summed drawn height (`splitV0V2` over
 * 9 − drop; a flat top ties to v0-v2).
 */
function emit(f: number, d: number, i: number, j: number, w: number, h: number, ka: number, kb: number, kc: number, b: MeshBuilder): void {
  QUAD_CORNERS(f, d, i, j, w, h, CORNERS);
  const flip = f === FACE_UP && !SPLIT_V0V2(
    9 - (ka >>> KA_DROP & 15), 9 - (ka >>> (KA_DROP + 4) & 15), 9 - (ka >>> (KA_DROP + 8) & 15), 9 - (ka >>> (KA_DROP + 12) & 15),
  );
  const pass = fluidWords(f, ka, kb, kc);
  if (LIST !== null) listQuad(LIST, pass, ka, kc, b);
  b.quad(pass, CORNERS, WORDS, flip);
}

/**
 * Writes one side strip (SP7a spec §6.2-§6.3): voxel (d, i, j)'s side quad with all four positions raised to the
 * voxel's top, its vertices lowered in the shader by their drops (water's `cornerDrop`, lava's `flags`; the bottom ones
 * by the neighbour's), split v0-v2.
 */
function emitStrip(f: number, d: number, i: number, j: number, ka: number, kb: number, kc: number, b: MeshBuilder): void {
  QUAD_CORNERS(f, d, i, j, 1, 1, CORNERS);
  const top = Math.max(CORNERS[1]!, CORNERS[4]!, CORNERS[7]!, CORNERS[10]!);
  CORNERS[1] = top;
  CORNERS[4] = top;
  CORNERS[7] = top;
  CORNERS[10] = top;
  const pass = fluidWords(f, ka, kb, kc);
  if (LIST !== null) listQuad(LIST, pass, ka, kc, b);
  b.quad(pass, CORNERS, WORDS, false);
}

/**
 * Fills `CAP` with the vertex drops of fluid voxel `v`'s cap through face `f` (header; SP7b spec §4.2): the up face at
 * `v`'s top corners (`cornerDropAt`, all 0 since `v` has the same fluid above), the down face 0; a side's bottom vertices
 * 0 and its top ones at `v`'s own corner drops (`drops`, its `DROPS` entry), or, when its strip toward the neighbour is
 * drawn (`strip`, `STRIP` filled), at the strip's bottom vertex on the same xz corner, so the cap ends where the strip
 * begins.
 */
function capDrops(
  blocks: Uint16Array, fluid: Uint8Array, f: number, v: number, ft: number, drops: number, strip: boolean, pass: Uint8Array, full: Uint8Array,
): void {
  for (let k = 0; k < 4; k++) {
    const fk = f * 4 + k;
    CAP[k] = f === FACE_UP ? cornerDropAt(blocks, fluid, v + CORNER_AT[CORNER_OF[fk]!]!, ft, pass, full)
      : f === FACE_DOWN || DROP_SHIFT_OF[fk] === 16 ? 0
        : strip ? STRIP[PARTNER[fk]!]! : drops >>> DROP_SHIFT_OF[fk]! & 15;
  }
}

/**
 * Writes one front cap (SP7b spec §4.2, D9): voxel (d, i, j)'s face `f` at full height, 1 × 1, its drops in key A (an
 * up face split as `emit`'s), `kc` the static quad's key C; listed with show = `show` (u's key or `REVEAL_ALWAYS`) and
 * hide = `hide` (t's key).
 */
function emitCap(f: number, d: number, i: number, j: number, ka: number, kb: number, kc: number, show: number, hide: number, b: MeshBuilder): void {
  QUAD_CORNERS(f, d, i, j, 1, 1, CORNERS);
  const flip = f === FACE_UP && !SPLIT_V0V2(
    9 - (ka >>> KA_DROP & 15), 9 - (ka >>> (KA_DROP + 4) & 15), 9 - (ka >>> (KA_DROP + 8) & 15), 9 - (ka >>> (KA_DROP + 12) & 15),
  );
  const pass = fluidWords(f, ka, kb, kc);
  const l = LIST!;
  if (l.n === l.pass.length) growList(l);
  const n = l.n;
  l.pass[n] = pass;
  l.quad[n] = b.quads(pass);
  l.show[n] = show;
  l.hide[n] = hide;
  l.n = n + 1;
  b.quad(pass, CORNERS, WORDS, flip);
}

/**
 * Lists the quad about to be appended to `pass` when its key C carries a reveal key (water's `kc >>> 13`, lava's `kc`,
 * each the key + 1; 0 for a static quad): its pass, its index in the pass, show = the key, hide = `REVEAL_NEVER`.
 */
function listQuad(l: RevealQuadList, pass: MeshPass, ka: number, kc: number, b: MeshBuilder): void {
  const key = ((ka & KA_LAVA) !== 0 ? kc : kc >>> 13) - 1;
  if (key < 0) return;
  if (l.n === l.pass.length) growList(l);
  const n = l.n;
  l.pass[n] = pass;
  l.quad[n] = b.quads(pass);
  l.show[n] = key;
  l.hide[n] = NEVER;
  l.n = n + 1;
}

/**
 * Fills `WORDS` with a quad's four data words from its keys and returns its pass: water's fluid words (pass 2), or
 * lava's solid words with each vertex's drop in `flags` (pass 0, SP7a spec §6.3).
 */
function fluidWords(f: number, ka: number, kb: number, kc: number): MeshPass {
  const lava = (ka & KA_LAVA) !== 0;
  const base = lava ? LAVA_BASE | f << S_FACE_SHIFT
    : (kc & 0x3FF) | f << FACE_SHIFT | (ka >>> KA_DEPTH & 15) << DEPTH_SHIFT | (kc >>> 10 & 7) << TINT_SHIFT;
  const skyShift = lava ? S_SKY_SHIFT : SKY_SHIFT;
  const blockShift = lava ? S_BLOCK_SHIFT : BLOCK_SHIFT;
  const dropShift = lava ? S_FLAGS_SHIFT : DROP_SHIFT;
  for (let k = 0; k < 4; k++) {
    const sky = kb >>> (4 * k) & 15;
    const blk = kb >>> (16 + 4 * k) & 15;
    const drop = ka >>> (KA_DROP + 4 * k) & 15;
    WORDS[k] = (base | sky << skyShift | blk << blockShift | drop << dropShift) >>> 0;
  }
  return lava ? PASS_LAVA : PASS_WATER;
}

/** Sections per column and the clamp of `depth`. */
const SECTIONS = 24;
const DEPTH_MAX = 15;
/**
 * The depth of every falling water voxel, and the least of standing water right over one (the lip of a fall): the tone
 * the user chose. A fall coloured by its length could jump between pale and navy when it broke or joined again.
 */
export const FALLING_DEPTH = 5;
/** The window `fluidDepths` reads per (x, z): 15 voxels below the section, its 16, and 15 above. */
const REACH = 15;
const WINDOW = REACH + 16 + REACH;
/** Per window voxel: 0 no water, 1 standing water (sources and flows), 2 falling water, 3 standing small water (bit 7). */
const COLUMN = new Uint8Array(WINDOW);

/** What `COLUMN` holds for a fluid byte: bit 0 set for standing water of either kind. */
const kindOf = (byte: number): number => (typeOf(byte) !== WATER ? 0 : isFalling(byte) ? 2 : finiteBit(byte) ? 3 : 1);

/**
 * The column y (0 … 383) of the first voxel that is not standing small water, from `y` on by steps of `d` (1 up, −1
 * down) in the (x, z) `col`; −1 or 384 past the column's end. It fetches each section it crosses once.
 */
function pastSmall(v: ColumnView, y: number, d: 1 | -1, col: number): number {
  for (let sy = y >> 4; sy >= 0 && sy < SECTIONS; sy += d) {
    const f = v.sectionFluid(sy);
    for (; y >> 4 === sy; y += d) {
      if (kindOf(typeof f === 'number' ? f : f[((y & 15) << 8) | col]!) !== 3) return y;
    }
  }
  return y;
}

/**
 * Whether small water right over column y `y` of the (x, z) `col` is on its way down: falling water there, or a dry
 * voxel the sim lets it fall into (passable, no fluid of either kind; SP7c spec §3.4 step 1). False under the floor.
 */
function opensUnder(v: ColumnView, y: number, col: number): boolean {
  if (y < 0) return false;
  const byte = v.fluid(col & 15, y + Y_MIN, col >> 4);
  return isFluid(byte) ? kindOf(byte) === 2 : PASSABLE(v.block(col & 15, y + Y_MIN, col >> 4));
}

/** Whether column y `y` of the (x, z) `col` holds standing water without bit 7. */
const standsWithoutBit = (v: ColumnView, y: number, col: number): boolean =>
  y < 16 * SECTIONS && kindOf(v.fluid(col & 15, y + Y_MIN, col >> 4)) === 1;

/**
 * Writes into `out` (4096, section-local `y·256 + z·16 + x`) the water depth of every voxel of section `sy` of the
 * centre column (SP4a spec §5.5; ruling P24): the length of the vertical run of standing water (not falling) that holds
 * the voxel, clamped to 15, and at least `FALLING_DEPTH` right over falling water; `FALLING_DEPTH` for a falling voxel,
 * whatever its fall's length; 0 for a voxel without water. Falling water ends a standing run.
 *
 * A run of small water only (bit 7 in every voxel) right over falling water takes exactly `FALLING_DEPTH`: it is a
 * packet coming down a shaft, full water under it keeps it from carrying the falling bit, and read as a standing
 * column it blinked dark blue. So does one right over a dry voxel water falls into (`opensUnder`): the same packet
 * stands over a fall at one step and over air at the next. Water that hangs there at rest reads so too, for its bytes
 * are a packet's: water that a paste, a cut or a move from before SP7e left hanging, or hanging water of a save from
 * before SP7c, until something touches it (SP7c D12, D38; since SP7e those edits wake it), and water outside the
 * simulated area, until it moves again. One voxel without the bit (permanent water, or a small lake's that nothing
 * has touched yet) keeps "at least" for the whole run, so the run has one depth.
 *
 * Only water counts (fluid type water): lava above or below ends a water run, and a lava voxel's depth is 0, which its
 * opaque face does not read. It reads the centre column's final fluid; below y −64 and above y 319 count as dry. Per
 * (x, z) one pass over the 46 voxels from 15 below the section to 15 above it: a run reaching the window's edge from
 * inside the section is at least 16 long, so the clamp makes it exact; only a run small throughout the window is
 * followed past an edge it reaches (`pastSmall`), so that every section holding a part of it answers alike. The state
 * is read only for the one voxel under such a run. A section whose own fluid is uniform 0 fills zeros and reads nothing
 * else.
 *
 * Returns whether any voxel of the section holds fluid, water or lava (SP4b spec §3.13, D27): false on the uniform-dry
 * return and when no voxel of the section holds fluid, so the mesh job skips `meshFluid` for a dry section and still
 * meshes a section that holds only lava.
 */
export function fluidDepths(nb: NeighborhoodReader, sy: number, out: Uint8Array): boolean {
  if ((sy | 0) !== sy || sy < 0 || sy >= SECTIONS) throw new RangeError(`fluidDepths: section ${sy} outside 0 … ${SECTIONS - 1}`);
  const v = nb.final(0, 0);
  if (v === null) throw new Error(`fluidDepths: column (${nb.cx}, ${nb.cz}) has no final set`);
  const own = v.sectionFluid(sy);
  if (typeof own === 'number' && !isFluid(own)) {
    out.fill(0);
    return false;
  }
  let wet = false;
  const below = sy > 0 ? v.sectionFluid(sy - 1) : 0;
  const above = sy < SECTIONS - 1 ? v.sectionFluid(sy + 1) : 0;
  for (let z = 0; z < 16; z++) {
    for (let x = 0; x < 16; x++) {
      const col = (z << 4) | x;
      // The window, bottom first: local y 1 … 15 of sy − 1, 0 … 15 of sy, 0 … 14 of sy + 1.
      for (let k = 0; k < WINDOW; k++) {
        const ly = k - REACH;
        const src = ly < 0 ? below : ly < 16 ? own : above;
        const byte = typeof src === 'number' ? src : src[((ly & 15) << 8) | col]!;
        COLUMN[k] = kindOf(byte);
        if (ly >= 0 && ly < 16 && isFluid(byte)) wet = true;
      }
      // Falling voxels get FALLING_DEPTH; each run [a, e) of standing water min(e − a, 15), at least FALLING_DEPTH right
      // over falling water, exactly that where the run is small water only, there or over a dry voxel water falls into.
      // Only the section's voxels are written.
      for (let k = REACH; k < REACH + 16;) {
        const o = ((k - REACH) << 8) | col;
        if ((COLUMN[k]! & 1) === 0) {
          out[o] = COLUMN[k] === 0 ? 0 : FALLING_DEPTH;
          k++;
          continue;
        }
        let a = k;
        while (a > 0 && (COLUMN[a - 1]! & 1) === 1) a--;
        let e = k + 1;
        while (e < WINDOW && (COLUMN[e]! & 1) === 1) e++;
        let small = true;
        for (let i = a; small && i < e; i++) small = COLUMN[i] === 3;
        const run = Math.min(e - a, DEPTH_MAX);
        const base = 16 * sy - REACH;
        const packet = small && opensUnder(v, a > 0 ? base + a - 1 : pastSmall(v, base - 1, -1, col), col)
          && (e < WINDOW || !standsWithoutBit(v, pastSmall(v, base + WINDOW, 1, col), col));
        const len = packet ? FALLING_DEPTH : a > 0 && COLUMN[a - 1] === 2 ? Math.max(run, FALLING_DEPTH) : run;
        const end = Math.min(e, REACH + 16);
        for (; k < end; k++) out[((k - REACH) << 8) | col] = len;
      }
    }
  }
  return wet;
}
