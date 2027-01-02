/**
 * The three echoes (SP8c1 spec §6, §7.1):
 *
 *   effects, cave sounds ─► high-pass ─┬─► tunnel's send ─► tunnel ─┬─► out
 *                                      └─► cave's send ───► cave ───┤
 *   outdoor loose sounds, each at its own level ──────────► air ────┘
 *
 * A send at exactly 0 lets its echo fall asleep, which is most of what the sound costs the audio thread.
 */
import { ECHO_IDS, type EchoId } from '../audio/keys';
import { dbGain } from './volumes';

/**
 * The wet gain that puts tunnel and cave 13 dB under the dry sound, by the loudest 0.4 s: the mean of stone's two breaks,
 * the sound the cave's echo was chosen on, sent through the high-pass. The air's share is each sound's own.
 */
export const ECHO_DB: Readonly<Record<EchoId, number>> = { tunnel: -13.94, cave: -13.13, air: 0 };

/** A filter's Q, in dB, that leaves no bump at its corner. */
export const FLAT_Q_DB = -3.01;
/** The high-pass before tunnel and cave. */
export const SEND_HZ = 300;
/** A send under this is set to 0. */
const SEND_FLOOR = dbGain(-80);
const STEP = dbGain(0.1);
const SEND_TAU_S = 0.05;
/** In this many `SEND_TAU_S` a send has fallen by 87 dB, and is set to 0. */
const SEND_TAUS = 10;

/** Two factors under 0.1 dB apart: a change not worth scheduling. To 0, and from it, always is. */
export function sameLevel(a: number, b: number): boolean {
  return a === b || (b > 0 && b < a * STEP && b > a / STEP);
}

export interface Echoes {
  /** Where sounds go in: 'place' is tunnel and cave, as `LooseSpec.echo`. */
  readonly into: Readonly<Record<'place' | 'air', AudioNode>>;
  /** Blocks the page for 5 to 10 ms. Null: takes it away. */
  give(id: EchoId, samples: AudioBuffer | null): void;
  has(id: EchoId): boolean;
  /** 0…1; 1 is 13 dB under the dry sound. */
  send(tunnel: number, cave: number): void;
}

export function createEchoes(context: AudioContext, out: AudioNode): Echoes {
  const convolver = (): ConvolverNode => {
    const v = context.createConvolver();
    v.normalize = false; // before its buffer, which is scaled when it comes
    v.connect(out);
    return v;
  };
  const echoes: Readonly<Record<EchoId, ConvolverNode>> = { tunnel: convolver(), cave: convolver(), air: convolver() };
  const high = context.createBiquadFilter();
  high.type = 'highpass';
  high.frequency.value = SEND_HZ;
  high.Q.value = FLAT_Q_DB;

  function createSend(id: EchoId): (share: number) => void {
    const gain = context.createGain(), full = dbGain(ECHO_DB[id]);
    gain.gain.value = 0;
    high.connect(gain);
    gain.connect(echoes[id]);
    let at = 0;
    return (share) => {
      const to = share * full < SEND_FLOOR ? 0 : share * full;
      if (sameLevel(at, to)) return;
      at = to;
      const now = context.currentTime;
      gain.gain.cancelScheduledValues(now);
      gain.gain.setTargetAtTime(to, now, SEND_TAU_S);
      if (to === 0) gain.gain.setValueAtTime(0, now + SEND_TAUS * SEND_TAU_S); // a target is never reached
    };
  }
  const tunnelTo = createSend('tunnel'), caveTo = createSend('cave');

  return {
    into: { place: high, air: echoes.air },
    give(id, samples) { echoes[id].buffer = samples; },
    has: (id) => echoes[id].buffer !== null,
    send(tunnel, cave) {
      tunnelTo(tunnel);
      caveTo(cave);
    },
  };
}

/** The echo a key names, if it names one. */
export function echoOf(key: string): EchoId | undefined {
  return ECHO_IDS.find((id) => key === `echo.${id}`);
}
