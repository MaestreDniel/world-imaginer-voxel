/**
 * The terrain shaders (SP4a spec §6.4, master §4.6) and the decode-debug shaders of the spike's exactness test (§1.2).
 * Terrain: tile × tint × faceShade × AO × lightmap(block, sky), then the fog, then three's colour-space chunk; no
 * Lambert and no sun term. The defines `TERRAIN_AO`, `SMOOTH_LIGHT`, `CUTOUT` and `GHOST` (SP5c) come from the material.
 * SP6a (spec §5.3): the vertex shader collapses every vertex while the X-ray is on (`xrayOn` 1), under `#ifndef
 * GHOST`, so the ghost (the same source with `GHOST`) is never collapsed. SP7a (spec §6.3, D26): a `LAVA_LAYER` vertex
 * holds its corner drop in `flags`, so the vertex shader lowers it by `flags` ninths of a block, as the water shader
 * does by `cornerDrop`.
 * SP8a (spec §4.3): the fragment shader takes the tile's coordinates and the block's cell from the position, and picks
 * the variant and the quarter turn from a hash of the cell, the GLSL twin of `core/placement.ts`. The vertex shader
 * shifts a crossed plant (faces 6 and 7) by the hash of its column (`CROSS_SHIFT_GLSL`).
 */
import { HASH_M1, HASH_M2, PLACEMENT_PERIOD } from '../../../core/placement';
import { TILE_ID } from '../../../core/tiles';
import { LAVA_LAYER } from '../../../mesh/greedy';
import { FLAG_GLOW, FLAG_HALF, FLAG_RANDOM_ROTATE } from '../../../mesh/tiles';
import { FIRST_LAYER } from '../../../textures/layers';
import { CLIMATE_POINTS } from '../../../textures/climateColors';
import { SLOW_VARIATION, TURN_MODE } from '../../../textures/look';
import { LINEAR_OF_BYTE } from '../../../textures/painters/core/palette';
import { FACE_DOWN, FACE_EAST, FACE_NORTH, FACE_SOUTH, FACE_UP, FACE_WEST } from '../../../world/blocks/kinds';
import type { MaterialVariant } from '../index';
import {
  COLLAPSED_GLSL, FOG_GLSL, FRAGMENT_OUTPUT, glslFloat, LIGHT_INTERP_GLSL, LIGHTMAP_GLSL, SKY_GLSL, vertexHead, vertexPlace,
} from './common.glsl';
import { packingGlsl } from './packing.glsl';

// The GLSL float literal moved to common.glsl.ts (the fluid fog's literals, SP7a); its importers still find it here.
export { glslFloat };
/** A GLSL `const float name[n]` array of `values`. */
export const floatArray = (name: string, values: readonly number[]): string =>
  `const float ${name}[${values.length}] = float[${values.length}](${values.map(glslFloat).join(', ')});`;

/** faceShade by `kinds.ts` face id: up 1, down 0.5, north and south 0.8, east and west 0.6 (master §4.6). */
export const FACE_SHADE: readonly number[] = (() => {
  const s: number[] = [];
  s[FACE_NORTH] = 0.8;
  s[FACE_SOUTH] = 0.8;
  s[FACE_EAST] = 0.6;
  s[FACE_WEST] = 0.6;
  s[FACE_UP] = 1;
  s[FACE_DOWN] = 0.5;
  return s;
})();

/** The unit normal by face id, as GLSL; none for the two sheets of a crossed plant, 6 and 7. */
const FACE_NORMAL: readonly string[] = (() => {
  const n: string[] = new Array<string>(8).fill('vec3(0.0)');
  n[FACE_NORTH] = 'vec3(0.0, 0.0, -1.0)';
  n[FACE_SOUTH] = 'vec3(0.0, 0.0, 1.0)';
  n[FACE_EAST] = 'vec3(1.0, 0.0, 0.0)';
  n[FACE_WEST] = 'vec3(-1.0, 0.0, 0.0)';
  n[FACE_UP] = 'vec3(0.0, 1.0, 0.0)';
  n[FACE_DOWN] = 'vec3(0.0, -1.0, 0.0)';
  return n;
})();

/** `cellHash` of `core/placement.ts`; `c` is already taken & 1023. */
const CELL_HASH_GLSL = `uint cellHash(ivec3 c) {
  uint h = uint(c.x) | uint(c.y) << 10u | uint(c.z) << 20u;
  h ^= h >> 16u;
  h *= ${HASH_M1}u;
  h ^= h >> 15u;
  h *= ${HASH_M2}u;
  h ^= h >> 16u;
  return h;
}
`;

/**
 * A crossed plant stands up to a quarter of a block off its block's middle (SP8a spec §4.6): `crossShift` of
 * `core/placement.ts`, from the hash of its block column, so all of a plant moves as one. It comes after `vTexPos`, which
 * keeps the tile's coordinates and the cell the block's own; `vertexPlace` has already placed the vertex, so it is placed
 * again.
 */
const CROSS_SHIFT_GLSL = `  if (pkS_face(data) >= 6u) {
    ivec2 at = ivec2(floor(worldPos4.xz)) + ivec2(originMod.xz);
    uint h = cellHash(ivec3(at.x, 0, at.y) & ${PLACEMENT_PERIOD - 1});
    worldPos4.xz += (vec2(float(h & 255u), float((h >> 8u) & 255u)) / 255.0 - 0.5) / 2.0;
    mvPos4 = viewMatrix * worldPos4;
    gl_Position = projectionMatrix * mvPos4;
  }
`;

/**
 * The tile read at `p` (SP8a spec §6): 'grad' turns the coordinates, and the gradients with them, so the level of detail
 * is the unturned tile's; 'layers' reads the layer stored ready-turned. The tile repeats, so −u stands for 1 − u, and one
 * turn, (u, v) → (v, 1 − u), shows `turnTile(rgba, 1)`.
 */
const GRAD = TURN_MODE === 'grad';
const TURNED_GLSL = GRAD
  ? 'vec2 turned(vec2 v, uint q) { return q == 0u ? v : q == 1u ? vec2(v.y, -v.x) : q == 2u ? -v : vec2(-v.y, v.x); }\n'
  : '';
const TILE_SAMPLE = GRAD
  ? 'textureGrad(albedo, vec3(turned(p, turn), layer), turned(dx, turn), turned(dy, turn))'
  : 'texture(albedo, vec3(p, layer + float((vVariants + 1u) * turn)))';

/**
 * The grass's side has another colour on the first row than on the last, which the repeating tile blends: a green line
 * along the block's lower edge from afar (SP8a spec §4.4). So each of its blocks is read half a texel off its upper and
 * lower edge, a texel of the coarser level in use, with the gradients of the `p` before it. The side is never turned.
 * The podzol's side is not read so: its first and last rows are both browns, close enough to leave no line, and its
 * litter is so thin that from aslant, where the coarser level is much coarser than the one read, it would be lost.
 * Under `TURN_MODE` 'grad' only: 'layers' samples without gradients of its own and keeps the line.
 */
const FRINGE_GLSL = GRAD
  ? `  vec2 dx = dFdx(p), dy = dFdy(p);
  if (vLayer == ${FIRST_LAYER[TILE_ID.grass_side]}u) {
    float e = min(0.25, exp2(ceil(max(0.0, log2(32.0 * max(length(dx), length(dy)))))) / 64.0);
    p.y = floor(p.y) + clamp(fract(p.y), e, 1.0 - e);
  }
`
  : '';

/** The meadow's grass and foliage in linear light: the colours that the tinted tiles are painted in. */
const MEADOW = [CLIMATE_POINTS[0]!.grass, CLIMATE_POINTS[0]!.foliage].map(
  (rgb) => `vec3(${rgb.map((b) => glslFloat(LINEAR_OF_BYTE[b]!)).join(', ')})`);

/**
 * `tintFactor` (SP8a spec §4.5): what a tinted pixel of the block column `xz` (modulo 1,024) is multiplied by, the
 * colour of its climate over the meadow's, and 1 without a tint. `slow`: the column's texel is read on every pixel and
 * left in `column`, whose alpha is the slow variation; else only where the vertex is tinted.
 */
export function tintGlsl(slow: boolean): string {
  const read = 'column = texelFetch(tintMap, xz, 0);\n';
  return `const vec3 MEADOW[2] = vec3[2](${MEADOW.join(', ')});
${slow ? 'vec4 column;\n' : ''}vec3 tintFactor(ivec2 xz) {
${slow ? `  ${read}` : ''}  if (vTint != 0u) {
${slow ? '' : `    vec4 ${read}`}    int kind = vTint == 1u ? 0 : 1;
    return texelFetch(climateMap, ivec3(ivec2(column.rg * 255.0 + 0.5), kind), 0).rgb / MEADOW[kind];
  }
  return vec3(1.0);
}
`;
}

/** The slow variation of the ground's brightness, ±5 % over 64 blocks, on every opaque pixel but lava's (SP8a spec §4.3). */
const SLOW_GLSL = SLOW_VARIATION
  ? `#ifndef CUTOUT\n  if (vLayer != ${LAVA_LAYER}u) color *= 1.0 + 0.05 * (column.a * 255.0 - 128.0) / 127.0;\n#endif\n`
  : '';

/** The AO factor by `ao2` (SP4a spec §5.3, 09's table). */
const AO_FACTOR = [1, 0.8, 0.6, 0.45] as const;

/**
 * The selection tool's ghost (SP5c spec §6.2, D25): its light is never below this, per channel, so the ghost, meshed
 * under open sky (sky 15), which the lightmap dims at night, stays visible then.
 */
export const GHOST_LIGHT_FLOOR = 0.6;

/**
 * The torches' half eighths and glow (SP8a spec §4.6), for the cutout material only: a side or a cap moves half an eighth
 * by its bits of `flags`, before anything reads the position, so the pixels stay on the grid; a flame's `vAo` is one over
 * its face's shade, which the fragment shader multiplies it by, so both its sheets are equally bright. The ghost keeps
 * the shade: it renames the faces when it is turned. Lava's `flags` are its corner drop.
 */
const TORCH_GLSL = `#ifdef CUTOUT
  bool one = (flags & ${FLAG_GLOW}u) != 0u, eight = (flags & ${FLAG_HALF}u) != 0u;
  if (!lava && vFace < 4u) {
    if (eight) p += (vFace & 1u) == 1u ? vec3(0.5, 0.0, 0.0) : vec3(0.0, 0.0, 0.5);
#ifndef GHOST
    if (one) vAo = (vFace & 1u) == 1u ? ${glslFloat(1 / FACE_SHADE[FACE_EAST]!)} : ${glslFloat(1 / FACE_SHADE[FACE_NORTH]!)};
#endif
  } else if (!lava && vFace == ${FACE_DOWN}u) p.xz += 0.5 * vec2(one, eight);
#endif
`;

/**
 * The terrain vertex shader: decodes the solid `data` word; layer, face, variants − 1, "may be turned" and tint flat,
 * sky, block and AO interpolated; a lava vertex (`LAVA_LAYER`) lowered by its `flags` ninths (positions are in 1/8-block
 * units, so a ninth is 8/9; SP7a spec §6.3), and so never turned; a torch's pieces by `TORCH_GLSL`. `vTexPos` is where
 * the tile and the block's cell are read. Without `GHOST`, every vertex is collapsed while the X-ray is on (SP6a spec
 * §5.3).
 */
export function terrainVertex(variant: MaterialVariant): string {
  return `${vertexHead(variant)}${LIGHT_INTERP_GLSL}
${packingGlsl()}
#ifndef GHOST${COLLAPSED_GLSL}#endif
in uint data;
uniform vec3 originMod;
flat out uint vLayer;
flat out uint vFace;
flat out uint vVariants;
flat out uint vTurn;
flat out uint vTint;
LIGHT_INTERP out float vSky;
LIGHT_INTERP out float vBlock;
out float vAo;
out vec3 vViewPos;
out vec3 vWorldPos;
out highp vec3 vTexPos;
${floatArray('AO_FACTOR', AO_FACTOR)}
${CELL_HASH_GLSL}void main() {
  vLayer = pkS_layer(data);
  vFace = pkS_face(data);
  vVariants = pkS_variants(data);
  vTint = pkS_tint(data);
  uint flags = pkS_flags(data);
  bool lava = pkS_layer(data) == ${LAVA_LAYER}u;
  vTurn = !lava && (flags & ${FLAG_RANDOM_ROTATE}u) != 0u ? 1u : 0u;
  vSky = float(pkS_sky(data));
  vBlock = float(pkS_block(data));
#ifdef TERRAIN_AO
  vAo = AO_FACTOR[pkS_ao(data)];
#else
  vAo = 1.0;
#endif
  vec3 p = position;
  if (lava) p.y -= float(flags) * (8.0 / 9.0);
${TORCH_GLSL}${vertexPlace(variant, 'p')}  vTexPos = worldPos4.xyz;
${CROSS_SHIFT_GLSL}  vViewPos = mvPos4.xyz;
  vWorldPos = worldPos4.xyz;
#ifndef GHOST
  if (xrayOn > 0.5) gl_Position = COLLAPSED;
#endif
}
`;
}

/**
 * The terrain fragment shader, shared by both variants; `CUTOUT` discards texels with alpha below 0.5.
 *
 * Where a block stands decides its look (SP8a spec §4.3). Its cell is the position a sixteenth of a block inwards, since
 * a face lies between two cells, plus the floating origin modulo 1,024 (`originMod`), so a rebase changes nothing. The
 * in-face coordinates run on across a merged quad and are never wrapped by hand, which would show a seam at every block.
 * A crossed plant's sheet (faces 6 and 7) spans six eighths of its block, so its tile is stretched over them, once.
 * An opaque tile's alpha is its tint mask, 128 for none and 255 for all of it; a cutout tile's is its hole, so the
 * cutout material tints whole texels. The tint, and the slow variation of the ground's brightness, come from the block
 * column's texel of the tint texture (`tintGlsl`).
 *
 * `GHOST` (SP5c spec §6.2, D25; with `CUTOUT`) is the selection tool's ghost: the mesh is turned by its object's
 * rotation, so the side face ids it was meshed with are remapped by the `ghostTurns` uniform (0-3; north → east →
 * south → west for each clockwise turn, up and down unchanged) before anything reads the face; a lying log's two barks
 * change places on up and down faces for odd turns; its light is floored at `GHOST_LIGHT_FLOOR` and its alpha is the
 * `ghostAlpha` uniform. It draws opaque tiles too, so its tint always follows the mask. Every ghost line sits inside
 * `#ifdef GHOST`: without it the source is the terrain's, unchanged.
 */
export const TERRAIN_FRAGMENT = `${FRAGMENT_OUTPUT}${LIGHT_INTERP_GLSL}
uniform sampler2DArray albedo;
uniform vec3 originMod;
uniform sampler2D tintMap;
uniform sampler2DArray climateMap;
#ifdef GHOST
uniform float ghostAlpha;
uniform uint ghostTurns;
const uint LOG = ${FIRST_LAYER[TILE_ID.oak_log]}u;
const uint LOG_TURNED = ${FIRST_LAYER[TILE_ID.oak_log_turned]}u;
#endif
${LIGHTMAP_GLSL}${SKY_GLSL}${FOG_GLSL}
flat in uint vLayer;
flat in uint vFace;
flat in uint vVariants;
flat in uint vTurn;
flat in uint vTint;
LIGHT_INTERP in float vSky;
LIGHT_INTERP in float vBlock;
in float vAo;
in vec3 vViewPos;
in vec3 vWorldPos;
in highp vec3 vTexPos;
${floatArray('FACE_SHADE', [...FACE_SHADE, 1, 1])}
const vec3 FACE_NORMAL[8] = vec3[8](${FACE_NORMAL.join(', ')});
${CELL_HASH_GLSL}${TURNED_GLSL}${tintGlsl(SLOW_VARIATION)}void main() {
#ifdef GHOST
  uint face = vFace < 4u ? (vFace + ghostTurns) % 4u : vFace;
#else
  uint face = vFace;
#endif
  vec3 n = FACE_NORMAL[face];
  ivec3 cell = (ivec3(floor(vTexPos - n / 16.0)) + ivec3(originMod)) & ${PLACEMENT_PERIOD - 1};
  uint h = cellHash(cell);
  vec2 p = face >= 6u ? vec2((fract(vTexPos.x) - 0.125) * (4.0 / 3.0), -vTexPos.y)
    : face >= 4u ? vTexPos.xz : (face & 1u) == 1u ? vec2(vTexPos.z, -vTexPos.y) : vec2(vTexPos.x, -vTexPos.y);
  uint first = vLayer;
#ifdef GHOST
  if (face >= 4u && (ghostTurns & 1u) == 1u) first = first == LOG ? LOG_TURNED : first == LOG_TURNED ? LOG : first;
#endif
  float layer = float(first + ((h & 0xffffu) * (vVariants + 1u) >> 16u));
  uint turn = vTurn * (h >> 30u);
${FRINGE_GLSL}  vec4 base = ${TILE_SAMPLE};
#ifdef CUTOUT
  if (base.a < 0.5) discard;
#endif
  float weight = clamp((base.a * 255.0 - 128.0) / 127.0, 0.0, 1.0);
#ifndef GHOST
#ifdef CUTOUT
  weight = 1.0;
#endif
#endif
  if (vTint == 0u) weight = 0.0;
  vec3 color = base.rgb * mix(vec3(1.0), tintFactor(cell.xz), weight);
${SLOW_GLSL}#ifdef GHOST
  color *= FACE_SHADE[face] * vAo * max(lightmapAt(vBlock, vSky), vec3(${glslFloat(GHOST_LIGHT_FLOOR)}));
  gl_FragColor = vec4(applyFog(color, vViewPos, vWorldPos), ghostAlpha);
#else
  color *= FACE_SHADE[face] * vAo * lightmapAt(vBlock, vSky);
  gl_FragColor = vec4(applyFog(color, vViewPos, vWorldPos), 1.0);
#endif
  #include <colorspace_fragment>
}
`;

/** The decode-debug vertex shader: placed like terrain, it passes the raw `data` word flat. */
export function decodeDebugVertex(variant: MaterialVariant): string {
  return `${vertexHead(variant)}
in uint data;
flat out uint vData;
void main() {
  vData = data;
${vertexPlace(variant, 'position')}}
`;
}

/**
 * The decode-debug fragment shader: the `data` word's 4 bytes, low byte first, as RGBA (exact in an RGBA8 target);
 * written to `pc_fragColor` directly, with no colour-space chunk (ruling P14).
 */
export const DECODE_DEBUG_FRAGMENT = `${FRAGMENT_OUTPUT}
flat in uint vData;
void main() {
  uvec4 bytes = uvec4(vData, vData >> 8u, vData >> 16u, vData >> 24u) & 255u;
  pc_fragColor = vec4(bytes) / 255.0;
}
`;
