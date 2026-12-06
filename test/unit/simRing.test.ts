import { describe, expect, test } from 'vitest';
import { SIM_REMESH_MS } from '../../src/core/constants';
import { SIM_MESH_IN_FLIGHT, createSimRing } from '../../src/engine/simRing';

/** The ring the coordinator builds (SP7c spec §5.3, D25): 4,096 torus slots, 100 ms per column, 2 in flight. */
const ring = () => createSimRing({ slots: 4096, intervalMs: SIM_REMESH_MS, inFlightCap: SIM_MESH_IN_FLIGHT });

describe('createSimRing: the throttled sim remesh ring (SP7c spec §5.3, D25)', () => {
  test('a slot marked twice within 100 ms issues once, again after 100 ms', () => {
    expect([SIM_REMESH_MS, SIM_MESH_IN_FLIGHT]).toEqual([100, 2]);
    const r = ring();
    r.mark(7, 0);
    r.mark(7, 0);
    expect(r.queued).toBe(1);
    expect(r.next(0)).toBe(7);
    r.issued(7, 0);
    expect([r.queued, r.inFlight]).toEqual([0, 1]);
    r.done(7);
    // Marked again twice within the interval: queued once, held until 100 ms after its last issue.
    r.mark(7, 30);
    r.mark(7, 60);
    expect(r.queued).toBe(1);
    expect(r.next(60)).toBe(-1);
    expect(r.next(99.9)).toBe(-1);
    expect(r.queued).toBe(1);
    expect(r.next(100)).toBe(7);
    r.issued(7, 100);
    expect([r.queued, r.inFlight, r.next(100)]).toEqual([0, 1, -1]);
  });

  test('at most 2 in flight', () => {
    const r = ring();
    for (const s of [3, 1, 2]) r.mark(s, 0);
    expect(r.next(0)).toBe(3);
    r.issued(3, 0);
    expect(r.next(0)).toBe(1);
    r.issued(1, 0);
    expect(r.inFlight).toBe(2);
    // The cap: −1 until a done, the third slot kept.
    expect(r.next(0)).toBe(-1);
    expect(r.next(500)).toBe(-1);
    expect(r.queued).toBe(1);
    r.done(3);
    expect(r.inFlight).toBe(1);
    expect(r.next(500)).toBe(2);
    r.issued(2, 500);
    expect([r.inFlight, r.queued]).toEqual([2, 0]);
    // A done of a slot not in flight changes nothing (a backstop).
    r.done(9);
    expect(r.inFlight).toBe(2);
  });

  test('a mark during flight re-issues after done and the interval', () => {
    const r = ring();
    r.mark(5, 0);
    expect(r.next(0)).toBe(5);
    r.issued(5, 0);
    // The sim changes the column again while its MESH runs.
    r.mark(5, 20);
    expect(r.queued).toBe(1);
    r.done(5);
    expect(r.inFlight).toBe(0);
    // Done at 40 ms: still within 100 ms of the issue.
    expect(r.next(40)).toBe(-1);
    expect(r.next(100)).toBe(5);
    r.issued(5, 100);
    r.done(5);
    expect([r.queued, r.inFlight]).toEqual([0, 0]);
  });

  test('next keeps FIFO order among due slots', () => {
    const r = ring();
    r.mark(10, 0);
    expect(r.next(0)).toBe(10);
    r.issued(10, 0);
    r.done(10);
    // 10 is marked first but is not due until 100 ms: it stays in place while the due slots behind it go in order.
    for (const s of [10, 40, 20, 30]) r.mark(s, 10);
    const order: number[] = [];
    for (let s = r.next(50); s >= 0; s = r.next(50)) {
      order.push(s);
      r.issued(s, 50);
      r.done(s);
    }
    expect(order).toEqual([40, 20, 30]);
    r.mark(60, 60);
    // 10 is still first, then 60, marked after it.
    expect([r.next(100), r.next(100), r.next(100)]).toEqual([10, 60, -1]);
    expect(r.queued).toBe(0);
  });

  test('a bad size, interval or cap is a RangeError', () => {
    expect(() => createSimRing({ slots: 0, intervalMs: 100, inFlightCap: 2 })).toThrow(RangeError);
    expect(() => createSimRing({ slots: 4096, intervalMs: -1, inFlightCap: 2 })).toThrow(RangeError);
    expect(() => createSimRing({ slots: 4096, intervalMs: 100, inFlightCap: 0 })).toThrow(RangeError);
  });
});
