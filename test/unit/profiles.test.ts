import { describe, expect, test } from 'vitest';
import { hex64 } from '../../src/core/hash';
import { canonicalJSON } from '../../src/core/params/canonical';
import { DEFAULTS } from '../../src/core/params/defaults';
import { DEFAULT_DENSITY_TREE, DEFAULT_SURFACE_RULES } from '../../src/core/params/defaultTrees';
import { AMPLIFIED_DENSITY_TREE, FLOATING_DENSITY_TREE, FLOATING_SURFACE_RULES } from '../../src/core/params/presetTrees';
import { deletePath, fillPath, mapPath, migrate, MIGRATIONS, renamePath, SCHEMA_VERSION, type JsonObject, type JsonValue } from '../../src/core/params/migrate';
import { exportPreset, importPreset } from '../../src/core/params/presets';
import { CURRENT_SP } from '../../src/core/ids';
import { isProfileReady, PROFILE_IDS, PROFILES, resolveProfile } from '../../src/core/params/profiles';
import { SCHEMA, type Params } from '../../src/core/params/schema';
import { dirtyStages, genKey, stageHashes } from '../../src/core/stage/hash';
import { STAGES } from '../../src/core/stage/registry';
import { gv8DensityTrees, gv8SurfaceTrees, type Gv8DensityKind, type Gv8SurfaceKind } from '../harness/gv8Trees';
import { gv9SurfaceTrees, type Gv9SurfaceKind } from '../harness/gv9Trees';
import { randomParams } from '../harness/params';
import { sp5cTrees, type Sp5cKind } from '../harness/sp5cTrees';
import { sp6aTrees, type Sp6aKind } from '../harness/sp6aTrees';
import { testRng } from '../harness/stats';

describe('profiles', () => {
  test('ids, readiness and overlays', () => {
    expect(Object.keys(PROFILES)).toEqual([...PROFILE_IDS]);
    expect(PROFILE_IDS.map((id) => [id, PROFILES[id].readyFrom])).toEqual([
      ['default', 'SP1'], ['large_biomes', 'SP2a'], ['archipelago', 'SP3e'], ['amplified', 'SP3e'], ['floating_islands', 'SP3e'], ['cave_heavy', 'SP6b'],
    ]);
    expect(resolveProfile('large_biomes').climate.scaleMul).toBe(4);
    expect(resolveProfile('archipelago').climate.C.wavelength).toBe(840);
    expect(resolveProfile('default')).toBe(DEFAULTS);
  });
  test('readiness follows CURRENT_SP: from SP6b every profile is ready (SP3e spec §11; SP4a spec §12; SP6b spec §14.1; SP7a spec §15.1; SP7b spec §15.1; SP7c spec §15.1; SP7d spec §13; SP7e spec §15; SP8a spec §13; SP8b1 spec §9)', () => {
    expect(CURRENT_SP).toBe('SP8b1');
    expect(PROFILE_IDS.filter((id) => isProfileReady(id))).toEqual(['default', 'large_biomes', 'archipelago', 'amplified', 'floating_islands', 'cave_heavy']);
    expect(isProfileReady('cave_heavy')).toBe(true);
    expect(isProfileReady('cave_heavy', 'SP6b')).toBe(true);
    expect(isProfileReady('cave_heavy', 'SP6a')).toBe(false);
    expect(isProfileReady('archipelago', 'SP3e')).toBe(true);
    expect(isProfileReady('archipelago', 'SP3d')).toBe(false);
    expect(isProfileReady('archipelago', 'SP3c')).toBe(false);
    expect(isProfileReady('archipelago', 'SP3b')).toBe(false);
    expect(isProfileReady('large_biomes', 'SP1')).toBe(false);
  });
  test('cave_heavy is ready from SP6b with §6.2\'s overlay, its cheese offset 0.30 (SP6b spec §6.2, §14.1; Spec correction 14; ruling U6)', () => {
    expect(PROFILES.cave_heavy.readyFrom).toBe('SP6b');
    expect(isProfileReady('cave_heavy')).toBe(true);
    expect(isProfileReady('cave_heavy', 'SP6a')).toBe(false);
    expect(PROFILES.cave_heavy.overlay).toEqual({
      caves: {
        cheese: { offset: 0.3 }, entrances: { offset: 0.3 }, noodles: { maxY: 96 },
        worms: { chance: 0.225 }, undergroundWorms: { chance: 0.105 }, ravines: { chance: 0.0225 },
      },
    });
    const p = resolveProfile('cave_heavy');
    expect([
      p.caves.cheese.offset, p.caves.entrances.offset, p.caves.noodles.maxY,
      p.caves.worms.chance, p.caves.undergroundWorms.chance, p.caves.ravines.chance,
    ]).toEqual([0.3, 0.3, 96, 0.225, 0.105, 0.0225]);
    // An overlay under `caves` dirties terrain and every stage that reads it, as amplified's density overlay does; the
    // badge scope is terrain (the first dirty stage).
    expect(dirtyStages(stageHashes(DEFAULTS), stageHashes(p))).toEqual(['terrain', 'decorate', 'light', 'mesh']);
  });
  test('switching profile dirties exactly what its overlay touches (SP3e spec §1.1: per profile, from the overlay\'s top-level keys and the registry)', () => {
    const base = stageHashes(DEFAULTS);
    // A stage is dirty when it hashes a top-level group of the overlay, or reads a dirty stage.
    const expected = (id: (typeof PROFILE_IDS)[number]): string[] => {
      const keys = Object.keys(PROFILES[id].overlay);
      const dirty = new Set<string>();
      for (const s of STAGES) {
        if (s.params.some((p) => keys.some((k) => p === k || p.startsWith(`${k}.`))) || s.reads.some((r) => dirty.has(r))) dirty.add(s.id);
      }
      return STAGES.map((s) => s.id).filter((st) => dirty.has(st));
    };
    const all = STAGES.map((s) => s.id);
    const butClimate = all.filter((st) => st !== 'climate');
    const table: Record<(typeof PROFILE_IDS)[number], readonly string[]> = {
      default: [], large_biomes: all, archipelago: all, amplified: ['terrain', 'decorate', 'light', 'mesh'], floating_islands: butClimate, cave_heavy: ['terrain', 'decorate', 'light', 'mesh'],
    };
    for (const id of PROFILE_IDS) {
      const h = stageHashes(resolveProfile(id));
      expect(dirtyStages(base, h), id).toEqual(expected(id));
      expect(dirtyStages(base, h), id).toEqual(table[id]);
      if (table[id].length === 0) expect(hex64(genKey([42, 0], h))).toBe(hex64(genKey([42, 0], base)));
    }
  });
});

describe('migrations', () => {
  test('invariant and identity at the current version', () => {
    expect(MIGRATIONS.length).toBe(SCHEMA_VERSION - 1);
    const doc = { climate: { scaleMul: 2 } } as JsonObject;
    const r = migrate(doc, SCHEMA_VERSION);
    expect(r.ok && r.value).toBe(doc);
  });
  test('SCHEMA_VERSION 9 (SP7e spec §12.1; SP8a; SP8b1): eight migrations, 1 → 2 the identity, 2 → 3 the built-in trees, 3 → 4 SP6a\'s trees and noodles, 4 → 5 GV8\'s trees, 5 → 6 GV9\'s surface trees, 6 → 7, 7 → 8 and 8 → 9 the identity', () => {
    expect([SCHEMA_VERSION, MIGRATIONS.length]).toEqual([9, 8]);
    const doc = { aquifer: { lavaLevel: -48 } } as JsonObject;
    expect(MIGRATIONS[5]!(doc)).toBe(doc);
    expect(MIGRATIONS[6]!(doc)).toBe(doc);
    expect(MIGRATIONS[7]!(doc)).toBe(doc);
    for (const from of [7, 8]) {
      const r = migrate(doc, from);
      expect(r.ok && r.value, `from ${from}`).toBe(doc);
    }
  });
  test('1 → 2 (SP3d spec §1.11) is the identity (the trees a v1 document lacks are the profile\'s), and 2 → 3 keeps a document without density.defs', () => {
    const doc = { climate: { scaleMul: 2 }, density: { detailAmpLo: 0.8 } } as JsonObject;
    const r = migrate(doc, 1);
    expect(r.ok && r.value).toBe(doc);
    const imported = importPreset({ format: 'wi10-preset', schemaVersion: 1, name: 'Old', profile: 'default', params: doc });
    expect(imported.ok && imported.value.params.density.defs).toBe(DEFAULTS.density.defs);
    expect(imported.ok && imported.value.params.surface.rules).toBe(DEFAULTS.surface.rules);
  });
  describe('2 → 3 (SP6a D36, spec §12.4): SP5c\'s built-in trees become today\'s', () => {
    const TODAY: Record<Sp5cKind, JsonValue> = { default: DEFAULT_DENSITY_TREE, amplified: AMPLIFIED_DENSITY_TREE, floating_islands: FLOATING_DENSITY_TREE };
    const KINDS = Object.keys(TODAY) as Sp5cKind[];
    const v2 = (defs: unknown): JsonObject => ({ climate: { scaleMul: 2 }, density: { detailAmpLo: 0.8, defs } }) as unknown as JsonObject;

    test.each(KINDS)('the SP5c %s tree migrates to today\'s tree of its kind (the registered tree itself); every other leaf is kept', (kind) => {
      const doc = v2(sp5cTrees()[kind]);
      const r = MIGRATIONS[1]!(doc);
      expect((r['density'] as JsonObject)['defs']).toBe(TODAY[kind]);
      expect({ ...r, density: { ...(r['density'] as JsonObject), defs: null } }).toEqual({ climate: { scaleMul: 2 }, density: { detailAmpLo: 0.8, defs: null } });
      const m = migrate(doc, 2);
      expect(m.ok && (m.value['density'] as JsonObject)['defs']).toBe(TODAY[kind]);
    });

    test.each(KINDS)('the SP5c %s tree with one literal changed is kept', (kind) => {
      // The islands const −1e6 → −10 (default, amplified), or the islands term's islandMask gate 0.25 → 0.3 (floating_islands).
      const tree = sp5cTrees()[kind] as { root: { b: { x: Record<string, any> } } };
      if (kind === 'floating_islands') tree.root.b.x['x'].lo = 0.3;
      else tree.root.b.x['v'] = -10;
      const doc = v2(tree);
      expect(MIGRATIONS[1]!(doc)).toBe(doc);
    });

    test('a document without density.defs is the same object; today\'s tree is kept; the input is never mutated', () => {
      const plain = { climate: { scaleMul: 2 }, density: { detailAmpLo: 0.8 } } as JsonObject;
      expect(MIGRATIONS[1]!(plain)).toBe(plain);
      const empty = {} as JsonObject;
      expect(MIGRATIONS[1]!(empty)).toBe(empty);
      const current = v2(DEFAULT_DENSITY_TREE);
      expect(MIGRATIONS[1]!(current)).toBe(current);
      const doc = v2(sp5cTrees().default);
      const before = canonicalJSON(doc);
      const out = MIGRATIONS[1]!(doc);
      expect(out).not.toBe(doc);
      expect(canonicalJSON(doc)).toBe(before);
      // Non-object values at density or density.defs are left for checkParams to refuse.
      for (const odd of [{ density: 3 }, { density: { defs: 'x' } }, { density: { defs: null } }] as JsonObject[]) expect(MIGRATIONS[1]!(odd)).toBe(odd);
    });
  });

  describe('3 → 4 (the user\'s check, R31, R32; SP6a spec §12.4): SP6a\'s built-in trees become today\'s, and their noodle defaults with them', () => {
    const TODAY: Record<Sp6aKind, JsonValue> = { default: DEFAULT_DENSITY_TREE, amplified: AMPLIFIED_DENSITY_TREE, floating_islands: FLOATING_DENSITY_TREE };
    const KINDS = Object.keys(TODAY) as Sp6aKind[];
    const v3 = (defs: unknown, noodles: Record<string, number> = { thickness: 0.11, ridgeMul: 1.5, regional: 0.1, minY: -60, maxY: 64 }): JsonObject =>
      ({ climate: { scaleMul: 2 }, density: { detailAmpLo: 0.8, defs }, caves: { cheese: { offset: 0.4 }, noodles } }) as unknown as JsonObject;
    const noodlesOf = (d: JsonObject): JsonObject => (d['caves'] as JsonObject)['noodles'] as JsonObject;

    test('the new defaults are the migration\'s targets: thickness 0.22, maxY 48, threshold 1 (from SP6a\'s 0.11 and 64)', () => {
      expect([DEFAULTS.caves.noodles.thickness, DEFAULTS.caves.noodles.maxY, DEFAULTS.caves.noodles.threshold]).toEqual([0.22, 48, 1]);
    });

    test.each(KINDS)('the SP6a %s tree migrates to today\'s tree of its kind; thickness 0.11 → 0.22 and maxY 64 → 48; every other leaf kept; threshold left missing', (kind) => {
      const doc = v3(sp6aTrees()[kind]);
      const r = MIGRATIONS[2]!(doc);
      expect((r['density'] as JsonObject)['defs']).toBe(TODAY[kind]);
      expect(noodlesOf(r)).toEqual({ thickness: 0.22, ridgeMul: 1.5, regional: 0.1, minY: -60, maxY: 48 });
      expect({ ...r, density: { ...(r['density'] as JsonObject), defs: null }, caves: { ...(r['caves'] as JsonObject), noodles: null } })
        .toEqual({ climate: { scaleMul: 2 }, density: { detailAmpLo: 0.8, defs: null }, caves: { cheese: { offset: 0.4 }, noodles: null } });
      const m = migrate(doc, 3);
      expect(m.ok && (m.value['density'] as JsonObject)['defs']).toBe(TODAY[kind]);
    });

    test('on an SP6a tree an edited thickness or maxY is kept (each value tested apart), and a missing one stays missing', () => {
      const tree = sp6aTrees().default;
      expect(noodlesOf(MIGRATIONS[2]!(v3(tree, { thickness: 0.15, maxY: 64 })))).toEqual({ thickness: 0.15, maxY: 48 });
      expect(noodlesOf(MIGRATIONS[2]!(v3(tree, { thickness: 0.11, maxY: 120 })))).toEqual({ thickness: 0.22, maxY: 120 });
      expect(noodlesOf(MIGRATIONS[2]!(v3(tree, { ridgeMul: 2 })))).toEqual({ ridgeMul: 2 });
      const noCaves = { density: { defs: tree } } as unknown as JsonObject;
      expect(MIGRATIONS[2]!(noCaves)).toEqual({ density: { defs: DEFAULT_DENSITY_TREE } });
    });

    test.each(KINDS)('the SP6a %s tree with one literal changed is kept, with its thickness 0.11 and maxY 64', (kind) => {
      const tree = sp6aTrees()[kind] as { root: { b: { x: Record<string, any> } } };
      if (kind === 'floating_islands') tree.root.b.x['x'].lo = 0.3;
      else tree.root.b.x['v'] = -10;
      const doc = v3(tree);
      expect(MIGRATIONS[2]!(doc)).toBe(doc);
    });

    test('a document without density.defs, with today\'s tree or with an SP5c tree is the same object; the input is never mutated', () => {
      const plain = { climate: { scaleMul: 2 }, caves: { noodles: { thickness: 0.11, maxY: 64 } } } as unknown as JsonObject;
      expect(MIGRATIONS[2]!(plain)).toBe(plain);
      const empty = {} as JsonObject;
      expect(MIGRATIONS[2]!(empty)).toBe(empty);
      const current = v3(DEFAULT_DENSITY_TREE);
      expect(MIGRATIONS[2]!(current)).toBe(current);
      const sp5c = v3(sp5cTrees().default);
      expect(MIGRATIONS[2]!(sp5c)).toBe(sp5c);
      const doc = v3(sp6aTrees().default);
      const before = canonicalJSON(doc);
      const out = MIGRATIONS[2]!(doc);
      expect(out).not.toBe(doc);
      expect(canonicalJSON(doc)).toBe(before);
      for (const odd of [{ density: 3 }, { density: { defs: 'x' } }, { density: { defs: null } }] as JsonObject[]) expect(MIGRATIONS[2]!(odd)).toBe(odd);
      // Non-number or odd caves values on an SP6a tree: the tree migrates, the values are left for checkParams.
      const odd = { density: { defs: sp6aTrees().default }, caves: { noodles: { thickness: '0.11', maxY: null } } } as unknown as JsonObject;
      expect(noodlesOf(MIGRATIONS[2]!(odd))).toEqual({ thickness: '0.11', maxY: null });
      const oddCaves = { density: { defs: sp6aTrees().default }, caves: 7 } as unknown as JsonObject;
      expect(MIGRATIONS[2]!(oddCaves)['caves']).toBe(7);
    });

    /** SP6a's `kind` tree with one literal changed (as the test above): an edited tree, without the threshold term. */
    const editedSp6a = (kind: Sp6aKind): JsonValue => {
      const tree = sp6aTrees()[kind] as { root: { b: { x: Record<string, any> } } };
      if (kind === 'floating_islands') tree.root.b.x['x'].lo = 0.3;
      else tree.root.b.x['v'] = -10;
      return tree as unknown as JsonValue;
    };

    // Task 56's review, minor 1 (Task 58): a preset file stores a diff over its profile (`exportPreset`), so an SP6a
    // preset with an edited tree and the default noodles holds neither noodle leaf; without SP6a's values written there
    // they would take today's 0.22 and 48 under a tree with no threshold term, two to three times the noodles.
    test.each(KINDS)('an edited %s tree gets SP6a\'s thickness 0.11 and maxY 64 where those leaves are missing; the tree and every stored value are kept', (kind) => {
      const tree = editedSp6a(kind);
      const out = MIGRATIONS[2]!({ density: { defs: tree } } as JsonObject);
      expect(out).toEqual({ density: { defs: tree }, caves: { noodles: { thickness: 0.11, maxY: 64 } } });
      expect((out['density'] as JsonObject)['defs']).toBe(tree);
      expect(noodlesOf(MIGRATIONS[2]!(v3(tree, { thickness: 0.15 })))).toEqual({ thickness: 0.15, maxY: 64 });
      expect(noodlesOf(MIGRATIONS[2]!(v3(tree, { maxY: 100, ridgeMul: 2 })))).toEqual({ thickness: 0.11, maxY: 100, ridgeMul: 2 });
      const cheese = MIGRATIONS[2]!({ density: { defs: tree }, caves: { cheese: { offset: 0.4 } } } as JsonObject);
      expect(cheese['caves']).toEqual({ cheese: { offset: 0.4 }, noodles: { thickness: 0.11, maxY: 64 } });
    });

    test('an edited tree with both leaves stored, or an odd caves value, is the same object; the input is never mutated; any tree but SP6a\'s and today\'s counts as edited (an SP5c tree too)', () => {
      const tree = editedSp6a('default');
      const full = v3(tree);
      expect(MIGRATIONS[2]!(full)).toBe(full);
      for (const caves of [7, null, { noodles: null }, { noodles: 'x' }, { noodles: [] }] as JsonValue[]) {
        const d = { density: { defs: tree }, caves } as JsonObject;
        expect(MIGRATIONS[2]!(d)).toBe(d);
      }
      const doc = { density: { defs: tree }, caves: { cheese: { offset: 0.4 } } } as JsonObject;
      const before = canonicalJSON(doc);
      expect(MIGRATIONS[2]!(doc)).not.toBe(doc);
      expect(canonicalJSON(doc)).toBe(before);
      expect(noodlesOf(MIGRATIONS[2]!({ density: { defs: sp5cTrees().default } } as JsonObject))).toEqual({ thickness: 0.11, maxY: 64 });
    });

    test('today\'s trees (what 2 → 3 makes of SP5c\'s, or a copy) are not edits: a document holding one is the same object, its missing leaves the profile\'s', () => {
      for (const t of [DEFAULT_DENSITY_TREE, AMPLIFIED_DENSITY_TREE, FLOATING_DENSITY_TREE] as JsonValue[]) {
        for (const defs of [t, JSON.parse(JSON.stringify(t)) as JsonValue]) {
          const d = { density: { defs } } as JsonObject;
          expect(MIGRATIONS[2]!(d)).toBe(d);
        }
      }
    });

    test.each(['default', 'amplified', 'floating_islands'] as const)('a schema-3 preset file of profile %s with an edited tree and SP6a\'s default noodles (its diff stores neither leaf) imports with the tree, thickness 0.11, maxY 64 and the profile\'s threshold 1', (profile) => {
      const tree = editedSp6a(profile);
      const r = importPreset({ format: 'wi10-preset', schemaVersion: 3, name: 'Edited', profile, params: { density: { defs: tree } } });
      expect(r.ok, r.ok ? '' : JSON.stringify(r.issues)).toBe(true);
      if (!r.ok) return;
      expect(canonicalJSON(r.value.params.density.defs)).toBe(canonicalJSON(tree));
      expect(r.value.params.caves.noodles).toEqual({ ...resolveProfile(profile).caves.noodles, thickness: 0.11, maxY: 64 });
      expect(r.value.params.caves.noodles.threshold).toBe(1);
      const rest = (p: Params) => canonicalJSON({ ...p, density: { ...p.density, defs: null }, caves: { ...p.caves, noodles: null } });
      expect(rest(r.value.params)).toBe(rest(resolveProfile(profile)));
    });

    test('a schema-2 preset with an edited SP5c tree chains to the same values (2 → 3 keeps the tree); a schema-4 preset (today\'s export) with an edited tree is not migrated', () => {
      const sp5c = sp5cTrees().default as { root: { b: { x: Record<string, any> } } };
      sp5c.root.b.x['v'] = -10;
      const r2 = importPreset({ format: 'wi10-preset', schemaVersion: 2, name: 'SP5c', profile: 'default', params: { density: { defs: sp5c } } });
      expect(r2.ok && r2.value.params.caves.noodles).toEqual({ ...DEFAULTS.caves.noodles, thickness: 0.11, maxY: 64 });
      const r4 = importPreset({ format: 'wi10-preset', schemaVersion: 4, name: 'Today', profile: 'default', params: { density: { defs: editedSp6a('default') } } });
      expect(r4.ok && r4.value.params.caves.noodles).toEqual(DEFAULTS.caves.noodles);
    });

    test('a schema-3 preset on SP6a\'s default tree imports with today\'s tree, thickness 0.22, maxY 48 and the profile\'s threshold 1; a v2 SP5c one chains to today\'s', () => {
      const params = JSON.parse(JSON.stringify(DEFAULTS)) as Record<string, any>;
      params.density.defs = sp6aTrees().default;
      params.caves.noodles = { thickness: 0.11, ridgeMul: 1.5, regional: 0.1, minY: -60, maxY: 64 };
      const r = importPreset({ format: 'wi10-preset', schemaVersion: 3, name: 'SP6a', profile: 'default', params });
      expect(r.ok).toBe(true);
      if (!r.ok) return;
      expect(r.value.params.density.defs).toBe(DEFAULTS.density.defs);
      // SP6b ruling R10 (Task 19): the stored noodle minY −60 stays (no remap in 4 → 5); it generates the same world as
      // today's −55, which the rock floor shadows.
      expect(r.value.params.caves.noodles).toEqual({ ...DEFAULTS.caves.noodles, minY: -60 });
      const want = JSON.parse(JSON.stringify(DEFAULTS)) as Record<string, any>;
      want.caves.noodles.minY = -60;
      expect(canonicalJSON(r.value.params)).toBe(canonicalJSON(want));
      const v2 = JSON.parse(JSON.stringify(DEFAULTS)) as Record<string, any>;
      v2.density.defs = sp5cTrees().default;
      delete v2.caves;
      const r2 = importPreset({ format: 'wi10-preset', schemaVersion: 2, name: 'SP5c', profile: 'default', params: v2 });
      expect(r2.ok && canonicalJSON(r2.value.params)).toBe(canonicalJSON(DEFAULTS));
    });
  });

  describe('4 → 5 (SP6b D29, spec §14.4): GV8\'s built-in density and surface trees become today\'s', () => {
    const DENSITY: Record<Gv8DensityKind, JsonValue> = { default: DEFAULT_DENSITY_TREE, amplified: AMPLIFIED_DENSITY_TREE, floating_islands: FLOATING_DENSITY_TREE };
    const SURFACE: Record<Gv8SurfaceKind, JsonValue> = { default: DEFAULT_SURFACE_RULES, floating_islands: FLOATING_SURFACE_RULES };
    const DENSITY_KINDS = Object.keys(DENSITY) as Gv8DensityKind[];
    const SURFACE_KINDS = Object.keys(SURFACE) as Gv8SurfaceKind[];
    const v4 = (over: { defs?: unknown; rules?: unknown }): JsonObject =>
      ({
        climate: { scaleMul: 2 }, caves: { cheese: { offset: 0.45 } },
        density: { detailAmpLo: 0.8, ...(over.defs === undefined ? {} : { defs: over.defs }) },
        surface: { snowline: 150, ...(over.rules === undefined ? {} : { rules: over.rules }) },
      }) as unknown as JsonObject;
    const defsOf = (d: JsonObject): JsonValue | undefined => (d['density'] as JsonObject)['defs'];
    const rulesOf = (d: JsonObject): JsonValue | undefined => (d['surface'] as JsonObject)['rules'];
    /** Everything but the two trees (each set to null where present). */
    const rest = (d: JsonObject): string => canonicalJSON({
      ...d, density: { ...(d['density'] as JsonObject), ...(defsOf(d) === undefined ? {} : { defs: null }) }, surface: { ...(d['surface'] as JsonObject), ...(rulesOf(d) === undefined ? {} : { rules: null }) },
    });
    /** GV8's density tree of `kind` with one literal changed (as 2 → 3's and 3 → 4's tests): an edited tree. */
    const editedDensity = (kind: Gv8DensityKind): JsonValue => {
      const tree = gv8DensityTrees()[kind] as { root: { b: { x: Record<string, any> } } };
      if (kind === 'floating_islands') tree.root.b.x['x'].lo = 0.3;
      else tree.root.b.x['v'] = -10;
      return tree as unknown as JsonValue;
    };
    /** GV8's surface tree of `kind` with one literal changed (rule 1's bedrock gradient −59 → −60): an edited tree. */
    const editedSurface = (kind: Gv8SurfaceKind): JsonValue => {
      const tree = gv8SurfaceTrees()[kind] as { rules: [{ if: { falseAtAndAbove: number } }] };
      tree.rules[0].if.falseAtAndAbove = -60;
      return tree as unknown as JsonValue;
    };

    test.each(DENSITY_KINDS)('the GV8 %s density tree migrates to today\'s tree of its kind (the registered tree itself); every other leaf is kept', (kind) => {
      const doc = v4({ defs: gv8DensityTrees()[kind] });
      const r = MIGRATIONS[3]!(doc);
      expect(defsOf(r)).toBe(DENSITY[kind]);
      expect(rest(r)).toBe(rest(doc));
      const m = migrate(doc, 4);
      expect(m.ok && defsOf(m.value)).toBe(DENSITY[kind]);
    });

    test.each(SURFACE_KINDS)('the GV8 %s surface tree migrates to today\'s tree of its kind (the registered tree itself); every other leaf is kept', (kind) => {
      const doc = v4({ rules: gv8SurfaceTrees()[kind] });
      const r = MIGRATIONS[3]!(doc);
      expect(rulesOf(r)).toBe(SURFACE[kind]);
      expect(rest(r)).toBe(rest(doc));
      const m = migrate(doc, 4);
      expect(m.ok && rulesOf(m.value)).toBe(SURFACE[kind]);
    });

    test('both GV8 trees in one document migrate, each to its own kind; each is mapped apart (an edited other tree is kept)', () => {
      const both = MIGRATIONS[3]!(v4({ defs: gv8DensityTrees().amplified, rules: gv8SurfaceTrees().floating_islands }));
      expect([defsOf(both), rulesOf(both)]).toEqual([AMPLIFIED_DENSITY_TREE, FLOATING_SURFACE_RULES]);
      expect(defsOf(both)).toBe(AMPLIFIED_DENSITY_TREE);
      expect(rulesOf(both)).toBe(FLOATING_SURFACE_RULES);
      const rules = editedSurface('default');
      const a = MIGRATIONS[3]!(v4({ defs: gv8DensityTrees().default, rules }));
      expect(defsOf(a)).toBe(DEFAULT_DENSITY_TREE);
      expect(rulesOf(a)).toBe(rules);
      const defs = editedDensity('default');
      const b = MIGRATIONS[3]!(v4({ defs, rules: gv8SurfaceTrees().default }));
      expect(defsOf(b)).toBe(defs);
      expect(rulesOf(b)).toBe(DEFAULT_SURFACE_RULES);
    });

    test.each(DENSITY_KINDS)('the GV8 %s density tree with one literal changed is kept (the same object)', (kind) => {
      const doc = v4({ defs: editedDensity(kind) });
      expect(MIGRATIONS[3]!(doc)).toBe(doc);
    });

    test.each(SURFACE_KINDS)('the GV8 %s surface tree with one literal changed is kept (the same object)', (kind) => {
      const doc = v4({ rules: editedSurface(kind) });
      expect(MIGRATIONS[3]!(doc)).toBe(doc);
    });

    test('a document without the leaves is the same object, its missing leaves written nowhere; an SP6a or SP5c tree is kept; the input is never mutated', () => {
      const plain = v4({});
      expect(MIGRATIONS[3]!(plain)).toBe(plain);
      const empty = {} as JsonObject;
      expect(MIGRATIONS[3]!(empty)).toBe(empty);
      for (const old of [sp6aTrees().default, sp5cTrees().default]) {
        const d = v4({ defs: old });
        expect(MIGRATIONS[3]!(d)).toBe(d);
      }
      const doc = v4({ defs: gv8DensityTrees().default, rules: gv8SurfaceTrees().default });
      const before = canonicalJSON(doc);
      const out = MIGRATIONS[3]!(doc);
      expect(out).not.toBe(doc);
      expect(canonicalJSON(doc)).toBe(before);
      expect(Object.keys(out['caves'] as JsonObject)).toEqual(['cheese']);
      // Non-object values at density, surface or either tree are left for checkParams to refuse.
      for (const odd of [
        { density: 3 }, { density: { defs: 'x' } }, { density: { defs: null } }, { surface: 3 }, { surface: { rules: 'x' } }, { surface: { rules: null } }, { surface: { rules: [] } },
      ] as JsonObject[]) expect(MIGRATIONS[3]!(odd)).toBe(odd);
    });

    test('a schema-3 document runs 3 → 4 then 4 → 5 (Spec correction 9): SP6a\'s pre-R31 default tree ends as DEFAULT_DENSITY_TREE, its noodles 0.11 / 64 become 0.22 / 48', () => {
      const doc = { density: { defs: sp6aTrees().default }, caves: { noodles: { thickness: 0.11, maxY: 64 } } } as unknown as JsonObject;
      const m = migrate(doc, 3);
      if (!m.ok) throw new Error(JSON.stringify(m.issues));
      expect(defsOf(m.value)).toBe(DEFAULT_DENSITY_TREE);
      expect((m.value['caves'] as JsonObject)['noodles']).toEqual({ thickness: 0.22, maxY: 48 });
    });

    test.each(['default', 'amplified', 'floating_islands'] as const)('a schema-4 preset file of profile %s holding its GV8 trees imports with the live trees (toBe)', (profile) => {
      const rules = gv8SurfaceTrees()[profile === 'floating_islands' ? 'floating_islands' : 'default'];
      const r = importPreset({ format: 'wi10-preset', schemaVersion: 4, name: 'GV8', profile, params: { density: { defs: gv8DensityTrees()[profile] }, surface: { rules } } });
      expect(r.ok, r.ok ? '' : JSON.stringify(r.issues)).toBe(true);
      if (!r.ok) return;
      expect(r.value.params.density.defs).toBe(resolveProfile(profile).density.defs);
      expect(r.value.params.surface.rules).toBe(resolveProfile(profile).surface.rules);
    });
  });

  describe('5 → 6 (SP7a D34, spec §15.4): GV9\'s built-in surface trees become today\'s; density trees untouched', () => {
    const SURFACE: Record<Gv9SurfaceKind, JsonValue> = { default: DEFAULT_SURFACE_RULES, floating_islands: FLOATING_SURFACE_RULES };
    const SURFACE_KINDS = Object.keys(SURFACE) as Gv9SurfaceKind[];
    const v5 = (over: { defs?: unknown; rules?: unknown }): JsonObject =>
      ({
        climate: { scaleMul: 2 }, caves: { cheese: { offset: 0.45 } },
        density: { detailAmpLo: 0.8, ...(over.defs === undefined ? {} : { defs: over.defs }) },
        surface: { snowline: 150, ...(over.rules === undefined ? {} : { rules: over.rules }) },
      }) as unknown as JsonObject;
    const defsOf = (d: JsonObject): JsonValue | undefined => (d['density'] as JsonObject)['defs'];
    const rulesOf = (d: JsonObject): JsonValue | undefined => (d['surface'] as JsonObject)['rules'];
    /** Everything but the surface tree (set to null where present). */
    const rest = (d: JsonObject): string => canonicalJSON({ ...d, surface: { ...(d['surface'] as JsonObject), ...(rulesOf(d) === undefined ? {} : { rules: null }) } });
    /** GV9's surface tree of `kind` with one literal changed (rule 1's bedrock gradient −59 → −60): an edited tree. */
    const editedSurface = (kind: Gv9SurfaceKind): JsonValue => {
      const tree = gv9SurfaceTrees()[kind] as { rules: [{ if: { falseAtAndAbove: number } }] };
      tree.rules[0].if.falseAtAndAbove = -60;
      return tree as unknown as JsonValue;
    };
    /** A GV9 density tree as a saved world stores it: a fresh copy of the built-in tree of `kind` (unchanged by SP7a, D24). */
    const gv9Density = (kind: 'default' | 'amplified' | 'floating_islands'): JsonValue =>
      JSON.parse(canonicalJSON({ default: DEFAULT_DENSITY_TREE, amplified: AMPLIFIED_DENSITY_TREE, floating_islands: FLOATING_DENSITY_TREE }[kind])) as JsonValue;

    test.each(SURFACE_KINDS)('the GV9 %s surface tree migrates to today\'s tree of its kind (the registered tree itself); every other leaf is kept', (kind) => {
      const doc = v5({ rules: gv9SurfaceTrees()[kind] });
      const r = MIGRATIONS[4]!(doc);
      expect(rulesOf(r)).toBe(SURFACE[kind]);
      expect(rest(r)).toBe(rest(doc));
      const m = migrate(doc, 5);
      expect(m.ok && rulesOf(m.value)).toBe(SURFACE[kind]);
    });

    test.each(SURFACE_KINDS)('the GV9 %s surface tree with one literal changed is kept (the same object)', (kind) => {
      const doc = v5({ rules: editedSurface(kind) });
      expect(MIGRATIONS[4]!(doc)).toBe(doc);
    });

    test.each(['default', 'amplified', 'floating_islands'] as const)('a GV9 %s density tree passes unchanged (D24): the input\'s own object, beside a migrated surface tree', (kind) => {
      const defs = gv9Density(kind);
      const alone = v5({ defs });
      expect(MIGRATIONS[4]!(alone)).toBe(alone);
      const both = MIGRATIONS[4]!(v5({ defs, rules: gv9SurfaceTrees().default }));
      expect(defsOf(both)).toBe(defs);
      expect(rulesOf(both)).toBe(DEFAULT_SURFACE_RULES);
    });

    test('a document without the leaves is the same object, the missing aquifer and springs leaves written nowhere; a GV8 tree is kept; the input is never mutated', () => {
      const plain = v5({});
      expect(MIGRATIONS[4]!(plain)).toBe(plain);
      const empty = {} as JsonObject;
      expect(MIGRATIONS[4]!(empty)).toBe(empty);
      const gv8 = v5({ rules: gv8SurfaceTrees().default });
      expect(MIGRATIONS[4]!(gv8)).toBe(gv8);
      const doc = v5({ defs: gv9Density('default'), rules: gv9SurfaceTrees().default });
      const before = canonicalJSON(doc);
      const out = MIGRATIONS[4]!(doc);
      expect(out).not.toBe(doc);
      expect(canonicalJSON(doc)).toBe(before);
      expect(Object.keys(out).sort()).toEqual(['caves', 'climate', 'density', 'surface']);
      expect(Object.keys(out['caves'] as JsonObject)).toEqual(['cheese']);
      // Non-object values at surface or its tree are left for checkParams to refuse.
      for (const odd of [{ surface: 3 }, { surface: { rules: 'x' } }, { surface: { rules: null } }, { surface: { rules: [] } }] as JsonObject[]) expect(MIGRATIONS[4]!(odd)).toBe(odd);
    });

    test('a schema-4 document runs 4 → 5 then 5 → 6: the GV8 default surface tree ends as DEFAULT_SURFACE_RULES (4 → 5 maps it by reference to the live tree, which 5 → 6 keeps)', () => {
      const doc = v5({ rules: gv8SurfaceTrees().default });
      const m = migrate(doc, 4);
      if (!m.ok) throw new Error(JSON.stringify(m.issues));
      expect(rulesOf(m.value)).toBe(DEFAULT_SURFACE_RULES);
      const f = migrate(v5({ rules: gv8SurfaceTrees().floating_islands }), 4);
      expect(f.ok && rulesOf(f.value)).toBe(FLOATING_SURFACE_RULES);
    });

    test.each(['default', 'amplified', 'floating_islands'] as const)('a schema-5 preset file of profile %s holding its GV9 surface tree imports with the live tree (toBe)', (profile) => {
      const rules = gv9SurfaceTrees()[profile === 'floating_islands' ? 'floating_islands' : 'default'];
      const r = importPreset({ format: 'wi10-preset', schemaVersion: 5, name: 'GV9', profile, params: { surface: { rules } } });
      expect(r.ok, r.ok ? '' : JSON.stringify(r.issues)).toBe(true);
      if (!r.ok) return;
      expect(r.value.params.surface.rules).toBe(resolveProfile(profile).surface.rules);
    });
  });

  test('an injected v1 → v2 rename', () => {
    const toV2 = (d: JsonObject) => renamePath(d, 'climate.zoom', 'climate.scaleMul');
    const r = migrate({ climate: { zoom: 3, C: { octaves: 5 } } }, 1, [toV2]);
    expect(r.ok && r.value).toEqual({ climate: { scaleMul: 3, C: { octaves: 5 } } });
    expect(migrate({ climate: {} }, 1, [toV2])).toEqual({ ok: true, value: { climate: {} } });
    expect(migrate({}, 3, [toV2]).ok).toBe(false);
    expect(migrate({}, 10).ok).toBe(false);
    expect(migrate({}, 0).ok).toBe(false);
    const boom = migrate({}, 1, [() => { throw new Error('boom'); }]);
    expect(!boom.ok && boom.issues[0]!.code).toBe('MIGRATION_FAILED');
  });
  test('helpers are pure and touch only present keys', () => {
    const doc: JsonObject = { a: { b: 1, c: 2 } };
    expect(deletePath(doc, 'a.b')).toEqual({ a: { c: 2 } });
    expect(deletePath(doc, 'a.zz')).toEqual(doc);
    expect(mapPath(doc, 'a.c', (v) => (v as number) * 10)).toEqual({ a: { b: 1, c: 20 } });
    expect(mapPath(doc, 'x.y', () => 5)).toEqual(doc);
    expect(renamePath(doc, 'a.b', 'd.e')).toEqual({ a: { c: 2 }, d: { e: 1 } });
    expect(doc).toEqual({ a: { b: 1, c: 2 } });
  });
  test('fillPath writes only a missing leaf (creating its missing parents) and never replaces a present non-object parent', () => {
    const doc: JsonObject = { a: { b: 1 }, n: 7 };
    expect(fillPath(doc, 'a.b', 5)).toBe(doc);
    expect(fillPath(doc, 'a.c', 5)).toEqual({ a: { b: 1, c: 5 }, n: 7 });
    expect(fillPath(doc, 'x.y.z', 5)).toEqual({ a: { b: 1 }, n: 7, x: { y: { z: 5 } } });
    expect(fillPath(doc, 'n.m', 5)).toBe(doc);
    expect(fillPath(doc, 'a.b.c', 5)).toBe(doc);
    expect(doc).toEqual({ a: { b: 1 }, n: 7 });
  });
});

describe('presets', () => {
  const good = () => ({ format: 'wi10-preset', schemaVersion: 1, name: 'My world', profile: 'default', params: { climate: { scaleMul: 2 } } }) as Record<string, unknown>;
  const codes = (doc: unknown) => {
    const r = importPreset(doc);
    return r.ok ? [] : r.issues.map((i) => `${i.code} @ ${i.path}`);
  };
  test('export writes a patch over the profile; import restores the draft', () => {
    const next = testRng(171);
    for (const profile of PROFILE_IDS) {
      for (let i = 0; i < 17; i++) {
        const draft = i === 0 ? resolveProfile(profile) : randomParams(SCHEMA, next);
        const doc = JSON.parse(JSON.stringify(exportPreset(' Name ', profile, draft))) as unknown;
        const r = importPreset(doc);
        expect(r.ok).toBe(true);
        if (r.ok) {
          expect(canonicalJSON(r.value.params)).toBe(canonicalJSON(draft));
          expect(r.value.name).toBe('Name');
          expect(r.value.profile).toBe(profile);
        }
      }
    }
    expect(exportPreset('x', 'large_biomes', resolveProfile('large_biomes')).params).toEqual({});
  });
  test.each<[string, (d: Record<string, unknown>) => void, string[]]>([
    ['valid', () => {}, []],
    ['unknown envelope key (all reported first)', (d) => { d.extra = 1; d.more = 2; }, ['UNKNOWN_KEY @ extra', 'UNKNOWN_KEY @ more']],
    ['bad format stops the envelope checks', (d) => { d.format = 'other'; d.name = ''; }, ['BAD_FORMAT @ format']],
    ['empty name', (d) => { d.name = '   '; }, ['BAD_NAME @ name']],
    ['long name', (d) => { d.name = 'x'.repeat(65); }, ['BAD_NAME @ name']],
    ['reserved name', (d) => { d.name = 'large_biomes'; }, ['RESERVED_NAME @ name']],
    ['unknown profile', (d) => { d.profile = 'nope'; }, ['UNKNOWN_PROFILE @ profile']],
    ['bad schema version', (d) => { d.schemaVersion = 1.5; }, ['BAD_SCHEMA_VERSION @ schemaVersion']],
    ['newer schema version', (d) => { d.schemaVersion = 10; }, ['NEWER_SCHEMA_VERSION @ schemaVersion']],
    ['params not an object', (d) => { d.params = []; }, ['NOT_OBJECT @ params']],
    ['typo in params', (d) => { d.params = { climate: { scaleMull: 4 } }; }, ['UNKNOWN_KEY @ params.climate.scaleMull']],
    ['invalid value', (d) => { d.params = { climate: { scaleMul: 99 } }; }, ['OUT_OF_RANGE @ params.climate.scaleMul']],
    ['unknown key and an invalid value together', (d) => { d.extra = 1; d.params = { climate: { scaleMul: 99 } }; }, ['UNKNOWN_KEY @ extra', 'OUT_OF_RANGE @ params.climate.scaleMul']],
  ])('%s', (_name, mutate, expected) => {
    const d = good();
    mutate(d);
    expect(codes(d)).toEqual(expected);
  });
  test('not an object', () => {
    expect(codes(5)).toEqual(['NOT_OBJECT @ ']);
  });
  test('an old document imports through injected migrations', () => {
    const toV2 = (d: JsonObject) => renamePath(d, 'climate.zoom', 'climate.scaleMul');
    const r = importPreset({ ...good(), params: { climate: { zoom: 3 } } }, [toV2]);
    expect(r.ok && r.value.params.climate.scaleMul).toBe(3);
  });
});
