import { LinearMipmapLinearFilter, NearestFilter, RepeatWrapping, RGBAFormat, SRGBColorSpace } from 'three';
import { describe, expect, test } from 'vitest';
import { TILE_NAMES } from '../../src/core/tiles';
import { createFlatColorArray, LOG_END_COLOR } from '../../src/render/textureArray';
import { createTileArray } from '../../src/render/tileArray';
import { FLAT_COLORS, LAVA_COLOR } from '../../src/textures/flatColors';
import { LAYER_COUNT, LAYER_TILE, TILE_INFO } from '../../src/textures/layers';
import { flatTiles } from '../../src/textures/paint';
import { VOXEL_COLORS } from '../../src/ui/crossSection/voxels';
import { REGISTRY } from '../../src/world/blocks/index';

type Rgb = readonly [number, number, number];
const dist = (a: Rgb, b: Rgb): number => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]);
/** The registry's block type names: every type but air (ruling P13). */
const BLOCK_NAMES = REGISTRY.TYPE_NAMES.filter((n) => n !== 'air');

describe('the flat-colour table (SP4a spec §6.3, D14)', () => {
  test('packed_ice is [100, 146, 226]', () => {
    expect(FLAT_COLORS.get('packed_ice')).toEqual([100, 146, 226]);
  });

  test('packed_ice is 155 from the sky, ≥ 24 from every other block colour and 36 from the sea-level line', () => {
    const ice = FLAT_COLORS.get('packed_ice')!;
    expect(dist(ice, VOXEL_COLORS.sky)).toBe(155);
    expect(dist(ice, VOXEL_COLORS.seaLevel)).toBe(36);
    for (const [name, c] of FLAT_COLORS) {
      if (name === 'packed_ice') continue;
      expect(dist(ice, c), name).toBeGreaterThanOrEqual(24);
    }
  });

  test('every registry block type except air has an entry, and nothing else does', () => {
    expect(BLOCK_NAMES).toHaveLength(76);
    expect([...FLAT_COLORS.keys()].sort()).toEqual([...BLOCK_NAMES].sort());
    expect(FLAT_COLORS.has('air')).toBe(false);
    // Lava is no type (air plus a fluid byte): its colour lives outside the table (SP5a spec §1.3).
    expect(FLAT_COLORS.has('lava')).toBe(false);
  });

  test('SP6b\'s seven colours are §4\'s, each ≥ 24 from every other type, the sky, water, lava and unknown (SP6b spec §4)', () => {
    const sp6b: [string, Rgb][] = [
      ['moss_block', [78, 112, 52]], ['dripstone_block', [150, 120, 96]], ['abyss_stone', [36, 34, 44]],
      ['abyss_stone_veined', [58, 48, 74]], ['cracked_abyss_stone', [50, 44, 46]], ['abyss_shale', [70, 64, 48]],
      ['abyss_ash', [92, 88, 86]],
    ];
    for (const [name, c] of sp6b) expect(FLAT_COLORS.get(name), name).toEqual(c);
    expect([...FLAT_COLORS.keys()].slice(-27, -20)).toEqual(sp6b.map(([n]) => n));
    const others: [string, Rgb][] = [
      ...FLAT_COLORS, ['sky', VOXEL_COLORS.sky], ['water', VOXEL_COLORS.water], ['lava', LAVA_COLOR], ['unknown', VOXEL_COLORS.unknown],
    ];
    for (const [name, c] of sp6b) {
      for (const [other, o] of others) if (other !== name) expect(dist(c, o), `${name} / ${other}`).toBeGreaterThanOrEqual(24);
    }
    // The abyss's rock stays darker than deepslate (the brief's "very dark stone").
    const deepslate = Math.max(...FLAT_COLORS.get('deepslate')!);
    for (const name of ['abyss_stone', 'abyss_stone_veined', 'cracked_abyss_stone', 'abyss_shale']) {
      expect(Math.max(...FLAT_COLORS.get(name)!), name).toBeLessThan(deepslate);
    }
  });

  test('obsidian is [32, 16, 52]; every pair of colours is ≥ 24 apart, its nearest abyss_stone at 30 (SP7e spec §11)', () => {
    expect(FLAT_COLORS.get('obsidian')).toEqual([32, 16, 52]);
    const all: [string, Rgb][] = [
      ...FLAT_COLORS, ['sky', VOXEL_COLORS.sky], ['water', VOXEL_COLORS.water], ['lava', LAVA_COLOR], ['unknown', VOXEL_COLORS.unknown],
    ];
    all.forEach(([name, c], i) => {
      for (const [other, o] of all.slice(i + 1)) expect(dist(c, o), `${name} / ${other}`).toBeGreaterThanOrEqual(24);
    });
    const obsidian = FLAT_COLORS.get('obsidian')!;
    const near = all.filter(([n]) => n !== 'obsidian').map(([n, c]): [string, number] => [n, dist(obsidian, c)]).sort((a, b) => a[1] - b[1]);
    expect(near[0]).toEqual(['abyss_stone', 30]);
  });

  test('SP8b1\'s 14 ores (SP8b1 spec §4.3), the last entries: a vivid colour each in stone, a deeper one in deepslate, ≥ 26 from every other', () => {
    const ores: [string, Rgb][] = [
      ['coal_ore', [44, 50, 64]], ['iron_ore', [206, 172, 150]], ['copper_ore', [214, 104, 60]], ['gold_ore', [250, 204, 50]],
      ['lapis_ore', [44, 70, 186]], ['diamond_ore', [110, 226, 236]], ['ruby_ore', [214, 24, 72]],
      ['deepslate_coal_ore', [4, 6, 20]], ['deepslate_iron_ore', [178, 120, 98]], ['deepslate_copper_ore', [186, 80, 24]],
      ['deepslate_gold_ore', [202, 150, 16]], ['deepslate_lapis_ore', [26, 42, 130]], ['deepslate_diamond_ore', [60, 170, 190]],
      ['deepslate_ruby_ore', [142, 8, 48]],
    ];
    expect([...FLAT_COLORS].slice(-14)).toEqual(ores);
    const others: [string, Rgb][] = [
      ...FLAT_COLORS, ['sky', VOXEL_COLORS.sky], ['water', VOXEL_COLORS.water], ['lava', LAVA_COLOR], ['unknown', VOXEL_COLORS.unknown],
    ];
    for (const [name, c] of ores) {
      for (const [other, o] of others) if (other !== name) expect(dist(c, o), `${name} / ${other}`).toBeGreaterThanOrEqual(26);
    }
  });

  test('the 16 wools are SP8a\'s own colours (design §2.2); black stays clear of obsidian', () => {
    const wools: Record<string, Rgb> = {
      white: [242, 234, 216], orange: [234, 128, 54], magenta: [168, 52, 118], light_blue: [122, 170, 198],
      yellow: [222, 190, 50], lime: [156, 180, 62], pink: [222, 142, 150], gray: [112, 110, 118],
      light_gray: [186, 182, 170], cyan: [48, 134, 126], purple: [106, 62, 130], blue: [46, 78, 134],
      brown: [98, 59, 39], green: [60, 104, 66], red: [180, 48, 44], black: [24, 17, 12],
    };
    for (const [name, c] of Object.entries(wools)) expect(FLAT_COLORS.get(`${name}_wool`), name).toEqual(c);
    expect([...FLAT_COLORS.keys()].filter((k) => k.endsWith('_wool'))).toHaveLength(16);
    expect(dist(FLAT_COLORS.get('black_wool')!, FLAT_COLORS.get('obsidian')!)).toBeGreaterThan(30);
  });

  test('the Voxels palette reads every block colour from FLAT_COLORS', () => {
    const voxel = VOXEL_COLORS as Readonly<Record<string, Rgb | undefined>>;
    for (const name of BLOCK_NAMES) expect(voxel[name], name).toBe(FLAT_COLORS.get(name));
    expect('air' in VOXEL_COLORS).toBe(false);
    expect(VOXEL_COLORS.lava).toBe(LAVA_COLOR);
  });
});

describe('the flat-colour texture array (SP4a spec §6.3, D14; SP8a spec §4.1)', () => {
  test('createFlatColorArray: 32 × 32 × LAYER_COUNT with its six levels, RGBA, sRGB, nearest up close, mipmaps from afar, repeating', () => {
    const t = createFlatColorArray();
    expect([t.image.width, t.image.height, t.image.depth]).toEqual([32, 32, LAYER_COUNT]);
    expect(t.mipmaps).toHaveLength(6);
    expect(t.mipmaps.map((m) => [m.width, m.height, m.data.length])).toEqual(
      [32, 16, 8, 4, 2, 1].map((side) => [side, side, 4 * side * side * LAYER_COUNT]));
    expect(t.format).toBe(RGBAFormat);
    expect(t.colorSpace).toBe(SRGBColorSpace);
    expect(t.magFilter).toBe(NearestFilter);
    expect(t.minFilter).toBe(LinearMipmapLinearFilter);
    expect([t.wrapS, t.wrapT]).toEqual([RepeatWrapping, RepeatWrapping]);
    expect(t.generateMipmaps).toBe(false);
    // three sends nothing while the version is 0, and the constructor leaves it there.
    expect(t.version).toBeGreaterThan(0);
  });

  test('createTileArray: its bytes are every level\'s; a level a byte short throws', () => {
    const { levels } = flatTiles();
    expect(createTileArray({ levels }).bytes).toBe(LAYER_COUNT * 5460);
    for (const k of [0, 5]) {
      const short = levels.map((l, i) => (i === k ? l.subarray(1) : l));
      expect(() => createTileArray({ levels: short }), `level ${k}`).toThrow(RangeError);
    }
    expect(() => createTileArray({ levels: levels.slice(0, 5) }), 'a level missing').toThrow(RangeError);
  });

  test('every texel of a layer is its tile\'s target; alpha 255 for grass_top and cutout tiles, 128 for the rest; a torch is also clear beside its stick', () => {
    const data = createFlatColorArray().mipmaps[0]!.data as Uint8Array;
    const bad: string[] = [];
    for (let l = 0; l < LAYER_COUNT; l++) {
      const name = TILE_NAMES[LAYER_TILE[l]!]!;
      const { target, cutout } = TILE_INFO[name];
      const want = [[...target, name === 'grass_top' || cutout ? 255 : 128].join()];
      if (name === 'torch' || name === 'wall_torch' || name === 'torch_top') want.push([...target, 0].join()); // which ones: tilePaint.test.ts
      for (let i = 0; i < 32 * 32; i++) {
        const at = 4 * (32 * 32 * l + i);
        const got = data.subarray(at, at + 4).join();
        if (!want.includes(got)) bad.push(`${name}, layer ${l}, texel ${i}: ${got}, not ${want.join(' or ')}`);
      }
    }
    expect(bad.slice(0, 5)).toEqual([]);
  });

  test('the log end is lighter than oak_log on every channel and ≥ 24 from every type, the sky, water, lava and unknown', () => {
    const log = FLAT_COLORS.get('oak_log')!;
    for (let k = 0; k < 3; k++) expect(LOG_END_COLOR[k]).toBeGreaterThan(log[k]!);
    const others: [string, Rgb][] = [
      ...FLAT_COLORS, ['sky', VOXEL_COLORS.sky], ['water', VOXEL_COLORS.water], ['lava', LAVA_COLOR], ['unknown', VOXEL_COLORS.unknown],
    ];
    for (const [name, c] of others) expect(dist(LOG_END_COLOR, c), name).toBeGreaterThanOrEqual(24);
  });
});
