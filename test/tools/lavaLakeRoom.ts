/**
 * How often a lava lake finds room (SP8b1 spec §4.7; not in CI; about a minute): `node test/tools/lavaLakeRoom.ts
 * [--chunks 600] [--threads 6]`. `LAVA_LAKE_CHANCE` is the chance of the draw, which does not know the terrain, so the lakes that lie in
 * the world are chance × room, room = lakes laid ÷ chunks run.
 * - The sample, for seeds 42, 1 and 7 and each of the five biomes: chunks drawn over the whole world window, those kept
 *   whose draw is under the biome's chance and whose eight outline centres all lie in the biome, until `--chunks` are
 *   kept; T runs on each with lava lakes on.
 * - It prints each biome's room, the lakes per km² of the table as it is, and the chance that gives 19.8 of them, as 1/N.
 *   It ends with an error where that chance is over 1/8 or the room under 3 %.
 * - It prints the first four lakes of each seed and biome: seed 42's first three are the sites of the tests in T, and
 *   the four of each seed in the first four biomes the columns of the bench row `light.column.lake`. Then the first three
 *   whose ground is an island of the profile `floating_islands`, seed 42, from at most 20,000 chunks run. A site holds
 *   while its draw is under the chance: run the tool again when a chance goes down.
 * Plain Node cannot import `src/` (extensionless imports), so the main thread bundles this file with Vite and runs the
 * bundle in worker threads, which take the branch at the end.
 */
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { isMainThread, parentPort, Worker } from 'node:worker_threads';
import type { LAVA_LAKE_CHANCE } from '../../src/core/params/featureTables';

type LakeBiome = keyof typeof LAVA_LAKE_CHANCE;
type Site = readonly [cx: number, cz: number];
interface RoomJob { readonly kind: 'room'; readonly seed: string; readonly biome: LakeBiome; readonly chunks: number }
/** Candidates k ≡ `slice` (mod `slices`) of the island chunks. */
interface IslandJob { readonly kind: 'islands'; readonly slice: number; readonly slices: number; readonly run: number }
type Job = RoomJob | IslandJob;
interface RoomReply { readonly drawn: number; readonly laid: number; readonly chance: number; readonly sites: readonly Site[] }
/** Each site with its place in the candidates' order, its level and the fewest solid voxels under its lava. */
interface IslandReply { readonly run: number; readonly laid: number; readonly sites: readonly (readonly [k: number, cx: number, cz: number, level: number, floor: number])[] }

const SEEDS = ['42', '1', '7'] as const;
const BIOMES: readonly LakeBiome[] = ['desert', 'savanna', 'badlands', 'windswept_hills', 'stony_peaks'];
/** 19.8 lakes a km², at 256 m² a chunk. */
const LAKES_PER_KM2 = 19.8;
const CHUNKS_PER_KM2 = 1e6 / 256;
const CHANCE_MAX = 1 / 8;
const ROOM_MIN = 0.03;
const ISLAND_RUNS_MAX = 20_000;
const SITES = 4;

async function main(): Promise<void> {
  const { values } = parseArgs({ options: { chunks: { type: 'string', default: '600' }, threads: { type: 'string', default: '6' } } });
  const chunks = Number(values.chunks), threads = Number(values.threads);
  if (!Number.isInteger(chunks) || chunks < 1 || !Number.isInteger(threads) || threads < 1) throw new RangeError('--chunks and --threads: integers ≥ 1');
  const root = fileURLToPath(new URL('../../', import.meta.url));
  const { build } = await import('vite');
  await build({
    configFile: false, root, logLevel: 'silent',
    build: {
      ssr: 'test/tools/lavaLakeRoom.ts', outDir: `${root}test/.cache/lavaLakeRoom`, emptyOutDir: true, minify: false, copyPublicDir: false,
      rollupOptions: { output: { format: 'es', entryFileNames: 'worker.mjs' } },
    },
  });
  // The rarest biomes first, so no long job is left to run alone.
  const jobs: Job[] = [...BIOMES].reverse().flatMap((biome) => SEEDS.map((seed): Job => ({ kind: 'room', seed, biome, chunks })));
  for (let slice = 0; slice < threads; slice++) jobs.push({ kind: 'islands', slice, slices: threads, run: Math.floor(ISLAND_RUNS_MAX / threads) });
  const replies = new Map<Job, unknown>();
  let next = 0;
  await Promise.all(Array.from({ length: threads }, () => new Promise<void>((resolve, reject) => {
    const w = new Worker(`${root}test/.cache/lavaLakeRoom/worker.mjs`);
    let job: Job | undefined;
    const give = (): void => {
      job = jobs[next++];
      if (job === undefined) void w.terminate().then(() => resolve());
      else w.postMessage(job);
    };
    w.on('error', reject);
    w.on('message', (r) => { replies.set(job!, r); give(); });
    give();
  })));

  let bad = 0;
  for (const biome of BIOMES) {
    const of = SEEDS.map((seed) => replies.get(jobs.find((j) => j.kind === 'room' && j.seed === seed && j.biome === biome)!) as RoomReply);
    const laid = of.reduce((n, r) => n + r.laid, 0), room = laid / (chunks * SEEDS.length);
    const now = of[0]!.chance, chance = LAKES_PER_KM2 / CHUNKS_PER_KM2 / room;
    if (chance > CHANCE_MAX || !(room >= ROOM_MIN)) bad++;
    console.log(
      `${biome.padEnd(16)} ${laid} lakes in ${chunks * SEEDS.length} chunks (by seed ${of.map((r) => r.laid).join(', ')}): room ${(100 * room).toFixed(1)} %; `
      + `at 1/${(1 / now).toFixed(1)} ${(now * room * CHUNKS_PER_KM2).toFixed(1)} lakes a km²; for ${LAKES_PER_KM2}: 1/${Math.round(1 / chance)}; drawn ${of.map((r) => r.drawn).join(', ')}`,
    );
    SEEDS.forEach((seed, k) => console.log(`  seed ${seed}: ${JSON.stringify(of[k]!.sites)}`));
  }
  const islands = jobs.filter((j) => j.kind === 'islands').map((j) => replies.get(j) as IslandReply);
  const sum = (f: (r: IslandReply) => number): number => islands.reduce((n, r) => n + f(r), 0);
  console.log(`floating_islands, seed 42: ${sum((r) => r.run)} chunks run, ${sum((r) => r.laid)} lakes; on an island, [cx, cz, level, floor]:`);
  console.log(`  ${JSON.stringify(islands.flatMap((r) => r.sites).sort((a, b) => a[0] - b[0]).slice(0, 3).map((s) => s.slice(1)))}`);
  if (bad > 0) throw new Error(`${bad} biome(s) with a chance over 1/8 or a room under 3 %`);
}

/** A worker's jobs. `src/` is imported here, where only the bundle runs. */
async function work(): Promise<void> {
  const [{ ISLAND_RUN_MIN_BOTTOM }, { LAVA_LAKE_CHANCE: CHANCES }, { Xoshiro128 }, { seedFromInput }, { resolveProfile }, { DEFAULTS }, registry, { zoomQuart }, columnPoint, columnStage, { createGenContext }, lakes, scan, { fillColumnT }, { LAVA_SOURCE }, { AIR }, { createStore }] = await Promise.all([
    import('../../src/core/constants'), import('../../src/core/params/featureTables'), import('../../src/core/rng'), import('../../src/core/seed'),
    import('../../src/core/params/profiles'), import('../../src/core/params/defaults'), import('../../src/gen/biomes/registry'), import('../../src/gen/biomes/zoom'),
    import('../../src/gen/column/columnPoint'), import('../../src/gen/column/columnStage'), import('../../src/gen/context'), import('../../src/gen/fluids/lavaLakes'),
    import('../../src/gen/surface/scan'), import('../../src/metrics/region'), import('../../src/world/blocks/fluid'), import('../../src/world/blocks/index'),
    import('../../src/world/store/store'),
  ]);
  const MiB = 1 << 20;
  const store = createStore({ shared: false, maxBlockBytes: 4 * MiB, maxByteBytes: 4 * MiB });
  const never = (): boolean => false;
  const sample = columnStage.newColumnSample();
  const biomes = new Uint8Array(256), centres = new Float64Array(16);
  const quart: [number, number] = [0, 0];

  /** The next chunk of a sample: anywhere in the world window but its outermost chunks. */
  const chunkAt = (rng: InstanceType<typeof Xoshiro128>): Site => [Math.floor(60_000 * rng.nextFloat()) - 30_000, Math.floor(60_000 * rng.nextFloat()) - 30_000];
  /** The surface biome at a world position, as `readBiome` has it, from its one lattice point. */
  const biomeAt = (ctx: ReturnType<typeof createGenContext>, x: number, z: number): number => {
    zoomQuart(ctx, x, z, quart);
    return columnPoint.columnPoint(ctx, 4 * quart[0], 4 * quart[1]).biome;
  };
  const centre = (cx: number, cz: number, k: number): Site => [16 * cx + Math.floor(centres[2 * k]!), 16 * cz + Math.floor(centres[2 * k + 1]!)];
  /** Whether the eight centres all lie in `biome`; the first one is asked alone, which spares most chunks the sample. */
  const allIn = (ctx: ReturnType<typeof createGenContext>, cx: number, cz: number, biome: number): boolean => {
    lakes.lavaLakeCentres(ctx.seed, cx, cz, centres);
    if (biomeAt(ctx, ...centre(cx, cz, 0)) !== biome) return false;
    scan.fillSurfaceBiomes(columnStage.buildColumnSample(ctx, cx, cz, sample), ctx, biomes);
    for (let k = 0; k < 8; k++) if (biomes[Math.floor(centres[2 * k + 1]!) * 16 + Math.floor(centres[2 * k]!)] !== biome) return false;
    return true;
  };
  /**
   * The lake T laid in (cx, cz), as its level and the fewest solid voxels under its lava with the lowest y of those, or
   * null: the lava at the top of its position with cave byte 0. A spring's lies under the ground, the aquifer's is tagged.
   */
  const lakeIn = (ctx: ReturnType<typeof createGenContext>, cx: number, cz: number): { level: number; floor: number; bottom: number } | null => {
    fillColumnT(store, ctx, cx, cz, never);
    const v = store.proto(cx, cz)!, ws = v.aux()!.worldSurfaceWG;
    let out: { level: number; floor: number; bottom: number } | null = null;
    for (let p = 0; p < 256; p++) {
      const x = p & 15, z = p >> 4, level = ws[p]! - 1;
      if (v.fluid(x, level, z) !== LAVA_SOURCE || v.cave(x, level, z) !== 0) continue;
      let bed = level;
      while (v.fluid(x, bed, z) === LAVA_SOURCE) bed--;
      let y = bed;
      while (y >= -64 && v.block(x, y, z) !== AIR) y--;
      if (out === null || bed - y < out.floor) out = { level, floor: bed - y, bottom: y + 1 };
    }
    store.freeColumn(cx, cz);
    return out;
  };

  const room = (job: RoomJob): RoomReply => {
    const ctx = createGenContext(seedFromInput(job.seed), DEFAULTS, { lavaLakes: true });
    const id = registry.biomeId(job.biome), chance = CHANCES[job.biome];
    const rng = new Xoshiro128(1 + id);
    const sites: Site[] = [];
    let drawn = 0, laid = 0;
    for (let run = 0; run < job.chunks; drawn++) {
      const [cx, cz] = chunkAt(rng);
      if (lakes.lavaLakeDraw(ctx.seed, cx, cz) >= chance || !allIn(ctx, cx, cz, id)) continue;
      run++;
      if (lakeIn(ctx, cx, cz) === null) continue;
      laid++;
      if (sites.length < SITES) sites.push([cx, cz]);
    }
    return { drawn, laid, chance, sites };
  };

  const islands = (job: IslandJob): IslandReply => {
    const ctx = createGenContext(seedFromInput('42'), resolveProfile('floating_islands'), { lavaLakes: true });
    const chances = new Map(BIOMES.map((b) => [registry.biomeId(b), CHANCES[b]]));
    const rng = new Xoshiro128(99);
    const sites: IslandReply['sites'][number][] = [];
    let run = 0, laid = 0;
    // 30 million draws hold every candidate the runs could need; they end the search where the islands are fewer.
    for (let k = 0; k < 30_000_000 && run < job.run && sites.length < 3; k++) {
      const [cx, cz] = chunkAt(rng);
      if (k % job.slices !== job.slice) continue;
      const draw = lakes.lavaLakeDraw(ctx.seed, cx, cz);
      if (draw >= CHANCE_MAX) continue;
      lakes.lavaLakeCentres(ctx.seed, cx, cz, centres);
      const [x, z] = centre(cx, cz, 0);
      if (!(draw < (chances.get(biomeAt(ctx, x, z)) ?? 0)) || columnPoint.columnPoint(ctx, x, z).islandMask < 0.5) continue;
      run++;
      const lake = lakeIn(ctx, cx, cz);
      if (lake === null) continue;
      laid++;
      if (lake.bottom >= ISLAND_RUN_MIN_BOTTOM) sites.push([k, cx, cz, lake.level, lake.floor]);
    }
    return { run, laid, sites };
  };

  parentPort!.on('message', (job: Job) => { parentPort!.postMessage(job.kind === 'room' ? room(job) : islands(job)); });
}

await (isMainThread ? main() : work());
