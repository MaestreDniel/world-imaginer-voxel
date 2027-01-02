/**
 * The sounds' page, `/?sounds` (SP8c1 spec §7.3): a card for each set of blocks, for water, lava and each place, which play
 * with the game's own engine what its own worker makes. Every sound is made once, whatever is played, and its fingerprint
 * set against `test/sounds.lock.json`: at the end `#sounds-status` (`data-state` 'done', or 'failed' if the worker died;
 * `data-wrong`, the names) says whether this browser makes the same sounds, and `#sounds-times` how long each part took.
 *
 * The echoes, the blocks and the place heard last are kept; the other places' samples are let go, and made again when one
 * is played; once the worker is dead none is let go. An engine's places are fixed when it is made, so one layer alone takes
 * an engine of its own, and so does a comparison with a file (`compare.ts`). No timer: the walk's steps are set on the audio
 * clock, and the page's frames feed the engine.
 */
import lock from '../../../test/sounds.lock.json';
import { PLACES, UNITS, variantsOf, type PlaceId } from '../../audio/keys';
import { unitRefs } from '../../audio/model/stock';
import { PLACE_SPECS } from '../../audio/places/index';
import { createRand } from '../../audio/rand';
import type { MadeSound, PlaceTable, Scene, SoundAsk, SoundRef } from '../../audio/types';
import { createSoundClient, type SoundWorkerLike } from '../../engine/soundClient';
import { createSoundEngine, type SoundContext, type SoundEngine } from '../../sound/engine';
import { createRunRule } from '../../sound/runRule';
import { createDisposers } from '../common/disposers';
import { el } from '../common/dom';
import { createCompare, type Versus } from './compare';
import './sounds.css';
import {
  aloneTable, BLOCK_CARDS, ECHO_SIZE, echoShares, layersOf, nameButtons, needsEcho, nextSound, OTHER_LIGHT, SOUND_COUNT, soundName, TIMED_UNITS, titleId,
  titleOf, unitOf, wrongKeys, type TimedUnit,
} from './soundsModel';

/** What is heard: a place, one layer of it alone, or a comparison (`place`: whose sounds it needs, if any). */
interface Heard { readonly place: PlaceId | null; readonly layer: string | null; readonly versus: Versus | null }
/** All the places, one at a time. */
const WHOLE: Heard = { place: null, layer: null, versus: null };

/** A place's card: what changes on it. */
interface PlaceCard { readonly play: HTMLButtonElement; readonly layers: ReadonlyMap<string, HTMLButtonElement>; readonly time: HTMLElement }

const errorText = (e: unknown): string => (e instanceof Error ? e.message : String(e));
const ms = (v: number): string => `${Math.round(v)} ms`;

function button(id: string, text: string, onClick: () => void): HTMLButtonElement {
  const b = el('button', '', text);
  b.id = id;
  b.type = 'button';
  b.addEventListener('click', onClick);
  return b;
}

function card(id: string, title: string, ...parts: HTMLElement[]): HTMLElement {
  const box = el('section', 'sounds-card');
  box.id = id;
  const heading = el('h3', '', title);
  heading.id = titleId(id);
  box.setAttribute('aria-labelledby', heading.id);
  box.append(heading, ...parts);
  nameButtons(id, box.querySelectorAll('button'));
  return box;
}

function row(buttons: readonly HTMLElement[]): HTMLElement {
  const line = el('div', 'sounds-row');
  line.append(...buttons);
  return line;
}

function group(title: string, cards: readonly HTMLElement[]): HTMLElement {
  const box = el('div'), grid = el('div', 'sounds-grid');
  grid.append(...cards);
  box.append(el('h2', '', title), grid);
  return box;
}

/** A control under its name; `shown` tells its value. */
function slider(id: string, name: string, [min, max, step]: readonly [number, number, number], value: number, unit: string, changed: () => void) {
  const label = el('label', 'sounds-field'), text = el('span'), input = el('input');
  const show = (): void => { text.textContent = `${name}: ${input.value} ${unit}`; };
  input.id = id;
  input.type = 'range';
  input.min = String(min);
  input.max = String(max);
  input.step = String(step);
  input.value = String(value);
  input.addEventListener('input', () => { show(); changed(); });
  show();
  label.append(text, input);
  return { label, get value() { return Number(input.value); }, set(v: number) { input.value = String(v); show(); } };
}

export function mountSoundsPage(root: HTMLElement, o: { spawn?: () => SoundWorkerLike; context?: () => SoundContext } = {}): { dispose(): void } {
  const ends = createDisposers();

  // ---- the sounds made
  /** By name, of the sounds made; each one's first. */
  const prints = new Map<string, string>();
  const failed = new Set<string>();
  /** The echoes, the blocks and the last place heard: each new engine is given them. */
  const kept = new Map<string, { readonly ref: SoundRef; readonly sound: MadeSound }>();
  const times = new Map<TimedUnit, number>();
  let keptPlace: PlaceId | null = null;
  let heard: Heard | null = null;
  let state: 'making' | 'done' | 'failed' = 'making';

  // ---- what is heard
  let engine: SoundEngine | null = null;
  /** The layer or the comparison the engine was made for; `WHOLE`: all the places. */
  let solo = WHOLE;
  /** The last click's sounds, until they are made and the clock runs. */
  let waiting: readonly SoundAsk[] = [];

  const status = el('p', '', 'Making the sounds…');
  status.id = 'sounds-status';
  status.dataset.state = state;
  status.dataset.wrong = '';
  status.setAttribute('role', 'status');
  const timesLine = el('p');
  timesLine.id = 'sounds-times';
  const silent = el('p');
  silent.id = 'sounds-silent';
  silent.setAttribute('role', 'status');

  const size = slider('sounds-echo-size', 'Echo size', [ECHO_SIZE.min, ECHO_SIZE.max, 0.5], ECHO_SIZE.max, 'blocks', () => giveScene());
  const amount = slider('sounds-echo-amount', 'Echo amount', [0, 100, 5], 0, '%', () => giveScene());
  const under = el('input');
  under.id = 'sounds-under';
  under.type = 'checkbox';
  under.addEventListener('change', () => engine?.setUnder(under.checked));
  const underLabel = el('label', 'sounds-check');
  underLabel.append(under, el('span', '', 'Under water'));

  const scene: Scene = { weight: new Float32Array(UNITS.length), wanted: new Uint8Array(UNITS.length), warmNight: 1, tunnel: 0, cave: 0 };
  function giveScene(): void {
    scene.weight.fill(0);
    if (heard !== null) {
      const now = heard.versus === null ? { place: heard.place!, weight: 1 } : heard.versus.heard();
      if (now !== null) scene.weight[UNITS.indexOf(now.place)] = now.weight;
    }
    const shares = echoShares(size.value);
    scene.tunnel = shares.tunnel * amount.value / 100;
    scene.cave = shares.cave * amount.value / 100;
    engine?.setScene(scene);
  }

  const rule = createRunRule({
    get state() { return engine?.state ?? 'closed'; },
    resume: () => engine?.resume(),
    quiet: (done) => engine?.quiet(done),
    unquiet: () => engine?.unquiet(),
    suspend: () => engine?.suspend(),
  }, () => {});

  function tableOf({ place, layer, versus }: Heard): PlaceTable | undefined {
    return versus?.table ?? (layer === null ? undefined : aloneTable(PLACE_SPECS[place!]!, layer));
  }

  function startEngine(): void {
    const specs = tableOf(solo);
    engine?.stop();
    engine = null;
    try {
      engine = createSoundEngine({
        rand: createRand((Math.random() * 2 ** 32) >>> 0),
        stored: () => {},
        changed: () => rule.changed(),
        ...(specs === undefined ? {} : { specs }),
        ...(o.context === undefined ? {} : { context: o.context }),
      });
    } catch (e) {
      silent.textContent = `Nothing can be heard in this browser: ${errorText(e)}`;
      return;
    }
    engine.setUnder(under.checked);
    for (const { ref, sound } of [...kept.values(), ...solo.versus?.sounds ?? []]) engine.load(ref, sound);
  }

  function playWaiting(): void {
    const key = waiting[0]?.key;
    if (key === undefined || engine?.state !== 'running') return;
    if (!Array.from({ length: variantsOf(key) }, (_, variant) => variant).some((variant) => engine!.has({ key, variant }))) return;
    for (const a of waiting) engine.play(a);
    waiting = [];
  }

  function play(asks: readonly SoundAsk[]): void {
    rule.gesture();
    waiting = asks;
    playWaiting();
  }

  const isHeard = (place: PlaceId, layer: string | null): boolean => heard !== null && heard.versus === null && heard.place === place && heard.layer === layer;

  /** Asked again for what is heard, it stops. */
  function listen(place: PlaceId, layer: string | null): void {
    hear(isHeard(place, layer) ? null : { place, layer, versus: null });
  }

  function hear(next: Heard | null): void {
    rule.gesture();
    heard = next;
    if (next !== null) {
      const { place, layer, versus } = next;
      if (place !== null) {
        if (keptPlace !== null && keptPlace !== place && state !== 'failed') letGo(keptPlace); // no worker, no second making
        keptPlace = place;
        if (needsEcho(PLACE_SPECS[place]!) && amount.value === 0) { // its drops would be dry
          size.set(ECHO_SIZE.max);
          amount.set(100);
        }
      }
      const wanted = layer === null && versus === null ? WHOLE : next;
      if (wanted.place !== solo.place || wanted.layer !== solo.layer || wanted.versus !== solo.versus) {
        solo = wanted;
        startEngine();
        rule.gesture(); // the new context's, within the click
      }
    }
    giveScene();
    for (const [p, c] of places) {
      c.play.textContent = isHeard(p, null) ? 'Stop' : 'Play';
      for (const [l, b] of c.layers) b.setAttribute('aria-pressed', String(isHeard(p, l)));
    }
    compare.shown(heard?.versus ?? null);
    makeNext();
  }

  function letGo(place: PlaceId): void {
    const refs = unitRefs(place);
    for (const ref of refs) kept.delete(soundName(ref));
    engine?.unload(refs);
  }

  // ---- the cards
  const places = new Map<PlaceId, PlaceCard>();
  const blockCards = BLOCK_CARDS.map((c) => card(c.id, c.title, row(c.buttons.map((b) => button(`${c.id}-${b.act}`, titleOf(b.act), () => play(b.asks))))));
  const placeCards = PLACES.map((place) => {
    const id = `sounds-place-${place}`, spec = PLACE_SPECS[place], other = OTHER_LIGHT[place];
    if (spec === undefined) return card(id, titleOf(place), el('p', 'sounds-note', 'No sound yet'));
    const playButton = button(`${id}-play`, 'Play', () => listen(place, null));
    const main = [playButton];
    if (other !== undefined && PLACE_SPECS[other.place] !== undefined) {
      main.push(button(`${id}-other`, other.text, () => { if (!isHeard(other.place, null)) listen(other.place, null); }));
    }
    const layers = new Map(layersOf(spec).map(({ layer, text }) => {
      const b = button(`${id}-layer-${layer}`, text, () => listen(place, layer));
      b.setAttribute('aria-pressed', 'false');
      return [layer, b] as const;
    }));
    const time = el('p', 'sounds-note', 'Not made yet');
    places.set(place, { play: playButton, layers, time });
    return card(id, titleOf(place), row(main), el('p', 'sounds-note', 'One layer alone:'), row([...layers.values()]), time);
  });

  const compare = createCompare({
    cards: new Map([...blockCards, ...placeCards].map((c) => [c.id, c])),
    sound: (ref) => kept.get(soundName(ref))?.sound ?? (state === 'failed' || failed.has(soundName(ref)) ? null : undefined),
    hear: (versus) => hear(versus === null ? null : { place: versus.place, layer: null, versus }),
    matched(versus) {
      if (solo.versus === versus) for (const { ref, sound } of versus.sounds) engine?.load(ref, sound);
      giveScene();
    },
    switched: () => { rule.gesture(); giveScene(); },
  });
  ends.add(() => compare.dispose());

  const heading = el('div');
  heading.append(el('h1', '', 'Sounds'), el('p', '', `${SOUND_COUNT} sounds, each made by the code in this browser`));
  const states = el('div', 'sounds-state');
  states.append(status, timesLine, silent);
  const toolbar = el('header', 'sounds-toolbar');
  toolbar.append(heading, size.label, amount.label, underLabel, states);
  const main = el('main');
  main.append(el('h2', '', 'Compare with a file'), el('p', 'sounds-note', 'The file stays on this device. Its card gets two buttons, and both sound equally loud.'), compare.panel, group('Blocks, water and lava', blockCards), group('Places', placeCards));
  const page = el('div', 'sounds');
  page.append(toolbar, main);

  // ---- the making
  function finish(as: 'done' | 'failed', why = ''): void {
    state = as;
    const wrong = wrongKeys(prints, lock);
    const names = wrong.length === 0 ? 'All sounds match the record' : `Differ from the record: ${wrong.join(', ')}`;
    status.textContent = as === 'done' ? names : `The sounds' worker stopped (${why}). ${wrong.length === 0 ? names : `Not made, or different from the record: ${wrong.join(', ')}`}`;
    status.dataset.wrong = wrong.join(' ');
    status.dataset.state = as;
    const total = [...times.values()].reduce((sum, t) => sum + t, 0);
    timesLine.textContent = `Made in ${ms(total)}: ${TIMED_UNITS.filter((u) => times.has(u)).map((u) => `${u} ${ms(times.get(u)!)}`).join(', ')}`;
  }

  const tried = (name: string): boolean => prints.has(name) || failed.has(name);
  const absent = (name: string): boolean => !kept.has(name) && !failed.has(name);

  function makeNext(): void {
    if (state === 'failed' || client.busy) return;
    const ref = nextSound(heard?.place ?? null, tried, absent);
    if (state === 'making' && prints.size + failed.size < SOUND_COUNT) timesLine.textContent = `${prints.size + failed.size} of ${SOUND_COUNT} made`;
    else if (state === 'making') finish('done');
    if (ref !== null) client.make(ref);
  }

  const client = createSoundClient({
    made(ref, sound, print, took) {
      const name = soundName(ref), unit = unitOf(ref);
      if (!prints.has(name)) {
        prints.set(name, print);
        times.set(unit, (times.get(unit) ?? 0) + took);
        const own = places.get(unit as PlaceId);
        if (own !== undefined && unitRefs(unit as PlaceId).every((r) => tried(soundName(r)))) own.time.textContent = `Made in ${ms(times.get(unit)!)}`;
      }
      if (unit === 'echoes' || unit === 'blocks' || unit === keptPlace) {
        kept.set(name, { ref, sound });
        engine?.load(ref, sound);
        compare.made();
      }
      makeNext();
    },
    failed(ref, error) {
      console.error(`The sound ${soundName(ref)}:`, error);
      failed.add(soundName(ref));
      compare.made();
      makeNext();
    },
    dead(error) {
      finish('failed', error);
      compare.made();
    },
    ...(o.spawn === undefined ? {} : { spawn: o.spawn }),
  });

  let frame = 0, before = 0;
  const onFrame = (now: number): void => {
    frame = requestAnimationFrame(onFrame);
    client.waited((now - before) / 1000);
    before = now;
    engine?.frame();
    playWaiting();
  };
  const onVisibility = (): void => rule.set({ visible: document.visibilityState !== 'hidden' });

  root.append(page);
  ends.add(() => page.remove());
  ends.add(() => engine?.stop());
  ends.add(() => client.stop());
  ends.add(() => rule.stop());
  startEngine();
  giveScene();
  document.addEventListener('visibilitychange', onVisibility);
  ends.add(() => document.removeEventListener('visibilitychange', onVisibility));
  rule.set({ muted: false });
  onVisibility();
  onFrame(0);
  ends.add(() => cancelAnimationFrame(frame));
  makeNext();

  return { dispose: () => ends.dispose() };
}
