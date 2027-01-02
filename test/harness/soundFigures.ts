/**
 * What the chosen sounds measure (SP8c1 spec §8.2), and how near a sound made comes to them. The chosen ones are not in the
 * repository: a tool outside it ran their recipes again at 48 kHz, measured them with `soundMeasure.ts` and printed these rows.
 */
import { THIRDS } from './soundMeasure';

/**
 * The thirds and the loudest 0.4 s of a sound, or of the approved ones averaged at one loudness, dB by `THIRDS` and LUFS.
 * A `layer.` row, a layer's own loudness in its place, has `lufs` alone: no thirds, and NaN for `loudest`.
 */
export interface Figure {
  readonly thirds: readonly number[];
  readonly lufs: number;
  readonly loudest: number;
  /** By loose sound: how many a minute, a run counted once. */
  readonly perMinute?: Readonly<Record<string, number>>;
}

/** By 'block.stone.step', 'fluid.water.splash', 'place.cave', 'loose.forest.creak', 'layer.cave.still'. */
export const FIGURES: Readonly<Record<string, Figure>> = {
  'block.stone.step': { lufs: -27.6, loudest: -27.3, thirds: [
    -51.8, -49.9, -48.4, -41.8, -42.5, -43, -40.8, -39.7, -39, -35.1, -38.4, -42, -46.8, -47.6, -55.7, -58.4, -59.8, -60.9, -63.7, -65.3,
  ] },
  'block.stone.break': { lufs: -27.2, loudest: -23.1, thirds: [
    -48.4, -47.4, -40.9, -39.3, -39.8, -39.4, -39.3, -38.7, -36.1, -37.9, -38.1, -42.8, -44.2, -48.3, -50.9, -53.8, -54.9, -56.8, -58.8, -60.8,
  ] },
  'block.stone.place': { lufs: -27.1, loudest: -27.1, thirds: [
    -50.7, -48.6, -44.3, -39.9, -41.3, -41.6, -39.1, -38.2, -37.9, -40.4, -38.6, -46.5, -50.2, -52.5, -56.2, -58.5, -62.9, -62.3, -66.3, -65.9,
  ] },
  'block.grass.step': { lufs: -28.5, loudest: -27.5, thirds: [
    -56.5, -51.6, -48.7, -48.6, -46.7, -46.3, -50.5, -46.1, -48.1, -46.1, -48.8, -47.7, -47.6, -45.4, -44.1, -42.5, -41.8, -42.4, -42.8, -44,
  ] },
  'block.grass.break': { lufs: -25.5, loudest: -24.5, thirds: [
    -50.8, -51.1, -47.6, -39.2, -38.5, -43.2, -48.2, -45.3, -44.4, -44, -44, -44.5, -43.7, -43.5, -43.9, -43.9, -43.8, -44.3, -44.7, -46.7,
  ] },
  'block.grass.place': { lufs: -26.6, loudest: -26.5, thirds: [
    -58.9, -58.9, -56.1, -47.4, -41.3, -41.5, -41.5, -44.4, -39.8, -42.3, -40.6, -39.8, -42.3, -41.3, -43.2, -43.6, -44.5, -45.8, -47.3, -49.1,
  ] },
  'block.sand.step': { lufs: -28.9, loudest: -27.1, thirds: [
    -68.7, -64.4, -60.9, -58.7, -54.2, -52.8, -50.6, -50, -49.3, -48.5, -49.4, -49.3, -50.8, -50.2, -47.4, -45.1, -42.8, -40.9, -41, -41.6,
  ] },
  'block.sand.break': { lufs: -26.6, loudest: -23.9, thirds: [
    -68.2, -63.6, -59, -55.7, -55.5, -48.7, -47.6, -50.3, -46.6, -46.8, -48.5, -49.8, -49.6, -48.6, -46.7, -44.4, -42.8, -41.1, -41.3, -41.9,
  ] },
  'block.sand.place': { lufs: -28.5, loudest: -26.7, thirds: [
    -61.2, -58, -58.8, -52, -53.5, -50.4, -49.3, -47.5, -45.4, -46.1, -45.4, -46.9, -47.7, -48, -47.7, -45.2, -44.5, -43.3, -42.8, -44.6,
  ] },
  'block.wood.step': { lufs: -27.5, loudest: -26.8, thirds: [
    -51.8, -48.8, -46.1, -42.9, -42.2, -39.4, -38.9, -36.4, -37.4, -39.6, -41.7, -45.5, -51.8, -57.5, -67.5, -71.1, -72.1, -75.7, -77.5, -77.3,
  ] },
  'block.wood.break': { lufs: -26.6, loudest: -23.4, thirds: [
    -51.4, -48, -45.3, -42.2, -39.4, -39, -38.1, -37.1, -38.9, -37.4, -42.9, -43.3, -51.5, -47.8, -52.8, -55.6, -65.2, -74.1, -82, -85.8,
  ] },
  'block.wood.place': { lufs: -26.4, loudest: -26.4, thirds: [
    -51.2, -48.2, -45.2, -41.4, -40.6, -40.5, -37.6, -36.1, -37, -41.1, -43.2, -48.7, -56, -58.7, -68.1, -71.4, -75.3, -74.1, -77.7, -76.8,
  ] },
  'block.snow.step': { lufs: -28, loudest: -26.7, thirds: [
    -54.3, -50.6, -46.1, -43.8, -41.8, -40.2, -38.4, -38.7, -39, -39.2, -38.8, -40.7, -42.4, -44.6, -49.5, -53.8, -57.6, -59.7, -60.4, -60.4,
  ] },
  'block.snow.break': { lufs: -25.8, loudest: -23.5, thirds: [
    -55.4, -48.6, -46.4, -42.8, -41.4, -40.2, -37.3, -36.5, -37.2, -38.7, -38.5, -40.8, -44.4, -46.1, -51.2, -54.9, -58.3, -59.9, -60.1, -60.7,
  ] },
  'block.snow.place': { lufs: -25.7, loudest: -24.7, thirds: [
    -51.9, -45.7, -41.4, -38.6, -38.9, -37.4, -36.3, -35.3, -37.5, -37.3, -38.6, -41.2, -42.4, -47.7, -51.6, -57.8, -60.8, -63.3, -62.9, -64.1,
  ] },
  'block.glass.step': { lufs: -27.9, loudest: -27.9, thirds: [
    -66.5, -63.7, -61.7, -60.3, -59, -57.9, -56.8, -55.6, -54.1, -51.7, -49.1, -57, -53.1, -50.8, -40.4, -44.3, -38.1, -41.5, -45.6, -52,
  ] },
  'block.glass.break': { lufs: -31.6, loudest: -25.1, thirds: [
    -72.3, -68.1, -63.3, -60.9, -61.6, -62.4, -57.7, -59.5, -56.2, -53.2, -53.3, -57.4, -54.1, -50.9, -42.5, -38.6, -41.8, -47.7, -46.5, -55.1,
  ] },
  'block.glass.place': { lufs: -27.3, loudest: -27.3, thirds: [
    -63.7, -60.8, -59, -57.6, -56.4, -55.2, -54.1, -52.7, -50.4, -45.6, -55.6, -47.5, -49.9, -47.5, -38, -40.8, -42.6, -41.8, -44.8, -62.4,
  ] },
  'fluid.water.splash': { lufs: -27.9, loudest: -23, thirds: [
    -49.8, -44.9, -48.2, -47, -48, -45.8, -45.9, -40.5, -43.4, -43.1, -43.7, -43.9, -42.8, -41.5, -43.1, -41.8, -47.2, -47.2, -47.6, -47.8,
  ] },
  'fluid.water.stroke': { lufs: -28.6, loudest: -27, thirds: [
    -68, -63.6, -61.3, -58.1, -54.5, -53.6, -52.1, -49.5, -46.7, -45.6, -44, -43.3, -42.5, -43, -43.4, -44.7, -46.3, -48.8, -50.9, -52.7,
  ] },
  'place.cave': { lufs: -22, loudest: -18.9, thirds: [
    -58.3, -52.6, -47.1, -42.1, -37.3, -34, -31.8, -31, -31.4, -32.9, -35.8, -40.1, -45.1, -48.5, -54.8, -55.7, -59.4, -64.7, -69, -73.5,
  ] },
  'loose.cave.drop': { lufs: -28.9, loudest: -28.6, perMinute: { drop: 6 }, thirds: [
    -96.6, -90.8, -84.8, -79, -73, -67.4, -62.1, -59.8, -55, -51.3, -43.4, -43.2, -44.5, -41.1, -46.5, -44.3, -48.2, -55.1, -56.4, -62,
  ] },
  'layer.cave.still': { lufs: -22, loudest: NaN, thirds: [] },
  'place.lush-cave': { lufs: -22, loudest: -20.4, thirds: [
    -59.7, -54.1, -48.7, -43.7, -38.9, -35.5, -33.2, -32.1, -32.3, -33.7, -36.2, -38.8, -40, -40.3, -40.5, -41.5, -43.1, -45.3, -47.9, -50.6,
  ] },
  'loose.lush-cave.drop': { lufs: -28.7, loudest: -28.7, perMinute: { drop: 4.5 }, thirds: [
    -88.3, -83.3, -78.8, -75.7, -75.1, -66.7, -57.7, -52.8, -51, -42.5, -42.6, -40, -41.2, -44.6, -47.6, -52.6, -54.9, -62.3, -63.7, -67.6,
  ] },
  'layer.lush-cave.still': { lufs: -23, loudest: NaN, thirds: [] },
  'layer.lush-cave.leaves': { lufs: -28, loudest: NaN, thirds: [] },
  'place.dripstone-cave': { lufs: -23, loudest: -19.6, thirds: [
    -71.7, -66.2, -60.7, -55.1, -49.7, -45.5, -42, -38.6, -35.2, -32.6, -30.9, -32.6, -36.3, -41.6, -47.6, -53.5, -59.2, -65.6, -70.1, -74.8,
  ] },
  'loose.dripstone-cave.stone': { lufs: -26.5, loudest: -26.5, perMinute: { stone: 7.5 }, thirds: [
    -89.9, -85, -79.7, -73, -67.2, -63.3, -57.6, -48.5, -39.4, -38.7, -38.1, -40.7, -40.2, -47.4, -47.7, -51.2, -54.1, -59.4, -62.6, -66.5,
  ] },
  'layer.dripstone-cave.still': { lufs: -27, loudest: NaN, thirds: [] },
  'place.abyss': { lufs: -34, loudest: -27, thirds: [
    -113.1, -108.5, -97, -96, -87.9, -91.5, -78.9, -68.5, -47.4, -61.9, -49.3, -48.5, -66.7, -70.7, -81.2, -76.8, -86.1, -91.1, -99.7, -105.5,
  ] },
  'loose.abyss.far': { lufs: -32.7, loudest: -27, perMinute: { far: 5.5 }, thirds: [
    -110.8, -106, -95, -94.1, -86, -89.2, -77, -63.2, -42.1, -58.9, -47.1, -46.7, -63, -68.8, -79.3, -74.9, -84.2, -89.3, -97.9, -103.9,
  ] },
  'place.meadow': { lufs: -20, loudest: -16.5, thirds: [
    -80.3, -75.5, -70.4, -65.1, -59, -54.1, -49.3, -45, -42.1, -40.1, -39, -38.5, -38.1, -37.2, -35.6, -34.1, -33.2, -33.2, -34.7, -37.6,
  ] },
  'layer.meadow.grass': { lufs: -20, loudest: NaN, thirds: [] },
  'layer.meadow.air': { lufs: -28, loudest: NaN, thirds: [] },
  'place.forest': { lufs: -20, loudest: -15.2, thirds: [
    -64, -58.5, -53.3, -48.3, -44, -40.8, -38.8, -37.7, -37.6, -37.3, -36.5, -35.2, -33.6, -33, -32.9, -33.4, -34.7, -37.3, -41, -44.9,
  ] },
  'loose.forest.creak': { lufs: -26.2, loudest: -24.5, perMinute: { creak: 3 }, thirds: [
    -90.3, -80.4, -71.3, -61.8, -52.8, -45.9, -41.4, -38.1, -37, -36.7, -39.2, -41, -44, -48.7, -59.3, -70.2, -82, -86.6, -89.1, -91.8,
  ] },
  'layer.forest.crown': { lufs: -20.5, loudest: NaN, thirds: [] },
  'layer.forest.air': { lufs: -27.5, loudest: NaN, thirds: [] },
  'place.forest-night': { lufs: -20, loudest: -17.9, thirds: [
    -47.4, -42.7, -39, -36.3, -34.4, -33.4, -32.7, -32.3, -32.1, -32.3, -33.3, -34.6, -35.9, -37.2, -38.5, -39.9, -41.9, -42.6, -39.7, -49.4,
  ] },
  'loose.forest-night.leaf': { lufs: -43.7, loudest: -41.3, perMinute: { leaf: 3 }, thirds: [
    -95.4, -92.5, -89.3, -85.8, -82.4, -78.6, -77.7, -73.8, -72.6, -67.5, -66, -63, -60.7, -60.1, -59.4, -58.7, -59.6, -59.8, -61.4, -62.4,
  ] },
  'layer.forest-night.low': { lufs: -22, loudest: NaN, thirds: [] },
  'layer.forest-night.crowns': { lufs: -23, loudest: NaN, thirds: [] },
  'layer.forest-night.leaves': { lufs: -24.5, loudest: NaN, thirds: [] },
  'layer.forest-night.cricket0': { lufs: -32.5, loudest: NaN, thirds: [] },
  'layer.forest-night.cricket1': { lufs: -33.5, loudest: NaN, thirds: [] },
  'place.coast': { lufs: -20, loudest: -14.3, thirds: [
    -53.1, -49.2, -45.6, -42.1, -38.8, -36.5, -33.5, -33.1, -32.2, -32.9, -33.3, -33.8, -34.4, -35.5, -37, -38.2, -39.2, -40, -40.9, -42.4,
  ] },
  'layer.coast.surf': { lufs: -20.5, loudest: NaN, thirds: [] },
  'layer.coast.foam': { lufs: -25, loudest: NaN, thirds: [] },
  'layer.coast.hush': { lufs: -30, loudest: NaN, thirds: [] },
  'layer.coast.wash': { lufs: -33, loudest: NaN, thirds: [] },
  'place.volcano': { lufs: -20, loudest: -15.4, thirds: [
    -34, -32.9, -32.4, -32.3, -31.7, -31.8, -32.2, -32.6, -33.6, -34.6, -36.1, -37.7, -39.1, -40.5, -42.2, -43.8, -45.4, -47.3, -49.8, -52.4,
  ] },
  'loose.volcano.ember': { lufs: -26.6, loudest: -26.5, perMinute: { ember: 11.4 }, thirds: [
    -61.9, -60.7, -58.9, -57.9, -55.4, -53.5, -52.2, -49.6, -48.7, -49, -48.8, -49.3, -47.7, -45.6, -45.1, -44.1, -45, -46, -46.9, -49.5,
  ] },
  'loose.volcano.bubble': { lufs: -22, loudest: -19.3, perMinute: { bubble: 12 }, thirds: [
    -53.1, -48.7, -44.9, -42.7, -36.6, -36.4, -37.5, -36.9, -38.6, -39.8, -41.7, -45.2, -46.4, -48, -49.5, -51.1, -53, -55.1, -57.9, -61.5,
  ] },
  'layer.volcano.deep': { lufs: -24.5, loudest: NaN, thirds: [] },
  'layer.volcano.body': { lufs: -22.5, loudest: NaN, thirds: [] },
  'layer.volcano.breath': { lufs: -32, loudest: NaN, thirds: [] },
  'place.desert': { lufs: -20, loudest: -16.5, thirds: [
    -58.4, -52.7, -47.5, -42.6, -38.2, -35.1, -33, -31.9, -31.7, -31.9, -32.8, -34.4, -36.2, -38.4, -40.5, -41.3, -40.5, -39.3, -38.9, -40,
  ] },
  'layer.desert.air': { lufs: -21, loudest: NaN, thirds: [] },
  'layer.desert.sand': { lufs: -24.5, loudest: NaN, thirds: [] },
  'place.snow': { lufs: -20, loudest: -17.4, thirds: [
    -73.6, -65.8, -63.4, -61.9, -58.2, -54.9, -53, -51.4, -46.7, -42, -37.5, -33.8, -31.4, -30.5, -31.1, -33.1, -36.5, -41.4, -47.5, -53.8,
  ] },
  'loose.snow.snow': { lufs: -27.4, loudest: -24, perMinute: { snow: 1.5 }, thirds: [
    -61.3, -55.3, -52.3, -49.8, -46.7, -43.8, -42, -43.7, -43.2, -42.4, -43.2, -43.4, -43.8, -43.3, -43.5, -44.2, -45.4, -47.1, -48.4, -49.7,
  ] },
  'layer.snow.low': { lufs: -21.5, loudest: NaN, thirds: [] },
  'layer.snow.high': { lufs: -26.5, loudest: NaN, thirds: [] },
  'place.savanna': { lufs: -20, loudest: -17.9, thirds: [
    -67.5, -61.9, -56.4, -51.3, -46.2, -42.2, -39.1, -37.1, -35.9, -35.6, -35.7, -36, -36.2, -36.1, -35.5, -34.8, -34.6, -34.3, -36.1, -40.2,
  ] },
  'layer.savanna.warm': { lufs: -25, loudest: NaN, thirds: [] },
  'layer.savanna.dry': { lufs: -22, loudest: NaN, thirds: [] },
  'layer.savanna.stems': { lufs: -28, loudest: NaN, thirds: [] },
  'layer.savanna.cicada0': { lufs: -31, loudest: NaN, thirds: [] },
  'layer.savanna.cicada1': { lufs: -32, loudest: NaN, thirds: [] },
  'place.jungle': { lufs: -20, loudest: -17.7, thirds: [
    -62.1, -56.9, -51.8, -46.9, -42.3, -39, -36.5, -34.9, -34.1, -33.6, -33.4, -33.9, -34, -34.6, -35.5, -36.6, -37.8, -36.3, -38.2, -43.4,
  ] },
  'loose.jungle.pat': { lufs: -18.5, loudest: -18.5, perMinute: { pat: 20 }, thirds: [
    -82.1, -79.1, -75.5, -71.2, -65.6, -59.7, -53.1, -47, -39.8, -32.3, -26.6, -28.4, -26.6, -27.7, -28.9, -29.4, -31, -32, -34, -36.3,
  ] },
  'loose.jungle.puddle': { lufs: -27.7, loudest: -27.7, perMinute: { puddle: 6 }, thirds: [
    -93.4, -87.3, -81.1, -75, -69.3, -64.4, -59.8, -52.7, -40.1, -33.4, -32.2, -34.3, -39.8, -41.4, -44.4, -50.6, -53.7, -62.8, -73.3, -82.8,
  ] },
  'layer.jungle.damp': { lufs: -24, loudest: NaN, thirds: [] },
  'layer.jungle.big': { lufs: -23, loudest: NaN, thirds: [] },
  'layer.jungle.small': { lufs: -28.5, loudest: NaN, thirds: [] },
  'layer.jungle.insect0': { lufs: -33.8, loudest: NaN, thirds: [] },
  'layer.jungle.insect1': { lufs: -33.8, loudest: NaN, thirds: [] },
  'layer.jungle.insect2': { lufs: -33.8, loudest: NaN, thirds: [] },
  'layer.jungle.pat': { lufs: -25, loudest: NaN, thirds: [] },
  'place.swamp': { lufs: -20, loudest: -17.5, thirds: [
    -50, -46.6, -43.3, -39.9, -37, -34.9, -33.5, -33.3, -32.1, -31.2, -31.2, -32.9, -35.6, -38, -39.2, -39.3, -39.7, -41, -43.4, -46.5,
  ] },
  'loose.swamp.bubble': { lufs: -21.1, loudest: -21.1, perMinute: { bubble: 12 }, thirds: [
    -65.3, -57.6, -49.2, -39.9, -32.6, -29.4, -28.4, -31, -32.1, -35.1, -35.1, -36.9, -41.3, -44.9, -52.4, -59.6, -68.9, -78.1, -88.7, -99.7,
  ] },
  'layer.swamp.still': { lufs: -27.5, loudest: NaN, thirds: [] },
  'layer.swamp.water0': { lufs: -26.5, loudest: NaN, thirds: [] },
  'layer.swamp.water1': { lufs: -26.5, loudest: NaN, thirds: [] },
  'layer.swamp.reeds': { lufs: -28, loudest: NaN, thirds: [] },
  'layer.swamp.small': { lufs: -30.5, loudest: NaN, thirds: [] },
  'layer.swamp.bubble': { lufs: -23.7, loudest: NaN, thirds: [] },
  'place.river': { lufs: -20, loudest: -18, thirds: [
    -68.7, -63, -57.7, -52.1, -46.5, -41.8, -37.4, -35.4, -33.2, -32.4, -32, -31.9, -32.1, -32.8, -34.8, -36.5, -39.2, -42.3, -45.9, -49.4,
  ] },
  'layer.river.run': { lufs: -21.5, loudest: NaN, thirds: [] },
  'layer.river.small': { lufs: -24.1, loudest: NaN, thirds: [] },
  'layer.river.big': { lufs: -28.1, loudest: NaN, thirds: [] },
  'place.mountain': { lufs: -20, loudest: -14.8, thirds: [
    -79.7, -73.8, -68.2, -62.6, -56.6, -51.7, -47.3, -43.8, -40.3, -30.6, -34.8, -33, -34.1, -34.5, -35.2, -36.5, -38.5, -40.7, -43.6, -46.4,
  ] },
  'layer.mountain.wind': { lufs: -20.5, loudest: NaN, thirds: [] },
  'layer.mountain.horn': { lufs: -25, loudest: NaN, thirds: [] },
};

/** dB: how much `loudness` makes of each third. */
const WEIGHTS = [-2.7, -1.7, -1.1, -0.7, -0.4, -0.3, -0.2, -0.1, 0, 0, 0.1, 0.3, 0.7, 1.3, 2.3, 3.1, 3.6, 3.8, 4, 4];
/** dB under the loudest third of the chosen sound: what lies further down is not heard at the game's level. */
const HEARD = 20;

/**
 * How far `got`, by `THIRDS`, is from the chosen sound, dB, with both at one loudness: on average, at the worst third, and
 * which that is. The thirds that count are those from `fromHz` within 20 dB of the chosen sound's loudest among them; 100 for
 * blocks and loose sounds, 63 for places.
 */
export function compare(got: readonly number[], f: Figure, fromHz: number): { mean: number; worst: number; atHz: number } {
  if (got.length !== THIRDS.length || f.thirds.length !== THIRDS.length) throw new RangeError(`${got.length} thirds against ${f.thirds.length}`);
  const from = THIRDS.findIndex((hz) => hz >= fromHz), top = Math.max(...f.thirds.slice(from));
  const counted = THIRDS.map((_, i) => i).filter((i) => i >= from && f.thirds[i]! >= top - HEARD);
  const power = (t: readonly number[]): number => counted.reduce((sum, i) => sum + 10 ** ((t[i]! + WEIGHTS[i]!) / 10), 0);
  const shift = 10 * Math.log10(power(f.thirds) / power(got)), off = counted.map((i) => Math.abs(got[i]! + shift - f.thirds[i]!));
  const worst = Math.max(...off);
  return { mean: off.reduce((a, v) => a + v, 0) / off.length, worst, atHz: THIRDS[counted[off.indexOf(worst)]!]! };
}
