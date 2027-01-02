/**
 * Which sound is made next, and which places are kept (SP8c1 spec §4.4, §4.5). The blocks and the echoes always stay. The
 * places share `PLACES_MAX_BYTES`: one that is needed may have others dropped, one ahead of need never does, so a border
 * cannot make and drop places without end.
 */
import { BLOCK_ACTS, BLOCK_KEY, ECHO_IDS, SOUND_SETS, UNITS, variantsOf, type PlaceId, type SoundKey, type UnitId } from '../keys';
import { PLACE_SPECS } from '../places/index';
import type { BedSpec, PlaceTable, SoundRef } from '../types';

/** What is wished for and is ready as one. */
export type StockUnit = UnitId | 'blocks' | 'echoes';

/** All the kept places together; the blocks and the echoes lie outside it. */
export const PLACES_MAX_BYTES = 8_000_000;

const BYTES_PER_SAMPLE = 4;

/** The high wind is this layer of the mountain, alone. */
const skyBed = (specs: PlaceTable): BedSpec | undefined => specs.mountain?.beds.find((b) => b.layer === 'wind0');

const variants = (key: SoundKey, n: number): SoundRef[] => Array.from({ length: n }, (_, variant) => ({ key, variant }));
const fixed = (key: SoundKey): SoundRef[] => variants(key, variantsOf(key));

function placeRefs(place: PlaceId, specs: PlaceTable): SoundRef[] {
  const spec = specs[place];
  if (spec === undefined) return [];
  const layer = (name: string, n: number): SoundRef[] => variants(`ambient.${place}.${name}`, n);
  return [
    ...spec.beds.flatMap((b) => layer(b.layer, 1)),
    ...spec.loose.flatMap((l) => [...layer(l.layer, l.variants), ...(l.run?.end === undefined ? [] : layer(l.run.end.layer, l.run.end.variants))]),
  ];
}

/** A unit's sounds in the order they are made: of the blocks, the steps first; of a place, the beds. */
export function unitRefs(u: StockUnit, specs: PlaceTable = PLACE_SPECS): readonly SoundRef[] {
  if (u === 'echoes') return ECHO_IDS.flatMap((id) => fixed(`echo.${id}`));
  if (u === 'blocks') {
    return [
      ...BLOCK_ACTS.flatMap((act) => SOUND_SETS.flatMap((set) => fixed(BLOCK_KEY[set][act]))),
      ...(['water', 'lava'] as const).flatMap((f) => [...fixed(`fluid.${f}.splash`), ...fixed(`fluid.${f}.stroke`)]),
    ];
  }
  if (u === 'sky') return skyBed(specs) === undefined ? [] : variants('ambient.mountain.wind0', 1);
  return placeRefs(u, specs);
}

/** What a unit's samples take, known before they are made. */
export function unitBytes(u: UnitId, specs: PlaceTable = PLACE_SPECS): number {
  const layer = (l: { readonly rate: number; readonly stereo?: true }, seconds: number): number =>
    l.rate * seconds * (l.stereo === true ? 2 : 1) * BYTES_PER_SAMPLE;
  if (u === 'sky') {
    const wind = skyBed(specs);
    return wind === undefined ? 0 : layer(wind, wind.seconds);
  }
  let n = 0;
  for (const b of specs[u]?.beds ?? []) n += layer(b, b.seconds);
  for (const l of specs[u]?.loose ?? []) {
    n += layer(l, l.seconds) * l.variants;
    if (l.run?.end !== undefined) n += layer(l, l.run.end.seconds) * l.run.end.variants;
  }
  return n;
}

export interface Stock {
  /** The most urgent first; replaces both lists. */
  wish(needed: readonly StockUnit[], ahead: readonly StockUnit[]): void;
  /** A held place is never dropped; `nowS`: when it was let go. */
  hold(u: UnitId, held: boolean, nowS: number): void;
  /** What to make now, and marks it as asked; null: nothing. */
  next(): SoundRef | null;
  stored(ref: SoundRef): void;
  /** It cannot be made, and is not asked for again. */
  failed(ref: SoundRef): void;
  /** All stored, the failed ones aside. */
  ready(u: StockUnit): boolean;
  /** Since the last call; the caller unloads them. */
  takeDropped(): readonly SoundRef[] | null;
  /** Of the kept places, each whole from its first sound on. */
  readonly bytes: number;
}

const ABSENT = 0, ASKED = 1, STORED = 2, FAILED = 3;
const AHEAD = 1, NEEDED = 2;

/** One sound; `wind0` has two owners. */
interface Item { readonly ref: SoundRef; readonly owners: Entry[]; state: number }

interface Entry {
  readonly items: Item[];
  readonly bytes: number;
  kept: boolean;
  held: boolean;
  /** When it was last let go; −∞: never heard. */
  freeAt: number;
  /** 0, `AHEAD` or `NEEDED`. */
  wish: number;
}

const idOf = (r: SoundRef): string => `${r.key}#${r.variant}`;

export function createStock(specs: PlaceTable = PLACE_SPECS): Stock {
  const items = new Map<string, Item>();
  const entries = new Map<StockUnit, Entry>();
  const add = (u: StockUnit, bytes: number, kept: boolean): Entry => {
    const e: Entry = { items: [], bytes, kept, held: false, freeAt: -Infinity, wish: 0 };
    for (const ref of unitRefs(u, specs)) {
      const id = idOf(ref), item = items.get(id) ?? { ref, owners: [], state: ABSENT };
      items.set(id, item);
      item.owners.push(e);
      e.items.push(item);
    }
    entries.set(u, e);
    return e;
  };
  for (const u of UNITS) add(u, unitBytes(u, specs), false);
  add('blocks', 0, true);
  add('echoes', 0, true);
  const entry = (u: StockUnit): Entry => entries.get(u)!;
  const mountain = entry('mountain'), sky = entry('sky');

  /** The kept places, the oldest first. */
  const kept: Entry[] = [];
  const needed: Entry[] = [], ahead: Entry[] = [];
  const dropped = new Set<Item>();

  const pinned = (e: Entry): boolean => e.held || e.wish === NEEDED;
  /** The bytes of the kept places, or of those alone that may not be dropped. */
  const weigh = (pinnedOnly: boolean): number => {
    let n = 0;
    for (let i = 0; i < kept.length; i++) {
      const e = kept[i]!;
      if (pinnedOnly && !pinned(e)) continue;
      if (e === sky && mountain.kept && (!pinnedOnly || pinned(mountain))) continue; // in the mountain's already
      n += e.bytes;
    }
    return n;
  };
  const finished = (e: Entry): boolean => {
    for (let i = 0; i < e.items.length; i++) if (e.items[i]!.state < STORED) return false;
    return true;
  };
  const ownerKept = (item: Item): boolean => {
    for (let i = 0; i < item.owners.length; i++) if (item.owners[i]!.kept) return true;
    return false;
  };

  /** The order of leaving: begun and no longer wished, no longer wished, and only then those wished ahead. */
  const rank = (e: Entry): number => (e.wish === AHEAD ? 2 : finished(e) ? 1 : 0);
  const victim = (): Entry => {
    let best: Entry | null = null;
    for (const e of kept) {
      if (!pinned(e) && (best === null || rank(e) < rank(best) || (rank(e) === rank(best) && e.freeAt < best.freeAt))) best = e;
    }
    return best!;
  };
  const drop = (e: Entry): void => {
    kept.splice(kept.indexOf(e), 1);
    e.kept = false;
    for (const item of e.items) {
      // One that is being made stays asked: `stored` sees that nobody keeps it.
      if (item.state !== STORED || ownerKept(item)) continue;
      item.state = ABSENT;
      dropped.add(item);
    }
  };

  /** Keeps `e`, if there is room or room may be made for it. */
  const keep = (e: Entry): boolean => {
    kept.push(e);
    e.kept = true;
    if (weigh(false) > PLACES_MAX_BYTES) {
      if (e.wish !== NEEDED || weigh(true) > PLACES_MAX_BYTES) {
        kept.pop();
        e.kept = false;
        return false;
      }
      while (weigh(false) > PLACES_MAX_BYTES) drop(victim());
    }
    // What nobody has unloaded yet is still there.
    for (const item of e.items) if (dropped.delete(item)) item.state = STORED;
    return true;
  };

  const firstOf = (list: readonly Entry[]): SoundRef | null => {
    for (let i = 0; i < list.length; i++) {
      const e = list[i]!;
      if (!e.kept && (finished(e) || !keep(e))) continue;
      for (let j = 0; j < e.items.length; j++) {
        const item = e.items[j]!;
        if (item.state !== ABSENT) continue;
        item.state = ASKED;
        return item.ref;
      }
    }
    return null;
  };

  const replace = (list: Entry[], units: readonly StockUnit[], wish: number): void => {
    list.length = 0;
    for (let i = 0; i < units.length; i++) {
      const e = entry(units[i]!);
      e.wish = wish;
      list.push(e);
    }
  };

  return {
    wish(need, soon) {
      for (let i = 0; i < needed.length; i++) needed[i]!.wish = 0;
      for (let i = 0; i < ahead.length; i++) ahead[i]!.wish = 0;
      replace(ahead, soon, AHEAD);
      replace(needed, need, NEEDED);
    },
    hold(u, held, nowS) {
      const e = entry(u);
      if (e.held && !held) e.freeAt = nowS;
      e.held = held;
    },
    next() {
      // The sky may sound from the mountain's `wind0` without ever having asked for it: then it keeps it too.
      if (mountain.kept && !sky.kept && (sky.held || sky.wish !== 0)) keep(sky);
      return firstOf(needed) ?? firstOf(ahead);
    },
    stored(ref) {
      const item = items.get(idOf(ref));
      if (item === undefined) return;
      const wanted = ownerKept(item);
      item.state = wanted ? STORED : ABSENT;
      if (!wanted) dropped.add(item);
    },
    failed(ref) {
      const item = items.get(idOf(ref));
      if (item !== undefined) item.state = FAILED;
    },
    ready: (u) => finished(entry(u)),
    takeDropped() {
      if (dropped.size === 0) return null;
      const refs = [...dropped].map((item) => item.ref);
      dropped.clear();
      return refs;
    },
    get bytes() { return weigh(false); },
  };
}
