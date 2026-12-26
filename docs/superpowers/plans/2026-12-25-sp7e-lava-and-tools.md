# SP7e — Lava, and the tools meet the water — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Paste, cut, move and their undo wake the water around them, thin water dries, the empty bucket fills, streams push the player, and lava flows, comes to rest and turns to rock where it meets water.

**Architecture:** The running sim is extended, not doubled: one queue, one clock, one commit, one saved list of ticks. The permanent rule, the upstream walk, the classifier and the wake set take the fluid type as a parameter; a lava voxel takes its own small branch (`src/sim/lavaStep.ts`). Edits reach the sim as one batch that schedules only where fluid is near. New worlds carry a schema number that older builds already refuse.

**Tech Stack:** TypeScript (strict, `erasableSyntaxOnly`), Vite, Vitest, three.js, Node 24, Bun for the second golden check, GitHub Actions (`gh` at `~/.local/bin`). No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-24-sp7e-lava-and-tools-design.md` (approved 2026-12-25, options A (a) and B (a), and the empty bucket that fills, its U9), cited as S or "the spec". Binding. Code lines are cited at b7516a46 (code equal to `main` 6f64dcac); earlier tasks move them, so follow the named symbol. **(plan)** marks a choice the spec leaves open.

**Note (2026-12-26, Task 80):** the finished tasks (20, 44, 45, 47) still name quick `persist-render` as the shard of the lava files. Both, `lavaSim.metric.ts` and `dt1Lava.metric.ts`, run in `caves-presets-params` (S §16.1, §24.1).

59 tasks in five blocks; at the ratio of the last three SPs, 77-90 real ones.

| Block | Tasks | Ends with |
|---|---|---|
| A Ground and tools | 1-16 | a green push: tools, undo, dry rooms and torches work with water |
| B Thin water | 17-26 | a green push: drying, the bucket, a fair queue |
| C Lava | 27-47 | five pushes: the guard, obsidian, the fluid type, the clock, then moving lava in one |
| D Independent | 48-51 | the push and the ghost's fluids; may fill gaps after block A |
| E To the end | 52-59 | production and the user's check |

Tasks run in the order of their numbers, with two exceptions. Block D may fill gaps after block A. In block E the order is 52, 53, 54, the review of Task 57 (its Step 1) with its fixes pushed and green in CI, then 55, 56, the rest of 57, 58, 59: a change in `src/` after the measurements makes them stale.

The earlier specs are cited as S5b, S5c, S7a, S7b, S7c, S7d and S7f.

## Global Constraints

**From the spec**
- `GENERATOR_VERSION` stays 11. The 68 goldens stay equal **at every push**; exactly one is added, `sp7e.registry`. If one of the 68 moves it is a bug, not a version bump.
- **No existing gate is loosened, no sample is cut, no fixture's input changes.** New rows start at their final bound. A miss is a STOP.
- An untouched world, new or saved, never moves, dries or reacts by itself. A load creates no tick and no timer.
- 256 evaluations a tick for both fluids together (`SIM_MAX_UPDATES`); a water step is 5 ticks (1,280 places); every sixth step is lava's (floor(tick / 5) a multiple of 6: ticks 30-34, 60-64 …).
- Drying: `EVAPORATE_MAX_EIGHTHS` 2, `EVAPORATE_REST_TICKS` 600, `EVAPORATE_STEP_TICKS` 200, spread 0, 5, 10 or 15 ticks by `(x + z) & 3`. Never lava, never permanent water, never a byte equal to the generated one (bit 7 aside).
- Endless lava: levels 0, 2, 4, 6, drop search 2 blocks, no new sources. Small lava: fall, then shares of 1 eighth (`LAVA_SHARE_EIGHTHS`) while it holds at least 2 and the side holds at most 2 less; no search, no drain map.
- Small amounts are counted exactly: volume at the start = volume now + absorbed + evaporated + turned to rock.
- A step of paste, cut or move keeps a mark; its undo accepts by S §6.3's table. Click steps, and steps saved before SP7e, keep today's exact rule.
- The empty bucket fills at endless water or lava **without draining it** (the user's U9), with no undo step.
- `SCHEMA_VERSION` 6 → 7 (a migration that changes nothing), `WIWORLD_VERSION` 1 → 2, `lavaSim: 1`. A record that says 7 always holds parameters that went through `migrate`.
- Push: 0.014 blocks per tick each tick; range 0.007-0.020; never flying, in lava, ankle-deep or with the pointer free.
- Obsidian: id 65, colour [32, 16, 52], appended last; the generator never places it.
- Budgets: sim tick p95 ≤ 4 ms and within 1.3 × the baseline; flood edit → visible 50 ms; largest paste 2,000 ms; ghost slice 4 ms; first load with 4 workers 7,000 ms; GPU 150 MB; JS heap + 10 MB at most.
- CI: 20 jobs, none added, wall at or under **6:00 on two cold full passes**. New metric fixtures are quick and full only, never fast. At most one integration file more in `check`.
- If a rule of the lava needs a second exception, it goes to the user as a simplification, not into the code.
- Cut line, in this order: the ghost's fluids (tell the user), lava over water makes stone (only with the user's word), the push (only with the user's word).

**Commands and house rules**
- **H** (`<root>` is the absolute path of the main checkout) = `flock <root>/.superpowers/sdd/heavy.lock systemd-run --user --scope -q -p MemoryMax=6G -p MemorySwapMax=512M <one command>`. First `free -m` must show 6,000 MB available.
- A variable goes before H, or `H env VAR=1 cmd`. Several commands: `H sh -c '…'`. One heavy command at a time, in the foreground. `node test/tools/laptopParts.ts …` is **never** run under H: it takes the lock itself, so H around it would wait for ever.
- Heavy: `npm test`, any metric file, more than one unit file, the benches, a build, the smoke, Chrome. One unit or arch file runs without H.
- Vitest runs with `--maxWorkers=4`; `test/metrics/caves.metric.ts` and `test/unit/cavesMetric.test.ts` with 2. A run killed for memory is repeated alone at 2.
- **Select:** `node test/tools/select.ts --base <parent>` after the commit. Run every printed `H` and `G` line; a `QUICK` line only when the task changes a metric's definition or bound, or its brief names it.
- **G** (goldens): `rm -rf test/.cache/goldens-obs`, then the four `G` lines as printed (`G_STEPS`, `test/tools/select.ts:130`), then `git diff --exit-code HEAD -- test/goldens.json` with no output. Task 29 is the only one that adds to that file.
- **Select everything:** the files of `GLOBAL_TRIGGERS` (`test/harness/impactMap.ts:35`), among them `src/core/constants.ts`, `impactMap.ts`, `fileCost.ts`, `scan.ts`, `select.ts`, `vitest.config.ts`, `package.json`; and any path the map cannot place.
- A file read by a test is declared in `DATA_EDGES` (`impactMap.ts:73`), a bundled entry in `BUNDLE_EDGES`; `test/arch/impactMap.test.ts` checks both.
- **Tiers:** fast and quick run in CI, full by hand (`npm run test:metrics:full`). The full pass (`select.ts --full`) runs at the exit.
- `metricTest` fails a part with no `THRESHOLDS` row, and **each part is covered by exactly one `metricTest` call** (`coverageErrors`). Two calls of one id need different `outName`s. A figure only recorded is written by a plain `test(…)` to `test/metrics/.out/<name>.json`.
- **Lock:** only `npm run test:accept-thresholds` changes `test/thresholds.lock.json`; each new row has its line in the spec's threshold log in the same push. `npm run test:accept-state-ids` and `npm run test:accept-schema` are the only writers of the other two locks.
- A new unit file goes to `liveness` in `.github/scripts/unitShards.mjs`. With it, in the same commit: its name in `LIVENESS` of `test/unit/shards.test.ts`; that file's three counts raised by one (`LIVENESS` 13, the set 69 and `rest` `2 * 69` before Task 3); and its seconds under `unit` in `test/harness/fileCost.ts`, keyed by the bare name (as `bucketSlot: 0.3`). Nine tasks add one: 3, 8, 13, 17, 23, 29, 34, 36, 48. A new metric file falls in `rest` unless placed (`metricShards.mjs`).
- TypeScript strict with `erasableSyntaxOnly`. `src/` uses extensionless relative imports, so plain Node cannot import it. Modules Node runs directly (`test/tools/`) import no `src/`.
- `sim/` reads no clock. `gen/` exports no numeric data. The simulation's own constants live in `src/sim/simLimits.ts`, which imports nothing.
- Test first, seen failing for the stated reason. A timeout that passes alone counts as green. No assertion is loosened.
- **EC check** before any bench or Chrome run: AC online, then 6 and 20 busy threads sampled while busy. 20 threads near 1.3 GHz below 70 °C: STOP for the user's reset.
- Never use ports 5183, 4190, 4211 or 4173. Never stop a process you did not start.
- Stage explicit paths, never `.superpowers/`. History is never rewritten. The controller pushes; a merge needs the user's word.
- Each reviewer settles their own "cannot verify" items; there is no resolver.
- **Trailer:** every commit message ends with the two lines `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>` and `Claude-Session: https://claude.ai/code/session_017KT79LVpwX4NXM4qe2rjpL` (shown once here, not repeated below).

**How a task reads**
- In a test's code, a title followed by `…` (or by a comment) means that the title and its comment state the whole assertion: write exactly that.
- A figure read is written in the task's report, and in the spec where the task says so. Task 56 gathers them in the spec's "as built" section.
- "Tell the controller" and "STOP" mean: stop the task, report the figures, change no bound.

**Pushes.** Every task ends green in its own tests. A push waits only where the task's **Push** line says so: 9-11 in one push; **17-19 in one**; 22-23 in one; 27-28 in one; 30-33 in one; 34-35 in one; **36-47 in one**. No test is red on purpose at a push.

---

## File map

| File | Responsibility | Tasks |
|---|---|---|
| **New in `src/`** | | |
| `src/sim/wake.ts` | what a batch of edits wakes (S §6.2) | 8, 31 |
| `src/sim/fluidReturn.ts` | which emptied voxels take their generated fluid back (S §6.4) | 13, 14, 38 |
| `src/sim/lavaStep.ts` | a lava voxel's evaluation: the small plan, the endless flow, the reactions | 36, 37, 39, 40, 46 |
| `src/metrics/sp7eGoldens.ts` | the golden `sp7e.registry` | 29 |
| `src/player/current.ts` | the push of moving water on a body (S §8) | 48 |
| `src/ui/world/bucketSlot.ts` | the hotbar slot after a take or a pour (S §7.7) | 23, 43 |
| **Changed in `src/`** | | |
| `src/core/ids.ts` | `CURRENT_SP` | 1 |
| `src/core/params/migrate.ts` | `SCHEMA_VERSION` 7 | 27 |
| `src/sim/simLimits.ts` | the sim's constants | 17, 26, 34, 37; 21 and 47 if their rules fire |
| `src/sim/fluidSim.ts` | stepper, engine, loop | 2, 8, 11, 15, 17, 18, 19, 24, 26, 34-36, 39, 40; 46 and 47 if their rules fire |
| `src/sim/localFlow.ts` | the local rule and `wakeSet` | 2, 8, 31 |
| `src/sim/flowWalk.ts` | the upstream walk | 26, 31, 36 |
| `src/sim/permanence.ts` | the classifier | 5, 26, 30, 31 |
| `src/sim/simReader.ts`, `src/sim/simAccess.ts` | the sim's view of the world | 2, 8, 37 |
| `src/sim/edits.ts` | the edit batch | 8-11, 13, 14, 22, 32, 38, 43 |
| `src/world/blocks/fluid.ts` | the fluid byte | 32 |
| `src/world/blocks/fluidRules.ts` | shared fluid rules | 15; 37 (a comment) |
| `src/world/blocks/defs.ts`, `index.ts`, `tags.ts` | the registry and its tables | 10, 29 |
| `src/textures/flatColors.ts`, `src/ui/crossSection/voxelPalette.ts` | obsidian's colour | 29 |
| `src/workers/protocol.ts` | messages and guards | 9, 12, 22, 32, 38, 42 |
| `src/workers/simHandler.ts` | the sim worker | 5, 8, 11-13, 18, 19, 22, 26, 34, 38, 42 |
| `src/engine/simClient.ts` | the page's end of the messages | 12 (only if `pending` needs a passage) |
| `src/persist/saves.ts` | records, history, migrations | 9, 27, 32, 42 |
| `src/persist/diffCodec.ts` | the column record | 19, 24, 32, 35 |
| `src/persist/wiworld.ts` | export and import | 28, 42 |
| `src/ui/worldsMenu.ts` | new worlds' records | 27, 42 |
| `src/ui/world/blockHistory.ts` | undo and redo | 9, 10, 14 |
| `src/ui/world/pasteBatch.ts` | the tools' batches | 11, 14, 38 |
| `src/ui/world/editPath.ts` | posts and outcomes | 22, 38 |
| `src/ui/world/bench.ts` | the bench script | 12, 51 |
| `src/ui/world/frameStep.ts` | the frame, the masked reader | 49 |
| `src/ui/world/worldPage.ts` | the page's wiring | 9, 10, 12, 14, 23, 27, 38, 42, 43, 49, 51 |
| `src/player/walk.ts` | the walk | 41, 49 |
| `src/player/raycast.ts` | aim | 43 |
| `src/player/interaction.ts` | slots, and what a click does | 23, 43 |
| `src/player/hotbar.ts` | slots | 23 |
| `src/render/ghost.ts`, `renderer.ts`, `materials/uniforms.ts` | the ghost | 50, 51 |
| **New in `test/` and `.github/`** | | |
| `test/tools/laptopParts.ts`, `test/unit/laptopParts.test.ts` | the laptop's parts, conditions, kept copies and ledger (S §16.2) | 3, 53, 54, 55 |
| `test/harness/undoRun.ts` | an undo over N columns in Node, timed | 4, 8, 13 |
| `test/unit/wake.test.ts` | the wake lever; the sealed paste | 8, 12 |
| `test/unit/fluidReturn.test.ts` | dry rooms | 13, 14, 38 |
| `test/unit/evaporation.test.ts` | drying, timers, loop, saving | 17, 18, 19 |
| `test/harness/dryScenarios.ts` | the basins of S §7.2 | 20 |
| `test/metrics/lavaSim.metric.ts` | F1's and F3's new parts, and three reads | 20, 21, 25, 44, 47 |
| `test/unit/bucketSlot.test.ts` | the slot's rules | 23, 43 |
| `test/unit/lavaStep.test.ts` | small and endless lava, the reactions | 36, 37, 39, 40 |
| `test/unit/lavaClock.test.ts` | the clock, its offsets, its load | 34, 35; 46 and 47 if their rules fire |
| `test/harness/lavaScenarios.ts` | lava's worlds for F1 and F3 | 36-40, 44, 47 |
| `test/metrics/dt1Lava.metric.ts` | DT1's lava case | 45 |
| `test/unit/goldens.sp7e.test.ts` | the new golden | 29 |
| `test/unit/current.test.ts` | the push | 48 |
| `test/tools/olderBundle.ts` | L8: the SP7f bundle against new worlds | 54 |
| `test/fixtures/preset-v6.json`, `expected-v6.json` | the migration's fixtures | 27 |
| **Changed in `test/` and `.github/`** | | |
| `test/harness/sp.ts`, `test/arch/sp.test.ts`, `test/arch/masterSpec.test.ts` | governance | 1, 29, 37, 56 |
| `test/thresholds.ts`, `test/thresholds.lock.json` | the new rows | 20, 33, 44, 45 |
| `.github/scripts/metricShards.mjs`, `unitShards.mjs`, `test/unit/shards.test.ts`, `test/harness/fileCost.ts` | CI's placement | 6, 20, 45, and each task with a new unit file |
| `src/metrics/liveness.ts`, `test/unit/u2Parts.test.ts` | U2's parts | 6 |
| `test/harness/simScenarios.ts`, `simWorld.ts`, `restState.ts`, `test/metrics/fluidSim.metric.ts`, `fluidSimF2.metric.ts` | the sim's harness | 2, 8, 11, 13, 17, 19, 24-26, 34, 36, 37, 39, 40, 44, 45 |
| `test/harness/permanenceRef.ts`, `caveRegionWorker.ts`, `test/metrics/caves.metric.ts` | `A2.permanenceLava` | 33 |
| `test/harness/protoWorld.ts`, `test/harness/persistWorld.ts`, `test/tools/cdp.ts` | random lava windows; an older world; a preview of another folder | 31, 42, 54 |
| `test/bench/noise.bench.ts` | the recorded lava rows | 46, 55 |
| `test/metrics/edit.metric.ts` | recorded figures, run only with `READ_EDIT=1` or on full: the undo, the largest pastes, the largest cuts | 4, 12, 14, 38 |
| `test/integration/caveSavedWorld.test.ts` | an older world with lava | 42 |
| `test/tools/measureChrome.ts`, `test/harness/browserMap.ts`, `test/metrics/g1.metric.ts`, `test/unit/benchFiles.test.ts`, `test/baselines.json`, `docs/superpowers/specs/assets/sp7e/` | the committed measurements | 54, 55 |
| `docs/superpowers/specs/2026-12-24-sp7e-lava-and-tools-design.md` | the threshold log, the "as built" figures | each task with a row or a read, 56, 57, 58 |
| The unit tests each task names | today's behaviour, pinned | in the tasks |
| `test/arch/rules/banned.ts`, `test/goldens.json`, `test/stateIds.lock.json`, `src/metrics/sp2aGoldens.ts` (the key list) | the golden and the id | 29 |
| `test/harness/impactMap.ts` | data edges, fixtures | 15, 27, 29, 53, 55 |
| `test/arch/scan.ts` | the shader gap | 52 |
| `test/tools/uiSmoke.ts`, `test/unit/uiSmoke.test.ts` | swatches, links, shots | 23, 29, 51, 53 |
| `docs/superpowers/specs/2026-09-26-architecture-design.md` and the amended specs, `docs/backlog.md`, `CLAUDE.md`, `README.md` | the documents | 1, 29, 37, 56, 59 |

---

## The spec's tasks and these

| Spec §17 | Here | Spec §17 | Here |
|---|---|---|---|
| 1 | 1, 2, 3, 4 | 13 | 27, 28 |
| 2 | 5, 6 | 14 | 29 |
| 3 | 7 | 15 | 30, 31, 32, 33 |
| 4 | 8 | 16 | 34, 35 |
| 5 | 9, 10, 11, 12, 16 | 17 | 36, 37, 38 (their metrics: 44, 45) |
| 6 | 13, 14 | 18 | 39, 40, 41 (44) |
| 7 | 15 | 19 | 42, 43 |
| 8 | 17, 18, 19, 20 | 20 | 46 |
| 9 | 21 | 21 | 47 |
| 9b | 22, 23 (lava: 38, 43) | 22 | 48, 49 |
| 10 | 24 | 23 | 50, 51 |
| 11 | 25 | Block E | 52-59 |
| 12 | 26 | | |

## Review Focus

Inputs the spec implies and no other test covers, most likely to bite first. Each has its test in the owning task.

1. **A bucket clicked twice before the sim answers.** Two takes from small water lose 16 eighths for one full bucket; two pours from a bucket filled in the world make a block of water from nothing. A second press from that slot is dropped while the first has no reply. **Task 23** (test: two presses in one frame, take and pour; the world loses 8 eighths once, gains 8 once).
2. **A tool's action that changes nothing.** A box cut from an open endless lava pool is lava again in the same edit, so every cell is left out of the step. An empty step must not be recorded: Ctrl+Z would seem dead once, and `normalizeStep` drops it at the reload, which moves the history. The notice still says "Cut". **Task 38** (test: the history's length and `version` unchanged; the undo after it takes the step before). Task 14 writes the rule.
3. **A bucket or a break while an Apply is refilling.** In `validate`, an absent `currentClass` means "a take removes any fluid". If the pause takes the hook away instead of answering "unknown", the empty bucket drains the sea during those seconds. **Task 5** (test: a take on the sea and on a lake between `simPause` and `simResume` writes nothing and answers `permanent`).
4. **A tab left in the background, or the laptop asleep, with a film drying.** The timer of the page's loop then comes minutes late and every timer is overdue at once. The clock must stop at each timer in turn, keep the cap of 256, and not run an edit made at the return before its step. **Task 18** (test: 32,768 films, a wake 10 minutes late; at most 256 evaluations a tick; the same end state as the run on time).
5. **Water and lava in one box.** A paste, a move, or a cut with its undo, that carries both fluids side by side reacts at the first step after it lands. The undo must be accepted through the rock (S §6.3's last row), the redo after it too, volume and `contactsLeft` must hold, and nothing may loop between the two. **Task 39** owns a tray built in the test (pasted, undone, redone; cut, undone); **Task 44** a contact group of the real terrain (cut, undone; copied, pasted, undone, redone).

---

## Block A: ground and tools

### Task 1: Governance — the master's entry, the pins, `STARTED_SPS`

**Files**
- Modify: `test/harness/sp.ts` (`STARTED_SPS`, :42), `src/core/ids.ts` (`CURRENT_SP`, :35, and its doc, :19-34)
- Modify: `docs/superpowers/specs/2026-09-26-architecture-design.md` (§10: the SP7e entry, lines 2041-2052; one clause of SP7c's entry, line 2030)
- Modify: `docs/backlog.md` (`## Water`), `docs/superpowers/specs/2026-12-24-sp7e-lava-and-tools-design.md` (a new last section, `## Threshold log`)
- Modify by its command only: `test/thresholds.lock.json`
- Test: `test/arch/sp.test.ts` (:18-25), `test/unit/profiles.test.ts` (:31-32), `test/arch/masterSpec.test.ts`

**Interfaces**
- Consumes: nothing.
- Produces: `STARTED_SPS` ends `…, 'SP7d', 'SP7f', 'SP7e'`; `CURRENT_SP: SubProjectId = 'SP7f'`. It is not 'SP7e': `currentSpOf` gives the last SP, in the order of `SP_ORDER`, of the longest fully started prefix, and SP7f comes after SP7e there. No `THRESHOLDS` row waits for 'SP7e' or 'SP7f' (checked), so no gate turns on.

**What waits for Task 56:** the pins on "schedule none until SP7e" (`masterSpec.test.ts` 1536, 3847, 4680, 5512), "8,192 to start" in the master's §4.11, and the outcomes at the ends of the "Received from" lines.

- [ ] **Step 1: The failing tests.**
  `test/arch/sp.test.ts`, the test "SP7d has started and is the current SP …" becomes:
  ```ts
  test('SP7e has started, after SP7f; the current SP is SP7f, the last of the started prefix (SP7e spec §15)', () => {
    expect(STARTED_SPS).toEqual(['SP0', 'SP1', 'SP2a', 'SP2b', 'SP3a', 'SP3b', 'SP3c', 'SP3d', 'SP3e', 'SP4a', 'SP4b', 'SP4c', 'SP5a', 'SP5b', 'SP5c', 'SP6a', 'SP6b', 'SP7a', 'SP7b', 'SP7c', 'SP7d', 'SP7f', 'SP7e']);
    expect(CURRENT_SP).toBe('SP7f');
    expect(currentSpOf(STARTED_SPS)).toBe('SP7f');
  });
  ```
  `test/unit/profiles.test.ts`: `expect(CURRENT_SP).toBe('SP7f')`; add "SP7e spec §15" to that test's title.
  `test/arch/masterSpec.test.ts`: at 4672 and 6139 `not.toContain('SP7e')` becomes `toContain('SP7e')`; at 6142 'SP7d' becomes 'SP7f'. Then the entry's pins:

  | Place | Change |
  |---|---|
  | 2126 | `['8k-updates-per-tick']` → `['256-updates-per-tick']` |
  | 3606, 4600 | the regex ends `.*256-updates-per-tick/` |
  | 5219 (`M2013_CLAUSES`) | `the 8k cap` → `the 256 cap` (the clause is both SP7c's and SP7e's, so both entries change) |
  | 5255 (`M2012_BODY`), 5502 | `8k-updates-per-tick` → `256-updates-per-tick` |
  | 5207 (`RECEIVED_FROM_SP7C.SP7e`) | the piece `, cap 14 at runtime, derived as water's 12 is (the SP7c spec §2.3, §3.3)` goes |
  | 3614, 4623, 5319-5340 | the entry's lines as Step 3 writes them |
  | 5341-5343 (`item3`) | the SP7c spec still holds the item: `expect(item3).toContain('the maximum paste under the 8k cap')`; the equality with `lines[1]` goes, since the entry is no longer that text |
  | 5348, 6007 | the header's paren is `'L; SP7d, SP5c'` |
  | 5891 (`SP7E_PHRASES.O51`) | `'beyond obsidian, cobblestone and stone'` |

  `SP7D_LAVA_CLASS`, `M2014_CLAUSES`, the other phrases of `SP7E_PHRASES` and the pin at 6325 ('cap 14' in SP7f's received line) do not change.
- [ ] **Step 2: Run, see them fail.** `npx vitest run --project arch test/arch/sp.test.ts test/arch/masterSpec.test.ts` and `npx vitest run --project unit test/unit/profiles.test.ts`. FAIL: the list lacks 'SP7e', `CURRENT_SP` reads 'SP7d', the entry has the old text.
- [ ] **Step 3: Write.**
  `STARTED_SPS`: append `'SP7e'`. `CURRENT_SP`: `'SP7f'`. Its doc comment ends: "SP7d (simpler water, lighter measurement) started on 2026-12-15 (SP7d spec §13). SP7f (whole water fronts) joined in its block 2 push and is the current SP (SP7f spec §14); SP7e (lava, and the tools meet the water) started on 2026-12-25 (SP7e spec §15)."
  The master's SP7e entry: twelve lines. Lines [4]-[7] and [11] change only by the table above. The others:
  - [0] ``**SP7e — Lava and the tools meet the water** (L; SP7d, SP5c). Spec: `2026-12-24-sp7e-lava-and-tools-design.md`.``
  - [1] ``- The lava sim at about 1/6 of water's speed by a rule of its own (lava springs and abyss falls permanent, big pools endless, small pools finite: they fall, share in quarters and leave a crust); the reactions obsidian, cobblestone and stone, with `obsidian` appended as a state, the generated contacts at depth turning to rock only from a touch; the selection tool's fluid ticks at 256 updates a tick (`SIM_MAX_UPDATES`: a maximum paste of 32,768 voxels takes at least 6.4 s) and an undo that accepts moved fluid; rooms that stay dry under water; torches washed away; evaporation of resting water of 1/8 or 2/8, the bucket's leftover film with it; an empty bucket that fills at endless fluid; the ghost drawing fluids; a pasted generated waterfall flowing until its water is spent; the push of falls, streams and draining water. The "lagos como Minecraft" option is in the backlog. SP7d's classes (R-A′) give lava pools their class by the same rule if SP7e keeps one classifier.``
    (Task 37 changes `share in quarters` in this line to `share by eighths`.)
  - [2] `- **Deliverable:** "pour water on lava and get obsidian; paste water and it flows; a room under the sea stays dry; a stream carries you".`
  - [3] as today with `256-updates-per-tick`.
  - [8] as today with "that SP7c's line gives" changed to "that SP7c's line gave".
  - [9] ``- **Exit:** as the SP7e spec §21: F1-F3 with the cases of lava and drying in parts of their own, `A2.permanenceLava` 0, `DT1` with a lava region; `A2.contacts` stays recorded and goes to SP8b.``
  - [10] `- **Cut line:** as the SP7e spec §19, in this order: the ghost's fluids (→ SP11); lava over water makes stone, then the current's push (→ SP12, each only with the user's word). Lava reactions beyond obsidian, cobblestone and stone (→ SP12).`

  Do not write "swimming" or "the empty bucket" in the entry: a pin at 1498 forbids both. Copy [1], [2], [9] and [10] into the test at 5319.
  In SP7c's entry (line 2030) `the 8k cap` → `the 256 cap`. Line 2031's "8k-updates cap" is history and stays.
  `docs/backlog.md`, at the end of `## Water`: ``- **"Lagos como Minecraft" (the user's option; out of SP7e by its spec §19).** A world option, set when the world is created and off by default: generated lakes never run out, as the sea. One switch where the classifier gives a lake its class (`src/sim/permanence.ts`), kept with the world's record.``
  The spec's new last section:
  ```md
  ## Threshold log

  - 2026-12-25 — SP7e Task 1: `STARTED_SPS` gains 'SP7e' in `test/thresholds.lock.json`. No row changes; `CURRENT_SP` moves to 'SP7f' by its own rule.
  ```
  (Use the day of the commit, here and in the doc comment.)
- [ ] **Step 4: The lock.** `npm run test:accept-thresholds`. `git diff --stat test/thresholds.lock.json` shows one changed file; its diff touches `startedSps` (and a digest of it, if the file holds one) and no row.
- [ ] **Step 5: Run and pass.** `npx vitest run --project arch` and `npx vitest run --project unit test/unit/profiles.test.ts`. PASS. `grep -c "8k" docs/superpowers/specs/2026-09-26-architecture-design.md` is lower by 4 (three in SP7e's entry, one in SP7c's).
- [ ] **Step 6: Commit** the 9 paths of **Files**: `docs(sp7e): SP7e starts; its entry in the master is rewritten`. Then `node test/tools/select.ts --base <parent>` and its H and G lines.

**Push:** may go at once.

---

### Task 2: Remove what nothing uses in `src/sim/`

**Files**
- Modify: `src/sim/simReader.ts` (`SimAccess.entry` :46, `Reader`, `createSimReader` :106, the module comment's paragraph "The tick's start"), `src/sim/simAccess.ts` (`entry`, :339), `src/sim/localFlow.ts` (`LocalFlow.feeds`, :95 and its body; `createSimReader(w)` at :162 stays), `src/sim/fluidSim.ts` (`FluidSim.resume` :1164 and :1950, the passage `entry:` :651, `prepareClasses` :2365, `prepareColumns` :2447, `FluidSimOptions`)
- Modify: `test/harness/simScenarios.ts` (`engineWorld`'s `entry` :494, `createScenarioSim`, `storeSimRunOf`), `test/metrics/fluidSim.metric.ts` (:121)
- Test: `test/unit/fluidSim.test.ts`, `localFlow.test.ts`, `simReader.test.ts`, `simWriter.test.ts`

**Interfaces**
- Consumes: `FluidSim`, `LocalFlow`, `SimAccess`, `StartView` (stays: the engine uses it).
- Produces:
  ```ts
  export function createSimReader(a: SimAccess, modes: ArrayLike<number> = FLUID_MODE): FluidRuleReader;
  // on FluidSim: how often a due entry was too old for the group key (0 always, by reading)
  readonly prepareOverflows: number;
  // on FluidSimOptions: throw where production only counts; default false
  readonly strict?: boolean;
  ```
  Gone: `FluidSim.resume`, `LocalFlow.feeds`, `SimAccess.entry`, `createSimReader`'s `start`, `prepareColumns`. `SimWorld.entry` in the harness stays, as its own method.

- [ ] **Step 1: The failing test** in `fluidSim.test.ts`, in the describe of the tick engine:
  ```ts
  test('a due entry older than the group key holds is counted, and throws when strict (SP7e spec §13)', () => {
    const run = (strict: boolean) => {
      const w = plane();
      const sim = createFluidSim({ world: engineWorld(w), classOf: () => CLASS_PERMANENT, lacked: () => NaN, drain: createDrainMaps(), decorated: () => true,
        classes: { prepare: () => 0, ready: () => true }, strict });
      sim.schedule(0, 1, 0, 1);
      // No public call can make an entry this late: the clock is moved by hand.
      (sim as unknown as { tickN: number }).tickN = 2_000_000;
      return sim;
    };
    expect(() => run(true).tick()).toThrow(/^prepareClasses: an entry \d+ ticks late$/);
    const sim = run(false);
    sim.tick();
    expect(sim.prepareOverflows).toBe(1);
  });
  ```
  Give `classes` the exact members `FluidSimOptions.classes` asks for: a `prepare` that spends nothing and a `ready` that is always true.
- [ ] **Step 2: Run, see it fail.** `npx vitest run --project unit test/unit/fluidSim.test.ts`. FAIL: `strict` is unknown and `prepareOverflows` undefined; nothing throws.
- [ ] **Step 3: Implement.** In `prepareClasses`, the line `if (back >= 1048576) return this.prepareColumns(t);` becomes: count `prepareOverflows`; when `strict`, throw `new Error(\`prepareClasses: an entry ${back} ticks late\`)`; else go on with `back` as 1,048,575 **(plan)**, so the entry joins the oldest group and is still prepared and evaluated. Delete `prepareColumns`. `createScenarioSim` and `storeSimRunOf` pass `strict: true`.
- [ ] **Step 4: Remove the four unused members** with their comments (in `fluidSim.ts` the mentions of `resume(cx, cz)` at :204, :1363, :2198 and :2557; reword each to `setDisc`, which is what resumes a parked column). In the tests:
  - `fluidSim.test.ts:695` "an entry whose 3 × 3 is not Published parks and resumes on resume(cx, cz)": the title ends "… parks, and resumes at the next `setDisc`". `sim.resume(0, 0)` becomes `sim.setDisc(0, 0, 8)`. Every assertion stays.
  - `fluidSim.test.ts:285, 357` and `localFlow.test.ts:900`: the stubs lose `entry`.
  - `localFlow.test.ts:622, 667, 678, 682, 856`: the `feeds` parts of the tuples go; each `flow.offer` and `flow.held` part stays.
  - `simReader.test.ts:111`: the case of a reader over a start view goes, its twin on current values (:114) stays.
  - `simWriter.test.ts:488`: `a.entry(x, y, z)` becomes `diffs.get(x >> 4, z >> 4, (y + 64) >> 4, (((y + 64) & 15) << 8) | ((z & 15) << 4) | (x & 15))` on that test's DiffStore.
  - `fluidSim.metric.ts:121`: `s.world` there is a `SimWorld`, whose `entry` stays. Keep the line if it compiles; if its type is the engine's world, read the DiffStore as above.
- [ ] **Step 5: Run and pass.** `npm run typecheck`, then under H `npx vitest run --project unit --maxWorkers=4 fluidSim localFlow simReader simWriter fluidStep blockHistory`. PASS. `grep -rnE "\.feeds\(|prepareColumns|sim\.resume\(" src test` prints nothing.
- [ ] **Step 6: Commit** the 10 paths of **Files**: `refactor(sp7e): what nothing uses in the sim is gone`. Then `node test/tools/select.ts --base <parent>` and its H and G lines.

**Push:** may go.

---

### Task 3: The laptop's parts — conditions, own results, ledger

**Why.** A long measuring pass once cost four hours: its script wrote over each run's results and showed its fault only at the end. Now each part is one command that checks its conditions first, saves its result under its own name at once, keeps a copy of what its command wrote, and adds a line to a ledger.

**Files**
- Create: `test/tools/laptopParts.ts`, `test/unit/laptopParts.test.ts`
- Modify: `.github/scripts/unitShards.mjs` (`liveness` gains `'laptopParts'`), `test/unit/shards.test.ts`, `test/harness/fileCost.ts` (its unit entries)

**Interfaces**
- Consumes: `MILESTONE_COMMANDS`, `G_STEPS`, `G_CLEAN` of `test/tools/select.ts`; `ASSETS` (:104) of `test/tools/measureChrome.ts`, and in the test its `outputName(a: MeasureArgs)` (:265) and `parseMeasureArgs(argv)` (:166). All plain Node; import with the `.ts` extension as the other tools do. No `src/` import.
- Produces:
  ```ts
  export type PartId = 'L0' | 'L1' | 'L2' | 'L3' | 'L4' | 'L5' | 'L6' | 'L7' | 'L8' | 'LA' | 'FP1' | 'FP2' | 'FP3' | 'FP4' | 'FP5' | 'FP6' | 'FP7';
  export type Condition = 'ac' | 'clock' | 'memory' | 'load' | 'display';
  export interface LaptopPart { readonly id: PartId; readonly what: string; readonly commands: readonly string[]; readonly needs: readonly Condition[];
    /** The files the commands write, from the repository's root: a run keeps its own copy of each one it wrote. */
    readonly artifacts: readonly string[] }
  export interface Probe {
    acOnline(): boolean;
    /** Mean of the `threads` fastest cores in GHz, sampled while that many threads are busy, and the package's °C. */
    clock(threads: 6 | 20): { readonly ghz: number; readonly celsius: number };
    availableMb(): number;
    load1(): number;
    /** null when the display is as the Chrome bench needs it, else what is wrong. */
    display(): string | null;
    /** Waits until the 1-minute load is at most 1.0 again after the clock's threads; null when it is, else what it reads. */
    settle(): string | null;
  }
  export interface LedgerEntry { readonly id: PartId; readonly commit: string; readonly at: string; readonly ok: boolean; readonly seconds: number; readonly result: string }
  export const PARTS: readonly LaptopPart[];
  export function checkConditions(needs: readonly Condition[], probe: Probe): readonly string[];
  export function resultPath(id: PartId, commit: string, at: Date): string;
  export function appendLedger(entry: LedgerEntry): void;
  export function runPart(part: LaptopPart, o: { readonly probe: Probe; readonly commit: string; readonly now: () => Date;
    run(command: string): { readonly code: number; readonly output: string }; readonly root: string }): LedgerEntry | null;
  ```
  `resultPath` = `.superpowers/sp7e/runs/<id>-<first 8 of commit>-<yyyymmdd-hhmmss>.json` (local time). The ledger is `.superpowers/sp7e/runs/ledger.jsonl`, one JSON a line. `runPart` is new **(plan)**: the tests need it without a process; `appendLedger` writes under the repository, `runPart` under `o.root`. A kept copy is `.superpowers/sp7e/runs/<id>-<first 8 of commit>-<yyyymmdd-hhmmss>.<the artifact's file name>`, beside its result.
  Command line: `node test/tools/laptopParts.ts <id> | --list | --check <id>`.

**The table `PARTS` (plan: the commands; S §16.2: the parts).** Every heavy command is run through H (`flock …/.superpowers/sdd/heavy.lock systemd-run --user --scope -q -p MemoryMax=6G -p MemorySwapMax=512M`); the tool adds it, the table holds the plain command. **"All five" is ac, memory, load, display, clock, in that order: the clock is always last.** It busies the processor for 32 s, which leaves the 1-minute load near 6, and `measureChrome.ts` refuses to start above 2 (`MEASURE_LOAD_MAX`), also for the display's check.

| Id | Commands | Needs |
|---|---|---|
| L0 | none: only the conditions | ac, memory, load, clock |
| L1 | `env SIM_BENCH_ONLY=1 npm run bench` | ac, memory, load, clock |
| L2 | `npm run bench`, one result a run; the part is started three times | ac, memory, load, clock |
| L3 | `npm run measure:chrome -- --route bench --gpu iris` | all five |
| L4 | the same with `--workers 4` | all five |
| L5 | `npm run measure:chrome -- --route flight --gpu iris` | all five |
| L6 | `npm run measure:chrome -- --route enter --gpu iris` | all five |
| LA | `npm run measure:chrome -- --route bench --gpu iris --legs L7-L14` | all five |
| L7 | `node test/tools/uiSmoke.ts` | memory |
| L8 | `node test/tools/olderBundle.ts` (Task 54 makes the file) | memory |
| FP1 | `npm run typecheck`, `npm test -- --maxWorkers=6` (as built: with no limit it is killed for memory) | ac, memory, load, clock |
| FP2 | the goldens' steps of `select.ts` (`G_CLEAN`, `G_STEPS`), then `npx --yes bun@1 test/tools/goldensJsc.ts` | same |
| FP3, FP4, FP5 | the caves by group: the `MILESTONE_COMMANDS` line with `METRICS_CAVE_GROUPS=default`, `presets`, `biomes` | same |
| FP6 | every other `metrics-full` line of `MILESTONE_COMMANDS`, in its order | same |
| FP7 | `node test/tools/uiSmoke.ts` | same |

**The artifacts.** Each run of a command writes over the file of the run before, so the tool keeps copies:

| Id | `artifacts` |
|---|---|
| L1, L2 | `test/metrics/.out/sim.bench-256.json` |
| L3 | `${ASSETS}/bench-iris-chrome.json` |
| L4 | `${ASSETS}/bench-iris-chrome-w4.json` |
| L5 | `${ASSETS}/flight-iris-chrome.json` |
| L6 | `${ASSETS}/enter-iris-chrome.json` |
| LA | `${ASSETS}/bench-iris-chrome-legs-L0-L6+L7-L14.json` (the script adds the leg unit L0-L6 by itself) |
| L8 | `docs/superpowers/specs/assets/sp7e/older-bundle.json` |
| the others | none |

`ASSETS` is the imported constant, so the paths follow when Task 55 moves it.

S §16.2 calls L5 "the flight, 6 and 12"; `measureChrome.ts` has one gated flight cell on the Iris, with 6 workers, so L5 is that one **(plan)**. FP6 passes 20 minutes on record: when it does here, Task 57 cuts it in two by files.

- [ ] **Step 1: The failing tests**, `test/unit/laptopParts.test.ts`. A healthy fake probe: `acOnline` true; `clock(6)` 3.0 GHz at 70 °C; `clock(20)` 2.25 GHz at 63 °C; `availableMb` 9,000; `load1` 0.4; `display` null; `settle` null.
  ```ts
  test('a healthy laptop passes every condition', () => expect(checkConditions(['ac', 'memory', 'load', 'display', 'clock'], healthy)).toEqual([]));
  test('the clock is the last condition of every part, and the load comes before the display', () => {
    for (const p of PARTS) {
      expect(p.needs.indexOf('clock'), p.id).toBe(p.needs.includes('clock') ? p.needs.length - 1 : -1);
      if (p.needs.includes('display')) expect(p.needs.indexOf('load'), p.id).toBeLessThan(p.needs.indexOf('display'));
    }
  });
  test('after the clock the load must fall again; a condition that failed before ends it without that wait', () => {
    const calls: string[] = [];
    const rec: Probe = { ...healthy, load1: () => { calls.push('load'); return 0.4; }, display: () => { calls.push('display'); return null; },
      clock: (n) => { calls.push(`clock ${n}`); return healthy.clock(n); }, settle: () => { calls.push('settle'); return 'load: 1.40 after 240 s, at most 1.00'; } };
    expect(checkConditions(['load', 'display', 'clock'], rec)).toEqual(['load: 1.40 after 240 s, at most 1.00']);
    expect(calls).toEqual(['load', 'display', 'clock 6', 'clock 20', 'settle']);
    calls.length = 0;
    expect(checkConditions(['ac', 'clock'], { ...rec, acOnline: () => false })).toEqual(['ac: not plugged in']);
    expect(calls).toEqual([]);
  });
  test('the artifacts are the files that the commands write', () => {
    for (const id of ['L3', 'L4', 'L5', 'L6', 'LA'] as const) {
      const p = PARTS.find((q) => q.id === id)!;
      const argv = p.commands[0]!.split(' -- ')[1]!.split(' ');
      expect(p.artifacts, id).toEqual([`${ASSETS}/${outputName(parseMeasureArgs(argv))}`]);
    }
  });
  test('20 threads at 1.3 GHz and 55 °C refuse: the cap is on', () => {
    expect(checkConditions(['clock'], { ...healthy, clock: (n) => (n === 20 ? { ghz: 1.3, celsius: 55 } : { ghz: 3, celsius: 70 }) }))
      .toEqual(['clock: 20 threads at 1.30 GHz and 55 °C: the CPU cap is on, ask the user for the reset']);
  });
  test('each condition that fails says so, in the order asked', () => {
    const bad: Probe = { ...healthy, acOnline: () => false, availableMb: () => 5_999, load1: () => 1.01, display: () => 'the screen is not at 240 Hz' };
    expect(checkConditions(['ac', 'memory', 'load', 'display'], bad)).toEqual([
      'ac: not plugged in', 'memory: 5,999 MB available, 6,000 needed', 'load: 1.01, at most 1.00', 'display: the screen is not at 240 Hz']);
  });
  test('the result has its own name', () => expect(resultPath('LA', '7e84dedc00112233', new Date(2026, 11, 26, 9, 5, 7)))
    .toBe('.superpowers/sp7e/runs/LA-7e84dedc-20261226-090507.json'));
  ```
  And with `runPart` in a temporary directory: two runs of one part, a second apart, leave two result files, the first byte for byte as it was, and two ledger lines; a command that ends with 1 leaves a result with its output and `ok: false`, one ledger line with `ok: false`, and the part's later commands do not run; a failed condition returns null, runs nothing and writes nothing, and so does a `settle` that answers a text. For the copies, with a part whose one artifact is `out.json`: two runs whose command writes other bytes to it leave two copies, each with its own run's bytes; a command that does not write it leaves no copy, also when an older `out.json` is there, and the result names it in `notWritten`. And `PARTS` has the 17 ids once each, none with an empty `what`, only L0 with no command.
- [ ] **Step 2: Run, see it fail.** `npx vitest run --project unit test/unit/laptopParts.test.ts`. FAIL: the module does not exist.
- [ ] **Step 3: Implement.** Thresholds: memory ≥ 6,000 MB; load ≤ 1.0; the clock refuses when 20 threads read under 1.8 GHz while under 70 °C **(plan: between the 1.2-1.5 of the cap and the healthy 2.2-2.3)**, or 6 threads under 2.2 GHz while under 70 °C **(plan: the cap reads 1.6-1.8, healthy 2.9-3.1)**. The order asked is the order told. The clock's 32 s and its wait start only when nothing before it failed **(plan)**; after a clock that passed, `checkConditions` calls `settle()` and adds its text, if any.
  `runPart`: conditions, then the commands one after another; before each command it notes the modification time of each artifact, and after it copies (flag `COPYFILE_EXCL`) each one whose time changed, also when the command ended red. After **each** command the result file is written again with what is known so far (`{ id, commit, startedAt, commands: [{ command, code, seconds, output }], copies: string[], notWritten: string[] }`, `output` its last 200 lines), opened first with the flag `wx` so an existing file is never written over; the ledger line comes last, always.
  The real probe: AC from `/sys/class/power_supply/ADP1/online`; the clock from `worker_threads` that spin for 16 s, 6 and then 20, sampled at 5, 10 and 14 s **while they spin** from `/sys/devices/system/cpu/cpu*/cpufreq/scaling_cur_freq` (mean of the N highest, then of the three samples), °C from the thermal zone whose `type` is `x86_pkg_temp`; memory from `MemAvailable` of `/proc/meminfo`; load from `/proc/loadavg`; the display from `node test/tools/measureChrome.ts --route bench --gpu iris --probe-only` **through H** (it makes a build and starts Chrome), whose last line is told when it ends red; `settle` reads `/proc/loadavg` every 5 s until the 1-minute load is at most 1.0, for 240 s at most **(plan: from about 6 it takes 105 to 170 s)**.
- [ ] **Step 4: The shard.** `'laptopParts'` at the end of `liveness` in `unitShards.mjs` and of `LIVENESS` in `shards.test.ts`, with a comment "SP7e Task 3: laptopParts". Its counts: `LIVENESS` 14, the set 70, `rest` `2 * 70`. `fileCost.ts`: `laptopParts` in the unit entries, its seconds from Step 5's run, rounded up to 0.1.
- [ ] **Step 5: Run and pass.** `npx vitest run --project unit test/unit/laptopParts.test.ts`, then `…/shards.test.ts`. PASS. By hand: `node test/tools/laptopParts.ts --list` prints 17 lines; `--check L0` prints "ok" or the failed conditions; the clock takes 32 s and the load's fall after it, 2 to 5 minutes in all. A part that starts while the load of the one before is still up is refused at `load` in a second: start it again a few minutes later.
- [ ] **Step 6: Commit** the 5 paths: `test(sp7e): the laptop's parts, each with its own result and a ledger`. Then `node test/tools/select.ts --base <parent>` and its H and G lines (`fileCost.ts` selects everything).

**Push:** may go.

---

### Task 4: Read — where an undo's time goes

**Why.** In Chrome an undo that touches 9 columns took 102-108 ms at SP7d and takes 179-204 ms now; over 22 columns 186-196 and 274-292. Task 8 removes the work of waking water where none is near. This task reads, before it, how much of an undo is that work.

**The reads of `edit.metric.ts`.** The file runs in CI's `caves-biomes-edit` job, which has 300 s and used 246. So every heavy read that this plan adds to it (Tasks 4, 12, 14 and 38) runs only when asked for: with `READ_EDIT=1`, or on the full tier. CI's quick time does not grow, and the file's `FILE_COST` stays. What CI must keep watching is a unit test in the task that reads it.

**Files**
- Create: `test/harness/undoRun.ts`
- Modify: `test/metrics/edit.metric.ts` (the constant `READ_EDIT` and a plain `test` at the end; `import { expect, test } from 'vitest'`; the module comment names the variable)
- Scratch (never committed): `.superpowers/sp7e/reads/undo-9.cpuprofile`, `undo-22.cpuprofile`, `undo-before.json`

**Interfaces**
- Consumes: `storeSimRunOf(o: StoreSimOptions): Promise<StoreSimRun>` (`test/harness/simScenarios.ts:849`; it gives `view.store`, `diffs`, `sim`, `perm`); `applyEdits`, `createEditScratch`, `EditHooks` (`src/sim/edits.ts`); `benchHouse()` (`src/ui/world/bench.ts:1851`, 32 × 12 × 32) and `pasteLitBlock()` (`src/ui/world/pasteBlocks.ts:54`, 64 × 60 × 32, 32,768 changes). A block's cell (x, y, z) is at index `(y · d + z) · w + x`; 0 is air.
- Produces:
  ```ts
  export interface UndoRun { readonly edits: number; readonly scheduled: number; readonly wakeMs: number; readonly relightMs: number; readonly editMs: number; readonly totalMs: number; readonly dirtyColumns: number }
  export function undoRunOf(o: { readonly columns: 9 | 22; readonly fluidNear: boolean }): Promise<UndoRun>;
  ```
  Also exported, for Task 12: `UNDO_REGION: StoreSimOptions` and `placeOf(run: StoreSimRun, w: number, h: number, d: number, fluidNear: boolean): readonly [x0: number, y0: number, z0: number]` (Step 1's search).
  `columns` names the case: 9 is the house, 22 the largest lit paste. `scheduled` is how much `sim.pendingCount()` grew.

- [ ] **Step 1: The harness.** Region: seed '42', profile 'default', 16 × 16 chunks **(plan)**, `disc: null`, the worker directory as `edit.metric.ts`'s neighbours pass it (`test/.cache/` and a name of its own). Start at `cx0 = cz0 = −8`; if one of the four cases below finds no place, move `cx0` by 16 and try again; write the `cx0` found into the file as a constant.
  The place of a block w × h × d: over x0, then z0 ascending in steps of 4, at least 3 chunks from the region's edge; y0 = 1 + the highest `heightAt('worldSurface', x, z)` under it. `fluidNear: false` takes the first place with no fluid in its box grown by 8 on every side; `true` the first with fluid in its box grown by 2 but none inside it.
  Paste it as the page does: one `set` for each cell that is not air, `expect` the value there, `still: true`, in index order. Then tick until `pendingCount()` is 0 (at most 2,000 ticks; more throws). Then the undo, which is what is timed: the edits backwards, `{ op: 'revert', value: 0, expect: <what the paste wrote> }`, in one `applyEdits` with the hooks of the sim's worker: `written` calls `sim.edited(x, y, z, before, cols)`, `permanentSource` asks `perm.classOf`. `wakeMs` is the sum of `performance.now()` around the `written` calls, `totalMs` around the whole of `applyEdits`; `relightMs`, `editMs` and `dirty.length` come from its result. Run paste and undo three times in one world and give the run with the middle `totalMs`.
  With the environment variable `UNDO_PROFILE=<directory>` the third undo runs inside a `node:inspector/promises` session (`Profiler.start` … `Profiler.stop`) and the profile is written there as `undo-<columns>.cpuprofile`.
- [ ] **Step 2: The recorded figure**, at the end of `edit.metric.ts`:
  ```ts
  /** The heavy reads (SP7e): only when asked for, or on the full tier; never in CI's quick jobs. */
  const READ_EDIT = process.env.READ_EDIT === '1' || TIER === 'full';
  test.runIf(READ_EDIT)('recorded: an undo over 9 and 22 columns, dry and beside water (SP7e spec §6.2)', async () => {
    const out: Record<string, UndoRun> = {};
    for (const columns of [9, 22] as const) for (const fluidNear of [false, true]) out[`${columns}${fluidNear ? 'wet' : 'dry'}`] = await undoRunOf({ columns, fluidNear });
    writeFileSync('test/metrics/.out/undo.recorded.json', JSON.stringify(out, null, 2));
    for (const r of Object.values(out)) expect(r.edits).toBeGreaterThan(0);
  }, 300_000);
  ```
- [ ] **Step 3: Run.** `H env READ_EDIT=1 npx vitest run --project metrics-quick test/metrics/edit.metric.ts -t "an undo over 9 and 22" --maxWorkers=4`. PASS. Then `node test/tools/laptopParts.ts --check L0`, and with the laptop at rest once more with `UNDO_PROFILE=<root>/.superpowers/sp7e/reads`. Copy `undo.recorded.json` to `.superpowers/sp7e/reads/undo-before.json`.
- [ ] **Step 4: Read.** For 9 columns, dry: s = `wakeMs / totalMs`. The excess over SP7d in Chrome is about 80 ms of about 190; Node's times are not Chrome's, so compare shares: is s at least 0.14 (a third of 80 / 190)?
  - **Yes:** Task 8 goes on as written.
  - **No:** Task 8 still goes on, and the function with the largest own time in the profile, other than the wake's, is written into Task 8 as a second step, with its figure.
  Tell the controller the four rows and s in either case.
- [ ] **Step 5: Commit** `test/harness/undoRun.ts test/metrics/edit.metric.ts`: `test(sp7e): an undo's time, read in Node before the wake lever`. Then `node test/tools/select.ts --base <parent>` and its H and G lines.

**Push:** may go.

---

### Task 5: The Apply pause drops at the pause

**Why.** "Apply" makes the terrain again. The sim pauses until every column is back, but nearby edits are taken earlier, for about 2.5-3 s. Today the sim drops its ticks at the **resume**, so the ticks of those edits are lost and water stays frozen. And a water class read in the pause answers for terrain that is gone.

**Files**
- Modify: `src/sim/permanence.ts` (interface `Permanence`, :165-211; its object, :1077-1215), `src/workers/simHandler.ts` (the `simPause` branch of `run`, :949; `onSimResume`, :769; `editHooks`, :758, comment only; `SimEngine`, :238, and `buildEngine`; the module comment)
- Modify: `src/ui/world/worldPage.ts` (the comment of `createSimApplyGate`, :1891-1899)
- Test: `test/unit/permanence.test.ts`, `test/unit/simHandler.test.ts`

**Interfaces**
- Consumes: `FluidSim.dropAllTicks(): Float64Array` (the columns that held ticks), `Permanence.dropAll()`, `diffs.markDirty`, `closeOpenStep()`.
- Produces, on `Permanence`:
  ```ts
  /** Drops every class and answers "unknown" until `open`: `classOf` CLASS_MISSING, `openWater` false, `ready` and `tickReady` false. */
  close(): void;
  open(): void;
  ```

- [ ] **Step 1: The failing tests.**
  `permanence.test.ts`, on that file's smallest sea world: after `close()`, `classOf` at a sea voxel is `CLASS_MISSING`, `openWater` there false, `ready` of its column false and `stats.columns` 0; after `open()` the class is `CLASS_PERMANENT` again.
  `simHandler.test.ts`, in the describe "a terrain Apply: `simPause`, then `simResume`", three new cases with its helpers (`pausedWorld`, `flush`, `stored`, `besideWater`, `edits`, `set`):
  ```ts
  test('an edit beside water during the pause moves it after the resume (SP7e spec §12.4)', () => {
    const t = fresh();
    const r = besideWater();
    const before = valueAt(store, ...r);
    t.send(resume);
    t.send({ type: 'simPause' });
    t.send(edits({ ...set(...r, val(AIR), before), looseFluid: true }));
    expect((t.got.at(-1) as EditedMsg).refused).toBeNull();
    expect(t.sim.pendingCount(), 'scheduled in the pause').toBe(7);
    t.clock.advance(1000);
    expect(t.sim.simTick, 'nothing ticks yet').toBe(0);
    t.send(resume);
    expect(t.sim.pendingCount(), 'kept by the resume').toBe(7);
    t.clock.advance(REVEAL_TICKS_WATER * 50);
    expect(fluidType(store.fluidAt(...r)), 'the water came in').toBe(FLUID_WATER);
    t.handler.stop();
    putBack(r, before);
  });
  ```
  (If the water that comes in changes other voxels, put the changed ones back from the `ticked` columns' generated values, as the file's other cases with `besideWater` do.)
  Second: "a flush in the pause writes no old tick": `pausedWorld('wa5')`, then `flush`: 3 columns, C and F with `ticks` `[]` and their entries, G gone; after `simResume` a second flush writes 0 columns.
  Third, **the empty bucket in the pause**: "a take on the sea and on a lake between `simPause` and `simResume` answers `permanent` and writes nothing". Take W, a generated sea source, and L, a generated source of a lake, from the store as the file's take cases find them (`{ ...set(...p, val(AIR), v), looseFluid: true, bucket: 'take' }`). Before the pause L's take would be accepted; in the pause both replies have `refused: 'permanent'`, `prev` equal to `next`, and the store as it was.
- [ ] **Step 2: Run, see them fail.** `npx vitest run --project unit test/unit/simHandler.test.ts` and `…/permanence.test.ts`. FAIL: `close` does not exist; the ticks of the pause's edit are gone after the resume (0 for 7); the flush writes C's 7 old ticks; the lake's take is accepted in the pause.
- [ ] **Step 3: Implement.** `Permanence`: a flag `closed` in the closure, tested first in `classOf`, `openWater`, `ready` and `tickReady`; `prepare` answers at once, having spent nothing; `close()` calls `dropAll()` and sets it.
  The `simPause` branch, after `closeOpenStep()` and only when `sampler !== null` and an engine exists **(plan: before the first `simResume` there are no old classes, and the loaded ticks must live until it)**: `const cols = engine.sim.dropAllTicks(); if (cols.length > 0) diffs.markDirty(cols); engine.dropClasses(); engine.closeClasses();`. `SimEngine` gains `closeClasses(): void` and `openClasses(): void`, from `buildEngine`'s `perm`.
  `onSimResume`: the sampler is set; when it is the first, `dropClasses()`; then always `openClasses()`; the `applied` branch and its `dropAllTicks` go.
  `editHooks` does not change in code: `currentClass` stays present while paused. **If it were taken away, `validate` would read "no hook: a take removes any fluid", and the empty bucket would drain the sea.** Say so in its comment.
  `createSimApplyGate`'s comment says that edits are refused until the refill ends. That is wrong: an edit is taken once its 3 × 3 columns are back. Correct the sentence.
- [ ] **Step 4: The pins that change.**
  - :1476 "during `simPause` nothing ticks and `pendingCount()` is kept" → "… and the ticks are dropped": 7 → 0.
  - :2067 (e): stays green as it is.
  - `pausedWorld`: `toEqual([7, 5])` → `[0, 0]`.
  - The first Apply case: the class at `p` after the pause is `CLASS_MISSING` and `stats.columns` 0; the flush after the resume still writes 3 columns with the same content.
  - "restoring the old params …" and "nothing ticks after the resume until an edit": the first flush after the pause writes 3, later ones 0; the rest as it is.
  - "the first `simResume` after a load keeps the loaded ticks" does not change, its part with a later `simResume` included.
- [ ] **Step 5: Run and pass.** Both files. PASS.
- [ ] **Step 6: Commit** the 5 paths of **Files**: `fix(sp7e): water touched just after an Apply no longer freezes`. Then `node test/tools/select.ts --base <parent>` and its H and G lines.

**Push:** may go.

---

### Task 6: CI — twenty of U2's leaves move

**Why.** The CI job `caves-presets-params` read 327 s on the slow runner, over its 300. `terrain-surface-large-slice-0` is projected at 227 of 280. The metric U2 checks one terrain parameter ("leaf") at a time and is already split in two parts by leaf; 20 leaves of the second part move to the job with room. Lava's new fixtures land only after this is read green.

**Files**
- Modify: `src/metrics/liveness.ts` (`u2PartLeaves`, :2300, and its comment), `.github/scripts/metricShards.mjs` (three entries and the comments that name "0/2" and "1/2"), `test/harness/fileCost.ts`
- Modify, comments only: `test/metrics/params.metric.ts` (:16-19), `test/thresholds.ts` (:95)
- Test: `test/unit/u2Parts.test.ts`, `test/unit/shards.test.ts` (the table at :141-160; the describe of SP7d Task 27e, :285-365)

**Interfaces**
- Consumes: `u2PartLeaves(n: number, cost?): readonly (readonly string[])[]`, `U2_COST`, `isIslandLeaf`, `parseU2Part` (takes '2/3' as it is).
- Produces: `u2PartLeaves(3)` = [today's part 0/2; today's part 1/2 less 20 leaves; those 20]. Every other n as today.

- [ ] **Step 1: The failing test**, `u2Parts.test.ts`:
  ```ts
  test('three parts: 0/2 as it is, and twenty leaves out of 1/2, spread over its costs (SP7e spec §16.1)', () => {
    const [a, b] = u2PartLeaves(2) as [readonly string[], readonly string[]];
    const three = u2PartLeaves(3);
    const byCost = b.filter((p) => !isIslandLeaf(p)).sort((p, q) => U2_COST[p]! - U2_COST[q]! || (p < q ? -1 : 1));
    const moved = new Set(Array.from({ length: 20 }, (_, i) => byCost[Math.round((i * (byCost.length - 1)) / 19)]!));
    expect(moved.size).toBe(20);
    expect(three).toEqual([a, b.filter((p) => !moved.has(p)), b.filter((p) => moved.has(p))]);
  });
  test('three parts need twenty leaves to move', () => {
    // Three heavy leaves: the first alone in part 0, the next two in part 1, every other leaf then in part 0.
    const [x, y, z, ...rest] = u2Leaves().map((l) => l.path).filter((p) => !isIslandLeaf(p));
    const cost: Record<string, number> = Object.fromEntries(u2Leaves().map((l) => [l.path, 0.0001]));
    Object.assign(cost, { [x!]: 100, [y!]: 60, [z!]: 60 });
    expect(rest.length).toBeGreaterThan(20);
    expect(() => u2PartLeaves(3, cost)).toThrow('u2PartLeaves: 3 parts need 20 leaves in part 1/2');
  });
  ```
  `shards.test.ts`, the table: `region-params` runs `METRICS_U2_PART=0/3`, `caves-presets-params` `1/3`, and `terrain-surface-large-slice-0` has `params.metric.ts` in its files with `2/3`. In "metrics-quick: the same parts as before, each once" the constant `BEFORE` stays; the expected parts are `BEFORE`'s with its two `params` entries (`METRICS_U2_PART=0/2`, `1/2`) replaced by the three new ones, under the comment "SP7e Task 6: U2 in three parts, the same leaves (u2Parts.test.ts)".
- [ ] **Step 2: Run, see it fail.** `npx vitest run --project unit test/unit/u2Parts.test.ts`, `…/shards.test.ts`. FAIL: three parts are balanced afresh; the table has two halves.
- [ ] **Step 3: Implement.** In `u2PartLeaves`, for n = 3: take `u2PartLeaves(2, cost)`, sort part 1/2's non-island leaves by cost ascending, ties by path ascending, and move those at the ranks `round(i · (m − 1) / 19)`, i = 0 … 19, m their number, so that the costliest leaf is among them. Fewer than 20 throws that text **(plan)**. Each part stays in `u2Leaves()` order. The function's comment says why n = 3 is its own case.
  `metricShards.mjs`: `terrain-surface-large-slice-0` gets `params.metric.ts` in `files` and in `whole` (which already holds the stream file), and `METRICS_U2_PART: '2/3'` in `env` beside its profile and slice. The other two change their value.
- [ ] **Step 4: Run and pass.** Both files; `node .github/scripts/metricShards.mjs check`. PASS. Under H, the moved part alone: `H env METRICS_U2_PART=2/3 npx vitest run --project metrics-quick test/metrics/params.metric.ts --maxWorkers=4`: green, 20 leaves live. Write its seconds down.
- [ ] **Step 5: `FILE_COST`.** `params` in `fileCost.ts` is the longest part's time. Read `1/3` the same way and write the longer of `0/3` and `1/3` (today's 172.2 is `0/2`, which has not changed), with the comment's part names.
- [ ] **Step 6: Commit** the 7 paths of **Files**: `ci(sp7e): twenty of U2's leaves move to the shard with room`. Then `node test/tools/select.ts --base <parent>` and its H and G lines.
- [ ] **Step 7: Read the push** (the controller pushes): `gh run view <id> --json jobs`. `caves-presets-params` ≤ 300 s, `terrain-surface-large-slice-0` ≤ 280 s, 20 jobs, wall ≤ 6:00. Over: tell the controller with the times. No lava fixture lands before this is green.

**Push:** alone, and **read green before Task 20**.

---

### Task 7: Read — small lava on real pools, and the review places

**What is read.** Small lava will move by two steps only: fall, then share in quarters. If small pools keep too much lava above a hole, the shares must be finer. This task finds out before anything is built on it. It also finds the places the user will visit.

**Files**
- Scratch only (`.superpowers/sp7e/reads/`, never committed): `smallLava.mjs`, `smallLava.worker.ts`, `small-lava.json`, `places.md`
- Read only, copied and not edited: `.superpowers/sp7e/scan/lavaScan.mjs`, `lavaScan.worker.ts`, `sites.mjs`, `lava-scan.md`

**Interfaces**
- Consumes: the scan's worker, which makes one region of 16 × 16 chunks with the game's own stages and labels its generated lava bodies (6-connected), each with its size, whether it is big (over `PERMANENT_BODY_VOXELS` = 1,000 voxels, or not fitting the 3 × 3 window), and its open voxels (air above). `sites.mjs` lists the regions (seeds 42, 1, 2, 3, 7, 99).
- Produces: one number for Task 37, `LAVA_SHARE_EIGHTHS` 2 or 1, and seven places for the list of review links.

- [ ] **Step 1: The model.** In the copy of the worker, for each small body with 9 or more open voxels, cut out its bounding box grown by 8 blocks sideways and 2 up and 12 down, as two arrays: solid or open, and eighths of lava (a source is 8; a level l is 8 − l, a falling voxel 8). Skip a body that touches water or a spring's flow in that box, and count the skipped.
  **The hole:** at the body's lowest layer, the solid voxel beside a lava voxel, sideways, with the fewest solid voxels between it and open space; carve the straight line from it outwards for 8 voxels and, at its end, a shaft of 12 down. The level of the break is that lowest layer.
  **One step**, over a copy of the values, voxels in ascending order of y, then z, then x; amounts given in the step are added to the receiver at once:
  1. Fall: below is open and holds m < 8: move min(n, 8 − m).
  2. While the voxel holds ≥ 4 eighths and some side is open and holds at most (n − 4): give 2 eighths to the emptiest such side, ties W, E, N, S.
  Repeat until a step moves nothing (at most 5,000 steps; more is a fault: stop and look).
  Check the model on three hand cases first: 8 eighths on level ground rest as 2, W 2, E 2, N 2, S 0 after one step; a row of 8 full cells open at one end rests as 2, 4, 6, 8, 8, 8, 8, 8 from the opening; a 3 × 3 × 2 pool with its floor's centre broken over a shaft keeps at most 24 of its 144.
  **Two figures of a pool (plan),** each over the body's eighths at the start: A, the eighths at rest in the old body with its lowest layer counted; B, the same without that layer. The spec says "the share of the volume that stays above the level of the break". A reads the level as the hole's floor and B as its top. In a pool one deep B is always 0, so B alone would hide the case the rule is about.
- [ ] **Step 2: Run** under H from the repository's root, region by region, until at least 40 pools are read; go on to the end of a region once begun (`default` has about 80 such pools a square kilometre; a region is 0.066 km², so expect about 8 to 12 regions). Write each pool (seed, place, size, the two figures) to `small-lava.json` as soon as its region ends.
- [ ] **Step 3: Decide.** Take the medians of A and B (B is never over A).
  - **Both at or under 50 %:** quarters stay: `LAVA_SHARE_EIGHTHS` = 2 in Task 37.
  - **A over 50 %, B not:** the two readings part. STOP: give the controller both medians and the pools' depths; Task 37 waits for the answer. Read the finer shares below too, so that the choice has its figures.
  - **Both over 50 %:** single eighths with a gap of 2: `LAVA_SHARE_EIGHTHS` = 1. Run the model once more with shares of 1 where the side holds at most (n − 2), record the new median, and have Task 37's worked figures written again before it starts: the thinnest layer is then 1/8 and a one-deep pool goes down for 7 cells instead of 3.
  Tell the controller both medians, the number of pools, the quartiles and the skipped.
- [ ] **Step 4: The places**, in `places.md`. For each: the seed and profile, the block to act on, the player's pose (x, y, z, yaw, pitch) 6 to 12 blocks away with free sight, and one sentence on what must be seen. Seed 42 and `default` unless none is found.

  | Link | To find | What it must show |
  |---|---|---|
  | 2 | open sea at least 12 deep and 64 wide | a cut box fills again |
  | 5b | a shore with sea at arm's length and level ground beside it | the bucket fills at the sea, empties on land, fills again |
  | 6 | a river wide enough to stand in, 2 deep | the player is not carried |
  | 7 | an endless lava pool with a bank over lower ground | opened, it pours; plugged, it recedes; a cut box is full at once |
  | 8 | a small lava pool of ≥ 9 open voxels with a bank to open | it drains and leaves a glowing crust; the model's figure for it |
  | 9 | a lava pool open to the sky or in a wide cave | a water bucket gives obsidian with water above |
  | 11 | a lava spring whose fall ends in water | stone under it with lava on top, cobblestone at its side |

  Read each place's voxels with a scratch script before it goes on the list. If link 11 has no natural place in the regions scanned, say so and give the nearest lava spring to water, with the blocks to remove.
- [ ] **Step 5: Nothing is committed.** Give the controller the decision, the seven places and the two file paths.

**Outcome (2026-12-25):** 52 pools read; medians with quarters A 95.0 %, B 68.3 %, with eighths 70.6 % and 18.9 %. So `LAVA_SHARE_EIGHTHS` = 1, confirmed by the user the same day (S §9.4).

**Push:** nothing to push.

---

### Task 8: The wake lever

**Why.** Today every edited voxel schedules itself and its 6 neighbours, whatever they hold, and looks at up to 82 voxels more. A house pasted on dry grass keeps the water sim at its limit for a minute and a half. The rule becomes: nothing where no fluid is near.

**The rule (S §6.2), for a whole batch.** Fluid is water or lava.
1. Know which voxels hold fluid, before or after the edit, within 4 blocks sideways and 2 up and down of the edited ones. Sections (16³) that hold no fluid are skipped whole.
2. No fluid there: schedule nothing.
3. Otherwise an edited voxel schedules its 7 voxels (itself and its 6 neighbours) only when some fluid lies within 2 steps of it (the 25 voxels at |dx| + |dy| + |dz| ≤ 2), and asks `wakeSet` only when some lies in that set's own reach (|dx| + |dz| ≤ 4 on its layer or the one above).

*Known difference:* an old dry pocket 3 or more steps from an edit, beside old water, may no longer be woken by it. It wakes when touched nearer.

**Files**
- Create: `src/sim/wake.ts`, `test/unit/wake.test.ts`
- Modify: `src/sim/simReader.ts` (`SimAccess`), `src/sim/simAccess.ts` (the store's answer), `src/sim/fluidSim.ts` (`FluidSim`, `Engine.edited`, :1478), `src/sim/edits.ts` (`EditHooks`, :799, its doc, and the end of `applyEdits`), `src/workers/simHandler.ts` (`editHooks`, :758)
- Modify: `test/harness/simScenarios.ts` (`storeSimRunOf`'s hooks, `applyScenarioEdit`), `test/harness/undoRun.ts`, `.github/scripts/unitShards.mjs`, `test/unit/shards.test.ts`, `test/harness/fileCost.ts`
- Test: `test/unit/simEdits.test.ts`, `simHandler.test.ts`, `simWriter.test.ts` (it builds the store's access)

**Interfaces**
- Consumes: `wakeSet(w: StepWorld, x, y, z, visit)` (`localFlow.ts:581`); `isPassable`, `standingProto` as `Engine.edited` uses them (`PASSABLE`, `STANDING`); `undoRunOf` (Task 4).
- Produces:
  ```ts
  // src/sim/wake.ts
  /** Changed voxels, each once, and the value each held before the batch (`state << 8 | fluid`). */
  export interface EditedVoxels { readonly n: number; readonly x: Int32Array; readonly y: Int32Array; readonly z: Int32Array; readonly before: Uint32Array }
  /** Calls `visit` for every voxel the batch wakes; a voxel may come more than once. Returns the calls. */
  export function wakeBatch(w: StepWorld, b: EditedVoxels, visit: (x: number, y: number, z: number) => void): number;
  // SimAccess: whether section sy (0 … 23, y −64 + 16·sy) of the column holds no fluid at all; absent: not known
  fluidFree?(cx: number, cz: number, sy: number): boolean;
  // FluidSim
  editedBatch(b: EditedVoxels, cols?: Set<number>): number;
  edited(x: number, y: number, z: number, before: number, cols?: Set<number>): void; // a batch of one
  // EditHooks
  written?(b: EditedVoxels): void; // once, after a whole accepted batch that changed something
  ```

- [ ] **Step 1: The failing tests**, `test/unit/wake.test.ts`. World: `createSimWorld({ x0: -48, y0: -4, z0: -48, w: 96, h: 24, d: 96 }, (y) => (y <= 0 ? STONE : AIR))`; a lake: `WATER_SOURCE` at y 0, x −20 … −10, z −5 … 5, then `generate()`. `build(x0)`: the voxels of a 5 × 3 × 5 stone box at x0 … x0 + 4, y 1 … 3, z −2 … 2, written with `w.write`, as `EditedVoxels` with `before` `AIR << 8`. `woken(b, w)`: the set of `"x,y,z"` that `wakeBatch(engineWorld(w), b, visit)` visits.
  The oracle, written in the test straight from the rule and with no sections: for each edited voxel, over all voxels within reach, `holds(q)` = q's value now, or its `before` if it is edited, has a fluid; near2 → its 7; near4 and (passable or standing changed) → `wakeSet`'s own visits.
  ```ts
  test('a house 20 blocks from a lake wakes nothing', () => expect(woken(build(10), w)).toEqual(new Set()));
  test('beside it, exactly the cells within 2 steps of water, with their neighbours', () => {
    const b = build(-9); // the lake ends at x −10, one layer below the house's floor
    expect(woken(b, w)).toEqual(oracle(b, w));
    expect(woken(b, w).size).toBeGreaterThan(0);
    expect(woken(b, w).has('-5,3,0'), 'the far wall').toBe(false);
  });
  /** A plane whose only water is one source at (0, 1, 0), its flows cleared. */
  const lone = (): SimWorld => { const w = widePlane().setFluid(0, 1, 0, WATER_SOURCE); w.generate(); w.clearFlows(); return w; };
  /** One voxel written to `value`: what it wakes. */
  const one = (w: SimWorld, x: number, y: number, z: number, value: number): Set<string> => {
    const before = w.value(x, y, z);
    w.write(x, y, z, value);
    return woken({ n: 1, x: Int32Array.of(x), y: Int32Array.of(y), z: Int32Array.of(z), before: Uint32Array.of(before) }, w);
  };
  test.each([[2, 1, 0, true], [1, 2, 0, true], [0, 3, 0, true], [0, 4, 0, false], [1, 3, 1, false]])('the edge of the 25 voxels: (%i, %i, %i) wakes itself: %s', (x, y, z, near) => {
    expect(one(lone(), x, y, z, STONE << 8).has(`${x},${y},${z}`)).toBe(near);
  });
  test('the edge of the wider set: 4 steps reach the source\'s dry sides, 5 reach nothing', () => {
    expect(one(lone(), 4, 1, 0, STONE << 8)).toEqual(new Set(['-1,1,0', '1,1,0', '0,1,-1', '0,1,1']));
    expect(one(lone(), 5, 1, 0, STONE << 8)).toEqual(new Set());
  });
  test('fluid that the batch takes away counts as before: its 7 voxels', () => {
    expect(one(lone(), 0, 1, 0, AIR << 8)).toEqual(new Set(['0,1,0', '-1,1,0', '1,1,0', '0,0,0', '0,2,0', '0,1,-1', '0,1,1']));
  });
  ```
  Here `widePlane()` is the world above without the lake, and `woken(b, w)` takes the world. Two more, by the same helpers:
  - "two groups 80 blocks apart do not read what lies between": one stone at (−40, 1, 0) and one at (40, 1, 0) in one batch, no `fluidFree`, a wrapper that counts the calls of `value`: at most 2 × 82 + 50.
  - "200 random batches agree with the oracle": `testRng(8)`, 1 to 40 different voxels in x, z −24 … 8, y −1 … 4, each to stone, air or `WATER_SOURCE | FLUID_FINITE`, over a fresh lake world each time.

  And one for `fluidFree` in `simWriter.test.ts`, on its store: true for a section whose fluid is the uniform 0; false for one with water; false after `write` staged water into a dry one; true for a column that is not Published.
- [ ] **Step 2: Run, see it fail.** `npx vitest run --project unit test/unit/wake.test.ts`. FAIL: no module.
- [ ] **Step 3: `wakeBatch`.** Marks are kept **per 16³ section**, never over one box round the batch: a move's source and target may lie far apart. For each section a `Uint8Array(4096)` made when first needed: 0 not read, 1 dry, 2 fluid. First every edited voxel whose `before` holds fluid is marked 2. A voxel is read (`w.value`) at most once; −1 counts as dry. For each section with edits: when every section within 4 blocks sideways and 2 up and down of it answers `w.fluidFree?.(…) === true` and has no mark 2, its edits are skipped with no other look. For the rest the two tests above. `wakeSet` is asked under today's condition too: `PASSABLE` or `STANDING` differs between `before` and now.
  `fluidFree` in `simAccess.ts`, inside the read section (`enter()`): a column not Published → true; else the held column's fluid section is the number 0 and `stagedIn` finds no staged writes there.
- [ ] **Step 4: The engine and the hook.** `Engine.editedBatch`: `stepper.invalidate` for every edited voxel, as today (the drain maps read solid voxels too); `w.beginTick?.()`; `wakeBatch` with a visit that schedules and adds `KEY(x >> 4, z >> 4)` to `cols`; `w.beginTick?.()`; the number of visits. `edited` builds a batch of one.
  `applyEdits`: after an accepted batch, gather the edits with `still !== true` and `written[k] !== prevValue[k]`, in edit order, then the gathered voxels of a take, in take order; a voxel that comes twice stays once, with its first `before` **(plan)**; call `hooks.written` once, and not at all with none. **`still` edits still wake nothing: that is Task 11.**
  `editHooks` in the handler: `written: (b) => { e.sim.editedBatch(b, cols); }`. The same in `storeSimRunOf`. `applyScenarioEdit` builds one batch of the edit and what its take gathered. `undoRun.ts` times the one call.
- [ ] **Step 5: The pins that change.** Fakes of `written` take `(b)`. `simEdits.test.ts` has two helpers named `hooked` (:1518 and :1897): both fill `calls` and `replaced` from `b`, one entry for each voxel, in the order of its arrays. Only the empty fake at :1989 stays as it is. One test there changes what it expects, 'an edit whose value equals the current value calls no `written`' (:1584-1592): its batch sets A to glass and puts it back, which called twice; now A comes once, with its first `before`. So `calls` is `[[A.x, A.y, A.z]]` in the form the test has, `replaced` is `[val(AIR)]`, the comment says "a voxel that comes twice comes once, with the value it had before the batch", and the message of the second `expect` says "the value before the batch". In `simHandler.test.ts` a case that edits **dry land** and counts 7 now counts 0: give such a case fluid beside it (`besideWater()`, or `place`, whose voxel holds water and so still counts 7) and keep its numbers; do not lower a number. The case of S7c §8.2 in the describe "old saves and settled worlds reloaded" (the block beside a dry pocket, the water within 2 steps) must pass **unchanged**; if it does not, the rule is built wrong.
- [ ] **Step 6: The shard.** `'wake'` joins `liveness` as `laptopParts` did: `LIVENESS` 15, the set 71, `rest` `2 * 71`, a `FILE_COST` entry.
- [ ] **Step 7: Run and pass.** Under H: `npx vitest run --project unit --maxWorkers=4 wake simEdits simHandler simWriter fluidSim fluidStep localFlow blockHistory shards`. PASS. Then the read of Task 4, with its command (`READ_EDIT=1`): in `undo.recorded.json` the two dry rows have `scheduled` 0, and `wakeMs` is told beside `undo-before.json`'s. If Task 4 wrote a second step here, do it now, with its own test.
- [ ] **Step 8: The sim's own rows.** `node test/tools/laptopParts.ts L1`: `sim.tick` p95 ≤ 4 ms and at most 1.3 × the baseline (1.393 ms). Over: STOP.
- [ ] **Step 9: Commit** the paths of **Files**: `feat(sp7e): an edit wakes the water only where fluid is near`. Then `node test/tools/select.ts --base <parent>` and its H and G lines.

Task 16 reads S §6.2's figures in Chrome.

**Push:** may go.

---

### Task 9: A tool's step keeps its mark, and the edit's new flags travel

**Why.** The undo of a paste must accept that water moved in its cells; the undo of a click must not. So a step in the history says which tool made it, and an edit says so to the sim. This task carries the marks everywhere. Task 10 reads them.

**Files**
- Modify: `src/persist/saves.ts` (`HistoryStep` :109, `IdStep` :136, `normalizeStep` :410, `AnyStep` :514, `createStepIds` :529, `writeRecord` :562, `historyOps` :576, `migrateHistoryFluid` :626), `src/ui/world/blockHistory.ts` (`BlockStep` :66, `createActionPost` :290), `src/sim/edits.ts` (`Edit` :108), `src/workers/protocol.ts` (`PACKED_STILL` :795, `packEdits` :801, `unpackEdits` :822, `editOk` :1013, `packedOk` :1023, and the comments that say "at most 3" and "0 … 3"), `src/ui/world/worldPage.ts` (the three posts :3105, :3136, :3225; the type `actionPost` :2832, :4362; the wrappers :4336, :4426, :5279, :6093)
- Test: `test/unit/saves.test.ts`, `wiworld.test.ts`, `blockHistory.test.ts`, `protocol.test.ts`, `worldPage.test.ts`

**Interfaces**
- Produces:
  ```ts
  // saves.ts
  export type ToolKind = 'paste' | 'cut' | 'move';
  // HistoryStep, IdStep and blockHistory's BlockStep gain
  readonly tool?: ToolKind;
  // edits.ts, on Edit: compare as a tool's edit; expect the generated value instead of `expect`
  readonly tool?: boolean;
  readonly generatedExpect?: boolean;
  // protocol.ts, beside bit 0 (revert) and PACKED_STILL = 2
  export const PACKED_TOOL = 4;
  export const PACKED_GENERATED = 8;
  // blockHistory.ts
  createActionPost(o: { post(edits: readonly Edit[], tClick?: number): Promise<EditOutcome>; record(step: BlockStep): void }):
    (edits: readonly Edit[], tClick?: number, tool?: ToolKind) => Promise<EditOutcome>;
  ```
  An absent mark is left out of the object (`...(tool === undefined ? {} : { tool })`), never written as `undefined`: old records and old tests compare equal.

- [ ] **Step 1: The failing tests.**
  - `saves.test.ts`: a step `{ edits, tool: 'cut' }` keeps its mark through each of the five places that build a step again from its edits: `normalizeStep`; `createStepIds` (its first records and `recordOf`); `writeRecord`; `historyOps`; `migrateHistoryFluid`, both when it changes the step and when it does not. `normalizeStep({ edits, tool: 'fill' })` equals `{ edits }`: an unknown value drops the mark, not the step. A step with no mark has no key `tool` (`expect(Object.keys(step)).toEqual(['edits'])`). One whole trip: flush, reload, backup, each with a marked and a plain step.
  - `wiworld.test.ts`: a world with a marked step, exported and imported, has it.
  - `blockHistory.test.ts`: `createActionPost`'s post called with `(edits, undefined, 'paste')` records `tool: 'paste'`; without the third argument the step has no key `tool`; `snapshot()` and `restore` keep it.
  - `protocol.test.ts`: `unpackEdits(packEdits(es))` returns each of `still`, `tool`, `generatedExpect` as given, alone and together, and the revert bit; flags of 15 pass `packedOk`, 16 is refused. The refusal row "a flags byte of 4" (:1165, `Uint8Array.of(0, 4, 0)`) becomes 16. `editOk` refuses `tool: 1` and `generatedExpect: 'yes'`.
  - `worldPage.test.ts`: the clipboard tool's paste, move and cut call `actionPost` with 'paste', 'move', 'cut' as the third argument.
- [ ] **Step 2: Run, see them fail.** Under H, `npx vitest run --project unit --maxWorkers=4 saves wiworld blockHistory protocol worldPage`. FAIL: the marks are gone after each place; flags over 3 are refused.
- [ ] **Step 3: Implement** by the interfaces. `historyWriteOk` in `protocol.ts` looks only at `id` and `edits` and lets `tool` pass: leave it, since `normalizeStep` cleans what is loaded **(plan)**. The page's `actionPost` types gain `(edits, tClick?, tool?)` and every wrapper passes the third argument on; the bench's `post` ignores it. The sim reads neither flag yet.
- [ ] **Step 4: Run and pass** the same five files, then `npm run typecheck`.
- [ ] **Step 5: Commit** the 10 paths of **Files**: `feat(sp7e): a tool's step keeps its mark, saved and sent`. Then `node test/tools/select.ts --base <parent>` and its H and G lines.

**Push:** with 10 and 11.

---

### Task 10: The undo of a tool's step

**The rule (S §6.3).** For each cell, E is the value the last run left there, N the value there now. A cell of a tool's step is accepted when:

| Case | E | N |
|---|---|---|
| nothing happened | E | E |
| fluid came, went or changed level | a block state | the same state with any fluid byte |
| a torch was washed away | a `displace` state (torch, wall torch) | air, with any fluid |
| fluid turned to rock | air or a `displace` state, with or without fluid | obsidian, cobblestone or stone |

Anything else is a change by hand: the whole step is refused, nothing is written, the step is dropped. The undo writes exactly the entries from before the step. Redo uses the same table and writes the entries from after it. Click steps, and steps saved before SP7e, keep today's exact rule.

**Where the step left no entry**, E is the **generated** value, read by the sim. Today the page sends the value it reads at that moment, so the sim would compare the world with itself and accept anything.

**Files**
- Modify: `src/sim/edits.ts` (`editedValue` :394, `validate` :435), `src/world/blocks/tags.ts`, `src/ui/world/blockHistory.ts` (`editsOf`, `waterMoved` :152, `filledSince`, `run`, the notices, the module comment), `src/ui/world/worldPage.ts` (`createBlockHistory`'s calls, :4289 and :5700)
- Test: `test/unit/simEdits.test.ts`, `test/unit/blockHistory.test.ts`

**Interfaces**
- Consumes: `Edit.tool`, `Edit.generatedExpect`, `BlockStep.tool` (Task 9); `FLUID_MODE`, `FLUID_MODE_DISPLACE` (air is `displace` itself), `STATE_TYPE`, `NO_ENTRY`.
- Produces:
  ```ts
  // edits.ts
  export function toolAccepts(left: number, now: number): boolean;                          // the table: E, N
  export function editAccepts(e: Edit, current: number, generated: number): boolean;        // the one comparison (plan)
  // tags.ts: 1 for the rock a reaction makes, by type id: cobblestone and stone (Task 29 adds obsidian)
  export const REACTION_ROCK: Readonly<Uint8Array>;
  // blockHistory.ts
  export const LAVA_MOVED_UNDO = "Can't undo there: the lava has moved";
  export const LAVA_MOVED_REDO = "Can't redo there: the lava has moved";
  export const TURNED_TO_ROCK_UNDO = "Can't undo there: it turned to rock";
  export const TURNED_TO_ROCK_REDO = "Can't redo there: it turned to rock";
  // createBlockHistory's options gain the generated value, −1 where it is not known
  generated?(x: number, y: number, z: number): number;
  ```

- [ ] **Step 1: The failing tests**, `simEdits.test.ts`. `F` = `WATER_SOURCE`, `f` = level 3 water, `V(state, fluid)` a value:
  ```ts
  test.each([
    ['nothing happened', V(OAK_PLANKS), V(OAK_PLANKS), true],
    ['fluid came', V(AIR), V(AIR, f), true],
    ['fluid went', V(AIR, F), V(AIR), true],
    ['fluid came into a ladder', V(LADDER), V(LADDER, f), true],
    ['a torch washed away', V(TORCH), V(AIR, f), true],
    ['a wall torch washed away, the water gone', V(WALL_TORCH), V(AIR), true],
    ['water turned to stone', V(AIR, F), V(STONE), true],
    ['air, then cobblestone', V(AIR), V(COBBLESTONE), true],
    ['a torch, then stone', V(TORCH), V(STONE), true],
    ['a block put in air by hand', V(AIR), V(OAK_PLANKS), false],
    ['a block taken by hand', V(OAK_PLANKS), V(AIR), false],
    ['a block changed for stone', V(OAK_PLANKS), V(STONE), false],
    ['a ladder is no torch', V(LADDER), V(AIR, f), false],
    ['another torch', V(TORCH), V(WALL_TORCH), false],
  ])('toolAccepts: %s', (_, left, now, ok) => expect(toolAccepts(left, now)).toBe(ok));
  ```
  And over the store: an edit with `tool` over a cell whose fluid moved is taken; one refused cell refuses the batch `'changed'` and writes nothing in the others; `generatedExpect` compares with the generated value whatever `expect` says; `tool` on a `revert` writes the generated value; an edit with no flag stays exact.
  `blockHistory.test.ts`, S §6.3's four worked examples on the tick engine (the file's `seamRig` pattern: a `createSimWorld`, `createScenarioSim`, `createActionPost`, `createBlockHistory`; the tool's edits written by hand with `tool: true` and posted with the kind; **the rig must refuse a batch whole**, so check every edit with `editAccepts` before it writes the first):
  1. A 3 × 3 × 1 slab of finite water pasted on a plane with an edge; run to rest; undo: the 9 cells are air, the water that ran off the edge is where it was.
  2. A 3 × 2 × 3 box cut from a lake of sources; the lake flows in; undo: the 18 cells hold their old bytes, bit for bit.
  3. A hut with a torch in a cell that water then takes (write the washed value by hand: `AIR << 8 | water`; Task 15 makes the sim do it); undo accepted; redo brings the hut back with its torch.
  4. One wall block of the hut changed by hand, the hand step dropped from the history (`restore([hut], [])`); undo: refused, `"Can't undo there: the blocks changed"`, nothing written, `size` 0.

  Then: **a cut above ground whose cells left no entry**, with `OAK_PLANKS` put by hand in one of them after it, is refused (today it is accepted and the planks are lost); the same with redo. A click step whose cell now holds lava says `LAVA_MOVED_UNDO`; redo the same. A refused tool step always says "the blocks changed".

  Rock is named only where the step expected a fluid. For a click step whose cell now holds cobblestone:

  | The step | What the refused side expects | The notice |
  |---|---|---|
  | (a) a bucket's pour, undone | small water in air (`AIR << 8 \| 144`) | `TURNED_TO_ROCK_UNDO` |
  | (b) a take of poured water, undone: `before` pure water, `after` `NO_ENTRY` (generated dry air) | `NO_ENTRY`, from pure water: `filledSince` | `TURNED_TO_ROCK_UNDO` |
  | (c) a broken generated block, undone | dry air (`AIR << 8`) | "Can't undo there: the blocks changed" |
  | (a) redone: `before` `NO_ENTRY` (generated dry air), `after` the poured water | `NO_ENTRY`, from pure water: `filledSince` with the sides swapped | `TURNED_TO_ROCK_REDO` |
  | (b) redone | the water that the undo put back | `TURNED_TO_ROCK_REDO` |
  | (d) a block placed in a dug voxel (`before` the entry `AIR << 8`, `after` planks), undone, then redone | dry air | "Can't redo there: the blocks changed" |

  And (b) with cobblestone as the generated block: no rock notice.
- [ ] **Step 2: Run, see them fail.** `npx vitest run --project unit test/unit/simEdits.test.ts`, `…/blockHistory.test.ts`. FAIL: no `toolAccepts`; examples 1-3 are refused `changed`; the planks are lost.
- [ ] **Step 3: The sim.** `editAccepts`: E = `generatedExpect ? generated : expect`; with `tool`, `toolAccepts(E, current)`; else today's test (a `looseFluid` set compares the state alone, everything else exactly). `editedValue` and `validate` both call it in place of their own comparisons, so the two cannot differ. `validate` reads the generated value also for an edit with `generatedExpect`; with no generated column the answer is `'noProto'`, before the comparison. In `editedValue` a `revert` still writes the generated value and a `still` set still makes small water, keeping `current`'s byte where the levels are equal.
- [ ] **Step 4: The history.** `editsOf` for a marked step: every edit `tool: true`, never `still`; where the side it leaves (`from`) is `NO_ENTRY`: `expect: 0, generatedExpect: true` and no read. For a plain step nothing changes.
  `run`: `filledSince` is skipped for a marked step; a refused marked step says "the blocks changed".
  For click steps both helpers answer `'water' | 'lava' | 'rock' | null`:
  - `waterMoved` becomes `movedSince(edits)`: voxel by voxel in edit order, the first that gives an answer decides: `expect` holds fluid and now is another state of `REACTION_ROCK` → 'rock'; now holds a fluid of a type its `expect` does not → that type. If none does and every voxel that differs differs only in its fluid byte → the type of the first one's fluid (now's, else `expect`'s). Else null.
  - `filledSince(step, press)`, asked for an undo **and for a redo (new; today only an undo asks it)**. For a redo the two sides are swapped: `before` for `after`, and a voxel's first edit in place of its last. The last edit of a voxel took an entry of pure fluid (air with water **or lava**) to `NO_ENTRY`, and now it holds water → 'water', lava → 'lava', or a state of `REACTION_ROCK` that is not the generated one → 'rock' **(plan: `generated` absent or −1: no such answer)**.

  The page gives `generated: (x, y, z) => { const g = store.generated(x >> 4, z >> 4); return g === null ? -1 : generatedAt(g, x, y, z); }`, inside the read section that `read` uses. `src/ui/` may import `generatedAt` only if the import rules allow it (`npx vitest run --project arch test/arch/imports.test.ts`); else write the same expression from `g.block` and `g.fluid`.
- [ ] **Step 5: Run and pass** both files, `worldPage.test.ts` and `imports.test.ts`.
- [ ] **Step 6: Commit** the 6 paths of **Files**: `feat(sp7e): the undo of a paste, cut or move accepts moved fluid`. Then `node test/tools/select.ts --base <parent>` and its H and G lines.

*Known limit, the spec's:* a stone put by hand where the step left air or fluid looks like rock made by a reaction, and the undo writes over it. It is reachable only when that hand edit has already left the history.

**Push:** with 9 and 11.

---

### Task 11: Paste, cut and move wake the water

**The change (S §6.1).** A bulk edit wakes fluids as a click does. The flag `still` keeps one meaning: "the user's water becomes small water" (finite, bit 7 set). It stops meaning "wake nothing". And a tool's edits carry `tool: true`, so that a batch is no longer refused because water moved between the page's read and the sim's check.

**Files**
- Modify: `src/sim/edits.ts` (the `still` filter at the end of `applyEdits`; the docs of `Edit` :98 and `EditHooks` :789), `src/workers/simHandler.ts` (the loop at :1019-1020; the comment at :95), `src/ui/world/pasteBatch.ts` (`pasteBatch` :122, `moveBatch` :151 and :155, `cutBatch` :202; the module comment :14-16), `src/sim/fluidSim.ts` (the comment at :179-181), `test/harness/simScenarios.ts` (the `still` loop in `storeSimRunOf`'s `edit`, :909, and its doc)
- Test: `test/unit/simHandler.test.ts`, `simEdits.test.ts`, `pasteBatch.test.ts`, `worldPage.test.ts` (:5883-5886, :6048), `meshFluid.test.ts` (:1903, title only), `blockHistory.test.ts`

**Interfaces**
- Consumes: `FluidSim.editedBatch` (Task 8), `toolAccepts` through `Edit.tool` (Task 10).
- Produces: every edit of `pasteBatch`, `moveBatch` and `cutBatch` is `{ …, still: true, tool: true }`. The step records the reply's `prev`, the value really replaced, as `createActionPost` already does.

- [ ] **Step 1: The failing tests.**
  - `simHandler.test.ts`, new: "cut a box while water runs through it". Break `besideWater()`'s voxel r by a click and read r's value then (dry air). Run until r holds water (at most 1 s). Post a cut of r whose `expect` is the value read before, `{ ...set(...r, val(AIR), read), still: true, tool: true }`: accepted; the reply's `prev` is the entry of the water that was there, its `next` `val(AIR)`; `pendingCount()` > 0.
  - `simEdits.test.ts`: :1645, the title ends "… `still` edits are written to the hook as clicks are"; the assertion on `calls` becomes `[[A.x, A.y, A.z], [W.x, W.y, W.z]]`. :1658, a marked byte: the first paste is in `calls`, the two that change nothing are not.
  - `blockHistory.test.ts`: "pasted water on a slope runs": a slab of `WATER_SOURCE` posted with `still` and `tool` on a plane with an edge; after 400 ticks some of its water is below the edge and Σ eighths is the slab's 8 a cell (a pasted spring is small water: `fluidFinite` of a pasted cell is true).
  - `pasteBatch.test.ts`: the expected edits at :66, :89 and :363 gain `tool: true`; the describe at :368 is "the selection tool's edits are `still` and `tool`" and checks both. `worldPage.test.ts`: the same at its five literals.
- [ ] **Step 2: Run, see them fail.** Under H, `npx vitest run --project unit --maxWorkers=4 simHandler simEdits blockHistory pasteBatch worldPage`. FAIL: the cut is accepted but nothing is pending; `calls` is empty; `tool` is missing.
- [ ] **Step 3: Implement.** Drop the test on `still` where `applyEdits` gathers its changed voxels. Drop the loop `for (const e of batch) if (e.still === true) engine.sim.invalidate(…)` in the handler and its twin in the harness: `editedBatch` invalidates every changed voxel. Add `tool: true` in the four places. Correct the comments that say a paste schedules nothing.
- [ ] **Step 4: The pins that change** in `simHandler.test.ts`:
  - :1583 "an accepted batch invalidates the kept drain grids it reaches …": its pastes now wake the water, so the scene is laid by a handler that never resumes (as the case at :1678 does: `createMemorySimHandler`, `attach`, `edits`, `drain`). Then on `t`: `evaluate(1, at(5))` as today, which builds the grid with the hole open. The hole pasted over, 1 s run: lx 2 holds `thin(2)`, lx 3 … 7 `thin(1)`, 0 pending (with the grid kept from before, lx 2 would have passed an eighth on). The hole cut open, 5 s run: Σ eighths over lx 2 … 7 is under the 7 laid. The helper `paste` loses its line on `pendingCount()`, and the water that ran out below is put back with the rest.
  - :1654 "… a paste batch (`still`) leaves it unchanged": the pasted stone at `spot(8, 8)` lies on dry land: still 7. Title: "a paste on dry land leaves it unchanged".
  - :1678 "… pasted, the same edit schedules nothing": pasted, the same edit now schedules the same voxels as the click: assert the pasted opening's `ticksOf` equals the clicked one's, and drop the two lines that expect 0 and 113 wet. Title: "… pasted, the same edit wakes the same".

  `meshFluid.test.ts:1903`: the title becomes "water hanging over air that nothing has woken reads FALLING_DEPTH, and so does a pool whose floor is gone". Its body writes by hand and wakes nothing, so it does not change; correct its inner comment.
- [ ] **Step 5: Run and pass** the files of Step 2 and `meshFluid`, `clipboard.metric.ts` on quick (under H). PASS.
- [ ] **Step 6: Commit** the 11 paths of **Files**: `feat(sp7e): paste, cut and move wake the water`. Then `node test/tools/select.ts --base <parent>` and its H and G lines.

**Push:** 9, 10 and 11 together. Ticks without the undo rule must never be on the branch's remote.

---

### Task 12: The bench waits for the sim's queue; the largest pastes read in Node

**Why.** The bench breaks a wall only once the sim is quiet. Today it takes "no message from the sim for 2 s" as quiet, and the sim sends none when nothing changed. A paste of still water in rock now fills the queue for about 8 s without changing anything, so the bench would break the wall with the queue full and measure something else.

**Files**
- Modify: `src/workers/protocol.ts` (`EditedMsg` :921, `TickedMsg` :986, their guards), `src/workers/simHandler.ts` (`postTicked` :530, `firePost`, `pendPost`, the `'edits'` reply :1027), `src/ui/world/bench.ts` (`simQuiet` :625, its two uses :4789 and :4991, `BenchWorld`'s hooks, the comments of `BENCH_QUIET_SPAN_MS`), `src/ui/world/worldPage.ts` (`createSimFigures` :1817, the hook at :5445, where an `edited` reply arrives)
- Test: `test/unit/simHandler.test.ts`, `bench.test.ts` (:5270), `protocol.test.ts`, `simClient.test.ts`, `worldPage.test.ts` (:7973), `simEdits.test.ts`, `wake.test.ts` (the sealed paste, Step 1), `test/metrics/edit.metric.ts`; every literal of the two messages in the tests gains `pending: 0`

**Interfaces**
- Produces:
  ```ts
  // EditedMsg: the sim's queue after the batch. TickedMsg: the queue at the post.
  readonly pending: number;
  // bench.ts
  export function simQuiet(last: Pick<TickedMsg, 'updates' | 'deferred' | 'busyMs'> | null, pending: number): boolean;
  // BenchWorld's hooks: the newest `pending` the page has seen, from either message; absent: 0
  simPending?(): number;
  // createSimFigures' object
  readonly pending: number; edited(pending: number): void;
  ```

- [ ] **Step 1: The failing tests.**
  - `simHandler.test.ts`: "the queue empties without a change: one `ticked` says so". One source of finite water (8/8) in a cell closed by rock on all sides, laid by a handler that never resumes; one rock beside it replaced by `OAK_PLANKS` with an edit: the reply's `pending` is 7; run 1 s: exactly one `ticked`, `dirty` empty, `pending` 0. Run 5 s more: no other. And: an `edited` reply beside water has `pending` 7, the same as `t.sim.pendingCount()`; a post with changes carries the count of that moment.
  - `bench.test.ts`: `simQuiet(null, 0)` true; `simQuiet(null, 1)` false; the four old cases with 0 as they were; a quiet `last` with `pending` 5 false. The fake flood: a paste whose `simPending` stays 9 for 12 s holds the wall that long, then breaks it; one that never ends is named `'paste'` in `timedOut` after `BENCH_QUIET.maxS` (30 s).
  - `worldPage.test.ts`: the figures keep the newest `pending` of both messages; `changed` does not count a post with no dirty column.
  - `protocol.test.ts`: both guards refuse a missing, negative or fractional `pending`.
  - `simEdits.test.ts`, on the canned dry store (:1106, stone to y 69, no fluid): a batch of 32,768 `still` sets, with `written` going to `wakeBatch` over a store-backed access: **0 visits**. This is what CI keeps of Step 5's dry read.
  - `wake.test.ts`, the sealed paste that CI keeps of Step 5's second read:
  ```ts
  test('a sealed paste of 32,768 voxels of still water: no write, few evaluations, at rest (SP7e spec §17, task 5)', () => {
    const w = createSimWorld({ x0: -48, y0: 0, z0: -48, w: 96, h: 68, d: 96 }, () => STONE);
    w.generate();
    const n = 64 * 64 * 8;
    const b = { n, x: new Int32Array(n), y: new Int32Array(n), z: new Int32Array(n), before: new Uint32Array(n).fill(STONE << 8) };
    let i = 0;
    for (let y = 2; y < 66; y++) for (let z = -4; z < 4; z++) for (let x = -32; x < 32; x++) {
      w.write(x, y, z, (AIR << 8) | WATER_SOURCE | FLUID_FINITE);
      b.x[i] = x; b.y[i] = y; b.z[i] = z; i++;
    }
    const sim = createScenarioSim({ name: 'sealed', world: w, edits: [], seeds: [], meta: { box: bandOf(w) } });
    sim.editedBatch(b);
    let updates = 0;
    let changed = 0;
    while (sim.pendingCount() > 0 && sim.simTick < 600) { const r = sim.tick(); updates += r.updates; changed += r.changed; }
    expect([changed, sim.pendingCount()]).toEqual([0, 0]);
    expect(updates).toBeLessThanOrEqual(43_008);
  }, 60_000);
  ```
  (`bandOf` and `createScenarioSim` are in `simScenarios.ts`. If the file now takes longer than its `FILE_COST`, raise that figure.) It guards what later tasks build on; it must pass when it is written. A failure here is a STOP, as in Step 5. See it fail once by a change made and taken back: one voxel of the rock beside the box dug to air.
- [ ] **Step 2: Run, see them fail.** Under H, the seven unit files. FAIL: `pending` is undefined; no `ticked` comes when nothing changed. (The dry store's case and the sealed paste pass already: Task 8 made them true.)
- [ ] **Step 3: Implement.** In the handler a flag `owesQuiet`: set to true when an `edited` reply or a `ticked` goes out with `pending > 0`, false when a `ticked` goes out with 0. After each tick, `pendPost` goes on when there are changes, **or** when `owesQuiet` and `pendingCount()` is 0; `firePost` the same. So a queue that empties after its last change posts once more, and one that nobody was told of posts nothing. An empty post touches no column, so it is no change for the autosave; say so where `simTicked` reads `dirty`.
  `simQuiet`: today's test and `pending === 0`. Tests in `simHandler.test.ts` that count posts: a case that now gets one more, empty, `ticked` at the end asserts it (`dirty` empty, `pending` 0); no other number changes.
- [ ] **Step 4: Run and pass** the seven files, then `npm run typecheck`.
- [ ] **Step 5: The two reads in Node**, as plain `test.runIf(READ_EDIT)` in `edit.metric.ts` (Task 4's constant), titled 'recorded: the largest dry paste' and 'recorded: the largest sealed paste', writing `test/metrics/.out/paste.recorded.json`:
  1. **Dry:** `pasteMaxBlock()` (32 × 32 × 32, 32,768 changes) at `placeOf(run, 32, 32, 32, false)` over `UNDO_REGION` (Task 4), as `still` and `tool`: record `editMs` and `scheduled`. `expect(scheduled).toBe(0)`. **Not 0: STOP.** The wake test is wrong and is mended before anything is built on it.
  2. **Sealed:** the bench's own paste: seed '42', 'default', region `cx0: 34, cz0: -12, w: 9, h: 9`, the box `BENCH_FLOOD_POSE.paste` (x 590 … 653, y −10 … 53, z −125 … −118: 64 × 64 × 8 in rock), each cell `(AIR << 8) | WATER_SOURCE | FLUID_FINITE` with `still`. Tick until `pendingCount()` is 0. Assert: no tick wrote (`changed` 0 throughout); Σ `updates` ≤ 43,008 (the 32,768 cells and the 10,240 round them); at most 600 ticks (30 s, the bench's wait; 168 by arithmetic). Record all three. **A miss is a STOP.**
- [ ] **Step 6: Run** `H env READ_EDIT=1 npx vitest run --project metrics-quick test/metrics/edit.metric.ts -t "recorded: the largest" --maxWorkers=4`. PASS. Tell the controller the figures.
- [ ] **Step 7: Commit** the paths of **Files**: `fix(sp7e): the bench waits for the sim's queue; the largest pastes read`. Then `node test/tools/select.ts --base <parent>` and its H and G lines.

**Push:** may go.

---

### Task 13: Dry rooms by hand — when water comes back

**Why.** Today a block broken where the generator had sea always turns back into sea, also inside a closed glass room.

**The rule (S §6.4).** When an edit empties a voxel whose generated value is a standing source, that fluid comes back in the edit only if
- (a) the voxel is **a spring's own voxel**: the generated value is a source, the cave byte is 0, and the generated voxels above and below are rock (fluid mode `block`; below y −64 counts as rock). It reads no class, so it works while classes are unknown; or
- (b) at least one of its 6 neighbours holds a **standing permanent source of the same kind** once the edit is done.

Else the voxel is left dry. Over many cells: a source that the batch takes away does not count, and the cells that come back are found **from the outside in**, first those that touch a source the batch does not write, then those that touch one that came back. The order of the edits cannot change the result. For water, a class that is unknown means dry; the ticks bring water in later. A click uses (a) and (b).

**Files**
- Create: `src/sim/fluidReturn.ts`, `test/unit/fluidReturn.test.ts`
- Modify: `src/sim/edits.ts` (`editedValue` :394, `airWaterSource` :368, `validate` :435, `EditHooks`), `src/workers/simHandler.ts` (`SimEngine` :250, `buildEngine` :747, `editHooks` :760)
- Modify: `test/harness/simWorld.ts` (`SimWorld.edit`, :68 and its body), `test/harness/simScenarios.ts` (`applyScenarioEdit` :460, `storeSimRunOf`'s hooks :900), `test/harness/undoRun.ts` (its hooks), `.github/scripts/unitShards.mjs`, `test/unit/shards.test.ts`, `test/harness/fileCost.ts`
- Test: `test/unit/simEdits.test.ts` (:1698, :1712), `fluidStep.test.ts` (:186-203), `blockHistory.test.ts` (:543)

**Interfaces**
- Consumes: `CLASS_PERMANENT`, `CLASS_MISSING` (`permanence.ts`); `ColumnView.block`, `.fluid`, `.cave` through `store.generated(cx, cz)`; `generatedAt`.
- Produces:
  ```ts
  export const RETURN_OWN = 1;
  export const RETURN_TOUCH = 2;
  /** The generated world at a voxel; `value` −1 where it is not known. New here: no such type exists yet. */
  export interface GeneratedRead { value(x: number, y: number, z: number): number; cave(x: number, y: number, z: number): number }
  export function springOwnVoxel(g: GeneratedRead, x: number, y: number, z: number): boolean;
  /** The cells a batch leaves empty, each once, and which rules may bring its fluid back (RETURN_* bits). */
  export interface EmptiedCells { readonly n: number; readonly x: Int32Array; readonly y: Int32Array; readonly z: Int32Array; readonly rules: Uint8Array }
  export interface ReturnRead {
    /** The value once the batch is done, before any return; −1 unknown. */
    value(x: number, y: number, z: number): number;
    generated(x: number, y: number, z: number): number;
    ownSpring(x: number, y: number, z: number): boolean;
    /** The class of the generated source standing there: CLASS_PERMANENT, CLASS_FINITE or CLASS_MISSING. */
    standingClass(x: number, y: number, z: number): number;
  }
  /** 1 for each cell whose generated fluid comes back. 'regenerating' is never answered before Task 38. */
  export function fluidReturns(cells: EmptiedCells, r: ReturnRead): Uint8Array | 'regenerating';
  // edits.ts: which rules an accepted edit asks for; 0 for none
  export function returnRules(e: Edit, written: number, generated: number): number;
  // EditHooks: in place of permanentSource
  standingClass?(x: number, y: number, z: number): number;
  ```
  `editedValue(e, current, generated)` loses its fourth parameter and gives the dry value; the return is decided for the whole batch after it.

- [ ] **Step 1: The failing tests**, `fluidReturn.test.ts`. A small fake of `ReturnRead` over a `Map` of generated values, one of the values now, and one of classes.
  - **Order:** 200 random batches (`testRng(13)`, 1 to 60 cells of a 6³ box of generated water sources with a third of the box's outside replaced by stone; rules 0 to 3 at random; classes at random among the three): the answer in one order equals the answer in the reverse order, cell by cell.
  - **From the outside in:** a row of 5 emptied sources whose far end touches a permanent source: all 5 come back with `RETURN_TOUCH`; with the third one's rules 0, the two beyond it from the source stay dry. A whole pool emptied in one batch: all dry.
  - **Not enough:** a neighbour that is a finite source, a class that is missing, a level-1 flow, a source of lava beside emptied water, a source with bit 7: dry.
  - **`springOwnVoxel`:** true for a source with stone above and below and cave byte 0; false when either is air, the cave byte is not 0, or the value is a flow; at y −64 with rock above, true. Two springs side by side: true for both.
  - **Springs:** one, and two side by side, a block put on each and broken: they come back, also with every class `CLASS_MISSING`.

  And on a real rule, with `SimWorld.edit` and `createScenarioSim`: the glass room. Sea of sources y 1 … 12 over a stone floor, `classOf` permanent; `GLASS` shell round a 5 × 5 × 3 inside, the inside dry.
  ```ts
  test('a dry room stays dry when its torch is broken; its wall lets the sea in (S §6.4, examples 1-3)', () => {
    const { w, sim, click, rest } = glassRoom();
    click(place(TORCH), [2, 2, 2]); click(breakIt, [2, 2, 2]); rest();
    expect(eighthsInside(w), 'dry').toBe(0);
    click(breakIt, [6, 2, 2]);                                  // a wall block: it touches the sea
    expect(w.value(6, 2, 2)).toBe((AIR << 8) | WATER_SOURCE);
    rest();
    expect(eighthsInside(w)).toBeGreaterThan(0);
    click(place(GLASS), [6, 2, 2]); rest();
    expect(eighthsInside(w), 'the sea fed it: it recedes').toBe(0);
  });
  ```
  The inside is x 1 … 5, y 1 … 3, z 1 … 5, the shell the layer round it. The hole gives only one source to the room, and water makes a new source only between two, so none forms inside and all of it recedes. A last figure over 0 is a fault of the build, not of the test.
- [ ] **Step 2: Run, see it fail.** `npx vitest run --project unit test/unit/fluidReturn.test.ts`. FAIL: no module.
- [ ] **Step 3: `fluidReturns`.** A `Map` from the voxel to its cell index. A cell can come back only if its generated value is air with a source. First pass: `RETURN_OWN` and `ownSpring` → back; `RETURN_TOUCH` and a neighbour that is not a cell of the batch, whose fluid byte now equals its generated one, is a source of the cell's type, and has `standingClass` `CLASS_PERMANENT` → back. Then a queue from those that came back: each neighbour cell of the same type with `RETURN_TOUCH`, not yet back → back.
- [ ] **Step 4: The edits.** `returnRules`: `RETURN_OWN | RETURN_TOUCH` for a click's break (`op: 'set'`, `looseFluid`, no `bucket`, new state air) that leaves dry air where `airWaterSource(generated)`; else 0. Undo and redo carry no `looseFluid`, so they are 0 and stay exact.
  `validate`, after its loop and only when some edit asks: one cell for each voxel by its **last** edit in the batch; `value` = the batch's value there, else the store's (−1 where the column is not Published); `ownSpring` by `springOwnVoxel` over `store.generated`; `standingClass` = the hook, absent → `CLASS_MISSING`. For each cell that comes back, `written[k]` becomes its generated value; the write then removes its entry.
  The handler's hook is `perm.classOf`. While an Apply pauses the sim the classifier answers `CLASS_MISSING` for everything (Task 5): a break then gives dry air, or the spring.
  `SimWorld.edit(e, o)`: `o.permanentSource` becomes `o.standingClass`; it calls the same functions for its one cell, with the proto's cave byte.
- [ ] **Step 5: The pins that change.**
  - `simEdits.test.ts`: `hooked(perm)` becomes `hooked(classOf = () => CLASS_MISSING)` and gives `standingClass: classOf`. The picker of W asks also that the voxel above **or** below W is not of mode `block` (so W is not a spring's own) and that a neighbour of W is generated as a source. :1698 uses `() => CLASS_PERMANENT`, its title "a stone placed into the sea, then broken: …", its assertions as they are. :1712 uses `() => CLASS_FINITE` and stays air.
  - `fluidStep.test.ts:186-203` (`cliffSpring`: (0, 11, 0) in stone up to y 12): the option goes; the spring comes back by rule (a) with no class.
  - `blockHistory.test.ts:543`: `{ permanentSource: () => true }` → `{ standingClass: () => CLASS_PERMANENT }`.
- [ ] **Step 6: The shard.** `'fluidReturn'` joins `liveness`: `LIVENESS` 16, the set 72, `rest` `2 * 72`, a `FILE_COST` entry.
- [ ] **Step 7: Run and pass.** Under H: `npx vitest run --project unit --maxWorkers=4 fluidReturn simEdits fluidStep fluidSim blockHistory simHandler shards`. PASS. `grep -rn permanentSource src test` prints nothing.
- [ ] **Step 8: Commit** the 13 paths of **Files**: `feat(sp7e): a room closed under the sea stays dry when a block in it is broken`. Then `node test/tools/select.ts --base <parent>` and its H and G lines.

**Push:** may go.

---

### Task 14: Dry rooms by tool — Cut, a paste of air, and Move's source

**The rule (S §6.4, "By way of editing"), for water.** Lava's rows come in Task 38; until then a cell generated with lava keeps today's answer.

| Action | What it writes in an emptied cell | Then |
|---|---|---|
| **Cut** any cell; **paste** of an air cell where it changes something | air; at a spring's own voxel, the spring | the ticks bring the sea back from the box's sides, if they are open |
| **Move**, a source cell whose generated value is a block or dry air | the generated value, as today | |
| **Move**, a source cell whose generated value holds water, sea or small lake | air (new); at a spring's own voxel, the spring | the ticks bring back what touches it |
| Undo, redo | the stored entries, exactly | |

Moved water is not copied: today `moveBatch` sends nothing for a source cell that still equals its generated value, so the lake stays and a copy is added.

**Files**
- Modify: `src/sim/edits.ts` (`editedValue`, `returnRules`, `applyEdits` at the two tests of `looseFluid === true && written[k] === prevValue[k]` and at `const generated = e.op === 'revert' ? value : …`), `src/ui/world/pasteBatch.ts` (`moveBatch` :146-156, its doc and the module comment), `src/ui/world/blockHistory.ts` (`createActionPost`)
- Test: `test/unit/fluidReturn.test.ts`, `pasteBatch.test.ts`, `blockHistory.test.ts`, `simEdits.test.ts`, `worldPage.test.ts`, `test/metrics/edit.metric.ts`

**Interfaces**
- Consumes: `fluidReturns`, `returnRules`, `RETURN_OWN`, `RETURN_TOUCH` (Task 13); `createActionPost`'s third argument (Task 9); `storeSimRunOf`.
- Produces: `returnRules` answers `RETURN_OWN` for a `still` edit, `set` or `revert`, that leaves dry air where `airWaterSource(generated)`. A `revert` with `still` is a move's source cell; without it, an undo's. `createActionPost` leaves out, for a tool, each edit whose `prev` equals its `next`; a step with no edit left is **not recorded**.

- [ ] **Step 1: The failing tests.**
  - `fluidReturn.test.ts`, S §6.4's example 4 by tool: a stone on a spring's voxel, then cut, and moved away: the spring stands again with no entry; one spring, two side by side, classes unknown. The glass room of Task 13 filled with water by hand and emptied with a cut: dry, and dry after 400 ticks.
  - A small lake (5 × 5 × 2 sources, class finite) moved 20 blocks: the old place is dry, the new one holds 400 eighths, Σ over the world is what it was.
  - `simEdits.test.ts`: a `still` `revert` of a voxel generated as water writes `AIR << 8` with that as its entry; the same without `still` writes the generated value and no entry; one whose written value is the voxel's own (a cut of a spring's own voxel) writes nothing and its `prev` equals its `next`.
  - `pasteBatch.test.ts`: a source cell outside the target gets its `revert` when its value differs from the generated one, **or it holds fluid now, or its generated value does**; a dry cell equal to its generated value still gets none. A move of a 32 × 32 × 32 box of untouched sea onto dry ground: `{ why: 'tooMany', n: 65_536 }`.
  - `blockHistory.test.ts`: a tool's reply with `prev` `[a, b, c]` and `next` `[a, x, c]` records one edit, the second. All equal: **nothing is recorded**: `size`, `redoSize` and `version` are unchanged, the redo side is not cleared, and the next undo takes the step before. The post still answers `ok: true`, so the page still says "Cut". A click's step keeps equal pairs, as today.
- [ ] **Step 2: Run, see them fail.** Under H, the five unit files. FAIL: the moved lake is still there; the spring stays dry; empty steps are recorded.
- [ ] **Step 3: Implement.** `editedValue`, a `revert` with `still`: when the generated value holds water, its state with no fluid; else the generated value. In `applyEdits`, "writes nothing, its entry stays" holds for `looseFluid` **and** `still` edits **(plan)**, and `generated` is `generatedAt(…)` for every edit, since a `still` revert may write something else.
- [ ] **Step 4: The cut in the open sea, read in Node.** By reading, each layer fills from its corners and ends as generated. In `edit.metric.ts`, `test.runIf(READ_EDIT)('a 16 × 16 × 16 cut in the open sea closes with nothing saved (SP7e spec §6.4)', …)`: seed '42', 'default'; the first chunk, in a spiral from (0, 0), whose 3 × 3 chunks hold untouched water sources at every column from one same top layer T down to T − 16; `storeSimRunOf` with a region of 9 × 9 chunks centred on it. Write its chunk and T into the test as constants and assert that it is still open sea. Cut the chunk's x and z, y T − 15 … T, as `still` and `tool`; tick until nothing is pending (at most 20,000 ticks).
  ```ts
  expect(entriesOf(run.diffs), 'nothing saved').toBe(0);
  ```
  `entriesOf` counts the entries of every column in `diffs`. Record the ticks and evaluations in `test/metrics/.out/seaCut.recorded.json`.
  **0 entries:** done. **More:** Cut and Move use (b) for water too: `returnRules` answers `RETURN_OWN | RETURN_TOUCH` for `still` edits, the hook's class is asked, and this test then asserts 0 entries in the same edit with 0 ticks.
  **What CI keeps**, in `fluidReturn.test.ts` **(plan)**: 'a 4 × 4 × 4 cut in a small sea closes with nothing saved': a `createSimWorld` of 32 × 16 × 32 with a stone floor (y 0) and generated sources above it to y 12, `classOf` permanent; the cut's edits applied as one batch, the ticks run to rest: every voxel holds its generated value and no entry is left. It must say the same as the read; if only one of the two closes, STOP. Tell the controller which of the two it is; the table above then changes in the spec by Task 56.
- [ ] **Step 5: Run and pass** the five files under H, and `H env READ_EDIT=1 npx vitest run --project metrics-quick test/metrics/edit.metric.ts -t "cut in the open sea" --maxWorkers=4`.
- [ ] **Step 6: Commit** the 9 paths of **Files**: `feat(sp7e): cut and move leave dry rooms dry, and moved water is not copied`. Then `node test/tools/select.ts --base <parent>` and its H and G lines.

*Known limit, the spec's:* a cut dead end one block wide in a flooded cave gets running water, not a source; a click gives the source back.

**Push:** may go.

---

### Task 15: Moving water takes torches out

**The rule (S §6.5).** Whenever the sim writes a fluid into a voxel whose state has the fluid mode `displace` (today `torch` and `wall_torch`), the state becomes air in the same write. A ladder is `hold` and stays. Nothing drops. The light goes with the torch, by the relight any block change gets. A click still refuses to put a torch in a fluid.

**Files**
- Modify: `src/world/blocks/fluidRules.ts`, `src/sim/fluidSim.ts` (`nextOf`'s last line :799, `pulled` :810, `finiteStep`'s inner `put` :872), `test/harness/impactMap.ts` (`DATA_EDGES`)
- Test: `test/unit/fluidStep.test.ts`, `test/unit/simHandler.test.ts`

**Interfaces**
- Consumes: `FLUID_MODE`, `FLUID_MODE_DISPLACE`, `AIR`.
- Produces: `withFluid(value: number, fluid: number): number` in `fluidRules.ts`: `value`'s state with the fluid byte `fluid`; AIR in place of the state where it is `displace` and `fluid` is not 0.

- [ ] **Step 1: The failing tests**, `fluidStep.test.ts`:
  ```ts
  test('withFluid: a displaced state gives way to a fluid, any other keeps it', () => {
    const W = packFluid(FLUID_WATER, 3);
    expect(withFluid(TORCH << 8, W)).toBe((AIR << 8) | W);
    expect(withFluid(WALL_TORCH << 8, W)).toBe((AIR << 8) | W);
    expect(withFluid(TORCH << 8, 0)).toBe(TORCH << 8);
    expect(withFluid((LADDER << 8) | W, 0)).toBe(LADDER << 8);
    expect(withFluid(LADDER << 8, W)).toBe((LADDER << 8) | W);
    expect(withFluid(AIR << 8, W)).toBe((AIR << 8) | W);
  });
  ```
  `test.each([TORCH, WALL_TORCH])` over four small worlds, each with the torch in the way; after the rounds the torch's voxel is air with water: **a fall** (small water over it), **a share** (8 eighths beside it on level ground), **a drain move** (small water 3 blocks from an edge, the torch on its way: the `lakeRimWorld` pattern), **a permanent flow** (a source 2 blocks away on a plane). The same four with a `LADDER`: the ladder stands, waterlogged. In the three small-water worlds Σ eighths is what it was.
  **The writers:**
  ```ts
  test('every fluid the sim writes goes through withFluid (SP7e spec §6.5)', () => {
    const bad: string[] = [];
    // These three read values or apply an edit's own; every other file of src/sim writes only through the helper.
    const READERS = new Set(['edits.ts', 'permanence.ts', 'simAccess.ts']);
    for (const f of readdirSync('src/sim')) {
      if (READERS.has(f)) continue;
      readFileSync(`src/sim/${f}`, 'utf8').split('\n').forEach((line, i) => {
        const code = line.replace(/\/\/.*$/, '');
        if (/^\s*\*/.test(code) || !/<< 8\)\s*\|/.test(code)) return;
        if (/& 15\)/.test(code)) return; // a voxel's index, not a value
        bad.push(`${f}:${i + 1}`);
      });
    }
    expect(bad, 'a value put together by hand: use withFluid').toEqual([]);
  });
  ```
  `localFlow.ts:129` and `permanence.ts` build indices and match `& 15)`. Declare the reads: `'test/unit/fluidStep.test.ts': ['src/sim/']` in `DATA_EDGES`.
  `simHandler.test.ts`: a corridor in rock with a torch, laid by a handler that never resumes; small water let in at its end; after it reaches the torch: the voxel is air with water, `store.lightAt` there differs from what it was before, `freshLightMismatches(store, [colKey(...C)], report, 'washed torch')` (`test/harness/lightCheck.ts`) is 0, and the `ticked`'s `dirty` names the column.
- [ ] **Step 2: Run, see them fail.** `npx vitest run --project unit test/unit/fluidStep.test.ts`. FAIL: no `withFluid`; the torches stand in water; the list holds the three places of `fluidSim.ts`.
- [ ] **Step 3: Implement.** The helper, and the three places: `nextOf` ends `withFluid(v, b)` where it wrote `(state << 8) | b`; `pulled` the same; `put` writes `withFluid(w.value(px, py, pz), byte)`. Leave the tests `next !== v` as they are: they still say whether something changes. In `fluidSim.ts` read the import through a top-level alias, as the file does for its hot imports.
- [ ] **Step 4: Run and pass** both files, `npx vitest run --project arch test/arch/impactMap.test.ts`, and under H `npx vitest run --project unit --maxWorkers=4 fluidSim localFlow blockHistory`. Then in `blockHistory.test.ts`, Task 10's example 3: let the sim wash the torch in place of the value written by hand, with the same assertions, the redo's stream included. `node test/tools/laptopParts.ts L1`: `sim.tick` p95 ≤ 4 ms and ≤ 1.3 × the baseline, else STOP.
- [ ] **Step 5: Commit** the 5 paths of **Files** and `test/unit/blockHistory.test.ts`: `feat(sp7e): moving water takes torches out`. Then `node test/tools/select.ts --base <parent>` and its H and G lines.

**Push:** may go.

---

### Task 16: Read — part LA in Chrome; block A's push

**Files**
- Scratch only: the part's result under `.superpowers/sp7e/runs/`, with the tool's own copy of the page's JSON beside it. Nothing is committed unless a cause is fixed.

**Interfaces**
- Consumes: `node test/tools/laptopParts.ts LA` (Task 3), which runs `npm run measure:chrome -- --route bench --gpu iris --legs L7-L14` on a build of this commit. One page: leg L12 pastes a house, the largest dry and the largest lit block, and undoes and redoes them.
- Produces: the undo's and the pastes' figures for the spec's "as built" part.

- [ ] **Step 1: Ask for the laptop.** The run needs: AC, no external monitor, the internal screen as primary at 240 Hz, an unlocked session, nobody at the machine for about 20 minutes (the conditions' own 2 to 5 among them), load ≤ 1.0. The run of Step 2 checks all of it first and says which is missing; `--check LA` before it would only spend those minutes twice. If the clock check refuses, STOP and ask the user for the reset.
- [ ] **Step 2: Run** `node test/tools/laptopParts.ts LA`. The script writes `docs/superpowers/specs/assets/sp7f/bench-iris-chrome-legs-L0-L6+L7-L14.json`; the parts tool keeps its copy in `.superpowers/sp7e/runs/`, with the commit and the time in its name, and the result file names it. A second run leaves a second copy, so "both files" below are two copies there. Then put the assets folder back as git has it (`git status --short docs` empty). A leg run is never a gated cell.
- [ ] **Step 3: Read** in its paste figures the records with `op: 'undo'`: `replyMs`, `editMs`, `relightMs`, `dirtyColumns`, `visibleMs`; and the largest paste's `visibleMs`.

  | Figure | Before | Must be | If not |
  |---|---|---|---|
  | undo over 9 columns, the edit's time (`editMs`) | 179-204 ms | ≤ 108 (SP7d 102-108) | the cause below |
  | undo over 22 columns, the edit's time (`editMs`) | 274-292 ms | ≤ 196 (SP7d 186-196) | the cause below |
  | largest paste → visible | 426.6 ms | ≤ 2,000 (a gate) | **STOP** |
  | every other gated part of those legs | in band | in band | run once more alone; red twice: STOP, with both files |

  **A miss of the undo:** run `undoRunOf` with `UNDO_PROFILE` again (Task 4), compare with `undo-before.json`, and name the largest function that is not the relight. If it can be mended in one task, the controller adds that task after this one; else its figure and cause go into the spec's "as built" part. The bound is not moved either way.
- [ ] **Step 4: Tell the controller** the figures, before and after, in a table, and what they mean in one sentence each.
- [ ] **Step 5: The push.** With Tasks 1-15 on the branch: `npm run typecheck && npm test` under H, then the goldens (`G`): the 68 unchanged, `git diff --exit-code HEAD -- test/goldens.json` empty. The controller pushes. Read **two** full CI runs of that commit: all jobs green, 20 jobs, wall ≤ 6:00 each. Over 6:00 in one: read the longest jobs and tell the controller before block B's fixtures land. Read the job `caves-biomes-edit` too, against its 300 s (246 on record): Task 33 adds to it later. Its time must not have grown by the reads of `edit.metric.ts`.

**Push:** block A pushed and green in CI (two runs).

---

## Block B: thin water

### Task 17: Resting thin water dries

Water that a player let loose and that comes to rest at 1/8 or 2/8 of a block must dry up by itself. This task gives the engine the timers. Later tasks make the loop sleep (18), save the timers (19) and gate the result (20).

**Files**
- Modify: `src/sim/simLimits.ts` (after `GATHER_MAX_VOXELS`)
- Modify: `src/sim/fluidSim.ts`: `Stepper` (`:521`) and its class (`put` `:843`), `FluidSim` (`:1118`), `Engine` (`:1247`; `setDisc` `:1915`, `dropAllTicks` `:2077`, `tick` `:2192`, `endStep` `:2324`, `edited` `:1478` and Task 8's `editedBatch`), `FluidSimOptions` (`:2516`)
- Modify: `test/harness/simScenarios.ts`: `createScenarioSim` (`:503`), `StoreSimOptions` (`:814`), `storeSimRunOf` (`:849`); `test/harness/restState.ts:396`
- Modify: `test/unit/fluidSim.test.ts` (`simOf`, `:89`; `:290`, `:361`, `:975`), `test/unit/localFlow.test.ts:352` and `:703`, `test/unit/simWriter.test.ts:535`, `test/integration/caveSavedWorld.test.ts:667`
- Modify: `.github/scripts/unitShards.mjs` (`LIVENESS`), `test/unit/shards.test.ts` (the same list), `test/harness/fileCost.ts` (`unit`: `evaporation: 8`, an estimate)
- Test: create `test/unit/evaporation.test.ts`

**Interfaces**
- Consumes: `withFluid(value: number, fluid: number): number` (`src/world/blocks/fluidRules.ts`, Task 15: every fluid write of the sim goes through it; its test lists the writers, so add the new one there); `FluidSim.editedBatch(b: EditedVoxels, cols?): number` (Task 8).
- Produces:

```ts
// simLimits.ts
/** Drying (SP7e spec §7.1): the most eighths that dry, the ticks at rest before the first goes, and between two. */
export const EVAPORATE_MAX_EIGHTHS = 2;
export const EVAPORATE_REST_TICKS = 600;
export const EVAPORATE_STEP_TICKS = 200;
// fluidSim.ts
export interface Drying { readonly restTicks: number; readonly stepTicks: number }
/** Whether a voxel holding `v` over the generated value `generated` dries when it rests. */
export function dries(v: number, generated: number): boolean;
// FluidSimOptions: drying?: Drying | null   (absent: the constants; null: off, only tests set it)
// FluidSim:
readonly evaporated: number;   // eighths taken by drying, cumulative; a refused commit gives its share back
nextTimer(): number;           // the first running timer's tick, −1 for none
timerCount(): number;          // running, standing still and ended
// Stepper: evaporate(x, y, z, schedule): boolean   (takes one eighth)
// simScenarios.ts:
createScenarioSim(s: SimScenario, log?: TickLog, o?: { readonly drying?: Drying | null }): FluidSim  // default null
// StoreSimOptions: readonly drying?: Drying | null   (absent: the engine's default, on)
```

**The rule.** `dries(v, generated)` is true when `v >= 0`, `generated >= 0`, and the fluid byte f of `v` is water, has bit 7 (`FLUID_FINITE`), does not fall (bit 3 clear), has `volumeOf(f) <= EVAPORATE_MAX_EIGHTHS`, and `(f & 0x7F) !== (generated & 0x7F)`. So lava, permanent water and generated thin water nobody changed never dry.

- An evaluation that changes nothing, on a voxel with no tick pending, starts a timer of `restTicks` if `dries` holds and the voxel has none.
- A timer started at tick t with wait n **ends at** `5 * Math.ceil((t + n) / 5) + 5 * ((x + z) & 3)`.
- An ended timer schedules an ordinary tick (it shares the cap of 256) and **stays in the table as ended** until the write that takes the eighth is committed.
- That write is an ordinary sim write: it wakes the voxel and its 6 neighbours. After its commit, if the voxel still holds what drying wrote and `dries`, a timer of `stepTicks` starts.
- Any other committed write to the voxel, and any edit of it, cancels its timer.
- Timers are not ticks: `pendingCount()` and `nextDue()` never count them.

- [ ] **Step 1: the failing test**, `test/unit/evaporation.test.ts`:

```ts
import { describe, expect, test } from 'vitest';
import { createDrainMaps } from '../../src/sim/drainMap';
import { createFluidSim, dries, type FluidSim, type FluidSimOptions, type StepWorld } from '../../src/sim/fluidSim';
import { EVAPORATE_MAX_EIGHTHS, EVAPORATE_REST_TICKS, EVAPORATE_STEP_TICKS } from '../../src/sim/simLimits';
import { FLUID_LAVA, FLUID_WATER, packFluid, volumeOf } from '../../src/world/blocks/fluid';
import { AIR, STONE } from '../../src/world/blocks/index';
import { engineWorld } from '../harness/simScenarios';
import { createSimWorld, type SimWorld } from '../harness/simWorld';

const Y = 2;
const small = (n: number): number => (AIR << 8) | packFluid(FLUID_WATER, 8 - n, false, false, true);
/** Rock, x and z 0 … 15, y 0 … 7, with the cells of `cells` open at y 2 and y 3. */
function holes(cells: ReadonlyArray<readonly [number, number]>): SimWorld {
  const w = createSimWorld({ x0: 0, y0: 0, z0: 0, w: 16, h: 8, d: 16 }, () => STONE);
  for (const [x, z] of cells) for (const y of [Y, Y + 1]) w.setBlock(x, y, z, AIR);
  w.generate();
  return w;
}
function simOver(w: SimWorld, o: Partial<FluidSimOptions> = {}): FluidSim {
  return createFluidSim({
    world: engineWorld(w), classOf: w.classOf, lacked: () => NaN, decorated: () => true, drain: createDrainMaps(),
    openWater: (x, y, z) => w.openWater(x, y, z), ...o,
  });
}
const vol = (w: SimWorld, x: number, z: number): number => volumeOf(w.value(x, Y, z) & 0xFF);
/** Ticks until no tick and no timer is left, at most to tick `until`. */
function runDry(sim: FluidSim, until: number): void {
  while ((sim.pendingCount() > 0 || sim.nextTimer() !== -1) && sim.simTick < until) sim.tick();
}

describe('resting thin water dries (SP7e spec §7)', () => {
  test('the constants: 2 eighths, 600 ticks, 200 ticks', () => {
    expect([EVAPORATE_MAX_EIGHTHS, EVAPORATE_REST_TICKS, EVAPORATE_STEP_TICKS]).toEqual([2, 600, 200]);
  });

  test('one bucket over 3 walled cells rests at 3, 3, 2 and dries whole', () => {
    const w = holes([[5, 5], [6, 5], [7, 5]]);
    w.write(5, Y, 5, small(8));
    const sim = simOver(w);
    sim.schedule(5, Y, 5);
    while (sim.pendingCount() > 0) sim.tick();
    expect([5, 6, 7].map((x) => vol(w, x, 5)).sort()).toEqual([2, 3, 3]);
    expect([sim.timerCount(), sim.evaporated, sim.nextDue()]).toEqual([1, 0, -1]);
    const rest = sim.simTick;
    runDry(sim, rest + 8 * 620);
    expect([w.finiteEighths(), sim.evaporated, sim.timerCount(), sim.nextTimer()]).toEqual([0, 8, 0, -1]);
  });

  test.each([0, 1, 2, 3])('the ticks of a lone 2/8 film with (x + z) & 3 = %i', (s) => {
    const x = 4 + s;
    const w = holes([[x, 4]]);
    w.write(x, Y, 4, small(2));
    const sim = simOver(w);
    sim.schedule(x, Y, 4, 5);
    const seen: Array<[number, number]> = [];
    let last = 2;
    for (let t = 1; t <= 900; t++) {
      sim.tick();
      if (vol(w, x, 4) !== last) seen.push([t, (last = vol(w, x, 4))]);
    }
    // Evaluated at tick 5: 605 + 5s; then 200 more and the spread again.
    expect(seen).toEqual([[605 + 5 * s, 1], [805 + 10 * s, 0]]);
  });

  test('an evaluation that changes nothing keeps the timer; a write cancels it', () => {
    const w = holes([[4, 4]]);
    w.write(4, Y, 4, small(1));
    const sim = simOver(w);
    sim.schedule(4, Y, 4, 5);
    for (let t = 0; t < 300; t++) sim.tick();
    expect(sim.nextTimer()).toBe(605);
    sim.schedule(4, Y, 4, 5);
    for (let t = 0; t < 10; t++) sim.tick();
    expect(sim.nextTimer(), 'evaluated again at 305').toBe(605);
    const before = w.value(4, Y, 4);
    w.write(4, Y, 4, small(2));
    sim.edited(4, Y, 4, before);
    expect(sim.timerCount(), 'the edit cancels').toBe(0);
    for (let t = 0; t < 10; t++) sim.tick();
    expect(sim.nextTimer(), 'evaluated at 315').toBe(915);
  });

  test('what never dries: lava, permanent water, generated thin water, 3/8, falling water', () => {
    const dry = AIR << 8;
    const byte = (type: number, level: number, falling: boolean, finite: boolean): number => (AIR << 8) | packFluid(type, level, falling, false, finite);
    expect(dries(small(1), dry)).toBe(true);
    expect(dries(small(2), dry)).toBe(true);
    expect(dries(small(3), dry)).toBe(false);
    expect(dries(byte(FLUID_LAVA, 7, false, false), dry)).toBe(false);
    expect(dries(byte(FLUID_WATER, 7, false, false), dry), 'permanent: no bit 7').toBe(false);
    expect(dries(small(1), byte(FLUID_WATER, 7, false, false)), 'the generated byte, bit 7 aside').toBe(false);
    expect(dries(byte(FLUID_WATER, 7, true, true), dry), 'falling').toBe(false);
    expect([dries(-1, dry), dries(small(1), -1)]).toEqual([false, false]);
  });

  test('`drying: null` starts no timer; `dropAllTicks` drops them', () => {
    for (const drying of [null, undefined]) {
      const w = holes([[4, 4]]);
      w.write(4, Y, 4, small(1));
      const sim = simOver(w, drying === null ? { drying } : {});
      sim.schedule(4, Y, 4, 5);
      for (let t = 0; t < 10; t++) sim.tick();
      expect(sim.timerCount()).toBe(drying === null ? 0 : 1);
      sim.dropAllTicks();
      expect([sim.timerCount(), sim.nextTimer()]).toEqual([0, -1]);
    }
  });

  test('a refused commit gives `evaporated` back and does not start the 600 again', () => {
    const w = holes([[4, 4]]);
    w.write(4, Y, 4, small(1));
    let refuse = false;
    const staged = new Map<string, readonly [number, number, number, number]>();
    const base = engineWorld(w);
    const world: StepWorld = {
      ...base,
      value: (x, y, z) => staged.get(`${x},${y},${z}`)?.[3] ?? base.value(x, y, z),
      write: (x, y, z, v) => { staged.set(`${x},${y},${z}`, [x, y, z, v]); },
      endTick: () => {
        const all = [...staged.values()];
        staged.clear();
        if (refuse && all.length > 0) { refuse = false; return false; }
        for (const [x, y, z, v] of all) base.write(x, y, z, v);
        return true;
      },
    };
    const sim = simOver(w, { world });
    sim.schedule(4, Y, 4, 5);
    for (let t = 0; t < 604; t++) sim.tick();
    refuse = true;
    sim.tick();
    expect([vol(w, 4, 4), sim.evaporated, sim.timerCount()], 'tick 605 refused').toEqual([1, 0, 1]);
    sim.tick();
    expect([vol(w, 4, 4), sim.evaporated, sim.timerCount()], 'taken at 606').toEqual([0, 1, 0]);
  });

  test('a timer outside the disc stands still and goes on when its column is back', () => {
    const w = holes([[4, 4]]);
    w.write(4, Y, 4, small(1));
    const sim = simOver(w);
    sim.setDisc(0, 0, 4);
    sim.schedule(4, Y, 4, 5);
    for (let t = 0; t < 105; t++) sim.tick();
    sim.setDisc(40, 0, 4);
    expect([sim.timerCount(), sim.nextTimer()]).toEqual([1, -1]);
    for (let t = 0; t < 1000; t++) sim.tick();
    expect(vol(w, 4, 4)).toBe(1);
    sim.setDisc(0, 0, 4);
    expect(sim.nextTimer(), '500 ticks were left').toBe(1105 + 500);
  });
});
```

- [ ] **Step 2: run it.** `npx vitest run --project unit test/unit/evaporation.test.ts`. FAIL: `EVAPORATE_MAX_EIGHTHS` and `dries` are not exported.
- [ ] **Step 3: the constants, `Drying`, `dries`, the option.** As in Interfaces.
- [ ] **Step 4: the table.** A class `DryTimers` in `fluidSim.ts`, not exported **(plan: its layout is free; these are its meanings)**: timers in columns inside the disc hold the tick they end at, or "ended"; timers in columns outside it hold the ticks left, 0 for ended. The running ones are also grouped by end tick, so that `nextTimer()` and "what ends by tick t" never walk the whole table (the ends of a large film fall on few ticks).
- [ ] **Step 5: the engine.**
  1. In `tick`, after `resumeInside()` and before `prepareClasses(this.tickN + 1)`: each running timer whose end is `<= tickN + 1` becomes ended and its voxel gets `this.schedule(x, y, z, 1)`, in ascending order of `colKey · INDEX_SPAN + index`. A held tick ends none twice.
  2. In the pop loop, after the branches `if (moved) continue; if (woken && …) …; else if (waits) …`, a last `else`, run only when the voxel is not pending (`this.pos.get(key) < 0`; a voxel written in this step always is, because `put` schedules it) and drying is on: with an ended timer and `dries(value, generated)`, `this.stepper.evaporate(x, y, z, this.scheduleNext)`, then `this.wrote = false`, count one eighth, remember the key with the value written; with an ended timer and not `dries`, drop the timer; with none and `dries`, start one of `restTicks`.
  3. `Stepper.evaporate` writes through `put`, with `withFluid`: n eighths become n − 1, not falling, bit 7 set, bit 6 clear; from 1 eighth the byte is `NO_FLUID`.
  4. At a step's commit (`endStep`, accepted), first cancel the timer of every voxel the step wrote (`beforeKeys`, `beforeN`), then start one of `stepTicks` from `tickN` on each remembered voxel that still holds the remembered value and `dries`.
  5. At a refused commit: `evaporated` loses the step's count, as `absorbed` does with `absorbedAt` and `absorbedRefused`; the timers stay ended; `retryWrites` evaluates the voxels again.
  6. `edited` and `editedBatch` cancel the timer of every voxel they are given.
  7. `setDisc`: a running timer whose column leaves the disc keeps `end − tickN` ticks; one whose column enters it ends at the first multiple of 5 at or after `tickN + left` (the spread is not added again). Ended ones stay ended: their ordinary tick parks and comes back by itself. Both columns are marked for `markDirty`.
  8. `dropAllTicks` clears the table. `pendingCount`, `nextDue`, `columnsWithTicks` and `ticksOf` do not change in this task.
- [ ] **Step 6: run.** The same command. PASS, 11 tests.
- [ ] **Step 7: the old tests and the harness.** `simOf` in `fluidSim.test.ts` gets `drying: null` before `...o`, and so do that file's three direct `createFluidSim` calls (`:290`, `popSim` `:361`, `:975`; `popSim`'s world counts every read, and drying reads the voxel once more); so do the two sims of `localFlow.test.ts` and the one of `simWriter.test.ts`. `createScenarioSim` defaults to `null`, so the volume checks of the scenarios (`eighths + absorbed`) do not change. `storeSimRunOf` passes `o.drying` on when it is present; `restState.ts` passes `drying: null` (its gate reads water at rest without drying). F2, F3, DT1 and the bench pass nothing: they run as shipped. `caveSavedWorld.test.ts:667`: the volume checked is `eighths + absorbed + evaporated`. A test of the sim handler that a drying film turns red gets `evaporated` added to its volume, never an option.
- [ ] **Step 8: verify.** H `npx vitest run --project unit test/unit/evaporation.test.ts test/unit/fluidSim.test.ts test/unit/localFlow.test.ts test/unit/simWriter.test.ts test/unit/simHandler.test.ts test/unit/simHarness.test.ts test/unit/shards.test.ts --maxWorkers=4`, then H `npx vitest run --project integration test/integration/caveSavedWorld.test.ts`. PASS.
  Then the two figures of the sim's speed and size, since drying changes what the engine does in a tick: H `npx vitest run --project metrics-quick test/metrics/fluidSimF2.metric.ts --maxWorkers=4`: its four gates pass; and `node test/tools/laptopParts.ts L1`: `sim.tick` p95 at or under 4 ms and at most 1.3 × 1.393 = 1.811 ms. Over either bound: STOP. (Timers are not in the saved record before Task 19, so `diffBytesPerVoxel` does not show them yet.)
- [ ] **Step 9: commit** the paths above: `feat(sp7e): water that rests at 1/8 or 2/8 dries`. Then `node test/tools/select.ts --base HEAD~1` and run every `H` and `G` line it prints.

**Push:** with 18 and 19, in one push, after Task 19's reading of F2. Pushed alone, a film would dry but its wait would be lost at every reload.

---

### Task 18: The loop sleeps until the next timer

The loop (`createSimLoop`) stops when nothing is due. A lone film has no tick, only a timer (Task 17), so it would never dry. The loop must sleep until that timer and then move the clock forward without running the empty ticks.

**Files**
- Modify: `src/sim/fluidSim.ts`: `FluidSim` (`:1118`), `Engine` (`nextDue`, `lateN`, `dueIn`), `Loop` (`:2590`), the docs of `SimLoop` and `createSimLoop`
- Modify: `src/workers/simHandler.ts`: the `'edits'` case (`:1007`), `onView` (`:793`), `runFlush` (`:810`)
- Test: `test/unit/evaporation.test.ts`, `test/unit/simHandler.test.ts`

**Interfaces**
- Consumes: `FluidSim.nextTimer(): number`, `timerCount()`, `evaporated` (Task 17); `createFakeClock(start = 0)` (`test/harness/fakeClock.ts`: `now`, `set`, `clear`, `advance(ms)`, `pending`).
- Produces: `FluidSim.skipTo(tick: number): void`. It sets `simTick` to `tick` and runs nothing. `tick === simTick` does nothing. It throws `RangeError` with a step open, after a tick threw, when `tick < simTick`, and when an ordinary tick or a running timer is due **at or before** `tick` **(plan: due exactly at `tick` would run one tick late)**. Parked entries do not stop it.
- `SimLoop`'s interface does not change.

- [ ] **Step 1: the failing tests**, in `evaporation.test.ts` (it has `holes`, `simOver`, `small`, `vol` and `Y` from Task 17; import `createSimLoop` from `fluidSim` and `createFakeClock` from `../harness/fakeClock`):

```ts
describe('the loop sleeps until the next timer (SP7e spec §7.3)', () => {
  /** One film of 1/8 at (4, 2, 4), evaluated at tick 5: it dries at tick 605. */
  const film = () => {
    const w = holes([[4, 4], [9, 4]]);
    w.write(4, Y, 4, small(1));
    const log: Array<[number, number]> = [];
    const sim = simOver(w, { log: (tick, x) => { log.push([tick, x]); } });
    sim.schedule(4, Y, 4, 5);
    return { w, sim, log };
  };

  test('`skipTo` moves the clock and refuses to pass work', () => {
    const { sim } = film();
    expect(() => sim.skipTo(5), 'due at 5').toThrow(RangeError);
    sim.skipTo(4);
    expect(sim.simTick).toBe(4);
    for (let t = 0; t < 6; t++) sim.tick();
    expect(sim.nextDue()).toBe(-1);
    expect(() => sim.skipTo(605), 'the timer ends at 605').toThrow(RangeError);
    expect(() => sim.skipTo(9), 'back').toThrow(RangeError);
    sim.skipTo(604);
    sim.tick();
    expect([sim.simTick, sim.evaporated]).toEqual([605, 1]);
  });

  test('a lone film dries on time with no tick run while it waits', () => {
    const { w, sim } = film();
    const clock = createFakeClock();
    const ran: number[] = [];
    const loop = createSimLoop({ sim, clock, onTick: () => { ran.push(sim.simTick); }, reserve: () => true });
    loop.wake();
    clock.advance(604 * 50);
    expect(vol(w, 4, 4)).toBe(1);
    expect(ran.every((t) => t <= 10), `ran ${ran.join(' ')}`).toBe(true);
    expect(clock.pending, 'asleep, one timer').toBe(1);
    clock.advance(50);
    expect([sim.simTick, vol(w, 4, 4)]).toEqual([605, 0]);
    clock.advance(10 * 50);
    expect(clock.pending, 'nothing left: stopped').toBe(0);
  });

  test('an edit in the middle of the sleep runs on time', () => {
    const { w, sim, log } = film();
    const clock = createFakeClock();
    const loop = createSimLoop({ sim, clock, onTick: () => {}, reserve: () => true });
    loop.wake();
    clock.advance(302 * 50 + 10);
    loop.wake();
    expect(sim.simTick, 'the whole ticks that passed').toBe(302);
    const before = w.value(9, Y + 1, 4);
    w.write(9, Y + 1, 4, small(8));
    sim.edited(9, Y + 1, 4, before);
    loop.wake();
    clock.advance(3 * 50);
    expect(log.filter(([, x]) => x === 9)[0]).toEqual([305, 9]);
    clock.advance(300 * 50);
    expect(vol(w, 4, 4), 'the film still dried').toBe(0);
  });
});

describe('32,768 films and a wake 10 minutes late (Review Focus 4)', () => {
  const N = 32_768;
  const wide = () => {
    const w = createSimWorld({ x0: 0, y0: 0, z0: 0, w: 192, h: 4, d: 192 }, (y) => (y === 0 ? STONE : AIR));
    w.generate();
    for (let i = 0; i < N; i++) w.write(i % 192, 1, Math.floor(i / 192), small(1));
    const log: Array<[number, number, number]> = [];
    const sim = simOver(w, { log: (tick, x, y) => { log.push([tick, x, y]); } });
    for (let i = 0; i < N; i++) sim.schedule(i % 192, 1, Math.floor(i / 192));
    const clock = createFakeClock();
    let most = 0;
    const loop = createSimLoop({ sim, clock, onTick: (r) => { most = Math.max(most, r.updates); }, reserve: () => true });
    loop.wake();
    // To rest: every film evaluated, its timer running.
    clock.advance(200 * 50);
    expect([sim.pendingCount(), sim.timerCount()]).toEqual([0, N]);
    return { w, sim, clock, loop, log, most: () => most };
  };
  /** The clock stands still for the loop: its timer comes `ms` late. */
  const late = (clock: ReturnType<typeof createFakeClock>, ms: number): void => { clock.set(() => clock.advance(ms), 0); clock.advance(0); };

  test('at most 256 evaluations a tick, and the same end as the run on time', () => {
    const a = wide();
    a.clock.advance(3000 * 50);
    const b = wide();
    late(b.clock, 600_000);
    b.clock.advance(3000 * 50);
    for (const r of [a, b]) {
      expect(r.most()).toBeLessThanOrEqual(256);
      expect([r.w.finiteEighths(), r.sim.evaporated, r.sim.timerCount(), r.sim.pendingCount(), r.clock.pending]).toEqual([0, N, 0, 0, 0]);
    }
  }, 120_000);

  test('an edit made at the return does not run before its step', () => {
    const r = wide();
    late(r.clock, 600_000);
    const first = r.sim.nextTimer();
    r.loop.wake();
    expect(r.sim.simTick, 'stopped before the first timer').toBe(first - 1);
    const before = r.w.value(0, 2, 0);
    r.w.write(0, 2, 0, small(8));
    r.sim.edited(0, 2, 0, before);
    r.loop.wake();
    r.clock.advance(49);
    expect(r.log.some(([, x, y]) => x === 0 && y === 2)).toBe(false);
    r.clock.advance(51);
    expect(r.log.find(([, x, y]) => x === 0 && y === 2)![0]).toBe(first);
  }, 120_000);
});
```

  In `simHandler.test.ts`, beside the loop's tests, with that file's engine rig: a take or pour that leaves one film; after its rest the clock advances 100 ticks; an `edits` message then schedules from the tick the clock shows (its new ticks are due within 5 ticks of ⌊elapsed / 50⌋), not from the tick the film came to rest at.
- [ ] **Step 2: run it.** `npx vitest run --project unit test/unit/evaporation.test.ts`. FAIL: `sim.skipTo is not a function`, and the film is still there at tick 605.
- [ ] **Step 3: `skipTo`.** After the checks (read the heap's top `due[0]`, not `nextDue()`): delete `dueIn`'s entries for steps up to ⌊tick / 5⌋, and if a multiple of 5 is passed, `lateN += lateNext; lateNext = 0`, as `tick` does; then `tickN = tick`.
- [ ] **Step 4: the loop.** `next` stays the clock time at which tick `simTick + 1` is due. A field `asleep` says that the armed timer waits for a drying timer.

```ts
/** With only timers left: moves the clock up to `most` ticks, never onto the first timer's; the ticks skipped. */
private skip(most: number): number {
  const { sim } = this.o;
  const timer = sim.nextTimer();
  if (sim.nextDue() !== -1 || timer === -1) return 0;
  const n = Math.min(most, timer - 1 - sim.simTick);
  if (n <= 0) return 0;
  sim.skipTo(sim.simTick + n);
  this.next += n * PERIOD_MS;
  return n;
}
```

  - `run()`: `asleep = false`; `left = behind`. While `left > 0` and fewer than `CATCHUP` ticks ran in this wake: `left -= skip(left)`; if `left` is 0, stop; run one tick exactly as today; `left--`, `next += PERIOD_MS`. After the loop, `next += left · PERIOD_MS` (the rest is dropped, as today). Without timers this is today's behaviour, and the existing loop tests do not change.
  - The end of `run()`: `nextDue() !== -1`: arm as today. Else, with a timer: arm for `next + (nextTimer() − simTick − 1) · PERIOD_MS − now` (at least 0) and set `asleep`. Else stop.
  - `wake()`: return when running or failed, or when armed and not asleep. When asleep: if `now >= next`, `skip(1 + ⌊(now − next) / PERIOD_MS⌋)`; clear the clock's timer. Then: `nextDue() !== -1`: if `next <= now`, `next = now + PERIOD_MS`; arm for `next`. Only timers: arm as at the end of `run()`. Nothing: disarmed. When not armed: with a tick due as today; with only timers left `next = now + PERIOD_MS` and sleep.
  - `stop()` also clears `asleep`.
- [ ] **Step 5: the handler.** An edit schedules from `simTick`, which stands still during the sleep. So call `wake()` after `closeOpenStep()` and before `applyEdits` in the `'edits'` case, before `setDisc` in `onView`, and after `closeOpenStep()` in `runFlush`. The calls after the edit and after the `view` stay.
- [ ] **Step 6: run.** `evaporation.test.ts`: PASS. Then H `npx vitest run --project unit test/unit/evaporation.test.ts test/unit/fluidSim.test.ts test/unit/simHandler.test.ts --maxWorkers=4`: PASS. A handler test that expected no armed clock timer after thin water rested now finds one: assert `nextDue() === -1` there instead.
- [ ] **Step 7: commit** the four paths: `feat(sp7e): the sim's loop sleeps until the next drying timer`. Then select and run its lines.

**Push:** with 17 and 19.

---

### Task 19: Timers are saved

A column's saved record ends with its pending ticks, each 6 bytes: `u32 packedPos`, `u16 dueOffset`. The drying timers of Task 17 go into the same list, marked by bit 17 of `packedPos`, which no tick uses (a voxel's index in its column is 0 … 98,303).

**Files**
- Modify: `src/persist/diffCodec.ts` (constants after `FluidTick` `:18`; the module comment's trailer line)
- Modify: `src/sim/fluidSim.ts`: `ticksOf` `:1991`, `trailerOver` `:2022`, `columnsWithTicks` `:2027`, `pendingColumns` `:2033` (removed), `loadTicks` `:2037`, `dropAllTicks` `:2077`
- Modify: `src/workers/simHandler.ts`: the module comment (`:140`), `TickSource` (`:288`), `runFlush` (`:838-841`)
- Modify: `test/harness/simScenarios.ts`: `pendingVoxels` `:687`, `FloodFigures` and `runFlood` (`:1475-1560`), `dt1SaveAndRead` `:1695`, `runDt1SimReloaded` `:1781-1784`; `test/metrics/fluidSimF2.metric.ts` (the comment on `diffBytesPerVoxel`: read at the first rest, the running timers' records in it; one test run only with `READ_F2_DRY=1`)
- Test: `test/unit/evaporation.test.ts`, `test/unit/diffCodec.test.ts` (after `:516`), `test/unit/simHandler.test.ts`, `test/unit/fluidSim.test.ts` (the trailer's tests, `:1250`)

**Interfaces**
- Consumes: Task 17's table; `encodeColumnSections(sections, genKey, ticks)` and `decodeColumnDiff(bytes, stateCount)`, unchanged: both already take any u32 in ascending order.
- Produces:

```ts
// diffCodec.ts
/** A trailer record's `packedPos` (SP7e spec §7.4, §9.7): the voxel's index in its column, and the timer mark. */
export const TICK_INDEX_MASK = 0x1FFFF;
export const TICK_TIMER = 0x20000;
// FluidSim, in place of pendingColumns():
timedColumns(): Float64Array;   // the columns with a pending tick or a running timer, ascending
```

  - `ticksOf(cx, cz)` returns ticks and timers sorted by the whole `packedPos`. A timer's record is `{ packedPos: index | TICK_TIMER, dueOffset }`: running, its end less the last multiple of 5 at or before `simTick`, as a tick's; ended, 0; standing still outside the disc, its ticks left.
  - Past 65,535 records the ticks are kept and timers left out. `trailerOver` counts ticks only.
  - `columnsWithTicks()` and the columns `dropAllTicks()` returns include columns with timers only.
  - `loadTicks` reads a timer into the table and **creates none by itself**. A film saved before SP7e has no timer until an evaluation reaches it.

- [ ] **Step 1: the failing tests.** In `evaporation.test.ts` (import `colKey`, `colKeyCx`, `colKeyCz` and `MIN_Y` as `fluidSim.test.ts` does, and the codec's names from `src/persist/diffCodec`):

```ts
describe('timers are saved (SP7e spec §7.4)', () => {
  /** A save through bytes and a new engine over the same world, as the page's load: ticks first, then the disc. */
  const reload = (w: SimWorld, sim: FluidSim): FluidSim => {
    sim.closeStep();
    const cols = Array.from(sim.columnsWithTicks(), (key) => [
      colKeyCx(key), colKeyCz(key), decodeColumnDiff(encodeColumnSections(null, [0, 0], sim.ticksOf(colKeyCx(key), colKeyCz(key))), 1).ticks,
    ] as const);
    const next = simOver(w);
    for (const [cx, cz, ticks] of cols) next.loadTicks(cx, cz, ticks);
    next.setDisc(0, 0, 4);
    return next;
  };

  test('a save and a reload half-way through a film equals no reload', () => {
    const dryAt = (save: number): number => {
      const w = holes([[4, 4]]);
      w.write(4, Y, 4, small(2));
      let sim = simOver(w);
      let base = 0;
      sim.schedule(4, Y, 4, 5);
      while (base + sim.simTick < 1000) {
        if (base === 0 && sim.simTick === save) {
          sim = reload(w, sim);
          base = save - (save % 5);
          for (let k = 0; k < save % 5; k++) sim.tick();
        }
        sim.tick();
        if (vol(w, 4, 4) === 0) return base + sim.simTick;
      }
      return -1;
    };
    expect([dryAt(-1), dryAt(303), dryAt(700)]).toEqual([805, 805, 805]);
  });

  test('the record: bit 17, the offset from the last grid tick, after the ticks', () => {
    const w = holes([[4, 4], [9, 9]]);
    w.write(4, Y, 4, small(1));
    const sim = simOver(w);
    sim.schedule(4, Y, 4, 5);
    for (let t = 0; t < 303; t++) sim.tick();
    sim.schedule(9, Y, 9, 4);
    const at = (x: number, z: number): number => ((Y - MIN_Y) << 8) | (z << 4) | x;
    expect(sim.ticksOf(0, 0)).toEqual([{ packedPos: at(9, 9), dueOffset: 7 }, { packedPos: at(4, 4) | TICK_TIMER, dueOffset: 305 }]);
    expect([...sim.timedColumns()]).toEqual([colKey(0, 0)]);
  });

  test('a film saved without a timer has none after the load', () => {
    const w = holes([[4, 4]]);
    w.write(4, Y, 4, small(1));
    const sim = simOver(w);
    sim.loadTicks(0, 0, []);
    sim.setDisc(0, 0, 4);
    for (let t = 0; t < 700; t++) sim.tick();
    expect([sim.timerCount(), sim.evaporated]).toEqual([0, 0]);
  });
});
```

  And, with the refusing world of Task 17's test: refuse the commit of tick 605, save, reload: `ticksOf` holds the timer with offset 0 beside the voxel's tick, and the film is dry within 5 ticks of the reload, with no wait of 600. In `diffCodec.test.ts`: `TICK_INDEX_MASK === 0x1FFFF`, `TICK_TIMER === 0x20000`, and a trailer `[{ packedPos: 5, dueOffset: 3 }, { packedPos: 5 | TICK_TIMER, dueOffset: 600 }]` round-trips. In `fluidSim.test.ts`: a column with 65,535 ticks and one timer gives 65,535 records, none with `TICK_TIMER`, and `trailerOver` 0. In `simHandler.test.ts`: two flushes 40 ticks apart with only a film waiting write the column twice, the second with an offset 40 lower.
- [ ] **Step 2: run it.** `npx vitest run --project unit test/unit/evaporation.test.ts`. FAIL: `TICK_TIMER` is not exported.
- [ ] **Step 3: the engine.** As in Interfaces. In `loadTicks`, a record with `TICK_TIMER` whose masked index is below 98,304: with its column inside the disc, or before the first `setDisc`, it runs and ends at the first multiple of 5 at or after `grid + dueOffset`; outside, it stands still with `dueOffset` ticks left; offset 0 is ended either way. Its ordinary tick is a record of its own. A voxel that has a timer already keeps it. A load marks no column dirty. `setDisc` (Task 17) then sorts the ones loaded before it.
- [ ] **Step 4: the handler.** `runFlush` marks `ticks.timedColumns()` when `simTick` changed since the last flush. Without this a file keeps the wait of its last save. The comment there and at `:140` says "ticks and timers". `TickSource`'s methods do not change.
- [ ] **Step 5: the harness.** `pendingVoxels` and `runDt1SimReloaded` skip records with `TICK_TIMER`; both DT1 calls of `pendingColumns` become `timedColumns`. 

  **`runFlood`: the moment that the gate reads does not move.** It is the flood's **first rest**, the first tick after which nothing is pending, as today and as S §7.3 defines rest: running timers do not count as movement. The loop stays `while (sim.pendingCount() > 0 && ticks < limit)`. `atRest` becomes `sim.pendingCount() === 0 && sim.parkedCount() === 0` (its second half read `columnsWithTicks().length === 0`, which now names columns with timers too). `diffBytes` still encodes each column whole, **with the timers' records in its trailer**: nothing is left out. The flood, the tick limit and the bound of 5.25 stay.
  Recorded beside it: `timersAtRest` (running timers at that moment) and `timersPeak` (the most `timerCount()` at the trailer samples). And, with a new option beside `tickLimit`, `runFlood(run, { toDry: true })`: every figure above is taken at the first rest, then the run goes on until `nextTimer() === -1` too, inside the same limit, and records `diffBytesPerVoxelDry` and `ticksToDry`. The gated run never passes the option, so CI's quick time and the figures over busy ticks stay what they were. `fluidSimF2.metric.ts` gets one plain `test.runIf(process.env.READ_F2_DRY === '1')('F2 recorded: the same flood when its last film has dried', …)` that runs the tier's flood once with it and writes `test/metrics/.out/F2.dry.recorded.json`.
- [ ] **Step 6: verify.** H `npx vitest run --project unit test/unit/evaporation.test.ts test/unit/diffCodec.test.ts test/unit/fluidSim.test.ts test/unit/simHandler.test.ts test/unit/localFlow.test.ts --maxWorkers=4`: PASS. `grep -rn "pendingColumns" src test --include=*.ts` prints nothing. Then H `npx vitest run --project metrics-quick test/metrics/dt1Sim.metric.ts --maxWorkers=4`: `DT1` 0.
- [ ] **Step 7: commit** the paths above: `feat(sp7e): drying timers are saved with the ticks`. Then select.
- [ ] **Step 8: read F2, before any push.** H `npx vitest run --project metrics-quick test/metrics/fluidSimF2.metric.ts --maxWorkers=4`, then H `env READ_F2_DRY=1` the same command with `-t "last film has dried"`. The figure: `diffBytesPerVoxel` at the first rest, today 4.379. A timer costs 6 bytes, so the gate of 5.25 is passed once more than (5.25 − 4.379) / 6 = 14.5 % of the changed voxels wait to dry: a real possibility, so say the share too.

  | Read | Then |
  |---|---|
  | at most 5.25, the other gates green | push 17-19; tell the controller both figures (first rest, dry) and the share |
  | over 5.25, or a flood not at rest at its tick limit | **STOP, to the user before anything of 17-19 is pushed**, with both figures, the share and the choices: (a) read the gate when the last film has dried, the moment at which nothing more will be saved; (b) another bound for the first rest; (c) a shorter record for timers. No bound and no moment changes without their word. Tasks 20-26 may go on meanwhile, unpushed |

**Push:** 17-19 in one push, once Step 8 is green. Read quick `terrain-surface-default`'s time in the run: F2's flood runs there with drying on for the first time.

---

### Task 20: `F1.dryRest`, and the metric file for the new cases

A gate that says: drying ends, and leaves no thin water that could still dry. And the file `lavaSim.metric.ts`, where later tasks put lava's cases.

**Files**
- Create: `test/harness/dryScenarios.ts`, `test/metrics/lavaSim.metric.ts`
- Modify: `test/thresholds.ts` (`F1`, `:323-327`, and the comment above), `test/thresholds.lock.json` (by its script only)
- Modify: `.github/scripts/metricShards.mjs:99`, `test/unit/shards.test.ts:156` and `:245`, `test/harness/fileCost.ts`
- Modify: `docs/superpowers/specs/2026-12-24-sp7e-lava-and-tools-design.md` (one line in its last section, `## Threshold log`, which Task 1 opened)
- Test: `test/unit/simHarness.test.ts`

**Interfaces**
- Consumes: `createScenarioSim(s, log?, { drying })`, `dries(v, generated)`, `FluidSim.nextTimer`, `timerCount`, `evaporated` (Task 17), `skipTo` (Task 18); `applyScenarioEdit(world, sim, e)`, `finiteEighths(world, box)`, `lakeRimWide()`, `SCENARIO_REST_MAX` (20,000), `SimScenario` (`simScenarios.ts`; export the first if it is not).
- Produces:

```ts
// dryScenarios.ts
export interface DryBasin { readonly make: () => SimScenario; readonly startEighths: number; readonly left: 'none' | 'all' }
export const DRY_BASINS: readonly DryBasin[];
export interface DryRun {
  readonly restTicks: number;    // ticks until nothing was pending for the first time
  readonly ticks: number;        // simTick at the end
  readonly limit: number;        // restTicks + 620 · startEighths
  readonly done: boolean;        // nothing pending and no timer left at the end; false when `limit` stopped it
  readonly left: number;         // eighths left in the box
  readonly evaporated: number;
  readonly thin: number;         // voxels of the box that `dries` holds for, at the end
}
export function runDry(s: SimScenario, startEighths: number): DryRun;
```

  `DRY_BASINS`, in this order. A bucket is one click edit `{ op: 'set', value: (AIR << 8) | 144, expect: AIR << 8, looseFluid: true }` (8 eighths) on the basin's floor layer; n buckets go to its first n cells, x first, then z, all in one step.

| Name | World | Buckets | `startEighths` | `left` |
|---|---|---|---|---|
| `row3` | 3 cells in a row, walled | 1 | 8 | none |
| `pool3x3of3` | 3 × 3, walled | 3 | 24 | none |
| `pool3x3of4` | 3 × 3, walled | 4 | 32 | none |
| `pool3x3of5` | 3 × 3, walled | 5 | 40 | all |
| `pool5x5of8` | 5 × 5, walled | 8 | 64 | none |
| `pool5x5of12` | 5 × 5, walled | 12 | 96 | none |
| `pool5x5of15` | 5 × 5, walled | 15 | 120 | all |
| `open1`, `open4`, `open16` | flat stone, x and z −16 … 15; the buckets in a square of side 1, 2, 4 at (0, 1, 0) | 1, 4, 16 | 8, 32, 128 | none |
| `hole1`, `hole2` | 1 cell, 2 cells in a row, walled | 1 | 8 | all |

  The spec's table (§7.2, as Task 71 corrected it), and its holes of 1 and 2 cells as two entries **(plan)**. A walled basin is rock with its cells open at y 1 … 4 (so three layers of air stand over the floor layer y 1), in a box of x and z −16 … 15, y −4 … 19, generated before the edits.

- [ ] **Step 1: the failing test**, in `simHarness.test.ts`:

```ts
test('the drying basins (SP7e spec §7.2): what is left, and nothing thin stays', () => {
  expect(DRY_BASINS.map((b) => [b.make().name, b.startEighths, b.left])).toEqual([
    ['row3', 8, 'none'], ['pool3x3of3', 24, 'none'], ['pool3x3of4', 32, 'none'], ['pool3x3of5', 40, 'all'],
    ['pool5x5of8', 64, 'none'], ['pool5x5of12', 96, 'none'], ['pool5x5of15', 120, 'all'],
    ['open1', 8, 'none'], ['open4', 32, 'none'], ['open16', 128, 'none'], ['hole1', 8, 'all'], ['hole2', 8, 'all'],
  ]);
  for (const b of DRY_BASINS.filter((x) => x.startEighths <= 40)) {
    const s = b.make();
    const r = runDry(s, b.startEighths);
    expect(r.done, `${s.name}: in time`).toBe(true);
    expect([r.left, r.evaporated, r.thin], s.name).toEqual(b.left === 'all' ? [b.startEighths, 0, 0] : [0, b.startEighths, 0]);
  }
});
```

- [ ] **Step 2: run it.** `npx vitest run --project unit test/unit/simHarness.test.ts`. FAIL: `../harness/dryScenarios` does not exist.
- [ ] **Step 3: `dryScenarios.ts`.** `runDry` makes the engine with `drying: { restTicks: EVAPORATE_REST_TICKS, stepTicks: EVAPORATE_STEP_TICKS }`, applies the scenario's edit steps (one step here; `lakeRimWide` has one too), ticks to the first rest, then: while a tick is pending or `nextTimer() !== -1`, and `simTick < limit`: with nothing pending `skipTo(nextTimer() - 1)`, then `tick()`.
- [ ] **Step 4: run it.** PASS. The spec had worked its table out by hand, not with the engine (Task 71 made it the engine's). If a basin leaves something else, do not change the table or the rule: report the final cells to the controller. That is a STOP.
- [ ] **Step 5: the metric.** `lavaSim.metric.ts` (module comment: SP7e's F1 and F3 cases; quick and full only, in `persist-render`):

```ts
const tier = currentTier();
if (tier === 'fast') test.skip('SP7e\'s sim cases run on quick and full', () => {});
else {
  metricTest('F1', ['dryRest'], () => {
    const runs = DRY_BASINS.map((b) => ({ name: b.make().name, left: b.left, ...runDry(b.make(), b.startEighths) }));
    if (tier === 'full') runs.push({ name: 'lakeRimWide', left: 'all', ...runDry(lakeRimWide(), 17_280) });
    // record `runs` in test/metrics/.out/F1.dryRuns.json, as F1.restPhases.json is written (fluidSim.metric.ts:642)
    return { dryRest: runs.reduce((n, r) => n + r.thin, 0) };
  }, 600_000, { outName: 'F1.dryRest' });
}
```

  For `lakeRimWide` only `thin` is read; its `left` is not asserted.
- [ ] **Step 6: the row.** In `THRESHOLDS.F1`: `dryRest: { max: 0, activeFrom: 'SP7e', tiers: ['quick', 'full'] }`, with a comment: resting water of 1/8 or 2/8 that could dry and did not, when no timer is left or 620 ticks per starting eighth and the ticks to rest have passed. The spec's threshold log gets one line: the row, its bound, "new, at its final bound", the reading. Then `npm run test:accept-thresholds`; the lock's diff holds this one row.
- [ ] **Step 7: CI's lists.** `persist-render` gains `` `${DIR}/lavaSim.metric.ts` `` last; `shards.test.ts:156` gains `m('lavaSim')`; the pattern at `:245` gains `test\/metrics\/lavaSim\.metric\.ts ` between `g1` and `persist` (that output is sorted by name). `FILE_COST`: `lavaSim: 20` under `metrics-quick`, an estimate until CI reads it, `lavaSim: 0` under `metrics-fast`.
- [ ] **Step 8: verify.** H `npx vitest run --project metrics-quick test/metrics/lavaSim.metric.ts --maxWorkers=4`: `F1.dryRest` 0. H `npx vitest run --project metrics-full test/metrics/lavaSim.metric.ts --maxWorkers=4`: 0, with `lakeRimWide` in the record. H `npx vitest run --project unit test/unit/shards.test.ts test/unit/simHarness.test.ts --maxWorkers=4` and `npx vitest run --project arch`: PASS.
- [ ] **Step 9: commit** the paths above: `test(sp7e): F1.dryRest, thin water at rest dries to the end`. `fileCost.ts` selects everything: run all `H` and `G` lines of select.

- [ ] **Step 10 (controller, after the push): read `persist-render` on an EPYC 7763**, the slowest machine that CI gives (S §16.1: before the second file lands there). Each job prints its CPU in its first `run` step (`nproc=… <model name>`). If this run's job `metrics-quick (persist-render)` drew another, run that one job again (`gh run rerun --job <job id>`) until one says EPYC 7763; a green job may be run again. Write the job's seconds, and each file's seconds from its log.
  Once on the laptop, on the same commit, `H node .github/scripts/metricShards.mjs run persist-render <a scratch report path>`: each file's seconds here. **The ratio** is the 7763's seconds divided by the laptop's, over the shard's files together. Write the job's seconds, the ratio and both lists into the spec's log (committed with the next task) and `.superpowers/sp7e/reads/persist-render-7763.md`: Tasks 44, 45 and 47 use them. **Task 45 does not start before this reading exists.**

**Push:** may go; Task 6 must have been read green in CI first (it freed room in the shards).

---

### Task 21: Read — the bucket's film after drying

SP7d found that a bucket poured on the bank of a big lake and taken back can leave a film of 1/8. Now thin water dries. This task reads whether any film stays, and decides one constant.

**The figure:** of 75 pours on the bank and 122 takes, how many still hold water 1,200 ticks (60 s) after the last movement, with drying on.

**What was read before** (no drying): a pour with no take left water in 75 of 75; a take on the poured voxel left water in 4 of 75; a take on another wet voxel in 51 of 122. With `GATHER_RADIUS` 3: 0 and 12; with 4: 0 and 0. How the 75 and the 122 were chosen was not recorded, so the choice below is new **(plan)**.

**Files**
- Modify: `test/metrics/lavaSim.metric.ts` (one plain test, run only with `READ_FILM=1`), `docs/backlog.md` (the entry "Evaporation before the bucket's film", `:91`)
- Only if some film stays: `src/sim/simLimits.ts` (`GATHER_RADIUS`), the gather's tests in `test/unit/simEdits.test.ts`

**Interfaces**
- Consumes: `storeSimRunOf(o)` with `drying?: Drying | null` (Task 17), `StoreSimRun` (`view`, `sim`, `perm`, `edit(edits)`, `tick()`), `sim.skipTo` (Task 18).
- Produces: `test/metrics/.out/film.recorded.json`: `{ banks, pours: { wet, wetNoDrying }, takeSame: { … }, takeOther: { n, … }, radius }`.

- [ ] **Step 1: the read.** `test.runIf(process.env.READ_FILM === '1')('the bucket\'s film on a lake\'s bank, recorded', …, 1_800_000)`:
  1. World: seed `'42'`, profile `floating_islands`, region cx −20 … −10, cz −3 … 7 (`cx0: -20, cz0: -3, w: 11, h: 11`), `disc: null`. It holds the bank at (−243, 120, 40) and the lake voxel (−243, 120, 37), with 4 columns around for the classes. If a bank below has a class `CLASS_MISSING` near it, grow the region by a ring.
  2. The banks: the block columns with x −252 … −236, z 32 … 48 whose highest block is solid and holds no fluid, with two voxels of dry air above it, and with permanent water (`perm.classOf` `CLASS_PERMANENT`) at y 120 within 4 blocks (|dx| + |dz|). Ordered by (x + 243)² + (z − 40)², then x, then z; the first 75. With fewer than 75, all of them, and the figure says so.
  3. For each bank, on its own (restore the voxels the case changed before the next, by exact `set` edits, `dropAllTicks()`): pour, a click edit on the air above the bank block with value `(AIR << 8) | 144` and `looseFluid: true`; run to `pendingCount() === 0`; read "a pour alone". Then the same pour and, 60 ticks later, a take (`value: AIR << 8`, `expect` the value now, `looseFluid: true, bucket: 'take'`) on the poured voxel; read. Then the same pour and, 60 ticks later, a take on another wet voxel of small water: the nearest one to the poured voxel, then the second nearest, going over the banks until 122 takes are made.
  4. "Read": after the last movement run 1,200 ticks, then count the case as wet when any voxel within 12 blocks of the bank whose value differs from the one before the case holds water.
  5. Everything once with `drying: null` and once with drying on.
- [ ] **Step 2: check the choice.** With `drying: null`, every pour alone must leave water. If one does not, the bank is not one: leave it out and take the next. Write the other two old counts beside 4 of 75 and 51 of 122.
- [ ] **Step 3: run it.** `READ_FILM=1` before H: H `npx vitest run --project metrics-quick test/metrics/lavaSim.metric.ts -t "the bucket's film"`. If it passes 20 minutes, halve the banks into two runs.
- [ ] **Step 4: what each outcome changes.**
  - **None wet** with drying on, in all three cases: `GATHER_RADIUS` stays 2. The backlog's entry says so, with the figures, and that the user judges the wait in the final check.
  - **Some wet:** `GATHER_RADIUS` = 4; run the read again and write both. Test first: in `simEdits.test.ts` the tests that pin the reach of 2 move to 4 (a voxel 4 away is taken, one 5 away is not; still at most 8 voxels), seen failing before the constant moves. If films stay with 4 too, STOP: nothing else is tried in SP7e.
  - *What was read:* the second outcome. With 4 some films last past the 60 s (38 of 75 pours left alone, the last dry at 92 s) and all dry in the end. The user accepted that on 2026-12-26 (S §7.5): `GATHER_RADIUS` is 4 and no code follows.
- [ ] **Step 5: commit** `test/metrics/lavaSim.metric.ts`, `docs/backlog.md` (and the two files of the second outcome): `test(sp7e): the bucket's film after drying, read`. Then select.

**Push:** with Task 22 or alone.

---

### Task 22: The sim says what a take gave

The empty bucket must become full when it takes water (Task 23). For that the page must learn, in the sim's reply, which fluid the take met and how many eighths it gave. Endless water still loses nothing.

**Files**
- Modify: `src/sim/edits.ts`: `EditResult` (`:148`), `validate` (`:436`), `applyEdits` (`:815`, its result at `:1105-1125`)
- Modify: `src/workers/protocol.ts`: `EditedMsg` (`:921`), the `'edited'` guard (`:1191`)
- Modify: `src/workers/simHandler.ts`: the `'edits'` case (`msg`, `:1024`)
- Modify: `src/ui/world/editPath.ts`: `EditOutcome` (`:41`), the empty batch (`:145`), the reply (`:193-201`)
- Test: `test/unit/simEdits.test.ts` (the takes, `:1722`), `test/unit/protocol.test.ts` (`:809`, `:1238`), `test/unit/editPath.test.ts` (`:525`), `test/unit/simHandler.test.ts`
- Every other place the compiler names, because it builds an `EditedMsg` or an `EditOutcome` with `ok: true`: `autosave`, `bench`, `worldPage`, `blockHistory`, `simClient`, `coordinator` (all `test/unit/`), `test/metrics/clipboard.metric.ts`. They get `takenFluid: 0, takenEighths: 0`.

**Interfaces**
- Consumes: `gatherPlan(read, x, y, z): GatherPlan` (`edits.ts:503`). Its `eighths` counts the aimed voxel's own share too, and is 0 when nothing is gathered because the aimed voxel is full. `volumeOf`, `fluidType`, `FLUID_NONE` 0, `FLUID_WATER` 1, `FLUID_LAVA` 2 (`src/world/blocks/fluid.ts`).
- Produces, on `EditResult` and on `EditedMsg`: `readonly takenFluid: number; readonly takenEighths: number;`

| Batch | `takenFluid` | `takenEighths` |
|---|---|---|
| exactly one edit with `bucket: 'take'`, accepted | the aimed voxel's fluid type before it | `Math.max(volumeOf(byte before), plan.eighths)`, 0 … 8 |
| the same, refused `'permanent'` (also when the class is not known yet) | the aimed voxel's fluid type | 8 |
| the same, refused for another reason | 0 | 0 |
| any other batch | 0 | 0 |

- `EditOutcome` becomes:

```ts
export type EditOutcome =
  | {
    readonly ok: true; readonly prev: Uint32Array; readonly next: Uint32Array;
    readonly gathered: Int32Array; readonly gatheredPrev: Uint32Array; readonly gatheredNext: Uint32Array;
    readonly takenFluid: number; readonly takenEighths: number;
  }
  | { readonly ok: false; readonly why: 'permanent'; readonly takenFluid: number; readonly takenEighths: number }
  | { readonly ok: false; readonly why: 'unloaded' | 'regenerating' | 'changed' | 'noProto' | 'full' | 'failed' };
```

  Lava is taken whatever its class until Task 38. It answers `FLUID_LAVA` and its own volume.

- [ ] **Step 1: the failing tests.** In `simEdits.test.ts`, beside the takes (its helpers `run`, `take`, `takeHooks`, `exact`, `finite`, `val`, `at`, `A`, `W`, `SOURCE`):

```ts
test('what a take gave (SP7e spec §7.7): the sea, a full small voxel, two films, a dry voxel, lava', () => {
  const gave = (r: EditResult): unknown[] => [r.refused, r.takenFluid, r.takenEighths];
  // The sea: refused, nothing written, 8 eighths of water for the page.
  const sea = run([take(W, SOURCE)], takeHooks(() => CLASS_PERMANENT).hooks);
  expect(gave(sea)).toEqual(['permanent', FLUID_WATER, 8]);
  expect([[...sea.next], at(W)]).toEqual([[...sea.prev], SOURCE]);
  // A class not known yet answers the same.
  expect(gave(run([take(W, SOURCE)], takeHooks(() => CLASS_MISSING).hooks))).toEqual(['permanent', FLUID_WATER, 8]);
  // A film of 3 beside one of 2: the gather takes both.
  const B = { ...A, x: A.x + 1 };
  run([exact(A, val(AIR, finite(3)), val(AIR)), exact(B, val(AIR, finite(2)), val(AIR))]);
  expect(gave(run([take(A, val(AIR, finite(3)))], takeHooks(() => CLASS_PERMANENT).hooks))).toEqual([null, FLUID_WATER, 5]);
  expect([at(A), at(B)]).toEqual([val(AIR), val(AIR)]);
  // A full small voxel: 8 (the gather itself takes nothing).
  run([exact(A, val(AIR, finite(8)), val(AIR))]);
  expect(gave(run([take(A, val(AIR, finite(8)))], takeHooks(() => CLASS_PERMANENT).hooks))).toEqual([null, FLUID_WATER, 8]);
  // A dry voxel.
  expect(gave(run([take(A, val(AIR, finite(8)))], takeHooks(() => CLASS_FINITE).hooks))).toEqual(['changed', FLUID_NONE, 0]);
  // Lava, and a batch that is no take.
  const put = run([exact(A, val(AIR, LAVA_SOURCE), val(AIR))]);
  expect(gave(put)).toEqual([null, FLUID_NONE, 0]);
  expect(gave(run([take(A, val(AIR, LAVA_SOURCE))], takeHooks(() => CLASS_PERMANENT).hooks))).toEqual([null, FLUID_LAVA, 8]);
});
```

  `B` must be a cell the file's world holds dry, as `A` is; if it is not, take another neighbour of `A`. In `protocol.test.ts`: both `edited` builders gain `takenFluid: 0, takenEighths: 0`; `parseFromSim` accepts `(1, 8)` and `(2, 0)` and refuses `takenFluid` 3, −1, 1.5, missing, and `takenEighths` 9, −1, 2.5, missing. In `editPath.test.ts`: the `permanent` reply carries `takenFluid: 1, takenEighths: 8` and the outcome is `{ ok: false, why: 'permanent', takenFluid: 1, takenEighths: 8 }`; an accepted reply hands both on; an empty batch has 0 and 0. In `simHandler.test.ts`: the reply to a take on the sea carries 1 and 8.
- [ ] **Step 2: run them.** `npx vitest run --project unit test/unit/simEdits.test.ts`. FAIL: `takenFluid` is `undefined`.
- [ ] **Step 3: implement.** `validate` stores `prevValue[k] = current` before it returns `'permanent'` (today only an accepted edit stores it), so `applyEdits` knows the fluid. The two numbers are computed at the final return by the table. The guard: `isInt(takenFluid) && takenFluid >= 0 && takenFluid <= 2 && isInt(takenEighths) && takenEighths >= 0 && takenEighths <= 8`. In `editPath.ts` a reply refused `'permanent'` returns the second member; no other refusal carries numbers. The docs of `EditResult`, `EditedMsg` and the module comment of `editPath.ts` say it.
- [ ] **Step 4: verify.** `npx tsc --noEmit`, then H `npx vitest run --project unit --maxWorkers=4` over the files of **Files**: PASS.
- [ ] **Step 5: commit** the paths changed: `feat(sp7e): the sim's reply says what a take gave`. Then select. `protocol.ts` reaches many files: run every line printed.

**Push:** with Task 23, so that the page never shows half of it.

---

### Task 23: The empty bucket fills, and empties again

Today the empty bucket stays empty whatever it takes, and on endless water nothing happens. Now a take that gives 8 eighths turns the slot into a full bucket. On the sea or a big lake the world does not change: nothing is drained. A bucket filled in the world goes back to empty when it is poured.

| The empty bucket on | The world | The slot |
|---|---|---|
| endless water or lava (refused `permanent`, 8 eighths) | unchanged, no undo step | full bucket of that fluid |
| small fluid, 8 eighths | loses them, one undo step, as today | full |
| small fluid, fewer than 8 | loses them, as today | stays empty |
| any other refusal | nothing | stays empty |

**Files**
- Create: `src/ui/world/bucketSlot.ts`, `test/unit/bucketSlot.test.ts`
- Modify: `src/player/interaction.ts` (`Slot`, `:36`), `src/player/hotbar.ts` (`Hotbar`, `normalizeSlot` `:75`, `createHotbar`)
- Modify: `src/ui/world/worldPage.ts`: `createClickQueue` (`:2284`, its `run`), the page's wiring (`:6192-6212`), `WiTest['take']` (`:1326`) and `createHookTake` (`:1508`)
- Modify: `test/tools/uiSmoke.ts` (`linkActions`, `:7871`)
- Modify: `.github/scripts/unitShards.mjs` (`LIVENESS`), `test/unit/shards.test.ts`, `test/harness/fileCost.ts` (`unit`: `bucketSlot: 0.3`, an estimate)
- Test: `test/unit/hotbar.test.ts`, `test/unit/worldPage.test.ts` (the click queue `:2310`, the hook `:2580`), `test/unit/holdRepeat.test.ts`

**Interfaces**
- Consumes: `EditOutcome` with `takenFluid`, `takenEighths` (Task 22); `createActionPost(…)`'s result `(edits, tClick?) => Promise<EditOutcome>`, which records a step only when `ok`; `HoldRepeat.stop()`.
- Produces:

```ts
// interaction.ts: the fluid member of Slot
| { readonly fluid: 'water' | 'lava'; readonly once?: true }   // once: filled in the world, empties when poured
// hotbar.ts
set(i: number, slot: Slot): void;   // slot i, active or not; stores and notifies; RangeError for i outside 0 … 8
// bucketSlot.ts
/** The slot after a take that gave `takenEighths` of `takenFluid`; null: leave it. */
export function afterTake(slot: Slot, takenFluid: number, takenEighths: number): Slot | null;
/** The slot after a pour; null: leave it. */
export function afterPour(slot: Slot): Slot | null;
export function createBucketPost(o: {
  readonly hotbar: Pick<Hotbar, 'slots' | 'set'>;
  action(edits: readonly Edit[], tClick?: number): Promise<EditOutcome>;
  stopRepeat(): void;
}): (edit: Edit, tClick: number | undefined, slot: number) => void;
// worldPage.ts: createClickQueue's option
post(edit: Edit, tClick: number | undefined, slot: number): void;   // slot: hotbar.active when the button was run
// the hook
take(x: number, y: number, z: number): Promise<{ reply: string; takenFluid: number; takenEighths: number }>;
```

**The rules of `createBucketPost`**
- A **take** is an edit with `bucket: 'take'` while the slot holds the empty bucket. A **once pour** is an edit with `op: 'set'`, a fluid in its value (`hasFluid(edit.value & 0xFF)`) and the block it expects (`edit.value >>> 8 === edit.expect >>> 8`), while the slot holds a fluid with `once: true`. The last condition matters: breaking a waterlogged ladder also writes a value with water, and must not empty the bucket. Every other edit goes to `action` as it is.
- While a take or a once pour from a slot has no reply, another one from that slot is **dropped**, not queued. Else two takes would lose 16 eighths for one bucket, and two pours would make a block of water from nothing.
- When the reply comes: after a take that is accepted or refused `'permanent'`, `afterTake`; after an accepted once pour that wrote something (`prev[0] !== next[0]`), `afterPour` **(plan: a pour that wrote nothing keeps the bucket full)**. The new slot is set only if slot i still holds **the same object** that acted; then `stopRepeat()`, else a held button would pour or take the fluid straight back. A reply that changes no slot does not stop the repeat.
- Undo and redo never touch the hotbar. The palette's buckets have no `once` and never run out.

- [ ] **Step 1: the failing tests.** `bucketSlot.test.ts`:

```ts
const EMPTY: Slot = Object.freeze({ tool: 'emptyBucket' as const });
const WATER_ONCE = { fluid: 'water', once: true } as const;

test('afterTake: 8 eighths fill, fewer do not, other slots are left', () => {
  expect(afterTake(EMPTY, FLUID_WATER, 8)).toEqual(WATER_ONCE);
  expect(afterTake(EMPTY, FLUID_LAVA, 8)).toEqual({ fluid: 'lava', once: true });
  expect([afterTake(EMPTY, FLUID_WATER, 7), afterTake(EMPTY, FLUID_NONE, 0), afterTake(EMPTY, FLUID_NONE, 8)]).toEqual([null, null, null]);
  expect(afterTake({ fluid: 'water' }, FLUID_WATER, 8)).toBeNull();
});
test('afterPour: only a bucket filled in the world empties', () => {
  expect(afterPour(WATER_ONCE)).toEqual({ tool: 'emptyBucket' });
  expect([afterPour({ fluid: 'water' }), afterPour(EMPTY), afterPour({ type: 'stone', pinned: {} })]).toEqual([null, null, null]);
});

describe('createBucketPost (Review Focus 1)', () => {
  /** Slot 2 holds `slot`; every post waits for `answer`. */
  function rig(slot: Slot) {
    const hotbar = createHotbar(null);
    hotbar.set(2, slot);
    const waiting: Array<(o: EditOutcome) => void> = [];
    let stops = 0;
    const post = createBucketPost({ hotbar, action: () => new Promise((done) => { waiting.push(done); }), stopRepeat: () => { stops++; } });
    const answer = async (o: EditOutcome): Promise<void> => { waiting.shift()!(o); await new Promise((done) => { setTimeout(done, 0); }); };
    return { hotbar, post, answer, posts: () => waiting.length, stops: () => stops };
  }
  const TAKE: Edit = { x: 1, y: 62, z: 1, op: 'set', value: AIR << 8, expect: (AIR << 8) | 16, looseFluid: true, bucket: 'take' };
  const POUR: Edit = { x: 1, y: 63, z: 1, op: 'set', value: (AIR << 8) | 144, expect: AIR << 8, looseFluid: true };
  const BREAK: Edit = { x: 1, y: 61, z: 1, op: 'set', value: AIR << 8, expect: STONE << 8, looseFluid: true };
  const ok = (prev: number, next: number, takenFluid = 0, takenEighths = 0): EditOutcome => ({
    ok: true, prev: Uint32Array.of(prev), next: Uint32Array.of(next), gathered: new Int32Array(0), gatheredPrev: new Uint32Array(0),
    gatheredNext: new Uint32Array(0), takenFluid, takenEighths,
  });

  test('the sea fills the bucket and the repeat stops', async () => {
    const r = rig(EMPTY);
    r.post(TAKE, 5, 2);
    await r.answer({ ok: false, why: 'permanent', takenFluid: FLUID_WATER, takenEighths: 8 });
    expect([r.hotbar.slots[2], r.stops()]).toEqual([WATER_ONCE, 1]);
  });
  test('two presses in one frame: one take, one pour', async () => {
    const r = rig(EMPTY);
    r.post(TAKE, 5, 2);
    r.post(TAKE, 5, 2);
    expect(r.posts()).toBe(1);
    r.post(BREAK, 5, 2);
    expect(r.posts(), 'a break is not dropped').toBe(2);
    await r.answer(ok(1, NO_ENTRY, FLUID_WATER, 8));
    r.post(POUR, 6, 2);
    r.post(POUR, 6, 2);
    expect(r.posts(), 'the break and one pour').toBe(2);
    await r.answer(ok(1, 2));
    await r.answer(ok(NO_ENTRY, (AIR << 8) | 144));
    expect([r.hotbar.slots[2], r.stops()]).toEqual([{ tool: 'emptyBucket' }, 2]);
  });
  test('left as it is: 5 eighths, another refusal, a pour that wrote nothing, a slot changed meanwhile', async () => {
    const few = rig(EMPTY);
    few.post(TAKE, 5, 2);
    await few.answer(ok(1, NO_ENTRY, FLUID_WATER, 5));
    few.post(TAKE, 5, 2);
    await few.answer({ ok: false, why: 'changed' });
    expect([few.hotbar.slots[2], few.stops()]).toEqual([EMPTY, 0]);
    const same = rig(WATER_ONCE);
    same.post(POUR, 5, 2);
    await same.answer(ok(NO_ENTRY, NO_ENTRY));
    expect(same.hotbar.slots[2]).toEqual(WATER_ONCE);
    const moved = rig(EMPTY);
    moved.post(TAKE, 5, 2);
    moved.hotbar.set(2, { type: 'dirt', pinned: {} });
    await moved.answer(ok(1, NO_ENTRY, FLUID_WATER, 8));
    expect(moved.hotbar.slots[2]).toEqual({ type: 'dirt', pinned: {} });
  });
  test('breaking a waterlogged ladder with a full bucket in hand empties nothing', async () => {
    const r = rig(WATER_ONCE);
    const broken: Edit = { x: 1, y: 62, z: 1, op: 'set', value: (AIR << 8) | 144, expect: (LADDER << 8) | 144, looseFluid: true };
    r.post(broken, 5, 2);
    r.post(broken, 5, 2);
    expect(r.posts()).toBe(2);
    await r.answer(ok((LADDER << 8) | 144, (AIR << 8) | 144));
    expect(r.hotbar.slots[2]).toEqual(WATER_ONCE);
  });
  test('a palette bucket posts every press and stays full', async () => {
    const r = rig({ fluid: 'water' });
    r.post(POUR, 5, 2);
    r.post(POUR, 5, 2);
    expect(r.posts()).toBe(2);
    await r.answer(ok(NO_ENTRY, 1));
    expect([r.hotbar.slots[2], r.stops()]).toEqual([{ fluid: 'water' }, 0]);
  });
});
```

  **Through the engine's water** (Review Focus 1's own figures), in the same file: a rig as `seamRig` of `test/unit/blockHistory.test.ts:529` (a `SimWorld`, its engine, a fake `sim.edits` over `w.edit(e, { standingClass, currentClass })` that hands each written voxel to `engine.edited`, a real `createEditPath` and `createActionPost`), its `edited` reply filled with `takenFluid` and `takenEighths` by the table of Task 22 (byte before the edit, and `gatherPlan(gatherReadOf(w, currentClass), x, y, z).eighths` read before it). The world: a closed pool of 3 cells in a row, each 8/8 of small water, and one dry walled cell apart. Two takes in a row before any reply, then the reply; two pours into the dry cell in a row, then the reply. `w.finiteEighths()` reads 24, then 16, then 24.

  In `hotbar.test.ts`: `set(7, s)` with slot 0 active changes slot 7 only, stores and notifies once; `set(9, s)` throws; `{ fluid: 'water', once: true }` round-trips through the storage; `once: 1`, `once: 'true'` and `once: false` read as `{ fluid: 'water' }`. And the rule of today's build, copied into the test (`raw.fluid === 'water' || raw.fluid === 'lava' ? { fluid: raw.fluid } : null`), gives a plain full bucket for the stored slot. In `worldPage.test.ts`: the queue's rig passes `post: (e, t, slot) => …` and records the slot: two presses with the active index changed between frames give each its own index; the source pin at `:2370` becomes `post: createBucketPost({`; `createHookTake`'s test expects `{ reply: 'ok', takenFluid: 1, takenEighths: 5 }` and `{ reply: 'permanent', takenFluid: 1, takenEighths: 8 }`, its fake replies carrying them; the hook's stub test follows. In `holdRepeat.test.ts`: a button held, `stop()` called from a reply, then 3 s of ticks: no more queued until the button goes up and down again.
- [ ] **Step 2: run it.** `npx vitest run --project unit test/unit/bucketSlot.test.ts`. FAIL: the module does not exist.
- [ ] **Step 3: implement** `Slot`, `Hotbar.set`, `normalizeSlot`, `bucketSlot.ts`. The new slots are frozen objects. `slotName` and the palette do not change.
- [ ] **Step 4: the page.** `run` in `createClickQueue` posts `o.post(edit, Number.isNaN(t) ? undefined : t, o.hotbar.active)`. The wiring: `post: createBucketPost({ hotbar, action: actionPost, stopRepeat: () => holdRepeat.stop() })` (`holdRepeat` is made a few lines below; the arrow reads it only when a reply arrives). `createHookTake` returns `{ reply: r.ok ? 'ok' : r.why, takenFluid, takenEighths }`, both numbers 0 for the refusals that carry none. `linkActions` in the smoke reads `(await p.eval<{ reply: string }>(…)).reply`, so `sp7dReplies` does not change.
- [ ] **Step 5: verify.** `npx tsc --noEmit`; H `npx vitest run --project unit test/unit/bucketSlot.test.ts test/unit/hotbar.test.ts test/unit/worldPage.test.ts test/unit/holdRepeat.test.ts test/unit/uiSmoke.test.ts test/unit/shards.test.ts --maxWorkers=4`: PASS.
- [ ] **Step 6: commit** the paths above: `feat(sp7e): the empty bucket fills where it takes 8 eighths, and empties when poured`. Then select.

**Push:** 22 and 23 together.

---

### Task 24: The flood that never ends, and the saved age

A water step has room for 1,280 evaluations (256 a tick for 5 ticks). When a step holds more, what is left over is taken by place (chunk z, then x) and goes behind the queue. In a flood that never ends the southernmost voxels lose every time: in a synthetic flood of 4,000 voxels one of them never ran in 6,000 ticks. Now what is left over is ordered by **the step it first asked for, then by place**. That age is saved, or a reload would run things in another order.

**Files**
- Modify: `src/sim/fluidSim.ts`: the module comment ("The queue"), `asked`, `lateN`, `lateNext` (`:1300`), `before4`, `less` (`:1502-1530`), `takeHandle` … `setAsked` (`:1539-1565`), `siftUp`, `siftDown`, `push`, `enqueue`, `requeue`, `runDownInside`, `setDisc`, `indexed`, `ticksOf`, `loadTicks`, `dropAllTicks`, `deferDue`, `hold`, `tick`, `prepareClasses` (`:2365`), Task 18's `skipTo`
- Modify: `src/persist/diffCodec.ts`; `test/harness/simScenarios.ts` (`pendingVoxels`, `runDt1SimReloaded`); `docs/backlog.md` (`:70`, the entry closes)
- Test: `test/unit/fluidSim.test.ts`, `test/unit/diffCodec.test.ts`

**Interfaces**
- Consumes: `TICK_INDEX_MASK`, `TICK_TIMER` (Task 19).
- Produces, in `diffCodec.ts`: `TICK_AGE_SHIFT = 18`, `TICK_AGE_MAX = 8191`, `tickAge(packedPos: number): number` = `(packedPos >>> 18) & 0x1FFF`. A tick's `packedPos` is `(index | (age << 18)) >>> 0`: the age in bits 18-30. **Bit 31 stays 0 here; Task 35 uses it (plan: S §9.7 gives the age bits 18-31).** A timer's age is 0. The age is **the step the tick is due in less the step it first asked for**, 0 for one never put off, at most 8,191 **(plan: counted from the due step, so it does not change while the tick waits)**. Records stay in ascending order of the whole u32, as the decoder demands. Older records read 0.
- A tick that parks drops its age, saved or not.

- [ ] **Step 1: the failing tests**, in `fluidSim.test.ts` beside "a place that stays busy starves no other", with its helper `popSim(pops, cap)` (a world where every evaluation only reads its voxel):

```ts
describe('a flood that never ends starves no one (SP7e spec §9.7)', () => {
  const CAP = 256;
  /** 4,000 voxels of chunk rows 0 … 1, and one far to the south, the last in the order of places. */
  const flood = Array.from({ length: 4000 }, (_, i): [number, number, number] => [i % 64, 1 + (i >> 11), (i >> 6) % 32]);
  const SOUTH: [number, number, number] = [0, 1, 400];
  /** Runs 6,000 ticks; the ticks at which SOUTH ran, and a line per tick. `save`: the tick of a save and a reload. */
  const run = (kind: 'storeFull' | 'busy', save = -1): { south: number[]; log: string[] } => {
    const pops: Array<[number, number, number]> = [];
    let sim = popSim(pops, CAP);
    let base = 0;
    const south: number[] = [];
    const log: string[] = [];
    for (const p of [...flood, SOUTH]) sim.schedule(...p);
    while (base + sim.simTick < 6000) {
      const t = base + sim.simTick;
      if (t === save && base === 0) {
        sim.closeStep();
        const cols = Array.from(sim.columnsWithTicks(), (key) => {
          const ticks = sim.ticksOf(colKeyCx(key), colKeyCz(key));
          return [colKeyCx(key), colKeyCz(key), decodeColumnDiff(encodeColumnSections(null, [0, 0], ticks), 1).ticks] as const;
        });
        sim = popSim(pops, CAP);
        for (const [cx, cz, ticks] of cols) sim.loadTicks(cx, cz, ticks);
        sim.setDisc(0, 0, 40);
        base = save - (save % 5);
        for (let k = 0; k < save % 5; k++) sim.tick();
      }
      // 100 voxels of the first chunk row due again at every tick.
      if (kind === 'busy') for (let i = 0; i < 100; i++) sim.schedule(i % 16, 5 + (i >> 4), -16, 1);
      pops.length = 0;
      // One tick in five finds the store full.
      sim.tick(kind !== 'storeFull' || (t + 1) % 5 !== 0);
      for (const p of pops) {
        if (p[2] === 400) south.push(t + 1);
        if (p[2] !== -16) sim.schedule(...p);
      }
      log.push(pops.map((p) => p.join()).join(' '));
    }
    return { south, log };
  };

  test.each(['storeFull', 'busy'] as const)('%s: the southernmost voxel runs, again and again', (kind) => {
    const { south } = run(kind);
    expect(south.length).toBeGreaterThan(0);
    const waits = south.map((t, i) => t - (south[i - 1] ?? 0));
    expect(Math.max(...waits, 6000 - south.at(-1)!), 'its longest wait, ticks').toBeLessThanOrEqual(200);
  }, 60_000);

  test.each(['storeFull', 'busy'] as const)('%s: a reload in the middle runs the same voxels at the same ticks', (kind) => {
    const whole = run(kind).log;
    for (const save of [3000, 3003]) expect(run(kind, save).log.slice(-(6000 - save)), `save at ${save}`).toEqual(whole.slice(-(6000 - save)));
  }, 120_000);

  test('a tick that parks drops its age', () => {
    const sim = popSim([], 4);
    for (let i = 0; i < 60; i++) sim.schedule(i % 16, 1 + (i >> 4), 0, 1);
    for (let t = 0; t < 10; t++) sim.tick();
    expect(sim.ticksOf(0, 0).some((k) => tickAge(k.packedPos) > 0), 'put off').toBe(true);
    sim.setDisc(40, 0, 4);
    expect(sim.ticksOf(0, 0).every((k) => tickAge(k.packedPos) === 0), 'parked').toBe(true);
  });
});
```

  The bound of 200 ticks is **(plan)**: by arithmetic the voxel waits at most two passes of a queue of 4 to 6 steps, about 60 ticks. If it reads more, the order is wrong; do not raise it. In `diffCodec.test.ts`: the constants, and a trailer with ages 0, 1 and 8,191 beside a timer round-trips in ascending order, and `tickAge` answers 1 with bit 31 set as without it.
- [ ] **Step 2: run it.** `npx vitest run --project unit test/unit/fluidSim.test.ts -t "never ends"`. FAIL: `south` is empty, or its wait passes 200.
- [ ] **Step 3: the order.** `NO_ASK = 0x7FFFFFFF` replaces −1 in `asked`. The heap's order becomes (dueTick, asked step, cz, cx, index): `less`, `before4`, both sifts and `siftDown`'s test for equality compare `asked` when the due ticks are equal. An entry never put off holds `NO_ASK`, so it comes after those that were, and while no step is over-full the order is today's. `asked` must be set before an entry is sifted: `push` and `enqueue` take it as a parameter, `takeHandle` and `freeHandle` reset it.
- [ ] **Step 4: who gets an age.**
  - At a step's last tick **every** entry `deferDue` leaves over gets `asked` = the step that ends, if it has none, also when all of them fit in the next step. Without this the southern voxel starts anew each time and still loses. So do the entries held with the store full (`hold`) when they are pushed for a grid tick.
  - Between two ticks of one step nothing gets an age. `hold` keeps the `asked` of what it holds across the push.
  - `enqueue` with `queued` sets it as today, when `placeDue` gives a later step than the one asked for. An entry moved to an earlier tick by a new request: as today.
  - `lateNext` becomes `lateIn: Map<step, count>` for the asked steps after `simTick`'s. A grid tick, and `skipTo`, move the counts of the steps reached into `lateN`. "+n deferred" keeps its meaning and its tests.
  - `prepareClasses` counts the due entries in the order (dueTick, cz, cx) up to the cap, which is no longer the order they run in when some have an age. When `lateN > 0` it counts all due groups, without the cap: it may prepare more columns, never fewer.
- [ ] **Step 5: the save.** `ticksOf` adds the age, `indexed()` keeps the asked step beside the index and the due tick. `loadTicks` splits `packedPos`; asked = due step − age, which may be negative. Before the first `setDisc` everything parks: a side map (voxel key → age) keeps the ages of the records just loaded, `requeue` and `runDownInside` give them back when that first `setDisc` queues them, and it is emptied at the end of `setDisc` and in `dropAllTicks`. `park` from anywhere else stores no age.
- [ ] **Step 6: the old tests.** The reference of "the deferral re-keyed in place pops the sequence of a sorted reference" (`:272`) sorts by (due, asked, place), and gives each entry left at a step's end its asked step by Step 4's rule. Nothing else in that file changes its expectation; a test that compares `packedPos` of a put-off tick masks it with `TICK_INDEX_MASK`. The harness readers `pendingVoxels` and `runDt1SimReloaded` mask it too.
- [ ] **Step 7: verify.** H `npx vitest run --project unit test/unit/fluidSim.test.ts test/unit/diffCodec.test.ts test/unit/evaporation.test.ts test/unit/simHandler.test.ts test/unit/localFlow.test.ts --maxWorkers=4`; H `npx vitest run --project metrics-quick test/metrics/fluidSim.metric.ts test/metrics/dt1Sim.metric.ts --maxWorkers=4`: F1, F3 and DT1 pass with their bounds. Then, after the EC check, the sim rows of the Node bench, `SIM_BENCH_ONLY=1` before H `npm run bench`: p95 ≤ 4 ms and within 1.3 × the committed baseline. The order costs one compare more; a miss is a STOP.
- [ ] **Step 8: commit** the paths above, the backlog's entry closed with the longest wait read: `fix(sp7e): what waits longest runs first in a flood that never ends`. Then select.

**Push:** may go.

---

### Task 25: Read — the cut cave stream under load, and `F2` without drying

Two readings. No behaviour changes.

**Figure 1.** On the profile `cave_heavy`, seed `'42'`, a cave stream (review link `wallFront5`) is cut by a stone at (−107, 62, −27). Alone, it takes 5,073 ticks to pull back. With 3,072 voxels of small water falling to its north it had not finished in 12,000 ticks (half back at tick 9,980). Does it finish within 60,000?

**Figure 2.** F2's quick flood with `drying: null` beside the same flood as shipped: ticks to rest, evaluations, seconds; with drying, also the ticks until the last film has dried.

**Files**
- Modify: `test/harness/simScenarios.ts` (`floodRunOf`'s option: `drying?: Drying | null`, passed to `storeSimRunOf`), `test/metrics/lavaSim.metric.ts` (two plain tests, run only with `READ_STREAM=1`), `docs/backlog.md` (`:72`), the SP7e spec (the readings, under its last section `## Threshold log`)

**Interfaces**
- Consumes: `storeSimRunOf`, `StoreSimRun.edit`, `tick`, `diffs`; `runFlood(run, { toDry })` (Task 19), `F2_QUICK_FLOOD`, `f2TickLimit(cap)` (1,920,000 at cap 256); Task 17's option.
- Produces: `test/metrics/.out/cutStream.recorded.json`, `test/metrics/.out/F2.noDrying.recorded.json`.

- [ ] **Step 1: the stream.** Region `cx0: -16, cz0: -9, w: 17, h: 17`, `disc: null`.
  1. Alone: a click edit places stone at (−107, 62, −27); run to rest; R = the voxels that were generated wet and are dry at rest, the stone's own left out. Record the ticks (about 5,073) and |R| > 0.
  2. A second run under load. The box x −115 … −100, z −63 … −48, 12 layers high, its floor 8 blocks above the highest block of those 256 columns: 16 × 12 × 16 = 3,072 voxels **(plan: the first reading's box was not recorded)**. One edit batch of exact sets to `(AIR << 8) | 144` with `still: true` pours it. After 40 ticks place the stone.
  3. Run until nothing is pending, at most 60,000 ticks. Every 1,000 ticks record how many voxels of R are still wet; and the first ticks at which half of them, and all of them, are dry.
- [ ] **Step 2: the flood.** `runFlood(await floodRunOf(F2_QUICK_FLOOD, { drying: null }))` and `runFlood(await floodRunOf(F2_QUICK_FLOOD), { toDry: true })`. Record both sets of figures; the second gives ticks, evaluations, seconds and bytes per voxel twice: at the first rest, and when the last film has dried.
- [ ] **Step 3: run.** `READ_STREAM=1` before H, one test at a time with `-t`.
- [ ] **Step 4: what each outcome changes.**
  - All of R dry within 60,000 ticks: the backlog's entry closes with the tick. If not, it stays, with the new figure and the curve's last value.
  - F2 with drying on not at its first rest at the tick limit (`atRest` false), or a film still waiting there: **STOP**, to the user.
  - Else the difference is written in the spec's log. No bound moves.
- [ ] **Step 5: commit** the paths above: `docs(sp7e): the cut stream under load and F2 without drying, read`. Then select.

**Push:** documents and the two env-gated tests; `.out` is ignored by git.

---

### Task 26: The notes on columns left behind

The simulation keeps notes per column: water classes, drain maps, upstream walks, at least 130 KB for each. They are freed only when water moves beside an unloaded column, so memory grows where a player touches water and moves on. Now the engine drops them, a few at a time.

**Files**
- Modify: `src/sim/simLimits.ts`, `src/sim/permanence.ts` (`Permanence` `:165-210`, `drop` `:1187`), `src/sim/flowWalk.ts` (`FlowWalk` `:63`, `Walk.drop` `:440`), `src/sim/fluidSim.ts` (`FluidSimOptions`, `setDisc`, `tick`), `src/workers/simHandler.ts` (`buildEngine` `:735`), `test/harness/simScenarios.ts` (`storeSimRunOf` `:892`), `docs/backlog.md` (`:55`, the entry closes)
- Test: `test/unit/permanence.test.ts`, `test/unit/fluidSim.test.ts`

**Interfaces**
- Consumes: `onColumnGone(cx, cz)` (`Permanence.drop`), `Stepper.dropColumn(cx, cz)` (the drain maps), `columnsWithTicks()` (ticks and timers since Task 19), `IN_DISC(dx, dz, r)`.
- Produces:

```ts
// simLimits.ts
/** Notes on columns left behind (SP7e spec §9.7): the rings kept around the simulated area, and the most dropped in a tick. */
export const NOTES_KEEP_RINGS = 2;
export const NOTES_DROPS_PER_TICK = 4;
// Permanence
columns(): Float64Array;                        // the colKeys with notes, ascending
searching(cx: number, cz: number): boolean;     // a search or walk in progress may read column (cx, cz)
// FlowWalk
columnKeys(): Iterable<number>;
// FluidSimOptions (plan: the engine knows no classifier otherwise)
notes?: Pick<Permanence, 'columns' | 'searching'>;
```

  - `columns()`: the union of the keys of the entry cache, the held views, the stuck columns and the walks' columns.
  - `searching(cx, cz)`: the connection search or the rule-2 walk in progress belongs to a column within 4 columns of (cx, cz) on both axes (a walk reads the 9 × 9). False with none in progress.
  - `drop(cx, cz)` today throws away whatever work is in progress. Now it does so only when `searching(cx, cz)` is true; the memos it clears today (`openMemo`, the window) stay as they are. `dropAll` does not change.

- [ ] **Step 1: the failing tests.** In `fluidSim.test.ts` (helpers `popSim`'s world and options):

```ts
test('notes on columns left behind are dropped, at most 4 a tick, only in ticks that run (SP7e spec §9.7)', () => {
  const kept = new Set<number>();
  for (let cz = -6; cz <= 6; cz++) for (let cx = -6; cx <= 6; cx++) kept.add(colKey(cx, cz));
  const busy = colKey(-6, 0);
  let searching = true;
  const drops: number[] = [];
  const sim = createFluidSim({
    world: popWorld([]), classOf: () => CLASS_MISSING, lacked: () => NaN, decorated: () => true, drain: createDrainMaps(),
    onColumnGone: (cx, cz) => { drops.push(colKey(cx, cz)); kept.delete(colKey(cx, cz)); },
    notes: { columns: () => Float64Array.from(kept).sort(), searching: (cx, cz) => searching && colKey(cx, cz) === busy },
  });
  sim.setDisc(0, 0, 4);
  // A tick waits in column (6, 0), outside the disc: parked, so its notes stay.
  sim.schedule(96, 1, 0, 1000);
  sim.setDisc(40, 0, 4);
  expect(drops, 'a view alone drops nothing').toEqual([]);
  let most = 0;
  for (let t = 0; t < 60; t++) {
    const n = drops.length;
    sim.tick();
    most = Math.max(most, drops.length - n);
  }
  expect(most).toBe(4);
  expect([...kept].sort((a, b) => a - b)).toEqual([busy, colKey(6, 0)].sort((a, b) => a - b));
  searching = false;
  for (let t = 0; t < 2; t++) sim.tick();
  expect([...kept]).toEqual([colKey(6, 0)]);
});

test('the simulated area and 2 rings around it keep their notes', () => {
  const near = [colKey(0, 0), colKey(4, 0), colKey(6, 0)];
  const kept = new Set<number>([...near, colKey(7, 0)]);
  const sim = createFluidSim({
    world: popWorld([]), classOf: () => CLASS_MISSING, lacked: () => NaN, decorated: () => true, drain: createDrainMaps(),
    onColumnGone: (cx, cz) => { kept.delete(colKey(cx, cz)); }, notes: { columns: () => Float64Array.from(kept).sort(), searching: () => false },
  });
  sim.setDisc(0, 0, 4);
  sim.tick();
  expect([...kept]).toEqual(near);
});
```

  In `permanence.test.ts`, with its `fakeWorld()` builders: (a) after classes were read in two columns 10 apart, `columns()` lists both, and `drop` of one leaves the other; (b) with a search held half-way by `prepare(cx, cz, 1)`, `searching(cx, cz)` and `searching(cx + 4, cz)` are true and `searching(cx + 5, cz)` false, and `drop(cx + 5, cz)` lets the search go on (`stats.searches` does not grow when `prepare` ends it) while `drop(cx, cz)` starts it again; (c) coming back: the classes of every water voxel of a column are equal before `drop` and after it. For (b)'s fixture use the file's cave joined to the sea (`:333`).
- [ ] **Step 2: run them.** `npx vitest run --project unit test/unit/fluidSim.test.ts -t "notes"`. FAIL: nothing is dropped.
- [ ] **Step 3: the classifier.** As in Interfaces.
- [ ] **Step 4: the engine.** `setDisc` sets a flag that there may be notes to drop. In `tick`, after `resumeInside()` and before the held tick's pre-pass, with the flag set and `o.notes` given: go over `notes.columns()` in ascending order and take those that are outside `IN_DISC(cx − discCx, cz − discCz, discR + NOTES_KEEP_RINGS)` and hold no tick and no timer; for each, unless `notes.searching(cx, cz)`, `stepper.dropColumn(cx, cz)` and `onColumnGone(cx, cz)`, at most `NOTES_DROPS_PER_TICK`. The column is not entered in `gone`. The flag goes off when a pass finds nothing left that could be dropped, those being searched counted as left. No tick is run for this alone, and `skipTo` drops nothing.
- [ ] **Step 5: the wiring.** `notes: perm` in `buildEngine` and in `storeSimRunOf`.
- [ ] **Step 6: verify.** H `npx vitest run --project unit test/unit/permanence.test.ts test/unit/fluidSim.test.ts test/unit/simHandler.test.ts test/unit/localFlow.test.ts --maxWorkers=4`; H `npx vitest run --project metrics-quick test/metrics/fluidSim.metric.ts test/metrics/dt1Sim.metric.ts --maxWorkers=4`: PASS, F1, F3 and DT1 at their bounds. Then `node test/tools/laptopParts.ts L1`, block B's last word on the sim's speed: `sim.tick` p95 at or under 4 ms and at most 1.811 ms (1.3 × 1.393), else STOP.
- [ ] **Step 7: commit** the paths above: `fix(sp7e): the sim forgets its notes on columns left behind`. Then select.

**Push:** block B pushed and green in CI. The controller then tells the user block B's figures: the film (Task 21), F2 with and without drying (Task 25), and F2's bytes per voxel at the first rest, where the gate reads it, and when the last film has dried (Task 19).

---

## Block C: lava

### Task 27: The save guard, by open

An older build that opens a world with obsidian turns it into air and **deletes** every column it cannot decode. Older builds already refuse a record whose schema number is higher than theirs: they list it with Delete only and touch nothing. So the number goes from 6 to 7, and every open writes it (S §12.1).

**Files**
- Modify: `src/core/params/migrate.ts` (`SCHEMA_VERSION` :14, `MIGRATIONS` :175 and its doc comment), `src/persist/saves.ts` (new `currentSchema`, beside `loadParams` :246), `src/ui/world/worldPage.ts` (`openRequest` :3687 and its doc comment, `olderGeneratorRecord` :3712), `src/workers/protocol.ts` (the comment of `rewrite`, :838-847), `test/harness/impactMap.ts` (`PRESET_FIXTURES` :61, one version more), the master spec's §2.7 `worlds` line
- Create: `test/fixtures/preset-v6.json`, `test/fixtures/expected-v6.json`
- Test: `test/unit/profiles.test.ts` (:95, :496, :553), `presetFile.test.ts` (:94, :98, :213, :416), `saves.test.ts` (:110), `worldPage.test.ts` (:3213, :3230-3288, :3444), `modifyMode.test.ts` (:593), `worldsMenu.test.ts` (:669), `test/arch/masterSpec.test.ts` (:1806, :5543), `test/schema-shape.lock.json` (written by its script only)

**Interfaces**
- Produces: `SCHEMA_VERSION = 7`; `MIGRATIONS[5]` is `(doc) => doc`; `saves.ts`: `currentSchema(w: WorldRecord): WorldRecord`. It returns `w` itself when `w.schemaVersion === SCHEMA_VERSION`; else a copy with `params` through `migrate(w.params, w.schemaVersion)` and `schemaVersion: SCHEMA_VERSION`. **(plan)** When `migrate` refuses, it returns `w` itself: `loadParams` has already refused that world, and a 7 must never stand over parameters that were not migrated.
- `openRequest(…).load.rewrite` is non-null whenever the state table differs from today's **or** `currentSchema(world) !== world`.

- [ ] **Step 1: prove that the number moves nothing else.** Before any change, write a scratch test outside the tree's commits (`test/unit/zz-schema.test.ts`, deleted in Step 6) that prints `hex64(genKey(seed, stageHashes(params)))`, `params` from `loadParams`, for the three saved worlds of `test/integration/caveSavedWorld.test.ts` (schema 2, 4 and 5; :168, :305, :453). Keep the three hashes in the task's report.
- [ ] **Step 2: the failing tests.**

```ts
// saves.test.ts, in `describe` of loadParams; `world` is a full WorldRecord literal, the file's own helper (:668) moved up if needed
test('currentSchema: at 7 the same object; an older record through migrate, numbered 7', () => {
  const at7 = world('a', { schemaVersion: 7 });
  expect(currentSchema(at7)).toBe(at7);
  const doc = { density: { defs: {} } };          // an edited tree at schema 3: the 3 → 4 step writes noodles.thickness 0.11 and maxY 64
  const old = world('b', { schemaVersion: 3, params: doc });
  const out = currentSchema(old);
  const m = migrate(doc, 3);
  expect(m.ok && out.params).toEqual(m.ok && m.value);
  expect(out.params).not.toEqual(doc);
  expect(out).toEqual({ ...old, params: out.params, schemaVersion: 7 });
  const newer = world('c', { schemaVersion: 8 });
  expect(currentSchema(newer)).toBe(newer);
});
test('`schemaVersion` 8 → a `MIGRATION_FAILED` issue', …);          // today's :110 with 7

// worldPage.test.ts, beside the openRequest cases; `stored` is a record with today's table and number 6
test('an equal table at number 6 is written at the open, with 7', () => {
  const { load, kept } = openRequest('wi10', stored, state, history);
  expect(load.rewrite).toEqual({ world: { ...currentSchema(stored) }, history: null });
  expect(load.rewrite!.world.schemaVersion).toBe(7);
  expect(kept.schemaVersion).toBe(7);
  expect(openRequest('wi10', load.rewrite!.world, state, history).load.rewrite).toBeNull();
});
test('a reader whose current version is 6 refuses the opened record', () => {
  const w = openRequest('wi10', stored, state, history).load.rewrite!.world;
  const r = migrate(w.params, w.schemaVersion, MIGRATIONS.slice(0, 5));
  expect(r.ok ? null : r.issues[0]!.message).toBe('cannot migrate from version 7 (current 6)');
});
```

  The rewrites for a `'prefix'` and an `'other'` table also hold 7 and migrated parameters. A rewrite for the number alone keeps the stored `fluidSim` as it is, missing included, as the prefix rewrite does today: a world from before the water simulation must still migrate its columns. `olderGeneratorRecord`, given a kept record at 5, returns 7 with migrated parameters. `modifyMode.test.ts`: the backup of a world opened at 6 says 7. The other pins move by one: `profiles` `[6, 5]` → `[7, 6]`, 7 → 8 twice; `presetFile` 6 → 7 at :94, :98, :416 and 7 / "(6)" → 8 / "(7)" at :213; `worldPage` :3213 from null to the record above.
- [ ] **Step 3: the fixtures.** `preset-v6.json`:

```json
{ "format": "wi10-preset", "schemaVersion": 6, "name": "Version 6 world", "profile": "default",
  "params": { "aquifer": { "lavaLevel": -48 }, "caves": { "cheese": { "offset": 0.45 } }, "springs": { "lava": { "tries": 12 } } } }
```
  `expected-v6.json` is `expected-v5.json` with exactly two leaves changed: `aquifer.lavaLevel` −48 and `springs.lava.tries` 12.
- [ ] **Step 4:** run the test files one by one (`npx vitest run --project unit test/unit/<file>`). FAIL: `currentSchema` is not exported; versions read 6.
- [ ] **Step 5: implement.** `openRequest` starts from `currentSchema(world)` and builds the tabled and the kept record from it. `olderGeneratorRecord` returns `currentSchema` of its result. `appliedRecord` and `createdRecord` already write `SCHEMA_VERSION`. `runLoad` (`src/workers/simHandler.ts:371`) needs no change: it writes `rewrite.world` whenever `rewrite` is not null, and re-encodes columns only for a table that is not a prefix. The master's §2.7 `worlds` line gains "or whose schema number is not today's", with its two pins.
- [ ] **Step 6: verify.** The six unit files, `npx vitest run --project integration test/integration/caveSavedWorld.test.ts`, then `npm run test:accept-schema` (its diff shows the number only) and `npx vitest run --project arch`. The three genKeys of Step 1 are equal; delete the scratch test. H for `test/metrics/params.metric.ts` on quick (`U4` loops over every older version, now with v6). Then Select (`impactMap.ts` selects everything, G included): `goldens.json` unchanged. **If a hash or a golden moves, change the code that reads the number there so that it no longer does. The number stays.**
- [ ] **Step 7: commit** `feat(saves): schema 7, written at every open (SP7e §12.1)`: the files above.

**Push:** with Task 28.

---

### Task 28: The save guard, by import, and the file's number

An imported world must say 7 as well. Today `readWiworld` keeps the file's number but writes today's state table, so the world would look current, get no rewrite at its open, and stay at 6 with obsidian in it (S §12.1).

**Files**
- Modify: `src/persist/wiworld.ts` (`WIWORLD_VERSION` :31, `readWiworld` :149 and its two version checks, the module comment)
- Test: `test/unit/wiworld.test.ts` (:155, :285-296, :373-425, :430-474)

**Interfaces**
- Consumes: `currentSchema(w: WorldRecord): WorldRecord` (`src/persist/saves.ts`, Task 27).
- Produces: `WIWORLD_VERSION = 2`; `WIWORLD_OLDEST = 1` (exported). A file whose version lies in `WIWORLD_OLDEST … WIWORLD_VERSION` is read; above: `'Made by a newer version of world-imaginer-voxel'`; below: `'The file is damaged'`. The layout of the file does not change.

- [ ] **Step 1: the failing tests**, with the file's helpers (`content(version, …)`, `importInto`, `refused`, `sourceDump`).

```ts
expect(WIWORLD_VERSION).toBe(2);
expect(WIWORLD_OLDEST).toBe(1);
// the export writes 2 at byte 4; the same content under version 1 imports to the same records
// version 3 → 'Made by a newer version of world-imaginer-voxel'; version 0 → 'The file is damaged'
test('an import writes schema 7, migrated parameters and today\'s table together', async () => {
  // the three cases of :373-425, whose headers hold schema 3, 4 and 5
  expect(stored.schemaVersion).toBe(7);
  expect(stored.params).toEqual(migrated);                   // migrate(header.params, header.schemaVersion).value
  expect(stored.stateTable).toEqual(todayStateTable());
  expect(migrate(stored.params, stored.schemaVersion, MIGRATIONS.slice(0, 5)).ok).toBe(false);
});
test('the rule of a build at version 1 calls today\'s file newer, not damaged', () => {
  const older = (version: number): string | null => (version > 1 ? 'newer' : version < 1 ? 'damaged' : null);   // 6f64dcac's two lines
  expect(older(new DataView(bytes.buffer, bytes.byteOffset).getUint32(4, true))).toBe('newer');
});
```

  The three "imports as stored" cases change their expectation as above. The case that refuses `content(2, …)` as newer uses 3. `wiworldHash` hashes the header, so "the hash of the imported world equals the exported one" stays true only for a source at schema 7: that case's source is raised to 7, and one line says why.
- [ ] **Step 2:** `npx vitest run --project unit test/unit/wiworld.test.ts`. FAIL: the version reads 1, the imported record keeps 3.
- [ ] **Step 3: implement.** The dump's world is `currentSchema({ …stored.world, name, stateTable: todayStateTable() })`, with the fields `readWiworld` sets today. `loadParams` still refuses a file whose parameters do not load, before this.
- [ ] **Step 4:** run it, PASS; `worldsMenu.test.ts` and `test/unit/saves.test.ts` too. Select.
- [ ] **Step 5: commit** `feat(saves): export files at version 2; an import writes schema 7 (SP7e §12.1)`: `src/persist/wiworld.ts`, `test/unit/wiworld.test.ts`.

**Push:** 27 and 28 together, block C's first push.

---

### Task 29: Obsidian

One full cube, `obsidian`, the last of the registry: type 57, state **65** (57 types and 65 states today, so ids 0-56 and 0-64). No existing id moves. The generator never places it (S §11).

**Files**
- Modify: `src/world/blocks/defs.ts` (end of `BLOCK_DEFS`, after `abyss_ash`), `src/world/blocks/index.ts` (`OBSIDIAN`, beside `STONE`), `src/world/blocks/tags.ts` (`REACTION_ROCK`), `src/textures/flatColors.ts` (`ENTRIES`), `src/ui/crossSection/voxelPalette.ts` (`VOXEL_COLORS`), `src/metrics/sp2aGoldens.ts` (`allGoldenKeys` :130, `computeAnyGolden` :134, the comment :3-6), `test/arch/rules/banned.ts` (`DET_FILES`, :22), `test/tools/uiSmoke.ts` (`PALETTE_SWATCHES` :863 and its comment), `test/harness/impactMap.ts` (`DATA_EDGES`), `test/harness/fileCost.ts`, `.github/scripts/unitShards.mjs`, the master (its metrics entry, line 166; "Banned APIs", 254; §2.2's palette line)
- Create: `src/metrics/sp7eGoldens.ts`, `test/unit/goldens.sp7e.test.ts`
- Locks: `test/stateIds.lock.json` (by `npm run test:accept-state-ids`), `test/goldens.json` (by G)
- Test: the files of Step 1

**Interfaces**
- Consumes: `REACTION_ROCK: Readonly<Uint8Array>` by type id (Task 10); `registryStatesDigest(reg, first, count)` (`src/metrics/sp3aGoldens.ts`).
- Produces: `OBSIDIAN` (65); `sp7eRegistryDigest(reg?): string` = `registryStatesDigest(reg, 65, 1)`; `sp7eGoldenKeys(): string[]` = `['sp7e.registry']`; `computeSp7eGolden(key: string): string`, which throws `/unknown golden/` for any other key. Follow `src/metrics/sp6bGoldens.ts`, its module-level aliases included.

- [ ] **Step 1: the failing tests.** `goldens.sp7e.test.ts`, on the pattern of `goldens.sp6b.test.ts`:

```ts
/** SP3a §6.4's byte stream for state 65, written out: name, 0, type u16, OPACITY 15, PASS 1, SHAPE 1, FULL_FACES 63,
 *  EMIT 0, CARVABLE 0, REPLACEABLE 0, COLLIDE 1, FLUID_MODE 0, TINT 0, SOUND stone 1, FACE_TEX 12 × 0. */
const BYTES = new Uint8Array([...ascii('obsidian'), 0, ...u16(57), 15, 1, 1, 63, 0, 0, 0, 1, 0, 0, 1, ...Array<number>(12).fill(0)]);
test('one SP7e key, last in allGoldenKeys: 69 goldens', () => {
  expect(sp7eGoldenKeys()).toEqual(['sp7e.registry']);
  expect(allGoldenKeys().slice(-1)).toEqual(['sp7e.registry']);
  expect(allGoldenKeys()).toHaveLength(69);
  for (const bad of ['sp7e.registry.x', 'sp7e.nope']) {
    expect(() => computeSp7eGolden(bad)).toThrow(/unknown golden/);
    expect(() => computeAnyGolden(bad)).toThrow(/unknown golden/);
  }
});
test('sp7e.registry is the digest of those bytes', () => {
  expect(sp7eRegistryDigest()).toBe(hex64(fnv1a64Bytes(BYTES)));
  expectGolden('sp7e.registry', computeAnyGolden('sp7e.registry'));
});
```

  The pins that move, each by one (find each symbol; the lines are today's):

| Test | What |
|---|---|
| `blockDefs` :71, 76, 77, 82, 92, 121-124, 211 | 57 types, 65 states → 58, 66; `OBSIDIAN` is 65; opacity 15, no emission, not carvable |
| `crossSectionVoxels` :74, 75, 129 | the palette's size; its colour equals the flat one |
| `meshGreedy` :428-430, `materials` :328, `meshFluid` :332-334 | `LOG_END_LAYER` 65 → 66, `LAVA_LAYER` 66 → 67 |
| `flatColors` :43, 97-102 | SP6b's seven are now `slice(-8, -1)` of the keys; 67 → 68 layers; `obsidian` is `[32, 16, 52]`; every pair of colours still ≥ 24 apart (its nearest is `abyss_stone`, 30) |
| `wiworld` :432 | "today's 65 keys" → 66 |
| `uiSmoke` :1262-1267 | 55 → 56 placeable types, `PALETTE_SWATCHES` 58 → 59 |
| `clipboardCodec` :145, 177, `blockTags` | read them; `blockTags`: obsidian is a full opaque cube like `stone`, and `REACTION_ROCK[57]` is 1 |
| golden counts 68 → 69, and negative slices of `allGoldenKeys()` one further from the end | `goldens.sp2a` :10; `sp3a` :34; `sp3b` :46-47; `sp3c` :49, 53-56; `sp3e` :47, 53-56; `sp6a` :46, 49-52; `sp6b` :53-59; `sp7a` :31, 34-37; `revealTable` :4, 74, 77 |

  Find the rest with `grep -rn "\b68\b" test/unit test/tools test/arch --include=*.ts` and change only counts of goldens.
- [ ] **Step 2:** run `goldens.sp7e`, `blockDefs` and `flatColors` one by one. FAIL: no such module; 57 types.
- [ ] **Step 3: implement.** `cube('obsidian', 'stone')` at the very end of `BLOCK_DEFS`. **(plan)** Not carvable: only `terrain()` blocks are, and no generator stage meets it. It opens and closes light as stone, by its opacity. `LOG_END_LAYER` and `LAVA_LAYER` follow `stateCount`: no edit there. **(plan)** It stays in the palette's `terrain` category, where an appended type lands. The new unit file goes to shard `liveness` (`unitShards.mjs`, pinned in `test/unit/shards.test.ts`), with `FILE_COST` 1 and `DATA_EDGES` `[GOLDENS]`. Master: the metrics entry and the "Banned APIs" list name `metrics/sp7eGoldens.ts`; the palette line counts 58 types and 66 states; their pins (`masterSpec.test.ts` :2790, :3554, :4002-4010) move with them.
- [ ] **Step 4:** `npm run test:accept-state-ids`; its diff is one line, `"obsidian": 65`.
- [ ] **Step 5: commit** `feat(blocks): obsidian, state 65 (SP7e §11)`: the paths of this task, by name, without `goldens.json`. Every changed test passes but one line: `expectGolden('sp7e.registry', …)`, whose key the file does not hold yet.
- [ ] **Step 6: the golden and the full selection.** `fileCost.ts` and `impactMap.ts` select everything: run every H and G line that Select prints. G records the new key. After it, `git diff HEAD -- test/goldens.json` shows **one entry added** (and the comma before it) and no other change. Commit it: `test(goldens): sp7e.registry (SP7e §11)`. Then Bun, under H: `npx --yes bun@1 test/tools/goldensJsc.ts` reads 69/69. If one of the 68 moves, STOP: it is a bug.

**Push:** alone, block C's second push. Full selection with G, in Node and Bun.

---

### Task 30: Lava in the classifier

The classifier (`src/sim/permanence.ts`) says whether generated water is endless ("permanent") or small ("finite"). Today it answers "finite" for all lava. It must answer for lava by the same rule R-A' (S §9.1): a pool is endless when it holds more than 1,000 voxels, or when it does not fit the 3 × 3 window of every column it occupies. A lava spring is always endless. The rest is small. Lava stays at rest in the game until Task 36.

**Files**
- Modify: `src/sim/permanence.ts` (`bodyPermanent` :240, `ruleOne`, `searchWork`, `searchRun` :751, `protoClass`, `classOf`, the module comment)
- Test: `test/unit/permanence.test.ts` (:201, :383-396, :489), `test/unit/fluidStep.test.ts` (the `voxelClass` cases, :334-349)

**Interfaces**
- Consumes: `PERMANENT_BODY_VOXELS` (1,000), `footprintFitsAxis`.
- Produces: `bodyPermanent(b: BodyFacts, type: number): boolean`: for `FLUID_LAVA` it ignores `b.joined`. No default: both callers name the type. `classOf` answers `CLASS_PERMANENT`, `CLASS_FINITE` or `CLASS_MISSING` for a voxel whose **proto** fluid is lava. A generated lava **flow** (no proto fluid) still answers finite here; Task 31 gives it its class.

- [ ] **Step 1: the failing tests.** `CHEESE` is `CAVE_KIND.cheese`: a non-zero cave byte marks a voxel of an aquifer pool ("tagged").

```ts
const lavaRow = (w: ReturnType<typeof fakeWorld>, xa: number, xb: number, y: number, z: number) => {
  for (let x = xa; x <= xb; x++) w.set(x, y, z, AIR, LAVA_SOURCE, CAVE_KIND.cheese);
  return w;
};
test('bodyPermanent: lava is never joined to open water', () => {
  const b = { joined: true, atBound: false, voxels: 1000, minX: 1, maxX: 30, minZ: 3, maxZ: 3 };
  expect([bodyPermanent(b, FLUID_WATER), bodyPermanent(b, FLUID_LAVA)]).toEqual([true, false]);
  expect(bodyPermanent({ ...b, voxels: 1001 }, FLUID_LAVA)).toBe(true);
  expect(bodyPermanent({ ...b, atBound: true }, FLUID_LAVA)).toBe(true);
  expect(bodyPermanent({ ...b, maxX: 31 }, FLUID_LAVA)).toBe(true);
});
test('a lava pool of 1,000 voxels that fits is small; of 1,001, endless', () => {
  const cube = () => { const w = fakeWorld(); for (let y = -60; y <= -51; y++) for (let z = 3; z <= 12; z++) lavaRow(w, 3, 12, y, z); return w; };
  expect(createPermanence(cube().inputs).classOf(3, -60, 3)).toBe(CLASS_FINITE);
  const q = createPermanence(lavaRow(cube(), 3, 3, -50, 3).inputs);
  expect([q.classOf(3, -60, 3), q.classOf(3, -50, 3)]).toEqual([CLASS_PERMANENT, CLASS_PERMANENT]);
});
test('a thin lava pool past the window is endless wherever it is touched', () => {
  const p = createPermanence(lavaRow(fakeWorld(), 1, 40, -55, 8).inputs);
  for (const x of [1, 20, 40]) expect(p.classOf(x, -55, 8), `x ${x}`).toBe(CLASS_PERMANENT);
});
test('lava that touches the sea is not joined to it, and joins no water', () => {
  const w = lavaRow(fakeWorld(), 5, 7, 40, 5).set(8, 40, 5, AIR, WATER_SOURCE);              // untagged water at sea corners
  expect(createPermanence(w.inputs).classOf(5, 40, 5)).toBe(CLASS_FINITE);
  const v = lavaRow(fakeWorld(), 5, 7, 40, 5).row(8, 60, 40, 5, true);                       // a long endless water tube
  const p = createPermanence(v.inputs);
  expect([p.classOf(7, 40, 5), p.classOf(8, 40, 5)]).toEqual([CLASS_FINITE, CLASS_PERMANENT]);
});
test('a lava spring is endless, one of two side by side too', () => {
  const w = fakeWorld().set(5, 40, 5, AIR, LAVA_SOURCE).set(6, 40, 5, AIR, LAVA_SOURCE);     // cave byte 0
  const p = createPermanence(w.inputs);
  expect([p.classOf(5, 40, 5), p.classOf(6, 40, 5)]).toEqual([CLASS_PERMANENT, CLASS_PERMANENT]);
});
test('a lava pool whose search meets a missing column waits', () => {
  const p = createPermanence(lavaRow(fakeWorld(), 5, 20, -55, 8).dropProto(1, 0).inputs);
  expect(p.classOf(5, -55, 8)).toBe(CLASS_MISSING);
  expect(p.lacked).toBe(colKey(1, 0));
});
```

  Changed: :201 ("lava is finite (D11)") becomes the spring case above plus a small tagged pool. :489 passes `FLUID_WATER`. :383-396 (lava is no path for water) keeps its water answer and its counts. **The check that water did not change:** every other expectation of the file, `stats` included, stays as it is, but where the case holds lava. `voxelClass`, on lava at a generated lava source: `0xA0` (bit 7) → finite whatever `classOf` says; the generated byte → `classOf`'s answer; another level → permanent.
- [ ] **Step 2:** `npx vitest run --project unit test/unit/permanence.test.ts`. FAIL: `classOf` answers finite for every lava voxel.
- [ ] **Step 3: implement.** Rule 1 for lava: cave byte 0 → permanent **(plan: only a spring places untagged lava; `springOutlet` refuses one of two adjacent springs, so it is not asked)**; else the class of its body. The body search stays **one per column, within the same budget** (`SAMPLE_VISITS`, `SECTION_VISITS`, `COLUMN_SCAN_VISITS`): its seeds are now the tagged voxels of either fluid, and a component walks standing proto fluid of its seed's own type only. `joined` is never set for lava. The tests that skip a section must not skip one that holds lava. `stats` counts both fluids. `openWater` keeps answering false for lava (:1254).
- [ ] **Step 4:** run both files, PASS. Select. H `npx vitest run --project metrics-quick test/metrics/fluidSim.metric.ts --maxWorkers=4`: `F1` and `F3` as before.
- [ ] **Step 5: commit** `feat(sim): lava has a class, by the rule of water (SP7e §9.1)`: the three paths.

**Push:** with 31-33.

---

### Task 31: The fluid type in the walk, the local rule and the wake set

Three pieces read "endless water only" today: the walk from a generated flow up to what feeds it, the local rule (what a voxel's endless neighbours offer it), and the set of voxels an edit wakes. Each takes the fluid's type. Lava's numbers are the generator's: a step of 2, last level 6, a search for a drop 2 blocks away, so levels 0, 2, 4, 6 and 3 blocks of reach on level ground (S §9.1, §9.3). They are **read** from `stepOf`, `lastLevelOf`, `searchOf` and `nextLevel` (`src/world/blocks/fluidRules.ts`), never typed again.

**Files**
- Modify: `src/sim/flowWalk.ts` (`createFlowWalk` :452, class `Walk`, the constants `LEVEL_1`, `LAST_CODE`, `MAX_STEPS`, `SQUARE`), `src/sim/localFlow.ts` (`createLocalFlow` :565, class `Flow`, `REACH`, `REACH_BESIDE`, `WAKE_REACH`, `wakeSet` :581), `src/sim/permanence.ts` (rule 2: `eachFlow`, `flowIn`, `ruleTwoScan`, `classOf`, the walk at :907), `src/sim/wake.ts` (`wakeBatch`, Task 8), `test/harness/protoWorld.ts` (`randomProtoWorld` :91)
- Test: `test/unit/localFlow.test.ts`, `test/unit/permanence.test.ts`, `test/unit/fluidStep.test.ts` (unchanged and green), `test/unit/settle.test.ts` (:653), `test/unit/wake.test.ts` (`wakeBatch`)

**Interfaces**
- Consumes: Task 30's classes; `wakeBatch(w: StepWorld, b: EditedVoxels, visit): number` (Task 8).
- Produces: `createFlowWalk(w: FlowWorld, type: number = FLUID_WATER): FlowWalk`; `createLocalFlow(w, kind, lack = () => {}, kindOf?, type: number = FLUID_WATER): LocalFlow`; `wakeSet(w, x, y, z, visit, type: number = FLUID_WATER): void`. `LocalFlow`'s methods keep their names; for lava they answer about lava. `wakeBatch` keeps its signature. It marks both fluids already (Task 8); now it also asks `wakeSet` with `FLUID_LAVA`, wherever it asks for water. A voxel may be visited more than once, and the return still counts the visits. `randomProtoWorld(seed, o: { lava?: boolean; water?: boolean } = {})`: `water: false` builds the default window and then clears its water to air, as `lava: false` does with lava.

A **value code** is 0 for a source, 1 for falling, 1 + k for flowing at level k, 9 for dry. So a lava step adds 2 to a code, and lava's codes are 0, 1, 3, 5, 7.

- [ ] **Step 1: the failing tests.**

```ts
// localFlow.test.ts
const lavaRule = (w: SimWorld): LocalFlow => createLocalFlow(engineWorld(w), (x, y, z) => classNow(w, x, y, z), undefined, undefined, FLUID_LAVA);

test('a lone lava source on a plane: the radius-3 diamond, levels 2, 4 and 6', () => {
  const w = plane().setFluid(0, 1, 0, LAVA_SOURCE);
  w.generate();
  const flow = lavaRule(w);
  let n = 0;
  for (let z = -16; z < 16; z++) for (let x = -16; x < 16; x++) {
    const m = Math.abs(x) + Math.abs(z);
    if (m <= 3) n++;
    if (m > 0) expect(flow.offer(x, 1, z), `${x},1,${z}`).toBe(m <= 3 ? 1 + 2 * m : FLUID_VALUE_DRY);
    if (m > 0 && m <= 3) expect(fluidAt(w, x, 1, z)).toBe(packFluid(FLUID_LAVA, 2 * m));
  }
  expect(n).toBe(25);
});
test('two standing lava sources make no third', () => {
  const w = plane().setFluid(0, 1, 0, LAVA_SOURCE).setFluid(2, 1, 0, LAVA_SOURCE);
  expect(lavaRule(w).offer(1, 1, 0)).toBe(3);
});
test('an offer of lava into water is dropped, and the water rule sees no lava', …);   // the water case of today with the types changed over
test('lava on 8 random windows, every third source small: the rule run from dry equals the settle with those withheld', () => {
  for (let seed = 1; seed <= 8; seed++) {
    const p = randomProtoWorld(seed, { water: false });
    const all = p.seeds();
    const small = new Set(all.filter((_, k) => k % 3 === 0));
    // the settle of `all` without `small`, and the world `w` with `classOf` finite on `small`, as in the water case above;
    // then rounds: a new `beginStep()`, `offer` at every passable voxel that holds no source, write packFluid of the code, until no value changes
    expect(differ, `window ${seed}`).toBe(0);
  }
});
// waking: today's 4,000 random worlds, run again with lava in place of water, flows at codes 1, 3 and 5, and `wakeSet(…, FLUID_LAVA)`
expect(seen.outside).toBe(0);
expect(seen.beyond1).toBeGreaterThan(0);          // with a reach of 1 block this lava would not be looked at
```

```ts
// permanence.test.ts, rule 2, on `createSimWorld` worlds with `generate()`
// a lava spring's fall and its spill: permanent; the flow out of a small tagged pool: finite; out of an endless one: permanent
// a generated lava flow that nothing feeds (its feeder lies past a window's edge): permanent, also beside water, because at a contact lava is the one that stays
// a column with a lava flow that is not in the reveal table: its water answers and `stats` are the same as without the lava
```
  `wake.test.ts`: a box beside a lava pool's bank wakes the sides of the lava within 2 blocks and of the water within 4. Two boxes in one batch, one beside each fluid: the **set** of voxels visited is the union of what the two boxes wake alone, and the return is the number of visits.
- [ ] **Step 2:** run the files one by one. FAIL: `createLocalFlow` takes no type; `offer` beside lava is dry.
- [ ] **Step 3: implement.** In `Walk` and `Flow` every "is it water" test, every `OFFERS(WATER, …)` and every `+ 1` on a code comes from the type. The reaches: the search reach is `searchOf(type)` (4; 2 for lava), `REACH` one more, `REACH_BESIDE` two more. Three rules are water's only: a new source between two sources; `besideContact` (an orphan of lava is always permanent); and lava's `offer` into a voxel that holds water is `FLUID_VALUE_DRY`. `createPermanence` keeps two walks, one per type. Its shortcut "every flow of this column is in the reveal table" is taken **per type**, since the table lists both.
- [ ] **Step 4:** run them, PASS, the water cases unedited. Select; the bench row `sim.classify` is read by its H line: no regression past its gate.
- [ ] **Step 5: commit** `feat(sim): the walk, the local rule and the wake set take the fluid (SP7e §9.1, §9.3)`: the paths by name.

**Push:** with 30, 32, 33.

---

### Task 32: Bit 7 on lava, and the endless mark

In a fluid byte, bits 0-3 are the level and the falling bit, bits 4-5 the type (water 1, lava 2), bit 6 a mark, bit 7 "small". Bit 7 is refused on lava today. It becomes legal. Bit 6 on **generated** lava means "a contact, water meets lava here". On **current** lava it will mean "endless here, where small lava was generated". So a contact is read from the generated byte only (S §9.5).

**Files**
- Modify: `src/world/blocks/fluid.ts` (`fluidFlagOk` :38, two new functions, the module comment on bits 6 and 7), `src/sim/edits.ts` (`editedValue` :394 and its doc comment), the comments that say "bit 7 on water only" in `src/persist/diffCodec.ts` (:339), `src/persist/saves.ts` (:403), `src/workers/protocol.ts` (:1006, :1160)
- Test: `test/unit/fluidFinite.test.ts` (:37-42), `diffCodec.test.ts` (:516), `saves.test.ts` (:325), `protocol.test.ts` (:1183, :1190), `simEdits.test.ts` (beside :1645)

**Interfaces** (`src/world/blocks/fluid.ts`)
- `fluidFlagOk(b: number): boolean`: true when bit 7 is clear, or the type is water **or lava**. Bit 7 with no fluid stays false.
- `isContact(generatedFluid: number): boolean`: lava with bit 6 set. Its argument is always the generated byte.
- `endlessLavaByte(code: number, generated: number, generatedClass: number): number`: the byte endless lava writes for value code `code` (0 source, 1 falling, 1 + k level k) into a voxel whose generated **fluid byte** is `generated`. **(plan)** −1 when `generated` is lava and `generatedClass` is `CLASS_MISSING` (−1): the caller waits, as water does. The class codes live in `src/sim/flowWalk.ts:36` (`CLASS_FINITE` 0, `CLASS_PERMANENT` 1, `CLASS_MISSING` −1) and `src/world/` must not import `src/sim/`: compare with 0 and −1, say so in the comment. The test below uses the named codes, so it fails if they ever part.

- [ ] **Step 1: the failing tests.**

```ts
// fluidFinite.test.ts
expect([0x93, 0x13, 0, 0xA0, 0xA2].map(fluidFlagOk)).toEqual([true, true, true, true, true]);
expect([0x80, 0xB0].map(fluidFlagOk)).toEqual([false, false]);
expect([0x20, 0x60, 0x62, 0x50, 0].map(isContact)).toEqual([false, true, true, false, false]);
test('endlessLavaByte', () => {
  // generated lava, endless: bits 0-5 equal → the generated byte itself, contact mark included
  expect(endlessLavaByte(3, 0x22, CLASS_PERMANENT)).toBe(0x22);
  expect(endlessLavaByte(3, 0x62, CLASS_PERMANENT)).toBe(0x62);
  // endless, another level: bit 6 clear
  expect(endlessLavaByte(5, 0x62, CLASS_PERMANENT)).toBe(0x24);
  // generated lava, small: bit 6 opposite to the generated byte's, at any level
  expect(endlessLavaByte(3, 0x22, CLASS_FINITE)).toBe(0x62);
  expect(endlessLavaByte(3, 0x62, CLASS_FINITE)).toBe(0x22);
  expect(endlessLavaByte(5, 0x22, CLASS_FINITE)).toBe(0x64);
  // no lava generated there: bit 6 clear, the class not read
  expect(endlessLavaByte(0, 0, CLASS_MISSING)).toBe(0x20);
  expect(endlessLavaByte(1, 0x10, CLASS_FINITE)).toBe(packFluid(FLUID_LAVA, 0, true));
  expect(endlessLavaByte(3, 0x22, CLASS_MISSING)).toBe(-1);
});
// simEdits.test.ts, on the store
test('a contact voxel rewritten by endless lava keeps no entry', () => {
  expect(entryFor((AIR << 8) | endlessLavaByte(3, 0x62, CLASS_PERMANENT), (AIR << 8) | 0x62, false)).toBe(NO_ENTRY);
});
test('pasted lava (`still`) is written small; over the same lava byte it keeps the voxel\'s byte', () => {
  // into air: AIR << 8 | 0x20 → 0xA0; a copied contact byte 0x60 → 0xA0; onto a voxel holding 0x20 or 0x60 with the same bits 0-5: unchanged
});
test('the lava bucket (a `looseFluid` set) still writes 0x20', …);
```

  `diffCodec`: a column with `0xA0` round-trips, `0x80` is still refused with `'has bit 7 set'`. `saves`: the step with `0xA0` is kept, `dropped` 0. `protocol`: the edits and the `copied` reply with `0xA0` pass, with `0x80` do not. Their titles say "on water and lava".
- [ ] **Step 2:** run the five files one by one. FAIL: `fluidFlagOk(0xA0)` is false; `isContact` is not exported.
- [ ] **Step 3: implement.** `editedValue`: a `still` set whose fluid is water **or lava** is written with bit 7 set and bit 6 clear, unless its bits 0-5 equal the current ones, which keeps the current byte. The lava bucket stays as it is until Task 43. Nothing else in the game writes bit 7 on lava yet.
- [ ] **Step 4:** run them, PASS; `mapFluid`-like readers need no change, since `fluidLevel`, `fluidType` and `surfaceHeight` ignore bits 6 and 7 (`fluidFinite.test.ts`' first cases, extended to lava bytes, prove it). Select.
- [ ] **Step 5: commit** `feat(sim): small lava in the byte, and the endless mark (SP7e §9.5)`: the paths by name.

**Push:** with 30, 31, 33.

---

### Task 33: `A2.permanenceLava`

A new gated figure: over the generated regions of the caves metric, how many lava voxels the sim classes otherwise than an independent reference does. Bound 0. The reference shares no code with `src/sim/permanence.ts` or `src/sim/flowWalk.ts` (S §15).

**Files**
- Modify: `test/harness/permanenceRef.ts` (`PermanenceRegionCounts`, `PermanenceReference`, `permanenceReference`, `permanentFlowCodes`, `permanenceRegionCounts`, `permanenceParts`), `test/harness/caveRegionWorker.ts` (`measurePermanence` :695), `test/metrics/caves.metric.ts` (after `A2.farSeaCave`, :1172; the header, :96), `test/thresholds.ts` (the `A2` row, :217), the spec's threshold log
- Locks: `test/thresholds.lock.json` (by `npm run test:accept-thresholds`)
- Test: `test/unit/water.test.ts` (:707), `test/unit/cavesMetric.test.ts` (:1480, :1751), `test/unit/cavesBiomes.test.ts`

**Interfaces**
- Consumes: Tasks 30 and 31 through `createPermanence(...).classOf`.
- Produces: `permanenceReference(view, interior, springs, ctx)` keeps its signature and also names the small proto lava. `permanentFlowCodes(view, ref, fl, type: number = FLUID_WATER)`. `PermanenceRegionCounts` gains `lava: [n, mismatch]` (standing lava and lava flows together) and `lavaMissing: number`. `permanenceParts(rs)` gains `permanenceLava: number` = the mismatches plus the missing ones, summed; NaN over regions with no lava. Water's fields, its `components…` figures included, keep their values.
- Row: `permanenceLava: { max: 0, activeFrom: 'SP7e', tiers: ['quick', 'full'] }`.

- [ ] **Step 1: the failing tests.** In `water.test.ts`, on hand-made views as its neighbours build them: a tagged lava pool of 1,000 voxels in one window is in the reference's small set, one of 1,001 is not; a row 40 long is not; one that touches the sea is; a lava spring never is, nor either of two side by side; the flow out of the small pool is small, and out of the spring endless. In `cavesMetric.test.ts` the list of calls gains `'A2:permanenceLava:A2.permanenceLava'` after `'A2:farSeaCaveShare:A2.farSeaCave'`; at :1751, `got.permanence!.lava[0]` is a finite number, and `lavaMissing` is 0. In `cavesBiomes.test.ts`: the biomes group is the one whose quick run gates the part.

```ts
// permanenceParts, on two made-up regions
expect(permanenceParts([{ ...zero, lava: [10, 0], lavaMissing: 0 }, { ...zero, lava: [5, 2], lavaMissing: 1 }]).permanenceLava).toBe(3);
expect(permanenceParts([{ ...zero, lava: [0, 0], lavaMissing: 0 }]).permanenceLava).toBeNaN();
```
- [ ] **Step 2:** run `water.test.ts`. FAIL: the reference holds no lava. (`cavesMetric.test.ts` runs under H with 2 workers.)
- [ ] **Step 3: the reference.** Bodies of standing **tagged** lava, 6-connected over the whole view: small when at most 1,000 voxels and inside the 3 × 3 columns round every column it occupies; else endless. Untagged lava is a spring: endless. Never "joined to open water". Flows: the voxels that `sparseSettle(FLUID_LAVA, …)` reaches from the endless sources alone (`openSources(…).lava`) are endless; a lava flow it does not reach is small. A body cut by the view's edge is counted as water's is today.
- [ ] **Step 4: the metric.** One more call, called only where it is gated, as `A5.lavaFalls` is **(plan)**:

```ts
if (TIER === 'full' || (TIER === 'quick' && RUN_GROUPS.includes('biomes'))) {
  metricTest('A2', ['permanenceLava'], async () => { … }, 900_000, { outName: 'A2.permanenceLava' });
}
```
  Its record also holds `n` and `missing` per region. `measurePermanence` asks `classOf` for every interior voxel that holds lava, after the water, on the same classifier.
- [ ] **Step 5: the row and its lock.** Add the row with a comment, one line in the spec's last section, `## Threshold log` (Task 1 opened it): `- <date> — SP7e Task 33: A2.permanenceLava is new, max 0, quick (the biomes group) and full.` Then `npm run test:accept-thresholds`; its diff is this row.
- [ ] **Step 6: run.** H with `METRICS_CAVE_GROUPS=biomes`: `npx vitest run --project metrics-quick test/metrics/caves.metric.ts --maxWorkers=2`; then the full tier for the three groups, one at a time (`--project metrics-full`). `permanenceLava` 0 and `n` above 0 in each; water's four parts 0. A mismatch is a bug in one of the two sides: find which, by hand, on the region's `examples`. Select.
- [ ] **Step 7: commit** `test(a2): lava's class against the reference, permanenceLava 0 (SP7e §15)`: the paths by name.

**Push:** 30-33 together, block C's third push. Then read the time of CI's `caves-biomes-edit` job (246 s on record, budget 300) into the task's report. Over 300 s: STOP, S §16.1's levers go to the controller.

---

### Task 34: The clock's base of 30

Lava will act on every sixth water step only. A save must keep that phase. Today a saved tick's offset counts from the last multiple of 5; it will count from the last multiple of 30 (S §9.2). A load starts at tick 0, which is a multiple of 30, so the same offsets put every voxel on the same phase. To not make anything wait longer, the clock then jumps forward over ticks in which nothing is due.

**Files**
- Modify: `src/sim/simLimits.ts` (`CLOCK_BASE_TICKS`), `src/sim/fluidSim.ts` (`ticksOf` :1991, `loadTicks` :2037, `setDisc` :1915, the module comment's "The queue" and "The trailer"), `src/workers/simHandler.ts` (comments at :138, :508, :838), `test/harness/simScenarios.ts` (`gridOf` in `runDt1SimReloaded`, :1774, and the comments :1601, :1766-1803), the master's §2.7 and §4.11 ("counted from the last grid tick")
- Create: `test/unit/lavaClock.test.ts` (shard `liveness`, a `FILE_COST` entry of 1, `test/unit/shards.test.ts`)
- Test: `test/unit/fluidSim.test.ts`, `simHandler.test.ts`, `localFlow.test.ts` (:380-401), `evaporation.test.ts` (Task 19), `test/arch/masterSpec.test.ts` (:5428, :5529, :5531)

**Interfaces**
- Consumes: `FluidSim.skipTo(tick: number): void` (Task 18: moves `simTick` forward without running; throws with a step open, going back, or with anything due at or before `tick`); `nextTimer(): number` (−1 for none, Task 17); timers in `ticksOf` and `loadTicks` with `TICK_TIMER = 0x20000` (Task 19).
- Produces: `CLOCK_BASE_TICKS = 30`. An offset is counted from `simTick − simTick % 30`, for ticks and timers alike. After the **first** `setDisc` of an engine that loaded something, `simTick` is the last multiple of 5 before the first thing due.

- [ ] **Step 1: the failing tests**, `lavaClock.test.ts`, with small copies of `fluidSim.test.ts`' `simOf` and `cellsWorld`. A and B are two cells whose evaluation writes once (its log gives the tick).

```ts
test.each([
  // save at, A due, B due, offsets saved, simTick after the reload's first setDisc, the ticks the reloaded engine writes at
  [3, 5, 43, [5, 43], 0, [5, 43]],
  [17, 20, 57, [20, 57], 15, [20, 57]],
  [31, 35, 71, [5, 41], 0, [5, 41]],
  [59, 60, 99, [30, 69], 25, [30, 69]],
])('a save at tick %i keeps every tick\'s phase', (save, dueA, dueB, offsets, start, writes) => {
  // engine 1: setDisc(0, 0, 2); `save` empty ticks; schedule(A, dueA − save), schedule(B, dueB − save); saved = ticksOf(0, 0)
  expect(saved.map((t) => t.dueOffset)).toEqual(offsets);           // A before B: choose the cells so
  // engine 2: loadTicks, then setDisc(0, 0, 2)
  expect(r.simTick).toBe(start);
  // run it to rest
  expect(log.map((e) => e.tick)).toEqual(writes);
  expect(writes.map((t) => t % 30)).toEqual([dueA % 30, dueB % 30]);
});
test('an older save\'s offsets, counted from a multiple of 5, run as they did', …);   // offsets 5 and 8 loaded: evaluated at ticks 5 and 8
test('a timer counts as due: with one timer at offset 640 and nothing else, the clock goes to 635', …);
test('nothing due: simTick stays 0; a second setDisc never moves the clock; an engine that loaded nothing never skips', …);
test('a tick parked outside the disc keeps its raw delay and does not hold the clock', …);   // its column enters later: due at simTick + delay
test('an offset of 0 (parked at its pop) is due at once: no skip', …);
```
- [ ] **Step 2:** `npx vitest run --project unit test/unit/lavaClock.test.ts`. FAIL: the offsets at tick 17 read 5 and 42.
- [ ] **Step 3: implement.** The two bases use `CLOCK_BASE_TICKS`. At the end of the first `setDisc`, only if `loadTicks` put something in before: `first` = the least of the heap's next due tick and `nextTimer()`; `target = 5 · (⌈first / 5⌉ − 1)`; when `target > simTick`, `skipTo(target)`. So due 18 → 15, 20 → 15, 30 → 25. What the engine keeps per step (`dueIn`, `lateN`, `lateIn`, `roomFrom`) must read after the skip as if `tick` had passed those steps. Parked ticks keep their raw delays, as today.
- [ ] **Step 4: the tests that assume a base of 5.** No behaviour is loosened: only the base, the number of empty ticks replayed and the expected offsets change.

| Where | Change |
|---|---|
| `fluidSim.test.ts` :424-453 | the base of a save at 1 … 22 is 0; the reloaded engine starts after its skip |
| :1255-1289, :1291-1316, :1452-1487 | offsets read from 0 while the tick is under 30 |
| :1489-1530, :1639-1683 | saves at 200 and 100 … 104: bases 180 and 90; the empty ticks replayed are `save % 30` (no `setDisc`: no skip) |
| `phased`, :1546-1570 | `s % 30`; the records are kept by simulated tick, not by count, because a reloaded engine may start past the save's tick; the ticks it skips are not compared |
| :1572-1637, :2417-2445 | the offsets in their expectations |
| `simHandler.test.ts` :1157, :1740, :2149, :2385, :2475 | the same |
| `localFlow.test.ts` :380-401 | its reload's base |
| `evaporation.test.ts`, Task 19's 'a save and a reload half-way through a film equals no reload' | `base = save - (save % CLOCK_BASE_TICKS)`, and the replay becomes `while (base + sim.simTick < save) sim.tick();`, because the clock may start past the save's tick; the three answers stay 805 |
| `simScenarios.ts` `gridOf` | `% CLOCK_BASE_TICKS`; `dt1Engine` sets the disc before the load, so it does not skip: it replays 20 ticks at `reloadAt` 200 |
- [ ] **Step 5:** run them one by one, PASS. H: `npx vitest run --project metrics-quick test/metrics/dt1Sim.metric.ts --maxWorkers=4` reads `DT1` 0. The master's two sentences say "counted from the last multiple of 30", with their pins. Select.
- [ ] **Step 6: commit** `feat(sim): saved ticks count from multiples of 30 (SP7e §9.2)`: the paths by name.

**Push:** with Task 35.

---

### Task 35: Lava's steps

Water acts in steps of 5 ticks, 256 voxels a tick, so 1,280 places a step. Every sixth step is lava's: ticks 30-34, 60-64 and so on. When a step is full, water's left-over work moves to the next step with room. Lava's must move to the next **lava** step with room, where it can act (S §9.2). This task teaches the queue that. Lava itself still changes nothing.

**Files**
- Modify: `src/sim/fluidSim.ts` (beside `waterStepDelay` :296; `Engine`: `placeDue` :1575, `push` :1641, `enqueue` :1689, `setDisc` :1915, `ticksOf` :1991, `loadTicks` :2037, `schedule` :2106, `deferDue` :2143, `tick` :2192; the interface `FluidSim`; `FluidSimOptions` :2516; the module comment)
- Modify: `src/persist/diffCodec.ts` (beside `TICK_AGE_SHIFT`; the module comment's trailer line)
- Test: `test/unit/lavaClock.test.ts`, `test/unit/diffCodec.test.ts`

**Interfaces**
- Consumes: Task 24's `deferDue`, which places leftovers in the order of the step they first asked for, its `tickAge` and its side map of the ages just loaded; Task 34's base; `encodeColumnSections`, `decodeColumnDiff` (any u32, in ascending order).
- Produces: `isLavaTick(t: number): boolean` (`t % 30 < 5`); `lavaStepDelay(t: number): number` (`30 − t % 30`); both exported, the only places that know the 6. `schedule(x, y, z, delay?: number, turn?: 'any' | 'lava')` (the union is written in place; Task 36 names it `Turn`): with `'lava'` and no delay, `lavaStepDelay(simTick)`. `FluidSimOptions.onEvaluate?: (tick: number, x: number, y: number, z: number) => void`, called just before each evaluation, for tests. In `diffCodec.ts`: `TICK_LAVA_TURN = 0x80000000`, bit 31 of a tick's `packedPos`, which is `((index | (age << 18)) >>> 0) + TICK_LAVA_TURN` for a voxel whose turn is `'lava'`.

**The rules of a turn (plan)**
- A pending voxel has a turn, `'any'` unless it was scheduled `'lava'`. A `'lava'` request on a voxel already pending as `'any'` leaves it `'any'`; an `'any'` request turns a `'lava'` one into `'any'`. So a check for water is never delayed.
- A `'lava'` voxel is placed only in a step that `isLavaTick` names, the first with room, and keeps the step it first asked for. Looking for that room must not move `roomFrom`, which water uses.
- A leftover at a step's last tick follows the same rule, even when the next water step has room.
- **The turn is saved (plan: S §9.7 does not say so; Task 56 adds it).** A step can hold more than its 1,280 places, because a request with a delay of its own, or a refused commit, asks for no room. Its lava left-overs go to the next lava step. If the save forgot the turn, a reloaded engine would send them to the next water step, and the reload would not equal the run without one. An older save reads 0, `'any'`. A timer's record never has the bit.
- Parking gives `'any'`, saved or not, as it drops the age. The first `setDisc` after a load gives a loaded tick its turn back, from the same side map as its age.

- [ ] **Step 1: the failing tests.**

```ts
test('the two clock functions', () => {
  expect([0, 4, 5, 29, 30, 34, 35, 60].map(isLavaTick)).toEqual([true, true, false, false, true, true, false, true]);
  expect([0, 1, 29, 30, 31, 59].map(lavaStepDelay)).toEqual([30, 29, 1, 30, 29, 1]);
});
/** 48 × 16 × 48 of stone with a layer of lava sources at y 1; the first `n` of them. */
test('1,500 lava voxels alone: 1,280 in one lava step, 220 in the next', () => {
  for (const [x, y, z] of lava(1500)) sim.schedule(x, y, z, 30, 'lava');
  for (let t = 0; t < 100; t++) sim.tick();
  expect(perTick(seen)).toEqual([[30, 256], [31, 256], [32, 256], [33, 256], [34, 256], [60, 220]]);
  expect(new Set(seen.map((e) => e.key)).size).toBe(1500);
});
test('what waited longest goes first', () => {
  // 1,400 asked at tick 0 and 100 others asked at tick 31, all without a delay: at tick 60 the 120 left over come first
  expect(seen.filter((e) => e.tick === 60).slice(0, 120).every((e) => first.has(e.key))).toBe(true);
});
test('beside a flood that holds the cap', () => {
  // 10,000 stone voxels scheduled at tick 0 ('any'), and the 1,500 lava voxels as above
  const L = seen.filter((e) => isLavaKey(e.key));
  expect(L).toHaveLength(1500);
  expect(L.every((e) => isLavaTick(e.tick))).toBe(true);
  expect(Math.max(...perTick(seen).map(([, n]) => n))).toBe(256);
  expect(seen).toHaveLength(11_500);
  expect(Math.max(...L.map((e) => e.tick))).toBeLessThanOrEqual(94);
});
test('an \'any\' request takes a waiting lava voxel to the water step; a \'lava\' one never delays an \'any\'', …);   // evaluated at tick 5 in both orders
test('a lava voxel saved at tick 31 reads offset 30 and bit 31, and is evaluated at tick 30 of the reloaded engine', …);
test('a tick that parks drops its turn: its record has bit 31 clear', …);
/** Lava's first evaluation after an over-full step, with a save and a reload at tick `save` (−1: none). */
test.each([45, 62])('a save at tick %i: left-over lava waits for lava\'s step as without a reload', (save) => {
  // `seenWith(save)`: 1,500 lava voxels with schedule(x, y, z, 60, 'lava') at tick 0, so step 60 holds more than its 1,280
  // places; 1,000 stone voxels scheduled 'any' at tick 0 and again (no delay) after each tick that evaluated them; to tick 130.
  // The save: closeStep(), every column's ticksOf through encodeColumnSections and decodeColumnDiff, a new engine,
  // loadTicks, setDisc; base = save - save % 30; then `while (base + sim.simTick < save) sim.tick();`.
  // It answers [base + tick, "x,y,z"] for every evaluation, in order.
  const whole = seenWith(-1);
  expect(seenWith(save)).toEqual(whole);
  const L = whole.filter(([, key]) => isLavaKey(key));
  expect(L).toHaveLength(1500);
  expect(L.every(([tick]) => isLavaTick(tick))).toBe(true);
  expect(L.filter(([tick]) => tick >= 90).length, 'left over by the full step').toBeGreaterThan(0);
});
```
  Without the bit the second case fails: after the reload the lava left over by step 60 runs at tick 65. In `diffCodec.test.ts`: `TICK_LAVA_TURN === 0x80000000`; a trailer with a plain tick, a timer, a tick of age 8,191 and one with the turn and an age round-trips in ascending order, no `packedPos` negative.
- [ ] **Step 2:** `npx vitest run --project unit test/unit/lavaClock.test.ts`. FAIL: `isLavaTick` is not exported.
- [ ] **Step 3: implement.** One flag per queue slot, cleared when the slot is freed. `requeue`, `deferDue` and the store-full retries keep a voxel's turn; `ticksOf` writes it and `loadTicks` reads it. Every reader of a saved tick masks: the index with `TICK_INDEX_MASK`, the age with `tickAge`. The stepper's own `schedule` callback stays without a turn until Task 36.
- [ ] **Step 4:** run both files, PASS; then `fluidSim.test.ts` and `simHandler.test.ts` unedited since Task 34, PASS. Select. `node test/tools/laptopParts.ts L1` (not under H: the tool takes the lock itself, and checks its own conditions): `sim.tick` p95 within 4 ms and 1.3 × the baseline (1.393 ms).
- [ ] **Step 5: commit** `feat(sim): lava's own steps in the queue (SP7e §9.2)`: `src/sim/fluidSim.ts`, `src/persist/diffCodec.ts`, `test/unit/lavaClock.test.ts`, `test/unit/diffCodec.test.ts`.

**Push:** 34 and 35 together, block C's fourth push.

---

### Task 36: Endless lava flows

Spec: S §9.3, S §9.2. Lava is one of two fluids: a voxel value is `v = state << 8 | fluid`. The fluid byte holds the level in bits 0-2, "falling" in bit 3, the type in bits 4-5 (1 water, 2 lava), and in bit 7 "small". Lava with bit 7 clear that sources feed is *endless*. Until now the sim ignores lava. This task makes endless lava flow, fall and recede. Small lava does not move yet (Task 37) and nothing hardens yet (Task 39): water is a wall to lava here.

**Rules to build (S §9.3, S §9.2)**
- Endless lava follows the local rule with lava's numbers: levels 0, 2, 4, 6 (8/8, 6/8, 4/8, 2/8), 3 blocks of reach on level ground, counted again after each fall, a search for a drop 2 blocks away. Two lava sources never make a third.
- Lava acts only on lava's steps: ticks 30-34, 60-64, … (`isLavaTick`). On any other step a lava voxel, or a dry voxel lava is offered to, is scheduled again for lava's next step.
- Endless lava replaces small lava when it brings at least as much. What was there is counted in `absorbedLava`.

**Files:**
- Create: `src/sim/lavaStep.ts`, `test/unit/lavaStep.test.ts`, `test/harness/lavaScenarios.ts`
- Modify: `src/sim/flowWalk.ts` (takes `finiteCode`)
- Modify: `src/sim/fluidSim.ts`: the module comment (its paragraph that says lava is never scheduled or written), `StepperOptions` unchanged, `Stepper` (interface), `class Step` (`constructor`, `beginTick`, `isFlow`, `put`, `step`), `FluidSim` (interface), `class Engine` (constructor's `scheduleNext`, `tick`, `endStep`, the `absorbed` getter's place)
- Modify: `test/harness/simWorld.ts` `runRounds` (:502)
- Modify: `.github/scripts/unitShards.mjs` (`lavaStep` into `liveness`), `test/unit/shards.test.ts` (its pin), `test/harness/fileCost.ts` (a cost for the file, from its measured time)
- Test: `test/unit/lavaStep.test.ts`, `test/unit/fluidStep.test.ts` (:992)

**Interfaces:**
- Consumes: `createLocalFlow(w, kind, lack?, kindOf?, type)` and `wakeSet(w, x, y, z, visit, type)` (`src/sim/localFlow.ts`, typed by Task 31); `endlessLavaByte(code: number, generated: number, generatedClass: number): number` (`src/world/blocks/fluid.ts`, Task 32); `withFluid(value: number, fluid: number): number` (`fluidRules.ts`, Task 15: a torch's state becomes air); `isLavaTick(t: number): boolean`, `schedule(x, y, z, delay?, turn?: 'any' | 'lava')` (Task 35); the types `StepWorld`, `ClassOf` (`fluidSim.ts`); `codeOf` (`flowWalk.ts`) and `finiteCode(b: number): number`, which moves from `fluidSim.ts` (:333) to `flowWalk.ts` beside it, with a re-export in `fluidSim.ts` **(plan)**; `standingProto` (`simReader.ts:67`); `volumeOf`, `packFluid`.
- Produces, in `src/sim/lavaStep.ts` (it imports from `fluidSim.ts` types only, so there is no import cycle at run time):

```ts
export const LAVA_DONE = 0;
/** Schedule the voxel for lava's next step. */
export const LAVA_AGAIN = 1;
/** Data is missing: the voxel waits asleep for it. */
export const LAVA_ASLEEP = 2;
export type Turn = 'any' | 'lava';
export interface LavaHooks {
  /** Writes `value` and schedules the voxel, its 6 neighbours and what the change wakes. */
  put(x: number, y: number, z: number, value: number): void;
  /** The class of the generated fluid; a missing one names its column in `lacks`. */
  readonly classOf: ClassOf;
  /** The class of value v at (x, y, z); a missing one names its column in `lacks`. */
  classAt(v: number, x: number, y: number, z: number): number;
  /** The local rule for lava, over the step's start. */
  readonly flow: LocalFlow;
  readonly lacks: number[];
  /** Schedules a voxel; `next` is the value a probe found for it. */
  wake(x: number, y: number, z: number, turn: Turn, next?: number): void;
  absorb(eighths: number): void;
}
export interface LavaStep {
  /** The value the last `step` gave its voxel by the endless rule; −1 while a class is missing. */
  readonly next: number;
  step(x: number, y: number, z: number, lavaTurn: boolean): number;
}
export function createLavaStep(w: StepWorld, h: LavaHooks): LavaStep;
```
- Produces, in `fluidSim.ts`: `Stepper.beginTick(start: StartView, lavaTurn: boolean = false): void`; `Stepper.step(x, y, z, schedule: (x: number, y: number, z: number, turn?: Turn) => void): boolean`; `Stepper.absorbedLava: number`; `FluidSim.absorbedLava: number`.
- Produces, in `test/harness/lavaScenarios.ts`: `lavaByte(level: number, falling = false, small = false): number`; `lavaHill(): SimWorld`; `lavaBreakAndPlug(): SimScenario`; `endlessPlane(): SimScenario`; and three helpers the later tests use: `rest(sim: FluidSim, max = 2000): void` (ticks until `pendingCount()` is 0; throws past `max` ticks), `voxels(box: ScenarioBox): Generator<[number, number, number]>` (x fastest, then z, then y), `band(w: SimWorld)` = `voxels(bandOf(w))` (`bandOf` is in `simScenarios.ts`).

- [ ] **Step 1: The scenarios.** In `test/harness/lavaScenarios.ts`:

```ts
export const lavaByte = (level: number, falling = false, small = false): number => packFluid(FLUID_LAVA, level, falling, false, small);
/** A stone floor (y ≤ 0); a hill x ≤ −1, y 1 … 4; a bank block column at x 0, y 3 … 4, with nothing under it; an endless pool of 9 sources at y 3. */
export function lavaHill(): SimWorld {
  const w = createSimWorld({ x0: -16, y0: -4, z0: -16, w: 32, h: 24, d: 32 }, (y) => (y <= 0 ? STONE : AIR));
  for (let z = -16; z < 16; z++) {
    for (let y = 1; y <= 4; y++) for (let x = -16; x <= -1; x++) w.setBlock(x, y, z, STONE);
    for (let y = 3; y <= 4; y++) w.setBlock(0, y, z, STONE);
  }
  for (let z = -1; z <= 1; z++) for (let x = -3; x <= -1; x++) w.setBlock(x, 3, z, AIR).setFluid(x, 3, z, LAVA_SOURCE);
  w.generate();
  return w;
}
```
`lavaBreakAndPlug()` is `lavaHill()` with two edit steps, both clicks (`looseFluid: true`): break the bank block (0, 3, 0) (`value: AIR << 8`, `expect: STONE << 8`), then put the stone back (`value: STONE << 8`, `expect: (AIR << 8) | lavaByte(2)`). `endlessPlane()` is the bare floor with one `LAVA_SOURCE` at (0, 1, 0), `generate()`, `clearFlows()`, `seeds: [[0, 1, 0]]`. Both have `meta.box` the world's whole band (`bandOf`). `SimWorld.classOf` answers `CLASS_PERMANENT` by default, so this lava is endless.

- [ ] **Step 2: The failing tests**, in `test/unit/lavaStep.test.ts`. Edits go through `applyScenarioEdit(world, sim, e)`.

```ts
test('a block broken in an endless pool\'s bank: 6/8 in the hole at 1.5 s, two blocks down 3 s later, 3 blocks out 4.5 s after that; plugged, dry with no entry left (S §9.3)', () => {
  const s = lavaBreakAndPlug();
  const w = s.world;
  const log: TickLogEntry[] = [];
  const sim = createScenarioSim(s, (tick, x, y, z, before, after) => { log.push({ tick, x, y, z, before, after }); });
  const at = (x: number, y: number, z: number): number | undefined => log.find((e) => e.x === x && e.y === y && e.z === z)?.tick;
  applyScenarioEdit(w, sim, s.edits[0]![0]!);
  rest(sim);
  expect([at(0, 3, 0), at(0, 2, 0), at(0, 1, 0), at(1, 1, 0), at(2, 1, 0), at(3, 1, 0)]).toEqual([30, 60, 90, 120, 150, 180]);
  const byte = (x: number, y: number, z: number): number => w.value(x, y, z) & 0xFF;
  expect([byte(0, 3, 0), byte(0, 2, 0), byte(0, 1, 0), byte(1, 1, 0), byte(2, 1, 0), byte(3, 1, 0), byte(4, 1, 0)])
    .toEqual([lavaByte(2), lavaByte(0, true), lavaByte(0, true), lavaByte(2), lavaByte(4), lavaByte(6), NO_FLUID]);
  // Its steady state is the one the generator would have made with the hole open.
  const ref = lavaHill();
  ref.setBlock(0, 3, 0, AIR);
  ref.generate();
  for (const [x, y, z] of band(w)) expect(w.value(x, y, z), `${x},${y},${z}`).toBe(ref.generated(x, y, z));
  // Plugged: one level each lava step, and nothing is left.
  const plugged = sim.simTick;
  applyScenarioEdit(w, sim, s.edits[1]![0]!);
  rest(sim);
  expect(log.at(-1)!.tick - plugged).toBeLessThanOrEqual(240);
  for (const [x, y, z] of band(w)) expect(w.entry(x, y, z), `${x},${y},${z}`).toBe(NO_ENTRY);
  expect(sim.absorbedLava).toBe(0);
});
```
(240 ticks **(plan)**: the spec says "about 10 s", 200 ticks, and the plug may wait up to one lava step first.) And these:
- `'a lone endless source on a plane: 25 voxels, levels 0, 2, 4, 6, each as generated, all written on lava\'s ticks'`: run `endlessPlane()` with `runScenario(s, 2000)`; `atRest` true; every voxel equals its generated value; 25 voxels hold lava; every log entry has `isLavaTick(e.tick)`.
- `'endless lava replaces small lava when it brings at least as much, counted as absorbed'`: `endlessPlane()`, then `world.write(1, 1, 0, (AIR << 8) | lavaByte(4, false, true))` before the run; at rest every voxel equals its generated value and `sim.absorbedLava` is 4.
- `'two lava sources make no third'`: sources at (−1, 1, 0) and (1, 1, 0); at rest the byte at (0, 1, 0) is `lavaByte(2)`.
- `'water is a wall to lava, and lava to water'`: a trench one block wide (stone both sides) with `LAVA_SOURCE` at x −3 and `WATER_SOURCE` at x 3 and stone at x 0; `generate()`; run with both sides seeded; no write.
- `'a lava voxel woken on a water step waits for lava\'s step'`: `endlessPlane()` at rest, `sim.schedule(1, 1, 0)` at tick 200 (tick until there first); after 5 ticks `pendingCount()` is 1 and `nextDue()` is 210; after tick 210 it is 0 and nothing was written.
- `'a missing class leaves the lava asleep, and it goes on when the class is there'`: `lavaHill()` with `classOf` answering `CLASS_MISSING` for y 3 until a flag is set; the bank broken; after 100 ticks nothing is written and `parkedCount()` > 0; the flag set, the hole holds `lavaByte(2)` within 60 ticks.
- `'a refused commit gives absorbedLava back'`: the third test's world over `engineWorld(w)` staged as `fluidSim.test.ts` stages one (its helper at :43-65, copied into the test with `refuse`), the first commit refused: right after it `sim.absorbedLava` is 0, at rest it is 4.

In `fluidStep.test.ts` :992 keep every assertion; only its last two lines need lava's turn: `s.beginTick(w.snapshot(), true);` before the two `s.step(…)` that must schedule nothing.

- [ ] **Step 3: See them fail.** `npx vitest run --project unit test/unit/lavaStep.test.ts --maxWorkers=4`. Expected: the import of `lavaStep` fails; after an empty stub, no lava is ever written.

- [ ] **Step 4: `lavaStep.ts`.** `step` does this, in this order. `v` is the current value.
  1. `v` holds lava. Its class by `h.classAt`: missing → `next = −1`, answer `LAVA_ASLEEP`. Not `lavaTurn` → `LAVA_AGAIN`.
  2. Endless lava. A standing generated source (`standingProto` gives a lava byte) keeps its value. Else `pull = h.flow.offer(x, y, z)`; below 0 → asleep. If `pull` is above the voxel's own code, `h.flow.held` decides as for water: missing → asleep, held → it stays. `pull` dry → the value becomes `state << 8`. Else its byte becomes `endlessLavaByte(pull, generated byte, generated class)`; the class is asked by `h.classOf` only where the generated byte is lava, and a missing one → asleep.
  3. Small lava (class finite). `pull` at or below `finiteCode(byte)`: count the volume there in `h.absorb`, and write the endless byte of point 2. Else it stays as it is.
  4. `v` is dry and passable. **(plan)** If neither the voxel above nor a side holds lava now, answer `LAVA_DONE` at once with no other read: water's ticks must not pay for lava. Else `pull` as above; dry → `LAVA_DONE`; not `lavaTurn` → `LAVA_AGAIN`; else write `withFluid(v, endless byte)`.
  5. Any other value: `LAVA_DONE`.
  6. Before a write and also when nothing changes, `h.flow.joint(x, y, z, visit, h.lacks)` runs as `Step.step` does it for water: `visit` probes the 6 neighbours; `true` (data missing) → asleep, nothing written.
  7. When nothing changes, the 6 neighbours are probed: each one that points 2 and 4 would change is woken with turn `'lava'`. A probe never wakes the voxel itself, and leaves `h.lacks` as it found it.

- [ ] **Step 5: `Step`.** It builds one more `LocalFlow` with `type` `FLUID_LAVA` over the same start values, `beginTick` begins both, and it holds one `LavaStep`. In `step`: a lava voxel goes straight to the lava step; a dry one runs today's water code first and goes to the lava step only when that changed nothing and missed nothing, so **water wins**. `LAVA_AGAIN` → `schedule(x, y, z, 'lava')`. `LAVA_ASLEEP` → `missing++` and `next = −1`, so the engine parks it on `lacks`. It answers whether a value was written. `wake` with a `next` sets `probed` first, as `probe` does, so a sleeper with that same next value is not woken for nothing. Where a write stops a generated source from standing, or lets it stand again, `put`'s wake set is asked for water and for lava both, not only for the source's own fluid: the source is a wall in the other fluid's drop search.
  `isFlow(x, y, z)` is also true for every voxel that holds lava **(plan)**: lava whose neighbour changed earlier in the same step is looked at again at the next water step. Without this, water that arrives beside lava could wait for 30 ticks instead of 5.

- [ ] **Step 6: `Engine`.** `beginTick(this.start, isLavaTick(t))` where a step opens. `scheduleNext` passes `turn` on to `schedule`; `retryWrites` keeps `'any'`. `absorbedLava` is kept as `absorbed` is: its value when the step opened, and what refused commits gave back.

- [ ] **Step 7: `runRounds`.** One round is one water step at tick 5 × round: `stepper.beginTick(world.snapshot(), isLavaTick(5 * rounds))`. A `'lava'` schedule is due at the next round whose number is a multiple of 6, a plain one at the next round; a voxel keeps the earlier. A round with nothing due but something waiting still counts.

- [ ] **Step 8: Run and pass.** `H npx vitest run --project unit test/unit/lavaStep.test.ts test/unit/fluidStep.test.ts test/unit/fluidSim.test.ts test/unit/localFlow.test.ts test/unit/lavaClock.test.ts test/unit/shards.test.ts --maxWorkers=4`. Then the water figures: `H npx vitest run --project metrics-fast test/metrics/fluidSim.metric.ts --maxWorkers=4`; every gated part as before.

- [ ] **Step 9: Commit** `feat(sp7e): endless lava flows`, paths: `src/sim/lavaStep.ts src/sim/fluidSim.ts src/sim/flowWalk.ts test/harness/lavaScenarios.ts test/harness/simWorld.ts test/harness/fileCost.ts test/unit/lavaStep.test.ts test/unit/fluidStep.test.ts test/unit/shards.test.ts .github/scripts/unitShards.mjs`. Then Select.

**Push:** with 37-47.

---

### Task 37: Small lava falls and shares

Spec: S §9.4. Small lava (bit 7 set: poured, pasted, or a small generated pool) does not flow like water. It falls, then shares by single eighths, and rests: no search for an edge and no drain map.

**The rule, on lava's step, reading current values:** a voxel p holds n eighths.
1. **Fall.** The voxel below is dry and open, or small lava with m < 8: move min(n, 8 − m). Endless lava below: all of p goes in and is counted in `absorbedLava`. Water below: closed (Task 40).
2. **Share.** While p holds at least 2 and some side is dry and open, or small lava, holding at most p − 2: give 1 eighth to the emptiest such side, ties W, E, N, S. p's volume is read again after each eighth. Endless lava and water are never sides.
3. Nothing else.

The size of a share is one constant, `LAVA_SHARE_EIGHTHS` = 1 (Task 7's outcome, confirmed by the user). The figures below come from a model of this rule in the engine's order, checked against the real `shareEighths` and, with water, against the real `createFluidSim`. Do not take water's own figures for lava: water's dry neighbours are evaluated in the same step, lava's are not.

**Files:**
- Modify: `src/sim/lavaStep.ts`, `src/sim/simLimits.ts`
- Modify: `src/sim/simAccess.ts` `commit` (`generatedFinite`, :433): it asks for water today; it must accept lava too (`fluidType(generated & 0xFF) !== FLUID_NONE`), or a small pool's voxel refilled to its generated amount keeps an entry for ever
- Modify: `docs/superpowers/specs/2026-09-26-architecture-design.md` (:2042, SP7e's contents: "share in quarters") and its pin in `test/arch/masterSpec.test.ts` (near :5328)
- Modify: `test/harness/simScenarios.ts` `finiteEighths` (:576), `ScenarioRun` (:518), `runScenario` (:548); `test/harness/lavaScenarios.ts`
- Test: `test/unit/lavaStep.test.ts`, `test/unit/simWriter.test.ts` (the store-backed access), `test/unit/fluidRules.test.ts` (:103), `test/arch/masterSpec.test.ts`

**Interfaces:**
- Consumes: `shareEighths(n: number, sides: Int32Array, out: Int32Array, lead = 2): number` (`src/world/blocks/fluidRules.ts:315`; its arrays are in the order N, E, S, W; it answers what is kept; ties W, E, N, S); Task 36's `LavaStep`.
- Produces:
  - `simLimits.ts`: `export const LAVA_SHARE_EIGHTHS = 1;`
  - `lavaStep.ts`: `export function planLava(n: number, below: number, sides: Int32Array, out: Int32Array): number`. `below`: the eighths under it, 0 … 8, or −1 for closed. `sides`: 4 volumes in the order **W, E, N, S**, −1 for closed. `out`: 5 ints, down, W, E, N, S. It answers what stays. It allocates nothing.
  - `finiteEighths(world: SimWorld, box: ScenarioBox, type: number = FLUID_WATER): number`
  - `ScenarioRun` gains `readonly absorbedLava: number` and `readonly lavaEditEighths: number` (the small lava the edits added, over `meta.box`).

- [ ] **Step 1: The failing tests of `planLava`.**

```ts
const plan = (n: number, below: number, sides: number[]): number[] => {
  const out = new Int32Array(5);
  const kept = planLava(n, below, Int32Array.from(sides), out);
  return [kept, ...out];
};
test('planLava: fall first, then shares of 1 (S §9.4)', () => {
  expect(plan(8, -1, [0, 0, 0, 0])).toEqual([2, 0, 2, 2, 1, 1]);     // kept, down, W, E, N, S
  expect(plan(8, 0, [0, 0, 0, 0])).toEqual([0, 8, 0, 0, 0, 0]);
  expect(plan(8, 5, [0, -1, -1, -1])).toEqual([3, 3, 2, 0, 0, 0]);
  expect(plan(7, 6, [0, 0, -1, -1])).toEqual([2, 2, 2, 1, 0, 0]);    // an odd rest after the fall
  expect(plan(8, 8, [4, 6, -1, 2])).toEqual([5, 0, 1, 0, 0, 2]);     // the emptiest side, read again each time
  expect(plan(6, -1, [4, -1, -1, -1])).toEqual([5, 0, 1, 0, 0, 0]);  // a gap of 2 gives
  expect(plan(5, -1, [4, -1, -1, -1])).toEqual([5, 0, 0, 0, 0, 0]);  // a gap of 1 holds
  expect(plan(4, -1, [1, 1, 1, 1])).toEqual([2, 0, 1, 1, 0, 0]);
  expect(plan(3, -1, [0, 0, 0, 0])).toEqual([1, 0, 1, 1, 0, 0]);
  expect(plan(2, -1, [0, 0, 0, 0])).toEqual([1, 0, 1, 0, 0, 0]);
  expect(plan(2, -1, [-1, -1, 0, 0])).toEqual([1, 0, 0, 0, 1, 0]);   // N before S
  expect(plan(1, -1, [0, 0, 0, 0])).toEqual([1, 0, 0, 0, 0, 0]);
});
```
The third line: of 8, 3 fall and 5 are left; W gets 2, one at a time, and 3 stay, since W's 2 is over 3 − 2. The fifth: nothing falls onto full lava; S goes 2 → 3 → 4 and p is at 6; W at 4 is at most 6 − 2 and comes before S, so it gets 1; p keeps 5.

- [ ] **Step 2: The random test** `'10,000 random boxes: the volume holds exactly, every move lowers (volume, height, squares), and every box rests'`. A box is 4 × 3 × 4 with a closed rim. The numbers come from a linear congruential generator written in the test (`s = (Math.imul(s, 1664525) + 1013904223) >>> 0`, seed 1); no `Math.random`. A draw of k values is `Math.floor(s / 4294967296 * k)`: the generator's low bits repeat, so never `s % k`. Each cell takes one draw of 4 (0 is stone) and, when it is not stone, one of 9: 0 … 8 eighths, odd amounts too. A turn visits every cell in index order, plans with `planLava` over the current amounts and applies the plan. After each move compare the triple (total volume, Σ y · volume, Σ volume²): volume equal, and (height, squares) lower in that order. Stop when a whole turn moves nothing. Fail past 1,000 turns (the model needs about 20). At rest assert, for every two open side neighbours a, b with |a − b| ≥ 2: false; and no cell has room below it.

- [ ] **Step 3: S §9.4's four examples on the engine.** Small lava is placed with `{ op: 'set', value: LAVA_SOURCE, expect: 0, still: true }` (a pasted source becomes small), at tick 0. `n(x, y, z)` is `volumeOf` of the byte. Each ends at rest with `finiteEighths(world, box, FLUID_LAVA) + sim.absorbedLava` equal to what was there at the start plus the edits. All rest within `rest()`'s 2,000 ticks. Pin the tick of a write only where it is given here: in the pool it hangs on where the chunk borders lie.
  1. `'a bucket on level ground'`: a stone plane, 8/8 at (0, 1, 0). After tick 34: p 2, W 2, E 2, N 1, S 1. At rest p 2, and 1 in each of W, E, N, S, (−2, 1, 0) and (2, 1, 0), nothing else. Every write is at tick 30 or 60.
  2. `'a bucket on a step'`: the floor under x ≥ 1 one block lower. In eighths:

     | After tick | p | W | (−2, 1, 0) | N | S | (1, 1, 0) | (1, 0, 0) | (2, 0, 0) | (1, 0, −1) |
     |---|---|---|---|---|---|---|---|---|---|
     | 34 | 2 | 2 | 0 | 1 | 1 | 2, falling | 0 | 0 | 0 |
     | 64 | 2 | 1 | 1 | 1 | 1 | 0 | 2 | 0 | 0 |
     | 94 | 1 | 1 | 1 | 1 | 1 | 1, falling | 1 | 1 | 0 |
     | 124 | 1 | 1 | 1 | 1 | 1 | 0 | 2 | 1 | 0 |
     | 154, at rest | 1 | 1 | 1 | 1 | 1 | 0 | 1 | 1 | 1 |
  3. `'a row of 8 full cells open at one end'`: a trench of 8 cells at x 0 … 7, y 1, of generated small lava (`classOf` finite); stone at (−1, 1, 0) over a shaft of 4 cells, y 0 … −3 (28 eighths leave the row; with 3 cells the shaft fills and the row rests otherwise); break (−1, 1, 0). At rest from the opening: 1, 2, 3, 4, 5, 6, 7, 8; the broken cell dry; the shaft 4, 8, 8, 8 from its top.
  4. `'a pool 3 × 3 × 2, its floor broken in the middle over a shaft'`: 144 eighths at y 1 … 2, the floor block (0, 0, 0) broken over a shaft of 20 cells. At rest the upper layer is dry; on the lower layer the 4 sides hold 1, the 4 corners 2, the middle 0: 12 in all, and 132 in the shaft.
  And: `'small lava over endless lava goes in and is counted'`: 8/8 above an endless pool's surface: `absorbedLava` 8, the pool as generated, no entry. `'small lava refilled to its generated amount leaves no entry'`: over the store-backed access, a generated small pool voxel taken and given back 8/8 with bit 7: the DiffStore has no entry there. `'a stone set under falling small lava: it stands from its next step'`: a shaft one wide, y 1 … 4, 8/8 at its top; at tick 40 (0, 3, 0) holds `lavaByte(0, true, true)`; a stone goes to (0, 2, 0); at rest (0, 3, 0) holds `lavaByte(0, false, true)`, written at tick 60. Without this, water would later turn it to cobblestone, not obsidian (Task 39).
  In `fluidRules.test.ts` :103 lava's levels become 0 … 7, each (8 − level) / 9. In `masterSpec.test.ts` the pin reads `they fall, share by eighths and leave a crust`.

- [ ] **Step 4: See them fail** (`planLava` missing; then small lava stays where it is; the master still says "share in quarters"). The heights of `surfaceHeight` pass at once: the function takes every level already, and the test pins it.

- [ ] **Step 5: Implement.** The master's line 2042: "share in quarters" becomes "share by eighths". `planLava`: the fall is `min(n, 8 − below)` when `below ≥ 0`. The share calls `shareEighths` in units of q = `LAVA_SHARE_EIGHTHS`: n is `floor(rest / q)`, a side is `ceil(volume / q)` (−1 stays −1), lead 2; its results are multiplied by q and mapped between the two side orders. (With q 1 the rounding does nothing; it keeps the constant the only place that holds the size.) In `LavaStep.step`, small lava that no endless lava replaced: read `below` and the sides from **current** values; for endless lava below pass `below = 0` and give `h.absorb` what goes down instead of writing it. A missing class of lava below or beside → `LAVA_ASLEEP` with nothing written. Write in the order down, W, E, N, S, then p. The bytes written are `packFluid(FLUID_LAVA, 8 − n, falling, false, true)`, falling while the voxel below it has room, and go through `withFluid`; p at 0 becomes its state with no fluid. When nothing moves, p is written again only if it already has bit 7 and its falling bit is wrong, as water does (step 4 in `fluidSim.ts`' module comment). The plan's arrays are its own: never `Step`'s scratch.

- [ ] **Step 6: Run and pass**: `H npx vitest run --project unit test/unit/lavaStep.test.ts test/unit/simWriter.test.ts test/unit/simHarness.test.ts test/unit/fluidStep.test.ts test/unit/fluidRules.test.ts --maxWorkers=4`, then `npx vitest run --project arch test/arch/masterSpec.test.ts --maxWorkers=4`.

- [ ] **Step 7: Commit** `feat(sp7e): small lava falls and shares by eighths`, paths: `src/sim/lavaStep.ts src/sim/simLimits.ts src/sim/simAccess.ts test/harness/simScenarios.ts test/harness/lavaScenarios.ts test/unit/lavaStep.test.ts test/unit/simWriter.test.ts test/unit/fluidRules.test.ts docs/superpowers/specs/2026-09-26-architecture-design.md test/arch/masterSpec.test.ts`. Then Select.

**Push:** with 36-47.

---

### Task 38: Endless lava comes back in the edit

Spec: S §6.4 (rule (b) for lava, the unknown class, Cut's row, example 5), S §7.7. A lava source that is gone can never come back by ticks: two lava sources make no third. So when an edit empties a cell that was **generated as standing endless lava**, the lava comes back in the same edit if the cell
- (a) is a spring's own voxel (`RETURN_OWN`), or
- (b) touches, with one of its 6 faces, a standing endless source of the same kind once the edit is done (`RETURN_TOUCH`).

For lava both hold under a click, a cut, a paste of air and a move's source. A source the batch itself takes away does not count, so cells are found from the outside in. Undo and redo write their stored entries and never use this rule.

**When the class is unknown.** Lava must not be left dry by mistake. The sim refuses the **whole batch** with `'regenerating'`, but only when a cell generated as standing lava, not a spring's own, touches a standing generated lava source whose class is `CLASS_MISSING`. A cell that already comes back by (a) refuses nothing.

**Files:**
- Modify: `src/sim/fluidReturn.ts` (`fluidReturns`), `src/sim/edits.ts` (`EditRefusal` :132 and its comment, `validate` :435, `returnRules`, and `editedValue`'s `still` revert, which Task 14 wrote for water only), `src/workers/protocol.ts` (`EDIT_REFUSALS` :998), `src/workers/simHandler.ts` (`buildEngine`'s hooks), `src/ui/world/pasteBatch.ts` (`cutBatch` :192), `src/ui/world/worldPage.ts` (the `cut()` handler: `o.sim.copy(s, false)` and `cutBatch(s, r.values)`, near :3192-3207), `src/ui/world/editPath.ts` (its outcome type if it lists the refusals)
- Test: `test/unit/fluidReturn.test.ts`, `test/unit/simEdits.test.ts` (1775 'on lava: taken, as today'), `test/unit/pasteBatch.test.ts` (:313, :317, :357, :379 pass the new argument), `test/unit/protocol.test.ts`, `test/unit/worldPage.test.ts`, `test/unit/simHandler.test.ts`, `test/metrics/edit.metric.ts` (one recorded figure), `test/harness/lavaScenarios.ts`

**Interfaces:**
- Consumes: `returnRules` (Task 13), `fluidReturns(cells: EmptiedCells, r: ReturnRead): Uint8Array | 'regenerating'`, `RETURN_OWN = 1`, `RETURN_TOUCH = 2`, `springOwnVoxel` (Task 13); `ReturnRead { value, generated, ownSpring, standingClass }`; `EditResult.takenFluid`, `takenEighths` (Task 22); `createActionPost`'s rule that leaves an edit with `prev` equal to `next` out of a tool's step and records no empty step (Task 14); `CopiedMsg.generated: Uint32Array | null` (`sim.copy(box, true)`).
- Produces: `EditRefusal` with `'regenerating'`; lava's row in `returnRules(e: Edit, written: number, generated: number): number` (`edits.ts`, Task 13; signature unchanged; `written` is the value the edit leaves before any return); `cutBatch(b: Box, values: Uint32Array, generated: Uint32Array): Edit[] | Refusal`; `lavaScenarios.ts`: `lavaPool(walled: boolean): { world: SimWorld; box: ScenarioBox }` and `cutBoxOf(world: SimWorld, sim: FluidSim, box: ScenarioBox): number` (runs `cutBatch`, `returnRules`, `fluidReturns`, writes the results, calls `sim.editedBatch`; it answers how many cells changed).

`returnRules`, the whole table: `written` is not dry air, or the generated value is not a standing source → 0. Undo and redo (neither `looseFluid` nor `still`) → 0. Water stays as Tasks 13 and 14 left it. Lava: `RETURN_OWN | RETURN_TOUCH` for a click and for every `still` edit that leaves the cell empty. Standing lava is `(generated & 0x3F) === LAVA_SOURCE`.

- [ ] **Step 1: The failing tests, the rule.** `lavaPool(false)`: a pool of generated endless sources 24 × 12 × 24 (x −12 … 11, y −12 … −1, z −12 … 11) in a stone world; `box` is 16 × 8 × 16 inside it (x −8 … 7, y −10 … −3, z −8 … 7). `lavaPool(true)`: the same, with every voxel that touches the box from outside replaced by glass (`world.write`).

```ts
test('a 16 × 16 × 8 box cut from an endless lava pool: every cell is lava again in the same edit, no entry, nothing scheduled (S §6.4, example 5)', () => {
  const { world, box } = lavaPool(false);
  const sim = createScenarioSim({ name: 'cut', world, edits: [], seeds: [], meta: { box } });
  expect(cutBoxOf(world, sim, box)).toBe(0);
  for (const [x, y, z] of voxels(box)) expect([world.value(x, y, z), world.entry(x, y, z)]).toEqual([LAVA_SOURCE, NO_ENTRY]);
  expect(sim.pendingCount()).toBe(0);
});
test('the same box with walls round it stays dry; a wall broken gives that voxel its lava and 3 blocks of flow; put back, the lava recedes', () => {
  const { world, box } = lavaPool(true);
  const sim = createScenarioSim({ name: 'cut', world, edits: [], seeds: [], meta: { box } });
  expect(cutBoxOf(world, sim, box)).toBe(2048);
  rest(sim);
  for (const [x, y, z] of voxels(box)) expect(world.value(x, y, z)).toBe(AIR << 8);
  // The wall voxel (−9, −10, 0), at the room's floor.
  applyScenarioEdit(world, sim, { x: -9, y: -10, z: 0, op: 'set', value: AIR << 8, expect: GLASS << 8, looseFluid: true });
  expect(world.value(-9, -10, 0)).toBe(LAVA_SOURCE);
  rest(sim);
  const lit = [...voxels(box)].filter(([x, y, z]) => (world.value(x, y, z) & 0xFF) !== 0);
  expect(lit).toHaveLength(9);                       // half a diamond of radius 3 in front of the hole: 5 + 3 + 1
  expect(Math.max(...lit.map(([x, , z]) => x + 9 + Math.abs(z)))).toBe(3);
  applyScenarioEdit(world, sim, { x: -9, y: -10, z: 0, op: 'set', value: GLASS << 8, expect: LAVA_SOURCE, looseFluid: true });
  rest(sim);
  for (const [x, y, z] of voxels(box)) expect(world.value(x, y, z)).toBe(AIR << 8);
});
```
More, on `fluidReturns` itself with a fake `ReturnRead`: `'a box that takes the whole pool leaves it dry'` (all 0); `'the answer does not hang on the order'` (the open box's cells shuffled 20 ways, one answer); `'an unknown class refuses only where a cell touches standing lava'` (`standingClass` answers `CLASS_MISSING`: `'regenerating'`; the same cells walled in: an array of 0; a spring's own voxel alone: 1, no refusal); `'dug rock beside endless lava stays air'` (generated stone: `returnRules` 0). And a move: a `still` `revert` of a cell generated as standing lava leaves dry air first, as Task 14 does for water, and then comes back by the rule, or stays dry in a walled room.

- [ ] **Step 2: The failing tests, the edit path.**
  - `pasteBatch.test.ts` `'cutBatch also sends the dry cells generated as standing lava'`: a 2 × 1 × 1 box, `values` [0, STONE << 8], `generated` [LAVA_SOURCE, STONE << 8]: two edits, the first `{ x, y, z, op: 'set', value: 0, expect: 0, still: true, tool: true }`. A dry cell generated as **flowing** lava, or as water, sends nothing. The new cells count toward `MAX_STEP_EDITS` (32,768): one more than the cap answers `{ why: 'tooMany', n: 32769 }`.
  - `simEdits.test.ts` replaces 1775 by two: `'on small lava: taken'` (the voxel holds `LAVA_SOURCE | FLUID_FINITE`: accepted, dry after, `written` called) and `'on endless lava, or lava of a class not known yet: refused permanent, 8 eighths of lava'` (`refused` `'permanent'`, `takenFluid` `FLUID_LAVA`, `takenEighths` 8, nothing written).
  - `protocol.test.ts`: an `edited` reply with `refused: 'regenerating'` passes the guard.
  - `simHandler.test.ts` `'a break beside endless lava in the Apply pause is refused regenerating, one far from lava is not'`: send a first `simResume` before the pause (Task 5: only then does a pause close the classes). Between `simPause` and the next `simResume` (every class reads missing there) break a voxel that was generated as standing lava and touches such lava: put a stone on it first, before the pause. Find the voxel in the test's store by a loop over column C's generated view, lowest y first. If that column has none, use the first column of the 7 × 7 that has one. If the whole region has none, give this test a region of its own, 7 × 7 columns from (6, 0) at seed 42, whose caves hold lava (71 lava voxels touch water in x 96-191, z 0-95). `expect` that a voxel was found.
  - `worldPage.test.ts` `'a cut that gives everything back: the notice says Cut, the history and its version do not move, and the next undo takes the step before'` **(Review Focus 2)**: a history with one click step; `actionPost` replies ok with `prev` equal to `next` for all of the cut's edits. Assert the notice `Cut 2 × 1 × 1`, `history.size` 1 and `version` unchanged; then `undo()` posts the click step's edit.

- [ ] **Step 3: See them fail** (today `fluidReturns` never answers `'regenerating'`, the open box is left dry, and `cutBatch` takes two arguments).

- [ ] **Step 4: Implement.** `fluidReturns`: the outside-in pass already runs for `RETURN_TOUCH`; lava needs its own type in it (a lava cell counts only lava sources). After the pass, one more look at the cells that did not come back: one that is generated standing lava with `RETURN_TOUCH` and touches a standing generated lava source of class missing → answer `'regenerating'`. So the refusal too does not hang on the order. `validate` passes that answer on as the batch's refusal, before any write. A take whose voxel holds water **or lava** of a class that is not finite answers `'permanent'`. The page reads the cut with `o.sim.copy(s, true)` and passes `r.values` and `r.generated!`; the clipboard still gets `r.values`. `cutRefusedText` and `placeRefusedText` already have the `'regenerating'` text: check that a click's refusal shows it too.

- [ ] **Step 5: Read what the class costs the largest cut.** In `test/metrics/edit.metric.ts`, a plain `test.runIf(READ_EDIT)('EDIT recorded: what lava\'s return adds to the largest cut', …)` (the constant of Task 4: with `READ_EDIT=1`, or on full, never in CI's quick job): a `createSimWorld` of 64 × 48 × 64 full of standing lava with a stone rim, classed by `world.classify(uniformSample({ lakeMask: 0, surfaceWaterLevel: 63 }))`; a 32 × 32 × 32 box; time one `fluidReturns` with a fresh classifier. Write `{ cells: 32768, ms }` to `test/metrics/.out/EDIT.lavaReturn.json`. The largest paste reads 426.6 ms today and its budget is 2,000 ms: `ms` + 426.6 at or under 2,000 → write the figure in the report; Task 56 puts it in the spec. Above → STOP.

- [ ] **Step 6: Run and pass**: `H npx vitest run --project unit test/unit/fluidReturn.test.ts test/unit/simEdits.test.ts test/unit/pasteBatch.test.ts test/unit/protocol.test.ts test/unit/worldPage.test.ts test/unit/simHandler.test.ts test/unit/editPath.test.ts --maxWorkers=4`, then `H env READ_EDIT=1 npx vitest run --project metrics-quick test/metrics/edit.metric.ts -t "lava's return" --maxWorkers=4`.

- [ ] **Step 7: Commit** `feat(sp7e): endless lava comes back in the edit that empties it`, paths: the files listed above that changed. Then Select.

**Push:** with 36-47.

---

### Task 39: Lava hardens beside water

Spec: S §10.1 (rows 1 and 2), §10.2, §10.3, §10.5. When a lava voxel has water on one of its 4 sides or above it, **the lava** turns to rock. The water stays whole.

| The lava | It becomes |
|---|---|
| **stands**: an endless source, or small lava of 4/8 or more that is not falling | obsidian |
| any other: flowing, falling, or a crust of 3/8 or less | cobblestone |

**When and what it reads**
- A lava voxel asks at **every** water step on which it is due (every 5 ticks), not only on lava's steps. So rock comes at most 5 ticks after the water.
- Only fluid in air, or in a state that fluid washes away (`FLUID_MODE` `displace`: torches), reacts, on both sides. Lava in a ladder's voxel does not, and water in a ladder's voxel hardens nothing.
- Whether water touches, and which rock forms, are read from **the step's start**. So the order inside a step cannot change the result. If the voxel holds no lava any more when it is evaluated, nothing is written.
- The amount that turned to rock is read when it is written. Small lava is counted in `lavaHardened`; endless lava is not counted.
- The rock takes no fluid later in that step, and it wakes its surroundings as a placed block does, both wake sets included.
- A generated contact (water and lava that the generator left side by side) is never scheduled by itself. Touched, it turns, wakes its neighbours, and the group turns from there.

**Files:**
- Modify: `src/sim/lavaStep.ts`; `src/sim/fluidSim.ts` (`Step.put`, `Step`'s hooks, `Stepper`, `FluidSim`, `Engine`: one more counter); `test/harness/lavaScenarios.ts`; `test/harness/simScenarios.ts` (`ScenarioRun`)
- Test: `test/unit/lavaStep.test.ts`, `test/unit/fluidStep.test.ts` (:992), `test/unit/simHandler.test.ts`

**Interfaces:**
- Consumes: `OBSIDIAN`, `COBBLESTONE` (`src/world/blocks/index.ts`; obsidian since Task 29); `FLUID_MODE`, `FLUID_MODE_DISPLACE` (`kinds.ts`); `StartView.valueAt`; the undo's comparison of a tool's step (Task 10: `Edit.tool`, `Edit.generatedExpect`; rock is accepted where the step left air or a torch, with or without fluid); Task 36's `LavaHooks`.
- Produces:
  - `lavaStep.ts`: `export function hardensTo(byte: number, endless: boolean): number`
  - `LavaHooks` gains `start(x: number, y: number, z: number): number` (a voxel's value at the step's start, −1 as `value`) and `harden(eighths: number): void`
  - `FluidSim.lavaHardened: number`, in eighths, cumulative; a refused commit gives its share back
  - `ScenarioRun.lavaHardened: number`
  - `lavaScenarios.ts`: `contactsLeft(w: { value(x: number, y: number, z: number): number }, box: ScenarioBox): number`: the lava voxels of the box, in air or a `displace` state, with water in such a state beside, above or right below them; `bucketPair(): SimScenario`; `bucketOnPool(): SimScenario`; `streamIntoLake(): SimScenario`; `contactGroup(): SimScenario`

- [ ] **Step 1: The failing tests.**

```ts
test('hardensTo: what stands becomes obsidian, the rest cobblestone (S §10.1)', () => {
  expect(hardensTo(LAVA_SOURCE, true)).toBe(OBSIDIAN);
  for (const b of [lavaByte(2), lavaByte(4), lavaByte(6), lavaByte(0, true)]) expect(hardensTo(b, true)).toBe(COBBLESTONE);
  // Small: 8/8 … 4/8 stand; 3/8 and less is a crust; falling never stands.
  expect([0, 1, 2, 3, 4, 5, 6, 7].map((l) => hardensTo(lavaByte(l, false, true), false)))
    .toEqual([OBSIDIAN, OBSIDIAN, OBSIDIAN, OBSIDIAN, OBSIDIAN, COBBLESTONE, COBBLESTONE, COBBLESTONE]);
  expect(hardensTo(lavaByte(0, true, true), false)).toBe(COBBLESTONE);
});
test('one bucket of each, side by side: obsidian in 5 ticks, and the water is still there (S §10.5, example 4)', () => {
  const s = bucketPair();   // a stone plane; one edit step: small lava 8/8 at (0, 1, 0) and small water 8/8 at (1, 1, 0), both `still`
  const r = runScenario(s, 2000);
  expect(r.log.find((e) => e.x === 0 && e.y === 1 && e.z === 0)).toMatchObject({ tick: 5, after: OBSIDIAN << 8 });
  expect([r.atRest, r.lavaHardened, finiteEighths(s.world, s.meta.box), finiteEighths(s.world, s.meta.box, FLUID_LAVA)]).toEqual([true, 8, 8, 0]);
  expect(contactsLeft(s.world, s.meta.box)).toBe(0);
});
```
And, each on the engine with drying off (`drying: null`, which the scenarios have passed since Task 17):
- `'a water bucket on an endless pool: one layer hardens to obsidian and the water stays on top (example 1)'`. `bucketOnPool()`: endless sources at x, z −3 … 3, y −1 … 0 sunk in stone; the bucket at (0, 1, 0). At tick 5 (0, 0, 0) is `OBSIDIAN`. At rest: every voxel at y 0 is lava or obsidian, no cobblestone anywhere; every voxel at y −1 is still `LAVA_SOURCE`; the water is 8 eighths, all at y 1; `lavaHardened` 0; `contactsLeft` 0.
- `'a lava spring\'s stream meets a lake: its end voxel becomes cobblestone and the rest stands (example 2)'`. `streamIntoLake()`: a trench one wide along x at y 1 in stone: `LAVA_SOURCE` at x 0, air at x 1 … 3, stone at x 4, `WATER_SOURCE` at x 5 … 9; generated, the stream holds levels 2, 4, 6 at x 1 … 3. The edit breaks x 4. Water is at x 4 at tick 5; x 3 is `COBBLESTONE` at tick 10; at rest x 1 and x 2 are as generated and `contactsLeft` is 0. **(plan)** The lake has to be held back by a block: over open ground its water would take the dry voxels first.
- `'the reaction comes at most 5 ticks after the water'`: endless lava at rest at (0, 1, 0); water written beside it by an edit at ticks 201, 203 and 229 of three runs; the rock's tick minus the edit's is 4, 2 and 1.
- `'water that arrives beside lava in the same step in which that lava is evaluated is seen at the next step'`: small water 8/8 two cells from the lava with the lava scheduled for the same tick; rock at most 5 ticks after the water's write.
- `'a generated contact with no edit stays; touched at one end, the group turns'`. `contactGroup()`: a tunnel 3 wide (z −1 … 1) and 1 high along x −8 … 2 in stone at y 1, `WATER_SOURCE` at x −8 and `LAVA_SOURCE` at x 2 in each of the 3 rows, generated: water reaches 7 blocks, lava 3, so they meet. `meta.box` is the tunnel and the layer above it. First 500 ticks with nothing scheduled: no write, and `contactsLeft` is 3 or more. Then the edit, a click: the stone above the lava voxel of row z −1 that touches water. At rest `contactsLeft` is 0 and each of the 3 rows holds rock.
- `'a ladder in lava does not react, nor does lava beside water in a ladder'`: no write in 100 ticks, both ways. `'a torch\'s voxel reacts'`: `(TORCH << 8) | lavaByte(2)` beside water becomes `COBBLESTONE << 8`.
- `'two orders of one step give the same rock'`: a 6 × 1 × 6 floor with lava of every kind (endless at levels 0, 2, 4, 6, small at 0 … 7, each also falling) and water in a chequered pattern, from the generator `s = (Math.imul(s, 1664525) + 1013904223) >>> 0`, seeds 1 … 200, one world each. `createStepper` on a copy of each; `beginTick(w.snapshot(), false)`; step all its voxels once in index order, on the other copy in reverse. The sets of voxels that are rock, and which rock, are equal.
- `'a refused commit gives lavaHardened back'`: `bucketPair()` over the staged world of Task 36's refused-commit test; right after the refusal 0, at rest 8.
- `'hardened over a spring: its rock dug, the spring runs again'`: `(OBSIDIAN << 8)` over a generated spring's own voxel, broken by a click: `LAVA_SOURCE` again.

`fluidStep.test.ts` :992 pins that nothing reacts. Rewrite it as `'water over a lava pool hardens its surface, and the pool\'s other voxels stay lava'`: the same world and run; the voxels of the first pool that had water above them are `OBSIDIAN`, in the second pool five voxels too, the one under the finite water at (−9, 0, −9) and its four sides, since that water, 5/8, spreads to them (S §10.1); all others `LAVA_SOURCE`; the finite water still adds up to 5; `s.absorbed` 0.

- [ ] **Step 2: The paste and its undo (Review Focus 5)**, in `simHandler.test.ts`, describe `'the sim\'s tick loop …'`. At y 300 over column C a stone tray of 5 × 1 × 3 inside a rim is laid with `still` edits. Then:
  1. Paste (each edit `still: true, tool: true`) 3 voxels of `LAVA_SOURCE` at lx 5 beside 3 of `WATER_SOURCE` at lx 6. Keep the reply's `prev` and `next`. Advance until `pendingCount()` is 0, at most 2,000 ticks. `contactsLeft` over the tray is 0, and rock is there.
  2. Undo: the edits in reverse order, `set` to `prev` or `revert` for `NO_ENTRY`, `expect` the `next` values, `tool: true`. `refused` is null and the six voxels read exactly as before the paste.
  3. Redo with the sides swapped: accepted; the six voxels hold their fluids again and turn to rock again; at rest `contactsLeft` is 0.
  4. Cut the tray's 5 × 1 × 3 (`value: 0, still: true, tool: true`), run to rest, undo the cut: accepted, every voxel exactly as before the cut.
  5. In every run to rest, count the ticks; none reaches 2,000: rock and water do not wake each other for ever.
The same on a contact group that the generator made (real terrain) is a case of Task 44.

- [ ] **Step 3: See them fail**: no rock is ever written.

- [ ] **Step 4: Implement.** In `LavaStep.step`, for a voxel that holds lava now, **before** Task 36's class and turn tests: `s = h.start(x, y, z)`; when `s` holds lava in air or a `displace` state, look at the start values W, E, N, S and above; one holding water in air or a `displace` state is a touch. On a touch take the class of `s` (`h.classAt`): missing → `LAVA_ASLEEP`. `rock = hardensTo(s & 0xFF, class permanent)`. When the voxel's **current** class is finite, `h.harden(volumeOf(current byte))`. `h.put(x, y, z, rock << 8)`, `LAVA_DONE`. Lava that came into its voxel during this step has no lava in `s`: it does not react yet, and Task 36's `isFlow` brings it back at the next step. `Step.put` runs `WAKE_SET` for both types when the written state's passability differs from the old one's. The counter is wired in `Engine` as `absorbedLava` is.

- [ ] **Step 5: Run and pass**: `H npx vitest run --project unit test/unit/lavaStep.test.ts test/unit/fluidStep.test.ts test/unit/fluidSim.test.ts test/unit/simHandler.test.ts --maxWorkers=4`.

- [ ] **Step 6: Commit** `feat(sp7e): lava hardens beside water`, paths: `src/sim/lavaStep.ts src/sim/fluidSim.ts test/harness/lavaScenarios.ts test/harness/simScenarios.ts test/unit/lavaStep.test.ts test/unit/fluidStep.test.ts test/unit/simHandler.test.ts`. Then Select.

**Push:** with 36-47.

---

### Task 40: Lava over water, and one dry voxel for two fluids

Spec: S §10.1 (row 3), §10.2.

**Rule 1: stone.** Lava with water **right below** it, and none beside or above it, turns **the water voxel** to stone. It stands for lava that moves down, so it happens on lava's steps only. It goes by place, not by the flow rules: those treat the sea as a wall for lava. The lava may be endless or small, standing or flowing. The water may be the sea. Both must be in air or in a `displace` state. What touches is read from the step's start; if the water has gone when it is written, nothing is written. Small water that is lost is counted in `waterPetrified`; endless water is not.

**Rule 2: water wins a dry voxel.** Lava does not enter a dry voxel that water **is about to enter**:
- endless water is offered to it; or
- small water above it or beside it would give it something at that water's own next step.

Lava that is held back wakes that water and the dry voxel, and asks again at lava's next step. Water that would **not** enter holds nothing back: a small stream that runs past toward a drop leaves its dry side alone, so lava enters beside it and hardens there. Water in a column that does not tick now holds nothing back. If the answer hangs on a class that is missing, the lava waits asleep for it.

**Files:**
- Modify: `src/sim/lavaStep.ts`; `src/sim/fluidSim.ts` (`StepperOptions`, `Step`: the hook and `planFinite`'s reuse, `Stepper`, `FluidSim`, `Engine`'s constructor and counters); `test/harness/lavaScenarios.ts`; `test/harness/simScenarios.ts` (`ScenarioRun`)
- Test: `test/unit/lavaStep.test.ts`

**Interfaces:**
- Consumes: `Step.planFinite` (private: it plans small water's step into `Step.plan` and writes nothing), `Step.supposed`, `Step.undecided`, `Step.pulled`, water's `LocalFlow.offer` (`Step`'s own); `PLAN_FALL`, `PLAN_SHARE` + f and `PLAN_MAP_SIDE` with f in the order N, E, S, W; `Engine.check(cx, cz)`, equal to `OK` where a column may tick now; `planLava` (Task 37); `STONE`.
- Produces:
  - `LavaHooks.waterWouldEnter(x: number, y: number, z: number): number`: 1, 0 or `CLASS_MISSING`; `LavaHooks.petrify(eighths: number): void`
  - `StepperOptions.ticks?(cx: number, cz: number): boolean`: whether a column takes its turn now; absent: true everywhere
  - `FluidSim.waterPetrified: number` and `ScenarioRun.waterPetrified: number`, in eighths; a refused commit gives its share back
  - `lavaScenarios.ts`: `lavaIntoSea(): SimScenario`, `lavaBesideStream(): SimScenario`, `gapBetween(): SimScenario`

- [ ] **Step 1: The scenarios.**
  - `lavaIntoSea()`: water sources everywhere at y −3 … 0, stone below. In the air, an endless lava source at (0, 6, 0) with single stones at W, N, S and below it, and stone at (1, 6, 0), broken as the edit: the lava falls down x 1 from y 5 to y 1.
  - `lavaBesideStream()`: solid stone with a channel at y 1, z 0, x 1 … 5: `WATER_SOURCE` at (1, 1, 0), a hole at (5, 0, 0) into a chamber below 3 deep. Generated, the stream runs east over levels 0, 1, 2, 3 and falls at x 5. Its water is small (`classOf` finite for generated water, permanent for lava). A side corridor at x 3, z −1 … −4, y 1, with `LAVA_SOURCE` at (3, 1, −4) and stone at (3, 1, −3), broken as the edit.
  - `gapBetween()`: a trench one wide: `LAVA_SOURCE` at (−1, 1, 0), stone at (0, 1, 0), `WATER_SOURCE` at (1, 1, 0), both endless; the stone broken as the edit.

- [ ] **Step 2: The failing tests.**

```ts
test('a lava fall into the open sea: the sea under it turns to stone, and lava spreads 3 blocks over up to 25 stones (S §10.5, example 3)', () => {
  const s = lavaIntoSea();
  const r = runScenario(s, 4000);
  expect(r.atRest).toBe(true);
  const stones = r.log.filter((e) => e.after === STONE << 8);
  expect(stones).toHaveLength(25);
  for (const e of stones) {
    expect([e.y, Math.abs(e.x - 1) + Math.abs(e.z) <= 3, isLavaTick(e.tick)]).toEqual([0, true, true]);
    expect(fluidType(s.world.value(e.x, 1, e.z) & 0xFF)).toBe(FLUID_LAVA);
  }
  expect(r.log.some((e) => e.after === COBBLESTONE << 8 || e.after === OBSIDIAN << 8)).toBe(false);
  expect([r.waterPetrified, contactsLeft(s.world, s.meta.box)]).toEqual([0, 0]);   // the sea is endless: not counted
});
test('lava reaches a small stream nobody has touched: it enters the dry side, is cobblestone at most 5 ticks later, and the stream runs on (example 5)', () => {
  const s = lavaBesideStream();
  const before = finiteEighths(s.world, s.meta.box);
  const r = runScenario(s, 4000);
  const at = r.log.filter((e) => e.x === 3 && e.y === 1 && e.z === -1);
  expect(at.map((e) => [e.tick, e.after])).toEqual([[90, lavaByte(6)], [95, COBBLESTONE << 8]]);
  expect(r.atRest).toBe(true);
  expect(finiteEighths(s.world, s.meta.box)).toBe(before);
  expect(contactsLeft(s.world, s.meta.box)).toBe(0);
});
```
And:
- `'a lava fall that ends inside water becomes cobblestone (example 3, last line)'`: falling endless lava at (0, 1, 0) under a source at (0, 2, 0), water source at (1, 1, 0): `COBBLESTONE` at tick 5, and no stone.
- `'a gap between endless lava and endless water fills with water, and the lava beside it hardens'` (`gapBetween()`): (0, 1, 0) holds `packFluid(FLUID_WATER, 1)` at tick 5; (−1, 1, 0) is `OBSIDIAN` at tick 10; lava never stood at (0, 1, 0).
- `'small lava over small water: stone, and the count'`: 8/8 of each in a shaft one wide, the lava on top: the water becomes `STONE` at tick 30; `waterPetrified` 8; the lava rests on it with 8/8.
- `'small lava does not fall or share into a voxel that small water would enter; it asks again and comes to rest'`: a floor cell between 8/8 small lava at W and 8/8 small water at E, both walled on their other sides, placed at tick 28, so that lava's step is the first: the cell holds water at the first water step in which that water acts; the lava hardens; at rest before tick 200.
- `'lava beside a small generated stream that nobody woke comes to rest'`: the stream test's world with (2, 1, −1) and (4, 1, −1) dug too, so that lava stands beside dry cells the stream runs past: `atRest` before 4,000 ticks, and no lava voxel is evaluated more than 20 times after its last change (count with `onEvaluate`).
- `'water in a column that does not tick holds nothing back'`: a floor cell at x 15; an endless `LAVA_SOURCE` at x 14 (`classOf` answers permanent for lava), walled on its other sides, so that what enters x 15 is lava of level 2; small water 8/8 at x 16. `sim.setDisc(0, 0, 0)`: only column (0, 0) ticks. The lava enters x 15 at tick 30 and is cobblestone at tick 35; the water at x 16 is unchanged. With `sim.setDisc(0, 0, 4)` water enters x 15 first.
- `'a class that decides it is missing: the lava sleeps, and goes on when it is there'`: `gapBetween()`'s cell with small water of class `CLASS_MISSING` at E: nothing is written there by lava while it is missing; then a class is given and the run ends at rest with `contactsLeft` 0.
- `'a refused commit gives waterPetrified back'`, as in Task 39.

- [ ] **Step 3: See them fail**: no stone is written, and lava takes dry voxels that water would enter.

- [ ] **Step 4: `Step`'s hook `waterWouldEnter(x, y, z)`** for a dry voxel D. It writes nothing and schedules nothing.
  1. `o = offer(D)` of water's `LocalFlow`: below 0 → `CLASS_MISSING`; not dry → 1.
  2. For the voxel above D, then its W, E, N and S: skip it unless its column ticks (`StepperOptions.ticks`) and it holds water now. Its class: permanent → skip; missing → remember "missing". Finite: when its own pull would replace it (`pulled` differs from its value, or misses), skip it (missing: remember). Else `supposed.length = 0`, `planFinite(it)`; when `supposed` is not empty and `undecided(…)` → remember "missing". The answer is 1 when the plan gives D something: `plan[PLAN_FALL] ≥ 0` for the voxel above; `plan[PLAN_SHARE + f] ≥ 0` or `plan[PLAN_MAP_SIDE] === f` for a side, with f the direction from that water toward D.
  3. Any 1 → 1. Else a remembered miss → `CLASS_MISSING`. Else 0.
  `Engine` passes `ticks: (cx, cz) => this.check(cx, cz) === OK`.

- [ ] **Step 5: `LavaStep`.** On lava's turn, for a voxel holding lava, after the touch test of Task 39 found none, and before anything flows:
  - **Stone.** Start value below holds water in air or `displace`, and so does the current one: take that water's class; missing → `LAVA_ASLEEP`; small → `h.petrify(volumeOf(current))`; `h.put(x, y − 1, z, STONE << 8)`; `LAVA_DONE`.
  - **A dry voxel D that lava would enter**: the voxel under evaluation, for endless lava; and each dry target of the small plan, for small lava. Ask `h.waterWouldEnter(D)` just before the write. Missing → `LAVA_ASLEEP`, nothing written. 1 → for small lava that target counts as closed and the plan is made again without it; for endless lava nothing is written. In both cases wake, with turn `'any'`, D and every voxel above and beside D that holds water, and answer `LAVA_AGAIN`. (Waking all the water there, not only the one that would act, is **(plan)**: it costs at most five evaluations and needs no second answer from the hook.)

- [ ] **Step 6: Run and pass**: `H npx vitest run --project unit test/unit/lavaStep.test.ts test/unit/fluidStep.test.ts test/unit/fluidSim.test.ts --maxWorkers=4`.

- [ ] **Step 7: Commit** `feat(sp7e): lava turns the water under it to stone, and water wins a dry voxel`, paths: `src/sim/lavaStep.ts src/sim/fluidSim.ts test/harness/lavaScenarios.ts test/harness/simScenarios.ts test/unit/lavaStep.test.ts`. Then Select. If a rule of the lava needs a second exception to pass, STOP: it goes to the user as a simplification, not into the code.

**Push:** with 36-47.

---

### Task 41: A body inside new rock

Spec: S §10.4, last point. Lava can now turn to rock around a player. Today a body inside a block is lifted to the first free height with no limit: from a cave, to the surface. The new order: up, at most 3 blocks; then, at the same height, the body's own cell first and then the 4 cells beside; then, as the last resort, today's full lift, so that the player is never left inside rock.

**Files:**
- Modify: `src/player/walk.ts`: `unstuck` (:157), its comment, the module comment (:29-31), a constant beside `UNSTUCK_MAX_Y` (:79)
- Modify, only if its pin fails: `src/ui/world/teleport.ts` (:27, a comment) and the line of the master spec that `test/arch/masterSpec.test.ts` (:1616) pins
- Test: `test/unit/walk.test.ts` (describe `'the unstuck scan …'`, :499), `test/unit/teleport.test.ts`, `test/unit/zeroAlloc.test.ts`

**Interfaces:**
- Consumes: `bodyIntersects(r: VoxelReader, x: number, y: number, z: number): boolean` (`src/player/physics.ts`), `UNSTUCK_MAX_Y` = 400, the test helpers `canned({ floorTop })`, `.set(x, y, z, state)`, `createWalkState`, `setFeet`, `walkTick`, `expectNoAllocation`.
- Produces: `export const UNSTUCK_NEAR = 3;` in `walk.ts`; `unstuck(w: WalkState, r: VoxelReader): void`, same signature.

- [ ] **Step 1: The failing tests.** `rockCorridor(open)` is `canned({ floorTop: 100 })` (stone below y 100) with air set at (0, 64, 0) and (0, 65, 0), and also at (1, 64, 0) and (1, 65, 0) when `open`; then both voxels of x 0 are set to `COBBLESTONE`: the rock that formed on the player.

```ts
test('rock formed around a body in a corridor 2 high, open to the east: it is set beside, not lifted to the surface (S §10.4)', () => {
  const r = rockCorridor(true);
  const w = createWalkState();
  setFeet(w, 0.5, 64, 0.5);
  walkTick(w, r, 0, 0, false, false, false);
  expect([w.px, w.py, w.pz]).toEqual([1.5, 64, 0.5]);
  expect([w.x, w.z]).toEqual([1.5, 0.5]);
  expect(w.y).toBeCloseTo(64, 6);
});
test('the 4 cells closed too: today\'s full lift', () => {
  const r = rockCorridor(false);
  const w = createWalkState();
  setFeet(w, 0.5, 64, 0.5);
  walkTick(w, r, 0, 0, false, false, false);
  expect([w.px, w.py, w.pz]).toEqual([0.5, 100, 0.5]);
});
```
And: `'3 blocks up is still a lift, 4 is not when a side is free'` (air at 3 above with the east open: lifted 3, x unchanged; air first at 4 above with the east open: moved east); `'the order beside is W, E, N, S'` (all four open: x −0.5); `'an unpublished column beside is no way out'` (east open but unpublished, north open: moved north); `'moving allocates nothing'` in `zeroAlloc.test.ts` with `expectNoAllocation` around a `walkTick` that starts each time inside the rock (`setFeet` before it is outside the measured call if it allocates).

- [ ] **Step 2: See them fail**: `npx vitest run --project unit test/unit/walk.test.ts --maxWorkers=4`; the first test reads y 100.

- [ ] **Step 3: Implement.** Not inside a block: return, nothing changed. Then: 1 … `UNSTUCK_NEAR` blocks up (keeping the fraction, never past `UNSTUCK_MAX_Y`), the first free one wins. Then the body's own cell, W (x − 1), E (x + 1), N (z − 1), S (z + 1) at the original height, keeping the fractions, clamped so that the body fits wholly inside the cell, the first free one whose cell reads a published column (`r.blockAt(…) ≥ 0`) wins **(plan: an unpublished column never collides, so it would look free)**. Then today's loop from the original feet. Whatever moved the body sets `vy` to 0 and leaves `vx`, `vz` as today **(plan)**. The tick after it starts from there, so `px`, `py`, `pz` are the new place, as today. No array, no closure.

- [ ] **Step 4: Run and pass**: `H npx vitest run --project unit test/unit/walk.test.ts test/unit/teleport.test.ts test/unit/zeroAlloc.test.ts --maxWorkers=4`, then `npx vitest run --project arch test/arch/masterSpec.test.ts --maxWorkers=4`. Every older case of the describe stays as it is: they lift 3 or less, or have the 4 cells closed.

- [ ] **Step 5: Commit** `feat(sp7e): a body inside new rock steps aside before it is lifted`, paths: `src/player/walk.ts test/unit/walk.test.ts test/unit/zeroAlloc.test.ts` and, only if the pin failed, `src/ui/world/teleport.ts docs/superpowers/specs/2026-09-26-architecture-design.md test/arch/masterSpec.test.ts`. Then Select.

**Push:** with 36-47 (it may land earlier: it stands alone).

---

### Task 42: Lava placed in older worlds

Spec: S §12.3, §12.2. In worlds saved before this version, lava from a bucket or a paste is stored as a plain source with bit 7 clear. Read by the new rules it would be **endless**. So once, at the open and before any edit, every lava **entry** gains bit 7, and so does lava in the saved history. The columns are marked dirty, and the kept world record says `lavaSim: 1` in the same flush. Nothing moves until something touches it. Water had the same step in an earlier version, marked by `fluidSim: 1`: follow its path at every place.

Known and accepted: a ladder placed inside natural lava has an entry, so that voxel's lava becomes small.

**Files:**
- Modify: `src/persist/saves.ts` (`WorldRecord` :55, `parseWorldRecord` :237, `migrateFluidValue` :616, `migrateHistoryFluid` :626); `src/workers/protocol.ts` (`LoadMsg` :848, its guard :1066); `src/workers/simHandler.ts` (`migrateColumn` :359, `runLoad` :410); `src/engine/simClient.ts` only if it builds the message field by field; `src/ui/world/worldPage.ts` (`openRequest` :3687, `oldSaveHistory` :3842, `newWorldRecord` :4206, the `record` post :4836, `markChanged` :6488, and every kept record that sets `fluidSim: 1`: find them with `grep -n "fluidSim" src -r`); `src/ui/worldsMenu.ts` (:204); `src/persist/wiworld.ts` (`readWiworld` :149, `todayRecord` :124); `test/harness/persistWorld.ts` (:300, the page's mirror)
- Test: `test/unit/saves.test.ts` (421, 444), `test/unit/simHandler.test.ts` (3121-3200, `loadMsg` :131), `test/unit/wiworld.test.ts`, `test/unit/worldPage.test.ts` (3213-3340, 3533-3620), `test/unit/protocol.test.ts` (821-830), `test/unit/worldsMenu.test.ts` (:307), and the four files whose messages or records carry `fluidSim` (`simClient.test.ts:145`, `harnessHelpers.test.ts:46`, `bench.test.ts:1777`, and `test/integration/edit.test.ts:645`); `test/integration/caveSavedWorld.test.ts` (one case)

**Interfaces:**
- Consumes: `currentSchema(w: WorldRecord): WorldRecord` (Task 27), `WIWORLD_VERSION` 2 (Task 28), the history step's `tool` mark (Task 9), which every rebuild of a step keeps.
- Produces: `WorldRecord.lavaSim?: 1` (kept by `parseWorldRecord` only when it is exactly 1); `LoadMsg.lavaSim: boolean` (required by the guard); `migrateFluidValue(v: number, type: number = FLUID_WATER): number`; `migrateHistoryFluid(steps: readonly HistoryStep[], type: number = FLUID_WATER): HistoryStep[]`.

- [ ] **Step 1: The failing tests.**

```ts
test('migrateFluidValue on lava: bit 7 is added once, and only to lava (S §12.3)', () => {
  const lava = LAVA_SOURCE;                                  // AIR << 8 is 0
  expect(migrateFluidValue(lava, FLUID_LAVA)).toBe(lava | FLUID_FINITE);
  expect(migrateFluidValue(lava | FLUID_FINITE, FLUID_LAVA)).toBe(lava | FLUID_FINITE);
  for (const v of [NO_VALUE, WATER_SOURCE, STONE << 8]) expect(migrateFluidValue(v, FLUID_LAVA)).toBe(v);
  expect(migrateFluidValue(lava)).toBe(lava);                // water's pass leaves lava alone
});
```
  - `saves.test.ts`: `migrateHistoryFluid(steps, FLUID_LAVA)` changes `before` and `after`, keeps `tool`, and returns an untouched step as the same object. `parseWorldRecord` keeps `lavaSim: 1` and drops `lavaSim: 2`.
  - `simHandler.test.ts`, beside :3136: `'a load with lavaSim false turns every lava entry without bit 7 into small lava, leaves water, and marks those columns dirty'`; `'with lavaSim true nothing changes and nothing is dirty'`; `'a load with neither field runs both steps'`; `'after it, 2 s of ticks write nothing'`.
  - `protocol.test.ts`: a `load` without `lavaSim`, or with 1 in its place, is refused.
  - `wiworld.test.ts`: `'a file without the field: the import turns its lava small, in the columns and in the history, and the record says lavaSim 1 and number 7'`; each column's genKey and ticks are equal before and after; a file **with** the field gives its columns back byte for byte; `wiworldHash` of a dump does not migrate, so an export and its import of a world with the field hash equal, as today.
  - `worldPage.test.ts`: the kept record of a world without the field carries `lavaSim: 1`; the `record` post is sent and the autosave is told of a change when **either** field is missing; `newWorldRecord` and the menu's `createdRecord` carry both; the history is owed (`historyOwed`) when only lava changed.
  - `caveSavedWorld.test.ts`: `'an older world with a lava bucket opens still, is migrated once, and once more when it closed before its first flush'`: a stored world with `fluidSim: 1`, no `lavaSim`, one entry `LAVA_SOURCE` on open ground and one history step that placed it. Open: the entry reads `LAVA_SOURCE | FLUID_FINITE`; 100 ticks write nothing; close without a flush: the store is unchanged; open again: the same; flush: the stored record says 1, the column has bit 7; a third open changes nothing and marks nothing dirty. The undo of the history step is accepted.

- [ ] **Step 2: See them fail**: `lavaSim` does not exist; lava comes back without bit 7.

- [ ] **Step 3: Implement.** Both passes run at the same places, water's by `fluidSim`, lava's by `lavaSim`; a record that lacks `fluidSim` also lacks `lavaSim`. In `openRequest`, the record **written at the open** (the `rewrite`) must not carry `lavaSim: 1` when no column was re-encoded with it: the field is written only by the flush that writes the migrated entries, or a tab closed in between would never migrate. Do as the code does for `fluidSim` there. In `todayRecord` the bytes are returned as they are when no remap is needed; when the file lacks the field, decode, migrate and encode them again with the decoded genKey and ticks. Only `readWiworld` asks for that.

- [ ] **Step 4: Run and pass**: `H npx vitest run --project unit test/unit/saves.test.ts test/unit/simHandler.test.ts test/unit/wiworld.test.ts test/unit/worldPage.test.ts test/unit/protocol.test.ts test/unit/worldsMenu.test.ts test/unit/simClient.test.ts test/unit/harnessHelpers.test.ts test/unit/bench.test.ts --maxWorkers=4`, then `H npx vitest run --project integration --project integration-serial test/integration/caveSavedWorld.test.ts test/integration/edit.test.ts --maxWorkers=4`.

- [ ] **Step 5: Commit** `feat(sp7e): lava placed in older worlds becomes small lava at the open`, paths: every file changed above, named one by one. Then Select.

**Push:** with 36-47.

---

### Task 43: Buckets and lava

Spec: S §7.6, §7.7.

**Where a full bucket pours.** Today its ray passes through every fluid and pours across the face of the block it hits. Over a lava pool that is the pool's floor, out of sight. New, for both full buckets: the ray also stops at the first **lava** voxel, and the bucket pours into the voxel in front of the face it entered by. It still passes through water. With the eye inside lava it passes through lava too. It reads the world through the reveal's mask, so lava that is not shown yet is passed.

| Action | Result |
|---|---|
| Lava bucket on air, or on lava | 8/8 of **small** lava (`LAVA_SOURCE \| FLUID_FINITE`, 160) |
| Lava bucket aimed through water | replaces the water voxel at the bottom (it then hardens to obsidian) |
| Water bucket on lava | 8/8 of small water in front of the lava |
| Either bucket where its own fluid already is | nothing: no edit |
| Empty bucket on small lava | up to 8 eighths within the gather's reach, one undo step, as water |
| Empty bucket on endless lava | nothing changes and the bucket fills (Task 38 answers it, Task 23 fills it) |

**Files:**
- Modify: `src/player/raycast.ts` (`castRay`, `castRayFrom`, module comment); `src/player/interaction.ts` (module comment :15, `BUCKET_WATER` :67, `placeAt` :173-175); `src/sim/edits.ts` (`editedValue`'s bucket branch, `gatherPlan` :503); `src/ui/world/worldPage.ts` (`createClickQueue`'s `place`, near :2300); `src/ui/world/bucketSlot.ts` only if its test fails
- Test: `test/unit/raycast.test.ts` (describe `'castRay'` :86, allocation :198), `test/unit/interaction.test.ts` (:259-299, :353-359, :380-384 expect plain `LAVA_SOURCE` today → 160), `test/unit/simEdits.test.ts` (:1852, the `'lava'` gather case), `test/unit/worldPage.test.ts` (describe `'createClickQueue …'` :2320; the bucket case :2414 and the masked reader :2427), `test/unit/bucketSlot.test.ts`, `test/unit/zeroAlloc.test.ts`

The queue's tests live in `worldPage.test.ts`. `raycastVisible.test.ts` and `clickAction.test.ts` are about other things (section visibility, clicks on the map): do not touch them.

**Interfaces:**
- Consumes: `castRay(read, ox, oy, oz, dx, dy, dz, reach, mode, out)`, `castRayFrom(read, ray, reach, mode, out)`, `GATHER_RADIUS`, `GATHER_MAX_VOXELS`, `createClickQueue(o).run(hit, read, edits)` (`read` is masked, `edits` is not), `afterTake`, `afterPour` (Task 23), the notices `LAVA_MOVED_UNDO`, `LAVA_MOVED_REDO`, `TURNED_TO_ROCK_UNDO`, `TURNED_TO_ROCK_REDO` (`blockHistory.ts`, Task 10).
- Produces: ray mode `'block' | 'fluid' | 'pour'`; `export const BUCKET_LAVA = LAVA_SOURCE | FLUID_FINITE` in `interaction.ts` (export `BUCKET_WATER` too); `gatherPlan(read: GatherRead, x: number, y: number, z: number): GatherPlan`, same signature, for both fluids.

- [ ] **Step 1: The failing tests.**

```ts
describe('mode \'pour\' (S §7.6)', () => {
  // A pool: stone below y 0, lava at y 0 … 2, air above. The eye at (0.5, 6, 0.5) looks straight down.
  test('stops at the first lava voxel, by the face it entered', () => {
    const h = castRay(pool, 0.5, 6, 0.5, 0, -1, 0, 10, 'pour', createRayHit());
    expect([h.hit, h.x, h.y, h.z, h.face]).toEqual([true, 0, 2, 0, FACE_UP]);
  });
  test('passes through water, and through lava with the eye in lava', () => {
    const over = castRay(water, 0.5, 6, 0.5, 0, -1, 0, 10, 'pour', createRayHit());
    expect([over.x, over.y, over.z]).toEqual([0, -1, 0]);
    const inside = castRay(pool, 0.5, 1.5, 0.5, 0, -1, 0, 10, 'pour', createRayHit());
    expect([inside.x, inside.y, inside.z]).toEqual([0, -1, 0]);
  });
  test('a block before the lava is hit first, as in mode \'block\'', () => { /* stone at y 4 → hit (0, 4, 0), FACE_UP */ });
});
```
Write the third test out with those values. Then:
  - `zeroAlloc.test.ts` / `raycast.test.ts` :198: `'pour'` allocates nothing.
  - `interaction.test.ts`: lava bucket into air → `value` 160; into a voxel holding water of any level → 160 over it; into a voxel holding lava of any kind → null; into a ladder → null, as today; water bucket into water → null; water bucket into a lava voxel (the eye in lava) → `BUCKET_WATER`.
  - `simEdits.test.ts`: `'a lava bucket writes small lava'`: the entry is 160; `'into lava it changes nothing'`: `prev` equal to `next`. The gather case at :1852: small lava 3/8 aimed with 2/8 at W and 6/8 at E (the walk takes W first): `eighths` 8, the last one left with 3/8 as `packFluid(FLUID_LAVA, 5, false, false, true)`; small water among them is never taken by a take on lava, nor lava by a take on water; endless lava is never walked through. `'a poured lava bucket at rest'` (with `GATHER_RADIUS` 2; if Task 21 made it 4, every cell gives 8 and the test says so): S §9.4's seven cells (2 in the middle, 1 in W, E, N, S and the second cells W and E): `eighths` 8 aimed at the middle, 7 at W and at E, 6 at N and at S, 4 at an outer cell (S §7.6).
  - `worldPage.test.ts`, queue: `'a full bucket pours on top of a pool, not at its floor'` (the frame's hit is the floor; the edit is at the voxel above the lava's top); `'lava that is not shown yet is passed'` (`read` masks it, `edits` does not: the edit is at the floor); `'a stone placed over a pool still goes to the floor'` (only buckets use the new ray); `'the empty bucket still casts \'fluid\''`.
  - `worldPage.test.ts`, history: undo of a lava bucket (a click step): with the voxel now `(AIR << 8) | lavaByte(6, false, true)` the notice is `LAVA_MOVED_UNDO`; with `OBSIDIAN << 8` it is `TURNED_TO_ROCK_UNDO`; nothing is written in either case.
  - `bucketSlot.test.ts`: `afterTake({ tool: 'emptyBucket' }, FLUID_LAVA, 8)` is `{ fluid: 'lava', once: true }`; with 7 eighths null; `afterPour({ fluid: 'lava', once: true })` is `{ tool: 'emptyBucket' }`; `afterPour({ fluid: 'lava' })` is null.

- [ ] **Step 2: See them fail**: mode `'pour'` does not type-check; the values read 32.

- [ ] **Step 3: Implement.** `castRayFrom`: in mode `'pour'` a voxel whose `fluidAt` is lava ends the ray as mode `'fluid'` ends at a fluid, unless the voxel that holds the eye is lava, tested once before the walk **(plan: by the voxel, not by the lava's surface height)**; blocks are hit as in mode `'block'`. `createClickQueue`: for a slot with `fluid`, cast `'pour'` with `read`, the eye, the look and the same reach as the empty bucket's, into a `RayHit` of its own, and give that hit to `placeAt` with `edits`; other slots keep the frame's `hit`. `placeAt` for lava: state `AIR` only, and a fluid function that answers −1 on lava, else `BUCKET_LAVA`. `editedValue`: in the bucket branch lava into lava keeps the current value. `gatherPlan`: the type is the aimed voxel's (water or lava); its three tests for `FLUID_WATER` and the byte it writes use that type.

- [ ] **Step 4: Run and pass**: `H npx vitest run --project unit test/unit/raycast.test.ts test/unit/interaction.test.ts test/unit/simEdits.test.ts test/unit/worldPage.test.ts test/unit/bucketSlot.test.ts test/unit/zeroAlloc.test.ts test/unit/blockHistory.test.ts --maxWorkers=4`.

- [ ] **Step 5: Commit** `feat(sp7e): buckets pour on lava and take small lava`, paths: `src/player/raycast.ts src/player/interaction.ts src/sim/edits.ts src/ui/world/worldPage.ts test/unit/raycast.test.ts test/unit/interaction.test.ts test/unit/simEdits.test.ts test/unit/worldPage.test.ts test/unit/bucketSlot.test.ts test/unit/zeroAlloc.test.ts`. Then Select.

**Push:** with 36-47.

---

### Task 44: F1 and F3 with lava

Spec: S §15. F1 says: after an edit the fluids move, come to rest and keep their volume, the same way on every run. F3 says: nothing moves in a world nobody touched, and a tick stays near what an edit woke. Both get lava cases. **The old parts keep their fixtures, their bounds and their file** (`fluidSim.metric.ts`); the new cases are parts of their own.

**Files:**
- Modify: `test/metrics/lavaSim.metric.ts` (made by Task 20), `test/harness/lavaScenarios.ts`, `test/harness/simScenarios.ts` (`DT1_LAVA_REGION`, `SimScenario`, `runScenario`, `ScenarioRun`), `test/harness/restState.ts` (`auditRest`), `test/thresholds.ts` (rows F1 near :321, F3 near :334), `test/thresholds.lock.json` (by its script only), `test/harness/fileCost.ts`, `docs/superpowers/specs/2026-12-24-sp7e-lava-and-tools-design.md` (its threshold log)
- Test: the metric itself; `test/unit/shards.test.ts`, `test/unit/fileCost.test.ts`, `test/arch/thresholds.test.ts`, `test/unit/metric.test.ts`, `test/unit/fluidSim.test.ts`, `test/unit/simHarness.test.ts`

**Interfaces:**
- Consumes: `runScenario`, `ScenarioRun` (`ticks`, `atRest`, `log`, `absorbed`, `absorbedLava`, `editEighths`, `lavaEditEighths`, `lavaHardened`, `waterPetrified`), `finiteEighths(world, box, type)`, `contactsLeft(w, box)`, `lavaPool`, `cutBoxOf` and the scenarios of Tasks 36-40; `storeSimRunOf(o)` and `StoreSimRun.edit(edits)`, `.tick()`; `idleStoreWorld`, `pendingVoxels`, `fluidComponent`, `shellOf`, `SCENARIO_REST_MAX` = 20,000; `sparseSettle(type, …)`, `openSources(…)` (`seams.ts`: it answers `{ water, lava }`); `DRY_BASINS` (Task 20).
- Produces:
  - rows, all `activeFrom: 'SP7e'`, `tiers: ['quick', 'full']`: `F1.lavaTickLogDiffs`, `F1.lavaVolumeDrift`, `F1.lavaReturnMismatch`, `F1.lavaRestState`, `F1.contactsLeft` with `max: 0`; `F1.lavaRestTicks` with `max: 20_000`; `F3.lavaIdleTicks`, `F3.lavaIdleDiffEntries`, `F3.lavaTicksOutsideFront` with `max: 0`
  - `auditRest(run, interior, type: number = FLUID_WATER): RestAudit`
  - `simScenarios.ts`: `export const DT1_LAVA_REGION = { seed: '42', profile: 'default', cx0: 0, cz0: -6, w: 17, h: 17 } as const;` **(plan)**: the engine's disc of radius 4 around column (8, 2), which holds the window's 36 columns 6 … 11 × 0 … 5 (x 96-191, z 0-95, 71 lava voxels that touch water), and the 4 rings the classifier reads. Task 45 runs on it too.
  - `lavaScenarios.ts`: `LAVA_FIXTURES: readonly (() => SimScenario)[]`; `naturalContact(run: StoreSimRun): readonly [number, number, number]`

- [ ] **Step 1: The fixtures.** `LAVA_FIXTURES`, each at rest before and after, each volume counted over its `meta.box`:

| Name | World | Edits |
|---|---|---|
| `lavaBreakAndPlug` | Task 36's | break, then plug |
| `lavaCutOpen`, `lavaCutWalled` | `lavaPool(false)`, `lavaPool(true)` | the 16 × 8 × 16 box cut; the walled one then loses the wall voxel (−9, −10, 0) and gets it back |
| `smallPoolOpened` | a generated small pool 5 × 5 × 2 in a stone bank over a floor 3 lower | the bank broken at the lower layer |
| `lavaBucket` | a stone plane with a one-block step | small lava 8/8 beside the step |
| `lavaPaste` | a slope of 8 steps | a 3 × 1 × 3 slab of `LAVA_SOURCE` pasted (`still`, `tool`) at its top |
| `lavaAndDrying` | a stone plane | small water 8/8 and, 6 blocks away, small lava 8/8, with `drying: { restTicks: 60, stepTicks: 20 }` |
| `lavaBesideStream` | Task 40's | the corridor opened |
| `contactGroup` | Task 39's | the block above one meeting voxel broken |

A cut is one edit step whose edits are what `cutBoxOf` would send. `runScenario` applies a step's edits one by one, so a scenario's cut and paste steps need a mark: `SimScenario.cuts?: ReadonlyMap<number, ScenarioBox>`, by step number, applied through `cutBoxOf` in place of the step's edits. The slab of `lavaPaste` goes edit by edit: nothing ticks in between. `runScenario(s, maxTicks, o: { drying?: Drying } = {})` passes `drying` to `createScenarioSim`; with it, a step is at rest when nothing is pending **and** `nextTimer()` is −1. `ScenarioRun` gains `evaporated: number`. Without `cuts` and `drying` it runs as before: `simHarness.test.ts` and `fluidSim.metric.ts` stay green unedited.
Every fixture runs with `SCENARIO_REST_MAX`, not `rest()`'s 2,000 ticks: by the model `smallPoolOpened` takes about 6,700 ticks and 25,000 evaluations, `lavaPaste` about 960 and `lavaBucket` 180. In `lavaAndDrying` each fluid reaches 2 cells, so one dry cell stays between them: do not put the two nearer than 6 blocks. No real pool becomes a fixture: 5 of the 52 that Task 7 read would pass 20,000 ticks (S §9.4).

- [ ] **Step 2: The failing metric.** In `lavaSim.metric.ts` one `metricTest('F1', ['lavaTickLogDiffs', 'lavaVolumeDrift', 'lavaReturnMismatch', 'lavaRestTicks', 'lavaRestState', 'contactsLeft'], …, 600_000, { outName: 'F1.lava' })` and one `metricTest('F3', ['lavaIdleTicks', 'lavaIdleDiffEntries', 'lavaTicksOutsideFront'], …, 600_000, { outName: 'F3.lava' })`. On fast the file stays a skipped test, as Task 20 left it.
  - `lavaTickLogDiffs`: every fixture run twice from fresh worlds; the log entries that differ, position by position, plus the difference in length.
  - `lavaVolumeDrift`: Σ over the fixtures of |before + edits − after − left|, for each fluid. Left, for water: absorbed + evaporated + `waterPetrified`; for lava: `absorbedLava` + `lavaHardened`.
  - `lavaReturnMismatch`: after `lavaBreakAndPlug`, `lavaCutOpen` and `lavaCutWalled`: voxels whose value is not the generated one, bit 6 aside, plus their entries. In `lavaCutWalled` the glass and the dry room are the state to return to: compare with the world just after the cut.
  - `lavaRestTicks`: the most ticks of any fixture; one not at rest counts 20,001.
  - `contactsLeft`: Σ `contactsLeft` over the fixtures at rest, plus the real group of Step 3.
  - `lavaRestState`: Step 3's `auditRest(run, interior, FLUID_LAVA)`: `stoppedShort + sourceless`, the two counts `F1.restState` sums for water; the others are recorded. `interior` is the 3 × 3 columns around the edit. Read it once before the first edit too: what is there then is the generator's, so the part is the reading after minus the reading before, not under 0 **(plan)**, and both are recorded.
  - `F3.lavaIdleTicks`, `lavaIdleDiffEntries`: the ticks with an update and the entries written over 2,000 ticks with no edit, in three worlds: `DT1_LAVA_REGION` (assert that its interior holds > 0 lava voxels touching water and > 0 standing lava); a dry paste of 16 × 8 × 16 stone on dry ground there with no fluid within 8 blocks (**0** voxels scheduled; its entries are the paste's own and are not counted); an older save: the same region with `diff` holding 32 thin films (2/8, bit 7) on dry ground and one lava source with bit 7, loaded without ticks.
  - `F3.lavaTicksOutsideFront`: for the bank break of `lavaBreakAndPlug` and for `smallPoolOpened`, as `frontRun` in `fluidSim.metric.ts` reads it, with lava's connected fluid counted as water's is.

- [ ] **Step 3: The real place.** One `storeSimRunOf({ ...DT1_LAVA_REGION, workerDir: `lavaSimWorker-${currentTier()}`, disc: 4 })` (a worker folder of its own, since files run side by side), used in this order:
  1. The idle run above.
  2. `naturalContact(run)`: the first voxel of the window, in the order cz, cx, index in the column, that holds generated lava in air with generated water beside or above it. No such voxel → the test fails with that message.
  3. A box of 5 × 5 × 5 around it is cut (`still`, `tool`) and the world runs to rest; the cut is undone through `run.edit` with the step's entries (`tool`, `expect` the entries after, `generatedExpect` where there was none): **accepted**, every voxel of the box as before the cut. Then rest again **(Review Focus 5, on real terrain)**.
  4. The same box copied and pasted (`still`, `tool`) onto dry air 24 blocks higher or the first height where the box is dry air with a block of dry air around it, run to rest, undone, redone, run to rest: each accepted.
  Each "run to rest" here stops at `SCENARIO_REST_MAX` ticks and then fails with the count of what is pending **(plan)**: the model gives about 11,000 at most for real pools 2 deep or less, as the small ones that touch water here are. A run that passes it is a STOP with its figures, not a higher limit.
  5. The block beside the contact is broken by a click and the world runs to rest. `contactsLeft` over the fluid connected to the edited voxels (`fluidComponent`) is 0. `auditRest` for lava is read here.

- [ ] **Step 4: `auditRest` for lava.** The new last parameter replaces `FLUID_WATER` at each place it is named: `openSources(…)[type === FLUID_LAVA ? 'lava' : 'water']`, `sparseSettle(type, …)`, the `through` test (a voxel holding the other fluid is shut), and the tests of the voxel's own fluid. Its tests are in `test/unit/fluidSim.test.ts` (near :2904, with the helper `runOf(w)`): add `'auditRest reads lava'`: on `endlessPlane()`'s world after one more `generate()`, so that its flows stand, `{ ...NONE, refVoxels: 25 }` (the source and its 24 flow voxels); with the voxel (1, 1, 0) written dry, `stoppedShort` is 1 or more and `sourceless` 0; the same calls without the type still read water (`refVoxels` 0).

- [ ] **Step 5: See it fail** for each part once, by a change made and taken back: a lost eighth in `planLava` (volume), a `Math.random` tie (log), a skipped wake after rock (`contactsLeft`). Note in the report which part caught which.

- [ ] **Step 6: Rows and lock.** Add the nine rows; `npm run test:accept-thresholds` (with H); one line per row in the spec's threshold log. `npx vitest run --project arch test/arch/thresholds.test.ts --maxWorkers=4`, then `npx vitest run --project unit test/unit/metric.test.ts --maxWorkers=4` (it checks that each part has exactly one `metricTest`).

- [ ] **Step 7: Read the time.** `H env METRICS_TIER=quick npx vitest run --project metrics-quick test/metrics/lavaSim.metric.ts --maxWorkers=4`. Put the measured seconds in `FILE_COST` (quick). **The projection for `persist-render`** = the job's seconds on an EPYC 7763 that Task 20 read + the seconds that this file grew by here × Task 20's ratio. (A sum of seconds read on the laptop says nothing about CI's slowest machine.) Over 300 s → STOP and report the sums; do not cut a case.

- [ ] **Step 8: Commit** `test(sp7e): F1 and F3 with lava`, paths: `test/metrics/lavaSim.metric.ts test/harness/lavaScenarios.ts test/harness/simScenarios.ts test/harness/restState.ts test/harness/fileCost.ts test/unit/simHarness.test.ts test/unit/fluidSim.test.ts test/thresholds.ts test/thresholds.lock.json docs/superpowers/specs/2026-12-24-sp7e-lava-and-tools-design.md`. Then Select, with its `QUICK` line for this file.

**Push:** with 36-47.

---

### Task 45: DT1 with lava, a reaction, a timer and a reload

Spec: S §15 (`DT1`), S §9.2 ("to prove"). DT1 says: the same world and the same edits give the same bytes, whatever the order and the number of threads, and also when the world is saved and loaded in the middle. Today's run has only water. This one has lava, rock made in the run, a film that is drying, and a reload in the middle of all three. It is a second region in a file of its own; the old run does not change.

**Files:**
- Create: `test/metrics/dt1Lava.metric.ts`
- Modify: `test/harness/simScenarios.ts` (`Dt1SimOptions`, `runDt1Sim` :1748, `runDt1SimReloaded` :1770, `dt1Engine`, `dt1Advance`, `dt1Hash`, `Dt1SimRun`); `test/thresholds.ts` (row DT1 near :103), `test/thresholds.lock.json` (by its script); `.github/scripts/metricShards.mjs` (`persist-render`, or the shard that Step 6 names), `test/harness/fileCost.ts`, `test/unit/shards.test.ts`; the spec's threshold log
- Test: the metric; `test/metrics/dt1Sim.metric.ts` unchanged and green

**Interfaces:**
- Waits for: Task 20's reading of `persist-render` on an EPYC 7763 (its Step 10).
- Consumes: `DT1_LAVA_REGION` (Task 44), `DT1_SIM_REGION`, `DT1_SIM_EDITS`, `DT1_SIM_MAX_UPDATES` = 64, `DT1_SIM_TICKS` = 400, `simStateHash(diffs, sim, genKey)`; `FluidSimOptions.drying` (Task 17), `FluidSim.timerCount()`, `CLOCK_BASE_TICKS` = 30 (Task 34); in a decoded tick's `packedPos`: bits 0-16 the index (`TICK_INDEX_MASK`), bit 17 the timer mark, bits 18-30 the age in steps (`tickAge`), bit 31 lava's turn (`TICK_LAVA_TURN`, Task 35).
- Produces:

```ts
export interface Dt1Edit { readonly atTick: number; readonly edits: readonly Edit[] }
export interface Dt1Case {
  readonly region: { readonly seed: string; readonly profile: 'default'; readonly cx0: number; readonly cz0: number; readonly w: number; readonly h: number };
  /** Of its own, since files run side by side: `dt1LavaWorker-<tier>`. */
  readonly workerDir: string;
  readonly edits: readonly Dt1Edit[];
  readonly drying?: Drying;
}
/** `o.of` absent: today's region and edits. */
export interface Dt1SimOptions { /* today's four fields, and */ readonly of?: Dt1Case }
/** drying: { restTicks: 60, stepTicks: 20 }, so that films dry inside the 400 ticks. */
export const DT1_LAVA: Dt1Case;
```
  `Dt1SimRun` gains `lavaAtReload`, `timersAtReload`, `agedAtReload` (0 without a reload) and `rock`: the entries whose state is `OBSIDIAN`, `COBBLESTONE` or `STONE` over a generated fluid voxel. `DT1.simLavaDiffs: { max: 0, activeFrom: 'SP7e', tiers: ['quick', 'full'] }`.

- [ ] **Step 1: Find the edits** with a scratch script in `.superpowers/sp7e/reads/` (never committed) over `DT1_LAVA_REGION`'s window, columns 6 … 11 × 0 … 5, in the order cz, cx, index in the column. List them by tick: 0, 20, 60, 100. Take the **first** place that fits each line; write its coordinates and the value seen into `DT1_LAVA.edits`, each with a comment that says what it is:
  - tick 0, a click: a block with standing generated lava on one side and dry air on the opposite side and below that air: lava runs out.
  - tick 60, a click: small water, `WATER_SOURCE | FLUID_FINITE`, into dry air on flat ground, no fluid within 8 blocks: it rests by about tick 80 as films of 1/8 and 2/8, whose first timers (60 ticks) still run at tick 109.
  - tick 20, a click: a block that touches a generated lava voxel which has generated water beside it: a contact turns to rock.
  - tick 100, one batch: 12 × 2 × 12 of `WATER_SOURCE` pasted (`still`, `tool`) into dry air over ground inside the disc. Its 288 cells and their 384 outer neighbours ask for about 670 places; a step has 320 at the cap of 64, so about 350 still wait at tick 109. If the window has no such dry place, any box whose cells and outer neighbours together are 500 or more; write the two numbers in the comment.
  A line with no place in the window: search the disc's other columns in the same order, and say so in the comment.

- [ ] **Step 2: The failing metric**, on the model of `dt1Sim.metric.ts`. Three runs, all cold **(plan: no cache run; the old file proves the cache)**: spiral on 1 thread, straight; shuffled on 4 threads; spiral on 1 thread, saved and reloaded at tick **109**. Tick 109 is the last of a water step, so the step is committed; it lies between two lava steps (90-94 and 120-124), so lava waits in its queue **(plan)**. `simLavaDiffs` counts the runs whose hash differs from the first. Soft expects, each naming the figure:

```ts
expect.soft(r.lavaAtReload, 'ticks over lava, or over dry air beside it, in the trailers').toBeGreaterThan(0);
expect.soft(r.timersAtReload, 'running timers in the trailers').toBeGreaterThan(0);
expect.soft(r.agedAtReload, 'ticks left over by a full step in the trailers').toBeGreaterThan(0);
expect.soft(r.rock, 'rock made in the run').toBeGreaterThan(0);
```
  `metricTest('DT1', ['simLavaDiffs'], …, 600_000, { outName: 'DT1.simLava' })`; a recorded test writes each run's hash and seconds to `test/metrics/.out/DT1.simLava.recorded.json`. On fast, a skipped test as in `lavaSim.metric.ts`.

- [ ] **Step 3: See it fail**: the row, the region's option and `drying` do not exist yet.

- [ ] **Step 4: Implement.** The functions take the case; without `of` every value is today's, so today's hashes do not move. `dt1Apply` applies a batch: each `expect` checked before it, `run.edit(batch)`, and it must change something. `storeSimRunOf` passes `drying` on when given. The second engine's offset is `gridOf(109)` = 90, the last multiple of `CLOCK_BASE_TICKS` (Task 34 changed `gridOf`). `dt1Engine` sets the disc before the ticks are loaded, so the clock does not skip: the second engine first runs 19 empty ticks, as today's run does for its own base. `agedAtReload` counts the decoded ticks whose `tickAge(packedPos)` is above 0, `timersAtReload` those with bit 17, `lavaAtReload` those without bit 17 whose voxel, or one of whose 6 neighbours, holds lava. The voxel is found from the index in bits 0-16.

- [ ] **Step 5: Run** `H env METRICS_TIER=quick npx vitest run --project metrics-quick test/metrics/dt1Lava.metric.ts --maxWorkers=4` and the same for `dt1Sim.metric.ts`. A difference is a bug of determinism: find its first differing tick by comparing the logs of the two runs, and mend it in its module. If only the reloaded run differs, look first at the lava queue's turn and the timers.

- [ ] **Step 6: Placement.** Its measured seconds go to `FILE_COST`. The projection of Task 44's Step 7, now with both files' growth since Task 20 (`lavaSim` and `dt1Lava`) × the ratio: at most 300 s → the file joins `persist-render`. Over 300 s → it goes, before the push, to the shortest quick shard of the last CI run whose own time + this file's seconds × the ratio stays within its budget: 300 s, or 280 s for a shard that `metrics-merge` waits for. If none fits, STOP with the sums. Name the shard and the figures in the report. `npm run test:accept-thresholds`; its line in the spec's threshold log.

- [ ] **Step 7: Commit** `test(sp7e): DT1 with lava, rock, a timer and a reload`, paths: `test/metrics/dt1Lava.metric.ts test/harness/simScenarios.ts test/thresholds.ts test/thresholds.lock.json test/harness/fileCost.ts .github/scripts/metricShards.mjs test/unit/shards.test.ts docs/superpowers/specs/2026-12-24-sp7e-lava-and-tools-design.md`. Then Select.

**Push:** with 36-47.

---

### Task 46: Read — a lava front's cost

Spec: S §9.6, S §14. Lava gives light 15, so a front that enters a dark cave changes light in every voxel it reaches. What that costs in a tick has never been measured.

**The figure:** the time of one tick with its relight, p50, p95 and p99 in ms, taken twice, over every busy tick and over the ticks that commit a write of lava. The larger p95 decides: small lava ends in a long, quiet tail that would hide the front in the first (S §9.6). Two cases:
- `sim.lavaFront`: small and endless lava run out into a dark cave;
- `sim.lavaContact`: a contact group turns to rock.

**What each outcome changes**

| The larger p95 of the worse case | Then |
|---|---|
| 4 ms or less | nothing is changed; the figures are written down |
| above 4 ms | the writes of one lava step are committed over its 5 ticks (Step 4), and it is read again |
| still above 4 ms | STOP. The figures go to the user. |

**Files:**
- Modify: `test/bench/noise.bench.ts` (one more `test`, beside the one at :157), the spec's §14 (one line with the figures)
- Modify, only if the first reading is above 4 ms: `src/sim/fluidSim.ts` (`Engine.tick`, the condition that closes a step), `test/unit/lavaClock.test.ts`

**Interfaces:**
- Consumes: `storeSimRunOf`, `DT1_LAVA_REGION`, `naturalContact`, the edit at tick 0 of `DT1_LAVA`; `access.reserve()`, `access.takeCommitted(): { relightMs, groups, … }`; the way `busyTick` in the same file times `sim.tick(access.reserve())`.
- Produces: `test/metrics/.out/lava.bench.json`: `{ front: Row, contact: Row }`, `Row = { ticks, p50, p95, p99, max, relightP95, groupsMax, writesMax, lava: { ticks, p50, p95, p99 } }`, `lava` over the ticks that commit a write of lava. No row of `BENCH_ROWS`, no gate, nothing in the gated Chrome script.

- [ ] **Step 1: The rows.** `test('sim.lavaFront and sim.lavaContact: a tick with its relight (recorded, SP7e S §9.6)', …)`, skipped unless `LAVA_BENCH=1` **(plan: a full bench run must not grow)**. Front: from a fresh run, first dig a dark room by one `still` batch of air, 12 × 4 × 12, in solid rock beside a standing lava voxel of the window (the first place in the order cz, cx, index), and run to rest; then break the block between. Contact: a fresh run, the block beside `naturalContact` broken. Time each tick with at least one update until rest, at most 1,200 ticks, `takeCommitted()` outside the time. Three fresh runs of each; pool the ticks. Assert only that each case had at least 50 busy ticks and, for the front, at least one write of lava in each of 5 different lava steps; for the contact, that rock was made. Fewer than 50 for the contact is not a failure: print the number and pool 10 runs.

- [ ] **Step 2: Conditions.** AC online (`/sys/class/power_supply/ADP1/online` reads 1). A busy loop of 16 s with 6 threads and then 20, clocks sampled while busy: 20 threads near 1.3 GHz below 70 °C → STOP and ask the user for the reset. Load at or under 1.0, 6,000 MB free. `node test/tools/laptopParts.ts --check L1` (Task 3; not under H) reads all four and then waits until the load that its own clock check made has fallen again, 2 to 5 minutes; it must pass right before the reading.

- [ ] **Step 3: Read it**, twice: `H env LAVA_BENCH=1 npx vitest bench --run --reporter=verbose --project "bench (bench)" -t "sim.lavaFront"`. If the two p95 differ by more than 20 %, a third run; the middle one counts. Then the mesh time, once, by hand in Chrome with the built page: open the front's place at seed 42, break the block, and read the longest mesh time in the HUD while the lava runs. Write it down; it decides nothing.

- [ ] **Step 4: Only above 4 ms.** A lava step's evaluations are spread over its ticks: on a lava step, a tick takes at most ⌈due at the step's start ÷ 5⌉ evaluations, not under 32, and each tick commits what it wrote. Reads of the step's start must stay those of the step's first tick: the start view keeps the before-values of the whole step across its commits. First a test in `lavaClock.test.ts`: `'a lava step committed over its 5 ticks ends as one committed at once'`: the same world run both ways, equal at the last tick of every step, over the front of 1,500 voxels. Then all of `lavaStep`, `lavaClock`, `fluidSim` and `fluidSim.metric.ts` on fast; then Step 3 again.

- [ ] **Step 5: Write the figures** into the spec's §14 and the report. **Commit** `test(sp7e): the cost of a lava front, read`, paths: `test/bench/noise.bench.ts docs/superpowers/specs/2026-12-24-sp7e-lava-and-tools-design.md` and, if Step 4 ran, `src/sim/fluidSim.ts test/unit/lavaClock.test.ts`. Then Select.

**Push:** with 36-47.

---

### Task 47: Read — fairness under a flood; the push of moving lava

Spec: S §9.7 (the first decision rule). Water and lava share one queue and 256 evaluations a tick, so 1,280 places in a step of 5 ticks. A flood can fill every place. What has waited longest goes first, but lava has only one step in six.

**The figure:** the wait of lava, p95, in ticks: from the first tick of the lava step a lava entry first asked for, to the tick in which it is evaluated.

**What each outcome changes**

| Lava's wait, p95 | Then |
|---|---|
| 60 ticks or less (two lava steps) | nothing is added |
| above 60 | 160 of the 1,280 places of each **lava** step are kept for lava (Step 3); read again. Still above 60: STOP. |

**Files:**
- Modify: `test/metrics/lavaSim.metric.ts` (one recorded `test`), `test/harness/lavaScenarios.ts`, the spec's §9.7 (one line with the figure)
- Modify, only above 60: `src/sim/simLimits.ts`, `src/sim/fluidSim.ts` (`Engine.placeDue`, `Engine.deferDue`), `test/unit/lavaClock.test.ts`

**Interfaces:**
- Consumes: `FluidSimOptions.onEvaluate?: (tick, x, y, z) => void`, `isLavaTick` (Task 35); `ticksOf(cx, cz)`, whose `tickAge(packedPos)` (`src/persist/diffCodec.ts`) is the steps an entry has waited (Task 24; bit 31 is the turn, Task 35); the flood that holds the cap in `lavaClock.test.ts` (Task 35): move its builder to `lavaScenarios.ts` as `floodBesideLava(): SimScenario` if it is private there.
- Produces: `test/metrics/.out/F1.lavaWait.json`: `{ evaluated, p50, p95, max, floodAtCap }`; if the rule fires, `export const LAVA_STEP_PLACES = 160;`.

- [ ] **Step 1: The reading.** `floodBesideLava()`: water that keeps every step full for at least 1,200 ticks and, in its own channel in the same world, a lava spring's stream of at least 60 voxels that starts with the flood. At the first tick of every step read each lava voxel's steps waited from `ticksOf`; when `onEvaluate` names a voxel holding lava on a lava tick, its wait is 5 × those steps + (tick − the step's first tick). `test('F1 recorded: lava\'s wait beside a flood that holds the cap', …)`, quick and full. It asserts only that the flood used all 1,280 places in at least 90 % of the steps read (`floodAtCap`) and that at least 200 lava evaluations were read.

- [ ] **Step 2: Read it**: `H env METRICS_TIER=quick npx vitest run --project metrics-quick test/metrics/lavaSim.metric.ts -t "lava's wait" --maxWorkers=4`. The counts are exact, so once is enough.

- [ ] **Step 3: Only above 60.** The failing test in `lavaClock.test.ts`, `'a lava step under a flood keeps 160 places for lava'`: in each lava step with at least 160 lava entries due, at least 160 of them are evaluated; with fewer due, all of them; the places lava leaves free go to water in the same step, so a step with work still does 1,280 evaluations; a water step is as before. Then `LAVA_STEP_PLACES` in `simLimits.ts` and its use where a step's room is counted and where a full step's rest is moved on. Run `lavaClock`, `lavaStep`, `fluidSim`, `fluidSim.metric.ts` on fast, and Tasks 44 and 45's files on quick. Read again.

- [ ] **Step 4: Write the figure** into the spec's §9.7 and the report, and **commit** `test(sp7e): lava's wait beside a flood, read`, paths: `test/metrics/lavaSim.metric.ts test/harness/lavaScenarios.ts docs/superpowers/specs/2026-12-24-sp7e-lava-and-tools-design.md` and, if Step 3 ran, `src/sim/simLimits.ts src/sim/fluidSim.ts test/unit/lavaClock.test.ts`.

- [ ] **Step 5: Before the push of 36-47.** In this order, one heavy command at a time:
  1. `H npm test`.
  2. The quick metrics that Select prints from the parent of Task 36: `node test/tools/select.ts --base <that commit>`.
  3. G: the 68 goldens and `sp7e.registry`, in Node and Bun; `git diff --exit-code HEAD -- test/goldens.json` prints nothing. A golden that moved is a bug.
  4. Part L1 on the laptop: `node test/tools/laptopParts.ts L1`. `sim.tick` p95 at or under 4 ms and within 1.3 × the committed baseline. A miss is a STOP.
  Then the controller pushes, and the CI run must be green twice, at or under 6:00 of wall time with a cold cache. Read `persist-render` on an EPYC 7763 with both lava files in it: run that one job again until its first step names that CPU, as in Task 20's Step 10. At most 300 s; over it, `dt1Lava.metric.ts` moves by Task 45's Step 6, in a commit of its own. Write the seconds beside the projection.

**Push:** 36-47 together, block C's fifth push, green in CI twice; part L1 on the laptop before it.

---

## Block D: independent

### Task 48: What a current does to a body

Streams and falls will push the player (Task 49). This task writes the function that says which way and how much, from the water voxels the body touches.

**Files**
- Create: `src/player/current.ts`
- Modify: `.github/scripts/unitShards.mjs` (`LIVENESS`), `test/unit/shards.test.ts`, `test/harness/fileCost.ts` (`unit`: `current: 0.3`, an estimate)
- Test: create `test/unit/current.test.ts`

**Interfaces**
- Consumes: `VoxelReader { blockAt; fluidAt; publishedAt; collideTop? }` (`src/player/physics.ts:35`; an unpublished column reads −1 and 0); `isPassable(state)` (`src/world/blocks/fluidRules.ts:56`); `fluidType`, `fluidLevel`, `fluidFalling`, `fluidFinite`, `FLUID_WATER` (`src/world/blocks/fluid.ts`).
- Produces:

```ts
/**
 * The mean push of the water over the voxels x0 … x1, y0 … y1, z0 … z1 (both ends included) into `out[0..2]`: at most
 * one unit long, 0 without water. Returns the number of water voxels. Allocates nothing.
 */
export function currentInto(r: VoxelReader, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, out: Float64Array): number;
```

**The rule, for one water voxel** (volume = 8 − level):
- It falls: (0, −1, 0).
- Its level is 0: nothing. Sea, rivers and lakes stand at level 0.
- Else, over the 4 sides: a side holding water that does not fall counts (this volume − that volume) along the side; with bit 7 on **this** voxel (small water) only when the difference is 2 or more either way. A side that is dry, published (`blockAt >= 0`), passable (`isPassable`) and has water right below it counts this voxel's full volume (the lip of a fall). Any other side counts nothing. The sum, made one unit long, is the push; a sum of 0 is none.
- The answer is the sum of the pushes over **all** water voxels of the box, still ones included, divided by their number. Lava counts as no water.

- [ ] **Step 1: the failing test**, `test/unit/current.test.ts`:

```ts
import { describe, expect, test } from 'vitest';
import { currentInto } from '../../src/player/current';
import type { VoxelReader } from '../../src/player/physics';
import { FLUID_LAVA, FLUID_WATER, packFluid, WATER_SOURCE } from '../../src/world/blocks/fluid';
import { AIR, STONE } from '../../src/world/blocks/index';

const flow = (level: number): number => packFluid(FLUID_WATER, level);
const small = (n: number): number => packFluid(FLUID_WATER, 8 - n, false, false, true);
const FALL = packFluid(FLUID_WATER, 0, true);
/** Stone below y 10, air above; `cells` are fluid bytes by "x,y,z". */
function world(cells: Readonly<Record<string, number>>, state: (x: number, y: number, z: number) => number = (_x, y) => (y < 10 ? STONE : AIR)): VoxelReader {
  return { blockAt: state, fluidAt: (x, y, z) => cells[`${x},${y},${z}`] ?? 0, publishedAt: () => true };
}
/** The push of voxel (0, 10, 0) alone: its water count and its vector. */
function at(r: VoxelReader): [number, number, number, number] {
  const out = new Float64Array(3);
  const n = currentInto(r, 0, 10, 0, 0, 10, 0, out);
  return [n, out[0]! + 0, out[1]! + 0, out[2]! + 0];
}

describe('what pushes (SP7e spec §8)', () => {
  test('still water does not: the sea, a lake at level 0, a pond of small water at rest, dry air, lava', () => {
    expect(at(world({ '0,10,0': WATER_SOURCE, '1,10,0': WATER_SOURCE }))).toEqual([1, 0, 0, 0]);
    expect(at(world({ '0,10,0': WATER_SOURCE, '1,10,0': flow(1) })), 'level 0 beside a flow').toEqual([1, 0, 0, 0]);
    expect(at(world({ '0,10,0': small(4), '1,10,0': small(4), '-1,10,0': small(3) }))).toEqual([1, 0, 0, 0]);
    expect(at(world({}))).toEqual([0, 0, 0, 0]);
    expect(at(world({ '0,10,0': packFluid(FLUID_LAVA, 2), '1,10,0': packFluid(FLUID_LAVA, 4) }))).toEqual([0, 0, 0, 0]);
  });
  test('a stream points down its levels', () => {
    expect(at(world({ '-1,10,0': flow(2), '0,10,0': flow(3), '1,10,0': flow(4) }))).toEqual([1, 1, 0, 0]);
    const [, x, y, z] = at(world({ '0,10,0': flow(3), '1,10,0': flow(4), '0,10,1': flow(4) }));
    expect(x).toBeCloseTo(Math.SQRT1_2, 12);
    expect(z).toBeCloseTo(Math.SQRT1_2, 12);
    expect(y).toBe(0);
  });
  test('small water pushes from a difference of 2 on', () => {
    expect(at(world({ '0,10,0': small(4), '1,10,0': small(3) }))).toEqual([1, 0, 0, 0]);
    expect(at(world({ '0,10,0': small(4), '1,10,0': small(2) }))).toEqual([1, 1, 0, 0]);
  });
  test('the lip of a fall pushes with the full volume', () => {
    // Volume 5; east dry over water: +5; north a fuller flow (volume 6): −1 toward it, so +1 south.
    const open = (x: number, y: number): number => (y < 10 && x < 1 ? STONE : AIR);
    const [, x, , z] = at(world({ '0,10,0': flow(3), '1,9,0': FALL, '0,10,-1': flow(2) }, open));
    expect(x / z).toBeCloseTo(5, 12);
    expect(Math.hypot(x, z)).toBeCloseTo(1, 12);
    expect(at(world({ '0,10,0': flow(3) }, open)), 'dry over no water').toEqual([1, 0, 0, 0]);
    expect(at(world({ '0,10,0': flow(3), '1,9,0': FALL }, (_x, y) => (y < 10 ? STONE : _x === 1 ? STONE : AIR))), 'a block').toEqual([1, 0, 0, 0]);
    expect(at(world({ '0,10,0': flow(3), '1,9,0': FALL }, (cx) => (cx === 1 ? -1 : AIR))), 'not published').toEqual([1, 0, 0, 0]);
  });
  test('a fall pushes straight down', () => {
    expect(at(world({ '0,10,0': FALL, '1,10,0': flow(3) }))).toEqual([1, 0, -1, 0]);
  });
  test('the mean over the water voxels of the box, still ones counted', () => {
    const out = new Float64Array(3);
    const r = world({ '0,10,0': FALL, '0,11,0': FALL, '1,10,0': WATER_SOURCE, '1,11,0': WATER_SOURCE });
    expect(currentInto(r, 0, 10, 0, 1, 12, 0, out)).toBe(4);
    expect([...out]).toEqual([0, -0.5, 0]);
  });
});
```

- [ ] **Step 2: run it.** `npx vitest run --project unit test/unit/current.test.ts`. FAIL: the module does not exist.
- [ ] **Step 3: implement** `src/player/current.ts` by the rule. Add into `out` as you go; keep no array, object or closure, and call nothing that returns a fraction (a double returned by a call is boxed).
- [ ] **Step 4: run it.** PASS, 6 tests. `npx vitest run --project unit test/unit/shards.test.ts`: PASS.
- [ ] **Step 5: commit** the five paths: `feat(sp7e): the push of moving water on a body`. Then select.

**Push:** may go.

---

### Task 49: The walk is carried

A walking or swimming body in moving water is pushed by 0.014 blocks per tick each tick, times Task 48's vector. With the drag of water (0.8) that ends at 1.4 blocks a second.

| In water, blocks per second | No current | With it |
|---|---|---|
| Carried, doing nothing | 0 | 1.4 |
| Swimming sideways, against | 2.0 | 0.6 |
| Swimming sideways, along | 2.0 | 3.4 |
| Sinking, in a fall | 0.5 | 1.9 |
| Space, in a fall | 3.5 | 2.1 |

**Files**
- Modify: `src/player/walk.ts` (constants `:75`, `walkTick` `:178`, `walkStep`, the module comment), `src/ui/world/frameStep.ts` (`FrameStepDeps` `:99`, `:249`), `src/ui/world/worldPage.ts` (the page's `createFrameStep`, `:6504`; the bench's at `:5525` stays as it is)
- Test: `test/unit/walk.test.ts`, `test/unit/frameStep.test.ts`, `test/unit/worldPage.test.ts`, `test/unit/zeroAlloc.test.ts`, `test/unit/zeroAllocNoInline.test.ts`

**Interfaces**
- Consumes: `currentInto(r, x0, y0, z0, x1, y1, z1, out): number` (Task 48; both ends included).
- Produces:

```ts
/** A current's push, blocks per tick each tick (SP7e spec §8; Minecraft's, from memory). The user judges it: 0.007-0.020. */
export const CURRENT_PUSH = 0.014;
walkTick(w, r, wishX, wishZ, jump, down, sprint, carried = false): void
walkStep(w, r, held, yawDeg, dtS, eye, carried = false): void
// FrameStepDeps
/** Whether moving water pushes the walking body now (the page: the canvas holds the pointer lock); absent: never. */
carried?(): boolean;
```

- **Where:** in `walkTick`'s fluid branch, when `carried && water && !lava`, before the ladder's clamp: `currentInto` over the tick's voxel box (`x0`, `Math.floor(y)`, `z0`, `x1`, `y1`, `z1`) into a module-level `Float64Array(3)`, then `vx`, `vy`, `vz` each gain `CURRENT_PUSH` times its part. The upright part only when `loaded`.
- **So never:** ankle-deep (the `water` flag is already false below `FLUID_WADE_DEPTH`, 0.25), in lava, while flying (another path), with the pointer free. A ladder keeps its limits, because its clamp comes after.

- [ ] **Step 1: the failing tests.** In `walk.test.ts` (its helpers `canned`, `bodyAt`, `Keys`; `run` gains a last parameter `carried = false` that it passes on):

```ts
describe('moving water carries the body (SP7e spec §8)', () => {
  /** A stream toward +x: levels 1 … 6 at x −2 … 3, at every height. */
  const stream = canned({ floorTop: -Infinity, fluid: (x) => (x >= -2 && x <= 3 ? packFluid(FLUID_WATER, x + 3) : 0) });
  const fall = canned({ floorTop: -Infinity, fluid: () => packFluid(FLUID_WATER, 0, true) });
  /** Blocks per second on the 100th tick; the body is put back into x 0 … 1 each tick, so the stream never ends. */
  const speed = (r: WalkReader, k: Keys, carried: boolean): [number, number] => {
    const w = bodyAt(0.5, 100, 0.5, false);
    let d: [number, number, number] = [0, 0, 0];
    for (let i = 0; i < 100; i++) {
      d = run(w, r, 1, k, carried);
      w.x -= Math.floor(w.x);
    }
    return [20 * d[0], 20 * d[1]];
  };
  const near = (v: number, want: number): void => expect(Math.abs(v - want), `${v} vs ${want}`).toBeLessThanOrEqual(0.05);

  test('the table: idle 1.4, against 0.6, along 3.4, sinking in a fall 1.9, Space in a fall 2.1', () => {
    expect(CURRENT_PUSH).toBe(0.014);
    near(speed(stream, {}, true)[0], 1.4);
    near(speed(stream, { wishX: -1 }, true)[0], -0.6);
    near(speed(stream, { wishX: 1 }, true)[0], 3.4);
    near(speed(fall, {}, true)[1], -1.9);
    near(speed(fall, { jump: true }, true)[1], 2.1);
  });
  test('not carried: 0, 2.0, 2.0, 0.5, 3.5, as before', () => {
    near(speed(stream, {}, false)[0], 0);
    near(speed(stream, { wishX: -1 }, false)[0], -2);
    near(speed(stream, { wishX: 1 }, false)[0], 2);
    near(speed(fall, {}, false)[1], -0.5);
    near(speed(fall, { jump: true }, false)[1], 3.5);
  });
  test('not in ankle-deep water, not in lava, not in the sea', () => {
    const thin = canned({ floorTop: 100, fluid: (x, y) => (y === 100 ? packFluid(FLUID_WATER, x < 0 ? 6 : 7) : 0) });
    expect(speed(thin, {}, true)[0]).toBe(0);
    const lava = canned({ floorTop: -Infinity, fluid: (x) => (x >= -2 && x <= 1 ? packFluid(FLUID_LAVA, 2 * (x + 2)) : 0) });
    expect(speed(lava, {}, true)[0]).toBe(0);
    expect(speed(canned({ floorTop: -Infinity, fluid: () => WATER_SOURCE }), {}, true)[0]).toBe(0);
  });
  test('a ladder in a fall keeps its limits: up and held as without a current, sliding down at most 0.1175 a tick', () => {
    const r = canned({ floorTop: -Infinity, floor: () => LADDER, fluid: () => packFluid(FLUID_WATER, 0, true) });
    const ladder: WalkReader = { ...r, blockAt: () => LADDER };
    for (const k of [{ jump: true }, { down: true }] as Keys[]) expect(speed(ladder, k, true)[1]).toBe(speed(ladder, k, false)[1]);
    expect(speed(ladder, {}, true)[1]).toBeGreaterThanOrEqual(-20 * LADDER_V - 1e-9);
  });
});
```

  In the file's describe "the walk through the masked reader": a falling column listed and not yet revealed gives the same `vy` carried and not carried; after `m.openDisc()` the carried body's is lower by 0.014 · 0.8. In `frameStep.test.ts`, in walk mode with the rig's `fluid` a fall over the body: `carried: () => true` lowers `walk.vy` against a rig without `carried`, `carried: () => false` equals it, and with the fall unrevealed (the masked-reader test's payload) `true` equals it too. In `worldPage.test.ts`, a source pin as the file's others: the page's `createFrameStep` has `carried: () => document.pointerLockElement === canvas,` once. In both zero-allocation files one more case: `walkStep` with `carried` true in a stream and in a fall, under each file's own bound (`expectAtRest(allocationOver(call, …, ZERO_ALLOC_MAX))`).
- [ ] **Step 2: run it.** `npx vitest run --project unit test/unit/walk.test.ts`. FAIL: `CURRENT_PUSH` is not exported.
- [ ] **Step 3: implement**, as in Interfaces. `walkStep` hands `carried` to every tick it runs. The frame step passes `d.carried?.() ?? false`.
- [ ] **Step 4: verify.** `npx tsc --noEmit`; H `npx vitest run --project unit test/unit/walk.test.ts test/unit/current.test.ts test/unit/frameStep.test.ts test/unit/worldPage.test.ts test/unit/zeroAlloc.test.ts test/unit/zeroAllocNoInline.test.ts --maxWorkers=4`: PASS.
- [ ] **Step 5: commit** the paths above: `feat(sp7e): streams and falls carry the player`. Then select. `worldPage.ts` reaches the Chrome units: run every line printed.

**Push:** may go. The strength is judged by the user in the final check. If it feels wrong, only `CURRENT_PUSH` moves, inside 0.007-0.020, and the table is written again.

---

### Task 50: The ghost meshes its fluids

A paste shows a ghost of the clipboard before it lands. Today the ghost draws blocks only: a box of water shows nothing. It gains flat, tinted, see-through boxes for water and lava, with no animation and no flow. The page draws them in Task 51.

**Files**
- Modify: `src/render/ghost.ts` (the module comment, `Ghost`, `createGhost`), `src/render/materials/uniforms.ts:136` (export `WATER_SHALLOW`, sRGB [64, 128, 230])
- Test: `test/unit/ghost.test.ts`

**Interfaces**
- Consumes: `surfaceHeight(byte, sameAbove, occluderAbove): number` and `occludesDown(state): boolean` (`src/world/blocks/fluidRules.ts:80`, `:88`): 1, or (8 − level) / 9; `fluidType`; `LAVA_COLOR` [207, 92, 20] (`src/textures/flatColors.ts:84`); `GHOST_ORDER`, `GHOST_MAX_QUADS` (131,072), `GHOST_SLICE_MS` (1).
- Produces: `Ghost.fluids: Mesh` (`readonly`), and `GHOST_FLUID_OPACITY = 0.5` **(plan)**.

**What it is**
- **One box per fluid cell**, from its floor to `surfaceHeight(byte, the cell above holds the same fluid type, occludesDown(the state above))`; above the clipboard's top is air. A waterlogged block has its water's box too.
- **Faces between two cells of the same fluid type are left out**, all 6 directions, also where their heights differ **(plan: a flat hint, not the game's water)**. Every other face is drawn, one quad each, not merged, its front outward.
- **Geometry**, one for both fluids: `position` Uint16 × 4 in units of 1/72 block (a height of n/9 is exactly 8n; 64 blocks are 4,608), the 4th 0; `color` Uint8 × 4 normalized, the tint in linear (`new Color().setRGB(r / 255, g / 255, b / 255, SRGBColorSpace)`, each part × 255 rounded), the 4th 255; a Uint32 index; box and sphere bounds set as `geometryOf` sets the blocks'. The mesh's scale is 1/72.
- **Material**, its own: `MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: GHOST_FLUID_OPACITY, depthWrite: false })`, named `'ghostFluids'` (the renderer's tests find the ghost by the name `'ghost'`). `renderOrder` is `GHOST_ORDER`.
- **Built in the same slices:** a cell of 16³ builds its blocks, then its fluids, before the clock is read again. The quads of both count together in `GHOST_MAX_QUADS`; over it the build ends `'tooMany'` with both empty. Both geometries are set in the last slice, inside `lastSliceMs`.
- `place` gives `fluids` the position and rotation of `object`. `fluids.visible` is true only when placed, `'ready'` and with at least one quad. `object.visible` keeps today's rule. `setClipboard` and `hide` hide both. `dispose` frees both geometries and this material.

- [ ] **Step 1: the failing tests.** In `ghost.test.ts` the test "fluids are not meshed: a water cell is air to the ghost, and glass shows its face beside it" (`:119`) becomes "the blocks' mesh takes no fluid: …", its assertions kept, with `expect(fluidQuads(g)).toBe(6)` added. New, with `fluidQuads(g)` written as `quadsOf` over `g.fluids`:

```ts
describe('the ghost\'s fluids (SP7e spec §13)', () => {
  const WATER = (AIR << 8) | 16;
  /** A clipboard of whole values. */
  const cells = (w: number, h: number, d: number, at: (x: number, y: number, z: number) => number): Uint32Array => {
    const v = new Uint32Array(w * h * d);
    for (let y = 0; y < h; y++) for (let z = 0; z < d; z++) for (let x = 0; x < w; x++) v[(y * d + z) * w + x] = at(x, y, z);
    return v;
  };
  const built = (w: number, h: number, d: number, v: Uint32Array): Ghost => {
    const g = createGhost(materials());
    g.setClipboard(w, h, d, v);
    buildAll(g);
    expect(g.build).toBe('ready');
    return g;
  };
  /** The highest y of the fluids' corners, in blocks. */
  const top = (g: Ghost): number => {
    const p = g.fluids.geometry.getAttribute('position') as BufferAttribute;
    let y = 0;
    for (let i = 0; i < p.count; i++) y = Math.max(y, p.getY(i));
    return y / 72;
  };

  test('a clipboard of fluid only is drawn: a 4 × 1 × 3 slab of water, its outer faces at 8/9', () => {
    const g = built(4, 1, 3, cells(4, 1, 3, () => WATER));
    expect(fluidQuads(g)).toBe(2 * (4 * 3 + 4 + 3));
    expect(top(g)).toBeCloseTo(8 / 9, 12);
    expect(quadsOf(g)).toBe(0);
    g.place(0, 64, 0, 0);
    expect(g.fluids.visible).toBe(true);
    g.hide();
    expect(g.fluids.visible).toBe(false);
  });
  test('heights: lava at 4/8 stands 4/9 high, water under water and under a full block 1', () => {
    expect(top(built(1, 1, 1, cells(1, 1, 1, () => (AIR << 8) | packFluid(FLUID_LAVA, 4))))).toBeCloseTo(4 / 9, 12);
    const deep = built(1, 2, 1, cells(1, 2, 1, () => WATER));
    expect([fluidQuads(deep), top(deep)]).toEqual([10, expect.closeTo(1 + 8 / 9, 12)]);
    expect(top(built(1, 2, 1, cells(1, 2, 1, (_x, y) => (y === 0 ? WATER : STONE << 8))))).toBe(1);
  });
  test('water beside lava: both faces drawn, each in its tint', () => {
    const g = built(2, 1, 1, cells(2, 1, 1, (x) => (x === 0 ? WATER : (AIR << 8) | LAVA_SOURCE)));
    expect(fluidQuads(g)).toBe(12);
    const c = g.fluids.geometry.getAttribute('color') as BufferAttribute;
    expect(new Set(Array.from({ length: c.count }, (_, i) => [c.getX(i), c.getY(i), c.getZ(i)].map((v) => Math.round(v * 255)).join())).size).toBe(2);
  });
  test('a waterlogged ladder: its boxes in the blocks\' mesh, its water in the fluids\'', () => {
    const g = built(1, 1, 1, cells(1, 1, 1, () => (LADDER << 8) | 16));
    expect(quadsOf(g)).toBeGreaterThan(0);
    expect(fluidQuads(g)).toBe(6);
  });
  test('no fluid: nothing to draw, also when placed', () => {
    const g = built(1, 1, 1, cells(1, 1, 1, () => STONE << 8));
    g.place(0, 64, 0, 0);
    expect([g.object.visible, g.fluids.visible, fluidQuads(g)]).toEqual([true, false, 0]);
  });
  test('the fluids turn and move with the blocks', () => {
    const g = built(5, 2, 3, cells(5, 2, 3, () => WATER));
    for (let q = 0; q < 4; q++) {
      g.place(100, 64, -40, q);
      expect(g.fluids.position.toArray()).toEqual(g.object.position.toArray());
      expect(g.fluids.rotation.y).toBe(g.object.rotation.y);
      expect(g.fluids.scale.x).toBe(1 / 72);
    }
  });
  test('a 64³ box of water is built in the slices the blocks take: 4 cells each at 0.3 ms a cell', () => {
    const g = createGhost(materials());
    g.setClipboard(64, 64, 64, cells(64, 64, 64, () => WATER));
    let t = 0;
    const now = (): number => (t += 0.3);
    let steps = 0;
    while (g.build === 'building') { g.step(now); steps++; }
    expect([g.build, steps, fluidQuads(g)]).toEqual(['ready', 16, 6 * 64 * 64]);
  });
  test('both kinds count in the limit: single cells of water apart from each other end `tooMany`', () => {
    const g = createGhost(materials());
    g.setClipboard(64, 64, 64, cells(64, 64, 64, (x, y, z) => ((x + y + z) % 2 === 0 ? WATER : AIR << 8)));
    buildAll(g);
    expect([g.build, fluidQuads(g), g.fluids.visible]).toEqual(['tooMany', 0, false]);
  });
});
```

  `LADDER` is the file's own constant to add, `REGISTRY.parseStateKey('ladder[facing=north]')`, as its `WALL_TORCH`.
- [ ] **Step 2: run it.** `npx vitest run --project unit test/unit/ghost.test.ts`. FAIL: `g.fluids` is undefined.
- [ ] **Step 3: implement.** `fill` returns false today when a cell holds only air states, and `meshCell` then leaves. It must now leave only when the cell has no fluid either. The fluids read `values` directly, neighbours across cells of 16³ included. Its growable arrays are kept between builds, as the blocks'.
- [ ] **Step 4: run it.** PASS; the old tests of slices, `tooMany` and turns unchanged. `npx tsc --noEmit`. H `npx vitest run --project unit test/unit/ghost.test.ts test/unit/renderer.test.ts test/unit/zeroAlloc.test.ts --maxWorkers=4`: PASS.
- [ ] **Step 5: commit** the three paths: `feat(sp7e): the paste's ghost meshes its water and lava`. Then select.

**Push:** may go. This task and Task 51 are first on the cut line: if they are cut, tell the user.

---

### Task 51: The ghost's fluids on the page

Task 50 built the ghost's fluids as a mesh of their own, `Ghost.fluids`. Now the scene draws it, and its shader is ready before the first paste.

**Files**
- Modify: `src/render/ghost.ts` (after `createGhostPlaceholder`), `src/render/renderer.ts`: `WorldScene` (`:554`), `createWorldScene` (`:587`), `toolDrawCallsOf` (`:620`) and its two docs ("At most 6", there and at `:255`), `compileWorldScene` (`:643`)
- Modify: `test/tools/uiSmoke.ts` (`selectChecks`, after step 5, `:6225`)
- Test: `test/unit/renderer.test.ts` (`:417`, `:492`, `:634`), `test/unit/worldPage.test.ts`, `test/unit/bench.test.ts`, `test/unit/zeroAlloc.test.ts:1538`

**Interfaces**
- Consumes: `Ghost.fluids: Mesh`, material name `'ghostFluids'`, visible only when placed, built and not empty (Task 50); `withAllShown`, `compileScene` (`renderer.ts`).
- Produces:

```ts
// ghost.ts
/** A hidden one-cell placeholder of the ghost's fluids (1 × 1 × 1 of water, built at once) for the load's compile walk. */
export function createGhostFluidsPlaceholder(m: MaterialSystem): Mesh;
// WorldScene
readonly ghostFluidsPlaceholder: Mesh;
```

  - The scene holds `ghost.fluids` beside `ghost.object`, both at `GHOST_ORDER`.
  - `compileWorldScene` adds the new placeholder for the walk, counted visible, and takes it out in `finally`, as the ghost's. Without it the program would be linked at the first paste with water, a visible stop.
  - `toolDrawCallsOf` counts one more when `ghost.fluids.visible`: **at most 7**, was 6. No gate holds this figure; the bench records it as L12's `toolDrawCallsMax`.
  - `dispose` frees the placeholder's geometry and its material.
  - The page's ghost label, `ghostBuild` and `ghostSliceMs` (`:927`, `:930`) do not change: they read `ghost.build` and `ghost.lastSliceMs`, which already count the fluids.

- [ ] **Step 1: the failing tests.** In `renderer.test.ts`, beside "the ghost is in the scene", for both kinds of renderer: `w.scene.children` contains `w.ghost.fluids`; the compile walk sees exactly one mesh whose material is named `'ghostFluids'`, not the ghost's own, and after the walk, and after a compile that throws, the scene holds only `w.ghost.fluids` of that name; a built and placed 1 × 1 × 1 water ghost makes it visible, `hide()` hides it. The ghost's own tests stay as they are. The draw calls:

```ts
// at the end of "`toolDrawCalls()` is 0 with the tool hidden …", its title "and 7 with both boxes, the ghost, its fluids and the overlay shown"
w.ghost.setClipboard(1, 1, 1, new Uint32Array([(LADDER << 8) | WATER_SOURCE]));
for (let i = 0; i < 100 && w.ghost.build === 'building'; i++) w.ghost.step(() => 0);
w.ghost.place(8, 64, 8, 0);
expect(toolDrawCallsOf(w)).toBe(7);
w.ghost.setClipboard(1, 1, 1, new Uint32Array([(AIR << 8) | WATER_SOURCE]));
for (let i = 0; i < 100 && w.ghost.build === 'building'; i++) w.ghost.step(() => 0);
w.ghost.place(8, 64, 8, 0);
w.ghost.hide();
expect(toolDrawCallsOf(w)).toBe(5);
```

  This block goes just before the test's "Hidden again, one by one" lines, which stay as they are. The file needs `AIR`, `LADDER` and `WATER_SOURCE` imported. In the order test at `:492-560`: `ghost.fluids` is drawn after the last water, before the dimmed lines. In `worldPage.test.ts`: the ghost's label over a clipboard of water only is the same text as over one of blocks of the same size (the fake ghost's `build` is `'ready'` in both). In `bench.test.ts`: L12 passes a `toolDrawCallsMax` of 7 through to its result. In `zeroAlloc.test.ts:1538` the clipboard becomes a waterlogged ladder, and `ghost.fluids.visible` is true at the end.
- [ ] **Step 2: run it.** `npx vitest run --project unit test/unit/renderer.test.ts`. FAIL: the scene does not hold `ghost.fluids`.
- [ ] **Step 3: implement**, as in Interfaces.
- [ ] **Step 4: the smoke.** In `selectChecks`, after step 5 and before `if (t.shots !== null)`. The clipboard there is the turned house, whose ladder is waterlogged. Add: `showGhost(t, 'select: the ghost with water', 'paste', { x: again.x, y: again.y + 8, z: again.z }, 0)` (it checks that the ghost is shown, pinned and not refused, `:6097`). The unit tests hold the draw calls. Then `toolTo(t, 'select: the ghost with water', 'off')`. No paste.
- [ ] **Step 5: verify.** `npx tsc --noEmit`; H `npx vitest run --project unit test/unit/renderer.test.ts test/unit/ghost.test.ts test/unit/worldPage.test.ts test/unit/bench.test.ts test/unit/zeroAlloc.test.ts test/unit/uiSmoke.test.ts --maxWorkers=4`: PASS. Then, after the EC check, H `node test/tools/uiSmoke.ts` (it runs every step; there is no run of one step): PASS.
- [ ] **Step 6: commit** the paths above: `feat(sp7e): the ghost's fluids on the page`. Then select.

**Push:** may go. `ghostSliceMaxMs` (≤ 4 ms, 1.61 before) is read at Task 55.

---

## Block E: to the end

### Task 52: The select tool sees the shaders

`test/tools/select.ts` runs the tests a change can reach. It does not see the six shader files (`src/render/materials/glsl/*.glsl.ts`): they are imported as `'./glsl/water.glsl'`, `.glsl` counts as a full extension, and the import resolves to a file that is not there. So a change to the water's shader runs none of its tests, and marks no Chrome cell stale. This task makes the Chrome cells stale by itself, so it comes just before the measuring (Task 55).

**Files**
- Modify: `test/arch/scan.ts` (`resolveOnDisk` :342 and its comment), `docs/backlog.md` (the entry on `select.ts`, removed)
- Test: `test/arch/scan.test.ts`, `test/arch/impactMap.test.ts`

**Interfaces**
- Produces: with a `root`, `resolveTarget` gives `<path>.ts` when `<path>` is not on disk and `<path>.ts` is, whatever the extension. **(plan)** The fix is here, not in `withExtension`: without a root the answer stays lexical, as `scan.test.ts:93` pins, and a real raw shader import still resolves to its `.glsl`, which the arch rule `raw-shader-file` needs.

- [ ] **Step 1: the failing tests.**

```ts
// scan.test.ts, in the "with a root" case
writeFileSync(join(dir, 'src/render/materials/water.glsl.ts'), 'export {};\n');
expect(resolveTarget('src/render/materials/index.ts', './water.glsl', 'value', dir)).toEqual({ kind: 'repo', path: 'src/render/materials/water.glsl.ts' });
expect(resolveTarget('src/render/materials/index.ts', './gone.glsl', 'value', dir)).toEqual({ kind: 'repo', path: 'src/render/materials/gone.glsl' });
writeFileSync(join(dir, 'src/render/materials/raw.glsl'), '');
expect(resolveTarget('src/render/materials/index.ts', './raw.glsl?raw', 'value', dir)).toEqual({ kind: 'repo', path: 'src/render/materials/raw.glsl' });

// test/arch/impactMap.test.ts
const SHADERS = ['common', 'packing', 'sky', 'terrain', 'water', 'xray'].map((n) => `src/render/materials/glsl/${n}.glsl.ts`);
test('the shaders are in the page\'s bundle, in every Chrome unit and in their tests\' closures', () => {
  for (const f of SHADERS) {
    expect(bundleFiles(ROOT), f).toContain(f);
    for (const unit of BENCH_UNITS) expect(rowFiles(ROOT, MAP, unit), `${unit} ${f}`).toContain(f);
  }
  // `packing.test.ts` imports only `packing.glsl`, which imports no other shader; the other two reach all six by `materials/index.ts`.
  for (const f of SHADERS) {
    const readers = ['materials', 'nightVision', ...(f.endsWith('/packing.glsl.ts') ? ['packing'] : [])];
    const keys = selectRows(MAP, [{ path: f, status: 'M', oldPath: null }]).rows.map((r) => r.row.key);
    for (const t of readers) expect(keys, `${f} → ${t}`).toContain(`unit:test/unit/${t}.test.ts`);
  }
});
```
  Use the row type and the key form that `test/unit/impactMap.test.ts` reads with its `keysOf`.
- [ ] **Step 2:** `npx vitest run --project arch test/arch/scan.test.ts test/arch/impactMap.test.ts`. FAIL: the path ends in `.glsl`.
- [ ] **Step 3: implement**, one branch in `resolveOnDisk`, before the `.js` one.
- [ ] **Step 4:** `npx vitest run --project arch`, `test/unit/select.test.ts` and `test/unit/impactMap.test.ts` PASS. `node test/tools/select.ts --base HEAD --json` after the commit lists the four Chrome cells in `staleCells`: expected.
- [ ] **Step 5: commit** `fix(tools): select.ts sees the shaders (SP7e §15)`. `scan.ts` is a global trigger: Select asks for everything. Run its H and G lines here, or let Task 57's full pass be that run when it is the next task on the same `src/`; say which in the report.

**Push:** may go; before any measuring, since it makes the Chrome cells stale.

---

### Task 53: Review links and shots

The user checks the whole sub-project at a few places in the world, one link each (S §20). Each link also gets a scripted reading that can fail, and pictures.

**Files**
- Modify: `test/tools/uiSmoke.ts` (a section after SP7f's, :2243; `linkActions`, `sp7dReplies`, `LinkShotSet`, `linkShots` :7860-7975; `runSim`; `parseArgs` :2905; `main`), `src/ui/world/worldPage.ts` (`WiTest` :1320, `WiTestPage`, `installWiTest` :1611, the hook at :6381), `test/harness/impactMap.ts` (the new asset, beside `test/unit/uiSmoke.test.ts`' others), `test/tools/laptopParts.ts` (part `L7` runs `node test/tools/uiSmoke.ts --links sp7e`) and `test/unit/laptopParts.test.ts`, `docs/backlog.md` (the entry "The full `uiSmoke --shots` run no longer fits in 6 GB", removed)
- Create: `docs/superpowers/specs/assets/sp7e/water.examples.json`, `docs/superpowers/specs/assets/sp7e/review-*.png`
- Test: `test/unit/uiSmoke.test.ts` (a `describe` after SP7f's), `test/unit/worldPage.test.ts` (the hook)

**Interfaces**
- Consumes: Task 7's places, `.superpowers/sp7e/reads/places.md` (seed, profile, pose, voxels and what each must show); `actionPost(edits, tClick?, tool?: ToolKind)` (Task 9); `cutBatch(b, values, generated)` (Task 38: the generated values come from `sim.copy(box, true)`) and `pasteBatch`.
- Produces, on the pattern of `SP7F_POSES` … `sp7fShotFile`: `SP7E_POSES`, `type Sp7ePoseId`, `SP7E_POSE_IDS`, `SP7E_ACTIONS`, `SP7E_AT`, `SP7E_SEQUENCES`, `SP7E_NIGHT_VISION`, `SP7E_READINGS`, `SP7E_SHOTS`, `sp7ePose(id)`, `sp7eLink(id)`, `sp7eShotQuery(id)`, `sp7eShotFile(id, t)`.
- The hook **(plan: `edit` keeps its one voxel; a tool's batch gets a method of its own)**: `tool(kind: 'cut' | 'paste', from: [number, number, number], to: [number, number, number], value: number): Promise<string>`. It builds the batch with the page's own `cutBatch`, or `pasteBatch` of a clipboard filled with `value`, and posts it through `actionPost(edits, undefined, kind)`: 'ok' or the refusal. And `valueAt(x, y, z): number` (`state << 8 | fluid`, −1 when not Published).

```ts
export interface Sp7eAction extends Sp7dAction { readonly tool?: 'cut' | 'paste'; readonly to?: readonly [number, number, number]; readonly undo?: true }
export type Sp7eReading = { readonly atS: number } & (
  | { readonly kind: 'voxel'; readonly at: readonly [number, number, number]; readonly is: 'dry' | 'water' | 'lava' | { readonly state: number } }
  | { readonly kind: 'count'; readonly from: readonly [number, number, number]; readonly to: readonly [number, number, number]; readonly of: 'water' | 'smallWater' | 'lava' | 'smallLava' | { readonly state: number }; readonly min: number; readonly max: number }
  | { readonly kind: 'asBefore'; readonly from: readonly [number, number, number]; readonly to: readonly [number, number, number] }   // equal to the values read before the first action
  // Walking, no key, over 3 s. 'sideways': at least 0.5 blocks along the ground. 'no': under 0.05 in every direction.
  // 'down': sinks more than 3.6 blocks and less than 8, in the water all the time (1.9 a second with the push, 0.5 without it).
  | { readonly kind: 'feet'; readonly moves: 'sideways' | 'down' | 'no' });
```

**The links.** "T7" is a place from Task 7. The voxels of a T7 row are the ones its file names.

| Id | S §20 | Place | Actions (seconds) | Readings that must hold |
|---|---|---|---|---|
| `slopePaste` | 1 | `springFall`'s hill: `SP7D_POSES.springFall` | paste 4 × 3 × 4 of water on the slope at 0; undo at 10 | at 9, water outside the box; at 20, the box `asBefore` |
| `seaCut` | 2 | T7, seed 42 | cut a 6 × 6 × 6 box under the surface at 0 | at 1, some of the box dry; at 60, all 216 voxels water |
| `seaRoom` | 3 | the sea of `seaCut` | paste 7 × 5 × 7 of stone on the sea bed, cut its inner 5 × 3 × 5, set a torch in it, all at 0; the torch to air at 5; one wall voxel to air at 15 | at 14, 0 water inside; at 30, water inside |
| `torchCorridor` | 4 | `SP7F_POSES.wallFront5`'s stream (cave_heavy). A corridor dug into the rock beside it **(plan: the dry bed that a cut of this stream leaves takes 5,073 ticks, 254 s, to empty)**: the first permanent stream voxel, in ascending (y, z, x) within 24 blocks of the pose, with 8 solid voxels in a row on one side, solid floor under them and solid voxels round them | cut 2 high from the 2nd to the 8th voxel of the row, torches on the floor at the 3rd to the 7th, all at 0; the voxel left between stream and corridor to air at 5 | at 4, 5 torches and no water in the corridor; at 15, 0 torches and water in it. In pictures at 5.5, 6 and 7, fewer torches each time |
| `bucketShore` | 5 | big rim, default (−1408, 33, 1526) | pour at the shore at 0, take at 3 | at 45, 0 `smallWater` within 8 blocks |
| `bucketFill` | 5b | T7, a shore, seed 42 | take from the sea at 0 (reply `permanent`: endless); pour on land at 2; take it at 4 | the sea voxel `asBefore` at 5; the land voxel water at 3, dry at 5 |
| `currentStream` | 6 | `springFall`'s stream, foot of (−653, 105, −113) | none | `feet` `'sideways'` |
| `currentFall` | 6 | inside `springFall`'s falling column: x −652.5, z −112.5, feet at y 102 (the generated column holds falling water at (−653, 85 … 104, −113); a lake's surface is near y 87) | none | `feet` `'down'` |
| `currentRiver` | 6 | T7, a river | none | `feet` `'no'` |
| `lavaEndless` | 7 | T7 | bank voxel to air at 0, stone at 10; cut a 3 × 2 × 3 box from the pool at 40 | at 9, lava outside the bank; at 35, none; at 41, the box lava, `asBefore` |
| `lavaSmall` | 8 | T7 | bank voxel to air at 0 | at 60, fewer eighths in the pool, and `smallLava` ≥ 1 left on the floor. It still moves then: by the model 72 % is left after 1 minute, 28 % after 10, and it rests after about 15 with 21 % |
| `lavaBucket` | 9 | T7, seen from above | a full water bucket on the pool's surface at 0 | at 5, state 65 where the lava's top was, water above it |
| `contacts` | 10 | seed 42, x 96-191, z 0-95: the group of the voxel that `naturalContact` gives (Task 44; its coordinates go into the file) | one stone beside the group, broken again, at 0 and 1 | at 30, rock (states 1, 29 or 65) in the group, and no lava with water beside, above or below it |
| `lavaFall` | 11 | T7 | the spring's outlet closed at 0 and opened at 2 | at 30, stone (1) under the fall in the water with lava on it, and cobblestone (29) where water touches lava's side |

  S §20's link 6 names three places (a stream, a fall, a river), so it has three ids **(plan)**. A new page plays the fall from the top (about 13 s), and water that has not come yet pushes nobody: a `feet` reading waits until `revealActive()` reads 0, puts the feet at the pose, switches to walking (F) and then takes the first of its two positions. Link 12 is the user's own world: no pose here (Task 59).

- [ ] **Step 1: the poses' file.** `water.examples.json` in the form of `assets/sp7f/water.examples.json`: `id` `'sp7e.water.examples'`, `seed` `'42'`, `head`, `source`, `scans` (each T7 place's rule and candidates), `poses` with `x, y, z, yaw, pitch, profile, from, action, seen, readings, sequence, nightVision, shots, note`. Sequences: one picture before the action's effect and one per reading time.
- [ ] **Step 2: the failing tests**, SP7f's five with the names changed: the constants mirror the file; each action's voxel holds `seen` on the generated world (`generatedAt`, for the first action on each voxel); each `at` is the corner rule's; each link opens at its pose on its profile; each PNG exists at 1400 × 900. And: every id has at least one reading whose kind is not `asBefore` alone; every reading's time is one of its sequence's or after its last action; `parseArgs(['--links', 'sp7e'])`. In `worldPage.test.ts`: the hook's `tool('cut', …)` posts one batch with the tool's kind, and `valueAt` answers −1 off the loaded area.
- [ ] **Step 3:** run both files, FAIL (no `SP7E_POSES`); implement. `linkActions` learns `tool` and `undo` (Ctrl+Z, `p.undoKey()`); `linkShots` evaluates `set.readings` at their simulated seconds and `t.check`s each with the values it read. **(plan)** `--links sp7e` runs that set's readings alone and skips the other steps; with `--shots <dir>` it takes its pictures too: the whole `--shots` run does not fit in 6 GB. Without `--shots` or `--links` the smoke does not open these links. The push does not act while the pointer is free: take the lock as the `walk` step does. If headless Chrome does not grant it, the three `feet` readings are printed as "not tested here", and Task 59 reads them in headful Chrome.
- [ ] **Step 4:** H `npm run build`; H `node test/tools/uiSmoke.ts --skip-build --links sp7e --shots <scratch dir>` (the form `parseArgs` gives `--shots` today): every reading holds. **A red reading is a bug or a wrong place; find which. Never edit a reading to match.** Copy the PNGs, 1400 × 900, into `assets/sp7e/`, look at each one, and run H `node test/tools/uiSmoke.ts --skip-build` once: the plain smoke is green.
- [ ] **Step 5:** the two unit files PASS. Select.
- [ ] **Step 6: commit** `test(smoke): SP7e's review links, each with a reading (SP7e §20)`: the paths by name, each PNG too.

**Push:** may go.

---

### Task 54: The older bundle refuses a new world (part L8)

The proof, in a real browser, that the build users have today does no harm to a world saved by the new one (S §12.1, §21).

**Files**
- Create: `test/tools/olderBundle.ts`
- Written by the tool, not committed here: `docs/superpowers/specs/assets/sp7e/older-bundle.json`. Task 55 runs part L8 again on the commit that is measured, and commits that record.
- Modify: `test/tools/cdp.ts` (`startPreview(port: number, root: string = ROOT)` :72: the directory it serves), `test/tools/laptopParts.ts` (part `L8` runs `node test/tools/olderBundle.ts`, if Task 3 left another command)
- Test: the run itself; `test/unit/laptopParts.test.ts` if `PARTS` changes

**Interfaces**
- Consumes: from `uiSmoke.ts`: `savedWorldQuery(id)`, `createdWorldId(url)`, `exportedFile(name)`; from `cdp.ts`: `freePort`, `startPreview`, `startChrome`, `connect`, `stopStarted`; the hook's `edit`, `flushNow`, `worldHash`.
- Produces: `export const OLDER_COMMIT = '6f64dcac'` (what `main` serves: schema 6, export file version 1). The record: `{ id: 'sp7e.older-bundle', date, head, olderCommit, chrome, worlds: [{ how: 'opened' | 'imported', id, schemaVersion, stateTableLength }], older: [{ id, listed, text, buttons }], direct: [{ id, url, notice }], stores: { [store]: { records, hashBefore, hashAfter } }, equal, pageErrors }`.

- [ ] **Step 1: the two builds.** Refuse to start when something that the build reads is changed or untracked: `git status --porcelain -- src public index.html package.json package-lock.json vite.config.ts tsconfig.json tsconfig.base.json tsconfig.worker.json` must print nothing. Changes elsewhere do not matter: Task 55 runs this part while its measurements lie uncommitted under `docs/` and `test/`. The new one: `npm run build` here. The older one: `git worktree add --detach <dir> 6f64dcac` with `<dir>` a fresh `mktemp -d` path, a link to this tree's `node_modules`, `npx vite build` there. `package-lock.json` must be equal in both commits; if it is not, run `npm ci` in the worktree instead of the link. The tool removes its worktree at the end, red or green.
- [ ] **Step 2: the new build makes two worlds.** One Chrome profile (`mktemp -d`) and **one port for both builds**: the database belongs to the origin, so the older build must be served on the same `http://127.0.0.1:<port>`. Create a world from the start screen; open it with the hook; write obsidian (state 65), lava with bit 7 (`0xA0` in air), and water beside them; wait for at least one saved tick; `flushNow()`. Export it and import the file: the second world. Open the second once and close it.
- [ ] **Step 3: read the database.** In a page of that origin that runs no app code (`/panoramas/coast.webp`, which both builds serve; a path that does not exist would answer with the app itself), read every record of the six stores `worlds`, `state`, `history`, `diffs`, `meta`, `historySteps` of `wi10` with its key, and hash each store over a canonical form in which every typed array and buffer is its bytes. Both `worlds` records hold `schemaVersion` 7.
- [ ] **Step 4: the older build.** Stop the first preview, start the second on the same port, in the same profile with the cache cleared. Load world: both worlds are listed, each row's text contains `This world could not be opened` and `invalid params (<root> MIGRATION_FAILED)` (the row prints the issue's path and code only), and its only button is Delete. Then open `/?world=<id>` directly for each: the page goes back to the start screen with the same reason. Nothing is clicked. Close the page.
- [ ] **Step 5: read the database again**, as Step 3. Every hash is equal and `equal` is true.
- [ ] **Step 6: run** as part L8: `node test/tools/laptopParts.ts L8` (the tool runs it under H: a build and Chrome). **A red run is a STOP**: the guard does not work, and nothing of block C may reach production. First prove that the check can fail: `node test/tools/olderBundle.ts --prove-red` (under H) sets the first world's `worlds` record back to `schemaVersion` 6 after Step 3's reading, and must end red: the older build then opens the world and changes the database. This run writes no record file. The parts tool keeps its copy of the green run's record in `.superpowers/sp7e/runs/`; delete the file under `docs/`, so that no record of another commit stands there.
- [ ] **Step 7: commit** `test(saves): the older bundle refuses a new world and leaves it as it was (SP7e §12.1)`: the tool, `cdp.ts`, and `laptopParts.ts` with its test if they changed.

**Push:** may go.

---

### Task 55: The laptop's measurements

All six committed measurements are stale: the code changed. They are recorded again on SP7e's code, and every bound is read (S §14, §16.2). Each part is short, saves its own result and can be repeated alone.

**Files**
- Modify, for the new directory `docs/superpowers/specs/assets/sp7e/`: `test/tools/measureChrome.ts` (`ASSETS` :104 and the comments above it and at :7), `test/harness/browserMap.ts` (`SP7F_ASSETS` :442, `COMMITTED_CELLS` :450), `test/harness/impactMap.ts` (a constant `SP7E`; `SIM_TICK` :58; `DATA_EDGES` of g1 :112 and `benchFiles` :120; the list at :178), `test/metrics/g1.metric.ts` (`ASSETS_SP7E`; `gatedDir` :237, `othersDir` :312, `dirLabel` :323: SP7e first, then SP7f), `test/metrics/fluidSimF2.metric.ts` (:237, :254), `test/bench/noise.bench.ts` (:115)
- Test: `test/unit/measureChrome.test.ts` (:137, :191), `test/unit/benchFiles.test.ts` (:21-46, :256), `test/unit/impactMap.test.ts` (:217, :334, :365)
- Written by the tools: `assets/sp7e/bench-iris-chrome.json`, `bench-iris-chrome-w4.json`, `flight-iris-chrome.json`, `enter-iris-chrome.json`, `sim-tick.json`, `older-bundle.json` (part L8, Task 54), and `test/baselines.json`

**Before it:** the review of the whole branch (Task 57's Step 1), its fixes pushed and CI green. A change in `src/` after this point makes the cells stale again.

**Interfaces**
- Consumes: `node test/tools/laptopParts.ts <id> | --list | --check <id>` (Task 3), results in `.superpowers/sp7e/runs/` with a copy of each file that a run wrote, the ledger beside them. The tool's paths follow `ASSETS` by themselves; its test checks them.

- [ ] **Step 1 (controller): the review came first.** Task 57's Step 1 is done, its fixes are on the branch, and CI is green on them. If not, do that now.
- [ ] **Step 2: the directory.** The tests first: `ASSETS` is `docs/superpowers/specs/assets/sp7e`; `COMMITTED_CELLS` names the five files there and `test/baselines.json`; a cell absent from `sp7e/` is still read from `sp7f/`; SP7f's `sim-tick.json` becomes a document no test reads (`isDocPath` true). See them fail, change the paths, see them pass, except `benchFiles.test.ts`' existence check and `F2.tickP95Ms`, which wait for the files. The leg-run file that `benchFiles.test.ts:256` reads stays in `sp7f/`: `benchUnitBands.ts` cites it. Commit `test(tools): SP7e's measurements have their own directory (SP7e §14)`.
- [ ] **Step 3: the conditions.** `node test/tools/laptopParts.ts L0`. For L3-L6 the user sets the laptop, and only the user: NVIDIA on demand, session unlocked, internal screen primary at 240 Hz, no external monitor (or the X11 flag), AC in, laptop left alone. STOP and ask for it in Spanish, with the length: about 65 minutes on record for L2-L6, and before each part 2 to 5 minutes for its conditions.
- [ ] **Step 4: Node.** L1, then L2 (three benches, one at a time, about 10 minutes each). **Before** the baseline is replaced, read against today's:

| Figure | Today | Bound |
|---|---|---|
| `sim.tick` p50 / p95 / p99 | 0.717 / 1.393 / 1.936 ms | p95 ≤ 4 ms **and** ≤ 1.3 × 1.393 = 1.811 ms |

  Then `BENCH_RECORD=1` (`npm run bench:record`) writes `sim-tick.json` and `test/baselines.json`, and `npm run bench` passes three times in a row, within six runs. A miss is a STOP.
- [ ] **Step 5: Chrome**, any order, any day, on the same commit. L3 is one whole run of its script (about 11 minutes): it cannot be cut.

| Part | Command inside it | Read |
|---|---|---|
| L3 | `--route bench --gpu iris` | flood tick p95 (1.380 ms today; 4), flood edit → visible (10.3; 50), edit → visible p95 (29.2; 50), house paste (149.1; 500), largest paste (426.6; 2,000), ghost slice (1.61; 4), GPU (138.8 MB; 150), JS heap / shared (355.5 / 130.8 MB; +10 at most) |
| L4 | the same, `--workers 4` | first load (6,073 ms; 7,000) |
| L5 | `--route flight` | G1's flight rows |
| L6 | `--route enter` | `enterRatio` ≤ 1.10 |
| L7 | `uiSmoke.ts --links sp7e` (Task 53) | Task 53's readings, on the measured build |
| L8 | `olderBundle.ts` (Task 54) | its record: `equal` true, `head` the measured commit |

  A part that is red **for frames of about 150 ms** (seen on 2026-12-23; the cause, found on 2026-12-26, is probably the laptop's drive waking: `docs/backlog.md`, "Performance") runs once more. Red twice: STOP, both files to the user: the two copies in `.superpowers/sp7e/runs/`, since the second run wrote over the first one's file in `assets/sp7e/`. The bound does not move. The heap's + 10 MB is no metric row: over it, STOP all the same.
- [ ] **Step 6: the undo.** From L3's file: undo over 9 and 22 columns against S §6.2's figures (102-108 and 186-196 ms before SP7f; 179-204 and 274-292 after it). Written down with Task 16's reading beside it.
- [ ] **Step 7: verify.** H `npx vitest run --project metrics-quick test/metrics/g1.metric.ts --maxWorkers=4` and `test/metrics/fluidSimF2.metric.ts`: green. `benchFiles.test.ts` green. After the commit, `node test/tools/select.ts --base HEAD --json` shows `staleCells` empty.
- [ ] **Step 8: commit** `perf(bench): every measurement on SP7e's code (SP7e §14)`: each JSON by path; the figures and conditions go into the spec's "as built" section (Task 56).

**Push:** one push with the cells.

---

### Task 56: The documents as built

The master and seven earlier specs describe behaviour this sub-project changed. They are amended, each with "(amended by SP7e)" and the section that says why. History is not rewritten: a "Received from" line stays, with its outcome added (S §19, §22).

**Files**
- Modify in `docs/superpowers/specs/`: `2026-09-26-architecture-design.md` (the master), `2026-10-29-sp5b-saved-worlds-design.md`, `2026-11-01-sp5c-selection-tool-design.md`, `2026-11-17-sp7a-water-design.md`, `2026-11-28-sp7b-water-reveal-design.md`, `2026-12-04-sp7c-water-sim-design.md`, `2026-12-15-sp7d-water-simple-measure-design.md`, `2026-12-19-sp7f-water-fronts-design.md`, `2026-12-24-sp7e-lava-and-tools-design.md`
- Modify: `docs/backlog.md`, `CLAUDE.md` (:9), `README.md` (:9)
- Test: `test/arch/masterSpec.test.ts`

**Interfaces:** none. Before writing, read what Tasks 1-55 already amended (`git diff b7516a46...HEAD -- docs`), so that nothing is said twice.

- [ ] **Step 1: the failing pins**, in a `describe('SP7e')` at the file's end. Each row of the two tables below has one `expect` on a phrase of its new text. The pins that hold "8k" (2126, 3606, 4600, 5219, 5255, 5324, 5502 at b7516a46) and "schedule none until SP7e" (1536, 3847, 4680, 5512) change with their sentences. FAIL.
- [ ] **Step 2: the master.**

| Where | It must say |
|---|---|
| §2.7, wherever the save's version is listed | schema 7; `lavaSim: 1`; an open and an import both write 7; export files at version 2 |
| §4.11 | lava's own rule (step 2, last level 6, every sixth step; small lava falls and shares by eighths, no search); water of 1/8 and 2/8 at rest dries, in place of "layers of 1/8 kept"; the three reactions; the cap is 256 a tick, not "8,192 to start"; paste, cut and move wake fluids; offsets from multiples of 30; an Apply drops the ticks when it starts |
| §4.12 | pipeline step 2 no longer says "schedule none until SP7e"; a move's source; the undo of a tool's step; lava from a bucket is small; the empty bucket fills at endless water or lava and does not drain it; water washes torches away |
| §6.4 | the 12 new rows: `F1.dryRest`, `lavaTickLogDiffs`, `lavaVolumeDrift`, `lavaReturnMismatch`, `lavaRestState`, `lavaRestTicks`, `contactsLeft`; `F3.lavaIdleTicks`, `lavaIdleDiffEntries`, `lavaTicksOutsideFront`; `A2.permanenceLava`; `DT1.simLavaDiffs` |
| D18 | bulk edits wake fluids too |
| §10, SP7e's entry | header, contents, deliverable, exit and cut line as built. Out: the three "8k cap", "cap 14", "`A2.contacts` resolved", "a river's current carries you". Each "Received from" line with its outcome |
| §10, SP8b | the generator turns its contacts to rock, with a version bump; the bound of `A2.contacts`; its lava lakes must place lava so that two neighbours cannot disagree (the settle reads 5 × 5) |
| §10, SP8c / SP11 / SP12 | sounds of lava, of hardening, of a current / the look of moving lava and the cost of its light on weak machines / reactions beyond these three, and whatever the cut line moved |
- [ ] **Step 3: the other specs.**

| Spec | Sections |
|---|---|
| S5b, S7a | the schema number 7, and the import |
| S5c | §2.2, §2.4: a spring's own voxel; endless lava back in the same edit; a source cell that held other fluid is left dry; the loose comparison. §14: delivered, with 256 in place of 8k |
| S7b | "What was agreed" item 7: "lava is thick" replaces "same model as water, slower" (the user, 2026-12-24, "El b"); "Capas finas que se conservan": resting layers of 1/8 and 2/8 now dry; its undo proposal stays, made exact by S §6.3 |
| S7c | D2 and §3.4 step 4 (thin layers dry); §2.2 (bit 7 on lava; the walk reads it); §3.2 (the break's rule, also for lava, refused while the pool's class is unknown); §3.7 superseded; §6.1 (tools schedule; the lever); §6.3, §6.4 (lava; the bucket that fills); §6.5 (tool steps); §8.1 (timers; the base of 30; the saved age; the clock after a load); §8.3 (when things are dropped; the resume keeps newer ticks); §17 (each SP7e note with its outcome) |
| S7d | §9.1 (the rule on lava); §9.3 and §18 (what became of the film) |
| S7f | §6.1 (bit 6 on lava); §7.4 (the wake set covers lava and bulk edits) |
- [ ] **Step 4: the spec as built.** A section `## 24. As built` in SP7e's spec, before its `## Threshold log`: each decision rule with the figure read and what it chose (Tasks 4, 7, 12, 14, 16, 21, 25, 38, 46, 47); each **(plan)** choice that stood and each departure, among them the saved tick's bits (Tasks 24 and 35: S §9.7 and the trailer's row of §12.2 now say age in bits 18-30, lava's turn in bit 31); the measurements of Task 55; and each point of S §23 answered or still open:
  - drying removes every film in the real sim; what a paste costs with ticks; whether a cut in the open sea fills to the top, and in how long; how much of a small pool stays as crust; how long the class searches make a large cut in an endless pool; the light and mesh cost of a lava front; whether quick `persist-render` holds the lava files on a slow machine; how long a flood runs with drying on; that the schema number moves nothing else; how the push feels (the user's).
- [ ] **Step 5: the backlog.** Closed and removed: the slower undo (:54, only if Task 55's figures are back within S §6.2's rule; else kept with them), the notes on columns left behind (:55), the flood that never ends (:70), dry rooms (:73), torches under water (:74), water frozen after an Apply (:75), still pasted water over air (:93), the world written by a newer build (:22), the whole "For SP7e's design" section. Read again with Task 25's and Task 21's results, then kept or closed with one sentence: the cut cave stream under load (:72), resting water that is not level (:61), the bucket's film. "Lagos como Minecraft" stays (Task 1 wrote it). New: every finding of Tasks 1-55 that a report leaves open.
- [ ] **Step 6: `README.md` and `CLAUDE.md`.** Their status lines: SP7e implemented, waiting for the merge. README, in plain words: lava flows, thick and slow; water and lava make rock; thin water dries; paste, cut and move wake the water, and their undo works; rooms under the sea stay dry; the bucket fills; an older open tab cannot open a world saved by the new version. `CLAUDE.md`: the parts tool and `--links`.
- [ ] **Step 7:** `npx vitest run --project arch`, `test/unit/uiSmoke.test.ts` and `test/unit/reviewSlices.test.ts` PASS. Select. Commit `docs(sp7e): the master and the specs as built (SP7e §22)`: the paths by name.

**Push:** may go.

---

### Task 57: Whole-branch review and the full pass (controller)

- [ ] **Step 1: the review**, after Task 54 and before Task 55 starts; its fixes are pushed and green in CI before anything is measured. `git diff 6f64dcac...HEAD` against the spec, this plan and its Review Focus (superpowers:requesting-code-review). Beyond the reviews of each task:
  - no edit reaches the store without `FluidSim.editedBatch`; `grep -rn "invalidate" src/workers/simHandler.ts` finds no second door;
  - no code reads "contact" from a current byte; `isContact`'s callers pass a generated one;
  - only `isLavaTick` and `lavaStepDelay` know the 6, and lava's numbers come from `fluidRules.ts`;
  - every record written to `worlds` says 7 with migrated parameters: every `put` on that store followed back to `currentSchema`, `appliedRecord` or `createdRecord`;
  - the five counters are given back by a refused commit;
  - no load creates a tick or a timer;
  - each difference in `git diff 6f64dcac -- test/thresholds.lock.json` has its line in the threshold log, and none loosens a bound.

  Each fix is test-first, in its own commit. **STOP for the user** on anything that changes generated bytes, a gate, or one of their decisions, and on a lava rule that needs a second exception (S §18: it goes to them as a simplification).
  With the review's fixes, comments held back until then because they lie in the generator's closure and Select asks for nearly everything: `surfaceHeight` in `src/world/blocks/fluidRules.ts` (:80; small lava also stands at levels 1, 3, 5 and 7) and the module comment of `src/world/blocks/fluid.ts` (:6; `src/persist/` reads bit 7 too).
- [ ] **Step 2: the full pass**, all on one commit, each part by itself, any order: `node test/tools/laptopParts.ts FP1` … `FP7` (`npm test`; the goldens and Bun; the caves by their three groups; the other metric files; the smoke). On record: 1 h 44 min in 36 commands, before SP7e's own cases. None needs the user. After each, its line in `.superpowers/sp7e/runs/ledger.jsonl` says green on this commit. A part that passes 20 minutes is cut in two by files, in `laptopParts.ts` with its test. A red part stops itself only; a fix in `src/` means that every part runs again on the new commit, and Task 55's cells are checked with `staleCells`. `staleCells` does not know L8: a change under `src/persist/`, `src/core/params/`, `src/workers/` or `src/ui/` after its run means that part L8 runs again and its record is committed again.
- [ ] **Step 3: the goldens in four engines.** Node and Bun are in FP2: 69/69, `git diff --exit-code HEAD -- test/goldens.json` empty. Chrome and Firefox: `?selftest=1` on a preview of the build, headless, with the agent's own profile: 69/69 and "IndexedDB contract: 10/10 passed". If no driver runs Firefox here, that reading is the user's in Task 59; write it down as open.
- [ ] **Step 4: a failure here that a task's Select did not run** is a bug of the impact map: fixed test-first before the exit.
- [ ] **Step 5: the ledger's summary** goes into the spec's `## 24. As built` (Task 56): one row per part with commit, length and result. Commit `docs(sp7e): the full pass`.

**Push:** the fixes, then the ledger's summary in the spec.

---

### Task 58: CI's cold pair (controller)

- [ ] **Step 1:** re-read `FILE_COST` (`test/harness/fileCost.ts`) for `lavaSim`, `dt1Lava`, `caves`, `fluidSim` and every file moved, from the last job logs. If a number changes, commit it before the pair.
- [ ] **Step 2: two cold full passes**, one after the other ends:

```bash
gh cache list --ref refs/heads/sp7e/lava-and-tools --key regions- --limit 100     # then: gh cache delete <id>, for each one listed
gh workflow run ci.yml --ref sp7e/lava-and-tools -f full=true
```
- [ ] **Pass:** both walls at or under **6:00** (the run's creation to its last update), every job green, 20 test jobs. Each job's seconds and CPU go into the spec's as-built section, with the reading of `persist-render` on an EPYC 7763 with both lava files: Task 47's, or a newer one if a run of the pair drew that CPU.
- [ ] **Over 6:00:** S §16.1's levers, in this order, each with a new cold pair:
  1. move one of the two lava files (`lavaSim.metric.ts`, `dt1Lava.metric.ts`) to the shortest shard (`.github/scripts/metricShards.mjs`, and its test); if Task 45 or 47 has already moved `dt1Lava`, this is the other one;
  2. run that file with fewer worker threads beside a one-thread file.

  Still over: **STOP for the user** with the tables. The only lever left skips the fast copies of `persistCopies` (174 s) or `dt1Sim` (63 s), and that needs their word. No job is added, no sample cut, the wall not raised.
- [ ] **Commit** `docs(sp7e): CI's exit pair`: the spec, and the lever's files if one was used.

**Push:** the figures.

---

### Task 59: Merge, production, the user's check

- [ ] **Step 1: STOP for the user's go-ahead to merge.** In Spanish: what they will see, the exit figures against their bounds, what differs from what they were told, what the cut line moved if anything, what stays open. And one thing they must know first: **once a world is opened with the new version, a tab still on the old one cannot open it, and going back to the old version would leave those worlds closed until the new one returns.** An approval given in advance for the plan is not this go-ahead.
- [ ] **Step 2: worlds of the older version, before the merge.** While production still serves the old build, the agent's own Chrome (a fresh `mktemp -d` profile, kept) saves three worlds there: one at rest with a build, some water films and a placed lava block; one with water still running; one with a pasted pond over a slope. Write down each `worldHash()` and the values of their boxes.
- [ ] **Step 3: merge.** `git checkout main && git merge --ff-only sp7e/lava-and-tools && git push origin main`. A refused fast-forward is a STOP. `main`'s CI, a full pass, is green; its wall is written down. `git diff <the full pass's commit> main -- src` is empty.
- [ ] **Step 4: production.** The served bundle equals a local build of `main`, file by file. After the EC check, headful Chrome on every `SP7E_POSES` link with its actions and readings, the three `feet` ones included; `?selftest=1` 69/69 and "IndexedDB contract: 10/10 passed"; no page error. The three older worlds open with every block in place; the one at rest does not move, dry or react, its placed lava included; the running one goes on to rest; all three now say 7. The record: `docs/superpowers/specs/assets/sp7e/production-check.json`, in the form of `assets/sp7f/production-check.json`, with no name of a person in it.
- [ ] **Step 5: STOP for the user's check in Firefox.** In Spanish, one message with the links, and for each what to do and what to see (S §20's table, 1-12 and 5b). With them:
  - link 12: one of their own older worlds; nothing moves by itself;
  - link 8: the small pool takes about 15 minutes to come to rest. While it drains, a cell at its lip can be lava on one step and dry on the next, every 1.5 s: ask whether that blinking annoys them;
  - a poured lava bucket covers seven cells; taken back from the middle one it fills the bucket, from another the bucket stays empty and that lava is gone, as with water (S §7.6). Leave this line out if `GATHER_RADIUS` is 4;
  - the check of the water-order fix (2026-12-24), still open: water seen through water while flying over a coast shows no dark patches that come and go;
  - two values that only they can judge: the push of a current, 0.014 blocks per tick each tick (range 0.007-0.020; a computer with a keyboard is needed), and how the bucket's thin film feels: after a take it is gone in about 40 s, and after a pour left alone within about 92 s, half of them within 60 s of the rest, a wait the user accepted on 2026-12-26 (S §7.5). If it still annoys them, the answer is the bucket's reach (Step 6), not another drying time;
  - `?selftest=1`: 69/69.

  Their words go verbatim into the spec's as-built section, without their name.
- [ ] **Step 6: findings.** One to fix now goes back test-first and needs a new go-ahead. A new value for the push is their decision, inside 0.007-0.020: one constant, its test, the spec's line. **If they find the bucket's film annoying** (S §7.5), `GATHER_RADIUS` becomes 4, exactly as Task 21's Step 4 writes for its second outcome, its tests in `simEdits.test.ts` first; the drying times do not move. If it is 4 already, it goes to the backlog. Anything else goes to `docs/backlog.md` or to a later SP's entry in the master, pinned.
- [ ] **Step 7: complete.** Status "Complete (<date>)" in the spec, `CLAUDE.md` and `README.md`; the backlog's entry of the water-order check closed; H `sh -c 'npm run typecheck && npm test'`; commit `docs: SP7e complete`.

**Push:** after the merge.
