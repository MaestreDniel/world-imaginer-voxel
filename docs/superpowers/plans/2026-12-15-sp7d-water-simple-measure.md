# SP7d — Simpler water, lighter measurement — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Per task, measure what the change reaches; measure everything at the milestones. Big water never runs out; small water and your water move. Part 1 (Tasks 2-12): a derived impact map over the imports (plus a declared map for the browser checks), a local selector that prints the commands a task must run, sentinels, G only when a golden row is selected, the Chrome bench per leg with fingerprinted cells, and CI on the same selector with headroom under its 6:00 wall (20 jobs, none added). Part 2 (Tasks 13-24): generated lake or cave water joined to open water, holding more than 1,000 voxels, or not fitting rule R-A′'s footprint is permanent (a broken rim lets out a flow of at most 12 blocks that pulls back when plugged); the bucket fills from it without lowering it; the bucket's take on small finite water gathers up to a full block; finite water beside permanent water spreads instead of standing still. `GENERATOR_VERSION` stays 10 and the 68 goldens are unchanged. Size M+: 28 tasks, realistic ceiling 31.

**Architecture:**
- **Governance first** (Task 1; spec §13, §14 items 1-5, 8): 'SP7d' started, `'SP7f'` in `SubProjectId`, `SP_DEPS` SP7e `['SP7d', 'SP5c']` and SP7f `['SP7d']`, `C7.waterWall` `activeFrom` 'SP7d' → 'SP7f' (approval I), the R78 minors, the status lines.
- **Hub edges cut** (Task 2; D18): three leaves (`src/sim/editLimits.ts`, `src/workers/workerLimits.ts`, `src/ui/crossSection/voxelPalette.ts`) so `protocol`, `persist`, `ui/world` and the PNG harness stop "depending" on the sim, the task handler and the cross-section UI; an arch rule keeps leaves leaves.
- **The derived map** (Tasks 3-4; D16-D18): `test/harness/impactMap.ts`, dependency-free (Node built-ins and `test/arch/scan.ts`), one row per unit file, integration file, metric id, golden-producing file and the Node bench; closures by non-type imports plus declared data and bundle edges; global triggers; `test/thresholds.ts` hunks scoped per metric id; an arch test that fails on any row, data read or bundled entry the map cannot place.
- **The declared browser map** (Task 5; D19): `test/harness/browserMap.ts`, the areas each browser check and bench unit exercises; an arch test that every file the page bundle reaches is named.
- **The selector and the tiers** (Tasks 6-7; D20-D21, §5): `test/tools/select.ts --base <sha>` prints the selected H commands, G when a golden row is selected, the quick files, the Node bench, the Chrome units and the stale cells; `test/harness/sentinels.ts`; `BENCH_ONLY`; provenance (`gitSha`, `srcFingerprint`, environment) on committed cells.
- **The Chrome bench per leg** (Task 8; D10, §6.2): `?bench=medium&legs=<unit>` and `measure:chrome --legs`, one fresh page per unit, the quiet-sim barrier; gated cells come only from the whole script.
- **CI on the selector** (Tasks 9-11; D22, §7): `changes.mjs` emits filtered matrices, empty-matrix guards, `ci-ok` reading a skipped selected job as the docs path does, the full pass by `workflow_dispatch`, a `milestone/*` tag or a non-docs push to `main`; levers E, J, C; trials B and D adopted only on a measured cold pair. **MP1** (Task 12) records a selected and a full cold pair and confirms the SDD tier rule.
- **Rule R-A′ and the shared path** (Tasks 13-15; D11, D12, D14, D15): `src/sim/simLimits.ts`; `src/sim/permanence.ts` marks a component permanent when joined, at the window's ring, larger than 1,000 voxels or outside the footprint; lake water is a path; `test/harness/permanenceRef.ts` in lockstep; `farSeaCaveShare` gated 0.
- **Fixtures, the stall fix, the gather-take** (Tasks 16-19; D5, D6, D23, D24): `lakeRimWide` as player water, `fourColumnCave` permanent end to end, `bigLakeRim`, the shore fixture; the room mask applied only when a masked-in side is a candidate; the take expanded inside `applyEdits`' validation, its extra voxels returned with their entries and recorded in the same history step.
- **Measurement of the water** (Tasks 20-22, 26): F3 `spillRederive` recorded; F2 and L15 re-posed on the heaviest flood SP7d allows (approval II), bounds unchanged; DT1's tick-0 cave re-scanned; `sim.tick`, `sim.classify` and the whole-script Chrome cell re-measured once, in one attended laptop session.
- **The exit** (Tasks 23-25, 27-28): saves S1, review links, master §14 items 6, 7, 9 and 10, the milestone pass, CI's exit cold pair, the merge after the go-ahead, the production check and the user's Firefox check.

**Tech Stack:** TypeScript 7 (tsgo, strict, `erasableSyntaxOnly`, `verbatimModuleSyntax`), Vite 8, Vitest 5.0.2, Node 24 (`.nvmrc` 24; plain-Node tools run `.ts` by type stripping, relative imports with `.ts`, `tsconfig.test.json:3` `allowImportingTsExtensions`), the tools' Chrome (`/usr/bin/google-chrome`, `test/tools/cdp.ts:17`) over CDP, Bun 1 for the JavaScriptCore golden check, GitHub Actions (`gh` at `~/.local/bin`). No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-15-sp7d-water-simple-measure-design.md` (approved 848ac217; the user: "Apruebo el diseño, pasa al plan de tareas"). Binding: "Points the user decided", "Answered by the user" (saves S1), approvals I-II, D1-D24, the module layout, §1-§18. "S7d:n" below is that spec's line n; "S7c:n" the SP7c spec's (`2026-12-04-sp7c-water-sim-design.md`); "M:n" the master (`docs/superpowers/specs/2026-09-26-architecture-design.md`); "MST:n" `test/arch/masterSpec.test.ts`. File:line citations are at 848ac217 (code identical to `main` 37508096); earlier tasks move lines, so the implementer follows the named symbol. Decisions the spec leaves open are marked **(plan)**.

## Global Constraints

- **No gate is loosened without the user.** Approval I (`C7.waterWall` → 'SP7f') and approval II (F2's and L15's scenario re-posed, bounds unchanged) are the only gate-adjacent changes. A re-posed scenario is the heaviest one possible, never a lighter one picked to pass. A gate miss is a **STOP** for the user.
- **The 6:00 CI wall is never raised.** The full pass reads ≤ 6:00 on two cold runs at the exit (Task 27), 20 jobs, no sample reduced.
- **No CI job is added** (a 21st concurrent job queues behind GitHub's Free-plan limit of 20, SP7c rulings R30); no scheduled workflow.
- **`GENERATOR_VERSION` stays 10** (`src/core/constants.ts:2`) and `test/goldens.json` keeps its 68 keys and values; `test/stateIds.lock.json` and `test/schema-shape.lock.json` unchanged; the settle and the reveal table unchanged. The exit checks `git diff --exit-code 37508096 -- test/goldens.json` empty.
- **The threshold is > 1,000 voxels, strictly:** `PERMANENT_BODY_VOXELS = 1000`, permanent when the count is greater (a 1,000-voxel body that fits is finite, a 1,001-voxel one is permanent).
- **The footprint (R-A′, D11), per axis:** with a = ⌊min/16⌋ the body fits when min and max lie in column a, or max lies in column a + 1 with min ≥ 16a + 1 and max ≤ 16a + 30. The window stays 48 × 48 (`WIN`, `src/sim/permanence.ts:212`) at full height; the search stays metered by `SIM_SEARCH_VISITS` 50,000 per wall tick (`src/core/constants.ts:319`) with the held tick.
- **The gather-take (D5, D23):** only when the aimed voxel holds finite water of n0 < 8 eighths; BFS by exact class (`currentClass`) over 6-neighbours holding finite water, never through permanent water, lava or `CLASS_MISSING`; order by BFS distance, then +y, −x, +x, −z, +z, −y; whole volumes until 8 eighths in all, the last voxel partial (written finite with m − k eighths); Manhattan radius ≤ `GATHER_RADIUS` 2; at most `GATHER_MAX_VOXELS` 8 voxels changed in all, the aimed one included **(plan: so at most 7 gathered; the spec's "8 extra at most", S7d:316, is read as a loose bound)**; a voxel whose column's 3 × 3 is not Published is skipped. Undo is exact through the existing path; `WATER_MOVED_UNDO` ("Can't undo there: the water has moved", `src/ui/world/blockHistory.ts:55`) when a voxel moved meanwhile. A take aimed at permanent water is refused `'permanent'` (`src/sim/edits.ts:446-447`). The history format does not change.
- **The stall fix b1 (D24):** the room mask (`src/sim/fluidSim.ts:1175`) applies only when a masked-in side is a candidate (S7d:323-329, verbatim); the share rule is unchanged.
- **Constants for SP7d's water live in `src/sim/simLimits.ts`** (D13), never in `src/core/constants.ts` (a global trigger of the map).
- **Language and tooling.** TypeScript strict, `erasableSyntaxOnly`; extensionless relative imports in `src/`. Plain-Node modules (`test/harness/impactMap.ts`, `metricCalls.ts`, `browserMap.ts`, `sentinels.ts`, `test/tools/select.ts`, `.github/scripts/*.mjs`) import only Node built-ins, `test/arch/scan.ts` and each other, with `.ts` extensions, and never `src/`, `vitest` or `test/thresholds.ts` (they run before `npm ci` in CI's `changes` job). A `.mjs` a TS test imports keeps its sibling `.d.mts` in step.
- **Layers** (`test/arch/rules/imports.ts`, no rule changes): `sim/` reads no clock; `sim/` value-imports from `gen/` only the five files SP7c pinned; `engine` imports `sim` type-only. Text through `textContent` only; no browser dialogs.
- **Heavy commands, one at a time.** Before each, `free -m` shows ≥ 6,000 MB available. Heavy: `npm test`, any vitest run of a metric file or of more than one unit file, `npm run test:goldens`, `npm run test:metrics*`, `npm run bench*`, a build, the smoke, `measure:chrome`, `node test/tools/select.ts`'s printed commands. Each runs in the foreground under **H** = `flock /home/maestre/Proyectos/world-imaginer-voxel/.superpowers/sdd/heavy.lock systemd-run --user --scope -q -p MemoryMax=6G -p MemorySwapMax=512M`, vitest with `--maxWorkers=4` (the caves files at 2), at most one headless Chrome. The lock path is absolute in every worktree (`.superpowers/` is untracked, not git-ignored: `git status` shows it as `??`; it is never staged, and `select.ts` drops it from a task's diff). H runs one executable: an env variable goes before H (`VAR=1 H cmd`) or as `H env VAR=1 cmd`, never `H VAR=1 cmd`; a compound command is `H sh -c '…'`. A single unit or arch file runs without H.
- **G** (the goldens; SP7c rulings R8, R31, R43; D20's caves rule) = H `sh -c 'rm -rf test/.cache/goldens-obs && UPDATE_GOLDENS=1 npx vitest run --project unit --project metrics-quick --maxWorkers=4 --exclude "**/caves.metric.ts" --exclude "**/cavesMetric.test.ts" && UPDATE_GOLDENS=1 npx vitest run --project metrics-quick test/metrics/caves.metric.ts --maxWorkers=2 && UPDATE_GOLDENS=1 npx vitest run --project unit test/unit/cavesMetric.test.ts --maxWorkers=2 && MERGE_GOLDENS=1 npx vitest run --project arch test/arch/goldensMerge.test.ts'`, then `git diff --exit-code HEAD -- test/goldens.json` (PASS: exit 0, no output). **(plan)** Task 6 confirms the `--exclude` form with `npx vitest list --project unit --project metrics-quick --filesOnly --exclude "**/caves.metric.ts" --exclude "**/cavesMetric.test.ts"` (neither file listed); if either is still listed, G is SP7c's form (one pass over both projects at `--maxWorkers=4`, then each SIGKILLed caves file alone at `--maxWorkers=2` into the same obs dir, then the merge) and `select.ts` prints that form. Whichever form: `region.metric.ts` or `dt1Sim.metric.ts` SIGKILLed in a pass is re-run alone at `--maxWorkers=2` into the same obs dir (R43).
- **The SDD tier rule** (spec §5.3; controller's call, from the user's approach):
  - **Tasks 1-11 (before the switch)** verify as SP7c did: H `npm run typecheck && npm test`, and G when the task touches `src/**`, `test/harness/**` or `test/goldens.json`.
  - **From Task 13** (after Task 10's commit, confirmed at MP1, Task 12) every implementation task and fix round verifies by: `node test/tools/select.ts --base <the task's parent commit>`, then each printed `H` line under H, one at a time; each printed `G` line only when printed; each printed `QUICK` line only when the task changes a metric's definition or its bound, or its brief names it. PASS: every command exits 0 and, after G, `git diff --exit-code HEAD -- test/goldens.json` is empty. A fix round re-selects from the same parent.
  - **The full pass** (milestone tier, §5.1) runs only at Task 27 (before the merge), after an environment change (OS, kernel, browser, driver, Node) and after a map bug is found. A miss the map should have selected is a **map bug**: a ruling, a fix to the map, and the affected tasks' selection re-run.
  - A local test that fails only by timing out and passes alone counts green (SP7c rulings R6); CI is the authority for golden equality.
  - **Known reds (ruled by the controller, 2026-12-15; spec D15 "the A2 reference moves in lockstep").** The A2 reference's R-A′ hunks and the four-column-cave unit test move with the runtime (Tasks 13-14), so A2 and `fluidStep.test.ts` read green at every water commit. Only these checks may read red, each scoped to itself: (1) `test/unit/bench.test.ts` "the flood pose at seed '42' …" (:4794), from Task 13 until Task 21; (2) `test/metrics/dt1Sim.metric.ts`' "the reload carried 0 deferred ticks …" check (:73-77), until Task 22, and (3) `test/metrics/fluidSim.metric.ts` F2's tests, until Task 21, each of (2) and (3) only from the task where it actually turned red. While one is open, a task's PASS is "every command exits 0 but that check"; any other failure is a FAIL; each commit message names the open ones; no gate or assertion is loosened.
- **The EC CPU-cap check** right before every bench and Chrome GPU run (Tasks 26, 27, 28): `/sys/class/power_supply/ADP1/online` reads 1; six own busy threads for 16 s sampled at 5, 10 and 14 s while busy (top-6 mean, `x86_pkg_temp`), stopped by their PIDs, then the same with 20. A cap (20 threads near 1.3 GHz below 70 °C; 6 threads falling to 1.6-1.8 GHz) or AC offline is a **STOP** for the user's EC reset; nothing is measured meanwhile.
- **GPU and browsers.** Chrome GPU cells only under PRIME on-demand, eDP-1 at 240 Hz proved by the pacing gate (4.165 ± 0.05 ms), eDP-1 primary or HDMI-1 disconnected by the user, 1-minute load ≤ 1.0, AC online, the EC check right before, the hottest thermal zone recorded; only the user switches PRIME or displays, the screen on and unlocked (**STOP** for the user's conditions in Tasks 26 and 28). Firefox runs are the user's, by hand.
- **Merges to `main` need the user's go-ahead** (Task 28).
- **Processes.** Never kill, signal or touch a process you did not start; no `pkill`, `killall` or pattern kill; stop your own only by explicit PID. Every served preview on its own free port: never 5183, 4190, 4211 or 4173 (4173 is the controller's Firefox preview). Every Chrome on a fresh `mktemp -d /tmp/wi10-XXXX` profile removed through its variable. Never touch `~/.cache/mesa_shader_cache`, `~/.nv` or the user's browsers; no desktop input; never change PRIME, displays, the kernel, GRUB or power settings.
- **Outward-facing actions.** Pushing `sp7d/water-simple-measure` is the controller's. The CI lane pushes `sp7d/lane-ci` and deletes only that ref's `regions-*` caches before a cold run (`gh cache list --ref refs/heads/sp7d/lane-ci --key regions- --limit 100`, `gh cache delete <id>`). Never rewrite history. `.superpowers/` is never committed.
- **Governance.** `test/thresholds.lock.json` changes only through `npm run test:accept-thresholds`, each change with one line in the SP7d spec's `## Threshold log` in the same push (`test/harness/governance.ts:54-55`), naming TIGHTEN or LOOSEN and its approval: Task 1 (`startedSps` + 'SP7d', TIGHTEN; `C7.waterWall` 'SP7d' → 'SP7f', LOOSEN of when, approval I), Task 15 (`A2.farSeaCaveShare` max 0, TIGHTEN). Recorded figures go to `test/metrics/.out/<name>.json` through a plain `test(…)`, never `metricTest` (which fails a part with no `THRESHOLDS` row); F3 `spillRederive` is one **(plan: no threshold row, no lock change; spec §13 lists it beside the threshold changes)**. Master amendments are pinned in `describe('master spec amendments (SP7d §14)')` in MST, created by Task 1 after the SP7c describe (MST:5074-5806), with its own `line(...)` helper; each test title names "SP7d spec §14 item n".
- **New unit test files** join the catch-all `rest` (no table edit) until Task 10; from Task 10 every new unit file is placed in the shard with the least summed `FILE_COST` (Task 10's check), never by default in `heavy-a`.
- **Commits.** Staging by explicit paths only (never `-A`, `.` or `-u`; never `.superpowers/`). Every commit message ends with the two trailer lines:
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`
  `Claude-Session: https://claude.ai/code/session_01Pida15wksGqd9gSbCgkKT1`
- **TDD.** Test first, watched failing for the stated reason; the verification above green before every commit.
- **Task reviews.** The reviewer checks each item it cannot verify from the diff in the code at HEAD and in later tasks, and resolves its own cannot-verify items. A requirement missing at HEAD that no later task supplies is blocking.

## Review Focus

Inputs or failure modes the spec implies but no task's tests named by the spec exercise, most likely to bite first; the owning task adds the test.

1. **A gather-take whose gathered voxels lie in a neighbouring column** (the aimed voxel at lx or lz 0 or 15): the neighbour column's entries, `entryAdded`/`entryRemoved`, its dirty mark and remesh, and an exact undo across both columns. Owner: **Task 18** (sim side; Task 19 adds the page's undo of the same case).
2. **Undo of a gather-take after the world is saved and reopened:** the stored step (`saves.ts`' `normalizeHistory`) keeps every gathered voxel with its entries, and undo after reload restores each exactly or refuses with `WATER_MOVED_UNDO`. Owner: **Task 19**.
3. **Water pasted over or beside a big permanent lake** (a paste box overlapping lake voxels, finite water inside and on top of permanent water): the lake stays full, nothing drains it, and the pasted water comes to rest under b1. Owner: **Task 17**.
4. **A renamed, deleted or untracked file in a task's diff:** a deleted file selects the rows whose declared data names it (the table at HEAD; a reader that stopped reading it changed too, so its own path selects it), a renamed one by its new path, an untracked new file is in the diff; none silently selects nothing. Owner: **Task 6**.
5. **The first touch of a big lake whose 3 × 3 window has a column not yet generated** (the lake path's `CLASS_MISSING`): the rim break parks and classifies nothing finite, and once the column arrives the lake is permanent and stays full. Owner: **Task 14**.

## File map

| file | responsibility | tasks |
|---|---|---|
| `src/core/ids.ts` | `'SP7f'` in `SubProjectId`/`SUB_PROJECTS` (30); `CURRENT_SP` 'SP7d'; header split sentence | 1 |
| `test/harness/sp.ts` | `SP_DEPS` SP7e `['SP7d', 'SP5c']`, SP7f `['SP7d']`; `STARTED_SPS` + 'SP7d' | 1 |
| `test/arch/sp.test.ts`, `test/unit/profiles.test.ts` | the SP pins | 1 |
| `test/thresholds.ts`, `test/thresholds.lock.json` | `C7.waterWall` → 'SP7f'; `A2.farSeaCaveShare` max 0; comments for F2/L15 re-posed and F3 `spillRederive` recorded | 1, 15, 20, 21 |
| `test/arch/masterSpec.test.ts` | the SP7d describe; pins rewritten for SP7f; MST:5525's sim-entry pin kept green as `src/sim/` grows (2, 13) | 1, 2, 13, 25, 27, 28 |
| `docs/superpowers/specs/2026-09-26-architecture-design.md` | master §14 items 1-5, 8 and SP12's `C7.waterWall` pointer (Task 1), 6, 7, 9 (Task 25), 10 (Task 27); M:158's sim line gains `simLimits.ts editLimits.ts (SP7d)` early (2, 13) | 1, 2, 13, 25, 27, 28 |
| `docs/superpowers/specs/2026-12-15-sp7d-water-simple-measure-design.md` | Status, Exit evidence, Threshold log, as built | 1-28 |
| `docs/superpowers/specs/2026-12-04-sp7c-water-sim-design.md` | the R78 minors (Exit evidence only) | 1 |
| `CLAUDE.md`, `README.md` | status lines; S1's saves note; SP7d paragraph | 1, 23, 27, 28 |
| `src/sim/editLimits.ts` (new) | leaf: `MAX_STEP_EDITS`, `MAX_COPY_SIDE` | 2 |
| `src/workers/workerLimits.ts` (new) **(plan name)** | leaf: `LIMBO_RETRY_MS` | 2 |
| `src/ui/crossSection/voxelPalette.ts` (new) **(plan name)** | leaf: `Rgb`, `VOXEL_COLORS`, `SEA_LEVEL_Y`, `voxelRgb` | 2 |
| `src/sim/edits.ts` | re-exports the leaf's constants (2); the gather-take in validation, `EditResult`'s gathered voxels, `gatherPlan` (18) | 2, 18 |
| `src/workers/protocol.ts` | imports the leaf (2); `EditedMsg`'s gathered voxels and their guard (18) | 2, 18 |
| `src/persist/saves.ts`, `src/ui/world/pasteBatch.ts` | import the leaf | 2 |
| `src/ui/world/blockHistory.ts` | imports the leaf (2); gathered voxels in the same step (19) | 2, 19 |
| `src/workers/taskHandler.ts`, `test/harness/nodeWorker.ts` | `LIMBO_RETRY_MS` from the leaf | 2 |
| `src/ui/crossSection/voxels.ts`, `test/harness/png.ts` | the palette from the leaf | 2 |
| `test/arch/impactMap.test.ts` (new) | leaves stay leaves (2; `simLimits.ts` joins, 13); `PLAIN_NODE` (3, 5, 6); map completeness, data and bundle edges (4); browser map completeness (5) | 2-6, 13 |
| `test/harness/metricCalls.ts` (new) **(plan)** | dependency-free `MetricCall`, `findMetricCalls` (moved from `metric.ts`, which re-exports them) | 3 |
| `test/harness/metric.ts` | re-exports `findMetricCalls`, `MetricCall` | 3 |
| `test/harness/impactMap.ts` (new) | rows, closures, global triggers, threshold hunks, selection (3); data and bundle edges, `mapProblems` (4); `srcFingerprint` (7); `isDocPath` widened (10); `DATA_EDGES` for the new reads (24, 26) | 3, 4, 7, 10, 24, 26 |
| `test/unit/impactMap.test.ts` (new) | map, selection, fingerprint units | 3, 4, 7 |
| `test/harness/browserMap.ts` (new) | browser rows, bench units, bundle closure, the `StaleCell` type (5); provenance, committed cells, staleness (7); `COMMITTED_CELLS` → `assets/sp7d` (26); `BENCH_UNIT_BANDS` (26; as built in `test/harness/benchUnitBands.ts`, Task 26b, SDD rulings R39) | 5, 7, 26 |
| `test/harness/sentinels.ts` (new) | canary files, sentinel bench row and unit, caves files | 6 |
| `test/tools/select.ts` (new), `test/unit/select.test.ts` (new) | the local selector CLI and its units; stale cells (7); `--project integration-serial` if trial B is adopted (11) | 6, 7, 11 |
| `test/bench/gates.ts`, `test/unit/benchGates.test.ts` | `BENCH_ONLY` (`parseBenchOnly`) | 7 |
| `test/bench/noise.bench.ts` | `BENCH_ONLY` read; provenance in its records (7); `SIM_TICK_PATH` → `assets/sp7d` (26) | 7, 26 |
| `test/tools/measureChrome.ts`, `test/unit/measureChrome.test.ts` | provenance in the cell JSON (7); `--legs` (8); `ASSETS` → `assets/sp7d`, `--legs`' band verdict per unit (26) | 7, 8, 26 |
| `src/ui/world/bench.ts`, `test/unit/bench.test.ts` | `&legs=`, units, the quiet-sim barrier (8); L15 re-posed (21) | 8, 21 |
| `test/metrics/g1.metric.ts`, `test/harness/benchFiles.ts`, `test/unit/benchFiles.test.ts` | leg runs refused as gated cells (`legRunProblem`, 8); gated reads from `assets/sp7d` (26) | 8, 26 |
| `.github/scripts/changes.mjs` | the selector, filtered matrices, full-pass triggers, self-test (9); lever E (10) | 9, 10 |
| `.github/scripts/shardLib.mjs`, `shardLib.d.mts` | `SELECTED_FILES`, `parseSelected`, `selectedShards`, `selectedArgs` (9); trial D (11) | 9, 11 |
| `.github/scripts/unitShards.mjs`, `metricShards.mjs`, `fastShards.mjs` (+ `.d.mts`) | `matrix`/`run` under the selection (9); lever C and the least-loaded rule (10) | 9, 10 |
| `test/unit/shards.test.ts` | selection cases (9); lever C and least-loaded placement (10) | 9, 10, 11 |
| `.github/workflows/ci.yml` | filtered matrices, guards, `ci-ok`, `workflow_dispatch`, lever J; cache key scope if free | 9, 10, 11 |
| `vitest.config.ts`, `package.json` (`test` script) | trial B (`integration` parallel, `integration-serial` for `abort.test.ts`), only if adopted | 11 |
| `test/harness/fileCost.ts` | re-read times after lever C, trials, F2 re-posed | 10, 11, 21 |
| `src/sim/simLimits.ts` (new) | `PERMANENT_BODY_VOXELS`, `GATHER_RADIUS`, `GATHER_MAX_VOXELS` | 13 |
| `src/sim/permanence.ts` | R-A′ at the marking, stats (13); lake water on the path, seed scan and `holdsTagged` (14) | 13, 14 |
| `test/unit/permanence.test.ts` | R-A′ and shared-path units | 13, 14 |
| `test/harness/permanenceRef.ts` | the reference in lockstep: R-A′'s count, footprint and ring (13); lake water as a path, `withheld` (14); the global flood over lake water, the counts by reason, `farSeaCaveShare`'s empty population (15) | 13, 14, 15 |
| `test/unit/water.test.ts` | its lake case, only if it moves | 14 |
| `test/metrics/caves.metric.ts` | `farSeaCaveShare` gated; the counts recorded | 15 |
| `test/harness/simScenarios.ts` | fixtures (16, 17, 19); `spillRederive` (20); F2 floods (21); DT1 (22) | 16, 17, 19, 20, 21, 22 |
| `test/harness/simWorld.ts` | the gather in `SimWorld.edit` | 19 |
| `test/metrics/fluidSim.metric.ts` | F1 re-read, fixtures lists (16, 17, 19); F3 `spillRederive` (20); F2 (21; its tests moved to `test/metrics/fluidSimF2.metric.ts` by Task 21c, which holds `SIM_TICK_JSON`) | 16, 17, 19, 20, 21 |
| `test/metrics/fluidSimF2.metric.ts` (new, Task 21c) | F2's tests; `SIM_TICK_JSON` → `assets/sp7d` (26) | 21c, 26 |
| `test/metrics/dt1Sim.metric.ts` | DT1's re-scanned edit | 22 |
| `src/sim/fluidSim.ts` | the stall fix, its module comment | 17 |
| `test/unit/fluidStep.test.ts` | the four-column cave under R-A′ and `within12` (13); the SP7d fixtures (16); the updated unit test, shore and paste cases (17); `bucketPlain` and `gatherPlane` leave nothing (19) | 13, 16, 17, 19 |
| `src/workers/simHandler.ts`, `test/unit/simHandler.test.ts` | gathered voxels through the edit reply (18); S1's in-process case (23) | 18, 23 |
| `test/unit/simEdits.test.ts`, `test/unit/protocol.test.ts` | gather units, the reply guard | 18 |
| the `type: 'edited'` and `ok: true` fakes the typecheck flags (`autosave`, `bench`, `blockHistory`, `coordinator`, `editPath`, `simClient`, `worldPage` unit tests; `test/metrics/clipboard.metric.ts`) | three zero-length gathered arrays each | 18, 19 |
| `src/engine/simClient.ts`, `src/ui/world/editPath.ts`, `src/ui/world/worldPage.ts` | the outcome's gathered voxels; `WiTest.take` | 19 |
| `test/unit/blockHistory.test.ts`, `editPath.test.ts`, `simClient.test.ts`, `worldPage.test.ts` | page-side gather units | 19 |
| `test/tools/uiSmoke.ts`, `test/unit/uiSmoke.test.ts` | `SP7D_POSES`, actions, sequences, shots | 24 |
| `docs/superpowers/specs/assets/sp7d/` (new) | `water.examples.json`, review PNGs (24); cells, `sim-tick.json` (26); `production-check.json` (28) | 24, 26, 28 |
| `test/baselines.json` | re-recorded rows with provenance | 26 |

## Lanes and checkpoints

| lane | tasks | worktree, branch | starts | merges into `sp7d/water-simple-measure` |
|---|---|---|---|---|
| main | 1, 25, 27, 28 | `/home/maestre/Proyectos/world-imaginer-voxel`, `sp7d/water-simple-measure` | now | — |
| measurement | 2-10 in order in the main tree; 11 in the CI worktree | main tree; Task 11: `/home/maestre/Proyectos/wiv-sp7d-ci`, `sp7d/lane-ci` | Task 2 after Task 1; **MP0**: the controller forks `sp7d/lane-ci` from Task 10's commit | **MP1** (Task 12) |
| water | 13-24 in order | main tree, `sp7d/water-simple-measure` | after Task 10's commit (MP0) | — |
| controller | 12 (MP1) | both | after Task 11's cold pairs, between two water tasks | `git merge --no-ff sp7d/lane-ci` |
| user + agent | 26 | main tree | after Tasks 21, 24, 25 and MP1 | — |

- **Order** (spec §3, §15's order paragraph): 1 → 2 … 10 → the water lane (13 … 24) beside the CI lane's 11 → MP1 (12) between two water tasks → 25 → 26 → 27 → 28. Tasks 11-12 mostly wait on CI runs, so they run as a second lane beside the first water tasks; heavy local commands stay one at a time under the shared lock.
- **MP0** (after Task 10's commit): the controller runs `git worktree add /home/maestre/Proyectos/wiv-sp7d-ci -b sp7d/lane-ci <Task 10's sha>`. From MP0 the water lane verifies by the tier rule (selected H).
- **MP1 (Task 12)**: the controller merges `sp7d/lane-ci` (Task 11's adopted levers) with `--no-ff`, records a selected cold pair and a full cold pair (spec §7.2: recorded, not a stop; a miss sends levers B/D and C back for another round while the water tasks go on), runs a full H and a full G at the merge and compares them with every water task's selection since MP0 (a miss is a map bug), and confirms the SDD tier rule. The worktree is removed after the merge.
- **The A2 reference in lockstep** (controller's ruling, 2026-12-15): in the water lane, `test/harness/permanenceRef.ts` is edited by Tasks 13, 14 and 15 in turn, and `test/unit/fluidStep.test.ts` by Tasks 13, 16, 17 and 19. Each water commit reads green except the conditional known-reds (Global Constraints), so MP1's full H and the CI pushes between water tasks read red only on those.
- **Shared files until MP1:** `.github/**`, `vitest.config.ts`, `package.json`, `test/harness/fileCost.ts`, `test/unit/shards.test.ts`, `test/tools/select.ts` and `test/unit/select.test.ts` are the CI lane's (Task 11); the water lane does not edit them (a new unit file joins `rest`; Task 21's `FILE_COST` re-read waits for MP1). `test/thresholds.ts`, `test/thresholds.lock.json`, `test/harness/sp.ts`, `src/core/ids.ts`, MST, the master and the SP7d spec's `## Threshold log` are the main and water lanes'; the CI lane hands any text for them off in its report. The SP7d spec's `## Exit evidence` gains, in Task 1, "### Measurement (Tasks 2-12)", "### Water (Tasks 13-24)", "### Laptop session (Task 26)" and "### Milestone and exit (Tasks 27-28)"; each lane appends inside its own.
- **User STOPs:** Task 26 (the EC check; the GPU conditions before any Chrome run; the user present for the session); Task 28 (the go-ahead before the merge; the production GPU conditions; the user's Firefox check). **Conditional STOPs:** an EC cap or AC offline before any bench or GPU run; any gate miss (no gate loosened); Task 20's `spillRederive` non-zero (its cause to the user before the exit, at the latest at Task 27); Task 27's exit cold pair past 6:00 (no job added, no sample reduced); a finding that would change generated output or a user decision.

---

## Tasks

**Shorthands used by Tasks 1-11** (the tier before the switch, Global Constraints' SDD rule; spec §5.3; from Task 13 every task verifies by the tier rule, and Task 12 is the controller's checkpoint):

- **VERIFY** = `free -m` shows ≥ 6,000 MB available, then H `sh -c 'npm run typecheck && npm test'`. PASS: exit 0 and vitest's last summary reads `Test Files  … passed` with no failed file (a file that fails only by timing out and passes alone counts green, SP7c rulings R6).
- **VERIFY+G** = VERIFY, then G (Global Constraints, the `--exclude` form or SP7c's form as recorded by Task 1 Step 7). PASS: every G invocation exits 0 and `git diff --exit-code HEAD -- test/goldens.json` exits 0 with no output.
- **COMMIT** = `git add <the listed paths>` (explicit paths only; never `-A`, `.`, `-u` or `.superpowers/`), then `git commit -F -` with this message (subject, a blank line, the two trailer lines):

  ```
  <subject>

  Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
  Claude-Session: https://claude.ai/code/session_01Pida15wksGqd9gSbCgkKT1
  ```

- A single unit or arch file runs without H: `npx vitest run --project unit <file>` / `npx vitest run --project arch <file>`.
- New unit test files of Tasks 3 and 6 join the catch-all `rest` with no table edit; Task 10 places them by the least-loaded rule.

---

### Task 1: First commit: SP7d started, 'SP7f' id and deps, `C7.waterWall` → 'SP7f' (approval I), master §14 items 1-5 and 8 with their MST pins, the R78 minors, status lines

**Lane:** main. **Depends on:** —. After its commit the measurement lane starts (Task 2).

**Files:**
- Modify `src/core/ids.ts`: header (:1-12) gains, after "…SP7e (lava and the tools meet the water).", the sentence "SP7d was split on 2026-12-15 into SP7d (simpler water, lighter measurement) and SP7f (the generated water fronts)."; `SubProjectId` (:13-16) and `SUB_PROJECTS` (:19-23) gain `'SP7f'` after `'SP7e'` (30 entries); `CURRENT_SP` (:34) → `'SP7d'`; its comment (:25-33): "…is the current SP (SP7c spec §15.1)." → "…started on 2026-12-05 (SP7c spec §15.1). SP7d (simpler water, lighter measurement) started on `<date>` and is the current SP (SP7d spec §13)." (`<date>`: the commit's date, `date +%F`).
- Modify `test/harness/sp.ts`: :26 `SP7e: ['SP7d', 'SP5c'],`, then a new line `SP7f: ['SP7d'],`; `STARTED_SPS` (:42) appends `'SP7d'`.
- Modify `test/arch/sp.test.ts` (:18-22, :34-58, :96-110) and `test/unit/profiles.test.ts` (:31-32): Step 1.
- Modify `test/thresholds.ts` (:145-149) and `test/thresholds.lock.json` (through `npm run test:accept-thresholds` only).
- Modify `test/arch/masterSpec.test.ts` (MST): header comment (:340-355) gains an SP7d paragraph; the new describe after the SP7c describe (:5074-5806); the pins listed in Step 1(e).
- Modify `docs/superpowers/specs/2026-09-26-architecture-design.md` (the master): item 1 after the SP7c split paragraph (M:1949); item 2 SP7d's entry (M:2028-2032); item 3 SP7f's entry after SP7e's (M:2034-2043), before SP8a's header (M:2045); item 4 SP7e's header (M:2034) and contents line (M:2035); item 5 §2.5's union (M:408); item 8 (M:2045, M:2133, M:2135); SP12's `C7.waterWall` pointer (M:2121). Exact text below.
- Modify `docs/superpowers/specs/2026-12-04-sp7c-water-sim-design.md` (Exit evidence only: the R78 minors, spec §13 S7d:432).
- Modify `docs/superpowers/specs/2026-12-15-sp7d-water-simple-measure-design.md`: `## Exit evidence` (:520-522) keeps its parenthesis and gains four empty subsections `### Measurement (Tasks 2-12)`, `### Water (Tasks 13-24)`, `### Laptop session (Task 26)`, `### Milestone and exit (Tasks 27-28)`; `## Threshold log` (:524-526) gains its first line.
- Modify `CLAUDE.md:9`, `README.md:9`: each line's closing "; SP7d (the generated water fronts) and SP7e (lava and the tools meet the water) follow." → "; SP7d was split into SP7d and SP7f (2026-12-15): SP7d (simpler water, lighter measurement) is in progress; SP7e (lava and the tools meet the water) and SP7f (the generated water fronts) follow."

**Master text (items 1-5, 8 and SP12's pointer; spec §14; (plan) marks wording the spec leaves to the plan):**
- **Item 1**, a paragraph of its own after M:1949: `SP7d was split on 2026-12-15 into SP7d and SP7f (the user: "Dos SP: primero simplificar el agua y las mediciones"): SP7d (simpler water, lighter measurement) and SP7f (the generated water fronts).`
- **Item 2**, SP7d's entry replaces M:2028-2032, exactly five lines:
  - L0 `` **SP7d — Simpler water, lighter measurement** (M+; SP7c). Spec: `2026-12-15-sp7d-water-simple-measure-design.md`. ``
  - L1 `- The derived impact map, tiers and sentinels, the Chrome bench per leg, fingerprints, CI on the selector with its levers; big generated water endless (R-A′, > 1,000 voxels), the bucket's gather-take, the shore spread.` **(plan wording of the spec's "Contents")**
  - L2 `- **Deliverable:** "a task measures only what it changes; big lakes stay full, small water still drains, and the bucket leaves nothing behind".`
  - L3 `- Received from SP7c (its spec §17; amended by SP7c): ` + M:2032's text from `the user's remark at SP7c's drain-pace review` to the line's end, verbatim (the remark and the Task 51 observations).
  - L4 `- **Exit:** as the SP7d spec §16.`
- **Item 3**, SP7f's entry, a blank line after SP7e's MVP line (M:2043), exactly six lines:
  - L0 `**SP7f — The generated water fronts** (size set by the SP7f spec; SP7d)`
  - L1 `` - wallFront5 and the fronts of SP7a's Task 47 (the SP7a spec §13.9's `wallFrontN` links); `C7.waterWall`'s final definition and bound (its row `activeFrom` 'SP7f', approval I of the SP7d spec); the coast's fill (the SP7b spec §17; Point 3 (a)); the reset of the horizontal distance after a fall; a `GENERATOR_VERSION` bump. SP7d's permanent generated bodies follow the same permanent flows, so the reset after a fall applies to their spills too. `` **(plan wording)**
  - L2 `- Received from SP7a (via the SP7b split) (moved from SP7d by the SP7d split): ` + M:2030's text after its first `: `, verbatim.
  - L3 `- Received from SP7b (its spec §17; amended by SP7b) (moved from SP7d by the SP7d split): ` + M:2031's text after its first `: `, verbatim.
  - L4 `- Received from SP7c (its spec §17; amended by SP7c) (moved from SP7d by the SP7d split): ` + M:2032's text from its start through `holds for SP7d's water design.`, verbatim (the woken fronts, the finite spills, the bump's ticks, and the remark copied: it also stays in SP7d's L3).
  - L5 `- **Exit:** as the SP7f spec.` **(plan)**
  The marker form is SP7e's precedent (M:2037 "(moved from SP7c by the SP7c split)"), so no line starts with MST's `FROM_SP7C` prefix (MST:5116) and its "four Received from SP7c lines" count holds.
- **Item 4**: M:2034's parenthesis → `(size set by the SP7e spec; SP7d, SP5c)`; M:2035 gains at its end ` SP7d's classes (R-A′) give lava pools their class by the same rule if SP7e keeps one classifier.` **(plan placement)**
- **Item 5**: M:408 `|'SP7e'|'SP8a'` → `|'SP7e'|'SP7f'|'SP8a'`.
- **Item 8**: M:2045 `in parallel with SP5a-SP7d)` → `in parallel with SP5a-SP7f)`; M:2133 `(alongside SP4b-SP7e;` → `(alongside SP4b-SP7f;`, and `then SP7d and SP7e after SP7c in either order (alongside SP8a/SP8b; SP7d and SP8b both bump` → `then SP7d after SP7c, then SP7e and SP7f after SP7d in either order (alongside SP8a/SP8b; SP7f and SP8b both bump`; M:2135 `the water fronts in SP7d, lava and the tools meeting the water in SP7e.` → `big lakes that stay full and a bucket that leaves nothing behind in SP7d, lava and the tools meeting the water in SP7e, the water fronts in SP7f.`; M:2131 (critical path) unchanged.
- **SP12's pointer** (a one-line amendment outside spec §14; the controller's ruling, 2026-12-15: it follows the user's split, so no new user word): in SP12's `- Received from SP6a (its spec §14; amended by SP6a): ` line (M:2121), `` `C7.waterWall` (→ SP7d: the SP7a spec's rulings R24 item 1; amended by SP7a) `` → `` `C7.waterWall` (→ SP7f, by the SP7d split: the SP7a spec's rulings R24 item 1; amended by SP7a) ``; the rest of the line verbatim.

**Interfaces:** Consumes `currentSpOf`, `validateStarted`, `spEntry` (MST:645-651), `partChanges`/`diffGovernance` (`test/harness/lock.ts`). Produces `CURRENT_SP === 'SP7d'`; `SUB_PROJECTS.length === 30`; `SP_ORDER` … 'SP7d', 'SP7e', 'SP7f', 'SP8a' …; `SP_DEPS.SP7e` `['SP7d', 'SP5c']`, `SP_DEPS.SP7f` `['SP7d']`; `THRESHOLDS.C7.waterWall` `{ max: 3.3, activeFrom: 'SP7f' }`; `describe('master spec amendments (SP7d §14)')` with `line()`; the log line `- <date> — SP7d Task 1: startedSps gains 'SP7d' (TIGHTEN, spec §13); C7.waterWall activeFrom 'SP7d' → 'SP7f' (LOOSEN of when, approval I: "Sí, a SP7f (Recomendado)").`

- [ ] **Step 1: Write the failing tests.**
  (a) `test/arch/sp.test.ts`: :18 title "SP7d has started and is the current SP (SP7d spec §13)", the list ending `'SP7b', 'SP7c', 'SP7d'`, `CURRENT_SP` and `currentSpOf(STARTED_SPS)` `'SP7d'`; :34 "SP_DEPS covers all 30 sub-projects and SP_ORDER follows it", the literal with `'SP7f'` after `'SP7e'`; the comment gains "SP7d into SP7d and SP7f, SP7f after SP7e (SP7d spec §13)"; :43 → `expect(SP_ORDER.indexOf('SP7f')).toBe(SP_ORDER.indexOf('SP7e') + 1); expect(SP_ORDER.indexOf('SP7f') + 1).toBe(SP_ORDER.indexOf('SP8a'));`; :53-55 the list gains `SP_DEPS.SP7f` and reads `[['SP3c', 'SP5c'], ['SP6a'], ['SP6b', 'SP5a'], ['SP7a'], ['SP7b'], ['SP7c'], ['SP7d', 'SP5c'], ['SP7d']]`; :96 title "… SP7d needs SP7c; SP7e needs SP7d and SP5c; SP7f needs SP7d", :107-109 →
  ```ts
  expect(validateStarted([...upTo7a, 'SP7b', 'SP7c', 'SP7e'])).toEqual(['SP7e started before its dependency SP7d']);
  expect(validateStarted([...upTo7a, 'SP7b', 'SP7c', 'SP7d', 'SP7e'])).toEqual([]);
  expect(validateStarted([...upTo7a, 'SP7b', 'SP7c', 'SP7f'])).toEqual(['SP7f started before its dependency SP7d']);
  expect(validateStarted([...upTo7a, 'SP7b', 'SP7c', 'SP7d', 'SP7f', 'SP7e'])).toEqual([]);
  ```
  (b) `test/unit/profiles.test.ts:31-32`: the title gains "; SP7d spec §13", `expect(CURRENT_SP).toBe('SP7d')`.
  (c) MST, the new describe `describe('master spec amendments (SP7d §14)', () => { const line = (head: string): string => …` (as MST:5075-5079), with constants transcribed from the master at 848ac217 (`git show 848ac217:docs/superpowers/specs/2026-09-26-architecture-design.md`, lines 2030-2032; the reviewer compares): `M2030_BODY`, `M2031_BODY` (each line's text after its first `: `), `M2032_FRONTS` (M:2032 after its first `: ` through `holds for SP7d's water design.`), `M2032_KEPT` (from `the user's remark at SP7c's drain-pace review` to the end). Tests, each title naming "SP7d spec §14 item n":
  - "§10's SP7d split paragraph (SP7d spec §14 item 1)": `text` contains item 1's paragraph; its index is greater than the index of `SP7c was split on 2026-12-04 into SP7c and SP7e`.
  - "§10's SP7d entry (SP7d spec §14 item 2)": `spEntry('SP7d', 'SP7e').trimEnd().split('\n')` equals the five lines above (L3 = prefix + `M2032_KEPT`); the entry contains none of `wallFront5`, `` `C7.waterWall` ``, `drops saved ticks by genKey`.
  - "§10's SP7f entry (SP7d spec §14 item 3)": `spEntry('SP7f', 'SP8a').trimEnd().split('\n')` equals the six lines above (L2-L4 = marker prefixes + `M2030_BODY`, `M2031_BODY`, `M2032_FRONTS`); `headers()` names SP7d in SP7f's parenthetical; `SP_DEPS.SP7f` equals `['SP7d']`; `text.split('\n').filter((l) => l.startsWith('- Received from SP7c (its spec §17; amended by SP7c): '))` has length 4.
  - "SP7e's entry (SP7d spec §14 item 4)": `headers().find((h) => h.id === 'SP7e')?.paren` is `'size set by the SP7e spec; SP7d, SP5c'`; `spEntry('SP7e', 'SP7f')` contains `SP7d's classes (R-A′) give lava pools their class by the same rule if SP7e keeps one classifier.`; `SP_DEPS.SP7e` equals `['SP7d', 'SP5c']`.
  - "§2.5's union (SP7d spec §14 item 5)": the union equals `[...SUB_PROJECTS]`; its slice SP7a … SP8a is `['SP7a', 'SP7b', 'SP7c', 'SP7d', 'SP7e', 'SP7f', 'SP8a']`.
  - "the critical path, parallelism, visible value and SP8a's header (SP7d spec §14 item 8)": `line('In parallel: ')` contains `(alongside SP4b-SP7f;` and `then SP7d after SP7c, then SP7e and SP7f after SP7d in either order (alongside SP8a/SP8b; SP7f and SP8b both bump`; `line('Visible value in every SP: ')` contains `big lakes that stay full and a bucket that leaves nothing behind in SP7d, lava and the tools meeting the water in SP7e, the water fronts in SP7f.`; `spEntry('SP8a', 'SP8b').split('\n')[0]` contains `in parallel with SP5a-SP7f)`; `line('Critical path: ')` is unchanged (the literal at 848ac217).
  - "SP7d started; `C7.waterWall` waits for SP7f (SP7d spec §13, approval I)": `STARTED_SPS` contains 'SP7d' and neither 'SP7e' nor 'SP7f'; `CURRENT_SP` is 'SP7d'; `THRESHOLDS.C7?.waterWall` equals `{ max: 3.3, activeFrom: 'SP7f' }`.
  The section-completeness test (`expectSectionItemsPinned(…, 'SP7d spec §14', 10)`) lands with item 10 (Task 27), not here: items 6, 7, 9 and 10 have no pin yet.
  (d) MST header comment: an SP7d paragraph after SP7c's (:340-355) naming the split, the describe, `spEntry('SP7e', 'SP8a')` → `spEntry('SP7e', 'SP7f')`, and SP7d's moved lines read from SP7f's entry.
  (e) MST pins rewritten in place (verified at 848ac217; each named in the commit message; any other pin that fails by the same cause is rewritten by the same rule and named too):
  - `activeFrom` 'SP7d' → 'SP7f' for `waterWall`: :2598, :4143, :4583, :4599 (and :4575's `(its row \`activeFrom\` 'SP7d')` now read from `spEntry('SP7f', 'SP8a')` as `(its row \`activeFrom\` 'SP7f', approval I of the SP7d spec)`).
  - the ten `spEntry('SP7e', 'SP8a')` (:350 comment, :1469, :3567, :4273, :4540, :4715, :5234, :5389, :5630, :5767) → `spEntry('SP7e', 'SP7f')`; :1469's loop gains `spEntry('SP7f', 'SP8a')`.
  - the unions :3718, :4589, :5273: `'SP7e', 'SP8a'` → `'SP7e', 'SP7f', 'SP8a'`.
  - SP7d's entry lines that item 3 moves, re-pointed at `spEntry('SP7f', 'SP8a')` with the marker prefixes: :4272 (`- Received from SP7a (via the SP7b split) (moved from SP7d by the SP7d split): `), :4572-4584 (SP7b item 4's test: header pin → SP7f's L0, lines[1] → SP7f's L1, the SP7a line by the new prefix), :4976-4979 (`receivedOf('SP7d', …)` → SP7f's L3 body), :5052-5054 (`SP7D_OBSERVATION` read from SP7f's entry; `cortan abruptamente` absent from SP7c's and SP7d's), :5261-5267 (SP7c item 4's test: SP7f's L3 ends with the reset note), :5122-5127 (`RECEIVED_FROM_SP7C.SP7d` → SP7d's new L3) and :5629 (SP7d's phrases → `['first design point', SIMPLIFY, SEA_CAVE_WISH, BUCKET_RESIDUE]`; a sixth row `['SP7f', spEntry('SP7f', 'SP8a'), ['reset after a fall', 'drops saved ticks by genKey']]` checking SP7f's L4 instead of the `FROM_SP7C` line).
  - SP7e's header pin :5255-5257 → `'size set by the SP7e spec; SP7d, SP5c'`, `['SP7d', 'SP5c']`.
  - the parallelism, visible-value and SP8a pins: :1486-1488, :3680, :3704-3706, :4710-4713, :5280-5283 → item 8's text.
  - SP12's `C7.waterWall` pointer: :4342 → `named[1]!.startsWith(' (→ SP7f, by the SP7d split: the SP7a spec\'s rulings R24 item 1; amended by SP7a)')` with the message "SP12's `C7.waterWall` → SP7f", its comment (:4337-4338) gaining "SP7f since the SP7d split"; :4692 → `` toContain('`C7.waterWall` (→ SP7f, by the SP7d split: the SP7a spec\'s rulings R24 item 1; amended by SP7a)') ``.
- [ ] **Step 2: Run them, expect FAIL.** `npx vitest run --project arch test/arch/sp.test.ts` (FAIL: `CURRENT_SP` 'SP7c', 29 sub-projects); `npx vitest run --project unit test/unit/profiles.test.ts` (FAIL: 'SP7c'); `npx vitest run --project arch test/arch/masterSpec.test.ts` (FAIL: `no SP7f header after SP7e in §10`, the waterWall pins).
- [ ] **Step 3: Implement** `src/core/ids.ts`, `test/harness/sp.ts`, the master items 1-5 and 8 and SP12's pointer, MST's describe and pins as listed.
- [ ] **Step 4: Thresholds.** `test/thresholds.ts:145-149`: the comment gains "SP7d spec approval I ("Sí, a SP7f (Recomendado)"; a LOOSEN of when): `waterWall` follows the generated fronts to SP7f, which owns its final definition and bound."; :149 `waterWall: { max: 3.3, activeFrom: 'SP7f' },`. Run `npm run test:accept-thresholds`; the SP7d spec's `## Threshold log` gains `- <date> — SP7d Task 1: startedSps gains 'SP7d' (TIGHTEN, spec §13); C7.waterWall activeFrom 'SP7d' → 'SP7f' (LOOSEN of when, approval I: "Sí, a SP7f (Recomendado)").`
- [ ] **Step 5: Docs.** The SP7d spec's four Exit-evidence subsections; `CLAUDE.md:9`, `README.md:9` as listed. The SP7c spec's `## Exit evidence` gains, before `## Threshold log` (:1736), `### Minors closed by SP7d's first commit (rulings R78)` with three bullets: (1) §13.3 check 7's two bucket items, covered by Task 50's Chrome Step 2 (S7c:1672); (2) the job tables of push runs 49115561049 (6:14 wall) and 49132163089 (6:02), read with `gh run view <id> --json jobs` (each job's name, start, end, duration; the wall from the first job's start to `ci-ok`'s end), in the table form of `### CI at the exit (Task 49)`; (3) in `### The user's check (Task 51)`, the two AskUserQuestion choices quoted with their "(Recomendado)" suffix and named as option choices, as `.superpowers/sp7c/decisions.md` records them (the 2026-12-13 routing entry): S7c:1725's `The user chose "Cerrar SP7c; arranca SP7d"` → `The user chose the option "Cerrar SP7c; arranca SP7d (Recomendado)"`, and S7c:1731's `The user's choice ("Junto a la simplificación")` → `The user's option choice ("Junto a la simplificación (Recomendado)")`; `"Queda anotado en el backlog"` (S7c:853, :1729) is the user's own words and stays as it is.
- [ ] **Step 6: Run, expect PASS.** The three commands of Step 2, then `npx vitest run --project arch test/arch/thresholds.test.ts test/arch/governance.test.ts` → PASS (the lock and the log line agree; `test/harness/governance.ts:54-55` sees the spec change).
- [ ] **Step 7: VERIFY+G.** Before the first G, record G's form once: `npx vitest list --project unit --project metrics-quick --filesOnly --exclude "**/caves.metric.ts" --exclude "**/cavesMetric.test.ts"`; if neither caves file is listed, G is Global Constraints' `--exclude` form, else SP7c's form (one pass at `--maxWorkers=4`, then each SIGKILLed caves file alone at `--maxWorkers=2`, then the merge); the form goes to the report (Task 6 pins it in `select.ts`).
- [ ] **Step 8: COMMIT** subject `chore(sp7d): split SP7d into SP7d and SP7f; start SP7d` (body: the MST pins rewritten, by line); paths `src/core/ids.ts test/harness/sp.ts test/arch/sp.test.ts test/unit/profiles.test.ts test/thresholds.ts test/thresholds.lock.json test/arch/masterSpec.test.ts docs/superpowers/specs/2026-09-26-architecture-design.md docs/superpowers/specs/2026-12-04-sp7c-water-sim-design.md docs/superpowers/specs/2026-12-15-sp7d-water-simple-measure-design.md CLAUDE.md README.md`.

---

### Task 2: Hub edges cut (three leaves) + the leaf arch rule

**Lane:** measurement. **Depends on:** 1.

**Files:**
- Create `src/sim/editLimits.ts` (no imports): `MAX_STEP_EDITS` and `MAX_COPY_SIDE` with their doc comments moved from `src/sim/edits.ts:115-124` (the "Declared once here …" sentence reworded to name this leaf and its importers).
- Create `src/workers/workerLimits.ts` (no imports): `LIMBO_RETRY_MS` with its doc, from `src/workers/taskHandler.ts:150-151`.
- Create `src/ui/crossSection/voxelPalette.ts`: `Rgb` (:27), `flat` (:28-34), `VOXEL_COLORS` (:36-108), `COLOR_OF_TYPE` (:110), `STATE_RGB` (:111-113), `SEA_LEVEL_Y` (:115-116), `WATER_FADE`, `WATER_FLOOR` (:117-119) and `voxelRgb` (:121-134) moved from `src/ui/crossSection/voxels.ts`, with the imports they use (`SEA_LEVEL` from `src/core/constants.ts`; `FLAT_COLORS`, `LAVA_COLOR` from `src/textures/flatColors.ts`; `FLUID_LAVA`, `FLUID_NONE`, `fluidFalling`, `fluidLevel`, `fluidType` from `src/world/blocks/fluid.ts`; `AIR`, `REGISTRY` from `src/world/blocks/index.ts`).
- Create `test/arch/impactMap.test.ts`.
- Modify `src/sim/edits.ts:115-124` → `export { MAX_STEP_EDITS, MAX_COPY_SIDE } from './editLimits';` (plus a value import if `edits.ts` itself uses them).
- Modify `src/workers/protocol.ts:55` → `import { MAX_COPY_SIDE, MAX_STEP_EDITS } from '../sim/editLimits';` and `import type { Edit, EditRefusal } from '../sim/edits';`.
- Modify `src/persist/saves.ts:27`, `src/ui/world/blockHistory.ts:41` → value import from the leaf; `src/ui/world/pasteBatch.ts:27` → `import { MAX_STEP_EDITS } from '../../sim/editLimits';` and `import type { Edit } from '../../sim/edits';`.
- Modify `src/workers/taskHandler.ts:150-151` → `import { LIMBO_RETRY_MS } from './workerLimits';` and `export { LIMBO_RETRY_MS };` (`test/unit/worldProtocol.test.ts:25` keeps importing it from the handler).
- Modify `test/harness/nodeWorker.ts:30` → `import { LIMBO_RETRY_MS } from '../../src/workers/workerLimits';`.
- Modify `src/ui/crossSection/voxels.ts`: imports the moved names from `./voxelPalette` and re-exports `Rgb`, `VOXEL_COLORS`, `SEA_LEVEL_Y`, `voxelRgb` (callers `src/ui/inspector/sliceModel.ts:57`, `src/ui/world/buildHud.ts:16`, `test/unit/crossSectionVoxels.test.ts:12`, `test/unit/sliceModel.test.ts:22` unchanged).
- Modify `test/harness/png.ts:10` → `from '../../src/ui/crossSection/voxelPalette'`; its comment (:22) names the leaf; `:23`'s re-export unchanged.
- Modify the master M:158 and MST :5525-5531 (note below).
- Modify the SP7d spec `### Measurement`: the remaining value edges across layers whose imported names are all ALL_CAPS, listed; D18's **UNCONFIRMED** count resolved.

> **MST:5525 kept green (plan).** MST:5525-5531 ("§1's sim entry lists every module in src/sim/") pins `readdirSync('src/sim')` equal to the master's §1 sim line, so a new `src/sim/` file fails `npm test` unless the line names it. This task lands the `editLimits.ts` half of §14 item 9 early: M:158 becomes `    sim/fluidSim.ts permanence.ts simReader.ts permanentFlow.ts drainMap.ts simAccess.ts (SP7c) edits.ts diffStore.ts (SP5a) editLimits.ts (SP7d)   L2` (appended, so `layoutEntry(/^\s+sim\/fluidSim\.ts /)` and MST:1432's token `edits.ts diffStore.ts (SP5a)` still match); MST:5525's title gains "; SP7d's leaf (SP7d D18)", its expected entry and file list gain `editLimits.ts`. Task 13 inserts `simLimits.ts ` before `editLimits.ts (SP7d)`; Task 25 pins that final line as item 9.

**Interfaces:** Produces `export const MAX_STEP_EDITS = 32_768; export const MAX_COPY_SIDE = 64;` (`src/sim/editLimits.ts`, no imports); `export const LIMBO_RETRY_MS = 16;` (`src/workers/workerLimits.ts`, no imports); `export type Rgb = readonly [number, number, number]; export const VOXEL_COLORS; export const SEA_LEVEL_Y: number; export function voxelRgb(state: number, fluid: number, depth: number): Rgb` (`src/ui/crossSection/voxelPalette.ts`, value-importing only `src/core/constants.ts`, `src/textures/flatColors.ts`, `src/world/blocks/fluid.ts`, `src/world/blocks/index.ts`). In `test/arch/impactMap.test.ts`: `const LEAVES: Readonly<Record<string, readonly string[]>>` (leaf → allowed value-closure prefixes: `src/sim/editLimits.ts` and `src/workers/workerLimits.ts` `[]`; `src/ui/crossSection/voxelPalette.ts` `['src/core/', 'src/textures/flatColors.ts', 'src/world/blocks/']` **(plan: spec §4.2's rule names only `core/` constants; `voxelRgb` needs `REGISTRY` and the flat colours, so this leaf may also reach the block registry and the colour table, which import nothing of the sim, UI or workers)**), tests "leaves stay leaves (SP7d D18)" (each leaf's non-type closure ⊆ itself ∪ other leaves ∪ its prefixes) and "the three hub edges stay cut (SP7d D18)" (`src/workers/protocol.ts`, `src/persist/saves.ts`, `src/ui/world/blockHistory.ts`, `src/ui/world/pasteBatch.ts` value-import nothing from `src/sim/edits.ts`; `test/harness/nodeWorker.ts` nothing from `src/workers/taskHandler.ts`; `test/harness/png.ts` nothing from `src/ui/crossSection/voxels.ts`), over `scanFile`/`extractEdges`/`resolveTarget` (`test/arch/scan.ts`) with a local closure helper Task 3 replaces.

- [ ] **Step 1: Write the failing test** `test/arch/impactMap.test.ts`. A local `valueClosure(path: string): Set<string>`: BFS from `path` over `extractEdges(p, readFileSync(join(ROOT, p), 'utf8'))`, every kind but `'type'` and `'type-import-expr'`, each target through `resolveTarget(p, e.spec, e.kind, ROOT)`, following `kind === 'repo'` paths. Tests:
  ```ts
  test('leaves stay leaves (SP7d D18)', () => {
    for (const [leaf, prefixes] of Object.entries(LEAVES)) {
      expect(existsSync(join(ROOT, leaf)), `${leaf} exists`).toBe(true);
      const outside = [...valueClosure(leaf)].filter((f) => f !== leaf && !(f in LEAVES) && !prefixes.some((p) => f.startsWith(p)));
      expect(outside, leaf).toEqual([]);
    }
  });
  test('the three hub edges stay cut (SP7d D18)', () => {
    const cut: ReadonlyArray<readonly [string, string]> = [
      ['src/workers/protocol.ts', 'src/sim/edits.ts'], ['src/persist/saves.ts', 'src/sim/edits.ts'],
      ['src/ui/world/blockHistory.ts', 'src/sim/edits.ts'], ['src/ui/world/pasteBatch.ts', 'src/sim/edits.ts'],
      ['test/harness/nodeWorker.ts', 'src/workers/taskHandler.ts'], ['test/harness/png.ts', 'src/ui/crossSection/voxels.ts'],
    ];
    for (const [from, to] of cut) expect(valueTargets(from), `${from} → ${to}`).not.toContain(to);
  });
  ```
  (`valueTargets(from)`: the resolved repo targets of `from`'s non-type edges, one hop.)
- [ ] **Step 2: Run, expect FAIL.** `npx vitest run --project arch test/arch/impactMap.test.ts` → FAIL: `src/sim/editLimits.ts exists` false; `src/workers/protocol.ts → src/sim/edits.ts` present.
- [ ] **Step 3: Implement** the three leaves and the import moves listed under Files; the master M:158 and MST :5525-5531 per the note above.
- [ ] **Step 4: Run, expect PASS.** The Step 2 command → PASS; `npx vitest run --project arch test/arch/imports.test.ts` → PASS (no layer rule changed); `npx vitest run --project arch test/arch/masterSpec.test.ts` → PASS.
- [ ] **Step 5: Record the remaining constant-only edges** (D18's **UNCONFIRMED** count; spec §4.2): a scratch script under the scratchpad (never committed) over `scanTree(ROOT)` listing every `'value'` import whose source and target layers differ (`layerOf`) and whose imported names are all `/^[A-Z][A-Z0-9_]*$/`; the list (from → to, names) and its count go to the SP7d spec's `### Measurement`. None is cut here (spec: only the three hub edges and the three other constant-only importers of `sim/edits`).
- [ ] **Step 6: VERIFY+G.**
- [ ] **Step 7: COMMIT** subject `refactor(sp7d): cut the three hub edges into leaf modules (SP7d D18)`; paths `src/sim/editLimits.ts src/workers/workerLimits.ts src/ui/crossSection/voxelPalette.ts test/arch/impactMap.test.ts src/sim/edits.ts src/workers/protocol.ts src/persist/saves.ts src/ui/world/blockHistory.ts src/ui/world/pasteBatch.ts src/workers/taskHandler.ts test/harness/nodeWorker.ts src/ui/crossSection/voxels.ts test/harness/png.ts docs/superpowers/specs/2026-09-26-architecture-design.md test/arch/masterSpec.test.ts docs/superpowers/specs/2026-12-15-sp7d-water-simple-measure-design.md`.

---

### Task 3: `impactMap.ts`: derived rows, closures, global triggers, threshold hunks per id; units

**Lane:** measurement. **Depends on:** 2.

**Files:**
- Create `test/harness/metricCalls.ts` (imports only `node:fs`, `node:path`): `MetricCall`, `walk` and `findMetricCalls` moved verbatim from `test/harness/metric.ts:113-152`.
- Modify `test/harness/metric.ts`: :113-152 replaced by `import { findMetricCalls, type MetricCall } from './metricCalls';` and `export { findMetricCalls, type MetricCall };` (`coverageErrors` at :154 unchanged; `test/arch/thresholds.test.ts:7` unchanged).
- Create `test/harness/impactMap.ts` (imports only `node:*` and `'../arch/scan.ts'`, `'./metricCalls.ts'`, with `.ts` extensions).
- Create `test/unit/impactMap.test.ts` (joins `rest`).
- Modify `test/arch/impactMap.test.ts`: `valueClosure` → `buildImpactMap(ROOT).closureOf`; a test "the map modules import only Node built-ins and each other (SP7d §4.1)" over `const PLAIN_NODE = ['test/harness/impactMap.ts', 'test/harness/metricCalls.ts', 'test/arch/scan.ts']` (Tasks 5-7 append `browserMap.ts`, `sentinels.ts`, `test/tools/select.ts`): every edge of each is `builtin` or a repo path in `PLAIN_NODE`, and every relative specifier ends in `.ts`.

> **Closures reach every repo path (plan).** `test/unit/shards.test.ts` value-imports `.github/scripts/{unitShards,metricShards,fastShards,shardLib}.mjs`; closures limited to `src/` and `test/` would make every CI-script edit (Tasks 9-11) unplaceable. A closure holds every repo path the edges reach (in practice `src/`, `test/` and `.github/scripts/`).

**Interfaces:** Consumes `extractEdges`, `resolveTarget`, `listFiles`, `ROOT`, `EdgeKind` (`test/arch/scan.ts`, imported as `'../arch/scan.ts'`). Produces:
- `metricCalls.ts`: `export interface MetricCall { file: string; id: string; parts: string[]; outName: string | null }`; `export function findMetricCalls(root: string): MetricCall[]` (behaviour of `metric.ts:134-152`, unchanged).
- `export type RowKind = 'unit' | 'integration' | 'metric' | 'golden' | 'bench';`
- `export interface ImpactRow { readonly kind: RowKind; readonly key: string; readonly file: string; readonly id: string | null; readonly closure: ReadonlySet<string> }` — `key` is `` `${kind}:${file}` ``, a metric row's `` `metric:${file}#${id}` ``; unit rows are `test/unit/**/*.test.ts`, integration rows `test/integration/**/*.test.ts`, metric rows one per `(file, id)` of `findMetricCalls`, golden rows each `test/**` file calling `expectGolden(` (their `id` null; G runs when one is selected), the bench row `test/bench/noise.bench.ts`.
- `export interface ImpactMap { readonly root: string; readonly rows: readonly ImpactRow[]; closureOf(file: string): ReadonlySet<string> }`; `export function buildImpactMap(root: string): ImpactMap`. A closure holds the file, every repo file reached by edges of every kind except `'type'` and `'type-import-expr'` (`'worker'` included), and the declared data and bundle edges of each file in it (Task 4; empty tables here); a `'dynamic-nonliteral'` edge makes the row wide (its closure answers every path).
- `export const GLOBAL_TRIGGERS: readonly string[] = ['vitest.config.ts', 'vite.config.ts', 'package.json', 'package-lock.json', '.nvmrc', 'tsconfig.json', 'tsconfig.base.json', 'tsconfig.test.json', 'tsconfig.worker.json', 'src/core/constants.ts', 'test/harness/fileCost.ts', 'test/arch/scan.ts', 'test/harness/impactMap.ts', 'test/harness/metricCalls.ts', 'test/harness/browserMap.ts', 'test/harness/sentinels.ts', 'test/tools/select.ts'];` (D17; **(plan)** `vite.config.ts` and the tsconfigs added).
- `export const NO_ROW_PATHS: readonly string[] = ['Dockerfile', 'docker-compose.yml', '.dockerignore', 'vercel.json', '.gitignore', 'tools/', '.claude/', '.github/workflows/ci.yml'];` **(plan)**: placed, selecting nothing.
- `export function isDocPath(path: string): boolean` (today's rule, `.github/scripts/changes.mjs:17-20`; Task 10 widens it, Task 9 makes `changes.mjs` use this one).
- `export interface ChangedFile { readonly path: string; readonly status: 'A' | 'M' | 'D' | 'R'; readonly oldPath: string | null }`.
- `export interface ThresholdIdRange { readonly id: string; readonly from: number; readonly to: number }`; `export function thresholdIdRanges(text: string): readonly ThresholdIdRange[]` (1-based lines of `test/thresholds.ts`: an id's block from the first line of the contiguous `//` comment directly above `  <ID>: {` to its closing `},`); `export function thresholdIdsOfLines(text: string, lines: readonly number[]): readonly string[] | null` (the ids whose ranges hold every line; null when a line lies outside every range: unscoped).
- `export interface SelectedRow { readonly row: ImpactRow; readonly reason: string }`; `export interface Selection { readonly full: string | null; readonly rows: readonly SelectedRow[]; readonly metricIds: ReadonlyMap<string, readonly string[] | null>; readonly goldens: boolean; readonly bench: boolean; readonly unplaced: readonly string[] }` — `full` is null or the reason everything is selected (`'global trigger <path>'`, `'unplaceable <path>'`, `'unscoped test/thresholds.ts line <n>'`); `metricIds` maps a metric file to its selected ids when only scoped threshold edits reached it, else null (the whole file).
- `export function selectRows(map: ImpactMap, changed: readonly ChangedFile[], o?: { readonly thresholdsText?: string; readonly thresholdLines?: readonly number[]; readonly placedByBrowser?: (path: string) => boolean }): Selection`. A row is selected when its closure holds a changed path (a deleted path: the rows whose declared data covers it; a renamed file: by `path`); a docs path or a `NO_ROW_PATHS` path selects nothing; any other path no closure, browser area (`placedByBrowser`) or `NO_ROW_PATHS` places is unplaceable → full.
- **(plan addition)** `export function changedNewLines(unifiedDiff: string): number[]` — the new-side lines of a `git diff -U0` text's hunks (`@@ -a,b +c,d @@`: c … c + d − 1; a pure deletion, d = 0: c and c + 1), used by `select.ts` (Task 6) and `changes.mjs` (Task 9) for `thresholdLines`.

**Pinned rules (plan):** the order inside `selectRows` is (1) any changed path in `GLOBAL_TRIGGERS` → full `'global trigger <path>'`; (2) `test/thresholds.ts` changed → `thresholdIdsOfLines(thresholdsText, thresholdLines)`; null → full `'unscoped test/thresholds.ts line <first line outside every range>'`; else the metric rows of those ids are selected (reason `'test/thresholds.ts <ID>'`) and `metricIds` records them unless a non-threshold change reached the same file (then null), and so is every unit and integration row whose closure holds `test/thresholds.ts` (they read `THRESHOLDS` by id: `biomeTableModel`, `fileCost`, `metric` at 848ac217); (3) every other path selects each row whose closure holds it (reason: the path); (4) a path no closure holds is placed when `isDocPath`, a `NO_ROW_PATHS` entry (exact, or a prefix ending `/`) or `placedByBrowser` says so, else full `'unplaceable <path>'` and listed in `unplaced`. A docs path a closure holds (a declared data read, Task 4) therefore selects its readers. `goldens` is true when a golden row is selected or `full`; `bench` likewise for the bench row. Golden rows exclude the definition `function expectGolden(` (`test/harness/goldens.ts:53`): a file is a golden row when its comment-blanked code matches `/(?<!function\s)\bexpectGolden\(/`. Files under `test/.cache/`, `test/metrics/.out/` and `test/arch/fixtures/` are never scanned.

- [ ] **Step 1: Write the failing tests** `test/unit/impactMap.test.ts` (fixture repos are `mkdtempSync(join(tmpdir(), 'wi10-map-'))` trees removed in `afterEach`):
  - "one row per unit, integration, metric id, golden file and the bench (SP7d D16)" on `ROOT`: keys include `unit:test/unit/store.test.ts`, `integration:test/integration/edit.test.ts`, `metric:test/metrics/caves.metric.ts#A2`, `golden:test/unit/goldens.sp1.test.ts`, `golden:test/metrics/region.metric.ts`, `bench:test/bench/noise.bench.ts`; no key ends `test/harness/goldens.ts`; the metric rows' count equals the distinct `(file, id)` pairs of `findMetricCalls(ROOT)`.
  - "a closure follows value and worker edges and skips type-only imports": fixture `test/unit/a.test.ts` with `import { b } from '../../src/b';`, `import type { C } from '../../src/c';`, `new Worker(new URL('../../src/d.ts', import.meta.url))` → `closureOf('test/unit/a.test.ts')` has `src/b.ts`, `src/d.ts`, not `src/c.ts`.
  - "a dynamic non-literal import makes the row wide": fixture `await import(name)` → its row's `closure.has('src/anything.ts')` true.
  - "the cut hub edges stay out of the closures (SP7d D18)": on `ROOT`, `closureOf('test/harness/png.ts')` has no `src/ui/crossSection/voxels.ts`; `closureOf('src/workers/protocol.ts')` no `src/sim/edits.ts`; `closureOf('test/harness/nodeWorker.ts')` no `src/workers/taskHandler.ts`.
  - "threshold ranges by id": on the text
    ```ts
    const T = ['export const THRESHOLDS = {', '  // A1 note', '  A1: { dryShare: { min: 0.4, activeFrom: \'SP7a\' } },', '  // A2 note 1', '  // A2 note 2', '  A2: {', '    unsupported: { max: 0.001, activeFrom: \'SP7a\' },', '  },', '};'].join('\n');
    expect(thresholdIdRanges(T)).toEqual([{ id: 'A1', from: 2, to: 3 }, { id: 'A2', from: 4, to: 8 }]);
    expect(thresholdIdsOfLines(T, [7])).toEqual(['A2']);
    expect(thresholdIdsOfLines(T, [3, 7])).toEqual(['A1', 'A2']);
    expect(thresholdIdsOfLines(T, [1])).toBeNull();
    ```
    and on the real `test/thresholds.ts`: the line of `waterWall: { max: 3.3, activeFrom: 'SP7f' },` gives `['C7']`.
  - "changedNewLines": `'@@ -3,0 +4,2 @@\n+a\n+b\n@@ -10,1 +11,0 @@\n-c'` → `[4, 5, 11, 12]`.
  - selection cases on `ROOT` (`const map = buildImpactMap(ROOT)`; `M = (path) => ({ path, status: 'M', oldPath: null })`): `selectRows(map, [M('src/sim/permanence.ts')])` has `full` null, selects `unit:test/unit/permanence.test.ts` with reason `'src/sim/permanence.ts'`, selects no row whose key starts `metric:test/metrics/terrain.metric.ts`; `[M('src/core/constants.ts')]` → `full === 'global trigger src/core/constants.ts'`, `goldens` and `bench` true; `[M('docs/superpowers/specs/2026-12-15-sp7d-water-simple-measure-design.md')]` → `full` null, `rows` `[]`; `[M('vercel.json')]` → `rows` `[]`, `full` null; `[M('scripts/unknown.sh')]` → `full === 'unplaceable scripts/unknown.sh'`, `unplaced` `['scripts/unknown.sh']`; a C7 threshold edit (`[M('test/thresholds.ts')]` with `thresholdsText` the real file and `thresholdLines` `[<waterWall's line>]`) → `metricIds.get('test/metrics/caves.metric.ts')` equals `['C7']`, every selected metric row's id is `'C7'`, and `unit:test/unit/biomeTableModel.test.ts` is selected (it reads `THRESHOLDS`); the same with `thresholdLines: [1]` → `full === 'unscoped test/thresholds.ts line 1'`; `[M('src/gen/column/columnStage.ts')]` → `goldens` true.
  - "isDocPath keeps changes.mjs's rule": true for `docs/superpowers/specs/x-design.md`, `docs/superpowers/specs/assets/sp3e/a.png`, `README.md`, `test/metrics/README.md`; false for `docs/superpowers/specs/assets/sp4a/flight-iris-chrome.json`, `notes.mdx`, `docsets/a.txt`, `src/gen/terrain.ts`.
  - "findMetricCalls moved unchanged": `import { findMetricCalls as viaMetric } from '../harness/metric'` is the same function as `metricCalls.ts`' (`toBe`).
- [ ] **Step 2: Run, expect FAIL.** `npx vitest run --project unit test/unit/impactMap.test.ts` → FAIL: cannot resolve `../harness/impactMap.ts`.
- [ ] **Step 3: Implement** `metricCalls.ts`, the `metric.ts` re-export, `impactMap.ts` with the signatures above (closures memoised per file; a row's closure is its file's), and the arch test's switch to `closureOf` plus the `PLAIN_NODE` test.
- [ ] **Step 4: Run, expect PASS.** The Step 2 command → PASS; `npx vitest run --project arch test/arch/impactMap.test.ts` → PASS; `npx vitest run --project arch test/arch/thresholds.test.ts` → PASS; plain Node loads the map: `node --input-type=module -e "import('/home/maestre/Proyectos/world-imaginer-voxel/test/harness/impactMap.ts').then((m) => console.log(m.buildImpactMap('/home/maestre/Proyectos/world-imaginer-voxel').rows.length))"` prints a positive integer and exits 0.
- [ ] **Step 5: VERIFY+G.**
- [ ] **Step 6: COMMIT** subject `feat(test): the derived impact map, global triggers and threshold scopes (SP7d D16, D17)`; paths `test/harness/metricCalls.ts test/harness/metric.ts test/harness/impactMap.ts test/unit/impactMap.test.ts test/arch/impactMap.test.ts`.

---

### Task 4: Data-edge table + the arch completeness test (D16-D18)

**Lane:** measurement. **Depends on:** 3.

**Files:** modify `test/harness/impactMap.ts`, `test/unit/impactMap.test.ts`, `test/arch/impactMap.test.ts`; the SP7d spec (`### Measurement`: the table's size; §4.1's selection estimate re-read on SP7c's history).

> **Three more kinds of read (plan).** Besides literals naming `docs/superpowers/specs/`, `goldens.json`, `baselines.json` or a `fixtures/….json`, `scanDataReads` catches, and `DATA_EDGES` declares, three kinds of hidden read in `test/**` at 848ac217: (a) the locks `test/thresholds.lock.json`, `test/stateIds.lock.json`, `test/schema-shape.lock.json` (read by `test/harness/governance.ts`, `stateLock.ts`, `schemaShape.ts` and unit tests; unscanned, every threshold change, which always moves `thresholds.lock.json`, would be unplaceable and select everything, defeating D17's per-id scope); (b) `src/**` and `test/**` source files read as text (`test/unit/uiSmoke.test.ts` reads `src/ui/world/worldPage.ts` 47 times, `src/ui/styles.css`, `src/ui/map/mapTool.ts`, `test/tools/uiSmoke.ts`; 19 test files in all); (c) `.github/**` (`test/unit/regionCache.test.ts` reads `.github/workflows/ci.yml`). Names and signatures are unchanged.
>
> **g1's exact files (plan).** A prefix `test/metrics/g1.metric.ts` → `docs/superpowers/specs/assets/` would cover every asset JSON by a metric file, and Task 10's lever E (an asset JSON no metric reads is docs) can never apply, so `production-check.json` pushes would keep running the metrics. **(plan)** g1's row declares the exact files it opens under each of its six directory reads (`assets/sp4a/`, `sp6a/`, `sp6b/`, `sp7a/`, `sp7b/`, `sp7c/`, `test/metrics/g1.metric.ts:211-218`): `flight-iris-chrome.json`, `flight-iris-chrome-w4.json`, `flight-rtx-chrome.json`, `flight-iris-firefox.json`, `flight-rtx-firefox.json`, `bench-iris-chrome.json`, `bench-iris-chrome-w4.json`, `bench-rtx-chrome.json`, `bench-iris-firefox.json`, `bench-rtx-firefox.json`, `enter-iris-chrome.json`, `enter-rtx-chrome.json`, `enter-iris-firefox.json`, `enter-rtx-firefox.json`, `bench-iris-chrome-sim-rd.json` (:220-221, :278-280, :799-800, :1156), each under each directory; a scanned directory read is declared when the table lists that prefix **or** at least one exact file under it, and an arch case checks that every `'<name>.json'` string literal in such a reader is declared under one of its scanned directories.
>
> **The default entry by call site (plan).** A `BUNDLE_EDGES` entry `test/harness/nodeWorker.ts` → `src/workers/taskHandler.ts` would put the task handler back into the closure of every importer of `nodeWorker.ts` (`region.ts`, `caveSites.ts`, `terrainScatter.ts`, `surfaceAnalysis.ts`, …), undoing D18's second cut. **(plan)** `scanBundleEntries` reports `DEFAULT_ENTRY`'s path for each `buildNodeTaskWorker(` call **without** an `entry:` (at 848ac217: `test/integration/streaming.test.ts:55`, `abort.test.ts:20`, `worldJobs.test.ts:43`, `fieldSlice.test.ts:38-39`, `twoWorkers.test.ts:9`, `edit.test.ts:334`, `apply.test.ts:310`), and `BUNDLE_EDGES` keys those call sites; `nodeWorker.ts` itself has no entry.

**Interfaces:** Produces `export const DATA_EDGES: Readonly<Record<string, readonly string[]>>` (reader file → repo paths it reads, a path ending `/` a prefix; at least spec §4.2's list, S7d:194, e.g. `test/metrics/g1.metric.ts` → the exact asset files it opens (below), `test/metrics/fluidSim.metric.ts` → `docs/superpowers/specs/assets/sp7c/sim-tick.json`, every golden row → `test/goldens.json`); `export const BUNDLE_EDGES: Readonly<Record<string, readonly string[]>>` (file → code entries it bundles by a path string, followed as imports: each `buildNodeTaskWorker(` call site with no `entry:` → `src/workers/taskHandler.ts` (`nodeWorker.ts`' `DEFAULT_ENTRY`, :52; below), and each `buildNodeTaskWorker(…, { entry: '<path>' })` site, e.g. `test/harness/region.ts` → `test/harness/regionWorker.ts`, `test/harness/caveSites.ts` → `test/harness/caveRegionWorker.ts`); `export function scanDataReads(root: string, file: string): readonly string[]` (string literals naming `docs/superpowers/specs/`, `goldens.json`, `baselines.json` or a `fixtures/….json`, resolved to repo paths, and the three kinds below); `export function scanBundleEntries(root: string, file: string): readonly string[]` (`entry: '<path>.ts'` and `ENTRY = '<path>.ts'` literals; a `buildNodeTaskWorker(` call with no `entry:` → `src/workers/taskHandler.ts`); `export function mapProblems(root: string): string[]` (empty when: every unit, integration, metric id, golden file and the bench has a row; every scanned read and bundled entry is declared; every declared path exists). Arch tests in `test/arch/impactMap.test.ts`: "every check that imports code has a row (SP7d D16)", "every data read under test/** is declared (SP7d D18)", "every bundled entry is declared (SP7d D18)" — each `expect(…).toEqual([])` on `mapProblems`' messages of that kind.

**Pinned rules (plan):** the scan reads comment-blanked code (`blankJs(raw, { strings: false })`, `test/arch/scan.ts:33`), so commented paths (`nodeWorker.ts:13`, `fuzzWorker.ts:2`) are not reads. A literal resolves relative to the file's directory when it starts `./` or `../` (the `new URL('<rel>', import.meta.url)` form), else relative to the root when it starts with a top-level repo directory or follows a `${ROOT…}` interpolation; a template literal with an interpolation after the static prefix (`` `${ROOT_DIR}docs/superpowers/specs/assets/sp6b/${name}` ``) reads its static prefix cut at the last `/` (a directory prefix). `mapProblems` messages start with `no row: `, `undeclared data read: <reader> → <path>`, `undeclared bundle entry: <file> → <path>` or `declared path missing: <reader> → <path>`; the three arch tests filter by those prefixes (the missing-path messages go with the data test). Every golden row's `DATA_EDGES` holds `test/goldens.json`. A deleted path is matched against `DATA_EDGES` values as they stand at HEAD (a reader still names it; that is how its rows are found).

- [ ] **Step 1: Write the failing tests.** In `test/unit/impactMap.test.ts` (fixture repos as in Task 3):
  - "scanDataReads resolves relative, root and prefix reads and skips comments": fixture `test/unit/r.test.ts` holding `readFileSync(new URL('../goldens.json', import.meta.url))`, `` readFileSync(`${ROOT_DIR}docs/superpowers/specs/assets/sp7c/sim-tick.json`) ``, `` existsSync(`${ROOT_DIR}docs/superpowers/specs/assets/sp6b/${name}`) ``, `readFileSync(new URL('../../src/ui/world/worldPage.ts', import.meta.url))` and `// readFileSync('test/baselines.json')` → `['docs/superpowers/specs/assets/sp6b/', 'docs/superpowers/specs/assets/sp7c/sim-tick.json', 'src/ui/world/worldPage.ts', 'test/goldens.json']` (sorted).
  - "scanBundleEntries reads entry literals and the default entry's call sites, not comments": `buildNodeTaskWorker(dir, { entry: 'test/harness/regionWorker.ts' })` → `['test/harness/regionWorker.ts']`; `buildNodeTaskWorker('x')` → `['src/workers/taskHandler.ts']`; ` * {entry: 'test/harness/fuzzWorker.ts'}` in a comment → `[]`.
  - "a data edge selects its readers; a deleted asset selects them too": on `ROOT`, `selectRows(map, [{ path: 'docs/superpowers/specs/assets/sp7c/sim-tick.json', status: 'M', oldPath: null }])` selects every `metric:test/metrics/fluidSim.metric.ts#…` row and `bench:test/bench/noise.bench.ts`; the same with `status: 'D'` selects the same rows; `[M('test/goldens.json')]` selects every golden row and sets `goldens`; `[M('test/thresholds.lock.json')]` has `full` null.
  - "a bundle edge reaches the bundled entry's closure": `closureOf('test/harness/region.ts')` has `test/harness/regionWorker.ts` and `closureOf('test/integration/streaming.test.ts')` has `src/workers/taskHandler.ts`; `closureOf('test/harness/caveSites.ts')` has no `src/workers/taskHandler.ts` unless `caveRegionWorker.ts` imports it.
  - "mapProblems names each kind": a fixture repo with an undeclared read, an undeclared entry and a declared missing path returns one message of each prefix.
  In `test/arch/impactMap.test.ts`, the three tests named under Interfaces on `mapProblems(ROOT)`, each `expect(problems.filter((p) => p.startsWith('<prefix>'))).toEqual([])`, plus "a directory-read reader declares every `.json` literal it opens (SP7d D18)".
- [ ] **Step 2: Run, expect FAIL.** `npx vitest run --project unit test/unit/impactMap.test.ts` → FAIL: no export `scanDataReads`.
- [ ] **Step 3: Implement** the scans, `DATA_EDGES` (the reads of spec §4.2, S7d:194, plus the three kinds of the note above: fill it from `mapProblems(ROOT)`'s undeclared list, each entry checked by hand against its reader), `BUNDLE_EDGES`, the closure's use of both tables, `mapProblems`.
- [ ] **Step 4: Run, expect PASS.** `npx vitest run --project unit test/unit/impactMap.test.ts` → PASS; `npx vitest run --project arch test/arch/impactMap.test.ts` → PASS.
- [ ] **Step 5: Record** (spec §4.1's estimate, re-read): a scratch script (scratchpad, never committed) over `git log --format=%H --no-merges 393fbdd..37508096` (SP7c's commits) runs `selectRows(buildImpactMap(ROOT), <that commit's --name-status -M diff against its parent>)` with the map at HEAD, and sums the selected files' `FILE_COST` (`metrics-quick:` and `unit:` keys) over each tier's total; the SP7d spec's `### Measurement` gains the table's size (readers, paths), the per-commit mean and median shares (quick, unit), and the count of full selections by reason, beside the spec's estimate (33-37 % quick, 21 % unit).
- [ ] **Step 6: VERIFY+G.**
- [ ] **Step 7: COMMIT** subject `feat(test): declared data and bundle edges, map completeness (SP7d D16-D18)`; paths `test/harness/impactMap.ts test/unit/impactMap.test.ts test/arch/impactMap.test.ts docs/superpowers/specs/2026-12-15-sp7d-water-simple-measure-design.md`.

---

### Task 5: `browserMap.ts` + its arch test (D19)

**Lane:** measurement. **Depends on:** 4.

**Files:** create `test/harness/browserMap.ts` (plain Node: `node:*`, `'../arch/scan.ts'`, `'./impactMap.ts'`); modify `test/arch/impactMap.test.ts` (`PLAIN_NODE` gains it; the three arch tests), `test/unit/impactMap.test.ts`.

**Interfaces:** Consumes `buildImpactMap`, `ImpactMap.closureOf`, `extractEdges`, `resolveTarget`. Produces:
- `export type BrowserRowId = 'spine' | 'L0-L6' | 'L7-L14' | 'LW' | 'LR' | 'L15' | 'selftest' | 'smoke' | 'mapLatency' | 'flight' | 'enter';` **(plan: `flight` and `enter` added: G1 gates their cells, so staleness needs their areas)**.
- `export interface BrowserRow { readonly id: BrowserRowId; readonly areas: readonly string[]; readonly spine: boolean; readonly goldens: boolean; readonly union: boolean }` — `areas` repo paths (a path ending `/` a directory prefix), from spec §4.3's table (S7d:200-210) resolved to exact paths (the spine adds `index.html` and `public/`); `spine` adds the spine row's areas; `goldens` (selftest) adds every golden row's `src/` closure; `union` (smoke) is every other row.
- `export const BROWSER_ROWS: readonly BrowserRow[]`; `export const NO_BROWSER_ROW: readonly string[]` (bundle files no row names, each with a comment).
- `export function bundleFiles(root: string): readonly string[]` (the closure of `index.html` through `src/main.ts`, value and worker edges); `export function rowFiles(root: string, map: ImpactMap, id: BrowserRowId): readonly string[]` (sorted); `export function browserRowsHit(root: string, map: ImpactMap, changed: readonly string[]): readonly BrowserRowId[]`; `export function placedByBrowser(root: string, map: ImpactMap): (path: string) => boolean`.
- `export type BenchUnit = 'L0-L6' | 'L7-L14' | 'LW' | 'LR' | 'L15';` `export const BENCH_UNITS: readonly BenchUnit[] = ['L0-L6', 'L7-L14', 'LW', 'LR', 'L15'];` `export const BENCH_UNIT_LEGS: Readonly<Record<BenchUnit, readonly string[]>> = { 'L0-L6': ['L0', 'L1', 'L2', 'L3', 'L4', 'L5', 'L6'], 'L7-L14': ['L7', 'L8', 'L9', 'L10', 'L11', 'L12', 'L13', 'L14'], LW: ['LW'], LR: ['LR'], L15: ['L15'] };`
- **(plan)** `export interface StaleCell { readonly file: string; readonly key: string; readonly reason: 'fingerprint' | 'environment' | 'legacy' }` (declared here so Task 6's `SelectReport` compiles; Task 7 computes it).
- `export function browserProblems(root: string, map: ImpactMap): string[]`. Arch tests: "every file the page bundle reaches is named by a browser row or NO_BROWSER_ROW (SP7d D19)"; "every browser area exists"; "the bench units cover ALL_LEGS once each, in script order" (against `ALL_LEGS`, `src/ui/world/bench.ts:521-524`).

**The rows' areas (spec §4.3 resolved; every path verified at 848ac217):**

| row | `spine` | areas |
|---|---|---|
| `spine` | — | `index.html`, `public/`, `src/main.ts`, `src/ui/world/worldPage.ts`, `src/ui/world/frameStep.ts`, `src/engine/`, `src/render/`, `src/mesh/`, `src/workers/task.worker.ts`, `src/workers/taskHandler.ts`, `src/workers/worldJobs.ts`, `src/workers/protocol.ts` |
| `L0-L6` | yes | `src/gen/`, `src/light/` |
| `L7-L14` | yes | `src/ui/world/applyControl.ts`, `src/ui/world/teleport.ts`, `src/engine/invalidation.ts`, `src/sim/edits.ts`, `src/sim/editLimits.ts`, `src/workers/simHandler.ts`, `src/ui/world/editPath.ts`, `src/light/relight.ts`, `src/persist/`, `src/sim/diffStore.ts`, `src/ui/world/autosave.ts`, `src/ui/world/clipboard.ts`, `src/ui/world/clipboardStore.ts`, `src/ui/world/pasteBatch.ts`, `src/gen/caves/tags.ts`, `src/render/culling/`, `src/mesh/connectivity.ts`, `src/mesh/xray.ts`, `src/render/xrayPalette.ts` |
| `LW` | yes | `src/mesh/fluid.ts`, `src/render/materials/`, `src/gen/fluids/`, `src/ui/world/applyControl.ts`, `src/render/xrayPalette.ts` (the whole script's first LW frame, spec §4.3, §6.2) |
| `LR` | yes | `src/gen/fluids/reveal.ts`, `src/render/reveal.ts` |
| `L15` | yes | `src/sim/`, `src/workers/simHandler.ts`, `src/workers/sim.worker.ts`, `src/engine/simClient.ts`, `src/engine/simRing.ts`, `src/mesh/fluid.ts`, `src/world/blocks/fluidRules.ts` |
| `selftest` | no (`goldens: true`) | `src/ui/selftest/`, `src/engine/workerPool.ts`, `src/persist/idb.ts` |
| `smoke` | no (`union: true`) | none of its own **(plan: the union of every other row's files and `NO_BROWSER_ROW`, so every bundle file hits it)** |
| `mapLatency` | no | `src/ui/map/`, `src/gen/map/`, `src/workers/task.worker.ts`, `src/workers/taskHandler.ts`, `src/engine/workerPool.ts` |
| `flight` | yes | `src/ui/world/flight.ts` |
| `enter` | yes | `src/ui/world/bench.ts`, `src/persist/` |

Every bench unit's row also holds `src/ui/world/bench.ts` **(plan: the driver runs in every leg)**. `rowFiles` expands prefixes over the files on disk, intersected with `bundleFiles(root)` for `src/` paths (`index.html` and `public/` kept as they are). `browserRowsHit` returns, in `BROWSER_ROWS` order, each row whose `rowFiles` holds a changed path. `placedByBrowser(root, map)(p)` is true when `p` is a bundle file, under an area, or in `NO_BROWSER_ROW`. `bundleFiles` follows every edge kind but `'type'` and `'type-import-expr'` (as the closures; `import './x.css'` is a value edge), from `index.html`'s `'html'` edge to `src/main.ts`.

- [ ] **Step 1: Write the failing tests.** Arch (`test/arch/impactMap.test.ts`, `const map = buildImpactMap(ROOT)`): the three tests named under Interfaces —
  ```ts
  expect(browserProblems(ROOT, map).filter((p) => p.startsWith('unnamed bundle file: '))).toEqual([]);
  expect(browserProblems(ROOT, map).filter((p) => p.startsWith('missing area: '))).toEqual([]);
  expect(BENCH_UNITS.flatMap((u) => BENCH_UNIT_LEGS[u])).toEqual(ALL_LEGS.map((l) => l.name));
  ```
  (`ALL_LEGS` from `src/ui/world/bench.ts`; `browserProblems`' messages start `unnamed bundle file: ` or `missing area: ` **(plan)**). Unit (`test/unit/impactMap.test.ts`): "bundleFiles starts at index.html" (holds `index.html`, `src/main.ts`, `src/ui/world/worldPage.ts`, `src/workers/sim.worker.ts`; no `test/` path); "a sim change hits L15 and the smoke, not L0-L6" (`browserRowsHit(ROOT, map, ['src/sim/fluidSim.ts'])` contains `'L15'` and `'smoke'`, not `'L0-L6'`); "a spine change hits every bench unit" (`['src/ui/world/worldPage.ts']` contains each of `BENCH_UNITS`); "placedByBrowser places src/main.ts and src/ui/styles.css"; "rowFiles is sorted and holds the spine for a spine row" (`rowFiles(ROOT, map, 'L15')` contains `src/ui/world/worldPage.ts` and `src/sim/permanence.ts`, equals its sorted copy).
- [ ] **Step 2: Run, expect FAIL.** `npx vitest run --project unit test/unit/impactMap.test.ts` → FAIL: cannot resolve `../harness/browserMap.ts`.
- [ ] **Step 3: Implement** `browserMap.ts`; fill `NO_BROWSER_ROW` from the unnamed list the arch test prints (each with a one-line comment why no leg exercises it: e.g. the inspector, the lab, the spike pages, which the smoke drives).
- [ ] **Step 4: Run, expect PASS.** The Step 2 command and `npx vitest run --project arch test/arch/impactMap.test.ts` → PASS.
- [ ] **Step 5: VERIFY+G.**
- [ ] **Step 6: COMMIT** subject `feat(test): the declared browser map and the bench units (SP7d D19)`; paths `test/harness/browserMap.ts test/arch/impactMap.test.ts test/unit/impactMap.test.ts`.

---

### Task 6: `select.ts` + `sentinels.ts` + the G trigger with caves at 2 workers; units

**Lane:** measurement. **Depends on:** 4, 5.

**Files:** create `test/harness/sentinels.ts`, `test/tools/select.ts` (both plain Node; `select.ts` runs as `node test/tools/select.ts`), `test/unit/select.test.ts` (joins `rest`); modify `test/arch/impactMap.test.ts` (`PLAIN_NODE` gains both); the SP7d spec (`### Measurement`: G's form as confirmed; the canaries' summed `FILE_COST`).

**Interfaces:** Consumes Task 3-5's exports. Produces:
- `sentinels.ts`: `export const SENTINEL_UNIT_FILES: readonly string[] = ['test/unit/store.test.ts', 'test/unit/columnStage.test.ts', 'test/unit/meshFluid.test.ts', 'test/unit/simHandler.test.ts'];` **(plan: the store, the generator, the mesher and the sim; `FILE_COST` 1.9 + 11.8 + 0.8 + 5.4 = 19.9 s, under §5.2's 60 s)**; `export const SENTINEL_BENCH_ROW = 'column.point';` **(plan)**; `export const SENTINEL_BENCH_UNIT = 'L0-L6';`; `export const CAVES_FILES: readonly string[] = ['test/metrics/caves.metric.ts', 'test/unit/cavesMetric.test.ts'];`; `export const RETRY_AT_TWO_FILES: readonly string[] = ['test/metrics/region.metric.ts', 'test/metrics/dt1Sim.metric.ts'];`.
- `select.ts`: `export interface SelectArgs { readonly base: string; readonly json: boolean; readonly full: boolean }`; `export function parseSelectArgs(argv: readonly string[]): SelectArgs` (`--base <sha>` required unless `--full`; unknown argument throws); `export function changedFiles(root: string, base: string): readonly ChangedFile[]` (`git diff --name-status -M <base>` against the working tree, plus `git ls-files --others --exclude-standard` as `'A'`; paths under `.superpowers/` dropped **(plan: the SDD directory is untracked, not ignored)**); `export interface SelectReport { readonly base: string; readonly full: string | null; readonly changed: readonly ChangedFile[]; readonly rows: readonly { readonly key: string; readonly reason: string }[]; readonly commands: readonly string[]; readonly goldens: string | null; readonly quick: readonly string[]; readonly bench: boolean; readonly chromeUnits: readonly BenchUnit[]; readonly staleCells: readonly StaleCell[] }` (`staleCells` `[]` until Task 7); `export function selectReport(root: string, args: SelectArgs): SelectReport`; `export function commandsFor(sel: Selection): readonly string[]` — in order `npm run typecheck`, `npx vitest run --project arch --maxWorkers=4`, one `npx vitest run --project unit --project integration --project metrics-fast <files…> --maxWorkers=4` over the selected unit, integration and whole-file fast metric files plus `SENTINEL_UNIT_FILES`, one invocation per selected `CAVES_FILES` file at `--maxWorkers=2`, one per id-scoped metric file `npx vitest run --project metrics-fast <file> -t '^(?:<ID>|<ID>)\b' --maxWorkers=4`; full → `npm run typecheck && npm test` alone; `export const G_COMMAND: string` (Global Constraints' G); `export const MILESTONE_COMMANDS: readonly string[]` (full H, G, `METRICS_TIMEOUT_SCALE=3 npx vitest run --project metrics-full <file> --maxWorkers=4` per metric file (`caves.metric.ts` per group at 2), the smoke, `npm run bench`, `npm run measure:chrome -- --route bench --gpu iris`). Text output, one line each: `SELECT base=<sha> changed=<n> full=<reason|no>`, `ROW <key> <- <reason>`, `H <command>`, `G <command>` (when a golden row is selected), `QUICK npx vitest run --project metrics-quick <file> --maxWorkers=4` (per selected metric file), `BENCH all|none`, `CHROME <unit>,…|none` (selected units with `SENTINEL_BENCH_UNIT` first, or none), `STALE <file> <key> <reason>`; `--json` prints the `SelectReport`; `--full` prints `MILESTONE_COMMANDS` as `H`/`G` lines. Exit 0; a bad base or argument exits 2.
- **(plan addition)** `export function reportLines(r: SelectReport): readonly string[]` — the text output above, one string per line, so the format is unit-tested.

**Pinned values (plan):** `G_COMMAND` is the exact string `sh -c 'rm -rf test/.cache/goldens-obs && UPDATE_GOLDENS=1 npx vitest run --project unit --project metrics-quick --maxWorkers=4 --exclude "**/caves.metric.ts" --exclude "**/cavesMetric.test.ts" && UPDATE_GOLDENS=1 npx vitest run --project metrics-quick test/metrics/caves.metric.ts --maxWorkers=2 && UPDATE_GOLDENS=1 npx vitest run --project unit test/unit/cavesMetric.test.ts --maxWorkers=2 && MERGE_GOLDENS=1 npx vitest run --project arch test/arch/goldensMerge.test.ts'` (or SP7c's form if Task 1 Step 7 recorded it; Step 5 below re-confirms), printed as the `G` line followed by the reminder `then git diff --exit-code HEAD -- test/goldens.json`. In `commandsFor`, a `CAVES_FILES` file never joins the shared invocation (it runs alone at `--maxWorkers=2`, with its `-t` filter when id-scoped); `chromeUnits` are `browserRowsHit(…)` ∩ `BENCH_UNITS`, `'L0-L6'` first, de-duplicated, others in `BENCH_UNITS` order; `QUICK` lines name every selected metric file (whole file, no `-t`); `selectReport` calls `selectRows` with `thresholdsText` read from the working tree and `thresholdLines` from `changedNewLines(git diff -U0 <base> -- test/thresholds.ts)`, and `placedByBrowser(root, map)`. The milestone smoke line is `node test/tools/uiSmoke.ts`; the caves groups are `default`, `presets`, `biomes` (`METRICS_CAVE_GROUPS`, `test/harness/caveSites.ts:22`), each `METRICS_TIMEOUT_SCALE=3 METRICS_CAVE_GROUPS=<g> npx vitest run --project metrics-full test/metrics/caves.metric.ts --maxWorkers=2`.

- [ ] **Step 1: Write the failing tests** `test/unit/select.test.ts`:
  - "parseSelectArgs": `['--base', 'abc']` → `{ base: 'abc', json: false, full: false }`; `['--full']` → `{ base: '', json: false, full: true }`; `['--base', 'abc', '--json']` → `json` true; `[]` throws `--base <sha> is required`; `['--bogus']` throws `unknown argument --bogus`.
  - "commandsFor: full runs the whole H alone": a `Selection` with `full: 'global trigger package.json'` → `['npm run typecheck && npm test']`.
  - "commandsFor: typecheck, arch, one shared run with the sentinels, caves alone at 2, id-scoped files with -t": a `Selection` whose rows are `unit:test/unit/permanence.test.ts`, `unit:test/unit/cavesMetric.test.ts`, `metric:test/metrics/fluidSim.metric.ts#F1` (whole file) and `metric:test/metrics/caves.metric.ts#A2` with `metricIds` `caves.metric.ts → ['A2']` → exactly
    ```ts
    ['npm run typecheck', 'npx vitest run --project arch --maxWorkers=4',
     'npx vitest run --project unit --project integration --project metrics-fast test/metrics/fluidSim.metric.ts test/unit/columnStage.test.ts test/unit/meshFluid.test.ts test/unit/permanence.test.ts test/unit/simHandler.test.ts test/unit/store.test.ts --maxWorkers=4',
     'npx vitest run --project unit test/unit/cavesMetric.test.ts --maxWorkers=2',
     "npx vitest run --project metrics-fast test/metrics/caves.metric.ts -t '^(?:A2)\\b' --maxWorkers=2"]
    ```
    **(plan: files sorted in the shared run; a caves file keeps `--maxWorkers=2` with its `-t`)**.
  - "sentinels": `SENTINEL_UNIT_FILES` each exist on disk; their `FILE_COST['unit:<file>']` sum is ≤ 60 (19.9 at 848ac217); `SENTINEL_BENCH_ROW` is in `BENCH_ROWS` (`test/bench/gates.ts:234`); `SENTINEL_BENCH_UNIT` is in `BENCH_UNITS`.
  - "reportLines": a report with one row, `goldens` set, one quick file, `bench: true`, `chromeUnits: ['L0-L6', 'L15']` → lines `SELECT base=abc changed=1 full=no`, `ROW unit:test/unit/permanence.test.ts <- src/sim/permanence.ts`, the `H` lines, `G <G_COMMAND>`, `QUICK npx vitest run --project metrics-quick test/metrics/fluidSim.metric.ts --maxWorkers=4`, `BENCH all`, `CHROME L0-L6,L15`, in that order; with no units, `CHROME none`.
  - Review Focus 4, on a temp git repo (`git init`, a copy of a minimal tree, one commit as the base), each through `changedFiles(dir, base)` then `selectRows(buildImpactMap(dir), …)`: "a deleted file selects the rows whose declared data names it" (delete a JSON a fixture reader names → status `'D'` → its reader's row selected); "a renamed file selects by its new path" (`git mv test/unit/old.test.ts test/unit/new.test.ts` → one `{ status: 'R', path: 'test/unit/new.test.ts', oldPath: 'test/unit/old.test.ts' }`, row `unit:test/unit/new.test.ts` selected); "an untracked new file is in the diff" (a new `src/x.ts` imported by nothing → `{ status: 'A' }` and `full === 'unplaceable src/x.ts'`; a new `.superpowers/x.md` is not in `changedFiles`); "none silently selects nothing" (each of the three gives a non-empty selection or a non-null `full`).
  - "the CLI exits 2 on a bad base": `spawnSync('node', ['test/tools/select.ts', '--base', 'not-a-sha'], { cwd: ROOT })` → `status` 2.
- [ ] **Step 2: Run, expect FAIL.** `npx vitest run --project unit test/unit/select.test.ts` → FAIL: cannot resolve `../tools/select.ts`.
- [ ] **Step 3: Implement** `sentinels.ts` and `select.ts` (the CLI under `if (process.argv[1] … import.meta.url)`, as `test/tools/measureChrome.ts:1122`; a bad base is `git rev-parse --verify <base>^{commit}` failing).
- [ ] **Step 4: Run, expect PASS.** The Step 2 command → PASS; `npx vitest run --project arch test/arch/impactMap.test.ts` → PASS; `node test/tools/select.ts --base HEAD` prints `SELECT base=HEAD changed=0 full=no` (or the working tree's changes) and exits 0; `node test/tools/select.ts --full` prints the milestone lines and exits 0.
- [ ] **Step 5: Confirm G's form** (Global Constraints' G, **(plan)**): `npx vitest list --project unit --project metrics-quick --filesOnly --exclude "**/caves.metric.ts" --exclude "**/cavesMetric.test.ts"` lists neither caves file → `G_COMMAND` keeps the `--exclude` form; else `G_COMMAND` becomes SP7c's form and this task's test is updated to it. The SP7d spec's `### Measurement` records the form and the canaries' summed `FILE_COST` (19.9 s).
- [ ] **Step 6: VERIFY+G.** (From here the selector exists, but the tier switch is MP1's: Tasks 7-11 still verify by VERIFY+G.)
- [ ] **Step 7: COMMIT** subject `feat(test): the local selector, the sentinels and G's caves pass (SP7d §5)`; paths `test/harness/sentinels.ts test/tools/select.ts test/unit/select.test.ts test/arch/impactMap.test.ts docs/superpowers/specs/2026-12-15-sp7d-water-simple-measure-design.md`.

---

### Task 7: Node bench `BENCH_ONLY` + fingerprints in the bench JSON (D21)

**Lane:** measurement. **Depends on:** 5, 6.

**Files:** modify `test/bench/gates.ts` (beside `parseSimBenchEnv`, :141-161), `test/bench/noise.bench.ts` (the row filter in the test at :144; provenance in `test/baselines.json`'s record on `BENCH_RECORD=1`, :1959-1965, and in the `sim-tick.json` record, `writeSimTick` :446-449 / `SIM_TICK_PATH` :105), `test/unit/benchGates.test.ts`, `test/harness/impactMap.ts`, `test/harness/browserMap.ts`, `test/tools/measureChrome.ts`, `test/unit/measureChrome.test.ts`, `test/tools/select.ts`, `test/unit/select.test.ts`, `test/unit/impactMap.test.ts`.

**Interfaces:** Produces:
- `gates.ts`: `export type BenchRow = (typeof BENCH_ROWS)[number];` `export function parseBenchOnly(env: Readonly<Record<string, string | undefined>>): ReadonlySet<BenchRow> | null` — `BENCH_ONLY=<row>,<row>` (comma list, no spaces) or `SIM_BENCH_ONLY=1` (≡ `sim.classify,sim.tick,persist.flush.flood`), the set always holding `calibration.fmix32` and `SENTINEL_BENCH_ROW`'s value `'column.point'` (a literal pinned equal by the unit test; gates.ts imports no harness); null when neither is set; throws on an unknown row (`BENCH_ONLY: unknown row '<r>'`), on both set, and with `BENCH_RECORD=1` (records stay full-only, §6.1). A `BENCH_ONLY` run gates nothing and records nothing; it prints the sentinel row's ratio against `P1_MAX_REGRESSION` 1.3 × its baseline ratio as `SENTINEL in band|out of band` **(plan: the Node sentinel's band is P1's own rule)**.
- `impactMap.ts`: `export function srcFingerprint(root: string, files: readonly string[]): string` — 16 lowercase hex digits, FNV-1a 64 with `srcKeyOf`'s layout (`test/harness/cache.ts:115-121`: sorted paths; per file its path, a 0 byte, its length u32 LE, its bytes); a unit test pins it equal to `hex64(srcKeyOf(root, files))` (`src/core/hash.ts:236`).
- `browserMap.ts`: `export interface StaticEnv { readonly kernel: string; readonly node: string; readonly chrome: string | null; readonly mesa: string | null; readonly prime: string | null }`; `export function readStaticEnv(): StaticEnv` (`os.release()`, `process.version`, `/usr/bin/google-chrome --version`, `dpkg-query -W -f='${Version}' libgl1-mesa-dri`, `prime-select query`; null when a command fails); `export interface CellProvenance { readonly gitSha: string; readonly dirty: boolean; readonly srcFingerprint: Readonly<Record<string, string>>; readonly env: StaticEnv & { readonly renderer: string | null; readonly panelHz: number | null } }` (`srcFingerprint` keyed by `BenchUnit`, `'flight'`, `'enter'` or `'bench'`: `srcFingerprint` over `rowFiles` of that row, `'bench'` over the bench row's closure); `export function cellProvenance(root: string, map: ImpactMap, keys: readonly string[], measured: { readonly renderer: string | null; readonly panelHz: number | null }): CellProvenance`; `export interface CellRef { readonly file: string; readonly keys: readonly string[] }`; `export const COMMITTED_CELLS: readonly CellRef[]` (the gated cells G1 and P1 read: the Iris Chrome bench cell → the five units, its `-w4` cell → the five units, the flight cell → `'flight'`, the enter cell → `'enter'`, `sim-tick.json` and `test/baselines.json` → `'bench'`); `StaleCell` (declared in Task 5); `export function staleCells(root: string, map: ImpactMap, cells?: readonly CellRef[]): readonly StaleCell[]` — a cell with provenance is stale when a key's fingerprint differs at HEAD or `kernel`, `node`, `chrome`, `mesa` or `prime` differ from `readStaticEnv()`; a cell without provenance **(plan)** is stale when `git diff --name-only <the commit that last changed the cell file> HEAD -- <the key's files>` is non-empty (`'legacy'`).
- `measureChrome.ts`: every JSON it writes gains `provenance: CellProvenance`; `select.ts` fills `staleCells` and prints `STALE` lines.
- **(plan addition)** `measureChrome.ts`: `export function provenanceKeys(a: MeasureArgs): readonly string[]` — `--route bench` → `BENCH_UNITS` (Task 8: a leg run → its `legs`), `flight` → `['flight']`, `enter` → `['enter']`, `spike` → `[]`.

**Pinned values (plan):** `COMMITTED_CELLS` at this task: `docs/superpowers/specs/assets/sp7c/bench-iris-chrome.json` and `…/sp7c/bench-iris-chrome-w4.json` → `BENCH_UNITS`; `…/sp7c/flight-iris-chrome.json` → `['flight']`; `…/sp7c/enter-iris-chrome.json` → `['enter']`; `…/sp7c/sim-tick.json` and `test/baselines.json` → `['bench']` (Task 26 moves the asset paths to `assets/sp7d/`). `gitSha` is `git rev-parse HEAD`, `dirty` is `git status --porcelain` non-empty. `panelHz` is `round(1000 / paceProbeMs, 1)` from measureChrome's pace probe, `renderer` its renderer string; the Node bench passes `{ renderer: null, panelHz: null }`. A `staleCells` environment comparison ignores `renderer` and `panelHz` (measured, not static). The `BENCH_ONLY` filter: `measure(name, …)` (noise.bench.ts:170-181) and every direct `bench(name, …).run()` skip a row the set lacks, the set-up used only by skipped rows is skipped too, and under a non-null set the test prints each measured row's ratio and the `SENTINEL` line and returns before the absolute gates (:1946), the record (:1959-1965) and P1's gate (:1968); `parseBenchOnly` also throws with `SIM_TICK_OUT=1` (`SIM_TICK_OUT=1 writes the record from a full run only`), as "records nothing" requires (SP7c's `SIM_BENCH_ONLY` + `SIM_TICK_OUT` path goes; Task 26 records with `npm run bench:record`). `parseSimBenchEnv` keeps its cap (`SIM_MAX_UPDATES_TRY`) role. The baselines record is `Baselines & { readonly provenance: CellProvenance }` built in `noise.bench.ts` (gates.ts' `Baselines`, :333-339, unchanged).

- [ ] **Step 1: Write the failing tests.**
  - `test/unit/benchGates.test.ts`, "parseBenchOnly (SP7d §6.1)":
    ```ts
    expect(parseBenchOnly({})).toBeNull();
    expect([...parseBenchOnly({ BENCH_ONLY: 'sim.tick' })!].sort()).toEqual(['calibration.fmix32', 'column.point', 'sim.tick']);
    expect([...parseBenchOnly({ SIM_BENCH_ONLY: '1' })!].sort()).toEqual(['calibration.fmix32', 'column.point', 'persist.flush.flood', 'sim.classify', 'sim.tick']);
    expect(() => parseBenchOnly({ BENCH_ONLY: 'nope' })).toThrow("BENCH_ONLY: unknown row 'nope'");
    expect(() => parseBenchOnly({ BENCH_ONLY: 'sim.tick', SIM_BENCH_ONLY: '1' })).toThrow();
    expect(() => parseBenchOnly({ BENCH_ONLY: 'sim.tick', BENCH_RECORD: '1' })).toThrow();
    expect(() => parseBenchOnly({ BENCH_ONLY: 'sim.tick', SIM_TICK_OUT: '1' })).toThrow();
    expect(SENTINEL_BENCH_ROW).toBe('column.point');
    ```
  - `test/unit/impactMap.test.ts`: "srcFingerprint is srcKeyOf's FNV-1a 64 in hex" — for `files = ['src/sim/edits.ts', 'src/core/hash.ts']`, `srcFingerprint(ROOT, files)` equals `hex64(srcKeyOf(ROOT, files))`, equals `srcFingerprint(ROOT, [...files].reverse())`, matches `/^[0-9a-f]{16}$/`. "cellProvenance keys every unit" — `Object.keys(cellProvenance(ROOT, map, BENCH_UNITS, { renderer: null, panelHz: null }).srcFingerprint)` equals `[...BENCH_UNITS]`; `env.node === process.version`. "staleCells" on a temp git repo with a cell JSON: provenance whose `L15` fingerprint differs from HEAD's → `{ key: 'L15', reason: 'fingerprint' }`; `env.kernel: 'other'` → every key `'environment'`; no provenance and a commit after the cell's touching an `L15` file → `{ key: 'L15', reason: 'legacy' }`; an unchanged cell → `[]`.
  - `test/unit/measureChrome.test.ts`: "provenanceKeys" — bench → `BENCH_UNITS`, flight → `['flight']`, enter → `['enter']`, spike → `[]`.
  - `test/unit/select.test.ts`: "reportLines prints STALE lines" — a report with `staleCells: [{ file: 'docs/superpowers/specs/assets/sp7c/bench-iris-chrome.json', key: 'L15', reason: 'fingerprint' }]` ends with `STALE docs/superpowers/specs/assets/sp7c/bench-iris-chrome.json L15 fingerprint`.
- [ ] **Step 2: Run, expect FAIL.** `npx vitest run --project unit test/unit/benchGates.test.ts` (FAIL: no export `parseBenchOnly`), then the same for `test/unit/impactMap.test.ts`, `test/unit/measureChrome.test.ts`, `test/unit/select.test.ts` (FAIL: no export `srcFingerprint`, `provenanceKeys`, `STALE` line missing).
- [ ] **Step 3: Implement** the signatures above; `noise.bench.ts` reads `parseBenchOnly(process.env)` at the test's start (beside :182), filters as pinned, writes `provenance` into the baselines record and the `sim-tick.json` record; `measureChrome.ts`' two JSON `writeFileSync` sites (:1050 enter, :1107 the other routes) add `provenance: cellProvenance(ROOT, buildImpactMap(ROOT), provenanceKeys(a), { renderer, panelHz })`; `select.ts`' `selectReport` fills `staleCells` from `staleCells(root, map)`.
- [ ] **Step 4: Run, expect PASS.** The four unit commands of Step 2 → PASS. The bench itself is not run here (no EC check, no attended session; Task 26 records).
- [ ] **Step 5: VERIFY+G.**
- [ ] **Step 6: COMMIT** subject `feat(bench): BENCH_ONLY and provenance on committed cells (SP7d D21, §6.1, §6.3)`; paths `test/bench/gates.ts test/bench/noise.bench.ts test/unit/benchGates.test.ts test/harness/impactMap.ts test/harness/browserMap.ts test/tools/measureChrome.ts test/unit/measureChrome.test.ts test/tools/select.ts test/unit/select.test.ts test/unit/impactMap.test.ts`.

---

### Task 8: Chrome `--legs` / `&legs=`: units, groups, the quiet-sim barrier (no GPU run yet)

**Lane:** measurement. **Depends on:** 5, 7.

**Files:** modify `src/ui/world/bench.ts` (the route's query read in `mountBenchRoute`, :5026-5055; `createBenchDriver`'s options, :3397-3399; LW's first-frame undo step in `waterStep` (:4466; the X-ray toggle and `xray!.set` at :4473-4477), skipped when run alone; the result's `unit`), `test/unit/bench.test.ts`, `test/tools/measureChrome.ts` (`MeasureArgs` :110-124, `parseMeasureArgs` :133-191, `outputName` :199-203, `routePath` :211-218; the route branch of `main`, :1056-1112), `test/unit/measureChrome.test.ts`, `test/metrics/g1.metric.ts` (`checkBench`, :562-575), `test/harness/benchFiles.ts`, `test/unit/benchFiles.test.ts`.

> **Resolved (plan):** the task list's files omitted `test/harness/benchFiles.ts`, but `g1.metric.ts`' readers are not unit-testable in place and `test/unit/benchFiles.test.ts` tests through `../harness/benchFiles`. **(plan)** The refusal lives in a helper there, `export function legRunProblem(b: { readonly selectedLegs?: unknown; readonly unit?: unknown }): string | null`, which `checkBench` asserts null.

**Interfaces:** Consumes `BENCH_UNIT_LEGS`, `BENCH_UNITS` (browserMap, mirrored), `TickedMsg` (`src/workers/protocol.ts:980-984`). Produces:
- `bench.ts`: `export type BenchUnit = 'L0-L6' | 'L7-L14' | 'LW' | 'LR' | 'L15';` `export const BENCH_UNIT_LEGS: Readonly<Record<BenchUnit, readonly BenchLeg['name'][]>>` (equal to browserMap's, pinned by `bench.test.ts`); `export function parseBenchLegs(raw: string | null): BenchUnit | null | { readonly error: string }` (null without `legs`; exactly one unit name per page load **(plan)**, else `{ error }` published as the result's `error`); `export const BENCH_QUIET = { maxS: 30 } as const;` **(plan)**; `export function simQuiet(last: Pick<TickedMsg, 'updates' | 'deferred' | 'busyMs'> | null): boolean` (true when no `ticked` arrived or `updates === 0 && deferred === 0 && busyMs.length === 0`). A unit page runs that unit's legs alone after its own start (L15 and LR: teleport and reveal wait; LW: teleport, no L14 undo; L7-L14: from the timed script's end pose), waiting first for `simQuiet` (error after `BENCH_QUIET.maxS`); the result JSON gains `unit: BenchUnit | null` (null for the whole script, whose behaviour is unchanged).
- `measureChrome.ts`: `MeasureArgs.legs: readonly BenchUnit[] | null`; `--legs <unit>,<unit>` on `--route bench` only, not with `--shot`, `--sim` or `--workers`; the tool loads one fresh page per unit, `SENTINEL_BENCH_UNIT` (`'L0-L6'`) first unless it is the only one, and writes one JSON `{ …tool fields, provenance, selectedLegs: BenchUnit[], units: Partial<Record<BenchUnit, unknown>> }`; `outputName` for a leg run `` `bench-${gpu}-chrome-legs-${units.join('+')}.json` `` (never a gated name); `export function unitRoutePath(a: MeasureArgs, unit: BenchUnit): string` (`/?bench=medium&legs=<unit>`).
- `g1.metric.ts`: a bench file with `selectedLegs` or a non-null `unit` fails the gated read ("a leg run is never a gated cell, SP7d §6.2").

**Pinned behaviour (plan; spec §6.2):** `parseMeasureArgs` stores `legs` as the given units in `BENCH_UNITS` order with `'L0-L6'` prepended when absent (so `--legs L15` → `['L0-L6', 'L15']`, `--legs L0-L6` → `['L0-L6']`); a duplicate or unknown unit throws `--legs takes units L0-L6, L7-L14, LW, LR, L15, not <u>`; with another route `--legs applies to --route bench only`; with `--shot`, `--sim` or `--workers` `--legs is not taken with --shot, --sim or --workers`. `unitRoutePath(a, u)` is `routePath(a)` + `&legs=<u>` (so `/?bench=medium&legs=L15`, or with `&renderer=…` before it when given). The tool navigates the same tab to each unit's URL in turn (a fresh page load each, the same Chrome and profile), polls `__wiBench.result` as today, and stores each unit's page JSON under `units[unit]`; `selectedLegs` is `a.legs`; the tool fields are those of :1101-1105. In the page: the driver option `legs?: BenchUnit | null` (from `parseBenchLegs(query.get('legs'))`; `{ error }` publishes `{ route: 'bench=medium', error }` and returns); before the unit's first leg the driver waits for `simQuiet(<the page's last ticked>)` (a new hook on the bound world, `lastTicked(): Pick<TickedMsg, 'updates' | 'deferred' | 'busyMs'> | null`), publishing `{ route: 'bench=medium', error: 'the sim was not quiet within 30 s' }` past `BENCH_QUIET.maxS`; a unit result keeps `BenchResult`'s shape, the legs it did not run with zero frames, and `unit` set. `LEG_STARTS` (:545) and the whole script are untouched (`unit: null`).

- [ ] **Step 1: Write the failing tests.**
  - `test/unit/bench.test.ts`, "the bench units (SP7d §6.2, D10)":
    ```ts
    expect(BENCH_UNIT_LEGS).toEqual(BROWSER_BENCH_UNIT_LEGS); // from test/harness/browserMap.ts
    expect(parseBenchLegs(null)).toBeNull();
    expect(parseBenchLegs('L15')).toBe('L15');
    expect(parseBenchLegs('L0-L6')).toBe('L0-L6');
    expect(parseBenchLegs('L15,LW')).toHaveProperty('error');
    expect(parseBenchLegs('L9')).toHaveProperty('error');
    expect(BENCH_QUIET.maxS).toBe(30);
    expect(simQuiet(null)).toBe(true);
    expect(simQuiet({ updates: 0, deferred: 0, busyMs: new Float64Array(0) })).toBe(true);
    expect(simQuiet({ updates: 3, deferred: 0, busyMs: new Float64Array(0) })).toBe(false);
    expect(simQuiet({ updates: 0, deferred: 1, busyMs: new Float64Array(0) })).toBe(false);
    expect(simQuiet({ updates: 0, deferred: 0, busyMs: Float64Array.of(1.2) })).toBe(false);
    ```
    and two driver cases on the existing harness (:867's pattern): "a unit page waits for a quiet sim, then runs its unit alone" (`createBenchDriver({ shot: null, publish, legs: 'L15' })` with a `lastTicked` hook returning `updates: 5` for the first 10 frames then quiet: no L15 frame recorded before the quiet frame; the published result has `unit: 'L15'` and zero frames in `legs.L0`); "LW alone skips L14's undo" (`legs: 'LW'`: the X-ray hook's `toggle` and `set` are never called); "a page that never quiets errors after 30 s" (the published `error` is `the sim was not quiet within 30 s`).
  - `test/unit/measureChrome.test.ts`, "--legs (SP7d §6.2)": `parseMeasureArgs(['--route', 'bench', '--legs', 'L15']).legs` → `['L0-L6', 'L15']`; `['--route', 'bench', '--legs', 'L0-L6']` → `['L0-L6']`; `['--route', 'bench', '--legs', 'L15,LW']` → `['L0-L6', 'LW', 'L15']`; `['--route', 'bench', '--legs', 'L9']` throws `--legs takes units`; `['--route', 'flight', '--legs', 'L15']` throws `--legs applies to --route bench only`; with `--workers 4`, `--sim rd` or `--shot fly96 --renderer batch` it throws; without `--legs`, `legs` is null; `outputName` of the first is `bench-iris-chrome-legs-L0-L6+L15.json`; `unitRoutePath(parseMeasureArgs(['--route', 'bench', '--legs', 'L15']), 'L15')` → `/?bench=medium&legs=L15`.
  - `test/unit/benchFiles.test.ts`, "a leg run is never a gated cell (SP7d §6.2)": `legRunProblem({})` null; `legRunProblem({ unit: null })` null; `legRunProblem({ unit: 'L15' })` and `legRunProblem({ selectedLegs: ['L0-L6', 'L15'] })` → `'a leg run is never a gated cell, SP7d §6.2'`.
- [ ] **Step 2: Run, expect FAIL.** `npx vitest run --project unit test/unit/bench.test.ts`, `… test/unit/measureChrome.test.ts`, `… test/unit/benchFiles.test.ts` → each FAIL on the missing export (`parseBenchLegs`, `unitRoutePath`, `legRunProblem`).
- [ ] **Step 3: Implement** as pinned; `checkBench` (g1.metric.ts:562) gains `expect(legRunProblem(b), file).toBeNull();`. No browser is started in this task.
- [ ] **Step 4: Run, expect PASS.** The three Step 2 commands → PASS. `npm run build` is part of VERIFY's typecheck only; the page change is exercised in Task 26.
- [ ] **Step 5: VERIFY+G.**
- [ ] **Step 6: COMMIT** subject `feat(bench): the Chrome bench per unit, the quiet-sim barrier (SP7d D10, §6.2)`; paths `src/ui/world/bench.ts test/unit/bench.test.ts test/tools/measureChrome.ts test/unit/measureChrome.test.ts test/metrics/g1.metric.ts test/harness/benchFiles.ts test/unit/benchFiles.test.ts`.

---

### Task 9: CI: the selector in `changes.mjs`, filtered matrices, empty-matrix guards, `ci-ok`, the full-pass triggers; self-test

**Lane:** measurement. **Depends on:** 6.

**Files:** modify `.github/scripts/changes.mjs` (`isDocPath` from `impactMap.ts`, :17-20; `run`, :56-69; `selfTest`, :71-119; the output block, :121-133), `.github/scripts/shardLib.mjs` and `.github/scripts/shardLib.d.mts` (`shardTool`'s `matrix` and `run`, :157-199; the new exports), `.github/scripts/unitShards.mjs`, `metricShards.mjs`, `fastShards.mjs` (only if an export changes; their `.d.mts` in step), `.github/workflows/ci.yml` (`on:` :3-5; `changes` :19-44; `unit` :78-100, `metrics-fast` :106-140, `metrics-quick` :147-190; `metrics-merge` :196-214; `ci-ok` :218-239), `test/unit/shards.test.ts`.

**Interfaces:** Consumes `buildImpactMap`, `selectRows`, `isDocPath`, `ChangedFile` (`import … from '../../test/harness/impactMap.ts'`). Produces:
- `changes.mjs`: `export function fullPassReason({ event, ref, fullInput, docsOnly }): string | null` (`workflow_dispatch` with input `full` `'true'`; `ref` starting `refs/tags/milestone/`; `ref === 'refs/heads/main'` and not docs-only); `export function selectForCi({ files, root, thresholdsText, thresholdLines }): { full: string | null, unit: string[] | 'all', fast: string[] | 'all', quick: string[] | 'all' }`; `$GITHUB_OUTPUT` gains `full=true|false`, `selected_unit`, `selected_fast`, `selected_quick` (each `all` or a JSON array of repo paths) and `quick_merge=true|false` (a selected file belongs to a slice shard); every doubt `resolveBase` already has selects all; `--self-test` gains cases: a sim-only diff selects no terrain slice, a docs-only diff, a global trigger, an unplaceable file, an empty selection, each full-pass trigger.
- `shardLib.mjs`: `export function parseSelected(raw: string | undefined): 'all' | readonly string[]` (unset or `all` → `'all'`); `export function selectedShards(shards, selected, onDisk): string[]` (table order; every shard for `'all'`; the catch-all holds the on-disk files no shard names); `export function selectedArgs(shards, name, selected): string[]`; `matrix` and `run` read `SELECTED_FILES`; `coverageProblems` still runs on the unfiltered tables.
- `ci.yml`: `on:` gains `workflow_dispatch: { inputs: { full: { type: boolean, default: true } } }`; each matrix step and job passes `SELECTED_FILES`; each matrix job gains `if:` skipping an empty (`[]`) matrix; `metrics-merge` runs only when `quick_merge` is true; `ci-ok`'s `want` for each matrix job and the merge is `skipped` on the docs path or when its selection is empty, else `success`.

**Pinned behaviour (plan; spec §7.1, D22):** `run` diffs with `git diff --name-status -M <range>` into `ChangedFile[]` (`R<score>\told\tnew` → `{ status: 'R', path: new, oldPath: old }`), keeps `decide`'s docs rule on the paths, and calls `selectForCi({ files, root: process.cwd(), thresholdsText, thresholdLines })` with `thresholdsText` from `test/thresholds.ts` at HEAD and `thresholdLines` from `changedNewLines(git diff -U0 <range> -- test/thresholds.ts)`; any doubt (no base, a git error, an empty diff) or a non-null `fullPassReason` gives `all` for the three lists. `selectForCi`: `full` non-null → `'all'` ×3; else `unit` = the selected `unit` rows' files, `fast` = `quick` = the selected `metric` and `golden` rows' files under `test/metrics/`, each sorted (the `check` job's integration and arch runs are unchanged). `selectedShards`: for `'all'`, every shard in table order; else each named shard whose files meet the selection, and the catch-all when a selected file is on disk and named by no shard; an env-partitioned file selects each of its shards. `selectedArgs(shards, name, selected)`: for `'all'` → `shardArgs(shards, name)`; a named shard → its files ∩ selected (table order); the catch-all → the selected on-disk files no shard names. `matrix` prints `selectedShards(shards, parseSelected(process.env.SELECTED_FILES), onDisk)`; `run` passes `selectedArgs(…)`. The `changes` job gains `actions/setup-node@v7` with `node-version-file: .nvmrc` and no `cache` (Node 24's type stripping lets `changes.mjs` import `impactMap.ts` before `npm ci`; spec §4.1).

The `ci.yml` shape (the lines an engineer cannot derive; names as today):
```yaml
on:
  push:
  pull_request:
  workflow_dispatch:
    inputs:
      full: { type: boolean, default: true }
# changes: outputs gain
      full: ${{ steps.changes.outputs.full }}
      selected_unit: ${{ steps.changes.outputs.selected_unit }}
      selected_fast: ${{ steps.changes.outputs.selected_fast }}
      selected_quick: ${{ steps.changes.outputs.selected_quick }}
      quick_merge: ${{ steps.changes.outputs.quick_merge }}
# the changes step's env gains
          REF: ${{ github.ref }}
          FULL_INPUT: ${{ inputs.full }}
# each matrix step: SELECTED_FILES=… node .github/scripts/<table>.mjs matrix
      - id: unit_shards
        run: echo "unit_shards=$(node .github/scripts/unitShards.mjs matrix)" >> "$GITHUB_OUTPUT"
        env:
          SELECTED_FILES: ${{ steps.changes.outputs.selected_unit }}
# unit:            if: needs.changes.outputs.unit_shards != '[]'
# metrics-fast:    if: needs.changes.outputs.docs_only != 'true' && needs.changes.outputs.fast_shards != '[]'
# metrics-quick:   if: needs.changes.outputs.docs_only != 'true' && needs.changes.outputs.shards != '[]'
# metrics-merge:   if: needs.changes.outputs.docs_only != 'true' && needs.changes.outputs.quick_merge == 'true'
# each `run` step of a matrix job: env SELECTED_FILES: ${{ needs.changes.outputs.selected_<unit|fast|quick> }}
# ci-ok: for each of unit, metrics-fast, metrics-quick, metrics-merge
#   want=success; [ "$DOCS_ONLY" = true ] && [ <job> is a metrics job ] && want=skipped
#   [ "<its matrix output>" = '[]' ] && want=skipped      (merge: [ "$QUICK_MERGE" != true ] && want=skipped)
```

- [ ] **Step 1: Write the failing tests** `test/unit/shards.test.ts`, a describe "the selection (SP7d §7.1, D22)":
  - "parseSelected": `parseSelected(undefined)` and `parseSelected('all')` → `'all'`; `parseSelected('["test/unit/store.test.ts"]')` → `['test/unit/store.test.ts']`; `parseSelected('[]')` → `[]`.
  - "selectedShards keeps table order; the catch-all takes the on-disk files no shard names": with `onDisk` the unit files on disk, `selectedShards(SHARDS, 'all', onDisk)` → `['heavy-a', 'heavy-b', 'liveness', 'rest']`; `['test/unit/permanence.test.ts']` → `['heavy-b']`; `['test/unit/store.test.ts']` → `['rest']`; `['test/unit/permanence.test.ts', 'test/unit/store.test.ts']` → `['heavy-b', 'rest']`; `[]` → `[]`.
  - "a sim-only quick selection runs no terrain slice and no merge": `selectedShards(METRIC_SHARDS, ['test/metrics/caves.metric.ts', 'test/metrics/fluidSim.metric.ts'], onDiskMetrics)` → `['caves', 'caves-presets-edit-clipboard', 'caves-biomes-persist', 'rest']`; none starts `terrain-`; `['test/metrics/params.metric.ts']` → `['render', 'region-params']`; `['test/metrics/terrain.metric.ts']` holds both `terrain-large-waterfalls-slice-0` and `-slice-1`.
  - "selectedArgs runs only the selected files": `selectedArgs(SHARDS, 'heavy-b', ['test/unit/permanence.test.ts'])` → `['test/unit/permanence.test.ts']`; `selectedArgs(SHARDS, 'rest', ['test/unit/store.test.ts', 'test/unit/permanence.test.ts'])` → `['test/unit/store.test.ts']`; `selectedArgs(SHARDS, 'heavy-a', 'all')` equals `shardArgs(SHARDS, 'heavy-a')`; `selectedArgs(FAST_SHARDS, 'rest', 'all')` equals `shardArgs(FAST_SHARDS, 'rest')`.
  - "matrix reads SELECTED_FILES": `spawnSync('node', ['.github/scripts/unitShards.mjs', 'matrix'], { cwd: ROOT, env: { ...process.env, SELECTED_FILES: '["test/unit/permanence.test.ts"]' }, encoding: 'utf8' }).stdout.trim()` → `'["heavy-b"]'`; with `SELECTED_FILES` unset → the four shards.
  - "ci.yml runs the selection (SP7d D22)", over the workflow text: `on:` holds `workflow_dispatch:` with input `full` of `type: boolean` and `default: true`; the `changes` job has a `setup-node` step before `node .github/scripts/changes.mjs`; the four `if:` guards above appear verbatim; every `node .github/scripts/<table>.mjs run` step's env names `SELECTED_FILES`; `ci-ok`'s script holds `want=skipped` for an empty matrix.
- [ ] **Step 2: Run, expect FAIL.** `npx vitest run --project unit test/unit/shards.test.ts` → FAIL: `parseSelected` is not a function.
- [ ] **Step 3: Implement** shardLib's exports (and `shardLib.d.mts`: `parseSelected(raw: string | undefined): 'all' | readonly string[]`, `selectedShards(shards: Shards, selected: 'all' | readonly string[], onDisk: readonly string[]): string[]`, `selectedArgs(shards: Shards, name: string, selected: 'all' | readonly string[]): string[]`), `changes.mjs` (`isDocPath` re-exported from `impactMap.ts`, `fullPassReason`, `selectForCi`, the new outputs and the step summary's selection line), and `ci.yml`. `changes.mjs --self-test` gains, through a fixture `git` and `selectForCi` on the real root: a sim-only diff (`M src/sim/permanence.ts`) whose `quick` list has no `test/metrics/terrain.metric.ts` and whose quick shards (via `selectedShards`) hold no `-slice-`; a docs-only diff (`docs_only` true, the three lists `[]` but those a data edge reaches); a global trigger (`package.json` → `full` `'global trigger package.json'`, `all` ×3); an unplaceable file (`scripts/x.sh` → `all`); an empty selection (`M vercel.json` → `[]` ×3, `quick_merge` false); `fullPassReason` for `{ event: 'workflow_dispatch', fullInput: 'true' }`, `{ ref: 'refs/tags/milestone/sp7d-exit' }`, `{ ref: 'refs/heads/main', docsOnly: false }` (each non-null) and `{ ref: 'refs/heads/main', docsOnly: true }`, `{ ref: 'refs/heads/sp7d/water-simple-measure' }` (null).
- [ ] **Step 4: Run, expect PASS.** `npx vitest run --project unit test/unit/shards.test.ts` → PASS; `node .github/scripts/changes.mjs --self-test` → last line `self-test passed`, exit 0; `node .github/scripts/unitShards.mjs check`, `node .github/scripts/fastShards.mjs check`, `node .github/scripts/metricShards.mjs check` → each `shards cover the … files exactly once` (unfiltered).
- [ ] **Step 5: VERIFY.** (No `src/**`, `test/harness/**` or goldens change: no G. The first CI run of the selector is the controller's push of this branch; its job table is read at MP1, Task 12.)
- [ ] **Step 6: COMMIT** subject `ci(sp7d): the selector in changes.mjs, filtered matrices and the full-pass triggers (SP7d D22, §7.1)`; paths `.github/scripts/changes.mjs .github/scripts/shardLib.mjs .github/scripts/shardLib.d.mts .github/workflows/ci.yml test/unit/shards.test.ts` (plus any shard table or `.d.mts` changed).

---

### Task 10: CI levers E and J; lever C with the least-loaded rule

**Lane:** measurement. **Depends on:** 9. After its commit the controller runs MP0 (`git worktree add /home/maestre/Proyectos/wiv-sp7d-ci -b sp7d/lane-ci <Task 10's sha>`), and the water lane starts.

**Files:** modify `test/harness/impactMap.ts` (`isDocPath`), `.github/scripts/changes.mjs` (self-test cases), `.github/workflows/ci.yml` (lever J in each job's first `run` step; the cache keys at :133 and :171 narrowed to `SRC_KEY_SCOPE`, `test/harness/cache.ts:70-72`, only if free), `.github/scripts/unitShards.mjs` (`SHARDS`, :132-143; the header's new-file rules at :42-44, :56-60, :92, :109, :129 replaced), `test/unit/shards.test.ts` (`HEAVY_A` :43-45, `LIVENESS` :61-63, the counts at :80-81), `test/unit/impactMap.test.ts`.

> **Resolved (plan):** the test title "every unit file FILE_COST does not know sits in the shard with the least summed FILE_COST" is false at 848ac217 for the 20 unit files placed before SP7d that `FILE_COST` does not know (`cavesBiomes`, `drainMap`, `fileCost`, `fluidFinite`, `fluidSim`, `fluidStep`, `meshReveal`, `permanence`, `permanentFlow`, `refsReveal`, `revealArrival`, `revealManager`, `revealSprings`, `revealTable`, `riverMouth`, `simReader`, `simRing`, `simWriter`, `surfaceFuzzCaves`, `u2Parts`), which SP7b's and SP7c's rules placed in three different shards. **(plan)** The title is kept; the test exempts that frozen list (`PLACED_BEFORE_SP7D`, the 20 basenames) and applies the rule to every other unknown file (SP7d's `impactMap`, `select` and later ones).

**Interfaces:** Produces: `isDocPath(path)` true also for a `docs/superpowers/specs/assets/**.json` that no `test/metrics/**` file's `DATA_EDGES` covers, and for `test/arch/**` except `test/arch/scan.ts` and `test/arch/impactMap.test.ts` (lever E); each job prints `nproc=<n> <lscpu Model name>` (lever J); `terrainScatter` and `riverMouth` move from `heavy-a` to `liveness` (lever C, about 100 s); `shards.test.ts`' test "every unit file FILE_COST does not know sits in the shard with the least summed FILE_COST (SP7d §7.1 lever C)" (sums over the files FILE_COST knows; ties to the first shard in table order) **(plan: the spec's "check in unitShards.mjs' self-test" lives in `shards.test.ts`, which can import `FILE_COST`)**.

**Pinned values (plan):** lever J's line, prepended to each job's first `run` step (`changes`: the self-test step; `check`, `unit`, `metrics-fast`, `metrics-quick`, `metrics-merge`: the `npm ci` step; `ci-ok`: its script), as a multi-line `run: |`: `echo "nproc=$(nproc) $(lscpu | sed -n 's/^Model name:[[:space:]]*//p')"`. A shard's sum is Σ `FILE_COST['unit:<file>']` over its files `FILE_COST` knows (the catch-all: the on-disk unit files no named shard lists). The unitShards header's three "new unit files join `heavy-a`" sentences (:42-44's SP7b rule, :56-60's SP7c rule, and "New unit files still join `heavy-a`" at :92, :109, :129) are replaced by one paragraph: "SP7d (its spec §7.1, lever C): `terrainScatter` (49.2 s by FILE_COST; 56.5 s in the CI recon) and `riverMouth` (40.5 s) move from `heavy-a` to `liveness`, about 100 s; every new unit file joins the shard with the least summed FILE_COST, ties to the first in table order (a test in `test/unit/shards.test.ts`)." The cache key narrowing is taken when `test/unit/regionCache.test.ts:655-662` passes with the narrowed globs `'src/core/**', 'src/world/**', 'src/gen/**', 'src/light/**', 'src/mesh/**', 'src/metrics/region.ts', 'src/workers/worldJobs.ts', 'test/harness/**', 'package-lock.json'` and nothing else changes; else the key stays and the reason goes to `### Measurement`.

- [ ] **Step 1: Write the failing tests.**
  - `test/unit/impactMap.test.ts`, "lever E: asset JSON no metric reads, and arch pins, are docs (SP7d §7.1)":
    ```ts
    expect(isDocPath('docs/superpowers/specs/assets/sp7c/production-check.json')).toBe(true);
    expect(isDocPath('docs/superpowers/specs/assets/sp7c/sim-tick.json')).toBe(false);
    expect(isDocPath('docs/superpowers/specs/assets/sp7c/bench-iris-chrome.json')).toBe(false);
    expect(isDocPath('test/arch/masterSpec.test.ts')).toBe(true);
    expect(isDocPath('test/arch/rules/imports.ts')).toBe(true);
    expect(isDocPath('test/arch/scan.ts')).toBe(false);
    expect(isDocPath('test/arch/impactMap.test.ts')).toBe(false);
    ```
  - `test/unit/shards.test.ts`: `HEAVY_A` without `'terrainScatter'`, `'riverMouth'`; `LIVENESS` with both appended; `[...HEAVY_A, ...HEAVY_B]` length 41 and `LIVENESS` length 16 (the comments name lever C); "every unit file FILE_COST does not know sits in the shard with the least summed FILE_COST (SP7d §7.1 lever C)" as pinned, with `PLACED_BEFORE_SP7D`; "every ci.yml job prints nproc and lscpu's model in its first run step (SP7d §7.1 lever J)": for each job under `jobs:`, its first `run:` block contains `echo "nproc=$(nproc) $(lscpu | sed -n 's/^Model name:[[:space:]]*//p')"`.
- [ ] **Step 2: Run, expect FAIL.** `npx vitest run --project unit test/unit/impactMap.test.ts` (FAIL: `production-check.json` not docs) and `npx vitest run --project unit test/unit/shards.test.ts` (FAIL: heavy-a still holds terrainScatter; no nproc line).
- [ ] **Step 3: Implement** lever E in `isDocPath` (consulting `DATA_EDGES` entries keyed under `test/metrics/`), the `changes.mjs` self-test cases (`production-check.json` alone → docs-only `true`; `test/arch/masterSpec.test.ts` alone → `true`; `test/arch/scan.ts` → `false`; `assets/sp7c/sim-tick.json` → `false`), lever J's lines, lever C's moves and header, the least-loaded placement of SP7d's `impactMap` and `select` test files (named in the least-summed shard if it is not `rest`), and the cache key if free.
- [ ] **Step 4: Run, expect PASS.** The two Step 2 commands → PASS; `npx vitest run --project unit test/unit/regionCache.test.ts` → PASS; `node .github/scripts/changes.mjs --self-test` → `self-test passed`; `node .github/scripts/unitShards.mjs check` → `shards cover the … unit files exactly once`.
- [ ] **Step 5: VERIFY+G** (G: `test/harness/impactMap.ts` changed).
- [ ] **Step 6: COMMIT** subject `ci(sp7d): levers E, J and C; new unit files to the least-loaded shard (SP7d §7.1)`; paths `test/harness/impactMap.ts .github/scripts/changes.mjs .github/workflows/ci.yml .github/scripts/unitShards.mjs test/unit/shards.test.ts test/unit/impactMap.test.ts`.

---

### Task 11: CI trials B and D (measured cold pairs; adopt or drop)

**Lane:** measurement, in the CI worktree `/home/maestre/Proyectos/wiv-sp7d-ci` on `sp7d/lane-ci` (the controller creates it at MP0 from Task 10's commit). **Depends on:** 10 (MP0). Spec §7.1 (trials only, "Either one is dropped on any flake"), §7.2, §1; D22.

**Files:**
- Modify (trial B): `vitest.config.ts:19-26`. The `integration` project keeps its name and include, drops `fileParallelism: false` and keeps `sequence: { groupOrder: 1 }`. A new project `integration-serial` holds the wall-clock file `test/integration/abort.test.ts` (its 50 ms bound, `abort.test.ts:42`). It sets `fileParallelism: false, sequence: { groupOrder: 2 }, testTimeout: 120_000`, and `integration` gains `exclude: ['test/integration/abort.test.ts']`. **(plan)** The other integration files' time checks are 2-30 s deadlines (`apply.test.ts:246-252`, `edit.test.ts:256-262`, `streaming.test.ts:213-219`, `worldJobs.test.ts:166-167`), not tight bounds, so they run in parallel. A flake in the cold pair drops B. Every command that names `--project integration` gains `--project integration-serial`: `package.json`'s `test` script, `.github/workflows/ci.yml:65`, and `commandsFor` in `test/tools/select.ts` (Task 6) with its expectation in `test/unit/select.test.ts`.
- Modify (trial D): `.github/scripts/shardLib.mjs:145-151`. `runVitest` builds its arguments with a new exported `vitestArgs(project, files, report)` **(plan, so the test can read the arguments)**, which adds `--maxWorkers=4` when `project === 'unit'`. `.github/scripts/shardLib.d.mts` declares it.
- Modify: `test/harness/fileCost.ts` (the unit entries, re-read only if D is adopted), the SP7d spec (`### Measurement (Tasks 2-12)`: each trial's runs, job tables and walls, adopt or drop).
- Test: `test/unit/shards.test.ts`.

> **If trial B is adopted (plan):** Task 6 fixes `commandsFor`'s line as `npx vitest run --project unit --project integration --project metrics-fast <files…>`, and its `MILESTONE_COMMANDS`' full H is `npm test`. Vitest has no per-file `fileParallelism`, so keeping `abort.test.ts` serial while the other integration files run in parallel needs a second project. If trial B is adopted, that line becomes `… --project integration --project integration-serial …`, and `package.json`'s `test` script gains `--project integration-serial`. Otherwise `abort.test.ts` would silently stop running under the selector and `npm test`. If B is dropped, nothing changes. `package.json` and `test/tools/select.ts` are global triggers (D17), so the CI lane's commit selects everything, which is correct for a config change.

**Interfaces:** Produces each trial as one commit, pushed to `sp7d/lane-ci` and measured on two cold runs (`gh workflow run ci.yml --ref sp7d/lane-ci -f full=true`, caches deleted before each). A trial is adopted only when both cold runs gain without a flake; otherwise a new commit reverts it. The task also produces the hand-off list for MP1.

- [ ] **Step 1: Baseline cold pair** (the lane's own ref; `gh` at `~/.local/bin`). Run `npm ci` once in the worktree. Run `git push -u origin sp7d/lane-ci`. Then, before each of two runs, delete the ref's region caches with `gh cache list --ref refs/heads/sp7d/lane-ci --key regions- --limit 100` and `gh cache delete <id>` for each listed id, then start the run with `gh workflow run ci.yml --ref sp7d/lane-ci -f full=true`. Find the run with `gh run list --branch sp7d/lane-ci --workflow ci.yml --limit 1 --json databaseId,event`. A run counts as cold only when every metrics cache step logged a miss; otherwise delete the caches again and run `gh run rerun <id>`. From `gh run view <id> --json jobs` and each job's "Slowest test files", record every job's time, the wall (first job start to `ci-ok` end), `check`'s time and the slowest `unit (…)` shard's time. This baseline is the reference both trials are judged against.
- [ ] **Step 2: Trial B's failing test** in `test/unit/shards.test.ts`. Two local helpers support it: `vitestList(project)`, which spawns `npx vitest list --project <project> --filesOnly --json=<tmp>` from `ROOT` as `shardLib.mjs:158-169` does and returns the sorted repo-relative files, and `onDiskTests(dir)`, the sorted `*.test.ts` files of `dir`:
  ```ts
  test('trial B (SP7d §7.1): integration runs its files in parallel; the wall-clock abort.test.ts runs alone in integration-serial after it', () => {
    const serial = vitestList('integration-serial');
    const parallel = vitestList('integration');
    expect(serial).toEqual(['test/integration/abort.test.ts']);
    expect(parallel).not.toContain('test/integration/abort.test.ts');
    expect([...parallel, ...serial].sort()).toEqual(onDiskTests('test/integration'));
    expect(readFileSync(`${ROOT}vitest.config.ts`, 'utf8').match(/fileParallelism: false/g)).toHaveLength(1);
    expect(JSON.parse(readFileSync(`${ROOT}package.json`, 'utf8')).scripts.test).toContain('--project integration --project integration-serial');
  });
  ```
- [ ] **Step 3: Run it, expect FAIL.** `npx vitest run --project unit test/unit/shards.test.ts -t 'trial B'` fails because the project `integration-serial` matches no project.
- [ ] **Step 4: Implement trial B** (Files, trial B), including select.ts's command and its `select.test.ts` expectation.
- [ ] **Step 5: Run, expect PASS.** Run the same command, then `npx vitest run --project unit test/unit/select.test.ts`.
- [ ] **Step 6: Verify (Tasks 1-11 tier).** Check `free -m` ≥ 6,000 MB, then run H `sh -c 'npm run typecheck && npm test'`. PASS means exit 0, with `abort.test.ts` listed under `integration-serial` in the output. G is not needed: no `src/**`, `test/harness/**` or goldens file is touched.
- [ ] **Step 7: Commit** (trailers per Global Constraints): `git add vitest.config.ts package.json .github/workflows/ci.yml test/tools/select.ts test/unit/select.test.ts test/unit/shards.test.ts`. Message: `ci(sp7d): trial B, integration files in parallel with abort.test.ts serial (spec §7.1)`.
- [ ] **Step 8: Measure B** with two cold runs, following Step 1's recipe after `git push`. **Adopt** when, on both runs, `check` is faster than on both baseline runs, every job is green, and no test passed only on a retry (vitest's `retry` lines in `check`'s log, `gh run view <id> --log --job <check's id>`). Otherwise **drop**: run `git revert --no-edit <B's sha>` (a new commit), push, and record why.
- [ ] **Step 9: Trial D's failing test** in `test/unit/shards.test.ts`:
  ```ts
  test('trial D (SP7d §7.1): the unit shards run vitest with --maxWorkers=4; the metrics shards keep vitest\'s default', () => {
    expect(vitestArgs('unit', ['test/unit/a.test.ts'], '/tmp/r.json')).toEqual([
      'vitest', 'run', '--project', 'unit', 'test/unit/a.test.ts', '--maxWorkers=4', '--reporter=default', '--reporter=json', '--outputFile.json=/tmp/r.json',
    ]);
    expect(vitestArgs('metrics-quick', ['test/metrics/m.metric.ts'], '/tmp/r.json')).not.toContain('--maxWorkers=4');
  });
  ```
- [ ] **Step 10: Run, expect FAIL.** `npx vitest run --project unit test/unit/shards.test.ts -t 'trial D'` fails because `vitestArgs` is not exported.
- [ ] **Step 11: Implement trial D** with `vitestArgs` (Files, trial D) and its `.d.mts` line: `export function vitestArgs(project: string, files: string[], report: string): string[];`.
- [ ] **Step 12: Run, expect PASS,** then run Step 6's H.
- [ ] **Step 13: Commit:** `git add .github/scripts/shardLib.mjs .github/scripts/shardLib.d.mts test/unit/shards.test.ts`. Message: `ci(sp7d): trial D, the unit shards at --maxWorkers=4 (spec §7.1)`.
- [ ] **Step 14: Measure D** as in Step 8, judged on the slowest `unit (…)` shard against the baseline's. If D is adopted, re-read the `unit` entries of `FILE_COST` (`fileCost.ts:52-…`). Each entry becomes the mean of the two cold runs' per-file times, taken from vitest's per-file lines in each unit job's log (`gh run view <id> --log --job <job id>`), with a comment naming the runs. Then run `npx vitest run --project unit test/unit/fileCost.test.ts` and G, because `fileCost.ts` is under `test/harness/**`. Commit `git add test/harness/fileCost.ts` with message `ci(sp7d): unit FILE_COST re-read under trial D (spec §7.1)`. If D is dropped, revert it as in Step 8.
- [ ] **Step 15: Record and hand off.** Add each trial's two cold runs (run ids, job tables, walls, verdict) to the SP7d spec's `### Measurement (Tasks 2-12)` and commit `git add docs/superpowers/specs/2026-12-15-sp7d-water-simple-measure-design.md` with message `docs(sp7d): CI trials B and D measured (spec §7.1)`. Push. The report to the controller is the MP1 hand-off: the adopted trials, the head sha of `sp7d/lane-ci`, the baseline and trial run ids, and whether either full-pass run exceeded 6:00 (recorded, not a stop, §7.2).

### Task 12: Checkpoint MP1: a selected cold pair and a full cold pair recorded; the SDD process switches to the tiers (§5.3)

**Lane:** controller, in both trees. **Depends on:** 11. It runs between two water tasks, with none in progress. Spec §5.3, §7.2 (MP1's pair is "recorded, not a stop"), §8.

**Files:**
- Modify: the SP7d spec (`### Measurement (Tasks 2-12)`: MP1's two pairs with job tables; the comparison of the water tasks' selections with the full H and G; the tier rule confirmed or a map-bug ruling).
- The controller's merge commit.

**Interfaces:** Consumes `sp7d/lane-ci` and `select.ts --json` (`SelectReport`, Task 6). Produces the merge of `sp7d/lane-ci` (`--no-ff`); a selected cold pair (a sim-only push) and a full cold pair (`workflow_dispatch full`), both recorded; full H and G at the merge; the tier rule confirmed or a map-bug ruling.

- [ ] **Step 1: Merge.** In `/home/maestre/Proyectos/world-imaginer-voxel`, run `git merge --no-ff sp7d/lane-ci` with message `merge: sp7d/lane-ci, CI selection and trials (SP7d MP1)` and the two trailers. The water lane does not edit the CI lane's files (Lanes, "Shared files until MP1"), so a conflict means a lane broke that rule: the controller resolves it and records a ruling.
- [ ] **Step 2: Full H and G at the merge.** Check `free -m` ≥ 6,000 MB, then run H `sh -c 'npm run typecheck && npm test'`, then G and `git diff --exit-code HEAD -- test/goldens.json`. PASS: every failure is an open conditional known-red (Global Constraints) and the goldens diff is empty.
- [ ] **Step 3: Compare with the selections since MP0.** For each failure in Step 2 that is not an open known-red, find the water task whose commit introduced it. To do that, run the failing file alone at each water commit `c` (`git log --first-parent --format=%H <MP0 sha>..HEAD`), each in a detached worktree `d=$(mktemp -d /tmp/wiv-mp1-XXXX); git worktree add --detach "$d" <c>`, removed with `git worktree remove "$d"`. Then read that commit's selection with `(cd "$d" && node test/tools/select.ts --base <c>^ --json)`. A file the selection did not list is a **map bug** (§5.3): record a ruling, fix the map (a separate commit, which itself selects everything because the map modules are global triggers), and re-run the affected tasks' selections. A file the selection listed is the owning task's own failure and is sent back to that task.
- [ ] **Step 4: Full cold pair.** Run `git push origin sp7d/water-simple-measure`. Before each of two runs, delete the ref's caches (`gh cache list --ref refs/heads/sp7d/water-simple-measure --key regions- --limit 100`, then `gh cache delete <id>`) and run `gh workflow run ci.yml --ref sp7d/water-simple-measure -f full=true`. Record each run's job table (`gh run view <id> --json jobs`), its wall and its 20 jobs. A wall over 6:00 is recorded, not a stop (§7.2). It sends levers B/D and C back for another round (a Task 11b in a re-created CI worktree) while the water tasks continue. The stop is Task 27's exit pair.
- [ ] **Step 5: Selected cold pair.** The next water task's commit is sim-only. After the controller pushes it, its run is the selected cold run #1, with the ref's caches deleted before the push. Delete them again and run `gh run rerun <id>` for #2. Record both job tables, the selected matrices (the `changes` job's outputs `selected_unit`, `selected_fast`, `selected_quick`) and the walls against §7.2's estimate of about 5:00-5:30.
- [ ] **Step 6: Confirm the tier rule** (Global Constraints, "The SDD tier rule", from Task 13). Record "tiers in force from <sha>" or the map-bug rulings in the SP7d spec. Commit `git add docs/superpowers/specs/2026-12-15-sp7d-water-simple-measure-design.md` with message `docs(sp7d): MP1, CI cold pairs and the switch to the tiers (spec §5.3, §7.2)`, and push.
- [ ] **Step 7: Remove the CI worktree:** `git worktree remove /home/maestre/Proyectos/wiv-sp7d-ci`. The branch stays.

### Task 13: R-A′ in `permanence.ts` + `simLimits.ts`; units (§10.3)

**Lane:** water, main tree, `sp7d/water-simple-measure`. **Depends on:** 10. Spec §9.1, D11, D13, D14, D15 (the reference's R-A′ in lockstep); §10.3's R-A′ units.

**Files:**
- Create: `src/sim/simLimits.ts`.
- Modify: `src/sim/permanence.ts`:
  - `PermanenceStats` (:107-135) gains two fields, and `componentsAtBound` (:126-127) is reworded.
  - In the open component's BFS (`searchRun`, :619-646), the component's x/z bounding box is tracked from each popped voxel's world x and z while `!sAtBound`. Four new `s`-prefixed variables join `sJoined`/`sAtBound` in the resumable search state (:547-560) and are reset where those are (:688-689).
  - The marking (:647-662) uses `bodyPermanent`, and the stats are counted by first reason.
  - The module comment's connection-search bullet (:12-19) is updated.
- Modify the master M:158 (`… (SP5a) editLimits.ts (SP7d)   L2` → `… (SP5a) simLimits.ts editLimits.ts (SP7d)   L2`) and MST:5525-5531 (the expected entry and the file list gain `simLimits.ts`), as Task 2 did for `editLimits.ts`.
- Modify `test/arch/impactMap.test.ts`: `LEAVES` gains `'src/sim/simLimits.ts': []` (Task 18's `protocol.ts` value-imports it).
- Modify: `test/unit/permanence.test.ts`: `NO_SEARCH` (:137-140) and the tests at :394, :489, :510 and :751 (its cave part, :779-787) are rewritten; new units are added.
- Modify `test/harness/permanenceRef.ts` (R-A′ in lockstep, spec D15; written independently from D11's text, importing `PERMANENT_BODY_VOXELS` from `src/sim/simLimits.ts` only, nothing from `src/sim/permanence.ts`):
  - The window search (:244-320) gains the > 1,000 count (`tail > PERMANENT_BODY_VOXELS`) and R-A′'s footprint over the component's region-local x/z min and max (region-local and world x differ by 16·`cx0`, so ⌊min/16⌋ is preserved).
  - The ring test (:277) makes a component permanent: the marking (`if (isJoined)`, :293) becomes joined, at the ring, over 1,000 voxels or outside the footprint. `componentsAtBound` (:306) still counts the unjoined components at the ring.
  - The module comment's tagged-water bullet (:14-19) is updated.
- Modify `test/unit/fluidStep.test.ts`: the four-column-cave block (:1295-1379, inside the describe opened at :1142: its helpers `fourColumnCave` and `openFourColumnCaveAt` and the two tests at :1358 and :1372) is replaced, and a module-level helper `within12` is added (Task 16 reuses it).
- Test: `test/unit/permanence.test.ts`, `test/unit/fluidStep.test.ts`; A2's four `permanence*` parts through the selected `test/metrics/caves.metric.ts` (fast).

> **Known reds (ruled by the controller, 2026-12-15; Global Constraints).** The A2 reference and the four-column-cave unit test move with the runtime (spec D15, "the A2 reference moves in lockstep"): this task carries the reference's count, footprint and ring and `fluidStep.test.ts`' four-column cave, and Task 14 carries the reference's lake path, so A2's four `permanence*` parts and `fluidStep.test.ts` read green here. The only checks that may read red from this task are Global Constraints' conditional ones: the bench flood pose (`test/unit/bench.test.ts:4794`, until Task 21), and DT1's reload check (until Task 22) and F2's tests (until Task 21) only if they actually turn red.

**Interfaces:** Produces:
- `export const PERMANENT_BODY_VOXELS = 1000; export const GATHER_RADIUS = 2; export const GATHER_MAX_VOXELS = 8;` in `src/sim/simLimits.ts`, which has no imports.
- In `permanence.ts`:
  - `export function footprintFitsAxis(min: number, max: number): boolean` (Global Constraints' rule).
  - `export interface BodyFacts { readonly joined: boolean; readonly atBound: boolean; readonly voxels: number; readonly minX: number; readonly maxX: number; readonly minZ: number; readonly maxZ: number }`.
  - `export function bodyPermanent(b: BodyFacts): boolean`, which is `joined || atBound || voxels > PERMANENT_BODY_VOXELS || !footprintFitsAxis(minX, maxX) || !footprintFitsAxis(minZ, maxZ)`.
  - `PermanenceStats` gains `componentsBySize: number` and `componentsByFootprint: number`. Each component is counted under its first reason, in the order joined, bound, size, footprint. `componentsAtBound` keeps its name and now counts the unjoined components made permanent by the bound.
- In `test/harness/permanenceRef.ts`: no new export; a tagged component is reference-permanent when joined, at its window's ring, over `PERMANENT_BODY_VOXELS` voxels or outside R-A′'s footprint, so `protoPermanent`, `withheld` and A2's four `permanence*` parts follow the runtime.
- In `test/unit/fluidStep.test.ts`: `within12(w: SimWorld, x0: number, z0: number): void` at module level (Task 16 reuses it).

- [ ] **Step 1: Write the failing tests** in `test/unit/permanence.test.ts`. Update `NO_SEARCH` with `componentsBySize: 0, componentsByFootprint: 0`, and add a describe `'rule R-A′ (SP7d spec §9.1, D11)'`. A footprint fits per axis when, with a = ⌊min/16⌋, min and max lie in column a, or max lies in column a + 1 with min ≥ 16a + 1 and max ≤ 16a + 30 (§9.1):
  ```ts
  test('simLimits holds SP7d\'s constants and imports nothing (D13)', () => {
    expect([PERMANENT_BODY_VOXELS, GATHER_RADIUS, GATHER_MAX_VOXELS]).toEqual([1000, 2, 8]);
    expect(readFileSync(new URL('../../src/sim/simLimits.ts', import.meta.url), 'utf8')).not.toMatch(/^import /m);
  });
  test('footprintFitsAxis: one column, or two with min ≥ 16a + 1 and max ≤ 16a + 30', () => {
    const fits: Array<[number, number, boolean]> = [[0, 15, true], [16, 31, true], [5, 5, true], [1, 30, true], [1, 31, false],
      [0, 16, false], [0, 30, false], [17, 46, true], [17, 47, false], [-15, 14, true], [-16, 14, false]];
    for (const [min, max, want] of fits) expect(footprintFitsAxis(min, max), `${min} … ${max}`).toBe(want);
  });
  test('bodyPermanent: joined, at the bound, over 1,000 voxels or outside the footprint', () => {
    const fit = { joined: false, atBound: false, voxels: 1000, minX: 1, maxX: 30, minZ: 3, maxZ: 3 };
    expect(bodyPermanent(fit)).toBe(false);
    expect(bodyPermanent({ ...fit, voxels: 1001 })).toBe(true);
    expect(bodyPermanent({ ...fit, joined: true })).toBe(true);
    expect(bodyPermanent({ ...fit, atBound: true })).toBe(true);
    expect(bodyPermanent({ ...fit, maxX: 31 })).toBe(true);
    expect(bodyPermanent({ ...fit, minZ: 0, maxZ: 16 })).toBe(true);
  });
  test('a body of 1,000 voxels that fits is finite; 1,001 is permanent (by size)', () => {
    const cube = () => { const w = fakeWorld(); for (let y = 30; y <= 39; y++) for (let z = 3; z <= 12; z++) w.row(3, 12, y, z, true); return w; };
    const p = createPermanence(cube().inputs);
    expect(p.classOf(3, 30, 3)).toBe(CLASS_FINITE);
    expect(p.stats).toMatchObject({ components: 1, componentsBySize: 0, componentsByFootprint: 0 });
    const q = createPermanence(cube().row(3, 3, 40, 3, true).inputs);
    expect(q.classOf(3, 30, 3)).toBe(CLASS_PERMANENT);
    expect(q.classOf(3, 40, 3)).toBe(CLASS_PERMANENT);
    expect(q.stats).toMatchObject({ components: 1, componentsAtBound: 0, componentsBySize: 1 });
  });
  test('footprints: 30 wide fits (x 1 … 30), 31 wide does not (x 1 … 31); each column\'s search agrees', () => {
    const p = createPermanence(fakeWorld().row(1, 30, 40, 8, true).inputs);
    expect([p.classOf(1, 40, 8), p.classOf(30, 40, 8)]).toEqual([CLASS_FINITE, CLASS_FINITE]);
    expect(p.stats).toMatchObject({ searches: 2, componentsAtBound: 0, componentsByFootprint: 0 });
    const q = createPermanence(fakeWorld().row(1, 31, 40, 8, true).inputs);
    // Column 0's window ends at x 31 (its ring): the bound. Column 1's (x 0 … 47) holds it whole: the footprint.
    expect([q.classOf(1, 40, 8), q.classOf(31, 40, 8)]).toEqual([CLASS_PERMANENT, CLASS_PERMANENT]);
    expect(q.stats).toMatchObject({ searches: 2, componentsAtBound: 1, componentsByFootprint: 1 });
  });
  test('one column 16 wide fits; two columns starting at 16a do not', () => {
    expect(createPermanence(fakeWorld().row(0, 15, 40, 8, true).inputs).classOf(0, 40, 8)).toBe(CLASS_FINITE);
    const q = createPermanence(fakeWorld().row(0, 16, 40, 8, true).inputs);
    expect([q.classOf(0, 40, 8), q.classOf(16, 40, 8)]).toEqual([CLASS_PERMANENT, CLASS_PERMANENT]);
    expect(q.stats).toMatchObject({ componentsByFootprint: 1, componentsAtBound: 1 });
  });
  test('a thin tube longer than 30 blocks is permanent wherever it is touched', () => {
    const p = createPermanence(fakeWorld().row(1, 40, 40, 8, true).inputs);
    for (const x of [1, 20, 40]) expect(p.classOf(x, 40, 8), `x ${x}`).toBe(CLASS_PERMANENT);
  });
  ```
  In `test/unit/fluidStep.test.ts`, add at module level (a flow is "within 12 blocks" when every voxel whose value differs from its generated value lies within horizontal Manhattan distance 12 of the broken voxel; the cap 12, `CAP`, `permanence.ts:225`):
  ```ts
  const within12 = (w: SimWorld, x0: number, z0: number): void => {
    for (const [x, y, z] of band(w)) if (w.value(x, y, z) !== w.generated(x, y, z)) expect(Math.abs(x - x0) + Math.abs(z - z0), `${x},${y},${z}`).toBeLessThanOrEqual(12);
  };
  ```
  and replace the two four-column-cave tests (:1358, :1372) with one test, rewriting their helpers (:1295-1356) in place inside the describe **(plan: the local `fourColumnCave` is renamed `fourColumnCaveWorld`, so it does not shadow the `fourColumnCave` scenario Task 16 imports at module level)**: `'the four-column cave is permanent end to end; opened at x 31 or x 63 the tube stays full and the flow stays within 12 blocks (SP7d D11)'`. It runs the rewritten `openFourColumnCaveAt`'s world with `classify` over the sea sample for `at` ∈ {31, 63} and asserts every tube voxel `CLASS_PERMANENT`, the tube and the sea equal to generated at rest, `within12(w, at, 8)`, `s.missing` 0 and `finiteEighths() + absorbed` conserved.
  Rewrite four existing tests. `'a bound hit is finite and counted'` (:394) becomes `'a bound hit is permanent and counted (SP7d D11)'`, with `classOf(4, 40, 8)` `CLASS_PERMANENT` and the same stats (`componentsAtBound: 1`, `searchVisits: 28`, `classified: 12`). The four-column-cave tests (:489, :510) get `want` all `CLASS_PERMANENT` in each of the 24 orders, with the stats unchanged (`searches: 4, components: 4, componentsAtBound: 3`: column 0 is joined, columns 1-3 are bound hits). The prepare test's cave part (:786-787) gets `CLASS_PERMANENT` for x 16 … 31.
- [ ] **Step 2: Run, expect FAIL.** `npx vitest run --project unit test/unit/permanence.test.ts` fails on "Cannot find module '../../src/sim/simLimits'" and then on the rewritten classes (`CLASS_FINITE` received). `npx vitest run --project unit test/unit/fluidStep.test.ts -t 'four-column'` fails on the tube's class (`CLASS_FINITE` received for x ≥ 16).
- [ ] **Step 3: Implement.** Create `simLimits.ts`. Then implement `footprintFitsAxis`, `bodyPermanent` and the two stats in `permanence.ts`. At the marking (:657), `if (sJoined)` becomes `if (bodyPermanent({ joined: sJoined, atBound: sAtBound, voxels: sTail - sStart, minX, maxX, minZ, maxZ }))`, with the stats counted by first reason (:660-661). The bounding box is plain arithmetic on popped voxels and needs no new reads (§9.1). Reword `connectSearchAtBound`'s meaning in the module comment to "a share made permanent by the bound" (§9.1, §10.1). Then the reference's hunks (Files, `permanenceRef.ts`), written from D11's text without reading the runtime's.
- [ ] **Step 4: Run, expect PASS** with Step 2's two commands. Then check `free -m` ≥ 6,000 MB and run H `npx vitest run --project metrics-fast test/metrics/caves.metric.ts -t '^(?:A2)\b' --maxWorkers=2` → A2's four `permanence*` parts read 0.
- [ ] **Step 5: Verify (tier rule, from Task 13).** Run `node test/tools/select.ts --base $(git rev-parse HEAD)` before committing. Then run each printed `H` line under H, one at a time with `free -m` ≥ 6,000 MB before each. Run any printed `G` line, followed by `git diff --exit-code HEAD -- test/goldens.json`. No QUICK line is needed. PASS: every command exits 0 except the conditional known-reds this task turns red (Global Constraints: the bench flood pose; DT1's reload check and F2's tests only if they actually fail). Any other failure is a FAIL.
- [ ] **Step 6: Commit** (trailers per Global Constraints): `git add src/sim/simLimits.ts src/sim/permanence.ts test/unit/permanence.test.ts test/harness/permanenceRef.ts test/unit/fluidStep.test.ts docs/superpowers/specs/2026-09-26-architecture-design.md test/arch/masterSpec.test.ts test/arch/impactMap.test.ts`. Message: `feat(sim): R-A′, a body over 1,000 voxels or past its windows is permanent; the A2 reference in lockstep (SP7d §9.1, D11, D13, D15)`, whose body names the known-reds it leaves (bench flood pose → 21; DT1 → 22 and F2 → 21 only if they turned red).

### Task 14: The shared path (lake water) + rule 2's seeds; units

**Lane:** water. **Depends on:** 13. Spec §9.2, D12, D15 (the reference's lake path in lockstep) (D12 amends S7c §2.3's "Sea or river water is a target, never a path", S7c:327, and S7c §10's "a lake resting on permanent water drains", S7c:605); Review Focus 5.

**Files:**
- Modify `src/sim/permanence.ts`:
  - `ruleOne` (:403-410): untagged non-spring water under a lake corner (:409) returns `TAGGED`, so the search classifies it.
  - `taggedAt` (:523-526) becomes the search path: tagged proto water, or lake water. Lake water is untagged proto water, not a spring (`SPRING_OUTLET < 0`), whose corner in its own column's sample has `lakeMask` 1, read from `winSamples` exactly as `openWater` reads them (:514-520).
  - `holdsTagged` (:529-545) takes C's sample and also returns true for a section holding lake water.
  - The seed scan's section skip (:670) skips a section with cave byte 0 only when C's sample has no lake corner (**(plan)**: one flag per column, `lakeMask` 1 at any lattice point of its sample).
  - Rule 2's seeds (:1011-1024) are unchanged in code: a big lake's sources now classify permanent through `protoClass`.
  - The module comment's rule 1 and connection-search bullets (:6-19) are updated.
- Modify `test/unit/permanence.test.ts`: the tests at :179, :224 (its lake part, :236-240) and :361 are rewritten; new units are added.
- Modify `test/harness/permanenceRef.ts` (the lake path in lockstep, spec D15; independent of `src/sim/permanence.ts`):
  - The `lake` bitset becomes a path (:203). A column holding tagged *or* lake water runs the window search (`hasTagged`, :159-160, :195, :251): its seeds and path are tagged ∪ lake, and its target is open water.
  - `taggedPerm` holds the class of tagged and lake water alike. `protoPermanent` (:326-330) answers lake water from it.
  - `withheld` (:331) becomes "the voxel's body is reference-finite": `(tagged || lake) && !perm`.
  - The module comment's untagged and tagged bullets (:5-19): a lake is a path, classed with its body.
- Modify `test/unit/water.test.ts` only if its lake case moves: the test at :694 (the side-by-side springs read by their corner) imports the reference and is in this task's selection. Its pair under a lake corner stays reference-finite and withheld unless its D12 body is now joined or over 1,000 voxels. If it fails for that reason, its two lake-case expectations become `ref.protoPermanent(k) === !ref.withheld(k)`, with the body's reason in a comment.
- Test: `test/unit/permanence.test.ts`; A2's `permanenceSea` (lake corners) through the selected `test/metrics/caves.metric.ts` (fast).

**Interfaces:** Consumes `bodyPermanent`, `PERMANENT_BODY_VOXELS`. Produces no new export. `classOf` answers lake water by the search (permanent or finite by `bodyPermanent`). The reference classes lake water by its body as the runtime does (the window search over tagged ∪ lake), so A2's four `permanence*` parts stay 0.

- [ ] **Step 1: Write the failing tests** (`test/unit/permanence.test.ts`):
  ```ts
  // :361 rewritten (same world: A tagged x 12 … 15, the lake x 16 … 17, B tagged x 18 … 19, the sea x 20 … 22; y 40, z 8)
  test('a lake is a path, never a target (SP7d D12): a cave joined to the sea through a lake is permanent', () => {
    expect(p.classOf(12, 40, 8), 'A, joined through the lake').toBe(CLASS_PERMANENT);
    expect(p.classOf(16, 40, 8), 'the lake').toBe(CLASS_PERMANENT);
    expect(p.classOf(18, 40, 8), 'B').toBe(CLASS_PERMANENT);
    expect(p.stats).toMatchObject({ searches: 2, components: 2, componentsAtBound: 0 });
  });
  // :179 rewritten: the corner still decides open water; lake water joined to it through lake water is permanent
  test('the nearest quart corner decides open water; lake water beside it is one body with it (SP7d D12)', () => {
    expect([p.openWater(1, 66, 0), p.openWater(3, 66, 0), p.openWater(2, 66, 0)]).toEqual([false, true, false]);
    expect([p.classOf(1, 66, 0), p.classOf(2, 66, 0), p.classOf(3, 66, 0)]).toEqual([CLASS_PERMANENT, CLASS_PERMANENT, CLASS_PERMANENT]);
  });
  // :236-240's lake part: a finite lake class is cached; the search read the 3 × 3's samples
  expect(lake.calls).toEqual({ proto: 9, generated: 0, sample: 9 });
  test('a lake of at most 1,000 voxels that fits its footprint is finite (lakeRimWorld: 432 voxels, one column)', () => {
    expect(lakeRimWorld().classOf(24, 32, 24)).toBe(CLASS_FINITE);
  });
  test('a lake over 1,000 voxels is permanent', () => {
    // 11 × 11 × 9 = 1,089 untagged sources, x, z 2 … 12, y 40 … 48, under column (0, 0)'s lake corners
    const p = createPermanence(bigLake().inputs);
    expect(p.classOf(2, 40, 2)).toBe(CLASS_PERMANENT);
    expect(p.stats).toMatchObject({ searches: 1, components: 1, componentsBySize: 1 });
  });
  test('a lake on a flooded cave is one body with one class', () => {
    // a tagged 10 × 10 × 10 cave (x, z 3 … 12, y 30 … 39) under lake corners: alone, 1,000 voxels, finite
    expect(createPermanence(caveCube().inputs).classOf(3, 30, 3)).toBe(CLASS_FINITE);
    // with one untagged lake voxel on top at (3, 40, 3): 1,001 voxels, both permanent
    const q = createPermanence(caveCube().row(3, 3, 40, 3, false).inputs);
    expect([q.classOf(3, 40, 3), q.classOf(3, 30, 3)]).toEqual([CLASS_PERMANENT, CLASS_PERMANENT]);
  });
  test('Review Focus 5: a big lake\'s first touch with a window column missing gives CLASS_MISSING and marks nothing; once the column arrives the lake is permanent', () => {
    const w = bigLake();
    const p = createPermanence(w.inputs);
    w.dropProto(1, 1);
    expect(p.classOf(2, 40, 2)).toBe(CLASS_MISSING);
    expect(p.stats).toMatchObject({ searches: 0, classified: 0 });
    w.restoreProto(1, 1);
    expect(p.classOf(2, 40, 2)).toBe(CLASS_PERMANENT);
    expect(p.classOf(12, 48, 12), 'the lake stays permanent').toBe(CLASS_PERMANENT);
  });
  ```
  In the rule-2 describe (:593), add a test for a big lake's spill. A pit of untagged sources dug into the plane, x, z 2 … 13, is built in `fiveByFive(80, 15, STONE_BELOW(89))`. With seven layers (y 84 … 90, 12 × 12 × 7 = 1,008 sources) and `w.generate()`, its spill onto the plane at y 90 (in C: x 0 … 1 and 14 … 15) feeds out:
  ```ts
  test('rule 2\'s seeds from a big lake: its spill is permanent where the derived byte equals the generated byte (SP7d D12)', () => {
    const big = pit(84);   // 1,008 sources
    for (const [x, y, z] of flowsOfC(big)) expect(classify(big, LAKE).classOf(x, y, z), `${x},${y},${z}`).toBe(CLASS_PERMANENT);
    const small = pit(85); // y 85 … 90: 864 sources
    for (const [x, y, z] of flowsOfC(small)) expect(classify(small, LAKE).classOf(x, y, z), `${x},${y},${z}`).toBe(CLASS_FINITE);
  });
  ```
  `bigLake()`, `caveCube()` and `pit(y0)` are local builders. `bigLake()` is a `fakeWorld()` with `sample(0, 0, handSample(0, 0, 1, 70))` and `row(2, 12, y, z, false)` for y 40 … 48 and z 2 … 12. `caveCube()` uses the same sample with tagged rows x 3 … 12. Keep these tests unchanged: "untagged water under a lake's corner is finite" (:167, now through the search: one voxel, not joined), "two open sides" (:155), and the rule-2 tests "a lake's spill is finite" (:663: a 4 × 4 pond, 16 voxels) and "a voxel fed by a spring and fuller from a lake's spill" (:684). They must still pass.
- [ ] **Step 2: Run, expect FAIL.** `npx vitest run --project unit test/unit/permanence.test.ts` fails with `CLASS_FINITE` received for the lake path and size cases, and `sample: 1` received.
- [ ] **Step 3: Implement** (Files): the runtime first, then the reference's lake path, written from D12's text without reading the runtime's.
- [ ] **Step 4: Run, expect PASS** with the same command. Then check `free -m` ≥ 6,000 MB and run H `npx vitest run --project metrics-fast test/metrics/caves.metric.ts -t '^(?:A2)\b' --maxWorkers=2` → A2's four `permanence*` parts read 0 (`permanenceSea` over the lake corners included).
- [ ] **Step 5: Verify** as in Task 13, Step 5. PASS: exit 0 except the open conditional known-reds (Global Constraints).
- [ ] **Step 6: Commit:** `git add src/sim/permanence.ts test/unit/permanence.test.ts test/harness/permanenceRef.ts`, plus `test/unit/water.test.ts` if its lake case was rewritten (Files). Message: `feat(sim): lake and cave water share one search path; the A2 reference in lockstep (SP7d §9.2, D12, D15)`, naming the open known-reds.

### Task 15: A2 re-read; `farSeaCaveShare` gated 0 (the reference's global flood and counts)

**Lane:** water. **Depends on:** 14. Spec §9.2 ("Side effect"), §10.1's A2 rows, D15; §13's thresholds. The reference's R-A′ count, footprint and ring are Task 13's and its lake path Task 14's (the controller's ruling, 2026-12-15); this task keeps the rest.

**Files:**
- Modify `test/harness/permanenceRef.ts` (as Tasks 13-14 left it):
  - The module comment's global-flood bullet (:23-24).
  - The global flood (:210-242) also walks lake water **(plan: the same path as the windows, so `farSeaCaveShare` reads what D12 makes the classes)**.
  - The window search counts each counted component under its first reason (joined, bound, size, footprint), as the runtime's stats do.
  - `PermanenceReference` (:68-91) and `PermanenceRegionCounts` (:39-62) gain `componentsBySize` and `componentsByFootprint`, which `permanenceRegionCounts` (:355-410) copies.
  - `permanenceParts` (:412-432): `farSeaCaveShare` reads 0 when `taggedFinite` is 0.
- Modify `test/metrics/caves.metric.ts`: after the permanence `metricTest` (:1040-1048), add the `farSeaCaveShare` `metricTest` and a `permanenceParts` empty-population test. The recorded file (:1058-1075) gains `componentsBySize`, `componentsByFootprint`.
- Modify `test/thresholds.ts` (A2, :182-186: comment and row) and `test/thresholds.lock.json`.
- Modify the SP7d spec (`### Water (Tasks 13-24)`: A2's re-read; `## Threshold log`).
- Test: `test/metrics/caves.metric.ts` (fast and quick).

**Interfaces:** Consumes the reference as Tasks 13-14 left it (R-A′ and the lake path; `PERMANENT_BODY_VOXELS` from `src/sim/simLimits.ts` only, nothing from `src/sim/permanence.ts`). Produces:
- `PermanenceRegionCounts` gains `componentsBySize: number`, `componentsByFootprint: number`.
- `permanenceParts(...).farSeaCaveShare` reads 0 when `taggedFinite` is 0 **(plan: an empty population reads 0, since no finite tagged water is joined)**.
- `THRESHOLDS.A2.farSeaCaveShare` `{ max: 0, activeFrom: 'SP7d', tiers: ['quick', 'full'] }`.
- `metricTest('A2', ['farSeaCaveShare'], …, 900_000, { outName: 'A2.farSeaCave' })`.
- The four `permanence*` parts still read 0.
- Log line: `- <date> — SP7d Task 15: A2 farSeaCaveShare max 0 added at 'SP7d', quick and full (TIGHTEN, spec §9.2: 0 by construction under R-A′).`

- [ ] **Step 1: Write the failing tests** (`test/metrics/caves.metric.ts`, after :1048):
  ```ts
  test('A2: permanenceParts reads farSeaCaveShare 0 with no finite tagged water (SP7d plan: an empty population joins nothing)', () => {
    expect(permanenceParts([]).farSeaCaveShare).toBe(0);
  });
  // A2's farSeaCaveShare (SP7d spec §9.2, D15): tagged water the reference classes finite whose body the global flood joins
  // to open water, over that water; 0 by construction under R-A′, gated 0 on quick and full.
  metricTest('A2', ['farSeaCaveShare'], async () => {
    const p = permanenceParts((await measuredRegions()).filter((m) => m.permanence !== null).map((m) => m.permanence!));
    return { farSeaCaveShare: p.farSeaCaveShare, taggedFinite: p.taggedFinite };
  }, 900_000, { outName: 'A2.farSeaCave' });
  ```
- [ ] **Step 2: Run, expect FAIL.** Check `free -m` ≥ 6,000 MB, then run H `npx vitest run --project metrics-fast test/metrics/caves.metric.ts -t '^(?:A2)\b' --maxWorkers=2`. It fails on the A2 part with no `THRESHOLDS` row and on `farSeaCaveShare` NaN; the four `permanence*` parts already read 0 (Tasks 13-14).
- [ ] **Step 3: Implement the reference's remaining hunks** (Files, `permanenceRef.ts`). Then add the row `farSeaCaveShare: { max: 0, activeFrom: 'SP7d', tiers: ['quick', 'full'] }` and its comment sentence to `test/thresholds.ts` A2: "SP7d spec §9.2 (Task 15): `farSeaCaveShare` gated 0 on quick and full (0 by construction under R-A′; an empty population reads 0); `connectSearchAtBound` reads the components made permanent by the bound." Run `npm run test:accept-thresholds` and add the log line to the SP7d spec's `## Threshold log`.
- [ ] **Step 4: Run, expect PASS** with Step 2's command: all four `permanence*` parts read 0, and `farSeaCaveShare` reads 0 (recorded, not gated, on fast).
- [ ] **Step 5: Verify** with the tier rule. Run `node test/tools/select.ts --base $(git rev-parse HEAD)` and its printed `H` and `G` lines, as in Task 13, Step 5. This task changes A2's definition and adds a bound, so also run the printed `QUICK` line for `test/metrics/caves.metric.ts`, at `--maxWorkers=2` (the caves rule). PASS: exit 0 except the open conditional known-reds (Global Constraints), and on quick A2's `permanence*` and `farSeaCaveShare` read 0. Record A2's re-read in `### Water` from `.out/A2.permanence.json`, `.out/A2.farSeaCave.json` and `.out/A2.permanence.recorded.<group>.json`: the four parts, `farSeaCaveShare`, `connectSearchAtBound`, `componentsBySize`, `componentsByFootprint`, the flow classes, `searches` and `visitsMax`.
- [ ] **Step 6: Commit:** `git add test/harness/permanenceRef.ts test/metrics/caves.metric.ts test/thresholds.ts test/thresholds.lock.json docs/superpowers/specs/2026-12-15-sp7d-water-simple-measure-design.md`. Message: `test(sp7d): A2 re-read under R-A′; farSeaCaveShare gated 0 (spec §9.2, D15)`.

### Task 16: Fixtures: `lakeRimWide` as player water, `fourColumnCave`, `lakeBySea`, `bigLakeRim`; F1 re-read

**Lane:** water. **Depends on:** 15. Spec §10.1 (F1 rows), §10.2, D1, D2, D11.

**Files:**
- Modify `test/harness/simScenarios.ts`:
  - `lakeRimWide` (:186-206): it generates the world without the lake (no `setFluid`). The 60 × 12 × 3 lake (x 18 … 77, z 18 … 29, y 30 … 32) is written as current values `(AIR << 8) | WATER_SOURCE | FLUID_FINITE` with `w.write`, and `classify` is dropped (bit 7 makes it finite whatever `classOf` says). Its doc says "player water (bit 7), so the tilt beyond the gap column's 3 × 3 is still tested (SP7d §10.2)".
  - `fourColumnCave` (:232-255): its doc and expectation become "the tube permanent end to end (joined at column 0; 64 blocks long, past R-A′'s footprint); the break at (63, 54, 8) lets out a flow of at most 12 blocks".
  - `lakeBySea` (:256-269): its doc becomes "finite (player) water on permanent water (generated water can no longer produce it: one body, D12)". Its explicit classes are unchanged.
  - `bigLakeRim` is new, after `lakeRimWide`.
  - `REST_FIXTURES` (:325-328) appends `bigLakeRim`.
- Modify `test/unit/fluidStep.test.ts`: new units are added (its four-column-cave block is Task 13's).
- Modify `test/metrics/fluidSim.metric.ts`: the `REST_FIXTURES` name pin (:250-253) appends `'bigLakeRim'`. The F1 re-read is recorded.
- Modify the SP7d spec (`### Water`: F1's re-read, `restTicks`' new max and the fixture whose rest it is).
- Test: `test/unit/fluidStep.test.ts`, `test/metrics/fluidSim.metric.ts`.

**Interfaces:** Produces `export function bigLakeRim(): SimScenario`: a lake over 1,000 voxels classified by `classify(uniformSample({ lakeMask: 1, … }))`, with edit steps `[[rim broken], [rim re-plugged]]` and `meta.box`, added to `REST_FIXTURES`. **(plan)** It is built as `lakeRimWorld` (`test/harness/simWorld.ts:377-389`):
- a box of x 0 … 63, z 0 … 47, y 22 … 34, stone up to y 25;
- for x ≤ 32, stone up to y 32, holding a 15 × 15 × 5 lake of proto sources (x, z 17 … 31, y 28 … 32: 1,125 voxels, all in column (1, 1), so permanent by size alone);
- its east rim at x 32; the valley floor at y 25 for x 33 … 44, z 17 … 31; walls up to y 34 elsewhere;
- every column the lake, the rim and the valley touch has its 3 × 3 inside the box (no `missing`);
- `classOf = w.classify(uniformSample({ lakeMask: 1, surfaceWaterLevel: 32 }))`;
- edits `[[breakAt(32, 32, 24)], [placeStone(32, 32, 24, AIR << 8)]]`, `meta: { gapY: 32, box: bandOf(w) }`.

- [ ] **Step 1: Write the failing tests** (`test/unit/fluidStep.test.ts`, a describe `'SP7d fixtures (spec §10.2)'` importing `runScenario`, `bigLakeRim`, `fourColumnCave`, `lakeRimWide` from `'../harness/simScenarios'`; `within12` is Task 13's module-level helper):
  ```ts
  test('bigLakeRim: a lake over 1,000 voxels is permanent; its rim broken lets out a flow of at most 12 blocks and the lake stays full', () => {
    const s = bigLakeRim();
    expect(s.world.classOf(24, 30, 24)).toBe(CLASS_PERMANENT);
    const r = runScenario({ ...s, edits: [s.edits[0]!] }, 20_000);
    expect(r.atRest).toBe(true);
    expect(r.missing).toBe(0);
    within12(s.world, 32, 24);
    for (let y = 28; y <= 32; y++) for (let z = 17; z <= 31; z++) for (let x = 17; x <= 31; x++) expect(s.world.value(x, y, z), `${x},${y},${z}`).toBe(s.world.generated(x, y, z));
  });
  test('bigLakeRim: re-plugged, the flow pulls back: every voxel equals its generated value with no entry', () => {
    const s = bigLakeRim();
    expect(runScenario(s, 20_000).atRest).toBe(true);
    expectGenerated(s.world);
  });
  test('fourColumnCave: permanent end to end; the break at (63, 54, 8) lets out a flow of at most 12 blocks and the tube stays full', () => {
    const s = fourColumnCave();
    for (let x = 0; x <= 63; x++) expect(s.world.classOf(x, 55, 8), `x ${x}`).toBe(CLASS_PERMANENT);
    expect(runScenario(s, 20_000).atRest).toBe(true);
    within12(s.world, 63, 8);
    for (let x = 0; x <= 63; x++) expect(s.world.value(x, 55, 8), `x ${x}`).toBe(s.world.generated(x, 55, 8));
  });
  test('lakeRimWide (player water): the lake drains inside the gap column\'s 3 × 3 and keeps the 1/8-per-block tilt beyond it', () => {
    const s = lakeRimWide();
    expect(fluidFinite(s.world.value(24, 32, 24) & 0xFF)).toBe(true);
    expect(runScenario(s, 20_000).atRest).toBe(true);
    for (let z = 18; z <= 29; z++) {
      for (let x = 18; x <= 47; x++) expect(eighthsAt(s.world, x, 32, z), `inside at ${x},${z}`).toBeLessThanOrEqual(1);
      for (let x = 48; x <= 77; x++) expect(eighthsAt(s.world, x, 32, z) - eighthsAt(s.world, x - 1, 32, z), `the tilt at ${x},${z}`).toBeLessThanOrEqual(1);
    }
    expect(eighthsAt(s.world, 77, 32, 24), 'the far end still full').toBe(8);
  });
  ```
- [ ] **Step 2: Run, expect FAIL.** `npx vitest run --project unit test/unit/fluidStep.test.ts -t 'SP7d fixtures'` fails on `bigLakeRim is not a function` and the `lakeRimWide` bit-7 check.
- [ ] **Step 3: Implement** (Files).
- [ ] **Step 4: Run, expect PASS** with the same command.
- [ ] **Step 5: Verify** with the tier rule (Task 13, Step 5). The fixtures are F1's inputs (a definition change), so also run the printed `QUICK` line for `test/metrics/fluidSim.metric.ts`. PASS: exit 0 except the known-reds still open (F2's, if they fire, are Task 21's), with F1's five parts within their bounds (`restTicks` ≤ 20,000, `volumeDrift` 0, `returnMismatch` 0) and F1 recorded's `missing` `{}`. Record the F1 re-read in `### Water`: `perFixture` from `.out/F1.recorded.json`, the new max `restTicks` and its fixture (was `lakeRimWide` 8,178, S7c:1277).
- [ ] **Step 6: Commit:** `git add test/harness/simScenarios.ts test/unit/fluidStep.test.ts test/metrics/fluidSim.metric.ts docs/superpowers/specs/2026-12-15-sp7d-water-simple-measure-design.md`. Message: `test(sp7d): fixtures under R-A′, a big lake that stays full (spec §10.2, D1, D2)`, naming the known-reds still open.

### Task 17: The stall fix b1 + shore fixture + the updated unit test

**Lane:** water. **Depends on:** 16. Spec §9.4 (the code, verbatim), D6, D24; Review Focus 3.

**Files:**
- Modify `src/sim/fluidSim.ts`: the mask at :1175, and the module comment's step (2) (:59-64), whose "only those `nearestRoomDirs` names when it names any … so an empty intersection shares nothing" becomes "… when one of them is a candidate; else every candidate (SP7d D24)". S7c §3.4 step 2 is superseded through spec §9.6 and master §4.11 (Task 25); the SP7c spec is not edited.
- Modify `test/unit/fluidStep.test.ts`: the test at :512 is rewritten; the shore and paste cases are added. **Note (rulings R21, R22):** option D adds the step test "a full chain led into permanent water: the share masks by the room search never through permanent water, so the chain spreads beside it (SP7d D6, D24)"; Task 25 adds "a full chain led into permanent water, a room in reach around it: the re-search heads for that room".
- Modify `test/harness/simScenarios.ts`: `shoreSpread` is new, appended to `REST_FIXTURES`; a local `pasteSet` helper is added **(plan)**.
- Modify `test/metrics/fluidSim.metric.ts`: `VOLUME_FIXTURES` (:86) gains `'shoreSpread'`, and the `REST_FIXTURES` name pin (:250-253) appends `'shoreSpread'`.
- Test: `test/unit/fluidStep.test.ts`.

**Interfaces:** Produces `export function shoreSpread(): SimScenario`: finite water beside permanent water at the same level, its only room through the permanent water. **(plan)** It is built on `plane()`:
- a two-layer lake of proto sources at x 1 … 8, z −4 … 4, y 0 … 1, dug into the plane;
- stone at y 1 on its rim (x 0 and x 9 for z −4 … 4, z ±5 for x 0 … 9), so the generated lake has no spill;
- `generate()`, with `classOf` left at its default (permanent);
- one edit step: the rim voxel (0, 1, 0) pasted over with water, `pasteSet(0, 1, 0, (AIR << 8) | WATER_SOURCE, STONE << 8)` (`{ op: 'set', still: true }`, so written finite 8/8, `editedValue`, `src/sim/edits.ts:388-391`);
- `meta.box` is the band.

Finite 8/8 then stands at (0, 1, 0) with permanent lake water east of it (no candidate), the room through that water at distance 1 (its voxel below holds permanent water), dry shore west of it, and stone north and south.

The b1 mask, verbatim from §9.4 (it replaces `if (dirs !== 0) for (let f = 0; f < 4; f++) if ((dirs & (1 << f)) === 0) sides[f] = -1;`):
```ts
if (dirs !== 0) {
  let toward = false;
  for (let f = 0; f < 4; f++) if ((dirs & (1 << f)) !== 0 && sides[f]! >= 0) toward = true;
  if (toward) for (let f = 0; f < 4; f++) if ((dirs & (1 << f)) === 0) sides[f] = -1;
}
```

- [ ] **Step 1: Write the failing tests** (`test/unit/fluidStep.test.ts`). In the :512 test, the first half (a share toward the room alone) is unchanged. The second half is replaced. `shareEighths(6, …)` over west, north and south at 0 each (ties W, E, N, S) gives W 2, N 1, S 1 and keeps 2:
  ```ts
  test('a share goes only toward the nearest room below when a side toward it is a candidate; with none, every candidate side shares (SP7d D24)', () => {
    // … the first half as before (p shares east alone) …
    // The hole reached only through permanent water (no candidate toward it): every candidate side shares.
    expect(fluidAt(v, 1, 1, 0)).toBe(finite(2));
    expect([fluidAt(v, 0, 1, 0), fluidAt(v, 1, 1, -1), fluidAt(v, 1, 1, 1)]).toEqual([finite(2), finite(1), finite(1)]);
    expect(fluidAt(v, 2, 1, 0), 'the permanent water untouched').toBe(water(1));
    expect(v.finiteEighths()).toBe(before);
  });
  test('shoreSpread: finite water beside a permanent lake, its only room through the lake, spreads and comes to rest within 20,000 ticks; volume conserved but for absorbed (SP7d D6)', () => {
    const s = shoreSpread();
    const r = runScenario(s, 20_000);
    expect(r.atRest).toBe(true);
    expect(r.ticks).toBeLessThanOrEqual(20_000);
    expect(r.missing).toBe(0);
    expect(r.editEighths).toBe(8);
    expect(s.world.finiteEighths() + r.absorbed, 'volume conserved but for absorbed').toBe(8);
    for (const [x, y, z] of band(s.world)) {
      const v = s.world.value(x, y, z);
      if (fluidFinite(v & 0xFF)) expect(volumeOf(v & 0xFF), `no still 8/8 cube at ${x},${y},${z}`).toBeLessThan(8);
    }
    for (let y = 0; y <= 1; y++) for (let z = -4; z <= 4; z++) for (let x = 1; x <= 8; x++) expect(s.world.value(x, y, z), `the lake at ${x},${y},${z}`).toBe(s.world.generated(x, y, z));
  });
  test('Review Focus 3: water pasted over and beside a big permanent lake: the lake stays full, nothing drains it, and the pasted water comes to rest', () => {
    // shoreSpread's world, one paste (still sets of WATER_SOURCE) over x −1 … 2, z −1 … 1, y 1 … 2: over the lake's own
    // voxels (x 1 … 2, y 1) it keeps the lake's byte; elsewhere it writes finite 8/8.
    const s = shoreSpread();
    const r = runScenario({ ...s, name: 'shorePaste', edits: [pasteBox(-1, 1, -1, 4, 3, 2)] }, 20_000);
    expect(r.atRest).toBe(true);
    expect(r.missing).toBe(0);
    for (let y = 0; y <= 1; y++) for (let z = -4; z <= 4; z++) for (let x = 1; x <= 8; x++) {
      expect(s.world.value(x, y, z), `${x},${y},${z}`).toBe(s.world.generated(x, y, z));
      expect(s.world.entry(x, y, z)).toBe(NO_ENTRY);
    }
    expect(s.world.finiteEighths() + r.absorbed, 'what was pasted is on the shore or absorbed').toBe(r.editEighths);
    for (const [x, y, z] of band(s.world)) {
      const v = s.world.value(x, y, z);
      if (fluidFinite(v & 0xFF)) expect(volumeOf(v & 0xFF), `${x},${y},${z}`).toBeLessThan(8);
    }
  });
  ```
  `pasteBox(x0, y0, z0, w, d, h)` is a local helper: `still` sets of `(AIR << 8) | WATER_SOURCE`, each `expect` the voxel's value now, in the paste's y-ascending order.
- [ ] **Step 2: Run, expect FAIL.** `npx vitest run --project unit test/unit/fluidStep.test.ts -t 'nearest room|shoreSpread|Review Focus 3'` fails because (1, 1, 0) still holds `finite(6)`, `shoreSpread is not a function`, and (0, 1, 0) stands at finite 8/8.
- [ ] **Step 3: Implement** the mask (verbatim above), the module comment and `shoreSpread` (Files).
- [ ] **Step 4: Run, expect PASS** with the same command.
- [ ] **Step 5: Verify** with the tier rule (Task 13, Step 5). `VOLUME_FIXTURES` and `REST_FIXTURES` changed, so also run the printed `QUICK` line for `test/metrics/fluidSim.metric.ts`. PASS: exit 0 except the open known-reds, with F1 `volumeDrift` 0 (including `shoreSpread`) and `restTicks` ≤ 20,000.
- [ ] **Step 6: Commit:** `git add src/sim/fluidSim.ts test/unit/fluidStep.test.ts test/harness/simScenarios.ts test/metrics/fluidSim.metric.ts`. Message: `fix(sim): finite water beside permanent water spreads instead of standing still (SP7d §9.4, D6, D24)`.

### Task 18: Gather-take, sim side: `edits.ts`, the reply, protocol; units

**Lane:** water. **Depends on:** 13, 17. Spec §9.3, D5, D23; Review Focus 1 (the sim side).

**Files:**
- Modify `src/sim/edits.ts`:
  - The module comment.
  - `EditResult` (:132-153) gains the three arrays.
  - `gatherPlan`, `GatherRead` and `GatherPlan` are new.
  - In `applyEdits` (:723-…), once `validate` (:426-452) accepts a batch of exactly one edit that is a take (`bucket: 'take'`) and the hooks give `currentClass`, the plan is read inside the read section **(plan: the empty bucket posts one edit; a longer batch, or no `currentClass` hook, gathers nothing)**. The `GatherRead` is `value` = `(store.blockAt << 8) | store.fluidAt`, `currentClass` = the hook, and `published3x3(cx, cz)` = every column of (cx, cz)'s 3 × 3 Published *and* (cx, cz)'s generated view retained **(plan: a voxel whose entry cannot be computed is skipped like a non-Published one)**.
  - The gathered voxels are written after the edit through the same section writer and sub-batch. Their entries follow the batch's per-edit rule (`entryFor`), and their columns count in `dirty`, `entryAdded` and `entryRemoved`. `hooks.written` (:911-914) is called for each one after the edit's own call, in take order.
- Modify `src/workers/protocol.ts`: `EditedMsg` (:916-920) and its doc (:909-915). `parseFromSim`'s `'edited'` guard (:1184-1191) checks the arrays, with `GATHER_MAX_VOXELS` value-imported from `../sim/simLimits` (no imports, so the hub edge Task 2 cut stays cut).
- Modify `src/workers/simHandler.ts`: the `'edits'` case (:1022-1042) passes `r.gathered`, `r.gatheredPrev` and `r.gatheredNext` and adds their buffers to `transfer`.
- Modify the test fakes that build an `EditedMsg`: every `type: 'edited'` literal the typecheck flags (in `test/unit/autosave.test.ts`, `bench.test.ts`, `blockHistory.test.ts`, `coordinator.test.ts`, `editPath.test.ts`, `simClient.test.ts`, `worldPage.test.ts`) gains `gathered: new Int32Array(0), gatheredPrev: new Uint32Array(0), gatheredNext: new Uint32Array(0)`.
- Test: `test/unit/simEdits.test.ts`, `test/unit/protocol.test.ts`.

> **Resolved (plan):** the task list named only `simEdits.test.ts` and `protocol.test.ts` as Task 18's tests. Because `EditedMsg`'s three fields are required, as Interfaces types them, the typecheck fails on every test fake that builds an `edited` literal without them. Those seven test files gain the three empty arrays in this task (no behaviour change). Making the fields optional would contradict the contract's types.

**Interfaces:** Consumes `GATHER_RADIUS`, `GATHER_MAX_VOXELS`, `EditHooks.currentClass` (:709-714). Produces:
- `export interface GatherRead { value(x: number, y: number, z: number): number; currentClass(x: number, y: number, z: number): number; published3x3(cx: number, cz: number): boolean }`.
- `export interface GatherPlan { readonly pos: Int32Array; readonly written: Uint32Array; readonly eighths: number }`: `pos` holds x, y, z per gathered voxel in take order, `written` each one's value after the take, and `eighths` the eighths taken in all, the aimed voxel's included.
- `export function gatherPlan(read: GatherRead, x: number, y: number, z: number): GatherPlan`, empty (and `eighths` 0) when the aimed voxel is not finite water below 8/8.
- `EditResult` and `EditedMsg` gain `readonly gathered: Int32Array; readonly gatheredPrev: Uint32Array; readonly gatheredNext: Uint32Array;`: the entries before and after, as `prev`/`next`. They have length 0 on every batch that gathers nothing, with `gathered.length === 3 * gatheredPrev.length` and `gatheredPrev.length ≤ GATHER_MAX_VOXELS − 1`; the guard checks both.

**The walk** (§9.3, Global Constraints) is a FIFO BFS from the aimed voxel. Neighbours are taken in the order +y, −x, +x, −z, +z, −y, so the take order is by BFS distance, then that order. The walk steps only into voxels that:
- hold water whose `currentClass` is `CLASS_FINITE` (never through permanent water, lava or `CLASS_MISSING`),
- lie within Manhattan distance `GATHER_RADIUS` (2) of the aimed voxel **(plan: the walk stays inside the radius-2 diamond)**,
- and whose column's `published3x3` is true (otherwise the voxel is skipped: not taken, not walked through).

It takes whole volumes in take order until 8 − n0 more eighths are taken, with at most `GATHER_MAX_VOXELS − 1` (7) voxels gathered. A whole voxel is written `(state << 8)` (its block state kept, no fluid). The last voxel may be partial: m held, k taken, written `(state << 8) | packFluid(FLUID_WATER, 8 − (m − k), false, false, true)` (finite, not falling, bit 6 clear: "the sim fixes its falling bit").

- [ ] **Step 1: Write the failing tests.** In `test/unit/simEdits.test.ts`, a describe `'the gather-take (SP7d spec §9.3, D5, D23)'`. Its pure part runs over a fake `GatherRead` in which `films(cells)` maps `'x,y,z'` to eighths of finite water (bit 7), everything else is dry air, and options mark permanent, lava, missing or non-Published voxels. `F(n)` is `(AIR << 8) | packFluid(FLUID_WATER, 8 - n, false, false, true)`:
  One test per row, each `expect([...p.pos]).toEqual(<pos>)` and `expect(p.eighths).toBe(<eighths>)` (positions x, y, z flattened; cells as eighths at `'x,y,z'`):

  | test | cells | `pos` in take order | `eighths` |
  |---|---|---|---|
  | n0 = 8: nothing gathered | (0,70,0) 8; (1,70,0) 1 | none | 0 |
  | n0 < 8 on a plane: SP7c's `bucketPlain` residue taken whole; `written` six `AIR << 8` | (0,70,0) 2; (−1,70,0), (1,70,0), (0,70,−1), (0,70,1), (−2,70,0), (2,70,0) 1 each | −1,70,0 · 1,70,0 · 0,70,−1 · 0,70,1 · −2,70,0 · 2,70,0 | 8 |
  | the order: BFS distance, then +y, −x, +x, −z, +z, −y | (0,70,0) and its six neighbours, 1 each | 0,71,0 · −1,70,0 · 1,70,0 · 0,70,−1 · 0,70,1 · 0,69,0 | 7 |
  | the last voxel partial, finite m − k, not falling: `written` `[AIR << 8, F(3)]` | (0,70,0) 3; (−1,70,0), (1,70,0) 4 each | −1,70,0 · 1,70,0 | 8 |
  | stopped by permanent water, by lava, by `CLASS_MISSING` (three cases, each marking (1,70,0)) | (0,70,0) 2; (−1,70,0) 1; (2,70,0) 6 | −1,70,0 | 3 |
  | radius 2 | (x,70,0) 1 each, x 0 … 5 | 1,70,0 · 2,70,0 | 3 |
  | at most 8 voxels changed: the aimed one and `GATHER_MAX_VOXELS − 1` gathered | the 5 × 5 at y 70 around (0,70,0), 1 each | −1,70,0 · 1,70,0 · 0,70,−1 · 0,70,1 · −2,70,0 · −1,70,−1 · −1,70,1 | 8 |
  | a voxel whose column's 3 × 3 is not Published is skipped, not walked through (the fake's `published3x3(1, 0)` false; aimed (15,70,3)) | (15,70,3) 2; (14,70,3), (16,70,3), (17,70,3) 1 each | 14,70,3 | 3 |

  Then `applyEdits` on `cannedStore()` (`simEdits.test.ts:1105`: flat stone up to y 69, columns −2 … 2 Published), films laid first by exact `set`s of `F(n)`, `hooks.currentClass` answering `CLASS_FINITE` for bit-7 water and `CLASS_PERMANENT` for other water, `take(x, y, z, v)` the empty bucket's edit:
  - "a take of 2/8 among six 1/8 films: every voxel dry; gathered in take order with entries before and after; written for the aimed voxel, then each gathered one": `refused` null; `gathered` the plane row's order; `gatheredPrev` six `F(1)`; `gatheredNext` six `NO_ENTRY`; `hooks.written`'s calls `[[0,70,0], [-1,70,0], [1,70,0], [0,70,-1], [0,70,1], [-2,70,0], [2,70,0]]`.
  - "Review Focus 1: a take at lx 15 gathering from the neighbouring column: its entries, entryRemoved, dirty; the step's inverse restores both columns exactly": films (14,70,3), (16,70,3), (17,70,3), (16,70,4) 1/8 around (15,70,3) 2/8 → `gathered` `[14,70,3, 16,70,3, 17,70,3, 16,70,4]`; `entryRemoved` holds column (1, 0); `dirty` is columns (0, 0) and (1, 0); the inverse batch as the history's undo posts it (the edit and the gathered voxels in reverse order, each a `set` to its entry before, `revert` for `NO_ENTRY`, `expect` its value now) is not refused, every voxel reads its value from before the take, and its `entryAdded` holds (1, 0).
  - "a take on 8/8 finite gathers nothing; a take on permanent water is refused `permanent` with nothing gathered; a set batch and a take without `currentClass` gather nothing": the three arrays of length 0 in each.
  In `test/unit/protocol.test.ts`:
  ```ts
  test('parseFromSim accepts `edited` with gathered arrays of 3n, n and n entries, n ≤ 7 (SP7d §9.3)', () => {
    expect(parseFromSim(edited({ gathered: new Int32Array(21), gatheredPrev: new Uint32Array(7), gatheredNext: new Uint32Array(7) }))).not.toBeNull();
  });
  test('parseFromSim refuses gathered arrays out of step, over 7 voxels, or of the wrong type', () => {
    expect(parseFromSim(edited({ gathered: new Int32Array(6), gatheredPrev: new Uint32Array(1), gatheredNext: new Uint32Array(1) }))).toBeNull();
    expect(parseFromSim(edited({ gathered: new Int32Array(3), gatheredPrev: new Uint32Array(1), gatheredNext: new Uint32Array(2) }))).toBeNull();
    expect(parseFromSim(edited({ gathered: new Int32Array(24), gatheredPrev: new Uint32Array(8), gatheredNext: new Uint32Array(8) }))).toBeNull();
    expect(parseFromSim(edited({ gathered: new Uint32Array(0), gatheredPrev: new Uint32Array(0), gatheredNext: new Uint32Array(0) }))).toBeNull();
  });
  ```
  (`edited(o)` is the existing builder at `protocol.test.ts:1238`; its defaults gain the three zero-length arrays, so `edited()` stays a valid reply.)
- [ ] **Step 2: Run, expect FAIL.** `npx vitest run --project unit test/unit/simEdits.test.ts test/unit/protocol.test.ts` fails on `gatherPlan is not a function` and `r.gathered` undefined.
- [ ] **Step 3: Implement** `gatherPlan` and the gather in `applyEdits`, `EditResult`, the protocol and the handler (Files). Add the three arrays to the test fakes the typecheck flags, checked with `npm run typecheck`, which runs without H (a typecheck is not in the heavy list).
- [ ] **Step 4: Run, expect PASS** with the same command.
- [ ] **Step 5: Verify** with the tier rule (Task 13, Step 5): the selected `H` lines, plus `G` if printed. PASS: exit 0 except the open known-reds.
- [ ] **Step 6: Commit:** `git add src/sim/edits.ts src/workers/protocol.ts src/workers/simHandler.ts test/unit/simEdits.test.ts test/unit/protocol.test.ts test/unit/autosave.test.ts test/unit/bench.test.ts test/unit/blockHistory.test.ts test/unit/coordinator.test.ts test/unit/editPath.test.ts test/unit/simClient.test.ts test/unit/worldPage.test.ts`, listing only the files the typecheck made you change. Message: `feat(sim): the bucket's take gathers up to a full block of connected finite water (SP7d §9.3, D5, D23)`.

### Task 19: Gather-take, page side: history recording, undo, `bucketPlain`'s take step, `volumeDrift`

**Lane:** water. **Depends on:** 18. Spec §9.3 ("The reply"), §10.1's `volumeDrift` row, §10.2's `bucketPlain` row, D5, D23; Review Focus 1 (the page's undo), Review Focus 2.

**Files:**
- Modify `src/engine/simClient.ts`: the `'edits'` reply (:238-245) fails the client when a reply gathers voxels for a batch of more than one edit (`fail('an \`edited\` reply gathering <n> voxels for a batch of <m>')`, Task 18's one-edit rule), and the `edits` doc (:75-76) names the arrays.
- Modify `src/ui/world/editPath.ts`: `EditOutcome` (:40-42) and its doc (:28-31). The accepted reply (:183) passes the three arrays; the empty batch (:138) resolves with zero-length ones.
- Modify `src/ui/world/blockHistory.ts`: `createActionPost` (:250-266) and its doc, plus the module header's recording sentence (:3-5).
- Modify `src/ui/world/worldPage.ts`:
  - `WiTest` (:1281-…) gains `take` beside `edit` (:1319), and `WiTestPage` gains the same `take`.
  - `installWiTest` (:1565-…, beside :1587) forwards it.
  - A page helper `createHookTake(post, read): WiTest['take']` is added beside `createHookEdit` (:1480-1493) **(plan)**, wired as `take: createHookTake(actionPost, (x, y, z) => voxelValue(store, x, y, z))` beside :6338.
- Modify `test/harness/simWorld.ts`: `SimWorld.edit` (:53-61, :188-195) gathers through `gatherPlan` when `e.bucket === 'take'` and `o.currentClass` is given, reading `value`, `o.currentClass` and `published3x3` over the 3 × 3's `published`.
- Modify `test/harness/simScenarios.ts`:
  - `bucketPlain` (:208-212) gains its take step: `[[place 144 at (0, 1, 0)], [take at (0, 1, 0)]]`, where the take is `{ ...click(0, 1, 0, AIR << 8, AIR << 8), bucket: 'take' }`.
  - `gatherPlane` is new **(plan: the same place-rest-take at (5, 1, 5), inside column 0, so one fixture's residue lies in one column and `bucketPlain`'s across four)** and is appended to `REST_FIXTURES`.
  - `applyScenarioEdit` (:378-386) passes `currentClass = (x, y, z) => voxelClass(world.value(x, y, z), world.generated(x, y, z), world.classOf, x, y, z)`. For a take it reads `gatherPlan` over the same read before the edit, and once the edit wrote, it invalidates and schedules each planned voxel with its 6 neighbours.
- Modify `test/metrics/fluidSim.metric.ts`: `VOLUME_FIXTURES` (:86) gains `'gatherPlane'`, and the `REST_FIXTURES` name pin (:250-253) appends `'gatherPlane'`.
- Modify every `{ ok: true, prev, next }` `EditOutcome` literal the typecheck flags: `src/ui/world/editPath.ts:138`, `test/metrics/clipboard.metric.ts`, `test/unit/bench.test.ts`, `blockHistory.test.ts`, `editPath.test.ts`, `worldPage.test.ts`. Each gains the three zero-length arrays.
- Test: `test/unit/blockHistory.test.ts`, `editPath.test.ts`, `simClient.test.ts`, `worldPage.test.ts`, `fluidStep.test.ts`.

> **Resolved (plan):** Interfaces types `EditOutcome`'s ok branch with three required arrays, so every `ok: true` literal (one in `src/ui/world/editPath.ts`, five test or metric files) must gain them for the typecheck. `test/metrics/clipboard.metric.ts` is not in the skeleton's list. The contract also names `WiTest.take` but not the `WiTestPage.take` and `createHookTake` that carry it. Both are the minimal additions, marked (plan).

**Interfaces:** Consumes `gatherPlan` and `EditedMsg`'s gathered arrays. Produces:
- `EditOutcome`'s ok branch gains `readonly gathered: Int32Array; readonly gatheredPrev: Uint32Array; readonly gatheredNext: Uint32Array`.
- `createActionPost` records per gathered voxel `{ x, y, z, before: gatheredPrev[i], after: gatheredNext[i] }` after the batch's edits, in the same `BlockStep`.
- `SimWorld.edit(e: Edit, o?: { permanentSource?(x: number, y: number, z: number): boolean; currentClass?(x: number, y: number, z: number): number }): boolean`.
- `WiTest.take(x: number, y: number, z: number): Promise<string>`: the empty bucket's edit, in `emptyBucketAt`'s shape (`src/player/interaction.ts:209-214`): `{ x, y, z, op: 'set', value: (v >>> 8) << 8, expect: v, looseFluid: true, bucket: 'take' }` with v the voxel's value now, sent through the page's edit path. It resolves `'ok'` or the refusal.
- `export function gatherPlane(): SimScenario` (place 8/8 on the plane, rest, take: nothing left).

- [ ] **Step 1: Write the failing tests.**
  `test/unit/blockHistory.test.ts`. The `rig`'s fake sim (:36-124) gains an optional `gatherOf(e: Edit): Array<[x, y, z, after]>` for takes. It writes those voxels, answers their entries in `gathered`/`gatheredPrev`/`gatheredNext`, and keeps them in `entries`. Tests:
  - "an accepted take with gathered voxels records one step: the aimed edit, then each gathered voxel with its entries before and after, in take order (SP7d D23)": the reply `{ ok: true, prev: [F2], next: [NO_ENTRY], gathered: [-1, Y, 0, 1, Y, 0], gatheredPrev: [F1, F1], gatheredNext: [NO_ENTRY, NO_ENTRY] }` (typed arrays) → `steps` equals `[{ edits: [{ x: 0, y: Y, z: 0, before: F2, after: NO_ENTRY }, { x: -1, y: Y, z: 0, before: F1, after: NO_ENTRY }, { x: 1, y: Y, z: 0, before: F1, after: NO_ENTRY }] }]`.
  - "undo of a gather-take restores every voxel exactly": with `gatherOf`, take then undo; every voxel reads its value from before the take.
  - "undo of a gather-take after a gathered voxel's water moved refuses with WATER_MOVED_UNDO and drops the step": one gathered voxel's entry changed in its fluid byte only before the press → `r.shown` contains `[WATER_MOVED_UNDO, 4000]`, `r.history.size` 0.
  - "Review Focus 1 (the page): undo of a gather-take whose gathered voxels lie in the neighbouring column posts both columns' voxels in reverse order and restores them exactly": a take at (15, Y, 3) gathering (16, Y, 3), (17, Y, 3) → the undo post's edits at x 17, 16, 15 in that order; every value restored.
  - "Review Focus 2: a gather-take's step survives save and reopen (normalizeHistory): undo after reload restores each voxel exactly, or refuses with WATER_MOVED_UNDO when one moved": `normalizeHistory(JSON.parse(JSON.stringify({ worldId: 'w', ...r.history.snapshot() })), 'w', null)` restored into a fresh rig (`restore(done, undone)`); its last step holds 1 + 2 edits; undo restores each voxel exactly; with one gathered voxel's water moved first, `WATER_MOVED_UNDO`.
  `test/unit/editPath.test.ts`: `'an accepted reply\'s gathered arrays reach the outcome; an empty batch resolves with zero-length ones (SP7d §9.3)'`, asserting `toEqual({ ok: true, prev, next, gathered, gatheredPrev, gatheredNext })` with the reply's own arrays, and zero lengths for `post([])`.
  `test/unit/simClient.test.ts`: `'an \`edited\` reply gathering voxels for a batch of two fails the client (SimFailed), as any reply that cannot answer its batch'`.
  `test/unit/worldPage.test.ts`: in the `installWiTest` test (:1219), `hook.take` throws `/not attached/` before attach and forwards `(x, y, z)` to the page's `take` after it. New `'createHookTake posts the empty bucket\'s edit, its expect the voxel\'s value now: \'ok\' or the refusal'`, which asserts the posted edit `{ x: 1, y: 70, z: 2, op: 'set', value: AIR << 8, expect: (AIR << 8) | 0x93, looseFluid: true, bucket: 'take' }` and the source pin `/take: createHookTake\(actionPost, \(x, y, z\) => voxelValue\(store, x, y, z\)\),/`.
  `test/unit/fluidStep.test.ts`:
  ```ts
  for (const make of [bucketPlain, gatherPlane]) {
    test(`${make.name}: place a full bucket, let it spread, take it back: nothing is left (SP7d D5)`, () => {
      const s = make();
      const r = runScenario(s, 20_000);
      expect(r.atRest).toBe(true);
      expect(r.editEighths, 'placed +8, taken −8').toBe(0);
      expect(s.world.finiteEighths()).toBe(0);
      for (const [x, y, z] of band(s.world)) expect(fluidAt(s.world, x, y, z), `${x},${y},${z}`).toBe(NO_FLUID);
    });
  }
  ```
- [ ] **Step 2: Run, expect FAIL.** `npx vitest run --project unit test/unit/blockHistory.test.ts test/unit/editPath.test.ts test/unit/simClient.test.ts test/unit/worldPage.test.ts test/unit/fluidStep.test.ts` fails because the steps hold only the aimed edit, the outcome lacks `gathered`, `hook.take` is undefined, and a centre of 2/8 and six 1/8 films are left (`bucketPlain`), `gatherPlane` not being a function.
- [ ] **Step 3: Implement** (Files).
- [ ] **Step 4: Run, expect PASS.** Run Step 2's five files under H (more than one unit file is heavy, Global Constraints): H `npx vitest run --project unit test/unit/blockHistory.test.ts test/unit/editPath.test.ts test/unit/simClient.test.ts test/unit/worldPage.test.ts test/unit/fluidStep.test.ts --maxWorkers=4`. Step 2's FAIL run is under H too.
- [ ] **Step 5: Verify** with the tier rule (Task 13, Step 5). `VOLUME_FIXTURES` gained `gatherPlane` and `bucketPlain`'s steps changed, so also run the printed `QUICK` line for `test/metrics/fluidSim.metric.ts`. PASS: exit 0 except the open known-reds, with F1 `volumeDrift` 0 (including `bucketPlain` and `gatherPlane`), `restTicks` ≤ 20,000 and `tickLogDiffs` 0 (`bucketPlain` is a `LOG_FIXTURES` fixture, `fluidSim.metric.ts:88`).
- [ ] **Step 6: Commit:** `git add src/engine/simClient.ts src/ui/world/editPath.ts src/ui/world/blockHistory.ts src/ui/world/worldPage.ts test/harness/simWorld.ts test/harness/simScenarios.ts test/metrics/fluidSim.metric.ts test/metrics/clipboard.metric.ts test/unit/blockHistory.test.ts test/unit/editPath.test.ts test/unit/simClient.test.ts test/unit/worldPage.test.ts test/unit/fluidStep.test.ts test/unit/bench.test.ts`, listing only the files changed. Message: `feat(world): the gather-take's voxels in the same history step; undo is exact (SP7d §9.3, D23)`.

---

### Task 20: F3 `spillRederive` (recorded)

**Lane:** water. **Depends on:** 14.

Spec §10.1 (F3 row "spillRederive (new, recorded)"), §11 ("Spills that do not re-derive exactly"), D12. Not gated: a plain `test(…)`, no `THRESHOLDS` row, no lock change **(plan)**.

**Files:**
- Modify `test/harness/simScenarios.ts`: a new section after `idleCoastWorld` (:845-850), before F2's (:852), built on `storeSimRunOf` (:746-820), `storeValue` (:939-948) and `changedVoxelsIn` (:1146-1179).
- Modify `test/metrics/fluidSim.metric.ts`: the header (:19-35, F3's block) gains a `spillRederive` bullet; the new test right after `test('F3 recorded: restChanges, the coast run and the idle run', …)` (:566-589).
- Modify `test/thresholds.ts`: one `//` line directly above `F3: {` (:289) **(plan: a line there is inside F3's range for Task 3's `thresholdIdRanges`, so the hunk selects F3 only; the shared comment at :268-280 lies in F1's range)**.
- Modify the SP7d spec (`### Water`: the scan, both modes' readings).
- Test: `test/metrics/fluidSim.metric.ts` (quick tier).

**Interfaces:** Produces `export const SPILL_REDERIVE_REGION: { readonly seed: string; readonly profile: string; readonly cx0: number; readonly cz0: number; readonly w: number; readonly h: number; readonly lake: readonly [number, number, number]; readonly edit: readonly [number, number, number] }` (a real region holding a big lake and its spills, by a scratch scan at HEAD); `export interface SpillRederive { readonly voxelsChanged: number; readonly scheduled: number; readonly ticks: number; readonly lakeVoxels: number; readonly examples: readonly (readonly [number, number, number, number, number])[] }`; `export async function spillRederive(mode: 'scheduleAll' | 'oneEdit'): Promise<SpillRederive>`; a plain `test('F3 recorded: spillRederive …')` on quick only (fast registers a skipped test) writing `.out/F3.spillRederive.json` `{ id: 'F3', tier, values: { scheduleAll, oneEdit } }`. A non-zero `voxelsChanged` goes to the user with its cause before the exit (**STOP** at Task 27 at the latest).

The run (determined here; the tests pin the rest):
- Both modes build `storeSimRunOf({ seed, profile, cx0, cz0, w, h, workerDir: \`fluidSimSpillWorker-${tier}\`, disc: null })` over `SPILL_REDERIVE_REGION`. The **interior** is the columns whose 7 × 7 lies inside the region (cx0 + 3 … cx0 + w − 4, the same in z). `lakeVoxels`: the water voxels 6-connected to `lake` inside the interior (a BFS bounded to it).
- `'scheduleAll'`: every voxel of the interior whose final value holds water is scheduled once (`sim.schedule(x, y, z)`, the default delay); `scheduled` their count.
- `'oneEdit'`: stone placed at `edit` with a click (`op: 'set'`, `value: STONE << 8`, `expect` the voxel's value, `looseFluid: true`) through `run.edit`, whose hooks schedule its 7 voxels; `scheduled` 7.
- Then `run.tick()` until `sim.pendingCount() === 0`, at most `SPILL_TICK_LIMIT = 20_000` **(plan: §10.1's F1 rest bound)**; `ticks` the ticks run. `voxelsChanged` = `changedVoxelsIn(run, interior)` (entryFor's rule), less the edited voxel in `'oneEdit'`; `examples` the first 16 changed voxels in ascending world key as `[x, y, z, generated, current]`.

- [ ] **Step 1: The scan** (scratch in the scratchpad, never committed; each run under H, one at a time). Over the quick tier's seed '42' caves regions, group by group (`default` first), each lake whose body (generated proto water under a lake corner, `lakeMask` 1, 6-connected) holds more than 1,000 voxels and at least one spill voxel (generated water outside the body, 6-adjacent to it or to another spill voxel), its body's and spills' bounding columns plus 3 rings fitting 12 × 12 **(plan: one region of at most 144 columns, so quick's `rest` job grows by one small generation)**; the one with the most spill voxels is pinned: its region, `lake` (a voxel of the body's top layer), `edit` (a voxel of the top layer at least 4 blocks from the rim and every spill, as `REST_LAKE_EDIT`'s rule, `fluidSim.metric.ts:567-573`). Each candidate's `createPermanence` class of `lake` must be `CLASS_PERMANENT` (Task 14's path). No candidate in any group → the largest found with its size to the controller (a spec gap, not a pass).
- [ ] **Step 2: Write the failing test** in `fluidSim.metric.ts`, after :589, inside `if (currentTier() !== 'quick') test.skip('F3 recorded: spillRederive, on quick only (SP7d spec §10.1)', () => {}); else …`:
  ```ts
  test('F3 recorded: spillRederive, a big lake\'s spills re-derived when touched (SP7d spec §10.1)', async () => {
    const scheduleAll = await spillRederive('scheduleAll');
    const oneEdit = await spillRederive('oneEdit');
    for (const [mode, r] of [['scheduleAll', scheduleAll], ['oneEdit', oneEdit]] as const) {
      expect(r.lakeVoxels, `${mode}: a big lake`).toBeGreaterThan(PERMANENT_BODY_VOXELS);
      expect(r.ticks, `${mode}: at rest within 20,000 ticks`).toBeLessThan(20_000);
      expect(r.examples.length, `${mode}: examples`).toBe(Math.min(16, r.voxelsChanged));
    }
    expect(oneEdit.scheduled).toBe(7);
    // write `.out/F3.spillRederive.json` { id: 'F3', tier: 'quick', values: { scheduleAll, oneEdit } }
  }, 900_000);
  ```
  (`PERMANENT_BODY_VOXELS` from `../../src/sim/simLimits`.)
- [ ] **Step 3: Run it, expect FAIL.** H `npx vitest run --project metrics-quick test/metrics/fluidSim.metric.ts --maxWorkers=4 -t 'spillRederive'` → FAIL: `spillRederive` is not exported (`is not a function`).
- [ ] **Step 4: Implement** `SPILL_REDERIVE_REGION` (Step 1's literals, a doc naming the scan, the lake's size and spills), `SpillRederive`, `spillRederive(mode)` as described above.
- [ ] **Step 5: Run it, expect PASS.** The same command → PASS; `.out/F3.spillRederive.json` written. Record both modes' `voxelsChanged`, `scheduled`, `ticks`, `lakeVoxels`, the examples and the file's added seconds (quick `rest`'s projection at ×1.69 of the cold local time, SP7c rulings R29: past about 5:20 → **STOP for the controller**; the `FILE_COST` re-read waits for Task 21) in the spec's `### Water`.
- [ ] **Step 6: A non-zero `voxelsChanged`** in either mode: the examples read against the water recon's two exposures (§10.1: a byte differing only in bit 6 or the falling bit; the derivation's 3 × 3 against the settle's radius 16), the cause written in `### Water` and sent to the controller, who takes it to the user before the exit (**STOP** at Task 27 at the latest; nothing tuned meanwhile).
- [ ] **Step 7:** `test/thresholds.ts`: above `F3: {` (:289) the line `  // SP7d spec §10.1 (Task 20): F3 gains \`spillRederive\`, recorded on quick (\`.out/F3.spillRederive.json\`), not gated: a big lake's spills run to rest after every water voxel is scheduled, and after one edit inside the lake.` The SP7d spec's `## Threshold log` gains `- <date> — SP7d Task 20: F3 spillRederive recorded on quick; no THRESHOLDS row, no lock change (spec §13; not a gate).`
- [ ] **Step 8: Verify (the tier rule).** `PARENT` = the commit before Step 2 (`git rev-parse HEAD` then). `node test/tools/select.ts --base $PARENT`; each printed `H` line under H, one at a time, `free -m` ≥ 6,000 MB before each; each `G` line only if printed, then `git diff --exit-code HEAD -- test/goldens.json` (no output); the `QUICK` line of `test/metrics/fluidSim.metric.ts` (this task adds a metric part). PASS: every command exits 0 except the open conditional known-reds (Global Constraints: the bench flood pose; F2's tests and DT1's reload check if they turned red), each named in the commit message.
- [ ] **Step 9: Commit** `test(metrics): F3 spillRederive, a big lake's spills re-derived when touched (SP7d §10.1)` — `git add test/harness/simScenarios.ts test/metrics/fluidSim.metric.ts test/thresholds.ts docs/superpowers/specs/2026-12-15-sp7d-water-simple-measure-design.md`; the message ends with the two trailer lines.

### Task 21: F2 and L15 re-posed (approval II): the scan of both candidates, quick and full runs, `FILE_COST` re-read; L15's bench code and pins

**Lane:** water. **Depends on:** 15, 17, 18, 12 (MP1: `FILE_COST`, `test/harness/fileCost.ts` is the CI lane's until MP1).

Spec approval II, §10.1 (F2 and G1 L15 rows), §10.2, §17 ("F2 re-posed"). **The bounds do not change:** `updatesOverCap` 0, `diffBytesPerVoxel` ≤ 5.25, `remeshHz` ≤ 10, `tickP95Ms` ≤ 4; L15's G1 parts as they are (`test/thresholds.ts:392-396`). A re-posed scenario is the heaviest one possible, never a lighter one picked to pass; a bound missed on it is a **STOP for the user** (Global Constraints).

**Files:**
- Modify `test/harness/simScenarios.ts`: `WorstFloodKind` (:855); `WorstFlood` (:864-874); `WORST_FLOODS` and its doc (:876-894); `F2_FLOOD` and doc (:896-901); `F2_QUICK_FLOOD` and doc (:903-914); `floodRunOf` (:950-969, the paste written before it returns).
- Modify `test/metrics/fluidSim.metric.ts`: the header's F2 block (:37-50); `breachCheck` (:638-663, the class wanted by kind); the breaches test (:722-729).
- Modify `src/ui/world/bench.ts`: `BENCH_FLOOD_POSE` and its doc (:489-505); the L15 doc (:472-486), the script list's item 2j (:56-61); and, only if the bench pose has a paste, `BENCH_FLOOD_LEG` (:508-514), `BENCH_FRAME_CAPACITY` and its doc (:126-148) and the L15 driver `floodStep` (:4608-…).
- Modify `test/unit/bench.test.ts`: the pose literal (:4768), the generated-world pin (:4795-4838), and with a paste the capacity (:82-98), the leg (:124-126, :4769) and the driver case (:4839-…).
- Modify `test/harness/fileCost.ts` (`fluidSim`'s quick entry, :39, and its comment :32-35).
- Modify `test/thresholds.ts`: one `//` line directly above `F2: {` (:285) **(plan: scoped to F2, as Task 20's)**.
- Modify the SP7d spec (`### Water`: both candidates' scans, the quick and full runs, the choice, the cold seconds).

**Interfaces:** Produces `WorstFloodKind` gains `'pastedWater' | 'permanentBreach'`; `WorstFlood` gains `readonly paste: { readonly box: ScenarioBox } | null` (a `'pastedWater'` flood: 32,768 voxels of `WATER_SOURCE | FLUID_FINITE` written into `box`, `MAX_STEP_EDITS` exactly, then released by the edit at `breach`); `WORST_FLOODS`, `F2_FLOOD` (the worst: the heavier by updates to rest of candidates (a) and (b)), `F2_QUICK_FLOOD` (the heaviest whose run to rest fits a quick job, ≤ about 5:20, SP7c rulings R29) re-pinned; `BENCH_FLOOD_POSE` gains `paste: readonly [x0: number, y0: number, z0: number, x1: number, y1: number, z1: number] | null` (the paste candidate's box, written through the page's edit path inside the leg before the release click) and is re-posed on the heaviest flood the bench world offers under the same two candidates; F2's bounds unchanged (`updatesOverCap` 0, `diffBytesPerVoxel` ≤ 5.25, `remeshHz` ≤ 10, `tickP95Ms` ≤ 4).

Determined here **(plan)**:
- The two candidates (approval II): **(a) `'pastedWater'`**: a box of exactly `MAX_STEP_EDITS` (32,768) voxels, each side ≤ `MAX_COPY_SIDE` (64), holding no generated water, whose one-voxel shell (the 6-neighbours outside the box) is solid with no fluid; `breach` a shell voxel with dry tagged air (the net, ≥ 100,000 6-connected dry voxels) on its outer side. `bodyVoxels` 32,768. **(b) `'permanentBreach'`**: a generated body `createPermanence` classes permanent (sea, lake or cave water; by size, footprint, join or bound) whose rim voxel borders such a net; `breach` the rim voxel between them nearest the body's centre. Pasted water is finite (S7c §6.3).
- `floodRunOf` for a `paste` flood: after `storeSimRunOf`, one `run.edit` batch of the box's 32,768 `set` edits (`value: (AIR << 8) | WATER_SOURCE | FLUID_FINITE`, `expect` each voxel's value, `looseFluid: true`), then `run.tick()` until nothing is pending (sealed: the box's 8/8 water has no room, so nothing is written), all untimed, before it returns; `breach()` and `runFlood` unchanged, so F2, `sim.tick` and `persist.flush.flood` all count from the release.
- `breachCheck`'s wanted class: `CLASS_PERMANENT` for `'oceanWall'` and `'permanentBreach'`, `CLASS_FINITE` for the others (the pasted water's bit 7).
- `WORST_FLOODS` holds the pinned best of `'pastedWater'` and of `'permanentBreach'`, in that order (SP7c's two entries are permanent under R-A′; the older kinds stay in the union). Every existing literal gains `paste: null`.
- The bench pose's `paste` uses `ScenarioBox`'s convention (exclusive ends). The L15 driver posts it through the bench world's L10 edit hooks (`BenchWorld.edit.post`, `.read`, `bench.ts:3159-3164`), so `worldPage.ts` does not change.

- [ ] **Step 1: The scan** (scratch, never committed; H, one group at a time). Over the quick tier's seed '42' caves regions per group (as SP7c Task 38's scan, `cache: true`), both candidates; each run as F2 runs it (`floodRunOf` + `runFlood` at `SIM_MAX_UPDATES`, untouched cap), recording `updatesTotal`, `ticksToRest`, `atRest`, `busyP95Ms`, seconds, and the generation's seconds. Pinned: the largest of each kind by updates to rest (its region: the body's or box's and the net's bounding columns plus 4 rings, so `runFlood`'s `touchedOutside` and `parkedEnd` read 0); `F2_FLOOD` the heavier of the two by updates to rest; `F2_QUICK_FLOOD` the heaviest by updates to rest among every candidate of both kinds whose run to rest, generation included, projects quick `rest` ≤ 5:20 at ×1.69 of the cold local time. Then the bench world's (seed '42', `BENCH_PROFILE`, the default caves regions (−16, −16) and (16, −16), as SP7c Task 43's): the heaviest flood of either kind by updates to rest whose RD 12 disc meshes ≤ 3.0 M triangles (LR's rule) with no reveal table within 9 columns of the eye's column; the eye in open air with a clear line to the release voxel, every point of the loop (`BENCH_FLOOD`'s radius 12, unchanged) in air, `click` a dry solid voxel under air 6-10 blocks from the eye outside the release column's 3 × 3. Every candidate with its figures goes in `### Water`; none found for a kind → that kind's largest with its size to the controller (a spec gap).
- [ ] **Step 2: Write the failing tests.**
  - `fluidSim.metric.ts`, the breaches test (:722), retitled `the tier's floods (WORST_FLOODS on full, F2_QUICK_FLOOD on quick): each breach is solid at HEAD, beside the body's water and the net's air; the paste is 32,768 voxels (SP7d approval II)`:
    ```ts
    expect(WORST_FLOODS.map((w) => w.kind)).toEqual(['pastedWater', 'permanentBreach']);
    expect(WORST_FLOODS).toContain(F2_FLOOD);
    for (const w of [...WORST_FLOODS, F2_QUICK_FLOOD]) {
      expect(w.netVoxels, `${w.kind}: the net's voxels`).toBeGreaterThanOrEqual(100_000);
      expect(w.paste === null, `${w.kind}: a paste only on pastedWater`).toBe(w.kind !== 'pastedWater');
      if (w.paste !== null) {
        const [x0, y0, z0, x1, y1, z1] = w.paste.box;
        expect((x1 - x0) * (y1 - y0) * (z1 - z0)).toBe(MAX_STEP_EDITS);
        expect(Math.max(x1 - x0, y1 - y0, z1 - z0)).toBeLessThanOrEqual(MAX_COPY_SIDE);
        expect(w.bodyVoxels).toBe(MAX_STEP_EDITS);
      } else expect(w.bodyVoxels).toBeGreaterThan(PERMANENT_BODY_VOXELS);
    }
    ```
    then the existing `breaches` equality (every breach `{ solid: true, besideWater: true, besideNet: true }`).
  - `bench.test.ts`: the pose literal (:4768) → Step 1's values, `paste` included; the generated-world pin (:4795-4838) over the release column's 7 × 7: the release voxel solid with no fluid, on one side permanent water (`perm.classOf(…) === CLASS_PERMANENT`) or, with a paste, a voxel inside `paste`; dry tagged air on another; the click, the eye, the loop and the sight line as today. With a paste: the capacity test (:82) and the script-length test (:98) gain the barrier's `BENCH_QUIET.maxS` (30 s, 7,200 frames at 240 Hz: 211,968 frames holding 883 s, the script's 881); the leg test (:124-126, :4769): `seconds` `BENCH_FLOOD.refillMaxS + BENCH_QUIET.maxS + BENCH_FLOOD.floodS`; the driver case (:4839) gains: after the refill one `edit.post` of 32,768 edits (every `paste` voxel to `(AIR << 8) | WATER_SOURCE | FLUID_FINITE`, `expect` from `edit.read`, `looseFluid`), then the quiet-sim barrier (Task 8's `simQuiet`), then the release at the measured start; a paste refused or a barrier past `BENCH_QUIET.maxS` ends the leg with `'paste'` in `timedOut`.
- [ ] **Step 3: Run them, expect FAIL.** `npx vitest run --project unit test/unit/bench.test.ts -t 'flood'` → FAIL (the pose literal). H `npx vitest run --project metrics-quick test/metrics/fluidSim.metric.ts --maxWorkers=4 -t 'breach'` → FAIL (`WORST_FLOODS`' kinds).
- [ ] **Step 4: Implement** the type, the pins (each literal with a doc naming the scan, its date, `updatesTotal`, `ticksToRest`, `busyP95Ms` and why it is the heaviest), `floodRunOf`'s paste, `breachCheck`'s class, `BENCH_FLOOD_POSE` (and the leg, the capacity and `floodStep`'s paste phase only when the pose has a paste), the docs of `fluidSim.metric.ts` (:37-50) and `bench.ts` (:56-61, :472-505).
- [ ] **Step 5: Run, expect PASS.** `npx vitest run --project unit test/unit/bench.test.ts` → PASS. H `npx vitest run --project metrics-quick test/metrics/fluidSim.metric.ts --maxWorkers=4` → PASS: `.out/F2.json` `updatesOverCap` 0, `diffBytesPerVoxel` ≤ 5.25, `remeshHz` ≤ 10, at rest, `changedVoxels === diffEntries`. Then `METRICS_TIMEOUT_SCALE=3 H npx vitest run --project metrics-full test/metrics/fluidSim.metric.ts --maxWorkers=4` → the same on `F2_FLOOD`. Both readings and `.out/F2.recorded.json`'s peaks in `### Water`. A bound missed → **STOP for the user** with the figures (no bound changes, no lighter flood).
- [ ] **Step 6: `FILE_COST` re-read.** A cold quick run of the file (`mv test/.cache/regions test/.cache/regions.keep` before, moved back after; CI's quick `rest` saves no region cache): H `npx vitest run --project metrics-quick test/metrics/fluidSim.metric.ts --maxWorkers=3`; its seconds into `fileCost.ts:39` (`fluidSim`) with a comment line beside :32-35 naming SP7d Task 21, the date and the run; quick `rest`'s projection (×1.69, its files' `FILE_COST` sum) in `### Water`; past about 5:20 → **STOP for the controller** (a CI lever, never a smaller flood: a sample reduction).
- [ ] **Step 7:** `test/thresholds.ts`, above `F2: {` (:285): `  // SP7d approval II ("Sí, la más pesada (Recomendado)"; Task 21): F2 re-posed on SP7d's worst flood, the heavier by updates to rest of a 32,768-voxel water paste released into a ≥ 100k-voxel dry cave net and a big permanent body breached into one (quick: the heaviest fitting a quick job); bounds unchanged.` The SP7d spec's `## Threshold log` gains `- <date> — SP7d Task 21: F2 and L15 re-posed on SP7d's worst flood (approval II: "Sí, la más pesada (Recomendado)"); bounds unchanged, no lock change.`
- [ ] **Step 8: Verify (the tier rule).** As Task 20's Step 8 (`fileCost.ts` is a global trigger, so the selector prints the full `npm run typecheck && npm test` and G): every printed `H` line under H, G when printed with `git diff --exit-code HEAD -- test/goldens.json` empty; the `QUICK` line of `fluidSim.metric.ts` (already run in Step 5 on this tree: it counts if no file changed since). PASS: every command exits 0 except DT1's reload check if its known-red is open (it stays until Task 22, named in the commit message); the bench flood pose's known-red, and F2's if it was open, close here.
- [ ] **Step 9: Commit** `test(metrics): F2 and L15 re-posed on SP7d's worst flood (SP7d approval II, §10.1)` — `git add test/harness/simScenarios.ts test/metrics/fluidSim.metric.ts src/ui/world/bench.ts test/unit/bench.test.ts test/harness/fileCost.ts test/thresholds.ts docs/superpowers/specs/2026-12-15-sp7d-water-simple-measure-design.md`; both trailer lines.

### Task 22: DT1's tick-0 cave re-scanned

**Lane:** water. **Depends on:** 14.

Spec §10.1 (DT1 row: bound 0 unchanged; the tick-0 cave probably permanent now, its size **UNCONFIRMED**), D14 (DT1 stays exact).

**Files:**
- Modify `test/harness/simScenarios.ts`: `DT1_SIM_EDITS[0]` (:1307) and its doc (:1290-1305); or `DT1_SIM_MAX_UPDATES` (:1281-1282) and its doc.
- Modify `test/metrics/dt1Sim.metric.ts` (its header comment, :16-30, naming SP7d's re-scan; its tests unchanged).
- Modify the SP7d spec (`### Water`: the cave read at the parent, the scan, the choice, DT1's readings).
- Test: `test/metrics/dt1Sim.metric.ts` (fast and quick).

**Interfaces:** Produces `DT1_SIM_EDITS[0]` breaking a rim of a closed cave of at most 1,000 voxels fitting R-A′'s footprint that still leaves deferred ticks at tick 200, found by a scratch scan of `DT1_SIM_REGION` (:1279); if none, `DT1_SIM_MAX_UPDATES` lowered to the largest power of two that leaves deferred ticks at tick 200 with the current cave. `DT1.simDiffs` stays 0.

- [ ] **Step 1: Read the current cave** (scratch, H): on `DT1_SIM_REGION` built as `dt1Engine` builds it, `perm.classOf` of the tick-0 rim's water neighbours (`(1855, 29, -2838)` and `(1854, 29, -2839)`, the doc's x + 1 and z − 1) and the body's size and x/z bounding box by a 6-connected BFS of its water. Recorded in `### Water`.
- [ ] **Step 2: Run DT1 at the parent, expect FAIL** (the failing test is the existing one): H `npx vitest run --project metrics-fast test/metrics/dt1Sim.metric.ts --maxWorkers=2` → FAIL in `DT1.simDiffs`' soft expect: `spiral/1/cold, saved and reloaded at tick 200: the reload carried 0 deferred ticks …` (the cave made permanent by R-A′ gives at most a 12-block flow). If it PASSES and Step 1 read the cave finite (≤ 1,000 voxels, `footprintFitsAxis` on both axes), nothing changes in code: Step 3 is skipped, Step 5 records it, and the commit is the spec alone.
- [ ] **Step 3: The scan** (scratch, H): inside the disc (columns within simulation distance 4 of the region's centre column (118, −176), `inSimDisc`), each solid rim voxel with a closed finite cave's water on one side (`CLASS_FINITE`, its body ≤ 1,000 voxels and fitting R-A′'s footprint) and a dry drop on another (dry air with dry air below), as the doc's tick-0 rule; each candidate run through `runDt1SimReloaded({ order: 'spiral', threads: 1, cache: false, reloadAt: 200 })` with it as edit 0 (`expect` its generated value, `value: AIR << 8`); kept: the one with the most deferred updates at tick 200 that gives `deferredAtReload > 0` and `tickOnlyAtReload > 0`. None → `DT1_SIM_MAX_UPDATES` halved from 64 (32, 16, 8 …) with the current cave until both are > 0; the largest such power of two.
- [ ] **Step 4: Implement** the new `DT1_SIM_EDITS[0]` literal (its doc bullet: the cave's voxels, bounding box, class, the deferred count at tick 200 and over ticks 150-250, as today's) or the lowered `DT1_SIM_MAX_UPDATES` (its doc naming SP7d Task 22 and the reading); the metric file's header comment.
- [ ] **Step 5: Run, expect PASS.** H `npx vitest run --project metrics-fast test/metrics/dt1Sim.metric.ts --maxWorkers=2`, then H `npx vitest run --project metrics-quick test/metrics/dt1Sim.metric.ts --maxWorkers=2`: `.out/DT1.sim.json` `simDiffs` 0, `deferredAtReload` > 0, `tickOnlyAtReload` > 0, no problems; the three tests green. Both tiers' readings and seconds against `FILE_COST`'s `dt1Sim` (fast 63, quick 44.1, `fileCost.ts:40`, :49) in `### Water`. A non-zero `simDiffs` is a determinism bug, fixed test-first in its module, never a tuning.
- [ ] **Step 6: Verify (the tier rule)**, as Task 20's Step 8, with the `QUICK` line of `test/metrics/dt1Sim.metric.ts` (this task changes DT1's scenario; at `--maxWorkers=2`, `RETRY_AT_TWO_FILES`). DT1's known-red, if it was open, closes here; after this task (the water lane runs in order, so Task 21 has landed) no known-red is open.
- [ ] **Step 7: Commit** `test(metrics): DT1's tick-0 cave re-scanned under R-A′ (SP7d §10.1)` — `git add test/harness/simScenarios.ts test/metrics/dt1Sim.metric.ts docs/superpowers/specs/2026-12-15-sp7d-water-simple-measure-design.md` (the spec alone when Step 2 passed); both trailer lines.

### Task 23: Saves: S1 (docs + an in-process case)

**Lane:** water. **Depends on:** 14.

Spec "Answered by the user" (S1, "Dejarlos así (Recomendado)"), D7, §9.5. No code change: classes stay unsaved (SP7c D17), the format is unchanged.

**Files:**
- Modify `test/unit/simHandler.test.ts`: a new `describe` after `old saves at \`load\` (SP7c §8.2, D38)` (:3026-3109), with its own region (below) and the file's helpers (`seed` :111, `loadMsg` :124, `val`, `diffOf`, `sectionOf`, `idxOf`); the header comment (:1-16) gains a sentence for S1.
- Modify `README.md`: a saves note in the SP7d paragraph's place (after SP7c's, :37) **(plan: Task 27 writes the SP7d paragraph around it)**.
- Modify the SP7d spec (`### Water`; §9.5 gains "As built: …").

**Interfaces:** Consumes `createPermanence`, the in-process sim (`test/harness/inProcessSim.ts`). Produces the case "an SP7c save with a big lake partly drained opens under SP7d: untouched voxels read permanent; the residue is finite; once touched, the flowing rims stay within 12 blocks and the lake does not heal (S1)".

The case (determined here **(plan)**):
- **Region:** 7 × 7 columns of seed '42', the default profile, centred on `S1_LAKE_COLUMN` (a describe-level literal from Step 1), generated up to 'L' as the tick loop's describe generates its region (:1065-1100), the store attached as thread 15; the real client over the real handler in process on the fake clock, as the file's `inProcess` helper wires it (:2141-2147: `createSimHandler({ openKV, clock, searchBudget: Infinity })`, `createSimClient(() => inProcessSimWorker(handler, () => 0), …)`).
- **The save:** world `'s1'` with `fluidSim: 1` (an SP7c save): the lake's top layer inside the centre column drained, each voxel an air entry, except one residue voxel at the patch's edge holding 2/8 finite (`val(AIR, packFluid(FLUID_WATER, 6) | FLUID_FINITE)`, volume 2); the store written as D builds it from those entries (the file's `write`, through a handler that never resumes).
- **Load, resume, view:** `client.load`, `client.simResume('42', params)`, `client.view(centre, 4)`.
- **Untouched voxels permanent:** the lake's second layer and an undrained top-layer voxel outside the patch read `CLASS_PERMANENT` through the wrapped `createPermanence` (the file's `vi.mock` of `src/sim/permanence`, :59-…).
- **The residue finite:** the residue voxel reads `CLASS_FINITE` (bit 7).
- **Touched:** a stone placed and broken on a dry voxel of the patch through `client.edits` (`looseFluid`), then the fake clock advanced one water step at a time until nothing is pending, at most 400 steps.
- **Bounded:** every voxel whose value changed since the load lies within a horizontal Manhattan distance of 12 of the patch.
- **No heal:** every drained voxel with at most one undrained generated top-layer source among its 4 horizontal neighbours is not back at its generated value (a voxel between two standing generated sources may become a source again, §9.5).

- [ ] **Step 1: The region** (scratch, H): seed '42' default, the nearest lake to the spawn whose body is permanent by size (> 1,000 voxels) and whose top layer covers one whole column (every (lx, lz) of it lake water); `S1_LAKE_COLUMN` its column, recorded with the lake's size in `### Water`.
- [ ] **Step 2: Write the case** in `simHandler.test.ts`: `describe('S1: an SP7c save with a big lake partly drained (SP7d §9.5)')` with its `beforeAll` and the test titled exactly as Interfaces says, its assertions as listed above (`expect(classOf(...)).toBe(CLASS_PERMANENT)`, `…toBe(CLASS_FINITE)`, `expect(far, 'changed voxels farther than 12 from the patch').toEqual([])`, `expect(healed, 'drained voxels back at their generated value with < 2 standing sources beside them').toEqual([])`, `expect(pending, 'at rest within 400 water steps').toBe(0)`).
- [ ] **Step 3: Run it.** `npx vitest run --project unit test/unit/simHandler.test.ts -t 'S1'` → PASS at once: S1 adds no code; the behaviour is Tasks 13-14's. **The failure check:** set `PERMANENT_BODY_VOXELS` to `1e9` in `src/sim/simLimits.ts` in the working tree, run again → FAIL on the untouched voxels' class (the lake reads finite and drains), then restore the file (`git diff --exit-code src/sim/simLimits.ts` empty). A failure without the mutation is a Task 13-14 bug, fixed test-first in its module.
- [ ] **Step 4: Docs.** `README.md`: "Saves from SP7c open unchanged. A big lake you partly drained in SP7c stays as it was where you drained it: SP7d does not refill it, and once you touch it again its edge grows short flows (at most 12 blocks) instead of draining further." The spec §9.5 gains `**As built (Task 23):** S1; the case in \`test/unit/simHandler.test.ts\` (S1).`; `### Water` the region and the readings.
- [ ] **Step 5: Verify (the tier rule)**, as Task 20's Step 8 (no `QUICK` line: no metric changes).
- [ ] **Step 6: Commit** `test(sim): S1, an SP7c save with a drained big lake opens under SP7d (SP7d §9.5)` — `git add test/unit/simHandler.test.ts README.md docs/superpowers/specs/2026-12-15-sp7d-water-simple-measure-design.md`; both trailer lines.

### Task 24: Review-link scan (`smallCave`, `bucketPlain`, narratives) + smoke shots

**Lane:** water. **Depends on:** 16, 19.

Spec §12.1, D8 (the user's proposal 2: `floodedCave` now stays full; a new small closed cave shows small water still draining), D4, D5. Headless (SwiftShader); no screen, no user.

**Files:**
- Create `docs/superpowers/specs/assets/sp7d/water.examples.json` (id `'sp7d.water.examples'`, seed '42', `source` per scan; per pose its profile, tier, head, action and note, `water.examples.json` of SP7c's form) and `docs/superpowers/specs/assets/sp7d/review-<link>[-<t>s].png` (`SP7D_SHOTS`).
- Modify `test/tools/uiSmoke.ts`: SP7d's block after SP7c's (:1876-1973); `sp7dShots(t)` after `simShots` (:7549-…), called under `--shots` right after it (:7609); the header (:200-221) names SP7d's shots.
- Modify `test/unit/uiSmoke.test.ts` (the SP7d tests beside SP7c's, :3021-3250; the import list :130-131).
- Modify `test/harness/impactMap.ts` only if `DATA_EDGES` does not already cover `docs/superpowers/specs/assets/sp7d/` for `test/unit/uiSmoke.test.ts`.
- Modify the SP7d spec (`### Water`: one link per pose with its action and what it shows).

> **Resolved (plan):** `test/harness/impactMap.ts` joins Task 24's files when needed. `uiSmoke.test.ts` reads the new `assets/sp7d/water.examples.json` and PNGs; Task 4's arch test "every data read under test/** is declared (SP7d D18)" fails unless `DATA_EDGES` covers them. If Task 4 declared `test/unit/uiSmoke.test.ts` → `docs/superpowers/specs/assets/` (a prefix), nothing changes; else this task adds `docs/superpowers/specs/assets/sp7d/`, and since `impactMap.ts` is a global trigger its verification is the full selection.

**Interfaces:** Consumes `SP7C_POSES`, `SP7C_AT`, `Sp7cAction` (:1891), `caveQuery`, `profileHash`, `SHOT_RD`, `WiTest.edit`, `WiTest.take`. Produces `SP7D_POSES` (`smallCave`, `floodedCave`, `springFall`, `farSeaCave`, `bucketPlain`, `lakeRim`, `lakeBySea`; `satisfies Record<string, CaveExamplePose & { readonly profile: Sp7aProfile }>`), `type Sp7dPoseId`, `SP7D_POSE_IDS`, `interface Sp7dAction extends Sp7cAction { readonly take?: true }`, `SP7D_ACTIONS`, `SP7D_AT`, `sp7dPose`, `sp7dLink`, `sp7dShotQuery`, `SP7D_SEQUENCES`, `SP7D_NIGHT_VISION`, `sp7dShotFile`, `SP7D_SHOTS`; the smoke's `--shots` takes SP7D's sequences into `assets/sp7d/`. `smallCave` is a closed body of about 200-1,000 voxels that fits R-A′'s footprint (the candidate at `assets/sp7c/water.examples.json:34`, **UNCONFIRMED**, checked by the scan); `bucketPlain`: place, spread, take with nothing left, and a take on the big lake beside it refused.

Determined here **(plan)**: `SP7D_SEQUENCES` = `smallCave` 0, 60 (draining); `floodedCave` 0, 30 (a ≤ 12-block flow, the cave full); `springFall` 5, 25, 45 (cut, restored, the lake full); `farSeaCave` 0, 60 (full); `bucketPlain` 0, 10, 20 (placed, spread, taken); `lakeRim` 0, 60 (still drains); `lakeBySea` none (one shot). `SP7D_NIGHT_VISION` = `['smallCave', 'floodedCave', 'farSeaCave']`. A take action is `{ at, state: SMOKE_STATE.air, fluid: 0, afterS, take: true }` (`state` and `fluid` unused), replayed through `__wiTest.take`. `bucketPlain`'s actions: the full bucket (`SMOKE_FULL_BUCKET`) on the plain at 0 s, the take at the same voxel at 15 s (reply `'ok'`), a take on the big lake's surface voxel at 16 s (a refusal naming `permanent`). `springFall`'s: SP7c's two, plus a stone placed beside the cut fall at 2 s (§12.1: "extra blocks only diverting a ≤ 12-block stream"). `sp7dShotFile` is `sp7cShotFile`'s rule.

- [ ] **Step 1: The scans** (scratch, H, one group at a time; each named in the JSON's `source`): `smallCave`: closed generated bodies of 200-1,000 voxels whose voxels `createPermanence` classes `CLASS_FINITE` (R-A′: `footprintFitsAxis` on x and z), with a solid rim voxel between the body and a dry net or a drop, an eye on the dry side 6-12 blocks away with clear lines to the rim and to a body voxel; SP7c's candidate first ("the other pond … 464 voxels … opens only into a cave pocket of 167 voxels", `assets/sp7c/water.examples.json:34`), its fit recorded either way. `lakeRim`: its 89-voxel pond's class re-read; finite → kept as SP7c's; permanent → the cause to the controller, who decides (a finding; `smallCave` keeps "small water still drains"). `floodedCave`, `springFall`, `farSeaCave`, `lakeBySea`: SP7c's poses re-read (each body permanent now: `classOf` and its size, §12.1's 110,540, 195,014, 11,698 voxels). `bucketPlain`: SP7c's plain voxel and the big lake's surface voxel beside it (121,334 voxels, permanent). The JSON written.
- [ ] **Step 2: Write the failing tests** (`uiSmoke.test.ts`, `describe('SP7d's review links (SP7d spec §12.1)')`):
  - `SP7D_POSES and SP7D_ACTIONS mirror the committed poses and actions`: `[file.id, file.seed]` equals `['sp7d.water.examples', '42']`; `SP7D_POSE_IDS` equals `['smallCave', 'floodedCave', 'springFall', 'farSeaCave', 'bucketPlain', 'lakeRim', 'lakeBySea']`; each pose and action equals the JSON's.
  - `smallCave is a closed finite body of 200-1,000 voxels that fits R-A′ (the scan's record)`: the JSON's `smallCave.voxels` in [200, 1000], its `fits` true, its `class` `'finite'`.
  - `bucketPlain places, takes, and takes on the big lake`: `SP7D_ACTIONS.bucketPlain.map((a) => [a.afterS, a.take === true])` equals `[[0, false], [15, true], [16, true]]`; the first's fluid is `SMOKE_FULL_BUCKET`; only `bucketPlain` holds a take.
  - `SP7D_AT by terrainSolidAt` (SP7c's rule, as its test at :3074-3097); `sp7dLink`/`sp7dShotQuery` (as :3101-3118).
  - `--shots writes SP7d's sequences …`: `SP7D_SEQUENCES` and `SP7D_NIGHT_VISION` equal the plan's; `SP7D_SHOTS` lists `review-small-cave-0s.png` … `review-lake-by-sea.png`; each file under `assets/sp7d/` is a 1400 × 900 PNG; `sp7dShots`' body replays takes through `__wiTest.take` and calls `openCavePage(t, sp7dShotQuery(id), `.
- [ ] **Step 3: Run, expect FAIL.** `npx vitest run --project unit test/unit/uiSmoke.test.ts -t 'SP7d'` → FAIL (`SP7D_POSES` not exported).
- [ ] **Step 4: Implement** the block (literals from Step 1, docs naming the scans) and `sp7dShots(t)` (`simShots`' form: each link on a page of its own at `sp7dShotQuery(id)`, night vision for `SP7D_NIGHT_VISION`, the actions at their `afterS` (`__wiTest.edit` or `__wiTest.take`; a reply other than the expected `'ok'`, or the lake take not refused `permanent`, is a smoke failure), a shot at each sequence second, else one 2 s after the actions).
- [ ] **Step 5: Run, expect PASS** except the PNG test: `npx vitest run --project unit test/unit/uiSmoke.test.ts` → only the PNG test fails (no file yet).
- [ ] **Step 6: The smoke and the shots.** H `node test/tools/uiSmoke.ts` (its own free port, never 5183, 4190, 4211 or 4173; its own `mktemp -d /tmp/wi10-XXXX` profile removed through its variable; headless; stopped by its PID): green, `?selftest=1` 68/68. Then H `node test/tools/uiSmoke.ts --skip-build --shots "$(mktemp -d /tmp/wi10-shots-XXXX)"`; review each sequence: `smallCave` draining down to its gap; `floodedCave` and `farSeaCave` staying full with a short flow at the rim; `springFall`'s fall cut and restored, the lake full; `bucketPlain` leaving nothing after the take; `lakeRim` draining. A sequence that does not show it → the controller (a finding, not a re-pose for looks). `SP7D_SHOTS` copied into `docs/superpowers/specs/assets/sp7d/`.
- [ ] **Step 7: Run, expect PASS.** `npx vitest run --project unit test/unit/uiSmoke.test.ts` → PASS; `npx vitest run --project arch test/arch/impactMap.test.ts` → PASS (`DATA_EDGES` per the note above).
- [ ] **Step 8:** the SP7d spec's `### Water`: per pose its link `/?at=x,z&y=…&yaw=…&pitch=…&rd=12#<hash>` (`sp7dLink`), its action and what it shows.
- [ ] **Step 9: Verify (the tier rule)**, as Task 20's Step 8 (no `QUICK` line).
- [ ] **Step 10: Commit** `test(tools): SP7d's review links and shots (SP7d §12.1)` — `git add test/tools/uiSmoke.ts test/unit/uiSmoke.test.ts docs/superpowers/specs/assets/sp7d/water.examples.json docs/superpowers/specs/2026-12-15-sp7d-water-simple-measure-design.md`, each PNG of `SP7D_SHOTS` by explicit path, and `test/harness/impactMap.ts` when changed; both trailer lines.

### Task 25: Master §14 items 6, 7, 9; spec as built

**Lane:** main. **Depends on:** 15, 19, 21, 24.

Spec §14 items 6, 7, 9; module layout; D1-D24 as built. Pins reading text this task rewords are rewritten in place, each named in the commit message.

**Files:**
- Modify the master `docs/superpowers/specs/2026-09-26-architecture-design.md`: §4.11's Rules list (M:1219-1227) and a paragraph after it; §6.4's rows C7 (M:1565), A2 (M:1569), F2 (M:1599), F3 (M:1600); §1's sim line (M:158) and the test entry after SP7c's line (M:228).
- Modify `test/arch/masterSpec.test.ts`: three tests in `describe('master spec amendments (SP7d §14)')`; pins rewritten in place where they fail: MST:5291-5309 (`§4.11's rules as built (SP7c spec §16 item 7)`: compared against SP7c's item 7 with the two SP7d substitutions below applied), MST:4088, :4120, :5346, :5461, :5478 (the A2, F2, F3 rows), MST:2550, :4138, :4597 (the C7 row).
- Modify the SP7d spec: the module layout and the decisions as built; every **(plan)** call of Tasks 1-24 recorded in `### Water` or `### Measurement` with the task that made it.

**Interfaces:** Produces the MST tests "SP7d spec §14 item 6", "… item 7", "… item 9", each reading the master text the spec fixes.

The texts **(plan: the spec fixes the clauses; the plan places them)**:
- **Item 6.** Rules bullet 1 (M:1220) becomes `- permanent and finite water (the user's classes, derived from the generator at first touch; generated lake or cave water is permanent when its body is joined to open water, holds more than 1,000 voxels, or does not fit the 3 × 3 window of every column it occupies (R-A′); the search walks lake and cave proto water alike; amended by SP7d);`. Bullet 5 (M:1224): after `shares in eighths toward the nearest voxel with room below` insert ` (the room mask applies only when a room side is a candidate, SP7d)`. After the list, before `**Activation.**`: `**The bucket (SP7d).** The empty bucket's take on finite water holding less than 8/8 gathers up to 8 eighths of connected finite water within 2 blocks, from at most 8 voxels, in the same undo step; on permanent water it is refused and changes nothing.`
- **Item 7.** F2's description: `worst-case flood (SP7d, approval II: the heavier, by updates to rest, of a maximal water paste of 32,768 voxels released by an edit into a ≥ 100k-voxel dry cave net and a big permanent body breached into such a net)`, its parenthesis `… amended by SP7a, SP7b, SP7c, SP7d)`, bounds unchanged. A2's description gains before its parenthesis `; SP7d: \`farSeaCaveShare\` gated 0 on quick caves (0 by construction under R-A′)` and `(amended by SP7a, SP7c, SP7d)`; its bounds cell ends `; \`farSeaCaveShare\` 0`. F3's description gains `; SP7d: \`spillRederive\` recorded (a big lake's spills run to rest after every water voxel is scheduled, and after one edit inside the lake)` and `… SP7c, SP7d)`. C7's `SP7d owning its final definition and bound` → `SP7f owning its final definition and bound (→ SP7f)`.
- **Item 9.** M:158 exactly `    sim/fluidSim.ts permanence.ts simReader.ts permanentFlow.ts drainMap.ts simAccess.ts (SP7c) edits.ts diffStore.ts (SP5a) simLimits.ts editLimits.ts (SP7d)   L2` (as Tasks 2 and 13 left it: appended, so the `sim/fluidSim.ts` head and MST:1432 hold); after M:228 the line `        (SP7d: the impact map in harness/impactMap.ts, harness/browserMap.ts and harness/sentinels.ts; the selector in tools/select.ts)`.

- [ ] **Step 1: Write the failing tests** (SP7d describe):
  - `§4.11's classification, the share's room mask and the bucket's take as built (SP7d spec §14 item 6)`: the §4.11 slice contains each item-6 text above verbatim; it no longer contains `a flooded cave is sea-connected when a search through cave water inside its column's 3 × 3 reaches the sea or a river`; the Rules list still has 8 bullets.
  - `§6.4's F2, A2, F3 and C7 rows as built (SP7d spec §14 item 7)`: `line('| F2 |')` starts with `| F2 | worst-case flood (SP7d, approval II: ` and its bounds cell is unchanged; `line('| A2 |')` contains `\`farSeaCaveShare\` gated 0` and ends `; \`farSeaCaveShare\` 0 |`, and `THRESHOLDS.A2.farSeaCaveShare` equals `{ max: 0, activeFrom: 'SP7d', tiers: ['quick', 'full'] }`; `line('| F3 |')` contains `` `spillRederive` recorded `` and `THRESHOLDS.F3` has no `spillRederive`; `line('| C7 |')` contains `SP7f owning its final definition and bound (→ SP7f)` and `THRESHOLDS.C7.waterWall.activeFrom` is `'SP7f'`.
  - `§1's sim entry and test entry name SP7d's modules, which exist (SP7d spec §14 item 9)`: `layoutEntry(/^\s+sim\/fluidSim\.ts /).trim()` equals the item-9 line trimmed; `readdirSync('src/sim')`'s `.ts` files sorted equal the line's ten tokens sorted; the test entry holds the SP7d line, each of its four files exists.
- [ ] **Step 2: Run, expect FAIL.** `npx vitest run --project arch test/arch/masterSpec.test.ts -t 'SP7d'` → FAIL (the texts absent).
- [ ] **Step 3: Write the master text** (item 6, 7, 9 as above).
- [ ] **Step 4: Run the whole file.** `npx vitest run --project arch test/arch/masterSpec.test.ts` → the three PASS; the pins listed in Files that now fail are rewritten in place to the new text (no assertion dropped; each keeps checking what it checked, on the amended text), then the file PASSES.
- [ ] **Step 5: The spec as built.** The module layout (S7d:122-149) matches the code (`git diff --stat 37508096 -- src test .github`); each decision D11-D24 gains an "As built" clause where the code differs from its text; every **(plan)** call listed in `### Water` / `### Measurement` with its task.
- [ ] **Step 6: Verify (the tier rule)**, as Task 20's Step 8 (only master, MST and spec change: arch always runs; no `QUICK` line).
- [ ] **Step 7: Commit** `docs(sp7d): master §4.11, §6.4 and §1 as built; their pins (SP7d §14 items 6, 7, 9)` — `git add docs/superpowers/specs/2026-09-26-architecture-design.md test/arch/masterSpec.test.ts docs/superpowers/specs/2026-12-15-sp7d-water-simple-measure-design.md`; the message names each pin rewritten in place (MST line and title); both trailer lines.

### Task 26: Laptop session, user-gated: `sim.tick`, `sim.classify` re-recorded; L15 re-posed measured; leg calibration; the whole-script cell

**Lane:** user + agent. **Depends on:** 12, 21, 24, 25.

Spec §3, §6.1-§6.3, §10.1 (P1 and G1 L15 rows), §16 (P1, L15 rows), D9, D10, D21. The user's priority 2: one attended session for every Chrome and Node measurement SP7d needs. Gated cells come only from the whole script; leg runs are data.

**Files:**
- Create (by the tools) `docs/superpowers/specs/assets/sp7d/bench-iris-chrome.json` (the whole script), `docs/superpowers/specs/assets/sp7d/sim-tick.json`, `docs/superpowers/specs/assets/sp7d/bench-iris-chrome-legs-L0-L6+L7-L14+LW+LR+L15.json` (the leg calibration, recorded **(plan: committed as the calibration's evidence; never gated)**), and each cell `select.ts` lists `STALE` among `COMMITTED_CELLS` (`bench-iris-chrome-w4.json`, `flight-iris-chrome.json`, `enter-iris-chrome.json` when stale).
- Modify `test/baselines.json` (re-recorded rows with provenance, by `npm run bench:record`).
- Modify the reads to `assets/sp7d`: `test/tools/measureChrome.ts:86` (`ASSETS`, its doc :80-85), `test/unit/measureChrome.test.ts:117-119`, :169-172; `test/metrics/g1.metric.ts` (`ASSETS_SP7D` beside `ASSETS_SP7C`, :218; every gated Iris read, :244-245, :564-565, :832-833, :1170, :1218, and `othersDir`/`dirLabel` :283-301 sp7d-first; the header :205-210); `test/unit/benchFiles.test.ts` (:13-16, :21); `test/bench/noise.bench.ts:105` (`SIM_TICK_PATH`; its doc :104, :418); `test/metrics/fluidSimF2.metric.ts` (`SIM_TICK_JSON`, moved there from `fluidSim.metric.ts:752` by Task 21c) and its header; `test/harness/browserMap.ts` (`COMMITTED_CELLS`); `BENCH_UNIT_BANDS`, Step 10 (as built in `test/harness/benchUnitBands.ts`, Task 26b, SDD rulings R39); `test/harness/impactMap.ts` (`DATA_EDGES`).
- Modify `test/tools/measureChrome.ts` and `test/unit/measureChrome.test.ts` for `--legs`' band verdict per unit (Step 10).
- Modify the SP7d spec (`### Laptop session`; `## Threshold log` for the re-recorded baselines, the leg calibration and the sentinel bands).

> **Resolved (plan):** `test/harness/impactMap.ts` joins Task 26's files. Its `DATA_EDGES` names `test/metrics/fluidSimF2.metric.ts` → `docs/superpowers/specs/assets/sp7c/sim-tick.json` (Task 4's example, moved with F2's tests by Task 21c) and `test/bench/noise.bench.ts`'s read; moving both reads to `assets/sp7d/` makes Task 4's arch tests ("every data read under test/** is declared"; "every declared path exists") fail unless the table moves in the same commit. `impactMap.ts` is a global trigger, so the task's selection is full.

**Interfaces:** **STOP** for the user's GPU conditions and presence; the EC check right before each run (**STOP** on a cap). Node: H `npm run bench:record` (P1 within gates; `sim.tick` p95 ≤ `SIM_TICK_P95_MAX_MS` 4 through its p99, `test/bench/gates.ts:72`; `sim.classify` recorded). Chrome: `npm run measure:chrome -- --route bench --gpu iris` (the gated cell); each unit alone `--legs <unit>` beside it, the difference logged (the leg calibration, data only); each unit's sentinel band (spec §5.2) derived from SP7c's spread and the calibration, and `--legs`' verdict per unit; the stale cells. A gated L15 or P1 miss is a **STOP** (no gate loosened).

The reads **(plan)**: a gated Iris read takes `assets/sp7d/<file>` when that file is committed there, else `assets/sp7c/<file>` (a cell that is not stale stays where it was measured); `COMMITTED_CELLS` points each cell at the directory it is read from.

- [ ] **Step 1: Write the failing tests** (the reads move before anything is measured, so the tools write into `assets/sp7d/`): `measureChrome.test.ts:117-119` and :169-172 → `expect(ASSETS).toBe('docs/superpowers/specs/assets/sp7d')`, retitled `every route writes to assets/sp7d since SP7d (SP7d spec §6.3); SP4a's-SP7c's files stay where they are`; `benchFiles.test.ts`: the Iris reads through `ASSETS_SP7D` with the sp7c fallback; Task 7's `COMMITTED_CELLS` test (in `test/unit/impactMap.test.ts` or `select.test.ts`, where Task 7 put it) → the bench cell and `sim-tick.json` under `assets/sp7d/`.
- [ ] **Step 2: Run, expect FAIL.** `npx vitest run --project unit test/unit/measureChrome.test.ts test/unit/benchFiles.test.ts` → FAIL (`ASSETS` is `assets/sp7c`).
- [ ] **Step 3: Implement** the path changes listed in Files (no measurement yet). `npx vitest run --project unit test/unit/measureChrome.test.ts` → PASS; `benchFiles.test.ts` and `fluidSimF2.metric.ts`' `F2.tickP95Ms` stay red until Step 7's files exist.
- [ ] **Step 4: STOP for the user.** The controller asks, in Spanish, for the session: the user present for about 1.5-2 h **(estimate: the bench record and passes ~25 min, the whole script ~15 min, the leg calibration ~10 min, up to three stale cells ~35 min)**; PRIME on-demand; eDP-1 at 240 Hz primary or HDMI-1 disconnected by the user; the screen on and unlocked; AC plugged. Nothing is measured before the answer; the conditions are confirmed again after any resume or sleep.
- [ ] **Step 5: The EC check** (Global Constraints: AC online; 6 then 20 own busy threads for 16 s, sampled at 5, 10, 14 s while busy, top-N mean and `x86_pkg_temp`, stopped by their PIDs). A cap or AC offline → **STOP** for the user's EC reset; nothing measured. Repeated right before each run below; each reading in `### Laptop session`.
- [ ] **Step 6: The stale list.** `node test/tools/select.ts --base 37508096 --json` → its `staleCells` (file, key, reason) recorded; they name the Chrome runs of Step 9.
- [ ] **Step 7: Node** (as built: run after Step 10, so the cells carry the `bench` fingerprint of the bands' final place). The EC check; H `npm run bench:record` (refuses while an absolute gate fails; writes `test/baselines.json` with provenance and `assets/sp7d/sim-tick.json` on Task 21's flood). Then gated H `npm run bench`, the EC check before each, until three consecutive passes within 6 runs (SP7c rulings R22): `sim.tick` p99 ≤ 4 ms, every row within its gate and +30 % of the baselines; `sim.classify`'s figures (the lake searches, §9.2) recorded. A `sim.tick` miss after R22 → **STOP for the user** with the figures (the early-stop search lever, §9.2, is offered, not built; no gate loosened).
- [ ] **Step 8: Chrome, the gated cell.** H `npm run build`; the EC check, load ≤ 1.0, the hottest zone recorded; `npm run measure:chrome -- --route bench --gpu iris` (the tool's own Chrome on a fresh profile, a cold shader cache) → `assets/sp7d/bench-iris-chrome.json`; the pacing gate 4.165 ± 0.05 ms read from the file (outside it → the run does not count; the user's display conditions re-checked).
- [ ] **Step 9: Chrome, the calibration and the stale cells.** The EC check before each: `npm run measure:chrome -- --route bench --gpu iris --legs L0-L6,L7-L14,LW,LR,L15` (one fresh page per unit); then each stale cell of Step 6 (`--workers 4`, `--route flight`, `--route enter`). For each unit, its legs' figures alone against the whole script's same legs: the difference per G1 part in `## Threshold log` as data (`- <date> — SP7d Task 26: leg calibration, <unit> alone vs the whole script: <part> <a> vs <b>; data only, not a gate (§6.2).`).
- [ ] **Step 10: The sentinel bands (spec §5.2; the controller's ruling, 2026-12-15).** For each standalone unit of `BENCH_UNITS` and each G1 part its legs feed: the band is the calibration run's reading of the unit alone (Step 9) ± SP7c's committed spread for the same part (the max − min over SP7c's committed Iris cells, `assets/sp7c/bench-iris-chrome.json` and `bench-iris-chrome-w4.json`, widened to the spread SP7c's ledger recorded for R67's idle-main frames and R37's `sim.tick` misses where those name the part), normalised by the calibration ratio as `test/bench/gates.ts` does. Test first, in `test/unit/measureChrome.test.ts`, "the sentinel bands (SP7d §5.2)": `Object.keys(BENCH_UNIT_BANDS)` equals `BENCH_UNITS`; `unitBandVerdict` reads a unit JSON inside every band as `{ inBand: true, outside: [] }` and one with a part past its band as `inBand: false` naming that part; `npx vitest run --project unit test/unit/measureChrome.test.ts -t 'sentinel bands'` → FAIL (the exports missing), then implement → PASS. Write the bands:
  - `test/harness/browserMap.ts` (the browser map's data, plain Node; as built, Task 26b, SDD rulings R39: `test/harness/benchUnitBands.ts`, a data module outside the Node bench's closure) gains `export const BENCH_UNIT_BANDS: Readonly<Record<BenchUnit, Readonly<Record<string, readonly [lo: number, hi: number]>>>>`, with a doc naming the derivation, the calibration run's file and the date.
  - `## Threshold log` gains one line per unit: `- <date> — SP7d Task 26: sentinel band, <unit>: <part> [<lo>, <hi>] (the calibration's <c> ± SP7c's spread <s>); data for leg runs, never a gate (§5.2, §6.2).`
  - `test/tools/measureChrome.ts` gains `export function unitBandVerdict(unit: BenchUnit, page: unknown, bands = BENCH_UNIT_BANDS): { readonly unit: BenchUnit; readonly inBand: boolean; readonly outside: readonly string[] }`. After a `--legs` run, the tool prints one line per unit: `<unit>: in band`, or `<unit>: out of band (<part> <v> outside [<lo>, <hi>])`. A unit out of band is re-run once on a fresh page load. If it is still out, the tool prints `<unit>: still out of band; escalate: run the whole script (--route bench without --legs)` and exits 0: the controller then runs the whole script under Step 8's conditions.
  Leg runs still never gate a cell: the verdict is printed and stored in the leg JSON as `bandVerdicts`, and `legRunProblem` (Task 8) still refuses every leg file as a gated read.
- [ ] **Step 11: Check the gates.** H `npx vitest run --project metrics-quick test/metrics/g1.metric.ts --maxWorkers=4` → every G1, G1.enter and G2 part on the read files within its gate, L15's five parts on the re-posed flood; `npx vitest run --project unit test/unit/benchFiles.test.ts` → PASS; H `npx vitest run --project metrics-fast test/metrics/fluidSimF2.metric.ts --maxWorkers=4 -t '^F2$'` → `F2.tickP95Ms` ≤ 4 from `assets/sp7d/sim-tick.json`. A gated L15 or P1 part missed → **STOP for the user** (no gate loosened).
- [ ] **Step 12: Log.** `## Threshold log`: `- <date> — SP7d Task 26: test/baselines.json re-recorded on the re-posed flood (sim.tick p50 <a> ms, p95 <b> ms; sim.classify p50 <c> ms; …), not a gate change.`; `### Laptop session`: every run with its conditions, EC readings, pacing, hottest zone and figures.
- [ ] **Step 13: Verify (the tier rule)**, as Task 20's Step 8 (`impactMap.ts` makes it the full selection; the bench and Chrome lines it prints are this session's own runs, not repeated).
- [ ] **Step 14: Commit** `perf(bench): SP7d's laptop session: sim.tick, sim.classify and the Chrome cells on SP7d's code (SP7d §6, §10.1)` — `git add` each JSON under `docs/superpowers/specs/assets/sp7d/` by explicit path, `test/baselines.json test/tools/measureChrome.ts test/unit/measureChrome.test.ts test/metrics/g1.metric.ts test/unit/benchFiles.test.ts test/bench/noise.bench.ts test/metrics/fluidSimF2.metric.ts test/harness/browserMap.ts test/harness/impactMap.ts docs/superpowers/specs/2026-12-15-sp7d-water-simple-measure-design.md` and the test file holding the `COMMITTED_CELLS` pin; both trailer lines.

### Task 27: Milestone: full H, G, metrics-full, smoke; whole-branch review; CI exit cold pair; exit commit

**Lane:** controller (main). **Depends on:** 26.

Spec §5.1 (milestone tier), §14 item 10, §16 (every exit criterion), §17, §18. Files: Step 0's fixes (one commit each); the master (§10's SP7e, SP7f and SP11 entries); MST (item 10's pins and the §14 completeness test); the SP7d spec (`### Milestone and exit (Tasks 27-28)`, Status); `CLAUDE.md` (:9 status), `README.md` (status :9; an SP7d paragraph after SP7c's, :37).

**Interfaces:** Consumes `MILESTONE_COMMANDS` (`select.ts --full`), every Exit criterion (spec §16). Produces: the whole-branch review (`git diff 37508096...HEAD`, Review Focus 1-5, every **(plan)** call); the full pass, each command under H (a miss the map should have caught is a map bug); `spillRederive` non-zero → **STOP**; two cold full-pass CI runs ≤ 6:00 with 20 jobs (`gh workflow run ci.yml --ref sp7d/water-simple-measure -f full=true`, the ref's `regions-*` caches deleted before each), else **STOP**; `git diff --exit-code 37508096 -- test/goldens.json` empty; the exit commit, docs-only.

- [ ] **Step 0: The whole-branch review.** The controller runs superpowers:requesting-code-review over `git diff 37508096...HEAD` against the spec, this plan and Review Focus 1-5; the reviewer resolves its own cannot-verify items at HEAD. Beyond the per-task reviews:
  - every **(plan)** decision in the code as written or recorded in the spec (Task 25); each "Resolved (plan)" note as built;
  - Review Focus pins exist with their tasks' names: 1 (Task 18, `simEdits.test.ts`), 2 (Task 19), 3 (Task 17), 4 (Task 6, `select.test.ts`), 5 (Task 14, `permanence.test.ts`);
  - the generated world: `git diff --exit-code 37508096 -- test/goldens.json test/stateIds.lock.json test/schema-shape.lock.json` empty; `grep -n "GENERATOR_VERSION = 10" src/core/constants.ts` matches; `git diff 37508096 -- src/gen/ src/core/stage/registry.ts` empty; `git diff 37508096 -- src/core/constants.ts` adds no water constant (D13);
  - R-A′'s two writings (`src/sim/permanence.ts`, `test/harness/permanenceRef.ts`) independent (`grep -n "permanence'" test/harness/permanenceRef.ts` imports nothing from `src/sim/permanence.ts`) and agreeing (A2's four parts 0 and `farSeaCaveShare` 0 on full, Step 1);
  - layers: `sim/` reads no clock; `sim/` value-imports from `gen/` only SP7c's five files; `engine` imports `sim` type-only; the three leaves stay leaves (Task 2's arch test);
  - the selector's doubt paths: an unplaceable path, a global trigger and an unscoped `test/thresholds.ts` line each select everything (`select.test.ts`); CI's `resolveBase` doubts run the full path (`changes.mjs --self-test`);
  - the bench: the quiet-sim barrier and a fresh page per unit; no leg run read as a gated cell (`g1.metric.ts`' refusal, Task 8);
  - the history and clipboard formats unchanged (`git diff 37508096 -- src/persist/saves.ts` keeps `normalizeHistory`'s record shape); undo of a gather-take exact (Tasks 18-19);
  - §18's hand-offs true of the code;
  - fixes: test-first, one commit each (`fix(sp7d): …`), each verified by the tier rule from its parent; **STOP for the user** on a finding that would change generated output, a user decision (S1, approvals I-II, the threshold, the split) or a gate.
- [ ] **Step 1: The full pass.** `node test/tools/select.ts --full` → `MILESTONE_COMMANDS`; each under H, one at a time, `free -m` ≥ 6,000 MB before each; a metrics-full file SIGKILLed is re-run alone at `--maxWorkers=2` (R43). Expected against bounds: H and G green, `git diff --exit-code HEAD -- test/goldens.json` empty; F1 `convergeTicks` ≤ 40, `tickLogDiffs` 0, `volumeDrift` 0 (gather and shore fixtures included), `returnMismatch` 0, `restTicks` ≤ 20,000; F2 (re-posed) `updatesOverCap` 0, `diffBytesPerVoxel` ≤ 5.25, `remeshHz` ≤ 10, `tickP95Ms` ≤ 4; F3's four 0, `spillRederive` recorded; DT1 `simDiffs` 0; A2's four permanence parts 0 and `farSeaCaveShare` 0; every other active part within its bound; the smoke green with `?selftest=1` 68/68 and "IndexedDB contract: 10/10 passed". **The bench and Chrome lines (plan):** they count as run by Task 26 when `node test/tools/select.ts --base <Task 26's commit>` prints `BENCH none` and `CHROME none`; else the EC check (**STOP** on a cap) and H `npm run bench`, and the Chrome line under Task 26's conditions (**STOP for the user's GPU conditions**). Then `npx --yes bun@1 test/tools/goldensJsc.ts`: 68/68.
- [ ] **Step 2: Map bugs.** A failure in Step 1 that a task's selection did not run (its row absent from that task's `select.ts --base <its parent> --json`) is a map bug: a ruling in `.superpowers/` (never committed), a map fix test-first (`fix(sp7d): …`), and the affected tasks' selections re-run (`select.ts --base <their parents>` at HEAD, their new commands under H). The exit needs none open.
- [ ] **Step 3: `spillRederive`.** Its two `voxelsChanged` (Task 20's `.out/F3.spillRederive.json`, re-read in Step 1's quick run): 0 → recorded; non-zero and not yet put to the user → **STOP for the user** with Task 20's cause analysis (in Spanish); the user's answer verbatim in `### Milestone and exit`.
- [ ] **Step 4: Master at the exit**, its own commit before the CI runs (master and `test/arch/` only). Tests first (SP7d describe): `the later SPs' "Received from SP7d" lines (SP7d spec §14 item 10)`: `spEntry('SP7e', 'SP7f')`, `spEntry('SP7f', 'SP8a')` and SP11's entry each hold exactly one line starting `- Received from SP7d (its spec §18; amended by SP7d): `, with the key phrases: SP7e `R-A′`, `L12's backlog`, `measurement tiers`; SP7f `reset after a fall`, `drops saved ticks by genKey`, `milestone pass at its start`; SP11 `` `&legs=` ``, `re-posed L15`. And `every SP7d §14 item is pinned in this describe (SP7d spec §14; SP6a's P52 helper)`: `expectSectionItemsPinned(task, 'SP7d', '2026-12-15-sp7d-water-simple-measure-design.md', <§14's heading line, whole>, <§15's heading line, whole>, 'SP7d spec §14', 10)`. `npx vitest run --project arch test/arch/masterSpec.test.ts` → FAIL; write the three lines from spec §18 (SP7e: lava pools by R-A′ if one classifier is kept; the scheduling lever for L12's backlog unchanged; the measurement tiers apply. SP7f: every item §14 item 3 moved; SP7d's permanent bodies' spills follow the same permanent flows, so the reset after a fall applies to them; the bump drops saved ticks by genKey and invalidates every committed cell, an environment-class change for the fingerprints (D21); a milestone pass at its start. SP11: per-leg Firefox recordings (`&legs=`) for per-browser budgets; Firefox's sim cost re-read on the re-posed L15) → PASS; H `npm run typecheck && npm test`. Commit `docs(sp7d): master §10's "Received from SP7d" lines; the §14 completeness pin (SP7d §14 item 10)` — `git add docs/superpowers/specs/2026-09-26-architecture-design.md test/arch/masterSpec.test.ts`; both trailer lines.
- [ ] **Step 5: CI at the exit.** Push `sp7d/water-simple-measure` (the controller's). Two cold full passes: before each, `gh cache list --ref refs/heads/sp7d/water-simple-measure --key regions- --limit 100` and `gh cache delete <id>` for each listed; `gh workflow run ci.yml --ref sp7d/water-simple-measure -f full=true`. Per run: the job table (each job's time and vitest duration, its `nproc`/`lscpu` line), the wall (first job's start to last job's end), 20 jobs. Both ≤ 6:00 → done. Else **STOP for the user** with both tables: no job added, no sample reduced, the wall not raised (§7.2).
- [ ] **Step 6: Exit checks** (spec §16), each with its evidence in `### Milestone and exit`: CI (MP1's pairs, Step 5's); the map's selection on SP7d's own commits (each commit since MP0: `node test/tools/select.ts --base <c>^ --json` in a detached worktree as in Task 12 Step 3; its `full` and row count, and the selected share of `FILE_COST` per tier); the map complete and no map bug open (Steps 1-2); A2, F1-F3, DT1 (Step 1); P1 and L15 in Chrome, the leg calibration (Task 26); goldens in Bun (Step 1) and in Chrome (the smoke's selftest); Firefox's selftest pending for Task 28; S1 (Task 23); the smoke (Step 1); the user's check pending (Task 28). `git diff --exit-code 37508096 -- test/goldens.json` empty.
- [ ] **Step 7: Exit evidence and docs.** The spec's Status `implemented, awaiting the production check and the user's check`; `CLAUDE.md:9` and `README.md:9` the same for SP7d (the split's sentence: SP7d (simpler water, lighter measurement), SP7e and SP7f follow); `README.md`'s SP7d paragraph after :37 with Task 23's saves note inside it: what you see (big lakes and caves stay full, a broken rim gives a short flow that pulls back when plugged; small closed caves and your own water still drain; the bucket fills from a big lake without lowering it, and taking back water you poured leaves nothing; water poured at a big lake's shore spreads), the measured `sim.tick` p95 and L15's `floodP95`, and `assets/sp7d/` linked; `CLAUDE.md`'s `measure:chrome` paragraph (:32) names `assets/sp7d/` since SP7d, `--legs`, and the cells' `provenance`. H `npm run typecheck && npm test`.
- [ ] **Step 8: Commit** `docs(sp7d): exit evidence and docs`, docs-only — `git add docs/superpowers/specs/2026-12-15-sp7d-water-simple-measure-design.md CLAUDE.md README.md`; both trailer lines; pushed (the controller's); its CI wall recorded in Task 28.

### Task 28: Merge (go-ahead), production check, the user's Firefox check, "docs: SP7d complete"

**Lane:** user + controller. **Depends on:** 27.

Spec §12.1 (links), §12.2 (the user's check), §16 (goldens in Firefox; the user's check), D7 (S1), D10.

**Files:** create `docs/superpowers/specs/assets/sp7d/production-check.json` (SP7c's form, `assets/sp7c/production-check.json`: `task`, `date`, `url`, `gitHead`, `merge`, `servedBundle`, `localBundle`, `sameBuild`, `bundleCompare`, `ci`, `ecChecks`, `conditions`, `step0`, `chrome`, `firefox`, `script`) and `docs/superpowers/specs/assets/sp7d/production/*.png`; the user's Firefox leg recordings when made (`assets/sp7d/bench-iris-firefox-legs-<units>.json`, recorded); the SP7d spec (Status "complete"; "### The user's check" verbatim; §18 for observations routed); `CLAUDE.md`, `README.md`; the master and MST for any observation routed to a later SP.

**Interfaces:** **STOP** for the go-ahead; `git checkout main && git merge --ff-only sp7d/water-simple-measure && git push origin main` (a refused fast-forward is a **STOP**); `main`'s CI (a full pass by the push rule) green; **STOP** for the production GPU conditions before the agent's Chrome check (§12.1's links); **STOP** for the user's Firefox check (§12.2), including the Firefox `&legs=` recording of the units the stale list names. Commit `docs: SP7d complete` on `main`, pushed.

- [ ] **Step 1: STOP for the go-ahead and the GPU conditions.** The controller sends the user (in Spanish) Task 27's exit evidence summary and asks for the merge go-ahead and the GPU conditions (PRIME on-demand, eDP-1 at 240 Hz primary or HDMI-1 disconnected, the screen on and unlocked); nothing merges before the answer.
- [ ] **Step 2: An SP7c save with a drained lake (S1, §12.2)** **(plan: S1 met once on the deployed builds)**, while production still serves SP7c's `main` (37508096): the EC check, load ≤ 1.0, the hottest zone; the agent's headful Chrome on a fresh `mktemp -d /tmp/wi10-XXXX` profile (kept until Step 4, then removed through its variable) opens production at SP7c's `floodedCave` link, breaks its rim (`SP7C_ACTIONS.floodedCave`), waits 60 s while it drains, and saves "SP7d step 0 world"; recorded in `step0`: the world's id, its entry count, the drained voxels' count.
- [ ] **Step 3: The merge** (the controller's): `git checkout main && git merge --ff-only sp7d/water-simple-measure && git push origin main` (no merge commit, no force push; a refused fast-forward → **STOP for the user**). `main`'s CI (a full pass by the push rule) green, its wall recorded; the Vercel deploy watched (`gh api` deployment statuses); the served `index-*.js` against a local `vite build` of `main` (H, into `test/metrics/.out/task28/dist-main`): equal names and hashes (`sameBuild`).

**Note (2026-12-19, rulings R55-R57):** the spec's §12.2 supersedes what Steps 4 and 5 say about the drained lake ("not refilled", "it does not heal"): it comes back in part.

- [ ] **Step 4: Production, headful Chrome** (Step 2's profile; `MESA_SHADER_CACHE_DISABLE=true` in its env only; the EC check before, **STOP** on a cap or AC offline). Each `SP7D_POSES` link with shots in `assets/sp7d/production/`: `floodedCave` (the rim broken: a flow ≤ 12 blocks, the cave full; the HUD shows no large "+n deferred"); `springFall` (the fall cut and restored, stones placed near it, the lake full; the HUD's tick p95 there read against SP7c's 24.7 ms, spec §18: still above 4 ms → a backlog line in §18); `smallCave` (drains); `farSeaCave` (full); `bucketPlain` (place, spread, take: nothing left; undo of the take restores the water; the take on the big lake refused, no dent); `lakeRim` (drains); a bucket poured at a big lake's shore (spreads, §12.2); Step 2's world opened (untouched lake voxels as generated, the drained part not refilled; touched, flows ≤ 12 blocks); `?selftest=1` 68/68 and "IndexedDB contract: 10/10 passed"; page and console errors 0. Recorded in `chrome`.
- [ ] **Step 5: STOP for the user's check** (Firefox, by hand, in the user's own browser, on production), the links and the list sent in Spanish: a big lake's rim broken, plugged and pulled back, the lake full (`floodedCave` or `springFall`'s lake), no large "+n deferred"; `springFall`'s fall cut and restored with more blocks nearby; the small closed cave draining (`smallCave`); the bucket: place, spread, take with nothing left, undo of the take, the bucket on a big lake (no dent); water poured at a big lake's shore spreading; an SP7c save with a drained lake opened (S1: it does not heal; touched, flows ≤ 12 blocks; Step 2's world, or the user's own); production's `?selftest=1` in Firefox (68/68, IndexedDB 10/10); and the Firefox recording of the units Task 26's stale list names (`?bench=medium&legs=<unit>` per unit, the page's "Download JSON"), committed as recorded. The user's verdict and words go verbatim into `production-check.json`'s `firefox` and the spec's "### The user's check". A finding the user asks to fix in SP7d goes back test-first, needs another go-ahead before `main`, and the checks of Steps 3-4 it touches are re-run.
- [ ] **Step 6: Route the observations.** Each one not fixed in SP7d goes to spec §18 and master §10's receiving line (SP7e: lava, tools, the current; SP7f: the fronts and generated water; SP11: look and performance; or the backlog by the user's word), each pinned in place in Step 4 of Task 27's item-10 test (its key phrase added).
- [ ] **Step 7: Commit** on `main`: the spec's Status `complete (<date>)`; `CLAUDE.md:9` and `README.md:9` "SP7d … is complete (<date>, `GENERATOR_VERSION` 10, 68 goldens unchanged; the user's check …)"; H `npm run typecheck && npm test`; `docs: SP7d complete` — `git add docs/superpowers/specs/assets/sp7d/production-check.json docs/superpowers/specs/2026-12-15-sp7d-water-simple-measure-design.md CLAUDE.md README.md`, each PNG under `assets/sp7d/production/` and each Firefox file by explicit path, plus `docs/superpowers/specs/2026-09-26-architecture-design.md test/arch/masterSpec.test.ts` when Step 6 routed anything; both trailer lines; pushed (the controller's).

---

## Self-review

Assembled from the plan skeleton (every section but its per-task contract, which the tasks below carry) and the three task parts, then checked against the spec at 848ac217 and the code at 848ac217 by reading only (nothing built or run).

**Fixed inline:**
1. **`.superpowers/` is untracked, not git-ignored** (`git status` shows `?? .superpowers/`). Global Constraints corrected; `select.ts`' `changedFiles` drops it, with a test (Task 6). Otherwise every local selection would read `unplaceable .superpowers/…` and select everything.
2. **The §1 sim line (M:158).** Tasks 2, 13 and 25 disagreed on token order. One line throughout: `… (SP5a) simLimits.ts editLimits.ts (SP7d)   L2`, appended so the `sim/fluidSim.ts` head and MST:1432's token hold. Task 13 now owns `simLimits.ts`' half (master, MST:5525, files, commit paths); Task 25 no longer rewrites MST:5525.
3. **`simLimits.ts` joins `LEAVES`** (Task 13), since Task 18's `protocol.ts` value-imports it.
4. **Threshold scoping hole:** unit files read `THRESHOLDS` by id (`biomeTableModel`, `fileCost`, `metric`), so a scoped `test/thresholds.ts` hunk missed them. Rule (2) now also selects every unit and integration row whose closure holds `test/thresholds.ts`, with a test case (Task 3).
5. `StaleCell` was used by Task 6's `SelectReport` before Task 7 declared it: declared in Task 5. `selectForCi`'s signature now carries the threshold inputs its pinned behaviour passes (Task 9).
6. Task 15's new test title starts `A2:` and its run uses `-t '^(?:A2)\b'`, so the selector's id filter reaches it.
7. Wrong helpers in tests: `finiteEighths(world, box)` does not exist → `SimWorld.finiteEighths()` (Tasks 17, 19); `protocol.test.ts`' `edited` is a builder `edited(o)` at :1238, not a literal (Task 18); the non-Published gather case now states the fake's `published3x3(1, 0)` false (the writer's `unpublished: ['3,0']` could not give the stated result).
8. Line citations corrected: `CAP` is `permanence.ts:225`; the search state's reset is :688-689.
9. **Every writer's contract note resolved** as **(plan)** text in its task and reflected in the File map and Lanes: closures over every repo path (Task 3); the three extra data-read kinds, g1's exact files, the default worker entry by call site (Task 4); `benchFiles.ts`' `legRunProblem` (Task 8); `PLACED_BEFORE_SP7D` (Task 10); trial B's `integration-serial`, with `package.json`, `select.ts` and `select.test.ts` the CI lane's until MP1 (Task 11); known reds (Task 13, as ruled below; a scoped Global Constraints rule); the test fakes (Tasks 18, 19); `impactMap.ts` in Tasks 24 and 26. The `voxelPalette` leaf's wider closure is marked (plan) against §4.2's "only `core/` constants" (Task 2).
10. **Spec coverage added:** Threshold-log lines for F3 `spillRederive` (Task 20) and F2/L15 re-posed (Task 21), as §13 asks, with no lock change; the map's selection on SP7d's own commits in Exit evidence (Task 27); §18's 24.7 ms `springFall` tick p95 re-read on production (Task 28); S7c §3.4's supersession noted (Task 17). Every D1-D24, §1-§18, §14 items 1-10, §16 row and §17 row maps to a task; the review-focus lines each have their test in the owning task (1: Tasks 18-19; 2: 19; 3: 17; 4: 6; 5: 14).
11. **Proportion:** Task 18's gather units became one table and Task 19's history tests assertion bullets (about 100 lines fewer); wording referring to "the skeleton" or "the contract" removed.
12. **Preflight:** every path the plan names exists at 848ac217 or is new or a fixture; about 120 line citations and symbols were opened and match (ids, sp.ts, sp.test.ts, the master lines, MST pins, edits.ts, protocol.ts, permanence.ts, fluidSim.ts, permanence.test.ts, voxels.ts, simScenarios.ts, simWorld.ts, fluidSim.metric.ts, gates.ts, noise.bench.ts, measureChrome.ts, bench.ts, changes.mjs, shardLib.mjs, unitShards.mjs, ci.yml, vitest.config.ts, package.json, fileCost.ts). Citations not opened follow their named symbols (header).

**Ruled by the controller (2026-12-15):**
- Ruled (controller, 2026-12-15): **known reds**: the alternative, matching spec D15 ("the A2 reference moves in lockstep"). The reference's R-A′ hunks (count, footprint, ring in `test/harness/permanenceRef.ts`) and `fluidStep.test.ts`' four-column-cave test moved into Task 13, and the reference's lake path (with `withheld` and `water.test.ts`' conditional lake case) into Task 14, so the selected H of Tasks 13 and 14 reads green. Task 15 keeps A2's re-read, the `farSeaCaveShare` gate, the global flood over lake water and the counts by reason. The only expected reds left are the bench flood pose (until Task 21), and DT1 (until Task 22) and F2 (until Task 21) only if they actually turn red. Global Constraints keeps a short known-red rule scoped to exactly those checks; the broad Tasks 13-22 window is gone. File map, Lanes, Interfaces, Files and commit paths of Tasks 13-16, and Tasks 12, 21 and 22's notes follow.
- Ruled (controller, 2026-12-15): **§5.2's Chrome sentinel bands**: Task 26 Step 10 derives each standalone unit's band from SP7c's committed spread and the calibration run, writes them to the Threshold log and to `BENCH_UNIT_BANDS` (in `benchUnitBands.ts` as built, Task 26b), and makes `measure:chrome --legs` print an in-band or out-of-band verdict per unit (re-run once, then escalate to the whole script). Leg runs still never gate a cell.
- Ruled (controller, 2026-12-15): **Task 1 Step 5 (3)**: `.superpowers/sp7c/decisions.md` (the 2026-12-13 routing entry) records the AskUserQuestion choices as "Cerrar SP7c; arranca SP7d (Recomendado)" and "Junto a la simplificación (Recomendado)". Task 1 quotes them with the "(Recomendado)" suffix and names them as option choices; "Queda anotado en el backlog" is the user's own words and stays.
- Ruled (controller, 2026-12-15): **SP12's stale pointer**: Task 1 amends SP12's "Received from SP6a" line (M:2121) from `` `C7.waterWall` (→ SP7d: …) `` to `` `C7.waterWall` (→ SP7f, by the SP7d split: …) ``, the rest verbatim, and rewrites the pins at MST:4342 and :4692. It follows the user's split, so no new user word is needed.
- Ruled (controller, 2026-12-15): **the plan's length** (about 2.9× the spec in lines, 3.4× in bytes) is accepted: the spec left the CI, bench and master-text detail to the plan, and the plan carries the master's exact text, the tests' assertions and the CI and bench behaviour. No further cut.
- Ruled (controller, 2026-12-15): the **(plan) readings** stand as recorded: golden rows are per producing file, not per key (§4.1), and G runs whole on any; "8 extra at most" (S7d:316) is read as at most 7 gathered; edits to `.github/scripts/changes.mjs` or a `.d.mts` reach no closure and select everything locally (safe for CI config).
