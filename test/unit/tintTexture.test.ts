import { NearestFilter, NoColorSpace, RepeatWrapping, RGBAFormat, type Texture, type WebGLRenderer } from 'three';
import { WebGLProperties } from 'three/src/renderers/webgl/WebGLProperties.js';
import { WebGLState } from 'three/src/renderers/webgl/WebGLState.js';
import { WebGLTextures } from 'three/src/renderers/webgl/WebGLTextures.js';
import { WebGLUtils } from 'three/src/renderers/webgl/WebGLUtils.js';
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

/** One `texSubImage2D` as the GL saw it: where, the view it was given, and the unpack state at that moment. */
interface Sent {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly view: number;
  readonly unpack: Readonly<Record<string, unknown>>;
}

/** The unpack state of every upload: tightly packed and as the bytes are. */
const PLAIN = {
  UNPACK_ALIGNMENT: 4, UNPACK_FLIP_Y_WEBGL: false, UNPACK_PREMULTIPLY_ALPHA_WEBGL: false, UNPACK_COLORSPACE_CONVERSION_WEBGL: 'NONE',
  UNPACK_ROW_LENGTH: 0, UNPACK_SKIP_PIXELS: 0, UNPACK_SKIP_ROWS: 0,
};

/**
 * three's own state, properties and textures over a GL that records every `texSubImage2D` and keeps the square as the
 * GPU would (`gpu`), row length and skips included. A GL constant is its own name, so a wrong one shows.
 */
function gpuOf() {
  const sent: Sent[] = [];
  const gpu = new Uint8Array(4 * 1024 * 1024);
  const unpack: Record<string, unknown> = { ...PLAIN, UNPACK_COLORSPACE_CONVERSION_WEBGL: 'BROWSER_DEFAULT_WEBGL' };
  // The texture bound to each unit's TEXTURE_2D, and the storage made for one of 1,024 a side: the tint's.
  const bound = new Map<unknown, unknown>();
  let unit: unknown = 'TEXTURE0';
  let square: unknown = null;
  const calls: Record<string, (...a: never[]) => unknown> = {
    getParameter: (name: string) => (name === 'VERSION' ? 'WebGL 2.0' : name === 'MAX_COMBINED_TEXTURE_IMAGE_UNITS' ? 16 : [0, 0, 1, 1]),
    createTexture: () => ({}),
    activeTexture: (u: unknown) => { unit = u; },
    bindTexture: (target: string, t: unknown) => { if (target === 'TEXTURE_2D') bound.set(unit, t); },
    pixelStorei: (name: string, v: unknown) => { unpack[name] = v; },
    texStorage2D: (_target: string, _levels: number, _format: string, w: number) => { if (w === 1024) square = bound.get(unit); },
    texSubImage2D: (...a: unknown[]) => {
      const [target, level, x, y, w, h, format, type, data] = a as [string, number, number, number, number, number, string, string, Uint8Array];
      expect([target, level, format, type, a.length]).toEqual(['TEXTURE_2D', 0, 'RGBA', 'UNSIGNED_BYTE', 9]);
      expect(bound.get(unit), 'the tint square is the texture bound').toBe(square);
      sent.push({ x, y, w, h, view: data.byteLength, unpack: Object.fromEntries(Object.keys(PLAIN).map((k) => [k, unpack[k]])) });
      const row = (unpack['UNPACK_ROW_LENGTH'] as number) || w;
      const first = (unpack['UNPACK_SKIP_ROWS'] as number) * row + (unpack['UNPACK_SKIP_PIXELS'] as number);
      for (let r = 0; r < h; r++) gpu.set(data.subarray(4 * (first + r * row), 4 * (first + r * row + w)), 4 * ((y + r) * 1024 + x));
    },
  };
  const gl = new Proxy({}, {
    get: (_o, name: string) => calls[name] ?? (/^[A-Z0-9_]+$/.test(name) ? name : () => null),
  }) as unknown as WebGL2RenderingContext;
  const none = { has: () => false, get: () => null } as never;
  const state = new WebGLState(gl, none);
  const properties = new WebGLProperties();
  const textures = new WebGLTextures(gl, none, state, properties, { maxTextureSize: 4096 } as never, new WebGLUtils(gl, none), { memory: { textures: 0 } } as never);
  /** What a draw does with the tint: three binds it, and sends the square if its version moved. */
  const draw = (t: Texture): void => { textures.setTexture2D(t, 0); };
  const renderer = {
    initTexture: (t: Texture) => {
      draw(t);
      state.unbindTexture();
    },
    properties, state, getContext: () => gl,
  } as unknown as WebGLRenderer;
  return { renderer, state, gl, sent, gpu, unpack, draw };
}

type Gpu = ReturnType<typeof gpuOf>;
/** Whether the GPU's square holds the CPU's, byte for byte. */
const same = (g: Gpu, t: TintTexture): boolean => Buffer.compare(g.gpu, dataOf(t)) === 0;

/** The tint texture after its first upload, and the GPU that holds it, its record emptied. */
function uploaded(): { t: TintTexture; g: Gpu } {
  const t = createTintTexture();
  const g = gpuOf();
  g.draw(t.texture);
  expect(g.sent.map((s) => [s.w, s.h])).toEqual([[1024, 1024]]);
  g.sent.length = 0;
  return { t, g };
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

  test('columns written before the first upload go with the whole square, once', () => {
    for (const first of ['upload', 'draw'] as const) {
      const t = createTintTexture();
      const g = gpuOf();
      for (let cx = 0; cx < 5; cx++) t.writeColumn(cx, 0, bytesOf(200, 90));
      if (first === 'upload') t.upload(g.renderer);
      g.draw(t.texture);
      t.upload(g.renderer);
      // three's own upload: a `DataTexture`'s alignment is 1.
      expect(g.sent, first).toEqual([{ x: 0, y: 0, w: 1024, h: 1024, view: 4_194_304, unpack: { ...PLAIN, UNPACK_ALIGNMENT: 1 } }]);
      expect(same(g, t), first).toBe(true);
    }
  });

  test('THE FIREFOX GUARD: a column shown sends one 16 x 16 square from a view of exactly 1,024 bytes, never the whole array with skips', () => {
    // Firefox copies the view given from its first byte to the last row read on every call: 0.4 to 23 ms a column when
    // it was the whole square with UNPACK_SKIP_ROWS (the spec's §15.6).
    const { t, g } = uploaded();
    const version = t.texture.version;
    for (const [cx, cz, x, y] of [[3, 7, 48, 112], [-1, 65, 1008, 16], [-64, -1, 0, 1008], [1000, -1000, 640, 384]] as const) {
      g.sent.length = 0;
      t.writeColumn(cx, cz, bytesOf(cx & 255, cz & 255));
      expect(g.sent, 'nothing before the upload').toEqual([]);
      t.upload(g.renderer);
      g.draw(t.texture);
      t.upload(g.renderer);
      expect(g.sent, `${cx}, ${cz}`).toEqual([{ x, y, w: 16, h: 16, view: 1024, unpack: PLAIN }]);
      expect(same(g, t), `${cx}, ${cz}`).toBe(true);
    }
    // Neither of three's own ways is used again: both would send the whole array.
    expect(t.texture.version).toBe(version);
    expect(t.texture.updateRanges).toEqual([]);
  });

  test('each column of an upload has its own bytes, and a square written twice goes once with the last', () => {
    const { t, g } = uploaded();
    const tint = new Uint8Array(768);
    for (let i = 0; i < 256; i++) tint.set([i, 255 - i, 9], 3 * i);
    t.writeColumn(5, 5, tint);
    t.writeColumn(-2, 9, bytesOf(1, 2));
    t.writeColumn(5 + 64, 5 - 64, bytesOf(30, 40)); // the first one's square
    t.upload(g.renderer);
    expect(g.sent.map((s) => [s.x, s.y, s.view])).toEqual([[80, 80, 1024], [992, 144, 1024]]);
    expect(same(g, t)).toBe(true);
    // Its next change goes again.
    t.writeColumn(5, 5, tint);
    t.upload(g.renderer);
    expect(g.sent).toHaveLength(3);
    expect(same(g, t)).toBe(true);
  });

  test('the unpack state is set through three\'s state, whatever the last upload left there', () => {
    const { t, g } = uploaded();
    const { gl, state } = g;
    state.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    state.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    state.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.BROWSER_DEFAULT_WEBGL);
    state.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    state.pixelStorei(gl.UNPACK_ROW_LENGTH, 77);
    state.pixelStorei(gl.UNPACK_SKIP_PIXELS, 3);
    state.pixelStorei(gl.UNPACK_SKIP_ROWS, 5);
    t.writeColumn(2, 2, bytesOf(7, 8));
    t.upload(g.renderer);
    expect(g.sent.map((s) => s.unpack)).toEqual([PLAIN]);
    expect(same(g, t)).toBe(true);
    // three's record is what the GL holds, so its next upload changes what it must.
    for (const k of Object.keys(PLAIN)) expect(state.getParameter(k as never), k).toBe(g.unpack[k]);
  });

  test('up to 200 columns go one by one; more go as one whole upload', () => {
    const { t, g } = uploaded();
    for (let i = 0; i < 200; i++) t.writeColumn(i & 63, i >> 6, bytesOf(i, 2));
    t.upload(g.renderer);
    expect(g.sent).toHaveLength(200);
    expect(g.sent.every((s) => s.view === 1024)).toBe(true);
    expect(same(g, t)).toBe(true);
    g.sent.length = 0;
    for (let i = 0; i < 201; i++) t.writeColumn(i & 63, i >> 6, bytesOf(3, i));
    t.upload(g.renderer);
    t.upload(g.renderer);
    expect(g.sent).toEqual([{ x: 0, y: 0, w: 1024, h: 1024, view: 4_194_304, unpack: PLAIN }]);
    expect(same(g, t)).toBe(true);
    // And the next column goes alone again.
    t.writeColumn(9, 9, bytesOf(4, 4));
    t.upload(g.renderer);
    expect(g.sent).toHaveLength(2);
    expect(g.sent[1]!.view).toBe(1024);
    expect(same(g, t)).toBe(true);
  });

  test('with nothing written, `upload` touches nothing', () => {
    const { t } = uploaded();
    const untouched = new Proxy({}, { get: (_o, name) => { throw new Error(String(name)); } }) as unknown as WebGLRenderer;
    t.upload(untouched);
    t.writeColumn(0, 0, bytesOf(1, 2));
    t.dispose();
    t.upload(untouched);
  });

  test('a column\'s bytes go to its own texels, x along the row, and to no other', () => {
    const t = createTintTexture();
    const tint = new Uint8Array(768);
    for (let i = 0; i < 256; i++) tint.set([i, 255 - i, 9], 3 * i);
    t.writeColumn(-1, 65, tint);
    for (const [lx, lz] of [[0, 0], [15, 0], [0, 1], [7, 9], [15, 15]] as const) {
      const i = 16 * lz + lx;
      expect(texel(t, 1008 + lx, 16 + lz), `${lx}, ${lz}`).toEqual([i, 255 - i, 0, alphaOf(-16 + lx, 1040 + lz)]);
    }
    for (const [x, z] of [[1007, 16], [0, 16], [1008, 15], [1008, 32]] as const) expect(texel(t, x, z), `${x}, ${z}`).toEqual([128, 80, 0, 128]);
  });

  test('columns 64 apart share a square: the last one shown wins', () => {
    const t = createTintTexture();
    t.writeColumn(3, 7, bytesOf(200, 90));
    expect(texel(t, 48, 112).slice(0, 3)).toEqual([200, 90, 0]);
    t.writeColumn(67, -57, bytesOf(10, 20));
    for (const [x, z] of [[48, 112], [63, 127]] as const) expect(texel(t, x, z)).toEqual([10, 20, 0, alphaOf(x, z)]);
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
