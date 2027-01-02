/**
 * The page's side of the sounds' worker (SP8c1 spec §4.4, §7.4): one worker, started by the first request and kept, that
 * makes one sound at a time; the page holds the queue. A worker that dies is replaced once and asked the same again; the
 * second death is the last. Nothing here waits on a timer.
 */
import type { MadeSound, Rate, SoundRef } from '../audio/types';
import { parseFromSounds, type MakeSoundMsg } from '../workers/protocol';
import { eventText, text, type TextureWorkerLike } from './textureClient';

/** The surface of a browser `Worker` the client uses. */
export type SoundWorkerLike = TextureWorkerLike;

export interface SoundClient {
  /** Throws while busy; does nothing once stopped or dead. */
  make(ref: SoundRef): void;
  readonly busy: boolean;
  readonly workers: 0 | 1;
  /** Twice is fine; a late reply is dropped. */
  stop(): void;
}

const DEATHS = 2;

const spawnModuleWorker = (): SoundWorkerLike =>
  new Worker(new URL('../workers/sounds.worker.ts', import.meta.url), { type: 'module' }) as unknown as SoundWorkerLike;

export function createSoundClient(o: {
  spawn?: () => SoundWorkerLike;
  made(ref: SoundRef, s: MadeSound, print: string, ms: number): void;
  /** The recipe threw: not asked again. */
  failed(ref: SoundRef, error: string): void;
  /** The worker died twice. */
  dead(error: string): void;
}): SoundClient {
  const spawn = o.spawn ?? spawnModuleWorker;
  let worker: SoundWorkerLike | null = null;
  let asked: { readonly ref: SoundRef; readonly msg: MakeSoundMsg } | null = null;
  let ids = 0, deaths = 0, ended = false;

  const release = (): void => {
    const w = worker;
    worker = null;
    if (w === null) return;
    w.onmessage = null;
    w.onerror = null;
    w.onmessageerror = null;
    w.terminate();
  };

  const died = (error: string): void => {
    release();
    deaths++;
    if (deaths < DEATHS) {
      if (asked !== null) post(asked.msg);
      return;
    }
    asked = null;
    ended = true;
    o.dead(error);
  };

  const heard = (data: unknown): void => {
    const m = parseFromSounds(data);
    if (m === null) { died('unexpected reply'); return; }
    if (asked === null || m.id !== asked.msg.id) return;
    const { ref } = asked;
    asked = null; // before the call, which may ask for the next
    if (m.type === 'soundMade') o.made(ref, { rate: m.rate as Rate, channels: m.channels }, m.print, m.ms);
    else o.failed(ref, m.error);
  };

  /** A worker released may still have an event on its way: each listener asks whether it is the one in use. */
  const start = (): SoundWorkerLike => {
    const w = spawn();
    w.onmessage = (e) => { if (w === worker) heard(e.data); };
    w.onerror = (e) => { if (w === worker) died(eventText(e)); };
    w.onmessageerror = () => { if (w === worker) died('a reply could not be read'); };
    return w;
  };

  const post = (msg: MakeSoundMsg): void => {
    try {
      worker ??= start();
      worker.postMessage(msg);
    } catch (e) {
      died(text(e));
    }
  };

  return {
    make(ref) {
      if (ended) return;
      if (asked !== null) throw new Error(`the sounds' worker is busy with ${asked.msg.key}`);
      asked = { ref, msg: { type: 'makeSound', id: ++ids, key: ref.key, variant: ref.variant } };
      post(asked.msg);
    },
    get busy() { return asked !== null; },
    get workers() { return worker === null ? 0 : 1; },
    stop() {
      ended = true;
      asked = null;
      release();
    },
  };
}
