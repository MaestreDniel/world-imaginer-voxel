import { DataTexture, NearestFilter, NoColorSpace, RepeatWrapping, RGBAFormat } from 'three';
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
 */
export interface TintTexture {
  readonly texture: DataTexture;
  readonly bytes: number;
  /** Writes column (cx, cz) from its aux A's `tintTH`, [T, H, 0] a block column; the next draw uploads it. */
  writeColumn(cx: number, cz: number, tintTH: Uint8Array): void;
  dispose(): void;
}

/** Texels per side, chunk columns per side and blocks per chunk column. */
const SIDE = 1024;
const COLUMNS = 64;
const CHUNK = 16;
/** Past this many ranges (64 columns of 16 rows) the next upload sends the whole square. */
const MAX_RANGES = 64 * CHUNK;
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
  // Whether the next upload sends everything, so no range may exist: with one, three sends only the ranges and leaves
  // the rest at zero. True until the first upload and after an overflow.
  let whole = true;
  texture.onUpdate = () => { whole = false; };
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
      if (!whole && texture.updateRanges.length >= MAX_RANGES) {
        texture.clearUpdateRanges();
        whole = true;
      }
      // In array elements, one range a row.
      if (!whole) for (let lz = 0; lz < CHUNK; lz++) texture.addUpdateRange(4 * ((z0 + lz) * SIDE + x0), 4 * CHUNK);
      texture.needsUpdate = true;
    },
    dispose() {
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
