/**
 * The engine: the one place that plays (SP8c1 spec §7.1). One `AudioContext` at 48,000 Hz:
 *
 *   effects ──┬─► master ─► quiet ─► limiter ─► -1.7 dB ─► out
 *   ambience ─┘
 *
 * It decides nothing of what sounds or when it runs: `play` is asked, and the rule of start and stop (spec §7.2) calls
 * `resume`, `quiet`, `suspend` and `unquiet`. No timer anywhere: a fade's end is the `ended` of a silent source, as a
 * hidden tab's timers take a second.
 */
import type { SoundKey } from '../audio/keys';
import type { MadeSound, Rand, SoundAsk, SoundRef } from '../audio/types';
import { createVoices, LEAD_S } from './voices';
import { BUS_GAIN, dbGain, VOLUME_KINDS, type VolumeKind, type Volumes } from './volumes';

/** For `ui/`, which may not write `AudioContext`. */
export type SoundContext = AudioContext;

export interface SoundCounts {
  /** At most 24; beds are not among them. */
  voices: number;
  beds: number;
  /** All that hold a source of the browser's: a voice giving way and a fade's silent one too. */
  sources: number;
  contexts: number;
  workers: number;
  /** Effects since the start. */
  played: number;
}

export interface SoundEngine {
  readonly state: 'running' | 'suspended' | 'closed';
  /** The browser may refuse: `state` tells. It takes a fade back, as `unquiet`. */
  resume(): void;
  /**
   * Drops what is scheduled, fades 50 ms, then `done`. Until `unquiet` or `resume` nothing plays. A second call takes the
   * first one's place. With the clock at rest `done` comes at once.
   */
  quiet(done: () => void): void;
  suspend(): void;
  /** Takes a fade back; its `done` does not come. */
  unquiet(): void;
  /** False: it will not sound. `ask` is not kept. */
  play(ask: SoundAsk): boolean;
  setVolumes(v: Volumes): void;
  counts(): SoundCounts;
  /** Twice is fine; after it nothing does anything. */
  stop(): void;
  load(ref: SoundRef, s: MadeSound): void;
  has(ref: SoundRef): boolean;
}

const RATE = 48_000;
/** At most this many equal sounds in `EQUAL_S`. */
const EQUAL_MAX = 3;
const EQUAL_S = 0.05;
const PITCH = [0.94, 1.06] as const;
const VARY_DB = 2;
const VOLUME_TAU_S = 0.015;
const QUIET_S = 0.05;
/** 1/1,250 is left after `QUIET_S`, where the gain is set to its end. */
const QUIET_TAU_S = 0.007;
const LIMIT = { threshold: -3, ratio: 20, knee: 0 } as const;
/** The browser's compressor raises all by this much at `LIMIT` (measured in Chrome). */
const LIMIT_RAISES_DB = 1.7;

interface Kept { readonly buffers: (AudioBuffer | undefined)[]; last: number }

/** Any loaded variant but the last one played, unless it is the only one; -1: none is loaded. */
function nextVariant(k: Kept, rand: Rand): number {
  let others = 0;
  for (let i = 0; i < k.buffers.length; i++) if (k.buffers[i] !== undefined && i !== k.last) others++;
  if (others === 0) return k.last;
  let skip = rand.int(0, others - 1);
  for (let i = 0; ; i++) if (k.buffers[i] !== undefined && i !== k.last && skip-- === 0) return i;
}

/** Throws when there is no `AudioContext`. */
export function createSoundEngine(o: {
  rand: Rand;
  stored(ref: SoundRef): void;
  /** The browser changed `state`. */
  changed(): void;
  context?: () => SoundContext;
}): SoundEngine {
  const context = o.context?.() ?? new AudioContext({ sampleRate: RATE });
  const gains: Record<VolumeKind, GainNode> = { master: context.createGain(), effects: context.createGain(), ambience: context.createGain() };
  for (const k of VOLUME_KINDS) gains[k.id].gain.value = BUS_GAIN[k.id](k.start);
  const hush = context.createGain(), limiter = context.createDynamicsCompressor(), trim = context.createGain();
  limiter.threshold.value = LIMIT.threshold;
  limiter.ratio.value = LIMIT.ratio;
  limiter.knee.value = LIMIT.knee;
  trim.gain.value = dbGain(-LIMIT_RAISES_DB);
  gains.effects.connect(gains.master);
  gains.ambience.connect(gains.master);
  gains.master.connect(hush);
  hush.connect(limiter);
  limiter.connect(trim);
  trim.connect(context.destination);
  context.onstatechange = () => o.changed();

  const silence = context.createBuffer(1, QUIET_S * RATE, RATE);
  const voices = createVoices(context);
  const bank = new Map<SoundKey, Kept>();
  let played = 0;
  let closed = false;
  let quieted = false;
  /** The silent source whose end is the fade's. */
  let fading: AudioBufferSourceNode | null = null;

  /** From wherever the gain is, also half way: a `setTargetAtTime` has no start that a stall could lose. */
  function hushTo(v: 0 | 1): void {
    const now = context.currentTime;
    hush.gain.cancelScheduledValues(now);
    hush.gain.setTargetAtTime(v, now, QUIET_TAU_S);
    hush.gain.setValueAtTime(v, now + QUIET_S);
  }

  function endFading(): void {
    if (fading === null) return;
    fading.onended = null;
    fading.stop();
    fading.disconnect();
    fading = null;
  }

  function unquiet(): void {
    if (closed || !quieted) return;
    quieted = false;
    endFading();
    hushTo(1);
  }

  return {
    get state() {
      if (closed || context.state === 'closed') return 'closed';
      return context.state === 'running' ? 'running' : 'suspended';
    },
    resume() {
      if (closed) return;
      unquiet();
      context.resume().catch(() => {});
    },
    suspend() {
      if (!closed) context.suspend().catch(() => {});
    },
    quiet(done) {
      if (closed) return;
      quieted = true;
      endFading();
      voices.dropWaiting();
      hushTo(0);
      if (context.state !== 'running') { done(); return; }
      fading = context.createBufferSource();
      fading.buffer = silence;
      fading.connect(hush);
      fading.onended = () => { endFading(); done(); };
      fading.start();
    },
    unquiet,
    play(ask) {
      if (closed || quieted || context.state !== 'running') return false;
      const kept = bank.get(ask.key), at = context.currentTime + LEAD_S + ask.delayS;
      if (kept === undefined || voices.near(ask.key, at, EQUAL_S) >= EQUAL_MAX) return false;
      const variant = nextVariant(kept, o.rand);
      voices.start({
        key: ask.key, buffer: kept.buffers[variant]!, bus: gains.effects, at, cutS: ask.cutS,
        gain: dbGain(ask.gainDb + o.rand.range(-VARY_DB, VARY_DB)), pitch: o.rand.range(...PITCH),
      });
      kept.last = variant;
      played++;
      return true;
    },
    setVolumes(v) {
      if (closed) return;
      for (const k of VOLUME_KINDS) gains[k.id].gain.setTargetAtTime(BUS_GAIN[k.id](v[k.id]), context.currentTime, VOLUME_TAU_S);
    },
    counts: () => ({
      voices: voices.sounding, beds: 0, sources: voices.sources + (fading === null ? 0 : 1), contexts: closed ? 0 : 1, workers: 0, played,
    }),
    stop() {
      if (closed) return;
      closed = true;
      context.onstatechange = null;
      endFading();
      voices.clear();
      bank.clear();
      trim.disconnect();
      context.close().catch(() => {});
    },
    load(ref, s) {
      if (closed) return;
      const buffer = context.createBuffer(s.channels.length, s.channels[0]!.length, s.rate);
      s.channels.forEach((x, i) => buffer.copyToChannel(x as Float32Array<ArrayBuffer>, i));
      let kept = bank.get(ref.key);
      if (kept === undefined) bank.set(ref.key, kept = { buffers: [], last: -1 });
      kept.buffers[ref.variant] = buffer;
      o.stored(ref);
    },
    has: (ref) => bank.get(ref.key)?.buffers[ref.variant] !== undefined,
  };
}
