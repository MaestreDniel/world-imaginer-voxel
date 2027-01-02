/** The page at `/?sounds` (SP8c1 spec §7.3): its cards, what each button plays, the fingerprints, its end. */
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { PLACES, SOUND_SETS, UNITS, type PlaceId } from '../../src/audio/keys';
import { unitRefs } from '../../src/audio/model/stock';
import { PLACE_SPECS } from '../../src/audio/places/index';
import type { MadeSound, PlaceTable, Scene } from '../../src/audio/types';
import { makeSound } from '../../src/audio/synth/index';
import type { SoundWorkerLike } from '../../src/engine/soundClient';
import type { SoundEngine } from '../../src/sound/engine';
import type { RunRule } from '../../src/sound/runRule';
import { clipTarget, levelOf, matchGain, placeLufs } from '../../src/ui/sounds/compare';
import { echoShares, wrongKeys } from '../../src/ui/sounds/soundsModel';
import { mountSoundsPage } from '../../src/ui/sounds/soundsPage';
import type { MakeSoundMsg, SoundFailedMsg, SoundMadeMsg } from '../../src/workers/protocol';
import { createFalseAudio, type FalseContext } from '../harness/falseAudio';
import { mixPlace } from '../harness/soundMixer';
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

test('an approved clip\'s name gives its card; any other gives none', () => {
  const clips = ['pradera', 'bosque', 'bosque-noche-con', 'selva-con', 'pantano-sin', 'sabana-con', 'desierto', 'nieve', 'montana', 'costa', 'rio',
    'horno-a', 'cueva', 'cueva-frondosa', 'cueva-espeleotemas', 'abismo'];
  expect(clips.map((c) => clipTarget(`amb-${c}.mp3`))).toEqual(PLACES.map((p) => `sounds-place-${p}`));
  expect(['piedra-2', 'hierba-1', 'arena-3', 'madera-2', 'nieve-2', 'cristal-3', 'agua-1'].map((c) => clipTarget(`bloque-${c}.mp3`)))
    .toEqual(['sounds-set-stone', 'sounds-set-grass', 'sounds-set-sand', 'sounds-set-wood', 'sounds-set-snow', 'sounds-set-glass', 'sounds-fluid-water']);
  expect(['bloque-piedra-1.mp3', 'amb-selva.mp3', 'amb-pradera.wav', 'paseo.mp3', ''].map(clipTarget)).toEqual([null, null, null, null, null]);
});

describe('matchGain', () => {
  const noise = (amplitude: number, spike = 0): MadeSound => {
    let seed = 7;
    const x = Float32Array.from({ length: 96_000 }, () => amplitude * ((seed = (seed * 16807) % 2147483647) / 2147483647 * 2 - 1));
    if (spike > 0) x[40_000] = spike;
    return { rate: 48000, channels: [x, x] };
  };
  const turned = (s: MadeSound, db: number): MadeSound => ({ ...s, channels: s.channels.map((x) => x.map((v) => v * 10 ** (db / 20))) });
  const after = (ours: MadeSound, file: MadeSound) => {
    const gains = matchGain(levelOf(ours), levelOf(file));
    return { gains, ours: levelOf(turned(ours, gains.ours)), file: levelOf(turned(file, gains.file)) };
  };
  test('two signals 12 dB apart come within 0.5 dB, either way round, and the game\'s stays as it is', () => {
    for (const [a, b] of [[0.2, 0.05], [0.05, 0.2]] as const) {
      const r = after(noise(a), noise(b));
      expect(Math.abs(levelOf(noise(a)).lufs - levelOf(noise(b)).lufs)).toBeCloseTo(12.04, 1);
      expect(Math.abs(r.ours.lufs - r.file.lufs)).toBeLessThan(0.5);
      expect(r.gains.ours).toBeCloseTo(0, 9);
    }
  });
  test('the louder one comes down rather than let the other pass a peak of −1 dBFS', () => {
    const r = after(noise(0.2), noise(0.05, 0.5));
    expect(r.file.peakDb).toBeCloseTo(-1, 3);
    expect(r.gains.ours).toBeLessThan(-5);
    expect(Math.abs(r.ours.lufs - r.file.lufs)).toBeLessThan(0.5);
  });
  test('the measure is BS.1770\'s: 1 kHz at full scale on one channel is −3 LUFS', () => {
    const x = Float32Array.from({ length: 96_000 }, (_, i) => Math.sin(2 * Math.PI * 997 * i / 48_000));
    expect(levelOf({ rate: 48000, channels: [x] }).lufs).toBeCloseTo(-3.01, 1);
  });
});

/** dB. The volcano without its loose sounds is 0.5 lower; the coast's slow swells make its 120 s louder or softer than its mean. */
test.each([['meadow', 0.25], ['volcano', 0.25], ['cave', 0.25], ['coast', 0.5]] as const)('placeLufs: %s, from its parts, is as loud as its mix', (place, most) => {
  const channels = mixPlace(place, { seconds: 120, seed: 1 });
  const parts = placeLufs(PLACE_SPECS[place]!, (layer, variant) => makeSound({ key: `ambient.${place}.${layer}`, variant }));
  expect(Math.abs(parts - levelOf({ rate: 48000, channels }).lufs)).toBeLessThan(most);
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

  /** What a screen reader calls it: the texts of the elements that label it. */
  const spoken = (id: string): string => (dom.el(id).getAttribute('aria-labelledby') ?? '').split(' ').map((by) => dom.el(by).textContent).join(' ');

  test('each card is a section under its own name, and its buttons are called by the card\'s name and their own', () => {
    mount();
    for (const set of SOUND_SETS) expect(dom.el(`sounds-set-${set}`).tagName.toLowerCase(), set).toBe('section');
    expect(['sounds-set-stone', 'sounds-fluid-lava', 'sounds-place-forest-night', 'sounds-place-mountain'].map(spoken)).toEqual(['Stone', 'Lava', 'Forest night', 'Mountain']);
    expect(['sounds-set-stone-step', 'sounds-fluid-water-splash', 'sounds-place-forest-other'].map(spoken)).toEqual(['Stone Step', 'Water Splash', 'Forest Night']);
    const all = dom.body.querySelectorAll('section').flatMap((c) => c.querySelectorAll('button')).map((b) => spoken(b.id));
    expect(all.length).toBeGreaterThan(100);
    expect(new Set(all).size).toBe(all.length);
    click('sounds-place-meadow-play');
    expect(spoken('sounds-place-meadow-play')).toBe('Meadow Stop');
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

  test('a worker that never answers: after 15 s of frames another one, after 15 more the same line, and no timer', () => {
    const timers = [vi.spyOn(globalThis, 'setTimeout'), vi.spyOn(globalThis, 'setInterval')];
    held = true;
    mount();
    const status = dom.el('sounds-status');
    let at = 5_000;
    const frame = (n: number): void => {
      for (let i = 0; i < n; i++) {
        const due = [...frames.values()];
        frames.clear();
        for (const f of due) f(at += 100);
      }
    };
    frame(145);
    expect([workers.length, status.dataset.state]).toEqual([1, 'making']);
    frame(10);
    expect([workers.length, workers[0]!.ended, status.dataset.state]).toEqual([2, true, 'making']);
    frame(155);
    expect([workers.length, workers[1]!.ended, status.dataset.state]).toEqual([2, true, 'failed']);
    expect(status.textContent).toMatch(/no answer in 15 s/);
    expect(timers.map((t) => t.mock.calls.length)).toEqual([0, 0]);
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

  describe('compare with a file', () => {
    /** What the browser reads in a file, by its text; absent: it cannot. */
    let readable: Record<string, MadeSound>;
    let decoded: string[];
    const tone = (amplitude: number, seconds: number, rate: MadeSound['rate'] = 48000, sides = 1): MadeSound =>
      ({ rate, channels: Array.from({ length: sides }, () => Float32Array.from({ length: seconds * rate }, (_, i) => amplitude * Math.sin(2 * Math.PI * 500 * i / rate))) });

    /** The game's sounds, the same for all of them: to make each its own took most of these tests' time. */
    const long = tone(0.1, 5, 24000).channels, short = tone(0.1, 0.1, 24000).channels;

    beforeEach(() => {
      readable = { meadow: tone(0.05, 2), stone: tone(0.4, 2, 48000, 2), six: tone(0.1, 1, 48000, 6) };
      decoded = [];
      reply = (m) => ({ ...good(m) as SoundMadeMsg, channels: m.key.startsWith('ambient.') ? long : short });
      vi.stubGlobal('OfflineAudioContext', class {
        readonly rate: number;
        constructor(_channels: number, _length: number, rate: number) { this.rate = rate; }
        async decodeAudioData(bytes: ArrayBuffer): Promise<unknown> {
          const text = new TextDecoder().decode(bytes), s = readable[text];
          decoded.push(`${text} ${this.rate}`);
          if (s === undefined) throw new DOMException('Unable to decode audio data', 'EncodingError');
          return { numberOfChannels: s.channels.length, getChannelData: (c: number) => s.channels[c]!.slice() };
        }
      });
    });
    const pick = (id: string, ...files: [name: string, text: string][]): void => {
      (dom.el(id) as unknown as { files: File[] }).files = files.map(([name, text]) => new File([text], name));
      dom.el(id).value = `C:\\fakepath\\${files[0]![0]}`;
      dom.el(id).dispatchEvent(new Event('change'));
    };
    /** Until a file is read: its bytes come after more than the page's own turns. */
    const reading = async (): Promise<void> => { for (let i = 0; i < 5; i++) await new Promise((r) => { setImmediate(r); }); };
    const line = (card: string): string => dom.el(`${card}-file`).textContent;
    const pressed = (card: string): (string | null)[] => ['ours', 'file'].map((side) => dom.el(`${card}-hear-${side}`).getAttribute('aria-pressed'));
    /** What the last context's sources play, those that loop: the seconds of each. */
    const loops = (): number[] => contextOf().made.filter((s) => s.loop && s.live).map((s) => s.buffer!.duration);

    /** LUFS of the one sound that loops now, as it was loaded and by its place's weight. */
    const loudnessHeard = (): number => {
      const [source, ...others] = contextOf().made.filter((s) => s.loop && s.live), buffer = source!.buffer!;
      expect([others.length, heard().length]).toEqual([0, 1]);
      const channels = Array.from({ length: buffer.numberOfChannels }, (_, c) => buffer.getChannelData(c));
      return levelOf({ rate: 48000, channels }).lufs + 20 * Math.log10(Math.max(...scene().weight));
    };

    test('both sides are as loud: the file by what is loaded, the game by its weight when the file may not go higher', async () => {
      const spiked = tone(0.02, 2);
      spiked.channels[0]![40_000] = 0.7;
      readable['spiked'] = spiked;
      mount();
      for (const [text, lowered] of [['stone', false], ['spiked', true]] as const) {
        pick('sounds-file', ['bloque-piedra-2.mp3', text]);
        await reading();
        click('sounds-set-stone-hear-ours');
        await run(60);
        const ours = loudnessHeard(), weight = Math.max(...scene().weight);
        if (lowered) expect(weight, text).toBeLessThan(0.9);
        else expect(weight, text).toBeCloseTo(1, 6);
        click('sounds-set-stone-hear-file');
        await run(60);
        expect(Math.abs(loudnessHeard() - ours), text).toBeLessThan(0.1);
      }
    });

    test('a place\'s file is as loud as the place', async () => {
      mount();
      pick('sounds-file', ['amb-pradera.mp3', 'meadow']);
      await reading();
      click('sounds-place-meadow-hear-file');
      await run(60);
      expect(loudnessHeard()).toBeCloseTo(placeLufs(PLACE_SPECS.meadow!, () => ({ rate: 24000, channels: long })), 1);
    });

    test('a set of blocks\' clip: four steps, a break and a place, at the approved clips\' times', async () => {
      const loud: Record<string, number> = { 'block.stone.step#0': 0.1, 'block.stone.step#1': 0.2, 'block.stone.step#2': 0.3, 'block.stone.step#3': 0.4, 'block.stone.break#0': 0.5, 'block.stone.place#0': 0.6 };
      reply = (m) => ({ ...good(m) as SoundMadeMsg, channels: tone(loud[nameOf(m)] ?? 0.9, 0.1, 24000).channels });
      mount();
      pick('sounds-file', ['bloque-piedra-2.mp3', 'stone']);
      await reading();
      click('sounds-set-stone-hear-ours');
      await run(20);
      const x = contextOf().made.find((s) => s.loop && s.live)!.buffer!.getChannelData(0), found: [number, number][] = [];
      for (let i = 0; i < x.length; i++) if (Math.abs(x[i]!) > 1e-4) { // each sound: its start and its peak
        const from = i, to = i + 4800;
        let peak = 0;
        for (; i < to; i++) peak = Math.max(peak, Math.abs(x[i]!));
        found.push([Number((from / 48_000).toFixed(2)), Number(peak.toFixed(2))]);
      }
      expect(found).toEqual([[0.2, 0.1], [0.56, 0.2], [0.91, 0.3], [1.27, 0.4], [1.95, 0.5], [3.05, 0.6]]);
    });

    test('a file given to a second card while the first is compared: the first goes on, and the second is read when it is heard', async () => {
      mount();
      pick('sounds-file', ['amb-pradera.mp3', 'meadow']);
      await reading();
      click('sounds-place-meadow-hear-ours');
      await run(20);
      pick('sounds-file', ['bloque-piedra-2.mp3', 'stone']);
      await reading();
      expect(line('sounds-set-stone')).toBe('bloque-piedra-2.mp3: ready');
      dom.el('sounds-echo-size').dispatchEvent(new Event('input')); // gives the scene again
      expect(heard()).toEqual(['meadow']);
      click('sounds-place-meadow-hear-file');
      await run(200);
      expect([heard().length, loops(), pressed('sounds-place-meadow')]).toEqual([1, [2], ['false', 'true']]);
      expect(line('sounds-place-meadow')).toContain('at the game\'s loudness');
      expect(decoded).toEqual(['meadow 48000']);
      readable['longer'] = tone(0.05, 3);
      pick('sounds-file', ['bloque-piedra-2.mp3', 'longer']);
      click('sounds-set-stone-hear-file');
      await reading();
      await run(60);
      expect([loops(), decoded]).toEqual([[3], ['meadow 48000', 'longer 48000']]);
    });

    test('the same file can be chosen again: the inputs are cleared', () => {
      mount();
      pick('sounds-file', ['amb-pradera.mp3', 'meadow']);
      pick('sounds-folder', ['amb-pradera.mp3', 'meadow']);
      expect([dom.el('sounds-file').value, dom.el('sounds-folder').value]).toEqual(['', '']);
    });

    test('the worker dead before the game\'s sound is made: the card says that it cannot be, and the file is heard as it is', async () => {
      held = true;
      mount();
      pick('sounds-file', ['amb-rio.mp3', 'meadow']);
      await reading();
      click('sounds-place-river-hear-file');
      expect(line('sounds-place-river')).toContain('being made');
      held = false;
      reply = () => 'die';
      workers[0]!.answer();
      expect(dom.el('sounds-status').dataset.state).toBe('failed');
      await run(60);
      expect(line('sounds-place-river')).toBe('amb-rio.mp3: ready; the game\'s sound cannot be made');
      expect(loops()).toEqual([2]);
      const given = readable['meadow']!.channels[0]!;
      expect(loudnessHeard()).toBeCloseTo(levelOf({ rate: 48000, channels: [given, given] }).lufs, 6);
      pick('sounds-file', ['bloque-piedra-2.mp3', 'stone']);
      click('sounds-set-stone-hear-file');
      await reading();
      expect(line('sounds-set-stone')).toContain('cannot be made');
    });

    test('a compared place that was let go, and the worker dies as it makes it again: the card says that the game\'s side is gone', async () => {
      mount();
      pick('sounds-file', ['amb-pradera.mp3', 'meadow']);
      await reading();
      click('sounds-place-meadow-hear-ours');
      expect(line('sounds-place-meadow')).toContain('at the game\'s loudness');
      click('sounds-place-river-play');
      reply = () => 'die';
      click('sounds-place-meadow-hear-ours');
      expect(dom.el('sounds-status').dataset.state).toBe('failed');
      expect(line('sounds-place-meadow')).toBe('amb-pradera.mp3: ready; the game\'s sound cannot be made');
      click('sounds-place-meadow-hear-file');
      await run(60);
      expect([loops(), heard().length]).toEqual([[2], 1]);
    });

    test('once the worker is dead no place is let go, as none can be made again: the compared one is heard after another was asked for', async () => {
      held = true;
      mount();
      pick('sounds-file', ['amb-pradera.mp3', 'meadow']);
      await reading();
      click('sounds-place-meadow-hear-ours');
      while (!line('sounds-place-meadow').includes('at the game\'s loudness')) workers[0]!.answer();
      reply = () => 'die';
      held = false;
      workers[0]!.answer();
      expect(dom.el('sounds-status').dataset.state).toBe('failed');
      click('sounds-place-river-play');
      click('sounds-place-meadow-hear-ours');
      await run(60);
      expect(line('sounds-place-meadow')).toMatch(/at the game's loudness \([^)]*\)$/);
      expect(loops().length).toBeGreaterThan(0);
    });

    test('one of the game\'s sounds cannot be made: the file is matched to the others, and the card says so', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      const all = reply;
      reply = (m) => (nameOf(m) === 'block.stone.break#0' ? { type: 'soundFailed', id: m.id, error: 'RangeError: no' } : all(m));
      mount();
      pick('sounds-file', ['bloque-piedra-2.mp3', 'stone']);
      await reading();
      click('sounds-set-stone-hear-ours');
      expect(line('sounds-set-stone')).toMatch(/at the game's loudness \(.*\); part of the game's sound cannot be made$/);
    });

    test('a file of another name: the line says what to do, and the list of cards appears', async () => {
      mount();
      pick('sounds-file', ['paseo.mp3', 'meadow']);
      expect(dom.el('sounds-file-news').textContent).toBe('paseo.mp3: choose the card to compare it with');
      expect(dom.el('sounds-file-card').parentElement!.hidden).toBe(false);
    });

    test('the two buttons of a comparison carry the card\'s name too', async () => {
      mount();
      pick('sounds-file', ['bloque-piedra-2.mp3', 'stone']);
      await reading();
      expect(['ours', 'file'].map((side) => dom.el(`sounds-set-stone-hear-${side}`).getAttribute('aria-labelledby')))
        .toEqual(['ours', 'file'].map((side) => `sounds-set-stone-title sounds-set-stone-hear-${side}`));
    });

    test('a folder with one name twice: the cards are counted, not the files', async () => {
      mount();
      pick('sounds-folder', ['amb-pradera.mp3', 'meadow'], ['amb-pradera.mp3', 'stone'], ['bloque-piedra-2.mp3', 'stone']);
      expect(dom.el('sounds-file-news').textContent).toBe('2 of its 3 files are on their cards');
    });

    test('one file goes to its card, is read at once at 48 kHz, and the card says it is ready; nothing sounds yet', async () => {
      mount();
      pick('sounds-file', ['amb-pradera.mp3', 'meadow']);
      await reading();
      expect(line('sounds-place-meadow')).toBe('amb-pradera.mp3: ready');
      expect(decoded).toEqual(['meadow 48000']);
      expect(dom.el('sounds-place-meadow').scrolledIntoView).toHaveLength(1);
      expect([engines.length, heard()]).toEqual([1, []]);
    });

    test('a place: an engine of its own holds it and a made-up one of one still bed, and the buttons move the weight', async () => {
      mount();
      pick('sounds-file', ['amb-pradera.mp3', 'meadow']);
      await reading();
      click('sounds-place-meadow-hear-file');
      await run(20);
      expect(engines).toHaveLength(2);
      expect(engines[0]!.engine.state).toBe('closed');
      const specs = Object.values(engines[1]!.specs!);
      expect(specs).toContain(PLACE_SPECS.meadow);
      const own = specs.find((s) => s !== PLACE_SPECS.meadow)!;
      expect([own.beds.length, own.beds[0]!.hop, own.beds[0]!.movement, own.loose]).toEqual([1, false, { kind: 'still' }, []]);
      expect(heard()).toEqual([own.place]);
      expect(loops()).toEqual([2]); // once, and not as two voices half a lap apart
      expect(pressed('sounds-place-meadow')).toEqual(['false', 'true']);
      expect(line('sounds-place-meadow')).toMatch(/ready, at the game's loudness \(file [+−]\d+\.\d dB/);
      click('sounds-place-meadow-hear-ours');
      expect(heard()).toEqual(['meadow']);
      expect(pressed('sounds-place-meadow')).toEqual(['true', 'false']);
      await run(5);
      expect(loops()).toContain(2); // the two cross: the file is still going out
      await run(50);
      expect(loops().every((s) => s === 5)).toBe(true);
      expect(engines).toHaveLength(2);
      click('sounds-place-meadow-hear-ours');
      expect([heard(), pressed('sounds-place-meadow')]).toEqual([[], ['false', 'false']]);
    });

    test('a set of blocks: its clip is a made-up place too, both as loud as the game plays blocks', async () => {
      mount();
      pick('sounds-file', ['bloque-piedra-2.mp3', 'stone']);
      await reading();
      click('sounds-set-stone-hear-ours');
      await run(20);
      const specs = Object.values(engines[1]!.specs!);
      expect(specs.map((s) => s.beds.map((b) => [b.hop, b.level]))).toEqual([[[false, 19.5]], [[false, 19.5]]]);
      expect(loops()).toEqual([3.9]);
      click('sounds-set-stone-hear-file');
      await run(60);
      expect(loops()).toEqual([2]);
    });

    test('the game\'s sound not made yet: the card says so, and it is heard when it is', async () => {
      held = true;
      mount();
      pick('sounds-file', ['amb-rio.mp3', 'meadow']);
      await reading();
      click('sounds-place-river-hear-file');
      expect(line('sounds-place-river')).toContain('being made');
      expect(heard()).toEqual([]);
      held = false;
      workers[0]!.answer();
      await run(20);
      expect(line('sounds-place-river')).toContain('at the game\'s loudness');
      expect(loops()).toEqual([2]);
    });

    test('a file the browser cannot read, or of six channels, gives a line on its card, and the page goes on', async () => {
      mount();
      pick('sounds-file', ['amb-costa.mp3', 'no sound']);
      click('sounds-place-coast-hear-file');
      await reading();
      expect(line('sounds-place-coast')).toBe('amb-costa.mp3 cannot be read: Unable to decode audio data');
      expect((dom.el('sounds-place-coast-hear-file') as unknown as { disabled: boolean }).disabled).toBe(true);
      expect([heard(), pressed('sounds-place-coast')]).toEqual([[], ['false', 'false']]);
      pick('sounds-file', ['amb-costa.mp3', 'six']);
      await reading();
      expect(line('sounds-place-coast')).toContain('6 channels');
      click('sounds-place-coast-play');
      await run(20);
      expect(heard()).toEqual(['coast']);
    });

    test('a name that is no clip\'s: the user picks the card', async () => {
      mount();
      const label = dom.el('sounds-file-card').parentElement!;
      expect(label.hidden).toBe(true);
      pick('sounds-file', ['mine.wav', 'meadow']);
      expect(label.hidden).toBe(false);
      dom.el('sounds-file-card').value = 'sounds-fluid-water';
      dom.el('sounds-file-card').dispatchEvent(new Event('change'));
      await reading();
      expect(line('sounds-fluid-water')).toBe('mine.wav: ready');
    });

    test('a folder: each approved clip on its card, read when it is heard, and only the last one kept', async () => {
      mount();
      pick('sounds-folder', ['amb-pradera.mp3', 'meadow'], ['notes.txt', 'x'], ['bloque-piedra-2.mp3', 'stone'], ['bloque-piedra-1.mp3', 'x']);
      await reading();
      expect(dom.el('sounds-file-news').textContent).toBe('2 of its 4 files are on their cards');
      expect(decoded).toEqual([]);
      click('sounds-place-meadow-hear-file');
      await reading();
      click('sounds-set-stone-hear-file');
      await reading();
      await run(60);
      expect(line('sounds-place-meadow')).toBe('amb-pradera.mp3: ready');
      click('sounds-place-meadow-hear-file');
      expect(heard()).toEqual([]); // to be read again
      await reading();
      await run(60);
      expect(decoded).toEqual(['meadow 48000', 'stone 48000', 'meadow 48000']);
      expect(loops()).toEqual([2]);
      expect(pressed('sounds-set-stone')).toEqual(['false', 'false']);
    });

    test('from one card to another and back before the first file is read: a reading overtaken changes nothing', async () => {
      mount();
      pick('sounds-folder', ['amb-pradera.mp3', 'meadow'], ['bloque-piedra-2.mp3', 'stone']);
      const decode = OfflineAudioContext.prototype.decodeAudioData, late: (() => void)[] = [];
      vi.spyOn(OfflineAudioContext.prototype, 'decodeAudioData').mockImplementation(async function (this: OfflineAudioContext, bytes) {
        await new Promise<void>((r) => { late.push(r); });
        return decode.call(this, bytes);
      });
      click('sounds-place-meadow-hear-file');
      click('sounds-set-stone-hear-file');
      click('sounds-place-meadow-hear-file');
      await reading();
      expect(late).toHaveLength(3);
      late[2]!();
      await reading();
      expect(line('sounds-place-meadow')).toContain('at the game\'s loudness');
      late[0]!();
      late[1]!();
      await reading();
      await run(40);
      expect(line('sounds-place-meadow')).toContain('at the game\'s loudness');
      expect(line('sounds-set-stone')).toBe('bloque-piedra-2.mp3: ready');
      expect(loops()).toEqual([2]);
    });

    test('another file on the card that sounds: silence, and then the new one', async () => {
      mount();
      pick('sounds-file', ['amb-pradera.mp3', 'meadow']);
      click('sounds-place-meadow-hear-file');
      await reading();
      await run(20);
      readable['longer'] = tone(0.05, 3);
      pick('sounds-file', ['amb-pradera.mp3', 'longer']);
      expect(heard()).toEqual([]);
      await reading();
      click('sounds-place-meadow-hear-file');
      await run(60);
      expect(loops()).toEqual([3]);
    });

    test('a file whose bytes come after dispose() starts nothing', async () => {
      mount();
      pick('sounds-file', ['amb-pradera.mp3', 'meadow']);
      click('sounds-place-meadow-hear-file');
      page!.dispose();
      const text = line.bind(null, 'sounds-place-meadow');
      await reading();
      expect(() => text()).toThrow();
      expect(engines.map((e) => e.engine.counts().contexts)).toEqual([0, 0]);
    });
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
