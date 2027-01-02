/**
 * Compare with a file (SP8c1 spec §7.3): the user gives a clip, or a folder of them, from their disk. Each goes to its card
 * by its name, or to the one the user picks; there two buttons switch between the game's sound and the file, at one
 * loudness. The file never leaves the browser.
 *
 * The file plays through the page's engine as a made-up place with one bed, and a set of blocks as another: the clip's four
 * steps, a break and a place. So to switch is to move the two places' weights, and the engine fades. A file is read when its
 * card is first used, and only the last one's samples are kept: a minute of sound is 23 MB. So while a card is compared, a
 * file given to another one waits for its own first use.
 */
import { BLOCK_KEY, PLACES, SOUND_SETS, type PlaceId, type SoundKey } from '../../audio/keys';
import { createMoments } from '../../audio/model/moments';
import { createMover } from '../../audio/model/movement';
import { unitRefs } from '../../audio/model/stock';
import { PLACE_SPECS } from '../../audio/places/index';
import { createRand } from '../../audio/rand';
import type { BedSpec, MadeSound, PlaceSpec, PlaceTable, SoundRef } from '../../audio/types';
import { decodeFile } from '../../sound/decode';
import { AMBIENCE_DB, dbGain } from '../../sound/volumes';
import { el } from '../common/dom';
import { nameButtons, titleOf } from './soundsModel';

// ---------------------------------------------------------------- the clips' names

/** The approved clips, in `PLACES`' order. */
const PLACE_CLIPS = ['pradera', 'bosque', 'bosque-noche-con', 'selva-con', 'pantano-sin', 'sabana-con', 'desierto', 'nieve', 'montana', 'costa',
  'rio', 'horno-a', 'cueva', 'cueva-frondosa', 'cueva-espeleotemas', 'abismo'] as const;
const CLIP_CARDS: ReadonlyMap<string, string> = new Map([
  ...PLACES.map((place, i) => [`amb-${PLACE_CLIPS[i]!}.mp3`, `sounds-place-${place}`] as const),
  ['bloque-piedra-2.mp3', 'sounds-set-stone'], ['bloque-hierba-1.mp3', 'sounds-set-grass'], ['bloque-arena-3.mp3', 'sounds-set-sand'],
  ['bloque-madera-2.mp3', 'sounds-set-wood'], ['bloque-nieve-2.mp3', 'sounds-set-snow'], ['bloque-cristal-3.mp3', 'sounds-set-glass'],
  ['bloque-agua-1.mp3', 'sounds-fluid-water'],
]);

/** The id of the card an approved clip belongs to; null: the user picks. */
export const clipTarget = (name: string): string | null => CLIP_CARDS.get(name) ?? null;

// ---------------------------------------------------------------- loudness

const PLAYED = 48_000;
/** Keeps the filters' tails out of the numbers near 0 that a CPU is slow at. */
const HUSH = 1e-30;
const PEAK_MAX_DB = -1;

/** The energy of one channel as the ear weighs it (ITU-R BS.1770's two filters), in seconds of full scale; taken at 48 kHz by a straight line between samples. */
function weighedEnergy(x: Float32Array, rate: number): number {
  const n = Math.round(x.length * PLAYED / rate), step = rate / PLAYED, last = x.length - 1;
  let a1 = 0, a2 = 0, b1 = 0, b2 = 0, sum = 0;
  for (let i = 0; i < n; i++) {
    const p = i * step, k = Math.min(last, Math.floor(p)), a = x[k]!;
    const s = a + (p - k) * (x[Math.min(last, k + 1)]! - a) + HUSH + 1.69065929318241 * a1 - 0.73248077421585 * a2;
    const u = 1.53512485958697 * s - 2.69169618940638 * a1 + 1.19839281085285 * a2;
    a2 = a1;
    a1 = s;
    const w = u + 1.99004745483398 * b1 - 0.99007225036621 * b2, y = w - 2 * b1 + b2;
    b2 = b1;
    b1 = w;
    sum += y * y;
  }
  return sum / PLAYED;
}

const secondsOf = (s: MadeSound): number => s.channels[0]!.length / s.rate;
/** Of all its channels. */
const energyOf = (s: MadeSound): number => s.channels.reduce((sum, x) => sum + weighedEnergy(x, s.rate), 0);
const lufs = (power: number): number => -0.691 + 10 * Math.log10(Math.max(power, 1e-12));
const square = (db: number): number => dbGain(db) ** 2;

export interface Level { readonly lufs: number; readonly peakDb: number }

/** The mean loudness of the whole of it, with no gate, and its largest sample. One channel counts as it is: once. */
export function levelOf(s: MadeSound): Level {
  let peak = 0;
  for (const x of s.channels) for (let i = 0; i < x.length; i++) peak = Math.max(peak, Math.abs(x[i]!));
  return { lufs: lufs(energyOf(s) / secondsOf(s)), peakDb: 20 * Math.log10(Math.max(peak, 1e-9)) };
}

/**
 * What to add to each, in dB, so that both are as loud. The game's stays as it is, unless the file would have to pass a peak
 * of −1 dBFS: then the game's comes down for the rest.
 */
export function matchGain(ours: Pick<Level, 'lufs'>, file: Level): { ours: number; file: number } {
  const wanted = ours.lufs - file.lufs, up = Math.min(wanted, Math.max(0, PEAK_MAX_DB - file.peakDb));
  return { ours: up - wanted, file: up };
}

/** The moments and the slow movements are averaged over this long. */
const AVERAGE_S = 1800;

/** A place's mean loudness, from its parts: what none of them shares with another adds up by its power. The echoes are left out. */
export function placeLufs(spec: PlaceSpec, sound: (layer: string, variant: number) => MadeSound | null): number {
  const r = createRand(1), mover = createMover(spec, r.fork('movement'));
  let power = 0;
  spec.beds.forEach((bed, i) => {
    const s = sound(bed.layer, 0);
    if (s === null) return;
    let moved = 0;
    for (let t = 0; t < AVERAGE_S; t++) moved += mover.gain(i, 0, t) ** 2 + mover.gain(i, 1, t) ** 2; // the bed's two voices
    power += energyOf(s) / secondsOf(s) * square(bed.level) * moved / AVERAGE_S;
  });
  for (const loose of spec.loose) {
    const energies = new Map<string, number>(), moments = createMoments(loose, r.fork(loose.layer), 0);
    let energy = 0;
    for (let shots = moments.next(); shots[0]!.at < AVERAGE_S; shots = moments.next()) for (const { layer, variant, db } of shots) {
      const name = `${layer}#${variant}`;
      let one = energies.get(name);
      if (one === undefined) {
        const s = sound(layer, variant);
        energies.set(name, one = s === null ? 0 : energyOf(s));
      }
      energy += one * square(loose.level + db);
    }
    power += energy / AVERAGE_S;
  }
  return lufs(power);
}

// ---------------------------------------------------------------- what is compared

/** A card that can be compared: a place, or a clip of a set of blocks or a fluid. */
interface Target { readonly card: string; readonly title: string; readonly place: PlaceId | null; readonly clip: readonly { readonly ref: SoundRef; readonly at: number }[] }

/** As long as the approved clips, and with their times. */
const CLIP_S = 3.9;
const PACE_S = 1 / 2.8;
const at = (key: SoundKey, variant: number, s: number): Target['clip'][number] => ({ ref: { key, variant }, at: s });
const TARGETS: readonly Target[] = [
  ...SOUND_SETS.map((set): Target => ({
    card: `sounds-set-${set}`, title: titleOf(set), place: null,
    clip: [...[0, 1, 2, 3].map((i) => at(BLOCK_KEY[set].step, i, 0.2 + i * PACE_S)), at(BLOCK_KEY[set].break, 0, 1.95), at(BLOCK_KEY[set].place, 0, 3.05)],
  })),
  ...(['water', 'lava'] as const).map((fluid): Target => ({
    card: `sounds-fluid-${fluid}`, title: titleOf(fluid), place: null,
    clip: [at(`fluid.${fluid}.splash`, 0, 0.25), at(`fluid.${fluid}.stroke`, 0, 1.6), at(`fluid.${fluid}.stroke`, 1, 2.6)],
  })),
  ...PLACES.filter((p) => PLACE_SPECS[p] !== undefined).map((place): Target => ({ card: `sounds-place-${place}`, title: titleOf(place), place, clip: [] })),
];

/** A card's clip as one sound, the same on both sides, as a block's is heard. */
function clipOf(t: Target, sound: (ref: SoundRef) => MadeSound | null): MadeSound {
  const parts = t.clip.flatMap(({ ref, at: s }) => { const made = sound(ref); return made === null ? [] : [{ made, from: Math.round(s * PLAYED) }]; });
  const length = (m: MadeSound): number => Math.floor((m.channels[0]!.length - 1) * PLAYED / m.rate) + 1;
  const x = new Float32Array(Math.max(CLIP_S * PLAYED, ...parts.map(({ made, from }) => from + length(made))));
  for (const { made, from } of parts) {
    const y = made.channels[0]!, step = made.rate / PLAYED, n = length(made);
    for (let i = 0; i < n; i++) {
      const p = i * step, k = Math.floor(p), a = y[k]!;
      x[from + i]! += a + (p - k) * ((y[k + 1] ?? a) - a);
    }
  }
  return { rate: PLAYED, channels: [x, x] };
}

/** Two channels: of one, the engine would play two voices half a lap apart. */
const onBothSides = (s: MadeSound): MadeSound => (s.channels.length === 2 ? s : { rate: s.rate, channels: [s.channels[0]!, s.channels[0]!] });

/** A made-up place of one sound, whole and again from its start. */
function wholeSpec(place: PlaceId, layer: string, level: number): PlaceSpec {
  const bed: BedSpec = { layer, rate: PLAYED, seconds: 0, level, width: 0, stereo: true, movement: { kind: 'still' }, depth: 0, hop: false };
  return { place, beds: [bed], loose: [] };
}

/** The two that switch: the engine's table for them, and what it must be given. */
export interface Versus {
  /** Whose sounds the page must make and keep; null: a set of blocks, which it keeps anyway. */
  readonly place: PlaceId | null;
  readonly table: PlaceTable;
  /** Empty until both are as loud as each other. */
  readonly sounds: readonly { readonly ref: SoundRef; readonly sound: MadeSound }[];
  /** The place heard now and its weight; null while `sounds` is empty. */
  heard(): { readonly place: PlaceId; readonly weight: number } | null;
}

type Side = 'ours' | 'file';
interface Row extends Versus {
  readonly target: Target;
  /** The places the engine knows the two by. */
  readonly places: Readonly<Record<Side, PlaceId>>;
  readonly box: HTMLElement;
  readonly line: HTMLElement;
  readonly buttons: Readonly<Record<Side, HTMLButtonElement>>;
  readonly file: File;
  side: Side;
  /** Read, and let go when another card's is. */
  read: MadeSound | null;
  sounds: Versus['sounds'];
  gains: { readonly ours: number; readonly file: number } | null;
}

const errorText = (e: unknown): string => (e instanceof Error ? e.message : String(e));
const signed = (db: number): string => `${db < 0 ? '−' : '+'}${Math.abs(db).toFixed(1)} dB`;
const nameOf = (f: File): string => f.webkitRelativePath || f.name;

export interface Compare {
  /** The two inputs, and the line for a file that no card takes. */
  readonly panel: HTMLElement;
  /** The page has made another sound, or will make no more. */
  made(): void;
  /** What the page plays now. */
  shown(v: Versus | null): void;
  dispose(): void;
}

export function createCompare(o: {
  cards: ReadonlyMap<string, HTMLElement>;
  /** Undefined: not made yet; null: it cannot be. */
  sound(ref: SoundRef): MadeSound | null | undefined;
  /** Within the click. Null: silence. */
  hear(v: Versus | null): void;
  /** What the page plays has its `sounds` now. */
  matched(v: Versus): void;
  /** Its other side is heard. */
  switched(): void;
}): Compare {
  const rows = new Map<string, Row>();
  let playing: Versus | null = null;
  /** The row whose file is read, or being read. */
  let open: Row | null = null;
  /** Counts the readings, so that one overtaken changes nothing. */
  let reads = 0;

  function createRow(target: Target, file: File): Row {
    const box = el('div', 'sounds-compare'), line = el('p', 'sounds-note'), pair = el('div', 'sounds-row');
    line.id = `${target.card}-file`;
    line.setAttribute('role', 'status');
    const button = (side: Side, text: string): HTMLButtonElement => {
      const b = el('button', '', text);
      b.id = `${target.card}-hear-${side}`;
      b.type = 'button';
      b.setAttribute('aria-pressed', 'false');
      b.addEventListener('click', () => hear(row, side));
      return b;
    };
    const buttons = { ours: button('ours', 'Hear the game'), file: button('file', 'Hear the file') };
    pair.append(buttons.ours, buttons.file);
    box.append(line, pair);
    nameButtons(target.card, [buttons.ours, buttons.file]);
    // Two places the engine is given in place of the others: blocks are a place too here, as loud as the game plays them.
    const ours = target.place ?? PLACES[0], stand = PLACES.find((p) => p !== ours)!, places = { ours, file: stand }, level = target.place === null ? -AMBIENCE_DB : 0;
    const row: Row = {
      target, place: target.place, places, box, line, buttons, file, side: 'ours', read: null, sounds: [], gains: null,
      table: { [ours]: target.place === null ? wholeSpec(ours, 'clip', level) : PLACE_SPECS[ours]!, [stand]: wholeSpec(stand, 'file', level) },
      heard: () => (row.gains === null ? null : { place: places[row.side], weight: row.side === 'file' ? 1 : dbGain(row.gains.ours) }), // the file's gain is in its samples
    };
    return row;
  }

  function forget(row: Row): void {
    row.read = null;
    row.sounds = [];
    row.gains = null;
    if (open === row) open = null;
  }

  /** Reads the row's file, unless it is read or being read. */
  async function read(row: Row): Promise<void> {
    if (open === row) return;
    if (open !== null) {
      tell(open);
      forget(open);
    }
    open = row;
    const { file } = row, mine = ++reads;
    const current = (): boolean => open === row && reads === mine;
    row.line.textContent = `${nameOf(file)}: reading it…`;
    try {
      const sound = onBothSides(await decodeFile(await file.arrayBuffer()));
      if (!current()) return;
      row.read = sound;
      tell(row);
      match(row);
    } catch (e) {
      if (!current()) return;
      forget(row);
      row.line.textContent = `${nameOf(file)} cannot be read: ${errorText(e)}`;
      for (const b of Object.values(row.buttons)) b.disabled = true;
      if (playing === row) o.hear(null);
    }
  }

  function tell(row: Row): void {
    row.line.textContent = `${nameOf(row.file)}: ready`;
  }

  const refsOf = ({ place, clip }: Target): readonly SoundRef[] => (place === null ? clip.map((c) => c.ref) : unitRefs(place));

  /** The line of a row that is matched. The game's sounds may have been let go since, and the worker have died. */
  function tellMatched(row: Row, gains: NonNullable<Row['gains']>): void {
    const refs = refsOf(row.target), lacking = refs.filter((r) => o.sound(r) === null).length;
    const levels = `at the game's loudness (file ${signed(gains.file)}${gains.ours < 0 ? `, game ${signed(gains.ours)}` : ''})`;
    row.line.textContent = `${nameOf(row.file)}: ready${lacking === refs.length ? '; the game\'s sound cannot be made' : `, ${levels}${lacking > 0 ? '; part of the game\'s sound cannot be made' : ''}`}`;
  }

  /** Once the file is read and the game's sounds are made, brings both to one loudness. */
  function match(row: Row): void {
    if (playing !== row || row.read === null) return;
    if (row.gains !== null) { tellMatched(row, row.gains); return; }
    const { place } = row.target, refs = refsOf(row.target);
    if (refs.some((r) => o.sound(r) === undefined)) {
      row.line.textContent = `${nameOf(row.file)}: ready; the game's sound is being made…`;
      return;
    }
    const sound = (r: SoundRef): MadeSound | null => o.sound(r) ?? null;
    const silent = refs.every((r) => sound(r) === null);
    const mixed = place === null ? clipOf(row.target, sound) : null;
    const ours = mixed === null ? placeLufs(PLACE_SPECS[place!]!, (layer, variant) => sound({ key: `ambient.${place!}.${layer}`, variant })) : levelOf(mixed).lufs;
    const gains = silent ? { ours: 0, file: 0 } : matchGain({ lufs: ours }, levelOf(row.read)), by = dbGain(gains.file); // to silence nothing can be matched
    for (const x of new Set(row.read.channels)) for (let i = 0; i < x.length; i++) x[i]! *= by;
    row.gains = gains;
    row.sounds = [
      ...(mixed === null ? [] : [{ ref: { key: `ambient.${row.places.ours}.clip`, variant: 0 } as const, sound: mixed }]),
      { ref: { key: `ambient.${row.places.file}.file`, variant: 0 }, sound: row.read },
    ];
    tellMatched(row, gains);
    o.matched(row);
  }

  /** Asked again for what is heard, it stops. */
  function hear(row: Row, side: Side): void {
    if (playing === row && row.side === side) { o.hear(null); return; }
    row.side = side;
    if (playing === row) {
      o.switched();
      show();
      return;
    }
    o.hear(row);
    void read(row);
    match(row);
  }

  function show(): void {
    for (const row of rows.values()) for (const side of ['ours', 'file'] as const) {
      row.buttons[side].setAttribute('aria-pressed', String(playing === row && row.side === side));
    }
  }

  function give(target: Target, file: File): Row {
    const before = rows.get(target.card);
    if (before !== undefined) {
      if (playing === before) o.hear(null);
      forget(before);
      before.box.remove();
    }
    const row = createRow(target, file);
    rows.set(target.card, row);
    o.cards.get(target.card)!.append(row.box);
    tell(row);
    return row;
  }

  /** One file: its card is brought into view, and it is read at once, unless that would let go the one being compared. */
  function giveOne(target: Target, file: File): void {
    const row = give(target, file);
    if (playing === null) void read(row);
    o.cards.get(target.card)!.scrollIntoView({ block: 'center' });
    news.textContent = `${file.name} is on the card ${target.title}`;
  }

  // ---- the panel
  const targetOf = (file: File): Target | undefined => TARGETS.find((t) => t.card === clipTarget(file.name));
  const news = el('p');
  news.id = 'sounds-file-news';
  news.setAttribute('role', 'status');
  const pick = el('select');
  pick.id = 'sounds-file-card';
  const none = el('option', '', 'Choose a card');
  none.value = '';
  pick.append(none, ...TARGETS.map((t) => {
    const option = el('option', '', t.title + (t.place === null ? ' (blocks)' : ''));
    option.value = t.card;
    return option;
  }));
  const pickLabel = el('label', 'sounds-field');
  pickLabel.append(el('span', '', 'Compare it with'), pick);
  pickLabel.hidden = true;
  let homeless: File | null = null;
  pick.addEventListener('change', () => {
    const target = TARGETS.find((t) => t.card === pick.value);
    if (target === undefined || homeless === null) return;
    giveOne(target, homeless);
  });

  function input(id: string, text: string, given: (files: readonly File[]) => void): { label: HTMLElement; input: HTMLInputElement } {
    const label = el('label', 'sounds-field'), field = el('input');
    field.id = id;
    field.type = 'file';
    field.addEventListener('change', () => {
      const files = [...(field.files ?? [])];
      field.value = ''; // the same file chosen again is a change again
      if (files.length === 0) return;
      homeless = null;
      pickLabel.hidden = true;
      pick.value = '';
      given(files);
    });
    label.append(el('span', '', text), field);
    return { label, input: field };
  }
  const one = input('sounds-file', 'One file', ([file]) => {
    const target = targetOf(file!);
    if (target !== undefined) { giveOne(target, file!); return; }
    homeless = file!;
    pickLabel.hidden = false;
    news.textContent = `${file!.name}: choose the card to compare it with`;
  });
  one.input.accept = 'audio/*,.mp3,.wav,.ogg';
  const folder = input('sounds-folder', 'A folder of clips', (files) => {
    const given = new Map<Target, File>(); // of two with one name, in two folders, the last
    for (const file of files) {
      const target = targetOf(file);
      if (target !== undefined) given.set(target, file);
    }
    for (const [target, file] of given) give(target, file);
    news.textContent = `${given.size} of its ${files.length} files are on their cards`;
  });
  folder.input.setAttribute('webkitdirectory', '');

  const panel = el('div', 'sounds-files');
  panel.append(one.label, folder.label, pickLabel, news);

  return {
    panel,
    made() { if (open !== null) match(open); },
    shown(v) { playing = v; show(); },
    dispose() {
      if (open !== null) forget(open);
      playing = null;
    },
  };
}
