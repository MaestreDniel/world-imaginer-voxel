import {
  Color, SRGBColorSpace, Vector3, type CompressedArrayTexture, type DataArrayTexture, type DataTexture, type IUniform,
} from 'three';
import { HEIGHT, MIN_Y } from '../../core/constants';
import { PLACEMENT_PERIOD } from '../../core/placement';
import { XRAY_BIOME_COLORS, XRAY_COLORS, XRAY_FLUID_COLORS } from '../xrayPalette';

/**
 * The uniform objects the materials share (SP4a spec §6.4-§6.6): every material's `uniforms` holds the same objects, so
 * `setFrameUniforms` writes each value once per frame and every material sees it. Colours are stored linear: sRGB
 * inputs are converted on the CPU (spec §6.4's colour management).
 */
export interface SharedUniforms {
  /** The tile array (`render/tileArray.ts`), sRGB: the flat colours until `setAlbedo` gives the painted tiles. */
  readonly albedo: IUniform<DataArrayTexture | CompressedArrayTexture>;
  /** The floating origin modulo 1,024 (`originModOf` on each axis), which turns scene cells into the world's (SP8a spec §4.3). */
  readonly originMod: IUniform<Vector3>;
  /** T, H and the slow variation per block column (`render/tintTexture.ts`), bytes: `texelFetch` at the block modulo 1,024 (SP8a spec §4.5). */
  readonly tintMap: IUniform<DataTexture>;
  /** The colours of grass and foliage by climate (`render/climateMap.ts`), sRGB: `texelFetch` at the bytes of T and H (SP8a spec §4.5). */
  readonly climateMap: IUniform<DataArrayTexture>;
  /** The lightmap (`render/lightmap.ts`), linear. */
  readonly lightmap: IUniform<DataTexture>;
  /** The fog's start and end in blocks from the eye, `fogRange` (SP4b spec §6.3). */
  readonly fogStart: IUniform<number>;
  readonly fogEnd: IUniform<number>;
  /** The eye's sky light, 0-15. */
  readonly eyeSky: IUniform<number>;
  readonly skyZenith: IUniform<Color>;
  readonly skyHorizon: IUniform<Color>;
  /** The unit vector towards the sun, x east, y up, z south (`daynight/dayNight.ts`). */
  readonly sunDir: IUniform<Vector3>;
  /**
   * The X-ray toggle (SP6a spec §5.3), 0 or 1: the X-ray's vertex shader collapses every vertex while it is 0, the
   * terrain's (opaque and cutout, not the ghost) and the water's while it is 1.
   */
  readonly xrayOn: IUniform<number>;
  /** The X-ray's depth band, world y: wall fragments outside [xrayYMin, xrayYMax + 1) are discarded (spec §5.2). */
  readonly xrayYMin: IUniform<number>;
  readonly xrayYMax: IUniform<number>;
  /** The X-ray's radius in blocks from the eye: every fragment beyond it is discarded (spec §5.2, D29). */
  readonly xrayRadius: IUniform<number>;
  /** The X-ray's 16 colours by kind (`render/xrayPalette.ts`), linear. */
  readonly xrayPalette: IUniform<Color[]>;
  /** The X-ray's 16 colours by cave biome (`XRAY_BIOME_COLORS`, SP6b spec §7.2), linear. */
  readonly xrayBiomePalette: IUniform<Color[]>;
  /** The X-ray's colour mode (SP6b spec §7.2), 0 or 1: its walls by kind (0) or by cave biome (1); the film by kind. */
  readonly xrayColorMode: IUniform<number>;
  /** The X-ray's 4 colours by fluid (`XRAY_FLUID_COLORS`, SP7a spec §10.1), linear: water blue, lava orange. */
  readonly xrayFluidPalette: IUniform<Color[]>;
  /** How far a flooded or lava-filled wall's colour is mixed toward its fluid's, `XRAY_FLUID_MIX` (SP7a spec §10.1). */
  readonly xrayFluidMix: IUniform<number>;
  /** The water tier (SP7a spec §7, D28), 0 Fast or 1 Fancy: one water program, its fragment shader branches on it. */
  readonly waterTier: IUniform<number>;
  /** The frame's clock in seconds, wrapped every 3,600 s (`FrameState.seconds`): Fancy's ripples scroll with it. */
  readonly timeSeconds: IUniform<number>;
  /** The fluid at the eye (`FrameState.eyeFluid`, SP7a spec §8, D29): 0 none, 1 water, 2 lava; the fluid fog follows it. */
  readonly eyeFluid: IUniform<number>;
  /** The underwater fog's colour before the lightmap: Fast water's deep colour, linear (SP7a spec §8). */
  readonly fluidFogWater: IUniform<Color>;
  /** The lava fog's colour, linear (SP7a spec §8). */
  readonly fluidFogLava: IUniform<Color>;
}

/** The origin's coordinate `v` modulo 1,024, 0 … 1,023 also below zero: a block's look repeats that often (`core/placement.ts`). */
export function originModOf(v: number): number {
  return ((v % PLACEMENT_PERIOD) + PLACEMENT_PERIOD) % PLACEMENT_PERIOD;
}

/** Shared uniforms over `albedo`, the lightmap texture, the tint map and the climate map, at full day until the first `setFrameUniforms`. */
export function createSharedUniforms(
  albedo: DataArrayTexture | CompressedArrayTexture, lightmap: DataTexture, tintMap: DataTexture, climateMap: DataArrayTexture,
): SharedUniforms {
  return {
    albedo: { value: albedo },
    originMod: { value: new Vector3() },
    tintMap: { value: tintMap },
    climateMap: { value: climateMap },
    lightmap: { value: lightmap },
    fogStart: { value: 0 },
    fogEnd: { value: 1 },
    eyeSky: { value: 15 },
    skyZenith: { value: new Color() },
    skyHorizon: { value: new Color() },
    sunDir: { value: new Vector3(0, 1, 0) },
    xrayOn: { value: 0 },
    xrayYMin: { value: MIN_Y },
    xrayYMax: { value: MIN_Y + HEIGHT - 1 },
    xrayRadius: { value: 0 },
    xrayPalette: { value: XRAY_COLORS.map((hex) => new Color().setStyle(hex, SRGBColorSpace)) },
    xrayBiomePalette: { value: XRAY_BIOME_COLORS.map((hex) => new Color().setStyle(hex, SRGBColorSpace)) },
    xrayColorMode: { value: 0 },
    xrayFluidPalette: { value: XRAY_FLUID_COLORS.map((hex) => new Color().setStyle(hex, SRGBColorSpace)) },
    xrayFluidMix: { value: XRAY_FLUID_MIX },
    waterTier: { value: 1 },
    timeSeconds: { value: 0 },
    eyeFluid: { value: 0 },
    fluidFogWater: { value: linear(...WATER_DEEP) },
    fluidFogLava: { value: linear(...LAVA_FOG).multiplyScalar(LAVA_FOG_SCALE) },
  };
}

type Uniforms = Record<string, IUniform>;

/** The sky's uniforms: the gradient stops and the sun (the sky dome's own, and the base of the lit materials'). */
export function skyUniforms(u: SharedUniforms): Uniforms {
  return { skyZenith: u.skyZenith, skyHorizon: u.skyHorizon, sunDir: u.sunDir };
}

/**
 * The sky dome's material (SP7a spec §8): its own uniforms, and what the fluid fog at `fogEnd` reads (the eye's fluid,
 * the fog's end, the eye's sky light, the lightmap and the two fog colours).
 */
export function skyDomeUniforms(u: SharedUniforms): Uniforms {
  return {
    ...skyUniforms(u),
    eyeFluid: u.eyeFluid,
    fogEnd: u.fogEnd,
    eyeSky: u.eyeSky,
    lightmap: u.lightmap,
    fluidFogWater: u.fluidFogWater,
    fluidFogLava: u.fluidFogLava,
  };
}

/** The lightmap, the sky colour and the fog (the fluid fog included): what terrain and water read besides their own uniforms. */
function litUniforms(u: SharedUniforms): Uniforms {
  return {
    ...skyUniforms(u),
    lightmap: u.lightmap,
    fogStart: u.fogStart,
    fogEnd: u.fogEnd,
    eyeSky: u.eyeSky,
    eyeFluid: u.eyeFluid,
    fluidFogWater: u.fluidFogWater,
    fluidFogLava: u.fluidFogLava,
  };
}

/** The terrain's uniforms without the X-ray toggle: the ghost's base (it is never collapsed, SP6a spec §5.3). */
function terrainBaseUniforms(u: SharedUniforms): Uniforms {
  return { ...litUniforms(u), albedo: u.albedo, originMod: u.originMod, tintMap: u.tintMap, climateMap: u.climateMap };
}

/** Terrain's uniforms (opaque and cutout share them all): the base and the X-ray toggle its vertex shader collapses on. */
export function terrainUniforms(u: SharedUniforms): Uniforms {
  return { ...terrainBaseUniforms(u), xrayOn: u.xrayOn };
}

/** The sRGB colour [r, g, b] (0-255) in linear. */
const linear = (r: number, g: number, b: number): Color => new Color().setRGB(r / 255, g / 255, b / 255, SRGBColorSpace);

/** Fast water's alpha and its shallow and deep colours, sRGB [64, 128, 230] and [16, 40, 96] (spec §6.4). */
export const WATER_ALPHA = 0.72;
export const WATER_SHALLOW = [64, 128, 230] as const;
const WATER_DEEP = [16, 40, 96] as const;
/** The lava fog's colour, sRGB [255, 90, 20], scaled by 0.6 in linear (SP7a spec §8). */
const LAVA_FOG = [255, 90, 20] as const;
const LAVA_FOG_SCALE = 0.6;

/**
 * Water's uniforms: the shared ones, the X-ray toggle (its vertex shader collapses on it, SP6a spec §5.3), the tier and
 * the clock (SP7a spec §7, D28), Fast's alpha and its two colours in linear (one tint until SP8a).
 */
export function waterUniforms(u: SharedUniforms): Uniforms {
  return {
    ...litUniforms(u),
    xrayOn: u.xrayOn,
    waterTier: u.waterTier,
    timeSeconds: u.timeSeconds,
    alpha: { value: WATER_ALPHA },
    waterShallow: { value: linear(...WATER_SHALLOW) },
    waterDeep: { value: linear(...WATER_DEEP) },
  };
}

/** The X-ray's fluid tint: a flooded or lava-filled wall's kind or biome colour mixed halfway to its fluid's (SP7a §10.1). */
export const XRAY_FLUID_MIX = 0.5;

/** The selection tool's ghost's alpha (SP5c spec §6.2, D11). */
export const GHOST_ALPHA = 0.45;

/**
 * The ghost's uniforms (SP5c spec §6.2, D25): terrain's, shared, plus its own alpha and `ghostTurns`, the quarter turns
 * (0-3) its side faces are remapped by; not the X-ray toggle, which its source never reads (SP6a spec §5.3).
 */
export function ghostUniforms(u: SharedUniforms): Uniforms {
  return { ...terrainBaseUniforms(u), ghostAlpha: { value: GHOST_ALPHA }, ghostTurns: { value: 0 } };
}

/**
 * The X-ray's uniforms (SP6a spec §5.2, §5.3): the toggle, the band, the radius and the palette, and the fog's start
 * and end, over which its walls and film fade to 0; SP6b's biome palette and colour mode (spec §7.2); SP7a's fluid
 * palette and mix (spec §10.1). No lightmap: the light floor and night vision do not touch it.
 */
export function xrayUniforms(u: SharedUniforms): Uniforms {
  return {
    fogStart: u.fogStart,
    fogEnd: u.fogEnd,
    xrayOn: u.xrayOn,
    xrayYMin: u.xrayYMin,
    xrayYMax: u.xrayYMax,
    xrayRadius: u.xrayRadius,
    xrayPalette: u.xrayPalette,
    xrayBiomePalette: u.xrayBiomePalette,
    xrayColorMode: u.xrayColorMode,
    xrayFluidPalette: u.xrayFluidPalette,
    xrayFluidMix: u.xrayFluidMix,
  };
}
