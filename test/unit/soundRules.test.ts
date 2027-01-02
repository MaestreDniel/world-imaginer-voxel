/** When the ambience's pieces and loose sounds come, and how its beds move (SP8c1 spec §5.3). */
import { describe, expect, test } from 'vitest';
import { createMoments, type Shot } from '../../src/audio/model/moments';
import { createMover, SKY_DB, type Mover } from '../../src/audio/model/movement';
import { CROSS_S, nextPiece, type Piece } from '../../src/audio/model/pieces';
import { createRand } from '../../src/audio/rand';
import type { BedSpec, LooseSpec, Movement, PlaceSpec, Rand, Span } from '../../src/audio/types';

const TEN_HOURS = 36_000;
const factor = (d: number): number => 10 ** (d / 20);
const inDb = (gain: number): number => 20 * Math.log10(gain);

describe('pieces', () => {
  const LAP = 4.7;

  test('10,000 of them: 5 to 9 s from anywhere in the lap, each where the last one ends', () => {
    const r = createRand(1);
    let last: Piece | null = null;
    let end = 3;
    const from: number[] = [];
    const len: number[] = [];
    for (let i = 0; i < 10_000; i++) {
      const p: Piece = nextPiece(r, LAP, last, i === 0 ? 3 : end - 0.3);
      if (p.at !== end) throw new Error(`piece ${i} starts at ${p.at}, not ${end}`);
      from.push(p.from);
      len.push(p.len);
      end = p.at + p.len;
      last = p;
    }
    const low = (x: number[]): number => x.reduce((a, b) => Math.min(a, b));
    const high = (x: number[]): number => x.reduce((a, b) => Math.max(a, b));
    expect(low(from)).toBeGreaterThanOrEqual(0);
    expect(low(from)).toBeLessThan(0.01);
    expect(high(from)).toBeLessThan(LAP);
    expect(high(from)).toBeGreaterThan(LAP - 0.01);
    expect(low(len)).toBeGreaterThanOrEqual(5);
    expect(low(len)).toBeLessThan(5.01);
    expect(high(len)).toBeLessThanOrEqual(9);
    expect(high(len)).toBeGreaterThan(8.99);
  });

  test('a late one starts now', () => {
    expect(nextPiece(createRand(1), LAP, { at: 10, from: 0, len: 6 }, 16.5).at).toBe(16.5);
    expect(nextPiece(createRand(1), LAP, { at: 10, from: 0, len: 6 }, 15.5).at).toBe(16);
  });

  test('the cross and the high wind', () => {
    expect([CROSS_S, SKY_DB]).toEqual([1.5, 6]);
  });
});

const bed = (layer: string, movement: Movement, depth: number): BedSpec =>
  ({ layer, rate: 12000, seconds: 5, level: 1, width: 0.9, movement, depth, hop: true });
const moverOf = (beds: readonly BedSpec[], seed = 1): Mover =>
  createMover({ place: 'meadow', beds, loose: [] } satisfies PlaceSpec, createRand(seed));

const LOOPS = [0, 0.5, 1];
const MIXED = [
  bed('calm', { kind: 'still' }, 0),
  bed('sand', { kind: 'drift', hz: [0.03, 0.12], apart: true }, 17),
  bed('insect', { kind: 'drift', hz: [0.025, 0.12], apart: false }, 16),
  bed('hush', { kind: 'drift', hz: [0.05, 0.3], apart: true }, 4.4),
];
const FURNACE = [4.8, 4, 1.2].map((depth, i) => bed(`press${i}`, { kind: 'press', hz: [0.025, 0.1] }, depth));
const WINDS = [...LOOPS.map((at, i) => bed(`wind${i}`, { kind: 'spell', part: 'wind', at }, 0)),
  bed('horn', { kind: 'spell', part: 'horn', at: 0 }, 0)];
const SURF = [...LOOPS.map((at, i) => bed(`surf${i}`, { kind: 'wave', part: 'surf', at }, 0)),
  bed('foam', { kind: 'wave', part: 'foam', at: 0 }, 0), bed('wash', { kind: 'wave', part: 'wash', at: 0 }, 0)];
const HORN = 3;
const FOAM = 3;
const WASH = 4;
/** The three colours of a wind or a surf as one level: they cross with equal power. */
const together = (m: Mover, t: number): number => Math.hypot(m.gain(0, 0, t), m.gain(1, 0, t), m.gain(2, 0, t));

/** The lowest and highest of each of `reads` in ten hours, twice a second. */
function reach(...reads: ((t: number) => number)[]): (readonly [number, number])[] {
  const low = reads.map(() => Infinity);
  const high = reads.map(() => -Infinity);
  for (let t = 0; t < TEN_HOURS; t += 0.5) {
    reads.forEach((read, i) => {
      const g = read(t);
      low[i] = Math.min(low[i]!, g);
      high[i] = Math.max(high[i]!, g);
    });
  }
  return reads.map((_, i) => [low[i]!, high[i]!]);
}

/** The largest change within 10 ms, over 3,000 s: past the last spell and the last wave, where the first comes again. */
function largestStep(read: (t: number) => number, change: (a: number, b: number) => number): number {
  let most = 0;
  let last = read(0);
  for (let i = 1; i <= 300_000; i++) {
    const g = read(i / 100);
    most = Math.max(most, Math.abs(change(last, g)));
    last = g;
  }
  return most;
}
const dbStep = (a: number, b: number): number => inDb(b / a);

describe('movements', () => {
  test('the same moment gives the same gain, in any order', () => {
    for (const beds of [MIXED, FURNACE, WINDS, SURF]) {
      const a = moverOf(beds);
      const b = moverOf(beds);
      const at = Array.from({ length: 500 }, (_, i) => i * 71.3);
      const read = (m: Mover, t: number): number[] => beds.flatMap((_, i) => [m.gain(i, 0, t), m.gain(i, 1, t), m.pitch(i, t)]);
      const forward = at.map((t) => read(a, t));
      expect(at.map((t) => read(a, t))).toEqual(forward);
      expect([...at].reverse().map((t) => read(b, t)).reverse()).toEqual(forward);
    }
  });

  test('a still bed stays at 1, and only the horn has a pitch', () => {
    const m = moverOf(MIXED);
    for (let t = 0; t < 1000; t += 7) expect([m.gain(0, 0, t), m.gain(0, 1, t), m.pitch(1, t)]).toEqual([1, 1, 1]);
    expect(moverOf(WINDS).pitch(0, 12)).toBe(1);
  });

  test('a drift goes from the top to its depth, each side its own or both as one', () => {
    const m = moverOf(MIXED);
    for (const i of [1, 2, 3]) {
      const depth = MIXED[i]!.depth;
      for (const [low, high] of reach((t) => m.gain(i, 0, t), (t) => m.gain(i, 1, t))) {
        expect(low).toBeGreaterThanOrEqual(factor(-depth) - 1e-6);
        expect(high).toBeLessThanOrEqual(1);
        expect(inDb(low)).toBeLessThan(-0.9 * depth);
        expect(inDb(high)).toBeGreaterThan(-0.1 * depth);
      }
      expect(largestStep((t) => m.gain(i, 0, t), dbStep)).toBeLessThanOrEqual(0.1);
    }
    const apart = (i: number) => (t: number): number => Math.abs(m.gain(i, 0, t) - m.gain(i, 1, t));
    const [[, own], [, asOne]] = reach(apart(1), apart(2)) as [readonly [number, number], readonly [number, number]];
    expect(own).toBeGreaterThan(0.3);
    expect(asOne).toBe(0);
  });

  test('a press moves its beds as one, each by its own depth', () => {
    const m = moverOf(FURNACE);
    const share = (i: number, side: 0 | 1, t: number): number => 1 + inDb(m.gain(i, side, t)) / FURNACE[i]!.depth;
    for (let t = 0; t < TEN_HOURS; t += 17) {
      for (const [i, side] of [[0, 1], [1, 0], [1, 1], [2, 0], [2, 1]] as const) expect(share(i, side, t)).toBeCloseTo(share(0, 0, t), 5);
    }
    reach(...FURNACE.map((_, i) => (t: number) => m.gain(i, 0, t))).forEach(([low, high], i) => {
      expect(low).toBeGreaterThanOrEqual(factor(-FURNACE[i]!.depth) - 1e-6);
      expect(high).toBeLessThanOrEqual(1);
      expect(largestStep((t) => m.gain(i, 0, t), dbStep)).toBeLessThanOrEqual(0.1);
    });
  });

  /** The wind's strength and the swell, 0…1, read back from the horn and from the wash. */
  const strength = (m: Mover, t: number): number => ((m.gain(HORN, 0, t) - 0.03) / 0.97) ** (1 / 1.2);
  const swell = (m: Mover, t: number): number => 1 - (m.gain(WASH, 0, t) - 0.15) / 0.85;
  const share = (v: number, at: number): number => Math.cos((Math.min(1, Math.abs(2 * v - 2 * at)) * Math.PI) / 2);

  test('a spell: strong wind, then calm, in three colours and a horn that follow it as one', () => {
    const m = moverOf(WINDS);
    const [all, horn, ...winds] = reach((t) => together(m, t), (t) => m.gain(HORN, 0, t),
      ...LOOPS.map((_, i) => (t: number) => m.gain(i, 0, t)));
    for (const [low, high] of [all!, horn!, winds[2]!]) {
      expect(low).toBeLessThan(0.11);
      expect(high).toBeGreaterThan(0.9);
      expect(high).toBeLessThanOrEqual(1);
    }
    for (const [low] of winds) expect(low).toBeCloseTo(0, 6);
    for (let t = 0; t < 4000; t += 0.7) {
      const g = strength(m, t);
      LOOPS.forEach((at, i) => expect(m.gain(i, 0, t)).toBeCloseTo(share(g, at) * factor(20 * (g - 1)), 5));
      expect(m.pitch(HORN, t)).toBeCloseTo(1.35 ** g, 5);
    }
    // A round lasts 50 s at most, with its storm and its calm in it.
    for (let from = 0; from < TEN_HOURS; from += 50) {
      const g = Array.from({ length: 101 }, (_, i) => strength(m, from + i / 2));
      expect(Math.max(...g)).toBeGreaterThanOrEqual(0.5 - 1e-6);
      expect(Math.min(...g)).toBeLessThanOrEqual(0.26 + 1e-6);
    }
  });

  /** A slow curve of the spell, 0…1, read from a drift that is given the same draws: `name` is its fork in the mover. */
  const slowOf = (name: string, hz: Span): ((t: number) => number) => {
    const draws = createRand(1).fork('spell').fork(name);
    const given = { fork: () => ({ fork: () => draws }) } as unknown as Rand;
    const m = createMover({ place: 'meadow', beds: [bed('slow', { kind: 'drift', hz, apart: false }, 20)], loose: [] }, given);
    return (t) => 1 + inDb(m.gain(0, 0, t)) / 20;
  };

  test('a spell lies between its calm and its storm, and each lasts 0.8 to 1.25 of its stretch', () => {
    const m = moverOf(WINDS);
    const storm = slowOf('storm', [0.045, 0.55]);
    const rest = slowOf('rest', [0.075, 0.15]);
    /** How long the wind stays on the curve at each visit, in steps of 20 ms. */
    const visits = (on: (g: number, t: number) => boolean): number[] => {
      const found: number[] = [];
      let since = -1;
      for (let i = 0; i < 150_000; i++) {
        const t = i / 50;
        if (on(strength(m, t), t)) since = since < 0 ? t : since;
        else if (since >= 0) {
          if (t - since > 1) found.push(t - since);
          since = -1;
        }
      }
      return found;
    };
    const top = (t: number): number => 0.5 + 0.5 * storm(t) ** 1.1;
    for (let t = 0; t < 4000; t += 0.3) {
      const g = strength(m, t);
      expect(g).toBeLessThan(top(t) + 1e-5);
      expect(g).toBeGreaterThan(0.26 * rest(t) - 1e-5);
    }
    const calms = visits((g, t) => Math.abs(g - 0.26 * rest(t)) < 1e-5);
    const storms = visits((g, t) => Math.abs(g - top(t)) < 1e-5);
    expect(calms.length).toBeGreaterThan(64);
    expect(Math.abs(storms.length - 2 * calms.length)).toBeLessThanOrEqual(2);
    // The calm is 6.7 s long before its factor, the two storms 8 and 5.
    expect(Math.min(...calms)).toBeGreaterThan(0.8 * 6.7 - 0.05);
    expect(Math.min(...calms)).toBeLessThan(0.85 * 6.7);
    expect(Math.max(...calms)).toBeGreaterThan(1.2 * 6.7);
    expect(Math.max(...calms)).toBeLessThan(1.25 * 6.7 + 0.05);
    expect(Math.min(...storms)).toBeGreaterThan(0.8 * 5 - 0.05);
    expect(Math.min(...storms)).toBeLessThan(0.85 * 5);
    expect(Math.max(...storms)).toBeGreaterThan(1.2 * 8);
    expect(Math.max(...storms)).toBeLessThan(1.25 * 8 + 0.05);
  });

  test('a wave: the surf in three colours, the foam just after the crest, the wash between', () => {
    const m = moverOf(SURF);
    const [all, foam, wash, ...surf] = reach((t) => together(m, t), (t) => m.gain(FOAM, 0, t), (t) => m.gain(WASH, 0, t),
      ...LOOPS.map((_, i) => (t: number) => m.gain(i, 0, t)));
    for (const [low, high] of [all!, foam!, wash!, surf[2]!]) {
      expect(low).toBeLessThan(0.16);
      expect(high).toBeGreaterThan(0.9);
      expect(high).toBeLessThanOrEqual(1);
    }
    for (const [low] of surf) expect(low).toBeCloseTo(0, 6);
    for (let t = 0; t < 1000; t += 0.3) {
      const e = swell(m, t);
      LOOPS.forEach((at, i) => expect(m.gain(i, 0, t)).toBeCloseTo(share(e, at) * (0.09 + 0.91 * e), 5));
    }
    /** When `read` is at a top over 0.5, to 10 ms, over the whole lap of waves and its seam. */
    const tops = (read: (t: number) => number): number[] => {
      const found: number[] = [];
      for (let i = 1; i < 200_000; i++) {
        const t = i / 100;
        const g = read(t);
        if (g > 0.5 && g > read(t - 0.01) && g >= read(t + 0.01)) found.push(t);
      }
      return found;
    };
    const crests = tops((t) => swell(m, t));
    const foams = tops((t) => m.gain(FOAM, 0, t));
    expect(crests.length).toBeGreaterThan(256);
    expect(foams).toHaveLength(crests.length);
    crests.forEach((t, i) => {
      expect(Math.abs(foams[i]! - t - 0.6)).toBeLessThan(0.021);
      expect(swell(m, t)).toBeGreaterThan(0.75 ** 1.5 - 0.01);
      if (i > 0) expect(Math.abs(t - crests[i - 1]! - 7.15)).toBeLessThan(0.371);
    });
    // Each wave by itself, its strength read from its crest: no other swells from 2.1 s before that to 4.1 s
    // after, and the last one's foam is gone 1.2 s before.
    const strengths = crests.map((near) => {
      let low = near - 0.02;
      let high = near + 0.02;
      for (let i = 0; i < 60; i++) {
        const a = low + (high - low) / 3;
        const b = high - (high - low) / 3;
        if (swell(m, a) < swell(m, b)) low = a;
        else high = b;
      }
      const s = swell(m, low) ** (1 / 1.5);
      for (let x = -2.1; x < 4.1; x += 0.25) {
        const up = x < 0 ? 1 + x / 2.6 : 1 - x / 4.6;
        expect(swell(m, low + x)).toBeCloseTo((s * up) ** 1.5, 5);
        if (x < -1.19) continue;
        const u = x < -0.5 ? 0 : x < 0.6 ? (x + 0.5) / 1.1 : (5.6 - x) / 5;
        expect(m.gain(FOAM, 0, low + x)).toBeCloseTo(Math.min(1, s * u * u + 0.03), 5);
      }
      return s;
    });
    expect(Math.min(...strengths)).toBeGreaterThan(0.75 - 1e-6);
    expect(Math.min(...strengths)).toBeLessThan(0.76);
    expect(Math.max(...strengths)).toBeGreaterThan(0.99);
  });

  const LED: readonly (readonly [string, readonly BedSpec[], (m: Mover, t: number) => number])[] = [
    ['the winds together', WINDS, together],
    ['horn', WINDS, (m, t) => m.gain(HORN, 0, t)],
    ['the surf together', SURF, together],
    ['foam', SURF, (m, t) => m.gain(FOAM, 0, t)],
    ['wash', SURF, (m, t) => m.gain(WASH, 0, t)],
  ];
  /**
   * The user's ruling of 2027-01-02: a step of gain, for 0.1 dB is a ratio, broken where a bed is near silence and
   * nothing is heard. The steepest line there is, the foam's 2 ÷ 1.1 s at its crest, makes 0.0182 in 10 ms. Each 10 ms
   * of ten hours was read once, with seeds 1 and 2; the largest step of each curve, in gain and, at another moment, in
   * dB with the gain it starts from:
   *   the winds 0.0122 · 0.12 dB at 0.73    the horn 0.0066 · 0.22 dB at 0.04    the surf 0.0052 · 0.12 dB at 0.13
   *   the foam 0.0178 · 0.46 dB at 0.06     the wash 0.0049 · 0.28 dB at 0.16
   * Here, for the seconds it takes: each 10 ms of 3,000 s, with every stretch and wave in them, and two steps a second
   * of the ten hours.
   */
  const STEP = 0.0183;
  const SEEDED = LED.flatMap(([name, beds, read]) => [1, 2].map((seed) => [name, seed, beds, read] as const));
  test.each(SEEDED)('no step of gain of 0.0183 in 10 ms in %s, seed %i', (_name, seed, beds, read) => {
    const m = moverOf(beds, seed);
    expect(largestStep((t) => read(m, t), (a, b) => b - a)).toBeLessThan(STEP);
    const [[, most]] = reach((t) => Math.abs(read(m, t + 0.01) - read(m, t))) as [readonly [number, number]];
    expect(most).toBeLessThan(STEP);
  });
});

const loose = (layer: string, variants: number, perMinute: number, minGap: number, o: Partial<LooseSpec> = {}): LooseSpec =>
  ({ layer, rate: 16000, variants, seconds: 1, perMinute, minGap, level: 1, vary: [-2, 2], pan: 0.6, echo: null, run: null, ...o });
/** The loose sounds of the plan's tables (its Tasks 10 to 15a). */
const LOOSE: Readonly<Record<string, LooseSpec>> = {
  'cave drop': loose('drop', 6, 6, 4),
  'lush-cave drop': loose('drop', 5, 4.5, 4, { vary: [-1, 1] }),
  'dripstone-cave stone': loose('stone', 8, 7.5, 3, { vary: [-1, 1] }),
  'abyss far': loose('far', 4, 5.5, 4, { vary: [-1, 1], pan: 0, stereo: true }),
  'forest creak': loose('creak', 4, 3, 8),
  'forest-night leaf': loose('leaf', 3, 3, 8),
  'snow snow': loose('snow', 3, 1.5, 12),
  'jungle pat': loose('pat', 8, 20, 1.2, { vary: [-9, 0], pan: 0.9,
    run: { count: [2, 4], gap: [0.11, 0.42], fall: [-5, 0], end: { layer: 'puddle', variants: 3, seconds: 1, chance: 0.3, db: -3 } } }),
  'swamp bubble': loose('bubble', 8, 12, 2, { vary: [0, 0], pan: 0.7, run: { count: [1, 4], gap: [0.2, 0.62], fall: [-6, 0] } }),
  'volcano ember': loose('ember', 8, 11.4, 0.6, { vary: [-1.5, 1.5], pan: 0.65, run: { count: [1, 4], gap: [0.12, 0.9], fall: [0, 0] } }),
  'volcano bubble': loose('bubble', 5, 12, 1.5, { vary: [-1, 0.8] }),
};

describe('moments', () => {
  const FROM = 50;
  /** Ten hours of a loose sound's events. */
  function tenHours(l: LooseSpec, seed = 1): (readonly Shot[])[] {
    const m = createMoments(l, createRand(seed), FROM);
    const events: (readonly Shot[])[] = [];
    for (let e = m.next(); e[0]!.at < FROM + TEN_HOURS; e = m.next()) events.push(e);
    return events;
  }

  test.each(Object.entries(LOOSE))('ten hours of %s', (_name, l) => {
    const events = tenHours(l);
    const mean = 60 / l.perMinute;
    const wrong: string[] = [];
    const check = (ok: boolean, what: string, i: number): void => { if (!ok) wrong.push(`${what} at event ${i}`); };
    const within = (v: number, [a, b]: readonly [number, number]): boolean => v >= a - 1e-9 && v <= b + 1e-9;
    const last = new Map<string, number>();
    const counts = new Set<number>();
    let ends = 0;
    let gapBefore = 0;
    let longest = 0;
    let widest = 0;
    events.forEach((shots, i) => {
      const gap = i === 0 ? 0 : shots[0]!.at - events[i - 1]![0]!.at;
      if (i > 0) {
        check(within(gap, [l.minGap, 3 * mean]), 'gap', i);
        check(gapBefore === 0 || Math.abs(gap / gapBefore - 1) >= 0.15 - 1e-9, 'beat', i);
        gapBefore = gap;
        longest = Math.max(longest, gap);
      }
      const own = shots.filter((s) => s.layer === l.layer);
      const end = l.run?.end;
      const tail = shots.filter((s) => s.layer !== l.layer);
      check(within(own.length, l.run?.count ?? [1, 1]), 'count', i);
      counts.add(own.length);
      ends += tail.length;
      check(tail.length === 0 || (tail.length === 1 && tail[0] === shots.at(-1) && tail[0]!.layer === end?.layer), 'end', i);
      const fall = l.run?.fall ?? [0, 0];
      const top = own.map((s) => s.db).reduce((a, b) => Math.max(a, b));
      widest = Math.max(widest, top - own.map((s) => s.db).reduce((a, b) => Math.min(a, b)));
      shots.forEach((s, k) => {
        const variants = s.layer === l.layer ? l.variants : end!.variants;
        check(Number.isInteger(s.variant) && within(s.variant, [0, variants - 1]), 'variant', i);
        check(last.get(s.layer) !== s.variant, 'the same variant twice', i);
        last.set(s.layer, s.variant);
        check(within(s.pitch, [0.94, 1.06]), 'pitch', i);
        check(s.pan === shots[0]!.pan && Math.abs(s.pan) <= l.pan, 'pan', i);
        if (k > 0) check(within(s.at - shots[k - 1]!.at, l.run!.gap), 'gap in the run', i);
        if (s.layer === l.layer) {
          check(within(s.db, [l.vary[0] + fall[0], l.vary[1] + fall[1]]), 'db', i);
          check(top - s.db <= fall[1] - fall[0] + 1e-9, 'fall', i);
        } else check(within(s.db, [l.vary[0] + end!.db, l.vary[1] + end!.db]), 'db of the end', i);
      });
    });
    expect(wrong).toEqual([]);
    const perMinute = events.length / (TEN_HOURS / 60);
    expect(Math.abs(perMinute / l.perMinute - 1)).toBeLessThanOrEqual(0.04);
    expect(longest).toBeGreaterThan(2.9 * mean);
    const fall = l.run?.fall ?? [0, 0];
    expect(widest).toBeGreaterThanOrEqual(0.9 * (fall[1] - fall[0]));
    const firsts = Array.from({ length: 200 }, (_, i) => (createMoments(l, createRand(i), FROM).next()[0]!.at - FROM) / mean);
    expect(Math.min(...firsts)).toBeGreaterThanOrEqual(0);
    expect(Math.min(...firsts)).toBeLessThan(0.05);
    expect(Math.max(...firsts)).toBeGreaterThan(0.95);
    expect(Math.max(...firsts)).toBeLessThan(1);
    if (l.run) expect(counts.size).toBe(l.run.count[1] - l.run.count[0] + 1);
    if (l.run?.end) expect(Math.abs(ends / events.length - l.run.end.chance)).toBeLessThan(0.02);
  });
});
