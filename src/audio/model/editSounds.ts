/** What the sim's reply to a batch of edits sounds like (SP8c1 spec §5.1). Values are `state << 8 | fluid`. */
import { FLUID_LAVA, FLUID_WATER, fluidType, hasFluid } from '../../world/blocks/fluid';
import { AIR, ICE, PACKED_ICE } from '../../world/blocks/index';
import { BLOCK_KEY, SOUND_SETS, type SoundKey } from '../keys';
import type { At, Rand, SoundAsk } from '../types';
import { STATE_CUT_S, STATE_DB, STATE_SET } from './blockSounds';

/** The fields of the sim's `Edit` read here. */
export interface EditLike {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly value: number;
  readonly expect: number;
  readonly bucket?: 'take';
}

/** The fields of the edit path's `EditOutcome` read here. */
export type OutcomeLike =
  | { readonly ok: true; readonly prev: Uint32Array; readonly next: Uint32Array; readonly takenFluid: number; readonly takenEighths: number }
  | { readonly ok: false; readonly why: string; readonly takenFluid?: number; readonly takenEighths?: number };

/** "No entry" in `prev` and `next`: the sim's `NO_ENTRY`, which this layer may not import. */
export const NO_ENTRY_VALUE = 0xffffffff;

const FULL_BUCKET = 8;
/** The most voxels a bucket's take changes, its own and the gathered: the sim's `GATHER_MAX_VOXELS`. */
const BUCKET_VOXELS = 8;
/** The splash of the water that broken ice leaves. */
const ICE_SPLASH_DB = -8;
const ICE_SPLASH_S = 0.08;

/** From this many edits on, a few sounds stand for all. */
const MANY = 3;
const MAX_LOOKED = 256;
const MANY_DELAYS_S = [0, 0.05, 0.1, 0.15] as const;

/** What can be heard: each set's break and place in turn, then the splashes, by `fluidType`. */
const SPLASH = SOUND_SETS.length * 2;
const HEARD_KEYS: readonly SoundKey[] = [
  ...SOUND_SETS.flatMap((set) => [BLOCK_KEY[set].break, BLOCK_KEY[set].place]), 'fluid.water.splash', 'fluid.lava.splash',
];
const SILENT = -1;

/** By index of `HEARD_KEYS`, emptied after each batch: how many, and the loudest state of them. */
const counted = new Uint16Array(HEARD_KEYS.length);
const loudest = new Uint16Array(HEARD_KEYS.length);

/**
 * The value before an edit and the one after it: the entry; the generated value where there is none; where `generated`
 * does not know it (−1), what the edit itself says.
 */
export function oldAndNew(e: EditLike, prev: number, next: number, generated: At): [number, number] {
  return [valueOf(e, prev, e.expect, generated), valueOf(e, next, e.value, generated)];
}

function valueOf(e: EditLike, entry: number, own: number, generated: At): number {
  if (entry !== NO_ENTRY_VALUE) return entry;
  const g = generated(e.x, e.y, e.z);
  return g === -1 ? own : g;
}

function splashOf(type: number): number {
  return type === FLUID_WATER || type === FLUID_LAVA ? SPLASH + type - FLUID_WATER : SILENT;
}

/** The index in `HEARD_KEYS` of a voxel's change, or `SILENT`. */
function changeOf(was: number, is: number): number {
  const old = was >>> 8;
  const now = is >>> 8;
  if (old === now) {
    // Bits 6 and 7 are the sim's marks: the same fluid to the ear.
    if (((was ^ is) & 0x3f) === 0) return SILENT;
    return splashOf(fluidType(hasFluid(is) ? is : was));
  }
  const set = STATE_SET[now === AIR ? old : now]!;
  return set < SOUND_SETS.length ? set * 2 + (now === AIR ? 0 : 1) : SILENT;
}

/** The state whose level and cut a change takes; air's are 0, for the splashes. */
function stateOf(change: number, was: number, is: number): number {
  return change >= SPLASH ? AIR : change % 2 === 0 ? was >>> 8 : is >>> 8;
}

function askOf(change: number, state: number, delayS: number): SoundAsk {
  return { key: HEARD_KEYS[change]!, gainDb: STATE_DB[state]!, delayS, cutS: STATE_CUT_S[state]! };
}

/**
 * The sounds of a batch, by the sim's reply. `generated` gives a voxel's generated value, −1 where it is not known;
 * `r` picks, of many edits, the cells looked at and whether they make 3 sounds or 4.
 */
export function editSounds(edits: readonly EditLike[], out: OutcomeLike, generated: At, r: Rand): SoundAsk[] {
  if (edits.length === 1 && edits[0]!.bucket === 'take') {
    if (!out.ok && out.why !== 'permanent') return [];
    const splash = out.takenEighths === FULL_BUCKET ? splashOf(out.takenFluid ?? 0) : SILENT;
    return splash === SILENT ? [] : [askOf(splash, AIR, 0)];
  }
  if (!out.ok) return [];
  const asks = edits.length < MANY ? eachSound(edits, out.prev, out.next, generated) : commonest(edits, out.prev, out.next, generated, r);
  return edits.length <= BUCKET_VOXELS && oneFluid(asks) ? asks.slice(0, 1) : asks;
}

/** Whether all are splashes of one fluid: so few are one bucket's, its take undone or done again. */
function oneFluid(asks: readonly SoundAsk[]): boolean {
  const key = asks[0]?.key;
  return (key === 'fluid.water.splash' || key === 'fluid.lava.splash') && asks.every((a) => a.key === key);
}

function eachSound(edits: readonly EditLike[], prev: Uint32Array, next: Uint32Array, generated: At): SoundAsk[] {
  const asks: SoundAsk[] = [];
  for (let k = 0; k < edits.length; k++) {
    if (prev[k] === next[k]) continue;
    const [was, is] = oldAndNew(edits[k]!, prev[k]!, next[k]!, generated);
    const change = changeOf(was, is);
    if (change === SILENT) continue;
    asks.push(askOf(change, stateOf(change, was, is), 0));
    const old = was >>> 8;
    if ((old === ICE || old === PACKED_ICE) && is >>> 8 === AIR && fluidType(is) === FLUID_WATER) {
      asks.push({ key: 'fluid.water.splash', gainDb: ICE_SPLASH_DB, delayS: ICE_SPLASH_S, cutS: 0 });
    }
  }
  return asks;
}

/** 3 or 4 sounds, but no more than voxels that changed: the commonest first, and round again when they are fewer. */
function commonest(edits: readonly EditLike[], prev: Uint32Array, next: Uint32Array, generated: At, r: Rand): SoundAsk[] {
  let changed = 0;
  for (let k = 0; k < edits.length; k++) if (prev[k] !== next[k]) changed++;
  // One cell looked at in each stretch of `stride` changed ones, at a drawn place: a fixed step would keep to one
  // column of a box whose width divides it.
  const stride = Math.ceil(changed / MAX_LOOKED);
  let look = r.int(0, stride - 1);
  const seen: number[] = [];
  let nth = 0;
  for (let k = 0; k < edits.length; k++) {
    if (prev[k] === next[k]) continue;
    const at = nth++;
    if (at !== look) continue;
    look = at - (at % stride) + stride + r.int(0, stride - 1);
    const [was, is] = oldAndNew(edits[k]!, prev[k]!, next[k]!, generated);
    const change = changeOf(was, is);
    if (change === SILENT) continue;
    const state = stateOf(change, was, is);
    if (counted[change]!++ === 0) {
      seen.push(change);
      loudest[change] = state;
    } else if (STATE_DB[state]! > STATE_DB[loudest[change]!]!) loudest[change] = state;
  }
  // The sort is stable: ties stay as first seen.
  seen.sort((a, b) => counted[b]! - counted[a]!);
  const asks: SoundAsk[] = [];
  const sounds = seen.length === 0 ? 0 : Math.min(r.int(MANY, MANY_DELAYS_S.length), changed);
  for (let i = 0; i < sounds; i++) {
    const change = seen[i % seen.length]!;
    asks.push(askOf(change, loudest[change]!, MANY_DELAYS_S[i]!));
  }
  for (const change of seen) counted[change] = 0;
  return asks;
}
