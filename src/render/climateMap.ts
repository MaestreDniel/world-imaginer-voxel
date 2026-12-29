import { ClampToEdgeWrapping, DataArrayTexture, NearestFilter, RGBAFormat, SRGBColorSpace } from 'three';
import { climateMaps, CLIMATE_POINTS } from '../textures/climateColors';

/**
 * The two colour maps (SP8a spec §4.5): the colour of grass (layer 0) and of foliage (layer 1) by climate, 256 × 256
 * RGBA8, x the byte of the temperature and y the byte of the humidity (`core/climateByte.ts`). The terrain's shader reads
 * one texel of them for each tinted pixel (`tintFactor`); they are sRGB, so the card hands it linear light.
 */
export interface ClimateMap {
  readonly texture: DataArrayTexture;
  readonly bytes: number;
  dispose(): void;
}

function mapTexture(data: Uint8Array<ArrayBuffer>, side: number): DataArrayTexture {
  const texture = new DataArrayTexture(data, side, side, 2);
  texture.format = RGBAFormat;
  texture.colorSpace = SRGBColorSpace;
  texture.magFilter = NearestFilter;
  texture.minFilter = NearestFilter;
  texture.wrapS = ClampToEdgeWrapping;
  texture.wrapT = ClampToEdgeWrapping;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;
  return texture;
}

/** One texel a layer, the meadow's, for materials made without the maps (`createMaterialSystem`). */
export function createClimateStandIn(): DataArrayTexture {
  const { grass, foliage } = CLIMATE_POINTS[0]!;
  return mapTexture(Uint8Array.of(...grass, 255, ...foliage, 255), 1);
}

/** The maps, made here and never changed. */
export function createClimateMap(): ClimateMap {
  const data = climateMaps() as Uint8Array<ArrayBuffer>;
  const texture = mapTexture(data, 256);
  return { texture, bytes: data.byteLength, dispose: () => texture.dispose() };
}
