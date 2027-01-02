/** The sounds' random draws (SP8c1 spec §8.1). It is apart from `synth/`, so that the page's bundle holds no recipe. */
import { detPow } from '../core/detMath';
import { fnv1a32 } from '../core/hash';
import { Xoshiro128 } from '../core/rng';
import type { Rand } from './types';

/** A stream seeded by a number. `fork(name)` is seeded by its path from here, '<seed>/<name>/…', not by the draws made. */
export function createRand(seed: number): Rand {
  return streamAt(seed, String(seed));
}

function streamAt(seed: number, path: string): Rand {
  const g = new Xoshiro128(seed);
  const next = (): number => g.nextFloat();
  return Object.assign(next, {
    range: (a: number, b: number): number => a + (b - a) * next(),
    log: (a: number, b: number): number => a * detPow(b / a, next()),
    int: (a: number, b: number): number => a + Math.floor(next() * (b - a + 1)),
    chance: (p: number): boolean => next() < p,
    pick: <T>(list: readonly T[]): T => list[Math.floor(next() * list.length)],
    fork: (name: string): Rand => {
      const to = `${path}/${name}`;
      return streamAt(fnv1a32(to), to);
    },
  });
}
