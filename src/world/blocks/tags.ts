/**
 * Per-type block tags (SP5a spec §1.1; master §2.2): `PLACEABLE`, `CATEGORY`, `SLIPPERY`, `CLIMBABLE`, `REACTION_ROCK`
 * (SP7e spec §6.3) and the display name, indexed by type id (not by state), and `LEAVES`, by state. The tables are
 * built once from the type names and never written after; they are no registry table, so the SP3a registry digest
 * (`metrics/sp3aGoldens.ts`), which hashes a fixed table list, does not change.
 */
import { REGISTRY } from './index';
import { MAX_STATES } from './registry';

/** The palette category (`CATEGORY`); a code is the value's index. */
export const CATEGORY_VALUES = Object.freeze(['none', 'building', 'wool', 'terrain', 'ore'] as const);
export type Category = (typeof CATEGORY_VALUES)[number];
export const CATEGORY_NONE = 0;
export const CATEGORY_BUILDING = 1;
export const CATEGORY_WOOL = 2;
export const CATEGORY_TERRAIN = 3;
export const CATEGORY_ORE = 4;
/** The palette's groups, in display order (`none` is never shown). */
export const CATEGORY_ORDER: readonly ['building', 'wool', 'terrain', 'ore'] = Object.freeze(['building', 'wool', 'terrain', 'ore'] as const);
/** What an ore's type name ends in (SP8b1 spec §4.3). */
export const ORE_SUFFIX = '_ore';

const REG = REGISTRY;
const NAMES = REG.TYPE_NAMES;
const TYPE_COUNT = REG.typeCount;
const STATES = MAX_STATES;

/** Types the player cannot pick from the palette or the hotbar: air, and the wall torch (a torch placed on a side). */
const NOT_PLACEABLE: ReadonlySet<string> = new Set(['air', 'wall_torch']);
const BUILDING: ReadonlySet<string> = new Set(['oak_planks', 'oak_log', 'cobblestone', 'bricks', 'glass', 'torch', 'ladder']);
const WOOL_SUFFIX = '_wool';
const LEAVES_SUFFIX = '_leaves';
const SLIPPERY_NAMES: ReadonlySet<string> = new Set(['ice', 'packed_ice']);
const CLIMBABLE_NAMES: ReadonlySet<string> = new Set(['ladder']);
const REACTION_ROCK_NAMES: ReadonlySet<string> = new Set(['cobblestone', 'stone', 'obsidian']);

/** 1 when the type can be placed (every type but air and wall_torch). */
export const PLACEABLE = new Uint8Array(TYPE_COUNT);
/**
 * The type's `CATEGORY_VALUES` code: building (the 7 building types), wool (the 16 wools), ore (the 14 types whose name
 * ends in `ORE_SUFFIX`), none (air, wall_torch), terrain (every other type: stone, bedrock, ice and the SP3c palette; a
 * type appended later lands here unless named).
 */
export const CATEGORY = new Uint8Array(TYPE_COUNT);
/** 1 when walking on it slips 0.98 (ice, packed_ice). */
export const SLIPPERY = new Uint8Array(TYPE_COUNT);
/** 1 when the body climbs it (ladder). */
export const CLIMBABLE = new Uint8Array(TYPE_COUNT);
const reactionRock = new Uint8Array(TYPE_COUNT);
/** 1 for the rock that water and lava make where they meet: cobblestone, stone and obsidian (SP7e spec §6.3, §10.1). */
export const REACTION_ROCK: Readonly<Uint8Array> = reactionRock;
/** By state, for the mesher: 1 for a state of a type whose name ends in `_leaves` (SP8a spec §4.6). */
export const LEAVES = new Uint8Array(STATES);
const DISPLAY_NAMES: string[] = [];

for (let t = 0; t < TYPE_COUNT; t++) {
  const name = NAMES[t]!;
  const placeable = !NOT_PLACEABLE.has(name);
  PLACEABLE[t] = placeable ? 1 : 0;
  CATEGORY[t] = !placeable ? CATEGORY_NONE : BUILDING.has(name) ? CATEGORY_BUILDING : name.endsWith(WOOL_SUFFIX) ? CATEGORY_WOOL
    : name.endsWith(ORE_SUFFIX) ? CATEGORY_ORE : CATEGORY_TERRAIN;
  SLIPPERY[t] = SLIPPERY_NAMES.has(name) ? 1 : 0;
  CLIMBABLE[t] = CLIMBABLE_NAMES.has(name) ? 1 : 0;
  reactionRock[t] = REACTION_ROCK_NAMES.has(name) ? 1 : 0;
  const spaced = name.replace(/_/g, ' ');
  DISPLAY_NAMES.push(spaced.charAt(0).toUpperCase() + spaced.slice(1));
}

for (let s = 0; s < REG.stateCount; s++) LEAVES[s] = NAMES[REG.STATE_TYPE[s]!]!.endsWith(LEAVES_SUFFIX) ? 1 : 0;

/** The type name with `_` as a space and its first letter upper case: "Oak planks", "Light blue wool". */
export function displayName(typeId: number): string {
  const name = Number.isInteger(typeId) ? DISPLAY_NAMES[typeId] : undefined;
  if (name === undefined) throw new RangeError(`displayName: no block type ${typeId}`);
  return name;
}
