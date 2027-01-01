# SP8b, part 1: ores, ice and surface lava lakes — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Seven ores in the rock, ice on cold water, small lava lakes on dry land, and rock where water meets lava, in one change of the generated world.

**Architecture:** Stage T adds two steps after the springs: ore veins and at most one lava lake a chunk. Stage D settles the fluids in rounds, turning each contact to rock, then freezes open cold water. D's changes are kept in a generated-block layer beside the generated-fluid one, so saves, undo and the simulation read the right generated value. Until task 23a all of it sits behind an option that is off.

**Tech stack:** TypeScript (strict), Vite, Vitest, three.js, Node 24, GitHub Actions. No new dependency.

**Spec:** `docs/superpowers/specs/2026-12-30-sp8b1-ores-ice-lava-design.md` (approved; ruby under hot, dry land), cited **D §n**. Binding. The master spec `2026-09-26-architecture-design.md` is **M:line**. Code is cited at 63b1a954; follow the symbol if a line moved.

**Trials, read only** (`git show <commit>:<file>`). Port the logic, never the flags or the tools.

| Trial | Commit | What to take |
|---|---|---|
| ores | 8edba9ae | `src/gen/features/ores.ts` |
| ice, lakes, layer ("the ice trial") | 3342d9ee | `src/gen/fluids/lavaLakes.ts`; `place`, `feeds`, `freeze` in `decorateStage.ts`; the store's `setGeneratedBlocks` |
| contact rounds | `$MAIN/.superpowers/sp8b1/m3/rounds.patch`, over 3342d9ee | `converge`, `mergedAt`, `findRocks`, `pairsIn`, `pairsAcross`, `presetPairs`, `placeRocks`, `wholeSettleRock` |
| painters | d574028c | `src/textures/painters/ores.ts`, style 2 only |

**Amends D** (details; nothing the user approved changes): §4.4, an open top is judged with the contact rocks laid. §4.5, one reader of the simulation needs a rule for contact rock too (task 13). §8, `DT1.blocks` adds one shuffled run a window. §9, the tests that expected plain rock are mended in 9c, not 5; Chrome's bench runs once the user has said yes to its windows, not in 24. §10, the links' places are made in 21 and shot in 24.

## Order

The tasks are D §9's; eleven are cut in two or three. **Bat.** = a battery follows on the merged branch.

| # | Task | Needs |
|---|---|---|
| 1a | Ids, the split in the master, parked rows | – |
| 1b | The master's other lines (D §11) | 1a |
| 2a | 14 blocks with flat tiles | – |
| 2b | Schema 9; golden `sp8b1.registry` | 2a |
| 3a | Painters: ores in stone | 2a |
| 3b | Painters: ores in deepslate | 3a |
| 4 | Tables, vein pass, reference | 2a |
| 5 | The option; ores in T; probe, hover. **Bat.** | 4 |
| 6 | Lava-lake step | 4 |
| 7 | Lakes in T; room read again; `light.column.lake` | 5, 6 |
| 8 | Generated-block layer in the store | – |
| 9a | Region cache, format 7 | 8 |
| 9b | `SP8B1=1` in every test context | 5, 9a |
| 9c | Tests that expected plain rock. **Bat., also on** | 7, 9b |
| 10a | Rounds in the settle | – |
| 10b | Contacts in D; bench row | 9b, 10a |
| 11 | The rounds' time. **Stop and ask if over 8 ms** | 10b |
| 12a | `referenceDecorate`, `wholeDecorate` | 10b |
| 12b | `DT1`, `F4`, seams and `restState` on them | 12a |
| 13 | Permanence after contacts; rest audits | 11 and its answer, 12b |
| 14 | The runtime's weak voxel. **Bat., also on** | 13 |
| 15 | Ice in D | 11, 12b |
| 16a | Broken ice: what the simulation reads | 14, 15 |
| 16b | Broken ice: edits, moves, reload | 16a |
| 17 | X-ray film; ice and ore walls in pictures | 3b, 15 |
| 18 | `naturalContactRock` and its users | 14 |
| 19a | `O1`, `A6` | 7 |
| 19b | `finalBlocksHash`, `sp8b1.region.D`, `DT1.blocks` | 15 |
| 19c | `S3` ice, `A2.contacts`. **Bat., also on** | 15, 19a; the battery: 16b, 18, 19b too |
| 20a | Pinned windows | 19c |
| 20b | Pinned clicks, undo region, the rest of the list | 20a |
| 21 | Review links, bench rows, the assets' folder | 17, 18, 20b |
| 22a | The eleven leaves | 7, 9b |
| 22b | U2's searches | 22a |
| 23a | **The switch-on:** the option removed | all above |
| 23b | **The switch-on:** versions, goldens. Not pushed | 23a |
| 24 | Midway readings. **Bat.** | 23b |
| 25 | The user's look; **the one push**; old worlds | 24 |
| 26 | Review minors; exit. **Bat.** | 25 |

### Waves (at most three lanes)

| Wave | Lanes | Then |
|---|---|---|
| A | 1a → 1b; 2a → 2b; 8 → 9a | – |
| B | 3a → 3b; 4 → 5; 10a → 6 (once 4 is merged) | battery of 5 |
| C | 7; 9b; 3b if open. Then 9c beside 19a | battery of 9c |
| D | 10b; 22a → 22b; 19a if open | – |
| E | 11; 12a → 12b; 22b if open | the user's answer if 11 misses |
| F | 13 → 14; 15 | battery of 14 |
| G | 16a → 16b; 17 → 18; 19b → 19c | battery of 19c |
| H | 20a → 20b → 21 | – |
| I | 23a → 23b → 24 → 25 → 26, alone | – |

- **A lane:** `git worktree add ../wiv-sp8b1-t<n> -b sp8b1/t<n> sp8b1/ores-ice-lava`, `node_modules` linked to the main checkout's. While a task runs, only it writes the files of its **Files** list; within a wave the lists meet only in the shared files.
- **Shared files.** The master and `test/arch/masterSpec.test.ts`: a task changes only the lines it names; merge order 1a, 2a, 2b, 8, 9a, 1b; arch runs after each merge. `unitShards.mjs` and `test/unit/shards.test.ts`: keep both sides' names, then correct the counts. `test/textures.lock.json` is never merged by hand: take a side and accept again.
- **Merging and pushing.** The controller merges one lane at a time, reruns its tests, **pushes `sp8b1/ores-ice-lava` after each merge** (never a lane's branch) and reads its CI run before it merges a task that needs that one. From 23a's commit until task 25's push nothing is pushed.

## Global constraints

The controller gives each agent its task, this section, the commands and the interface rows that name the task.

- **Time:** 25 to 30 minutes a task. If it runs over, commit what passes and report.
- **No gate is loosened.** A missed bound goes to the user, with its number.
- **The option is off until 23a.** Until then all bytes and goldens stay, and every test passes with it off, as CI runs it. With `SP8B1=1` a test may fail only if a later task owns it (from 10b on: 12b, 13, 17, 18, 20a, 20b, 21); the controller keeps that list, and it is empty before 23a. An expected value that differs is `pick(off, on)`. New tests, metrics and bench rows turn their feature on by argument; only `region.metric.ts` measures the world it is run in.
- **Goldens and versions change once,** in 23b, and are pushed once, in 25, after the user has looked. Only `sp8b1.registry` (2b, a new key) goes earlier. After that push any changed byte costs version 13.
- **Versions:** `GENERATOR_VERSION` 11 → 12, stage `terrain` 7 → 8, `decorate` 3 → 4 (23b); `SCHEMA_VERSION` 8 → 9, identity (2b); `REGION_CACHE_FORMAT` 6 → 7 (9a).
- **Order in T:** surface pass, springs, ores, lava lakes, seed sections. **In D:** settle in rounds, contact rock, tint, freeze, sections and layers, reveal table, player's edits, heightmaps.
- **Determinism:** `gen/`, `mesh/`, `textures/`, `world/blocks/` use only `+ − × ÷`, `sqrt`, `floor` and `core/detMath`; no `Math.random/sin/cos/pow/cbrt`. Imported values are read through a top-level alias (`const X = x;`). `gen/` exports no bare number. No allocation per voxel. `src` never imports `test/`; `core` never imports `gen`.
- **Bounds:** `terrain.real` p50 / p99 13 / 20 ms; `decorate.column` p50 1.47 ms; `decorate.column.contacts` p99 8 ms; `light.column`, `light.column.lava` 4 / 8 ms; store 135 / 208 MiB at RD 12 / 16; GPU 150 MB.
- **CI:** 360 s on two cold full passes, 20 jobs, no new job, none over 5:00 (4:40 if it feeds `metrics-merge`). A new unit file goes to `heavy-b`, by name in `unitShards.mjs` and `shards.test.ts`. If `heavy-c` passes 4:40, `gallery` moves to `heavy-b`.
- **Laptop:** it runs only what the task touches, one heavy command at a time, under `H`. Never stop a process you did not start; start no system service. Never use ports 5183, 4190, 4211 and 4173.
- **Browser windows.** Every picture in this plan is headless. `laptopParts.ts` L3 to L6 and LA open Chrome windows: **no task's agent runs them.** The controller asks the user once, with task 25's look; they or the controller run them at the time the user names. Until then the work goes on, with Chrome's figures listed as open.
- **Git:** stage explicit paths; no force push; no merge into `main` without the user's word. No person's name, e-mail or home path in a file. Commits end with the attribution lines the session gives.
- **If it runs over, drop in order:** the fourth deepslate variant, the hover names, the film over ice. Contacts only at the user's word, after 11.

## Commands

Before wave A the controller writes `.superpowers/sp8b1/h.sh` in the main checkout:

```bash
#!/bin/bash
exec flock "$(dirname "$0")/../sdd/heavy.lock" systemd-run --user --scope -q -p MemoryMax=6G -p MemorySwapMax=512M "$@"
```

In this plan `$MAIN` is the main checkout (the first line of `git worktree list`) and `H <command>` stands for `bash $MAIN/.superpowers/sp8b1/h.sh <command>`; write both out in every call, as a shell keeps nothing. `H` is for any battery, build, bench, metric or generation, with 6,000 MB available in `free -m`. `laptopParts.ts` takes the lock by itself: never under `H`.

```bash
npx vitest run --project unit test/unit/<file>            # one file: no H
npx vitest run --project arch
npm run typecheck
node test/tools/select.ts --base sp8b1/ores-ice-lava      # what the change touches
H npm test -- --maxWorkers=6 && H npm run build           # battery
H env SP8B1=1 npm test -- --maxWorkers=6                  # battery, also on
H npx vitest run --project metrics-quick --maxWorkers=6 test/metrics/<file>
H env BENCH_ONLY=<row>,<row> npm run bench                # after the clock check
npm run test:accept-thresholds    # also: -state-ids, -textures, -schema
H npm run test:goldens                                    # tasks 2b, 23b and 25 only
```

**The usual checks,** before every commit: typecheck, arch, and the task's own unit files. All pass.

**Clock check:** `/sys/class/power_supply/ADP1/online` is 1, then 16 s of 20 busy threads, clocks read while busy. If they sit near 1.3 GHz below 70 °C, stop and ask for the reset.

## Review Focus

Five failures that a player could meet and that no test in the design covers.

| # | Failure | Test in |
|---|---|---|
| 1 | Ice **the player** placed on water, then broken, acts as generated ice. It must behave as today | 16b |
| 2 | A build over a frozen sea or a contact changes the generated layer when the column is made again, so an untouched voxel is saved as an edit | 15 |
| 3 | D stopped and retried, or a reused record, keeps a stale block mask or a freed slot | 8 (store), 10b (D) |
| 4 | A lava lake over a cave roof or a floating island's thin floor pours out when a player digs or water wakes it | 6 (seal), 7 (in T) |
| 5 | An old link, preset or world without the new groups, or an ore slider applied over edits: defaults fill in, every edit stays | 22a |

## Interface table

Names and signatures are final; a task that must change one stops and tells the controller. "→": the tasks that use it. Voxel index everywhere: `((y + 64)·16 + lz)·16 + lx`; position index `lz·16 + lx`.

### Ids, blocks, tiles

| Name | File | Exact form | Made → used |
|---|---|---|---|
| SP ids | `src/core/ids.ts` | `'SP8b1' \| 'SP8b2' \| 'SP8b3'` replace `'SP8b'`, in its place in `SUB_PROJECTS` (33 ids) | 1a |
| `SP_DEPS` | `test/harness/sp.ts` | `SP8b1: ['SP7a','SP8a']`, `SP8b2: ['SP8b1']`, `SP8b3: ['SP8b2']`, `SP9: ['SP8b3','SP8a','SP8d']` | 1a |
| start | same | `'SP8b1'` joins `STARTED_SPS`, `CURRENT_SP = 'SP8b1'` **only in 23b** | 23b |
| `MetricId` | `src/core/ids.ts` | adds `'A6'` after `'A5'` | 1a → 19a |
| states 71–84 | `defs.ts` | `coal_ore, iron_ore, copper_ore, gold_ore, lapis_ore, diamond_ore, ruby_ore`, then `deepslate_<same>`; each `cube(name, 'stone')`. No constant each: `REGISTRY.parseStateKey(name)` | 2a → 4, 17, 19a |
| tiles | `src/core/tiles.ts` | the 14 block names appended in that order (73 → 87) | 2a → 3a, 3b |
| category | `tags.ts` | `CATEGORY_VALUES` and `CATEGORY_ORDER` gain `'ore'` last; `CATEGORY_ORE = 4`; `ORE_SUFFIX = '_ore'` | 2a |
| palette | `src/ui/palette.ts` | `PaletteGroup` gains `'ore'`; title `'Ores'`, after terrain and before fluids | 2a |
| family | `src/textures/layers.ts` | `Family` gains `'ore'`; stone hosts 3 variants, turned; deepslate hosts 4, not turned (209 → 258 layers) | 2a → 3a, 3b |
| golden module | `src/metrics/sp8b1Goldens.ts` | `sp8b1GoldenKeys(): string[]`; `computeSp8b1Golden(key: string): string`; chained last in `sp2aGoldens.ts` | 2b → 19b, 23b |

### The option (deleted whole in 23a)

| Name | File | Exact form | Made → used |
|---|---|---|---|
| `GenOptions` | `src/gen/context.ts` | `interface GenOptions { readonly ores: boolean; readonly lavaLakes: boolean; readonly contacts: boolean; readonly ice: boolean }`; constants `GEN_OPTIONS_OFF`, `GEN_OPTIONS_ON` | 5 → all |
| `ambientGenOptions` | same | `(): GenOptions`: `globalThis.wiGenOptions` if a test context set it, else OFF. Read at call time | 5 → 9b |
| `createGenContext` | same | `(seed: Seed64, params: Params, options?: Partial<GenOptions>): GenContext`. Absent: ambient. Given: missing fields are **false**. Read as `ctx.options` | 5 → all |
| `ctxFor` | `test/harness/gen.ts` | gains a third parameter `options?: Partial<GenOptions>` | 5 → all tests |
| helpers | `test/harness/genOptions.ts` | `SP8B1_ON: boolean`; `pick<T>(off: T, on: T): T`; `featuresOf(o: GenOptions): number` (ores 1, lakes 2, contacts 4, ice 8); `SP8B1_GOLDENS: readonly string[]` | 9b → 9c on |
| regions | `region.ts`, `regionWorker.ts` in `test/harness/` | `GenRegionOptions.options?: Partial<GenOptions>`; `RegionAttachMsg.options: GenOptions`; `genContextWith(seedText, params, capacity?, options?)` | 9b → 10b, 12a, 15, 19b, 20a |
| cache | `test/harness/cache.ts` | `RegionCacheHeader.features: number`, in header and key; 0 until 9b | 9a → 9b |
| workers | `test/harness/nodeWorker.ts` | `NodeWorkerOptions.options?: GenOptions`: the wrapper sets it as the ambient option | 9b → 22a |

### Ores and lakes in T

| Name | File | Exact form | Made → used |
|---|---|---|---|
| `ORE_NAMES`, `OreName` | `src/core/params/featureTables.ts` | `['coal','iron','copper','gold','lapis','diamond','ruby'] as const` | 4 → 19a |
| `ORE_ROW_NAMES`, `OreRowName` | same | `['coal','iron','iron_upper','copper','gold','lapis','diamond','ruby'] as const`. Mountain iron is `iron_upper` everywhere: seed, leaf, hover | 4 → 5, 19a, 22a |
| `OreRow`, `ORE_ROWS` | same | `{ readonly name: OreRowName; readonly ore: OreName; readonly size: number; readonly lo: number; readonly hi: number }`, values of D §4.1 | 4 → 19a |
| `OreAmounts`, `ORE_AMOUNTS` | same | `{ readonly amount: number; readonly tries: Readonly<Record<OreRowName \| 'ruby_hot', number>> }`: 1; 14, 10, 34, 9, 7, 5, 12, 2, `ruby_hot` 6 | 4 → 22a |
| `HOT_BIOMES` | same | `['desert','savanna','badlands','volcano']` | 4 → 19a, 22b |
| `MARK_LAVA_LAKE` | same | `9`, in `marks`, on lava, rim and bed. In `gen/` it would close an import cycle | 4 → 5, 6 |
| `LAVA_LAKE_CHANCE` | same | `{ desert: 1/51, savanna: 1/57, badlands: 1/22, windswept_hills: 1/36, stony_peaks: 1/14 }`; 7 corrects the numbers to 19.8 lakes a km² | 4 → 6, 7, 19a, 22b |
| `LAVA_LAKES_AMOUNT` | same | `1` | 4 → 6, 22a |
| `OrePlan`, `orePlan` | `src/gen/features/ores.ts` | `orePlan(seed: Seed64, amounts: OreAmounts): OrePlan` | 4 → 5, 19a |
| `orePlanOf` | same | `(ctx: GenContext): OrePlan`, kept by context; reads `ORE_AMOUNTS`, from 22a on `ctx.params.ores` | 4 → 5, 22a |
| `oresColumn` | same | `(plan: OrePlan, cx: number, cz: number, solid: Uint8Array, state: Uint16Array, hot: Uint8Array, marks: Uint8Array \| null): void`; `marks[j]` = row index + 1 | 4 → 5, 19a |
| `hotMask` | same | `(biomes: Uint8Array, out: Uint8Array): Uint8Array`, 256 entries, 0 or 1 | 4 → 5, 19a |
| `STONE_ORES`, `DEEPSLATE_ORES` | same | `readonly number[]`, state ids in `ORE_NAMES` order | 4 → 5, 19a |
| `FeatureColumn` | `src/gen/features/column.ts` | `{ sample: ColumnSample; pass: CaveColumnPass; solid: Uint8Array; state: Uint16Array; tags: Uint8Array; fluid: Uint8Array; top: Int32Array; topFluid: Int32Array; biomes: Uint8Array; temperature: Float64Array }`, all readonly. `temperature` is the surface scan's `T` | 4 (type only) → 5, 6, 7 |
| `featureColumn` | same | `(ctx: GenContext, c: FeatureColumn, springs: SpringList, marks: Uint8Array \| null): void`: springs, ores, lakes, each as `ctx.options` says. T and the probe both call it | 5 → 7 |
| probe | `src/gen/surface/probe.ts` | `surfaceProbe` answers path `['ores.<row>']` or `['lavaLake']`. `surfaceProbeColumn`'s result **must not change** | 5 → 7 |
| `lavaLakeDraw` | `src/gen/fluids/lavaLakes.ts` | `(seed: Seed64, cx: number, cz: number): number` in [0, 1) | 6 → 19a, 19b, 21, 22b |
| `lavaLakeCentres` | same | `(seed: Seed64, cx: number, cz: number, out: Float64Array): Float64Array`: 16 numbers, local x and z of the eight outlines | 6 → 19a, 21, 22b |
| `lavaLakeColumn` | same | `(ctx: GenContext, c: FeatureColumn, marks: Uint8Array \| null): boolean`, true if it laid a lake. Writes solid, state, fluid, tags (0), top, topFluid | 6 → 7 |

**Seed names** (`deriveSeed(seed, name)`): `ores.<row>`, `ores.edge`, `ores.share`, `lavaLakes`, `lavaLakes.rim`, `freeze`.

### Store, D and simulation

| Name | File | Exact form | Made → used |
|---|---|---|---|
| record | `columnTable.ts` | `RECORD_INTS = 256`, `REC_GEN_BLOCK_MASK = 15`, `REC_GEN_BLOCKS = 232` | 8 → 9a, 10b |
| `setGeneratedBlocks` | `api.ts`, `store.ts` | `ColumnWriter.setGeneratedBlocks(sy: number): void`, after `replaceBlocks(sy, …)` | 8 → 9a, 10b |
| `clearGeneratedFluid` | same | keeps its name; clears **both** layers and masks | 8 → 10b |
| `store.generated` | same | unchanged signature; reads the block layer where the mask is set, else the proto | 8 → 12a on |
| `SettleContacts` | `src/gen/fluids/settle.ts` | `{ readonly preset: number[]; readonly rocks: Map<number, number>; rounds: number }`; `createSettleContacts(): SettleContacts` | 10a → 10b, 11 |
| `settleWindow` | same | one more last parameter `contacts: SettleContacts \| null = null`. Null: today's bytes and visits | 10a → 10b, 11 |
| `place` | `decorateStage.ts`, internal | `(lx: number, y: number, lz: number, state: number): void`; fluid 0; marks the section changed | 10b → 15 |
| `decorateStatsInto` | same | [0..6] as now; [7] rounds, [8] rocks in the column (10b); [9] ice, [10] sources left open (15). A shorter `out` takes the first values | 10b, 15 |
| `writeTint` | `tintSampler.ts` | `(ctx, cx, cz, out: Uint8Array, temperature: Float64Array \| null = null): void`, 256 doubles, before any height term | 15 |
| `freezes` | `src/gen/features/freeze.ts` | `(tEff: number, snowline: number, patch: number, hash: number): boolean` | 15 |
| `standingProto` | `src/sim/simReader.ts` | same signature; `DRY` where the generated block is not passable | 13 → 16a |
| `underIce` | `src/sim/underIce.ts` | `(generated: number, protoFluid: number): number`: `(AIR << 8) \| protoFluid` where the generated block is `ICE` and `protoFluid` holds fluid; else `generated` | 16a → 16b |

### References, metrics, benches

| Name | File | Exact form | Made → used |
|---|---|---|---|
| `referenceDecorate` | `test/harness/refs.ts` | `(view: RegionView, box: { x0: number; z0: number; x1: number; z1: number }, options: GenOptions, springs: SpringList \| null = null, far: SettleFar \| null = null, ctx: GenContext \| null = null): ReferenceDecorated`; `ctx` is needed for ice | 12a, 15 (ice) → 12b, 19b |
| `ReferenceDecorated` | same | `{ readonly bytes: Map<number, number>; readonly blocks: Map<number, number> }`, keys `referenceSettleKey`, only what differs from the proto | 12a |
| `windowedDecorate` | same | `(view: RegionView, cx: number, cz: number, radius: number, far: SettleFar \| null, options: GenOptions, ctx: GenContext \| null = null): (x: number, y: number, z: number) => number`, the final `(block << 8) \| fluid` of column (cx, cz) by the reference over its own window | 12a → 12b, 19b |
| `rockedView` | same | `(view: RegionView, rocks: ReadonlyMap<number, number>): RegionView` | 12a → 12b, 13 |
| `wholeDecorate` | `test/harness/seams.ts` | `(view: RegionView): WholeSettle & { readonly rocks: Map<number, number>; readonly rounds: number }` | 12a → 12b, 13 |
| `StoreSimOptions.options` | `simScenarios.ts` | `options?: Partial<GenOptions>`, passed to `genRegion` and to the run's own `createGenContext` | 13 → 14, 16b, 18, 21 |
| `naturalContactRock` | `lavaScenarios.ts` | `(run: Pick<StoreSimRun, 'view'>): readonly [number, number, number]`, replaces `naturalContact` | 18 → 21 |
| `finalBlocksHash` | `src/metrics/region.ts` | `(store: VoxelStore, cx0: number, cz0: number, w: number, h: number): Hash64`, final blocks and fluid | 19b |
| `sp8b1.region.D` | `sp8b1Goldens.ts` | computable from 19b; joins `sp8b1GoldenKeys()` only in 23b, else every push fails on an unrecorded key | 19b → 23b |

`referenceSettle` stays the settle alone: `A1`, `A3` to `A5`, `C7`, `A2.unsupported` and `A2.unsettled` keep it.

**Threshold rows.** 1a's code holds the bounds, all parked at `activeFrom: 'SP8b1'`. Out names: `O1`, `A6` (19a), `DT1.blocks` (19b), `S3.ice`, `A2.contacts` (19c).

**Bench rows.** `light.column.lake` (7; recorded) and `decorate.column.contacts` (10b; p99 8 ms from 11 on) make their contexts with the option on. `benchGates.test.ts` asks a baseline of every row, so 7 adds `UNRECORDED_ROWS: readonly BenchRow[]` to `test/bench/gates.ts`, that test compares the baselines with the other rows, and 24 empties and deletes it after `H npm run bench:record`. Nobody records before that. `BENCH_ONLY` records nothing.

### Sites with contacts and ice

In `$MAIN/.superpowers/sp8b1/m2/contacts.json` (cx, cz) is the **corner** of a window of 12 × 12 columns, not its centre. In `m2/ice.json` it is the column itself. These sites come from the flows listed there beside new rock; 10b's Step 9 confirms them before anybody else uses them.

| Site | Seed, profile default | Centre column | Corner of a 6 × 6 |
|---|---|---|---|
| C1 | 1 | (151, 28) | (149, 25) |
| C42 | 42 | (−190, −108) | (−194, −110) |
| C7 | 7 | (−194, −109) | (−197, −111) |

---

## Tasks

### Task 1a: The ids SP8b1 to SP8b3, the split in the master, the parked rows

The arch tests compare the master with `SUB_PROJECTS`, so the text is split in the ids' commit.

**Files:**
- Modify: `src/core/ids.ts`, `test/harness/sp.ts`, `test/thresholds.ts`, `test/thresholds.lock.json` (by its command), the master
- Test: `test/arch/sp.test.ts`, `test/arch/masterSpec.test.ts`

**Interfaces:** Produces the ids, `SP_DEPS`, `MetricId`, the parked rows. `CURRENT_SP` and `STARTED_SPS` do not change.

- [ ] **Step 1: `sp.test.ts` first.** "covers all 31 sub-projects" becomes 33. In "parallel SPs" the path's last id becomes `'SP8b1'`. The line on `SP_DEPS.SP8b` becomes:

```ts
expect([SP_DEPS.SP8b1, SP_DEPS.SP8b2, SP_DEPS.SP8b3]).toEqual([['SP7a', 'SP8a'], ['SP8b1'], ['SP8b2']]);
expect(SP_DEPS.SP9).toEqual(['SP8b3', 'SP8a', 'SP8d']);
```

- [ ] **Step 2: `masterSpec.test.ts`.** `SP_TOKEN` and the two patterns `SP\d+[a-z]?` (in `headers()` and the parts-table test) become `SP\d+(?:[a-z]\d*)?`. `spEntry('SP8a', 'SP8b')` becomes `spEntry('SP8a', 'SP8b1')`. Each `spEntry('SP8b', 'SP8c')` pin becomes one to three pins, on the entry that now holds the phrase: `('SP8b1', 'SP8b2')`, `('SP8b2', 'SP8b3')`, `('SP8b3', 'SP8c')`. In the `handed` tables a row for SP8b becomes a row for each entry that got a phrase; the bullet it looks up in the older spec stays `SP8b` (add it to the `bulletId` rule for SP7a). The critical path reads `SP7a → SP8b1 → SP8b2 → SP8b3 → SP9`. New describe `master spec amendments (SP8b1 §11)`: the three headers of Step 5 are lines of §10, and the union line has no `'SP8b'|`.
- [ ] **Step 3: See them fail.** `npx vitest run --project arch test/arch/sp.test.ts test/arch/masterSpec.test.ts` → FAIL, on `SP8b1`.
- [ ] **Step 4: The code.** `ids.ts` and `sp.ts` as in the interface table. In `thresholds.ts`, `R4` takes `activeFrom: 'SP8b1'` with its bounds as they are; add, with `const Q: readonly MetricsTier[] = ['quick', 'full'];`:

```ts
A6: { misplaced: { max: 0, activeFrom: 'SP8b1', tiers: Q }, perKm2: { min: 14, max: 28, activeFrom: 'SP8b1', tiers: Q } },
O1: {
  present: { min: 0.95, activeFrom: 'SP8b1', tiers: Q }, iron: { min: 30, activeFrom: 'SP8b1', tiers: Q },
  outOfBand: { max: 0, activeFrom: 'SP8b1', tiers: Q }, diamondBelow16: { min: 1, activeFrom: 'SP8b1', tiers: Q },
  pattern: { min: 0.001, activeFrom: 'SP8b1', tiers: Q }, visible: { min: 5, max: 10, activeFrom: 'SP8b1', tiers: Q },
},
// S3:   iceNoSky { max: 0 }, iceShare { min: 0.95 }, iceBiome { min: 0.9 }, each activeFrom 'SP8b1', tiers Q
// A2:   contacts { max: 0, activeFrom: 'SP8b1', tiers: Q }        DT1:  blocks { max: 0, activeFrom: 'SP8b1' }
```

- [ ] **Step 5: The split in the master (D §11, first row).** Three entries replace SP8b's; the ids change in the union line (M:413), the critical path and the parts table (three rows, each starting `1. `). SP9's header names SP8b3. Headers, exactly:
  - `**SP8b1 — Ores, ice and surface lava lakes** (M; SP7a, SP8a)`
  - `**SP8b2 — Trees and plants** (L; SP8b1)`
  - `**SP8b3 — Decorated caves** (M; SP8b2)`

  D §11's first table says what goes to SP8b2 and SP8b3; ores, ice, lakes, contacts, the generated-block layer (SP7a's line), O1, S3, A6, `A2.contacts`, `DT1.blocks` and R4 stay in SP8b1. Not in that table: V1 to V6, AU4 and R4 read again go to SP8b2; `secondaryDepthRange` and fossils to SP8b3.

  A `Received from` line with two entries' parts is written in each, with its own part. "In parallel", "Visible value" and "Order" say SP8b1 for the next part to build, SP8b3 for "all of it".
- [ ] **Step 6: Nothing was lost:** in `git diff --word-diff` every removed phrase appears again in one of the three entries.
- [ ] **Step 7: The lock.** `npm run test:accept-thresholds`; its diff shows the new rows and `R4`'s `activeFrom`, nothing in `startedSps`.
- [ ] **Step 8: Commit:** `docs(sp8b1): SP8b becomes SP8b1, SP8b2 and SP8b3; its rows are parked`

### Task 1b: The master's other lines

**Files:** Modify the master, `docs/backlog.md`. Test: `test/arch/masterSpec.test.ts`.

**Interfaces:** Consumes 1a's entries.

- [ ] **Step 1: The tests first**, in the describe of 1a, one a row: a phrase of the new text is there and the old one is gone.

  The rows: D §11's second table, but for its first (1a) and M:384 (8). Phrases that must go: `redstone` and the discard on air in the ore table; ice at a fixed temperature and before the settle; lava lakes in D; `(SP8b)` at M:375, M:398 and M:1040. The metric rows are compared in the test with `THRESHOLDS`. Also: M:1605 and M:1667 say SP8b1.

- [ ] **Step 2: See them fail**, only in that describe.
- [ ] **Step 3: Write the lines.** Each ends with `(amended by SP8b1)`. Older pins that quote a changed phrase move to the new one. **Leave alone** what a constant is compared with: the palette and schema lines (2a, 2b), the record table M:369-384 and `ColumnWriter` (8), the cache format (9a), the versions (23b).
- [ ] **Step 4: `docs/backlog.md`:** its lines that say SP8b say SP8b2.
- [ ] **Step 5:** `grep -nE "SP8b([^0-9]|$)"` over both files finds no line that means a part to build. Commit: `docs(sp8b1): the master follows the design`

### Task 2a: Fourteen blocks with flat tiles

Model: commit 67b7015b (five blocks); `git show --stat` lists its pins.

**Files:**
- Modify: `src/world/blocks/{defs,tags}.ts`, `src/core/tiles.ts`, `src/textures/{layers,flatColors}.ts`, `src/textures/painters/index.ts`, `src/ui/palette.ts`, `src/ui/crossSection/voxelPalette.ts`, `test/tools/uiSmoke.ts` (`PALETTE_SWATCHES`), the master's Terrain palette paragraph; by command `test/stateIds.lock.json`, `test/textures.lock.json`
- Test: `blockDefs`, `blockTags`, `flatColors`, `textureTiles`, `crossSectionVoxels`, `palette`, `uiSmoke`, `wiworld` under `test/unit/`

**Interfaces:** Produces states 71 to 84, the tiles, the category, the palette group, the family.

- [ ] **Step 1: The tests first.** In `blockDefs.test.ts`:

```ts
const ORES = ['coal', 'iron', 'copper', 'gold', 'lapis', 'diamond', 'ruby'];
const SP8B1_NAMES = [...ORES.map((o) => `${o}_ore`), ...ORES.map((o) => `deepslate_${o}_ore`)];
test('SP8b1\'s 14 ores: states 71 to 84, opaque full cubes with stone\'s row, each with its own tile', () => {
  expect(SP8B1_NAMES.map((n) => R.parseStateKey(n))).toEqual(Array.from({ length: 14 }, (_, i) => 71 + i));
  for (const n of SP8B1_NAMES) {
    const s = R.parseStateKey(n);
    expect(faces(s), n).toEqual(facesOf(n as TileName));
    expect([OPACITY[s], PASS[s], SHAPE[s], FULL_FACES[s], EMIT[s], CARVABLE[s], COLLIDE[s], SOUND[s]], n)
      .toEqual([OPACITY[STONE], PASS[STONE], SHAPE[STONE], FULL_FACES[STONE], 0, 0, COLLIDE[STONE], SOUND_STONE]);
  }
});
```

  `blockTags`: `named(CATEGORY, CATEGORY_ORE)` equals the 14 names, `PLACEABLE` is 1 on each. `flatColors`: the 14 colours of Step 3 (its "every pair is at least 24 apart" covers them). `palette`: the groups are Building, Wool, Terrain, Ores, Fluids; Ores holds 14.
- [ ] **Step 2: Move the counts.** 63 types → 77; 71 states → 85; `PLACEABLE` 61 → 75; block names 62 → 76; tiles 73 → 87; layers 209 → 258 (254 → 303 in `'layers'` mode); `PALETTE_SWATCHES` 64 → 78; `slice(-13, -6)` in `flatColors.test.ts` → `slice(-27, -20)`. Run the eight files → FAIL.
- [ ] **Step 3: The blocks.** Append to `BLOCK_DEFS`, `TILE_NAMES`, `FLAT_COLORS`, `VOXEL_COLORS`, always in the order of `SP8B1_NAMES`. A type whose name ends with `ORE_SUFFIX` gets `CATEGORY_ORE`. `layers.ts`: stone hosts `{ family: 'ore', variants: 3, turns: true, maxColours: 16 }`, deepslate hosts `{ family: 'ore', variants: 4, maxColours: 16 }`, the target the flat colour for now. `painters/index.ts`: `ORE_PAINTERS`, the 14 names mapped to `STAND_IN`. Flat colours, each at least 26 from every other:

| | coal | iron | copper | gold | lapis | diamond | ruby |
|---|---|---|---|---|---|---|---|
| stone | 44, 50, 64 | 206, 172, 150 | 214, 104, 60 | 250, 204, 50 | 44, 70, 186 | 110, 226, 236 | 214, 24, 72 |
| deepslate | 4, 6, 20 | 178, 120, 98 | 186, 80, 24 | 202, 150, 16 | 26, 42, 130 | 60, 170, 190 | 142, 8, 48 |

- [ ] **Step 4: The locks.** `npm run test:accept-state-ids` prints 14 appended states; `npm run test:accept-textures` only new tiles and faces.
- [ ] **Step 5: Pass and commit.** The master's paragraph gains: "SP8b1 appends the seven ores in stone, then in deepslate, ids 71 to 84, so the registry holds 77 types and 85 states (amended by SP8b1)." Commit: `feat(blocks): seven ores in stone and deepslate, states 71 to 84 (SP8b1 §4.3)`

### Task 2b: Schema 9 and the registry's golden

Models: commits 7a06df41 (a registry golden) and 4073dae3 (a schema step, some 19 files).

**Files:**
- Modify: `src/core/params/migrate.ts`, `src/metrics/sp2aGoldens.ts`, `test/arch/rules/banned.ts` (`DET_FILES`), `test/harness/impactMap.ts`, `test/tools/olderBundle.ts`, `unitShards.mjs`, the master (its `metrics/*.ts` entry, "Banned APIs", §2.7), the version sentences of the SP5b, SP7a and SP8a specs; by command `test/schema-shape.lock.json`, `test/goldens.json`
- Create: `src/metrics/sp8b1Goldens.ts`, `test/unit/goldens.sp8b1.test.ts`, `test/fixtures/{preset-v8,expected-v8}.json`
- Test: `profiles`, `presetFile`, `saves`, `modifyMode`, `worldsMenu`, `worldPage`, `wiworld`, `goldens.*`, `revealTable`, `shards`

**Interfaces:** Consumes `registryStatesDigest(reg, first, count)` (`sp3aGoldens.ts`). Produces the golden module, `SCHEMA_VERSION = 9`.

- [ ] **Step 1: The golden's test.** `goldens.sp8b1.test.ts` is `goldens.sp7e.test.ts` with: last key `sp8b1.registry`, 70 goldens, and the byte stream written out for all 14 states (types 63 to 76, row `15, 1, 1, 63, 0, 0, 0, 1, 0, 0, 1`, then twelve zeros). `goldens.sp7e.test.ts` reads `slice(-2, -1)`; every 69 in `goldens.*.test.ts` and `revealTable.test.ts` becomes 70. Run → FAIL.
- [ ] **Step 2: The golden.** `sp8b1Goldens.ts` is `sp7eGoldens.ts` with first state 71 and count 14, chained last and in `DET_FILES`. `H npm run test:goldens`: `git diff test/goldens.json` shows **one added line** and nothing else. Commit: `test(goldens): sp8b1.registry, the ores' states`
- [ ] **Step 3: Schema 9.** `migrate.ts`: `SCHEMA_VERSION = 9`, one more `(doc) => doc`, and the line `8 → 9 (SP8b1 §4.11): the identity, the same guard: an older build would turn placed ores into air.` Follow 4073dae3 file by file, numbers one higher. `preset-v8.json` is a schema 8 preset with one edited leaf, `expected-v8.json` that profile resolved. `olderBundle.ts`: `SCHEMA_NOW = 9`, `SCHEMA_OLDER = 8`, the first new state 71 (25 sets its commit and runs it). `npm run test:accept-schema`.
- [ ] **Step 4: Pass and commit.** Those files, then what `select.ts` lists. Commit: `feat(params): schema 9, so an older build refuses the ores (SP8b1 §4.11)`

### Task 3a: The ores in stone, painted

**Files:** Create `src/textures/painters/ores.ts`. Modify `src/textures/painters/index.ts`, `src/textures/layers.ts` (seven targets), `test/textures.lock.json` (by command). Test: `test/unit/painters.test.ts`.

**Interfaces:** Consumes `HILL.stone('stone')` (three RGBA variants of the rock), `Painter`, `TILE_INFO`. Produces `ORE_PAINTERS` for the 14 names (deepslate still `standIn`) and the internal `paintOre(ore, host, rock)`.

The source is the painters' trial, **style 2 only**: take `COLOURS`, `SHADE_OF`, `gem`, `relief`, `balls`, `places`, `SHAPES` and the rock's shade in `oreMarks`. Drop `nuggets`, `seam`, `rough`, `OreStyle` and the search.

- [ ] **Step 1: The tests first:**

```ts
const ORES = ['coal', 'iron', 'copper', 'gold', 'lapis', 'diamond', 'ruby'] as const;
const same = (p: Uint8Array, q: Uint8Array, i: number) => [0, 1, 2, 3].every((c) => p[4 * i + c] === q[4 * i + c]);
const all = Array.from({ length: 1024 }, (_, i) => i);
const ring = all.filter((i) => i % 32 === 0 || i % 32 === 31 || i < 32 || i >= 992);
describe.each([['stone', '']] as const)('the ores in %s (SP8b1 §4.3)', (host, prefix) => {
  test.each(ORES)('%s: painted; the outer ring is the rock\'s own; 15 to 36 % of the tile is not', (ore) => {
    const t = `${prefix}${ore}_ore` as TileName, rock = paintTile(host);
    expect(isStandIn(t)).toBe(false);
    paintTile(t).forEach((p, v) => {
      const r = rock[v % rock.length]!;
      expect(ring.filter((i) => !same(p, r, i)), `variant ${v}`).toEqual([]);
      const marked = all.filter((i) => !same(p, r, i)).length / 1024;
      expect(marked, `variant ${v}`).toBeGreaterThan(0.15);
      expect(marked, `variant ${v}`).toBeLessThan(0.36);
    });
  });
});
```

  "meets the tile rules" already checks mean, colours, edges and variant means at most 2 apart. Do not add these tiles to `MEANS_APART`.
- [ ] **Step 2: See it fail:** the seven are stand-ins.
- [ ] **Step 3: Targets** in `layers.ts`, the mean of each sketch: coal 102, 102, 104; iron 130, 125, 122; copper 134, 119, 111; gold 145, 134, 112; lapis 114, 116, 129; diamond 127, 135, 138; ruby 136, 110, 115.
- [ ] **Step 4: Paint.** A layout is `stream(seedOf('ore/2/<ore>/<host>/<variant>/<k>'))`. `const LAYOUTS: Readonly<Record<Ore, readonly number[]>>` holds the chosen `k` of each variant, A throwaway script finds each `k`: the sketch's search over 2,000 layouts, refusing one with a mark on the outer ring or a tile mean over 1.8 from an earlier variant's in any channel. The rock under variant `v` is `rock[v % rock.length]`.
- [ ] **Step 5: Look.** A throwaway `test/unit/zzSheet.test.ts`, never committed, writes with `writePng` (`test/harness/png.ts`) each tile four times enlarged and a 6 × 6 wall of it by `cellHash`, `variantOf`, `turnsOf` (`core/placement.ts`), also at 8 × 8 pixels a block, into the scratch folder. Open the pictures. Each mineral reads as D §4.3 says, no grid shows, and **iron at 8 × 8 is told from bare stone and from copper**; if not, darken its rust. Painting takes at most 25 ms a tile. Delete the file.
- [ ] **Step 6: Record and commit.** `npm run test:accept-textures` prints seven `tile` lines. `painters`, `textureTiles`, `tilePaint`, `gallery` pass. Commit: `feat(textures): the seven ores in stone (SP8b1 §4.3)`

### Task 3b: The ores in deepslate

**Files:** as 3a, `ores.ts` modified.

**Interfaces:** Consumes `paintOre`, `CAVE.deepslate('deepslate')` (three variants). Produces all 14 painters.

- [ ] **Step 1: The test.** The describe of 3a runs over `[['stone', ''], ['deepslate', 'deepslate_']]`. Add `expect(TILE_NAMES.filter((t) => TILE_INFO[t].family === 'ore' && isStandIn(t))).toEqual([])`. Run → FAIL on seven.
- [ ] **Step 2: Targets:** coal 62, 62, 68; iron 97, 91, 92; copper 99, 82, 78; gold 109, 98, 77; lapis 73, 77, 101; diamond 89, 97, 106; ruby 101, 69, 81.
- [ ] **Step 3: Paint** as 3a's Step 4. Colours: the sketch's `IN_SLATE` for coal and lapis, `COLOURS` for the rest. Four layouts each; the fourth lies on the first drawing of the rock again. **Gold covers about 7 % less than in the sketch** (one leaf fewer in one group), or its linear mean passes the limit of 12.
- [ ] **Step 4: Look**, as 3a's Step 5, one stone and one deepslate wall side by side. Coal must show on deepslate by its gloss.
- [ ] **Step 5: Record and commit** as 3a: `feat(textures): the seven ores in deepslate (SP8b1 §4.3)`. If it runs over: `variants: 3` for deepslate hosts (251 layers), and say so.

### Task 4: The tables, the vein pass and its reference

**Files:** Create `src/core/params/featureTables.ts`, `src/gen/features/ores.ts`, `src/gen/features/column.ts` (the interface only), `test/unit/ores.test.ts`. Modify `unitShards.mjs`, `test/unit/shards.test.ts`.

**Interfaces:** Consumes states 71 to 84 (2a); `Xoshiro128`, `hash2`, `hash3`, `deriveSeed`; `biomeId` (`src/gen/biomes/registry.ts`). Produces every row "4" of the interface table.

- [ ] **Step 1: The tests first.** `rock(state)` is a column of solid `state`; `SOLID` and `HOT` are all ones, `COLD` zeros. `referenceOres` is written in the test from D §4.2 alone: for every voxel, every vein of the 3 × 3 sources in the order row, source z, source x, try, **with no bounding box**; the first that holds the voxel wins.

```ts
const PLAN = orePlan(seedFromInput('42'), ORE_AMOUNTS);
const run = (cx: number, cz: number, state: Uint16Array, solid = SOLID, hot = HOT, marks: Uint8Array | null = null) =>
  { oresColumn(PLAN, cx, cz, solid, state, hot, marks); return state; };
test('ORE_ROWS holds the design\'s table', () => expect(ORE_ROWS.map((r) => [r.name, r.ore, r.size, r.lo, r.hi])).toEqual([
  ['coal', 'coal', 14, 0, 160], ['iron', 'iron', 8, -40, 56], ['iron_upper', 'iron', 8, 64, 288], ['copper', 'copper', 10, -8, 88],
  ['gold', 'gold', 7, -64, 0], ['lapis', 'lapis', 6, -32, 0], ['diamond', 'diamond', 5, -112, 0], ['ruby', 'ruby', 4, 4, 36]]));
test.each([[0, 0], [-7, 1200]])('column (%i, %i) equals the reference without a bounding box, below y 96', (cx, cz) => {
  const limit = 256 * 160;
  expect(run(cx, cz, rock(STONE)).subarray(0, limit)).toEqual(referenceOres('42', cx, cz, STONE, limit));
});
test('any order of columns gives the same bytes', () => {
  const at = [[0, 0], [1, 0], [0, 1], [1, 1]] as const;
  const once = at.map(([x, z]) => run(x, z, rock(STONE)));
  [...at.entries()].reverse().forEach(([k, [x, z]]) => expect(run(x, z, rock(STONE))).toEqual(once[k]));
});
test('only solid stone and deepslate change, each to its own variant', () => {
  const state = rock(STONE), solid = SOLID.slice();
  for (let j = 0; j < state.length; j++) { state[j] = [STONE, DEEPSLATE, GRAVEL, ABYSS][j % 4]!; if (j % 3 === 0) solid[j] = 0; }
  const before = state.slice(), marks = new Uint8Array(98304);
  run(3, -5, state, solid, HOT, marks);
  let n = 0;
  for (let j = 0; j < state.length; j++) {
    if (state[j] === before[j]) { expect(marks[j]).toBe(0); continue; }
    n++;
    const list = before[j] === STONE ? STONE_ORES : before[j] === DEEPSLATE ? DEEPSLATE_ORES : [];
    expect(solid[j]).toBe(1);
    expect(state[j]).toBe(list[ORE_NAMES.indexOf(ORE_ROWS[marks[j]! - 1]!.ore)]);
  }
  expect(n).toBeGreaterThan(50);
});
```

  And three more. **Hot:** over 64 columns, the voxels marked ruby with `COLD` are a subset of those with `HOT`, and fewer; with a mask of 128 ones no voxel outside it differs from the `COLD` run. **Pattern:** the vein centres of 200 × 200 chunks drawn again in the test: `chiSquareP(chi, 15)` (`test/harness/stats.ts`) is at least 0.001 for x and z mod 16 against 1/16, and for y mod 16 against the row's own triangle cut at y −63. **Share of a try:** `amount: 0` changes nothing; over 400 columns of solid stone `amount: 0.5` places 0.5 ± 0.05 of the voxels of `amount: 1`.
- [ ] **Step 2: See them fail:** no such module.
- [ ] **Step 3: The tables**, frozen, as in the interface table.
- [ ] **Step 4: The pass.** Port `oresColumn`, `cbrt`, `CBRT_EL` and `ROUGH_LO`, `ROUGH_SPAN`, `REACH` from the ore trial. The nine draws keep their order (x, z, height, height, axis × 3, elongation, size) and are drawn even when the box misses. Changes:
  - `cells` splits into `solid` and `state`; stone, deepslate and the ore lists are the module's own. `COUNTS`, `mode`, `shape`, the env and `oresT` go.
  - Row `r` runs `base + hot` tries: `base = floor(tries[r] × amount + u(r))`; `hot` is 0 but for ruby, `floor(tries.ruby_hot × amount + u(8))`; `u(k) = hash3(shareSeed, k, sourceCx, sourceCz) × 2^-32` with `shareSeed` from `ores.share`. A try with `t >= base` needs `hot[p] === 1` at the voxel it would change.
  - `orePlanOf` keeps plans in a `WeakMap` by context.
- [ ] **Step 5: Against the trial.** A throwaway script runs 20 columns of solid stone through the trial's function and this one: 0 bytes differ; p50 under 0.25 ms a column.
- [ ] **Step 6: Commit:** `feat(gen): ore veins as a pure function of seed, row and chunk (SP8b1 §4.2)`

### Task 5: The option; ores in T; the probe and the hover

**Files:** Modify `src/gen/context.ts`, `src/gen/pipeline/terrainStage.ts`, `src/gen/features/column.ts`, `src/gen/surface/{probe,context}.ts`, `test/harness/gen.ts`. Test: `test/unit/{terrainStage,surfaceProbe,crossSectionVoxels}.test.ts`.

**Interfaces:** Consumes task 4's functions. Produces the option, `featureColumn`, `ctxFor`'s third parameter, the probe's new paths.

- [ ] **Step 1: The tests first.** In `terrainStage.test.ts`:

```ts
test('the option: absent is off, a partial one leaves the rest off (SP8b1 §4.11)', () => {
  expect(ctxFor('42').options).toEqual({ ores: false, lavaLakes: false, contacts: false, ice: false });
  expect(ctxFor('42', {}, { ores: true }).options).toEqual({ ores: true, lavaLakes: false, contacts: false, ice: false });
});
test.each([[-1963, -2000], [-2000, -2000]])('ores in T at (%i, %i): only stone and deepslate change, to their own ores', (cx, cz) => {
  const [off, on] = [{}, { ores: true }].map((o) => generate(ctxFor('42', {}, o), cx, cz).view);
  let n = 0, other = 0;
  for (let y = -64; y < 320; y++) for (let p = 0; p < 256; p++) {
    const at = [p & 15, y, p >> 4] as const, a = off!.block(...at), b = on!.block(...at);
    if (on!.fluid(...at) !== off!.fluid(...at) || on!.cave(...at) !== off!.cave(...at)) other++;
    if (a === b) continue;
    n++;
    expect(a === STONE ? STONE_ORES : a === DEEPSLATE ? DEEPSLATE_ORES : []).toContain(b);
  }
  expect(other).toBe(0);
  expect(n).toBeGreaterThan(50);
  expect([on!.aux(), on!.auxB()]).toEqual([off!.aux(), off!.auxB()]);
});
```

  `surfaceProbe.test.ts`, on the same land column with ores on: for every solid voxel `surfaceProbe(...).state` equals T's block; at an ore the path is `['ores.<row>']` with that row's ore; elsewhere it is what the probe answers with ores off. After it, `c.solid`, `c.tags`, `c.water` and the scan of `surfaceProbeColumn` equal those with ores off. `crossSectionVoxels.test.ts`: `ruleSuffix(['ores.iron_upper'])` is `' · rule ores.iron_upper'`.
- [ ] **Step 2: See them fail** (typecheck, then the three files).
- [ ] **Step 3: The option.** `ambientGenOptions` reads `(globalThis as { wiGenOptions?: GenOptions }).wiGenOptions ?? GEN_OPTIONS_OFF`. Given options: `{ ...GEN_OPTIONS_OFF, ...options }`.
- [ ] **Step 4: `featureColumn`.** Move `writeSprings` out of `terrainStage.ts` into it, writing `c.solid`, `c.fluid`, `c.tags`. It runs `springsColumn` with today's arguments, writes the springs, then, if `ctx.options.ores`, `oresColumn(orePlanOf(ctx), cx, cz, c.solid, c.state, hotMask(c.biomes, HOT), marks)`. `springs` still returns the list that the stage reads later.
- [ ] **Step 5: T.** `terrainStage` builds one module-level `FeatureColumn` over its scratches and calls `featureColumn(ctx, FEATURES, SPRINGS, null)` where it called the two springs functions. `temperature` is a module `Float64Array(256)`, filled only when `ctx.options.lavaLakes`, with `readField(s, 'T', x, z)` as the surface scan reads it. `terrainSpringsDebug` stays.
- [ ] **Step 6: The probe.** `aquiferColumn`'s fluid and highest fluid go to two new arrays of `SurfaceProbeColumn`, not the module's. A new field `features` holds a `FeatureColumn`, its marks and a valid flag, made on first use. Only if `ores` or `lavaLakes` is on, `surfaceProbe` copies solid, tags, fluid and tops, runs `surfacePass` into its own `state`, computes the tops (`columnTops`, exported from `terrainStage.ts`) and calls `featureColumn` with marks. Then a mark 1 to 8 gives `{ state, path: ['ores.' + ORE_ROW_NAMES[m - 1]] }`; `MARK_LAVA_LAKE` gives `path: ['lavaLake']`, state air on the lava; a voxel not solid gives air and `[]`; else today's `reference.evaluate`. With both off, today's code path.
- [ ] **Step 7: Pass.** The three files, `springs`, `goldens.sp3a`, `goldens.sp7a`: every golden as before. Commit: `feat(gen): ores in the terrain stage, behind an option that is off (SP8b1 §4.2, §4.10)`

### Task 6: The lava-lake step

**Files:** Create `src/gen/fluids/lavaLakes.ts`, `test/unit/lavaLakes.test.ts`. Modify `unitShards.mjs`, `shards.test.ts`.

**Interfaces:** Consumes `FeatureColumn` (`import type`), the lake tables (4), `tEff` (`src/gen/surface/scan.ts`). Produces `lavaLakeDraw`, `lavaLakeCentres`, `lavaLakeColumn`.

- [ ] **Step 1: The tests first**, on columns made by hand. `flat({ level = 80, biome = 'desert', temperature = 1 })` is a `FeatureColumn` of solid stone up to `level` with four layers of sand, `top` = level, no fluid. `CHUNK` is the first `cx` ≥ 0 with `lavaLakeDraw(seed, cx, 0) < 1 / 57`.

| Test | Asserts |
|---|---|
| lays a lake | `true`; at least 16 lava cells at `level`, all `LAVA_SOURCE`, solid 0, tag 0, in cells 1 to 14 of both axes, in one piece; every column of lava 1 to 3 deep |
| sealed (Review Focus 4) | every lava voxel has a solid voxel below, and at its four sides a solid voxel or lava; again with a cave roof two blocks under the ground (solid 0 from `level − 3` down), on 40 chunks |
| opens no air | every voxel that stopped being solid holds lava |
| the tops | `top[p]` is the highest solid voxel and `topFluid[p]` is `level` on the lake's cells; unchanged elsewhere |
| rim and bed | `STONE` or `COBBLESTONE` right under and beside the lava, both found over 40 chunks |
| water near | one water voxel 2 cells from the outline: `false`, and all arrays **equal byte for byte** to before |
| biome | in `plains`, `jagged_peaks`, `snowy_slopes` and `volcano`: `false`. Half desert, half plains: no lava on a plains position |
| cold | `tEff` under `surface.snowline`: `false` |
| draw | over 40,000 chunks a share of 1/51 ± 0.002 under 1/51; `lavaLakeCentres` gives 16 numbers in [4, 12) |
| order | the same column again, after others: the same bytes |

- [ ] **Step 2: See them fail.**
- [ ] **Step 3: Port** `lavaLake` from the ice trial. Keep its draws and their order, disc sizes, depth, rim widths (150 and 70 of 255) and cobblestone share (60 of 255). Changes:
  - The first draw is the chunk's. An outline counts if it is under `LAVA_LAKE_CHANCE[biome] × LAVA_LAKES_AMOUNT` for the biome at its **own centre**; one that does not count still takes all its draws. Leave before any scan if the draw is over the greatest chance.
  - A cell also needs its own biome among the five and `tEff(c.temperature[p], top, lapse, lapseBase) >= snowline`. Drop `jagged_peaks`, `volcano`, `LAKE_STATS`, `TRIAL`.
  - `detCos` and `detSin` for `Math.cos` and `Math.sin`; a module `Float64Array(9)` for `discs`; loops for `D4.every`.
  - **Every check comes before the first write** (the trial can answer "no floor" after writing): the cells, the fluid near, a level above y −62. A deeper layer that is not sealed only makes that cell shallower.
  - `marks` gets `MARK_LAVA_LAKE` on lava, rim and bed.
- [ ] **Step 4: Commit:** `feat(gen): small sealed lava lakes on hot and rocky land (SP8b1 §4.7)`

### Task 7: Lakes in T; their real density; the light row

**Files:** Modify `src/gen/features/column.ts`, `src/core/params/featureTables.ts` (`LAVA_LAKE_CHANCE`), `test/bench/{gates,noise.bench}.ts`. Create `test/tools/lavaLakeRoom.ts`. Test: `test/unit/{lavaLakes,surfaceProbe,benchGates}.test.ts`.

**Interfaces:** Consumes `lavaLakeColumn`, `featureColumn`. Produces the final chances, the row `light.column.lake`, `UNRECORDED_ROWS`.

- [ ] **Step 1: Wire it.** In `featureColumn`, after the ores: `if (ctx.options.lavaLakes) lavaLakeColumn(ctx, c, marks);`.
- [ ] **Step 2: Read the room,** under `H`. `lavaLakeRoom.ts` takes, for seeds 42, 1 and 7 and each of the five biomes, 600 chunks that pass the draw and whose eight centres all lie in that biome (draw first, then `fillSurfaceBiomes`), and runs T with `{ lavaLakes: true }`. The draw does not know the terrain, so *room* = lakes laid ÷ chunks run. New chance = 0.00507 ÷ room (19.8 lakes a km² at 256 m² a chunk), written `1 / N` with N whole. Both go in the table's comment. A chance over 1/8 or a room under 3 %: stop and tell the controller.
- [ ] **Step 3: The tests in T.** The tool prints the first three chunks with a lake of each biome, and three on `floating_islands`; write them as literals. If it finds none there in 20,000 chunks, that test takes a hand-made floor one layer thick under the bed; say so.

| Test | Asserts |
|---|---|
| heightmaps | on 6 of those columns `worldSurfaceWG` and `oceanFloorWG` equal a scan of T's blocks and fluid from the top |
| no lake elsewhere | on those of the 7 `FIXTURES` columns of `surfaceProbe.test.ts` whose draw is over the greatest chance, T with lakes on equals T with them off |
| Review Focus 4 | T of the 5 × 5 round each `floating_islands` site, then `fillColumnD`: every lava voxel of the lake is sealed as in task 6, and the site's final fluid has no lava voxel that is neither the lake's nor in the same run with lakes off |
| spawn | `findSpawn` for seeds 1 to 10 gives `(x & 15, z & 15)` = (0, 0), outside cells 1 to 14 |
| probe | at a lava, a rim and a bed voxel of one site: path `['lavaLake']` |

- [ ] **Step 4: The bench row** in `BENCH_ROWS` after `'light.column.lava'` (51 → 52 rows; the slices from the end that start before it move by one), and `UNRECORDED_ROWS = ['light.column.lake']` as the frame says. It copies that row's job on 48 columns with a lake, 240 timed calls. After the clock check: `H env BENCH_ONLY=light.column.lava,light.column.lake npm run bench`: about 4 ms p50 for the lake (4.04 in the trial). 
- [ ] **Step 5: Commit:** `feat(gen): lava lakes in the terrain stage, their chances read again (SP8b1 §4.7)`

### Task 8: The generated-block layer

**Files:** Modify `src/world/store/{columnTable,api,store}.ts`, `test/harness/{fuzzWorker,tableFuzzWorker}.ts`, `test/integration/slabFuzz.test.ts`, the master (§2.3's record table and size line, `ColumnWriter`), `unitShards.mjs`, `shards.test.ts`. Create `test/unit/generatedBlocks.test.ts`. Test: `test/unit/columnTable.test.ts`, `test/arch/masterSpec.test.ts`.

**Interfaces:** The generated-fluid layer is the model in every way (`REC_GEN_FLUID`, `setGeneratedFluid`, `releaseGeneratedFluid`). Produces the store rows.

- [ ] **Step 1: The tests first**, for shared and plain stores, with `protoThenShare` and `settledFluid` of `store.test.ts` copied in. `iced()` is that fixture's section 5 with `ICE` at (1, 24, 1). `replaceBlocks` writes blocks **and** fluid, so D always sets both layers for a section it changes:

```ts
test('replaceBlocks then setGeneratedBlocks: generated() reads the new blocks, proto() the old', () => {
  const { d, base } = protoThenShare(s, 2, 2);
  d.replaceBlocks(5, iced(), settledFluid()); d.setGeneratedBlocks(5); d.setGeneratedFluid(5);
  const slot = ints[base + REC_GEN_BLOCKS + 5]!;
  expect(slot).toBe(ints[finalAt(base, 5) + FINAL_BLOCKS]);
  expect(s.blockPool.refcount(slot)).toBe(2);
  expect(ints[base + REC_GEN_BLOCK_MASK]).toBe(1 << 5);
  d.commit(2);
  expect(s.generated(2, 2)!.block(1, 24, 1)).toBe(ICE);
  expect(s.proto(2, 2)!.block(1, 24, 1)).not.toBe(ICE);
  expect(s.generated(2, 2)!.sectionBlocks(6)).toEqual(s.proto(2, 2)!.sectionBlocks(6));
});
```

  And: **a later edit** (`replaceBlocks(5, …)` again without the setters leaves `generated()` as it was); **the masks are apart** (fluid alone set in section 6: int 15 keeps only bit 5); **freed** (`freeColumn` returns the pools' used counts to those before the claim); **uniform** (a section of one block costs no slot). **Review Focus 3:** `reopenColumn(1)` after a stopped D leaves mask and layer, and the retry's `clearGeneratedFluid()` gives mask 0, entries −1, refcount 1 and `generated()` equal to the proto; a record freed and claimed by a column 64 chunks away starts with int 15 = 0 and 24 entries of −1; a slot released inside `enterRead` is not handed out again before `exitRead`.
- [ ] **Step 2: Move the pins.** `columnTable.test.ts`: 232 → 256 ints, `REC_GEN_BLOCKS + SECTIONS` is `RECORD_INTS`, a cleared record's int 15 is 0. `masterSpec.test.ts`: `[256, 1024, '4.2']`; the rows `| 15 | the generated-block mask …` and `| 232-255 | the generated-block layer (24 block entries; SP8b1) …`. Run → FAIL.
- [ ] **Step 3: The store.** `git diff 63b1a954 3342d9ee -- src/world/store/` is the whole change; take it without "Trial". `clearRecord` resets int 15 and the 24 entries. `api.ts` says: call it after `replaceBlocks`, with `setGeneratedFluid` for the same section; the reference survives later edits; `clearGeneratedFluid` releases it.
- [ ] **Step 4: The fuzz.** `fuzzWorker.ts`: an op `genBlocks` in `FUZZ_COUNTS`: `setFinal` or `shareFinal` a section, then `setGeneratedBlocks(sy)`, through `tracked` with the layer's position (`base + REC_GEN_BLOCKS + sy`, pool 0) among `pos` and `shares`; `allPos` lists the 24 positions. `slabFuzz.test.ts` adds `blocks` for each entry of the layer to its expected refcounts. `tableFuzzWorker.ts`, in `columnSend`: `setGeneratedBlocks(sy)` after each `shareFinal`. 
- [ ] **Step 5: Pass.** `generatedBlocks`, `columnTable`, `store`, `storeReopen`, `shards`; `H npx vitest run --project integration --project integration-serial test/integration/slabFuzz.test.ts test/integration/columnTableFuzz.test.ts`. Commit: `feat(store): a generated-block layer beside the fluid one, 256 ints a record (SP8b1 §4.5)`

### Task 9a: The region cache's format 7

**Files:** Modify `test/harness/cache.ts`, the master's cache paragraph (M:1499) and its pin. Test: `test/unit/regionCache.test.ts`.

**Interfaces:** Consumes `setGeneratedBlocks` (8). Produces `REGION_CACHE_FORMAT = 7`, `RegionCacheHeader.features`.

- [ ] **Step 1: The tests first.** The header is 48 bytes, `features` a `u32` at offset 44, joined to the key's text after `upTo`; two headers that differ only in it have two paths, and a dump under one is a miss for the other. **Round trip:** a column written by hand (T with water; D's `replaceBlocks` with `ICE` in one section, `OBSIDIAN` in another, a third uniform ice, both setters on each; one section with settled fluid only; `commit(2)`): after `encodeRegionDump`, `parseRegionDump`, `rebuildRegion` the final and `generated()` blocks and fluid are equal in all 24 sections, both masks and versions equal, and the layer's entry is the final's slot. **Two refusals** in `encodeRegionDump`, both `/generated-block layer/`: a final blocks entry that is neither the proto's nor the layer's, and a section in the block mask that is not in the fluid mask.
- [ ] **Step 2: See them fail.**
- [ ] **Step 3: The format.** `columnBase` compares the final blocks with the layer's entry where int 15's bit is set, as it does for fluid. Per column, right after the settled fluid sections: for each section in the block mask (0 below Decorated), an `i32` descriptor and, if it is ≥ 0, the 8,192 bytes. `parseRegionDump` refuses a mask over 24 bits or a uniform state outside 0 to 65,535. `rebuildRegion`, for such a section, calls `replaceBlocks` with its blocks and settled fluid, then both setters, in place of `replaceFluid`; its final check compares int 15.
- [ ] **Step 4: Commit.** The master's paragraph gains: "Format 7 adds the generated-block layer's sections and the features word (amended by SP8b1)." Commit: `test(harness): region cache format 7 holds generated blocks (SP8b1 §4.5)`

### Task 9b: `SP8B1=1` in every test context

**Files:** Create `test/harness/{genOptions,genOptionsSetup}.ts`. Modify `test/harness/{region,regionWorker,caveRegionWorker,surfaceScatterWorker,nodeWorker,goldens}.ts`, `vitest.config.ts`. Test: `test/unit/regionHarness.test.ts`.

**Interfaces:** Consumes `GenOptions`, `ambientGenOptions` (5), the features word (9a). Produces the rows "9b" of the interface table.

- [ ] **Step 1: The test first:** a 2 × 2 region to T with `options: { ores: true }`, in one thread and in two workers: equal hashes, different from the region with `options: {}`. And a worker built with `buildNodeTaskWorker(dir, { options: GEN_OPTIONS_ON })` reads `ambientGenOptions()` as on. Run → FAIL.
- [ ] **Step 2: `genOptions.ts`** as in the interface table, `SP8B1_ON = process.env.SP8B1 === '1'`. `SP8B1_GOLDENS`: `sp3a.region.T.{default,large_biomes}`, `sp3e.region.T.{amplified,archipelago,floating_islands}`, `sp6a.region.T.caves`, `sp6b.region.T.biomes`, `sp7a.region.D.water`; `expectGolden` returns at once for these when `SP8B1_ON`.
- [ ] **Step 3: The ways in.** `genOptionsSetup.ts` sets `globalThis.wiGenOptions = GEN_OPTIONS_ON` when `SP8B1_ON`; it is in `setupFiles` of **every** project of `vitest.config.ts`, the metric tiers and the bench included. Worker threads do not run it, so each harness worker that makes a context (`regionWorker`, `caveRegionWorker`, `surfaceScatterWorker`) imports it first, and `buildNodeTaskWorker`'s wrapper sets the global before the handler is made: to `opts.options`, else to all on under `SP8B1=1`.
- [ ] **Step 4: `genRegion`** uses `{ ...GEN_OPTIONS_OFF, ...o.options }` when given, else the ambient option, and puts it in the attach message, in every context and, by `featuresOf`, in the cache header. Kept contexts are keyed by option too.
- [ ] **Step 5: Pass.** `regionHarness`, `regionCache`, `shards`; what `select.ts` lists, with the option off: nothing changes. Commit: `test(harness): SP8B1=1 turns the new steps on (SP8b1 §4.11)`

### Task 9c: The tests that expected plain rock

**Files:** Modify only test files that fail in Step 1.

**Interfaces:** Consumes `pick`, `ctxFor`'s options.

- [ ] **Step 1: The suite with it on.** `H env SP8B1=1 npm test -- --maxWorkers=6`. Only ores and lakes do anything yet. About 45 tests fail (D §6); write the list.
- [ ] **Step 2: Mend each.** A test about something else gets a context with options `{}`; one about T's output or the option's default gets `pick(off, on)`. Never delete an assertion. A failure that a later task owns goes on the controller's list by file and test name. With more than 15 left after 25 minutes, commit and hand the list over as 9d.
- [ ] **Step 3: Pass.** Each touched file with the option off and on. Commit: `test: the suite passes with ores and lakes in the ground (SP8b1 §6)`

---

**The contact rule** (tasks 10a to 14), decided for all voxels on the state at the start of a round; a voxel both fluids reach counts as lava:

| Voxel | Becomes |
|---|---|
| a lava source with water above it or on one of its four sides | `OBSIDIAN` |
| other lava with water above or on a side | `COBBLESTONE` |
| water right below lava that does not itself turn in this round | `STONE` |

Round 0 is the pairs that touch **in the protos**: they are rock before the first settle. A round lays the rock, then the fluids settle again round it, until nothing touches. Round 0 after the first settle would give another world: 10a's corridor tells them apart.

### Task 10a: The settle turns contacts to rock, in rounds

**Files:** Modify `src/gen/fluids/settle.ts` (class `Scratch`, `settleWindow`), `unitShards.mjs`, `test/unit/shards.test.ts`. Create `test/unit/contactRounds.test.ts`.

**Interfaces:** Consumes `settleSeeds`, `runAllowed`, `Scratch.slotOf`, `VALUE_DRY`, `VALUE_SOURCE` (same file); `ProtoWorld`, `randomProtoWorld` (`test/harness/protoWorld.ts`). Produces `SettleContacts`, `createSettleContacts`, `settleWindow`'s last parameter:
- `preset`: key, state, key, state, … put in by the caller (round 0). `rocks`: key → state, preset included, cleared by the call. `rounds`: settles run, 1 when nothing touched.
- Key = `((y + 64)·W + (z − z0))·W + (x − x0)` of the window. The caller's `src.block` must answer `rocks` first. A rock voxel gets no call of the sink: the caller lays it, with fluid 0.

- [ ] **Step 1: The hand cases.** `box()` is solid rock.

```ts
const box = () => new ProtoWorld(-8, -8, 16, 0, 8, () => STONE);
const rocked = (w: ProtoWorld, c: SettleContacts): SettleSource => ({
  x0: w.x0, z0: w.z0, x1: w.x1, z1: w.z1,
  block: (x, y, z) => c.rocks.get(w.key(x, y, z)) ?? w.block(x, y, z),
  fluid: (x, y, z) => w.fluid(x, y, z), cave: (x, y, z) => w.cave(x, y, z),
});
function run(w: ProtoWorld, o: { preset?: number[]; seeds?: Int32Array; popOrder?: number; stop?: () => boolean } = {}) {
  const c = createSettleContacts(); c.preset.push(...(o.preset ?? []));
  const s = createSettleScratch(); s.popOrder = o.popOrder ?? 0;
  const set = new Map<number, number>(); const seeds = o.seeds ?? w.seeds();
  const visits = settleWindow(rocked(w, c), seeds, seeds.length, Int32Array.of(w.x0, w.z0, w.x1, w.z1),
    { set: (x, y, z, b) => { set.set(w.key(x, y, z), b); } }, s, o.stop ?? (() => false), FLUID_MODE, null, 0, null, null, c);
  return { c, set, visits };
}
```

| Test: voxels (x, y, 0) opened in `box()` | `rocks` |
|---|---|
| water falls on a lava source: lava source (0,2), air (0,3), water source (0,4) | (0,2) `OBSIDIAN`; `rounds` 2 |
| flows meet: lava source (0,2), air (1,2), (2,2), water source (3,2) | (2,2) `COBBLESTONE`; (1,2) holds lava; the sink never names (2,2) |
| lava falls on water: water source (0,2), air (0,3), lava source (0,4) | (0,2) `STONE` |
| lava that turns leaves the water below: the same, and water source (1,3) | (0,3) `COBBLESTONE` only |
| a preset pair no seed reaches: lava source (0,2), water source (1,2), preset (0,2) `OBSIDIAN`, no seeds | that one; `rounds` 1, visits 0 |
| **the corridor:** water source (4,2), lava source (3,2), air (2,2), (1,2), (0,2), water source (−1,2), preset (3,2) `OBSIDIAN` | (3,2) `OBSIDIAN` **only**; water at x 0, 1 and 2; `rounds` 1 |

- [ ] **Step 2: The comparison by hand.** `byHand(w, preset)` in the test: start with the preset's rock; call `settleWindow` over `rocked(w, c)` with `contacts` null and collect the sink; merge it over the proto bytes (0 at rocks); apply the rule over **every** voxel of the window, outside reading dry; add the rocks; repeat until none is new. It returns `{ rocks, bytes, rounds }`, `bytes` being the last settle's sink. Then, for seeds 1 to 60 of `randomProtoWorld` with both fluids, with the touching proto pairs as preset in every second seed, and pop orders 0, `seed × 1000 + 1`, `seed × 1000 + 2`: rocks, rounds and sink equal `byHand`'s (maps sorted by key), no byte has bit 6, and all rocks together number over 100.
- [ ] **Step 3: Three guards.** (a) `contacts` null: visits, sink calls and their order equal a call without the argument, on 20 random worlds. (b) `stop` true at its k-th poll, for each k until a run completes: returns −1 and the sink got no call. (c) With `springs` holding one spring that turns to rock, the flow sink never names its voxel, and every named voxel is wet at the end.
- [ ] **Step 4: See it fail:** `createSettleContacts is not a function`.
- [ ] **Step 5: Implement.** Port `converge`, `mergedAt` and `findRocks` from `rounds.patch`. `Scratch` holds `contacts: SettleContacts | null` in place of the flags and the `OBS/COB/STO` fields; the block states come through top-level aliases; the closures of `findRocks` (`at`, `wet`, `lavaAt`) become functions or methods, so nothing is allocated per voxel; one `FOUND` is reused. `settleWindow` clears `rocks`, sets `rounds = 1`, and `converge` lays `preset` first. When `runAllowed` says that the edge read outside, clear the rocks, set `rounds = 1` and converge again **from the preset**. Set `sc.contacts` to null before returning.
- [ ] **Step 6: Prove it.** The new file, `settle`, `shards`; no golden changes. Commit: `feat(sp8b1): the settle turns contacts to rock in rounds`

### Task 10b: Contacts in D

**Files:** Modify `src/gen/pipeline/decorateStage.ts` (`SOURCE.block`, `ColumnSeeds`, `settle`, `decorateStage`, `STATS`), `test/bench/{noise.bench,gates}.ts`. Test: `test/unit/{decorateStage,benchGates}.test.ts`.

**Interfaces:** Consumes 10a's names, `ctx.options.contacts`, the store's layer (8). Produces `place`, `decorateStatsInto`'s [7] and [8], the row `decorate.column.contacts`.

- [ ] **Step 1: The tests.** Give `runD` a last parameter `c: GenContext = ctx`; `ctxRock` is the file's context with `{ contacts: true }`. Worlds are `STONE << 8` but for the voxels named; `L` is `(AIR << 8) | LAVA_SOURCE`, `W` is `(AIR << 8) | WATER_SOURCE`, places are (x − X0, y, z − Z0).

| Test | Voxels | In the final set **and** in `store.generated` |
|---|---|---|
| inside one column | L (4,50,4), W (5,50,4) | (4,50,4) `OBSIDIAN << 8`; W unchanged; stats [7] = 1, [8] = 1 |
| over the +x border | L (15,50,4), W (16,50,4) | (15,50,4) obsidian |
| over the +z border | L (4,50,15), W (4,50,16) | (4,50,15) obsidian |
| K holds only the water | L (−1,50,4), W (0,50,4) | K unchanged, [8] = 0 |
| water over lava, two sections | L (4,47,4), W (4,48,4) | (4,47,4) obsidian |
| lava over water, two sections | L (4,48,4), W (4,47,4) | (4,47,4) `STONE << 8`; lava stays |
| **border and below** | L (15,50,4), W (16,50,4), W (15,49,4) | (15,50,4) obsidian; **(15,49,4) still W** |

  The last fails with the trial's code.
- [ ] **Step 2: The store and option tests.**
  - Option off: on the "inside" world, bytes, `generated` and slot count equal today's, and the block mask is 0.
  - The memo tests (65 lists a run, 51 hits) stay; contact pair lists are not counted.
  - **Review Focus 3.** Copy "a stop at each of the polls writes nothing" with `ctxRock` on "border and below": after each stopped run `finalState` is as before and the block mask is 0; then one full D equals a fresh store's. Then run D with contacts, reopen the column and run D with `ctx`: mask 0, and the used slot count equals a fresh store's.
  - Neighbours agree: D of the 3 × 3 columns round C1 in row order and in reverse gives the same `finalBlocks` for each; the sum of [8] is above 0.
  - No entry of a column's reveal table names a contact rock.
- [ ] **Step 3: See them fail:** obsidian expected, lava found.
- [ ] **Step 4: Port from `rounds.patch`:** the lookup of the rocks at the head of `SOURCE.block`, `TY`, `hasLava`, `pairsIn`, `pairsAcross`, `addPairs`, `presetPairs`, `placeRocks`; from the ice trial `place` with its scratch `PLACED`, `PLACED_IN` and their reset for each column. Leave out `HALO`, `contacts()`, `D_STATS`, `TRIAL`. The pair lists live in `ColumnSeeds` under its stamps, made only when contacts are on. `STATS` grows from 7 to **11** entries now; a write past a typed array's end is lost in silence.
- [ ] **Step 5: Mend the border fault.** `pairsIn` records *every* lava voxel with water below as a stone candidate, also when it has water beside. `presetPairs` runs twice over the 25 columns: first all obsidian of `pairsIn` and `pairsAcross`; then each stone candidate, only if the lava above it (`key + WIDTH²`) is not among them.
- [ ] **Step 6: The order in `decorateStage`.** Clear the rocks **before** `findSprings` (it reads `SOURCE.block`). After the settle drop from `springs` each key found in `rocks`. Then `placeRocks`, tint, sections, reveal, the rest as now; `rocks` is cleared in `finally`. A placed section writes `replaceBlocks(sy, …)`, `setGeneratedBlocks(sy)`, `setGeneratedFluid(sy)`; any other as today.
- [ ] **Step 7: Prove it.** The file, `settle`, `contactRounds` → pass.
- [ ] **Step 8: The bench row,** right after `decorate.column`, in `UNRECORDED_ROWS` too; correct `benchGates.test.ts`. Built like `decorate.column`: seed 42, amplified, `{ contacts: true }`, the 64 columns from (−40, −8) to (−33, −1). Log p50, p90, p99, the greatest [7], the sum of [8]. No gate yet. After the clock check: `H env BENCH_ONLY=decorate.column,decorate.column.contacts npm run bench`: `decorate.column` p50 ≤ 1.47 ms; the new row near p50 9.4, p99 99 ms, 710 rocks, 10 rounds.
- [ ] **Step 9: Confirm the sites.** A throwaway script lists, for C1, C42 and C7, the columns with [8] > 0 in the 12 × 12 window that holds the site. A centre needs rock in its 3 × 3, a 6 × 6 corner in its window. If one fails, correct the frame's table in this commit.
- [ ] **Step 10: Commit:** `feat(sp8b1): D lays contact rock and keeps it as generated`

### Task 11: The rounds' time

**Files:** Modify `src/gen/fluids/settle.ts` (`Scratch`, `converge`, `findRocks`; new `repair`), `test/bench/gates.ts`. Test: `test/unit/{contactRounds,benchGates}.test.ts`. `decorateStage.ts` only if a reading asks for it.

**Interfaces:** Results are the same to the byte. Produces `DECORATE_CONTACTS_P99_MAX_MS = 8` in `gates.ts`.

In the heavy window one plain settle already takes 6.8 ms at p99. **No cap on the rounds:** it would leave lava touching water.

- [ ] **Step 1: Strengthen the check first.** The `byHand` test takes 300 seeds, one or two springs in half of them, and compares the flow sink. It passes now and after each step below.
- [ ] **Step 2: Lever A, look only where something changed.** Skip the search when the window's entries hold only one fluid. From round 2 on search only from entries written in that round. Read the bench row.
- [ ] **Step 3: Lever B, repair instead of settling again.** `repair(newRocks)` in `Scratch`, for each fluid by itself:
  1. *Old offers.* With the new rock **not yet** solid, collect the emitters: wet entries whose `ruleOffers` can read a new rock (the reach `wakeSet` uses in `src/sim/localFlow.ts`).
  2. *Delete.* Queue the entries at the new rocks and every voxel whose value equals an old offer of a collected emitter. For each deleted voxel queue every voxel whose value equals an old offer of it. Proto sources outside the rock are never deleted. A deleted value becomes `VALUE_DRY`, its flags cleared.
  3. *Put the rock in.*
  4. *Derive again.* Queue the collected emitters that still stand and every standing neighbour of a deleted voxel, then run `fixedPoint`.

  An emitter that stands must run again: rock can turn its flow.
- [ ] **Step 4: The two phases.** With springs, a voxel's flow is new if it is wet in phase 2 and was dry in phase 1. Keep phase 1's values in arrays beside `vW` and `vL` and repair both sets each round, never a full two-phase settle at the end. `runAllowed` and `allowedTouch` stay in every round, before its rock is laid (D §4.8, step 4): they overwrite the tables, so a repair needs the round's sure values back first. The restart from the preset stays.
- [ ] **Step 5: Measure,** with `contactRounds`, `settle` and `decorateStage` passing, after the clock check, twice, as in 10b's Step 8.
  - Both p99 ≤ 8 ms and `decorate.column` p50 ≤ 1.47 ms: gate the row (8.0 passes, 8.01 fails) and go on.
  - Else **stop.** Commit what is correct and faster, write no gate, and report p50, p90, p99 off and on, and what the mean adds to generating an amplified area. **The user chooses:** accept that time (the gate takes the bound they accept), or leave contacts out.
- [ ] **Step 6: Commit:** `perf(sp8b1): the rounds settle again only what the rock reaches`

**If the user leaves contacts out:**

- 12a, 12b: only `windowedDecorate` and `referenceDecorate`, as frames for the ice; no rounds, `rockedView` or `wholeDecorate`.
- 13: Step 4 and `StoreSimOptions.options` only. 14 stays: its fault is there without contacts.
- 15, 16b, 17, 19b: their contact cases and windows fall away. 18 falls away; `naturalContact` stays.
- 19c, 20a, 21: no `A2.contacts` metric, no change to the contact and edge windows, no `contactRock` link.
- 23a **deletes** the contacts' code, tests and bench row in place of switching them on.
- `A2.contacts` stays parked, at the part the user names; the master's lines on contacts (M:901, 919-921, 1585) and the backlog name that part.

### Task 12a: The slow reference, contacts included

**Files:** Modify `test/harness/refs.ts`, `test/harness/seams.ts`. Test: `test/unit/refsSettle.test.ts`.

**Interfaces:** Consumes `referenceSettle`, `referenceSettleKey`, `wholeSettle`. Produces `referenceDecorate`, `windowedDecorate`, `rockedView`, `wholeDecorate`. The contact rule is written anew here, in plain loops, not taken from `gen/`.

- [ ] **Step 1: The tests.** With `{ contacts: true }`:
  - options off: `referenceDecorate` is `referenceSettle` (`bytes` equal, `blocks` empty) on a 7 × 7 region;
  - **the corridor of 10a** as a hand-made view: only (3, 2, 0) obsidian, water at x 0 to 2;
  - D equals the reference: 7 × 7 regions centred on C1, C42 and C7, the inner 3 × 3 compared by `windowedDecorate` with radius 2 and `settleFarOf(ctx)`: every voxel's final `(block << 8) | fluid`; more than 20 rocks in all;
  - `wholeDecorate`: no lava voxel of its result touches water; off, it is `wholeSettle`; on C1's region it equals `referenceDecorate` over the full view with `far` null.
- [ ] **Step 2: See them fail:** `H npx vitest run --project unit test/unit/refsSettle.test.ts`.
- [ ] **Step 3: `rockedView`:** `{ ...view, store }`, where `store.proto(cx, cz)` answers the rock's state with fluid 0 at `rocks`' keys, in `block`, `fluid`, `sectionBlocks` and `sectionFluid` (copy a touched section once). `store` is `Object.create(view.store)` with `proto` replaced; if a reader loses `this`, wrap that method. The present references then run over it unchanged.
- [ ] **Step 4: `referenceDecorate`.** **Round 0:** apply the rule to the protos alone and lay those rocks. Then loop: settle the whole view over `rockedView(view, rocks)`; find contacts over **all** voxels, reading outside as dry; add them; stop when none is new. `bytes` and `blocks` hold only `box`, and only what differs from the proto (fluid 0 at a rock that held fluid). `windowedDecorate` cuts the view as `windowedReference` does and keeps `lastFixedPoints` as it does.
- [ ] **Step 5: `wholeDecorate`.** Port `wholeSettleRock` from `rounds.patch` with its round 0, typed, the state kept with each rock.
- [ ] **Step 6: Commit:** `test(sp8b1): the slow reference settles in rounds too`

### Task 12b: `DT1`, `F4`, the seams and `restState` on it

**Files:** Modify `test/harness/caveRegionWorker.ts` (`measureF4`, `measureSeams`, `measureRegionSeams`), `test/harness/restState.ts` (`restState`), `test/metrics/region.metric.ts` (`measureSettle`). Test: the metrics below, `test/unit/cavesMetric.test.ts`.

**Interfaces:** Consumes 12a. Each user takes `ctx.options` or `ambientGenOptions()`.

- [ ] **Step 1: `measureSettle`.** With every option off, as today. Else `windowedDecorate` in place of `windowedReference` (`settleReference` counts its fluid byte) and `referenceDecorate` in place of the whole `referenceSettle`.
- [ ] **Step 2: `measureF4`.** `finalBytes` the same way. For the replay and origins (`arrivalMismatch`, `standingAnimated`), when the view has rocks, a second `settleRegion` over the rocked view, without the springs that turned to rock.
- [ ] **Step 3: The seams.** `measureSeams`, `measureRegionSeams` and `restState` take `wholeDecorate`, and `seamCount` over the rocked view: else a rock reads as an open dry voxel. Where the final block is `ICE`, `measureSeams` reads the proto byte (for 15: the whole settle knows no ice).
- [ ] **Step 4: Prove it.** `H npx vitest run --project metrics-quick --maxWorkers=6 test/metrics/region.metric.ts`, then with `env SP8B1=1`: `DT1.settleReference` 0 in both. With it on **one test is red**, "each SETTLE_WINDOWS entry still holds its feature" (no contact is left to hold): it goes on the controller's list for 20a. `H env SP8B1=1 npx vitest run --project metrics-quick --maxWorkers=6 test/metrics/caves.metric.ts -t F4` → `finalBytes`, `arrivalMismatch`, `standingAnimated` 0.
- [ ] **Step 5: Commit:** `test(sp8b1): DT1, F4, the seams and the rest state know contact rock`

### Task 13: Permanence after the contacts

**Files:** Modify `src/sim/simReader.ts` (`standingProto`), `test/harness/restState.ts` (`standingSection`, `randomEdits`), `test/harness/caveRegionWorker.ts` (`measurePermanence`), `test/harness/simScenarios.ts` (`StoreSimOptions`, `storeSimRunOf`), `test/harness/permanenceRef.ts`. Test: `test/unit/{simReader,water}.test.ts`.

**Interfaces:** Consumes 12a's names. Produces `standingProto`'s new rule, `StoreSimOptions.options`.

- [ ] **Step 1: The test:** a `SimAccess` whose proto at (0, 4, 0) is a water source and whose generated value there is `OBSIDIAN << 8`.

```ts
expect(standingProto(a, AIR << 8, 0, 4, 0)).toBe(NO_FLUID);                 // dug: no source comes back
expect(standingProto(a, OBSIDIAN << 8, 0, 4, 0)).toBe(NO_FLUID);            // untouched
```

  Today the first gives `WATER_SOURCE`: broken rock would turn into endless water or lava.
- [ ] **Step 2: See it fail, then write it:** after reading `g`, `if (g < 0 || !PASSABLE(g >>> 8, MODES)) return DRY;`. `simReader`, `fluidStep`, `drainMap` pass.
- [ ] **Step 3: The same rule in `standingSection`:** a voxel stands only if the generated section's block is passable; keep the uniform short cut when it is a passable number.
- [ ] **Step 4: `randomEdits`.** Once lava reacts, an open step can change the block under the next edit, which is then refused. Before reading `v`: `sum.changed += run.sim.closeStep();`. With the option off the drawn edits stay.
- [ ] **Step 5: `measurePermanence`.** With contacts on, its settled bytes are `store.generated`'s and its reference view is `rockedView`; the sources stay the raw protos'. `permanenceRef.ts` changes only where it reads a fluid at a rock voxel.
- [ ] **Step 6: The contact mark** needs no new rule. In `water.test.ts`, 9 × 9 columns round C1, contacts on: for every water voxel with contact rock within one voxel `classOf` equals `permanenceReference`; at least 20 compared. `besideContact` stays.
- [ ] **Step 7: The rest audits,** one at a time: `H env SP8B1=1 npx vitest run --project metrics-quick --maxWorkers=6 test/metrics/fluidSim.metric.ts -t restState` (`amplified`), then `--project metrics-full` (four sites); `test/metrics/.out/F1.restPhases.json`. Expected: `offSeam`, `stoppedShort`, `sourceless` 0; `weaker` 0 but for task 14's voxel; writes at the wake near 0, 236, 305 and 17,554. `offSeam` not 0 is a fault of 10b or 12a: stop. Then `… caves.metric.ts -t A2` → its permanence parts 0.
- [ ] **Step 8: Commit:** `feat(sp8b1): a source under contact rock no longer stands`

### Task 14: The runtime's weak voxel

**Files:** Modify `src/sim/localFlow.ts` or, if the cause is there, `src/sim/fluidSim.ts`; `test/harness/restState.ts` (`restState(site, workerDir, editsSeed = 777)`). Test: `test/unit/fluidStep.test.ts`. In the way out: `docs/backlog.md`.

**Interfaces:** Consumes `StoreSimOptions.options` (13).

**The fault, there before contacts.** Seed 42, `default`. A click breaks the stone at (537, 59, 117). After 16 ticks all is at rest, but (537, 60, 117) keeps byte 20 (level 4), while the falling water at (538, 60, 117) should give it 17 (level 1). (537, 59, 117) ends at 24; (538, 60, 118) goes from 20 to 0.

- [ ] **Step 1: Make it again,** outside the commit, as `mend2.metric.ts` of `rounds.patch`: `storeSimRunOf({ seed: '42', profile: 'default', cx0: 27, cz0: 1, w: 14, h: 13, workerDir: 'weak', disc: null, drying: null, cache: false })`, one `looseFluid` click, ticks until nothing is pending.
- [ ] **Step 2: Find the cause.** At rest print value, `classOf`, `offer` and `held` for (537,60,117) and its givers (538,60,117), (538,61,117), (538,61,116), (538,61,115), (538,62,115); log whether it is evaluated after (537,59,117) opened. Suspects, in order: `heldNow` answers "held" for (538,60,117), so `offer` skips it; one class of the chain is wrong; the voxel is never evaluated again. Write the cause down before changing anything.
- [ ] **Step 3: The failing test** `a level flow beside a fall takes its offer when the floor under it opens`: a `simWorld` with the box x 534…542, y 58…63, z 113…119 as rows of literals (`m3/stream.txt` has most), classes permanent, the click, `runRounds` to rest; (537,60,117) = `(AIR << 8) | 17`. It fails with 20; if the box is too small to fail, take the chain up to its source.
- [ ] **Step 4: Mend it where the cause is,** by the smallest change of the rule, and correct the function's doc. If "held" works as SP7f's design wrote it, **stop and tell the controller**.
- [ ] **Step 5: Prove it.** The new test, `fluidStep`, `fluidSim`, the `localFlow` tests. Then `restState` on site `default` with edit seeds 777 and 1 to 5, contacts on and off, from a file not committed: `weaker` 0 and `stoppedShort` 0 in all twelve.
- [ ] **Step 6: The way out,** when the time is up and step 5 is not clean. Site `default` takes a written list of 250 `[x, y, z, ticks]` that omits the edits that meet the fault; the fault, its place and its cause go in `docs/backlog.md`; tell the controller; the exit says it.
- [ ] **Step 7: Commit:** `fix(sp8b1): a flow takes the offer of a fall beside it` (way out: `test(sp8b1): the rest edits are a written list; backlog the weak voxel`)

### Task 15: Ice in D

**Files:** Create `src/gen/features/freeze.ts`, `test/unit/freeze.test.ts`. Modify `src/gen/column/tintSampler.ts`, `src/gen/pipeline/decorateStage.ts` (new `freeze`, `feeds`), `test/harness/refs.ts` (`referenceDecorate`), `unitShards.mjs`, `test/unit/shards.test.ts`.

**Interfaces:** Consumes `place` (10b), `referenceDecorate` (12a), `tEff(t, y, lapse, lapseBase)` (`src/gen/surface/scan.ts`), `ctx.noise.get('surface.noises.patch')!.z2(x, z)`. Produces `freezes`, `writeTint`'s temperatures, stats [9] and [10].

**Open tops.** A source stays water if a dry voxel that fluid can enter lies below it or beside it, read in **the protos with the contact rocks laid over them**: a neighbour that became rock is closed. D, the reference and the tests use this reading.

- [ ] **Step 1: The rule's test,** snow line −0.6; (tEff, patch, hash) → freezes. True: (−0.625, 1, 0.999), (−0.601, −1, 0), (−0.62, 1, 0.5), (−0.61, 0, 0.5). False: (−0.6, −1, 0), (−0.5, −1, 0), (−0.601, 1, 0.5), (−0.609, 0, 0.5).
- [ ] **Step 2: The tests on real columns,** 5 × 5 regions with `{ ice: true }`, seed 42: sea (170, −185), river (68, −441), lakes (144, 422), (145, 456).
  - Sea: the centre column has ice, all of it at y 63; block `ICE`, fluid 0; `store.generated` says the same.
  - Every ice voxel: the proto holds `WATER_SOURCE`, all above is dry air, T_eff < −0.6.
  - Every top source left as water where `freezes` says true has an open side by the reading above; over the two lakes [10] sums above 0. By hand: a cold top source whose only dry neighbour becomes contact rock **freezes**.
  - D equals `referenceDecorate(view, box, options, null, settleFarOf(ctx), ctx)` on the four centre columns, with `{ ice: true }` and with `{ ice: true, contacts: true }`.
  - Two neighbours in either order give the same final blocks. MOTION_BLOCKING and WORLD_SURFACE stand on the ice.
  - Option off: the four columns' bytes are today's.
- [ ] **Step 3: Review Focus 2.** On the sea column and on C1 with contacts: D once; then D again with a diff that puts a stone roof ten blocks above the water over all 256 positions, one ice as stone, one contact rock as air. Every value of `store.generated` is the same in both. An untouched ice voxel has `entryFor(current, generated, false) === NO_ENTRY`.
- [ ] **Step 4: See them fail,** under `H`: module not found.
- [ ] **Step 5: `freeze.ts`,** its two numbers private (`gen/` exports none):

```ts
const ICE_EDGE = 0.024, ICE_WOBBLE = 0.012;
export function freezes(tEff: number, snowline: number, patch: number, hash: number): boolean {
  if (tEff >= snowline) return false;
  if (tEff < snowline - ICE_EDGE) return true;
  return tEff + ICE_WOBBLE * Math.max(0, 0.6 * patch + 0.8 + 0.3 * (hash - 0.5)) < snowline;
}
```

- [ ] **Step 6: Port** the last parameter of `writeTint` (with null nothing is computed for it; the tint bytes do not change), then `freeze` and `feeds`, from the ice trial, using `freezes`, without `TRIAL` and `D_STATS`; noise and hash are read only inside the edge band; `hash = hash2(deriveSeed(ctx.seed, 'freeze'), x, z) * 2 ** -32`. Keep the early way out for warm columns. `freeze` runs if `ctx.options.ice`, after the tint and before the sections are written; it reads settled values with the rocks laid, never the player's edits.
- [ ] **Step 7: The reference's ice** in `refs.ts`, its own plain code: scan each column of `box` from the top for the first voxel not dry air and apply D §4.4 written out again; the temperature is the climate sample as the surface scan reads it. It throws if `options.ice` and `ctx` is null.
- [ ] **Step 8: Prove it.** `freeze`, `decorateStage`, `refsSettle`, `shards`. After the clock check `H env BENCH_ONLY=decorate.column,decorate.tint npm run bench`: `decorate.column` p50 ≤ 1.47 ms. Commit: `feat(sp8b1): cold open water freezes in D`

### Task 16a: Broken ice, what the simulation reads

**The rule for 16a and 16b.** For the simulation the voxel's generated value is the water; for saving it is the ice. So broken ice is a normal edit, and ice put back removes it.

**Files:** Create `src/sim/underIce.ts`, `test/unit/brokenIce.test.ts`. Modify `src/sim/simAccess.ts` (`generated`, `generatedLayer`), `src/workers/simHandler.ts` (`currentClass`), `test/harness/restState.ts` (`standingSection`, `standingWorld`), `unitShards.mjs`, `test/unit/shards.test.ts`.

**Interfaces:** Consumes `standingProto` (13), ice in regions (15). Produces `underIce`.

- [ ] **Step 1: The tests.**

```ts
const W = (AIR << 8) | WATER_SOURCE;
expect(underIce(ICE << 8, WATER_SOURCE)).toBe(W);
expect(underIce(ICE << 8, NO_FLUID)).toBe(ICE << 8);
expect(underIce(STONE << 8, WATER_SOURCE)).toBe(STONE << 8);
expect(underIce(W, WATER_SOURCE)).toBe(W);
expect(underIce(-1, WATER_SOURCE)).toBe(-1);
```

  On the frozen sea (seed 42, (170, −185), `{ ice: true }`): `SimAccess.generated` and `generatedLayer` give `W` at an ice voxel, `store.generated` gives `ICE << 8`; `drainCell(W, underIce(ICE << 8, WATER_SOURCE), none, 0, 0, 0)` has the bits of `drainCell(W, W, none, 0, 0, 0)`; with one voxel set to `W` by an exact edit, its entry is `W` (not `NO_ENTRY`), `standingProto` there is `WATER_SOURCE`, and the rest audit finds no fault.
- [ ] **Step 2: See them fail,** under `H`.
- [ ] **Step 3: Write it** and use it where the simulation reads:
  - `SimAccess.generated`: read the proto byte only when the block is `ICE`. `generatedLayer`: after `layerOf`; skip the pass when the section's blocks are one number other than `ICE`.
  - `currentClass`, and its twin in `standingWorld`, over `generatedAt`. `standingSection`: where the generated block is `ICE` over proto fluid, the voxel stands if the final fluid is the proto's.
  - **Not** in `simAccess.ts`'s commit, nor any call of `entryFor`: they get the raw value. Else a broken voxel would lose its entry and be ice again after a reload.
- [ ] **Step 4: Prove it.** `brokenIce`, `fluidStep`, `simReader`, `drainMap`, `shards`. Commit: `feat(sp8b1): the simulation reads the water under generated ice`

### Task 16b: Broken ice, the edits

**Files:** Modify `src/sim/edits.ts` (`validate`, `generatedRead`, the call of `returnRules`), `src/ui/world/pasteBatch.ts` (`moveBatch`). Test: `test/unit/{brokenIce,pasteBatch}.test.ts`.

**Interfaces:** Consumes `underIce` (16a), `StoreSimOptions.options` (13).

**Superseded in part, 2027-01-01 (D §4.6):** the selection tool's edits (a cut, a clear, a move's source) leave dry air; only a click's break leaves `W`. The rows "cut" and "a move's source" below, and what Step 3 has a `still` edit write, are the old rule; `moveBatch` still sends the ice's cell.

- [ ] **Step 1: The world tests.** Port `test/unit/m2ice.test.ts` of the ice trial (seed 42 (170, −185) sea; seed 7 (143, −219) lake) without its log, with `options: { ice: true }`; its assertions stay. Add:

| Test | Edit | Expected |
|---|---|---|
| cut | `still` set of air over generated ice | `W`: a cut takes the ice, not the water |
| undo, redo | the exact `prev` and `next` of the break | `ICE << 8`, `NO_ENTRY`; then `W` |
| undo to a dry hole | break, dry it (`still` air), put ice, undo the ice | exactly 0, entry 0 |
| revert | `op: 'revert'` over the broken ice | `ICE << 8`, `NO_ENTRY` |
| a move's source | a `still` `revert` on untouched generated ice; the same on stone the player put there | `W` both times, entry `W`; undo gives back what was there |
| the move's batch, in `pasteBatch.test.ts` | a source cell with `srcGen` = `srcNow` = `ICE << 8`; the same with stone | one `still` `revert`; none |
| **Review Focus 1** | an unfrozen sea, `{ ice: true }`: the player's ice put on `W`, then broken | the `prev`, `next` and values `applyEdits` gives today; pin them from a run before Step 3 |
| small lake | seed 7 (111, −301), 7 × 7 columns: break its 13 finite ice, dig a hole at the shore | at rest within 4,000 ticks; fewer of the 13 hold water |
| sea | the same hole at (170, −185) | every broken ice voxel still holds water at rest |
| endless water let in | the small lake, one source of permanent class joined to it | at rest; each lake voxel `wet` |

- [ ] **Step 2: See them fail,** under `H`.
- [ ] **Step 3: The edits.** In `validate`, `generated` stays raw for `editedValue`, `editAccepts` and a `revert`. Right after `w` is known: if the raw generated block is `ICE`, `current === generated`, `w === ((AIR << 8) | NO_FLUID)`, and the edit is a click's break (`looseFluid`, no `bucket`) or `still`, then `w = underIce(generated, protoFluid)`, before `written[k]` and `inBatch` take it. A move sends its source cells as `still` reverts, and none where the cell is as generated; there too water must stay (D §4.6), so a `still` `revert` whose raw generated block is `ICE` also writes `underIce(generated, protoFluid)`, whatever `current` is, and `moveBatch` sends the source cell's edit also when `expect >>> 8 === ICE`. A plain revert still gives the ice; undo and redo carry neither mark and stay exact. `returnRules` and `generatedRead().value` get `underIce`, so a voxel dried and dug again beside the sea fills as sea does.
- [ ] **Step 4: Prove it.** `brokenIce`, `simEdits`, `pasteBatch`, `blockHistory`, `fluidStep`. Then `H env SP8B1=1 npx vitest run --project metrics-quick --maxWorkers=6 test/metrics/fluidSim.metric.ts`: every `F1` and `F3` bound holds but for the controller's list. Commit: `feat(sp8b1): broken ice leaves its water`

### Task 17: The X-ray film over ice; ore and ice walls in pictures

**Files:** Modify `src/mesh/xray.ts` (`meshXray`, header), `test/harness/refs.ts` (`bruteXrayFaces`), `test/metrics/render.metric.ts` (`glassFixture`, its loop in `measure`); only if a tile shows the grid `src/textures/painters/{ores,ground}.ts`, `test/textures.lock.json`. Test: `test/unit/meshXray.test.ts`.

**Interfaces:** Consumes `ICE`, the 14 ore tiles. `meshXray(padded, builder)` keeps its signature.

- [ ] **Step 1: Failing tests** in `describe('meshXray: the surface film …')`, with the file's helpers:

```ts
test('a frozen sea carries film on the ice (D §4.10)', () => {
  const sea: VoxelFn = (_x, y) => (y < 3 ? STONE : y === 5 ? ICE : AIR);
  const m = checked(section(sea, { fluid: (_x, y) => (y === 3 || y === 4 ? WATER_SOURCE : 0) }));
  expect(m.quads).toHaveLength(1);
  expect([faceOf(m.quads[0]!), kindOf(m.quads[0]!)]).toEqual([UP, CAVE_FILM_KIND]);
  expect(unitFaces(m.quads[0]!)).toHaveLength(256);
  for (const c of m.quads[0]!.corners) expect(c[1]).toBe(48);
});
test('ice under sky 14, or under glass, carries none', () => {
  expect(checked(section((_x, y) => (y === 5 ? ICE : AIR), { light: () => 0xE0 })).quads).toHaveLength(0);
  expect(checked(section((_x, y) => (y === 5 ? ICE : y === 6 ? GLASS : AIR))).quads).toHaveLength(0);
});
```

  Add `ICE` to the states of the 24-random-sections test, and `|| s === ICE` to the film rule of the file's own `bruteFaces`. The first and the random one fail; the digest test passes.
- [ ] **Step 2: Write it.** A module-level `FILM_STATE: Uint8Array` over every state id: 1 where the state is an opaque full cube (`opaqueFull`) or `ICE`. The film's condition becomes `FILM_STATE_OF[s] === 1 || HAS_FLUID(fluid[v]!)`; `opaqueFull` still decides hollows and walls. All pass, digest unchanged.
- [ ] **Step 3: The brute force and the fixture.** `bruteXrayFaces`: `const filmBase = opaqueFull(s) || s === ICE || hasFluid(fluid);`, no import of the table. `glassFixture`: ice at x 2…5, y 61, z 4…6, glass at (3, 62, 5); its loop compares `meshFaceCounts(p).xray` with `bruteXrayFaces(fixture.view, 0, 0)` through `faceDiff`, adding to `xrayDiff` and `problems`. The patch gives 11 film faces. `H npx vitest run --project metrics-quick --maxWorkers=6 test/metrics/render.metric.ts` → `R1` passes, `xray` 0. Commit: `feat(mesh): the X-ray's surface film covers ice (SP8b1 §4.10)`
- [ ] **Step 4: Pictures.** The page has no ores before 23a, so in an **uncommitted** change to `test/tools/uiSmoke.ts` add a link set (pattern: `SP8A_LINK_SET`) whose actions are `tool: 'paste'` boxes on flat ground: a 12 × 8 wall of stone with single voxels and pairs of the seven ores; the same in deepslate; a 48 × 48 field of ice. Shoot each at 4 m, at 24 m, and at night beside a torch: `H node test/tools/uiSmoke.ts --links <set> --shots .superpowers/sp8b1/t17` (headless). Open the nine pictures: no line at block edges, no repeat that shows the grid on the ice at 24 m, marks not read as cracks, iron told from plain stone at 24 m, each ore told from the others by torchlight.
- [ ] **Step 5:** If a tile fails, mend only that painter, run `painters`, accept the textures, shoot again, commit it by itself. After two tries send the pictures to the controller. Restore `uiSmoke.ts`.

### Task 18: `naturalContactRock`, F1's and F3's real place

In the new world no generated lava touches water, so `naturalContact` throws. Tests break a contact rock instead.

**Files:** Modify `test/harness/lavaScenarios.ts`, `test/metrics/lavaSim.metric.ts` (`contactRun`, `groupsLeft`, `readRealPlace`, F3's expectations, header). Test: `test/unit/simHarness.test.ts`.

**Interfaces:** Consumes `GEN_OPTIONS_ON`, `StoreSimOptions.options` (13), `store.generated`, `LAVA_WINDOW`. Produces `naturalContactRock`. `naturalContact` stays exported until 21 moves its last users.

- [ ] **Step 1: The failing test,** on a hand-made store that covers `LAVA_WINDOW` and one ring: an `OBSIDIAN` that is obsidian in T too, between water and lava, is not taken; further on a `COBBLESTONE` over an air voxel of T, generated water west and lava east, is returned; without it, a `STONE` with water and lava on two of its six sides; with neither it throws `naturalContactRock: no rock or wall between water and lava in the window`.
- [ ] **Step 2: Write it.** Two passes over the window in `firstLava`'s order. One: generated block `OBSIDIAN` or `COBBLESTONE`, T's block `AIR`, among the six neighbours one with generated water and one with generated lava. Two: any generated block that is not passable, same neighbours. Read inside `enterRead`/`exitRead`.
- [ ] **Step 3: The real place.** **Both** `storeSimRunOf` calls of `readRealPlace`, the run and `saved` (the older save, whose `diff` is placed from the first world), take `options: GEN_OPTIONS_ON`. In `contactRun`: `contact = naturalContactRock(run)`, and the block broken is `contact` itself (`beside` and its search go); the 5 × 5 × 5 box, cut, undo, paste, undo and redo stay; after the break rests, `hardened` = voxels of the 3 × 3 × 3 round it that held air or fluid just after the break and now hold `OBSIDIAN`, `COBBLESTONE` or `STONE`; `groupsLeft` starts from the generated lava beside the rock.
- [ ] **Step 4: Expectations.** `real.group > 1` becomes `real.hardened ≥ 1`. In F3 `population.touching` becomes `toBe(0)`, and a new `population.rock` (generated obsidian or cobblestone where T has air) is above 0. Every threshold stays.
- [ ] **Step 5: Prove it.** `H npx vitest run --project metrics-quick --maxWorkers=6 test/metrics/lavaSim.metric.ts`: F1 and F3 pass, `contactsLeft` 0. `lavaRestState` not 0: stop, it is a finding on 13 and 14. Commit: `test(sim): the lava's real place breaks a contact rock (SP8b1 §6)`

### Task 19a: `O1` and `A6`

**Files:** Create `test/metrics/features.metric.ts`. Modify `.github/scripts/metricShards.mjs` (`'caves-biomes-edit'`: third file), `test/unit/shards.test.ts`.

**Interfaces:** Consumes the tables and functions of 4 and 6. The file skips on the fast tier as `params.metric.ts` does; contexts take their options by argument.

- [ ] **Step 1: Shards first,** then the file's header and skip.
- [ ] **Step 2: `O1`'s windows.** Seven of 8 × 8 columns a seed (`git show 8edba9ae:test/m1/base.ts`): the first starts at the spawn's chunk − 4; window k (1…6) at `[((k * 7919 + 131) % 900) - 450, ((k * 104729 + 57) % 900) - 450]`. Seeds `'42', '1', '7', '3', '11', '19'`, default, `{ ores: true, lavaLakes: true }`. 
- [ ] **Step 3: `O1`'s parts,** pooled over the seeds:
  - `present`: per ore, over the 4 × 4-column blocks whose rows' bands hold ≥ 500 voxels a column of stone, deepslate or their ores, the share with at least one; the lowest of the seven.
  - `iron`: iron voxels a column, both rows; the lowest seed's mean. `diamondBelow16`: share of diamond under y 16.
  - `outOfBand`: ore voxels more than 6 blocks outside every band of that ore.
  - `pattern`: no terrain. For seeds 42, 1, 7 and each row redraw the vein centres of 200 × 200 chunks as `oresColumn` does; drop centres under y −63; chi-square with 15 degrees of freedom of x, z and y mod 16, y against the band's triangle cut at −63 (`8edba9ae:test/m1/props.ts`). The lowest p.
  - `visible`: over the inner 6 × 6 columns of each window whose top is at y ≥ 63, the mean number of ore voxels with dry air on one of six sides.
- [ ] **Step 4: `A6`.** Chunks in rings round the origin, seeds 42, 1 and 7 in turn, until the area whose centre's biome is one of the five gives ≥ 100 expected lakes at 19.8 a km² (about 19,700 chunks), biomes from the point sampler, no T. A chunk is a candidate when `lavaLakeDraw` is under the chance of the biome at any of its `lavaLakeCentres`. For candidates only, T twice, with `{ lavaLakes: true }` and all off: the voxels that differ are the lake. `perKm2`: chunks with a lake over the listed area. `misplaced`: lake lava voxels where a side or the voxel below is neither lava nor an opaque full block, or the voxel above the top layer is not dry air, or a neighbour holds water, or the column's `surfaceBiome` is not one of the five.
- [ ] **Step 5: Run it** (metrics-quick, as in the commands). It reports `inactive until SP8b1`; read `.out/O1.json` and `.out/A6.json`: near present ≥ 0.988, iron ≥ 68, pattern ≥ 0.007, visible 7 to 9; `misplaced` 0, `perKm2` 14 to 28; the file under 60 s. Commit: `test(metrics): O1 and A6, the ores and the lava lakes (SP8b1 §6)`

### Task 19b: D's blocks hashed; `sp8b1.region.D`; `DT1.blocks`

**Files:** Modify `src/metrics/region.ts`, `src/metrics/sp8b1Goldens.ts`, `test/metrics/region.metric.ts`. Test: `test/unit/goldens.sp8b1.test.ts`.

**Interfaces:** Consumes `windowedDecorate` (12a), `lavaLakeDraw`, `genRegionDInProcess`. Produces `finalBlocksHash`, `sp8b1.region.D` (not listed), `SP8B1_D_WINDOWS` beside it.

- [ ] **Step 1: Failing tests.** `finalBlocksHash` differs when one final block or one final fluid byte differs, and throws `finalBlocksHash: column (x, z) has no final set in the store` at Proto. `computeSp8b1Golden('sp8b1.region.D')` gives 16 hex digits, twice the same; `sp8b1GoldenKeys()` is still `['sp8b1.registry']`. The windows together hold ice, contact rock, a lava lake's lava, and one ore on both sides of a chunk border.
- [ ] **Step 2: Write both.** `finalBlocksHash` follows `finalFluidHash`'s loop; per section blocks first (as `regionHash`), then fluid. The digest follows `settleWindowWaterDigest` (`sp7aGoldens.ts`): interior plus two rings, unshared store, `GEN_OPTIONS_ON`. Windows are seed 42, default, interiors of 2 × 2: ice from (170, −185), contact rock from (−191, −109), and one lake chunk (draw first, then T, near the origin), as literals. The module is in `DET_FILES`: aliases for imports.
- [ ] **Step 3: `DT1.blocks`,** out name `DT1.blocks`, every tier, **sharing `measureSettle`'s regions**, which now keep their hashes. It adds up: interior voxels whose final block or fluid differs from `windowedDecorate` (the same loop that counts `settleReference`); columns whose `finalBlocksHash` differs from one more run in shuffled order, with 1 thread for windows 0 and 1 and 4 threads for the others; one interior column a window made alone (`isolatedColumn`).
- [ ] **Step 4: Run it** on metrics-quick, plain and with `env SP8B1=1`: `DT1.blocks` 0 in both. Write down the file's seconds before and after. `region-params` reads 260 s at worst: if the added time, three times slower on CI, takes it past **280 s**, keep the 1-thread run for window 1 only and tell the controller.
- [ ] **Step 5: Commit:** `test(metrics): D's blocks by order, threads and column; the golden of D (SP8b1 §6)`

### Task 19c: Ice and contacts measured

**Files:** Modify `test/metrics/features.metric.ts`.

**Interfaces:** Consumes 19a's file, `genRegion({ …, options })`, the contact sites.

- [ ] **Step 1: `S3.ice`.** Four 8 × 8 windows, seed 42, interior from (cx − 3, cz − 3), to D, all on: sea (170, −185), river (282, 348), lake (349, 487), and a mountain lake: the first of (144, 422), (145, 456), (−328, 469) whose surface is at y ≥ 100. If none is, take the next `lake` of `m2/ice.json`, any seed, that qualifies; else scan frozen lakes near the origin of seeds 42, 1 and 7 and stop after 200 with a report. Pin it as a literal. T_eff comes from `tEff` over the surface scan, as `surfaceScatter.ts` reads it, not from `freezes`.
  - `iceNoSky`: ice with anything but dry air above it, plus ice with T_eff ≥ snowline.
  - `iceShare`: of positions whose top in T is source water under open sky with T_eff < snowline − 0.024, the share with ice there in D.
  - `iceBiome`: of **all** `frozen_ocean` and `frozen_river` positions, the share with an ice top (D's words). Beside it, in the record only, `iceBiomeWet`: of those topped by source water in T.
  - ≥ 256 positions in each denominator.
- [ ] **Step 2: `A2.contacts`.** The 6 × 6 interiors of C1, C42 and C7, to D, all on: final lava with final water on one of six sides. `contactMarks`, in the record only, is the old count (bit 6; `contacts` of `a2RegionCounts`). At least one contact rock in each window.
- [ ] **Step 3: Run it;** the file under 90 s. Expected `S3.ice` 0 / ≥ 0.95 / ≥ 0.9 and `A2.contacts` 0. **If ice misses a bound, stop: the user is asked,** with both biome shares. Commit: `test(metrics): ice and contacts (SP8b1 §6)`
- [ ] **Step 4 (controller): battery,** off and on. With it on only tests owned by 20a, 20b and 21 may fail; write the list down.

### Task 20a: The pinned windows

**Files:** Modify `test/harness/settleWindows.ts`, `test/harness/windowScans.ts` (`scanSettleWindow`, `settleFeatures`, `settleWindowHolds`), `test/metrics/{region,render,light}.metric.ts`. Test: `test/unit/{revealTable,refsReveal,goldens.sp7a,decorateStage}.test.ts`, `test/integration/streaming.test.ts`; a unit test of `settleWindowHolds` where the scans are tested.

**Interfaces:** Consumes `pick`, `SP8B1_ON`, the controller's list. Produces `SETTLE_WINDOWS[3]`, `{ feature: 'coast', a, b }`, the warm coast. Indices 0 to 2 keep their windows; 0 is the cold coast, now for ice, and `SETTLE_WINDOW_GOLDEN` mirrors it. Every test must pass with the option off **and** on.

- [ ] **Step 1: See them fail:** `H env SP8B1=1 npx vitest run --project unit --project integration <the listed files>`.
- [ ] **Step 2: The features.** `SettleFeatures` gains `contactRock`: generated obsidian or cobblestone where T has air. `settleWindowHolds('contact', f)` asks `flowingLava ≥ 1` and `contactRock ≥ 1` with contacts on, `contacts ≥ 1` with them off, with a unit test of both. The frozen window 0 is held to ice (`f.ice ≥ 1`) with ice on. The edge window's column (51 rocks near) must still give `edgeVoxels` > 0 with it on; else scan `large_biomes` for another column and pin it for both worlds.
- [ ] **Step 3: The warm coast.** `scanSettleWindow` gains a last parameter `warm = false`: skip a candidate when any of `coastPoints`' 144 points would freeze (temperature at sea level under snowline + 0.1). Call `scanSettleWindow('42', 'coast', [[19, -30], [1, 0], [0, 0]], 40, true)` once, from a throwaway test under `H`. Pin entry 3, its counts in the header.
- [ ] **Step 4: Who reads which.** `DT1` measures all, now five windows. A reader that needs open water, waves or a stream moves from 0 to 3: `R1_SETTLE_WINDOWS` becomes entries 0, 1 and 3, `F4_WINDOW` becomes 3. One that only checks equality with a reference stays.
- [ ] **Step 5: Prove both.** Each touched file off, then on; the three metric files: `DT1.*` 0, `R1` 0. The seconds of `region.metric.ts` against 19b's, with the same limit of 280 s for the job. Commit: `test: settle windows for the new world, warm coast added (SP8b1 §6)`

### Task 20b: Pinned clicks, the undo region, the rest of the list

**Files:** Modify `test/harness/simScenarios.ts` (`DT1_SIM_EDITS`, `DT1_LAVA`'s edits), `test/harness/undoRun.ts` (`UNDO_REGION`). Test: `test/unit/simHarness.test.ts` and the files left on the list.

**Interfaces:** Consumes `pick`, the list from 20a.

- [ ] **Step 1: Clicks on changed voxels.** Each `expect` that differs becomes `pick(old, new)`. The two known: the sand beside the frozen sea at (1843, 63, −2860), and (115, −21, 92), now rock. A click that no longer does what its comment says gets a new voxel in the region, good in both worlds.
- [ ] **Step 2: `UNDO_REGION`.** All 187 wet columns freeze. Continue the documented scan (cz0 −8, cx0 on from 216 by 16) to the first region with no ice and a place for all four cases (`placeOf` throws otherwise). One literal for both worlds.
- [ ] **Step 3: The rest.** If column (−115, 27) or voxel (−1828, −50, 464) of `simHarness` no longer answers as pinned, find another stream good in both worlds. Other values: `pick`.
- [ ] **Step 4: Prove both,** each touched file off and on. Only 21's entries may stay on the list. Commit: `test: clicks and regions for the new world (SP8b1 §6)`

### Task 21: Review links, moved bench rows, the assets' folder

**Files:** Modify `test/tools/{uiSmoke,laptopParts,measureChrome,olderBundle}.ts`, `test/metrics/g1.metric.ts` (`gatedDir`, `othersDir`), `test/bench/noise.bench.ts`, `test/harness/lavaScenarios.ts` (delete `naturalContact`). Create `docs/superpowers/specs/assets/sp8b1/links.examples.json`. Test: `test/unit/{uiSmoke,laptopParts,measureChrome,benchFiles}.test.ts`.

**Interfaces:** Consumes `naturalContactRock`, `lavaLakeDraw`, `lavaLakeCentres`, `SETTLE_WINDOWS[3]`, `pick`. Produces `LINK_SET_NAMES = ['sp7e', 'sp8a', 'sp8b1']`; `SP8B1_POSE_IDS`, `SP8B1_POSES`, `SP8B1_ACTIONS`, `SP8B1_READINGS`, `SP8B1_NIGHT_VISION`, `sp8b1Link(id)`, `sp8b1ShotFile(id, t)`, `SP8B1_LINK_SET`, shaped as SP8a's.

- [ ] **Step 1: The folder first,** or 24 and 25 write over SP8a's cells. `ASSETS` (`measureChrome.ts`), `RUNS` and L8's artifact (`laptopParts.ts`), `OLDER_RECORD` (`olderBundle.ts`, id `sp8b1.older-bundle`) say `sp8b1`. A gated read takes `assets/sp8b1/<file>` when it is there, else `sp8a`, else `sp7e`, in `g1.metric.ts` and `benchFiles.test.ts`. `COMMITTED_CELLS` (`browserMap.ts`) moves with the cells, when they are committed. Tests first; commit: `test(tools): SP8b1's readings go to their own folder`
- [ ] **Step 2: Failing tests,** copying the SP8a block of `uiSmoke.test.ts`: the constants equal `links.examples.json`; every pose decodes; each action's `seen` and each reading's first value equal the world generated in Node with `GEN_OPTIONS_ON`; the unknown-set error reads `--links takes sp7e, sp8a or sp8b1`.
- [ ] **Step 3: Find the sites** with a throwaway script, seed 42 unless none is near; poses 6 to 20 m off with a clear line. Write the JSON, then the constants from it.

| Ids | Where |
|---|---|
| `oreCave`, `oreDeep`, `rubies`, `oreCliff` | D §10's four, the cliff at y ≥ 110 |
| `seaEdge`, `seaBreak`, `seaBelow`, `iceRiver`, `iceLake` | S3's windows; `seaBreak` breaks one ice voxel, reading: water there, 0 air beside it after 5 s |
| `lavaDesert`, `lavaSavanna`, `lavaBadlands`, `lavaHills` | the first chunk of each biome whose draw passes and whose T holds a lake; `lavaHills` breaks one rim block, reading: lava outside |
| `contactRock` | C42 |
| `xraySea`, `cutOres` | X-ray over the frozen sea; the cut line |

- [ ] **Step 4: Old links.** SP7e's `contacts`: text and test say rock; its reading counts obsidian, and `contacts` 0. For the 13 older links that gain rock and the one that freezes (`m2/pins.json`) each `seen` that differs becomes `pick(off, on)`. `L7` gains `--skip-build --links sp8b1`.
- [ ] **Step 5: Bench.** `blockBesideContact` goes; `sim.lavaContact` breaks `naturalContactRock`'s voxel in a run with `GEN_OPTIONS_ON`, its comment saying "since SP8b1; not comparable with older readings". The mesh rows' sample takes `SETTLE_WINDOWS[3]` and `[1]`, so it keeps flowing water; `light.column` and `decorate.column` keep window 0, since ice is part of their cost. Delete `naturalContact`: `git grep -nw naturalContact -- src test` prints nothing.
- [ ] **Step 6: Prove it.** The unit files off and on. After the clock check `H env BENCH_ONLY=mesh.section npm run bench` and `H env LAVA_BENCH=1 npx vitest bench --run --project "bench (bench)" -t "sim.lavaFront"` finish. Commit: `test(smoke): SP8b1's review links; benches on the new sites (SP8b1 §10)`. The list is now empty.

### Task 22a: The eleven leaves

**Files:** Modify `src/core/params/schema.ts`, `src/core/stage/registry.ts` (`terrain.params`), `src/gen/features/ores.ts` (`orePlanOf`), `src/gen/fluids/lavaLakes.ts`, the schema lock, `README.md` (parameter table, `npm run docs:params`), the master's `params:` line and its pin, `test/fixtures/expected-v*.json`. Test: `test/unit/{ores,lavaLakes,presetFile,stage}.test.ts`, `test/integration/apply.test.ts`.

**Interfaces:** Consumes `ORE_AMOUNTS`, `LAVA_LAKES_AMOUNT`, `NodeWorkerOptions.options` (9b). Produces `params.ores: OreAmounts`, `params.lavaLakes: { amount: number }`.

- [ ] **Step 1: Failing tests.** The last two groups of the schema are `ores`, `lavaLakes`, after `springs`: `ores.amount` 1 (0 to 3, step 0.05); `ores.tries.{coal, iron, iron_upper, copper, gold, lapis, diamond, ruby, ruby_hot}` 14, 10, 34, 9, 7, 5, 12, 2, 6 (0 to 64, step 0.1); `lavaLakes.amount` 1 (0 to 10, step 0.1).
  - With `ores.amount` 0 the column equals the one with ores off; 0.5 places fewer voxels than 1 over 64 columns; default params give `ORE_AMOUNTS`' bytes. `lavaLakes.amount` 0 lays none; a chunk whose draw lies between the chance and twice the chance has a lake only at 2.
  - **Review Focus 5:** a version 8 preset, a link and a world record without the two groups open with the defaults. In `apply.test.ts`, its worker built with `{ options: GEN_OPTIONS_ON }` and the main thread's regions with the same: **first assert that one known voxel is ore**; three edits (stone in air, air where an ore is, a torch); then an Apply of `ores.amount` 0: that voxel is now stone, every edit reads as before, the entry count is unchanged.
- [ ] **Step 2: See them fail,** then write the schema (`{ ...TERRAIN, label, doc, min, max, step }`), `'ores', 'lavaLakes'` in stage `terrain`'s prefixes, and both readers; `lavaLakes.amount` multiplies the chances. Only the `genKey` of this branch's builds changes; no golden moves (`sp1.params` reads a frozen fixture).
- [ ] **Step 3: Locks and texts:** `expected-v*.json` gain the groups at defaults; `npm run test:accept-schema`; the master's `params:` text gains the two prefixes, its version number stays until 23b.
- [ ] **Step 4: Pass;** `git diff --stat test/goldens.json` is empty. `U2` would read the leaves dead while the option is off, so 22b follows **in the same lane, merged together**. Commit: `feat(params): sliders for the ores and the lava lakes (SP8b1 §4.9)`

### Task 22b: U2's searches

**Files:** Modify `src/metrics/liveness.ts`, `src/metrics/u2Costs.ts`, `test/unit/fixtures/liveness.ts` (`U2_LEAVES`). Test: `test/unit/{ores,lavaLakes,u2Parts,livenessSp7aLava}.test.ts`.

**Interfaces:** Produces `featureWitness(base: GenContext, path: string, skip?: readonly LivenessColumn[])`, returning `{ via, draws, examined, checks }` as `springWitness`.

- [ ] **Step 1: Failing tests** in `ores.test.ts` and `lavaLakes.test.ts` (never in the shard `liveness`): each of the 11 leaves is live, its column pinned, in ≤ 24 checks. `U2_LEAVES` 213 → 224, with its history line.
- [ ] **Step 2: Write it.** Paths under `ores.` and `lavaLakes.` are decided on a base of their own, `CREATE(seed, RESOLVE('default'), { ores: true, lavaLakes: true })`, kept as `floatingOf` keeps its base; `variantContexts` passes the base's options on. The search looks at cheap things before T, with caps of 4,096 draws and 24 T checks a leaf: `lavaLakes.amount`, chunks whose draw lies between the two chances of the biome at a centre; `ruby` and `ruby_hot`, chunks whose centre biome is `badlands`; `iron_upper`, chunks whose offset lattice reaches y 110; the others, the class columns, then any chunk.
- [ ] **Step 3: Pass.** `U2_LEAF_COST` gains the 11 paths with their measured seconds. `H npx vitest run --project metrics-quick --maxWorkers=6 test/metrics/params.metric.ts`: `U2` 1. Commit: `test(metrics): U2 finds the ores' and the lakes' leaves (SP8b1 §9)`

### Task 23a: The switch-on, the option removed

Alone, with everything merged, the controller's list empty and a battery with `SP8B1=1` passed. From here nothing is pushed.

**Files:** Modify `src/gen/context.ts` and every reader of `ctx.options`, `vitest.config.ts`, `test/harness/{cache,region,regionWorker,nodeWorker,gen,goldens,simScenarios}.ts`, every user of `pick`. Delete `test/harness/{genOptions,genOptionsSetup}.ts`.

**Interfaces:** Produces `createGenContext(seed: Seed64, params: Params)`.

- [ ] **Step 1: Delete** every row of the table "The option", `StoreSimOptions.options` and the `options` parameters of the references. Each `pick(a, b)` becomes `b`. The four steps always run. Tests that compared with a feature off (22a, `A6`'s second T) use `ores.amount` 0 and `lavaLakes.amount` 0; drop a test only if its subject was the option itself.
- [ ] **Step 2: Proof.** `git grep -niE "gen_?options|SP8B1_ON|SP8B1_GOLDENS|env\.SP8B1" -- src test vitest.config.ts` prints nothing; typecheck and arch pass; the golden tests fail only on the seven `region.T` and `sp7a.region.D.water`.
- [ ] **Step 3: Commit:** `refactor(gen): the ores, lakes, contacts and ice are always on (SP8b1 §4.11)`

### Task 23b: The switch-on, versions and goldens

**Files:** Modify `src/core/constants.ts`, `src/core/stage/registry.ts`, `test/harness/sp.ts`, `src/metrics/sp8b1Goldens.ts`, `test/goldens.json`, `test/thresholds.lock.json`, the master's version lines. Test: `sp`, `masterSpec` (arch); `revealTable`, `stage`, `goldens.sp8b1` (unit).

**Interfaces:** Produces `CURRENT_SP = 'SP8b1'`, `sp8b1GoldenKeys()` = `['sp8b1.registry', 'sp8b1.region.D']`.

- [ ] **Step 1: Pins first.** `STARTED_SPS.slice(-3)` is `['SP7e','SP8a','SP8b1']`; generator 12, terrain 8, decorate 4; both keys; the golden counts one higher. They fail.
- [ ] **Step 2: Versions,** `STARTED_SPS`, `CURRENT_SP`, the key, the master's lines.
- [ ] **Step 3: Goldens, once.** `test/goldens.json` equals `main`'s plus `sp8b1.registry`. `H npm run test:goldens`. Its diff shows only `generatorVersion` 12, `sp1.params`, the seven `region.T`, `sp7a.region.D.water` and the new `sp8b1.region.D`. **Any other key: stop, find out why.** To record again: `git checkout main -- test/goldens.json`, put `sp8b1.registry` back, repeat.
- [ ] **Step 4: Thresholds.** `npm run test:accept-thresholds`; the lock's diff names only rows of SP8b1.
- [ ] **Step 5:** `H npm test -- --maxWorkers=6`: all pass. A pin that moved with the world is corrected; a bound is not. Commit: `feat(gen)!: generator version 12, the new world's goldens (SP8b1 §4.11)`. Report each pin corrected.

### Task 24: Midway readings

Alone, on 23b's commit, not pushed. No code changes. If it passes 30 minutes, split after Step 3.

**Files:** Modify `test/baselines.json`, `test/bench/gates.ts` (`UNRECORDED_ROWS`), `test/unit/benchGates.test.ts`, `docs/backlog.md` (faults found). Create in `docs/superpowers/specs/assets/sp8b1/` (`<assets>`): `load-cost.json`, `frozen-sea.json`, `review-*.png`.

- [ ] **Step 1: Conditions.** `node test/tools/laptopParts.ts L0` exits 0. If the cap is on, stop and ask for the reset.
- [ ] **Step 2: Node's bench** against today's baselines: `H npm run bench`, within the frame's bounds (`terrain.real` about 10.0 ms p50; `light.column.lake` about 4.04, recorded; `decorate.column.contacts` 8 ms or what the user accepted in 11). Only when it passes: `H npm run bench:record`, and `UNRECORDED_ROWS` goes. Then the lava rows once with `LAVA_BENCH=1`, for "As built".
- [ ] **Step 3: Loading.** `H node test/tools/loadCost.ts --rd 12,16 --repeats 3 --out <assets>/load-cost.json` here and on `main` (its own worktree), minutes apart: CPU at most +5 %, store ≤ 135 / 208 MiB.
- [ ] **Step 4: Quick metrics.** `H npm run test:metrics -- --maxWorkers=6`: every gate passes, now with SP8b1's rows and `R4` active.
- [ ] **Step 5: A frozen sea at RD 12.** Camera over column (170, −185), headless: quads, frame p50 and p99, store and GPU memory, recorded in `frozen-sea.json`; the store up to 8.3 MiB more than ores alone.
- [ ] **Step 6: Links and shots.** `H node test/tools/uiSmoke.ts --links sp8b1 --shots <assets>`, then `--skip-build --links sp7e` and `--links sp8a`. All readings hold. Open every picture and judge it as in 17's Step 4.
- [ ] **Step 7: Commit** `docs(sp8b1): the midway readings (SP8b1 §7)`, then the battery.

### Task 25: The user's look, the one push, old worlds

Alone. Nothing is pushed until the user has said yes to the world.

**Files:** Modify whatever the user changes; `test/tools/olderBundle.ts`, its test. Create `test/fixtures/world-v11.json`, `test/harness/v11World.ts`, `<assets>/older-bundle.json`. Test: `test/integration/caveSavedWorld.test.ts`.

- [ ] **Step 1: The version 11 world, before anything else.** In a worktree of `main` make and save a world: a stone hut on what becomes ice, a block in a voxel that becomes contact rock, a wall across a chunk that gains a lava lake, a torch in a cave wall. Write it as `V11World` in `v10World.ts`'s form. Cite the maker's commit.
- [ ] **Step 2: The user looks.** Give the controller a message in Spanish: how to start the local build, the 16 links, what to look at (ore in sight, ruby's place, the ice tile from near and far, the ragged edge, the four lakes), calls 1 to 7 and 11 of D §12, and **one question about Chrome:** may the controller open its windows, about 40 minutes in all (L3 to L5 took 32 on 2026-12-29), at a time they name with their work saved, or will they start the commands themselves? **Stop and wait.**
- [ ] **Step 3: What they change.** Each change is a commit. If bytes change: record the goldens again (23b's Step 3), repeat of 24 what the change touches, show it again. Go on only with a clear yes.
- [ ] **Step 4: Old worlds.** For version 10 and version 11: the world opens at version 12, every saved entry reads its value, the entry count is unchanged after 200 ticks and a reload, the "older generator" notice shows once. Values of the version 10 test that depend on the terrain are corrected, never dropped. Commit: `test(persist): a version 11 world opens under the new terrain (SP8b1 §4.11)`
- [ ] **Step 5: The older bundle.** `OLDER_COMMIT = '1a5fde88'` (`main` before SP8b1); the block it does not know is `coal_ore`, state 71. `node test/tools/laptopParts.ts L8`: the older build refuses the new world and leaves it unchanged. Commit: `test(tools): the older bundle is SP8a's (SP8b1 §4.11)`
- [ ] **Step 6 (controller, if the user said yes to Chrome): L3,** GPU memory ≤ 150 MB, before the push. No answer yet: go on, the figure is open.
- [ ] **Step 7: The one push.** The battery, then `git push origin sp8b1/ores-ice-lava` (no force). CI: every job passes, 20 jobs, none over 5:00, `metrics-merge`'s feeders under 4:40. A red job is mended without changing a generated byte; if that is impossible, stop: it costs version 13 and the user decides.

### Task 26: Review minors, and the exit

Alone. Ends **before** the merge.

**Files:** Modify the design (a new section "As built"), the master, `CLAUDE.md`, `README.md`, `docs/backlog.md`; `test/harness/browserMap.ts` (`COMMITTED_CELLS`) and its pins if Chrome's cells are committed. Create the exit's assets.

- [ ] **Step 1: Minors.** One review of the whole branch against `main` by a fresh reviewer; its small findings in one commit, `fix(sp8b1): the review's minor points`. No generated byte changes. A large finding goes to the user.
- [ ] **Step 2: Laptop parts,** clock checked, one at a time: `node test/tools/laptopParts.ts <id>` for L2 (three runs), L7, L8, FP1 to FP7. `R4` ≤ 2,000 / 4,000 and `R2` ≤ 0.85 on full. **The controller** runs L3 to L6 if the user said yes; else Chrome's figures are open in "As built" and in the message, and the gates read SP8a's cells.
- [ ] **Step 3: Two cold full passes on CI.** Delete the branch's region caches (`gh cache list --ref refs/heads/sp8b1/ores-ice-lava --key regions- --limit 100`, then `gh cache delete` each); `gh workflow run ci.yml --ref sp8b1/ores-ice-lava -f full=true`, twice, one after the other: ≤ 360 s, 20 jobs, none over 5:00. If one is over: `O1` on quick reads fewer seeds and pools six on full, or `gallery` moves to `heavy-b`.
- [ ] **Step 4: Documents.** "As built": what was made, every number of D §6 and §7 as read, both shares of `iceBiome`, what differs, what was dropped. The master's tables and status; `CLAUDE.md`: SP8b1 complete, `GENERATOR_VERSION` 12; `README.md`: a paragraph for players and the test counts; the backlog: open faults, what SP8b2 and SP8b3 take over. Commit: `docs: SP8b1 as built`, then the battery and a green CI run.
- [ ] **Step 5: The user's check.** A message in Spanish: the links by group, one of their own old worlds, `?selftest=1` in Firefox, D §12's thirteen calls, and what stays open: how the four features cost together, the lakes' real density, a frozen sea's figures, Chrome's if they were not read.
- [ ] **Step 6: STOP.** No merge, no tag, no branch deleted. Merging into `main` needs the user's explicit word.
