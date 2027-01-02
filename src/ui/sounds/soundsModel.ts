/** What the page at `/?sounds` shows and asks for, without a DOM (SP8c1 spec §7.3). */
import { BLOCK_KEY, PLACES, SOUND_SETS, type PlaceId, type SoundKey, type SoundSet } from '../../audio/keys';
import { unitRefs } from '../../audio/model/stock';
import { PLACE_SPECS } from '../../audio/places/index';
import type { PlaceSpec, PlaceTable, SoundAsk, SoundRef } from '../../audio/types';

/** A sound's name in the record. */
export const soundName = ({ key, variant }: SoundRef): string => `${key}#${variant}`;

/** 'forest-night' → 'Forest night'. */
export const titleOf = (id: string): string => id.charAt(0).toUpperCase() + id.slice(1).replaceAll('-', ' ');

/** The id of a card's heading. */
export const titleId = (card: string): string => `${card}-title`;

/** To a screen reader a card's buttons are the card's name and their own text, whatever it is then: 'Meadow Stop'. */
export function nameButtons(card: string, buttons: Iterable<{ readonly id: string; setAttribute(name: string, value: string): void }>): void {
  for (const b of buttons) b.setAttribute('aria-labelledby', `${titleId(card)} ${b.id}`);
}

/** The names whose prints differ from the record's, or that one of the two lacks: in the record's order, then the others. */
export function wrongKeys(prints: ReadonlyMap<string, string>, lock: { readonly sounds: Readonly<Record<string, string>> }): string[] {
  return [...new Set([...Object.keys(lock.sounds), ...prints.keys()])].filter((name) => prints.get(name) !== lock.sounds[name]);
}

/** A button of a card, and what it plays. */
export interface ActButton { readonly act: string; readonly asks: readonly SoundAsk[] }
export interface BlockCard { readonly id: string; readonly title: string; readonly buttons: readonly ActButton[] }

const WALK_STEPS = 8;
/** At a walk's pace. */
const WALK_GAP_S = 0.35;

const ask = (key: SoundKey, delayS = 0): SoundAsk => ({ key, gainDb: 0, delayS, cutS: 0 });
const walk = (set: SoundSet): SoundAsk[] => Array.from({ length: WALK_STEPS }, (_, i) => ask(BLOCK_KEY[set].step, i * WALK_GAP_S));

/** Each set of blocks, then water and lava. */
export const BLOCK_CARDS: readonly BlockCard[] = [
  ...SOUND_SETS.map((set) => ({
    id: `sounds-set-${set}`, title: titleOf(set),
    buttons: [
      ...(['step', 'break', 'place'] as const).map((act) => ({ act, asks: [ask(BLOCK_KEY[set][act])] })),
      { act: 'walk', asks: walk(set) },
    ],
  })),
  ...(['water', 'lava'] as const).map((fluid) => ({
    id: `sounds-fluid-${fluid}`, title: titleOf(fluid),
    buttons: (['splash', 'stroke'] as const).map((act) => ({ act, asks: [ask(`fluid.${fluid}.${act}`)] })),
  })),
];

/** The woods by day and by night: each one's other, and the word for it. */
export const OTHER_LIGHT: Readonly<Partial<Record<PlaceId, { readonly place: PlaceId; readonly text: string }>>> = {
  forest: { place: 'forest-night', text: 'Night' },
  'forest-night': { place: 'forest', text: 'Day' },
};

/** A place's layers, the beds first. Of a loose sound the button tells how often it comes: alone, it is mostly silence. */
export const layersOf = (spec: PlaceSpec): { readonly layer: string; readonly text: string }[] => [
  ...spec.beds.map((b) => ({ layer: b.layer, text: titleOf(b.layer) })),
  ...spec.loose.map((l) => ({ layer: l.layer, text: `${titleOf(l.layer)}, ${l.perMinute} a minute` })),
];

/** A table with that layer of the place and nothing else. */
export const aloneTable = (spec: PlaceSpec, layer: string): PlaceTable => ({
  [spec.place]: { place: spec.place, beds: spec.beds.filter((b) => b.layer === layer), loose: spec.loose.filter((l) => l.layer === layer) },
});

/** Whether its loose sounds go through the caves' echo, which is silent until it is sent something. */
export const needsEcho = (spec: PlaceSpec): boolean => spec.loose.some((l) => l.echo?.to === 'place');

/** The echo's size in blocks: the tunnel's alone, and the cave's alone. */
export const ECHO_SIZE = { min: 2, max: 8 } as const;

/** What each echo takes at a size, as the director shares them out: equal power, by the size's logarithm. */
export function echoShares(blocks: number): { tunnel: number; cave: number } {
  const angle = Math.log2(blocks / ECHO_SIZE.min) / Math.log2(ECHO_SIZE.max / ECHO_SIZE.min) * Math.PI / 2;
  return { tunnel: Math.cos(angle), cave: Math.sin(angle) };
}

const FIRST: readonly SoundRef[] = [...unitRefs('echoes'), ...unitRefs('blocks')];
const REST: readonly SoundRef[] = PLACES.flatMap((p) => unitRefs(p));
/** Every sound, once each. */
export const SOUND_COUNT = FIRST.length + REST.length;

/**
 * The next sound to make: the echoes, the blocks, what `place` lacks, the rest. `tried`: made or failed once; `absent`: of
 * the place, neither kept nor failed.
 */
export function nextSound(place: PlaceId | null, tried: (name: string) => boolean, absent: (name: string) => boolean): SoundRef | null {
  const untried = (r: SoundRef): boolean => !tried(soundName(r));
  return FIRST.find(untried)
    ?? (place === null ? undefined : unitRefs(place).find((r) => absent(soundName(r))))
    ?? REST.find(untried) ?? null;
}

/** What the times are summed by. */
export type TimedUnit = 'echoes' | 'blocks' | PlaceId;
export const TIMED_UNITS: readonly TimedUnit[] = ['echoes', 'blocks', ...PLACES.filter((p) => PLACE_SPECS[p] !== undefined)];

export function unitOf({ key }: SoundRef): TimedUnit {
  const [kind, name] = key.split('.');
  if (kind === 'ambient') return name as PlaceId;
  return kind === 'echo' ? 'echoes' : 'blocks';
}
