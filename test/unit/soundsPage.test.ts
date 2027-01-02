/** The page at `/?sounds` (SP8c1 spec §7.3): its cards, what each button plays, the fingerprints, its end. */
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { PLACES, SOUND_SETS, UNITS, type PlaceId } from '../../src/audio/keys';
import { unitRefs } from '../../src/audio/model/stock';
import { PLACE_SPECS } from '../../src/audio/places/index';
import type { PlaceTable, Scene } from '../../src/audio/types';
import type { SoundWorkerLike } from '../../src/engine/soundClient';
import type { SoundEngine } from '../../src/sound/engine';
import type { RunRule } from '../../src/sound/runRule';
import { echoShares, wrongKeys } from '../../src/ui/sounds/soundsModel';
import { mountSoundsPage } from '../../src/ui/sounds/soundsPage';
import type { MakeSoundMsg, SoundFailedMsg, SoundMadeMsg } from '../../src/workers/protocol';
import { createFalseAudio, type FalseContext } from '../harness/falseAudio';
import { installDom } from './fixtures/domShim';

/** The mountain has no row here, whether it has one in the game or not: a place without one must not break the page. */
vi.mock('../../src/audio/places/index', async (original) => {
  const { PLACE_SPECS: all } = await original<typeof import('../../src/audio/places/index')>();
  return { PLACE_SPECS: Object.fromEntries(Object.entries(all).filter(([place]) => place !== 'mountain')) as PlaceTable };
});
/** The record these tests go by: each sound's print is its own name. */
vi.mock('../sounds.lock.json', async () => {
  const stock = await import('../../src/audio/model/stock'), keys = await import('../../src/audio/keys');
  const names = (['echoes', 'blocks', ...keys.PLACES] as const).flatMap((u) => stock.unitRefs(u)).map((r) => `${r.key}#${r.variant}`);
  return { default: { format: 1, sounds: Object.fromEntries(names.map((n) => [n, n])) } };
});
/** The engines made, with the tables they were given and the scenes they were told. */
const engines = vi.hoisted((): { engine: SoundEngine; specs: PlaceTable | undefined; scenes: Scene[]; under: boolean[] }[] => []);
vi.mock('../../src/sound/engine', async (original) => {
  const real = await original<typeof import('../../src/sound/engine')>();
  return { ...real, createSoundEngine: (o: Parameters<typeof real.createSoundEngine>[0]) => {
    const engine = real.createSoundEngine(o), { setScene, setUnder } = engine;
    const made = { engine, specs: o.specs, scenes: [] as Scene[], under: [] as boolean[] };
    engine.setScene = (s) => { made.scenes.push({ ...s, weight: s.weight.slice() }); setScene(s); };
    engine.setUnder = (on) => { made.under.push(on); setUnder(on); };
    engines.push(made);
    return engine;
  } };
});
/** The run rules made. */
const rules = vi.hoisted((): RunRule[] => []);
vi.mock('../../src/sound/runRule', async (original) => {
  const real = await original<typeof import('../../src/sound/runRule')>();
  return { ...real, createRunRule: (...a: Parameters<typeof real.createRunRule>) => {
    const rule = real.createRunRule(...a);
    rules.push(rule);
    return rule;
  } };
});

const nameOf = (r: { key: string; variant: number }): string => `${r.key}#${r.variant}`;
const namesOf = (...units: Parameters<typeof unitRefs>[0][]): string[] => units.flatMap((u) => unitRefs(u)).map(nameOf);
const ROWS = PLACES.filter((p) => PLACE_SPECS[p] !== undefined);

type Reply = (m: MakeSoundMsg) => SoundMadeMsg | SoundFailedMsg | 'die';
const good: Reply = (m) => ({
  type: 'soundMade', id: m.id, ms: 2, print: nameOf(m), rate: m.key.startsWith('echo.') ? 48000 : 24000,
  channels: [new Float32Array(m.key.startsWith('ambient.') ? 120_000 : 4800).fill(0.1)],
});

describe('wrongKeys', () => {
  const lock = { sounds: { 'echo.air#0': 'a', 'block.stone.step#1': 'b', 'block.stone.step#2': 'c' } };
  test('none when all the prints are the record\'s', () => {
    expect(wrongKeys(new Map(Object.entries(lock.sounds)), lock)).toEqual([]);
  });
  test('the keys that differ, those not made, and those the record lacks', () => {
    expect(wrongKeys(new Map([['echo.air#0', 'a'], ['block.stone.step#1', 'x'], ['fluid.water.splash#0', 'd']]), lock))
      .toEqual(['block.stone.step#1', 'block.stone.step#2', 'fluid.water.splash#0']);
  });
});

test('the echo goes from the tunnel alone at 2 blocks to the cave alone at 8, with equal power between', () => {
  expect(echoShares(2)).toEqual({ tunnel: 1, cave: 0 });
  expect(echoShares(8).tunnel).toBeCloseTo(0, 12);
  expect(echoShares(8).cave).toBe(1);
  expect(echoShares(4).tunnel).toBeCloseTo(Math.SQRT1_2, 12);
  expect(echoShares(4).cave).toBeCloseTo(Math.SQRT1_2, 12);
});

describe('the page', () => {
  let dom: ReturnType<typeof installDom>;
  let audios: ReturnType<typeof createFalseAudio>[];
  let workers: (SoundWorkerLike & { asked: MakeSoundMsg[]; ended: boolean; answer(): void })[];
  let frames: Map<number, FrameRequestCallback>;
  let page: { dispose(): void } | null;
  /** What the next worker's sounds answer; `held`: only when told to. */
  let reply: Reply;
  let held: boolean;

  beforeEach(() => {
    dom = installDom();
    audios = [];
    workers = [];
    engines.length = 0;
    rules.length = 0;
    frames = new Map();
    page = null;
    reply = good;
    held = false;
    let ids = 0;
    vi.stubGlobal('requestAnimationFrame', (f: FrameRequestCallback) => { frames.set(++ids, f); return ids; });
    vi.stubGlobal('cancelAnimationFrame', (id: number) => { frames.delete(id); });
  });
  afterEach(() => {
    page?.dispose();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  function spawn(): SoundWorkerLike {
    let answered = 0;
    const w: (typeof workers)[number] = {
      asked: [], ended: false, onmessage: null, onerror: null,
      postMessage(m) {
        w.asked.push(m as MakeSoundMsg);
        if (!held) w.answer();
      },
      answer() {
        const r = reply(w.asked[answered++]!);
        if (r === 'die') w.onerror?.(new Error('the worker fell'));
        else w.onmessage?.({ data: r });
      },
      terminate() { w.ended = true; },
    };
    workers.push(w);
    return w;
  }
  const mount = (): void => {
    page = mountSoundsPage(dom.body as unknown as HTMLElement, {
      spawn,
      context: () => {
        const a = createFalseAudio();
        audios.push(a);
        return a.context;
      },
    });
  };
  const turn = async (): Promise<void> => { for (let i = 0; i < 6; i++) await Promise.resolve(); };
  /** Frames of the page, each after 20 ms of the clock. */
  async function run(n: number): Promise<void> {
    for (let i = 0; i < n; i++) {
      await turn();
      audios.at(-1)!.advance(0.02);
      const due = [...frames.values()];
      frames.clear();
      for (const f of due) f(0);
    }
  }
  const contextOf = (i = -1): FalseContext => audios.at(i)!.context as unknown as FalseContext;
  const asked = (): string[] => workers.flatMap((w) => w.asked.map(nameOf));
  const click = (id: string): void => dom.el(id).click();
  const buttons = (card: string): string[] => dom.el(card).querySelectorAll('button').map((b) => b.id.slice(card.length + 1));
  const scene = (): Scene => engines.at(-1)!.scenes.at(-1)!;
  /** The places with a weight, in the last scene. */
  const heard = (): string[] => UNITS.filter((_, i) => scene().weight[i]! > 0);

  test('a card for each set of blocks, for water, lava and each place, with its buttons', () => {
    mount();
    for (const set of SOUND_SETS) expect(buttons(`sounds-set-${set}`), set).toEqual(['step', 'break', 'place', 'walk']);
    for (const fluid of ['water', 'lava']) expect(buttons(`sounds-fluid-${fluid}`), fluid).toEqual(['splash', 'stroke']);
    for (const place of ROWS) {
      const spec = PLACE_SPECS[place]!, layers = [...spec.beds, ...spec.loose].map((l) => `layer-${l.layer}`);
      expect(buttons(`sounds-place-${place}`), place).toEqual(['play', ...(place.startsWith('forest') ? ['other'] : []), ...layers]);
    }
    expect(dom.el('sounds-place-forest-other').textContent).toBe('Night');
    expect(dom.el('sounds-place-forest-night-other').textContent).toBe('Day');
  });

  test('a place without a row has a card that says so, and breaks nothing', () => {
    mount();
    expect(buttons('sounds-place-mountain')).toEqual([]);
    expect(dom.el('sounds-place-mountain').textContent).toContain('No sound yet');
    expect(dom.el('sounds-status').dataset.state).toBe('done');
  });

  test('makes the echoes, the blocks and the places in that order, and says that all match', () => {
    held = true;
    mount();
    const status = dom.el('sounds-status');
    expect(status.dataset.state).toBe('making');
    held = false;
    workers[0]!.answer();
    expect(asked()).toEqual(namesOf('echoes', 'blocks', ...PLACES));
    expect([status.dataset.state, status.dataset.wrong, status.textContent]).toEqual(['done', '', 'All sounds match the record']);
    expect(dom.el('sounds-times').textContent).toContain('echoes 6 ms, blocks 210 ms, meadow 4 ms');
    expect(dom.el('sounds-place-meadow').textContent).toContain('Made in 4 ms');
  });

  test('the sounds that differ and those that cannot be made are named', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    reply = (m) => {
      if (nameOf(m) === 'block.sand.step#1') return { type: 'soundFailed', id: m.id, error: 'RangeError: no' };
      return nameOf(m) === 'echo.cave#0' ? { ...good(m) as SoundMadeMsg, print: 'other' } : good(m);
    };
    mount();
    const status = dom.el('sounds-status');
    expect([status.dataset.state, status.dataset.wrong]).toEqual(['done', 'echo.cave#0 block.sand.step#1']);
    expect(status.textContent).toBe('Differ from the record: echo.cave#0, block.sand.step#1');
  });

  test('a worker that dies twice: failed, and the keys not made are named', () => {
    reply = (m) => (nameOf(m) === 'echo.air#0' ? 'die' : good(m));
    mount();
    const status = dom.el('sounds-status');
    expect(workers).toHaveLength(2);
    expect(status.dataset.state).toBe('failed');
    expect(status.dataset.wrong!.split(' ')).toEqual(namesOf('echoes', 'blocks', ...PLACES).slice(2));
    expect(status.textContent).toMatch(/the worker fell.*echo\.air#0/);
  });

  test('a button plays its sound; Walk is a step each 0.35 s on the audio clock, with no timer', async () => {
    const timeout = vi.spyOn(globalThis, 'setTimeout'), interval = vi.spyOn(globalThis, 'setInterval');
    mount();
    await run(12);
    click('sounds-set-stone-break');
    await run(1);
    expect(engines[0]!.engine.counts().played).toBe(1);
    const before = contextOf().made.length;
    click('sounds-set-grass-walk');
    const starts = contextOf().made.slice(before).map((s) => s.startsAt);
    expect(starts).toHaveLength(8);
    for (let i = 1; i < starts.length; i++) expect(starts[i]! - starts[i - 1]!).toBeCloseTo(0.35, 9);
    click('sounds-fluid-water-splash');
    expect(engines[0]!.engine.counts().played).toBe(10);
    expect(timeout).not.toHaveBeenCalled();
    expect(interval).not.toHaveBeenCalled();
  });

  test('a click before the sound is made, or before the browser has started the clock, sounds when it can', async () => {
    held = true;
    mount();
    click('sounds-set-stone-step');
    await run(2);
    expect(engines[0]!.engine.counts().played).toBe(0);
    held = false;
    workers[0]!.answer();
    await run(12);
    expect(engines[0]!.engine.counts().played).toBe(1);
  });

  test('a place asked for is made after the blocks and before the rest', () => {
    held = true;
    mount();
    click('sounds-place-river-play');
    held = false;
    workers[0]!.answer();
    expect(asked()).toEqual(namesOf('echoes', 'blocks', 'river', ...PLACES.filter((p) => p !== 'river')));
  });

  test('one place at a time: the next one takes its place, is made again, and the last one is let go', async () => {
    mount();
    const { engine } = engines[0]!, made = asked().length, meadow = unitRefs('meadow'), desert = unitRefs('desert');
    click('sounds-place-meadow-play');
    await run(20);
    expect(asked().slice(made)).toEqual(namesOf('meadow'));
    expect(dom.el('sounds-place-meadow').textContent).toContain('Made in 4 ms'); // the first making's alone
    expect(heard()).toEqual(['meadow']);
    expect(engine.counts().beds).toBe(PLACE_SPECS.meadow!.beds.length);
    expect(dom.el('sounds-place-meadow-play').textContent).toBe('Stop');
    click('sounds-place-desert-play');
    await run(20);
    expect(heard()).toEqual(['desert']);
    expect(dom.el('sounds-place-meadow-play').textContent).toBe('Play');
    expect([meadow.some((r) => engine.has(r)), desert.every((r) => engine.has(r))]).toEqual([false, true]);
    click('sounds-place-desert-play');
    expect(heard()).toEqual([]);
    expect(engines).toHaveLength(1);
    expect(dom.el('sounds-status').dataset.state).toBe('done');
  });

  test('the woods change between day and night', async () => {
    mount();
    click('sounds-place-forest-play');
    click('sounds-place-forest-other');
    await run(20);
    expect(heard()).toEqual(['forest-night']);
    expect(scene().warmNight).toBe(1); // the crickets
    expect(engines[0]!.engine.counts().beds).toBe(PLACE_SPECS['forest-night']!.beds.length);
    click('sounds-place-forest-night-other');
    expect(heard()).toEqual(['forest']);
  });

  test('a layer alone: the engine is stopped and another one holds that layer, the blocks too', async () => {
    mount();
    await run(12);
    click('sounds-place-forest-play');
    await run(20);
    click('sounds-place-forest-layer-air');
    expect(engines).toHaveLength(2);
    expect(engines[0]!.engine.state).toBe('closed');
    const specs = engines[1]!.specs as Partial<Record<PlaceId, { beds: { layer: string }[]; loose: unknown[] }>>;
    expect(Object.keys(specs)).toEqual(['forest']);
    expect([specs.forest!.beds.map((b) => b.layer), specs.forest!.loose]).toEqual([['air'], []]);
    await run(20);
    expect(engines[1]!.engine.counts()).toMatchObject({ beds: 1, contexts: 1 });
    expect(dom.el('sounds-place-forest-layer-air').getAttribute('aria-pressed')).toBe('true');
    expect(dom.el('sounds-place-forest-play').textContent).toBe('Play');
    click('sounds-set-wood-step');
    expect(engines[1]!.engine.counts().played).toBe(1);
    click('sounds-place-forest-play');
    await run(20);
    expect(engines).toHaveLength(3);
    expect(engines[2]!.engine.counts().beds).toBe(PLACE_SPECS.forest!.beds.length);
    expect(dom.el('sounds-place-forest-layer-air').getAttribute('aria-pressed')).toBe('false');
  });

  test('the echo\'s size and amount, and Under water, reach the engine, also the next one', () => {
    mount();
    const set = (id: string, value: string): void => {
      dom.el(id).value = value;
      dom.el(id).dispatchEvent(new Event('input'));
    };
    expect([scene().tunnel, scene().cave]).toEqual([0, 0]);
    set('sounds-echo-size', '2');
    set('sounds-echo-amount', '50');
    expect([scene().tunnel, scene().cave]).toEqual([0.5, 0]);
    set('sounds-echo-size', '8');
    expect(scene().tunnel).toBeCloseTo(0, 12);
    expect(scene().cave).toBe(0.5);
    const under = dom.el('sounds-under') as unknown as { checked: boolean };
    under.checked = true;
    dom.el('sounds-under').dispatchEvent(new Event('change'));
    expect(engines[0]!.under.at(-1)).toBe(true);
    click('sounds-place-river-layer-run');
    expect(engines).toHaveLength(2);
    expect([engines[1]!.under.at(-1), scene().cave]).toEqual([true, 0.5]);
  });

  test('a cave, whose drops need the echo, turns it on if it is at 0, and where one can see it', () => {
    mount();
    click('sounds-place-meadow-play');
    expect(scene().cave).toBe(0);
    click('sounds-place-cave-play');
    expect([dom.el('sounds-echo-size').value, dom.el('sounds-echo-amount').value]).toEqual(['8', '100']);
    expect(scene().cave).toBe(1);
  });

  test('without an AudioContext the prints are checked all the same, and a line says why nothing sounds', () => {
    page = mountSoundsPage(dom.body as unknown as HTMLElement, { spawn, context: () => { throw new Error('no audio here'); } });
    expect(dom.el('sounds-status').dataset.state).toBe('done');
    expect(dom.el('sounds-silent').textContent).toContain('no audio here');
    expect(() => { click('sounds-set-stone-step'); click('sounds-place-meadow-play'); click('sounds-place-meadow-layer-air'); }).not.toThrow();
  });

  test('a hidden tab falls silent, and sounds again when it comes back', async () => {
    mount();
    click('sounds-place-meadow-play');
    await run(20);
    const visible = (v: 'visible' | 'hidden'): void => {
      dom.document.visibilityState = v;
      dom.document.dispatchEvent(new Event('visibilitychange'));
    };
    visible('hidden');
    await run(5);
    expect(contextOf().state).toBe('suspended');
    visible('visible');
    await run(1);
    expect(contextOf().state).toBe('running');
  });

  test('dispose() leaves no listener, no frame, no context and no worker', async () => {
    const added = vi.spyOn(dom.document, 'addEventListener'), removed = vi.spyOn(dom.document, 'removeEventListener');
    mount();
    click('sounds-place-meadow-play');
    await run(20);
    click('sounds-place-meadow-layer-air');
    await run(20);
    const stop = vi.spyOn(rules[0]!, 'stop');
    page!.dispose();
    page!.dispose();
    await turn();
    expect(audios.map((a) => a.context.state)).toEqual(['closed', 'closed']);
    expect(engines.map((e) => e.engine.counts().contexts)).toEqual([0, 0]);
    expect(workers.map((w) => w.ended)).toEqual([true]);
    expect([rules.length, stop.mock.calls.length]).toEqual([1, 1]);
    expect(added.mock.calls.length).toBeGreaterThan(0);
    expect(removed.mock.calls.map((c) => [c[0], c[1]])).toEqual(added.mock.calls.map((c) => [c[0], c[1]]));
    expect(frames.size).toBe(0);
    expect(dom.body.children).toEqual([]);
  });
});
