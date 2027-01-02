/**
 * The sound in the world (SP8c1 spec §4.4, §5, §7): it joins the listener, the director, the feet, the edits, the stock
 * and the worker to the engine, and the page to all of them. Made while the world loads, with the context and the three
 * echoes alone; from `revealed()` on, what the place asks for, then the blocks, then the places ahead of need.
 *
 * Nothing in here may end the world (spec §7.4): every way in passes a guard, and whatever throws turns the sound off,
 * with one line for the player. What runs each frame allocates nothing at rest.
 */
import { UNITS } from '../../audio/keys';
import { createBiomeTable } from '../../audio/model/biomePlaces';
import { createDirector, type DirectorInput } from '../../audio/model/director';
import { editSounds } from '../../audio/model/editSounds';
import { createFeetTracker, type FeetInput } from '../../audio/model/feet';
import { createHeard, listen, type ListenReader } from '../../audio/model/listen';
import { createStock, type StockUnit } from '../../audio/model/stock';
import { createTurns } from '../../audio/model/turns';
import { createRand } from '../../audio/rand';
import type { At, Rand, Scene, SoundAsk } from '../../audio/types';
import { dayFactor } from '../../daynight/dayNight';
import { createSoundClient, type SoundWorkerLike } from '../../engine/soundClient';
import type { Action } from '../../player/keymap';
import type { WalkState } from '../../player/walk';
import { createSoundEngine, type SoundContext, type SoundCounts } from '../../sound/engine';
import { createRunRule } from '../../sound/runRule';
import { VOLUME_KINDS, type Volumes } from '../../sound/volumes';
import type { Edit } from '../../workers/protocol';
import type { VoxelStore } from '../../world/store/store';
import type { WorldSettings } from '../settings';
import type { EditOutcome, EditPath } from './editPath';
import type { FrameReader } from './frameStep';
import { mountSoundSign } from './soundSign';

/** Of a rendered frame. The page fills the same object again. */
export interface SoundFrame {
  dtMs: number;
  /** The time of day. */
  t: number;
  eyeFluid: number;
  /** A menu or the map has the controls: the player stands still. */
  paused: boolean;
  walk: WalkState;
  /** Not flying. */
  walking: boolean;
  /** A movement key is held. */
  moving: boolean;
  /** The eye. */
  x: number;
  y: number;
  z: number;
}

export interface WorldSound {
  /** From here on the blocks and the places are made. */
  revealed(): void;
  /** Once a rendered frame, inside its read section. */
  listen(read: FrameReader, eye: Readonly<{ x: number; y: number; z: number }>): void;
  /** Once a rendered frame, after `listen` and outside any read section; also while the sound is suspended. */
  frame(f: SoundFrame): void;
  /** A teleport: the next frame hears the new place afresh. */
  jumped(): void;
  /** The same path, whose replies sound. */
  wrap(path: EditPath): EditPath;
  settings(s: Pick<WorldSettings, 'volumes' | 'muted' | 'ambienceTurns'>): void;
  play(ask: SoundAsk): void;
  counts(): SoundCounts;
  /** It turned itself off, or was stopped: nothing sounds again on this page. Not so when the worker alone is dead. */
  readonly over: boolean;
  /** The listeners, the rule, the sign, the worker and the engine, in that order. Twice is fine. */
  stop(): void;
}

interface Options {
  store: VoxelStore;
  /** The surface biomes' names, by id. */
  biomes: readonly string[];
  /** A voxel's generated value; −1 where it is not known. */
  generated: At;
  settings: Pick<WorldSettings, 'volumes' | 'muted' | 'ambienceTurns'>;
  host: HTMLElement;
  notice(text: string): void;
  spawn?: () => SoundWorkerLike;
  context?: () => SoundContext;
  rand?: Rand;
}

/** The one line for the player, whatever failed. */
export const SOUND_NOTICE = 'The sound stopped working; the world goes on';

const GESTURES = ['keydown', 'pointerdown', 'pointerup'] as const;
const LISTEN_OPTIONS = { capture: true, passive: true } as const;
export const NO_SOUND: SoundCounts = { voices: 0, beds: 0, sources: 0, contexts: 0, workers: 0, played: 0 };

/** Whether a movement key is held: the walk's six, sprint apart. A current pushes the body without one (SP8c1 spec §5.2). */
export function movementHeld(held: ReadonlySet<Action>): boolean {
  return held.has('forward') || held.has('back') || held.has('left') || held.has('right') || held.has('up') || held.has('down');
}

/** Of a day: the night is reckoned again after this much. It is 1/60 of its change at dusk at the most. */
const NIGHT_STEP = 5e-4;

type Inner = Omit<WorldSound, 'wrap' | 'over' | 'stop'> & { edited(edits: readonly Edit[], out: EditOutcome): void };

/** Never throws: a throw inside turns the sound off, with one `notice`. */
export function createWorldSound(o: Options): WorldSound {
  /** What `end` undoes, the last first. */
  const ends: (() => void)[] = [];
  let over = false;
  let told = false;

  const end = (): void => {
    over = true;
    for (const f of ends.splice(0).reverse()) {
      try { f(); } catch (e) { console.error('The sound\'s end:', e); }
    }
  };
  const tell = (e: unknown): void => {
    if (told) return;
    told = true;
    console.error('The sound:', e);
    try { o.notice(SOUND_NOTICE); } catch (why) { console.error('The sound\'s notice:', why); }
  };
  const broke = (e: unknown): void => {
    if (over) return;
    end();
    tell(e);
  };
  const guard = (f: () => void): void => {
    if (over) return;
    try { f(); } catch (e) { broke(e); }
  };

  let inner: Inner | null = null;
  guard(() => { inner = start(o, ends, guard, tell); });
  const made = inner as Inner | null;

  return {
    revealed: () => guard(() => made!.revealed()),
    listen(read, eye) {
      if (over) return;
      try { made!.listen(read, eye); } catch (e) { broke(e); }
    },
    frame(f) {
      if (over) return;
      try { made!.frame(f); } catch (e) { broke(e); }
    },
    jumped: () => guard(() => made!.jumped()),
    wrap: (path) => ({
      post(edits, tClick) {
        const reply = path.post(edits, tClick);
        void reply.then((out) => guard(() => made!.edited(edits, out)), () => {});
        return reply;
      },
      pending: () => path.pending(),
      bulkPending: () => path.bulkPending(),
      settled: () => path.settled(),
      disable: () => path.disable(),
      get enabled() { return path.enabled; },
    }),
    settings: (s) => guard(() => made!.settings(s)),
    play: (ask) => guard(() => made!.play(ask)),
    /** Counted, not assumed, also after the end: a leak shows, but for a worker whose `terminate` threw. */
    counts() {
      try {
        return made?.counts() ?? NO_SOUND;
      } catch (e) {
        broke(e);
        return NO_SOUND;
      }
    },
    get over() { return over; },
    stop: end,
  };
}

/** All of it, unguarded but for what the browser and the worker call. It adds to `ends` as it goes, so a throw half way leaves nothing. */
function start(o: Options, ends: (() => void)[], guard: (f: () => void) => void, tell: (e: unknown) => void): Inner {
  const { store } = o;
  const rand = o.rand ?? createRand((Math.random() * 2 ** 32) >>> 0);
  const editRand = rand.fork('edits');
  const stock = createStock();
  /** The worker died for good: what is made goes on. */
  let dead = false;
  let isRevealed = false;

  const engine = createSoundEngine({
    rand: rand.fork('engine'),
    stored: (ref) => stock.stored(ref),
    changed: () => guard(() => rule.changed()),
    ...(o.context === undefined ? {} : { context: o.context }),
  });
  ends.push(() => engine.stop());
  const client = createSoundClient({
    made: (ref, s) => guard(() => {
      engine.load(ref, s);
      // Behind the loading screen no frame runs, and the echoes may block the page.
      if (!isRevealed) engine.frame();
      askNext();
    }),
    failed: (ref, error) => guard(() => {
      console.error(`The sound ${ref.key}#${ref.variant}:`, error);
      stock.failed(ref);
      askNext();
    }),
    dead: (error) => guard(() => {
      dead = true;
      tell(error);
    }),
    ...(o.spawn === undefined ? {} : { spawn: o.spawn }),
  });
  ends.push(() => client.stop());
  const sign = mountSoundSign(o.host);
  ends.push(() => sign.dispose());
  const rule = createRunRule({
    get state() { return engine.state; },
    resume: () => engine.resume(),
    quiet: (done) => engine.quiet(() => guard(done)), // the browser calls it, at the fade's end
    unquiet: () => engine.unquiet(),
    suspend: () => engine.suspend(),
  }, (show) => sign.show(show));
  ends.push(() => rule.stop());

  function unloadDropped(): void {
    const dropped = stock.takeDropped();
    if (dropped !== null) engine.unload(dropped);
  }

  function askNext(): void {
    if (dead || client.busy) return;
    const ref = stock.next();
    // Before the answer, which may come within `make`.
    unloadDropped();
    if (ref !== null) client.make(ref);
  }

  let volumes: Volumes = o.settings.volumes;
  engine.setVolumes(volumes);
  const visible = (): boolean => document.visibilityState !== 'hidden';
  const onGesture = (): void => guard(() => rule.gesture());
  const onVisibility = (): void => guard(() => rule.set({ visible: visible() }));
  for (const type of GESTURES) {
    window.addEventListener(type, onGesture, LISTEN_OPTIONS);
    ends.push(() => window.removeEventListener(type, onGesture, LISTEN_OPTIONS));
  }
  document.addEventListener('visibilitychange', onVisibility);
  ends.push(() => document.removeEventListener('visibilitychange', onVisibility));
  rule.set({ muted: o.settings.muted, visible: visible() });
  stock.wish(['echoes'], []);
  askNext();

  // The listener, over the store but for the fluid, which is the frame's: it hides the water not yet revealed.
  let masked: Pick<FrameReader, 'fluidAt'> = store;
  const blockAt: At = (x, y, z) => store.blockAt(x, y, z);
  const reader: ListenReader = {
    blockAt,
    fluidAt: (x, y, z) => masked.fluidAt(x, y, z),
    lightAt: (x, y, z) => store.lightAt(x, y, z),
    caveAt: (x, y, z) => store.caveAt(x, y, z),
    surfaceBiomeAt: (x, z) => store.surfaceBiomeAt(x, z),
    publishedAt: (x, z) => store.publishedAt(x, z),
    heightAt: (kind, x, z) => store.heightAt(kind, x, z),
  };
  const biomes = createBiomeTable(o.biomes);
  const heard = createHeard();
  const director = createDirector(biomes);
  const turns = createTurns(rand.fork('turns'), o.settings.ambienceTurns);
  const input: DirectorInput = { heard, x: 0, y: 0, z: 0, night: 0, dt: 0, jumped: false, ready: (u) => stock.ready(UNITS[u]!) };
  /** A jump that the listener has not been told yet. */
  let jump = false;
  /** All jumps: they count among the times the feet were put somewhere. */
  let jumps = 0;
  const feet = createFeetTracker();
  const body: FeetInput = { x: 0, y: 0, z: 0, onGround: false, medium: 0, placed: 0, snapPending: false, walking: false, moving: false };
  /** Seconds of frames; in an array, as a closure's double would be boxed at each write. */
  const clock = new Float64Array(1);

  /** The scene the engine has: its weights, then the three others. */
  const given = new Float64Array(UNITS.length + 3).fill(Number.NaN);
  /** The time of day that `input.night` was reckoned for. */
  const nightAt = new Float64Array(1).fill(Number.NaN);
  const held = new Uint8Array(UNITS.length);
  /** The units wished for, by index: the needed ones, the heaviest first, then those ahead. `NO_UNIT` after them. */
  const NO_UNIT = 255;
  const wished = new Uint8Array(UNITS.length).fill(NO_UNIT);
  const wishing = new Uint8Array(UNITS.length);
  let neededCount = -1;

  /** At rest the engine is not told the same again: each number of a call may be boxed. */
  function giveScene(s: Scene): void {
    const n = UNITS.length;
    let same = given[n] === s.warmNight && given[n + 1] === s.tunnel && given[n + 2] === s.cave;
    for (let u = 0; same && u < n; u++) same = given[u] === s.weight[u];
    if (same) return;
    given.set(s.weight);
    given[n] = s.warmNight;
    given[n + 1] = s.tunnel;
    given[n + 2] = s.cave;
    engine.setScene(s);
  }

  function wishFor(s: Scene): void {
    let n = 0;
    for (let u = 0; u < UNITS.length; u++) {
      if (s.wanted[u] !== 2) continue;
      let at = n++;
      for (; at > 0 && s.weight[wishing[at - 1]!]! < s.weight[u]!; at--) wishing[at] = wishing[at - 1]!;
      wishing[at] = u;
    }
    const needed = n;
    for (let u = 0; u < UNITS.length; u++) if (s.wanted[u] === 1) wishing[n++] = u;
    wishing.fill(NO_UNIT, n);
    let same = needed === neededCount;
    for (let i = 0; same && i < UNITS.length; i++) same = wishing[i] === wished[i];
    if (same) return;
    neededCount = needed;
    wished.set(wishing);
    const units: StockUnit[] = Array.from(wishing.subarray(0, n), (u) => UNITS[u]!);
    stock.wish([...units.slice(0, needed), 'echoes', 'blocks'], units.slice(needed));
  }

  function hold(s: Scene): void {
    for (let u = 0; u < UNITS.length; u++) {
      const sounds = s.weight[u]! > 0 ? 1 : 0;
      if (held[u] === sounds) continue;
      held[u] = sounds;
      stock.hold(UNITS[u]!, sounds === 1, clock[0]!);
    }
  }

  function walked(f: SoundFrame): void {
    const w = f.walk;
    body.x = w.x;
    body.y = w.y;
    body.z = w.z;
    body.onGround = w.onGround;
    body.medium = w.medium;
    body.placed = w.placed + jumps;
    body.snapPending = w.snapPending;
    body.walking = f.walking;
    body.moving = f.moving;
    let ask: SoundAsk | null;
    store.enterRead();
    try {
      ask = feet.frame(body, blockAt, clock[0]!);
    } finally {
      store.exitRead();
    }
    if (ask !== null) engine.play(ask);
  }

  return {
    revealed() {
      if (isRevealed) return;
      isRevealed = true;
      stock.wish(['echoes', 'blocks'], []);
      askNext();
    },
    listen(read, eye) {
      masked = read;
      // It wants the eye's voxel alone; whole numbers cross a call without being boxed.
      listen(reader, biomes.water, Math.floor(eye.x), Math.floor(eye.y), Math.floor(eye.z), jump, heard);
      if (jump) input.jumped = true;
      jump = false;
    },
    frame(f) {
      const dt = f.dtMs / 1000;
      clock[0]! += dt;
      client.waited(dt);
      engine.setUnder(f.eyeFluid !== 0);
      engine.setMenu(f.paused);
      input.x = f.x;
      input.y = f.y;
      input.z = f.z;
      if (!(Math.abs(f.t - nightAt[0]!) < NIGHT_STEP)) { // also the first time, from NaN
        nightAt[0] = f.t;
        input.night = 1 - dayFactor(f.t);
      }
      input.dt = dt;
      const scene = director.step(input);
      turns.step(scene, dt, input.jumped); // before anything reads the scene: in a silence nothing holds or plays a place
      input.jumped = false;
      giveScene(scene);
      hold(scene);
      if (isRevealed) wishFor(scene);
      askNext();
      unloadDropped(); // also while the worker is busy
      if (!f.paused) walked(f);
      engine.frame();
    },
    jumped() {
      jump = true;
      jumps++;
    },
    edited(edits, out) {
      if (engine.state !== 'running') return;
      for (const ask of editSounds(edits, out, o.generated, editRand)) engine.play(ask);
    },
    settings(s) {
      if (VOLUME_KINDS.some((k) => s.volumes[k.id] !== volumes[k.id])) {
        volumes = s.volumes;
        engine.setVolumes(volumes);
      }
      turns.set(s.ambienceTurns);
      rule.set({ muted: s.muted });
    },
    play(ask) { engine.play(ask); },
    counts: () => ({ ...engine.counts(), workers: client.workers }),
  };
}
