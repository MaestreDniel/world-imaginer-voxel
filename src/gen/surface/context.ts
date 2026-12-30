/**
 * SurfaceContext (SP3c spec §3.6): what the surface rules of one GenContext need, built once per context.
 * - `density`: its own DensityContext (the T stage's memo becomes this one's in the surface-pass task);
 * - `noises`: the GenContext's schema noises `surface.noises.<id>` as a SurfaceNoiseSource keyed by schema path (the
 *   names a `noiseThreshold` uses), each a dims-2 NormalNoise with remap and clampSigma from its leaf;
 * - `settings`: the scan settings (`surfaceScanSettings(seed, params.surface, noises, params.islands.enabled)`: the
 *   depth noise, the depth hash seed, depthMul, lapse, lapseBase, SD_MAX, and the sky-open run under islands);
 * - `bands`: the badlands band table of the world seed (§3.3, bands.ts), built once and shared by both evaluators;
 * - `rules`, `compiled` and `reference`: one frozen tree (by default `resolveRules(params.surface.rules, params)`,
 *   the `surface.rules` leaf resolved for the context's params, SP3d spec §1.6, §2.2; an explicit tree is deep-frozen
 *   in place by `freezeRules`, identity kept), compiled for those settings, and its reference evaluator (validated once
 *   each; a RuleValidationError otherwise);
 * - `probeColumn`: the one-column cache of the last column `surfaceProbe` rebuilt (probe.ts).
 * `surfaceContextOf(ctx)` memoises the default
 * SurfaceContext per GenContext (a WeakMap); `createSurfaceContext(ctx)` builds one apart (DT2 uses it, so a
 * shared-state bug cannot hide). Follows the gen determinism rules.
 */
import type { NormalNoise } from '../../core/noise/normal';
import { SCHEMA, type SurfaceParams } from '../../core/params/schema';
import { newCaveColumnPass, type CaveColumnPass } from '../biomes/cavePicker';
import { noiseFor, type GenContext } from '../context';
import { createDensityContext, type DensityContext } from '../density/context';
import type { FeatureColumn } from '../features/column';
import { bandlandsTable } from './bands';
import { compileSurfaceRules, type CompiledSurfaceRules } from './compile';
import { createSurfaceReference, type SurfaceReference } from './reference';
import type { Rule, SurfaceNoise, SurfaceNoiseSource } from './rules';
import { newSurfaceScan, surfaceScanSettings, type SurfaceScan, type SurfaceScanSettings } from './scan';
import { freezeRules, resolveRules } from './source';

const SCHEMA_ = SCHEMA;
const NOISE_FOR = noiseFor;
const CREATE_DC = createDensityContext;
const COMPILE = compileSurfaceRules;
const REFERENCE = createSurfaceReference;
const RESOLVE = resolveRules;
const FREEZE = freezeRules;
const SETTINGS = surfaceScanSettings;
const NEW_SCAN = newSurfaceScan;
const BAND_TABLE = bandlandsTable;
const NEW_PASS = newCaveColumnPass;

/** The schema path prefix of the surface noises. */
const PREFIX = 'surface.noises.';

/**
 * The probe's copy of its column with T's feature steps run on it (SP8b1 spec §4.10); `marks` says which step wrote a
 * voxel (0 none, a row of `ORE_ROW_NAMES` + 1, or `MARK_LAVA_LAKE`). `valid` while it is the probe column's.
 */
export interface SurfaceProbeFeatures {
  column: FeatureColumn;
  readonly marks: Uint8Array;
  valid: boolean;
}

/**
 * One rebuilt column of the probe (§3.6): its solidity and water (98,304 entries each, index `256·(y + 64) + p`, the
 * T stage's density fill and aquifer step, barriers included, SP7a §1.7), that step's fluid bytes (same index) and highest
 * fluid y per position, the fill's per-cell record (768 entries, `fillDensityColumn`'s `cells`), its
 * cave bytes (98,304 entries, the carve's and the tag's kinds with the cave biome in bits 4-7, SP6b spec §2.3) and its
 * cave picker's pass, its 256-entry surface biome buffer and its scan; `cx`, `cz` name it while `valid` is true. All of
 * it is the column before T's feature steps; `features` is the column after them, null until a probe first needs it.
 */
export interface SurfaceProbeColumn {
  cx: number;
  cz: number;
  valid: boolean;
  readonly solid: Uint8Array;
  readonly water: Uint8Array;
  readonly fluid: Uint8Array;
  readonly topFluid: Int32Array;
  readonly cells: Uint8Array;
  readonly tags: Uint8Array;
  readonly pass: CaveColumnPass;
  readonly biomes: Uint8Array;
  readonly scan: SurfaceScan;
  features: SurfaceProbeFeatures | null;
}

export interface SurfaceContext {
  readonly ctx: GenContext;
  readonly params: SurfaceParams;
  readonly density: DensityContext;
  readonly noises: SurfaceNoiseSource;
  readonly settings: SurfaceScanSettings;
  /** The badlands band table (192 state ids, §3.3) of the context's seed. */
  readonly bands: Uint16Array;
  /** The validated rule tree: deep-frozen, the same object as `compiled.rules` and `reference.rules`. */
  readonly rules: Rule;
  readonly compiled: CompiledSurfaceRules;
  readonly reference: SurfaceReference;
  readonly probeColumn: SurfaceProbeColumn;
}

/** Wraps a NormalNoise as a SurfaceNoise of `dims` (z2 in [−clampSigma, clampSigma], unscaled coordinates). */
export function surfaceNoiseOf(n: NormalNoise, dims: 2 | 3): SurfaceNoise {
  return { dims, remap: n.def.remap, clampSigma: n.clamp, z2: (x, z) => n.z2(x, z) };
}

/**
 * The GenContext's surface noises: schema path `surface.noises.<id>` → its prepared NormalNoise with the leaf's dims
 * (validateRules and the scan refuse a 3D one); any other name gives undefined.
 */
export function surfaceNoiseSource(ctx: GenContext): SurfaceNoiseSource {
  const m = new Map<string, SurfaceNoise>();
  for (const { path, leaf } of SCHEMA_.leaves) {
    if (leaf.kind !== 'noise' || !path.startsWith(PREFIX)) continue;
    m.set(path, surfaceNoiseOf(NOISE_FOR(ctx, path), leaf.dims ?? 2));
  }
  return (name) => m.get(name);
}

/**
 * A SurfaceContext for `ctx` over `rules`, with its own DensityContext. Without `rules` the tree is the `surface.rules`
 * leaf of `ctx.params` resolved for them (`resolveRules`, a fresh frozen tree); an explicit `rules` is deep-frozen in place
 * (`freezeRules`, identity kept: mutating it afterwards throws). Throws a RuleValidationError when the tree is not
 * valid (for the leaf: tier 2 with its source paths; for an explicit tree: `validateRules` over the schema's
 * surface noises).
 */
export function createSurfaceContext(ctx: GenContext, rules?: unknown): SurfaceContext {
  const tree = rules === undefined ? RESOLVE(ctx.params.surface.rules, ctx.params) : FREEZE(rules);
  const params = ctx.params.surface;
  const noises = surfaceNoiseSource(ctx);
  const settings = SETTINGS(ctx.seed, params, noises, ctx.params.islands.enabled);
  const bands = BAND_TABLE(ctx.seed);
  const compiled = COMPILE(ctx.seed, tree, noises, settings, bands);
  const reference = REFERENCE(ctx.seed, tree, noises, bands);
  return {
    ctx, params, density: CREATE_DC(ctx), noises, settings, bands, rules: compiled.rules, compiled, reference,
    probeColumn: {
      cx: 0, cz: 0, valid: false,
      solid: new Uint8Array(98304), water: new Uint8Array(98304), fluid: new Uint8Array(98304), topFluid: new Int32Array(256),
      cells: new Uint8Array(768), tags: new Uint8Array(98304), pass: NEW_PASS(), biomes: new Uint8Array(256), scan: NEW_SCAN(),
      features: null,
    },
  };
}

const SCS = new WeakMap<GenContext, SurfaceContext>();

/** The SurfaceContext of `ctx` over the default tree, built on first use and memoised per GenContext. */
export function surfaceContextOf(ctx: GenContext): SurfaceContext {
  let sc = SCS.get(ctx);
  if (sc === undefined) {
    sc = createSurfaceContext(ctx);
    SCS.set(ctx, sc);
  }
  return sc;
}
