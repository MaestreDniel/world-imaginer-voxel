/** Steps, landings, splashes and strokes (SP8c1 spec §5.2), from frames of our own and from the real walk. */
import { beforeEach, describe, expect, test } from 'vitest';
import { createFeetTracker, type FeetInput, type FeetTracker } from '../../src/audio/model/feet';
import type { At, SoundAsk } from '../../src/audio/types';
import { toggleMode } from '../../src/player/fly';
import { arriveFeet, createWalkState, setFeet, walkTick, type WalkReader, type WalkState } from '../../src/player/walk';
import { AIR, GRASS_BLOCK, ICE, LADDER, SAND, STONE, WHITE_WOOL } from '../../src/world/blocks/index';
import { LAVA_SOURCE, WATER_SOURCE } from '../../src/world/blocks/fluid';

type Point = readonly [number, number, number];

/** Blocks a frame, at most, in `walkTo`. */
const STRIDE = 0.1;
const FRAME_S = 1 / 60;
const TOP = 70;
const ground = (state: number): At => (_x, y) => (y < TOP ? state : AIR);

let feet: FeetTracker;
let now: number;
let at: FeetInput;
let floor: At;

beforeEach(() => {
  feet = createFeetTracker();
  now = 10;
  at = { x: 0.5, y: TOP, z: 0.5, onGround: true, medium: 0, placed: 1, snapPending: false, walking: true, moving: true };
  floor = ground(STONE);
});

/** One frame with these fields changed; the ask, copied. */
function frame(change: Partial<FeetInput> = {}, dt = FRAME_S): SoundAsk | null {
  Object.assign(at, change);
  now += dt;
  const ask = feet.frame(at, floor, now);
  return ask && { ...ask };
}

/** Goes through the points in frames of `STRIDE` blocks at most; the sounds on the way. */
function walkTo(points: readonly Point[], change: Partial<FeetInput> = {}): SoundAsk[] {
  const asks: SoundAsk[] = [];
  const add = (a: SoundAsk | null): void => void (a && asks.push(a));
  add(frame(change));
  for (const [x, y, z] of points) {
    const from = { ...at };
    const n = Math.ceil(Math.hypot(x - from.x, y - from.y, z - from.z) / STRIDE);
    for (let i = 1; i <= n; i++) {
      const t = i / n;
      add(frame({ x: from.x + (x - from.x) * t, y: from.y + (y - from.y) * t, z: from.z + (z - from.z) * t }));
    }
  }
  return asks;
}

/** From standing at the height `from` above the ground, down in the air and onto it. */
function fall(from: number): SoundAsk[] {
  frame({ y: TOP + from, onGround: true });
  const air = walkTo([[at.x, TOP + 0.05, at.z]], { onGround: false });
  const land = frame({ y: TOP, onGround: true });
  return land ? [...air, land] : air;
}

describe('steps', () => {
  test('16 blocks walked: 10 steps, of the block under the feet; a current with no key held: none', () => {
    floor = (x, y) => (y >= TOP ? AIR : x < 8 ? GRASS_BLOCK : SAND);
    const asks = walkTo([[16.55, TOP, 0.5]]);
    expect(asks.map((a) => a.key)).toEqual([...Array<string>(4).fill('block.grass.step'), ...Array<string>(6).fill('block.sand.step')]);
    for (const a of asks) expect(a).toEqual({ key: a.key, gainDb: 0, delayS: 0, cutS: 0 });
    expect(walkTo([[40, TOP, 0.5]], { moving: false })).toEqual([]);
  });

  test('none in the air', () => {
    expect(walkTo([[8, TOP + 0.5, 0.5]], { onGround: false })).toEqual([]);
  });

  test('ice steps softer', () => {
    floor = ground(ICE);
    expect(walkTo([[2.2, TOP, 0.5]])).toEqual([{ key: 'block.glass.step', gainDb: -4, delayS: 0, cutS: 0 }]);
  });

  test('wool steps quieter', () => {
    floor = ground(WHITE_WOOL);
    expect(walkTo([[2.2, TOP, 0.5]])).toEqual([{ key: 'block.wool.step', gainDb: -3, delayS: 0, cutS: 0 }]);
  });

  test('the block is the one under the feet, though the sweep leaves them a hair under its top', () => {
    floor = (_x, y) => (y >= TOP ? AIR : y === TOP - 1 ? SAND : STONE);
    expect(walkTo([[2.2, TOP - 1e-7, 0.5]], { y: TOP - 1e-7 }).map((a) => a.key)).toEqual(['block.sand.step']);
  });

  test.each([
    ['west', 0.05, 0.5, 'block.sand.step'],
    ['north', 0.5, 0.05, 'block.grass.step'],
    ['west before north, it is nearer', 0.05, 0.1, 'block.sand.step'],
    ['north before west, it is nearer', 0.1, 0.05, 'block.grass.step'],
  ])('on an edge, the centre over air: the nearest block under the body (%s)', (_name, x, z, key) => {
    floor = (bx, y, bz) => (y >= TOP || (bx >= 0 && bz >= 0) ? AIR : bz < 0 && bx >= 0 ? GRASS_BLOCK : bx < 0 && bz >= 0 ? SAND : STONE);
    frame({ x, z, y: TOP + 3 });
    expect(frame({ y: TOP })?.key).toBe(key);
  });

  test('on a corner: the one block that touches it; over air alone: none', () => {
    floor = (bx, y, bz) => (y < TOP && bx === 1 && bz === 1 ? SAND : AIR);
    frame({ x: 0.9, z: 0.9, y: TOP + 3 });
    expect(frame({ y: TOP })?.key).toBe('block.sand.step');
    frame({ x: 0.5, y: TOP + 3 });
    expect(frame({ y: TOP })).toBeNull();
  });
});

describe('landing', () => {
  test('fall of 2, 5 and 60 blocks: louder each, 60 at +6 dB, one ask', () => {
    const asks = [2, 5, 60].map(fall);
    expect(asks.map((a) => a.length)).toEqual([1, 1, 1]);
    const [two, five, sixty] = asks.map((a) => a[0]!.gainDb);
    expect(two).toBeCloseTo(6 / 9, 9);
    expect(five).toBeCloseTo(24 / 9, 9);
    expect(sixty).toBe(6);
  });

  test('a drop of one block is silent, as the sweep leaves it too', () => {
    expect(fall(1)).toEqual([]);
    expect(fall(1 + 2e-7)).toEqual([]);
  });

  test('a fall that begins and ends inside one frame of 5 ticks still lands', () => {
    frame({ y: TOP + 1.2 });
    expect(frame({ y: TOP })?.gainDb).toBeCloseTo(0.2 * 6 / 9, 9);
  });

  test('it counts as a step: the next comes 1.6 blocks on', () => {
    walkTo([[2, TOP, 0.5]]);
    expect(fall(3)).toHaveLength(1);
    expect(walkTo([[3.5, TOP, 0.5]])).toEqual([]);
    expect(walkTo([[3.7, TOP, 0.5]])).toHaveLength(1);
  });

  test.each([
    ['teleport', { placed: 2, x: 500, z: -300 }],
    ['F', { placed: 2 }],
    ['late snap', { placed: 2, snapPending: false }],
    ['unstuck', { placed: 2, x: 1.3 }],
  ] as const)('%s from 60 blocks up: no landing, no step', (name, change) => {
    walkTo([[1.9, TOP, 0.5]]);
    frame({ y: TOP + 60, onGround: false });
    if (name === 'F') frame({ walking: false });
    if (name === 'late snap') for (let i = 0; i < 5; i++) expect(frame({ snapPending: true })).toBeNull();
    expect(frame({ ...change, walking: true, y: TOP, onGround: true })).toBeNull();
    expect(frame({ x: at.x + 0.2 })).toBeNull();
    // And from there it counts afresh.
    expect(walkTo([[at.x + 1.3, TOP, at.z]])).toEqual([]);
    expect(walkTo([[at.x + 0.2, TOP, at.z]])).toHaveLength(1);
  });

  test('while the snap is pending nothing sounds, whatever moves', () => {
    frame();
    expect(walkTo([[9, TOP, 0.5]], { snapPending: true })).toEqual([]);
    expect(fall(9)).toEqual([]);
    expect(frame({ medium: 1 }, 1)).toBeNull();
  });
});

describe('water, lava and ladders', () => {
  test('into water: a splash, louder from higher; out: a small one; five crossings in 0.4 s: one', () => {
    const into = (from: number): SoundAsk | null => {
      frame({ y: TOP + from, medium: 0, onGround: true });
      frame({ y: TOP + 0.1, onGround: false }, 1);
      return frame({ y: TOP, medium: 1 });
    };
    frame();
    frame({ x: 0.6 });
    const gains: number[] = [];
    for (const h of [0, 2.5, 5, 60]) {
      gains.push(into(h)!.gainDb);
      expect(frame({ medium: 0, onGround: true }, 1)).toEqual({ key: 'fluid.water.splash', gainDb: -9, delayS: 0, cutS: 0 });
    }
    expect(gains[0]).toBeCloseTo(-6 + 0.12, 9);
    expect(gains.slice(1)).toEqual([-3, 0, 0]);
    now += 1;
    const five = [1, 0, 1, 0, 1].map((medium) => frame({ medium }, 0.08));
    expect(five.filter((a) => a !== null)).toHaveLength(1);
    expect(frame({ medium: 0 }, 0.09)).not.toBeNull();
  });

  test('put over a column not loaded, which comes just after a tick moved the body: the next tick tells the medium, with no splash', () => {
    const sea = floor;
    floor = () => -1;
    expect(frame({ placed: 2, y: 50 })).toBeNull();
    expect(frame({ x: 0.6 })).toBeNull();
    floor = sea;
    expect(frame({ x: 0.7 })).toBeNull();
    expect(frame({ x: 0.8, medium: 1 })).toBeNull();
    expect(frame({ x: 0.9, medium: 0 })?.gainDb).toBe(-9); // onto the ground
  });

  test('the splash on leaving is of what one leaves', () => {
    frame();
    frame({ x: 0.6 });
    for (const [medium, key] of [[2, 'fluid.lava.splash'], [1, 'fluid.water.splash']] as const) {
      expect(frame({ medium }, 1)?.key).toBe(key);
      expect(frame({ medium: 0 }, 1)).toEqual({ key, gainDb: -9, delayS: 0, cutS: 0 });
    }
  });

  test('out of the water and not away from it: no splash, on the way out or back in; away is the ground, a ladder, or over 0.5 block up or down', () => {
    frame();
    frame({ x: 0.6 });
    const out = { key: 'fluid.water.splash', gainDb: -9, delayS: 0, cutS: 0 };
    const swimAt = (y: number): SoundAsk | null => frame({ y, medium: 1, onGround: false }, 1);
    expect(swimAt(50)?.gainDb).toBe(0);
    for (const y of [50.05, 50.49, 49.51]) {
      expect(frame({ y: 50, medium: 0 }, 1)).toBeNull();
      expect(frame({ y }, 1)).toBeNull();
      expect(swimAt(50)).toBeNull();
    }
    for (const gone of [{ y: 50.51 }, { y: 49.49 }, { onGround: true }, { medium: 3 }]) {
      expect(frame({ y: 50, medium: 0 }, 1)).toBeNull();
      expect(frame(gone, 1)).toEqual(out);
      // One, and then the way in sounds again.
      expect(frame({}, 1)).toBeNull();
      expect(swimAt(50)?.key).toBe('fluid.water.splash');
    }
    // Into another fluid: that one's. Put elsewhere before it was away: nothing is left to tell.
    frame({ medium: 0 }, 1);
    expect(frame({ medium: 2 }, 1)?.key).toBe('fluid.lava.splash');
    frame({ medium: 0 }, 1);
    frame({ placed: 2, y: 90 }, 1);
    expect(frame({ y: 89 }, 1)).toBeNull();
    expect(frame({ onGround: true }, 1)).toBeNull();
  });

  test('strokes count from the last way in', () => {
    frame();
    frame({ x: 0.6 });
    frame({ medium: 1 }, 1);
    expect(walkTo([[2.3, TOP, 0.5]])).toEqual([]);
    frame({ medium: 0 }, 1);
    frame({ medium: 1 }, 1);
    expect(walkTo([[4, TOP, 0.5]])).toEqual([]);
    expect(walkTo([[4.2, TOP, 0.5]])).toHaveLength(1);
  });

  test('a fall to the bottom of shallow water splashes by its height a tick later; water that comes after that does not', () => {
    frame();
    const wetAfter = (...between: [Partial<FeetInput>, number][]): number => {
      frame({ medium: 0 }, 1);
      expect(fall(20)).toHaveLength(1);
      for (const [change, dt] of between) expect(frame(change, dt)).toBeNull();
      return frame({ medium: 1 })!.gainDb;
    };
    expect(wetAfter()).toBe(0);
    expect(wetAfter([{}, FRAME_S], [{}, FRAME_S])).toBe(0);
    expect(wetAfter([{}, 1])).toBeCloseTo(-6, 9);
    expect(wetAfter([{ x: at.x + 0.1 }, FRAME_S])).toBeCloseTo(-6, 9);
  });

  test('a fall ends in the water or on the ladder: from there half a block down to the ground is no landing', () => {
    for (const medium of [1, 3]) {
      frame({ y: TOP + 20, medium: 0, onGround: true });
      walkTo([[0.5, TOP + 10, 0.5]], { onGround: false });
      walkTo([[0.5, TOP + 0.5, 0.5]], { medium, moving: false });
      expect(frame({ medium: 0 }, 1)).toBeNull();
      expect(frame({ y: TOP, onGround: true })?.key).toBe(medium === 1 ? 'fluid.water.splash' : undefined);
    }
  });

  test('swimming: strokes by distance; lava has its own keys; a ladder: a soft step each 1.6 blocks up or down', () => {
    frame();
    frame({ x: 0.6 });
    const swim = (kind: string, medium: number): void => {
      frame({ medium: 0, x: 0.5, y: 50, z: 0.5 }, 1);
      expect(frame({ medium, onGround: false }, 1)?.key).toBe(`fluid.${kind}.splash`);
      // 9.1 blocks, aslant in all three.
      const d = 9.1 / Math.sqrt(3);
      const asks = walkTo([[0.5 + d, 50 - d, 0.5 + d]]);
      expect(asks).toEqual(Array(5).fill({ key: `fluid.${kind}.stroke`, gainDb: 0, delayS: 0, cutS: 0 }));
      expect(walkTo([[0.5, 50, 0.5]], { moving: false })).toEqual([]);
      at.moving = true;
    };
    swim('water', 1);
    swim('lava', 2);
    frame({ medium: 0, placed: 2 }, 1);
    const soft = { key: 'block.wood.step', gainDb: -4, delayS: 0, cutS: 0 };
    frame({ medium: 3, moving: false });
    expect(walkTo([[0.5, at.y + 8.05, 0.5]])).toEqual(Array(5).fill(soft));
    expect(walkTo([[0.5, at.y - 8.05, 0.5]])).toEqual(Array(5).fill(soft));
    expect(walkTo([[0.5, at.y, 0.5]])).toEqual([]);
  });

  test('put into water, or out of it: no splash, though the medium is known a tick later', () => {
    frame();
    expect(frame({ placed: 2, medium: 0, y: 50 })).toBeNull();
    expect(frame()).toBeNull();
    expect(frame({ medium: 1, y: 49.9 })).toBeNull();
    expect(frame({ placed: 3, medium: 1, y: 90 }, 1)).toBeNull();
    expect(frame()).toBeNull();
    expect(frame({ medium: 0, y: 89.9 })).toBeNull();
    expect(frame({ medium: 1, y: 89.8 })).not.toBeNull();
  });
});

test('not walking, or a block not loaded (−1): null', () => {
  frame();
  expect(walkTo([[9, TOP, 0.5]], { walking: false })).toEqual([]);
  expect(fall(9)).toEqual([]);
  expect(frame({ medium: 1 }, 1)).toBeNull();
  frame({ medium: 0 }, 1);
  floor = (x) => (x < 12 ? -1 : STONE);
  expect(walkTo([[11.9, TOP, 0.5]], { walking: true })).toEqual([]);
  expect(fall(9)).toEqual([]);
  // The centre's block decides: the next column, loaded, does not answer for it.
  frame({ x: 11.9, y: TOP + 9 });
  expect(frame({ y: TOP })).toBeNull();
  frame({ x: 12.1, y: TOP + 9 });
  expect(frame({ y: TOP })).not.toBeNull();
});

describe('fed by the real walk', () => {
  /** Stone below `TOP`, or what `set` says. */
  function world(block: At = ground(STONE), fluid: At = () => 0): WalkReader {
    return { blockAt: block, fluidAt: fluid, publishedAt: (x, z) => block(x, TOP, z) >= 0, heightAt: () => TOP };
  }

  /** Runs frames of `ticks` ticks; the sounds. Space and Shift are movement keys too, as in the page's `movementHeld`. */
  function play(w: WalkState, r: WalkReader, frames: number, ticks: number, k: { x?: number; jump?: boolean; down?: boolean } = {}): SoundAsk[] {
    const asks: SoundAsk[] = [];
    const moving = k.x !== undefined || k.jump === true || k.down === true;
    for (let i = 0; i < frames; i++) {
      for (let n = 0; n < ticks; n++) walkTick(w, r, k.x ?? 0, 0, k.jump ?? false, k.down ?? false, false);
      now += Math.max(ticks, 1 / 3) * 0.05;
      const a = feet.frame({ ...w, walking: true, moving }, r.blockAt, now);
      if (a) asks.push({ ...a });
    }
    return asks;
  }

  /** A new body, and a new tracker: two bodies count `placed` alike. */
  function stand(y: number): WalkState {
    feet = createFeetTracker();
    const w = createWalkState();
    setFeet(w, 0.5, y, 0.5);
    return w;
  }

  test.each([1, 5])('a fall of 60 blocks, %i ticks a frame: one landing at +6 dB', (ticks) => {
    const asks = play(stand(TOP + 60), world(), 100, ticks);
    expect(asks).toEqual([{ key: 'block.stone.step', gainDb: 6, delayS: 0, cutS: 0 }]);
  });

  test('a fall onto ground that holds one ladder lands as loud at 2, 3 and 5 ticks a frame as at 1', () => {
    const r = world((x, y) => (y < TOP ? STONE : x === 0 && y === TOP ? LADDER : AIR));
    const landing = (h: number, ticks: number): SoundAsk | undefined => {
      const w = stand(TOP + h);
      play(w, r, 1, 0);
      return play(w, r, 120, ticks).find((a) => a.key === 'block.stone.step');
    };
    let landed = 0;
    for (let h = 2; h <= 60; h += 0.5) {
      const one = landing(h, 1);
      // From here the ladder caught the body in the air.
      if (!one) continue;
      landed++;
      expect(one.gainDb).toBeCloseTo(6 * Math.min((h - 1) / 9, 1), 4);
      for (const ticks of [2, 3, 5]) expect(landing(h, ticks), `${h} blocks, ${ticks} ticks`).toEqual(one);
    }
    expect(landed).toBeGreaterThan(40);
  });

  test.each([1, 2, 3])('a fall into water %i deep: the splash is never quieter from higher', (deep) => {
    const r = world((_x, y) => (y < TOP - deep ? STONE : AIR), (_x, y) => (y >= TOP - deep && y < TOP ? WATER_SOURCE : 0));
    for (const ticks of [0, 1, 2, 3, 5]) {
      const gains = [1, 2, 3, 5, 10, 20, 40, 60].map((h) => {
        const w = stand(TOP + h);
        const asks = play(w, r, 1, 0);
        // 0: a tick each third frame, as at 60 Hz.
        for (let i = 0; i < 120; i++) asks.push(...play(w, r, 1, ticks || 1), ...(ticks === 0 ? play(w, r, 2, 0) : []));
        const splashes = asks.filter((a) => a.key === 'fluid.water.splash');
        expect(splashes, `${h} blocks, ${ticks} ticks`).toHaveLength(1);
        return splashes[0]!.gainDb;
      });
      expect(gains, `${ticks} ticks`).toEqual([...gains].sort((a, b) => a - b));
      expect(gains.slice(3)).toEqual([0, 0, 0, 0, 0]);
    }
  });

  /** Water up to `TOP`, `deep` blocks of it; from x 12 on a bank, its top at `TOP` too. */
  const lake = (deep: number): WalkReader => world((x, y) => (y < (x < 12 ? TOP - deep : TOP) ? STONE : AIR),
    (x, y) => (x < 12 && y >= TOP - deep && y < TOP ? WATER_SOURCE : 0));
  const LEFT = { key: 'fluid.water.splash', gainDb: -9, delayS: 0, cutS: 0 };

  test.each([
    ['water', 24], ['water', 2], ['water', 1], ['lava', 24], ['lava', 1],
  ] as const)('afloat in %s %i deep with the jump key held for 60 s: no splash at each bob, and strokes only where it swims on', (kind, deep) => {
    const source = kind === 'water' ? WATER_SOURCE : LAVA_SOURCE;
    /** From x 1 on a wall, where there is one. */
    const sea = (wall: boolean): WalkReader => world((x, y) => (y < TOP - deep || (wall && x >= 1 && y < TOP + 5) ? STONE : AIR),
      (x, y) => (y >= TOP - deep && y < TOP && !(wall && x >= 1) ? source : 0));
    for (const [r, move] of [[sea(false), {}], [sea(true), { x: 1 }], [sea(false), { x: 1 }]] as const) {
      // Ticks in each frame: 60 a second, 30, 20, and 4, the walk's most.
      for (const ticks of [[1, 0, 0], [1, 1, 0], [1], [5]]) {
        const w = stand(TOP - Math.min(deep, 5));
        expect(play(w, r, 20, 1)).toEqual([]);
        // Up to the surface first, by its strokes alone.
        for (const a of play(w, r, 200, 1, { ...move, jump: true })) expect(a.key).toBe(`fluid.${kind}.stroke`);
        const from = w.x;
        let out = 0;
        let strokes = 0;
        let wet = w.medium !== 0;
        for (let n = 0; n < 1200;) {
          for (const t of ticks) {
            n += t;
            for (const a of play(w, r, 1, t, { ...move, jump: true })) {
              if (a.key === `fluid.${kind}.stroke`) strokes++;
              else expect(`${a.key} at ${n / 20} s, ${ticks.join('')}`).toBe('none');
            }
            if (wet && w.medium === 0) out++;
            wet = w.medium !== 0;
          }
        }
        // It does bob.
        expect(out).toBeGreaterThan(20);
        const swum = (w.x - from) / 1.8;
        if (swum < 1) expect(strokes, ticks.join('')).toBe(0);
        else {
          expect(swum).toBeGreaterThan(kind === 'water' ? 60 : 25);
          expect(strokes, ticks.join('')).toBeLessThanOrEqual(swum + 1);
          expect(strokes, ticks.join('')).toBeGreaterThan(0.6 * swum);
        }
      }
    }
  });

  test('straight down 20 blocks under water and up again: a stroke each 1.8 blocks, both ways', () => {
    const sea = world((_x, y) => (y < TOP - 24 ? STONE : AIR), (_x, y) => (y >= TOP - 24 && y < TOP ? WATER_SOURCE : 0));
    for (const ticks of [1, 5]) {
      const w = stand(TOP - 2);
      play(w, sea, 2, 1);
      for (const k of [{ down: true }, { jump: true }]) {
        const from = w.y;
        let strokes = 0;
        while (Math.abs(w.y - from) < 20) strokes += play(w, sea, 1, ticks, k).length;
        expect([10, 11]).toContain(strokes);
      }
    }
  });

  test.each([5, 2])('up a bank from water %i deep: one small splash', (deep) => {
    for (const ticks of [1, 3]) {
      const w = stand(TOP - deep);
      w.x = 6.5;
      const asks = play(w, lake(deep), 240 / ticks, ticks, { x: 1, jump: true });
      expect([w.medium, w.x > 13]).toEqual([0, true]);
      expect(asks.filter((a) => a.key === LEFT.key)).toEqual([LEFT]);
    }
  });

  test('out of a waterfall that ends in the air: one small splash, then the landing', () => {
    const r = world(ground(STONE), (_x, y) => (y >= TOP + 12 && y < TOP + 30 ? WATER_SOURCE : 0));
    const asks = play(stand(TOP + 14), r, 200, 1);
    expect(asks.map((a) => a.key)).toEqual([LEFT.key, 'block.stone.step']);
    expect(asks[0]).toEqual(LEFT);
  });

  test('put under water before its column is loaded, swimming on: no splash when it comes, and one on the way out', () => {
    let loaded = false;
    const r = world((x, y) => (!loaded ? -1 : y < (x < 18 ? 40 : TOP) ? STONE : AIR), (x, y) => (loaded && x < 18 && y >= 40 && y < TOP ? WATER_SOURCE : 0));
    for (const ticks of [1, 3]) {
      loaded = false;
      const w = stand(TOP - 5);
      expect(play(w, r, 20, ticks, { x: 1 })).toEqual([]);
      expect(w.x).toBeGreaterThan(1);
      loaded = true;
      const asks = play(w, r, 200, ticks, { x: 1, jump: true });
      expect(asks.find((a) => a.key !== 'fluid.water.stroke')).toEqual({ key: 'fluid.water.splash', gainDb: -9, delayS: 0, cutS: 0 });
    }
  });

  test('a step of one block down is silent; a jump makes one sound, when it lands', () => {
    const w = stand(TOP + 1);
    const r = world((x, y) => (y < (x < 2 ? TOP + 1 : TOP) ? STONE : AIR));
    play(w, r, 2, 1);
    const steps = play(w, r, 40, 1, { x: 1 });
    expect(w.y).toBeCloseTo(TOP, 5);
    expect(steps.length).toBeGreaterThan(2);
    for (const a of steps) expect(a.gainDb).toBe(0);
    play(w, r, 20, 1);
    const up = play(w, r, 1, 1, { jump: true });
    const down = play(w, r, 30, 1);
    expect([up.length, down.length]).toEqual([0, 1]);
    expect(down[0]!.gainDb).toBeLessThan(0.3);
  });

  test('F and a teleport, over water and over land: no splash and no landing by themselves', () => {
    const sea = world((_x, y) => (y < 40 ? STONE : AIR), (_x, y) => (y >= 40 && y < TOP ? WATER_SOURCE : 0));
    const w = stand(TOP - 5);
    expect(play(w, sea, 30, 1)).toEqual([]);
    // Out of the water by F high over land: 3 frames pass before the next tick.
    const fly = { x: 0.5, y: 91.62, z: 0.5, yaw: 0, pitch: 0, vx: 0, vy: 0, vz: 0, speed: 12, mode: 'fly' as const };
    toggleMode(fly, w);
    expect(play(w, world(), 3, 0)).toEqual([]);
    expect(play(w, world(), 5, 1)).toEqual([]);
    arriveFeet(w, 9.5, 200, 9.5);
    expect(play(w, world(), 3, 0)).toEqual([]);
    expect(play(w, world(), 20, 1)).toEqual([]);
    expect(w.y).toBeCloseTo(TOP, 5);
    // And into the sea again.
    setFeet(w, 0.5, TOP - 5, 0.5);
    expect(play(w, sea, 3, 0)).toEqual([]);
    expect(play(w, sea, 30, 1)).toEqual([]);
  });

  test('up a ladder and down again: soft steps, and no landing at its foot', () => {
    const r = world((x, y) => (y < TOP ? STONE : x === 0 && y < TOP + 12 ? LADDER : AIR));
    const w = stand(TOP);
    const up = play(w, r, 90, 1, { jump: true });
    expect(w.y).toBeGreaterThan(TOP + 10);
    const down = play(w, r, 120, 1);
    expect(w.onGround).toBe(true);
    expect([up.length, down.length]).toEqual([6, 7]);
    for (const a of [...up, ...down]) expect(a).toEqual({ key: 'block.wood.step', gainDb: -4, delayS: 0, cutS: 0 });
  });
});
