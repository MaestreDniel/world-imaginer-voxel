/** The engine on a false context: voices, fades, volumes, start and stop (SP8c1 spec §7.1, §7.2, §8.2). */
import { afterEach, describe, expect, test, vi } from 'vitest';
import { createRand } from '../../src/audio/rand';
import { kitAt } from '../../src/audio/synth/kit';
import { makeSound } from '../../src/audio/synth';
import type { MadeSound, Scene, SoundAsk, SoundRef } from '../../src/audio/types';
import { ECHO_IDS, UNITS, variantsOf, type EchoId, type SoundKey } from '../../src/audio/keys';
import { ECHO_DB, SEND_HZ } from '../../src/sound/echoes';
import { createSoundEngine, type SoundEngine } from '../../src/sound/engine';
import { AMBIENCE_DB, VOLUME_KINDS, volumeGain } from '../../src/sound/volumes';
import {
  createFalseAudio, FalseBuffer, type FalseCompressor, type FalseConvolver, type FalseFilter, type FalseGain, type FalseNode, type FalseSource,
} from '../harness/falseAudio';
import { loudness, toRate } from '../harness/soundMeasure';
import { throughEcho } from '../harness/soundMixer';

const STONE: SoundKey = 'block.stone.step', GRASS: SoundKey = 'block.grass.step';
const LEAD = 0.02;
const toDb = (v: number): number => 20 * Math.log10(v);
const ask = (key: SoundKey, o: Partial<SoundAsk> = {}): SoundAsk => ({ key, gainDb: 0, delayS: 0, cutS: 0, ...o });
const made = (seconds: number, value = 0.1): MadeSound => ({ rate: 48000, channels: [new Float32Array(seconds * 48000).fill(value)] });
/** A promise's turn: the false context changes its state after it. */
const turn = async (): Promise<void> => { for (let i = 0; i < 4; i++) await Promise.resolve(); };
const out = (n: FalseNode): FalseNode => n.outs[0]!;
/** From a node to the speakers. */
function path(n: FalseNode): FalseNode[] {
  const all = [n];
  while (all.at(-1)!.outs.length > 0) all.push(out(all.at(-1)!));
  return all;
}

/** Frames until `stored` has been called `times` times in all. */
function copyAll(engine: SoundEngine, stored: ReturnType<typeof vi.fn>, times: number): void {
  for (let i = 0; i < 10 && stored.mock.calls.length < times; i++) engine.frame();
  expect(stored).toHaveBeenCalledTimes(times);
}

interface Rig {
  audio: ReturnType<typeof createFalseAudio>;
  engine: SoundEngine;
  option: { refuseResume?: boolean };
  stored: ReturnType<typeof vi.fn>;
  changed: ReturnType<typeof vi.fn>;
  now(): number;
  /** The sources made, in order. */
  sources: FalseSource[];
  /** The source, level and fade of the last sound played. */
  last(): { source: FalseSource; level: AudioNode; fade: AudioNode };
  gains: FalseGain[];
  convolvers: FalseConvolver[];
  /** The gain that `quiet` moves: the limiter's entry. */
  hush: AudioNode;
}

/** Stone has 4 variants of 1 s, grass 2. */
async function rig(o: { running?: boolean } = {}): Promise<Rig> {
  const option: { refuseResume?: boolean } = {};
  const audio = createFalseAudio(option);
  const sources: FalseSource[] = [], gains: FalseGain[] = [], convolvers: FalseConvolver[] = [];
  const c = audio.context, source = c.createBufferSource.bind(c), gain = c.createGain.bind(c), convolver = c.createConvolver.bind(c);
  c.createBufferSource = () => { const s = source(); sources.push(s as unknown as FalseSource); return s; };
  c.createGain = () => { const g = gain(); gains.push(g as unknown as FalseGain); return g; };
  c.createConvolver = () => { const v = convolver(); convolvers.push(v as unknown as FalseConvolver); return v; };
  const stored = vi.fn(), changed = vi.fn();
  const engine = createSoundEngine({ rand: createRand(1), stored, changed, context: () => c });
  for (let v = 0; v < 4; v++) engine.load({ key: STONE, variant: v }, made(1, (v + 1) / 8));
  for (let v = 0; v < 2; v++) engine.load({ key: GRASS, variant: v }, made(1));
  copyAll(engine, stored, 6);
  if (o.running !== false) { engine.resume(); await turn(); audio.advance(1); }
  return {
    audio, engine, option, stored, changed, sources, gains, convolvers,
    now: () => c.currentTime,
    hush: gains.find((g) => out(g)?.kind === 'compressor') as unknown as AudioNode,
    last() {
      const s = sources.at(-1)!;
      return { source: s, level: out(s) as unknown as AudioNode, fade: out(out(s)) as unknown as AudioNode };
    },
  };
}
const scene = (o: Partial<Scene> = {}): Scene => ({
  weight: new Float32Array(UNITS.length), wanted: new Uint8Array(UNITS.length), warmNight: 0, tunnel: 0, cave: 0, ...o,
});
const SILENT = { voices: 0, beds: 0, sources: 0, contexts: 0, workers: 0 };

afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe('the context and the way out', () => {
  test('one context at 48,000 Hz, made by createSoundEngine', () => {
    const asked: unknown[] = [];
    vi.stubGlobal('AudioContext', function (o: unknown) { asked.push(o); return createFalseAudio().context; });
    const e = createSoundEngine({ rand: createRand(1), stored: () => {}, changed: () => {} });
    expect(asked).toEqual([{ sampleRate: 48000 }]);
    expect(e.counts()).toEqual({ ...SILENT, contexts: 1, played: 0 });
  });

  test('without one, or with one that throws, createSoundEngine throws', () => {
    const o = { rand: createRand(1), stored: () => {}, changed: () => {} };
    expect(() => createSoundEngine(o)).toThrow();
    expect(() => createSoundEngine({ ...o, context: () => { throw new Error('no device'); } })).toThrow('no device');
  });

  test('master, the quiet gain, the limiter at -3 dB, ratio 20, knee 0, then -1.7 dB', async () => {
    const r = await rig();
    r.engine.play(ask(STONE));
    const way = path(r.sources.at(-1)!), at = way.findIndex((n) => n.kind === 'compressor');
    expect(way[at - 1]).toBe(r.hush);
    const limiter = way[at] as FalseCompressor;
    expect([limiter.threshold.value, limiter.ratio.value, limiter.knee.value]).toEqual([-3, 20, 0]);
    expect(toDb((way[at + 1] as FalseGain).gain.value)).toBeCloseTo(-1.7, 6);
    expect(way.at(-1)!.kind).toBe('destination');
    expect(way).toHaveLength(at + 3);
  });

  test('state follows the browser, and changed tells', async () => {
    const r = await rig({ running: false });
    expect(r.engine.state).toBe('suspended');
    r.option.refuseResume = true;
    r.engine.resume();
    await turn();
    expect([r.engine.state, r.changed.mock.calls.length]).toEqual(['suspended', 0]);
    r.option.refuseResume = false;
    r.engine.resume();
    await turn();
    expect([r.engine.state, r.changed.mock.calls.length]).toEqual(['running', 1]);
    r.engine.suspend();
    await turn();
    expect([r.engine.state, r.changed.mock.calls.length]).toEqual(['suspended', 2]);
  });
});

describe('play', () => {
  test('source, level, fade, bus; the fade reads 0 at the first sample and 1 after 10 ms, a stall of 10 ms or not', async () => {
    for (const stall of [0, 0.01]) {
      const r = await rig(), c = r.audio.context, make = c.createBufferSource;
      c.createBufferSource = () => { r.audio.advance(stall); return make(); };
      const asked = r.now();
      expect(r.engine.play(ask(STONE))).toBe(true);
      const { source, level, fade } = r.last();
      expect([source.kind, out(source).kind, out(out(source)).kind]).toEqual(['source', 'gain', 'gain']);
      expect(source.startsAt).toBeCloseTo(asked + LEAD, 9);
      expect(r.now()).toBeCloseTo(asked + stall, 9);
      for (const t of [r.now(), source.startsAt]) expect(r.audio.gainAt(fade, t)).toBe(0);
      expect(r.audio.gainAt(fade, source.startsAt + 0.005)).toBeCloseTo(0.5, 6);
      expect(r.audio.gainAt(fade, source.startsAt + 0.01)).toBeCloseTo(1, 9);
      expect(r.audio.gainAt(fade, source.startsAt + 0.9)).toBe(1);
      expect(Math.abs(toDb(r.audio.gainAt(level, r.now())))).toBeLessThanOrEqual(2);
    }
  });

  test('200 asks: never a variant twice running, pitch 0.94 to 1.06, 2 dB either way', async () => {
    const r = await rig();
    const pitches: number[] = [], levels: number[] = [], variants: number[] = [];
    for (let i = 0; i < 200; i++) {
      expect(r.engine.play(ask(STONE, { gainDb: -6 }))).toBe(true);
      const { source, level } = r.last();
      pitches.push(source.playbackRate.value);
      levels.push(toDb(r.audio.gainAt(level, r.now())) + 6);
      variants.push(source.buffer!.getChannelData(0)[0]! * 8 - 1);
      r.audio.advance(0.3);
    }
    expect(variants.filter((v, i) => v === variants[i - 1])).toEqual([]);
    expect([...new Set(variants)].sort()).toEqual([0, 1, 2, 3]);
    expect(Math.min(...pitches)).toBeGreaterThanOrEqual(0.94);
    expect(Math.min(...pitches)).toBeLessThan(0.95);
    expect(Math.max(...pitches)).toBeLessThanOrEqual(1.06);
    expect(Math.max(...pitches)).toBeGreaterThan(1.05);
    expect(Math.min(...levels)).toBeGreaterThanOrEqual(-2 - 1e-9);
    expect(Math.min(...levels)).toBeLessThan(-1.8);
    expect(Math.max(...levels)).toBeLessThanOrEqual(2 + 1e-9);
    expect(Math.max(...levels)).toBeGreaterThan(1.8);
    expect(r.engine.counts().played).toBe(200);
  });

  test('a key that is not loaded does not sound; with one variant loaded, that one again and again', async () => {
    const r = await rig();
    expect(r.engine.play(ask('block.wood.step'))).toBe(false);
    r.engine.load({ key: 'block.wood.step', variant: 2 }, made(0.1));
    r.engine.frame();
    expect(r.stored).toHaveBeenLastCalledWith({ key: 'block.wood.step', variant: 2 });
    expect([1, 2, 3].map((v) => r.engine.has({ key: 'block.wood.step', variant: v }))).toEqual([false, true, false]);
    for (let i = 0; i < 3; i++) { expect(r.engine.play(ask('block.wood.step'))).toBe(true); r.audio.advance(0.2); }
    expect(r.engine.counts()).toEqual({ ...SILENT, contexts: 1, played: 3 });
  });

  test('a loaded sound keeps its own rate, its length and each of its channels', async () => {
    const r = await rig(), left = Float32Array.of(0.5, -0.25, 0.125), right = Float32Array.of(-0.5, 0.75, 0);
    r.engine.load({ key: 'block.wood.step', variant: 0 }, { rate: 24000, channels: [left, right] });
    r.engine.frame();
    r.engine.play(ask('block.wood.step'));
    const b = r.last().source.buffer!;
    expect([b.sampleRate, b.length, b.numberOfChannels]).toEqual([24000, 3, 2]);
    expect([b.getChannelData(0), b.getChannelData(1)]).toEqual([left, right]);
  });

  test('delayS 0.1: 0.1 s and the lead later', async () => {
    const r = await rig();
    r.engine.play(ask(STONE, { delayS: 0.1 }));
    expect(r.last().source.startsAt).toBeCloseTo(r.now() + 0.1 + LEAD, 9);
  });

  test('cutS 0.12: 1 at 0.12 s, 0 at 0.15 s, and the source ends there', async () => {
    const r = await rig();
    r.engine.play(ask(STONE, { cutS: 0.12 }));
    const { source, fade } = r.last(), s = source.startsAt;
    expect(r.audio.gainAt(fade, s + 0.12)).toBeCloseTo(1, 9);
    expect(r.audio.gainAt(fade, s + 0.135)).toBeCloseTo(0.5, 6);
    expect(r.audio.gainAt(fade, s + 0.15)).toBeCloseTo(0, 9);
    expect(source.endsAt).toBeCloseTo(s + 0.15, 9);
  });

  test('three equal asks in 50 ms play, the fourth does not; another key does, and later it does again', async () => {
    const r = await rig();
    expect([1, 2, 3, 4].map(() => r.engine.play(ask(STONE)))).toEqual([true, true, true, false]);
    expect(r.engine.play(ask(GRASS))).toBe(true);
    expect(r.engine.play(ask(STONE, { delayS: 0.06 }))).toBe(true);
    r.audio.advance(0.04);
    expect(r.engine.play(ask(STONE))).toBe(false);
    r.audio.advance(0.08);
    expect(r.engine.play(ask(STONE))).toBe(true);
    expect(r.engine.counts().played).toBe(6);
  });

  test('over 24 voices the oldest fades in 10 ms, by its fade gain alone', async () => {
    const r = await rig();
    for (let i = 0; i < 24; i++) { expect(r.engine.play(ask(i % 2 === 0 ? STONE : GRASS))).toBe(true); r.audio.advance(0.03); }
    const first = r.sources[0]!, fade = out(out(first)) as unknown as AudioNode, level = out(first) as unknown as FalseGain;
    const before = level.gain.events.length, t = r.now();
    expect(r.engine.counts()).toMatchObject({ voices: 24, sources: 24 });
    expect(r.engine.play(ask(STONE))).toBe(true);
    expect(r.engine.counts()).toMatchObject({ voices: 24, sources: 25 });
    expect(r.audio.gainAt(fade, t)).toBe(1);
    expect(r.audio.gainAt(fade, t + LEAD)).toBeCloseTo(1, 9);
    expect(r.audio.gainAt(fade, t + LEAD + 0.005)).toBeCloseTo(0.5, 6);
    expect(r.audio.gainAt(fade, t + LEAD + 0.01)).toBeCloseTo(0, 9);
    expect(first.endsAt).toBeCloseTo(t + LEAD + 0.01, 9);
    expect(level.gain.events).toHaveLength(before);
    expect(r.sources[1]!.endsAt).toBeGreaterThan(t + 0.1);
    expect(r.engine.play(ask(GRASS))).toBe(true);
    expect(r.engine.counts()).toMatchObject({ voices: 24, sources: 26 });
    expect(r.sources[1]!.endsAt).toBeCloseTo(t + LEAD + 0.01, 9);
    r.audio.advance(0.04);
    expect(r.engine.counts()).toMatchObject({ voices: 24, sources: 24 });
    expect(r.audio.sources()).toBe(24);
  });

  test('a stolen voice that is fading in ends its rise first; one being cut keeps its cut; one not begun is dropped', async () => {
    const fill = (r: Rig, n: number): void => { for (let i = 0; i < n; i++) r.engine.play(ask([STONE, GRASS][i % 2]!, { delayS: 0.3 + i * 0.03 })); };
    const rising = await rig();
    rising.engine.play(ask(STONE));
    const a = rising.last();
    fill(rising, 23);
    rising.audio.advance(0.005);
    rising.engine.play(ask(GRASS));
    const s = a.source.startsAt;
    expect(rising.audio.gainAt(a.fade, s + 0.005)).toBeCloseTo(0.5, 6);
    expect(rising.audio.gainAt(a.fade, s + 0.01)).toBeCloseTo(1, 9);
    expect(a.source.endsAt).toBeCloseTo(s + 0.02, 9);
    expect(rising.audio.gainAt(a.fade, s + 0.02)).toBeCloseTo(0, 9);

    const cut = await rig();
    cut.engine.play(ask(STONE, { cutS: 0.1 }));
    const b = cut.last(), c = b.source.startsAt;
    fill(cut, 23);
    cut.audio.advance(LEAD + 0.11);
    cut.engine.play(ask(GRASS));
    expect(cut.audio.gainAt(b.fade, c + 0.115)).toBeCloseTo(0.5, 6);
    expect(b.source.endsAt).toBeCloseTo(c + 0.13, 9);

    const later = await rig();
    later.engine.play(ask(STONE, { cutS: 0.4 }));
    const d = later.last(), e = later.now() + 0.2;
    fill(later, 23);
    later.audio.advance(0.2);
    later.engine.play(ask(GRASS));
    expect(later.audio.gainAt(d.fade, e + LEAD)).toBeCloseTo(1, 9);
    for (const t of [e + LEAD + 0.01, d.source.startsAt + 0.41]) expect(later.audio.gainAt(d.fade, t)).toBeCloseTo(0, 9);
    expect(d.source.endsAt).toBeCloseTo(e + LEAD + 0.01, 9);

    const waiting = await rig();
    fill(waiting, 24);
    waiting.engine.play(ask(GRASS));
    expect(waiting.sources[0]!.live).toBe(false);
    expect(waiting.engine.counts()).toMatchObject({ voices: 24, sources: 24 });
  });

  test('not running: false, and played stays', async () => {
    const r = await rig({ running: false });
    expect(r.engine.play(ask(STONE))).toBe(false);
    expect(r.engine.counts()).toEqual({ ...SILENT, contexts: 1, played: 0 });
    expect(r.sources).toEqual([]);
  });

  test('once over, a voice is disconnected and not counted', async () => {
    const r = await rig();
    r.engine.play(ask(STONE));
    const { source, level, fade } = r.last();
    expect(r.engine.counts()).toMatchObject({ voices: 1, sources: 1 });
    r.audio.advance(2);
    expect(r.engine.counts()).toMatchObject({ voices: 0, sources: 0 });
    for (const n of [source, level, fade]) expect((n as unknown as FalseNode).outs).toEqual([]);
  });
});

describe('quiet', () => {
  test('what waits is dropped, all is at 0 after 50 ms, done comes once', async () => {
    const r = await rig(), done = vi.fn();
    r.engine.play(ask(STONE));
    r.audio.advance(0.1);
    r.engine.play(ask(GRASS, { delayS: 0.3 }));
    const waiting = r.last().source, t = r.now();
    r.engine.quiet(done);
    expect(waiting.live).toBe(false);
    expect(r.engine.counts()).toMatchObject({ voices: 1, sources: 2 });
    expect(r.audio.gainAt(r.hush, t)).toBe(1);
    expect(r.audio.gainAt(r.hush, t + 0.049)).toBeLessThan(0.001);
    expect(r.audio.gainAt(r.hush, t + 0.05)).toBe(0);
    expect(path(r.sources.at(-1)!).at(-1)!.kind).toBe('destination');
    r.audio.advance(0.049);
    expect(done).toHaveBeenCalledTimes(0);
    expect(r.engine.play(ask(GRASS))).toBe(false);
    r.audio.advance(0.002);
    expect(done).toHaveBeenCalledTimes(1);
    r.audio.advance(2);
    expect(done).toHaveBeenCalledTimes(1);
    expect(r.engine.counts()).toMatchObject({ voices: 0, sources: 0, played: 2 });
  });

  test('unquiet before that: done never comes, no jump, the gain is 1 again and sounds play', async () => {
    const r = await rig(), done = vi.fn();
    r.engine.quiet(done);
    r.audio.advance(0.01);
    const t = r.now(), low = r.audio.gainAt(r.hush, t);
    expect(low).toBeLessThan(0.5);
    r.engine.unquiet();
    expect(r.audio.gainAt(r.hush, t)).toBeCloseTo(low, 9);
    expect(r.audio.gainAt(r.hush, t + 0.04)).toBeGreaterThan(0.99);
    expect(r.audio.gainAt(r.hush, t + 0.05)).toBe(1);
    expect(r.engine.counts().sources).toBe(0);
    expect(r.engine.play(ask(STONE))).toBe(true);
    r.audio.advance(1);
    expect(r.audio.gainAt(r.hush, r.now())).toBe(1);
    expect(done).toHaveBeenCalledTimes(0);
  });

  test('hide, show, hide within one fade: the last one asked is the one that ends', async () => {
    const r = await rig(), first = vi.fn(), second = vi.fn(), t = r.now();
    r.engine.quiet(first);
    r.audio.advance(0.01);
    r.engine.unquiet();
    r.audio.advance(0.01);
    r.engine.quiet(second);
    expect(r.audio.gainAt(r.hush, t + 0.07)).toBe(0);
    r.audio.advance(0.045);
    expect([first.mock.calls.length, second.mock.calls.length]).toEqual([0, 0]);
    r.audio.advance(0.01);
    expect([first.mock.calls.length, second.mock.calls.length]).toEqual([0, 1]);
  });

  test('a second quiet takes the first one\'s place: one fade, one done', async () => {
    const r = await rig(), first = vi.fn(), second = vi.fn();
    r.engine.quiet(first);
    r.audio.advance(0.02);
    r.engine.quiet(second);
    expect(r.engine.counts().sources).toBe(1);
    r.audio.advance(0.06);
    expect([first.mock.calls.length, second.mock.calls.length]).toEqual([0, 1]);
  });

  test('a resume takes the fade back too, after a suspend as well', async () => {
    const r = await rig();
    r.engine.quiet(() => r.engine.suspend());
    r.audio.advance(0.06);
    await turn();
    expect(r.engine.state).toBe('suspended');
    r.engine.resume();
    await turn();
    r.audio.advance(0.05);
    expect(r.audio.gainAt(r.hush, r.now())).toBe(1);
    expect(r.engine.play(ask(STONE))).toBe(true);
  });

  test('what had begun is gone at the fade\'s end, before `done`: after the resume no rest of it is heard', async () => {
    const r = await rig(), left: unknown[] = [];
    r.engine.play(ask(STONE));
    const old = r.last().source;
    r.audio.advance(0.1);
    r.engine.quiet(() => { left.push(r.engine.counts()); r.engine.suspend(); });
    r.audio.advance(0.049);
    expect([old.live, r.engine.counts().voices]).toEqual([true, 1]);
    r.audio.advance(0.011);
    await turn();
    expect(left).toEqual([expect.objectContaining({ voices: 0, sources: 0 })]);
    r.engine.resume();
    await turn();
    r.audio.advance(0.1);
    expect([r.engine.state, old.live, r.engine.counts().sources]).toEqual(['running', false, 0]);
  });

  test('back within the fade: what had begun sounds on to its own end', async () => {
    const r = await rig(), done = vi.fn();
    r.engine.play(ask(STONE));
    const { source } = r.last();
    r.audio.advance(0.1);
    r.engine.quiet(done);
    r.audio.advance(0.04);
    r.engine.unquiet();
    r.audio.advance(0.5);
    expect([source.live, r.engine.counts().voices]).toEqual([true, 1]);
    r.audio.advance(0.6);
    expect([source.live, r.engine.counts().voices, done.mock.calls.length]).toEqual([false, 0, 0]);
  });

  test('a clock that the browser had stopped: what had begun is gone at once', async () => {
    const r = await rig(), done = vi.fn();
    r.engine.play(ask(STONE));
    r.audio.advance(0.1);
    await r.audio.context.suspend();
    expect(r.engine.counts().voices).toBe(1);
    r.engine.quiet(done);
    expect([done.mock.calls.length, r.engine.counts().voices, r.engine.counts().sources]).toEqual([1, 0, 0]);
  });

  test('with the clock at rest nothing sounds and no end would come: done comes at once', async () => {
    const r = await rig({ running: false }), done = vi.fn();
    r.engine.quiet(done);
    expect(done).toHaveBeenCalledTimes(1);
    expect(r.engine.counts().sources).toBe(0);
  });
});

describe('a throw in an `ended`, which the browser calls', () => {
  test.each(['a voice', 'a fade'])('%s: the next frame throws it, once; after a stop none does', async (what) => {
    for (const stopped of [false, true]) {
      const r = await rig();
      if (what === 'a voice') r.engine.play(ask(STONE));
      else r.engine.quiet(() => {});
      r.sources.at(-1)!.disconnect = () => { throw new Error('planted'); };
      expect(() => r.audio.advance(2)).not.toThrow();
      if (stopped) r.engine.stop();
      else expect(() => r.engine.frame()).toThrow('planted');
      expect(() => r.engine.frame()).not.toThrow();
    }
  });
});

describe('stop', () => {
  test('a throw on the way: the context closes all the same, and the counts tell what was left', async () => {
    const r = await rig();
    r.engine.play(ask(STONE));
    r.engine.play(ask(GRASS));
    r.sources.at(-2)!.disconnect = () => { throw new Error('planted'); };
    expect(() => r.engine.stop()).toThrow('planted');
    expect(r.engine.counts()).toMatchObject({ contexts: 0, sources: 1 });
    await turn();
    expect([r.audio.context.state, r.audio.sources()]).toEqual(['closed', 0]);
  });

  test('a context that cannot be closed is still counted', async () => {
    const r = await rig();
    r.audio.context.close = () => { throw new Error('planted'); };
    expect(() => r.engine.stop()).toThrow('planted');
    expect(r.engine.counts()).toEqual({ ...SILENT, contexts: 1, played: 0 });
  });

  for (const when of ['suspended', 'running', 'in a fade'] as const) {
    test(`${when}: every count but played is 0, the context closes, later calls do nothing`, async () => {
      const r = await rig(), done = vi.fn(), closed = vi.spyOn(r.audio.context, 'close');
      r.engine.play(ask(STONE));
      r.engine.play(ask(GRASS, { delayS: 0.4 }));
      r.audio.advance(0.1);
      if (when === 'suspended') { r.engine.suspend(); await turn(); }
      if (when === 'in a fade') r.engine.quiet(done);
      r.changed.mockClear();
      r.engine.stop();
      r.engine.stop();
      const end = { ...SILENT, played: 2 };
      expect([r.engine.counts(), r.engine.state]).toEqual([end, 'closed']);
      await turn();
      expect([r.audio.context.state, closed.mock.calls.length, r.audio.sources()]).toEqual(['closed', 1, 0]);
      const nodes = r.sources.length, stored = r.stored.mock.calls.length;
      r.engine.resume();
      r.engine.suspend();
      r.engine.quiet(done);
      r.engine.unquiet();
      r.engine.setVolumes({ master: 10, effects: 10, ambience: 10 });
      r.engine.load({ key: STONE, variant: 0 }, made(0.1));
      r.engine.unload([{ key: STONE, variant: 1 }]);
      r.engine.setScene(scene({ tunnel: 1 }));
      r.engine.setUnder(true);
      r.engine.setMenu(true);
      r.engine.frame();
      expect(r.engine.play(ask(STONE))).toBe(false);
      expect(r.engine.has({ key: STONE, variant: 0 })).toBe(false);
      await turn();
      r.audio.advance(1);
      expect([r.engine.counts(), r.sources.length, r.stored.mock.calls.length]).toEqual([end, nodes, stored]);
      expect([done.mock.calls.length, r.changed.mock.calls.length]).toEqual([0, 0]);
    });
  }
});

describe('volumes', () => {
  test('a slider counts squared; the kinds and where they start', () => {
    expect([volumeGain(0), volumeGain(50), volumeGain(100)]).toEqual([0, 0.25, 1]);
    expect(VOLUME_KINDS.map((k) => [k.id, k.start])).toEqual([['master', 100], ['effects', 100], ['ambience', 50]]);
  });

  test('setVolumes moves each gain by setTargetAtTime of 15 ms, never by .value', async () => {
    const r = await rig();
    r.engine.play(ask(STONE));
    const way = path(r.sources.at(-1)!), bus = way[3] as FalseGain, master = way[way.indexOf(r.hush as unknown as FalseNode) - 1] as FalseGain;
    const ambience = r.gains.find((g) => Math.abs(toDb(g.gain.value) - AMBIENCE_DB) < 1e-6)!;
    expect(out(out(ambience))).toBe(master);
    const t = r.now(), before = r.gains.map((g) => g.gain.events.length);
    expect([bus.gain.value, master.gain.value]).toEqual([1, 1]);
    r.engine.setVolumes({ master: 50, effects: 20, ambience: 100 });
    for (const [g, v] of [[master, 0.25], [bus, 0.04], [ambience, 10 ** (AMBIENCE_DB / 20) * 4]] as const) {
      const e = g.gain.events.at(-1)!;
      expect([e.kind, e.time, e.tau]).toEqual(['target', t, 0.015]);
      expect(e.value).toBeCloseTo(v, 9);
    }
    expect(r.gains.map((g, i) => g.gain.events.length - before[i]!).reduce((a, b) => a + b), 'the three, and the ambience\'s two ways to the echoes').toBe(5);
  });
});

describe('load and frame', () => {
  const BIG: SoundRef = { key: 'block.wood.step', variant: 0 }, SMALL: SoundRef = { key: 'block.sand.step', variant: 0 };
  /** Two channels, no two samples near each other alike. */
  const wide = (bytes: number): MadeSound => ({
    rate: 48000, channels: [0, 1].map((c) => Float32Array.from({ length: bytes / 8 }, (_, i) => (i % 9973 + c) / 20000)),
  });
  /** The samples copied since the last call, by the slice. */
  function slices(): () => number[] {
    const copy = vi.spyOn(FalseBuffer.prototype, 'copyToChannel');
    return () => {
      const n = copy.mock.calls.map(([x]) => x.length);
      copy.mockClear();
      return n;
    };
  }
  const sum = (x: readonly number[]): number => x.reduce((a, b) => a + b, 0);

  test('2.5 MB: three frames of at most 1 MB, then stored once, and has only from then', async () => {
    const r = await rig(), taken = slices(), s = wide(2_500_000);
    r.stored.mockClear();
    r.engine.load(BIG, s);
    expect(taken()).toEqual([]);
    const bytes: number[] = [];
    for (let i = 0; i < 3; i++) {
      expect([r.engine.has(BIG), r.stored.mock.calls.length, r.engine.play(ask(BIG.key))]).toEqual([false, 0, false]);
      r.engine.frame();
      bytes.push(4 * sum(taken()));
    }
    expect(bytes).toEqual([1_000_000, 1_000_000, 500_000]);
    expect([r.engine.has(BIG), r.stored.mock.calls]).toEqual([true, [[BIG]]]);
    r.engine.frame();
    expect([taken(), r.stored.mock.calls.length]).toEqual([[], 1]);
    expect(r.engine.play(ask(BIG.key))).toBe(true);
    const b = r.last().source.buffer!;
    for (const c of [0, 1]) expect(Buffer.compare(Buffer.from(b.getChannelData(c).buffer), Buffer.from(s.channels[c]!.buffer))).toBe(0);
  });

  test('small ones share a frame\'s 1 MB, in the order they came', async () => {
    const r = await rig(), taken = slices();
    r.stored.mockClear();
    for (const variant of [0, 1, 2]) r.engine.load({ key: BIG.key, variant }, wide(400_000));
    r.engine.frame();
    expect([4 * sum(taken()), r.stored.mock.calls.map(([x]) => (x as SoundRef).variant)]).toEqual([1_000_000, [0, 1]]);
    r.engine.frame();
    expect([4 * sum(taken()), r.stored.mock.calls.map(([x]) => (x as SoundRef).variant)]).toEqual([200_000, [0, 1, 2]]);
  });

  test('unload before the end leaves nothing and calls nothing; the next one is not held up', async () => {
    const r = await rig(), taken = slices();
    r.stored.mockClear();
    r.engine.load(BIG, wide(2_500_000));
    r.engine.load(SMALL, made(0.1));
    r.engine.frame();
    r.engine.unload([BIG]);
    taken();
    r.engine.frame();
    expect([taken(), r.stored.mock.calls]).toEqual([[4800], [[SMALL]]]);
    expect([r.engine.has(BIG), r.engine.has(SMALL), r.engine.play(ask(BIG.key))]).toEqual([false, true, false]);
  });

  test('a stored one unloaded, the last played among them: the others play, and with none left it does not sound', async () => {
    const r = await rig();
    r.engine.play(ask(GRASS));
    const sounding = r.last().source, other = (): boolean => r.engine.play(ask(GRASS));
    r.engine.unload([{ key: GRASS, variant: 0 }]);
    expect([0, 1].map((variant) => r.engine.has({ key: GRASS, variant }))).toEqual([false, true]);
    expect([other(), other()]).toEqual([true, true]);
    r.engine.unload([{ key: GRASS, variant: 1 }, { key: GRASS, variant: 7 }, BIG]);
    r.audio.advance(0.1);
    expect([other(), r.engine.has({ key: GRASS, variant: 1 })]).toEqual([false, false]);
    expect(sounding.live).toBe(true);
  });

  test('loaded again before its end: the later one, stored once', async () => {
    const r = await rig();
    r.stored.mockClear();
    r.engine.load(BIG, wide(2_500_000));
    r.engine.frame();
    r.engine.load(BIG, made(0.1, 0.5));
    for (let i = 0; i < 4; i++) r.engine.frame();
    expect(r.stored.mock.calls).toEqual([[BIG]]);
    r.engine.play(ask(BIG.key));
    expect([r.last().source.buffer!.length, r.last().source.buffer!.getChannelData(0)[0]]).toEqual([4800, 0.5]);
  });

  test('a stop in the middle of a copy: nothing more is copied or stored', async () => {
    const r = await rig(), taken = slices();
    r.stored.mockClear();
    r.engine.load(BIG, wide(2_500_000));
    r.engine.frame();
    r.engine.stop();
    taken();
    r.engine.frame();
    expect([taken(), r.stored.mock.calls.length, r.engine.has(BIG)]).toEqual([[], 0, false]);
  });

  test('one echo a frame and nothing else in it, whole and not scaled; it is not a sound to play', async () => {
    const r = await rig(), taken = slices(), e = (id: EchoId): SoundRef => ({ key: `echo.${id}`, variant: 0 });
    const given = vi.fn(), tail = wide(80_000);
    r.stored.mockClear();
    r.stored.mockImplementation((ref: SoundRef) => { given(ref.key); });
    r.engine.load(SMALL, made(0.1));
    for (const id of ECHO_IDS) r.engine.load(e(id), tail);
    r.engine.load({ ...SMALL, variant: 1 }, made(0.1));
    const frames = Array.from({ length: 6 }, () => {
      r.engine.frame();
      const keys = given.mock.calls.flat();
      given.mockClear();
      return [keys, taken()];
    });
    expect(frames).toEqual([
      [[SMALL.key], [4800]],
      ...ECHO_IDS.map((id) => [[`echo.${id}`], [10_000, 10_000]]),
      [[SMALL.key], [4800]],
      [[], []],
    ]);
    expect(r.convolvers).toHaveLength(3);
    for (const v of r.convolvers) expect([v.normalized, v.impulse]).toEqual([false, tail.channels]);
    expect([r.engine.has(e('cave')), r.engine.play(ask('echo.cave'))]).toEqual([true, false]);
    r.engine.unload([e('cave')]);
    expect(ECHO_IDS.map((id) => r.engine.has(e(id)))).toEqual([true, false, true]);
    r.engine.stop();
    expect(ECHO_IDS.map((id) => r.engine.has(e(id)))).toEqual([false, false, false]);
  });
});

describe('the echoes', () => {
  /** What an effect passes: its bus, the low-pass, the high-pass before the sends, and tunnel's and cave's sends. */
  async function sends(): Promise<{ r: Rig; bus: FalseNode; low: FalseNode; high: FalseFilter; tunnel: FalseGain; cave: FalseGain }> {
    const r = await rig();
    r.engine.load({ key: 'echo.tunnel', variant: 0 }, { rate: 48000, channels: [new Float32Array(8).fill(1), new Float32Array(8)] });
    r.engine.frame();
    r.engine.play(ask(STONE));
    const bus = path(r.sources.at(-1)!)[3]!, [low, high, ...more] = bus.outs;
    expect([low!.kind, high!.kind, more, high!.outs.length]).toEqual(['filter', 'filter', [], 2]);
    const isTunnel = (n: FalseNode): boolean => (out(n) as FalseConvolver).buffer !== null;
    return {
      r, bus, low: low!, high: high as FalseFilter,
      tunnel: high!.outs.find(isTunnel) as FalseGain, cave: high!.outs.find((n) => !isTunnel(n)) as FalseGain,
    };
  }

  test('an effect goes dry to its bus and, after its volume, through a 300 Hz high-pass to the sends, whose echoes join it', async () => {
    const { r, low, high, tunnel, cave } = await sends();
    expect([high.type, high.frequency.value]).toEqual(['highpass', 300]);
    // dB, not a factor: no bump at the corner.
    expect(high.Q.value).toBeCloseTo(-3.01, 2);
    for (const s of [tunnel, cave]) {
      expect([s.kind, out(s).kind, out(out(s))]).toEqual(['gain', 'convolver', low]);
      expect(s.gain.value).toBe(0);
    }
    r.engine.setScene(scene({ tunnel: 1 }));
    r.audio.advance(1);
    expect(toDb(tunnel.gain.value)).toBeCloseTo(ECHO_DB.tunnel, 6);
    expect(cave.gain.value).toBe(0);
    r.engine.setScene(scene({ tunnel: 0.5, cave: 1 }));
    r.audio.advance(1);
    expect(toDb(tunnel.gain.value)).toBeCloseTo(ECHO_DB.tunnel + toDb(0.5), 6);
    expect(toDb(cave.gain.value)).toBeCloseTo(ECHO_DB.cave, 6);
  });

  test('a send moves by setTargetAtTime without a jump, is exactly 0 under -80 dB, and rests when nothing changed', async () => {
    const { r, tunnel } = await sends(), full = 10 ** (ECHO_DB.tunnel / 20);
    r.engine.setScene(scene({ tunnel: 1 }));
    expect(tunnel.gain.events.at(-1)).toMatchObject({ kind: 'target', time: r.now() });
    r.audio.advance(1);
    const before = tunnel.gain.events.length;
    for (const v of [1, 1, 0.995]) r.engine.setScene(scene({ tunnel: v }));
    expect(tunnel.gain.events).toHaveLength(before);
    for (const share of [0, 0.00009 / full]) {
      const t = r.now();
      r.engine.setScene(scene({ tunnel: share }));
      expect(tunnel.gain.at(t)).toBeCloseTo(full, 6);
      expect(tunnel.gain.at(t + 0.05)).toBeGreaterThan(full / 4);
      const cut = tunnel.gain.events.at(-1)!;
      expect(cut).toMatchObject({ kind: 'set', value: 0 });
      // The cut itself is not heard: by then the send has fallen 60 dB and more.
      expect(tunnel.gain.at(cut.time - 1e-6)).toBeLessThan(1e-3 * full);
      r.audio.advance(1);
      expect(tunnel.gain.value).toBe(0);
      r.engine.setScene(scene({ tunnel: 1 }));
      r.audio.advance(1);
      expect(tunnel.gain.value).toBeCloseTo(full, 6);
    }
    r.engine.setScene(scene({ tunnel: 0.0002 / full }));
    r.audio.advance(1);
    expect(toDb(tunnel.gain.value), 'just above the floor').toBeCloseTo(toDb(0.0002), 3);
  });

  test('a slow fade, each step under 0.1 dB, still moves the send, never more than 0.1 dB behind', async () => {
    const { r, tunnel } = await sends();
    r.engine.setScene(scene({ tunnel: 1 }));
    r.audio.advance(1);
    for (let i = 1; i <= 200; i++) {
      r.engine.setScene(scene({ tunnel: 10 ** (-0.05 * i / 20) }));
      r.audio.advance(1 / 60);
      const behind = toDb(tunnel.gain.events.at(-1)!.value) - (ECHO_DB.tunnel - 0.05 * i);
      expect(Math.abs(behind), `step ${i}`).toBeLessThan(0.1 + 1e-9);
    }
    r.audio.advance(1);
    expect(Math.abs(toDb(tunnel.gain.value) - (ECHO_DB.tunnel - 10))).toBeLessThan(0.1 + 1e-9);
  });

  test('back to 1 before it got to 0: it stays there', async () => {
    const { r, tunnel } = await sends();
    r.engine.setScene(scene({ tunnel: 1 }));
    r.audio.advance(1);
    r.engine.setScene(scene());
    r.audio.advance(0.1);
    r.engine.setScene(scene({ tunnel: 1 }));
    r.audio.advance(1);
    expect(toDb(tunnel.gain.value)).toBeCloseTo(ECHO_DB.tunnel, 6);
  });

  /** How far under a key's sound, as it is, its echo's loudest 0.4 s lies at a full send, dB: the mean of its variants. */
  function under(key: SoundKey, id: 'tunnel' | 'cave'): number {
    const all = Array.from({ length: variantsOf(key) }, (_, variant) => {
      const { rate, channels } = makeSound({ key, variant }), dry = toRate(channels[0]!, rate, 48000);
      return loudness([dry], 48000).max - loudness(throughEcho(id, kitAt(48000).hp(dry, SEND_HZ)), 48000).max - ECHO_DB[id];
    });
    return all.reduce((a, v) => a + v, 0) / all.length;
  }

  test('tunnel and cave lie 13 dB under stone\'s break, by their loudest 0.4 s', () => {
    expect(ECHO_DB.air).toBe(0);
    for (const id of ['tunnel', 'cave'] as const) {
      const got = under('block.stone.break', id);
      expect(Math.abs(got - 13), `${id}: ${got.toFixed(2)}`).toBeLessThan(0.3);
    }
  });

  test.each(['stone', 'wood', 'snow', 'glass', 'grass', 'sand'] as const)('the echo of a step on %s lies at least 11.5 dB under it', (set) => {
    for (const id of ['tunnel', 'cave'] as const) {
      const got = under(`block.${set}.step`, id);
      expect(got, `${id}: ${got.toFixed(2)}`).toBeGreaterThanOrEqual(11.5);
    }
  });
});

describe('under water and in the menus', () => {
  async function ambience(): Promise<{ r: Rig; low: FalseFilter; bus: FalseGain; level(): number }> {
    const r = await rig(), bus = r.gains.find((g) => Math.abs(toDb(g.gain.value) - AMBIENCE_DB) < 1e-6)!;
    return { r, bus, low: out(bus) as FalseFilter, level: () => toDb(bus.gain.value) };
  }

  test('the low-pass: 20,000 Hz, and 500 under water, over all but the master, by setTargetAtTime of 50 ms', async () => {
    const { r, low } = await ambience();
    r.engine.play(ask(STONE));
    expect(path(r.sources.at(-1)!)[4]).toBe(low);
    expect([low.type, low.frequency.value]).toEqual(['lowpass', 20_000]);
    expect(low.Q.value).toBeCloseTo(-3.01, 2);
    for (const [under, hz] of [[true, 500], [false, 20_000]] as const) {
      r.engine.setUnder(under);
      expect(low.frequency.events.at(-1)).toEqual({ kind: 'target', value: hz, time: r.now(), tau: 0.05 });
      const n = low.frequency.events.length;
      r.audio.advance(1);
      r.engine.setUnder(under);
      expect(low.frequency.events).toHaveLength(n);
      expect(low.frequency.value).toBeCloseTo(hz, 3);
    }
  });

  test('the ambience: -19.5 dB at 50, -7.5 at 100; 4 dB lower under water, 6 in a menu, 10 in both', async () => {
    const { r, bus, level } = await ambience();
    const after = (): number => { r.audio.advance(2); return level(); };
    expect(level()).toBeCloseTo(-19.5, 6);
    r.engine.setUnder(true);
    expect(bus.gain.events.at(-1)).toMatchObject({ kind: 'target', time: r.now(), tau: 0.05 });
    expect(after()).toBeCloseTo(-23.5, 6);
    r.engine.setMenu(true);
    expect(after()).toBeCloseTo(-29.5, 6);
    r.engine.setVolumes({ master: 100, effects: 100, ambience: 100 });
    expect(after()).toBeCloseTo(-17.5, 1);
    r.engine.setUnder(false);
    expect(after()).toBeCloseTo(-13.5, 1);
    const n = bus.gain.events.length;
    r.engine.setMenu(true);
    expect(bus.gain.events).toHaveLength(n);
    r.engine.setMenu(false);
    expect(after()).toBeCloseTo(-7.5, 1);
  });
});

describe('the false context is as unkind as the browsers', () => {
  test('a refused resume stays open, also once a later one is granted; after close it rejects', async () => {
    const o = { refuseResume: true }, { context: c } = createFalseAudio(o), settled = vi.fn();
    void c.resume().then(settled, settled);
    o.refuseResume = false;
    await c.resume();
    expect([c.state, settled.mock.calls.length]).toEqual(['running', 0]);
    await c.close();
    await expect(c.resume()).rejects.toThrow('closed');
    expect(settled).toHaveBeenCalledTimes(0);
  });

  test('the clock and ended stand still unless it runs', async () => {
    const a = createFalseAudio(), c = a.context, ended = vi.fn(), s = c.createBufferSource();
    s.buffer = c.createBuffer(1, 4800, 48000);
    s.onended = ended;
    s.start();
    a.advance(1);
    expect([c.currentTime, ended.mock.calls.length, a.sources()]).toEqual([0, 0, 1]);
    await c.resume();
    a.advance(0.05);
    await c.suspend();
    a.advance(1);
    expect([c.currentTime, ended.mock.calls.length]).toEqual([0.05, 0]);
    await c.resume();
    a.advance(1);
    expect([c.currentTime, ended.mock.calls.length, a.sources()]).toEqual([1.05, 1, 0]);
  });

  test('a gain is 1 until its first event; a ramp whose start has passed is lost', async () => {
    const a = createFalseAudio(), c = a.context, g = c.createGain(), late = c.createGain();
    await c.resume();
    g.gain.setValueAtTime(0, 0.1);
    g.gain.linearRampToValueAtTime(1, 0.2);
    expect([0, 0.1, 0.15, 0.3].map((t) => a.gainAt(g, t))).toEqual([1, 0, expect.closeTo(0.5, 9), 1]);
    late.gain.setValueAtTime(0, 0);
    a.advance(0.01);
    late.gain.linearRampToValueAtTime(1, 0.1);
    expect([a.gainAt(late, 0.005), a.gainAt(late, 0.01)]).toEqual([0, 1]);
  });

  test('an echo takes the context\'s rate alone, and is scaled by what normalize was before it', () => {
    const c = createFalseAudio().context, v = c.createConvolver();
    expect(() => { v.buffer = c.createBuffer(2, 10, 24000); }).toThrow();
    v.normalize = false;
    v.buffer = c.createBuffer(2, 10, 48000);
    v.normalize = true;
    expect((v as unknown as FalseConvolver).normalized).toBe(false);
  });
});
