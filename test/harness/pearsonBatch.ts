/**
 * Pearson's r over many pairs of the same vectors (N2, SP7d Task 27d, rulings R47): each vector is centred once
 * (`centre`: its mean, its centred copy and their sum of squares) and one vector's cross products with the others are
 * summed up to four per loop (`pearsonBatch`). Every sum runs in index order over the same doubles as `pearson`
 * (`src/metrics/noiseStats.ts`), so each r is `pearson`'s to the bit (`test/unit/noiseStats.test.ts`).
 */

/** A vector less its mean, and the sum of its squares. */
export interface Centred {
  readonly centred: Float64Array;
  readonly squares: number;
}

export function centre(v: ArrayLike<number>): Centred {
  const n = v.length;
  let mean = 0;
  for (let i = 0; i < n; i++) mean += v[i]!;
  mean /= n;
  const centred = new Float64Array(n);
  let squares = 0;
  for (let i = 0; i < n; i++) {
    const x = v[i]! - mean;
    centred[i] = x;
    squares += x * x;
  }
  return { centred, squares };
}

/** `pearson(a, b)` of `a` and each of `others`, in their order. RangeError when a length differs from `a`'s. */
export function pearsonBatch(a: Centred, others: readonly Centred[]): Float64Array {
  const x = a.centred;
  const n = x.length;
  for (const o of others) if (o.centred.length !== n) throw new RangeError(`pearsonBatch: a vector of ${o.centred.length} values, not ${n}`);
  const r = new Float64Array(others.length);
  let j = 0;
  for (; j + 4 <= others.length; j += 4) {
    const b0 = others[j]!.centred;
    const b1 = others[j + 1]!.centred;
    const b2 = others[j + 2]!.centred;
    const b3 = others[j + 3]!.centred;
    let s0 = 0;
    let s1 = 0;
    let s2 = 0;
    let s3 = 0;
    for (let i = 0; i < n; i++) {
      const xi = x[i]!;
      s0 += xi * b0[i]!;
      s1 += xi * b1[i]!;
      s2 += xi * b2[i]!;
      s3 += xi * b3[i]!;
    }
    r[j] = s0;
    r[j + 1] = s1;
    r[j + 2] = s2;
    r[j + 3] = s3;
  }
  for (; j < others.length; j++) {
    const b = others[j]!.centred;
    let s = 0;
    for (let i = 0; i < n; i++) s += x[i]! * b[i]!;
    r[j] = s;
  }
  for (let k = 0; k < others.length; k++) r[k] = r[k]! / Math.sqrt(a.squares * others[k]!.squares);
  return r;
}
