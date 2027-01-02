/**
 * The coast and the volcano (SP8c1 spec §5.3, §5.4): what each is made of, and how it plays. The surf is three loops of one
 * colour each, which the waves go through: their `level`s are one number less the `GAINS` that made them alike. The
 * furnace's layers swell under one press, and the near rock round it is in the samples of its loose sounds.
 */
import type { PlaceTable } from '../types';

export const SHORE: PlaceTable = {
  coast: {
    place: 'coast',
    beds: [
      { layer: 'surf0', rate: 8000, seconds: 5.5, level: 7.09, width: 0.9, movement: { kind: 'wave', part: 'surf', at: 0 }, depth: 0, hop: true },
      { layer: 'surf1', rate: 12000, seconds: 5, level: 10.95, width: 0.9, movement: { kind: 'wave', part: 'surf', at: 0.5 }, depth: 0, hop: true },
      { layer: 'surf2', rate: 24000, seconds: 4.3, level: 13.9, width: 0.9, movement: { kind: 'wave', part: 'surf', at: 1 }, depth: 0, hop: true },
      { layer: 'foam', rate: 24000, seconds: 3.5, level: 7.5, width: 0.9, movement: { kind: 'wave', part: 'foam', at: 0 }, depth: 0, hop: true },
      { layer: 'hush', rate: 12000, seconds: 4.6, level: -1.79, width: 0.9, movement: { kind: 'drift', hz: [0.05, 0.3], apart: true }, depth: 4.4, hop: true },
      { layer: 'wash', rate: 12000, seconds: 5.8, level: -4.54, width: 0.9, movement: { kind: 'wave', part: 'wash', at: 0 }, depth: 0, hop: true },
    ],
    loose: [],
  },
  volcano: {
    place: 'volcano',
    beds: [
      { layer: 'deep', rate: 12000, seconds: 6.5, level: 3.35, width: 0.6, movement: { kind: 'press', hz: [0.025, 0.1] }, depth: 4.8, hop: true },
      { layer: 'body', rate: 12000, seconds: 6.5, level: 4.97, width: 0.45, movement: { kind: 'press', hz: [0.025, 0.1] }, depth: 4, hop: true },
      { layer: 'breath', rate: 24000, seconds: 3.8, level: -5.69, width: 1, movement: { kind: 'press', hz: [0.025, 0.1] }, depth: 1.2, hop: true },
    ],
    loose: [
      // Its level is that of a peak, which `levels` does not print: the biggest, before `vary` and as far to one side as they go, at −6 dBFS.
      {
        layer: 'ember', rate: 24000, variants: 8, seconds: 0.6, perMinute: 11.4, minGap: 0.6, level: 1.83, vary: [-1.5, 1.5], pan: 0.65,
        echo: null, run: { count: [1, 4], gap: [0.12, 0.9], fall: [0, 0] },
      },
      {
        layer: 'bubble', rate: 16000, variants: 5, seconds: 2, perMinute: 12, minGap: 1.5, level: 13.19, vary: [-1, 0.8], pan: 0.6, echo: null, run: null,
      },
    ],
  },
};
