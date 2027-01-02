/**
 * The voices: short sounds, each source → level → fade → bus, a loose one panned before the bus (SP8c1 spec §7.1). The fade
 * gain is for fades alone. It is set to 0 when made and its ramp starts `LEAD_S` ahead, as a ramp scheduled after its start
 * is lost and clicks.
 *
 * A voice leaves the list on its source's `ended`, or when it is dropped. `ended` does not come from a suspended or
 * closed context, so `clear` empties the list itself.
 */
import { MEDIUM } from '../core/params/graphicsPresets';

export const VOICES_MAX = MEDIUM.audioVoices;
/** From asking to sounding: a stall of the page shorter than this loses no fade. */
export const LEAD_S = 0.02;
export const FADE_S = 0.01;
const CUT_FADE_S = 0.03;

/** What a source's `onended` is given: the browser calls it, and nothing that `f` throws may reach the browser. */
export type AtEnd = (f: () => void) => () => void;

export interface VoiceStart {
  readonly key: string;
  readonly buffer: AudioBuffer;
  readonly bus: AudioNode;
  readonly gain: number;
  readonly pitch: number;
  /** On the context's clock, at least `LEAD_S` ahead. */
  readonly at: number;
  /** After `at`, where it fades out; 0: whole. */
  readonly cutS: number;
  /** One of a place's; else an effect. */
  readonly loose: boolean;
  /** −1…1; null: not panned. */
  readonly pan: number | null;
}

export interface Voices {
  /** Over `VOICES_MAX` the oldest loose one gives way, then the oldest effect; to a loose one no effect does: it stays out. */
  start(v: VoiceStart): void;
  /** How many of a key start less than `withinS` from `at`. */
  near(key: string, at: number, withinS: number): number;
  /** Drops what has not begun. */
  dropWaiting(): void;
  /** Drops all that go to `bus`. */
  dropFrom(bus: AudioNode): void;
  clear(): void;
  /** Without those giving way. */
  readonly sounding: number;
  /** With them. */
  readonly sources: number;
}

interface Voice {
  readonly key: string;
  readonly source: AudioBufferSourceNode;
  readonly level: GainNode;
  readonly fade: GainNode;
  readonly pan: StereoPannerNode | null;
  readonly bus: AudioNode;
  readonly loose: boolean;
  readonly at: number;
  /** Where its cut begins; Infinity: whole. */
  readonly cutAt: number;
  leaving: boolean;
}

export function createVoices(context: AudioContext, atEnd: AtEnd): Voices {
  const voices: Voice[] = []; // the oldest first
  let sounding = 0;

  function end(v: Voice): void {
    const i = voices.indexOf(v);
    if (i < 0) return;
    voices.splice(i, 1);
    if (!v.leaving) sounding--;
    v.source.onended = null;
    v.source.stop();
    v.source.disconnect();
    v.level.disconnect();
    v.fade.disconnect();
    v.pan?.disconnect();
  }

  function fadeOut(v: Voice, from: number, seconds: number): void {
    v.fade.gain.setValueAtTime(1, from);
    v.fade.gain.linearRampToValueAtTime(0, from + seconds);
    v.source.stop(from + seconds);
  }

  function giveWay(v: Voice): void {
    const soon = context.currentTime + LEAD_S;
    if (v.at >= soon) { end(v); return; }
    v.leaving = true;
    sounding--;
    // Its rise ends first: a ramp cancelled half way jumps. One already in its cut ends sooner by itself.
    const from = Math.max(soon, v.at + FADE_S);
    if (v.cutAt <= from) return;
    if (v.cutAt !== Infinity) v.fade.gain.cancelScheduledValues(v.cutAt);
    fadeOut(v, from, FADE_S);
  }

  return {
    start(o) {
      if (sounding >= VOICES_MAX) {
        const oldest = voices.find((v) => v.loose && !v.leaving) ?? (o.loose ? undefined : voices.find((v) => !v.leaving));
        if (oldest === undefined) return;
        giveWay(oldest);
      }
      const source = context.createBufferSource(), level = context.createGain(), fade = context.createGain();
      const pan = o.pan === null ? null : context.createStereoPanner();
      source.buffer = o.buffer;
      source.playbackRate.value = o.pitch;
      level.gain.value = o.gain;
      fade.gain.value = 0;
      fade.gain.setValueAtTime(0, o.at);
      fade.gain.linearRampToValueAtTime(1, o.at + FADE_S);
      source.connect(level);
      level.connect(fade);
      if (pan === null) fade.connect(o.bus);
      else {
        pan.pan.value = o.pan!;
        fade.connect(pan);
        pan.connect(o.bus);
      }
      source.start(o.at);
      const v: Voice = {
        key: o.key, source, level, fade, pan, bus: o.bus, loose: o.loose, at: o.at,
        cutAt: o.cutS > 0 ? o.at + Math.max(o.cutS, FADE_S) : Infinity, leaving: false,
      };
      if (o.cutS > 0) fadeOut(v, v.cutAt, CUT_FADE_S);
      source.onended = atEnd(() => end(v));
      voices.push(v);
      sounding++;
    },
    near(key, at, withinS) {
      let n = 0;
      for (const v of voices) if (v.key === key && Math.abs(v.at - at) < withinS) n++;
      return n;
    },
    dropWaiting() {
      const now = context.currentTime;
      for (const v of voices.filter((w) => w.at > now)) end(v);
    },
    dropFrom(bus) { for (const v of voices.filter((w) => w.bus === bus)) end(v); },
    clear() { for (const v of [...voices]) end(v); },
    get sounding() { return sounding; },
    get sources() { return voices.length; },
  };
}
