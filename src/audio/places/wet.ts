/** The jungle, the swamp and the river (SP8c1 spec §5.3, §5.4): what each is made of, and how it plays. */
import type { PlaceTable } from '../types';

const SLOW = { kind: 'drift', hz: [0.03, 0.12], apart: true } as const;
/** Both sides together. */
const AS_ONE = { kind: 'drift', hz: [0.03, 0.12], apart: false } as const;
const INSECTS = { kind: 'drift', hz: [0.025, 0.12], apart: false } as const;
const STILL = { kind: 'still' } as const;

export const WET: PlaceTable = {
  jungle: {
    place: 'jungle',
    beds: [
      { layer: 'damp', rate: 12000, seconds: 5.5, level: 2.8, width: 1, movement: AS_ONE, depth: 4, hop: true },
      { layer: 'big', rate: 16000, seconds: 5, level: 4.65, width: 0.85, movement: SLOW, depth: 6, hop: true },
      { layer: 'small', rate: 48000, seconds: 4, level: -0.18, width: 0.85, movement: SLOW, depth: 7, hop: true },
      { layer: 'insect0', rate: 24000, seconds: 3.2, level: -2.12, width: 0.9, movement: INSECTS, depth: 16, hop: true },
      { layer: 'insect1', rate: 24000, seconds: 3.7, level: -2.08, width: 0.9, movement: INSECTS, depth: 16, hop: true },
      { layer: 'insect2', rate: 24000, seconds: 4.4, level: -2.05, width: 0.9, movement: INSECTS, depth: 16, hop: true },
    ],
    loose: [
      {
        layer: 'pat', rate: 24000, variants: 8, seconds: 0.09, perMinute: 20, minGap: 1.2, level: 10.69, vary: [-9, 0], pan: 0.9,
        echo: { to: 'air', db: -6 },
        // From leaf to leaf; now and then the last one falls in a puddle.
        run: { count: [2, 4], gap: [0.11, 0.42], fall: [-5, 0], end: { layer: 'puddle', variants: 3, seconds: 0.146, chance: 0.3, db: -3 } },
      },
    ],
  },
  swamp: {
    place: 'swamp',
    // The water has two channels, as the river's: from two points, each ear heard water of its own.
    beds: [
      { layer: 'still', rate: 8000, seconds: 5, level: 0.28, width: 0.9, movement: SLOW, depth: 3, hop: true },
      { layer: 'reeds', rate: 16000, seconds: 5.3, level: 2.46, width: 0.9, movement: SLOW, depth: 9, hop: true },
      { layer: 'water0', rate: 12000, seconds: 5.5, level: -3.09, width: 0, stereo: true, movement: STILL, depth: 0, hop: true },
      { layer: 'water1', rate: 12000, seconds: 4.6, level: -3.14, width: 0, stereo: true, movement: STILL, depth: 0, hop: true },
      { layer: 'small', rate: 16000, seconds: 5.8, level: -4.41, width: 0, stereo: true, movement: STILL, depth: 0, hop: true },
    ],
    loose: [
      {
        layer: 'bubble', rate: 16000, variants: 8, seconds: 0.322, perMinute: 12, minGap: 2, level: 10.88, vary: [0, 0], pan: 0.7,
        echo: { to: 'air', db: -7 }, run: { count: [1, 4], gap: [0.2, 0.62], fall: [-6, 0] },
      },
    ],
  },
  river: {
    place: 'river',
    // Of two channels: a bubble has a place of its own, and both ears hear it at once.
    beds: [
      { layer: 'run', rate: 24000, seconds: 4.9, level: 0.61, width: 0, stereo: true, movement: STILL, depth: 0, hop: true },
      { layer: 'small', rate: 24000, seconds: 5, level: -1.89, width: 0, stereo: true, movement: STILL, depth: 0, hop: true },
      { layer: 'big', rate: 8000, seconds: 5.8, level: -4.43, width: 0, stereo: true, movement: STILL, depth: 0, hop: true },
    ],
    loose: [],
  },
};
