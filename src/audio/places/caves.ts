/**
 * The places under the ground (SP8c1 spec §5.3, §5.4): what each is made of, and how it plays. Each echo's `db` puts it 13 dB
 * under its own sound, as in the chosen caves: `ECHO_DB` was measured with stone's break, of which another part comes back.
 */
import type { PlaceTable } from '../types';

export const CAVES: PlaceTable = {
  cave: {
    place: 'cave',
    beds: [
      { layer: 'still', rate: 12000, seconds: 6.8, level: 6.31, width: 1, movement: { kind: 'drift', hz: [0.03, 0.12], apart: false }, depth: 5, hop: true },
    ],
    loose: [
      {
        layer: 'drop', rate: 16000, variants: 6, seconds: 0.55, perMinute: 6, minGap: 4, level: 4.01, vary: [-2, 2], pan: 0.6,
        echo: { to: 'place', db: 1.88 }, run: null,
      },
    ],
  },
  'lush-cave': {
    place: 'lush-cave',
    beds: [
      { layer: 'still', rate: 12000, seconds: 5.8, level: 4.64, width: 0.9, movement: { kind: 'drift', hz: [0.03, 0.12], apart: true }, depth: 4, hop: true },
      { layer: 'leaves', rate: 24000, seconds: 5, level: 1.44, width: 0.9, movement: { kind: 'drift', hz: [0.03, 0.12], apart: true }, depth: 8, hop: true },
    ],
    loose: [
      {
        layer: 'drop', rate: 16000, variants: 5, seconds: 0.55, perMinute: 4.5, minGap: 4, level: 3.64, vary: [-1, 1], pan: 0.6,
        echo: { to: 'place', db: 0.72 }, run: null,
      },
    ],
  },
  'dripstone-cave': {
    place: 'dripstone-cave',
    beds: [
      { layer: 'still', rate: 12000, seconds: 5.8, level: 5.12, width: 0.9, movement: { kind: 'drift', hz: [0.03, 0.12], apart: true }, depth: 5, hop: true },
    ],
    loose: [
      {
        layer: 'stone', rate: 24000, variants: 8, seconds: 0.65, perMinute: 7.5, minGap: 3, level: 9.83, vary: [-1, 1], pan: 0.6,
        echo: { to: 'place', db: -2.56 }, run: null,
      },
    ],
  },
  // No bed: dark and silent, but for something far off, its long echo in its samples.
  abyss: {
    place: 'abyss',
    beds: [],
    loose: [
      { layer: 'far', rate: 12000, variants: 4, seconds: 5.5, stereo: true, perMinute: 5.5, minGap: 4, level: 3.4, vary: [-1, 1], pan: 0, echo: null, run: null },
    ],
  },
};
