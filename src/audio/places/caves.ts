/** The places under the ground (SP8c1 spec §5.3, §5.4): what each is made of, and how it plays. */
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
        // 13 dB under the drops, as in the chosen cave: of a drop less comes back than of stone's break, which `ECHO_DB` was measured with.
        echo: { to: 'place', db: 1.88 }, run: null,
      },
    ],
  },
};
