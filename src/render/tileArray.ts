import {
  CompressedArrayTexture, LinearMipmapLinearFilter, NearestFilter, RepeatWrapping, RGBAFormat, SRGBColorSpace, UnsignedByteType,
  type CompressedPixelFormat, type WebGLRenderer,
} from 'three';
import { LAYER_COUNT } from '../textures/layers';
import { ANISOTROPY } from '../textures/look';
import { LEVELS, type PaintedTiles } from '../textures/paint';

/**
 * The tiles' texture array with the painters' own mips (SP8a spec §4.4): 32 × 32 × `LAYER_COUNT` RGBA8, sRGB, nearest up
 * close and trilinear from afar. three sends only level 0 of a `DataArrayTexture`, and all six of a
 * `CompressedArrayTexture`, plain data included (spec §6, answer 4).
 */

export interface TileArray {
  readonly texture: CompressedArrayTexture;
  /** Every level's bytes, as the GPU holds them. */
  readonly bytes: number;
  dispose(): void;
}

/** The array over `t`'s levels, not copied; `RangeError` when a level's length is wrong or their number is. */
export function createTileArray(t: PaintedTiles): TileArray {
  if (t.levels.length !== LEVELS) throw new RangeError(`tile array: ${t.levels.length} levels, not ${LEVELS}`);
  let bytes = 0;
  const mipmaps = t.levels.map((data, k) => {
    const side = 32 >> k;
    const want = LAYER_COUNT * side * side * 4;
    if (data.length !== want) throw new RangeError(`tile array: level ${k} holds ${data.length} bytes, not ${want}`);
    bytes += want;
    return { data, width: side, height: side };
  });
  // The type asks for a compressed format, but three uploads RGBA too: SP8a's trial read every texel of the six levels back.
  const format = RGBAFormat as unknown as CompressedPixelFormat;
  const texture = new CompressedArrayTexture(mipmaps, 32, 32, LAYER_COUNT, format, UnsignedByteType);
  texture.colorSpace = SRGBColorSpace;
  texture.magFilter = NearestFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  texture.generateMipmaps = false;
  // The constructor does not set it, and three sends nothing while `version` is 0.
  texture.needsUpdate = true;
  return { texture, bytes, dispose: () => texture.dispose() };
}

/**
 * Sends the array to the GPU, sets its anisotropy to `ANISOTROPY` or the card's maximum, and returns the value read back
 * (1 without the extension). three skips a texture's `anisotropy` when its `magFilter` is nearest, with no error.
 * On a `software` renderer it stays 1: with more, SwiftShader blends the texels up close and draws about 40 % fewer frames.
 */
export function uploadTiles(r: WebGLRenderer, a: TileArray, software: boolean): number {
  r.initTexture(a.texture);
  const ext = r.extensions.get('EXT_texture_filter_anisotropic') as EXT_texture_filter_anisotropic | null;
  if (ext === null) return 1;
  const gl = r.getContext() as WebGL2RenderingContext;
  const { __webglTexture } = r.properties.get(a.texture) as { readonly __webglTexture: WebGLTexture };
  // Through three's state, so that its record of what is bound stays true.
  r.state.bindTexture(gl.TEXTURE_2D_ARRAY, __webglTexture);
  gl.texParameterf(gl.TEXTURE_2D_ARRAY, ext.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(software ? 1 : ANISOTROPY, r.capabilities.getMaxAnisotropy()));
  return gl.getTexParameter(gl.TEXTURE_2D_ARRAY, ext.TEXTURE_MAX_ANISOTROPY_EXT) as number;
}
