/**
 * The sound of each block state (SP8c1 spec §4.1, §5.1), built once by its type's `SOUND` group and a few types of our
 * own, and never written after. The levels are in dB, on top of the recipe's.
 */
import { COLLIDE, REGISTRY, SHAPE, SOUND } from '../../world/blocks/index';
import { SHAPE_CROSS, SOUND_VALUES, type Sound } from '../../world/blocks/kinds';
import { MAX_STATES } from '../../world/blocks/registry';
import { CLIMBABLE } from '../../world/blocks/tags';
import { SOUND_SETS, type SoundSet } from '../keys';

const NO_SET = 255;

/** The groups without a set of their own name: leaves take grass, and metal, which no block uses, stone. */
const GROUP_SET: Readonly<Record<Exclude<Sound, 'none'>, SoundSet>> = {
  stone: 'stone', dirt: 'dirt', grass: 'grass', sand: 'sand', gravel: 'gravel', wood: 'wood', snow: 'snow', glass: 'glass',
  leaves: 'grass', metal: 'stone', abyss: 'abyss', wool: 'wool',
};
/** The types that do not sound as their group. */
const TYPE_SET: ReadonlyMap<string, SoundSet> = new Map([['mud', 'mud'], ['clay', 'mud'], ['abyss_ash', 'ash']]);

const TORCHES: ReadonlySet<string> = new Set(['torch', 'wall_torch']);
const SOFT_STEPS: ReadonlySet<string> = new Set(['ice', 'packed_ice', 'ladder']);

const PLANT_DB = -6;
const PLANT_CUT_S = 0.12;
const TORCH_DB = -6;
const WOOL_DB = -3;
const SOFT_STEP_DB = -4;

/** The state's index in `SOUND_SETS`; 255: air, and the ids no state uses. */
export const STATE_SET = new Uint8Array(MAX_STATES).fill(NO_SET);
export const STATE_DB = new Int8Array(MAX_STATES);
/** Where the sound is cut, in seconds; 0: whole. */
export const STATE_CUT_S = new Float32Array(MAX_STATES);
/** On top of `STATE_DB`, for steps. */
export const STATE_STEP_DB = new Int8Array(MAX_STATES);
/** 1: one can walk on it or climb it. */
export const STATE_STEPS = new Uint8Array(MAX_STATES);

for (let s = 0; s < REGISTRY.stateCount; s++) {
  const type = REGISTRY.STATE_TYPE[s]!;
  const name = REGISTRY.TYPE_NAMES[type]!;
  const group = SOUND_VALUES[SOUND[s]!]!;
  if (group !== 'none') STATE_SET[s] = SOUND_SETS.indexOf(TYPE_SET.get(name) ?? GROUP_SET[group]);
  // The crossed quads are the plants, and nothing else has that shape.
  if (SHAPE[s] === SHAPE_CROSS) {
    STATE_DB[s] = PLANT_DB;
    STATE_CUT_S[s] = PLANT_CUT_S;
  } else if (TORCHES.has(name)) STATE_DB[s] = TORCH_DB;
  else if (group === 'wool') STATE_DB[s] = WOOL_DB;
  if (SOFT_STEPS.has(name)) STATE_STEP_DB[s] = SOFT_STEP_DB;
  STATE_STEPS[s] = COLLIDE[s] !== 0 || CLIMBABLE[type] === 1 ? 1 : 0;
}
