import { NearestFilter, NoColorSpace, RepeatWrapping, RGBAFormat } from 'three';
import { describe, expect, test } from 'vitest';
import { slowVariation } from '../../src/core/placement';
import type { ColumnMeshPayload } from '../../src/mesh/column';
import { createTintListener, createTintTexture, type TintTexture } from '../../src/render/tintTexture';
import { SLOW_VARIATION } from '../../src/textures/look';
import type { ColumnView } from '../../src/world/store/api';

/** A column's `tintTH`: the same T and H in every block column, and a third byte the texture must not take. */
function bytesOf(t: number, h: number): Uint8Array {
  const out = new Uint8Array(768);
  for (let i = 0; i < 768; i += 3) out.set([t, h, 77], i);
  return out;
}

const dataOf = (t: TintTexture): Uint8Array => t.texture.image.data as Uint8Array;
/** The texel at (x, z) of the square. */
const texel = (t: TintTexture, x: number, z: number): number[] => [...dataOf(t).subarray(4 * (z * 1024 + x), 4 * (z * 1024 + x) + 4)];
const alphaOf = (x: number, z: number): number => (SLOW_VARIATION ? slowVariation(x, z) : 128);

/** The tint texture after its first upload. */
function uploaded(): TintTexture {
  const t = createTintTexture();
  t.texture.onUpdate!(t.texture);
  return t;
}

describe('the tint texture (SP8a spec §4.5)', () => {
  test('starts as the meadow', () => {
    const t = createTintTexture();
    const { image } = t.texture;
    expect([image.width, image.height]).toEqual([1024, 1024]);
    expect(t.texture.format).toBe(RGBAFormat);
    expect(t.texture.colorSpace).toBe(NoColorSpace);
    expect([t.texture.magFilter, t.texture.minFilter]).toEqual([NearestFilter, NearestFilter]);
    expect([t.texture.wrapS, t.texture.wrapT]).toEqual([RepeatWrapping, RepeatWrapping]);
    expect(t.texture.generateMipmaps).toBe(false);
    expect(t.bytes).toBe(4_194_304);
    expect(dataOf(t)).toHaveLength(4_194_304);
    expect(texel(t, 0, 0)).toEqual([128, 80, 0, 128]);
    expect(texel(t, 1023, 1023)).toEqual([128, 80, 0, 128]);
  });

  test('before the first upload no range exists, however many columns arrive', () => {
    const t = createTintTexture();
    for (let cx = 0; cx < 5; cx++) t.writeColumn(cx, 0, bytesOf(200, 90));
    expect(t.texture.updateRanges).toEqual([]); // three would send only the ranges and leave the rest 0
    const v = t.texture.version;
    expect(v).toBeGreaterThan(0);
    t.texture.onUpdate!(t.texture); // three calls it after each upload
    t.writeColumn(-1, 65, bytesOf(10, 20));
    expect(t.texture.updateRanges).toHaveLength(16);
    expect(t.texture.updateRanges[0]).toEqual({ start: 4 * (16 * 1024 + 63 * 16), count: 64 });
    expect(t.texture.version).toBe(v + 1);
  });

  test('a column\'s bytes go to its own texels, x along the row, and to no other', () => {
    const t = uploaded();
    const tint = new Uint8Array(768);
    for (let i = 0; i < 256; i++) tint.set([i, 255 - i, 9], 3 * i);
    t.writeColumn(-1, 65, tint);
    for (const [lx, lz] of [[0, 0], [15, 0], [0, 1], [7, 9], [15, 15]] as const) {
      const i = 16 * lz + lx;
      expect(texel(t, 1008 + lx, 16 + lz), `${lx}, ${lz}`).toEqual([i, 255 - i, 0, alphaOf(-16 + lx, 1040 + lz)]);
    }
    for (const [x, z] of [[1007, 16], [0, 16], [1008, 15], [1008, 32]] as const) expect(texel(t, x, z), `${x}, ${z}`).toEqual([128, 80, 0, 128]);
    expect(t.texture.updateRanges.map((r) => r.start)).toEqual(Array.from({ length: 16 }, (_, r) => 4 * ((16 + r) * 1024 + 1008)));
  });

  test('columns 64 apart share a square: the last one shown wins', () => {
    const t = createTintTexture();
    t.writeColumn(3, 7, bytesOf(200, 90));
    expect(texel(t, 48, 112).slice(0, 3)).toEqual([200, 90, 0]);
    t.writeColumn(67, -57, bytesOf(10, 20));
    for (const [x, z] of [[48, 112], [63, 127]] as const) expect(texel(t, x, z)).toEqual([10, 20, 0, alphaOf(x, z)]);
  });

  test('more than 64 columns between two uploads go as one whole upload', () => {
    const t = uploaded();
    const tint = bytesOf(1, 2);
    for (let i = 0; i < 64; i++) t.writeColumn(i, 0, tint);
    expect(t.texture.updateRanges).toHaveLength(64 * 16);
    t.writeColumn(0, 1, tint);
    expect(t.texture.updateRanges).toEqual([]);
    t.writeColumn(1, 1, tint);
    expect(t.texture.updateRanges).toEqual([]);
    t.texture.onUpdate!(t.texture);
    t.writeColumn(2, 1, tint);
    expect(t.texture.updateRanges).toHaveLength(16);
  });

  test('alpha', () => {
    const t = createTintTexture();
    for (const [cx, cz] of [[0, 0], [5, 9], [-3, -70]] as const) {
      t.writeColumn(cx, cz, bytesOf(128, 80));
      for (let lz = 0; lz < 16; lz++) for (let lx = 0; lx < 16; lx++) {
        const x = 16 * cx + lx, z = 16 * cz + lz;
        expect(texel(t, x & 1023, z & 1023)[3], `${x}, ${z}`).toBe(alphaOf(x, z));
      }
    }
    // The variation repeats as the square does, so columns that share a square agree on it.
    for (const [x, z] of [[0, 0], [37, 901], [1023, 512]] as const) {
      expect(slowVariation(x + 1024, z)).toBe(slowVariation(x, z));
      expect(slowVariation(x, z - 1024)).toBe(slowVariation(x, z));
    }
  });

  test('dispose frees the texture', () => {
    const t = createTintTexture();
    let disposed = 0;
    t.texture.addEventListener('dispose', () => { disposed++; });
    t.dispose();
    expect(disposed).toBe(1);
  });
});

describe('the tint listener', () => {
  /** A store whose `final` is `final`, and a tint texture, both recording their calls. */
  function setup(final: () => ColumnView | null) {
    const calls: string[] = [];
    const written: Array<[number, number, Uint8Array]> = [];
    const store = {
      enterRead: () => { calls.push('enterRead'); },
      exitRead: () => { calls.push('exitRead'); },
      final: (cx: number, cz: number) => {
        calls.push(`final ${cx},${cz}`);
        return final();
      },
    };
    const tint = { writeColumn: (cx: number, cz: number, tintTH: Uint8Array) => { written.push([cx, cz, tintTH]); } } as unknown as TintTexture;
    return { calls, written, listener: createTintListener(store, tint) };
  }
  const READ = ['enterRead', 'final 4,-2', 'exitRead'];

  test('the listener reads tintTH inside its own read section', () => {
    const tintTH = bytesOf(200, 90);
    const full = setup(() => ({ aux: () => ({ tintTH }) }) as unknown as ColumnView);
    full.listener.shown(4, -2);
    expect(full.calls).toEqual(READ);
    expect(full.written).toHaveLength(1);
    expect(full.written[0]!.slice(0, 2)).toEqual([4, -2]);
    expect(full.written[0]![2]).toBe(tintTH);

    // Neither a null column nor one without aux writes, and both leave the section.
    for (const view of [null, { aux: () => null } as unknown as ColumnView]) {
      const none = setup(() => view);
      none.listener.shown(4, -2);
      expect(none.calls).toEqual(READ);
      expect(none.written).toEqual([]);
    }
    const broken = setup(() => { throw new Error('stale'); });
    expect(() => broken.listener.shown(4, -2)).toThrow('stale');
    expect(broken.calls).toEqual(READ);
    expect(broken.written).toEqual([]);

    const idle = setup(() => { throw new Error('read'); });
    idle.listener.staged({} as ColumnMeshPayload);
    idle.listener.removed(4, -2);
    expect(idle.calls).toEqual([]);
    expect(idle.written).toEqual([]);
  });

  test('the tint is written before the section is left', () => {
    const order: string[] = [];
    const store = {
      enterRead: () => { order.push('enter'); },
      exitRead: () => { order.push('exit'); },
      final: () => ({ aux: () => ({ tintTH: bytesOf(1, 2) }) }) as unknown as ColumnView,
    };
    createTintListener(store, { writeColumn: () => { order.push('write'); } } as unknown as TintTexture).shown(0, 0);
    expect(order).toEqual(['enter', 'write', 'exit']);
  });
});
