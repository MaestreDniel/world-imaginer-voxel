/** The sound in the world: what is made and when, the edits, the steps, the places (SP8c1 spec §4.4, §5, §7). */
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { PLACES, UNITS } from '../../src/audio/keys';
import { createFeetTracker, type FeetInput } from '../../src/audio/model/feet';
import { TURNS, type AmbienceTurns } from '../../src/audio/model/turns';
import { unitRefs } from '../../src/audio/model/stock';
import { createRand } from '../../src/audio/rand';
import type { PlaceTable, SoundRef } from '../../src/audio/types';
import { SEA_LEVEL } from '../../src/core/constants';
import { biomeId, SURFACE_BIOMES, type SurfaceBiome } from '../../src/gen/biomes/registry';
import { createWalkState, EYE } from '../../src/player/walk';
import type { SoundEngine } from '../../src/sound/engine';
import { createWorldSound, movementHeld, SOUND_NOTICE, type SoundFrame, type WorldSound } from '../../src/ui/world/worldSound';
import type { EditOutcome, EditPath } from '../../src/ui/world/editPath';
import type { FrameReader } from '../../src/ui/world/frameStep';
import type { Edit, MakeSoundMsg, SoundMadeMsg } from '../../src/workers/protocol';
import { FLUID_WATER, WATER_SOURCE } from '../../src/world/blocks/fluid';
import { AIR, STONE } from '../../src/world/blocks/index';
import type { VoxelStore } from '../../src/world/store/store';
import { createFalseAudio, type FalseContext, type FalseSource } from '../harness/falseAudio';
import { installDom } from './fixtures/domShim';

/** The part that throws from now on, '' for none. */
const plant = vi.hoisted(() => ({ at: '', check(part: string): void { if (this.at === part) throw new Error(`planted in ${part}`); } }));
/** Places of 3.4 MB each, so that two of them fit and three do not. */
vi.mock('../../src/audio/places/index', () => {
  const bed = { layer: 'bed', rate: 24000, seconds: 35, level: 1, width: 1, movement: { kind: 'still' }, depth: 0, hop: true };
  const places = Object.fromEntries(['meadow', 'forest', 'desert', 'savanna'].map((place) => [place, {
    place, loose: [], get beds() { plant.check('unitRefs'); return [bed]; },
  }]));
  return { PLACE_SPECS: places as unknown as PlaceTable };
});
vi.mock('../../src/audio/model/director', async (original) => {
  const real = await original<typeof import('../../src/audio/model/director')>();
  return { ...real, createDirector: (...a: Parameters<typeof real.createDirector>) => {
    const d = real.createDirector(...a), step = d.step;
    d.step = (input) => { plant.check('the director'); return step(input); };
    return d;
  } };
});
vi.mock('../../src/audio/model/feet', async (original) => {
  const real = await original<typeof import('../../src/audio/model/feet')>();
  return { ...real, createFeetTracker: () => {
    const t = real.createFeetTracker(), frame = t.frame;
    t.frame = (...a) => { plant.check('the tracker'); return frame(...a); };
    return t;
  } };
});
vi.mock('../../src/audio/model/editSounds', async (original) => {
  const real = await original<typeof import('../../src/audio/model/editSounds')>();
  return { ...real, editSounds: (...a: Parameters<typeof real.editSounds>) => { plant.check('editSounds'); return real.editSounds(...a); } };
});
/** The engines made, so that a test can watch the calls. */
const engines = vi.hoisted((): SoundEngine[] => []);
vi.mock('../../src/sound/engine', async (original) => {
  const real = await original<typeof import('../../src/sound/engine')>();
  return { ...real, createSoundEngine: (o: Parameters<typeof real.createSoundEngine>[0]) => {
    plant.check('createSoundEngine');
    const e = real.createSoundEngine(o), counts = e.counts;
    e.counts = () => { plant.check('counts'); return counts(); };
    engines.push(e);
    return e;
  } };
});

/** The stock's `wish` lists, in the order they came. */
const wishes = vi.hoisted((): (readonly string[])[] => []);
vi.mock('../../src/audio/model/stock', async (original) => {
  const real = await original<typeof import('../../src/audio/model/stock')>();
  return { ...real, createStock: (...a: Parameters<typeof real.createStock>) => {
    const s = real.createStock(...a), wish = s.wish, failed = s.failed;
    s.failed = (ref) => { plant.check('a failed sound'); failed(ref); };
    s.wish = (needed, ahead) => { wishes.push([...needed]); wish(needed, ahead); };
    return s;
  } };
});

const DT = 1 / 60;
const GROUND = 64;
const FULL = { master: 100, effects: 100, ambience: 50 };
const turn = async (): Promise<void> => { for (let i = 0; i < 6; i++) await Promise.resolve(); };
const idOf = (r: { key: string; variant: number }): string => `${r.key}#${r.variant}`;
const ids = (refs: readonly SoundRef[]): string[] => refs.map(idOf);

/** A worker that answers at once, or, `held`, when it is told to. */
class FalseWorker {
  onmessage: ((e: MessageEvent) => void) | null = null;
  onerror: unknown = null;
  onmessageerror: unknown = null;
  held = false;
  ended = false;
  readonly asked: MakeSoundMsg[] = [];
  answered = 0;
  postMessage(m: unknown): void {
    this.asked.push(m as MakeSoundMsg);
    if (!this.held) this.answer();
  }
  answer(): void {
    const m = this.asked[this.answered++]!;
    const echo = m.key.startsWith('echo.');
    const reply: SoundMadeMsg = {
      type: 'soundMade', id: m.id, rate: echo ? 48000 : 24000, ms: 1, print: 'x',
      channels: Array.from({ length: echo ? 2 : 1 }, () => new Float32Array(2400).fill(0.1)),
    };
    this.onmessage?.({ data: reply } as MessageEvent);
  }
  terminate(): void { this.ended = true; }
  get ids(): string[] { return this.asked.map(idOf); }
}

/** Flat stone below y 64, open sky, a biome by x. Reads outside a read section throw. */
function flatWorld(biomeOf: (x: number) => SurfaceBiome) {
  const w = { reading: 0, sections: 0, store: null as unknown as VoxelStore };
  const read = <T>(v: T): T => {
    if (w.reading !== 1) throw new Error('a read outside a read section');
    return v;
  };
  w.store = {
    enterRead: () => { w.reading++; w.sections++; },
    exitRead: () => { w.reading--; },
    blockAt: (_x: number, y: number) => read(y < GROUND ? STONE : AIR),
    fluidAt: () => read(0),
    lightAt: (_x: number, y: number) => read(y < GROUND ? 0 : 0xf0),
    caveAt: () => read(0),
    surfaceBiomeAt: (x: number) => read(biomeId(biomeOf(x))),
    publishedAt: () => read(true),
    heightAt: () => read(GROUND),
  } as unknown as VoxelStore;
  return w;
}

interface Rig {
  readonly sound: WorldSound;
  readonly worker: FalseWorker;
  readonly audio: ReturnType<typeof createFalseAudio>;
  readonly engine: SoundEngine;
  readonly notices: string[];
  readonly f: SoundFrame;
  readonly world: ReturnType<typeof flatWorld>;
  /** What `listen` is given; the store itself at first. */
  read: FrameReader;
  /** `n` frames, as the page's: the listener in the frame's read section, then `frame`, then the clock. */
  run(n: number, each?: (i: number) => void): void;
  /** Revealed, all made and copied, the context running. */
  ready(): Promise<void>;
}

const open: WorldSound[] = [];
/** Its ambience without a pause, but where a test asks for turns. */
function rig(o: { biomeOf?: (x: number) => SurfaceBiome; held?: boolean; muted?: boolean; often?: AmbienceTurns; audio?: Rig['audio']; context?: () => AudioContext; spawn?: () => FalseWorker } = {}): Rig {
  const world = flatWorld(o.biomeOf ?? (() => 'plains')), worker = new FalseWorker(), audio = o.audio ?? createFalseAudio(), notices: string[] = [];
  worker.held = o.held ?? false;
  const walk = createWalkState();
  Object.assign(walk, { x: 0.5, y: GROUND, z: 0.5, onGround: true });
  const sound = createWorldSound({
    store: world.store, biomes: SURFACE_BIOMES, generated: () => 0, settings: { volumes: FULL, muted: o.muted ?? false, ambienceTurns: o.often ?? 'always' },
    host: document.body, notice: (t) => notices.push(t),
    spawn: (o.spawn ?? (() => worker)) as never, context: o.context ?? (() => audio.context), rand: createRand(5),
  });
  open.push(sound);
  const f: SoundFrame = { dtMs: 1000 * DT, t: 0.25, eyeFluid: 0, paused: false, walk, walking: true, moving: false, x: 0.5, y: GROUND + EYE, z: 0.5 };
  const r: Rig = {
    sound, worker, audio, engine: engines.at(-1)!, notices, f, world, read: world.store as FrameReader,
    run(n, each) {
      for (let i = 0; i < n; i++) {
        each?.(i);
        f.x = walk.x;
        f.y = walk.y + EYE;
        f.z = walk.z;
        world.store.enterRead();
        sound.listen(r.read, f);
        world.store.exitRead();
        sound.frame(f);
        audio.advance(DT);
      }
    },
    async ready() {
      await turn();
      sound.revealed();
      r.run(400);
      await turn();
      expect(sound.counts()).toMatchObject({ contexts: 1, workers: 1, played: 0 });
      expect(audio.context.state).toBe('running');
    },
  };
  return r;
}

let win: EventTarget;
beforeEach(() => {
  installDom();
  win = new EventTarget();
  vi.stubGlobal('window', win);
});
afterEach(() => {
  for (const s of open.splice(0)) s.stop();
  plant.at = '';
  engines.length = 0;
  wishes.length = 0;
  vi.unstubAllGlobals();
});

describe('what is made, and when (SP8c1 spec §4.4)', () => {
  test('the three echoes alone until the reveal; then the needed place, the echoes still missing, the blocks with the steps first, and the places ahead; one at a time', () => {
    const r = rig({ held: true, biomeOf: (x) => (x < 40 ? 'plains' : 'desert') });
    expect(r.worker.ids).toEqual(['echo.tunnel#0']);
    r.worker.answer();
    expect(r.worker.ids).toEqual(['echo.tunnel#0', 'echo.cave#0']);
    r.sound.revealed();
    r.run(60);
    expect(r.worker.asked).toHaveLength(2);
    for (let n = 0; r.worker.answered < r.worker.asked.length && n < 300; n++) {
      r.worker.answer();
      r.run(1);
      expect(r.worker.asked.length - r.worker.answered).toBeLessThanOrEqual(1);
    }
    const blocks = ids(unitRefs('blocks'));
    expect(blocks[0]).toMatch(/\.step#0$/);
    expect(r.worker.ids).toEqual(['echo.tunnel#0', 'echo.cave#0', 'ambient.meadow.bed#0', 'echo.air#0', ...blocks, 'ambient.desert.bed#0']);
  });

  test('before the reveal the echoes are asked for and given with no frame, and nothing more', () => {
    const r = rig();
    expect(r.worker.ids).toEqual(ids(unitRefs('echoes')));
    for (const ref of unitRefs('echoes')) expect(r.engine.has(ref)).toBe(true);
  });

  test('what is dropped is unloaded, and never a place that sounds', () => {
    const order: SurfaceBiome[] = ['plains', 'forest', 'desert', 'savanna'];
    const r = rig({ biomeOf: (x) => order[Math.max(0, Math.min(3, Math.floor((x + 200) / 400)))]! });
    let weight: number[] = [];
    const scene = r.engine.setScene.bind(r.engine), unload = r.engine.unload.bind(r.engine);
    vi.spyOn(r.engine, 'setScene').mockImplementation((s) => { weight = [...s.weight]; scene(s); });
    const gone: string[] = [];
    vi.spyOn(r.engine, 'unload').mockImplementation((refs) => {
      for (const ref of refs) {
        const place = ref.key.split('.')[1]!;
        expect(weight[UNITS.indexOf(place as (typeof UNITS)[number])], ref.key).toBe(0);
        gone.push(place);
      }
      unload(refs);
    });
    r.sound.revealed();
    r.run(600);
    // Four biomes one after another, and back: on foot 400 blocks in 20 s, then 10 s in each. Then by jumps, where the
    // place that still sounds is wished for no longer, and the stock must drop another one.
    for (const [way, jumps] of [...[1, 1, 1, -1, -1, -1].map((w) => [w, false] as const), ...[1, 1, 1, -1, -1, -1].map((w) => [w, true] as const)]) {
      if (jumps) {
        r.sound.jumped();
        r.f.walk.x += 400 * way;
      } else r.run(1200, () => { r.f.walk.x += way / 3; });
      r.run(600);
      const here = UNITS.indexOf((['meadow', 'forest', 'desert', 'savanna'] as const)[Math.round(r.f.walk.x / 400)]!);
      expect(weight[here]).toBeCloseTo(1, 2);
    }
    expect(gone.length).toBeGreaterThanOrEqual(3);
    expect(gone.every((p) => (PLACES as readonly string[]).includes(p))).toBe(true);
    expect(r.notices).toEqual([]);
  });
});

describe('what the ambience goes by (SP8c1 spec §5.3, §6)', () => {
  /** The engine's weight of a place, as last set. */
  function weightOf(r: Rig, place: (typeof UNITS)[number]): () => number {
    let w = 0;
    const scene = r.engine.setScene.bind(r.engine);
    vi.spyOn(r.engine, 'setScene').mockImplementation((s) => { w = s.weight[UNITS.indexOf(place)]!; scene(s); });
    return () => w;
  }

  test('water not yet revealed is not heard: the fluid is the frame\'s reader\'s, not the store\'s', () => {
    const r = rig({ biomeOf: () => 'ocean' }), coast = weightOf(r, 'coast');
    r.world.store.fluidAt = (_x, y) => (y < GROUND ? 0 : FLUID_WATER);
    r.read = { ...r.world.store, fluidAt: () => 0 } as FrameReader;
    r.sound.revealed();
    r.run(300);
    expect(coast()).toBe(0);
    r.read = { ...r.world.store, fluidAt: (_x, y) => (y === SEA_LEVEL ? WATER_SOURCE : 0) } as FrameReader;
    r.run(600);
    expect(coast()).toBeGreaterThan(0.5);
  });

  test('a place that is not made has no weight', () => {
    const r = rig({ held: true }), meadow = weightOf(r, 'meadow');
    r.sound.revealed();
    r.run(300);
    expect(meadow()).toBe(0);
    while (r.worker.answered < r.worker.asked.length && !r.worker.ids.slice(0, r.worker.answered).includes('ambient.meadow.bed#0')) r.worker.answer();
    r.run(300);
    expect(meadow()).toBeCloseTo(1, 2);
  });

  test('of the places needed the heaviest is wished for first', () => {
    const r = rig({ biomeOf: (x) => (x < 410 ? 'forest' : 'plains') });
    r.sound.revealed();
    r.run(600);
    expect(wishes.at(-1)!.slice(0, 1)).toEqual(['forest']);
    r.f.walk.x = 400;
    r.run(600);
    expect(wishes.at(-1)!.slice(0, 2)).toEqual(['forest', 'meadow']);
    r.f.walk.x = 420;
    r.run(600);
    expect(wishes.at(-1)!.slice(0, 2)).toEqual(['meadow', 'forest']);
  });
});

const edit: Edit = { x: 3, y: 70, z: 3, value: STONE << 8, expect: 0 } as Edit;
const none = new Int32Array(0), nothing = new Uint32Array(0);
const accepted: EditOutcome = {
  ok: true, prev: Uint32Array.of(0xffffffff), next: Uint32Array.of(STONE << 8), gathered: none, gatheredPrev: nothing, gatheredNext: nothing,
  takenFluid: 0, takenEighths: 0,
};
function path() {
  let resolve!: (o: EditOutcome) => void;
  const p = { waiting: false, on: true, promise: null as Promise<EditOutcome> | null, clicked: 0 as number | undefined };
  const real: EditPath = {
    post: (_e, tClick) => { p.clicked = tClick; return (p.promise = new Promise((done) => { resolve = done; })); },
    pending: () => p.waiting, bulkPending: () => p.waiting, settled: () => Promise.resolve(), disable: () => { p.on = false; },
    get enabled() { return p.on; },
  };
  return Object.assign(p, { path: real, answer: async (o: EditOutcome): Promise<void> => { resolve(o); await turn(); } });
}

describe('the edits (SP8c1 spec §5.1)', () => {
  test('an accepted stone gives one `place`, a refusal none; the promise is the path\'s own; `pending` and `enabled` stay live', async () => {
    const r = rig(), p = path(), wrapped = r.sound.wrap(p.path);
    await r.ready();
    const play = vi.spyOn(r.engine, 'play');
    expect(wrapped.post([edit], 12)).toBe(p.promise);
    expect(p.clicked).toBe(12);
    await p.answer(accepted);
    expect(play.mock.calls.map(([a]) => a.key)).toEqual(['block.stone.place']);
    expect(r.sound.counts().played).toBe(1);
    void wrapped.post([edit]);
    await p.answer({ ok: false, why: 'changed' });
    expect(r.sound.counts().played).toBe(1);
    expect([wrapped.pending(), wrapped.bulkPending(), wrapped.enabled]).toEqual([false, false, true]);
    p.waiting = true;
    expect([wrapped.pending(), wrapped.bulkPending()]).toEqual([true, true]);
    wrapped.disable();
    expect([p.on, wrapped.enabled]).toEqual([false, false]);
  });

  test('an edit while suspended gives none, also after the resume', async () => {
    const r = rig(), p = path(), wrapped = r.sound.wrap(p.path);
    await r.ready();
    r.sound.settings({ volumes: FULL, muted: true, ambienceTurns: 'always' });
    r.run(10);
    await turn();
    expect(r.audio.context.state).toBe('suspended');
    void wrapped.post([edit]);
    await p.answer(accepted);
    r.sound.settings({ volumes: FULL, muted: false, ambienceTurns: 'always' });
    await turn();
    r.run(30);
    expect(r.audio.context.state).toBe('running');
    expect(r.sound.counts().played).toBe(0);
  });

  test('a throw in the sound turns it off with one notice, and the edit goes on', async () => {
    const r = rig(), p = path(), wrapped = r.sound.wrap(p.path);
    await r.ready();
    vi.spyOn(r.engine, 'play').mockImplementation(() => { throw new Error('broken'); });
    const out = wrapped.post([edit]);
    await p.answer(accepted);
    expect(await out).toBe(accepted);
    expect(r.notices).toHaveLength(1);
    expect(r.sound.counts()).toMatchObject({ contexts: 0, workers: 0, sources: 0 });
    void wrapped.post([edit]);
    await p.answer(accepted);
    r.run(3);
    expect(r.notices).toHaveLength(1);
  });
});

describe('steps, water and menus (SP8c1 spec §5.2, §5.5, §7.2)', () => {
  /** 0.1 blocks a frame along x, a key held. */
  const walkOn = (r: Rig) => (): void => { r.f.walk.x += 0.1; r.f.moving = true; };

  test('a walk gives the tracker\'s steps, one `played` each, read in a section of their own', async () => {
    const r = rig();
    await r.ready();
    const play = vi.spyOn(r.engine, 'play');
    const feet = createFeetTracker(), input: FeetInput = { ...r.f.walk, walking: true, moving: false };
    const blockAt = (_x: number, y: number): number => (y < GROUND ? STONE : AIR);
    const wanted: string[] = [];
    let s = 0;
    const tell = (): void => {
      const ask = feet.frame(Object.assign(input, { x: r.f.walk.x, moving: r.f.moving }), blockAt, s += DT);
      if (ask !== null) wanted.push(ask.key);
    };
    tell();
    r.run(120, () => { walkOn(r)(); tell(); });
    expect(wanted).toHaveLength(7);
    expect(play.mock.calls.map(([a]) => a.key)).toEqual(wanted);
    expect(r.sound.counts().played).toBe(7);
    expect(r.world.reading).toBe(0);
  });

  test('water under the feet gives its splash and strokes; a landing not yet settled gives nothing', async () => {
    const r = rig();
    await r.ready();
    // Each key when it is asked for: the tracker fills the same object again.
    const keys: string[] = [], real = r.engine.play.bind(r.engine);
    vi.spyOn(r.engine, 'play').mockImplementation((a) => { keys.push(a.key); return real(a); });
    r.run(2, walkOn(r));
    r.f.walk.medium = 1;
    r.run(40, walkOn(r));
    expect(keys).toEqual(['fluid.water.splash', 'fluid.water.stroke', 'fluid.water.stroke']);
    r.f.walk.medium = 0;
    r.f.walk.snapPending = true;
    keys.length = 0;
    r.run(60, walkOn(r));
    expect(keys).toEqual([]);
  });

  test('each of the walk\'s six keys counts as moving, sprint and the others do not', () => {
    for (const key of ['forward', 'back', 'left', 'right', 'up', 'down'] as const) expect(movementHeld(new Set([key])), key).toBe(true);
    expect([movementHeld(new Set()), movementHeld(new Set(['sprint', 'map']))]).toEqual([false, false]);
  });

  test('no step while paused, flying, or from a jump', async () => {
    const r = rig();
    await r.ready();
    r.f.paused = true;
    r.run(60, walkOn(r));
    r.f.paused = false;
    r.f.walking = false;
    r.run(60, walkOn(r));
    r.f.walking = true;
    r.run(2);
    expect(r.sound.counts().played).toBe(0);
    r.run(14, walkOn(r)); // 1.4 blocks: the next 0.2 would make a step
    r.sound.jumped();
    r.run(1, () => { r.f.walk.x += 1000; });
    r.run(10, walkOn(r));
    expect(r.sound.counts().played).toBe(0);
    r.run(10, walkOn(r));
    expect(r.sound.counts().played).toBe(1);
  });

  test('a jump takes the ambience to the new place in a second and not in the slow change', async () => {
    const r = rig({ biomeOf: (x) => (x < 400 ? 'plains' : 'snowy_plains') });
    await r.ready();
    let snow = 0;
    const scene = r.engine.setScene.bind(r.engine);
    vi.spyOn(r.engine, 'setScene').mockImplementation((s) => { snow = s.weight[UNITS.indexOf('snow')]!; scene(s); });
    r.sound.jumped();
    r.f.walk.x += 1000;
    r.run(33 + 65); // a whole grid, then 1 s
    expect(snow).toBeCloseTo(1, 2);
  });

  test('a fluid at the eye reaches `setUnder`, a menu `setMenu`, and night the woods', async () => {
    const r = rig({ biomeOf: () => 'forest' });
    await r.ready();
    const under = vi.spyOn(r.engine, 'setUnder'), menu = vi.spyOn(r.engine, 'setMenu');
    let night = 0;
    const scene = r.engine.setScene.bind(r.engine);
    vi.spyOn(r.engine, 'setScene').mockImplementation((s) => { night = s.weight[UNITS.indexOf('forest-night')]!; scene(s); });
    r.run(1);
    expect([under.mock.lastCall, menu.mock.lastCall, night]).toEqual([[false], [false], 0]);
    r.f.eyeFluid = FLUID_WATER;
    r.f.paused = true;
    r.run(1);
    expect([under.mock.lastCall, menu.mock.lastCall]).toEqual([[true], [true]]);
    r.f.eyeFluid = 0;
    r.f.paused = false;
    r.f.t = 0.75;
    r.run(600);
    expect(night).toBeCloseTo(1, 2);
  });
});

describe('how often the ambience sounds (SP8c1 spec §5.6)', () => {
  const SECOND = 60, FADES = { out: 8, in: 5 }, REST = 1; // the engine ends a bed 0.8 s after its weight is 0
  /** Runs until the beds sound, or do not, and gives the seconds it took; `limit` is too long. */
  function until(r: Rig, sounds: boolean, limit: number, each?: () => void): number {
    let n = 0;
    for (; n < limit * SECOND && r.sound.counts().beds > 0 !== sounds; n++) r.run(1, each);
    expect(r.sound.counts().beds > 0, `${sounds ? 'sound' : 'silence'} within ${limit} s`).toBe(sounds);
    return n / SECOND;
  }

  test('with `frequent` a stretch of sound, then a silence with no bed and no source, and sound again with nothing made anew; the steps and the echoes go on', async () => {
    const r = rig({ often: 'frequent' }), { on, off } = TURNS.frequent;
    let scene = { most: 0, tunnel: 0, cave: 0 };
    const set = r.engine.setScene.bind(r.engine);
    vi.spyOn(r.engine, 'setScene').mockImplementation((s) => { scene = { most: Math.max(...s.weight), tunnel: s.tunnel, cave: s.cave }; set(s); });
    await r.ready();
    expect(r.sound.counts().beds).toBe(1);
    const sends = [scene.tunnel, scene.cave], asked = r.worker.asked.length, wishesMade = wishes.length;
    const sounded = until(r, false, on[1] + FADES.out + REST);
    expect(sounded).toBeGreaterThan(on[0] - 400 / SECOND);
    expect([r.sound.counts().sources, scene.most, [scene.tunnel, scene.cave]]).toEqual([0, 0, sends]);
    const before = r.sound.counts().played;
    const silent = until(r, true, off[1] + 1, () => { r.f.walk.x += 0.05; r.f.moving = true; });
    expect(silent).toBeGreaterThan(off[0] - 1);
    expect(r.sound.counts().played - before).toBeGreaterThan(silent); // 3 blocks a second, a step each 1.6
    r.run((FADES.in + 1) * SECOND);
    expect(scene.most).toBeCloseTo(1, 2);
    expect([r.worker.asked.length, wishes.length]).toEqual([asked, wishesMade]);
  });

  test('a change is heard at once: `never` fades out and stays, `always` fades in and stays; the same again, or a volume, changes nothing', async () => {
    const r = rig({ often: 'frequent' });
    await r.ready();
    const tell = (often: AmbienceTurns, ambience = 50): void => r.sound.settings({ volumes: { ...FULL, ambience }, muted: false, ambienceTurns: often });
    tell('never');
    expect(until(r, false, FADES.out + REST)).toBeGreaterThan(FADES.out - 1);
    tell('never', 80);
    r.run(200 * SECOND);
    expect(r.sound.counts().beds).toBe(0);
    tell('always');
    until(r, true, 1);
    r.run(200 * SECOND);
    expect(r.sound.counts().beds).toBe(1);
  });

  test('`never` from the start: no place is made; the blocks and the echoes are, and a step sounds', async () => {
    const r = rig({ often: 'never' });
    await r.ready();
    expect(r.worker.ids).toEqual([...ids(unitRefs('echoes')), ...ids(unitRefs('blocks'))]);
    expect(r.sound.counts()).toMatchObject({ beds: 0, sources: 0 });
    r.run(SECOND, () => { r.f.walk.x += 0.1; r.f.moving = true; });
    expect(r.sound.counts().played).toBeGreaterThan(0);
    r.sound.settings({ volumes: FULL, muted: false, ambienceTurns: 'standard' });
    until(r, true, 5);
    expect(r.worker.ids).toContain('ambient.meadow.bed#0');
  });

  test('a teleport in a silence is heard at once, also into the same place', async () => {
    const r = rig({ often: 'standard' }); // plains everywhere: no other place is entered, so the jump alone ends the silence
    await r.ready();
    until(r, false, TURNS.standard.on[1] + FADES.out + REST);
    r.run(SECOND);
    expect(r.sound.counts().beds).toBe(0);
    r.sound.jumped();
    r.f.walk.x += 1000;
    until(r, true, 1);
  });
});

describe('settings, gestures and failures (SP8c1 spec §7.2, §7.4)', () => {
  test('mute and a hidden tab suspend it, and back; equal volumes in a new object change nothing', async () => {
    const r = rig();
    await r.ready();
    const volumes = vi.spyOn(r.engine, 'setVolumes');
    const settle = async (): Promise<void> => { r.run(10); await turn(); };
    r.sound.settings({ volumes: { ...FULL }, muted: true, ambienceTurns: 'always' });
    await settle();
    expect(r.audio.context.state).toBe('suspended');
    r.sound.settings({ volumes: { ...FULL }, muted: false, ambienceTurns: 'always' });
    await settle();
    expect(r.audio.context.state).toBe('running');
    expect(volumes).not.toHaveBeenCalled();
    r.sound.settings({ volumes: { ...FULL, ambience: 80 }, muted: false, ambienceTurns: 'always' });
    expect(volumes.mock.calls).toEqual([[{ ...FULL, ambience: 80 }]]);
    const doc = document as unknown as { hidden: boolean; visibilityState: string; dispatchEvent(e: Event): boolean };
    for (const [state, wanted] of [['hidden', 'suspended'], ['visible', 'running']] as const) {
      doc.visibilityState = state;
      doc.hidden = state === 'hidden';
      doc.dispatchEvent(new Event('visibilitychange'));
      await settle();
      expect(r.audio.context.state).toBe(wanted);
    }
  });

  test('mute in one place, walk to another, unmute: no bed of the first is left, and the second comes in from 0', async () => {
    const r = rig({ biomeOf: (x) => (x < 400 ? 'plains' : 'desert') }), c = r.audio.context, sources: FalseSource[] = [];
    const make = c.createBufferSource.bind(c);
    c.createBufferSource = () => { const s = make(); sources.push(s as unknown as FalseSource); return s; };
    await r.ready();
    const old = sources.filter((s) => s.loop && s.live);
    expect(old.length).toBeGreaterThan(0);
    r.sound.settings({ volumes: FULL, muted: true, ambienceTurns: 'always' });
    r.run(10);
    await turn();
    expect(c.state).toBe('suspended');
    expect(r.sound.counts()).toMatchObject({ voices: 0, beds: 0, sources: 0 });
    r.sound.jumped();
    r.f.walk.x = 1000;
    r.run(300);
    const made = sources.length;
    r.sound.settings({ volumes: FULL, muted: false, ambienceTurns: 'always' });
    await turn();
    expect(c.state).toBe('running');
    r.run(60);
    expect(old.map((s) => s.live)).toEqual(old.map(() => false));
    expect(sources.slice(made).filter((s) => s.loop && s.live).length).toBeGreaterThan(0);
    expect(r.sound.counts().beds).toBe(1);
  });

  test('`over`: false while it can sound, also with the worker dead for good; true once it has turned itself off or ended', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const dead = rig({ spawn: () => { throw new Error('no worker'); } });
    expect([dead.notices, dead.sound.over]).toEqual([[SOUND_NOTICE], false]);
    dead.sound.stop();
    expect(dead.sound.over).toBe(true);
    const silent = rig({ context: () => { throw new Error('no AudioContext'); } });
    expect([silent.notices, silent.sound.over]).toEqual([[SOUND_NOTICE], true]);
    const r = rig();
    await r.ready();
    expect(r.sound.over).toBe(false);
    plant.at = 'the director';
    r.run(1);
    expect([r.notices, r.sound.over]).toEqual([[SOUND_NOTICE], true]);
  });

  test('a worker that never answers: after 15 s of frames another one is asked the same, after 15 more one line, and the world goes on', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const workers: FalseWorker[] = [];
    const r = rig({ spawn: () => { const w = new FalseWorker(); w.held = true; workers.push(w); return w; } });
    await turn();
    r.sound.revealed();
    r.run(14 * 60);
    expect([workers.length, r.notices]).toEqual([1, []]);
    r.run(2 * 60);
    expect(workers.map((w) => [w.ids, w.ended])).toEqual([[['echo.tunnel#0'], true], [['echo.tunnel#0'], false]]);
    expect(r.notices).toEqual([]);
    r.run(15 * 60);
    expect([workers.length, workers[1]!.ended, r.notices, r.sound.over]).toEqual([2, true, [SOUND_NOTICE], false]);
    r.run(20 * 60);
    expect([workers.length, r.notices.length]).toEqual([2, 1]);
    expect(r.sound.counts()).toMatchObject({ contexts: 1, workers: 0 });
  });

  test('made in a hidden tab, it runs only once the tab is seen', async () => {
    const doc = document as unknown as { hidden: boolean; visibilityState: string; dispatchEvent(e: Event): boolean };
    doc.visibilityState = 'hidden';
    doc.hidden = true;
    const r = rig();
    r.run(10);
    await turn();
    expect(r.audio.context.state).toBe('suspended');
    doc.visibilityState = 'visible';
    doc.hidden = false;
    doc.dispatchEvent(new Event('visibilitychange'));
    await turn();
    expect(r.audio.context.state).toBe('running');
  });

  test('the first volumes are the settings\'', () => {
    const gains: GainNode[] = [], audio = createFalseAudio();
    const make = audio.context.createGain.bind(audio.context);
    audio.context.createGain = () => { const g = make(); gains.push(g); return g; };
    const sound = createWorldSound({
      store: flatWorld(() => 'plains').store, biomes: SURFACE_BIOMES, generated: () => 0, settings: { volumes: { ...FULL, master: 50 }, muted: true, ambienceTurns: 'always' },
      host: document.body, notice: () => {}, spawn: () => new FalseWorker() as never, context: () => audio.context, rand: createRand(1),
    });
    open.push(sound);
    expect(gains[0]!.gain.value).toBeCloseTo(1, 6);
    expect(audio.gainAt(gains[0]!, 1)).toBeCloseTo(0.25, 6);
  });

  test('a key or a click wakes what the browser refused; the listeners are captured and passive, and go with `stop`', async () => {
    const live = new Map<string, unknown>();
    const add = vi.spyOn(win, 'addEventListener').mockImplementation(function (this: EventTarget, type, f, o) {
      live.set(type, o);
      EventTarget.prototype.addEventListener.call(win, type, f, o);
    });
    const remove = vi.spyOn(win, 'removeEventListener').mockImplementation((type, f, o) => {
      if ((o as AddEventListenerOptions).capture === true) live.delete(type);
      EventTarget.prototype.removeEventListener.call(win, type, f, o);
    });
    const option = { refuseResume: true }, audio = createFalseAudio(option);
    const r = rig({ context: () => audio.context });
    expect([...live.keys()].sort()).toEqual(['keydown', 'pointerdown', 'pointerup']);
    for (const o of live.values()) expect(o).toMatchObject({ capture: true, passive: true });
    await turn();
    const sign = (): boolean => document.getElementById('sound-sign')?.hidden === false;
    expect([audio.context.state, sign()]).toEqual(['suspended', true]);
    option.refuseResume = false;
    win.dispatchEvent(new Event('pointerup'));
    await turn();
    expect([audio.context.state, sign()]).toEqual(['running', false]);
    r.sound.stop();
    r.sound.stop();
    await turn();
    expect([live.size, add.mock.calls.length, remove.mock.calls.length]).toEqual([0, 3, 3]);
    expect([audio.context.state, document.getElementById('sound-sign'), r.worker.ended]).toEqual(['closed', null, true]);
    expect(r.sound.counts()).toMatchObject({ voices: 0, beds: 0, sources: 0, contexts: 0, workers: 0 });
    r.run(2);
    expect(r.notices).toEqual([]);
  });

  test('no AudioContext, or a throw in a frame: one notice, and every call is silent', () => {
    const r = rig({ context: () => { throw new Error('none'); } });
    expect(r.notices).toEqual([SOUND_NOTICE]);
    r.sound.revealed();
    r.run(2);
    r.sound.jumped();
    r.sound.settings({ volumes: FULL, muted: true, ambienceTurns: 'always' });
    r.sound.play({ key: 'block.stone.step', gainDb: 0, delayS: 0, cutS: 0 });
    expect(r.sound.counts()).toEqual({ voices: 0, beds: 0, sources: 0, contexts: 0, workers: 0, played: 0 });
    expect(r.notices).toHaveLength(1);

    const s = rig();
    s.world.store.blockAt = () => { throw new Error('broken'); };
    s.sound.revealed();
    s.run(3);
    expect([s.notices.length, s.sound.counts().contexts, s.worker.ended]).toEqual([1, 0, true]);
  });

  test('a worker that dies twice: one notice, and what is made goes on', async () => {
    const r = rig({ held: true });
    let spawned = 0;
    const dying = rig({ spawn: () => { spawned++; const w = new FalseWorker(); w.postMessage = () => { throw new Error('dead'); }; return w; } });
    expect([spawned, dying.notices.length]).toEqual([2, 1]);
    dying.sound.revealed();
    dying.run(100);
    expect(dying.sound.counts()).toMatchObject({ contexts: 1, workers: 0 });
    expect([spawned, dying.notices.length, r.notices.length]).toEqual([2, 1, 0]);
  });
});

describe('the guard (SP8c1 spec §7.4)', () => {
  const NOTHING = { voices: 0, beds: 0, sources: 0, contexts: 0, workers: 0 };
  /** All the page does with the sound: loading, the reveal, walking, edits, a jump, settings, a hidden tab, the counts. None of it may throw. */
  async function playAll(r: Rig, onReady?: () => void): Promise<void> {
    const p = path(), wrapped = r.sound.wrap(p.path);
    const doc = document as unknown as { visibilityState: string; dispatchEvent(e: Event): boolean };
    await turn();
    r.sound.revealed();
    r.run(400);
    await turn();
    onReady?.();
    for (let i = 0; i < 4; i++) {
      const out = wrapped.post([edit]);
      await p.answer(accepted);
      expect(await out).toBe(accepted);
      r.run(40, () => { r.f.walk.x += 0.1; r.f.moving = true; });
      r.sound.counts();
    }
    r.sound.play({ key: 'block.stone.step', gainDb: 0, delayS: 0, cutS: 0 });
    r.sound.jumped();
    r.run(20, () => { r.f.walk.x += 50; });
    win.dispatchEvent(new Event('pointerdown'));
    for (const state of ['hidden', 'visible']) {
      doc.visibilityState = state;
      doc.dispatchEvent(new Event('visibilitychange'));
      r.run(10);
      await turn();
    }
    r.sound.settings({ volumes: { ...FULL, master: 20 }, muted: true, ambienceTurns: 'always' });
    r.run(10);
    await turn();
    expect([wrapped.pending(), wrapped.enabled]).toEqual([false, true]);
  }
  /** One notice, nothing left running, and no listener that still answers. */
  function expectOff(r: Rig, what: string, notices = [SOUND_NOTICE]): void {
    expect(r.notices, what).toEqual(notices);
    expect(r.sound.counts(), what).toMatchObject(NOTHING);
    expect([r.audio.sources(), document.getElementById('sound-sign'), live.size], what).toEqual([0, null, 0]);
    expect(r.worker.asked.length === 0 || r.worker.ended, what).toBe(true);
    r.sound.stop();
    expect(r.sound.counts(), what).toMatchObject(NOTHING);
    expect(r.notices, what).toEqual(notices);
  }
  /** The listeners on `window` and `document` now. */
  const live = new Set<string>();
  beforeEach(() => {
    live.clear();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    for (const [name, target] of [['window', win], ['document', document as unknown as EventTarget]] as const) {
      const add = target.addEventListener.bind(target), remove = target.removeEventListener.bind(target);
      target.addEventListener = (type: string, ...a: unknown[]) => { live.add(`${name}.${type}`); (add as (...b: unknown[]) => void)(type, ...a); };
      target.removeEventListener = (type: string, ...a: unknown[]) => { live.delete(`${name}.${type}`); (remove as (...b: unknown[]) => void)(type, ...a); };
    }
  });
  afterEach(() => { vi.restoreAllMocks(); });

  test('with nothing planted it plays through, with no notice', async () => {
    const r = rig();
    expect(live.size).toBe(4);
    await playAll(r);
    expect(r.notices).toEqual([]);
    expect(r.sound.counts()).toMatchObject({ contexts: 1, workers: 1 });
    expect(r.sound.counts().played).toBeGreaterThan(4);
    r.sound.stop();
    expectOff(r, 'stop', []);
  });

  test.each(['createSoundEngine', 'unitRefs', 'the director', 'the tracker', 'editSounds', 'counts'])('a throw in %s, from the start and from the middle on', async (part) => {
    plant.at = part;
    const first = rig();
    await playAll(first);
    expectOff(first, `${part}, from the start`);
    plant.at = '';
    if (part === 'createSoundEngine' || part === 'unitRefs') return; // asked once, as the sound is made
    const later = rig();
    await playAll(later, () => { plant.at = part; });
    expectOff(later, `${part}, later`);
  });

  test('a throw in `store.caveAt`', async () => {
    const r = rig();
    r.world.store.caveAt = () => { throw new Error('planted'); };
    await playAll(r);
    expectOff(r, 'caveAt');
  });

  test('a throw in the nth `createGain`, whichever it is: also half way through the engine, whose context is closed', async () => {
    for (const n of [1, 2, 10, 15, 20, 21, 22, 23, 24, 25, 30, 40, 100]) {
      const audio = createFalseAudio(), make = audio.context.createGain.bind(audio.context);
      let calls = 0;
      audio.context.createGain = () => { if (++calls >= n) throw new Error(`planted in call ${n}`); return make(); };
      const r = rig({ audio });
      await playAll(r);
      r.sound.settings({ volumes: FULL, muted: false, ambienceTurns: 'always' });
      await turn();
      for (let i = 0; i < 60; i++) { // two gains each: past the 100th
        r.sound.play({ key: 'block.stone.step', gainDb: 0, delayS: 0, cutS: 0 });
        r.run(5);
      }
      expectOff(r, `call ${n}`);
      await turn();
      expect(audio.context.state, `call ${n}`).toBe('closed');
    }
  });

  test('a throw in a `visibilitychange`, and in the end of its fade', async () => {
    for (const call of ['resume', 'suspend', 'createBufferSource'] as const) {
      const r = rig();
      await playAll(r, () => { r.audio.context[call] = () => { throw new Error(`planted in ${call}`); }; });
      expectOff(r, call);
    }
  });

  test('a throw in a worker\'s answer, also in one that comes while the sound is being made', async () => {
    for (const early of [true, false]) {
      const audio = createFalseAudio(), make = audio.context.createBuffer.bind(audio.context);
      let calls = 0;
      audio.context.createBuffer = (...a) => { if (++calls > 1) throw new Error('planted'); return make(...a); }; // the first is the engine's own
      const r = rig({ held: !early, audio });
      if (!early) r.worker.answer();
      await playAll(r);
      expectOff(r, early ? 'within the making' : 'after it');
    }
  });

  test('a throw in a click, and in the browser\'s answer to it', async () => {
    for (const where of ['the click', 'the answer']) {
      const option = { refuseResume: true }, r = rig({ audio: createFalseAudio(option) });
      await turn();
      const sign = document.getElementById('sound-sign')!;
      expect([sign.hidden, r.notices], where).toEqual([false, []]);
      if (where === 'the click') r.audio.context.resume = () => { throw new Error('planted in resume'); };
      else {
        option.refuseResume = false;
        Object.defineProperty(sign, 'hidden', { set() { throw new Error('planted in the sign'); } });
      }
      win.dispatchEvent(new Event('pointerdown'));
      await turn();
      expectOff(r, where);
    }
  });

  test('a throw in the end of a sound or of a bed\'s piece, which the browser calls: nothing reaches it, and the next frame turns the sound off', async () => {
    for (const loop of [false, true]) {
      const r = rig();
      await r.ready();
      r.sound.play({ key: 'block.stone.step', gainDb: 0, delayS: 0, cutS: 0 });
      const source = (r.audio.context as unknown as FalseContext).made.findLast((s) => s.loop === loop && s.live)!;
      source.disconnect = () => { throw new Error('planted in an end'); };
      r.run(60 * 12); // a piece lasts up to 9 s
      expect(source.live).toBe(false);
      expectOff(r, loop ? 'a piece' : 'a sound');
    }
  });

  test('a throw as the worker tells that it died for good: here the console\'s', () => {
    const r = rig({ held: true });
    vi.spyOn(console, 'error').mockImplementationOnce(() => { throw new Error('planted in the console'); });
    r.worker.postMessage = () => { throw new Error('dead'); };
    expect(() => { for (let i = 0; i < 2; i++) (r.worker.onerror as ((e: unknown) => void) | null)?.({ message: 'killed' }); }).not.toThrow();
    expectOff(r, 'dead', []);
  });

  test('a throw as the worker tells of a sound that failed', () => {
    const r = rig({ held: true });
    plant.at = 'a failed sound';
    r.worker.onmessage!({ data: { type: 'soundFailed', id: r.worker.asked[0]!.id, error: 'no recipe' } } as MessageEvent);
    expectOff(r, 'failed');
  });

  test('a notice that throws ends nothing', () => {
    const sound = createWorldSound({
      store: flatWorld(() => 'plains').store, biomes: SURFACE_BIOMES, generated: () => 0, settings: { volumes: FULL, muted: false, ambienceTurns: 'always' },
      host: document.body, notice: () => { throw new Error('no row'); }, context: () => { throw new Error('none'); },
    });
    expect(() => sound.revealed()).not.toThrow();
    expect(sound.counts()).toEqual({ ...NOTHING, played: 0 });
  });

  test('no AudioContext: the line, and nothing else', async () => {
    const r = rig({ context: () => { throw new Error('none'); } });
    await playAll(r);
    expectOff(r, 'no context');
    expect(r.worker.asked).toEqual([]);
  });

  test('a worker that dies twice on the way: one line, what is made sounds on, and where a place never comes the old one holds for 3 s and then goes, to silence', async () => {
    const workers: FalseWorker[] = [];
    const r = rig({ biomeOf: (x) => (x < 400 ? 'plains' : 'desert'), spawn: () => { const w = new FalseWorker(); workers.push(w); return w; } });
    let weight: number[] = [];
    const set = r.engine.setScene.bind(r.engine);
    vi.spyOn(r.engine, 'setScene').mockImplementation((s) => { weight = [...s.weight]; set(s); });
    await r.ready();
    const die = (): void => { const w = workers.at(-1)!; w.held = true; (w.onerror as (e: unknown) => void)({ message: 'killed' }); };
    const death = (w: FalseWorker): void => { w.postMessage = () => { throw new Error('killed'); }; };
    die();
    expect([r.sound.counts().workers, r.notices]).toEqual([0, []]);
    const spawned = workers.length;
    const push = workers.push.bind(workers);
    workers.push = (w) => { death(w); return push(w); };
    r.f.walk.x = 1000; // the desert, not made: it is asked for, and the second worker dies of it
    r.run(120);
    expect([workers.length, r.notices]).toEqual([spawned + 1, [SOUND_NOTICE]]);
    expect(r.sound.counts()).toMatchObject({ contexts: 1, workers: 0 });
    expect(weight[UNITS.indexOf('meadow')]).toBeGreaterThan(0.5);
    expect(r.sound.counts().beds).toBeGreaterThan(0);
    r.run(60 * 25);
    expect(weight.every((w) => w === 0)).toBe(true);
    expect(r.sound.counts().beds).toBe(0);
    const before = r.sound.counts().played;
    r.sound.play({ key: 'block.stone.step', gainDb: 0, delayS: 0, cutS: 0 });
    expect([r.sound.counts().played, r.notices]).toEqual([before + 1, [SOUND_NOTICE]]);
  });
});

describe('the end (SP8c1 spec §7.2)', () => {
  const NOTHING = { voices: 0, beds: 0, sources: 0, contexts: 0, workers: 0 };

  test('`stop` ends the listeners, the rule, the sign, the worker and the engine, in that order', async () => {
    const r = rig(), order: string[] = [];
    await r.ready();
    const gone = win.removeEventListener.bind(win), stop = r.engine.stop, sign = document.getElementById('sound-sign')!, remove = sign.remove.bind(sign);
    win.removeEventListener = (...a: Parameters<typeof gone>) => { order.push('listener'); gone(...a); };
    sign.remove = () => { order.push('sign'); remove(); };
    r.worker.terminate = () => { order.push('worker'); };
    r.engine.stop = () => { order.push('engine'); stop(); };
    r.sound.stop();
    r.sound.stop();
    expect(order).toEqual(['listener', 'listener', 'listener', 'sign', 'worker', 'engine']);
  });

  test.each(['sign', 'worker', 'engine'] as const)('a throw in the end of the %s: `stop` does not throw, and the other ends still run', async (part) => {
    const told = vi.spyOn(console, 'error').mockImplementation(() => {});
    const r = rig(), fail = (): never => { throw new Error(`planted in the ${part}`); };
    await r.ready();
    const gone = vi.spyOn(win, 'removeEventListener');
    if (part === 'sign') document.getElementById('sound-sign')!.remove = fail;
    if (part === 'worker') r.worker.terminate = fail;
    if (part === 'engine') r.engine.stop = fail;
    expect(() => r.sound.stop()).not.toThrow();
    expect(told).toHaveBeenCalledTimes(1);
    told.mockRestore();
    await turn();
    expect(gone).toHaveBeenCalledTimes(3);
    expect(document.getElementById('sound-sign') === null).toBe(part !== 'sign');
    expect(r.worker.ended).toBe(part !== 'worker');
    expect(r.audio.context.state).toBe(part === 'engine' ? 'running' : 'closed');
    expect(r.sound.counts()).toMatchObject({ contexts: part === 'engine' ? 1 : 0, workers: 0 }); // what is left open shows
    expect(r.notices).toEqual([]);
  });

  test('twice, while a sound is being made or copied, and with a reply still on its way: all 0', async () => {
    const r = rig({ held: true });
    expect(r.sound.counts()).toMatchObject({ contexts: 1, workers: 1 });
    const late = r.worker.onmessage;
    r.sound.stop();
    r.sound.stop();
    expect(r.sound.counts()).toEqual({ ...NOTHING, played: 0 });
    r.worker.onmessage = late;
    r.worker.answer();
    expect(r.sound.counts()).toEqual({ ...NOTHING, played: 0 });

    const copying = rig({ held: true });
    copying.worker.answer();
    copying.sound.revealed();
    for (let i = 0; i < 2; i++) copying.worker.answer(); // given to the engine, and no frame has copied them
    copying.sound.stop();
    copying.sound.stop();
    copying.run(3);
    expect(copying.sound.counts()).toEqual({ ...NOTHING, played: 0 });
    expect([copying.worker.ended, copying.notices]).toEqual([true, []]);
  });
});
