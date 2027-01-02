/** The sounds' worker handler and its client on the page (SP8c1 spec §4.4, §7.4), the worker a fake that records its calls. */
import { describe, expect, test, vi } from 'vitest';
import type { SoundRef } from '../../src/audio/types';
import { makeSound, soundPrint } from '../../src/audio/synth/index';
import { createSoundClient, type SoundWorkerLike } from '../../src/engine/soundClient';
import { parseFromSounds, type SoundMadeMsg } from '../../src/workers/protocol';
import { handleSounds } from '../../src/workers/soundHandler';

const fakeWorker = () => ({
  postMessage: vi.fn<(m: unknown) => void>(),
  terminate: vi.fn<() => void>(),
  onmessage: null as SoundWorkerLike['onmessage'],
  onerror: null as SoundWorkerLike['onerror'],
  onmessageerror: null as NonNullable<SoundWorkerLike['onmessageerror']> | null,
});
type Fake = ReturnType<typeof fakeWorker>;

const STEP: SoundRef = { key: 'block.grass.step', variant: 2 };
const AIR: SoundRef = { key: 'echo.air', variant: 0 };
const PRINT = '0123456789abcdef';
const answer = (id: number): SoundMadeMsg => ({ type: 'soundMade', id, rate: 48000, channels: [new Float32Array([0, 0.5, 0])], print: PRINT, ms: 12.5 });

/** A client over fakes: `workers` in the order they were spawned; `ready` prepares each one before the client has it. */
function harness(ready: (w: Fake, n: number) => void = () => {}) {
  const workers: Fake[] = [];
  const made = vi.fn(), failed = vi.fn(), dead = vi.fn();
  const spawn = vi.fn(() => {
    const w = fakeWorker();
    ready(w, workers.length);
    workers.push(w);
    return w;
  });
  const client = createSoundClient({ spawn, made, failed, dead });
  const idOf = (w: Fake): number => (w.postMessage.mock.calls.at(-1)![0] as { id: number }).id;
  return { client, workers, spawn, made, failed, dead, idOf };
}

describe('createSoundClient', () => {
  test('one worker, started by the first request; the answer reaches `made` with its ref, print and ms', () => {
    const h = harness();
    expect([h.client.busy, h.client.workers]).toEqual([false, 0]);
    h.client.make(STEP);
    expect([h.client.busy, h.client.workers]).toEqual([true, 1]);
    const w = h.workers[0]!, id = h.idOf(w), m = answer(id);
    expect(w.postMessage.mock.calls).toEqual([[{ type: 'makeSound', id, key: STEP.key, variant: 2 }]]);
    w.onmessage!({ data: m });
    expect(h.made.mock.calls).toEqual([[STEP, { rate: 48000, channels: m.channels }, PRINT, 12.5]]);
    expect([h.client.busy, h.client.workers]).toEqual([false, 1]);
    h.client.make(AIR);
    expect(h.spawn).toHaveBeenCalledTimes(1);
    expect(h.idOf(w)).not.toBe(id);
    expect(w.terminate).not.toHaveBeenCalled();
  });

  test('a second `make` while busy throws and posts nothing', () => {
    const h = harness();
    h.client.make(STEP);
    expect(() => h.client.make(AIR)).toThrow(/busy/);
    expect(h.workers[0]!.postMessage).toHaveBeenCalledTimes(1);
  });

  test('`made` and `failed` may ask for the next sound at once', () => {
    const h = harness();
    h.made.mockImplementationOnce(() => h.client.make(AIR));
    h.failed.mockImplementationOnce(() => h.client.make(STEP));
    h.client.make(STEP);
    const w = h.workers[0]!;
    w.onmessage!({ data: answer(h.idOf(w)) });
    w.onmessage!({ data: { type: 'soundFailed', id: h.idOf(w), error: 'RangeError: no' } });
    expect(w.postMessage.mock.calls.map(([m]) => (m as { key: string }).key)).toEqual([STEP.key, AIR.key, STEP.key]);
    expect(h.client.busy).toBe(true);
  });

  test.each<readonly [string, (w: Fake, id: number) => void, RegExp]>([
    ['onerror', (w) => w.onerror!(new Error('script not found')), /script not found/],
    ['onerror without a message', (w) => w.onerror!({}), /error event without a message/],
    ['onmessageerror', (w) => w.onmessageerror!({ data: null }), /could not be read/],
    ['an answer that does not parse', (w, id) => w.onmessage!({ data: { ...answer(id), channels: [] } }), /unexpected reply/],
  ])('%s is a death: the first asks a new worker for the same sound, the second is the last', (_what, kill, why) => {
    const h = harness();
    h.client.make(STEP);
    const first = h.workers[0]!;
    kill(first, h.idOf(first));
    expect(h.workers).toHaveLength(2);
    const second = h.workers[1]!;
    expect(second.postMessage.mock.calls).toEqual(first.postMessage.mock.calls);
    expect(first.terminate).toHaveBeenCalledTimes(1);
    expect([first.onmessage, first.onerror, first.onmessageerror]).toEqual([null, null, null]);
    expect([h.client.busy, h.client.workers]).toEqual([true, 1]);
    expect(h.dead).not.toHaveBeenCalled();
    kill(second, h.idOf(second));
    expect(h.spawn).toHaveBeenCalledTimes(2);
    expect(h.dead).toHaveBeenCalledTimes(1);
    expect(h.dead.mock.calls[0]![0]).toMatch(why);
    expect(second.terminate).toHaveBeenCalledTimes(1);
    expect([h.client.busy, h.client.workers]).toEqual([false, 0]);
    expect([h.made, h.failed].map((f) => f.mock.calls.length)).toEqual([0, 0]);
  });

  test('the second worker answers the request the first one died with', () => {
    const h = harness();
    h.client.make(STEP);
    h.workers[0]!.onerror!({});
    h.workers[1]!.onmessage!({ data: answer(h.idOf(h.workers[1]!)) });
    expect(h.made).toHaveBeenCalledTimes(1);
    expect(h.made.mock.calls[0]![0]).toEqual(STEP);
    expect(h.dead).not.toHaveBeenCalled();
  });

  test('what the first worker still sends once the second is up is no answer and no death', () => {
    const h = harness();
    h.client.make(STEP);
    const first = h.workers[0]!, { onmessage, onerror, onmessageerror } = first, id = h.idOf(first);
    first.onerror!({});
    const second = h.workers[1]!;
    for (const late of [() => onmessage!({ data: answer(id) }), () => onmessage!({ data: 'not an answer' }), () => onerror!({}), () => onmessageerror!({})]) {
      late();
      expect([h.made, h.failed, h.dead, second.terminate].map((f) => f.mock.calls.length)).toEqual([0, 0, 0, 0]);
      expect([h.client.busy, h.client.workers, h.spawn.mock.calls.length]).toEqual([true, 1, 2]);
    }
    second.onmessage!({ data: answer(id) });
    expect(h.made).toHaveBeenCalledTimes(1);
  });

  test('sounds made in between do not forgive a death', () => {
    const h = harness();
    h.client.make(STEP);
    h.workers[0]!.onerror!({});
    const w = h.workers[1]!;
    w.onmessage!({ data: answer(h.idOf(w)) });
    h.client.make(AIR);
    w.onerror!({});
    expect(h.dead).toHaveBeenCalledTimes(1);
    expect(h.client.workers).toBe(0);
  });

  test('a worker that dies with nothing asked is replaced at the next request', () => {
    const h = harness();
    h.client.make(STEP);
    const w = h.workers[0]!;
    w.onmessage!({ data: answer(h.idOf(w)) });
    w.onerror!({});
    expect([h.client.busy, h.client.workers]).toEqual([false, 0]);
    h.client.make(AIR);
    expect([h.client.busy, h.client.workers]).toEqual([true, 1]);
    expect(h.workers[1]!.postMessage).toHaveBeenCalledTimes(1);
  });

  test('a postMessage that throws is a death', () => {
    const h = harness((w, n) => { if (n === 0) w.postMessage.mockImplementation(() => { throw new Error('not cloned'); }); });
    h.client.make(STEP);
    expect(h.workers[0]!.terminate).toHaveBeenCalledTimes(1);
    expect(h.workers[1]!.postMessage.mock.calls).toEqual(h.workers[0]!.postMessage.mock.calls);
    expect(h.dead).not.toHaveBeenCalled();
  });

  test('a spawn that throws twice: `dead` once, and a later `make` does nothing', () => {
    const dead = vi.fn(), spawn = vi.fn((): SoundWorkerLike => { throw new Error('workers are refused'); });
    const client = createSoundClient({ spawn, made: vi.fn(), failed: vi.fn(), dead });
    client.make(STEP);
    expect(dead.mock.calls).toEqual([[expect.stringMatching(/workers are refused/)]]);
    client.make(STEP);
    expect(spawn).toHaveBeenCalledTimes(2);
    expect(dead).toHaveBeenCalledTimes(1);
    expect([client.busy, client.workers]).toEqual([false, 0]);
  });

  describe('a worker that never answers', () => {
    /** Frames of 20 ms. */
    const wait = (h: ReturnType<typeof harness>, seconds: number): void => { for (let i = 0; i < Math.round(seconds * 50); i++) h.client.waited(0.02); };

    test('15 s of frames are a death: a new worker is asked the same, and 15 s more are the last', () => {
      const h = harness();
      h.client.make(STEP);
      wait(h, 14.9);
      expect(h.workers).toHaveLength(1);
      wait(h, 0.2);
      expect(h.workers).toHaveLength(2);
      expect(h.workers[0]!.terminate).toHaveBeenCalledTimes(1);
      expect(h.workers[1]!.postMessage.mock.calls).toEqual(h.workers[0]!.postMessage.mock.calls);
      wait(h, 14.7);
      expect(h.dead).not.toHaveBeenCalled();
      wait(h, 0.3);
      expect(h.dead.mock.calls).toEqual([['no answer in 15 s']]);
      expect([h.client.busy, h.client.workers]).toEqual([false, 0]);
      wait(h, 40);
      expect([h.spawn.mock.calls.length, h.dead.mock.calls.length]).toEqual([2, 1]);
    });

    test('a frame counts 0.25 s at the most, so one long stall kills no worker', () => {
      const h = harness();
      h.client.make(STEP);
      for (let i = 0; i < 59; i++) h.client.waited(60);
      expect(h.workers).toHaveLength(1);
      h.client.waited(60);
      expect(h.workers).toHaveLength(2);
    });

    test('each sound has its own 15 s, and with nothing asked none pass', () => {
      const h = harness();
      for (let i = 0; i < 4; i++) {
        wait(h, 20);
        h.client.make(STEP);
        wait(h, 14);
        h.workers[0]!.onmessage!({ data: answer(h.idOf(h.workers[0]!)) });
      }
      expect([h.made.mock.calls.length, h.workers.length, h.dead.mock.calls.length]).toEqual([4, 1, 0]);
    });
  });

  test('`soundFailed` calls `failed` and the worker lives on', () => {
    const h = harness();
    h.client.make(STEP);
    const w = h.workers[0]!;
    w.onmessage!({ data: { type: 'soundFailed', id: h.idOf(w), error: 'RangeError: no such sound' } });
    expect(h.failed.mock.calls).toEqual([[STEP, 'RangeError: no such sound']]);
    expect([h.client.busy, h.client.workers]).toEqual([false, 1]);
    h.client.make(AIR);
    expect([h.spawn.mock.calls.length, h.made.mock.calls.length, h.dead.mock.calls.length]).toEqual([1, 0, 0]);
  });

  test('an answer with an old id calls nothing, and the request stands', () => {
    const h = harness();
    h.client.make(STEP);
    const w = h.workers[0]!, old = h.idOf(w);
    w.onmessage!({ data: answer(old) });
    h.client.make(AIR);
    w.onmessage!({ data: answer(old) });
    w.onmessage!({ data: { type: 'soundFailed', id: old, error: 'late' } });
    expect([h.made, h.failed, h.dead].map((f) => f.mock.calls.length)).toEqual([1, 0, 0]);
    expect(h.client.busy).toBe(true);
  });

  test('after `stop()`, called twice, the worker has ended once and nothing it still sends calls anything', () => {
    const h = harness();
    h.client.make(STEP);
    const w = h.workers[0]!, { onmessage, onerror, onmessageerror } = w, id = h.idOf(w);
    h.client.stop();
    h.client.stop();
    expect(w.terminate).toHaveBeenCalledTimes(1);
    expect([w.onmessage, w.onerror, w.onmessageerror]).toEqual([null, null, null]);
    onmessage!({ data: answer(id) });
    onmessage!({ data: 'not an answer' });
    onerror!({});
    onmessageerror!({});
    h.client.make(AIR);
    expect([h.made, h.failed, h.dead].map((f) => f.mock.calls.length)).toEqual([0, 0, 0]);
    expect([h.client.busy, h.client.workers, h.spawn.mock.calls.length]).toEqual([false, 0, 1]);
  });
});

describe('handleSounds', () => {
  test("makeSound's samples, its print, its channels' buffers to transfer, and the time between the two clock reads", () => {
    const times = [100, 340];
    const { msg, transfer } = handleSounds({ type: 'makeSound', id: 7, key: 'echo.tunnel', variant: 0 }, () => times.shift()!);
    if (msg.type !== 'soundMade') throw new Error(msg.error);
    const s = makeSound({ key: 'echo.tunnel', variant: 0 });
    expect([msg.id, msg.rate, msg.ms, msg.channels.length]).toEqual([7, s.rate, 240, 2]);
    expect(msg.channels.map((x, i) => Buffer.compare(new Uint8Array(x.buffer), new Uint8Array(s.channels[i]!.buffer)))).toEqual([0, 0]);
    expect(msg.print).toBe(soundPrint(s));
    expect(transfer).toHaveLength(2);
    transfer.forEach((b, i) => expect(b).toBe(msg.channels[i]!.buffer));
    expect(parseFromSounds(msg)).toBe(msg);
  });

  test.each<readonly [string, unknown, number]>([
    ['an unknown key', { type: 'makeSound', id: 3, key: 'block.cheese.step', variant: 0 }, 3],
    ['variant 99', { type: 'makeSound', id: 4, key: 'echo.air', variant: 99 }, 4],
    ['a key that is no text', { type: 'makeSound', id: 5, key: 8, variant: 0 }, 5],
    ['another type', { type: 'paintTiles', id: 6 }, 6],
    ['null', null, -1],
    ['a text', 'makeSound', -1],
  ])('%s gives soundFailed and transfers nothing', (_what, m, id) => {
    const { msg, transfer } = handleSounds(m, () => 0);
    expect(msg).toMatchObject({ type: 'soundFailed', id });
    expect(transfer).toEqual([]);
    expect(parseFromSounds(msg)).toBe(msg);
  });

  test('a clock that throws gives soundFailed with its text', () => {
    const { msg } = handleSounds({ type: 'makeSound', id: 1, key: 'echo.air', variant: 0 }, () => { throw new RangeError('no clock'); });
    expect(msg).toEqual({ type: 'soundFailed', id: 1, error: 'RangeError: no clock' });
  });
});

test('parseFromSounds: one or two channels of one length, a rate of ours, a print and a finite ms pass; anything else is null', () => {
  const good = answer(1), x = good.channels[0]!;
  const two = { ...good, channels: [x, x.slice()] };
  expect([parseFromSounds(good), parseFromSounds(two)]).toEqual([good, two]);
  for (const bad of [
    null, 'soundMade', [], {}, { ...good, type: 'made' }, { ...good, id: 0.5 }, { ...good, id: undefined }, { ...good, rate: 44100 }, { ...good, ms: NaN },
    { ...good, print: 7 }, { ...good, print: '' }, { ...good, channels: undefined }, { ...good, channels: [] }, { ...good, channels: [x, x, x] },
    { ...good, channels: [new Float64Array(3)] }, { ...good, channels: [new Float32Array(0)] }, { ...good, channels: [x, new Float32Array(2)] },
    { type: 'soundFailed', id: 1 }, { type: 'soundFailed', error: 'no id' },
  ]) expect(parseFromSounds(bad)).toBeNull();
});
