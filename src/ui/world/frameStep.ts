/**
 * The streaming frame (SP4b spec §7.2), extracted from the world page's loop so that it can be tested with fakes and
 * measured at rest (§3.10, D25). One `tick` per rAF:
 *
 * 0. The throttle (§3.8, D29): the raw rAF delta, snapped to the display interval, is pushed with that interval and
 *    whether T, D or L jobs were in flight in the previous tick's counts. The display interval is the median of the last
 *    240 raw deltas that lie in [p10, 1.5·p10], p10 their nearest-rank 10th percentile (the on-time cluster, rulings
 *    R13 and R16): a display never delivers rAF faster than its refresh, so it stays at the true interval while one
 *    frame in ten is on time (a plain median would follow sustained slow frames and switch the back-off off exactly
 *    when frames get worse), under rAF jitter (where p10 itself reads about 1.28 σ low), and 240 deltas follow a
 *    window moved to another monitor within a few seconds. It is fed on every tick, before the FPS limiter, so a cap of 30 on a 60 Hz display reads as
 *    16.7 ms frames, never as 33.3 ms ones that would hold `genCap` at 1 (SP4b plan, Review Focus 1). An interval that
 *    is not finite falls back to 1000/60 (rulings R5).
 * 1. The motion over the raw delta (capped at 0.25 s), unless paused (the help or the palette is open, or the map owns
 *    the controls), by `fly.mode` (SP5a spec §3.1-§3.2): flying, the fly step; walking, the walk step inside its own
 *    read section (its view-free reads, D25), which writes the drawn eye into `fly`.
 * 2. `beforeUpdate` (the page's apply control, SP4c spec §4.3), `coordinator.update` from the camera, then its counts
 *    into the one reused object and `afterCounts` with them (the page's aux policy, §6.2). A fatal that `update` raises
 *    synchronously (an unload meeting `StoreCorrupt`) has the page stop the loop and dispose the coordinator, the pool
 *    and the renderer inside that call: the tick ends there (`stopped`), so nothing below runs on disposed objects.
 * (3. Results are taken in by the pool's message callbacks, between frames.)
 *
 * On the ticks the limiter renders (the rendered delta from `FrameClock`), in this order:
 * 4. `pump` under the frame's upload budget, from the last rebuild's centre and yaw (§3.9);
 * 5. the floating origin (`setOrigin` on a rebase, O(regions)) and the camera; the store's reclamation drain (§2.5);
 * 6. the frame's second read section (SP5a spec §3.5): `aim` (the page's DDA, queued clicks and outline), then the
 *    eye's sky light (`lightAt` >> 4; its last value, `state.eyeSky`, for a column not Published, SP4c spec §3.4; 15
 *    above y 319, 0 below −64), the eye's fluid (`eyeFluidAt`, SP7a spec §8, D29) and the sound's `listen` (SP8c1
 *    spec §6); then the time, the fog's RD (`fogStep`), night vision eased toward the setting (`easeNightVision`, SP6a spec §6.2), the frame clock
 *    (`advanceSeconds`, SP7a spec §7), `world.frame` (materials, translucent sort, render), then `onRendered`. A skipped
 *    tick never aims. Every tick that reaches the limiter's verdict writes the reveal's step, `state.stepS` (SP7b spec
 *    §4.5, D22): min(dt / 1000, `MAX_STEP_S`) of the rendered delta, paused or not, 0 on a skipped tick.
 *
 * With `timing` (the bench, SP5a spec §6.2) the frame's input and motion step (1) and its `aim` (6) are timed on the
 * bench's clock, and their sum since the last rendered frame is recorded once per rendered frame, before `onRendered`:
 * L10's `mainP95Ms` (master §7's "input, physics, raycast").
 *
 * The walk step, `aim` and the eye's fluid read through one masked reader built at creation (SP7b spec §7, D8;
 * `createMaskedReader`): fluid where the reveal shows it, the rest the store's.
 *
 * Nothing here allocates per tick: the delta window, its scratch, the camera and the frame state are reused.
 */
import type { Coordinator, CoordinatorCounts } from '../../engine/coordinator';
import type { Throttle } from '../../engine/throttle';
import type { UploadBudget } from '../../engine/uploadBudget';
import { advanceTime } from '../../daynight/dayNight';
import { applyCameraRotation, stepFly, type FlyBounds, type FlyState } from '../../player/fly';
import type { Action } from '../../player/keymap';
import { walkStep, type WalkState } from '../../player/walk';
import { onTimeIntervalInto, snapFrameTime } from '../../render/frameTiming';
import type { WorldRenderer } from '../../render/renderer';
import type { RevealManager } from '../../render/reveal';
import type { SectionRenderer } from '../../render/sectionRenderer';
import { FLUID_NONE, fluidType } from '../../world/blocks/fluid';
import { occludesDown, surfaceHeight } from '../../world/blocks/fluidRules';
import type { VoxelStore } from '../../world/store/store';
import type { FrameClock } from './frameNotice';

/**
 * The longest step the fly or walk controller takes in one tick, s, and the reveal clock in one drawn frame (SP7b spec
 * §4.5): a tab back from the background does not jump.
 */
export const MAX_STEP_S = 0.25;
/** rAF deltas whose on-time cluster gives the display interval (rulings R13, R16): about 1 s at 240 Hz, 4 s at 60 Hz. */
const DELTA_WINDOW = 240;
/** The interval assumed while none is measured (rulings R5). */
const FALLBACK_INTERVAL_MS = 1000 / 60;
/** Only the vertical range: the world streams around the camera (SP4b spec §6.1). */
const BOUNDS: FlyBounds = { yMin: -64, yMax: 400 };
/** Night vision's ease, s: 0 ↔ 1 over this time, linearly (SP6a spec §6.2, D15). */
export const NIGHT_VISION_EASE_S = 0.3;
/** Within this of the target the ease lands on it, so a sum of rAF deltas that falls a rounding short still arrives. */
const NIGHT_VISION_SNAP = 1e-9;

/**
 * Night vision after a rendered frame of `dtMs` (SP6a spec §6.2, D15): `nv` moved linearly toward 1 (`on`) or 0 by
 * dtMs / (1000 · `NIGHT_VISION_EASE_S`), clamped to [0, 1]. At the target it stays there, so the lightmap, whose rebuild
 * rule includes nv, rebuilds every frame only during the ease.
 */
export function easeNightVision(nv: number, on: boolean, dtMs: number): number {
  const step = dtMs / (1000 * NIGHT_VISION_EASE_S);
  if (on) {
    const next = nv + step;
    return next >= 1 - NIGHT_VISION_SNAP ? 1 : next;
  }
  const next = nv - step;
  return next <= NIGHT_VISION_SNAP ? 0 : next;
}

/** The frame clock's wrap, s (SP7a spec §7): `timeSeconds` stays small enough for the shader's float precision. */
export const SECONDS_WRAP = 3600;

/** The frame clock after a rendered frame of `dtMs` (SP7a spec §7): `s` + dtMs / 1000, less `SECONDS_WRAP` past it. */
export function advanceSeconds(s: number, dtMs: number): number {
  const next = s + dtMs / 1000;
  return next >= SECONDS_WRAP ? next - SECONDS_WRAP : next;
}

export interface FrameStepDeps {
  readonly fly: FlyState;
  /** The walk controller's state, stepped instead of the flight while `fly.mode` is `'walk'` (SP5a spec §3.1). */
  readonly walk: WalkState;
  held(): ReadonlySet<Action>;
  /** True while the help is open or the map owns the controls (SP4c spec §2.3): the camera does not move. */
  paused(): boolean;
  /** Whether moving water pushes the walking body now (the page: the canvas holds the pointer lock); absent: never. */
  carried?(): boolean;
  /** True once the page stopped the loop (a failure after the reveal, SP4b spec §7.4): the tick ends after `update`. */
  stopped(): boolean;
  /** `createFrameClock(limiter, notice, start)`: the rendered delta, or null on a tick the limiter skips. */
  readonly clock: FrameClock;
  readonly coordinator: Pick<Coordinator, 'update' | 'counts'>;
  /** The page's one counts object, written by `coordinator.counts` every tick. */
  readonly counts: CoordinatorCounts;
  readonly throttle: Throttle;
  readonly budget: UploadBudget;
  readonly sections: Pick<SectionRenderer, 'pump'>;
  readonly world: Pick<WorldRenderer, 'origin' | 'camera' | 'frame' | 'sections'>;
  readonly store: Pick<VoxelStore, 'enterRead' | 'exitRead' | 'lightAt' | 'drain' | 'blockAt' | 'fluidAt' | 'publishedAt' | 'heightAt'>;
  /**
   * The reveal manager whose `fluidAt` masks the fluid the walk, the eye and aim read (SP7b spec §7, D8); null: the
   * store's reads as they are.
   */
  readonly reveal: Pick<RevealManager, 'fluidAt'> | null;
  /**
   * On every rendered tick, inside the frame's second read section, before the eye light and `world.frame` (SP5a spec
   * §3.5): the page's DDA, its queued clicks and the outline. The DDA and the empty bucket's ray read through `read`
   * (the masked reader, or the store without a reveal manager); the clicks' edits read the unmasked store (the page's
   * `createAim` `edits`: edits need no mask, SP7b spec §7). `paused` is this tick's `paused()`: the page then hides the
   * outline and runs no queued clicks (the frame keeps rendering behind the help, the palette and the map's mode B).
   */
  aim(read: Pick<VoxelStore, 'blockAt' | 'fluidAt'>, paused: boolean): void;
  /**
   * The sound's listener (SP8c1 spec §6), on every rendered tick, last in the second read section, after `eyeFluid` is
   * written; it reads through the masked reader. Absent: none.
   */
  listen?(read: FrameReader): void;
  /**
   * The one reused FrameState (SP4b spec §3.10): `t`, `eyeSky`, `rd`, `nightVision`, `seconds`, `eyeFluid` and `stepS`
   * are written here, `brightness` by the page; a teleport resets `eyeSky` to 15 (SP4c spec §3.4) and `eyeFluid` to 0
   * (SP7a spec §8).
   */
  readonly state: { t: number; brightness: number; eyeSky: number; rd: number; fogBand: number; nightVision: number; seconds: number; eyeFluid: number; stepS: number };
  /** One of `TIME_SPEEDS`, or 0 when the clock is fixed. */
  timeSpeed(): number;
  /** The fog's RD after `dtMs` (the page's easing toward the target RD, `fogEase.ts`, SP4b spec §5). */
  fogStep(dtMs: number): number;
  /** The night-vision setting (L, or Settings › Graphics), which `state.nightVision` eases toward (SP6a spec §6.2). */
  nightVision(): boolean;
  /** After each rendered frame, with its delta (ms). */
  onRendered(dtMs: number): void;
  /** On every tick, just before `coordinator.update`: the page's apply control (SP4c spec §4.3). */
  beforeUpdate(): void;
  /** On every tick, just after `coordinator.counts` wrote `counts` (passed): the page's aux policy (SP4c spec §6.2). */
  afterCounts(c: CoordinatorCounts): void;
  /**
   * The bench's main-thread timing (SP5a spec §6.2, `mainP95Ms`; rulings R19): `now` its clock (ms), `record` called on
   * each rendered tick, before `onRendered`, with the time of the input and motion step (the walk step walking) of every
   * tick since the last rendered one plus this one's `aim`. Absent on the streaming route: nothing is timed.
   */
  readonly timing?: { now(): number; record(ms: number): void };
}

/** The display interval the throttle is given: the measured one when finite, else 1000/60 (rulings R5). */
export function displayInterval(measuredMs: number): number {
  return Number.isFinite(measuredMs) ? measuredMs : FALLBACK_INTERVAL_MS;
}

/**
 * The sky light 0-15 at the eye (spec §6.6): 15 above y 319, 0 below −64, and `last` for a column that is not Published
 * (`lightAt`'s −1: freed by an Apply, or not yet generated), so a cave keeps its darkness while its column is rebuilt
 * (SP4c spec §3.4, D13). The frame step passes its last value (`state.eyeSky`, which a teleport resets to 15); the
 * pre-reveal frames pass 15. Call it inside a read section.
 */
export function eyeSkyLight(store: Pick<VoxelStore, 'lightAt'>, x: number, y: number, z: number, last: number): number {
  const by = Math.floor(y);
  if (by > 319) return 15;
  if (by < -64) return 0;
  const v = store.lightAt(Math.floor(x), by, Math.floor(z));
  return v < 0 ? last : v >> 4;
}

/**
 * The fluid at the eye (SP7a spec §8, D29): 0 none, 1 water, 2 lava. The eye is in its voxel's fluid only while its
 * height in the voxel is below the fluid's surface height (`surfaceHeight`, §6.1: 8/9 for a source, (8 − level)/9
 * flowing, 1 when falling, with the same fluid in the voxel above, or for a source under an occluder: SP7b spec §9.2's
 * ceiling-full), so the fog switches where the surface is drawn.
 * 0 above y 319 and below −64; `last` for a column that is not Published (`fluidAt`'s 0 there is no answer), as
 * `eyeSkyLight` keeps its last value. Call it inside a read section.
 */
export function eyeFluidAt(store: Pick<VoxelStore, 'fluidAt' | 'blockAt' | 'publishedAt'>, x: number, y: number, z: number, last: number): number {
  const by = Math.floor(y);
  if (by > 319 || by < -64) return 0;
  const bx = Math.floor(x);
  const bz = Math.floor(z);
  const byte = store.fluidAt(bx, by, bz);
  const type = fluidType(byte);
  if (type === FLUID_NONE) return store.publishedAt(bx, bz) ? 0 : last;
  const sameAbove = by < 319 && fluidType(store.fluidAt(bx, by + 1, bz)) === type;
  const occluderAbove = !sameAbove && by < 319 && occludesDown(store.blockAt(bx, by + 1, bz));
  return y - by < surfaceHeight(byte, sameAbove, occluderAbove) ? type : 0;
}

/** The view-free reads the walk step, `aim` and the eye's fluid make. */
export type FrameReader = Pick<VoxelStore, 'blockAt' | 'fluidAt' | 'publishedAt' | 'heightAt'>;

/**
 * The masked reader (SP7b spec §7, D8): `fluidAt(x, y, z)` is `reveal.fluidAt(x, y, z, store.fluidAt(x, y, z))`, no
 * fluid where a listed voxel's water or lava has not arrived, and the other reads are the store's; `store` itself
 * without a reveal manager. Built once (its closures allocate nothing per call).
 */
export function createMaskedReader(store: FrameReader, reveal: Pick<RevealManager, 'fluidAt'> | null): FrameReader {
  if (reveal === null) return store;
  return {
    blockAt: (bx, by, bz) => store.blockAt(bx, by, bz),
    fluidAt: (bx, by, bz) => reveal.fluidAt(bx, by, bz, store.fluidAt(bx, by, bz)),
    publishedAt: (bx, bz) => store.publishedAt(bx, bz),
    heightAt: (kind, bx, bz) => store.heightAt(kind, bx, bz),
  };
}

export function createFrameStep(d: FrameStepDeps): { tick(now: number): void } {
  const { fly, clock, coordinator, counts, throttle, budget, sections, world, store, state } = d;
  // What the player touches: the fluid as the reveal shows it (SP7b spec §7, D8).
  const read = createMaskedReader(store, d.reveal);
  const deltas = new Float64Array(DELTA_WINDOW);
  const scratch = new Float64Array(DELTA_WINDOW);
  let count = 0;
  let next = 0;
  const cam = { x: fly.x, z: fly.z, yawDeg: fly.yaw };
  const timing = d.timing;
  // [the timed span since the last rendered frame, ms; the current part's start] (a closure double would be boxed).
  const spans = new Float64Array(2);

  return {
    tick(now) {
      // 0. The throttle, every tick and before the limiter, from the previous tick's counts.
      const raw = Math.max(0, now - clock.lastTick());
      deltas[next] = raw;
      next = (next + 1) % DELTA_WINDOW;
      if (count < DELTA_WINDOW) count++;
      const interval = displayInterval(onTimeIntervalInto(deltas, scratch, count));
      const generating = counts.T.inFlight + counts.D.inFlight + counts.L.inFlight > 0;
      throttle.push(snapFrameTime(raw, interval), generating, interval);
      const dt = clock.tick(now);

      // 1-2. Motion and the coordinator on every tick, so the motion stays smooth under a cap; walking, the walk step's
      // reads go through their own read section.
      if (timing !== undefined) spans[1] = timing.now();
      const paused = d.paused();
      if (!paused) {
        const dtS = Math.min(raw / 1000, MAX_STEP_S);
        if (fly.mode === 'walk') {
          store.enterRead();
          try {
            walkStep(d.walk, read, d.held(), fly.yaw, dtS, fly, d.carried?.() ?? false);
          } finally {
            store.exitRead();
          }
        } else {
          stepFly(fly, d.held(), dtS, BOUNDS);
        }
      }
      if (timing !== undefined) spans[0] = spans[0]! + timing.now() - spans[1]!;
      cam.x = fly.x;
      cam.z = fly.z;
      cam.yawDeg = fly.yaw;
      d.beforeUpdate();
      coordinator.update(cam);
      // A fatal raised inside update stopped the page and released what the rest of the tick would touch.
      if (d.stopped()) return;
      coordinator.counts(counts);
      d.afterCounts(counts);
      // The reveal's step (SP7b spec §4.5, D22): the rendered delta clamped, paused or not (a drawn frame); 0 when skipped.
      state.stepS = dt === null ? 0 : Math.min(dt / 1000, MAX_STEP_S);
      if (dt === null) return;

      // 4. Uploads under the frame's budget, from the last rebuild's centre and yaw.
      budget.start();
      sections.pump(budget, counts.cx, counts.cz, counts.yawDeg);
      // 5. The floating origin and the camera; the reclamation drain.
      const origin = world.origin;
      if (origin.update(fly.x, fly.y, fly.z)) world.sections.setOrigin(origin.x, origin.y, origin.z);
      world.camera.position.set(fly.x - origin.x, fly.y - origin.y, fly.z - origin.z);
      applyCameraRotation(world.camera, fly);
      store.drain();
      // 6. The second read section: the aim (DDA, queued clicks, outline), then the eye's light and fluid; the time, the
      // fog, the render.
      store.enterRead();
      try {
        if (timing !== undefined) spans[1] = timing.now();
        d.aim(read, paused);
        if (timing !== undefined) spans[0] = spans[0]! + timing.now() - spans[1]!;
        state.eyeSky = eyeSkyLight(store, fly.x, fly.y, fly.z, state.eyeSky);
        // x and z cross floored (small integers, unboxed); only y, whose fraction the test needs, crosses as a double
        // (each fresh double at a call not inlined is a 16 B HeapNumber, the frame's boxing budget, SP4b D25).
        state.eyeFluid = eyeFluidAt(read, Math.floor(fly.x), fly.y, Math.floor(fly.z), state.eyeFluid);
        d.listen?.(read);
      } finally {
        store.exitRead();
      }
      state.t = advanceTime(state.t, dt, d.timeSpeed());
      state.rd = d.fogStep(dt);
      state.nightVision = easeNightVision(state.nightVision, d.nightVision(), dt);
      state.seconds = advanceSeconds(state.seconds, dt);
      world.frame(state);
      if (timing !== undefined) {
        timing.record(spans[0]!);
        spans[0] = 0;
      }
      d.onRendered(dt);
    },
  };
}
