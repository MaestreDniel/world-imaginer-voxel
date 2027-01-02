/**
 * The master spec's sub-project list agrees with the code (SP3a spec §11: the master §2.5 and §10 amendments): the
 * `SubProjectId` type of §2.5 lists `SUB_PROJECTS` in order, §10 has one header per sub-project in that order whose
 * parenthetical names every dependency `SP_DEPS` transcribes from it, and the critical path is a dependency chain.
 * SP3b (its spec §14): §2.5's store interfaces name every method of `world/store/api.ts`, and §3.6's default
 * expression states the density noises and amplitudes of the schema defaults, so a retune must amend the master.
 * SP3c (its spec §12): §1's `metrics/*.ts` entry names every golden-digest module of `src/metrics/`, and "Banned APIs"
 * lists exactly the determinism files (`DET_FILES`) of `test/arch/rules/banned.ts`; §1's `gen/surface/` entry names
 * every module of `src/gen/surface/` and its `test/` entry SP3c's test files; §2.2 lists the terrain palette in registry
 * order; §3.10 and §3.11 state the `surface.*` defaults they name (lapse, snowline, cliffs), so a retune must amend the
 * master; §10's SP3c entry names its spec and no longer defers its deliverable, exit and cut line to it.
 * SP3d (its spec §12): §10's SP3d entry names its spec and no longer defers its deliverable, exit and cut line to it;
 * §1's `test/` entry names SP3d's test files, which exist (it lands with the last of them, `harness/treeMutator.ts`);
 * §1's `ui/inspector/*` entry names every module of the Density tab, and the reserved top-level `sliceView.ts`,
 * `probe.ts` and `jsonEditor.ts` are dropped (it lands with the last of them, `sliceView.ts`); §7's inspector slice line
 * names the three slice bench rows that gate it, which `BENCH_ROWS` measures, and no longer promises the 256² refinement
 * (it lands with the rows). The exit commit: §10's SP10 entry no longer lists the inspector mutes and pins, the density and
 * surface-rule JSON editors or the 128² slice target, which SP3d delivered; since the pins were built (`PIN_MAX` exists),
 * the SP3d entry's cut line says it was not taken, the cut-line receivers say nothing moved and §5.5 no longer sends them
 * to SP10.
 * SP3e (its spec §11, §13): §10's SP3e entry names its spec and no longer defers its deliverable, exit and cut line to it
 * (the cut line is the islands' own surface branch, → SP12); it lands with the first commit. §1's `gen/column/` entry
 * names `islands.ts`, and its `core/params/` entry `presetTrees.ts`, which exist (each lands with its file). §6.4's U2
 * row states the leaf count U2 covers (the schema's climate, shape, biome2d and terrain leaves: 73 with
 * `density.noises.islands`), and §3.6 sends the islands term to the SP3e spec §3 (both land with `FLOATING_DENSITY_TREE`).
 * §6.4's B1 row states archipelago's per-profile parts with the minShare floor THRESHOLDS gates, and its DT2 row the
 * presets' parts (`DT2.presets`), which THRESHOLDS lists (both land with `presets.metric.ts`). §1's `metrics/*.ts` entry
 * names `sp3eGoldens.ts` and "Banned APIs" lists it as a determinism file (both land with the window search). §6.4's
 * Z1-Z3 rows state SP3e's definitions and that the rows are recorded from SP3e and gated from SP12 on the quick and full
 * tiers, as THRESHOLDS has them (they land with the Z rows). §7's "Measured in SP3e" line names the `terrain.islands`
 * bench row, which `BENCH_ROWS` measures, and its p50 gate at `TERRAIN_P50_MAX_MS` on cluster columns (it lands with the row).
 * The goldens commit: §1's `metrics/*.ts` entry and "Banned APIs" name `pointDigest.ts`; §1's `test/` entry names SP3e's
 * test files in their own parentheses (it lands with the last of them, `unit/goldens.sp3e.test.ts`); §6.2's goldens line
 * names the `sp3e.*` keys and §10's SP12 says SP3e's drafts are pinned by them.
 * The exit commit (SP3e §12, §13): the cut-line texts are worded by whether the islands surface branch was built
 * (`FLOATING_SURFACE_RULES` exists and is floating_islands' rules): built, the SP3e entry's cut line says it was not taken
 * and the receivers say nothing moved; cut, SP12 receives the branch. §3.15's title names the code SP3e adds and its
 * amplified, archipelago and floating_islands rows state the final constants, read from the preset trees and overlays;
 * SP3e's "Received from SP3a" states amplified's final slide; SP6a, SP8b and SP11 carry SP3e's notes (the island-run
 * threshold `ISLAND_RUN_MIN_BOTTOM`, the islands tap's gate and corners read from `FLOATING_DENSITY_TREE`); SP12 receives
 * SP3e's §12 list with Z2's islands part at its measured value (the committed after set's `Z2.json`), and the continental
 * profile stays with SP12.
 * SP4a (its spec §9.3, §12): §7's "Measured in SP4a" line names the `light.column` and `mesh.section` bench rows, which
 * `BENCH_ROWS` measures, with their absolute gates (`LIGHT_P50_MAX_MS` … `MESH_P99_MAX_MS`); it lands with the rows.
 * The exit commit (SP4a §12, §14): §1 lists SP4a's new modules on its entries' list lines (not only in their prose),
 * which exist, and its `test/` entry SP4a's test files in their own parentheses (it lands with the last of them,
 * `tools/measureChrome.ts`'s cells); the panoramas were built (`public/panoramas/manifest.json` lists all six), so the
 * SP4a entry's cut line says it was not taken and the receivers say nothing moved; and a bare `SP4` is left only in the
 * §10 split paragraphs and the parallelism line, where spec §14's own wording keeps it.
 * SP4b (its spec §13): the split; §1's `ci.yml` line names the unit shards (it lands with `unitShards.mjs`); §1 names each
 * SP4b module in its entry, which exists (`SP4B_MODULES`, a row added by each task that adds a module); the engine entry
 * marks `scheduler.ts` as not created; §4.3 states the four heaps and the throttle's cap and display-tied thresholds.
 * R7's commit (SP4b §8.1-§8.2, §13): §6.4's R7 row names `partialColumnFrames` and its flight and Apply parts, which
 * `THRESHOLDS` holds; §1's `test/` entry lists SP4b's test files in their own parentheses, which exist.
 * The bench route's commit (SP4b §8.3, §13): §5.8's bench route is `?bench=medium`'s 95 s script; §1's `ui/world/*`
 * entry names `ui/world/bench.ts`.
 * G1's streaming commit (SP4b §8.2, §8.4, §13): §6.4's G1 row names the six streaming parts, which `THRESHOLDS` holds
 * activeFrom SP4b, and the RTX check at the exit; no "first playable" is left in §4.18, §6.4, §7 or §8.
 * SP4c (its spec §10, §12): the first commit moves the SP4c header pin here (L, with its spec) with §10's SP4c entry,
 * SP5's walk-mode teleport and saved places and SP10's map layers without bookmarks; §1 names each SP4c module in its
 * entry, which exists (`SP4C_MODULES`, a row added by each task that adds a module). R7's Apply commit (SP4c §8.1-§8.2,
 * §12): §6.4's R7 row names `applyPartialColumnFrames` and `mixedEpochFrames`, which `THRESHOLDS` holds activeFrom SP4c
 * beside SP4b's `partialColumnFrames` (SP4b's R7 pin moved into the SP4c block).
 * The SP4c-complete commit (the commit after SP4c's exit commit; SP4c §13, §14): the cut-line texts are worded by
 * the decision taken at the exit: the map's regeneration readout was built (`mapOverlay.ts` writes "Regenerating n /
 * needed"), so it did not move; the climate-grid cache was not built (no module under `src/` names a climate grid) and moved to SP10, which receives it
 * in a "Received from SP4c" line and its exit; §1's `ci.yml` line names the metrics-fast shards (`fastShards.mjs`).
 * SP5a (its spec §8, §9): the first commit lands the split (the §10 paragraph and the SP5a, SP5b and SP5c entries in
 * place of SP5's) with its other §9 amendments (SP6a, SP7, SP8a and SP8c, the receivers, the critical path, SP10's and
 * SP8b's "Received from SP5a", §0.7, §2.5's `setLight`, §3.7), and moves the pins that read the SP5 entry here (SP5a's
 * walk-mode teleport, SP5b's saved places, the SP4b cut line's conditional); the pins of §3.7, §4.1, §5.1, §5.6 and
 * risk 1 take §9's rewordings in place. §1 names each SP5a module in its entry, which exists (`SP5A_MODULES`, a row
 * added by each task that adds a module); §6.4's E1-E6 row gives edit→unload→reload's session part to SP5a and its
 * flush part to SP5b (the L3 and E5 commit); §1's test entry names `metrics/edit.metric.ts` and
 * `integration/edit.test.ts`. At the exit (SP5a §8), a bare `SP5` is left only in the §10 split paragraph and the
 * pinned historical receivers (the default receivers' deferred-reclamation primitive and SP4b's cut line); §4.13's
 * read-through passes the D job's diff cloned with the decorate message; and the cut-line texts are worded by the
 * decision taken: palette search was built (`palette.ts` filters its groups by the search box), so SP5a's cut line was
 * not taken and nothing moved to SP10.
 * SP5b (its spec §8, §9, §11): the first commit lands §10's SP5b entry (its size L and spec, the Settings screen, the
 * exit and the cut line), the default receivers' worlds-menu polish, SP10's "Received from SP5b", SP8c's Audio tab,
 * SP11's Graphics tab and SP5c's clipboard storage, and moves the SP5a block's pins that read the SP5b entry and the
 * receivers here; the other §9 amendments land with what they describe, each moving the earlier pin it rewords. The
 * exit words risk 1's Kill line by what SP5b met: its window closed, with no isolation or concurrency problem unfixed.
 * §1 names each SP5b module in its entry, which exists (`SP5B_MODULES`, a row added by each task that adds a module).
 * The close (SP5b §11, §12; Task 38): the place count was built (`worldsMenu.ts` writes "· n places"), so SP5b's cut
 * line was not taken and the receivers say nothing moved; `flushMainP95Ms` max 0.3, held pending the user's check, is
 * recorded, not gated, as the user's check decided under D28; the user's UX notes are handed to SP5c (its "Received
 * from SP5b" line).
 * SP5c (its spec §12, §13, §14, §15): the first commit lands §10's SP5c entry (its size L and spec, the line naming
 * the keys, the ghost, the clipboard in `meta` and the caps, the exit and the cut line: the replaced-block overlay,
 * → SP10), the default receivers' overlay, and the "Received from SP5c" lines of SP7, SP8a, SP8c, SP10 and SP11
 * (§14's notes; SP10's carries the backlog's configurable undo keys), and moves the SP5a block's pin of the SP5c
 * header into the new 'master spec amendments (SP5c §13)' describe; §13's other amendments land with what they
 * describe, each pinned there and moving the earlier pin it rewords (§2.7's `meta` line and §1's `persist/idb.ts`
 * exception; at the exit, SP5c's "Received from SP5b" worded as delivered). §1 names each SP5c module in its entry,
 * which exists (`SP5C_MODULES`, its first row added with the first module). The paste parts' commit (`clipboard.metric.ts`,
 * SP5c §10.1, §13): §6.4's L3 and E1-E6 rows name the paste parts, which `THRESHOLDS` holds activeFrom SP5c on every
 * tier; §1's test entry names `metrics/clipboard.metric.ts`. D28's lever 3 (Task 33): §2.7's `wi10` v2, its header and
 * `history` line (moved from the SP5b describe) and its `historySteps` line. The exit (SP5c §15, Task 36): the overlay
 * was built (`render/ghost.ts`'s replaced cells), so SP5c's cut line was not taken and its Cut line, the receivers and
 * SP10's "Received from SP5c" say nothing moved; SP5c's "Received from SP5b" ends "(delivered: …)", pinned with `toBe`
 * (moved from the SP5b describe, its SP5b-spec half kept).
 * SP6a (its spec §12, §13, §14, §15): the first commit lands the split (the §10 paragraph and the SP6a and SP6b entries
 * in place of SP6's, SP6a's with the Cut line of its §15) with §13 items 1-7: SP7's header naming SP6b, the "Received
 * from SP6a" lines of SP6b and SP7-SP12 (§14's notes; the abyss hand-overs to SP7, SP8b and SP8c stay with SP6b, which
 * records them), the critical path, the visible value and the default receivers, §2.5's `SubProjectId`, and every bare
 * "SP6" reworded as SP6a or SP6b (left only in the §10 split paragraphs). The pins that read the SP6 entry or name SP6
 * move into the new 'master spec amendments (SP6a §13)' describe: SP3e's note (with `ISLAND_RUN_MIN_BOTTOM`), §5.8's
 * bench route, §3.7's caching line, the critical path and the SP7 header; the `spEntry('SP5c', …)` pins end at SP6a.
 * Each later SP6a commit pins its §13 item there, moving the earlier pin it rewords: the `noiseScaled` commit (Task 3)
 * pins item 10 (§2.5's `noiseScaled{id, s}`) and §1's `metrics/*.ts` entry and "Banned APIs" naming `sp6aGoldens.ts`
 * (the "amended by" list's pin moved here from the SP3e describe); the cave terms commit (Task 6) pins item 16's §5.1
 * (Terrain scope's "caves (`caves.*`)") and item 20, §6.4's U2 row with the schema's U2 leaf count (moved from the SP3e
 * describe, which keeps SP3e's 73 as history), which Tasks 7, 8, 9 and 27 rewrite, and item 21, §6.4's T5 row read on
 * the pre-cave top. The wet roof commit (Task 9) pins item 11 but its debug-channel sentence: §3.6's default expression
 * as built, whose cave lines state the schema defaults of `DEFAULTS.caves` (offsets, thicknesses, regional amplitudes,
 * layer amplitudes, the pillars' threshold, the band ends, the limits and each cave noise's wavelengths, octaves and
 * amplitudes), so a retune must amend the master, as SP3b's rule for the density noises; and §2.4's `wetMask` with
 * item 7's D19 sentence as ruling R8 words it. The tag commit (Task 11) pins item 11's debug-channel sentence (§3.6: T
 * writes the winning kind into the `cave` channel) and item 8's `gen/caves/*` token, §1 naming each SP6a module in its
 * entry, which exists (`SP6A_MODULES`, its first row added with `tags.ts`; Tasks 17, 18, 21, 24, 26 and 43 append theirs).
 * The carve commit (Task 27) pins item 12, §3.8's carvers as built (the window R = 11, the paths with the rooms and the
 * underground worm's shrink, the carving rules), whose values state the schema defaults of the carver leaves, and moves
 * item 20's U2 count to the carver leaves. The caves metric's commit (Task 30) pins item 17 (§6.1: `debugTags` reads the
 * store's `cave` channel and adds the pillar bit; the references gain the 3D sky flood and components and a global
 * carver reference), item 8's test entry (`metrics/caves.metric.ts`, an `SP6A_MODULES` row) and item 18's C7 row with
 * its four construction parts, cross-checked against `THRESHOLDS`. The kill criterion's commit (Task 35) completes item
 * 8's test entry with `bench/inlined.ts` (its `SP6A_MODULES` row). The tuning's rows (Task 38) complete item 18 but
 * G1's: §6.4's C1-C9 rows name the tuning parts as built, with their bounds as THRESHOLDS holds them (§10.1's, but as
 * ruling R21 sets them: C6 1.25 with the master's 1.1 pending, the guards of C7 and C8, `C8.largeShare` recorded, the
 * region-size parts on quick and full), S1's row keeps `grassNoSky` beside `grassSky0`, L2's notes the real caves, R2's
 * its re-baseline with caves, and SP12's "Received from SP6a" line carries R21's hand-off of the guards' definitions.
 * The cave-type slice field's commit (Task 42) pins item 16's §5.5 (the slice fields deliver cave type, each cave term
 * through the family taps, the carver mask as the tag's carver kinds) and §5.6 (the cave slice at y is the Density tab's
 * horizontal cave-type field, its square on the map; a tile layer and carver tunnels go to SP10). The Chrome cells'
 * commit (Task 47) completes item 18 with G1's row: L13's and L14's parts, with their bounds as THRESHOLDS holds them.
 * Task 48's levers pin §4.5's RegionBatch buffer policy as `regionBatch.ts` holds it (compaction at 10 %, growth ×1.25 or
 * to the waiting rows' fit, the idle shrink) and item 22, §4.3's caps while the world regenerates (the non-interactive
 * aux jobs wait; T, D and L may take the idle MESH slot). The master pins' commit (Task 50) pins item 19: §7's "Measured
 * in SP6a" line (the cave rows with their measured values and the bench's gates, `finder.nearest` outside `BENCH_ROWS`,
 * the kill criterion within 25 %, the fill read from `assets/sp6a/`), the T gate's "≤ 10 / 20" in §7's table and §3.0
 * now gated as ruling R14 set it, and §8 risk 3's outcome (the levers that ran); and the describe's last test checks,
 * from the titles of the tests registered in it, that every item of the SP6a spec's §13 as it stands has a test that
 * names it (ruling P52). The exit (SP6a §15, Task 53): none of the three cut-line items was cut, so SP6a's Cut line, the
 * receivers and SP10's and SP12's "Received from SP6a" lines say nothing moved; SP6a's "Received from SP3e" ends
 * "(delivered: …)", pinned with `toBe`; SP6b's line gains the SP6a spec §14's exit hand-overs; §5.9 drops the unbound
 * 'L (slice)'; §4.3 names the idle shrink; G1's target cell records the map's first open (ruling R27). The user's check
 * (ruling R33): SP6b's entry gains "Received from SP6a's user check", the flat bedrock floor in wide caves.
 * SP6b (its spec §14, §15): §15's amendments land in the commit that makes each true (its Spec correction 1), pinned in
 * the new 'master spec amendments (SP6b §15)' describe, each test title naming its "§15 item n"; a pin of the SP6a
 * describe that reads text SP6b rewords moves there with the commit that rewords it. The first commit (Task 1) lands
 * item 1's header, `**SP6b — Cave biomes** (XL; SP6a). Spec: …` (the size the user chose, "XL completa"), and moves the
 * SP6a describe's header pin. §1 names each SP6b module in its entry, which exists (`SP6B_MODULES`, its first rows
 * added with the picker); Task 54 adds the completeness test over §15's items. The seven blocks (Task 7) land item 7
 * (§2.2's terrain palette names them, ids 58-64, with their sounds), item 13 (§3.12's abyss line names the abyss
 * palette; the SP6a describe's pin of that line moved here) and item 6's two lines for `sp6bGoldens.ts` (§1's metrics
 * entry and "Banned APIs", which must equal `DET_FILES`; the SP6a describe's pins of that list's end moved here).
 * Rule 4 (Task 22) lands item 12's order sentence (`root.rules[2]`; the deepslate gradient `root.rules[3]`), rule 4's
 * text as built with its under-water branches handed to SP7, and the "As built by SP6b" paragraph (the terrain stage's
 * version 5, `GENERATOR_VERSION` 9), moving the SP6a describe's "SP6b inserts rule 4 before rule 2" pin here; §6.4's
 * U2 row counts 193 leaves with rule 4's two noises. U2's full-tier audit (Task 29) words that row as built: each new
 * leaf on the class columns, the cave columns first, else on its bounded witness. The tuning (Task 30) lands item 20's
 * B3, C1, C6, C7 and S2 parts (B3's row with its parts and the bottom parts of C7, cross-checked against THRESHOLDS;
 * C1's, C6's and C7's threshold cells move here from the SP6a describe, ruling P27) and item 5 (SP12's line); its
 * follow-up with the user's answers (rulings U4-U6) adds B3's zone part (`zonePeriodicDip`) and C7's `bottomFlatRatio`
 * (quick and full) to those rows, and item 14 (§3.15's cave_heavy row with the tuned cheese offset, cross-checked
 * against `DEFAULTS.caves` and `resolveProfile('cave_heavy')`). Cave culling's walk (Task 37) adds item 6's
 * `render/culling/` row to `SP6B_MODULES` (`caveCulling.ts`, frustum culling being three's per instance). R3 (Task 39)
 * lands item 19 (§6.1's raycast reference as built; the SP6a describe's pin of its line moved here), item 20's R3 row
 * (`wronglyCulled` and `popIn` gated, `culledUnderground` recorded, cross-checked against THRESHOLDS) and item 6's test
 * entry (`harness/cull.ts`, an `SP6B_MODULES` row). D25's culling checkpoint (Task 40) gates `culledUnderground` ≥ 50 %
 * and words the R3 row as built (item 20's R3 part). RegionMesh's region culling (Task 43) lands item 8's meta line
 * (§2.3: bits 17-31 stay 0; the SP6a describe's "SP6b decides whether the meta holds it" pin moved here) and item 17
 * (§4.15's cave culling as built and §7's main-thread row as worded; the measured cost comes with the master pins).
 * The master pins I (Task 53) land item 17's measured cost (§7's main-thread row with `cullMainMeanMs` and
 * `cullMainMaxMs` read from `assets/sp6b/`'s gated Chrome file and the Firefox file, the bounds cross-checked against
 * THRESHOLDS; §4.15's test keeps the row's wording), item 21 (§7's "Measured in SP6b" line: `terrain.real`,
 * `terrain.islands`, `caveBiome.column`, `cull.walk.rd12`, `cull.walk.rd16` and `slice.biome3d128`, which `BENCH_ROWS`
 * measures, each with its measured value and the bench's gates, and the refill read from `assets/sp6b/`; the T row's
 * cave quarts as measured), item 3 (not needed: D25's `terrain.real` p50 after the levers sits under 1ac9e7b's 10.46 ms,
 * so §8 risk 3's text is pinned unchanged and the Exit evidence records it) and item 2 (the "Received from SP6b" lines
 * of SP7-SP12, after each "Received from SP6a" line, each phrase checked against the spec's §16 bullet: SP7's carries
 * the abyss's lava, SP8b's the crystals or gems and the gothic touch, SP8c's the silence; the "Received from SP6a"
 * lines still hold none of them, the SP6a describe's pin). The master pins II (Task 54) land item 4 in its pre-exit form
 * (the Default receivers' four SP6b entries after SP6a's, each a cut-line item of the spec's §17 with its receiver,
 * checked against item 4's quoted text and §17's arrows; the exit appends "(delivered in SP6b, so nothing moved)" to
 * each item taken and re-pins the line), word SP12's `deriveSeed` memo as delivered (lever 25f took it; §19's R28), and
 * add the describe's last test, which checks from the titles of the tests registered in it that every item of the SP6b
 * spec's §15 as it stands has a test that names it (ruling P52). The exit (Task 59 Step 0, made by Task 58 Step 0 before
 * the exit's CI runs, ruling P61): none of §17's four items was cut, so item 1's contents line reads as built (§15 item 1's
 * quoted text), each "Received from SP6a" item and the user check's flat floor read as delivered or handed on in place,
 * and the Exit and Cut line are §15 item 1's and §17's, the Cut line saying nothing moved; item 4's four receivers each
 * gain "(delivered in SP6b, so nothing moved)", and SP10's "Received from SP6b" line (with the SP6b spec §16's SP10
 * bullet it copies) words the cut-line items as delivered. The SP6a describe's pins of those lines moved here.
 * SP7a (its spec §15.1, §16): §16's amendments land in the commit that makes each true, pinned in the new 'master spec
 * amendments (SP7a §16)' describe, each test title naming its "§16 item n"; a pin of an earlier describe that reads text
 * SP7a rewords moves there with the commit that rewords it. The first commit (Task 1) lands items 1-3 and 13: the split
 * paragraph after SP6's; the SP7a entry (XL; its contents and Deliverable, SP7's "Received from SP6a" and "Received from
 * SP6b" lines kept verbatim until the exit, a "Received from SP8b (moved by SP7a)" line for the springs, its Exit and
 * Cut line in pre-exit form) and the SP7b entry (SP7's "Received from SP5c" line, the MVP line) in place of SP7's; SP8a's,
 * SP8b's (its springs moved to SP7a), SP8c's and SP12's SP7a or SP7b; the critical path, parallelism, visible value, the
 * Default receivers, risk 15 and §2.5's `SubProjectId`; §4.12's fluid ticks, the bench route's flood and R5's row (R5
 * itself stays ungated, `activeFrom` 'SP7b', until the commit that reaches ≤ 0.1; parked at 'SP7c' by SP7b's first
 * commit). The earlier describes' pins of SP7's entry take the new ids in place (`spEntry('SP7a', 'SP7b')` for SP6a's and
 * SP6b's hand-overs, `spEntry('SP7b', 'SP8a')` for SP5c's, now `spEntry('SP7c', 'SP7d')` since the SP7b split,
 * `spEntry('SP6b', 'SP7a')` for SP6b's entry); SP7's header pin and the critical path's moved here. Text SP7a
 * rewords later (§3.7's caching line, §3.8's carvers, §3.9's abyss, rule 4) keeps its pins until the task rewording it.
 * §1 names each SP7a module in its entry, which exists (`SP7A_MODULES`, item 19): the shared fluid rules (Task 2) add
 * its first row, `world/blocks/fluidRules.ts` "(SP7a; also the fluid surface and corner heights)" on the line that
 * names it (rulings P6: the bare file name was already in §1).
 * Task 4 lands item 4's store lines (the plan's Spec correction 10): §2.3's column record (256 ints since SP8b1) with the
 * generated-fluid mask (int 13) and layer (ints 208-231), aux B's `seedSections`, and §2.5's `interface ColumnWriter`
 * with `replaceFluid`, `setGeneratedFluid` and `clearGeneratedFluid`; the SP6a describe's record-line pin moved here.
 * Item 4's bit-6 sentence (§2.2) lands with the settle in D (Task 16).
 * T's aquifer step (Task 13) lands item 6 (§3.7's caching line, moved here from the SP6a describe), item 5's aquifer
 * clause of §3.8's CARVABLE sentence (moved from the SP6a describe; Task 15 re-pins it for "under lakes"), item 7's §3.9
 * as built but the Borders paragraph (Task 16's), with its parameters cross-checked against `DEFAULTS.aquifer` (the SP6b
 * describe's pin of the abyss's water and lava sentence moved here), and item 16's U2 count, 208 (the schema's count
 * moved from the SP6b describe, which keeps its 193 as its record); the SP6b describe's code checks of rule 4's "As
 * built" paragraph moved here as a code-only test of the terrain stage 6 and `GENERATOR_VERSION` 10 (rulings P25).
 * DT2's `aquiferProbe` and the `sp7a.aquifer.points` golden (Task 14) land item 16's DT2 part (§6.4's DT2 row: `probeBulk`
 * with barriers, `aquiferProbe`; the SP6b describe's pin of the row's end moved here) and item 19's `sp7aGoldens.ts`
 * (§1's metrics entry, an `SP7A_MODULES` row, and "Banned APIs", which must equal `DET_FILES`; the SP6b describe's pins
 * of that list's end moved here).
 * The lake roof (Task 15, D24) lands item 5's §3.6 and §3.8 text: §2.4's `wetMask` sentence (1 inside a lake mask), §3.6's
 * paragraph as "the lake roof" (caves open under the sea and rivers; every lake position has wet′ = 1), the `col` line's
 * parenthesis, §3.8's "under lakes" (the CARVABLE sentence's pin re-pinned) and §6.4's U2 clause for
 * `caves.limits.waterDepth` on its bounded lake witness (rulings P13, P14); the SP6a describe's pins of that text moved
 * here.
 * The settle in D (Task 16) lands item 4's bit-6 sentence (§2.2), item 7's Borders paragraph (§3.9; T's seed sections,
 * D's cross-column seeds), item 9's D order (§3.12: step 2 settle, step 5 on settled output; the decorate stage 2) and
 * item 10 (§3.14's radius argument, the caps 12 and 14, the seeds, `FLUID_MODE`, the two fixed points merged with lava
 * winning, the abyss, the least fixed point, the budget as a target; §3.16's and §9's settle rows), and the Region
 * cache paragraph's format 5 (rulings P1).
 * The settle reference (Task 17) lands item 16's DT1 part (§6.4's DT1 row: `settleReference` over the three settle
 * windows, `settleIsolated`, `DT1.light` on the first settle window) and item 19's test entry ("(SP7a: the settle
 * reference in harness/refs.ts", an `SP7A_MODULES` row; Task 22 adds the caves metric to the same parenthesis).
 * The water springs (Task 19) land item 9's springs sentence (§3.12's cave decoration line: springs placed by T, lava
 * lakes D step 1's; the steps line and D's step 1 say so), item 19's `gen/fluids/` line (`aquifer.ts springs.ts
 * settle.ts solidAt.ts (SP7a)`, four `SP7A_MODULES` rows) and item 16's U2 count, 210 (the mountain witness's clause);
 * the terrain stage's params gain 'springs'. The island-edge springs (Task 20) move the U2 count to 211 (the island
 * witness's clause; no `springs.island.minFall`, Task 20's Spec correction). The lava springs (Task 21) move it to 213
 * (the abyss witness's clause).
 * The metrics after the settle reference (Task 22) land item 16's A1, A3 and A4 rows in pre-tuning form (populations on
 * the caves regions' interiors after settle, per group; A1's connectivity through tagged non-solid and fluid voxels at
 * y ≤ 62; A3's second part from aquifer cells, `THRESHOLDS.A3.aquiferLavaAbove10` gated from SP7a), C7's `waterWall`
 * read after settle over truncated fronts with a dry target (abyss stops until Task 27n withdrew them, rulings R23), §6.5's A3 line and item 19's test entry
 * ("A1-A5 in metrics/caves.metric.ts", an `SP7A_MODULES` row). A2 by origin (Task 23) lands item 16's A2 row in
 * pre-tuning form (the fluid voxels the settle's rules would change in one application, counting the unsettled, over
 * all fluid voxels / the unsettled share outside the water/lava contacts; by origin and per km², the contacts apart).
 * The springs and their falls (Task 24) land item 16's new A5 row in pre-tuning form (each part per group over the
 * group's own regions, Spec correction 11; `springsTruncated` over bit 6 outside the water/lava contacts, Spec
 * correction 19; `THRESHOLDS.A5.abyssWater` gated from SP7a) and its F1-F3 "SP7b" (their `THRESHOLDS` rows inactive
 * until SP7b starts, with the rows' bounds).
 * D31's checkpoint (Task 26) lands item 17's T gate line in §7 and SP7a's exit per Point 4 (`terrain.real` ≤ 13 / 20 ms,
 * `terrain.islands` ≤ 14.5 / 26.5 ms; `aquifer.column` ≤ 1.0 / 2.5 ms, `AQUIFER_P50_MAX_MS` and `AQUIFER_P99_MAX_MS`,
 * which the bench measures in `BENCH_ROWS`); the SP6a describe's T gate pin keeps its own prefix of the row.
 * Rule 4's under-water branches (Task 29) land item 8: §3.11's rule 4 line as built (the two branches at
 * `root.rules[2].rules[1]` and `[2]`; the SP6b describe's "SP7, with aquifers" pin moved here, the plan's Spec
 * correction 2) and the "As built by SP7a" paragraph (the terrain stage 6, `GENERATOR_VERSION` 10, the water-gated
 * fast-path class, the GV9 trees' migration), pinned beside the code-only test of the stage and the version.
 * U2's full-tier audit (Task 30) words item 16's U2 row as built: one SP7a clause (the aquifer leaves on bounded aquifer
 * witnesses, the springs' on mountain, island and abyss witnesses; 213 leaves) in place of the four the leaf groups
 * appended (208, 210, 211, 213).
 * The tuning (Task 31) lands item 16's A1-A5 and A2 rows at their bounds, each cross-checked against `THRESHOLDS` (A1-A4
 * on every tier; A5's `waterfalls`, `islandFalls` and `springsTruncated` on quick and full, `lavaFalls` and `borderRatio`
 * recorded until the user's bound), and §1's test entry naming `metrics/waterfalls.metric.ts` (an `SP7A_MODULES` row).
 * The user's round-2 decisions (Task 31c, the SP7a spec's rulings R24) reword the A5 row (`lavaFalls` at ≥ 0.6 on every
 * tier, `borderRatio` only in a group holding ≥ 50 springs, on full) and the C7 row (`waterWall` recorded in SP7a, its
 * `THRESHOLDS` row SP7b's), and amend the C9 row (openings onto untagged air holding no fluid), the T4 row (the pre-cave
 * sea bed) and B5's third part (recorded on T), each cross-checked against `THRESHOLDS`.
 * The X-ray's fluid tint (Task 40, D13) lands item 11's X-ray word (§4.4: `fluid` in bits 11-12, the merge key with it;
 * the SP6b describe's pin of the word's end moved here) and item 16's R1 part (§6.4's R1 row: `xrayFluid`, gated from
 * SP7a; the SP6b describe's pin of the threshold cell's end moved here), each cross-checked against `PACK_LAYOUT` and
 * `THRESHOLDS`.
 * The slice's aquifer fluid (Task 41, D13) lands item 15 (§5.5: the slice's "aquifer level and status" field and the
 * probe's "aquifer cell / level / status" → SP10, the caves field's aquifer fluid and hover SP7a's).
 * The master pins I (Task 48) land item 2 (the "Received from SP7a" lines of SP7b-SP12, each after its entry's last
 * "Received from" line, each phrase checked against the spec's §17 bullet: SP7b's carries `C7.waterWall`'s final
 * definition and bound with the user's verdict on the fronts, R5's gate and its lever, and policy B; SP11's says the
 * per-section sort was not needed, by Task 47's §6.6 check; item 1's SP7b pin moves past the new line), item 17 (§7's
 * "Measured in SP7a" line: `terrain.real`, `terrain.islands`, `aquifer.column`, `decorate.column` with its visits,
 * `light.column.lava` and `mesh.section`, which `BENCH_ROWS` measures, each with its measured value and the bench's
 * gates, and the water segment read from `assets/sp7a/`'s gated Chrome file and its Firefox file, its gates
 * cross-checked against THRESHOLDS) and item 18 (§8 risk 3 not needed: `terrain.real`'s p50 after Tasks 27-28's levers
 * sits within 0.5 ms of SP6b's 9.89 ms, rulings P51, so its text is pinned unchanged and the Exit evidence records it;
 * risk 10 gains the caps 12 / 14 and the A2 readings, policy B SP7b's).
 * The master pins II (Task 49) land item 3's Default receivers in pre-exit form (§18's four cut-line items after "SP7a
 * vertex waves → SP11", each receiver read from the spec's §18; Task 56 Step 0 words each taken item as delivered) and
 * the describe's last test, which checks that every item of the spec's §16 has a test naming it (SP6b's pattern).
 * The master at the exit (Task 56 Step 0, before Task 54's CI runs, rulings P49): none of §18's four items was cut, so
 * item 1's SP7a entry reads as built (its contents; each "Received from SP6a" and "Received from SP6b" item followed by
 * its outcome in place, "→ SP10" for the slice's aquifer level and status field and the crosshair probe, "not needed"
 * for the level-field rule, "→ SP9" for `surfaceEst3` caching, the bench's flood scenario "→ SP7b"; the "Received from
 * SP8b (moved by SP7a)" line as delivered; the Exit as the spec §19; the Cut line §18's wording, saying nothing moved),
 * item 3's four receivers each read "(delivered in SP7a, so nothing moved)", and SP7b's "Received from SP7a" line names
 * R5's population since rulings R27 item 3 (the flooded caves' ceiling tops, 70-73 % of R5's top quads, spec §6.5).
 * Its follow-up (Task 56 Step 2, after Task 55e; the user's ruling R29): the Exit's CI clause reads ≤ 7 min 30 s on the
 * last two cold runs, as §19, §14 and D35 record the ruling; SP7b's "Received from SP7a" line (and the spec's §17
 * bullet) ends with the return to 6 min 0 s as a CI work item at its start, as SP6a handed its own to SP6b (SP6a R23);
 * and the contents line reads "caves open under the sea and rivers while lakes stay sealed by the lake roof".
 * SP7b (its spec §15.1, §16): §16's amendments land in the commit that makes each true, pinned in the new 'master spec
 * amendments (SP7b §16)' describe, each test title naming its "SP7b spec §16 item n" (the spec's sign, so the SP7a
 * describe's "§16 item n" titles are not counted for SP7b). A pin of an earlier describe that reads text SP7b rewords is
 * rewritten in place, not moved (the SP7b plan's Spec correction 10): the SP7a describe keeps a test per SP7a item. The
 * first commit (Task 1) splits SP7b into SP7b, SP7c and SP7d and lands items 1-6 and 20 with the renames the split
 * makes true at once: the split paragraph after SP7's; SP7b's entry rewritten in pre-exit form (its received line a
 * summary of R5, coastFancy with M:1993's shape sentence, the `riverMouth` link and the CI work item; the Exit as the
 * spec §19, the Cut line worded at the exit); SP7c's entry, the sim's (SP7a's SP7b contents with the SP7b setting, the
 * "Received from SP5c" line, the sim's items of SP7a's "Received from SP7a" line, a "Received from SP7b" line with the
 * user's decisions on finite water, the Exit, the Cut line and the MVP line); SP7d's entry (`C7.waterWall`, wallFront5,
 * the coast's fill, a `GENERATOR_VERSION` bump); §2.5's union; §6.4's F1-F3, C7 and A2 rows; §4.11's heading and
 * §4.12's "(SP7c)" (item 9); §3.14's reactions (item 12's first sentence); the bench route's "SP7c the flood (L15)"
 * (item 13's first part, worded to survive Task 28's LR clause, rulings P5); §8's risks 10 and 15 and the new risk 16
 * (item 14); the Default receivers' and SP12's SP7c and SP7d (item 15); SP7a's two hand-offs from SP6a amended in place
 * (item 16); SP8a, the parallelism line and the visible value, the critical path unchanged (item 20). Every
 * `spEntry('SP7b', 'SP8a')` became `spEntry('SP7b', 'SP7c')`, or `spEntry('SP7c', 'SP7d')` / `spEntry('SP7d', 'SP8a')`
 * where the line moved; the SP7a describe's "Received from SP7a" test checks SP7a §17's SP7b phrases against the union
 * of the three entries' received lines. `SP7B_MODULES` and its test arrive with the first SP7b module (Task 9: §1's
 * `gen/fluids/` line gains `reveal.ts (SP7b)`, its first row, and the SP7a describe's pin of that line is rewritten in
 * place). Task 31 adds the test entry's `SP7B_MODULES` rows and §1's `sim/fluidSim.ts (SP7c)` (item 17); the
 * coastFancy wording as SP7b measured it, in §10 and as a dated note under the SP7a spec's §17 (item 18; item 2's
 * assertion rewritten in place, rulings P50); §7's "Measured in SP7b" line, cross-checked against SP7b Task 27's recorded baselines (64cffe0d),
 * the committed bench files and the gate constants (item 19); the pre-exit form of items 11, 15 and 21 (rulings P55;
 * Task 39 Step 0 re-pins items 2, 7, 11, 15 and 21 on the exit wording); and the completeness test over §16's 21
 * items, the describe's last. The exit (Task 39 Step 0, its own commit before Task 38's measured CI runs): SP7b's entry
 * as built (the contents with the CI work item's levers named by the Exit evidence and the dropped stretch said once;
 * the Exit summarising §19; the Cut line §18's four items, none taken, its receivers checked against §18), D18's spill
 * clause as D31 ended (dropped: "standing water and its spills are never animated"), F4's row with no spill part, the
 * Default receivers' four SP7b entries "(delivered in SP7b, so nothing moved)" after SP7c's (read form-agnostically:
 * every "SP7b … →" entry is one of the four), and the "Received from SP7b" lines of SP8a, SP8b, SP8c and SP11 (SP11's
 * with the occluder-tables note and the pre-SP7b opaque-mesh T-junction crack, rulings R42 T5), SP7c's line gaining
 * R5's margin and the dropped stretch's note (rulings R39) and SP7d's new line with R5's margin; the pre-exit test is
 * replaced by the exit tests of items 11 and 21. Task 39 Step 2 follows it after Task 38's CI at the exit: SP7c's line
 * gains the CI reduction SP7b owes (the user's ruling R46: cold 6:36 / 6:00 accepted as met at the line), checked
 * against the SP7b spec's "CI at the exit (Task 38)" and §17; the Exit names §19's production check; SP8a's line
 * reads "must follow" (rulings R45).
 * SP7c (its spec §15.1, §16): §16's amendments land in the commit that makes each true, pinned in the new 'master spec
 * amendments (SP7c §16)' describe, each test title naming its "SP7c spec §16 item n". A pin of an earlier describe that
 * reads text SP7c rewords is rewritten in place, not moved (the SP7b describe keeps one test per SP7b item). The first
 * commit (Task 1) splits SP7c into SP7c (the water moves when you touch it) and SP7e (lava and the tools meet the water)
 * and lands items 1-6, 13 and 22: the split paragraph after SP7b's; SP7c's entry rewritten (its spec, the contents, the
 * extended deliverable, the received lines holding the clauses §20 lands in SP7c, the Exit, §18's Cut line, no MVP line);
 * SP7e's entry after SP7d's (SP5c's "Received from SP5c" line moved verbatim, the clauses §20 hands to SP7e, the Cut
 * line and the MVP line); SP7d's reset note; §2.5's union; the parallelism line and the visible value, the critical path
 * unchanged; the renames to SP7e (§3.14's and A2's reactions, risk 15, the Default receivers, SP12's line, the unit-test
 * list's fluid rules). Each clause of M:2013-2014 goes to SP7c's line, SP7e's or both by the plan's clause rule
 * (`M2013_CLAUSES`, `M2014_CLAUSES`, transcribed at f0806aa2). Every `spEntry('SP7d', 'SP8a')` became
 * `spEntry('SP7d', 'SP7e')` or `spEntry('SP7e', 'SP7f')`; the SP7a describe's received-lines union reads four entries;
 * F1-F3's ten parts are parked at 'SP7e' (approval III) and F1's three new parts added parked, so the pins that read
 * their `activeFrom` accept 'SP7c' or 'SP7e'. `SP7C_MODULES` arrives with the first SP7c module (Task 7). The switch-ons
 * (Task 41's Step 0: S1, F1's and F3's parts; S2, F2's, on quick and full but `tickP95Ms`) return every F1-F3 part to
 * 'SP7c' and land item 9's F1, F2, F3 and P1 rows (the rows' parenthesis gaining "SP7c"), so those pins read 'SP7c'.
 * SP7d (its spec §13, §14): the first commit (Task 1) splits SP7d into SP7d (simpler water, lighter measurement) and SP7f
 * (the generated water fronts) and lands §14's items 1-5 and 8, pinned in the new 'master spec amendments (SP7d §14)'
 * describe, each test title naming its "SP7d spec §14 item n": the split paragraph after SP7c's; SP7d's entry rewritten
 * (its spec, the contents, the deliverable, the "Received from SP7c" line keeping the user's remark and the Task 51
 * observations, the Exit); SP7f's entry after SP7e's, SP7d's "Received from SP7a" and "from SP7b" lines and the fronts'
 * sentences of its "Received from SP7c" line moved verbatim with the marker "(moved from SP7d by the SP7d split)" (the
 * remark copied); SP7e's deps and its lava-class sentence; §2.5's union; the parallelism line, the visible value and
 * SP8a's header, the critical path unchanged; SP12's `C7.waterWall` pointer (→ SP7f). Every `spEntry('SP7e', 'SP8a')`
 * became `spEntry('SP7e', 'SP7f')`; SP7d's moved lines are read from SP7f's entry (`spEntry('SP7f', 'SP8a')`) by their
 * marker prefixes; `C7.waterWall`'s `activeFrom` reads 'SP7f' (approval I). §14's completeness test lands with item 10
 * at the exit.
 * SP7f (its spec §16): items 1-6 land with block 2's push (Task 21), items 7-9 at Task 24 with §16's completeness test,
 * pinned in 'master spec amendments (SP7f §16)', each test title naming its "SP7f spec §16 item n". SP7f's entry is as
 * built since Task 24: its header and contents are rewritten, and each of its "Received from" lines keeps its text and
 * ends with its outcome (`SP7F_OUTCOME`), so the earlier describes' pins of those lines add it. SP7e's entry gains a line
 * after SP7d's, so its Exit, Cut line and MVP line sit one line lower.
 * SP7e (its spec §22): the first commit (Task 1) rewrites its entry (header, contents, deliverable, Exit and Cut line; the
 * cap reads 256, also in SP7c's "Received from SP7a" line, and the runtime cap 14 leaves its "Received from SP7c" line),
 * so the earlier describes' pins of those lines are rewritten in place; its documents as built (Task 77) are pinned
 * in the last describe (its own spec's §14 and §24, README, CLAUDE.md and the backlog at Tasks 80 and 56; complete, with the
 * user's words of §24.8 as production-check.json holds them, at Task 59), and what they added to lines
 * that earlier describes pin whole stands in `SP7E_ADDS` and `SP7E_OUTCOME`. Obsidian (Task 29) lands §2.2's palette
 * sentence and `sp7eGoldens.ts` (§1's metrics entry and "Banned APIs", which must equal `DET_FILES`), pinned in 'master
 * spec amendments (SP7e §11)'; the SP7a describe's pins of that list's end moved here.
 * SP8a (its spec §13): the first commit (Task 1a) splits SP8a into SP8a (textures) and SP8d (block shapes), pinned in the
 * last describe, 'master spec amendments (SP8a §13)'. Every `spEntry('SP8c', 'SP9')` became `spEntry('SP8c', 'SP8d')`, and
 * the earlier describes' pins of the shapes' lines read SP8d's entry (`spEntry('SP8d', 'SP9')`). Task 1b lands the other
 * rows of §13's table, pinned there too: the SP5a describe's pins of the provisional boxes and of the doors say SP8d, and
 * the SP7a describe's Fancy row sends the animated texture to SP11. The solid word's bits 30-31 are Task 4's.
 * Its close (complete, the user's word for the merge, production) is pinned in 'SP8a: complete and published (its spec §15)'.
 * SP8b1 (its spec §11): the first commit (Task 1a) splits SP8b into SP8b1 (ores, ice and surface lava lakes), SP8b2 (trees
 * and plants) and SP8b3 (decorated caves), pinned in the last describe, 'master spec amendments (SP8b1 §11)'. Every
 * `spEntry('SP8a', 'SP8b')` became `spEntry('SP8a', 'SP8b1')`, and the earlier describes' pins of SP8b's lines read the
 * part that holds each phrase; the older specs' SP8b bullets keep their name. Task 1b lands the other rows of §11's
 * second table, pinned in that describe too, and gives every line that hands work to SP8b the part that has it now; the
 * earlier describes' pins of those lines moved to their new words.
 * SP8c1 (its spec §12): the first commit (Task 1a) splits SP8c into SP8c1 (effects and ambience), SP8c2 (placed sounds) and
 * SP8c3 (music and sound packs), pinned in the last describe, 'master spec amendments (SP8c1 §12)'. Every
 * `spEntry('SP8b3', 'SP8c')` became `spEntry('SP8b3', 'SP8c1')`, and the earlier describes' pins of SP8c's lines read the
 * part that holds each phrase; the older specs' SP8c bullets keep their name. Task 1b lands the other rows of §12's table,
 * with AU1 to AU4's rows in THRESHOLDS, pinned in that describe too; the earlier describes' pins of those lines (§4.3's
 * caps, §4.18's making, §5.2's Settings, risk 18, "Banned APIs") moved to their new words. The review's fix adds §1's `audio/model/` and
 * `sound/` rows and §5.9's key K, which §12's table does not name.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import { CURRENT_SP, SUB_PROJECTS, type SubProjectId } from '../../src/core/ids';
import {
  CARVER_CACHE_PATHS, CARVER_WINDOW_R, FLUID_SEARCH_LAVA, FLUID_SEARCH_WATER, GENERATOR_VERSION, ISLAND_RUN_MIN_BOTTOM,
  SETTLE_RADIUS, SIM_MAX_UPDATES,
} from '../../src/core/constants';
import { DEFAULTS } from '../../src/core/params/defaults';
import { DEFAULT_SURFACE_RULES } from '../../src/core/params/defaultTrees';
import { STAGES } from '../../src/core/stage/registry';
import * as presetTrees from '../../src/core/params/presetTrees';
import { resolveProfile } from '../../src/core/params/profiles';
import { SCHEMA } from '../../src/core/params/schema';
import { MAX_STEP_EDITS, SUB_BATCH } from '../../src/sim/edits';
import { EVAPORATE_REST_TICKS, EVAPORATE_STEP_TICKS, GATHER_RADIUS, LAVA_SHARE_EIGHTHS, LAVA_STEP_PLACES, LAVA_TICK_MIN } from '../../src/sim/simLimits';
import { CURRENT_PUSH } from '../../src/player/walk';
import { SCHEMA_VERSION } from '../../src/core/params/migrate';
import { TICK_AGE_MAX, TICK_AGE_SHIFT, TICK_LAVA_TURN, TICK_TIMER } from '../../src/persist/diffCodec';
import { WIWORLD_VERSION } from '../../src/persist/wiworld';
import { PIN_MAX } from '../../src/ui/inspector/sliceModel';
import { MAX_HISTORY_EDITS } from '../../src/ui/world/blockHistory';
import { REGISTRY } from '../../src/world/blocks';
import { FLUID_FINITE } from '../../src/world/blocks/fluid';
import { AUX_B_OFFSETS } from '../../src/world/store/aux';
import { COLUMN_TABLE_BYTES, REC_GEN_BLOCK_MASK, REC_GEN_BLOCKS, REC_GEN_FLUID, REC_GEN_FLUID_MASK, REC_REVEAL, RECORD_INTS } from '../../src/world/store/columnTable';
import { PACK_LAYOUT } from '../../src/mesh/packing';
import { RULE_KINDS } from '../../src/gen/surface/rules';
import {
  AQUIFER_P50_MAX_MS, AQUIFER_P99_MAX_MS, BENCH_ROWS, DECORATE_CONTACTS_P99_MAX_MS, ISLANDS_P50_MAX_MS, ISLANDS_P99_MAX_MS, LIGHT_P50_MAX_MS, LIGHT_P99_MAX_MS, MESH_P50_MAX_MS, MESH_P99_MAX_MS,
  PERSIST_FLUSH_P99_MAX_MS, REVEAL_FRAME_P95_MAX_MS, SIM_TICK_P95_MAX_MS, SLICE_BIOME3D_P50_MAX_MS, SLICE_CAVES_P50_MAX_MS, TERRAIN_P50_MAX_MS,
  TERRAIN_P99_MAX_MS,
} from '../bench/gates';
import { floodFigures, revealFigures, type FloodOf, type RevealOf } from '../harness/benchFiles';
import { SEAM_PINS, THRESHOLDS } from '../thresholds';
import { SP_DEPS, STARTED_SPS } from '../harness/sp';
import { DET_FILES } from './rules/banned';
import { BATCH_GROWTH, OPTIMIZE_AT, SHRINK_HEADROOM, SHRINK_IDLE_PUMPS, SHRINK_MIN_SLACK } from '../../src/render/regionBatch';
import { GROWTH } from '../../src/render/regionGrid';
import { discOffsets, KEEP_VOXELS_EXTRA, RING_EXTRA, stageOffsets } from '../../src/engine/rings';
import { WATER_FRAGMENT } from '../../src/render/materials/glsl/water.glsl';
import { SHARDS as FAST_SHARDS } from '../../.github/scripts/fastShards.mjs';
import { SHARDS as METRIC_SHARDS } from '../../.github/scripts/metricShards.mjs';
import { SHARDS as UNIT_SHARDS } from '../../.github/scripts/unitShards.mjs';

/** The bounds cell of §6.4's F4 row. */
const F4_BOUNDS = `0 each; since SP8b1's contact rock, whose seams D's 5 × 5 cannot see, \`arrivalMismatch\` ≤ ${THRESHOLDS.F4!.arrivalMismatch!.max} and \`standingAnimated\` ≤ ${THRESHOLDS.F4!.standingAnimated!.max}, in the biomes group alone (amended by SP8b1) |`;

// Resolved from this file, not the cwd (SP3b spec §7), so the test also runs from another directory.
const MASTER = fileURLToPath(new URL('../../docs/superpowers/specs/2026-09-26-architecture-design.md', import.meta.url));
const text = readFileSync(MASTER, 'utf8');
const API = fileURLToPath(new URL('../../src/world/store/api.ts', import.meta.url));
const METRICS = fileURLToPath(new URL('../../src/metrics/', import.meta.url));
const SURFACE = fileURLToPath(new URL('../../src/gen/surface/', import.meta.url));
const INSPECTOR = fileURLToPath(new URL('../../src/ui/inspector/', import.meta.url));
const ROOT_DIR = fileURLToPath(new URL('../../', import.meta.url));
const SP_TOKEN = /\bSP\d+(?:[a-z]\d*)?\b/g;

/** §10 headers: `**SPx — Title** (size; dependencies …)`, in document order. */
function headers(): Array<{ id: string; paren: string }> {
  const out: Array<{ id: string; paren: string }> = [];
  for (const m of text.matchAll(/^\*\*(SP\d+(?:[a-z]\d*)?) — [^*]+\*\* \(([^)]*)\)/gm)) out.push({ id: m[1]!, paren: m[2]! });
  return out;
}

/** The parts of F1 and F3 that later phases added to SP7c's: SP7f's `restState` (its spec §8.2) and SP7e's (its spec §7.3, §15). */
const LATER_F_PARTS: ReadonlySet<string> = new Set([
  'restState', 'dryRest', 'lavaTickLogDiffs', 'lavaVolumeDrift', 'lavaReturnMismatch', 'lavaRestTicks', 'lavaRestState', 'contactsLeft',
  'lavaIdleTicks', 'lavaIdleDiffEntries', 'lavaTicksOutsideFront',
]);

describe('master spec sub-projects (SP3a §11)', () => {
  test('§2.5 SubProjectId lists SUB_PROJECTS in order', () => {
    const line = text.split('\n').find((l) => l.startsWith('type SubProjectId ='));
    expect(line, 'no `type SubProjectId =` line in the master spec').toBeDefined();
    expect([...line!.matchAll(/'(SP[^']*)'/g)].map((m) => m[1])).toEqual([...SUB_PROJECTS]);
  });

  test('§10 has one header per sub-project, in order, naming every SP_DEPS dependency', () => {
    const hs = headers();
    expect(hs.map((h) => h.id)).toEqual([...SUB_PROJECTS]);
    for (const h of hs) {
      const named = new Set(h.paren.match(SP_TOKEN) ?? []);
      for (const dep of SP_DEPS[h.id as SubProjectId]) expect(named.has(dep), `${h.id} header (${h.paren}) misses ${dep}`).toBe(true);
    }
  });

  test('the table of the remaining sub-projects in parts names every one after SP7, in order', () => {
    const from = text.indexOf('### The remaining sub-projects in parts');
    expect(from, 'the section').toBeGreaterThan(-1);
    const rows = text.slice(from, text.indexOf('\n## ', from)).split('\n').flatMap((l) => /^\| (SP\d+(?:[a-z]\d*)?) \| 1\. /.exec(l)?.[1] ?? []);
    expect(rows).toEqual(SUB_PROJECTS.slice(SUB_PROJECTS.indexOf('SP7f') + 1));
  });

  test('the critical path is a chain of SP_DEPS edges from SP0 to SP12', () => {
    const line = text.split('\n').find((l) => l.startsWith('Critical path: '));
    expect(line, 'no `Critical path:` line in the master spec').toBeDefined();
    const path = line!.slice('Critical path: '.length).replace(/\.$/, '').split(' → ');
    expect(path[0]).toBe('SP0');
    expect(path.at(-1)).toBe('SP12');
    for (let i = 1; i < path.length; i++) {
      const [a, b] = [path[i - 1]!, path[i]!];
      expect(SUB_PROJECTS as readonly string[], `unknown sub-project ${b}`).toContain(b);
      expect(SP_DEPS[b as SubProjectId], `${a} → ${b} is not a dependency`).toContain(a);
    }
  });
});

/** The method names declared in `interface <name> { … }` (up to its first closing brace) of a TypeScript source, comments removed. */
function interfaceMethods(source: string, name: string): string[] {
  const src = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  const start = src.search(new RegExp(`interface ${name} \\{`));
  if (start < 0) return [];
  const body = src.slice(src.indexOf('{', start) + 1, src.indexOf('}', start));
  return [...body.matchAll(/\b([a-zA-Z]\w*)\(/g)].map((m) => m[1]!);
}

describe('master spec amendments (SP3b §14)', () => {
  test.each(['ColumnWriter', 'ColumnView', 'NeighborhoodReader', 'ProtoWriter'])('§2.5 %s names every method of world/store/api.ts', (name) => {
    const api = interfaceMethods(readFileSync(API, 'utf8'), name);
    expect(api.length, `no interface ${name} in api.ts`).toBeGreaterThan(0);
    expect(new Set(interfaceMethods(text, name))).toEqual(new Set(api));
  });

  test('§3.6 default expression states the schema defaults of the density noises and amplitudes', () => {
    const d = DEFAULTS.density;
    const jag = /u = noise2\('jag'\) \/ clampSigma \(λ (\d+), (\d+) oct\)/.exec(text);
    expect(jag, "no `u = noise2('jag') / clampSigma (λ …, … oct)` in §3.6").not.toBeNull();
    expect([Number(jag![1]), Number(jag![2])]).toEqual([d.noises.jag.wavelength, d.noises.jag.octaves]);
    const n3 = /N3 = noise\('overhang'\) λ (\d+), λy (\d+), (\d+) oct, persistence ([\d.]+)/.exec(text);
    expect(n3, "no `N3 = noise('overhang') λ …, λy …, … oct, persistence …` in §3.6").not.toBeNull();
    const o = d.noises.overhang;
    expect(n3!.slice(1).map(Number)).toEqual([o.wavelength, o.wavelength / o.yScale, o.octaves, o.persistence]);
    const det = /detail {4}= noise\('detail'\) λ (\d+), (\d+) oct × amp\(E\) ([\d.]+)-([\d.]+)/.exec(text);
    expect(det, "no `detail = noise('detail') λ …, … oct × amp(E) …-…` in §3.6").not.toBeNull();
    expect(det!.slice(1).map(Number)).toEqual([d.noises.detail.wavelength, d.noises.detail.octaves, d.detailAmpLo, d.detailAmpHi]);
  });
});

describe('master spec amendments (SP3c §12)', () => {
  test('§1\'s metrics/*.ts entry names every golden-digest module of src/metrics', () => {
    const lines = text.split('\n');
    const from = lines.findIndex((l) => /^\s+metrics\/\*\.ts\s/.test(l));
    expect(from, 'no `metrics/*.ts` entry in §1').toBeGreaterThanOrEqual(0);
    const to = lines.findIndex((l, i) => i > from && /^\s+workers\//.test(l));
    const entry = lines.slice(from, to).join(' ');
    const goldens = readdirSync(METRICS).filter((f) => /Goldens\.ts$/.test(f)).sort();
    expect(goldens).toContain('sp3cGoldens.ts');
    for (const f of goldens) expect(entry, `§1's metrics entry misses ${f}`).toContain(f);
  });

  test('"Banned APIs" lists exactly the determinism files of test/arch/rules/banned.ts', () => {
    const line = text.split('\n').find((l) => l.includes('(`DET_FILES` in `test/arch/rules/banned.ts`:'));
    expect(line, 'no `DET_FILES` list in "Banned APIs"').toBeDefined();
    const list = line!.slice(line!.indexOf('(`DET_FILES`'), line!.indexOf('):'));
    expect(new Set([...list.matchAll(/`(metrics\/\w+\.ts)`/g)].map((m) => m[1]))).toEqual(new Set(DET_FILES));
  });
});

/** A §1 module-layout entry: its first line (matching `head`) and the continuation lines indented deeper than it. */
function layoutEntry(head: RegExp): string {
  const lines = text.split('\n');
  const from = lines.findIndex((l) => head.test(l));
  if (from < 0) return '';
  const indent = /^\s*/.exec(lines[from]!)![0].length;
  let to = from + 1;
  while (to < lines.length && /^\s*/.exec(lines[to]!)![0].length > indent && lines[to]!.trim() !== '') to++;
  return lines.slice(from, to).join(' ');
}

/** The column where §1's prose continuations start; lines indented less are list lines. */
const PROSE_INDENT = 32;

/**
 * The file tokens of a §1 entry's list lines (SP4a §14): the head line and its deeper lines indented below the prose
 * column, each up to its first gap of two or more spaces, split on spaces. Prose continuation lines are skipped, so a
 * file named only in a description does not count as listed.
 */
function listTokens(head: RegExp): string[] {
  const lines = text.split('\n');
  const from = lines.findIndex((l) => head.test(l));
  if (from < 0) return [];
  const indent = /^\s*/.exec(lines[from]!)![0].length;
  const out: string[] = [];
  for (let i = from; i < lines.length; i++) {
    const l = lines[i]!;
    const at = /^\s*/.exec(l)![0].length;
    if (i > from && (at <= indent || l.trim() === '')) break;
    if (i > from && at >= PROSE_INDENT) continue;
    out.push(...l.trim().split(/\s{2,}/)[0]!.split(/\s+/));
  }
  return out;
}

/** A number written in the spec, with its Unicode minus. */
const num = (s: string): number => Number(s.replace('−', '-'));

describe('master spec amendments (SP3c §12, Task 19)', () => {
  test('§1\'s gen/surface entry names every module of src/gen/surface', () => {
    const entry = layoutEntry(/^\s+surface\/rules\.ts\s/);
    expect(entry, 'no `surface/rules.ts …` entry under gen/ in §1').not.toBe('');
    const files = readdirSync(SURFACE).filter((f) => f.endsWith('.ts')).sort();
    expect(files).toContain('pass.ts');
    for (const f of files) expect(entry, `§1's gen/surface entry misses ${f}`).toMatch(new RegExp(`(^|[\\s/])${f.replace('.', '\\.')}(\\s|,|;|\\)|$)`));
  });

  test('§1\'s gen/surface entry names source.ts and no defaults.ts (SP3d spec §12: the default rules are data)', () => {
    const entry = layoutEntry(/^\s+surface\/rules\.ts\s/);
    expect(entry).toMatch(/\ssource\.ts\s/);
    expect(entry, "§1's gen/surface entry still names defaults.ts").not.toMatch(/defaults\.ts/);
    expect(existsSync(`${SURFACE}defaults.ts`), 'src/gen/surface/defaults.ts still exists').toBe(false);
  });

  test('§1\'s test/ entry names SP3c\'s test files, which exist', () => {
    const entry = layoutEntry(/^\s+test\/ unit\/ metrics\//);
    expect(entry, 'no `test/ unit/ metrics/ …` entry in §1').not.toBe('');
    const sp3c = /SP3c: ([^)]*)\)/.exec(entry);
    expect(sp3c, "§1's test/ entry has no `SP3c: …` list").not.toBeNull();
    const named = sp3c![1]!.split(/,\s*/).map((f) => f.trim());
    expect(named).toEqual([
      'harness/surfaceFuzz.ts', 'harness/surfaceScatter.ts', 'harness/surfaceScatterWorker.ts', 'metrics/surface.metric.ts',
      'fixtures/sp3c-default-rules.json',
    ]);
    for (const f of named) expect(existsSync(`${ROOT_DIR}test/${f}`), `test/${f} does not exist`).toBe(true);
  });

  test('§2.2 lists the terrain palette in registry order (state ids 3 … 24)', () => {
    const line = text.split('\n').find((l) => l.startsWith('**Terrain palette**'));
    expect(line, 'no `**Terrain palette**` paragraph in §2.2').toBeDefined();
    const list = line!.slice(line!.indexOf('in this order:'), line!.indexOf('.', line!.indexOf('in this order:')));
    const names = [...list.matchAll(/`([a-z_]+)`/g)].map((m) => m[1]);
    const expected = Array.from({ length: 22 }, (_, i) => REGISTRY.typeName(3 + i));
    expect(names).toEqual(expected);
  });

  test('§3.10 and §3.11 state the surface schema defaults they name', () => {
    const s = DEFAULTS.surface;
    const lapse = /`surface\.lapse` \(([\d.]+)\) and its base `surface\.lapseBase` \((\d+)\)/.exec(text);
    expect(lapse, 'no "`surface.lapse` (…) and its base `surface.lapseBase` (…)" in §3.10').not.toBeNull();
    expect([num(lapse![1]!), num(lapse![2]!)]).toEqual([s.lapse, s.lapseBase]);
    const cliff = /`steep ≥ surface\.cliffSteep` \(([\d.]+)\) and yTop ≥ `surface\.cliffMinY` \((\d+)\)/.exec(text);
    expect(cliff, 'no "`steep ≥ surface.cliffSteep` (…) and yTop ≥ `surface.cliffMinY` (…)" in §3.11').not.toBeNull();
    expect([num(cliff![1]!), num(cliff![2]!)]).toEqual([s.cliffSteep, s.cliffMinY]);
    const snow = /`T_eff < surface\.snowline` \((−?[\d.]+)\)/.exec(text);
    expect(snow, 'no "`T_eff < surface.snowline` (…)" in §3.11').not.toBeNull();
    expect(num(snow![1]!)).toBe(s.snowline);
  });

  test('§10\'s SP3c entry names its spec and sets its deliverable, exit and cut line', () => {
    const from = text.indexOf('**SP3c — ');
    expect(from, 'no SP3c header in §10').toBeGreaterThanOrEqual(0);
    const entry = text.slice(from, text.indexOf('\n**SP3d — ', from));
    const spec = /Spec: `([^`]+)`/.exec(entry);
    expect(spec, 'the SP3c header names no spec').not.toBeNull();
    expect(existsSync(`${ROOT_DIR}docs/superpowers/specs/${spec![1]}`), `${spec![1]} does not exist`).toBe(true);
    expect(entry).not.toMatch(/set by the SP3c spec/);
    for (const k of ['Deliverable:', 'Exit:', 'Cut line:']) expect(entry, `SP3c misses **${k}**`).toContain(`**${k}**`);
  });
});

describe('master spec amendments (SP3d §12)', () => {
  test('§1\'s test/ entry names SP3d\'s test files, which exist', () => {
    const entry = layoutEntry(/^\s+test\/ unit\/ metrics\//);
    const sp3d = /SP3d: ([^)]*)\)/.exec(entry);
    expect(sp3d, "§1's test/ entry has no `SP3d: …` list").not.toBeNull();
    const named = sp3d![1]!.split(/,\s*/).map((f) => f.trim());
    expect(named).toEqual(['harness/legacyTrees.ts', 'harness/treeMutator.ts', 'fixtures/preset-v1.json', 'fixtures/expected-v1.json']);
    for (const f of named) expect(existsSync(`${ROOT_DIR}test/${f}`), `test/${f} does not exist`).toBe(true);
  });

  test('§10\'s SP3d entry names its spec and sets its deliverable, exit and cut line', () => {
    const from = text.indexOf('**SP3d — ');
    expect(from, 'no SP3d header in §10').toBeGreaterThanOrEqual(0);
    const to = text.indexOf('\n**SP3e — ', from);
    expect(to, 'no SP3e header after SP3d in §10').toBeGreaterThan(from);
    const entry = text.slice(from, to);
    const spec = /Spec: `([^`]+)`/.exec(entry);
    expect(spec, 'the SP3d header names no spec').not.toBeNull();
    expect(spec![1]).toBe('2026-10-09-sp3d-editable-dag-inspector-design.md');
    expect(existsSync(`${ROOT_DIR}docs/superpowers/specs/${spec![1]}`), `${spec![1]} does not exist`).toBe(true);
    expect(entry).not.toMatch(/set by the SP3d spec/);
    for (const k of ['Deliverable:', 'Exit:', 'Cut line:']) expect(entry, `SP3d misses **${k}**`).toContain(`**${k}**`);
  });

  test('§7\'s inspector slice line names the slice bench rows, which BENCH_ROWS measures; the 256² refinement is SP10\'s', () => {
    const line = text.split('\n').find((l) => l.startsWith('- Inspector slice: '));
    expect(line, 'no `- Inspector slice: …` line in §7').toBeDefined();
    expect(line).not.toMatch(/refined to 256²/);
    expect(line).toMatch(/256² refinement is SP10's/);
    const rows: readonly string[] = BENCH_ROWS;
    for (const row of ['slice.vertical128', 'slice.partWorst', 'slice.horizontal128']) {
      expect(line, `§7's inspector slice line does not name ${row}`).toContain(`\`${row}\``);
      expect(rows, `BENCH_ROWS does not measure ${row}`).toContain(row);
    }
  });

  test('§1\'s ui/inspector entry names every module of src/ui/inspector; the reserved top-level sliceView.ts, probe.ts and jsonEditor.ts are dropped', () => {
    const entry = layoutEntry(/^\s+ui\/inspector\/\*\s/);
    expect(entry, 'no `ui/inspector/* …` entry in §1').not.toBe('');
    const files = readdirSync(INSPECTOR).filter((f) => /\.(ts|css)$/.test(f)).sort();
    expect(files).toContain('sliceView.ts');
    expect([...new Set(entry.match(/\b[A-Za-z]+\.(?:ts|css)\b/g))].sort()).toEqual(files);
    const shell = layoutEntry(/^\s+ui\/shell\.ts\s/);
    expect(shell, 'no `ui/shell.ts …` entry in §1').not.toBe('');
    for (const f of ['sliceView.ts', 'probe.ts', 'jsonEditor.ts']) {
      expect(shell, `§1's ui/shell.ts entry still reserves ${f}`).not.toMatch(new RegExp(`(^|\\s)${f.replace('.', '\\.')}(\\s|$)`));
    }
  });
});

/** A §10 entry: from its header to the next sub-project's header. */
function spEntry(id: SubProjectId, next: SubProjectId): string {
  const from = text.indexOf(`**${id} — `);
  expect(from, `no ${id} header in §10`).toBeGreaterThanOrEqual(0);
  const to = text.indexOf(`\n**${next} — `, from);
  expect(to, `no ${next} header after ${id} in §10`).toBeGreaterThan(from);
  return text.slice(from, to);
}

/** SP7f's entry: what became of each "Received from" line, at the line's end (the SP7f spec §16 item 7; Task 24). */
const SP7F_OUTCOME = {
  SP7a: ' (Delivered: `C7.waterWall` max 0, read on the rule itself; `wallFront5` runs on to y 46; amended by SP7f.)',
  SP7b: ' (Delivered: R5 reads 0.2809 on quick and 0.2952 on full, its bound 0.30 unchanged; the distance limit is gone from both fluids, which is the same as resetting it at each fall; `floodedCeiling2` runs on to y −45; amended by SP7f.)',
  SP7c: ' (Delivered: no limit in the settle or at runtime; saved ticks are kept on every open, not dropped, the SP7f spec §9; amended by SP7f.)',
  SP7d: ' (Delivered: the limit gone for these spills too; saved ticks are kept on every open, not dropped, the SP7f spec §9; SP7d\'s milestone pass took the place of the one at this SP\'s start; the leg run\'s paths and the barrier\'s first reading, the SP7f spec §17; the module comments corrected; option C not taken, in `docs/backlog.md`; amended by SP7f.)',
} as const;

/** SP7e's entry: what became of each "Received from" line, at the line's end (the SP7e spec §22). */
const SP7E_OUTCOME = {
  SP5c: ' (Delivered: tools wake fluid as a click does, only where fluid is near, and their undo accepts what it moved, the SP7e spec §6.1-§6.3; the ghost draws fluids, §13; amended by SP7e.)',
  SP7a: ' (Delivered: the SP7e spec §6, §8, §10, §13; a pasted waterfall runs until its water is spent; amended by SP7e.)',
  SP7b: ' (Delivered, with three changes: lava has a rule of its own, thicker than water\'s model; resting layers of 1/8 and 2/8 dry instead of staying; the "lagos como Minecraft" option is in `docs/backlog.md`. No distance cap applies at runtime since SP7f. The SP7e spec §7, §9, §10; amended by SP7e.)',
  SP7c: ' (Delivered: a lava pool\'s class walks standing lava alone, by size and footprint; the generated contacts turn to rock from a touch, and `A2.contacts` stays recorded, its bound SP8b1\'s; pasted springs are finite; thin water dries; the scheduling lever is `wake.ts`; "lagos como Minecraft" is in `docs/backlog.md`; finite water keeps its flat tops. The SP7e spec §6-§10; amended by SP7e.)',
  SP7d: ' (Delivered: one classifier for both fluids; the lever; the film dries by itself and `GATHER_RADIUS` is 4, the other two candidates not taken, the SP7e spec §7.5; amended by SP7e.)',
  SP7f: ' (Delivered: the local rule, the upstream walk and the waking set take the fluid as a parameter; no cap at runtime for lava; on lava bit 6 written by the sim is the opposite of the generated byte\'s, the SP7e spec §9.5; amended by SP7e.)',
} as const;

/** What SP8b1 adds to §6.4's A2 row, after SP7e's clause (its spec §6). */
const SP8B1_A2 = '; SP8b1 (its spec §6): `contacts`, redefined, the lava voxels that touch water in D\'s output, over three windows, gated 0 on quick and full (the old count, of bit 6\'s marks, stays in `.out` as `contactMarks`) (amended by SP8b1)';

/** What SP8b1 adds to §6.4's F1 row, after SP7e's clause (its spec §6). */
const SP8B1_F1 = '; SP8b1 (its spec §6): the wake of `restState` counts a write as a fault only where the generated byte was already `referenceDecorate`\'s (the whole region in rounds with the contacts, by its sparse form `wholeDecorate`), its bound unchanged; its `default` site makes a written list of edits, which leaves out the one that meets SP7f §7.2\'s known limit (amended by SP8b1)';

/** What SP7e added to lines of the master that older describes pin whole (its spec §22). */
const SP7E_ADDS = {
  d18: ' Since SP7e a paste, a cut, a move and their undo wake the fluid around them as a click does, and lava moves as well as water (amended by SP7e, its spec §6.1, §9).',
  bit6: '; in a byte the sim wrote, "endless here, though generated as small" (SP7f; on lava, whose contacts carry the bit, the sim writes the opposite of the generated byte\'s; amended by SP7e, its spec §9.5)',
  bit7: '; since SP7e set on small lava too, and read by the walk for the push of a current (amended by SP7e, its spec §8, §9.5)',
  move: ' A source cell whose generated value holds a fluid is left dry instead, but for a spring\'s own voxel, and for standing lava that touches an endless pool, whose source comes back in the same edit; a cut and a paste of air follow the same rule (amended by SP7e, its spec §6.4). The undo or redo of a tool\'s step accepts what the fluids did in its cells since (a fluid that came, went or changed level, a torch washed away, rock made by a reaction) and writes the stored values back; a block changed by hand refuses the whole step (but for stone, cobblestone or obsidian put by hand where the step left air or fluid, which reads as a reaction\'s). A click\'s step keeps the exact comparison (amended by SP7e, its spec §6.3).',
  step2: '(SP7c; paste, cut and move too since SP7e, and only where fluid is near, §4.11)',
  exit: ' Complete on 2026-12-28, after the merge, production and the user\'s check in Firefox (its §24.8).',
  cutLine: ' None was taken: all three shipped.',
  a2: '; SP7e (its spec §9.1, §15): `permanenceLava`, the generated lava voxels, standing and flowing, whose runtime class is not the reference\'s by R-A′ or is missing, gated 0 on quick in the biomes group and on full in every group; `contacts` recorded until SP8b1',
  f1: '; SP7e (its spec §7.3, §15; `lavaSim.metric.ts`, drying off in every part above): `dryRest`, the resting water of 1/8 or 2/8 that could dry and did not, over twelve small basins, with the wide lake\'s rim on full; and over the fixtures with lava (`LAVA_FIXTURES`) `lavaTickLogDiffs`, the write logs of two runs, `lavaVolumeDrift`, the volume of small water and small lava with all that left it counted, `lavaReturnMismatch`, what a break and its plug, a cut, and a wall opened and closed leave changed (bit 6 aside), `lavaRestState`, endless lava stopped short or with no source, `lavaRestTicks`, the most ticks to rest, and `contactsLeft`, the lava at rest in a touched group that could still react with water',
  f3: '; SP7e (its spec §15): `lavaIdleTicks` and `lavaIdleDiffEntries`, the ticks with an update and the entries written in 2,000 ticks with no edit over generated lava and its contacts, a dry paste and an older save\'s thin water and lava; `lavaTicksOutsideFront`, the voxels scheduled outside what two lava fronts may wake',
  apply: 'dropped only by a terrain Apply, when it starts',
  heap: '**Scheduled ticks** sit in a heap keyed by `(dueTick, asked step, cz, cx, column-local voxel index)`, a total order, so ties between columns are deterministic, and are deduplicated with a Map. The asked step is the step a tick first asked for before a full step put it off: the oldest goes first, a tick never put off goes last (amended by SP7e, its spec §9.7).',
  cap: 'a per-tick update count cap of 256 (`SIM_MAX_UPDATES`, for water and lava together; SP7c lowered it by measurement until the worst flood\'s tick p95 ≤ 4 ms), with overflow deferred, so the biggest floods move slower than 4 blocks/s and the HUD shows \'+n deferred\'',
} as const;

describe('master spec amendments (SP3d §12, exit)', () => {
  test('§10\'s SP10 entry hands over only what SP3d did not deliver', () => {
    const entry = spEntry('SP10', 'SP11');
    expect(entry).not.toMatch(/inspector mutes and pins;/);
    expect(entry).toContain('inspector mutes and pins delivered by SP3d');
    expect(entry).toContain('JSON editors with validation of placed features and structure sets/pools (the density and surface-rule editors are delivered by SP3d)');
    expect(entry).not.toMatch(/inspector slice ≤ 300 ms at 128²/);
    expect(entry).toContain('inspector slice 256² refinement (128² ≤ 300 ms delivered by SP3d)');
  });

  test('the pins were built, so SP3d\'s cut line was not taken and nothing moved to SP10', () => {
    expect(PIN_MAX).toBe(3);
    const cut = spEntry('SP3d', 'SP3e').split('\n').find((l) => l.startsWith('- **Cut line:**'));
    expect(cut, 'SP3d has no cut line').toBeDefined();
    expect(cut).toMatch(/^- \*\*Cut line:\*\* inspector pins \(→ SP10\)\. It was not taken: /);
    expect(text).toContain('SP3d inspector pins → SP10 (delivered in SP3d, so nothing moved)');
    const pins = text.split('\n').find((l) => l.startsWith('  - A mute toggle per tap (SP3d)'));
    expect(pins, 'no `- A mute toggle per tap (SP3d) …` line in §5.5').toBeDefined();
    expect(pins).toContain(`up to ${PIN_MAX} pinned slices side by side`);
    expect(pins).not.toMatch(/else SP10/);
  });
});

describe('master spec amendments (SP3e §11, §13)', () => {
  test('§10\'s SP3e entry names its spec and sets its deliverable, exit and cut line', () => {
    const entry = spEntry('SP3e', 'SP4a');
    const spec = /Spec: `([^`]+)`/.exec(entry);
    expect(spec, 'the SP3e header names no spec').not.toBeNull();
    expect(spec![1]).toBe('2026-10-16-sp3e-draft-presets-design.md');
    expect(existsSync(`${ROOT_DIR}docs/superpowers/specs/${spec![1]}`), `${spec![1]} does not exist`).toBe(true);
    expect(entry).not.toMatch(/set by the SP3e spec/);
    for (const k of ['Deliverable:', 'Exit:', 'Cut line:']) expect(entry, `SP3e misses **${k}**`).toContain(`**${k}**`);
    expect(entry).toContain('- **Exit:** as the SP3e spec §10.');
    expect(entry.split('\n').find((l) => l.startsWith('- **Cut line:**'))).toMatch(/^- \*\*Cut line:\*\* the islands' own surface branch \(→ SP12\)/);
    expect(entry, 'island-edge springs stay with SP8b').toContain('island-edge springs stay with SP8b');
  });

  test('§1\'s gen/column entry names islands.ts (the island cluster mask), which exists', () => {
    const entry = layoutEntry(/^\s+column\/climate\.ts\s/);
    expect(entry, 'no `column/climate.ts …` entry under gen/ in §1').not.toBe('');
    expect(entry).toMatch(/\sislands\.ts(\s|$)/);
    expect(existsSync(`${ROOT_DIR}src/gen/column/islands.ts`), 'src/gen/column/islands.ts does not exist').toBe(true);
  });

  test('§6.4\'s U2 row states SP3e\'s islands base and leaf count (73) and §3.6 sends the islands term to the SP3e spec §3', () => {
    const u2 = text.split('\n').find((l) => l.startsWith('| U2 |'));
    expect(u2, 'no U2 row in §6.4').toBeDefined();
    // SP3e's count stays as history; the schema's count is pinned in the SP6a describe (SP6a amends the row).
    expect(u2).toContain('the islands leaves are decided on a floating_islands island column; U2 covers 73 leaves (amended by SP3e)');
    expect(text).toContain('- `islands` is `−1e6` except in the floating_islands preset (SP3e) (SP3e spec §3).');
  });

  test('§6.4\'s Z1-Z3 rows state SP3e\'s definitions; THRESHOLDS records them from SP3e and gates them from SP12 (quick, full)', () => {
    const tail = 'recorded on every tier from SP3e, rows activeFrom SP12 gated on the quick and full tiers (amended by SP3e)';
    const defs: Record<'Z1' | 'Z2' | 'Z3', string> = {
      Z1: 'SP3e: amplified: among land positions (worldSurfaceWG = oceanFloorWG, top = the highest solid voxel) of uniform chunk columns in ±1024 chunks, the share with ≥ 2 solid → air transitions within 30 blocks below the top / the p99 of those tops',
      Z2: 'SP3e: archipelago: the share of cells with offset0 < 63 on a step-64 raster centred on (0, 0) / 4-connected land components of ≥ 1 km² (border-clipped areas counted) per 100 km² of raster',
      Z3: 'SP3e: floating_islands: positions holding a solid run whose bottom voxel is at y ≥ 181, over uniform columns in [−4096, 4096)² / the share of those positions whose highest such run\'s top is grass_block',
    };
    const parts: Record<'Z1' | 'Z2' | 'Z3', readonly string[]> = {
      Z1: ['overhangs', 'p99Top'], Z2: ['oceanShare', 'islandsPer100km2'], Z3: ['islandColumns', 'grassTops'],
    };
    for (const id of ['Z1', 'Z2', 'Z3'] as const) {
      const row = text.split('\n').find((l) => l.startsWith(`| ${id} |`));
      expect(row, `no ${id} row in §6.4`).toBeDefined();
      expect(row).toContain(`${defs[id]}; ${tail}`);
      expect(Object.keys(THRESHOLDS[id] ?? {})).toEqual(parts[id]);
      for (const part of parts[id]) {
        expect(THRESHOLDS[id]![part], `${id}.${part}`).toMatchObject({ activeFrom: 'SP12', tiers: ['quick', 'full'] });
      }
    }
    expect([THRESHOLDS.Z1?.overhangs?.min, THRESHOLDS.Z1?.p99Top?.min]).toEqual([0.08, 250]);
    expect([THRESHOLDS.Z2?.oceanShare?.min, THRESHOLDS.Z2?.oceanShare?.max, THRESHOLDS.Z2?.islandsPer100km2?.min]).toEqual([0.6, 0.75, 20]);
    expect([THRESHOLDS.Z3?.islandColumns?.min, THRESHOLDS.Z3?.grassTops?.min]).toEqual([0.03, 0.9]);
  });

  test('§6.4\'s B1 row states archipelago\'s own parts and floor, its DT2 row the presets\' parts (DT2.presets)', () => {
    const b1 = text.split('\n').find((l) => l.startsWith('| B1 |'));
    expect(b1, 'no B1 row in §6.4').toBeDefined();
    const floor = THRESHOLDS.B1?.minShareArchipelago?.min;
    expect(floor).toBe(0.0025);
    expect(b1).toContain(`per profile: archipelago's ocean family 55-80 % with its own parts (\`B1.presets\`; its minShare floor is ${floor! * 100} %`);
    expect(b1).toContain('amplified and floating_islands share the default\'s B1 inputs (amended by SP3e)');
    const ocean = THRESHOLDS.B1?.oceanFamilyArchipelago;
    expect([ocean?.min, ocean?.max]).toEqual([0.55, 0.8]);
    const dt2 = text.split('\n').find((l) => l.startsWith('| DT2 |'));
    expect(dt2, 'no DT2 row in §6.4').toBeDefined();
    expect(dt2).toContain('SP3e: the four exactness parts, non-finite values, heightmaps and feature-column searches on the presets (`DT2.presets`) (amended by SP3e)');
    const parts = Object.keys(THRESHOLDS.DT2 ?? {}).filter((k) => k.startsWith('preset'));
    expect(parts).toEqual([
      'presetProbeBulk', 'presetCompiledReference', 'presetSurfaceProbeBulk', 'presetSurfaceReference', 'presetNonFinite',
      'presetHeightmaps', 'presetNoFeatureColumn',
    ]);
  });

  test('§1\'s core/params entry names presetTrees.ts (the preset trees), which exists', () => {
    const entry = layoutEntry(/^\s+params\/defaultTrees\.ts\s/);
    expect(entry, 'no `params/defaultTrees.ts …` entry under core/ in §1').not.toBe('');
    expect(entry).toMatch(/\spresetTrees\.ts(\s|$)/);
    expect(existsSync(`${ROOT_DIR}src/core/params/presetTrees.ts`), 'src/core/params/presetTrees.ts does not exist').toBe(true);
  });

  test('§1\'s metrics entry and "Banned APIs" name sp3eGoldens.ts (the preset window search), which exists', () => {
    const entry = layoutEntry(/^\s+metrics\/\*\.ts\s/);
    expect(entry, 'no `metrics/*.ts …` entry in §1').not.toBe('');
    expect(entry).toMatch(/SP3e: sp3eGoldens\.ts\b/);
    expect(existsSync(`${ROOT_DIR}src/metrics/sp3eGoldens.ts`), 'src/metrics/sp3eGoldens.ts does not exist').toBe(true);
    expect(DET_FILES.has('metrics/sp3eGoldens.ts')).toBe(true);
    const line = text.split('\n').find((l) => l.includes('(`DET_FILES` in `test/arch/rules/banned.ts`:'));
    expect(line).toContain('`metrics/sp3eGoldens.ts`');
    // The "amended by" list's pin moved to the SP6a describe, which extends it.
  });

  test('§1\'s metrics entry and "Banned APIs" name pointDigest.ts (the column-point digest), which exists', () => {
    const entry = layoutEntry(/^\s+metrics\/\*\.ts\s/);
    expect(entry).toMatch(/SP3e: sp3eGoldens\.ts\b[^)]*\bpointDigest\.ts\b/);
    expect(existsSync(`${ROOT_DIR}src/metrics/pointDigest.ts`), 'src/metrics/pointDigest.ts does not exist').toBe(true);
    expect(DET_FILES.has('metrics/pointDigest.ts')).toBe(true);
    const line = text.split('\n').find((l) => l.includes('(`DET_FILES` in `test/arch/rules/banned.ts`:'));
    expect(line).toContain('`metrics/pointDigest.ts`');
  });

  test('§1\'s test/ entry names SP3e\'s test files in their own parentheses, which exist', () => {
    const entry = layoutEntry(/^\s+test\/ unit\/ metrics\//);
    const sp3e = /\(SP3e: ([^)]*)\)/.exec(entry);
    expect(sp3e, "§1's test/ entry has no `(SP3e: …)` list").not.toBeNull();
    const named = sp3e![1]!.split(/,\s*/).map((f) => f.trim());
    expect(named).toEqual([
      'metrics/presets.metric.ts', 'harness/terrainScatter.ts', 'harness/dt2.ts', 'harness/surfaceAnalysis.ts',
      'harness/heightmaps.ts', 'harness/zMetrics.ts', 'unit/goldens.sp3e.test.ts',
    ]);
    for (const f of named) expect(existsSync(`${ROOT_DIR}test/${f}`), `test/${f} does not exist`).toBe(true);
    // SP3d's list still reads alone.
    expect(/SP3d: ([^)]*)\)/.exec(entry)![1]).not.toContain('SP3e');
  });

  test('§6.2\'s goldens line names the sp3e.* keys; §10\'s SP12 "goldens per preset" says SP3e pins the drafts', () => {
    const goldens = text.split('\n').find((l) => l.startsWith('- **Goldens** (region hashes per built-in preset, per stage'));
    expect(goldens, 'no §6.2 goldens line').toBeDefined();
    expect(goldens).toContain('SP3e: `sp3e.region.T.<preset>` and the column points of archipelago and floating_islands');
    const from = text.indexOf('**SP12 — ');
    const sp12 = text.slice(from, text.indexOf('### Critical path', from));
    expect(sp12).toContain('goldens per preset (SP3e\'s drafts are pinned by `sp3e.*`; finalising them bumps `GENERATOR_VERSION`)');
  });

  test('§7\'s "Measured in SP3e" line names the terrain.islands bench row, which BENCH_ROWS measures, gated at p50 ≤ 4 ms on cluster columns', () => {
    const line = text.split('\n').find((l) => l.startsWith('- **Measured in SP3e** (amended by SP3e):'));
    expect(line, 'no `- **Measured in SP3e** (amended by SP3e): …` line in §7').toBeDefined();
    expect(line).toContain('`terrain.islands`');
    // The SP3e line is history (SP3e's gate was 4 ms); SP6a's 10 ms (`TERRAIN_P50_MAX_MS`) is pinned with SP6a §13 item 19.
    expect(line).toContain('p50 ≤ 4 ms on cluster columns');
    expect(line).toContain('`TERRAIN_P50_MAX_MS`');
    const rows: readonly string[] = BENCH_ROWS;
    expect(rows).toContain('terrain.islands');
    // It follows SP3c's measured line, inside §7.
    const sp3c = text.indexOf('- **Measured in SP3c** (amended by SP3c):');
    const at = text.indexOf(line!);
    expect(sp3c).toBeGreaterThan(text.indexOf('## 7. Performance budget'));
    expect(at).toBeGreaterThan(sp3c);
    expect(at).toBeLessThan(text.indexOf('## 8. Risks'));
  });
});

/** The node at a dotted path of a density tree (object keys only). */
function nodeAt(tree: unknown, path: string): unknown {
  let x = tree;
  for (const k of path.split('.')) {
    expect(x !== null && typeof x === 'object' && Object.hasOwn(x, k), `no ${k} in ${path}`).toBe(true);
    x = (x as Record<string, unknown>)[k];
  }
  return x;
}

/** §10's SP12 entry: from its header to the critical path. */
function sp12Entry(): string {
  const from = text.indexOf('**SP12 — ');
  expect(from, 'no SP12 header in §10').toBeGreaterThanOrEqual(0);
  return text.slice(from, text.indexOf('### Critical path', from));
}

/** A §3.15 table row of a preset. */
function presetRow(id: string): string {
  const from = text.indexOf('### 3.15 Extreme presets');
  const to = text.indexOf('### 3.16', from);
  const row = text.slice(from, to).split('\n').find((l) => l.startsWith(`| ${id} |`));
  expect(row, `no ${id} row in §3.15`).toBeDefined();
  return row!;
}

describe('master spec amendments (SP3e §12, §13, exit)', () => {
  // The cut line (SP3e spec §4.4): built iff floating_islands carries FLOATING_SURFACE_RULES.
  const built = Object.hasOwn(presetTrees, 'FLOATING_SURFACE_RULES')
    && resolveProfile('floating_islands').surface.rules === (presetTrees as Record<string, unknown>).FLOATING_SURFACE_RULES;
  const amp = presetTrees.AMPLIFIED_DENSITY_TREE;
  const v = (path: string): number => nodeAt(amp, path) as number;
  const knots = nodeAt(amp, 'defs.body.a.a.b.b.knots') as Array<[number, number]>;
  const slideFrom = knots[2]![0], slideTo = knots[3]![0];
  // The islands term (SP3e spec §3.1): the m gate, the y window [lo, hi) and BODY's literals.
  const gate = nodeAt(presetTrees.FLOATING_DENSITY_TREE, 'root.b.x.x') as { lo: number };
  const band = nodeAt(presetTrees.FLOATING_DENSITY_TREE, 'root.b.x.x.inside') as { lo: number; hi: number };
  const body = (path: string): number => nodeAt(presetTrees.FLOATING_DENSITY_TREE, `root.b.x.x.inside.inside.${path}`) as number;
  const lastCorner = band.hi - 1 - ((band.hi - 1 + 64) % 8);

  test('the islands surface branch decides the cut-line texts: SP3e\'s cut line, the receivers, SP12 and SP3e\'s received list', () => {
    expect(built, 'the dry run built the branch (SP3e spec §4.4)').toBe(true);
    const entry = spEntry('SP3e', 'SP4a');
    const cut = entry.split('\n').find((l) => l.startsWith('- **Cut line:**'));
    const fromSp3d = entry.split('\n').find((l) => l.startsWith('- Received from SP3d (its spec §13):'));
    expect(fromSp3d, 'SP3e has no "Received from SP3d" line').toBeDefined();
    const sp12 = sp12Entry();
    if (built) {
      expect(cut).toBe('- **Cut line:** the islands\' own surface branch (→ SP12). It was not taken: the branch shipped in SP3e, so nothing moved.');
      expect(text).toContain('SP3e islands surface branch → SP12 (delivered in SP3e, so nothing moved)');
      expect(fromSp3d).toContain('(delivered: SP3e spec §1-§6);');
      expect(sp12).not.toContain('the islands surface-rule branch');
    } else {
      expect(cut).toBe('- **Cut line:** the islands\' own surface branch (→ SP12).');
      expect(text).toMatch(/SP3e islands surface branch → SP12[;.]/);
      expect(fromSp3d).toContain('(delivered: SP3e spec §1-§6, except the islands surface-rule branch, cut to SP12)');
      expect(sp12).toContain('the islands surface-rule branch');
    }
  });

  test('SP3e\'s "Received from SP3a" states amplified\'s final slide and ceiling knee', () => {
    const line = spEntry('SP3e', 'SP4a').split('\n').find((l) => l.startsWith('- Received from SP3a'));
    expect(line).toContain(`(delivered: in the density tree, with the slide at ${slideFrom}-${slideTo} and a soft ceiling from ${-v('defs.body.b.x.b.b.b.v')}).`);
  });

  test('§3.15\'s title names the code SP3e adds; its draft rows state the final constants of the preset trees and overlays', () => {
    expect(text).toContain('### 3.15 Extreme presets (data only: splines + climate params + DAG terms; SP3e adds the island cluster mask, water v0\'s island rule and the sky-open run under islands as code)');
    const a = presetRow('amplified');
    // The amplification and σ's factor fade with lakeMask: k + (−d)·lakeMask (the SP3e Review Focus).
    const factor = v('defs.body.a.a.a.a.a.b.a.a.v'), knee = -v('defs.body.a.a.a.a.a.b.b.b.b.v');
    expect(-v('defs.body.a.a.a.a.a.b.a.b.a.v'), 'the offset fade is k·(1 − lakeMask)').toBe(factor);
    expect(a).toContain(`\`offset' = offset + ${factor}·(1 − lakeMask)·max(0, offset − ${knee})\``);
    const sigma = v('defs.body.a.a.b.a.b.a.v'), sigmaFade = -v('defs.body.a.a.b.a.b.b.a.v');
    expect(a).toContain(`σ ×${sigma} (${sigma} − ${sigmaFade}·lakeMask: the default's σ in a lake basin); jag ×${v('defs.body.a.a.a.a.b.a.b.v')}; slide ${slideFrom}-${slideTo}`);
    expect(a).toContain(`ceiling \`−${v('defs.body.b.x.a.v')}·max(0, y − ${-v('defs.body.b.x.b.b.b.v')})\``);
    expect(a).toContain('in `density.defs`');
    const arch = resolveProfile('archipelago');
    const r = presetRow('archipelago');
    expect(r).toContain(`C λ ${arch.climate.C.wavelength}`);
    expect(arch.climate.C.wavelength / DEFAULTS.climate.C.wavelength).toBeCloseTo(0.35, 12);
    expect(r).toContain('shift 0.42: the shore at C_u 0.26-0.32, every C_u < 0.2 ocean');
    expect(r).toContain(`\`lakes.minC\` ${arch.lakes.minC}`);
    expect(r).toContain(`coast fade ${arch.rivers.coastFadeLo}-${arch.rivers.coastFadeHi}`);
    const f = presetRow('floating_islands');
    const fl = resolveProfile('floating_islands');
    const ni = fl.density.noises.islands;
    expect(f).toContain(`\`islands = ${body('a.v')}·(NI − ${-body('b.a.a.b.v')} − ${body('b.a.b.x.a.v')}·q + ${body('b.b.a.v')}·(m − 1))\`, q = ((y − ${-body('b.a.b.x.b.x.a.b.v')})/${1 / body('b.a.b.x.b.x.b.v')})²`);
    expect(f).toContain(`NI λxz ${ni.wavelength} λy ${ni.wavelength / ni.yScale} over ${ni.octaves} octaves`);
    expect(f).toContain(`the gates m ≥ ${gate.lo} and the corners y ${band.lo}-${lastCorner}`);
    expect(f).toContain(`\`m = smoothstep(${fl.islands.lo}, ${fl.islands.hi}, u(λ ${fl.islands.noise.wavelength}))\``);
    expect(f).toContain(`water v0 filling the sea under island runs (bottom ≥ ${ISLAND_RUN_MIN_BOTTOM})`);
    if (built) expect(f).toContain('its own surface-rule branch (grass tops, dirt, stone undersides');
    expect(f, 'island-edge springs moved to SP8b').not.toMatch(/springs/);
  });

  test('§10\'s SP11 carries SP3e\'s note (SP6a\'s moved to the SP6a describe, SP8b\'s with its springs to the SP7a describe)', () => {
    expect(spEntry('SP11', 'SP12')).toContain(`LOD clipmap with fill mask and island terms (the islands tap is non-positive outside the corners y ${band.lo}-${lastCorner} and where islandMask < ${gate.lo}; SP3e spec §12)`);
  });

  test('§10\'s SP12 receives SP3e\'s §12 list with Z2\'s islands part at its measured value; the continental profile stays with SP12', () => {
    const sp12 = sp12Entry();
    const line = sp12.split('\n').find((l) => l.startsWith('- Received from SP3e (its spec §12):'));
    expect(line, 'SP12 has no "Received from SP3e" line').toBeDefined();
    const z2 = JSON.parse(readFileSync(`${ROOT_DIR}docs/superpowers/specs/assets/sp3e/tuning/after/metrics/Z2.json`, 'utf8')) as { values: Record<string, number> };
    const measured = z2.values.islandsPer100km2!.toFixed(2);
    expect(line).toContain(`Z2's islands part (handed over by the user): ${measured} islands ≥ 1 km² per 100 km² on the quick tier`);
    expect(line).toContain(`against ≥ ${THRESHOLDS.Z2!.islandsPer100km2!.min}`);
    expect(line).toContain('the Z1-Z3 gates active');
    expect(sp12).not.toContain('it may move to SP3e');
    expect(sp12).toContain('it stays with SP12 (SP3e did not take it)');
  });
});

describe('master spec amendments (SP4a §9.3)', () => {
  test('§7\'s "Measured in SP4a" line names the light.column and mesh.section bench rows, which BENCH_ROWS measures, with their gates', () => {
    const line = text.split('\n').find((l) => l.startsWith('- **Measured in SP4a** (amended by SP4a):'));
    expect(line, 'no `- **Measured in SP4a** (amended by SP4a): …` line in §7').toBeDefined();
    const rows: readonly string[] = BENCH_ROWS;
    for (const row of ['light.column', 'mesh.section']) {
      expect(line, `§7's "Measured in SP4a" line does not name ${row}`).toContain(`\`${row}\``);
      expect(rows, `BENCH_ROWS does not measure ${row}`).toContain(row);
    }
    expect(line).toContain(`p50 ≤ ${LIGHT_P50_MAX_MS} ms, p99 ≤ ${LIGHT_P99_MAX_MS} ms`);
    expect(line).toContain(`p50 ≤ ${MESH_P50_MAX_MS.toFixed(1)} ms, p99 ≤ ${MESH_P99_MAX_MS} ms`);
    // It follows SP3e's measured line, inside §7.
    const sp3e = text.indexOf('- **Measured in SP3e** (amended by SP3e):');
    const at = text.indexOf(line!);
    expect(sp3e).toBeGreaterThan(text.indexOf('## 7. Performance budget'));
    expect(at).toBeGreaterThan(sp3e);
    expect(at).toBeLessThan(text.indexOf('## 8. Risks'));
  });
});

describe('master spec amendments (SP4a §14)', () => {
  test('§1\'s test/ entry names SP4a\'s test files in their own parentheses, which exist', () => {
    const entry = layoutEntry(/^\s+test\/ unit\/ metrics\//);
    const sp4a = /\(SP4a: ([^)]*)\)/.exec(entry);
    expect(sp4a, "§1's test/ entry has no `(SP4a: …)` list").not.toBeNull();
    const named = sp4a![1]!.split(/,\s*/).map((f) => f.trim());
    expect(named).toEqual([
      'metrics/render.metric.ts', 'metrics/light.metric.ts', 'metrics/g1.metric.ts', 'tools/cdp.ts', 'tools/panoramas.ts',
      'tools/measureChrome.ts',
    ]);
    for (const f of named) expect(existsSync(`${ROOT_DIR}test/${f}`), `test/${f} does not exist`).toBe(true);
    // SP3e's list still reads alone.
    expect(/\(SP3e: ([^)]*)\)/.exec(entry)![1]).not.toContain('SP4a');
  });

  test('§1 lists SP4a\'s new modules in their directories\' entries, and each exists', () => {
    // [entry head, the list tokens it must hold, the files on disk]; a token counts only on a list line (below).
    const named: ReadonlyArray<readonly [RegExp, readonly string[], readonly string[]]> = [
      [/^\s+pipeline\/terrainStage\.ts /, ['decorateStage.ts', 'finalHeightmaps.ts'], ['src/gen/pipeline/decorateStage.ts', 'src/gen/pipeline/finalHeightmaps.ts']],
      [/^\s+textures\/painters\//, ['flatColors.ts'], ['src/textures/flatColors.ts']],
      [/^\s+mesh\/greedy\.ts /, ['mesh/greedy.ts', 'fluid.ts', 'packing.ts', 'connectivity.ts', 'column.ts', 'builder.ts', 'faces.ts'],
        ['greedy.ts', 'fluid.ts', 'packing.ts', 'connectivity.ts', 'column.ts', 'builder.ts', 'faces.ts'].map((f) => `src/mesh/${f}`)],
      [/^\s+workers\/protocol\.ts /, ['worldJobs.ts', 'spikeStore.worker.ts', 'spikeStoreHandler.ts'],
        ['worldJobs.ts', 'spikeStore.worker.ts', 'spikeStoreHandler.ts'].map((f) => `src/workers/${f}`)],
      [/^\s+engine\/\s/, ['coordinator.ts', 'rings.ts', 'uploadBudget.ts', 'renderDistance.ts', 'spikeStore.ts'],
        ['coordinator.ts', 'rings.ts', 'uploadBudget.ts', 'renderDistance.ts', 'spikeStore.ts'].map((f) => `src/engine/${f}`)],
      [/^\s+render\/\s/, ['fpsLimiter.ts', 'frameState.ts', 'frameTiming.ts', 'regionGrid.ts', 'spike/'],
        ['fpsLimiter.ts', 'frameState.ts', 'frameTiming.ts', 'regionGrid.ts', 'spike/'].map((f) => `src/render/${f}`)],
      [/^\s+player\/fly\.ts /, ['player/fly.ts', 'keymap.ts', 'input.ts'], ['fly.ts', 'keymap.ts', 'input.ts'].map((f) => `src/player/${f}`)],
      [/^\s+ui\/world\/\* /, ['ui/world/*', 'ui/loading/*', 'ui/spike/*', 'settings.ts'], ['src/ui/world/', 'src/ui/loading/', 'src/ui/spike/', 'src/ui/settings.ts']],
      [/^\s+public\/panoramas\/ /, ['public/panoramas/'], ['public/panoramas/manifest.json']],
    ];
    for (const [head, tokens, files] of named) {
      const listed = listTokens(head);
      expect(listed, `§1 has no entry matching ${head}`).not.toEqual([]);
      for (const t of tokens) expect(listed, `§1's ${head} entry does not list ${t}`).toContain(t);
      for (const f of files) expect(existsSync(`${ROOT_DIR}${f}`), `${f} does not exist`).toBe(true);
    }
    // padded.ts is named in the store entry's prose, as spec §14 words it.
    expect(layoutEntry(/^\s+store\/pool\.ts /)).toContain('padded.ts arrives in SP4a');
    expect(existsSync(`${ROOT_DIR}src/world/store/padded.ts`)).toBe(true);
    expect(text).toContain('the standalone ?map page (mounted in-game from SP4c)');
  });

  test('the panoramas were built, so SP4a\'s cut line says it was not taken and the receivers say nothing moved', () => {
    const manifest = JSON.parse(readFileSync(`${ROOT_DIR}public/panoramas/manifest.json`, 'utf8')) as unknown[];
    expect(manifest, 'the six panoramas of SP4a spec §8.3').toHaveLength(6);
    const cut = spEntry('SP4a', 'SP4b').split('\n').find((l) => l.startsWith('- **Cut line:**'));
    expect(cut).toBe('- **Cut line:** the panoramas (→ SP4b). It was not taken: the panorama tool and its six panoramas shipped in SP4a, so nothing moved. The RegionMesh fallback was required by the capability probe (Firefox lacks `WEBGL_multi_draw`), so it is not cuttable.');
    expect(text).toContain('SP4a loading-screen panoramas → SP4b (delivered in SP4a, so nothing moved);');
  });

  test('a bare SP4 is left only where spec §14 keeps it: the §10 split paragraphs and the parallelism line', () => {
    const kept = ['SP3 was split on ', 'SP3b was split on ', 'SP3d was split on ', 'SP4 was split on ', 'In parallel: '];
    const bare = text.split('\n').filter((l) => /\bSP4\b/.test(l));
    for (const l of bare) expect(kept.some((k) => l.startsWith(k)), `a bare SP4 outside the kept lines: ${l.slice(0, 120)}`).toBe(true);
    expect(text).toContain('SP4b wires them in place of SP2b\'s pool-wide cell');
  });
});

describe('master spec amendments (SP4b §13)', () => {
  test('the split', () => {
    expect(text).toContain('SP4b was split on 2026-10-23 into SP4b (streaming) and SP4c (the map in the world and live editing), at the user\'s request');
    const sp4b = spEntry('SP4b', 'SP4c');
    expect(sp4b).toContain('Spec: `2026-10-23-sp4b-streaming-design.md`');
    expect(sp4b.split('\n').some((l) => l.startsWith('- **Cut line:** deferred reclamation\'s primitive (→ SP5)')), 'the SP4b entry has no `- **Cut line:** deferred reclamation\'s primitive (→ SP5)` line').toBe(true);
    expect(text).toContain('SP4b deferred-reclamation primitive → SP5');
    const scheduler = text.split('\n').find((l) => l.startsWith('- **Scheduler** ('));
    expect(scheduler, 'no `- **Scheduler** (…` header in §6.3').toBeDefined();
    expect(scheduler).toContain('SP4b: cancel, zero allocation, throttle; SP4c: Apply; amended by SP4a and SP4b');
    expect(text).toContain('\n  - old meshes are kept on Apply (SP4c);\n');
  });

  test('§1\'s ci.yml line names the unit shards', () => {
    // Their count ("the two unit shards") moved to 'master spec amendments (SP6b §15)': SP6b Task 58 made them four.
    expect(layoutEntry(/^\s+\.github\/workflows\/ci\.yml /)).toContain(' unit shards (`.github/scripts/unitShards.mjs`)');
    expect(existsSync(`${ROOT_DIR}.github/scripts/unitShards.mjs`)).toBe(true);
  });

  /** [§1 entry head, the token its entry holds, the file on disk]; Tasks 5, 10, 16 and 26 append theirs. */
  const SP4B_MODULES: Array<[head: RegExp, token: string, file: string]> = [
    [/^\s+\.github\/workflows\/ci\.yml /, '.github/scripts/unitShards.mjs', '.github/scripts/unitShards.mjs'],
    [/^\s+store\/pool\.ts /, 'reclaim.ts (SP4b)', 'src/world/store/reclaim.ts'],
    [/^\s+engine\/\s/, 'throttle.ts (SP4b)', 'src/engine/throttle.ts'],
    [/^\s+core\/\s/, 'streamScore.ts (SP4b', 'src/core/streamScore.ts'],
    [/^\s+renderer\.ts sectionRenderer\.ts /, 'sectionRenderer.ts (interface; SP4b: and UploadGate)', 'src/render/sectionRenderer.ts'],
    [/^\s+ui\/world\/\* /, 'ui/world/bench.ts', 'src/ui/world/bench.ts'],
  ];

  test('§1\'s engine entry marks scheduler.ts as not created, and the file does not exist (SP4b spec §13)', () => {
    expect(layoutEntry(/^\s+engine\/\s/)).toContain('scheduler.ts (not created: the coordinator holds the scheduler)');
    expect(existsSync(`${ROOT_DIR}src/engine/scheduler.ts`)).toBe(false);
    expect(layoutEntry(/^\s+core\/\s/)).toContain('streamScore.ts (SP4b: the stage score shared by the coordinator and the section renderers\' ready queue)');
  });

  test('§4.3\'s heap and throttle sentences (SP4b spec §3.3, §3.8, §13)', () => {
    const at = text.indexOf('### 4.3 Scheduling');
    const s43 = text.slice(at, text.indexOf('### 4.4 ', at));
    expect(s43).toContain('- Four heaps, one per stage, rebuilt in O(n) (n ≤ 5k) on a crossing, an RD change or a turn > 30° (SP4b).');
    const throttle = s43.split('\n').find((l) => l.startsWith('**Adaptive throttle (`engine/throttle.ts`).**'));
    expect(throttle, 'no `**Adaptive throttle …` paragraph in §4.3').toBeDefined();
    for (const phrase of [
      'exceeds max(16.7 ms, the display interval + 0.5 ms) while generation is in flight',
      'on the T, D and L jobs in flight, in [1, max(1, N − 1)] (SP4b)',
      'After 120 frames under max(13 ms, the display interval + 0.5 ms) it rises by 1',
      'the user\'s decision of 2026-10-24',
    ]) expect(throttle, `the throttle paragraph does not say ${phrase}`).toContain(phrase);
  });

  test('§4.1\'s meshSeq is per column (SP4b spec §3.6, §13)', () => {
    const para = text.split('\n').find((l) => l.startsWith('**Optimistic concurrency.**'));
    expect(para, 'no `**Optimistic concurrency.**` paragraph').toBeDefined();
    expect(para).toContain('monotonically increasing `meshSeq` (SP4b: per column, since one MESH_COLUMN job covers a column\'s sections; a result of an older seq is dropped)');
  });

  test('§4.1\'s lock and single-writer sentences name the reader pins and the main thread\'s frees (SP4b spec §3.5, §13)', () => {
    const at = text.indexOf('### 4.1 Thread topology and ownership');
    const s41 = text.slice(at, text.indexOf('### 4.2 ', at));
    expect(s41).toContain('The only lock is the slab allocator (the coordinator\'s reader pins are main-thread counters, not locks; SP4b).');
    // The single-writer line's pin moved to 'master spec amendments (SP4c §12)' (SP4c amends it).
  });

  test('§4.2\'s proto retention and unload, §4.3\'s cancellation (SP4b spec §3.5-§3.7, §13)', () => {
    const at = text.indexOf('### 4.2 Column state machine');
    const s42 = text.slice(at, text.indexOf('### 4.3 ', at));
    const proto = s42.split('\n').find((l) => l.startsWith('**Proto retention.**'));
    expect(proto, 'no `**Proto retention.**` paragraph in §4.2').toBeDefined();
    expect(proto).toContain('(SP4b builds the rule and `T(protoOnly)`; the page keeps every proto for good, because a freed proto saves nothing while the final set shares its slots;');
    const unload = s42.split('\n').find((l) => l.startsWith('**Unload.**'));
    expect(unload, 'no `**Unload.**` paragraph in §4.2').toBeDefined();
    expect(unload).toContain('(SP4b: at most 16 column frees and 64 columns hidden for mesh removal per frame, their rows released under the upload budget, a column freed only when no in-flight job reads it)');
    const at3 = text.indexOf('### 4.3 Scheduling');
    const s43 = text.slice(at3, text.indexOf('### 4.4 ', at3));
    expect(s43).toContain('- Queued jobs that leave the needed set are dropped (SP4b: from the coordinator\'s heaps and the pool\'s queue; in-flight jobs finish and are judged at intake).');
  });

  test('§2.3 has the Reclamation paragraph (SP4b spec §2.5, §13)', () => {
    const para = text.split('\n').find((l) => l.startsWith('**Reclamation.**'));
    expect(para, 'no `**Reclamation.**` paragraph in §2.3').toBeDefined();
    const at = text.indexOf(para!);
    expect(at).toBeGreaterThan(text.indexOf('### 2.3 SharedArrayBuffer store'));
    expect(at).toBeLessThan(text.indexOf('### 2.4 '));
    for (const phrase of ['reader epoch', 'limbo', 'freed at once', 'dead thread', 'reader pins', '(SP4b)']) {
      expect(para, `the Reclamation paragraph does not say ${phrase}`).toContain(phrase);
    }
  });

  test('§2.3\'s slabs paragraph names the lock owner (SP4b spec §2.6, §13)', () => {
    const at = text.indexOf('**Slabs.**');
    expect(at).toBeGreaterThan(text.indexOf('### 2.3 SharedArrayBuffer store'));
    const slabs = text.slice(at, text.indexOf('**Final section descriptor**', at));
    expect(slabs).toContain('the lock word holds its owner\'s thread index + 1, and a thread spinning on a failed owner\'s lock throws `StoreCorrupt` (SP4b)');
  });

  test('§2.1\'s floating origin, §4.3\'s uploads and §4.5\'s RegionBatch sentences (SP4b spec §3.9, §4.2, §13)', () => {
    const precision = text.split('\n').find((l) => l.startsWith('- **Rendering precision:**'));
    expect(precision, 'no `- **Rendering precision:**` line in §2.1').toBeDefined();
    expect(precision).toContain('(SP4b: each region\'s mesh carries its origin, so a rebase moves regions, not instances)');
    const uploads = text.split('\n').find((l) => l.startsWith('**Uploads** are capped'));
    expect(uploads, 'no `**Uploads** are capped` paragraph in §4.3').toBeDefined();
    expect(uploads).toContain('(SP4b: at most one structural operation per frame while flying: a region\'s batch or arena created, grown, optimised or compacted; a region with rows written in a frame is drawn unculled in it, so three uploads them under that frame\'s cap)');
    const at = text.indexOf('### 4.5 Render structure');
    const s45 = text.slice(at, text.indexOf('**Fallback.**', at));
    expect(s45).toContain('the instance matrix places the section inside its region, and the region\'s mesh carries the region origin relative to the floating origin (SP4b)');
    expect(s45).not.toContain('the instance matrix translates to the section origin relative to the floating origin');
    // The reservation sentence's policy half is SP6a's since Task 48 (pinned in the SP6a describe).
    expect(s45).toContain('Vertex and index capacity are reserved per preset (SP4b; SP4a sizes each region exactly at load) (Medium: opaque 131,072 vertices / 196,608 indices, translucent 16,384 / 24,576, cutout 8,192 / 12,288 on demand, 1,536 instances; when full,');
  });

  test('§4.5\'s Fallback paragraph names RegionMesh\'s arena (SP4b spec §4.3, §13)', () => {
    const fallback = text.split('\n').find((l) => l.startsWith('**Fallback.** `capabilities.ts`'));
    expect(fallback, 'no `**Fallback.**` paragraph in §4.5').toBeDefined();
    expect(fallback).toContain('one merged buffer per region per pass with sub-allocated ranges and `addUpdateRange` (SP4b: an arena per region and pass with column ranges, first-fit, hidden by degenerate indices until the reveal frame, compaction above 40 % free space, else ×1.5), and culling per region');
  });

  test('§4.6\'s fog sentence: SP4b\'s end, no edge fade (SP4b spec §6.3, D17, §13)', () => {
    const fog = text.split('\n').find((l) => l.startsWith('**Fog** is spherical'));
    expect(fog, 'no `**Fog** is spherical` paragraph in §4.6').toBeDefined();
    expect(fog).toContain('SP4b: end (RD − 1)·16, start 64 blocks before, no edge fade');
    expect(fog).toContain('after a live RD raise the end follows the filled radius outward');
  });

  test('§4.17\'s creative-style flight, and §5.9 without R (SP4b spec §6.1, §6.2, §13)', () => {
    const at = text.indexOf('### 4.17 Player');
    const s417 = text.slice(at, text.indexOf('### 4.18 ', at));
    expect(s417).toContain('creative-style flight');
    expect(s417).toContain('creative-style flight: forward along the horizontal projection of the look direction, Space and Shift for height, the horizontal and vertical speeds independent (the user\'s decision, SP4b)');
    expect(s417).not.toContain('spectator: forward along the look vector');
    expect(text).not.toContain('R (load the world around you');
  });

  test('§4.16\'s Live sentence names the live render distance (SP4b spec §5, §13)', () => {
    const at = text.indexOf('### 4.16 Graphics presets');
    const s416 = text.slice(at, text.indexOf('### 4.17 ', at));
    expect(s416).toContain('the render distance live since SP4b, within the reservation\'s cap');
  });

  test('§5.8\'s HUD counts gain the streaming counts (SP4b spec §7.3, §13)', () => {
    const at = text.indexOf('### 5.8 Debug HUD and bench');
    const s58 = text.slice(at, text.indexOf('### 5.9 ', at));
    expect(s58).toContain('SP4b: the streaming counts');
  });

  test('§5.8\'s bench route is `?bench=medium`\'s 95 s script, and §1\'s ui/world entry names bench.ts (SP4b spec §8.3, §13)', () => {
    const at = text.indexOf('### 5.8 Debug HUD and bench');
    const s58 = text.slice(at, text.indexOf('### 5.9 ', at));
    // The scenarios later SPs add moved to the SP6a describe.
    expect(s58).toContain('a fixed seed and a scripted flight (SP4b: `?bench=medium`, 95 s, plains, mountains and ocean along straight legs at 20, 96 and 384 blocks/s with turns, a hover and a live RD change; ');
    expect(s58).not.toContain('60 s scripted flight');
    expect(layoutEntry(/^\s+ui\/world\/\* /)).toContain('ui/world/bench.ts (SP4b: the `?bench=medium` route and its JSON)');
  });

  test('§6.4\'s G1 row names the six streaming parts THRESHOLDS holds activeFrom SP4b', () => {
    const g1 = text.split('\n').find((l) => l.startsWith('| G1 |'));
    expect(g1, 'no G1 row in §6.4').toBeDefined();
    expect(g1).toContain('SP4b gates the Medium cells while streaming from the `?bench=medium` artifacts (no frame > 33 ms as snapped frame times, frames with a structural operation included; the fill as the first entry\'s reveal with 4 workers; the GPU estimate as the section geometry, the texture array, the lightmap, the sky and the drawing buffer, the SP4b spec §8.4) and re-asserts SP4a\'s static cells on a re-measured `?flight`');
    expect(g1).toContain('on the RTX 3060 Mobile, no frame > 33 ms and p95 ≤ 16.7 ms at Medium are checked at SP4b\'s exit; only the High-preset parts (p95 at High, JS heap + SAB ≤ 450 MB) wait for SP11\'s High preset');
    expect(g1).toContain('the first entry reveals the whole RD at once behind the loading screen (the user\'s decision of 2026-10-23)');
    // The six streaming parts and the G1 row's targets they gate (SP4b spec §8.2).
    const parts: Array<[part: string, max: number, target: string]> = [
      ['mediumStreamP95', 16.7, 'p95 ≤ 16.7 ms'],
      ['mediumStreamOver33', 0, 'no frame > 33 ms while streaming'],
      ['mediumStreamDrawCalls', 100, 'draw calls ≤ 100'],
      ['mediumStreamMainP95', 6, 'main thread ≤ 6 ms p95'],
      // 6,000 until SP7f (the user's decision of 2026-12-22, the SP7f spec's Threshold log).
      ['mediumFill4wMs', 7000, 'RD12 fill ≤ 7 s with the 4-worker cap'],
      ['mediumGpuMB', 150, 'GPU estimate ≤ 150 MB'],
    ];
    for (const [part, max, target] of parts) {
      expect(THRESHOLDS.G1?.[part], `THRESHOLDS.G1.${part}`).toEqual({ max, activeFrom: 'SP4b' });
      expect(g1, `the G1 row's target ${target}`).toContain(target);
    }
    expect(Object.keys(THRESHOLDS.G1 ?? {}).filter((p) => THRESHOLDS.G1?.[p]?.activeFrom === 'SP4b').sort()).toEqual(parts.map(([p]) => p).sort());
  });

  test('no \'first playable\' is left in §4.18, §6.4, §7 or §8', () => {
    const section = (head: string, next: string): string => {
      const at = text.indexOf(head);
      expect(at, `no ${head}`).toBeGreaterThan(-1);
      return text.slice(at, text.indexOf(next, at + head.length));
    };
    for (const [head, next] of [['### 4.18 ', '## 5. '], ['### 6.4 ', '## 7. '], ['## 7. ', '## 8. '], ['## 8. ', '## 9. ']] as const) {
      expect(section(head, next), `${head.trim()} still says first playable`).not.toMatch(/first playable/i);
    }
    expect(section('### 4.18 ', '## 5. ')).toContain('After the first reveal come the place where the player stands');
    expect(section('## 7. ', '## 8. ')).toContain('Wall time ≤ 7 s on the reference laptop with the bench cap of 4 workers and the throttle (≤ 6 s until SP7f, the user\'s decision of 2026-12-22; amended by SP7f); ≤ 4 s with the default 6 workers');
    expect(section('## 7. ', '## 8. ')).toContain('The first entry reveals the whole RD at once (the user\'s decision of 2026-10-23 replaced the first-playable target)');
    expect(section('## 7. ', '## 8. ')).toContain('SP4b\'s bench also flies 96 and 384 blocks/s, where generation may lag and empty areas show, never stutter (the user\'s rule)');
    expect(section('## 8. ', '## 9. ')).toContain('Effects and ambience are made in a worker of their own, after the first reveal but for the three echoes');
  });

  test('§1\'s test entry lists SP4b\'s test files in their own parentheses, which exist', () => {
    const entry = layoutEntry(/^\s+test\/ unit\/ metrics\//);
    const sp4b = /\(SP4b: ([^)]*)\)/.exec(entry);
    expect(sp4b, "§1's test/ entry has no `(SP4b: …)` list").not.toBeNull();
    const named = sp4b![1]!.split(/,\s*/).map((f) => f.trim());
    expect(named).toEqual([
      'metrics/stream.metric.ts', 'harness/inProcessPool.ts', 'integration/streaming.test.ts', 'integration/columnTableFuzz.test.ts',
    ]);
    for (const f of named) expect(existsSync(`${ROOT_DIR}test/${f}`), `test/${f} does not exist`).toBe(true);
    // SP4a's list still reads alone.
    expect(/\(SP4a: ([^)]*)\)/.exec(entry)![1]).not.toContain('SP4b');
  });

  test('§1 names each SP4b module in its entry, which exists', () => {
    for (const [head, token, file] of SP4B_MODULES) {
      const entry = layoutEntry(head);
      expect(entry, `§1 has no entry matching ${head}`).not.toBe('');
      expect(entry, `§1's ${head} entry does not name ${token}`).toContain(token);
      expect(existsSync(`${ROOT_DIR}${file}`), `${file} does not exist`).toBe(true);
    }
  });

  test('deferred reclamation was built, so SP4b\'s cut line says it was not taken and the receivers say nothing moved', () => {
    // Built: the reclaim module exists and the store's releases go through it (SP4b spec §2.5, §10's cut line).
    expect(existsSync(`${ROOT_DIR}src/world/store/reclaim.ts`)).toBe(true);
    expect(readFileSync(`${ROOT_DIR}src/world/store/store.ts`, 'utf8')).toMatch(/\battachReclaimer\(/);
    const cut = spEntry('SP4b', 'SP4c').split('\n').find((l) => l.startsWith('- **Cut line:**'));
    expect(cut).toBe('- **Cut line:** deferred reclamation\'s primitive (→ SP5). It was not taken: deferred reclamation shipped in SP4b, so nothing moved.');
    expect(text).toContain('SP4b deferred-reclamation primitive → SP5 (delivered in SP4b, so nothing moved);');
    // The pin that SP5 no longer carries the conditional moved to 'master spec amendments (SP5a §9)' (the split).
  });
});

describe('master spec amendments (SP4c §12)', () => {
  /** [§1 entry head, the token its entry holds, the file on disk]; Tasks 6, 12, 15, 17 and 18 append theirs. */
  const SP4C_MODULES: Array<[head: RegExp, token: string, file: string]> = [
    [/^\s+coordinator\.ts /, 'jobHeap.ts (SP4c)', 'src/engine/jobHeap.ts'],
    [/^\s+ui\/map\/\* /, 'mapTool.ts', 'src/ui/map/mapTool.ts'],
    [/^\s+ui\/world\/\* /, 'mapOverlay.ts', 'src/ui/world/mapOverlay.ts'],
    [/^\s+ui\/world\/\* /, 'teleport.ts', 'src/ui/world/teleport.ts'],
    [/^\s+ui\/world\/\* /, 'applyControl.ts', 'src/ui/world/applyControl.ts'],
  ];

  test('§3.7\'s Teleport and caching lines: 24 above the 3D surface or the water, no cache (SP4c spec §3.2, §12)', () => {
    const at = text.indexOf('### 3.7 surfaceEstimate and surfaceWaterLevel');
    const s37 = text.slice(at, text.indexOf('### 3.8 ', at));
    const caching = s37.split('\n').find((l) => l.startsWith('- Caching on the quart lattice comes with its first consumer'));
    expect(caching, 'no `- Caching on the quart lattice …` line in §3.7').toBeDefined();
    // The consumers' SPs moved to the SP6a describe, then to 'master spec amendments (SP7a §16)' with the SP4c clause
    // (SP7a §16 item 6 rewords the line).
    expect(caching).not.toContain('SP4c-SP9');
    expect(s37).toContain('- **Teleport** (SP4c): in flight, the camera at max(surface, surfaceWaterLevel) + 24, at most 400, the yaw and pitch kept, where surface is max(⌊surfaceEst⌋, `surfaceEst3`) whenever the density tree has a `terrain` tap (the default tree included), else ⌊surfaceEst⌋, from one worker query before the terrain exists (the 3D estimate, so the arrival is never inside a jagged peak; the spawn keeps its own rule); in walk mode (SP5a) the feet at that surface + 1, the look direction kept, snapped to `MOTION_BLOCKING` once the column is published; while unloaded, the player hovers.');
    expect(s37).not.toContain('surfaceEst + 2');
  });

  test('§5.6\'s click, saved places and streaming, and §5.9\'s M: the world\'s overlay (SP4c spec §2, §3.1, §12)', () => {
    const at56 = text.indexOf('### 5.6 Map view');
    const s56 = text.slice(at56, text.indexOf('### 5.7 ', at56));
    expect(s56).toContain('**Click** teleports (3.7) (SP4c: in the world\'s map a plain click teleports, except while the cut tool is armed; Shift+click sets the pin or the slice centre; on `?map` a click sets the pin).');
    // The saved-places phrase moved to 'master spec amendments (SP5b §9)', which extends it.
    expect(s56).not.toContain('bookmarks per save');
    expect(s56).toContain('The 3D view keeps streaming at reduced priority while the map is open (SP4c: in mode A, map open; in mode B the 3D streams first and the map\'s jobs are capped as §4.3).');
    const at59 = text.indexOf('### 5.9 Controls');
    const s59 = text.slice(at59, text.indexOf('## 6. ', at59));
    expect(s59).toContain('M (map: SP4c\'s overlay, full screen or side by side);');
    expect(s59).not.toContain('M (map);');
  });

  test('§1\'s ui/map/* line: the map tool both ?map and the world\'s M overlay mount (SP4c spec §1.1, §12)', () => {
    const entry = layoutEntry(/^\s+ui\/map\/\* /);
    expect(entry).toContain('(SP4c: `mapTool.ts`, the tool both `?map` and the world\'s M overlay mount)');
    expect(entry).toContain('the standalone ?map page (mounted in-game from SP4c)');
  });

  test('§10\'s SP4c entry, SP10 without bookmarks', () => {
    const sp4c = spEntry('SP4c', 'SP5a');
    expect(sp4c.startsWith('**SP4c — The map in the world and live editing** (L; SP4b). Spec: `2026-10-25-sp4c-map-in-world-design.md`'), 'the SP4c header').toBe(true);
    expect(sp4c).toContain('- **Deliverable:** teleport from the map and edit the world live in both modes.');
    // The entry's contents line, whole (final review GOV-6: spec §10 pins the header and the entry).
    expect(sp4c.split('\n'), 'the SP4c entry\'s contents line').toContain('- The map tool shared by `?map` and the M overlay; teleport (instant, no loading screen, nearest-first, 24 blocks above the surface or the water); Apply v1 live (one pool, the world holding while the pool holds an unapplied draft; the per-column epoch as the interned genKey; stale columns freed and regenerated nearest-first while their old meshes stay shown; the renderers\' swap; `invalidation.ts`); undo and redo live; the two editing modes, remembered (A full screen with "Watch live", B side by side); the pool\'s two lanes with the MAP cap by visibility.');
    expect(sp4c).toContain('**Exit:** as the SP4c spec §14');
    expect(sp4c.split('\n').some((l) => l.startsWith('- **Cut line:** the climate-grid cache and the map\'s regeneration readout (→ SP10)')), 'the SP4c entry has no `- **Cut line:** the climate-grid cache and the map\'s regeneration readout (→ SP10)` line').toBe(true);
    // SP5's walk-mode teleport and saved places moved to 'master spec amendments (SP5a §9)' (SP5a and SP5b since the split).
    const layers = /complete map layers \(([^)]*)\)/.exec(spEntry('SP10', 'SP11'));
    expect(layers, 'SP10 has no `complete map layers (…)` list').not.toBeNull();
    expect(layers![1]).not.toContain('bookmarks');
  });

  test('§2.3\'s epoch cell: Apply is one configure (SP4c)', () => {
    const cell = text.split('\n').find((l) => l.startsWith('**Epoch cell.**'));
    expect(cell, 'no `**Epoch cell.**` paragraph').toBeDefined();
    expect(cell).toContain('SP4b wires them in place of SP2b\'s pool-wide cell (every job carries its configure generation and its phase\'s cell value at issue, `scope`, and stops when the cell moves; `configure` stores the generation into all four; Apply is one `configure`, which moves all four cells past every value a job was issued with; every SP4c leaf is terrain- or climate-scope, so `bumpScope` from the dirty stage waits for SP8b2\'s decorate-scope Apply, SP4c)');
    expect(cell).toContain('(amended by SP3a, SP4a, SP4b and SP4c)');
  });

  test('§4.1, §4.2, §5.1 and risk 1 say how SP4c applies (SP4c spec §4.5, §12)', () => {
    const at41 = text.indexOf('### 4.1 Thread topology and ownership');
    const s41 = text.slice(at41, text.indexOf('### 4.2 ', at41));
    expect(s41).toContain('- Mesh jobs and the main thread only read (SP4b: the main thread frees unloaded columns and protos, at zero reader pins; `T(protoOnly)` rewrites only the proto descriptors and alive bit of a Decorated or Published column, never its final set; the sim worker\'s ownership, SP5a, is of the final set; SP4c\'s Apply frees a stale column at zero pins and regenerates it from T, rewriting no Published final set, so the sim worker (SP5a) stays its first writer).');
    const at42 = text.indexOf('### 4.2 Column state machine');
    const s42 = text.slice(at42, text.indexOf('### 4.3 ', at42));
    const swap = s42.split('\n').find((l) => l.startsWith('- **Re-generation swaps atomically too.**'));
    expect(swap, 'no `- **Re-generation swaps atomically too.**` bullet in §4.2').toBeDefined();
    expect(swap).toContain('(SP4c: the column\'s voxels are freed and regenerated while its old meshes stay shown; a column whose epoch, the interned genKey of its T\'s draft, equals the applied one is kept)');
    const at51 = text.indexOf('### 5.1 Parameter model');
    const s51 = text.slice(at51, text.indexOf('### 5.2 ', at51));
    for (const phrase of [
      'An explicit button, or auto-apply with a 500 ms debounce (SP4c: auto-apply only: a draft is applied once its configure resolved, nothing newer waits, no gesture is open and 150 ms passed since the last change).',
      'Meshing waits until all 3×3 columns share the epoch (SP4c: the column\'s epoch is the interned genKey of its T\'s draft; D and L wait the same way).',
      'per-stage progress (`stale/total`) (SP10; SP4c shows the stale count in the HUD).',
      '**Since SP4c** the world applies the session\'s drafts live (the SP4c spec §4); the map previews each draft on the same pool, and the world holds during a gesture. The session\'s gestures and urgent commits are the hooks Apply and SP5b\'s world-modification mode attach to (the fork dialog is replaced, the SP5a spec\'s split).',
    ]) expect(s51, `§5.1 does not say ${phrase}`).toContain(phrase);
    expect(s51).not.toContain('**Until SP4c**');
    const at8 = text.indexOf('## 8. Risks');
    const risk1 = text.slice(at8, text.indexOf('\n2. ', at8));
    const kill = risk1.split('\n').find((l) => l.trimStart().startsWith('- Kill:'));
    expect(kill, 'risk 1 has no `- Kill:` line').toBeDefined();
    expect(kill).toContain('(amended by SP4b: the split moved Apply\'s rewrites of Published columns to SP4c, and SP5a\'s sim worker is deferred reclamation\'s first necessary consumer; SP4c\'s Apply frees and regenerates instead of rewriting)');
  });

  test('§4.3\'s caps line: the MAP cap by visibility and the pool\'s two lanes (SP4c spec §6, §12)', () => {
    const at = text.indexOf('### 4.3 Scheduling');
    const s43 = text.slice(at, text.indexOf('### 4.4 ', at));
    const caps = s43.split('\n').find((l) => l.startsWith('- LOD, MAP, SLICE and METRIC ≤ 1 while any T is pending within RD'));
    expect(caps, 'no `- LOD, MAP, SLICE and METRIC ≤ 1 …` line in §4.3').toBeDefined();
    expect(caps).toContain('(SP4c: while the 3D is visible; while the map covers the 3D, map jobs go first and the world streams on the workers left; points, landing and probes go first and are not capped; the pool keeps world jobs in a FIFO lane and the rest in a heap)');
  });

  test('§4.2\'s Unload and §4.3\'s Uploads: emptied regions go at once, releases share the rows with uploads (SP4c spec §5.4, §12)', () => {
    const at42 = text.indexOf('### 4.2 Column state machine');
    const s42 = text.slice(at42, text.indexOf('### 4.3 ', at42));
    const unload = s42.split('\n').find((l) => l.startsWith('**Unload.**'));
    expect(unload, 'no `**Unload.**` paragraph in §4.2').toBeDefined();
    expect(unload).toContain('(SP4c: a region left with no column is disposed at once, outside the row cap and the structural slot)');
    const at43 = text.indexOf('### 4.3 Scheduling');
    const s43 = text.slice(at43, text.indexOf('### 4.4 ', at43));
    const uploads = s43.split('\n').find((l) => l.startsWith('**Uploads**'));
    expect(uploads, 'no `**Uploads**` paragraph in §4.3').toBeDefined();
    expect(uploads).toContain('(SP4c: at most half the row cap on releases while an upload waits)');
  });

  test('§6.4\'s R7 row names the Apply part and THRESHOLDS holds it (SP4c spec §8.1-§8.2, §12; SP4b\'s pin moved here)', () => {
    const r7 = text.split('\n').find((l) => l.startsWith('| R7 |'));
    expect(r7, 'no R7 row in §6.4').toBeDefined();
    expect(r7).toContain('atomic reveal during the bench flight (SP4b: `partialColumnFrames`, from the streaming metric\'s scripted flight in Node; the bench records the same probe)');
    expect(r7).toContain('and a terrain Apply (SP4c: `applyPartialColumnFrames` and `mixedEpochFrames`, from the Apply metric\'s scripted edits and teleport in Node)');
    expect(r7).toContain('| 0 (the flight part SP4b, the Apply part SP4c) |');
    expect(Object.keys(THRESHOLDS.R7 ?? {})).toEqual(['partialColumnFrames', 'applyPartialColumnFrames', 'mixedEpochFrames']);
    expect(THRESHOLDS.R7?.partialColumnFrames).toEqual({ max: 0, activeFrom: 'SP4b' });
    expect(THRESHOLDS.R7?.applyPartialColumnFrames).toEqual({ max: 0, activeFrom: 'SP4c' });
    expect(THRESHOLDS.R7?.mixedEpochFrames).toEqual({ max: 0, activeFrom: 'SP4c' });
  });

  test('§6.4\'s G1 row names the live parts THRESHOLDS holds activeFrom SP4c', () => {
    const g1 = text.split('\n').find((l) => l.startsWith('| G1 |'));
    expect(g1, 'no G1 row in §6.4').toBeDefined();
    expect(g1).toContain('SP4c gates the Medium live cells (p95, no frame > 33 ms, GPU estimate) over the bench\'s Apply, undo and teleport legs, and re-asserts SP4a\'s and SP4b\'s cells on SP4c\'s code');
    // The three live parts and the G1 row's targets they gate (SP4c spec §8.2).
    const parts: Array<[part: string, max: number, target: string]> = [
      ['mediumLiveP95', 16.7, 'p95 ≤ 16.7 ms'],
      ['mediumLiveOver33', 0, 'no frame > 33 ms'],
      ['mediumLiveGpuMB', 150, 'GPU estimate ≤ 150 MB'],
    ];
    for (const [part, max, target] of parts) {
      expect(THRESHOLDS.G1?.[part], `THRESHOLDS.G1.${part}`).toEqual({ max, activeFrom: 'SP4c' });
      expect(g1, `the G1 row's target ${target}`).toContain(target);
    }
    expect(Object.keys(THRESHOLDS.G1 ?? {}).filter((p) => THRESHOLDS.G1?.[p]?.activeFrom === 'SP4c').sort()).toEqual(parts.map(([p]) => p).sort());
  });

  test('§6.4\'s G2 row and §7\'s terrain Apply line: SP4c records the Apply part, SP10 gates it (SP4c spec §8.2, §8.4, §12)', () => {
    const g2 = text.split('\n').find((l) => l.startsWith('| G2 |'));
    expect(g2, 'no G2 row in §6.4').toBeDefined();
    expect(g2).toContain('terrain Apply: first visible change near the player (SP4c records the Apply part from the bench; SP10 gates it)');
    const apply = text.split('\n').find((l) => l.startsWith('- terrain Apply: first visible change near the player'));
    expect(apply, 'no terrain Apply line in §7').toBeDefined();
    expect(apply).toContain('≤ 0.5 s (recorded from SP4c\'s bench; gated by SP10)');
    // SP5a gates G2's edit part (SP5a spec §6.2), SP5b its flush parts (G2.flush, pinned in the SP5b block), SP5c its
    // paste parts (G2.paste, pinned in the SP5c block); the Apply part has no gated part before SP10.
    expect(Object.keys(THRESHOLDS.G2 ?? {}).filter((p) => THRESHOLDS.G2?.[p]?.activeFrom !== 'SP5b' && THRESHOLDS.G2?.[p]?.activeFrom !== 'SP5c'), 'G2 has no gated Apply part before SP10').toEqual(['editVisibleP95']);
  });

  test('§1\'s test entry lists SP4c\'s test files in their own parentheses, which exist (SP4c spec §8.5, §12)', () => {
    const entry = layoutEntry(/^\s+test\/ unit\/ metrics\//);
    expect(entry).toContain('(SP4c: metrics/apply.metric.ts, integration/apply.test.ts)');
    const named = /\(SP4c: ([^)]*)\)/.exec(entry)![1]!.split(/,\s*/).map((f) => f.trim());
    expect(named).toEqual(['metrics/apply.metric.ts', 'integration/apply.test.ts']);
    for (const f of named) expect(existsSync(`${ROOT_DIR}test/${f}`), `test/${f} does not exist`).toBe(true);
    // SP4b's list still reads alone.
    expect(/\(SP4b: ([^)]*)\)/.exec(entry)![1]).not.toContain('SP4c');
  });

  test('§1 names each SP4c module in its entry, which exists', () => {
    for (const [head, token, file] of SP4C_MODULES) {
      const entry = layoutEntry(head);
      expect(entry, `§1 has no entry matching ${head}`).not.toBe('');
      expect(entry, `§1's ${head} entry does not name ${token}`).toContain(token);
      expect(existsSync(`${ROOT_DIR}${file}`), `${file} does not exist`).toBe(true);
    }
  });

  test('the readout was built and the cache was not, so SP4c\'s cut line moves the cache to SP10 alone (SP4c spec §6.4, §13)', () => {
    // Built: the overlay's header writes the readout (SP4c spec §2.1, §13).
    expect(readFileSync(`${ROOT_DIR}src/ui/world/mapOverlay.ts`, 'utf8')).toContain('readout.textContent = `Regenerating ${stale} / ${readNeeded}`');
    // Not built: no module under src/ names a climate grid (SP2b spec §2.9's per-worker cache).
    const src = readdirSync(`${ROOT_DIR}src`, { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.ts'));
    for (const f of src) expect(readFileSync(`${ROOT_DIR}src/${f}`, 'utf8'), `src/${f} names a climate grid`).not.toMatch(/climate.?grid/i);
    const cut = spEntry('SP4c', 'SP5a').split('\n').find((l) => l.startsWith('- **Cut line:**'));
    expect(cut).toBe('- **Cut line:** the climate-grid cache and the map\'s regeneration readout (→ SP10). The readout was not cut: it shipped in SP4c. The climate-grid cache moved to SP10: in the production check the in-world preview landed within 160 ms of each edit in mode B, against the SP4c spec §6.4\'s 500 ms, and the user found the map in mode B acceptable.');
    expect(text).toContain('SP4c climate-grid cache → SP10 (moved: the in-world preview\'s `lastLatencyMs` stayed within the SP4c spec §6.4\'s 500 ms and the user found the map in mode B acceptable); SP4c map\'s regeneration readout → SP10 (delivered in SP4c, so nothing moved);');
    const sp10 = spEntry('SP10', 'SP11').split('\n');
    const received = sp10.find((l) => l.startsWith('- Received from SP4c (its spec §6.4, §13; amended by SP4c):'));
    expect(received, 'SP10 has no "Received from SP4c" line').toBeDefined();
    expect(received).toContain('SP2b\'s climate-grid cache (a per-worker cache of the climate grid, the SP2b spec §2.9) for the map\'s preview while the world regenerates');
    expect(received).not.toContain('readout');
    expect(sp10.find((l) => l.startsWith('- **Exit:**'))).toContain('the climate-grid cache received from SP4c');
  });

  test('§1\'s ci.yml line names the metrics-fast shards beside the unit shards (SP4c spec §9\'s CI note)', () => {
    const entry = layoutEntry(/^\s+\.github\/workflows\/ci\.yml /);
    // The unit shards' count moved to 'master spec amendments (SP6b §15)' (SP6b Task 58: four), and the parenthesis's end
    // with it (SP6b's clause).
    expect(entry).toContain(' unit shards (`.github/scripts/unitShards.mjs`), the metrics-fast shards (`.github/scripts/fastShards.mjs`) and the metrics-quick shards (cached)');
    expect(entry).toContain('(amended 2026-10-20: parallel CI jobs; SP4b: the unit shards; SP4c: the metrics-fast shards;');
    expect(existsSync(`${ROOT_DIR}.github/scripts/fastShards.mjs`)).toBe(true);
  });
});

describe('master spec amendments (SP5a §9)', () => {
  /** [§1 entry head, the token its entry holds, the file on disk]; Tasks 2, 7-10, 20, 22, 23, 26-28, 31, 36, 38 and 45b append theirs. */
  const SP5A_MODULES: Array<[head: RegExp, token: string, file: string]> = [
    [/^\s+blocks\/kinds\.ts /, 'tags.ts (SP5a)', 'src/world/blocks/tags.ts'],
    [/^\s+light\/initial\.ts /, 'relight.ts (SP5a)', 'src/light/relight.ts'],
    [/^\s+sim\/fluidSim\.ts /, 'edits.ts diffStore.ts (SP5a)', 'src/sim/diffStore.ts'],
    [/^\s+sim\/fluidSim\.ts /, 'edits.ts diffStore.ts (SP5a)', 'src/sim/edits.ts'],
    [/^\s+workers\/protocol\.ts /, 'sim.worker.ts simHandler.ts (SP5a)', 'src/workers/sim.worker.ts'],
    [/^\s+coordinator\.ts /, 'simClient.ts (SP5a)', 'src/engine/simClient.ts'],
    [/^\s+mesh\/greedy\.ts /, 'boxes.ts (SP5a, provisional until SP8d)', 'src/mesh/boxes.ts'],
    [/^\s+blocks\/kinds\.ts /, 'provisionalBoxes.ts (SP5a, provisional until SP8d)', 'src/world/blocks/provisionalBoxes.ts'],
    [/^\s+player\/fly\.ts /, 'walk.ts physics.ts raycast.ts interaction.ts hotbar.ts sprintTap.ts (SP5a)', 'src/player/raycast.ts'],
    [/^\s+player\/fly\.ts /, 'walk.ts physics.ts raycast.ts interaction.ts hotbar.ts sprintTap.ts (SP5a)', 'src/player/interaction.ts'],
    [/^\s+player\/fly\.ts /, 'walk.ts physics.ts raycast.ts interaction.ts hotbar.ts sprintTap.ts (SP5a)', 'src/player/hotbar.ts'],
    [/^\s+player\/fly\.ts /, 'walk.ts physics.ts raycast.ts interaction.ts hotbar.ts sprintTap.ts (SP5a)', 'src/player/walk.ts'],
    [/^\s+player\/fly\.ts /, 'walk.ts physics.ts raycast.ts interaction.ts hotbar.ts sprintTap.ts (SP5a)', 'src/player/physics.ts'],
    [/^\s+player\/fly\.ts /, 'walk.ts physics.ts raycast.ts interaction.ts hotbar.ts sprintTap.ts (SP5a)', 'src/player/sprintTap.ts'],
    [/^\s+ui\/world\/\* /, 'buildHud.ts blockHistory.ts (SP5a)', 'src/ui/world/buildHud.ts'],
    [/^\s+ui\/world\/\* /, 'buildHud.ts blockHistory.ts (SP5a)', 'src/ui/world/blockHistory.ts'],
    [/^\s+renderer\.ts /, 'selection.ts (SP5a)', 'src/render/selection.ts'],
    [/^\s+ui\/shell\.ts /, 'palette.ts (SP5a)', 'src/ui/palette.ts'],
    [/^\s+test\/ unit\/ metrics\//, '(SP5a: metrics/edit.metric.ts, integration/edit.test.ts)', 'test/metrics/edit.metric.ts'],
    [/^\s+test\/ unit\/ metrics\//, '(SP5a: metrics/edit.metric.ts, integration/edit.test.ts)', 'test/integration/edit.test.ts'],
  ];

  test('the split', () => {
    expect(text).toContain('SP5 was split on 2026-10-27 into SP5a (build and walk), SP5b (saved worlds) and SP5c (the selection tool), proposed in brainstorming because it grew past M and accepted by the user ("Vamos con esta partición")');
    const sp5a = spEntry('SP5a', 'SP5b');
    expect(sp5a.startsWith('**SP5a — Build and walk** (L; SP4b, SP4c). Spec: `2026-10-27-sp5a-build-and-walk-design.md`'), 'the SP5a header').toBe(true);
    expect(sp5a).toContain('**Deliverable:** build and walk in the world; edits kept for the session.');
    expect(sp5a).toContain('**Exit:** as the SP5a spec §12');
    expect(sp5a).toContain('walk mode\'s teleport (the SP4c spec §3.5)');
    expect(sp5a.split('\n').some((l) => l.startsWith('- **Cut line:** palette search (→ SP10)')), 'the SP5a entry has no `- **Cut line:** palette search (→ SP10)` line').toBe(true);
    // Moved from the SP4b block: SP5a does not carry the old SP5 entry's conditional either.
    expect(sp5a).not.toContain('If SP4b\'s cut line moved');
    expect(text).toContain('SP4b deferred-reclamation primitive → SP5 (delivered in SP4b, so nothing moved);');
    const critical = text.split('\n').find((l) => l.startsWith('Critical path: '));
    expect(critical).toContain('SP4c → SP5a → SP5b → SP5c → ');
  });

  test('SP7 hands swimming and the buckets to SP5a; SP10, SP8b1 and SP8b3 receive from SP5a', () => {
    // SP7's entry is SP7a's and SP7b's since the SP7a split (SP7a spec §15.1); SP7b's is SP7b's, SP7c's and SP7d's since
    // the SP7b split (SP7b spec §15.1); SP7c's is SP7c's and SP7e's since the SP7c split (the SP7c spec §15.1); SP7d's is
    // SP7d's and SP7f's since the SP7d split (the SP7d spec §13).
    for (const sp7 of [spEntry('SP7a', 'SP7b'), spEntry('SP7b', 'SP7c'), spEntry('SP7c', 'SP7d'), spEntry('SP7d', 'SP7e'), spEntry('SP7e', 'SP7f'), spEntry('SP7f', 'SP8a')]) {
      expect(sp7).not.toContain('swimming');
      expect(sp7).not.toContain('the empty bucket');
    }
    expect(spEntry('SP10', 'SP11').split('\n').some((l) => l.startsWith('- Received from SP5a (its spec §10; amended by SP5a): sneaking')), 'SP10 has no "Received from SP5a" line').toBe(true);
    // SP8b's line is SP8b1's (the generated value) and SP8b3's (the generated emitters) since the SP8b split (SP8b1 spec §11).
    for (const [id, entry, phrase] of [
      ['SP8b1', spEntry('SP8b1', 'SP8b2'), 'a voxel\'s generated value is D\'s output before the diff overlay'],
      ['SP8b3', spEntry('SP8b3', 'SP8c1'), 'generated emitters (glow lichen, glow berries, lava lakes) set `REC_DIFF_FLAG`\'s scan gate or replace it'],
    ] as const) {
      const received = entry.split('\n').find((l) => l.startsWith('- Received from SP5a (its spec §10, D20, D23):'));
      expect(received, `${id} has no "Received from SP5a" line`).toBeDefined();
      expect(received, `${id}'s "Received from SP5a" line`).toContain(phrase);
    }
  });

  test('§0.7, §2.5\'s setLight and §3.7 name SP5a and SP5c', () => {
    expect(text).toContain('region editing tools beyond SP5c\'s selection tool (sphere fill, brushes)');
    const setLight = text.split('\n').find((l) => l.trimStart().startsWith('setLight(sy:number'));
    expect(setLight, 'no `setLight(sy:number …` line in §2.5').toBeDefined();
    expect(setLight).toContain('SP5a\'s relight');
    const at = text.indexOf('### 3.7 surfaceEstimate and surfaceWaterLevel');
    expect(text.slice(at, text.indexOf('### 3.8 ', at))).toContain('in walk mode (SP5a)');
  });

  test('the SP8a header runs in parallel with SP5a-SP7f, and SP8d\'s needs SP5a for boxes', () => {
    // SP5a-SP7f since the SP7d split (the SP7d spec §14 item 8); the boxes are SP8d's since the SP8a split (SP8a spec §13).
    expect(spEntry('SP8a', 'SP8b1')).toContain('in parallel with SP5a-SP7f');
    expect(spEntry('SP8d', 'SP9')).toContain('SP5a for collision/raycast/orientation against boxes');
  });

  test('the split\'s other §10 lines, §2.3 and §4.12\'s deferred parts (SP5a spec §9; risk 1\'s Kill line moved to the SP5b block)', () => {
    // The SP6 and SP7 headers moved to the SP6a describe (the split).
    expect(spEntry('SP8c1', 'SP8c2').startsWith('**SP8c1 — Effects and ambience** (L; SP7a, SP5a;'), 'the SP8c1 header').toBe(true);
    expect(spEntry('SP8d', 'SP9')).toContain('the replacement of SP5a\'s provisional boxes, glass frame and log-end layer');
    expect(spEntry('SP4a', 'SP4b')).toContain('(the full start and worlds menu is SP5b\'s)');
    const parallel = text.split('\n').find((l) => l.startsWith('In parallel: '));
    expect(parallel).toContain('the block shapes are SP8d, after SP8a and SP5a)');
    const visible = text.split('\n').find((l) => l.startsWith('Visible value in every SP: '));
    expect(visible).toContain('building and walking in SP5a, saved worlds in SP5b, the selection tool in SP5c');
    expect(visible).toContain('→ IDB → reload in SP3a-SP5b');
    const reclamation = text.split('\n').find((l) => l.startsWith('**Reclamation.**'));
    expect(reclamation).toContain('SP5a\'s sim worker 15');
    expect(reclamation).not.toMatch(/\bSP5's/);
    const at412 = text.indexOf('### 4.12 ');
    const s412 = text.slice(at412, text.indexOf('### 4.13 ', at412));
    expect(s412).toContain(`schedules fluid ticks for each edited voxel and its 6 neighbours ${SP7E_ADDS.step2}`);
    expect(s412).toContain('RMB on a door, trapdoor or fence gate toggles `open` (both door halves) instead of placing (SP8d)');
    expect(s412).toContain('(two entries for doors and double plants, applied atomically; SP8d)');
  });

  test('§2.2\'s box-model, tags, ice and enum-code lines name SP5a (SP5a spec §9)', () => {
    const at = text.indexOf('### 2.2 ');
    const s22 = text.slice(at, text.indexOf('### 2.3 ', at));
    expect(s22).toContain('(SP5a: torch, wall torch and ladder use SHAPE box with provisional boxes and FULL_FACES 0, so a torch\'s light leaves its voxel)');
    expect(s22).toContain('in SP5a, in `tags.ts`, with `SLIPPERY` and `CLIMBABLE`');
    expect(s22).not.toContain('`category` in SP5,');
    expect(s22).toContain('(SP5a appends `ice`)');
    expect(s22).toContain(', wool 12 (SP5a; a value list only appends, and no code changes)');
  });

  test('§2.5\'s interface ColumnWriter names replaceBlocks and setDiffFlag (SP5a spec §2.2, §2.5, §9)', () => {
    const at = text.indexOf('interface ColumnWriter {');
    expect(at, 'no `interface ColumnWriter {` in §2.5').toBeGreaterThanOrEqual(0);
    const writer = text.slice(at, text.indexOf('interface ProtoWriter', at));
    expect(writer).toContain('replaceBlocks(sy:number, blocks:Uint16Array, fluid:Uint8Array): void /* copy-on-write, blocks and fluid only (SP5a) */');
    expect(writer).toContain('setDiffFlag(): void /* REC_DIFF_FLAG (SP5a) */');
  });

  test('§2.7\'s generated value is read from the retained proto (SP5a spec §2.4, D20, §9)', () => {
    const at = text.indexOf('### 2.7 ');
    const s27 = text.slice(at, text.indexOf('## 3. Generation', at));
    expect(s27).toContain('so reverting removes the entry (SP5a: an edit equal to the column\'s current generated value, read from its retained proto, removes the entry)');
  });

  test('risk 7 names SP5a\'s edit gate in place of the edits-during-light fuzz (SP5a spec §2.1, §9)', () => {
    const at8 = text.indexOf('## 8. Risks');
    const risk7 = text.slice(at8).split('\n').find((l) => l.startsWith('7. '));
    expect(risk7, 'no risk 7 in §8').toBeDefined();
    expect(risk7).toContain('edits never run beside a light job that reads them (SP5a\'s edit gate), and L3 checks incremental against full light after random edits');
    expect(risk7).not.toContain('edits-during-light fuzz');
  });

  test('§4.17\'s Fly line and §5.9 name SP5a\'s wheel, Ctrl+wheel and Ctrl+Z / Ctrl+Y (SP5a spec §4.1, §4.5, §9)', () => {
    const at417 = text.indexOf('### 4.17 Player');
    const fly = text.slice(at417, text.indexOf('### 4.18 ', at417)).split('\n').find((l) => l.startsWith('- **Fly:**'));
    expect(fly, 'no `- **Fly:**` line in §4.17').toBeDefined();
    expect(fly).toContain('until SP5a\'s hotbar took the wheel; Ctrl+wheel and `+`/`-` since SP5a');
    expect(fly).not.toContain('SP5 choosing its modifier');
    const at59 = text.indexOf('### 5.9 Controls');
    const s59 = text.slice(at59, text.indexOf('## 6. ', at59));
    expect(s59).toContain('Ctrl+Z / Ctrl+Y (blocks while the world owns the controls, the map\'s settings while the map does; SP5a)');
    expect(s59).toContain('1-9 and wheel (hotbar), Ctrl+wheel and `+`/`-` (fly speed)');
    expect(s59.match(/\(fly speed\)/g), '§5.9 names the fly speed once').toHaveLength(1);
  });

  test('§4.17\'s Fly line and §5.9 name the sprint on R or a double-tapped W, not Ctrl (Task 45b: Ctrl+W closes the tab; SP5a spec §9)', () => {
    const at417 = text.indexOf('### 4.17 Player');
    const fly = text.slice(at417, text.indexOf('### 4.18 ', at417)).split('\n').find((l) => l.startsWith('- **Fly:**'));
    expect(fly, 'no `- **Fly:**` line in §4.17').toBeDefined();
    expect(fly).toContain('sprint ×4 on R or a double-tapped W (SP5a; Ctrl until then)');
    expect(fly).not.toContain('Ctrl sprint');
    const at59 = text.indexOf('### 5.9 Controls');
    const s59 = text.slice(at59, text.indexOf('## 6. ', at59));
    expect(s59).toContain('R or double-tap W (sprint; SP5a, Ctrl+W closes the tab)');
    expect(s59).not.toContain('Ctrl (sprint)');
  });

  test('§4.12\'s Actions name the body in flight and hold to repeat (SP5a spec §4.1, §4.2, D6, §9)', () => {
    const at412 = text.indexOf('### 4.12 ');
    const s412 = text.slice(at412, text.indexOf('### 4.13 ', at412));
    const actions = s412.split('\n').find((l) => l.startsWith('**Actions.**'));
    expect(actions, 'no `**Actions.**` line in §4.12').toBeDefined();
    expect(actions).toContain('(SP5a: the player\'s body counts in flight too; one action per click, or, with the \'Hold mouse button to repeat\' setting, repeated while held: break every 0.3 s, place every 0.2 s)');
  });

  test('§4.17\'s Walk lines name the in-water gravity, lava, the unstuck rule, the 20 Hz values and SLIPPERY (SP5a spec §3.2, D2-D5, D29, §9)', () => {
    const at417 = text.indexOf('### 4.17 Player');
    const s417 = text.slice(at417, text.indexOf('### 4.18 ', at417)).split('\n');
    const walk = s417.findIndex((l) => l.startsWith('- **Walk:**'));
    expect(walk, 'no `- **Walk:**` line in §4.17').toBeGreaterThanOrEqual(0);
    const lines: string[] = [];
    for (let i = walk + 1; i < s417.length && s417[i]!.startsWith('  - '); i++) lines.push(s417[i]!);
    const swim = lines.find((l) => l.startsWith('  - swimming:'));
    expect(swim).toBe('  - swimming: fluids never collide, in-water gravity 0.005 per tick and drag 0.8 (SP5a, its Point 5; the alternative: a 0.005 lift while the eye is under water); lava: gravity 0.02, drag 0.5;');
    expect(lines.join('\n')).not.toContain('buoyancy');
    expect(lines).toContain('  - unstuck scan at F, after a teleport and on any tick the body intersects a colliding block (SP5a): up at most 3 blocks, then at the same height its own cell and the four beside, then up with no limit but the top of the flight (SP7e); near plane 0.05;');
    expect(lines.join('\n')).not.toContain('unstuck scan upward at spawn');
    expect(lines[lines.length - 1]).toBe('  - the SP5a spec §3.2\'s per-tick values at a fixed 20 Hz; `SLIPPERY` blocks (ice, packed ice) slip 0.98.');
  });

  test('§6.4\'s E1-E6 row splits edit→unload→reload between SP5a and SP5b (SP5a spec §6.1, §9)', () => {
    const e = text.split('\n').find((l) => l.startsWith('| E1-E6 |'));
    expect(e, 'no E1-E6 row in §6.4').toBeDefined();
    expect(e).toContain('edit→unload→reload returns the latest diff (the session part SP5a, the flush part SP5b)');
  });

  test('§6.4\'s G2 row and §4.12\'s Target: the edit part gated from SP5a\'s bench leg L10 (SP5a spec §6.2, D26, §9)', () => {
    const g2 = text.split('\n').find((l) => l.startsWith('| G2 |'));
    expect(g2, 'no G2 row in §6.4').toBeDefined();
    expect(g2).toContain('edit → visible p95 (the edit part gated from SP5a\'s bench leg L10)');
    expect(g2, 'the G2 row\'s edit target').toContain('≤ 50 ms');
    const at412 = text.indexOf('### 4.12 ');
    const s412 = text.slice(at412, text.indexOf('### 4.13 ', at412));
    const target = s412.split('\n').find((l) => l.startsWith('Target:'));
    expect(target, 'no `Target:` line in §4.12').toBeDefined();
    expect(target).toContain('(SP5a: gated from the bench\'s L10)');
    expect(THRESHOLDS.G2?.editVisibleP95, 'THRESHOLDS.G2.editVisibleP95').toEqual({ max: 50, activeFrom: 'SP5a' });
  });

  test('§1 names each SP5a module in its entry, which exists', () => {
    for (const [head, token, file] of SP5A_MODULES) {
      const entry = layoutEntry(head);
      expect(entry, `§1 has no entry matching ${head}`).not.toBe('');
      expect(entry, `§1's ${head} entry does not name ${token}`).toContain(token);
      expect(existsSync(`${ROOT_DIR}${file}`), `${file} does not exist`).toBe(true);
    }
  });

  test('§4.13\'s read-through passes the D job\'s diff, cloned with the decorate message (SP5a spec §2.5, §9)', () => {
    const at = text.indexOf('### 4.13 ');
    const readThrough = text.slice(at, text.indexOf('### 4.14 ', at)).split('\n').find((l) => l.startsWith('- **Read-through:**'));
    expect(readThrough, 'no `- **Read-through:**` line in §4.13').toBeDefined();
    expect(readThrough).toContain('passes it in the job (SP5a: cloned with the decorate message; only the sim\'s diff reply is transferred)');
    expect(readThrough).not.toContain('transfers it in the job');
  });

  test('palette search was built, so SP5a\'s cut line was not taken and nothing moved to SP10 (SP5a spec §11)', () => {
    // Built: the palette's search box filters its groups by the typed text (SP5a spec §4.4).
    const palette = readFileSync(`${ROOT_DIR}src/ui/palette.ts`, 'utf8');
    expect(palette).toContain('search.type = \'search\';');
    expect(palette).toContain('paletteGroups(search.value)');
    const cut = spEntry('SP5a', 'SP5b').split('\n').find((l) => l.startsWith('- **Cut line:**'));
    expect(cut).toBe('- **Cut line:** palette search (→ SP10). It was not taken: palette search shipped in SP5a, so nothing moved.');
    expect(text).toContain('SP5a palette search → SP10 (delivered in SP5a, so nothing moved);');
    const received = spEntry('SP10', 'SP11').split('\n').find((l) => l.startsWith('- Received from SP5a (its spec §10; amended by SP5a):'));
    expect(received, 'SP10 has no "Received from SP5a" line').toBeDefined();
    expect(received).not.toContain('palette search if');
    expect(received).toContain('Palette search, SP5a\'s cut line, was delivered in SP5a, so nothing moved here.');
  });

  test('a bare SP5 is left only in the §10 split paragraph and the pinned historical receivers (SP5a spec §8)', () => {
    const kept = ['SP5 was split on '];
    const historical = ['SP4b deferred-reclamation primitive → SP5', '- **Cut line:** deferred reclamation\'s primitive (→ SP5)'];
    const bare = text.split('\n').filter((l) => /\bSP5\b/.test(l));
    for (const l of bare) {
      if (kept.some((k) => l.startsWith(k))) continue;
      const rest = historical.reduce((s, h) => s.split(h).join(''), l);
      expect(rest, `a bare SP5 outside the split and the historical receivers: ${l.slice(0, 120)}`).not.toMatch(/\bSP5\b/);
    }
    for (const k of kept) expect(bare.some((l) => l.startsWith(k)), `no line starts with ${k}`).toBe(true);
    for (const h of historical) expect(bare.some((l) => l.includes(h)), `no line holds ${h}`).toBe(true);
  });
});

describe('master spec amendments (SP5b §9)', () => {
  /** [§1 entry head, the token its entry holds, the file on disk]; Tasks 2, 3, 4, 6, 10, 12, 19, 20, 22, 24, 26, 27, 28 and 30 append theirs. */
  const SP5B_MODULES: Array<[head: RegExp, token: string, file: string]> = [
    [/^\s+persist\/kv\.ts /, 'kvContract.ts diffCodec.ts wiworld.ts saves.ts (SP5b)', 'src/persist/kv.ts'],
    [/^\s+persist\/kv\.ts /, 'kvContract.ts diffCodec.ts wiworld.ts saves.ts (SP5b)', 'src/persist/memory.ts'],
    [/^\s+persist\/kv\.ts /, 'kvContract.ts diffCodec.ts wiworld.ts saves.ts (SP5b)', 'src/persist/kvContract.ts'],
    [/^\s+persist\/kv\.ts /, 'kvContract.ts diffCodec.ts wiworld.ts saves.ts (SP5b)', 'src/persist/diffCodec.ts'],
    [/^\s+persist\/kv\.ts /, 'kvContract.ts diffCodec.ts wiworld.ts saves.ts (SP5b)', 'src/persist/saves.ts'],
    [/^\s+persist\/kv\.ts /, 'idb.ts memory.ts kvContract.ts diffCodec.ts wiworld.ts saves.ts (SP5b)', 'src/persist/idb.ts'],
    [/^\s+ui\/world\/\* /, 'stateBounds.ts autosave.ts worldLock.ts modifyMode.ts places.ts placeDialog.ts (SP5b)', 'src/ui/world/stateBounds.ts'],
    [/^\s+ui\/world\/\* /, 'stateBounds.ts autosave.ts worldLock.ts modifyMode.ts places.ts placeDialog.ts (SP5b)', 'src/ui/world/autosave.ts'],
    [/^\s+ui\/world\/\* /, 'stateBounds.ts autosave.ts worldLock.ts modifyMode.ts places.ts placeDialog.ts (SP5b)', 'src/ui/world/worldLock.ts'],
    [/^\s+ui\/shell\.ts /, 'worldsMenu.ts settingsPanel.ts (SP5b)', 'src/ui/worldsMenu.ts'],
    [/^\s+persist\/kv\.ts /, 'kvContract.ts diffCodec.ts wiworld.ts saves.ts (SP5b)', 'src/persist/wiworld.ts'],
    [/^\s+ui\/common\/\* /, 'files.ts (SP5b: downloadBlob, readBinaryFile)', 'src/ui/common/files.ts'],
    [/^\s+ui\/world\/\* /, 'stateBounds.ts autosave.ts worldLock.ts modifyMode.ts places.ts placeDialog.ts (SP5b)', 'src/ui/world/modifyMode.ts'],
    [/^\s+engine\/\s/, '(SP5b: session.ts\'s setWritable)', 'src/engine/session.ts'],
    [/^\s+ui\/world\/\* /, 'stateBounds.ts autosave.ts worldLock.ts modifyMode.ts places.ts placeDialog.ts (SP5b)', 'src/ui/world/places.ts'],
    [/^\s+ui\/world\/\* /, 'stateBounds.ts autosave.ts worldLock.ts modifyMode.ts places.ts placeDialog.ts (SP5b)', 'src/ui/world/placeDialog.ts'],
    [/^\s+ui\/map\/\* /, 'placesTab.ts (SP5b)', 'src/ui/map/placesTab.ts'],
    [/^\s+ui\/shell\.ts /, 'worldsMenu.ts settingsPanel.ts (SP5b)', 'src/ui/settingsPanel.ts'],
    [/^\s+test\/ unit\/ metrics\//, '(SP5b: metrics/persist.metric.ts; since SP7f', 'test/metrics/persist.metric.ts'],
    [/^\s+test\/ unit\/ metrics\//, 'E6 and E7 in metrics/persistCopies.metric.ts, on harness/persistCases.ts)', 'test/metrics/persistCopies.metric.ts'],
  ];

  test('§10\'s SP5b entry and its receivers (SP5b spec §9, §11)', () => {
    const sp5b = spEntry('SP5b', 'SP5c');
    expect(sp5b.startsWith('**SP5b — Saved worlds** (L; SP5a). Spec: `2026-10-29-sp5b-saved-worlds-design.md`'), 'the SP5b header').toBe(true);
    expect(sp5b).toContain('saved places as a section of each saved world\'s map');
    expect(sp5b).toContain('the Settings screen (G; Graphics and Controls)');
    expect(sp5b).toContain('**Exit:** as the SP5b spec §12 (E1-E4, E5\'s flush part, E6 as redefined there, E7; the failure criteria\'s gates `G2.flush` and `G1.enter`, with the SP5b spec\'s thresholds; the user\'s check)');
    expect(sp5b.split('\n').some((l) => l.startsWith('- **Cut line:** the Load list\'s place count ("· n places" on Load world\'s rows) (→ SP10)')), 'the SP5b entry has no `- **Cut line:** the Load list\'s place count` line').toBe(true);
    expect(text).toContain('SP5a palette search → SP10 (delivered in SP5a, so nothing moved); SP5b worlds-menu polish (the Load list\'s place count) → SP10');
    expect(spEntry('SP10', 'SP11').split('\n').some((l) => l.startsWith('- Received from SP5b (its spec §10; amended by SP5b): the preset library (master §2.7\'s `presets` store); touchpad sensitivity in Settings\' Controls tab (the SP4a spec :729)')), 'SP10 has no "Received from SP5b" line').toBe(true);
    // SP8c's tab is SP8c1's and its packs SP8c3's since the SP8c split (SP8c1 spec §12).
    expect(spEntry('SP8c1', 'SP8c2')).toContain('Adds the **Audio** tab to SP5b\'s `ui/settingsPanel.ts`');
    expect(spEntry('SP8c3', 'SP8d')).toContain('(the `packs` store, by a `wi10` version bump)');
    for (const part of [spEntry('SP8c1', 'SP8c2'), spEntry('SP8c2', 'SP8c3'), spEntry('SP8c3', 'SP8d')]) expect(part).not.toContain('Creates `ui/settingsPanel.ts`');
    expect(spEntry('SP11', 'SP12')).toContain('fills SP5b\'s Graphics tab: the quality preset and the greyed rows (fog distance, clouds, shadows)');
    expect(spEntry('SP5c', 'SP6a')).toContain('(stored in IndexedDB `wi10`, its `meta` store or a store of its own by a version bump; a paste is one block-history step, which SP5b persists)');
  });

  test('§10\'s Exit names `G2.flush` and `G1.enter`, and THRESHOLDS holds their rows as SP5b spec §6.2 and §12 state them (SP5b spec §6.2, §12, D28)', () => {
    expect(spEntry('SP5b', 'SP5c')).toContain('the failure criteria\'s gates `G2.flush` and `G1.enter`, with the SP5b spec\'s thresholds');
    const sp5b = readFileSync(fileURLToPath(new URL('../../docs/superpowers/specs/2026-10-29-sp5b-saved-worlds-design.md', import.meta.url)), 'utf8');
    const flushRow = sp5b.split('\n').find((l) => l.startsWith('| saving stutters while building |'));
    expect(flushRow, 'no `saving stutters while building` row in SP5b §6.2').toBeDefined();
    const exitFlush = sp5b.split('\n').find((l) => l.startsWith('| saving does not stutter: `G2.flush`'));
    expect(exitFlush, 'no `G2.flush` criterion in SP5b §12').toBeDefined();
    // The five gated G2.flush parts: the §6.2 row's limit and the §12 criterion's, each equal to THRESHOLDS.
    const flush: Array<[part: string, max: number, row: string, exit: string]> = [
      ['over33Added', 1, '`over33Added` (the "on" parts\' sum − the "off" parts\') max 1', '`over33Added` ≤ 1'],
      ['p95AddedMs', 4.17, '`p95AddedMs` (the "on" parts\' mean p95 − the "off" parts\') max 4.17', '`p95AddedMs` ≤ 4.17'],
      ['editVisibleAddedMs', 8.33, '`editVisibleAddedMs` (the same difference of `editVisibleP95`) max 8.33', '`editVisibleAddedMs` ≤ 8.33'],
      ['flushEditVisibleP95', 50, '`flushEditVisibleP95` (the larger of the "on" parts\' `editVisibleP95`', '`flushEditVisibleP95` ≤ 50'],
      ['replyDuringFlushP95Ms', 5, '`replyDuringFlushP95Ms` max 5', '`replyDuringFlushP95Ms` ≤ 5'],
    ];
    for (const [part, max, row, exit] of flush) {
      expect(THRESHOLDS.G2?.[part], `THRESHOLDS.G2.${part}`).toEqual({ max, activeFrom: 'SP5b' });
      expect(flushRow, `SP5b §6.2's G2.flush ${part}`).toContain(row);
      expect(exitFlush, `SP5b §12's G2.flush ${part}`).toContain(exit);
    }
    expect(flushRow).toContain(') max 50 (G2)');
    // The sixth, `flushMainP95Ms` max 0.3, was held pending the user's check (D28, R10; Task 34's log line) and is recorded,
    // not gated, as the user's check decided (R16, Task 38): recorded by G2.flush, not a row, and §6.2, §12, the Threshold
    // log and the exit evidence say so.
    const decided = 'the user\'s check decided it under D28 on 2026-11-01 (R16; the user: "Accept, record only"';
    expect(flushRow).toContain('`flushMainP95Ms` max 0.3');
    expect(flushRow).toContain(`recorded, not gated, and not in the lock: it missed after lever 18c, the user chose on 2026-10-30 to continue and decide at the end (D28, the controller's ruling R10), and ${decided}`);
    expect(flushRow).not.toContain('held pending the user\'s check and not in the lock');
    expect(exitFlush).toContain('`flushMainP95Ms` ≤ 0.3');
    expect(exitFlush).toContain(`is recorded, not gated: it was held pending the user's check (D28, R10), and ${decided}`);
    expect(exitFlush).not.toContain('Task 38 records the user\'s verdict');
    expect(THRESHOLDS.G2?.flushMainP95Ms, 'THRESHOLDS.G2.flushMainP95Ms is recorded, not gated').toBeUndefined();
    const log = sp5b.slice(sp5b.indexOf('## Threshold log'));
    expect(log).toContain('flushMainP95Ms max 0.3 (G2.flush) is held pending the user\'s check (D28, R10)');
    expect(log).toContain('flushMainP95Ms max 0.3 (G2.flush) is recorded, not gated: the user\'s check decided it under D28 (R16; the user: "Accept, record only"; no stutter noticed while building or breaking; measured 0.47-0.485 ms on the Iris Xe Chrome files), closing the hold of Task 34\'s line; no lock change.');
    expect(sp5b.slice(0, sp5b.indexOf('## Threshold log'))).toContain('- **`flushMainP95Ms` max 0.3, decided** (D28, the controller\'s ruling R16, closing R10\'s hold): the user\'s answer, "Accept, record only".');
    expect(Object.keys(THRESHOLDS.G2 ?? {}).filter((p) => THRESHOLDS.G2?.[p]?.activeFrom === 'SP5b').sort()).toEqual(flush.map(([p]) => p).sort());
    // G1.enter: `enterRatio` max 1.10.
    const enterRow = sp5b.split('\n').find((l) => l.startsWith('| entering a saved world clearly slower than a new one |'));
    expect(enterRow, 'no `entering a saved world` row in SP5b §6.2').toBeDefined();
    expect(enterRow).toContain('`G1.enter`: `enterRatio` = the median of the five kept pairs\' ratios (b) / (a), max 1.10');
    expect(sp5b).toContain('`G1.enter` `enterRatio` ≤ 1.10 against the same world opened unsaved at the same pose');
    expect(THRESHOLDS.G1?.enterRatio, 'THRESHOLDS.G1.enterRatio').toEqual({ max: 1.10, activeFrom: 'SP5b' });
    expect(Object.keys(THRESHOLDS.G1 ?? {}).filter((p) => THRESHOLDS.G1?.[p]?.activeFrom === 'SP5b')).toEqual(['enterRatio']);
  });

  test('the place count was built, so SP5b\'s cut line was not taken and nothing moved to SP10 (SP5b spec §11)', () => {
    // Built: Load world's rows carry "· n places", and "· 1 place" for one (SP5b spec §1.3, D3).
    const menu = readFileSync(`${ROOT_DIR}src/ui/worldsMenu.ts`, 'utf8');
    expect(menu).toContain('row.places > 0 ? ` · ${row.places} ${row.places === 1 ? \'place\' : \'places\'}` : \'\'');
    const cut = spEntry('SP5b', 'SP5c').split('\n').find((l) => l.startsWith('- **Cut line:**'));
    expect(cut).toBe('- **Cut line:** the Load list\'s place count ("· n places" on Load world\'s rows) (→ SP10). It was not taken: the place count shipped in SP5b, so nothing moved.');
    expect(text).toContain('SP5b worlds-menu polish (the Load list\'s place count) → SP10 (delivered in SP5b, so nothing moved);');
  });

  test('§2.7\'s `ColumnDiffV1` header genKey is informative (SP5b spec D21, §9)', () => {
    const at = text.indexOf('### 2.7 ');
    const s27 = text.slice(at, text.indexOf('## 3. Generation', at));
    expect(s27.split('\n').some((l) => l === '- header `{v:1, genKey:u32x2, sections:u8}`, its genKey (informative: entries apply under any generator, SP5b);'), 'no informative-genKey header line in §2.7').toBe(true);
  });

  test('§2.7\'s `.wiworld` header is SP5b\'s: the format, the three records and the records by colKey (SP5b spec §2.4, D23, §9)', () => {
    const at = text.indexOf('### 2.7 ');
    const lines = text.slice(at, text.indexOf('## 3. Generation', at)).split('\n');
    const head = lines.indexOf('**Export `.wiworld`.** A gzip `CompressionStream` over:');
    expect(head, 'no `.wiworld` paragraph in §2.7').toBeGreaterThan(-1);
    expect(lines.slice(head + 1, head + 4)).toEqual([
      '- `"WI10"`, `u32 version` = 2 (1 before SP7e; both are read), `u32 headerLen`;',
      '- header: UTF-8 canonical JSON `{format: \'wi10-world\', world, state, history}`: the `worlds` record without `id` (its `stateTable` describes the records\' ids), the `state` record without `worldId`, and the `history` record (SP5b);',
      '- records `i32 cx, i32 cz, u32 len, bytes`, one per edited column, sorted by colKey (the stored `ColumnDiffV1`, copied without decoding).',
    ]);
    expect(text).not.toContain('the world record, the full params and the block-state table');
  });

  test('§2.7\'s five IndexedDB stores and their records, the saved params over the profile; §2.2\'s `stateTable` kept equal to the ids on disk (SP5b spec §2.1, D16, D22, D33, §9)', () => {
    const at = text.indexOf('### 2.7 ');
    const s27 = text.slice(at, text.indexOf('## 3. Generation', at));
    const lines = s27.split('\n');
    // The header and the `history` line moved to the SP5c describe (SP5c spec §5: `wi10` v2's `historySteps`).
    expect(lines.some((l) => l.startsWith('- `worlds`: key `id`, `{id, name, seedText, seed: [lo, hi], profile, params, schemaVersion, paramsHash, generatorVersion, genKey, stateTable: string[], created, backupOf: string | null}`') && l.endsWith(' and at an open whose `stateTable` differs from today\'s or whose schema number is not today\'s (SP7e));')), 'no `worlds` record line in §2.7').toBe(true);
    expect(lines.some((l) => l.startsWith('- `state`: key `worldId`, `{worldId, flushSeq, updated, player: {x, y, z, yaw, pitch, mode, speed} | null, time: {t, speedIndex}, hotbar: {v: 1, active, slots}, places: Place[]}`')), 'no `state` record line in §2.7').toBe(true);
    expect(lines).toContain('- `diffs`: key `[worldId, colKey]`, `ColumnDiffV1` bytes;');
    // The `meta` line moved to the SP5c describe (SP5c spec §13: the clipboard).
    expect(s27).toContain('`packs` (resource-pack and sound-pack blobs plus manifests, with `kind: \'textures\'|\'sounds\'`) and `presets` are added by a `wi10` version bump when SP8c3\'s sound packs and SP10\'s preset library need them (SP5b) (amended by SP8c1).');
    expect(s27).not.toContain('player:{pos,yaw,pitch,mode}');
    expect(s27).toContain('Saves and `.wiworld` store full params and load as migrate → applyPatch over `resolveProfile(profile)` (SP5b).');
    expect(s27).not.toContain('applyPatch over the defaults');
    const at22 = text.indexOf('### 2.2 ');
    const s22 = text.slice(at22, text.indexOf('### 2.3 ', at22));
    expect(s22).toContain('Each `worlds` record stores `stateTable` (the mapping at save time) (kept equal to the ids on disk: rewritten at an open whose table differs from today\'s, SP5b);');
  });

  test('§4.13\'s World open loads all of the world\'s diffs in one key-range read, and the Prefetch line is gone (SP5b spec D19, §9)', () => {
    const at = text.indexOf('### 4.13 ');
    const lines = text.slice(at, text.indexOf('### 4.14 ', at)).split('\n');
    expect(lines).toContain('- **World open:** the sim worker loads all of the world\'s diffs in one key-range read (SP5b; no prefetch).');
    expect(lines.some((l) => l.startsWith('- **Prefetch:**')), 'a `- **Prefetch:**` line is left in §4.13').toBe(false);
    expect(text).not.toContain('`getAllKeys`');
  });

  test('§4.13\'s Flush writes the dirty diffs, the `state` record and, when changed, the `history` record in one transaction (SP5b spec D16, D18, §9)', () => {
    const at = text.indexOf('### 4.13 ');
    const lines = text.slice(at, text.indexOf('### 4.14 ', at)).split('\n');
    expect(lines).toContain('- **Flush:** every 2 s, and on `visibilitychange` / `pagehide`, the sim worker writes all dirty diffs plus the `state` record (player, time, hotbar, places, `flushSeq`) and, when changed, the `history` record, in **one readwrite transaction**. Commit is confirmed by `oncomplete`, so at most 2 s of edits can be lost. `navigator.storage.persist()` is requested once.');
  });

  test('§4.17 restores the player\'s mode, position, yaw, pitch and flying speed per saved world, after Keys (SP5b spec D4, §3.4 step 5, §9)', () => {
    const at = text.indexOf('### 4.17 Player');
    const lines = text.slice(at, text.indexOf('### 4.18 ', at)).split('\n');
    const restored = lines.indexOf('- **Restored per saved world** (SP5b): the player\'s mode, position, yaw, pitch and flying speed.');
    expect(restored, 'no "Restored per saved world" bullet in §4.17').toBeGreaterThan(-1);
    expect(lines[restored - 1]).toBe('- **Keys:** cleared on blur, and ignored while focus is in a text input.');
  });

  test('§4.12\'s Block undo keeps the last 100 undo and 100 redo steps per world across reloads, and the hotbar persists in the `state` store (SP5b spec D6, §3.4 step 6, §9)', () => {
    const at412 = text.indexOf('### 4.12 ');
    const s412 = text.slice(at412, text.indexOf('### 4.13 ', at412));
    const lines = s412.split('\n');
    expect(lines).toContain('**Block undo** (SP5a): Ctrl+Z / Ctrl+Y undo and redo block edits while the world owns the controls, the last 100 undo and 100 redo steps per world, kept across reloads (SP5b), separate from the map\'s history.');
    expect(s412).not.toContain('100 steps per session');
    expect(s412).toContain('Hotbar slots persist per world by type name (SP5b, in the `state` store), never by state id.');
  });

  test('§1\'s ui/world line names the start and worlds menus at `/`; §2.7\'s Session keeps the open world in the URL and the map\'s URL for the map and unsaved worlds; §5.2\'s World names the start screen\'s menus (SP5b spec §1.1, D1, D2, §9)', () => {
    const entry = layoutEntry(/^\s+ui\/world\/\* /);
    expect(entry).toContain('(SP4a) the 3D page: the start and worlds menus at `/` (SP5b: `ui/worldsMenu.ts`), the world page,');
    expect(entry).not.toContain('the minimal start screen at `/`');
    const session = text.split('\n').find((l) => l.startsWith('**Session.** '));
    expect(session, 'no **Session.** paragraph in §2.7').toBeDefined();
    expect(session!.startsWith('**Session.** Settings and panel layout go to localStorage behind try/catch; the open world is in the URL (`/?world=<id>`; SP5b). The world URL `?map#base64url(canonicalJSON({v: 1, seed, profile, patch, view}))`, for the map and for unsaved worlds (SP5b), makes a world shareable:')).toBe(true);
    expect(session).not.toContain('last world');
    const at52 = text.indexOf('### 5.2 ');
    const lines52 = text.slice(at52, text.indexOf('### 5.3 ', at52)).split('\n');
    expect(lines52).toContain('- **World:** seed (typed seed is authoritative; separate "Regenerate same seed" and "New seed" buttons), profile, presets, worlds (the start screen\'s menus, SP5b).');
  });

  test('an older generator opens with today\'s terrain and a notice: §2.7\'s save rule, §6.2\'s Dev saves, risk 13 and §9\'s save binding (SP5b spec D8, §9)', () => {
    const at27 = text.indexOf('### 2.7 ');
    const s27 = text.slice(at27, text.indexOf('## 3. Generation', at27));
    expect(s27).toContain('Live and Remesh params never affect genKey. A world whose stored genKey differs from today\'s opens with today\'s terrain, its edits at their coordinates, with a notice and an \'older generator\' badge in the list (SP5b).');
    expect(text).not.toContain('A save is valid only for its genKey.');
    const at62 = text.indexOf('### 6.2 ');
    const lines62 = text.slice(at62, text.indexOf('### 6.3 ', at62)).split('\n');
    expect(lines62).toContain('- **Dev saves** whose genKey no longer matches open with today\'s terrain and a notice (§2.7, SP5b).');
    expect(text).not.toContain('go through the fork dialog of §2.7');
    const at8 = text.indexOf('## 8. Risks');
    const lines8 = text.slice(at8, text.indexOf('## 9. ', at8)).split('\n');
    expect(lines8).toContain('13. **Save and golden churn during development.** An older generator opens with today\'s terrain (§2.7, SP5b).');
    const at9 = text.indexOf('## 9. ');
    const lines9 = text.slice(at9, text.indexOf('## 10. ', at9)).split('\n');
    expect(lines9).toContain('| save binding | (generatorVersion, seed, stageHash(\'decorate\'), i.e. generation-scope params only) (SP5b: a mismatch opens with today\'s terrain and a notice) | (seed, paramsHash) only (silent misalignment after generator changes) |');
  });

  test('§2.7\'s fork dialog is replaced by the world-modification mode and its backup (SP5b spec D10, D11, §9)', () => {
    const at = text.indexOf('### 2.7 ');
    const s27 = text.slice(at, text.indexOf('## 3. Generation', at));
    expect(s27.split('\n')).toContain('**World-modification mode and backup (SP5b).** Terrain changes from a saved world\'s map need the world-modification mode, off whenever a world opens; the first terrain change made while the mode is on in a world with edits first copies the world, as it was before the change, to a new world named \'<name> (before the change)\'; the world keeps its id.');
    expect(s27).not.toContain('**Fork dialog.**');
    expect(s27).not.toContain('**Rebase:**');
    expect(text).not.toContain('During development this dialog is expected often');
  });

  test('§5.9 names G for the Settings and B to save a place (SP5b spec §3.7, §9)', () => {
    const at59 = text.indexOf('### 5.9 Controls');
    const s59 = text.slice(at59, text.indexOf('## 6. ', at59));
    expect(s59).toContain('P (params); G (settings; SP5b); B (save a place; SP5b); E (creative palette);');
    expect(s59).not.toContain('G (graphics)');
  });

  test('§5.6\'s saved places: coloured dots, a Places tab, B in the world and \'+ Add at the pin\' on the map (SP5b spec §3.7, D12, D13, §9)', () => {
    const at56 = text.indexOf('### 5.6 Map view');
    const s56 = text.slice(at56, text.indexOf('### 5.7 ', at56));
    expect(s56.split('\n')).toContain('  - spawn, player with view cone, grid, column-status heatmap, saved places per saved world (SP5b: a section of each saved world\'s map, one map per saved world; coloured dots; a Places tab; B in the world and \'+ Add at the pin\' on the map).');
  });

  test('§1\'s settings block is replaced by the Settings screen; §5.2 names its Graphics and Controls (§4.16\'s line in the SP7a describe) (SP5b spec §1.4, D9, §9)', () => {
    // Moved from the SP5a describe (SP5b spec §8), with the amendment it pins.
    const entry = layoutEntry(/^\s+ui\/world\/\* /);
    expect(entry).toContain('the world\'s small settings block (replaced by SP5b\'s Settings screen, `ui/settingsPanel.ts`);');
    expect(entry).not.toContain('(SP5b\'s graphics settings screen replaces it)');
    // §4.16's "Every setting can be overridden" line: pinned in the SP7a describe since SP7a rewords it (SP7a spec §16 item 14).
    const at52 = text.indexOf('### 5.2 ');
    const lines52 = text.slice(at52, text.indexOf('### 5.3 ', at52)).split('\n');
    expect(lines52).toContain('- **Settings:** Graphics and Controls (SP5b), Audio (SP8c1: Master, Effects, Ambience and Mute, and how often the ambience plays; SP8c3 adds the music\'s volume, its frequency Always / Frequent / Standard / Never, and the sound pack) (amended by SP8c1).');
  });

  test('§6.4\'s E1-E6 row ends with E6 as SP5b redefines it and E7 restores time, history and places per world; §6.3\'s Persistence names E1-E7 and the Palette\'s hotbar round-trips per world (SP5b spec §6.1, §9)', () => {
    const e = text.split('\n').find((l) => l.startsWith('| E1-E6 |'));
    expect(e, 'no E1-E6 row in §6.4').toBeDefined();
    expect(e).toContain('(the session part SP5a, the flush part SP5b)');
    expect(e!.endsWith('; an older generator opens with today\'s terrain and its edits, with the notice and no copy; the first terrain change in the modification mode in a world with edits makes exactly one backup equal to the world before it (redefined by the SP5b spec) | exact |'), 'the E1-E6 row\'s last clause').toBe(true);
    expect(e).not.toContain('fork dialog');
    const e7 = text.split('\n').find((l) => l.startsWith('| E7 |'));
    expect(e7, 'no E7 row in §6.4').toBeDefined();
    expect(e7).toContain('hotbar and player restored per world / time, history and places restored per world / `stateTable` remap on load');
    const at63 = text.indexOf('### 6.3 ');
    const lines63 = text.slice(at63, text.indexOf('### 6.4 ', at63)).split('\n');
    expect(lines63).toContain('- **Persistence:** codec, `.wiworld` and fault-injection round-trips (E1-E7).');
    expect(lines63.some((l) => l.startsWith('- **Palette:**') && l.endsWith('hotbar round-trips by type name per world.')), 'no Palette line ending "per world." in §6.3').toBe(true);
  });

  test('§8 risk 1\'s Kill line is closed at SP5b, which met no isolation or concurrency problem it could not fix; the SP4b parenthesis is kept verbatim (SP5b spec §8, §9)', () => {
    // Moved from the SP5a describe (SP5b spec §8), with the amendment it pins; the SP4c block's pin of the parenthesis stays.
    const at8 = text.indexOf('## 8. Risks');
    const kill = text.slice(at8, text.indexOf('\n2. ', at8)).split('\n').find((l) => l.trimStart().startsWith('- Kill:'));
    expect(kill, 'risk 1 has no `- Kill:` line').toBeDefined();
    expect(kill).toBe('   - Kill: not taken; its window closed at SP5b. No SP of SP3a-SP5b met an isolation or concurrency problem it could not fix, so the store stays on the SAB and the switch to transferable snapshots is not made (amended by SP4b: the split moved Apply\'s rewrites of Published columns to SP4c, and SP5a\'s sim worker is deferred reclamation\'s first necessary consumer; SP4c\'s Apply frees and regenerates instead of rewriting). SP5b\'s saved worlds kept the sim worker the only writer of the open world, a Web Lock holds one tab per world, and every flush is one transaction carrying its `flushSeq`; the ordering problems found while planning and reviewing it (a replaced flush\'s reply, a rewrite at open that does not commit, a page restored from the back/forward cache, a backup\'s state built before an awaited read) were fixed inside that design. gen/light/mesh already run on plain ArrayBuffers in the harness, so a later switch would change only `store` and the transport.');
    expect(kill).not.toContain('if SP3a-SP5b shows an unfixable isolation or concurrency problem');
  });

  test('§1 names each SP5b module in its entry, which exists', () => {
    expect(SP5B_MODULES.length, 'SP5B_MODULES has no rows').toBeGreaterThan(0);
    for (const [head, token, file] of SP5B_MODULES) {
      const entry = layoutEntry(head);
      expect(entry, `§1 has no entry matching ${head}`).not.toBe('');
      expect(entry, `§1's ${head} entry does not name ${token}`).toContain(token);
      expect(existsSync(`${ROOT_DIR}${file}`), `${file} does not exist`).toBe(true);
    }
  });
});

describe('master spec amendments (SP5c §13)', () => {
  /** [§1 entry head, the token its entry holds, the file on disk]; each later task that creates a module appends its row. */
  const SP5C_MODULES: Array<[head: RegExp, token: string, file: string]> = [
    [/^\s+ui\/world\/\* /, 'selectTool.ts clipboard.ts clipboardStore.ts pasteBatch.ts pasteBlocks.ts (SP5c)', 'src/ui/world/clipboard.ts'],
    [/^\s+ui\/world\/\* /, 'selectTool.ts clipboard.ts clipboardStore.ts pasteBatch.ts pasteBlocks.ts (SP5c)', 'src/ui/world/pasteBlocks.ts'],
    [/^\s+persist\/kv\.ts /, 'clipboard.ts (SP5c)', 'src/persist/clipboard.ts'],
    [/^\s+ui\/world\/\* /, 'selectTool.ts clipboard.ts clipboardStore.ts pasteBatch.ts pasteBlocks.ts (SP5c)', 'src/ui/world/clipboardStore.ts'],
    [/^\s+ui\/world\/\* /, 'selectTool.ts clipboard.ts clipboardStore.ts pasteBatch.ts pasteBlocks.ts (SP5c)', 'src/ui/world/pasteBatch.ts'],
    [/^\s+ui\/world\/\* /, 'selectTool.ts clipboard.ts clipboardStore.ts pasteBatch.ts pasteBlocks.ts (SP5c)', 'src/ui/world/selectTool.ts'],
    [/^\s+renderer\.ts /, 'ghost.ts (SP5c)', 'src/render/ghost.ts'],
    [/^\s+ui\/common\/\* /, 'modeTip.ts (SP5c)', 'src/ui/common/modeTip.ts'],
    [/^\s+test\/ unit\/ metrics\//, '(SP5c: metrics/clipboard.metric.ts)', 'test/metrics/clipboard.metric.ts'],
  ];

  test('§1 names each SP5c module in its entry, which exists', () => {
    expect(SP5C_MODULES.length, 'SP5C_MODULES has no rows').toBeGreaterThan(0);
    for (const [head, token, file] of SP5C_MODULES) {
      const entry = layoutEntry(head);
      expect(entry, `§1 has no entry matching ${head}`).not.toBe('');
      expect(entry, `§1's ${head} entry does not name ${token}`).toContain(token);
      expect(existsSync(`${ROOT_DIR}${file}`), `${file} does not exist`).toBe(true);
    }
  });

  test('§2.7\'s `wi10` v2: six stores, the `history` index of step ids and the `historySteps` records (SP5c spec §5, D14, D28\'s lever 3; the header and the `history` line moved from the SP5b describe)', () => {
    const at = text.indexOf('### 2.7 ');
    const lines = text.slice(at, text.indexOf('## 3. Generation', at)).split('\n');
    expect(lines).toContain('**IndexedDB `wi10` v2** (six stores, split by how often they change; SP5b, and `historySteps` by SP5c\'s version bump, which keeps the other five and their records):');
    expect(lines).toContain('- `history`: key `worldId`, `{worldId, done: stepId[], undone: stepId[]}`, each ≤ 100 steps (written only when it changed; v1\'s `{worldId, done: Step[], undone: Step[]}`, its steps inline, still reads, SP5c);');
    expect(lines).toContain('- `historySteps`: key `[worldId, stepId]`, one history step `{edits}`, written once when the step is new and deleted when the history drops it, so a flush writes only the steps it adds (SP5c, its D28\'s lever 3).');
    expect(lines).not.toContain('**IndexedDB `wi10` v1** (five stores, split by how often they change; SP5b):');
  });

  test('§2.7\'s `meta` line: the selection tool\'s clipboard, one per browser (SP5c spec §4.2, §13, D15; moved from the SP5b describe)', () => {
    const at = text.indexOf('### 2.7 ');
    const lines = text.slice(at, text.indexOf('## 3. Generation', at)).split('\n');
    expect(lines).toContain('- `meta`: key `\'clipboard\'`, the selection tool\'s clipboard, one per browser: `{v: 1, w, h, d, keys, states, fluids}`, its states by state key (SP5c).');
    expect(lines).not.toContain('- `meta`: empty in SP5b.');
  });

  test('§1\'s dependency rule: `persist/idb.ts` runs in the sim worker and, for the worlds menu and the selection tool\'s clipboard, on the main thread (SP5c spec D26, §13; moved from the SP5b describe, SP5b spec D17)', () => {
    const lines = text.split('\n');
    expect(lines).toContain('- **Pure layers:** none of the layers above imports three, `document`, `window` or `indexedDB`. The exception is `persist/idb.ts`, which runs in the sim worker and, for the worlds menu and the selection tool\'s clipboard, on the main thread (SP5b, SP5c).');
  });

  test('§1\'s materials line names the ghost material (SP5c spec §6.2, §13, D25)', () => {
    expect(layoutEntry(/^\s+materials\/index\.ts /)).toContain('(SP5c: the ghost material, a GHOST define)');
  });

  test('§1\'s renderer line names the volume box beside `selection.ts (SP5a)` (SP5c spec §6.1, §13)', () => {
    expect(layoutEntry(/^\s+renderer\.ts /)).toContain('selection.ts (SP5a), the volume box (SP5c)');
  });

  test('§4.5\'s pass 7 and draw calls name the selection tool\'s volume box and ghost (SP5c spec §6.4, §13)', () => {
    const at = text.indexOf('### 4.5 Render structure');
    const s45 = text.slice(at, text.indexOf('### 4.6 ', at));
    const lines = s45.split('\n');
    expect(lines).toContain('7. Selection box, and with the selection tool (SP5c) its volume box and the ghost, drawn after the translucent pass.');
    expect(lines).not.toContain('7. Selection box.');
    expect(s45).toContain('selection 1 (up to 7 while the selection tool shows a box and a ghost, SP5c)');
  });

  test('§2.2\'s `rotateState` line names the selection tool\'s turns (SP5c spec §13)', () => {
    expect(text).toContain('`rotateState(state, quarterTurns)` and `mirrorState` serve structure pieces and placement and the selection tool\'s turns (SP5c).');
  });

  test('§5.9 names Q, Ctrl+C / Ctrl+X / Ctrl+V, N and the placing keys (SP5c spec §1.1, §13, D4)', () => {
    const at59 = text.indexOf('### 5.9 Controls');
    const s59 = text.slice(at59, text.indexOf('## 6. ', at59));
    expect(s59).toContain('E (creative palette); Q (selection tool; SP5c); Ctrl+C / Ctrl+X / Ctrl+V (copy, cut, paste; SP5c); N (move the selection; SP5c); while placing a paste, the wheel, ↑, ↓ (turn, raise, lower it; SP5c);');
  });

  test('§4.12\'s Selection tool paragraph follows the Block undo line (SP5c spec §2.4, §13, D8; the cap kept by Task 5, sub-batches of 512 by ruling R5)', () => {
    const at412 = text.indexOf('### 4.12 ');
    const lines = text.slice(at412, text.indexOf('### 4.13 ', at412)).split('\n');
    const undo = lines.findIndex((l) => l.startsWith('**Block undo** (SP5a):'));
    expect(undo, 'no Block undo line in §4.12').toBeGreaterThan(-1);
    expect(lines[undo + 1]).toBe('');
    expect(lines[undo + 2]).toBe('**Selection tool** (SP5c): Q turns it on; LMB and RMB mark two corners on the aimed blocks (reach 32); Ctrl+C copies, Ctrl+X cuts, N moves, Ctrl+V pastes the clipboard as a ghost resting on the aimed surface, the wheel turns it 90° (`rotateState`), ↑/↓ raise and lower it, RMB pastes, LMB cancels. A selection is at most 64 blocks a side; a cut, paste or move changes at most 32,768 blocks and is one block-history step, applied in the sim in sub-batches of 512, all or nothing; the history holds at most 65,536 changed blocks in all. A move returns the part of its source the target does not cover to the generated terrain.' + SP7E_ADDS.move + ' A paste writes the clipboard\'s air and fluids, is refused (never clipped) outside y −64 … 319 or the window, over unloaded columns, while regenerating or over the player\'s body.');
    // Its figures are the code's: the cap, the history's cap and the sub-batch.
    expect(lines[undo + 2]).toContain(`at most ${MAX_STEP_EDITS.toLocaleString('en-US')} blocks`);
    expect(lines[undo + 2]).toContain(`at most ${MAX_HISTORY_EDITS.toLocaleString('en-US')} changed blocks`);
    expect(lines[undo + 2]).toContain(`sub-batches of ${SUB_BATCH},`);
  });

  test('§6.4\'s L3 and E1-E6 rows name the paste parts, which THRESHOLDS holds activeFrom SP5c on every tier (SP5c spec §10.1, §13, D27)', () => {
    const rows = text.split('\n');
    const l3 = rows.find((l) => l.startsWith('| L3 |'));
    expect(l3, 'no L3 row in §6.4').toBeDefined();
    expect(l3).toBe('| L3 | 500 random edits incl. shaft open/close (SP5c: and pastes up to the maximum, `L3.paste`): incremental vs full recompute | 0 mismatches |');
    const e = rows.find((l) => l.startsWith('| E1-E6 |'));
    expect(e, 'no E1-E6 row in §6.4').toBeDefined();
    expect(e).toContain('reload with edits hash (SP5c: E3 and E5 with pastes, their undo and redo, and the clipboard across a reload);');
    // The parts the rows name, as THRESHOLDS holds them: max 0 from SP5c, every tier (no `tiers`), exact.
    const parts: Array<[id: 'L3' | 'E3' | 'E5', parts: string[]]> = [
      ['L3', ['pasteValueMismatches', 'pasteLightMismatches', 'pasteLimboOver', 'pasteDirtyMissing']],
      ['E3', ['pasteUndoMismatches', 'pasteRedoMismatches', 'clipboardReloadMismatches', 'pasteLeaveMismatches']],
      ['E5', ['pasteStale']],
    ];
    for (const [id, names] of parts) {
      for (const part of names) expect(THRESHOLDS[id]?.[part], `THRESHOLDS.${id}.${part}`).toEqual({ max: 0, activeFrom: 'SP5c' });
      expect(Object.keys(THRESHOLDS[id] ?? {}).filter((p) => THRESHOLDS[id]?.[p]?.activeFrom === 'SP5c').sort(), `${id}'s SP5c parts`).toEqual([...names].sort());
    }
    expect(e).toContain('| exact |');
    expect(l3).toContain('| 0 mismatches |');
  });

  test('§6.3\'s Selection line: the codec, the turns, the paste batch and the history\'s caps (SP5c spec §13, D14)', () => {
    const at = text.indexOf('### 6.3 ');
    const lines = text.slice(at, text.indexOf('### 6.4 ', at)).split('\n');
    expect(lines).toContain('- **Selection** (SP5c): the clipboard codec and its remap by state key; positions and states turned together (four turns the identity, the provisional boxes turned); the paste batch (changed cells only, the move\'s merge, bounds and refusals); the history\'s caps.');
  });

  test('§10\'s Exit names `G2.paste`, and THRESHOLDS holds its six rows as SP5c spec §10.4 and §16 state them (SP5c spec §10.4, §16, D28)', () => {
    expect(spEntry('SP5c', 'SP6a')).toContain('`G2.paste` with the SP5c spec\'s thresholds');
    const sp5c = readFileSync(fileURLToPath(new URL('../../docs/superpowers/specs/2026-11-01-sp5c-selection-tool-design.md', import.meta.url)), 'utf8');
    const at = sp5c.indexOf('### 10.4 ');
    const gated = sp5c.slice(at, sp5c.indexOf('### 10.5 ', at)).split('\n');
    const exit = sp5c.split('\n').find((l) => l.startsWith('| no stutter or long freeze pasting, moving or cutting a large build'));
    expect(exit, 'no `G2.paste` criterion in SP5c §16').toBeDefined();
    // Each part: its §10.4 bullet's head and limit (the limit in the spec's en-US form), and §16's criterion.
    const paste: Array<[part: string, max: number, head: string, exit: string]> = [
      ['pasteOver33', 0, '  - `pasteOver33` (frames over 33 ms in L12b and L12c)', '`pasteOver33` 0'],
      ['sweepOver33', 0, '  - `sweepOver33` (frames over 33 ms in L12d)', '`sweepOver33` 0'],
      ['pasteP95AddedMs', 4.17, '  - `pasteP95AddedMs` (the larger of L12b\'s, L12c\'s and L12d\'s frame p95 minus L12a\'s)', '`pasteP95AddedMs` ≤ 4.17'],
      ['housePasteVisibleP95', 500, '  - `housePasteVisibleP95` (L12b\'s pastes, undos, redos, the move and the cut)', '`housePasteVisibleP95` ≤ 500'],
      ['maxPasteVisibleMax', 2000, '  - `maxPasteVisibleMax` (L12c, both blocks)', '`maxPasteVisibleMax` ≤ 2,000'],
      ['ghostSliceMaxMs', 4, '  - `ghostSliceMaxMs`', '`ghostSliceMaxMs` ≤ 4'],
    ];
    for (const [part, max, head, criterion] of paste) {
      expect(THRESHOLDS.G2?.[part], `THRESHOLDS.G2.${part}`).toEqual({ max, activeFrom: 'SP5c' });
      const bullet = gated.find((l) => l.startsWith(`${head} max `));
      expect(bullet, `SP5c §10.4 has no ${part} bullet`).toBeDefined();
      expect(bullet!.slice(head.length), `SP5c §10.4's ${part} limit`).toMatch(new RegExp(`^ max ${max.toLocaleString('en-US').replace('.', '\\.')}[ ;.]`));
      expect(exit, `SP5c §16's G2.paste ${part}`).toContain(criterion);
    }
    expect(Object.keys(THRESHOLDS.G2 ?? {}).filter((p) => THRESHOLDS.G2?.[p]?.activeFrom === 'SP5c').sort(), 'G2\'s SP5c parts').toEqual(paste.map(([p]) => p).sort());
  });

  test('§6.4\'s G2 row, §4.12\'s Target and §7\'s Latency name the paste\'s budget, which THRESHOLDS holds (SP5c spec §10.4, §13, D28)', () => {
    const g2 = text.split('\n').find((l) => l.startsWith('| G2 |'));
    expect(g2, 'no G2 row in §6.4').toBeDefined();
    expect(g2).toContain('/ a paste: no frame > 33 ms, the p95 frame ≤ one interval above the hover, a large build visible ≤ 0.5 s p95, the maximum ≤ 2 s (SP5c, from L12) |');
    expect(g2!.endsWith('| ≤ 50 ms / ≤ 0.5 s / 0 frames, ≤ 4.17 ms, ≤ 0.5 s, ≤ 2 s |'), 'the G2 row\'s paste limits').toBe(true);
    // The row's figures are THRESHOLDS': no frame over 33 ms, one 240 Hz interval, 0.5 s and 2 s.
    const g = THRESHOLDS.G2!;
    expect([g.pasteOver33?.max, g.sweepOver33?.max, g.pasteP95AddedMs?.max, g.housePasteVisibleP95?.max, g.maxPasteVisibleMax?.max]).toEqual([0, 0, 4.17, 500, 2000]);
    const at412 = text.indexOf('### 4.12 ');
    const target = text.slice(at412, text.indexOf('### 4.13 ', at412)).split('\n').find((l) => l.startsWith('Target:'));
    expect(target, 'no `Target:` line in §4.12').toBeDefined();
    expect(target!.endsWith('; a large build\'s paste → visible ≤ 0.5 s p95, the maximum paste ≤ 2 s, with no frame over 33 ms (SP5c, gated from the bench\'s L12).'), '§4.12\'s Target line').toBe(true);
    const at7 = text.indexOf('## 7. ');
    const s7 = text.slice(at7, text.indexOf('\n## 8. ', at7)).split('\n');
    const latency = s7.indexOf('**Latency:**');
    expect(latency, 'no `**Latency:**` list in §7').toBeGreaterThan(-1);
    const items = s7.slice(latency + 1, s7.indexOf('', latency + 1));
    expect(items.some((l) => l.includes('a large build\'s paste → visible ≤ 0.5 s p95; the maximum paste ≤ 2 s (SP5c)')), '§7\'s Latency names the paste').toBe(true);
  });

  test('§10\'s SP5c entry, its receivers and the hand-overs (SP5c spec §13, §14, §15)', () => {
    // Moved from the SP5a describe (SP5c spec §12): the header gains its size L and its spec.
    const sp5c = spEntry('SP5c', 'SP6a');
    expect(sp5c.startsWith('**SP5c — The selection tool** (L; SP5b). Spec: `2026-11-01-sp5c-selection-tool-design.md`.'), 'the SP5c header').toBe(true);
    expect(sp5c).toContain('Q (the tool), Ctrl+C / Ctrl+X / Ctrl+V, N (move, the source back to the terrain); a ghost that rests on the aimed surface, turned with the wheel; one clipboard per browser in `meta`; at most 64 blocks a side and 32,768 changed blocks per operation (SP5c).');
    expect(sp5c).toContain('**Exit:** as the SP5c spec §16 (`L3.paste`, `E3.paste`, `E5.paste`; `paste.max`, `paste.maxLit`; `G2.paste` with the SP5c spec\'s thresholds; the three notes received from SP5b; the user\'s check)');
    // The exit (SP5c spec §15): the overlay shipped (`render/ghost.ts`'s replaced cells), so the cut line was not taken.
    expect(readFileSync(`${ROOT_DIR}src/render/ghost.ts`, 'utf8')).toContain('const object = new InstancedMesh(geometry, material, REPLACED_MAX);');
    const cut = sp5c.split('\n').find((l) => l.startsWith('- **Cut line:**'));
    expect(cut).toBe('- **Cut line:** the replaced-block overlay (the red cubes; the label\'s counts "n blocks change, m replaced" stay) (→ SP10). It was not taken: the overlay shipped in SP5c, so nothing moved.');
    expect(sp5c).not.toContain('**Exit** and **Cut line:** set by the SP5c spec');
    const receivers = text.split('\n').find((l) => l.startsWith('**Cut lines.**'));
    expect(receivers, 'no `**Cut lines.**` paragraph in §10').toBeDefined();
    expect(receivers).toContain('SP5c replaced-block overlay → SP10 (delivered in SP5c, so nothing moved);');
    expect(receivers).not.toContain('(worded by the SP5c spec)');
    const received = (id: SubProjectId, next: SubProjectId): string | undefined =>
      spEntry(id, next).split('\n').find((l) => l.startsWith('- Received from SP5c (its spec §14; amended by SP5c)'));
    const handed: Array<[id: SubProjectId, next: SubProjectId, phrases: string[]]> = [
      // SP7c's line moved to SP7e's entry with the SP7c split (the SP7c spec §16 item 22).
      ['SP7e', 'SP8a', ['256-updates-per-tick']],
      // SP8a's line moved to SP8d's entry with the SP8a split (the SP8a spec §13).
      ['SP8d', 'SP9', ['rotateState']],
      // SP8c's line moved to SP8c1's entry with the SP8c split (the SP8c1 spec §12).
      ['SP8c1', 'SP8c2', ['one break-or-place event']],
      ['SP10', 'SP11', ['SP5c\'s nine actions', 'Configurable Ctrl+Z / Ctrl+Y for blocks', 'The replaced-block overlay, SP5c\'s cut line, was delivered in SP5c, so nothing moved here (the SP5c spec §15).']],
      ['SP11', 'SP12', ['the ghost material']],
    ];
    for (const [id, next, phrases] of handed) {
      const line = received(id, next);
      expect(line, `${id} has no "Received from SP5c" line`).toBeDefined();
      for (const phrase of phrases) expect(line, `${id}'s "Received from SP5c" line`).toContain(phrase);
    }
    expect(spEntry('SP6a', 'SP6b')).not.toContain('Received from SP5c');
    expect(spEntry('SP6b', 'SP7a')).not.toContain('Received from SP5c');
    expect(spEntry('SP7a', 'SP7b')).not.toContain('Received from SP5c');
    expect(spEntry('SP7b', 'SP7c')).not.toContain('Received from SP5c');
    expect(spEntry('SP7c', 'SP7d')).not.toContain('Received from SP5c');
    expect(received('SP10', 'SP11')).not.toContain('if SP5c\'s cut line is taken');
  });

  test('the user\'s UX notes from SP5b\'s check: handed to SP5c in SP5b spec §10, and master §10\'s SP5c entry received them as delivered (SP5b spec §10; SP5c spec §7, §13; moved from the SP5b describe)', () => {
    const notes = 'a Save button for Load world\'s Rename, which keeps the name only with Enter; a notice, when Modify terrain is switched on, that a terrain change will make a backup copy; a hover tooltip on the map\'s disabled parameters ("enable \'Modify terrain\' to edit here")';
    const received = spEntry('SP5c', 'SP6a').split('\n').find((l) => l.startsWith('- Received from SP5b (its spec §10; amended by SP5b):'));
    expect(received, 'SP5c has no "Received from SP5b" line').toBeDefined();
    expect(received).toBe(`- Received from SP5b (its spec §10; amended by SP5b): the user's notes from SP5b's check (2026-11-01; the user: "Lo podemos arreglar en SP5c"): ${notes} (delivered: the SP5c spec §7, D17-D19).`);
    const sp5b = readFileSync(fileURLToPath(new URL('../../docs/superpowers/specs/2026-10-29-sp5b-saved-worlds-design.md', import.meta.url)), 'utf8');
    const at10 = sp5b.indexOf('## 10. Notes handed to later SPs');
    const sp5c = sp5b.slice(at10, sp5b.indexOf('## 11. ', at10)).split('\n').find((l) => l.startsWith('- **SP5c:**'));
    expect(sp5c, 'SP5b spec §10 has no SP5c note').toBeDefined();
    expect(sp5c).toContain(`The user's notes from SP5b's check (2026-11-01; the user: "Lo podemos arreglar en SP5c"): ${notes}. Master §10's SP5c entry receives them.`);
  });
});

/**
 * Ruling P52's completeness check, shared by the SP6a, SP6b and SP7a describes: every item ("n. **") of a spec's
 * master-amendments section, between its heading and the next (both at a line start, since the section's intro may
 * quote them), is named by a title of the calling test's describe ("§16 item 16", "§13 items 1-7", "§13 items 7 and 11",
 * "§13 items 14, 15", or with a ruling after it: "§16 item 13; rulings R26 item 1"), and no title names an item the
 * section lacks. `count`, when given, pins the section's length.
 */
function expectSectionItemsPinned(task: { suite?: { tasks: ReadonlyArray<{ name: string }> } }, sp: string, specFile: string, heading: string, nextHeading: string, sign: string, count?: number): void {
  const spec = readFileSync(`${ROOT_DIR}docs/superpowers/specs/${specFile}`, 'utf8');
  const start = spec.indexOf(`\n${heading}\n`);
  const end = spec.indexOf(`\n${nextHeading}\n`);
  expect(start, `the ${sp} spec has no "${heading}" heading`).toBeGreaterThan(-1);
  expect(end, `the ${sp} spec has no "${nextHeading}" heading after it`).toBeGreaterThan(start);
  const items = [...spec.slice(start, end).matchAll(/^(\d+)\. \*\*/gm)].map((m) => Number(m[1]));
  if (count === undefined) expect(items.length, `the ${sp} spec ${sign} lists no items`).toBeGreaterThan(0);
  else expect(items.length, `the ${sp} spec ${sign} lists items 1-${count}`).toBe(count);
  expect(items, `${sign}'s items are numbered 1 … n`).toEqual(items.map((_, i) => i + 1));
  const pinned = new Set<number>();
  const titles = (task.suite?.tasks ?? []).map((t) => t.name);
  expect(titles.length, 'the describe\'s tests').toBeGreaterThan(1);
  for (const title of titles) {
    for (const m of title.matchAll(new RegExp(`${sign} items? ([^§)]*)`, 'g'))) {
      for (const token of m[1]!.split(/[,;]\s*|\s+and\s+/)) {
        const range = /^(\d+)(?:-(\d+))?$/.exec(token.trim());
        if (range === null) break;
        const from = Number(range[1]), to = Number(range[2] ?? range[1]);
        for (let i = from; i <= to; i++) pinned.add(i);
      }
    }
  }
  const missing = items.filter((i) => !pinned.has(i));
  expect(missing, `the ${sp} spec ${sign} items with no test naming them in this describe`).toEqual([]);
  expect([...pinned].filter((i) => !items.includes(i)), `tests naming a ${sign} item the spec does not have`).toEqual([]);
}

describe('master spec amendments (SP6a §13)', () => {
  test('§10\'s SP6a and SP6b entries, the split and the hand-overs (SP6a spec §13 items 1-7, §14)', () => {
    // Item 1: the split paragraph.
    expect(text).toContain('SP6 was split on 2026-11-02 into SP6a (the shape of the caves) and SP6b (cave biomes), proposed in brainstorming because it grew past L and accepted by the user ("Sí, partámoslo en SP6a y SP6b"); each is testable on its own (the SP6a spec\'s "What was agreed", item 1).');
    // Item 2: the SP6a entry in place of SP6's.
    const sp6a = spEntry('SP6a', 'SP6b');
    expect(sp6a.startsWith('**SP6a — The shape of the caves** (XL; SP3c, SP5c; walking for in-game review from SP5a). Spec: `2026-11-02-sp6a-cave-shapes-design.md`.'), 'the SP6a header').toBe(true);
    expect(sp6a).toContain('- Cave family terms in the default DAG, one interpolated slot per family (cheese / layer / pillars, spaghetti 2D and 3D with rarity, noodle, entrances, roughness, cheese roof term, the wet roof); worm, underground-worm and ravine carvers (detMath, LRU, a window of 11 chunks); the cave-type tag channel, the X-ray (X, PageUp/PageDown/Home), the cave-type slice field and the Caves tab; the cave parameters (the `caves` group); the light floor and night vision (L).');
    expect(sp6a).toContain('**Deliverable:** explorable caves with visible surface entrances and ravines, seen through the X-ray.');
    // Moved from the SP3e describe: SP3e's note, verbatim from the SP6 entry, worded as delivered at the exit (Task 53).
    const fromSp3e = sp6a.split('\n').find((l) => l.startsWith('- Received from SP3e (its spec §12):'));
    expect(fromSp3e).toBe(`- Received from SP3e (its spec §12): exclude cave-detached runs above y ${ISLAND_RUN_MIN_BOTTOM - 1} from the floating_islands island branch, water v0's island rule and the surface scan's sky-open run under islands when caves reach y ≥ ${ISLAND_RUN_MIN_BOTTOM} (delivered: the SP6a spec §1.4, D8: no cave air at y ≥ 180, so water v0's island rule and the sky-open run stay exact; except the island branch over cave-hollowed summits → SP12 with the summit caps, the SP6a spec D31 and its Point 2).`);
    expect(sp6a).toContain('**Exit:** as the SP6a spec §16 (C1-C9; re-asserted with caves: L2, S1 `grassSky0`, DT1, DT2 probe == bulk and the tag; P1 T ≤ 13 ms p50, ≤ 20 ms p99 (`terrain.islands` ≤ 14.5 ms p50, ≤ 26.5 ms p99; set to the measurement after D25\'s levers, the SP6a spec\'s Threshold log); the DAG-closure overhead measured; L13 and L14; the user\'s check)');
    // The Cut line: the SP6a spec §15's three items, in its order.
    const cut = sp6a.split('\n').find((l) => l.startsWith('- **Cut line:**'));
    expect(cut, 'the SP6a entry has no `- **Cut line:**` line').toBeDefined();
    const items = ['the Caves tab\'s Find buttons ("Nearest <kind>"', 'the spaghetti-2D rarity bands', 'the underground-only carver'];
    const at = items.map((item) => cut!.indexOf(item));
    for (const [i, item] of items.entries()) expect(at[i], `the Cut line names ${item}`).toBeGreaterThan(-1);
    expect(at, 'the Cut line\'s order').toEqual([...at].sort((a, b) => a - b));
    expect(cut).toContain('(→ SP10); the spaghetti-2D rarity bands');
    expect(cut!.split('(→ SP12)').length - 1, 'two items go to SP12').toBe(2);
    // The exit (SP6a spec §15, Task 53): all three shipped (the finder's Find buttons, the rarity bands, the underground worm).
    expect(cut!.endsWith('Each is cut whole. It was not taken: the Find buttons, the spaghetti-2D rarity bands and the underground-only carver shipped in SP6a, so nothing moved.'), 'the Cut line as taken').toBe(true);
    // Item 2: the SP6b entry.
    const sp6b = spEntry('SP6b', 'SP7a');
    // The SP6b header's, contents line's, "Received from SP6a" items' and Exit and Cut line's pins moved to 'master spec
    // amendments (SP6b §15)' (SP6b §15 item 1 rewords them).
    expect(sp6b).toContain('**Deliverable:** cave biomes recognised by their blocks.');
    const sp6bReceived = sp6b.split('\n').find((l) => l.startsWith('- Received from SP6a (its spec §14; amended by SP6a):'));
    expect(sp6bReceived, 'SP6b has no "Received from SP6a" line').toBeDefined();
    // Item 3: the "Received from SP6a" lines of SP7-SP12 (§14); SP7's line is SP7a's since the SP7a split. SP7's header
    // pin moved to 'master spec amendments (SP7a §16)' (SP7a §16 item 1 splits it).
    const handed: Array<[id: SubProjectId, entry: string, phrase: string]> = [
      ['SP7a', spEntry('SP7a', 'SP7b'), '`wetCover`'],
      ['SP8a', spEntry('SP8a', 'SP8b1'), 'the floor\'s value is re-judged with textures'],
      ['SP8b1', spEntry('SP8b1', 'SP8b2'), 'ores in stone, never in tagged air'],
      ['SP8b3', spEntry('SP8b3', 'SP8c1'), 'reads cave floors and ceilings from the scan\'s lower runs and the tag'],
      ['SP8c1', spEntry('SP8c1', 'SP8c2'), 'may read the tag'],
      ['SP9', spEntry('SP9', 'SP10'), 'shrink carvers through'],
      ['SP10', spEntry('SP10', 'SP11'), 'the carver-tunnel layer'],
      ['SP11', spEntry('SP11', 'SP12'), 'the TSL seam'],
      ['SP12', sp12Entry(), '`islandBranchOnGround`'],
    ];
    for (const [id, entry, phrase] of handed) {
      const line = entry.split('\n').find((l) => l.startsWith('- Received from SP6a (its spec §14; amended by SP6a):'));
      expect(line, `${id} has no "Received from SP6a" line`).toBeDefined();
      expect(line, `${id}'s "Received from SP6a" line`).toContain(phrase);
      // Item 3: the abyss hand-overs (SP7's lava, SP8b3's crystals and gothic touch, SP8c1's silence) are SP6b's to record.
      expect(line, `${id}'s "Received from SP6a" line holds an abyss hand-over`).not.toMatch(/lava may appear|crystals or gems|gothic|silent|Oscuro y silencioso/);
    }
    // Item 3 at the exit (Task 53): the cut-line items reached SP10's and SP12's lines as delivered; SP6b's line gains
    // the SP6a spec §14's exit hand-overs (U2-U4, the CI work item, C6, the refill, the slice margin, cave_heavy), whose
    // pins moved to 'master spec amendments (SP6b §15)' (SP6b §15 item 1 words them as delivered).
    const receivedOf = (entry: string): string => entry.split('\n').find((l) => l.startsWith('- Received from SP6a (its spec §14; amended by SP6a):')) ?? '';
    expect(receivedOf(spEntry('SP10', 'SP11'))).toContain('the Caves tab\'s Find buttons, SP6a\'s first cut-line item, were delivered in SP6a, so nothing moved here (the SP6a spec §15).');
    expect(receivedOf(sp12Entry())).toContain('the underground-only carver and the spaghetti-2D rarity bands, SP6a\'s other cut-line items, were delivered in SP6a, so nothing moved here (the SP6a spec §15);');
    for (const [id, line] of [['SP10', receivedOf(spEntry('SP10', 'SP11'))], ['SP12', receivedOf(sp12Entry())]] as const) {
      expect(line, `${id}'s line still reads "if cut"`).not.toMatch(/if (they were )?cut/);
    }
    // Item 3: SP7's line (SP7a's since the SP7a split) carries §14's text to its last item before the abyss lava (left to
    // SP6b); at SP7a's exit each item is followed by its outcome (the SP7a describe's item 1 pin).
    const sp7Received = spEntry('SP7a', 'SP7b').split('\n').find((l) => l.startsWith('- Received from SP6a (its spec §14; amended by SP6a):'));
    expect(sp7Received, 'SP7a\'s "Received from SP6a" line ends with the bench\'s flood scenario').toMatch(/`dryPitsBelowSea` \(SP3c\) \([^)]*\); the bench's flood scenario after L13 \(→ SP7b; SP7c since the SP7b split\)\.$/);
    // Item 3: SP12's line carries ruling R19's hand-off (the SP6a spec §14's SP12 bullet, §10.4), after the summit caps it goes with.
    const sp12Received = sp12Entry().split('\n').find((l) => l.startsWith('- Received from SP6a (its spec §14; amended by SP6a):'));
    expect(sp12Received, 'SP12\'s "Received from SP6a" line carries R19\'s large-island grass').toContain('`islandBranchOnGround` before and after caves; with them, the grass kept under floating_islands\' islands that lies at sky 0 under islands wider than about 30 blocks (ruling R19, the SP6a spec §10.4: S1\'s large-island window, recorded, not pooled); the y mod 16 residue');
    // Item 4 (the critical path, moved from the SP5a describe) moved on to 'master spec amendments (SP7a §16)' (SP7a §16
    // item 3 rewrites the line); item 5.
    const visible = text.split('\n').find((l) => l.startsWith('Visible value in every SP: '));
    expect(visible).toContain('caves and the X-ray in SP6a, cave biomes in SP6b');
    const receivers = text.split('\n').find((l) => l.startsWith('**Cut lines.**'));
    expect(receivers).toContain('SP6a underground-only carver and spaghetti-2D rarity bands → SP12 (delivered in SP6a, so nothing moved); SP6a cave finder → SP10 (delivered in SP6a, so nothing moved);');
    expect(receivers).not.toContain('(worded by the SP6a spec)');
    // Item 7: each bare "SP6" names SP6a or SP6b.
    const line = (head: string): string => {
      const l = text.split('\n').find((x) => x.startsWith(head));
      expect(l, `no line starting ${head}`).toBeDefined();
      return l!;
    };
    // §2.3's meta line moved to 'master spec amendments (SP6b §15)' (SP6b §15 item 8 rewords it).
    // §2.3's aux B line moved to 'master spec amendments (SP6b §15)' (SP6b §15 item 8 rewords it).
    expect(line('- **Ops.**')).toContain('caves add their ops on the same base in SP6a.');
    // Item 11's early-out line (Task 9) and item 7's D19 sentence as ruling R8 words it (the wet roof reads `wetMask`).
    expect(line('- **Interval rules.**')).toContain('(SP6a: the cave taps\' intervals come from their noises\' ±clampSigma, so underground cells need their corners)');
    // The `col` line moved to 'master spec amendments (SP7a §16)' (SP7a §16 item 5 rewords its parenthesis).
    // §3.7's caching line (moved here from the SP4c describe) moved to 'master spec amendments (SP7a §16)' (SP7a §16
    // item 6 rewords it).
    // §3.11's Conditions line and the Default rules' order sentence moved to 'master spec amendments (SP6b §15)' (SP6b §15
    // item 12 rewords them).
    // §3.12's abyss line moved to 'master spec amendments (SP6b §15)' (SP6b §15 item 13 rewords it).
    expect(line('**Greedy meshing.**')).toContain('R2 is re-baselined at SP6a (caves) and SP8b1');
    // §5.4's cave-biome sentence moved to 'master spec amendments (SP6b §15)' (SP6b §15 item 18 rewords it).
    // Moved from the SP4b describe (§5.8's bench route).
    // The flood is SP7c's since the SP7b split (SP7b spec §16 item 13), worded to survive SP7b's LR clause (rulings P5)
    // and SP7c's description of L15 as built (SP7c spec §16 item 17; rewritten in place).
    expect(line('**Bench route `?bench=<preset>`')).toContain('SP6a adds the cave scenario, ');
    expect(line('**Bench route `?bench=<preset>`')).toContain('SP7c the flood (L15)');
    expect(line('**Bench route `?bench=<preset>`')).not.toContain('SP7b the flood');
    expect(line('| S1 |')).toContain('gated from SP6a (amended by SP4a)');
    expect(line('| R2 |')).toContain('re-baselined at SP6a and SP8b1');
    expect(spEntry('SP3a', 'SP3b')).toContain('(the block list grows in SP6b, SP8a, SP8b1 to SP8b3 and SP9)');
    // A bare SP6 is left only in the §10 split paragraphs (the SP5 split's check).
    const kept = ['SP3 was split on ', 'SP3b was split on ', 'SP6 was split on '];
    const bare = text.split('\n').filter((l) => /\bSP6\b/.test(l));
    for (const l of bare) expect(kept.some((k) => l.startsWith(k)), `a bare SP6 outside the split paragraphs: ${l.slice(0, 120)}`).toBe(true);
    for (const k of kept) expect(bare.some((l) => l.startsWith(k)), `no line starts with ${k}`).toBe(true);
  });
  // SP6b's "Received from SP6a's user check" pin moved to 'master spec amendments (SP6b §15)' (SP6b §15 item 1 words it as
  // delivered).
  test('§2.5\'s Expr ops gain noiseScaled{id, s} (SP6a spec §13 item 10, §1.5)', () => {
    const lines = text.split('\n');
    const from = lines.findIndex((l) => l.startsWith('type Expr ='));
    const to = lines.findIndex((l, i) => i > from && l.startsWith('interface CompiledDensity'));
    expect(from, 'no `type Expr =` in §2.5').toBeGreaterThanOrEqual(0);
    const block = lines.slice(from, to).join('\n');
    expect(block).toContain('// SP6a adds `noiseScaled{id, s}`: z3(x/s, y/s, z/s) of the 3D density noise `id` (one division per axis), s ∈ [1/16, 16]');
    expect(block).toContain('interval ±clampSigma, class and cost weight as `noise`, CSE and\n// hash keys include s');
    expect(block).toContain('(amended by SP6a).');
  });

  test('§1\'s metrics entry and "Banned APIs" name sp6aGoldens.ts (the sp6a.* goldens), which exists (SP6a spec §12.3)', () => {
    const entry = layoutEntry(/^\s+metrics\/\*\.ts\s/);
    expect(entry).toContain('SP6a: sp6aGoldens.ts, the sp6a.* goldens');
    expect(existsSync(`${ROOT_DIR}src/metrics/sp6aGoldens.ts`), 'src/metrics/sp6aGoldens.ts does not exist').toBe(true);
    expect(DET_FILES.has('metrics/sp6aGoldens.ts')).toBe(true);
    const line = text.split('\n').find((l) => l.includes('(`DET_FILES` in `test/arch/rules/banned.ts`:'));
    // The list's end and its "amended by" moved to 'master spec amendments (SP6b §15)' (SP6b §15 item 6 appends sp6bGoldens.ts).
    expect(line).toContain('and the SP6a goldens, `metrics/sp6aGoldens.ts`');
  });

  test('§5.1\'s Terrain scope names caves (`caves.*`) among its examples (SP6a spec §13 item 16)', () => {
    const row = text.split('\n').find((l) => l.startsWith('| Terrain |'));
    expect(row, 'no Terrain row in §5.1').toBeDefined();
    expect(row!.split('|')[2]).toContain('caves (`caves.*`)');
  });

  test('§5.5\'s slice fields deliver cave type (SP6a), each cave term and the carver mask; §5.6\'s cave slice at y is the Density tab\'s horizontal field (SP6a spec §13 item 16)', () => {
    const lines = text.split('\n');
    const fields = lines.find((l) => l.startsWith('  - The SP3d slice fields are '));
    expect(fields, 'no `- The SP3d slice fields are …` line in §5.5').toBeDefined();
    expect(fields).toContain('SP6a\'s slice fields deliver cave type (SP6a) on both planes');
    expect(fields).toContain('(amended by SP6a)');
    const view = lines.find((l) => l.startsWith('- **Slice view (L):**'));
    expect(view, 'no `- **Slice view (L):**` line in §5.5').toBeDefined();
    expect(view).toContain('each cave term (through the family taps as density nodes, SP6a)');
    expect(view).toContain('carver mask (the cave tag\'s carver kinds in the cave type field, SP6a)');
    const layer = lines.find((l) => l.startsWith('  - the cave slice at y'));
    expect(layer, 'no `- the cave slice at y …` layer in §5.6').toBeDefined();
    expect(layer).toContain('the cave slice at y: the Density tab\'s horizontal cave-type field, its square on the map (SP6a); a tile layer and carver tunnels → SP10');
    expect(text).not.toContain('cave slice at y (final < 0 plus aquifer fluid)');
  });

  test('§6.4\'s U2 row covers the schema\'s U2 leaves, the caves.* leaves decided on the cave class columns (SP6a spec §13 item 20)', () => {
    // Moved from the SP3e describe; Tasks 6, 7, 8, 9 and 27 rewrite n (SP6a Spec correction 12), and the user's check's threshold leaf (R31).
    const u2 = text.split('\n').find((l) => l.startsWith('| U2 |'));
    expect(u2, 'no U2 row in §6.4').toBeDefined();
    // Task 8: the two scan slots (Task 7) and the amplified base of three maxY leaves (ruling P3); Task 9: capTop's
    // floating_islands base and waterDepth's coast class column; Task 27: the carver leaves' bounded witness (ruling P18).
    // The schema's count moved to 'master spec amendments (SP6b §15)' (SP6b §15 item 20: SP6b adds leaves); SP6a's 172 stays.
    // waterDepth's clause moved to 'master spec amendments (SP7a §16)' (SP7a §16 item 5: the lake roof's witness).
    expect(u2).toContain('; SP6a: the caves.* leaves are decided on the cave class columns (two scan slots) or a bounded witness, the maxY leaves of cheese, spaghetti 3D and the entrances on an amplified base, the island cap\'s `caves.limits.capTop` on a floating_islands base, ');
    expect(u2).toContain(', the carver leaves (`caves.worms.*`, `caves.undergroundWorms.*`, `caves.ravines.*`) on a bounded carver witness where the class columns leave them dead; U2 covers 172 leaves (amended by SP6a)');
  });

  test('§3.6 holds the default expression as built, with the schema defaults of DEFAULTS.caves; §2.4 names wetMask (SP6a spec §13 items 7 and 11)', () => {
    const c = DEFAULTS.caves;
    const n = c.noises;
    const lines = text.split('\n');
    const from = lines.findIndex((l) => l.startsWith('**Default expression (the `density.defs` leaf\'s default since SP3d'));
    const to = lines.findIndex((l, i) => i > from && l.startsWith('**As built by SP3b**'));
    expect(from, 'no default expression in §3.6').toBeGreaterThanOrEqual(0);
    const block = lines.slice(from, to).join('\n');
    expect(lines[from]).toContain('the cave terms as built by SP6a, its spec §1, amended by SP6a');
    const xz = (id: keyof typeof n): string => `λxz ${n[id].wavelength} λy ${Math.round(n[id].wavelength / n[id].yScale)}`;
    const lam = (id: keyof typeof n): string => {
      expect(Math.round(n[id].wavelength / n[id].yScale), `${id} is isotropic`).toBe(n[id].wavelength);
      return `λ ${n[id].wavelength}`;
    };
    expect([n.cheese.double, n.cheese.octaves, n.layer.octaves, n.cheeseRegional.octaves, n.spagRegional.octaves, n.spag2dElevation.octaves]).toEqual([true, 3, 1, 2, 2, 2]);
    expect([n.entrance.octaves, n.entrance.amplitudes]).toEqual([2, [0.5, 1.0]]);
    const s3 = c.spaghetti3d.scales, s2 = c.spaghetti2d.scales;
    const want = [
      `ramp = clamp((${c.limits.surfaceDepth} − T)·2, 0, 32)`,
      `rough     = (−0.05 − 0.05·Nrm)·(−0.4 + |Nr|)                                            Nr ${lam('roughness')}, Nrm ${lam('roughnessMod')}, 1 oct`,
      `cheese    = ${c.cheese.layerAmp}·L² + clamp(Nch + ${c.cheese.offset} − ${c.cheese.regional}·Nra, −1, 1) + clamp((${c.cheese.roofDepth} − T)/24, 0, 0.5)     Nch ${xz('cheese')}, ${n.cheese.octaves} oct, double; L ${xz('layer')}, 1 oct; Nra 2D ${lam('cheeseRegional')}, 2 oct`,
      `pillars   = (2·Np − 1 − rare)·(0.55 + 0.55·thk)³                                       Np ${xz('pillar')}; rare, thk ${xz('pillarRare')}`,
      `spag3D    = rough + clamp(rm·max(|S1|, |S2|) − ${c.spaghetti3d.thickness} − ${c.spaghetti3d.thicknessVar}·thk − ${c.spaghetti3d.regional}·Nrb, −1, 1)  S1, S2 ${lam('spag3dA')} at p/rm, rm ${s3.s0}, ${s3.s1}, ${s3.s2}, ${s3.s3} by rarity ${lam('spag3dRarity')}; thk ${lam('spag3dThickness')}; Nrb 2D ${lam('spagRegional')}, 2 oct`,
      `spag2D    = clamp(max(rm·|S| + 0.083·tm, (|${c.spaghetti2d.layerAmp}·Nel + yGrad(−64→8, 320→−40)| + tm)³), −1, 1), tm = −${c.spaghetti2d.thickness} − 0.35·thk   S ${lam('spag2d')} at p/rm, rm ${s2.s0}, ${s2.s1}, ${s2.s2}, ${s2.s3}, ${s2.s4} by rarity ${lam('spag2dRarity')}; Nel 2D ${lam('spag2dElevation')}, 2 oct; thk ${lam('spag2dThickness')}`,
      `noodle    = −${c.noodles.thickness} − 0.025·thk + ${c.noodles.ridgeMul}·max(|Ra|, |Rb|) + 4·max(0, −(Nt − ${c.noodles.regional}·Nrb − ${c.noodles.threshold}))      Nt ${lam('noodleToggle')}, thk ${lam('noodleThickness')}, Ra/Rb ${lam('noodleRidgeA')}; each noise its own interpolated slot, combined per voxel; the ${c.noodles.threshold} is \`caves.noodles.threshold\` (the SP6a spec's user's check, R31: about a third of the noodles, each about twice as thick)`,
      `entr      = min(Ne·(1/6) + ${c.entrances.offset} + yGrad(−10→0.3, 30→0), rough + clamp(max(|E1|,|E2|) − ${c.entrances.threshold}, −1, 1))   Ne ${lam('entrance')}, amps [0.5,1.0]; E1, E2 ${lam('entranceA')}`,
      `P         = tap('pillars', interpolated( 16·pillars ))      keep = rangeChoice(P·(1/16), −1e9, ${c.pillars.threshold}, −1e6, P)`,
      'caves     = max( min(E, C, S3, S2), keep )',
      // cap_f, the steep parts and final: the SP6b describe's §3.6 test (SP6b spec §15 item 15, the rock floor).
    ];
    for (const w of want) expect(block, `§3.6 lacks: ${w}`).toContain(w);
    expect([n.spag3dA.wavelength, n.entranceA.wavelength, n.noodleRidgeA.wavelength, n.pillarRare.wavelength]).toEqual([n.spag3dB.wavelength, n.entranceB.wavelength, n.noodleRidgeB.wavelength, n.pillarThickness.wavelength]);
    // §1.4's floors and caps, wet roof and island cap with the schema defaults; §1.3's continuity rule.
    const s = c.limits.bandSpan;
    expect(block).toContain(`With s = \`caves.limits.bandSpan\` ${s}, a family's depth band`);
    expect(block).toContain(`the bands are cheese ${c.cheese.minY} … ${c.cheese.maxY}, spaghetti 3D ${c.spaghetti3d.minY} … ${c.spaghetti3d.maxY}, spaghetti 2D ${c.spaghetti2d.minY} … ${c.spaghetti2d.maxY}, noodle ${c.noodles.minY} … ${c.noodles.maxY}, entrances ${c.entrances.minY} … ${c.entrances.maxY}.`.replace(/-(\d)/g, '−$1'));
    // The wet roof's closure sentence moved to 'master spec amendments (SP7a §16)' (SP7a §16 item 5: the lake roof).
    expect(block).toContain(`capTop = \`caves.limits.capTop\` ${c.limits.capTop}, which has no effect while s ≤ 16; floating_islands sets ${resolveProfile('floating_islands').caves.limits.capTop}`);
    expect(block).toContain('- **Continuity (§1.3 of the SP6a spec).** The master\'s five hard switches are continuous');
    expect(block).toContain('every cave family is a tap (SP6a: the shared terms, roughness, the ramp, the caps and the wet roof, are not, so the inspector mutes and probes a family, not a shared term)');
    expect(block).not.toContain('lakeRoof  =');
    // §2.4's derived fields name wetMask (R8): moved to 'master spec amendments (SP7a §16)' (SP7a §16 item 5 rewords it).
  });

  test('§2.3\'s section channels gain `cave` and the column record 208 ints; §2.5\'s ColumnView reads it and setProto takes it (SP6a spec §13 item 9, D20; ruling P10)', () => {
    const lines = text.split('\n');
    const from = lines.findIndex((l) => l.startsWith('### 2.3 '));
    const to = lines.findIndex((l, i) => i > from && l.startsWith('### 2.4 '));
    expect(from, 'no §2.3').toBeGreaterThanOrEqual(0);
    const block = lines.slice(from, to).join('\n');
    // The `cave` entry's bits 4-7 moved to 'master spec amendments (SP6b §15)' (SP6b §15 item 8 writes the cave biome there).
    expect(block).toContain('`cave` (u8 per voxel: the cave kind in bits 0-3;');
    expect(block).toContain('**Final section descriptor**, 5 × int32 per section (the `cave` entry amended by SP6a):');
    expect(block).toContain('**Proto section descriptor**, 3 × int32: blocks, fluid and `cave` (amended by SP6a).');
    // The record line moved to 'master spec amendments (SP7a §16)' (SP7a §16 item 4 grows the record to 232 ints).
    expect(block).toContain('| 16-135 | final descriptors (24 × 5) |');
    expect(block).toContain('| 136-207 | proto descriptors (24 × 3) |');
    expect(text).toContain('interface ColumnWriter { setProto(sy:number, blocks:Uint16Array, fluid:Uint8Array, cave?:Uint8Array): void');
    expect(text).toContain('sectionCave(sy:number): Uint8Array|number; cave(lx:number, y:number, lz:number): number /* SP6a: the cave channel; a proto view reads the proto set */');
  });

  test('§3.8\'s carvers as built: the window R = 11, the paths with the rooms and the underground worm\'s shrink below y 40, the carving rules (SP6a spec §13 item 12)', () => {
    const lines = text.split('\n');
    const from = lines.findIndex((l) => l.startsWith('### 3.8 '));
    const to = lines.findIndex((l, i) => i > from && l.startsWith('### 3.9 '));
    expect(from, 'no §3.8').toBeGreaterThanOrEqual(0);
    const block = lines.slice(from, to).join('\n');
    expect(block).toContain('within R = 11 chunks (23 × 23), R derived from the leaves\' maxima (SP6a)');
    // The window is the constant the carve uses.
    expect(CARVER_WINDOW_R).toBe(11);
    // §2.2-§2.3's paths as built: the room and the underground worm's shrink below y 40.
    expect(block).toContain('- a room (SP6a): with chance 0.25 a worm starts with an ellipsoid of horizontal radius (1 + 6·u)·hMul and vertical radius that times yScale ∈ [0.1, 0.9] (Minecraft\'s room);');
    expect(block).toContain('shrinking to nothing over the 16 blocks below y 40 (`caves.undergroundWorms.maxY`), so none reaches above y 40 (SP6a)');
    // The CARVABLE sentence moved to 'master spec amendments (SP7a §16)' (SP7a §16 item 5 rewords its aquifer clause).
    expect(block).toContain('carving runs before the surface pass, which skins the carved column (SP6a)');
    // The values as built are the schema's defaults (the carver leaves, Task 27): a retune amends the master.
    const w = DEFAULTS.caves.worms, u = DEFAULTS.caves.undergroundWorms, r = DEFAULTS.caves.ravines, sh = w.shape;
    const sgn = (v: number): string => (v < 0 ? `−${-v}` : `${v}`);
    expect(block).toContain(`cave carver (worm): p = ${w.chance}, plus an underground-only carver (underground worm) with p = ${u.chance}, starting at y ${sgn(u.startYMin)} … ${u.startYMax} and shrinking to nothing over the 16 blocks below y ${u.maxY}`);
    expect(block).toContain(`canyon carver (ravine): p = ${r.chance}.`);
    expect(block).toContain(`y uniform in [${sgn(w.startYMin)}, ${w.startYMax}]`);
    expect(block).toContain(`n = max(1, ${w.length} − ⌊${w.lengthVar}·u⌋) steps`);
    expect(block).toContain(`hMul ∈ [${w.radiusMin}, ${w.radiusMax}]`);
    expect(block).toContain(`vMul ∈ [${w.vRatioMin}, ${w.vRatioMax}]`);
    expect(block).toContain(`floor_level in [${sgn(w.floorMin)}, ${sgn(w.floorMax)}]`);
    expect(block).toContain(`with chance ${w.roomChance} a worm starts with an ellipsoid`);
    expect(block).toContain(`yScale ∈ [${w.roomYScaleMin}, ${w.roomYScaleMax}]`);
    expect(block).toContain(`a branch at the midpoint with ${100 * w.branchChance}% chance`);
    expect(block).toContain(`pitch ·= ${sh.pitchKeep}; yaw += ${sh.yawStep}·yd; pitch += ${sh.pitchStep}·pd; yd = ${sh.yawDriftKeep}·yd + (u − u)·u·${sh.yawDriftMul}; pd = ${sh.pitchDriftKeep}·pd + (u − u)·u·${sh.pitchDriftMul}`);
    expect(block).toContain(`start y ${r.startYMin}-${r.startYMax}, yScale ${r.yScale}, vertical rotation ±${r.vRotation}, trapezoid thickness 0-${r.thicknessMax} with plateau ${r.plateau}`);
    expect(block).toContain(`redrawn every ${r.widthSmoothness} blocks (width smoothness ${r.widthSmoothness})`);
    expect(block).toContain(`length ${r.lengthMin}-${r.lengthMax} (SP6a)`);
    expect(block).toContain(`a worker LRU of ${CARVER_CACHE_PATHS} entries (\`CARVER_CACHE_PATHS\``);
    expect(block).not.toContain('within 8 columns');
  });

  /** [§1 entry head, the token its entry holds, the file on disk]; each later task that creates a module appends its row. */
  const SP6A_MODULES: Array<[head: RegExp, token: string, file: string]> = [
    [/^\s+caves\/carvers\.ts /, 'carve.ts tags.ts (SP6a)', 'src/gen/caves/tags.ts'],
    [/^\s+caves\/carvers\.ts /, 'carvers.ts', 'src/gen/caves/carvers.ts'],
    [/^\s+caves\/carvers\.ts /, 'carverCache.ts', 'src/gen/caves/carverCache.ts'],
    [/^\s+caves\/carvers\.ts /, 'carve.ts', 'src/gen/caves/carve.ts'],
    [/^\s+mesh\/greedy\.ts /, 'xray.ts (SP6a)', 'src/mesh/xray.ts'],
    [/^\s+materials\/index\.ts /, '(SP6a: the X-ray material, glsl/xray.glsl.ts)', 'src/render/materials/glsl/xray.glsl.ts'],
    [/^\s+ui\/world\/\* /, 'xrayStrip.ts (SP6a)', 'src/ui/world/xrayStrip.ts'],
    [/^\s+ui\/map\/\* /, 'cavesTab.ts (SP6a)', 'src/ui/map/cavesTab.ts'],
    [/^\s+test\/ unit\/ metrics\//, '(SP6a: metrics/caves.metric.ts', 'test/metrics/caves.metric.ts'],
    [/^\s+test\/ unit\/ metrics\//, '(SP6a: metrics/caves.metric.ts, bench/inlined.ts)', 'test/bench/inlined.ts'],
  ];

  test('§1 names each SP6a module in its entry, which exists; the line under gen/ names carve.ts and tags.ts (SP6a spec §13 item 8)', () => {
    expect(SP6A_MODULES.length, 'SP6A_MODULES has no rows').toBeGreaterThan(0);
    for (const [head, token, file] of SP6A_MODULES) {
      const entry = layoutEntry(head);
      expect(entry, `§1 has no entry matching ${head}`).not.toBe('');
      expect(entry, `§1's ${head} entry does not name ${token}`).toContain(token);
      expect(existsSync(`${ROOT_DIR}${file}`), `${file} does not exist`).toBe(true);
    }
    expect(text.split('\n')).toContain('      caves/carvers.ts carverCache.ts carve.ts tags.ts (SP6a)');
  });

  test('§3.6\'s debug-channel sentence: T writes the winning kind per carved voxel into the `cave` channel (SP6a spec §13 item 11)', () => {
    const lines = text.split('\n');
    const from = lines.findIndex((l) => l.startsWith('**Default expression (the `density.defs` leaf\'s default since SP3d'));
    const to = lines.findIndex((l, i) => i > from && l.startsWith('**As built by SP3b**'));
    const block = lines.slice(from, to).join('\n');
    expect(block).toContain('T writes the winning kind per carved voxel into the `cave` channel (SP6a)');
    expect(text).not.toContain('In the harness, a debug channel records the winning cave term per carved voxel.');
  });

  test('§4.5\'s pass list gains the X-ray pass and its draw calls +1 per region with X-ray rows (SP6a spec §13 item 13)', () => {
    const at = text.indexOf('### 4.5 Render structure');
    const s45 = text.slice(at, text.indexOf('### 4.6 ', at));
    const order = s45.slice(s45.indexOf('**Pass order:**'), s45.indexOf('**Draw calls:**'));
    const xray = order.split('\n').find((l) => /^\d+\. /.test(l) && l.includes('X-ray'));
    expect(xray, 'no X-ray item in §4.5\'s pass order').toBeDefined();
    // The spec's wording, capitalised as the list's items are.
    expect(xray!.startsWith('8. The X-ray pass (SP6a): cave walls and the surface film, additive, drawn alone while the X-ray is on')).toBe(true);
    // SP5c's item 7 stays as pinned above.
    expect(order.split('\n')).toContain('7. Selection box, and with the selection tool (SP5c) its volume box and the ghost, drawn after the translucent pass.');
    const calls = s45.split('\n').find((l) => l.startsWith('**Draw calls:**'));
    expect(calls).toContain('+1 per region with X-ray rows (SP6a)');
  });

  test('§4.5\'s RegionBatch buffer policy: optimise at 10 % or when it makes the rows fit, else ×1.25 or to the rows\' fit, the idle shrink, as `regionBatch.ts` holds it (SP6a spec §5.1, Task 48)', () => {
    const at = text.indexOf('### 4.5 Render structure');
    const s45 = text.slice(at, text.indexOf('**Fallback.**', at));
    expect(s45).toContain('Vertex and index capacity are reserved per preset (SP4b; SP4a sizes each region exactly at load) (Medium: opaque 131,072 vertices / 196,608 indices, translucent 16,384 / 24,576, cutout 8,192 / 12,288 on demand, 1,536 instances; when full, `optimize()` at 10 % deleted space or when it would make the waiting rows fit, else ×1.25 or to the waiting rows\' fit when that is more, the instance table ×1.5; a batch above its reservation, idle for 240 pumps with ≥ 20 % slack, is compacted and shrunk to its use ×1.1 in the frame\'s structural slot; amended by SP6a: SP4b\'s `optimize()` above 40 % deleted space, else ×1.5, let a batch reach about 2.5 × its use); opaque starts at a reservation sized so the sum over regions matches §7 (≈ 100k vertices for a typical region) and grows via `setGeometrySize`.');
    expect(s45).toContain('- `optimize()` runs when fragmentation reaches 10% (SP6a; 40% before) or would make the waiting rows fit.');
    expect(s45).not.toContain('`optimize()` runs when fragmentation exceeds 40%');
    expect(s45).not.toContain('and grows ×1.5 via `setGeometrySize`');
    // The values are the code's.
    expect([OPTIMIZE_AT, BATCH_GROWTH, GROWTH, SHRINK_IDLE_PUMPS, SHRINK_MIN_SLACK, SHRINK_HEADROOM]).toEqual([0.1, 1.25, 1.5, 240, 0.2, 1.1]);
    // §4.3's structural operations name the idle shrink (Task 53; SP4b's clause pinned in the SP4b describe).
    expect(text.split('\n').find((l) => l.startsWith('**Uploads** are capped'))).toContain('(SP6a: RegionBatch\'s idle shrink is one more structural operation, at most one batch per pump, §4.5)');
    // RegionMesh's arena keeps SP4b's rule (the Fallback paragraph, pinned in the SP4b describe).
    expect(text).toContain('compaction above 40 % free space, else ×1.5), and culling per region');
  });

  test('§4.3\'s caps: the non-interactive aux jobs wait while the 3D is visible and the world regenerates inside RD (SP6a spec §13 item 22, §4; Task 48e lever a)', () => {
    const at = text.indexOf('### 4.3 Scheduling');
    const s43 = text.slice(at, text.indexOf('### 4.4 ', at));
    const caps = s43.split('\n').find((l) => l.startsWith('- LOD, MAP, SLICE and METRIC ≤ 1 while any T is pending within RD'));
    expect(caps, 'no `- LOD, MAP, SLICE and METRIC ≤ 1 …` line in §4.3').toBeDefined();
    expect(caps).toContain('(SP6a: while the 3D is visible and the world regenerates inside RD after an Apply, the non-interactive aux jobs wait until the refill is done; the map\'s tiles resume after it)');
  });

  test('§4.3\'s caps: T, D and L may take the idle MESH slot while the world regenerates and no MESH waits (SP6a spec §13 item 22, §4; Task 48e lever b)', () => {
    const at = text.indexOf('### 4.3 Scheduling');
    const s43 = text.slice(at, text.indexOf('### 4.4 ', at));
    expect(s43).toContain('- In flight per type: T ≤ N−1, MESH ≤ N (SP6a: while the world regenerates after an Apply and no MESH job waits, T, D and L may take the idle MESH slot: T ≤ N and T + D + L ≤ min(N, the throttle\'s cap + 1); a waiting MESH takes the next slot that frees).');
  });

  test('§6.4\'s T5 row compares surfaceEst3 with the pre-cave top, its thresholds unchanged (SP6a spec §13 item 21)', () => {
    const t5 = text.split('\n').find((l) => l.startsWith('| T5 |'));
    expect(t5, 'no T5 row in §6.4').toBeDefined();
    expect(t5).toContain("; SP6a: vs the pre-cave top (the top of the `precave` tap's run over the true top), the surface's cave holes being C9's (amended by SP6a) |");
    expect(t5!.endsWith('| median ≤ 1, p90 ≤ 2, p99 ≤ 6 |')).toBe(true);
  });

  test('§5.9 names X, PageUp / PageDown / Home and L, the X-ray\'s and night vision\'s keys, after the placing keys (SP6a spec §13 item 15, §7.1)', () => {
    const at59 = text.indexOf('### 5.9 Controls');
    const s59 = text.slice(at59, text.indexOf('## 6. ', at59));
    expect(s59).toContain('while placing a paste, the wheel, ↑, ↓ (turn, raise, lower it; SP5c); X (X-ray; SP6a); PageUp / PageDown / Home (the X-ray band; SP6a); L (night vision; SP6a);');
    // The master's 'L (slice)' was never bound; L is night vision (dropped at the exit, Task 53).
    expect(s59).not.toContain('L (slice)');
  });

  test('§4.8\'s Lightmap gains the light floor; §6.3\'s Lightmap line states it against the midnight sky-15 texel (SP6a spec §13 item 14, §6.1)', () => {
    const at48 = text.indexOf('### 4.8 Lighting');
    const s48 = text.slice(at48, text.indexOf('### 4.9 ', at48));
    expect(s48).toContain('a light floor F = 0.02 lifting every texel before the brightness (SP6a)');
    const at63 = text.indexOf('### 6.3 ');
    const s63 = text.slice(at63, text.indexOf('### 6.4 ', at63));
    expect(s63).toContain('(0,0) = the light floor: > 0 and ≤ 0.3 × the midnight sky-15 texel\'s luminance at every β, with night vision off (SP6a)');
    expect(text).not.toContain('(0,0) ≤ 0.02 luminance');
  });

  test('§4.8\'s Lightmap gains night vision; §4.16\'s overridable settings gain it (SP6a spec §13 items 14, 15, §6.2)', () => {
    const at48 = text.indexOf('### 4.8 Lighting');
    const s48 = text.slice(at48, text.indexOf('### 4.9 ', at48));
    expect(s48).toContain('night vision normalising each texel to its brightest channel, eased over 0.3 s (SP6a)');
    const at416 = text.indexOf('### 4.16 ');
    const s416 = text.slice(at416, text.indexOf('### 4.17 ', at416));
    const overridable = s416.split('\n').find((l) => l.startsWith('- Every setting can be overridden individually'));
    expect(overridable).toBeDefined();
    expect(overridable).toContain('night vision (SP6a)');
  });

  test('§6.1: debugTags reads the store\'s cave channel and adds the pillar bit; the references gain the 3D sky flood and components and a global carver reference (SP6a spec §13 item 17)', () => {
    const at = text.indexOf('### 6.1 Harness and suites');
    const s61 = text.slice(at, text.indexOf('### 6.2 ', at));
    const harness = s61.slice(s61.indexOf('**Harness**'), s61.indexOf('**References**'));
    const debug = harness.split('\n').find((l) => l.startsWith('- SP6a: `debugTags`'));
    expect(debug, 'no SP6a debugTags line under §6.1\'s Harness').toBeDefined();
    expect(debug).toContain('`debugTags` reads the store\'s `cave` channel and adds the pillar bit');
    expect(debug).toContain('(amended by SP6a)');
    const refs = s61.slice(s61.indexOf('**References**'), s61.indexOf('**Region cache**')).split('\n');
    expect(refs).toContain('- 3D sky flood and components; a global carver reference (SP6a);');
    // The raycast reference's line moved to 'master spec amendments (SP6b §15)' (SP6b §15 item 19 words it as built).
  });

  test('§6.4\'s C7 row holds the four construction parts with their 0 bounds, which THRESHOLDS holds activeFrom SP6a; MetricId names C7-C9 (SP6a spec §13 item 18, §10.1, D26)', () => {
    const c7 = text.split('\n').find((l) => l.startsWith('| C7 |'));
    expect(c7, 'no C7 row in §6.4').toBeDefined();
    const cells = c7!.split(' | ');
    // [ '| C7', definition, 'threshold |' ]: the parts in the definition in order, one 0 bound each.
    const parts = ['carverReference', 'reachOverflow', 'endTaper', 'islandCapAir'];
    let from = 0;
    for (const part of parts) {
      const i = cells[1]!.indexOf(`\`${part}\``, from);
      expect(i, `§6.4's C7 row does not name \`${part}\` after the previous part`).toBeGreaterThan(-1);
      from = i;
    }
    // The threshold cell moved to 'master spec amendments (SP6b §15)' (SP6b §15 item 20 appends the bottom parts; ruling P27).
    for (const part of parts) {
      const tiers = part === 'islandCapAir' ? { tiers: ['quick', 'full'] } : {};
      expect(THRESHOLDS.C7?.[part], `THRESHOLDS.C7.${part}`).toEqual({ max: 0, activeFrom: 'SP6a', ...tiers });
    }
    expect(Object.keys(THRESHOLDS.C7 ?? {}).slice(0, 4)).toEqual(parts);
    // The row says where islandCapAir is gated, as THRESHOLDS does.
    expect(cells[1]).toContain('quick and full');
    const ids = readFileSync(fileURLToPath(new URL('../../src/core/ids.ts', import.meta.url)), 'utf8');
    expect(ids).toContain("| 'C1' | 'C2' | 'C3' | 'C4' | 'C5' | 'C6' | 'C7' | 'C8' | 'C9'");
  });

  /**
   * Item 18 (Task 38): §6.4's C1-C9 rows name the tuning parts as built, in order, with their bounds, which THRESHOLDS
   * holds activeFrom SP6a at §10.1's bounds but as ruling R21 sets them (the user's, the SP6a spec's Threshold log):
   * C6 1.25 (the master's 1.1 pending), the guards of C7 and C8, C8.largeShare recorded, and the region-size parts on
   * quick and full. The bounds below are the rows' threshold cells, part by part.
   */
  test('§6.4\'s C1-C9 rows name the tuning parts and their bounds, which THRESHOLDS holds activeFrom SP6a (SP6a spec §13 item 18, §10.1, R21)', () => {
    const QF = ['quick', 'full'] as const;
    // `activeFrom` 'SP6a' unless a part says otherwise (C7.waterWall: recorded in SP7a, its row SP7b's, the SP7a spec's
    // rulings R24 item 1; SP7d's since the SP7b split, the SP7b spec §15.1; SP7f's since the SP7d split, the SP7d spec's
    // approval I).
    type Bound = { min?: number; max?: number; tiers?: readonly string[]; activeFrom?: SubProjectId };
    // C1's, C6's and C7's threshold cells moved to 'master spec amendments (SP6b §15)' (SP6b §15 item 20 rewords them;
    // ruling P27): null here, their parts and bounds still checked.
    const rows: Array<[id: 'C1' | 'C2' | 'C3' | 'C4' | 'C5' | 'C6' | 'C7' | 'C8' | 'C9', parts: Array<[part: string, bound: Bound]>, cell: string | null]> = [
      ['C1', [['voidShareMin', { min: 0.05 }], ['voidShareMax', { max: 0.15 }]], null],
      ['C2', [['skyComponents', { min: 20 }], ['skyShare', { min: 0.2 }]], '≥ 20 per km² / ≥ 20%'],
      ['C3', [
        ['cheeseShare', { min: 0.2 }], ['spaghettiShare', { min: 0.1 }], ['noodleShare', { min: 0.005 }], ['carverShare', { min: 0.1 }],
        ['entranceShare', { min: 0.02 }], ['pillars', { min: 0.9 }], ['ravines', { min: 10 }], ['ravinesSky', { min: 3 }], ['maxShare', { max: 0.7 }],
      ], 'cheese ≥ 20%, spaghetti ≥ 10%, noodle ≥ 0.5% (2% until the SP6a user\'s check, R31), carvers ≥ 10%, entrances ≥ 2%; pillars in ≥ 90% of 8×8-chunk blocks; ravines ≥ 10/km² (sky-exposed ≥ 3/km²); the largest kind ≤ 70%'],
      ['C4', [['bands', { min: 0.02 }], ['floorPeak', { max: 0.1 }]], '≥ 2% each / ≤ 10%'],
      ['C5', [['largest', { max: 0.6, tiers: QF }], ['landCarved', { min: 0.6 }], ['thinnest', { min: 4 }], ['thinnestByKind', { min: 1.5 }]], '< 60% of void / ≥ 60% / ≥ 4 / ≥ 1.5'],
      ['C6', [['latticeBias', { max: 1.25 }]], null],
      ['C7', [
        ['borderPlaneRatio', { min: 0.9, max: 1.1 }], ['verticalStep', { max: 8.1 }], ['flatWallShare', { max: 0.037 }], ['switchWall', { max: 2 }],
        ['waterWall', { max: 0, activeFrom: 'SP7f' }],
      ], null],
      ['C8', [['aperiodicity', { min: 0.63, tiers: QF }], ['typeMixVariation', { min: 0.021 }], ['sizeSpread', { min: 1.5, tiers: QF }]], '≥ 0.63 / ≥ 0.021 / ≥ 1.5'],
      ['C9', [['nearestEntrance', { max: 192 }], ['entrancesMax', { max: 150, tiers: QF }], ['holedSurface', { max: 0.02 }], ['thinRoof', { max: 0.05 }]],
        '≤ 192 / ≤ 150 per km² / ≤ 2% / ≤ 5%'],
    ];
    const lines = text.split('\n');
    for (const [id, parts, cell] of rows) {
      const row = lines.find((l) => l.startsWith(`| ${id} |`));
      expect(row, `no ${id} row in §6.4`).toBeDefined();
      const cells = row!.split(' | ');
      expect(cells.length, `${id}'s row has three cells`).toBe(3);
      if (cell !== null) expect(cells[2], `${id}'s threshold cell`).toBe(`${cell} |`);
      let from = 0;
      for (const [part, bound] of parts) {
        const i = cells[1]!.indexOf(`\`${part}\``, from);
        expect(i, `§6.4's ${id} row does not name \`${part}\` after the previous part`).toBeGreaterThan(-1);
        from = i;
        expect(THRESHOLDS[id]?.[part], `THRESHOLDS.${id}.${part}`).toEqual({ activeFrom: 'SP6a', ...bound });
      }
      // THRESHOLDS holds no other tuning part of the id (C7's construction parts come first, pinned above).
      // SP6a's parts only: SP6b appends its own (C7.bottomPlane, …), which its describe pins (SP6b rulings P16, P27).
      const tuning = Object.keys(THRESHOLDS[id] ?? {})
        .filter((p) => THRESHOLDS[id]?.[p]?.activeFrom === 'SP6a' || (id === 'C7' && p === 'waterWall')).slice(id === 'C7' ? 4 : 0);
      expect(tuning, `${id}'s tuning parts`).toEqual(parts.map(([p]) => p));
      // Each row says where its parts gated on quick and full are gated, as THRESHOLDS does.
      if (parts.some(([, b]) => b.tiers !== undefined)) expect(cells[1], `${id}'s row`).toContain('gated on quick and full');
    }
    const def = (id: string): string => lines.find((l) => l.startsWith(`| ${id} |`))!.split(' | ')[1]!;
    // R21 (c): C8.largeShare is recorded, not gated, and the guards' definitions go to SP12.
    expect(THRESHOLDS.C8?.largeShare, 'C8.largeShare is recorded, not gated').toBeUndefined();
    expect(def('C8')).toContain('`largeShare`, the share of 32 × 32-chunk regions holding a component ≥ 50k voxels (proposed 10-40 %), is recorded, not gated');
    for (const id of ['C7', 'C8']) expect(def(id), `${id}'s guards`).toContain('their definitions handed to SP12 (R21)');
    // C6's definition as built (item 18) and D4's figures accepted by the user (R21 (a)).
    expect(def('C6')).toContain('within each 16-block band, the carve rate per lattice residue (y mod 8, x and z mod 4) over the band\'s mean');
    expect(def('C9')).toContain('the user accepted these bounds with the measurements at SP6a\'s tuning (the SP6a spec D4, R21)');
    // R32 (the user's check): C5.thinnest reads the components not mostly noodle, as thinnestAxes' notNoodle does (test/harness/caveMetrics.ts).
    expect(def('C5')).toContain('/ `thinnest`, the median local thickness of the components ≥ 64 voxels that are not mostly noodle (more than half their voxels noodle; noodles are about one voxel wide by design; the SP6a spec\'s ruling R32, the user\'s) /');
    // Item 18's S1, L2 and R2 rows.
    expect(lines.find((l) => l.startsWith('| S1 |'))).toContain('(SP6a: `grassSky0` gated from SP6a and `grassNoSky` stays beside it, the SP6a spec D33; amended by SP6a)');
    expect(lines.find((l) => l.startsWith('| L2 |'))).toBe('| L2 | enclosed cave air ≥ 16 deep with sky > 0 (SP6a: re-asserted with real caves, most of the enclosed air it counts the caves\' and the carvers\'; amended by SP6a) | 0 |');
    const r2 = lines.find((l) => l.startsWith('| R2 |'))!;
    expect(r2).toMatch(/SP6a's re-baseline: re-measured with caves, 0\.\d+ \/ 0\.\d+ on quick, the bounds kept \(amended by SP6a\) \|$/);
    expect([THRESHOLDS.R2?.quadsPerFaceAo?.max, THRESHOLDS.R2?.quadsPerFaceNoAo?.max]).toEqual([0.85, 0.55]);
    // R21 (c): SP12's "Received from SP6a" line carries the guards' definitions (the SP6a spec §14's SP12 bullet).
    const sp12Received = sp12Entry().split('\n').find((l) => l.startsWith('- Received from SP6a (its spec §14; amended by SP6a):'));
    expect(sp12Received).toContain('the definitions of the cave parts SP6a gates as regression guards or records (ruling R21, the SP6a spec\'s Threshold log): `C7.verticalStep`');
  });

  test('§6.4\'s G1 row names L13\'s and L14\'s parts and their bounds, which THRESHOLDS holds activeFrom SP6a (SP6a spec §13 item 18, §10.6, D29)', () => {
    const g1 = text.split('\n').find((l) => l.startsWith('| G1 |'));
    expect(g1, 'no G1 row in §6.4').toBeDefined();
    const cells = g1!.split(' | ');
    expect(cells.length, 'G1\'s row has three cells').toBe(3);
    // The parts in the definition cell, in order, each in THRESHOLDS with the bound the target cell states.
    const parts: Array<[part: string, max: number]> = [
      ['caveP95', 16.7], ['caveOver33', 0], ['caveMainP95', 6],
      ['xrayP95', 16.7], ['xrayOver33', 0], ['xrayMainP95', 6], ['xrayGpuMB', 150], ['xrayDrawCalls', 100], ['xrayToggleMaxMs', 33],
    ];
    let from = 0;
    for (const [part, max] of parts) {
      const i = cells[1]!.indexOf(`\`${part}\``, from);
      expect(i, `§6.4's G1 row does not name \`${part}\` after the previous part`).toBeGreaterThan(-1);
      from = i;
      expect(THRESHOLDS.G1?.[part], `THRESHOLDS.G1.${part}`).toEqual({ max, activeFrom: 'SP6a' });
    }
    expect(Object.keys(THRESHOLDS.G1 ?? {}).filter((p) => THRESHOLDS.G1?.[p]?.activeFrom === 'SP6a')).toEqual(parts.map(([p]) => p));
    expect(cells[1]).toContain('SP6a re-measures every Chrome cell with caves into `assets/sp6a/` and gates the bench\'s cave leg L13');
    expect(cells[1]).toContain('`G1.caves`');
    expect(cells[1]).toContain('`G1.xray`; the RD 16 segment recorded) (the SP6a spec §10.6, D29; amended by SP6a)');
    // The target cell: L13's and L14's bounds as the plan words them.
    expect(cells[2]).toContain('caves: frame p95 ≤ 16.7 ms, no frame > 33 ms, main thread p95 ≤ 6 ms; the X-ray at RD 12: the same, GPU ≤ 150 MB, draw calls ≤ 100, a toggle\'s frame ≤ 33 ms (SP6a, from L13 and L14; the map\'s first open in L14 recorded, not gated: `xrayMapOpenMaxMs`, the SP6a spec §10.6)');
  });

  test('§7\'s "Measured in SP6a" line names the rows with their values and gates; the T gate in §7 and §3.0 as ruling R14 set it; §8 risk 3\'s outcome (SP6a spec §13 item 19)', () => {
    const lines = text.split('\n');
    const line = lines.find((l) => l.startsWith('- **Measured in SP6a** (amended by SP6a):'));
    expect(line, 'no `- **Measured in SP6a** (amended by SP6a): …` line in §7').toBeDefined();
    // The bench rows it names are measured by BENCH_ROWS; finder.nearest is logged outside them (recorded, no gate).
    const rows: readonly string[] = BENCH_ROWS;
    for (const row of ['terrain.real', 'terrain.islands', 'terrain.caves.warm', 'carver.paths', 'mesh.xray', 'slice.caves128', 'density.cornerInlined']) {
      expect(line, `§7's "Measured in SP6a" line does not name ${row}`).toContain(`\`${row}\``);
      expect(rows, `BENCH_ROWS does not measure ${row}`).toContain(row);
    }
    expect(line).toContain('`finder.nearest`');
    expect(rows).not.toContain('finder.nearest');
    // Each named row carries a measured value (a number of ms after its name).
    for (const row of ['terrain.real', 'terrain.islands', 'terrain.caves.warm', 'carver.paths', 'mesh.xray', 'slice.caves128', 'finder.nearest']) {
      const after = line!.slice(line!.indexOf(`\`${row}\``));
      expect(after, `${row} has no measured value`).toMatch(/^`[^`]+`[^;]*?\d+(?:\.\d+)? ms/);
    }
    // The gates are the bench's constants.
    expect(line).toContain(`gated at p50 ≤ ${TERRAIN_P50_MAX_MS} ms, p99 ≤ ${TERRAIN_P99_MAX_MS} ms by \`TERRAIN_P50_MAX_MS\` and \`TERRAIN_P99_MAX_MS\``);
    expect(line).toContain(`gated at p50 ≤ ${ISLANDS_P50_MAX_MS} ms, p99 ≤ ${ISLANDS_P99_MAX_MS} ms by \`ISLANDS_P50_MAX_MS\` and \`ISLANDS_P99_MAX_MS\``);
    expect(line).toContain(`gated at p50 ≤ ${SLICE_CAVES_P50_MAX_MS} ms by \`SLICE_CAVES_P50_MAX_MS\``);
    // The kill criterion's ratio, within its 25 % (the SP6a spec §10.5; master's Kill criterion below).
    const kill = /the kill criterion: [^;]*?(\d+(?:\.\d+)?) % of `terrain\.real`'s p50/.exec(line!);
    expect(kill, 'the line states the kill criterion\'s share of terrain.real\'s p50').not.toBeNull();
    expect(Number(kill![1])).toBeLessThanOrEqual(25);
    expect(line).toContain('so no `new Function` codegen');
    // The fill is the committed 4-worker Chrome file's reveal (g1.metric.ts' mediumFill4wMs).
    const w4 = JSON.parse(readFileSync(`${ROOT_DIR}docs/superpowers/specs/assets/sp6a/bench-iris-chrome-w4.json`, 'utf8')) as { load: { revealMs: number } };
    expect(line).toContain(`\`mediumFill4wMs\` ${Math.round(w4.load.revealMs).toLocaleString('en-US')} ms in Chrome on the Iris Xe with 4 workers (\`assets/sp6a/bench-iris-chrome-w4.json\`)`);
    // It follows SP4a's measured line, inside §7.
    const sp4a = text.indexOf('- **Measured in SP4a** (amended by SP4a):');
    const at = text.indexOf(line!);
    expect(sp4a).toBeGreaterThan(text.indexOf('## 7. Performance budget'));
    expect(at).toBeGreaterThan(sp4a);
    expect(at).toBeLessThan(text.indexOf('## 8. Risks'));
    // The T gate's text "≤ 10 / 20" in §7's table and §3.0's T budget, now gated as ruling R14 set it.
    const gate = `now gated as p50 ≤ ${TERRAIN_P50_MAX_MS}, p99 ≤ ${TERRAIN_P99_MAX_MS} for \`terrain.real\` by \`TERRAIN_P50_MAX_MS\` and \`TERRAIN_P99_MAX_MS\`, and p50 ≤ ${ISLANDS_P50_MAX_MS}, p99 ≤ ${ISLANDS_P99_MAX_MS} for \`terrain.islands\` by \`ISLANDS_P50_MAX_MS\` and \`ISLANDS_P99_MAX_MS\` (ruling R14, the SP6a spec's Threshold log; amended by SP6a)`;
    const tGate = lines.find((l) => l.startsWith('| **T gate** |'));
    expect(tGate, 'no T gate row in §7').toBeDefined();
    // SP7a §16 item 17 appends its clause to the row (pinned whole in the SP7a describe); SP6a's part is the prefix.
    expect(tGate).toContain(`**≤ 10 / 20** (09: 150-270 ms per column; SP6a: ${gate}`);
    const t30 = lines.find((l) => l.startsWith('| T (terrain) |'));
    expect(t30, 'no T row in §3.0').toBeDefined();
    expect(t30!.endsWith(`| none | ≤ 10 / 20 ms (SP6a: ${gate}) |`)).toBe(true);
    // §8 risk 3: the outcome, which levers ran (the SP6a spec's Tasks 15, 37 and 48).
    const r3 = text.slice(text.indexOf('3. **T cost of the full cave family in JS, plus DAG closures.**'), text.indexOf('4. **Hashed-lattice noise cost.**'));
    const outcome = r3.split('\n').find((l) => l.startsWith('   - Outcome (SP6a; amended by SP6a):'));
    expect(outcome, 'no `- Outcome (SP6a; amended by SP6a):` line under risk 3').toBeDefined();
    for (const phrase of ['lever 4', 'lever 5', 'lever 6 recorded inert', 'lever 7a', 'lever 7c', 'ruling R14', 'was skipped, none being left (ruling R20 (a))', 'Task 48\'s render-side levers', 'the RegionBatch policy v2', 'the X-ray batches drawing nothing while the X-ray is off', 'the map tool premounted hidden', 'the refill levers (a)', 'The codegen kill criterion did not fire']) {
      expect(outcome, `risk 3's outcome does not name ${phrase}`).toContain(phrase);
    }
  });

  /**
   * Ruling P52: every item of the SP6a spec's §13 has a test in this describe that names it in its title ("§13 item 16",
   * "§13 items 1-7", "§13 items 7 and 11", "§13 items 14, 15"); the item numbers come from the describe's registered tests
   * and from the spec's §13 as it stands, so an item added to §13 without its pin turns this red.
   */
  test('every item of the SP6a spec §13 is pinned by a test of this describe that names it (ruling P52)', ({ task }) => {
    expectSectionItemsPinned(task, 'SP6a', '2026-11-02-sp6a-cave-shapes-design.md', '## 13. Master-spec amendments made with this spec', '## 14. Notes handed to later SPs', '§13');
  });
});

describe('master spec amendments (SP6b §15)', () => {
  test('§10\'s SP6b header names the size and the spec (SP6b spec §15 item 1)', () => {
    const sp6b = spEntry('SP6b', 'SP7a');
    expect(sp6b.startsWith('**SP6b — Cave biomes** (XL; SP6a). Spec: `2026-11-12-sp6b-cave-biomes-design.md`.'), 'the SP6b header').toBe(true);
  });

  /** [§1 entry head, the token its entry holds, the file on disk]; each later task that creates a module appends its row. */
  const SP6B_MODULES: Array<[head: RegExp, token: string, file: string]> = [
    [/^\s+biomes\/registry\.ts /, 'caveRegistry.ts cavePicker.ts (SP6b)', 'src/gen/biomes/caveRegistry.ts'],
    [/^\s+biomes\/registry\.ts /, 'cavePicker.ts', 'src/gen/biomes/cavePicker.ts'],
    [/^\s+lod\/rings\.ts /, 'caveCulling.ts (SP6b; frustum culling is three\'s per instance)', 'src/render/culling/caveCulling.ts'],
    [/^\s+test\/ unit\/ metrics\//, '(SP6b: R3 in metrics/caves.metric.ts\'s caves-biomes group, harness/cull.ts; the raycast reference in harness/refs.ts)', 'test/harness/cull.ts'],
  ];

  test('§1 names each SP6b module in its entry, which exists (SP6b spec §15 item 6)', () => {
    expect(SP6B_MODULES.length, 'SP6B_MODULES has no rows').toBeGreaterThan(0);
    for (const [head, token, file] of SP6B_MODULES) {
      const entry = layoutEntry(head);
      expect(entry, `§1 has no entry matching ${head}`).not.toBe('');
      expect(entry, `§1's ${head} entry does not name ${token}`).toContain(token);
      expect(existsSync(`${ROOT_DIR}${file}`), `${file} does not exist`).toBe(true);
    }
  });

  test('§1\'s metrics entry and "Banned APIs" name sp6bGoldens.ts (the sp6b.* goldens), which exists (SP6b spec §15 item 6)', () => {
    const entry = layoutEntry(/^\s+metrics\/\*\.ts\s/);
    expect(entry).toContain('SP6a: sp6aGoldens.ts, the sp6a.* goldens;');
    expect(entry).toContain('SP6b: sp6bGoldens.ts, the sp6b.* goldens;');
    expect(existsSync(`${ROOT_DIR}src/metrics/sp6bGoldens.ts`), 'src/metrics/sp6bGoldens.ts does not exist').toBe(true);
    expect(DET_FILES.has('metrics/sp6bGoldens.ts')).toBe(true);
    const line = text.split('\n').find((l) => l.includes('(`DET_FILES` in `test/arch/rules/banned.ts`:'));
    expect(line).toContain('`metrics/sp6bGoldens.ts`');
    expect(line).toContain('and the SP6a goldens, `metrics/sp6aGoldens.ts`, and the SP6b goldens, `metrics/sp6bGoldens.ts`,');
    // The list's end and its "amended by" moved to 'master spec amendments (SP7a §16)' (SP7a §16 item 19 appends
    // sp7aGoldens.ts).
  });

  test('§2.2\'s terrain palette gains SP6b\'s seven types (SP6b spec §15 item 7)', () => {
    const para = text.split('\n').find((l) => l.startsWith('**Terrain palette**'));
    expect(para, 'no Terrain palette paragraph in §2.2').toBeDefined();
    const from = para!.indexOf('SP6b appends');
    expect(from, 'no SP6b sentence in the Terrain palette paragraph').toBeGreaterThan(0);
    const sp6b = para!.slice(from);
    const seven = ['moss_block', 'dripstone_block', 'abyss_stone', 'abyss_stone_veined', 'cracked_abyss_stone', 'abyss_shale', 'abyss_ash'];
    expect(seven.map((_, i) => REGISTRY.stateKey(58 + i)), 'the registry\'s states 58 … 64').toEqual(seven);
    expect(sp6b).toContain('ids 58-64, property-less full cubes, carvable');
    // The seven named in id order.
    expect(sp6b).toContain(`in this order: ${seven.map((n) => `\`${n}\``).join(', ')};`);
    expect(sp6b).toContain('`SOUND` grass (`moss_block`), stone (`dripstone_block`) and abyss (the five abyss types)');
    expect(sp6b).toContain('`EMIT` 0');
    expect(sp6b).toContain('the `sp6b.registry` golden hashes states 58 … 64 (amended by SP6b).');
  });

  test('§3.11\'s Conditions: caveBiome delivered, secondaryDepthRange to SP8b, SP8b3 since its split (SP6b spec §15 item 12)', () => {
    const conditions = text.split('\n').find((l) => l.startsWith('**Conditions:**'));
    expect(conditions, 'no **Conditions:** line in §3.11').toBeDefined();
    expect(conditions).toContain('`caveBiome{floor | ceiling | here, biomes}` (SP6b)');
    expect(conditions).toContain('deferred to SP8b3 (amended by SP6b)');
    // Moved from the SP6a describe, which pinned the line before SP6b.
    expect(conditions).not.toContain('`caveBiome` stays SP6b\'s');
  });

  test('§3.11: rule 4 at root.rules[2], as built (SP6b spec §15 item 12)', () => {
    const lines = text.split('\n');
    // The order sentence (moved from the SP6a describe, which pinned "SP6b inserts rule 4 before rule 2").
    const order = lines.find((l) => l.startsWith('**Default rules**'));
    expect(order, 'no **Default rules** line in §3.11').toBeDefined();
    expect(order).toContain('SP6b inserted rule 4 at `root.rules[2]`; the deepslate gradient is `root.rules[3]`');
    expect(order).not.toContain('SP6b inserts rule 4 before rule 2');
    const tree = DEFAULT_SURFACE_RULES as unknown as { rules: Array<{ kind: string; if?: { kind: string } }> };
    expect(tree.rules[2]!.kind).toBe('sequence');
    expect(tree.rules[3]!.if?.kind).toBe('verticalGradient');
    // Rule 4's text as built: its blocks and the strata. The under-water branches it handed to SP7 ("SP7, with
    // aquifers") moved to 'master spec amendments (SP7a §16)' (SP7a §16 item 8 words them as built, Task 29).
    const rule4 = lines.find((l) => l.startsWith('4. Lower runs use cave-biome floor and ceiling rules'));
    expect(rule4, 'no rule 4 line in §3.11').toBeDefined();
    for (const w of ['moss_block', 'clay', 'dripstone_block', '`strata`', 'abyss_ash', 'abyss_stone', 'abyss_shale', 'cracked_abyss_stone', 'abyss_stone_veined']) expect(rule4, w).toContain(w);
    expect(rule4).toContain('**Grass never appears below the open-sky run.**');
    // The As built paragraph (up to SP7a's own, SP7a §16 item 8).
    const from = lines.findIndex((l) => l.startsWith('**As built by SP6b** (amended by SP6b'));
    const to = lines.findIndex((l, i) => i > from && (l.startsWith('**As built by SP7a**') || l.startsWith('### 3.12 ')));
    expect(from, 'no **As built by SP6b** paragraph').toBeGreaterThan(lines.findIndex((l) => l.startsWith('### 3.11 ')));
    const asBuilt = lines.slice(from, to).join('\n');
    // SP6b's record: the code checks moved to 'master spec amendments (SP7a §16)' (the terrain stage 6 and
    // GENERATOR_VERSION 10, SP7a §15.3; rulings P25); SP7a §16 item 8 adds its own "As built" paragraph (Task 29).
    expect(asBuilt).toContain('The `terrain` stage is version 5; `GENERATOR_VERSION` 9.');
    expect(asBuilt).toContain('`surface.noises.cavePatch` (λ 12) and `surface.noises.strataOffset` (λ 128), 2 octaves each');
    expect([DEFAULTS.surface.noises.cavePatch.wavelength, DEFAULTS.surface.noises.strataOffset.wavelength]).toEqual([12, 128]);
    expect([DEFAULTS.surface.noises.cavePatch.octaves, DEFAULTS.surface.noises.strataOffset.octaves]).toEqual([2, 2]);
  });

  test('§3.11\'s rule kinds gain strata (SP6b spec §15 item 12)', () => {
    const conditions = text.split('\n').find((l) => l.startsWith('**Conditions:**'));
    expect(conditions, 'no **Conditions:** line in §3.11').toBeDefined();
    expect(conditions).toContain('`strata` joins the rule kinds (SP6b)');
    expect(conditions).toContain('`strata{layers, minLen, maxLen, noise, amp}`');
    expect(conditions).toContain('(SP6b spec §3.3, D19)');
    // The rule kinds the line names are RULE_KINDS.
    for (const k of RULE_KINDS) expect(conditions).toContain(`\`${k}\``);
  });

  test('§2.3\'s cave byte and aux B lines name the cave biome (SP6b spec §15 item 8)', () => {
    const lines = text.split('\n');
    const from = lines.findIndex((l) => l.startsWith('### 2.3 '));
    const to = lines.findIndex((l, i) => i > from && l.startsWith('### 2.4 '));
    expect(from, 'no §2.3').toBeGreaterThanOrEqual(0);
    const block = lines.slice(from, to).join('\n');
    const cave = block.split('\n').find((l) => l.startsWith('| cave |'));
    expect(cave, 'no `| cave |` row in §2.3').toBeDefined();
    // Moved from the SP6a describe (its "bits 4-7 reserved"), with the new wording.
    expect(cave).toContain('`cave` (u8 per voxel: the cave kind in bits 0-3; bits 4-7: the cave biome (`CAVE_BIOME`), written by T at tagged voxels (SP6b); written by T, shared from the proto set, never persisted; SP6a; amended by SP6b)');
    expect(cave).not.toContain('bits 4-7 reserved');
    const auxB = lines.find((l) => l.startsWith('**Aux slot B:**'));
    expect(auxB, 'no **Aux slot B:** line').toBeDefined();
    expect(auxB).toContain('`caveBiomeQ`: 0 for a quart with no tagged voxel, else 1 + the biome most of its tagged voxels carry; written by T (SP6b)');
    expect(auxB).toContain('A tie goes to the lower id, and tagged voxels holding water count like dry ones (amended by SP6b).');
    // Moved from the SP6a describe ("leaves `caveBiomeQ` 0 until SP6b").
    expect(auxB).not.toContain('leaves `caveBiomeQ` 0 until SP6b');
  });

  test('§3.2\'s depth axis as built (SP6b spec §15 item 9)', () => {
    const depth = text.split('\n').find((l) => l.startsWith('- The depth axis for cave biomes is'));
    expect(depth, 'no depth-axis line in §3.2').toBeDefined();
    expect(depth).toContain('`depth = (surfaceEst − y)/128` (SP6b: `surfaceEst` the 2D mean height read per position, perturbed by `caves.biomes.depthWarp`; the scale is `caves.biomes.depthScale`)');
    expect(DEFAULTS.caves.biomes.depthScale).toBe(128);
  });

  /** A box value as the master writes it: a Unicode minus, one decimal for an integer (1.0). */
  const box = (v: number): string => `${v < 0 ? '−' : ''}${Number.isInteger(v) ? Math.abs(v).toFixed(1) : String(Math.abs(v))}`;

  test('§3.9\'s abyss box (SP6b spec §15 item 10)', () => {
    const a = DEFAULTS.caves.biomes.abyss;
    const abyss = text.split('\n').find((l) => l.startsWith('**Abyss.**'));
    expect(abyss, 'no **Abyss.** paragraph in §3.9').toBeDefined();
    expect(abyss).not.toContain('the Abyss stays dry and dark');
    // The box as built, with the defaults of DEFAULTS.caves.biomes.abyss. Its water and lava sentence ("lava may appear
    // there (SP7)") and the 0.1 depth margin moved to 'master spec amendments (SP7a §16)' (SP7a §16 item 7 rewords them).
    expect(abyss).toContain(`E′ ≤ \`caves.biomes.abyss.eMax\` ${box(a.eMax)}, C′ > \`caves.biomes.abyss.cMin\` ${box(a.cMin)} and depth ≥ \`caves.biomes.abyss.depthMin\` ${box(a.depthMin)}`);
  });

  test('§3.10\'s registry and per-block evaluation (SP6b spec §15 item 11)', () => {
    const b = DEFAULTS.caves.biomes;
    const lines = text.split('\n');
    expect(lines).toContain('- Cave biomes per block: per-position climate and depth perturbed by two 2D border noises, chosen at a position and height jittered by ±`edgeJitter` blocks per voxel (SP6b, D16); `caveBiomeQ` summarises them per quart (amended by SP6b).');
    expect(text).not.toContain('Cave biomes per 3D quart, only for quarts that contain air');
    expect(lines.some((l) => l.startsWith('**Cave registry (3; as built by SP6b, the boxes are the `caves.biomes.*` defaults'))).toBe(true);
    // The box values equal DEFAULTS.caves.biomes.
    expect(lines).toContain(`- lush: H′ ≥ ${box(b.lush.hMin)} and depth ${box(b.lush.depthMin)}-${box(b.lush.depthMax)};`);
    expect(lines).toContain(`- dripstone: C′ ≥ ${box(b.dripstone.cMin)} and depth ${box(b.dripstone.depthMin)}-${box(b.dripstone.depthMax)};`);
    expect(lines).toContain(`- abyss (D14): E′ ≤ ${box(b.abyss.eMax)}, C′ > ${box(b.abyss.cMin)} and depth ≥ ${box(b.abyss.depthMin)}, so never under oceans.`);
    expect(lines).toContain('Where boxes overlap, the largest margin wins (lush H′ − `hMin`, dripstone C′ − `cMin`, abyss min(`eMax` − E′, C′ − `cMin`)), a tie to the lower id; anything else is plain cave (SP6b).');
  });

  test('§5.4: the cave biomes arrived as leaves (SP6b spec §15 item 18)', () => {
    const boxes = text.split('\n').find((l) => l.startsWith('- Editable boxes'));
    expect(boxes, 'no `- Editable boxes` line in §5.4').toBeDefined();
    // Moved from the SP6a describe ("the 3 cave biomes arrive in SP6b."), as SP6b words it.
    expect(boxes).toContain('the 3 cave biomes arrived in SP6b as `caves.biomes.*` leaves on the parameter panel, not as biome-table rows (SP6b, D15)');
    expect(boxes).not.toContain('the 3 cave biomes arrive in SP6b.');
  });

  test('§5.5: biome3d delivered as the Cave biome field (SP6b spec §15 item 18)', () => {
    const at55 = text.indexOf('### 5.5 Density inspector');
    const s55 = text.slice(at55, text.indexOf('### 5.6 ', at55));
    const lines = s55.split('\n');
    const fields = lines.find((l) => l.startsWith('  - The SP3d slice fields are '));
    expect(fields, 'no `- The SP3d slice fields are …` line in §5.5').toBeDefined();
    expect(fields).toContain('biome3d is delivered as the "Cave biome" field (SP6b) on both planes');
    expect(fields).toContain('with a legend of the biomes present, redrawn on release as cave type is (amended by SP6b)');
    const view = lines.find((l) => l.startsWith('- **Slice view (L):**'));
    expect(view, 'no `- **Slice view (L):**` line in §5.5').toBeDefined();
    expect(view).toContain('biome3d (the "Cave biome" field, SP6b)');
    // The probe's cave biome is handed to SP10 (its full probe, master :1982).
    const probe = lines.find((l) => l.startsWith('- **Probe:**'));
    expect(probe, 'no `- **Probe:**` line in §5.5').toBeDefined();
    expect(probe).toContain('biome 2D and 3D (the probe\'s cave biome → SP10, amended by SP6b)');
  });

  test('§5.6: the cave-biome layer at a chosen y (SP6b spec §15 item 18)', () => {
    const at56 = text.indexOf('### 5.6 Map view');
    const s56 = text.slice(at56, text.indexOf('### 5.7 ', at56));
    const layer = s56.split('\n').find((l) => l.startsWith('  - the cave slice at y'));
    expect(layer, 'no `- the cave slice at y …` layer in §5.6').toBeDefined();
    expect(layer).toMatch(/; the cave-biome layer at a chosen y \(SP6b\);$/);
    expect(text).not.toContain('the cave-biome slice');
  });

  test('§5.9 gains C (SP6b spec §15 item 18)', () => {
    const at59 = text.indexOf('### 5.9 Controls');
    const s59 = text.slice(at59, text.indexOf('## 6. ', at59));
    expect(s59).toContain('C (X-ray colours: cave type or cave biome; SP6b)');
    // After SP6a's view keys, as the key map appends it after night vision.
    expect(s59).toContain('L (night vision; SP6a); C (X-ray colours: cave type or cave biome; SP6b);');
  });

  test('§3.6 and §3.8: the floor as built, DEFAULTS.caves cross-checked (SP6b spec §15 item 15)', () => {
    const c = DEFAULTS.caves;
    const f = c.floor;
    const m = (v: number): string => String(v).replace(/^-/, '−');
    const lines = text.split('\n');
    const from = lines.findIndex((l) => l.startsWith('**Default expression (the `density.defs` leaf\'s default since SP3d'));
    const to = lines.findIndex((l, i) => i > from && l.startsWith('**As built by SP3b**'));
    expect(from, 'no default expression in §3.6').toBeGreaterThanOrEqual(0);
    const block = lines.slice(from, to).join('\n');
    expect(lines[from]).toContain('the rock floor as built by SP6b, its spec §5.2, amended by SP6b');
    // The formulas (moved from the SP6a describe's §3.6 test, MST:2101-2103 and :2111, rewritten with g_b, S_b and defs.steep).
    for (const w of [
      `floorY(x, z) = caves.floor.y + caves.floor.amp·|Nf|                                   Nf = clamp(noise2('floor'), −3, 3), 2D λ ${c.noises.floor.wavelength}, ${c.noises.floor.octaves} oct (the rock floor, SP6b)`,
      'cap_f     = G_f·min(1, g_f + g_w + g_i + g_b) + 128·min(1, h_f + h_i)                  G_f 0.4 (entrances), 5.8 (cheese), 0.5 (spaghetti 3D), 0.3 (spaghetti 2D), 0.4 (noodle)',
      'steep     = S_w + S_b      S_w = 128·h_w, S_b = 128·clamp((floorY + 8 − y)/8, 0, 1)    (defs.steep: the wet roof\'s and the rock floor\'s steep parts, VOXEL)',
      'final     = max( min( min( tap(\'precave\', T + detailG), caves + steep ), N + steep ), islands ) + beard',
    ]) expect(block, `§3.6 lacks: ${w}`).toContain(w);
    const s = c.limits.bandSpan, dw = c.limits.waterDepth;
    expect(block).toContain(`wet′ = clamp(4·col.wetMask, 0, 1), g_w = wet′·clamp((${dw} + 8 + s − T)/s, 0, 1) in each cap and h_w = wet′·clamp((${dw} + 8 − T)/8, 0, 1) in S_w, S_w part of \`defs.steep\` with S_b`);
    // The floor's bullet, with DEFAULTS.caves.floor's values.
    const floor = block.split('\n').find((l) => l.startsWith('- **The rock floor (D6 of the SP6b spec, its §5.2; amended by SP6b).**'));
    expect(floor, 'no rock floor bullet in §3.6').toBeDefined();
    for (const w of [
      `floorY(x, z) = \`caves.floor.y\` ${m(f.y)} + \`caves.floor.amp\` ${f.amp}·|Nf|`,
      `so floorY runs from ${m(f.y)} (the gullies, where Nf crosses 0) to ${m(f.y + 3 * f.amp)} (the mounds' tops)`,
      `g_b = clamp((floorY + 8 + s_b − y)/s_b, 0, 1) with s_b = \`caves.floor.span\` ${f.span}, written once as \`defs.floorGentle\``,
      'S_b = 128·clamp((floorY + 8 − y)/8, 0, 1) is added at voxel level to the caves slot and the noodle through `defs.steep` = S_w + S_b',
      `none below \`caves.floor.y\` + 5 (${m(f.y + 5)})`,
    ]) expect(floor, `§3.6's rock floor bullet lacks: ${w}`).toContain(w);
    // §3.8: σ_b in the carvers' σ, with the defaults.
    const s38 = text.slice(text.indexOf('### 3.8 Carvers'), text.indexOf('### 3.9 '));
    expect(s38).toContain('σ = max(σ_w, σ_i, σ_u, σ_b), each linear in [0, 1] (SP6a; σ_b SP6b).');
    expect(s38).toContain(`σ_b = clamp((floorY + 8 + s_b − y)/s_b, 0, 1) with §3.6's floorY (the same noise, \`caves.noises.floor\`, read once per position) and s_b = \`caves.floor.span\` ${f.span}, so carvers shrink to nothing at y ≤ floorY + 8 (none below \`caves.floor.y\` + 9, ${m(f.y + 9)}) and are full size from floorY + ${8 + f.span}`);
    expect(SCHEMA.leaves.find((l) => l.path === 'caves.noises.floor')?.leaf.dims, 'Nf is 2D, as the line says').toBe(2);
  });

  test('§6.4\'s U2 row as built (SP6b spec §15 item 20)', () => {
    // Moved from the SP6a describe (the schema's count); SP6b's leaves join it. Task 29 words the row as built after the
    // full-tier audit (SP6b §12.7): each new leaf is tried on the class columns, the cave columns first, and only those
    // dead there go to a bounded witness (at seed 42 lush's hMin and the abyss's cMin; the floor leaves and rule 4's
    // noises decide on the cave columns).
    const u2 = text.split('\n').find((l) => l.startsWith('| U2 |'));
    expect(u2, 'no U2 row in §6.4').toBeDefined();
    // 187 with the 15 caves.biomes.* leaves (Task 17), 191 with the rock floor's four (Task 19), 193 with rule 4's two
    // noises (Task 22): SP6b's count, kept as its record; the schema's count moved to 'master spec amendments (SP7a §16)'
    // (SP7a §16 item 16 appends the aquifer leaves).
    const n = 193;
    expect(u2).toContain(`; SP6b: the caves.biomes.* leaves are decided on the class columns, the cave columns first, else on a bounded biome witness (stream columns whose tagged air holds a cave biome the leaf reads, where a step changes the T column), the floor leaves (\`caves.noises.floor\`, \`caves.floor.*\`) on the default base's cave class columns, at the bottom, \`surface.noises.cavePatch\` and \`strataOffset\` on the cave class columns, else on a bounded biome witness (stream columns whose tagged air holds a cave biome rule 4 reads the noise in, where a step changes the T column); U2 covers ${n} leaves (amended by SP6b);`);
  });

  test('§6.4\'s DT2 row gains caveBiomeProbe (SP6b spec §15 item 20)', () => {
    const dt2 = text.split('\n').find((l) => l.startsWith('| DT2 |'));
    expect(dt2, 'no DT2 row in §6.4').toBeDefined();
    expect(dt2).toContain('SP6b: `caveBiomeProbe` counts tagged voxels whose stored cave biome (bits 4-7 of the `cave` byte) ≠ `caveBiomeAt`, and quarts holding a tagged voxel whose `caveBiomeQ` ≠ 1 + the biome most of their tagged voxels get from `caveBiomeAt`; the surface parts (`surfaceProbeBulk`, `surfaceReference`, `editedSurfaceReference`) are re-asserted with `caveBiome` and `strata` (amended by SP6b).');
    expect(THRESHOLDS.DT2?.caveBiomeProbe).toEqual({ max: 0, activeFrom: 'SP6b' });
    // The row's end moved to 'master spec amendments (SP7a §16)' (SP7a §16 item 16 appends DT2's SP7a parts).
  });

  test('§6.4\'s C6 row reads each y residue over its lattice-neutral local mean, the 1.1 as ≤ 1.09 on it (SP6b spec §15 item 20, ruling U1)', () => {
    const c6 = text.split('\n').find((l) => l.startsWith('| C6 |'));
    expect(c6, 'no C6 row in §6.4').toBeDefined();
    expect(c6).toContain('each y residue is read over its lattice-neutral local mean instead of the band\'s (the rows\' carve rate averaged over y − 4 … y + 4 with weights ½, 1, 1, 1, 1, 1, 1, 1, ½ ÷ 8, one period of 8');
    expect(c6).toContain('a measurement correction of SP6a\'s intent "so depth variation is not read as lattice bias"');
    expect(c6).toContain('SP6a\'s reading is recorded beside it (`latticeBiasAsDefined`) with a floor-face check (`floorFaceLattice`, recorded, not gated); on this reading the 1.1 is ≤ 1.09');
    expect(c6).toContain('(SP6b: ruling U1, the user\'s; amended by SP6b) |');
    // Recorded, not gated: THRESHOLDS holds latticeBias alone (the row cross-check above keeps its bound).
    expect(Object.keys(THRESHOLDS.C6 ?? {})).toEqual(['latticeBias']);
  });

  test('§3.12 names the abyss surface-palette blocks (SP6b spec §15 item 13)', () => {
    const abyss = text.split('\n').find((l) => l.startsWith('- abyss:'));
    expect(abyss, 'no `- abyss:` line in §3.12').toBeDefined();
    // Moved from the SP6a describe ("are decided in the SP6b spec;"), as SP6b words it.
    expect(abyss).toContain('The abyss surface-palette blocks are abyss_stone, abyss_stone_veined, cracked_abyss_stone, abyss_shale and abyss_ash (SP6b);');
    expect(abyss).not.toContain('are decided in the SP6b spec;');
    expect(abyss).toContain('the decoration blocks (crystals, dead roots, fossils, the exclusive mineral) in the SP8b3 spec');
  });

  /** §6.4's row of `id`, split into its three cells. */
  const row64 = (id: string): string[] => {
    const row = text.split('\n').find((l) => l.startsWith(`| ${id} |`));
    expect(row, `no ${id} row in §6.4`).toBeDefined();
    const cells = row!.split(' | ');
    expect(cells.length, `${id}'s row has three cells`).toBe(3);
    return cells;
  };
  /** The parts named in a row's definition cell in this order, each with its THRESHOLDS bound, activeFrom SP6b. */
  const sp6bParts = (id: 'B3' | 'C7' | 'R3', def: string, parts: Array<[part: string, bound: { min?: number; max?: number; tiers?: readonly string[] }]>): void => {
    let from = 0;
    for (const [part, bound] of parts) {
      const i = def.indexOf(`\`${part}\``, from);
      expect(i, `§6.4's ${id} row does not name \`${part}\` after the previous part`).toBeGreaterThan(-1);
      from = i;
      expect(THRESHOLDS[id]?.[part], `THRESHOLDS.${id}.${part}`).toEqual({ ...bound, activeFrom: 'SP6b' });
    }
    expect(Object.keys(THRESHOLDS[id] ?? {}).filter((p) => THRESHOLDS[id]?.[p]?.activeFrom === 'SP6b'), `${id}'s SP6b parts`).toEqual(parts.map(([p]) => p));
  };

  test('§6.4\'s B3 row names its parts as built with their bounds, which THRESHOLDS holds activeFrom SP6b (SP6b spec §15 item 20)', () => {
    const [, def, cell] = row64('B3');
    expect(cell).toBe('lush, dripstone, abyss each ≥ 0.5% of cave air / ≥ 50,000 voxels / 0.9-1.1 / ≤ 10% / ≤ 5% / ≤ 10% / ≥ 0.9 |');
    sp6bParts('B3', def!, [
      ['lushMin', { min: 0.005 }], ['dripstoneMin', { min: 0.005 }], ['abyssMin', { min: 0.005 }], ['windowAir', { min: 50000 }],
      ['borderLattice', { min: 0.9, max: 1.1 }], ['straightBorder', { max: 0.1 }], ['flatBorder', { max: 0.05 }], ['abyssRockStraight', { max: 0.1 }],
      ['zonePeriodicDip', { min: 0.9 }],
    ]);
    // The zone part (ruling U4, the user's): the periodicity form gated, the autocorrelation form and the rest recorded.
    expect(def).toContain('`zonePeriodicDip`, the picker alone on a 64-block lattice over 64 × 64 km at depths 0.3, 0.6 and 1.1, per biome indicator and axis the smallest over lags L ≥ 1,024 of the indicator\'s lag ratio at L over its largest at the lags below L (the biomes job; recorded beside it: `zoneAperiodicity`, `zoneClarkEvansMin` and `zoneClarkEvansMax`, `zoneSizeSpread`; the user\'s choice)');
    expect(THRESHOLDS.B3?.zoneAperiodicity).toBeUndefined();
    expect(def).toContain('over the 4 × 4 windows of 8 × 8 km of the default profile\'s T1 scatter');
    expect(def).toContain('per job, the part the worst job\'s (the default, presets and biomes jobs, decided from the tuning\'s dry run; the biomes job\'s lush, dripstone and abyss \\| plain pairs need 2,000 border faces each)');
    expect(def).toContain('(the biomes job; the default job records it, its regions holding no abyss rock on a wall) / `zonePeriodicDip`');
    expect(def).toContain('`zoneSizeSpread`; the user\'s choice) (SP6b, its spec §12.1-§12.2; amended by SP6b)');
  });

  test('§6.4\'s C1, C6 and C7 rows as built: cave_heavy recorded, the 1.1 pending to SP12, the bottom parts (SP6b spec §15 item 20)', () => {
    // Moved from the SP6a describe (ruling P27): C1's, C6's and C7's threshold cells, which SP6b rewords.
    const [, c1, c1Cell] = row64('C1');
    expect(c1Cell).toBe('5-15%; cave_heavy 10-22% (recorded from SP6b, gated in SP12) |');
    expect(c1).toContain('SP6b\'s `caveHeavyMin` / `caveHeavyMax`, cave_heavy\'s share over its regions in the caves-biomes job (two at seed 42 on quick, eight on full), recorded from SP6b, gated in SP12 (amended by SP6b)');
    expect(THRESHOLDS.C1?.caveHeavyMin).toEqual({ min: 0.10, activeFrom: 'SP12' });
    expect(THRESHOLDS.C1?.caveHeavyMax).toEqual({ max: 0.22, activeFrom: 'SP12' });
    expect(row64('C6')[2]).toBe('≤ 1.1 (1.25 at SP6a (R21), 1.1 pending (SP12, with the structural levers)) |');
    const [, c7, c7Cell] = row64('C7');
    // `waterWall`'s cell 0 and SP7f's parts' cells appended, rewritten in place by SP7f (its spec §16 item 3).
    expect(c7Cell).toBe('0 / 0 / 0 / 0 / 0.9-1.1 / ≤ 8.1 / ≤ 3.7% / ≤ 2 / 0 (≤ 3.3 per km² before SP7f) / ≤ 1% / 0 / ≥ 6 / ≤ 2.05 (quick, full) / 0 above its pin / ≤ 1 each over its pin (quick, full) |');
    sp6bParts('C7', c7!, [
      ['bottomPlane', { max: 0.01 }], ['bedrockExposed', { max: 0 }], ['bottomFloorSpread', { min: 6 }],
      ['bottomFlatRatio', { max: 2.05, tiers: ['quick', 'full'] }],
    ]);
    // A regression guard (ruling U5, the user's): the measured full worst × 1.15, on quick and full, re-judged in SP12.
    expect(c7).toContain('`bottomFlatRatio`, the share of flat floor faces (in ≥ 6 × 6 patches) among the wall faces at y ≤ −40 over the same share at y −39 … 0, a regression guard at the measured full-tier worst × 1.15 (1.78 × 1.15), gated on quick and full (fast\'s two 16 × 16 regions read it high by their size), re-judged in SP12 (the user\'s; amended by SP6b)');
    // SP6a's tuning parts keep their place before SP6b's (the SP6a describe pins them).
    expect(c7!.indexOf('`waterWall`')).toBeLessThan(c7!.indexOf('`bottomPlane`'));
  });

  test('§3.15\'s cave_heavy row as built: its overlay over the defaults, the tuned cheese offset 0.30, ready from SP6b, finalised in SP12 (SP6b spec §15 item 14)', () => {
    const row = presetRow('cave_heavy');
    expect(row).toBe('| cave_heavy | cheese offset 0.5 → 0.30 (the SP6b tuning\'s, the user\'s: no value of 0.43, 0.38, 0.33 and 0.30 reached the SP6b spec §6.2\'s 12 % C1 on the quick tier, 10.3 % at 0.30), entrance offset 0.37 → 0.30, noodle band widened to y ≤ 96 (48 → 96), worm, underground-worm and ravine chance ×1.5 (0.15 → 0.225, 0.07 → 0.105, 0.015 → 0.0225); ready from SP6b; finalised in SP12 (amended by SP6b) |');
    // Cross-checked against the defaults and the overlay.
    const p = resolveProfile('cave_heavy');
    const d = DEFAULTS.caves;
    expect([d.cheese.offset, p.caves.cheese.offset]).toEqual([0.5, 0.3]);
    expect([d.entrances.offset, p.caves.entrances.offset]).toEqual([0.37, 0.3]);
    expect([d.noodles.maxY, p.caves.noodles.maxY]).toEqual([48, 96]);
    expect([d.worms.chance, d.undergroundWorms.chance, d.ravines.chance]).toEqual([0.15, 0.07, 0.015]);
    expect([p.caves.worms.chance, p.caves.undergroundWorms.chance, p.caves.ravines.chance]).toEqual([0.225, 0.105, 0.0225]);
    expect(row).not.toContain('0.27 → 0.20');
  });

  test('§6.4\'s S2 row: the SP6b blocks leave deepslateBelow0\'s counts (SP6b spec §15 item 20)', () => {
    const [, s2, cell] = row64('S2');
    expect(s2).toContain('the SP6b blocks leave `deepslateBelow0`\'s counts (moss_block, dripstone_block, the abyss rock and ash are neither stone nor deepslate, and the abyss\'s strata place no stone; amended by SP6b)');
    expect(cell).toBe('≥ 95% / ≤ 1% / 100% |');
  });

  test('§10\'s SP12 line: the flat-wall note, the refill by Point 3, C6\'s 1.1 with its levers (SP6b spec §15 item 5)', () => {
    // Item 5 rewords SP12's "Received from SP6a" line in place (its new "Received from SP6b" line is item 2's).
    const line = sp12Entry().split('\n').find((l) => l.startsWith('- Received from SP6a (its spec §14; amended by SP6a):')) ?? '';
    expect(line).toContain('`C7.flatWallShare` (its bedrock-floor faces removed by SP6b\'s rock floor, the SP6b spec §5)');
    expect(line).not.toContain('a quarter of its flat faces on the bedrock floor y −63');
    expect(line).toContain('the X-ray refill\'s 6 s target, handed on by SP6b (its Point 3, the user\'s: re-measured in SP6b\'s L14, not chased there) with its levers (a frame cap while regenerating with a scaled upload budget, a cached non-cave density) (the SP6a spec §10.6, §14; amended by SP6b);');
    expect(line).toContain('`C6.latticeBias`\'s 1.1 (1.25 at SP6a and SP6b), read as ≤ 1.09 on SP6b\'s measure (each y residue over its lattice-neutral local mean, the SP6b spec §12.3, ruling U1), with its structural levers (cell height 4, per-voxel noise for the thin families), SP12\'s (amended by SP6b);');
  });

  test('§4.4/§4.5: the xray word\'s biome bits written from the nibble (SP6b spec §15 item 16)', () => {
    const lines = text.split('\n');
    const from = lines.findIndex((l) => l.startsWith('### 4.4 '));
    const to = lines.findIndex((l, i) => i > from && l.startsWith('### 4.5 '));
    expect(from, 'no §4.4').toBeGreaterThanOrEqual(0);
    const xray = lines.slice(from, to).find((l) => l.startsWith('  - X-ray (SP6a, pass 3):'));
    expect(xray, 'no X-ray word in §4.4\'s vertex format').toBeDefined();
    // The word's end (the fluid bits and the spare bits) moved to 'master spec amendments (SP7a §16)' (SP7a §16 item 11).
    expect(xray).toContain('`face` 0-2, `kind` 3-6 (the cave kind, `CAVE_KIND`, or 15 the surface film), `biome` 7-10, ');
    expect(xray).toContain('The mesher writes `biome` from the `cave` byte\'s bits 4-7 (the cave biome, `CAVE_BIOME`; the film\'s 0) and merges on (kind | biome << 4, face), so a quad splits only where the biome changes inside one kind\'s walls (amended by SP6b).');
    // The bit positions the line names are PACK_LAYOUT.xray's.
    const x = PACK_LAYOUT.xray;
    expect([x.face.offset, x.face.bits, x.kind.offset, x.kind.bits, x.biome.offset, x.biome.bits]).toEqual([0, 3, 3, 4, 7, 4]);
  });

  test('§6.4\'s R1 row gains xrayBiome (SP6b spec §15 item 20)', () => {
    const [, def, cell] = row64('R1');
    expect(def).toContain('SP6b: `xrayBiome` counts the X-ray faces whose `biome` bits (the `xray` word\'s bits 7-10) ≠ the cave biome in bits 4-7 of the `cave` byte at their hollow voxel (the film\'s ≠ 0), over both meshings of R1\'s sites (amended by SP6b)');
    // The cell's end moved to 'master spec amendments (SP7a §16)' (SP7a §16 item 16 appends `xrayFluid`).
    expect(cell.startsWith('0 / 0; `xrayBiome` 0')).toBe(true);
    expect(THRESHOLDS.R1?.xrayBiome).toEqual({ max: 0, activeFrom: 'SP6b' });
  });

  test('§4.5: the X-ray pass coloured by kind or by cave biome by a uniform (SP6b spec §15 item 16)', () => {
    const at = text.indexOf('### 4.5 Render structure');
    const s45 = text.slice(at, text.indexOf('### 4.6 ', at));
    const order = s45.slice(s45.indexOf('**Pass order:**'), s45.indexOf('**Draw calls:**'));
    const xray = order.split('\n').find((l) => l.startsWith('8. The X-ray pass (SP6a):'));
    expect(xray, 'no X-ray item in §4.5\'s pass order').toBeDefined();
    expect(xray).toContain('Its walls are coloured by cave kind (`xrayPalette[kind]`) or by cave biome (`xrayBiomePalette[biome]`, the `xray` word\'s `biome` bits), switched by one uniform, `xrayColorMode`, with no remesh; the film keeps its own colour in both (amended by SP6b).');
  });

  test('§4.5: the terrain and water passes draw nothing while the X-ray is on (SP6b spec §15 item 16)', () => {
    const at = text.indexOf('### 4.5 Render structure');
    const s45 = text.slice(at, text.indexOf('### 4.6 ', at));
    const order = s45.slice(s45.indexOf('**Pass order:**'), s45.indexOf('**Draw calls:**'));
    const xray = order.split('\n').find((l) => l.startsWith('8. The X-ray pass (SP6a):')) ?? '';
    expect(xray).toContain('(in the transparent list after every translucent region and before the ghost; the sky dome and clouds are hidden)');
    expect(xray).toContain('While it is on the terrain and water passes draw nothing: RegionBatch\'s opaque, cutout and translucent batches list no instance (a zero multi-draw count in their `onBeforeRender`) and RegionMesh\'s terrain and water arenas take the draw range (0, 0) from its one draw-range writer, `applyDrawRange`, never `visible = false`; their rows keep uploading, and the vertex collapse stays as a second guard (amended by SP6b; SP6a collapsed them).');
    expect(xray).not.toContain('the terrain and water passes collapse');
  });
  test('§6.1\'s raycast reference as built (SP6b spec §15 item 19)', () => {
    const at = text.indexOf('### 6.1 Harness and suites');
    const s61 = text.slice(at, text.indexOf('### 6.2 ', at));
    const refs = s61.slice(s61.indexOf('**References**'), s61.indexOf('**Region cache**')).split('\n');
    // Moved from the SP6a describe: the line that said the reference stays with cave culling (SP6b).
    const raycast = refs.find((l) => l.startsWith('- the raycast visibility reference:'));
    expect(raycast, 'no raycast reference line under §6.1\'s References').toBeDefined();
    expect(raycast).toContain('the raycast visibility reference: DDA rays in cube-map directions from the eye, the sections they enter (SP6b, `harness/refs.ts`)');
    expect(refs.some((l) => l.includes('it stays with cave culling'))).toBe(false);
  });

  test('§6.4\'s R3 row: wronglyCulled, popIn and culledUnderground gated as built, which THRESHOLDS holds activeFrom SP6b (SP6b spec §15 item 20)', () => {
    const [, def, cell] = row64('R3');
    expect(cell).toBe('0 / ≥ 50%; `popIn` 0 |');
    sp6bParts('R3', def!, [['wronglyCulled', { max: 0 }], ['popIn', { max: 0 }], ['culledUnderground', { min: 0.5 }]]);
    expect(def).toContain('`wronglyCulled`, the sections the raycast reference (§6.1) sees from a pose that cave culling\'s settled walk does not draw, over the tier\'s poses (fast 8, quick 32, full 64)');
    expect(def).toContain('`popIn`, the sections the reference sees at a frame that the draw rule hides at that frame, over five pose paths replayed frame by frame with the walk sliced at 2,000 pops a frame (a walk through a doorway into a cavern, flight at two sections per walk, flight y 300 → 400 → 300, a teleport, a wall dug open into a sealed cave)');
    // Gated at D25's culling checkpoint (Task 40), which measured it on quick.
    expect(def).toContain('`culledUnderground`, 1 − drawn non-empty sections / non-empty sections in range pooled over the underground poses, gated from D25\'s culling checkpoint on every tier (SP6b, its spec §12.4-§12.5; amended by SP6b)');
    expect(def).not.toContain('recorded until D25');
  });

  test('§1\'s ci.yml line names the five unit shards and the 20 parallel test jobs, as the shard tables hold them (SP6b spec §15 item 6, Task 58; SP7d Task 27e, SP7d rulings R47)', () => {
    const entry = layoutEntry(/^\s+\.github\/workflows\/ci\.yml /);
    // Moved from the SP4b and SP4c describes, which pinned "the two unit shards"; SP6b's four. SP7c Task 35d's fifth
    // (`heavy-c`, 21 jobs) is folded back by Task 35e: GitHub's Free plan runs 20 jobs at once (the user's choice of
    // 2026-12-08, rulings R30). SP7d Task 27e (SP7d rulings R47): metrics-fast gives one of its four jobs to the unit
    // project, so a fifth unit shard within the same 20 jobs.
    expect(entry).toContain('the five unit shards (`.github/scripts/unitShards.mjs`), the metrics-fast shards (`.github/scripts/fastShards.mjs`) and the metrics-quick shards (cached)');
    expect(entry).toContain('(amended 2026-10-20: parallel CI jobs; SP4b: the unit shards; SP4c: the metrics-fast shards; SP6b: four unit shards, 20 parallel test jobs; SP7d: five unit shards, three metrics-fast shards, still 20)');
    expect(Object.keys(UNIT_SHARDS)).toHaveLength(5);
    expect(Object.keys(FAST_SHARDS)).toHaveLength(3);
    // `check`, the unit shards, the metrics-fast shards and the metrics-quick shards (`changes` runs before, `ci-ok` after).
    expect(1 + Object.keys(UNIT_SHARDS).length + Object.keys(FAST_SHARDS).length + Object.keys(METRIC_SHARDS).length).toBe(20);
  });

  test('§1\'s test entry names R3\'s files (SP6b spec §15 item 6)', () => {
    const entry = layoutEntry(/^\s+test\/ unit\/ metrics\//);
    expect(entry).toContain('(SP6b: R3 in metrics/caves.metric.ts\'s caves-biomes group, harness/cull.ts; the raycast reference in harness/refs.ts)');
    for (const f of ['test/metrics/caves.metric.ts', 'test/harness/cull.ts', 'test/harness/refs.ts']) {
      expect(existsSync(`${ROOT_DIR}${f}`), `${f} does not exist`).toBe(true);
    }
    // SP6a's list still reads alone.
    expect(/\(SP6a: ([^)]*)\)/.exec(entry)![1]).toBe('metrics/caves.metric.ts, bench/inlined.ts');
  });

  test('§2.3\'s meta line: bits 17-31 stay 0 (SP6b spec §15 item 8)', () => {
    const lines = text.split('\n');
    const from = lines.findIndex((l) => l.startsWith('### 2.3 '));
    const to = lines.findIndex((l, i) => i > from && l.startsWith('### 2.4 '));
    expect(from, 'no §2.3').toBeGreaterThanOrEqual(0);
    const metas = lines.slice(from, to).filter((l) => l.startsWith('| meta |'));
    expect(metas, 'one `| meta |` row in §2.3').toHaveLength(1);
    expect(metas[0]).toContain('16 hasFluid (any fluid type ≠ 0), bits 17-31 stay 0: cave culling reads `connectivity15` from the staging (SP6b)');
    expect(metas[0]).toContain('(amended by SP3a and SP6b) |');
    // Moved from the SP6a describe ("SP6b decides whether the meta holds it").
    expect(metas[0]).not.toContain('SP6b decides whether the meta holds it');
  });

  test('§4.15 and §7\'s main-thread row: cave culling as built (SP6b spec §15 item 17)', () => {
    const at = text.indexOf('### 4.15 Culling');
    expect(at, 'no §4.15').toBeGreaterThanOrEqual(0);
    const s415 = text.slice(at, text.indexOf('### 4.16 ', at));
    // Frustum culling stays three's, per instance.
    expect(s415).toContain('- **Frustum:** per instance via BatchedMesh `perObjectFrustumCulled`, using the precomputed spheres.');
    const cave = s415.split('\n').find((l) => l.startsWith('- **Cave culling'));
    expect(cave, 'no cave culling item in §4.15').toBeDefined();
    expect(cave!.startsWith('- **Cave culling (SP6b, its spec §8; amended by SP6b):** a main-thread walk over the shown columns\' `connectivity15`')).toBe(true);
    for (const part of [
      // The monotone walk with entry faces from a 3 × 3 × 3 seed box, no frustum.
      'from a seed box of the 3 × 3 × 3 sections around the camera\'s section, each entered by every face',
      'monotone relative to the box',
      'keeping each section\'s entry faces (a section is popped again when an entry face it lacks arrives)',
      'so every section a straight ray from any eye in the box reaches is drawn; no frustum.',
      // Unrevealed columns open.
      'A column within RD that is not revealed is walked as fully open',
      // `drawAll`.
      'A section is drawn when `drawAll` is set or the last completed walk, or the one in progress, reached it;',
      '`drawAll` (everything drawn) holds while no completed walk covers the eye, after a wall is opened',
      // 0.5 ms slices.
      'It re-runs on a section change, on a connectivity change and after reveals (at most every 250 ms while they arrive), in 0.5 ms slices per frame.',
      // RegionBatch's filter and RegionMesh's arenas, re-applied when `shown` or `drawAll` changes.
      'RegionBatch filters its terrain and water batches\' multi-draw lists per section in their `onBeforeRender`;',
      'RegionMesh gives a region arena (passes 0-2) none of whose columns has a drawn section the draw range (0, 0), re-applied on each frame where the culler\'s `shown` or `drawAll` changed.',
      // Never while the X-ray is on; the reveal state untouched.
      'Never while the X-ray is on',
      'the reveal state (`setVisibleAt`, RegionMesh\'s indices) is untouched',
    ]) expect(cave, part).toContain(part);
    // The pre-SP6b design: a frustum-bounded BFS driving `setVisibleAt`, re-run on a turn, 1.5 ms.
    expect(s415).not.toContain('dot(face, fromCamera)');
    expect(s415).not.toContain('The result drives `setVisibleAt`.');
    expect(s415).not.toContain('a turn of more than 10°');
    expect(s415).not.toContain('1.5 ms');
    // §7's main-thread row as worded; its measured cost is the next test's (the master pins, SP6b spec §15 item 17).
    const s7 = text.slice(text.indexOf('**Main thread per frame (Medium):**'), text.indexOf('**GPU per frame'));
    const rows = s7.split('\n').filter((l) => l.startsWith('| cave '));
    expect(rows.length, 'one cave row in §7\'s main-thread table').toBe(1);
    expect(rows[0]!.startsWith('| cave culling: the walk (on change, 0.5 ms slices) and RegionBatch\'s draw filter (SP6b; `cullMainMeanMs`, its spec §8.5')).toBe(true);
    expect(rows[0]!.endsWith(' | ≤ 1.0 ms amortised |')).toBe(true);
  });

  test('§7\'s main-thread row: the walk\'s measured cost (SP6b spec §15 item 17)', () => {
    type Caves = { caves: { cullMainMeanMs: number; cullMainMaxMs: number } };
    const asset = (name: string): Caves => JSON.parse(readFileSync(`${ROOT_DIR}docs/superpowers/specs/assets/sp6b/${name}`, 'utf8')) as Caves;
    const chrome = asset('bench-iris-chrome.json').caves, firefox = asset('bench-iris-firefox.json').caves;
    const s7 = text.slice(text.indexOf('**Main thread per frame (Medium):**'), text.indexOf('**GPU per frame'));
    const row = s7.split('\n').find((l) => l.startsWith('| cave culling:'));
    expect(row, 'no cave culling row in §7\'s main-thread table').toBeDefined();
    // G1's bounds on L13 (the spec §8.5, §12.6), as THRESHOLDS holds them.
    const mean = THRESHOLDS.G1?.['cullMainMeanMs'], max = THRESHOLDS.G1?.['cullMainMaxMs'];
    expect(mean).toEqual({ max: 1.0, activeFrom: 'SP6b' });
    expect(max).toEqual({ max: 1.5, activeFrom: 'SP6b' });
    // The gated Chrome file's mean and max (RegionBatch's filter and the walk), then Firefox's (RegionMesh's arenas).
    expect(row).toContain(`measured on L13 at ${chrome.cullMainMeanMs.toFixed(3)} ms per frame on average and ${chrome.cullMainMaxMs.toFixed(2)} ms at most in Chrome on the Iris Xe, \`assets/sp6b/bench-iris-chrome.json\`, gated by G1 at ${mean!.max!.toFixed(1)} and ${max!.max!.toFixed(1)} ms;`);
    expect(row).toContain(`with RegionMesh's arenas in Firefox ${firefox.cullMainMeanMs.toFixed(3)} and ${firefox.cullMainMaxMs.toFixed(2)} ms, \`assets/sp6b/bench-iris-firefox.json\`)`);
    expect(chrome.cullMainMeanMs).toBeLessThanOrEqual(mean!.max!);
    expect(chrome.cullMainMaxMs).toBeLessThanOrEqual(max!.max!);
    expect(row!.endsWith(' | ≤ 1.0 ms amortised |')).toBe(true);
  });

  test('§7 as measured in SP6b: the rows with their values and gates, the refill, the cave quarts (SP6b spec §15 item 21)', () => {
    const lines = text.split('\n');
    const line = lines.find((l) => l.startsWith('- **Measured in SP6b** (amended by SP6b):'));
    expect(line, 'no `- **Measured in SP6b** (amended by SP6b): …` line in §7').toBeDefined();
    // It follows SP6a's measured line, inside §7.
    const at = text.indexOf(line!);
    expect(at).toBeGreaterThan(text.indexOf('- **Measured in SP6a** (amended by SP6a):'));
    expect(at).toBeLessThan(text.indexOf('## 8. Risks'));
    // The bench rows it names are measured by BENCH_ROWS, and each carries a measured value (a number of ms after its name).
    const rows: readonly string[] = BENCH_ROWS;
    for (const row of ['terrain.real', 'terrain.islands', 'caveBiome.column', 'cull.walk.rd12', 'cull.walk.rd16', 'slice.biome3d128']) {
      expect(line, `§7's "Measured in SP6b" line does not name ${row}`).toContain(`\`${row}\``);
      expect(rows, `BENCH_ROWS does not measure ${row}`).toContain(row);
      const after = line!.slice(line!.indexOf(`\`${row}\``));
      expect(after, `${row} has no measured value`).toMatch(/^`[^`]+`[^;]*?\d+(?:\.\d+)? ms/);
    }
    // The gates are the bench's constants.
    expect(line).toContain(`gated at p50 ≤ ${TERRAIN_P50_MAX_MS} ms, p99 ≤ ${TERRAIN_P99_MAX_MS} ms by \`TERRAIN_P50_MAX_MS\` and \`TERRAIN_P99_MAX_MS\``);
    expect(line).toContain(`gated at p50 ≤ ${ISLANDS_P50_MAX_MS} ms, p99 ≤ ${ISLANDS_P99_MAX_MS} ms by \`ISLANDS_P50_MAX_MS\` and \`ISLANDS_P99_MAX_MS\``);
    expect(line).toContain(`gated at p50 ≤ ${SLICE_BIOME3D_P50_MAX_MS} ms by \`SLICE_BIOME3D_P50_MAX_MS\``);
    // `terrain.real` against 1ac9e7b's 10.46 ms (§8 risk 3's condition, the next test).
    const real = /`terrain\.real` p50 (\d+(?:\.\d+)?) ms/.exec(line!);
    expect(real, 'the line states terrain.real\'s p50').not.toBeNull();
    expect(Number(real![1]) - 10.46).toBeLessThanOrEqual(0.5);
    expect(line).toContain('so §8 risk 3 gains no sentence');
    // The refill: L14's `xrayApplyRefillMs` read from the committed Chrome (gated) and Firefox files, recorded.
    type Xray = { xray: { xrayApplyRefillMs: number } };
    const refill = (name: string): string => Math.round((JSON.parse(readFileSync(`${ROOT_DIR}docs/superpowers/specs/assets/sp6b/${name}`, 'utf8')) as Xray).xray.xrayApplyRefillMs).toLocaleString('en-US');
    expect(line).toContain(`\`xrayApplyRefillMs\` (L14's cave Apply with the X-ray on at RD 12) ${refill('bench-iris-chrome.json')} ms in Chrome on the Iris Xe (\`assets/sp6b/bench-iris-chrome.json\`) and ${refill('bench-iris-firefox.json')} ms in Firefox (\`assets/sp6b/bench-iris-firefox.json\`), recorded, not gated: its 6 s target is SP12's`);
    // The T row's "about 300 cave quarts" restated as measured (recon-gen §1.7; the SP6b spec §12.5).
    const tRow = lines.find((l) => l.startsWith('| T: biomes + surface scan + write |'));
    expect(tRow, 'no T biomes row in §7').toBeDefined();
    expect(tRow).toContain('p50 60, p90 177, max 575 quarts holding cave air per column (estimated about 300 before; amended by SP6b)');
    expect(tRow).not.toContain('about 300 cave quarts');
  });

  test('§8 risk 3 unchanged: the move was not more than 0.5 ms, so its sentence was not needed (SP6b spec §15 item 3)', () => {
    const r3 = text.slice(text.indexOf('3. **T cost of the full cave family in JS, plus DAG closures.**'), text.indexOf('4. **Hashed-lattice noise cost.**'));
    const lines = r3.trimEnd().split('\n');
    expect(lines.length, 'risk 3 keeps its header and three items').toBe(4);
    expect(lines[0]).toBe('3. **T cost of the full cave family in JS, plus DAG closures.**');
    expect(lines[1]).toBe('   - Mitigation: interval early-outs, bench gates per SP, and the codegen kill criterion.');
    expect(lines[2]).toBe('   - Knobs in reserve: octave pruning via amplitude arrays, and 4×8×4 cells for noodles (thinnest-axis metric C5 guards against blurring).');
    expect(lines[3]!.startsWith('   - Outcome (SP6a; amended by SP6a):')).toBe(true);
    expect(r3).not.toContain('SP6b');
    // The Exit evidence records the item as not needed, with D25's figure after the levers against 1ac9e7b's 10.46 ms.
    const spec = readFileSync(`${ROOT_DIR}docs/superpowers/specs/2026-11-12-sp6b-cave-biomes-design.md`, 'utf8');
    const evidence = spec.slice(spec.indexOf('## Exit evidence'), spec.indexOf('## Threshold log'));
    const item = evidence.split('\n').find((l) => l.startsWith('- **§15 item 3 (§8 risk 3): not needed.**'));
    expect(item, 'the Exit evidence does not record §15 item 3 as not needed').toBeDefined();
    const d25 = /`terrain\.real` p50 after Task 25's levers \(25e included\) is (\d+(?:\.\d+)?) ms at turbo/.exec(item!);
    expect(d25, 'the item states D25\'s terrain.real p50 after the levers').not.toBeNull();
    expect(Number(d25![1]) - 10.46).toBeLessThanOrEqual(0.5);
  });

  test('§10\'s Received from SP6b lines (SP6b spec §15 item 2)', () => {
    const spec = readFileSync(`${ROOT_DIR}docs/superpowers/specs/2026-11-12-sp6b-cave-biomes-design.md`, 'utf8');
    const s16 = spec.slice(spec.indexOf('## 16. Notes handed to later SPs'), spec.indexOf('## 17. Cut line'));
    const SP6A = '- Received from SP6a (its spec §14; amended by SP6a):';
    const SP6B = '- Received from SP6b (its spec §16; amended by SP6b):';
    // Each phrase is §16's text, so it is checked in §16's bullet too.
    const handed: Array<[id: SubProjectId, entry: string, phrases: readonly string[]]> = [
      ['SP7a', spEntry('SP7a', 'SP7b'), ['lava may appear in the abyss and light it a little', '"y la propia lava que también emite luz"', 'widened by 0.1 depth disables aquifers there', 'clay under cave water in lush and gravel under cave water elsewhere', '`caves.floor.y` by a lava mask', 'and re-checks `C7.bedrockExposed`', 'the cave channel\'s nibble marks flooded caves\' biome too', 'SP7\'s spec reconciles the two']],
      ['SP8a', spEntry('SP8a', 'SP8b1'), ['painters for the seven flat-colour blocks', 'the abyss\'s dark albedos re-judged with textures under the light floor', 'the X-ray\'s biome palette stays flat']],
      ['SP8b3', spEntry('SP8b3', 'SP8c1'), ['the abyss\'s faintly glowing crystals or gems, exclusive to the abyss, and its light gothic touch', 'the abyss mineral (O2) placed by the nibble or `caveBiomeQ`', 'reads the scan\'s per-run `floorBiome` and `ceilBiome` and the nibble', '`secondaryDepthRange` if its rules need a noisy depth', 'emitters lift caves above the light floor']],
      ['SP8c1', spEntry('SP8c1', 'SP8c2'), ['the abyss silent', '"Oscuro y silencioso"', 'AU3\'s abyss label from the nibble at the eye', 'the `SOUND` group `abyss` now assigned to five blocks (footsteps)']],
      ['SP9', spEntry('SP9', 'SP10'), ['structures may read `caveBiomeQ` to choose cave pieces', 'a structure\'s boxes shrink the floor\'s terms as they shrink carvers']],
      ['SP10', spEntry('SP10', 'SP11'), ['the F3 line "cave biome at the eye" with the kind', 'the probe\'s cave biome and the picker\'s inputs', 'a "freeze culling" toggle and the culled count in F3', 'the map\'s cave tile layer (SP6a) gains the biome', '`replyDuringFlushP95Ms`\'s flake']],
      ['SP11', spEntry('SP11', 'SP12'), ['RegionMesh\'s buffer policy (Firefox geometry 181 MB', 'per-section culling on RegionMesh (index writes or multi-draw), if Firefox needs them', 'the X-ray\'s biome palette is a uniform of the GLSL material (the TSL seam)']],
      ['SP12', sp12Entry(), ['the X-ray refill\'s 6 s target', '(a frame cap while regenerating with a scaled upload budget; a cached non-cave density)', '`C6.latticeBias`\'s 1.1, read as ≤ 1.09 on SP6b\'s measure', 'the SP6a tree reads 1.10-1.11 on it', '`cave_heavy`\'s finalisation with C1\'s 10-22 % gate', 'the B3 border bounds and `C7.bottomFlatRatio` re-judged with the final tuning', 'the cave biomes in the extreme presets']],
    ];
    for (const [id, entry, phrases] of handed) {
      const lines = entry.split('\n');
      const at = lines.findIndex((l) => l.startsWith(SP6B));
      expect(at, `${id} has no "Received from SP6b" line`).toBeGreaterThan(-1);
      expect(lines.filter((l) => l.startsWith(SP6B)).length, `${id} has one "Received from SP6b" line`).toBe(1);
      // It follows the entry's "Received from SP6a" line, which keeps none of SP6b's hand-overs (MST:1979's pin).
      expect(lines[at - 1]!.startsWith(SP6A), `${id}'s "Received from SP6b" line follows its "Received from SP6a" line`).toBe(true);
      expect(lines[at - 1], `${id}'s "Received from SP6a" line`).not.toContain('Received from SP6b');
      // The SP6b spec §16 handed SP7's items to SP7, whose entry is SP7a's since the SP7a split (SP7a spec §16 item 1),
      // SP8b's to SP8b, whose cave items are SP8b3's since the SP8b split (SP8b1 spec §11), and SP8c's to SP8c, whose items
      // are SP8c1's since the SP8c split (SP8c1 spec §12).
      const bulletId = id === 'SP7a' ? 'SP7' : id === 'SP8b3' ? 'SP8b' : id === 'SP8c1' ? 'SP8c' : id;
      const bullet = s16.split('\n').find((l) => l.startsWith(`- **${bulletId}:** `));
      expect(bullet, `the SP6b spec §16 has no ${bulletId} bullet`).toBeDefined();
      for (const phrase of phrases) {
        expect(lines[at], `${id}'s "Received from SP6b" line`).toContain(phrase);
        expect(bullet, `the SP6b spec §16's ${id} bullet`).toContain(phrase);
      }
    }
    // The three abyss hand-overs, each in its receiver's line (the user's words, SP6b's entry).
    const of = (entry: string): string => entry.split('\n').find((l) => l.startsWith(SP6B)) ?? '';
    expect(of(spEntry('SP7a', 'SP7b'))).toContain('lava may appear in the abyss');
    expect(of(spEntry('SP8b3', 'SP8c1'))).toContain('crystals or gems');
    expect(of(spEntry('SP8c1', 'SP8c2'))).toContain('silent');
    // SP6b's own entry receives nothing from itself.
    expect(spEntry('SP6b', 'SP7a')).not.toContain(SP6B);
  });

  test('§10\'s SP12 line: the deriveSeed memo as delivered (SP6b spec §15 item 2, §19 R28)', () => {
    const line = sp12Entry().split('\n').find((l) => l.startsWith('- Received from SP6b (its spec §16; amended by SP6b):'));
    expect(line, 'SP12 has no "Received from SP6b" line').toBeDefined();
    expect(line).toContain('the `deriveSeed` memo (taken by SP6b: Task 25\'s lever 25f, the SP6b spec §9.2, so nothing moved);');
    expect(line).not.toContain('if SP6b did not take it');
    // The SP6b spec §16's SP12 bullet, which the line copies, words it the same (Task 57's whole-branch review).
    const spec = readFileSync(`${ROOT_DIR}docs/superpowers/specs/2026-11-12-sp6b-cave-biomes-design.md`, 'utf8');
    const s16 = spec.slice(spec.indexOf('## 16. Notes handed to later SPs'), spec.indexOf('## 17. Cut line'));
    const bullet = s16.split('\n').find((l) => l.startsWith('- **SP12:** '));
    expect(bullet, 'the SP6b spec §16 has no SP12 bullet').toBeDefined();
    expect(bullet).toContain('the `deriveSeed` memo (taken by SP6b: Task 25\'s lever 25f, §9.2, so nothing moved);');
    expect(bullet).not.toContain('if SP6b did not take it');
  });

  // The exit (Task 59 Step 0, made by Task 58 Step 0, ruling P61): none of §17's four items was cut, so item 1's lines
  // and item 4's receivers read as delivered.
  test('§10\'s SP6b entry at the exit: the contents line as built (SP6b spec §15 item 1)', () => {
    const spec = readFileSync(`${ROOT_DIR}docs/superpowers/specs/2026-11-12-sp6b-cave-biomes-design.md`, 'utf8');
    const item1 = spec.split('\n').find((l) => l.startsWith('1. **§10 SP6b entry**'));
    expect(item1, 'the SP6b spec §15 has no item 1').toBeDefined();
    const contents = /contents as built \("([^"]+)"\)/.exec(item1!)?.[1];
    expect(contents, '§15 item 1 quotes no contents').toBeDefined();
    const lines = spEntry('SP6b', 'SP7a').split('\n');
    expect(lines[1], 'the contents line is item 1\'s quoted text').toBe(`- ${contents!.charAt(0).toUpperCase()}${contents!.slice(1)}.`);
    expect(lines[1]).toBe('- A cave-biome picker per block from per-position climate, depth and border noises (lush, dripstone, **abyss**) with cave floor and ceiling rules (rule 4); the abyss\'s rock and palette; seven new blocks; the rock floor above the bedrock; the X-ray coloured by cave biome (C); the map cave-biome layer, the Cave biome slice field and the Caves tab\'s biome finder; the `cave_heavy` preset; cave culling (§4.15) with R3.');
    expect(lines[2]).toBe('- **Deliverable:** cave biomes recognised by their blocks.');
    expect(spEntry('SP6b', 'SP7a'), 'the pre-exit contents').not.toContain('3D quart cave-biome picker (lush');
  });

  test('§10\'s SP6b entry at the exit: each "Received from SP6a" item as delivered or handed on in place (SP6b spec §15 item 1)', () => {
    const line = spEntry('SP6b', 'SP7a').split('\n').find((l) => l.startsWith('- Received from SP6a (its spec §14; amended by SP6a):')) ?? '';
    expect(line, 'SP6b has no "Received from SP6a" line').not.toBe('');
    // [the item as SP6a handed it, its outcome right after it]; §15 item 1 names the picker's, the aux-B read's,
    // secondaryDepthRange's, C6's, the refill's, the deriveSeed memo's and the T gate's.
    const items: Array<[item: string, outcome: string]> = [
      ['the 3D quart cave-biome picker and its registry (§3.10; the depth axis, §3.2)', ' (delivered per block, the SP6b spec D16: per-position climate and depth perturbed by border noises, jittered per voxel; the registry\'s boxes as `caves.biomes.*` leaves);'],
      ['`caveBiomeQ` in aux B (§2.3)', ' (delivered: written by T beside the `cave` byte\'s nibble);'],
      ['the `caveBiome` condition and rule 4 before rule 2 (§3.11)', ' (delivered: rule 4 at `root.rules[2]`),'],
      ['with `secondaryDepthRange` if its rules need it', ' (not needed: → SP8b3, the SP6b spec D18);'],
      ['the `SOUND` group `abyss`, §2.2)', ' (delivered: the seven blocks, ids 58-64, the SP6b spec D36; the abyss\'s rock all through by the `strata` rule kind, D19);'],
      ['the X-ray coloured by cave biome (the `xray` pack variant\'s 4 reserved bits, read from aux B by the mesh job)', ' (delivered: the bits read from the `cave` byte\'s nibble, D17, in place of aux B; C switches the colours, D7);'],
      ['the map cave-biome layer and the slice view\'s biome3d field', ' (delivered: the layer at a chosen y, §5.6; the "Cave biome" field, §5.5);'],
      ['`cave_heavy`\'s overlay on the SP6a spec §4\'s leaves, `readyFrom` \'SP6b\'', ' (delivered: §3.15);'],
      [' B3', ' (delivered: per 8 × 8 km window, with its border parts and the abyss rock\'s boundary, §6.4);'],
      ['C1\'s cave_heavy 10-22 % recorded', ' (delivered: recorded, gated in SP12);'],
      ['skipping the X-ray pass while the X-ray is on', ' (delivered: §4.15; the meta bits 17-31 stay 0, the walk reading `connectivity15` from the staging; R3\'s `wronglyCulled` and `popIn` 0, `culledUnderground` ≥ 50 %);'],
      ['C1-C9, L2, S1, DT1 and DT2 re-asserted (DT2\'s surface parts with the cave rules)', ' (delivered, with C7\'s bottom parts and DT2\'s `caveBiomeProbe`);'],
      ['P1 re-measured with about 300 cave quarts (§7)', ' (delivered: §7\'s T row as measured);'],
      ['`GENERATOR_VERSION` bumped again', ' (delivered: 9);'],
      ['turn with `rotateState` (the SP5c spec §14)', ' (delivered: the seven property-less states round-trip by key and turn to themselves);'],
      ['so each zone is recognised by its blocks', ' (built: rule 4\'s skins and the abyss\'s rock; the user\'s check judges it);'],
      ['no other light until SP7\'s lava and SP8b3\'s crystals', ' (delivered: no SP6b block emits, `EMIT` 0; L2\'s `abyssLit` recorded);'],
      ['the `undergroundWorms.chance` × 1.5 in `cave_heavy`', ' (delivered, with the worms\' and the ravines\');'],
      ['U2-U4 over its new leaves (§6.4: a part once active stays gated)', ' (delivered: U2 over 193 leaves, §6.4);'],
      ['the CI work item before or at its start', ' (SP6a\'s runs take 6 min 37 s to 9 min 1 s'],
      ['its sample reductions not taken)', ' (delivered first: Stage 1\'s levers, the SP6b spec §13, two cold runs at 5:10 and 5:17 against its 5 min 30 s; the exit\'s runs in its Exit evidence);'],
      ['`C6.latticeBias` at 1.25 for SP6a (measured 1.124-1.185), §6.4\'s 1.1 still the target, with the structural levers (cell height 4, per-voxel noise for the thin families)', ' (handed on: the 1.1, read as ≤ 1.09 on SP6b\'s measure, with the structural levers → SP12);'],
      ['`xrayApplyRefillMs` about 8.3-8.4 s on the Iris Xe, recorded, not gated, its 6 s target with the levers left (a frame cap while regenerating, a cached non-cave density), raised at SP6b\'s brainstorming', ' (handed on by the SP6b spec\'s Point 3: re-measured in L14, the 6 s target with its levers → SP12);'],
      ['`slice.caves128`\'s margin (p50 about 280 ms against 300) and its output-keeping lever, a memo of `deriveSeed` per kind for the source rolls that fail', ' (taken by SP6b: Task 25\'s lever 25f, the SP6b spec §9.2);'],
      ['`cave_heavy`\'s `cheese.offset` 0.20 now 0.30 under the default 0.5, for its overlay', ' (delivered: 0.30, the user\'s choice at the tuning, §3.15);'],
      ['T ≤ 13 ms p50 as the SP6a spec\'s Threshold log set it, unless SP6b decides otherwise', ' (kept: 13 / 20 ms, the SP6b spec D27).'],
    ];
    let from = 0;
    for (const [item, outcome] of items) {
      const at = line.indexOf(item + outcome, from);
      expect(at, `the item "${item}" followed by "${outcome}", in order`).toBeGreaterThan(-1);
      from = at + item.length + outcome.length;
    }
    // The abyss hand-overs are written in their receivers' lines (§15 item 2's pins), which this line says.
    expect(line.endsWith('the abyss silent (SP8c1: little sound, not unsettling music) (each written in SP7\'s, SP8b3\'s and SP8c1\'s "Received from SP6b" lines) (amended by SP8c1).'), 'the abyss hand-overs as written').toBe(true);
    // The pins of the line's last SP6a items, moved from the SP6a describe, on their delivered wording.
    for (const phrase of ['U2-U4 over its new leaves', 'the CI work item before or at its start', '`C6.latticeBias` at 1.25 for SP6a', '`xrayApplyRefillMs` about 8.3-8.4 s', '`slice.caves128`\'s margin', '`cave_heavy`\'s `cheese.offset` 0.20']) {
      expect(line, `SP6b's "Received from SP6a" line names ${phrase}`).toContain(phrase);
    }
    // The values the outcomes quote, cross-checked against the code and the master's own rows.
    expect(text).toContain('| cave_heavy | cheese offset 0.5 → 0.30');
    expect(TERRAIN_P50_MAX_MS).toBe(13);
    expect(TERRAIN_P99_MAX_MS).toBe(20);
  });

  test('§10\'s SP6b entry at the exit: the user check\'s flat bedrock floor as delivered (SP6b spec §15 item 1, ruling R33)', () => {
    const lines = spEntry('SP6b', 'SP7a').split('\n');
    const at = lines.findIndex((l) => l.startsWith('- Received from SP6a\'s user check (the SP6a spec §14, ruling R33; amended by SP6a):'));
    expect(at, 'SP6b has no "Received from SP6a\'s user check" line').toBeGreaterThan(-1);
    expect(lines[at - 1]!.startsWith('- Received from SP6a (its spec §14; amended by SP6a):'), 'it follows SP6b\'s "Received from SP6a" line').toBe(true);
    const line = lines[at]!;
    // Moved from the SP6a describe: the finding as handed over.
    expect(line).toContain('"a menudo se nota demasiado el límite de altura del mundo por debajo y se expone un suelo plano de bedrock en las cuevas amplias"');
    expect(line).toContain('`C7.flatWallShare` has about a quarter of its flat faces on the bedrock floor y −63');
    for (const shape of ['a bottom cap closing the cave families above the floor, as the band caps do', 'a noisy bedrock layer', 'a deep fluid floor (lava stays SP7\'s and SP8\'s)']) {
      expect(line, `the candidate shape: ${shape}`).toContain(shape);
    }
    // The exit: delivered by the rock floor (D6, §5), its defaults cross-checked against DEFAULTS.caves.
    expect(line.endsWith(' Delivered by the rock floor (the SP6b spec D6, its §5; Point 2\'s F1; §3.6 and §3.8): floorY = −60 + 7·|Nf| closes every cave family and carver above the bedrock, so `C7.bedrockExposed` is gated at 0 and `C7.bottomPlane` at ≤ 1 %, and the new floor is no plane either (`C7.bottomFloorSpread` ≥ 6 blocks, `C7.bottomFlatRatio` ≤ 2.05).'), 'the finding as delivered').toBe(true);
    expect(DEFAULTS.caves.floor.y).toBe(-60);
    expect(DEFAULTS.caves.floor.amp).toBe(7);
    const c7 = THRESHOLDS.C7;
    expect([c7?.bedrockExposed?.max, c7?.bottomPlane?.max, c7?.bottomFloorSpread?.min, c7?.bottomFlatRatio?.max]).toEqual([0, 0.01, 6, 2.05]);
  });

  test('§10\'s SP6b entry at the exit: Exit as the spec §18, the Cut line as taken (SP6b spec §15 item 1)', () => {
    const spec = readFileSync(`${ROOT_DIR}docs/superpowers/specs/2026-11-12-sp6b-cave-biomes-design.md`, 'utf8');
    const item1 = spec.split('\n').find((l) => l.startsWith('1. **§10 SP6b entry**')) ?? '';
    const exit = /\*\*Exit:\*\* "([^"]+)"/.exec(item1)?.[1];
    expect(exit, '§15 item 1 quotes no Exit').toBeDefined();
    const lines = spEntry('SP6b', 'SP7a').split('\n');
    expect(lines.filter((l) => l.startsWith('- **Exit')).length, 'one Exit line').toBe(1);
    expect(lines.find((l) => l.startsWith('- **Exit')), 'the Exit line is item 1\'s quoted text').toBe(`- **Exit:** ${exit}.`);
    expect(spEntry('SP6b', 'SP7a'), 'the pre-exit line').not.toContain('set by the SP6b spec');
    const cut = lines.find((l) => l.startsWith('- **Cut line:** '));
    expect(cut, 'the SP6b entry has no `- **Cut line:**` line').toBeDefined();
    expect(lines.indexOf(cut!), 'the Cut line closes the entry, after Exit').toBe(lines.findIndex((l) => l.startsWith('- **Exit:** ')) + 1);
    expect(cut).toBe('- **Cut line:** in this order, the Caves tab\'s "Find a cave biome" buttons, with its "Show cave biomes on the map" and "Cave biome parameters" buttons (D14\'s review links replace them for the user\'s check) (→ SP10); the map\'s cave-biome layer (the slice field and the X-ray by biome still show biomes) (→ SP10); the Cave biome slice field and the Voxels mode\'s biome colours (→ SP10); RegionMesh\'s region culling (Firefox then draws unculled; RegionBatch\'s culling and R3 stay) (→ SP11). Each is cut whole. It was not taken: the biome finder with its two buttons, the map\'s cave-biome layer, the Cave biome slice field with the Voxels mode\'s colours and RegionMesh\'s region culling shipped in SP6b, so nothing moved.');
    // §17's wording: its four items with the same receivers, in order.
    const s17 = spec.slice(spec.indexOf('\n## 17. Cut line\n'), spec.indexOf('\n## 18. Exit criteria\n'));
    const receivers = [...s17.matchAll(/^\d+\. \*\*[^*]+\*\*[^→\n]*→ (SP\d+[a-z]?)/gm)].map((m) => m[1]);
    expect([...cut!.matchAll(/\(→ (SP\d+)\)/g)].map((m) => m[1]), 'the Cut line\'s receivers are §17\'s').toEqual(receivers);
    for (const phrase of ['"Find a cave biome" buttons', '"Show cave biomes on the map"', '"Cave biome parameters"', 'D14\'s review links replace them for the user\'s check', 'The slice field and the X-ray by biome still show biomes', 'the Voxels mode\'s biome colours', 'Firefox then draws unculled', 'RegionBatch\'s culling and R3 stay', 'Each is cut whole.']) {
      expect(s17, `§17 words ${phrase}`).toContain(phrase);
      expect(cut!.toLowerCase(), `the Cut line words ${phrase}`).toContain(phrase.toLowerCase());
    }
  });

  test('the Default receivers name SP6b\'s cut-line items as delivered (SP6b spec §15 item 4)', () => {
    const spec = readFileSync(`${ROOT_DIR}docs/superpowers/specs/2026-11-12-sp6b-cave-biomes-design.md`, 'utf8');
    const entries = 'SP6b Find-a-cave-biome buttons → SP10; SP6b map cave-biome layer → SP10; SP6b Cave biome slice field → SP10; SP6b RegionMesh region culling → SP11';
    const delivered = entries.split('; ').map((e) => `${e} (delivered in SP6b, so nothing moved)`).join('; ');
    const receivers = text.split('\n').find((l) => l.startsWith('**Cut lines.**'));
    expect(receivers, 'no `**Cut lines.**` paragraph in §10').toBeDefined();
    // After SP6a's entries (the SP6a describe's pin), before SP7e's (SP7b's before the SP7b split, SP7c's before the SP7c
    // split); none of the four was cut (§17, the Cut line's pin).
    expect(receivers).toContain(`SP6a cave finder → SP10 (delivered in SP6a, so nothing moved); ${delivered}; SP7e extra lava reactions → SP12;`);
    expect(receivers!.split('SP6b ').length - 1, 'SP6b\'s entries in the receivers').toBe(4);
    // §15 item 4 quotes the four entries; §17 lists the four items with the same receivers, in order.
    const item4 = spec.split('\n').find((l) => l.startsWith('4. **§10 Default receivers**'));
    expect(item4, 'the SP6b spec §15 has no item 4').toBeDefined();
    expect(item4).toContain(`"${entries}"`);
    expect(item4).toContain('worded at the exit by whether each was taken');
    const s17 = spec.slice(spec.indexOf('\n## 17. Cut line\n'), spec.indexOf('\n## 18. Exit criteria\n'));
    const cut = [...s17.matchAll(/^\d+\. \*\*[^*]+\*\*[^→\n]*→ (SP\d+[a-z]?)/gm)].map((m) => m[1]);
    expect(cut, '§17\'s cut-line items and their receivers').toEqual([...entries.matchAll(/→ (SP\d+)/g)].map((m) => m[1]));
  });

  test('§10\'s SP10 line: SP6b\'s cut-line items as delivered, as the SP6b spec §16 words it (SP6b spec §15 items 2 and 4, ruling P61)', () => {
    const line = spEntry('SP10', 'SP11').split('\n').find((l) => l.startsWith('- Received from SP6b (its spec §16; amended by SP6b):')) ?? '';
    expect(line, 'SP10 has no "Received from SP6b" line').not.toBe('');
    expect(line).toContain('the map\'s cave tile layer (SP6a) gains the biome; SP6b\'s four cut-line items (the SP6b spec §17) were delivered in SP6b, so nothing moved here; `replyDuringFlushP95Ms`\'s flake');
    expect(line, 'SP10\'s line still reads "if cut"').not.toMatch(/if cut/);
    const spec = readFileSync(`${ROOT_DIR}docs/superpowers/specs/2026-11-12-sp6b-cave-biomes-design.md`, 'utf8');
    const s16 = spec.slice(spec.indexOf('## 16. Notes handed to later SPs'), spec.indexOf('## 17. Cut line'));
    const bullet = s16.split('\n').find((l) => l.startsWith('- **SP10:** ')) ?? '';
    expect(bullet, 'the SP6b spec §16 has no SP10 bullet').not.toBe('');
    expect(bullet).toContain('the map\'s cave tile layer (SP6a) gains the biome; SP6b\'s four cut-line items (§17) were delivered in SP6b, so nothing moved here; `replyDuringFlushP95Ms`\'s flake (D32).');
    expect(bullet).not.toMatch(/if cut/);
  });

  /**
   * Ruling P52: every item of the SP6b spec's §15 has a test in this describe that names it in its title ("§15 item 4",
   * "§15 item 20, ruling U1"); the item numbers come from the describe's registered tests and from the spec's §15 as it
   * stands, so an item added to §15 without its pin turns this red.
   */
  test('every item of the SP6b spec §15 is pinned by a test of this describe that names it (ruling P52)', ({ task }) => {
    expectSectionItemsPinned(task, 'SP6b', '2026-11-12-sp6b-cave-biomes-design.md', '## 15. Master-spec amendments made with this spec', '## 16. Notes handed to later SPs', '§15', 21);
  });
});

describe('master spec amendments (SP7a §16)', () => {
  /** [§1 entry head, the token its entry holds, the file on disk]; Tasks 17, 19, 22 and 31 append theirs. */
  const SP7A_MODULES: Array<[head: RegExp, token: string, file: string]> = [
    [/^\s+blocks\/kinds\.ts /, 'fluidRules.ts (SP7a; also the fluid surface', 'src/world/blocks/fluidRules.ts'],
    [/^\s+metrics\/\*\.ts\s/, 'SP7a: sp7aGoldens.ts', 'src/metrics/sp7aGoldens.ts'],
    [/^\s+test\/ unit\/ metrics\//, '(SP7a: the settle reference in harness/refs.ts', 'test/harness/refs.ts'],
    [/^\s+test\/ unit\/ metrics\//, 'A1-A5 in metrics/caves.metric.ts, ', 'test/metrics/caves.metric.ts'],
    [/^\s+test\/ unit\/ metrics\//, 'metrics/waterfalls.metric.ts)', 'test/metrics/waterfalls.metric.ts'],
    [/^\s+fluids\//, 'fluids/aquifer.ts springs.ts', 'src/gen/fluids/aquifer.ts'],
    [/^\s+fluids\//, 'springs.ts settle.ts', 'src/gen/fluids/springs.ts'],
    [/^\s+fluids\//, 'settle.ts solidAt.ts', 'src/gen/fluids/settle.ts'],
    [/^\s+fluids\//, 'solidAt.ts (SP7a)', 'src/gen/fluids/solidAt.ts'],
  ];

  test('§1 names each SP7a module in its entry, which exists (SP7a spec §16 item 19)', () => {
    expect(SP7A_MODULES.length, 'SP7A_MODULES has no rows').toBeGreaterThan(0);
    for (const [head, token, file] of SP7A_MODULES) {
      const entry = layoutEntry(head);
      expect(entry, `§1 has no entry matching ${head}`).not.toBe('');
      expect(entry, `§1's ${head} entry does not name ${token}`).toContain(token);
      expect(existsSync(`${ROOT_DIR}${file}`), `${file} does not exist`).toBe(true);
    }
  });

  test('§10\'s SP7 split into SP7a and SP7b (SP7a spec §16 item 1)', () => {
    // The split paragraph, after SP6's (SP6a §13 item 1's pattern: the §10 split paragraphs before SP4a).
    const split = 'SP7 was split on 2026-11-17 into SP7a and SP7b (the user: "Estoy de acuerdo con la forma 1"): SP7a (water in the generated world) and SP7b (fluids that move when you edit), proposed in brainstorming because SP7 grew past L, so SP7a delivers the waterfalls in the first merge and the runtime sim, the riskiest part, comes on its own; each is testable on its own (the SP7a spec\'s "What was agreed", item 5).';
    expect(split).toContain('SP7 was split on 2026-11-17 into SP7a and SP7b (the user: "Estoy de acuerdo con la forma 1")');
    const sp6Split = text.split('\n').find((l) => l.startsWith('SP6 was split on '));
    expect(sp6Split, 'no SP6 split paragraph').toBeDefined();
    // SP7b's split paragraph follows it (the SP7b describe's item 1 pin), then SP4a's entry.
    expect(text).toContain(`${sp6Split!}\n\n${split}\n\nSP7b was split on `);
    expect(text, 'SP7\'s entry is replaced by SP7a\'s and SP7b\'s').not.toContain('**SP7 — ');
    // The SP7a entry (moved from the SP6a describe: SP7's header pin).
    const sp7a = spEntry('SP7a', 'SP7b').split('\n');
    expect(sp7a[0], 'the SP7a header').toBe('**SP7a — Water in the generated world** (XL; SP6b, SP5a). Spec: `2026-11-17-sp7a-water-design.md`.');
    expect(sp7a[1]!.startsWith('- Aquifers (water, lava, barriers, '), 'the SP7a contents (as built: the exit\'s own test)').toBe(true);
    expect(sp7a[2]).toBe('- **Deliverable:** waterfalls from springs on mountains and island edges; translucent oceans, rivers and elevated lakes; flooded caves under the sea, dry caves below sea level under land; deep lava and the abyss\'s lava falls.');
    expect(sp7a[2]).toContain('waterfalls from springs on mountains and island edges');
    // SP7's "Received from SP6a" and "Received from SP6b" lines stay with SP7a, each item worded in place at the exit (its
    // own test); the "Received from SP5c" line moved to SP7b. Then the SP8b line, the Exit and the Cut line (their own tests).
    expect(sp7a[3]!.startsWith('- Received from SP6a (its spec §14; amended by SP6a): aquifers (§3.9) replace the wet roof for oceans and rivers: '), 'SP7a\'s "Received from SP6a" line').toBe(true);
    expect(sp7a[4]!.startsWith('- Received from SP6b (its spec §16; amended by SP6b): lava may appear in the abyss and light it a little '), 'SP7a\'s "Received from SP6b" line').toBe(true);
    expect(sp7a[5]!.startsWith('- Received from SP8b (moved by SP7a): springs and island-edge springs feeding settle '), 'SP7a\'s "Received from SP8b (moved by SP7a)" line').toBe(true);
    expect(sp7a[6]!.startsWith('- **Exit:** as the SP7a spec §19 ('), 'the Exit').toBe(true);
    expect(sp7a[7]!.startsWith('- **Cut line:** vertex waves (→ SP11); then, in this order, '), 'the Cut line').toBe(true);
    expect(sp7a.slice(8).join('\n').trim(), 'nothing after the Cut line').toBe('');
    // SP7a's SP7b entry: since the SP7b split (SP7b spec §15.1, §16 items 2-4), its lines are SP7c's, the sim's, and since
    // the SP7c split (the SP7c spec §15.1, §16 items 2, 3 and 22) SP7c's and SP7e's (the headers, the contents and the
    // received lines are pinned in the SP7c describe).
    const sp7c = spEntry('SP7c', 'SP7d').split('\n');
    const sp7e = spEntry('SP7e', 'SP7f').split('\n');
    expect(sp7c[0], 'the SP7c header').toBe('**SP7c — The water moves when you touch it** (L+; SP7b). Spec: `2026-12-04-sp7c-water-sim-design.md`.');
    expect(sp7c[1], 'the SP7c contents, the SP7c spec §16 item 2').toBe('- At its start, the CI reduction (R46); the runtime water sim in the sim worker at 20 TPS on `fluidRules.ts` (approach A); permanent and finite water (the user\'s classes) with volume in eighths drawn with today\'s heights; lakes and closed flooded caves that drain; spring and sea flows that keep their reach, pull back when cut and return when uncut; the bucket\'s one full block; undo\'s water notice; the simulation distance bounding the sim; the trailer\'s ticks; the remesh throttle; the bench\'s flood scenario (L15); the HUD\'s sim line.');
    expect(sp7c[2]!.startsWith('- **Deliverable:** "break a lake rim and watch it drain'), 'the SP7c deliverable').toBe(true);
    // SP7's "Received from SP5c" line, SP7c's since the SP7b split, is SP7e's since the SP7c split.
    expect(sp7e[3], 'SP7e\'s "Received from SP5c" line, moved from SP7\'s').toMatch(/^- Received from SP5c \(its spec §14; amended by SP5c\) \(moved from SP7c by the SP7c split\): .*256-updates-per-tick/);
    // Item 2 (Task 48) added the "Received from SP7a" line; the SP7b and SP7c splits redistributed it (its own test).
    expect(sp7c[3]!.startsWith('- Received from SP7a (via the SP7b and SP7c splits): '), 'SP7c\'s "Received from SP7a" line').toBe(true);
    // The Exit as built and SP7e's "Received from SP7c" line at SP7c's exit (the SP7c spec §16 items 20-21; rewritten in
    // place by SP7c's Task 49).
    expect(sp7c[5]!.startsWith('- **Exit:** as the SP7c spec §19 ('), 'the SP7c Exit').toBe(true);
    // Two lines down since SP7e's "Received from SP7d" and "from SP7f" lines (the SP7d spec §14 item 10, the SP7f spec
    // §16 item 8; rewritten in place by each).
    expect(sp7e[10]).toBe('- **Cut line:** as the SP7e spec §19, in this order: the ghost\'s fluids (→ SP11); lava over water makes stone, then the current\'s push (→ SP12, each only with the user\'s word). Lava reactions beyond obsidian, cobblestone and stone (→ SP12).' + SP7E_ADDS.cutLine);
    expect(sp7e[11]).toBe('- **MVP line:** after SP7e the app is a complete explorer and editor with caves, entrances and real water.');
  });

  // The exit (Task 56 Step 0, before Task 54's CI runs, rulings P49): none of §18's four items was cut, so item 1's
  // lines read as built and item 3's receivers as delivered.
  test('§10\'s SP7a entry at the exit: the contents line as built (SP7a spec §16 item 1)', () => {
    const lines = spEntry('SP7a', 'SP7b').split('\n');
    expect(lines[1]).toBe('- Aquifers (water, lava, barriers, the abyss\'s water off and lava on, the bottom lava below `aquifer.lavaLevel` −50, fast path); seas, rivers and lakes at their `surfaceWaterLevel`, caves open under the sea and rivers while lakes stay sealed by the lake roof; water springs in mountain faces, island-edge springs and lava springs in the abyss, placed by T (water a spring brings may fall into the abyss); the exact 3 × 3 settle in D with the distance cap 12 / 14 (the caps gone, and the window 5 × 5, since SP7f; amended by SP7f), `FLUID_MODE`, the unsettled flag and the generated-fluid layer; the flowing water and lava mesher; water tiers Fast and Fancy with the live Water setting; underwater and lava fog and tint; the walk\'s fluid-height rule; rule 4\'s under-water branches; the X-ray\'s fluid tint and the caves slice field showing flooded caves; the bench\'s water segment.');
    // The value it quotes, from the code. The caps 12 / 14 left the code with SP7f, which amends the line (its spec §16
    // item 1), rewritten in place.
    expect(DEFAULTS.aquifer.lavaLevel).toBe(-50);
    expect(spEntry('SP7a', 'SP7b'), 'the pre-exit contents').not.toContain('the X-ray and slice showing flooded caves.');
  });

  test('§10\'s SP7a entry at the exit: each "Received from SP6a" and "Received from SP6b" item as delivered or handed on in place (SP7a spec §16 item 1)', () => {
    const lines = spEntry('SP7a', 'SP7b').split('\n');
    // [the item as SP6a or SP6b handed it, its outcome right after it], in order; §16 item 1 names the slice field's and
    // the probe's "→ SP10", the level-field rule's "not needed", `surfaceEst3`'s "→ SP9" and the flood scenario's "→ SP7b"
    // (`C7.waterWall`'s and the flood's amended by the SP7b split, SP7b spec §16 item 16).
    const received: Array<[head: string, items: Array<[item: string, outcome: string]>]> = [
      ['- Received from SP6a (its spec §14; amended by SP6a):', [
        ['SP7 decides whether caves may open under water then, and `caves.limits.waterDepth` with it', ' (delivered: caves open under the sea and rivers, lakes stay sealed under the lake roof, `waterDepth` its depth, the SP7a spec §2, D5, D24);'],
        ['`aquifer.fluidAt` per carved voxel (the SP6a spec §2.4)', ' (delivered: every tagged non-solid voxel asks the aquifer in T, untagged air takes the position\'s `surfaceWaterLevel`, the SP7a spec §1.7, D19);'],
        ['A1-A4 use SP6a\'s 3D components and the tag', ' (delivered: read after settle, with A5, the SP7a spec §13.1);'],
        ['so the X-ray shows flooded caves', ' (delivered: flooded tagged voxels keep their tag and nibble, with the X-ray\'s fluid tint, the SP7a spec §10.1);'],
        ['the `caves` slice field shows aquifer fluid in carved voxels', ' (delivered, with the hover\'s cell status, the SP7a spec §10.2; the slice\'s "aquifer level and status" field and the crosshair probe\'s aquifer cell, level and status → SP10);'],
        ['the `wetCover` scan and `C7.waterWall` re-read with aquifers', ' (delivered: `wetCover` over lakes; `C7.waterWall` read after settle and recorded, its final definition and bound → SP7b; SP7d since the SP7b split, the SP7a spec\'s rulings R24 item 1);'],
        ['the level-field −∞ rule only if aquifers need `col` level fields (the SP6a spec D19)', ' (not needed: the aquifer reads the 2D `offset` at its cells\' grid columns, the SP7a spec D18);'],
        ['`surfaceEst3` caching with its first consumer (§3.7)', ' (→ SP9: the aquifer is not its consumer);'],
        ['`dryPitsBelowSea` (SP3c)', ' (delivered: re-read after settle and on T);'],
        ['the bench\'s flood scenario after L13', ' (→ SP7b; SP7c since the SP7b split).'],
      ]],
      ['- Received from SP6b (its spec §16; amended by SP6b):', [
        ['(the user: "y la propia lava que también emite luz"; no water there, guess, confirmed)', ' (delivered: aquifer lava and lava springs in the abyss, L2\'s `abyssLit` recorded; the abyss generates no water, though water a stream brings may fall into it, the SP7a spec\'s rulings R23 item 3);'],
        ['widened by 0.1 depth disables aquifers there (§3.9\'s **Abyss.**)', ` (delivered: aquifer water becomes air inside the abyss and barrier rock in a margin around it, the depth's 0.1 and \`aquifer.abyssMargin\` ${DEFAULTS.aquifer.abyssMargin} to the sides; lava kept, the SP7a spec §1.6);`],
        ['clay under cave water in lush and gravel under cave water elsewhere (the SP6b spec D21)', ' (delivered: the SP7a spec §5, D12, D25);'],
        ['and re-checks `C7.bedrockExposed`', ` (delivered: the abyss's lava from aquifer cells and lava springs, the bottom lava at \`aquifer.lavaLevel\` ${String(DEFAULTS.aquifer.lavaLevel).replace('-', '−')}, the SP7a spec's rulings R23 item 5; \`C7.bedrockExposed\` 0 re-asserted);`],
        ['the cave channel\'s nibble marks flooded caves\' biome too', ' (delivered: the SP7a spec §1.7);'],
        ['SP7\'s spec reconciles the two', ` (reconciled: the gates in force, \`terrain.real\` ≤ ${TERRAIN_P50_MAX_MS} / ${TERRAIN_P99_MAX_MS} ms, with the aquifer's own row, the SP7a spec's Point 4, D32).`],
      ]],
    ];
    for (const [head, items] of received) {
      const line = lines.find((l) => l.startsWith(head)) ?? '';
      expect(line, `SP7a has no ${head} line`).not.toBe('');
      let from = 0;
      for (const [item, outcome] of items) {
        const at = line.indexOf(item + outcome, from);
        expect(at, `the item "${item}" followed by "${outcome}", in order`).toBeGreaterThan(-1);
        from = at + item.length + outcome.length;
      }
      expect(line.slice(from), `${head} ends with its last item`).toBe('');
    }
    // The SP8b line as delivered: the three spring kinds (spec §3).
    expect(lines.find((l) => l.startsWith('- Received from SP8b (moved by SP7a):'))).toBe('- Received from SP8b (moved by SP7a): springs and island-edge springs feeding settle (island-edge springs on SP3e\'s islands term, `islandMask` and island runs; SP3e spec §12), placed by T and reaching settle as proto sources (the SP7a spec §3, D21) (delivered: water springs in mountain faces, island-edge springs and lava springs in the abyss); lava lakes stay SP8b1\'s.');
    // The outcomes' cross-references: SP10's and SP9's lines hold the items handed on there.
    expect(spEntry('SP10', 'SP11')).toContain('the crosshair probe\'s aquifer cell, level and status; the slice\'s "aquifer level and status" field;');
    expect(spEntry('SP9', 'SP10')).toContain('`surfaceEst3`\'s quart cache if structures need it');
    expect(spEntry('SP7c', 'SP7d')).toContain('the bench\'s flood scenario (L15)');
  });

  test('§10\'s SP7a entry at the exit: Exit as the spec §19, the Cut line as taken (SP7a spec §16 item 1)', () => {
    const spec = readFileSync(`${ROOT_DIR}docs/superpowers/specs/2026-11-17-sp7a-water-design.md`, 'utf8');
    const lines = spEntry('SP7a', 'SP7b').split('\n');
    expect(lines.filter((l) => l.startsWith('- **Exit')).length, 'one Exit line').toBe(1);
    // Item 17 (Task 26) names the gates of P1's clause (pinned in its own test); R5 and B5's third part as §19 states them.
    expect(lines.find((l) => l.startsWith('- **Exit'))).toBe('- **Exit:** as the SP7a spec §19 (A1-A5; A2 after settle; B2 voxel; B5 with its third part (recorded on T); R5 recorded (gated in SP7b: the SP7a spec\'s rulings R26 item 1); DT1 with settle; P1 with the gates in force and the aquifer row (`terrain.real` ≤ 13 / 20 ms, `terrain.islands` ≤ 14.5 / 26.5 ms; `aquifer.column` ≤ 1.0 / 2.5 ms (SP7a)); the Chrome legs with the water segment; CI ≤ 7 min 30 s on the last two cold runs before the exit commit (the user\'s ruling, the SP7a spec\'s rulings R29: its §14\'s 6 min 0 s was missed after its levers; the return to 6 min 0 s → SP7b); the user\'s check).');
    const s19 = spec.slice(spec.indexOf('\n## 19. Exit criteria\n'), spec.indexOf('\n## 20. '));
    for (const phrase of ['R5 recorded on the named water regions (record-only in SP7a, SP7b gates ≤ 0.1: rulings R26 item 1)', 'CI ≤ 7 min 30 s on the last two cold runs before the exit commit, 20 jobs (the user\'s ruling R29, a Spec correction: §14\'s 6 min 0 s was missed after its levers; the return to 6 min 0 s is SP7b\'s CI work item, §17)']) {
      expect(s19, `§19 states ${phrase}`).toContain(phrase);
    }
    // The CI budget at the exit (Task 56 Step 2's follow-up; the user's ruling R29): §14 and D35 record it, and SP7b
    // receives the return to 6 min 0 s as a CI work item at its start (as SP6a handed its own to SP6b, SP6a R23).
    const s14 = spec.slice(spec.indexOf('\n## 14. CI impact (D35)\n'), spec.indexOf('\n## 15. '));
    expect(s14).toContain('**The user\'s budget (rulings R29, a Spec correction):** after lever (5) no lever was left, so SP7a\'s budget is **≤ 7 min 30 s** on the last two cold runs before the exit commit (20 jobs, no sample reduction, no gate loosened); the cold walls 7:28, 6:28 and 6:30 (run 46070335203 #1-#3) meet it.');
    const d35 = spec.split('\n').find((l) => l.startsWith('- **D35 CI ≤ 6 min 0 s on cold runs, 20 parallel jobs**')) ?? '';
    expect(d35).toContain('**A Spec correction, the user\'s ruling (rulings R29, 2026-11-27):** the 6:00 was missed after §14\'s levers (0)-(2) and (5) (lever (3) did not fit, no fold; lever (4) not run)');
    expect(d35).toContain('SP7a\'s budget is ≤ 7 min 30 s on cold runs (20 jobs, no sample reduction, no gate loosened), and the return to 6:00 is a CI work item owed at SP7b\'s start');
    // Since the SP7b split SP7b's received line names it last, and its contents line holds it at its start (SP7b spec §16
    // item 2), worded as built at SP7b's exit (Task 39 Step 0; the SP7b describe's item 2 test pins the whole clause).
    const sp7b = spEntry('SP7b', 'SP7c').split('\n');
    const sp7bReceived = sp7b.find((l) => l.startsWith('- Received from SP7a (its spec §17; amended by SP7a; redistributed by SP7b):')) ?? '';
    expect(sp7bReceived.endsWith('; the CI work item.'), 'SP7b receives the CI work item last').toBe(true);
    expect(sp7b[1], 'the return to 6 min 0 s at SP7b\'s start').toContain('the CI work item (back to 6 min 0 s on cold runs with 20 jobs and no sample reductions: `params.metric.ts` out of metrics-quick (rest), metrics-fast (terrain-caves) split, ');
    expect(spec, 'B5\'s third part recorded on T (the Exit evidence, Task 31c)').toContain('B5\'s third part recorded on T');
    const cut = lines.find((l) => l.startsWith('- **Cut line:** '));
    expect(cut, 'the SP7a entry has no `- **Cut line:**` line').toBeDefined();
    expect(lines.indexOf(cut!), 'the Cut line closes the entry, after Exit').toBe(lines.findIndex((l) => l.startsWith('- **Exit:** ')) + 1);
    expect(cut).toBe('- **Cut line:** vertex waves (→ SP11); then, in this order, the X-ray\'s fluid tint (and its legend rows, `R1.xrayFluid`; flooded caves still show as caves in the X-ray) (→ SP10); the slice field\'s aquifer fluid and hover lines (the blocks field and the Voxels mode still show aquifer water) (→ SP10); the walk\'s fluid-height rule (walking keeps SP5a\'s rule) (→ SP7b); the bench\'s water segment (Fancy\'s 1.2 ms measured) (→ SP11). Each is cut whole. Vertex waves moved to SP11 (Fancy\'s procedural ripples meanwhile); the rest was not taken: the X-ray\'s fluid tint with `R1.xrayFluid`, the caves slice field\'s aquifer fluid with its hover, the walk\'s fluid-height rule and the bench\'s water segment shipped in SP7a, so nothing moved.');
    // §18's wording: its four items with the same receivers, in order, after vertex waves.
    const s18 = spec.slice(spec.indexOf('\n## 18. Cut line\n'), spec.indexOf('\n## 19. Exit criteria\n'));
    const receivers = [...s18.matchAll(/^\d+\. \*\*.*? → (SP\w+)/gm)].map((m) => m[1]);
    expect([...cut!.matchAll(/\(→ (SP\w+)\)/g)].map((m) => m[1]), 'the Cut line\'s receivers are vertex waves\' and §18\'s').toEqual(['SP11', ...receivers]);
    for (const phrase of ['Flooded caves still show as caves in the X-ray', 'The blocks field and the Voxels mode still show aquifer water', 'Walking keeps SP5a\'s rule', 'Fancy\'s 1.2 ms measured', 'Each is cut whole.']) {
      expect(s18, `§18 words ${phrase}`).toContain(phrase);
      expect(cut!.toLowerCase(), `the Cut line words ${phrase}`).toContain(phrase.toLowerCase());
    }
    // None of the four was cut (the Exit evidence, Task 49).
    expect(spec).toContain('**The cut line so far:** none of §18\'s four items was cut.');
  });

  test('§10\'s SP8a, SP8b1, SP8c1 and SP12 read SP7a or SP7b, SP7b-SP7d since the SP7b split (SP7a spec §16 item 2)', () => {
    // SP5a-SP7f since the SP7d split (the SP7d spec §14 item 8).
    expect(spEntry('SP8a', 'SP8b1').split('\n')[0]).toContain('the texture parts can run in parallel with SP5a-SP7f)');
    // SP8b's contents are SP8b1's to SP8b3's since the SP8b split (SP8b1 spec §11); the lakes stay with SP8b1.
    const sp8b1 = spEntry('SP8b1', 'SP8b2').split('\n');
    expect(sp8b1[0]).toContain('(L; SP7a, SP8a)');
    // Springs and island-edge springs moved to SP7a (its "Received from SP8b" line, item 1's pin), with SP3e's note on
    // island-edge springs (moved from the SP3e describe); lava lakes stay.
    expect(sp8b1[1]).toContain('freeze_top_layer; lava lakes feeding settle (D step 1)');
    expect(sp8b1[1]).not.toContain('springs');
    expect(spEntry('SP8b2', 'SP8b3').split('\n')[1]).toContain('tuning mode (keep every proto) and the decorate-scope Apply path');
    expect(spEntry('SP7a', 'SP7b')).toContain('springs and island-edge springs feeding settle (island-edge springs on SP3e\'s islands term, `islandMask` and island runs; SP3e spec §12)');
    expect(spEntry('SP8c1', 'SP8c2').split('\n')[0]).toBe('**SP8c1 — Effects and ambience** (L; SP7a, SP5a; can run in parallel with SP8a and SP8b1 to SP8b3; amended by SP8b1). Spec: `2027-01-01-sp8c1-effects-and-ambience-design.md` (amended by SP8c1).');
    const volcano = sp12Entry().split('\n').find((l) => l.startsWith('- The volcanic cone'));
    expect(volcano).toContain('lava in the crater uses SP7a\'s generated lava.');
  });

  test('the critical path, parallelism, visible value, Default receivers, risk 15 and §2.5, as the SP7b split rewords them (SP7a spec §16 item 3)', () => {
    const line = (head: string): string => {
      const l = text.split('\n').find((x) => x.startsWith(head));
      expect(l, `no line starting ${head}`).toBeDefined();
      return l!;
    };
    // Moved from the SP6a describe (MST:2023's pin).
    expect(line('Critical path: ')).toContain('SP5c → SP6a → SP6b → SP7a → SP8b1 → SP8b2 → SP8b3 → SP9');
    const parallel = line('In parallel: ');
    // SP7b's, SP7c's and SP7d's since the SP7b split (SP7b spec §16 item 20); SP7e's since the SP7c split (the SP7c spec §16
    // item 6); SP7f's since the SP7d split (the SP7d spec §14 item 8).
    expect(parallel).toContain('SP8a\'s texture parts after SP4a (alongside SP4b-SP7f;');
    expect(parallel).toContain('SP7b and SP7c after SP7a, in that order, then SP7d after SP7c, then SP7e and SP7f after SP7d in either order (alongside SP8a/SP8b1; SP7f and SP8b1 both bump `GENERATOR_VERSION`, and whichever merges second records from the other\'s push); SP8c1 after SP7a (alongside SP8a/SP8b1), then SP8c2 and SP8c3 after SP8c1 (amended by SP8c1);');
    expect(line('Visible value in every SP: ')).toContain('cave biomes in SP6b, water in SP7a, the water seen falling in SP7b, lakes that drain and falls that pull back in SP7c, big lakes that stay full and a bucket that leaves nothing behind in SP7d, lava and the tools meeting the water in SP7e, the water fronts in SP7f.');
    const receivers = line('**Cut lines.**');
    expect(receivers).toContain('SP5c replaced-block overlay → SP10 (delivered in SP5c, so nothing moved); SP7a vertex waves → SP11;');
    expect(receivers).toContain('SP7e extra lava reactions → SP12;');
    expect(line('15. **Scope creep.**')).toContain('After SP7e the app is a complete explorer and editor with water.');
    // A bare SP7 is gone from §10's headers, paths and receivers and from §8's risk 15.
    for (const l of [line('Critical path: '), parallel, line('Visible value in every SP: '), receivers, line('15. **Scope creep.**')]) {
      expect(l, `a bare SP7 in ${l.slice(0, 40)}`).not.toMatch(/\bSP7\b/);
    }
    // §2.5's union (MST:245's pin) with the two ids in SUB_PROJECTS' order.
    const union = [...line('type SubProjectId =').matchAll(/'(SP[^']*)'/g)].map((m) => m[1]);
    expect(union).toEqual([...SUB_PROJECTS]);
    expect(union.slice(union.indexOf('SP6b'), union.indexOf('SP8a') + 1)).toEqual(['SP6b', 'SP7a', 'SP7b', 'SP7c', 'SP7d', 'SP7e', 'SP7f', 'SP8a']);
  });

  test('§2.3\'s column record at 256 ints with the generated-fluid and generated-block masks and layers, aux B\'s seedSections; §2.5\'s ColumnWriter names replaceFluid, setGeneratedFluid, setGeneratedBlocks and clearGeneratedFluid (SP7a spec §16 item 4; SP8b1 spec §4.5)', () => {
    const lines = text.split('\n');
    const from = lines.findIndex((l) => l.startsWith('### 2.3 '));
    const to = lines.findIndex((l, i) => i > from && l.startsWith('### 2.4 '));
    expect(from, 'no §2.3').toBeGreaterThanOrEqual(0);
    const block = lines.slice(from, to).join('\n');
    // Moved from the SP6a describe (MST:2185's pin), on the new text; the sizes are the code's.
    expect(block).toContain('**Column record** (256 × int32 = 1,024 B; the 64² torus is about 4.2 MB; amended by SP7a and SP8b1):');
    expect([RECORD_INTS, RECORD_INTS * 4, (COLUMN_TABLE_BYTES / 1e6).toFixed(1)]).toEqual([256, 1024, '4.2']);
    expect(block).toContain('| 13 | the generated-fluid mask (bit sy set when the layer holds section sy; SP7a) |');
    expect(block).toContain('| 208-231 | the generated-fluid layer (24 fluid entries; SP7a):');
    expect([REC_GEN_FLUID_MASK, REC_GEN_FLUID, REC_GEN_FLUID + 23]).toEqual([13, 208, 231]);
    expect(block).toContain('| 15 | the generated-block mask (bit sy set when the layer holds section sy; SP8b1) |');
    expect(block).toContain('| 232-255 | the generated-block layer (24 block entries; SP8b1):');
    expect([REC_GEN_BLOCK_MASK, REC_GEN_BLOCKS, REC_GEN_BLOCKS + 23]).toEqual([15, 232, 255]);
    const auxB = lines.find((l) => l.startsWith('**Aux slot B:**'));
    expect(auxB, 'no **Aux slot B:** line').toBeDefined();
    expect(auxB).toContain(`\`seedSections\` Uint32[1] at ${AUX_B_OFFSETS.seedSections}: bit sy set for a section holding an in-column seed, written by T after its springs step and rescanned by D's settle (amended by SP7a; the SP7a spec §1.7).`);
    // §2.5's interface (checked method by method against api.ts by the SP3b describe's "§2.5 %s names every method").
    const at = text.indexOf('interface ColumnWriter {');
    const writer = text.slice(at, text.indexOf('interface ProtoWriter', at));
    expect(writer).toContain('replaceFluid(sy:number, fluid:Uint8Array): void /* copy-on-write, fluid only: blocks and cave stay shared with the proto; D\'s settle (SP7a) */');
    expect(writer).toContain('setGeneratedFluid(sy:number): void /* the generated-fluid layer\'s entry of sy references the final fluid entry (retained), its mask bit set (SP7a) */');
    expect(writer).toContain('setGeneratedBlocks(sy:number): void /* the generated-block layer\'s entry of sy references the final blocks entry (retained), its mask bit set; after replaceBlocks, with setGeneratedFluid for the same sy (SP8b1) */');
    expect(writer).toContain('clearGeneratedFluid(): void /* releases the 24 entries of both layers through reclamation and clears both masks; D\'s first step (SP7a, SP8b1) */');
  });

  test('§4.4\'s fluid mesh: the corner rule as built, rounded to ninths (SP7a spec §16 item 11)', () => {
    // Item 11's corner half (Task 9); the side strips and lava's drops are Tasks 10 and 11's halves. The rule's exact
    // text, which SP7b's ceiling-full rewords, is pinned in the SP7b describe (SP7b spec §16 item 10; Spec correction 10).
    const at = text.indexOf('**Fluid mesh:**');
    expect(at, 'no **Fluid mesh:** block in §4.4').toBeGreaterThan(text.indexOf('### 4.4 '));
    const block = text.slice(at, text.indexOf('**Vertex = 8 B**', at)).split('\n');
    expect(block[1], 'the corner rule, rounded to ninths').toContain('rounded to ninths as `cornerDrop` = round((1 − h)·9), clamped to 0 … 8.');
    expect(text, 'the pre-SP7a corner sentence is gone').not.toContain('Top corner height is the average of neighbouring levels');
  });

  test('§4.4\'s fluid mesh: the side strips between levels of one fluid and against lava (SP7a spec §16 item 11)', () => {
    // Item 11's strip half (Task 10): "Sides are emitted only against non-fluid neighbours …" gains "… and between voxels
    // of one fluid where the neighbour's surface is lower (a side strip; SP7a)", with water's strip against lava.
    const at = text.indexOf('**Fluid mesh:**');
    expect(at, 'no **Fluid mesh:** block in §4.4').toBeGreaterThan(text.indexOf('### 4.4 '));
    const block = text.slice(at, text.indexOf('**Vertex = 8 B**', at)).split('\n');
    expect(block[2], 'the sides as built').toBe('- Sides are emitted only against non-fluid neighbours that do not occlude them (predicate above), and between voxels of one fluid where the neighbour\'s surface is lower (a side strip; SP7a): its bottom vertices at the neighbour\'s corner drops on the shared edge, its top vertices at the voxel\'s, all four positions at the voxel\'s top. Water draws the same strip against lava where lava\'s corners on the shared edge are lower (each fluid\'s corners count the other as solid); its up face under lava stays, and its down face over lava is drawn unless that lava is drawn full (its top on the shared plane at all four corners).');
    expect(text, 'the pre-SP7a sides sentence is gone').not.toContain('- Sides are emitted only against non-fluid neighbours that do not occlude them (predicate above).\n');
  });

  test('§4.4\'s fluid mesh: lava\'s drops in the solid word\'s `flags` nibble for `LAVA_LAYER` (SP7a spec §16 item 11)', () => {
    // Item 11's lava half (Task 11): lava keeps the opaque pass and the solid word, its corners, strips and split as
    // water's, its four drops in `flags`; water's down face over lava (re-pinned in the strip test above) follows
    // lava's lowered top.
    const at = text.indexOf('**Fluid mesh:**');
    expect(at, 'no **Fluid mesh:** block in §4.4').toBeGreaterThan(text.indexOf('### 4.4 '));
    const block = text.slice(at, text.indexOf('**Vertex = 8 B**', at)).split('\n');
    expect(block[3], 'lava as built').toBe('- Lava (SP7a) stays in the opaque pass with the solid word (`LAVA_LAYER`): its corners, side strips and split follow the rules above for lava (a source at 8/9), and its sides against water run from its bottom to its corners; lava\'s drops in the solid word\'s `flags` nibble for `LAVA_LAYER`, one per vertex, which the terrain vertex shader subtracts (`flags`·8/9 in 1/8-block units) as the water shader subtracts `cornerDrop`.');
    expect(block[4]).toBe('- Still surfaces merge greedily (about 0.06 quads per face).');
    const vertex = text.split('\n').find((l) => l.startsWith('  - opaque/cutout: `layer10'));
    expect(vertex, 'the solid word\'s flags name the lava drop').toBe('  - opaque/cutout: `layer10 | face3 | ao2 | sky4 | block4 | tint3 | flags4 (emissive, waving, randomRotate, upper; for `LAVA_LAYER` the vertex\'s corner drop, SP7a; for the box states emissive is a flame that its face\'s shade does not darken and upper a side half an eighth further along +x or +z, on an underside the two half an eighth along x and z, SP8a, its spec §4.6) | variants2 (variants − 1)`;');
  });

  test('§4.4\'s face visibility: a lowered fluid top is drawn under an occluder, a source drawn full (SP7a spec §6.2; rulings R27 item 3; SP7b\'s ceiling-full)', () => {
    const s44 = text.slice(text.indexOf('### 4.4 '), text.indexOf('**Fluid mesh:**')).split('\n');
    const at = s44.indexOf('- translucent faces against a non-same-fluid neighbour that does not occlude them, except towards ice, which is drawn opaque until SP8d: it draws the face between, and of the fluid\'s faces there only a lowered top stays, unless a leaf holds the fluid (water or lava; amended by SP8b1, its spec §4.4);');
    expect(at, 'the translucent bullet, now followed by the lowered top\'s').toBeGreaterThan(0);
    expect(s44[at + 1]).toBe('- a fluid\'s up face (water\'s and lava\'s) whose top is lowered (below the voxel\'s top at any corner: a source at 8/9, a flowing level; the fluid mesh below) is drawn under an occluder too unless it is a source, which is drawn full (ceiling-full, SP7b), since it never reaches the plane it shares with the block above; a top drawn full (falling) is culled by an occluder as any face; such a lowered top takes its smooth light in its own voxel\'s plane, since the occluder holds none (amended by SP7a, its spec §6.2; rulings R27 item 3).');
  });

  test('§4.6/§4.10\'s water tier as built (SP7a spec §16 item 12)', () => {
    // Item 12's Fancy half (Task 35): `water(tier)` is one program with a `waterTier` uniform; Fancy as built (Fresnel and
    // procedural ripples; the animated texture and vertex waves SP11). The underwater fog half is Task 38's.
    const s46 = text.slice(text.indexOf('### 4.6 '), text.indexOf('### 4.7 '));
    // SP7b's damped facets (its spec §9.4, D13) reword the water(tier) parenthesis: rewritten in place (Spec correction
    // 10); the SP7b describe pins the clause (SP7b spec §16 item 10).
    expect(s46.split('\n')[2], '§4.6\'s material list').toBe('`createMaterialSystem(settings)` returns `terrainOpaque`, `terrainCutout`, `water(tier)` (one program for every tier: a `waterTier` uniform branches, SP7a; at Fancy an up face\'s derivative normal n is damped to `normalize(mix(±up, n, 0.3))`, the up axis on n\'s side, before the ripples and the Fresnel, so a spill rim\'s steep sloped triangles shade like the flat water around them, SP7b, its spec §9.4 and D13), `lava`, `sky`, `clouds`, `lod`, `shadowDepth` and `selection`, plus `setFrameUniforms(frame)`. All are `ShaderMaterial({glslVersion: GLSL3})` and include `batching_pars_vertex` and `batching_vertex`.');
    const s410 = text.slice(text.indexOf('### 4.10 '), text.indexOf('### 4.11 ')).split('\n');
    expect(s410.find((l) => l.startsWith('| Fancy |')), 'the Fancy row as built').toBe('| Fancy | adds Schlick Fresnel (F0 0.02) toward `skyColor(reflect(view, n))`, 2 scrolling procedural ripple-normal octaves (value-noise gradients at λ 4 and 1.7 blocks, no texture; SP7a), on sloped surfaces the normal from `dFdx`/`dFdy` of the world position, alpha 0.6 + 0.3·Fresnel (SP7a); animated texture (SP8a\'s animation frames) → SP11 (amended by SP8a); vertex waves on ungreedy near-camera water (High+; SP11) |');
    expect(s410, 'the one-program paragraph').toContain('Fast and Fancy are one water program (SP7a, its D28): the `waterTier` uniform (0 Fast, 1 Fancy) branches in the fragment shader and `timeSeconds` (the frame\'s clock, wrapped every 3,600 s) scrolls the ripples, so a toggle writes one uniform and relinks nothing.');
    expect(text, 'the pre-SP7a Fancy row is gone').not.toContain('2 scrolling ripple-normal octaves, animated texture, vertex waves');
  });

  test('§4.6\'s underwater and lava fog (SP7a spec §16 item 12)', () => {
    // Item 12's fog half (Task 38): §4.6's Fog paragraph ends with the fluid fog as built (SP7a spec §8, D11): water's
    // and lava's f = 1 − 2^(−8·(d/L)²), their colours, the 0.25 tint and the sky dome at fogEnd.
    const s46 = text.slice(text.indexOf('### 4.6 '), text.indexOf('### 4.7 '));
    const fog = s46.split('\n').find((l) => l.startsWith('**Fog** is spherical'));
    expect(fog, 'no **Fog** paragraph in §4.6').toBeDefined();
    expect(fog!.endsWith(' and is darkened by the eye\'s sky light. When the eye is in a fluid (SP7a, its §8 and D11: `eyeFluid`, from the eye voxel\'s fluid and surface height), the fog switches to f = 1 − 2^(−8·(d/L)²) (less than 1/256 of the colour left at L): in water L = 56 blocks and the colour is Fast water\'s deep colour × the lightmap at the eye\'s sky light; in lava L = 3 blocks and the colour [255, 90, 20] × 0.6. Every fragment, the sky dome\'s included (at d = `fogEnd`), also mixes 0.25 toward that colour (the tint). The X-ray has no fog.'), 'the fluid fog as built').toBe(true);
    expect(text, 'the pre-SP7a underwater sentence is gone').not.toContain('fog switches to exponential (about 48-60 blocks) with a screen tint');
  });

  test('§4.11 and §4.12 name SP7b, SP7c since the SP7b split; the bench route\'s flood is SP7c\'s (SP7a spec §16 item 13)', () => {
    const at = text.indexOf('### 4.11 ');
    const s411to412 = text.slice(at, text.indexOf('### 4.13 ', at));
    expect(s411to412).toContain(`schedules fluid ticks for each edited voxel and its 6 neighbours ${SP7E_ADDS.step2}`);
    expect(s411to412, 'a bare SP7 in §4.11 or §4.12').not.toMatch(/\bSP7\b/);
    const bench = text.split('\n').find((l) => l.startsWith('**Bench route `?bench=<preset>`'));
    // Worded to survive SP7b's LR clause (rulings P5) and SP7c's L15 as built (SP7c spec §16 item 17; rewritten in place).
    expect(bench).toContain('SP6a adds the cave scenario, ');
    expect(bench).toContain('SP7c the flood (L15)');
    expect(bench).not.toContain('SP7b the flood');
    // R5's row and its THRESHOLDS row moved to the SP7b describe at SP7b's R5 checkpoint (its Task 25; the SP7b plan's
    // Spec correction 10).
  });

  test('§3.7\'s caching line (SP7a spec §16 item 6)', () => {
    // Moved from the SP6a describe (which had it from the SP4c describe) and the SP4c describe's clause, on the new text.
    const line = text.split('\n').find((l) => l.startsWith('- Caching on the quart lattice comes with its first consumer'));
    expect(line, 'no caching line in §3.7').toBeDefined();
    expect(line).toContain('(structures, SP9: the aquifer reads the 2D `offset` at its cells\' grid columns, SP7a)');
    expect(line).not.toContain('SP7-SP9');
    // Moved from the SP4c describe, on the new text.
    expect(line).toContain('; spawn and teleport query one point each and need none (SP4c) (amended by SP3b, which caches nothing, SP4c and SP7a).');
  });

  test('§3.8\'s aquifer sentence (SP7a spec §16 item 5)', () => {
    // Moved from the SP6a describe (its §3.8 carving rules), on the new text; "under water" became "under lakes" with
    // the lake roof (Task 15).
    const lines = text.split('\n');
    const from = lines.findIndex((l) => l.startsWith('### 3.8 '));
    const to = lines.findIndex((l, i) => i > from && l.startsWith('### 3.9 '));
    const block = lines.slice(from, to).join('\n');
    expect(block).toContain('Only `CARVABLE` blocks; carvers shrink to nothing under lakes and below `caves.limits.capTop` (from y 172 in floating_islands) (SP6a); structure piece boxes (SP9) shrink them the same way; every tagged (cave) non-solid voxel asks the aquifer in T; untagged air takes the position\'s `surfaceWaterLevel` (SP7a), and at y ≤ 63 a sea source outside a lake\'s or its rim\'s corner (the coast\'s fill, §3.9; SP7f); carving runs before the surface pass, which skins the carved column (SP6a).');
    // The coast's fill joined the sentence, rewritten in place by SP7f (its spec §16 item 1; rulings R33).
    expect(block).toContain('every tagged (cave) non-solid voxel asks the aquifer in T; untagged air takes the position\'s `surfaceWaterLevel` (SP7a)');
    expect(text).not.toContain('each carved voxel asks `aquifer.fluidAt`');
  });

  test('§3.6 and §3.8: the lake roof (SP7a spec §16 item 5)', () => {
    // D24: wetMask is 1 inside a lake mask only, so the wet roof is the lake roof and caves open under the sea and rivers.
    // Moved from the SP6a describe on the new text: §2.4's wetMask sentence, §3.6's closure sentence, the `col` line's
    // parenthesis and §6.4's U2 clause for waterDepth (rulings P13, P14).
    const c = DEFAULTS.caves;
    const s = c.limits.bandSpan, dw = c.limits.waterDepth;
    expect(text).toContain('`wetMask` is 1 inside a lake mask (`lakeMask` 1 with a finite `lakeLevel`) and 0 elsewhere, the sea and rivers included: the finite field the lake roof reads (§3.6) (amended by SP6a and SP7a).');
    expect(text).not.toContain('`wetMask` is 1 where `surfaceWaterLevel` is finite');
    const lines = text.split('\n');
    const roof = lines.find((l) => l.startsWith('- **The lake roof (D7, D19 of the SP6a spec; D24 of the SP7a spec)**'));
    expect(roof, 'no lake roof paragraph in §3.6').toBeDefined();
    expect(roof).toContain(`with ${dw} = \`caves.limits.waterDepth\`, the lake roof's depth. Under a lake caves are closed within ${dw + 4} blocks of the bed, narrow over the ${s} below and are fully open from ${dw + 8 + s}, measured from the terrain's own surface there; under the sea and rivers they are as open as anywhere (SP7a: the aquifer floods them, §3.9); every lake position has wet′ = 1 (the \`wetCover\` scan) (amended by SP7a).`);
    expect(text).not.toContain('covers rivers and seas');
    expect(text).not.toContain('Under a lake, a river or a sea caves are closed');
    const col = lines.find((l) => l.startsWith('- **`col`**'));
    expect(col).toBe('- **`col`** reads finite fields only; SP6a\'s wet roof reads `wetMask` (1 inside a lake mask since SP7a, the lake roof), so no level-field rule is needed (amended by SP6a and SP7a).');
    // §3.8: the carvers' shrink σ_w acts under lakes only.
    const from = lines.findIndex((l) => l.startsWith('### 3.8 '));
    const to = lines.findIndex((l, i) => i > from && l.startsWith('### 3.9 '));
    const block = lines.slice(from, to).join('\n');
    expect(block).toContain('carvers shrink to nothing under lakes and below `caves.limits.capTop`');
    expect(block).toContain('- The shrink under lakes (σ_w) reads the position\'s density top, the lake roof\'s depths (`caves.limits.waterDepth`, `bandSpan`) and its wet′ (SP6a; under lakes only, SP7a)');
    expect(block).not.toContain('under water');
    // §6.4's U2 row: waterDepth is decided on a lake witness (ruling P13).
    const u2 = lines.find((l) => l.startsWith('| U2 |'));
    expect(u2).toContain('the wet roof\'s `caves.limits.waterDepth` on a bounded lake witness (since SP7a\'s lake roof: the column holding an enabled lake cell\'s centre, in a spiral from (0, 0), where a step changes the T column; amended by SP7a), the carver leaves');
    expect(u2).not.toContain('`caves.limits.waterDepth` on the coast class column');
  });

  test('§3.9 as built (SP7a spec §16 item 7)', () => {
    const lines = text.split('\n');
    const from = lines.findIndex((l) => l.startsWith('### 3.9 '));
    const to = lines.findIndex((l, i) => i > from && l.startsWith('### 3.10 '));
    expect(from, 'no §3.9').toBeGreaterThanOrEqual(0);
    const block = lines.slice(from, to).join('\n');
    const q = DEFAULTS.aquifer;
    const t = q.thresholds;
    const m = (v: number): string => (v < 0 ? `−${-v}` : `${v}`);
    // The cells (the plan's Spec correction 3) and the grid-column near-surface rule (D18).
    expect(block).toContain('**Cells.** 16×12×16 cells offset (5,1,5), each with a centre jittered by (0-9, 0-8, 0-9) via `hash3(deriveSeed(seed, \'aquifer.cell\'), i, j, k)`');
    expect(block).toContain(`- Near the surface: if the centre lies at most \`aquifer.surfaceBand\` ${q.surfaceBand} blocks below the 2D \`offset\` at the cell's un-jittered grid column (16i, 16k), or above it, the level is ⌊\`surfaceWaterLevel\`⌋ there`);
    // The ocean factor and the thresholds as DEFAULTS.aquifer holds them.
    expect(block).toContain('interpolated between inland and under-ocean by the ocean factor t = clamp((63 − offset)/8, 0, 1)');
    expect(block).toContain(`  - fully flooded if Nf > ${m(t.fullInland)} inland (> ${m(t.fullOcean)} under ocean): global level 63;`);
    expect(block).toContain(`  - partially flooded if Nf > ${m(t.partialInland)} (> ${m(t.partialOcean)}): \`floor(y/40)·40 + 20 + 3·round(Nspread·10/3)\`;`);
    // Lava with aquifer.lavaLevel.
    expect(block).toContain(`- **Lava:** a partially flooded cell whose level ≤ \`aquifer.lavaMaxLevel\` ${m(q.lavaMaxLevel)} and \`|Nlava| >\` \`aquifer.lavaThreshold\` ${q.lavaThreshold} becomes lava, with Nlava sampled once per 64×40×64 block. Any tagged non-solid voxel below \`aquifer.lavaLevel\` ${m(q.lavaLevel)} that no cell fills is lava`);
    expect(block).not.toContain('Everything below y −54 is lava.');
    // The untagged-air rule (D19) and the cave voxels' (D17).
    expect(block).toContain('Untagged air (the sky, overhangs, the gap under a floating island) takes water iff y ≤ ⌊`surfaceWaterLevel`⌋ at the position.');
    expect(block).toContain('every tagged (cave) non-solid voxel asks the aquifer in T, after the cave-biome step and before the surface pass');
    // Barriers as rock with cleared tags.
    expect(block).toContain(`**Barriers.** When the two nearest centres have different statuses and \`d2 − d1 <\` \`aquifer.barrierBand\` ${q.barrierBand}, MC's pressure formula plus the barrier noise (\`aquifer.noises.barrier\`) decides; a positive result places a barrier: the voxel becomes solid, its tag and nibble cleared`);
    // The abyss (moved from the SP6b describe: "lava may appear there (SP7)" and the 0.1 depth margin).
    const abyss = lines.find((l) => l.startsWith('**Abyss.**'));
    expect(abyss, 'no **Abyss.** paragraph in §3.9').toBeDefined();
    expect(abyss).toContain('aquifer water is disabled in the abyss and becomes barrier rock in a margin around it on every side (the depth margin 0.1 and a lateral margin); lava is not affected.');
    expect(abyss).toContain(`E′ ≤ eMax + \`aquifer.abyssMargin\` ${q.abyssMargin}, C′ > cMin − ${q.abyssMargin} and depth > depthMin − 0.1`);
    expect(abyss).not.toContain('lava may appear there (SP7)');
    expect(abyss).not.toContain('Aquifers are disabled where');
    // Water may fall into the abyss; the abyss generates none (rulings R23, Task 27n).
    expect(abyss).toContain('so aquifer water never touches abyss air; the Abyss generates no water (a spring\'s stream or a lake\'s spill that reaches its air falls into it under the settle\'s ordinary rules, the SP7a spec\'s rulings R23) and is lit by lava alone (amended by SP6b and SP7a).');
    // The fast path.
    expect(block).toContain('A tagged voxel more than 4 blocks above that level (beyond the pressure\'s reach), with no lava cell among them and not below `aquifer.lavaLevel`, is air without a distance computation (amended by SP7a).');
    // The Borders paragraph is pinned by its own test (item 7's Borders part, the settle in D).
    // The parameters equal DEFAULTS.aquifer.
    const n = q.noises;
    expect([n.floodedness, n.spread, n.lava, n.barrier].map((d) => [d.octaves, d.yScale])).toEqual([[1, 1], [1, 1], [1, 1], [1, 1]]);
    expect(lines).toContain(`**Parameters** (the \`aquifer\` group, Terrain scope; SP7a): \`aquifer.enabled\` ${q.enabled}; \`surfaceBand\` ${q.surfaceBand}; \`thresholds.{fullInland ${m(t.fullInland)}, fullOcean ${m(t.fullOcean)}, partialInland ${m(t.partialInland)}, partialOcean ${m(t.partialOcean)}}\`; \`lavaMaxLevel\` ${m(q.lavaMaxLevel)}; \`lavaThreshold\` ${q.lavaThreshold}; \`lavaLevel\` ${m(q.lavaLevel)}; \`barrierBand\` ${q.barrierBand}; \`abyssMargin\` ${q.abyssMargin}; \`noises.{floodedness λ ${n.floodedness.wavelength}, spread λ ${n.spread.wavelength}, lava λ ${n.lava.wavelength}, barrier λ ${n.barrier.wavelength}}\`, 3D, one octave each.`);
    expect(SCHEMA.leaves.filter((l) => l.path.startsWith('aquifer.')).length).toBe(15);
  });

  test('§6.4\'s U2 row as built (SP7a spec §16 item 16)', () => {
    // The schema's count, moved from the SP6b describe: 193 and the 15 aquifer leaves (Task 13), 208; the springs add 5
    // (Tasks 19-21): 210 with springs.water.* (Task 19; no minY, its Spec correction), 211 with springs.island.* (Task 20;
    // no minFall, its Spec correction), 213 with springs.lava.* (Task 21). U2's full-tier audit (Task 30) words the row as
    // built: one SP7a clause in place of the four the leaf groups appended, with the witnesses the plan's leaf table names
    // (the bottom-lava gully below `aquifer.lavaLevel`, −50 since Task 27n, rulings R23).
    const u2 = text.split('\n').find((l) => l.startsWith('| U2 |'));
    expect(u2, 'no U2 row in §6.4').toBeDefined();
    // SP8b1's ores.* and lavaLakes.* leaves are not SP7a's: its clause keeps the count without them.
    const n = SCHEMA.leaves.filter((l) => l.meta.stage !== undefined && ['climate', 'shape', 'biome2d', 'terrain'].includes(l.meta.stage) && !/^(ores|lavaLakes)\./.test(l.path)).length;
    expect(n).toBe(213);
    expect(u2).toContain(`; U2 covers 193 leaves (amended by SP6b); SP7a: the aquifer.* leaves are decided on the class columns, the cave columns first, else on bounded aquifer witnesses (stream columns with cave air under land and sea, a deep cell, a gully below \`aquifer.lavaLevel\`, an abyss margin), the springs.* leaves on mountain, island and abyss witnesses; U2 covers ${n} leaves (amended by SP7a); SP8b1: the ores.* leaves and \`lavaLakes.amount\` are decided on the class columns, else on a bounded witness of their own (\`featureWitness\`); U2 covers ${n + SCHEMA.leaves.filter((l) => /^(ores|lavaLakes)\./.test(l.path)).length} leaves (amended by SP8b1) |`);
    // The leaf groups' interim counts are gone from the row.
    for (const k of [208, 210, 211]) expect(u2).not.toContain(`U2 covers ${k} leaves`);
    expect(u2!.split('(amended by SP7a)').length - 1, 'one SP7a clause').toBe(1);
  });

  test('the terrain stage 8 and GENERATOR_VERSION 12 (SP7a §15.3; SP7f spec §16 item 5; SP8b1 spec §4.11)', () => {
    // A code-only test (rulings P25): the checks of the SP6b describe's rule 4 "As built" paragraph moved here; Task 29
    // (§16 item 8) adds the "As built by SP7a" paragraph and pins its text beside it (the next test). SP7a's terrain 6
    // and `GENERATOR_VERSION` 10 became 7 and 11 in SP7f's one push (the SP7f spec §6.7, §16 item 5), then 8 and 12 in SP8b1's (its spec §4.11).
    expect(STAGES.find((st) => st.id === 'terrain')!.version).toBe(8);
    expect(STAGES.find((st) => st.id === 'terrain')!.params).toEqual(['density', 'surface', 'caves', 'aquifer', 'springs', 'ores', 'lavaLakes']);
    expect(GENERATOR_VERSION).toBe(12);
  });

  test('§3.11 rule 4 as built (SP7a spec §16 item 8)', () => {
    const lines = text.split('\n');
    // Rule 4's line: the under-water branches as built (moved from the SP6b describe, which pinned "SP7, with aquifers").
    const rule4 = lines.find((l) => l.startsWith('4. Lower runs use cave-biome floor and ceiling rules'));
    expect(rule4, 'no rule 4 line in §3.11').toBeDefined();
    expect(rule4).not.toContain('SP7, with aquifers');
    expect(rule4).toContain('otherwise stone or deepslate (rule 2) (amended by SP6b); under cave water (`not(water{offset 0, runTop true})`: the aquifer\'s water directly above the run\'s top) lush floors clay two deep and plain and dripstone floors gravel one deep, two branches after the abyss\'s and before the lush floor\'s (`root.rules[2].rules[1]` and `[2]`), the abyss holding no aquifer water and no such branch; a floor under the settle\'s water (D) keeps its dry skin, since the rules run in T (amended by SP7a, its spec §5, D12).');
    // The code holds the branches where the line says.
    const rule4Tree = (DEFAULT_SURFACE_RULES as unknown as { rules: Array<{ rules: Array<{ if: { kind: string; biomes?: string[] }; then: { if: { kind: string } } }> }> }).rules[2]!;
    expect(rule4Tree.rules.slice(1, 3).map((b) => [b.if.kind, b.if.biomes, b.then.if.kind])).toEqual([['caveBiome', ['lush'], 'not'], ['caveBiome', ['plain', 'dripstone'], 'not']]);
    // The "As built by SP7a" paragraph, after SP6b's and before §3.12.
    const from = lines.findIndex((l) => l.startsWith('**As built by SP7a** (amended by SP7a'));
    const to = lines.findIndex((l, i) => i > from && l.startsWith('### 3.12 '));
    expect(from, 'no **As built by SP7a** paragraph').toBeGreaterThan(lines.findIndex((l) => l.startsWith('**As built by SP6b** (amended by SP6b')));
    const asBuilt = lines.slice(from, to).join('\n');
    expect(asBuilt).toContain(`The \`terrain\` stage is version ${STAGES.find((st) => st.id === 'terrain')!.version} with \`params: ['density', 'surface', 'caves', 'aquifer', 'springs', 'ores', 'lavaLakes']\`; \`GENERATOR_VERSION\` ${GENERATOR_VERSION}.`);
    // SP7a's terrain 6 and `GENERATOR_VERSION` 10 became 7 and 11, rewritten in place by SP7f (its spec §16 item 5), then 8 and 12 by SP8b1.
    expect(asBuilt).toContain('The `terrain` stage is version 8 with `params: [\'density\', \'surface\', \'caves\', \'aquifer\', \'springs\', \'ores\', \'lavaLakes\']`; `GENERATOR_VERSION` 12. SP7a built terrain 6 and `GENERATOR_VERSION` 10;');
    expect(asBuilt).toContain('- **Fast path.** A water-gated class: a floor-bounded leaf whose path holds a `water` under an odd number of `not`s');
    expect(asBuilt).toContain('so a dry cave run takes its band state without evaluation as before (SP6b\'s biome-gated skip kept)');
    expect(asBuilt).toContain('(the default tree 223 nodes, 3,733,504); `RULES_COLUMN_COST_MAX` unchanged.');
    expect(asBuilt).toContain('- **Saved worlds.** Schema 6\'s migration maps the GV9 built-in surface trees to today\'s');
  });

  test('§1\'s metrics entry and "Banned APIs" name sp7aGoldens.ts (the sp7a.* goldens), which exists (SP7a spec §16 item 19)', () => {
    const entry = layoutEntry(/^\s+metrics\/\*\.ts\s/);
    expect(entry).toContain('SP6b: sp6bGoldens.ts, the sp6b.* goldens; SP7a: sp7aGoldens.ts, the sp7a.* goldens;');
    expect(existsSync(`${ROOT_DIR}src/metrics/sp7aGoldens.ts`), 'src/metrics/sp7aGoldens.ts does not exist').toBe(true);
    expect(DET_FILES.has('metrics/sp7aGoldens.ts')).toBe(true);
    const line = text.split('\n').find((l) => l.includes('(`DET_FILES` in `test/arch/rules/banned.ts`:'));
    expect(line).toContain('`metrics/sp7aGoldens.ts`');
    expect(line).toContain('and the SP6b goldens, `metrics/sp6bGoldens.ts`, and the SP7a goldens, `metrics/sp7aGoldens.ts`,');
    // The list's end and its "amended by" moved to 'master spec amendments (SP7e §11)'.
  });

  test('§2.2\'s bit 6 (SP7a spec §16 item 4)', () => {
    expect(text.split('\n')).toContain('| 6 | `unsettled` (a truncated generation front): never set in the proto; in the final set only on truncated fronts and water/lava contacts (SP7a)' + SP7E_ADDS.bit6 + ' |');
  });

  test('§3.9\'s Borders paragraph (SP7a spec §16 item 7)', () => {
    const borders = text.split('\n').filter((l) => l.startsWith('**Borders.**'));
    // The 5 × 5 and the edge rule's sentence appended by SP7f (its spec §16 item 1).
    expect(borders).toEqual(['**Borders.** T records the sections holding in-column seeds in aux B; D adds the cross-column seeds (3.14; amended by SP7a, the SP7a spec §1.7, §4.2). No voxel is flagged: the proto carries no bit 6. D settles each column over the 5 × 5 columns of protos around it with the edge rule (3.14; SP7f): the aquifer\'s water reaches a column from two columns out, never from a guess past that window.']);
  });

  test('§3.12\'s springs (SP7a spec §16 item 9)', () => {
    const lines = text.split('\n');
    // SP8b1 places the lava lakes in T too (its spec §2.3): its own describe pins their clause, the steps and D's step 1.
    expect(lines.filter((l) => l.startsWith('- springs (water in mountain faces, island edges, lava in the abyss) are placed by T (SP7a, the SP7a spec §3) and reach settle as proto sources (amended by SP7a);'))).toHaveLength(1);
    expect(text).not.toContain('springs and lava lakes are fluid-producing features (3.14)');
    const steps = lines.find((l) => l.startsWith('**Steps:** raw_generation'));
    expect(steps).toContain('T places the rest after its surface pass, in this order: fluid_springs (SP7a), ');
    const from = lines.indexOf('**Order inside D:**');
    expect(lines[from + 1]).toContain('T places the springs (SP7a)');
    // The springs are T's: its params hash the springs group (Terrain scope, D21).
    expect(STAGES.find((st) => st.id === 'terrain')!.params).toContain('springs');
  });

  test('§1\'s gen/fluids entry (SP7a spec §16 item 19)', () => {
    const entry = layoutEntry(/^\s+fluids\//);
    // SP7b appends its reveal module (the SP7b spec §16 item 17, an `SP7B_MODULES` row; rewritten in place, the SP7b
    // plan's Spec correction 10).
    expect(entry.trim()).toBe('fluids/aquifer.ts springs.ts settle.ts solidAt.ts (SP7a) reveal.ts (SP7b) lavaLakes.ts (SP8b1)');
    for (const f of ['aquifer', 'springs', 'settle', 'solidAt']) expect(existsSync(`${ROOT_DIR}src/gen/fluids/${f}.ts`), f).toBe(true);
  });

  test('§3.12\'s D order (SP7a spec §16 item 9)', () => {
    const lines = text.split('\n');
    const from = lines.indexOf('**Order inside D:**');
    expect(from, 'no **Order inside D:**').toBeGreaterThanOrEqual(0);
    expect(lines[from + 2]!.startsWith('2. Settle (3.14) in rounds with the contacts: '), 'step 2 (in rounds since SP8b1)').toBe(true);
    expect(lines[from + 5]).toBe('5. Overlay K\'s diff (absolute states).');
    expect(lines[from + 8]).toBe('SP7a: step 2 settle; step 5 overlays on settled output (a section the settle changed is rebuilt from its settled fluid, which the generated-fluid layer keeps as the column\'s generated value; step 6 reads the final blocks and fluid, so WORLD_SURFACE and MOTION_BLOCKING count the waterfalls; amended by SP7a, the SP7a spec §4.2).');
    // SP7a's decorate 2 became 3 in SP7f's one push (the SP7f spec §6.7, §16 item 5) and 4 in SP8b1's (its spec §4.11).
    expect(STAGES.find((st) => st.id === 'decorate')!.version).toBe(4);
  });

  test('§3.14, §3.16 and §9\'s settle as built (SP7a spec §16 item 10)', () => {
    const lines = text.split('\n');
    const from = lines.findIndex((l) => l.startsWith('### 3.14 '));
    const to = lines.findIndex((l, i) => i > from && l.startsWith('### 3.15 '));
    expect(from, 'no §3.14').toBeGreaterThanOrEqual(0);
    const block = lines.slice(from, to).join('\n');
    // The 5 × 5 window, no distance limit and the edge rule, rewritten in place by SP7f (its spec §16 item 1).
    expect(block).toContain('**Input:** the 5 × 5 proto fluid (the 3×3 before SP7f; `SETTLE_RADIUS` 2, its spec §6.2) (T places the springs and the lava lakes, which reach settle as proto sources; SP7a, SP8b1).');
    // The rules as `fluidRules.ts` applies them (`nextLevel`, `nearestDropDirsFor`, `ruleOffers`' new sources; Task 52f).
    expect(block).toContain('- horizontal spread adds 1 level per block for water (levels 0-7) and 2 for lava (levels 0, 2, 4, 6) (amended by SP7a);\n- flow goes toward the nearest drop within 4 (water) or 2 (lava), the search skipping the fluid\'s own proto sources (amended by SP7a);\n- a new source forms for water only, on a passable dry side between ≥ 2 horizontal proto water sources, over a solid block or a proto water source; lava forms no source (amended by SP7a).');
    expect(block).not.toContain('adds level+1 per step');
    // The radius argument, the caps, the least fixed point, FLUID_MODE, the two fixed points and the abyss.
    expect(block).toContain('Every fluid-deciding read is the proto\'s, never another front\'s result.');
    expect(block).toContain('**No distance limit** (SP7f): a voxel\'s level comes from the best offer of its feeders alone;');
    expect(block).not.toContain('A front stops at **12 (water) and 14 (lava)**');
    expect(block).not.toContain('cap + search ≤ 16 blocks of it (12 + 4 for water, 14 + 2 for lava)');
    expect(block).toContain('the settled world is their least fixed point from the proto, whatever the processing order');
    expect(block).toContain('Every non-AIR state\'s `FLUID_MODE` is read from the table');
    expect(block).toContain('merged per voxel with lava winning (a contact, kept `unsettled` for SP7e\'s reactions; since SP8b1 D turns each to rock');
    expect(block).toContain('A water front enters abyss air as any other (no abyss stop; the SP7a spec\'s rulings R23).');
    expect(block).not.toContain('A water front never enters a voxel whose cave nibble is the abyss.');
    expect(block).not.toContain('**stops at 16**');
    // The seeds and the budget as a target.
    expect(block).toContain('**Seeds** (SP7a): T records the sections holding in-column seeds in aux B (`seedSections`;');
    expect(block).toContain('D rescans those sections and adds the cross-column seeds of the 12 boundaries between the 3×3\'s columns (the 40 between the 5 × 5\'s since SP7f, the far-seed skip gone; amended by SP7f).');
    expect(block).toContain('**Budget:** 20k voxel visits per job as a target, with the visits recorded on the D bench row; never a visit cap');
    expect(lines).toContain('| settle | 5 × 5 proto (with springs) | 5 × 5 proto, and T\'s point functions past it (the edge rule) | own final + the generated-fluid layer | every fluid-deciding read from the proto or T\'s point functions, both pure; no stream followed outside the 5 × 5 (amended by SP7a, SP7f) |');
    expect(lines).toContain('| settle | 5 × 5 with no distance cap and the edge rule (amended by SP7a, SP7f) | own column (water walls); 2-cycle CA (not exact); a whole-region settle (no bound on what a column reads) |');
    // The caps 12 and 14 left the code and the text with SP7f; the searches stand.
    expect([FLUID_SEARCH_WATER, FLUID_SEARCH_LAVA]).toEqual([4, 2]);
  });

  test('the Region cache paragraph names format 5: the final fluid and the generated-fluid layer (rulings P1)', () => {
    const line = text.split('\n').find((l) => l.startsWith('**Region cache** (`cache.ts`)'));
    expect(line).toContain('Format 5 adds the final fluid and the generated-fluid layer of the sections D\'s settle changed (amended by SP7a).');
  });

  test('§6.4\'s DT2 row: probeBulk with barriers and aquiferProbe (SP7a spec §16 item 16)', () => {
    const dt2 = text.split('\n').find((l) => l.startsWith('| DT2 |'));
    expect(dt2, 'no DT2 row in §6.4').toBeDefined();
    expect(dt2).toContain('(amended by SP6b). SP7a: `probeBulk` compares the stored solidity with `terrainSolidAt` (the density probe\'s solidity, or a tagged voxel the aquifer makes a barrier) and `tagProbe` reads 0 where `barrierAt` holds (barriers clear the tag); `aquiferProbe` counts the checked voxels T left non-solid, tagged and untagged, whose stored proto fluid byte ≠ `fluidAt` (both of T\'s fluid rules are point functions; spring voxels excluded) (amended by SP7a) |');
    expect(THRESHOLDS.DT2?.aquiferProbe).toEqual({ max: 0, activeFrom: 'SP7a' });
  });

  test('§6.4\'s DT1 row: settleReference and settleIsolated (SP7a spec §16 item 16)', () => {
    const dt1 = text.split('\n').find((l) => l.startsWith('| DT1 |'));
    expect(dt1, 'no DT1 row in §6.4').toBeDefined();
    expect(dt1).toContain('(`DT1.light`) (amended by SP4a). SP7a: `settleReference` counts the voxels of the interior 6 × 6 columns of three 10 × 10-chunk settle windows (a coast with its spills and a flooded cave border, a water/lava contact, a stream over a pool the settle made) whose final fluid, each column decorated from its own 3 × 3, ≠ the global settle reference over the window\'s T (`harness/refs.ts`\' `referenceSettle`: the same `fluidRules.ts`, no window); `settleIsolated` counts a column decorated alone whose final fluid ≠ the window\'s; `DT1.light` re-asserted on the first settle window (amended by SP7a)');
    // The row's bound after SP7c's clause (the SP7c spec §16 item 9, pinned in the SP7c describe).
    expect(dt1!.endsWith(' | exact |')).toBe(true);
    expect(THRESHOLDS.DT1?.settleReference).toEqual({ max: 0, activeFrom: 'SP7a' });
    expect(THRESHOLDS.DT1?.settleIsolated).toEqual({ max: 0, activeFrom: 'SP7a' });
  });

  test('§6.4\'s A1, A3 and A4 rows after the settle reference, at their bounds (SP7a spec §16 item 16)', () => {
    const row = (id: string): string => {
      const r = text.split('\n').find((l) => l.startsWith(`| ${id} |`));
      expect(r, `no ${id} row in §6.4`).toBeDefined();
      return r!;
    };
    expect(row('A1')).toBe('| A1 | dry share of cave air below y 63 not connected to sea or rivers. SP7a: `dryShare`, over the caves regions\' interiors (2 chunks in from the edge) read after the global settle reference over each region\'s T (`harness/refs.ts`\' `referenceSettle`), per group, the worst group\'s: among the tagged non-solid voxels at y ≤ 62 not connected (3D, through tagged non-solid voxels and fluid voxels, all at y ≤ 62: untagged air never links two caves) to sky-open water at positions whose `surfaceWaterLevel` is 63 (sea or river; read from the proto by D19\'s rule: untagged water at y 63 and none at y 64), the share with no fluid after settle; recorded on T alone and per region; gated from SP7a\'s tuning on every tier (amended by SP7a) | ≥ 40% |');
    expect(row('A3')).toBe('| A3 | 32×32-column harness regions with lava below −54 / aquifer lava above −10 / lava with support / regions where lava touches sky-connected cave air. SP7a: over the caves regions\' interiors after the settle reference, per group: `lavaBelow54`, the share of the tagged voxels at y < `aquifer.lavaLevel` (the layer the floor rule fills; the SP7a spec\'s rulings R23) holding lava, pooled, its population recorded beside it (an empty population reads NaN, recorded as vacuous, not a miss; D31) / `aquiferLavaAbove10`, lava from aquifer cells above y −10 (the proto\'s tagged lava; springs are untagged), 0 by construction, gated from SP7a / `lavaSupported`, the lava voxels with a solid or lava voxel below (falling lava counts as supported) / `lavaSkyRegions`, the regions where lava touches C2\'s sky-connected cave air; the three gated from SP7a\'s tuning on every tier (amended by SP7a) | ≥ 50% / 0 / ≥ 99% / ≥ 25% |');
    expect(row('A4')).toBe('| A4 | aquifer water bodies per 32×32-column harness region. SP7a: `aquiferBodies`, the 3D components of water voxels after the settle reference with a voxel of the region\'s interior below its position\'s pre-cave top and no sky-open (untagged) proto water, per region, the fewest; gated from SP7a\'s tuning on every tier (amended by SP7a) | ≥ 1 |');
    // Cross-checked against THRESHOLDS: the bound columns, gated from SP7a on every tier (the construction part from
    // Task 22, the others from the tuning, Task 31).
    expect(THRESHOLDS.A1).toEqual({ dryShare: { min: 0.4, activeFrom: 'SP7a' } });
    expect(THRESHOLDS.A3).toEqual({
      aquiferLavaAbove10: { max: 0, activeFrom: 'SP7a' }, lavaBelow54: { min: 0.5, activeFrom: 'SP7a' },
      lavaSupported: { min: 0.99, activeFrom: 'SP7a' }, lavaSkyRegions: { min: 0.25, activeFrom: 'SP7a' },
    });
    expect(THRESHOLDS.A4).toEqual({ aquiferBodies: { min: 1, activeFrom: 'SP7a' } });
  });

  test('§6.4\'s A2 row after the settle reference, at its bounds (SP7a spec §16 item 16)', () => {
    const a2 = text.split('\n').find((l) => l.startsWith('| A2 |'));
    expect(a2, 'no A2 row in §6.4').toBeDefined();
    // Rewritten in place by SP7c (Task 47m, rulings R20): "both gated" names its two SP7a parts, the parenthesis SP7c.
    // Rewritten in place by SP7d (Task 25): `farSeaCaveShare` gated 0 and its bound, the parenthesis SP7d (the SP7d spec
    // §14 item 7). Rewritten in place by SP7f: `flowClass` and its bound, the parenthesis SP7f (its spec §16 item 3).
    expect(a2).toBe('| A2 | fluid voxels unsupported below or sideways after settle, **counting unsettled** / unsettled share. SP7a: over the caves regions\' interiors after the global settle reference, per group: `unsupported`, the fluid voxels the settle\'s rules (`fluidRules.ts`\' `ruleOffers`) would change in one application (a level a feeder would lower, a missing fall, a spread into a passable voxel), counting unsettled ones, over all fluid voxels / `unsettled`, the unsettled share (bit 6 outside the water/lava contacts); recorded by origin (sky-open, aquifer, spring: `harness/refs.ts`\' `referenceSettleOrigins`) and per km², the contacts apart (`A2.contacts`, SP7e\'s reactions); SP7c: `permanenceMismatch`, the runtime water classes against a harness reference per class, gated 0 for spring, sea, river and tagged (cave) water with the flow classes recorded; `connectSearchAtBound` and `farSeaCaveShare` recorded over the caves regions; `classifyParked` recorded in DT1\'s run; `unsupported` and `unsettled` gated from SP7a\'s tuning on every tier; SP7d: `farSeaCaveShare` gated 0 on quick caves (0 by construction under R-A′); SP7f (its spec §8.2): `flowClass`, the permanent generated flow the runtime reads as finite, gated 0 on every tier; `unsupported` and `unsettled` kept, though with no limit they have nothing left to read (C7\'s seam parts and `F1.restState` do their work)' + SP7E_ADDS.a2 + ' (amended by SP7a, SP7c, SP7d, SP7f, SP7e)' + SP8B1_A2 + ' | ≤ 0.1% / ≤ 0.1% of fluid voxels; the four permanence parts 0; `farSeaCaveShare` 0; `flowClass` 0; `permanenceLava` 0 (quick, full); `contacts` 0 (quick, full) |');
    // Cross-checked against THRESHOLDS: gated from the tuning (Task 31) on every tier (SP7c's permanence parts beside
    // them, pinned in the SP7c describe).
    expect(THRESHOLDS.A2).toMatchObject({ unsupported: { max: 0.001, activeFrom: 'SP7a' }, unsettled: { max: 0.001, activeFrom: 'SP7a' } });
  });

  test('§6.4\'s A5 row at the tuning, and its F1-F3 rows for SP7b, SP7c since the SP7b split (SP7a spec §16 item 16)', () => {
    const row = (id: string): string => {
      const r = text.split('\n').find((l) => l.startsWith(`| ${id} |`));
      expect(r, `no ${id} row in §6.4`).toBeDefined();
      return r!;
    };
    // SP7f's springs and `springsTruncated` appended, rewritten in place by SP7f (its spec §16 item 3).
    expect(row('A5')).toBe('| A5 | springs and falls: visible waterfalls per km² of steep land / lava falls per 100,000 abyss cave-air voxels / island falls per km² of island area / springs on chunk borders over springs ÷ 60/256 / aquifer water voxels of the abyss nibble / water springs with a truncated front over water springs. SP7a: over the caves regions\' interiors after the global settle reference, per group over the group\'s own regions of each part: `waterfalls` on a fixed default-profile sample of seed \'42\' holding steep land, not the regions (the lattice chunks (4a, 4b), a, b in −240 … 239, whose column sample holds steep land; the SP7a spec\'s rulings R20 correction; a visible fall a water spring\'s outlet with no block above it and a straight fall ≥ 8; steep land a position whose column sample reads `steep` ≥ 1.2 and `offset` ≥ 80) / `lavaFalls` the biome region\'s and every region\'s with ≥ 50,000 abyss cave-air voxels (a fall ≥ 4) / `islandFalls` floating_islands\' (island area the positions holding a solid run whose bottom ≥ 181) / `borderRatio` every region\'s / `abyssWater` 0 by construction (the proto\'s water there; the settle\'s, which may fall into the abyss since the SP7a spec\'s rulings R23, recorded as `waterIntoAbyss`), gated from SP7a / `springsTruncated` the default group\'s and the presets group\'s amplified region (a spring\'s voxels by its lone front, truncated when one carries bit 6 outside the water/lava contact set, as A2\'s unsettled); from SP7a\'s tuning `waterfalls`, `islandFalls` and `springsTruncated` (in the presets group, whose amplified region holds the water springs; the default group\'s regions hold none) gated on quick and full; `lavaFalls` at the user\'s ≥ 0.6 in the presets and biomes groups (those holding its sample) on every tier, and `borderRatio` only in a group holding ≥ 50 springs (the presets group, on full; the user\'s sample-size rule, the bound unchanged), the SP7a spec\'s rulings R24; recorded beside them `clarkEvans` of the visible falls, `waterIntoAbyss`, `abyssWaterFace`, `adjacentSprings` (added by SP7a); SP7f (its spec §6.4, §8.2): a spring is placed only when its lone run, settled with no cap, stays inside its 3 × 3 less one block and no column receives more than 700 voxels from its own column\'s springs (a water spring also by SP7a\'s prediction, kept as a density rule), and `springsTruncated` counts the springs of the three kinds whose lone run leaves their 3 × 3, over those springs (a run no longer sets bit 6), its bound unchanged (amended by SP7f) | 25-100 (the user\'s 50) / ≥ 0.6, the user\'s (SP7a) / ≥ 2 / 0.8-1.25 / 0 / 0, the user\'s (SP7a) |');
    // The A5 row sits after A4's.
    const lines = text.split('\n');
    expect(lines.findIndex((l) => l.startsWith('| A5 |'))).toBe(lines.findIndex((l) => l.startsWith('| A4 |')) + 1);
    // Cross-checked against THRESHOLDS: `abyssWater` gated from Task 24, three parts from the tuning (Task 31) on quick and
    // full; `lavaFalls` and `borderRatio` from the user's round-2 decisions (Task 31c, rulings R24): `lavaFalls` every
    // tier, `borderRatio` on full (the presets group's 78 springs, the only group holding ≥ 50).
    expect(THRESHOLDS.A5).toEqual({
      abyssWater: { max: 0, activeFrom: 'SP7a' },
      waterfalls: { min: 25, max: 100, activeFrom: 'SP7a', tiers: ['quick', 'full'] },
      islandFalls: { min: 2, activeFrom: 'SP7a', tiers: ['quick', 'full'] },
      springsTruncated: { max: 0, activeFrom: 'SP7a', tiers: ['quick', 'full'] },
      lavaFalls: { min: 0.6, activeFrom: 'SP7a' },
      borderRatio: { min: 0.8, max: 1.25, activeFrom: 'SP7a', tiers: ['full'] },
    });
    // F1-F3: SP7b's, their rows recorded as inactive in SP7a with the master's bounds; SP7c's since the SP7b split (the
    // SP7b spec §15.1, §16 item 6). Their text as SP7c amends it (the SP7c spec §16 item 9, switch-ons S1 and S2) is
    // pinned in the SP7c describe; here, each row's parenthesis and first words.
    // F2's scenario and F2's and F3's parentheses rewritten in place by SP7d (Task 25; the SP7d spec §14 item 7).
    const SP7C = ' (SP7c: `THRESHOLDS` rows from SP7a, inactive until SP7c starts; amended by SP7a, SP7b, SP7c';
    expect(row('F1').startsWith('| F1 | fluid rules: a lone permanent source converges to a radius-7 diamond')).toBe(true);
    expect(row('F2').startsWith('| F2 | worst-case flood (SP7d, approval II: the heavier, by updates to rest, of a maximal water paste')).toBe(true);
    expect(row('F3').startsWith('| F3 | D18: a region with no pending ticks loaded with the sim running 2000 ticks and no edits')).toBe(true);
    // F1's gained "SP7f" with `restState` (the SP7f spec §16 item 3), rewritten in place.
    expect(row('F1'), 'F1\'s parenthesis').toContain(`${SP7C}, SP7f, SP7e) | `);
    for (const [id, end] of [['F2', ''], ['F3', ', SP7e']] as const) expect(row(id), `${id}'s parenthesis`).toContain(`${SP7C}, SP7d${end}) | `);
    // Parked at 'SP7e' by SP7c's first commit (the SP7c spec §15.1, approval III), each back to 'SP7c' with its metric
    // (switch-ons S1 and S2).
    // The parts of SP7f and SP7e are their own (`LATER_F_PARTS`).
    const max = (id: 'F1' | 'F2' | 'F3'): Record<string, number | undefined> => Object.fromEntries(Object.entries(THRESHOLDS[id] ?? {}).filter(([k]) => !LATER_F_PARTS.has(k)).map(([k, t]) => {
      expect(t.activeFrom, `${id}.${k}`).toBe('SP7c');
      return [k, t.max];
    }));
    // F1 gains `volumeDrift`, `returnMismatch` and `restTicks` (the SP7c spec's approval I; its own describe's pin).
    const f1 = max('F1');
    expect({ convergeTicks: f1.convergeTicks, tickLogDiffs: f1.tickLogDiffs }).toEqual({ convergeTicks: 40, tickLogDiffs: 0 });
    // F2's `diffBytesPerVoxel` 5.25: the user's LOOSEN of 2026-12-08 (the SP7c spec's rulings R32, D35).
    expect(max('F2')).toEqual({ updatesOverCap: 0, diffBytesPerVoxel: 5.25, remeshHz: 10, tickP95Ms: 4 });
    expect(max('F3')).toEqual({ idleTicks: 0, idleDiffEntries: 0, idleUnsettledChanged: 0, ticksOutsideFront: 0 });
  });

  test('§6.4\'s C7 row: `waterWall` read after settle over truncated fronts, no abyss stop, recorded in SP7a (SP7a spec §16 item 16; rulings R23, R24)', () => {
    const c7 = text.split('\n').find((l) => l.startsWith('| C7 |'));
    expect(c7, 'no C7 row in §6.4').toBeDefined();
    expect(c7).toContain('/ `waterWall`, water voxels horizontally adjacent to tagged air, per km² (default and archipelago), read after settle, over truncated fronts with a dry target (no abyss stop, the SP7a spec\'s rulings R23) (SP7a: the settle reference\'s fluid on the caves regions\' interiors, falls and spill rims excluded; SP6a\'s count recorded as `waterWallAny`; recorded, not gated, in SP7a, SP7f owning its final definition and bound (→ SP7f), the SP7a spec\'s rulings R24, the user\'s);');
    // SP7f's owner since the SP7d split, rewritten in place by SP7d (Task 25; the SP7d spec §14 item 7). The bound
    // stays 3.3; the row is SP7b's (Task 31c: the user's LOOSEN, rulings R24 item 1), so SP7a records it; SP7d's
    // since the SP7b split (the user's LOOSEN with option C, the SP7b spec §15.1); SP7f's since the SP7d split (the SP7d
    // spec's approval I, a LOOSEN of when), which tightened it to 0 (the SP7f spec §8.2, Task 18).
    expect(THRESHOLDS.C7?.waterWall).toEqual({ max: 0, activeFrom: 'SP7f' });
  });

  test('§6.4\'s C9 and T4 rows: entrances onto untagged air, the pre-cave sea bed (SP7a spec §13.2; rulings R24 item 7)', () => {
    const row = (id: string): string => {
      const r = text.split('\n').find((l) => l.startsWith(`| ${id} |`));
      expect(r, `no ${id} row in §6.4`).toBeDefined();
      return r!;
    };
    // C9: entrances onto untagged air (the harness' `dryOpenings`), the bounds unchanged.
    expect(row('C9')).toContain('/ `entrancesMax`, C2\'s count per km², gated on quick and full (fast\'s two 16 × 16-chunk regions quantise it) (SP7a: an opening is a C2 component\'s voxel face-adjacent to untagged air holding no fluid, and `entrancesMax` counts the C2 components holding one, so a cave opened through the sea or a river bed, sky-connected only through the water, is no entrance; C2 keeps it; the SP7a spec\'s rulings R24; amended by SP7a) /');
    expect(THRESHOLDS.C9?.entrancesMax).toEqual({ max: 150, activeFrom: 'SP6a', tiers: ['quick', 'full'] });
    // T4: the pre-cave sea bed (the harness' `preCaveFloors`), the bounds unchanged.
    expect(row('T4')).toBe('| T4 | ocean floor sd per 256² / exposed bedrock under water / floor ≤ −50 (SP7a: the floor is the pre-cave sea bed, the highest voxel solid or tagged, so a cave opened through the bed is not read as the floor; the SP7a spec\'s rulings R24; amended by SP7a) | ≥ 3 / 0 / 0 |');
    expect(THRESHOLDS.T4).toEqual({ floorSd: { min: 3, activeFrom: 'SP3b' }, exposedBedrock: { max: 0, activeFrom: 'SP3b' }, deepFloor: { max: 0, activeFrom: 'SP3b' } });
  });

  test('§6.4\'s B5 row: its third part recorded on T (SP7a spec §13.2; rulings R24 item 6)', () => {
    const b5 = text.split('\n').find((l) => l.startsWith('| B5 |'));
    expect(b5, 'no B5 row in §6.4').toBeDefined();
    expect(b5).toBe('| B5 | lakes per km² of land / share with Lw ≥ 70 / lake water with air horizontally adjacent (SP7a: read on T, recorded, not gated, the user\'s, the settle\'s spill into a rim\'s breaches carrying its intent, `B5.lakeSpill`; the SP7a spec\'s rulings R24; amended by SP7a) | 0.2-2 / ≥ 30% / 0 |');
    expect(THRESHOLDS.B5?.lakeAirAdjacent).toBeUndefined();
  });

  test('§6.5\'s A3 line names its lava sources (SP7a spec §16 item 16)', () => {
    expect(text.split('\n')).toContain('- Unreachable or 2D lava → lava aquifers, the bottom gullies, abyss lava springs and surface lava lakes (SP8b1) → A3, A6 (amended by SP8b1).');
  });

  test('§4.16\'s Water setting (SP7a spec §16 item 14)', () => {
    // The water tier is a live Settings › Graphics row from SP7a (Fast / Fancy, one uniform), no longer one of the rows
    // greyed until SP11. Moved here from the SP5b describe's §4.16 pin, whose parenthetical this rewords.
    const at = text.indexOf('### 4.16 ');
    const s416 = text.slice(at, text.indexOf('### 4.17 ', at)).split('\n');
    const overridable = s416.find((l) => l.startsWith('- Every setting can be overridden individually'));
    expect(overridable).toBe('- Every setting can be overridden individually (SP5b: the Settings screen, G: Graphics with RD, FPS cap, FOV and brightness, the water tier (Fast / Fancy, live from SP7a), the rest greyed until SP11; Controls with mouse sensitivity and hold to repeat): RD, LOD, FOV, brightness, night vision (SP6a), fog start, resolution scale, FPS cap, anisotropy, biome blend, water tier (live from SP7a), shadows, clouds, AO.');
    expect(s416, 'Medium\'s water is Fancy').toContain('| water | Fast | Fancy | Fancy | Fabulous |');
  });

  test('§7\'s T gate line and SP7a\'s exit: the gates in force and the aquifer row, which the bench measures (SP7a spec §16 item 17)', () => {
    // Point 4 (D32): the gates in force, not SP7's "T still ≤ 10 ms", plus T's aquifer step alone.
    const gates = `\`terrain.real\` ≤ ${TERRAIN_P50_MAX_MS} / ${TERRAIN_P99_MAX_MS} ms, \`terrain.islands\` ≤ ${ISLANDS_P50_MAX_MS} / ${ISLANDS_P99_MAX_MS} ms; \`aquifer.column\` ≤ ${AQUIFER_P50_MAX_MS.toFixed(1)} / ${AQUIFER_P99_MAX_MS} ms (SP7a)`;
    expect(gates).toBe('`terrain.real` ≤ 13 / 20 ms, `terrain.islands` ≤ 14.5 / 26.5 ms; `aquifer.column` ≤ 1.0 / 2.5 ms (SP7a)');
    const lines = text.split('\n');
    const tGate = lines.find((l) => l.startsWith('| **T gate** |'));
    expect(tGate, 'no T gate row in §7').toBeDefined();
    expect(tGate!.endsWith(`(ruling R14, the SP6a spec's Threshold log; amended by SP6a); SP7a: the gates in force, ${gates}, the aquifer's by \`AQUIFER_P50_MAX_MS\` and \`AQUIFER_P99_MAX_MS\` (the SP7a spec's Point 4, D32; amended by SP7a)) |`), 'the T gate row ends with SP7a\'s clause').toBe(true);
    // §7's table row for the step keeps master's 1.0 / 2.5.
    expect(lines).toContain('| T: aquifer | non-solid voxels, fast path | 1.0 / 2.5 |');
    const exit = spEntry('SP7a', 'SP7b').split('\n').find((l) => l.startsWith('- **Exit:**'));
    expect(exit).toContain(`P1 with the gates in force and the aquifer row (${gates});`);
    const rows: readonly string[] = BENCH_ROWS;
    for (const row of ['terrain.real', 'terrain.islands', 'aquifer.column', 'decorate.column']) expect(rows, `BENCH_ROWS does not measure ${row}`).toContain(row);
  });

  test('§4.4\'s X-ray word: `fluid` in bits 11-12, the merge key with it (SP7a spec §16 item 11)', () => {
    // Item 11's X-ray half (Task 40, D13): the word's spare bits give the wall's hollow voxel's fluid type.
    const lines = text.split('\n');
    const from = lines.findIndex((l) => l.startsWith('### 4.4 '));
    const to = lines.findIndex((l, i) => i > from && l.startsWith('### 4.5 '));
    const xray = lines.slice(from, to).find((l) => l.startsWith('  - X-ray (SP6a, pass 3):'));
    expect(xray, 'no X-ray word in §4.4\'s vertex format').toBeDefined();
    expect(xray!.startsWith('  - X-ray (SP6a, pass 3): `face3 | kind4 | biome4 | fluid2`; `face` 0-2, `kind` 3-6 (the cave kind, `CAVE_KIND`, or 15 the surface film), `biome` 7-10, `fluid` 11-12 (0 dry, 1 water, 2 lava: the fluid type of the hollow voxel a wall bounds, the film\'s 0; SP7a), spare 13-31.'), 'the word as built').toBe(true);
    expect(xray!.endsWith(' (amended by SP6b). SP7a\'s merge key adds the fluid (kind | biome << 4 | fluid << 8, face), so a flooded or lava-filled wall never merges with a dry one, and the X-ray material mixes the wall\'s colour toward water blue or lava orange by `xrayFluidMix` (0.5) (amended by SP7a).'), 'the merge key and the tint').toBe(true);
    expect(text, 'the pre-SP7a spare bits are gone').not.toContain('`biome` 7-10, spare 11-31.');
    const x = PACK_LAYOUT.xray;
    expect([x.fluid.offset, x.fluid.bits]).toEqual([11, 2]);
  });

  test('§5.5: the slice\'s aquifer level and status field and the probe\'s aquifer cell / level / status → SP10; the caves field draws aquifer fluid and its hover the cell\'s status (SP7a spec §16 item 15)', () => {
    // Item 15 (Task 41, D13, §10.2): the caves field's aquifer fluid and hover are SP7a's; the field and the probe SP10's.
    const at55 = text.indexOf('### 5.5 Density inspector');
    const s55 = text.slice(at55, text.indexOf('### 5.6 ', at55));
    const lines = s55.split('\n');
    const view = lines.find((l) => l.startsWith('- **Slice view (L):**'));
    expect(view, 'no `- **Slice view (L):**` line in §5.5').toBeDefined();
    expect(view).toContain(', aquifer level and status (→ SP10; the caves field draws aquifer fluid and its hover the cell\'s status (SP7a), amended by SP7a), ');
    const probe = lines.find((l) => l.startsWith('- **Probe:**'));
    expect(probe, 'no `- **Probe:**` line in §5.5').toBeDefined();
    expect(probe).toContain(', carver hit, aquifer cell / level / status (→ SP10, amended by SP7a), biome 2D and 3D ');
    expect(text, 'the pre-SP7a wording is gone').not.toContain('aquifer level and status, biome3d');
  });

  test('§6.4\'s R1 row: xrayFluid (SP7a spec §16 item 16)', () => {
    // Item 16's R1 part (Task 40, §10.1): 0 by construction, gated from SP7a.
    const r1 = text.split('\n').find((l) => l.startsWith('| R1 |'));
    expect(r1, 'no R1 row in §6.4').toBeDefined();
    const [, def, cell] = r1!.split(' | ');
    expect(def!.endsWith('(amended by SP6b); SP7a: `xrayFluid` counts the X-ray faces whose `fluid` bits (the `xray` word\'s bits 11-12) ≠ the fluid type of their hollow voxel (the film\'s ≠ 0), over both meshings of R1\'s sites (amended by SP7a); SP8b1: the sites\' fixture also holds a frozen patch, and `xray` takes its film in, since the surface film covers ice (amended by SP8b1)'), 'the row\'s definition ends with SP7a\'s part and SP8b1\'s').toBe(true);
    expect(cell).toBe('0 / 0; `xrayBiome` 0; `xrayFluid` 0 |');
    expect(THRESHOLDS.R1?.xrayFluid).toEqual({ max: 0, activeFrom: 'SP7a' });
  });

  test('§10\'s Received from SP7a lines, SP7b\'s redistributed by the SP7b split (SP7a spec §16 item 2)', () => {
    const spec = readFileSync(`${ROOT_DIR}docs/superpowers/specs/2026-11-17-sp7a-water-design.md`, 'utf8');
    const s17 = spec.slice(spec.indexOf('## 17. Notes handed to later SPs'), spec.indexOf('## 18. Cut line'));
    const SP6A = '- Received from SP6a (its spec §14; amended by SP6a):';
    const SP6B = '- Received from SP6b (its spec §16; amended by SP6b):';
    const SP7A = '- Received from SP7a (its spec §17; amended by SP7a):';
    // Each phrase is §17's text, so it is checked in §17's bullet too; each line follows the entry's last "Received from"
    // (SP8b2's and SP8c2's have none before them). SP8b's items are shared out among its three parts (SP8b1 spec §11), and
    // SP8c's between SP8c1 and SP8c2 (SP8c1 spec §12).
    const handed: Array<[id: SubProjectId, entry: string, after: string, phrases: readonly string[]]> = [
      ['SP8a', spEntry('SP8a', 'SP8b1'), SP6B, ['water and lava animation frames (Fancy\'s animated texture)', 'lava\'s emissive flag implied by its layer', 'the water tint per biome (`tint` bits, ']],
      ['SP8b1', spEntry('SP8b1', 'SP8b2'), SP6A, ['lava lakes as a D step-1 feature feeding settle', 'freeze_top_layer\'s ice on sky-exposed water (rule 5, S3\'s ice parts)', 'the generated-value layer extended from fluid to blocks']],
      ['SP8b2', spEntry('SP8b2', 'SP8b3'), '- **Deliverable:** ', ['plants with `hold`/`displace` in settle', 'the decorate-scope Apply path (springs stay Terrain scope)']],
      ['SP8b3', spEntry('SP8b3', 'SP8c1'), SP6B, ['seagrass and kelp in flooded caves', 'floors under settle\'s spills re-skinned if wanted']],
      ['SP8c1', spEntry('SP8c1', 'SP8c2'), SP6B, ['underwater muffling from `eyeFluid`']],
      ['SP8c2', spEntry('SP8c2', 'SP8c3'), '- **Deliverable:** ', ['waterfall and lava-fall emitters (the spring list per column, which T can expose in aux B)', 'AU2\'s waterfall and lava scenes on SP7a\'s links']],
      ['SP9', spEntry('SP9', 'SP10'), SP6B, ['structures and aquifers (a piece\'s box keeps its voxels dry: barriers or a structure term)', '`surfaceEst3`\'s quart cache if structures need it']],
      ['SP10', spEntry('SP10', 'SP11'), SP6B, ['the crosshair probe\'s aquifer cell, level and status', 'the slice\'s "aquifer level and status" field', 'a map aquifer layer', 'F3\'s fluid byte line (if SP5a\'s HUD lacks it)']],
      ['SP11', spEntry('SP11', 'SP12'), SP6B, ['vertex waves on near water', 'Fabulous water', 'the water tier in the quality presets (Low Fast)', 'RegionMesh\'s per-section translucent sort if the Firefox waterfall look needs it', 'not needed, the user saw no visible problem at SP7a\'s Firefox waterfall check (Task 47), so nothing moved']],
      ['SP12', sp12Entry(), SP6B, ['water in mountain gorges (elevated rivers; a proposal, not asked for)', 'the volcano\'s crater lava on SP7a\'s generated lava', 'extra lava reactions (via SP7']],
    ];
    for (const [id, entry, after, phrases] of handed) {
      const lines = entry.split('\n');
      const at = lines.findIndex((l) => l.startsWith(SP7A));
      expect(at, `${id} has no "Received from SP7a" line`).toBeGreaterThan(-1);
      expect(lines.filter((l) => l.startsWith(SP7A)).length, `${id} has one "Received from SP7a" line`).toBe(1);
      expect(lines[at - 1]!.startsWith(after), `${id}'s "Received from SP7a" line follows its ${after}`).toBe(true);
      const bulletId = /^SP8[bc]\d$/.test(id) ? id.slice(0, 4) : id;
      const bullet = s17.split('\n').find((l) => l.startsWith(`- **${bulletId}:** `));
      expect(bullet, `the SP7a spec §17 has no ${bulletId} bullet`).toBeDefined();
      for (const phrase of phrases) {
        expect(lines[at], `${id}'s "Received from SP7a" line`).toContain(phrase);
        expect(bullet, `the SP7a spec §17's ${id} bullet`).toContain(phrase);
      }
    }
    // SP7b's line, redistributed by the SP7b split (SP7b spec §16 items 2-4): R5, coastFancy, the `riverMouth` link and the
    // CI work item stay SP7b's, summarised; the sim's items are SP7c's and `C7.waterWall`'s SP7d's, each as SP7a wrote it;
    // the SP7c split moved the lava, tool and walk items to SP7e's line (the SP7c spec §16 items 2-3).
    // Each pair is [§17's phrase, which §17's SP7b bullet holds; its text in the union of the four received lines].
    const sp7bBullet = s17.split('\n').find((l) => l.startsWith('- **SP7b:** ')) ?? '';
    expect(sp7bBullet, 'the SP7a spec §17 has no SP7b bullet').not.toBe('');
    const sp7bLines = [
      spEntry('SP7b', 'SP7c').split('\n').find((l) => l.startsWith('- Received from SP7a (its spec §17; amended by SP7a; redistributed by SP7b): ')),
      spEntry('SP7c', 'SP7d').split('\n').find((l) => l.startsWith('- Received from SP7a (via the SP7b and SP7c splits): ')),
      // SP7d's line moved to SP7f's entry by the SP7d split (the SP7d spec §14 item 3).
      spEntry('SP7f', 'SP8a').split('\n').find((l) => l.startsWith('- Received from SP7a (via the SP7b split) (moved from SP7d by the SP7d split): ')),
      spEntry('SP7e', 'SP7f').split('\n').find((l) => l.startsWith('- Received from SP7a (via the SP7b and SP7c splits): ')),
    ];
    for (const [i, l] of sp7bLines.entries()) expect(l, `the ${['SP7b', 'SP7c', 'SP7f', 'SP7e'][i]!} entry's "Received from SP7a" line`).toBeDefined();
    const union = sp7bLines.join('\n');
    const moved = (phrase: string): [string, string] => [phrase, phrase];
    const sp7bPhrases: Array<[s17: string, master: string]> = [
      ...['the runtime sim on `fluidRules.ts`', 'drains (unsupported flow)', 'reactions (obsidian, cobblestone, stone; `obsidian` appended as a state)', 'truncated fronts wake only on an edit\'s update (bit 6 in the final set', 'if SP7a\'s A2 needed it'].map(moved),
      ...['`C7.waterWall`\'s final definition and bound (recorded, not gated, in SP7a, its row `activeFrom` \'SP7b\': the user, ', 'rulings R24 item 1; it moved here from SP12\'s note', 'the user\'s verdict on them ("quedan aceptables, anotamos para SP7b", '].map(moved),
      ['R5\'s gate (≤ 0.1, recorded, not gated, in SP7a: the user, ', 'R5\'s gate and its lever'],
      ['and its remaining lever, merging planar sloped tops, plus any light-key change, judged in a shot', 'R5\'s gate and its lever'],
      ['the CI work item at its start (SP7a\'s last cold runs read 7:28, 6:28 and 6:30 after its levers (0)-(2) and (5) against ', 'the CI work item.'],
    ];
    for (const [phrase, master] of sp7bPhrases) {
      expect(sp7bBullet, 'the SP7a spec §17\'s SP7b bullet').toContain(phrase);
      expect(union, 'the SP7b, SP7c, SP7d and SP7e "Received from SP7a" lines').toContain(master);
    }
    // The user's check on production (Task 58): the verdict, verbatim, in the Exit evidence; its hand-offs in §17 and in
    // the receivers' lines (SP7b: the shore water at a coast, wallFront5's early stop, a larger flooded-cave example, a
    // riverMouth link; SP11: the underwater fog under night vision), with the user's two screenshots committed.
    const verdict = 'La mayoría lo veo bien, solo me falla un poco la parte de coastFancy, donde a menudo el agua no rellena del todo el contorno de la costa (paso un par de capturas de ejemplo), y en el wallFront5 todavía se nota que el agua se corta demasiado pronto cuando esperaría que siguiese fluyendo hacia abajo. Pero hemos progresado lo suficiente como para dejarlo apuntado para luego y seguir avanzando.';
    const checked = spec.slice(spec.indexOf('\n### The user\'s check (Task 58)\n'), spec.indexOf('\n## Threshold log\n'));
    expect(checked.startsWith('\n### The user\'s check (Task 58)\n'), 'the Exit evidence has "The user\'s check (Task 58)"').toBe(true);
    expect(checked).toContain(verdict);
    // SP7b's hand-offs from it, in the union (wallFront5's SP7d's, the flooded-cave example SP7c's, the coast and the
    // riverMouth link SP7b's, summarised).
    const sp7bLate: Array<[s17: string, master: string]> = [
      moved('the user\'s later observation at SP7a\'s check on production that at `wallFront5` the water still stops too early where it should keep flowing down'),
      ['the shore water\'s surface at a coast (`coastFancy`: the water\'s lowered and sloped edge tops leave gaps and slivers against the sand contour', 'coastFancy (its cause corrected, §9.5; the fill → SP7d, Point 3 (a))'],
      ['`assets/sp7a/user-coastFancy-gaps-1.png` and `user-coastFancy-gaps-2.png`', 'coastFancy (its cause corrected, §9.5;'],
      moved('a larger flooded-cave review example than `floodedUnderSea`\'s pocket one or two voxels high'),
      ['a `riverMouth` review link (none was found in SP7a\'s seed-\'42\' regions)', 'the `riverMouth` link'],
    ];
    for (const [phrase, master] of sp7bLate) {
      expect(sp7bBullet, 'the SP7a spec §17\'s SP7b bullet').toContain(phrase);
      expect(union, 'the SP7b, SP7c, SP7d and SP7e "Received from SP7a" lines').toContain(master);
    }
    const late: Array<[id: SubProjectId, entry: string, phrases: readonly string[]]> = [
      ['SP11', spEntry('SP11', 'SP12'), ['the underwater fog under night vision: in a dark flooded cave with night vision on (L) the underwater fog and tint read grey and hazy rather than blue', 'judged with the light floor, night vision and the night fog\'s tuning that SP11 receives from SP6a']],
    ];
    for (const [id, entry, phrases] of late) {
      const line = entry.split('\n').find((l) => l.startsWith(SP7A)) ?? '';
      const bullet = s17.split('\n').find((l) => l.startsWith(`- **${id}:** `)) ?? '';
      for (const phrase of phrases) {
        expect(line, `${id}'s "Received from SP7a" line`).toContain(phrase);
        expect(bullet, `the SP7a spec §17's ${id} bullet`).toContain(phrase);
      }
    }
    for (const png of ['user-coastFancy-gaps-1.png', 'user-coastFancy-gaps-2.png']) {
      expect(existsSync(`${ROOT_DIR}docs/superpowers/specs/assets/sp7a/${png}`), `assets/sp7a/${png}`).toBe(true);
    }
    // SP7b's R5 gate inherits its population since rulings R27 item 3 (Task 53's measure, §6.5): the surfaces of
    // aquifer-flooded caves under their rock ceilings, 70.3 % (quick) and 73.0 % (full) of R5's top quads. SP7b's line
    // summarises it since the SP7b split ("R5's gate and its lever", above); §17's bullet keeps the population.
    expect(sp7bBullet).toContain('on its population since rulings R27 item 3, which counts the lowered water tops under flooded caves\' ceilings');
    const s65 = spec.slice(spec.indexOf('\n### 6.5 R5 (D27)\n'), spec.indexOf('\n### 6.6 '));
    for (const phrase of ['the surfaces of aquifer-flooded caves under their rock ceilings', 'These tops hold 70.3 % (quick) and 73.0 % (full) of R5\'s top quads', 'SP7b\'s ≤ 0.1 gate inherits this population, cave-ceiling tops included']) {
      expect(s65, `§6.5 states ${phrase}`).toContain(phrase);
    }
    // SP11 does not receive the per-section sort: the user saw no visible problem at §6.6's Firefox check (Task 47).
    const evidence = spec.slice(spec.indexOf('## Exit evidence'), spec.indexOf('## Threshold log'));
    expect(evidence).toContain('**The user\'s verdict:** "visualmente me pareció OK" (no visible problem)');
    expect(evidence).toContain('Nothing is handed to SP11 (D37).');
    // SP7a's own entry receives nothing from itself.
    expect(spEntry('SP7a', 'SP7b')).not.toContain(SP7A);
    // `C7.waterWall` has one owner (Task 52f): SP12's "Received from SP6a" line names it only as handed on to SP7b, SP7d
    // since the SP7b split (SP7b spec §16 item 15), SP7f since the SP7d split.
    const sp12Sp6a = sp12Entry().split('\n').find((l) => l.startsWith('- Received from SP6a (its spec §14; amended by SP6a):')) ?? '';
    const named = sp12Sp6a.split('`C7.waterWall`');
    expect(named.length - 1, 'SP12\'s "Received from SP6a" line names `C7.waterWall` once').toBe(1);
    expect(named[1]!.startsWith(' (→ SP7f, by the SP7d split: the SP7a spec\'s rulings R24 item 1; amended by SP7a)'), 'SP12\'s `C7.waterWall` → SP7f').toBe(true);
  });

  test('§7 as measured in SP7a: the rows with their values and gates, the water segment (SP7a spec §16 item 17)', () => {
    const lines = text.split('\n');
    const line = lines.find((l) => l.startsWith('- **Measured in SP7a** (amended by SP7a):'));
    expect(line, 'no `- **Measured in SP7a** (amended by SP7a): …` line in §7').toBeDefined();
    // It follows SP6b's measured line, inside §7.
    expect(lines[lines.indexOf(line!) - 1]!.startsWith('- **Measured in SP6b** (amended by SP6b):')).toBe(true);
    expect(text.indexOf(line!)).toBeLessThan(text.indexOf('## 8. Risks'));
    // The bench rows it names are measured by BENCH_ROWS, and each carries a measured value (a number of ms after its name).
    const rows: readonly string[] = BENCH_ROWS;
    for (const row of ['terrain.real', 'terrain.islands', 'aquifer.column', 'decorate.column', 'light.column.lava', 'mesh.section']) {
      expect(line, `§7's "Measured in SP7a" line does not name ${row}`).toContain(`\`${row}\``);
      expect(rows, `BENCH_ROWS does not measure ${row}`).toContain(row);
      const after = line!.slice(line!.indexOf(`\`${row}\``));
      expect(after, `${row} has no measured value`).toMatch(/^`[^`]+`[^;]*?\d+(?:\.\d+)? ms/);
    }
    // The gates are the bench's constants; decorate.column is recorded against the D row's targets.
    expect(line).toContain(`gated at p50 ≤ ${TERRAIN_P50_MAX_MS} ms, p99 ≤ ${TERRAIN_P99_MAX_MS} ms by \`TERRAIN_P50_MAX_MS\` and \`TERRAIN_P99_MAX_MS\``);
    expect(line).toContain(`gated at p50 ≤ ${ISLANDS_P50_MAX_MS} ms, p99 ≤ ${ISLANDS_P99_MAX_MS} ms by \`ISLANDS_P50_MAX_MS\` and \`ISLANDS_P99_MAX_MS\``);
    expect(line).toContain(`gated at p50 ≤ ${AQUIFER_P50_MAX_MS.toFixed(1)} ms, p99 ≤ ${AQUIFER_P99_MAX_MS} ms by \`AQUIFER_P50_MAX_MS\` and \`AQUIFER_P99_MAX_MS\``);
    expect(line).toContain(`gated at p50 ≤ ${LIGHT_P50_MAX_MS} ms, p99 ≤ ${LIGHT_P99_MAX_MS} ms by \`LIGHT_P50_MAX_MS\` and \`LIGHT_P99_MAX_MS\``);
    expect(line).toContain(`gated at p50 ≤ ${MESH_P50_MAX_MS.toFixed(1)} ms, p99 ≤ ${MESH_P99_MAX_MS} ms by \`MESH_P50_MAX_MS\` and \`MESH_P99_MAX_MS\``);
    expect(line).toContain('with the settle\'s visits per column p50 7, p99 633, max 750, recorded against the D row\'s 3 / 8 ms and 20k visits;');
    expect(lines).toContain('| D | pull model over 9 sources + settle + stamp + diff | ≤ 3 / 8; with contact rock, over 64 amplified columns full of lava and water '
      + `(\`decorate.column.contacts\`), p99 ≤ ${DECORATE_CONTACTS_P99_MAX_MS} by \`DECORATE_CONTACTS_P99_MAX_MS\` (amended by SP8b1) |`);
    // The water segment: read from the committed Chrome file (gated by G1) and the Firefox file (recorded).
    type Water = { timerQuery: boolean; water: { waterFancyGpuMs: number | null; waterFancyP95: number; waterTierToggleMaxMs: number; underwaterP95: number } };
    const bench = (name: string): Water => JSON.parse(readFileSync(`${ROOT_DIR}docs/superpowers/specs/assets/sp7a/${name}`, 'utf8')) as Water;
    const chrome = bench('bench-iris-chrome.json').water, firefox = bench('bench-iris-firefox.json');
    const g1 = (part: string): number => THRESHOLDS.G1![part]!.max!;
    expect(line).toContain(`\`waterFancyGpuMs\` (Fancy's GPU p50 − Fast's) ${chrome.waterFancyGpuMs!.toFixed(3)} ms in Chrome on the Iris Xe (\`assets/sp7a/bench-iris-chrome.json\`), gated at ≤ ${g1('waterFancyGpuMs')} ms (the GPU table's water (Fancy) row), with \`waterFancyP95\` ${chrome.waterFancyP95.toFixed(3)} ms, \`waterTierToggleMaxMs\` ${chrome.waterTierToggleMaxMs.toFixed(3)} ms and \`underwaterP95\` ${chrome.underwaterP95.toFixed(3)} ms, gated at ≤ ${g1('waterFancyP95')}, ${g1('waterTierToggleMaxMs')} and ${g1('underwaterP95')} ms;`);
    expect(lines).toContain(`| water (Fancy) | ≤ ${g1('waterFancyGpuMs')} ms |`);
    const ff = firefox.water;
    expect([ff.waterFancyP95, ff.waterTierToggleMaxMs].map((v) => v.toFixed(2)), 'the Firefox file\'s three water p95 agree').toEqual([ff.underwaterP95.toFixed(2), ff.underwaterP95.toFixed(2)]);
    expect([firefox.timerQuery, ff.waterFancyGpuMs]).toEqual([false, null]);
    expect(line).toContain(`in Firefox (\`assets/sp7a/bench-iris-firefox.json\`, recorded, not gated) \`waterFancyP95\`, \`waterTierToggleMaxMs\` and \`underwaterP95\` ${ff.underwaterP95.toFixed(2)} ms each, \`waterFancyGpuMs\` not measured (no timer query).`);
    // `terrain.real` against SP6b's 9.89 ms (D31; §8 risk 3's condition, the next test, rulings P51).
    const real = /`terrain\.real`'s p50 after the levers of the SP7a spec's Tasks 27-28, (\d+(?:\.\d+)?) ms/.exec(line!);
    expect(real, 'the line states terrain.real\'s p50 after the levers').not.toBeNull();
    expect(Number(real![1]) - 9.89).toBeLessThanOrEqual(0.5);
    expect(line!.endsWith('so §8 risk 3 gains no sentence.')).toBe(true);
  });

  test('§8 risk 3 unchanged, its sentence not needed; risk 10 with the SP7a caps and the A2 readings, policy B SP7b\'s, SP7c\'s since the SP7b split (SP7a spec §16 item 18)', () => {
    const r3 = text.slice(text.indexOf('3. **T cost of the full cave family in JS, plus DAG closures.**'), text.indexOf('4. **Hashed-lattice noise cost.**'));
    const r3Lines = r3.trimEnd().split('\n');
    expect(r3Lines.length, 'risk 3 keeps its header and three items').toBe(4);
    expect(r3Lines[3]!.startsWith('   - Outcome (SP6a; amended by SP6a):')).toBe(true);
    expect(r3).not.toContain('SP7a');
    // The Exit evidence records item 18's risk-3 sentence as not needed, with terrain.real's p50 after Tasks 27-28's levers.
    const spec = readFileSync(`${ROOT_DIR}docs/superpowers/specs/2026-11-17-sp7a-water-design.md`, 'utf8');
    const evidence = spec.slice(spec.indexOf('## Exit evidence'), spec.indexOf('## Threshold log'));
    const item = evidence.split('\n').find((l) => l.startsWith('- **§16 item 18 (§8 risk 3): not needed.**'));
    expect(item, 'the Exit evidence does not record §16 item 18\'s risk 3 as not needed').toBeDefined();
    const p50 = /`terrain\.real` p50 after Tasks 27-28's levers is (\d+(?:\.\d+)?) ms/.exec(item!);
    expect(p50, 'the item states terrain.real\'s p50 after the levers').not.toBeNull();
    expect(Number(p50![1]) - 9.89).toBeLessThanOrEqual(0.5);
    // Risk 10 gains the SP7a caps and the A2 readings; policy B needs SP7b, SP7c since the SP7b split (SP7b spec §16
    // item 14).
    const r10 = text.split('\n').find((l) => l.startsWith('10. **Truncated settle fronts that look like walls.**'));
    expect(r10, 'no risk 10 in §8').toBeDefined();
    expect(r10!.startsWith('10. **Truncated settle fronts that look like walls.** A2 counts them; tune the cap and barriers. Fallback (policy B, only if A2 cannot be met): natural ticks inside sim distance with a lineage bit so only edit-caused flows persist (D18). SP7a (amended by SP7a): ')).toBe(true);
    const a2 = THRESHOLDS.A2!;
    expect([a2.unsupported!.max, a2.unsettled!.max]).toEqual([0.001, 0.001]);
    // The caps left with SP7f, rewritten in place (the SP7f spec §16 item 1).
    expect(r10).toContain(`the SP7a distance caps (gone since SP7f, below; beside the nearest-drop search ${FLUID_SEARCH_WATER} / ${FLUID_SEARCH_LAVA}) and the A2 readings after settle`);
    expect(r10).toContain(`against ≤ ${a2.unsupported!.max! * 100} % on every tier`);
    expect(r10).toContain('policy B needs SP7c');
  });

  test('the Default receivers name SP7a\'s cut-line items as delivered (SP7a spec §16 item 3)', () => {
    // §18's four items in order, each with its receiver; at the exit (Task 56 Step 0) each reads "(delivered in SP7a, so
    // nothing moved)": none was cut (the Exit evidence, Task 49; item 1's Cut line pin).
    const spec = readFileSync(`${ROOT_DIR}docs/superpowers/specs/2026-11-17-sp7a-water-design.md`, 'utf8');
    const s18 = spec.slice(spec.indexOf('\n## 18. Cut line\n'), spec.indexOf('\n## 19. Exit criteria\n'));
    const cut = [...s18.matchAll(/^\d+\. \*\*.*? → (SP\w+)/gm)].map((m) => m[1]!);
    expect(cut, 'the SP7a spec §18\'s four items and their receivers').toEqual(['SP10', 'SP10', 'SP7b', 'SP11']);
    const receivers = text.split('\n').find((l) => l.startsWith('**Cut lines.**'));
    expect(receivers, 'no Cut lines paragraph in §10').toBeDefined();
    const entries = ['SP7a X-ray fluid tint', 'SP7a slice aquifer fluid', 'SP7a walk fluid height', 'SP7a bench water segment'].map((item, i) => `${item} → ${cut[i]} (delivered in SP7a, so nothing moved)`);
    expect(receivers, 'the four entries after SP7a vertex waves').toContain(`SP7a vertex waves → SP11; ${entries.join('; ')}; SP8a animation frames → SP11; SP8d fence gates and trapdoors → SP12;`);
    expect(receivers!.split('SP7a ').length - 1, 'SP7a\'s entries in the receivers').toBe(5);
    expect(spec).toContain('**The cut line so far:** none of §18\'s four items was cut.');
  });

  /**
   * Every item of the SP7a spec's §16 has a test in this describe that names it in its title ("§16 item 16", or with a
   * ruling after it: "§16 item 13; rulings R26 item 1"); the item numbers come from the describe's registered tests and
   * from the spec's §16 as it stands, so an item added to §16 without its pin turns this red (SP6b's pattern, through
   * `expectSectionItemsPinned`).
   */
  test('every item of the SP7a spec §16 is pinned by a test of this describe that names it', ({ task }) => {
    expectSectionItemsPinned(task, 'SP7a', '2026-11-17-sp7a-water-design.md', '## 16. Master-spec amendments made with this spec', '## 17. Notes handed to later SPs', '§16', 19);
  });
});

describe('master spec amendments (SP7b §16)', () => {
  const line = (head: string): string => {
    const l = text.split('\n').find((x) => x.startsWith(head));
    expect(l, `no line starting ${head}`).toBeDefined();
    return l!;
  };

  /** §1's entries naming SP7b's modules (item 17): the entry's head, the token it must hold, and the file that must exist. */
  const SP7B_MODULES: Array<[head: RegExp, token: string, file: string]> = [
    [/^\s+fluids\//, 'reveal.ts (SP7b)', 'src/gen/fluids/reveal.ts'],
    [/^\s+render\//, 'reveal.ts (SP7b)', 'src/render/reveal.ts'],
    [/^\s+test\/ unit\/ metrics\//, '(SP7b: the replay reference in harness/refs.ts', 'test/harness/refs.ts'],
    [/^\s+test\/ unit\/ metrics\//, 'F4 in metrics/caves.metric.ts and render.metric.ts)', 'test/metrics/caves.metric.ts'],
  ];

  /**
   * The user's observations at SP7b's check on production (Task 41, rulings R50) as SP7c's and SP7d's "Received from
   * SP7b" lines end with them: (1), a fall left cut after an edit, is the sim's; (3), a flooded cave's spill cut on a
   * cave staircase, is a generated front (the settle's distance cap 12 accumulated across falls) with the proposal to
   * reset the horizontal distance after a fall. Observation (2), the coast's pits, was already SP7d's (Point 3 (a)).
   */
  const SP7C_OBSERVATION = 'the user\'s observation at SP7b\'s check on production (the SP7b spec\'s Exit evidence, "The user\'s check (Task 41)"): a block placed across a fall and then removed leaves the gap, since SP7b has no runtime flow; the fall flows again with the sim\'s activation by edits (§4.11), as the user\'s "Elijo la B" has it (a cut flow recedes, and flows again when uncut).';
  const SP7D_OBSERVATION = 'the user\'s observation at SP7b\'s check on production, "Las cascadas a veces se cortan abruptamente" (the SP7b spec\'s Exit evidence, "The user\'s check (Task 41)"): near `floodedCeiling2` a flooded cave\'s spill down a cave staircase ends flat on a step, a generated front of the wallFront family: the settle\'s horizontal distance accumulates across falls, so the cap 12 (`CAP_WATER`) cuts a staircase after about 8 steps; the proposal: reset the horizontal distance after a fall (as Minecraft\'s levels do), with this SP\'s `GENERATOR_VERSION` bump; SP7c wakes such a front on an edit.';

  test('§1 names each SP7b module in its entry, which exists (SP7b spec §16 item 17; SP7c spec §16 item 16)', () => {
    expect(SP7B_MODULES.length, 'SP7B_MODULES has no rows').toBeGreaterThan(0);
    for (const [head, token, file] of SP7B_MODULES) {
      const entry = layoutEntry(head);
      expect(entry, `§1 has no entry matching ${head}`).not.toBe('');
      expect(entry, `§1's ${head} entry does not name ${token}`).toContain(token);
      expect(existsSync(`${ROOT_DIR}${file}`), `${file} does not exist`).toBe(true);
    }
    // The test entry's SP7b parenthesis names render.metric.ts too (F4's render parts, Task 15).
    expect(existsSync(`${ROOT_DIR}test/metrics/render.metric.ts`)).toBe(true);
    // The sim is SP7c's since the split: its module arrived with SP7c's stepper (the SP7c plan, Task 13), so it is
    // checked on disk; SP7c's other modules join the mark as they land (the SP7c spec §16 item 16, `SP7C_MODULES`).
    expect(layoutEntry(/^\s+sim\/fluidSim\.ts /).trim(), '§1\'s sim entry marks fluidSim.ts (SP7c)').toMatch(/^sim\/fluidSim\.ts( \w+\.ts)* \(SP7c\) edits\.ts diffStore\.ts \(SP5a\)/);
    expect(existsSync(`${ROOT_DIR}src/sim/fluidSim.ts`), 'fluidSim.ts arrives with SP7c').toBe(true);
  });

  test('§10\'s SP7b split paragraph (SP7b spec §16 item 1)', () => {
    const split = 'SP7b was split on 2026-11-28 into SP7b, SP7c and SP7d (the user: "Sí, de acuerdo con la división y el orden"): SP7b (the water is seen falling, and the surface is right), SP7c (the water moves when you touch it) and SP7d (the generated water fronts), after the user chose option C for SP7b\'s scope ("Vamos con la C") and the natural reveal built by approach B ("Sí, vamos con la B"); each is testable on its own (the SP7b spec\'s "What was agreed", items 1-5).';
    expect(text).toContain('SP7b was split on 2026-11-28 into SP7b, SP7c and SP7d (the user: "Sí, de acuerdo con la división y el orden")');
    // After SP7's split paragraph (SP7a §16 item 1's pattern); SP7c's split paragraph follows it (the SP7c describe's item 1
    // pin), then SP4a's entry.
    const sp7Split = line('SP7 was split on ');
    expect(text).toContain(`${sp7Split}\n\n${split}\n\nSP7c was split on `);
  });

  test('§10\'s SP7b entry (SP7b spec §16 item 2)', () => {
    const sp7b = spEntry('SP7b', 'SP7c');
    expect(sp7b.startsWith('**SP7b — The water is seen falling, and the surface is right** (L; SP7a). Spec: `2026-11-28-sp7b-water-reveal-design.md`.\n'), 'the SP7b header').toBe(true);
    const lines = sp7b.split('\n');
    // The contents as built (Task 39 Step 0): the CI work item as it went (its levers named by the Exit evidence, so a
    // lever Task 38 takes needs no rewording), the reveal with what it shipped, and the dropped stretch said once.
    expect(lines[1]!.startsWith('- At its start, the post-Ubuntu-26.04 machine checks and baselines and the CI work item (back to 6 min 0 s on cold runs with 20 jobs and no sample reductions: `params.metric.ts` out of metrics-quick (rest), metrics-fast (terrain-caves) split, a cost-ordered vitest sequencer, U2 gated on quick and full only (the user\'s LOOSEN, the SP7b spec\'s Threshold log) and the levers its Exit evidence records); '), 'the SP7b contents').toBe(true);
    for (const part of [
      'the natural reveal of spring flows (water and lava), not replayed on revisit (the session\'s memory, the open disc and edited columns), on both backends with its front caps and the cutout faces kept beside listed flows',
      'the masked readers (the walk, the eye and aim read what is shown)', 'the simulation-distance setting (2 … RD, default 6)', 'ceiling-full and the sloped-top merge', 'Fancy\'s damped facets', 'the bench\'s reveal leg LR', 'a `riverMouth` review link.',
    ]) {
      expect(lines[1], `the SP7b contents name ${part}`).toContain(part);
    }
    expect(lines[1]!.endsWith(' The falls spilled by lakes and flooded caves show complete: D31\'s stretch, attempted outside the cut line, was dropped (SP7c\'s note).'), 'the stretch\'s outcome').toBe(true);
    expect(lines[2]).toBe('- **Deliverable:** "the first time a spring comes within the simulation distance, its water (or lava) is seen falling and ends in the generated state; flooded caves meet their ceilings".');
    // Its "Received from SP7a" line redistributed: R5, coastFancy, riverMouth and the CI work item stay SP7b's. The
    // coastFancy clause keeps M:1993's shape sentence (the plan's Spec correction 9), its parenthesis as item 18 measured
    // it (rewritten in place at Task 31, rulings P50; item 18's own test below).
    const received = lines.find((l) => l.startsWith('- Received from SP7a (its spec §17; amended by SP7a; redistributed by SP7b): ')) ?? '';
    expect(received, 'SP7b\'s "Received from SP7a" line').not.toBe('');
    expect(received).toContain('R5\'s gate and its lever; coastFancy (its cause corrected, §9.5; the fill → SP7d, Point 3 (a)): the shape is the SP7a spec §6.1-§6.2\'s heights, corners and sloped tops (measured in SP7b: dry pits below sea level beside the sea, `dryPitsBelowSea`, filled only by the settle\'s capped spill; the slivers are those rims\' sloped tops; the fill needs a generator change, → SP7d); the `riverMouth` link; the CI work item');
    // The exit wording (Task 39 Step 0): the Exit summarises §19's rows; the Cut line is §18's four items in order, each
    // with its receiver, none taken (each shipped; the Default receivers' four entries, item 15's test).
    const exit = lines.find((l) => l.startsWith('- **Exit:** ')) ?? '';
    expect(exit.startsWith('- **Exit:** as the SP7b spec §19 (the machine checks recorded on Ubuntu 26.04.1, `test/baselines.json` re-recorded and the OS baseline cells of f267c5f; F4\'s parts 0; '), 'the Exit').toBe(true);
    for (const part of [
      '`GENERATOR_VERSION` 10 with the 68 goldens unchanged, `DT1.settleReference` and `settleIsolated` 0',
      `R5 ≤ 0.30 on quick and full (the checkpoint's reading rounded up to the next 0.05, the user's Point 2 (a)), fast recorded, R1 0 with ceiling-full`,
      `P1 with \`reveal.frame\` ≤ ${REVEAL_FRAME_P95_MAX_MS} ms p95 and \`mesh.section\` ≤ ${MESH_P50_MAX_MS.toFixed(1)} / ${MESH_P99_MAX_MS.toFixed(1)} ms`,
      'every G1, G1.enter and G2 cell re-measured on SP7b\'s code into `assets/sp7b/` and judged against its OS cell',
      `LR's \`revealP95\` ≤ ${THRESHOLDS.G1?.revealP95?.max}, \`revealOver33\` ${THRESHOLDS.G1?.revealOver33?.max}, \`revealMainP95\` ≤ ${THRESHOLDS.G1?.revealMainP95?.max} and \`revealGpuMB\` ≤ ${THRESHOLDS.G1?.revealGpuMB?.max}`,
      'the simulation distance; the smoke\'s reveal and settings steps',
      'CI ≤ 6 min 0 s on the last two cold runs before the exit commit, 20 jobs, no sample reduction, no gate loosened',
    ]) {
      expect(exit, `the Exit names ${part}`).toContain(part);
    }
    expect(exit.endsWith('; the review links with `riverMouth`; the production check (headful: Chrome by the agent, Firefox by the user, recorded with LR); the user\'s check).'), 'the Exit ends with the production check and the user\'s check').toBe(true);
    const cut = lines.find((l) => l.startsWith('- **Cut line:** ')) ?? '';
    expect(cut).toBe('- **Cut line:** in this order, Fancy\'s damped facets (the coast\'s facets stay as in the screenshots; only with the user\'s approval) (→ SP11); the reveal leg LR (G1 with reveals still read on every stream cell) (→ SP11); the masked readers (the walk, the eye and aim read the final world during a reveal) (→ SP7c); lava\'s reveal (lava falls show complete; only with the user\'s approval) (→ SP7c). Each is cut whole. None was taken: Fancy\'s damped facets, the reveal leg LR, the masked readers and lava\'s reveal shipped in SP7b, so nothing moved.');
    // The Cut line's receivers are the SP7b spec §18's, in order.
    const spec = readFileSync(`${ROOT_DIR}docs/superpowers/specs/2026-11-28-sp7b-water-reveal-design.md`, 'utf8');
    const s18 = spec.slice(spec.indexOf('\n## 18. Cut line\n'), spec.indexOf('\n## 19. Exit criteria\n'));
    const s18Receivers = [...s18.matchAll(/^\d+\. \*\*[^*]+\*\*[^→\n]*→ (SP\d+[a-z]?)/gm)].map((m) => m[1]);
    expect(s18Receivers, 'the SP7b spec §18\'s four items and their receivers').toEqual(['SP11', 'SP11', 'SP7c', 'SP7c']);
    expect([...cut.matchAll(/\(→ (SP\d+[a-z]?)\)/g)].map((m) => m[1]), 'the Cut line\'s receivers are §18\'s').toEqual(s18Receivers);
    expect(sp7b, 'the MVP line moved to SP7c').not.toContain('**MVP line:**');
    expect(sp7b, 'the sim\'s lines moved to SP7c').not.toContain('Received from SP5c');
  });

  test('§10\'s SP7c entry (SP7b spec §16 item 3; across SP7c\'s and SP7e\'s entries since the SP7c split)', () => {
    // The SP7c split (the SP7c spec §16 items 2, 3 and 22) rewrote SP7c's header and contents (the SP7c describe's pins)
    // and moved the "Received from SP5c" line, the lava, tool and walk items, the Cut line and the MVP line to SP7e's entry.
    const sp7c = spEntry('SP7c', 'SP7d');
    const sp7e = spEntry('SP7e', 'SP7f');
    expect(sp7c.startsWith('**SP7c — The water moves when you touch it** ('), 'the SP7c header').toBe(true);
    const lines = sp7c.split('\n');
    const eLines = sp7e.split('\n');
    expect(sp7c).toContain('**Deliverable:** "break a lake rim and watch it drain');
    expect(eLines[3], 'M:1992\'s "Received from SP5c" line, SP7e\'s since the SP7c split').toMatch(/^- Received from SP5c \(its spec §14; amended by SP5c\) \(moved from SP7c by the SP7c split\): .*256-updates-per-tick/);
    // Every item of M:1993 but R5, coastFancy, riverMouth, the CI work item and `C7.waterWall`/wallFront5.
    const sp7a = lines[3]!;
    const sp7aE = eLines.find((l) => l.startsWith('- Received from SP7a (via the SP7b and SP7c splits): ')) ?? '';
    expect(sp7a.startsWith('- Received from SP7a (via the SP7b and SP7c splits): the runtime sim on `fluidRules.ts` (its single step is the SP7a spec §4.1\'s); drains (unsupported flow); '), 'SP7c\'s "Received from SP7a" line').toBe(true);
    for (const phrase of ['the bench\'s flood scenario (L15) and F1\'s tick log, F2, F3', 'policy B (§8 risk 10) if SP7a\'s A2 needed it', 'a larger flooded-cave review example than `floodedUnderSea`\'s pocket one or two voxels high']) {
      expect(sp7a, `SP7c's "Received from SP7a" line names ${phrase}`).toContain(phrase);
    }
    expect(sp7aE, 'SP7e\'s "Received from SP7a" line names a pasted generated waterfall').toContain('a pasted generated waterfall then flows');
    for (const kept of ['R5', 'coastFancy', 'riverMouth', 'the CI work item', 'C7.waterWall', 'wallFront5']) {
      expect(sp7a, `${kept} is not SP7c's`).not.toContain(kept);
      expect(sp7aE, `${kept} is not SP7e's`).not.toContain(kept);
    }
    const sp7b = lines[4]!;
    expect(sp7b.startsWith('- Received from SP7b (via the SP7c split): '), 'SP7c\'s "Received from SP7b" line').toBe(true);
    for (const quote of ['"me gusta la idea de que se pueda vaciar', '"Capas finas que se conservan; mar y manantiales permanentes, sí"', '"Elijo la B"', '"Todo ok"']) {
      expect(sp7b, `the user's decision ${quote}`).toContain(quote);
    }
    // The Exit as built and SP7e's "Received from SP7c" line at SP7c's exit (the SP7c spec §16 items 20-21; rewritten in
    // place by SP7c's Task 49).
    expect(lines[5]!.startsWith('- **Exit:** as the SP7c spec §19 ('), 'the SP7c Exit').toBe(true);
    // Two lines down since SP7e's "Received from SP7d" and "from SP7f" lines (the SP7d spec §14 item 10, the SP7f spec
    // §16 item 8; rewritten in place by each).
    expect(eLines[10]).toBe('- **Cut line:** as the SP7e spec §19, in this order: the ghost\'s fluids (→ SP11); lava over water makes stone, then the current\'s push (→ SP12, each only with the user\'s word). Lava reactions beyond obsidian, cobblestone and stone (→ SP12).' + SP7E_ADDS.cutLine);
    expect(eLines[11]).toBe('- **MVP line:** after SP7e the app is a complete explorer and editor with caves, entrances and real water.');
    expect(eLines.slice(12).join('\n').trim(), 'nothing after the MVP line').toBe('');
  });

  test('§10\'s SP7d entry (SP7b spec §16 item 4)', () => {
    // SP7d's generated water fronts are SP7f's since the SP7d split (the SP7d spec §14 item 3): its header, contents and
    // "Received from SP7a" line are read from SP7f's entry.
    const sp7f = spEntry('SP7f', 'SP8a');
    const lines = sp7f.split('\n');
    expect(lines[0], 'the SP7f header').toBe('**SP7f — The generated water fronts** (M+; SP7d). Spec: `2026-12-19-sp7f-water-fronts-design.md`.');
    expect(lines[1]).toContain('`C7.waterWall`\'s final definition and bound (its row `activeFrom` \'SP7f\', approval I of the SP7d spec)');
    expect(lines[1]).toContain('the coast\'s fill');
    expect(lines[1]).toContain('a `GENERATOR_VERSION` bump');
    // The `C7.waterWall` and wallFront5 items of M:1993, with the user's quotes.
    const sp7a = lines.find((l) => l.startsWith('- Received from SP7a (via the SP7b split) (moved from SP7d by the SP7d split): `C7.waterWall`\'s final definition and bound')) ?? '';
    expect(sp7a, 'SP7f\'s "Received from SP7a" line').not.toBe('');
    expect(sp7a).toContain('the user\'s verdict on them ("quedan aceptables, anotamos para SP7b", the SP7a spec\'s Exit evidence)');
    expect(sp7a).toContain('at `wallFront5` the water still stops too early where it should keep flowing down ("en el wallFront5 todavía se nota que el agua se corta demasiado pronto cuando esperaría que siguiese fluyendo hacia abajo", Task 58)');
    expect(THRESHOLDS.C7?.waterWall?.activeFrom).toBe('SP7f');
  });

  test('§2.5\'s union (SP7b spec §16 item 5)', () => {
    const union = [...line('type SubProjectId =').matchAll(/'(SP[^']*)'/g)].map((m) => m[1]);
    expect(union).toEqual([...SUB_PROJECTS]);
    expect(union.slice(union.indexOf('SP7a'), union.indexOf('SP8a') + 1)).toEqual(['SP7a', 'SP7b', 'SP7c', 'SP7d', 'SP7e', 'SP7f', 'SP8a']);
  });

  test('§6.4\'s F1-F3, C7 and A2 rows (SP7b spec §16 item 6)', () => {
    // The parenthesis gained "SP7c" with SP7c's switch-ons (the SP7c spec §16 item 9).
    // F2's and F3's gained "SP7d" and C7's owner became SP7f, rewritten in place by SP7d (Task 25; the SP7d spec §14 item 7).
    const SP7C = ' (SP7c: `THRESHOLDS` rows from SP7a, inactive until SP7c starts; amended by SP7a, SP7b, SP7c';
    // F1's gained "SP7f" with `restState` (the SP7f spec §16 item 3), rewritten in place.
    expect(line('| F1 |'), 'F1\'s row').toContain(`${SP7C}, SP7f, SP7e) | `);
    for (const [id, end] of [['F2', ''], ['F3', ', SP7e']] as const) expect(line(`| ${id} |`), `${id}'s row`).toContain(`${SP7C}, SP7d${end}) | `);
    expect(text, 'no F row reads SP7b').not.toContain('inactive until SP7b starts');
    expect(line('| C7 |')).toContain('recorded, not gated, in SP7a, SP7f owning its final definition and bound (→ SP7f), the SP7a spec\'s rulings R24, the user\'s);');
    expect(line('| A2 |')).toContain('(`A2.contacts`, SP7e\'s reactions)');
    // SP7f's since the SP7d split (the SP7d spec's approval I).
    expect(THRESHOLDS.C7?.waterWall?.activeFrom).toBe('SP7f');
    // SP7c's first commit parked the F1-F3 parts at 'SP7e' (the SP7c spec §15.1, approval III); each returned to 'SP7c'
    // with its metric (switch-ons S1 and S2).
    for (const id of ['F1', 'F2', 'F3'] as const) {
      for (const [k, t] of Object.entries(THRESHOLDS[id] ?? {})) if (!LATER_F_PARTS.has(k)) expect(t.activeFrom, `${id}.${k}`).toBe('SP7c');
    }
    // SP7c and SP7d have started (SP7d's first commit, the SP7d spec §13). SP7f joined in its block 2 push (the SP7f
    // spec §14), SP7e in its first commit (the SP7e spec §15).
    expect(STARTED_SPS).toContain('SP7c');
    expect(STARTED_SPS).toContain('SP7d');
    expect(STARTED_SPS).toContain('SP7e');
    expect(STARTED_SPS).toContain('SP7f');
  });

  test('§4.11 and §4.12 name SP7c (SP7b spec §16 item 9)', () => {
    expect(text.split('\n')).toContain('### 4.11 Runtime fluids (SP7c\'s sim worker; edit-triggered only; D18)');
    const at = text.indexOf('### 4.12 ');
    const s412 = text.slice(at, text.indexOf('### 4.13 ', at));
    expect(s412).toContain(`schedules fluid ticks for each edited voxel and its 6 neighbours ${SP7E_ADDS.step2}`);
    expect(s412).not.toContain('(SP7b)');
  });

  test('§2.3\'s record names REC_REVEAL (SP7b spec §16 item 10)', () => {
    const lines = text.split('\n');
    const from = lines.findIndex((l) => l.startsWith('### 2.3 '));
    const to = lines.findIndex((l, i) => i > from && l.startsWith('### 2.4 '));
    const block = lines.slice(from, to).join('\n');
    expect(block).toContain('| 13 | the generated-fluid mask (bit sy set when the layer holds section sy; SP7a) |\n| 14 | `REC_REVEAL`: a byte-pool slot of the reveal table, or −1 (D\'s step 2b writes it from the proto, published with D\'s commit and released with the column; SP7b) |\n| 15 | the generated-block mask (bit sy set when the layer holds section sy; SP8b1) |\n| 16-135 |');
    expect(REC_REVEAL).toBe(14);
    // §2.5's interfaces (rulings P9, the plan's Spec correction 12; method by method against api.ts by the SP3b describe).
    const at = text.indexOf('interface ColumnWriter {');
    const writer = text.slice(at, text.indexOf('interface ProtoWriter', at));
    expect(writer).toContain('setRevealTable(words:Uint32Array|null): void /* the reveal table\'s header and entries into the record\'s byte-pool slot (int 14), allocated when there is none; null releases it through reclamation; D\'s step 2b (SP7b) */;');
    const v = text.indexOf('interface ColumnView {');
    const view = text.slice(v, text.indexOf('interface NeighborhoodReader', v));
    expect(view).toContain('revealTable(): Uint32Array|null /* the reveal table\'s 3 + count words in its slot, null when int 14 is −1 (SP7b) */ }');
  });

  test('§3.14 as built (SP7b spec §16 item 12)', () => {
    const at = text.indexOf('### 3.14 ');
    const s314 = text.slice(at, text.indexOf('### 3.15 ', at));
    expect(s314).toContain('D writes the sections whose fluid changed copy-on-write (`replaceFluid`) and keeps them as the generated-fluid layer. The settle runs in two phases (spring seeds withheld, then added; the same fixed point), and D\'s step 2b records each spring-flow voxel\'s arrival hop (SP7b).');
  });

  test('the Region cache paragraph names format 6: the reveal table after aux B (SP7b spec §16 item 10; rulings R17; regionCache.test.ts pins the constant)', () => {
    const line = text.split('\n').find((l) => l.startsWith('**Region cache** (`cache.ts`)'));
    expect(line).toContain('Format 5 adds the final fluid and the generated-fluid layer of the sections D\'s settle changed (amended by SP7a). Format 6 adds the reveal table\'s words after aux B when record int 14 (`REC_REVEAL`) holds a slot, and the slot\'s presence joins the rebuild check (amended by SP7b).');
  });

  test('the Region cache paragraph names format 7: the generated-block layer (SP8b1 spec §4.5; regionCache.test.ts pins the constant)', () => {
    const line = text.split('\n').find((l) => l.startsWith('**Region cache** (`cache.ts`)'));
    expect(line).toContain('Format 7 adds the generated-block layer\'s sections (amended by SP8b1).');
  });

  test('§3.14\'s reactions are SP7c\'s, SP7e\'s since the SP7c split (SP7b spec §16 item 12)', () => {
    const at = text.indexOf('### 3.14 ');
    const s314 = text.slice(at, text.indexOf('### 3.15 ', at));
    expect(s314).toContain('merged per voxel with lava winning (a contact, kept `unsettled` for SP7e\'s reactions; since SP8b1 D turns each to rock');
    expect(s314).not.toContain('SP7b\'s reactions');
  });

  test('the bench route names SP7b\'s reveal leg (LR) and SP7c\'s flood (SP7b spec §16 item 13)', () => {
    // Task 1's first part rewritten in place on the full clause with SP7b's LR (rulings P49), and again with SP7c's L15
    // as built (SP7c spec §16 item 17).
    const bench = line('**Bench route `?bench=<preset>`');
    expect(bench).toContain('(SP4b: `?bench=medium`, 95 s, plains, mountains and ocean along straight legs at 20, 96 and 384 blocks/s with turns, a hover and a live RD change; SP6a adds the cave scenario, SP7b the reveal leg (LR), SP7c the flood (L15): a closed flooded cave\'s rim broken into the dry cave net below it through the edit path, then 20 s flying a loop facing the rim while the water moves, with scripted clicks).');
    expect(bench).not.toContain('SP7b the flood');
  });

  test('§8\'s risks 10, 15 and 16 (SP7b spec §16 item 14)', () => {
    const r10 = line('10. **Truncated settle fronts that look like walls.**');
    // The owner is SP7f's since the SP7d split, rewritten in place by SP7d (Task 27a; the SP7d spec §14 item 11).
    expect(r10).toContain('policy B needs SP7c (the sim\'s ticks); `C7.waterWall`\'s final definition and bound are SP7f\'s (moved from SP7d by the SP7d split, approval I; amended by SP7d), with the user\'s verdict on the fronts SP7a recorded ("quedan aceptables, anotamos para SP7b").');
    expect(r10).not.toContain('which also owns');
    expect(line('15. **Scope creep.**')).toContain('After SP7e the app is a complete explorer and editor with water.');
    expect(line('16. **Reveal cost while flying (SP7b).**')).toBe('16. **Reveal cost while flying (SP7b).** Index writes and caps on the main thread and the iGPU; `reveal.frame`, the LR leg and every G1 cell (the Iris Xe; `docs/backlog.md`, "Stutter under heavy editing on the Iris Xe").');
    // The risks after it renumbered, in order (u16 block states, audio autoplay), then SP7c's risk 19 (the SP7c spec §16
    // item 14; rewritten in place by SP7c's Task 47).
    const s8 = text.slice(text.indexOf('## 8. Risks'), text.indexOf('## 9. '));
    expect([...s8.matchAll(/^(\d+)\. \*\*/gm)].map((m) => Number(m[1]))).toEqual(Array.from({ length: 19 }, (_, i) => i + 1));
    expect(s8).toContain('\n17. **u16 block states.**');
    expect(s8).toContain('\n18. **Audio autoplay and CPU.**');
    expect(s8).toContain('\n19. **The drain\'s pace and look (SP7c).**');
  });

  test('the Default receivers and SP12\'s lines, §18\'s four SP7b items delivered (SP7b spec §16 item 15; the exit wording)', () => {
    const receivers = line('**Cut lines.**');
    expect(receivers).toContain('SP7e extra lava reactions → SP12;');
    expect(receivers).not.toContain('SP7b extra lava reactions');
    // At the exit (Task 39 Step 0) §18's four items, in its order and with its receivers, each "(delivered in SP7b, so
    // nothing moved)": none was cut (the SP7b entry's Cut line, item 2's test). They follow SP7e's entry, SP7c's before the
    // SP7c split (SP7a's and SP6b's
    // pins hold their neighbours). Read form-agnostically: every receiver entry naming an SP7b item ("SP7b … →") is one
    // of these four, so no other SP7b entry, in any wording, sits in the line.
    const entries = ['SP7b Fancy facets → SP11', 'SP7b reveal leg → SP11', 'SP7b masked readers → SP7c', 'SP7b lava reveal → SP7c'].map((e) => `${e} (delivered in SP7b, so nothing moved)`);
    // Since SP7c's exit (the SP7c spec §16 item 13; rewritten in place by SP7c's Task 49) SP7c's two cut-line entries sit
    // between SP7e's and these (the SP7c describe's item 2 test pins them).
    expect(receivers).toMatch(/SP7e extra lava reactions → SP12; (?:SP7c [^;]*; )*SP7b Fancy facets → SP11/);
    expect(receivers).toContain(`${entries.join('; ')}; SP10 seed sweep`);
    expect([...receivers.matchAll(/SP7b [^;→]*→[^;]*/g)].map((m) => m[0]), 'the receivers\' SP7b entries').toEqual(entries);
    const sp12 = sp12Entry();
    expect(sp12).toContain('`C7.waterWall` (→ SP7f, by the SP7d split: the SP7a spec\'s rulings R24 item 1; amended by SP7a)');
    expect(sp12).toContain('extra lava reactions (via SP7e).');
    expect(sp12).not.toMatch(/→ SP7b:|via SP7b/);
  });

  test('SP7a\'s Received from SP6a hand-offs (SP7b spec §16 item 16)', () => {
    const received = spEntry('SP7a', 'SP7b').split('\n').find((l) => l.startsWith('- Received from SP6a (its spec §14; amended by SP6a):')) ?? '';
    expect(received).toContain('`C7.waterWall` read after settle and recorded, its final definition and bound → SP7b; SP7d since the SP7b split, the SP7a spec\'s rulings R24 item 1);');
    expect(received.endsWith('the bench\'s flood scenario after L13 (→ SP7b; SP7c since the SP7b split).'), 'the flood scenario\'s hand-off, last').toBe(true);
  });

  test('the critical path, parallelism, visible value and SP8a (SP7b spec §16 item 20)', () => {
    // The controller's call (i): the critical path is unchanged and SP8b keeps SP7a and SP8a (SP8b1 since the SP8b split).
    expect(line('Critical path: ')).toContain('SP6b → SP7a → SP8b1');
    expect(line('Critical path: ')).not.toMatch(/SP7[bcd]/);
    expect(spEntry('SP8b1', 'SP8b2').split('\n')[0]).toContain('(L; SP7a, SP8a)');
    const parallel = line('In parallel: ');
    // SP7e after SP7c since the SP7c split (the SP7c spec §16 item 6); SP7e and SP7f after SP7d since the SP7d split (the
    // SP7d spec §14 item 8).
    expect(parallel).toContain('SP7b and SP7c after SP7a, in that order, then SP7d after SP7c, then SP7e and SP7f after SP7d in either order (alongside SP8a/SP8b1; SP7f and SP8b1 both bump `GENERATOR_VERSION`, and whichever merges second records from the other\'s push);');
    expect(parallel).toContain('SP8a\'s texture parts after SP4a (alongside SP4b-SP7f;');
    expect(spEntry('SP8a', 'SP8b1').split('\n')[0]).toContain('the texture parts can run in parallel with SP5a-SP7f)');
    expect(line('Visible value in every SP: ')).toContain('water in SP7a, the water seen falling in SP7b, lakes that drain and falls that pull back in SP7c, big lakes that stay full and a bucket that leaves nothing behind in SP7d, lava and the tools meeting the water in SP7e, the water fronts in SP7f.');
    // The MVP line is SP7c's, not SP7b's (item 3), and SP7e's since the SP7c split (the SP7c spec's approval IV).
    expect(spEntry('SP7e', 'SP7f')).toContain('**MVP line:** after SP7e the app is a complete explorer and editor with caves, entrances and real water');
    expect(spEntry('SP7c', 'SP7d')).not.toContain('MVP line');
    expect(spEntry('SP7b', 'SP7c')).not.toContain('MVP line');
  });

  test('§6.4\'s F4 row with its caves parts, after F3, which THRESHOLDS holds max 0 activeFrom SP7b (SP7b spec §16 item 11)', () => {
    const rows = text.split('\n');
    const at = rows.findIndex((l) => l.startsWith('| F4 |'));
    expect(at, 'no F4 row in §6.4').toBeGreaterThan(-1);
    expect(rows[at - 1]!.startsWith('| F3 |'), 'F4 follows F3').toBe(true);
    const cells = rows[at]!.split(' | ');
    expect(cells[1]!.startsWith('the natural reveal (SP7b): over the caves regions\' interiors (the default, presets and biomes groups), D\'s reveal tables against the replay reference (`referenceReveal`, ')).toBe(true);
    const parts = ['arrivalMismatch', 'standingAnimated', 'finalBytes', 'isolated', 'springMisses', 'springFalseHits', 'truncatedColumns'];
    let from = 0;
    for (const part of parts) {
      const i = cells[1]!.indexOf(`\`${part}\``, from);
      expect(i, `§6.4's F4 row does not name \`${part}\` after the previous part`).toBeGreaterThan(-1);
      from = i;
    }
    expect(cells[1]).toContain('adjacent springs stay A5\'s `adjacentSprings`');
    expect(cells[1]).toContain('recorded `tableBytesMax`, `tableColumnsShare`, `crossColumnMeets`, `lavaRevealMaxS`, ');
    expect(cells[2]).toBe(F4_BOUNDS);
    // Contact rock's seams at the chunk borders (the user, 2026-12-31; SP8b1 spec §6): 18 and 14, every other part 0.
    const seams: Readonly<Record<string, number>> = { arrivalMismatch: 18, standingAnimated: 14 };
    for (const part of parts) expect(THRESHOLDS.F4?.[part], `THRESHOLDS.F4.${part}`).toEqual({ max: seams[part] ?? 0, activeFrom: 'SP7b' });
    // The caves parts first, then Task 15's render parts (the next test).
    expect(Object.keys(THRESHOLDS.F4 ?? {}).slice(0, parts.length)).toEqual(parts);
    const ids = readFileSync(fileURLToPath(new URL('../../src/core/ids.ts', import.meta.url)), 'utf8');
    expect(ids).toContain("| 'F1' | 'F2' | 'F3' | 'F4'\n");
  });

  test('§6.4\'s F4 row with its render parts and R7\'s wording (SP7b spec §16 item 11)', () => {
    const rows = text.split('\n');
    const f4 = rows.find((l) => l.startsWith('| F4 |'));
    expect(f4, 'no F4 row in §6.4').toBeDefined();
    const cells = f4!.split(' | ');
    expect(cells[1]).toContain('/ `truncatedColumns` (tables over one slot); its render parts over R1\'s spring window meshed with no offset done: `endFaces` (R1\'s `hiddenEmitted` and `visibleMissing` of the revealing mesh in its final state, every listed quad shown and every cap hidden; the cutout faces kept by D30 counted apart) / `capOverlap` (coplanar overlapping fluid quads, listed or unconditional, that can be visible at one moment for some start times of the linked sets); recorded `tableBytesMax`, `tableColumnsShare`, `crossColumnMeets`, `lavaRevealMaxS`, `revealQuadRatio`, `capsPerVoxel`, `cutoutKept` (amended by SP7b)');
    expect(cells[2]).toBe(F4_BOUNDS);
    for (const part of ['endFaces', 'capOverlap']) expect(THRESHOLDS.F4?.[part], `THRESHOLDS.F4.${part}`).toEqual({ max: 0, activeFrom: 'SP7b' });
    expect(Object.keys(THRESHOLDS.F4 ?? {})).toEqual([
      'arrivalMismatch', 'standingAnimated', 'finalBytes', 'isolated', 'springMisses', 'springFalseHits', 'truncatedColumns', 'endFaces', 'capOverlap',
    ]);
    const r7 = rows.find((l) => l.startsWith('| R7 |'));
    expect(r7).toContain('(edit/fluid remeshes, including the static remesh after a reveal, and fluid reveals inside a revealed row excluded; amended by SP7b)');
    expect(r7).not.toContain('(edit/fluid remeshes excluded)');
  });

  test('§6.4\'s G1 row names LR\'s parts and their bounds, which THRESHOLDS holds activeFrom SP7b (SP7b spec §16 item 11)', () => {
    const g1 = text.split('\n').find((l) => l.startsWith('| G1 |'));
    expect(g1, 'no G1 row in §6.4').toBeDefined();
    const cells = g1!.split(' | ');
    expect(cells.length, 'G1\'s row has three cells').toBe(3);
    // LR's four parts, at G1's bounds (no new bound; SP7b spec §13.4, D24), in the definition cell after SP6a's.
    const parts: Array<[part: string, max: number]> = [['revealP95', 16.7], ['revealOver33', 0], ['revealMainP95', 6], ['revealGpuMB', 150]];
    let from = cells[1]!.indexOf('(the SP6a spec §10.6, D29; amended by SP6a)');
    expect(from, 'SP6a\'s G1 sentence first').toBeGreaterThan(-1);
    for (const [part, max] of parts) {
      const i = cells[1]!.indexOf(`\`${part}\``, from);
      expect(i, `§6.4's G1 row does not name \`${part}\` after the previous part`).toBeGreaterThan(-1);
      from = i;
      expect(THRESHOLDS.G1?.[part], `THRESHOLDS.G1.${part}`).toEqual({ max, activeFrom: 'SP7b' });
    }
    expect(Object.keys(THRESHOLDS.G1 ?? {}).filter((p) => THRESHOLDS.G1?.[p]?.activeFrom === 'SP7b')).toEqual(parts.map(([p]) => p));
    expect(cells[1]).toContain('; SP7b re-measures every Chrome cell on its code into `assets/sp7b/` and gates the bench\'s reveal leg LR (`revealP95`, `revealOver33`, `revealMainP95`, `revealGpuMB`, `G1.reveal`; the run with the simulation distance at the RD recorded) (the SP7b spec §13.4, D24; amended by SP7b)');
    // SP7c's L15 clause follows (the SP7c spec §16 item 9, pinned in the SP7c describe), so the pin ends at SP7b's own words.
    expect(cells[2]).toContain('; the reveal leg LR: frame p95 ≤ 16.7 ms, no frame > 33 ms, main thread p95 ≤ 6 ms, GPU ≤ 150 MB (SP7b, G1\'s bounds; its write, upload, remesh and memory figures recorded, the SP7b spec §13.4)');
  });

  test('§6.4\'s R5 row gated from SP7b on quick and full at the checkpoint\'s bound, which THRESHOLDS holds (SP7b spec §16 item 11)', () => {
    // Moved from the SP7a describe's §16 item 13 test at the R5 checkpoint (Task 25; the plan's Spec correction 10). R5
    // was record-only in SP7a (SP7a spec §6.5's rulings R26 item 1) and parked at 'SP7c' by SP7b's first commit; after
    // L1 and L2 the bound is the larger of quick's and full's readings rounded up to the next 0.05, fast recorded (the
    // user's Point 2 (a); SP7b spec §9.1, D25): quick 0.2643, full 0.2880 → 0.30. SP8b1's ice takes flat water out of the
    // sample: 0.31 (the user, 2026-12-31; its spec §6).
    const r5 = THRESHOLDS.R5?.waterQuadsPerFace;
    expect(r5).toEqual({ max: 0.31, activeFrom: 'SP7b', tiers: ['quick', 'full'] });
    expect(line('| R5 |')).toBe(`| R5 | water surface quads per face | ≤ ${r5!.max!.toFixed(2)} on quick and full, fast recorded (recorded from SP4a; gated from SP7b, amended by SP7a, SP7b; 0.30 before SP8b1, whose ice covers the flat water, amended by SP8b1) |`);
    expect(STARTED_SPS).toContain('SP7b');
  });

  test('D18 is amended for the natural reveal, its spill clause as D31 ended (SP7b spec §16 item 7; the exit wording)', () => {
    // D31's stretch was dropped (the SP7b spec's Exit evidence, "D31's outcome: the stretch dropped"; rulings R39), so the
    // exit keeps "standing water and its spills are never animated", not the landed form.
    expect(line('| D18 |')).not.toContain('of its spills only the falls spilled by lakes and flooded caves are revealed');
    // SP7c appends its sentence (the SP7c spec §16 item 15; the SP7c describe's pin).
    expect(line('| D18 |')).toBe('| D18 | Runtime fluids are **edit-triggered only**; truncated generation fronts stay frozen until an edit touches them (fallback policy in §8). Generated spring flows are **revealed**, not simulated: the first time a spring\'s column enters the simulation distance, its settled flow (water or lava) appears voxel by voxel at the tick the flow reaches it from the spring at the sim\'s speeds (water 5, lava 30 ticks a step at 20 TPS), and ends exactly in the generated state. Nothing is written to the world, the goldens or the saves; standing water and its spills are never animated; a revealed spring does not replay (SP7b; the user, 2026-11-28). Water the sim moves is edit-caused and saved as diffs and pending ticks; a world opens frozen and stays as generated until an edit touches it (SP7c).' + SP7E_ADDS.d18 + ' |');
    // §9's rejected "natural ticks + lineage bit" stays, noted.
    expect(line('| runtime fluids |')).toBe('| runtime fluids | edit-triggered only (the reveal replays generated state; it is not natural ticks: SP7b) | natural ticks + lineage bit (sim storms entering sim distance; world ≠ gen + diffs) |');
  });

  test('§4.11\'s reveal paragraph (SP7b spec §16 item 9)', () => {
    const at = text.indexOf('### 4.11 ');
    const s411 = text.slice(at, text.indexOf('### 4.12 ', at));
    const para = s411.split('\n').find((l) => l.startsWith('**The reveal (SP7b).** '));
    expect(para, 'no reveal paragraph in §4.11').toBeDefined();
    expect(para).toBe('**The reveal (SP7b).** Generated spring flows are replayed, not ticked (D18; the SP7b spec §3-§5). D\'s step 2b records, from the proto, each spring-flow voxel\'s arrival hop: the settle runs in two phases (spring seeds withheld, then added; the same fixed point), and a layered search over the rule offers from each spring column gives each voxel that only phase 2 fills its least hop, ties to the lowest world key, with the links between spring columns whose flows meet; the table sits in one byte-pool slot (record int 14, `REC_REVEAL`), hashed by no golden. The mesher keys each listed voxel\'s quads by (spring offset, hop) for the offsets a MESH request\'s `revealDone` leaves not done, closes a flow\'s leading edge with front caps, and lists those quads in the payload. The page\'s reveal manager (`render/reveal.ts`, on the main thread) keeps each spring column unseen, revealing or done in a session map, linked spring columns sharing one start (T0); a set starts at the first live frame where a member lies within the simulation distance and every column of its members\' 3 × 3 inside the MESH disc is shown; its listed quads are written at their hops\' times (water 0.25 s a hop, lava 1.5 s) on a clock of clamped drawn-frame steps, through `writeQuads` on RegionBatch and RegionMesh, a hidden quad being six copies of its row\'s first vertex; once a set is done, each column listing it is remeshed static, one per frame on the ordinary MESH lane (an opened world\'s, all in its first frame; amended by SP8a). A spring seen in the session never replays; when a saved world with a saved pose is opened, its falls around the camera are shown complete (a world just created, with no pose yet, reveals as a new one), as are the falls an edit touches; nothing is saved.');
    // After the activation rule, before the limits.
    expect(s411.indexOf('**Activation.**')).toBeLessThan(s411.indexOf(para!));
    expect(s411.indexOf(para!)).toBeLessThan(s411.indexOf('**Limits:**'));
  });

  test('§4.8\'s sim distance ≤ RD (SP7b spec §16 item 8)', () => {
    const at = text.indexOf('### 4.8 Lighting');
    const s48 = text.slice(at, text.indexOf('### 4.9 ', at));
    // SP7c's check became the page's holds (the SP7c spec §16 item 11; the SP7c describe's pin).
    expect(s48).toContain('- it spans at most the 3×3 Published columns (the sim distance is ≤ RD, a user setting; the page holds the sim disc\'s 3 × 3 (`simHolds`, SP7c));');
    expect(s48).not.toContain('RD−2');
  });

  test('§4.11\'s limits and §4.16\'s reading (SP7b spec §16 item 9)', () => {
    const at = text.indexOf('### 4.11 ');
    const s411 = text.slice(at, text.indexOf('### 4.12 ', at)).split('\n');
    const limits = s411.indexOf('**Limits:**');
    expect(limits, 'no **Limits:** in §4.11').toBeGreaterThan(0);
    expect(s411[limits + 1]).toBe('- simulation distance: a user setting from 2 to the render distance, never above it (the user, SP7b), default 6 (Medium) clamped to RD; it bounds SP7b\'s reveal (an unseen fall beyond it shows only its spring\'s notch) and SP7c\'s ticks;');
    expect(s411.join('\n')).not.toContain('RD−2');
    const at416 = text.indexOf('### 4.16 Graphics presets');
    const s416 = text.slice(at416, text.indexOf('### 4.17 ', at416)).split('\n');
    // The row stays; it is read as the presets' defaults, each clamped to RD, the user's setting overriding.
    expect(s416).toContain('| sim distance | 4 | 6 | 8 | 8 |');
    expect(s416).toContain('- The sim distance row holds the presets\' defaults, each clamped to RD, the user\'s setting overriding (SP7b: Settings › Graphics\' "Simulation distance", 2 … RD, default Medium\'s 6); only Medium exists until SP11, which adds Low 4, High 8 and Ultra 8.');
  });

  test('master §4.4 as built: ceiling-full for sources, the face rule and the corner code (SP7b spec §16 item 10)', () => {
    // Task 22 (SP7b spec §9.2, D11): the SP7a corner rule's exact pin moved here on the new text (Spec correction 10);
    // the face rule's pin is rewritten in place in the SP7a describe.
    const at = text.indexOf('**Fluid mesh:**');
    expect(at, 'no **Fluid mesh:** block in §4.4').toBeGreaterThan(text.indexOf('### 4.4 '));
    const block = text.slice(at, text.indexOf('**Vertex = 8 B**', at)).split('\n');
    expect(block.find((l) => l.startsWith('- Top corner height')), 'the corner rule with ceiling-full').toBe('- Top corner height (SP7a, its spec §6.1, Minecraft\'s average): over the up to 4 voxels around the corner at the voxel\'s y, 1 if any holds the same fluid with the same fluid above, or is a source under a PASS-opaque block with a full down face (ceiling-full, SP7b); else the weighted mean of their heights h (1 when falling, else (8 − level)/9, so a source is 8/9), a height ≥ 0.8 weighing 10 and any other voxel of that fluid 1, a passable fluid-free voxel counting 0 with weight 1, a solid voxel or the other fluid not counted; rounded to ninths as `cornerDrop` = round((1 − h)·9), clamped to 0 … 8. The 4 voxels are read in one world order, so neighbouring quads (and sections) share their corners exactly. A voxel with the same fluid above, a source under such an occluder, or falling, is full height. Flat tops (four equal drops) merge greedily; sloped tops merge only where coplanar (SP7b, its spec §9.3, D12): identical drop tuples merge in the greedy masks under a "sloped" key bit (so never with a flat top), then the slice\'s remaining single sloped tops grow rectangles while every member\'s four drops lie on one affine field in ninths, with equal light, `depth` and key C; a sloped top is split along the diagonal joining the two corners of lower summed height (a merged one over its rectangle\'s corners).');
    expect(text, 'the SP7a corner rule without ceiling-full is gone').not.toContain('- Top corner height (SP7a, its spec §6.1, Minecraft\'s average): over the up to 4 voxels around the corner at the voxel\'s y, 1 if any holds the same fluid with the same fluid above; else the weighted mean of their heights h (1 when falling, else (8 − level)/9, so a source is 8/9), a height ≥ 0.8 weighing 10 and any other voxel of that fluid 1, a passable fluid-free voxel counting 0 with weight 1, a solid voxel or the other fluid not counted; rounded to ninths as `cornerDrop` = round((1 − h)·9), clamped to 0 … 8. The 4 voxels are read in one world order, so neighbouring quads (and sections) share their corners exactly. A voxel with the same fluid above, or falling, is full height. Flat tops (four equal drops) merge greedily; a sloped top is one quad per voxel, split along the diagonal joining the two corners of lower summed height.');
    const s44 = text.slice(text.indexOf('### 4.4 '), text.indexOf('**Fluid mesh:**'));
    expect(s44).toContain('is drawn under an occluder too unless it is a source, which is drawn full (ceiling-full, SP7b), since it never reaches the plane it shares with the block above;');
  });

  test('master §4.4 as built: the coplanar sloped-top merge (SP7b spec §16 item 10)', () => {
    // Task 23 (SP7b spec §9.3, D12): the corner rule's last sentence; the whole bullet is pinned by Task 22's test above.
    const at = text.indexOf('**Fluid mesh:**');
    expect(at, 'no **Fluid mesh:** block in §4.4').toBeGreaterThan(text.indexOf('### 4.4 '));
    const block = text.slice(at, text.indexOf('**Vertex = 8 B**', at)).split('\n');
    const corner = block.find((l) => l.startsWith('- Top corner height'));
    expect(corner, 'the corner rule').toBeDefined();
    expect(corner).toContain('Flat tops (four equal drops) merge greedily; sloped tops merge only where coplanar (SP7b, its spec §9.3, D12): identical drop tuples merge in the greedy masks under a "sloped" key bit (so never with a flat top), then the slice\'s remaining single sloped tops grow rectangles while every member\'s four drops lie on one affine field in ninths, with equal light, `depth` and key C; a sloped top is split along the diagonal joining the two corners of lower summed height (a merged one over its rectangle\'s corners).');
    expect(text, 'one quad per sloped top is gone').not.toContain('a sloped top is one quad per voxel');
  });

  test('master §4.4 as built: reveal keys, caps and kept cutout faces (SP7b spec §16 item 10)', () => {
    const at = text.indexOf('**Fluid mesh:**');
    expect(at, 'no **Fluid mesh:** block in §4.4').toBeGreaterThan(text.indexOf('### 4.4 '));
    const block = text.slice(at, text.indexOf('**Vertex = 8 B**', at)).split('\n');
    expect(block.find((l) => l.startsWith('- Reveal meshes (SP7b')), 'the reveal meshes, after the still surfaces').toBe('- Reveal meshes (SP7b, its spec §4.1-§4.2, D9, D21, D30): for the 3 × 3 spring offsets a MESH request\'s `revealDone` leaves not done, every quad of a voxel the reveal tables list carries a reveal key (offset << 12 | hop) in merge key C (water\'s bits 13 up, lava\'s whole key; never in a vertex word), so it merges only within one arrival, and the payload lists it (row, quad, show, hide). Front caps close a flow\'s leading edge: for adjacent voxels u and t of one fluid whose keys differ, t listed, a cap where u is static or earlier on the same offset, and in each direction between two offsets; the cap is u\'s face toward t as against a dry neighbour (a side up to u\'s corners, or only from u\'s bottom up to its strip\'s bottom vertices where u has a strip toward t; a top at u\'s corners; a full down face), emitted 1 × 1, never merged, listed with show = u\'s key (or always) and hide = t\'s key. A cutout face (and a box face) toward a fluid voxel listed for a not-done offset is kept, as against air (D30). With every offset done no key, cap or kept face is emitted: static meshes are unchanged (amended by SP7b).');
  });

  test('master §4.6 as built: water(tier)\'s damped up-face normal at Fancy (SP7b spec §16 item 10)', () => {
    // Task 24 (SP7b spec §9.4, D13): the clause names the shader's FACET_K, which a unit test bounds to [0.3, 0.7].
    const s46 = text.slice(text.indexOf('### 4.6 '), text.indexOf('### 4.7 '));
    const list = s46.split('\n').find((l) => l.startsWith('`createMaterialSystem(settings)` returns '));
    expect(list, 'no material list in §4.6').toBeDefined();
    expect(list).toContain('`water(tier)` (one program for every tier: a `waterTier` uniform branches, SP7a; at Fancy an up face\'s derivative normal n is damped to `normalize(mix(±up, n, 0.3))`, the up axis on n\'s side, before the ripples and the Fresnel, so a spill rim\'s steep sloped triangles shade like the flat water around them, SP7b, its spec §9.4 and D13), `lava`');
    const k = /const float FACET_K = ([0-9.]+);/.exec(WATER_FRAGMENT)?.[1];
    expect(k, 'the shader\'s FACET_K').toBeDefined();
    expect(list, 'the master names the shader\'s k').toContain(`normalize(mix(±up, n, ${k}))`);
    expect(text, 'the SP7a parenthesis alone is gone').not.toContain('a `waterTier` uniform branches, SP7a), `lava`');
  });

  test('§10\'s coastFancy wording as measured in SP7b, and the SP7a spec\'s §17 amended by a dated note (SP7b spec §16 item 18)', () => {
    const measured = '(measured in SP7b: dry pits below sea level beside the sea, `dryPitsBelowSea`, filled only by the settle\'s capped spill; the slivers are those rims\' sloped tops; the fill needs a generator change, → SP7d)';
    const old = '(read from the screenshots, not measured)';
    const received = spEntry('SP7b', 'SP7c').split('\n').find((l) => l.startsWith('- Received from SP7a (its spec §17; amended by SP7a; redistributed by SP7b): ')) ?? '';
    expect(received).toContain(`the shape is the SP7a spec §6.1-§6.2's heights, corners and sloped tops ${measured}; `);
    expect(text, 'the master no longer reads the coast\'s shape from the screenshots').not.toContain(old);
    // The SP7a spec is amended by a dated note under its §17's SP7b item, not rewritten: the bullet keeps SP7a's words.
    const sp7a = readFileSync(`${ROOT_DIR}docs/superpowers/specs/2026-11-17-sp7a-water-design.md`, 'utf8');
    const s17 = sp7a.slice(sp7a.indexOf('\n## 17. Notes handed to later SPs\n'), sp7a.indexOf('\n## 18. Cut line\n')).split('\n');
    const at = s17.findIndex((l) => l.startsWith('- **SP7b:** '));
    expect(at, 'the SP7a spec §17 has no SP7b bullet').toBeGreaterThan(-1);
    expect(s17[at], 'the bullet keeps SP7a\'s parenthesis').toContain(`the shape is §6.1-§6.2's heights, corners and sloped tops ${old}`);
    expect(s17[at + 1]).toBe('  - *Note (2026-12-02, SP7b; the SP7b spec §9.5 and §16 item 18):* the coast\'s shape above was measured in SP7b, not read from the screenshots: the gaps are dry pits below sea level beside the sea (`dryPitsBelowSea`), filled only by the settle\'s capped spill; the slivers are those rims\' sloped tops; the fill needs a generator change, → SP7d. This note amends the parenthesis "(read from the screenshots, not measured)" above, which stays as SP7a wrote it.');
  });

  test('§7 as measured in SP7b: reveal.frame, decorate.column, mesh.section and the LR leg, each against the baselines, the bench files and its gate (SP7b spec §16 item 19)', () => {
    const measured = line('- **Measured in SP7b** (amended by SP7b): ');
    // After SP7a's line, before SP7c's (the SP7c spec §16 item 18; rewritten in place by SP7c's Task 47) and the kill criterion.
    expect(text).toContain(`${line('- **Measured in SP7a** (amended by SP7a): ')}\n${measured}\n${line('- **Measured in SP7c** (amended by SP7c): ')}\n${line('- **Measured in SP7f** (amended by SP7f): ')}\n- **Kill criterion:** `);
    // Each Node row is a bench row; its p50 is the baseline as recorded at the SP7b spec's Task 27 (commit 64cffe0d's
    // test/baselines.json, nsPerEval to 3 decimals in ms). Pinned as literals: every later bench:record rewrites the live
    // file (SP7c Task 39 did), while §7's SP7b line keeps SP7b's figures (SP7c rulings R37).
    const sp7bRecord: Readonly<Record<string, string>> = { 'decorate.column': '1.221', 'reveal.table': '0.071', 'mesh.section': '0.333', 'reveal.frame': '0.017' };
    const rows: readonly string[] = BENCH_ROWS;
    for (const row of ['decorate.column', 'reveal.table', 'mesh.section', 'reveal.frame']) {
      expect(rows, `${row} is a bench row`).toContain(row);
      const p50 = new RegExp(`\`${row.replace('.', '\\.')}\`[^;]*? p50 ([0-9.]+) ms`).exec(measured)?.[1];
      expect(p50, `§7 states ${row}'s p50`).toBeDefined();
      expect(p50, `${row}'s p50 is SP7b's recorded baseline`).toBe(sp7bRecord[row]);
    }
    // The gates it names are the bench's.
    expect(measured).toContain(`gated at p50 ≤ ${MESH_P50_MAX_MS.toFixed(1)} ms, p99 ≤ ${MESH_P99_MAX_MS} ms by \`MESH_P50_MAX_MS\` and \`MESH_P99_MAX_MS\``);
    expect(measured).toContain(`gated at p95 ≤ ${REVEAL_FRAME_P95_MAX_MS} ms (read through p99) by \`REVEAL_FRAME_P95_MAX_MS\``);
    expect(measured).toContain('recorded against the D row\'s 3 / 8 ms');
    expect(line('| D |')).toContain('≤ 3 / 8');
    // LR: the committed bench file's and the sim = RD file's G1 parts, and G1's bounds.
    const sp7b = (f: string): { reveal?: RevealOf } => JSON.parse(readFileSync(`${ROOT_DIR}docs/superpowers/specs/assets/sp7b/${f}`, 'utf8')) as { reveal?: RevealOf };
    const lr = revealFigures(sp7b('bench-iris-chrome.json')).gate;
    const rd = revealFigures(sp7b('bench-iris-chrome-sim-rd.json')).gate;
    const stated = /`revealP95` ([0-9.]+) ms, `revealOver33` (\d+), `revealMainP95` ([0-9.]+) ms, `revealGpuMB` ([0-9.]+) MB, gated at ≤ ([0-9.]+) ms, (\d+), ≤ (\d+) ms and ≤ (\d+) MB \(G1's bounds\); with the simulation distance at the RD \(`assets\/sp7b\/bench-iris-chrome-sim-rd\.json`, recorded, not gated\) ([0-9.]+) ms, (\d+), ([0-9.]+) ms and ([0-9.]+) MB\./.exec(measured);
    expect(stated, '§7 states LR\'s four parts, their bounds and the sim = RD run').not.toBeNull();
    const n = stated!.slice(1).map(Number);
    const parts = ['revealP95', 'revealOver33', 'revealMainP95', 'revealGpuMB'] as const;
    parts.forEach((k, i) => {
      expect(Math.abs(n[i]! - lr[k]), `LR's ${k} as measured`).toBeLessThan(0.006);
      expect(n[4 + i], `LR's ${k} bound is G1's`).toBe(THRESHOLDS.G1?.[k]?.max);
      expect(Math.abs(n[8 + i]! - rd[k]), `sim = RD's ${k} as measured`).toBeLessThan(0.006);
    });
  });

  test('§6.4\'s F4 row at the exit: no spill parts, `standingAnimated` unwidened, as D31 was dropped (SP7b spec §16 item 11; the exit wording)', () => {
    // The stretch's spill parts and `standingAnimated`'s widened meaning join F4's row only if D31 lands; it was dropped
    // (rulings R39), so the row and THRESHOLDS hold the nine parts of Tasks 13 and 15 and nothing of the stretch.
    const f4 = line('| F4 |');
    expect(f4).not.toMatch(/spill/i);
    expect(f4).toContain('/ `standingAnimated` (listed voxels whose origin is not a spring) /');
    expect(Object.keys(THRESHOLDS.F4 ?? {}).filter((p) => /spill/i.test(p)), 'no spill part in THRESHOLDS.F4').toEqual([]);
  });

  test('the later SPs\' "Received from SP7b" lines at the exit (SP7b spec §16 item 21; the exit wording)', () => {
    const SP7B = '- Received from SP7b (its spec §17; amended by SP7b): ';
    const SP7A = '- Received from SP7a (its spec §17; amended by SP7a): ';
    const receivedOf = (id: SubProjectId, entry: string): string => {
      const lines = entry.split('\n');
      const at = lines.findIndex((l) => l.startsWith(SP7B));
      expect(at, `${id} has a "Received from SP7b" line`).toBeGreaterThan(-1);
      expect(lines.filter((l) => l.startsWith(SP7B)).length, `${id} has one "Received from SP7b" line`).toBe(1);
      return lines[at]!;
    };
    // SP8a, SP8b2 (SP8b's until the SP8b split), SP8c2 (SP8c's until the SP8c split) and SP11: each line right after the entry's "Received from SP7a" line
    // (SP7a's §17 notes' pattern).
    const later: Array<[id: SubProjectId, entry: string, line: string]> = [
      ['SP8a', spEntry('SP8a', 'SP8b1'), `${SP7B}once cutout content can sit beside spring flows, a face a column keeps toward a flow a neighbour column lists must survive that set's static remesh (the SP7b spec §4.2's known gap), so the column's record references the neighbour sets its kept faces face; R1's brute force (\`bruteFaces\`, \`test/harness/refs.ts\`) gains SP5a's cutout-versus-fluid cull, with a fixture of glass beside a listed flow; the shared occluder tables: \`occludesDown\` (\`src/world/blocks/fluidRules.ts\`, the eye's and the walk's ceiling-full test) reads the registry's tables while the mesher reads the injected \`MeshTables\`, so if SP8a injects different tables the eye and the walk must follow the mesh's.`],
      ['SP8b2', spEntry('SP8b2', 'SP8b3'), `${SP7B}SP8a's first two SP7b notes when decorate content (trees and plants beside falls) enters generation: a face kept toward a neighbour column's listed flow survives that set's static remesh, and R1's brute force gains the cutout-versus-fluid cull.`],
      ['SP8c2', spEntry('SP8c2', 'SP8c3'), `${SP7B}waterfall and lava-fall emitters can start their sound at the reveal (the reveal table gives each voxel's arrival, except a truncated column, the SP7b spec §3.5).`],
      ['SP11', spEntry('SP11', 'SP12'), `${SP7B}R5's renderer lever (\`depth\` and light sampled in the shader from per-column textures) and R5's 0.1 aim, a proposal (the user's decision, the SP7b spec's Point 2 (a)); the Low, High and Ultra presets' simulation distance (4, 8, 8, clamped to RD); the shared occluder tables if a preset changes which blocks are PASS opaque (opaque leaves at Low: the eye's and the walk's \`occludesDown\` follow the mesh's tables, SP8a's note); a note for mesh quality: a crack in the opaque mesh that predates SP7b, a thin sky-coloured dotted line on a stone face (probably a greedy-mesh T-junction), seen in SP7a's \`review-waterfall2.png\` and SP7b's \`review-waterfall2-12s.png\`.`],
    ];
    for (const [id, entry, expected] of later) {
      expect(receivedOf(id, entry), `${id}'s "Received from SP7b" line`).toBe(expected);
      const lines = entry.split('\n');
      expect(lines[lines.findIndex((l) => l.startsWith(SP7B)) - 1]!.startsWith(SP7A), `${id}'s line follows its "Received from SP7a" line`).toBe(true);
    }
    // The T-junction note's two shots exist (rulings R42 T5).
    for (const png of ['sp7a/review-waterfall2.png', 'sp7b/review-waterfall2-12s.png']) expect(existsSync(`${ROOT_DIR}docs/superpowers/specs/assets/${png}`), `${png} exists`).toBe(true);
    // SP7c's line is item 3's: it gained the Task 31 notes (§20's O43, O44) and at the exit R5's margin at full, the CI
    // reduction SP7b owes (the user's ruling at Task 38, rulings R46: the exit's cold walls 6:36 and 6:00 accepted as met
    // at the line, §14's 6:00 not raised) and the dropped stretch's note (rulings R39: SP7c receives it; a note, not an
    // obligation, pointing at the drop subsection); at the user's check (Task 41, rulings R50) the user's observation (1).
    // Since the SP7c split the line reads "(via the SP7c split)" (the SP7c spec §16 item 2), its items SP7c's.
    const SP7B_SPLIT = '- Received from SP7b (via the SP7c split): ';
    const sp7cLines = spEntry('SP7c', 'SP7d').split('\n').filter((l) => l.startsWith(SP7B_SPLIT));
    expect(sp7cLines.length, 'SP7c has one "Received from SP7b" line').toBe(1);
    const sp7c = sp7cLines[0]!;
    expect(sp7c).toContain('the fluid rules\' unit tests for drains and reactions, and the HUD\'s sim TPS and tick ms (the SP7b spec §20\'s O43, O44); ');
    const CI_REDUCTION = 'a CI reduction (SP7b\'s exit read cold 6:36 and 6:00 against 6 min 0 s, accepted as met at the line by the user, the SP7b spec\'s Exit evidence, "CI at the exit (Task 38)"; SP7c brings CI back under 6 min 0 s with 20 jobs and no sample reduction, its first candidate U2\'s `params.metric.ts`, single-threaded over every leaf, split by leaf range, otherwise a structural cut)';
    expect(sp7c.endsWith(`; R5's margin (at SP7b's checkpoint full read 0.2880 against the 0.30 bound, quick 0.2643, so about 4 % more top quads trips it: a change to the fluid surface re-reads R5 on quick and full); ${CI_REDUCTION}; a note, not an obligation: the falls spilled by lakes and flooded caves animated as spring flows are (D31's stretch, dropped in SP7b because one column's spills overflow its single reveal slot, \`F4.truncatedColumns\` red; the SP7b spec's Exit evidence, "D31's outcome: the stretch dropped", with what was measured and the levers); ${SP7C_OBSERVATION}`), 'SP7c\'s line ends with R5\'s margin, the CI reduction, the stretch\'s note and the user\'s observation (1)').toBe(true);
    expect(sp7c, 'R5\'s bound at SP7b\'s checkpoint').toContain('against the 0.30 bound');
    // SP7d's contents are item 4's; it gains a line with R5's margin and the reveal table's recompute and, at the user's
    // check (Task 41, rulings R50), the user's observation (3) with the cap-12 staircase's cause and the proposal.
    // SP7c's first commit appends the reset note (the SP7c spec §16 item 4; the SP7c describe's pin). The SP7d split moved
    // the line to SP7f's entry with its marker (the SP7d spec §14 item 3).
    const sp7dEntry = spEntry('SP7d', 'SP7e');
    const sp7fEntry = spEntry('SP7f', 'SP8a');
    const SP7B_MOVED = '- Received from SP7b (its spec §17; amended by SP7b) (moved from SP7d by the SP7d split): ';
    const sp7fLines = sp7fEntry.split('\n');
    const sp7fAt = sp7fLines.findIndex((l) => l.startsWith(SP7B_MOVED));
    expect(sp7fAt, 'SP7f has the moved "Received from SP7b" line').toBeGreaterThan(-1);
    expect(sp7fLines[sp7fAt]).toBe(`${SP7B_MOVED}R5's margin, as SP7c's line gives it (the coast's fill adds water tops, so R5 is re-read on quick and full with it); the reveal table recomputes with the generator (no SP7b part changes meaning); ${SP7D_OBSERVATION} SP7c's woken spring fronts keep the settle's reach (the SP7c spec §3.3): the reset after a fall changes \`fluidRules.ts\` for the settle and SP7c's permanent flows together.${SP7F_OUTCOME.SP7b}`);
    expect(sp7fLines[sp7fAt - 1]!.startsWith('- Received from SP7a (via the SP7b split) (moved from SP7d by the SP7d split): '), 'SP7f\'s line follows its "Received from SP7a" line').toBe(true);
    expect(sp7dEntry, 'SP7d keeps no "Received from SP7b" line').not.toContain('- Received from SP7b ');
    // The stretch's note goes to one SP only (the SP7b spec §17: SP7c or SP11), and the drop subsection it points at exists.
    const spec = readFileSync(`${ROOT_DIR}docs/superpowers/specs/2026-11-28-sp7b-water-reveal-design.md`, 'utf8');
    expect(spec).toContain('\n### D31\'s outcome: the stretch dropped (Tasks 33-35)\n');
    expect(receivedOf('SP11', spEntry('SP11', 'SP12'))).not.toMatch(/D31|spilled by lakes/);
    // The CI reduction's source: the Exit evidence subsection the line names, with its two cold walls and the user's
    // outcome, and §17's SP7c note; it goes to SP7c only.
    const ciAt = spec.indexOf('\n### CI at the exit (Task 38)\n');
    const ciExit = spec.slice(ciAt, spec.indexOf('\n### ', ciAt + 1));
    expect(ciExit.startsWith('\n### CI at the exit (Task 38)\n'), 'the SP7b spec\'s "CI at the exit (Task 38)"').toBe(true);
    expect(ciExit).toContain('| **wall** | **6:09** | **6:36** | **5:55** | **6:00** | **6:34** |');
    expect(ciExit).toContain('**Outcome: accepted as met at the line**');
    expect(ciExit).toContain('**§14\'s 6 min 0 s is not raised.** **SP7c owes a CI reduction**');
    const s17 = spec.slice(spec.indexOf('\n## 17. Notes handed to later SPs\n'), spec.indexOf('\n## 18. Cut line\n'));
    expect(s17.split('\n').find((l) => l.startsWith('- **SP7c** ')), 'the SP7b spec §17\'s SP7c note').toContain('**a CI reduction owed**');
    for (const [id, entry] of [['SP7d', sp7dEntry] as const, ['SP7f', sp7fEntry] as const, ...later.map(([i, e]) => [i, e] as const)]) {
      expect(entry, `${id}'s entry names no CI reduction`).not.toContain('a CI reduction');
    }
    // Item 21 quotes SP8c's and SP11's first sentences; the master holds them as quoted.
    const item21 = spec.split('\n').find((l) => l.startsWith('21. **The later SPs\' "Received from SP7b" lines**')) ?? '';
    expect(item21, 'the SP7b spec §16 item 21').not.toBe('');
    expect(item21, 'item 21 names the CI reduction in SP7c\'s line').toContain('the CI reduction SP7b owes');
    const quotes = [...item21.matchAll(/gains "(Received from SP7b \(its spec §17; amended by SP7b\): [^"]+)"/g)].map((m) => m[1]!);
    expect(quotes, 'item 21 quotes SP8c\'s and SP11\'s lines').toHaveLength(2);
    for (const quoted of quotes) {
      expect(text, `the master holds item 21's quote ${quoted.slice(0, 80)}…`).toContain(`- ${quoted}`);
    }
  });

  test('SP7b complete: the Status, the cut line as taken, the production check and the user\'s check with its hand-offs (SP7b spec §16 item 21; Task 41, rulings R50)', () => {
    const spec = readFileSync(`${ROOT_DIR}docs/superpowers/specs/2026-11-28-sp7b-water-reveal-design.md`, 'utf8');
    const sub = (heading: string): string => {
      const at = spec.indexOf(`\n### ${heading}\n`);
      expect(at, `the SP7b spec's Exit evidence has "${heading}"`).toBeGreaterThan(-1);
      const next = spec.indexOf('\n### ', at + 1);
      return spec.slice(at, next === -1 ? spec.indexOf('\n## Threshold log\n') : next);
    };
    // The Status: complete after the user's check, the implementation and the merge kept beside it (SP7a's form).
    const status = spec.split('\n').find((l) => l.startsWith('Status: ')) ?? '';
    expect(status.startsWith('Status: **Complete (2026-12-04)**, after CI, the production check in Chrome and Firefox and the user\'s check, which passed with no finding to fix in SP7b'), 'the SP7b spec\'s Status').toBe(true);
    expect(status).toContain('**Implemented (2026-12-03), merged to `main` (f1f4a1f).**');
    expect(status).not.toMatch(/awaiting/i);
    // The cut line, final: none of §18's four items was cut, as master §10's SP7b Cut line and the Default receivers say
    // (item 2's and item 15's tests); the stretch, outside it, dropped.
    const cutLine = sub('The cut line as taken');
    expect(cutLine).toContain('**None of §18\'s four items was cut; each shipped in SP7b, so nothing moved**');
    expect([...cutLine.matchAll(/^\d\. \*\*([^*]+)\*\*/gm)].map((m) => m[1]), 'the four items as taken, in §18\'s order').toEqual(['Fancy\'s damped facets', 'The reveal leg LR', 'The masked readers', 'Lava\'s reveal']);
    expect(cutLine).toContain('**D31\'s stretch**, outside the cut line, was dropped');
    // The production check (Task 40): main's CI, Chrome's eight steps and the user's Firefox part, with its file.
    const production = sub('The production check (Task 40)');
    for (const part of ['Main\'s run 47225652475 was green, 23 jobs, **5:53**', '**all 8 steps pass**', '`?selftest=1` 68/68 with "IndexedDB contract: 10/10 passed" (the user\'s pasted copy)', '`assets/sp7b/bench-iris-firefox.json`, byte-identical to the user\'s download']) {
      expect(production, `the production check names ${part}`).toContain(part);
    }
    const check = JSON.parse(readFileSync(`${ROOT_DIR}docs/superpowers/specs/assets/sp7b/production-check.json`, 'utf8')) as { firefox: { status: string; links: { result: string } } };
    expect(check.firefox.status, 'production-check.json\'s Firefox part is complete').not.toMatch(/pending/);
    expect(check.firefox.links.result).toContain('"Cerrar y anotar"');
    expect(existsSync(`${ROOT_DIR}docs/superpowers/specs/assets/sp7b/bench-iris-firefox.json`), 'the Firefox bench file').toBe(true);
    // The user's check (Task 41): the six checks, the verdict and the three observations with their receivers.
    const user = sub('The user\'s check (Task 41)');
    expect([...user.matchAll(/^(\d)\. /gm)].map((m) => Number(m[1])), 'the six checks').toEqual([1, 2, 3, 4, 5, 6]);
    expect(user).toContain('**The verdict:** "Cerrar y anotar"');
    const rows = user.split('\n').filter((l) => /^\| [1-3] \| /.test(l)).map((l) => l.split(' | ')[2]);
    expect(rows, 'the observations\' receivers').toEqual(['SP7c', 'SP7d', 'SP7d (SP7c wakes it on an edit)']);
    expect(user).toContain('"Las cascadas a veces se cortan abruptamente"');
    expect(user).toContain('reset the horizontal distance after a fall');
    // §17's notes and the master's lines carry (1) to SP7c and (3) to SP7d, and only there; (3) is SP7f's since the SP7d
    // split (the SP7d spec §14 item 3).
    const s17 = spec.slice(spec.indexOf('\n## 17. Notes handed to later SPs\n'), spec.indexOf('\n## 18. Cut line\n')).split('\n');
    const sp7cNote = s17.find((l) => l.startsWith('- **SP7c** ')) ?? '';
    const sp7dNote = s17.find((l) => l.startsWith('- **SP7d:** ')) ?? '';
    expect(sp7cNote).toContain('**the user\'s observation (1) at SP7b\'s check on production**: a block placed across a fall and then removed leaves the gap.');
    expect(sp7dNote).toContain('**the user\'s observation (3) at SP7b\'s check on production**, "Las cascadas a veces se cortan abruptamente"');
    expect(sp7dNote).toContain('The proposal: reset the horizontal distance after a fall (as Minecraft\'s levels do, MC), with the `GENERATOR_VERSION` bump SP7d already owns');
    expect(spEntry('SP7c', 'SP7d')).toContain(SP7C_OBSERVATION);
    expect(spEntry('SP7f', 'SP8a')).toContain(SP7D_OBSERVATION);
    expect(spEntry('SP7c', 'SP7d'), 'observation (3) is SP7f\'s').not.toContain('cortan abruptamente');
    expect(spEntry('SP7d', 'SP7e'), 'observation (3) is SP7f\'s').not.toContain('cortan abruptamente');
    expect(spEntry('SP7f', 'SP8a'), 'observation (1) is SP7c\'s').not.toContain('a block placed across a fall');
    // Item 21 names both additions.
    const item21 = spec.split('\n').find((l) => l.startsWith('21. **The later SPs\' "Received from SP7b" lines**')) ?? '';
    expect(item21).toContain('At the user\'s check (Task 41, rulings R50), SP7c\'s line gains the user\'s observation (1)');
    expect(item21).toContain('SP7d\'s line the observation (3) ("Las cascadas a veces se cortan abruptamente": the cap-12 staircase, with the proposal to reset the horizontal distance after a fall)');
  });

  /**
   * Every item of the SP7b spec's §16 has a test in this describe naming it as "SP7b spec §16 item n" (the sign names the
   * SP7b spec, so the SP7a describe's "(SP7a spec §16 item n)" titles never count; the plan's Spec correction 10); the
   * items come from the describe's registered tests and from the spec's §16 as it stands, so an item added to §16
   * without its pin turns this red (SP6b's and SP7a's pattern, through `expectSectionItemsPinned`).
   */
  test('every SP7b §16 item is pinned in this describe (SP7b spec §16; SP6a\'s P52 helper)', ({ task }) => {
    expectSectionItemsPinned(task, 'SP7b', '2026-11-28-sp7b-water-reveal-design.md', '## 16. Master-spec amendments made with this spec', '## 17. Notes handed to later SPs', 'SP7b spec §16', 21);
  });
});

describe('master spec amendments (SP7c §16)', () => {
  const line = (head: string): string => {
    const l = text.split('\n').find((x) => x.startsWith(head));
    expect(l, `no line starting ${head}`).toBeDefined();
    return l!;
  };
  const spec = readFileSync(`${ROOT_DIR}docs/superpowers/specs/2026-12-04-sp7c-water-sim-design.md`, 'utf8');

  /**
   * The cut line as taken (the SP7c spec's Exit evidence, "The cut line as taken"): item 1, the HUD's sim figures, not cut
   * (rulings R41: `SIM_HUD_FIGURES` true, Task 42); item 2, the `floodedCave` link, not cut (rulings R44 (5): built at no
   * cost as L15's flood, though `floodedCeiling` would serve). The master's Cut line and Default receivers are worded by it.
   */
  const CUT_TAKEN: { hudFigures: boolean; floodedCave: boolean } = { hudFigures: false, floodedCave: false };
  /** §18's two items: the Cut line's clause, the name the outcome uses, the Default receivers' entry and its "moved" reason. */
  const CUT_ITEMS: ReadonlyArray<{ taken: boolean; clause: string; name: string; receiver: string; reason: string }> = [
    {
      taken: CUT_TAKEN.hudFigures, clause: 'the HUD\'s sim figures (TPS, tick p95, updates; "+n deferred" stays, the user\'s 3a) (→ SP7e)',
      name: 'the HUD\'s sim figures', receiver: 'SP7c HUD sim figures → SP7e', reason: 'cut by the controller before Task 42',
    },
    {
      taken: CUT_TAKEN.floodedCave, clause: 'the `floodedCave` review link larger than `floodedCeiling` (→ SP7e; nothing moves if `floodedCeiling` serves)',
      name: 'the `floodedCave` link', receiver: 'SP7c floodedCave link → SP7e', reason: '`floodedCeiling` serves',
    },
  ];
  const cutLine = (): string => {
    const kept = CUT_ITEMS.filter((c) => !c.taken).map((c) => c.name);
    const taken = CUT_ITEMS.filter((c) => c.taken).map((c) => c.name);
    const outcome = taken.length === 0
      ? `None was taken: ${kept.join(' and ')} shipped in SP7c, so nothing moved.`
      : `Taken: ${taken.join(' and ')} (moved to SP7e)${kept.length > 0 ? `; ${kept.join(' and ')} shipped in SP7c` : ''}.`;
    return `- **Cut line:** in this order, ${CUT_ITEMS.map((c) => c.clause).join('; ')}. Each is cut whole. ${outcome}`;
  };
  const cutReceivers = (): string => CUT_ITEMS.map((c) => `${c.receiver} (${c.taken ? `moved: ${c.reason}` : 'delivered in SP7c, so nothing moved'})`).join('; ');
  /**
   * The Exit as built (item 21), its P1 figure `sim-tick.json`'s busy p95 at the shipping cap; its `GENERATOR_VERSION`
   * SP7c's 10, not today's (SP7f raised it, its spec §16 item 5).
   */
  const exitLine = (): string => {
    const simTick = JSON.parse(readFileSync(`${ROOT_DIR}docs/superpowers/specs/assets/sp7c/sim-tick.json`, 'utf8')) as { cap: number; p95Ms: number };
    expect(simTick.cap, 'sim-tick.json was recorded at the shipping cap').toBe(SIM_MAX_UPDATES);
    return `- **Exit:** as the SP7c spec §19 (CI under 6 min 0 s on two cold runs at the start and two at the exit, 20 jobs; F1, F2 on the worst flood (Point 3 (a)), F3 (approval II) and DT1 with the sim's diffs at 0 or within their bounds; \`permanenceMismatch\` 0 per gated class; P1 \`sim.tick\` busy p95 ${simTick.p95Ms.toFixed(3)} ms ≤ ${SIM_TICK_P95_MAX_MS} ms at \`SIM_MAX_UPDATES\` ${SIM_MAX_UPDATES}; L15's flood parts within G1's bounds in Chrome on the Iris Xe; \`GENERATOR_VERSION\` 10 with the 68 goldens unchanged; old saves dry until touched; the drain-pace review answered; the production check; the user's check).`;
  };

  /** The later SPs' "Received from SP7c" lines (item 20), from the SP7c spec §17 as the code stands. */
  const FROM_SP7C = '- Received from SP7c (its spec §17; amended by SP7c): ';
  /** The sentence SP7e's contents gain by the SP7d split (the SP7d spec §14 item 4). */
  const SP7D_LAVA_CLASS = ' SP7d\'s classes (R-A′) give lava pools their class by the same rule if SP7e keeps one classifier. It keeps one, which walks lava alone (`permanence.ts`).';
  const REMARK = '"Si la física del agua se vuelve demasiado compleja, estoy dispuesto a simplificar un poco, no persigo el máximo realismo"';
  /** The user's words at SP7c's check on production (Task 51, rulings R77), verbatim, routed to SP7d. */
  const SIMPLIFY = '"Mi propuesta es simplificar estas físicas y desde ahí avanzar con el SP"';
  const SEA_CAVE_WISH = '"Este es el jsuto comportamiento que me gustaría cuando el volumen de agua que se movería es grande"';
  const BUCKET_RESIDUE = '"queda el agua extraña al poner y quitar el cubo"';
  /**
   * SP7d's line as the SP7d split left it (the SP7d spec §14 item 2): the user's remark and the Task 51 observations; the
   * fronts' sentences moved to SP7f's entry with their marker (item 3, `FROM_SP7C_MOVED`), the remark copied there too.
   */
  const FROM_SP7C_MOVED = '- Received from SP7c (its spec §17; amended by SP7c) (moved from SP7d by the SP7d split): ';
  const RECEIVED_FROM_SP7C: Readonly<Record<'SP7d' | 'SP7e' | 'SP7f' | 'SP11' | 'SP12', string>> = {
    SP7d: `${FROM_SP7C}the user's remark at SP7c's drain-pace review, ${REMARK}, holds for SP7d's water design. At SP7c's check on production (the SP7c spec's Exit evidence, "The user's check (Task 51)"), the user's observations, rated important ("Este problema sí me parece importante"), are SP7d's first design point: at \`springFall\` more blocks near a cut fall can "break" the stream, water the user moved that reaches the large lake beside it makes the lake itself fall, and the drain runs at the update cap with about +4,000-5,000 deferred; \`floodedCave\` shows the same when the volume to drain is large; the user's proposal, ${SIMPLIFY}, with large volumes behaving as \`seaCave\` does, staying full (${SEA_CAVE_WISH}); in the same work block, the strange thin water placing and taking the bucket leaves at \`bucketPlain\` (${BUCKET_RESIDUE}).`,
    SP7e: `${FROM_SP7C}lava on SP7c's model at 30 ticks a step: its springs and abyss falls permanent and its pools finite, through the same classifier, whose connection search reads water only (SP7e states whether a lava pool's class follows the same search); the reactions with \`obsidian\` appended (\`test/stateIds.lock.json\`), the generated contacts at depth resolved under SP7c's update cap with deferral and scoped by F3's connected-front rule, \`A2.contacts\` and the reaction unit tests; the selection tool's ticks: paste, cut and move schedule ticks, the maximum paste of 32,768 under SP7c's update cap, deferred, pasted water already finite (whether a pasted spring stays a spring is SP7e's question; the recommendation passed on: finite); the ghost drawing fluids; a pasted generated waterfall flowing; the current's push (a flow vector from neighbour levels for permanent flows, from the share direction for finite water); "lagos como Minecraft" (one switch with SP7c's classifier, lake → permanent; set at world creation, off by default; the backlog if SP7e grows); the MVP line; the lava bucket's ticks; evaporation of resting thin water (the user's "Evaporación en SP7e" at the drain-pace review: finite water resting at 1/8-2/8 evaporates, each eighth counted as evaporated so the volume's conservation stays exact; SP7c keeps D2's thin layers); finite water's look (the user kept B1's flat tops, "aunque no descarto seguir iterando en un futuro"); a scheduling lever: in the bench's paste leg (L12) the undo and redo keep the sim at its update cap for about 90 s scheduling neighbours that hold no fluid (skip scheduling where no fluid is near); the user's remark at the drain-pace review, ${REMARK}, for its water design.${SP7E_OUTCOME.SP7c}`,
    SP11: `${FROM_SP7C}the D31 note (the SP7c spec D32): the falls spilled by lakes and flooded caves animated at their reveal, which needs D-time arrival tables for phase-1 spills and chained reveal slots (one column's spills overflow the 1,021-entry slot, \`F4.truncatedColumns\`); SP7c's classification is a runtime, first-touch one in the sim worker and gives neither, so the note passes on with SP7b's levers, and after SP7c a touched spill is live water anyway; the section-granular sim remesh lever (the SP7c spec §5.3: L15 did not need it, its flood parts within G1's bounds with whole-column sim remeshes); the presets' simulation distance (Low 4, High 8, Ultra 8, clamped to RD). Firefox's sim cost (the SP7c spec's Exit evidence, "The production check (Task 50)"): in the user's Firefox 161 on the Iris Xe, L15's busy-tick p95 reads 7.02 ms (the largest 2 s window 12.82 ms), about 2.2× Chrome's 3.14 ms on the same machine, recorded, not gated, for the presets and per-browser budgets.`,
    SP12: `${FROM_SP7C}extra lava reactions (via SP7e).`,
    SP7f: `${FROM_SP7C_MOVED}SP7c's woken spring fronts keep the settle's reach: cap 12 with the horizontal distance accumulating across falls (the SP7c spec §3.3), so the cap-12 staircase cut ("Las cascadas a veces se cortan abruptamente") stays until SP7d's reset after a fall, which changes \`fluidRules.ts\` for the settle and SP7c's permanent flows together; finite spills have no cap at runtime, so a touched lake or cave spill already runs down a staircase until its volume is spent; SP7d's \`GENERATOR_VERSION\` bump drops saved ticks by genKey (the SP7c spec §8.1) while the entries stay; the user's remark at SP7c's drain-pace review, ${REMARK}, holds for SP7d's water design.${SP7F_OUTCOME.SP7c}`,
  };

  /** M:2013's "Received from SP7a (via the SP7b split)" line at f0806aa2, after its prefix, clause by clause (the SP7c plan's clause rule): 'c' SP7c's, 'e' SP7e's, 'ce' both; the cap reads 256 since the SP7e spec §22. */
  const M2013_CLAUSES: Array<[text: string, where: 'c' | 'e' | 'ce']> = [
    ['the runtime sim on `fluidRules.ts` (its single step is the SP7a spec §4.1\'s)', 'c'],
    ['drains (unsupported flow)', 'c'],
    ['reactions (obsidian, cobblestone, stone; `obsidian` appended as a state)', 'e'],
    ['the caps, sim distance, the trailer\'s ticks (`src/persist/diffCodec.ts:4-6`, `:15`), coalescing and the remesh throttle', 'c'],
    ['SP5c\'s paste, cut and move ticks and the 256 cap', 'ce'],
    ['the ghost drawing fluids', 'e'],
    ['the bench\'s flood scenario (L15) and F1\'s tick log, F2, F3', 'c'],
    ['truncated fronts wake only on an edit\'s update (bit 6 in the final set, §2.2)', 'c'],
    ['the current\'s push in the walk controller', 'e'],
    ['buckets placing flowing water', 'c'],
    ['policy B (§8 risk 10) if SP7a\'s A2 needed it', 'c'],
    ['a pasted generated waterfall then flows', 'e'],
    ['from the user\'s check on production (Task 58; the SP7a spec\'s Exit evidence, "The user\'s check (Task 58)"), a larger flooded-cave review example than `floodedUnderSea`\'s pocket one or two voxels high (unless SP7b\'s `floodedCeiling` serves, the SP7b spec §17)', 'c'],
  ];

  /** M:2014's "Received from SP7b (its spec §17; amended by SP7b)" line at f0806aa2, after its prefix, clause by clause (the SP7c plan's clause rule): 'c' SP7c's, 'e' SP7e's, 'ce' both. */
  const M2014_CLAUSES: Array<[text: string, where: 'c' | 'e' | 'ce']> = [
    ['the runtime sim on `fluidRules.ts` at 20 TPS with the 8k-updates cap', 'c'],
    ['permanent and finite water and draining lakes, with the user\'s decisions (the SP7b spec\'s "What was agreed" item 7) as its rules\' brief: "me gusta la idea de que se pueda vaciar, así que aquí tenemos una personalidad diferente de Minecraft donde ya no tendríamos los bloques de "fuente permanente". Es la regla que me gustaría tener por defecto. […]"; "Capas finas que se conservan; mar y manantiales permanentes, sí"; the waterfall into a drained pond, "Elijo la B" (a spring\'s flow keeps a fixed reach, accumulates nothing and recedes if cut); and the controller\'s proposals accepted with "Todo ok" (lava on the same model, slower; the bucket\'s one full block; the thinnest layer 1/8 block; the "lagos como Minecraft" world option, off by default; Minecraft\'s speeds; undo that does not rewind moved water)', 'ce'],
    ['reactions with `obsidian` appended (`test/stateIds.lock.json`, `npm run test:accept-state-ids`)', 'e'],
    ['the bucket, paste, cut and move ticks', 'ce'],
    ['the ghost drawing fluids (`src/render/ghost.ts:19`)', 'e'],
    ['the current\'s push', 'e'],
    ['the trailer\'s ticks', 'c'],
    ['the bench flood (L15) with F1, F2, F3, DT1 with the sim\'s diffs and P1\'s tick p95 ≤ 4 ms', 'c'],
    ['truncated fronts waking on an edit', 'c'],
    ['a pasted generated waterfall flowing', 'e'],
    ['policy B if ever needed', 'c'],
    ['the simulation distance bounding the sim, with §4.8\'s 3 × 3 reason re-argued at RD', 'c'],
    ['SP7b\'s replay reference (`referenceReveal`) reusable for F1\'s tick log', 'c'],
    ['how the reveal and the sim meet (an edit finishes the reveals it touches, and the sim continues from the shown state)', 'c'],
    ['the owed decisions the SP7b recon found (a reader serving current world fluid as "proto", a contact step and a drain step; new sources from non-proto sources; the distance caps 12 / 14 at runtime; the tick encoding; ticks after a terrain Apply or an older-generator open; relight budgets per tick; remesh granularity; undo against moving water and whether sim changes enter history; old saves\' dry pockets and generated contacts bursting into reactions at depth; multiplayer stays out, §0)', 'ce'],
    ['the fluid rules\' unit tests for drains and reactions, and the HUD\'s sim TPS and tick ms (the SP7b spec §20\'s O43, O44)', 'ce'],
    ['R5\'s margin (at SP7b\'s checkpoint full read 0.2880 against the 0.30 bound, quick 0.2643, so about 4 % more top quads trips it: a change to the fluid surface re-reads R5 on quick and full)', 'c'],
    ['a CI reduction (SP7b\'s exit read cold 6:36 and 6:00 against 6 min 0 s, accepted as met at the line by the user, the SP7b spec\'s Exit evidence, "CI at the exit (Task 38)"; SP7c brings CI back under 6 min 0 s with 20 jobs and no sample reduction, its first candidate U2\'s `params.metric.ts`, single-threaded over every leaf, split by leaf range, otherwise a structural cut)', 'c'],
    ['a note, not an obligation: the falls spilled by lakes and flooded caves animated as spring flows are (D31\'s stretch, dropped in SP7b because one column\'s spills overflow its single reveal slot, `F4.truncatedColumns` red; the SP7b spec\'s Exit evidence, "D31\'s outcome: the stretch dropped", with what was measured and the levers)', 'c'],
    ['the user\'s observation at SP7b\'s check on production (the SP7b spec\'s Exit evidence, "The user\'s check (Task 41)"): a block placed across a fall and then removed leaves the gap, since SP7b has no runtime flow; the fall flows again with the sim\'s activation by edits (§4.11), as the user\'s "Elijo la B" has it (a cut flow recedes, and flows again when uncut)', 'c'],
  ];

  /** M:2012's "Received from SP5c" body at f0806aa2, moved to SP7e's entry (item 22); its cap reads 256 since the SP7e spec §22. */
  const M2012_BODY = 'once fluids flow, a paste\'s fluid cells and the cells a cut or move empties schedule ticks as edits do (§4.12 step 2), and a maximum paste must fit the 256-updates-per-tick cap with the overflow deferred (§4.11); the ghost may then draw fluids.';
  /** A clause is SP7e's when it names an SP7e item (the clause rule). */
  const SP7E_ITEM = /lava|reaction|paste|ghost|current's push|lagos como Minecraft|contact/;
  const joined = (rows: ReadonlyArray<[text: string, where: 'c' | 'e' | 'ce']>, skip: 'c' | 'e'): string =>
    `${rows.filter(([, w]) => w !== skip).map(([t]) => t).join('; ')}.`;

  /**
   * §1's entries naming SP7c's modules (item 16): the entry's head, the token its head line must hold, and the file that
   * must exist. Tasks 10, 11, 16 and 22 appended theirs; Task 47 the rest of item 16 (the engine's and the test entry's).
   */
  const SP7C_MODULES: Array<[head: RegExp, token: string, file: string]> = [
    [/^\s+sim\//, 'permanence.ts', 'src/sim/permanence.ts'],
    [/^\s+sim\//, 'simReader.ts', 'src/sim/simReader.ts'],
    [/^\s+sim\//, 'flowWalk.ts', 'src/sim/flowWalk.ts'], // SP7f's: the classifier's walk
    [/^\s+sim\//, 'localFlow.ts', 'src/sim/localFlow.ts'], // SP7f's: the permanent rule, in permanentFlow.ts' place
    [/^\s+sim\//, 'fluidSim.ts', 'src/sim/fluidSim.ts'],
    [/^\s+sim\//, 'drainMap.ts', 'src/sim/drainMap.ts'],
    [/^\s+sim\//, 'simAccess.ts', 'src/sim/simAccess.ts'],
    [/^\s+coordinator\.ts /, 'simRing.ts (SP7c)', 'src/engine/simRing.ts'],
    [/^\s+\(SP7c: the permanence reference/, 'harness/permanenceRef.ts', 'test/harness/permanenceRef.ts'],
    [/^\s+\(SP7c: the permanence reference/, 'metrics/fluidSim.metric.ts', 'test/metrics/fluidSim.metric.ts'],
  ];

  test('§10\'s SP7c split paragraph (SP7c spec §16 item 1)', () => {
    const split = 'SP7c was split on 2026-12-04 into SP7c and SP7e (the user: "La A, en dos partes"): SP7c (the water moves when you touch it) and SP7e (lava and the tools meet the water), so the water sim, the riskiest part, lands with its performance gates on its own; SP7c is built by approach A, local per-voxel rules ("Vamos con la A"); each is testable on its own (the SP7c spec\'s "What was agreed", items 1-5).';
    expect(text).toContain('SP7c was split on 2026-12-04 into SP7c and SP7e (the user: "La A, en dos partes"): SP7c (the water moves when you touch it) and SP7e (lava and the tools meet the water)');
    // After the SP7b split paragraph; verbatim as item 1 quotes it. SP7d's split paragraph follows it since the SP7d split
    // (the SP7d describe's item 1 pin), then SP4a's entry.
    expect(text).toContain(`${line('SP7b was split on ')}\n\n${split}\n\nSP7d was split on `);
    expect(spec.split('\n').find((l) => l.startsWith('1. **§10: the split paragraph** after M:1938: '))).toContain(`"${split}"`);
  });

  test('§10\'s SP7c entry: SP7c\'s Exit and Cut line as built (SP7c spec §16 items 2 and 13; the exit wording)', () => {
    const lines = spEntry('SP7c', 'SP7d').split('\n');
    const contents = 'the CI reduction (R46); the runtime water sim in the sim worker at 20 TPS on `fluidRules.ts` (approach A); permanent and finite water (the user\'s classes) with volume in eighths drawn with today\'s heights; lakes and closed flooded caves that drain; spring and sea flows that keep their reach, pull back when cut and return when uncut; the bucket\'s one full block; undo\'s water notice; the simulation distance bounding the sim; the trailer\'s ticks; the remesh throttle; the bench\'s flood scenario (L15); the HUD\'s sim line.';
    // Item 2's Contents, verbatim.
    expect(spec.split('\n').find((l) => l.trimStart().startsWith('- **Contents:** at its start, '))?.trim()).toBe(`- **Contents:** at its start, ${contents}`);
    expect(lines.slice(0, 7)).toEqual([
      '**SP7c — The water moves when you touch it** (L+; SP7b). Spec: `2026-12-04-sp7c-water-sim-design.md`.',
      `- At its start, ${contents}`,
      '- **Deliverable:** "break a lake rim and watch it drain; block a waterfall and it pulls back, unblock it and it falls again".',
      `- Received from SP7a (via the SP7b and SP7c splits): ${joined(M2013_CLAUSES, 'e')}`,
      `- Received from SP7b (via the SP7c split): ${joined(M2014_CLAUSES, 'e')}`,
      // The exit wording (Task 49 Step 0): the Exit summarises §19's rows with `sim-tick.json`'s figure; the Cut line is
      // §18's two items in order, worded by CUT_TAKEN.
      exitLine(),
      cutLine(),
    ]);
    expect(lines.slice(7).join('\n').trim(), 'nothing after the Cut line').toBe('');
    // §18's two items, in order, each to SP7e (the spec's item text), as the Cut line names them.
    const s18 = spec.slice(spec.indexOf('\n## 18. Size and cut line\n'), spec.indexOf('\n## 19. Exit criteria\n'));
    expect([...s18.matchAll(/^\d+\. .*? → (SP\d+[a-z]?)\b/gm)].map((m) => m[1]), '§18\'s two cut-line items and their receivers').toEqual(['SP7e', 'SP7e']);
    expect([...lines[6]!.matchAll(/\(→ (SP\d+[a-z]?)[;)]/g)].map((m) => m[1]), 'the Cut line\'s receivers are §18\'s').toEqual(['SP7e', 'SP7e']);
    // Item 13's Default receivers: §18's SP7c items after "SP7e extra lava reactions → SP12", worded by CUT_TAKEN.
    const receivers = text.split('\n').find((l) => l.startsWith('**Cut lines.**')) ?? '';
    expect(receivers).toContain(`SP7e extra lava reactions → SP12; ${cutReceivers()}; SP7b Fancy facets → SP11`);
    expect([...receivers.matchAll(/SP7c [^;→]*→[^;]*/g)].map((m) => m[0]), 'the receivers\' SP7c entries').toEqual(cutReceivers().split('; '));
    const entry = lines.join('\n');
    expect(entry, 'no MVP line (approval IV: SP7e\'s)').not.toContain('**MVP line:**');
    expect(entry, 'SP5c\'s line is SP7e\'s (item 22)').not.toContain('Received from SP5c');
    // The spec's existence, as the header names it.
    expect(existsSync(`${ROOT_DIR}docs/superpowers/specs/2026-12-04-sp7c-water-sim-design.md`)).toBe(true);
  });

  test('§10\'s SP7e entry (SP7c spec §16 item 3)', () => {
    const lines = spEntry('SP7e', 'SP7f').split('\n');
    expect(lines.slice(0, 12)).toEqual([
      // The header, contents, deliverable, Exit and Cut line since SP7e's first commit (the SP7e spec §22); the header's
      // deps and the contents' last sentence since the SP7d split (the SP7d spec §14 item 4).
      '**SP7e — Lava and the tools meet the water** (L; SP7d, SP5c). Spec: `2026-12-24-sp7e-lava-and-tools-design.md`.',
      `- The lava sim at about 1/6 of water's speed by a rule of its own (lava springs and abyss falls permanent, big pools endless, small pools finite: they fall, share by eighths and leave a crust); the reactions obsidian, cobblestone and stone, with \`obsidian\` appended as a state, the generated contacts at depth turning to rock only from a touch; the selection tool's fluid ticks at 256 updates a tick (\`SIM_MAX_UPDATES\`: a maximum paste of 32,768 voxels takes at least 6.4 s) and an undo that accepts moved fluid; rooms that stay dry under water; torches washed away; evaporation of resting water of 1/8 or 2/8, the bucket's leftover film with it; an empty bucket that fills at endless fluid; the ghost drawing fluids; a pasted generated waterfall flowing until its water is spent; the push of falls, streams and draining water. The "lagos como Minecraft" option is in the backlog.${SP7D_LAVA_CLASS}`,
      '- **Deliverable:** "pour water on lava and get obsidian; paste water and it flows; a room under the sea stays dry; a stream carries you".',
      `- Received from SP5c (its spec §14; amended by SP5c) (moved from SP7c by the SP7c split): ${M2012_BODY}${SP7E_OUTCOME.SP5c}`,
      `- Received from SP7a (via the SP7b and SP7c splits): ${joined(M2013_CLAUSES, 'c')}${SP7E_OUTCOME.SP7a}`,
      `- Received from SP7b (via the SP7c split): ${joined(M2014_CLAUSES, 'c')}${SP7E_OUTCOME.SP7b}`,
      // SP7c's own hand-offs at the exit (item 20, Task 49 Step 0; rewritten in place here).
      RECEIVED_FROM_SP7C.SP7e,
      // SP7d's hand-off at its exit (the SP7d spec §14 item 10; its own test pins the text).
      expect.stringMatching(/^- Received from SP7d \(its spec §18; amended by SP7d\): /),
      // SP7f's hand-off (the SP7f spec §16 item 8; its own test pins the phrases).
      expect.stringMatching(/^- Received from SP7f \(its spec §16; amended by SP7f\): /),
      '- **Exit:** as the SP7e spec §21: F1-F3 with the cases of lava and drying in parts of their own, `A2.permanenceLava` 0, `DT1` with a lava region; `A2.contacts` stays recorded and goes to SP8b1.' + SP7E_ADDS.exit,
      '- **Cut line:** as the SP7e spec §19, in this order: the ghost\'s fluids (→ SP11); lava over water makes stone, then the current\'s push (→ SP12, each only with the user\'s word). Lava reactions beyond obsidian, cobblestone and stone (→ SP12).' + SP7E_ADDS.cutLine,
      '- **MVP line:** after SP7e the app is a complete explorer and editor with caves, entrances and real water.',
    ]);
    expect(lines.slice(12).join('\n').trim(), 'nothing after the MVP line').toBe('');
    // Item 3's contents as the SP7c spec holds them; the entry is SP7e's own text since its first commit (the SP7e spec §22).
    const item3 = spec.split('\n').find((l) => l.trimStart().startsWith('- **Contents:** the lava sim at about 1/6 '))?.trim() ?? '';
    expect(item3).toContain('the maximum paste under the 8k cap');
    // The clause rule: every clause of SP7e's lines names an SP7e item, and no SP7c-only clause does.
    for (const [t, w] of [...M2013_CLAUSES, ...M2014_CLAUSES]) expect(SP7E_ITEM.test(t), `${w}: ${t.slice(0, 60)}`).toBe(w !== 'c');
    // The header names SP7d and SP5c, SP_DEPS's (the SP3a describe checks every header against SP_DEPS); SP7d since the
    // SP7d split (the SP7d spec §14 item 4).
    const header = headers().find((h) => h.id === 'SP7e');
    expect(header?.paren).toBe('L; SP7d, SP5c');
    expect(SP_DEPS.SP7e).toEqual(['SP7d', 'SP5c']);
  });

  test('SP7d\'s entry gains the reset note (SP7c spec §16 item 4)', () => {
    // The line moved to SP7f's entry by the SP7d split (the SP7d spec §14 item 3), its L4 since SP7f's Deliverable line
    // (the SP7f spec §16 item 7).
    const sp7d = spEntry('SP7f', 'SP8a');
    const lines = sp7d.split('\n');
    expect(lines[4]!.startsWith('- Received from SP7b (its spec §17; amended by SP7b) (moved from SP7d by the SP7d split): '), 'SP7f\'s "Received from SP7b" line').toBe(true);
    expect(lines[4]!.endsWith('SP7c wakes such a front on an edit. SP7c\'s woken spring fronts keep the settle\'s reach (the SP7c spec §3.3): the reset after a fall changes `fluidRules.ts` for the settle and SP7c\'s permanent flows together.' + SP7F_OUTCOME.SP7b), 'the reset note, after the observation').toBe(true);
    expect(lines[4]).toContain('SP7c wakes such a front on an edit');
    expect(sp7d).toContain('a `GENERATOR_VERSION` bump');
    expect(SP_DEPS.SP7d).toEqual(['SP7c']);
  });

  test('§2.5\'s union (SP7c spec §16 item 5)', () => {
    const union = [...line('type SubProjectId =').matchAll(/'(SP[^']*)'/g)].map((m) => m[1]);
    expect(union).toEqual([...SUB_PROJECTS]);
    expect(union.slice(union.indexOf('SP7a'), union.indexOf('SP8a') + 1)).toEqual(['SP7a', 'SP7b', 'SP7c', 'SP7d', 'SP7e', 'SP7f', 'SP8a']);
  });

  test('the critical path, parallelism and visible value (SP7c spec §16 item 6)', () => {
    // The critical path as M:2108 read at f0806aa2, with SP8b's three parts since its split (SP8b1 spec §11).
    expect(line('Critical path: ')).toBe('Critical path: SP0 → SP1 → SP2a → SP2b → SP3a → SP3b → SP4a → SP4b → SP4c → SP5a → SP5b → SP5c → SP6a → SP6b → SP7a → SP8b1 → SP8b2 → SP8b3 → SP9 → SP10 → SP11 → SP12.');
    const parallel = line('In parallel: ');
    // Reworded by the SP7d split (the SP7d spec §14 item 8).
    expect(parallel).toContain('SP7b and SP7c after SP7a, in that order, then SP7d after SP7c, then SP7e and SP7f after SP7d in either order (alongside SP8a/SP8b1;');
    expect(parallel).toContain('(alongside SP4b-SP7f;');
    // The list ends with SP7f since the SP7d split (the paragraph's next sentence names the riskiest integrations).
    expect(line('Visible value in every SP: ')).toContain('the water seen falling in SP7b, lakes that drain and falls that pull back in SP7c, big lakes that stay full and a bucket that leaves nothing behind in SP7d, lava and the tools meeting the water in SP7e, the water fronts in SP7f. The riskiest integrations');
  });

  test('§4.11\'s scheduled ticks (SP7c spec §16 item 7)', () => {
    expect(line('**Scheduled ticks**')).toBe(SP7E_ADDS.heap);
    expect(text, 'the pre-SP7c heap key').not.toContain('(dueTick, packedPos)');
  });

  test('§4.11\'s rules as built (SP7c spec §16 item 7)', () => {
    const s411 = text.slice(text.indexOf('### 4.11 '), text.indexOf('### 4.12 '));
    expect(s411).toContain('the rules read the generated proto as it still stands');
    expect(s411).toContain('volume in eighths in the level bits');
    expect(s411).toContain('each opening\'s map bounded to its column\'s 3 × 3');
    expect(s411).toContain('a new source forms between two sources **of the generated world still standing** (generation: proto sources, §3.14)');
    expect(s411).toContain('- lava by a rule of its own, and the reactions of the two (below; SP7e).');
    expect(s411.split('\n'), 'the pre-SP7c new-source rule').not.toContain('- a new source forms between two sources;');
    // The list is item 7's "Rules" text verbatim, a bullet per clause (the quoted clause unquoted).
    const item7 = spec.split('\n').find((l) => l.trimStart().startsWith('- **Rules:** permanent and finite water '))?.trim() ?? '';
    const lines = s411.split('\n');
    const from = lines.indexOf('**Rules** (`fluidRules.ts`, shared with settle):');
    expect(from, 'no **Rules** list in §4.11').toBeGreaterThan(0);
    const to = lines.indexOf('', from + 1);
    const bullets = lines.slice(from + 1, to);
    expect(bullets).toHaveLength(8);
    for (const b of bullets) expect(b.startsWith('- '), b).toBe(true);
    // With the SP7d spec §14 item 6's two substitutions (the classification; the room mask, rulings R21), rewritten in place
    // by SP7d (Task 25).
    const sp7d = item7
      .replace('a flooded cave is sea-connected when a search through cave water inside its column\'s 3 × 3 reaches the sea or a river)', 'generated lake or cave water is permanent when its body is joined to open water, holds more than 1,000 voxels, or does not fit the 3 × 3 window of every column it occupies (R-A′); the search walks lake and cave proto water alike; amended by SP7d)')
      .replace('toward the nearest voxel with room below, then', 'toward the nearest voxel with room below (the room mask applies only when a room side is a candidate; a wait whose search passed permanent water searches again never through it, SP7d), then');
    expect(sp7d, 'both substitutions apply').not.toBe(item7);
    // With the SP7f spec §16 item 2's substitution (the local rule, the upstream walk and bit 6 in the derivation's
    // place), rewritten in place by SP7f (Task 21).
    const sp7f = sp7d.replace('permanent flows re-derived each tick as the settle derives them (its value/distance pairs, cap 12) from the standing permanent sources, receding when underived;', `${bullets[3]!.slice(2)}`);
    expect(sp7f, 'the SP7f substitution applies').not.toBe(sp7d);
    expect(bullets[3]).toMatch(/^- permanent flows by the \*\*local rule\*\* \(SP7f, /);
    // With SP7e's two (its spec §22): thin layers dry, and the last clause points at the paragraphs below the list.
    const sp7e = sp7f.replace('empty → air, layers of 1/8 kept;', 'empty → air, a layer of 1/8 or 2/8 at rest dries (below; SP7e);')
      .replace('reactions → SP7e (lava still in SP7c).', 'lava by a rule of its own, and the reactions of the two (below; SP7e).');
    expect(`- **Rules:** ${bullets.map((b) => b.slice(2)).join(' ')}`).toBe(sp7e.replace('; "a new source', '; a new source').replace('§3.14)";', '§3.14);'));
  });

  test('§4.11\'s limits as built (SP7c spec §16 item 7)', () => {
    const s411 = text.slice(text.indexOf('### 4.11 '), text.indexOf('### 4.12 ')).split('\n');
    const from = s411.indexOf('**Limits:**');
    expect(from, 'no **Limits:** in §4.11').toBeGreaterThan(0);
    const bullets = s411.slice(from + 1, s411.indexOf('', from + 1));
    // Item 7's "Limits" text: the replacement of the update cap, then the limits as built, a bullet per clause, after
    // the simulation distance's (SP7b's pin) and with "changes coalesce per tick" kept after the disc's.
    const item7 = spec.split('\n').find((l) => l.trimStart().startsWith('- **Limits:** '))?.trim() ?? '';
    const m = /^- \*\*Limits:\*\* "at most 8k updates per tick \(about 4 ms\)" → "(.+?)"; (.+)\.$/.exec(item7);
    expect(m, 'item 7\'s Limits text').not.toBeNull();
    // The cap's clause gives the measured value since SP7e (its spec §22).
    expect(m![1]).toContain('8,192 to start');
    const rest = m![2]!.split('; ');
    expect(rest).toEqual(['parking and resuming by the disc', '`ticked` at ≤ 10 Hz', 'whole-column sim remeshes ≤ 10 Hz per column (hence per section)', 'the trailer\'s `dueOffset` counted from the last grid tick (water\'s 5-tick phase kept across a reload, rulings R59)', 'ticks dropped under another genKey and after an Apply']);
    // The last clause (ticks dropped under another genKey) rewritten in place by SP7f (its spec §16 item 4).
    expect(rest.at(-1)).toBe('ticks dropped under another genKey and after an Apply');
    // The one before it, the offset's base, rewritten in place by SP7e (its spec §9.2).
    expect(bullets.slice(1)).toEqual([
      `- ${SP7E_ADDS.cap};`, `- ${rest[0]};`, '- changes coalesce per tick into dirty sections plus relight;', ...rest.slice(1, -2).map((c) => `- ${c};`),
      '- the trailer\'s `dueOffset` counted from the last multiple of 30 (the phase of water\'s 5-tick steps and of lava\'s, every sixth of them, kept across a reload, rulings R59; amended by SP7e, its spec §9.2);',
      '- ticks kept on every open, whatever the world\'s genKey, and dropped only by a terrain Apply, when it starts, the drying timers with them; what an edit asks for during the Apply is kept (amended by SP7f, its spec §9, and by SP7e, its spec §12.4).',
    ]);
    expect(bullets[0]).toMatch(/^- simulation distance: /);
    for (const old of ['at most 8k updates per tick (about 4 ms)', 'ticks for columns outside sim distance are kept in the DiffStore trailer', 'sim-driven remeshes are throttled to ≤ 10 Hz per section']) {
      expect(s411.join('\n'), `the pre-SP7c limit: ${old}`).not.toContain(old);
    }
  });

  test('§2.2\'s bit 7 is the finite flag (SP7c spec §16 item 8)', () => {
    const lines = text.split('\n');
    // The user kept B1 (SP7c rulings R59): the mesher reads the bit for finite water's flat tops (the SP7c spec D15, §2.2);
    // since the water-motion batch (2026-12-23) also for the depth of a run over a fall or over air.
    const row = '| 7 | finite (SP7c): set on water the sim or a user edit writes as finite; never set by generation; read by the sim, and by the mesher for finite water\'s flat tops and for the depth of a run right over a fall or over a dry voxel water falls into (the SP7c spec D15, §2.2); ignored by every other reader |';
    // SP7e added lava and the walk (its spec §8, §9.5).
    const asBuilt = row.replace(/ \|$/, () => `${SP7E_ADDS.bit7} |`);
    expect(lines).toContain(asBuilt);
    expect(lines, 'the master still reads bit 7 reserved').not.toContain('| 7 | reserved |');
    expect(text, 'the pre-B1 wording').not.toContain('ignored by every reader but the sim');
    // The row follows bit 6's in the fluid byte's table, and item 8 quotes it.
    expect(lines[lines.indexOf(asBuilt) - 1]).toMatch(/^\| 6 \| `unsettled` /);
    expect(spec).toContain(`bit 7 "reserved" → "${row.slice('| 7 | '.length, -' |'.length)}"`);
    expect(FLUID_FINITE).toBe(128);
  });

  test('§6.4\'s A2 row names the permanence parts (SP7c spec §16 item 9)', () => {
    const a2 = line('| A2 |');
    for (const name of ['`permanenceMismatch`', '`connectSearchAtBound`', '`farSeaCaveShare`', '`classifyParked` recorded in DT1\'s run']) {
      expect(a2, `the A2 row does not name ${name}`).toContain(name);
    }
    // The clause follows the contacts' (item 9's A2 text).
    expect(a2).toContain('(`A2.contacts`, SP7e\'s reactions); SP7c: `permanenceMismatch`, the runtime water classes against a harness reference per class, gated 0 for spring, sea, river and tagged (cave) water with the flow classes recorded; `connectSearchAtBound` and `farSeaCaveShare` recorded over the caves regions; `classifyParked` recorded in DT1\'s run;');
    // Cross-checked against THRESHOLDS: `permanenceMismatch` as its four gated parts (Spec correction 10).
    expect(THRESHOLDS.A2).toMatchObject({
      permanenceSpring: { max: 0, activeFrom: 'SP7c' }, permanenceSea: { max: 0, activeFrom: 'SP7c' },
      permanenceRiver: { max: 0, activeFrom: 'SP7c' }, permanenceTagged: { max: 0, activeFrom: 'SP7c' },
    });
  });

  test('§1 names each SP7c module in its entry, which exists (SP7c spec §16 item 16)', () => {
    expect(SP7C_MODULES.length, 'SP7C_MODULES has no rows').toBeGreaterThan(0);
    for (const [head, token, file] of SP7C_MODULES) {
      expect(layoutEntry(head), `§1 has no entry matching ${head}`).not.toBe('');
      const headLine = text.split('\n').find((l) => head.test(l))!;
      expect(headLine, `§1's ${head} line does not name ${token}`).toContain(token);
      expect(existsSync(`${ROOT_DIR}${file}`), `${file} does not exist`).toBe(true);
    }
    // The seven sim modules (SP7f's flowWalk.ts and localFlow.ts among them), the engine's ring and the test entry's reference and F file (Task 47).
    expect(SP7C_MODULES.map(([, , file]) => file).sort()).toEqual([
      'src/engine/simRing.ts', 'src/sim/drainMap.ts', 'src/sim/flowWalk.ts', 'src/sim/fluidSim.ts', 'src/sim/localFlow.ts', 'src/sim/permanence.ts', 'src/sim/simAccess.ts',
      'src/sim/simReader.ts', 'test/harness/permanenceRef.ts', 'test/metrics/fluidSim.metric.ts',
    ]);
    // SP7c's test line follows SP7b's. F2's tests moved to their own file in SP7d (Task 21c), named in place by SP7d (Task 25).
    expect(existsSync(`${ROOT_DIR}test/metrics/fluidSimF2.metric.ts`)).toBe(true);
    expect(text).toContain('        (SP7b: the replay reference in harness/refs.ts; F4 in metrics/caves.metric.ts and render.metric.ts)\n        (SP7c: the permanence reference in harness/permanenceRef.ts; F1-F3 in metrics/fluidSim.metric.ts (F2\'s in metrics/fluidSimF2.metric.ts since SP7d), on harness/simWorld.ts and harness/simScenarios.ts; DT1.simDiffs in metrics/dt1Sim.metric.ts)\n');
    // The sim's modules stand before "(SP7c)", fluidSim.ts first; SP5a's edits.ts and diffStore.ts after it.
    expect(layoutEntry(/^\s+sim\//).trim()).toMatch(/^sim\/fluidSim\.ts( \w+\.ts)* \(SP7c\) edits\.ts diffStore\.ts \(SP5a\)/);
  });

  test('the renames to SP7e (SP7c spec §16 item 13)', () => {
    for (const old of ['SP7c\'s reactions', 'After SP7c the app', 'SP7c extra lava reactions', '(via SP7c)']) expect(text, `the master still reads ${old}`).not.toContain(old);
    for (const now of [
      'kept `unsettled` for SP7e\'s reactions', '(`A2.contacts`, SP7e\'s reactions)', 'After SP7e the app is a complete explorer and editor with water.',
      'SP7e extra lava reactions → SP12;', 'extra lava reactions (via SP7e).',
    ]) expect(text, `the master reads ${now}`).toContain(now);
    // The unit-test list's fluid rules, as §12.5 words them.
    expect(text.split('\n')).toContain('- **Fluid rules:** diamond of radius 7; fall; permanent source; finite volume and thin layers; drain and recede (SP7c); reactions (SP7e); the settle distance cap.');
  });

  test('SP5c\'s obligation moved to SP7e (SP7c spec §16 item 22)', () => {
    const sp7e = spEntry('SP7e', 'SP7f').split('\n');
    expect(sp7e[3]).toBe(`- Received from SP5c (its spec §14; amended by SP5c) (moved from SP7c by the SP7c split): ${M2012_BODY}${SP7E_OUTCOME.SP5c}`);
    expect(M2012_BODY).toContain('256-updates-per-tick');
    // Every item of M:2013-2014 is placed (§20): the tables hold M:2013's 13 clauses and M:2014's 20, each SP7c's, SP7e's or both.
    expect(M2013_CLAUSES).toHaveLength(13);
    expect(M2014_CLAUSES).toHaveLength(20);
    for (const [t, w] of [...M2013_CLAUSES, ...M2014_CLAUSES]) expect(['c', 'e', 'ce'], t.slice(0, 60)).toContain(w);
  });

  test('§4.12 step 2 schedules the 6 neighbours and validates clicks on the block state (SP7c spec §16 item 10)', () => {
    const at = text.indexOf('### 4.12 ');
    const s412 = text.slice(at, text.indexOf('### 4.13 ', at)).split('\n');
    expect(s412).toContain(`2. The sim worker, immediately and not on a tick: validates, writes block and fluid, bumps \`blockVersion\`, updates heightmaps, relights incrementally, records the diff and schedules fluid ticks for each edited voxel and its 6 neighbours ${SP7E_ADDS.step2}, clicks validated on the block state (\`looseFluid\`, SP7c).`);
    expect(s412).toContain('3. It posts `{dirty: secKeys}`, and the sim posts `ticked` for its own changes (SP7c).');
    expect(s412.join('\n'), 'the SP7b wording of step 2').not.toContain('schedules fluid ticks for the 6 neighbours (SP7c), and records the diff');
  });

  test('§4.8: the page holds the sim disc\'s 3 × 3 (SP7c spec §16 item 11)', () => {
    const at = text.indexOf('### 4.8 Lighting');
    const s48 = text.slice(at, text.indexOf('### 4.9 ', at)).split('\n');
    expect(s48).toContain('- it spans at most the 3×3 Published columns (the sim distance is ≤ RD, a user setting; the page holds the sim disc\'s 3 × 3 (`simHolds`, SP7c));');
    expect(s48.join('\n'), 'the SP7b wording').not.toContain('SP7c checks that a tick\'s 3 × 3 stays Published at the RD ring');
    expect(spec).toContain('11. **§4.8** (M:1175): "SP7c checks that a tick\'s 3 × 3 stays Published at the RD ring" → "the page holds the sim disc\'s 3 × 3 (`simHolds`, SP7c)".');
  });

  test('§2.7\'s trailer ticks are written from SP7c (SP7c spec §16 item 12)', () => {
    const at = text.indexOf('### 2.7 Edits, saves, export, presets, session');
    const s27 = text.slice(at, text.indexOf('## 3. Generation', at)).split('\n');
    // The genKey drop gone, rewritten in place by SP7f (its spec §16 item 4), and the base of 30 by SP7e (its spec §9.2);
    // item 12's words below stay SP7c's.
    expect(s27).toContain('- trailer: a u16 count, then pending runtime fluid ticks `{u32 packedPos, u16 dueOffset}`; the ticks are written from SP7c (`dueOffset`: a pending tick\'s due tick counted from the last multiple of 30 at encoding (SP7e, its spec §9.2), a parked tick\'s frozen delay; kept on every open, whatever the world\'s genKey, and dropped only by a terrain Apply, when it starts: a tick only asks for a voxel to be looked at again, so an old one cannot write anything wrong; amended by SP7f, its spec §9, and by SP7e, its spec §12.4). `packedPos` holds the voxel\'s index in bits 0-16; since SP7e also bit 17 a drying timer, bits 18-30 the age of a tick that a full step put off, bit 31 lava\'s turn, all 0 in older records; past 65,535 records the timers are the ones left out (amended by SP7e, its spec §7.4, §9.7).');
    // The item's words, the Apply's drop included (D27, §8.3), as the master's line (rulings R24 (e)).
    expect(spec).toContain('12. **§2.7** (M:506-513): "the trailer\'s ticks are written from SP7c (`dueOffset`: a pending tick\'s due tick counted from the last grid tick at encoding, a parked tick\'s frozen delay; dropped under another genKey and after a terrain Apply)".');
  });

  test('D18 gains the sim\'s diffs and ticks (SP7c spec §16 item 15)', () => {
    expect(line('| D18 |').endsWith(' a revealed spring does not replay (SP7b; the user, 2026-11-28). Water the sim moves is edit-caused and saved as diffs and pending ticks; a world opens frozen and stays as generated until an edit touches it (SP7c).' + SP7E_ADDS.d18 + ' |')).toBe(true);
    expect(spec).toContain('15. **D18** (M:40) gains: "Water the sim moves is edit-caused and saved as diffs and pending ticks; a world opens frozen and stays as generated until an edit touches it (SP7c)".');
  });

  test('§2.7 names the world record\'s optional `fluidSim` (SP7c spec §16 item 15)', () => {
    const at = text.indexOf('### 2.7 Edits, saves, export, presets, session');
    const s27 = text.slice(at, text.indexOf('## 3. Generation', at)).split('\n');
    const worlds = s27.find((l) => l.startsWith('- `worlds`: key `id`, '));
    expect(worlds).toBe('- `worlds`: key `id`, `{id, name, seedText, seed: [lo, hi], profile, params, schemaVersion, paramsHash, generatorVersion, genKey, stateTable: string[], created, backupOf: string | null}` and an optional `fluidSim: 1` (`params` the full document; `fluidSim: 1` marks a world saved from SP7c on: at the open of a record without it, a save from before SP7c, every water entry and saved history value without the finite bit gains it once and the next flush writes the field (SP7c); and an optional `lavaSim: 1`, the same mark for lava (SP7e, its spec §12.3); written at create, rename, Apply, the older-generator open, import, and at an open whose `stateTable` differs from today\'s or whose schema number is not today\'s (SP7e));');
    expect(spec).toContain('    - **§2.7** also gains the world record\'s optional `fluidSim` (D38).');
  });

  test('the bench route names the flood leg L15 as built (SP7c spec §16 item 17)', () => {
    const bench = line('**Bench route `?bench=<preset>`');
    expect(bench).toContain('SP7b the reveal leg (LR), SP7c the flood (L15): a closed flooded cave\'s rim broken into the dry cave net below it through the edit path, then 20 s flying a loop facing the rim while the water moves, with scripted clicks).');
    expect(spec).toContain('17. **The bench route** (M:1453): "SP7c the flood (L15)" as built.');
  });

  test('F1-F3 parked at \'SP7e\' by the first commit, switched on at \'SP7c\' by S1 and S2 (SP7c spec §15.1, approval III)', () => {
    expect(STARTED_SPS).toContain('SP7c');
    for (const id of ['F1', 'F2', 'F3'] as const) {
      for (const [k, t] of Object.entries(THRESHOLDS[id] ?? {})) if (!LATER_F_PARTS.has(k)) expect(t.activeFrom, `${id}.${k}`).toBe('SP7c');
    }
    // F1 gained approval I's stricter checks, parked until F1's metric landed (S1 switched them on with F3's).
    // SP7f adds `restState` (its spec §8.2), SP7e `dryRest` (its spec §7.3) and the parts with lava (§15), the ones not 'SP7c'.
    expect(Object.keys(THRESHOLDS.F1 ?? {})).toEqual(['convergeTicks', 'tickLogDiffs', 'volumeDrift', 'returnMismatch', 'restTicks', 'restState', 'dryRest',
      'lavaTickLogDiffs', 'lavaVolumeDrift', 'lavaReturnMismatch', 'lavaRestTicks', 'lavaRestState', 'contactsLeft']);
    expect(Object.values(THRESHOLDS.F1 ?? {}).map((t) => t.max)).toEqual([40, 0, 0, 0, 20000, 0, 0, 0, 0, 0, 20000, 0, 0]);
    // S2: F2's flood parts on quick and full (the spec §12.1's tier cell "quick"), its tick p95 on every tier.
    expect(THRESHOLDS.F2).toEqual({
      updatesOverCap: { max: 0, activeFrom: 'SP7c', tiers: ['quick', 'full'] },
      diffBytesPerVoxel: { max: 5.25, activeFrom: 'SP7c', tiers: ['quick', 'full'] },
      remeshHz: { max: 10, activeFrom: 'SP7c', tiers: ['quick', 'full'] },
      tickP95Ms: { max: 4, activeFrom: 'SP7c' },
    });
  });

  test('§6.4\'s F1 and F3 rows as switched on (SP7c spec §16 item 9; switch-on S1)', () => {
    const PAREN = ' (SP7c: `THRESHOLDS` rows from SP7a, inactive until SP7c starts; amended by SP7a, SP7b, SP7c) | ';
    // F1's `restState` clause, parenthesis and bound, rewritten in place by SP7f (its spec §16 item 3).
    const PAREN_7F = PAREN.replace('SP7b, SP7c) | ', 'SP7b, SP7c, SP7f, SP7e) | ');
    const F1_7F = '; SP7f: `restState` (its spec §8.2), on real terrain (the quick and full caves regions; fast keeps the three small fixtures, the pump, the stall and the mixed pool), all permanent water woken to rest, then breaks and 250 random edits, then, at rest, against a windowless settle of the standing permanent sources: the streams stopped short and the voxels changed since generation holding permanent water with no permanent source, gated 0 on quick and full; the cut fall of `returnMismatch` a long staircase inside the window' + SP7E_ADDS.f1 + SP8B1_F1;
    expect(line('| F1 |')).toBe(`| F1 | fluid rules: a lone permanent source converges to a radius-7 diamond, and a spring to its half diamond / tick log over 2 runs / finite volume / a cut and uncut spring fall / every scenario comes to rest${F1_7F}${PAREN_7F}≤ 40 ticks / identical / 0 drift / 0 mismatches / finite / 0; SP7e's parts 0, \`lavaRestTicks\` ≤ 20,000 (quick, full) |`);
    // F3's `spillRederive` clause and parenthesis, rewritten in place by SP7d (Task 25; the SP7d spec §14 item 7).
    const PAREN_7D = PAREN.replace('SP7b, SP7c) | ', 'SP7b, SP7c, SP7d) | ');
    expect(line('| F3 |')).toBe(`| F3 | D18: a region with no pending ticks loaded with the sim running 2000 ticks and no edits → ticks executed / DiffStore entries / unsettled voxels changed; one edit adjacent to an unsettled front → ticks scheduled only for a spring\'s front, within its connected fluid, the edited voxel\'s neighbours and the neighbours of each voxel its run changes; for a lake spill\'s front, within the fluid connected to it as it ends, a one-voxel shell, the edited voxel\'s neighbours and the neighbours of each voxel its run changes; SP7d: \`spillRederive\` recorded (a big lake\'s spills run to rest after every water voxel is scheduled, and after one edit inside the lake)${SP7E_ADDS.f3}${PAREN_7D.replace('SP7d) | ', 'SP7d, SP7e) | ')}0 / 0 / 0; exact; SP7e's three parts 0 (quick, full) |`);
    // Item 9's words (the spec's F1 and F3 clauses).
    expect(spec).toContain('- **F1** (M:1591): "a lone permanent source converges to a radius-7 diamond, and a spring to its half diamond / tick log over 2 runs / finite volume / a cut and uncut spring fall / every scenario comes to rest" with bounds "≤ 40 ticks / identical / 0 drift / 0 mismatches / finite" (approval I);');
    expect(spec).toContain('- **F3** (M:1593): "a region with no pending ticks";');
    // Cross-checked against THRESHOLDS: the bounds in the row's order, gated from SP7c. SP7e's parts (its spec
    // §7.3, §15) are the rows' last clauses.
    const lava = (max: number) => ({ max, activeFrom: 'SP7e', tiers: ['quick', 'full'] });
    expect(THRESHOLDS.F1).toEqual({
      convergeTicks: { max: 40, activeFrom: 'SP7c' }, tickLogDiffs: { max: 0, activeFrom: 'SP7c' }, volumeDrift: { max: 0, activeFrom: 'SP7c' },
      returnMismatch: { max: 0, activeFrom: 'SP7c' }, restTicks: { max: 20000, activeFrom: 'SP7c' },
      restState: { max: 0, activeFrom: 'SP7f', tiers: ['quick', 'full'] },
      dryRest: { max: 0, activeFrom: 'SP7e', tiers: ['quick', 'full'] },
      lavaTickLogDiffs: lava(0), lavaVolumeDrift: lava(0), lavaReturnMismatch: lava(0), lavaRestTicks: lava(20000), lavaRestState: lava(0), contactsLeft: lava(0),
    });
    expect(THRESHOLDS.F3).toEqual({
      idleTicks: { max: 0, activeFrom: 'SP7c' }, idleDiffEntries: { max: 0, activeFrom: 'SP7c' }, idleUnsettledChanged: { max: 0, activeFrom: 'SP7c' },
      ticksOutsideFront: { max: 0, activeFrom: 'SP7c' },
      lavaIdleTicks: lava(0), lavaIdleDiffEntries: lava(0), lavaTicksOutsideFront: lava(0),
    });
  });

  test('§6.4\'s F2 row as switched on (SP7c spec §16 item 9; switch-on S2)', () => {
    const PAREN = ' (SP7c: `THRESHOLDS` rows from SP7a, inactive until SP7c starts; amended by SP7a, SP7b, SP7c) | ';
    // F2's scenario and parenthesis, rewritten in place by SP7d (Task 25; approval II, the SP7d spec §14 item 7); the bounds
    // cell unchanged.
    const PAREN_7D = PAREN.replace('SP7b, SP7c) | ', 'SP7b, SP7c, SP7d) | ');
    expect(line('| F2 |')).toBe(`| F2 | worst-case flood (SP7d, approval II: the heavier, by updates to rest, of a maximal water paste of 32,768 voxels released by an edit into a ≥ 100k-voxel dry cave net and a big permanent body breached into such a net)${PAREN_7D}updates ≤ cap per tick; diff ≤ 5.25 B per changed voxel (the whole encoded records, read once settled); remesh ≤ 10 Hz per section; tick p95 ≤ 4 ms over busy ticks, on the reference machine\'s bench row |`);
    // Item 9's words (the spec's F2 clause).
    expect(spec).toContain('- **F2** (M:1592): "worst-case flood (the heavier of a finite lake or flooded cave and an ocean wall, each into a 100k-voxel cave net)" (Point 3 (a)); "diff ≤ 5.25 B per changed voxel (the whole encoded records, read once settled)" (D35, rulings R32); "tick p95 ≤ 4 ms over busy ticks, on the reference machine\'s bench row" (D30);');
    // Cross-checked against THRESHOLDS (the row's four bounds) and the bench's gate.
    expect(Object.fromEntries(Object.entries(THRESHOLDS.F2 ?? {}).map(([k, t]) => [k, t.max]))).toEqual({ updatesOverCap: 0, diffBytesPerVoxel: 5.25, remeshHz: 10, tickP95Ms: 4 });
    expect(THRESHOLDS.F2?.tickP95Ms?.max).toBe(SIM_TICK_P95_MAX_MS);
  });

  test('§6.4\'s DT1 row names simDiffs, which THRESHOLDS holds max 0 activeFrom SP7c (SP7c spec §16 item 9)', () => {
    const dt1 = line('| DT1 |');
    // Item 9's DT1 text, after SP7a's clause, before the row's bound.
    // SP7f's clause follows SP7c's since SP7f (its spec §16 item 3), rewritten in place.
    expect(dt1).toContain('(amended by SP7a). SP7c: `simDiffs`, the sim\'s DiffStore and pending ticks after a scripted edit list, over orders, threads, warmth and a mid-run reload (amended by SP7c). SP7f ');
    expect(dt1.endsWith(' | exact |')).toBe(true);
    expect(spec).toContain('- **DT1** (M:1579): "SP7c: `simDiffs`, the sim\'s DiffStore and pending ticks after a scripted edit list, over orders, threads, warmth and a mid-run reload";');
    expect(THRESHOLDS.DT1?.simDiffs).toEqual({ max: 0, activeFrom: 'SP7c' });
  });

  test('§6.4\'s P1 row names sim.tick and persist.flush.flood (SP7c spec §16 item 9)', () => {
    const p1 = line('| P1 |');
    expect(p1).toBe('| P1 | stage bench vs baselines. SP7c: the `sim.tick` row (the worst flood\'s busy ticks at the shipping cap, gated ≤ 4 ms through its p99) and the `persist.flush.flood` row (`persist.flush` at the flood\'s peak of pending ticks, gated ≤ 2 ms p99) (amended by SP7c) | ≤ +30% regression; targets per section 7 |');
    expect(spec).toContain('- **P1** (M:1605): the `sim.tick` and `persist.flush.flood` rows;');
    // Cross-checked against the bench: both rows exist, after `paste.maxLit`, and the row's bounds are the gates'.
    for (const row of ['sim.tick', 'persist.flush.flood'] as const) expect(BENCH_ROWS, row).toContain(row);
    expect(BENCH_ROWS.indexOf('sim.tick')).toBeGreaterThan(BENCH_ROWS.indexOf('paste.maxLit'));
    expect(p1).toContain(`gated ≤ ${SIM_TICK_P95_MAX_MS} ms through its p99`);
    expect(p1).toContain(`gated ≤ ${PERSIST_FLUSH_P99_MAX_MS} ms p99`);
  });

  test('§6.4\'s G1 row names L15\'s flood parts and their bounds, which THRESHOLDS holds activeFrom SP7c (SP7c spec §16 item 9)', () => {
    const cells = line('| G1 |').split(' | ');
    expect(cells.length, 'G1\'s row has three cells').toBe(3);
    // L15's five parts, in the definition cell after SP7b's sentence, each at its bound in THRESHOLDS (SP7c spec §12.3).
    const parts: Array<[part: string, max: number]> = [['floodP95', 16.7], ['floodOver33', 0], ['floodMainP95', 6], ['floodTickP95', 4], ['floodEditVisibleP95', 50]];
    let from = cells[1]!.indexOf('(the SP7b spec §13.4, D24; amended by SP7b)');
    expect(from, 'SP7b\'s G1 sentence first').toBeGreaterThan(-1);
    for (const [part, max] of parts) {
      const i = cells[1]!.indexOf(`\`${part}\``, from);
      expect(i, `§6.4's G1 row does not name \`${part}\` after the previous part`).toBeGreaterThan(-1);
      from = i;
      expect(THRESHOLDS.G1?.[part], `THRESHOLDS.G1.${part}`).toEqual({ max, activeFrom: 'SP7c' });
    }
    expect(Object.keys(THRESHOLDS.G1 ?? {}).filter((p) => THRESHOLDS.G1?.[p]?.activeFrom === 'SP7c')).toEqual(parts.map(([p]) => p));
    // SP7c's sentence, now followed by SP7d's (Task 27a; the SP7d spec §14 item 12).
    expect(cells[1]!).toContain('; SP7c re-measures every Chrome cell on its code into `assets/sp7c/` and gates the bench\'s flood leg L15 (`floodP95`, `floodOver33`, `floodMainP95`, `floodTickP95`, `floodEditVisibleP95`, `G1.flood`; `floodTickP95` the sim\'s busy-tick p95 over the whole flood, held ticks counted, the user\'s reading of 2026-12-10; its largest 2 s-window tick p95, remesh rate, drops, deferred updates and posts recorded) (the SP7c spec §12.3; amended by SP7c); SP7d re-measures');
    // The bounds cell: `floodEditVisibleP95` ≤ 50 ms among them (item 9), after SP7b's LR clause, before High.
    expect(cells[2]).toContain('the SP7b spec §13.4); the flood leg L15: frame p95 ≤ 16.7 ms, no frame > 33 ms, main thread p95 ≤ 6 ms, the sim\'s busy-tick p95 over the whole flood ≤ 4 ms, edit → visible p95 ≤ 50 ms during the flood (SP7c, LR\'s, P1\'s and G2\'s bounds, the SP7c spec §12.3). High:');
    expect(spec).toContain('- **G1** (M:1606): L15\'s flood parts, `floodEditVisibleP95` ≤ 50 ms among them;');
  });

  test('§1\'s sim entry lists every module in src/sim/: SP7c\'s six and SP5a\'s two (SP7c spec §16 item 16); SP7d\'s leaves (SP7d D13, D18); SP7f\'s walk and rule; SP7e\'s wake, returns and lava; SP8b1\'s ice', () => {
    const entry = layoutEntry(/^\s+sim\/fluidSim\.ts /).trim();
    expect(entry).toBe('sim/fluidSim.ts permanence.ts simReader.ts drainMap.ts simAccess.ts (SP7c) edits.ts diffStore.ts (SP5a) simLimits.ts editLimits.ts (SP7d) flowWalk.ts localFlow.ts (SP7f) wake.ts fluidReturn.ts lavaStep.ts (SP7e) underIce.ts (SP8b1)   L2');
    const listed = entry.split(/\s+/).filter((t) => t.endsWith('.ts')).map((t) => t.replace(/^sim\//, '')).sort();
    const files = readdirSync(`${ROOT_DIR}src/sim`).filter((f) => f.endsWith('.ts')).sort();
    expect(files).toEqual(['diffStore.ts', 'drainMap.ts', 'editLimits.ts', 'edits.ts', 'flowWalk.ts', 'fluidReturn.ts', 'fluidSim.ts', 'lavaStep.ts', 'localFlow.ts', 'permanence.ts', 'simAccess.ts', 'simLimits.ts', 'simReader.ts', 'underIce.ts', 'wake.ts']);
    expect(listed).toEqual(files);
  });

  /**
   * §7's "Measured in SP7c" figures as recorded, literals (rulings R37: every `bench:record` rewrites the live files):
   * the p50s of `test/baselines.json` and the p99s of its run at Task 39's record (3da05923), `sim.classify`'s p95 over
   * that record and its passes, and `assets/sp7c/sim-tick.json` as committed at Task 45h (e92cb061: the 5-tick grid and
   * the step's single commit). Task 49 rewrites them if the exit re-records.
   */
  const SP7C_RECORD = {
    simTick: { p50: '1.386', p99: '2.806' }, grid: { p50: '1.080', p95: '1.897', p99: '3.130' }, classify: { p50: '3.968', p95: '9.9-10.6' },
    flushFlood: { p50: '0.273', p99: '0.497' }, cap: 256,
  } as const;
  /**
   * L15 in Firefox as recorded, literals (rulings R37): the user's `?bench=medium` run on production at the SP7c spec's
   * Task 50 Step 3 (rulings R74), committed as `assets/sp7c/bench-iris-firefox.json`; its four frame figures and the
   * sim's busy-tick p95, against Chrome's 3.140 ms (`assets/sp7c/bench-iris-chrome.json`).
   */
  const SP7C_FIREFOX = { floodP95: '8', floodOver33: '0', floodMainP95: '1.5', floodEditVisibleP95: '22.86', floodTickP95: '7.02', overChrome: '2.2' } as const;

  test('§7\'s "Measured in SP7c" line: sim.tick, sim.classify, persist.flush.flood and L15, each against its record, the bench file and its gate, and L15 in Firefox as recorded (SP7c spec §16 item 18)', () => {
    const measured = line('- **Measured in SP7c** (amended by SP7c): ');
    // After SP7b's line, before SP7f's (the SP7f spec §16 item 7), which the kill criterion follows.
    expect(text).toContain(`${line('- **Measured in SP7b** (amended by SP7b): ')}\n${measured}\n${line('- **Measured in SP7f** (amended by SP7f): ')}\n- **Kill criterion:** `);
    // Each Node row is a bench row; its p50 is Task 39's recorded baseline.
    const rows: readonly string[] = BENCH_ROWS;
    const p50s: Readonly<Record<string, string>> = { 'sim.tick': SP7C_RECORD.simTick.p50, 'sim.classify': SP7C_RECORD.classify.p50, 'persist.flush.flood': SP7C_RECORD.flushFlood.p50 };
    for (const row of ['sim.tick', 'sim.classify', 'persist.flush.flood']) {
      expect(rows, `${row} is a bench row`).toContain(row);
      const p50 = new RegExp(`\`${row.replace(/\./g, '\\.')}\`[^;]*? p50 ([0-9.]+) ms`).exec(measured)?.[1];
      expect(p50, `${row}'s p50 is Task 39's recorded baseline`).toBe(p50s[row]);
    }
    // sim.tick at the shipping cap, Task 39's record and the grid's (`sim-tick.json` as committed at e92cb061).
    expect(SIM_MAX_UPDATES).toBe(SP7C_RECORD.cap);
    const simTick = JSON.parse(readFileSync(`${ROOT_DIR}docs/superpowers/specs/assets/sp7c/sim-tick.json`, 'utf8')) as { cap: number; p95Ms: number };
    expect(simTick.cap, 'sim-tick.json was recorded at the shipping cap').toBe(SIM_MAX_UPDATES);
    const { simTick: t, grid: g } = SP7C_RECORD;
    expect(measured).toContain(`\`sim.tick\` (the F2 worst flood's busy ticks at \`SIM_MAX_UPDATES\` ${SIM_MAX_UPDATES}) p50 ${t.p50} ms, p99 ${t.p99} ms, and on the 5-tick grid with the step's single commit (the SP7c spec's Task 45h) p50 ${g.p50} ms, p95 ${g.p95} ms, p99 ${g.p99} ms (\`assets/sp7c/sim-tick.json\`), gated at p95 ≤ ${SIM_TICK_P95_MAX_MS} ms (read through p99) by \`SIM_TICK_P95_MAX_MS\`;`);
    expect(Number(g.p99), 'the gate holds through p99').toBeLessThanOrEqual(SIM_TICK_P95_MAX_MS);
    expect(measured).toContain(`p50 ${SP7C_RECORD.classify.p50} ms, p95 ${SP7C_RECORD.classify.p95} ms, recorded;`);
    expect(measured).toContain(`p50 ${SP7C_RECORD.flushFlood.p50} ms, p99 ${SP7C_RECORD.flushFlood.p99} ms, gated at p99 ≤ ${PERSIST_FLUSH_P99_MAX_MS} ms by \`PERSIST_FLUSH_P99_MAX_MS\`;`);
    // L15: the committed Chrome file's G1.flood parts, and G1's bounds.
    const bench = JSON.parse(readFileSync(`${ROOT_DIR}docs/superpowers/specs/assets/sp7c/bench-iris-chrome.json`, 'utf8')) as { flood?: FloodOf };
    const l15 = floodFigures(bench);
    expect(l15.failures).toEqual([]);
    const stated = /\(`assets\/sp7c\/bench-iris-chrome\.json`\): `floodP95` ([0-9.]+) ms, `floodOver33` (\d+), `floodMainP95` ([0-9.]+) ms, `floodTickP95` ([0-9.]+) ms \([^)]*\), `floodEditVisibleP95` ([0-9.]+) ms, gated at ≤ ([0-9.]+) ms, (\d+), ≤ ([0-9.]+) ms, ≤ ([0-9.]+) ms and ≤ ([0-9.]+) ms \(G1's bounds\); `floodRemeshHzMax` (\d+) Hz and `simDropped` (\d+), recorded;/.exec(measured);
    expect(stated, '§7 states L15\'s five parts, their bounds and the recorded figures').not.toBeNull();
    const n = stated!.slice(1).map(Number);
    const parts = ['floodP95', 'floodOver33', 'floodMainP95', 'floodTickP95', 'floodEditVisibleP95'] as const;
    parts.forEach((k, i) => {
      expect(Math.abs(n[i]! - l15.gate[k]), `L15's ${k} as measured`).toBeLessThan(0.006);
      expect(n[5 + i], `L15's ${k} bound is G1's`).toBe(THRESHOLDS.G1?.[k]?.max);
    });
    expect([n[10], n[11]], 'floodRemeshHzMax and simDropped as recorded').toEqual([l15.recorded!.floodRemeshHzMax, l15.recorded!.simDropped]);
    expect(measured).toContain(`the largest 2 s window's p95 ${l15.recorded!.floodTickWindowP95Max!.toFixed(3)} ms, recorded`);
    // Firefox: the user's run on production (Task 50), recorded, not gated: the committed file's figures as stated.
    const ff = SP7C_FIREFOX;
    expect(measured.endsWith(`; in Firefox (\`assets/sp7c/bench-iris-firefox.json\`, the user's run on production at the SP7c spec's Task 50, recorded, not gated) \`floodP95\` ${ff.floodP95} ms, \`floodOver33\` ${ff.floodOver33}, \`floodMainP95\` ${ff.floodMainP95} ms and \`floodEditVisibleP95\` ${ff.floodEditVisibleP95} ms, with \`floodTickP95\` ${ff.floodTickP95} ms (about ${ff.overChrome}× Chrome's), recorded.`)).toBe(true);
    const firefox = JSON.parse(readFileSync(`${ROOT_DIR}docs/superpowers/specs/assets/sp7c/bench-iris-firefox.json`, 'utf8')) as { userAgent: string; flood: Readonly<Record<string, number>> };
    expect(firefox.userAgent, 'the Firefox file is Firefox\'s').toContain('Firefox/');
    for (const k of ['floodP95', 'floodOver33', 'floodMainP95', 'floodEditVisibleP95', 'floodTickP95'] as const) {
      expect(Math.abs(firefox.flood[k]! - Number(ff[k])), `Firefox's ${k} as recorded`).toBeLessThan(0.006);
    }
    expect((Number(ff.floodTickP95) / l15.gate.floodTickP95).toFixed(1), 'Firefox\'s sim tick against Chrome\'s').toBe(ff.overChrome);
  });

  test('§8\'s risks 9, 10 and 19 (SP7c spec §16 item 14)', () => {
    // SP7f's sentence follows SP7c's since SP7f (its spec §16 item 1), rewritten in place.
    expect(line('9. **Fluid runaway**').endsWith(`. Caps, sim distance, remesh throttle, dense diff format, F2. SP7c (amended by SP7c): finite volume, permanent flows capped at 12, the measured update cap (\`SIM_MAX_UPDATES\` ${SIM_MAX_UPDATES}, overflow deferred), the remesh throttle, F2 and L15. SP7f (amended by SP7f): permanent flows have no cap (§4.11's local rule); F2 is unchanged.`)).toBe(true);
    const r10 = line('10. **Truncated settle fronts that look like walls.**');
    // SP7b's clause stays (MST's SP7b pin); SP7c's sentence is appended.
    expect(r10).toContain('policy B needs SP7c (the sim\'s ticks)');
    // SP7f's sentence follows it since SP7f (its spec §16 item 1), rewritten in place.
    expect(r10).toContain(' SP7c (amended by SP7c): policy B not needed (A2 met). SP7f (amended by SP7f): ');
    expect(line('19. **')).toBe('19. **The drain\'s pace and look (SP7c).** Local rules drain a lake as a ripple from the hole; the pace is judged by the user before tuning (the SP7c spec §13.2), and the drain map\'s bound stays the opening column\'s 3 × 3 (the user\'s 1a).');
    const s8 = text.slice(text.indexOf('## 8. Risks'), text.indexOf('## 9. '));
    expect([...s8.matchAll(/^(\d+)\. \*\*/gm)].map((m) => Number(m[1]))).toEqual(Array.from({ length: 19 }, (_, i) => i + 1));
  });

  test('§4.16 unchanged by SP7c (SP7c spec §16 item 19)', () => {
    const at416 = text.indexOf('### 4.16 Graphics presets');
    const s416 = text.slice(at416, text.indexOf('### 4.17 ', at416));
    expect(s416.split('\n')).toContain('| sim distance | 4 | 6 | 8 | 8 |');
    expect(s416).toContain('- The sim distance row holds the presets\' defaults, each clamped to RD, the user\'s setting overriding (SP7b: Settings › Graphics\' "Simulation distance", 2 … RD, default Medium\'s 6); only Medium exists until SP11, which adds Low 4, High 8 and Ultra 8.');
    expect(s416, 'the sim distance\'s presets are SP11\'s').not.toContain('SP7c');
  });

  test('SP7c\'s Exit line (SP7c spec §16 item 21; the exit wording)', () => {
    // At the exit (Task 49 Step 0): "as the SP7c spec §19", worded as built (item 2's test pins the whole line).
    const exits = spEntry('SP7c', 'SP7d').split('\n').filter((l) => l.startsWith('- **Exit:** '));
    expect(exits, 'SP7c\'s entry has one Exit line').toHaveLength(1);
    expect(exits[0]!.startsWith('- **Exit:** as the SP7c spec §19 (')).toBe(true);
    expect(exits[0], 'the pre-exit wording').not.toContain('F1, F2, F3; DT1 with the sim\'s diffs; P1 tick p95 ≤ 4 ms');
    expect(spec.split('\n')).toContain('21. **The exit\'s wording:** §10 SP7c\'s Exit "as the SP7c spec §19", worded as built.');
  });

  test('the later SPs\' "Received from SP7c" lines (SP7c spec §16 item 20; the exit wording)', () => {
    // At the exit (Task 49 Step 0), from the SP7c spec §17: one line each in SP7d, SP7e, SP11 and SP12, right after the
    // entry's last other "Received from" line. The SP7d split (the SP7d spec §14 items 2-3) kept SP7d's remark and Task 51
    // observations (SP7d's entry has no other "Received from" line) and moved the fronts' sentences to SP7f's entry, with
    // its marker.
    const entries: Array<[id: 'SP7d' | 'SP7e' | 'SP7f' | 'SP11' | 'SP12', entry: string, phrases: readonly string[]]> = [
      ['SP7d', spEntry('SP7d', 'SP7e'), ['first design point', SIMPLIFY, SEA_CAVE_WISH, BUCKET_RESIDUE]],
      ['SP7e', spEntry('SP7e', 'SP7f'), ['30 ticks a step', '`obsidian`', 'lagos como Minecraft', 'MVP line']],
      ['SP11', spEntry('SP11', 'SP12'), ['D31', 'section-granular', 'Firefox\'s sim cost']],
      ['SP12', sp12Entry(), ['(via SP7e)']],
      ['SP7f', spEntry('SP7f', 'SP8a'), ['reset after a fall', 'drops saved ticks by genKey']],
    ];
    for (const [id, entry, phrases] of entries) {
      const lines = entry.split('\n');
      const mine = lines.filter((l) => l.startsWith(id === 'SP7f' ? FROM_SP7C_MOVED : FROM_SP7C));
      expect(mine, `${id} has one "Received from SP7c" line`).toHaveLength(1);
      expect(mine[0], `${id}'s line`).toBe(RECEIVED_FROM_SP7C[id]);
      for (const p of phrases) expect(mine[0], `${id}'s line names ${p}`).toContain(p);
      const at = lines.indexOf(mine[0]!);
      // SP7d's entry alone has no other "Received from" line since the SP7d split: its line follows the Deliverable
      // (tightened by SP7d's Task 25, rulings R11).
      if (id === 'SP7d') {
        expect(lines.slice(0, at).some((l) => l.startsWith('- Received from ')), 'SP7d\'s only "Received from" line').toBe(false);
        expect(lines[at - 1]!.startsWith('- **Deliverable:** '), 'SP7d\'s line follows its Deliverable').toBe(true);
      } else {
        expect(lines[at - 1]!.startsWith('- Received from '), `${id}'s line follows its other "Received from" lines`).toBe(true);
      }
      // Only SP7d's, SP7e's and SP7f's own lines (the SP7d spec §14 item 10, the SP7f spec §16 item 8, the SP7e spec §19),
      // and SP8a's in SP11's entry (the SP8a spec §13), may follow it.
      const later = lines.slice(at + 1).filter((l) => l.startsWith('- Received from ') && !(id === 'SP11' ? /^- Received from SP(?:7[def]|8a) / : /^- Received from SP7[def] /).test(l));
      expect(later, `${id}'s line is its last "Received from" line before SP7d's`).toEqual([]);
    }
    // SP7e's line carries the hand-offs the SP7c spec §17 adds after the plan (rulings R47, R59, R62), and none of SP7c's
    // cut-line items unless one was taken (CUT_TAKEN).
    for (const p of ['evaporation of resting thin water', 'B1\'s flat tops', 'paste leg (L12) the undo and redo']) expect(RECEIVED_FROM_SP7C.SP7e).toContain(p);
    for (const c of CUT_ITEMS) expect(RECEIVED_FROM_SP7C.SP7e.includes(c.name), c.name).toBe(c.taken);
    // Each is §17's: the spec's §17 names each SP and the hand-offs the lines carry.
    const s17 = spec.slice(spec.indexOf('\n## 17. Notes handed to later SPs\n'), spec.indexOf('\n## 18. '));
    for (const p of ['30 ticks a step', '`obsidian`', 'Lagos como Minecraft', 'MVP line', 'Evaporation of resting thin water', 'seguir iterando', 'undo and redo', 'reset after a fall', 'drops saved ticks by genKey', 'D31', 'section-granular', 'extra lava reactions (via SP7e)', '**first design point**', SIMPLIFY, SEA_CAVE_WISH, BUCKET_RESIDUE, '**Firefox\'s sim cost**']) {
      expect(s17, `the SP7c spec §17 names ${p}`).toContain(p);
    }
    // No other SP gains one.
    expect(text.split('\n').filter((l) => l.startsWith(FROM_SP7C)), 'four "Received from SP7c" lines in the master').toHaveLength(4);
  });

  test('SP7c complete: the Status, the user\'s check with its words verbatim and each observation routed (SP7c spec §16 item 20; Task 51, rulings R77)', () => {
    const sub = (heading: string): string => {
      const at = spec.indexOf(`\n### ${heading}\n`);
      expect(at, `the SP7c spec's Exit evidence has "${heading}"`).toBeGreaterThan(-1);
      const next = spec.indexOf('\n### ', at + 1);
      return spec.slice(at, next === -1 ? spec.indexOf('\n## Threshold log\n') : next);
    };
    // The Status: complete after the user's check, the implementation and the merge kept beside it (SP7b's form).
    const status = spec.split('\n').find((l) => l.startsWith('Status: ')) ?? '';
    expect(status.startsWith('Status: **Complete (2026-12-13)**, after CI, the production check in Chrome and Firefox and the user\'s check, which passed with observations and nothing fixed in SP7c (the user\'s choice)'), 'the SP7c spec\'s Status').toBe(true);
    expect(status).toContain('**Implemented and merged to `main` (5c7547c, 2026-12-11); CI and the production check done (2026-12-13; Exit evidence, "The production check (Task 50)").**');
    expect(status).not.toMatch(/awaiting/i);
    // The production check records a904210's push run beside the exit push run (rulings R76 (c)).
    const production = sub('The production check (Task 50)');
    expect(production).toContain('48842602922, read 5:53 green');
    expect(production).toContain('push run 49115561049: green in **6:14** wall, its longest job `check` at 5:55');
    expect(production).toContain('The user\'s check (Task 51) follows.');
    // The user's check (Task 51): the user's words verbatim, as production-check.json holds them, and the shots.
    const user = sub('The user\'s check (Task 51)');
    const check = JSON.parse(readFileSync(`${ROOT_DIR}docs/superpowers/specs/assets/sp7c/production-check.json`, 'utf8')) as {
      firefox: { status: string; links: { result: string; userWords: string[]; shots: Array<{ file: string; image: string }> } };
    };
    const words = check.firefox.links.userWords;
    expect(words, 'the user\'s nine paragraphs').toHaveLength(9);
    for (const w of words) expect(user, `the spec quotes "${w.slice(0, 40)}…" verbatim`).toContain(`\n> ${w}\n`);
    expect(words.join(' '), 'the words as written, the typo kept').toContain('Este es el jsuto comportamiento');
    for (const quote of [SIMPLIFY, SEA_CAVE_WISH, BUCKET_RESIDUE]) expect(words.join(' ')).toContain(quote.slice(1, -1));
    expect(check.firefox.links.shots.map((x) => x.image), 'one committed shot per [Image #n]').toEqual(['[Image #5]', '[Image #6]', '[Image #7]', '[Image #8]', '[Image #9]']);
    for (const { file, image } of check.firefox.links.shots) {
      expect(words.join(' '), `${image} is the user's`).toContain(image);
      expect(existsSync(`${ROOT_DIR}docs/superpowers/specs/assets/sp7c/${file}`), file).toBe(true);
      expect(user, `the spec names ${file}`).toContain(`${image} \`${file.slice('production/'.length)}\``);
    }
    // The checks of §13.3, the verdict and the four observations with their receivers.
    expect([...user.matchAll(/^(\d)\. \*\*/gm)].map((m) => Number(m[1])), 'the nine checks').toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    // The choice quoted whole, with its "(Recomendado)" suffix, as an option choice (rulings R78's minors, closed by SP7d's
    // first commit).
    expect(user).toContain('**The verdict:** the check passed with observations, and nothing is fixed in SP7c. The user chose the option "Cerrar SP7c; arranca SP7d (Recomendado)"');
    const rows = user.split('\n').filter((l) => /^\| [1-4] \| /.test(l)).map((l) => l.split(' | ')[2]);
    expect(rows, 'the observations\' receivers').toEqual(['the backlog', 'SP7d, its first design point', 'SP7d, the same work block as 2', 'SP11']);
    expect(user).toContain('With this check, SP7c is complete ("docs: SP7c complete").');
    // production-check.json's Firefox part is complete, with the verdict; no value anywhere names an uncommitted frame unmarked
    // (R76 (a)): a `file` by its object's `evidenceOnly`, any other key (`shotLake`, `shotBack`, …) by its object's `shotsEvidenceOnly`;
    // an array's element (`chrome.shots`) has no marker, so it must be committed.
    expect(check.firefox.status, 'production-check.json\'s Firefox part is complete').not.toMatch(/pending/);
    expect(check.firefox.links.result).toContain('"Cerrar SP7c; arranca SP7d"');
    const frames: Array<{ key: string; path: string; marked: boolean }> = [];
    const walk = (v: unknown): void => {
      if (Array.isArray(v)) {
        v.forEach((x, i) => {
          if (typeof x === 'string' && /^production\/[\w-]+\.png$/.test(x)) frames.push({ key: `[${i}]`, path: x, marked: false });
          else walk(x);
        });
        return;
      }
      if (v === null || typeof v !== 'object') return;
      const o = v as Record<string, unknown>;
      const shotsMarked = (o.shotsEvidenceOnly ?? {}) as Record<string, unknown>;
      for (const [key, x] of Object.entries(o)) {
        if (typeof x === 'string' && /^production\/[\w-]+\.png$/.test(x)) {
          frames.push({ key, path: x, marked: key === 'file' ? typeof o.evidenceOnly === 'string' : typeof shotsMarked[key] === 'string' });
        } else walk(x);
      }
      for (const key of Object.keys(shotsMarked)) expect(typeof o[key] === 'string' && /^production\//.test(o[key] as string), `shotsEvidenceOnly names ${key}, a frame beside it`).toBe(true);
    };
    walk(check);
    expect(frames.length, 'the frames production-check.json names').toBeGreaterThan(0);
    const dangling = new Set<string>();
    for (const f of frames) {
      if (existsSync(`${ROOT_DIR}docs/superpowers/specs/assets/sp7c/${f.path}`)) continue;
      dangling.add(f.path);
      expect(f.marked, `${f.path} (${f.key}) is committed or marked evidence-only`).toBe(true);
    }
    expect(dangling.size, 'the 12 distinct uncommitted frames the 50c review counted (rulings R76 (a))').toBe(12);
    // Routing: (1) the backlog, (2)-(3) SP7d (its line pinned by item 20's test), (4) SP11; §17 carries each.
    const s17 = spec.slice(spec.indexOf('\n## 17. Notes handed to later SPs\n'), spec.indexOf('\n## 18. '));
    expect(s17).toContain('- **The backlog** (`docs/backlog.md`, "Water"; the user\'s word, "Queda anotado en el backlog")');
    const backlog = readFileSync(`${ROOT_DIR}docs/backlog.md`, 'utf8');
    const water = backlog.slice(backlog.indexOf('\n## Water\n'));
    expect(water.startsWith('\n## Water\n'), 'the backlog has a Water section').toBe(true);
    expect(water).toContain('**Resting water is not quite level after a drain (the user, SP7c\'s check, 2026-12-13).**');
    expect(water).toContain(words[0]!.slice(words[0]!.indexOf('El agua que se queda estancada')));
    expect(RECEIVED_FROM_SP7C.SP7d).toContain('"Este problema sí me parece importante"');
    expect(RECEIVED_FROM_SP7C.SP11).toContain('Firefox\'s sim cost');
    for (const id of ['SP7e', 'SP12'] as const) expect(RECEIVED_FROM_SP7C[id], `${id} receives none of the check's observations`).not.toMatch(/Task 51|jsuto|Firefox's sim cost/);
    expect(spec.split('\n').find((l) => l.startsWith('20. **The later SPs\' "Received from SP7c" lines**')), 'the SP7c spec §16 item 20').toContain('SP11\'s line gains Firefox\'s sim cost and SP7d\'s line the user\'s observations at the check');
  });

  /** §20's rows handed to SP7e, each by a key phrase SP7e's entry holds (19 at f0806aa2). */
  const SP7E_PHRASES: Readonly<Record<string, string>> = {
    O1: 'The lava sim at about 1/6', O2: 'obsidian', O3: 'caps 12 / 14 at runtime', O6: 'paste', O7: 'ghost', O9: 'current\'s push',
    O15: 'lava springs and abyss falls permanent', O16: 'the bucket, paste, cut and move ticks', O18: 'pasted generated waterfall',
    O21: 'lava on the same model, slower', O24: 'lagos como Minecraft', O25: 'Minecraft\'s speeds', O27: 'the bucket, paste, cut and move ticks',
    O32: 'reactions', O35: 'caps 12 / 14 at runtime', O42: 'contacts at depth', O44: 'unit tests for drains and reactions', O50: 'MVP line',
    O51: 'beyond obsidian, cobblestone and stone',
  };
  /** The SP7c spec's §20 table: id, obligation, where it lands. */
  const s20 = spec.slice(spec.indexOf('\n## 20. Where every obligation lands\n'), spec.indexOf('\n## 21. '));
  const s20Rows = [...s20.matchAll(/^\| (O\d+) \| (.*) \| ([^|]*) \|$/gm)].map((m) => ({ id: m[1]!, lands: m[3]! }));

  test('§20 places every obligation (SP7c spec §16 item 22; §20)', () => {
    expect(s20Rows.map((r) => r.id), 'O1 … O52 in order').toEqual(Array.from({ length: 52 }, (_, i) => `O${i + 1}`));
    for (const { id, lands } of s20Rows) {
      expect(lands, `${id} lands somewhere`).toMatch(/SP7c §\d+(\.\d+)?|→ SP7e|→ SP11|§16 items? \d+|Non-goals/);
      // Each section it names is one of this spec's headings.
      for (const m of lands.matchAll(/SP7c §(\d+(?:\.\d+)?)/g)) {
        const heading = m[1]!.includes('.') ? `\n### ${m[1]} ` : `\n## ${m[1]}. `;
        expect(spec, `${id}: SP7c §${m[1]} is a heading`).toContain(heading);
      }
      if (/Non-goals/.test(lands)) expect(spec).toContain('\n## Non-goals\n');
    }
    // The rows handed to SP7e, each in SP7e's entry by its key phrase.
    const sp7e = spEntry('SP7e', 'SP7f');
    expect(Object.keys(SP7E_PHRASES), 'the rows holding "→ SP7e"').toEqual(s20Rows.filter((r) => r.lands.includes('→ SP7e')).map((r) => r.id));
    for (const [id, phrase] of Object.entries(SP7E_PHRASES)) expect(sp7e, `${id} in SP7e's entry`).toContain(phrase);
    // O48 → SP11: SP11's entry at the exit (Task 49 Step 0); before it, the SP7c spec's §17 hands SP11 the D31 note.
    expect(s20Rows.find((r) => r.id === 'O48')!.lands).toContain('→ SP11');
    const sp11 = spEntry('SP11', 'SP12');
    if (sp11.includes('Received from SP7c')) expect(sp11).toContain('D31');
    else {
      const s17 = spec.slice(spec.indexOf('\n## 17. Notes handed to later SPs\n'), spec.indexOf('\n## 18. '));
      expect(s17.slice(s17.indexOf('\n- **SP11:**'), s17.indexOf('\n- **SP12:**')), 'the SP7c spec §17 hands SP11 the D31 note').toContain('D31');
    }
  });

  test('§20 maps every SP7b row handed to SP7c (SP7c spec §20)', () => {
    const sp7bSpec = readFileSync(`${ROOT_DIR}docs/superpowers/specs/2026-11-28-sp7b-water-reveal-design.md`, 'utf8');
    const b20 = sp7bSpec.slice(sp7bSpec.indexOf('\n## 20. Where every obligation lands\n'), sp7bSpec.indexOf('\n## Exit evidence\n'));
    const handed = [...b20.matchAll(/^\| ([A-Z]\d+\+?) \| (.*) \| ([^|]*) \|$/gm)].filter((m) => /→ SP7c|→ 'SP7c'|→ after SP7c/.test(m[3]!)).map((m) => m[1]!);
    expect(handed.length, 'the SP7b rows handed to SP7c (41 at f0806aa2)').toBe(41);
    const para = s20.slice(s20.indexOf('**SP7b\'s §20 rows handed to SP7c**')).split('\n')[0]!;
    expect(para, 'no mapping paragraph').toMatch(/^\*\*SP7b's §20 rows handed to SP7c\*\*/);
    // Each as `SP7b-<id>`, or as `-<id>` in a list after one ("SP7b-O28, -O33, -O34").
    const mapped = new Set<string>();
    for (const m of para.matchAll(/SP7b-([A-Z]\d+\+?)((?:, -[A-Z]\d+\+?)*)/g)) {
      mapped.add(m[1]!);
      for (const k of m[2]!.matchAll(/-([A-Z]\d+\+?)/g)) mapped.add(k[1]!);
    }
    expect(handed.filter((id) => !mapped.has(id)), 'SP7b rows handed to SP7c and not mapped').toEqual([]);
    // Every target (`→ O<n>`, `O<n>-O<m>`) is a row of the table.
    const ids = new Set(s20Rows.map((r) => r.id));
    for (const m of para.matchAll(/→ ([^;(]*)/g)) {
      for (const o of m[1]!.matchAll(/O(\d+)(?:-O(\d+))?/g)) {
        for (let i = Number(o[1]); i <= Number(o[2] ?? o[1]); i++) expect(ids.has(`O${i}`), `→ O${i} is a row`).toBe(true);
      }
    }
  });

  test('every SP7c §16 item is pinned in this describe (SP7c spec §16; SP6a\'s P52 helper)', ({ task }) => {
    expectSectionItemsPinned(task, 'SP7c', '2026-12-04-sp7c-water-sim-design.md', '## 16. Master-spec amendments made with this spec', '## 17. Notes handed to later SPs', 'SP7c spec §16', 22);
  });
});

describe('master spec amendments (SP7d §14)', () => {
  const line = (head: string): string => {
    const l = text.split('\n').find((x) => x.startsWith(head));
    expect(l, `no line starting ${head}`).toBeDefined();
    return l!;
  };

  /** M:2030's "Received from SP7a (via the SP7b split)" line at 848ac217, after its first `: ` (moved to SP7f by item 3). */
  const M2030_BODY = '`C7.waterWall`\'s final definition and bound (recorded, not gated, in SP7a, its row `activeFrom` \'SP7b\': the user, the SP7a spec\'s rulings R24 item 1; it moved here from SP12\'s note), with the fronts the user reviews in-world at SP7a\'s Task 47 (the SP7a spec §13.9\'s `wallFrontN` links) and the user\'s verdict on them ("quedan aceptables, anotamos para SP7b", the SP7a spec\'s Exit evidence) and the user\'s later observation at SP7a\'s check on production that at `wallFront5` the water still stops too early where it should keep flowing down ("en el wallFront5 todavía se nota que el agua se corta demasiado pronto cuando esperaría que siguiese fluyendo hacia abajo", Task 58).';
  /** M:2031's "Received from SP7b (its spec §17; amended by SP7b)" line at 848ac217, after its first `: ` (moved to SP7f). */
  const M2031_BODY = 'R5\'s margin, as SP7c\'s line gives it (the coast\'s fill adds water tops, so R5 is re-read on quick and full with it); the reveal table recomputes with the generator (no SP7b part changes meaning); the user\'s observation at SP7b\'s check on production, "Las cascadas a veces se cortan abruptamente" (the SP7b spec\'s Exit evidence, "The user\'s check (Task 41)"): near `floodedCeiling2` a flooded cave\'s spill down a cave staircase ends flat on a step, a generated front of the wallFront family: the settle\'s horizontal distance accumulates across falls, so the cap 12 (`CAP_WATER`) cuts a staircase after about 8 steps; the proposal: reset the horizontal distance after a fall (as Minecraft\'s levels do), with this SP\'s `GENERATOR_VERSION` bump; SP7c wakes such a front on an edit. SP7c\'s woken spring fronts keep the settle\'s reach (the SP7c spec §3.3): the reset after a fall changes `fluidRules.ts` for the settle and SP7c\'s permanent flows together.';
  /** M:2032's "Received from SP7c" line at 848ac217, after its first `: ` through "holds for SP7d's water design." (the fronts' sentences and the remark, to SP7f). */
  const M2032_FRONTS = 'SP7c\'s woken spring fronts keep the settle\'s reach: cap 12 with the horizontal distance accumulating across falls (the SP7c spec §3.3), so the cap-12 staircase cut ("Las cascadas a veces se cortan abruptamente") stays until SP7d\'s reset after a fall, which changes `fluidRules.ts` for the settle and SP7c\'s permanent flows together; finite spills have no cap at runtime, so a touched lake or cave spill already runs down a staircase until its volume is spent; SP7d\'s `GENERATOR_VERSION` bump drops saved ticks by genKey (the SP7c spec §8.1) while the entries stay; the user\'s remark at SP7c\'s drain-pace review, "Si la física del agua se vuelve demasiado compleja, estoy dispuesto a simplificar un poco, no persigo el máximo realismo", holds for SP7d\'s water design.';
  /** M:2032 at 848ac217 from "the user's remark at SP7c's drain-pace review" to the line's end (kept in SP7d's entry). */
  const M2032_KEPT = 'the user\'s remark at SP7c\'s drain-pace review, "Si la física del agua se vuelve demasiado compleja, estoy dispuesto a simplificar un poco, no persigo el máximo realismo", holds for SP7d\'s water design. At SP7c\'s check on production (the SP7c spec\'s Exit evidence, "The user\'s check (Task 51)"), the user\'s observations, rated important ("Este problema sí me parece importante"), are SP7d\'s first design point: at `springFall` more blocks near a cut fall can "break" the stream, water the user moved that reaches the large lake beside it makes the lake itself fall, and the drain runs at the update cap with about +4,000-5,000 deferred; `floodedCave` shows the same when the volume to drain is large; the user\'s proposal, "Mi propuesta es simplificar estas físicas y desde ahí avanzar con el SP", with large volumes behaving as `seaCave` does, staying full ("Este es el jsuto comportamiento que me gustaría cuando el volumen de agua que se movería es grande"); in the same work block, the strange thin water placing and taking the bucket leaves at `bucketPlain` ("queda el agua extraña al poner y quitar el cubo").';
  const SPLIT_7D = 'SP7d was split on 2026-12-15 into SP7d and SP7f (the user: "Dos SP: primero simplificar el agua y las mediciones"): SP7d (simpler water, lighter measurement) and SP7f (the generated water fronts).';

  test('§10\'s SP7d split paragraph (SP7d spec §14 item 1)', () => {
    expect(text).toContain(SPLIT_7D);
    expect(text.indexOf(SPLIT_7D)).toBeGreaterThan(text.indexOf('SP7c was split on 2026-12-04 into SP7c and SP7e'));
    // A paragraph of its own after SP7c's, then SP8a's (the SP8a spec §13), SP8b's (the SP8b1 spec §11), SP8c's (the SP8c1
    // spec §12) and SP4a's entry.
    expect(text).toContain(`${line('SP7c was split on ')}\n\n${SPLIT_7D}\n\n${line('SP8a was split on ')}\n\n${line('SP8b was split on ')}\n\n${line('SP8c was split on ')}\n\n**SP4a — `);
  });

  test('§10\'s SP7d entry (SP7d spec §14 item 2)', () => {
    const entry = spEntry('SP7d', 'SP7e');
    expect(entry.trimEnd().split('\n')).toEqual([
      '**SP7d — Simpler water, lighter measurement** (M+; SP7c). Spec: `2026-12-15-sp7d-water-simple-measure-design.md`.',
      '- The derived impact map, tiers and sentinels, the Chrome bench per leg, fingerprints, CI on the selector with its levers; big generated water endless (R-A′, > 1,000 voxels), the bucket\'s gather-take, the shore spread.',
      '- **Deliverable:** "a task measures only what it changes; big lakes stay full, small water still drains, and the bucket leaves nothing behind".',
      `- Received from SP7c (its spec §17; amended by SP7c): ${M2032_KEPT}`,
      '- **Exit:** as the SP7d spec §16.',
    ]);
    // The fronts' items left with item 3.
    for (const gone of ['wallFront5', '`C7.waterWall`', 'drops saved ticks by genKey']) expect(entry, `SP7d's entry names ${gone}`).not.toContain(gone);
    expect(existsSync(`${ROOT_DIR}docs/superpowers/specs/2026-12-15-sp7d-water-simple-measure-design.md`)).toBe(true);
  });

  test('§10\'s SP7f entry (SP7d spec §14 item 3)', () => {
    // As built since SP7f's Task 24 (the SP7f spec §16 item 7, whose test pins the contents and the outcomes).
    const lines = spEntry('SP7f', 'SP8a').trimEnd().split('\n');
    expect(lines).toEqual([
      '**SP7f — The generated water fronts** (M+; SP7d). Spec: `2026-12-19-sp7f-water-fronts-design.md`.',
      expect.stringMatching(/^- Falls and streams, /),
      expect.stringMatching(/^- \*\*Deliverable:\*\* "/),
      `- Received from SP7a (via the SP7b split) (moved from SP7d by the SP7d split): ${M2030_BODY}${SP7F_OUTCOME.SP7a}`,
      `- Received from SP7b (its spec §17; amended by SP7b) (moved from SP7d by the SP7d split): ${M2031_BODY}${SP7F_OUTCOME.SP7b}`,
      `- Received from SP7c (its spec §17; amended by SP7c) (moved from SP7d by the SP7d split): ${M2032_FRONTS}${SP7F_OUTCOME.SP7c}`,
      // SP7d's hand-off at its exit (item 10; its own test pins the phrases).
      expect.stringMatching(/^- Received from SP7d \(its spec §18; amended by SP7d\): /),
      '- **Exit:** as the SP7f spec §15, each criterion with its reading in its §17.',
    ]);
    expect(headers().find((h) => h.id === 'SP7f')?.paren).toBe('M+; SP7d');
    expect(SP_DEPS.SP7f).toEqual(['SP7d']);
    // The marker form keeps MST's "four Received from SP7c lines" (SP7d's, SP7e's, SP11's and SP12's).
    expect(text.split('\n').filter((l) => l.startsWith('- Received from SP7c (its spec §17; amended by SP7c): '))).toHaveLength(4);
  });

  test('SP7e\'s entry (SP7d spec §14 item 4)', () => {
    expect(headers().find((h) => h.id === 'SP7e')?.paren).toBe('L; SP7d, SP5c');
    expect(spEntry('SP7e', 'SP7f')).toContain('SP7d\'s classes (R-A′) give lava pools their class by the same rule if SP7e keeps one classifier.');
    expect(SP_DEPS.SP7e).toEqual(['SP7d', 'SP5c']);
  });

  test('§2.5\'s union (SP7d spec §14 item 5)', () => {
    const union = [...line('type SubProjectId =').matchAll(/'(SP[^']*)'/g)].map((m) => m[1]);
    expect(union).toEqual([...SUB_PROJECTS]);
    expect(union.slice(union.indexOf('SP7a'), union.indexOf('SP8a') + 1)).toEqual(['SP7a', 'SP7b', 'SP7c', 'SP7d', 'SP7e', 'SP7f', 'SP8a']);
  });

  test('the critical path, parallelism, visible value and SP8a\'s header (SP7d spec §14 item 8)', () => {
    const parallel = line('In parallel: ');
    expect(parallel).toContain('(alongside SP4b-SP7f;');
    expect(parallel).toContain('then SP7d after SP7c, then SP7e and SP7f after SP7d in either order (alongside SP8a/SP8b1; SP7f and SP8b1 both bump');
    expect(line('Visible value in every SP: ')).toContain('big lakes that stay full and a bucket that leaves nothing behind in SP7d, lava and the tools meeting the water in SP7e, the water fronts in SP7f.');
    expect(spEntry('SP8a', 'SP8b1').split('\n')[0]).toContain('in parallel with SP5a-SP7f)');
    // The critical path as M:2131 read at 848ac217, with SP8b's three parts since its split (SP8b1 spec §11).
    expect(line('Critical path: ')).toBe('Critical path: SP0 → SP1 → SP2a → SP2b → SP3a → SP3b → SP4a → SP4b → SP4c → SP5a → SP5b → SP5c → SP6a → SP6b → SP7a → SP8b1 → SP8b2 → SP8b3 → SP9 → SP10 → SP11 → SP12.');
  });

  /** Item 6's texts (the SP7d spec §14 item 6; the bullet-5 insertion is the controller's ruling R21's wording). */
  const ITEM6_RULE1 = '- permanent and finite water (the user\'s classes, derived from the generator at first touch; generated lake or cave water is permanent when its body is joined to open water, holds more than 1,000 voxels, or does not fit the 3 × 3 window of every column it occupies (R-A′); the search walks lake and cave proto water alike; amended by SP7d);';
  const ITEM6_MASK = 'shares in eighths toward the nearest voxel with room below (the room mask applies only when a room side is a candidate; a wait whose search passed permanent water searches again never through it, SP7d), then follows the drain map';
  const ITEM6_BUCKET = '**The bucket (SP7d; amended by SP7e, its spec §7.5, §7.7).** The empty bucket\'s take on small water or lava holding less than 8/8 gathers up to 8 eighths of the same fluid connected to it within 4 blocks (2 before SP7e), from at most 8 voxels, in the same undo step; the bucket fills when it gathered 8, else it stays empty. On endless water or lava the bucket fills and the world does not change. A bucket filled in the world is empty again once poured; the palette\'s never run out.'; // SP7e: 4 blocks, lava, the bucket that fills
  /** Item 9's sim line (as Tasks 2 and 13 left it, with SP7f's and SP7e's modules since) and the test entry's SP7d line. */
  const ITEM9_SIM = '    sim/fluidSim.ts permanence.ts simReader.ts drainMap.ts simAccess.ts (SP7c) edits.ts diffStore.ts (SP5a) simLimits.ts editLimits.ts (SP7d) flowWalk.ts localFlow.ts (SP7f) wake.ts fluidReturn.ts lavaStep.ts (SP7e) underIce.ts (SP8b1)   L2';
  const ITEM9_TEST = '        (SP7d: the impact map in harness/impactMap.ts, harness/browserMap.ts and harness/sentinels.ts; the selector in tools/select.ts)';

  test('§4.11\'s classification, the share\'s room mask and the bucket\'s take as built (SP7d spec §14 item 6)', () => {
    const at = text.indexOf('### 4.11 Runtime fluids');
    const s411 = text.slice(at, text.indexOf('\n### ', at + 1));
    for (const t of [ITEM6_RULE1, ITEM6_MASK, ITEM6_BUCKET]) expect(s411).toContain(t);
    expect(s411).not.toContain('a flooded cave is sea-connected when a search through cave water inside its column\'s 3 × 3 reaches the sea or a river');
    // The Rules list keeps its 8 bullets; the bucket's paragraph follows it, before **Activation.**
    const rules = s411.slice(s411.indexOf('**Rules**'), s411.indexOf('**Activation.**'));
    expect(rules.split('\n').filter((l) => l.startsWith('- '))).toHaveLength(8);
    expect(rules.trimEnd().endsWith(ITEM6_BUCKET)).toBe(true);
  });

  test('§6.4\'s F2, A2, F3 and C7 rows as built (SP7d spec §14 item 7)', () => {
    const cells = (l: string): string[] => l.split(' | ');
    const f2 = line('| F2 |');
    expect(f2.startsWith('| F2 | worst-case flood (SP7d, approval II: ')).toBe(true);
    expect(f2).toContain('| F2 | worst-case flood (SP7d, approval II: the heavier, by updates to rest, of a maximal water paste of 32,768 voxels released by an edit into a ≥ 100k-voxel dry cave net and a big permanent body breached into such a net) (SP7c: `THRESHOLDS` rows from SP7a, inactive until SP7c starts; amended by SP7a, SP7b, SP7c, SP7d) | ');
    // The bounds cell unchanged (approval II re-poses the scenario only).
    expect(cells(f2).at(-1)).toBe('updates ≤ cap per tick; diff ≤ 5.25 B per changed voxel (the whole encoded records, read once settled); remesh ≤ 10 Hz per section; tick p95 ≤ 4 ms over busy ticks, on the reference machine\'s bench row |');
    const a2 = line('| A2 |');
    expect(a2).toContain('`farSeaCaveShare` gated 0');
    // SP7f's clause and bound follow SP7d's since SP7f (its spec §16 item 3), rewritten in place.
    expect(a2).toContain('; SP7d: `farSeaCaveShare` gated 0 on quick caves (0 by construction under R-A′); SP7f ');
    expect(a2).toContain(' (amended by SP7a, SP7c, SP7d, SP7f, SP7e); SP8b1 ');
    expect(a2.endsWith('; `farSeaCaveShare` 0; `flowClass` 0; `permanenceLava` 0 (quick, full); `contacts` 0 (quick, full) |')).toBe(true);
    expect(THRESHOLDS.A2?.farSeaCaveShare).toEqual({ max: 0, activeFrom: 'SP7d', tiers: ['quick', 'full'] });
    const f3 = line('| F3 |');
    expect(f3).toContain('; SP7d: `spillRederive` recorded (a big lake\'s spills run to rest after every water voxel is scheduled, and after one edit inside the lake); SP7e (its spec §15): ');
    expect(f3).toContain('amended by SP7a, SP7b, SP7c, SP7d, SP7e) | ');
    expect(THRESHOLDS.F3).not.toHaveProperty('spillRederive');
    const c7 = line('| C7 |');
    expect(c7).toContain('SP7f owning its final definition and bound (→ SP7f)');
    expect(c7).not.toContain('SP7d owning its final definition and bound');
    expect(THRESHOLDS.C7?.waterWall?.activeFrom).toBe('SP7f');
  });

  test('§1\'s sim entry and test entry name SP7d\'s modules, which exist (SP7d spec §14 item 9)', () => {
    expect(layoutEntry(/^\s+sim\/fluidSim\.ts /).trim()).toBe(ITEM9_SIM.trim());
    const tokens = ITEM9_SIM.trim().split(/\s+/).filter((t) => t.endsWith('.ts')).map((t) => t.replace(/^sim\//, ''));
    expect(tokens).toHaveLength(15);
    expect(readdirSync(`${ROOT_DIR}src/sim`).filter((f) => f.endsWith('.ts')).sort()).toEqual([...tokens].sort());
    const entry = layoutEntry(/^\s+test\/ unit\/ metrics\//);
    expect(entry).toContain(ITEM9_TEST.trim());
    expect(text).toContain(`${ITEM9_TEST}\n`);
    for (const f of ['harness/impactMap.ts', 'harness/browserMap.ts', 'harness/sentinels.ts', 'tools/select.ts']) {
      expect(existsSync(`${ROOT_DIR}test/${f}`), `test/${f}`).toBe(true);
    }
  });

  /** Item 12's texts (the whole-branch review's docs-asbuilt-3, Task 27a): L15 re-posed and the cells in `assets/sp7d/`. */
  const ITEM12_BENCH = ' SP7d re-poses L15 (its approval II, the SP7d spec §10.1): a 64 × 64 × 8 box of finite water (32,768 voxels) pasted into rock through the edit path, the sim left to go quiet, then a voxel of its shell broken into a dry cave net of 379,017 voxels, with the same loop and clicks (amended by SP7d).';
  const ITEM12_G1 = '; SP7d re-measures every Chrome cell on its code into `assets/sp7d/` (a gated read takes `assets/sp7d/` when the file is there, else `assets/sp7c/`), with L15 re-posed on the paste flood, its parts and bounds unchanged (the SP7d spec §6.3, §10.1, approval II; amended by SP7d)';

  test('§8\'s risk 10 gives `C7.waterWall`\'s final definition and bound to SP7f (SP7d spec §14 item 11)', () => {
    const r10 = line('10. **Truncated settle fronts that look like walls.**');
    expect(r10).toContain('policy B needs SP7c (the sim\'s ticks); `C7.waterWall`\'s final definition and bound are SP7f\'s (moved from SP7d by the SP7d split, approval I; amended by SP7d), with the user\'s verdict on the fronts SP7a recorded ("quedan aceptables, anotamos para SP7b").');
    expect(r10).not.toContain('bound are SP7d\'s');
    expect(THRESHOLDS.C7?.waterWall?.activeFrom).toBe('SP7f');
  });

  test('the bench route\'s L15 and §6.4\'s G1 row as SP7d re-posed and re-measured them (SP7d spec §14 item 12)', () => {
    const bench = line('**Bench route `?bench=<preset>`');
    expect(bench).toContain(`with scripted clicks).${ITEM12_BENCH} It downloads JSON`);
    const cells = line('| G1 |').split(' | ');
    expect(cells.length, 'G1\'s row has three cells').toBe(3);
    // SP7f's clause follows it (the SP7f spec §16 item 9).
    expect(cells[1]).toContain(`${ITEM12_G1}; SP7f re-measures `);
    // The bounds cell unchanged: approval II re-poses the scenario only.
    expect(cells[2]).toContain('the flood leg L15: frame p95 ≤ 16.7 ms, no frame > 33 ms, main thread p95 ≤ 6 ms, the sim\'s busy-tick p95 over the whole flood ≤ 4 ms, edit → visible p95 ≤ 50 ms during the flood (SP7c, LR\'s, P1\'s and G2\'s bounds, the SP7c spec §12.3).');
  });

  test('§1\'s ci.yml line: five unit shards and three metrics-fast shards within the 20 jobs (SP7d spec §14 item 13; Task 27e, SDD rulings R47)', () => {
    const entry = layoutEntry(/^\s+\.github\/workflows\/ci\.yml /);
    expect(entry).toContain('the five unit shards (`.github/scripts/unitShards.mjs`)');
    expect(entry).not.toContain('the four unit shards');
    expect(entry).toContain('; SP7d: five unit shards, three metrics-fast shards, still 20)');
  });

  test('the later SPs\' "Received from SP7d" lines (SP7d spec §14 item 10)', () => {
    const RECEIVED = '- Received from SP7d (its spec §18; amended by SP7d): ';
    const cases: ReadonlyArray<readonly [string, string, readonly string[]]> = [
      // The bucket's leftover water joins SP7e's line at the user's check (the SP7d spec §18, Task 28).
      ['SP7e', spEntry('SP7e', 'SP7f'), [
        'R-A′', 'L12\'s backlog', 'measurement tiers', 'a thin film at a big lake\'s shore', 'water on a slope',
        '`GATHER_RADIUS` 3 or 4', '"los podemos ir arreglando sobre la marcha"',
      ]],
      ['SP7f', spEntry('SP7f', 'SP8a'), ['reset after a fall', 'drops saved ticks by genKey', 'milestone pass at its start']],
      ['SP11', spEntry('SP11', 'SP12'), ['`&legs=`', 're-posed L15']],
    ];
    for (const [id, entry, phrases] of cases) {
      const lines = entry.split('\n').filter((l) => l.startsWith(RECEIVED));
      expect(lines, `${id}'s entry: one "Received from SP7d" line`).toHaveLength(1);
      for (const phrase of phrases) expect(lines[0], `${id}: ${phrase}`).toContain(phrase);
    }
  });

  test('every SP7d §14 item is pinned in this describe (SP7d spec §14; SP6a\'s P52 helper)', ({ task }) => {
    expectSectionItemsPinned(task, 'SP7d', '2026-12-15-sp7d-water-simple-measure-design.md',
      '## 14. Master §10 amendments (made by the tasks §15 names: items 1-5 and 8 with the plan\'s first commit (Task 1), items 6, 7 and 9 in Task 25, item 10 at the exit, items 11 and 12 added by the whole-branch review (Task 27a, SDD rulings R41), item 13 by the CI rebalance (Task 27e, SDD rulings R47); pinned in \'master spec amendments (SP7d §14)\' in `test/arch/masterSpec.test.ts`, with a completeness test reading this section)',
      '## 15. Estimated task outline (measurement first)', 'SP7d spec §14', 13);
  });

  test('SP7d started; `C7.waterWall` waited for SP7f, which has started (SP7d spec §13, approval I; SP7f spec §14)', () => {
    expect(STARTED_SPS).toContain('SP7d');
    expect(STARTED_SPS).toContain('SP7e');
    // SP7f joined in its block 2 push, which activates `C7.waterWall` (the SP7f spec §14).
    expect(STARTED_SPS).toContain('SP7f');
    expect(CURRENT_SP).toBe('SP8b1');
    expect(THRESHOLDS.C7?.waterWall).toEqual({ max: 0, activeFrom: 'SP7f' });
  });
});

describe('master spec amendments (SP7f §16)', () => {
  const line = (head: string): string => {
    const l = text.split('\n').find((x) => x.startsWith(head));
    expect(l, `no line starting ${head}`).toBeDefined();
    return l!;
  };
  /** A `###` section of the master, from its heading to the next heading of any level 2 or 3. */
  const section = (head: string): string => {
    const at = text.indexOf(`\n${head}`);
    expect(at, `no section ${head}`).toBeGreaterThan(-1);
    const end = text.slice(at + 1).search(/\n##+ /);
    return text.slice(at + 1, end < 0 ? undefined : at + 1 + end);
  };
  const spec = (file: string): string => readFileSync(`${ROOT_DIR}docs/superpowers/specs/${file}`, 'utf8');
  const thousands = (n: number): string => n.toLocaleString('en-US');

  /** The coast's fill as §3.9 states it (the SP7f spec §6.6), its lake-rim exception included. */
  const COAST_FILL = '**The coast\'s fill** (SP7f, its spec §6.6): an untagged open voxel at y ≤ 63 also takes a sea source, except where the nearest lattice corner has `lakeMask` > 0 (a lake or its rim), which keeps the rule before; one helper serves `aquiferColumn` and `pointRule`, so DT2 stays 0; `waterLevel` does not change, so the spawn, the map and the teleport read the same level and the map draws the filled hollows as land (amended by SP7f).';
  /** The edge rule as §3.14 states it (the SP7f spec §6.3). */
  const EDGE_RULE = '**The edge rule** (SP7f, its spec §6.3: never guess): a voxel outside the window matters only when it is nearer than the nearest drop found (in step 2 as near counts too), or no drop was found; the settle (1) runs offering only the sides that every possible content of the unknown voxels would give, (2) runs on with every uncertain offer allowed and, if that cannot change K, keeps the result of (1), (3) otherwise settles again, reading the unknown voxels from T\'s point functions; a stop request is honoured in every step.';
  /** What a settle row or risk 10 may no longer name (the SP7a caps and the 16 built from them). */
  const OLD_CAPS = ['cap 12', '12 / 14', '14 + 2', '12 + 4', '≤ 16 blocks', 'FLUID_CAP_WATER', 'FLUID_CAP_LAVA', 'A front stops at **12'];

  test('§3.9, §3.14 and risk 10 hold the 5 × 5, the edge rule and the coast\'s fill with its lake-rim exception; the settle rows name no cap; the rings follow rings.ts (SP7f spec §16 item 1)', () => {
    const s39 = section('### 3.9 ');
    expect(s39).toContain(COAST_FILL);
    expect(s39).toContain('D settles each column over the 5 × 5 columns of protos around it with the edge rule (3.14; SP7f)');
    // §3.8's untagged air beside it (rulings R33).
    expect(section('### 3.8 ')).toContain('untagged air takes the position\'s `surfaceWaterLevel` (SP7a), and at y ≤ 63 a sea source outside a lake\'s or its rim\'s corner (the coast\'s fill, §3.9; SP7f)');
    const s314 = section('### 3.14 ');
    expect(s314).toContain('**Input:** the 5 × 5 proto fluid (the 3×3 before SP7f; `SETTLE_RADIUS` 2, its spec §6.2)');
    expect(s314).toContain('**The window** (SP7f): D settles K from the **5 × 5** columns of protos around it (`SETTLE_RADIUS` 2; light and mesh keep their 3×3), and follows no stream outside it.');
    expect(s314).toContain(EDGE_RULE);
    expect(s314).toContain('(SP7a\'s caps 12 / 14, and the 16 built from them with the search, are gone)');
    expect(s314).not.toContain('A front stops at **12');
    expect(s314).not.toContain('cap + search ≤ 16');
    expect(SETTLE_RADIUS).toBe(2);
    const r10 = line('10. **Truncated settle fronts that look like walls.**');
    for (const t of ['5 × 5', 'the edge rule', 'the coast\'s fill', '`C7.seamColumns`, `seamVoxels` and `seamFronts`']) expect(r10, `risk 10: ${t}`).toContain(t);
    const settleRows = text.split('\n').filter((l) => l.startsWith('| settle |'));
    expect(settleRows).toEqual([
      '| settle | 5 × 5 proto (with springs) | 5 × 5 proto, and T\'s point functions past it (the edge rule) | own final + the generated-fluid layer | every fluid-deciding read from the proto or T\'s point functions, both pure; no stream followed outside the 5 × 5 (amended by SP7a, SP7f) |',
      '| settle | 5 × 5 with no distance cap and the edge rule (amended by SP7a, SP7f) | own column (water walls); 2-cycle CA (not exact); a whole-region settle (no bound on what a column reads) |',
    ]);
    for (const t of [...settleRows, r10]) for (const gone of OLD_CAPS) expect(t, gone).not.toContain(gone);
    // The rings, against `rings.ts`: T at RD + 4, unload at RD + 6, the proto ring RD + 2 … RD + 4.
    expect(RING_EXTRA).toEqual({ T: 4, D: 2, L: 1, MESH: 0 });
    expect(KEEP_VOXELS_EXTRA).toBe(6);
    expect(line('Visible radius RD therefore needs')).toBe(`Visible radius RD therefore needs L at RD+${RING_EXTRA.L}, D at RD+${RING_EXTRA.D} and T at RD+${RING_EXTRA.T} (RD+3 before SP7f's 5 × 5 settle). Unload uses hysteresis at RD+${KEEP_VOXELS_EXTRA} (RD+5 before it; amended by SP7f).`);
    expect(line('**Proto retention.**')).toContain(`while the column lies in the ring RD+${RING_EXTRA.L + 1}..RD+${RING_EXTRA.T} (RD+2..RD+3 before SP7f's 5 × 5 settle; amended by SP7f)`);
    expect(line('**Unload.**')).toContain(`Voxels are freed beyond RD+${KEEP_VOXELS_EXTRA} (RD+5 before SP7f's 5 × 5 settle; amended by SP7f)`);
    expect(line('- D becomes eligible when')).toBe('- D becomes eligible when all 5 × 5 are at ≥ Proto (its settle\'s window, `SETTLE_RADIUS` 2; the 3×3 before SP7f; amended by SP7f).');
    expect(line('| extra proto slots ')).toContain(`kept only in the outer rings RD+${RING_EXTRA.L + 1}..RD+${RING_EXTRA.T} (`);
    const tSet = [12, 16, 24].map((rd) => stageOffsets(rd).T.length);
    expect(tSet).toEqual([953, 1453, 2733]);
    expect(line('| SAB store at RD12 / RD16 / RD24 ')).toContain(`(the T set: the RD disc grown by ${RING_EXTRA.T} columns in each direction, ${tSet.join(' / ')} columns,`);
    const worst = [12, 16, 24].map((rd) => discOffsets(rd + KEEP_VOXELS_EXTRA).length);
    expect(worst).toEqual([1085, 1597, 2933]);
    expect(line('| SAB store worst case ')).toContain(`inside the RD+${RING_EXTRA.T + 1}..RD+${KEEP_VOXELS_EXTRA} unload hysteresis (the disc of RD + ${KEEP_VOXELS_EXTRA}: ${worst.map(thousands).join(' / ')} columns since SP7f's 5 × 5 settle;`);
  });

  test('§4.11\'s runtime holds the local rule, the upstream walk, bit 6\'s meaning and the waking set (SP7f spec §16 item 2)', () => {
    const s411 = section('### 4.11 ');
    expect(s411).toContain('- permanent flows by the **local rule** (SP7f, its spec §7.1-§7.3; `localFlow.ts`): a voxel of permanent flow takes the best (fullest) offer of its neighbours by `ruleOffers` over the world as it is now');
    expect(s411).toContain('a generated flow is permanent when the **upstream walk** (`flowWalk.ts`) through the generated bytes, each step to a neighbour that offers it its value, reaches a permanent source (the walk parks the voxel where it needs a column that is not loaded, never guessing;');
    expect(s411).toContain('permanent water feeds only while permanent water feeds it');
    expect(s411).toContain('**bit 6** of a sim-written byte means "permanent here, though generated as small water"');
    expect(s411).toContain('**The waking set** (SP7f, its spec §7.4): when what a voxel lets through changes, or a standing source there does, besides the voxel and its 6 neighbours every water voxel without bit 7 within 4 blocks (Manhattan, horizontal) on layers y and y + 1 has its passable sides scheduled, lava and standing sources left out;');
    // Since SP7e pastes, cuts and moves wake water too, and an edit wakes only where fluid is near.
    expect(s411).toContain('since SP7e (its spec §6.1, §6.2; amended by SP7e) pastes, cuts and moves wake water as a click does, and every edit, undo and redo included, schedules only where water or lava lies near it, now or before the edit (`wake.ts`): its 7 voxels with some within 2 steps, the waking set with some in that set\'s reach.');
    expect(s411).not.toContain('schedule nothing');
    expect(existsSync(`${ROOT_DIR}src/sim/wake.ts`)).toBe(true);
    // The per-column derivation's bullet is gone (the master never named SP7c's `held` rule).
    expect(s411).not.toContain('permanent flows re-derived each tick');
    expect(s411).not.toContain('cap 12');
    for (const f of ['flowWalk', 'localFlow']) expect(existsSync(`${ROOT_DIR}src/sim/${f}.ts`), f).toBe(true);
    expect(existsSync(`${ROOT_DIR}src/sim/permanentFlow.ts`)).toBe(false);
  });

  test('§6.4\'s C7, B4, DT1, F4, A5, A2 and F1 rows name SP7f\'s parts with their bounds (SP7f spec §16 item 3)', () => {
    const row = (id: string): string => line(`| ${id} |`);
    const bounds = (id: string): string => row(id).split(' | ').at(-1)!;
    // C7: `waterWall` 0 on the rule itself, `extraVoxels` 0 above its pins, the seam parts 1 over theirs (`SEAM_PINS`).
    const c7 = THRESHOLDS.C7!;
    expect([c7.waterWall, c7.extraVoxels]).toEqual([{ max: 0, activeFrom: 'SP7f' }, { max: 0, activeFrom: 'SP7f' }]);
    for (const k of ['seamColumns', 'seamVoxels', 'seamFronts']) expect(c7[k], k).toEqual({ max: 1, activeFrom: 'SP7f', tiers: ['quick', 'full'] });
    const pins = (tier: 'quick' | 'full', k: 'columns' | 'voxels' | 'fronts'): string => (['default', 'presets', 'biomes'] as const).map((g) => thousands(SEAM_PINS[tier]![g]![k])).join(' / ');
    expect(row('C7')).toContain('SP7f\'s parts (its spec §8.2): `waterWall` on the rule itself (the whole region\'s settle: any stream with open cave air beside it that it should have entered, whatever bit 6 says), gated 0 from SP7f (a TIGHTEN of 3.3 per km²) / `extraVoxels`, D\'s output on every profile, open air included, bit 6 aside, against the whole region\'s settle: water that should not exist, fuller than it should be or the wrong fluid, every tier / `seamColumns`, `seamVoxels` and `seamFronts`');
    expect(row('C7')).toContain(`quick, default / presets / biomes, ${pins('quick', 'columns')} columns, ${pins('quick', 'voxels')} voxels, ${pins('quick', 'fronts')} fronts; full ${pins('full', 'columns')}, ${pins('full', 'voxels')}, ${pins('full', 'fronts')}), gated on quick and full (amended by SP7f); the presets' ${SEAM_PINS.quick!.presets!.fronts} fronts on quick are the reading with contact rock, 6 before; `);
    const extra = (tier: 'fast' | 'quick' | 'full'): string => (['default', 'presets', 'biomes'] as const).map((g) => SEAM_PINS[tier]![g]?.extra ?? '–').join(' / ');
    expect(row('C7')).toContain(`\`extraVoxels\` is read as the voxels above the count pinned there for its group and tier (\`extra\`; default / presets / biomes, fast ${extra('fast')}, quick ${extra('quick')}, full ${extra('full')}), what contact rock leaves at the chunk borders: one bound per tier, at its worst group, the user's of 2026-12-31 (full is a sum over nine regions, the worst single one still ${SEAM_PINS.fast!.biomes!.extra}); with the contacts off every pin counts as 0; the seam parts compare D with the whole region in rounds with the contacts (\`wholeDecorate\`), and the contact rock that differs is recorded beside them, not gated (amended by SP8b1) |`);
    expect(bounds('C7')).toBe(`0 / 0 / 0 / 0 / 0.9-1.1 / ≤ 8.1 / ≤ 3.7% / ≤ 2 / ${c7.waterWall!.max} (≤ 3.3 per km² before SP7f) / ≤ 1% / 0 / ≥ 6 / ≤ 2.05 (quick, full) / ${c7.extraVoxels!.max} above its pin / ≤ ${c7.seamColumns!.max} each over its pin (quick, full) |`);
    // B4: `landTopsBelowSea` leaves the filled hollows out (approval II), `filledHollowShare` counts them.
    expect(THRESHOLDS.B4?.landTopsBelowSea).toEqual({ max: 0.01, activeFrom: 'SP3c' });
    expect(row('B4')).toContain('SP7f (its spec §6.6, §8.2, approval II): `landTopsBelowSea` leaves out the positions filled only by the coast\'s fill');
    expect(row('B4')).toContain('and `filledHollowShare` counts them, gated on every tier at the worst reading of the three tiers × 1.15');
    expect(bounds('B4')).toBe(`< 1% / 0 / ≥ 70% / ≤ 1% / ≤ ${THRESHOLDS.B4!.filledHollowShare!.max} |`);
    expect(THRESHOLDS.B4?.filledHollowShare).toEqual({ max: 0.023, activeFrom: 'SP7f' });
    // DT1 and F4: against the same 5 × 5 window (approval III), bounds unchanged.
    expect(row('DT1')).toContain('SP7f (its spec §8.2, approval III): `settleReference` compares each interior column with the slow reference settled over the **same 5 × 5 window**, no longer the window\'s whole T, over the three windows and a fourth, column (−11, −9) of large_biomes \'42\' (`EDGE_SETTLE_WINDOW`), which exercises the edge rule; it can no longer show that the window is big enough, which C7\'s seam parts do (amended by SP7f). SP7e (its spec §15): `simLavaDiffs`, ');
    expect(THRESHOLDS.DT1?.settleReference).toEqual({ max: 0, activeFrom: 'SP7a' });
    expect(row('F4')).toContain('SP7f (its spec §6.4, §8.2, approval III): `finalBytes` against the slow reference over the column\'s own 5 × 5 window, no longer the whole region\'s settle;');
    expect(row('F4')).toContain('recorded as `droppedEntries` (amended by SP7f); SP8b1 ');
    expect(THRESHOLDS.F4?.finalBytes).toEqual({ max: 0, activeFrom: 'SP7b' });
    // A5: the springs' rule and `springsTruncated` redefined, its bound unchanged.
    expect(row('A5')).toContain('SP7f (its spec §6.4, §8.2): a spring is placed only when its lone run, settled with no cap, stays inside its 3 × 3 less one block and no column receives more than 700 voxels from its own column\'s springs');
    expect(row('A5')).toContain('and `springsTruncated` counts the springs of the three kinds whose lone run leaves their 3 × 3, over those springs (a run no longer sets bit 6), its bound unchanged (amended by SP7f) |');
    expect(THRESHOLDS.A5?.springsTruncated).toEqual({ max: 0, activeFrom: 'SP7a', tiers: ['quick', 'full'] });
    // A2: `flowClass` 0, every tier.
    expect(row('A2')).toContain('SP7f (its spec §8.2): `flowClass`, the permanent generated flow the runtime reads as finite, gated 0 on every tier;');
    expect(bounds('A2')).toBe(`≤ 0.1% / ≤ 0.1% of fluid voxels; the four permanence parts 0; \`farSeaCaveShare\` 0; \`flowClass\` ${THRESHOLDS.A2!.flowClass!.max}; \`permanenceLava\` ${THRESHOLDS.A2!.permanenceLava!.max} (quick, full); \`contacts\` ${THRESHOLDS.A2!.contacts!.max} (quick, full) |`);
    expect(THRESHOLDS.A2?.flowClass).toEqual({ max: 0, activeFrom: 'SP7f' });
    // F1: `restState` 0 on quick and full.
    expect(row('F1')).toContain('every scenario comes to rest; SP7f: `restState` (its spec §8.2), on real terrain (the quick and full caves regions; fast keeps the three small fixtures, the pump, the stall and the mixed pool), all permanent water woken to rest, then breaks and 250 random edits, then, at rest, against a windowless settle of the standing permanent sources: the streams stopped short and the voxels changed since generation holding permanent water with no permanent source, gated 0 on quick and full;');
    expect(bounds('F1')).toBe(`≤ 40 ticks / identical / 0 drift / 0 mismatches / finite / ${THRESHOLDS.F1!.restState!.max}; SP7e's parts 0, \`lavaRestTicks\` ≤ ${thousands(THRESHOLDS.F1!.lavaRestTicks!.max!)} (quick, full) |`);
    expect(THRESHOLDS.F1?.restState).toEqual({ max: 0, activeFrom: 'SP7f', tiers: ['quick', 'full'] });
  });

  test('saved ticks are kept on every open, here and in SP7c\'s D27 and §8.1 and SP7d\'s §18 (SP7f spec §16 item 4)', () => {
    expect(text).not.toContain('dropped under another genKey');
    expect(line('- trailer: a u16 count, then pending runtime fluid ticks')).toContain('kept on every open, whatever the world\'s genKey, and dropped only by a terrain Apply, when it starts: a tick only asks for a voxel to be looked at again, so an old one cannot write anything wrong; amended by SP7f, its spec §9, and by SP7e, its spec §12.4).');
    expect(section('### 4.11 ')).toContain('- ticks kept on every open, whatever the world\'s genKey, and dropped only by a terrain Apply, when it starts, the drying timers with them; what an edit asks for during the Apply is kept (amended by SP7f, its spec §9, and by SP7e, its spec §12.4).');
    const sp7c = spec('2026-12-04-sp7c-water-sim-design.md');
    const d27 = sp7c.split('\n').find((l) => l.startsWith('  - a column\'s ticks are'));
    expect(d27).toContain('a column\'s ticks are kept on every open, whatever its saved genKey (amended by SP7f, its spec §9');
    const s81 = sp7c.slice(sp7c.indexOf('\n### 8.1 The trailer (D27)\n'), sp7c.indexOf('\n### 8.2 '));
    expect(s81).toContain('a column keeps its ticks on every open, whatever its header genKey (amended by SP7f, its spec §9');
    expect(s81).toContain('A column under another genKey (an older-generator open, §2.7) keeps them too since SP7f');
    expect(s81).not.toContain('drops them, and its entries stay');
    const sp7d = spec('2026-12-15-sp7d-water-simple-measure-design.md');
    const s18 = sp7d.slice(sp7d.indexOf('\n## 18. Notes handed to later SPs\n'), sp7d.indexOf('\n## 19.'));
    expect(s18).toContain('the GV bump keeps the saved ticks on every open, under any genKey, dropping them only after a terrain Apply (amended by SP7f, its spec §9;');
  });

  test('rule 4\'s "As built" paragraphs name GENERATOR_VERSION 12, terrain 8 and decorate 4 (SP7f spec §16 item 5; SP8b1 spec §4.11)', () => {
    const terrain = STAGES.find((st) => st.id === 'terrain')!.version;
    const decorate = STAGES.find((st) => st.id === 'decorate')!.version;
    expect([GENERATOR_VERSION, terrain, decorate]).toEqual([12, 8, 4]);
    expect(text).toContain(`The \`terrain\` stage is version ${terrain} with \`params: ['density', 'surface', 'caves', 'aquifer', 'springs', 'ores', 'lavaLakes']\`; \`GENERATOR_VERSION\` ${GENERATOR_VERSION}. SP7a built terrain 6 and \`GENERATOR_VERSION\` 10; SP7f's one push raised them to 7 and 11, with the \`decorate\` stage 2 → 3 (its spec §6.7; amended by SP7f), and SP8b1's to ${terrain} and ${GENERATOR_VERSION}, with \`decorate\` 3 → ${decorate} (its spec §4.11). The last two groups are SP8b1's (its spec §4.9; amended by SP8b1).`);
    for (const old of [6, 7]) expect(text).not.toContain(`The \`terrain\` stage is version ${old} with`);
  });

  test('no file of src/sim/ still calls every lake finite (SP7f spec §16 item 6)', () => {
    const STALE = [
      'A lake\'s sources are never passed', 'a lake broken at its rim', 'a waterlogging block placed in an untouched lake',
      '**finite** (a lake\'s or a closed flooded cave\'s volume)',
    ];
    const files = readdirSync(`${ROOT_DIR}src/sim`).filter((f) => f.endsWith('.ts'));
    expect(files.length).toBeGreaterThan(0);
    for (const f of files) {
      // Comment lines joined, so a sentence wrapped across lines is still found.
      const src = readFileSync(`${ROOT_DIR}src/sim/${f}`, 'utf8').replace(/\n\s*\*\s?/g, ' ');
      for (const t of STALE) expect(src, `${f}: ${t}`).not.toContain(t);
    }
  });

  test('§10\'s SP7f entry and §7\'s measured line as built; SP7d\'s pass took the place of the start pass (SP7f spec §16 item 7)', () => {
    const entry = spEntry('SP7f', 'SP8a');
    const lines = entry.trimEnd().split('\n');
    // The contents: the generator, the runtime, the saves, the version.
    for (const t of [
      '`wallFront5`', '`floodedCeiling2`', '5 × 5', 'the edge rule', '`C7.extraVoxels`', 'the seam parts', 'the coast\'s fill',
      'the local rule', 'the upstream walk', 'bit 6', 'the waking set', 'saved ticks kept on every open', '`GENERATOR_VERSION` bump (10 → 11',
    ]) expect(lines[1], `the contents name ${t}`).toContain(t);
    expect(lines[1]).toContain('SP7d\'s milestone pass of 2026-12-18 at 75228c99, which read the same `src/`, took the place of a pass at this SP\'s start (its spec §10)');
    expect(lines[2]).toBe('- **Deliverable:** "falls run on to a lake or to level ground, the hollows by the sea are lagoons, and water you touch follows the same rule and comes to rest".');
    // Each received line ends with its outcome.
    for (const [from, outcome] of Object.entries(SP7F_OUTCOME)) {
      const mine = lines.filter((l) => l.startsWith(`- Received from ${from} `));
      expect(mine, `one "Received from ${from}" line`).toHaveLength(1);
      expect(mine[0]!.endsWith(outcome), `${from}'s outcome`).toBe(true);
    }
    expect(existsSync(`${ROOT_DIR}docs/superpowers/specs/2026-12-19-sp7f-water-fronts-design.md`)).toBe(true);
    // SP12's pointer to `C7.waterWall`, delivered.
    expect(sp12Entry()).toContain('the SP7a spec\'s rulings R24 item 1; amended by SP7a) (delivered in SP7f, max 0; amended by SP7f)');
    // §7's line, literals: every `bench:record` rewrites the live files (SP7c's rulings R37).
    const measured = line('- **Measured in SP7f** (amended by SP7f): ');
    for (const t of [
      '`sim.tick`', 'p50 0.667 ms, p95 1.207 ms, p99 1.695 ms', '`decorate.column`', 'p50 1.163 ms, p99 1.703 ms', 'p99 5.98 ms in the bench and 6.47 ms in plain Node',
      '41.1 s of CPU and 114.5 MiB', '59.0 s and 176.3 MiB', '6,114.2 ms with 4 workers', '4,512.5 ms with 6',
    ]) expect(measured, t).toContain(t);
  });

  test('SP7e receives the runtime rule its lava will use, and the backlog what SP7f leaves (SP7f spec §16 item 8)', () => {
    const received = spEntry('SP7e', 'SP7f').split('\n').filter((l) => l.startsWith('- Received from SP7f (its spec §16; amended by SP7f): '));
    expect(received).toHaveLength(1);
    for (const t of ['the **local rule**', '`localFlow.ts`', 'the upstream walk', '**bit 6**', 'the waking set', 'water only', 'cap 14']) expect(received[0], t).toContain(t);
    const backlog = readFileSync(`${ROOT_DIR}docs/backlog.md`, 'utf8');
    const water = backlog.slice(backlog.indexOf('\n## Water\n')).split('\n');
    for (const head of [
      '- **Finite water routed around permanent water (', '- **Border passes, for the cuts that remain at chunk borders (', '- **The sea stands above some low lakes (',
    ]) expect(water.filter((l) => l.startsWith(head)), head).toHaveLength(1);
  });

  test('§6.4\'s G1 row and §7\'s fill as SP7f left them (SP7f spec §16 item 9)', () => {
    const cells = line('| G1 |').split(' | ');
    expect(cells[1]!.endsWith('; SP7f re-measures every gated Chrome cell on its code into `assets/sp7f/` (a gated read takes `assets/sp7f/` when the file is there, else `assets/sp7d/`), the legs and their parts unchanged (the SP7f spec §10, §17; amended by SP7f)')).toBe(true);
    const fill = THRESHOLDS.G1!.mediumFill4wMs!;
    expect(fill.max).toBe(7000);
    expect(cells[2]).toContain(`RD12 fill ≤ ${fill.max! / 1000} s with the 4-worker cap (≤ 6 s until SP7f, the user's decision of 2026-12-22, the SP7f spec's Threshold log; amended by SP7f)`);
    expect(text).toContain(`  - Wall time ≤ ${fill.max! / 1000} s on the reference laptop with the bench cap of 4 workers and the throttle (≤ 6 s until SP7f, the user's decision of 2026-12-22; amended by SP7f);`);
    const t = stageOffsets(12).T.length;
    expect(t).toBe(953);
    expect(line('- **Fill:** ')).toContain(`(exact sets: T 825 / D 705 / L 593 / mesh 489; amended by SP4a; T ${t} since SP7f's 5 × 5 settle, amended by SP7f)`);
  });

  test('every SP7f §16 item is pinned in this describe (SP7f spec §16; SP6a\'s P52 helper)', ({ task }) => {
    expectSectionItemsPinned(task, 'SP7f', '2026-12-19-sp7f-water-fronts-design.md', '## 16. Master spec amendments', '## 17. Exit evidence', 'SP7f spec §16', 9);
  });
});

describe('master spec amendments (SP7e §11)', () => {
  test('§1\'s metrics entry and "Banned APIs" name sp7eGoldens.ts (the sp7e.* golden), which exists', () => {
    const entry = layoutEntry(/^\s+metrics\/\*\.ts\s/);
    expect(entry).toContain('SP7e: sp7eGoldens.ts, the sp7e.* golden;');
    expect(existsSync(`${ROOT_DIR}src/metrics/sp7eGoldens.ts`), 'src/metrics/sp7eGoldens.ts does not exist').toBe(true);
    expect(DET_FILES.has('metrics/sp7eGoldens.ts')).toBe(true);
    const line = text.split('\n').find((l) => l.includes('(`DET_FILES` in `test/arch/rules/banned.ts`:'));
    expect(line).toContain('and the SP7a goldens, `metrics/sp7aGoldens.ts`, and the SP7e golden, `metrics/sp7eGoldens.ts`,');
    // The list's end and its "amended by" moved to 'master spec amendments (SP8b1 §4.11, §6)'.
  });

  test('§2.2\'s terrain palette gains obsidian, id 65, then SP8a\'s five, ids 66 to 70, then SP8b1\'s 14 ores, ids 71 to 84: 77 types and 85 states', () => {
    const para = text.split('\n').find((l) => l.startsWith('**Terrain palette**'));
    expect(para, 'no Terrain palette paragraph in §2.2').toBeDefined();
    expect(REGISTRY.stateKey(65)).toBe('obsidian');
    expect(para).toContain('SP7e appends `obsidian`, id 65, a property-less full cube, not carvable (the generator never places it)');
    expect(para).toContain('`SOUND` stone; the `sp7e.registry` golden hashes state 65 (amended by SP7e).');
    expect([66, 67, 68, 69, 70].map((s) => REGISTRY.stateKey(s))).toEqual(['oak_leaves', 'short_grass', 'fern', 'dandelion', 'poppy']);
    expect(REGISTRY.stateKey(71)).toBe('coal_ore');
    expect(REGISTRY.stateKey(84)).toBe('deepslate_ruby_ore');
    expect([REGISTRY.typeCount, REGISTRY.stateCount]).toEqual([77, 85]);
    expect(para!.endsWith(' (amended by SP7e). SP8a appends `oak_leaves`, `short_grass`, `fern`, `dandelion` and `poppy`, ids 66 to 70, placed by hand only, so the registry holds 63 types and 71 states (amended by SP8a). SP8b1 appends the seven ores in stone, then in deepslate, ids 71 to 84, so the registry holds 77 types and 85 states (amended by SP8b1).')).toBe(true);
    expect(para).not.toContain('58 types');
  });
});

describe('master spec amendments (SP8b1 §4.11, §6)', () => {
  test('§1\'s metrics entry and "Banned APIs" name sp8b1Goldens.ts (the sp8b1.* golden), which exists', () => {
    const entry = layoutEntry(/^\s+metrics\/\*\.ts\s/);
    expect(entry).toContain('SP7e: sp7eGoldens.ts, the sp7e.* golden; SP8b1: sp8b1Goldens.ts, the sp8b1.* golden)');
    expect(existsSync(`${ROOT_DIR}src/metrics/sp8b1Goldens.ts`), 'src/metrics/sp8b1Goldens.ts does not exist').toBe(true);
    expect(DET_FILES.has('metrics/sp8b1Goldens.ts')).toBe(true);
    const line = text.split('\n').find((l) => l.includes('(`DET_FILES` in `test/arch/rules/banned.ts`:'));
    // Moved from the SP7e describe: the list's end and its "amended by".
    expect(line).toContain('and the SP7e golden, `metrics/sp7eGoldens.ts`, and the SP8b1 golden, `metrics/sp8b1Goldens.ts`):');
    expect(line).toContain('(amended by SP1, SP2a, SP2b, SP3a, SP3c, SP3e, SP6a, SP6b, SP7a, SP7e, SP8b1 and SP8c1)');
  });
});

describe('SP7e: the documents as built (its spec §22)', () => {
  const section = (head: string, next: string): string => {
    const at = text.indexOf(head);
    expect(at, `no ${head} in the master`).toBeGreaterThan(-1);
    return text.slice(at, text.indexOf(next, at + head.length));
  };
  const other = (file: string): string => readFileSync(`${ROOT_DIR}docs/superpowers/specs/${file}`, 'utf8');
  const line = (head: string): string => {
    const found = text.split('\n').filter((l) => l.startsWith(head));
    expect(found, `one line "${head}"`).toHaveLength(1);
    return found[0]!;
  };

  test('D18: bulk edits wake fluids too, and lava moves', () => {
    expect(line('| D18 |')).toContain('Since SP7e a paste, a cut, a move and their undo wake the fluid around them as a click does, and lava moves as well as water (amended by SP7e, its spec §6.1, §9)');
  });

  test('§2.2: what bits 6 and 7 say on lava, and who reads them', () => {
    expect(line('| 6 | `unsettled`')).toContain('in a byte the sim wrote, "endless here, though generated as small"');
    expect(line('| 7 | finite')).toContain('since SP7e set on small lava too, and read by the walk for the push of a current');
  });

  test('§2.7: the schema number (8 since SP8a, 9 since SP8b1), `lavaSim`, the export file\'s version 2, the timers in the trailer', () => {
    const s27 = section('### 2.7 ', '\n## 3. ');
    expect(SCHEMA_VERSION).toBe(9);
    expect(WIWORLD_VERSION).toBe(2);
    expect(s27).toContain(`\`u32 version\` = ${WIWORLD_VERSION} (1 before SP7e; both are read)`);
    expect(s27).toContain('and an optional `lavaSim: 1`, the same mark for lava');
    expect(s27).toContain(`An open and an import both write today's \`schemaVersion\`, ${SCHEMA_VERSION}, over migrated parameters`);
    expect(s27).toContain('Since SP7e the number is 7: migration 6 → 7 changes nothing, the number itself is the guard');
    expect(s27).toContain('Since SP8a it is 8, by a migration 7 → 8 that changes nothing either');
    expect(s27).toContain(`Since SP8b1 it is ${SCHEMA_VERSION}, by a migration 8 → 9 that changes nothing either: it guards the 14 ores SP8b1 adds (amended by SP8b1, its design §4.11).`);
    expect(s27).toContain('bit 17 a drying timer, bits 18-30 the age of a tick that a full step put off, bit 31 lava\'s turn');
    expect(s27).toContain('past 65,535 records the timers are the ones left out');
    expect([TICK_TIMER, TICK_AGE_SHIFT, TICK_AGE_MAX, TICK_LAVA_TURN]).toEqual([2 ** 17, 18, 8191, 2 ** 31]);
  });

  test('§4.11: lava\'s rule, its step spread and its places, drying, the reactions, the cap of 256, the asked step, the Apply', () => {
    const s = section('### 4.11 ', '\n### 4.12 ');
    expect(s).toContain('keyed by `(dueTick, asked step, cz, cx, column-local voxel index)`');
    expect(s).toContain('**Drying (SP7e, its spec §7).**');
    expect(s).toContain(`after ${EVAPORATE_REST_TICKS} ticks with no write one eighth goes, and the next after ${EVAPORATE_STEP_TICKS} more`);
    expect(s, 'thin layers dry').not.toContain('layers of 1/8 kept');
    expect(s).toContain('**Lava (SP7e, its spec §9; `lavaStep.ts`).**');
    expect(s).toContain('step 2, last level 6');
    expect(s).toContain('on every sixth of water\'s steps');
    expect(s).toContain(`not under ${LAVA_TICK_MIN} evaluations a tick (\`LAVA_TICK_MIN\`)`);
    expect(s).toContain('every step that writes no lava commits once, at its end');
    expect(s).toContain(`still takes up to ${LAVA_STEP_PLACES} entries that wait for lava's turn (\`LAVA_STEP_PLACES\`)`);
    expect(s).toContain('falls, then shares by single eighths');
    expect(s).toContain('with no search for an edge and no drain map');
    expect(s).toContain('**Water meets lava (SP7e, its spec §10).**');
    for (const t of ['becomes **obsidian**', 'becomes **cobblestone**', 'turns that water into **stone**']) expect(s).toContain(t);
    expect(s, 'the reactions are here').not.toContain('lava still in SP7c');
    expect(SIM_MAX_UPDATES).toBe(256);
    expect(s).toContain(`a per-tick update count cap of ${SIM_MAX_UPDATES} (\`SIM_MAX_UPDATES\``);
    expect(s).not.toContain('8,192 to start');
    expect(s).toContain('dropped only by a terrain Apply, when it starts');
    expect(s).toContain('counted from the last multiple of 30');
    expect(s).toContain('The set is asked for water and for lava, whose drop search is 2 blocks');
    expect(s).toContain(`connected to it within ${GATHER_RADIUS} blocks (2 before SP7e)`);
    expect(s).toContain('On endless water or lava the bucket fills and the world does not change');
  });

  test('§4.12: the tools schedule, a move\'s source, the undo of a tool\'s step, the buckets, the torches', () => {
    const s = section('### 4.12 ', '\n### 4.13 ');
    expect(s).toContain('paste, cut and move too since SP7e, and only where fluid is near, §4.11');
    expect(text.split('\n').filter((l) => l.includes('schedule none until SP7e')), 'the old wording').toEqual([]);
    expect(s).toContain('A source cell whose generated value holds a fluid is left dry instead, but for a spring\'s own voxel');
    expect(s).toContain('The undo or redo of a tool\'s step accepts what the fluids did in its cells since');
    expect(s).toContain('The lava bucket pours small lava, 8/8, as the water bucket pours small water');
    expect(s).toContain('A fluid that enters a torch\'s voxel washes the torch away');
    expect(s).toContain('| {fluid:\'water\'|\'lava\', once?: true} |');
  });

  test('§6.4: the twelve new parts, each with its bound', () => {
    const rows: ReadonlyArray<readonly [id: 'F1' | 'F3' | 'A2' | 'DT1', parts: readonly string[], bound: string]> = [
      ['F1', ['dryRest', 'lavaTickLogDiffs', 'lavaVolumeDrift', 'lavaReturnMismatch', 'lavaRestState', 'lavaRestTicks', 'contactsLeft'], 'SP7e\'s parts 0, `lavaRestTicks` ≤ 20,000 (quick, full) |'],
      ['F3', ['lavaIdleTicks', 'lavaIdleDiffEntries', 'lavaTicksOutsideFront'], 'SP7e\'s three parts 0 (quick, full) |'],
      ['A2', ['permanenceLava'], '`permanenceLava` 0 (quick, full); `contacts` 0 (quick, full) |'],
      ['DT1', ['simLavaDiffs'], 'exact |'],
    ];
    expect(rows.flatMap((r) => r[1])).toHaveLength(12);
    for (const [id, parts, bound] of rows) {
      const row = line(`| ${id} |`);
      const sp7e = row.slice(row.lastIndexOf('SP7e ('));
      for (const p of parts) {
        expect(sp7e, `${id}.${p}`).toContain(`\`${p}\``);
        expect(THRESHOLDS[id]?.[p], `${id}.${p}`).toEqual({ max: p === 'lavaRestTicks' ? 20_000 : 0, activeFrom: 'SP7e', tiers: ['quick', 'full'] });
      }
      expect(row.endsWith(bound), `${id}'s bound`).toBe(true);
    }
  });

  test('§10: SP7e\'s received lines end with their outcomes, and four later SPs receive its notes', () => {
    const lines = spEntry('SP7e', 'SP7f').split('\n');
    for (const [from, outcome] of Object.entries(SP7E_OUTCOME)) {
      const mine = lines.filter((l) => l.startsWith(`- Received from ${from} `));
      expect(mine, `one "Received from ${from}" line`).toHaveLength(1);
      expect(mine[0]!.endsWith(outcome), `${from}'s outcome`).toBe(true);
    }
    expect(lines.find((l) => l.startsWith('- **Cut line:** '))).toContain('None was taken: all three shipped.');
    const FROM = '- Received from SP7e (its spec §19; amended by SP7e): ';
    const cases: ReadonlyArray<readonly [string, string, readonly string[]]> = [
      ['SP8b1', spEntry('SP8b1', 'SP8b2'), ['turned to rock by the generator', '`GENERATOR_VERSION`', 'the bound of `A2.contacts`', 'two neighbours cannot disagree', '5 × 5']],
      ['SP8c2', spEntry('SP8c2', 'SP8c3'), ['lava', 'hardening', 'a current']],
      ['SP11', spEntry('SP11', 'SP12'), ['the look of moving lava', 'weak machines']],
      ['SP12', text.slice(text.indexOf('**SP12 — '), text.indexOf('### Critical path and parallelism')), ['beyond obsidian, cobblestone and stone']],
    ];
    for (const [id, entry, phrases] of cases) {
      const mine = entry.split('\n').filter((l) => l.startsWith(FROM));
      expect(mine, `${id}'s "Received from SP7e" line`).toHaveLength(1);
      for (const p of phrases) expect(mine[0], `${id}: ${p}`).toContain(p);
    }
  });

  test('the older specs say what SP7e changed in them', () => {
    const cases: ReadonlyArray<readonly [file: string, phrases: readonly string[]]> = [
      ['2026-10-29-sp5b-saved-worlds-design.md', [
        `\`u32 version\` = ${WIWORLD_VERSION} (1 until SP7e`, `the import writes \`schemaVersion\` ${SCHEMA_VERSION}`,
      ]],
      ['2026-11-17-sp7a-water-design.md', ['`SCHEMA_VERSION` is 7 since SP7e', 'and 8 since SP8a, by the same kind of step', `and ${SCHEMA_VERSION} since SP8b1, by the same kind of step`]],
      ['2026-12-28-sp8a-textures-design.md', [`SP8b1 takes the number to ${SCHEMA_VERSION} in the same way`]],
      ['2026-11-01-sp5c-selection-tool-design.md', [
        '**Cut since SP7e** (amended by SP7e, its spec §6.3, §6.4)', '**Move since SP7e** (amended by SP7e, its spec §6.3, §6.4)',
        '(Delivered by SP7e: the cap is 256 updates a tick, not 8k',
      ]],
      ['2026-11-28-sp7b-water-reveal-design.md', [
        'lava is thick, which replaces "the same model, slower"', 'resting layers of 1/8 and 2/8 dry', 'made exact for the selection tool\'s steps',
      ]],
      ['2026-12-04-sp7c-water-sim-design.md', [
        '**D2, amended by SP7e**', 'Thin layers dry since SP7e', 'bit 7 is legal on lava', 'The rule since SP7e', '**Superseded by SP7e**',
        '**(dueTick, asked step, cz, cx, voxel index)**', '**Since SP7e** (its spec §6.1, §6.2)', '**Lava since SP7e**', '**The bucket since SP7e**',
        `not under ${LAVA_TICK_MIN} (\`LAVA_TICK_MIN\`)`, `up to ${LAVA_STEP_PLACES} entries of lava's turn (\`LAVA_STEP_PLACES\`)`,
        '**A tool\'s step since SP7e**', '**The trailer since SP7e**', '**The Apply since SP7e**', '**What became of these notes (SP7e',
      ]],
      ['2026-12-15-sp7d-water-simple-measure-design.md', [
        '**On lava since SP7e**', '`GATHER_RADIUS` is 4 since SP7e', '**The outcome (SP7e',
      ]],
      ['2026-12-19-sp7f-water-fronts-design.md', ['**Bit 6 on lava since SP7e**', '**The waking set since SP7e**']],
    ];
    for (const [file, phrases] of cases) for (const p of phrases) expect(other(file), `${file}: ${p}`).toContain(p);
  });

  test('README.md gives the bucket\'s reach, and the backlog keeps no "For SP7e\'s design"', () => {
    const readme = readFileSync(`${ROOT_DIR}README.md`, 'utf8');
    expect(readme).not.toContain('reaches only 2 blocks');
    expect(readme).toContain(`(${GATHER_RADIUS} since SP7e`);
    const backlog = readFileSync(`${ROOT_DIR}docs/backlog.md`, 'utf8');
    expect(backlog).not.toContain('## For SP7e\'s design');
    expect(backlog).toContain('**Small water at rest that still moves when something near it is touched');
  });

  const SP7E = '2026-12-24-sp7e-lava-and-tools-design.md';
  const root = (file: string): string => readFileSync(`${ROOT_DIR}${file}`, 'utf8');
  /** SP7e's own spec from the heading `head` up to the heading `next`. */
  const own = (head: string, next: string): string => {
    const s = other(SP7E);
    const at = s.indexOf(`\n${head}`);
    const end = s.indexOf(`\n${next}`, at + 1);
    expect(at, `no ${head} in SP7e's spec`).toBeGreaterThan(-1);
    expect(end, `no ${next} after ${head}`).toBeGreaterThan(at);
    return s.slice(at, end);
  };

  test('§4.17: the push of a current, one line of the walk', () => {
    const push = section('### 4.17 ', '\n## ').split('\n').filter((l) => l.startsWith('  - the push of a current (SP7e'));
    expect(push).toHaveLength(1);
    expect(push[0]).toContain(`times ${CURRENT_PUSH} blocks per tick each tick (\`CURRENT_PUSH\`)`);
    for (const t of ['falling or not at level 0', 'the sea, rivers and lakes never push', 'under 2 eighths', 'ankle-deep']) expect(push[0], t).toContain(t);
  });

  test('SP7e\'s spec: its status, the kept places and the fewest evaluations, and what Task 80 corrected', () => {
    const s = other(SP7E);
    const status = s.split('\n').find((l) => l.startsWith('Status: '))!;
    expect(status).toContain('**Approved by the user on 2026-12-25**');
    expect(status.startsWith('Status: **Complete (2026-12-28)**'), 'complete').toBe(true);
    expect(status).not.toMatch(/remain|not merged|not published/);
    expect(status).not.toContain('Nothing is built yet');
    expect(s, 'the user answered on 2026-12-26 (R63)').not.toMatch(/has not decided/);
    for (const [head, next] of [['### 9.6 ', '### 9.7 '], ['### 9.7 ', '## 10. '], ['## 14. ', '## 15. ']] as const) {
      expect(own(head, next), `${head}: the user's answer`).toContain('"Me parece bien 1a y 2a"');
    }
    expect(own('### 9.2 ', '### 9.3 ')).toContain(`up to ${LAVA_STEP_PLACES} entries of lava's turn (\`LAVA_STEP_PLACES\``);
    expect(own('### 9.6 ', '### 9.7 ')).toContain(`not under ${LAVA_TICK_MIN} evaluations (\`LAVA_TICK_MIN\`)`);
    expect(own('### 9.7 ', '## 10. ')).toContain(`the ${LAVA_STEP_PLACES} places are kept (\`LAVA_STEP_PLACES\`)`);
    expect(own('### 12.1 ', '### 12.2 '), 'R57').toContain('A file whose world has a newer schema number is refused with the same words');
    expect(own('### 16.1 ', '### 16.2 '), 'R50').toContain('285 at most');
    const links = own('## 20. ', '## 21. ');
    expect(links).toContain('within about 92 s, half of them within 60 s of the rest (§7.5)');
    expect(links).toContain('83 % is left at 1 min, 58 % at 3, 43 % at 5, 29 % at 10');
    expect(own('## 22. ', '## 23. '), 'line numbers of before SP7e').not.toContain('2126, 3606');
  });

  test('SP7e\'s spec §14: beside each bound, the published reading and SP7e\'s (Task 55)', () => {
    const rows = own('## 14. ', '## 15. ').split('\n').filter((l) => l.startsWith('| '));
    const read: ReadonlyArray<readonly [what: string, before: string, now: string, budget: string]> = [
      ['Sim tick p50 / p95 / p99', '0.717 / 1.393 / 1.936 ms', '0.782 / 1.306 / 1.570 ms', 'p95 ≤ 4 ms'],
      ['Flood tick p95 in Chrome', '1.380 ms', '1.505 ms', '4'],
      ['Flood, edit → visible', '10.3 ms', '21.2 ms', '50'],
      ['Edit → visible p95', '29.2 ms', '29.3 ms', '50'],
      ['Paste of the house → visible, p95 of 28', '149.1 ms', '141.3 ms', '500'],
      ['Largest paste → visible', '426.6 ms', '401.3 ms', '2,000'],
      ['Ghost slice', '1.61 ms', '1.91 ms', '4'],
      ['First load, 4 workers', '6,073 ms', '6,094 ms', '7,000'],
      ['GPU memory', '138.8 MB', '138.8 MB', '150'],
      ['JS heap / shared, streaming', '355.5 / 130.8 MB', '358.1 / 129.8 MB', '+10 MB at most'],
    ];
    for (const [what, before, now, budget] of read) {
      const mine = rows.filter((l) => l.startsWith(`| ${what} |`));
      expect(mine, `one row "${what}"`).toHaveLength(1);
      const cells = mine[0]!.split('|').map((c) => c.trim());
      expect(cells[2], `${what}, published`).toBe(before);
      expect(cells[3], `${what}, SP7e`).toBe(now);
      expect(cells[5], `${what}, the bound`).toContain(budget);
    }
  });

  test('SP7e\'s spec §24: each decision rule with its figure and its task, the answers to §23, and what was open, closed', () => {
    const built = own('## 24. As built', '## Threshold log');
    const rows = built.split('\n').filter((l) => l.startsWith('| §'));
    const rules: ReadonlyArray<readonly [rule: string, task: string, phrases: readonly string[]]> = [
      ['§6.2 ', 'Tasks 4, 61, 8', ['0.363', '0.340', '0.14']],
      ['§14, a dry paste', 'Task 12', ['0 ticks']],
      ['§14, the sealed paste', 'Task 12', ['176 ticks']],
      ['§6.4, the sea', 'Task 14', ['219 ticks']],
      ['§6.4, lava', 'Task 38', ['101.1 ms']],
      ['§7.2 ', 'Tasks 20, 71', ['93,130']],
      ['§7.5 ', 'Task 21', [`\`GATHER_RADIUS\` ${GATHER_RADIUS}`]],
      ['§9.4 ', 'Tasks 7, 37', ['95.0', '68.3', `\`LAVA_SHARE_EIGHTHS\` ${LAVA_SHARE_EIGHTHS}`]],
      ['§9.6 ', 'Task 46', ['4.41', `\`LAVA_TICK_MIN\` ${LAVA_TICK_MIN}`]],
      ['§9.7, lava', 'Task 47', ['150', '89', `\`LAVA_STEP_PLACES\` ${LAVA_STEP_PLACES}`]],
      ['§9.7, the cut', 'Task 25', ['14,739', '27,601']],
      ['§12.1 ', 'Tasks 27, 28, 54', ['no golden']],
      ['§16.1 ', 'Tasks 44, 45', ['309', '`caves-presets-params`']],
    ];
    for (const [rule, task, phrases] of rules) {
      const mine = rows.filter((l) => l.startsWith(`| ${rule}`));
      expect(mine, `one row "${rule}"`).toHaveLength(1);
      for (const p of [task, ...phrases]) expect(mine[0], `${rule}: ${p}`).toContain(p);
    }
    // Task 21's films, still wet 1,200 ticks after the first rest: reach 2 and reach 4, without drying and with it.
    for (const row of [
      '| no take | 75 of 75 | 38 of 75 | 75 of 75 | 38 of 75 | 1,835 | 1,835 |',
      '| a take on the poured voxel | 5 of 63 | 1 of 63 | 2 of 63 | 1 of 63 | 1,205 | 1,205 |',
      '| a take on another wet voxel | 42 of 122 | 2 of 122 | 12 of 122 | 1 of 122 | 1,235 | 1,205 |',
    ]) expect(built).toContain(row);
    // Every point of §23 has its answer, in §23's order.
    const points = own('## 23. ', '## 24. ').split('\n').filter((l) => l.startsWith('- '));
    const answers = built.slice(built.indexOf('### 24.5 '), built.indexOf('### 24.6 ')).split('\n').filter((l) => /^\d+\. /.test(l));
    expect(points).toHaveLength(10);
    expect(answers).toHaveLength(points.length);
    // Tasks 55 and 58: the gated cell's three runs, the undo, the links and CI's cold pair.
    const measured = built.slice(built.indexOf('### 24.6 '), built.indexOf('### 24.7 '));
    for (const p of [
      '18:21', '19:17', '21:49', '"Sí, repite la medida de rendimiento"', 'every 0.5 s', '8.8 ms', // L3 (R65)
      '105.3-109.3', '180.0-184.8', '101.6-104.6', '177.3-181.1', // the undo, by both measures
      '5.28', 'software', // L7
      '| 52008953758 | 5:20 |', '| 52009622984 | 5:19 |', '| 51971196990 | 6:04 |', // CI
      '"Sí, apruebo los 20.000 pasos para la lava"', '8,704', '3,435', // the full pass's red (R66)
    ]) expect(measured, p).toContain(p);
    // Task 58: each test job of the cold pair, its seconds and its CPU.
    const jobs = measured.split('\n').filter((l) => /^\| `(check|unit|metrics-)/.test(l)).map((l) => l.split('|').map((c) => c.trim()));
    expect(new Set(jobs.map((c) => c[1])).size, 'the 20 test jobs').toBe(20);
    expect(jobs).toHaveLength(20);
    for (const [run, seconds, cpu, longest, slow] of [['52008953758', 2, 3, 268, 4], ['52009622984', 4, 5, 280, 2]] as const) {
      expect(Math.max(...jobs.map((c) => Number(c[seconds]))), `${run}, the longest`).toBe(longest);
      for (const c of jobs) expect(c[cpu], `${run}, ${c[1]}`).toMatch(/^(EPYC|Xeon) /);
      expect(jobs.filter((c) => c[cpu] === 'EPYC 7763'), `${run}, the slow machine`).toHaveLength(slow);
    }
    // What was open stands in one list, each line closed with its answer; no gap is left anywhere in §24.
    const gaps = built.slice(built.indexOf('### 24.7 '), built.indexOf('### 24.8 '));
    expect(built.toLowerCase(), 'a gap').not.toContain('to be read');
    const closed = gaps.split('\n').filter((l) => l.startsWith('- '));
    expect(closed, 'the lava on a real GPU, the push and the film').toHaveLength(3);
    for (const l of closed) expect(l).toMatch(/^- \*\*[^*]+: closed\.\*\* /);
    for (const t of ['Task 59', '`lavaSmall`', String(CURRENT_PUSH), 'film', '`docs/backlog.md`']) expect(gaps, t).toContain(t);
    for (const t of ['Task 55', 'Task 57', 'Task 58']) expect(gaps, `${t} is read`).not.toContain(t);
    const { draining } = productionCheck().chrome.lavaSmallFrames;
    expect(draining.over33).toBe(0);
    expect(closed[0]).toContain(`longest ${draining.longest.toFixed(1)} ms, none over 33 ms`);
    expect(draining.text).toContain('p95 4.3 ms');
    expect(closed[0]).toContain('p95 4.3 ms');
  });

  /** SP7e's production check, the parts read here. */
  const productionCheck = () => JSON.parse(other('assets/sp7e/production-check.json')) as {
    chrome: { lavaSmallFrames: { draining: { text: string; over33: number; longest: number } } };
    firefox: { status: string; userWords: string[]; selftest: { goldensEqual: number; goldensTotal: number; indexedDb: string }; notSeen: string[] };
  };

  test('SP7e\'s spec §24.8: the user\'s check, the words verbatim as production-check.json holds them, and what the user did not see (Task 59)', () => {
    const user = own('### 24.8 ', '## Threshold log');
    const { firefox } = productionCheck();
    expect(firefox.status, 'the Firefox part is complete').not.toMatch(/pending/);
    expect(firefox.userWords).toHaveLength(1);
    for (const w of firefox.userWords) expect(user).toContain(`\n> ${w}\n`);
    expect(firefox.selftest).toMatchObject({ goldensEqual: 69, goldensTotal: 69, indexedDb: '10/10 passed' });
    expect(user).toContain('69 of 69 results equal and IndexedDB 10/10');
    expect(firefox.notSeen).toEqual(['link 11, lavaFall', 'link 7\'s cut in the endless pool']);
    expect(user).toContain('**Not seen by the user:** link 11, the lava fall with water, and link 7\'s cut in the endless pool.');
    // The two remarks are in the backlog's Water section, with what the code says of each.
    const backlog = root('docs/backlog.md');
    const water = backlog.slice(backlog.indexOf('\n## Water\n'), backlog.indexOf('\n## Documents\n')).split('\n');
    const film = water.find((l) => l.startsWith('- **A bucket\'s film stays about 30 s'));
    expect(film).toContain(`\`EVAPORATE_REST_TICKS\`, ${EVAPORATE_REST_TICKS} ticks at rest; a second eighth takes ${EVAPORATE_STEP_TICKS} more`);
    expect(film).toContain(`\`GATHER_RADIUS\` is ${GATHER_RADIUS} already`);
    const cut = water.find((l) => l.startsWith('- **A poured bucket cut apart by a block'));
    for (const t of ['Small lava has none', '`gatherPlan`', 'undecided']) expect(cut, t).toContain(t);
  });

  test('README.md, CLAUDE.md and the backlog say what SP7e built and measured, and that it is complete', () => {
    const readme = root('README.md');
    const claude = root('CLAUDE.md');
    for (const [file, s] of [['README.md', readme], ['CLAUDE.md', claude]] as const) {
      const at = s.indexOf('seen fine in Firefox by the user on 2026-12-28); SP7e (lava and the tools meet the water');
      expect(at, `${file}: SP7f's words stay, then SP7e`).toBeGreaterThan(-1);
      expect(s.slice(at, s.indexOf('\n', at)), file).toContain(' is complete (2026-12-28, ');
      expect(s, file).not.toMatch(/not yet seen in Firefox|look in Firefox remain|neither merged nor published/);
    }
    const para = readme.split('\n').find((l) => l.startsWith('SP7e '))!;
    expect(para, 'README\'s SP7e paragraph').toBeDefined();
    for (const t of ['slow and thick', 'obsidian', 'dries', 'undo', 'stays dry', 'the empty bucket fills', 'an older version', 'cannot open']) expect(para, t).toContain(t);
    expect(claude).toContain('`node test/tools/laptopParts.ts <id> | --list | --check <id>`');
    expect(claude).toContain('--links sp7e');
    const backlog = root('docs/backlog.md');
    const relight = backlog.split('\n').find((l) => l.startsWith('- **A lava step\'s light costs'))!;
    expect(relight, 'the relight entry').toBeDefined();
    for (const t of ['Task 46', 'one relight for neighbouring sections', '17.5', '6.7', '5.28', '"Me parece bien 1a y 2a"', '83-85 %']) expect(relight, t).toContain(t);
    expect(backlog, 'back to SP7d\'s time (its spec §24.6)').not.toContain('An undo is slower since SP7f');
    expect(backlog, 'the drive').toContain('- **Frames of about 150 ms in the bench: probably the laptop\'s drive waking');
    expect(readme, 'the cause since found').not.toContain('whose cause is not known');
  });
});

describe('master spec amendments (SP8a §13)', () => {
  const line = (head: string): string => {
    const found = text.split('\n').filter((l) => l.startsWith(head));
    expect(found, `one line "${head}"`).toHaveLength(1);
    return found[0]!;
  };

  test('the split: SP8a keeps the textures, and SP8d has the shapes\' lines, none dropped', () => {
    expect(text).toContain('SP8a was split on 2026-12-28 into SP8a (textures) and SP8d (block shapes): textures first, at the user\'s word.');
    const sp8a = spEntry('SP8a', 'SP8b1');
    const sp8d = spEntry('SP8d', 'SP9');
    expect(sp8a.split('\n')[0]).toBe('**SP8a — Textures and cutout content** (L; SP4a; the texture parts can run in parallel with SP5a-SP7f). Spec: `2026-12-28-sp8a-textures-design.md`.');
    expect(sp8d.split('\n')[0]).toBe('**SP8d — Block shapes** (L; SP8a, SP5a for collision/raycast/orientation against boxes)');
    for (const phrase of [
      '`SHAPE_BOXES` for the 11 models on the 1/8 grid', 'the shape mesher with neighbour-derived connections', '`FULL_FACES` culling and light blocking',
      '`COLLIDE` boxes, raycast against boxes', 'the variant picker', 'the replacement of SP5a\'s provisional boxes, glass frame and log-end layer',
      'ice\'s translucent look', '`rotateState`', 'SP8d decides whether a copy, cut or move extends the box to the whole door or refuses it',
      'SP8d\'s support rules decide whether a paste or move keeps such blocks',
      'stairs, slabs, doors, fences, panes, torches, lanterns and ladders render, collide and orient correctly',
      'M1 (shape parts); block-state unit tests; R1 with shapes (same-model culling rule)', 'fence gates and trapdoors (→ SP12)',
    ]) {
      expect(sp8d, `SP8d: ${phrase}`).toContain(phrase);
      expect(sp8a, `SP8a: ${phrase}`).not.toContain(phrase);
    }
    for (const phrase of [
      'Procedural painters v1', 'colormaps and the tint texture', 'cutout content for leaves, glass and plants', 'texture array ≤ 2 MB',
      'glass meshed in the cutout pass', 'animation frames (→ SP11)',
    ]) expect(sp8a, `SP8a: ${phrase}`).toContain(phrase);
  });

  test('SP8d names each of the 11 shape models of §2.2', () => {
    const models = /The 11 models: ([^;]*);/.exec(line('- `SHAPE`: '))?.[1] ?? '';
    expect(models.split(', '), 'the models of §2.2').toHaveLength(11);
    const shapes = spEntry('SP8d', 'SP9').split('\n').find((l) => l.startsWith('- **Block shapes (D12):**'));
    expect(shapes, 'SP8d\'s "Block shapes" line').toContain(`\`SHAPE_BOXES\` for the 11 models on the 1/8 grid (${models}), `);
  });

  test('SP9 waits for SP8d; the parts table and the order name it', () => {
    expect(spEntry('SP9', 'SP10').split('\n')[0]).toBe('**SP9 — Structures** (L; SP8b3, SP8a, SP8d)');
    expect(line('| SP8a |')).toBe('| SP8a | 1. textures: painters, tint, cutout leaves, glass and plants (complete, 2026-12-30) |');
    expect(line('| SP8d |')).toBe('| SP8d | 1. block shapes: stairs, slabs, doors, fences and the like; 2. their collision and turning |');
    expect(line('- **Order:** ')).toContain('SP8a (textures) is complete (2026-12-30). SP8d (block shapes) needs it and comes before SP9; it can go before or after SP8b3.');
  });

  /** The master's text from one heading to the next. */
  const section = (from: string, to: string): string => {
    const at = text.indexOf(from);
    const end = text.indexOf(to, at);
    expect(at, from).toBeGreaterThan(-1);
    expect(end, to).toBeGreaterThan(at);
    return text.slice(at, end);
  };

  test('§1: `core/tiles.ts` beside the painters, the `?textures` page, and `textures/` under the determinism rules', () => {
    const painters = layoutEntry(/^\s+textures\/painters\//);
    expect(painters).toContain('core/tiles.ts (SP8a)');
    expect(painters).toContain('layers.ts (SP8a), the layer table');
    expect(line('    ui/textures/*')).toContain('(SP8a) the `?textures` page');
    const banned = section('### Banned APIs', '### Deliberate ports from 09');
    expect(banned).toContain('`textures/**` (SP8a: the tiles of `textures/painters/` are the same bytes in every engine), `audio/**` (SP8c1: ');
    expect(banned).toContain('`gen/**`, `world/blocks/**`, `textures/**` (SP8a) and `audio/synth/**` (SP8c1): imported value bindings');
    expect(banned).not.toContain('`gen/**` and `world/blocks/**`: imported value bindings');
  });

  test('"SP8a" became "SP8d" where it meant the shapes', () => {
    expect(layoutEntry(/^\s+blocks\/kinds\.ts /)).toContain('until SP8d\'s SHAPE_BOXES');
    expect(layoutEntry(/^\s+mesh\/greedy\.ts /)).toContain('boxes until SP8d\'s SHAPE_BOXES;');
    const s22 = section('### 2.2 ', '### 2.3 ');
    expect(s22).toContain('- **Until SP8d** box-model states use SHAPE cube and FULL_FACES 63');
    expect(s22).toContain('`SHAPE_BOXES` in SP8d)');
    expect(line('**Shape grid.** ')).toContain('The SP8d spec lists every box, and M1 enforces the grid.');
    const s412 = section('### 4.12 ', '### 4.13 ');
    for (const t of [
      'recorded as two diff entries (SP8d)', 'stairs, doors, trapdoors (SP8d), wall torches and ladders', 'stairs and trapdoors take `half` (SP8d)',
      'slabs take `slabType` (SP8d)', 'turns it into `slabType=double` (SP8d)', 'place both halves (SP8d)',
    ]) expect(s412, t).toContain(t);
    for (const [name, s] of [['kinds.ts', layoutEntry(/^\s+blocks\/kinds\.ts /)], ['greedy.ts', layoutEntry(/^\s+mesh\/greedy\.ts /)], ['§4.12', s412]] as const) {
      expect(s, name).not.toContain('SP8a');
    }
    for (const old of ['**Until SP8a**', '`SHAPE_BOXES` in SP8a', 'SP8a\'s SHAPE_BOXES', 'The SP8a spec lists every box']) expect(text, old).not.toContain(old);
  });

  test('§2.2: `FACE_TEX` holds tile ids, and the layer table is `textures/layers.ts`', () => {
    expect(line('`FACE_TEX` is ')).toContain('`FACE_TEX` is a `Uint16Array(MAX_STATES*6)` of tile ids (`core/tiles.ts`; 0 is "missing"); the layer table, `textures/layers.ts`, gives each tile its first texture-array layer and its variants (amended by SP8a).');
    expect(text).not.toContain('of base texture-array layers');
    expect(line('**Box-model shapes** ')).toContain('from the layers of tile `FACE_TEX[state*6+face]`');
    expect(text).not.toContain('from layer `FACE_TEX[');
  });

  test('§2.6 and §7: the array at 32 px, and Medium\'s textures and tint', () => {
    expect(line('| texture array (')).toBe('| texture array (32 px, 258 layers incl. variants, mips; amended by SP8a and SP8b1) | ≈ 1.4 MB |');
    expect(line('| textures + tint + masks |')).toBe('| textures + tint + masks | ≈ 5.9 MB (SP8b1: array 1.4; SP8a: tint texture 4, two colour maps 0.5) | ≈ 10 MB | ≈ 40 MB |');
  });

  test('D writes `tintTH` with its own sampler, and the override byte stays 0', () => {
    expect(line('- `tintTH` Uint8[3·256]')).toBe('- `tintTH` Uint8[3·256]: T and H per block column, written by D; the third byte, meant for an override, stays 0 (amended by SP8a).');
    const written = '`tintTH` is written by D since SP8a, with its own sampler';
    expect(line('| D (decorate) |')).toContain(written);
    expect(line('**Pull model.** ')).toContain(written);
    expect(line('**Tint.** ')).toBe('**Tint.** Stage D writes T and H per block column (quart-bilinear) into `tintTH` in aux, which feeds the tint texture. It has its own sampler, which reads only the noises of T and H. The override byte stays 0: no biome has a colour of its own (amended by SP8a, its spec §4.5).');
    for (const old of ['`tintTH` waits for SP8a', 'T, H and an override per block', 'plus the override go into']) expect(text, old).not.toContain(old);
  });

  test('§4.4\'s face visibility: one face between two leaves, whole faces towards water, none of glass or ice towards a leaf', () => {
    expect(line('- cutout faces against ')).toBe('- cutout faces against a neighbour that does not occlude them and is a different block; between two leaf blocks one face is drawn, the one that looks to +x, +y or +z (opaque leaves at Low draw none); a leaf block keeps its whole faces towards water, at any level; glass and ice drop theirs towards a leaf (amended by SP8a, its spec §4.6);');
    expect(text).not.toContain('cutout leaves also render faces against leaves');
  });

  test('§4.6\'s terrain.frag: no layer-info texture, the trial\'s turning, the slow variation and the origin uniform', () => {
    const frag = section('**terrain.frag:**', '**No Lambert and no sun term on terrain.**');
    expect(frag).toContain('- `layer = base + hash(cell) % variants`: the vertex gives the tile\'s first layer and its variants, so there is no layer-info texture;');
    expect(frag).toContain('a uniform with the floating origin modulo 1,024 enters the hash and the tint look-up, so no variant and no tint jumps when the origin moves');
    expect(frag).toContain('- a quarter turn from the same hash on every tile that may turn (`randomRotate`), by `textureGrad` (set 1 of the SP8a spec §6\'s trial);');
    expect(frag).toContain('- a slow variation of ±5 % over 64 blocks, from the tint texture\'s fourth byte (amended by SP8a);');
    for (const old of ['usampler2D', 'hash(floor(worldPos))', 'rotation or mirror', 'macro variation from λ 64 world noise']) expect(frag, old).not.toContain(old);
  });

  test('§4.7: 32 × 32 tiles painted in about half a second, 1 to 4 variants, and the originality rule', () => {
    const s47 = section('### 4.7 ', '### 4.8 ');
    expect(s47).toContain('32 × 32 RGBA');
    expect(s47).toContain('about half a second for all the tiles');
    expect(s47).toContain('at most 12 colours a tile, 16 where two materials meet');
    expect(s47).toContain('- 1 to 4 variants per tile');
    for (const old of ['16×16', 'about 15 ms', '4-6 colour', '2-4 variants']) expect(s47, old).not.toContain(old);
    const rule = 'Tiles are painted by our own code. Never open, copy, trace, measure or imitate a texture of Minecraft or of a texture pack.';
    expect(line('- **Originality** ')).toContain(rule);
    expect(s47).toContain(rule);
    const claude = readFileSync(`${ROOT_DIR}CLAUDE.md`, 'utf8').split('\n').filter((l) => l.includes(rule));
    expect(claude, 'the rule is one line of CLAUDE.md').toHaveLength(1);
  });

  test('§6.3\'s painter tests follow the SP8a spec §2.4', () => {
    expect(line('- **Painters** ')).toBe('- **Painters** (the SP8a spec §2.4, for every tile and variant but for the exceptions named there; amended by SP8a): a fingerprint of the bytes; mean within 10/255 per channel of the tile\'s target, and within 12/255 in linear light; the variants\' means ≤ 2/255 apart and their pixels ≥ 1/255 apart on average; the step across any edge ≤ 1.2 × the mean step inside plus half a level, for turned tiles after each quarter turn too; ≤ 12 colours a tile, 16 where two materials meet; one variant is enough for torch and ladder.');
    for (const old of ['≤ 6 palette colours', 'mean |Δ| ≥ 4/255']) expect(text, old).not.toContain(old);
  });

  test('the frames of water and lava and the water tint go to SP11', () => {
    const to = '→ SP11 (amended by SP8a)';
    expect(section('### 4.7 ', '### 4.8 ')).toContain(`- 16-frame water and lava animation ${to};`);
    const fancy = line('| Fancy |');
    expect(fancy).toContain(`animated texture (SP8a's animation frames) ${to};`);
    expect(fancy).not.toContain('cut to SP11');
    const sp8a = spEntry('SP8a', 'SP8b1').split('\n').find((l) => l.startsWith('- Received from SP7a '));
    expect(sp8a).toContain(`water and lava animation frames (Fancy's animated texture) ${to};`);
    expect(sp8a).toContain(`the water tint per biome (\`tint\` bits, §4.6) ${to}.`);
    const sp11 = spEntry('SP11', 'SP12').split('\n');
    const at = sp11.findIndex((l) => l.startsWith('- Received from SP7e '));
    expect(at, 'SP11\'s "Received from SP7e" line').toBeGreaterThan(-1);
    expect(sp11[at + 1]).toBe('- Received from SP8a (its spec §12, §13; amended by SP8a): the animation frames of water and lava (Fancy\'s animated texture), and the water tint per biome (`tint` bits, §4.6).');
  });
});

describe('SP8a: complete and published (its spec §15)', () => {
  const read = (file: string): string => readFileSync(`${ROOT_DIR}${file}`, 'utf8');
  const spec = read('docs/superpowers/specs/2026-12-28-sp8a-textures-design.md');

  test('no document says that it is unmerged, and the user\'s answer on the light floor and the abyss is in the master', () => {
    expect(spec.split('\n').find((l) => l.startsWith('Status: '))).toMatch(/^Status: \*\*Complete \(2026-12-30\)\*\*/);
    const master = spEntry('SP8a', 'SP8b1');
    expect(master).toContain('- **Complete (2026-12-30), merged and published:** ');
    expect(master).toContain('they stay as they are (the user, "2a", 2026-12-30)');
    const claude = read('CLAUDE.md');
    const readme = read('README.md');
    expect(claude).toContain('the gallery `?textures`, save schema 8) is complete (2026-12-30, ');
    expect(readme).toContain('SP8a (textures; below) is complete (2026-12-30, ');
    for (const [name, s] of [['the spec', spec], ['the master', master], ['CLAUDE.md', claude], ['README.md', readme]] as const) {
      expect(s, name).not.toMatch(/not merged yet|\*\*not merged\*\*|before the merge, are|has not answered/);
    }
  });

  test('§15.5 and §15.7 say what production-check.json holds, and the line left to the user stays open', () => {
    const check = JSON.parse(read('docs/superpowers/specs/assets/sp8a/production-check.json')) as {
      result: { stepsFailed: string[]; stepsNotRun: string[] };
      merge: { approval: { words: string } };
      bundleCompare: { assetsCompared: number; assetsEqual: number };
      ci: { mainRun: number; mainConclusion: string; jobs: number; testJobs: number };
      links: Record<string, string>;
    };
    expect([check.result.stepsFailed, check.result.stepsNotRun]).toEqual([[], []]);
    const exit = spec.slice(spec.indexOf('### 15.5 '), spec.indexOf('### 15.6 ')).split('\n');
    expect(exit.find((l) => l.startsWith('- [x] **The user\'s word for the merge'))).toContain(`"${check.merge.approval.words}"`);
    const open = exit.filter((l) => l.startsWith('- [ ] '));
    expect(open).toHaveLength(1);
    for (const l of open) expect(l).toContain('not done yet, not blocking');
    const published = spec.slice(spec.indexOf('### 15.7 '));
    expect(check.bundleCompare.assetsEqual).toBe(check.bundleCompare.assetsCompared);
    expect(published).toContain(`the ${check.bundleCompare.assetsCompared} files beside it`);
    expect(check.ci.mainConclusion).toBe('success');
    expect(published).toContain(`run ${check.ci.mainRun} on \`main\`, green in 325 s (limit 360), ${check.ci.jobs} jobs, ${check.ci.testJobs} of them test jobs`);
    expect(published).toContain(`the ${Object.keys(check.links).length} review links`);
  });
});

describe('master spec amendments (SP8b1 §11)', () => {
  const line = (head: string): string => {
    const found = text.split('\n').filter((l) => l.startsWith(head));
    expect(found, `one line "${head}"`).toHaveLength(1);
    return found[0]!;
  };

  test('the split: three headers in place of SP8b\'s, in the union, the critical path, the parts table and the order', () => {
    const at10 = text.slice(text.indexOf('\n## 10. '), text.indexOf('\n## 11. ')).split('\n');
    for (const header of [
      '**SP8b1 — Ores, ice and surface lava lakes** (L; SP7a, SP8a)',
      '**SP8b2 — Trees and plants** (L; SP8b1)',
      '**SP8b3 — Decorated caves** (M; SP8b2)',
    ]) expect(at10, header).toContain(header);
    expect(text).not.toContain('**SP8b — ');
    expect(line('type SubProjectId =')).toContain("|'SP8a'|'SP8b1'|'SP8b2'|'SP8b3'|'SP8c1'|");
    expect(line('type SubProjectId =')).not.toContain("'SP8b'|");
    expect(line('SP8b was split on ')).toContain('SP8b1 (ores, ice and surface lava lakes), SP8b2 (trees and plants) and SP8b3 (decorated caves)');
    expect(line('Critical path: ')).toContain('SP7a → SP8b1 → SP8b2 → SP8b3 → SP9');
    expect(line('| SP8b1 |')).toBe('| SP8b1 | 1. the decoration stage with ores, ice and lava lakes (complete, 2027-01-02) |');
    expect(line('| SP8b2 |')).toBe('| SP8b2 | 1. trees and plants |');
    expect(line('| SP8b3 |')).toBe('| SP8b3 | 1. decorated caves |');
    expect(line('- **Order:** ')).toContain('SP8b1 needs SP8a, SP8b2 needs SP8b1 and SP8b3 needs SP8b2, and from SP9 on each follows the one before.');
    expect(line('Visible value in every SP: ')).toMatch(/Next come the ores, the ice and the lava lakes in SP8b1; by SP8b3 .*\.$/);
  });

  test('SP8b\'s contents, exit and cut line are shared out, each in one part', () => {
    const parts = [
      ['SP8b1', spEntry('SP8b1', 'SP8b2')], ['SP8b2', spEntry('SP8b2', 'SP8b3')], ['SP8b3', spEntry('SP8b3', 'SP8c1')],
    ] as const;
    const share: ReadonlyArray<readonly [owner: string, phrases: readonly string[]]> = [
      ['SP8b1', [
        'freeze_top_layer; lava lakes feeding settle', 'ores everywhere', 'the generated-value layer extended from fluid to blocks', 'the bound of `A2.contacts`',
        'O1, S3 (all parts)', '`A6`', '`DT1.blocks`', 'R4 asserted with caves and water',
      ]],
      ['SP8b2', [
        'Placed-feature data, modifiers and pull-model priority writes', 'trees (9 species families) and plant patches', 'tuning mode (keep every proto)',
        'forests with groves and clearings', 'V1-V6', 'R4 read again and asserted with caves, water and leaves', 'U1 (a decorate edit re-runs only D, L and mesh in tuning mode)',
        'AU4 re-run', 'the X-ray hole under plants', 'jungle and dark-oak giant trees, boulders (→ SP12)',
      ]],
      ['SP8b3', [
        'Cave decoration (glow lichen, cave vines with berries, moss, dripstone, and the **abyss** decoration set', 'decorated lush, dripstone and abyss caves',
        '`secondaryDepthRange` if its rules need a noisy depth', 'O2', 'fossils (→ SP12)', 'AU4 over this SP\'s own block states',
      ]],
    ];
    for (const [owner, phrases] of share) {
      for (const phrase of phrases) for (const [id, entry] of parts) {
        if (id === owner) expect(entry, `${id}: ${phrase}`).toContain(phrase);
        else expect(entry, `${id}: ${phrase}`).not.toContain(phrase);
      }
    }
  });

  /** Each amended line: its head (unique), phrases it now holds, phrases that left the whole master. */
  const AMENDED: ReadonlyArray<readonly [what: string, head: string, now: readonly string[], gone: readonly string[]]> = [
    ['§2.3: the tuning pin is SP8b2\'s', '| 6 | protoFlags: ', ['bit 1 pinnedByTuning (SP8b2) '], ['pinnedByTuning (SP8b)']],
    ['§2.3: the decorate-scope Apply is SP8b2\'s', '**Epoch cell.** ', ['waits for SP8b2\'s decorate-scope Apply'], ['waits for SP8b\'s decorate-scope Apply']],
    ['§2.6: the ores live in T\'s slots', '| extra proto slots ', [
      'the ores are T\'s, in slots that the proto and the final set share', '≈ 12 KiB a frozen column', '8.3 / 13.4 MiB at RD12 / RD16 if every column froze',
    ], ['mostly ore-bearing', '≈ 62 KiB']],
    ['§2.6: the store with ores', '| SAB store at RD12 / RD16 / RD24 ', ['114.5 / 176.3 MiB without ores and 131.2 / 202.3 with them', 'bounds 135 / 208 MiB'], []],
    ['§2.6: the store at its worst', '| SAB store worst case ', ['the ores add ≈ 18 KiB a column'], []],
    ['§3.11: `secondaryDepthRange` waits for the caves', '**Conditions:** ', ['`secondaryDepthRange` is deferred to SP8b3 (amended by SP6b)'], ['deferred to SP8b (amended by SP6b)']],
    ['§3.11: the ice\'s rule', '5. Ice ', [
      'after the settle with its contacts', '`T_eff < surface.snowline` (−0.6)', 'the edge wobbles', 'a source stays open where a dry voxel that fluid can enter lies below or beside it',
      'Snow layers go to SP8d',
    ], ['T_eff < −0.45', 'Ice forms only on sky-exposed water', 'using a MOTION_BLOCKING computed from']],
    ['§3.12: the steps T took', '**Steps:** ', ['T places the rest after its surface pass, in this order: fluid_springs (SP7a), underground_ores, lakes (lava lakes, on the surface only)'], [
      'lakes (lava lakes underground)', 'fluid_springs (lava lakes only since SP7a',
    ]],
    ['§3.12: the abyss\'s decoration', '- abyss: ', ['(crystals, dead roots, fossils, the exclusive mineral) in the SP8b3 spec'], ['in the SP8b spec']],
    ['§3.12: springs and lava lakes', '- springs (water in mountain faces', ['the lava lakes too are placed by T', 'each wholly inside its chunk'], ['lava lakes stay a D step-1 feature']],
    ['§3.12: the ores\' rules', '**Ores** ', ['placed by T, after the springs and before the lava lakes', 'the rock replaced picks the variant, not y', 'no vein is cut where it meets air'], [
      'or deepslate below y 0 with the deepslate variant', 'redstone', '| discard on air |',
    ]],
    ['§3.12: D\'s step 1', '1. Nothing in D produces fluid', ['T places the springs (SP7a) and the lava lakes'], ['1. Compute placements for the fluid-producing features']],
    ['§3.12: D\'s step 2', '2. Settle (3.14) in rounds with the contacts', [
      'a lava source with water beside or above it becomes obsidian, other such lava cobblestone, and water right below lava that did not turn stone',
    ], ['2. Settle (3.14).']],
    ['§3.12: D\'s step 3', '3. Run all other steps, ', ['the tint first'], ['3. Run all other steps.']],
    ['§3.12: D\'s step 4', '4. top_layer_modification: ', ['freeze_top_layer (§3.11, rule 5) over the settled output', 'the generated-fluid and generated-block layers'], ['on K\'s own scratch using']],
    ['§3.14: the input', '**Input:** the 5 × 5 proto fluid ', ['T places the springs and the lava lakes', 'the window settles in rounds with the contacts'], ['the lava-lake sources from step 1 of D']],
    ['§4.2: the page keeps every proto', '**Proto retention.** ', ['the page keeps every proto for good', 'the decorate-scope Apply, which runs D again over them, is SP8b2\'s'], ['until D places features']],
    ['§4.4: R2 read again', '**Greedy meshing.** ', ['R2 is re-baselined at SP6a (caves) and SP8b1 (content; the leaves come with SP8b2)'], ['and SP8b (leaves and content)']],
    ['§6.4: F4 after the contacts', '| F4 |', [
      '`finalBytes` compares with `referenceDecorate` over that window', 'read again with the whole region\'s contact rock laid, the springs that turned to rock left out (amended by SP8b1) | 0 each; ',
    ], []],
    ['§6.4: R2', '| R2 |', ['re-baselined at SP6a and SP8b1'], ['re-baselined at SP6a and SP8b;']],
    ['§6.5: the lava\'s sources', '- Unreachable or 2D lava → ', ['surface lava lakes (SP8b1) → A3, A6'], ['(lava lakes SP8b)']],
    ['§8: R4 gated and read again', '- R4 measures the quad assumption in SP4a', ['gates it from SP8b1 with caves, water and ores', 'reads it again with leaves in SP8b2'], ['with full content in SP8b']],
    ['§10: the cut lines\' receivers', '**Cut lines.** ', [
      'SP8b1 the fourth deepslate variant, the hover names and the X-ray\'s film over ice → SP8b2', 'SP8b2 giant trees and boulders → SP12', 'SP8b3 fossils → SP12',
    ], ['SP8b giant trees']],
  ];

  test.each(AMENDED)('%s', (_what, head, now, gone) => {
    const l = line(head);
    for (const phrase of now) expect(l).toContain(phrase);
    expect(l).toContain('(amended by SP8b1)');
    for (const phrase of gone) expect(text, `"${phrase}" is gone`).not.toContain(phrase);
  });

  test('§3.12\'s ore table is the design\'s (its §4.1)', () => {
    const lines = text.split('\n');
    const from = lines.findIndex((l) => l.startsWith('**Ores** '));
    expect(lines.slice(from + 1, from + 13)).toEqual([
      '',
      '| ore | veins tried a chunk | mean blocks a vein | height (triangle) |',
      '|---|---|---|---|',
      '| coal | 14 | 14 | 0..160 |',
      '| iron | 10 | 8 | −40..56 |',
      '| iron (upper) | 34 | 8 | 64..288 |',
      '| copper | 9 | 10 | −8..88 |',
      '| gold | 7 | 7 | −64..0 |',
      '| lapis | 5 | 6 | −32..0 |',
      '| diamond | 12 | 5 | −112..0, cut by the bedrock |',
      '| ruby | 2, and 6 more under desert, savanna, badlands and volcano | 4 | 4..36 |',
      '',
    ]);
  });

  test('§6.4\'s rows say the parts and bounds that THRESHOLDS gates from SP8b1 (its spec §6)', () => {
    const cells = (id: string): readonly [def: string, bound: string] => {
      const l = line(`| ${id} |`);
      expect(l, id).toContain('(amended by SP8b1) | ');
      const at = l.lastIndexOf(' | ', l.length - 3);
      return [l.slice(0, at), l.slice(at + 3, -2)];
    };
    const T = THRESHOLDS;
    const pct = (n: number | undefined): string => `${Math.round(n! * 100)}%`;
    const named = (id: 'A2' | 'A6' | 'DT1' | 'O1' | 'S3'): void => {
      const parts = Object.entries(T[id]!).filter(([, t]) => t.activeFrom === 'SP8b1').map(([k]) => k);
      expect(parts.length, id).toBeGreaterThan(0);
      for (const part of parts) expect(cells(id)[0], id).toContain(`\`${part}\``);
    };
    for (const id of ['A2', 'A6', 'DT1', 'O1', 'S3'] as const) named(id);

    const o1 = T.O1!;
    expect(cells('O1')[1]).toBe(`≥ ${pct(o1.present!.min)} / ≥ ${o1.iron!.min} / ${o1.outOfBand!.max} / ${pct(o1.diamondBelow16!.min)} / p ≥ ${o1.pattern!.min} / ${o1.visible!.min} to ${o1.visible!.max}`);
    expect(cells('A6')[1]).toBe(`${T.A6!.misplaced!.max} / ${T.A6!.perKm2!.min} to ${T.A6!.perKm2!.max}`);
    const s3 = T.S3!;
    expect([s3.snowNoSky!.max, s3.iceNoSky!.max]).toEqual([0, 0]);
    expect(cells('S3')[1]).toBe(`0 / ≥ ${pct(s3.snowAboveLine!.min)} / ≥ ${pct(s3.iceShare!.min)} / ≥ ${pct(s3.iceBiomeWet!.min)}`);
    // The share over the frozen biomes whole is recorded, not gated (the user, 2026-12-31).
    expect(s3.iceBiome).toBeUndefined();
    expect(cells('S3')[0]).toContain('is recorded as `iceBiome`');
    expect(cells('A2')[1]).toMatch(new RegExp(`; \`contacts\` ${T.A2!.contacts!.max} \\(quick, full\\)$`));
    expect([T.DT1!.blocks!.max, cells('DT1')[1]]).toEqual([0, 'exact']);
    expect(cells('DT1')[0]).toContain('`referenceDecorate`');
    expect(cells('R4')).toEqual([
      '| R4 | quads per column, incl. cave walls, leaves, water; measured in SP4a, gated from SP8b1 with caves, water and ores, read again with leaves in SP8b2; sets the GPU budget (amended by SP8b1)',
      `median ≤ ${T.R4!.medianQuads!.max}, p95 ≤ ${T.R4!.p95Quads!.max} on fast and full and ≤ ${T.R4!.p95Quads!.maxOn!.quick} on quick, its reading, by the user's word of 2026-12-31: the amplified window is a quarter of quick's columns`,
    ]);
    // Only quick has a bound of its own, and only for the p95.
    expect([T.R4!.medianQuads!.maxOn, Object.keys(T.R4!.p95Quads!.maxOn!)]).toEqual([undefined, ['quick']]);
    expect(T.R4!.medianQuads!.activeFrom).toBe('SP8b1');
    // A6's row follows A5's.
    const lines = text.split('\n');
    expect(lines.indexOf(line('| A6 |'))).toBe(lines.indexOf(line('| A5 |')) + 1);
    for (const gone of ['its bound SP8b\'s', 'diamond below 16 / y mod 16', 'asserted with full content in SP8b', 'the ice and snow-layer parts come with D']) {
      expect(text, gone).not.toContain(gone);
    }
  });

  test('SP8d receives the snow layers and the see-through ice (its spec §11)', () => {
    expect(spEntry('SP8d', 'SP9')).toContain('- Received from SP8b1 (its spec §11; amended by SP8b1): snow layers on open-sky ground (§3.11, rule 5), and see-through ice');
    for (const rule of ['`iceCovers`', '`bruteFaces`']) expect(spEntry('SP8d', 'SP9'), rule).toContain(rule);
  });

  test('a bare SP8b is left only where the text tells of the past, in the master and in the backlog', () => {
    const bare = (s: string): string[] => s.split('\n').filter((l) => /SP8b(?!\d)/.test(l));
    // The split and its count of entries; the island-edge springs, which went to SP7a (SP3e's two lines and SP7a's).
    const past = ['- Draft `floating_islands`, `amplified` and `archipelago` presets ', '- Received from SP3d (its spec §13): presets as overlays ', 'SP8b was split on 2026-12-30 into ', '- Received from SP8b (moved by SP7a): ', 'The user expects SP8 and the later sub-projects to be split, '];
    const left = bare(text);
    expect(left).toHaveLength(past.length);
    for (const [i, head] of past.entries()) {
      expect(left[i]!.startsWith(head), head).toBe(true);
      expect(left[i]!.match(/SP8b(?!\d)/g), head).toHaveLength(1);
    }
    expect(bare(readFileSync(`${ROOT_DIR}docs/backlog.md`, 'utf8'))).toEqual([]);
  });
});

describe('master spec amendments (SP8c1 §12)', () => {
  const BY = '(amended by SP8c1)';
  const line = (head: string): string => {
    const found = text.split('\n').filter((l) => l.startsWith(head));
    expect(found, `one line "${head}"`).toHaveLength(1);
    return found[0]!;
  };
  const parts = (): ReadonlyArray<readonly [id: string, entry: string]> => [
    ['SP8c1', spEntry('SP8c1', 'SP8c2')], ['SP8c2', spEntry('SP8c2', 'SP8c3')], ['SP8c3', spEntry('SP8c3', 'SP8d')],
  ];

  test('the split: three headers in place of SP8c\'s, in the union, the parts table and the order', () => {
    const at10 = text.slice(text.indexOf('\n## 10. '), text.indexOf('\n## 11. ')).split('\n');
    for (const header of [
      '**SP8c1 — Effects and ambience** (L; SP7a, SP5a; can run in parallel with SP8a and SP8b1 to SP8b3; amended by SP8b1). Spec: `2027-01-01-sp8c1-effects-and-ambience-design.md` (amended by SP8c1).',
      '**SP8c2 — Placed sounds** (S; SP8c1) (amended by SP8c1)',
      '**SP8c3 — Music and sound packs** (M; SP8c1; after SP8c2) (amended by SP8c1)',
    ]) expect(at10, header).toContain(header);
    expect(text).not.toContain('**SP8c — ');
    expect(line('type SubProjectId =')).toContain("|'SP8b3'|'SP8c1'|'SP8c2'|'SP8c3'|'SP8d'|");
    expect(line('type SubProjectId =')).not.toContain("'SP8c'|");
    expect(line('SP8c was split on ')).toContain('SP8c1 (effects and ambience), SP8c2 (placed sounds: waterfalls, lava, currents) and SP8c3 (music and sound packs), made in that order: the two parts proposed on 2026-12-27, with the sounds that have a place in the world taken out of the first');
    expect(line('| SP8c1 |')).toBe('| SP8c1 | 1. effects and ambience (built on its branch, 2027-01-02; not merged) (amended by SP8c1) |');
    expect(line('| SP8c2 |')).toBe('| SP8c2 | 1. placed sounds: waterfalls, lava, currents (amended by SP8c1) |');
    expect(line('| SP8c3 |')).toBe('| SP8c3 | 1. music and sound packs (amended by SP8c1) |');
    expect(line('The user expects SP8 and the later sub-projects to be split, ')).toContain('SP8b in three and SP8c in three (amended by SP8c1)');
    expect(line('- **Order:** ')).toContain('SP8c1 (effects and ambience) is built on its branch (2027-01-02) and not merged.');
    expect(spEntry('SP8c1', 'SP8c2')).toContain('\n- **Built on its branch (2027-01-02), not merged:** the merge needs the user\'s word.');
    expect(line('- **Order:** ')).toContain('SP8c1 does not depend on the textures: it can go before or after them. SP8c2 and SP8c3 need SP8c1, and SP8c3 goes after SP8c2 (amended by SP8c1).');
  });

  test('SP8c\'s contents, exit and cut line are shared out, each phrase in one part', () => {
    const share: ReadonlyArray<readonly [owner: string, phrases: readonly string[]]> = [
      ['SP8c1', [
        '`audio/synth` DSP generators', '`audio/model` pure decision logic', '`sound/engine` with buses, gesture resume and persisted volumes',
        'block SFX by `SOUND` group and footsteps', 'splash/swim/lava', 'ambience estimator', 'beds (wind, surf, cave, abyss)', 'grains (drips, crickets;',
        'the three fixed reverbs', 'Adds the **Audio** tab to SP5b\'s `ui/settingsPanel.ts`', '`core/params/graphicsPresets.ts`',
        'the cap on the voices alone (`audioVoices`, 24 at Medium)', 'SP11 adds the rows of spatialisation and reverb', 'an immersive soundscape that follows biome, depth, time and water',
        'a cut, paste or move is one accepted batch and so one break-or-place event', 'the cave ambience may read the tag and the enclosure', 'AU3\'s cave labels',
        '"Oscuro y silencioso"', 'AU3\'s abyss label from the nibble at the eye', 'the `SOUND` group `abyss` now assigned to five blocks',
        'underwater muffling from `eyeFluid`', 'audio unit tests (including engine resume)', 'manual listening checklist (cave, surface, underwater, abyss, footsteps on every group)',
        'If SP8b3 finishes later, the abyss items of the checklist and the abyss footstep group are re-checked at SP8b3\'s exit',
        'AU1 and AU3 whole', 'AU2\'s cap', 'AU4\'s sound under the feet',
        // The cut line: D §10's drop order.
        'in this order, the slide of the mountain\'s horn, recipes of their own for the six relatives of the chosen blocks, and places made ahead of need',
      ]],
      ['SP8c2', [
        'ositional emitters', 'clustering and voice caps', 'waterfall and lava-fall emitters (the spring list per column, which T can expose in aux B)',
        'AU2\'s waterfall and lava scenes on SP7a\'s links', 'waterfall and lava-fall emitters can start their sound at the reveal',
        'the sounds of lava that moves, of lava hardening in water, and of a current', 'AU2\'s waterfalls, lava and clusters', 'the checklist\'s waterfall',
        'HRTF spatialisation (equal-power only; → SP11)',
        // What D §12 hands on.
        'found by reading the store round the listener and not by mesh jobs', 'waterfalls and lava falls, near lava, currents',
        'lava as it hardens, from a short capped list of the sim\'s', 'sounds muffled by rock', 'left and right for blocks',
      ]],
      ['SP8c3', [
        '`AUDIO_SYNTH` jobs', 'generative music with the frequency setting (Always / Frequent / Standard / Never)', 'sound packs (`wi10-sounds`) in IndexedDB',
        'the `packs` store, by a `wi10` version bump', 'music frequency, sound pack', 'spaced generative music', 'AU4\'s gaps',
        'Sound packs (D10) are **not** cuttable; if they overrun they move to SP11 next to resource packs (same directory loader, same IDB `packs` store), and SP11\'s exit adds the sound-pack manifest fallback tests',
        // What D §12 hands on.
        'on a bus of its own', 'music volume', 'whose files take the place of any sound by its key',
      ]],
    ];
    for (const [owner, phrases] of share) {
      for (const phrase of phrases) for (const [id, entry] of parts()) {
        if (id === owner) expect(entry, `${id}: ${phrase}`).toContain(phrase);
        else expect(entry, `${id}: ${phrase}`).not.toContain(phrase);
      }
    }
  });

  test('every "Received from" line of SP8c\'s is in the parts, and each line but SP7b\'s says who amended it', () => {
    const received = parts().flatMap(([id, entry]) => entry.split('\n').flatMap((l) => {
      const from = /^- Received from (SP\d+[a-z]?\d*) /.exec(l)?.[1];
      return from === undefined ? [] : [`${from} → ${id}`];
    }));
    expect(received).toEqual([
      'SP5c → SP8c1', 'SP6a → SP8c1', 'SP6b → SP8c1', 'SP7a → SP8c1', 'SP7a → SP8c2', 'SP7b → SP8c2', 'SP7e → SP8c2',
    ]);
    for (const [id, entry] of parts()) for (const l of entry.trim().split('\n')) {
      // The SP7b spec quotes its line whole, so it stays as it was.
      if (l.startsWith('- Received from SP7b ')) expect(l, id).not.toContain(BY);
      else expect(l.replace(/\.$/, '').endsWith(BY), `${id}: ${l.slice(0, 80)}`).toBe(true);
    }
  });

  test('the lines that waited for SP8c name the part that has the work', () => {
    for (const entry of [spEntry('SP8b2', 'SP8b3'), spEntry('SP8b3', 'SP8c1')]) {
      const exit = entry.split('\n').find((l) => l.startsWith('- **Exit:**'));
      expect(exit).toContain('if SP8c1 is already done (amended by SP8c1).');
      expect(exit).not.toMatch(/SP8c(?!\d)/);
    }
    expect(line('**Cut lines.** ')).toContain('SP8c2 HRTF → SP11 (amended by SP8c1);');
    for (const head of [
      '**Cut lines.** ', 'In parallel: ', '- **Order:** ', '`packs` (resource-pack and sound-pack blobs', '- Received from SP6a (its spec §14; amended by SP6a): the 3D quart ',
    ]) expect(line(head), head).not.toMatch(/SP8c(?!\d)/);
  });

  /** Each amended line: its head (unique), phrases it now holds, phrases that left the whole master. */
  const AMENDED: ReadonlyArray<readonly [what: string, head: string, now: readonly string[], gone: readonly string[]]> = [
    ['§1: of the audio rows SP8c1 adds the voices\'', '                                created by SP4a with the Medium fields it uses; ', ['SP8c1 adds `audioVoices`, SP11 the other rows, spatialisation and reverb among them'], ['SP8c adds the audio rows', 'SP8c1 adds the audio rows', 'applying the Medium audio row']],
    ['§1: the modules of `audio/model/`', '    audio/model/', ['listen.ts biomePlaces.ts director.ts stock.ts', 'feet.ts (SP8c1)', 'emitterCluster.ts (SP8c2)', 'musicScheduler.ts (SP8c3)'], ['ambienceModel', 'footstepCadence']],
    ['§1: the modules of `sound/`', '      engine.ts ', ['volumes.ts voices.ts echoes.ts beds.ts decode.ts runRule.ts (SP8c1)', 'the buses effects and ambience → master'], ['buses.ts', 'master/music/sfx/ambient buses', 'sfx.ts footsteps.ts ambience.ts']],
    ['the determinism rules: `audio/`', '- In `core/`, `gen/`, `world/blocks/**` (its ids', ['`audio/**` (SP8c1: every sound is the same bytes in every engine'], []],
    ['the hot files: `audio/synth/`', '- In `core/noise/**`, `core/spline/**`, ', ['`audio/synth/**` (SP8c1)'], []],
    ['§2.5: no emitters in the meshes', '  /* no emitters here: ', ['by reading the store round the listener (§4.18)'], ['emitters?: Float32Array', 'audio candidates: kind, x, y, z, strength']],
    ['§4.1: the pool\'s `AUDIO_SYNTH` is the music\'s', '  │    jobs: T, D, L, MESH, ', ['AUDIO_SYNTH (music alone, SP8c3; amended by SP8c1)'], []],
    ['§4.1: the sounds\' worker', '  ├─ Sounds worker (1): ', ['the effects and the ambience', 'one sound at a time', 'places made on arrival'], []],
    ['§4.3: no cap for the sounds', '- LOD, MAP, SLICE and METRIC ≤ 1 ', ['SP8c3\'s `AUDIO_SYNTH` jobs obey this cap too, for music alone', 'the effects and the ambience have a worker of their own'], ['AUDIO_SYNTH ≤ 1']],
    ['§4.16: of the audio rows SP8c1 adds the voices\'', '- `core/params/graphicsPresets.ts` is created by SP4a', ['SP8c1 adds `audioVoices`, SP11 the other rows, spatialisation and reverb among them'], []],
    ['D10: the ambience\'s own setting, in the music\'s four words', '| D10 | ', [
      'Music frequency setting (SP8c3): Always / Frequent / Standard / Never.', 'The ambience has a setting of its own with the same four words and shorter times', 'Frequent to start with (the SP8c1 spec §5.6)',
    ], []],
    ['§4.18: the split', '**Split.** ', ['SP8c1: where the listener is', 'SP8c2: the sources of the placed sounds', 'SP8c3: when the music plays'], ['ambience weights, emitter clustering and voice selection']],
    ['§4.18: the making', '**Making the sounds.** ', [
      'a worker of their own, which stays alive, and not on the pool', 'While the loading screen is up: the three echoes alone', 'every other place is made on arrival',
      'At most 8 MB of places are kept', 'the lowest rate that does it no harm, 8, 12, 16, 24 or 48 kHz by its content', 'Music (SP8c3) is synthesised on demand as 8-16 s phrases',
    ], ['**Synthesis jobs.**', 'Generators run as `AUDIO_SYNTH` jobs on the pool', 'All buffers are synthesised at 48000 Hz']],
    ['§4.18: the engine', '**Engine (`sound/engine.ts`).** ', [
      '48,000 Hz', '{effects, ambience} → low-pass (under water) → master → limiter', 'SP8c3 adds the music\'s', 'not muted, the tab is visible and a click or key has been given', 'until then, if not muted, a small sign says so', 'the key K', 'never ends the world',
    ], ['buses master → {music, sfx, ambient}']],
    ['§4.18: variants and seeds', '**Procedural synthesis (`audio/synth/*`).** ', ['`deriveSeed(AUDIO_SEED, \'<key>/<variant>/<draw>\')`', 'the music\'s phrases (SP8c3)'], ['\'audio.<key>\'']],
    ['§4.18: the blocks', '- Block sounds: ', ['12 sets', '`break` and `place` 2 variants each, `step` 4', 'no `hit`', '`mud` and `ash`', 'as the user chose them by ear'], ['filtered-noise bursts shaped by group']],
    ['§4.18: the fluids', '- Fluids: ', ['lava\'s is water\'s, lower and thicker'], ['swim strokes, lava pop']],
    ['§4.18: the ambience by layers', '- Ambience (the SP8c1 spec §5.3, §5.4): ', [
      '16 places', 'laps of 3 to 7 s', 'loose sounds', 'No animals', 'the abyss has no bed',
    ], ['cave drone, abyss drone', 'birds (FM chirps', 'abyss rumbles and sparse drips', 'one seamless 8 s mono loop']],
    ['§4.18: three echoes', '- Echoes: ', ['tunnel 0.5 s, open air 1.0 s and cave 2.2 s', '13 dB under the dry sound', 'set to 0'], ['open 0.4 s, room 1.2 s, cave 2.5 s', 'always running while the preset enables reverb']],
    ['§4.18: edits and steps', '**SFX (`sound/`, `audio/model/`).** ', ['one wrap round the edit path\'s `post`', 'every 1.6 blocks walked', 'Landing'], ['Break/place from `interaction`']],
    ['§4.18: the listener and the director', '**Ambience (`audio/model/`).** ', [
      '14 fixed rays of 24 blocks', 'two rays and one row of the biome grid a frame', 'shut in', 'at most three places sound at once', '(0 at 64 blocks, full at 8)',
    ], ['At 4 Hz the listener context is estimated', '8 short probe rays']],
    ['§4.18: the placed sounds', '**Positional sources (SP8c2).** ', ['found by reading the store round the listener, not by mesh jobs', 'exactly 1 candidate per 8-block cluster per kind'], ['Mesh jobs are the only producer', 'Emitters ride on']],
    ['§4.18: the music is SP8c3\'s', '**Music (`sound/music.ts`; SP8c3).** ', ['**Always** = the next piece starts right after the previous one'], []],
    ['§4.18: the keys', '**Sound packs (SP8c3).** ', [
      '`block.<set>.<step|break|place>`', '`fluid.<water|lava>.<splash|stroke>`', '`echo.<tunnel|cave|air>`', '`ambient.<place>.<layer>`', 'SP8c2 adds its own',
    ], ['<break|place|step|hit>', '`fluid.<splash|swim|lavaPop>`', '`ambient.<wind|surf|cave|birds|crickets|abyss>`']],
    ['§5.2: the Audio tab', '- **Settings:** ', ['Master, Effects, Ambience and Mute, and how often the ambience plays'], ['Audio (SP8c)', 'master, music, sfx and ambient volumes']],
    ['§5.9: the key K', 'WASD; ', ['K (mute; SP8c1)', 'Audio volumes (SP8c1) and music frequency (SP8c3) live in Settings'], []],
    ['§6.3: the unit tests', '- **Audio:** DSP ', ['`test/sounds.lock.json`', 'the sound-pack manifest\'s fallbacks and the music\'s schedule per frequency setting (SP8c3)'], []],
    ['§7: the memory', '- Audio: ', ['at most 17 MB (15.7 by', 'water and lava 6.3 MB', 'echoes (0.5 / 1.0 / 2.2 s', 'at most 8 MB of places', 'About 8.3 MB', 'Audio total ≤ 24 MB'], ['4 ambience loops of 8 s', '3 reverb IRs (0.4 / 1.2 / 2.5 s stereo)']],
    ['§8: risk 18', '18. **Audio autoplay and CPU.** ', ['in a worker of their own', 'phrase by phrase (SP8c3)', 'until then and only if the sound is not muted, shows a small sign'], ['muted indicator', 'Synthesis runs in workers after the first reveal']],
  ];

  test.each(AMENDED)('%s', (_what, head, now, gone) => {
    const l = line(head);
    for (const phrase of now) expect(l).toContain(phrase);
    expect(l).toMatch(/amended by (?:[^()]* )?SP8c1\)/);
    for (const phrase of gone) expect(text, `"${phrase}" is gone`).not.toContain(phrase);
  });

  test('§6.4\'s AU rows say what SP8c1 reads and what waits, and THRESHOLDS holds their bounds on every tier (its spec §8.3)', () => {
    expect({ AU1: THRESHOLDS.AU1, AU2: THRESHOLDS.AU2, AU3: THRESHOLDS.AU3, AU4: THRESHOLDS.AU4 }).toEqual({
      AU1: { mismatches: { max: 0, activeFrom: 'SP8c1' }, faults: { max: 0, activeFrom: 'SP8c1' } },
      AU2: { value: { max: 24, activeFrom: 'SP8c1' } },
      AU3: { value: { min: 0.95, activeFrom: 'SP8c1' } },
      AU4: { value: { min: 1, activeFrom: 'SP8c1' } },
    });
    const cells = (id: string): readonly [def: string, bound: string] => {
      const l = line(`| ${id} |`);
      expect(l, id).toContain(`${BY} | `);
      const at = l.lastIndexOf(' | ', l.length - 3);
      return [l.slice(0, at), l.slice(at + 3, -2)];
    };
    const [au1, au2, au3, au4] = [cells('AU1'), cells('AU2'), cells('AU3'), cells('AU4')];
    for (const phrase of ['`mismatches`', '`test/sounds.lock.json`', '`faults`', 'a NaN or a peak over 0.99', 'Read on 2027-01-02: 0 and 0']) expect(au1[0]).toContain(phrase);
    expect(au1[1]).toBe('0 / 0');
    for (const phrase of ['the busiest hour of edits, steps and loose sounds', 'It reads 15', '`soundEngine.test.ts` and `soundBeds.test.ts` hold the cap', 'SP8c2: the worst scene']) expect(au2[0]).toContain(phrase);
    expect(au2[1]).toContain(`≤ ${THRESHOLDS.AU2!.value!.max} voices, Medium's cap`);
    expect(au2[1]).toContain('SP8c2: voices playing ≤ preset cap');
    for (const phrase of ['cave = sky light 0 under the surface', 'open surface = sky light 15 at or over the surface', 'the mouths of caves are left out', 'three windows', 'It read 100 % when it was made']) expect(au3[0]).toContain(phrase);
    expect(au3[1]).toBe(`≥ ${Math.round(THRESHOLDS.AU3!.value!.min! * 100)} % correct labels`);
    for (const phrase of ['the sound under the feet', 'Read on 2027-01-02: 100 %', 'SP8c3: the gaps between pieces of music']) expect(au4[0]).toContain(phrase);
    expect(au4[1]).toBe('100 % / SP8c3: within the stated ranges, 0 pieces when Never');
    for (const gone of ['over 2 runs and 2 workers', 'not sky-connected (refs flood)']) expect(text, gone).not.toContain(gone);
  });

  test('what goes on is in the backlog, a line each, with the sub-project that has it', () => {
    const backlog = readFileSync(`${ROOT_DIR}docs/backlog.md`, 'utf8');
    const at = backlog.indexOf('\n## Sound\n');
    expect(at, 'no "## Sound" in the backlog').toBeGreaterThan(-1);
    const lines = backlog.slice(at, backlog.indexOf('\n## ', at + 1)).split('\n').filter((l) => l.startsWith('- '));
    const on: ReadonlyArray<readonly [sp: string, phrase: string]> = [
      ['SP8c2', 'Waterfalls and lava falls, lava nearby, and currents'], ['SP8c2', 'Lava as it hardens'], ['SP8c2', 'Sounds muffled by rock'],
      ['SP8c2', 'Left and right for blocks'], ['SP8c2', 'A fall heard as it is revealed'], ['SP8c2', 'AU2\'s scene'],
      ['SP8c3', 'The music\'s bus, volume and frequency'], ['SP8c3', 'Sound packs and their store'], ['SP8c3', 'Files in place of any key'],
      ['SP8c3', 'AU4\'s gaps'], ['SP8c3', 'The memory left'], ['SP8d', 'The ground under slabs and stairs'], ['SP8b2', 'The "shut in" rule under a dense wood'],
    ];
    /** Known limits, and what nobody tried: no sub-project has them. */
    const open = [
      'A world opened under an ice sheet may sound like a cave', 'Not tried: a slow computer, a 44.1 kHz output, a phone, Safari',
      'Not read: the audio thread at a jungle cave\'s mouth', 'Below 20 frames a second a landing may miss its block', 'Lakes are silent, and three places at once may be too few',
      'Not listened to: the blend of the two echoes',
    ];
    expect(lines).toHaveLength(on.length + open.length);
    for (const [i, phrase] of open.entries()) expect(lines[on.length + i]!.startsWith(`- **${phrase} (`), lines[on.length + i]).toBe(true);
    for (const [i, [sp, phrase]] of on.entries()) expect(lines[i]!.startsWith(`- **${phrase} (→ ${sp}`), lines[i]).toBe(true);
  });

  test('a bare SP8c is left only where the text tells of the past, in the master, the backlog and the code', () => {
    const bare = (s: string): string[] => s.split('\n').filter((l) => /SP8c(?!\d)/.test(l));
    const left = bare(text);
    expect(left.map((l) => l.slice(0, 26))).toEqual(['SP8c was split on 2027-01-', 'The user expects SP8 and t']);
    for (const l of left) expect(l.match(/SP8c(?!\d)/g)).toHaveLength(1);
    for (const file of ['docs/backlog.md', 'src/persist/idb.ts', 'src/persist/kv.ts', 'src/core/params/graphicsPresets.ts']) expect(bare(readFileSync(`${ROOT_DIR}${file}`, 'utf8')), file).toEqual([]);
  });
});
