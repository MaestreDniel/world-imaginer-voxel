/** The desert, the snow and the savanna (SP8c1 spec §5.3, §5.4): what each is made of, and how it plays. */
import type { PlaceTable } from '../types';

const SLOW = { kind: 'drift', hz: [0.03, 0.12], apart: true } as const;

export const DRY: PlaceTable = {
  desert: {
    place: 'desert',
    beds: [
      { layer: 'air', rate: 12000, seconds: 5.3, level: 7.5, width: 0.9, movement: SLOW, depth: 7, hop: true },
      { layer: 'sand', rate: 48000, seconds: 4.1, level: 7.82, width: 0.9, movement: SLOW, depth: 17, hop: true },
    ],
    loose: [],
  },
  snow: {
    place: 'snow',
    beds: [
      { layer: 'low', rate: 24000, seconds: 5.2, level: 9.49, width: 0.9, movement: SLOW, depth: 11, hop: true },
      { layer: 'high', rate: 24000, seconds: 4.4, level: 5.49, width: 0.9, movement: SLOW, depth: 13, hop: true },
    ],
    loose: [
      {
        layer: 'snow', rate: 24000, variants: 3, seconds: 2.2, perMinute: 1.5, minGap: 12, level: 8.29, vary: [-2, 2], pan: 0.6,
        echo: { to: 'air', db: -8 }, run: null,
      },
    ],
  },
  savanna: {
    place: 'savanna',
    beds: [
      { layer: 'warm', rate: 16000, seconds: 4.3, level: 2.39, width: 0.9, movement: SLOW, depth: 5, hop: true },
      { layer: 'dry', rate: 48000, seconds: 4.7, level: 6.77, width: 0.9, movement: SLOW, depth: 8, hop: true },
      { layer: 'stems', rate: 16000, seconds: 5.2, level: 1.18, width: 0.9, movement: SLOW, depth: 9, hop: true },
      { layer: 'cicada0', rate: 24000, seconds: 3.7, level: 2.02, width: 0.9, movement: SLOW, depth: 20, hop: true },
      { layer: 'cicada1', rate: 24000, seconds: 4.4, level: 0.07, width: 0.9, movement: SLOW, depth: 20, hop: true },
    ],
    loose: [],
  },
};
