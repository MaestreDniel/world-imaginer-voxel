/** The places on a false context: beds, loose sounds, their echoes, the high wind (SP8c1 spec §5.3, §7.1, §8.2). */
import { describe, expect, test } from 'vitest';
import { UNITS, type SoundKey, type UnitId } from '../../src/audio/keys';
import { CROSS_S } from '../../src/audio/model/pieces';
import { SKY_DB } from '../../src/audio/model/movement';
import { createRand } from '../../src/audio/rand';
import type { BedSpec, LooseSpec, PlaceTable, Scene } from '../../src/audio/types';
import { ECHO_DB } from '../../src/sound/echoes';
import { createSoundEngine, type SoundEngine } from '../../src/sound/engine';
import { AMBIENCE_DB } from '../../src/sound/volumes';
import {
  createFalseAudio, type FalseFilter, type FalseGain, type FalseNode, type FalsePanner, type FalseSource,
} from '../harness/falseAudio';

const LEAD = 0.02, AHEAD = 0.3, FRAME = 1 / 60, LAP = 4;
const STONE: SoundKey = 'block.stone.step', GRASS: SoundKey = 'block.grass.step';
const toDb = (v: number): number => 20 * Math.log10(v);
const BED: BedSpec = {
  layer: 'bed', rate: 8000, seconds: LAP, level: -6, width: 0.9, movement: { kind: 'drift', hz: [0.03, 0.12], apart: true }, depth: 9, hop: true,
};
const LOOSE: LooseSpec = {
  layer: 'drop', rate: 8000, variants: 4, seconds: 0.5, perMinute: 6, minGap: 4, level: -3, vary: [-2, 2], pan: 0.6, echo: null, run: null,
};
const meadow = (beds: readonly BedSpec[], loose: readonly LooseSpec[] = []): PlaceTable => ({ meadow: { place: 'meadow', beds, loose } });
const turn = async (): Promise<void> => { for (let i = 0; i < 4; i++) await Promise.resolve(); };

function scene(weights: Partial<Record<UnitId, number>>, o: Partial<Scene> = {}): Scene {
  const weight = new Float32Array(UNITS.length);
  for (const [u, w] of Object.entries(weights)) weight[UNITS.indexOf(u as UnitId)] = w;
  return { weight, wanted: new Uint8Array(UNITS.length), warmNight: 1, tunnel: 0, cave: 0, ...o };
}

/** A source of a place, as it was when made: its way is gone once it ends. */
interface Heard { source: FalseSource; way: FalseNode[]; madeAt: number; key: string }

interface Rig {
  engine: SoundEngine;
  audio: ReturnType<typeof createFalseAudio>;
  now(): number;
  /** Sources of places, in the order they were made. */
  heard: Heard[];
  of(layer: string): Heard[];
  live(layer: string): Heard[];
  /** `seconds` of frames, `step` apart. */
  run(seconds: number, s: Scene, step?: number): void;
  /** Frames until `done`. */
  until(s: Scene, done: () => boolean): void;
}

/** Each layer's samples are its own constant, by which a source is known; all of them are loaded, but those in `missing`. */
async function rig(specs: PlaceTable, o: { missing?: readonly string[]; channels?: number; seconds?: number } = {}): Promise<Rig> {
  const audio = createFalseAudio(), c = audio.context, make = c.createBufferSource.bind(c);
  const made: FalseSource[] = [], heard: Heard[] = [], layers: string[] = [];
  c.createBufferSource = () => { const s = make(); made.push(s as unknown as FalseSource); return s; };
  const engine = createSoundEngine({ rand: createRand(5), stored: () => {}, changed: () => {}, context: () => c, specs });
  const load = (key: SoundKey, variant: number, channels: number, seconds: number, value: number): void =>
    engine.load({ key, variant }, { rate: 8000, channels: Array.from({ length: channels }, () => new Float32Array(seconds * 8000).fill(value)) });
  for (const { place, beds, loose } of Object.values(specs)) {
    const all = [
      ...beds.map((b) => ({ layer: b.layer, variants: 1, seconds: o.seconds ?? b.seconds, channels: o.channels ?? (b.stereo ? 2 : 1) })),
      ...loose.flatMap((l) => [l, ...(l.run?.end ? [l.run.end] : [])].map((x) => ({ ...x, channels: l.stereo ? 2 : 1 }))),
    ];
    for (const l of all) {
      layers.push(l.layer);
      if (o.missing?.includes(l.layer)) continue;
      for (let v = 0; v < l.variants; v++) load(`ambient.${place}.${l.layer}`, v, l.channels, l.seconds, layers.length / 64);
    }
  }
  for (const key of [STONE, GRASS]) for (let v = 0; v < 2; v++) load(key, v, 1, 60, 0);
  for (let i = 0; i < 30; i++) engine.frame();
  engine.resume();
  await turn();
  audio.advance(1);
  let seen = made.length;
  const frame = (s: Scene, step: number): void => {
    engine.setScene(s);
    engine.frame();
    for (; seen < made.length; seen++) {
      const source = made[seen]!, value = source.buffer!.getChannelData(0)[0]! * 64;
      if (value === 0) continue; // an effect, or a fade's silence
      const way: FalseNode[] = [source];
      while (way.at(-1)!.outs.length > 0) way.push(way.at(-1)!.outs[0]!);
      heard.push({ source, way, madeAt: c.currentTime, key: layers[Math.round(value) - 1]! });
    }
    audio.advance(step);
  };
  const of = (layer: string): Heard[] => heard.filter((h) => h.key === layer);
  return {
    engine, audio, heard, of,
    now: () => c.currentTime,
    live: (layer) => of(layer).filter((h) => h.source.live),
    run(seconds, s, step = FRAME) { for (let i = Math.round(seconds / step); i > 0; i--) frame(s, step); },
    until(s, done) { for (let i = 0; !done(); i++) { if (i > 60_000) throw new Error('never'); frame(s, FRAME); } },
  };
}

const pan = (h: Heard): number | null => (h.way.find((n) => n.kind === 'panner') as FalsePanner | undefined)?.pan.value ?? null;
/** The gain by which a piece comes and goes, the node after its source; 0 before it starts. */
const cross = (h: Heard, t: number): number => (t < h.source.startsAt ? 0 : (h.way[1] as FalseGain).gain.at(t));
/** The slow movement's: the next one. */
const swing = (h: Heard, t: number): number => (h.way[2] as FalseGain).gain.at(t);
/** Where the ambience's bus is in a way: two before the low-pass is a place's own gain. */
const busAt = (h: Heard): number => h.way.findIndex((n) => n.kind === 'filter') - 1;
/** A loose sound's own, in dB: the node after its source. */
const shotDb = (h: Heard): number => toDb((h.way[1] as FalseGain).gain.at(h.madeAt));
const weight = (h: Heard, t: number): number => (h.way[busAt(h) - 1] as FalseGain).gain.at(t);

describe('beds', () => {
  test('weight 1: two sources, panned to -width and +width, both at pitch 1, at the bed\'s level', async () => {
    const r = await rig(meadow([BED]));
    r.run(1, scene({ meadow: 1 }));
    const two = r.live('bed');
    expect(two.map(pan)).toEqual([-0.9, 0.9]);
    expect(two.map((h) => [h.source.playbackRate.value, h.source.loop])).toEqual([[1, true], [1, true]]);
    expect(two[0]!.source.offset).not.toBe(two[1]!.source.offset);
    for (const h of two) {
      expect([cross(h, h.source.startsAt), cross(h, r.now())]).toEqual([0, 1]);
      expect(toDb(weight(h, r.now() + 1))).toBeCloseTo(-6, 3);
      expect(toDb((h.way[busAt(h)] as FalseGain).gain.value)).toBeCloseTo(AMBIENCE_DB, 6);
    }
    expect(r.engine.counts()).toMatchObject({ voices: 0, beds: 1, sources: 2, played: 0 });
  });

  test('stereo: two sources of both channels, no panner, the second at pitch 0.97', async () => {
    const r = await rig(meadow([{ ...BED, width: 0, stereo: true }]));
    r.run(1, scene({ meadow: 1 }));
    const two = r.live('bed');
    expect(two.map((h) => [pan(h), h.source.playbackRate.value, h.source.buffer!.numberOfChannels])).toEqual([[null, 1, 2], [null, 0.97, 2]]);
  });

  test('the weight moves by setTargetAtTime of 0.1 s, and only when it changed by over 0.1 dB', async () => {
    const r = await rig(meadow([BED]));
    r.run(1, scene({ meadow: 0.5 }));
    const gain = (r.live('bed')[0]!.way[busAt(r.heard[0]!) - 1] as FalseGain).gain, n = gain.events.length;
    expect(gain.events.at(-1)).toMatchObject({ kind: 'target', tau: 0.1 });
    r.run(0.5, scene({ meadow: 0.504 }));
    expect(gain.events).toHaveLength(n);
    r.run(0.5, scene({ meadow: 0.52 }));
    expect(gain.events).toHaveLength(n + 1);
  });

  test('weight 0: silent, and after 1 s no source of that place is left; back before that, it goes on', async () => {
    const r = await rig(meadow([BED], [{ ...LOOSE, perMinute: 60, minGap: 0.5, seconds: 3 }]));
    r.run(5, scene({ meadow: 1 }));
    const before = r.live('bed').map((h) => h.source);
    r.run(0.5, scene({}));
    r.run(2, scene({ meadow: 1 }));
    expect(before.filter((s) => s.live).length).toBeGreaterThan(0);
    expect(r.live('drop').length).toBeGreaterThan(0);
    const bed = r.live('bed')[0]!, t = r.now();
    r.run(1, scene({}));
    expect(weight(bed, t + 0.7)).toBeLessThan(0.001);
    expect([r.live('bed'), r.live('drop'), r.audio.sources()]).toEqual([[], [], 0]);
    expect(r.engine.counts()).toMatchObject({ voices: 0, beds: 0, sources: 0 });
    const n = r.heard.length;
    r.run(5, scene({}));
    expect(r.heard).toHaveLength(n);
    r.run(1, scene({ meadow: 1 }));
    expect(r.live('bed')).toHaveLength(2);
  });

  test('pieces of 5 to 9 s cross with equal power; a source gets its stop only when the next is scheduled', async () => {
    const r = await rig(meadow([BED]));
    r.run(60, scene({ meadow: 1 }));
    for (const side of [-0.9, 0.9]) {
      const mine = r.of('bed').filter((h) => pan(h) === side);
      expect(mine.length).toBeGreaterThan(6);
      expect(mine.at(-1)!.source.stopsAt).toBe(Infinity);
      for (let i = 1; i < mine.length - 1; i++) {
        const a = mine[i - 1]!, b = mine[i]!, at = b.source.startsAt, len = at - a.source.startsAt;
        expect(len).toBeGreaterThanOrEqual(5 - 1e-9);
        expect(len).toBeLessThanOrEqual(9 + 1e-9);
        expect(a.source.stopsAt).toBeCloseTo(at + CROSS_S, 9);
        expect([cross(a, at - 0.01), cross(a, at + CROSS_S), cross(b, at), cross(b, at + CROSS_S)].map((v) => +v.toFixed(9))).toEqual([1, 0, 0, 1]);
        for (let t = 0; t <= CROSS_S; t += 0.05) expect(toDb(Math.hypot(cross(a, at + t), cross(b, at + t)))).toBeCloseTo(0, 1);
        expect(cross(a, at + CROSS_S / 2)).toBeCloseTo(Math.SQRT1_2, 2);
      }
    }
  });

  test('a stall of 2 s over a piece\'s end leaves no hole', async () => {
    const r = await rig(meadow([BED])), s = scene({ meadow: 1 });
    r.run(4.3, s);
    const first = r.live('bed');
    expect(first).toHaveLength(2);
    r.audio.advance(6.7);
    const late = r.now();
    r.run(3, s);
    for (const side of [0, 1]) {
      const [a, b] = r.of('bed').filter((h) => pan(h) === pan(first[side]!));
      expect(b!.source.startsAt).toBeCloseTo(late + LEAD, 9);
      expect(a!.source.stopsAt).toBeCloseTo(late + LEAD + CROSS_S, 9);
      for (let t = 1.5; t < late + 2; t += 0.05) expect(Math.hypot(cross(a!, t), cross(b!, t))).toBeCloseTo(1, 1);
    }
  });

  test('hop false: each of the two loops one lap; a file of two channels is one source, straight to the bus', async () => {
    const one = await rig(meadow([{ ...BED, hop: false }]));
    one.run(60, scene({ meadow: 1 }));
    expect(one.heard.map((h) => [pan(h), h.source.loop, h.source.live])).toEqual([[-0.9, true, true], [0.9, true, true]]);
    expect(Math.abs(one.heard[0]!.source.offset - one.heard[1]!.source.offset)).toBeCloseTo(LAP / 2, 9);
    const file = await rig(meadow([{ ...BED, hop: false, movement: { kind: 'still' } }]), { channels: 2, seconds: 20 });
    file.run(60, scene({ meadow: 1 }));
    expect(file.heard.map((h) => [pan(h), h.source.loop, h.source.offset, h.source.playbackRate.value])).toEqual([[null, true, 0, 1]]);
    expect(file.engine.counts()).toMatchObject({ beds: 1, sources: 1 });
  });

  test('the movement: within the depth, each side its own, without a jump, also after a stall and after a suspend', async () => {
    const r = await rig(meadow([{ ...BED, movement: { kind: 'drift', hz: [0.1, 0.3], apart: true } }])), s = scene({ meadow: 1 });
    r.run(1, s);
    const [left, right] = r.live('bed') as [Heard, Heard];
    r.run(20, s);
    r.audio.advance(2);
    r.run(5, s);
    r.engine.suspend();
    await turn();
    r.run(3, s);
    r.engine.resume();
    await turn();
    r.run(5, s);
    // What was scheduled stays readable, so the whole way is looked at afterwards, each 10 ms.
    const way = (h: Heard): number[] => Array.from({ length: Math.floor((r.now() - 2) * 100) }, (_, i) => toDb(swing(h, 2 + i / 100)));
    const seen = way(left), other = way(right);
    expect(Math.min(...seen)).toBeGreaterThanOrEqual(-9 - 1e-6);
    expect(Math.max(...seen)).toBeLessThanOrEqual(1e-6);
    expect(Math.max(...seen) - Math.min(...seen)).toBeGreaterThan(4);
    // After the stall the 0.5 s line may have all of the depth to make up: 9 dB in 48 steps.
    expect(Math.max(...seen.slice(1).map((v, i) => Math.abs(v - seen[i]!)))).toBeLessThan(0.3);
    expect(other.some((v, i) => Math.abs(v - seen[i]!) > 2)).toBe(true);
  });

  test('a mover\'s ramp ends 0.5 s ahead, one each 0.25 s', async () => {
    const r = await rig(meadow([BED]));
    r.run(5, scene({ meadow: 1 }));
    const n = (): number => (r.live('bed')[0]!.way[2] as FalseGain).gain.events.filter((e) => e.kind === 'ramp').length;
    const before = n();
    r.run(5, scene({ meadow: 1 }));
    expect(n() - before).toBeGreaterThanOrEqual(18);
    expect(n() - before).toBeLessThanOrEqual(20);
    expect((r.live('bed')[0]!.way[2] as FalseGain).gain.events.at(-1)!.time - r.now()).toBeGreaterThan(0.2);
  });

  test('the horn\'s pitch moves with the spell, 1 to 1.35', async () => {
    const r = await rig(meadow([{ ...BED, movement: { kind: 'spell', part: 'horn', at: 0 } }])), pitches: number[] = [];
    for (let i = 0; i < 400; i++) { r.run(0.1, scene({ meadow: 1 })); pitches.push(r.live('bed').at(-1)!.source.playbackRate.value); }
    expect(Math.min(...pitches)).toBeGreaterThanOrEqual(1);
    expect(Math.min(...pitches)).toBeLessThan(1.1);
    expect(Math.max(...pitches)).toBeLessThanOrEqual(1.35 + 1e-6);
    expect(Math.max(...pitches)).toBeGreaterThan(1.2);
  });

  test('warmNight is on the beds with warmNights alone', async () => {
    const r = await rig(meadow([BED, { ...BED, layer: 'cricket', warmNights: true }]));
    r.run(1, scene({ meadow: 0.5 }, { warmNight: 0.5 }));
    expect(toDb(weight(r.live('bed')[0]!, r.now() + 1))).toBeCloseTo(-6 + toDb(0.5), 3);
    expect(toDb(weight(r.live('cricket')[0]!, r.now() + 1))).toBeCloseTo(-6 + toDb(0.25), 3);
    r.run(1, scene({ meadow: 0.5 }, { warmNight: 0 }));
    expect([r.live('bed').length, r.live('cricket').length]).toEqual([2, 0]);
  });

  test('a layer that is not there is left out, and joins when it comes; one unloaded plays on', async () => {
    const r = await rig(meadow([BED, { ...BED, layer: 'late' }], [{ ...LOOSE, layer: 'none', perMinute: 60, minGap: 0.5 }]), { missing: ['late', 'none'] });
    r.run(3, scene({ meadow: 1 }));
    expect([r.live('bed').length, r.heard.length]).toEqual([2, 2]);
    const value = 2 / 64;
    r.engine.load({ key: 'ambient.meadow.late', variant: 0 }, { rate: 8000, channels: [new Float32Array(LAP * 8000).fill(value)] });
    r.run(1, scene({ meadow: 1 }));
    expect(r.live('late')).toHaveLength(2);
    r.engine.unload([{ key: 'ambient.meadow.late', variant: 0 }]);
    r.run(20, scene({ meadow: 1 }));
    expect(r.live('late')).toHaveLength(2);
  });
});

describe('the high wind', () => {
  test('wind0 at SKY_DB, steady, whatever the mountain does beside it', async () => {
    const wind: BedSpec = { ...BED, layer: 'wind0', level: -11, movement: { kind: 'spell', part: 'wind', at: 0 }, depth: 20 };
    const r = await rig({ mountain: { place: 'mountain', beds: [{ ...wind, layer: 'wind1' }, wind], loose: [] } });
    r.run(1, scene({ sky: 1 }));
    const [sky] = r.live('wind0') as [Heard, Heard];
    expect([r.live('wind0').length, r.live('wind1').length]).toEqual([2, 0]);
    expect([toDb(weight(sky, r.now() + 1)), swing(sky, r.now())]).toEqual([expect.closeTo(SKY_DB, 3), 1]);
    r.run(3, scene({ sky: 1, mountain: 0.7 }));
    expect([r.live('wind0').length, r.live('wind1').length, r.engine.counts().beds]).toEqual([4, 2, 3]);
    r.run(2, scene({ sky: 1 }));
    expect([r.live('wind0').length, r.live('wind1').length]).toEqual([2, 0]);
    for (const h of r.live('wind0')) expect([toDb(weight(h, r.now() + 1)), swing(h, r.now())]).toEqual([expect.closeTo(SKY_DB, 3), 1]);
  });
});

describe('loose sounds', () => {
  const DENSE: LooseSpec = { ...LOOSE, perMinute: 60, minGap: 0.5 };

  test('about as many a minute as asked, panned, at their level, varied; they are voices, and not among the played', async () => {
    const r = await rig(meadow([BED], [LOOSE]));
    r.run(1200, scene({ meadow: 1 }), 0.1);
    const drops = r.of('drop');
    expect(drops.length).toBeGreaterThan(105);
    expect(drops.length).toBeLessThan(130);
    expect(Math.max(...drops.map((h) => Math.abs(pan(h)!)))).toBeLessThanOrEqual(0.6);
    expect(new Set(drops.map(pan)).size).toBeGreaterThan(100);
    const levels = drops.map(shotDb);
    expect(Math.max(...levels.map(Math.abs))).toBeLessThanOrEqual(2 + 1e-9);
    expect(Math.max(...levels) - Math.min(...levels)).toBeGreaterThan(2);
    for (const h of drops) {
      expect(h.source.playbackRate.value).toBeGreaterThanOrEqual(0.94);
      expect(h.source.playbackRate.value).toBeLessThanOrEqual(1.06);
    }
    expect(toDb(weight(drops.at(-1)!, r.now() + 1))).toBeCloseTo(-3, 3);
    r.until(scene({ meadow: 1 }), () => r.live('drop').length > 0);
    expect(r.engine.counts()).toMatchObject({ voices: 1, beds: 1, played: 0 });
    expect(r.engine.counts().sources).toBe(r.live('bed').length + 1);
  });

  test('a stereo one is not panned', async () => {
    const r = await rig(meadow([], [{ ...DENSE, stereo: true, pan: 0 }]));
    r.run(5, scene({ meadow: 1 }));
    expect(r.of('drop').length).toBeGreaterThan(1);
    expect(r.of('drop').map(pan).filter((p) => p !== null)).toEqual([]);
  });

  test('starts lie 0.3 s ahead, a bed\'s first 20 ms; a stall of 250 ms moves none', async () => {
    const run = { count: [2, 4], gap: [0.11, 0.42], fall: [-5, 0], end: { layer: 'puddle', variants: 3, seconds: 0.5, chance: 0.5, db: -3 } } as const;
    const specs = meadow([BED], [{ ...DENSE, perMinute: 20, minGap: 1.2, run }]), s = scene({ meadow: 1 });
    const smooth = await rig(specs), stalled = await rig(specs);
    smooth.run(60, s);
    for (let i = 0; i < 100; i++) { stalled.run(0.35, s); stalled.audio.advance(0.25); }
    const starts = (r: Rig): number[] => r.heard.map((h) => h.source.startsAt).filter((t) => t < 60).sort((a, b) => a - b);
    expect(starts(smooth).length).toBeGreaterThan(60);
    expect(starts(stalled)).toHaveLength(starts(smooth).length);
    starts(stalled).forEach((t, i) => expect(t).toBeCloseTo(starts(smooth)[i]!, 6));
    for (const r of [smooth, stalled]) {
      const ahead = r.heard.map((h) => h.source.startsAt - h.madeAt);
      for (const a of ahead.slice(0, 2)) expect(a).toBeCloseTo(LEAD, 9);
      expect(Math.min(...ahead.slice(2))).toBeGreaterThanOrEqual(AHEAD);
      expect(r.of('puddle').length).toBeGreaterThan(3);
      // The run's fall, 5 dB at most, and the end's -3 reach the gain.
      expect(Math.min(...r.of('drop').map(shotDb))).toBeLessThan(-3);
      expect(Math.max(...r.of('puddle').map(shotDb))).toBeLessThanOrEqual(-3 + 2 + 1e-9);
    }
  });

  test('at 24 a new effect, or a new loose one, takes the oldest loose one', async () => {
    const r = await rig(meadow([], [{ ...DENSE, seconds: 60 }])), s = scene({ meadow: 1 });
    for (let i = 0; i < 20; i++) { expect(r.engine.play({ key: i % 2 ? STONE : GRASS, gainDb: 0, delayS: 0, cutS: 0 })).toBe(true); r.audio.advance(0.03); }
    r.until(s, () => r.live('drop').length === 4);
    const old = r.of('drop').map((h) => h.source);
    expect(r.engine.counts().voices).toBe(24);
    r.until(s, () => r.heard.length > old.length);
    r.audio.advance(0.1);
    expect([r.engine.counts().voices, old[0]!.live, old[1]!.live]).toEqual([24, false, true]);
    expect(r.engine.play({ key: STONE, gainDb: 0, delayS: 0, cutS: 0 })).toBe(true);
    r.audio.advance(0.1);
    expect([r.engine.counts().voices, old[1]!.live]).toEqual([24, false]);
  });

  test('a new loose one does not start if all 24 are effects', async () => {
    const r = await rig(meadow([], [DENSE]));
    for (let i = 0; i < 24; i++) { r.engine.play({ key: i % 2 ? STONE : GRASS, gainDb: 0, delayS: 0, cutS: 0 }); r.audio.advance(0.03); }
    const live = r.audio.sources();
    r.run(10, scene({ meadow: 1 }));
    expect([r.heard.length, live, r.audio.sources(), r.engine.counts().voices]).toEqual([0, 24, 24, 24]);
  });

  test('after quiet and a resume 60 s later: at most one event in the first second, whether the clock stood or not', async () => {
    for (const stands of [true, false]) {
      const r = await rig(meadow([BED], [LOOSE])), s = scene({ meadow: 1 });
      r.run(10, s);
      r.engine.quiet(() => { if (stands) r.engine.suspend(); });
      r.run(0.1, s);
      await turn();
      const n = r.heard.length;
      r.run(60, s);
      expect(r.heard).toHaveLength(n);
      r.engine.resume();
      await turn();
      const t = r.now();
      r.run(1, s);
      const starts = (): number[] => r.of('drop').map((h) => h.source.startsAt).filter((at) => at >= t);
      expect(starts().filter((at) => at < t + 1).length).toBeLessThanOrEqual(1);
      r.run(60, s);
      expect(starts().length).toBeGreaterThan(3);
      starts().slice(1).forEach((at, i) => expect(at - starts()[i]!).toBeGreaterThanOrEqual(LOOSE.minGap - 1e-9));
      expect(r.live('bed').length).toBeGreaterThanOrEqual(2);
    }
  });
});

describe('the echoes of loose sounds', () => {
  /** Where a loose sound's own gain goes besides the bus. */
  async function send(echo: LooseSpec['echo']): Promise<{ r: Rig; drop: Heard; sends: FalseNode[] }> {
    const r = await rig(meadow([BED], [{ ...LOOSE, perMinute: 60, minGap: 0.5, echo }]));
    r.until(scene({ meadow: 0.5 }), () => r.live('drop').length > 0);
    const drop = r.of('drop')[0]!;
    return { r, drop, sends: drop.way[busAt(drop) - 1]!.outs.slice(1) };
  }

  test('air: at its dB to the air alone; with the ambience\'s volume, the water\'s 4 dB and the menu\'s 6 on it too', async () => {
    const { r, drop, sends } = await send({ to: 'air', db: -4.5 });
    expect(sends).toHaveLength(1);
    const own = sends[0] as FalseGain, wet = own.outs[0] as FalseGain, air = wet.outs[0]!, bus = drop.way[busAt(drop)] as FalseGain;
    expect(toDb(own.gain.value)).toBeCloseTo(-4.5, 6);
    expect([own.outs.length, wet.outs.length, air.kind, air.outs[0]!.kind]).toEqual([1, 1, 'convolver', 'filter']);
    const level = (): number => { r.audio.advance(2); expect(wet.gain.value).toBe(bus.gain.value); return toDb(wet.gain.value); };
    expect(level()).toBeCloseTo(AMBIENCE_DB, 6);
    r.engine.setUnder(true);
    expect(level()).toBeCloseTo(AMBIENCE_DB - 4, 6);
    r.engine.setMenu(true);
    expect(level()).toBeCloseTo(AMBIENCE_DB - 10, 6);
    r.engine.setVolumes({ master: 100, effects: 100, ambience: 0 });
    expect(wet.gain.at(r.now() + 2)).toBeLessThan(1e-9);
  });

  test('place: through the high-pass to tunnel and cave, as blocks', async () => {
    const { r, drop, sends } = await send({ to: 'place', db: -2 });
    expect(sends).toHaveLength(1);
    const wet = sends[0]!.outs[0] as FalseGain, high = wet.outs[0] as FalseFilter, bus = drop.way[busAt(drop)] as FalseGain;
    expect(toDb((sends[0] as FalseGain).gain.value)).toBeCloseTo(-2, 6);
    expect([high.type, high.outs.map((n) => n.outs[0]!.kind)]).toEqual(['highpass', ['convolver', 'convolver']]);
    r.run(1, scene({ meadow: 0.5 }, { cave: 1 }));
    const [tunnel, cave] = high.outs as FalseGain[];
    expect(tunnel!.gain.value).toBe(0);
    expect(toDb(cave!.gain.value)).toBeCloseTo(ECHO_DB.cave, 6);
    r.engine.setUnder(true);
    r.engine.setVolumes({ master: 100, effects: 100, ambience: 30 });
    r.audio.advance(2);
    expect(toDb(wet.gain.value)).toBeLessThan(AMBIENCE_DB - 4);
    expect(wet.gain.value).toBe(bus.gain.value);
  });

  test('null, and a bed: nowhere but the bus', async () => {
    const { r, sends } = await send(null), bed = r.live('bed')[0]!;
    expect([sends, bed.way[busAt(bed) - 1]!.outs.length]).toEqual([[], 1]);
  });
});

describe('no leak', () => {
  test('10,000 frames at a steady weight: the counts stay level', async () => {
    const r = await rig(meadow([BED], [LOOSE])), s = scene({ meadow: 1 });
    let most = 0;
    for (let i = 0; i < 100; i++) {
      r.run(100 * FRAME, s);
      const c = r.engine.counts();
      most = Math.max(most, c.sources);
      expect([c.beds, c.sources, c.contexts]).toEqual([1, r.audio.sources(), 1]);
    }
    expect(most).toBeLessThanOrEqual(5);
    for (const h of r.heard.filter((x) => !x.source.live)) expect([h.source.outs, h.way[1]!.outs]).toEqual([[], []]);
    const over = r.of('drop').filter((x) => !x.source.live);
    expect(over.length).toBeGreaterThan(5);
    for (const h of over) expect(h.way.slice(0, busAt(h) - 1).map((n) => [n.kind, n.outs.length])).toEqual([['source', 0], ['gain', 0], ['gain', 0], ['panner', 0]]);
  });

  test('a place that has gone to rest leaves no node on the bus or on the echo', async () => {
    const r = await rig(meadow([BED], [{ ...LOOSE, perMinute: 60, minGap: 0.5, echo: { to: 'place', db: 0 } }]));
    for (let i = 0; i < 3; i++) {
      const n = r.of('drop').length;
      r.until(scene({ meadow: 1 }), () => r.of('drop').length > n && r.live('bed').length > 0);
      const drop = r.of('drop').at(-1)!, own = drop.way[busAt(drop) - 1]!.outs[1]!;
      expect(own.outs).toHaveLength(1);
      r.run(1, scene({}));
      expect(own.outs).toEqual([]);
      for (const h of r.heard) for (const node of h.way.slice(0, busAt(h))) expect(node.outs).toEqual([]);
    }
  });

  test('stop in the middle of a cross: 0, and later calls make nothing', async () => {
    const r = await rig(meadow([BED], [LOOSE])), s = scene({ meadow: 1 });
    r.until(s, () => r.live('bed').some((h) => h.source.stopsAt < r.now() + 1));
    expect(r.live('bed').length).toBeGreaterThan(2);
    r.engine.stop();
    expect(r.engine.counts()).toEqual({ voices: 0, beds: 0, sources: 0, contexts: 0, workers: 0, played: 0 });
    expect(r.heard.filter((h) => h.source.live)).toEqual([]);
    const n = r.heard.length;
    r.run(2, s);
    expect(r.heard).toHaveLength(n);
  });
});
