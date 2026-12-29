import v8 from 'node:v8';
import { runInNewContext } from 'node:vm';
import {
  AdditiveBlending, ClampToEdgeWrapping, Color, DataArrayTexture, DataTexture, DoubleSide, GLSL3, NearestFilter, NoColorSpace,
  SRGBColorSpace, Vector3, type ShaderMaterial,
} from 'three';
import { describe, expect, test } from 'vitest';
import { skyColors, sunDirection } from '../../src/daynight/dayNight';
import { createClimateMap } from '../../src/render/climateMap';
import { FLUID_FOG_GLSL, FOG_GLSL } from '../../src/render/materials/glsl/common.glsl';
import { cellHash, HASH_M1, HASH_M2 } from '../../src/core/placement';
import { TILE_ID, TILE_NAMES } from '../../src/core/tiles';
import { LAVA_LAYER } from '../../src/mesh/greedy';
import { FLAG_GLOW, FLAG_HALF, FLAG_RANDOM_ROTATE, LAYER_BITS } from '../../src/mesh/tiles';
import { PACK_LAYOUT } from '../../src/mesh/packing';
import { packingGlsl } from '../../src/render/materials/glsl/packing.glsl';
import { FACE_SHADE, GHOST_LIGHT_FLOOR, glslFloat, TERRAIN_FRAGMENT, terrainVertex, tintGlsl } from '../../src/render/materials/glsl/terrain.glsl';
import { createMaterialSystem, fogRange, type MaterialSystem, type MaterialVariant } from '../../src/render/materials/index';
import { GHOST_ALPHA, originModOf, XRAY_FLUID_MIX } from '../../src/render/materials/uniforms';
import { XRAY_BIOME_COLORS, XRAY_COLORS, XRAY_FLUID_COLORS } from '../../src/render/xrayPalette';
import { FACE_DOWN, FACE_EAST, FACE_NORTH, FACE_SOUTH, FACE_UP, FACE_WEST } from '../../src/world/blocks/kinds';
import type { FrameState } from '../../src/render/frameState';
import { createFlatColorArray } from '../../src/render/textureArray';
import { climateMaps } from '../../src/textures/climateColors';
import { FIRST_LAYER, LAYER_COUNT, LAYER_TILE, mayTurn, TILE_INFO } from '../../src/textures/layers';
import { SLOW_VARIATION, TURN_MODE } from '../../src/textures/look';
import { buildTiles, flatTiles } from '../../src/textures/paint';
import { LINEAR_OF_BYTE } from '../../src/textures/painters/core/palette';
import { turnTile } from '../../src/textures/painters/core/sheet';
import {
  FLUID_FOG_L_LAVA, FLUID_FOG_L_WATER, FLUID_FOG_SHARPNESS, FLUID_FOG_TINT,
} from '../../src/render/fogMath';
import { allocationOver, expectAtRest, N } from './fixtures/heapGrowth';

const ALBEDO = createFlatColorArray();
const system = (variant: MaterialVariant, ao = true, smoothLight = true): MaterialSystem =>
  createMaterialSystem({ variant, ao, smoothLight }, ALBEDO);
const SYSTEMS = { batch: system('batch'), mesh: system('mesh') } as const;
const VARIANTS = ['batch', 'mesh'] as const;

const all = (m: MaterialSystem): Record<string, ShaderMaterial> => ({
  terrainOpaque: m.terrainOpaque, terrainCutout: m.terrainCutout, water: m.water, sky: m.sky, decodeDebug: m.decodeDebug,
  ghost: m.ghost, xray: m.xray,
});
/** The terrain and water materials: the ones with a batched and a RegionMesh variant. */
const terrainAndWater = (m: MaterialSystem): ShaderMaterial[] => [m.terrainOpaque, m.terrainCutout, m.water];

const FRAME: FrameState = { t: 1 / 12, brightness: 0.3, eyeSky: 15, rd: 12, fogBand: 64, nightVision: 0, seconds: 0, eyeFluid: 0, stepS: 0 };

/** The index of the `#endif` that closes the conditional block opened at `start` (nested blocks skipped). */
function blockEnd(src: string, start: number): number {
  const directive = /^\s*#(if|ifdef|ifndef|endif)\b/gm;
  directive.lastIndex = start;
  let depth = 0;
  for (let m = directive.exec(src); m; m = directive.exec(src)) {
    depth += m[1] === 'endif' ? -1 : 1;
    if (depth === 0) return m.index + m[0].indexOf('#');
  }
  return -1;
}

/**
 * `src` as the preprocessor sees it with `GHOST` defined or not: the `#ifdef GHOST` / `#ifndef GHOST` blocks resolved
 * (their `#else` honoured) and their directive lines dropped; every other line, directives included, kept as written.
 */
function resolveGhost(src: string, ghost: boolean): string {
  const frames: Array<{ ghost: boolean; on: boolean }> = [];
  const out: string[] = [];
  for (const line of src.split('\n')) {
    const d = /^\s*#(\w+)\s*(\w*)/.exec(line);
    const kind = d?.[1];
    if (kind === 'ifdef' || kind === 'ifndef' || kind === 'if') {
      const isGhost = kind !== 'if' && d![2] === 'GHOST';
      frames.push({ ghost: isGhost, on: !isGhost || (kind === 'ifdef') === ghost });
      if (isGhost) continue;
    } else if (kind === 'else' || kind === 'elif' || kind === 'endif') {
      const top = frames[frames.length - 1]!;
      if (kind === 'endif') frames.pop();
      if (top.ghost) {
        expect(kind, 'no #elif in a GHOST block').not.toBe('elif');
        if (kind === 'else') top.on = !top.on;
        continue;
      }
    }
    if (frames.every((f) => f.on)) out.push(line);
  }
  expect(frames, 'every conditional block is closed').toEqual([]);
  return out.join('\n');
}

describe('materials v1 (SP4a spec §6.4-§6.6)', () => {
  test('every material is a GLSL3 ShaderMaterial', () => {
    for (const v of VARIANTS) {
      for (const [name, m] of Object.entries(all(SYSTEMS[v]))) {
        expect(m.glslVersion, `${v} ${name}`).toBe(GLSL3);
        expect(m.isShaderMaterial, `${v} ${name}`).toBe(true);
      }
      expect(SYSTEMS[v].variant).toBe(v);
    }
  });

  test('batch terrain and water vertex shaders contain both batching includes; mesh ones #define REGION_MESH and neither', () => {
    for (const m of terrainAndWater(SYSTEMS.batch)) {
      expect(m.vertexShader).toContain('#include <batching_pars_vertex>');
      expect(m.vertexShader).toContain('#include <batching_vertex>');
      expect(m.vertexShader).not.toContain('#define REGION_MESH');
    }
    for (const m of terrainAndWater(SYSTEMS.mesh)) {
      expect(m.vertexShader).toContain('#define REGION_MESH');
      expect(m.vertexShader).not.toContain('batching_pars_vertex');
      expect(m.vertexShader).not.toContain('batching_vertex');
    }
  });

  test('terrain and water fragments contain the colour-space chunk and length(viewPos); decodeDebug has no colour-space chunk', () => {
    for (const v of VARIANTS) {
      for (const m of terrainAndWater(SYSTEMS[v])) {
        expect(m.fragmentShader).toContain('#include <colorspace_fragment>');
        expect(m.fragmentShader).toContain('length(viewPos)');
      }
      expect(SYSTEMS[v].decodeDebug.fragmentShader).not.toContain('colorspace_fragment');
      expect(SYSTEMS[v].decodeDebug.fragmentShader).not.toContain('linearToOutputTexel');
    }
  });

  test('every fragment shader declares pc_fragColor (ruling P14)', () => {
    for (const v of VARIANTS) {
      for (const [name, m] of Object.entries(all(SYSTEMS[v]))) {
        expect(m.fragmentShader, `${v} ${name}`).toContain('layout(location = 0) out highp vec4 pc_fragColor;');
      }
    }
  });

  test('terrain and water define gl_FragColor as pc_fragColor before the colour-space chunk (ruling P14)', () => {
    for (const v of VARIANTS) {
      for (const m of terrainAndWater(SYSTEMS[v])) {
        const define = m.fragmentShader.indexOf('#define gl_FragColor pc_fragColor');
        expect(define).toBeGreaterThanOrEqual(0);
        expect(define).toBeLessThan(m.fragmentShader.indexOf('#include <colorspace_fragment>'));
      }
    }
  });

  test('terrain and water look the lightmap up through lightmapAt, the fog at (block 0, eyeSky) (ruling P15)', () => {
    for (const v of VARIANTS) {
      for (const m of terrainAndWater(SYSTEMS[v])) {
        expect(m.fragmentShader).toContain('lightmapAt(');
        expect(m.fragmentShader).toContain('lightmapAt(0.0, eyeSky)');
        expect(m.fragmentShader).toContain('vec3 lightmapAt(float block, float sky)');
        expect(m.fragmentShader).toContain('texture(lightmap, (vec2(block, sky) + 0.5) / 16.0).rgb');
      }
    }
  });

  test('the fog colour is the sky gradient towards the horizon, without the sun disc or glow (final review B-M1)', () => {
    for (const v of VARIANTS) {
      for (const m of terrainAndWater(SYSTEMS[v])) {
        const src = m.fragmentShader;
        const fog = src.slice(src.indexOf('vec3 applyFog('), src.indexOf('\n}', src.indexOf('vec3 applyFog(')));
        expect(fog).toContain('vec3 fogColor = skyGradient(horizonDir) * lightmapAt(0.0, eyeSky);');
        expect(fog).not.toContain('skyColor(');
        expect(fog).not.toContain('SUN_');
      }
      // The sky dome keeps the disc and the glow, over the same gradient.
      const sky = SYSTEMS[v].sky.fragmentShader;
      const body = sky.slice(sky.indexOf('vec3 skyColor('), sky.indexOf('\n}', sky.indexOf('vec3 skyColor(')));
      expect(body).toContain('vec3 c = skyGradient(dir);');
      expect(body).toContain('SUN_GLOW_COLOR');
      expect(body).toContain('SUN_COLOR');
    }
  });

  test('every shader that decodes contains packingGlsl() verbatim', () => {
    for (const v of VARIANTS) {
      for (const m of terrainAndWater(SYSTEMS[v])) {
        expect(m.vertexShader).toContain(packingGlsl());
        expect(m.vertexShader).toContain('in uint data;');
      }
    }
  });

  test('the water material is transparent, writes depth, is double-sided, and its alpha uniform is 0.72', () => {
    for (const v of VARIANTS) {
      const w = SYSTEMS[v].water;
      expect(w.transparent).toBe(true);
      expect(w.depthWrite).toBe(true);
      expect(w.side).toBe(DoubleSide);
      expect(w.uniforms['alpha']!.value).toBe(0.72);
      expect(w.vertexShader).toContain('cornerDrop');
    }
  });

  test('the water colours are the sRGB shallow and deep colours converted to linear on the CPU', () => {
    const w = SYSTEMS.batch.water;
    const linear = (r: number, g: number, b: number) => new Color().setRGB(r / 255, g / 255, b / 255, SRGBColorSpace);
    expect((w.uniforms['waterShallow']!.value as Color).equals(linear(64, 128, 230))).toBe(true);
    expect((w.uniforms['waterDeep']!.value as Color).equals(linear(16, 40, 96))).toBe(true);
    expect((w.uniforms['waterShallow']!.value as Color).r).toBeLessThan(64 / 255);
  });

  test('the sky writes no depth and sits at the far plane; the cutout pass is double-sided', () => {
    for (const v of VARIANTS) {
      const m = SYSTEMS[v];
      expect(m.sky.depthWrite).toBe(false);
      expect(m.sky.vertexShader).toContain('gl_Position = vec4(position.xy, 1.0, 1.0)');
      expect(m.terrainCutout.side).toBe(DoubleSide);
      expect(m.terrainCutout.defines['CUTOUT']).toBeDefined();
      expect(m.terrainOpaque.defines['CUTOUT']).toBeUndefined();
    }
  });

  test('the cutout pass is drawn a hair nearer, so a leaf wins over the water on its plane (SP8a spec §4.6); the opaque pass and the ghost are not', () => {
    for (const v of VARIANTS) {
      const m = SYSTEMS[v];
      expect(m.terrainCutout.polygonOffset, v).toBe(true);
      expect(m.terrainCutout.polygonOffsetFactor, v).toBe(-1 / 8);
      expect(m.terrainCutout.polygonOffsetUnits, v).toBe(-1);
      for (const other of [m.terrainOpaque, m.ghost]) expect(other.polygonOffset, `${v} ${other.name}`).toBe(false);
    }
  });

  test('ao and smoothLight become defines of the terrain and water materials', () => {
    const on = system('batch', true, true);
    const off = system('batch', false, false);
    expect(on.terrainOpaque.defines['TERRAIN_AO']).toBeDefined();
    expect(on.terrainOpaque.defines['SMOOTH_LIGHT']).toBeDefined();
    expect(on.water.defines['SMOOTH_LIGHT']).toBeDefined();
    expect(off.terrainOpaque.defines['TERRAIN_AO']).toBeUndefined();
    expect(off.terrainOpaque.defines['SMOOTH_LIGHT']).toBeUndefined();
    expect(off.water.defines['SMOOTH_LIGHT']).toBeUndefined();
  });

  test('fogRange: end (rd − 1)·16, start 64 blocks before, never below 0, written into out (SP4b spec §6.3, D17)', () => {
    const out = { start: -1, end: -1 };
    expect(fogRange(12, 64, out)).toBe(out);
    expect(out).toEqual({ start: 112, end: 176 });
    expect(fogRange(8, 64, out)).toEqual({ start: 48, end: 112 });
    expect(fogRange(4, 64, out)).toEqual({ start: 0, end: 48 });
  });

  test('setFrameUniforms at rd 12: the fog spans 112-176; no edge, edgeFadeStart or edgeCentre uniform on any material', () => {
    const m = system('batch');
    m.setFrameUniforms(FRAME);
    const u = m.terrainOpaque.uniforms;
    expect(u['fogStart']!.value).toBe(112);
    expect(u['fogEnd']!.value).toBe(176);
    for (const v of VARIANTS) {
      for (const [name, mat] of Object.entries(all(SYSTEMS[v]))) {
        for (const gone of ['edge', 'edgeFadeStart', 'edgeCentre']) expect(mat.uniforms[gone], `${v} ${name} ${gone}`).toBeUndefined();
      }
    }
  });

  test('the GLSL has no edge term (SP4b spec §6.2)', () => {
    const at = FOG_GLSL.indexOf('vec3 applyFog(');
    expect(at).toBeGreaterThanOrEqual(0);
    expect(FOG_GLSL).not.toContain('edge');
    for (const v of VARIANTS) {
      for (const [name, mat] of Object.entries(all(SYSTEMS[v]))) {
        expect(mat.vertexShader + mat.fragmentShader, `${v} ${name}`).not.toMatch(/edge/i);
      }
    }
  });

  test('setFrameUniforms({ …, eyeSky: 7 }) sets the eyeSky uniform to 7 (ruling P15)', () => {
    const m = system('mesh');
    m.setFrameUniforms({ ...FRAME, eyeSky: 7 });
    expect(m.terrainOpaque.uniforms['eyeSky']!.value).toBe(7);
    expect(m.water.uniforms['eyeSky']!.value).toBe(7);
  });

  test('every material shares one uniform object per name, so one update reaches all of them', () => {
    const m = system('batch');
    for (const name of ['lightmap', 'fogStart', 'fogEnd', 'eyeSky', 'skyZenith', 'skyHorizon', 'sunDir']) {
      expect(m.water.uniforms[name], name).toBe(m.terrainOpaque.uniforms[name]);
      expect(m.terrainCutout.uniforms[name], name).toBe(m.terrainOpaque.uniforms[name]);
    }
    for (const name of ['skyZenith', 'skyHorizon', 'sunDir']) expect(m.sky.uniforms[name], name).toBe(m.terrainOpaque.uniforms[name]);
    expect(m.water.uniforms['albedo']).toBeUndefined();
    expect(m.terrainCutout.uniforms['albedo']).toBe(m.terrainOpaque.uniforms['albedo']);
  });

  test('tintMap is in the uniforms of the opaque, cutout and ghost materials, and in none of water, sky or X-ray (SP8a spec §4.5)', () => {
    for (const v of VARIANTS) {
      const m = SYSTEMS[v];
      const u = m.terrainOpaque.uniforms['tintMap']!;
      expect(u, v).toBeDefined();
      for (const t of [m.terrainCutout, m.ghost]) expect(t.uniforms['tintMap'], `${v} ${t.name}`).toBe(u);
      for (const t of [m.water, m.sky, m.xray]) expect(t.uniforms['tintMap'], `${v} ${t.name}`).toBeUndefined();
      // Without `maps`, one texel of the meadow, not a square of 4 MB.
      const { image, colorSpace } = u.value as DataTexture;
      expect([image.width, image.height, ...(image.data as Uint8Array)]).toEqual([1, 1, 128, 80, 0, 128]);
      expect(colorSpace).toBe(NoColorSpace);
    }
  });

  test('climateMap is in the uniforms of the opaque, cutout and ghost materials, and in none of water, sky or X-ray (SP8a spec §4.5)', () => {
    for (const v of VARIANTS) {
      const m = SYSTEMS[v];
      const u = m.terrainOpaque.uniforms['climateMap']!;
      expect(u, v).toBeDefined();
      for (const t of [m.terrainCutout, m.ghost]) expect(t.uniforms['climateMap'], `${v} ${t.name}`).toBe(u);
      for (const t of [m.water, m.sky, m.xray]) expect(t.uniforms['climateMap'], `${v} ${t.name}`).toBeUndefined();
      // Without `maps`, one texel a layer, the meadow's grass and foliage, not two maps of 256 KB.
      const { image, colorSpace } = u.value as DataArrayTexture;
      expect([image.width, image.height, image.depth, ...(image.data as Uint8Array)]).toEqual([1, 1, 2, 95, 159, 53, 255, 74, 126, 42, 255]);
      expect(colorSpace).toBe(SRGBColorSpace);
    }
  });

  test('the climate map: sRGB, nearest, clamped, without mipmaps, 524,288 bytes', () => {
    const { texture: t, bytes, dispose } = createClimateMap();
    expect([t.image.width, t.image.height, t.image.depth]).toEqual([256, 256, 2]);
    expect(Buffer.from(climateMaps()).equals(t.image.data as Uint8Array)).toBe(true);
    expect(bytes).toBe(524_288);
    expect(t.colorSpace).toBe(SRGBColorSpace);
    expect([t.magFilter, t.minFilter]).toEqual([NearestFilter, NearestFilter]);
    expect([t.wrapS, t.wrapT]).toEqual([ClampToEdgeWrapping, ClampToEdgeWrapping]);
    expect(t.generateMipmaps).toBe(false);
    // three sends nothing while `version` is 0.
    expect(t.version).toBe(1);
    let freed = 0;
    t.addEventListener('dispose', () => { freed++; });
    dispose();
    expect(freed).toBe(1);
  });

  test('the maps it is given are the ones drawn, and stay their owner\'s; the stand-ins go with the materials', () => {
    const own = { tintMap: new DataTexture(new Uint8Array(4), 1, 1), climateMap: new DataArrayTexture(new Uint8Array(8), 1, 1, 2) };
    let freed = 0;
    for (const t of Object.values(own)) t.addEventListener('dispose', () => { freed++; });
    const given = createMaterialSystem({ variant: 'mesh', ao: true, smoothLight: true }, ALBEDO, own);
    for (const [name, t] of Object.entries(own)) expect(given.terrainOpaque.uniforms[name]!.value, name).toBe(t);
    given.dispose();
    expect(freed).toBe(0);

    const m = system('mesh');
    for (const name of Object.keys(own)) {
      (m.terrainOpaque.uniforms[name]!.value as DataTexture).addEventListener('dispose', () => { freed++; });
    }
    m.dispose();
    expect(freed).toBe(2);
  });

  test('setFrameUniforms writes the sky stops in linear and the sun direction of t', () => {
    const m = system('batch');
    const t = 0.4;
    m.setFrameUniforms({ ...FRAME, t });
    const { zenith, horizon } = skyColors(t);
    const u = m.sky.uniforms;
    expect((u['skyZenith']!.value as Color).equals(new Color().setRGB(...zenith, SRGBColorSpace))).toBe(true);
    expect((u['skyHorizon']!.value as Color).equals(new Color().setRGB(...horizon, SRGBColorSpace))).toBe(true);
    const sun = sunDirection(t);
    expect(u['sunDir']!.value.toArray().map((x: number, i: number) => x - sun[i]!).every((d: number) => Math.abs(d) < 1e-12)).toBe(true);
  });

  test('setFrameUniforms rebuilds the lightmap only when the time or the brightness changes', () => {
    const m = system('batch');
    const tex = m.lightmap.texture;
    m.setFrameUniforms(FRAME);
    const v1 = tex.version;
    const noon = Array.from(tex.image.data as Uint8Array);
    m.setFrameUniforms(FRAME);
    expect(tex.version).toBe(v1);
    m.setFrameUniforms({ ...FRAME, t: 0.75 });
    expect(tex.version).toBeGreaterThan(v1);
    expect(Array.from(tex.image.data as Uint8Array)).not.toEqual(noon);
    const v2 = tex.version;
    m.setFrameUniforms({ ...FRAME, t: 0.75, brightness: 1 });
    expect(tex.version).toBeGreaterThan(v2);
  });

  test('the albedo uniform keeps SRGBColorSpace and the lightmap NoColorSpace', () => {
    for (const v of VARIANTS) {
      const u = SYSTEMS[v].terrainOpaque.uniforms;
      expect(u['albedo']!.value).toBe(ALBEDO);
      expect(u['albedo']!.value.colorSpace).toBe(SRGBColorSpace);
      expect(u['lightmap']!.value).toBe(SYSTEMS[v].lightmap.texture);
      expect(u['lightmap']!.value.colorSpace).toBe(NoColorSpace);
    }
  });

  test('the face shade follows kinds.ts face ids: N/S 0.8, E/W 0.6, up 1, down 0.5', () => {
    // Then the two sheets of a crossed plant, 6 and 7, unshaded (SP8a spec §4.6).
    expect(SYSTEMS.batch.terrainOpaque.fragmentShader).toContain('const float FACE_SHADE[8] = float[8](0.8, 0.6, 0.8, 0.6, 1.0, 0.5, 1.0, 1.0);');
    expect(SYSTEMS.batch.terrainOpaque.vertexShader).toContain('const float AO_FACTOR[4] = float[4](1.0, 0.8, 0.6, 0.45);');
  });

  test('the solid word\'s last bits are the tile\'s variants (SP8a spec §4.2): no shader reads a frame, and CUTOUT discards by alpha alone', () => {
    expect(packingGlsl()).toContain('pkS_variants');
    expect(packingGlsl()).not.toContain('pkS_frame');
    for (const v of VARIANTS) {
      for (const [name, m] of Object.entries(all(SYSTEMS[v]))) {
        expect(m.vertexShader + m.fragmentShader, `${v} ${name}`).not.toMatch(/vFrame|pkS_frame/);
      }
      for (const m of [SYSTEMS[v].terrainOpaque, SYSTEMS[v].terrainCutout]) {
        const src = m.fragmentShader;
        const start = src.indexOf('#ifdef CUTOUT');
        expect(src.slice(start, blockEnd(src, start))).toBe('#ifdef CUTOUT\n  if (base.a < 0.5) discard;\n');
        expect(src.split('discard')).toHaveLength(2);
      }
    }
  });

  test('lava (SP7a spec §6.3, D26): the terrain vertex shader lowers a vertex by flags · 8/9 only under the LAVA_LAYER test, as the water shader by cornerDrop', () => {
    expect(LAVA_LAYER).toBe(FIRST_LAYER[TILE_ID.lava]);
    const lava = `bool lava = pkS_layer(data) == ${LAVA_LAYER}u;`;
    const lower = 'if (lava) p.y -= float(flags) * (8.0 / 9.0);';
    for (const v of VARIANTS) {
      expect(terrainVertex(v)).toContain(lower);
      for (const m of [SYSTEMS[v].terrainOpaque, SYSTEMS[v].terrainCutout, SYSTEMS[v].ghost]) {
        const src = m.vertexShader;
        // The one subtraction, under the layer test, before the placement reads p; the flags are read once.
        expect(src.split('* (8.0 / 9.0)')).toHaveLength(2);
        expect(src.split('pkS_flags(data)')).toHaveLength(2);
        expect(src).toContain('uint flags = pkS_flags(data);');
        const at = src.indexOf(lower);
        expect(src.indexOf(lava)).toBeGreaterThanOrEqual(0);
        expect(at).toBeGreaterThan(src.indexOf(lava));
        expect(at).toBeGreaterThan(src.indexOf('vec3 p = position;'));
        expect(src.indexOf('vec4 local = vec4(p, 1.0);')).toBeGreaterThan(at);
        expect(src).not.toContain('vec4 local = vec4(position, 1.0);');
      }
      // The water shader keeps its own drop, the decode-debug shader none.
      expect(SYSTEMS[v].water.vertexShader).toContain('vec3 p = vec3(position.x, position.y - cornerDrop * (8.0 / 9.0), position.z);');
      expect(SYSTEMS[v].decodeDebug.vertexShader).not.toContain('8.0 / 9.0');
    }
  });

  test('the torch (SP8a spec §4.6): on the cutout material the vertex shader moves a side or a cap half an eighth by two bits of flags, and a flame drops its face\'s shade, but not on the ghost', () => {
    const block = `#ifdef CUTOUT
  bool one = (flags & ${FLAG_GLOW}u) != 0u, eight = (flags & ${FLAG_HALF}u) != 0u;
  if (!lava && vFace < 4u) {
    if (eight) p += (vFace & 1u) == 1u ? vec3(0.5, 0.0, 0.0) : vec3(0.0, 0.0, 0.5);
#ifndef GHOST
    if (one) vAo = (vFace & 1u) == 1u ? ${glslFloat(1 / FACE_SHADE[FACE_EAST]!)} : ${glslFloat(1 / FACE_SHADE[FACE_NORTH]!)};
#endif
  } else if (!lava && vFace == ${FACE_DOWN}u) p.xz += 0.5 * vec2(one, eight);
#endif
`;
    // The two shades it cancels hold for the opposite faces too.
    expect([FACE_SHADE[FACE_WEST], FACE_SHADE[FACE_SOUTH]]).toEqual([FACE_SHADE[FACE_EAST], FACE_SHADE[FACE_NORTH]]);
    for (const v of VARIANTS) {
      for (const m of [SYSTEMS[v].terrainOpaque, SYSTEMS[v].terrainCutout, SYSTEMS[v].ghost]) {
        const src = m.vertexShader;
        expect(src.split(block), 'the block, once').toHaveLength(2);
        const at = src.indexOf(block);
        expect(at).toBeGreaterThan(src.indexOf('if (lava) p.y -= float(flags) * (8.0 / 9.0);'));
        expect(src.indexOf('vec4 local = vec4(p, 1.0);')).toBeGreaterThan(at + block.length - 1);
        // The AO is written before it, so the flame's factor stands.
        expect(src.lastIndexOf('vAo = AO_FACTOR[pkS_ao(data)];')).toBeLessThan(at);
      }
      expect(SYSTEMS[v].terrainOpaque.defines['CUTOUT'], 'the opaque terrain has none of it').toBeUndefined();
      expect(resolveGhost(terrainVertex(v), true)).not.toContain('if (one) vAo');
      expect(resolveGhost(terrainVertex(v), false)).toContain('if (one) vAo');
    }
    // The tiles' own bits leave the two free: only the box mesher writes them, and lava's flags are a height.
    for (const word of LAYER_BITS) expect((word >>> PACK_LAYOUT.solid.flags.offset) & (FLAG_GLOW | FLAG_HALF)).toBe(0);
  });

  test('dispose frees every material and the lightmap, not the albedo it was given', () => {
    const m = system('mesh');
    const disposed: string[] = [];
    for (const [name, mat] of Object.entries(all(m))) mat.addEventListener('dispose', () => disposed.push(name));
    m.lightmap.texture.addEventListener('dispose', () => disposed.push('lightmap'));
    ALBEDO.addEventListener('dispose', () => disposed.push('albedo'));
    m.dispose();
    expect(disposed.sort()).toEqual(['decodeDebug', 'ghost', 'lightmap', 'sky', 'terrainCutout', 'terrainOpaque', 'water', 'xray']);
  });
});

describe('the terrain shader places, varies and turns the tiles (SP8a spec §4.3)', () => {
  const TERRAIN = (m: MaterialSystem): ShaderMaterial[] => [m.terrainOpaque, m.terrainCutout, m.ghost];

  test('Review Focus 2: a block keeps its hash when the floating origin moves, also below zero', () => {
    for (const world of [-1, -1025, 511, 512, 1535]) for (const origin of [-1024, 0, 512, 1024]) {
      const local = world - origin;
      expect(cellHash(local + originModOf(origin), 70, local + originModOf(origin)), `${world} from ${origin}`).toBe(cellHash(world, 70, world));
    }
    expect([-1024, -512, 0, 512, 1536].map(originModOf)).toEqual([0, 512, 0, 512, 512]);
  });

  test('the GLSL holds the constants of core/placement.ts', () => {
    expect(TERRAIN_FRAGMENT).toContain(`h *= ${HASH_M1}u;`);
    expect(TERRAIN_FRAGMENT).toContain(`h *= ${HASH_M2}u;`);
    expect(TERRAIN_FRAGMENT).toContain('(ivec3(floor(vTexPos - n / 16.0)) + ivec3(originMod)) & 1023');
    // `cellHash`, its shifts too, then `variantOf` and `turnsOf`.
    expect(TERRAIN_FRAGMENT).toContain(`  h ^= h >> 16u;\n  h *= ${HASH_M1}u;\n  h ^= h >> 15u;\n  h *= ${HASH_M2}u;\n  h ^= h >> 16u;\n  return h;\n`);
    expect(TERRAIN_FRAGMENT).toContain('  float layer = float(first + ((h & 0xffffu) * (vVariants + 1u) >> 16u));\n');
    expect(TERRAIN_FRAGMENT).toContain('  uint turn = vTurn * (h >> 30u);\n');
  });

  test('a face\'s normal and its tile\'s two axes, by face id', () => {
    expect([FACE_NORTH, FACE_EAST, FACE_SOUTH, FACE_WEST, FACE_UP, FACE_DOWN]).toEqual([0, 1, 2, 3, 4, 5]);
    expect(TERRAIN_FRAGMENT).toContain('const vec3 FACE_NORMAL[8] = vec3[8](vec3(0.0, 0.0, -1.0), vec3(1.0, 0.0, 0.0), vec3(0.0, 0.0, 1.0), '
      + 'vec3(-1.0, 0.0, 0.0), vec3(0.0, 1.0, 0.0), vec3(0.0, -1.0, 0.0), vec3(0.0), vec3(0.0));');
    expect(TERRAIN_FRAGMENT).toContain('    : face >= 4u ? vTexPos.xz : (face & 1u) == 1u ? vec2(vTexPos.z, -vTexPos.y) : vec2(vTexPos.x, -vTexPos.y);\n');
  });

  test('setOrigin writes one Vector3 in place, on every terrain material and the ghost', () => {
    for (const v of VARIANTS) {
      const m = system(v);
      const u = m.terrainOpaque.uniforms['originMod']!;
      const at = u.value as Vector3;
      expect(at).toBeInstanceOf(Vector3);
      expect(at.toArray()).toEqual([0, 0, 0]);
      for (const t of TERRAIN(m)) {
        expect(t.uniforms['originMod'], `${v} ${t.name}`).toBe(u);
        expect(t.fragmentShader, `${v} ${t.name}`).toContain('uniform vec3 originMod;');
      }
      m.setOrigin(-512, 1024, 1536);
      expect(at.toArray()).toEqual([512, 0, 512]);
      m.setOrigin(1024, -1536, -2048);
      expect(at.toArray()).toEqual([0, 512, 0]);
      expect(u.value).toBe(at);
    }
  });

  test('the vertex shader hands on the word\'s variants and tint, the turn only where the mesher allows it and never on lava, and the position', () => {
    for (const v of VARIANTS) {
      const src = terrainVertex(v);
      const body = src.slice(src.indexOf('void main() {'));
      expect(body).toContain('  vVariants = pkS_variants(data);\n');
      expect(body).toContain('  vTint = pkS_tint(data);\n');
      expect(body).toContain(`  vTurn = !lava && (flags & ${FLAG_RANDOM_ROTATE}u) != 0u ? 1u : 0u;\n`);
      expect(body).toContain('  vTexPos = worldPos4.xyz;\n');
      // Both stages declare every one of them the same way.
      for (const name of ['vLayer', 'vFace', 'vVariants', 'vTurn', 'vTint']) {
        expect(src, name).toContain(`flat out uint ${name};`);
        expect(TERRAIN_FRAGMENT, name).toContain(`flat in uint ${name};`);
      }
      expect(src).toContain('out highp vec3 vTexPos;');
      expect(TERRAIN_FRAGMENT).toContain('in highp vec3 vTexPos;');
    }
    // The bit is the one the mesher sets.
    for (const t of TILE_NAMES) {
      const flags = LAYER_BITS[FIRST_LAYER[TILE_ID[t]]!]! >>> PACK_LAYOUT.solid.flags.offset & 15;
      expect((flags & FLAG_RANDOM_ROTATE) !== 0, t).toBe(mayTurn(t));
    }
  });

  test('a crossed plant is shifted after its tile\'s position is taken, and placed on screen again (SP8a spec §4.6)', () => {
    for (const v of VARIANTS) for (const m of [SYSTEMS[v].terrainCutout, SYSTEMS[v].ghost]) {
      const src = m.vertexShader;
      const at = `${v} ${m.name}`;
      const start = src.indexOf('if (pkS_face(data) >= 6u) {');
      expect(start, at).toBeGreaterThan(src.indexOf('vTexPos = worldPos4.xyz;'));
      const end = src.indexOf('}', start);
      for (const later of ['vViewPos = ', 'vWorldPos = ', 'if (xrayOn > 0.5) gl_Position = COLLAPSED;']) {
        expect(src.indexOf(later), `${at}: ${later}`).toBeGreaterThan(end);
      }
      // Placed once as every vertex is, then again where the shift has moved it.
      const placed = 'gl_Position = projectionMatrix * mvPos4;';
      expect(src.slice(0, start).split('gl_Position = '), at).toHaveLength(2);
      const block = src.slice(start, end);
      expect(block.split('gl_Position = '), at).toHaveLength(2);
      expect(block.indexOf('worldPos4.xz += '), at).toBeGreaterThan(0);
      expect(block.indexOf('mvPos4 = viewMatrix * worldPos4;'), at).toBeGreaterThan(block.indexOf('worldPos4.xz += '));
      expect(block.indexOf(placed), at).toBeGreaterThan(block.indexOf('mvPos4 = viewMatrix * worldPos4;'));
      // The shift is `crossShift`'s: the same hash, at height 0, with the origin added.
      expect(block, at).toContain('ivec2 at = ivec2(floor(worldPos4.xz)) + ivec2(originMod.xz);');
      expect(block, at).toContain('uint h = cellHash(ivec3(at.x, 0, at.y) & 1023);');
      expect(block, at).toContain('worldPos4.xz += (vec2(float(h & 255u), float((h >> 8u) & 255u)) / 255.0 - 0.5) / 2.0;');
      expect(src, at).toContain('uint cellHash(ivec3 c) {');
      expect(src, at).toContain(`h *= ${HASH_M1}u;`);
      expect(src, at).toContain(`h *= ${HASH_M2}u;`);
      expect(src, at).toContain('uniform vec3 originMod;');
    }
  });

  test('a sheet shows its tile once from corner to corner, upright', () => {
    expect(TERRAIN_FRAGMENT).toContain('face >= 6u ? vec2((fract(vTexPos.x) - 0.125) * (4.0 / 3.0), -vTexPos.y)');
  });

  test('a turn shows the picture turnTile makes, for each of the four', () => {
    const line = 'vec2 turned(vec2 v, uint q) { return q == 0u ? v : q == 1u ? vec2(v.y, -v.x) : q == 2u ? -v : vec2(-v.y, v.x); }';
    const sample = TURN_MODE === 'grad'
      ? 'textureGrad(albedo, vec3(turned(p, turn), layer), turned(dx, turn), turned(dy, turn))'
      : 'texture(albedo, vec3(p, layer + float((vVariants + 1u) * turn)))';
    expect(TERRAIN_FRAGMENT).toContain(`vec4 base = ${sample};`);
    expect(TERRAIN_FRAGMENT.split('(albedo, ')).toHaveLength(2);
    expect(TERRAIN_FRAGMENT.includes(line)).toBe(TURN_MODE === 'grad');
    // The line in JS.
    const turned = ([x, y]: readonly [number, number], q: number): [number, number] =>
      (q === 0 ? [x, y] : q === 1 ? [y, -x] : q === 2 ? [-x, -y] : [-y, x]);
    const rgba = new Uint8Array(32 * 32 * 4);
    for (let i = 0; i < 1024; i++) rgba.set([i & 255, i >> 8, 7, 255], 4 * i);
    /** The texel of a repeating tile at (u, v), in blocks. */
    const texel = (t: number): number => Math.floor((t - Math.floor(t)) * 32);
    for (let q = 0; q < 4; q++) {
      const seen = new Uint8Array(rgba.length);
      for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
        const [u, w] = turned([(x + 0.5) / 32, (y + 0.5) / 32], q);
        const from = 4 * (32 * texel(w) + texel(u));
        seen.set(rgba.subarray(from, from + 4), 4 * (32 * y + x));
      }
      expect(seen, `${q} turns`).toEqual(turnTile(rgba, q));
    }
  });

  test('the grass\'s sides alone are read half a texel off their upper and lower edge, with the gradients from before', () => {
    const block = `  vec2 dx = dFdx(p), dy = dFdy(p);
  if (vLayer == ${FIRST_LAYER[TILE_ID.grass_side]!}u) {
    float e = min(0.25, exp2(ceil(max(0.0, log2(32.0 * max(length(dx), length(dy)))))) / 64.0);
    p.y = floor(p.y) + clamp(fract(p.y), e, 1.0 - e);
  }
  vec4 base = textureGrad(`;
    expect(TERRAIN_FRAGMENT.split(block)).toHaveLength(TURN_MODE === 'grad' ? 2 : 1);
    // Not the podzol's: read so, its thin litter would be gone from a wall seen from aslant (rulings R27, R32).
    expect(TERRAIN_FRAGMENT).not.toMatch(new RegExp(`\\b${FIRST_LAYER[TILE_ID.podzol_side]!}u`));
    // `vLayer` is the tile's first layer, whatever the variant, and the side is never turned.
    expect(mayTurn('grass_side')).toBe(false);
    // The lines in JS, for pixels from 0.001 to 0.5 of a tile wide: no level that is read blends another row with an edge's.
    const edge = (rho: number): number => Math.min(0.25, 2 ** Math.ceil(Math.max(0, Math.log2(32 * rho))) / 64);
    for (const rho of [0.001, 1 / 32, 0.04, 1 / 16, 0.1, 0.125, 0.3, 0.5]) {
      const coarser = Math.ceil(Math.max(0, Math.log2(32 * rho)));
      for (let k = 0; k <= Math.min(coarser, 4); k++) expect(edge(rho) * (32 >> k), `${rho}, level ${k}`).toBeGreaterThanOrEqual(0.5);
    }
  });

  test('Review Focus 4: an opaque tile\'s alpha never goes under 128, and 128 is no tint', () => {
    for (const { levels } of [buildTiles(), flatTiles()]) levels.forEach((level, k) => {
      const texels = (32 >> k) ** 2;
      for (let l = 0; l < LAYER_COUNT; l++) {
        if (TILE_INFO[TILE_NAMES[LAYER_TILE[l]!]!].cutout) continue;
        for (let i = 0; i < texels; i++) if (level[4 * (l * texels + i) + 3]! < 128) throw new Error(`layer ${l} level ${k}`);
      }
    });
    expect(resolveGhost(TERRAIN_FRAGMENT, true)).toContain('clamp((base.a * 255.0 - 128.0) / 127.0, 0.0, 1.0)');
  });

  test('the tint\'s weight: the mask on opaque blocks and on the ghost, 1 on the cutout material, 0 without a tint', () => {
    const whole = '#ifdef CUTOUT\n  weight = 1.0;\n#endif\n';
    const none = '  if (vTint == 0u) weight = 0.0;\n';
    const mask = '  float weight = clamp((base.a * 255.0 - 128.0) / 127.0, 0.0, 1.0);\n';
    expect(resolveGhost(TERRAIN_FRAGMENT, false)).toContain(mask + whole + none);
    const ghost = resolveGhost(TERRAIN_FRAGMENT, true);
    expect(ghost).not.toContain('weight = 1.0;');
    expect(ghost.indexOf(none)).toBeGreaterThan(ghost.indexOf(mask));
  });

  test('the tint is the climate\'s colour over the meadow\'s, in linear light (SP8a spec §4.5)', () => {
    const vec = (rgb: readonly number[]): string => `vec3(${rgb.map((b) => glslFloat(LINEAR_OF_BYTE[b]!)).join(', ')})`;
    expect(TERRAIN_FRAGMENT).toContain(`const vec3 MEADOW[2] = vec3[2](${vec([95, 159, 53])}, ${vec([74, 126, 42])});`);
    expect(TERRAIN_FRAGMENT).toContain('uniform sampler2D tintMap;');
    expect(TERRAIN_FRAGMENT).toContain('uniform sampler2DArray climateMap;');
    expect(TERRAIN_FRAGMENT).toContain(tintGlsl(SLOW_VARIATION));
    for (const slow of [true, false]) {
      const src = tintGlsl(slow);
      expect(src, `slow ${slow}`).toContain('int kind = vTint == 1u ? 0 : 1;');
      expect(src, `slow ${slow}`).toContain('texelFetch(climateMap, ivec3(ivec2(column.rg * 255.0 + 0.5), kind), 0).rgb / MEADOW[kind]');
      // One read of the tint map: before the test for a tinted vertex with the slow variation, inside it without.
      expect(src.split('texelFetch(tintMap, xz, 0)'), `slow ${slow}`).toHaveLength(2);
      const tinted = src.indexOf('if (vTint != 0u) {');
      expect(tinted).toBeGreaterThan(0);
      expect(src.indexOf('texelFetch(tintMap, xz, 0)') < tinted, `slow ${slow}`).toBe(slow);
    }
  });

  test('the slow variation: ±5 % on every opaque pixel, never on lava, and only with SLOW_VARIATION (SP8a spec §4.3)', () => {
    const line = `  if (vLayer != ${LAVA_LAYER}u) color *= 1.0 + 0.05 * (column.a * 255.0 - 128.0) / 127.0;\n`;
    expect(TERRAIN_FRAGMENT.includes(`#ifndef CUTOUT\n${line}#endif\n`)).toBe(SLOW_VARIATION);
    expect(TERRAIN_FRAGMENT.split('0.05')).toHaveLength(SLOW_VARIATION ? 2 : 1);
    // After the tint, which reads the column.
    if (SLOW_VARIATION) expect(TERRAIN_FRAGMENT.indexOf(line)).toBeGreaterThan(TERRAIN_FRAGMENT.indexOf('tintFactor(cell.xz)'));
  });

  test('Review Focus 4: the ghost swaps the two barks on up and down faces, for odd turns only', () => {
    const line = '  if (face >= 4u && (ghostTurns & 1u) == 1u) first = first == LOG ? LOG_TURNED : first == LOG_TURNED ? LOG : first;\n';
    expect(resolveGhost(TERRAIN_FRAGMENT, true).split(line)).toHaveLength(2);
    expect(resolveGhost(TERRAIN_FRAGMENT, false)).not.toMatch(/\bLOG/);
    const LOG = FIRST_LAYER[TILE_ID.oak_log]!;
    const LOG_TURNED = FIRST_LAYER[TILE_ID.oak_log_turned]!;
    const END = FIRST_LAYER[TILE_ID.oak_log_end]!;
    expect(TERRAIN_FRAGMENT).toContain(`const uint LOG = ${LOG}u;`);
    expect(TERRAIN_FRAGMENT).toContain(`const uint LOG_TURNED = ${LOG_TURNED}u;`);
    // The line in JS.
    const swap = (layer: number, face: number, q: number): number =>
      (face >= 4 && (q & 1) === 1 ? (layer === LOG ? LOG_TURNED : layer === LOG_TURNED ? LOG : layer) : layer);
    for (let face = 0; face < 6; face++) for (let q = 0; q < 4; q++) {
      const swaps = (face === FACE_UP || face === FACE_DOWN) && (q === 1 || q === 3);
      expect(swap(LOG, face, q), `face ${face}, ${q} turns`).toBe(swaps ? LOG_TURNED : LOG);
      expect(swap(LOG_TURNED, face, q), `face ${face}, ${q} turns`).toBe(swaps ? LOG : LOG_TURNED);
      expect(swap(END, face, q), `face ${face}, ${q} turns`).toBe(END);
    }
  });
});

describe('the ghost material (SP5c spec §6.2, D25)', () => {
  test('the ghost material: defines CUTOUT and GHOST, transparent, depthWrite false, depthTest true, uniforms ghostAlpha 0.45 and ghostTurns 0, in both variants', () => {
    expect(GHOST_ALPHA).toBe(0.45);
    for (const v of VARIANTS) {
      const m = SYSTEMS[v];
      const g = m.ghost;
      expect(g.name).toBe('ghost');
      expect(g.defines['CUTOUT'], v).toBeDefined();
      expect(g.defines['GHOST'], v).toBeDefined();
      // terrainDefines(): the settings' AO and smooth light, as the cutout terrain's.
      expect(g.defines).toEqual({ ...m.terrainCutout.defines, GHOST: '' });
      expect(g.transparent, v).toBe(true);
      expect(g.depthWrite, v).toBe(false);
      expect(g.depthTest, v).toBe(true);
      expect(g.side, v).toBe(DoubleSide);
      // Ruling P16: one pass of a double-sided transparent material (three draws it back then front otherwise).
      expect(g.forceSinglePass, v).toBe(true);
      expect(g.uniforms['ghostAlpha']!.value, v).toBe(0.45);
      expect(g.uniforms['ghostTurns']!.value, v).toBe(0);
      expect(g.vertexShader, v).toBe(terrainVertex(v));
      expect(g.vertexShader, v).toBe(m.terrainCutout.vertexShader);
      expect(g.fragmentShader, v).toBe(TERRAIN_FRAGMENT);
      // The shared uniforms, so setFrameUniforms reaches the ghost too.
      for (const name of ['albedo', 'lightmap', 'fogStart', 'fogEnd', 'eyeSky', 'skyZenith', 'skyHorizon', 'sunDir']) {
        expect(g.uniforms[name], `${v} ${name}`).toBe(m.terrainOpaque.uniforms[name]);
      }
      // The ghost's own uniforms are not the terrain's.
      expect(m.terrainCutout.uniforms['ghostAlpha']).toBeUndefined();
      expect(m.terrainCutout.uniforms['ghostTurns']).toBeUndefined();
    }
    const off = system('mesh', false, false).ghost;
    expect(off.defines).toEqual({ CUTOUT: '', GHOST: '' });
  });

  test('its fragment source remaps the face before FACE_SHADE, writes alpha from ghostAlpha and floors the light at 0.6', () => {
    expect(GHOST_LIGHT_FLOOR).toBe(0.6);
    // North → east → south → west for each clockwise turn: the side faces are 0-3 in that order, up and down above.
    expect([FACE_NORTH, FACE_EAST, FACE_SOUTH, FACE_WEST]).toEqual([0, 1, 2, 3]);
    expect(Math.min(FACE_UP, FACE_DOWN)).toBeGreaterThanOrEqual(4);
    const src = resolveGhost(TERRAIN_FRAGMENT, true);
    expect(src).toContain('uniform float ghostAlpha;');
    expect(src).toContain('uniform uint ghostTurns;');
    const body = src.slice(src.indexOf('void main() {'));
    const remap = '  uint face = vFace < 4u ? (vFace + ghostTurns) % 4u : vFace;';
    const at = body.indexOf(remap);
    expect(at, 'the remap').toBeGreaterThanOrEqual(0);
    const after = body.slice(at + remap.length);
    expect(after, 'no use of the unturned face after the remap').not.toContain('vFace');
    const tint = after.indexOf('vec3 color = base.rgb * mix(vec3(1.0), tintFactor(cell.xz), weight);');
    expect(tint, 'the tint').toBeGreaterThanOrEqual(0);
    const shade = after.indexOf('  color *= FACE_SHADE[face] * vAo * max(lightmapAt(vBlock, vSky), vec3(0.6));');
    expect(shade, 'the face shade reads the turned face, after the tint').toBeGreaterThan(tint);
    expect(after).toContain('gl_FragColor = vec4(applyFog(color, vViewPos, vWorldPos), ghostAlpha);');
    expect(after).not.toContain('), 1.0);');
    // Still the cutout: transparent texels are discarded.
    expect(after).toContain('if (base.a < 0.5) discard;');
    // The remap in JS: q clockwise turns take each side face q steps along north → east → south → west.
    const turned = (face: number, q: number): number => (face < 4 ? (face + q) % 4 : face);
    expect(turned(FACE_NORTH, 1)).toBe(FACE_EAST);
    expect(turned(FACE_EAST, 1)).toBe(FACE_SOUTH);
    expect(turned(FACE_WEST, 1)).toBe(FACE_NORTH);
    expect(turned(FACE_SOUTH, 3)).toBe(FACE_EAST);
    expect(turned(FACE_UP, 2)).toBe(FACE_UP);
    expect(turned(FACE_DOWN, 3)).toBe(FACE_DOWN);
  });

  test('the source with GHOST undefined has no ghost code, and the terrain materials share the one source without the define', () => {
    const plain = resolveGhost(TERRAIN_FRAGMENT, false);
    // SP7a's fluid fog (its spec §8: FLUID_FOG_GLSL in FOG_GLSL and applyFog's branch).
    const fluidFog = [FLUID_FOG_GLSL, '  if (eyeFluid > 0.5) return fluidFog(color, length(viewPos));\n'];
    for (const added of fluidFog) expect(plain.split(added), 'SP7a\'s fluid fog, once').toHaveLength(2);
    expect(plain).not.toMatch(/ghost/i);
    // The face as it was meshed, under the name the rest reads.
    const own = '  uint face = vFace;\n';
    expect(plain.split(own), 'the face, once').toHaveLength(2);
    expect(plain.slice(plain.indexOf(own) + own.length)).not.toContain('vFace');
    expect(plain).toContain('  color *= FACE_SHADE[face] * vAo * lightmapAt(vBlock, vSky);');
    expect(TERRAIN_FRAGMENT).toContain('#ifdef GHOST');
    for (const v of VARIANTS) {
      for (const m of [SYSTEMS[v].terrainOpaque, SYSTEMS[v].terrainCutout]) {
        expect(m.fragmentShader).toBe(TERRAIN_FRAGMENT);
        expect(m.defines['GHOST']).toBeUndefined();
      }
    }
  });

  test('setGhostTurns(3) writes 3; dispose frees the ghost material', () => {
    const m = system('batch');
    const turns = m.ghost.uniforms['ghostTurns']!;
    m.setGhostTurns(3);
    expect(turns.value).toBe(3);
    expect(m.ghost.uniforms['ghostTurns']).toBe(turns);
    m.setGhostTurns(0);
    expect(turns.value).toBe(0);
    let freed = 0;
    m.ghost.addEventListener('dispose', () => freed++);
    m.dispose();
    expect(freed).toBe(1);
  });
});

describe('the X-ray material and the collapse uniform (SP6a spec §5.2, §5.3)', () => {
  /** `src` from `void main() {` on. */
  const mainOf = (src: string): string => src.slice(src.indexOf('void main() {'));
  /** The block `{ … }` opened by the first `head` in `src` (head included), braces nested. */
  const braceBlock = (src: string, head: string): string => {
    const at = src.indexOf(head);
    expect(at, head).toBeGreaterThanOrEqual(0);
    let depth = 0;
    for (let i = src.indexOf('{', at); i < src.length; i++) {
      if (src[i] === '{') depth++;
      else if (src[i] === '}' && --depth === 0) return src.slice(at, i + 1);
    }
    throw new Error(`unclosed ${head}`);
  };
  const PLACED = 'gl_Position = projectionMatrix * mvPos4;';

  test('`xray` in both variants: additive, no depth write, no depth test, double-sided in one pass, the variant\'s vertex head', () => {
    for (const v of VARIANTS) {
      const x = SYSTEMS[v].xray;
      expect(x.name, v).toBe('xray');
      expect(x.isShaderMaterial, v).toBe(true);
      expect(x.glslVersion, v).toBe(GLSL3);
      expect(x.blending, v).toBe(AdditiveBlending);
      expect(x.transparent, v).toBe(true);
      expect(x.depthWrite, v).toBe(false);
      expect(x.depthTest, v).toBe(false);
      expect(x.side, v).toBe(DoubleSide);
      expect(x.forceSinglePass, v).toBe(true);
      expect(x.vertexShader, v).toContain(packingGlsl());
      expect(x.vertexShader, v).toContain('vKind = pkX_kind(data);');
      expect(x.vertexShader, v).toContain('vFace = pkX_face(data);');
      expect(x.vertexShader, v).toContain('flat out uint vBiome;');
      expect(x.vertexShader, v).toContain('vBiome = pkX_biome(data);');
    }
    expect(SYSTEMS.mesh.xray.vertexShader).toContain('#define REGION_MESH');
    expect(SYSTEMS.mesh.xray.vertexShader).not.toContain('batching_vertex');
    expect(SYSTEMS.batch.xray.vertexShader).toContain('#include <batching_pars_vertex>');
    expect(SYSTEMS.batch.xray.vertexShader).toContain('#include <batching_vertex>');
    // No light defines: the X-ray reads no light.
    expect(SYSTEMS.batch.xray.defines ?? {}).toEqual({});
  });

  test('its colour is palette[kind] × FACE_SHADE[face], alpha 0.14 for walls and 0.05 for the film, faded to 0 at the fog end; it reads no lightmap', () => {
    for (const v of VARIANTS) {
      const src = SYSTEMS[v].xray.fragmentShader;
      expect(src).toContain('uniform vec3 xrayPalette[16];');
      expect(src).toContain('const float FACE_SHADE[6] = float[6](0.8, 0.6, 0.8, 0.6, 1.0, 0.5);');
      const body = mainOf(src);
      expect(body).toContain('vec3 color = xrayColorMode > 0.5 && vKind != 15u ? xrayBiomePalette[vBiome] : xrayPalette[vKind];');
      expect(body).toContain('color *= FACE_SHADE[min(vFace, 5u)];');
      expect(body).toContain('float alpha = vKind == 15u ? 0.05 : 0.14;');
      expect(body).toContain('float fade = 1.0 - smoothstep(fogStart, fogEnd, dist);');
      expect(body).toContain('gl_FragColor = vec4(color, alpha * fade);');
      expect(body).toContain('#include <colorspace_fragment>');
      expect(src + SYSTEMS[v].xray.vertexShader).not.toMatch(/lightmap|vSky|vBlock/);
      expect(SYSTEMS[v].xray.uniforms['lightmap']).toBeUndefined();
    }
  });

  test('it discards every fragment beyond xrayRadius, and outside the band [xrayYMin, xrayYMax + 1) only for kind ≠ 15 (the film ignores the band)', () => {
    for (const v of VARIANTS) {
      const body = mainOf(SYSTEMS[v].xray.fragmentShader);
      const radius = body.indexOf('if (dist > xrayRadius) discard;');
      expect(radius, 'the radius discard').toBeGreaterThanOrEqual(0);
      const walls = braceBlock(body, 'if (vKind != 15u) {');
      // The band's cell: the hollow voxel's y, a face's plane moved half a block into it (an up face of voxel y lies at
      // y + 1, a down face at y), so a wall's fragments all test their own voxel's y.
      expect(walls).toContain('float cellY = floor(vWorldPos.y - (vFace == 4u ? 0.5 : vFace == 5u ? -0.5 : 0.0));');
      expect(walls).toContain('if (cellY < xrayYMin || cellY >= xrayYMax + 1.0) discard;');
      // Exactly two discards: the radius (every fragment) and the band (walls only).
      expect(body.split('discard').length - 1).toBe(2);
      expect(body.indexOf('xrayYMin')).toBeGreaterThan(body.indexOf('if (vKind != 15u) {'));
      expect(radius).toBeLessThan(body.indexOf('if (vKind != 15u) {'));
    }
  });

  test('the collapse: the X-ray vertex shader collapses while xrayOn is 0; terrain (opaque, cutout) and water while it is 1; the ghost\'s compiled source has no xrayOn branch', () => {
    for (const v of VARIANTS) {
      const m = SYSTEMS[v];
      const collapsed = 'const vec4 COLLAPSED = vec4(0.0, 0.0, 2.0, 1.0);';
      // The X-ray's: after the placement, while off.
      const x = mainOf(m.xray.vertexShader);
      expect(m.xray.vertexShader).toContain('uniform float xrayOn;');
      expect(m.xray.vertexShader).toContain(collapsed);
      expect(x.indexOf('if (xrayOn < 0.5) gl_Position = COLLAPSED;')).toBeGreaterThan(x.indexOf(PLACED));
      // Terrain: under #ifndef GHOST, so the opaque and cutout terrain collapse while on and the ghost never does.
      for (const t of [m.terrainOpaque, m.terrainCutout]) {
        const plain = resolveGhost(t.vertexShader, false);
        expect(plain).toContain('uniform float xrayOn;');
        expect(plain).toContain(collapsed);
        const body = mainOf(plain);
        expect(body.indexOf('if (xrayOn > 0.5) gl_Position = COLLAPSED;')).toBeGreaterThan(body.indexOf(PLACED));
      }
      const ghost = resolveGhost(m.ghost.vertexShader, true);
      expect(ghost).not.toContain('xrayOn');
      expect(ghost).not.toContain('COLLAPSED');
      expect(m.ghost.vertexShader).toContain('#ifndef GHOST');
      expect(m.ghost.uniforms['xrayOn']).toBeUndefined();
      // Water: always (it has no ghost).
      const w = mainOf(m.water.vertexShader);
      expect(m.water.vertexShader).toContain('uniform float xrayOn;');
      expect(w.indexOf('if (xrayOn > 0.5) gl_Position = COLLAPSED;')).toBeGreaterThan(w.indexOf(PLACED));
      // The sky dome and the decode-debug material are not collapsed (the renderer hides the sky).
      for (const o of [m.sky, m.decodeDebug]) expect(o.vertexShader + o.fragmentShader).not.toContain('xrayOn');
    }
  });

  test('xrayOn is one uniform object in terrain, water and the X-ray; the X-ray shares the fog; defaults: off, every depth (−64 … 319); the palette is D10\'s in linear', () => {
    for (const v of VARIANTS) {
      const m = SYSTEMS[v];
      const on = m.xray.uniforms['xrayOn']!;
      for (const t of [m.terrainOpaque, m.terrainCutout, m.water]) expect(t.uniforms['xrayOn']).toBe(on);
      for (const name of ['fogStart', 'fogEnd']) expect(m.xray.uniforms[name], name).toBe(m.terrainOpaque.uniforms[name]);
      const fresh = system(v);
      expect(fresh.xray.uniforms['xrayOn']!.value).toBe(0);
      expect(fresh.xray.uniforms['xrayYMin']!.value).toBe(-64);
      expect(fresh.xray.uniforms['xrayYMax']!.value).toBe(319);
      const palette = m.xray.uniforms['xrayPalette']!.value as Color[];
      expect(palette).toHaveLength(16);
      palette.forEach((c, i) => {
        expect(c.isColor, `kind ${i}`).toBe(true);
        expect(`#${c.getHexString(SRGBColorSpace)}`, `kind ${i}`).toBe(XRAY_COLORS[i]);
      });
      // Stored linear (as every colour uniform): cheese's green 0xb0 converts below 0xb0 / 255.
      expect(palette[1]!.g).toBeLessThan(0xb0 / 255);
    }
  });

  test('by cave biome (SP6b spec §7.2): both variants declare xrayBiomePalette[16] and xrayColorMode; the film keeps its kind\'s colour in either mode; defaults: by kind (0), the palette XRAY_BIOME_COLORS in linear', () => {
    for (const v of VARIANTS) {
      const m = SYSTEMS[v];
      const src = m.xray.fragmentShader;
      expect(src, v).toContain('uniform vec3 xrayBiomePalette[16];');
      expect(src, v).toContain('uniform float xrayColorMode;');
      expect(src, v).toContain('flat in uint vBiome;');
      // One selection, by mode and kind: the walls by biome in mode 1, the film (kind 15) by its kind in both.
      const body = mainOf(src);
      expect(body.split('xrayBiomePalette[').length - 1, v).toBe(1);
      expect(body.split('xrayPalette[').length - 1, v).toBe(1);
      expect(system(v).xray.uniforms['xrayColorMode']!.value, v).toBe(0);
      const palette = m.xray.uniforms['xrayBiomePalette']!.value as Color[];
      expect(palette, v).toHaveLength(16);
      palette.forEach((c, i) => {
        expect(c.isColor, `biome ${i}`).toBe(true);
        expect(`#${c.getHexString(SRGBColorSpace)}`, `biome ${i}`).toBe(XRAY_BIOME_COLORS[i]);
      });
      // Stored linear: lush's red 0x4d converts below 0x4d / 255.
      expect(palette[1]!.r).toBeLessThan(0x4d / 255);
    }
  });

  test('the fluid tint (SP7a spec §10.1, D13): both variants mix the kind or biome colour toward xrayFluidPalette[vFluid] by xrayFluidMix (0.5) when the face\'s fluid is not 0, before the face shade; the palette is XRAY_FLUID_COLORS in linear', () => {
    for (const v of VARIANTS) {
      const m = SYSTEMS[v];
      const src = m.xray.fragmentShader;
      expect(src, v).toContain('uniform vec3 xrayFluidPalette[4];');
      expect(src, v).toContain('uniform float xrayFluidMix;');
      expect(src, v).toContain('flat in uint vFluid;');
      // The vertex shader passes the word's fluid bits (11-12) flat.
      expect(m.xray.vertexShader, v).toContain('flat out uint vFluid;');
      expect(mainOf(m.xray.vertexShader), v).toContain('vFluid = pkX_fluid(data);');
      const body = mainOf(src);
      const pick = body.indexOf('vec3 color = xrayColorMode > 0.5');
      const mix = body.indexOf('if (vFluid != 0u) color = mix(color, xrayFluidPalette[vFluid], xrayFluidMix);');
      const shade = body.indexOf('color *= FACE_SHADE[min(vFace, 5u)];');
      expect([pick, mix, shade].every((i) => i >= 0), v).toBe(true);
      expect(pick, v).toBeLessThan(mix);
      expect(mix, v).toBeLessThan(shade);
      // One mix, in every colour mode (the walls by kind or by biome alike; the film's fluid is 0).
      expect(body.split('xrayFluidPalette[').length - 1, v).toBe(1);
      expect(body.split('xrayFluidMix').length - 1, v).toBe(1);
      expect(XRAY_FLUID_MIX).toBe(0.5);
      expect(system(v).xray.uniforms['xrayFluidMix']!.value, v).toBe(0.5);
      const palette = m.xray.uniforms['xrayFluidPalette']!.value as Color[];
      expect(palette, v).toHaveLength(4);
      palette.forEach((c, i) => {
        expect(c.isColor, `fluid ${i}`).toBe(true);
        expect(`#${c.getHexString(SRGBColorSpace)}`, `fluid ${i}`).toBe(XRAY_FLUID_COLORS[i]);
      });
      // Stored linear: water's green 0x64 converts below 0x64 / 255.
      expect(palette[1]!.g).toBeLessThan(0x64 / 255);
    }
  });

  test('setXrayColorMode(1) writes xrayColorMode 1 and nothing else; setXrayColorMode(0) writes it back to 0', () => {
    const m = system('batch');
    m.setXray(true, -40, -9, 176);
    /** Every uniform of every material by value (colours as hex, vectors as arrays, textures by reference). */
    const snapshot = (): Record<string, unknown> => {
      const out: Record<string, unknown> = {};
      for (const [name, mat] of Object.entries(all(m))) {
        for (const [key, u] of Object.entries(mat.uniforms)) {
          const val = u.value as unknown;
          const of = (x: unknown): unknown =>
            x instanceof Color ? x.getHex() : (x as { isVector3?: boolean })?.isVector3 ? (x as { toArray(): number[] }).toArray() : x;
          out[`${name}.${key}`] = Array.isArray(val) ? val.map(of) : of(val);
        }
      }
      return out;
    };
    const before = snapshot();
    m.setXrayColorMode(1);
    const after = snapshot();
    expect(after['xray.xrayColorMode']).toBe(1);
    expect({ ...after, 'xray.xrayColorMode': 0 }).toEqual(before);
    m.setXrayColorMode(0);
    expect(snapshot()).toEqual(before);
  });

  test('setXray writes xrayOn, the band and the radius', () => {
    const m = system('batch');
    const u = m.xray.uniforms;
    m.setXray(true, -40, -9, 176);
    expect([u['xrayOn']!.value, u['xrayYMin']!.value, u['xrayYMax']!.value, u['xrayRadius']!.value]).toEqual([1, -40, -9, 176]);
    expect(m.terrainOpaque.uniforms['xrayOn']!.value).toBe(1);
    m.setXray(false, -64, 319, 112.5);
    expect([u['xrayOn']!.value, u['xrayYMin']!.value, u['xrayYMax']!.value, u['xrayRadius']!.value]).toEqual([0, -64, 319, 112.5]);
  });

  test('10,000 setXray calls grow the heap by less than 256 KB (a toggle writes uniforms only, spec §5.3)', () => {
    const m = system('mesh');
    let k = 0;
    const call = (): void => {
      m.setXray((k & 1) === 0, -64 + (k & 31), 319 - (k & 15), 176 - (k & 7) * 0.5);
      k++;
    };
    for (let i = 0; i < 100_000; i++) call();
    v8.setFlagsFromString('--expose-gc');
    const gc = runInNewContext('gc') as () => void;
    const JIT_SPACE = /^(code|trusted|shared_trusted)_/;
    const heapUsed = (): number => {
      let b = 0;
      for (const s of v8.getHeapSpaceStatistics()) if (!JIT_SPACE.test(s.space_name)) b += s.space_used_size;
      return b;
    };
    const readings: number[] = [];
    for (let t = 0; t < 3; t++) {
      gc();
      gc();
      const before = heapUsed();
      const profiler = new v8.GCProfiler();
      profiler.start();
      for (let i = 0; i < 10_000; i++) call();
      const after = heapUsed();
      const gcs = profiler.stop()?.statistics.length ?? 0;
      if (gcs > 0) continue;
      readings.push(after - before);
      if (after - before < 256 * 1024) break;
    }
    expect(readings.length, 'every attempt saw a GC').toBeGreaterThan(0);
    expect(readings[readings.length - 1]!, `heap growth over 10,000 calls (attempts: ${readings.join(', ')})`).toBeLessThan(256 * 1024);
  });
});

describe('the water tiers (SP7a spec §7, D10, D28)', () => {
  const mainOf = (src: string): string => src.slice(src.indexOf('void main() {'));

  test('the water fragment declares waterTier and timeSeconds once and branches on waterTier: Fast keeps today\'s colour and the alpha uniform (0.72), Fancy the dFdx/dFdy normal, both ripple octaves, Schlick Fresnel (F0 0.02) toward skyColor(reflect(…)) and alpha 0.6 + 0.3·Fresnel', () => {
    for (const v of VARIANTS) {
      const src = SYSTEMS[v].water.fragmentShader;
      for (const decl of ['uniform float waterTier;', 'uniform float timeSeconds;']) {
        expect(src.split(decl).length - 1, `${v} ${decl}`).toBe(1);
      }
      const body = mainOf(src);
      // Fast: today's colour, the alpha uniform; Fancy overrides both inside the one uniform branch.
      expect(body).toContain('vec3 color = mix(waterShallow, waterDeep, vDepth / 15.0) * lightmapAt(vBlock, vSky);');
      expect(body).toContain('float a = alpha;');
      const branch = body.indexOf('if (waterTier > 0.5) {');
      expect(branch, `${v}: the waterTier branch`).toBeGreaterThan(body.indexOf('float a = alpha;'));
      expect(body.split('waterTier').length - 1, `${v}: one branch`).toBe(1);
      const fancy = body.slice(branch, body.indexOf('\n  }\n', branch));
      expect(fancy).toContain('vec3 n = normalize(cross(dFdx(vWorldPos), dFdy(vWorldPos)));');
      expect(fancy).toContain('n = normalize(n + rippleTilt(vWorldPos.xz, timeSeconds));');
      expect(fancy).toContain('float fresnel = 0.02 + 0.98 * pow(1.0 - clamp(dot(-viewDir, n), 0.0, 1.0), 5.0);');
      expect(fancy).toContain('skyColor(reflect(viewDir, n))');
      expect(fancy).toContain('a = 0.6 + 0.3 * fresnel;');
      expect(body).toContain('gl_FragColor = vec4(applyFog(color, vViewPos, vWorldPos), a);');
      // Both octaves: λ 4 and 1.7 blocks, scrolling 0.4 and 0.9 blocks/s along (1, 0) and (−0.6, 0.8), value-noise
      // gradients (no texture).
      expect(src).toContain('vec2 g = valueNoiseGrad((xz - vec2(1.0, 0.0) * (0.4 * t)) / 4.0)');
      expect(src).toContain('+ valueNoiseGrad((xz - vec2(-0.6, 0.8) * (0.9 * t)) / 1.7);');
      expect(src.split('valueNoiseGrad(').length - 1, `${v}: the definition and two octaves`).toBe(3);
      expect(src).not.toMatch(/sampler2D(?!\s+lightmap)/);
    }
  });

  test('one water material per variant (no second program): the tier is a uniform, not a define', () => {
    for (const v of VARIANTS) {
      const m = SYSTEMS[v];
      const materialKeys = Object.entries(m).filter(([, x]) => (x as { isShaderMaterial?: boolean })?.isShaderMaterial === true).map(([k]) => k);
      expect(materialKeys.filter((k) => /water/i.test(k)), v).toEqual(['water']);
      const tiered = Object.values(all(m)).filter((mat) => mat.fragmentShader.includes('waterTier'));
      expect(tiered, v).toEqual([m.water]);
      expect(Object.keys(m.water.defines).filter((d) => /TIER|FANCY|FAST/.test(d)), v).toEqual([]);
    }
  });

  test('defaults: waterTier 1 (Fancy, Medium\'s) and timeSeconds 0, one shared uniform object each in the water material', () => {
    for (const v of VARIANTS) {
      const fresh = system(v);
      expect(fresh.water.uniforms['waterTier']!.value, v).toBe(1);
      expect(fresh.water.uniforms['timeSeconds']!.value, v).toBe(0);
      for (const name of ['waterTier', 'timeSeconds']) {
        for (const mat of [fresh.terrainOpaque, fresh.terrainCutout, fresh.sky, fresh.ghost, fresh.xray]) {
          expect(mat.uniforms[name], `${v} ${mat.name} ${name}`).toBeUndefined();
        }
      }
    }
  });

  test('setFrameUniforms writes timeSeconds from FrameState.seconds', () => {
    const m = system('batch');
    m.setFrameUniforms({ ...FRAME, seconds: 12.5 });
    expect(m.water.uniforms['timeSeconds']!.value).toBe(12.5);
    m.setFrameUniforms({ ...FRAME, seconds: 3599.75 });
    expect(m.water.uniforms['timeSeconds']!.value).toBe(3599.75);
  });

  test('setWaterTier(0) then (1) writes the uniform and changes no material\'s version (no recompile)', () => {
    for (const v of VARIANTS) {
      const m = system(v);
      const versions = (): number[] => Object.values(all(m)).map((mat) => mat.version);
      const before = versions();
      const sources = Object.values(all(m)).map((mat) => mat.vertexShader + mat.fragmentShader);
      m.setWaterTier(0);
      expect(m.water.uniforms['waterTier']!.value, v).toBe(0);
      expect(versions(), v).toEqual(before);
      m.setWaterTier(1);
      expect(m.water.uniforms['waterTier']!.value, v).toBe(1);
      expect(versions(), v).toEqual(before);
      expect(Object.values(all(m)).map((mat) => mat.vertexShader + mat.fragmentShader), v).toEqual(sources);
    }
  });
});

describe('Fancy\'s damped facets (SP7b spec §9.4, D13)', () => {
  const mainOf = (src: string): string => src.slice(src.indexOf('void main() {'));
  const DAMPED = 'if (vUp > 0.5) n = normalize(mix(vec3(0.0, n.y < 0.0 ? -1.0 : 1.0, 0.0), n, FACET_K));';
  /** The Fancy branch of the water fragment's `main`: its lines, from `  if (waterTier > 0.5) {` to its closing brace's. */
  const fancyOf = (body: string): { start: number; end: number } => {
    const start = body.indexOf('\n  if (waterTier > 0.5) {') + 1;
    return { start, end: body.indexOf('\n  }\n', start) + '\n  }\n'.length };
  };

  test('the water vertex shader passes a flat vUp, 1.0 when the fluid word\'s face field is up', () => {
    for (const v of VARIANTS) {
      const src = SYSTEMS[v].water.vertexShader;
      expect(src.split('flat out float vUp;').length - 1, v).toBe(1);
      expect(src.split(`vUp = pkF_face(data) == ${FACE_UP}u ? 1.0 : 0.0;`).length - 1, v).toBe(1);
    }
  });

  test('the fragment damps the derivative normal toward the up axis on n\'s own side, by FACET_K in [0.3, 0.7], on up faces inside the Fancy branch only, before the ripples and the Fresnel', () => {
    for (const v of VARIANTS) {
      const src = SYSTEMS[v].water.fragmentShader;
      expect(src.split('flat in float vUp;').length - 1, `${v}: vUp declared once`).toBe(1);
      const consts = [...src.matchAll(/const float FACET_K = ([0-9.]+);/g)];
      expect(consts, `${v}: one FACET_K`).toHaveLength(1);
      const k = Number(consts[0]![1]);
      expect(k, `${v}: FACET_K`).toBeGreaterThanOrEqual(0.3);
      expect(k, `${v}: FACET_K`).toBeLessThanOrEqual(0.7);
      const body = mainOf(src);
      const { start, end } = fancyOf(body);
      const fancy = body.slice(start, end);
      // The damped normal, once, inside the Fancy branch. Its axis is +y or −y by n.y's sign, so a top seen from below
      // (n ≈ (0, −1, 0): water is double-sided and the derivative normal faces the camera) never mixes to zero.
      expect(src.split(DAMPED).length - 1, `${v}: the damped normal, once`).toBe(1);
      expect(fancy, `${v}: inside the Fancy branch`).toContain(DAMPED);
      const derivative = fancy.indexOf('vec3 n = normalize(cross(dFdx(vWorldPos), dFdy(vWorldPos)));');
      expect(derivative, `${v}: the derivative normal first`).toBeGreaterThan(0);
      expect(fancy.indexOf(DAMPED), `${v}: after the derivative normal`).toBeGreaterThan(derivative);
      expect(fancy.indexOf(DAMPED), `${v}: before the ripples`).toBeLessThan(fancy.indexOf('n = normalize(n + rippleTilt(vWorldPos.xz, timeSeconds));'));
      expect(fancy.indexOf(DAMPED), `${v}: before the Fresnel`).toBeLessThan(fancy.indexOf('float fresnel = '));
      // Outside the Fancy branch, main reads neither vUp nor FACET_K.
      const fast = body.slice(0, start) + body.slice(end);
      expect(fast, `${v}: Fast reads no vUp`).not.toContain('vUp');
      expect(fast, `${v}: Fast reads no FACET_K`).not.toContain('FACET_K');
    }
  });

  test('the Fast branch is byte-identical to before: main without its Fancy branch', () => {
    for (const v of VARIANTS) {
      const body = mainOf(SYSTEMS[v].water.fragmentShader);
      const { start, end } = fancyOf(body);
      expect(body.slice(0, start) + body.slice(end), v).toBe([
        'void main() {',
        '  vec3 color = mix(waterShallow, waterDeep, vDepth / 15.0) * lightmapAt(vBlock, vSky);',
        '  float a = alpha;',
        '  gl_FragColor = vec4(applyFog(color, vViewPos, vWorldPos), a);',
        '  #include <colorspace_fragment>',
        '}',
        '',
      ].join('\n'));
    }
  });

  test('the water material\'s program key is unchanged by a tier toggle (no relink)', () => {
    for (const v of VARIANTS) {
      const m = system(v);
      // What three's program cache key takes from a material: its sources, defines and custom cache key; a version
      // bump forces a recompile.
      const key = (): string => JSON.stringify([
        m.water.vertexShader, m.water.fragmentShader, m.water.defines, m.water.customProgramCacheKey(), m.water.version,
      ]);
      const before = key();
      m.setWaterTier(0);
      expect(key(), `${v}: Fast`).toBe(before);
      m.setWaterTier(1);
      expect(key(), `${v}: Fancy again`).toBe(before);
    }
  });
});

describe('the underwater and lava fog (SP7a spec §8, D11)', () => {
  /** The occurrences of `needle` in `src`. */
  const count = (src: string, needle: string): number => src.split(needle).length - 1;
  /** The fragments that fog: terrain (opaque, cutout), the ghost (terrain's source with `GHOST`), water and the sky dome. */
  const fogged = (m: MaterialSystem): Record<string, ShaderMaterial> => ({
    terrainOpaque: m.terrainOpaque, terrainCutout: m.terrainCutout, ghost: m.ghost, water: m.water, sky: m.sky,
  });
  const FLUID_FOG_UNIFORMS = ['uniform float eyeFluid;', 'uniform vec3 fluidFogWater;', 'uniform vec3 fluidFogLava;'];

  test('the fog source holds both branches, water (L 56, the deep colour × the lightmap at the eye\'s sky light) and lava (L 3), f = 1 − 2^(−8·(d/L)²), and the 0.25 tint, from fogMath\'s constants', () => {
    const body = FLUID_FOG_GLSL.slice(FLUID_FOG_GLSL.indexOf('vec3 fluidFog(vec3 color, float d) {'));
    expect(body).toContain(`fogColor = fluidFogWater * lightmapAt(0.0, eyeSky);\n    x = d / ${glslFloat(FLUID_FOG_L_WATER)};`);
    expect(body).toContain(`fogColor = fluidFogLava;\n    x = d / ${glslFloat(FLUID_FOG_L_LAVA)};`);
    expect(body).toContain('if (eyeFluid > 1.5) {');
    expect(body).toContain(`float f = 1.0 - exp2(-${glslFloat(FLUID_FOG_SHARPNESS)} * x * x);`);
    expect(body).toContain(`return mix(mix(color, fogColor, ${glslFloat(FLUID_FOG_TINT)}), fogColor, f);`);
    // The literals the formula interpolates are fogMath's values.
    expect([glslFloat(FLUID_FOG_L_WATER), glslFloat(FLUID_FOG_L_LAVA), glslFloat(FLUID_FOG_SHARPNESS), glslFloat(FLUID_FOG_TINT)])
      .toEqual(['56.0', '3.0', '8.0', '0.25']);
    for (const decl of FLUID_FOG_UNIFORMS) expect(count(FLUID_FOG_GLSL, decl), decl).toBe(1);
    // The water fragment declares waterDeep itself (Fast's colour); the fog has its own uniform.
    expect(FLUID_FOG_GLSL).not.toContain('waterDeep');
    // FOG_GLSL includes it, and applyFog takes the fluid's fog in place of the sky's while the eye is in a fluid.
    expect(FOG_GLSL).toContain(FLUID_FOG_GLSL);
    const fog = FOG_GLSL.slice(FOG_GLSL.indexOf('vec3 applyFog('));
    const branch = fog.indexOf('if (eyeFluid > 0.5) return fluidFog(color, length(viewPos));');
    expect(branch).toBeGreaterThan(0);
    expect(branch).toBeLessThan(fog.indexOf('smoothstep(fogStart, fogEnd'));
  });

  test('each fogged fragment (terrain, cutout, ghost, water, sky) declares fogEnd, eyeSky, lightmap and each fluid-fog uniform once, before fluidFog\'s definition (ruling P40), and shares one object per name; no fragment declares waterDeep twice', () => {
    // No test compiles GLSL: a declaration after its first use fails only in the browser, so the order is pinned here.
    const declarations = ['uniform float fogEnd;', 'uniform float eyeSky;', 'uniform sampler2D lightmap;', ...FLUID_FOG_UNIFORMS];
    for (const v of VARIANTS) {
      const m = SYSTEMS[v];
      for (const [name, mat] of Object.entries(fogged(m))) {
        const src = mat.fragmentShader;
        const definition = src.indexOf('vec3 fluidFog(vec3 color, float d)');
        expect(definition, `${v} ${name}`).toBeGreaterThan(0);
        expect(count(src, 'vec3 fluidFog(vec3 color, float d)'), `${v} ${name}`).toBe(1);
        for (const decl of declarations) {
          expect(count(src, decl), `${v} ${name} ${decl}`).toBe(1);
          expect(src.indexOf(decl), `${v} ${name} ${decl}`).toBeLessThan(definition);
        }
        for (const u of ['eyeFluid', 'fluidFogWater', 'fluidFogLava', 'eyeSky', 'fogEnd', 'lightmap']) {
          expect(mat.uniforms[u], `${v} ${name} ${u}`).toBeDefined();
          expect(mat.uniforms[u], `${v} ${name} ${u}`).toBe(m.terrainOpaque.uniforms[u]);
        }
      }
      for (const [name, mat] of Object.entries(all(m))) {
        expect(count(mat.fragmentShader, 'uniform vec3 waterDeep;'), `${v} ${name}`).toBe(name === 'water' ? 1 : 0);
      }
    }
  });

  test('the X-ray material\'s sources hold no eyeFluid and no fluid fog, and its uniforms neither (it has no fog)', () => {
    for (const v of VARIANTS) {
      const x = SYSTEMS[v].xray;
      for (const s of [x.vertexShader, x.fragmentShader]) {
        expect(s, v).not.toContain('eyeFluid');
        expect(s, v).not.toContain('fluidFog');
      }
      for (const u of ['eyeFluid', 'fluidFogWater', 'fluidFogLava']) expect(x.uniforms[u], `${v} ${u}`).toBeUndefined();
      expect(SYSTEMS[v].decodeDebug.fragmentShader, v).not.toContain('eyeFluid');
    }
  });

  test('the sky dome applies the fluid fog at d = fogEnd while the eye is in a fluid, over its own uniforms and the fog\'s', () => {
    for (const v of VARIANTS) {
      const sky = SYSTEMS[v].sky;
      const src = sky.fragmentShader;
      expect(src).toContain('vec3 lightmapAt(float block, float sky)');
      for (const decl of ['uniform float fogEnd;', 'uniform float eyeSky;']) expect(count(src, decl), `${v} ${decl}`).toBe(1);
      expect(src).not.toContain('applyFog');
      const body = src.slice(src.indexOf('void main() {'));
      expect(body).toContain('vec3 c = skyColor(normalize(vDir));\n  if (eyeFluid > 0.5) c = fluidFog(c, fogEnd);\n  gl_FragColor = vec4(c, 1.0);');
      expect(Object.keys(sky.uniforms).sort(), v).toEqual(
        ['eyeFluid', 'eyeSky', 'fluidFogLava', 'fluidFogWater', 'fogEnd', 'lightmap', 'skyHorizon', 'skyZenith', 'sunDir'],
      );
    }
  });

  test('the fog colours: water\'s is Fast water\'s deep colour in linear, lava\'s [255, 90, 20] in linear × 0.6; eyeFluid 0 (none) by default', () => {
    const m = system('batch');
    const linear = (r: number, g: number, b: number): Color => new Color().setRGB(r / 255, g / 255, b / 255, SRGBColorSpace);
    expect((m.water.uniforms['fluidFogWater']!.value as Color).equals(m.water.uniforms['waterDeep']!.value as Color)).toBe(true);
    expect((m.water.uniforms['fluidFogWater']!.value as Color).equals(linear(16, 40, 96))).toBe(true);
    expect((m.water.uniforms['fluidFogLava']!.value as Color).equals(linear(255, 90, 20).multiplyScalar(0.6))).toBe(true);
    expect(m.water.uniforms['eyeFluid']!.value).toBe(0);
  });

  test('setFrameUniforms copies FrameState.eyeFluid into the eyeFluid uniform each frame, without allocation (Review Focus 3)', () => {
    const m = system('mesh');
    const u = m.terrainOpaque.uniforms['eyeFluid']!;
    const seen: number[] = [];
    for (const eyeFluid of [0, 1, 2, 1, 0, 2, 0]) {
      m.setFrameUniforms({ ...FRAME, eyeFluid });
      seen.push(u.value as number);
      expect(m.sky.uniforms['eyeFluid']).toBe(u);
      expect(m.water.uniforms['eyeFluid']).toBe(u);
    }
    expect(seen).toEqual([0, 1, 2, 1, 0, 2, 0]);
    // setFrameUniforms boxes the time and the day and dusk factors it hands on (about 35 B per call measured on Node 24;
    // `zeroAlloc.test.ts`' boxing budget of 256 B per tick covers them), so the copy is read against the same calls at a
    // constant eyeFluid: a surface crossed every 500 frames (20 crossings per 10,000; the frames reuse three states, as
    // the page reuses one) adds under 8 B per call, where one boxed number per call would add 16.
    const BOXING_MAX = 256 * N;
    const frames = [{ ...FRAME, eyeFluid: 0 }, { ...FRAME, eyeFluid: 1 }, { ...FRAME, eyeFluid: 2 }];
    const still = allocationOver(() => m.setFrameUniforms(frames[0]!), 10 * N, BOXING_MAX);
    expectAtRest(still, BOXING_MAX);
    let k = 0;
    const crossing = allocationOver(() => {
      const i = k++;
      m.setFrameUniforms(frames[((i / 500) | 0) % 3]!);
    }, 10 * N, BOXING_MAX);
    expectAtRest(crossing, BOXING_MAX);
    expect(crossing.bytes - still.bytes, `crossing ${crossing.bytes} B, still ${still.bytes} B over ${N} calls`).toBeLessThan(8 * N);
    expect(u.value).toBe(frames[(((k - 1) / 500) | 0) % 3]!.eyeFluid);
  });
});
