/**
 * The vertex `data` word (SP4a spec §5.5, D11; master §4.4): one uint32 per vertex, its fields pinned bit by bit, bit 0
 * first. `render/materials/glsl/packing.glsl.ts` generates the shaders' `#define`s and unpack functions from
 * `PACK_LAYOUT`, so the mesher and the shaders cannot drift apart.
 *
 * - solid (opaque and cutout): `layer` 0-9, `face` 10-12, `ao` 13-14, `sky` 15-18, `block` 19-22, `tint` 23-25,
 *   `flags` 26-29 (emissive, waving, randomRotate, upper; for `LAVA_LAYER` the vertex's corner drop, 0 … 8 ninths of a
 *   block below the voxel's top, which the terrain vertex shader subtracts; SP7a spec §6.3, D26; on the box states
 *   emissive says that its face's shade does not darken a flame, and upper that a side stands half an eighth further
 *   along +x or +z, while on an underside the two move it half an eighth along x and z; SP8a spec §4.6),
 *   `variants` 30-31 (the tile's variants − 1; SP8a spec §4.2); `layer` is the tile's first layer, and `randomRotate`
 *   says it may be turned (`mesh/tiles.ts`);
 * - fluid: `layer` 0-9, `face` 10-12, `sky` 13-16, `block` 17-20, `depth` 21-24, `tint` 25-27, `cornerDrop` 28-31
 *   (ninths of a block below the voxel's top);
 * - xray (SP6a spec §5.1, D23; the X-ray pass, `mesh/xray.ts`): the position as the solid word's, then `face` 0-2,
 *   `kind` 3-6 (the cave kind, `CAVE_KIND`, or 15 for the surface film, `CAVE_FILM_KIND`), `biome` 7-10 (the cave
 *   biome, SP6b), `fluid` 11-12 (0 dry, 1 water, 2 lava: the fluid type of the hollow voxel a wall bounds, the film's 0;
 *   SP7a spec §10.1, D13), bits 13-31 spare.
 */

/** One field: its lowest bit and its width. */
export interface PackField {
  readonly offset: number;
  readonly bits: number;
}

export interface SolidFields {
  layer: number;
  face: number;
  ao: number;
  sky: number;
  block: number;
  tint: number;
  flags: number;
  variants: number;
}

export interface XrayFields {
  face: number;
  kind: number;
  biome: number;
  fluid: number;
}

export interface FluidFields {
  layer: number;
  face: number;
  sky: number;
  block: number;
  depth: number;
  tint: number;
  cornerDrop: number;
}

const field = (offset: number, bits: number): PackField => Object.freeze({ offset, bits });

const SOLID: Readonly<Record<keyof SolidFields, PackField>> = Object.freeze({
  layer: field(0, 10),
  face: field(10, 3),
  ao: field(13, 2),
  sky: field(15, 4),
  block: field(19, 4),
  tint: field(23, 3),
  flags: field(26, 4),
  variants: field(30, 2),
});

const FLUID: Readonly<Record<keyof FluidFields, PackField>> = Object.freeze({
  layer: field(0, 10),
  face: field(10, 3),
  sky: field(13, 4),
  block: field(17, 4),
  depth: field(21, 4),
  tint: field(25, 3),
  cornerDrop: field(28, 4),
});

const XRAY: Readonly<Record<keyof XrayFields, PackField>> = Object.freeze({
  face: field(0, 3),
  kind: field(3, 4),
  biome: field(7, 4),
  fluid: field(11, 2),
});

/** Offset and width of every field of each variant (SP4a spec §5.5; SP6a spec §5.1's `xray`), deep-frozen. */
export const PACK_LAYOUT = Object.freeze({ solid: SOLID, fluid: FLUID, xray: XRAY });

/** `[name, offset, mask]` per field, for the pack and unpack loops. */
type Entry<K> = readonly [K, number, number];
const entries = <K extends string>(layout: Readonly<Record<K, PackField>>): readonly Entry<K>[] =>
  (Object.keys(layout) as K[]).map((k) => [k, layout[k].offset, 2 ** layout[k].bits - 1] as const);

const SOLID_ENTRIES = entries(SOLID);
const FLUID_ENTRIES = entries(FLUID);
const XRAY_ENTRIES = entries(XRAY);

function pack<K extends string>(variant: string, list: readonly Entry<K>[], f: Readonly<Record<K, number>>): number {
  let word = 0;
  for (const [name, offset, mask] of list) {
    const v = f[name];
    if (!Number.isInteger(v) || v < 0 || v > mask) throw new RangeError(`pack ${variant}: ${name} ${v} is outside 0…${mask}`);
    word |= v << offset;
  }
  return word >>> 0;
}

function unpack<K extends string>(list: readonly Entry<K>[], word: number): Record<K, number> {
  const w = word >>> 0;
  const out = {} as Record<K, number>;
  for (const [name, offset, mask] of list) out[name] = (w >>> offset) & mask;
  return out;
}

/** The u32 data word of an opaque or cutout vertex; a RangeError names a field outside `[0, 2^bits)` or not an integer. */
export function packSolid(f: SolidFields): number {
  return pack('solid', SOLID_ENTRIES, f);
}

/** The u32 data word of a fluid vertex; a RangeError names a field outside `[0, 2^bits)` or not an integer. */
export function packFluid(f: FluidFields): number {
  return pack('fluid', FLUID_ENTRIES, f);
}

/** The u32 data word of an X-ray vertex (SP6a spec §5.1); a RangeError names a field outside `[0, 2^bits)` or not an integer. */
export function packXray(f: XrayFields): number {
  return pack('xray', XRAY_ENTRIES, f);
}

export function unpackSolid(word: number): SolidFields {
  return unpack(SOLID_ENTRIES, word);
}

export function unpackFluid(word: number): FluidFields {
  return unpack(FLUID_ENTRIES, word);
}

export function unpackXray(word: number): XrayFields {
  return unpack(XRAY_ENTRIES, word);
}
