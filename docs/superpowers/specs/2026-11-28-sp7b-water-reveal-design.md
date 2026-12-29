# SP7b — The water is seen falling, and the surface is right (Design)

Date: 2026-11-28
Status: **Complete (2026-12-04)**, after CI, the production check in Chrome and Firefox and the user's check, which passed with no finding to fix in SP7b and three observations routed to SP7c and SP7d (`GENERATOR_VERSION` 10, 68 goldens unchanged; Exit evidence, "The user's check (Task 41)"); the exit evidence is under `## Exit evidence`. **Implemented (2026-12-03), merged to `main` (f1f4a1f).** Approved by the user 2026-11-28 ("Ok a todo. Vamos adelante con lo propuesto"). Size: **L** (about 34 plan tasks, realistic ceiling 40; Point 1), plus an optional stretch outside the 34 (D31, about 2-4 tasks, added after the approval at the user's request, without commitment). This spec turns what the user agreed in the SP7b brainstorm (`.superpowers/sp7b/design-brief.md`) into decisions, values and tests. Items the brief records as the user's words or the user's choices are treated as agreed. Every other decision was this spec's proposal (D1-D29, each with its alternative; D30 is the controller's call (ii)) and went to the user in eight questions: six Points (the size, D29; R5's bound, which the levers cannot bring to 0.1, D25; where the coast's fill goes, since it needs a generator change, D14; lava's light during its reveal, D6; whether "seen" survives a reload, D5; how far away a fall can start, D3), plus approach B as built (D20, D21) and the spills of standing water (D2). The user answered all eight with "Ok a todo. Vamos adelante con lo propuesto". So every recommendation is the user's decision, and so are the controller's two calls listed with them. "Points the user decided" records each answer and keeps the options not taken.
Parent: master spec `2026-09-26-architecture-design.md`. The sections involved are:
- §10's SP7b entry (M:1989-1996), which this spec rewrites and splits into SP7b, SP7c and SP7d (the user: "Sí, de acuerdo con la división y el orden"), with its "Received from SP5c" and "Received from SP7a" lines (M:1992-1993); the split paragraphs (M:1923-1925); SP7a's "Received from SP6a" (M:1983); SP8a's and SP8b's headers (M:1998, M:2010); SP12's received lines (M:2069, M:2071); the Default receivers (M:1833); the critical path, parallelism and visible-value lines (M:2078-2082);
- D18 (M:40); §1's module layout (M:158); §2.3's column record and §2.5's `SubProjectId` (M:405); §3.14's contact wording (M:948); §4.4 (the fluid mesher); §4.8's incremental relight (M:1170); §4.11 (runtime fluids, M:1207-1227); §4.12 step 2 (M:1247); §4.16's sim-distance row (M:1291); the bench route (M:1445);
- §6.4: C7 (M:1550), A2 (M:1554), R5 (M:1578), F1-F3 (M:1583-1585); §8 risks 9, 10 and 15 (M:1786, M:1787, M:1792); the DoD (M:1826) and the size scale (M:1831).

Previous SP: `2026-11-17-sp7a-water-design.md` (complete, `GENERATOR_VERSION` 10, 68 goldens). **Received:** master §10's SP7b entry with its two "Received from" lines, SP7a's §17 notes (S7a:531) and the five items of SP7a's user check (S7a:1847-1867). The full list, with where each item lands, is `.superpowers/sp7b/recon-obligations.md` §1; §20 below is the table.

**Text this spec replaces** (each amendment is listed in §16 and pinned): master §10's SP7b entry (three entries: SP7b, SP7c, SP7d); D18's "Runtime fluids are **edit-triggered only**" (a sentence added for the reveal); §4.11's "always ≤ RD−2" (M:1223) and §4.8's "capped at ≤ RD−2" (M:1170) (≤ RD, a user setting; §4.16's row M:1291 is read as the presets' defaults); M:1993's "the shape is the SP7a spec §6.1-§6.2's heights, corners and sloped tops" for the coast (the cause is generated dry pits, §9.5); §4.4's "is drawn under an occluder too" (M:1065) for sources (ceiling-full, §9.2); every "SP7b" in the master that names the runtime sim (→ SP7c) or `C7.waterWall`'s final bound (→ SP7d).

References: "M:n" is the master spec's line n, "S7a:n" the SP7a spec's line n, a bare "§x" or "Dn" this document; "the brief" is `.superpowers/sp7b/design-brief.md`; "critic", "recon-reveal", "recon-surface" and "recon-obligations" are `.superpowers/sp7b/*.md`. Code is cited at `main` f267c5f (`GENERATOR_VERSION` 10, `src/core/constants.ts`; `CURRENT_SP` 'SP7a', `src/core/ids.ts:29`; `STARTED_SPS` ending 'SP7a', `test/harness/sp.ts:39`; 68 goldens). Figures marked **measured** come from the recons (recon-surface ran scratch vitest files over `test/harness/region.ts`' regions; recon-obligations parsed the logs of CI runs 46070335203 and 46082054948); nothing was run for this spec. Figures marked **estimate** are not measured; each names the task that measures it. "MC" marks recalled Minecraft behaviour.

## Points the user decided

The controller put eight questions to the user on 2026-11-28: the six Points below, approach B as built, and the spills of standing water. The user's reply, verbatim: **"Ok a todo. Vamos adelante con lo propuesto"**. So every recommendation below is the user's decision; where a question offered no option, the spec's own proposal stands; and the controller's two calls listed below were accepted with the same "Ok a todo". The options not taken are kept for the record. Nothing in the rest of this spec is conditional on an answer any more. The one later addition is Q2's stretch (D31): the user asked for it after the approval, without commitment, and the controller may drop it.

**Accepted with "Ok a todo"** (the questions besides the Points, and the controller's calls):
- **Q1. Approach B as built** (builder check 1; D20, D21, §4.5): the main thread writes triangle indices at each arrival step, and each column gets one static remesh after its reveal ends, for water and lava; the cost is measured in the LR bench leg on the Iris Xe (§13.4) and by `reveal.frame` (§13.3). The draft stated these as departures from the brief's wording of B ("the GPU reveals each part when its time comes … with no extra ticks or remeshes"); they are now accepted decisions:
  - **Index writes on the main thread.** D20 hides each animated quad's triangles, and the main thread writes them back at each arrival step (24 B per quad; water 4 Hz and lava 0.67 Hz per revealing spring). The GPU alone cannot do it because lava has no room in its vertex word for an arrival time. This is per-step main-thread work, the cost class approach A was rejected for, though far smaller (no tick, no remesh, no relight). The evidence that guards it is `reveal.frame` ≤ 0.25 ms p95 (§13.3), the LR leg and every G1 cell (§13.4).
    *Alternative, not taken:* a per-vertex arrival in the water word's 13 unread bits plus a time uniform. That reveals on the GPU alone, but it covers water only: lava would not animate.
  - **One static remesh per column after its reveal ends.** A column meshed while its spring is unseen or revealing keeps a reveal-keyed mesh: falls one quad per block per side, unmerged pool tops, spent caps as degenerate triangles. SP7b has no sim, so nothing else would remesh it in the session, and after a reveal you would never see the gated static mesh (R5, `mesh.section`). So when a spring's reveal ends, the manager queues one ordinary-priority static remesh of each column that lists its quads (§4.5). That is one remesh per column per reveal, never one per step.
    *Alternative, not taken:* keep the split mesh and gate `revealQuadRatio` instead.
- **Q2. Spills of standing water do not animate** (builder check 5; D2, §3.1). The brief says "lakes, the sea and flooded caves appear already full; only falling or flowing spring water animates". Some water is spilled over a step by a lake, the sea or a flooded cave: the coast's spill ramps, a lake rim's spill, a waterfall pouring out of a flooded cave. That water is fed by standing water, so it appears already flowing and never animates. Only what a spring feeds animates.
  This is D2 as written. The controller asked without a recommendation, and the user answered "con lo propuesto", that is, the spec as proposed. So it is the user's decision.
  **Added after the approval (2026-11-28): a stretch on top, without commitment (D31).** The controller told the user that Q2 had been read as "only spring flows animate". The user replied, verbatim: **"Vale, intentaremos que también se animen las cascadas de lagos y cuevas. De momento sin compromiso"**. The controller answered that this becomes an optional stretch goal of SP7b:
  - **The committed scope is unchanged.** Q2's decision stands for it: only spring flows animate, and SP7b is complete without the stretch.
  - **What the stretch is:** a bounded attempt near the end of SP7b (after the core reveal, the surface work and the R5 checkpoint, before the exit docs) to also animate falls spilled by standing water: lake-rim spills, waterfalls pouring out of aquifer-flooded caves, and lava spills likewise if they fall out of the same design. The coast's spill ramps are not part of it (the user named lakes and caves).
  - **Its outcome:** if it proves reasonable, it lands in SP7b. If it is costly or risky, it is dropped and handed as a note to a later SP (SP7c or SP11, §17). The controller may drop it without asking; the user is told the outcome.
  - **Its bounds:** it is not an exit criterion and gates nothing (no threshold row; any new metric part is recorded only). It must not change the generated world, the goldens or `GENERATOR_VERSION`. It must keep F4's other parts and the G1 and LR gates green; if it would push a gated row over, it is dropped.
- **(i) The order, the dependencies and the critical path** (builder check 4; §15.1, §16 item 20).
  - **The order** SP7b → SP7c → SP7d is the user's.
  - **The dependencies:** `SP_DEPS` SP7b `['SP7a']` (the paste and cut ticks it used to receive from SP5c move to SP7c), SP7c `['SP7b', 'SP5c']`, SP7d `['SP7c']`. SP8b is unchanged (`['SP7a', 'SP8a']`): it does **not** gain a dependency on SP7c.
  - **The critical path** is not lengthened by SP7c or SP7d. It stays "… SP6b → SP7a → SP8b → …". SP7b, SP7c and SP7d run after SP7a, in that order, alongside SP8a and SP8b. The master test (`test/arch/masterSpec.test.ts:370-382`) asks only that each edge of the path be a dependency, and the unchanged path still meets that.
  - **The MVP line** moves to after SP7c (SP7c's entry, §16 item 3).
  This reads the brief's "the critical path and the MVP line move to after SP7c" as the MVP line moving. The draft's literal reading, SP8b waiting for SP7c, is dropped.
- **(ii) Cutout faces beside a hidden flow** (builder check 6; D30, §4.2). A cutout solid face (leaves, glass) beside a fluid voxel on a reveal list is never culled against that voxel. So no hole shows in a tree or a pane while a flow is hidden. This adds a mesher rule, its test, and a small number of extra triangles in reveal meshes only, which go away at the static remesh.
- **R5's bound ahead of the checkpoint** (builder check 3): answered by Point 2's rounding rule.

1. **SP7b's size.** **The user's decision: the full L, about 34 tasks (realistic ceiling 40).** Counted as plan tasks: the first commit, which splits SP7b and moves the gates (1); the machine checks, the bench re-record, `measureChrome` on Wayland and the Chrome cells of f267c5f under the new OS, with your Firefox cell beside them (4); the CI work item, its shards and its sequencer (2); the reveal in D: the springs, the two-phase settle, the arrival ticks, the table and its storage (4); the replay reference and F4's parts (1); the mesher's reveal keys, front caps and the cutout rule (2); the reveal manager and its two backends (3); "seen", opening, teleporting and edits (1); what the player touches during a reveal (1); the simulation-distance setting (1); the surface: the planar merge, ceiling-full with R5's population split (the plan's Spec correction 3), Fancy's facets, R5's gate (4); `riverMouth` (1); the bench rows, the reveal leg and the Chrome cells on SP7b's code (3); master pins and the obligations audit (1); review links, shots and the smoke (1); the full-tier run, CI at the exit with the exit, the production check and the user's check (4). About **34 tasks: L** (master's L is 2-3 weeks, M:1831; the brief's 30-35). Past SPs overran their plans by 6-8 tasks (critic C12), so 40 is the realistic ceiling.
   - **Chosen (the recommendation): build it as specified.**
   - **Not taken (trimmed, about 29 tasks):**
     - (a) the walk, the eye and aim read the final world during a reveal, so you could swim in a fall that has not appeared yet (D8; −1);
     - (b) Fancy's facets stay as they are at the coast (D13; −1);
     - (c) no reveal leg: G1 with reveals would be read only where the stream legs cross springs, which may be few (D24; −1);
     - (d) SP7b's Chrome cells not split from the OS's: no Chrome cells of f267c5f on the new OS (§1.4), your Firefox cell staying (−1);
     - (e) R5's recorded population split (§13.2; `slopedShare` is already recorded, the plan's Spec correction 3) and L1 folded into one task (−1).

   **What the choice settles:** D8, D13, D24 and D27 stand as written, and so do §1.4, §7, §13.4 and §18. The size in the header is L, about 34 tasks.

2. **R5's bound (D25).** **The user's decision: (a).** L1 and L2 are built in SP7b.
   - **The bound.** R5's bound on quick and full is the reading the R5 checkpoint measures, rounded **up** to the next 0.05. Fast is recorded only. The user approved this now, as a LOOSEN of the bound and of the tiers.
   - **The checkpoint** sets the bound without stopping for the user, unless a quick or full reading is above 0.35. In that case it stops for the user. Fast's reading (about 0.46) is recorded only and never stops it.
   - **What goes to SP11:** the 0.1 aim and the renderer lever.
   - **The first commit** parks R5 at `activeFrom` 'SP7c'. This answer approves that too.

   The record:
   - **The starting point.** R5 is SP7b's gate (≤ 0.1, the user, S7a:301; the brief: "R5 stays SP7b"). Measured at f267c5f: fast 0.7693, quick 0.5171, full 0.5605 (S7a:302).
   - **What each lever reaches.** The recon modelled every lever (recon-surface §1.3; the model reproduces the real counts within 3 %):
     - **L1, merging coplanar sloped tops** (§9.3), the lever SP7a named, gives quick about 0.49: sloped tops rarely repeat a corner pattern.
     - **L2, ceiling-full** (§9.2), stops drawing a water top pressed against a rock ceiling. It gives quick about 0.27, full about 0.29 and fast about 0.46; with L1, quick about 0.26.
       - Most of that drop is a smaller counted population, not fewer quads per face. R5 counts what is drawn (SP7a's R27 item 3), and the cave-ceiling source tops that L2 stops drawing leave both sides of the ratio. On quick the counted faces fall from 81,402 to 48,059 (−41 %), and the modelled quads from 43,320 to 14,374 (recon-surface §1.3).
       - L2 also brings back a source drawn full height under rock. That is the look R27 item 3 (71161d7) replaced after the slit you saw. Ceiling-full closes that slit from the other side, the open neighbour's top rising to the rock (§9.2; no strip, the plan's rulings P21), and the `floodedCeiling` shot is taken at that very spot (§13.6).
     - **Below that, only a renderer change helps:** `depth` and light read in the shader from per-column textures instead of from the vertex word. With L1, L2 and both of these, quick reads 0.113 and fast 0.147.
   - **So ≤ 0.1 is not reachable on any tier**, even with every lever.

   The options:
   - **(a) (recommended; chosen):** L1 and L2 in SP7b.
     - R5 is gated on quick and full at the reading they reach, rounded up to the next 0.05 (about **0.30**). The value is set at the R5 checkpoint, never left loose for comfort.
     - Its definition is unchanged. It counts what is drawn, so L2 shrinks the counted population as above.
     - Fast is recorded. Its one 4 × 4-chunk coast window, 16 columns, reads about 0.46.
     - This is a LOOSEN of the bound and of the tiers. The 0.1 aim and the renderer lever go to SP11 as a proposal.
   - **(b) (not taken):** (a) plus the renderer lever in SP7b.
     - About +10 tasks (XL).
     - Quick about 0.12 and fast 0.15, so a bound above 0.1 would still be needed (about 0.15).
     - Water colour becomes a smooth gradient sampled by world position; the vertex word frees 8 bits; the Iris Xe's frame time must be proved again.
   - **(c) (not taken):** L1 and L2 in SP7b, with R5 kept at ≤ 0.1 and moved to SP11 together with the renderer lever. That means `activeFrom` 'SP7b' → 'SP11', a LOOSEN of when. SP7b records R5.

   **Under every option, R5 would turn red at once.** It reads 5× over its bound when SP7b's first commit appends 'SP7b' to `STARTED_SPS`.
   - So the first commit parks R5 at `activeFrom` 'SP7c', a LOOSEN (SP7a's own pattern, S7a:413, S7a:484).
   - The R5 checkpoint task moves it back to 'SP7b', with the bound set by the rounding rule above (a TIGHTEN).
   - The user's answer to this Point approves that parking.

   **What the choice settles:** D25, §9.1, §13.2, §15.1, §16 item 11 and §19. The size is unchanged.

3. **The coast's fill (D14).** **The user's decision: (a).** The coast's dry-pit fill goes to SP7d, with its `GENERATOR_VERSION` bump. SP7b only softens Fancy's facets (D13).

   The record:
   - **What the gaps are.** The gaps in your two screenshots (`assets/sp7a/user-coastFancy-gaps-1.png`, `-2.png`) are **dry voxels below the sea's surface, beside the sea** (recon-surface §2.1):
     - in the first shot, a pit 6 × 2 blocks under the eye, dry at y 61-63;
     - in the second, a hollow of about 18 × 20 blocks.
   - **Why they are dry.**
     - The aquifer gives untagged air sea water only where the nearest quarter-lattice corner is sea or river (`src/gen/fluids/aquifer.ts:666-671`, `src/gen/column/columnPoint.ts:52-56`), and the density terrain leaves ground below 63 on land corners.
     - The settle's spill then fills only the pit's edge: a rim 1-7 levels deep, set by the cap and the nearest-drop rule (`src/world/blocks/fluidRules.ts:225-236`, :291-300).
     - The slivers are those rims' sloped tops, drawn exactly (R1 0 / 0, S7a:764).
   - **Why SP7b cannot fill them.** No mesher change can fill a voxel that holds no water. The fill needs a generator change and a `GENERATOR_VERSION` bump, and option C ("Vamos con la C": no change to the generated world) excludes that from SP7b.

   The options:
   - **(a) (recommended; chosen):** the fill goes to SP7d, with its `GENERATOR_VERSION` bump.
     - **The rule:** the aquifer gives untagged air at or below 63 whose ground lies below the sea's level (63) when any of its 2 × 2 quarter corners is sea or river (recon-surface §2.3's G1).
     - **The look:** beaches below sea level become shallow lagoons up to the sand line, keeping Minecraft's 1/9 sand strip. It is the same family as wallFront5 (a spill that stops short).
     - **What SP7b does:** it softens the slivers' Fancy facets (D13) and shows you both positions again.
   - **(b) (not taken):** G1 in SP7b, with `GENERATOR_VERSION` 10 → 11, an exception to option C. About +3 tasks:
     - the generator push from its base, the goldens, A1, B4, `dryPitsBelowSea` and a re-read of the recorded `C7.waterWall`;
     - saved worlds opening with today's terrain.

   **What the choice settles:** D14, §9.5, §15.3, §17 (SP7d) and §19. The size is unchanged.

4. **Lava's light during its reveal (D6).** **The user's decision: (a), accept lava's pre-glow.** The walls are lit about 1-2.5 min (estimate) before the lava arrives.

   The record:
   - **Why the walls glow early.** The mesh bakes light per vertex, and light is computed once, for the final world (the settled flow). Lava emits 15 at every level (`src/world/blocks/light.ts:44-46`), so the walls around an abyss lava fall are lit at full block light for the whole reveal while the lava creeps down: about 1 min for a 40-block fall and 2.5 min for 100 blocks (lava steps every 1.5 s).
   - **What bounds the worst case.**
     - The lava falls' heights are not recorded yet: A5's `fallHeights` counts visible water falls only (`test/harness/water.ts:1348`). So the worst case is bounded only by §3.2 (under 768 s).
     - F4 records the longest lava reveal on the regions (`lavaRevealMaxS`, §13.1). One over 3 min is outside what the user accepted, so it goes back to the user before the reveal task closes.
   - **Water.** Water's effect is one sky level in a thin stripe, accepted without a Point.

   The options:
   - **(a) (recommended; chosen): accept.**
     - It is free.
     - Lava falls are abyss-only (`src/gen/fluids/springs.ts:28-32`) and rare (`A5.lavaFalls` ≥ 0.6 per 100,000 abyss air voxels).
     - It is shown in the shot sequence at `lavaFall` (§13.6).
   - **(b) (not taken): the glow arrives at the end.**
     - While a lava spring's reveal is pending, the sim worker relights its 3 × 3 as if the flow were dry, and the 3 × 3 is remeshed. At the reveal's end it relights back and remeshes again.
     - Light then no longer equals L's output for a while, so L1 and `DT1.light` would need a reveal mask.
     - The relight is capped at 4,096 seeds per 3 × 3 call (`src/light/relight.ts:105`), so a long fall takes several calls.
     - About +5 tasks, and a new stutter risk: two remeshes of nine columns per lava fall.
   - **(c) (not taken):** lava falls do not animate (they show complete, as today); water still does. −1 task.

   **What the choice settles:** D6, §6 and §18. The size is unchanged.

5. **"Seen" across reloads (D5).** **The user's decision: (a).** "Seen" is session memory plus the open rules:
   - on opening a saved world, every fall in the render-distance disc counts as seen;
   - so does every fall whose flow touches an edited column;
   - nothing is saved.

   The record: within a session nothing replays. A spring column, once revealed, stays done even after its columns are freed and regenerated. Across a reload, two rules of the brief that the user accepted pull apart:
   - "revisiting an already-seen area does not replay the animation";
   - "nothing changes in the generated world, the goldens or the saves".

   The options:
   - **(a) (recommended; chosen):** session memory, plus two rules that cover the common revisits.
     - **On opening a saved world,** every spring whose flow is in view when the loading screen lifts counts as seen. That is the render-distance disc, all of which is meshed before the lift. So nothing around where you stand replays on open, falls at the horizon included.
     - **A spring whose flow touches a column you edited** counts as seen.
     - **Nothing is saved.** A fall you saw in an earlier session, away from your edits and from where you reopened, falls again the first time you come near it in the new session.
   - **(b) (not taken):** a per-world record of the revealed spring columns, exact across sessions, at about +3 tasks.
     - It would be a key beside the world in IndexedDB, written by the 2-second autosave when it changes, plus an optional field in the `.wiworld` export that older builds ignore.
     - It is a save-format addition: view state rather than world content, but the brief's "nothing changes in the saves" would need the user to allow it.

   **What the choice settles:** D5, §5.3, §13.5 and §15.4. The size is unchanged.

6. **How far away a fall starts (D3).** **The user's decision: (a), Minecraft-like.**
   - An unseen fall stays hidden beyond the simulation distance; only the spring's notch shows.
   - Raising the simulation distance in Settings shows falls from farther away.
   - The default simulation distance is 6.

   The record:
   - **Today (SP7a),** every waterfall within the render distance is visible from afar.
   - **The accepted proposal** ties the reveal to the simulation distance: "the first time an area with a spring … enters the sim distance, the fluid visibly falls". So an unseen spring between the simulation distance and the render distance shows only its notch.
     - At the defaults (render distance 12, simulation distance 6), that is every spring between about 96 and 192 blocks away.
     - At render distance 16, it is everything between 96 and 256 blocks.
   - **Why the start is not at the render distance.** Terrain always appears first at the render distance's edge, so starting falls there, or showing distant flows complete, would mean you almost never see a fall start.
   - **The default of 6** was the controller's proposal. The draft raised this Point because nothing had shown the user that it hides distant waterfalls.

   The options:
   - **(a) (recommended; chosen):** as specified. A fall starts when its spring comes within the simulation distance, and is hidden before that.
     - You watch every fall you approach start close by.
     - A mountain-top view at the defaults shows the near falls, and dry notches beyond 6 chunks until you come closer.
     - Under Point 5 (a), reopening a world shows every fall in view complete.
   - **(b) (not taken):** the reveal starts as soon as the spring's ground has appeared (its 3 × 3 shown), at any distance up to the render distance.
     - The simulation distance would then bound only SP7c's sim.
     - Distant falls would be seen falling at the horizon, often unnoticed, and would be complete by the time you arrive.
     - It would change the brief's "in SP7b it bounds the reveal".
   - **(c) (not taken):** (a) with the default simulation distance equal to the render distance in SP7b. It is cheap, since the reveal does no relight, and the setting would still let you lower it.
     - At the defaults the look is (b)'s.
     - SP7c would re-decide the default once the sim's cost is known.

   **What the choice settles:** D3, D10, §5.2, §8 and §16 item 9. The size is unchanged.

## Goal

The first time you come near a spring, you see its water run out of the rock face and fall, block by block, at Minecraft's water speed (4 blocks per second), then spread over the ground below and stop exactly where it stands in today's world. Lava falls in the abyss do the same, six times slower. Lakes, the sea, rivers and flooded caves are already full when they appear, and so is the water they spill (an optional stretch, D31, may let the falls spilled by lakes and flooded caves fall too). A fall you have seen does not fall again. How near "near" is becomes a setting, the simulation distance, from 2 chunks to your render distance (6 by default). Flooded caves fill to their rock ceilings instead of leaving a lowered surface under the rock, and sloped water tops that lie in one plane merge. Underneath: the generator's settle, unchanged in what it writes, also records for every voxel of a spring's flow the step at which the flow reaches it; the mesh is built once, complete; the main thread reveals each part of it at its time by writing its triangles' indices, on both renderers, with no new tick, no remesh per step and no vertex-format change; once a spring's reveal ends, its columns are remeshed once, static. Also at SP7b's start: the machine is re-checked and the baselines re-recorded after the upgrade to Ubuntu 26.04 (a Wayland session), and CI is brought back to 6 min 0 s. The generated world, the goldens and the saves do not change (`GENERATOR_VERSION` stays 10). Water that moves when you touch it is SP7c; the generated water fronts are SP7d.

## Non-goals

- **Water that moves when you edit** (the brief, SP7c, XL): the runtime sim at 20 TPS on `fluidRules.ts`, finite and permanent water and draining lakes, reactions with `obsidian`, the bucket's one-block take, paste, cut and move ticks, the ghost drawing fluids, the current's push, the "lagos como Minecraft" option, the trailer's ticks, the bench's flood scenario (L15), F1, F2, F3, DT1 with the sim's diffs and P1's tick row. In SP7b, breaking a lake rim leaves a still water face and buckets place still sources, as in SP7a.
- **The generated water fronts** (SP7d): wallFront5, `C7.waterWall`'s final definition and bound, and the coast's fill (Point 3 (a), the user's), with a `GENERATOR_VERSION` bump.
- **A replay of real ticks** (the brief's rejected approach A) and a continuous-volume sim (rejected): the reveal replays the settle's result; it simulates nothing.
- **Animating standing water** (never), **or its spills as owed scope** (§3.1; the user's decision, Q2). The falls spilled by lakes and flooded caves are D31's optional stretch: not owed, not an exit criterion, gating nothing; if it is dropped, they go to SP7c or SP11 as a note (§17). The coast's spill ramps are not animated either way.
- **Animating anything after an edit:** an edit finishes the reveals it touches (D7).
- **R5's renderer lever** (`depth` and light out of the vertex word) and R5's 0.1 aim: SP11, as a proposal (Point 2 (a)).
- **Low, High and Ultra presets:** SP11 (`src/core/params/graphicsPresets.ts:1-3`); SP7b adds the simulation distance to Medium and to the settings.

## What was agreed earlier

From the brief, which records the user's words (quoted in Spanish as the user wrote them) and the user's choices.
1. **Scope of the master's SP7b entry: option C** (the user: "Vamos con la C"): the runtime sim plus the fluid-surface meshing (the coastFancy shore gaps and R5), with no change to the generated world. The generated water fronts (wallFront5, `C7.waterWall`) go to a later SP with a generator version bump. Moving `C7.waterWall`'s gate out of SP7b is a loosening the user accepted by choosing C.
2. **Natural simulation, the top priority** (the user): "creo que es interesante poder ver simulaciones que sucedan de forma natural. Es decir, se genera más mundo, más chunks, y suceden las simulaciones (por ejemplo, agua o lava cayendo desde sus manantiales o bloques de "fuente permanente"), así que la primera vez que pasas, puedes ver como cae el fluido. Este es el punto más prioritario para mí. Se parece a lo que ocurre cuando generas nuevo terreno en Minecraft." The controller's proposal, accepted ("Sí, me vale esa forma de simulación natural"): the generator still computes the settled water, unchanged; the first time an area with a spring or a waterfall (water or lava) enters the sim distance, the fluid visibly falls from its origin with the sim's rules and ends exactly in the generated state; nothing changes in the generated world, the goldens or the saves; lakes, the sea and flooded caves appear already full, and only falling or flowing spring water animates; revisiting an already-seen area does not replay the animation (the controller's proposal, accepted with the whole); this amends master D18 as the user's decision.
3. **How the reveal is built: approach B** (the user: "Sí, vamos con la B"): the generator's settle records, per fluid voxel of a spring's flow, the tick at which the water arrives (its path from the spring at the sim's speed); the fluid mesh is built once, complete; the GPU reveals each part when its time comes, so the stream advances block by block with no extra ticks or remeshes. Rejected: (A) the sim worker replaying real ticks and remeshing each step, for its cost while flying (the Iris Xe stutter risk, `docs/backlog.md:42`); a continuous-volume pressure sim. The accepted downside: it is a replay; if the user edits while a fall is still revealing, what is computed appears at once and the real sim (SP7c) continues from there.
4. **The simulation distance** (the user): "Todo ok con matiz en la distancia de simulación: permitiremos un rango entre lo mismo o menos que la distancia de renderizado". A user setting from a minimum up to the render distance, never above it (the master had "≤ RD−2", M:1222-1223, M:1170). Default 6 chunks (the master's Medium) clamped to RD: the controller's proposal. In SP7b it bounds the reveal; in SP7c it also bounds the sim.
5. **The split and its order** (the user: "Sí, de acuerdo con la división y el orden"): SP7b, the water is seen falling and the surface is right (L, about 30-35 tasks), with the CI work item and the post-Ubuntu-26.04 baselines and machine checks at its start, the natural reveal for water and lava not replayed on revisit, the fluid-surface meshing (the coastFancy gaps; R5 toward ≤ 0.1, with its population since SP7a's R27 item 3 and its remaining lever), the sim-distance setting, and the user's in-world check (waterfalls falling the first time; a `riverMouth` link); SP7c, the water moves when you touch it (XL, about 50-60 tasks: everything the master called SP7b); SP7d, the generated water fronts, wallFront5 ("en el wallFront5 todavía se nota que el agua se corta demasiado pronto cuando esperaría que siguiese fluyendo hacia abajo") and `C7.waterWall`'s final definition and bound, with a `GENERATOR_VERSION` bump.
6. **The master amendments the split implies** (the user's decisions): the `SubProjectId` union gains SP7c and SP7d; §10's SP7b entry is rewritten and SP7c and SP7d entries added; the "Received from SP7a" items are redistributed; the gates move (F1, F2, F3, DT1 with the sim's diffs and P1 → SP7c; `C7.waterWall`'s `activeFrom` 'SP7b' → 'SP7d', a loosening the user approved; R5 stays SP7b); the critical path and the MVP line move to after SP7c; D18 is amended for the natural reveal; the sim-distance rule becomes "≤ RD, user setting". (How "the critical path and the MVP line move to after SP7c" is carried out was the controller's call (i), accepted with "Ok a todo": the MVP line moves to after SP7c; SP8b gains no dependency on SP7c, so the critical path, which SP7b-SP7d are not on, is not lengthened; §16 item 20.)
7. **Decisions recorded for SP7c** (the user's; they are not SP7b work and are handed on in §17 and §16): finite water and draining lakes: "me gusta la idea de que se pueda vaciar, así que aquí tenemos una personalidad diferente de Minecraft donde ya no tendríamos los bloques de "fuente permanente". Es la regla que me gustaría tener por defecto. […] También es posible que alguien quiera poder jugarlo como si fuese Minecraft, activando una regla que permita cambiar esa generación a lagos que no se vacíen. Si tener la doble opción es muy caro, lo pasamos al backlog para más adelante y de primeras intentaremos tener lagos que se vacíen, sin la otra opción."; "Capas finas que se conservan; mar y manantiales permanentes, sí"; the waterfall into a drained pond, "Elijo la B" (a spring's flow keeps a fixed reach, accumulates nothing and recedes if cut); and the controller's proposals accepted with "Todo ok", as the brief records them (brief:48-55): lava follows the same model: lava springs and abyss falls are permanent, lava pools are finite, and lava is slower; the bucket takes one full block of standing water, so the lake drops a little, and places the same amount; from the sea or a spring it refills without lowering them; the thinnest layer is 1/8 block; a "lagos como Minecraft" world option, set at world creation, off by default and not changeable within a world (cheap under these rules: generated standing water is treated as permanent); speed is Minecraft's: water about 4 blocks/s, lava about 6× slower; undo reverts the user's edit but does not rewind moved water, and Ctrl+Z refuses with a notice where water now occupies the voxel; permanence (sea, springs and their flows) is derived from what the generator already knows, so the generated world is unchanged. *Amended by SP7e* (its spec §2.1; the user, 2026-12-24): lava is thick, which replaces "the same model, slower" ("El b"): big pools are endless, small lava only falls and shares with its neighbours, and leaves a crust (its §9). "Capas finas que se conservan" no longer holds: resting layers of 1/8 and 2/8 dry (its §7). The undo that does not rewind moved water stays, made exact for the selection tool's steps: their cells go back to what they were, whatever the fluids did there, and water that ran elsewhere stays (its §6.3).
8. **What the user cares about** (from this and earlier SPs): no stutter, especially while flying, on the Iris Xe and the RTX; performance gates stay in force and a gate is never loosened without the user; the user checks visually in-world, in Firefox, and Chrome is run by the agent; CI wall time is watched; waterfalls visible but not everywhere; abrupt waterfall cuts minimised (SP7a).
9. **Process** (as SP7a, S7a:70): spec with reviews, Points for the user, approval, plan, subagent-driven execution, merge after the user's go-ahead, production check (Chrome by the agent under the GPU conditions, Firefox by the user), the user's check, "docs: SP7b complete".
10. **The answers to this spec's questions** (2026-11-28): "Ok a todo. Vamos adelante con lo propuesto". Each answer is recorded in "Points the user decided".

Everything below that is not one of items 1-9 was this spec's proposal. The user approved it with item 10's reply.

## Decisions (approved by the user 2026-11-28)

### Decisions with a visible effect

- **D1 Spring flows are seen falling the first time** (§3, §5; agreed, items 2-3). *You notice:* the first time a spring comes within the simulation distance (6 chunks, about 96 blocks, by default), its water runs out of the rock face and falls one block every quarter of a second (a 40-block fall takes 10 s; a floating island's 240-block fall about a minute), lands, and spreads over the ground below at the same pace until it stops exactly where it stands in today's world; lava falls in the abyss run the same way at one block every 1.5 s (a 40-block lava fall takes a minute). Each block appears with its final shape (its level, its slope toward the next block), so the leading block of a spill slopes toward ground the water has not reached yet. A new world's nearby falls start together when the loading screen lifts, as in a freshly generated Minecraft world. Alternative: approach A (real ticks replayed, rejected by the user).
- **D2 Only spring flows animate** (§3.1; agreed, item 2; the spills: the user's decision, Q2). *You notice:* the sea, lakes, rivers, flooded caves and the abyss's bottom lava are already full when they appear, and so is the water they spill: the coast's short spill ramps, a lake's spill over its rim, a waterfall out of a flooded cave. The spring's own source block, the notch in the rock face, is always there. Alternative: animate every voxel the settle adds, which would ripple every coastline and cave spill in on first view. D31's optional stretch, without commitment, may animate the falls spilled by lakes and flooded caves on top of this; the coast's ramps stay as here.
- **D3 An unseen spring's flow is hidden until its reveal starts** (§5.2; Point 6 (a), the user's: Minecraft-like). *You notice:* between the simulation distance and the render distance, a spring you have not yet seen shows only its source block in a dry rock face; when you come within the simulation distance (6 chunks by default), the water starts. Raising the simulation distance in Settings shows falls from farther; set to the render distance, falls start as soon as their ground appears. Today's distant waterfalls are hidden until you approach. Alternatives (not taken): Point 6 (b) or (c); or show unseen flows complete beyond the simulation distance, which makes a waterfall seen from afar vanish and fall again when you approach.
- **D4 When a reveal starts** (§5.2, §5.4). *You notice:* the water starts once the spring's column is within the simulation distance and all the ground its flow covers has appeared, so you never see a fall start into missing terrain; flying fast you may pass a spring before its fall has started, and it keeps falling behind you. Springs whose flows meet start together, so one stream never waits for or runs into another's. Alternative: start at the column's first mesh, which can start a fall into a neighbour still loading.
- **D5 Not replayed on revisit** (§5.3; Point 5 (a), the user's). *You notice:* within a session a fall you have seen never falls again, even after you fly far away and come back or teleport back; reopening a saved world, the falls around where you stand are already complete; after a reload, a fall you saw in an earlier session, away from where you reopened and from your edits, falls again the first time you come near it. Alternative (not taken): Point 5 (b).
- **D6 Light is final during a reveal** (§6; for lava Point 4 (a), the user's: the pre-glow accepted). *You notice:* behind a water fall that has not reached the ground, the rock and the pool floor read about one sky level darker in a thin stripe, as if the water were there; around an abyss lava fall, the walls glow before the lava reaches them, about 1-2.5 min (estimate) for a 40- to 100-block fall. Alternative (not taken): Point 4 (b) or (c).
- **D7 An edit finishes the reveals it touches** (§5.5; agreed, item 3). *You notice:* breaking or placing anything in a column a revealing flow covers, or in a column beside one, makes that whole flow appear at once in its final state. Alternative: let the reveal run on beside the edit (the edited voxels already show their new state, so the rest of the flow would be revealed around them).
- **D8 What you see is what you touch** (§7). *You notice:* you cannot swim in, or get the underwater fog from, water that has not appeared yet, nor take lava damage from lava that has not reached you; the crosshair passes through it. Alternative: the walk, the eye and aim read the final world (Point 1's trimmed (a), not taken), so an invisible fall can swim you or burn you.
- **D9 The leading edge is closed** (§4.2). *You notice:* while a fall or a spill is revealing, its leading block shows a face where the next block will appear, so you never look into the inside of the stream; a pool below a fall that has not landed yet shows a complete surface. Alternative: no caps: the leading edge of a water stream shows an open shell, and lava seen from below its front is see-through.
- **D10 The simulation distance setting** (§8; agreed, item 4). *You notice:* Settings › Graphics gains "Simulation distance" after "Render distance", offering 2 to your current render distance, "Default (6)" first; it changes at once (springs newly inside it start; reveals already running continue). Lowering the render distance below it lowers it with the render distance; raising the render distance back restores your choice. It is remembered in this browser like the render distance, for every world. The start screen's Settings shows it too. Alternative: a fixed 6 (the master's Medium), changed only by SP11's presets.
- **D11 Flooded caves fill to their ceiling** (§9.2). *You notice:* in a flooded cave the water meets the rock ceiling, instead of standing 1/9 of a block below it with a lowered surface showing under the rock; where a cave ceiling steps or overhangs the open sea, the open surface next to it rises to meet the rock's edge (Minecraft's look for water meeting water above). Judged in a shot. Alternative (not taken): keep the lowered tops (R5 cannot then fall below about 0.49 on quick, Point 2).
- **D12 Coplanar sloped water tops merge** (§9.3). *You notice:* nothing: the merged tops lie exactly in the same plane. Alternative: one quad per sloped top, as today.
- **D13 Fancy's spill facets are softened** (§9.4). *You notice:* at Fancy, the steep sloped triangles of a coast's spill rims (the bright and dark facets of your second screenshot) reflect and shade more like the flat sea around them; Fast is unchanged. Alternative: no change (the facets stay as in your screenshots).
- **D14 The coast's dry pits stay until SP7d** (§9.5; Point 3 (a), the user's). *You notice:* at your two screenshots' positions the dry pits and the spill rims remain in SP7b, with D13's softer facets; the lagoons come with SP7d. Alternative (not taken): Point 3 (b).
- **D15 Review links for the reveal and the water** (§13.6, §10). *You notice:* the review hands you links that open a fresh world at three mountain waterfalls, an island fall and an abyss lava fall (each falls once when the loading screen lifts), one link that starts outside the simulation distance so you can fly toward a spring and watch it start, your two coast screenshots' positions, a flooded cave for ceiling-full, a spring notch under a rock ceiling, and a river mouth (found by a wider search, §10). Alternative: flying with the map only.

### Technical decisions (no visible effect)

- **D16 The arrival tick is a layered breadth-first count over the settle's states from the springs, per spring column, computed in D** (§3.2-§3.3). The arrival hop h_s(v) is the first synchronous round in which a state derived from a spring of spring column s reaches voxel v, every voxel reached applying `ruleOffers` (`src/world/blocks/fluidRules.ts:265-305`) once per round from the spring sources at round 0; falls cost one hop per block. The table keeps the least h_s(v) with its spring column and records which spring columns' flows meet, so that meeting flows start together (§5.2). The arrival tick is 5·h for water and 30·h for lava at 20 TPS (M:1209). Alternative: hop counts read off the settle's own tables, which depend on its pop order (`src/gen/fluids/settle.ts:416-421`).
- **D17 A two-phase settle classifies standing water and spring flow** (§3.3). Phase 1 runs the settle's fixed point with the spring seeds withheld; phase 2 adds them and continues to convergence; the voxels that first gain fluid in phase 2 are spring flow, the only ones with arrival entries. The settled bytes are identical, since the least fixed point does not depend on order (`settle.ts:20-21`). Alternative: tag flows in T, which changes T's output.
- **D18 Springs are found in D by their shape** (§3.4). An AIR voxel with cave byte 0 holding a water or lava source, solid above and below, exactly three horizontal sides solid and the fourth passable and dry: the voxels T's `accepts` guarantees (`springs.ts:337-353`). No change to T or its stage version. A false hit would animate standing water, so the predicate is gated exact on the regions (`F4.springFalseHits` 0, §13.1); if it is not, the plan switches to the alternative. Alternative: T writes its spring list into aux B's free tail (exact, but changes T's aux output and raises a stage-version question).
- **D19 The reveal table: one byte-pool slot per column with entries, not hashed, `GENERATOR_VERSION` unchanged** (§3.5). One u32 per spring-flow voxel of the column (voxel index 17 bits, hop 10 bits, the spring's column offset 4 bits), sorted, after a 3-word header (the count, the truncated flag, the links between meeting spring columns), at most 1,021 per column, in a 4,096-byte slot referenced from the column record's int 14 (unassigned today, `src/world/store/columnTable.ts:10`). It is gen output under the determinism rules, read by the mesh jobs and never by a golden. Alternative: aux B's free tail (2,540 B, about 635 entries).
- **D20 The reveal writes triangle indices, on both backends** (§4). Animated quads are uploaded hidden: their six indices all name the row's own first vertex, a degenerate triangle that draws nothing and that every existing rebase (RegionMesh's compaction, three's `optimize`) keeps in range; their real indices are written back at their arrival, through `addUpdateRange`. A hidden quad is never a literal 0 inside a shown range (§4.3-§4.4). No vertex-format change, no shader change, no extra draw call, the same for water (pass 2) and lava (pass 0). Alternative: a per-vertex arrival in the water word's 13 unread bits with a T0 texture (recon-reveal §2.2), which does not fit lava: lava rides the opaque word with at most 7 spare bits. The writes are main-thread work at each arrival step, a departure from the brief's wording of B that the user accepted (Q1).
- **D21 Reveal keys only for springs not yet done; R5 is read on the static mesh** (§4.1, §9.1). A MESH request carries a 9-bit mask of the 3 × 3 spring columns already done; the mesher gives an animated quad its own merge key only for the others, so a column meshed after its reveals merges exactly as today, and a column meshed during them is remeshed static once they end (§4.5; accepted by the user, Q1). Alternative: reveal keys always, which splits merged pool tops forever and raises R5.
- **D22 A reveal manager on the main thread, on its own clock** (§4.5, §5). Per spring column: unseen, revealing (its start time T0 and its last arrival) or done; a clock that adds each drawn frame's clamped step, `FrameState.stepS` = min(dt / 1000, `MAX_STEP_S` 0.25 s) of the frame clock's rendered delta (unwrapped, unlike `FrameState.seconds`, `src/ui/world/frameStep.ts:86-89`), written by the frame step on every rendered tick, paused or not, and 0 on a tick the limiter skips; so it pauses with the page, a tab back after 30 s advances it by 0.25 s, and under an FPS cap it advances by the time between drawn frames, not by the time since the last tick (the plan's Spec correction 6: the raw rendered delta after a hidden tab is the whole hidden time, and the walk's step is the delta since the last tick, inside `if (!paused)`). Zero allocation per frame. Alternative: the sim worker drives the reveal (a round-trip per step).
- **D23 F4: the reveal's metric id** (§13.1). Parts: arrival against a replay reference, standing water never animated, the final bytes, window independence, spring misses and false hits, truncated tables, the end faces, no overlapping caps; a master row beside F1-F3. Alternative: parts under DT1.
- **D24 A reveal leg `LR` in the bench** (§13.4), after LW, not L15 (the master's name for SP7c's flood, M:1993). Alternative: rely on the stream legs.
- **D25 R5: L1 and L2 here; the bound set by the user's rounding rule** (§9.1; Point 2 (a)). R5 is gated on quick and full at the R5 checkpoint's measured reading, rounded up to the next 0.05; fast is recorded only. The checkpoint stops for the user only if a quick or full reading is above 0.35 (fast is recorded only). The 0.1 aim and the renderer lever go to SP11.
- **D26 CI: the work item as ruled, plus a cost-ordered test sequencer** (§2). Quick's `params.metric.ts` moves out of `rest` into a `region-params` shard, fast's `terrain-caves` splits in two with `surface` and `persist` folded, 20 jobs kept; and vitest starts the costliest files first. Alternative: the shards alone, which leave `metrics-fast (rest)` at up to 7:08.
- **D27 The machine and the baselines first; `measureChrome` gated on frame pacing under Wayland** (§1). Alternative: re-record only the cells SP7b changes.
- **D28 The first commit splits SP7b and moves the gates** (§15.1).
- **D29 SP7b is L** (Point 1, the user's: the full L, about 34 tasks, realistic ceiling 40). D31's stretch is outside the 34 and the ceiling.
- **D30 Cutout faces are never culled against a hidden flow** (§4.2; the controller's call (ii), accepted by the user). In a reveal mesh, a CUTOUT solid face (leaves, glass) toward a fluid voxel listed for a not-done spring offset is emitted as if that voxel were air, so no hole shows in a tree or a pane while the flow is hidden. Static meshes cull as today. Alternative (not taken): reveal-conditioned solid caps in the cutout pass (more mesher, payload and test work), or accepting the holes.

### The stretch (added after the approval; no commitment)

- **D31 Stretch: falls spilled by standing water may animate (no commitment)** (§3.1, Q2). The user asked for it after the approval: "Vale, intentaremos que también se animen las cascadas de lagos y cuevas. De momento sin compromiso". The design below is the controller's. **Size:** stretch, about 2-4 tasks (estimate 3), outside the 34. The tasks would be: D's spill pass with its unit cases; the replay reference's spill rounds and F4's parts; the mesher and manager cases, plus a lake-fall and a cave-fall review link with shots.
  - *You would notice, if it lands:*
    - The first time a lake's spill over its rim or a waterfall out of a flooded cave comes within the simulation distance, its water runs out of the lake's or the cave's edge and falls as a spring's does.
    - Lava spilled by aquifer lava or the abyss's bottom lava does the same, six times slower, if it falls out of the same pass.
    - The lake and the cave themselves are full from the start.
    - Beyond the simulation distance such a fall is hidden (D3's rule), so the rock below a lake's rim or a cave's mouth shows dry until you approach.
    - The coast's spill ramps stay as they are.
  - *If it is dropped:* everything stays as D2.
  - **When:** after the core reveal (§3-§8), the surface work (§9) and the R5 checkpoint, before the exit docs. The core is never reordered or delayed for it.
  - **Which voxels count as a spill's flow:**
    - The voxels that first gain fluid in the settle's phase 1 (§3.3) but are not standing water: the flowing and falling voxels the settle derives from non-spring (proto) seeds.
    - Standing water itself still never animates: every proto fluid voxel, and (proposal, pinned by a unit case) a source the rules make in phase 1, which shows from the start.
    - Only spills fed by a lake or by aquifer-flooded cave water count. This is decided at the seed, from the proto's cave tag (tagged: aquifer water or lava) and the column sample's surface water (a lake's level, not the 63 of the sea or a river, `src/gen/fluids/aquifer.ts:11`); the plan confirms what D can read there. A spill fed by the sea or a river (the coast's ramps, river banks) stays static.
    - Proposal, for the task to settle: only spill components holding at least one falling voxel animate, since the user named "cascadas". A lake rim's short flat spill then stays static.
  - **Their arrival:**
    - A third layered pass in D: §3.2's BFS over phase 1's states, with round 0 the standing body's edge. That edge is the proto voxels whose offers are accepted into a spill voxel, each tagged with its own column, as a spring seed is tagged with its spring column.
    - Hops count from the edge, at 5 / 30 ticks per hop (water / lava). h < 512 still holds, since the cap bounds the horizontal distance. The seed lies within the cap of every voxel of its spill, so it is always in the voxel column's 3 × 3.
  - **Storage and transport:**
    - Spill entries share the column's slot (§3.5); bit 31 of the entry, free today, marks them.
    - Seed columns and spring columns are one namespace. A column that holds a spring and seeds a spill has one state and one T0 for both (§5.1), and meeting flows link as springs' flows do. So the payload's keys, `revealDone`, the manager and both backends do not change; bit 31 is read only by F4 and the tests.
    - `GENERATOR_VERSION`, the goldens and the table's not-hashed pins (§3.5) are unchanged.
  - **F4 reconsidered** (§13.1):
    - `standingAnimated` keeps its max 0, with its meaning widened. It counts listed voxels that are standing water (proto, or a source the rules make in phase 1), spring entries whose origin is not one of T's springs, and spill entries fed by the sea or a river. Standing water itself still never animates.
    - `truncatedColumns`, `endFaces`, `capOverlap` and `isolated` read the spill entries too, and must stay 0.
    - New parts, recorded only (no threshold row): `spillArrivalMismatch` (against the replay reference, whose phase 1 gains round counting from the standing edge; the same fixed point, so `DT1.settleReference` is unchanged), `spillIsolated`, `spillVoxels` (by feeding body), `spillColumnsShare` and `spillRevealMaxS`.
    - The stretch lands only if `spillArrivalMismatch` and `spillIsolated` read 0 on every region. Otherwise it is dropped.
  - **Risks** (each a reason to drop it, never to stop for the user):
    - **Cost.** Phase 1's pass runs wherever a window holds a lake or cave spill, far more windows than hold springs. `decorate.column`, every P1 gate, `reveal.frame` and the caves jobs' CI time (≤ 6:00, §14) must hold.
    - **Slot space.** Long cave waterfalls add entries, and `truncatedColumns` must stay 0.
    - **Classification.** The lake/sea boundary may blur, at a lake beside the sea or a river through a lake. A miss either animates a coast ramp or leaves a lake fall static.
    - **Few lakes spill.** SP7a sealed its lakes, so lake-rim spills may be rare; `spillVoxels` counts them by body first.
    - **Look and frame time.** Hiding distant lake and cave falls changes today's view from afar. More reveals in view raise the LR parts, whose gates must stay green.
    - **Lava.** If a lava spill's reveal passes 180 s (`spillRevealMaxS`), lava spills are dropped from the stretch while water's may still land. It does not go to the user, as a spring's would under Point 4 (a).
    - D18 (springs found by shape) is unchanged, and `springFalseHits` stays 0.
  - **If dropped:** a note to SP7c or SP11 (§17), with the reason and what was measured; worded at the exit (§16 items 7, 11 and 21).

## Module layout after SP7b

```
src/core/constants.ts revealEntry.ts      the reveal's numbers (SIM_TPS, REVEAL_TICKS_*, REVEAL_ENTRIES_MAX, REVEAL_ALWAYS/NEVER …); the table entry's fields and the link mask's pair bit (§3.2, §3.5)
src/core/ids.ts                           MetricId gains 'F4' (§13.1; the plan's Spec correction 4)
src/gen/fluids/reveal.ts                  the spring predicate, the arrival BFS, the table's packing (§3.2-§3.5)
src/gen/fluids/settle.ts                  the two-phase settle (spring seeds withheld, then added) (§3.3)
src/gen/pipeline/decorateStage.ts         step 2b: the reveal table after the settle, before the diff overlay (§3.3)
src/world/store/columnTable.ts store.ts api.ts   REC_REVEAL (int 14); revealTable(), setRevealTable(); freed with the column (§3.5)
src/mesh/fluid.ts column.ts               reveal keys, front caps, the payload's reveal lists; the done mask in the MESH request (§4.1-§4.2); in fluid.ts also ceiling-full in the face rule and the corner code, and the sloped tops' merge (L1) (§9.2-§9.3)
src/mesh/builder.ts                       MeshBuilder.quads(pass): the quad index at emit time, for the payload's lists (§4.1; Spec correction 4)
src/world/blocks/fluidRules.ts            surfaceHeight: "same fluid or an occluder above" for sources (ceiling-full); occludesDown (§9.2)
src/mesh/greedy.ts boxes.ts               cutout and box faces kept beside listed fluid voxels of not-done offsets (D30, §4.2; Spec correction 7)
src/workers/protocol.ts worldJobs.ts taskHandler.ts   the MESH message's revealDone; the payload's reveal buffers (§4.1; Spec correction 4)
src/engine/workerPool.ts coordinator.ts   revealDone carried to the jobs (worldJobsOf's revealDoneOf); requestRemesh, the static remesh on the ordinary MESH lane (§4.5; Spec correction 4)
src/render/reveal.ts                      the reveal manager: clock, spring-column states, T0, writes, masks (§4.5, §5, §7)
src/render/renderer.ts frameState.ts      setReveal; FrameState.stepS, the clamped drawn-frame step (§4.5; Spec corrections 4, 6)
src/render/sectionRenderer.ts             writeRevealQuads; the column listeners' type (§4.3-§4.5; Spec correction 4)
src/render/regionBatch.ts regionMesh.ts regionGrid.ts   index writes per backend; a listener list for shown columns; RegionMesh's rowVisible reads the shown state (§4.3-§4.4)
src/render/materials/glsl/water.glsl.ts   Fancy's damped up-face normal (§9.4)
src/ui/settings.ts settingsPanel.ts       simDistance and its row (§8)
src/core/params/graphicsPresets.ts        GraphicsPreset.simDistance; Medium 6 (§8)
src/engine/renderDistance.ts              SIM_MIN 2 and effectiveSimDistance: the setting's range and its value at use, min(stored, RD) (§8)
src/ui/world/frameStep.ts worldPage.ts    the reveal clock; the masked fluid readers; open and new-world rules (§5, §7)
src/ui/world/editPath.ts                  an edit's markEdited to the manager, so edits finish the reveals they touch (§5.5; Spec correction 4: engine cannot import render)
src/player/walk.ts                        passes `occluderAbove` to `surfaceHeight` (§9.2); reads fluid through the reader it is handed (§7)
src/ui/world/bench.ts                     the LR leg and `&sim=rd` (§13.4)
test/harness/refs.ts                      referenceReveal, the replay reference, sharing referenceSettle's phase 1 (§13.1)
test/harness/cache.ts                     the region cache dumps and checks REC_REVEAL (REGION_CACHE_FORMAT 6) (§3.5)
test/harness/water.ts riverMouth.ts       R5's counts with ceiling-full; the river-mouth prescan and tightened predicate (§9, §10)
test/harness/caveRegionWorker.ts benchFiles.ts   F4's caves parts beside the settle reference (§13.1); LR's figures for g1.metric.ts (§13.4)
test/metrics/caves.metric.ts render.metric.ts   F4's parts (§13.1)
test/tools/measureChrome.ts               Wayland: the pacing gate, assets/sp7b, the EGL offload; `--sim rd` (§1.3, §13.4)
vitest.config.ts test/harness/fileCost.ts the cost-ordered sequencer (§2)
.github/scripts/metricShards.mjs fastShards.mjs   region-params; terrain, caves-clipboard, surface and rest (persist among its files) (§2; at the exit, rulings R42's lever 344ac29)
```

## 1. The machine and the baselines after Ubuntu 26.04 (D27; the first tasks)

The machine moved from Ubuntu 24.04 with a GNOME Xorg session to 26.04.1 with Wayland on 2026-11-28 (the brief). Read-only on that date (recon-obligations §3.1): kernel 7.0.0-44-generic (unchanged), Node v24.21.0, `prime-select query` on-demand, NVIDIA 595.99.02, Chrome 158.0.8127.88 (SP7a's cells: 155.0.8059.39), Firefox 161.0, `free -m` total 15,197 MB with 11,572 available and `crashkernel` reserving 512 MB, AC online. Displays (Mutter, scale 1.0): eDP-1 1920 × 1080 at 240.001 Hz at (0, 0), **not primary**; HDMI-1 (no longer "HDMI-1-0") at 143.6 Hz at (1920, 0); XWayland's `xrandr` reports HDMI-1 as primary. In SP7a's Task 45 eDP-1 was primary in an X11 session (S7a:1347).

### 1.1 The machine checks (Task 2; read-only, recorded in Exit evidence)

In order, each recorded with its reading: the third-party apt sources (Chrome, NVIDIA) still present after the release upgrade; `free -m` ≥ 6,000 MB available and the kdump reservation; `/sys/class/power_supply/ADP1/online` = 1; `prime-select query` = on-demand; the displays and their rates (`gdbus` Mutter `GetCurrentState`); the 1-minute load below 1; and **the EC check**: a 16 s busy loop of 6 own threads, then 20, sampling `/sys/devices/system/cpu/cpu*/cpufreq/scaling_cur_freq` at 5, 10 and 14 s **while the threads are busy**, averaging the top-N cores, with the package temperature. A cap (20 threads near 1.3 GHz below 70 °C, or 6 threads falling to 1.6-1.8 GHz) stops the task and asks the user for an EC reset (the global notes' procedure). This first run on 26.04 re-establishes the healthy readings (24.04's: 20 threads 2.2-2.3 GHz at 62-64 °C, 6 threads 2.9-3.1 GHz at about 70 °C, 2026-11-24); a reading that differs without a cap's signs is recorded as the new healthy one, not treated as a cap. The check runs again before every gated bench run and every Chrome run in SP7b.

### 1.2 The Node bench (Task 3)

`test/baselines.json` ("date" 2026-11-27, 45 rows, ratios to `calibration.fmix32` within +30 %, `test/bench/gates.ts:176-184`, absolutes :371-397) depends on the CPU, scheduler, power profile and EC state, not the graphics stack. Each command runs as `flock .superpowers/sdd/heavy.lock systemd-run --user --scope -q -p MemoryMax=6G -p MemorySwapMax=512M …`, after the EC check and with `free -m` ≥ 6,000 MB:
1. one `npm run bench` against the 2026-11-27 baselines, recording the upgrade's drift per row (evidence, not a gate);
2. `npm run bench:record` (it refuses while an absolute gate fails, `test/bench/noise.bench.ts:1365-1381`);
3. gated `npm run bench` runs until 3 consecutive passes within 6 runs (SP7a's rulings R22 protocol, S7a's Task 27l step 4), else STOP to the user;
4. commit `test/baselines.json` (only `date`, `kernels` and `killRatio` change; the machine string is the same CPU). `density.corner`'s ×1.089 (S7a:1830) resets with it.

The absolute gates in force are unchanged: every gate of `absoluteGateFailures` (`test/bench/gates.ts:371-397`), among them P1 column p50 / p95 0.7 / 1.2 ms (p95 gated through p99), `terrain.real` 13 / 20 ms, `terrain.islands` 14.5 / 26.5, `aquifer.column` 1.0 / 2.5, `light.column` and `light.column.lava` 4 / 8, `mesh.section` 1.0 / 2.5, `session.commitMaxTree`, `relight.edit` 3 ms (a p95 gated through p99, `gates.ts:54-58`), `persist.flush` p99 2, `paste.max` 800, `paste.maxLit` 1,600 and the slices. SP7b's own changes to D and the mesher are judged against these post-upgrade numbers (§13.3).

### 1.3 `measureChrome` under Wayland (Task 4)

`npm run measure:chrome -- --route flight|bench|enter --gpu iris [--workers 4]` starts its own Chrome and profile and stops only those (`test/tools/measureChrome.ts:12-33`); it never touches the user's browsers. Four changes, each confirmed with `--probe-only` first:
- **The assets directory:** `ASSETS` (:72) → `docs/superpowers/specs/assets/sp7b`; `test/metrics/g1.metric.ts` gains `ASSETS_SP7B` and its `othersDir` entry (:236-252); `test/unit/benchFiles.test.ts` follows.
- **The window and the display.** Chrome 158 with `WAYLAND_DISPLAY` set runs as a native Wayland client, which cannot position its window, so CDP `Browser.setWindowBounds`' left and top (`placeWindow`, :321-336) are ignored and `windowProblem`'s "(0, 0) is the panel eDP-1" rule (:256-264) would pass vacuously while the window may open on HDMI-1 at 143.6 Hz. The tool's gate becomes the frame pacing itself: it refuses a run whose measured display interval is not 4.165 ms ± 0.05 (240 Hz; ≈ 6.9 ms means HDMI-1), which is the protocol's real proof today (S7a:434). The user is asked, at the task, to make eDP-1 the primary display or to disconnect HDMI-1 while measuring (the user's action; the agent never changes the display configuration). `test/unit/measureChrome.test.ts` covers the new gate. Running Chrome on XWayland (`--ozone-platform=x11`) is the fallback if native Wayland pacing proves unstable, recorded in Exit evidence.
- **The RTX offload.** `NV_OFFLOAD` (:183) already sets `__NV_PRIME_RENDER_OFFLOAD=1` beside `__GLX_VENDOR_LIBRARY_NAME=nvidia` and `__VK_LAYER_NV_optimus=NVIDIA_only`; `__GLX_VENDOR_LIBRARY_NAME` is GLX-only and native-Wayland Chrome uses EGL, so the only Wayland change is `__EGL_VENDOR_LIBRARY_FILENAMES` (NVIDIA's EGL vendor JSON), added only if the RTX `--probe-only` run shows `gpuMatches` (:177-180) failing without it (Spec correction 1 of the plan). `gpuMatches` stays the gate; the ANGLE Vulkan reason (:215-218, written for X11's `eglInitialize` failure) is re-read under EGL. RTX cells are not gated in SP7b (§13.4).
- **The conditions text:** "the seat0 x11 session `LockedHint=no`" and "HDMI-1-0" become the Wayland session and "HDMI-1" in the comments and the protocol. Scale is 1.0, so `viewportProblem` (:242-245) holds unchanged.

uiSmoke (`test/tools/uiSmoke.ts`, SwiftShader) and `mapLatency` are re-run once as a sanity check (Chrome 158); goldens are re-run, never re-recorded (Bun 68/68; `?selftest=1` in Chrome by the smoke).

### 1.4 The OS baseline cells (Task 5)

Every Iris Chrome route (`flight`, `bench`, `bench --workers 4`, `enter`) is measured on **f267c5f** under the new OS into `assets/sp7b/os-f267c5f/`, under §13.4's conditions. These cells separate the OS's effect from SP7b's, so that a G1 cell that moves on SP7b's code can be attributed (SP7a's D36 precedent: every cell re-measured). The brief requires the Firefox cells too (brief:7-9): the user is asked, at this task, for one Firefox bench run on production, which serves f267c5f until SP7b merges, saved as `assets/sp7b/os-f267c5f/bench-iris-firefox.json` (SP7a's protocol: the user's download, compared byte for byte, S7a:1406); the user runs Firefox on SP7b's code again at the production check (§13.6).

**An OS cell already over its gate.** If any f267c5f cell (Chrome or Firefox, under §13.4's conditions with the EC check) already fails its G1 gate on the new OS, the work stops before any SP7b code is measured and goes to the user, with the options: a re-record after an EC or display investigation, or a ruling on that cell. No gate is loosened without the user. Otherwise the OS cells gate nothing themselves, and every SP7b cell is judged against its gate and against its OS cell (§19).

## 2. The CI work item (D26; at SP7b's start)

**The owed item** (S7a:475, M:1993; SP7a's rulings R29): back to 6 min 0 s on cold runs: "split metrics-quick (rest)'s `params.metric.ts` and `noise.metric.ts`, and metrics-fast (terrain-caves), across jobs, with a fold to keep 20 jobs; no sample reductions", no gate loosened. **Today** (recon-obligations §2.1): cold walls 7:28, 6:28, 6:30 and main's merge run 5:58; the jobs past the line were `metrics-quick (rest)` 5:46 / 5:38, `metrics-fast (terrain-caves)` 5:53 and `metrics-fast (rest)` 7:08 (5:37 on the merge run). A 6:00 wall needs every metrics-quick job ≤ about 5:20 (vitest ≤ about 295 s; `metrics-merge` runs after them) and every other job ≤ about 5:38 (recon-obligations §2.2's arithmetic). `check` (5:27-5:35), `unit (liveness)` (5:18-5:22) and `unit (heavy-b)` (5:18-5:23) sit at the line, and the work item touches none of them.

**A cause the item's wording misses** (recon-obligations §2.3, measured from the logs): with no results cache in CI, vitest 5.0.2's sequencer starts "unknown first, larger files first" on `cpus − 1` = 3 workers; `params.metric.ts` (51 lines, the single-threaded U2 over every leaf, 132-257 s, tier-independent) is the second-smallest metric file, so it starts after the bigger files free a worker: about 64 s late in quick rest #3, about 172 s late in fast rest #1. That, more than file sizes, made fast rest's 7:08.

**The plan** (each step measured, nothing sampled less, no gate moved):
1. **Quick: `params.metric.ts` out of `rest`, folded with `region`** into a shard `region-params` (no env; region v177-226, U2 136-257 s, on 3 workers they start together): estimate v 226-295 s, job 4:10-5:20, marginal, so measured. If it measures past 5:20 (region's 3 workers and U2's thread contending for the runner's 4 CPUs), U2 moves instead to the quick shard with the most measured headroom other than `rest`, keeping 11 quick jobs and params apart from noise; no sample is cut. `rest` keeps `noise.metric.ts` (now in its first wave) with biomes, blocks, presets, relief and water: v 130-235 s. params and noise are then in different jobs, as ruled. Quick stays at 11 jobs.
2. **Fast: `terrain-caves` → `terrain` and `caves`**, folded `surface` + `persist` → `surface-persist` (surface, persist, clipboard; estimate 220-300 s, job 4:00-5:20). Fast stays at 4 jobs; the total stays 20. The cache step's `matrix.shard != 'surface'` condition (`.github/workflows/ci.yml:129`) then lets the folded shard cache (harmless). (As it went: on the reveal code `surface-persist` bound most push runs at 6:12-6:41, so at the exit the rulings R42 lever, 344ac29, ran `surface` alone, moved `persist.metric.ts` into the catch-all `rest` and `clipboard.metric.ts` beside `caves` as `caves-clipboard`, fast still 4 jobs and the total 20, and the cache step skips `surface` again; Exit evidence, "CI at the exit (Task 38)".)
3. **A cost-ordered sequencer** (lever S): `vitest.config.ts`' `test.sequence.sequencer` becomes a `BaseSequencer` subclass that starts files by a committed cost table (`test/harness/fileCost.ts`, keyed `project:file`, from the measured logs) longest first, falling back to today's order for files not in it. With U2 on its own worker from t = 0: quick rest about 136-257 s, fast rest about 144-258 s (estimates). It changes no shard, no sample and no gate. (Caching vitest's results directory in CI would do the same only after a first run per key, so the committed table is taken.)

**Expected cold wall** after 1-3: about 5:30-6:00 on slow runners, 5:00-5:20 on fast ones, bound by `check` (**estimate**). **Measure:** a push run plus two cold re-runs after deleting this branch's `regions-*` caches for the current key (S7a:1735), every job table recorded. **If missed, in order:** integration out of `check` into its own job, with a fold to keep 20; `livenessSp7a.test.ts` split by leaf group across the unit shards (SP6b's pattern, `.github/scripts/unitShards.mjs:26-31`); then the user. Gating U2 on quick and full only (`tiers: ['quick','full']`) would save 132-240 s of fast rest but is a LOOSEN (`test/harness/lock.ts:64-71`): offered to the user only if the levers above miss. (As it went, the user took it first, before those levers, the plan's rulings R15: Task 7's third cold run missed at 6:12 on fast `rest`, which was fast's U2 alone, an exact duplicate of quick's; then the `livenessSp7a.test.ts` split, and integration out of `check` was not needed; Exit evidence, Task 8.) **Tests and comments** with the change: `test/unit/shards.test.ts` (:43-44, :63-121, :151-172 including the literal `'terrain-caves'` at :153), the comments in `.github/scripts/metricShards.mjs:16-96` and `fastShards.mjs:15-34`. The master's §1 `ci.yml` line names no shard (M:68), so it does not change.

## 3. The arrival tick (D1, D2, D16-D19)

### 3.1 What animates and what never does

- **Animated:** the voxels a spring's flow adds, that is the voxels that hold fluid in the settled world and none after the settle's phase 1 (§3.3): the falls and spills of water springs in mountain faces, of island-edge springs, and of lava springs in the abyss (all three kinds, S7a §3), and water a spring's stream brings into the abyss (S7a:245).
- **Never animated** (the spills: the user's decision, Q2): every proto fluid voxel (the sea, rivers, lakes, sky-open water, aquifer water and lava, flooded caves, the bottom lava at `aquifer.lavaLevel`, and the spring's own source voxel, which shows from the start as the notch in the rock face); everything the settle derives from them (the coast's and lakes' spills, v0 walls flowing over a step, cave waterfalls out of flooded cells, coastFancy's rims), unless D31's stretch lands (below); a standing voxel whose level a spring's flow improves (it shows its final height from the start); a water/lava contact unless its lava is spring flow (§3.2).
- **The stretch, if it lands** (D31; the user's request after the approval, without commitment: "Vale, intentaremos que también se animen las cascadas de lagos y cuevas. De momento sin compromiso"):
  - **Also animated:** the falls spilled by lakes and by aquifer-flooded caves, that is, the flowing and falling voxels phase 1 derives from a lake's or a flooded cave's edge. Lava spilled by aquifer lava or the bottom lava is animated likewise if it falls out of the same pass.
  - **Still never animated:** standing water itself (every proto fluid voxel, and the sources the rules make in phase 1), and the spills of the sea and rivers (the coast's ramps, coastFancy's rims).
  - **If it is dropped,** the two lists above stand as written, and the spills go to SP7c or SP11 as a note (§17).

### 3.2 The definition

- **States** are the settle's: per voxel and fluid type a value code (source 0, falling 1, flowing k as 1 + k) and a horizontal distance (`settle.ts:8-14`, :185-188). The offers are `ruleOffers` unchanged: the fall at `dist` unchanged (`fluidRules.ts:273-275`), spreads at dist + 1 toward the nearest drop with nothing spreading at the cap (:276-291), new water sources at dist + 1 (:293-303). Every read is the proto's, so an offer depends only on static proto data and the voxel's own state (recon-reveal §1.1).
- **Spring columns:** a spring column is the column holding a spring (two springs in one column share it). Every state carries its spring column, and dominance applies only between states of the same spring column, so each spring column's flow is computed as if it were alone. Since every offer depends on one state and the proto (`ruleOffers`), the union of the per-column fixed points is the joint one, and the least per-column arrival equals the joint arrival from simultaneous starts.
- **Rounds:** round 0 holds every spring seed of the window (§3.4) as (source, 0), tagged with its spring column. Round r + 1 applies `ruleOffers` to every state accepted in round r. An offer (u, c, d) of spring column s is accepted when d is below the least distance over codes ≤ c among the states of spring column s at u accepted in rounds ≤ r + 1 (the settle's acceptance, `settle.ts:416-421`, restricted to one spring column's states and to earlier-or-equal rounds); rounds are double-buffered, so a state improved during a round is processed in the next, never early.
- **The arrival hop** h_s(v) is the first round in which a state of spring column s is accepted at v; the voxel's entry stores h(v) = the least h_s(v) and its spring column, ties going to the spring column with the lowest world key (cz, then cx), which does not depend on the window or on processing order. Two spring columns that both reach a voxel are **linked**, and each column's table records the links among its 3 × 3's spring columns (§3.5); linked spring columns start together (§5.2), which makes the stored joint hop exact for each of them. Water and lava run separately, each treating the other type's proto fluid as `block` (`fluidRules.ts:8-9`, :131-134), as the settle does.
- **Ticks:** water 5·h, lava 30·h at 20 TPS (M:1209): 0.25 s and 1.5 s per hop. A fall costs one hop per block, horizontal steps one hop each.
- **Bounds:** h ≤ the vertical drop + the horizontal distance; the drop ≤ 383, the horizontal distance ≤ the cap (12 water, 14 lava, `fluidRules.ts:288`), so **h < 512** (9 bits; 10 stored). The longest water reveal is under 128 s, the longest lava reveal under 768 s.
- **Why it is exact and order-free:** a state dominated by an earlier-or-equal-round state of the same spring column adds no earlier arrival, because offers are monotone in (code, distance), and same-round acceptance order changes no round number (recon-reveal §1.2). The tie-break is by world key, never by processing order. Standing states are ignored: a spring-derived state dominated by a standing state continues only to voxels the standing continuation reaches, which are standing and get no spring entry (recon-reveal §1.3; spill entries are D31's stretch only). So h does not depend on processing order, and the replay reference (§13.1) checks it against an independent synchronous replay from the settled standing water.
- **Contacts:** a voxel both types reach takes lava with `unsettled` (the merge, `settle.ts:474`); it is animated at the lava's arrival if the lava there is spring flow, else static.

### 3.3 Where it is computed: D, with a two-phase settle

- **The two phases** (D17), in `settleWindow` (`settle.ts:437-488`), per type: phase 1 runs `fixedPoint` (:352-427) with the spring seeds withheld (a withheld spring voxel can be touched as (source, 0) but never pushed, since nothing beats distance 0 at code 0); phase 2 pushes them and continues to convergence. The final bytes equal today's because the least fixed point does not depend on order (`settle.ts:20-21`); `DT1.settleReference`, `DT1.settleIsolated` (S7a:1876) and the golden `sp7a.region.D.water` (`test/unit/goldens.sp7a.test.ts:128-161`) stay as they are and are re-asserted.
- **The BFS** (§3.2) runs only when the window holds a spring seed within the cap of K (seeds farther than 12 / 14 from the box are skipped, as the settle skips them, :367-369), over the same 48 × 48 3 × 3 proto window D already reads (`src/gen/pipeline/decorateStage.ts:274-315`). Entries are kept for K's phase-2-only voxels (D31's stretch, if it lands, adds spill entries from phase 1; §3.1, D31).
- **Step 2b of D**, after the settle's writes and before the diff overlay (step 5, :359-369), so the table never sees edits: it is computed from the proto only, and it is identical for a column re-D'd after a free, after proto retention or after a reload.
- **Window independence:** every derivation reaching K starts within the cap of K and its searches read at most 4 further (S7a:244's radius), so K's table from its own window equals a wide window's (`F4.isolated`, §13.1).
- **Cost (estimate, measured by the bench rows' task, §13.3):** most windows hold no spring and pay only the predicate on seeds D already enumerates; a window rarely holds more than two spring columns, and each spring column's BFS covers only its own flow; a spring flow is about 10 + 28 voxels per fall and spill (S7a:403), a few hundred for long falls with pools. `decorate.column` is re-recorded (§13.3).

### 3.4 Finding the springs (D18)

The predicate runs on the 3 × 3 proto over D's proto source seeds (every spring is a seed, since its outlet is dry): an AIR voxel with cave byte 0 holding `WATER_SOURCE` or `LAVA_SOURCE`, solid above and below, exactly three horizontal sides solid and the fourth (the outlet) passable and dry. It matches every kind T places (`springs.ts:337-353`); aquifer lava is tagged, so untagged lava is always a spring. **Misses:** two adjacent springs ("two-faced", under 1 per 10 km², S7a:215) fail the shape and their flow shows complete (counted by the existing recorded `A5.adjacentSprings`, `test/metrics/caves.metric.ts:866`; F4 adds no count of its own). **False hits:** an untagged one-voxel notch of sky-open water at a quarter-lattice boundary, whose water really flows, would be withheld in phase 1, so its standing spill would animate and fail `F4.standingAnimated`. `F4.springMisses` and `F4.springFalseHits` (§13.1) compare the hits with T's springs (`terrainSpringsDebug`) on the caves regions, both gated at 0. The F4 task measures them first; a false hit on any region switches D18 to its alternative (T's spring list in aux B's free tail), with the stage-version question answered in that task against `src/core/stage/registry.ts`.

### 3.5 Storage and transport; `GENERATOR_VERSION` unchanged (D19)

- **The entry:** a u32 per spring-flow voxel of the column: bits 0-16 the column voxel index ((y + 64)·256 + z·16 + x; 98,304 voxels), bits 17-26 the hop, bits 27-30 the spring's column offset in the 3 × 3 ((dx + 1) + 3·(dz + 1), 0-8); bit 31 is left 0 (D31's stretch would use it to mark spill entries). The type comes from the voxel's own fluid byte. A spring lies within the cap (≤ 14 < 16 blocks) of every voxel of its flow, so it is always in the voxel column's 3 × 3.
- **The slot:** a byte-pool slot (4,096 B, `src/world/store/pool.ts:22`): a 3-word header, then up to 1,021 entries sorted by index (12 + 1,021 × 4 = 4,096 B). Header word 0: the count in bits 0-15, bit 16 "truncated". Words 1-2: the links, a 36-bit mask of unordered pairs (i < j) of 3 × 3 offsets whose spring columns both reach a voxel of this column (§3.2); two linked spring columns each reach such a voxel within the cap, so both lie in this column's 3 × 3. A column with more than 1,021 entries marks itself truncated and its flow shows complete, in code; `F4.truncatedColumns` is gated at 0 on the regions, and a miss goes to the controller, with chained slots as the lever. Columns with no entry hold no slot (most columns).
- **The record:** int 14 becomes `REC_REVEAL` (the slot, or −1), published with D's status as the descriptors are, retained and freed with the column (`freeColumn`) as aux slots are. `clearRecord` (`src/world/store/columnTable.ts:139-150`) sets it to −1 with aux A and aux B, so a fresh record never reads 0 (byte slot 0) as a table. D releases a reveal slot it already holds when it reruns on a live record (the `regenerating` path after an `apply`, `src/engine/coordinator.ts`, and retries). `columnTable.ts:9-10`'s layout comment and master §2.3's record line say so.
- **The test region cache** (`test/harness/cache.ts`) dumps record ints but rebuilds only aux A and aux B (:441-448) and checks only three ints (:491-493). `REGION_CACHE_FORMAT` goes 5 → 6: the reveal slot is dumped after aux B when int 14 ≥ 0 and restored into a fresh slot, and `REC_REVEAL`'s presence joins the rebuild check, so a cache hit (CI's `regions-*` caches) never hands the mesh parts a missing or foreign table. A unit test round-trips a dump with a spring column.
- **Memory (estimate):** a long fall's column holds 100-600 entries; with about 6 springs in view in mountain country at RD 12 (S7a:21), at most about 54 columns × 4 KB = 216 KB of slots.
- **To the renderer:** the mesh job reads K's and its 8 neighbours' tables from the shared store (the neighbours' for the padded border, §4.2) and puts its reveal lists in the payload (§4.1); the main thread holds only what the payload carries.
- **Not hashed, and pinned so:** no golden reads the table, and no key is added (`test/goldens.json` keeps its 68 keys); no generated voxel changes, so **`GENERATOR_VERSION` stays 10** and the decorate stage's version is unchanged (its generated output is unchanged; the plan confirms against `src/core/stage/registry.ts` and U4's `checkRegistry`). Pinned three ways: an arch rule on direct imports (`src/metrics/**` and every golden builder may not import `gen/fluids/reveal.ts` directly; the path through D, `src/metrics/sp7aGoldens.ts` → `metrics/region.ts` → D, imports it by design); `test/unit/revealTable.test.ts` asserting `GENERATOR_VERSION === 10`, the 68 keys, and that `sp7a.region.D.water`'s digest is unchanged when every `REC_REVEAL` of its region is set to −1 before hashing (no golden reads the table); and the governance check, which already refuses a golden change without a version bump (`test/harness/governance.ts:46-52`). The table's own determinism is gated by F4's parts (§13.1), not by a golden.

## 4. The reveal in the mesh and on the GPU (D9, D20, D21)

### 4.1 Reveal keys and the payload's reveal lists

- **The MESH request** gains `revealDone`, a 9-bit mask of the 3 × 3 offsets whose spring column is done (§5.1); the page fills it from the reveal manager when the coordinator issues the job. Where no manager exists (the harness, the Node bench, R5), the mask is all-done.
- **Reveal keys:** for each table entry whose spring offset is not done, every quad of that voxel gets a reveal key in merge key C: (offset, hop). Water's `kc` (`src/mesh/fluid.ts:315`) carries it in bits ≥ 13 and lava's (0 today) carries it outright; `fluidWords` masks `kc & 0x3FF` (:384), so no key bit reaches a vertex. An animated quad therefore never merges with a static quad or with another arrival; a falling column's side faces become one quad per block per side (about 400 quads for a 100-block fall). Entries whose voxel no longer holds fluid (a diff changed it) emit nothing. The quad index q is recorded at emit time as the row's index count / 6 minus the row's start, so lava's quads in the opaque pass count the terrain quads the builder appended to the same row before the fluid mesher (`builder.ts:94-112`).
- **The payload** (`src/mesh/column.ts:52-71`) gains:
  - `reveal: Uint32Array`, two u32 per listed quad: (row index << 16 | quad index in the row), then (show << 16 | hide), each a u16 of (offset << 12 | hop), with 0xFFFF meaning "always" (show) or "never" (hide). The builder writes 6 consecutive indices per quad (`src/mesh/builder.ts:94-112`), so quad q of a row lives at `indexStart + 6q`. Listed per row, sorted by (show offset, show hop), with a second per-row order (a u16 permutation) sorted by (hide offset, hide hop) for the hide events.
  - `revealVoxels: Uint32Array`: K's table entries for the not-done offsets (§7's masks).
  - `revealMax: Uint16Array(18)`: per offset, the largest water hop and the largest lava hop listed.
  - `revealLinks`: K's table's link mask (§3.5), for the manager's linked sets (§5.2).
- **R7 unchanged.** The column's rows are revealed atomically as today (`src/render/regionGrid.ts:246-259`); R7's probe reads reveal state, not indices, and excludes fluid remeshes (M:1576): RegionBatch's `rowVisible` reads the instance's visibility (`regionBatch.ts:514`), and RegionMesh's (`regionMesh.ts:702`) reads its span's shown state, the flag the reveal frame sets and a hide clears (the plan's Spec correction 8: until SP7b it read the indices, so a held row whose every quad is listed and hidden, a section holding only an unseen or unarrived fall, would have read as not drawn and its column as partial). A fluid reveal inside a revealed row is not a partial column, and §16 item 11 says so in R7's row.

### 4.2 Front caps (D9)

Same-fluid faces are culled (`fluid.ts:304`), so an arrived voxel's face toward a same-fluid neighbour not yet arrived is missing from the mesh, and so is a standing pool's top under a fall that has not landed. For every pair of adjacent same-fluid voxels (u, t) whose reveal keys differ, where t is listed (a standing voxel's key is "always"):
- **Which pairs:** with the same spring offset, a cap only where u's hop is less than t's; with different offsets, a cap in each direction, since their order depends on two start times the mesher does not know (§5.2). The manager shows a cap while show ≤ now < hide (§4.5), so a cap whose hide comes no later than its show never shows.
- **The face:** u's face toward t as it would be against a dry neighbour (a side from u's bottom to its two corner heights, a top at its corners, a full down face), listed with show = u's key and hide = t's key. Where u also has a strip toward t (u drawn full, t lower: `fluid.ts:318-319`, `stripOf` :203-221), the cap is only the part the strip does not cover, from u's bottom up to the strip's bottom vertices; the strip itself stays unconditional. Without this, the strip and the cap would be coplanar for t's whole hidden period (z-fighting on lava, double blending on water). Such a strip exists only beside a voxel drawn full by falling with no same fluid above: a corner beside a voxel with the same fluid above is full, so a spring outlet under ceiling-full (§9.2) and a fall's landing carry no strip toward their lower neighbour, only a full-height cap (corrected with the caps, the plan's rulings P21). `F4.capOverlap` gates that no two listed quads that can be visible at once overlap coplanar (§13.1).
- **Unmerged:** caps are emitted 1 × 1, like sloped tops (`fluid.ts:332-336`), never through the merge masks, so their (show, hide) pair needs no room in key C and a cap never merges with an ordinary face.
The neighbours' keys across the column border come from their tables (§3.5). **Count (estimate):** one per falling voxel, up to 4 per pool voxel, a few per landing. Corners are computed from the final neighbours (`fluid.ts:14-23`), so a leading voxel's top slopes toward the next one; accepted. Once every reveal of the row has ended its caps are degenerate triangles, until the static remesh that follows the reveal (§4.5) emits none.

**Cutout faces beside a hidden flow** (D30; builder check 6, the controller's call (ii), accepted by the user with "Ok a todo"):
- **The problem.** The cutout pass culls a CUTOUT block's face (leaves, glass, and the like) toward any WATER or LAVA voxel (`src/mesh/greedy.ts:179-182`), and `meshBoxes` culls a box state's boundary face (a torch, a ladder) toward one the same way (`src/mesh/boxes.ts:83-84`). The final store holds the flow, so a leaf or glass face next to an unarrived fall or spill would be missing while the flow is hidden, and you would see into the block. Trees beside mountain falls and spills are common.
- **The rule.** In a reveal mesh, a CUTOUT face whose neighbour is a fluid voxel listed for a not-done offset is never culled against it.
  - "Listed" means listed in K's table or a neighbour's, the same tables the reveal keys and caps read (§3.5, §4.1).
  - The mesh job builds a bit mask over the padded window's voxels listed for not-done offsets (`MeshScratch.revealListed`, the voxels that hold fluid). Greedy's CUTOUT test and `meshBoxes`' boundary-face test skip their fluid clause where the bit is set, with the same mask (the plan's Spec correction 7: a box beside a hidden flow would show the same hole). The same-block rule for leaves and the glass/ice rule are unchanged.
  - The face is emitted as against air, unconditionally: it is neither listed nor hidden, so the payload, the manager and both backends are unchanged.
- **What you see.** The face shows while the flow is hidden. Once the flow arrives, it shows behind the translucent water, as a leaf or a pane inside water does. The static remesh after the reveal (§4.5) culls it as today.
- **A known gap** (the plan's rulings R19 item (c)): a face that column K keeps toward a flow listed by a **neighbour** column survives that set's static remesh, because K's payload lists no quad of that set, so the manager never queues K; it stays until K is remeshed for another reason. No generated world places a cutout block beside a spring flow today (cutout content is SP8a's and SP8b's), so the fix goes with that content (§17): K's record references the neighbour sets its kept faces face, so the manager queues K when they are done.
- **Static meshes are unchanged:** every offset done means no bit set, and R1 stays 0 / 0.
- **Effect on triangles** (estimate, recorded by F4's `cutoutKept`, §13.1): a few faces per tree or pane beside a flow, in reveal meshes only, and gone at the static remesh. This is small beside the caps and the unmerged fall sides that `revealQuadRatio` already records.
- **Tested** by a mesher unit test (§13.5):
  - a leaf and a glass block beside a listed voxel of a not-done offset keep their faces, inside the column and across its border;
  - with the offset done, both faces are culled as today;
  - an unlisted fluid neighbour still culls;
  - a box state likewise.
- **F4's `endFaces`** (R1's `hiddenEmitted` on the revealing mesh) counts these faces in `cutoutKept` instead of as hidden faces emitted.

### 4.3 RegionBatch

- **The hidden state** of a quad, on both backends, is six copies of a vertex inside its own row's range: the row's rebased first vertex. It is never a literal 0, because every structural operation rebases a shown range's indices by adding the vertex move (three's `optimize`, `BatchedMesh.js:918-922`; RegionMesh's compaction, `regionMesh.ts:478`), and a literal 0 plus a negative move wraps in the `Uint32Array` to an index far past the arena; Firefox, which validates indexed fetch, would then skip the draw of a whole region and pass.
- **Upload:** before the row's geometry is added (`regionBatch.ts:12-24`), the listed quads' 6 indices are copied into the manager's store and set to 0 in the payload's index array. `setGeometryAt` rebases every index by the geometry's vertex start (`vertexStart + srcIndex.getX(i)`, `BatchedMesh.js:768-792`, :779), so a payload 0 is stored as `vertexStart`, the hidden state. The payload's index array is the mesh job's own transfer; RegionMesh's `reveal` and `swap` read it after upload (`regionMesh.ts:616`), which is what turns its zeros into the hidden state there too, and the harness and the edit probe mesh with every offset done, so they read no zeros. If any payload buffer is found to be pooled or shared, the backend copies instead of mutating.
- **Write:** at a quad's time, the manager writes its 6 original indices rebased by `getGeometryRangeAt(geometryId).vertexStart` into the batch's own index attribute at `indexStart + 6q` of the row's current range, and a hide writes six copies of `vertexStart`; one `addUpdateRange` per contiguous run, coalesced per batch per frame, and `needsUpdate`. The range is re-resolved at every write, since `optimize` moves ranges (`regionBatch.ts:26-35`); growth (`setGeometrySize`) and `optimize` copy the batch's current arrays, so written and hidden indices persist (`optimize` shifts a geometry's indices only when its `indexStart` moves, :911-926). **Spike first** (the RegionBatch task's first step): pin on three r186 that `optimize` and growth carry index writes, and assert max(index) < the vertex count after every structural operation and every reveal write; a failure goes to the controller before the backend is built.
- **Swap and removal:** a replacement row (SP4c spec §5.2) gets its own listed quads at upload, with the quads already due written at once; a removed row drops its entries. Cave culling's draw-list filter (`cullDrawList`, :92-117) and the translucent sort are untouched.

### 4.4 RegionMesh

- The span's indices stay literal zero until the column's reveal frame (`regionMesh.ts:20-22`), which is safe because compaction rebases only shown spans (`regionMesh.ts:478`). The reveal frame's writer lays a pass's rows out one after another from `s.v0` and rebases each row by its own first vertex (`regionMesh.ts:612-617`, `v += rows[o + 3]`); it writes each listed quad in its state at that moment (§4.5), the hidden state being six copies of that row's first vertex, never 0.
- The manager writes only shown spans; before a span is shown its pending states are applied by the reveal frame's writer. A later write rebases the 6 originals by the **row's** first vertex in the span (s.v0 plus the vertex counts of the pass's earlier rows), never by s.v0 alone, which would point the second and later rows' quads at the wrong vertices.
- Compaction (in place) and growth (a new geometry) copy the arena's current arrays, and compaction's rebase keeps hidden quads in range, so the state persists; the manager re-resolves the span's offsets through the backend at each write. Unit tests on both backends compact or `optimize` a span or geometry downward while it holds hidden and cap-hidden quads, and assert max(index) < the vertex count after every structural operation and every reveal write. A swap writes the new spans' indices through the same filter. `remove` zeroes the span; the manager drops the column. Every write is `addUpdateRange` plus `needsUpdate`, and the hidden-arena cap `HIDDEN_RANGES_MAX` applies unchanged. A reveal writes no draw range (`applyDrawRange` stays the only writer).

### 4.5 The reveal manager (D22)

`src/render/reveal.ts`, backend-neutral; each backend implements `writeQuads(column, row, quads, original | hidden)`. It subscribes to the staging's upload, swap, removal and shown-column events through a listener list added to `regionGrid.ts` (`onColumnRevealed` stays the bench's and the edit probe's single consumer, `regionGrid.ts:271`). Per frame, in the renderer's step before three's render (beside `sortTranslucent`):
- advance its clock by the drawn frame's clamped step, `FrameState.stepS` = min(dt / 1000, 0.25 s), dt the frame clock's rendered delta (unwrapped f64; a hidden page draws no frame, so the clock pauses, and the first frame back advances it by at most 0.25 s; under an FPS cap it advances per drawn frame; D22, the plan's Spec correction 6);
- run §5.2's start test over the unseen linked sets referenced by shown columns;
- for each revealing spring column, the current hop h* = ⌊(clock − T0) · 20 / rate⌋ (rate 5 water, 30 lava; T0 its linked set's), and for each row listing quads of that offset, write the quads whose show key or hide key lies in (the last h*, h*]: a pointer walk over each of the row's two orders, O(quads changed); the walks write at most 512 quads a frame, the shown columns nearest the camera's first (re-sorted when the camera crosses a column border), a quad's 6 indices together, and past the cap they stop where they are and carry on over the following frames (§11's lever 30b, built in a283b00, the plan's rulings R31: `reveal.frame`'s worst case wrote 32,000 quads in one step without it), so `fluidAt` (§7), which reads the clock, can lead the drawn quads by those frames;
- mark done every linked set whose clock passed T0 + its members' largest listed arrival + one step (§5.1), and queue the static remesh below.
**State at "now", not by transitions.** Whenever a row's listed quads are first written (an upload, a swap, RegionMesh's reveal frame, a payload that arrives after some of its times have passed through generation lag), each quad is written in its state at that moment: visible iff show ≤ now < hide, a key of an unseen offset counting as never come. Transitions then follow by the pointer walks.
**The static remesh after done** (accepted by the user, Q1). When a linked set is done, the manager queues one remesh of every shown column whose payload lists quads of its members, with those offsets done, so the static mesh (merged, no caps; what R5 and `mesh.section` gate) replaces the reveal mesh. At most one column is requested per frame (all of them in the one frame after an open disc, §5.3; amended by SP8a), on the ordinary MESH lane, never the edit lane (`EDIT_MESH_PRIORITY` −1000, `src/engine/workerPool.ts:415`). It swaps in like any remesh, atomically per column (R7 excludes it as a fluid remesh, §16 item 11). Measured in LR.
**Cost:** main-thread work at arrival steps (water 4 Hz, lava 0.67 Hz per revealing spring) and on the frames a capped walk carries over, 24 B uploaded per quad written with 32-bit indices (12 B in RegionBatch's 16-bit small batches; each backend counts the index array's `BYTES_PER_ELEMENT`, the plan's rulings P53, R33 item (3)); memory per revealing row about 38 B per listed quad (the 6 original indices, the 2-u32 entry, the hide order's u16 and a pointer), freed when its reveals end. Zero allocation per frame (`test/unit/zeroAlloc.test.ts`'s pattern). Measured by the bench row `reveal.frame` and the leg LR (§13.3, §13.4).

## 5. When a reveal starts, and when it never replays (D3-D5, D7)

### 5.1 States

Per spring column (the column holding the spring; two springs in one column share it), keyed by its world column (cx, cz) in a session `Map`: **unseen** (no entry: its listed quads stay hidden), **revealing** (T0 and the largest arrival listed in any payload received, in seconds), **done**. A column freed outside RD+5 (`src/engine/rings.ts:99-100`) and regenerated later recomputes the same table (§3.3), and the state, kept by the spring column's world key, carries on: a done spring's flow meshes static, a revealing one resumes at the clock's hop. A payload that arrives after its spring is done is shown complete. **Linked sets:** spring columns linked by any payload's `revealLinks` (§3.5) are joined in a union-find over world keys; a set shares one T0 and is done as a whole. **A terrain Apply** regenerates the world with new terrain and new springs, so it clears the map: the regenerated world reveals as a new world does (§5.3), and no old state hides a new spring's reveal or plays a new table at an old T0.

### 5.2 T0

A linked set of spring columns (a single spring column when nothing links it, §5.1) starts (T0 = the clock) at the first frame where:
- the world view is live (the loading screen has lifted);
- some member lies within the simulation disc of the camera's column, dx² + dz² ≤ (sim + 0.5)², the rings' metric (`rings.ts:1-7`), with sim the effective simulation distance (§8);
- for every member, every column of its 3 × 3 that lies in the MESH disc is shown (its rows revealed). A column whose payload has no non-empty row counts as shown once staged (a void or floating_islands sky column; the listener list reports it, and a unit test pins it). A column of the 3 × 3 outside the MESH disc is not drawn; if it is meshed later, its part of the flow appears at its hop's time from T0, complete if that time has passed.
Until T0 the flow is hidden (D3; Point 6 (a): beyond the simulation distance only the spring's notch shows). T0 per spring column (not per voxel column) keeps a flow continuous across column borders: a per-column start would stall a flow crossing from A to B by |T0_A − T0_B| (recon-reveal §4.2). T0 per linked set does the same where two springs' flows meet: the stored hop is the joint one from simultaneous starts (§3.2), so neither stream stops at the meeting point or meets water ahead of it. A link found after its set has started (a meeting column meshed late) joins the new member at the set's T0; two started sets that become linked take the earlier T0, so the later one's parts already due appear at once (rare). Flows that do not meet need no shared start: a cap between them is decided at each moment by both start times (§4.2).

### 5.3 Seen (D5; Point 5 (a))

The user chose Point 5 (a): the session map is the memory; plus **the open disc**: when a saved world with a saved pose (player not null) is opened (the worlds menu's open, or a reload of a saved world), every spring column referenced by a payload staged before the loading screen lifts (the render-distance disc, every column of which is meshed before the lift, `src/ui/world/worldPage.ts:29`, `firstFill`) is set done, with its linked set, and the next frame writes all their listed quads and asks for all their static remeshes, with no cap (amended by SP8a: behind the loading screen, so the falls are whole when its fade ends, however slow the frames); plus **edited columns**: a column with DiffStore entries (the coordinator knows from its read-through, `src/engine/coordinator.ts:400-428`) sets every spring column its payload references done. A **new world** (a world opened with no saved pose: one just created in the worlds menu, which then loads it in a new page, the review links', the bench's and `?flight`'s fresh worlds) has no open disc: its spawn's falls start together when the loading screen lifts. Nothing is saved (Point 5 (b), a per-world record, was not taken; §15.4).

### 5.4 Opening, teleporting, flying fast, the X-ray

- **Teleport and saved places** (`src/ui/world/teleport.ts:1-15`): no special rule; unseen springs at the destination start as their 3 × 3s show; seen ones are done.
- **Fast flight** (96 and 384 blocks/s, M:1711): the 6-chunk disc is about 13 chunks (208 blocks) across, so the camera crosses it in about 2.2 s at 96 blocks/s and 0.5 s at 384; reveals keep running behind the camera at the cost of their writes only; generation lag delays T0, since it waits for the 3 × 3 to show, so nothing starts before it can be seen.
- **The start screen** shows the loading backdrop, not a world (`src/ui/worldsMenu.ts:1-8`): nothing to reveal.
- **The X-ray:** while on, the terrain and water passes draw nothing (`regionBatch.ts:36-41`; `water.glsl.ts:33`), so reveals are invisible but their clocks run. X-ray walls carry the hollow's final fluid (`src/mesh/xray.ts:9-18`), so an unarrived flow already tints its walls: accepted.
- **The bench and the Chrome cells** use the defaults (`src/ui/world/flight.ts:12-14`): simulation distance 6, a fresh world, so the stream legs reveal whatever springs they cross. The reveal clock is the accumulated clamped frame step (§4.5), so which block of a fall is showing at a given moment of LR varies from run to run with the frame pacing; this is accepted, since G1 reads pacing, not reveal positions, and the same springs reveal over the same pose and heading in every run.

### 5.5 Edits (D7)

`markEdited(colKeys)` (`src/engine/coordinator.ts:331`, called at `src/ui/world/editPath.ts:154`) also tells the manager, which sets done every linked set referenced by the current payloads of those columns and of their 3 × 3 neighbours (so a glass or ice block placed beside a hidden flow, whose face toward fluid the edit's static remesh culls, `greedy.ts:179-182`, never leaves a hole; D30 keeps such faces only in reveal meshes), and writes all their listed quads (shows on, caps off) at most 512 quads per frame, nearest columns first; finished quads only become visible, so the order is free. The edit's remesh (`regionGrid.ts:261-266`) is requested with those offsets done, so it meshes static, and the rest follow by §4.5's static remesh. The table is unchanged (D does not rerun); a voxel a bucket fills is not in it and shows at once. In SP7c the sim continues from what is shown.

## 6. Light (D6; Point 4 (a))

L lights the final store and the mesh bakes 4 + 4 bits of light per vertex, so light is final during a reveal. Water has opacity 1 and stops the sky's fall (`light.ts:38-41`, :53-55): behind a fall that has not landed, a thin stripe reads one sky level darker. Lava emits 15 at every level (`light.ts:44-46`): the walls around an abyss lava fall glow for the whole reveal. Both are accepted: water's stripe by this spec, and lava's pre-glow by the user (Point 4 (a), "Ok a todo"), with the walls lit about 1-2.5 min (estimate) before the lava arrives. Accepting them costs nothing, keeps L's output equal to the generated world's (L1 and `DT1.light` unchanged), and needs no relight or remesh, which approach B was chosen to avoid. A shader dimming of block light inside an unarrived flow's box is not offered: it needs per-spring uniforms and is wrong near other emitters.

## 7. What the player touches during a reveal (D8)

The walk reads `fluidAt` (`src/player/walk.ts:207-211`), the eye's fog `eyeFluidAt` (`src/ui/world/frameStep.ts:28`) and aim `fluidAt` (:116), all from the final store. Each reads through a masked reader: if the voxel's column is in the manager's set of columns with listed voxels not yet arrived, a binary search of its `revealVoxels` (§4.1) decides, and a voxel whose spring is unseen or whose hop has not come reads as no fluid. Columns without an active reveal pay one `Map` lookup. The teleport's walk-snap reads `heightAt('motionBlocking')`, which counts the fall (`src/player/walk.ts:24-27`; the hand-off, `teleport.ts:15-18`): a snap onto an unrevealed fall's top lands you on it and you then fall through it, since the walk reads it as air; accepted (rare). Edits need no mask: an edit finishes the reveal (§5.5).

## 8. The simulation distance (D10)

- **The setting:** `WorldSettings.simDistance: number` (`src/ui/settings.ts:9-36`), default `MEDIUM.simDistance` = 6, normalised to an integer in [`SIM_MIN`, `RD_MAX`] = [2, 16] (a stored object without the field takes the default, with no migration, as SP7a's water tier, `settings.ts:66-82`). Stored in `localStorage` `wi.world.settings`, shared by every world of the browser, never in a save.
- **The effective value** is min(stored, effective RD), taken at use, so lowering and then raising the render distance restores the choice. RD is live in 4-16 (`src/engine/renderDistance.ts:9-10`); `SIM_MIN` 2 leaves a range (2-4) even at RD 4, and lets a slow machine keep reveals (and SP7c's sim) close; SP7c re-checks the minimum for the sim.
- **The row:** "Simulation distance" after "Render distance" in Settings › Graphics (`src/ui/settingsPanel.ts:63-81`, :165-212), offering `SIM_MIN` … the current RD, "Default (6)" (or "Default (RD)" when RD < 6), rebuilt when RD changes; live (the manager reads the effective value each frame; nothing restarts). The start screen's Settings shows it, clamped to the stored RD.
- **The preset:** `GraphicsPreset.simDistance` (`src/core/params/graphicsPresets.ts:15-32`), Medium 6; SP11 adds Low 4, High 8, Ultra 8 (M:1291), each clamped to RD, the user's setting overriding.
- **How far falls start** (Point 6 (a), the user's: Minecraft-like): a reveal starts only within the effective simulation distance (§5.2), so an unseen fall beyond it shows only its spring's notch. Raising the setting shows falls from farther away. The default stays 6.
- **Why ≤ RD is safe for SP7b:** the reveal starts only at shown columns and does no relight. For SP7c the master's "≤ RD−2" reason (the relight's 3 × 3 Published columns, M:1170) is re-argued at RD: a column inside sim ≤ RD is in the MESH set, its 3 × 3 in the L set (RD+1) and therefore Published (critic B8; `src/sim/edits.ts:334-353`).

## 9. The fluid surface (D11-D14, D25)

### 9.1 R5 (D25; Point 2 (a))

- **Definition** (S7a §6.5, S7a's D27; S7a:302): water quads on the top faces of surface voxels over the distinct surface top faces, Medium meshing, on named water regions (`test/harness/water.ts:1628-1680`; `test/metrics/render.metric.ts:46-50`, :131-136, :336-345); since SP7a's R27 item 3 the population counts a lowered top under an opaque block, the surfaces of aquifer-flooded caves under their ceilings (41.6 % of quick's counted tops, 70.3 % of its top quads, 98.5 % of them sources). Unchanged.
- **Read on the static mesh** (D21): the harness meshes with every spring done, the steady state you see once reveals end, since every column meshed during a reveal is remeshed static when it ends (§4.5). `F4.revealQuadRatio` records the revealing mesh's quads against the static's (§13.1).
- **Readings** (measured, S7a:302 reproduced by recon-surface §1.2): fast 0.7693, quick 0.5171, full 0.5605.
- **What the levers reach** (recon-surface §1.3, quick pooled; the model reads +3 % above the real mesher with the light key): L1 (§9.3) about 0.49; L2 (§9.2) about 0.27 real (model 0.299; fast about 0.46, full about 0.29); L2 + L1 about 0.26 real; plus `depth` out of the key 0.205; plus light out of the key 0.113 (fast 0.147); every occluded top culled plus every lever 0.1045. The cave-ceiling tops alone cannot go below 0.72 while drawn, and the open tops need `depth` and light out of the vertex word (bands were rejected for their colour step, rulings R26 item 1, S7a:301; merging unequal lights mis-lights a quad, Spec correction 16, S7a:300).
- **So** (Point 2 (a), the user's): SP7b takes L1 and L2, with no visible cost beyond D11. The R5 checkpoint task measures the three tiers after both, then:
  - sets the bound on quick and full to the measured reading rounded **up** to the next 0.05 (⌈reading / 0.05⌉ × 0.05); the row holds one `max` for both tiers (`tiers: ['quick', 'full']`), so it is the larger of the two rounded readings;
  - records fast without a bound;
  - moves `activeFrom` back to 'SP7b' (§15.1).
  The bound and the tier change are a LOOSEN the user approved in advance. The checkpoint stops for the user only if a quick or full reading is above 0.35. The 0.1 aim and the renderer lever go to SP11 (§17).

### 9.2 Ceiling-full (L2, D11)

- **Rule:** a water or lava **source** whose voxel above is PASS opaque with a full down face is drawn full: its top is culled exactly as a falling top is (`fluid.ts`' `topDrops` returns 0 for a voxel drawn full, so the occluder test culls its top, :338-339, :429-434), and its corner code is `CORNER_FULL` for its neighbours (`heightCode`, :290-294), as for "same fluid above". `stripOf`'s "drawn full" test (:318) and the same-fluid side gate (:440) count it (one `drawnFull` predicate: falling, the same fluid above or ceiling-full; the plan's rulings P31). A corner beside a voxel drawn full is full, so a lower open neighbour's top rises to the rock at their shared edge and no strip is drawn on either side of it (corrected with Task 22, the plan's rulings P21); that closes the slit SP7a's R27 item 3 fixed (71161d7) from the side it was seen. Lowered **flowing** tops under rock stay drawn, so a thin stream in a 1-high tunnel does not render as a full block.
- **One function:** in `fluidRules.ts`' `surfaceHeight(byte, sameAbove, occluderAbove)` (:84-86; `occludesDown`, :92, the occluder test the eye and the walk share) the condition becomes "the same fluid or, for a source, an occluder above", so the eye's fog test and the walk agree with the mesh (a change of at most 1/9 of a block). `surfaceHeight` feeds the mesher, the eye and the walk, not the settle (S7a:277), so no generated byte changes.
- **Lockstep:** R1's brute force (its corner rule and `ceilingFull`, `test/harness/refs.ts:174-189`, its occluder rule :224-227) and `surfaceTopWaterCounts`' `lowered` (`water.ts:1784-1786`); master §4.4's face rule and its pin, as 71161d7 moved them.
- **Effect** (measured model): R5 as §9.1; about −29.6k up quads (about 59k triangles) over quick's 472 R5 columns; 281 more sloped open tops on quick where the open surface rises to meet a stepped or overhanging ceiling. Judged in shots on both tiers (`floodedCeiling` at the spot of the slit 71161d7 fixed, and a spring notch, §13.6). Not a gate change (R5 counts what the mesher draws, as R27 item 3 set), but it shrinks R5's counted population (Point 2).
- **With the caps:** a spring's source is drawn full under ceiling-full. A corner beside a voxel drawn full is full, so the source has no strip toward the outlet voxel, only a full-height cap until the outlet arrives (§4.2; corrected with Task 22, the plan's rulings P21).

### 9.3 Coplanar sloped tops (L1, D12)

Before SP7b sloped tops were emitted one per voxel before `MERGE_SLICE`. L1 gives them (`fluid.ts`: the masks' sloped key bit, :493-497, and `mergeSloped`, :520) a merge key holding their 4 corner drops and a "sloped" flag, so `mergeSlice` merges identical drop tuples (L1a, which are necessarily along the zero-gradient axis, 91 % of the gain), and grows a rectangle further only while its corner grid stays affine with uniform light and equal `depth` (L1b). Each merge is exactly coplanar: no visual change on either tier. −9.8 % of sloped quads on quick (28,188 → 25,426), −10 % of the occluded population (measured model). `mesh.section` re-measured (§13.3).

### 9.4 Fancy's facets (M4, D13)

Fancy takes each sloped triangle's normal from `dFdx`/`dFdy` and varies Fresnel and alpha per facet (`src/render/materials/glsl/water.glsl.ts:93-99`), which makes a spill rim's steep triangles stand out (screenshot 2's light-blue triangle; recon-surface §4). On up faces (the word's `face` field), the normal becomes `normalize(mix(±up, n, k))` before the ripples and Fresnel, ±up the up axis on n's side (water is double-sided, so a top seen from below has n ≈ −up), with k a constant tuned in the shots at the user's two positions in the range 0.3-0.7: as built `FACET_K` 0.3 (`water.glsl.ts:96`, :109; Exit evidence, Task 24). Shader-only: no R5, triangle or vertex change; Fast is unchanged; the water program is one program with the tier uniform (S7a D28), so no relink.

### 9.5 coastFancy: the cause, corrected (D14; Point 3 (a))

M:1993 and S7a:531/1855/1861 say the coast's shape is "§6.1-§6.2's heights, corners and sloped tops". The recon read the voxels at both screenshots (recon-surface §2): the gaps are **dry voxels below the sea surface beside the sea** (`dryPitsBelowSea` reads 0.118 / 0.057 / 0.319 for default / presets / biomes on quick after settle, S7a:874), filled only at their edge by the settle's capped spill (D8 of S7a, S7a:85); the slivers are those rims' sloped tops, which the mesher draws by its rules (R1 0 / 0). The amendment (§16 item 18) corrects the text. No mesher-only fix fills a dry voxel: a corner counting solids at full height makes every shore source sloped and raises R5 (R5_COAST's open tops 0.099 → about 0.2); a dry neighbour counted as solid turns the slivers into 7/9-tall water walls, the look the user disliked at wallFront5 (recon-surface §2.3, M1-M3). SP7b gives D13 and L1 at the coast. The fill goes to SP7d, with its `GENERATOR_VERSION` bump (Point 3 (a), the user's; §17).

## 10. riverMouth (D15)

SP7a found none because its seed-'42' caves regions hold no river mouth: river flags exist only on land columns (`src/gen/column/rivers.ts:76-79`), and the nearest mouths lie outside every region (recon-surface §3). The search:
1. **A 2-D prescan** of the column field on a 4-block lattice within 2,048 blocks of spawn (`test/harness/riverMouth.ts`): riverWet points with a 4-neighbour at `offset0` < 63 and no lake, clustered 64 apart; about 5 s per seed and profile.
2. **The nearest mouth per profile:** archipelago (64, 448), 453 blocks from spawn (the default candidate); default (−628, −932), 1,124 blocks.
3. **One region** generated there, `waterExamples` (`test/harness/water.ts:928-990`) run with the **tightened predicate**: the current one (`:962-972`) also fires on plain river banks, because a river's water is wider than its nearest-corner mask; it gains "a position within 2 blocks of q has `offset0` < 63". The archipelago mouth's first hit is (63, 63, 447), the west end of a mouth about 32 wide (the river along z 447-460 meets open sea to the north over x ≈ 63-95, with a 4-wide arm at x 91-94, z 443-446): eye 17 above, pitch −60 (corrected with Task 26: planning's (91, 63, 443), the same mouth's east end, follows from neither this predicate nor the stricter "q itself low", which gives (66, 63, 447); the pose was found in one region generated T-deep and settled by the settle reference, as the caves metric's poses are).
4. **The pose** recorded in `assets/sp7b/water.examples.json` as `riverMouth`, with a shot.
A tool run, not a CI test (one extra region, about 4 s single-threaded). Rivers at 63 are surface water: not animated.

## 11. Failure modes and review focus

- **A fall that starts into missing terrain or stalls at a column border, or where two springs' flows meet:** T0 per linked set of spring columns, gated on every member's 3 × 3 shown (§5.2); a shot sequence at an approach link; the manager's unit cases with two spring columns at different start times.
- **A region's draw lost to an out-of-range index** (Firefox validates indexed fetch): hidden quads are never literal 0 (§4.3); max(index) < vertex count asserted after every structural operation in the backends' unit tests and the spike.
- **A warm region cache reading a missing table:** `REC_REVEAL` dumped and checked (`REGION_CACHE_FORMAT` 6, §3.5).
- **A reveal that ends in a state other than the generated one:** `F4.finalBytes` and `F4.endFaces` 0; the static remesh after done is the generated mesh.
- **Standing water rippling in:** `F4.standingAnimated` 0.
- **Arrival that depends on the window or the thread:** `F4.isolated` 0; `F4.arrivalMismatch` 0 against the replay.
- **The settle changing under the two phases:** `DT1.settleReference`, `DT1.settleIsolated` 0; goldens 68/68 with `GENERATOR_VERSION` 10.
- **Index writes lost or misplaced** (BatchedMesh `optimize`, growth, RegionMesh compaction, swaps): the spike (§4.3); unit tests on both backends with a fake arena that compacts mid-reveal; a review shot of a fall during an edit nearby.
- **An open shell or a holed pool at the leading edge:** front caps (§4.2); the shot sequence. **A cap fighting a strip:** caps cut below strips; `F4.capOverlap` 0.
- **The reveal mesh left in place after a reveal:** the static remesh (§4.5), measured in LR.
- **Stutter while flying with reveals** (the Iris Xe; `docs/backlog.md:42`): `reveal.frame`; LR and every G1 cell (§13.4); levers in order: coalesce writes to one `addUpdateRange` per batch per frame; cap the reveal's own writes per frame at 512 quads, as the edits' finishing writes are from the start (§5.5), so a reveal running late by a frame never shows partial blocks; fewer caps (side caps only toward air-adjacent faces).
- **Invisible water that swims you or burns you:** the masked readers (§7); unit tests on the walk and the eye at an unrevealed voxel.
- **A hole in a leaf or a pane beside a hidden flow:** D30's cutout rule (§4.2); its unit test; `cutoutKept` recorded.
- **A replay where none is wanted** (an open, an edit): §5.3's rules; unit tests on the manager.
- **Lava's pre-glow** (accepted by the user, Point 4 (a)): the `lavaFall` shot sequence; a lava reveal over 3 min (`lavaRevealMaxS`) goes back to the user.
- **R5 higher than expected at the checkpoint:** the bound is the reading rounded up (Point 2 (a)); a quick or full reading above 0.35 stops for the user.
- **Flooded caves looking wrong at ceiling steps (L2):** the `floodedCeiling` shot on both tiers.
- **CI past 6:00:** §2's levers in order, then the user.

## 12. What is kept

SP7a's generated world entire (aquifers, springs, the settle and its bytes, the generated-fluid layer; `GENERATOR_VERSION` 10, 68 goldens); the fluid byte, the vertex words (the fluid word's layout, the solid word's lava drops in `flags`), the draw calls and passes; SP7a's mesher rules except ceiling-full for sources under rock, the sloped-top merge and, in reveal meshes only, the reveal keys, caps and kept cutout faces (D30); Fancy and Fast except the damped up-face normal; the underwater fog; the walk's fluid-height rule; buckets placing still sources; SP5b's persistence (`wi10`; the diff trailer stays empty) and every saved world unchanged (Point 5 (a)); SP5c's editing and clipboard; the X-ray and the slice.

## 13. Metrics and tests

### 13.1 F4: the natural reveal (D23)

A new id with a master row (§16 item 11), every part `activeFrom` 'SP7b', gated from its commit (by construction or measured at 0), in the caves metric's region workers beside the settle reference (`test/harness/caveRegionWorker.ts`), over the default, presets (amplified for mountain falls, floating_islands for island falls) and biomes (abyss lava falls) groups, unless stated:
- **The replay reference** (`test/harness/refs.ts`, `referenceReveal`), sharing `referenceSettle`'s work so that no second global settle runs: over a region's T dump, phase 1 is the global settle with the spring seeds withheld (the standing world); phase 2 continues from it by synchronous double-buffered rounds of `ruleOffers` from the spring seeds, each tagged with its spring column, under the settle's acceptance against the phase-1 (standing) state plus that spring column's own states, each spring column alone (§3.2; a withheld spring's own (source, 0) is its column's round 0, not a standing state; the plan's Spec correction 13, an accepted refinement of its rulings P12: an acceptance against the whole current state, jointly, would reject a second column's equal state, so the replay's links could not equal §3.2's), recording the first round each voxel gains fluid and which spring columns reach it (per the voxel's final type, as D's links). Phase 2's fixed point is the least fixed point, so it is also `DT1.settleReference`'s reference (`settle.ts:20-21`); `referenceSettle` becomes this two-phase computation, still slow, plain and independent of D's code (SP7a's pattern), and reusable by SP7c for F1. Within a linked set the replay's simultaneous start is what the manager plays (§5.2).
- `arrivalMismatch`: spring-flow voxels of the interior whose table hop differs from the replay's round, or whose stored spring column is not the replay's by §3.2's tie-break, or that one side lists and the other not, or whose links differ; max 0.
- `standingAnimated`: listed voxels whose origin, by the reference's origins (`referenceSettleOrigins`), is not one of T's springs; max 0 (widened if D31's stretch is attempted, below).
- `finalBytes`: spring-flow voxels whose replay fixed point differs from the settled byte; max 0.
- `isolated`: one column's table (entries and links) from its own 3 × 3 window against the region-wide computation, on columns holding entries; max 0 (DT1.settleIsolated's pattern).
- `springMisses`: T's springs (`terrainSpringsDebug`) the predicate does not find, adjacent springs excluded (they are `A5.adjacentSprings`, already recorded); max 0. `springFalseHits`: the predicate's hits that are not T's springs; max 0 (§3.4).
- `truncatedColumns`: columns whose entries exceed one slot; max 0. `tableBytesMax` (worst slot use), `tableColumnsShare`, `crossColumnMeets` (voxels reached by two or more spring columns) and `lavaRevealMaxS` (the longest lava reveal, largest lava hop × 1.5 s; one over 180 s goes to the user, beyond the 1-2.5 min of pre-glow the user accepted with Point 4 (a)) recorded.
- `endFaces` (in `render.metric.ts`, on R1's spring window): R1's `hiddenEmitted` and `visibleMissing` on the revealing mesh with every listed quad in its final state (shows on, caps off); max 0. CUTOUT faces kept by D30's rule beside listed voxels of not-done offsets are not counted as `hiddenEmitted`; they go to `cutoutKept`.
- `capOverlap` (render, the same window): pairs of fluid quads (water's pass and lava's layer), listed or unconditional, that are coplanar, overlap and can be visible at the same moment (every combination of start times in the window's linked sets); max 0. D30's kept cutout faces are not fluid quads: they lie coplanar with arrived water by design (§4.2), so they are left out (the plan's rulings R18 item (2)).
- `revealQuadRatio` and `capsPerVoxel` (render): the revealing mesh's quads over the static mesh's, worst column and pooled; caps per animated voxel; recorded. `cutoutKept` (render): CUTOUT faces kept by D30 beside listed voxels, worst column and pooled; recorded.
- **D31's stretch, if attempted:** `standingAnimated` widened, and the spill parts recorded only, with no threshold row, as D31 states. The stretch is dropped if it would turn any gated part red.
- **Cost before hosts:** the F4 task first reads `referenceSettle`'s per-region cost from the logs of runs 46070335203 and 46082054948 and the added phase-2 rounds' cost from a local run, and places the caves parts so that no quick job passes about 5:20: if quick `caves-biomes-persist` (4:49 cold, recon-obligations §2.1) would, the biomes part runs in the lighter `caves` job or on full only, recorded on quick (a new part, so no loosening).

### 13.2 R5, R1, DT1 and the re-asserted parts

- **R5** (`test/thresholds.ts:234`; `render.metric.ts:461`): parked at 'SP7c' by the first commit; after L1 and L2 the checkpoint task reads fast, quick and full, then sets the row by Point 2 (a)'s rule (quick and full at the reading rounded up to the next 0.05; fast recorded; a quick or full reading above 0.35 stops for the user) and moves it to 'SP7b' (a TIGHTEN of when); `R5.slopedShare` already recorded (since SP7a's Task 33). R5's population split is recorded with ceiling-full (the plan's Spec correction 3): the counted tops open and under an occluder, the latter's sources and flowing voxels, faces and quads, pooled in `.out/R5.json` (`splitOpenFaces`, `splitOpenQuads`, `splitOpenSloped`, `splitOccFaces`, `splitOccQuads`, `splitOccSources`, `splitOccFlowing`) and per region in `.out/R5split.json`, read before and after L2 in Exit evidence.
- **R1:** 0 / 0 with ceiling-full in the brute force and the static mesh (caps and D30's kept cutout faces are never in a static mesh).
- **DT1:** `settleReference`, `settleIsolated` (two-phase settle; the reference now two-phase too, §13.1), `DT1.lightMismatches` (`metricTest('DT1', ['lightMismatches'])`, `test/metrics/light.metric.ts:411`); goldens 68/68 (Bun, `?selftest=1` in Chrome and Firefox).
- **L1, L3, R3, R7, E1-E6** re-asserted unchanged (light final; the diff format untouched; R7's probe unchanged, §4.1).
- **F1-F3** move to 'SP7c' and **`C7.waterWall`** to 'SP7d' (§15.1); `C7.waterWall` is still computed and written to `.out` as today.

### 13.3 P1

On the re-recorded `test/baselines.json` (§1.2), the DoD's +30 % (M:1826) on every row, the gates in force. Re-measured: `mesh.section` (gate 1.0 / 2.5 ms) on the spring window with L1, L2 and the static path, the revealing path recorded beside it; `decorate.column` (the two-phase settle and the BFS) on its region and spring window, recorded against master's 3 / 8 ms target and +30 % (a rise by design is declared at the record, as SP7a did with `BENCH_EXEMPT`, `test/bench/gates.ts:266-301`). New: **`reveal.frame`**, the manager's per-frame step over a synthetic worst case (32 revealing spring columns, 1,000 listed quads each, one arrival step for all), **gated ≤ 0.25 ms p95** (a new gate, a TIGHTEN, approved with this spec); `reveal.table` (the BFS on the spring window) recorded. Both are new `BENCH_ROWS` rows, so they need baseline entries: the bench rows' task makes a second `test/baselines.json` record (or a partial add of the two rows), with a Threshold-log line.

### 13.4 Chrome cells and the reveal leg (D24)

- **Conditions** (S7a:434, adapted, §1.3): the agent's headful Chrome on the Iris Xe; eDP-1 at 240 Hz, proved by the frame pacing gate; PRIME on-demand; load ≤ 1.0; cold shader cache; the EC check right before each run (a cap stops the run and asks the user for an EC reset).
- **Every G1, G1.enter and G2 cell** re-measured on SP7b's code into `assets/sp7b/` (the stream legs now reveal what they cross at simulation distance 6), each judged against its gate and against its OS cell of §1.4 (the same protocol, cold cache, the EC check); a cell within its gate that moves beyond the OS cell's run-to-run spread is reported in Exit evidence with its cause.
- **LR** (after LW, a leg of its own as LW is (the plan's Spec correction 2): the leg type gains `'LR'`, `src/ui/world/bench.ts:132`; `BENCH_REVEAL_LEG` follows `BENCH_WATER_LEG` in `ALL_LEGS` with its own index `REVEAL_LEG = WATER_LEG + 1`, its frames out of L0-L6's stream cells; `LEG_STARTS`, `BENCH_SECONDS` and `BENCH_REFILL` derive from L0-L6 only and stay as they are, and `BENCH_FRAME_CAPACITY` grows by LR's caps, 40 s at 240 Hz): from LW's end, the page teleports to `BENCH_REVEAL_POSE` (a literal pinned in `bench.test.ts`, found by a scan at seed '42' in the default profile starting from `waterfall1`'s (x, z), an amplified pose and here only the search's start (rulings P52): the nearest column with at least 2 water springs within 6 chunks, none seen by earlier legs, i.e. inside an earlier leg's simulation disc at default settings, and, after the first pose's GPU memory missed G1's 150 MB (the plan's rulings R34, R35), with terrain of the stream legs' kind: at most about 2.9 M triangles resident and 0.6 M drawn at RD 12 in the hover and along the flight; as built (−1942.5, 78, 527.5), yaw 165, pitch −1, 15 blocks over the sea facing three falls), waits for the RD disc's refill (at most 20 s, frames not counted), then 10 s hovering facing the falls while their reveals run (the eye low and near enough that every fall is in view and nearer than the fog's start, 112 blocks at RD 12) and 10 s flying at 96 blocks/s on a pinned heading, south-west (230°), at the stream legs' height and pitch (y 150, −15°) over land first visited there, so that a further spring column enters the simulation disc within the flight's first 32 blocks and a reveal starts inside the measured frames. New G1 parts at G1's bounds (no new bound): `revealP95` ≤ 16.7, `revealOver33` 0, `revealMainP95` ≤ 6 (the frame's main-thread time, as G1's other main-thread parts at 6 read it), `revealGpuMB` ≤ 150; recorded: `revealStepMainP95` (the manager's step plus the frame's input and aim), `revealWritesPerFrame`, `revealUploadKB` (the frame's reveal `bufferSubData` bytes, worst frame), `revealRemeshes` (§4.5's static remeshes during the leg), `revealMainKB` (the manager's peak). **The worst case, recorded once:** one `--route bench` run on the Iris with the simulation distance at the render distance (12; `&sim=rd`, a bench-only URL parameter added with LR), its LR parts recorded beside the default run's, not gated.
- **Firefox (RegionMesh):** the index-write path differs there (CPU index validation after each `bufferSubData`, compaction), so the user's Firefox bench run on SP7b's code at the production check (§13.6) carries LR, recorded as SP7a's Firefox cell was (`bench-iris-firefox.json`), beside §1.4's OS Firefox cell.
- **RTX** (`bench-rtx-chrome.json`): recorded once on SP7b's code if the EGL offload works (§1.3), for the user's no-stutter check; not gated (High waits for SP11).

### 13.5 Unit tests and locks

- **Unit:** the predicate on hand-built columns (each spring kind; the two-faced miss; the sky-open notch); the two-phase settle's bytes equal to the one-phase settle's on random windows and processing orders; the BFS on synthetic windows (a straight fall; a fall onto a plane; a spill down a slope with the nearest-drop choice; a fall into a standing pool; a flow into a lake's flowing rim; two springs in one column whose flows meet; two springs in different spring columns whose flows meet, with their link recorded, and two reaching one voxel at the same hop, pinning the world-key tie-break; a water/lava contact; a flow crossing each of the 12 boundaries; a spring 14 blocks from K; hops monotone along feeders, arrival(v) ≥ arrival(feeder) + 1); the packing and the slot (1,021 entries; the truncated flag; the links); `REC_REVEAL` freed with the column and reset by `clearRecord`; the region cache's dump round trip with a spring column; the mesher's reveal keys (no merge across arrivals; static merges with every offset done), the list's quad indices against the index array (lava after terrain quads in one opaque row), caps (each pair kind; both directions between offsets; strip + cap on a falling voxel with no same fluid above beside a lower neighbour, the cap cut below the strip; a full-height cap and no strip at a fall's landing and beside a source drawn full, rulings P21), `endFaces`; the cutout rule (D30: leaf and glass faces kept beside a listed voxel of a not-done offset, inside the column and across its border; culled as today with the offset done; an unlisted fluid neighbour still culls; a box state likewise, Spec correction 7); the manager with a fake backend (T0 rules, linked sets starting together when one member's 3 × 3 shows late, unlinked adjacent flows at different start times with their caps decided at "now", a late link, a payload arriving after some times have passed, done and the static remesh queued one column per frame, open disc, edited columns and their 3 × 3, new world, Apply clearing the map, a column with no non-empty row counting as shown, edits, a column freed and re-entered, zero allocation); both backends with a compaction or `optimize` moving a span or geometry down mid-reveal with hidden and cap-hidden quads, max(index) < the vertex count after every operation; the masked readers; the settings' normalisation and clamping, the row's options when RD changes; ceiling-full in `surfaceHeight`, the mesher and R1's brute force; the sloped merge's coplanarity; the river-mouth predicate.
- **Arch:** the golden-builder import rule (§3.5); `SP7B_MODULES` (§16).
- **Integration:** none added (`check` is at the line, §2).
- **Locks:** thresholds (the first commit; F4's parts; R5's checkpoint; the Chrome commit), each with a Threshold-log line and this spec in the push (`test/harness/governance.ts:53-55`); `test/baselines.json` re-recorded; `test/stateIds.lock.json` unchanged (`obsidian` is SP7c's); no schema leaf added (the reveal speeds are M:1209's constants, so no U2 witness).

### 13.6 Review links, the user's check and the production check (D15)

- **Links** (`docs/superpowers/specs/assets/sp7b/water.examples.json`, mirrored in `test/tools/uiSmoke.ts` as `SP7B_POSES`): `waterfall1`-`waterfall3`, `islandFall`, `lavaFall` (SP7a's poses; each opens a fresh world, so its fall plays when the loading screen lifts; night vision suggested at `lavaFall`); `approach1` (the eye 9 chunks from `waterfall1`, facing it, outside the default simulation distance: fly toward it and watch it start at 6 chunks); `coastFancy1`, `coastFancy2` (the user's screenshots' eyes, x 432.8 y 72.7 z 13.3 and x 209.2 y 65.6 z −76.3, archipelago, seed '42'); `floodedCeiling` (the flooded cave at the spot of the slit the user saw before 71161d7, whose ceiling steps; if no such spot is recorded, one found by the harness, and a second pose there if the slit's spot is small; if it is larger than `floodedUnderSea` it also serves SP7c's larger-example item); `springNotch` (a spring's outlet under a rock ceiling, where the source drawn full by ceiling-full meets the outlet: its full-height cap, no strip, §4.2, the plan's rulings P21); `riverMouth` (§10).
- **Shots** (`--shots`, RD 12): a sequence of 4 frames per fall link (0, 2, 5 and 12 s after the loading screen lifts; `lavaFall` at 0, 15, 40 and 70 s), one per other link, Fast and Fancy at the coast links, `floodedCeiling` and `springNotch` on both tiers (`springNotch` also at 0 and 2 s, during its reveal).
- **Smoke:** the Simulation distance row in step with RD and live; a reveal step at `waterfall1` (a pixel column below the outlet dry at 0.5 s and water at 12 s, SwiftShader tolerance).
- **The user's check** (in the user's own Firefox on production, from the links): waterfalls falling the first time (`waterfall1`-`3`, `islandFall`), and starting as you approach (`approach1`); a lava fall in the abyss falling (and the walls' glow, accepted, Point 4 (a)); a fall you watched not falling again when you fly away and come back; the coast at the screenshots' positions (`coastFancy1`, `coastFancy2`: the pits remain until SP7d, Point 3 (a); the facets softer at Fancy); a flooded cave meeting its ceiling (`floodedCeiling`); a river mouth (`riverMouth`); the Simulation distance setting (2 to RD, live, restored after RD goes down and up). A finding the user asks to fix in SP7b is a finding before `main`.
- **The production check** (as SP7a's Task 57): on production after the merge with the user's go-ahead. Step 0, before the merge: a world saved with the camera beside a waterfall, so that after the merge it opens with that fall already complete (§5.3's open disc). Then Chrome by the agent under §13.4's conditions, with the EC CPU-cap check before it: each link with its shot sequence, `approach1` flown, an edit beside a revealing fall (it completes at once), the Simulation distance row, the saved world opened, `?selftest=1` 68/68 and "IndexedDB contract: 10/10 passed", 0 page and console errors. Firefox by the user, by hand: the same links, `?selftest=1` and one bench run (with LR), saved as `assets/sp7b/bench-iris-firefox.json`. Recorded in `assets/sp7b/production-check.json`.

## 14. CI impact

**Today:** main's merge run 46082054948 at 5:58 cold (S7a:1843 reads 5:57); SP7a's last cold runs 7:28, 6:28, 6:30; 20 parallel test jobs.

| addition | where | wall effect (estimate) |
|---|---|---|
| the CI work item (§2) | quick `region-params` and `rest`; fast `terrain`, `caves`, `surface-persist` (at the exit `terrain`, `caves-clipboard`, `surface` and `rest` with persist, rulings R42); the sequencer | long poles to about 5:30-6:00, bound by `check` (as measured at the exit: cold 6:36 and 6:00, the user's ruling R46, Exit evidence) |
| the two-phase settle and the BFS in D | every region-generating job, only where a window holds a spring | +0-5 s |
| `referenceReveal` (phase 2 of a two-phase `referenceSettle`, no second global settle) and F4's caves parts | the caves jobs' region workers (default, presets, biomes groups) | below +15-60 s on jobs at 3:10-4:49 (recon-obligations §2.5's guess for a separate reference, unmeasured; sharing phase 1 removes its second settle); measured and placed by §13.1's cost rule so no quick job passes about 5:20 |
| F4's mesh parts (`endFaces`, `capOverlap`, the ratios), L1, L2 in R5 and R1 | `render` (2:07-3:45) | +0-15 s |
| the region cache's format 6 | every job restoring `regions-*` caches | one cold miss per key after the change, then 0 |
| unit tests (predicate, BFS, packing, mesher, manager, settings) | `heavy-a` (v217-269, the most room), never `rest` or `liveness` | +10-30 s |
| arch pins and the import rule | `check` | a few seconds |
| D31's stretch, if attempted (the spill pass in D, the reference's spill rounds, the spill parts) | the region-generating and caves jobs | measured; held inside the budget below, or the stretch is dropped (D31) |
| integration | none | 0 |
| liveness | none (no new leaf) | 0 |

**Budget: ≤ 6 min 0 s** on the last two cold runs before the exit commit (the exit commit is docs-only; CI's docs-only path skips the metrics jobs), 20 jobs, no sample reduction, no gate loosened. **Levers if missed:** §2's, in order; then the user.

## 15. Governance

### 15.1 The first commit: the split and the gate moves (D28)

In one commit, with this spec and its `## Threshold log` (added by this commit) in the same push:
- **Ids:** `src/core/ids.ts:11-14` the union gains `'SP7c' | 'SP7d'` after 'SP7b'; `SUB_PROJECTS` (:17-20) 26 → 28; `CURRENT_SP` 'SP7b' (:29), which must equal `currentSpOf(STARTED_SPS)` (`test/arch/sp.test.ts:14-16`); the header comment (:1-10) gains "SP7b was split on 2026-11-28 into SP7b (the water is seen falling), SP7c (the water moves when you touch it) and SP7d (the generated water fronts)".
- **`test/harness/sp.ts`:** `SP_DEPS` (:4-31) SP7b `['SP7a']`, SP7c `['SP7b', 'SP5c']`, SP7d `['SP7c']` (the user's order); SP8b unchanged, `['SP7a', 'SP8a']` (the controller's call (i), accepted by the user: the critical path is not lengthened, §16 item 20); `STARTED_SPS` (:39) appends 'SP7b' (append-only; the lock's `startedSps`, `test/thresholds.lock.json:4`).
- **What goes red when 'SP7b' is appended** (`evaluate` skips a part unless its `activeFrom` has started, `test/harness/metric.ts:43`; `coverageErrors` fails an active part with no `metricTest`, :175-185), and how each is handled:
  1. `R5.waterQuadsPerFace` (quick 0.5171, fast 0.7693, full 0.5605 against 0.1; `thresholds.ts:228`): parked at 'SP7c', a LOOSEN the user approved with Point 2 (a) ("Ok a todo"). The R5 checkpoint moves it back to 'SP7b' (a TIGHTEN of when), with quick's and full's bound set to the measured reading rounded up to the next 0.05 and fast recorded only. That bound and tier change are a LOOSEN approved in advance by the same answer, and a quick or full reading above 0.35 stops for the user.
  2. `C7.waterWall` (fast 718.9, quick 435.1 / 463.4 per km² against 3.3; `thresholds.ts:140`; `caves.metric.ts:617`): `activeFrom` 'SP7b' → 'SP7d', a **LOOSEN the user approved** (the brief: option C and the split's gate moves).
  3. F1 `convergeTicks`, `tickLogDiffs`; F2 `updatesOverCap`, `diffBytesPerVoxel`, `remeshHz`, `tickP95Ms`; F3 `idleTicks`, `idleDiffEntries`, `idleUnsettledChanged`, `ticksOutsideFront` (`thresholds.ts:254-261`; no `metricTest`, so "is active but no metricTest covers it", `metric.ts:181-183`, run by `test/arch/thresholds.test.ts:29-31`): → 'SP7c', a **LOOSEN the user approved** (the brief).
  4. The literals: `test/arch/masterSpec.test.ts:3735` (`expect(STARTED_SPS).not.toContain('SP7b')`), `test/arch/sp.test.ts:18-22` ("SP7a has started and is the current SP"), `:34-49` ("covers all 26 sub-projects", the `SP_ORDER` literal, `SP_DEPS.SP7b`), `:87-94`; `test/unit/profiles.test.ts:31-32`.
  `partChanges` marks each move LOOSEN, since `spIndex` rises (`test/harness/lock.ts:72-74`); `npm run test:accept-thresholds` (`package.json:21`) rewrites the lock; `checkGovernance` requires a `docs/superpowers/specs/` change in the push (`test/harness/governance.ts:54-55`); one Threshold-log line per change, naming each LOOSEN and its approval (SP7a's format, S7a:1873).
- **The master** (§16 items 1-6 and 20, plus the pure SP-id renames the split makes true at once: item 9's §4.11 heading and §4.12's "(SP7c)"; item 12's first sentence; item 13's "SP7c the flood (L15)"; items 14 and 16; item 15's renames, its §18 wording waiting for the exit), with every MST pin that quotes SP7b's text (recon-obligations §1c's list: :201-205, :1410-1411, :1428-1430, :1449, :2037, :2050, :2136, :2163-2164, :2195, :2516/:2533, :3412-3413, :3472-3505, :3530/:3534, :3561, :3580-3582, :3600-3601, :3623-3637, :3723-3735, :3945, :4000, :4005-4032, :4043-4045, :4140-4207, :4268-4273); every `spEntry('SP7b', 'SP8a')` (:1411, :2037, :3495, :3561, :3581, :4145, :4175, :4191) becomes `spEntry('SP7b', 'SP7c')` or moves to SP7c/SP7d, since SP7c's and SP7d's headers now sit between (`spEntry`, MST:588-594); MST:4140-4165 checks S7a §17's SP7b phrases against the union of the SP7b, SP7c and SP7d entries.
- **Comments and status lines:** comments naming SP7b for the sim (`src/persist/diffCodec.ts:9`, :15, `test/integration/caveSavedWorld.test.ts:469` "no sim until SP7b", and the like) → SP7c; `CLAUDE.md` and `README.md` status lines.

### 15.2 Locks

As §13.5: the first commit (above); F4's parts gated from their commits; R5 at the checkpoint; the G1 reveal parts with the Chrome commit; the `reveal.frame` gate with the bench rows; `test/baselines.json` re-recorded at Task 3, and recorded again (or the two new rows added) by the bench rows' task, since `reveal.frame` and `reveal.table` are new `BENCH_ROWS` rows (§13.3), with a Threshold-log line.

### 15.3 `GENERATOR_VERSION` and goldens

`GENERATOR_VERSION` stays **10** and `test/goldens.json` keeps its **68 keys** with every value unchanged (the two-phase settle writes the same bytes; ceiling-full, L1 and M4 are mesh and shader changes; the reveal table is hashed nowhere; §3.5's pins). The coast's fill and its bump are SP7d's (Point 3 (a), the user's; §17).

### 15.4 Saved worlds and settings

Nothing changes in a save (Point 5 (a), the user's): `wi10`, the diff codec and its empty trailer, the `.wiworld` format and the E rows stay. The settings object gains `simDistance`, normalised with no migration (§8). Point 5 (b)'s per-world record was not taken. It would have been a `reveal:<worldId>` key in the world's IndexedDB store and an optional `revealedSprings` field of `.wiworld`.

## 16. Master-spec amendments made with this spec

Each item lands with the commit that makes it true. The first commit lands items 1-6 and 20, plus the renames the split makes true at once (§15.1): item 9's §4.11 heading and §4.12's "(SP7c)"; item 12's first sentence; item 13's "SP7c the flood (L15)"; items 14 and 16; item 15's renames. The "as built" parts land with their work: items 7, 8, the rest of 9, 10, 11, 12's second sentence, 13's LR, 15's §18 wording (at the exit), 17, 18, 19 and 21 (at the exit). Each is pinned in a new describe 'master spec amendments (SP7b §16)' in `test/arch/masterSpec.test.ts`, with an `SP7B_MODULES` table checked against the files and a completeness test reading this section between "## 16. Master-spec amendments made with this spec" and "## 17. Notes handed to later SPs" (SP7a's pattern, S7a:507). Pins reading SP7b's text are rewritten in place; an assertion moved into the new describe is titled for the SP7b item it checks, and the SP7a describe keeps a test per SP7a item.

1. **§10: the split paragraph** after M:1925: "SP7b was split on 2026-11-28 into SP7b, SP7c and SP7d (the user: "Sí, de acuerdo con la división y el orden"): SP7b (the water is seen falling, and the surface is right), SP7c (the water moves when you touch it) and SP7d (the generated water fronts), after the user chose option C for SP7b's scope ("Vamos con la C") and the natural reveal built by approach B ("Sí, vamos con la B"); each is testable on its own (the SP7b spec's "What was agreed", items 1-5)."
2. **§10: SP7b's entry rewritten** (M:1989-1996; worded as built at the exit, Task 39 Step 0): `**SP7b — The water is seen falling, and the surface is right** (L; SP7a). Spec: \`2026-11-28-sp7b-water-reveal-design.md\`.` Contents: at its start, the post-Ubuntu-26.04 machine checks and baselines and the CI work item (back to 6 min 0 s: split metrics-quick (rest)'s `params.metric.ts` and `noise.metric.ts`, and metrics-fast (terrain-caves), across jobs, with a fold to keep 20 jobs; no sample reductions); the natural reveal of spring flows (water and lava), not replayed on revisit; the simulation-distance setting; ceiling-full and the sloped-top merge; Fancy's damped facets; a `riverMouth` review link. **Deliverable:** "the first time a spring comes within the simulation distance, its water (or lava) is seen falling and ends in the generated state; flooded caves meet their ceilings". Received from SP7a (its spec §17; amended by SP7a; redistributed by SP7b): R5's gate and its lever; coastFancy (its cause corrected, §9.5; the fill → SP7d, Point 3 (a)): the shape is the SP7a spec §6.1-§6.2's heights, corners and sloped tops (read from the screenshots, not measured); the `riverMouth` link; the CI work item. The coastFancy clause keeps M:1993's shape sentence verbatim, so item 18 has its parenthesis to replace. **Exit:** "as the SP7b spec §19". **Cut line:** §18's wording.
3. **§10: SP7c's entry, new:** `**SP7c — The water moves when you touch it** (XL; SP7b, SP5c)`: M:1990's contents with "sim distance" read as the SP7b setting; **Deliverable:** "break a lake rim and watch it drain"; M:1992's "Received from SP5c" line; "Received from SP7a (via the SP7b split)": every item of M:1993 except R5, coastFancy, `riverMouth`, the CI work item and `C7.waterWall`/wallFront5; "Received from SP7b": §17's SP7c notes, with the user's decisions on finite water quoted; **Exit:** M:1994's (F1, F2, F3; DT1 with the sim's diffs; P1 tick p95 ≤ 4 ms); **Cut line:** M:1995's ("lava reactions beyond obsidian and cobblestone (→ SP12)"); **MVP line:** M:1996's, "after SP7c the app is a complete explorer and editor with caves, entrances and real water".
4. **§10: SP7d's entry, new:** `**SP7d — The generated water fronts** (size set by the SP7d spec; SP7c)`: wallFront5 and the Task 47 fronts; `C7.waterWall`'s final definition and bound (its row `activeFrom` 'SP7d'); the coast's fill (§17; Point 3 (a)); a `GENERATOR_VERSION` bump. "Received from SP7a (via the SP7b split)": the `C7.waterWall` and wallFront5 items of M:1993 with the user's quotes.
5. **§2.5** (M:405): `'SP7c'|'SP7d'` after `'SP7b'`.
6. **§6.4 rows:** F1-F3's "(SP7b: `THRESHOLDS` rows from SP7a, inactive until SP7b starts; amended by SP7a)" → "(SP7c: … inactive until SP7c starts; amended by SP7a, SP7b)" (M:1583-1585); C7's "SP7b owning its final definition and bound" → "SP7d owning …" (M:1550); A2's "(`A2.contacts`, SP7b's reactions)" → SP7c (M:1554).
7. **D18** (M:40), appended: "Generated spring flows are **revealed**, not simulated: the first time a spring's column enters the simulation distance, its settled flow (water or lava) appears voxel by voxel at the tick the flow reaches it from the spring at the sim's speeds (water 5, lava 30 ticks a step at 20 TPS), and ends exactly in the generated state. Nothing is written to the world, the goldens or the saves; standing water and its spills are never animated; a revealed spring does not replay (SP7b; the user, 2026-11-28)." If D31's stretch lands, the sentence on spills is worded at the exit as "standing water is never animated, and of its spills only the falls spilled by lakes and flooded caves are revealed, as spring flows are". §9's row M:1809 ("natural ticks + lineage bit" rejected) stays, noted "the reveal replays generated state; it is not natural ticks".
8. **§4.8** (M:1170): "(the sim distance is capped at ≤ RD−2)" → "(the sim distance is ≤ RD, a user setting; SP7c checks that a tick's 3 × 3 stays Published at the RD ring)".
9. **§4.11** (M:1207-1227): the heading "(SP7c's sim worker; edit-triggered only; D18)"; a paragraph "**The reveal (SP7b).** …" summarising §3-§5; the limits' first line → "simulation distance: a user setting from 2 to the render distance, never above it (the user, SP7b), default 6 (Medium) clamped to RD; it bounds SP7b's reveal (an unseen fall beyond it shows only its spring's notch) and SP7c's ticks". The rules' wording is reconciled with §3.14 in SP7c. **§4.12** (M:1247): "(SP7b)" → "(SP7c)". **§4.16** (M:1291): "sim distance | 4 | 6 | 8 | 8" read as the presets' defaults, each clamped to RD, the user's setting overriding (only Medium exists until SP11).
10. **§4.4 as built:** ceiling-full for sources (the face rule and the corner code); the sloped-top merge; the reveal keys in key C, the front caps and the cutout faces kept beside listed voxels (reveal meshes only; D30); §4.6 `water(tier)`'s damped up-face normal at Fancy. **§2.3:** the column record's int 14 `REC_REVEAL` (a byte-pool slot of the reveal table, or −1). **§2.5:** `ColumnWriter.setRevealTable`, `ColumnView.revealTable` (Spec correction 12 of the plan, rulings P9: §2.5's interfaces name every method of `world/store/api.ts`). **The Region cache paragraph:** "Format 6 adds the reveal table's words after aux B when record int 14 (`REC_REVEAL`) holds a slot, and the slot's presence joins the rebuild check (amended by SP7b)" (§3.5's `REGION_CACHE_FORMAT` 5 → 6; the plan's rulings R17 item (1)).
11. **§6.4 new row F4** (the natural reveal; SP7b): `arrivalMismatch`, `standingAnimated`, `finalBytes`, `isolated`, `springMisses`, `springFalseHits`, `truncatedColumns`, `endFaces`, `capOverlap` 0; recorded `tableBytesMax`, `tableColumnsShare`, `crossColumnMeets`, `lavaRevealMaxS`, `revealQuadRatio`, `capsPerVoxel`, `cutoutKept` (adjacent springs stay A5's `adjacentSprings`); if D31's stretch lands, its recorded spill parts and `standingAnimated`'s widened meaning are added at the exit. **R5's row** (M:1578): "gated from SP7b on quick and full, fast recorded (amended by SP7a, SP7b)", with the bound set at the checkpoint by the user's rule (the reading rounded up to the next 0.05; Point 2 (a)), worded at the checkpoint. **G1:** the LR parts. **R7:** "(edit/fluid remeshes, including the static remesh after a reveal, and fluid reveals inside a revealed row excluded)".
12. **§3.14** (M:948): "for SP7b's reactions" → "for SP7c's reactions". **§3.14 as built:** "the settle runs in two phases (spring seeds withheld, then added; the same fixed point), and D's step 2b records each spring-flow voxel's arrival hop (SP7b)".
13. **The bench route** (M:1445): "SP6a adds the cave scenario, SP7b the flood" → "…, SP7b the reveal leg (LR), SP7c the flood (L15)".
14. **§8:** risk 9 unchanged in text (no SP id); risk 10's "policy B needs SP7b (the sim's ticks), which also owns `C7.waterWall`'s final definition and bound, with the user's verdict …" → "policy B needs SP7c (the sim's ticks); `C7.waterWall`'s final definition and bound are SP7d's, with the user's verdict …" (M:1787); risk 15 "After SP7b" → "After SP7c" (M:1792); a new **risk 16**: "Reveal cost while flying (SP7b): index writes and caps on the main thread and the iGPU; `reveal.frame`, the LR leg and every G1 cell (the Iris Xe; `docs/backlog.md:42`)" (the old risks 16-17 renumbered 17-18).
15. **Default receivers** (M:1833): "SP7b extra lava reactions → SP12" → "SP7c extra lava reactions → SP12", plus §18's SP7b items worded at the exit by whether each was taken. **SP12** (M:2069, M:2071): "`C7.waterWall` (→ SP7b: …)" → "(→ SP7d: …)"; "extra lava reactions (via SP7b)" → "(via SP7c)".
16. **SP7a's "Received from SP6a"** (M:1983) holds two hand-offs to SP7b, both kept as history and amended: mid-line, `C7.waterWall`'s "its final definition and bound → SP7b" → "its final definition and bound → SP7b; SP7d since the SP7b split" (pinned by MST:3530); at the line's end, "the bench's flood scenario after L13 (→ SP7b)." → "the bench's flood scenario after L13 (→ SP7b; SP7c since the SP7b split)." (pinned by MST:2164's regex `\(→ SP7b\)\.$` and MST:3534, both updated).
17. **§1** (M:158): `sim/fluidSim.ts` "(SP7c)"; `gen/fluids/` gains `reveal.ts (SP7b)`; `render/` gains `reveal.ts (SP7b)`; the test entry gains "(SP7b: the replay reference in harness/refs.ts; F4 in metrics/caves.metric.ts and render.metric.ts)". Checked by `SP7B_MODULES`.
18. **§10 SP7b's received coastFancy wording** (M:1993: "the shape is the SP7a spec §6.1-§6.2's heights, corners and sloped tops (read from the screenshots, not measured)") and S7a §17's (S7a:531: "the shape is §6.1-§6.2's heights, corners and sloped tops (read from the screenshots, not measured)"): the parenthesis "(read from the screenshots, not measured)" → "(measured in SP7b: dry pits below sea level beside the sea, `dryPitsBelowSea`, filled only by the settle's capped spill; the slivers are those rims' sloped tops; the fill needs a generator change, → SP7d)" (S7a is amended by a dated note, not rewritten).
19. **§7:** a "Measured in SP7b" line (`reveal.frame`, `decorate.column` with the two phases, `mesh.section` with L1 and L2, the LR leg).
20. **§10 critical path, parallelism, visible value** (M:2078-2082; the controller's call (i), accepted by the user with "Ok a todo"):
    - **The critical-path line is unchanged:** "… SP6b → SP7a → SP8b → …". SP7b-SP7d are not on it, and SP8b's header (M:2010) keeps "(L; SP7a, SP8a)", so the path is not lengthened. MST:370-382 holds as it is.
    - **The parallelism line:** "SP7b after SP7a (alongside SP8a/SP8b)" → "SP7b, SP7c and SP7d after SP7a, in that order (alongside SP8a/SP8b; SP7d and SP8b both bump `GENERATOR_VERSION`, and whichever merges second records from the other's push)".
    - **SP8a:** "(alongside SP4b-SP7b …)" → "(alongside SP4b-SP7d …)" (M:2080), and its header's "SP5a-SP7b" → "SP5a-SP7d" (M:1998).
    - **The MVP line** moves to SP7c's entry (item 3).
    - **Visible value:** "… water in SP7a, the water seen falling in SP7b, fluids that flow when edited in SP7c, the water fronts in SP7d".
21. **The later SPs' "Received from SP7b" lines** (at the exit, as SP7a's §17 notes became received lines, M:2005-2071): SP8c gains "Received from SP7b (its spec §17; amended by SP7b): waterfall and lava-fall emitters can start their sound at the reveal (the reveal table gives each voxel's arrival, except a truncated column, the SP7b spec §3.5)"; SP11 gains "Received from SP7b (its spec §17; amended by SP7b): R5's renderer lever (`depth` and light sampled in the shader from per-column textures) and R5's 0.1 aim, a proposal (the user's decision, the SP7b spec's Point 2 (a)); the Low, High and Ultra presets' simulation distance (4, 8, 8, clamped to RD)". SP7c's line is item 3's and SP7d's contents are item 4's. SP7c's line gained §17's Task 31 notes with Task 31 (the fluid rules' unit tests for drains and reactions, and the HUD's sim TPS and tick ms: §20's O43, O44), and at the exit it gains R5's margin at full and the CI reduction SP7b owes (the user's ruling at Task 38: the exit's cold walls accepted as met at the line, Exit evidence, "CI at the exit (Task 38)"; §17); SP7d gains a "Received from SP7b (its spec §17; amended by SP7b)" line with R5's margin and the reveal table's recompute. SP8a and SP8b gain "Received from SP7b (its spec §17; amended by SP7b)" lines with §17's notes added at Task 31 (the cutout faces beside a hidden flow, and R1's brute force with them; SP8a also the shared occluder tables), and SP11's line gains the same occluder-tables note and, at the exit, a note for mesh quality: a crack in the opaque mesh that predates SP7b (probably a greedy-mesh T-junction), seen in SP7a's `review-waterfall2.png` and SP7b's `review-waterfall2-12s.png` (rulings R42 T5). At the user's check (Task 41, rulings R50), SP7c's line gains the user's observation (1) (a block placed across a fall and then removed leaves the gap; the sim's activation by edits, "Elijo la B") and SP7d's line the observation (3) ("Las cascadas a veces se cortan abruptamente": the cap-12 staircase, with the proposal to reset the horizontal distance after a fall). The spills' animation is not owed (§17). If D31's stretch is dropped, the line of the SP chosen at the exit (SP7c or SP11) gains it as a note, not an obligation; if it lands, no SP receives it.

## 17. Notes handed to later SPs

- **SP7c** (everything the master called SP7b, M:1990-1996, and the brief's SP7c list): the runtime sim on `fluidRules.ts` at 20 TPS with the 8k-updates cap; permanent and finite water and draining lakes, with the user's decisions quoted in "What was agreed" item 7 ("me gusta la idea de que se pueda vaciar …"; "Capas finas que se conservan; mar y manantiales permanentes, sí"; "Elijo la B"; "Todo ok") as its rules' brief; reactions with `obsidian` appended (`test/stateIds.lock.json`, `npm run test:accept-state-ids`); the bucket, paste, cut and move ticks; the ghost drawing fluids (`src/render/ghost.ts:19`); the current's push (no code exists, critic A6); the "lagos como Minecraft" option; the trailer's ticks; the bench flood (L15) with F1, F2, F3, DT1 with the sim's diffs and P1's tick p95 ≤ 4 ms (no `BENCH_ROWS` row today, `test/bench/gates.ts:176-184`); a larger flooded-cave review example (unless SP7b's `floodedCeiling` serves); truncated fronts waking on an edit; a pasted generated waterfall flowing; policy B if ever needed; the simulation distance bounding the sim, with M:1170's 3 × 3 reason re-argued at RD; SP7b's replay reference (`referenceReveal`) reusable for F1's tick log; how the reveal and the sim meet (an edit finishes the reveals it touches, §5.5, and the sim continues from the shown state). **Owed decisions** the recon found (critic §B): a reader serving current world fluid as "proto", a contact step for reactions and a drain step (`ruleOffers` is push-only and monotone, `fluidRules.ts:8-9`, :123-134; S7a:242); whether new sources may come from non-proto sources (settle allows proto only, :291-300), and so whether a woken generated fixed point may differ from settle's; whether the distance caps 12 / 14 apply at runtime (their `dist` lives outside the byte, `settle.ts:8-13`); the tick encoding (column-local `packedPos`, 17 bits; a cross-column tiebreak in the heap key for F1's identical log; `dueOffset`'s base; flush cadence for tick-dirty columns against Firefox's 160 ms commit, `docs/backlog.md:41`; whether trailer bytes count in F2's 5 B per voxel); ticks and sim-written diffs after a terrain Apply or an older-generator open (`src/sim/diffStore.ts:5-6`; the import already drops ticks, `src/persist/wiworld.ts:116-121`); relight budgets per tick (4,096 seeds, a 3 × 3 window, `relight.ts:105`, :415) beside `relight.edit` p95 3 ms and edit → visible ≤ 50 ms p95 (M:1764); remesh granularity (a whole column, `src/mesh/column.ts:309`, against "≤ 10 Hz per section", M:1227) and the edit lane's priority −1000 (`workerPool.ts:415`); undo against moving water (`'changed'`, `src/sim/edits.ts:334`) and whether sim changes enter history; old saves' dry pockets (`test/integration/caveSavedWorld.test.ts:23`, :469) and generated contacts bursting into reactions at depth; multiplayer stays out (M:61). Also (added at Task 31): the fluid rules' unit tests for drains and reactions, and the HUD's sim TPS and tick ms (§20's O43, O44); **R5's margin** (the plan's rulings R28 item (2)): at SP7b's checkpoint full read 0.2880 against the 0.30 bound (quick 0.2643), so about 4 % more top quads trips it, and a change to the fluid surface re-reads R5 on quick and full. Also (added at the exit, the user's ruling R46): **a CI reduction owed**. SP7b's exit read cold 6:36 and 6:00 against §14's 6 min 0 s, accepted as met at the line (not reliably under it; §14's 6:00 was not raised), so SP7c brings CI back under 6 min 0 s with 20 jobs and no sample reduction. The first candidate is U2 (`params.metric.ts`, single-threaded over every leaf, the long pole of `metrics-quick (region-params)`) split by leaf range; otherwise a structural cut (Exit evidence, "CI at the exit (Task 38)"). Also (added at the user's check, Task 41; rulings R50): **the user's observation (1) at SP7b's check on production**: a block placed across a fall and then removed leaves the gap. SP7b has no runtime flow (the reveal replays generated state, §5.5), so the fall flows again only with SP7c's activation by edits (master §4.11), as the user's "Elijo la B" has it: a cut flow recedes, and flows again when uncut (Exit evidence, "The user's check (Task 41)").
- **SP7d:** wallFront5 ("en el wallFront5 todavía se nota que el agua se corta demasiado pronto cuando esperaría que siguiese fluyendo hacia abajo") and the Task 47 fronts ("quedan aceptables, anotamos para SP7b"); `C7.waterWall`'s final definition and bound (its row `activeFrom` 'SP7d'; readings fast 718.9, quick 435.1 / 463.4, full 282.3 / 279.0 per km²); the coast's fill (Point 3 (a), the user's: recon-surface §2.3's G1 aquifer rule, or G2's sea-fed rule-made sources within the cap, keeping `DT1.settleReference` and `settleIsolated` 0), with `dryPitsBelowSea`, A1, B4 and the recorded `C7.waterWall` re-read; the `GENERATOR_VERSION` bump and its golden push, ordered against SP8b's; the reveal table recomputes with the generator (no SP7b part changes meaning); R5's margin as SP7c's note (the coast's fill adds water tops, so R5 is re-read on quick and full with it). Also (added at the user's check, Task 41; rulings R50): **the user's observation (3) at SP7b's check on production**, "Las cascadas a veces se cortan abruptamente": near `floodedCeiling2` (the eye about (175.3, 16.7, −138.6), facing about yaw 40-50) a flooded cave's spill down a cave staircase ends flat on a step. It is generated, not the reveal: its lower edge (x 180 … 184, y 13 … 15, z −148 … −144) sits at horizontal hop distance exactly 12 with bit 6 (`CAP_WATER` 12, `fluidRules.ts`' `ruleOffers`), with dry cave air on the next step. The distance accumulates across falls, so the cap cuts a staircase after about 8 steps. It joins the wallFront family (`C7.waterWall`). The proposal: reset the horizontal distance after a fall (as Minecraft's levels do, MC), with the `GENERATOR_VERSION` bump SP7d already owns; SP7c wakes such a front on an edit (O15) (Exit evidence, "The user's check (Task 41)").
- **SP8a** (added at Task 31): once cutout content can sit beside spring flows, (1) a face column K keeps toward a flow listed by a neighbour column survives that set's static remesh (§4.2's known gap; the plan's rulings R19 item (c)), so K's record must reference the neighbour sets its kept faces face; (2) R1's brute force (`bruteFaces`, `test/harness/refs.ts`) ignores SP5a's cutout-versus-fluid cull, so it is fixed with a fixture of glass beside a listed flow (rulings R18 item (1)); (3) `occludesDown` (`src/world/blocks/fluidRules.ts`, the eye's and the walk's ceiling-full test) reads the registry's tables while the mesher reads the injected `MeshTables`: if SP8a injects different tables, the eye and the walk must follow the mesh's, or they disagree by 1/9 of a block under such a block (rulings R25).
- **SP8b** (added at Task 31): SP8a's notes (1) and (2) when its decorate content (trees and plants beside falls) enters generation.
- **SP8c:** waterfall and lava-fall emitters can start their sound at the reveal (the table gives each voxel's arrival, except a truncated column, §3.5).
- **SP11:** R5's renderer lever (`depth` and light sampled in the shader from per-column textures; recon-surface §1.3) and R5's 0.1 aim (Point 2 (a), the user's); the Low, High and Ultra presets' simulation distance (4, 8, 8, clamped to RD); SP8a's note (3) if a preset changes which blocks are PASS opaque (opaque leaves at Low; added at Task 31); a note for mesh quality (added at the exit, Task 36's review, rulings R42 T5): a crack in the opaque mesh that predates SP7b, a thin sky-coloured dotted line on a stone face (probably a greedy-mesh T-junction), seen in SP7a's `review-waterfall2.png` and SP7b's `review-waterfall2-12s.png`; SP7b changes no opaque mesh.
- **The spills of standing water: a note, not owed, only if D31's stretch is dropped** (SP7c or SP11):
  - SP7b's committed scope shows them already flowing (the user's decision, Q2; §3.1).
  - After the approval the user asked for the falls spilled by lakes and caves to be animated too, without commitment: "Vale, intentaremos que también se animen las cascadas de lagos y cuevas. De momento sin compromiso". So SP7b attempts it as D31's stretch.
  - **If the stretch lands,** nothing is handed on. The coast's spill ramps were not asked for and stay static.
  - **If it is dropped,** it goes as a note to SP7c (if it fits the sim's own classification of standing water) or to SP11 (otherwise); the controller picks at the exit. The note carries the reason it was dropped and what was measured (`spillVoxels`, the cost, the classification's misses). It needs D31's third pass beyond D17's two phases, and F4's `standingAnimated` widened.
- **SP12:** extra lava reactions (via SP7c).

## 18. Cut line

May slip, in this order, each named in master §10's Default receivers and worded at the exit by whether it was taken:
1. **Fancy's damped facets** (D13) → SP11. The coast's facets stay as in the screenshots. **Only with the user's approval:** under Point 3 (a), which the user chose, D13 is SP7b's only coastFancy work, and coastFancy is in the brief's SP7b scope.
2. **The reveal leg LR** (D24) → SP11's performance pass. G1 with reveals is still read on every stream cell.
3. **The masked readers** (D8) → SP7c. The walk, the eye and aim read the final world during a reveal.
4. **Lava's reveal** → SP7c. Lava falls show complete, as in SP7a; water still reveals. **Only with the user's approval** (it would be Point 4 (c), which the user did not take): the brief's SP7b scope is "the natural reveal (approach B) for water and lava".

Each is cut whole. The plan builds all four unless one is cut: items 2 and 3 (this spec's proposals, approved with the cut line) by the controller, items 1 and 4 only by the user. The user chose the full L (Point 1), so the trimmed scope is not a path.

**The stretch (D31)** is outside this list and outside the 34 tasks. The controller may drop it at any point without the user, whole or in part (lava spills alone), and the user is told the outcome. It is dropped, not delayed, if the core runs late. Dropping it cuts no owed scope, and it is not named in the Default receivers; if dropped, it goes to SP7c or SP11 as a note (§17).

Not cuttable (the brief and master §10): the water reveal on both backends with its front caps, D30's cutout rule and the "not replayed" rules; the simulation-distance setting; the CI work item; the baselines and machine checks; R5's gate by the user's rounding rule (Point 2 (a)), with L1 and L2; the `riverMouth` link; F4; DT1 and the goldens unchanged; the Chrome cells.

## 19. Exit criteria

| criterion | checked by |
|---|---|
| the machine checks recorded (repos, memory, AC, PRIME, displays, load, the EC check with 26.04's healthy readings); `test/baselines.json` re-recorded with three consecutive gated passes; the OS baseline cells of f267c5f in `assets/sp7b/os-f267c5f/` (Chrome by the agent, Firefox by the user), none over its gate or each ruled by the user (§1.4) | Exit evidence; `npm run bench` |
| spring flows revealed and exact: F4's `arrivalMismatch`, `standingAnimated`, `finalBytes`, `isolated`, `springMisses`, `springFalseHits`, `truncatedColumns`, `endFaces`, `capOverlap` 0 | `npm run test:metrics:full`, CI |
| the generated world unchanged: `GENERATOR_VERSION` 10, 68 goldens unchanged (Bun, `?selftest=1` in Chrome and Firefox), `DT1.settleReference`, `settleIsolated` 0 | `git diff f267c5f -- test/goldens.json`; browsers; Bun |
| R5 on quick and full at the bound set at the checkpoint by Point 2 (a)'s rule (the measured reading rounded up to the next 0.05; a quick or full reading above 0.35 stopped for the user), `activeFrom` 'SP7b'; fast recorded; R1 0 with ceiling-full | metrics; the lock |
| L1, L3, R3, R7, E1-E6 and every other active part within its bounds; F1-F3 at 'SP7c', `C7.waterWall` at 'SP7d' (logged) | metrics; the lock |
| P1: every row within its gate and +30 % of the re-recorded baselines; `mesh.section` ≤ 1.0 / 2.5 ms; `reveal.frame` ≤ 0.25 ms p95; `decorate.column` recorded | `npm run bench` |
| no stutter: every G1, G1.enter and G2 cell re-measured on SP7b's code into `assets/sp7b/`, within its gate and judged against its OS cell (§13.4); LR's `revealP95` ≤ 16.7, `revealOver33` 0, `revealMainP95` ≤ 6, `revealGpuMB` ≤ 150; the sim = RD run recorded; Firefox recorded with LR (the user's run) | `g1.metric.ts`, `assets/sp7b/*.json` |
| the simulation distance: 2 to RD, default 6 clamped, live, restored after RD changes; on the start screen | unit tests; the smoke |
| the smoke's reveal and settings steps green | `node test/tools/uiSmoke.ts` |
| build, tests and full metrics green with SP7b's rows active | `npm run build && npm test && npm run test:metrics:full` |
| CI ≤ 6 min 0 s on the last two cold runs before the exit commit, 20 jobs, no sample reduction, no gate loosened; each run's job table recorded | GitHub Actions |
| production, headful: Chrome by the agent under §13.4's conditions with the EC CPU-cap check; Firefox by the user | §13.6 |
| the review links and shot sequences in `assets/sp7b/`, `riverMouth` included | Exit evidence; `uiSmoke.ts --shots` |
| the master amendments pinned in 'master spec amendments (SP7b §16)'; every obligation of §20 placed | `npm test` (arch); §20 |
| **the user's check:** waterfalls and an abyss lava fall seen falling the first time and not again; the coast at the screenshots' positions; a flooded cave meeting its ceiling; a river mouth; the Simulation distance setting (§13.6) | the user's evaluation |

**Not an exit criterion: D31's stretch.** Whether it lands or is dropped, no row above depends on it, and its spill parts gate nothing. Every row above must hold with it in place; if it would turn one red, it is dropped. Exit evidence records the outcome: if it landed, its recorded parts and its links; if it was dropped, the reason and the SP that receives the note (§17).

The exit commit says in `CLAUDE.md` and `README.md` that SP7b is implemented and awaits CI, the production check and the user's check; the commit after them sets SP7b complete ("docs: SP7b complete").

## 20. Where every obligation lands

Ids: O1-O50 are recon-obligations §1's rows; B1-B14 are critic §B's gaps; V1-V5 are recon-reveal §7's hard problems; S1-S3 are recon-surface §5's items; BC1-BC6 are the builder check's questions (`.superpowers/sp7b/builder-check.md`); "→ X" means handed on, with the reason.

| id | obligation | lands |
|---|---|---|
| O1 | SP7b's header (M:1989) | rewritten: §16 item 2 (L; SP7a); SP7c takes the old title, item 3; deps §15.1 |
| O2 | M:1990's contents | → SP7c (§16 item 3); "sim distance" in SP7b as the setting (§8) |
| O3 | "break a lake rim and watch it drain" (M:1991) | → SP7c's deliverable; SP7b's own: §16 item 2 |
| O4 | Received from SP5c (M:1992) | → SP7c (§16 item 3); MST:2037, :3499, :4145 moved (§15.1) |
| O5 | the runtime sim on `fluidRules.ts` | → SP7c (§17) |
| O6 | drains | → SP7c (§17; critic B1) |
| O7 | reactions and `obsidian` | → SP7c (§17) |
| O8 | the caps (12 / 14; 8k) | → SP7c (§17; critic B2) |
| O9 | sim distance | §8, D10 (the setting, bounding the reveal; default 6, Point 6 (a)); → SP7c bounding the sim; §16 items 8-9 |
| O10 | the trailer's ticks | → SP7c (§17; critic B4) |
| O11 | coalescing and the remesh throttle | → SP7c; the reveal needs no remesh (D20) |
| O12 | paste, cut and move ticks, the 8k cap | → SP7c |
| O13 | the ghost drawing fluids | → SP7c |
| O14 | the flood scenario (L15), F1's tick log, F2, F3 | → SP7c; SP7b's leg is LR (D24, §16 item 13); M:1983's "(→ SP7b)." for the flood amended (§16 item 16) |
| O15 | truncated fronts wake on an edit | → SP7c |
| O16 | the current's push | → SP7c (no code exists) |
| O17 | buckets placing flowing water (scheduling ticks) | → SP7c |
| O18 | policy B; risk 10's wording | → SP7c (not needed); §16 item 14 |
| O19 | a pasted generated waterfall flows | → SP7c (SP7b shows it static: no table entries) |
| O20 | `C7.waterWall`'s final definition and bound; Task 47's fronts; wallFront5 | → SP7d (§17, §16 item 4); `activeFrom` 'SP7d' (§15.1, the user's LOOSEN); M:1983's mid-line hand-off amended (§16 item 16) |
| O21 | R5's gate and lever | §9.1-§9.3, D25, Point 2 (a) (the bound by the rounding rule; the 0.1 aim and the renderer lever → SP11); §13.2; §16 item 11 |
| O22 | coastFancy | §9.4-§9.5, D13, D14, Point 3 (a): the fill → SP7d; §16 item 18 |
| O23 | a larger flooded-cave example | → SP7c (the brief); SP7b's `floodedCeiling` may serve (§13.6) |
| O24 | a `riverMouth` link | §10, D15 |
| O25 | the CI work item | §2, D26 |
| O26 | cut line "lava reactions beyond obsidian and cobblestone"; receivers; SP12's line | → SP7c (§16 items 3, 15); SP7b's own cut line §18 |
| O27 | the MVP line | → after SP7c (§16 item 3) |
| O28 | the exit F1-F3, DT1 sim, P1 tick | → SP7c (§15.1, §16 items 3, 6); SP7b's exit §19 |
| O29 | D18 | §16 item 7 |
| O30 | §4.11 | §16 item 9 (heading, the reveal paragraph, the limits); rules → SP7c |
| O31 | §4.12 step 2 "(SP7b)" | §16 item 9 → SP7c |
| O32 | F1-F3 rows | → 'SP7c' (§15.1); §16 item 6 |
| O33 | DT1 with the sim's diffs | → SP7c; SP7b keeps DT1's settle parts at 0 (§13.2) |
| O34 | P1 tick; the DoD's +30 % | tick → SP7c; +30 % on the re-recorded baselines (§1.2, §13.3) |
| O35 | critical path, parallelism, visible value | §16 item 20: the critical path unchanged, SP8b's dependencies unchanged, the MVP line after SP7c (the controller's call (i), accepted with "Ok a todo") |
| O36 | risk 15 | §16 item 14 |
| O37 | risk 9; a reveal risk | risk 9 unchanged; risk 16 new (§16 item 14) |
| O38 | §3.14 "for SP7b's reactions" | §16 item 12 |
| O39 | A2's row | §16 item 6 |
| O40 | SP8a's "SP5a-SP7b" | §16 item 20 |
| O41 | §1's module layout | §16 item 17; the module layout above |
| O42 | §4.4 as built | §9.2-§9.3, §4.1-§4.2; §16 item 10 |
| O43 | fluid rule unit tests (drain, reactions) | → SP7c |
| O44 | the HUD's sim TPS and tick ms | → SP7c |
| O45 | S7a's cut item 3 | delivered in SP7a; nothing moved |
| O46 | S7a §20's sim rows (O8, O10, O11, O13-O16, O26, O42, O62-O64, O71, O73, O79, O80, O90-O92) | → SP7c |
| O47 | SP7a's user check items 1-5 | 1 coastFancy: §9.5, Point 3 (a); 2 wallFront5: → SP7d; 3 flooded-cave example: → SP7c; 4 night-vision fog: SP11 (unchanged); 5 `riverMouth`: §10 |
| O48 | `SubProjectId` gains SP7c, SP7d | §15.1; §16 item 5 |
| O49 | the split paragraph | §16 item 1 |
| O50 | the brief's master amendments | §16 items 1-21 |
| B1 | runtime reader, contacts, drain; non-proto sources | → SP7c (§17) |
| B2 | runtime distance caps | → SP7c (§17) |
| B3 | items the sim cannot fix (waterWall, wallFront5, R5, coastFancy) | R5 and coastFancy's facets by the mesher here (§9); waterWall, wallFront5, the coast's fill → SP7d |
| B4 | tick encoding | → SP7c (§17) |
| B5 | Apply and older generators vs ticks | → SP7c (§17); the reveal table recomputes with D (§3.3) |
| B6 | relight budgets | → SP7c (§17); the reveal does no relight (§6) |
| B7 | remesh granularity and priority | → SP7c (§17); the reveal remeshes nothing (D20) |
| B8 | sim distance has no home in code | §8 (`WorldSettings.simDistance`, `GraphicsPreset.simDistance`) |
| B9 | undo and history | → SP7c (§17) |
| B10 | old saves' dry pockets; contacts | → SP7c (§17); comments updated (§15.1) |
| B11 | X-ray tint during flow | accepted (§5.4) |
| B12 | master pins | §15.1, §16 |
| B13 | multiplayer | out (M:61) |
| B14 | buckets "flowing water" | → SP7c (O17) |
| V1 | an exact, window-independent arrival without goldens | §3.2-§3.5, D16-D19; F4 (§13.1) |
| V2 | the GPU mechanism for both fluids | §4, D20 (index writes) |
| V3 | light is final | §6, D6, Point 4 (a) |
| V4 | "first time" without changing saves; T0 | §5, D3-D5, Points 5 (a) and 6 (a) |
| V5 | consistency with what the player touches; the bench's clock | §7, D8; §4.5; the clock is frame dt, not deterministic, accepted for G1 (§5.4) |
| S1 | coastFancy's cause corrected | §9.5; §16 item 18; Point 3 (a) |
| S2 | R5 to the user | Point 2 (a), decided; §9.1 |
| S3 | the riverMouth search | §10 |
| BC1 | approach B as built: index writes per arrival step, one static remesh per column after its reveal | Q1, accepted; D20, D21, §4.3-§4.5; cost in LR (§13.4) and `reveal.frame` (§13.3) |
| BC2 | the six Points | "Points the user decided" (Points 1-6, the recommendations) |
| BC3 | R5's bound ahead of the checkpoint | Point 2 (a)'s rounding rule, pre-approved; a quick or full reading above 0.35 stops for the user (§9.1, §15.1) |
| BC4 | the critical path and the dependencies | the controller's call (i), accepted: §15.1 `SP_DEPS`, §16 item 20 |
| BC5 | spills of standing water | Q2, the user's: not animated in the committed scope (D2, §3.1); the falls spilled by lakes and caves are D31's optional stretch (the row below) |
| Q2+ | the user's request after the approval, without commitment: "Vale, intentaremos que también se animen las cascadas de lagos y cuevas. De momento sin compromiso" | D31, an optional stretch (about 2-4 tasks, outside the 34), attempted after the core reveal, the surface work and the R5 checkpoint, before the exit docs; §3.1; F4's `standingAnimated` widened and the spill parts recorded only (§13.1); not an exit criterion (§19); the controller may drop it without the user (§18); if dropped → SP7c or SP11 as a note (§17, §16 item 21); the user is told the outcome |
| BC6 | cutout faces beside a hidden flow | the controller's call (ii), accepted: D30, §4.2; `cutoutKept` and `endFaces` (§13.1); the unit test (§13.5) |
| brief | baselines after Ubuntu 26.04 (the bench; the Chrome and Firefox cells) | §1, D27; the Firefox cell §1.4 |
| brief | "Waterfalls visible but not everywhere"; "abrupt cuts" | unchanged generation (SP7a's gates stand); the reveal ends in the generated state (F4) |

## Exit evidence

(Filled during and at the exit: the machine checks on Ubuntu 26.04.1 and the healthy EC readings; the Node bench re-recorded; `measureChrome` under Wayland and its mode; the OS baseline cells of f267c5f and the user's Firefox run; CI's measured runs and job tables; F4's parts; the R5 checkpoint; the bench rows and LR; every Chrome cell on SP7b's code against its gate and its OS cell; the review links and shot sequences; the cut line and D31's outcome; the full-tier run; the exit's CI runs.)

### The machine on Ubuntu 26.04.1 (Task 2)

§1.1's checks, read-only, in its order, on 2026-11-28 at 18:18-18:22 (CET) on the branch at 3b03ab7: nothing was installed, enabled, switched or configured; the only processes started were the check's own busy threads (`node -e 'for(;;);'`), each stopped by its recorded PID after 16 s. Session: GNOME on Wayland (`loginctl`: `Type=wayland`, seat0, `LockedHint=no`; `WAYLAND_DISPLAY=wayland-0`, XWayland on `DISPLAY=:0`).

| check | expected | reading |
|---|---|---|
| third-party apt sources | Chrome's and NVIDIA's still present after the release upgrade | `grep -rl 'dl.google.com\|nvidia' /etc/apt/sources.list.d/` → `google-chrome.sources` only; it is present but carries `Enabled: no` (disabled by the release upgrade), so `apt-cache policy google-chrome-stable` lists only the installed 158.0.8127.88-1 from `/var/lib/dpkg/status` (priority 100), no repository candidate. No NVIDIA source exists: the driver is Ubuntu's own `nvidia-driver-595-open` 595.99.02-0ubuntu0.26.04.1 (`resolute-updates/restricted`). Left as found (read-only); Chrome stays at 158.0.8127.88 until the source is re-enabled, which keeps every SP7b Chrome cell on one version |
| `free -m` | ≥ 6,000 MB available; total 15,197 MB | total 15,197 MB, 10,558 MB available (swap 4,095 MB, 51 used); `MemTotal` 15,561,976 kB |
| the kdump reservation | `crashkernel` 512 MB | `crashkernel=2G-4G:320M,4G-32G:512M,32G-64G:1024M,64G-128G:2048M,128G-:4096M`; `/sys/kernel/kexec_crash_size` 536,870,912 B (512 MB) |
| `/sys/class/power_supply/ADP1/online` | 1 | 1 (read before each EC pass too) |
| `prime-select query` | on-demand | on-demand |
| displays (`gdbus` Mutter `GetCurrentState`, read only) | eDP-1 at 240.001 Hz; HDMI-1 at 143.6 Hz, primary | eDP-1 (SHP LQ156M1JW03) 1920 × 1080 @ 240.001 Hz (240.0008), logical (0, 0), scale 1.0, **not primary**; HDMI-1 (AUS VG249Q1R) 1920 × 1080 @ 143.600 Hz (143.5998), logical (1920, 0), scale 1.0, **primary**; layout mode 1 (logical) |
| 1-minute load | < 1 | 0.30 (`/proc/loadavg` 0.30 1.25 3.05; 0.23 right before the first EC pass) |
| versions | kernel 7.0.0-44, Node 24.21, Chrome 158, Firefox 161, NVIDIA 595.99.02 | `uname -r` 7.0.0-44-generic; `node -v` v24.21.0; Google Chrome 158.0.8127.88; Mozilla Firefox 161.0; `nvidia-smi` driver 595.99.02 |
| the EC check, 6 threads (top-6 mean at 5 / 10 / 14 s) | no cap: not falling to 1.6-1.8 GHz | pass 1 (18:19:35): 4.084 / 4.100 / 4.100 GHz at 65 / 68 / 70 °C; pass 2 (18:20:50): 4.100 / 4.100 / 4.100 GHz at 68 / 70 / 71 °C |
| the EC check, 20 threads (top-20 mean at 5 / 10 / 14 s) | no cap: not near 1.3 GHz below 70 °C | pass 1 (18:19:55): 3.595 / 3.780 / 2.896 GHz at 78 / 79 / 60 °C (the 5 s sample's slowest core 0.400 GHz, a thread still being scheduled; 3.30-4.10 at 10 s, 2.60-3.10 at 14 s); pass 2 (18:21:27): 3.780 / 3.780 / 2.833 GHz at 75 / 79 / 60 °C (2.60-3.00 at 14 s) |

`x86_pkg_temp` is the package temperature (the hottest zone of the six read the same within 2 °C); `package_throttle_count` stayed at 1,030 through all four passes; the governor `powersave` (intel_pstate), the platform profile `performance`. No cap's signs (§1.1): the 6-thread mean held 4.1 GHz for the whole 16 s, and the 20 threads ran at PL2 (3.6-3.8 GHz) for about 10 s and were leaving it for PL1 at 14 s (2.8-2.9 GHz at 60 °C), as after the 2026-11-16 reset (the global notes: 3.5-3.7 GHz briefly, then PL1).

**The healthy readings on 26.04.1, the reference for every later EC check in SP7b** (rulings P1): **6 threads 4.10 GHz (top-6 mean) at 68-71 °C; 20 threads 3.6-3.8 GHz to 10 s, then 2.8-2.9 GHz at 14 s at 60 °C (top-20 mean)**. Beside them: rulings R6's 2026-11-28 figures after the user's EC reset (the controller's check at 00:03: 6 threads 4.10 GHz, 20 threads 2.32-2.37 GHz at 60 °C) and 24.04's (2026-11-24: 6 threads 2.9-3.1 GHz at about 70 °C, 20 threads 2.2-2.3 GHz at 62-64 °C). The 6-thread figure agrees with R6's; the 20-thread 14 s sample sits above R6's, the package not yet settled at PL1 when it is taken (the 16 s window ends inside the PL2-to-PL1 descent), so a later 20-thread 14 s reading between about 2.2 and 2.9 GHz at about 60 °C is healthy too. A cap is still read by §1.1's signs alone (20 threads near 1.3 GHz below 70 °C, 6 threads falling to 1.6-1.8 GHz, or AC offline); a later 6-thread mean well below 4.1 GHz below 70 °C without those signs goes to the controller with its readings (rulings P1).

### The bench after the upgrade (Task 3)

§1.2's protocol on 2026-11-28 at 18:40-19:18 (CET) on the branch at f6b3085, no code changed. Every command ran as `flock .superpowers/sdd/heavy.lock systemd-run --user --scope -q -p MemoryMax=6G -p MemorySwapMax=512M npm run bench|bench:record`, each right after its own EC check (6 then 20 own busy threads, 16 s each, sampled at 5, 10 and 14 s while busy, stopped by their PIDs), with `free -m` ≥ 6,000 MB available (10,596-11,966 MB) and, except the first drift run, the 1-minute load ≤ 1.5 (0.87-0.95 at each start). Each run took 143.7-145.2 s inside vitest.

**EC checks** (top-N mean at 5 / 10 / 14 s; AC online read 1 before each): no cap's signs on any of the six (§1.1, rulings P1).

| before | 6 threads | 20 threads |
|---|---|---|
| the drift run (18:40) | 4.080 / 4.100 / 4.100 GHz at 67 / 71 / 71 °C | 3.780 / 3.780 / 2.891 GHz at 78 / 81 / 60 °C |
| the record (18:44) | 4.094 / 4.071 / 4.075 GHz at 68 / 70 / 70 °C | 3.780 / 2.892 / 2.892 GHz at 78 / 58 / 58 °C |
| gated run 1 (18:54) | 4.100 / 4.100 / 4.090 GHz at 67 / 68 / 68 °C | 3.780 / 3.780 / 2.900 GHz at 77 / 79 / 59 °C |
| gated run 2 (18:59) | 4.091 / 4.100 / 4.100 GHz at 67 / 67 / 70 °C | 2.900 / 2.869 / 2.888 GHz at 57 / 57 / 57 °C |
| gated run 3 (19:04) | 4.100 / 4.100 / 4.081 GHz at 68 / 68 / 70 °C | 2.900 / 2.893 / 2.900 GHz at 56 / 56 / 56 °C |
| the drift run repeated (19:12) | 4.092 / 4.090 / 4.099 GHz at 70 / 68 / 68 °C | 3.776 / 3.766 / 2.894 GHz at 75 / 77 / 57 °C |

The 6-thread mean held Task 2's 4.10 GHz every time; the 20 threads ran at PL2 (3.78 GHz) for 5-10 s or, when the previous bench had just spent the package's PL2 budget (runs 2 and 3), at PL1 from the start, 2.87-2.90 GHz at 56-60 °C: inside Task 2's healthy 2.2-2.9 GHz at about 60 °C. `package_throttle_count` did not move during any EC check (2,076, 2,351, 2,646, 3,244, 3,646, 3,937 before each), and rose only during the bench runs themselves (the power limits under a whole-core load, not the EC cap).

**1. The drift** (`npm run bench` against the 2026-11-27 baselines; evidence, not a gate). The first run (18:41) was started right after its EC check, before the 1-minute load had fallen back to ≤ 1.5; it passed every gate against the 2026-11-27 baselines (rows −5.9 % `paste.max` to +7.6 % `map.tile.b256.relief`, kill criterion 0.849), and it is kept only as a cross-check. The drift of record is the repeat at 19:15 under every condition (load 0.87), after the record and on the same code: its rows' ratios, which the bench prints whatever baseline it gates against, are compared below with the 2026-11-27 record (the table's "drift run" column). The calibration kernel read 0.636 ns per evaluation in both, the same as the 2026-11-27 record, so the clock did not move with the upgrade; the rows moved between −7.7 % (`paste.max`) and +5.3 % (`caveBiome.column`), far inside the +30 % ratio gate; the kill criterion read 0.826 (baseline 0.844; gate 1.6). Its absolute gates (reading against gate): P1 column p50 0.341 / p95 (through p99) 0.472 ms (0.7 / 1.2); `terrain.real` 10.065 / 15.366 (13 / 20); `aquifer.column` 0.297 / 0.998 (1.0 / 2.5); `slice.vertical128` p50 117.193 (300); `slice.partWorst` 63.409 (250); `session.commitMaxTree` 3.404 (4); `terrain.islands` 11.407 / 18.550 (14.5 / 26.5); `light.column` 3.157 / 4.828 and `light.column.lava` 3.541 / 4.051 (4 / 8); `mesh.section` 0.336 / 0.786 (1.0 / 2.5); `relight.edit` p99 0.487 (3); `persist.flush` p99 0.795 (2); `paste.max` p99 140.116 (800); `paste.maxLit` p99 235.680 (1,600); `slice.caves128` 245.823 (300); `slice.biome3d128` 240.146 (300). Gated against the new record it also passed (a fourth consecutive pass).

**2. The record** (`npm run bench:record`): no absolute gate failed, so it wrote `test/baselines.json`: `date` 2026-11-27 → 2026-11-28, `killRatio` 0.844 → 0.846, and the 45 kernels; `machine` (12th Gen Intel(R) Core(TM) i7-12700H) and `node` (v24.21.0) unchanged. Its absolutes: P1 column 0.355 / 0.543 ms; `terrain.real` 10.078 / 15.563; `aquifer.column` 0.303 / 1.018; `terrain.islands` 11.260 / 18.060; `light.column` 3.135 / 4.762; `light.column.lava` 3.567 / 4.065; `mesh.section` 0.341 / 0.818; `relight.edit` p99 0.475; `persist.flush` p99 0.799; `paste.max` p99 150.614; `paste.maxLit` p99 245.117; `slice.caves128` 250.744; `slice.biome3d128` 241.851. `density.corner`'s ×1.089 (S7a:1830) resets with it: recorded at 3,620.003 (2026-11-27: 3,885.241).

**3. Three passes**: gated `npm run bench` runs 1, 2 and 3 passed in a row (3 of 3; rulings R22's protocol), each against the new record. The largest rise over the record per run: `density.corner` +8.9 % (run 1), `decorate.column` +4.3 % (run 2), `map.tile.b256.relief` +4.3 % (run 3); the kill criterion 0.829 / 0.847 / 0.846. Their absolutes, runs 1 / 2 / 3: P1 column p50 0.341 / 0.340 / 0.351, p99 0.490 / 0.480 / 0.490 ms; `terrain.real` p50 10.177 / 10.038 / 10.029, p99 15.760 / 15.719 / 15.533; `aquifer.column` p99 1.004 / 1.039 / 1.007; `terrain.islands` p99 17.893 / 18.200 / 18.606; `light.column.lava` p50 3.517 / 3.529 / 3.586; `mesh.section` p50 0.330 / 0.334 / 0.339, p99 0.767 / 0.779 / 0.770; `session.commitMaxTree` p50 3.302 / 3.299 / 3.356; `slice.caves128` 243.508 / 243.777 / 250.403; `paste.maxLit` p99 243.800 / 244.590 / 238.779.

Every row's ratio (`calibration.fmix32` = 1; the gate is +30 % over the recorded ratio):

| row | ratio 2026-11-27 | drift run | change | recorded 2026-11-28 | gated 1 / 2 / 3 vs the record |
|---|---|---|---|---|---|
| `calibration.fmix32` | 1 | 1 | +0.0 % | 1 | +0.0 % / +0.0 % / +0.0 % |
| `lattice3.slice` | 35.069 | 35.136 | +0.2 % | 35.034 | −0.7 % / +0.2 % / +0.2 % |
| `perm512.slice` | 43.097 | 42.527 | −1.3 % | 43.114 | −1.2 % / −0.5 % / −0.5 % |
| `lattice3.random` | 35.521 | 35.987 | +1.3 % | 35.634 | +0.3 % / −0.3 % / −0.2 % |
| `perm512.random` | 42.108 | 43.693 | +3.8 % | 42.14 | +2.3 % / −0.4 % / −0.2 % |
| `normal.z2.climateC` | 500.475 | 498.057 | −0.5 % | 499.797 | +1.0 % / +0.1 % / −0.3 % |
| `normal.z3.density3d` | 339.876 | 339.933 | +0.0 % | 347.296 | −1.7 % / −1.3 % / +1.1 % |
| `spline.offset` | 70.323 | 69.94 | −0.5 % | 70.255 | +0.0 % / −0.3 % / +0.1 % |
| `spline.mix3` | 136.411 | 136.561 | +0.1 % | 136.447 | +0.3 % / −0.0 % / +0.0 % |
| `detErf` | 4.901 | 4.903 | +0.0 % | 4.897 | +0.1 % / +0.2 % / +0.2 % |
| `stageHashes.genKey` | 829444.565 | 829141.661 | −0.0 % | 834255.368 | −0.0 % / −1.0 % / −0.1 % |
| `column.point` | 24461.45 | 24014.23 | −1.8 % | 27041.911 | −1.5 % / −8.0 % / −5.9 % |
| `column.sample` | 542042.047 | 535408.519 | −1.2 % | 557035.618 | −3.8 % / −4.1 % / −1.1 % |
| `map.tile.b64.biome` | 487706605.336 | 488798369.842 | +0.2 % | 497330479.574 | −0.7 % / +0.2 % / +2.0 % |
| `map.tile.b16.relief` | 473784548.994 | 473918788.049 | +0.0 % | 483087382.928 | −0.9 % / −0.2 % / +1.9 % |
| `worker.configure` | 5686026.847 | 5713881.538 | +0.5 % | 5732699.478 | −0.9 % / +0.0 % / −0.5 % |
| `map.tile.b256.biome` | 77432393.849 | 79584945.625 | +2.8 % | 80451749.862 | +4.4 % / −3.0 % / +1.5 % |
| `map.tile.b256.relief` | 80563628.01 | 80084249.163 | −0.6 % | 81477715.882 | −1.6 % / +0.7 % / +4.3 % |
| `store.alloc` | 244.13 | 244.201 | +0.0 % | 246.321 | −0.5 % / +0.0 % / −0.1 % |
| `density.corner` | 3885.241 | 3935.759 | +1.3 % | 3620.003 | +8.9 % / +3.9 % / +1.2 % |
| `density.cornerInlined` | 1293.364 | 1295.772 | +0.2 % | 1290.303 | −1.1 % / −0.4 % / +2.2 % |
| `terrain.real` | 15622927.561 | 15804572.616 | +1.2 % | 15812462.45 | +1.1 % / −0.3 % / −0.3 % |
| `aquifer.column` | 466034.301 | 466744.693 | +0.2 % | 476210.258 | −0.5 % / +0.1 % / −3.0 % |
| `caveBiome.column` | 406898.133 | 428447.877 | +5.3 % | 414362.571 | −2.8 % / −1.3 % / +0.2 % |
| `surface.column` | 2204565.206 | 2211316.142 | +0.3 % | 2258953.416 | −2.8 % / −2.8 % / −3.8 % |
| `slice.vertical128` | 184219910.105 | 183882089.429 | −0.2 % | 182804783.056 | −0.1 % / +0.0 % / +0.7 % |
| `slice.horizontal128` | 1509607812.044 | 1507097776.941 | −0.2 % | 1508062422.164 | −0.1 % / −0.6 % / +0.3 % |
| `slice.partWorst` | 103524019.279 | 99567803.935 | −3.8 % | 103675702.293 | −3.2 % / −2.1 % / −1.3 % |
| `session.commitMaxTree` | 5185543.855 | 5343736.251 | +3.1 % | 5248669.057 | −1.2 % / −1.3 % / +0.4 % |
| `terrain.islands` | 17603465.998 | 17898170.596 | +1.7 % | 17681022.681 | −1.6 % / +0.2 % / −0.5 % |
| `light.column` | 4999060.372 | 4953749.488 | −0.9 % | 4922556.795 | +0.9 % / −0.9 % / +0.3 % |
| `light.column.lava` | 5545349.621 | 5560422.461 | +0.3 % | 5599962.821 | −1.3 % / −1.0 % / +0.5 % |
| `decorate.column` | 1851482.34 | 1805143.067 | −2.5 % | 1813490.653 | +0.9 % / +4.3 % / +0.1 % |
| `mesh.section` | 521935.531 | 527384.917 | +1.0 % | 536186.503 | −3.5 % / −2.2 % / −0.6 % |
| `relight.edit` | 38752.528 | 38383.421 | −1.0 % | 37406.522 | +2.6 % / +3.1 % / +2.2 % |
| `persist.flush` | 1153649.864 | 1151615.632 | −0.2 % | 1155963.389 | +0.3 % / −0.1 % / −0.4 % |
| `paste.max` | 231628838.117 | 213865068.759 | −7.7 % | 226677852.619 | +0.8 % / +1.0 % / −3.7 % |
| `paste.maxLit` | 387035465.62 | 363632199.666 | −6.0 % | 376034216.152 | −0.9 % / +0.2 % / −0.8 % |
| `terrain.caves.warm` | 14666462.503 | 14813141.202 | +1.0 % | 14813991.723 | −2.1 % / +0.9 % / −1.3 % |
| `carver.paths` | 39176.74 | 39937.767 | +1.9 % | 39711.411 | −1.5 % / +0.4 % / −1.6 % |
| `mesh.xray` | 118805.207 | 118236.558 | −0.5 % | 118663.876 | −0.0 % / +0.0 % / +0.0 % |
| `slice.caves128` | 387000915.931 | 386003255.837 | −0.3 % | 393730686.531 | −2.8 % / −2.7 % / −0.1 % |
| `slice.biome3d128` | 371501810.587 | 377089794.543 | +1.5 % | 379840385.99 | −3.4 % / −3.2 % / −0.9 % |
| `cull.walk.rd12` | 548869.496 | 545690.952 | −0.6 % | 555910.847 | −1.6 % / −1.6 % / −1.7 % |
| `cull.walk.rd16` | 1003131.214 | 1005423.089 | +0.2 % | 1002713.052 | +0.2 % / −0.1 % / +0.3 % |

### `measureChrome` under Wayland (Task 4)

On 2026-11-29 at 00:53-01:55 (CET) on the branch at 6912663, after the user made eDP-1 the primary display (Mutter: eDP-1 at (0, 0) primary, HDMI-1 at (1920, 0) not primary; PRIME on-demand, AC online, `LockedHint=no`). **Mode: native Wayland** (no `--ozone-platform x11`). Two Iris `--probe-only` runs (`--route bench --gpu iris`) read a display-interval median of 4.200 ms and 4.200 ms over 240 rAF intervals (p5 4.100, p95 4.300): inside 4.165 ± 0.05 and stable, so the XWayland fallback was not needed. The RTX `--probe-only` run gave `ANGLE (NVIDIA, Vulkan 1.4.329 (NVIDIA GeForce RTX 3060 Laptop GPU))`, so `gpuMatches` holds with the existing `NV_OFFLOAD` and `__EGL_VENDOR_LIBRARY_FILENAMES` was not added; its median was 4.200 ms. Each run came right after an EC check with no cap's signs (6 threads 4.04-4.10 GHz at 67-71 °C; 20 threads 3.76-3.78 GHz to 10 s, then 2.87-2.90 GHz at 58-62 °C at 14 s), with load ≤ 1.0 and the hottest zone at 42 °C. Sanity checks on Chrome 158: uiSmoke 598/598 (`?selftest=1` 68/68 goldens, IndexedDB 10/10); `mapLatency` all gated runs pass (biome and relief max ≤ 249.9 ms, no blank draw); Bun goldens 68/68 (Bun 1.4.5); `npm run typecheck && npm test` green (7506 passed, 1 expected fail, 17 skipped).

### The OS cells of f267c5f (Task 5)

Every Iris Chrome route measured on **f267c5f** under Ubuntu 26.04.1 (§1.4), twice each (rulings P7), on 2026-11-29 at 02:03-03:07 (CET) by the agent. f267c5f's tree was exported read-only into the session scratchpad (`git archive f267c5f`), `npm ci` there, and Task 4's `test/tools/measureChrome.ts` copied over its own, with Task 4's `test/unit/measureChrome.test.ts` beside it so that the export's `npm run build` (typecheck first) compiles: the built app (`index-C6xAMIYE.js`) is f267c5f's (`src/`, `index.html`, `vite.config.ts`, `public/` and the lockfile compared byte for byte with `git show f267c5f:…`). Built once, then every run `--skip-build` from the export (its own preview on a free port, its own headful Chrome and `mktemp` profile, a cold driver shader cache: `MESA_SHADER_CACHE_DISABLE=true` in that Chrome's environment only). **Mode: native Wayland** (Task 4; `ozonePlatform` `wayland` in every file). The second run of each route is committed in `assets/sp7b/os-f267c5f/`; both runs' raw files and logs are in `test/metrics/.out/task5/` (git-ignored).

**Conditions**, read-only right before each run, each run under the heavy lock: PRIME on-demand; eDP-1 the primary display (Mutter `GetCurrentState`: eDP-1 at (0, 0) primary, 240.001 Hz; HDMI-1 at 143.600 Hz beside it); the Wayland session `LockedHint=no`; AC online; at least 11,200 MB available; the 1-minute load ≤ 1.0 and `x86_pkg_temp` below 65 °C at each start (waited down in a bounded loop after the EC check); nothing else of the agent's running. Every run's pacing probe read a median of 4.200 ms (p5 4.100, p95 4.200-4.300) and every run's own `displayIntervalMs` read **4.165** (rulings R11 (c): the run's median over its whole frame stream; the probe's 4.200 is the 100 µs quantisation of native Wayland's rAF timestamps), with frame p50 and p95 4.165 in every timed block: the window paced at 240 Hz on eDP-1 (fullscreen at 0, 0, 1920 × 1080, viewport 1920 × 1080 @ 1), never at 6.9 ms. Renderer `ANGLE (Intel, Mesa Intel(R) Iris(R) Xe Graphics (ADL GT2), OpenGL ES 3.2)`, Chrome 158.0.8127.88, RegionBatch.

**The EC check** (rulings R6, P1) right before each run: 6 own busy threads, then 20, 16 s each, the top-N cores' `scaling_cur_freq` sampled at 5, 10 and 14 s while busy, each thread stopped by its PID. No cap's signs on any of the eight; `package_throttle_count` did not move during any check (it rose only during the bench runs, the power limits under the bench's own load).

| run | EC check | 6 threads (5 / 10 / 14 s) | 20 threads (5 / 10 / 14 s) | at the start: load, `x86_pkg_temp`, hottest zone | load at the end | exit |
|---|---|---|---|---|---|---|
| flight 1 | 02:03 | 4.100 / 4.073 / 4.100 GHz at 68-71 °C | 3.780 / 3.780 / 2.873 GHz at 76 / 79 / 60 °C | 0.99, 45 °C, `TCPU_PCI` 42 °C | 1.15 | 0 |
| flight 2 (committed) | 02:07 | 4.097 / 4.100 / 4.103 GHz at 74-75 °C | 3.780 / 2.887 / 2.900 GHz at 80 / 63 / 62 °C | 0.86, 44 °C, `x86_pkg_temp` 46 °C | 1.57 | 0 |
| bench 1 | 02:11 | 4.038 / 4.080 / 4.084 GHz at 75-77 °C | 3.771 / 2.878 / 2.896 GHz at 83 / 62 / 62 °C | 0.89, 42 °C, `TCPU_PCI` 45 °C | 1.94 | 0 |
| bench 2 (committed) | 02:23 | 4.103 / 4.094 / 4.100 GHz at 79-82 °C | 2.895 / 2.894 / 2.894 GHz at 64-66 °C | 0.95, 47 °C, `TCPU_PCI` 47 °C | 2.16 | 0 |
| bench w4 1 | 02:34 | 4.100 / 4.100 / 4.100 GHz at 82 °C | 2.878 / 2.889 / 2.900 GHz at 66 °C | 0.98, 46 °C, `TCPU_PCI` 46 °C | 1.81 | 0 |
| bench w4 2 (committed) | 02:46 | 4.046 / 4.100 / 4.100 GHz at 81-82 °C | 2.900 / 2.900 / 2.890 GHz at 64-66 °C | 0.87, 48 °C, `x86_pkg_temp` 47 °C | 1.80 | 0 |
| enter 1 | 02:59 | 4.100 / 4.100 / 4.100 GHz at 81 °C | 2.882 / 2.893 / 2.889 GHz at 64 °C | 0.93, 48 °C, `TCPU_PCI` 47 °C | 4.56 | 0 |
| enter 2 (committed) | 03:03 | 4.083 / 4.100 / 4.069 GHz at 78-79 °C | 2.894 / 2.886 / 2.900 GHz at 62-63 °C | 0.93, 44 °C, `TCPU_PCI` 45 °C | 3.50 | 0 |

The 6-thread mean held Task 2's 4.10 GHz every time; the 20 threads ran at PL2 for 5-10 s or, right after a bench, at PL1 from the start (2.88-2.90 GHz at 62-66 °C), inside Task 2's healthy range. The tool's end-of-run load warning fired only on bench 1 (2.11), bench 2 (2.26), enter 1 (4.96) and enter 2 (3.80), from the bench's and the enter route's own workers, as in SP7a; the table's "load at the end" column is the runner's post-exit reading, not the tool's. Each enter file's 13 console entries are Chrome's "Blocked attempt to show a 'beforeunload' confirmation panel" notices, the same 13 as SP7a's file; the flight and bench files have none.

**The gate check** (Step 3): `g1.metric.ts`' ten calls read these files through a scratch override of its gated directory (an env read only by this check, reverted, not committed). The committed cells (the second runs): **10 of 10 calls pass**. The first runs: the flight, w4 and enter cells pass; **bench 1 fails three checks** (below). Times in ms; spread = |run 2 − run 1|; SP7a = SP7a's committed cells (Chrome 155 under X11, e250eac).

| cell | gate | run 2 (committed) | run 1 | spread | SP7a |
|---|---|---|---|---|---|
| flight: p95 / draw calls / main p95 | 16.7 / 100 / 6 | 4.165 / 18 / 1.55 | 4.165 / 18 / 1.475 | 0 / 0 / 0.075 | 4.165 / 18 / 2.33 |
| flight GPU p50 / p95 (recorded) | – | 1.43 / 2.01 | 1.44 / 2.13 | 0.01 / 0.11 | 0.86 / 2.26 |
| stream p95 / over33 / draw calls / main p95 | 16.7 / 0 / 100 / 6 | 4.165 / 0 / 17 / 2.95 | 4.165 / **1** / 17 / 2.985 | 0 / 1 / 0 / 0.035 | 4.165 / 0 / 15 / 3.61 |
| `mediumGpuMB` (`stream.gpuMB`) | ≤ 150 | 139.5 | 141.4 | 1.9 | 138.5 |
| `mediumFill4wMs` (the w4 run) | ≤ 6,000 | 5,520.9 | 5,554.6 | 33.7 | 5,724.5 |
| w4 stream p95 / over33 / draw calls / main p95 (recorded) | – | 4.165 / 0 / 17 / 2.235 | 4.165 / 0 / 17 / 2.19 | 0 / 0 / 0 / 0.045 | 4.165 / 0 / 15 / 2.88 |
| live p95 / over33 / gpuMB | 16.7 / 0 / 150 | 4.165 / 0 / 117.3 | 8.33 / 0 / 117.6 | 4.165 / 0 / 0.3 | 8.33 / 0 / 117.5 |
| `editVisibleP95` | ≤ 50 | 25.2 | 29.1 | 3.9 | 29.0 |
| flush: over33Added / p95AddedMs / editVisibleAddedMs / flushEditVisibleP95 / replyDuringFlushP95Ms | 1 / 4.17 / 8.33 / 50 / 5 | 0 / 0 / 0.31 / 21.0 / 1.40 | 0 / 0 / −0.03 / 21.0 / 1.28 | 0 / 0 / 0.35 / 0.06 / 0.12 | 0 / 0 / −1.52 / 25.7 / 3.71 |
| paste: over33 / sweep over33 / p95Added / house p95 / max paste / ghost slice | 0 / 0 / 4.17 / 500 / 2,000 / 4 | 0 / 0 / 0 / 144.2 / 390.8 / 1.68 | **1** / 0 / 0 / 142.5 / 408.8 / 1.73 | 1 / 0 / 0 / 1.7 / 18.0 / 0.05 | 0 / 0 / 0 / 148.6 / 446 / 1.94 |
| caves p95 / over33 / main p95 / cullMainMeanMs / cullMainMaxMs | 16.7 / 0 / 6 / 1.0 / 1.5 | 4.165 / 0 / 1.44 / 0.019 / 0.55 | 4.165 / 0 / 1.49 / 0.020 / 0.54 | 0 / 0 / 0.05 / 0.001 / 0.01 | 4.165 / 0 / 2.54 / 0.027 / 0.615 |
| xray p95 / over33 / main p95 / gpuMB / draw calls / toggle | 16.7 / 0 / 6 / 150 / 100 / 33 | 4.165 / 0 / 1.78 / 130.8 / 8 / 4.165 | 4.165 / 0 / 1.78 / 131.1 / 8 / 4.165 | 0 / 0 / 0 / 0.3 / 0 / 0 | 4.165 / 0 / 3.18 / 131.0 / 8 / 8.33 |
| xray biome p95 / over33 / colour toggle | 16.7 / 0 / 33 | 4.165 / 0 / 4.165 | the same | 0 | the same |
| water: `waterFancyGpuMs` / Fancy p95 / tier toggle / under water p95 | 1.2 / 16.7 / 33 / 16.7 | 0.049 / 4.165 / 4.165 / 4.165 | 0.156 / 4.165 / 4.165 / 4.165 | 0.107 / 0 / 0 / 0 | 0.486 / 4.165 / 4.165 / 4.165 |
| `enterRatio` (median of pairs 1-5) | ≤ 1.10 | 0.998 (median (a) 4,907.3, (b) 4,877.2; the new world 4,214.7) | 1.028 (4,891.7, 4,665.9; 4,468.7) | 0.030 | 1.030 |

Every run: L13 walked dry cave air (258 route blocks, `timedOut` [], `stoppedBy` null); L7-L12, L14 and LW ran whole (`timedOut` [], LW's `teleportError` null); `partialColumnFrames` and `mixedColumnFrames` 0 in the stream and live legs; `failed` and `storeFull` 0 (`dropped` 0, except 19 in the first w4 run's stream). Recorded beside the gates: the first reveal 4,142.6 / 4,083.5 (w4 5,520.9 / 5,554.6; SP7a about 4.3 s / 5,724.5), L5's refill 3,270.7 / 3,225.6, L9's teleport refill 5,445.8 / 5,325.0, `xrayApplyRefillMs` 4,620.8 / 4,600.0 (SP7a 7.8 s), LW's arrival 4,366.6 / 4,412.5, LW's `gpuMB` 88.8, the store's fluid slots per column at the coast pose 2.94 (as SP7a's), LW's GPU p50 Fast 2.54 / Fancy 2.59 / under water 2.59 (run 2; SP7a 1.69 / 2.17 / 1.99).

The frames over 33 ms: L0's one in every bench run (the hover's first frames, 50.0 ms at frame 486-487, 54.1 in the w4 runs; outside every gated cell, as in SP7a). **Bench 1** had three more, each a single long frame with an idle main thread (main ≤ 2.0 ms, the frame before ≤ 5.7 ms): L1 frame 1,400, 149.9 ms, after a RegionBatch grow on frame 1,399 (5.3 MB, main 5.7 ms), so that structural frame's `stutterMs` is 149.9; L12 frame 78,299, 141.6 ms; L14 frame 114,873, 174.9 ms, the map's open (`xrayMapOpenMaxMs`, left out of the X-ray segment's figures and recorded only; 20.8 in bench 2). The first two fail bench 1's G1 streaming shape check (an SP4b-leg structural frame's `stutterMs` ≤ 33, so the eight calls that read the bench file stop there), `G1.mediumStreamOver33` (1 > 0) and `G2.pasteOver33` (1 > 0). Bench 2 and both w4 runs have none of them. **This is spec §1.4's case "an OS cell already over its gate"**: the committed cell (bench 2) passes every gate, its first run does not; it went to the user before any SP7b code was measured, who ruled a third bench run (rulings R12, 2026-11-29); its outcome follows.

**Bench run 3** (rulings R12 item 1), on 2026-11-29 at 10:52-11:04 (CET) by the agent: one more Iris Chrome bench run on the same f267c5f export, exactly as bench 1 and 2 (`--route bench --gpu iris --skip-build`, native Wayland, cold driver shader cache, Chrome 158, the build `index-C6xAMIYE.js`), under the heavy lock, with the user's pointer and focused window on eDP-1 (rulings R13; two earlier attempts at 09:07 and 09:11 were refused by the pacing gate at 7.000 ms, the window then opening on HDMI-1, and measured nothing). Conditions right before: eDP-1 primary (Mutter `GetCurrentState`), PRIME on-demand, AC online, `LockedHint=no`, 11,621 MB available, load 0.88, `x86_pkg_temp` 38 °C (hottest zone 41 °C). EC check (10:52): 6 threads 4.081 / 4.100 / 4.100 GHz at 66-67 °C; 20 threads 3.747 / 3.780 / 2.882 GHz at 73 / 75 / 56 °C; `package_throttle_count` unchanged; no cap's signs. Pacing probe median 4.200 ms (p5 4.100, p95 4.300), the run's `displayIntervalMs` 4.165, frame p95 4.165 in every timed block; exit 0; the tool's load 0.88 → 1.78 (no end-of-run warning; the runner's post-exit reading 1.64). Raw file `test/metrics/.out/task5/bench3.json` (git-ignored); the committed cell is unchanged. Every leg ran whole (`timedOut` [] everywhere, `stoppedBy` and `teleportError` null), `partialColumnFrames` and `mixedColumnFrames` 0 in the stream and live legs, `dropped`, `failed` and `storeFull` 0, the largest SP4b-leg (L0-L6) structural `stutterMs` 8.3 (12.5 over all legs, from the grows in L12-L14).

| bench run | frames over 33 ms (leg, frame: ms, main ms, the frame before's main ms) | stream over33 / max | paste L12b / L12c over33 | `xrayMapOpenMaxMs` | `g1.metric.ts`' ten calls |
|---|---|---|---|---|---|
| 1 | L0 487: 50.0, 1.18, 1.40; L1 1,400: 149.9, 1.96, 5.71 (after the 5.3 MB grow on 1,399); L12 78,299: 141.6, 1.70, 1.01; L14 114,873: 174.9, 1.66, 1.62 | 1 / 149.9 | 0 / 1 | 174.9 | 8 fail (the streaming shape check); with it bypassed, 2 fail (`mediumStreamOver33`, `pasteOver33`) |
| 2 (committed) | L0 486: 50.0, 1.20, 1.64 | 0 / 12.5 | 0 / 0 | 20.8 | 10 of 10 pass |
| 3 | L0 487: 50.0, 1.33, 1.42 | 0 / 8.3 | 0 / 0 | 25.0 | **10 of 10 pass** |

The gate check on run 3 ran as on runs 1 and 2: the ten calls read bench 3 in place of the bench file, with the committed flight, w4 and enter files beside it (the same scratch override, reverted). Run 3 (run 2; |run 3 − run 2|): stream p95 / over33 / draw calls / main p95 4.165 / 0 / 17 / 2.935 (2.95; 0.015); `mediumGpuMB` 139.8 (139.5; 0.3); live p95 / over33 / gpuMB 4.165 / 0 / 117.6 (117.3; 0.3); `editVisibleP95` 25.2 (25.2; 0.04); flush over33Added / p95AddedMs / editVisibleAddedMs / flushEditVisibleP95 / replyDuringFlushP95Ms 0 / 0 / −0.76 / 21.5 / 1.14 (0 / 0 / 0.31 / 21.0 / 1.40); paste over33 / sweep over33 / p95Added / house p95 / max paste / ghost slice 0 / 0 / 0 / 143.1 / 395.6 / 1.73 (0 / 0 / 0 / 144.2 / 390.8 / 1.68); caves p95 / over33 / main p95 / cullMainMeanMs / cullMainMaxMs 4.165 / 0 / 1.45 / 0.020 / 0.61 (4.165 / 0 / 1.44 / 0.019 / 0.55); xray p95 / over33 / main p95 / gpuMB / draw calls / toggle 4.165 / 0 / 1.78 / 131.1 / 8 / 4.165 (the same but gpuMB 130.8); xray biome 4.165 / 0 / 4.165 (the same); water `waterFancyGpuMs` / Fancy p95 / tier toggle / under water p95 0.251 / 4.165 / 4.165 / 4.165 (0.049 / 4.165 / 4.165 / 4.165; run 1 0.156, so 0.049-0.251 over the three runs). Recorded beside them: the first reveal 4,171.0 (runs 2 / 1: 4,142.6 / 4,083.5), L9's teleport refill 5,408.3, `xrayApplyRefillMs` 4,600.0, LW's arrival 4,350.0, the fluid slots per column at the coast pose 2.94, LW's GPU p50 Fast 2.53 / Fancy 2.78 / under water 2.76.

**R12's outcome: clean.** Run 3's only frame over 33 ms is L0's first hover frame (50.0 ms, main 1.33 ms), which rulings R12a keeps out of R12's signature, and every gate passes. So bench run 2 stays the OS cell of record (`assets/sp7b/os-f267c5f/bench-iris-chrome.json` unchanged), and bench run 1 is recorded as a sporadic compositor/GPU stall: idle-main long frames in 1 of the 3 bench runs (1 of 5 bench-route runs with the two w4 runs). R12's rule now applies to the OS cells and SP7b's cells (Task 29) alike: a frame over 33 ms whose main-thread time is ≤ 2 ms with the frame before ≤ 6 ms (L0's first hover frame excepted, R12a) makes that run be repeated once, and it counts as a gate failure only if the repeat shows it again; every such run and its repeat are recorded in this Exit evidence.

**The OS's effect** against SP7a's X11 cells (recorded, not gated): the main-thread p95s fell (stream 3.61 → 2.95, flight 2.33 → 1.55, caves 2.54 → 1.44, X-ray 3.18 → 1.78), the X-ray toggle's frames from 8.33 to 4.165, and the reveals and refills shortened (`xrayApplyRefillMs` 7.8 → 4.6 s); the stream's draw calls rose 15 → 17; `waterFancyGpuMs` fell from 0.486 to 0.049-0.156 (Fast's GPU p50 rose 1.69 → 2.54 while Fancy's rose 2.17 → 2.59: the new Mesa draws Fast slower and the difference shrinks); the flight's GPU p50 rose 0.86 → 1.43.

**The Firefox cell** (`bench-iris-firefox.json`, the user's run on production, f267c5f, 2026-11-29, saved 11:45): byte-identical (`cmp`) to the user's download `bench-firefox(11).json`. Firefox 161.0 (X11 UA string, Wayland session), `bench=medium`, seed 42, RD 12, 6 workers, mesh renderer, no multi-draw, no timer query, 1760×990 at DPR 1.09, `displayIntervalMs` 4 (SP7a's cell: 4.23). Its G1 checks pass: `partialColumnFrames` and `mixedColumnFrames` 0 in the streaming and live blocks, in every leg (L0-L14, LW) and in the edit frames; `failed` and `storeFull` 0; `timedOut` [] and `stoppedBy`/`teleportError` null everywhere. Recorded, not gated (as SP7a's Firefox cell): 5 frames over 33 ms against SP7a's cell's 9: L0 54 and 184 ms (idle main, 0.28 ms; SP7a's cell had the same pair, 67 and 193 ms), L14 36, 172 and 46 ms (SP7a's: five in L14, 34-228 ms, plus one in L1 and one in LW); the largest frame 184 ms (SP7a's: 228); `editVisibleP95` 32.2 ms (36.8); the water leg's `arriveMs` 6,766 (7,775); stream `gpuMB` 188.0 (180.6). One difference: `dropped` 23 in the stream, live and edit blocks (SP7a's cell: 0), with `failed` and `storeFull` 0; recorded for Task 29's Firefox comparison. The OS did not make the Firefox cell worse; it is the reference for SP7b's Firefox run at the production check (§13.6).

### CI at the start (Task 7)

Measured on fc0dc8c (Task 6's shards fe1e31f, rulings R14's B5 worker directory dd9583a and the cost-ordered sequencer; `regions-*` skipped on fast `terrain`, R14 item 2): the push run 46260743699 #1 and two cold re-runs of it, #2 and #3, each after deleting this branch's seven `regions-*` caches of the current key (`…-23d4c246…`, `gh cache list --ref refs/heads/sp7b/water-reveal --key regions-`; every region-cache job logged "Cache not found" on both). Job = start → completion; v = vitest's Duration in seconds; the wall = the run's start → `ci-ok`'s end. 20 test jobs, every job green.

| job | push #1 | cold #2 | cold #3 | §2's line |
|---|---|---|---|---|
| **wall** | **5:59** | **5:50** | **6:12** | ≤ 6:00 |
| check | 3:52 v214 | 5:30 v307 | 5:32 v305 | about 5:38 |
| unit (heavy-a) | 2:55 v162 | 3:07 v171 | 5:02 v288 | about 5:38 |
| unit (heavy-b) | 3:34 v198 | 5:20 v298 | 5:24 v306 | about 5:38 |
| unit (liveness) | 4:34 v253 | 3:20 v182 | 4:28 v255 | about 5:38 |
| unit (rest) | 3:32 v193 | 4:01 v226 | 4:41 v266 | about 5:38 |
| metrics-fast (terrain) | 4:03 v229 | 4:21 v237 | 3:05 v174 | about 5:38 |
| metrics-fast (caves) | 2:27 v127 | 2:56 v161 | 1:49 v96 | about 5:38 |
| metrics-fast (surface-persist) | 3:47 v213 | 4:40 v265 | 4:39 v262 | about 5:38 (estimate 4:00-5:20) |
| metrics-fast (rest) | 4:09 v229 | 4:38 v267 | **5:54 v338** | about 5:38 (estimate with the sequencer 2:50-4:40) |
| metrics-quick (terrain-surface-default) | 3:28 v187 | 3:24 v187 | 3:20 v186 | about 5:20 |
| metrics-quick (terrain-large-waterfalls-slice-0) | 5:06 v287 | 5:13 v286 | 3:04 v168 | about 5:20 |
| metrics-quick (terrain-large-waterfalls-slice-1) | 3:25 v174 | 3:48 v211 | 5:13 v294 | about 5:20 |
| metrics-quick (surface-large-slice-0) | 2:30 v131 | 3:19 v179 | 3:16 v175 | about 5:20 |
| metrics-quick (surface-large-slice-1) | 1:56 v97 | 2:33 v131 | 2:32 v131 | about 5:20 |
| metrics-quick (render) | 2:44 v133 | 2:57 v155 | 3:44 v201 | about 5:20 |
| metrics-quick (caves) | 4:29 v249 | 4:26 v245 | 2:45 v144 | about 5:20 |
| metrics-quick (caves-presets-edit-clipboard) | 3:03 v161 | 3:54 v213 | 4:27 v245 | about 5:20 |
| metrics-quick (caves-biomes-persist) | 4:51 v266 | 3:49 v208 | 3:28 v177 | about 5:20 |
| metrics-quick (region-params) | 5:05 v281 | 5:12 v284 | 5:08 v285 | about 5:20 (estimate 4:10-5:20) |
| metrics-quick (rest) | 2:29 v128 | 3:12 v173 | 3:10 v173 | about 5:20 (estimate v130-235) |
| metrics-merge (after metrics-quick) | 0:27 | 0:12 | 0:16 | 12-20 s |

**Against §2's estimates.** The sequencer does what §2 item 3 says: in every `rest` job U2 (`params.metric.ts`) starts at t = 0 and ends last, so its job is U2 alone (fast `rest`: U2 228, 266 and 337 s against vitest 229, 267 and 338 s; the other 13 files end by +163-245 s). Quick `rest` (noise 128-172 s) fell to 2:29-3:12 from SP7a's 5:38-5:46. `region-params` ran 5:05-5:12, inside "about 5:20" but marginal as §2 said: U2 ran 280-284 s there beside region's workers (region 246-249 s), above its 136-257 s alone. The fast split held: `terrain` 3:05-4:21 and `caves` 1:49-2:56 (were `terrain-caves` 4:01-5:53), `surface-persist` 3:47-4:40, inside its estimate. `check` (5:30-5:32), `unit (heavy-b)` (5:20-5:24) and `unit (heavy-a)` on #3 (5:02) sit near the line, as §2 expected.

**Outcome: missed on one cold run.** Cold #2's wall 5:50 is under 6:00; cold #3's is 6:12, bound by `metrics-fast (rest)` 5:54, whose vitest is U2's own 337 s on a slow runner (the four reference runs read 132-240 s; that 240 s maximum is what §2 item 3's estimate for fast `rest`, about 144-258 s, rests on). No order can shorten a job that is one single-threaded file, and none of Task 8's levers moves fast `rest` (8a moves quick U2; 8b `check`; 8c `unit (liveness)`); the only lever on fast U2 that §2 names is the LOOSEN (U2 on `tiers: ['quick', 'full']`) offered to the user at Task 8's STOP. Per the plan, Task 8 follows.

### CI after the U2 lever (Task 8)

**Task 7 missed the target**: its cold #3 read 6:12 (cold #2 5:50, push 5:59), bound by `metrics-fast (rest)`, which was fast U2 alone (337 s). The user chose the LOOSEN offered for it (rulings R15, "Quitar la copia fast (Recomendado)", 2026-11-29; Threshold log): U2 on `tiers: ['quick', 'full']`, registered as a skipped test on fast, in 954b71e, which also skips the region-cache steps of `metrics-fast (surface-persist)` and `metrics-quick (rest)` (their cold runs had logged "no cache is being saved"). Measured on 954b71e: the push run 46267218662 #1 (cold by itself: `test/harness/fileCost.ts` changed the key, every region-cache job logged "Cache not found") and two cold re-runs of it, #2 and #3, each after deleting this branch's seven `regions-*` caches of the current key (`…-8b062859…`; "Cache not found" on all seven jobs of both). Columns as Task 7's; 20 test jobs, every job green.

| job | push #1 | cold #2 | cold #3 | §2's line |
|---|---|---|---|---|
| **wall** | **5:57** | **6:36** | **5:49** | ≤ 6:00 |
| check | 3:21 v185 | 3:56 v210 | 4:22 v241 | about 5:38 |
| unit (heavy-a) | 2:48 v155 | 4:01 v224 | 5:11 v292 | about 5:38 |
| unit (heavy-b) | 5:12 v298 | 5:25 v306 | 3:44 v199 | about 5:38 |
| unit (liveness) | 5:41 v323 | 5:45 v329 | 4:32 v257 | about 5:38 |
| unit (rest) | 4:01 v226 | 5:14 v295 | 5:16 v299 | about 5:38 |
| metrics-fast (terrain) | 4:12 v233 | 2:16 v121 | 3:46 v211 | about 5:38 |
| metrics-fast (caves) | 1:44 v91 | 2:55 v160 | 2:19 v115 | about 5:38 |
| metrics-fast (surface-persist) | 4:34 v261 | **6:16 v353** | 4:34 v260 | about 5:38 (estimate 4:00-5:20) |
| metrics-fast (rest) | 2:39 v137 | 3:26 v182 | 2:26 v119 | about 5:38 |
| metrics-quick (terrain-surface-default) | 3:21 v183 | 3:32 v190 | 2:27 v132 | about 5:20 |
| metrics-quick (terrain-large-waterfalls-slice-0) | 3:50 v207 | 3:19 v173 | 5:06 v287 | about 5:20 |
| metrics-quick (terrain-large-waterfalls-slice-1) | 2:51 v153 | 3:49 v209 | 5:10 v287 | about 5:20 |
| metrics-quick (surface-large-slice-0) | 3:19 v177 | 2:42 v135 | 3:17 v174 | about 5:20 |
| metrics-quick (surface-large-slice-1) | 3:24 v177 | 1:53 v93 | 1:59 v101 | about 5:20 |
| metrics-quick (render) | 2:54 v140 | 3:50 v201 | 2:54 v155 | about 5:20 |
| metrics-quick (caves) | 2:27 v130 | 4:06 v224 | 4:27 v247 | about 5:20 |
| metrics-quick (caves-presets-edit-clipboard) | 2:45 v144 | 4:38 v248 | 3:13 v160 | about 5:20 |
| metrics-quick (caves-biomes-persist) | 4:52 v261 | 3:43 v204 | 4:42 v262 | about 5:20 |
| metrics-quick (region-params) | 5:08 v281 | 4:06 v223 | 4:02 v220 | about 5:20 |
| metrics-quick (rest) | 3:54 v215 | 3:33 v193 | 3:51 v211 | about 5:20 |
| metrics-merge (after metrics-quick) | 0:14 | 0:15 | 0:17 | 12-20 s |

**Reading.** The lever did what it was for: fast `params.metric.ts` now runs U4 alone (0.5-0.9 s, U2 skipped), and `metrics-fast (rest)` fell from 4:09-5:54 to 2:26-3:26 (its longest file `edit.metric.ts`, 89-131 s). Quick's U2 still gates every push in `region-params` (U2 220-280 s; the job 4:02-5:08). **Outcome: missed on one cold run again.** Cold #3's wall 5:49 is under 6:00; cold #2's is 6:36, bound by `metrics-fast (surface-persist)` 6:16 on a slow runner: its three files run side by side on 3 workers and each was about 1.35 times its time on the other runs (clipboard 255 s against 177-182, surface 337 against 249-251, persist 349 against 257-259), so the job is bound by its longest single file. `unit (liveness)` (5:41-5:45 on two runs; `livenessSp7a.test.ts` 256-329 s) is also past its line, and bound the push run's wall. None of Task 8's remaining levers moves `surface-persist`: 8a's condition (`region-params` past 5:20) does not hold (4:02-5:08), 8b moves integration out of `check` (3:21-4:22 here, no longer near its line), 8c splits `livenessSp7a.test.ts` in `unit (liveness)`. The next step is the controller's.

### CI after lever 8c (Task 8)

**8a and 8b not taken, 8c taken** (§2 "If missed, in order"; rulings R15, P4). 8a's own condition, `region-params` past 5:20, did not hold (4:02-5:08 above). 8b needs "a fold of two jobs whose measured sum fits" to keep 20 jobs. On the three runs above, no two jobs of one matrix fit their line on every run. The closest pairs, by summed vitest per run, were: quick `surface-large-slice-1` + `render` 317 / 294 / 256 s against about 295; fast `caves` + `terrain` 324 / 281 / 326 against about 320; fast `caves` + `rest` 228 / 342 / 234; and the two `surface-large` slices 354 / 228 / 275. Every other pair was higher. Any fold would therefore put a job past its line, and `check` (3:21-4:22, its integration project 185-241 s) was no longer near its own. 8c, `livenessSp7a.test.ts` split by leaf group, was taken:
- **64f4b5c.** Four files: `livenessSp7a` (the aquifer group and the full-tier audit), `livenessSp7aWater`, `livenessSp7aIsland` and `livenessSp7aLava`. Their shared verdicts and helpers moved to `test/unit/fixtures/livenessSp7a.ts`, with no test changed. FILE_COST's `livenessSp7a` key gave way to the four parts' medians. `livenessSp7aLava` went to `heavy-a`, the shard with the least summed time.
- **3042701.** The lava group joined the other three files in `liveness` after 64f4b5c's runs showed `heavy-a` binding both cold walls (below).

Measured as before: each commit's push run (64f4b5c: run 46274204183; 3042701: run 46277447174), then two re-runs, each cold after deleting this branch's seven `regions-*` caches of the current key `…-3ef9a4d9…`. Every region-cache job logged "Cache not found" on the four cold re-runs and on 64f4b5c's push, whose `test/harness/fileCost.ts` change moved the key. 3042701's push run restored all seven caches, so it is warm. 20 test jobs, every job green.

| job | 64f4b5c push #1 | 64f4b5c cold #2 | 64f4b5c cold #3 | 3042701 push #1 (warm) | 3042701 cold #2 | 3042701 cold #3 | §2's line |
|---|---|---|---|---|---|---|---|
| **wall** | **5:33** | **6:04** | **5:52** | **6:23** | **5:40** | **5:46** | ≤ 6:00 |
| check | 3:27 v191 | 3:55 v211 | 3:43 v207 | 4:30 v249 | 3:10 v177 | 5:27 v307 | about 5:38 |
| unit (heavy-a) | 3:46 v206 | 5:37 v324 | 5:34 v319 | 2:58 v164 | 5:13 v293 | 2:42 v149 | about 5:38 |
| unit (heavy-b) | 5:17 v303 | 3:42 v199 | 4:17 v233 | 3:43 v196 | 4:01 v230 | 3:19 v185 | about 5:38 |
| unit (liveness) | 3:55 v217 | 4:29 v257 | 3:52 v218 | 3:11 v178 | 4:12 v235 | 4:24 v247 | about 5:38 |
| unit (rest) | 5:16 v295 | 4:38 v264 | 3:56 v225 | 5:16 v297 | 3:07 v174 | 5:10 v297 | about 5:38 |
| metrics-fast (terrain) | 3:13 v175 | 4:11 v233 | 4:16 v241 | 3:06 v172 | 2:30 v138 | 4:06 v232 | about 5:38 |
| metrics-fast (caves) | 2:56 v160 | 2:59 v163 | 1:51 v94 | 2:06 v100 | 2:18 v114 | 1:40 v89 | about 5:38 |
| metrics-fast (surface-persist) | 4:06 v222 | 4:32 v259 | 3:15 v182 | 6:08 v350 | 4:40 v262 | 3:30 v195 | about 5:38 |
| metrics-fast (rest) | 2:38 v138 | 3:21 v178 | 3:15 v178 | 2:04 v104 | 2:30 v135 | 2:20 v118 | about 5:38 |
| metrics-quick (terrain-surface-default) | 2:39 v143 | 2:31 v136 | 4:23 v247 | 4:22 v243 | 3:32 v189 | 3:03 v160 | about 5:20 |
| metrics-quick (terrain-large-waterfalls-slice-0) | 3:18 v175 | 5:03 v285 | 5:10 v283 | 5:04 v286 | 5:03 v284 | 4:30 v247 | about 5:20 |
| metrics-quick (terrain-large-waterfalls-slice-1) | 3:54 v212 | 3:50 v212 | 3:48 v209 | 3:31 v179 | 5:08 v288 | 3:19 v178 | about 5:20 |
| metrics-quick (surface-large-slice-0) | 2:52 v153 | 2:09 v108 | 3:21 v177 | 1:48 v91 | 3:21 v177 | 1:49 v92 | about 5:20 |
| metrics-quick (surface-large-slice-1) | 2:30 v133 | 2:30 v131 | 2:36 v134 | 2:28 v131 | 3:19 v178 | 1:59 v100 | about 5:20 |
| metrics-quick (render) | 2:59 v155 | 2:16 v119 | 2:15 v119 | 2:16 v110 | 2:51 v153 | 3:47 v204 | about 5:20 |
| metrics-quick (caves) | 4:34 v248 | 2:38 v140 | 4:33 v246 | 2:37 v131 | 3:35 v192 | 4:27 v247 | about 5:20 |
| metrics-quick (caves-presets-edit-clipboard) | 4:31 v250 | 3:03 v161 | 3:08 v156 | 2:22 v120 | 3:35 v193 | 3:06 v163 | about 5:20 |
| metrics-quick (caves-biomes-persist) | 4:44 v261 | 4:43 v262 | 4:41 v262 | 4:22 v239 | 3:47 v207 | 3:48 v211 | about 5:20 |
| metrics-quick (region-params) | 3:00 v163 | 5:16 v286 | 3:07 v170 | 4:53 v268 | 5:07 v283 | 4:03 v222 | about 5:20 |
| metrics-quick (rest) | 3:20 v180 | 2:20 v121 | 3:07 v168 | 3:39 v201 | 3:10 v175 | 4:01 v218 | about 5:20 |
| metrics-merge (after metrics-quick) | 0:12 | 0:15 | 0:16 | 0:11 | 0:11 | 0:12 | 12-20 s |

**Reading.**
- **64f4b5c.** The split did what it was for: `unit (liveness)` fell from 5:41-5:45 to 3:52-4:29, and its longest file is now `livenessCaveBiomes` (145-193 s). But `livenessSp7aLava` took 68-98 s on its own in `heavy-a`, against 43-55 s inside the old file, beside `surfaceFuzz`'s 181-280 s. `heavy-a` then bound both cold walls, 5:37 and 5:34, and cold #2 missed by 4 s (6:04).
- **3042701.** With all four files in `liveness`, `liveness` ran 3:11-4:24 and `heavy-a` 2:42-5:13.
- **Outcome: met on the last two cold runs (5:40 and 5:46)**, which is the brief's "until two read ≤ 6:00". (This "met" is Task 8's tree, 3042701, which predates the reveal code: on the reveal code 6 of the 7 push runs from 703092c to 8ffb08f read 6:12-6:41, rulings R42 C1; the exit's measurement is "CI at the exit (Task 38)".) Cold #2 was bound by the metrics-quick jobs ahead of `metrics-merge` (`terrain-large-waterfalls-slice-1` and `region-params` both ended at 5:22, the merge at 5:36). Cold #3 was bound by `check` at 5:27 (it ended at 5:40).
- **The remaining risk.** 3042701's warm push run read 6:23. It was bound by `metrics-fast (surface-persist)` at 6:08 on a slow runner (clipboard 247 s, surface 338 s, persist 345 s; the job saves no region cache, so warm or cold does not matter to it). That is the same job and slowdown as the U2 lever's cold #2 (6:16). It has now bound 2 of the 9 runs since 954b71e, and none of Task 8's levers moves it. `check` (5:27 on 3042701's cold #3) and `unit (rest)` (5:10-5:16) also sit near the line. Task 38's exit runs measure these again.

### The spring predicate (Task 9)

**No false hit, no miss: D18 stands** (§3.4). `springMatches` (`test/harness/water.ts`) runs the predicate (`src/gen/fluids/reveal.ts`' `springOutlet`) over every proto source of each region's interior, 2 chunks in from its edge, and compares the hits with T's springs found from the proto (`springsOfRegion`, pinned equal to T's). Adjacent springs (`A5.adjacentSprings`' rule) are counted apart, never as misses. The regions are every seed-'42' region of the three caves groups on quick (`test/harness/caveSites.ts`), each generated to T (4 threads, no region cache). The scan ran from a scratch vitest file outside the repository, one group at a time under the memory cap, and each run executed 1 test.

| group | region | profile | chunk origin | T's springs | hits | misses | false hits | adjacent |
|---|---|---|---|---|---|---|---|---|
| default | default (−16, −16) | default | (−16, −16) | 0 | 0 | 0 | 0 | 0 |
| default | default (16, −16) | default | (16, −16) | 0 | 0 | 0 | 0 | 0 |
| default | large_biomes (−16, −16) | large_biomes | (−16, −16) | 0 | 0 | 0 | 0 | 0 |
| presets | archipelago R(1, −2) | archipelago | (−8, −32) | 0 | 0 | 0 | 0 | 0 |
| presets | amplified R(−5, −1) | amplified | (−56, −24) | 23 | 23 | 0 | 0 | 0 |
| presets | floating_islands R(−2, −1) | floating_islands | (−32, −24) | 10 | 10 | 0 | 0 | 0 |
| biomes | cave_heavy (−16, −16) | cave_heavy | (−16, −16) | 1 | 1 | 0 | 0 | 0 |
| biomes | cave_heavy (16, −16) | cave_heavy | (16, −16) | 0 | 0 | 0 | 0 | 0 |
| biomes | biome region | default | (−112, 80) | 7 | 7 | 0 | 0 | 0 |
| **all** | 9 regions | | | **41** | **41** | **0** | **0** | **0** |

The predicate matched no proto source of the interiors where T placed no spring (the default, large_biomes and archipelago regions and one cave_heavy region), so no sky-open notch of the false-hit shape occurs there. F4 gates `springMisses` and `springFalseHits` at 0 on the caves regions from Task 13 (§13.1).

### F4 (Task 13)

**Every caves part is 0 on quick; F4 is gated from Task 13's commit** (§13.1, D23). Each settle tile of a caves region now runs `referenceSettle` in two phases with the replay's springs, which are T's springs with the adjacent ones left out (§3.4). `referenceReveal` then reads that tile's fixed points before A2's origins take them, so there is no second global settle (rulings P11). Last in each region's pass (rulings P10), D runs on every interior column whose 3 × 3 holds one of T's springs, and its tables are compared with the replay (`test/harness/caveRegionWorker.ts`' `measureF4`, `f4RegionCounts`). The replay accepts an offer against the phase-1 state plus the spring column's own states (Spec correction 13, §13.1 reworded). A withheld spring's own (source, 0) counts as its column's round 0, not as standing water.

| group (quick) | regions | T's springs | listed voxels | `arrivalMismatch` | `standingAnimated` | `finalBytes` | `isolated` | `springMisses` | `springFalseHits` | `truncatedColumns` |
|---|---|---|---|---|---|---|---|---|---|---|
| default | 6 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| presets | 3 | 33 | 3,028 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| biomes | 3 | 8 | 525 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |

The default group's regions hold no spring (Task 9's scan), so its parts are 0 with no D run.

**Recorded** (`.out/F4.recorded.<group>.json`):

| group | `tableBytesMax` | `tableColumnsShare` | `crossColumnMeets` | `lavaRevealMaxS` |
|---|---|---|---|---|
| presets | 900 (222 entries) | 0.0225 (53 of 2,352 interior columns) | 47 | 78 s (hop 52, amplified) |
| biomes | 464 | 0.0055 (13 of 2,352) | 0 | 99 s (hop 66, the biome region) |
| default | 0 | 0 | 0 | 0 |

No lava reveal is over 180 s, so there is no STOP (Point 4 (a)). No table is truncated: the largest uses 900 of the slot's 4,096 B.

**Cost before hosts** (Step 0; rulings P19, P20):
- The two runs' logs (46070335203, 46082054948) have no per-region settle line, so the cost was read from the caves file's test time per job:
  - `caves` 246.9 / 164.6 s;
  - `caves-presets-edit-clipboard` 164.0 / 223.0 s;
  - `caves-biomes-persist` 243.6 / 232.9 s, with job walls 4:49 / 4:41;
  - fast `terrain-caves` 296.6 / 249.6 s.
- Local quick biomes group, settle per region:
  - on 05ace7e (one phase): 11.7-12.2 s;
  - with the two phases and the replay: 12.9-14.2 s (+1.0-2.0 s per region);
  - the replay itself: 0-10 ms per region (`referenceReplayMs`).
- F4's D runs, isolated runs and counts took 0.25-0.78 s per region (146 D runs on the amplified region, 80 on floating_islands, 60 on the biome region).
- Local file times were 89 s (biomes, against 88 s on 05ace7e), 66 s (presets) and 118 s (default; measured before the standing-bit fix, so an upper bound: the plan's rulings R18 item (2)).
- The vitest process's resident set, sampled around each tile with its 4 region workers, peaked at 2.3-4.0 GB. That is under the 6 GB scope.
- **Placement:** quick `caves-biomes-persist` adds about 2 s per region on 4 workers. It stays well under about 5:20, so the lever does not fire and every group gates F4 on every tier.

### Ceiling-full and R5's split (Task 22)

**Ceiling-full is in** (§9.2, D11): a water or lava source under a PASS-opaque block with a full down face is drawn full in `surfaceHeight` (the eye and the walk), in the mesher (`drawnFull`/`ceilingFull`, the plan's rulings P31), in R1's brute force and in R5's `lowered`. No generated byte moves (goldens below).

**Corrected while building** (the plan's rulings P21): a corner beside a voxel drawn full is full, so no strip is drawn toward or from a ceiling-full source. A lower open neighbour's top rises to the rock at their shared edge instead, and the spring's cap toward its outlet is full height with no strip. §9.2's rule and "With the caps" bullets, Point 2's record and §13.6's `springNotch` are reworded to match. R1's brute force agrees on hand-built cases (a flooded cell, a stepped ceiling, a source beside a lower flowing voxel, lava) and on every metric region: R1 is 0 / 0.

**R5 and its population split** (`render.metric.ts`, Medium meshing; `.out/R5.json` pooled, `.out/R5split.json` per region; the plan's Spec correction 3). "Open" means no occluder above the counted top. "Occ" means under a PASS-opaque block with a full down face.

| tier | | `waterQuadsPerFace` | faces | quads | sloped | open faces | open quads | open sloped | occ faces | occ quads | occ sources | occ flowing |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| quick | before | 0.5171 | 81,402 | 42,095 | 28,188 | 47,557 | 12,521 | 4,204 | 33,845 | 29,574 | 33,332 | 513 |
| quick | after | **0.2740** | 48,059 | 13,168 | 4,995 | 47,557 | 12,666 | 4,503 | 502 | 502 | 0 | 502 |
| fast | before | 0.7693 | 3,871 | 2,978 | 2,166 | 994 | 462 | 131 | 2,877 | 2,516 | 2,868 | 9 |
| fast | after | **0.4696** | 1,003 | 471 | 140 | 994 | 462 | 131 | 9 | 9 | 0 | 9 |

- **Against the model** (recon-surface §1.3; Point 2): quick about 0.27 (read 0.2740), fast about 0.46 (read 0.4696). Quick's counted faces fall from 81,402 to 48,059, exactly the model's figure; the 502 flowing tops under rock it keeps are the 502 read here.
- **The occluded population is gone but for flowing tops.** Every source under rock leaves both sides of the ratio. 11 flowing tops under rock leave with them: every corner of each touches a ceiling-full source, so each is drawn full and culled.
- **The open tops gain 145 quads on quick** (12,521 → 12,666) and **299 sloped tops** (4,204 → 4,503; the model said about 281). These are open surfaces that now rise to meet a stepped or overhanging ceiling. Fast's open tops are unchanged.
- **Full** is read at the R5 checkpoint (Task 25; the model says about 0.29).

Quick, per region (before → after; open faces unchanged by construction):

| region | open faces | open quads | open sloped | occ faces | occ quads | occ sources | occ flowing |
|---|---|---|---|---|---|---|---|
| seed '42' spawn (0, 0) | 610 | 362 → 376 | 204 → 227 | 2,977 → 25 | 2,615 → 25 | 2,952 → 0 | 25 → 25 |
| seed '1' spawn (64, 0) | 5,329 | 2,202 → 2,216 | 716 → 757 | 5,502 → 36 | 4,736 → 36 | 5,465 → 0 | 37 → 36 |
| amplified window (−640, 0) | 4,770 | 2,224 → 2,265 | 1,277 → 1,332 | 3,608 → 311 | 3,404 → 311 | 3,288 → 0 | 320 → 311 |
| floating_islands window (−768, −1408) | 17,075 | 3,671 → 3,673 | 628 → 635 | 2,670 → 21 | 2,259 → 21 | 2,649 → 0 | 21 → 21 |
| cave region C(0, 0) | 156 | 110 → 113 | 74 → 79 | 184 → 6 | 156 → 6 | 178 → 0 | 6 → 6 |
| settle window 0 (coast) S(19, −30) | 1,637 | 818 → 854 | 288 → 380 | 4,781 → 29 | 4,252 → 29 | 4,752 → 0 | 29 → 29 |
| settle window 1 (contact) S(1, 0) | 694 | 560 → 594 | 367 → 414 | 3,605 → 37 | 3,084 → 37 | 3,568 → 0 | 37 → 37 |
| R5 coast window V(−8, −8) | 13,374 | 1,332 → 1,332 | 287 → 286 | 9,404 → 22 | 8,144 → 22 | 9,381 → 0 | 23 → 22 |
| R5 lake window V(−2, 0) | 3,912 | 1,242 → 1,243 | 363 → 393 | 1,114 → 15 | 924 → 15 | 1,099 → 0 | 15 → 15 |

Fast's one region is R5's coast window V(−15, −15), the fast row above.

**R1 and F4 after ceiling-full:**
- R1 `hiddenEmitted` 0 and `visibleMissing` 0 on quick (64,333 visible water faces, from 97,680) and on fast (7,815, from 20,854); `xray` and `xrayFluid` 0.
- `F4.endFaces` 0 and `capOverlap` 0 on both tiers.
- F4's recorded figures are unchanged: `revealQuadRatio` 1.0506 pooled (worst 1.1038), `capsPerVoxel` 1.328 (85 caps over 64 voxels), `cutoutKept` 0.

**The shot** (scratch, not committed; Task 32 takes the committed `floodedCeiling` shots):
- **Where.** No spot of the slit the user saw before 71161d7 is recorded, so a scratch scan found one. It searched the archipelago world of seed '42' around SP7a's `floodedUnderSea` (chunks 6 … 15, −14 … −5) for pockets of open water beside sources under rock. It found two such pockets. The better one is 18 blocks from `floodedUnderSea`: a 63-voxel pocket at y 23 whose ceiling steps down to the water along a 6-voxel edge, step (188, 23, −146) toward +z.
- **The two shots,** at RD 12, night vision on (the pocket's sky light is 0), headless SwiftShader, 1400 × 900, Fast and Fancy:
  - `?at=189,-151&y=24.6&yaw=184.8&pitch=-6`: 6 blocks back, just above the water;
  - `?at=189,-147&y=25.4&yaw=194.4&pitch=-35.4`: 2 blocks back, looking down at the edge.
- **Verdict: the water meets the rock on both tiers.** Where the ceiling comes down, the open surface slopes up to the rock's lower edge. No slit and no lowered top shows under the rock, and the waterline runs flush along the stone. Fancy shows the same geometry with its facet shading.
- **The machine:** the EC check right before the run read AC online. Six threads ran at 3.32-3.46 GHz at 68-71 °C and twenty at 1.66-2.58 GHz at 52-57 °C (Task 2's reference is about 4.1 and 2.2-2.9 GHz). That is low but not a cap sign (§1.1). It was recorded and reported, and nothing timed was read.

### The sloped-top merge (Task 23)

**L1 is in** (§9.3, D12), in `fluid.ts`, for water and lava tops alike:
- **L1a.** A sloped top enters the slice masks with key A's bit 24 (`KA_SLOPED`) and its whole keys whatever the test-only `keyMask` (the plan's rulings P38). So `mergeSlice` merges only identical (face, depth, four drops, light, key C) tuples, never with a flat top. Neighbours share their corners, so identical tuples meet only along an axis where the drops do not change, and each such merge is exact.
- **L1b.** `mergeSloped` then takes the slice's sloped tops that L1a left 1 × 1. It grows rectangles in `mergeSlice`'s order while every member's four drops lie on the affine field its first member sets (whole ninths per cell on each axis). Members also need the first member's face, depth, light (key B, equal across members) and key C. A first member that is not planar stays 1 × 1 with its own drops. Each rectangle goes through `emit` with its corners' drops, so it is split by `splitV0V2` over them (planar: v0-v2) and listed as any quad.
- **Reveal keys.** Key C carries the reveal key, so a reveal-keyed top merges only with tops of the same arrival. Caps are emitted 1 × 1 and never enter the masks.

**Measured** (`render.metric.ts`, Medium meshing; R5 is parked at 'SP7c', so these are recorded only). "Before" is Task 22's reading at b0d6324 (ceiling-full in, L1 not).

| tier | | `waterQuadsPerFace` | faces | quads | sloped | `slopedShare` | open quads | open sloped | occ quads |
|---|---|---|---|---|---|---|---|---|---|
| quick | before | 0.2740 | 48,059 | 13,168 | 4,995 | 0.379 | 12,666 | 4,503 | 502 |
| quick | after | **0.2643** | 48,059 | 12,704 | 4,531 | 0.357 | 12,213 | 4,050 | 491 |
| fast | before | 0.4696 | 1,003 | 471 | 140 | 0.297 | 462 | 131 | 9 |
| fast | after | **0.4516** | 1,003 | 453 | 122 | 0.269 | 445 | 114 | 8 |

- **Against the model** (recon-surface §1.3): L2 + L1 is about 0.26 on quick, and 0.2643 is read. Sloped quads fall 9.3 % on quick (4,995 → 4,531) and 12.9 % on fast. Recon's −9.8 % (28,188 → 25,426) was read before L2, on a population L2 has since cut by more than four fifths.
- **Faces are unchanged** on both tiers: L1 merges only, and it draws exactly the faces it drew before.
- **Quick per region**, open quads and open sloped before → after: seed '42' spawn 376 → 354 and 227 → 205; seed '1' spawn 2,216 → 2,136 and 757 → 677; amplified 2,265 → 2,096 and 1,332 → 1,163; floating_islands 3,673 → 3,599 and 635 → 561; cave C(0, 0) 113 → 103 and 79 → 69; settle window 0 854 → 834 and 380 → 360; settle window 1 594 → 559 and 414 → 379; R5 coast 1,332 → 1,302 and 286 → 256; R5 lake 1,243 → 1,230 and 393 → 380. The occluded flowing tops' quads are 502 → 491 (some of the tunnel streams' sloped tops merge).
- **R1 is 0 / 0** on quick (64,333 visible water faces) and on fast (7,815); `xray` and `xrayFluid` are 0.
- **F4's render parts are 0 / 0** on both tiers (`endFaces`, `capOverlap`). F4's capOverlap now reads a sloped quad over several cells per cell, on its plane, and refuses one off its plane. The recorded `revealQuadRatio` moves 1.0506 → 1.0513 pooled (worst column 1.1038 → 1.1054), because the static mesh merges a little more than the revealing one. `capsPerVoxel` is unchanged at 1.328 and `cutoutKept` at 0.
- **Coplanarity** is pinned exactly in ninths in `meshFluid.test.ts`. Every merged top's corners equal the unmerged voxels' corner drops, and every voxel corner it covers lies on its plane. This holds on the pool, the spill, a valley, an x ramp and a two-axis ramp. A two-axis ramp with one voxel's light or depth differing does not merge across that voxel. Under each `keyMask` part the sloped quads are byte-identical to the unmasked mesh's.
- `mesh.section` is re-measured at Task 27 (§13.3).

### Fancy's facets (Task 24)

**M4 is in** (§9.4, D13), in `water.glsl.ts`. The vertex shader passes a flat `vUp`, 1.0 when the word's `face` field is up. Inside Fancy's branch, on an up face, the derivative normal n becomes `normalize(mix(vec3(0.0, n.y < 0.0 ? -1.0 : 1.0, 0.0), n, FACET_K))` before the ripples and the Fresnel. The axis is the up axis on n's own side: water is double-sided and n faces the camera, so a top seen from below has n ≈ (0, −1, 0), which a fixed +y axis would mix to zero. A flat top's n is the axis itself, so the open sea and its ripples are unchanged at any k. Fast is byte-identical, and the program is still one program with the tier uniform (no relink). **k = 0.3.**

**The shots** (scratch, not committed; Task 32 takes the committed shots). They were taken in headless SwiftShader at RD 12, 1400 × 900, with night vision off, on the archipelago world of seed '42'. There were four builds of the branch's code, k = 1.0 (today's look: `mix(up, n, 1)` is n), 0.3, 0.5 and 0.7, plus Fast. The script is the scratch `t24-shots.ts`, Task 22's with one preview per build.

| pose | eye x, y, z | yaw | pitch | time | query |
|---|---|---|---|---|---|
| `coastFancy1` | 432, 72.7, 13 | 90 | −65 | 10.5 | `?at=432,13&y=72.7&yaw=90&pitch=-65&time=10.5` |
| `coastFancy2` | 209, 65.6, −77 | 290 | −20 | 8.47 | `?at=209,-77&y=65.6&yaw=290&pitch=-20&time=8.47` |

- **Where.** `?at` places the eye at the integer x, z it is given, within 0.8 blocks of the user's screenshot eyes (432.8, 72.7, 13.3) and (209.2, 65.6, −76.3). The times are the screenshots' clocks (10:30, 08:28). Yaw and pitch frame each screenshot: `coastFancy1` looks down at the pit x 432-437, z 12-13, with the sea on the left and the sand steps on the right. `coastFancy2` faces the hollow's sea edge with the beach on the left, and its spill rim's light-blue triangle sits left of centre.
- **What moves.** The pixels that change between k 1.0 and k 0.3 by more than 30 (summed RGB) are only the spill rims' sloped tops. That is 15,540 at `coastFancy2` and 18,456 in a second view from the same eye (yaw 0, pitch −15, the shore's spill slopes). The open sea's ripples do not change. At `coastFancy1`'s steep downward view, no pixel moves by more than 30: the Fresnel is low at that angle for every k.
- **Facets against the flat water around them** at `coastFancy2`. Each figure is the sliver pixels' mean colour against the flat water's mean in the same box, as a summed RGB distance:

  | k | 1.0 (before) | 0.7 | 0.5 | 0.3 |
  |---|---|---|---|---|
  | distance | 72.4 | 44.2 | 30.3 | **22.7** |

  The shore view reads 106.5 / 77.4 / 64.6 / 54.3.
- **Verdict: k 0.3.** Its facets read closest to the flat sea around them. The bright triangle the user saw at `coastFancy2` is gone at 0.3, faint at 0.5 and still visible at 0.7. The open sea's ripples are unchanged at every k, so none flattens them.
  - The rim's saturated-blue patch beside the triangle is its side face toward the dry hollow, seen through the water. It is the same at every k and in Fast, so the pit stays visible (the fill is SP7d's, Point 3 (a)).
  - On the amplified `spillSlope` (k 1.0 against 0.3, 4,310 pixels move), the steep facets' bright streaks are gone, and the slope's shape still reads from its edges and side faces.
- **Underwater.** An underwater shot looks up at the sea's tops at Fancy, from eye (208, 58, −91), yaw 180, pitch 45, at k 0.5 (the plan's check), 0.3 and 1.0. Every shot shows no NaN or black pixel: none is (0, 0, 0), and the smallest summed RGB is 94 in each. The same holds for all 46 shots of the task (the framing passes included): none has a (0, 0, 0) pixel.
- **Light seams on merged sloped tops** (rulings R26 item 2). A pre-L1 build of b0d6324 was compared with this code at k 1.0 and in Fast.
  - At every pose, L1 changes at most 41 pixels at Fancy and 286 in Fast. Those pixels lie only along the far shoreline; no merged top near the eye differs.
  - The poses: the shore view from `coastFancy2`'s eye, two views of `coastFancy1`'s spill ramps and `spillSlope`.
  - No light seam shows on any sloped top.
  - The faint one-pixel lines inside `spillSlope`'s pool are not L1's: they show in the pre-L1 build, at every k and in Fast. They run along edges of faces under the surface.
  - None of these views frames a large merged sloped top close up, so the check is as wide as these poses.
- **The machine:** the EC check ran right before the runs. AC was online. Six threads ran at 3.31-3.43 GHz at 71 °C and twenty at 1.72-2.90 GHz at 56-67 °C, near Task 22's reading and not a cap sign (§1.1). Nothing timed was read.

### The R5 checkpoint (Task 25)

**Read after L1, L2 and M4** (§9.1, D25; `render.metric.ts`, Medium meshing, the static mesh; at 703092c). M4 is a shader change, so it moves no quad; quick and fast read what Task 23 read.

| tier | `waterQuadsPerFace` | faces | quads | sloped | `slopedShare` | open faces | open quads | open sloped | occ faces | occ quads | occ sources | occ flowing | regions / columns |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| quick | **0.2643** | 48,059 | 12,704 | 4,531 | 0.357 | 47,557 | 12,213 | 4,050 | 502 | 491 | 0 | 502 | 9 / 472 |
| full | **0.2880** | 63,259 | 18,216 | 6,384 | 0.350 | 62,669 | 17,648 | 5,830 | 590 | 568 | 0 | 590 | 15 / 856 |
| fast | **0.4516** | 1,003 | 453 | 122 | 0.269 | 994 | 445 | 114 | 9 | 8 | 0 | 9 | 1 / 16 |

- **The commands:** `npx vitest run --project metrics-quick test/metrics/render.metric.ts`, `--project metrics-fast` and `METRICS_TIMEOUT_SCALE=3 npx vitest run --project metrics-full test/metrics/render.metric.ts`, each green (5 passed, 2 skipped).
- **Against §9.1:** quick 0.5171 → 0.2643, fast 0.7693 → 0.4516 and full 0.5605 → 0.2880 since SP7a. The model said about 0.26 on quick (L2 + L1), about 0.46 on fast and about 0.29 on full (L2).
- **No STOP:** neither quick nor full is above 0.35 (Point 2 (a)). Fast's reading is recorded only.
- **The bound** by Point 2 (a)'s rule, `up(r) = ⌈round(r · 10⁶) / 50,000⌉ · 0.05`: quick up(0.264342) = 0.30, full up(0.287959) = 0.30, so **max 0.30** on quick and full (`tiers: ['quick', 'full']`), `activeFrom` 'SP7b'. Quick passes with 0.036 of room and full with 0.012.
- **What is left under the bound:** no source under rock is counted on any tier. The occluded tops left are flowing water under rock (502 on quick, 590 on full), which ceiling-full does not fill. Open tops are 99 % of the counted faces and 96.1 % (quick) and 96.9 % (full) of their quads. The 0.1 aim needs `depth` and light out of the vertex word, the renderer lever, which goes to SP11 (§17).
- **R1 and F4 on full:** R1's `hiddenEmitted` and `visibleMissing` are 0 (86,442 visible water faces), and `xray` and `xrayFluid` are 0. `F4.endFaces` and `capOverlap` are 0. F4's recorded figures are the same on every tier: `revealQuadRatio` 1.0513 pooled (worst column 1.1054), `capsPerVoxel` 1.328, `cutoutKept` 0.

Full, per region (`.out/R5split.json`; the quick per-region figures are Task 23's):

| region | open faces | open quads | open sloped | occ faces | occ quads | occ flowing |
|---|---|---|---|---|---|---|
| seed '42' spawn (0, 0) | 610 | 354 | 205 | 25 | 22 | 25 |
| seed '1' spawn (64, 0) | 5,329 | 2,136 | 677 | 36 | 36 | 36 |
| seed '2' spawn (448, 384) | 3,405 | 1,494 | 583 | 11 | 11 | 11 |
| seed '3' spawn (−320, 256) | 8,354 | 1,881 | 203 | 4 | 4 | 4 |
| seed '4' spawn (0, 0) | 552 | 466 | 84 | 20 | 16 | 20 |
| seed '5' spawn (−64, 0) | 120 | 102 | 82 | 11 | 9 | 11 |
| seed '6' spawn (0, 0) | 1,099 | 405 | 116 | 3 | 2 | 3 |
| seed '7' spawn (0, 0) | 1,582 | 1,087 | 712 | 39 | 35 | 39 |
| amplified window (−640, 0) | 4,770 | 2,096 | 1,163 | 311 | 307 | 311 |
| floating_islands window (−768, −1408) | 17,075 | 3,599 | 561 | 21 | 21 | 21 |
| cave region C(0, 0) | 156 | 103 | 69 | 6 | 6 | 6 |
| settle window 0 (coast) S(19, −30) | 1,637 | 834 | 360 | 29 | 29 | 29 |
| settle window 1 (contact) S(1, 0) | 694 | 559 | 379 | 37 | 37 | 37 |
| R5 coast window V(−8, −8) | 13,374 | 1,302 | 256 | 22 | 18 | 22 |
| R5 lake window V(−2, 0) | 3,912 | 1,230 | 380 | 15 | 15 | 15 |

No region counts a source under rock (occ sources 0 in every row).

### `riverMouth` (Task 26)

**The link exists** (§10, D15; a46ca27, the pose corrected in the spec by e99a70d, rulings R30). `riverMouthPrescan` (`test/harness/riverMouth.ts`) scans the column field on a 4-block lattice within 2,048 blocks of spawn and clusters 64 apart. Its nearest archipelago mouth is (64, 448), 453 blocks from spawn. One region there (chunks (0, 23), 10 × 10; T-deep with the settle reference, as the caves metric's poses are found) ran `waterExamples` with the tightened predicate: some position within 2 blocks (Chebyshev) of q has `offset0` < 63. The first hit is **(63, 63, 447)**, the west end of a mouth about 32 wide, where the river along z 447-460 meets the sea to the north. Planning's (91, 63, 443) is the same mouth's east end, which only the stricter "q itself low" reading would pick. The predicate without the tightening gives the same hit here, and `test/unit/water.test.ts` pins the tightening on hand-built banks. The pose is recorded in `assets/sp7b/water.examples.json` (tier `tool`, head e0384dd). Its link opens at an eye of its own, (79, 84, 472), yaw 0, pitch −45, because the computed eye (17 above, pitch −60) framed mostly open sea (rulings R30 item 2; Task 32's links, `review-river-mouth.png`). Rivers at 63 are surface water, so nothing at the mouth is animated. A tool run, not a CI test; the generator is unchanged.

### The bench on SP7b's code (Task 27)

§13.3's rows on 2026-12-01 at 03:55-04:10 (CET), on the branch at a283b00 (lever 30b) with Task 27's bench changes. Every command ran as `flock .superpowers/sdd/heavy.lock systemd-run --user --scope -q -p MemoryMax=6G -p MemorySwapMax=512M npm run bench|bench:record`, each right after its own EC check (rulings R6, R29: AC online read 1; 6 then 20 own busy threads, 16 s each, sampled at 5, 10 and 14 s while busy, the P-cores cpu0-11 and the E-cores cpu12-19 apart, stopped by their PIDs), with `free -m` ≥ 6,000 MB available (11,979-12,112 MB). Each run took 147.5-149.2 s inside vitest.

**EC checks**: no cap's signs on any of the three (§1.1, rulings P1, R29: the P-cores never near 0.4-1.2 GHz under 20 threads).

| before | 6 threads, top-6 | 20 threads: P-cores / E-cores |
|---|---|---|
| the exempt run (03:55) | 4.10 / 4.10 / 4.10 GHz at 90 / 92 / 92 °C | P 2.39 / 2.40 / 2.40, E 2.18 / 2.20 / 2.20 GHz at 60 / 59 / 60 °C |
| the record (04:00) | 4.10 / 4.10 / 4.10 GHz at 86 / 89 / 89 °C | P 2.40 / 2.40 / 2.39, E 2.20 / 2.20 / 2.20 GHz at 59 / 58 / 58 °C |
| the gated run (04:04) | 4.10 / 4.10 / 4.10 GHz at 86 / 88 / 89 °C | P 2.39 / 2.39 / 2.39, E 2.20 / 2.20 / 2.20 GHz at 58 / 58 / 58 °C |

The 20 threads ran at PL1 from the start (the goldens check and the previous bench had just spent the package's PL2 budget), P 2.36-2.40 GHz at 58-60 °C: rulings R29's healthy P ≥ about 2.2 GHz. The 6-thread package read 86-92 °C (Task 3: 67-71 °C) at the full 4.10 GHz; `package_throttle_count` rose during the checks and the runs (6,714 before the first check, 8,083 after the last): thermal limits under load, not the EC cap.

**Lever 30b first** (rulings R31). Task 27's first run (2026-12-01 03:07, the EC check healthy) read `reveal.frame` p50 1.200 / p99 1.366 ms against the 0.25 ms gate: the one arrival step wrote all 32,000 due quads. Task 30's lever 30b (a283b00) caps the manager's walks at 512 quads a frame, the columns nearest the camera's first, each quad whole; the synthetic worst case is unchanged (32 revealing spring columns, 1,000 listed quads each, all 32,000 changing state in the timed step), and its untimed setup now also steps 0 s until the walks are no longer behind, so every hop-0 cap is written before the timed step. With the cap the step writes 512 of the 32,000 due: `reveal.frame` p50 0.016-0.017 / p99 0.019-0.020 ms over the three runs, inside the gate with 12× headroom. Levers 30a and 30c were not needed for it (rulings P47: 30a cannot move this bench).

**1. The exempt run** (`BENCH_EXEMPT=decorate.column,mesh.section,mesh.xray npm run bench`, against Task 3's record): every gate passed, exit 0. Against Task 3's ratios the rows moved between −4.3 % (`column.sample`) and +2.0 % (`terrain.real`); `decorate.column` +0.8 %, `mesh.section` −3.0 %, `mesh.xray` −0.3 % (the three exempted rows, all inside +30 % anyway); kill criterion 0.85. Its absolutes: P1 column p50 0.339 / p99 0.483 ms; `terrain.real` 10.274 / 17.006 (run 1 of the previous attempt read p99 20.722, a one-off spike); `aquifer.column` 0.299 / 1.046; `terrain.islands` 11.164 / 18.191; `light.column` 3.161 / 4.780; `light.column.lava` 3.511 / 4.028; `mesh.section` 0.331 / 0.900; `reveal.frame` p99 0.019; `relight.edit` p99 0.482; `persist.flush` p99 0.791; `paste.max` p99 147.483; `paste.maxLit` p99 242.862; `slice.caves128` 241.348; `slice.biome3d128` 235.550.

**2. The record** (`npm run bench:record`): no absolute gate failed, so it wrote `test/baselines.json`: `date` 2026-11-28 → 2026-12-01, `killRatio` 0.846 → 0.853, and the 47 kernels, the two new `BENCH_ROWS` (`reveal.table` after `decorate.column`, `reveal.frame` after `mesh.section`) among them; `machine` and `node` unchanged. The rows moved between −8.5 % (`column.point`) and +6.6 % (`density.cornerInlined`) on Task 3's ratios. The SP7b rows:
- `decorate.column` p50 1.221 / p99 1.652 ms (master's target 3 / 8 ms), ratio 1,911,994.478 (Task 3: 1,813,490.653, +5.4 %): its rise by design is declared here (the two-phase settle and the arrival BFS, run inside D), small on this sample because 9 of its 292 columns hold a spring in their window (two phases) and 2 list reveal entries (64 in all).
- `reveal.table` p50 0.071 / p99 0.166 ms, ratio 110,127.433: `arrivalTable` alone on settle window 0's spring column (118, −176), 1 spring, 59 spring-flow voxels, 59 entries, 65 states; recorded, no gate.
- `mesh.section` p50 0.333 / p99 0.906 ms (gate 1.0 / 2.5) with L1, L2 and the static path, on its unchanged sample (1,853 sections); the revealing path beside it, `mesh.section.reveal` (a log line, not a row), p50 0.329 / p99 0.700 ms (6 keyed sections, 225 listed quads). Not tight, so rulings R25's strip-gate narrowing is not needed (rulings R31 item (4)).
- `reveal.frame` p50 0.017 / p99 0.019 ms (gate 0.25 ms p95, gated through p99), ratio 26,845.311.

**3. The gated run** (`npm run bench`, against the new record): every gate passed, exit 0. Against the record the rows moved between −9.7 % (`column.sample`) and +3.6 % (`terrain.caves.warm`); against Task 3's ratios between −11.3 % (`column.point`) and +1.3 % (`map.tile.b256.relief`), so every row also sits inside +30 % of Task 3's baselines. Kill criterion 0.85. Its absolutes (reading against gate): P1 column p50 0.340 / p99 0.471 ms (0.7 / 1.2); `terrain.real` 10.011 / 15.597 (13 / 20); `aquifer.column` 0.296 / 1.104 (1.0 / 2.5); `slice.vertical128` p50 115.415 (300); `slice.partWorst` 63.936 (250); `session.commitMaxTree` 3.290 (4); `terrain.islands` 11.351 / 18.455 (14.5 / 26.5); `light.column` 3.161 / 4.796 and `light.column.lava` 3.552 / 4.141 (4 / 8); `decorate.column` 1.159 / 1.606 (recorded against 3 / 8); `reveal.table` 0.065 / 0.157 (recorded); `mesh.section` 0.333 / 0.891 (1.0 / 2.5); `mesh.section.reveal` 0.326 / 0.698 (logged); `reveal.frame` p99 0.020 (0.25); `relight.edit` p99 0.491 (3); `persist.flush` p99 0.806 (2); `paste.max` p99 142.522 (800); `paste.maxLit` p99 240.028 (1,600); `slice.caves128` 245.997 (300); `slice.biome3d128` 231.992 (300).

Every row's ratio (`calibration.fmix32` = 1; the gate is +30 % over the recorded ratio):

| row | ratio Task 3 (2026-11-28) | exempt run | vs Task 3 | recorded 2026-12-01 | vs Task 3 | gated run vs the record |
|---|---|---|---|---|---|---|
| `calibration.fmix32` | 1 | 1.0 | +0.0 % | 1 | +0.0 % | +0.0 % |
| `lattice3.slice` | 35.034 | 34.975 | −0.2 % | 34.513 | −1.5 % | +0.7 % |
| `perm512.slice` | 43.114 | 42.589 | −1.2 % | 42.533 | −1.3 % | +0.9 % |
| `lattice3.random` | 35.634 | 35.608 | −0.1 % | 35.244 | −1.1 % | +1.2 % |
| `perm512.random` | 42.14 | 41.906 | −0.6 % | 41.651 | −1.2 % | +0.8 % |
| `normal.z2.climateC` | 499.797 | 499.438 | −0.1 % | 492.678 | −1.4 % | +0.1 % |
| `normal.z3.density3d` | 347.296 | 342.715 | −1.3 % | 336.778 | −3.0 % | +0.6 % |
| `spline.offset` | 70.255 | 70.486 | +0.3 % | 69.578 | −1.0 % | +0.9 % |
| `spline.mix3` | 136.447 | 136.382 | −0.0 % | 134.811 | −1.2 % | +1.2 % |
| `detErf` | 4.897 | 4.902 | +0.1 % | 4.807 | −1.8 % | +2.1 % |
| `stageHashes.genKey` | 834255.368 | 829447.409 | −0.6 % | 821317.287 | −1.6 % | +0.9 % |
| `column.point` | 27041.911 | 26261.677 | −2.9 % | 24756.704 | −8.5 % | −3.1 % |
| `column.sample` | 557035.618 | 533177.325 | −4.3 % | 590519.003 | +6.0 % | −9.7 % |
| `map.tile.b64.biome` | 497330479.574 | 491089191.115 | −1.3 % | 498429803.814 | +0.2 % | −1.1 % |
| `map.tile.b16.relief` | 483087382.928 | 479143967.136 | −0.8 % | 485602667.448 | +0.5 % | −1.7 % |
| `worker.configure` | 5732699.478 | 5672021.777 | −1.1 % | 5670830.453 | −1.1 % | −0.3 % |
| `map.tile.b256.biome` | 80451749.862 | 77242438.69 | −4.0 % | 79452063.703 | −1.2 % | +0.2 % |
| `map.tile.b256.relief` | 81477715.882 | 80676331.755 | −1.0 % | 83181491.348 | +2.1 % | −0.8 % |
| `store.alloc` | 246.321 | 244.212 | −0.9 % | 241.647 | −1.9 % | +1.4 % |
| `density.corner` | 3620.003 | 3499.889 | −3.3 % | 3692.883 | +2.0 % | −5.5 % |
| `density.cornerInlined` | 1290.303 | 1272.295 | −1.4 % | 1375.504 | +6.6 % | −7.0 % |
| `terrain.real` | 15812462.45 | 16127330.918 | +2.0 % | 15525581.718 | −1.8 % | +1.3 % |
| `aquifer.column` | 476210.258 | 468617.247 | −1.6 % | 480330.946 | +0.9 % | −3.3 % |
| `caveBiome.column` | 414362.571 | 403295.08 | −2.7 % | 417573.63 | +0.8 % | −2.2 % |
| `surface.column` | 2258953.416 | 2283208.246 | +1.1 % | 2195137.92 | −2.8 % | +0.6 % |
| `slice.vertical128` | 182804783.056 | 182100600.866 | −0.4 % | 181796701.44 | −0.6 % | −0.4 % |
| `slice.horizontal128` | 1508062422.164 | 1498718477.435 | −0.6 % | 1521493986.93 | +0.9 % | −1.4 % |
| `slice.partWorst` | 103675702.293 | 101601969.381 | −2.0 % | 100237844.268 | −3.3 % | +0.1 % |
| `session.commitMaxTree` | 5248669.057 | 5168442.527 | −1.5 % | 5154090.697 | −1.8 % | +0.1 % |
| `terrain.islands` | 17681022.681 | 17523647.06 | −0.9 % | 17425296.807 | −1.4 % | +2.2 % |
| `light.column` | 4922556.795 | 4962871.532 | +0.8 % | 4966815.536 | +0.9 % | −0.2 % |
| `light.column.lava` | 5599962.821 | 5510802.665 | −1.6 % | 5594128.389 | −0.1 % | −0.4 % |
| `decorate.column` | 1813490.653 | 1827778.009 | +0.8 % | 1911994.478 | +5.4 % | −4.9 % |
| `reveal.table` | (new) | 102356.033 | — | 110127.433 | — | −7.7 % |
| `mesh.section` | 536186.503 | 520111.932 | −3.0 % | 519130.246 | −3.2 % | +0.7 % |
| `reveal.frame` | (new) | 25427.698 | — | 26845.311 | — | −2.5 % |
| `relight.edit` | 37406.522 | 37755.903 | +0.9 % | 37829.597 | +1.1 % | −1.8 % |
| `persist.flush` | 1155963.389 | 1147767.192 | −0.7 % | 1140643.671 | −1.3 % | +0.9 % |
| `paste.max` | 226677852.619 | 224377171.023 | −1.0 % | 240745557.395 | +6.2 % | −9.4 % |
| `paste.maxLit` | 376034216.152 | 373808045.895 | −0.6 % | 394700282.55 | +5.0 % | −6.2 % |
| `terrain.caves.warm` | 14813991.723 | 14617551.34 | −1.3 % | 14335274.37 | −3.2 % | +3.6 % |
| `carver.paths` | 39711.411 | 38590.491 | −2.8 % | 38866.109 | −2.1 % | −0.6 % |
| `mesh.xray` | 118663.876 | 118277.788 | −0.3 % | 118001.056 | −0.6 % | +0.7 % |
| `slice.caves128` | 393730686.531 | 378903782.248 | −3.8 % | 379552312.632 | −3.6 % | +1.7 % |
| `slice.biome3d128` | 379840385.99 | 369873195.269 | −2.6 % | 363422150.013 | −4.3 % | +0.2 % |
| `cull.walk.rd12` | 555910.847 | 544352.202 | −2.1 % | 546693.331 | −1.7 % | −0.6 % |
| `cull.walk.rd16` | 1002713.052 | 1002152.054 | −0.1 % | 993573.795 | −0.9 % | +1.7 % |

### The Chrome cells on SP7b's code (Task 29)

Every Iris Chrome route measured on SP7b's code (the branch at c5f5cc9, Task 28's LR pose as amended by rulings R35, with Task 29's `--sim rd` flag in the tool) on 2026-12-01 at 22:42-23:58 (CET) by the agent into `assets/sp7b/` (§13.4): the bench twice (both recorded, the second committed), the bench with 4 workers, the flight, the enter route, the RTX bench (recorded) and, last, the bench with the simulation distance at the RD (recorded). The app was built once (`npm run build`, under the heavy lock), then every run was `npm run measure:chrome -- … --skip-build`: its own preview on a free port, its own headful Chrome 158.0.8127.88 and `mktemp` profile, a cold driver shader cache (`MESA_SHADER_CACHE_DISABLE=true` in that Chrome's environment only; the RTX run `__GL_SHADER_DISK_CACHE=0`). **Mode: native Wayland**, the same as the OS cells (rulings R11, P6; `ozonePlatform` `wayland` in every file). Raw files and the runner's logs are in `test/metrics/.out/task29b/` (git-ignored).

**Conditions**, read-only right before each run, each run under the heavy lock with nothing else of the agent's running: **eDP-1 the only connected display** (rulings R34 (2): the user unplugged the DisplayLink and HDMI monitors; `/sys/class/drm/*/status` connected only for `card1-eDP-1`, and Mutter `GetCurrentState` listing only eDP-1 with its current mode 1920x1080@240.001); PRIME on-demand; AC online; the Wayland session `LockedHint=no`; at least 10,061 MB available; the 1-minute load ≤ 1.0 and `x86_pkg_temp` below 65 °C at each start (waited down in a bounded loop after the EC check). Every run's pacing probe read a median of 4.200 ms (p5 4.100, p95 4.200-4.300; inside 4.165 ± 0.05) and every timed file's own `displayIntervalMs` read 4.165, with frame p95 4.165 in every timed block: the window fullscreen at 0, 0, 1920 × 1080 (viewport 1920 × 1080 @ 1) paced at 240 Hz on eDP-1. Renderer `ANGLE (Intel, Mesa Intel(R) Iris(R) Xe Graphics (ADL GT2), OpenGL ES 3.2)` (the RTX run: `ANGLE (NVIDIA, Vulkan 1.4.329 (NVIDIA NVIDIA GeForce RTX 3060 Laptop GPU (0x00002520)), NVIDIA)`), RegionBatch.

**The EC check** (rulings R6, P1, R29) right before each run: 6 own busy threads, then 20, 16 s each, sampled at 5, 10 and 14 s while busy, the P-cores (cpu0-11) and the E-cores (cpu12-19) read apart, each thread stopped by its PID. No cap's signs on any of the seven: the P-cores under 20 threads read 3.07-4.10 GHz (never near 0.4-1.2), and `package_throttle_count` did not move during any check (+2 during bench 2's); it rose only during the runs (23,295 → 36,895 over the session, the power limits under the bench's own load).

| run | 6 threads, top-6 (5 / 10 / 14 s) | 20 threads, top-20; P-cores / E-cores (5 / 10 / 14 s) | at the start: load, `x86_pkg_temp`, hottest zone | load at the end | exit |
|---|---|---|---|---|---|
| bench 1 (22:42) | 4.100 / 4.100 / 4.100 GHz at 70-74 °C | 3.780 / 3.780 / 2.900; P 4.100 / 4.100 / 3.100, E 3.30 / 3.30 / 2.60 GHz at 75 / 76 / 59 °C | 0.94, 43 °C, `x86_pkg_temp` 43 °C | 2.43 | 0 |
| bench 2 (committed, 22:55) | 4.100 / 4.100 / 4.100 GHz at 78-79 °C | 3.772 / 2.900 / 2.900; P 4.086 / 3.100 / 3.100, E 3.30 / 2.60 / 2.60 GHz at 83 / 65 / 64 °C | 0.87, 45 °C, `x86_pkg_temp` 46 °C | 2.92 | 0 |
| bench w4 (23:09) | 4.100 / 4.100 / 4.100 GHz at 75-77 °C | 3.780 / 2.900 / 2.895; P 4.100 / 3.100 / 3.091, E 3.30 / 2.60 / 2.60 GHz at 81 / 64 / 63 °C | 0.90, 44 °C, `TCPU_PCI` 44 °C | 1.84 | 0 |
| flight (23:21) | 4.100 / 4.100 / 4.100 GHz at 78-79 °C | 3.780 / 2.900 / 2.883; P 4.100 / 3.100 / 3.072, E 3.30 / 2.60 / 2.60 GHz at 83 / 64 / 62 °C | 0.97, 48 °C, `x86_pkg_temp` 48 °C | 0.97 | 0 |
| enter (23:26) | 4.100 / 4.100 / 4.100 GHz at 75-78 °C | 3.763 / 3.775 / 2.900; P 4.071 / 4.092 / 3.100, E 3.30 / 3.30 / 2.60 GHz at 81 / 83 / 65 °C | 0.98, 47 °C, `x86_pkg_temp` 49 °C | 5.53 | 0 |
| bench RTX (23:32) | 4.101 / 4.100 / 4.100 GHz at 70-75 °C | 3.773 / 3.766 / 2.900; P 4.088 / 4.076 / 3.100, E 3.30 / 3.30 / 2.60 GHz at 80 / 81 / 62 °C | 0.87, 43 °C, `TCPU_PCI` 45 °C | 2.56 | 0 |
| bench sim = RD (23:45) | 4.100 / 4.100 / 4.101 GHz at 77-78 °C | 3.777 / 3.754 / 2.900; P 4.095 / 4.057 / 3.100, E 3.30 / 3.30 / 2.60 GHz at 82 / 84 / 63 °C | 0.80, 44 °C, `TCPU_PCI` 47 °C | 2.75 | 0 |

The tool's end-of-run load warning fired on every bench-route run and the enter run (2.43-5.53), from the bench's and the enter route's own workers, as in Task 5 and SP7a. The enter file's 13 console entries are Chrome's "Blocked attempt to show a 'beforeunload' confirmation panel" notices, the same 13 as the OS cell's; the other files have none.

**The gate check** (Step 2): `g1.metric.ts`' eleven calls (the ten of Task 5 plus `G1.reveal`) and its recorded test read the committed files from `assets/sp7b/`: **12 of 12 pass** (`npx vitest run --project metrics-quick test/metrics/g1.metric.ts`, and again in Step 4's `npm run test:metrics`). Times in ms; OS = the OS cells of Task 5 (run 2, committed / run 1 / run 3 for the bench), the spread their |difference|; "moved" marks a cell outside that spread (§13.4: reported with its cause).

| cell | gate | SP7b (committed) | SP7b bench 1 | OS (run 2 / run 1 / run 3) | |
|---|---|---|---|---|---|
| flight: p95 / draw calls / main p95 | 16.7 / 100 / 6 | 4.165 / 18 / 1.345 | – | 4.165 / 18 / 1.55, 1.475 | main p95 moved (−0.13) |
| stream p95 / over33 / draw calls / main p95 | 16.7 / 0 / 100 / 6 | 4.165 / 0 / 16 / 2.815 | 4.165 / **1** / 17 / 2.82 | 4.165 / 0, 1, 0 / 17 / 2.95, 2.985, 2.935 | main p95 moved (−0.12); draw calls 16 (−1) |
| `mediumGpuMB` | 150 | 140.95 | 140.85 | 139.5 / 141.4 / 139.8 | within |
| `mediumFill4wMs` (the w4 run) | 6,000 | 5,515.6 | – | 5,520.9 / 5,554.6 | within |
| w4 stream p95 / over33 / draw calls / main p95 (recorded) | – | 4.165 / 0 / 15 / 2.135 | – | 4.165 / 0 / 17 / 2.235, 2.19 | main p95 −0.06, draw calls −2 |
| live p95 / over33 / gpuMB | 16.7 / 0 / 150 | 4.165 / 0 / 116.98 | 4.165 / **1** / 117.6 | 4.165, 8.33 / 0 / 117.3, 117.6 | gpuMB moved (−0.3) |
| `editVisibleP95` | 50 | 25.26 | 25.28 | 25.2 / 29.1 | within |
| flush: over33Added / p95AddedMs / editVisibleAddedMs / flushEditVisibleP95 / replyDuringFlushP95Ms | 1 / 4.17 / 8.33 / 50 / 5 | 0 / 0 / −0.51 / 20.97 / 2.99 | 0 / 0 / −2.05 / – / 1.94 | 0 / 0 / 0.31, −0.03, −0.76 / 21.0, 21.0, 21.5 / 1.40, 1.28, 1.14 | replyDuringFlush moved (+1.6) |
| paste: over33 / sweep over33 / p95Added / house p95 / max paste / ghost slice | 0 / 0 / 4.17 / 500 / 2,000 / 4 | 0 / 0 / 0 / 140.2 / 396.7 / 1.74 | **2** (L12b, L12c) / – | 0, 1, 0 / 0 / 0 / 144.2, 142.5, 143.1 / 390.8, 408.8, 395.6 / 1.68, 1.73, 1.73 | house p95 moved (−2.3) |
| caves p95 / over33 / main p95 / cullMainMeanMs / cullMainMaxMs | 16.7 / 0 / 6 / 1.0 / 1.5 | 4.165 / 0 / 1.58 / 0.021 / 0.565 | 4.165 / 0 / 1.495 / 0.021 / 0.55 | 4.165 / 0 / 1.44, 1.49, 1.45 / 0.019, 0.020, 0.020 / 0.55, 0.54, 0.61 | main p95 moved (+0.09) |
| xray p95 / over33 / main p95 / gpuMB / draw calls / toggle | 16.7 / 0 / 6 / 150 / 100 / 33 | 4.165 / 0 / 1.71 / 130.86 / 8 / 4.165 | 4.165 / 0 / 1.73 / 131.06 / – / 4.165 | 4.165 / 0 / 1.78 / 130.8, 131.1 / 8 / 4.165 | main p95 moved (−0.07) |
| xray biome p95 / over33 / colour toggle | 16.7 / 0 / 33 | 4.165 / 0 / 4.165 | the same | the same | within |
| water: `waterFancyGpuMs` / Fancy p95 / tier toggle / under water p95 | 1.2 / 16.7 / 33 / 16.7 | 0.321 / 4.165 / 4.165 / 4.165 | 0.170 / the same | 0.049, 0.156, 0.251 / 4.165 | `waterFancyGpuMs` moved (+0.07 over the OS range) |
| `enterRatio` (median of pairs 1-5) | 1.10 | 1.010 (median (a) 4,866.2, (b) 4,825.3; the new world 4,162.8) | – | 0.998 / 1.028 | within |
| **LR: `revealP95` / `revealOver33` / `revealMainP95` / `revealGpuMB`** | 16.7 / 0 / 6 / 150 | **4.165 / 0 / 2.94 / 121.93** | 4.165 / 0 / 2.83 / 121.93 | (no OS cell: a new leg) | – |

The moved cells, each within its gate: the main-thread p95s of the flight, the stream and the X-ray fell by 0.07-0.13 ms, and the house paste's p95 by 2.3 ms, all lower although SP7b's code only adds main-thread work (the reveal manager's step), so read as run-to-run drift, not as SP7b's effect; the stream's draw calls 16 (17 in bench 1 and in the OS cells) and the live `gpuMB` 116.98 (117.6 in bench 1) are inside SP7b's own two runs' spread; the caves main p95 rose by 0.09 ms (1.495 in bench 1, inside the OS spread); **`replyDuringFlushP95Ms` rose to 2.99 ms (1.94 in bench 1; 2.28 in the first Task 29 attempt; the OS cells 1.14-1.40)**, gate 5: the worker reply latency while the save flushes, consistent across the three SP7b runs, most likely SP7b's added worker work (the two-phase settle and the arrival BFS in D, `decorate.column` +5.4 % in Task 27) and the reveal manager's main-thread step, not isolated here; **`waterFancyGpuMs` 0.321 ms** (0.170 in bench 1; the OS cells 0.049-0.251), gate 1.2: Fancy's GPU p50 over Fast's at the coast pose, a difference of two GPU p50s whose run-to-run range is already 5× in the OS cells; SP7b changed Fancy's facets (M4, `FACET_K` 0.3) and merged sloped tops (L1), both on the water drawn there, which may account for part of it.

**The two causes after Task 36's whole-branch review** (rulings R36 item (3), R42 R3 and R4):
- **`replyDuringFlushP95Ms`** (2.99, 1.94 and 2.28 ms over SP7b's three runs, 1.14-1.40 on the OS cells, gate 5): the cause is probable, not isolated: SP7b's extra MESH traffic queued on the main thread ahead of the edit's worker reply. The reveal's own work on the reply path is small: an edit's `markEdited` costs at most 9 column lookups per dirty column, plus one finishing pass per area.
- **`waterFancyGpuMs`** 0.321 ms is one run. SP7b's other runs read 0.170 (bench 1) and 0.166 (sim = RD), both inside the OS cells' range 0.049-0.251, and OS run 3 shows the same pattern (Fancy and under water above Fast) with no reveal manager. The review's hypothesis (LW's Fast and Fancy parts starting while nearby springs still reveal) is refuted by the data: the sim = RD run reveals more near the coast and reads lower. The cause is not isolated; the reading is within the run-to-run noise of a difference of two GPU p50s, and far inside the 1.2 ms gate.

**The reveal leg LR** (the committed bench file; LR's pose (−1942.5, 78, 527.5), yaw 165, pitch −1, heading 230, rulings R35): R33 (1)'s checks hold on the first Iris bench run and on every run (`reveal.timedOut` [], `teleportError` null, `refillMs` 3,983.3 / 3,933.3 (cap 20,000), `legs.LR.frames.count` 5,753 / 5,733, `revealWritesPerFrame.max` 89 / 89); **`revealGpuMB` 121.93 MB** (rulings R35 (5): ≤ 150, the fit's ≈ 136 MB) against the old pose's 165.0 / 165.4. LR's leg: frame p50 / p95 / p99 4.165, max 12.5 (8.3 in bench 1), no frame over 33 ms, main p95 2.99 (the whole leg, the refill's frames included; the gated `revealMainP95` 2.94 reads only the hover's and the flight's, rulings R36 item (4)), draw calls max 17, `trianglesMax` 299,145 (the old pose's 1,797,245; the stream's about 417,000), `partialColumnFrames` and `mixedColumnFrames` 0. Recorded (`.out/G1.reveal.recorded.json`): simDistance 6; `revealStepMainP95` 0.125 ms; `revealWritesPerFrame` max 89, mean 0.45 (rulings R35 (4): the old pose's max 94, mean 0.46; above the 20 flag line, so the new pose's reveal work is not thin); `revealUploadKB` 2.26 (the old pose's 1.18); `revealRemeshes` 14 (6); `revealMainKB` 177.1 (257.8). As rulings R33 (8) notes, the burst inside the refill window is not counted, so these write and upload figures are the hover's and the flight's.

**The worst case, sim = RD** (`bench-iris-chrome-sim-rd.json`, recorded, never gated): simDistance 12; `revealP95` 4.165, `revealOver33` 0, `revealMainP95` 2.895, `revealGpuMB` 122.21; `revealStepMainP95` 0.120; `revealWritesPerFrame` max 111, mean 1.14; `revealUploadKB` 2.64; `revealRemeshes` 30; `revealMainKB` 177.1; refill 3,975.0. Its other blocks are within every gate too (stream p95 4.165, over33 0, main p95 2.85, `gpuMB` 140.97; its only frame over 33 ms is L0's first hover frame).

**The other files' LR** (recorded): the w4 bench `revealP95` 4.165, over33 0, main p95 2.115, `revealGpuMB` 114.13, writes max 89, refill 5,645.8, remeshes 14; the RTX bench (recorded once, §13.4, for the user's no-stutter check) 4.165 / 0 / 2.565 / 121.93, writes max 89, refill 3,641.6, its LR frame p99 8.33 and max 20.8. The RTX bench's other blocks: stream p95 4.165, over33 0, draw calls 17, main p95 2.325, `gpuMB` 142.39; live over33 0; its frames over 33 ms are L0's first hover frame (54.1 ms) and the map's first open in L14 (129.1 ms, `xrayMapOpenMaxMs`, recorded only).

**The frames over 33 ms and rulings R12** (only eDP-1 connected): **bench 1** had eight, five of them with R12's idle-main signature (main ≤ 2 ms, the frame before ≤ 6 ms): L0 frame 485, 62.5 ms (the hover's first frames, main 1.05; above R12a's 50-54 ms but the same frame), L5 17,761: 145.8 (main 1.18, before 0.65), L12 64,780: 166.6 (1.30, 2.03) and L12 78,403: 141.6 (1.61, 1.14); and three without it: L7 22,711: 166.6 (main 3.52, the frame before 13.41), L14 114,919: 162.4 (the map's first open, recorded only), L14 116,690: 158.3 after a RegionBatch `optimize` on frame 116,689 with a **159.8 ms main thread** (the RD 16 segment, recorded only), and LW 121,562: 166.6 after a 165.4 ms main-thread frame. In bench 1's cells they fail `mediumStreamOver33` (L5), `mediumLiveOver33` (L7, not R12's signature: main 3.52 ms after a 13.41 ms frame) and `pasteOver33` (L12b, L12c). By R12 bench 1 was repeated once: **bench 2 (the repeat, committed) is clean**: its only frames over 33 ms are L0's first hover frame (58.3 ms at frame 486, main 1.32; R12a's frame, a little above its 50-54 ms) and the map's first open in L14 (33.3 ms, main 2.04, `xrayMapOpenMaxMs`, recorded only), and every gate passes; so no gate failure. The w4 and sim = RD runs had only L0's first hover frame (50.0 ms each). Idle-main long frames thus appeared in 1 of SP7b's 4 Iris bench-route runs with only eDP-1 connected (bench 1, w4, sim = RD, bench 2), as in Task 5 (1 of 5 with HDMI-1 attached): unplugging the external monitors did not remove them; the cause (compositor or GPU) is not isolated.

**The first attempt at the old LR pose** (rulings R34; 2026-12-01 at 17:20-17:46, the branch at 8714c5f, eDP-1 primary with HDMI-1 and the DisplayLink monitor DVI-I-1 attached): two Iris bench runs, both with LR whole (R33 (1)'s checks held: `timedOut` [], refill 4,791.7 / 4,820.8, LR frames 5,858 / 5,877, writes max 94), read **`revealGpuMB` 165.0 / 165.4 MB > 150** at Task 28's first pose (−652.5, 285, −88.5; steep land, 1.80 M triangles), the reveal itself ≈ 1.2 KB uploaded a frame. Nothing was committed; the user chose a new pose with the 150 MB gate kept (R34 (1), R35), and the external monitors unplugged (R34 (2)) after 9 and 1 idle-main long frames in those two runs. Their raw files are in `test/metrics/.out/task29/` (evidence only, not cells).

### §20's audit (Task 31)

Every row of §20 against the branch `sp7b/water-reveal` at 2b4b340 plus Task 31's commit ("Task 31" below): the commit that placed it, or the line in the master (`docs/superpowers/specs/2026-09-26-architecture-design.md`) that receives it. "SP7c's line" is SP7c's entry's "Received from SP7b" line and "SP7c's SP7a line" its "Received from SP7a (via the SP7b split)" line, both landed by 3b03ab7 (§16 item 3), SP7c's line completed at Task 31 (O43, O44); "SP7d's entry" landed by 3b03ab7 (§16 item 4). Rows still open name the task that places them; none is missing.

| id | placed by | receiving line |
|---|---|---|
| O1 | 3b03ab7 (SP7b's entry, §16 item 2) | — |
| O2 | 47330b4, 51f63f0 (the setting) | SP7c's contents line (3b03ab7) |
| O3 | 3b03ab7 (SP7b's own deliverable) | SP7c's deliverable (3b03ab7) |
| O4 | 3b03ab7 (the pins moved) | SP7c's "Received from SP5c" line (3b03ab7) |
| O5 | — | SP7c's line: "the runtime sim on `fluidRules.ts` at 20 TPS" |
| O6 | — | SP7c's line: "a contact step and a drain step"; SP7c's SP7a line: "drains (unsupported flow)" |
| O7 | — | SP7c's line: "reactions with `obsidian` appended" |
| O8 | — | SP7c's line: "the 8k-updates cap", "the distance caps 12 / 14 at runtime" |
| O9 | 47330b4, 51f63f0 (the setting); 3b98632 (it bounds the reveal); 47330b4 (§16 items 8-9's limits) | SP7c's line: "the simulation distance bounding the sim" |
| O10 | — | SP7c's line: "the trailer's ticks" |
| O11 | 3b98632 (no remesh during a reveal; one static remesh after it) | SP7c's SP7a line: "coalescing and the remesh throttle" |
| O12 | — | SP7c's contents line and SP7c's line: "the bucket, paste, cut and move ticks", the 8k cap |
| O13 | — | SP7c's line: "the ghost drawing fluids" |
| O14 | 929ad06, 8714c5f, c5f5cc9 (LR; §16 item 13 in 929ad06); 3b03ab7 (§16 item 16) | SP7c's line: "the bench flood (L15) with F1, F2, F3" |
| O15 | — | SP7c's line: "truncated fronts waking on an edit" |
| O16 | — | SP7c's line: "the current's push" |
| O17 | — | SP7c's SP7a line: "buckets placing flowing water"; SP7c's line: "the bucket … ticks" |
| O18 | 3b03ab7 (§16 item 14's risk 10) | SP7c's line: "policy B if ever needed" |
| O19 | — (SP7b shows a pasted fall static: no table entries) | SP7c's line: "a pasted generated waterfall flowing" |
| O20 | 3b03ab7 (`activeFrom` 'SP7d'; §16 item 16) | SP7d's entry (3b03ab7) |
| O21 | b0d6324 (L2), 680aec9 (L1), e0384dd (the checkpoint, §16 item 11's R5 row) | the 0.1 aim and the renderer lever: SP11's line (4877bee, Task 39 Step 0; §16 item 21) |
| O22 | 703092c (D13); Task 31 (§16 item 18) | the fill: SP7d's entry (3b03ab7) |
| O23 | `floodedCeiling`: Task 32's review links | SP7c's SP7a line: "a larger flooded-cave review example" |
| O24 | a46ca27, e99a70d (the pose); Task 32 (the link) | — |
| O25 | fe1e31f, dd9583a, fc0dc8c, 954b71e, 64f4b5c, 3042701 (measured in d4f9370, 9067fbb, d064bf8); the exit's lever 344ac29 and its runs (4b9ef69, "CI at the exit (Task 38)"); the CI reduction owed: SP7c's line (c58bb27) | — |
| O26 | 3b03ab7 (§16 item 15's receivers); SP7b's own Cut line: 4877bee (Task 39 Step 0) | SP7c's Cut line (3b03ab7) |
| O27 | — | SP7c's MVP line (3b03ab7) |
| O28 | 3b03ab7 (F1-F3 at 'SP7c'); SP7b's Exit: §19, worded at 4877bee (Task 39 Step 0) and c58bb27 (the production check named) | SP7c's Exit line (3b03ab7) |
| O29 | 062059b (§16 item 7, D18) | — |
| O30 | 3b03ab7 (§4.11's heading), 062059b and c20d0e5 (the reveal paragraph), 47330b4 (the limits) | the rules' wording: SP7c (§16 item 9) |
| O31 | 3b03ab7 (§4.12's "(SP7c)") | — |
| O32 | 3b03ab7 (§16 item 6) | — |
| O33 | a3c7366 (the two-phase settle), 2b63c88 (the two-phase reference): DT1's settle parts at 0 | SP7c's Exit line: "DT1 with the sim's diffs" |
| O34 | 468ab02, 64cffe0 (the re-recorded baselines, +30 % on them) | SP7c's Exit line: "P1 tick p95 ≤ 4 ms" |
| O35 | 3b03ab7 (§16 item 20) | — |
| O36 | 3b03ab7 (§16 item 14) | — |
| O37 | 3b03ab7 (risk 9 unchanged; risk 16 new) | — |
| O38 | 3b03ab7 (§16 item 12's first sentence), 05ace7e (§3.14 as built) | — |
| O39 | 3b03ab7 (§16 item 6) | — |
| O40 | 3b03ab7 (§16 item 20) | — |
| O41 | 48b716c (`gen/fluids/` reveal.ts), 3b98632 (`render/` reveal.ts), Task 31 (`sim/fluidSim.ts` "(SP7c)", the test entry; the module layout above) | — |
| O42 | b0d6324 (ceiling-full), 680aec9 (the sloped-top merge), e5b2481 (reveal keys, caps, D30; R7's wording), 703092c (§4.6), 05ace7e (§2.3, §2.5, the Region cache's format 6) | — |
| O43 | — | SP7c's line: "the fluid rules' unit tests for drains and reactions" (Task 31) |
| O44 | — | SP7c's line: "the HUD's sim TPS and tick ms" (Task 31) |
| O45 | delivered in SP7a; nothing moved | — |
| O46 | — | SP7c's SP7a line (S7a §20's sim rows, as SP7a's §17 handed them) |
| O47 | 1: 703092c, Task 31 (§9.5, §16 item 18); 5: a46ca27, e99a70d, Task 32 | 2: SP7d's entry; 3: SP7c's SP7a line; 4: SP11's "Received from SP7a" line (unchanged) |
| O48 | 3b03ab7 (§16 item 5) | — |
| O49 | 3b03ab7 (§16 item 1) | — |
| O50 | items 1-6, 9 (heading), 12-16, 20: 3b03ab7; 7, 9 (paragraph): 062059b, c20d0e5; 8, 9 (limits): 47330b4; 10: 05ace7e, e5b2481, b0d6324, 680aec9, 703092c; 11: 2b63c88, e5b2481, e0384dd, 2b4b340; 12 (as built): 05ace7e; 13 (LR): 929ad06; 17, 18, 19: Task 31; the exit wording of 2, 7, 11, 15 and 21: 4877bee (Task 39 Step 0), c58bb27 (SP7c's CI reduction, rulings R46) | — |
| B1 | — | SP7c's line: "a reader serving current world fluid as "proto", a contact step and a drain step; new sources from non-proto sources" |
| B2 | — | SP7c's line: "the distance caps 12 / 14 at runtime" |
| B3 | b0d6324, 680aec9, e0384dd (R5), 703092c (the coast's facets) | waterWall, wallFront5 and the coast's fill: SP7d's entry |
| B4 | — | SP7c's line: "the tick encoding" |
| B5 | 05ace7e (the table recomputes with D) | SP7c's line: "ticks after a terrain Apply or an older-generator open" |
| B6 | 3b98632 (the reveal does no relight) | SP7c's line: "relight budgets per tick" |
| B7 | 5eb7cf7, 062059b (index writes, no remesh during a reveal) | SP7c's line: "remesh granularity" |
| B8 | 47330b4 (`WorldSettings.simDistance`, `GraphicsPreset.simDistance`) | — |
| B9 | — | SP7c's line: "undo against moving water and whether sim changes enter history" |
| B10 | 3b03ab7 (the comments) | SP7c's line: "old saves' dry pockets and generated contacts bursting into reactions at depth" |
| B11 | accepted (§5.4) | — |
| B12 | 3b03ab7 onward; Task 31 (the completeness test, 21 items) | — |
| B13 | out (master §0); SP7c's line: "multiplayer stays out, §0" | — |
| B14 | — | as O17 |
| V1 | 48b716c, a3c7366, edf1e31, 05ace7e; F4: 2b63c88, e5b2481 | — |
| V2 | 93d91e4, e5b2481, 3b98632, 5eb7cf7, 062059b | — |
| V3 | no code (light is final, §6); L1 re-asserted (§13.2) | — |
| V4 | 3b98632, 7237b40 | — |
| V5 | 4dbcbf2, 50e32d7, bc689fc (the masked readers); 3b98632 (the clock, `stepS`) | — |
| S1 | 703092c; Task 31 (§16 item 18) | — |
| S2 | e0384dd | — |
| S3 | a46ca27, e99a70d | — |
| BC1 | 3b98632, 5eb7cf7, 062059b; cost: 64cffe0, a283b00 (`reveal.frame`), 929ad06, 2b4b340 (LR) | — |
| BC2 | 1c2e428 (the spec's Points) | — |
| BC3 | e0384dd | — |
| BC4 | 3b03ab7 (`SP_DEPS`, §16 item 20) | — |
| BC5 | 05ace7e (only spring flows are listed; spills static) | the stretch: Q2+ |
| Q2+ | Tasks 33-35: dropped, 7dd0697 ("D31's outcome: the stretch dropped", rulings R39) | SP7c's line, its note (4877bee, Task 39 Step 0; §16 item 21) |
| BC6 | e5b2481 | — |
| brief (baselines) | f6b3085, 468ab02, 6912663, de56a22, ed6296e, 4b3cc15, 6eee154 | — |
| brief (falls) | unchanged generation (`git diff f267c5f -- test/goldens.json` empty); F4: 2b63c88 | — |

### The review links and shot sequences (Task 32)

**The links** (§13.6, D15). Each pose is in `assets/sp7b/water.examples.json` (rulings P42: each with its own tier and head), mirrored in `test/tools/uiSmoke.ts` as `SP7B_POSES`, which a unit test keeps equal to the file. A link opens a fresh world of seed '42' on its profile, in flight at RD 12. Its eye stands on the corner of its voxel that the SP7a links' rule picks (`SP7B_AT`, computed by the unit test with `terrainSolidAt`).
- `waterfall1`-`waterfall3`, `islandFall` and `lavaFall` are SP7a's poses, with `waterfall1`'s and `lavaFall`'s recorded eyes (rulings P43). A scratch run at 0f297d1 re-checked them against today's generator. Each voxel is still a spring by §3.4's predicate, and each fall's listed voxels are in its eye's view with a clear line: 28, 95, 27, 35 and 4 of 72, 224, 91, 201 and 17.
- `approach1` is 8.94 chunks from `waterfall1`'s spring column (−653, −114), outside the default simulation distance. It faces the fall's listed voxels from 158 blocks, inside RD 12's fog, and sees 48 of the 72.
- `coastFancy1` and `coastFancy2` are the user's screenshots' eyes with Task 24's yaw and pitch (rulings P44, R27 item 2).
- `floodedCeiling` is Task 22's pocket, re-scanned at 0f297d1 with the same result. No spot of the slit seen before 71161d7 is recorded. The pocket is small (63 voxels, smaller than `floodedUnderSea`), so `floodedCeiling2` is a second pose there, closer over its stepped edge. Neither serves SP7c's larger-example item.
- `springNotch` is the nearest water spring to the spawn whose outlet is in view from the open: (−362, 125, 296) on the default profile, 467.5 blocks out. The four nearer springs open into caves (sky light 0). The eye is 8.5 blocks out from the spring's centre on the outlet's axis and 3.5 above it.
- `riverMouth` keeps Task 26's pose (§10 item 3) and its tier and head. Its link opens at an eye of its own (rulings R30 item 2), because the computed eye (17 above the mouth's west end, pitch −60) frames mostly open sea. The new eye is at (79, 84, 472), yaw 0, pitch −45: it looks north over the mouth's opening from the river's side.
- `slopedRamp` (rulings R27 item 3) is close over the largest merged sloped open water top found: 3 × 2 voxels at x 422-425, z 21-23, y 63. The search meshed coast regions of the archipelago and mountain regions of the amplified world; none of the regions held a larger top outside a cave.

| link | profile | URL | shots (`assets/sp7b/`) | what the shots show |
|---|---|---|---|---|
| `waterfall1` | amplified | `/?at=-632,-100&y=99.5&yaw=301.4&pitch=-9.5&rd=12#eyJwYXRjaCI6e30sInByb2ZpbGUiOiJhbXBsaWZpZWQiLCJzZWVkIjoiNDIiLCJ2IjoxLCJ2aWV3Ijp7ImJwcCI6NjQsImxheWVyIjoiYmlvbWUiLCJ4IjowLCJ6IjowfX0` | `review-waterfall1-0s.png`, `review-waterfall1-2s.png`, `review-waterfall1-5s.png`, `review-waterfall1-12s.png` | the fall runs out of the cliff and advances down it: dry at 0 s, its top third at 2 s, past mid-height at 5 s, at the foot at 12 s (53 hops, 13.25 s) |
| `waterfall2` | amplified | `/?at=-511,-115&y=115&yaw=90.0&pitch=0.0&rd=12#eyJwYXRjaCI6e30sInByb2ZpbGUiOiJhbXBsaWZpZWQiLCJzZWVkIjoiNDIiLCJ2IjoxLCJ2aWV3Ijp7ImJwcCI6NjQsImxheWVyIjoiYmlvbWUiLCJ4IjowLCJ6IjowfX0` | `review-waterfall2-0s.png`, `review-waterfall2-2s.png`, `review-waterfall2-5s.png`, `review-waterfall2-12s.png` | the notch at 0 s (its full-height cap), the fall growing at 2 and 5 s; at 12 s another spring's fall and a pool filling at the right |
| `waterfall3` | amplified | `/?at=-492,-133&y=164.5&yaw=180.0&pitch=0.0&rd=12#eyJwYXRjaCI6e30sInByb2ZpbGUiOiJhbXBsaWZpZWQiLCJzZWVkIjoiNDIiLCJ2IjoxLCJ2aWV3Ijp7ImJwcCI6NjQsImxheWVyIjoiYmlvbWUiLCJ4IjowLCJ6IjowfX0` | `review-waterfall3-0s.png`, `review-waterfall3-2s.png`, `review-waterfall3-5s.png`, `review-waterfall3-12s.png` | the notch at 0 s, the fall at 2 s, at its foot by 5 s; capped at its leading edge throughout |
| `islandFall` | floating_islands | `/?at=-315,60&y=165.5&yaw=180.0&pitch=0.0&rd=12#eyJwYXRjaCI6e30sInByb2ZpbGUiOiJmbG9hdGluZ19pc2xhbmRzIiwic2VlZCI6IjQyIiwidiI6MSwidmlldyI6eyJicHAiOjY0LCJsYXllciI6ImJpb21lIiwieCI6MCwieiI6MH19` | `review-island-fall-0s.png`, `review-island-fall-2s.png`, `review-island-fall-5s.png`, `review-island-fall-12s.png` | the island's spring is above the frame (the eye at the fall's mid-height): nothing at 0, 2 and 5 s, the fall entering from the island at 12 s (96 hops, 24 s) |
| `lavaFall` | default | `/?at=-1405,1447&y=-42.5&yaw=347.7&pitch=-9.6&rd=12#eyJwYXRjaCI6e30sInByb2ZpbGUiOiJkZWZhdWx0Iiwic2VlZCI6IjQyIiwidiI6MSwidmlldyI6eyJicHAiOjY0LCJsYXllciI6ImJpb21lIiwieCI6MCwieiI6MH19` | `review-lava-fall-0s.png`, `review-lava-fall-15s.png`, `review-lava-fall-40s.png`, `review-lava-fall-70s.png` | no lava at 0 s but the walls already lit (the pre-glow, accepted, Point 4 (a)); the fall down by 15 s and unchanged at 40 and 70 s (13 hops, 19.5 s); shot without night vision, as SP7a's, so the glow reads |
| `approach1` | amplified | `/?at=-524,-60&y=150.5&yaw=291.7&pitch=-28.3&rd=12#eyJwYXRjaCI6e30sInByb2ZpbGUiOiJhbXBsaWZpZWQiLCJzZWVkIjoiNDIiLCJ2IjoxLCJ2aWV3Ijp7ImJwcCI6NjQsImxheWVyIjoiYmlvbWUiLCJ4IjowLCJ6IjowfX0` | `review-approach1.png` | the lake and the cliffs toward waterfall1, its fall in the fog 158 blocks off; fly ahead and it starts at 6 chunks |
| `coastFancy1` | archipelago | `/?at=432,13&y=72.7&yaw=90.0&pitch=-65.0&rd=12#eyJwYXRjaCI6e30sInByb2ZpbGUiOiJhcmNoaXBlbGFnbyIsInNlZWQiOiI0MiIsInYiOjEsInZpZXciOnsiYnBwIjo2NCwibGF5ZXIiOiJiaW9tZSIsIngiOjAsInoiOjB9fQ` | `review-coast-fancy1-fast.png`, `review-coast-fancy1-fancy.png` | the pit at x 432-437 beside the sand steps; Fancy's facets read softer than before (k 0.3), the pit remains (SP7d) |
| `coastFancy2` | archipelago | `/?at=209,-77&y=65.6&yaw=290.0&pitch=-20.0&rd=12#eyJwYXRjaCI6e30sInByb2ZpbGUiOiJhcmNoaXBlbGFnbyIsInNlZWQiOiI0MiIsInYiOjEsInZpZXciOnsiYnBwIjo2NCwibGF5ZXIiOiJiaW9tZSIsIngiOjAsInoiOjB9fQ` | `review-coast-fancy2-fast.png`, `review-coast-fancy2-fancy.png` | the hollow's sea edge, the beach on the left; no bright spill triangle at Fancy (k 0.3) |
| `floodedCeiling` | archipelago | `/?at=189,-151&y=24.6&yaw=184.8&pitch=-6.0&rd=12#eyJwYXRjaCI6e30sInByb2ZpbGUiOiJhcmNoaXBlbGFnbyIsInNlZWQiOiI0MiIsInYiOjEsInZpZXciOnsiYnBwIjo2NCwibGF5ZXIiOiJiaW9tZSIsIngiOjAsInoiOjB9fQ` | `review-flooded-ceiling-fast.png`, `review-flooded-ceiling-fancy.png` | the pocket's water rising to the rock where the ceiling steps down; no slit under the rock on either tier (night vision) |
| `floodedCeiling2` | archipelago | `/?at=189,-147&y=25.4&yaw=194.4&pitch=-35.4&rd=12#eyJwYXRjaCI6e30sInByb2ZpbGUiOiJhcmNoaXBlbGFnbyIsInNlZWQiOiI0MiIsInYiOjEsInZpZXciOnsiYnBwIjo2NCwibGF5ZXIiOiJiaW9tZSIsIngiOjAsInoiOjB9fQ` | `review-flooded-ceiling2-fast.png`, `review-flooded-ceiling2-fancy.png` | closer, down at the 6-voxel edge: the waterline flush along the stone on both tiers (night vision) |
| `springNotch` | default | `/?at=-370,296&y=128.5&yaw=93.6&pitch=-20.5&rd=12#eyJwYXRjaCI6e30sInByb2ZpbGUiOiJkZWZhdWx0Iiwic2VlZCI6IjQyIiwidiI6MSwidmlldyI6eyJicHAiOjY0LCJsYXllciI6ImJpb21lIiwieCI6MCwieiI6MH19` | `review-spring-notch-0s.png`, `review-spring-notch-2s.png`, `review-spring-notch-fast.png`, `review-spring-notch-fancy.png` | the notch under the dirt at 0 s (its cap, no strip), the fall running down at 2 s, complete after its reveal (17 hops) on both tiers |
| `riverMouth` | archipelago | `/?at=79,472&y=84&yaw=0.0&pitch=-45.0&rd=12#eyJwYXRjaCI6e30sInByb2ZpbGUiOiJhcmNoaXBlbGFnbyIsInNlZWQiOiI0MiIsInYiOjEsInZpZXciOnsiYnBwIjo2NCwibGF5ZXIiOiJiaW9tZSIsIngiOjAsInoiOjB9fQ` | `review-river-mouth.png` | the river's channel running north into the sea between the two banks, the sandbar in the mouth |
| `slopedRamp` | archipelago | `/?at=424,18&y=67.5&yaw=187.1&pitch=-44.1&rd=12#eyJwYXRjaCI6e30sInByb2ZpbGUiOiJhcmNoaXBlbGFnbyIsInNlZWQiOiI0MiIsInYiOjEsInZpZXciOnsiYnBwIjo2NCwibGF5ZXIiOiJiaW9tZSIsIngiOjAsInoiOjB9fQ` | `review-sloped-ramp.png` | close over the coast's largest merged sloped top (3 × 2 at x 422-425, z 21-23): no light seam on it (rulings R26 item 2, R27 item 3) |

**The shots** (§13.6), written by `node test/tools/uiSmoke.ts --shots` on Task 32's tree over 0f297d1, 2026-12-02 02:49-03:09: 789/789 checks, `?selftest=1` "✓ all 68 goldens match" and "IndexedDB contract: 10/10 passed". They come from headless Chrome on SwiftShader at 1400 × 900, each page at its link's place at RD 12 in the capture mode (`?shot=1`: 08:00, no HUD, no loading fade). They are taken at the profile's stored field of view, 80, which the smoke's `settings-world` step leaves stored (`?shot=1` keeps the stored FOV; SP7a's shots were taken the same way). A user opening a link at the default FOV 70 sees a slightly narrower frame around the same centre.
- A sequence is timed on the wall clock from the loading screen's lift (rulings P45). Each frame is taken at its second plus the capture's own latency: this run's 0 s frames 0.32 s (`lavaFall`) to 0.84 s after the lift, its 12 s frames 12.30-12.66 s.
- The other shots wait for the stream to settle at RD 12 and for the reveals to end. The flooded pocket's are taken with night vision.
- **Reviewed:**
  - Each fall advances with a capped leading edge.
  - No hole shows beside a fall: no leaf or pane stands beside these falls, as §4.2's known gap expects.
  - `lavaFall` shows the pre-glow.
  - At `floodedCeiling` the water rises to the rock.
  - At `springNotch` the cap at the notch shows, with no strip.
  - At the coast links Fancy's facets are softer than Fast's.
  - At `slopedRamp` no seam shows.
- The "Frames are slow at RD 12" notice, which SwiftShader trips even in the capture mode, is dismissed before each frame.

**For the user's check (Task 41).** Fancy's facets use k = 0.3 (`FACET_K`, rulings R27 item 1). The user may ask for a higher k if they look too flat. `lavaFall` suggests night vision (L) in the user's own look, though the shots are taken without it. Two notes for the user's look (rulings R38 M5, M6):
- **`islandFall`** keeps SP7a's pose, the eye at the fall's mid-height with the island's spring above the frame, so its 0, 2 and 5 s frames show no water and only the 12 s frame shows the fall entering. Fly up a little to watch it start; a higher eye would make the sequence show the advance.
- **`approach1`** is not quiet at its start: another spring column lies within simulation distance 2 of the eye, so a nearby fall may already be playing when the link opens. That is not `waterfall1`'s fall, which starts only once you fly within 6 chunks of it.

**The smoke's `reveal` step** (§19), between `water` and `console`. All its checks pass in the run above:
- **Start screen.** Settings shows the Simulation distance row offering 2 … the stored RD (16 with none stored), "Default (6)" first. In the run it offered 2 … 6, an earlier step having stored RD 6.
- **At RD 8.** The row offers 2 … 8. The step's place, an eye in the sky east of `waterfall1` (`SIM_LIVE_POSE`), has its nearest spring column √10 chunks away. At sim 2 no reveal starts in 4 s. Picking 8 starts one with no reload (live).
- **In step with the RD.** RD 6 rebuilds the row to 2 … 6 with the stored 8 kept, and RD 8 again restores 8.
- **The explicit 6** shows as "Default (6)". `settingsPanel.ts` already rebuilds the row after a pick, so rulings R24's cosmetic note needs no change.
- **The fall at `waterfall1`** (RD 4, capture mode). On the first frame after the lift (0.77 s after it) the pixel column under the outlet (`fallPixels`, projected from the link's eye, rulings P43) is dry. Once the fall's reveal starts and the reveals end (13 s), every one of its 169 pixels has changed by at least 15 summed, while the strips 48 px beside it have not changed at all (rulings P45). SwiftShader's fog at RD 4 reads blue, so the reading is the change from the first frame, not a colour.
- **The fall's projection uses the page's FOV** (the Task 32 review's I1). The column is projected at the page's own field of view, read from `__wiTest.fov()`. The run above projected it at 70 on a page at 80, so its 13 rows sat up to 32 px off the voxels they named (above them at the top, below at the bottom); they still lay on the fall, which is longer than the rows read. The fix run (2026-12-02 04:00-04:20, 790/790 checks with the new FOV check, `?selftest=1` 68/68 and IndexedDB 10/10; the EC check right before it: AC online, 6 threads P 4.10 GHz at 70-73 °C, 20 threads 2.82-3.78 GHz at 60-81 °C, healthy) read FOV 80. Its first frame was 0.81 s after the lift and the reveals ended in 12.8 s. All 169 column pixels changed (summed change 25 / 39 / 59: least, median, largest), and none of the strips' pixels changed.
- **The opened world** (rulings R22). A world created in the menu (seed 42, amplified) is teleported to `waterfall1`'s eye, flushed and reloaded. It opens at its saved pose, so `openDisc` finishes its falls at the lift. At the first reading after the loading screen is removed (frame 7), `revealActive()` reads 0: no finishing write is pending, so no fall is partial once the fade ends. The flag stays capped. (Amended by SP8a, Task 7d: no longer. With the painted tiles a frame takes about 100 ms on SwiftShader, so the 300 ms fade holds 2 or 3 frames, and `revealActive()` read 4 at frame 2: the static remeshes, one a frame, were still being asked for. The frame after `openDisc` now does all of it, §5.3.)

**The machine:** the EC check ran right before the run (02:26). AC was online. Six threads ran with the P-cores at 4.10 GHz and the E-cores at 2.66-3.32 GHz, at 75-78 °C. Twenty threads ran with the P-cores at 3.09-4.08 GHz and the E-cores at 2.60-3.30 GHz, at 62-83 °C. That is healthy (rulings R29). Nothing timed was read.

### D31's outcome: the stretch dropped (Tasks 33-35)

**Outcome: dropped**, the controller's decision of 2026-12-02 (rulings R39, R4; D31's landing rule). Falls spilled by lakes and flooded caves do not animate in SP7b: everything stays as D2, and their spills show complete from the start, as BC5's row says (only spring flows are listed). Nothing of the stretch was committed, so there is nothing to revert. `GENERATOR_VERSION` stays 10 and the goldens are unchanged; with the dropped pass applied, `git diff --exit-code HEAD -- test/goldens.json` also read empty.

**What fired, and what was built.** Task 33 checked what D can read before writing the pass, and the condition held. T's column sample is a pure function of the GenContext, and D can rebuild it. In that sample, `lakeLevel` at the seed's quart corner is finite exactly inside a lake (`src/gen/column/columnPoint.ts:53-56`; `src/gen/column/lakes.ts:65-80`, `lakeTerms`). Untagged water above y 63 can only be a lake's. One column sample costs 0.349 ms (200 builds, a throwaway probe). The pass was then built test-first: the settle's spill sink, the spill table with bit 31, the merged slot in D, and F4's bit-31 skips. It was kept outside the repository, uncommitted: an untracked patch against 8ffb08f (Task 32's head, the tree Task 33 built it on; no commit of the stretch exists, so there is none to revert, and 8ffb08f itself is Task 32's smoke fix, not the stretch), in the SDD's working directory (`.superpowers/sdd/2026-11-28-sp7b-water-reveal/task-33-dropped.patch`; 8 files: `src/gen/fluids/reveal.ts`, `settle.ts`, `src/gen/pipeline/decorateStage.ts`, `test/harness/caveRegionWorker.ts` and four unit tests). That directory is local and never committed, so the patch may not survive; **this subsection is the hand-off**, and a revival rebuilds the pass from it.

**The reason: slot space** (D31's risk "Slot space … `truncatedColumns` must stay 0"; `F4.truncatedColumns` is gated at max 0, `test/thresholds.ts:281`, and is not loosened). A single column's spills overflow one slot of `REVEAL_ENTRIES_MAX` = 1,021 entries (§3.5):
- **Lava**, on the first run (lava included): fast's caves biomes group, column (−86, 96) of seed '42''s default biome region (−112, 80), held **1,226 lava spill voxels**, 1,193 of them falling (y −49 … −11). It is a lava curtain out of aquifer lava into the abyss. `npm test` failed on `F4.truncatedColumns = 1 > max 0`.
- **Water alone**, with lava spills taken out of the pass: fast's F4 read 0 on every part and `npm test` was green. Quick's caves presets group, however, read `truncatedColumns` 1 and `arrivalMismatch` 1 in the amplified region R(−5, −1).
  - Column (−52, −22) holds **1,145 water spill voxels**, 1,014 of them falling (y 44 … 106), with no spring in its window.
  - The mismatch is the same column. Truncated, it lists no entry, yet its header keeps the spills' link pairs, which the per-entry bit-31 skip cannot see.
  - `tableBytesMax` was 2,584 there.
  - Quick's default and biomes groups read F4 0 on every part (biomes `tableBytesMax` 1,536).
- No reading of the listing rule fits one slot. D31's proposal (a component holding a falling voxel) lists a superset of the derivation rule Task 33 settled. The 1,014 falling voxels alone, plus the flowing voxels they feed, overflow under either rule.

**What was measured, and what was not:**
- **Spill columns:** in amplified R(−5, −1), 114 of the interior's 784 columns hold spill entries (13,897 entries, the largest untruncated column 801). In the fast biomes region above, 156 of 784 columns hold listed spill entries (lava then included).
- **`spillVoxels`** by feeding body: never measured over the groups. Task 34, the replay's spill rounds and F4's spill parts, built nothing (no-op), so `spillArrivalMismatch`, `spillIsolated`, `spillColumnsShare` and `spillRevealMaxS` do not exist.
- **The cost:** never benched. Phase 1's spill pass runs on every window with gains in K, coasts included. `decorate.column`'s cost with the spill pass was not benched, and neither was the caves jobs' CI time. Task 35's cost re-check (Step 3: the bench, a cold CI run, the Chrome cells) and its other steps (the bit-31 mesher and manager cases, the `lakeFall` and `caveFall` links and shots) were skipped.

**The classification's caveats** (D31's risk "Classification"), for a revival:
- **The lake edge.** The lake test reads `lakeLevel` at the seed's own quart corner. The aquifer's near-surface cells instead take ⌊`surfaceWaterLevel`⌋ at the cell's un-jittered grid column (16i, 16k) (`src/gen/fluids/aquifer.ts:10-11`). A spill fed by such a cell can sit at a seed whose own corner reads differently: a lake fall left static, or a sea or river spill listed.
- **Truncated columns.** F4's link skip for spill entries (rulings P56) misses truncated columns, since they hold no entry but keep their links.
- **Lake and sea spills meeting.** A voxel reached by a lake spill and a sea spill takes the lake's hop.

**The levers a later SP would need:**
1. Chained or larger slots: F4's slot bound, §3.5's lever.
2. The window-independent listing rule: Task 33's derivation rule (a voxel is listed when a derivation through it holds a fall), which stays within the cap and so is exact, in place of D31's geometric component, which can leave the 3 × 3 window, where the window's edge reads can fake states.
3. Lava's curtains out of aquifer lava into the abyss.

**The receiving SP: SP7c** (rulings R39). SP7c owns the runtime sim, the masked readers and the lava reveal, and the slot bound is F4's. Task 39 Step 0 writes it into the master: D18's spill sentence as D31 ended (§16 item 7, "standing water and its spills are never animated") and the note in SP7c's "Received from SP7b" line (§16 item 21).

### The full-tier run (Task 37)

§19's rows on every tier, on 932979d (Task 36's head: the whole-branch review's fixes, rulings R43), 2026-12-03 at 18:47-20:29 (CET). Every heavy command ran as `flock .superpowers/sdd/heavy.lock systemd-run --user --scope -q -p MemoryMax=6G -p MemorySwapMax=512M …`, one at a time, each started with `free -m` ≥ 6,000 MB available (11,370-12,099 MB). No source changed in this task, so no generated output can have changed: `git diff --exit-code f267c5f -- test/goldens.json` is empty and `GENERATOR_VERSION` is 10.

- **`npm run build && npm test`** (4 workers): the build (typecheck, `vite build`) exit 0. `npm test` exit 0 in 819 s: 390 files passed and 3 skipped, 7,806 tests passed, 1 expected fail, 18 skipped. No fork was SIGKILLed (the scope's memory peak was 5.83 GB).
- **`METRICS_TIMEOUT_SCALE=3 npm run test:metrics:full`, one file at a time** (4 workers; `caves.metric.ts` once per group, `METRICS_CAVE_GROUPS` default, presets and biomes, at 2 workers, rulings R43): all 22 runs exit 0, 155 tests passed and 13 skipped, 3,365 s in all (about 56 minutes, the region caches warm). The longest: `region` 507 s, `terrain` 459 s, `surface` 355 s, `presets` 343 s, `caves` 157 / 260 / 194 s, `noise` 227 s; the others took 137 s or less. A skipped test is one with no part gated on full (record-only, gated on other tiers, or inactive until a later SP); it still records its values.
- **Quick and fast for R5**: `render.metric.ts` alone on `metrics-quick` (6 passed, 1 skipped) and on `metrics-fast` (5 passed, 2 skipped). The rest of quick ran green on this head in Task 36 (`npm run test:metrics`, rulings R43), and fast ran in `npm test` above.
- **F4's full-tier cost** (rulings R18 item 4): `caves.metric.ts` at 2 workers took 157 s for default (150 s on a re-run), 260 s for presets (237 s) and 194 s for biomes. SP7a's full-tier run at 4 workers took 151 / 251 / 159 s. The scope's memory peak (cgroup memory, page cache included) was 5.23 GB (5.68) for default, 5.63 GB for biomes, and the 6 GiB cap itself for presets on both runs. Nothing was killed and every test passed. With 3 or more workers, the full presets group would likely meet the cap's kill, as quick's caves runs did at 3-4 workers in Task 36.

| §19 row (full unless named) | reading | bound |
|---|---|---|
| F4 `arrivalMismatch`, `standingAnimated`, `finalBytes`, `isolated`, `springMisses`, `springFalseHits`, `truncatedColumns`: default (12 regions) / presets (12) / biomes (9) | 0 each in every group (listed voxels 0 / 9,006 / 525; T's springs 0 / 90 / 8) | max 0 |
| F4 recorded: `tableBytesMax`; `tableColumnsShare`; `crossColumnMeets`; `lavaRevealMaxS` (default / presets / biomes) | 0 / 3,000 / 464 B (747 entries at most, of 1,021); 0 / 0.0165 / 0.0018; 0 / 47 / 0; 0 / 133.5 / 99 s | recorded; a lava reveal over 180 s goes to the user (Point 4 (a)): none |
| F4 `endFaces`, `capOverlap` (R1's spring window, 36 columns, 2 listing, 1,475 fluid quads; the same on quick) | 0, 0 | max 0 |
| F4 recorded: `revealQuadRatio` (worst column); `capsPerVoxel`; `cutoutKept` | 1.0513 (1.1054); 1.328 (85 caps over 64 animated voxels); 0 | recorded |
| DT1 `mismatches` (40 regions), `carverCache` (24 runs), `isolated` (128 columns) | 0, 0, 0 | 0 |
| DT1 `settleReference`, `settleIsolated` (3 windows, 10,616,832 interior voxels; the reference changed 650 / 1,086 / 283; the isolated column (114, −180) changed 137) | 0, 0 | 0 |
| DT1 `lightMismatches` (48 runs, 12 regions) | 0 | 0 |
| DT2: `probeBulk`, `compiledReference`, `surfaceProbeBulk`, `surfaceReference`, the edited references; the preset parts | 0 each; 0 each | 0 |
| R5 `waterQuadsPerFace`: quick; full; fast (recorded) | 0.2643 (12,704 / 48,059); 0.2880 (18,216 / 63,259); 0.4516 (453 / 1,003) | ≤ 0.30 on quick and full (`activeFrom` 'SP7b') |
| R1 `hiddenEmitted`, `visibleMissing`, `xray`, `xrayFluid` (15 regions, 856 columns; ceiling-full in place); quick | 0, 0, 0, 0; 0, 0 | 0 |
| R2 `quadsPerFaceAo`, `quadsPerFaceNoAo` | 0.822, 0.519 | ≤ 0.85, ≤ 0.55 |
| L1 `mismatches` (11 regions, 704 columns, 69,206,016 voxels); L2 `enclosedLit` | 0; 0 | 0; 0 |
| L3 `mismatches`, `referenceMismatches` (500 edits); the paste parts (21 pastes) | 0, 0; 0 each | 0 |
| R3 `wronglyCulled`, `popIn`, `culledUnderground` (64 poses) | 0, 0, 0.709 | 0, 0, ≥ 0.5 |
| R7 `partialColumnFrames`, `mixedColumnFrames` (3,447 frames); `applyPartialColumnFrames`, `mixedEpochFrames` | 0, 0; 0, 0 | 0 |
| E1-E7 (round trips, reloads, faults, staleness, older generators, worlds) | 0 on every gated part | 0 |
| A1 `dryShare`; A2 `unsupported` = `unsettled` (default / presets / biomes) | 0.660 / 0.765 / 0.693; 0.0000335 / 0.0000508 / 0.0000593 | ≥ 0.4; ≤ 0.001 |
| A5 `waterfalls` (steep-land sample, 44 visible of 93 water springs); `islandFalls`; `lavaFalls` presets / biomes; `abyssWater` | 41.71 per km²; 116.3; 0.887 / 0.647; 0 | 25-100; ≥ 2; ≥ 0.6; 0 |
| C7 `carverReference`; `verticalStep`, `flatWallShare` (default / archipelago) | 0; 2.57 / 7.01, 0.020 / 0.019 | 0; ≤ 8.1, ≤ 0.037 |
| `C7.waterWall` (recorded, `activeFrom` 'SP7d') default / archipelago | 282.3 / 279.0 per km² | recorded (SP7d) |
| F1-F3's ten parts | not measured by any metric file (the sim is SP7c's) | `activeFrom` 'SP7c' in the lock (inactive) |
| U2 `value`; U4's four parts; M1 | 1; 0 / 0 / 0 / 0; 65 states, 0, 0 | ≥ 1; 0; ≤ 4,096, 0, 0 |
| G1, G1.enter, G2 (`g1.metric.ts`: Task 29's committed cells read from `assets/sp7b/`) | 12 tests pass; LR `revealP95` 4.165, `revealOver33` 0, `revealMainP95` 2.94, `revealGpuMB` 121.93 | 16.7, 0, 6, 150 |

Every other active part on full is within its bound: the 22 runs exit 0, and a gated part out of bounds fails its test. The generator's readings also show the world unchanged. A1, A2, A5, B2, C7's walls and `C7.waterWall` read exactly as SP7a's full-tier run (SP7a spec, "The full-tier run (Task 53)").

**R5's margin on full** (rulings R28 item 2): 0.2880 against 0.30. It is the same reading as at the checkpoint (Task 25, 0.2880), so nothing since has moved it; the margin stays 0.012. The hand-off line to the later fluid-meshing SPs (Task 31) stands.

**The EC check** (rulings R6, R29), right before the bench (20:05:49): AC online read 1; load 1.12. Six own busy threads: the top 6 cores at 4.10 GHz at 5, 10 and 14 s; the package at 67-68 °C, the hottest zone 70 °C (TCPU_PCI). Twenty own threads: P-cores (cpu0-11) 4.10 / 3.03 / 3.06 GHz and E-cores (cpu12-19) 3.30 / 2.60 / 2.60 GHz, at 74 / 56 / 55 °C (hottest zone 74 / 56 / 56 °C). `package_throttle_count` stayed at 7,168 throughout. The threads were stopped by their PIDs. That is healthy: P ≥ about 2.2 GHz after 10 s, above today's reference (P 2.38 / E 2.19 GHz). No cap's signs were seen.

**The bench** (`npm run bench`, 20:06:34-20:09:04, 149.3 s inside vitest, against the record of 2026-12-01): every gate passed, exit 0; kill ratio 0.847 (max 1.6). Against the record the rows moved between −54.7 % (`reveal.frame`) and +4.3 % (`slice.biome3d128`), so every row sits inside +30 % of the re-recorded baselines. `test/baselines.json` is unchanged. Its absolutes (reading against gate):
- P1 column p50 0.346 / p99 0.458 ms (0.7 / 1.2); `terrain.real` 10.295 / 15.731 (13 / 20); `aquifer.column` 0.297 / 0.993 (1.0 / 2.5).
- `slice.vertical128` p50 115.297 (300); `slice.partWorst` 64.756 (250); `session.commitMaxTree` 3.290 (4); `terrain.islands` 11.152 / 18.202 (14.5 / 26.5).
- `light.column` 3.131 / 4.807 and `light.column.lava` 3.515 / 4.035 (4 / 8).
- **`decorate.column`** 1.184 / 1.629 (recorded, against master's 3 / 8; ratio −2.8 % on the record); **`reveal.table`** 0.065 / 0.158 (recorded; −7.9 %).
- **`mesh.section`** 0.331 / 1.173 (1.0 / 2.5; ratio +0.0 %). Its p99 is higher than Task 27's 0.891-0.906 in this one run; the ratio is unchanged. `mesh.section.reveal` read 0.338 / 0.704 (logged).
- **`reveal.frame`** p50 0.008 / p99 0.024 (0.25, gated through p99). Its ratio is 12,155.339 against 26,845.311 (−54.7 %), and its p50 halved from Task 27's 0.016-0.017. The probable cause is Task 31's cleanup (5b37555, rulings R32 item (4)). The manager's hop arithmetic read `SIM_TPS` through the module's export getter, and the cleanup bound it to a module-local `const`. Task 27's run warned about that getter ("Benchmark Warning"); this run does not, though its three pre-existing vitest export-getter warnings, Task 3's (`inlinedCorner`, and the `columnTable`, `section`, `relight`, `coords` and `finalHeightmaps` exports), remain. The cause was not isolated. It is a speed-up, so no gate is involved.
- `relight.edit` p99 0.489 (3); `persist.flush` p99 0.787 (2); `paste.max` p99 139.279 (800); `paste.maxLit` p99 232.518 (1,600); `slice.caves128` 249.593 (300); `slice.biome3d128` 241.290 (300).
- **The setup check of rulings R32 item (3)** (`test/bench/noise.bench.ts:919`, the throw when the setup leaves `active` other than 32; rulings R37 item (5)) ran on all 258 calls of `reveal.frame` and did not throw. The row passed its count check (1 probe, 1 warm-up, 256 timed) and wrote 512 of the 32,000 due quads in each timed step.

**Goldens on JavaScriptCore**: `npx --yes bun@1 test/tools/goldensJsc.ts` read 68/68 match on Bun 1.4.5 (JavaScriptCore).

**The smoke** (`node test/tools/uiSmoke.ts --profile-dir <its own mktemp -d> --shots <its own mktemp -d>`, 20:09:57-20:29:10): exit 0, "smoke: 813/813 checks pass". It ran headless (SwiftShader), with `vite preview` on 127.0.0.1:37789 (a port bound at 0, then stopped by the tool) and its own fresh profile. `?selftest=1` read "✓ all 68 goldens match" (14.0 s) and "IndexedDB contract: 10/10 passed". The reveal and settings steps all passed:
- the start screen's Simulation distance row (2 … 6, "Default (6)" first, 2 stored);
- at sim 2 no reveal starts in 4 s; 2 → 8 is live (a reveal starts in 48 ms, no reload);
- RD 8 → 6 → 8 rebuilds the row and restores the stored 8;
- `waterfall1`'s fall is dry on the first frame and water once the reveals end (100.0 % of its 169 px changed; the strips beside it 0.0 %);
- the reloaded world shows no partial fall (`revealActive()` 0 from frame 7 and for 4 s after the fade);
- every shot sequence's frames were requested at most 0.03 s after their times.

The scope's memory peak (cgroup memory, page cache included) reached the 6 GiB cap; nothing was killed. The PNGs were not compared or re-committed (Task 36 compared the same head's). The profile and shots directories were removed through their variables.

### CI at the exit (Task 38)

**Task 8's "met" (5:40 / 5:46) predates the reveal code** (3042701, Task 8's tree). On the reveal code, 6 of the 7 push runs from 703092c to 8ffb08f read 6:12-6:41. Each was bound by `metrics-fast (surface-persist)` at 5:53-6:21 on slow runners (surface 316-349 s, persist 334-356 s and clipboard 235-255 s side by side; e99a70d, on a fast runner, read 5:57 with the job at 4:35). 4877bee (Task 39 Step 0) read 6:22 warm with the job at 6:01 (rulings R42 C1).

**The lever (rulings R42), 344ac29.** `surface` runs alone, `persist.metric.ts` moves into the catch-all `rest` (which the cost sequencer starts first), and `clipboard.metric.ts` sits beside `caves` as `caves-clipboard`. Fast stays at 4 jobs and the total at 20. The cache step skips `surface`, which never saves a dump. The files were placed by CPU use: surface uses 4.3 cores (S1's four analysis workers), persist and clipboard about 1 each. On 4 local CPUs (`taskset -c 0-3`, the public runner's shape, cold) the old shard took 208 s, `surface` alone 138, `rest` with persist 159 and `caves-clipboard` 108. No pair of jobs folds by its measured sums, so none was folded. `test/unit/shards.test.ts` pins the table; `npm test` was green on it (7,807 passed); the goldens' split check was empty.

**The measured runs**: run 47198402433 on 344ac29, 2026-12-03. #1 is the push run (warm: the key's hash covers `src/**`, `test/harness/**` and the lockfile, all unchanged; only `caves-clipboard`'s new key was cold). Before #2 and before #4 this branch's `regions-*` caches of the current key (`…-60eb96cd…`, 8 then 7 caches) were deleted; #3 and #5 are warm re-runs beside them. Job = start → completion; v = vitest's Duration in seconds; the wall = the run's start → `ci-ok`'s end. 20 test jobs (23 with `changes`, `metrics-merge` and `ci-ok`), every job green on every attempt.

| job | push #1 | cold #2 | warm #3 | cold #4 | warm #5 |
|---|---|---|---|---|---|
| **wall** | **6:09** | **6:36** | **5:55** | **6:00** | **6:34** |
| check | 4:26 v246 | 5:11 v290 | 4:36 v256 | 3:15 v181 | 5:26 v305 |
| unit (heavy-a) | 5:46 v328 | 3:32 v179 | 3:55 v210 | 4:50 v273 | 4:02 v212 |
| unit (heavy-b) | 5:20 v302 | 3:11 v179 | 5:19 v295 | 3:51 v196 | 3:22 v184 |
| unit (liveness) | 5:34 v313 | 4:18 v233 | 4:10 v234 | 4:11 v234 | 4:58 v281 |
| unit (rest) | 4:03 v229 | 3:18 v186 | 5:25 v301 | 4:18 v241 | 5:25 v308 |
| metrics-fast (caves-clipboard) | 2:39 v141 | 3:01 v163 | 1:48 v93 | 2:03 v105 | 1:56 v95 |
| metrics-fast (rest) | 3:30 v193 | 3:17 v165 | 3:23 v184 | 3:34 v198 | 3:29 v184 |
| metrics-fast (surface) | 2:59 v166 | 3:28 v168 | 4:03 v224 | 3:42 v204 | 4:07 v225 |
| metrics-fast (terrain) | 3:09 v175 | 4:23 v240 | 4:11 v234 | 3:09 v173 | 4:03 v226 |
| metrics-quick (caves) | 2:08 v110 | 3:41 v173 | 1:59 v101 | 2:51 v150 | 3:39 v189 |
| metrics-quick (caves-biomes-persist) | 4:37 v246 | 3:40 v179 | 3:08 v164 | 3:51 v209 | 3:17 v173 |
| metrics-quick (caves-presets-edit-clipboard) | 2:16 v117 | 2:45 v146 | 2:48 v145 | 4:06 v218 | 3:56 v211 |
| metrics-quick (region-params) | 3:48 v209 | **5:32 v289** | 4:51 v271 | 4:06 v224 | 3:58 v212 |
| metrics-quick (render) | 2:49 v146 | 2:51 v133 | 2:33 v128 | 3:48 v208 | 3:03 v161 |
| metrics-quick (rest) | 3:13 v176 | 4:00 v215 | 3:56 v216 | 3:16 v166 | 4:04 v215 |
| metrics-quick (surface-large-slice-0) | 2:58 v154 | 2:27 v108 | 3:23 v177 | 2:34 v132 | 2:37 v133 |
| metrics-quick (surface-large-slice-1) | 1:50 v92 | 3:13 v169 | 3:11 v169 | 2:31 v112 | 3:24 v163 |
| metrics-quick (terrain-large-waterfalls-slice-0) | 2:55 v157 | 5:07 v282 | 3:25 v175 | **5:15 v286** | 4:59 v269 |
| metrics-quick (terrain-large-waterfalls-slice-1) | 4:52 v272 | 3:31 v179 | 5:13 v287 | 3:21 v175 | 2:53 v148 |
| metrics-quick (terrain-surface-default) | 3:04 v158 | 4:31 v247 | 3:08 v169 | 3:10 v154 | 4:22 v241 |
| metrics-merge (after metrics-quick) | 0:13 | 0:25 | 0:16 | 0:17 | 0:26 |

**Reading.**
- **The lever worked on its job.** metrics-fast now runs 1:48-4:23 (`surface` 2:59-4:07, v166-225; `rest` 3:17-3:34, persist 162-190 s its longest file; `caves-clipboard` 1:48-3:01), against `surface-persist`'s 4:35-6:21. No metrics-fast job binds any of the five walls.
- **Cold #2: 6:36, missed.** It was bound by `metrics-quick (region-params)` at 5:32: U2's `params.metric.ts` took 288 s beside `region.metric.ts`' 250 s on a slow runner (208-223 s on the other attempts). Its steps ended at 5:40 from the run's start, and GitHub marked the job complete 21 s later (6:01). `metrics-merge` then took 25 s (6:30) and `ci-ok` ended at 6:36. `changes` also took 22 s (usually 8-12). The job's cache save took 2 s, so the cache is not its overhead.
- **Cold #4: 6:00 exactly** (21:03:37 → 21:09:37), at the line. It was bound by `terrain-large-waterfalls-slice-0` at 5:15 (ended 5:31); the merge ended at 5:51 and `ci-ok` at 6:00.
- **The warm runs.** #3 read 5:55 (`unit (rest)` and `heavy-b` 5:19-5:25, `region-params` 4:51). #5 read 6:34: its last test job ended at 5:46 (the merge), but `ci-ok`, whose steps ended at 5:52, was marked complete 42 s later, a GitHub-side completion lag. Push #1 read 6:09, bound by `unit (heavy-a)` at 5:46 (`surfaceFuzz` 288 s on a slow runner).
- **Near the line otherwise:** `check` 5:11-5:26 (two attempts), `unit (heavy-a)` 5:46 once, `unit (rest)` 5:25 twice, `unit (heavy-b)` 5:19-5:20, the `terrain-large-waterfalls` slices 5:07-5:15.

**The levers left (§2's "If missed", Task 8's list).**
- **8a** (`region-params` past 5:20; its condition held on cold #2): U2 moved to the quick shard with the most measured headroom other than `rest`. Every candidate was simulated on the same 4-CPU set, cold, metrics-quick tier. The simulation reproduced cold #2's `region-params` within 1 % (172 s local × 1.69 = 291 s, against 289 s measured). Today's `region-params` took 172 s (region alone 136). With U2 added: `render` 219 s (+27 %), `caves` 242 s (+41 %), `caves-biomes-persist` 233 s (+36 %). The `surface-large` slices cannot take U2 (a slice shard's files must be the merge's), and `terrain-surface-default` and `caves-presets-edit-clipboard` already fill 3 workers with 3 files. So every placement lengthens the long pole: U2 is already in its best quick place. It was not pushed.
- **8b** (integration out of `check`, with a fold whose sum fits): `check` bound neither cold run (5:11, 3:15), and no fold fits over the 14 runs (fast `caves` + `rest` 215-343 s, quick `render` + `rest` 300-418 s, the rest worse or not foldable by the env and slice rules).
- **8c** was taken in Task 8.

No lever was pushed after R42's. §14's 6:00 was not raised and no gate was loosened. Per R42's rule, the run went to the user, with three options: accept the measurement, run one more cold pair, or take a lever outside Task 8's list.

**Outcome: accepted as met at the line** (the user's ruling, 2026-12-03, rulings R46). The wall sits **at** 6:00 on the reveal code: cold 6:36 and 6:00. It is not reliably under the line: runners and GitHub's completion lags vary by about ±30 s. **§14's 6 min 0 s is not raised.** **SP7c owes a CI reduction**: back under 6 min 0 s with 20 jobs and no sample reduction. Its first candidate is U2 (`params.metric.ts`, single-threaded over every leaf) split by leaf range; otherwise a structural cut. The reduction is written in §17's SP7c note and in SP7c's "Received from SP7b" line in the master.

### The cut line as taken

**None of §18's four items was cut; each shipped in SP7b, so nothing moved** (master §10's SP7b Cut line and the Default receivers' four entries "(delivered in SP7b, so nothing moved)", 4877bee):
1. **Fancy's damped facets** (D13): 703092c (`FACET_K` 0.3, Task 24); the coast links' Fast and Fancy shots (Task 32).
2. **The reveal leg LR** (D24): 929ad06, 8714c5f, c5f5cc9; gated with the Chrome cells in 2b4b340 (Task 29: `revealP95` 4.165, `revealOver33` 0, `revealMainP95` 2.94, `revealGpuMB` 121.93).
3. **The masked readers** (D8): 4dbcbf2, 50e32d7, bc689fc (the walk, the eye and aim read what is shown).
4. **Lava's reveal**: lava falls reveal at 30 ticks a step with the water reveal's code (48b716c onward; F4's `lavaRevealMaxS` 133.5 s at most on full, under Point 4 (a)'s 180 s; `lavaFall`'s sequence, Task 32).

**D31's stretch**, outside the cut line, was dropped (the controller's decision, rulings R39; "D31's outcome: the stretch dropped"); its note went to SP7c's "Received from SP7b" line (4877bee).

### The exit (Task 39)

On 2026-12-03 on the branch at f64dcb5 (no `src/**`, `test/harness/**`, `index.html`, `vite.config.ts`, `public/` or lockfile change since 932979d, Task 37's measured tree (Task 36's head), so its runs hold for this tree). The exit commit (7f7a124) is docs-only (the SP7b spec, the plan's line, `CLAUDE.md` and `README.md`); its CI run 47215012209 took the docs-only path (`check` and the four `unit` shards, the metrics jobs skipped) and read 5:05, green. Commands ran as `flock .superpowers/sdd/heavy.lock systemd-run --user --scope -q -p MemoryMax=6G -p MemorySwapMax=512M …`, one at a time, each with `free -m` ≥ 6,000 MB available.

**§19's generated-world row:**
- `GENERATOR_VERSION` is 10 (`src/core/constants.ts:2`).
- `git diff --exit-code f267c5f -- test/goldens.json` is empty: 68 keys, every value unchanged.
- Bun: `npx --yes bun@1 test/tools/goldensJsc.ts` read **68/68 match on Bun 1.4.5 (JavaScriptCore)**.
- `?selftest=1` in Chrome: 68/68 ("✓ all 68 goldens match", "IndexedDB contract: 10/10 passed"), from Task 37's smoke on 932979d (813/813 checks). No new GPU run was made.
- Firefox: pending. The user runs `?selftest=1` and the bench with LR at the production check (Task 40, §13.6).

**The full run:** `npm run typecheck && npm test -- --maxWorkers=4` (22:58-23:12) exit 0: typecheck clean; 390 files passed and 3 skipped, 7,807 tests passed, 1 expected fail, 18 skipped, 819 s. CI's full run on f64dcb5 (run 47211886667, warm) read 5:55 with all 23 jobs green.

**The commits after Task 37** (on top of 01e3f6c):
- 4877bee: master §10 at the exit and its pins.
- 344ac29: CI at the exit's lever.
- 4b9ef69: "CI at the exit (Task 38)".
- c58bb27: SP7c's line gains the CI reduction, and SP7b's Exit names the production check.
- f64dcb5: the test minors of rulings R43. The third minor, the fold of `uiSmoke.ts`' `storeShotSettings` dead null-water branch, is left: it needs a smoke run, and it changes no check.

| §19 row | at the exit | where |
|---|---|---|
| the machine checks; `test/baselines.json` re-recorded, three consecutive gated passes; the OS cells of f267c5f (Chrome; Firefox by the user) | met | Tasks 2-5 |
| F4's parts 0 | met on every tier | Tasks 13, 15, 37 |
| the generated world unchanged: `GENERATOR_VERSION` 10, 68 goldens (Bun, `?selftest=1` in Chrome), `DT1.settleReference`, `settleIsolated` 0 | met; Firefox's `?selftest=1` pending (Task 40) | above; Task 37 |
| R5 ≤ 0.30 on quick and full (`activeFrom` 'SP7b'), fast recorded; R1 0 with ceiling-full | met (quick 0.2643, full 0.2880, fast 0.4516) | Tasks 25, 37 |
| every other active part within its bounds; F1-F3 at 'SP7c', `C7.waterWall` at 'SP7d' | met | Task 37 |
| P1: every row within its gate and +30 % of the re-recorded baselines; `mesh.section`; `reveal.frame` ≤ 0.25 ms p95; `decorate.column` recorded | met | Tasks 27, 37 |
| no stutter: every G1, G1.enter and G2 cell on SP7b's code within its gate and against its OS cell; LR's four gates; sim = RD recorded; Firefox recorded with LR | met in Chrome; Firefox with LR pending (Task 40) | Task 29 |
| the simulation distance (2 to RD, default 6 clamped, live, restored; on the start screen) | met | unit tests; the smoke (Tasks 32, 37) |
| the smoke's reveal and settings steps | met (813/813) | Task 37 |
| build, tests and full metrics green with SP7b's rows active | met | Task 37; the full run above |
| CI ≤ 6 min 0 s on the last two cold runs before the exit commit, 20 jobs, no sample reduction, no gate loosened | **accepted as met at the line** (cold 6:36 / 6:00; the user's ruling R46); SP7c owes a reduction | "CI at the exit (Task 38)" |
| production, headful: Chrome by the agent, Firefox by the user | pending (Task 40, after the merge, with the user's go-ahead) | §13.6 |
| the review links and shot sequences, `riverMouth` included | met | Task 32 |
| the master amendments pinned; every obligation of §20 placed | met | Tasks 31, 39; §20's audit |
| the user's check | pending (Task 41) | §13.6 |

**Notes carried to the exit**, each recorded in its subsection:
- Bench 1's eight frames over 33 ms, with their legs (five with R12's idle-main signature). Unplugging the external monitors did not remove such frames, so evdi is not their cause (Task 29, rulings R36 item (1)).
- The two G1 cells that rose within their gates, `replyDuringFlushP95Ms` and `waterFancyGpuMs`, with the causes stated after Task 36's review (Task 29).
- For the user's check: `islandFall`'s empty early frames, the spring nearby at `approach1`, and `FACET_K` (Task 32).
- The stretch's patch location and hand-off (D31's outcome).
- Three pre-existing bench warnings, the smoke's memory peak, `reveal.frame`'s faster p50, and `mesh.section`'s single high p99 (Task 37).
- The pre-SP7b opaque-mesh crack, noted for SP11 (§17).

### The production check (Task 40)

On production (https://world-imaginer-voxel.vercel.app/), §13.6; recorded in `assets/sp7b/production-check.json` (committed 251f82c).
- **Step 0, before the merge** (production still served f267c5f's `index-C6xAMIYE.js`): the agent's headful Chrome saved a world, "SP7b step 0 world" (amplified, seed '42'), with the camera beside `waterfall1`.
- **Step 1:** `main` fast-forwarded f267c5f → f1f4a1f with the user's go-ahead ("Lo puedes hacer ahora", which covered the merge and the GPU conditions), pushed 2026-12-03 23:15:36Z. Main's run 47225652475 was green, 23 jobs, **5:53** (under §14's 6 min 0 s). Production (Vercel deployment 8271776041) served `index-qNEpFsnx.js`, byte-identical to a local build of f1f4a1f (52 of 52 assets).
- **Step 2, Chrome by the agent** (RegionBatch; eDP-1 at 240 Hz, proven by the rAF pacing at 4.165 ms; the EC check healthy at 00:08 and 00:27): **all 8 steps pass**. Step 0's saved world opens complete, with `revealActive()` 0 (no replay). The 13 links play with their shot sequences. At `approach1` the first reveal starts at 5.83 chunks (none at 6.71). An edit beside a revealing fall completes it 0.5 s after. The Simulation distance row is live and is restored after RD goes down and up. `?selftest=1` reads 68/68 with "IndexedDB contract: 10/10 passed", and there are 0 page and 0 console errors. The 48 shots stay out of git, as SP7a's did (rulings R48). The file's `chrome.controllerNotes` records the review's four minors: the pre-check's load 1.39 against §13.4's ≤ 1.0, with no timed cell read; the 0 s frames taken during the loading screen's fade; `approach1`'s shots, context only; the shots out of git.
- **Firefox, by the user** (2026-12-04, Firefox 161.0 on the Iris Xe, RegionMesh, eDP-1 at 240 Hz; the EC check healthy at 14:09 after a Windows boot): `?selftest=1` 68/68 with "IndexedDB contract: 10/10 passed" (the user's pasted copy). One bench run (`?bench=medium`, with LR) is saved as `assets/sp7b/bench-iris-firefox.json`, byte-identical to the user's download (`cmp`). Every G1 check passes. LR is recorded, not gated (only Chrome's RegionBatch file is gated), and ran whole; at Chrome's bounds it reads `revealP95` 8, `revealOver33` 0, `revealMainP95` 1.82 and `revealGpuMB` 148.58 (1.42 under 150). Against the OS cell of §1.4: 10 frames over 33 ms against 5 (SP7a's cell 9). They are stream's one (L3, 36 ms), live's two (L8, 36 and 172), LW's 158 and L14's 40, from the same 25.6 MB grow the OS cell had at 30.8 / 32. Four frames besides R12a's carry R12's idle-main signature. Firefox is recorded only, as SP7a's cell was, so this is accepted as recorded, with no repeat (rulings R49; read by two analysts and an adversarial verifier).

With it, the three §19 rows left pending at the exit are met: Firefox's `?selftest=1` (68/68), Firefox recorded with LR, and the production check, headful (Chrome by the agent, Firefox by the user).

### The user's check (Task 41)

From the review links, in the user's own Firefox on production (§13.6), 2026-12-04. The stretch has no links (D31's outcome: dropped). The six checks passed:
1. the falls fall the first time (`waterfall1`-`3`, `islandFall`) and start as you approach (`approach1`);
2. a fall you watched does not fall again when you fly away and come back;
3. the lava fall in the abyss falls, with the walls' pre-glow (accepted, Point 4 (a));
4. the coast at the screenshots' positions (`coastFancy1`, `coastFancy2`): the pits remain until SP7d (Point 3 (a)), and the facets are softer at Fancy;
5. a flooded cave meets its ceiling (`floodedCeiling`), a spring's notch shows under rock (`springNotch`), and a river meets the sea (`riverMouth`);
6. the Simulation distance (2 to RD, live).

**The verdict:** "Cerrar y anotar" (close it and note them). SP7b is closed with no finding to fix in SP7b (rulings R50). Nothing is retuned: `GENERATOR_VERSION` stays 10, with the 68 goldens unchanged. The user's three observations are routed as follows. Each hand-off is in §17 and in master §10's receiving line, pinned in 'master spec amendments (SP7b §16)'.

| # | observation | receiver | why there |
|---|---|---|---|
| 1 | A block placed across a fall and then removed leaves the gap: the fall does not flow again. | SP7c | SP7b has no runtime flow: the reveal replays generated state, and an edit finishes the reveals it touches (§5.5). Flow after an edit is the sim's: master §4.11's activation by edits, under the user's "Elijo la B" (a cut flow recedes, and flows again when uncut). |
| 2 | At `coastFancy1` and `coastFancy2` the pits remain. | SP7d | As expected: the coast's fill needs a generator change (§9.5; Point 3 (a)). It is already SP7d's (§17). |
| 3 | "Las cascadas a veces se cortan abruptamente" (the falls sometimes stop abruptly): near `floodedCeiling2` (the eye about (175.3, 16.7, −138.6), facing about yaw 40-50), a flooded cave's spill down a cave staircase ends flat on a step. | SP7d (SP7c wakes it on an edit) | **Generated, not the reveal.** There is no reveal table in chunks cx 8 … 13, cz −12 … −7 and no spring, and the user waited well over 20 s while the water never continued. The spill's lower edge (x 180 … 184, y 13 … 15, z −148 … −144) sits at horizontal hop distance exactly 12 with bit 6 (`CAP_WATER` 12, `fluidRules.ts`' `ruleOffers`), with dry cave air on the next step. The distance accumulates across falls, so the cap cuts a staircase after about 8 steps. A second stream beside it ends in a sealed sump, which is settled. It joins the wallFront family (`C7.waterWall`). The proposal: reset the horizontal distance after a fall, as Minecraft's levels do (MC), with the `GENERATOR_VERSION` bump SP7d already owns. SP7c wakes such a front on an edit (O15). |

With this check, SP7b is complete ("docs: SP7b complete").

## Threshold log

(One line per commit that changes `test/thresholds.lock.json`, and per gate decision that changes no lock.)

- 2026-11-28 — SP7b Task 1: startedSps gains 'SP7b' (spec §15.1); R5.waterQuadsPerFace activeFrom 'SP7b' → 'SP7c' (LOOSEN, parked: it reads quick 0.5171, fast 0.7693, full 0.5605 against 0.1; the user's Point 2 (a), "Ok a todo"; Task 25 moves it back with its bound); C7.waterWall activeFrom 'SP7b' → 'SP7d' (LOOSEN, the user's option C and the split, design brief); F1 convergeTicks, tickLogDiffs, F2 updatesOverCap, diffBytesPerVoxel, remeshHz, tickP95Ms, F3 idleTicks, idleDiffEntries, idleUnsettledChanged, ticksOutsideFront activeFrom 'SP7b' → 'SP7c' (LOOSEN, the user's split: the sim is SP7c's).
- 2026-11-29 — SP7b Task 8: U2.value tiers all → ['quick', 'full'] (LOOSEN; the user's decision, "Quitar la copia fast (Recomendado)", 2026-11-29, rulings R15). Why: `u2()` takes no tier, so fast's U2 was an exact duplicate of quick's (fast `rest`'s whole job, 337 s on Task 7's cold #3, which missed the 6:00 wall at 6:12); quick's U2, unchanged, still gates every push, and full's every full-tier run. `params.metric.ts` registers U2 as a skipped test on fast (`waterfalls.metric.ts`' pattern); U4 unchanged on every tier.
- 2026-11-29 — SP7b Task 13: F4 arrivalMismatch, standingAnimated, finalBytes, isolated, springMisses, springFalseHits, truncatedColumns max 0, activeFrom 'SP7b' (new parts, gated from this commit; spec §13.1, D23); measured 0 each per group on quick (default 6 regions, presets 3, biomes 3; 3,553 listed voxels); recorded tableBytesMax 900, tableColumnsShare 0.0225 (presets) / 0.0055 (biomes) / 0 (default), crossColumnMeets 47 / 0 / 0, lavaRevealMaxS 78 s / 99 s / 0.
- 2026-11-29 — SP7b Task 15: F4 endFaces and capOverlap max 0, activeFrom 'SP7b' (new parts; spec §13.1, §4.2, D9, D30); measured 0 and 0 on R1's spring window (settle window 0, the coast S(19, −30), its 36 interior columns meshed with no offset done) on fast and quick, the same window on every tier (full meshes it too), R1 0 / 0; recorded revealQuadRatio 1.0504 pooled over the 2 columns that list quads (worst column 1.1035), capsPerVoxel 1.328 (85 caps over 64 listed voxels), cutoutKept 0 (worst column 0: the window holds no cutout block).
- 2026-11-30 — SP7b Task 25: R5.waterQuadsPerFace activeFrom 'SP7c' → 'SP7b' (TIGHTEN of when), max 0.1 → 0.30 and tiers all → [quick, full] (LOOSENs approved in advance by the user's Point 2 (a), "Ok a todo": the bound is the larger of quick's and full's checkpoint readings rounded up to the next 0.05; fast recorded); measured fast 0.4516, quick 0.2643, full 0.2880 after L1, L2 and M4; the 0.1 aim and the renderer lever go to SP11 (spec §17).
- 2026-12-01 — SP7b Task 27: bench gate reveal.frame ≤ 0.25 ms p95 (gated through p99; a new gate, a TIGHTEN approved with the spec, §13.3), met after Task 30's lever 30b (the walks' 512 quads a frame, a283b00; rulings R31): p99 0.019 ms recorded, 0.020 gated (1.366 before the lever); reveal.table and decorate.column recorded (reveal.table p50 0.071 / p99 0.166 ms, ratio 110,127.433; decorate.column p50 1.221 / p99 1.652 ms against master's 3 / 8 ms, ratio 1,911,994.478, +5.4 % on Task 3's; decorate.column's rise by design: the two-phase settle and the BFS); mesh.section p50 0.333 / p99 0.906 ms with L1 and L2 (gate 1.0 / 2.5; mesh.section.reveal 0.329 / 0.700 logged); the second record of test/baselines.json (two new BENCH_ROWS; killRatio 0.846 → 0.853).
- 2026-12-02 — SP7b Task 29: G1 revealP95 max 16.7, revealOver33 max 0, revealMainP95 max 6, revealGpuMB max 150, activeFrom 'SP7b' (new parts at G1's bounds, spec §13.4, D24); every G1, G1.enter and G2 cell re-read from assets/sp7b (the 12 tests of g1.metric.ts pass); measured revealP95 4.165, revealOver33 0, revealMainP95 2.94, revealGpuMB 121.93 at LR's pose of rulings R35 on eDP-1 at 240 Hz (pacing 4.200 ms probe median, 4.165 displayIntervalMs; eDP-1 the only display); sim = RD recorded revealP95 4.165, revealOver33 0, revealMainP95 2.895, revealGpuMB 122.21 (writes max 111, remeshes 30). The old pose's 165.0 / 165.4 MB (rulings R34) led to the new pose; the 150 MB gate was kept.
