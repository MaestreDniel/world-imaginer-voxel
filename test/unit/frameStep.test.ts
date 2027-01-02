import { PerspectiveCamera } from 'three';
import { describe, expect, test } from 'vitest';
import { MEDIUM } from '../../src/core/params/graphicsPresets';
import { createCoordinatorCounts, type CoordinatorCounts } from '../../src/engine/coordinator';
import { createThrottle, type Throttle } from '../../src/engine/throttle';
import { createUploadBudget } from '../../src/engine/uploadBudget';
import { SPEED_DEFAULT, type FlyState } from '../../src/player/fly';
import type { Action } from '../../src/player/keymap';
import { packRevealEntry } from '../../src/core/revealEntry';
import { castRay, createRayHit } from '../../src/player/raycast';
import { createFloatingOrigin } from '../../src/render/floatingOrigin';
import { createRevealManager, type RevealManager } from '../../src/render/reveal';
import { createFpsLimiter, type FpsCap } from '../../src/render/fpsLimiter';
import { createFrameClock } from '../../src/ui/world/frameNotice';
import {
  createFrameStep, displayInterval, eyeFluidAt, eyeSkyLight, MAX_STEP_S, NIGHT_VISION_EASE_S, SECONDS_WRAP, type FrameStepDeps,
} from '../../src/ui/world/frameStep';
import { createTeleport } from '../../src/ui/world/teleport';
import { CURRENT_PUSH, EYE, WATER_DRAG, createWalkState, type WalkState } from '../../src/player/walk';
import { FLUID_LAVA, FLUID_WATER, LAVA_SOURCE, NO_FLUID, packFluid, WATER_SOURCE } from '../../src/world/blocks/fluid';
import { AIR, GLASS, STONE } from '../../src/world/blocks/index';
import type { VoxelStore } from '../../src/world/store/store';
import { revealPayload } from './fixtures/payloads';

const HZ60 = 1000 / 60;

interface Rig {
  readonly step: { tick(now: number): void };
  readonly log: string[];
  readonly counts: CoordinatorCounts;
  readonly throttle: Throttle;
  readonly pushes: Array<[frameMs: number, generating: boolean, intervalMs: number]>;
  readonly state: FrameStepDeps['state'];
  readonly fly: FlyState;
  readonly walk: WalkState;
  light: number;
  /** The fluid byte the store holds at each voxel (none by default), and whether every column is Published. */
  fluid: (bx: number, by: number, bz: number) => number;
  published: boolean;
  readonly frames: number[];
  /** `eyeFluid` as each rendered frame saw it. */
  readonly fluids: number[];
  readonly rendered: number[];
  generating: boolean;
  /** The store the frame step was given, and each reader `aim` received. */
  readonly store: FrameStepDeps['store'];
  readonly aimReads: unknown[];
  /** `fly.z` when `coordinator.update` ran: the motion step came first. */
  readonly zAtUpdate: number[];
  /**
   * The bench's clock (`timing.now`), ms, advanced by the fakes: `held` 2, each walk-step read 1, `aim` 3; `update` 100,
   * `pump` 50, `drain` 10, `lightAt` 7 and `frame` 25 (outside the timed span). `timed` the spans `timing.record` got.
   */
  ms: number;
  readonly timed: number[];
  /** The store's view-free reads (`blockAt`, `fluidAt`, `publishedAt`): the walk step's and the eye's fluid. */
  reads: number;
  /** `reads` when `aim` ran: the walk step's reads alone (the eye's fluid is read after `aim`). */
  readsAtAim: number;
  /** The night-vision setting the frame step eases toward (SP6a spec §6.2). */
  nightVision: boolean;
}

/** A frame step over fakes: every call it makes is logged in order; the clock, limiter and throttle are real. */
function rig(o: { cap?: FpsCap; max?: number; y?: number; held?: Action[]; paused?: () => boolean; fatalInUpdate?: () => boolean; hooks?: boolean; mode?: FlyState['mode']; timing?: boolean; timeSpeed?: number; reveal?: Pick<RevealManager, 'fluidAt'>; carried?: () => boolean; listen?: (read: unknown, state: FrameStepDeps['state']) => void } = {}): Rig {
  const log: string[] = [];
  const counts = createCoordinatorCounts();
  const throttle = createThrottle({ max: o.max ?? 3 });
  const pushes: Rig['pushes'] = [];
  const fly: FlyState = { x: 8, y: o.y ?? 100, z: 8, yaw: 0, pitch: 0, vx: 0, vy: 0, vz: 0, speed: SPEED_DEFAULT, mode: o.mode ?? 'fly' };
  const walk = createWalkState();
  const state = { t: 0.1, brightness: 0.5, eyeSky: 15, rd: 12, fogBand: MEDIUM.fogBand, nightVision: 0, seconds: 0, eyeFluid: 0, stepS: -1 };
  const held: ReadonlySet<Action> = new Set(o.held ?? []);
  const origin = createFloatingOrigin(0, 0, 0);
  // The page's `stopped` flag, set by `update` when it raises a fatal synchronously (the page's failAfterReveal).
  let stopped = false;
  const r: Rig = {
    step: null as unknown as Rig['step'],
    log, counts, throttle, pushes, state, fly, walk,
    light: 0xa0,
    fluid: () => NO_FLUID,
    published: true,
    frames: [],
    fluids: [],
    rendered: [],
    generating: false,
    store: null as unknown as FrameStepDeps['store'],
    aimReads: [],
    zAtUpdate: [],
    ms: 0,
    timed: [],
    reads: 0,
    readsAtAim: 0,
    nightVision: false,
  };
  const store: FrameStepDeps['store'] = {
    enterRead: () => { log.push('enterRead'); },
    exitRead: () => { log.push('exitRead'); },
    lightAt: (bx, by, bz) => {
      log.push(`lightAt ${bx},${by},${bz}`);
      r.ms += 7;
      return r.light;
    },
    drain: () => {
      log.push('drain');
      r.ms += 10;
      return 0;
    },
    // Air everywhere, no fluid and every column Published unless the case says otherwise (the walk step's and the
    // eye's view-free reads, logged once per run of reads).
    blockAt: () => { readLog(); return AIR; },
    fluidAt: (bx, by, bz) => { readLog(); return r.fluid(bx, by, bz); },
    publishedAt: () => { readLog(); return r.published; },
    heightAt: () => null,
  };
  function readLog(): void {
    r.reads++;
    r.ms += 1;
    if (log.at(-1) !== 'read') log.push('read');
  }
  (r as { store: FrameStepDeps['store'] }).store = store;
  const deps: FrameStepDeps = {
    fly,
    walk,
    held: () => {
      r.ms += 2;
      return held;
    },
    paused: o.paused ?? (() => false),
    // The page's pointer lock (SP7e spec §8), when the case gives one.
    ...(o.carried === undefined ? {} : { carried: o.carried }),
    stopped: () => stopped,
    clock: createFrameClock(createFpsLimiter(o.cap ?? 0), { push() {} }, 0),
    coordinator: {
      update: () => {
        log.push('update');
        r.ms += 100;
        r.zAtUpdate.push(fly.z);
        if (o.fatalInUpdate?.() === true) stopped = true;
      },
      counts: (out) => {
        if (o.hooks === true) log.push(out === counts ? 'counts' : 'counts (another object)');
        out.T.inFlight = r.generating ? 1 : 0;
        out.cx = 3;
        out.cz = -4;
        out.yawDeg = 90;
        return out;
      },
    },
    counts,
    throttle: {
      push: (frameMs, generating, intervalMs) => {
        pushes.push([frameMs, generating, intervalMs]);
        throttle.push(frameMs, generating, intervalMs);
      },
      cap: () => throttle.cap(),
      setMax: (n) => throttle.setMax(n),
      get max() { return throttle.max; },
    },
    budget: createUploadBudget(2, 32, () => 0),
    sections: {
      pump: (_gate, cx, cz, yawDeg) => {
        log.push(`pump ${cx},${cz},${yawDeg}`);
        r.ms += 50;
        return 0;
      },
    },
    world: {
      origin: {
        get x() { return origin.x; },
        get y() { return origin.y; },
        get z() { return origin.z; },
        update: (x: number, y: number, z: number) => {
          log.push('origin');
          return origin.update(x, y, z);
        },
      },
      camera: new PerspectiveCamera(),
      frame: (s: FrameStepDeps['state']) => {
        log.push('frame');
        r.ms += 25;
        r.frames.push(s.eyeSky);
        r.fluids.push(s.eyeFluid);
      },
      sections: { setOrigin: () => { log.push('setOrigin'); } },
    } as unknown as FrameStepDeps['world'],
    store,
    // The reveal manager masking the fluid read (SP7b spec §7, D8), when the case gives one.
    reveal: o.reveal ?? null,
    // The page's aim (SP5a spec §3.5): the DDA, the queued clicks and the outline, inside the second read section.
    aim: (read, paused) => {
      log.push(paused ? 'aim paused' : 'aim');
      r.aimReads.push(read);
      r.readsAtAim = r.reads;
      r.ms += 3;
    },
    state,
    timeSpeed: () => o.timeSpeed ?? 1,
    fogStep: () => 12,
    nightVision: () => r.nightVision,
    onRendered: (dt) => { r.rendered.push(dt); },
    // The sound's listener (SP8c1 spec §6), when the case gives one.
    ...(o.listen === undefined ? {} : { listen: (read: unknown) => { log.push('listen'); o.listen!(read, state); } }),
    // The page's apply control and aux policy (SP4c spec §4.3, §6.2), logged when the case asks for them.
    beforeUpdate: () => { if (o.hooks === true) log.push('beforeUpdate'); },
    afterCounts: (c) => { if (o.hooks === true) log.push(c === counts ? 'afterCounts' : 'afterCounts (another object)'); },
    // The bench's main-thread timing (SP5a spec §6.2, `mainP95Ms`), when the case asks for it.
    ...(o.timing === true ? { timing: { now: () => r.ms, record: (ms: number) => { r.timed.push(ms); } } } : {}),
  };
  (r as { step: Rig['step'] }).step = createFrameStep(deps);
  return r;
}

describe('createFrameStep (SP4b spec §7.2)', () => {
  test('update runs on every tick, pump and render only on rendered ticks (a 30 fps cap at 60 Hz renders every other tick)', () => {
    const r = rig({ cap: 30 });
    const perTick: Array<[updates: number, pumps: number, frames: number]> = [];
    for (let i = 1; i <= 60; i++) {
      r.log.length = 0;
      r.step.tick(i * HZ60);
      perTick.push([
        r.log.filter((l) => l === 'update').length,
        r.log.filter((l) => l.startsWith('pump')).length,
        r.log.filter((l) => l === 'frame').length,
      ]);
    }
    expect(perTick.every(([u]) => u === 1)).toBe(true);
    // The limiter's first tick renders, then every other one: 30 of 60.
    expect(perTick.map(([, p, f]) => (p === 1 && f === 1 ? 1 : p === 0 && f === 0 ? 0 : -1))).toEqual(
      Array.from({ length: 60 }, (_, i) => (i % 2 === 0 ? 1 : 0)),
    );
    expect(r.rendered).toHaveLength(30);
    expect(r.rendered.slice(1).every((dt) => Math.abs(dt - 2 * HZ60) < 1e-6)).toBe(true);
  });

  test('the order on a rendered tick: update, pump, origin, drain, aim, eye light and eye fluid inside one read section, render', () => {
    const r = rig();
    r.step.tick(HZ60);
    // The pump reads the last rebuild's centre and yaw from the counts the coordinator just wrote.
    expect(r.log).toEqual(['update', 'pump 3,-4,90', 'origin', 'drain', 'enterRead', 'aim', 'lightAt 8,100,8', 'read', 'exitRead', 'frame']);
  });

  test('the tick order: motion, update, counts, uploads, origin, drain, then one read section holding `aim`, the eye light and the eye fluid, then `world.frame` (SP5a spec §3.5)', () => {
    const r = rig({ held: ['forward'], hooks: true });
    r.step.tick(HZ60);
    // Yaw 0 faces −z: the fly step moved the camera before the coordinator's update.
    expect(r.zAtUpdate).toHaveLength(1);
    expect(r.zAtUpdate[0]!).toBeLessThan(8);
    expect(r.log).toEqual([
      'beforeUpdate', 'update', 'counts', 'afterCounts', 'pump 3,-4,90', 'origin', 'drain',
      'enterRead', 'aim', `lightAt 8,100,${Math.floor(r.fly.z)}`, 'read', 'exitRead', 'frame',
    ]);
    // aim reads through the frame's store, inside its read section.
    expect(r.aimReads).toEqual([r.store]);
  });

  test('the sound listens once a rendered frame, last in the second read section, through the masked reader and after `eyeFluid` is written (SP8c1 spec §6)', () => {
    const heard: Array<[fluid: number, through: number]> = [];
    const r = rig({
      cap: 30, reveal: { fluidAt: (_x, _y, _z, byte) => byte },
      listen: (read, state) => heard.push([state.eyeFluid, (read as { fluidAt(x: number, y: number, z: number): number }).fluidAt(8, 100, 8)]),
    });
    r.fluid = () => WATER_SOURCE;
    r.fly.y = 100.5;
    r.step.tick(HZ60);
    expect(r.log.slice(r.log.indexOf('enterRead'))).toEqual(['enterRead', 'aim', 'lightAt 8,100,8', 'read', 'listen', 'read', 'exitRead', 'frame']);
    expect(heard).toEqual([[FLUID_WATER, WATER_SOURCE]]);
    r.step.tick(2 * HZ60); // skipped by the limiter
    expect(heard).toHaveLength(1);
  });

  test('paused: `aim` called with `paused` true (the page hides the outline); a skipped tick: `aim` not called (SP5a spec §3.5)', () => {
    let paused = false;
    const r = rig({ cap: 30, paused: () => paused });
    const perTick: string[][] = [];
    for (let i = 1; i <= 4; i++) {
      if (i === 3) paused = true;
      r.log.length = 0;
      r.step.tick(i * HZ60);
      perTick.push(r.log.filter((l) => l.startsWith('aim')));
    }
    // A 30 fps cap at 60 Hz renders ticks 1 and 3: the frame keeps rendering behind the help, with aim told it is paused.
    expect(perTick).toEqual([['aim'], [], ['aim paused'], []]);
    expect(r.rendered).toHaveLength(2);
  });

  test('a fatal that update raises synchronously ends the tick there: no counts, pump, origin, drain, eye light or render (Task 21 review M1)', () => {
    let fatal = false;
    const r = rig({ fatalInUpdate: () => fatal });
    r.step.tick(HZ60);
    expect(r.log).toContain('frame');
    const counts = { cx: r.counts.cx, cz: r.counts.cz };
    // The page's failAfterReveal has disposed the coordinator, the pool and the renderer inside update.
    fatal = true;
    r.log.length = 0;
    r.counts.cx = -99;
    r.step.tick(2 * HZ60);
    expect(r.log).toEqual(['update']);
    expect(r.counts.cx).toBe(-99);
    expect(r.rendered).toHaveLength(1);
    expect(r.frames).toHaveLength(1);
    expect(counts).toEqual({ cx: 3, cz: -4 });
  });

  test('beforeUpdate runs before coordinator.update and afterCounts after counts, on every tick, rendered or not (SP4c spec §4.3, §6.2)', () => {
    const r = rig({ cap: 30, hooks: true });
    const heads: string[][] = [];
    const rendered: boolean[] = [];
    for (let i = 1; i <= 4; i++) {
      r.log.length = 0;
      r.step.tick(i * HZ60);
      heads.push(r.log.slice(0, 4));
      rendered.push(r.log.includes('frame'));
    }
    // A 30 fps cap at 60 Hz renders every other tick; the hooks run on all four, with the page's one counts object.
    expect(rendered).toEqual([true, false, true, false]);
    expect(heads).toEqual(Array.from({ length: 4 }, () => ['beforeUpdate', 'update', 'counts', 'afterCounts']));
  });

  test('a fatal in update ends the tick before counts: afterCounts does not run', () => {
    const r = rig({ hooks: true, fatalInUpdate: () => true });
    r.step.tick(HZ60);
    expect(r.log).toEqual(['beforeUpdate', 'update']);
  });

  test('a far move rebases the origin and moves the sections, between the pump and the drain', () => {
    const r = rig();
    r.fly.x = 5000;
    r.step.tick(HZ60);
    expect(r.log.slice(0, 5)).toEqual(['update', 'pump 3,-4,90', 'origin', 'setOrigin', 'drain']);
  });

  test('with `lightAt` −1 the eye light keeps its last value (6); 15 after a teleport; a Published column\'s light is read as today (SP4c spec §3.4, D13)', async () => {
    const r = rig();
    r.light = 0x6a;
    r.step.tick(HZ60);
    // The camera's column freed by an Apply, or not yet generated: the last value stays.
    r.light = -1;
    r.step.tick(2 * HZ60);
    r.step.tick(3 * HZ60);
    expect(r.frames).toEqual([6, 6, 6]);
    // A teleport resets it to 15 (open sky, 24 blocks above the surface); the new place is not Published yet.
    const tp = createTeleport({
      pool: { landing: () => Promise.resolve({ surface: 64, water: -Infinity }) },
      fly: r.fly,
      state: r.state,
      onArrive: () => {},
      onFail: () => {},
    });
    await expect(tp.go(5000, -3000)).resolves.toBe(true);
    r.step.tick(4 * HZ60);
    expect(r.frames.at(-1)).toBe(15);
    expect(r.log.filter((l) => l.startsWith('lightAt')).at(-1)).toBe('lightAt 5000,88,-3000');
    // Once Published, the column's light is read as today (>> 4).
    r.light = 0xa0;
    r.step.tick(5 * HZ60);
    expect(r.frames.at(-1)).toBe(10);
  });

  test('eyeSkyLight returns `last` for a −1 and the light >> 4 otherwise', () => {
    expect(eyeSkyLight({ lightAt: () => -1 }, 0.5, 70, 0.5, 6)).toBe(6);
    expect(eyeSkyLight({ lightAt: () => -1 }, 0.5, 70, 0.5, 15)).toBe(15);
    expect(eyeSkyLight({ lightAt: () => 0x3f }, 0.5, 70, 0.5, 6)).toBe(3);
  });

  test('above y 319 the eye reads sky 15 without a lightAt call (it would throw); below −64 it reads 0', () => {
    const above = rig({ y: 320.5 });
    above.step.tick(HZ60);
    expect(above.frames).toEqual([15]);
    expect(above.log.some((l) => l.startsWith('lightAt'))).toBe(false);
    // The fly bounds keep the camera at y ≥ −64, so the lower branch is the helper's alone.
    const throws = { lightAt: (): number => { throw new RangeError('outside'); } };
    expect(eyeSkyLight(throws, 0.5, -64.5, 0.5, 7)).toBe(0);
    expect(eyeSkyLight(throws, 0.5, 320, 0.5, 7)).toBe(15);
    expect(eyeSkyLight({ lightAt: (bx, by, bz) => (bx === -1 && by === -64 && bz === 3 ? 0xf3 : 0) }, -0.5, -63.5, 3.9, 7)).toBe(15);
  });

  test('eyeFluidAt: the eye is in a fluid only below its surface height, 1 with the same fluid above or falling (SP7a spec §8, D29; Review Focus 3)', () => {
    /** `here` at (0, 64, 0) and `above` at (0, 65, 0), no fluid elsewhere, the block `ceiling` at (0, 65, 0), every column Published. */
    const at = (here: number, above: number = NO_FLUID, ceiling: number = AIR) => ({
      fluidAt: (bx: number, by: number, bz: number) => (bx !== 0 || bz !== 0 ? NO_FLUID : by === 64 ? here : by === 65 ? above : NO_FLUID),
      blockAt: (bx: number, by: number, bz: number) => (bx === 0 && by === 65 && bz === 0 ? ceiling : AIR),
      publishedAt: () => true,
    });
    // A source, h 8/9 ≈ 0.889.
    expect(eyeFluidAt(at(WATER_SOURCE), 0.5, 64.85, 0.5, 0)).toBe(1);
    expect(eyeFluidAt(at(WATER_SOURCE), 0.5, 64.95, 0.5, 0)).toBe(0);
    // A level-3 voxel, h 5/9.
    expect(eyeFluidAt(at(packFluid(FLUID_WATER, 3)), 0.5, 64.5, 0.5, 0)).toBe(1);
    expect(eyeFluidAt(at(packFluid(FLUID_WATER, 3)), 0.5, 64.6, 0.5, 0)).toBe(0);
    // A falling voxel, and a voxel with water above: h 1.
    expect(eyeFluidAt(at(packFluid(FLUID_WATER, 1, true)), 0.5, 64.99, 0.5, 0)).toBe(1);
    expect(eyeFluidAt(at(WATER_SOURCE, packFluid(FLUID_WATER, 2)), 0.5, 64.99, 0.5, 0)).toBe(1);
    // Lava above is not the same fluid: the source keeps its 8/9.
    expect(eyeFluidAt(at(WATER_SOURCE, LAVA_SOURCE), 0.5, 64.95, 0.5, 0)).toBe(0);
    // Lava level 2, h 6/9.
    expect(eyeFluidAt(at(packFluid(FLUID_LAVA, 2)), 0.5, 64.6, 0.5, 0)).toBe(2);
    expect(eyeFluidAt(at(packFluid(FLUID_LAVA, 2)), 0.5, 64.7, 0.5, 0)).toBe(0);
    // Dry air in a Published column: none, whatever the last value.
    expect(eyeFluidAt(at(NO_FLUID), 0.5, 64.5, 0.5, 2)).toBe(0);
  });

  test('eyeFluidAt: a source under stone is full height (ceiling-full, SP7b spec §9.2, D11), as the mesh draws it; a flowing level under stone keeps its height', () => {
    const at = (here: number, ceiling: number) => ({
      fluidAt: (bx: number, by: number, bz: number) => (bx === 0 && by === 64 && bz === 0 ? here : NO_FLUID),
      blockAt: (bx: number, by: number, bz: number) => (bx === 0 && by === 65 && bz === 0 ? ceiling : AIR),
      publishedAt: () => true,
    });
    // The eye at y + 0.95 in a source: water under stone (h 1), none under air (h 8/9, as before).
    expect(eyeFluidAt(at(WATER_SOURCE, STONE), 0.5, 64.95, 0.5, 0)).toBe(1);
    expect(eyeFluidAt(at(WATER_SOURCE, AIR), 0.5, 64.95, 0.5, 0)).toBe(0);
    expect(eyeFluidAt(at(LAVA_SOURCE, STONE), 0.5, 64.95, 0.5, 0)).toBe(2);
    // Glass does not occlude (not PASS opaque); a level-3 voxel under stone keeps 5/9.
    expect(eyeFluidAt(at(WATER_SOURCE, GLASS), 0.5, 64.95, 0.5, 0)).toBe(0);
    expect(eyeFluidAt(at(packFluid(FLUID_WATER, 3), STONE), 0.5, 64.6, 0.5, 0)).toBe(0);
  });

  test('eyeFluidAt: 0 above y 319 and below −64 without a read; `last` for a column not Published (SP7a spec §8)', () => {
    const throws = {
      fluidAt: (): number => { throw new RangeError('outside'); }, blockAt: (): number => { throw new RangeError('outside'); },
      publishedAt: (): boolean => { throw new RangeError('outside'); },
    };
    expect(eyeFluidAt(throws, 0.5, 320, 0.5, 1)).toBe(0);
    expect(eyeFluidAt(throws, 0.5, -64.5, 0.5, 2)).toBe(0);
    // The top voxel reads, with nothing above it to read.
    const top = {
      fluidAt: (_bx: number, by: number): number => {
        if (by > 319) throw new RangeError('outside');
        return by === 319 ? WATER_SOURCE : NO_FLUID;
      },
      blockAt: (): number => { throw new RangeError('outside'); },
      publishedAt: () => true,
    };
    expect(eyeFluidAt(top, 0.5, 319.5, 0.5, 0)).toBe(1);
    // The camera's column freed by an Apply, or not yet generated (`fluidAt` 0): the last value stays.
    const unpublished = { fluidAt: () => NO_FLUID, blockAt: () => -1, publishedAt: () => false };
    expect(eyeFluidAt(unpublished, 0.5, 64.5, 0.5, 1)).toBe(1);
    expect(eyeFluidAt(unpublished, 0.5, 64.5, 0.5, 2)).toBe(2);
    expect(eyeFluidAt(unpublished, 0.5, 64.5, 0.5, 0)).toBe(0);
  });

  test('a scripted eye moving +0.01 per frame from y + 0.80 to y + 0.95 in a source: `eyeFluid` changes once, at the first frame above 8/9 (Review Focus 3)', () => {
    const r = rig({ y: 64.8 });
    r.fluid = (bx, by, bz) => (bx === 8 && by === 64 && bz === 8 ? WATER_SOURCE : NO_FLUID);
    const ys: number[] = [];
    for (let i = 0; i <= 15; i++) {
      r.fly.y = 64 + (80 + i) / 100;
      ys.push(r.fly.y);
      r.step.tick((i + 1) * HZ60);
    }
    expect(r.fluids).toHaveLength(16);
    const changes = r.fluids.flatMap((f, i) => (i > 0 && f !== r.fluids[i - 1] ? [i] : []));
    expect(changes).toHaveLength(1);
    expect(r.fluids[0]).toBe(1);
    expect(r.fluids.at(-1)).toBe(0);
    // The change lands on the first frame whose eye is above the source's surface.
    expect(ys[changes[0]!]! - 64).toBeGreaterThan(8 / 9);
    expect(ys[changes[0]! - 1]! - 64).toBeLessThan(8 / 9);
    expect(r.state.eyeFluid).toBe(0);
  });

  test('the frame step keeps the last `eyeFluid` while the eye\'s column is not Published; a teleport resets it to 0', async () => {
    const r = rig({ y: 64.5 });
    r.fluid = (bx, by, bz) => (bx === 8 && by === 64 && bz === 8 ? LAVA_SOURCE : NO_FLUID);
    r.step.tick(HZ60);
    // The column freed: `fluidAt` reads 0, and the eye stays in the lava.
    r.fluid = () => NO_FLUID;
    r.published = false;
    r.step.tick(2 * HZ60);
    expect(r.fluids).toEqual([2, 2]);
    const tp = createTeleport({
      pool: { landing: () => Promise.resolve({ surface: 64, water: -Infinity }) },
      fly: r.fly,
      state: r.state,
      onArrive: () => {},
      onFail: () => {},
    });
    await expect(tp.go(5000, -3000)).resolves.toBe(true);
    expect(r.state.eyeFluid).toBe(0);
    r.step.tick(3 * HZ60);
    expect(r.fluids.at(-1)).toBe(0);
  });

  test('the masked reader (SP7b spec §7, D8): the eye inside an unrevealed fall reads `eyeFluid` 0 and aim\'s DDA passes through it; seen, both meet the water', () => {
    // A falling column at (8, 60 … 69, 8), listed in column (0, 0) at hop 69 − y for its own spring, which stays unseen
    // (the manager never live) until `openDisc` sets it done.
    const FALLING = packFluid(FLUID_WATER, 0, true);
    const m = createRevealManager({ backend: { writeQuads: () => true }, remesh: () => true, simDistance: () => 6, rd: () => 12 });
    const p = revealPayload(0, 0, [], [], [], [4]);
    m.staged({ ...p, revealVoxels: Uint32Array.from({ length: 10 }, (_, i) => packRevealEntry((60 + i + 64) * 256 + 8 * 16 + 8, 9 - i, 4)) });
    m.shown(0, 0);
    const r = rig({ y: 64.5, reveal: m });
    r.fluid = (bx, by, bz) => (bx === 8 && bz === 8 && by >= 60 && by < 70 ? FALLING : NO_FLUID);
    r.step.tick(HZ60);
    expect(r.fluids).toEqual([0]);
    // aim reads through the masked reader: its DDA (fluid mode, straight down from the eye) passes through the fall,
    // which the store's own reads stop in at the eye's voxel.
    const read = r.aimReads[0] as Pick<VoxelStore, 'blockAt' | 'fluidAt'>;
    expect(read).not.toBe(r.store);
    const down = (via: Pick<VoxelStore, 'blockAt' | 'fluidAt'>) => castRay(via, 8.5, 64.5, 8.5, 0, -1, 0, 10, 'fluid', createRayHit());
    expect(down(read).hit).toBe(false);
    expect(down(r.store)).toMatchObject({ hit: true, x: 8, y: 64, z: 8 });
    m.openDisc();
    r.step.tick(2 * HZ60);
    expect(r.fluids).toEqual([0, 1]);
    expect(r.aimReads[1]).toBe(read);
    expect(down(read)).toMatchObject({ hit: true, x: 8, y: 64, z: 8 });
  });

  test('the time advances by the rendered delta and the fog RD comes from fogStep on rendered ticks', () => {
    const r = rig();
    const t0 = r.state.t;
    r.step.tick(1000);
    // ×1: 1 s of a 20-minute day.
    expect(r.state.t - t0).toBeCloseTo(1000 / 1_200_000, 12);
    expect(r.state.rd).toBe(12);
  });

  test('the water clock: state.seconds advances by the rendered delta, on rendered ticks only, and wraps from 3,599.99 to 0 (SP7a spec §7)', () => {
    const r = rig({ cap: 30 });
    const seen: number[] = [];
    for (let i = 1; i <= 20; i++) {
      r.step.tick(i * HZ60);
      seen.push(r.state.seconds);
    }
    // Every rendered frame adds its delta in seconds; a skipped tick leaves it.
    expect(r.rendered.length).toBeGreaterThan(5);
    expect(r.state.seconds).toBeCloseTo(r.rendered.reduce((a, b) => a + b, 0) / 1000, 9);
    expect(new Set(seen).size).toBe(r.rendered.length);
    // The clock runs with the time of day fixed too (×0): the ripples do not stop with it.
    expect(SECONDS_WRAP).toBe(3600);
    const w = rig({ timeSpeed: 0 });
    const t0 = w.state.t;
    w.state.seconds = 3599.99;
    w.step.tick(10);
    expect(w.rendered).toEqual([10]);
    expect(w.state.t).toBe(t0);
    expect(w.state.seconds).toBeGreaterThanOrEqual(0);
    expect(w.state.seconds).toBeLessThan(1e-9);
    w.step.tick(1010);
    expect(w.state.seconds).toBeCloseTo(1, 9);
  });

  test('the reveal\'s step (SP7b spec §4.5, D22; the plan\'s Spec correction 6): a rendered tick writes state.stepS = min(dt / 1000, MAX_STEP_S) of the rendered delta, 30,000 ms after the last rendered frame 0.25; a skipped tick 0', () => {
    const r = rig();
    r.step.tick(10);
    expect(r.state.stepS).toBeCloseTo(0.01, 12);
    r.step.tick(30_010);
    expect(r.rendered.at(-1)).toBe(30_000);
    expect(r.state.stepS).toBe(MAX_STEP_S);
    expect(MAX_STEP_S).toBe(0.25);
    const capped = rig({ cap: 30 });
    let skipped = 0;
    for (let i = 1; i <= 20; i++) {
      const before = capped.rendered.length;
      capped.step.tick(i * HZ60);
      if (capped.rendered.length === before) {
        skipped++;
        expect(capped.state.stepS).toBe(0);
      } else {
        expect(capped.state.stepS).toBeCloseTo(capped.rendered.at(-1)! / 1000, 12);
      }
    }
    expect(skipped).toBeGreaterThan(5);
  });

  test('a 60 fps cap at a 240 Hz tick rate: each rendered frame writes stepS ≈ 0.0167 s, the time since the last rendered frame, not the 4.17 ms since the last tick; a paused rendered tick still writes its step (a drawn frame)', () => {
    const r = rig({ cap: 60 });
    const steps: number[] = [];
    for (let i = 1; i <= 480; i++) {
      const before = r.rendered.length;
      r.step.tick(i * (1000 / 240));
      if (i > 240 && r.rendered.length > before) steps.push(r.state.stepS);
    }
    expect(steps.length).toBeGreaterThan(50);
    expect(steps.length).toBeLessThan(70);
    const mean = steps.reduce((a, b) => a + b, 0) / steps.length;
    expect(mean).toBeCloseTo(1 / 60, 3);
    for (const s of steps) expect(s).toBeGreaterThan(2 / 240);
    const p = rig({ paused: () => true });
    p.step.tick(10);
    p.step.tick(110);
    expect(p.rendered).toEqual([10, 100]);
    expect(p.state.stepS).toBeCloseTo(0.1, 12);
  });

  test('night vision eases toward the setting by the rendered delta over NIGHT_VISION_EASE_S, on rendered ticks only (SP6a spec §6.2)', () => {
    const r = rig({ cap: 30 });
    const nv: number[] = [];
    r.nightVision = true;
    for (let i = 1; i <= 40; i++) {
      r.step.tick(i * HZ60);
      nv.push(r.state.nightVision);
    }
    // Under the cap of 30 every other tick renders, each with 33.3 ms: 9 rendered frames reach 1 (0.3 s).
    expect(NIGHT_VISION_EASE_S).toBe(0.3);
    const rendered = r.rendered.length;
    expect(rendered).toBeGreaterThan(9);
    expect(nv.at(-1)).toBe(1);
    // It only moves on a rendered tick, by dt / 300 ms.
    let k = 0;
    for (let i = 0; i < nv.length; i++) {
      const prev = i === 0 ? 0 : nv[i - 1]!;
      if (nv[i] !== prev) {
        expect(nv[i]! - prev).toBeCloseTo(Math.min(1 - prev, r.rendered[k]! / 300), 9);
        k++;
      }
    }
    expect(k).toBeGreaterThan(0);
    r.nightVision = false;
    for (let i = 41; i <= 80; i++) r.step.tick(i * HZ60);
    expect(r.state.nightVision).toBe(0);
  });

  test('Review Focus 1: with the FPS cap at 30 and 16.667 ms ticks for 600 ticks with generation in flight, the throttle is fed 16.667 ms on every tick and genCap stays at its maximum', () => {
    const r = rig({ cap: 30, max: 5 });
    r.generating = true;
    for (let i = 1; i <= 600; i++) r.step.tick(i * HZ60);
    expect(r.pushes).toHaveLength(600);
    expect(r.pushes.every(([ms]) => Math.abs(ms - HZ60) < 1e-6)).toBe(true);
    expect(r.pushes.every(([, , interval]) => Math.abs(interval - HZ60) < 1e-6)).toBe(true);
    // The first push reads the previous tick's counts (none yet); every later one sees generation in flight.
    expect(r.pushes.slice(1).every(([, gen]) => gen)).toBe(true);
    expect(r.throttle.cap()).toBe(5);
    // Fed the rendered frames' 33.3 ms instead, the throttle would drop to 1.
    const t = createThrottle({ max: 5 });
    for (let i = 0; i < 600; i++) t.push(2 * HZ60, true, HZ60);
    expect(t.cap()).toBe(1);
  });
});

describe('the display interval from on-time frames (rulings R13, R16)', () => {
  const HZ144 = 1000 / 144;
  const near = (a: number, b: number): boolean => Math.abs(a - b) < 1e-6;

  test('steady 33.3 ms frames after a 60 Hz history with generation in flight drop genCap to 1: the interval stays 16.667 ms', () => {
    const r = rig({ max: 5 });
    r.generating = true;
    let now = 0;
    for (let i = 0; i < 240; i++) r.step.tick((now += HZ60));
    expect(r.throttle.cap()).toBe(5);
    const from = r.pushes.length;
    // Every frame two intervals long: a rolling median would follow them and read them as on time (UI-1).
    for (let i = 0; i < 200; i++) r.step.tick((now += 2 * HZ60));
    expect(r.pushes.slice(from).every(([ms, , interval]) => near(interval, HZ60) && near(ms, 2 * HZ60))).toBe(true);
    expect(r.throttle.cap()).toBe(1);
  });

  test('one frame in three, or two in three, two intervals late on a 60 Hz display with generation in flight drop genCap to 1', () => {
    for (const lateOf3 of [1, 2]) {
      const r = rig({ max: 5 });
      r.generating = true;
      let now = 0;
      for (let i = 0; i < 300; i++) r.step.tick((now += i % 3 < lateOf3 ? 3 * HZ60 : HZ60));
      expect(r.pushes.slice(30).every(([, , interval]) => near(interval, HZ60)), `${lateOf3} in 3`).toBe(true);
      expect(r.throttle.cap(), `${lateOf3} in 3`).toBe(1);
    }
  });

  /** rAF timestamps at 60 Hz, each displaced by Gaussian jitter of σ ms (an LCG and Box-Muller: the same every run). */
  function jittered(sigma: number, seed: number): () => number {
    let s = seed >>> 0;
    const u = (): number => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32;
    let i = 0;
    return () => {
      const g = Math.sqrt(-2 * Math.log(1 - u())) * Math.cos(2 * Math.PI * u());
      return ++i * HZ60 + sigma * g;
    };
  }

  test('rAF timestamp jitter of σ 0.5 ms on a 60 Hz display leaves the interval at 16.667 ms: the median of the on-time cluster, not the low tail (rulings R16)', () => {
    const r = rig({ max: 5 });
    r.generating = true;
    const next = jittered(0.5, 7);
    for (let i = 0; i < 3000; i++) r.step.tick(next());
    // A bare 10th percentile reads about 1.28 σ of the deltas (0.71 ms) low: about 15.76 ms.
    const intervals = r.pushes.slice(240).map(([, , interval]) => interval);
    expect(Math.min(...intervals)).toBeGreaterThan(HZ60 - 0.25);
    expect(Math.max(...intervals)).toBeLessThan(HZ60 + 0.25);
  });

  test('rAF timestamp jitter of σ 0.25 ms on a 60 Hz display, no slow frame, with generation in flight keeps genCap at its maximum on every tick (rulings R16)', () => {
    const r = rig({ max: 5 });
    r.generating = true;
    const next = jittered(0.25, 7);
    let lowest = 5;
    for (let i = 0; i < 3000; i++) {
      r.step.tick(next());
      lowest = Math.min(lowest, r.throttle.cap());
    }
    expect(lowest).toBe(5);
  });

  test('a window moved from a 60 Hz to a 144 Hz display, and back, is followed within 240 frames', () => {
    const r = rig();
    let now = 0;
    for (let i = 0; i < 300; i++) r.step.tick((now += HZ60));
    expect(near(r.pushes.at(-1)![2], HZ60)).toBe(true);
    const at144 = r.pushes.length;
    for (let i = 0; i < 300; i++) r.step.tick((now += HZ144));
    const to144 = r.pushes.slice(at144).findIndex(([, , interval]) => near(interval, HZ144));
    expect(to144).toBeGreaterThanOrEqual(0);
    expect(to144).toBeLessThan(240);
    expect(r.pushes.slice(at144 + to144).every(([ms, , interval]) => near(interval, HZ144) && near(ms, HZ144))).toBe(true);
    const at60 = r.pushes.length;
    for (let i = 0; i < 300; i++) r.step.tick((now += HZ60));
    const to60 = r.pushes.slice(at60).findIndex(([, , interval]) => near(interval, HZ60));
    expect(to60).toBeGreaterThanOrEqual(0);
    expect(to60).toBeLessThan(240);
    expect(r.pushes.slice(at60 + to60).every(([, , interval]) => near(interval, HZ60))).toBe(true);
  });
});

describe('displayInterval (rulings R5 (a))', () => {
  test('a finite median is the interval; a non-finite one falls back to 1000/60', () => {
    expect(displayInterval(4.167)).toBe(4.167);
    expect(displayInterval(Number.NaN)).toBe(HZ60);
    expect(displayInterval(Number.POSITIVE_INFINITY)).toBe(HZ60);
  });
});

describe('the frame step\'s motion and callbacks', () => {
  test('onRendered gets each rendered delta', () => {
    const r = rig();
    r.step.tick(10);
    r.step.tick(26);
    expect(r.rendered).toEqual([10, 16]);
  });

  test('W held moves the camera on every tick, rendered or not; paused (the help open), it does not move', () => {
    let paused = false;
    const r = rig({ cap: 30, held: ['forward'], paused: () => paused });
    const z: number[] = [];
    for (let i = 1; i <= 4; i++) {
      r.step.tick(i * HZ60);
      z.push(r.fly.z);
    }
    // Yaw 0 faces −z: every tick moves, the skipped ones included.
    for (let i = 1; i < z.length; i++) expect(z[i]!).toBeLessThan(z[i - 1]!);
    paused = true;
    const at = r.fly.z;
    for (let i = 5; i <= 8; i++) r.step.tick(i * HZ60);
    expect(r.fly.z).toBe(at);
  });
});

describe('the frame step\'s dispatch by mode (SP5a spec §3.1, §3.2)', () => {
  test('the frame step in walk mode calls the walk step inside one read section and never `stepFly`', () => {
    const r = rig({ mode: 'walk', held: ['up', 'forward'], hooks: true });
    // F's feet: the eye 100 − 1.62, both ticks' feet set.
    r.walk.px = r.walk.x = 8;
    r.walk.py = r.walk.y = 100 - EYE;
    r.walk.pz = r.walk.z = 8;
    // 0.16 s: three 20 Hz ticks before the coordinator's update, 0.01 s left owed.
    r.step.tick(160);
    expect(r.log).toEqual([
      'enterRead', 'read', 'exitRead', 'beforeUpdate', 'update', 'counts', 'afterCounts', 'pump 3,-4,90', 'origin', 'drain',
      'enterRead', 'aim', `lightAt 8,${Math.floor(r.fly.y)},${Math.floor(r.fly.z)}`, 'read', 'exitRead', 'frame',
    ]);
    expect(r.walk.acc).toBeCloseTo(0.01, 12);
    // Space in the air does nothing walking (flight would rise 12 blocks/s): the body falls, and the drawn eye is the
    // feet interpolated between the last two ticks (a fifth of the way) plus 1.62.
    expect(r.walk.y).toBeLessThan(r.walk.py);
    expect(r.walk.py).toBeLessThan(100 - EYE);
    expect(r.fly.y).toBeCloseTo(r.walk.py + (r.walk.y - r.walk.py) * 0.2 + EYE, 12);
    // W walks along −z in the air at 0.02 per tick of wish, far below flight's 12 blocks/s.
    expect(r.fly.z).toBeLessThan(8);
    expect(r.fly.z).toBeGreaterThan(8 - 0.1);
    expect([r.fly.vx, r.fly.vy, r.fly.vz]).toEqual([0, 0, 0]);
  });

  test('walking and paused (the help open): no walk step, no read before the update, the body does not move', () => {
    const r = rig({ mode: 'walk', held: ['forward'], paused: () => true });
    r.walk.py = r.walk.y = 100 - EYE;
    r.step.tick(100);
    expect(r.log.slice(0, 2)).toEqual(['update', 'pump 3,-4,90']);
    // The only reads are the eye's fluid, in the frame's second read section.
    expect(r.log.slice(r.log.indexOf('enterRead'))).toEqual(['enterRead', 'aim paused', 'lightAt 8,100,8', 'read', 'exitRead', 'frame']);
    expect(r.log.slice(0, r.log.indexOf('enterRead'))).not.toContain('read');
    expect([r.walk.x, r.walk.y, r.walk.z, r.walk.acc]).toEqual([0, 100 - EYE, 0, 0]);
    expect([r.fly.x, r.fly.y, r.fly.z]).toEqual([8, 100, 8]);
  });

  test('a fall pushes the walking body only while `carried` answers true (absent: never), and only once it is revealed (SP7e spec §8)', () => {
    // The masked-reader test's fall at (8, 60 … 69, 8), the body inside it; one 20 Hz tick from rest.
    const vyAfterTick = (carried?: () => boolean, reveal?: Pick<RevealManager, 'fluidAt'>): number => {
      const r = rig({ mode: 'walk', ...(carried === undefined ? {} : { carried }), ...(reveal === undefined ? {} : { reveal }) });
      r.fluid = (bx, by, bz) => (bx === 8 && bz === 8 && by >= 60 && by < 70 ? packFluid(FLUID_WATER, 0, true) : NO_FLUID);
      r.walk.px = r.walk.x = 8.5;
      r.walk.py = r.walk.y = 64;
      r.walk.pz = r.walk.z = 8.5;
      r.step.tick(60);
      return r.walk.vy;
    };
    const still = vyAfterTick();
    expect(vyAfterTick(() => true)).toBeCloseTo(still - CURRENT_PUSH * WATER_DRAG, 12);
    expect(vyAfterTick(() => false)).toBe(still);
    const m = createRevealManager({ backend: { writeQuads: () => true }, remesh: () => true, simDistance: () => 6, rd: () => 12 });
    const p = revealPayload(0, 0, [], [], [], [4]);
    m.staged({ ...p, revealVoxels: Uint32Array.from({ length: 10 }, (_, i) => packRevealEntry((60 + i + 64) * 256 + 8 * 16 + 8, 9 - i, 4)) });
    m.shown(0, 0);
    expect(vyAfterTick(() => true, m)).toBe(vyAfterTick(undefined, m));
  });
});

describe('the frame step\'s main-thread timing (SP5a spec §6.2, `mainP95Ms`; rulings R19)', () => {
  test('walking, the recorded span covers the input, the walk step and `aim`, not the update, the uploads, the drain, the eye light or the render', () => {
    const r = rig({ mode: 'walk', held: ['forward'], timing: true });
    r.walk.px = r.walk.x = 8;
    r.walk.py = r.walk.y = 100 - EYE;
    r.walk.pz = r.walk.z = 8;
    r.step.tick(160);
    // `held` 2, the walk step's reads 1 each, `aim` 3: one span for the one rendered frame, recorded before onRendered.
    expect(r.readsAtAim).toBeGreaterThan(0);
    expect(r.timed).toEqual([2 + r.readsAtAim + 3]);
    expect(r.rendered).toHaveLength(1);
  });

  test('flying under a 30 fps cap at 60 Hz, a skipped tick\'s motion counts in the next rendered frame\'s span; paused (the bench), the span is `aim` alone', () => {
    const r = rig({ cap: 30, held: ['forward'], timing: true });
    for (let i = 1; i <= 4; i++) r.step.tick(i * HZ60);
    // Ticks 1 and 3 render: 2 + 3, then tick 2's 2 and tick 3's 2 + 3; tick 4's 2 waits for the next rendered frame.
    expect(r.timed).toEqual([5, 7]);
    const p = rig({ paused: () => true, timing: true });
    p.step.tick(HZ60);
    p.step.tick(2 * HZ60);
    expect(p.timed).toEqual([3, 3]);
  });

  test('without the field nothing is timed: the tick runs as before', () => {
    const r = rig();
    r.step.tick(HZ60);
    expect(r.timed).toEqual([]);
    expect(r.log).toEqual(['update', 'pump 3,-4,90', 'origin', 'drain', 'enterRead', 'aim', 'lightAt 8,100,8', 'read', 'exitRead', 'frame']);
  });
});
