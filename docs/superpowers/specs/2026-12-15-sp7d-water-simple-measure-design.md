# SP7d — Simpler water, lighter measurement (Design)

Date: 2026-12-15
Status: **APPROVED 2026-12-15** (the user: "Apruebo el diseño, pasa al plan de tareas"; builder check and fact check done; the saves point and approvals I-II answered by the user the same day). Size: **M+, about 28 plan tasks, realistic ceiling 31** (§15). Branch `sp7d/water-simple-measure`, from `main` 37508096 ("docs: mark SP7c's last four uncommitted frames evidence-only").

This spec turns the user's SP7d decisions (`.superpowers/sp7d/decisions.md`, 2026-12-11 to 2026-12-15, binding) into rules, values and tests. Items quoted as the user's words or choices are agreed. Every other decision is marked **controller's call** with its reason, or is put to the user below. SP7d has two parts, in this order: (1) change-based measurement, with an impact map derived automatically from the code's imports and CI headroom; (2) the water simplification ("big water is endless; small water and your water move"). **No generator change:** `GENERATOR_VERSION` stays 10 and the 68 goldens are unchanged. The generated water fronts move to a new later SP, **SP7f** (controller's name).

Parent: master spec `2026-09-26-architecture-design.md` ("M:n" is its line n). Sections involved: §10's SP7d entry (M:2028-2032), SP7e's entry (M:2034-2043), SP8a's header (M:2045), the critical path, parallelism and visible-value lines (M:2129-2135); §2.5's `SubProjectId`; §4.11's rules as SP7c amended them; §6.4's rows A2, F1, F2, C7 and G1. Previous SP: `2026-12-04-sp7c-water-sim-design.md` (complete, "S7c:n" is its line n). **Received:** master §10's SP7d entry with its "Received from SP7a", "from SP7b" and "from SP7c" lines; SP7c's §17 SP7d notes (S7c:845-846); the deferred SP7c minors of rulings R78.

Inputs (`.superpowers/sp7d/`): `decisions.md` ("the decisions"); `t51-investigation-synthesis.md` ("the synthesis"); `recon-option1-detail.md` ("the water recon"); `recon-time-accounting.md` ("the time recon"); `recon-impact-map.md` ("the map recon"); `recon-ci-headroom.md` ("the CI recon"). Code is cited at 37508096 and every citation below was re-opened for this spec. Nothing was run for this spec. A figure marked **estimate** is not measured; the task that measures it is named.

## Points the user decided

1. **Change-based measurement as a design point** (2026-12-11). The user: "estas parecen volverse cada vez más largas según avanzamos en las features y los SPs, porque entiendo que van sumando cada vez más. ¿Hay alguna posibilidad de organizar las tandas de mediciones para medir de forma exhaustiva solo lo nuevo y lo que ya existía y funcionaba, la revisión sea más ligera siempre que no se haya alterado?" The decision: "Perfecto, vamos a incluirlo como punto de diseño al arrancar SP7d".
2. **Design point 0, simplify the water** (2026-12-13, from SP7c Task 51): "Mi propuesta es simplificar estas físicas y desde ahí avanzar con el SP"; for large volumes, seaCave's behaviour: "seaCave: … Este es el justo comportamiento que me gustaría cuando el volumen de agua que se movería es grande".
3. **Option 1 and its threshold** (2026-12-13): "Entonces iré con la opción 1 para SP7d, y pondría el umbral en >1000 bloques (equivalente a un volumen de 10x10x10, que me parece bastante intuitivo)". So strictly more than 1,000 voxels.
4. **The split** (2026-12-15): "Dos SP: primero simplificar el agua y las mediciones". SP7d = the water simplification and the measurement tiers with the CI headroom; the generated water fronts go to a separate later SP.
5. **The measurement priority** (2026-12-15): "Sobre todo las baterías que corren solas, porque parece que según hemos visto, hacen que las tareas se alarguen bastante. En segundo lugar está lo que me ocupa a mí". Priority 1: the unattended batteries per task (H, G, metric tiers, CI). Priority 2: the attended measurements (Chrome bench, Firefox, EC check).
6. **The water playback** (2026-12-15): "Todo correcto, de acuerdo con tus dos propuestas". Approved as played back ("What was agreed", item 6), with the controller's two proposals: a body that runs past the ~48-block search area counts as big (endless) even below 1,000 voxels; `floodedCave` becomes endless and a new small closed cave replaces it as the "small water still drains" review scene.
7. **The measurement approach** (2026-12-15): "Sí, vamos con el mapa automático". Approach 1 below.
8. **Standing remark** (SP7c's drain-pace review, 2026-12-09): "Si la física del agua se vuelve demasiado compleja, estoy dispuesto a simplificar un poco, no persigo el máximo realismo".

### Answered by the user (2026-12-15, after the builder check)

- **The saves (§9.5): S1**, the user's choice "Dejarlos así (Recomendado)". S1: accept that a big lake partly drained in an SP7c save does not heal; once touched, it grows flowing rims within 12 blocks. S2: a one-time heal at load, about +2 tasks, with a record marker.

### Approvals given (2026-12-15)

- Approval I: "Sí, a SP7f (Recomendado)". Approval II: "Sí, la más pesada (Recomendado)".

- **Approval I. `C7.waterWall` waits for SP7f.** Its row is `activeFrom: 'SP7d'` (`test/thresholds.ts:149`) and it is known red (it read fast 718.9, quick 435.1 / 463.4 per km² against 3.3 when SP7b moved it to 'SP7d', a LOOSEN the user approved then, SP7b spec :674; its current reading is **UNCONFIRMED**, nothing was run). SP7d's first commit appends 'SP7d' to `STARTED_SPS`, which would gate it. It follows the fronts to SP7f by the user's split (item 4): `activeFrom` 'SP7d' → 'SP7f', a LOOSEN of *when*, logged with this approval, as SP7c's approval III did.
- **Approval II. F2 and L15 measure SP7d's worst flood.** Under the new rule no generated body larger than 1,000 voxels is finite, so F2's pinned floods (236,871 voxels, `WORST_FLOODS`, `test/harness/simScenarios.ts:885-888`; 22,351, `F2_QUICK_FLOOD`, :911-914) and L15's `def110k` (110,540 voxels in the review link's region, 225,846 in L15's own, `water.examples.json:104`) become permanent and would read almost nothing. F2 and L15 are re-posed on the heaviest flood SP7d still allows (§10.2). **Controller's calls on the details:** F2 takes the heavier of (a) a maximal water paste (32,768 voxels, `MAX_STEP_EDITS`) released into a dry cave net and (b) the breach of a big permanent body (the first-touch search cost); L15 takes the heaviest flood the bench's own world offers under the same two candidates, a paste-then-release step allowed inside the leg; the two need not be the same flood. The code and pins change in Task 21; Task 26 only measures. The bounds do not change (`updatesOverCap` 0, `diffBytesPerVoxel` ≤ 5.25, `remeshHz` ≤ 10, `tickP95Ms` ≤ 4; L15's G1 parts). The scenario changes, so it goes to you: a re-posed scenario must be the heaviest one possible, never a lighter one picked to pass.

## Goal

**Per task, measure what the change reaches; measure everything at the milestones. Big water never runs out; small water and your water move.**

Part 1: each task runs only the checks its change can reach, plus a fixed set of sentinels. The full pass runs at the SP's exit (before the merge to `main`) and after an environment change. CI uses the same selector, gets headroom under its 6:00 wall, and the Chrome bench runs per leg. The batteries that run on their own shrink first (the user's priority 1), then the attended steps (priority 2).

Part 2: generated lake or cave water that is joined to open water, holds more than 1,000 voxels, or does not fit a small footprint behaves like the sea: a broken rim lets out a spring-like flow of at most 12 blocks that pulls back when plugged; the bucket fills without lowering it; moved or poured water falling into it joins it and is gone. Smaller generated bodies and all player water move as in SP7c. The bucket's take gathers up to a full block of connected small water, so place-then-take leaves nothing behind. Water poured on a big lake's shore spreads instead of standing still.

## Non-goals

- **SP7f** (new; the controller's name; the user's split, item 4): the generated water fronts: wallFront5 and SP7a Task 47's fronts; the reset of the horizontal distance after a fall (the cap-12 staircase, "Las cascadas a veces se cortan abruptamente"); the coast's dry-pit fill; `C7.waterWall`'s final definition and bound (approval I); the `GENERATOR_VERSION` bump. Each item moves verbatim from master §10's SP7d entry (§14).
- **SP7e** (unchanged): lava, reactions, the selection tool's ticks, the ghost's fluids, the current's push, "lagos como Minecraft", evaporation of thin water.
- **Any generated byte:** `GENERATOR_VERSION` 10, 68 goldens, the settle, the reveal table.
- **Approach B** (communicating vessels) stays rejected (S7c:76). The resting tilt of 1/8 per block stays (the backlog item "lakeRim not level at rest").
- **Heap fairness** (the synthesis, Finding 1 option E): kept in reserve. SP7d removes springFall's backlog at its root.
- **A new CI job or a scheduled workflow;** raising the 6:00 wall.
- **Step-level selection inside the UI smoke:** the smoke runs whole when selected (controller's call: its 45 steps are ordered, `test/tools/uiSmoke.ts:617-622`, and splitting them is a separate piece of work).

## Approaches

**Measurement.**
1. **CHOSEN** ("Sí, vamos con el mapa automático"): an impact map **derived** from the imports for every check that imports code (unit, integration, metric ids, Node bench rows, goldens), a **declared** map for the browser checks and bench legs (they drive the built bundle), both kept complete by arch tests; per task the selected set plus fixed sentinels; G only when the generator or its harness is touched; the full pass at milestones; CI on the same selector; the Chrome bench per leg.
2. Rejected: a hand-written per-folder rule table. Less saving, goes stale, misses hidden dependencies.
3. Rejected: CI and milestone levers only. Leaves about 38 h of per-task batteries (the decisions' "21 h" is H alone; the time recon: H 92 runs, 21.2 h; G 51 runs, 13.5 h, plus 3.3 h of SIGKILL re-runs in SP7c).

**Water.**
1. **CHOSEN** (Option 1, item 3): big generated water is endless; small water and player water move.
2. Rejected: all generated water endless (the Minecraft model). It reverses SP7c's Points 1a and 2b.
3. Rejected: a bounded breach reach. It leaves walls of water at the bound and does not give "stays full when large".

## What was agreed

1. **The split** (2026-12-15): "Dos SP: primero simplificar el agua y las mediciones". No generator change; goldens unchanged.
2. **The fronts move** to a separate later SP (the decisions, 2026-12-15). Its name, SP7f, and its order are the controller's (D3).
3. **The priority** (2026-12-15): unattended batteries first, attended measurements second.
4. **The approach** (2026-12-15): approach 1 for measurement; order "the measurement work first, then the water simplification"; the controller's estimate SP7d ≈ 25-28 tasks.
5. **Option 1 with > 1,000 voxels** (2026-12-13): generated lake or cave water joined to the sea, or hitting the search window's bound, or holding more than 1,000 voxels, is permanent; smaller generated bodies and all player-placed or moved water stay finite. Companions: (a) a bucket take that gathers up to 8 eighths of connected finite water; (b) the share falls back to every candidate when the only room is through permanent water.
6. **The playback** (2026-12-15): "Todo correcto, de acuerdo con tus dos propuestas". As played back:
   - joined to the sea or > 1,000 voxels behaves like the sea: a broken rim lets out a spring-like flow ≤ 12 blocks that pulls back when plugged; the bucket fills without lowering it; moved or poured water reaching it joins and is gone;
   - bodies ≤ 1,000 and player water move as today;
   - the bucket's take gathers up to a full block of connected small water (the playback said undo of it shows the "water moved" notice; this spec does better, D23: undo is exact, and the notice shows only if the water moved meanwhile);
   - water poured at a big lake's shore spreads instead of standing still;
   - proposal 1: a body that runs past the ~48-block search window counts as big, so work stays bounded;
   - proposal 2: `floodedCave` becomes endless; a new small closed cave is the "small water still drains" review scene.
7. **From SP7c** (S7c:845-846, :853, M:2032): the user's observations at Task 51 are SP7d's first design point; the bucket residue in the same work block; "no persigo el máximo realismo" holds for SP7d's design; the lakeRim resting tilt stays on the backlog.
8. **Standing rules** (SP7c "What was agreed" item 11; global constraints): no gate loosened without the user; the 6:00 CI wall never raised; no CI job added (a 21st concurrent job queues behind GitHub's Free-plan limit of 20, SP7c rulings R30); heavy local commands one at a time under `flock` on the SDD lock and `systemd-run --user --scope -p MemoryMax=6G -p MemorySwapMax=512M`; the EC CPU-cap check before any bench; GPU and Firefox steps need the user; merges to `main` need the user's go-ahead.

## Decisions

Each names its source: "the user's" with the item above, or **controller's call** with its reason and the alternative.

### Decisions with a visible effect

- **D1 Big generated water is endless** (§9.1; the user's, items 3, 5, 6). Generated lake or cave water is permanent when its body is joined to open water, or holds more than 1,000 voxels, or does not fit the footprint of rule R-A′ (D11). *You notice:* break the rim of `springFall`'s lake (195,014 voxels) or of `def110k` (110,540) and a flow of at most 12 blocks comes out; plug it and the flow pulls back, as at `seaCave`. The lake stays full. No "+4,000 deferred". `farSeaCave` (11,698) stays full: under SP7c it drained.
  - *You also notice:* a thin generated tube is permanent even if it holds few voxels (the footprint rule): every tube longer than 30 blocks, and some from 17 blocks depending on alignment (one that spans columns a and a+1 and reaches x = 16a or 16a + 31 lies on a window ring, D11). **Controller's call**, accepted with the playback's proposal 1. *Reason:* one body gets one class wherever it is touched. *Alternative:* the literal "hits the bound" rule (R-A in the water recon §1), which splits one body by the touched column.
  - *You also notice:* touching a big lake's spill no longer empties the lake: the spill derives from the lake's permanent sources (D12), so it is re-derived, not drained (SP7c's D1 consequence, S7c:130, goes away for big lakes).
- **D2 Small water and your water move as in SP7c** (the user's, items 5, 6). A generated body of at most 1,000 voxels that fits a 30 × 30 footprint (D11) drains down to the gap (SP7c's 1a). Water you place, paste or move is finite whatever its size. The in-world 89-voxel `lakeRim` pond still drains.
- **D3 The fronts go to SP7f; SP7f after SP7d** (§14; controller's call on the name and order, from the user's split, item 4). Production keeps SP7c's fronts until SP7f. *Order:* SP7e and SP7f both follow SP7d, in either order. *Reason:* SP7e's lava pools take SP7d's classes, and SP7f's reset after a fall changes `fluidRules.ts` for the settle and for the runtime permanent flows that SP7d widens. *Alternative:* SP7f before SP7e, fixed; not needed, they touch different code.
- **D4 The bucket on a big body fills without lowering it** (the user's, item 6). The take is refused as `'permanent'`, so it gives a bucket and changes nothing (`src/sim/edits.ts:446-447`; the page handles the result as today). *You notice:* SP7c's "dent" (D6 there) now shows only on small bodies.
- **D5 The bucket's take gathers up to a full block** (§9.3; the user's, items 5, 6; the mechanism is a controller's call, D23). Taking from finite water holding less than 8/8 also takes from connected finite water within 2 blocks, up to 8 eighths in all, from at most 8 voxels. *You notice:* place a bucket on flat ground, let it spread, take it back: nothing is left (SP7c left a centre of 2/8 and six 1/8 films). Undo of that take puts every voxel back exactly; if the water moved meanwhile, undo refuses with "Can't undo there: the water has moved" (`src/ui/world/blockHistory.ts:55`).
- **D6 Water poured at a big lake's shore spreads** (§9.4; the user's, item 6; the fix b1 is a controller's call). Finite water beside permanent water no longer stands as a still 8/8 cube when its only room runs through the permanent water: it spreads over the dry or finite cells beside it. It still never flows sideways into permanent water; water that falls into it is absorbed (SP7c §3.5). *Alternative not taken (b2):* absorb it sideways into the lake. It breaks SP7c's "finite water never moves into permanent water".
- **D7 Saves** (§9.5; S1, the user's choice "Dejarlos así (Recomendado)").
- **D8 Review links** (§12; the user's proposal 2): `floodedCave` (def110k) now shows a big flooded cave staying full; a new small closed cave (≤ 1,000 voxels) shows small water still draining; `springFall` shows the lake staying full while its fall is cut and restored; `bucketPlain` re-checked (take after spread; a refusal on the big lake).
- **D9 The tasks get shorter** (§4-§7; the user's, items 1, 5, 7). Per task, the test batteries run only what the change reaches, plus sentinels; the goldens run only when the generator or its harness changes; CI runs the same selection; the Chrome bench runs only the legs a change needs, plus sentinel legs. *You notice:* fewer and shorter waits, and fewer attended bench sessions. The full pass still runs at the SP's exit and after any environment change (OS, browser, driver upgrade).
- **D10 The user's own measurements per leg** (§6.2; controller's call). The bench page takes `&legs=` (for example `?bench=medium&legs=L15`), the same selection `--legs` passes, so a Firefox recording you make can cover only the legs a change needs. *Alternative:* `--legs` only in the Chrome driver; it would not shorten your Firefox runs.

### Technical decisions (no visible effect)

Water:
- **D11 Rule R-A′** (§9.1; controller's call, the user's threshold, item 3, and proposal 1). A generated water voxel classified by the search is **permanent** when its body is joined to open water, OR the BFS counted more than 1,000 voxels, OR the body does not lie strictly inside the 3 × 3 window of every column it occupies. Per axis, with a = ⌊min/16⌋, the body fits when it lies in one column, or in columns a and a+1 with min ≥ 16a+1 and max ≤ 16a+30. A finite generated body is therefore ≤ 1,000 voxels and fits a 30 × 30 footprint (or one 16-wide column). *Reason:* every column then computes the same class for a body: a body that fits strictly inside every window it occupies is wholly seen by each of those searches (water recon §1), and a join or size test cannot split it. *Alternatives:* R-A (literal bound, splits bodies, S7c D4's edge by size); R-B (bound dropped: a winding body under 1,000 per window stays finite at any size, against the user's wording).
- **D12 One search path for all generated proto water** (§9.2; controller's call). The search walks every generated proto water voxel that rule 1 does not already make permanent: tagged (cave) water and untagged water under a lake corner. So a lake on a flooded cave is one body, and a cave joined to the sea through a lake is joined. Rule 2's seeds (`src/sim/permanence.ts:1011-1024`) then include a big lake's sources that feed out, so its spills are permanent where the derived byte equals the generated byte (:872). *Amends* S7c §2.3 ("Sea or river water is a target, never a path, so a cave joined to the sea only through a lake … is finite", S7c:327) and S7c §10's "a lake resting on permanent water drains" (S7c:605) for generated water.
- **D13 SP7d's new constants live in a sim-local module** (§9; controller's call), `src/sim/simLimits.ts`: `PERMANENT_BODY_VOXELS = 1000` (permanent when the count is greater), `GATHER_RADIUS = 2`, `GATHER_MAX_VOXELS = 8`. *Reason:* `src/core/constants.ts` is a global trigger of the map (D17) and selects every metric file (the map recon §b); a constant there would make every later SP7d water task select everything. *Alternative:* `core/constants.ts`, beside `SIM_MAX_UPDATES` (:307).
- **D14 Classes stay derived, unsaved, a pure function of generated data** (SP7c D17 kept). The window stays 48 × 48 (`WIN`, `src/sim/permanence.ts:212`) over the full height; the search stays metered by `SIM_SEARCH_VISITS` 50,000 per wall tick (`src/core/constants.ts:319`) with the held tick. DT1 stays exact.
- **D15 The A2 reference moves in lockstep** (§10.1; controller's call). `test/harness/permanenceRef.ts`, which imports nothing from `src/sim/permanence.ts`, gains lake water as a path, the > 1,000 count and R-A′'s footprint test; its `withheld` set (:331) becomes "the voxel's body is reference-finite". `permanenceMismatch`'s four parts stay gated 0.

Measurement (D16-D22) and the bucket and stall (D23-D24):
- **D16 The derived map** (§4.1; controller's call on the mechanism, the user's approach). Built on `test/arch/scan.ts` (`extractEdges` :228, `resolveTarget`, worker edges): one row per unit file, per integration file, per metric id (`findMetricCalls`, `test/harness/metric.ts:134`), per golden key's producing test, per Node bench row. A row's closure is every `src/` and `test/` file its file reaches by non-type imports, plus the declared data edges (D18).
- **D17 Global triggers select everything** (§4.1; controller's call): `vitest.config.ts`, `package.json`, `package-lock.json`, `.nvmrc`, `test/harness/fileCost.ts`, `src/core/constants.ts`, `test/arch/scan.ts`, the map modules themselves, and an unscoped `test/thresholds.ts` edit. An edit inside one metric id's rows of `test/thresholds.ts` selects that id only. Anything the selector cannot place selects everything.
- **D18 Three hub edges are cut, and data edges are declared** (§4.2; controller's call). `src/workers/protocol.ts:55` imports `MAX_COPY_SIDE` and `MAX_STEP_EDITS` from `sim/edits` (pulling in permanence, simReader, diffStore); `test/harness/nodeWorker.ts:30` imports `LIMBO_RETRY_MS` from `workers/taskHandler`; `test/harness/png.ts:10` imports `ui/crossSection/voxels`. Each constant or palette moves to a leaf module both sides import, and an arch rule keeps the leaves leaves. The other constant-only importers of `sim/edits` move to the leaf too (`src/persist/saves.ts:27`, `src/ui/world/blockHistory.ts:41`, `src/ui/world/pasteBatch.ts:27`; saves.ts alone pulls permanence, simReader and diffStore into persist); how many other constant-only edges remain was counted by the hub-edge task (Task 2): 252 cross-layer value imports whose value names are all ALL_CAPS, 109 of them into `core/`, none cut (listed in the Exit evidence, "Measurement"). Data edges the imports cannot see (a test reading `docs/superpowers/specs/assets/**`, `test/goldens.json`, fixtures) are listed in a table the arch test checks by scanning `test/**` for those reads.
- **D19 The declared browser map** (§4.3; controller's call). Selftest, the smoke, `mapLatency` and each Chrome bench leg name the `src/` areas they exercise (the map recon §a's second table is the starting draft). An arch test asserts every `src/` file the page bundle reaches (the closure of `src/main.ts`) is named by at least one browser row or by an explicit "no browser row" list, so a new file has to be placed.
- **D20 Tiers** (§5; the user's approach, item 7; the tier boundaries and the milestone triggers are controller's calls): per task = the selected set + the sentinels (typecheck, arch, a canary set); G only when a golden row is selected; milestone = the full pass. `caves` files run at 2 workers by default inside G (controller's call: 50 of SP7c's 51 G first passes were SIGKILLed on them and re-run that way, the time recon Table 3).
- **D21 Fingerprints on committed cells** (§6.3; controller's call). Bench and cell JSON gain `gitSha`, a `srcFingerprint` (FNV-1a 64 over the files of the leg's declared areas, the `srcKeyOf` pattern, `test/harness/cache.ts:121`) and the environment (Chrome version, renderer, kernel and Mesa, PRIME mode, panel Hz, Node). A cell is current while its fingerprint matches; a stale cell is listed for the next attended session, never fails CI (CI cannot re-measure it).
- **D22 CI selects with the same map** (§7; controller's call). `changes.mjs` emits filtered matrices; the full pass runs from the same `ci.yml` by a `workflow_dispatch` input, a `milestone/*` tag, or a non-docs push to `main`. No new job, no scheduled workflow.
- **D23 Gather-take on the sim side, G1** (§9.3; controller's call). The sim expands the take inside the edit batch's validation, by a fixed-order BFS, and returns the extra voxels with their before and after values; the page records them in the same history step. The history format does not change and undo is exact. *Alternative (the synthesis's option E):* record only the aimed voxel and refuse undo; undo would restore n0 eighths, so refusing needs a step marker, a format change. A gather on the main thread has no classes and stale values.
- **D24 The stall fix b1** (§9.4; controller's call). The room mask applies only when a masked-in side is a candidate. The share rule (lead 2, least side first) is unchanged, so SP7c's rest argument holds.

## Module layout touched

```
src/sim/simLimits.ts               new: PERMANENT_BODY_VOXELS, GATHER_RADIUS, GATHER_MAX_VOXELS (D13)
src/sim/permanence.ts              R-A′ at the class marking, lake water on the path, holdsTagged and the seed scan's section skip, body bounding box, stats (§9.1-§9.2)
src/sim/fluidSim.ts                the stall fix at the room mask; its module comment (§9.4)
src/sim/edits.ts                   the gather-take in validation; the EditResult's gathered voxels (§9.3); MAX_STEP_EDITS, MAX_COPY_SIDE imported from a leaf (D18)
src/sim/editLimits.ts              new leaf: MAX_STEP_EDITS, MAX_COPY_SIDE (D18)
src/workers/protocol.ts            imports the leaf; the edit reply's gathered voxels (§9.3)
src/persist/saves.ts src/ui/world/pasteBatch.ts   import the leaf (D18)
src/workers/taskHandler.ts         LIMBO_RETRY_MS moved to a leaf (D18)
src/ui/crossSection/voxels.ts      its palette moved to a leaf png.ts can import (D18)
src/ui/world/blockHistory.ts editPath.ts   the gathered voxels recorded in the same step (§9.3); blockHistory imports the leaf (D18)
src/ui/world/bench.ts              `&legs=`: standalone legs, chained groups, the quiet-sim barrier; L15 re-posed (§6.2, §10.2)
test/harness/impactMap.ts          new: the derived map and the selector (D16-D18)
test/harness/browserMap.ts         new: the declared browser map (D19)
test/harness/sentinels.ts          new: the sentinel sets and tolerances (§5.2)
test/tools/select.ts               new: the local selector CLI (§5.4)
test/tools/measureChrome.ts        `--legs`; fingerprints in the cell JSON (§6)
test/arch/impactMap.test.ts        new: completeness of both maps, leaves stay leaves, data edges (D16-D19)
test/harness/permanenceRef.ts      R-A′ in lockstep (D15)
test/harness/simScenarios.ts simWorld.ts   fixtures re-read; new bigLakeRim, gather and shore fixtures; F2/DT1 re-picked (§10)
test/metrics/fluidSim.metric.ts dt1Sim.metric.ts caves.metric.ts   F1-F3, DT1, A2 parts (§10.1)
test/bench/gates.ts noise.bench.ts   a row filter generalising SIM_BENCH_ONLY (§6.1)
test/unit/fluidStep.test.ts        the stall test updated (§9.4)
test/arch/sp.test.ts test/arch/masterSpec.test.ts test/unit/profiles.test.ts   SP7d started, 'SP7f', approval I's pins, §14's pins (§13, §14)
.github/scripts/changes.mjs shardLib.mjs unitShards.mjs metricShards.mjs fastShards.mjs   selector, filtered matrices, rebalance (§7)
.github/workflows/ci.yml           filtered matrices, the full-pass triggers, nproc/lscpu, empty-matrix guards (§7)
src/core/ids.ts test/harness/sp.ts test/thresholds.ts   'SP7f'; started 'SP7d'; C7.waterWall → 'SP7f' (§13)
```

## 1. Hard constraints

These hold for every SP7d task and are restated in every dispatch prompt:
- **No gate is loosened without the user.** Approvals I and II are the only gate-adjacent changes, and both go to the user with this spec.
- **The 6:00 CI wall is never raised.**
- **No CI job is added.** A split that adds a 21st concurrent job is not allowed (GitHub's Free plan runs 20 at once; SP7c's Task 35d's 21st job queued about 2:40, rulings R30). No scheduled workflow (the CI recon §6, lever A's flag).
- **Heavy local commands one at a time,** under `flock` on the SDD lock and `systemd-run --user --scope -p MemoryMax=6G -p MemorySwapMax=512M`, with at least 6 GB available (`free -m`); the laptop's 15.7 GB is shared and an OOM kill takes down the terminal.
- **The EC CPU-cap check before any bench** (AC online; 6 and 20 busy threads sampled while busy); with the cap on, ask the user for an EC reset and measure nothing.
- **GPU and Firefox steps need the user** (PRIME on-demand, the panel at 240 Hz, screen on and unlocked, AC).
- **Merges to `main` need the user's go-ahead.**
- **Agents never kill or touch processes they did not start.**
- **`GENERATOR_VERSION` stays 10 and the 68 goldens are unchanged.**

## 2. Where the time goes today (the time recon)

- **SP7c:** agents were active 90.2 h of 237 h elapsed; measurement took about 45-47 h of it (about 50 %): local vitest under the heavy lock 36.9 h, CI 2.7 h beyond it, Chrome cells, smoke, Node bench and builds about 5-7 h (**estimate**).
- **H** (`npm run typecheck && npm test`): 92 runs, 21.2 h, a median of 829 s, each re-running all 22 metric files' fast tier and the whole unit tier whatever was touched.
- **G** (goldens): 51 runs, 13.5 h, plus about 3.3 h of `caves` re-runs after SIGKILLs in 50 of 51 first passes; `test/goldens.json` did not change across SP7b or SP7c.
- **CI:** 59 attempts, 67.8 runner-hours; 15 of 53 code attempts over 6:00; 8 inserted CI-repair tasks.
- **Attended:** three full Chrome GPU cells at 48.5-50.5 min each, every bench running all legs (851 s of script) even when only L15 changed; about 86 h of elapsed waiting on the user's steps.
- **What selection cannot cut:** CI's fixed 4-5 min per job (runner spread alone moves a job by ±1:30) and the user-gated waits themselves.

## 3. Order of work

The measurement work comes first (the user's order, item 7), so the water tasks run under the tiers: Tasks 2-11 build the map, the selector, the legs and CI's selection; checkpoint MP1 (Task 12) records a selected and a full cold pair and switches the SDD process to the tiers (§5.3); the water tasks (13-24) follow; one attended laptop session (Task 26) gathers every Chrome and Node measurement SP7d needs, the leg calibration included, so the user is asked once (priority 2); the milestone pass and the exit close it (§15).

## 4. The impact map

### 4.1 Derived rows (D16, D17)

- **What a row is.** A check that imports code: each `test/unit/**` and `test/integration/**` file; each metric id (`metricTest(id, parts)`, enumerated statically by `findMetricCalls`, `test/harness/metric.ts:134`; `coverageErrors` at :154); each golden key, through the test that produces it; the Node bench (one `test(...)` in `test/bench/noise.bench.ts:144`, 1,971 lines and 82 imports; its 50 kernels are `test/baselines.json`'s `kernels`, defined inline; `test/bench/gates.ts` holds the gate helpers). Import closures cannot tell the 50 kernels apart (they share one file's closure), so a hit on the bench file's closure selects every bench row unless per-row scopes are declared (§6.1; how is open for the plan). The arch tests are not rows: they scan the whole repo and always run (a sentinel, §5.2).
- **Its closure.** The files reached from the row's file by non-type imports, resolved by `scan.ts`'s rules (the same resolver the import-layer rules use, `test/arch/rules/imports.ts`), plus its declared data edges (D18). A metric id's closure is its file's closure: the selector picks files, then filters inside the file by test name (`-t` on the id) where the file holds several ids.
- **The selection.** For a diff (a base commit to the working tree), a row is selected when its closure holds a changed file. A change to a global trigger (D17) selects every row. A change to `test/thresholds.ts` selects the ids whose rows changed, read by a small parser over the diff's hunks; a hunk outside any id's rows is unscoped and selects everything.
- **Dependency-free.** `impactMap.ts` imports only Node built-ins and `scan.ts` (itself built-ins only, `test/arch/scan.ts:1-4`), so `changes.mjs` can import it before `npm ci` under Node 24's type stripping (`.nvmrc` 24). `scan.ts` is erasable syntax: `tsconfig.base.json:10` sets `"erasableSyntaxOnly": true` and `tsconfig.test.json` extends it over `test/**/*.ts`. Two constraints follow. (1) `findMetricCalls` and `coverageErrors` live in `test/harness/metric.ts`, which imports `vitest` (:4) and `../thresholds` (:6), so `impactMap.ts` cannot import them: the static metric-call enumeration moves to a dependency-free module both import (or, if that proves impractical, the CI selector runs after `npm ci`). (2) Under plain Node, relative imports must carry `.ts` (as `test/tools/measureChrome.ts:52` `'./cdp.ts'`, allowed by `allowImportingTsExtensions`, `tsconfig.test.json:3`); the extensionless `from '../scan'` style (`test/arch/rules/imports.ts:1`) does not resolve there.
- **Expected selection** (the map recon §c, simulated on SP7c's history with the hub edges cut; **estimate**): per commit, a mean 33-37 % of metrics-quick cost and 21 % of unit cost; a typical sim-only push 28-38 % of quick cost and 4-17 % of unit cost. Full selections came from `core/constants.ts`, `world/blocks/fluid.ts`, `vitest.config`, `package.json`, `fileCost.ts` and unscoped threshold edits.

### 4.2 Hub edges and data edges (D18)

- **The three edges** (the map recon §b): with them followed, terrain, surface, region and render all "depend" on the sim, and SP7c's mean per-commit selection rises from 37 % to 45 % of quick cost. Those figures (and §4.1's 33-37 %) come from the recon's `refined.mjs`, which cut every ALL_CAPS-only import edge, not only these three; cutting only the edges listed here may select more (**estimate**, re-read on SP7c's history once the map exists).
  - `src/workers/protocol.ts:55` → a new leaf `src/sim/editLimits.ts`, which the callers import directly: protocol.ts, and the other constant-only importers `src/persist/saves.ts:27`, `src/ui/world/blockHistory.ts:41` and `src/ui/world/pasteBatch.ts:27` (`sim/edits.ts` may still re-export the constants for its other users).
  - `test/harness/nodeWorker.ts:30` → `LIMBO_RETRY_MS` (`src/workers/taskHandler.ts:151`) moves to a leaf both import.
  - `test/harness/png.ts:10` → `SEA_LEVEL_Y`, `VOXEL_COLORS`, `voxelRgb` move to a leaf `ui/crossSection` imports.
  - An arch rule: a module named a leaf imports nothing but other leaves and `core/` constants of its own layer.
- **Data edges** (a declared table, checked): `g1.metric.ts` reads `assets/sp4a … sp7c/*.json` (`test/metrics/g1.metric.ts:211-218`); `fluidSim.metric.ts` reads `assets/sp7c/sim-tick.json` (:752); `masterSpec.test.ts` reads `production-check.json` and the specs; the goldens rows read `test/goldens.json`; also `test/unit/benchFiles.test.ts:9-16` (assets sp6a, sp7b, sp7c), `revealTable.test.ts:37` (`goldens.json`), `reviewSlices.test.ts:386`, :493 (assets sp3c, sp3e), `uiSmoke.test.ts:193` (`goldens.json`), :696, :1622, :1809 (assets) and :1894 (a spec `.md`), and `test/bench/noise.bench.ts` (`sim-tick.json`, :105). The arch test scans `test/**/*.ts` for reads under `docs/superpowers/specs/` (assets and spec `.md` files alike), `goldens.json` and fixture paths, and fails on any read the table lacks.

### 4.3 The declared browser map (D19)

The browser checks import nothing from `src/`; they drive the built bundle. Their rows are declared in `test/harness/browserMap.ts` (the map recon §a's table is the draft):

| row | areas |
|---|---|
| the spine (under every leg) | `ui/world/worldPage.ts`, `frameStep`, `engine/**` (coordinator, workerPool, rings, throttle), `render/**`, `mesh/**`, `workers/task.worker` |
| L0-L6 (stream) | spine + `gen/**` terrain, caves, fluids; `light/**` |
| L7-L14 (Apply, undo, teleport, edit, save, paste, caves, X-ray) | spine + `applyControl`, `teleport`, `engine/invalidation`, `sim/edits`, `simHandler`, `editPath`, `light/relight`, `persist/**`, `sim/diffStore`, `autosave`, `clipboard`, `pasteBatch`, `gen/caves/tags`, `render/culling`, `mesh/connectivity`, `mesh/xray`, the X-ray palette |
| LW (water) | spine + `mesh/fluid`, `render/materials`, `gen/fluids/**`; in the whole script also `applyControl` and the X-ray (its first frame undoes L14's state, §6.2) |
| LR (reveal) | spine + `gen/fluids/reveal`, `render/reveal` |
| L15 (flood) | spine + `sim/**`, `workers/simHandler`, `sim.worker`, `engine/simClient`, `simRing`, `mesh/fluid`, `world/blocks/fluidRules` |
| selftest | the goldens' closure + `engine/workerPool`, `persist/idb` |
| smoke | the union (runs whole, Non-goals) |
| mapLatency | `ui/map/**` and the map-tile workers |

The spine changed in many SP7c commits (`worldPage.ts` 16, `protocol.ts` 12), so a diff alone would select every leg on most commits (the map recon §c). The bench's gain comes from tiering (§6.2), not from diff skipping.

## 5. Tiers and the SDD rule

### 5.1 The tiers (D20)

| tier | when | runs |
|---|---|---|
| **per task (H-selected)** | every implementation task and fix round | typecheck; arch (always); the selected unit, integration and metrics-fast files (selected ids); the sentinels |
| **G** | only when a golden row is selected: a change inside a golden row's closure (`src/gen/**`, `src/core/**`, `world/blocks`, `world/store`, the golden harness and, for the sp7a keys, `light`, `mesh` and `workers`; the map recon §a) or a global trigger | `npm run test:goldens` as today, the `caves` files at `--maxWorkers=2` in their own invocation |
| **metrics-quick, selected** | a task that changes a metric's definition or its bound, or that the plan names | the selected quick files |
| **milestone (full)** | before the merge to `main` at the SP's exit; after an environment change (OS, kernel, browser, driver, Node); after a map bug is found | full H, full G, `npm run test:metrics:full`, the smoke, the Node bench, the whole Chrome script, the user's Firefox recording |

### 5.2 Sentinels

- **Always:** typecheck, arch, and a canary set of 3-5 files, named in `test/harness/sentinels.ts`, chosen by `FILE_COST` (`test/harness/fileCost.ts:26`) to touch the store, the generator, the mesher and the sim cheaply, with a total under about 60 s locally (**estimate**, set in the task). A canary that fails is a real failure, not a tolerance.
- **Bench sentinels:** the L0-L6 group (95 s of script) runs with any selected leg. A timed sentinel out of its tolerance band is re-run once (SP7b rulings R12), and if still out it escalates to the whole script; it does not fail by itself. The bands come from SP7c's spread (R67's idle-main frames, R37's `sim.tick` misses) and are normalised by the calibration ratio as `gates.ts` does.
- **Node bench:** `test/bench/gates.ts` gains `BENCH_ONLY=<rows>`, generalising `SIM_BENCH_ONLY` (:141-150); selected rows run, plus a fixed cheap sentinel row; the calibration ratio still normalises. Today `SIM_BENCH_ONLY` means "no gate, no record" and `BENCH_RECORD=1` with it throws (:141-150); whether a `BENCH_ONLY` run gates its selected rows, and whether records stay full-only, is for the plan to state.

### 5.3 The SDD rule (for the plan; the SDD process lives outside the repo and adopts it)

**Controller's call**, from the user's approach (item 7): per task the selected H, G only when the generator is touched, the full pass at the exit. Every plan task's verification step reads: run `node test/tools/select.ts --base <task's parent>`, then the commands it prints (the selected H with sentinels; G only if it says so), each under `flock` on the SDD lock and `systemd-run --user --scope -p MemoryMax=6G -p MemorySwapMax=512M`, one at a time. A task that touches a metric's definition or bound also runs that metric's quick file. A fix round re-selects from the task's parent. The full pass runs only at the milestones of §5.1. A miss found there (something the map should have selected) is a map bug: it gets a ruling, a fix to the map and a re-run of the affected tasks' selection.

### 5.4 The local selector

`test/tools/select.ts --base <sha> [--json]`: prints the selected rows with the reason for each (the changed file that reached it), the vitest commands (projects, files, `-t` filters), whether G runs, the bench rows and the Chrome legs to run, and the stale cells (D21). With `--full` it prints the milestone pass. It has unit tests over fixed diffs.

## 6. The bench per leg and fingerprints

### 6.1 Node bench

Its rows are derived from the bench file's closure (§4.1): all 50 kernels live in `test/bench/noise.bench.ts`, so imports alone select the whole bench on any hit; **controller's call:** the Node bench is selected as a whole on any closure hit (no per-row scopes, no file split): it runs unattended in about 2.5-5 min, so finer selection is not worth a declared table. Records (`BENCH_RECORD=1`) stay full-only, as `parseSimBenchEnv` already enforces (gates.ts:141-150); `BENCH_ONLY` stays a development filter with no gate and no record. The EC CPU-cap check still comes first (AC online, 6- and 20-thread busy loops sampled while busy); with the cap on, the user is asked for an EC reset and nothing is measured.

### 6.2 Chrome bench `--legs` (D10)

The units of selection, the barrier and the calibration are **controller's calls**.

- `parseMeasureArgs` (`test/tools/measureChrome.ts:133`) gains `--legs L15,LW` and passes `&legs=` to `?bench=medium`. The page (`src/ui/world/bench.ts`) runs only those legs.
- **Units of selection:** LW, LR and L15 stand alone, each "a leg of its own" (`BENCH_WATER_LEG` :419, `BENCH_REVEAL_LEG` :464, `BENCH_FLOOD_LEG` :508). LR and L15 start with a teleport and a wait for the reveal. LW's first frame first undoes L14's state (X-ray off, and L14's edit set back through the apply control, :389-394) before its teleport; run alone, LW skips that step (nothing to undo on a fresh page), and its row in the browser map names `applyControl` and the X-ray palette since the whole script still runs it. L0-L6 is one group (the timed script); L7-L14 is one chained group (L10 starts at L9's destination, L11-L13 at L10's hover point, L14 where L13 left the camera). `LEG_STARTS` (:545-546) spans only `BENCH_LEGS` (L0-L6, the 95 s timed script) and stays as it is: L0-L6 always run as one unit.
- **The quiet-sim barrier:** each selected unit starts on a fresh page and waits until nothing is due in the sim and the since-post window is closed, so no backlog crosses legs (SP7c rulings R62: L12's paste backlog reached L15's first post).
- **Gated cells come only from the whole script (controller's call).** A leg run alone is for development, diagnosis and sentinels; no gated G1 or L15 cell is ever read from it, so no gate changes how it is measured. The attended saving comes from the tiers instead: during the SP, tasks use leg runs; the whole-script GPU cell is measured **once, at the exit** (Task 26), instead of the three full cells SP7c ran. In that session each standalone leg and group is also run alone beside the whole script and the difference is logged in the Threshold log, as data for a later decision; adopting leg-alone readings for gated cells would need the user's approval.
- **Cost today:** the script is 851 s at every cap (`measureChrome.ts:59-63`); L10-L12 are 361 s (42 %), L15 40 s (4.7 %). A full GPU cell (bench1 + bench2 + w4 + flight + enter) took 48.5-50.5 min in SP7c (the time recon Table 1). A cell about L15 alone becomes L15 + the L0-L6 sentinel group: 135 s of script caps (95 + 40), plus page loads, reveal waits and the quiet-sim barrier (**estimate** about 3-5 min per bench run in all).

### 6.3 Fingerprints (D21)

The bench JSON already records Chrome version, renderer, ozone platform, shader cache and load, but no git SHA or source hash (the map recon §d). It gains `gitSha`, `srcFingerprint` per leg (over the leg's declared areas, §4.3) and the environment fields of D21. The selector lists a committed cell as stale when its leg's fingerprint differs at HEAD; the list goes to the next attended session. Any environment change makes every cell stale, which is the milestone tier's "environment change".

## 7. CI on the same selector

### 7.1 What changes (D22)

Each item is a **controller's call**; the levers are the CI recon's §6 (A, B, C, D, E, J), none adding a job.
- **`changes.mjs`** (`.github/scripts/changes.mjs`, the docs-only classifier, :18-27) gains the selector: from the push's base (its existing `resolveBase`), it emits the unit, metrics-fast and metrics-quick matrices filtered to shards holding selected files, and each shard's file list. The shard tables' coverage check (`coverageProblems`, `.github/scripts/shardLib.mjs:60-83`) runs on the unfiltered tables as today, so every file still belongs to exactly one shard. Any doubt it already has (unknown event, new branch, force push, missing base, empty diff, git error) runs the full path.
- **Inside a shard,** only the selected files run (vitest gets the file list). An empty matrix skips its job with an `if:` guard (GitHub rejects an empty matrix), and `ci-ok` (`.github/workflows/ci.yml:218-224`) treats a skipped selected job as it treats the docs path's skipped metrics jobs.
- **The full pass:** a `workflow_dispatch` input `full`, a `milestone/*` tag, or a push to `main` that is not docs-only. Same jobs, same `ci.yml`.
- **Docs path widened (lever E):** a spec asset JSON forces the metrics only when a metric reads it (the data-edge table, §4.2); `test/arch/**` is docs-path-safe (no `test/**` file imports it, the CI recon §5), except `test/arch/scan.ts` (a global trigger, D17, imported by `impactMap.ts` and so by `changes.mjs`) and the maps' arch tests (`test/arch/impactMap.test.ts`), which stay on the code path. 5 of the last 15 `main` pushes would have taken the docs path (they ran all jobs at 4:57-7:02, four of them at 6:05-7:02, for a `production-check.json` or an arch pin).
- **Lever C:** about 100 s of summed time moves from `unit (heavy-a)` (median 5:01, the overloaded shard, the CI recon §3) to `liveness` (for example `terrainScatter` 56.5 s and `riverMouth` 40.5 s), and new unit files go to the shard with the least summed time (a check in `unitShards.mjs`' self-test), replacing SP7b's "new files join heavy-a" (`.github/scripts/unitShards.mjs:42`).
- **Lever A (slow checks to the milestone tier), taken through selection:** the approach the user chose reads "CI uses the same selector, with slow checks moved to the milestone pass". On a selected push, the slow checks the CI recon names for lever A (the large_biomes metrics slices, the unit liveness files, the fuzzes, the slow golden files) run only when the change reaches them, which for SP7d's water and measurement work is rarely; the milestone pass always runs them. They are not dropped from the full pass, so the full pass's 6:00 margin rests on C (and B/D if they pass their trials), which the CI recon judges not enough on its own against the slow-runner draw (about −0:30…−0:60 without A, its §6); §7.2's stop for the user covers that case. **Controller's call** (the reason: the full pass is the milestone pass, and taking checks out of it would reduce what the milestone measures).
- **Lever J:** each job prints `nproc` and `lscpu`'s model in an existing step, to test the slow-runner hypothesis behind every budget.
- **Trials only, adopted only if a measured cold pair says so:** B (`check`'s integration in parallel except the wall-clock files such as `abort.test.ts`; today `fileParallelism: false`, `vitest.config.ts:22-25`) and D (`maxWorkers=4` on the unit shards). Either one is dropped on any flake.
- **Also:** the CI cache key hashes all of `src/**` (`ci.yml:133`, :171); narrowing it to `SRC_KEY_SCOPE` (`test/harness/cache.ts:70`) keeps the region cache warm on sim-only pushes, and `test/unit/regionCache.test.ts:655-662` still checks the key covers the scope. Not on the critical path (the CI recon §3), so it is taken only if free in the selector's task.

### 7.2 Targets

- **A selected push:** typically ≤ 5:00-5:30 (**estimate**: a sim-only push drops the terrain and surface slices, about 3:30-4:30 if the unit shards filter inside, the map recon §c).
- **The full pass:** ≤ 6:00 on two cold runs at the exit, 20 jobs, the wall never raised. Today it reads 5:38-6:14 (the CI recon §1): a slow runner draws in about 43 % of job runs and is 1.6-2.1× slower. Levers C (and B/D if they pass their trials) are its margin. If two cold runs miss 6:00, the controller stops for the user; no job is added and no sample is reduced. **MP1 (Task 12, controller's call):** its full cold pair is recorded, not a stop: a miss there sends levers B/D (Task 11) and C back for another round while the water tasks go on; the stop is at the exit's pair (Task 27).

## 8. Risks and guards for the measurement

The guards are **controller's calls**; the risks are the ones the controller named on 2026-12-11 (the decisions) and the map recon §e found.

| risk | guard |
|---|---|
| A stale map silently skips an affected check | the map is derived, not written; the arch test fails on any metric id, unit/integration file, golden row, bench row, leg or smoke without a row, on undeclared data reads and on a bundle file no browser row names; anything unplaceable selects everything; the milestone pass catches the rest, as a map bug with a ruling |
| Cross-leg effects (SP7c's L12 → L15 counting artifact, R62) | the quiet-sim barrier and a fresh page per unit; calibration once; the whole script at milestones |
| Shared hubs selecting everything | the hub edges cut (§4.2); SP7d's constants in `src/sim/simLimits.ts` (D13); threshold edits scoped per id |
| Flaky sentinels (R67 idle-main frames; R68 `check` 3:15-5:44 on identical content; R37 `sim.tick`) | timed sentinels re-run once, then escalate to the full script; bands from historical spread; CI timing compared only across cold runs; the EC and GPU checks first |
| A fingerprint missing an environment change | the environment fields of D21; any change makes every cell stale |
| An empty matrix or a skipped job read as failure | `if:` guards; `ci-ok` reads skipped as the docs path does; the selector's self-test covers an empty selection |
| A selector bug in CI | `changes.mjs --self-test` gains selection cases; a doubt runs the full path; every push to `main` runs the full pass |

## 9. The water

### 9.1 Rule R-A′ (D11)

The search (`src/sim/permanence.ts`) runs once per column C over C's 3 × 3 window (`WIN = 48`, :212) at full height. Today:
- its seeds are C's tagged voxels in index order (:664-672), its path tagged proto water only (`taggedAt`, :523-526), its target open water (`openWater`, :514-520); `ruleOne` returns finite for untagged water under a lake before any search (:409);
- a component touching the window's outer ring sets `sAtBound` (:629); a neighbour of open water sets `sJoined` (:638-644); C's voxels of the component are marked permanent only if `sJoined` (:657); a bound hit is finite and counted (:661).

A body that never reaches the ring has been visited whole, so `sTail − sStart` is its exact voxel count (each voxel queued once through the `seen` bitset). SP7d changes the marking at :657 to: permanent when `sJoined`, or `sAtBound`, or `sTail − sStart > PERMANENT_BODY_VOXELS`, or the body's x/z bounding box (tracked by the BFS only while `!sAtBound`, arithmetic, no new reads) fails D11's footprint test. `connectSearchAtBound` now means "a share made permanent by the bound".

### 9.2 The path (D12)

- `ruleOne` (:403-410) sends untagged water under a lake corner to the search instead of returning finite.
- `taggedAt` accepts lake water: generated proto water whose quart corner's column sample is a lake (`lakeMask` 1), read from the window's samples as `openWater` reads them (:518).
- `holdsTagged` (:529-545) and the seed scan's section skip (`sectionCave(sy) === 0`, :670) stop skipping sections with cave byte 0 when they hold lake water.
- **Cost:** a lake column's first touch now runs a search of up to about 48 × 48 × depth visits (**estimate** about 70k at depth 30, about 1.4 held ticks at 50,000 visits per wall tick). `sim.classify` records it (Task 26). A later lever, only if `sim.classify` shows a problem: stop a component once it is decided permanent and mark C's remaining visited voxels with a second bitset.
- **Side effect:** `farSeaCaveShare` is 0 by construction (a finite body's 6-neighbours all lie inside every window it occupies, so the reference's global flood cannot join it). **Controller's call:** gate it 0 (a TIGHTEN) on quick caves, as a guard on R-A′.

### 9.3 The bucket's gather-take (D5, D23)

- **Today:** the take writes only the aimed voxel with no fluid (`src/sim/edits.ts:396`); it is refused `'permanent'` through `hooks.currentClass` (:446-447, :713); history records the posted edits by index (`src/ui/world/blockHistory.ts:261`).
- **When it gathers:** the aimed voxel holds finite water of n0 < 8 eighths. At n0 = 8 nothing changes (SP7c's `lakeDent` stays as it is).
- **The walk:** a BFS from the aimed voxel over 6-neighbours holding finite water by exact class (`currentClass`), never through permanent water, lava or a missing class; order by BFS distance, then +y, −x, +x, −z, +z, −y (up first, then the share's W, E, N, S ties). It takes whole volumes until 8 eighths are taken; the last voxel is partial, written finite with m − k eighths (the sim fixes its falling bit). Bounds: Manhattan radius ≤ `GATHER_RADIUS` (2), at most `GATHER_MAX_VOXELS` (8) voxels changed. Voxels whose 3 × 3 is not Published are skipped (deterministic).
- **The reply:** `EditResult` gains the gathered positions with their `prev` and `next`; the page appends them to the same `BlockStep`. The saved history keeps its per-voxel `{x, y, z, before, after}` format. Undo is exact through the existing path; if any voxel moved meanwhile, the existing `WATER_MOVED_UNDO` notice shows. `MAX_STEP_EDITS` (32,768, `src/sim/edits.ts:121`) is not affected (8 extra at most).
- **Enough for SP7c's residue:** bucketPlain's rest state, a centre of 2/8 and six 1/8 films within distance 2 (the synthesis, Finding 3), is taken whole: 8 eighths.

### 9.4 The stall fix b1 (D6, D24)

Today (`src/sim/fluidSim.ts:1172-1175`) the share keeps only the sides `nearestRoomDirs` names: `if (dirs !== 0) … sides[f] = -1`. When every named side holds permanent water (`candidate()` returns −1 for it, :735-742, while `hasRoom()` is true for it, :761-769), nothing is shared. A unit test pins this (`test/unit/fluidStep.test.ts:512`) and the module comment says it (:59-66). SP7d applies the mask only when a masked-in side is a candidate:

```ts
if (dirs !== 0) {
  let toward = false;
  for (let f = 0; f < 4; f++) if ((dirs & (1 << f)) !== 0 && sides[f]! >= 0) toward = true;
  if (toward) for (let f = 0; f < 4; f++) if ((dirs & (1 << f)) === 0) sides[f] = -1;
}
```

The share rule is unchanged, so each share still lowers Σn² without raising the fall or map quantities: SP7c's rest argument holds. Only states that used to stall move (n ≥ 2 and a non-room side holding n − 2 or less). Generated 8/8 lakes and one-per-block spills stay at rest. To update: that unit test, the module comment and S7c §3.4 step 2.

### 9.5 Saves (D7) — S1, the user's choice

Classes are not saved (SP7c D17); they are re-derived at load, so no format change is needed. In an SP7c save with a big lake partly drained: its untouched voxels read permanent; its drained voxels hold air entries or bit-7 residue, which is finite. Once touched, residue below 8/8 next to the lake is replaced by permanent pulls and absorbed (`pulled`, `src/sim/fluidSim.ts:1110-1112`); a dry voxel between two standing generated sources becomes a source again; elsewhere the lake grows flowing rims within 12 blocks. The lake does **not** heal to full.

- **S1 (recommended): accept it and say so.** Docs, and one in-process integration case (a drained-lake save opened under SP7d: untouched voxels permanent, the residue bounded). 0 extra tasks. *Reason:* SP7c saves are days old; the effect is bounded and visible only where a big lake was drained.
- **S2: a one-time heal.** For a world saved before SP7d, when a voxel's generated water belongs to a permanent body and its entry differs in fluid only (same block state), the entry is removed. Consistent, since SP7d refuses taking from a permanent body anyway. It needs a record marker (`fluidSim?: 1` accepts only 1, `src/persist/saves.ts:55`, :237), so a value 2 or a new field; a value 2 alone would read as a pre-SP7c save ("Any other value reads as an old save (SP7c D38)", :236) unless the reader at :237 changes, so a new field is the safer form; it must run lazily at first classification, with care for DT1 (which runs SP7d saves only). About **+2 tasks (estimate)**.

### 9.6 SP7c text this spec supersedes (for generated water)

D1's "break a lake's rim and watch it drain" holds for small bodies only (S7c:129-130); D4's classes gain size and footprint (S7c:134-139); D6's dent and "whatever its volume" become "a big body refuses the take; a small one gives up to 8 eighths, gathered" (S7c:141-145); D17's "Accepted edge" by window no longer splits a body (S7c:173); §2.3's path and target (S7c:327); §3.4 step 2's mask (S7c:379-399); §6.4-§6.5's take and history (S7c:541-554); §10's "a lake resting on permanent water" (S7c:605); §12.1's F2 rows (S7c:631-635); §13.1's `floodedCave` and `farSeaCave` lines (S7c:693, :696). The SP7c spec itself is not edited (it is complete); master §4.11 is amended (§14).

## 10. Metrics, gates and tests

No gate is loosened. Approval I moves when `C7.waterWall` gates; approval II re-poses F2's and L15's scenario with the same bounds. Every other change below is a **controller's call** (A2 in lockstep, F1's `lakeRimWide` as player water, F3's new recorded part, DT1's re-scan, the laptop re-recording), made so that each metric keeps measuring what it measured under SP7c's rules.

### 10.1 What changes

| row.part | change | tier |
|---|---|---|
| A2 `permanenceSpring`, `permanenceSea`, `permanenceRiver`, `permanenceTagged` | reference in lockstep (D15): lake water as a path (`lake` bitset, `permanenceRef.ts:203`; the window search :244-330; the ring test :277), the > 1,000 count, R-A′'s footprint; still gated 0. Lake corners stay under `permanenceSea`. The flow classes (`flowPermanent`/`flowFinite`) shift and stay recorded | every tier (no `tiers` on the rows, `test/thresholds.ts:183-186`; `caves.metric.ts` runs in fast's `caves-clipboard-dt1` shard, `fastShards.mjs:37`) |
| A2 `farSeaCaveShare` | gated 0 (TIGHTEN, §9.2). Today it is written only by the plain `test(...)` "A2 permanence recorded per job" (`caves.metric.ts:1058`), not a `metricTest` part, so gating it needs a new `metricTest` part and threshold row. It reads NaN when `taggedFinite` is 0 (`permanenceRef.ts:429`), so the plan states how an empty population reads, so the gate cannot fail on it spuriously | quick caves |
| A2 `connectSearchAtBound` | recorded; reworded "made permanent by the bound" | quick caves |
| F1 `restTicks` | bound unchanged (finite, a fixture not at rest by 20,000 ticks fails). `lakeRimWide` (8,178 ticks, S7c:1277) is kept as **player water** (bit-7 sources), so "beyond the opening's 3 × 3 the tilt stays" is still tested where it can still happen; the new max is re-read | fast, quick |
| F1 `volumeDrift` | its fixtures stay finite and valid (`VOLUME_FIXTURES`, `test/metrics/fluidSim.metric.ts:86`: `lakeRim`, `bucketPlain`, `lakeDent`, `floodedCave`, `cappedVoxelDrained`); gains the gather and shore fixtures (bound 0 unchanged) | fast, quick |
| F1 `convergeTicks`, `tickLogDiffs`, `returnMismatch` | unchanged | fast, quick |
| F2 all four parts | re-posed on SP7d's worst flood (approval II), bounds unchanged: the heavier, by updates to rest, of (a) a maximal water paste (32,768 voxels, `MAX_STEP_EDITS`; pasted water is finite, S7c §6.3) released by an edit into a ≥ 100k-voxel dry cave net, and (b) a big permanent body breached into such a net (it carries the first-touch search cost and its 12-block flow); quick runs the heaviest such flood whose run to rest fits a quick job, full the worst (SP7c rulings R29's rule kept). `tickP95Ms` reads the re-recorded `sim.tick` row (Task 26) | `updatesOverCap`, `diffBytesPerVoxel`, `remeshHz` quick, full; `tickP95Ms` every tier (`test/thresholds.ts:279-280`, :287) |
| F3 `idleTicks`, `idleDiffEntries`, `idleUnsettledChanged`, `ticksOutsideFront` | unchanged (nothing scheduled; explicit-class fixtures) | fast, quick |
| F3 `restChanges` | unchanged (`lakeRim` stays finite) | fast, quick |
| **F3 `spillRederive` (new, recorded)** | on a real region holding a big lake and its spills: every water voxel of its columns scheduled once, or one edit inside the lake, run to rest; voxels changed. It answers the main unconfirmed risk: do permanent lake sources re-derive the generated spills exactly? Mechanism says mostly yes (derived ≤ generated; mixed voxels finite and at rest); possible exposures: voxels differing only in bit 6 or the falling bit, and the derivation's 3 × 3 against the settle's radius 16 (the water recon §3) | quick |
| DT1 `simDiffs` | bound 0 unchanged. Its tick-0 cave (`test/harness/simScenarios.ts:1294-1296`) is probably now permanent (size **UNCONFIRMED**); re-scanned for a body ≤ 1,000 voxels that still leaves deferred ticks at tick 200, or `DT1_SIM_MAX_UPDATES` (64, :1282) lowered | fast, quick (`fileCost.ts` fast `dt1Sim` 63 s, quick 44.1 s; no tier skip in `dt1Sim.metric.ts:85`) |
| G1 L15 parts | re-posed with F2 (approval II), bounds unchanged | committed JSON |
| P1 `sim.tick`, `sim.classify` | re-recorded on the laptop with the EC check (Task 26); `sim.classify` shows the lake searches | bench |

### 10.2 Fixtures (`test/harness/simScenarios.ts`)

| fixture | SP7c | SP7d |
|---|---|---|
| `lakeRim` (:181; 432 voxels) | finite | finite, unchanged |
| `lakeRimWide` (:194-206; 2,160 voxels across 4 columns) | finite | permanent by size and footprint under the classifier; kept as player water (bit 7) for F1 |
| **`bigLakeRim` (new)** | — | a real-classifier lake over 1,000 voxels: the rim broken gives a ≤ 12-block flow, the lake stays full; re-plugged, the flow pulls back |
| `lakeDent` (:215; 162), `floodedCave` (:230; 256), `springIntoDrainedLake` (:295; 476), `cappedLakeSpill` (:159; 40) | explicit classes, finite | unchanged; `floodedCave` stays the unit "small closed cave drains" |
| `fourColumnCave` (:246-254; a 64-voxel tube) | permanent x < 16, finite beyond | permanent from end to end (footprint); repurposed: every touch order gives identical classes, the break at (63, 54, 8) gives a 12-block flow |
| `lakeBySea` (:261) | lake finite on sea-joined cave water | explicit classes still run; reworded "finite (player) water on permanent water" (generated water can no longer produce it: one body) |
| `bucketPlain` (:209-212) | place only | place, settle, take: nothing left; undo exact |
| **gather fixtures (new)** | — | n0 = 8 (no gather), n0 < 8 on a plane, a gather stopped by permanent water, radius 2, 8 voxels, a non-Published neighbour |
| **shore fixture (new)** | — | finite water beside permanent water at the same level spreads (b1) and comes to rest |

### 10.3 Unit tests

- R-A′: counts 1,000 / 1,001; footprints 30 / 31 wide; one column; two columns at the faces 16a+1 and 16a+30; a thin tube; every touch order; a cave joined to the sea through a lake; a lake on a flooded cave as one body; rule 2's seeds from a big lake.
- The stall fix (the updated `fluidStep` test and a shore case), the gather-take (§9.3's bounds, the order, the reply, history recording, exact undo, the moved-water notice).
- The map: hub-edge leaves, data-edge scan, thresholds hunks scoped per id, global triggers, the selector over fixed diffs; `changes.mjs --self-test` with selection cases and an empty selection.
- New unit files go to the shard with the least summed time (lever C), never by default to `heavy-a`.

## 11. Failure modes and review focus

- **A body classed differently by two columns:** ruled out by R-A′ (D11); a unit case touches every order, DT1 checks the regions, and `farSeaCaveShare` is gated 0.
- **Spills that do not re-derive exactly** (F3 `spillRederive`): a big lake touched at rest changes its spills. Visible as a spill that moves when touched; recorded, and if non-zero the cause goes to the user before the exit.
- **A first touch too slow:** a lake column's search (§9.2). `sim.classify` measures it; the held tick bounds it; the early-stop lever waits on a measurement.
- **Thin tubes permanent:** by design (D1), accepted with proposal 1.
- **Gather-take undo inexact:** covered by the exact before/after per voxel and the existing `changed` check; a unit case moves water between take and undo.
- **The stall fix never resting:** ruled out by the unchanged share rule; F1's `restTicks` runs every fixture, the shore fixture included.
- **Old saves:** S1 (§9.5).
- **The map:** §8's table.
- **Review focus:** `permanence.ts`'s marking and path against `permanenceRef.ts` (two independent writings must agree); the selector's "doubt → full" paths; the leg barrier.

## 12. Review links and the user's check

### 12.1 Links (shots to `docs/superpowers/specs/assets/sp7d/`)

A scratch scan, as SP7c's Task 45, re-reads the poses (the choice of scenes is a **controller's call**, except `floodedCave`'s replacement, the user's proposal 2):
- **`smallCave` (new):** a closed body of about 200-1,000 voxels that fits R-A′'s footprint, a rim voxel between it and a dry net or drop, an eye on the dry side. A known candidate: "the other pond … 464 voxels … opens only into a cave pocket of 167 voxels" (`docs/superpowers/specs/assets/sp7c/water.examples.json:34`); whether it fits is **UNCONFIRMED**. It replaces `floodedCave` as "small water still drains" (proposal 2).
- **`floodedCave`** (def110k, :104): now stays full; the rim breaks into a ≤ 12-block flow.
- **`springFall`** (:74) with its lake (195,014 voxels, :253): the fall cut and restored, the lake staying full, extra blocks only diverting a ≤ 12-block stream.
- **`farSeaCave`** (:234): stays full (was: drains).
- **`bucketPlain`** (:174): flat ground (place, spread, take: nothing left) and the big lake beside it (121,334 voxels: the take refused, no dent). SP7c's link posts a plain set, not a take, so it is rewritten.
- **`lakeRim`** (:34, the 89-voxel pond): still drains (its joined voxels under the shared path are **UNCONFIRMED**; checked by the scan).
- `seaCave` (:204), `seaIntoCave` (:134): unchanged.
- `lakeBySea` (:253): its lake (195,014 voxels, `springFall`'s lake) now reads permanent (was finite; the water recon §2).

### 12.2 The user's check (Firefox, at the end)

- a big lake's rim broken (`springFall`'s lake or `floodedCave`): a short flow, plugged and pulled back, the lake full; the HUD shows no large "+n deferred";
- `springFall`'s fall cut and restored, with more blocks placed nearby;
- the small closed cave draining;
- the bucket: place, spread, take with nothing left; undo of the take; the bucket on a big lake (no dent);
- water poured at a big lake's shore spreading;
- an SP7c save with a drained lake, opened (S1: it does not heal; touched, flows ≤ 12 blocks);
- per priority 2, the user's Firefox bench recording only of the legs the stale-cell list names (`&legs=`).

## 13. Governance, locks and the first commit

- **Ids** (`src/core/ids.ts:13-22`): the union gains `'SP7f'` after `'SP7e'`; `SUB_PROJECTS` 29 → 30; the header gains "SP7d was split on 2026-12-15 into SP7d (simpler water, lighter measurement) and SP7f (the generated water fronts)". `CURRENT_SP` 'SP7d' (= `currentSpOf(STARTED_SPS)`).
- **`test/harness/sp.ts`:** `SP_DEPS` SP7f `['SP7d']`; SP7e `['SP7d', 'SP5c']` (was `['SP7c', 'SP5c']`; controller's call, D3); `STARTED_SPS` appends 'SP7d' (:42). The pins that follow:
  - `test/arch/sp.test.ts`: :18-22 (the `STARTED_SPS` literal; `CURRENT_SP` 'SP7c' → 'SP7d'); :34 ("all 29 sub-projects" → 30); :37 (the `SP_ORDER` literal gains 'SP7f'); :42-43 (`SP7e + 1 === SP8a` breaks with SP7f after SP7e); :53-55 (`SP_DEPS.SP7e` `['SP7c', 'SP5c']` → `['SP7d', 'SP5c']`; SP7f's deps added); :96-110 (SP7e now needs SP7d; :105-109's `validateStarted` cases).
  - `test/unit/profiles.test.ts:32` (`expect(CURRENT_SP).toBe('SP7c')`).
  - `test/arch/masterSpec.test.ts`: :2598 and :4143 (both pin `waterWall` `activeFrom: 'SP7d'`, changed with approval I); :3718 (the SP union slice …'SP7d', 'SP7e', 'SP8a'); the `spEntry('SP7e', 'SP8a')` calls (e.g. :1469, :3567, :4273, :4540, :4715, :5234, :5389, :5630, :5767), whose end marker becomes SP7f's entry.
- **Thresholds:** `C7.waterWall` `activeFrom` 'SP7d' → 'SP7f' (approval I); `farSeaCaveShare` max 0 (TIGHTEN); F3 `spillRederive` recorded. Each by `npm run test:accept-thresholds` with a Threshold-log line; the lock changes only with a spec change in the same push (`test/harness/governance.ts:54-55`).
- **Goldens and the generator:** `GENERATOR_VERSION` 10; `test/goldens.json` 68 keys unchanged; `test/stateIds.lock.json` unchanged.
- **The R78 minors** in the first docs touch: S7c §13.3's two unaddressed bucket items in check 7 (covered by Task 50's Chrome Step 2, S7c:1672); the job tables of push runs 49115561049 (6:14) and 49132163089 (6:02) in S7c's Exit evidence; the "(Recomendado)" suffix restored to the quoted choices.
- **Status lines:** `CLAUDE.md`, `README.md`.

## 14. Master §10 amendments (made by the tasks §15 names: items 1-5 and 8 with the plan's first commit (Task 1), items 6, 7 and 9 in Task 25, item 10 at the exit; pinned in 'master spec amendments (SP7d §14)' in `test/arch/masterSpec.test.ts`, with a completeness test reading this section)

1. **The split paragraph**, after SP7c's: "SP7d was split on 2026-12-15 into SP7d and SP7f (the user: "Dos SP: primero simplificar el agua y las mediciones"): SP7d (simpler water, lighter measurement) and SP7f (the generated water fronts)."
2. **SP7d's entry rewritten** (M:2028-2032): `**SP7d — Simpler water, lighter measurement** (M+; SP7c). Spec: \`2026-12-15-sp7d-water-simple-measure-design.md\`.` Contents: the derived impact map, tiers and sentinels, the Chrome bench per leg, fingerprints, CI on the selector with its levers; big generated water endless (R-A′, > 1,000 voxels), the bucket's gather-take, the shore spread. Deliverable: "a task measures only what it changes; big lakes stay full, small water still drains, and the bucket leaves nothing behind". Its "Received from SP7c" keeps the Task 51 observations (S7c:846) and the user's remark; the fronts' items leave (item 3). Exit: as this spec §16.
3. **SP7f's entry, new**, after SP7e's: `**SP7f — The generated water fronts** (size set by the SP7f spec; SP7d)`. Contents: wallFront5 and SP7a Task 47's fronts; `C7.waterWall`'s final definition and bound (its row `activeFrom` 'SP7f', approval I); the coast's fill; the reset of the horizontal distance after a fall; a `GENERATOR_VERSION` bump. **Moved verbatim from SP7d's entry**, each marked "(moved from SP7d by the SP7d split)": the "Received from SP7a" line; the "Received from SP7b" line; from "Received from SP7c", the sentences on the woken spring fronts keeping the settle's reach, finite spills having no runtime cap and the bump dropping saved ticks by genKey; and, **copied** (it is also kept in SP7d's entry, item 2), the user's remark ("no persigo el máximo realismo"). It gains: "SP7d's permanent generated bodies follow the same permanent flows, so the reset after a fall applies to their spills too".
4. **SP7e's entry:** header deps `(…; SP7d, SP5c)`; it gains "SP7d's classes (R-A′) give lava pools their class by the same rule if SP7e keeps one classifier".
5. **§2.5:** `'SP7f'` after `'SP7e'`.
6. **§4.11 as built:** the classification sentence becomes "generated lake or cave water is permanent when its body is joined to open water, holds more than 1,000 voxels, or does not fit the 3 × 3 window of every column it occupies (R-A′); the search walks lake and cave proto water alike"; the bucket's take "gathers up to 8 eighths of connected finite water"; the share's room mask "applies only when a room side is a candidate".
7. **§6.4 rows:** F2's scenario (approval II); A2 gains `farSeaCaveShare` gated 0; F3 gains `spillRederive` (recorded); C7 `waterWall` "(→ SP7f)".
8. **Critical path, parallelism, visible value** (M:2129-2135): parallelism "then SP7d and SP7e after SP7c in either order" → "then SP7d after SP7c, then SP7e and SP7f after SP7d in either order"; "SP7d and SP8b both bump `GENERATOR_VERSION`" → "SP7f and SP8b"; in the parallelism line (M:2133), SP8a's "(alongside SP4b-SP7e)" → "SP4b-SP7f"; SP8a's header (M:2045) "can run in parallel with SP5a-SP7d" → "SP5a-SP7f"; visible value "… the water fronts in SP7d, …" → "… big lakes that stay full and a bucket that leaves nothing behind in SP7d, … the water fronts in SP7f".
9. **§1's module layout:** `sim/simLimits.ts`, `sim/editLimits.ts`; the test entry gains `harness/impactMap.ts`, `harness/browserMap.ts`, `harness/sentinels.ts`, `tools/select.ts`.
10. **The later SPs' "Received from SP7d" lines** (at the exit): SP7e, SP7f, SP11, from §17.

## 15. Estimated task outline (measurement first)

| # | task | lane |
|---|---|---|
| 1 | First commit: SP7d started, 'SP7f' id and deps, `C7.waterWall` → 'SP7f' (approval I), §14's items 1-5 and 8 with their MST pins, the R78 minors, status lines | main |
| 2 | Hub edges cut (three leaves) + the leaf arch rule | measurement |
| 3 | `impactMap.ts`: derived rows, closures, global triggers, threshold hunks per id; units | measurement |
| 4 | Data-edge table + the arch completeness test (D16-D18) | measurement |
| 5 | `browserMap.ts` + its arch test (D19) | measurement |
| 6 | `select.ts` + `sentinels.ts` + the G trigger with caves at 2 workers; units | measurement |
| 7 | Node bench `BENCH_ONLY` + fingerprints in the bench JSON (D21) | measurement |
| 8 | Chrome `--legs` / `&legs=`: units, groups, the quiet-sim barrier (no GPU run yet) | measurement |
| 9 | CI: the selector in `changes.mjs`, filtered matrices, empty-matrix guards, `ci-ok`, the full-pass triggers; self-test | measurement |
| 10 | CI levers E and J; lever C with the least-loaded rule | measurement |
| 11 | CI trials B and D (measured cold pairs; adopt or drop) | measurement |
| 12 | Checkpoint MP1: a selected cold pair and a full cold pair recorded; the SDD process switches to the tiers (§5.3) | controller |
| 13 | R-A′ in `permanence.ts` + `simLimits.ts`; units (§10.3) | water |
| 14 | The shared path (lake water) + rule 2's seeds; units | water |
| 15 | `permanenceRef.ts` in lockstep; A2 re-read; `farSeaCaveShare` gated 0 | water |
| 16 | Fixtures: `lakeRimWide` as player water, `fourColumnCave`, `lakeBySea`, `bigLakeRim`; F1 re-read | water |
| 17 | The stall fix b1 + shore fixture + the updated unit test | water |
| 18 | Gather-take, sim side: `edits.ts`, the reply, protocol; units | water |
| 19 | Gather-take, page side: history recording, undo, `bucketPlain`'s take step, `volumeDrift` | water |
| 20 | F3 `spillRederive` (recorded) | water |
| 21 | F2 and L15 re-posed (approval II): the scan of both candidates, quick and full runs, `FILE_COST` re-read; L15's bench code and pins (`BENCH_FLOOD_POSE`, `bench.test.ts`) changed here by an agent, so Task 26 only measures | water |
| 22 | DT1's tick-0 cave re-scanned | water |
| 23 | Saves: S1 (docs + an in-process case) | water |
| 24 | Review-link scan (`smallCave`, `bucketPlain`, narratives) + smoke shots | water |
| 25 | Master §14 items 6, 7, 9; spec as built | main |
| 26 | Laptop session, user-gated (EC check; GPU conditions): `sim.tick`, `sim.classify` re-recorded; L15 re-posed; leg calibration; the whole-script cell | user + agent |
| 27 | Milestone: full H, G, metrics-full, smoke; whole-branch review; CI exit cold pair; exit commit | controller |
| 28 | Merge (go-ahead), production check, the user's Firefox check, "docs: SP7d complete" | user + controller |

**28 tasks**. Realistic ceiling 31 (past SPs overran by 5-7 on larger sizes). Order: tasks 2-10 run first; the water tasks (13-24) start once the selector and the SDD rule are in place (after Task 10's commit). **Controller's call:** Tasks 11-12, which mostly wait on CI runs, run as a second lane beside the first water tasks; heavy local commands stay one at a time under the shared lock.

## 16. Exit criteria

| criterion | checked by |
|---|---|
| CI full pass ≤ 6:00 on two cold runs before the exit commit, 20 jobs, no sample reduction; a selected push's wall recorded; each run's job table in Exit evidence | GitHub Actions |
| The map complete (arch), the selector's self-tests green, no map bug open at the milestone pass | `npm test`; Exit evidence |
| A2's four parts 0; `farSeaCaveShare` 0; F1, F2 (re-posed), F3, DT1 at 0 or within their bounds; `spillRederive` recorded | metrics full and quick |
| P1 `sim.tick` within `SIM_TICK_P95_MAX_MS` = 4 ms on the re-posed flood, gated through its p99 as the upper bound of p95 (`test/bench/gates.ts:72`, :420, :462); `sim.classify` recorded | `npm run bench` |
| L15's G1 parts within their bounds on the Iris Xe in Chrome; the leg calibration logged | committed JSON |
| `GENERATOR_VERSION` 10, 68 goldens unchanged (Bun, `?selftest=1` in Chrome and Firefox) | G at the milestone; browsers |
| Saves: S1's case | in-process cases |
| The smoke green; the user's check (§12.2) | the smoke; the user |

## 17. CI impact

**Today:** 20 test jobs; recent `main` pushes 5:38-6:14 (6 of the last 11 over 6:00, the CI recon §1); the docs path 5:34.

| addition | where | effect (estimate) |
|---|---|---|
| the selector in `changes` | the existing `changes` job | +2-5 s |
| filtered matrices | unit, metrics-fast, metrics-quick | selected pushes about 3:30-5:30 by what they touch |
| levers C, E, J | unit shards, `changes.mjs`, every job's setup | heavy-a −35 s fast / −60 s slow; docs path for asset-only and arch-pin pushes; 0 s |
| trials B, D | `check`, unit shards | only if a cold pair shows a gain without flakes |
| R-A′ fixtures, `bigLakeRim`, gather and shore fixtures, `spillRederive` | fast and quick `rest`, unit | +10-40 s; kept small |
| F2 re-posed | quick `rest` | ± (the quick flood's run to rest must fit a quick job, ≤ about 5:20, as R29) |
| `farSeaCaveShare` gated | quick caves | 0 (already computed) |
| arch tests for the maps | `check` | a few seconds |

**The statement:** SP7d adds a few small fixtures, one recorded part and the map's arch tests (about +1 min of total CI work, **estimate**), and removes most per-push work by selection. The full pass must stay ≤ 6:00 with 20 jobs; if it does not, the controller stops for the user.

## 18. Notes handed to later SPs

- **SP7f:** every item §14 item 3 moves; SP7d's permanent bodies' spills follow the same permanent flows (the reset after a fall applies to them); the GV bump drops saved ticks by genKey and invalidates every committed cell (an environment-class change for the fingerprints, D21); a milestone pass at its start.
- **SP7e:** lava pools by R-A′ if one classifier is kept; the scheduling lever for L12's backlog (S7c §17) is unchanged; the measurement tiers apply.
- **SP11:** per-leg Firefox recordings for per-browser budgets; Firefox's sim cost re-read on the re-posed L15.
- **The backlog:** the lakeRim resting tilt (S7c §17); heap fairness kept in reserve; the cause of SP7c's 24.7 ms tick p95 at `springFall` (the synthesis §4) re-checked at the user's check, and to the backlog if it persists; smoke step selection (Non-goals); the early-stop search lever if `sim.classify` needs it.

## Exit evidence

(Filled during and at the exit: the map's selection on SP7d's own commits; the CI cold pairs at MP1 and at the exit with their job tables; the leg calibration; F1-F3, A2, DT1, P1 and L15 readings; the review links' shots; the user's saves decision; the user's check.)

### Measurement (Tasks 2-12)

**Task 2: the hub edges cut; the constant-only edges left (D18, §4.2).**

- **Cut.** `src/workers/protocol.ts`, `src/persist/saves.ts`, `src/ui/world/blockHistory.ts` and `src/ui/world/pasteBatch.ts` value-import `MAX_STEP_EDITS` and `MAX_COPY_SIDE` from the leaf `src/sim/editLimits.ts` (no imports; `sim/edits.ts` re-exports both); `test/harness/nodeWorker.ts` imports `LIMBO_RETRY_MS` from the leaf `src/workers/workerLimits.ts` (no imports; `workers/taskHandler.ts` re-exports it); `test/harness/png.ts` imports the Voxels palette from the leaf `src/ui/crossSection/voxelPalette.ts` (value-importing only `core/constants.ts`, `textures/flatColors.ts` and `world/blocks/`; `ui/crossSection/voxels.ts` re-exports it). `test/arch/impactMap.test.ts` keeps the leaves leaves and the six edges cut.
- **Left (none cut here).** After the cut, `scanTree` holds **252** value imports across layers (`layerOf`) whose value names are all ALL_CAPS (`/^[A-Z][A-Z0-9_]*$/`): `import { … } from` and `export { … } from` statements, inline `type` specifiers set aside; default, namespace, side-effect and dynamic imports name no constant and are not counted. They are 250 distinct file pairs (`mesh/column.ts` → `core/constants.ts` and `workers/protocol.ts` → `core/constants.ts` are two statements each) over 37 layer pairs: 109 into `core/`, 143 elsewhere. Seven touch the new leaves (4 into `sim/editLimits.ts`, 3 from `ui/crossSection/voxelPalette.ts`). The sim is reached this way only through `sim/editLimits.ts` and `sim/diffStore.ts`' `NO_ENTRY` (`persist/saves.ts`, `ui/world/blockHistory.ts`; `diffStore.ts` value-imports only `core/coords.ts`). By layer pair (from → to, `src/` dropped; the names):
- **engine → core** (3): `engine/coordinator.ts` → `core/constants.ts` (SIM_REMESH_MS); `engine/invalidation.ts` → `core/stage/registry.ts` (STAGES); `engine/session.ts` → `core/params/schema.ts` (SCHEMA).
- **engine → world** (3): `engine/capabilities.ts` → `world/store/pool.ts` (DEFAULT_MAX_BLOCK_BYTES, DEFAULT_MAX_BYTE_BYTES); `engine/simClient.ts` → `world/store/reclaim.ts` (SIM_THREAD); `engine/workerPool.ts` → `world/store/epochs.ts` (EPOCH_CELL, EPOCH_CELL_COUNT).
- **gen → core** (32): `gen/biomes/caveRegistry.ts` → `core/constants.ts` (CAVE_BIOME); `gen/biomes/picker.ts` → `core/constants.ts` (SEA_LEVEL); `gen/biomes/registry.ts` → `core/params/biomeDefaults.ts` (BOX_BIOMES); `gen/caves/carve.ts` → `core/constants.ts` (CARVER_WINDOW_R, CAVE_KIND, HEIGHT, ISLAND_RUN_MIN_BOTTOM, MIN_Y); `gen/caves/carverCache.ts` → `core/constants.ts` (CARVER_CACHE_PATHS); `gen/caves/carvers.ts` → `core/constants.ts` (HEIGHT); `gen/column/columnPoint.ts` → `core/constants.ts` (SEA_LEVEL); `gen/column/rivers.ts` → `core/constants.ts` (SEA_LEVEL); `gen/column/spawn.ts` → `core/params/defaultTrees.ts` (DEFAULT_DENSITY_TREE); `gen/context.ts` → `core/params/biomeDefaults.ts` (BOX_BIOMES); `gen/context.ts` → `core/params/kit.ts` (BOX_AXES); `gen/context.ts` → `core/params/schema.ts` (SCHEMA); `gen/density/context.ts` → `core/params/schema.ts` (SCHEMA); `gen/density/expr.ts` → `core/constants.ts` (NOISE_SCALE_MAX, NOISE_SCALE_MIN); `gen/density/expr.ts` → `core/params/json.ts` (TREE_KEY_RE); `gen/density/source.ts` → `core/constants.ts` (COL_FIELD_BOUNDS, DENSITY_COLUMN_COST_MAX); `gen/density/source.ts` → `core/params/schema.ts` (NOISE_FIELD_RANGES, SCHEMA); `gen/fluids/aquifer.ts` → `core/constants.ts` (AQUIFER_BARRIER, AQUIFER_CELL_XZ, AQUIFER_CELL_Y, AQUIFER_EMPTY, AQUIFER_EMPTY_LEVEL, AQUIFER_JITTER_XZ, AQUIFER_JITTER_Y, AQUIFER_LAVA_BLOCK_XZ, AQUIFER_LAVA_BLOCK_Y, AQUIFER_OFFSET_XZ, AQUIFER_OFFSET_Y, CAVE_BIOME, MIN_Y, SEA_LEVEL); `gen/fluids/reveal.ts` → `core/constants.ts` (HEIGHT, MIN_Y, REVEAL_ENTRIES_MAX, REVEAL_HEADER_WORDS); `gen/fluids/springs.ts` → `core/constants.ts` (CAVE_BIOME, ISLAND_RUN_MIN_BOTTOM, ISLAND_SPRING_MIN_FALL, MIN_Y); `gen/inspect/cost.ts` → `core/params/schema.ts` (NOISE_FIELD_RANGES, SCHEMA); `gen/inspect/fieldSlice.ts` → `core/constants.ts` (AQUIFER_EMPTY, CAVE_SLICE_SOLID, COLUMN_SAMPLE_COST, CORNER_SAMPLE_COST, CORNER_STEEP_COST, HEIGHT, MIN_Y, SLICE_EXTENTS, SLICE_NS, SLICE_RULE_NA); `gen/map/layers.ts` → `core/constants.ts` (CAVE_BIOME_COLORS); `gen/map/tile.ts` → `core/constants.ts` (MAP_LEVELS, MAP_TILE_PX); `gen/pipeline/decorateStage.ts` → `core/constants.ts` (MIN_Y, REVEAL_ENTRIES_MAX, REVEAL_HEADER_WORDS); `gen/pipeline/finalHeightmaps.ts` → `core/constants.ts` (MIN_Y); `gen/pipeline/terrainStage.ts` → `core/constants.ts` (MIN_Y); `gen/surface/conditions.ts` → `core/constants.ts` (CAVE_BIOME_NAMES); `gen/surface/context.ts` → `core/params/schema.ts` (SCHEMA); `gen/surface/rules.ts` → `core/constants.ts` (CAVE_BIOME_NAMES); `gen/surface/source.ts` → `core/constants.ts` (RULES_COLUMN_COST_MAX); `gen/surface/source.ts` → `core/params/schema.ts` (NOISE_FIELD_RANGES, SCHEMA).
- **gen → world** (17): `gen/caves/carve.ts` → `world/blocks/index.ts` (CARVABLE, STONE); `gen/fluids/aquifer.ts` → `world/blocks/fluid.ts` (FLUID_LAVA, FLUID_WATER, LAVA_SOURCE, WATER_SOURCE); `gen/fluids/reveal.ts` → `world/blocks/index.ts` (AIR, FLUID_MODE); `gen/fluids/settle.ts` → `world/blocks/index.ts` (FLUID_MODE); `gen/fluids/springs.ts` → `world/blocks/index.ts` (AIR, CARVABLE, DEEPSLATE, GRAVEL, RED_SAND, REGISTRY, SAND, STONE); `gen/pipeline/decorateStage.ts` → `world/blocks/fluid.ts` (NO_FLUID); `gen/pipeline/decorateStage.ts` → `world/blocks/index.ts` (EMIT, FLUID_MODE); `gen/pipeline/finalHeightmaps.ts` → `world/blocks/index.ts` (AIR, COLLIDE); `gen/pipeline/finalHeightmaps.ts` → `world/blocks/kinds.ts` (COLLIDE_NONE); `gen/pipeline/terrainStage.ts` → `world/blocks/fluid.ts` (LAVA_SOURCE, WATER_SOURCE); `gen/pipeline/terrainStage.ts` → `world/blocks/index.ts` (AIR, BEDROCK); `gen/surface/bands.ts` → `world/blocks/index.ts` (BROWN_TERRACOTTA, LIGHT_GRAY_TERRACOTTA, ORANGE_TERRACOTTA, RED_TERRACOTTA, REGISTRY, TERRACOTTA, WHITE_TERRACOTTA, YELLOW_TERRACOTTA); `gen/surface/compile.ts` → `world/blocks/index.ts` (REGISTRY, STONE); `gen/surface/probe.ts` → `world/blocks/index.ts` (AIR, BEDROCK); `gen/surface/reference.ts` → `world/blocks/index.ts` (REGISTRY, STONE); `gen/surface/rules.ts` → `world/blocks/index.ts` (COLLIDE, REGISTRY); `gen/surface/rules.ts` → `world/blocks/kinds.ts` (COLLIDE_NONE).
- **light → world** (4): `light/initial.ts` → `world/blocks/index.ts` (AIR); `light/initial.ts` → `world/blocks/kinds.ts` (FACE_DOWN, FACE_EAST, FACE_NORTH, FACE_SOUTH, FACE_UP, FACE_WEST); `light/relight.ts` → `world/blocks/index.ts` (AIR); `light/relight.ts` → `world/blocks/kinds.ts` (FACE_DOWN, FACE_EAST, FACE_NORTH, FACE_SOUTH, FACE_UP, FACE_WEST).
- **mesh → core** (4): `mesh/column.ts` → `core/constants.ts` (MIN_Y, REVEAL_ALWAYS, REVEAL_HEADER_WORDS); `mesh/column.ts` → `core/constants.ts` (REVEAL_ALWAYS, REVEAL_NEVER); `mesh/fluid.ts` → `core/constants.ts` (CORNER_DRY, CORNER_FULL, CORNER_SOLID, REVEAL_ALWAYS, REVEAL_NEVER); `mesh/xray.ts` → `core/constants.ts` (CAVE_FILM_KIND).
- **mesh → world** (11): `mesh/boxes.ts` → `world/blocks/index.ts` (SHAPE); `mesh/boxes.ts` → `world/blocks/kinds.ts` (SHAPE_BOX, SHAPE_CUBE); `mesh/column.ts` → `world/blocks/index.ts` (AIR, BEDROCK, FULL_FACES, PASS); `mesh/column.ts` → `world/blocks/kinds.ts` (ALL_FACES, PASS_OPAQUE); `mesh/connectivity.ts` → `world/blocks/kinds.ts` (ALL_FACES, PASS_OPAQUE); `mesh/fluid.ts` → `world/blocks/kinds.ts` (ALL_FACES, PASS_OPAQUE); `mesh/fluid.ts` → `world/store/padded.ts` (PAD); `mesh/greedy.ts` → `world/blocks/index.ts` (FULL_FACES, GLASS, ICE, PASS, REGISTRY, SHAPE, TINT); `mesh/greedy.ts` → `world/blocks/kinds.ts` (ALL_FACES, PASS_CUTOUT, PASS_OPAQUE, SHAPE_BOX); `mesh/xray.ts` → `world/blocks/index.ts` (AIR, FULL_FACES, PASS); `mesh/xray.ts` → `world/blocks/kinds.ts` (ALL_FACES, FACE_UP, PASS_OPAQUE).
- **metrics → core** (5): `metrics/liveness.ts` → `core/constants.ts` (CAVE_BIOME, SEA_LEVEL, SPAGHETTI_BANDS); `metrics/liveness.ts` → `core/params/schema.ts` (SCHEMA); `metrics/sp2aGoldens.ts` → `core/constants.ts` (MAP_LEVELS); `metrics/splineStats.ts` → `core/constants.ts` (SEA_LEVEL); `metrics/splineStats.ts` → `core/spline/types.ts` (SPLINE_SLOT, SPLINE_MAX_POINTS).
- **metrics → world** (3): `metrics/sp3aGoldens.ts` → `world/blocks/index.ts` (REGISTRY); `metrics/sp3cGoldens.ts` → `world/blocks/index.ts` (REGISTRY); `metrics/sp6bGoldens.ts` → `world/blocks/index.ts` (REGISTRY).
- **persist → core** (1): `persist/saves.ts` → `core/params/schema.ts` (SCHEMA).
- **persist → sim** (2): `persist/saves.ts` → `sim/diffStore.ts` (NO_ENTRY); `persist/saves.ts` → `sim/editLimits.ts` (MAX_STEP_EDITS).
- **persist → world** (3): `persist/clipboard.ts` → `world/blocks/index.ts` (REGISTRY); `persist/clipboard.ts` → `world/blocks/registry.ts` (MAX_STATES); `persist/saves.ts` → `world/blocks/index.ts` (REGISTRY).
- **player → core** (3): `player/interaction.ts` → `core/constants.ts` (HEIGHT, MIN_Y); `player/raycast.ts` → `core/constants.ts` (MIN_Y); `player/walk.ts` → `core/constants.ts` (FLUID_WADE_DEPTH).
- **player → world** (10): `player/hotbar.ts` → `world/blocks/index.ts` (REGISTRY); `player/interaction.ts` → `world/blocks/index.ts` (AIR, COLLIDE, FLUID_MODE, REGISTRY, STATE_TYPE); `player/interaction.ts` → `world/blocks/kinds.ts` (COLLIDE_NONE, FACE_DOWN, FACE_EAST, FACE_NAMES, FACE_NORTH, FACE_SOUTH, FACE_UP, FACE_WEST, FLUID_MODE_BLOCK, FLUID_MODE_HOLD, KIND_VALUES); `player/physics.ts` → `world/blocks/index.ts` (COLLIDE); `player/physics.ts` → `world/blocks/kinds.ts` (COLLIDE_NONE); `player/raycast.ts` → `world/blocks/index.ts` (AIR, SHAPE); `player/raycast.ts` → `world/blocks/kinds.ts` (FACE_DOWN, FACE_EAST, FACE_NORTH, FACE_SOUTH, FACE_UP, FACE_WEST, SHAPE_BOX); `player/walk.ts` → `world/blocks/fluid.ts` (FLUID_LAVA, FLUID_WATER); `player/walk.ts` → `world/blocks/index.ts` (STATE_TYPE); `player/walk.ts` → `world/blocks/tags.ts` (CLIMBABLE, SLIPPERY).
- **render → core** (7): `render/materials/glsl/xray.glsl.ts` → `core/constants.ts` (CAVE_FILM_KIND); `render/materials/uniforms.ts` → `core/constants.ts` (HEIGHT, MIN_Y); `render/renderer.ts` → `core/constants.ts` (HEIGHT, MIN_Y); `render/renderer.ts` → `core/params/graphicsPresets.ts` (MEDIUM); `render/reveal.ts` → `core/constants.ts` (REVEAL_ALWAYS, REVEAL_NEVER, REVEAL_TICKS_LAVA, REVEAL_TICKS_WATER, SIM_TPS); `render/spike/spikeBench.ts` → `core/params/graphicsPresets.ts` (MEDIUM); `render/xrayPalette.ts` → `core/constants.ts` (CAVE_BIOME, CAVE_BIOME_COLORS, CAVE_FILM_KIND, CAVE_KIND).
- **render → daynight** (2): `render/renderer.ts` → `daynight/dayNight.ts` (OPENING_T); `render/spike/spikeBench.ts` → `daynight/dayNight.ts` (OPENING_T).
- **render → mesh** (8): `render/materials/glsl/packing.glsl.ts` → `mesh/packing.ts` (PACK_LAYOUT); `render/materials/glsl/terrain.glsl.ts` → `mesh/greedy.ts` (LAVA_LAYER); `render/regionBatch.ts` → `mesh/column.ts` (MESH_PASS_CUTOUT, MESH_PASS_OPAQUE, MESH_PASS_TRANSLUCENT, MESH_PASS_XRAY, ROW_INTS); `render/regionGrid.ts` → `mesh/column.ts` (MESH_PASS_CUTOUT, MESH_PASS_OPAQUE, MESH_PASS_TRANSLUCENT, MESH_PASS_XRAY, ROW_INTS); `render/regionMesh.ts` → `mesh/column.ts` (MESH_PASS_CUTOUT, MESH_PASS_OPAQUE, MESH_PASS_TRANSLUCENT, MESH_PASS_XRAY, ROW_INTS); `render/reveal.ts` → `mesh/column.ts` (MESH_PASS_OPAQUE, ROW_INTS); `render/spike/stressScene.ts` → `mesh/column.ts` (MESH_PASS_OPAQUE, MESH_PASS_TRANSLUCENT, NO_REVEAL, ROW_INTS); `render/textureArray.ts` → `mesh/greedy.ts` (LAVA_LAYER, LOG_END_LAYER).
- **render → textures** (1): `render/textureArray.ts` → `textures/flatColors.ts` (FLAT_COLORS, LAVA_COLOR).
- **render → world** (9): `render/ghost.ts` → `world/blocks/index.ts` (AIR, STONE); `render/materials/glsl/terrain.glsl.ts` → `world/blocks/kinds.ts` (FACE_DOWN, FACE_EAST, FACE_NORTH, FACE_SOUTH, FACE_UP, FACE_WEST); `render/materials/glsl/water.glsl.ts` → `world/blocks/kinds.ts` (FACE_UP); `render/materials/glsl/xray.glsl.ts` → `world/blocks/kinds.ts` (FACE_DOWN, FACE_UP); `render/selection.ts` → `world/blocks/index.ts` (SHAPE); `render/selection.ts` → `world/blocks/kinds.ts` (SHAPE_BOX); `render/spike/stressScene.ts` → `world/blocks/index.ts` (REGISTRY); `render/spike/stressScene.ts` → `world/blocks/kinds.ts` (FACE_DOWN, FACE_EAST, FACE_NORTH, FACE_SOUTH, FACE_UP, FACE_WEST); `render/textureArray.ts` → `world/blocks/index.ts` (REGISTRY).
- **sim → core** (4): `sim/drainMap.ts` → `core/constants.ts` (HEIGHT, MIN_Y); `sim/fluidSim.ts` → `core/constants.ts` (HEIGHT, MIN_Y, REVEAL_TICKS_WATER, SIM_CATCHUP_TICKS, SIM_MAX_UPDATES, SIM_SEARCH_VISITS, SIM_TPS); `sim/permanence.ts` → `core/constants.ts` (HEIGHT, MIN_Y, REVEAL_HEADER_WORDS); `sim/permanentFlow.ts` → `core/constants.ts` (HEIGHT, MIN_Y).
- **sim → world** (7): `sim/drainMap.ts` → `world/blocks/index.ts` (FLUID_MODE); `sim/edits.ts` → `world/blocks/index.ts` (AIR, FLUID_MODE); `sim/edits.ts` → `world/blocks/kinds.ts` (FLUID_MODE_BLOCK, FLUID_MODE_HOLD); `sim/fluidSim.ts` → `world/blocks/index.ts` (FLUID_MODE); `sim/permanence.ts` → `world/blocks/index.ts` (FLUID_MODE); `sim/simReader.ts` → `world/blocks/fluid.ts` (FLUID_FINITE, NO_FLUID); `sim/simReader.ts` → `world/blocks/index.ts` (FLUID_MODE).
- **ui → core** (40): `ui/biomeTable/model.ts` → `core/params/biomeDefaults.ts` (BOX_BIOMES); `ui/biomeTable/model.ts` → `core/params/schema.ts` (SCHEMA); `ui/biomeTable/table.ts` → `core/params/kit.ts` (BOX_AXES); `ui/crossSection/model.ts` → `core/constants.ts` (SEA_LEVEL); `ui/crossSection/section.ts` → `core/constants.ts` (SEA_LEVEL); `ui/crossSection/voxelPalette.ts` → `core/constants.ts` (SEA_LEVEL); `ui/crossSection/voxels.ts` → `core/coords.ts` (MAX_Y); `ui/inspector/form.ts` → `core/constants.ts` (CAVE_BIOME_NAMES); `ui/inspector/form.ts` → `core/params/defaultTrees.ts` (DEFAULT_DENSITY_TREE); `ui/inspector/form.ts` → `core/params/schema.ts` (SCHEMA); `ui/inspector/jsonText.ts` → `core/constants.ts` (TREE_LIMITS); `ui/inspector/sliceModel.ts` → `core/constants.ts` (CAVE_BIOME, CAVE_KIND, CAVE_SLICE_SOLID, DRAFT_BUDGET, HEIGHT, MIN_Y, REQUEST_BUDGET, SEA_LEVEL, SLICE_EXTENTS, SLICE_NS, SLICE_RULE_NA); `ui/inspector/sliceModel.ts` → `core/coords.ts` (MAX_Y, WINDOW_HALF); `ui/inspector/sliceView.ts` → `core/constants.ts` (SEA_LEVEL, SLICE_EXTENTS); `ui/lab/labState.ts` → `core/params/defaults.ts` (DEFAULTS); `ui/lab/labState.ts` → `core/params/schema.ts` (SCHEMA); `ui/lab/noiseLab.ts` → `core/params/schema.ts` (NOISE_FIELD_RANGES, SCHEMA); `ui/map/cavesTab.ts` → `core/constants.ts` (CAVE_BIOME, CAVE_KIND, HEIGHT, MIN_Y); `ui/map/hoverPanel.ts` → `core/constants.ts` (CAVE_BIOME_NAMES); `ui/map/mapState.ts` → `core/params/schema.ts` (SCHEMA); `ui/map/mapView.ts` → `core/constants.ts` (MAP_TILE_PX); `ui/map/tileSource.ts` → `core/stage/registry.ts` (STAGES); `ui/map/viewMath.ts` → `core/constants.ts` (MAP_TILE_PX); `ui/paramPanel/lints.ts` → `core/constants.ts` (ISLAND_RUN_MIN_BOTTOM); `ui/paramPanel/model.ts` → `core/params/schema.ts` (SCHEMA); `ui/presets/presetFile.ts` → `core/params/schema.ts` (SCHEMA); `ui/settings.ts` → `core/params/graphicsPresets.ts` (MEDIUM); `ui/splineEditor/model.ts` → `core/constants.ts` (SEA_LEVEL); `ui/splineEditor/model.ts` → `core/spline/types.ts` (SPLINE_COORDS, SPLINE_MAX_ABS_D, SPLINE_MAX_ABS_X, SPLINE_SLOT); `ui/world/bench.ts` → `core/constants.ts` (CAVE_KIND, MIN_Y); `ui/world/bench.ts` → `core/params/defaults.ts` (DEFAULTS); `ui/world/pasteBatch.ts` → `core/constants.ts` (MIN_Y); `ui/world/pasteBatch.ts` → `core/coords.ts` (MAX_Y, WINDOW_HALF); `ui/world/stateBounds.ts` → `core/coords.ts` (WINDOW_HALF); `ui/world/worldPage.ts` → `core/constants.ts` (CAVE_KIND, GENERATOR_VERSION, MIN_Y); `ui/world/worldPage.ts` → `core/params/graphicsPresets.ts` (MEDIUM); `ui/world/worldPage.ts` → `core/params/migrate.ts` (SCHEMA_VERSION); `ui/world/xrayStrip.ts` → `core/constants.ts` (HEIGHT, MIN_Y); `ui/worldsMenu.ts` → `core/constants.ts` (GENERATOR_VERSION); `ui/worldsMenu.ts` → `core/params/migrate.ts` (SCHEMA_VERSION).
- **ui → daynight** (2): `ui/world/stateBounds.ts` → `daynight/dayNight.ts` (TIME_SPEEDS); `ui/world/worldPage.ts` → `daynight/dayNight.ts` (OPENING_T, TIME_SPEEDS).
- **ui → engine** (4): `ui/settings.ts` → `engine/renderDistance.ts` (RD_MAX, RD_MIN, SIM_MIN); `ui/settingsPanel.ts` → `engine/renderDistance.ts` (RD_MAX, RD_MIN, SIM_MIN); `ui/world/bench.ts` → `engine/renderDistance.ts` (RD_MAX); `ui/world/query.ts` → `engine/renderDistance.ts` (RD_MAX, RD_MIN).
- **ui → gen** (8): `ui/biomeTable/shares.ts` → `gen/biomes/registry.ts` (SURFACE_BIOMES); `ui/inspector/form.ts` → `gen/biomes/registry.ts` (SURFACE_BIOMES); `ui/inspector/form.ts` → `gen/column/columnStage.ts` (SAMPLE_FIELDS); `ui/inspector/form.ts` → `gen/surface/rules.ts` (CONDITION_KINDS, FIELDS, RULE_KINDS); `ui/inspector/jsonText.ts` → `gen/density/source.ts` (SOURCE_CHILD_KEYS); `ui/inspector/jsonText.ts` → `gen/surface/rules.ts` (FIELDS); `ui/inspector/model.ts` → `gen/density/source.ts` (ALLOWED_REF_TARGETS, SOURCE_CHILD_KEYS); `ui/inspector/model.ts` → `gen/surface/rules.ts` (FIELDS).
- **ui → metrics** (4): `ui/biomeTable/shares.ts` → `metrics/biomeShares.ts` (BIOME_SHARES_POINTS); `ui/lab/fieldView.ts` → `metrics/noiseStats.ts` (WINDOW); `ui/lab/labState.ts` → `metrics/noiseStats.ts` (WINDOW); `ui/lab/noiseLab.ts` → `metrics/sp1Fixtures.ts` (ADVERSARIAL_DEFS, DENSITY3D_DEF).
- **ui → persist** (1): `ui/world/places.ts` → `persist/saves.ts` (MAX_NAME, MAX_PLACES).
- **ui → player** (3): `ui/world/bench.ts` → `player/walk.ts` (EYE); `ui/world/stateBounds.ts` → `player/fly.ts` (SPEED_MAX, SPEED_MIN); `ui/world/teleport.ts` → `player/walk.ts` (EYE).
- **ui → render** (5): `ui/crossSection/voxels.ts` → `render/xrayPalette.ts` (XRAY_COLORS); `ui/inspector/sliceModel.ts` → `render/xrayPalette.ts` (XRAY_BIOME_LABELS, XRAY_LABELS); `ui/map/cavesTab.ts` → `render/xrayPalette.ts` (XRAY_BIOME_COLORS, XRAY_BIOME_LABELS, XRAY_COLORS, XRAY_LABELS); `ui/world/worldPage.ts` → `render/ghost.ts` (REPLACED_MAX); `ui/world/xrayStrip.ts` → `render/xrayPalette.ts` (XRAY_BIOME_COLORS, XRAY_BIOME_LABELS, XRAY_COLORS, XRAY_FLUID_COLORS, XRAY_FLUID_LABELS, XRAY_LABELS).
- **ui → sim** (3): `ui/world/blockHistory.ts` → `sim/diffStore.ts` (NO_ENTRY); `ui/world/blockHistory.ts` → `sim/editLimits.ts` (MAX_STEP_EDITS); `ui/world/pasteBatch.ts` → `sim/editLimits.ts` (MAX_STEP_EDITS).
- **ui → textures** (2): `ui/crossSection/voxelPalette.ts` → `textures/flatColors.ts` (FLAT_COLORS, LAVA_COLOR); `ui/world/buildHud.ts` → `textures/flatColors.ts` (FLAT_COLORS).
- **ui → workers** (4): `ui/crossSection/section.ts` → `workers/protocol.ts` (SLICE_POINTS, SLICE_ROWS); `ui/crossSection/voxels.ts` → `workers/protocol.ts` (SLICE_POINTS, SLICE_ROWS, SLICE_SAMPLES); `ui/map/cavesTab.ts` → `workers/protocol.ts` (FIND_BIOME_RADIUS, FIND_BUDGET_MS, FIND_RADIUS); `ui/world/editPath.ts` → `workers/protocol.ts` (PACKED_MIN_EDITS).
- **ui → world** (17): `ui/crossSection/section.ts` → `world/blocks/fluid.ts` (WATER_SOURCE); `ui/crossSection/section.ts` → `world/blocks/index.ts` (AIR); `ui/crossSection/voxelPalette.ts` → `world/blocks/index.ts` (AIR, REGISTRY); `ui/crossSection/voxels.ts` → `world/blocks/index.ts` (AIR, REGISTRY); `ui/inspector/form.ts` → `world/blocks/index.ts` (COLLIDE, REGISTRY); `ui/inspector/form.ts` → `world/blocks/kinds.ts` (COLLIDE_NONE); `ui/inspector/sliceModel.ts` → `world/blocks/index.ts` (AIR, REGISTRY); `ui/palette.ts` → `world/blocks/index.ts` (REGISTRY); `ui/palette.ts` → `world/blocks/tags.ts` (CATEGORY, CATEGORY_ORDER, CATEGORY_VALUES, PLACEABLE); `ui/world/bench.ts` → `world/blocks/fluid.ts` (LAVA_SOURCE, WATER_SOURCE); `ui/world/bench.ts` → `world/blocks/index.ts` (AIR, BRICKS, COBBLESTONE, GLASS, ICE, OAK_PLANKS, REGISTRY, RED_WOOL, STONE, TORCH, WHITE_WOOL); `ui/world/clipboard.ts` → `world/blocks/index.ts` (REGISTRY); `ui/world/pasteBatch.ts` → `world/blocks/index.ts` (COLLIDE); `ui/world/pasteBatch.ts` → `world/blocks/kinds.ts` (COLLIDE_NONE); `ui/world/pasteBlocks.ts` → `world/blocks/index.ts` (GLASS, OAK_LOG, OAK_PLANKS, STONE, WALL_TORCH); `ui/world/selectTool.ts` → `world/blocks/kinds.ts` (FACE_DOWN, FACE_EAST, FACE_NORTH, FACE_SOUTH, FACE_UP, FACE_WEST); `ui/world/worldPage.ts` → `world/store/reclaim.ts` (SIM_THREAD).
- **workers → core** (8): `workers/fieldSliceJob.ts` → `core/constants.ts` (COLUMN_SAMPLE_COST, MIN_Y); `workers/fieldSliceJob.ts` → `core/coords.ts` (MAX_Y); `workers/protocol.ts` → `core/constants.ts` (MAP_LEVELS, MAP_TILE_PX, PART_BUDGET, SLICE_NS); `workers/protocol.ts` → `core/constants.ts` (COLUMN_SAMPLE_COST, CORNER_SAMPLE_COST, CORNER_STEEP_COST, DRAFT_BUDGET, PART_BUDGET, REQUEST_BUDGET, SLICE_RULE_NA); `workers/simHandler.ts` → `core/constants.ts` (REVEAL_TICKS_WATER, SIM_POST_MS); `workers/simHandler.ts` → `core/params/schema.ts` (SCHEMA); `workers/taskHandler.ts` → `core/params/graphicsPresets.ts` (MEDIUM); `workers/taskHandler.ts` → `core/params/schema.ts` (SCHEMA).
- **workers → sim** (1): `workers/protocol.ts` → `sim/editLimits.ts` (MAX_COPY_SIDE, MAX_STEP_EDITS).
- **workers → world** (9): `workers/protocol.ts` → `world/blocks/index.ts` (REGISTRY); `workers/protocol.ts` → `world/store/columnTable.ts` (COLUMN_TABLE_BYTES); `workers/protocol.ts` → `world/store/epochs.ts` (EPOCH_CELL, EPOCH_CELL_COUNT); `workers/protocol.ts` → `world/store/pool.ts` (BLOCK_SLOT_BYTES, BYTE_SLOT_BYTES, GROW_BYTES); `workers/protocol.ts` → `world/store/reclaim.ts` (RECLAIM_BYTES, RECLAIM_THREADS, SIM_THREAD); `workers/protocol.ts` → `world/store/store.ts` (STATE_TABLE_SIZE); `workers/simHandler.ts` → `world/store/reclaim.ts` (R_STORE_ID, SIM_THREAD); `workers/taskHandler.ts` → `world/store/reclaim.ts` (R_STORE_ID); `workers/worldJobs.ts` → `world/store/columnTable.ts` (SECTIONS, STATUS_PUBLISHED).
- **world → core** (2): `world/blocks/fluidRules.ts` → `core/constants.ts` (CORNER_DRY, CORNER_FULL, CORNER_SOLID, FLUID_CAP_LAVA, FLUID_CAP_WATER, FLUID_LAST_LEVEL_LAVA, FLUID_LAST_LEVEL_WATER, FLUID_SEARCH_LAVA, FLUID_SEARCH_WATER, FLUID_STEP_LAVA, FLUID_STEP_WATER); `world/store/store.ts` → `core/constants.ts` (REVEAL_ENTRIES_MAX, REVEAL_HEADER_WORDS).

**Task 4: the declared data and bundle edges; the map's completeness (D16-D18, §4.1-§4.2).**

- **The tables.** `DATA_EDGES` (`test/harness/impactMap.ts`): 72 readers, 165 entries, 110 distinct paths (23 entries are directory prefixes): 50 unit files, 8 harness modules, 6 arch tests (not rows; `masterSpec.test.ts` by its four prefixes), 5 metric files (g1 by the 34 exact asset files it opens under its six directories, not by the prefixes), 2 tools and the Node bench; the ten golden rows hold `test/goldens.json`; `test/harness/governance.ts` holds the threshold and state-id locks, so a lock-only change is placed. `BUNDLE_EDGES`: 16 files → 9 entries, the task handler keyed by the 7 files of the 8 `buildNodeTaskWorker(` calls with no `entry:`, `nodeWorker.ts` itself none. `scanDataReads` reads the relative (`new URL('<rel>', import.meta.url)`) and `${ROOT…}` forms everywhere, and a bare root-relative literal only as `join(ROOT…, '<path>')`'s or a filesystem call's argument: elsewhere such a literal names a file (a shard table, a map test's input, a cache scope) without reading it, and declaring it would place every path under a named prefix or select readers on docs edits. `mapProblems(ROOT)` is empty (`test/arch/impactMap.test.ts`).
- **The selection re-read on SP7c's history** (§4.1's estimate; the map at this commit over the 115 non-merge commits `393fbdd..37508096`, each commit's `--name-status -M` diff against its parent, `test/thresholds.ts` hunks scoped against that commit's text; a selected metric file counts whole, `-t` aside; shares of `FILE_COST`'s quick and unit totals, 3,018 s and 2,561 s): per commit, quick **mean 47.9 %, median 36.5 %**; unit **mean 40.9 %, median 15.2 %**. Full selections: **38** — 29 by an arch file no row holds (`test/arch/masterSpec.test.ts` 28, `test/arch/imports.test.ts` 1), 6 by `test/harness/fileCost.ts`, 3 by `src/core/constants.ts`; one commit selected nothing (docs only). The 77 commits not selected whole: quick mean 22.1 %, median 14.6 %; unit mean 11.7 %, median 4.7 %. With Task 10's lever E (`test/arch/**` but `scan.ts` and `impactMap.test.ts` placed, selecting nothing), the full selections fall to 9 (`fileCost.ts` 6, `constants.ts` 3) and the shares to quick **mean 29.0 %, median 28.5 %**, unit **mean 18.9 %, median 5.0 %**, against §4.1's estimate of 33-37 % quick and 21 % unit (the estimate's full selections came from `core/constants.ts`, `world/blocks/fluid.ts`, `vitest.config`, `package.json`, `fileCost.ts` and unscoped threshold edits; here `world/blocks/fluid.ts` selects by closure, and no SP7c threshold hunk fell outside an id).

**Task 6: the local selector, the sentinels and G's caves pass (D20, §5.2, §5.4).**

- **G's form: the `--exclude` form, confirmed.** `npx vitest list --project unit --project metrics-quick --filesOnly --exclude "**/caves.metric.ts" --exclude "**/cavesMetric.test.ts"` lists 376 files, neither caves file among them (without the two `--exclude`s both are listed). So G is one pass over the unit and metrics-quick projects at `--maxWorkers=4` without the caves files, then `test/metrics/caves.metric.ts` and `test/unit/cavesMetric.test.ts` each alone at `--maxWorkers=2`, then the merge (`G_COMMAND`, `test/tools/select.ts`). The obs cache removal (`rm -rf <root>/test/.cache/goldens-obs`) is printed as its own line before G, by absolute path (SDD rulings R11), and G is followed by `git diff --exit-code HEAD -- test/goldens.json`.
- **The canaries** (`SENTINEL_UNIT_FILES`, `test/harness/sentinels.ts`): `store.test.ts`, `columnStage.test.ts`, `meshFluid.test.ts` and `simHandler.test.ts` (the store, the generator, the mesher and the sim), `FILE_COST` 1.9 + 11.8 + 0.8 + 5.4 = **19.9 s**, under §5.2's 60 s. They join every selected shared run beside typecheck and arch. The bench sentinels: the Node row `column.point` and the Chrome unit `L0-L6`.

**Task 11: CI trials B and D (§7.1, D22); measured on `sp7d/lane-ci`, every run `workflow_dispatch` with `full=true`, the ref's `regions-*` caches deleted before each and every region cache step a miss (7 of 7).** Job times m:ss; the wall from the first job's start to `ci-ok`'s end. Lever J's line names each runner's CPU: every runner had 4 CPUs, and the slowest `unit (…)` shard of all five runs ran on an AMD EPYC 7763.

- **Baseline** (d2ed336). Run 49722278168: wall 6:41 (its metrics-quick jobs waited up to 3:08 for a runner while the water lane's push run 49721907188 held slots; its longest job 5:20); check 3:14; unit heavy-a 3:48, heavy-b 4:02, liveness 2:56, rest 5:20; metrics-fast caves-clipboard-dt1 3:48, rest 4:18, surface 4:02, terrain-edit 3:07; metrics-quick caves 4:03, caves-biomes-persist 3:27, caves-presets-edit-clipboard 3:46, region-params 4:22, render 2:53, rest 3:05, surface-large-slice-0 1:51, surface-large-slice-1 2:14, terrain-large-waterfalls-slice-0 5:17, terrain-large-waterfalls-slice-1 3:26, terrain-surface-default 3:50; metrics-merge 0:12. Run 49724021752: wall 5:47; check 3:22; unit heavy-a 3:25, heavy-b 4:56, liveness 4:03, rest 4:17; metrics-fast caves-clipboard-dt1 4:23, rest 4:02, surface 3:03, terrain-edit 2:34; metrics-quick caves 4:59, caves-biomes-persist 3:55, caves-presets-edit-clipboard 4:44, region-params 3:21, render 5:01, rest 4:08, surface-large-slice-0 3:10, surface-large-slice-1 3:15, terrain-large-waterfalls-slice-0 3:44, terrain-large-waterfalls-slice-1 5:07, terrain-surface-default 3:27; metrics-merge 0:21. Slowest unit shard 5:20 and 4:56.
- **Trial B: dropped** (014c1ec, reverted by 240e133). Run 49725103842: wall 5:33, `check` **failed** at 3:33 (the baseline's 3:14 and 3:22): `test/integration/fieldSliceCalibration.test.ts`' "at 64 knots the largest planned 128² part takes ≤ 250 ms" read 277.9 ms with the integration files in parallel, a second wall-clock bound beside `abort.test.ts`' 50 ms. Every other job green (unit heavy-a 4:56, heavy-b 4:07, liveness 5:14, rest 4:53; metrics-fast 2:37-4:30; metrics-quick 1:48-4:51). "Dropped on any flake" (§7.1), so no second run; `package.json`, `ci.yml`, `vitest.config.ts` and `select.ts` read as at d2ed336.
- **Trial D: adopted** (ac53a78; `vitestArgs` in `.github/scripts/shardLib.mjs`, the unit shards at `--maxWorkers=4`). Run 49728188735: wall 5:49; check 5:34; unit heavy-a **4:48**, heavy-b 3:23, liveness 4:33, rest 3:55; metrics-fast caves-clipboard-dt1 3:01, rest 3:23, surface 2:48, terrain-edit 4:46; metrics-quick caves 3:39, caves-biomes-persist 4:51, caves-presets-edit-clipboard 4:47, region-params 3:30, render 4:06, rest 4:57, surface-large-slice-0 3:19, surface-large-slice-1 2:19, terrain-large-waterfalls-slice-0 2:54, terrain-large-waterfalls-slice-1 5:10, terrain-surface-default 3:10; metrics-merge 0:16. Run 49729177830: wall 5:47; check 5:31; unit heavy-a **4:53**, heavy-b 4:17, liveness 3:25, rest 4:33; metrics-fast caves-clipboard-dt1 2:44, rest 2:46, surface 2:08, terrain-edit 4:35; metrics-quick caves 5:04, caves-biomes-persist 4:59, caves-presets-edit-clipboard 4:14, region-params 4:06, render 4:54, rest 5:03, surface-large-slice-0 2:56, surface-large-slice-1 2:37, terrain-large-waterfalls-slice-0 4:51, terrain-large-waterfalls-slice-1 4:54, terrain-surface-default 2:33; metrics-merge 0:12. Every job green, no retry; the slowest unit shard 4:48 and 4:53 against the baseline's 5:20 and 4:56, so D is adopted by the rule (both runs under both baseline runs). The margin is small beside the runner draw: each run's slowest unit shard ran on an EPYC 7763, and heavy-a on a 7763 read 4:56 without D (run 49725103842). `check` read 5:31-5:34 in both D runs on an EPYC 7763 (3:14-3:33 on the EPYC 9V45 and Xeon 8573C runners; its vitest 311 s against 173-192 s): D does not touch `check`, so this is the runner, lever J's slow-runner reading.
- **`FILE_COST`'s unit entries re-read** (e0d838e, rulings R14; `test/harness/fileCost.ts`): each of the 356 unit files the mean of its per-file times in trial D's two runs (it knew 334 before, 20 of SP7b's and SP7c's files and SP7d's `impactMap` and `select` not among them). Over the other files the shards sum heavy-a 842 s, heavy-b 813 s, liveness 809 s and rest 829 s, so the least-loaded rule moves `impactMap` and `select` from heavy-a to `liveness` (`.github/scripts/unitShards.mjs`; `test/unit/shards.test.ts` pins them there and every file `FILE_COST` does not know in the least-loaded shard). Both D runs ran heavy-a on the slower EPYC 7763, so heavy-a's files sum 854 s here against 490 s in the baseline pair.
- **No full-pass run past 6:00** but the baseline's 49722278168 (6:41, the runner queue above; recorded, not a stop, §7.2). MP1 (Task 12) records the merged lane's selected and full cold pairs.
- **Also past 6:00: the lane's head push run 49736497387** (38f6478, every region cache step a miss, 7 of 7): green, wall **6:02** (created → `ci-ok` 6:05); `changes` 0:26, then the 20 jobs started at 0:27-0:28; the longest metrics-quick terrain-large-waterfalls-slice-1 5:15, terrain-large-waterfalls-slice-0 5:06, caves-biomes-persist 5:05, render 4:54, unit liveness 4:56; check 3:24; metrics-merge 0:13 from 5:45. Recorded, not a stop (§7.2, SDD rulings R15).

**Task 12: MP1, the CI lane merged, the full pass at the merge, the full cold pair and the tier rule (§5.3, §7.2).**

- **The merge.** `git merge --no-ff sp7d/lane-ci` (38f6478) onto Task 16's adcf9f0: **3019fc3**, no conflict (the CI lane's text and the water lane's sit in their own subsections here; no other file was edited by both lanes).
- **Full H and G at 3019fc3** (locally, each under the heavy lock). H `npm run typecheck && npm test` (`--maxWorkers=4`): Test Files 1 failed | 406 passed | 3 skipped (410), Tests 1 failed | 8,458 passed | 1 expected fail | 20 skipped, 791 s; the one failure is the open known red (1), `test/unit/bench.test.ts`' flood pose. G (the `--exclude` form; its four invocations run one by one into the same obs dir, because the open known reds stop its `&&` chain at the first): the unit and metrics-quick pass Test Files 2 failed | 374 passed (376), the failures the open known reds (1) and (3) (F2 on quick, `diffBytesPerVoxel` 7.67 > 5.25), 878 s; `caves.metric.ts` at `--maxWorkers=2` 47 passed | 2 skipped; `cavesMetric.test.ts` 79 passed; the merge 1 passed; `git diff --exit-code HEAD -- test/goldens.json` empty (and empty against `main` 37508096).
- **Against the water tasks' selections since MP0** (each commit's `node test/tools/select.ts --base <c>^ --json`, read in a detached worktree at `c`): 86e2ee9 selects everything (global trigger `test/harness/impactMap.ts`; 469 rows); 65e5e84 75 rows (38 unit, 2 integration, 33 metric ids, 1 golden row, the Node bench; 6 quick files; Chrome units L0-L6, L7-L14 and L15); f841237 36 rows (13 unit, 21 metric ids, 1 golden row, the Node bench; 3 quick files; no Chrome unit); adcf9f0 10 rows (5 unit, 4 metric ids, the Node bench; 2 quick files; no G). The merge itself selects everything (global trigger `test/harness/fileCost.ts`). Every failure in the full H and G is an open known red, both of which turned red at 86e2ee9 (Task 13), a full selection, and F2's metric id is in each later selection: **no map bug**.
- **The full cold pair** (`gh workflow run ci.yml -f full=true` on 3019fc3, the ref's `regions-*` caches deleted before each run, every region cache step a miss, 7 of 7; 20 test jobs each; job times m:ss, the wall from the first job's start to `ci-ok`'s end). Both runs fail only on the open known reds: `unit (rest)` on (1) and `metrics-quick (rest)` on (3), so `metrics-merge` is skipped and `ci-ok` fails.
  - Run 49854542069: wall **6:04**; check **5:42** (an EPYC 7763; it ended at 5:59, the critical path); unit heavy-a 3:26, heavy-b 4:25, liveness 3:50, rest 4:42; metrics-fast caves-clipboard-dt1 3:35, rest 4:00, surface 3:59, terrain-edit 3:32; metrics-quick caves 5:28, caves-biomes-persist 5:15, caves-presets-edit-clipboard 4:50, region-params 4:27, render 3:21, rest 3:00, surface-large-slice-0 2:23, surface-large-slice-1 2:06, terrain-large-waterfalls-slice-0 3:49, terrain-large-waterfalls-slice-1 5:15, terrain-surface-default 4:26.
  - Run 49856136724: wall **5:53**; check 4:25; unit heavy-a 2:42, heavy-b 2:53, liveness 5:04, rest 4:57; metrics-fast caves-clipboard-dt1 4:25, rest 4:06, surface 4:05, terrain-edit 2:38; metrics-quick caves 5:27, caves-biomes-persist 5:01, caves-presets-edit-clipboard 3:30, region-params 2:41, render 4:25, rest 3:49, surface-large-slice-0 2:16, surface-large-slice-1 3:19, terrain-large-waterfalls-slice-0 5:09, terrain-large-waterfalls-slice-1 3:28, terrain-surface-default 4:36.
  - Lever J: every runner had 4 CPUs. The EPYC 7763 ran run 1's check, caves-biomes-persist, terrain-large-waterfalls-slice-1, region-params, caves-presets-edit-clipboard and terrain-surface-default, and run 2's caves, liveness and terrain-large-waterfalls-slice-0.
  - **Read against §7.2.** The skipped `metrics-merge` (0:12-0:21 in Task 11's runs) would have started at 5:45 in both runs, so with the known reds closed each wall reads about 6:00-6:10. Run 1 is past 6:00 as measured. Recorded, not a stop (§7.2): levers B/D and C go back for another round (a Task 11b in a re-created CI worktree) while the water tasks continue; the stop is Task 27's exit pair. What the pair names: `check` on an EPYC 7763 (5:42 here, 5:31-5:34 in trial D's runs; trial B was dropped), and metrics-quick `caves`, which read 5:27-5:28 in all three MP1 runs on an EPYC 7763 and a 9V74 alike (3:03-5:04 in Task 11's five runs and the head push run) and is now the longest metrics job on every draw. The merge's own push run 49852904840 (not a measurement; every region cache a miss by key) read 5:55, with caves 5:27 again the longest job and the same two known reds.
- **The selected cold pair: after Task 17** (SDD rulings R17; it needs the next sim-only water commit).
- **The tier rule: confirmed. Tiers in force from d2ed336** (Task 10's commit, MP0; Tasks 13-16 verified by them), with no map-bug ruling (selected pair: after Task 17).

#### Task 11b: CI round 2, levers C2 and B′ and the select.ts fixes (§7.1, §7.2; SDD rulings R18)

Measured on `sp7d/lane-ci2` (from e9e3be8, MP1's head). Job times m:ss; the wall from the first job's start to `ci-ok`'s end.

- **The caves diagnosis (read-only on the sim).** The metrics-quick `caves` job runs `caves.metric.ts` with `METRICS_CAVE_GROUPS=default` (six regions in 4 worker threads). Its file read 166.0 s (EPYC 9V45), 189.9 s (Xeon 6975P-C) and 273.1 s (Xeon 8573C) in Task 11's trial D runs and head push run (33 tests), and 304.2 s (EPYC 7763), 305.0 s (EPYC 9V74) and 304.5 s (EPYC 7763) in the merge's push run and MP1's pair (35 tests; the two new ones, A2's `farSeaCaveShare` gate and its empty-population check, read the regions already measured). The runner draws differ, so the same command was timed on the laptop at both ends (the EC check passed: AC online, 6 threads 4.10 GHz, 20 threads 2.34-2.38 GHz at 56-58 °C): `METRICS_CAVE_GROUPS=default npx vitest run --project metrics-quick test/metrics/caves.metric.ts --maxWorkers=2`, cold region cache, read 117.9 s at d2ed336 and 131.2 s at e9e3be8 (**+11 %**). The regions' records (`A2.permanence.recorded.default.json`): the permanence pass summed over the six regions 45.9 s → 84.7 s, the settle 93.7 → 94.5 s; the runtime's searches 2,737 → 2,850 and its largest 80,519 visits at both. A CPU profile of every thread (`--cpu-prof`, warm cache; vitest 105.5 → 117.0 s), inclusive CPU over the region workers: `measureCaveRegion` 313.6 → 344.8 s (+31.2); `measurePermanence` 46.6 → 79.1 s (+32.5), of which `permanentOnlySettle` (the reference's settle with the reference-finite sources withheld, `test/harness/caveRegionWorker.ts`) **29.7 → 59.5 s (×2.0)**, `permanenceReference` 5.6 → 7.2 s and the runtime's classifier (`classOf`, `src/sim/permanence.ts`) 9.2 → 9.9 s (+8 %); `measureGrid` 114.0 → 114.6 s. The reason: under R-A′ the reference makes far more water permanent (flow water classed permanent 12,373 → 76,133 voxels; reference-finite tagged water 2,853,809 → 184,922), so the permanent-only settle withholds fewer sources and settles more water. **Test (reference) work, not a sim cost regression** (the runtime per classification +8 %, its searches +4 %, its largest search unchanged), so the lane went on.
- **Lever C2: not taken; no shard-table move reaches the caves job.** The `caves` shard is one (file, env) entry, and the default group's six regions are one population the metric gates per job; neither `caveSites` (`test/harness/caveSites.ts`) nor `caves.metric.ts` reads a variable that splits a group, so no reassignment among the 11 existing shards lowers it. `FILE_COST` keys files, not (file, env) (`caves.metric.ts` counts its longest group), so a per-shard `FILE_COST` sum cannot express the brief's target (the caves shard ≤ the median shard + 20 %); by MP1's per-job vitest times the caves job read 306 s against medians of 247 s and 209 s. `FILE_COST` is left as it was: a re-read from MP1's runs would only reorder the files that start first in a shard with more files than workers (`rest`: `noise` 163-208 s and `fluidSim` 83-95 s still start at once; `render`: `params`, `light` and `render`), which moves no job's time. The options, each outside this lane's files, are the controller's (see the Task 11b report): (a) the default group's regions in two parts by a region partition variable (as `METRICS_U2_PART`), one part riding a shard with slack (surface-large-slice-0/1 read 2:06-3:24, vitest 108-178 s), its per-group gates over both parts (a merge, as the column slices); (b) six region workers for the six regions (two rounds of 4 + 2 become one on 4 CPUs; an estimate, its memory to check); (c) a cheaper permanent-only settle in the reference (the ×2.0 above).
- **Trial B′: adopted** (7e0011f; `vitest.config.ts`, `package.json`'s `test` script, `ci.yml`'s `check`, `select.ts`' shared run). `integration` runs its files in parallel; `integration-serial` (one file at a time, `sequence.groupOrder: 2`) holds the files with their own wall-clock bounds under 1 s (grep of `test/integration` for `performance.now()`, `Date.now()` and `process.hrtime` bounds): `abort.test.ts` (a stop < 50 ms, :57, :91), `fieldSlice.test.ts` (a stop < 50 ms, :162, :191) and `fieldSliceCalibration.test.ts` (a part's p50 ≤ 250 ms, `PART_P50_MAX_MS` :40, trial B's flake). The others' are 2-60 s deadlines (`apply.test.ts`, `edit.test.ts`, `streaming.test.ts`, `worldJobs.test.ts`). Both cold runs below: every job green but the open known reds, no `retry` line in `check`'s log, the three serial files last and green; `check` **3:20** (EPYC 9V74; arch and integration 167.9 s) and **2:20** (EPYC 9V45; 124.2 s) against MP1's 5:42 (EPYC 7763; 314.3 s) and 4:25 (EPYC 9V74; 247.6 s): faster on both runs, and on the model both pairs drew (9V74) 3:20 against 4:25. Neither run drew a 7763 for `check` (trial D's runs read 5:31-5:34 there with the files serial).
- **`select.ts`** (436d279): G prints one `G` line per step (`G_STEPS`: the unit and metrics-quick pass without the caves files, `caves.metric.ts` and `cavesMetric.test.ts` each at 2 workers, the merge) between the cache removal and the goldens check, here and in `--full`; `G_COMMAND` chains the same steps. A changed `test/arch/**` file no row holds already selected nothing beyond the always-run lines (typecheck, the arch project, the canaries' shared run) since Task 10's lever E (`isDocPath`); the only arch file still selecting everything besides `test/arch/scan.ts` (a global trigger) is `test/arch/impactMap.test.ts` (unplaceable, the code path), as the brief keeps them. `test/unit/select.test.ts` pins both.
- **The cold pair** (head 436d279; `gh workflow run ci.yml --ref sp7d/lane-ci2 -f full=true`, no other run of the repo in progress or queued, the ref's `regions-*` caches deleted before each, every region cache step a miss, 7 of 7; 20 test jobs each). Both runs fail only on the open known reds, `unit (rest)` on (1) and `metrics-quick (rest)` on (3), so `metrics-merge` is skipped and `ci-ok` fails.
  - Run 49871094188: wall **5:59**; changes 0:19; check 3:20; unit heavy-a 2:30, heavy-b 3:23, liveness 4:58, rest 3:57; metrics-fast caves-clipboard-dt1 4:25, rest 4:14, surface 2:31, terrain-edit 4:10; metrics-quick caves **5:32** (EPYC 7763, its file 309.0 s; it ended at 5:53, the critical path), caves-biomes-persist 3:43, caves-presets-edit-clipboard 3:50, region-params 4:28, render 4:56, rest 4:48, surface-large-slice-0 2:28, surface-large-slice-1 2:12, terrain-large-waterfalls-slice-0 4:49, terrain-large-waterfalls-slice-1 5:12, terrain-surface-default 3:06 (started at 0:41, waiting for a runner); ci-ok 0:03.
  - Run 49872560744: wall **5:26**; changes 0:12; check 2:20; unit heavy-a 2:46, heavy-b 3:49, liveness 4:41, rest 3:31; metrics-fast caves-clipboard-dt1 4:04, rest 2:55, surface 2:25, terrain-edit 4:42; metrics-quick caves 3:37 (Xeon 6973P-C, its file 198.9 s), caves-biomes-persist 3:44, caves-presets-edit-clipboard 2:50, region-params 3:07, render 4:26, rest 5:04, surface-large-slice-0 3:24, surface-large-slice-1 3:01, terrain-large-waterfalls-slice-0 5:03, terrain-large-waterfalls-slice-1 3:29, terrain-surface-default 3:10; ci-ok 0:04.
  - Lever J: every runner had 4 CPUs. The EPYC 7763 ran run 1's caves, terrain-large-waterfalls-slice-1, render, region-params, metrics-quick rest, unit liveness and metrics-fast rest and caves-clipboard-dt1, and run 2's terrain-large-waterfalls-slice-0 (and `changes`); `check` drew an EPYC 9V74 and a 9V45.
  - **Read against §7.2.** With `metrics-merge` run (0:12-0:21) after the last metrics-quick job, run 1 would read about 6:10-6:20 and run 2 about 5:35-5:45. Run 1's critical path is again metrics-quick `caves` on an EPYC 7763 (5:27-5:32 in all four 7763/9V74 draws since the water tasks), which no shard-table lever moves (C2 above); `check` is off the critical path in both runs. Recorded, not a stop (§7.2); the stop is Task 27's exit pair.

**Task 11c: lever C, the caves' default group split by region (§7.1, §7.2; SDD rulings R20): not adopted, reverted.** Measured on `sp7d/lane-ci2` (8aec301, reverted by f2a5a17; the tree equals 640a2ae's). Job times m:ss; the wall from the first job's start to `ci-ok`'s end.

- **What was tried** (option (a) above). `caves.metric.ts` read `METRICS_CAVE_PART` beside `METRICS_CAVE_GROUPS=default`: `k/2` measured part k of the six quick regions (`cavePartSites`, longest first by each region's measured worker time, 151.4 s and 154.4 s) and recorded their results (the workers' structured clone, `node:v8`), its other tests skipped; `merge/2` read both parts' results and ran every test of the whole run on them, measuring nothing. Part 0/2 in `caves`, part 1/2 beside `surface-large-slice-1`; the merge as a second entry of `metricShards.mjs`' merges, in `metrics-merge`'s one vitest run (`sliceProblems` checking both split variables); no job added, no gate, sample or bound changed.
- **Equivalence, locally.** The unsplit run (`METRICS_CAVE_GROUPS=default npx vitest run --project metrics-quick test/metrics/caves.metric.ts --maxWorkers=2`, 113 s) against CI's own commands (`node .github/scripts/metricShards.mjs run caves`, `run surface-large-slice-1`, `merge`, with `SELECTED_FILES` the caves file: 57 s, 58 s, 1 s): the same 35 tests, all passed; the same 38 `.out` records, 30 byte-identical and the other 8 differing only in timings (`ms`, `rssPeakMB`, `permanenceMsMax`). Cold run 1's artifacts (both caves parts as CI's runners measured them, and the column slices' records) merged locally by `metricShards.mjs merge`: 46 passed, 1 skipped over the four merged files, the caves records again the unsplit run's but timings.
- **The cold runs** (8aec301; `gh workflow run ci.yml --ref sp7d/lane-ci2 -f full=true`, the ref's `regions-*` caches deleted before each, every region cache step a miss, 8 of 8 with the riding slice's; 20 test jobs each). Each fails only on the open known reds (1) and (3), so `metrics-merge` is skipped.
  - Run 49886946187: wall **5:53**; changes 0:14; check 2:49; unit heavy-a 2:45, heavy-b 2:48, liveness 3:50, rest 4:54; metrics-fast caves-clipboard-dt1 4:31, rest 3:18, surface 2:54, terrain-edit 3:33; metrics-quick caves **1:50** (EPYC 9V45, the part's file 90.5 s), caves-biomes-persist 5:13 (EPYC 7763, caves 272.3 s), caves-presets-edit-clipboard 3:32, region-params 4:11, render 2:57, rest 2:50, surface-large-slice-0 2:31, surface-large-slice-1 **4:08** (Xeon 6975P-C; surface 201.6 s, the caves part 210.0 s), terrain-large-waterfalls-slice-0 4:19, terrain-large-waterfalls-slice-1 5:09 (7763), terrain-surface-default 3:02; ci-ok 0:05.
  - Run 49889978316: wall 8:24, **not a clean measurement**: the water lane's run 49888954152 was re-run (its attempt 2) 12 s before this dispatch and held runners, so jobs started up to 2:55 late. Its job durations stand: changes 0:09; check 3:32; unit heavy-a 3:27, heavy-b 3:48, liveness 5:05, rest 3:32; metrics-fast caves-clipboard-dt1 2:43, rest 3:17, surface 4:05, terrain-edit 3:43; metrics-quick caves **2:22** (Xeon 6975P-C, 108.4 s), caves-biomes-persist 3:00, caves-presets-edit-clipboard 2:54, region-params 2:42, render 3:53, rest 3:40, surface-large-slice-0 2:24, surface-large-slice-1 **5:47** (EPYC 7763; surface 320.5 s, the caves part 319.6 s; the run's longest job), terrain-large-waterfalls-slice-0 5:06 (7763), terrain-large-waterfalls-slice-1 3:26, terrain-surface-default 2:43; ci-ok 0:03.
  - Run 49892168138 (the clean replacement): wall **5:38**; changes 0:14; check 3:12; unit heavy-a 3:20, heavy-b 4:49, liveness 4:26, rest 3:09; metrics-fast caves-clipboard-dt1 3:17, rest 4:05, surface 3:02, terrain-edit 4:11; metrics-quick caves **2:26** (EPYC 9V74, 119.1 s), caves-biomes-persist 3:05, caves-presets-edit-clipboard 2:55, region-params 3:38, render 3:27, rest 3:49, surface-large-slice-0 2:23, surface-large-slice-1 **3:08** (EPYC 9V45; 168.9 s, 169.8 s), terrain-large-waterfalls-slice-0 5:15 (7763), terrain-large-waterfalls-slice-1 5:12 (7763), terrain-surface-default 3:11; ci-ok 0:03.
- **Verdict: not adopted** (the brief's rule: both parts below 5:27-5:32 on comparable runners, nothing else above it). Part 0 alone reads 1:50-2:26, but the job carrying part 1 read **5:47 on an EPYC 7763**, past the whole group's 5:27-5:32 there and the run's longest job: the surface slice and three caves regions contend for the runner's 4 CPUs, each file about twice its time alone (surface 109-131 s alone, 169-321 s beside the part). Reverted in a new commit (f2a5a17). For the controller: part 0 alone has room for more regions (four of six would leave the rider two); option (c) above (the reference's permanent-only settle) is untouched; and caves-biomes-persist on a 7763 (5:13, its caves file 272.3 s) is the next caves job near the wall.

### Water (Tasks 13-24)

**Task 15: A2 re-read under R-A′ and the shared path; `farSeaCaveShare` gated 0 (§9.2, §10.1, D15).**

- **The reference** (`test/harness/permanenceRef.ts`): its global flood walks tagged and lake water alike (the window searches' path, D12), and its window search counts each unjoined permanent component under its first reason (bound, size, footprint), as the runtime's stats do. `permanenceParts` reads `farSeaCaveShare` 0 when no tagged water is finite (an empty population joins nothing).
- **Quick** (12 regions, `.out/A2.permanence.json`, `.out/A2.farSeaCave.json`, `.out/A2.permanence.recorded.<group>.json`): `permanenceSpring`, `permanenceSea`, `permanenceRiver` and `permanenceTagged` read **0** (26 springs, 2,199,353 sea and lake-corner voxels, 75,183 river, 5,101,176 tagged); `farSeaCaveShare` **0** over 335,011 finite tagged voxels (gated). Per group:

| group | regions | flowPermanent | flowFinite | components | connectSearchAtBound | componentsBySize | componentsByFootprint | finite tagged | searches | visitsMax |
|---|---|---|---|---|---|---|---|---|---|---|
| default | 6 | [76,133, 243] | [24,444, 0] | 16,273 | 0.174 | 195 | 169 | 184,922 | 2,850 | 80,519 |
| biomes | 3 | [44,898, 115] | [14,278, 0] | 6,402 | 0.184 | 100 | 73 | 87,457 | 1,226 | 92,945 |
| presets | 3 | [37,908, 173] | [13,427, 0] | 5,705 | 0.191 | 104 | 75 | 62,632 | 1,166 | 73,418 |

- **Fast** (3 regions): the four parts 0; `farSeaCaveShare` 0 over 29,786 finite tagged voxels (recorded, not gated on fast); `componentsBySize` / `componentsByFootprint` 14 / 6 (default), 33 / 21 (biomes). The `flowPermanent` mismatches (recorded, not gated) are unchanged from Tasks 13-14.

**Task 16: the fixtures under R-A′ (§10.2, D1, D2, D11); F1 re-read (§10.1).**

- **The fixtures.** `lakeRimWide` is player water: its world is generated with the pit dry and the lake written as finite sources (bit 7). `bigLakeRim` is new: a 15 × 15 × 5 lake (1,125 voxels in column (1, 1)) that the classifier makes permanent by size. With its rim broken at (32, 32, 24), the flow changes 71 voxels, all within 8 blocks of the break, and the lake stays full. Re-plugged, every voxel returns to its generated value. `fourColumnCave` is permanent end to end, and its break at (63, 54, 8) lets out a flow of at most 12 blocks. `lakeBySea` keeps its explicit classes as finite (player) water on permanent water.
- **F1** (fast and quick read the same): `convergeTicks` 35, `tickLogDiffs` 0, `volumeDrift` 0, `returnMismatch` 0, `restTicks` **8,235**, `revealArrivalMismatch` 0, `missing` `{}`. The max is still `lakeRimWide`, now as player water. It reads the same 8,235 ticks and the same 17,280 eighths as SP7c's uncapped run (S7c:1338; 8,178 was the cap-256 run, S7c:1277). `bigLakeRim` comes to rest in 160 ticks (`.out/F1.recorded.json`, `perFixture`):

| fixture | restTicks | finite eighths before → after | absorbed | edits |
|---|---|---|---|---|
| loneSourcePlane | 40 | 0 → 0 | 0 | 0 |
| springPlane | 40 | 0 → 0 | 0 | 0 |
| springFallCut | 175 | 0 → 0 | 0 | 0 |
| cappedSpringFront | 20 | 0 → 0 | 0 | 0 |
| cappedLakeSpill | 655 | 446 → 446 | 0 | 0 |
| feedingFlows | 15 | 0 → 0 | 0 | 0 |
| lakeRim | 2,880 | 3,456 → 3,456 | 0 | 0 |
| lakeRimWide | 8,235 | 17,280 → 17,280 | 0 | 0 |
| bucketPlain | 15 | 0 → 8 | 0 | 8 |
| lakeDent | 15 | 1,296 → 1,288 | 0 | −8 |
| floodedCave | 1,580 | 2,048 → 2,048 | 0 | 0 |
| fourColumnCave | 85 | 0 → 0 | 0 | 0 |
| lakeBySea | 55 | 1,024 → 0 | 1,024 | 0 |
| seaWallCave | 90 | 0 → 0 | 0 | 0 |
| springIntoDrainedLake | 50 | 3,808 → 1,904 | 0 | −1,904 |
| bigLakeRim | 160 | 0 → 0 | 0 | 0 |
| cappedVoxelDrained (`volumeDrift` only) | 15 | 2 → 2 | −2 | −2 |

### Laptop session (Task 26)

### Milestone and exit (Tasks 27-28)

## Threshold log

Added by the first commit, in SP7c's format: one line per change, naming TIGHTEN or LOOSEN and its approval.

- 2026-12-15 — SP7d Task 1: startedSps gains 'SP7d' (TIGHTEN, spec §13); C7.waterWall activeFrom 'SP7d' → 'SP7f' (LOOSEN of when, approval I: "Sí, a SP7f (Recomendado)").
- 2026-12-16 — SP7d Task 15: A2 farSeaCaveShare max 0 added at 'SP7d', quick and full (TIGHTEN, spec §9.2: 0 by construction under R-A′).
