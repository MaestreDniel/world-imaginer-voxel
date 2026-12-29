import {
  AdditiveBlending, DoubleSide, FrontSide, GLSL3, NoBlending, ShaderMaterial, SRGBColorSpace, type CompressedArrayTexture,
  type DataArrayTexture, type DataTexture,
} from 'three';
import { dayFactor, duskFactor, skyColorsInto, sunDirectionInto } from '../../daynight/dayNight';
import { createClimateStandIn } from '../climateMap';
import type { FrameState } from '../frameState';
import { createLightmap } from '../lightmap';
import { createTintStandIn } from '../tintTexture';
import { SKY_FRAGMENT, SKY_VERTEX } from './glsl/sky.glsl';
import { DECODE_DEBUG_FRAGMENT, decodeDebugVertex, TERRAIN_FRAGMENT, terrainVertex } from './glsl/terrain.glsl';
import { WATER_FRAGMENT, waterVertex } from './glsl/water.glsl';
import { XRAY_FRAGMENT, xrayVertex } from './glsl/xray.glsl';
import {
  createSharedUniforms, ghostUniforms, originModOf, skyDomeUniforms, terrainUniforms, waterUniforms, xrayUniforms,
} from './uniforms';

/**
 * Materials v1 (SP4a spec §6.4-§6.6, master §4.6): terrain (opaque and cutout), water (Fast and Fancy in one program,
 * the `waterTier` uniform branching; SP7a spec §7, D28), the sky dome and the spike's decode-debug material, all
 * `ShaderMaterial`s with `glslVersion: GLSL3`. The terrain and water materials come in a RegionBatch variant
 * (`'batch'`, three's batching chunks) and a RegionMesh variant (`'mesh'`, `REGION_MESH`, no batching chunks),
 * generated from the same GLSL (spec §6.2, D7). The selection tool's ghost (SP5c spec §6.2, D25) is
 * the cutout terrain with a `GHOST` define, translucent, turned by a uniform and floored in light; its boxes and the
 * outline use three's built-in line materials (`render/selection.ts`). The X-ray (SP6a spec §5.2, §5.3) has its own
 * material in both variants (`glsl/xray.glsl.ts`), additive and unlit, and the shared uniform `xrayOn` collapses either
 * it (off) or the terrain and water (on). Lava, clouds, lod and shadowDepth come with their SPs.
 */

/** Which section renderer the materials serve: RegionBatch or RegionMesh (spec §6.2). */
export type MaterialVariant = 'batch' | 'mesh';

export interface MaterialSettings {
  readonly variant: MaterialVariant;
  readonly ao: boolean;
  readonly smoothLight: boolean;
}

/** The textures by block column or climate that the terrain and the ghost read (SP8a spec §4.5); they stay their owner's to free. */
export interface TerrainMaps {
  /** The tint texture (`render/tintTexture.ts`); without it one texel of the meadow stands in. */
  readonly tintMap?: DataTexture;
  /** The two colour maps (`render/climateMap.ts`); without them one texel a layer, the meadow's, stands in. */
  readonly climateMap?: DataArrayTexture;
}

export interface MaterialSystem {
  readonly variant: MaterialVariant;
  readonly terrainOpaque: ShaderMaterial;
  readonly terrainCutout: ShaderMaterial;
  readonly water: ShaderMaterial;
  readonly sky: ShaderMaterial;
  /** Writes each vertex's `data` word as RGBA bytes (the spike's decode check, spec §1.2). */
  readonly decodeDebug: ShaderMaterial;
  /**
   * The selection tool's ghost (SP5c spec §6.2, D25): the variant's terrain vertex shader and `TERRAIN_FRAGMENT` with
   * `CUTOUT` and `GHOST`, translucent (alpha `GHOST_ALPHA`), no depth write, depth-tested, double-sided in one pass.
   */
  readonly ghost: ShaderMaterial;
  /**
   * The X-ray's walls and film (SP6a spec §5.2): the variant's X-ray shaders, additive, no depth write or test,
   * double-sided in one pass, transparent (three's transparent list, at the pass-3 objects' `XRAY_ORDER`).
   */
  readonly xray: ShaderMaterial;
  readonly lightmap: ReturnType<typeof createLightmap>;
  /**
   * Writes the frame's fog, eye light, eye fluid (`eyeFluid`, SP7a spec §8), sky, sun and clock (`timeSeconds`, SP7a
   * spec §7) uniforms and hands the lightmap the frame's day, dusk, brightness and night vision (it rebuilds only when
   * they moved a step); allocates nothing (SP4b spec §3.10, SP6a spec §6.2).
   */
  setFrameUniforms(f: FrameState): void;
  /**
   * Writes the floating origin (x, y, z), in blocks, modulo 1,024 for the terrain and the ghost, so each block keeps its
   * variant and its turn when the origin moves (SP8a spec §4.3); allocates nothing.
   */
  setOrigin(x: number, y: number, z: number): void;
  /** Writes the ghost's `ghostTurns` uniform, its quarter turns `q` (0-3); allocates nothing (SP5c spec §6.2). */
  setGhostTurns(q: number): void;
  /**
   * Writes the X-ray's uniforms (SP6a spec §5.3): `xrayOn` (1 on, 0 off), the band `yMin` … `yMax` (world y) and the
   * radius in blocks from the eye; uniforms only, allocates nothing.
   */
  setXray(on: boolean, yMin: number, yMax: number, radius: number): void;
  /**
   * Writes the X-ray's `xrayColorMode` (SP6b spec §7.2): its walls by kind (0) or by cave biome (1); one uniform,
   * allocates nothing.
   */
  setXrayColorMode(mode: 0 | 1): void;
  /**
   * Writes the water's `waterTier` (SP7a spec §7, D28): Fast (0) or Fancy (1); one uniform, no recompile, allocates
   * nothing.
   */
  setWaterTier(tier: 0 | 1): void;
  /**
   * Swaps the tile array that the terrain and the ghost read (SP8a spec §4.4); one uniform, no recompile. The old array
   * stays its owner's to free.
   */
  setAlbedo(t: DataArrayTexture | CompressedArrayTexture): void;
  /** Frees the materials, the lightmap and any stand-in map; the albedo array and the maps given stay their owner's. */
  dispose(): void;
}

/**
 * The fog distances (SP4b spec §6.3, D17), written into `out` and returned: end (rd − 1)·16, where every gap at the mesh
 * disc's rim is fully fogged, start `band` blocks before it, never below 0 (RD12 112-176). `rd` is the fog's render
 * distance, fractional while a raise eases outward (spec §5).
 */
export function fogRange(rd: number, band: number, out: { start: number; end: number }): { start: number; end: number } {
  const end = (rd - 1) * 16;
  out.start = Math.max(0, end - band);
  out.end = end;
  return out;
}

type Defines = Record<string, string>;

/** The materials of `s.variant` over `albedo` (the tile array, `render/tileArray.ts`) and `maps`. */
export function createMaterialSystem(
  s: MaterialSettings, albedo: DataArrayTexture | CompressedArrayTexture, maps?: TerrainMaps,
): MaterialSystem {
  const lightmap = createLightmap();
  const tintMap = maps?.tintMap ?? createTintStandIn();
  const climateMap = maps?.climateMap ?? createClimateStandIn();
  const u = createSharedUniforms(albedo, lightmap.texture, tintMap, climateMap);
  const lightDefines = (): Defines => (s.smoothLight ? { SMOOTH_LIGHT: '' } : {});
  const terrainDefines = (): Defines => ({ ...lightDefines(), ...(s.ao ? { TERRAIN_AO: '' } : {}) });

  const terrain = (cutout: boolean): ShaderMaterial =>
    new ShaderMaterial({
      name: cutout ? 'terrainCutout' : 'terrainOpaque',
      glslVersion: GLSL3,
      uniforms: terrainUniforms(u),
      defines: cutout ? { ...terrainDefines(), CUTOUT: '' } : terrainDefines(),
      vertexShader: terrainVertex(s.variant),
      fragmentShader: TERRAIN_FRAGMENT,
      side: cutout ? DoubleSide : FrontSide,
      // A leaf's whole face lies on one plane with the side of the water beside it, and wins there (SP8a spec §4.6).
      ...(cutout ? { polygonOffset: true, polygonOffsetFactor: -1 / 8, polygonOffsetUnits: -1 } : {}),
    });
  const terrainOpaque = terrain(false);
  const terrainCutout = terrain(true);
  const water = new ShaderMaterial({
    name: 'waterFast',
    glslVersion: GLSL3,
    uniforms: waterUniforms(u),
    defines: lightDefines(),
    vertexShader: waterVertex(s.variant),
    fragmentShader: WATER_FRAGMENT,
    transparent: true,
    depthWrite: true,
    side: DoubleSide,
  });
  const sky = new ShaderMaterial({
    name: 'sky',
    glslVersion: GLSL3,
    uniforms: skyDomeUniforms(u),
    vertexShader: SKY_VERTEX,
    fragmentShader: SKY_FRAGMENT,
    depthWrite: false,
    side: DoubleSide,
  });
  const decodeDebug = new ShaderMaterial({
    name: 'decodeDebug',
    glslVersion: GLSL3,
    vertexShader: decodeDebugVertex(s.variant),
    fragmentShader: DECODE_DEBUG_FRAGMENT,
    blending: NoBlending,
    toneMapped: false,
  });
  const ghostU = ghostUniforms(u);
  const ghost = new ShaderMaterial({
    name: 'ghost',
    glslVersion: GLSL3,
    uniforms: ghostU,
    defines: { ...terrainDefines(), CUTOUT: '', GHOST: '' },
    vertexShader: terrainVertex(s.variant),
    fragmentShader: TERRAIN_FRAGMENT,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    side: DoubleSide,
    // Ruling P16: one pass, where three would draw a double-sided transparent material in two (back faces, then front).
    // A `ShaderMaterial` has this on by default (r186), so the water, which does not set it, is drawn in one pass too.
    forceSinglePass: true,
  });
  const turns = ghostU['ghostTurns']!;
  const xray = new ShaderMaterial({
    name: 'xray',
    glslVersion: GLSL3,
    uniforms: xrayUniforms(u),
    vertexShader: xrayVertex(s.variant),
    fragmentShader: XRAY_FRAGMENT,
    blending: AdditiveBlending,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    side: DoubleSide,
    // As the ghost's (ruling P16): one pass of a double-sided transparent material, so the result needs no sorting.
    forceSinglePass: true,
  });
  const materials = [terrainOpaque, terrainCutout, water, sky, decodeDebug, ghost, xray];

  // The frame's scratch: setFrameUniforms writes into these, so a frame allocates nothing (SP4b spec §3.10).
  const fog = { start: 0, end: 0 };
  const zenith = new Float64Array(3);
  const horizon = new Float64Array(3);
  const sun = new Float64Array(3);
  return {
    variant: s.variant,
    terrainOpaque,
    terrainCutout,
    water,
    sky,
    decodeDebug,
    ghost,
    xray,
    lightmap,
    setFrameUniforms(f) {
      fogRange(f.rd, f.fogBand, fog);
      u.fogStart.value = fog.start;
      u.fogEnd.value = fog.end;
      u.eyeSky.value = f.eyeSky;
      u.timeSeconds.value = f.seconds;
      u.eyeFluid.value = f.eyeFluid;
      skyColorsInto(f.t, zenith, horizon);
      u.skyZenith.value.setRGB(zenith[0]!, zenith[1]!, zenith[2]!, SRGBColorSpace);
      u.skyHorizon.value.setRGB(horizon[0]!, horizon[1]!, horizon[2]!, SRGBColorSpace);
      sunDirectionInto(f.t, sun);
      u.sunDir.value.set(sun[0]!, sun[1]!, sun[2]!);
      lightmap.update(dayFactor(f.t), duskFactor(f.t), f.brightness, f.nightVision);
    },
    setOrigin(x, y, z) {
      u.originMod.value.set(originModOf(x), originModOf(y), originModOf(z));
    },
    setGhostTurns(q) {
      turns.value = q;
    },
    setXray(on, yMin, yMax, radius) {
      u.xrayOn.value = on ? 1 : 0;
      u.xrayYMin.value = yMin;
      u.xrayYMax.value = yMax;
      u.xrayRadius.value = radius;
    },
    setXrayColorMode(mode) {
      u.xrayColorMode.value = mode;
    },
    setWaterTier(tier) {
      u.waterTier.value = tier;
    },
    setAlbedo(t) {
      u.albedo.value = t;
    },
    dispose() {
      for (const m of materials) m.dispose();
      lightmap.texture.dispose();
      if (tintMap !== maps?.tintMap) tintMap.dispose();
      if (climateMap !== maps?.climateMap) climateMap.dispose();
    },
  };
}
