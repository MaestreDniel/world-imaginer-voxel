/** The sound in the world: what is made and when, the edits, the steps, the places (SP8c1 spec §4.4, §5, §7). */
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { PLACES, UNITS } from '../../src/audio/keys';
import { createFeetTracker, type FeetInput } from '../../src/audio/model/feet';
import { unitRefs } from '../../src/audio/model/stock';
import { createRand } from '../../src/audio/rand';
import type { PlaceTable, SoundRef } from '../../src/audio/types';
import { biomeId, SURFACE_BIOMES, type SurfaceBiome } from '../../src/gen/biomes/registry';
import { createWalkState, EYE } from '../../src/player/walk';
import type { SoundEngine } from '../../src/sound/engine';
import { createWorldSound, movementHeld, type SoundFrame, type WorldSound } from '../../src/ui/world/worldSound';
import type { EditOutcome, EditPath } from '../../src/ui/world/editPath';
import type { FrameReader } from '../../src/ui/world/frameStep';
import type { Edit, MakeSoundMsg, SoundMadeMsg } from '../../src/workers/protocol';
import { FLUID_WATER } from '../../src/world/blocks/fluid';
import { AIR, STONE } from '../../src/world/blocks/index';
import type { VoxelStore } from '../../src/world/store/store';
import { createFalseAudio } from '../harness/falseAudio';
import { installDom } from './fixtures/domShim';

/** Places of 3.4 MB each, so that two of them fit and three do not. */
vi.mock('../../src/audio/places/index', () => {
  const bed = { layer: 'bed', rate: 24000, seconds: 35, level: 1, width: 1, movement: { kind: 'still' }, depth: 0, hop: true };
  return { PLACE_SPECS: Object.fromEntries(['meadow', 'forest', 'desert', 'savanna'].map((place) => [place, { place, beds: [bed], loose: [] }])) as PlaceTable };
});
/** The engines made, so that a test can watch the calls. */
const engines = vi.hoisted((): SoundEngine[] => []);
vi.mock('../../src/sound/engine', async (original) => {
  const real = await original<typeof import('../../src/sound/engine')>();
  return { ...real, createSoundEngine: (o: Parameters<typeof real.createSoundEngine>[0]) => {
    const e = real.createSoundEngine(o);
    engines.push(e);
    return e;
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
  /** `n` frames, as the page's: the listener in the frame's read section, then `frame`, then the clock. */
  run(n: number, each?: (i: number) => void): void;
  /** Revealed, all made and copied, the context running. */
  ready(): Promise<void>;
}

const open: WorldSound[] = [];
function rig(o: { biomeOf?: (x: number) => SurfaceBiome; held?: boolean; muted?: boolean; context?: () => AudioContext; spawn?: () => FalseWorker } = {}): Rig {
  const world = flatWorld(o.biomeOf ?? (() => 'plains')), worker = new FalseWorker(), audio = createFalseAudio(), notices: string[] = [];
  worker.held = o.held ?? false;
  const walk = createWalkState();
  Object.assign(walk, { x: 0.5, y: GROUND, z: 0.5, onGround: true });
  const sound = createWorldSound({
    store: world.store, biomes: SURFACE_BIOMES, generated: () => 0, settings: { volumes: FULL, muted: o.muted ?? false },
    host: document.body, notice: (t) => notices.push(t),
    spawn: (o.spawn ?? (() => worker)) as never, context: o.context ?? (() => audio.context), rand: createRand(5),
  });
  open.push(sound);
  const f: SoundFrame = { dtMs: 1000 * DT, t: 0.25, eyeFluid: 0, paused: false, walk, walking: true, moving: false, x: 0.5, y: GROUND + EYE, z: 0.5 };
  const r: Rig = {
    sound, worker, audio, engine: engines.at(-1)!, notices, f, world,
    run(n, each) {
      for (let i = 0; i < n; i++) {
        each?.(i);
        f.x = walk.x;
        f.y = walk.y + EYE;
        f.z = walk.z;
        world.store.enterRead();
        sound.listen(world.store as FrameReader, f);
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
  engines.length = 0;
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
    // Four biomes one after another, and back: 400 blocks in 20 s, and 10 s in each.
    for (const way of [1, 1, 1, -1, -1, -1]) {
      r.run(1200, () => { r.f.walk.x += way / 3; });
      r.run(600);
      const here = UNITS.indexOf((['meadow', 'forest', 'desert', 'savanna'] as const)[Math.round(r.f.walk.x / 400)]!);
      expect(weight[here]).toBeCloseTo(1, 2);
    }
    expect(gone.length).toBeGreaterThanOrEqual(3);
    expect(gone.every((p) => (PLACES as readonly string[]).includes(p))).toBe(true);
    expect(r.notices).toEqual([]);
  });
});

describe('the edits (SP8c1 spec §5.1)', () => {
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
    r.sound.settings({ volumes: FULL, muted: true });
    r.run(10);
    await turn();
    expect(r.audio.context.state).toBe('suspended');
    void wrapped.post([edit]);
    await p.answer(accepted);
    r.sound.settings({ volumes: FULL, muted: false });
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

describe('settings, gestures and failures (SP8c1 spec §7.2, §7.4)', () => {
  test('mute and a hidden tab suspend it, and back; equal volumes in a new object change nothing', async () => {
    const r = rig();
    await r.ready();
    const volumes = vi.spyOn(r.engine, 'setVolumes');
    const settle = async (): Promise<void> => { r.run(10); await turn(); };
    r.sound.settings({ volumes: { ...FULL }, muted: true });
    await settle();
    expect(r.audio.context.state).toBe('suspended');
    r.sound.settings({ volumes: { ...FULL }, muted: false });
    await settle();
    expect(r.audio.context.state).toBe('running');
    expect(volumes).not.toHaveBeenCalled();
    r.sound.settings({ volumes: { ...FULL, ambience: 80 }, muted: false });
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

  test('the first volumes are the settings\'', () => {
    const gains: GainNode[] = [], audio = createFalseAudio();
    const make = audio.context.createGain.bind(audio.context);
    audio.context.createGain = () => { const g = make(); gains.push(g); return g; };
    const sound = createWorldSound({
      store: flatWorld(() => 'plains').store, biomes: SURFACE_BIOMES, generated: () => 0, settings: { volumes: { ...FULL, master: 50 }, muted: true },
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
    expect(r.notices).toHaveLength(1);
    r.sound.revealed();
    r.run(2);
    r.sound.jumped();
    r.sound.settings({ volumes: FULL, muted: true });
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
