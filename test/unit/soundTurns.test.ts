import { describe, expect, test } from 'vitest';
import { UNITS, type UnitId } from '../../src/audio/keys';
import { createTurns, TURNS, type AmbienceTurns } from '../../src/audio/model/turns';
import { createRand } from '../../src/audio/rand';
import type { Rand, Scene } from '../../src/audio/types';

const SEED = 24;
/** The user's ruling for the movers (Task 24i): no step of gain of this in 10 ms. */
const STEP = 0.0183;
const FADE_OUT_S = 8;
const FADE_IN_S = 5;

type Weights = Partial<Record<UnitId, number>>;
type State = 'sound' | 'out' | 'silence' | 'in';
const STATES: readonly State[] = ['sound', 'out', 'silence', 'in'];
const MEADOW: Weights = { meadow: 1 };
const DESERT: Weights = { desert: 1 };

/** `createRand`, with every draw of a range noted. */
function notedRand(seed: number): { rand: Rand; draws: [number, number, number][] } {
  const rand = createRand(seed);
  const draws: [number, number, number][] = [];
  const range = rand.range;
  return { rand: Object.assign(rand, { range: (a: number, b: number): number => {
    const v = range(a, b);
    draws.push([a, b, v]);
    return v;
  } }), draws };
}

/** The turns over a scene that is filled afresh before each step, as the director does. */
function stage(often: AmbienceTurns, place: Weights = MEADOW, fps = 60) {
  const { rand, draws } = notedRand(SEED);
  const turns = createTurns(rand, often);
  const scene: Scene = { weight: new Float32Array(UNITS.length), wanted: new Uint8Array(UNITS.length), warmNight: 0, tunnel: 0, cave: 0 };
  const base = new Float32Array(UNITS.length);
  const self = {
    draws, scene, base,
    set: (o: AmbienceTurns): void => turns.set(o),
    /** Where the player is from now on. */
    be(w: Weights): void {
      base.fill(0);
      for (const [u, v] of Object.entries(w)) base[UNITS.indexOf(u as UnitId)] = v;
    },
    /** One step; the gain that the heaviest unit got. */
    step(dt = 1 / fps, jumped = false): number {
      scene.weight.set(base);
      scene.wanted.fill(2);
      scene.warmNight = 0.7;
      scene.tunnel = 0.3;
      scene.cave = 0.6;
      turns.step(scene, dt, jumped);
      let at = 0;
      for (let u = 1; u < base.length; u++) if (base[u]! > base[at]!) at = u;
      return base[at] === 0 ? Number.NaN : scene.weight[at]! / base[at]!;
    },
    /** Steps on; the last gain. */
    run(seconds: number): number {
      let g = Number.NaN;
      for (let i = Math.round(seconds * fps); i > 0; i--) g = self.step();
      return g;
    },
    /** On to the next moment that `is` holds for the gain and the one before; the seconds it took. */
    until(is: (g: number, before: number) => boolean, most = 400): number {
      let before = self.step(0);
      for (let n = 1; n <= most * fps; n++) {
        const g = self.step();
        if (is(g, before)) return n / fps;
        before = g;
      }
      throw new Error(`not in ${most} s`);
    },
    /** From the start, or from a silence, into the middle of a state. */
    reach(state: State): void {
      if (state === 'sound') { self.run(10); return; }
      self.until((g) => g < 1);
      if (state === 'out') { self.run(FADE_OUT_S / 2); return; }
      self.until((g) => g === 0);
      self.run(5);
      if (state === 'silence') return;
      self.until((g) => g > 0);
      self.run(FADE_IN_S / 2);
    },
  };
  self.be(place);
  return self;
}

const rises = (g: number, before: number): boolean => g > before;
const falls = (g: number, before: number): boolean => g < before;

describe('the stretches (SP8c1 spec §5.6)', () => {
  const HOURS = 10;
  /** Each stretch of `HOURS` in its order, in steps, the one under way at the end left out; and the largest step of gain. */
  function stretches(often: AmbienceTurns, fps: number) {
    const s = stage(often, MEADOW, fps);
    const list: { kind: State; steps: number }[] = [];
    let kind: State | null = null;
    let steps = 0;
    let before = often === 'never' ? 0 : 1;
    let most = 0;
    for (let i = HOURS * 3600 * fps; i > 0; i--) {
      const g = s.step();
      most = Math.max(most, Math.abs(g - before));
      const now: State = g === 1 ? 'sound' : g === 0 ? 'silence' : g > before ? 'in' : 'out';
      if (now !== kind) {
        if (kind !== null) list.push({ kind, steps });
        kind = now;
        steps = 0;
      }
      steps++;
      before = g;
    }
    return { list, most, last: kind, draws: s.draws };
  }

  test('the four settings\' figures', () => {
    expect(TURNS).toEqual({ frequent: { on: [60, 90], off: [15, 30] }, standard: { on: [30, 60], off: [60, 90] } });
  });

  test.each((['frequent', 'standard'] as const).flatMap((o) => [60, 30].map((fps) => [o, fps] as const)))(
    '10 h of %s at %i frames a second: it opens sounding, each stretch is in its range and drawn anew, the fades are 8 and 5 s', (often, fps) => {
      const { list, most, draws } = stretches(often, fps);
      expect(list.length).toBeGreaterThan(400);
      expect(list.map((x) => x.kind)).toEqual(list.map((_x, i) => STATES[i % 4]));
      // A stretch ends on a frame; its two ends are shared with the fades.
      const ofKind = (k: State): number[] => list.filter((x) => x.kind === k).map((x) => x.steps / fps);
      const slack = 2 / fps + 1e-6;
      for (const [kind, [least, longest]] of [['sound', TURNS[often].on], ['silence', TURNS[often].off]] as const) {
        const all = ofKind(kind);
        expect(Math.min(...all)).toBeGreaterThan(least - slack);
        expect(Math.max(...all)).toBeLessThan(longest + slack);
        // Evenly: the whole range is used, and its middle is the mean.
        expect(Math.min(...all)).toBeLessThan(least + 0.1 * (longest - least));
        expect(Math.max(...all)).toBeGreaterThan(longest - 0.1 * (longest - least));
        expect(Math.abs(all.reduce((a, b) => a + b, 0) / all.length - (least + longest) / 2)).toBeLessThan(0.1 * (longest - least));
      }
      for (const v of ofKind('out')) expect(Math.abs(v - FADE_OUT_S)).toBeLessThan(slack);
      for (const v of ofKind('in')) expect(Math.abs(v - FADE_IN_S)).toBeLessThan(slack);
      expect(most).toBeLessThan(STEP);
      // One draw a stretch, each of its own range: no two neighbours are alike.
      const drawn = draws.slice(0, list.filter((x) => x.kind === 'sound' || x.kind === 'silence').length);
      drawn.forEach(([a, b], i) => expect([a, b]).toEqual(i % 2 === 0 ? TURNS[often].on : TURNS[often].off));
      for (let i = 2; i < drawn.length; i++) expect(drawn[i]![2]).not.toBe(drawn[i - 2]![2]);
    });

  test.each([['always', 'sound'], ['never', 'silence']] as const)('10 h of %s: one stretch of %s and no draw', (often, kind) => {
    for (const fps of [60, 30]) {
      const { list, most, last, draws } = stretches(often, fps);
      expect([list, most, last, draws]).toEqual([[], 0, kind, []]);
    }
  });

  test('no step of gain of 0.0183 in 10 ms, read each 10 ms, also where a fade turns back', () => {
    const s = stage('frequent', MEADOW, 100);
    let before = 1;
    let most = 0;
    for (let i = 0; i < 100 * 3600; i++) {
      // Entering another place each 7 s, so that most fades out turn.
      if (i % 700 === 0) s.be(i % 1400 === 0 ? MEADOW : DESERT);
      const g = s.step();
      most = Math.max(most, Math.abs(g - before));
      before = g;
    }
    expect(most).toBeGreaterThan(0);
    expect(most).toBeLessThan(STEP);
  });

  test('both fades are flat at both ends: half a second from an end the gain is still near it', () => {
    const s = stage('frequent');
    for (const [starts, length, from, near] of [[falls, FADE_OUT_S, 1, 0.02], [rises, FADE_IN_S, 0, 0.04]] as const) {
      s.until(starts); // the fade's first frame
      // A straight line is 0.0625 and 0.1 away.
      expect(Math.abs(s.run(0.5 - 1 / 60) - from)).toBeLessThan(near);
      expect(Math.abs(s.run(length - 1) - (1 - from))).toBeLessThan(near);
      s.run(1);
    }
  });

  test('the same seed gives the same turns, another seed others', () => {
    const of = (seed: number): number[] => {
      const { rand, draws } = notedRand(seed);
      const turns = createTurns(rand, 'standard');
      const scene: Scene = { weight: new Float32Array(UNITS.length), wanted: new Uint8Array(UNITS.length), warmNight: 0, tunnel: 0, cave: 0 };
      const changes: number[] = [];
      let before = 1;
      for (let i = 0; i < 30 * 3600; i++) {
        scene.weight.fill(0);
        scene.weight[0] = 1;
        turns.step(scene, 1 / 30, false);
        const g = scene.weight[0]!;
        if ((g === 1 || g === 0) !== (before === 1 || before === 0)) changes.push(i);
        before = g;
      }
      expect(draws.length).toBeGreaterThan(20);
      return changes;
    };
    expect(of(1)).toEqual(of(1));
    expect(of(1)).not.toEqual(of(2));
  });
});

describe('the place entered is heard (SP8c1 spec §5.6)', () => {
  test('in a silence, another place for 1.9 s changes nothing; for 2.1 s it starts a whole new stretch, with its fade in', () => {
    const s = stage('standard');
    s.reach('silence');
    s.be(DESERT);
    expect(s.run(1.9)).toBe(0);
    s.be(MEADOW);
    expect(s.run(5)).toBe(0);
    s.be(DESERT);
    expect(s.run(2.1)).toBeGreaterThan(0);
    const draws = s.draws.length;
    expect(Math.abs(s.until((g) => g === 1) - (FADE_IN_S - 0.1))).toBeLessThan(0.1);
    const sounds = s.until(falls);
    expect(s.draws.length).toBe(draws + 1);
    expect(s.draws.at(-1)!.slice(0, 2)).toEqual(TURNS.standard.on);
    expect(Math.abs(sounds - s.draws.at(-1)![2])).toBeLessThan(0.1);
  });

  test('in a fade out it comes back from where the gain is', () => {
    const s = stage('frequent');
    s.until(falls);
    s.be(DESERT);
    const low = s.run(1.9);
    expect(low).toBeGreaterThan(0.7);
    expect(low).toBeLessThan(1);
    s.until(rises, 0.3);
    const turned = s.step();
    expect(Math.abs(turned - low)).toBeLessThan(0.1);
    expect(s.until((g) => g === 1)).toBeLessThan(FADE_IN_S / 2);
    // A whole stretch follows.
    expect(s.until(falls)).toBeGreaterThan(TURNS.frequent.on[0] - 0.1);
  });

  test('in a stretch of sound and in a fade in it changes nothing', () => {
    const plain = stage('standard');
    const moved = stage('standard');
    // Inside the shortest stretch there is.
    for (let i = 0; i < 60 * (TURNS.standard.on[0] - 5); i++) {
      if (i % 300 === 0) moved.be(i % 600 === 0 ? MEADOW : DESERT);
      moved.step();
      plain.step();
    }
    moved.be(MEADOW);
    expect(moved.until(falls)).toBe(plain.until(falls));
    for (const s of [moved, plain]) {
      s.until((g) => g === 0);
      s.until(rises);
    }
    moved.be(DESERT);
    expect(moved.until((g) => g === 1)).toBe(plain.until((g) => g === 1));
    expect(moved.draws).toEqual(plain.draws);
  });

  test('a place entered during the sound and left only after is not another one in the silence', () => {
    const s = stage('standard');
    s.run(10);
    s.be(DESERT);
    s.until((g) => g === 0);
    expect(s.run(TURNS.standard.off[0] / 2)).toBe(0);
    s.be(MEADOW);
    expect(s.run(2.1)).toBeGreaterThan(0);
  });

  test('to and fro over a border, each side under 2 s: the silence holds; three places in turn, too', () => {
    const s = stage('standard');
    s.reach('silence');
    for (let i = 0; i < 20; i++) {
      s.be(i % 2 === 0 ? DESERT : MEADOW);
      expect(s.run(1.5)).toBe(0);
    }
    for (let i = 0; i < 20; i++) {
      s.be([DESERT, { snow: 1 }, { jungle: 1 }][i % 3]!);
      expect(s.run(1.5)).toBe(0);
    }
  });

  test('the strongest is the place: a weaker one beside it is none, nor the river, however strong', () => {
    const s = stage('standard', { meadow: 0.8, desert: 0.6 });
    s.reach('silence');
    s.be({ meadow: 0.75, desert: 0.66 });
    expect(s.run(5)).toBe(0);
    s.be({ meadow: 0.5, river: 1 });
    expect(s.run(5)).toBe(0);
    s.be({ river: 1 });
    expect(s.run(5)).toBe(0);
    s.be({ meadow: 0.6, desert: 0.8 });
    expect(s.run(2.1)).toBeGreaterThan(0);
  });

  test('the forest and its night are one place, with the strength of both', () => {
    const s = stage('standard', { forest: 1 });
    s.reach('silence');
    s.be({ 'forest-night': 1 });
    expect(s.run(5)).toBe(0);
    // A border at dusk: 0.6 of the power is the wood's, in two halves.
    s.be({ forest: Math.sqrt(0.3), 'forest-night': Math.sqrt(0.3), meadow: Math.sqrt(0.4) });
    expect(s.run(5)).toBe(0);
    s.be(MEADOW);
    expect(s.run(2.1)).toBeGreaterThan(0);
  });

  test('the high wind is a place', () => {
    const s = stage('standard');
    s.reach('silence');
    s.be({ sky: 0.63 });
    expect(s.run(2.1)).toBeGreaterThan(0);
  });

  test('a jump counts as entering, at once, also to the same place; in a stretch of sound it changes nothing', () => {
    for (const state of ['silence', 'out'] as const) {
      const s = stage('standard');
      s.reach(state);
      const before = s.step(0);
      expect(s.step(1 / 60, true), state).toBeGreaterThan(before);
      s.until((g) => g === 1);
      expect(s.until(falls), state).toBeGreaterThan(TURNS.standard.on[0] - 0.1);
    }
    const [plain, jumped] = [stage('standard'), stage('standard')];
    plain.run(20);
    jumped.run(10);
    jumped.step(1 / 60, true);
    jumped.run(10 - 1 / 60);
    expect(jumped.until(falls)).toBe(plain.until(falls));
  });

  test('nothing heard at all is no place: the last one stands', () => {
    const s = stage('standard');
    s.reach('silence');
    s.be({});
    s.run(10);
    s.be(MEADOW);
    expect(s.run(5)).toBe(0);
    s.be({});
    s.run(10);
    s.be(DESERT);
    expect(s.run(1.9)).toBe(0);
    expect(s.run(0.2)).toBeGreaterThan(0);
  });
});

describe('the setting changed (SP8c1 spec §5.6)', () => {
  const TIMED = ['frequent', 'standard'] as const;

  test.each(TIMED.flatMap((o) => STATES.map((s) => [o, s] as const)))('from %s in the state "%s" to always: in, and it stays', (often, state) => {
    const s = stage(often);
    s.reach(state);
    const before = s.step(0);
    s.set('always');
    expect(Math.abs(s.step() - before)).toBeLessThan(STEP);
    expect(s.run(FADE_IN_S + 0.1)).toBe(1);
    const draws = s.draws.length;
    for (let i = 0; i < 400 * 60; i++) if (s.step() !== 1) throw new Error(`not 1 after ${i} steps`);
    expect(s.draws.length).toBe(draws);
  });

  test.each(TIMED.flatMap((o) => STATES.map((s) => [o, s] as const)))('from %s in the state "%s" to never: out, and it stays, whatever is entered', (often, state) => {
    const s = stage(often);
    s.reach(state);
    const before = s.step(0);
    s.set('never');
    const first = s.step();
    expect(first).toBeLessThanOrEqual(before);
    expect(Math.abs(first - before)).toBeLessThan(STEP);
    expect(s.run(FADE_OUT_S + 0.1)).toBe(0);
    for (let i = 0; i < 400 * 60; i++) {
      if (i % 600 === 0) s.be(i % 1200 === 0 ? DESERT : MEADOW);
      if (s.step(1 / 60, i % 1000 === 0) !== 0) throw new Error(`not 0 after ${i} steps`);
    }
  });

  test.each(TIMED)('from never to %s, silent or still fading: a new stretch of sound from where the gain is', (often) => {
    for (const faded of [4, 30]) {
      const s = stage('always');
      s.run(1);
      s.set('never');
      const before = s.run(faded);
      s.set(often);
      const first = s.step();
      expect(first).toBeGreaterThan(before);
      expect(first - before).toBeLessThan(STEP);
      s.until((g) => g === 1);
      const sounds = s.until(falls);
      expect(sounds).toBeGreaterThan(TURNS[often].on[0] - 0.1);
      expect(sounds).toBeLessThan(TURNS[often].on[1] + 0.1);
    }
  });

  test.each(TIMED)('from always to %s: a stretch of its own from then on', (often) => {
    const s = stage('always');
    s.run(300);
    s.set(often);
    const sounds = s.until(falls);
    expect(Math.abs(sounds - s.draws[0]![2])).toBeLessThan(0.1);
    expect(s.draws[0]!.slice(0, 2)).toEqual(TURNS[often].on);
  });

  test('always and never from the start, and one to the other', () => {
    const s = stage('never');
    expect(s.step()).toBe(0);
    s.set('always');
    expect(s.step()).toBeGreaterThan(0);
    expect(s.run(FADE_IN_S + 0.1)).toBe(1);
    s.set('never');
    expect(s.step()).toBeLessThan(1);
    expect(s.run(FADE_OUT_S + 0.1)).toBe(0);
  });

  test('between frequent and standard, what is left of a stretch is cut to the new one\'s longest, and never made longer', () => {
    /** What is left of a stretch of `from`, `after` seconds in, without and with a change to `to`. */
    const left = (from: 'frequent' | 'standard', to: 'frequent' | 'standard', state: 'sound' | 'silence', after: number): [number, number] => {
      const [plain, changed] = [stage(from), stage(from)];
      for (const s of [plain, changed]) {
        s.reach(state);
        s.run(after);
      }
      changed.set(to);
      const end = state === 'sound' ? falls : rises;
      return [plain.until(end), changed.until(end)];
    };
    const [sound, soundCut] = left('frequent', 'standard', 'sound', 0);
    expect(Math.abs(soundCut - Math.min(sound, TURNS.standard.on[1]))).toBeLessThan(0.1);
    const [silence, silenceCut] = left('standard', 'frequent', 'silence', 0);
    expect(silence).toBeGreaterThan(TURNS.frequent.off[1]);
    expect(Math.abs(silenceCut - TURNS.frequent.off[1])).toBeLessThan(0.1);
    for (const [from, to, state] of [['standard', 'frequent', 'sound'], ['frequent', 'standard', 'silence']] as const) {
      const [was, is] = left(from, to, state, 5);
      expect([from, is]).toEqual([from, was]);
    }
  });

  test('between frequent and standard a fade goes on, and the next stretch is the new one\'s', () => {
    for (const [from, to] of [TIMED, [...TIMED].reverse()] as [AmbienceTurns, 'frequent' | 'standard'][]) {
      for (const [state, end, next] of [['out', 0, 'off'], ['in', 1, 'on']] as const) {
        const [plain, changed] = [stage(from), stage(from)];
        for (const s of [plain, changed]) s.reach(state);
        changed.set(to);
        expect(changed.until((g) => g === end)).toBe(plain.until((g) => g === end));
        changed.step(); // a gain within a rounding of 1 may come a step before the stretch
        expect(changed.draws.at(-1)!.slice(0, 2)).toEqual(TURNS[to][next]);
      }
    }
  });

  test('the same setting again changes nothing', () => {
    const [plain, again] = [stage('standard'), stage('standard')];
    for (const s of [plain, again]) s.run(20);
    again.set('standard');
    expect(again.until(falls)).toBe(plain.until(falls));
    expect(again.draws).toEqual(plain.draws);
  });
});

describe('what it leaves alone (SP8c1 spec §5.6)', () => {
  test('the sends and warmNight in every state, and wanted: what is silent stays made', () => {
    for (const state of STATES) {
      const s = stage('frequent');
      s.reach(state);
      expect([state, s.scene.warmNight, s.scene.tunnel, s.scene.cave]).toEqual([state, 0.7, 0.3, 0.6]);
      expect([...s.scene.wanted]).toEqual(UNITS.map(() => 2));
    }
  });

  test('with never, nothing is wanted once it is silent; the sends stay; and it is wanted again on the way back', () => {
    const s = stage('always');
    s.run(1);
    s.set('never');
    s.run(FADE_OUT_S / 2);
    expect([...s.scene.wanted]).toEqual(UNITS.map(() => 2));
    s.run(FADE_OUT_S);
    expect([...s.scene.wanted]).toEqual(UNITS.map(() => 0));
    expect([s.scene.warmNight, s.scene.tunnel, s.scene.cave]).toEqual([0.7, 0.3, 0.6]);
    s.set('standard');
    s.step();
    expect([...s.scene.wanted]).toEqual(UNITS.map(() => 2));
  });

  test('every unit gets the same gain, the river and the high wind too; at gain 1 the weights are as given', () => {
    const s = stage('frequent', { meadow: 0.5, river: 0.9, coast: 0.25, sky: 0.63 });
    s.run(1);
    expect([...s.scene.weight]).toEqual([...s.base]);
    s.until(falls);
    const g = s.run(3);
    expect(g).toBeGreaterThan(0.1);
    expect(g).toBeLessThan(0.99);
    s.scene.weight.forEach((w, u) => expect(w).toBeCloseTo(s.base[u]! * g, 6));
  });

  test('a dt of 0, NaN or less stands still, and a NaN weight is no place and not heard in a silence', () => {
    for (const state of STATES) {
      const [plain, odd] = [stage('standard'), stage('standard')];
      for (const s of [plain, odd]) s.reach(state);
      const before = plain.step(0);
      for (const dt of [0, Number.NaN, -1, 0, Number.NEGATIVE_INFINITY]) expect([state, dt, odd.step(dt)]).toEqual([state, dt, before]);
      const end = state === 'sound' || state === 'in' ? falls : rises;
      expect(odd.until(end)).toBe(plain.until(end));
    }
    const s = stage('standard');
    s.reach('silence');
    s.be({ meadow: 1, desert: Number.NaN, forest: Number.NaN });
    for (let i = 0; i < 300; i++) s.step();
    expect([...s.scene.weight]).toEqual(UNITS.map(() => 0));
    s.be(DESERT);
    expect(s.run(2.1)).toBeGreaterThan(0);
  });
});
