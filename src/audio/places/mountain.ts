/**
 * The high mountain (SP8c1 spec §5.3, §5.4): strong spells of wind and calm between them. The wind is three loops of one
 * colour each, which the spells go through, as the coast's surf: their `level`s are one number less the `GAINS` that made
 * them alike. `wind0`, steady, is the high wind too. A far horn of air slides with the wind.
 */
import type { PlaceTable } from '../types';

export const MOUNTAIN: PlaceTable = {
  mountain: {
    place: 'mountain',
    beds: [
      { layer: 'wind0', rate: 12000, seconds: 5, level: 9.78, width: 0.9, movement: { kind: 'spell', part: 'wind', at: 0 }, depth: 0, hop: true },
      { layer: 'wind1', rate: 16000, seconds: 4.6, level: 10.95, width: 0.9, movement: { kind: 'spell', part: 'wind', at: 0.5 }, depth: 0, hop: true },
      { layer: 'wind2', rate: 24000, seconds: 3.7, level: 11.84, width: 0.9, movement: { kind: 'spell', part: 'wind', at: 1 }, depth: 0, hop: true },
      { layer: 'horn', rate: 12000, seconds: 5.5, level: 4.66, width: 0.9, movement: { kind: 'spell', part: 'horn', at: 0 }, depth: 0, hop: true },
    ],
    loose: [],
  },
};
