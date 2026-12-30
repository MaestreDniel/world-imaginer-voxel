import { DataTexture, NearestFilter, NoColorSpace, RepeatWrapping, RGBAFormat, type WebGLRenderer } from 'three';
import { climateByte } from '../core/climateByte';
import { slowVariation } from '../core/placement';
import { SLOW_VARIATION } from '../textures/look';
import type { VoxelStore } from '../world/store/store';
import type { ColumnListener } from './sectionRenderer';

/**
 * The tint texture (SP8a spec §4.5): temperature and humidity per block column in one 1,024 × 1,024 RGBA8 square that
 * repeats over the world. R is T and G is H as bytes (`core/climateByte.ts`), B is 0, and A is the slow variation of the
 * ground's brightness (`slowVariation`; 128, none, without `SLOW_VARIATION`). Block column (x, z) is texel
 * (x & 1023, z & 1023): columns 64 apart share a square, and the last one shown holds it.
 *
 * three sends the whole square once, at its first use; after that `upload` sends each column written as 16 × 16 texels
 * from a buffer of their own. Never through three's `updateRanges`: it gives the GL the whole array with
 * `UNPACK_SKIP_ROWS`, and Firefox copies the array up to that row on every call (0.4 to 23 ms a column; spec §15.6).
 */
export interface TintTexture {
  readonly texture: DataTexture;
  readonly bytes: number;
  /** Writes column (cx, cz) from its aux A's `tintTH`, [T, H, 0] a block column; the next `upload` sends it. */
  writeColumn(cx: number, cz: number, tintTH: Uint8Array): void;
  /**
   * Sends the columns written since the last call, each square once with its last bytes. Call it before every draw that
   * may follow a `writeColumn`. Allocates nothing.
   */
  upload(r: TintUploader): void;
  dispose(): void;
}

/** What `upload` uses of the renderer: its state, so that three's record of what is bound and set stays true. */
export type TintUploader = Pick<WebGLRenderer, 'initTexture' | 'properties' | 'state' | 'getContext'>;

/** Texels per side, chunk columns per side and blocks per chunk column. */
const SIDE = 1024;
const COLUMNS = 64;
const CHUNK = 16;
/**
 * Past this many columns an upload sends the whole square, so that no frame pays for thousands of calls. In Firefox the
 * square costs 2 ms in the call and 4 ms with the wait for the GPU, and a column 0.02 ms in the call (spec §15.6).
 */
const MAX_COLUMNS = 200;
/** The meadow, where the tint changes nothing: T 0, H −0.4, no variation. */
const MEADOW = [climateByte(0), climateByte(-0.4), 0, 128] as const;

/** A `side` × `side` texture of the meadow: whole numbers, so never filtered, and no colour space. */
function meadowTexture(side: number): DataTexture {
  const data = new Uint8Array(4 * side * side);
  // Whole texels at a time: a million of them.
  new Uint32Array(data.buffer).fill(new Uint32Array(Uint8Array.from(MEADOW).buffer)[0]!);
  const texture = new DataTexture(data, side, side, RGBAFormat);
  texture.colorSpace = NoColorSpace;
  texture.magFilter = NearestFilter;
  texture.minFilter = NearestFilter;
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;
  return texture;
}

/** One texel of the meadow, for materials made without a tint texture (`createMaterialSystem`). */
export function createTintStandIn(): DataTexture {
  return meadowTexture(1);
}

/** The square, the meadow everywhere until a column is written. */
export function createTintTexture(): TintTexture {
  const texture = meadowTexture(SIDE);
  const data = texture.image.data as Uint8Array;
  // Whole texels, and one column's packed: `packed` is `texels` as the bytes the GL wants.
  const square = new Uint32Array(data.buffer);
  const texels = new Uint32Array(CHUNK * CHUNK);
  const packed = new Uint8Array(texels.buffer);
  // The squares written since the last upload, in order, each once.
  const pending = new Uint16Array(COLUMNS * COLUMNS);
  const isPending = new Uint8Array(COLUMNS * COLUMNS);
  let count = 0;
  const clearPending = (): void => {
    for (let i = 0; i < count; i++) isPending[pending[i]!] = 0;
    count = 0;
  };
  // three calls it after sending the whole square (the first use, here or in a draw): everything written is in it.
  texture.onUpdate = clearPending;
  return {
    texture,
    bytes: data.byteLength,
    writeColumn(cx, cz, tintTH) {
      const x0 = CHUNK * (cx & (COLUMNS - 1));
      const z0 = CHUNK * (cz & (COLUMNS - 1));
      let i = 0;
      for (let lz = 0; lz < CHUNK; lz++) {
        let o = 4 * ((z0 + lz) * SIDE + x0);
        for (let lx = 0; lx < CHUNK; lx++) {
          data[o++] = tintTH[i++]!;
          data[o++] = tintTH[i++]!;
          data[o++] = 0;
          i++;
          // Per column, never the whole square at once: a million noise values would hold the page.
          data[o++] = SLOW_VARIATION ? slowVariation(x0 + lx, z0 + lz) : 128;
        }
      }
      const slot = COLUMNS * (cz & (COLUMNS - 1)) + (cx & (COLUMNS - 1));
      if (isPending[slot] === 0) {
        isPending[slot] = 1;
        pending[count++] = slot;
      }
    },
    upload(r) {
      if (count === 0) return;
      r.initTexture(texture); // the first time it sends the whole square, which empties the list
      if (count === 0) return;
      const { state } = r;
      const gl = r.getContext() as WebGL2RenderingContext;
      state.bindTexture(gl.TEXTURE_2D, (r.properties.get(texture) as { readonly __webglTexture: WebGLTexture }).__webglTexture);
      state.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      state.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      state.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
      state.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
      state.pixelStorei(gl.UNPACK_ROW_LENGTH, 0);
      state.pixelStorei(gl.UNPACK_SKIP_PIXELS, 0);
      state.pixelStorei(gl.UNPACK_SKIP_ROWS, 0);
      if (count > MAX_COLUMNS) {
        state.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, SIDE, SIDE, gl.RGBA, gl.UNSIGNED_BYTE, data);
      } else {
        for (let i = 0; i < count; i++) {
          const x0 = CHUNK * (pending[i]! % COLUMNS);
          const z0 = CHUNK * Math.floor(pending[i]! / COLUMNS);
          // By hand: a `subarray` a row would be 16 objects a column.
          let o = 0;
          for (let lz = 0; lz < CHUNK; lz++) {
            const row = (z0 + lz) * SIDE + x0;
            for (let lx = 0; lx < CHUNK; lx++) texels[o++] = square[row + lx]!;
          }
          state.texSubImage2D(gl.TEXTURE_2D, 0, x0, z0, CHUNK, CHUNK, gl.RGBA, gl.UNSIGNED_BYTE, packed);
        }
      }
      clearPending();
    },
    dispose() {
      clearPending();
      texture.dispose();
    },
  };
}

/**
 * Writes each column's tint in the call that shows it (a reveal, a swap or an Apply), before the frame draws: later, it
 * would flash the wrong colour. The aux view is read inside a read section of its own; a column with none keeps what the
 * square held.
 */
export function createTintListener(store: Pick<VoxelStore, 'enterRead' | 'exitRead' | 'final'>, tint: TintTexture): ColumnListener {
  return {
    staged() {},
    shown(cx, cz) {
      store.enterRead();
      try {
        const tintTH = store.final(cx, cz)?.aux()?.tintTH;
        if (tintTH !== undefined) tint.writeColumn(cx, cz, tintTH);
      } finally {
        store.exitRead();
      }
    },
    removed() {},
  };
}
