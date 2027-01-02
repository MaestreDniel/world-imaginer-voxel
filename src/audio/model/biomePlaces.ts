/** Which place each surface biome sounds like (SP8c1 spec §5.4). `createBiomeTable` takes the names in the order of their ids. */
import { PLACES, type PlaceId } from '../keys';
import type { WaterKinds } from './listen';

export interface BiomeTable {
  /** 0 land, 1 sea, 2 deep sea, 3 river. */
  readonly water: WaterKinds;
  /** The index of its place in PLACES. */
  readonly place: Uint8Array;
  /** 1: its night has no crickets. */
  readonly coldNight: Uint8Array;
  /** 1: on high ground the mountain's wind takes its place. */
  readonly high: Uint8Array;
}

const SEA = 1;
const DEEP_SEA = 2;
const RIVER = 3;

/** A land biome but the volcano, whose furnace sounds at any height, is `high`. */
const BIOMES: ReadonlyMap<string, readonly [place: PlaceId, water?: number]> = new Map<string, readonly [PlaceId, number?]>([
  ['ocean', ['coast', SEA]], ['deep_ocean', ['coast', DEEP_SEA]], ['warm_ocean', ['coast', SEA]], ['frozen_ocean', ['snow', SEA]],
  ['beach', ['coast']], ['snowy_beach', ['snow']], ['stony_shore', ['coast']],
  ['river', ['river', RIVER]], ['frozen_river', ['snow', RIVER]],
  ['plains', ['meadow']], ['meadow', ['meadow']],
  ['forest', ['forest']], ['birch_forest', ['forest']], ['dark_forest', ['forest']], ['taiga', ['forest']],
  ['snowy_taiga', ['snow']], ['snowy_plains', ['snow']], ['snowy_slopes', ['snow']],
  ['desert', ['desert']], ['badlands', ['desert']],
  ['savanna', ['savanna']], ['swamp', ['swamp']], ['jungle', ['jungle']],
  ['windswept_hills', ['mountain']], ['stony_peaks', ['mountain']], ['jagged_peaks', ['mountain']], ['frozen_peaks', ['mountain']],
  ['volcano', ['volcano']],
]);

/** The listener counts biomes by ids under 32. */
const MAX_BIOMES = 32;

/** Throws on a name without a place: a new biome needs its row here. */
export function createBiomeTable(names: readonly string[]): BiomeTable {
  const n = names.length;
  if (n > MAX_BIOMES) throw new RangeError(`${n} biomes: the listener counts ${MAX_BIOMES}`);
  const t = { water: new Uint8Array(n), place: new Uint8Array(n), coldNight: new Uint8Array(n), high: new Uint8Array(n) };
  names.forEach((name, id) => {
    const row = BIOMES.get(name);
    if (row === undefined) throw new RangeError(`biome ${name}: no place`);
    const [place, water = 0] = row;
    t.water[id] = water;
    t.place[id] = PLACES.indexOf(place);
    t.coldNight[id] = name === 'taiga' ? 1 : 0;
    t.high[id] = water === 0 && place !== 'volcano' ? 1 : 0;
  });
  return t;
}
