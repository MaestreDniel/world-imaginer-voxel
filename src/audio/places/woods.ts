/**
 * Grass and trees (SP8c1 spec §5.3, §5.4): what each place is made of, and how it plays. Creaks and falling leaves carry the
 * soft echo of the open air, each its own share of it, as in the chosen ones.
 */
import type { PlaceTable } from '../types';

export const WOODS: PlaceTable = {
  meadow: {
    place: 'meadow',
    beds: [
      { layer: 'grass', rate: 48000, seconds: 4.7, level: 9.33, width: 0.9, movement: { kind: 'drift', hz: [0.03, 0.12], apart: true }, depth: 9, hop: true },
      { layer: 'air', rate: 16000, seconds: 4, level: 0.07, width: 0.9, movement: { kind: 'drift', hz: [0.03, 0.12], apart: true }, depth: 6, hop: true },
    ],
    loose: [],
  },
  forest: {
    place: 'forest',
    beds: [
      { layer: 'crown', rate: 48000, seconds: 5, level: 9.25, width: 0.9, movement: { kind: 'drift', hz: [0.03, 0.12], apart: true }, depth: 9, hop: true },
      { layer: 'air', rate: 12000, seconds: 4.3, level: 0.89, width: 0.9, movement: { kind: 'drift', hz: [0.03, 0.12], apart: true }, depth: 6, hop: true },
    ],
    loose: [
      {
        layer: 'creak', rate: 12000, variants: 4, seconds: 1.1, perMinute: 3, minGap: 8, level: 6.09, vary: [-2, 2], pan: 0.6,
        echo: { to: 'air', db: -4.5 }, run: null,
      },
    ],
  },
  'forest-night': {
    place: 'forest-night',
    beds: [
      { layer: 'low', rate: 8000, seconds: 5.6, level: 4.34, width: 0.9, movement: { kind: 'drift', hz: [0.03, 0.12], apart: true }, depth: 5, hop: true },
      { layer: 'crowns', rate: 12000, seconds: 4.6, level: 3.73, width: 0.9, movement: { kind: 'drift', hz: [0.03, 0.12], apart: true }, depth: 6, hop: true },
      { layer: 'leaves', rate: 16000, seconds: 5, level: 3.17, width: 0.9, movement: { kind: 'drift', hz: [0.03, 0.12], apart: true }, depth: 8, hop: true },
      {
        layer: 'cricket0', rate: 24000, seconds: 4.7, level: -4.5, width: 0.9, movement: { kind: 'drift', hz: [0.03, 0.12], apart: true }, depth: 8,
        hop: true, warmNights: true,
      },
      {
        layer: 'cricket1', rate: 24000, seconds: 4, level: -5.86, width: 0.9, movement: { kind: 'drift', hz: [0.03, 0.12], apart: true }, depth: 8,
        hop: true, warmNights: true,
      },
    ],
    loose: [
      {
        layer: 'leaf', rate: 16000, variants: 3, seconds: 1.5, perMinute: 3, minGap: 8, level: -11.12, vary: [-2, 2], pan: 0.6,
        echo: { to: 'air', db: -5 }, run: null,
      },
    ],
  },
};
