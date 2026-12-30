import { fnv1a64, hex64 } from '../hash';
import { canonicalJSON } from './canonical';
import { DEFAULT_DENSITY_TREE, DEFAULT_SURFACE_RULES } from './defaultTrees';
import type { Result } from './kit';
import { AMPLIFIED_DENSITY_TREE, FLOATING_DENSITY_TREE, FLOATING_SURFACE_RULES } from './presetTrees';

export type JsonValue = null | boolean | number | string | readonly JsonValue[] | JsonObject;
export interface JsonObject {
  readonly [key: string]: JsonValue;
}

export type Migration = (doc: JsonObject) => JsonObject;

export const SCHEMA_VERSION = 9;

const isObject = (v: unknown): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * The three SP5c built-in density trees (default, amplified, floating_islands, as at 5631c45), by
 * `hex64(fnv1a64(canonicalJSON(tree)))`, each mapped to today's tree of the same kind (SP6a D36, spec §12.4). The SP5c
 * trees themselves are not kept in the code: `test/fixtures/sp5c-density-trees.json` holds them, and
 * `test/unit/sp5cTrees.test.ts` pins the same three hashes.
 */
const SP5C_TREE_HASHES: ReadonlyMap<string, JsonValue> = new Map<string, JsonValue>([
  ['601ec40ff887ce6b', DEFAULT_DENSITY_TREE as JsonValue],
  ['21a5b1125d506c73', AMPLIFIED_DENSITY_TREE as JsonValue],
  ['ee32a0fee794e90b', FLOATING_DENSITY_TREE as JsonValue],
]);

/**
 * 2 → 3 (SP6a D36): a stored `density.defs` canonically equal to one of SP5c's built-in trees becomes today's tree of
 * that kind (the registered frozen tree itself); any other tree (a user's edit) and every other leaf are kept. A
 * document whose `density.defs` is absent, not an object, or not an SP5c tree is returned as is; the input is never
 * mutated (`mapPath` copies along the path).
 */
function builtInTrees(doc: JsonObject): JsonObject {
  const density = doc['density'];
  if (!isObject(density) || !Object.hasOwn(density, 'defs') || !isObject(density['defs'])) return doc;
  const today = SP5C_TREE_HASHES.get(hex64(fnv1a64(canonicalJSON(density['defs']))));
  return today === undefined ? doc : mapPath(doc, 'density.defs', () => today);
}

/**
 * The three SP6a built-in density trees (default, amplified, floating_islands, as at dc60e67, unchanged since 0689c4f:
 * the trees of SP6a's exit, before the user's check gave the noodle toggle its threshold), by
 * `hex64(fnv1a64(canonicalJSON(tree)))`, each mapped to today's tree of the same kind (ruling R31). The trees themselves
 * are in `test/fixtures/sp6a-density-trees.json`, and `test/unit/sp6aTrees.test.ts` pins the same three hashes.
 */
const SP6A_TREE_HASHES: ReadonlyMap<string, JsonValue> = new Map<string, JsonValue>([
  ['8cf2fa9f77894514', DEFAULT_DENSITY_TREE as JsonValue],
  ['e9aa9c6d389bfe7a', AMPLIFIED_DENSITY_TREE as JsonValue],
  ['0b64462b64d8c360', FLOATING_DENSITY_TREE as JsonValue],
]);

/**
 * SP6a's noodle defaults and the user's check's (R31, R32), in the documents 3 → 4 migrates: a stored value equal to
 * SP6a's default becomes today's. `test/unit/profiles.test.ts` pins the targets equal to `DEFAULTS.caves.noodles`.
 */
const SP6A_NOODLE_DEFAULTS: ReadonlyArray<readonly [path: string, was: number, now: number]> = [
  ['caves.noodles.thickness', 0.11, 0.22],
  ['caves.noodles.maxY', 64, 48],
];

/** Today's three built-in trees' hashes (computed on first use): a document holding one has the threshold term. */
let todayTreeHashes: ReadonlySet<string> | null = null;
const isTodayTree = (hash: string): boolean =>
  (todayTreeHashes ??= new Set([DEFAULT_DENSITY_TREE, AMPLIFIED_DENSITY_TREE, FLOATING_DENSITY_TREE].map((t) => hex64(fnv1a64(canonicalJSON(t)))))).has(hash);

/**
 * 3 → 4 (the user's check, R31, R32; SP6a spec §12.4): a stored `density.defs` canonically equal to one of SP6a's
 * built-in trees becomes today's tree of that kind, and in those documents only a stored `caves.noodles.thickness`
 * equal to SP6a's default 0.11 becomes 0.22 and a stored `caves.noodles.maxY` equal to 64 becomes 48; any other value
 * (the user's) is kept, and a missing one takes the profile's value. A document whose tree is edited (any object but
 * SP6a's built-in trees and today's, which 2 → 3 makes of SP5c's) keeps its tree and every stored value, and gets
 * SP6a's 0.11 and 64 where those two leaves are missing: a preset file stores a diff over its profile
 * (`exportPreset`), so an SP6a preset with an edited tree and the default noodles holds neither, and without the
 * threshold term today's 0.22 would carve two to three times the noodles (Task 56's review, Task 58). A saved world
 * stores its full params, so it has both. A leaf whose parent is present but not an object is left for `checkParams`.
 * A document without `density.defs` (the profile's tree, today's) is returned as is. The new
 * `caves.noodles.threshold` is not written: a missing leaf takes the profile's value. The input is never mutated.
 */
function sp6aNoodles(doc: JsonObject): JsonObject {
  const density = doc['density'];
  if (!isObject(density) || !Object.hasOwn(density, 'defs') || !isObject(density['defs'])) return doc;
  const hash = hex64(fnv1a64(canonicalJSON(density['defs'])));
  const today = SP6A_TREE_HASHES.get(hash);
  let out = doc;
  if (today !== undefined) {
    out = mapPath(out, 'density.defs', () => today);
    for (const [path, was, now] of SP6A_NOODLE_DEFAULTS) out = mapPath(out, path, (v) => (v === was ? now : v));
  } else if (!isTodayTree(hash)) {
    for (const [path, was] of SP6A_NOODLE_DEFAULTS) out = fillPath(out, path, was);
  }
  return out;
}

/**
 * The three built-in density trees at `GENERATOR_VERSION` 8 (default, amplified, floating_islands, as at aed4e07, the
 * trees of 1ac9e7b: SP6a's after the user's check), by `hex64(fnv1a64(canonicalJSON(tree)))`, each mapped to today's tree
 * of the same kind (SP6b D29, spec §14.4). The trees themselves are in `test/fixtures/gv8-density-trees.json`, and
 * `test/unit/gv8Trees.test.ts` pins the same three hashes.
 */
const GV8_DENSITY_HASHES: ReadonlyMap<string, JsonValue> = new Map<string, JsonValue>([
  ['c5416a3f42427b9c', DEFAULT_DENSITY_TREE as JsonValue],
  ['f58b85b4aa09314e', AMPLIFIED_DENSITY_TREE as JsonValue],
  ['132038069924a1c8', FLOATING_DENSITY_TREE as JsonValue],
]);

/**
 * The two built-in surface trees at `GENERATOR_VERSION` 8 (`DEFAULT_SURFACE_RULES` and floating_islands', as at
 * aed4e07), by the same hash, each mapped to today's tree of the same kind (SP6b D29). The trees are in
 * `test/fixtures/gv8-surface-trees.json`, and `test/unit/gv8Trees.test.ts` pins the same two hashes.
 */
const GV8_SURFACE_HASHES: ReadonlyMap<string, JsonValue> = new Map<string, JsonValue>([
  ['12b40aeca522f544', DEFAULT_SURFACE_RULES as JsonValue],
  ['86856ea3ad435d0b', FLOATING_SURFACE_RULES as JsonValue],
]);

/** `doc` with the object tree at `group.leaf` replaced by `hashes`' tree for its hash, or `doc` itself when none. */
function mapBuiltInTree(doc: JsonObject, group: string, leaf: string, hashes: ReadonlyMap<string, JsonValue>): JsonObject {
  const parent = doc[group];
  if (!isObject(parent) || !Object.hasOwn(parent, leaf) || !isObject(parent[leaf])) return doc;
  const today = hashes.get(hex64(fnv1a64(canonicalJSON(parent[leaf]))));
  return today === undefined ? doc : mapPath(doc, `${group}.${leaf}`, () => today);
}

/**
 * 4 → 5 (SP6b D29, spec §14.4): a stored `density.defs` canonically equal to one of GV8's built-in density trees, and a
 * stored `surface.rules` canonically equal to one of GV8's built-in surface trees, each become today's tree of that kind
 * (the registered frozen tree itself), apart; any other tree (a user's edit) and every other leaf are kept. The new
 * leaves (`caves.biomes.*`, the floor's, the new noises) are not written: a missing leaf takes the profile's value. A
 * document whose trees are absent, not objects, or not GV8's is returned as is; the input is never mutated. SP6a's and
 * SP5c's trees reach today's through 3 → 4 and 2 → 3, which map them by reference to the live trees.
 */
function sp6bTrees(doc: JsonObject): JsonObject {
  return mapBuiltInTree(mapBuiltInTree(doc, 'density', 'defs', GV8_DENSITY_HASHES), 'surface', 'rules', GV8_SURFACE_HASHES);
}

/**
 * The two built-in surface trees at `GENERATOR_VERSION` 9 (`DEFAULT_SURFACE_RULES` and floating_islands', as at
 * 78c48e4, SP7a's push base), by the same hash, each mapped to today's tree of the same kind (SP7a D34, spec §15.4).
 * The trees are in `test/fixtures/gv9-surface-trees.json`, and `test/unit/gv9Trees.test.ts` pins the same two hashes.
 */
const GV9_SURFACE_HASHES: ReadonlyMap<string, JsonValue> = new Map<string, JsonValue>([
  ['1f4054f83dc79614', DEFAULT_SURFACE_RULES as JsonValue],
  ['740973420dda53df', FLOATING_SURFACE_RULES as JsonValue],
]);

/**
 * 5 → 6 (SP7a D34, spec §15.4): a stored `surface.rules` canonically equal to one of GV9's built-in surface trees
 * becomes today's tree of that kind (the registered frozen tree itself, which SP7a gives rule 4's under-water
 * branches); any other tree (a user's edit, whose world gets no clay or gravel under cave water) and every other leaf
 * are kept. Density trees are untouched (D24). The new leaves (`aquifer.*`, `springs.*`) are not written: a missing
 * leaf takes the profile's value. A document whose tree is absent, not an object, or not GV9's is returned as is; the
 * input is never mutated. GV8's surface trees reach today's through 4 → 5, which maps them by reference to the live
 * trees.
 */
function sp7aTrees(doc: JsonObject): JsonObject {
  return mapBuiltInTree(doc, 'surface', 'rules', GV9_SURFACE_HASHES);
}

/**
 * MIGRATIONS[v - 1] upgrades a version-v document to v + 1; invariant: length === SCHEMA_VERSION - 1.
 * 1 → 2 (SP3d spec §1.11): the identity — version 2 adds the `json` leaves `density.defs` and `surface.rules`, which a
 * version-1 document lacks, and a missing leaf takes the profile's value.
 * 2 → 3 (SP6a D36): SP5c's built-in density trees become today's (`builtInTrees`), so a world saved before SP6a opens
 * with the caves tree; an edited tree is kept.
 * 3 → 4 (the user's check, R31, R32): SP6a's built-in trees become today's, with the noodle toggle's threshold, and
 * their documents' SP6a noodle defaults today's (`sp6aNoodles`); an edited tree or value is kept.
 * 4 → 5 (SP6b D29): GV8's built-in density and surface trees become today's, with the rock floor and rule 4
 * (`sp6bTrees`); an edited tree is kept.
 * 5 → 6 (SP7a D34): GV9's built-in surface trees become today's (`sp7aTrees`), so a world saved before SP7a opens
 * with rule 4's under-water branches; an edited tree is kept, and density trees are untouched.
 * 6 → 7 (SP7e spec §12.1): the identity — the number is a guard, not a change of the parameters: a build from before
 * SP7e refuses a world numbered 7, where it would turn obsidian into air and delete the columns it cannot decode.
 * 7 → 8 (SP8a design §4.8): the identity, the same guard: a build from before SP8a would turn the leaves and the four
 * plants into air.
 * 8 → 9 (SP8b1 §4.11): the identity, the same guard: an older build would turn placed ores into air.
 */
export const MIGRATIONS: readonly Migration[] = [(doc) => doc, builtInTrees, sp6aNoodles, sp6bTrees, sp7aTrees, (doc) => doc, (doc) => doc, (doc) => doc];

/** Upgrades a document from `from` to migrations.length + 1 (SP1 spec §4.6). */
export function migrate(doc: JsonObject, from: number, migrations: readonly Migration[] = MIGRATIONS): Result<JsonObject> {
  const current = migrations.length + 1;
  if (!Number.isInteger(from) || from < 1 || from > current) {
    return { ok: false, issues: [{ path: '', code: 'MIGRATION_FAILED', message: `cannot migrate from version ${from} (current ${current})` }] };
  }
  let d = doc;
  for (let v = from; v < current; v++) {
    try {
      d = migrations[v - 1]!(d);
    } catch (e) {
      return { ok: false, issues: [{ path: '', code: 'MIGRATION_FAILED', message: `migration ${v} → ${v + 1} failed: ${e instanceof Error ? e.message : String(e)}` }] };
    }
  }
  return { ok: true, value: d };
}

function getAt(doc: JsonObject, keys: readonly string[]): { found: boolean; value: JsonValue } {
  let cur: JsonValue = doc;
  for (const k of keys) {
    if (!isObject(cur) || !Object.hasOwn(cur, k)) return { found: false, value: null };
    cur = cur[k]!;
  }
  return { found: true, value: cur };
}

function setAt(doc: JsonObject, keys: readonly string[], value: JsonValue | undefined): JsonObject {
  const [k, ...rest] = keys;
  const out: Record<string, JsonValue> = { ...doc };
  if (rest.length === 0) {
    if (value === undefined) delete out[k!];
    else out[k!] = value;
    return out;
  }
  const child = doc[k!];
  out[k!] = setAt(isObject(child) ? child : {}, rest, value);
  return out;
}

export function deletePath(doc: JsonObject, path: string): JsonObject {
  const keys = path.split('.');
  return getAt(doc, keys).found ? setAt(doc, keys, undefined) : doc;
}

export function mapPath(doc: JsonObject, path: string, fn: (v: JsonValue) => JsonValue): JsonObject {
  const keys = path.split('.');
  const at = getAt(doc, keys);
  return at.found ? setAt(doc, keys, fn(at.value)) : doc;
}

/**
 * `doc` with `value` at a missing `path` (its missing parents created), or `doc` itself when the path is present or a
 * parent on it is present but not an object.
 */
export function fillPath(doc: JsonObject, path: string, value: JsonValue): JsonObject {
  const keys = path.split('.');
  let cur: JsonValue = doc;
  for (const k of keys) {
    if (!isObject(cur)) return doc;
    if (!Object.hasOwn(cur, k)) return setAt(doc, keys, value);
    cur = cur[k]!;
  }
  return doc;
}

export function renamePath(doc: JsonObject, from: string, to: string): JsonObject {
  const at = getAt(doc, from.split('.'));
  return at.found ? setAt(deletePath(doc, from), to.split('.'), at.value) : doc;
}
