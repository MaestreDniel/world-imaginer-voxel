import { expect } from 'vitest';
import { BLOCK_KEY, SOUND_SETS, UNITS, variantsOf, type BlockAct, type UnitId } from '../../src/audio/keys';
import { STATE_SET, STATE_STEPS } from '../../src/audio/model/blockSounds';
import { editSounds, type EditLike, type OutcomeLike } from '../../src/audio/model/editSounds';
import { createFeetTracker, type FeetInput } from '../../src/audio/model/feet';
import { unitRefs } from '../../src/audio/model/stock';
import { createRand } from '../../src/audio/rand';
import { allRefs, makeSound, soundPrint } from '../../src/audio/synth/index';
import type { At, MadeSound, Scene, SoundAsk, SoundRef } from '../../src/audio/types';
import { createSoundEngine } from '../../src/sound/engine';
import { AIR, GLASS, GRASS_BLOCK, OAK_PLANKS, REGISTRY, SAND, STONE } from '../../src/world/blocks/index';
import { createFalseAudio, type FalseContext } from '../harness/falseAudio';
import { metricTest } from '../harness/metric';
import { readSoundLock, soundLockDiff, soundName } from '../harness/soundLock';

// The sounds' metrics (SP8c1 spec §8.3), the same on every tier. This file reaches nothing in `src/sim/`: a change there
// would select it.

/** Each sound made once for the whole file; nothing writes in it. */
const made = new Map<string, MadeSound>();
function soundOf(ref: SoundRef): MadeSound {
  const name = soundName(ref);
  let s = made.get(name);
  if (s === undefined) made.set(name, s = makeSound(ref));
  return s;
}

const LOUDEST = 0.99;

/**
 * AU1, the whole bank made anew, the last sound first: `mismatches`, the prints that differ from `test/sounds.lock.json`
 * and the names on one side only; `faults`, the sounds with a value that is not finite or over `LOUDEST`. An echo may pass
 * it: the browser convolves with it, and nobody hears it bare.
 */
metricTest('AU1', ['mismatches', 'faults'], () => {
  const sounds: Record<string, string> = {};
  const faults: string[] = [];
  for (const ref of allRefs().reverse()) {
    const s = soundOf(ref), most = ref.key.startsWith('echo.') ? Number.MAX_VALUE : LOUDEST;
    sounds[soundName(ref)] = soundPrint(s);
    // A NaN is under nothing.
    if (!s.channels.every((x) => x.every((v) => Math.abs(v) <= most))) faults.push(soundName(ref));
  }
  const mismatches = soundLockDiff(readSoundLock(), { format: 1, sounds });
  expect.soft(mismatches, 'sounds that differ from the lock').toEqual([]);
  expect.soft(faults, 'sounds with a fault').toEqual([]);
  return { mismatches: mismatches.length, faults: faults.length };
});

const FPS = 20;
const MINUTES = 60;
const SECOND = FPS, MINUTE = 60 * FPS;
/** Blocks a second: 3.6 steps of 1.6 blocks. */
const RUN = 3.6 * 1.6;
/** The two places with the most loose sounds, a minute each in turn. */
const LOUD: readonly UnitId[] = ['jungle', 'volcano'];
const BOX = 32 ** 3;
/**
 * The voices the hour's busiest moment has at the least: it shows that the scene is busy, not that it reaches the cap.
 * That voices give way at 24 is held by `soundEngine.test.ts` and `soundBeds.test.ts`.
 */
const BUSY = 12;

/** `n` blocks of four materials in turn, broken or put. */
function batch(n: number, broken: boolean): { edits: EditLike[]; out: OutcomeLike } {
  const full = Uint32Array.from({ length: n }, (_, i) => [STONE, GLASS, SAND, OAK_PLANKS][i % 4]! << 8), none = new Uint32Array(n).fill(AIR << 8);
  const [prev, next] = broken ? [full, none] : [none, full];
  return {
    edits: Array.from({ length: n }, (_, i) => ({ x: i % 32, y: i >> 10, z: (i >> 5) % 32, value: next[i]!, expect: prev[i]! })),
    out: { ok: true, prev, next, takenFluid: 0, takenEighths: 0 },
  };
}

/**
 * AU2, the cap: the most voices at once in an hour of the engine on a false context. One runs through the jungle and the
 * volcano, clicks each 0.25 s, edits 32,768 blocks each 10 s and splashes each 5 s, among the places' loose sounds.
 */
metricTest('AU2', ['value'], async () => {
  const audio = createFalseAudio();
  const engine = createSoundEngine({ rand: createRand(1), stored: () => {}, changed: () => {}, context: () => audio.context });
  const refs = [...unitRefs('blocks'), ...LOUD.flatMap((u) => unitRefs(u))];
  for (const ref of refs) engine.load(ref, soundOf(ref));
  for (let i = 0; i < refs.length && !refs.every((ref) => engine.has(ref)); i++) engine.frame();
  engine.resume();
  await new Promise((done) => { setImmediate(done); });
  expect(engine.state).toBe('running');

  const scene: Scene = { weight: new Float32Array(UNITS.length), wanted: new Uint8Array(UNITS.length), warmNight: 1, tunnel: 0, cave: 0 };
  const feet = createFeetTracker();
  const body: FeetInput = { x: 0, y: 64, z: 0, onGround: true, medium: 0, placed: 0, snapPending: false, walking: true, moving: true };
  const ground: At = () => GRASS_BLOCK;
  const unread: At = () => { throw new Error('the generated value is not needed'); };
  const clicks = [batch(1, false), batch(1, true)], boxes = [batch(BOX, false), batch(BOX, true)];
  const editRand = createRand(2);
  const play = (ask: SoundAsk): void => { engine.play(ask); };
  const edit = ({ edits, out }: ReturnType<typeof batch>): void => editSounds(edits, out, unread, editRand).forEach(play);
  const sources = (audio.context as unknown as FalseContext).made;

  let most = 0, played = 0;
  const silent: number[] = [];
  for (let minute = 0; minute < MINUTES; minute++) {
    for (const [i, u] of LOUD.entries()) scene.weight[UNITS.indexOf(u)] = i === minute % LOUD.length ? 1 : 0;
    engine.setScene(scene);
    for (let f = 0; f < MINUTE; f++) {
      body.x += RUN / FPS;
      const step = feet.frame(body, ground, audio.context.currentTime);
      if (step !== null) play(step);
      if (f % (SECOND / 4) === 0) edit(clicks[f / (SECOND / 4) % 2]!);
      if (f % (10 * SECOND) === 0) edit(boxes[f / (10 * SECOND) % 2]!);
      if (f % (5 * SECOND) === 0) play({ key: 'fluid.water.splash', gainDb: 0, delayS: 0, cutS: 0 });
      engine.frame();
      most = Math.max(most, engine.counts().voices);
      audio.advance(1 / FPS);
      // The false context keeps every source it made, and looks through them all.
      if (f % SECOND === 0) sources.splice(0, sources.length, ...sources.filter((s) => s.live));
    }
    const now = engine.counts().played;
    if (now <= played) silent.push(minute);
    played = now;
  }
  engine.stop();
  expect.soft(most, 'voices at the busiest moment').toBeGreaterThanOrEqual(BUSY);
  expect.soft(silent, 'minutes in which no effect played').toEqual([]);
  return { value: most };
});

/**
 * AU4, the sound under the feet: the share of the block states but air that have a sound, a step for those one can walk
 * on or climb, a break and a place for the others. A state without a set counts as silent.
 */
metricTest('AU4', ['value'], () => {
  const silent: string[] = [];
  let states = 0;
  for (let s = 0; s < REGISTRY.stateCount; s++) {
    if (s === AIR) continue;
    states++;
    const set = SOUND_SETS[STATE_SET[s]!];
    const acts: readonly BlockAct[] = STATE_STEPS[s] === 1 ? ['step'] : ['break', 'place'];
    if (set === undefined || !acts.every((act) => variantsOf(BLOCK_KEY[set][act]) > 0)) silent.push(`${REGISTRY.TYPE_NAMES[REGISTRY.STATE_TYPE[s]!]} (${s})`);
  }
  expect.soft(silent, 'states without a sound').toEqual([]);
  return { value: (states - silent.length) / states };
});
