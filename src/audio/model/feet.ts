/** Steps, landings, splashes and strokes, from where the feet are in each frame (SP8c1 spec §5.2). */
import { LADDER } from '../../world/blocks/index';
import { BLOCK_KEY, SOUND_SETS, type SoundKey } from '../keys';
import type { At, SoundAsk } from '../types';
import { STATE_CUT_S, STATE_DB, STATE_SET, STATE_STEP_DB, STATE_STEPS } from './blockSounds';

/** The walk's state after the frame's ticks, and two of the page's. Filled again each frame. */
export interface FeetInput {
  x: number;
  y: number;
  z: number;
  onGround: boolean;
  /** 0 none, 1 water, 2 lava, 3 a ladder. */
  medium: number;
  /** Changes when the feet are put somewhere, not walked there. */
  placed: number;
  snapPending: boolean;
  /** Not flying. */
  walking: boolean;
  /** A movement key is held. */
  moving: boolean;
}

export interface FeetTracker {
  /** The frame's sound, or null. The object is filled again by the next call. */
  frame(i: FeetInput, blockAt: At, nowS: number): SoundAsk | null;
}

const LAVA = 2;
const ON_LADDER = 3;

const STEP_BLOCKS = 1.6;
const STROKE_BLOCKS = 1.8;
/** Up and down within this is no swimming: a body afloat with the jump key held is in the water over 0.9 of it. */
const BOB_BLOCKS = 1;
const BODY_HALF = 0.3;

/** A fall lands from over a block. The slack is for the sweep, which leaves the feet a hair above or below a whole y. */
const LAND_BLOCKS = 1;
const LAND_SLACK = 1e-3;
const LAND_DB = 6;
/** This far over `LAND_BLOCKS`, a landing is at its loudest. */
const LAND_SPAN = 9;

const SPLASH_IN_DB = -6;
/** From this fall on, 0 dB. */
const SPLASH_FALL = 5;
const SPLASH_OUT_DB = -9;
/** This far up or down from where it came out of a fluid, a body in the air has left it. One afloat bobs by less. */
const LEFT_BLOCKS = 0.5;
const SPLASH_GAP_S = 0.4;
/** Two ticks of the walk. By then it has told what the body landed in. */
const LANDED_S = 0.1;

const NO_GROUND = -1;

const isFluid = (medium: number): boolean => medium !== 0 && medium !== ON_LADDER;
const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

function stepsOn(state: number): boolean {
  return state >= 0 && STATE_STEPS[state] === 1;
}

/**
 * The tracker's fractions, in an array: a fraction kept in a field, or handed to a call that is not inlined, may be boxed
 * at each frame.
 */
const X = 0, Y = 1, Z = 2;
/** The frame's time. */
const NOW = 3;
/** The highest y since the last ground, water or ladder. */
const TOP = 4;
/** The last fall to the ground, and when. The walk reads the medium before it moves, so the water there is told a tick later. */
const LANDED = 5, LANDED_AT = 6;
/** Walked, climbed or swum since the last step or stroke. */
const GONE = 7;
const SPLASH_AT = 8;
/** Between these heights the body came out of the fluid it has not left yet: the frame's two, as it holds up to 5 ticks. */
const OUT_LOW = 9, OUT_HIGH = 10;
/** The heights swum through, `BOB_BLOCKS` of them at most: in a fluid only what goes past them counts as up or down. */
const SWUM_LOW = 11, SWUM_HIGH = 12;
/** When a body out of a fluid touched the ground, while `last.touched`. */
const TOUCHED_AT = 13;
const FRACTIONS = 14;

/** The state half a block under the feet: the centre's, else the nearest other one under the body; `NO_GROUND`: none. */
function groundUnder(blockAt: At, f: Float64Array): number {
  const x = f[X]!, y = f[Y]!, z = f[Z]!;
  const by = Math.floor(y - 0.5);
  const bx = Math.floor(x);
  const bz = Math.floor(z);
  const centre = blockAt(bx, by, bz);
  if (centre < 0) return NO_GROUND;
  if (stepsOn(centre)) return centre;
  // The body is narrower than a block, so it reaches one neighbour at most on each axis, past the nearer face.
  const fx = x - bx;
  const fz = z - bz;
  const dx = Math.min(fx, 1 - fx);
  const dz = Math.min(fz, 1 - fz);
  const nx = fx < 0.5 ? bx - 1 : bx + 1;
  const nz = fz < 0.5 ? bz - 1 : bz + 1;
  const alongX = dx < BODY_HALF ? blockAt(nx, by, bz) : NO_GROUND;
  const alongZ = dz < BODY_HALF ? blockAt(bx, by, nz) : NO_GROUND;
  const first = dx <= dz ? alongX : alongZ;
  if (stepsOn(first)) return first;
  const second = dx <= dz ? alongZ : alongX;
  if (stepsOn(second)) return second;
  const corner = dx < BODY_HALF && dz < BODY_HALF ? blockAt(nx, by, nz) : NO_GROUND;
  return stepsOn(corner) ? corner : NO_GROUND;
}

/** Whether every column under the body is loaded. */
function overLoaded(blockAt: At, f: Float64Array): boolean {
  const x = f[X]!, y = f[Y]!, z = f[Z]!;
  const by = Math.floor(y);
  const x0 = Math.floor(x - BODY_HALF);
  const x1 = Math.floor(x + BODY_HALF);
  const z0 = Math.floor(z - BODY_HALF);
  const z1 = Math.floor(z + BODY_HALF);
  return blockAt(x0, by, z0) >= 0 && blockAt(x1, by, z0) >= 0 && blockAt(x0, by, z1) >= 0 && blockAt(x1, by, z1) >= 0;
}

export function createFeetTracker(): FeetTracker {
  const ask: SoundAsk = { key: BLOCK_KEY.stone.step, gainDb: 0, delayS: 0, cutS: 0 };
  /** `X`, `Y` and `Z`: the feet at the last frame. */
  const f = new Float64Array(FRACTIONS);
  f[SPLASH_AT] = -Infinity;
  const last = {
    medium: 0, placed: Number.NaN,
    /**
     * False from when the feet are put somewhere until the walk has told the medium there: on its next tick, up to three
     * frames later, and over columns not loaded, where the body moves sideways alone, not before they come.
     */
    known: false,
    /** While not `known`: the body was over loaded columns at the last frame, so a tick since then tells the medium. */
    loaded: false,
    /** The fluid the body came out of and may yet fall back into, or 0. Its splash waits until the body is away. */
    out: 0,
    /** Out of a fluid, and no block heard since: the first ground or ladder sounds, in place of a splash not yet given. */
    ashore: false,
    /**
     * While `ashore`: the body came down on the ground, and the walk has not told yet whether the feet are dry there. The
     * block under them, as by then they may have jumped again.
     */
    touched: false,
    under: NO_GROUND,
    /** At the last frame. */
    onGround: false,
  };

  function fluidAsk(key: SoundKey, gainDb: number): SoundAsk {
    ask.key = key;
    ask.gainDb = gainDb;
    ask.cutS = 0;
    return ask;
  }

  function stepAsk(state: number, gainDb: number): SoundAsk | null {
    if (state === NO_GROUND) return null;
    ask.key = BLOCK_KEY[SOUND_SETS[STATE_SET[state]!]!].step;
    ask.gainDb = STATE_DB[state]! + STATE_STEP_DB[state]! + gainDb;
    ask.cutS = STATE_CUT_S[state]!;
    return ask;
  }

  /** True when the distance gone makes a step or stroke; what is left over stays for the next. */
  function due(blocks: number): boolean {
    if (f[GONE]! < blocks) return false;
    f[GONE]! %= blocks;
    return true;
  }

  /** The block is heard, or the body is in a fluid: nothing waits for the ground any more, nor does the leaving splash. */
  function settle(): void {
    last.out = 0;
    last.ashore = false;
    last.touched = false;
  }

  function step(i: FeetInput, blockAt: At): SoundAsk | null {
    const { x, y, z, medium } = i;
    const nowS = f[NOW]!;
    const dx = x - f[X]!;
    const dy = y - f[Y]!;
    const dz = z - f[Z]!;
    f[X] = x;
    f[Y] = y;
    f[Z] = z;
    if (!i.walking || i.snapPending || i.placed !== last.placed) {
      last.placed = i.placed;
      last.medium = medium;
      last.known = false;
      last.loaded = i.walking && overLoaded(blockAt, f);
      last.onGround = i.onGround;
      settle();
      f[TOP] = y;
      f[LANDED] = 0;
      f[GONE] = 0;
      f[SWUM_LOW] = f[SWUM_HIGH] = y;
      return null;
    }

    const moved = dx !== 0 || dy !== 0 || dz !== 0;
    const was = last.known ? last.medium : medium;
    last.medium = medium;
    const stood = last.onGround;
    last.onGround = i.onGround;
    if (!last.known) {
      last.known = moved && last.loaded;
      last.loaded = overLoaded(blockAt, f);
    }
    const wet = isFluid(medium);
    const fall = Math.max(f[TOP]! - y, 0);
    f[TOP] = i.onGround || medium !== 0 ? y : Math.max(f[TOP]!, y);
    const splashFall = Math.max(fall, f[LANDED]!);
    if (moved || nowS - f[LANDED_AT]! >= LANDED_S) f[LANDED] = 0;
    if (i.onGround && !wet && fall > f[LANDED]!) {
      f[LANDED] = fall;
      f[LANDED_AT] = nowS;
    }

    const lands = i.onGround && !wet && fall > LAND_BLOCKS + LAND_SLACK;

    // The fluid that splashes in this frame, or 0.
    let splash = 0;
    if (medium !== was && (wet || isFluid(was))) {
      if (!wet) {
        last.out = was;
        last.ashore = true;
        last.touched = false;
        f[OUT_LOW] = Math.min(y, y - dy);
        f[OUT_HIGH] = Math.max(y, y - dy);
      } else {
        // Back in the one it came out of, it had not left: no splash for either, and its strokes go on.
        if (medium !== last.out) splash = medium;
        settle();
      }
    }
    if (last.ashore) {
      if (lands) settle();
      else if (medium === ON_LADDER) {
        settle();
        f[GONE] = 0;
        return stepAsk(LADDER, 0);
      } else if (last.touched ? moved || nowS - f[TOUCHED_AT]! >= LANDED_S : i.onGround && stood) {
        // It walked out, or a tick has passed since it came down, and the feet are dry.
        const under = last.touched ? last.under : groundUnder(blockAt, f);
        settle();
        f[GONE] = 0;
        return stepAsk(under, 0);
      } else if (i.onGround) {
        if (!last.touched) {
          last.touched = true;
          last.under = groundUnder(blockAt, f);
          f[TOUCHED_AT] = nowS;
        }
        return null;
      }
    }
    if (last.out !== 0 && (y > f[OUT_HIGH]! + LEFT_BLOCKS || y < f[OUT_LOW]! - LEFT_BLOCKS)) {
      splash = last.out;
      last.out = 0;
    }
    if (splash !== 0) {
      f[GONE] = 0;
      f[SWUM_LOW] = f[SWUM_HIGH] = y;
    }
    if (splash !== 0 && nowS - f[SPLASH_AT]! >= SPLASH_GAP_S) {
      f[SPLASH_AT] = nowS;
      return fluidAsk(splash === LAVA ? 'fluid.lava.splash' : 'fluid.water.splash',
        wet ? SPLASH_IN_DB - SPLASH_IN_DB * clamp01(splashFall / SPLASH_FALL) : SPLASH_OUT_DB);
    }
    if (wet) {
      const swum = Math.max(f[SWUM_LOW]! - y, y - f[SWUM_HIGH]!, 0);
      f[SWUM_LOW] = Math.max(Math.min(f[SWUM_LOW]!, y), y - BOB_BLOCKS);
      f[SWUM_HIGH] = Math.min(Math.max(f[SWUM_HIGH]!, y), y + BOB_BLOCKS);
      if (i.moving) f[GONE]! += Math.sqrt(dx * dx + swum * swum + dz * dz);
      return due(STROKE_BLOCKS) ? fluidAsk(medium === LAVA ? 'fluid.lava.stroke' : 'fluid.water.stroke', 0) : null;
    }
    if (i.onGround) {
      if (lands) {
        f[GONE] = 0;
        return stepAsk(groundUnder(blockAt, f), LAND_DB * clamp01((fall - LAND_BLOCKS) / LAND_SPAN));
      }
      if (i.moving) f[GONE]! += Math.sqrt(dx * dx + dz * dz);
      return due(STEP_BLOCKS) ? stepAsk(groundUnder(blockAt, f), 0) : null;
    }
    if (medium === ON_LADDER) {
      f[GONE]! += Math.abs(dy);
      return due(STEP_BLOCKS) ? stepAsk(LADDER, 0) : null;
    }
    return null;
  }

  return {
    // So small that it is inlined: then the time is not boxed.
    frame(i, blockAt, nowS) {
      f[NOW] = nowS;
      return step(i, blockAt);
    },
  };
}
