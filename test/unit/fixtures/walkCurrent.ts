/**
 * The walk carried by moving water (SP7e spec §8), measured with the zero-allocation harness (`heapGrowth.ts`) and shared
 * by `zeroAlloc.test.ts` and `zeroAllocNoInline.test.ts`. A module of its own, so that the harness imports no walk.
 */
import { expect } from 'vitest';
import type { Action } from '../../../src/player/keymap';
import {
  CURRENT_PUSH, TICK_S, WATER_DRAG, createWalkState, setFeet, walkStep, type WalkReader,
} from '../../../src/player/walk';
import { FLUID_WATER, packFluid } from '../../../src/world/blocks/fluid';
import { AIR } from '../../../src/world/blocks/index';
import { N, allocationOver, expectAtRest, type Growth } from './heapGrowth';

/**
 * Moving water pushes the walking body without allocating (SP7e spec §8), in a stream and in a fall. A walk step boxes
 * the doubles it passes on (the wish to `walkTick`, the move to `moveBody`) with or without a current, over the bound by
 * themselves at one tick per call, so `ZERO_ALLOC_MAX` bounds what `carried` adds to the same N steps. W held at yaw 45°
 * keeps every velocity a fraction in both runs (a whole 0 passes unboxed). Each run takes every attempt, and its lowest
 * reading is the settled code's.
 */
export function expectCarriedAtRest(): void {
  // Levels 1 … 6 at x −2 … 3, a stream toward +x; both readers hold their water at every height.
  const stream: WalkReader = {
    blockAt: () => AIR, fluidAt: (x) => (x >= -2 && x <= 3 ? packFluid(FLUID_WATER, x + 3) : 0), publishedAt: () => true, heightAt: () => null,
  };
  const fall: WalkReader = { ...stream, fluidAt: () => packFluid(FLUID_WATER, 0, true) };
  const keys: ReadonlySet<Action> = new Set<Action>(['forward']);
  const eye = { x: 0, y: 0, z: 0 };
  const run = (r: WalkReader, carried: boolean): { g: Growth; settled: number; vx: number; vy: number } => {
    const w = createWalkState();
    setFeet(w, -0.5, 100, 0.5);
    // The velocity 16 ticks after the last start from rest.
    const v = new Float64Array(2);
    let k = 0;
    const g = allocationOver(() => {
      walkStep(w, r, keys, 45, TICK_S, eye, carried);
      if ((++k & 15) === 0) {
        v[0] = w.vx;
        v[1] = w.vy;
        setFeet(w, -0.5, 100, 0.5);
      }
    }, 3 * N, 0);
    return { g, settled: Math.min(...g.readings), vx: v[0]!, vy: v[1]! };
  };
  // 16 ticks of the push through the water's drag.
  const gained = (CURRENT_PUSH * WATER_DRAG * (1 - WATER_DRAG ** 16)) / (1 - WATER_DRAG);
  for (const [r, dvx, dvy] of [[stream, gained, 0], [fall, 0, -gained]] as const) {
    const on = run(r, true);
    const off = run(r, false);
    expectAtRest({ ...on.g, bytes: on.settled - off.settled });
    expect(on.vx - off.vx).toBeCloseTo(dvx, 9);
    expect(on.vy - off.vy).toBeCloseTo(dvy, 9);
  }
}
