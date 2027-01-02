/**
 * The engine: the one place that plays (SP8c1 spec §7.1). One `AudioContext` at 48,000 Hz:
 *
 *   effects ──┬─────────────┬─► low-pass ─► master ─► quiet ─► limiter ─► -1.7 dB ─► out
 *   ambience ─┤             │
 *             └─► echoes ───┘   (a loose sound's share has an ambience gain of its own: a send passes the bus by)
 *
 * It decides nothing of what sounds or when it runs: `play` is asked, and the rule of start and stop (spec §7.2) calls
 * `resume`, `quiet`, `suspend` and `unquiet`. What is loaded goes to the browser a little each `frame`. No timer anywhere: a
 * fade's end is the `ended` of a silent source, as a hidden tab's timers take a second. The browser calls an `ended`, so
 * what one throws is kept, and the next `frame` throws it to the caller.
 */
import type { SoundKey } from '../audio/keys';
import { PLACE_SPECS } from '../audio/places/index';
import type { MadeSound, PlaceTable, Rand, Scene, SoundAsk, SoundRef } from '../audio/types';
import { createBeds } from './beds';
import { createEchoes, echoOf, FLAT_Q_DB } from './echoes';
import { createVoices, LEAD_S, type AtEnd } from './voices';
import { BUS_GAIN, dbGain, VOLUME_KINDS, type VolumeKind, type Volumes } from './volumes';

/** For `ui/`, which may not write `AudioContext`. */
export type SoundContext = AudioContext;

export interface SoundCounts {
  /** At most 24, effects and loose sounds; beds are not among them. */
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
   * Drops what is scheduled, fades 50 ms, ends all that had begun, the beds too, then `done`: nothing old is heard after a
   * suspension but the echoes' tail. Until `unquiet` or `resume` nothing plays. A second call takes the first one's place.
   * With the clock at rest the end and `done` come at once.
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
  /**
   * `frame` copies it, at most 1 MB a call, then `stored(ref)`; until then `s` is kept. Asked again before that, the later
   * one takes its place.
   */
  load(ref: SoundRef, s: MadeSound): void;
  /** Also one not yet copied, which is then never `stored`. What sounds goes on. */
  unload(refs: readonly SoundRef[]): void;
  /** True from its `stored`. */
  has(ref: SoundRef): boolean;
  /** The eye is in a fluid: all is muffled and the ambience 4 dB lower. */
  setUnder(under: boolean): void;
  /** A menu or the map is open: the ambience is 6 dB lower. */
  setMenu(open: boolean): void;
  /** Read at once, not kept. */
  setScene(s: Scene): void;
  /** Each frame, also while suspended. It also throws, once, what the end of a sound threw since the last one. */
  frame(): void;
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
/** Samples a `frame` copies: 1 MB. */
const COPY_MAX = 250_000;
const OPEN_HZ = 20_000;
const UNDER_HZ = 500;
const UNDER_DB = -4;
const MENU_DB = -6;
/** Of the low-pass and of the ambience's two steps down. */
const MUFFLE_TAU_S = 0.05;

/** A sound on its way to the browser. */
interface Copying {
  readonly ref: SoundRef;
  readonly sound: MadeSound;
  buffer: AudioBuffer | null;
  channel: number;
  /** Samples of `channel` already copied. */
  from: number;
}

interface Kept { readonly buffers: (AudioBuffer | undefined)[]; last: number }

/** Any loaded variant but the last one played, unless it is the only one; -1: none is loaded. */
function nextVariant(k: Kept, rand: Rand): number {
  let others = 0;
  for (let i = 0; i < k.buffers.length; i++) if (k.buffers[i] !== undefined && i !== k.last) others++;
  if (others === 0) return k.last;
  let skip = rand.int(0, others - 1);
  for (let i = 0; ; i++) if (k.buffers[i] !== undefined && i !== k.last && skip-- === 0) return i;
}

interface EngineOptions {
  rand: Rand;
  stored(ref: SoundRef): void;
  /** The browser changed `state`. */
  changed(): void;
  context?: () => SoundContext;
  /** The places; `PLACE_SPECS` if left out. */
  specs?: PlaceTable;
}

/** Throws when there is no `AudioContext`, or one that cannot do this: then it is closed first. */
export function createSoundEngine(o: EngineOptions): SoundEngine {
  const context = o.context?.() ?? new AudioContext({ sampleRate: RATE });
  try {
    return engineOn(context, o);
  } catch (e) {
    context.close().catch(() => {});
    throw e;
  }
}

function engineOn(context: AudioContext, o: EngineOptions): SoundEngine {
  const gains: Record<VolumeKind, GainNode> = { master: context.createGain(), effects: context.createGain(), ambience: context.createGain() };
  for (const k of VOLUME_KINDS) gains[k.id].gain.value = BUS_GAIN[k.id](k.start);
  const hush = context.createGain(), limiter = context.createDynamicsCompressor(), trim = context.createGain();
  limiter.threshold.value = LIMIT.threshold;
  limiter.ratio.value = LIMIT.ratio;
  limiter.knee.value = LIMIT.knee;
  trim.gain.value = dbGain(-LIMIT_RAISES_DB);
  const muffle = context.createBiquadFilter();
  muffle.type = 'lowpass';
  muffle.frequency.value = OPEN_HZ;
  muffle.Q.value = FLAT_Q_DB;
  const echoes = createEchoes(context, muffle);
  gains.effects.connect(muffle);
  gains.effects.connect(echoes.into.place);
  gains.ambience.connect(muffle);
  const wet = { air: context.createGain(), place: context.createGain() };
  for (const to of ['air', 'place'] as const) {
    wet[to].gain.value = gains.ambience.gain.value;
    wet[to].connect(echoes.into[to]);
  }
  muffle.connect(gains.master);
  gains.master.connect(hush);
  hush.connect(limiter);
  limiter.connect(trim);
  trim.connect(context.destination);
  context.onstatechange = () => o.changed();

  const silence = context.createBuffer(1, QUIET_S * RATE, RATE);
  /** What an `ended` threw, until `frame` throws it. */
  let broken: { readonly why: unknown } | null = null;
  const atEnd: AtEnd = (f) => () => {
    try { f(); } catch (why) { broken ??= { why }; }
  };
  const voices = createVoices(context, atEnd);
  const bank = new Map<SoundKey, Kept>();
  const beds = createBeds({
    context, voices, atEnd, bus: gains.ambience, wet, specs: o.specs ?? PLACE_SPECS, rand: o.rand,
    bufferOf: (key, variant) => bank.get(key)?.buffers[variant],
  });
  const copying: Copying[] = []; // in the order they came
  let ambience: number = VOLUME_KINDS.find((k) => k.id === 'ambience')!.start;
  let isUnder = false;
  let inMenu = false;
  let played = 0;
  let closed = false;
  /** Until the browser has been told to close the context. */
  let contexts = 1;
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
    const f = fading;
    if (f === null) return;
    fading = null;
    f.onended = null;
    f.stop();
    f.disconnect();
  }

  /** Under the silence of `quiet`, or with the clock at rest: no click. A bed comes back from 0 with `frame`. */
  function clear(): void {
    voices.clear();
    beds.clear();
  }

  function unquiet(): void {
    if (closed || !quieted) return;
    quieted = false;
    endFading();
    hushTo(1);
  }

  function ambienceTo(tau: number): void {
    const down = (isUnder ? UNDER_DB : 0) + (inMenu ? MENU_DB : 0);
    const to = BUS_GAIN.ambience(ambience) * dbGain(down);
    for (const g of [gains.ambience, wet.air, wet.place]) g.gain.setTargetAtTime(to, context.currentTime, tau);
  }

  /** At most `room` samples of it; gives how many. */
  function copySome(c: Copying, room: number): number {
    const { channels, rate } = c.sound;
    c.buffer ??= context.createBuffer(channels.length, channels[0]!.length, rate);
    let left = room;
    while (left > 0 && c.channel < channels.length) {
      const x = channels[c.channel] as Float32Array<ArrayBuffer>, part = x.subarray(c.from, c.from + left);
      c.buffer.copyToChannel(part, c.channel, c.from);
      left -= part.length;
      c.from += part.length;
      if (c.from === x.length) { c.channel++; c.from = 0; }
    }
    return room - left;
  }

  function keep({ key, variant }: SoundRef, buffer: AudioBuffer): void {
    const echo = echoOf(key);
    if (echo !== undefined) { echoes.give(echo, buffer); return; }
    let kept = bank.get(key);
    if (kept === undefined) bank.set(key, kept = { buffers: [], last: -1 });
    kept.buffers[variant] = buffer;
  }

  function copyOn(): void {
    let room = COPY_MAX;
    while (room > 0 && copying.length > 0) {
      const c = copying[0]!, echo = echoOf(c.ref.key) !== undefined;
      if (echo && room < COPY_MAX) return; // an echo has its frame to itself: giving it blocks the page
      room -= copySome(c, room);
      if (c.channel < c.sound.channels.length) return;
      copying.shift();
      keep(c.ref, c.buffer!);
      o.stored(c.ref);
      if (echo) return;
    }
  }

  function dropCopy(ref: SoundRef): void {
    const i = copying.findIndex((c) => c.ref.key === ref.key && c.ref.variant === ref.variant);
    if (i >= 0) copying.splice(i, 1);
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
      if (context.state !== 'running') { clear(); done(); return; }
      fading = context.createBufferSource();
      fading.buffer = silence;
      fading.connect(hush);
      fading.onended = atEnd(() => { endFading(); clear(); done(); });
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
        gain: dbGain(ask.gainDb + o.rand.range(-VARY_DB, VARY_DB)), pitch: o.rand.range(...PITCH), loose: false, pan: null,
      });
      kept.last = variant;
      played++;
      return true;
    },
    setVolumes(v) {
      if (closed) return;
      ambience = v.ambience;
      for (const { id } of VOLUME_KINDS) {
        if (id === 'ambience') ambienceTo(VOLUME_TAU_S);
        else gains[id].gain.setTargetAtTime(BUS_GAIN[id](v[id]), context.currentTime, VOLUME_TAU_S);
      }
    },
    counts: () => ({
      voices: voices.sounding, beds: beds.beds, sources: voices.sources + beds.sources + (fading === null ? 0 : 1), contexts, workers: 0, played,
    }),
    stop() {
      if (closed) return;
      closed = true;
      context.onstatechange = null;
      try {
        endFading();
        clear();
        bank.clear();
        copying.length = 0;
        trim.disconnect();
      } finally { // whatever throws, the context does not stay open
        context.close().catch(() => {});
        contexts = 0;
      }
    },
    load(ref, s) {
      if (closed) return;
      dropCopy(ref);
      copying.push({ ref, sound: s, buffer: null, channel: 0, from: 0 });
    },
    unload(refs) {
      if (closed) return;
      for (const ref of refs) {
        dropCopy(ref);
        const echo = echoOf(ref.key), kept = bank.get(ref.key);
        if (echo !== undefined) echoes.give(echo, null);
        if (kept === undefined) continue;
        kept.buffers[ref.variant] = undefined;
        if (kept.buffers.every((b) => b === undefined)) bank.delete(ref.key);
      }
    },
    has(ref) {
      const echo = echoOf(ref.key);
      return echo === undefined ? bank.get(ref.key)?.buffers[ref.variant] !== undefined : !closed && echoes.has(echo);
    },
    setUnder(under) {
      if (closed || under === isUnder) return;
      isUnder = under;
      muffle.frequency.setTargetAtTime(under ? UNDER_HZ : OPEN_HZ, context.currentTime, MUFFLE_TAU_S);
      ambienceTo(MUFFLE_TAU_S);
    },
    setMenu(open) {
      if (closed || open === inMenu) return;
      inMenu = open;
      ambienceTo(MUFFLE_TAU_S);
    },
    setScene(s) {
      if (closed) return;
      echoes.send(s.tunnel, s.cave);
      beds.setScene(s);
    },
    frame() {
      if (closed) return;
      if (broken !== null) {
        const { why } = broken;
        broken = null;
        throw why;
      }
      copyOn();
      if (!quieted && context.state === 'running') beds.frame(context.currentTime);
    },
  };
}
