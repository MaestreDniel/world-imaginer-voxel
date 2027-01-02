/**
 * The scattered columns' region worker (SP3c spec §5.1-§5.2), bundled by
 * `buildNodeTaskWorker(dir, {entry: 'test/harness/surfaceScatterWorker.ts'})` and driven by `surfaceAnalysis.ts` with 4
 * of them (`test/metrics/terrain.metric.ts`, `presets.metric.ts`). It generates each column up to the T stage in its own
 * small ArrayBuffer store (`fillColumnT`, never stopped, epoch 0), analyses it in place (`createSurfaceColumnAnalyser`)
 * and frees it, so only the counts leave the worker. Never part of `src/workers/protocol.ts`.
 *
 * Messages: `{type: 'attach', seedText, params, terrain?}` once (`createGenContext`, a new store and analyser), answered
 * `{type: 'ready'}`; then `{type: 'column', cx, cz}`, answered `{type: 'done', cx, cz, ms}`; `{type: 'take'}` answers
 * `{type: 'acc', acc}` with the counts since the last take (a structured clone of a `SurfaceAcc`) and starts a new
 * one. Anything that throws is answered `{type: 'error', message}`.
 *
 * With `terrain: true` (SP7d Task 27d, rulings R47: one generation for both metrics) each column also goes through
 * T1-T5's and B3's `analyseColumn`, before the surface analyser and on the same voxels, its callbacks built as
 * `regionWorker.ts`' 'scatter' message builds them, and the surface analyser reads the ColumnSample that the first one
 * rebuilt (the stage's own stays the stage's; SP8b1 spec §8); `take` also answers `scattered`, the `Scattered` since the last
 * take (`seconds` 0).
 */
import type { Params } from '../../src/core/params/schema';
import { seedFromInput } from '../../src/core/seed';
import { cavePickerOf, newCaveColumnPass } from '../../src/gen/biomes/cavePicker';
import { surfaceEst3 } from '../../src/gen/column/surfaceEstimate';
import { createGenContext, type GenContext } from '../../src/gen/context';
import { createDensityContext, type DensityContext } from '../../src/gen/density/context';
import { fillColumnT } from '../../src/metrics/region';
import type { ColumnView } from '../../src/world/store/api';
import { createStore, type VoxelStore } from '../../src/world/store/store';
import { createSurfaceColumnAnalyser, newSurfaceAcc, type SurfaceAcc, type SurfaceColumnAnalyser } from './surfaceScatter';
import { analyseColumn, caveDepthOf, newScatterScratch, newScattered, preCaveTop, type Scattered } from './terrainAnalysis';

export interface SurfaceScatterAttachMsg {
  readonly type: 'attach';
  readonly seedText: string;
  readonly params: Params;
  /** Also analyse each column for T1-T5 and B3 (default false). */
  readonly terrain?: boolean;
}

export interface SurfaceScatterColumnMsg {
  readonly type: 'column';
  readonly cx: number;
  readonly cz: number;
}

export interface SurfaceScatterTakeMsg {
  readonly type: 'take';
}

export type SurfaceScatterMsg = SurfaceScatterAttachMsg | SurfaceScatterColumnMsg | SurfaceScatterTakeMsg;

export type SurfaceScatterReply =
  | { type: 'ready' }
  | { type: 'done'; cx: number; cz: number; ms: number }
  /** `scattered` only from a worker attached with `terrain: true`. */
  | { type: 'acc'; acc: SurfaceAcc; scattered?: Scattered }
  | { type: 'error'; message: string };

interface Reply {
  msg: SurfaceScatterReply;
  transfer: Transferable[];
}

const NEVER = (): boolean => false;

type TerrainColumnAnalyser = (s: Scattered, view: ColumnView, cx: number, cz: number) => void;

/** `analyseColumn` on `ctx`, with `regionWorker.ts`' callbacks over `density`, a DensityContext of the analysers' own. */
function createTerrainColumnAnalyser(ctx: GenContext, density: DensityContext): TerrainColumnAnalyser {
  const scratch = newScatterScratch();
  const est = (x: number, z: number): number => surfaceEst3(density, x, z);
  const pre = (x: number, z: number, top: number): number => preCaveTop(density, x, z, top);
  const picker = cavePickerOf(ctx);
  const pass = newCaveColumnPass();
  return (s, view, cx, cz) => analyseColumn(s, view, cx, cz, est, scratch, pre, caveDepthOf(picker, density.columns.get(cx, cz), pass));
}

export function createTaskHandler(): { handle(raw: unknown): Reply } {
  let store: VoxelStore | null = null;
  let state: { analyse: SurfaceColumnAnalyser; terrain: TerrainColumnAnalyser | null; ctx: GenContext } | null = null;
  let acc = newSurfaceAcc();
  let scattered = newScattered();
  const reply = (msg: SurfaceScatterReply): Reply => ({ msg, transfer: [] });
  return {
    handle(raw) {
      try {
        const m = raw as { type?: unknown };
        if (m.type === 'attach') {
          const a = raw as SurfaceScatterAttachMsg;
          const ctx = createGenContext(seedFromInput(a.seedText), a.params);
          store = createStore({ shared: false, maxBlockBytes: 8 << 20, maxByteBytes: 8 << 20 });
          if (a.terrain === true) {
            const density = createDensityContext(ctx);
            const analyse = createSurfaceColumnAnalyser(a.seedText, ctx, (cx, cz) => density.columns.get(cx, cz));
            state = { ctx, analyse, terrain: createTerrainColumnAnalyser(ctx, density) };
          } else state = { ctx, analyse: createSurfaceColumnAnalyser(a.seedText, ctx), terrain: null };
          acc = newSurfaceAcc();
          scattered = newScattered();
          return reply({ type: 'ready' });
        }
        if (m.type === 'column') {
          if (store === null || state === null) throw new Error("surface scatter worker: 'column' before 'attach'");
          const { cx, cz } = raw as SurfaceScatterColumnMsg;
          const t0 = performance.now();
          if (!fillColumnT(store, state.ctx, cx, cz, NEVER)) throw new Error(`surface scatter worker: column (${cx}, ${cz}) not filled`);
          try {
            const view = store.proto(cx, cz);
            if (view === null) throw new Error(`surface scatter worker: column (${cx}, ${cz}) has no proto set`);
            state.terrain?.(scattered, view, cx, cz);
            state.analyse(view, cx, cz, acc);
          } finally {
            store.freeColumn(cx, cz);
          }
          return reply({ type: 'done', cx, cz, ms: performance.now() - t0 });
        }
        if (m.type === 'take') {
          const out = acc;
          acc = newSurfaceAcc();
          if (state === null || state.terrain === null) return reply({ type: 'acc', acc: out });
          const terrain = scattered;
          scattered = newScattered();
          return reply({ type: 'acc', acc: out, scattered: terrain });
        }
        throw new Error(`surface scatter worker: unknown message '${String(m.type)}'`);
      } catch (e) {
        return reply({ type: 'error', message: e instanceof Error ? `${e.name}: ${e.message}\n${e.stack ?? ''}` : String(e) });
      }
    },
  };
}
