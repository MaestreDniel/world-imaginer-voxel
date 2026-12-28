# SP7f — The generated water fronts (Design)

Date: 2026-12-19
Status: **Complete (2026-12-23)**, after CI, the production check in Chrome and the user's check in Firefox, which passed with one finding and nothing fixed in SP7f: while many streams move at once, thousands of updates wait and the water's colour jumps between light and dark blue, which the user saw as lighting. It goes to `docs/backlog.md`, by the user's word, with the cause found afterwards (`GENERATOR_VERSION` 11; 68 goldens, five of them changed: the four of generated water and `sp1.params`, which holds the version; §17, "The user's check (Task 27)"). A batch of its own took up both parts the same day: water no longer hangs in mid-air, and the colour jumps are much fewer, not gone (§17, "After SP7f: the water-motion batch"). A small fix after it ends the jumps that RegionMesh, the renderer Firefox uses, drew by draw order alone, measured in a replay and in headless Chrome, and seen fine in Firefox by the user on 2026-12-28 (§17, "After SP7f: the water-order fix").
**Approved 2026-12-19** (the user: "Apruebo el diseño"), with approvals II and III, the lake rims and the lagoons' size (§11). Builder check and fact check done the same day.
What the build settled or changed is marked *As built* in the section it belongs to; what production showed to be different from the text, *As observed on production (2026-12-23)*.
Size: **M+, about 27 plan tasks, realistic ceiling 33** (§14). Branch `sp7f/water-fronts`, from `main` 9461e03b ("docs: SP7d complete").

Parent: master spec `2026-09-26-architecture-design.md` ("M"), §10's SP7f entry. Previous SP: `2026-12-15-sp7d-water-simple-measure-design.md` ("S7d"). Also cited: `2026-11-17-sp7a-water-design.md` ("S7a"), `2026-11-28-sp7b-water-reveal-design.md` ("S7b"), `2026-12-04-sp7c-water-sim-design.md` ("S7c").

Inputs, untracked, in `.superpowers/sp7f/`: `decisions.md` (the user's words), `recon-*.md` (7 reports), `feas-generator.md` and `feas-runtime.md` (throwaway prototypes and their adversarial checks, `feas-result.json`), `open-generator.md` and `open-runtime.md` (the open points, measured while this was written). The figures below come from those files: measured on prototypes at 9461e03b, unless marked **estimate** or cited from an earlier record. Samples: the 12 quick caves regions (9,408 columns, 2.41 km², seeds 42 and 1, 8 distinct places) and the 33 full ones (25,872 columns, seeds 42, 1, 2 and 3, 19 places); "the sample" is the first. They share places, so rates per km² are indicative. The runtime was only tried on seed 42. Anything not marked as the user's is the **controller's call**.

## 1. Why

The user, on two occasions:
- "Las cascadas a veces se cortan abruptamente" (SP7b's check, near `floodedCeiling2`).
- "en el wallFront5 todavía se nota que el agua se corta demasiado pronto cuando esperaría que siguiese fluyendo hacia abajo" (SP7a's check on production).
- "solo me falla un poco la parte de coastFancy, donde a menudo el agua no rellena del todo el contorno de la costa" (the same check).

**Cause of the cuts.** The generated water carries a horizontal distance that keeps adding up across falls, and stops spreading at 12 blocks. On flat ground water ends by itself after 7 blocks, so the limit only ever acts after a fall: 913 of 913 cut water fronts in the sample come after one. The limit exists so that a chunk column can work out its water from its 3 × 3 neighbours exactly.

**Cause of the dry coast.** The sea's extent is decided on a 2D lattice every 4 blocks, while the ground is 3D noise, so ground can lie below the sea where the lattice says "land". Those hollows stay dry beside the sea.

## 2. What the user decided

1. **How a flow ends** (2026-12-19): "Que siga cayendo hasta llegar a un lago o suelo llano. Es cierto que Minecraft tiene ese reinicio de la cuenta, y luego se extiende hasta 8 bloques en suelo llano, bajando el grosor del agua progresivamente. Esta fórmula les ha funcionado y me parece la más intuitiva para quien vaya a contemplar cascadas o caídas de agua."
2. **How far the generator looks**: "Vamos a probar con B como primera opción, luego veremos", and after the prototypes "Vale, seguimos con B y 0,35". B = 5 × 5 columns.
3. **`R5.waterQuadsPerFace` may go from 0.30 to 0.35** (same message). It turns out not to be needed: with the coast filled it reads 0.295, because flat lagoons merge well. The bound **stays at 0.30** (approval I, §11).
4. **The coast**: "Me parecen bien las lagunas de interior" = fill every open natural hollow below sea level, inland ponds included; lakes keep their level.
5. Standing: "Si la física del agua se vuelve demasiado compleja, estoy dispuesto a simplificar un poco, no persigo el máximo realismo".

Put to the user in the same conversation, with no correction: waterfalls as frequent as today; a cut that remains runs on when touched, and is saved so; a water breach that never comes to rest is fixed here with its own test; lava follows the same rule; older worlds open with the new water and nothing moves until touched; SP7d's option C leaves SP7f.

## 3. Goals, non-goals, what would make this a failure

**Goals**
- A generated stream or fall runs until a body of water or level ground ends it. `wallFront5` and `floodedCeiling2` complete.
- The same rule when the player touches the water, so a touched world does not change where it was already right, and the water always comes to rest.
- No dry hollows beside the sea, other than cave mouths and the rims of lakes (D5); `coastFancy1` and `coastFancy2` filled.
- A check that sees the cuts that remain, in the generator's own output.

**Non-goals**
- Lava at runtime, reactions, the current's push, the bucket's film (SP7e).
- SP7d's option C (finite water routed around permanent water): to the backlog. It shares no code with the fronts.
- More waterfalls than today; new water looks; a mesher change to merge sloped water (SP11's renderer lever keeps it).
- Going past 5 × 5. Border passes are the known way (§4) and stay on the backlog.
- Keeping the old generator for old worlds (decided in SP5b).

**It would be a failure if**: an untouched world moves by itself; water flickers or never rests; permanent water drains; a stream runs with no source, or stops with open ground ahead after a touch; the mesher throws; loading becomes clearly slower than the +9-10 % of CPU measured; or an old world loses a player's block.

## 4. Approaches

**The window**

| | today | A, 3 × 3 | **B, 5 × 5 (chosen)** | more passes |
|---|---|---|---|---|
| Cut water fronts in the sample | 913 | 129 | **24** (23 with §6.3) | 8-15 wrong columns where B has 40, indicative |
| `floodedCeiling2` (bottom at y −45) | y 13 | y −6 | **y −45**, 445 of its 502 voxels | complete, **estimate** |
| CPU to load, RD 12 / 16 | — | ≈ 0 | **+10 % / +9 %** (§6.5) | one more terrain ring per pass |
| Memory, RD 12 / 16 | — | ≈ 0 | **+15 / +18 MB** | more |
| Work to build | — | the rule | the rule and a terrain ring | also a new scheduler stage |

The user chose B with these figures. A stays the fallback only if the real build breaks a limit the prototype did not.

**Water at runtime**
1. **Chosen: the local rule** ("ii" in the reports). Each voxel of permanent flow takes the best offer of its neighbours, with no distance and no window. The kind of a generated flow (permanent or finite) comes from walking upstream through the generated water. It came to rest in every test that woke permanent water or made edits, never read permanent flow as finite (0 of 39,984 voxels; today 103 of 22,801), and in its first version cost about today's p95 on a big break and 35 % more on the median tick of a paste. Tick times with the corrections of §7.2-§7.4 are **not measured**. That first version stopped some streams short and could leave others without a source; §7.2 and §7.3 carry the corrections.
2. Rejected: today's per-column derivation widened to 5 × 5. Single ticks of 172-217 ms, 13 × 13 protos.
3. Rejected: today's derivation with only the limit removed. It never rests at a chunk border.

**The coast**
1. **Chosen by the user: fill every open hollow at or below sea level**, with one exception found later, the rims of low lakes (D5). A rule per point, with no neighbourhood. The user was told that 93-97 % of the dry positions go; that holds on the coasts chosen for that probe. Over whole regions it is 0-70 %, because much of the rest is cave mouths open to the sky, which are not filled.
2. Not chosen: only what joins the sea within 16 blocks (47-77 % on the same coasts).
3. Dropped: SP7b's approved rule (18-46 %); it fixes neither place the user reported.

## 5. What you will see

- **D1. Falls and streams run on** until a lake, the sea or level ground, then thin out over up to 7 blocks (§6.1). In the sample the settled water grows by about 30 % with B; the longest natural run is 107 steps.
- **D2. A few cuts remain**, always at a chunk border and only where a run comes from more than two chunks away: 23 in the sample against 913. They are about four times as frequent in amplified worlds as in the rest. A touch that reaches one makes it run on to its end, and that is saved as any moved water is.
  - *As observed on production (2026-12-23):* at §12's seam the touched front runs on to its end and then dries, because the water behind it is small. It is at rest after 8,466 ticks, about 7 minutes, with only puddles left on the slope.
- **D3. Breaking a big lake's rim** lets out a stream that runs until the terrain stops it, not at most 12 blocks as SP7d had. Among the rims of six regions the largest predicted flow is 1,034 voxels *(as built, Task 22: 1,357, at amplified (−806, 176, 15), a lake of 2,041 voxels)*; a bad ordinary case saves 430-980 entries, 1.7 to 2.6 times today's. Plug it and it pulls back. The dearest breaks found, in amplified and floating islands, cost 540,000-740,000 updates and up to 2,912 entries, probably because a small lake drains too; all come to rest. Today two of those breaks **never do**: the water flickers for as long as you stay (§7.3).
  - *As observed on production (2026-12-23):* the lake at (−806, 176, 15) is not a big lake. Only 599 of its 2,041 voxels are standing water, and only standing water counts for a big lake (more than 1,000). So it is small water: it drains, and plugging the rim does not bring it back.
  - *As observed on production:* a rim that does show D3 is default (−1408, 33, 1526), a lake of 1,924 standing voxels: 0 of them lowered, 804 voxels newly wet, and all of those gone after the plug.
  - *As observed on production:* small lakes near a break can sink too: 757 standing voxels in four lakes and one single voxel near the floating-islands break (−175, 49, −180), 229 in three near §12's seam. The figures are in §17.
- **D4. A cut stream fades step by step** (one level per 0.25 s, as Minecraft) instead of vanishing at once. A wide sheet that fades rains for a moment on the layer below, which can wash away a thin film of small water there (in the test case, 314 eighths against 98 today; nothing is lost from the count). Avoiding it costs about 2.6 times the rule work, so it is accepted.
- **D5. Lagoons and ponds.** Hollows below sea level fill to y 63, beside the sea and inland, and their floor becomes seabed, mostly sand where there was dirt. This water is permanent.
  - *Size:* the user was told "about 780 blocks" for the largest pond. A wider scan found 2,337, and nothing limits them (for scale, 48 × 48 is 2,304). Some are 22-30 deep.
  - *Still dry:* hollows whose air belongs to a cave, and **hollows on the rim of a lake**, which keep today's rule. It matters beside lakes that lie below sea level: filling those rims puts the sea against a lower lake and pours it over the whole shore in a band about 8 blocks wide. Leaving the rim as it is avoids that; some rim hollows stay dry and a few end half filled, with water running inside them.
  - *The map* paints almost all of this water as land: it draws the 2D level, which does not know these hollows. Arriving by spawn or teleport is always above the water.
- **D6. Waterfalls are as frequent as today**, 41.7 per km² on steep land. On floating islands 4 falls of the sample's 6 remain (bound: at least 2 per km²; it reads 167).
- **D7. Older worlds** open with the new terrain water and your blocks in place (§9). Nothing moves until something nearby is touched. Until then a stream may start below an old dam with nothing feeding it (2 of 10 dams tried), or stand inside a closed room built where water now flows (10 of 10 tried). The touch has to reach that water itself: touching the dam is not enough.
  - *As observed on production (2026-12-23):* a room built in an open hollow that was dry, at y 63 or lower, opens full of water with its blocks in place, because the hollow is now a lagoon (D5). That water is permanent: the bucket does not take it, and it comes back where a block is broken. Filling the room with blocks removes it; so does the selection tool's Cut, by the rule in `docs/backlog.md` (not tried in this check).

## 6. The generator

### 6.1 The rule (both fluids)
- `ruleOffers` (`src/world/blocks/fluidRules.ts:329`) drops the distance: no cap, no `dist` argument, no "cut" flag. Resetting the distance at a fall and having no cap are the same thing, because the level already restarts at a fall and runs out after 7 blocks (lava 3); the check confirmed the old cap never fires once the distance resets. `FLUID_CAP_WATER` and `FLUID_CAP_LAVA` go, with the comment that derives 16 from them.
- Bit 6 of a **generated** byte then means only "water meets lava here" (the sim gives it a second meaning in what it writes, §7.3). Its readers are listed and re-read in the task that removes the cap.
- Lava uses the same rule. Leaving it capped gained nothing for water and left 16 lava fronts cut in four regions.

**Bit 6 on lava since SP7e** (amended by SP7e, its spec §9.5): a generated contact is lava with the bit, so on lava the sim's own mark is the opposite of the generated byte's bit: a byte that differs from the generated one only there reads "endless here, though generated as small". Whether a voxel is a contact is read from the generated byte only.

### 6.2 The window
- One constant, `SETTLE_RADIUS = 2` (columns), used by the decorate window (`src/gen/pipeline/decorateStage.ts`), the terrain ring and the kept disc (`src/engine/rings.ts`), the store's proto reader (`src/world/store/store.ts`) and the seven 3 × 3 loops of `src/engine/coordinator.ts` that wait for or pin protos. Light and mesh keep their 3 × 3.
- The far-seed skip (`src/gen/fluids/settle.ts` `seedEntry`, its copy in `reveal.ts`) goes: it would drop sources that now reach the column (349 wrong columns instead of 178 at 3 × 3).
- Each column still reads only terrain, so the result does not depend on the order of generation.
- *As built* (Task 6): T goes to RD + 4 and voxels are kept to RD + 6; D waits for its 5 × 5 of protos and pins it. With the kept disc at RD + 6, crossing a column border frees 2-12 corner columns that hold only terrain (2 at RD 12, about 10 ms of worker time each if they are needed again) and none that is decorated. RD + 7 would save that for 116 more columns at RD 12, about 14 MB, and was not taken. The fog's rule for skipped columns follows the window: `SKIP_REACH` is 2 + `SETTLE_RADIUS` (`src/ui/world/fogEase.ts`).

### 6.3 The window's edge: never guess
Reads outside the window answer "rock" today. Near the edge the 4-block search for the nearest drop is then blind and can send water to the wrong side: 112 voxels of water that should not exist, in 1 of B's 41 wrong columns. The old limit prevented this.

**Rule.** An unknown voxel matters only when it is strictly nearer than the nearest drop found, or no drop was found. The settle:
1. runs offering only the sides that every possible content of the unknown voxels would give;
2. runs on with every uncertain offer allowed, and if that cannot change the column, keeps the result of step 1;
3. otherwise settles again, reading the unknown voxels from T's point functions.

No stream is followed outside the window; only the search reads there. A stop request is honoured in every step.

**Why it is sound.** For one fluid, offers only ever add water, so the result can miss water but never hold more than the whole region would. An independent solver agreed on 4,000 random worlds, with nothing extra. At a lava and water contact a wrong fluid is possible in principle (17 of those 4,000 random worlds) and was never seen in 25,872 real columns; it is gated, not assumed.

| 12 regions | no edge rule | simply offering nothing | **this rule** |
|---|---|---|---|
| Wrong columns, of 9,408 | 41 | 48 | **41** |
| Extra voxels | 112 | 0 | **0** |
| Missing or weaker voxels | 3,462 | 4,185 | 3,497 |

Step 3 ran in 43 of 25,872 columns, 207 voxel reads in the worst.

*As built* (Tasks 8 to 10):
- **Step 2 also counts an unknown voxel exactly as near as the nearest drop.** It cannot take that drop's side away, so step 1 does not look at it, but it could be a drop too and add a side of its own. An unknown voxel farther than the nearest drop still counts for nothing.
- **Known limit: at the window's edge, lake water that joins a spring's stream can pour in on the first visit** instead of being there from the start. Step 1 leaves the lake's uncertain offer out, and step 2 looks only at whether the column's water would change; the spring gives the same water, so it does not, and the reveal shows that water as the spring's. The water itself is right. It was seen only on a hand-built world (6 voxels), never in the 12 quick regions, and a test in `refsReveal.test.ts` pins it. The cure tried sent such columns to step 3: 51 of 9,408 columns against 18, and 3.8 ms more on amplified's p99, over the 0.5 ms allowed, with no byte or reveal entry of those regions changed. It was taken out.

### 6.4 Springs
Without a cap, today's prediction rejects nothing: 203 falls per km² and a mesher error in 16 of 1,800 columns. A spring is placed only when:
1. (all three kinds) its lone run, settled without a cap, stays inside its 3 × 3 columns less one block, so the reveal's format and the mesher keep their 3 × 3;
2. (all three kinds) no column receives more than 700 voxels from the springs of its own column taken together, in the order they are tried: a try that would pass 700 anywhere is refused;
3. (water only) today's prediction accepts it, kept as it is with its 12 blocks, now as a density rule. It keeps 41.7 falls per km² (bounds 25-100).

The prototype applied 2 to each spring alone. Springs of two neighbouring columns can still fill one column's slot (1,021 entries) between them. That is accepted: the code then shows that water complete, without its reveal, and `F4.truncatedColumns` stays at 0 on the sample. Water springs keep today's places, except a few beside filled hollows (−1 to +3 per place read); 1 lava spring and 2 island springs of the sample go.

**Guard.** Two neighbouring springs can form a source neither prediction saw. The reveal drops an entry whose spring is outside the 3 × 3 and shows that water complete, and counts it (`F4.droppedEntries`, recorded); the mesher's throw stays as it is, so a real error still shows.

`src/gen/fluids/reveal.ts` gains an explicit 3 × 3 test: today it relies on far springs being past the cap.

*As built* (Task 9):
- The density rule keeps the old limit in a file of its own, `src/world/blocks/cappedOffers.ts` (`cappedWaterOffers`, `WATER_DENSITY_DIST` 12). No generated byte is settled by it.
- The harness reads a spring's front to 36 blocks (`SPRING_FRONT_R`): a contained run reaches 30, the search for a drop 4 more, and a margin.
- `ISLAND_SPRING_EXAMINED`, how many columns the liveness check looks at to find an island spring that a parameter moves, goes from 2,048 to 6,144: with fewer island springs it now finds one at the 3,220th. It limits a search; no sample is smaller and no bound moves.
- The committed lists of chunks with springs lose seven island chunks and one lava chunk, replaced by the next ones of the same scans; the water chunks stay.

### 6.5 Cost
| Decorate, ms per column | today | B | B with the seed memo |
|---|---|---|---|
| all 9,408 columns, mean / p99 | 1.28 / 2.91 | 2.05 / 5.58 | — |
| amplified, mean / p99 / worst | 1.13 / 4.68 / 6.61 | 1.95 / 9.41 / 12.29 | 1.48 / 5.75 / 7.59 |

The recorded target is 8 ms at p99. The memo keeps each column's seed list per worker, keyed by the column **and its generation** (the prototype's had no such key), so a regenerated column never serves old seeds; it must give the same bytes with and without it. It is part of this SP: if a correct memo does not bring amplified under 8 ms at p99, the figure goes to the user before the exit.

All of this was measured **without** §6.3's rule, the coast's fill and a correct memo, and loading only on the default profile at the origin. The first full build reads it all again, before the push of §6.7.

*As built* (Task 10):
- A column's stamp (`protoStamp`) is the store's own serial × 2³² plus the record's generation. Place and generation alone are not enough: the tests and the bench open several stores in one thread, with equal places and equal generations.
- A worker keeps three lists per column: its own seeds, those of its +x border and those of its +z border, a border list keyed by both columns' stamps; at most 1,024 columns, the oldest out first. The stamp is read before the column's sections.
- The heavy regions are a printed figure (`BENCH_HEAVY=all`), not a gated bench row: a row would have asked for the whole baseline to be recorded again in the middle of the work.
- Amplified reads 5.98 ms at p99 in the bench and 6.47 in plain Node, 10.39 without the memo (§17), so nothing went to the user.

### 6.6 The coast's fill
- In T's aquifer step, an untagged (not cave) open voxel at y ≤ 63 takes a sea source, except where the nearest lattice corner has `lakeMask` > 0 (a lake or its rim), which keeps today's rule. One helper serves both places that state the rule: `aquiferColumn` (`src/gen/fluids/aquifer.ts:605`, :621) and `pointRule` (:715), so DT2 stays 0.
  - *As built* (Task 11): the helper is `openWaterLevel`, in `aquifer.ts`. The land biomes left under the new water are counted as `landBiomeFilledHollow`, recorded.
- `waterLevel` (`src/gen/column/columnPoint.ts:53`) does not change: the spawn, the map and the teleport read it. So **the map does not draw the new lagoons**: drawing them would need the 3D ground at every map point.
- The surface pass reads the water, so the floor of a filled hollow becomes what the seabed is there.
- **Why the rim too** (D5): lakes below sea level are 8-25 % of lake positions in most profiles, and filling up to their edge floods them.

| Lake positions topped by flowing water | today | every hollow filled | **rim left alone** |
|---|---|---|---|
| default-42, lake at 61 | 50 | 1,658 | **50** |
| default-1 at the origin, lake at 58 | 2,139 | 3,198 | **2,139** |

- On the rim itself some flowing water appears (a lake at 62 goes from 114 to 435 positions over 256 × 256 blocks).
- River banks join at 63 with no step. Floating islands are out of reach: the fill stops at y 63 and they start at y 181.
- **Not fixed here:** the sea already stands above some low lakes today, by up to 25 blocks, one of them near the origin of seed '1'. To the backlog.
- Pictures from above, before and after: `.superpowers/sp7f/gen2/` (`cf2H2-variants.png`, `cf1H2-variants.png`, `pondH2-variants.png`, `lake61-variants.png`).

### 6.7 One push
All generator bytes land in **one push**, with `GENERATOR_VERSION` 10 → 11, terrain 6 → 7, decorate 2 → 3 and the 68 goldens re-recorded once. CI compares goldens with the push's base, so a later correction of generated bytes needs version 12; that is accepted, and said in the Exit evidence if it happens.

## 7. The runtime

### 7.1 The rule
- A voxel of permanent flow takes the best (fullest) offer among its neighbours by `ruleOffers`, over the world as it is now. Feeders are always higher, or on the same layer and fuller, so no loop feeds itself and the result is unique for given sources.
- `src/sim/permanentFlow.ts`' per-column derivation, its cache and its source lists go.
- Finite water keeps SP7c's and SP7d's rules unchanged.

### 7.2 The kind of a generated flow
- Sources keep SP7d's classes (R-A′). A generated flow is permanent when a walk upstream through the generated bytes, each step to a neighbour that offers it its value, reaches a permanent source.
- The walk parks the voxel when it needs a column that is not loaded. It never guesses. It leaves its own column by **up to 4 columns, by more than 2 for about 1 % of the flows** (*as built*, Task 12: 203,506 flows of 8 quick caves regions, each walked with nothing kept; the first text said at most 2). That is a sample, not a proof, so parking is the safety.
- A flow at a chunk border whose feeder was not generated is permanent.
- *As built* (Tasks 12 and 23a):
  - **A tick waits for the protos of its column's 9 × 9** (`tickReady`, `TICK_REACH` = `SETTLE_RADIUS` + 2), which covers the 4 columns read. A walk that needs more, or meets a column that is not decorated yet, answers "missing" and keeps nothing; the voxel sleeps and is looked at again when that column is decorated. The walk never reads an undecorated column's proto as if it were its generated water. `tickReady` itself does not ask for decorated columns: that would park one more ring of columns when the simulation distance equals the render distance, against §7.5.
  - **A falling voxel** is permanent when permanent water reaches the voxel above it at any level, since the bytes do not tell which water fed it. The search goes back over the layer at most 7 side steps.
  - **A level 1 voxel beside a generated source that is not a proto source** is permanent when permanent water reaches that source as a fall.
  - **A flow with no feeder** is permanent, except beside a water and lava contact, which took the water that fed it: that one is finite.
  - The shortcut through the reveal table stays (on the prototype it was right on all 1,464 voxels it would serve; not counted again on the build), and a walk is charged 4 visits per voxel in `prepare`'s budget.
  - The 881 flows the quick tier reports as `flowMissing` are the outermost ring of its regions, whose walks need columns the region does not hold. They are not wrong classes.
- **Where small and permanent water both feed a pool**, the prototype let water held up only by the small pond go on feeding as permanent. Cut the real source and a stream could run with no source at all: 15 voxels in a small fixture, 19 in 10 shafts dug on real terrain; today none.
  - **Requirement:** permanent water *feeds* only while permanent water feeds it.
  - **Rule to try first, not yet tried:** a permanent voxel that still holds its generated byte, to which no permanent voxel gives that byte but an untouched small one does, keeps its byte and offers nothing. *Refined in the plan (Task 13):* the same holds when the giver is itself such a held voxel, and the flow below is woken when a voxel becomes held. Known limit: where the small water above is fuller, a hole dug at the foot of such a flow can stay dry; it is counted, and over 0 on real terrain goes to the user. Every other permanent voxel with no permanent feeder recedes by §7.1, as any cut stream does; it never turns into small water, which would leave puddles and create volume.
  - The first runtime task proves it on the mixed pool, on a fall cut and restored, on an orphan below a dam and with all permanent water woken. If it fails, the builder brings the alternative to the controller before the rest is built on it.
  - *As built* (Tasks 13, 15 and 23e): the rule held, with "or is itself such a held voxel". The count of the known limit (`behindSmall`) reads 0 on the four sites of `F1.restState`.
  - **The joint.** A flow can pass from fed to held, or back, with no change of its byte, and then nothing would wake what it feeds. So `joint` (`src/sim/localFlow.ts`) walks down from it through the untouched permanent flow it gives its value to, and has the neighbours looked at. It starts at a flow beside small water or a held flow, beside one that no longer gives, and just before a flow changes its byte. It keeps nothing past the step, so a reload loses nothing.
  - **The joint waits for missing data too.** Where its way needs a missing class or a column that is not published, the voxel it started at parks until that column comes, and a flow about to change its byte keeps the old one until then. Parked voxels sleep: they take no updates and mark no column as changed while they wait.
  - **What wakes a sleeper** (Task 25a): the column it waits for, an edit or a change beside it, and an unchanged neighbour that looks at it in two cases only: when the value the sleeper would take next has moved since it went to sleep, or when that neighbour waits for nothing itself. Two flows that both wait would otherwise wake each other at every tick for as long as the column is away. A voxel is never pending and parked at once: that would give it two ticks in its column's save, which the format refuses.
  - **A finite step is planned whole before it writes.** Where a class it asks is missing, it is planned again for every combination that could matter, up to 64 plans (`PLAN_RUNS`). If all agree it is taken; if not, it waits.
  - **A generated run with no feeder empties when an edit's waking reaches the voxel next to its top.** It follows from this section and §7.4: in the game, when someone builds within about 5 blocks of its top. Such runs read 0 on quick amplified.

### 7.3 The pump and the stall
- **The fault today**, found while studying D3: a voxel that small water filled completely is also reached by a permanent stream at its 12th step. The refill writes the generated byte, so the voxel reads as small water again, shares itself out and is refilled 5 ticks later, for ever. About 2,000 voxel writes and 40-100 column redraws per 100 ticks. It reproduces with 4 voxels.
- Without the limit the pump is gone, but the same voxel then reads as small, does not feed, and the stream **stalls** with dry ground ahead: after five breaks in amplified, 403 voxels dry that should be wet.
- **Cure:** where permanent water would write exactly the generated byte of a voxel classed finite, it also sets bit 6, which then says "permanent here, though generated as small water". The mark never guesses: where the voxel's class is missing nothing is written and the voxel parks (*as built*, Task 14). The stall went to 0 in every case. SP7c's `held` rule goes, and with it the edge where such water left no saved entry.
- Bit 6 cannot clash with "water meets lava here": the mark is only set where the generated byte has it clear. A copied marked voxel pastes as small water, as all pasted water does, and the paste clears bit 6.
- *As built* (Tasks 14 and 15): the small pump rests after 50 ticks, the small stall after 70. Permanent water that would write code 0 does not replace small water on a lake source's own place (SP7c's rule, kept).

### 7.4 Waking
When what (x, y, z) lets through changes, or a standing source there does: besides the voxel and its 6 neighbours as today, take every water voxel without bit 7 within 4 blocks (Manhattan, horizontal) on layers y and y + 1, and schedule its passable sides, leaving out lava and standing sources.
- This covers everything the rule reads. In 4,000 random worlds 74,497 offers changed, none outside the set; with 3 blocks 1,524 would be missed.
- It is scheduled where the change is written, in the stepper and in the edit hook, straight into the tick heap. The saved format already holds the heap, so nothing new is saved, and the work behind the prototype's 42 ms tick goes (82 probes instead of 2.7 million on the paste flood; its time is to be read).
- Pastes, cuts and moves schedule nothing, as today.
- *As built* (Tasks 13 and 15): `wakeSet` lives in `src/sim/localFlow.ts`. The edit hook that stood in three copies is one entry point, `FluidSim.edited(x, y, z, before, cols?)`, which takes the value replaced.
- *Changed 2026-12-23 (the water-motion batch, after SP7f):* "without bit 7" becomes "without bit 7, or holding the generated byte but for bit 7". A generated lake voxel that fills up again holds that byte while the world runs, but its saved entry is dropped, so a reload read it without bit 7 and woke more water than the uninterrupted run. The fault is SP7f's; the order before the batch has it too (saved at tick 120, DT1's world ended elsewhere). `wokenBy` (`test/harness/simScenarios.ts`) still states the old sentence, and F3 passes with it.

**The waking set since SP7e** (amended by SP7e, its spec §6.1, §6.2): it is asked for lava too, whose drop search reaches 2 blocks, and pastes, cuts and moves ask for it as clicks do. It is asked only where some fluid lies in its reach (`src/sim/wake.ts`).

### 7.5 Distances
Four rings of protos past the simulation distance (three today), already loaded at the default settings. When the simulation distance equals the render distance the outermost columns already park today, for another reason (they are not lit), and the same ones park after: 64 of 225 at distance 8. Nothing to change.

## 8. Checks that change

### 8.1 What the prototype reads, everything together
| | Bound | Today | SP7f |
|---|---|---|---|
| `R5.waterQuadsPerFace`, full / quick | 0.30 | 0.2880 / 0.2643 | **0.2952** / 0.2809 |
| `B4.landTopsBelowSea`, as defined today | 0.01 | 0.0014 | **0.0210, fails** |
| the same, without the filled hollows | 0.01 | 0.0014 | 0.0014 |
| `A5.waterfalls` | 25-100 | 41.7 | 41.7 |
| `A5.islandFalls` / `lavaFalls`, lowest group | 2 / 0.6 | 250 / 0.647 | 167 / 0.651 |
| `A1.dryShare`, lowest group | min 0.4 | 0.793 | 0.708 (default, not read today) |
| `A2.unsupported`, on the generator's own output | 0.001 | 0.00035 | 0.00002 |
| `F4.truncatedColumns`; fullest slot on quick | 0; 1,021 | 0; 222 | 0; 222 (277 on full) |
| `F4.finalBytes` against the whole region / against its window | 0 | 0 | **15** / 0 |
| `DT1.settleReference`, `settleIsolated` | 0 | 0 | 0 |
| Mesher errors, 1,800 columns | 0 | 0 | 0 |
| Water that should not exist; wrong fluid | — | 0 | 0 |

Not read on the prototype: the full tier of the caves gates, and A2's permanence gates, whose harness reference throws on water without a limit (§8.3). Also seen, without a bound: land biomes under water near shores go from 0.075 to 0.221 of that fringe.

### 8.2 Gates
| Gate | Today | In SP7f |
|---|---|---|
| `R5.waterQuadsPerFace` | max 0.30 | **unchanged**. It counts drawn rectangles per water face: the completed staircases push it to 0.302, the flat lagoons bring it back to 0.295. If the real build reads over 0.30, approval I is used and said in the Threshold log |
| `B4.landTopsBelowSea` | max 0.01 | same bound; **positions filled only by §6.6 are not counted** (approval II): the nearest corner's 2D level gives no water, and no water voxel above the floor is cave-tagged. By construction it then says nothing about the fill, so the fill gets its own part |
| **`B4.filledHollowShare`** (new) | — | the positions left out above: max at the reading × 1.15, so the lagoons cannot grow unnoticed; the largest pond and the dry share left are recorded |
| `DT1.settleReference`, `F4.finalBytes` | max 0 against a whole-region settle | max 0 against the **same 5 × 5 window** settled by the slow reference code (approval III). On DT1's windows the comparison still catches a wrong window (161 voxels) and a forgotten source (284); it can no longer show that the window is big enough, which the seam row does. DT1 gains a window that exercises §6.3, column (−11, −9) of large_biomes '42', so its harness must take a profile as well |
| `C7.waterWall` | max 3.3, not active | active on the rule itself (the whole-region reference), counting any stream with open cave air beside it that it should have entered, without reading bit 6: **max 0**, a tightening |
| **`C7.extraVoxels`** (new) | — | on the generator's own output, every profile, open air included, bit 6 aside, against the whole-region settle: water that should not exist, fuller than it should be, or the wrong fluid: **max 0** |
| **`C7.seamColumns`, `seamVoxels`, `seamFronts`** (new) | — | same comparison: columns that differ, voxels missing or weaker, cut fronts. Each reads the count over the count pinned for its group and tier, **max 1**; the pins sit in `test/thresholds.ts` under its lock, at the final build's reading × 1.15 and at least one above it. Quick and full gate, fast records. Prototype, quick (default / presets / biomes): 14 / 7 / 20 columns, 951 / 447 / 2,099 voxels, 8 / 5 / 10 fronts; full: 19 / 45 / 38, 1,574 / 5,481 / 3,833, 13 / 44 / 21 |
| `A5.springsTruncated` | max 0, by bit 6 | redefined: springs whose run leaves their 3 × 3, max 0 |
| `F1.returnMismatch`, `F3.ticksOutsideFront` | one leg each on a capped front | those legs use a long staircase inside the window (must return exactly, bit 6 aside) and a seam (must rest; recorded growth) |
| **`A2.flowClass`** (new) | — | permanent generated flow read as finite: max 0 |
| **`F1.restState`** (new) | — | on real terrain: all permanent water woken to rest first, so the seams are filled; then breaks and 250 random edits; then, at rest, against a windowless settle of the standing permanent sources: streams stopped short 0, and 0 voxels changed since generation that hold permanent water with no permanent source. A voxel under a fuller block of small water may be thinner (seen twice); it is not counted. "Comes to rest" alone would pass a stalled stream |
| `A2.unsettled`, `F3.idleUnsettledChanged` | max 0.001; max 0 | kept, though with no limit they have nothing left to read; `seamFronts` and `F1.restState` do their work |
| `F2`, `P1`, `A1`, the rest of `A2` and `A5`, `L`, `R1`, `S1` | | bounds unchanged |

### 8.3 Fixtures and harness
- The harness windows that assume 16 blocks (`settleRegion`'s tiles, the region's rings, `SPRING_FRONT_R`, the isolated tables) take the new radius from `SETTLE_RADIUS`.
- A2's permanence reference (`test/harness/permanenceRef.ts` and the settle's origins it reads) is rebuilt for the new rule: today it throws there, so four live gates are unread until then.
- The capped fixtures (`cappedSpringFront`, `cappedLakeSpill`, `staircaseWorld`) are re-posed; unit tests that pin 12, 14 and 16 are rewritten to the rule, not deleted.
- Windows and poses picked by scanning today's water (DT1's, R5's, F2's flood, DT1's rims, L15's pose, the smoke's) are re-checked; one that lost its subject is re-scanned, never for a lighter case.
- `test/unit/impactMap.test.ts:41` anchors on the `C7: {` line before the bound changes.
- *As built* (Tasks 4, 12, 17 and 18):
  - `F1.restState` is read in `fluidSim.metric.ts`, on real regions on quick (amplified) and full (four sites); fast keeps the three small fixtures. Its wake covers one ring of columns more than the interior it audits: without it a seam just outside left one voxel dry at the interior's edge.
  - `C7.extraVoxels` is gated on every tier.
  - The new fixtures are `longSpringStair` (the capped front's, inside the window), `seamStair` (the seam), `pluggedLakeSpill` and `smallVoxelDrained`.
  - Two regions grew by a ring for the classifier's 9 × 9: DT1's simulation region from 15 × 15 to 17 × 17 columns, and SP7d's `spillRederive` region from 11 × 10 to 13 × 12.
  - `SEAM_PINS` fix the counts of the gated sample. They say nothing of other seeds, and since two profiles of one origin can hold the same places the counts are not independent. Seed 4, read while building: 31 columns, 2,774 voxels, 18 fronts, at 20 distinct places; `extraVoxels` 0.

### 8.4 Risks and their tests
- *Water in an untouched world moves*: F3's idle parts, and every **permanent** generated water voxel woken on one region per group: rests, and only seams change. Waking the small water too sets lakes draining, today as well, and is not asked to rest.
- *A lost wake-up, a stall, a stream with no source*: `F1.restState`, and three small fixtures: the pump, the stall, the mixed pool.
- *The mesher throws*: meshing every column of amplified and floating_islands' caves regions, revealing.
- *A save in mid-flow*: save one tick after an edit that changes a drop search, reload, run to rest: the same entries as without the reload.
- *A low lake's rim*: the rim's rule changes terrain in only 4 of the 33 caves regions, so it gets a test of its own at the lake at 61.
- *Two seeds are a thin sample*: the seam check runs on three more seeds at the milestone, recorded.

## 9. Saved worlds

- Nothing changes in the format. An old world opens with the new water; saved voxels go on top and win (D7).
- The specs say a generator change drops the saved ticks. The code keeps them on the first open, because the page passes the stored key (`src/ui/world/worldPage.ts:3695`, `src/workers/simHandler.ts:402`).

**They are kept, on every open.** A tick only asks for a voxel to be looked at again, so an old one cannot write anything wrong; dropping them froze 8 voxels in mid-air and left an orphan stream (14 voxels in that trial) that keeping them cleared. The key test on ticks goes from `simHandler.ts:402` and from the import (`src/persist/wiworld.ts:134`); the specs' sentences and the unit test that pins the drop (`test/unit/simHandler.test.ts:2340`) change.

- A new case in the saved-world tests opens a version 10 world at a lengthened front with a stone in the new water, a dam with its receded water, a finite residue and saved ticks; checked at the open, after a touch, and at rest.
- *As built* (Tasks 1, 16 and 17). The fixture's world is seed '42', default, saved by version 10: the front at (−113, 48, 5), the stone at (−113, 40, 9), the residue at (−113, 28, 12), the dam's front at (−105, 57, −1), 12 saved ticks.
- **What an untouched open does,** traced: 53 voxels written in 146 ticks, every write coming from those 12 ticks, in two streams.
  - The orphan below the dam dries: 25 voxels, from (−105, 57, 0) at tick 5 to (−105, 42, 9) at tick 125.
  - The dammed stream runs round the dam: 28 voxels, from (−106, 59, −1) at tick 5 to (−106, 42, 9) at tick 140.
- Against the slow reference, voxels that should be wet and are dry go from 29 to 1, and no water is left without a source. The last dry one, and one thinner than it should be, lie beside the player's stone, where no tick was saved; a touch there cures them.

## 10. CI and measuring

- **Expected wall: at or under 6:00 on two cold runs, with today's 20 jobs.** Today 5:05-5:21. The rule itself is cheap (40-71 ms per region). What can cost is the wider window in the harness: each DT1 and caves region needs one more ring, and the reference settles one window per column. **Estimate:** +10 to +30 s on the caves and region jobs; the tightest is `caves-biomes-edit` (read 4:42-4:44 of 5:00). *Corrected while planning:* the prototype's slow reference reads far more (DT1's file 106 s against 11 s), enough to pass the limit on some jobs. The plan makes that reference cheaper first (Task 7) and holds two more levers (Task 18). No sample is reduced, no job is added; if the wall does not hold, the controller stops for the user.
- The spec records the measured wall at the exit.
- **The levers (Task 26a),** after the push of 2026-12-21 read 6:16 (run 50718058145: `check` 335 s, fast `rest` 323 s). No job added, no sample, test, id, tier or bound changed, no limit raised:
  - *`persist.metric.ts` split.* E6 and E7 run in `persistCopies.metric.ts`; the helpers both files share are in `test/harness/persistCases.ts`. `flushSyncP95Ms` (recorded, never gated) pooled every part's flushes; each file now records its own, its population named in the record (`flushesOf`): `.out/persist.json` E2, E3 and E5's, `.out/persistCopies.json` E6 and E7's. The figures before SP7f's Task 26a pool both.
  - *The integration files start longest first* (`FILE_COST`, from that run), and `loadRun.test.ts`' first two tests share one run of the same RD 4 load.
  - *`check`'s three shard checks and its build run at once,* in one step that waits for each by itself, prints each one's whole log and is red when any is (4.7 s for 10.8 on the laptop; 22 s in that run).
  - *The unit shards:* `decorateStage`, `regionHarness` and `surfaceScatter` move from `rest` to `heavy-c`, `impactMap` and `select` from `heavy-c` to `rest`, on `FILE_COST` re-read from that run. Projected on an EPYC 7763: `rest` 5:12 to 4:40, `heavy-c` 3:59 to 4:35, the longest of the five 4:40.
  - *`caveSavedWorld.test.ts` in the quick shard `rest`,* as a step of its own, whenever the matrix holds that shard, and in `check` otherwise: `check` reads the list the matrix is made of, and `shards.test.ts` pins that every selection runs the file exactly once (docs-only: not at all, as before). Task 26b moved it on, below.
  - *The arch scan* blanks each file once per text instead of twice: `resolution.test.ts`' repository test, 4.5 s of its 5 s limit in that run, takes 0.92 s for 1.55 s on the laptop.
- **The first exit pair missed** (2026-12-22, on 63eefb2b, both cold full passes, every job green): **6:25** (run 51141843065) and **6:01** (run 51143338472).
  - *Why.* Quick `rest` was the longest job in both, 321 s on an EPYC 9V74 and 322 s on a 7763: its metrics about 240 s, then `caveSavedWorld.test.ts` alone for 64-65 s. That 9V74 ran at a 7763's speed; the one of the push before read 255 s. The first run also waited 55 s before its jobs started, the second 30 s. `check` read 316 s in the second, on a 7763 (241-246 s on the three 9V74 draws). Two full passes of nearly the same tree had read 5:30 (51140426401) and 5:27 (51096407342).
  - *The change (Task 26b).* `caveSavedWorld.test.ts` runs in the quick shard `caves`, and `loadRun.test.ts` leaves `check` for `waterfalls-caves-slice-1`, each as the same kind of step: whenever the matrix holds its shard, after the metrics and the record's upload, and in `check` otherwise. The pin in `shards.test.ts` covers both files. No job added, no sample or limit changed.
  - *Projected on a 7763,* from the four runs: `rest` 322 to 258 s, `check` 316 to 275, `caves` 179 to 244, `waterfalls-caves-slice-1` 206 to 256 (`metrics-merge` waits for these two; 280 at most). The longest job is then fast `rest`, about 292 s, which this does not touch. The second pair, below, decided. A push that selects quick `rest` but not the caves runs both files in `check`, about 346 s on a 7763 where it was 316, so such a push can pass 6:00; the limit is read on full passes.
- **The second exit pair passed** (2026-12-22, on ac73982c, both cold full passes, every region cache deleted before each, every job green, the same 20 test jobs): **5:22** (run 51151155001) and **5:32** (run 51152406616). Each job's seconds and the CPU it drew are in the tables of §17.
- The version bump makes all 14 committed browser and Node cells stale. One milestone pass at the exit: about 3 h 10 min of machine on record, about 80 min of it with the laptop left alone, then the user's check in Firefox. **No pass at the start**, though the master asks for one: SP7d's full pass of 2026-12-18 (75228c99) read the same `src/`, and takes its place (§16).
- Frame times in a browser, never measured on the prototypes, are read there: RD 12 and 16, at `wallFront5`, a long fall and a lagoon. The same attended session closes two items the master gives SP7f: the leg run's error and warning paths (SP7d's Task 8, M-1 to M-3) and the first real reading of the quiet-sim barrier.

## 11. Approvals

- **I. `R5.waterQuadsPerFace` 0.30 → 0.35.** Given 2026-12-19: "Vale, seguimos con B y 0,35". **Held in reserve, not applied:** everything together reads 0.295.
- **II. `B4.landTopsBelowSea` stops counting the hollows this SP fills.** Given 2026-12-19 with the design. Without it the gate fails (0.021) because of water the user asked for.
- **III. The two exact gates compare against the same 5 × 5 window**, and the cuts that remain get their own gate. Without it B cannot pass (`F4.finalBytes` 15), since a few borders differ from a whole-region settle by design. Given 2026-12-19 with the design.

**Told to the user because it differs from what they had been told** (D5); the first two confirmed with the design:
- hollows on the rim of lakes stay as they are today;
- inland ponds can be far larger than 780 blocks (2,337 seen), with no limit;
- 93-97 % of dry positions filled held on chosen coasts; over whole regions it is 0-70 %;
- the map paints the new water as land;
- saved water that was still moving goes on moving when an older world opens (§9).

## 12. Review links and the user's check

- `wallFront1`-`5` and `floodedCeiling2` keep their poses, before and after. `coastFancy1`, `coastFancy2` and one inland pond. One remaining seam, untouched and touched. One big lake's rim, broken and plugged; the floating-islands break that never rests today, at (−175, 49, −180). The rim of the lake at 61. `springFall` again.
- **In Firefox, at the end:** the falls at those links; the two coast places; a rim broken and plugged; a stream cut and restored; walking and flying at RD 12 and 16; one of the user's own older worlds.
- *As built* (Task 22): the links are `SP7F_POSES` in `test/tools/uiSmoke.ts`, shot by the same `linkShots` as SP7d's. The seam is at (166, −16, 207) in cave_heavy, 704 voxels predicted; the big rim at (−806, 176, 15) in amplified. The shots wait up to 180 s for the reveals of SP7f's links, 60 s elsewhere: under the software renderer `bigRim`'s took about 110 s.
- **What the shots do not show:** `bigRim`'s show the stream and its pull-back but not the lake, which is behind the rim; `floatingBreak`'s last one, at 60 s, is not yet at rest (1,204 ticks; the break takes 2,975). The user's check in Firefox covers both.
- *As observed on production (2026-12-23; §17):*
  - `bigRim` does not show a big lake's rim. Its lake holds 599 standing voxels, so it is small water and drains (D3). The link stays as it is in `uiSmoke.ts`. The rim to use instead is default (−1408, 33, 1526), a lake of 1,924 standing voxels, seen from below with `?at=-1408,1534&y=27.5&yaw=0&pitch=34&rd=12` (the whole link is `chrome.links.bigLakeRim` in `assets/sp7f/production-check.json`). The user's check used that rim, from another pose. `assets/sp7f/water.examples.json` still calls `bigRim`'s "a lake over 1,000 voxels" and counts 2,041: it is Task 22's record, which a unit test reads, and stays as it was written.
  - `seam`: its 30 s shot shows the stream while it runs; at rest, about 7 minutes after the touch, it has dried (D2).
  - `floatingBreak` rests after 2,971 ticks. The lake at the break keeps its level, and four small lakes near it sink.
  - The other eleven links show what this section says of them.
  - Reveals are long on a real GPU too: about 110 s at `bigRim`, 134 s at the default rim.

## 13. Left to the builder

Names and file boundaries of the new helpers; the memo's data structure; how the walk caches its answers; the order of tasks inside each block of §14, except that §7.2's mixed pool comes first in the runtime's; which staircase replaces each capped fixture; the split of the harness work among CI shards.

## 14. Order of work (the plan fixes the tasks)

1. **Ready the ground, no behaviour change, pushed green:** the governance commit, the harness radius as a parameter, the new checks recorded on today's generator (so "before" figures exist; today's breaks are recorded as "not at rest" under a tick limit), a version 10 world saved as a fixture.
2. **The generator and the runtime, local until complete, one push:** the rule, the window, the edge, springs and reveal, the memo, the coast, the runtime rule, classes, waking, saves and the case of §9, gates, goldens, and the documents and pins that name the old limits or versions (§16, block 2).
3. **After the push:** links and shots, the rest of the documents, the milestone, the merge with the user's go-ahead, production, the user's check.

'SP7f' joins `STARTED_SPS` in block 2's push, not in the first commit: it activates `C7.waterWall`, which today's water cannot pass, and moving that row again would loosen a gate. This departs from the repo's note that an SP's id goes in its first commit (`test/harness/sp.ts:39`); the note is amended. `CURRENT_SP` stays 'SP7d' while SP7e has not started.

| Block | Tasks (**estimate**) |
|---|---|
| 1 | 5 |
| 2 | 15 |
| 3 | 7 |

## 15. Exit criteria

| Criterion | Checked by |
|---|---|
| `wallFront5` and `floodedCeiling2` reach their ends; both coast places filled | scripted readings; the user |
| Every gate of §8.2 within its bound; `extraVoxels`, `A2.flowClass`, `DT1`, `F4` at 0 | metrics, quick and full (full never run on the prototype) |
| All permanent water woken: at rest, only seams change; `F1.restState` 0 | metrics |
| The break that never rests today comes to rest | a fixture; the link of §12 |
| Decorate p99 under 8 ms in every caves region, or the user's word | the Node bench, extended to the heavy columns |
| Loading at RD 12 and 16 within +12 % of CPU and +20 MB of today | the load harness |
| P1 within 4 ms; no single tick above today's worst on F2's two floods | bench |
| Frames at RD 12 and 16 within G1's bounds | Chrome on the laptop, attended |
| 68 goldens equal in Node, Bun, Chrome and Firefox | G; `?selftest=1` |
| CI at or under 6:00 on two cold runs, 20 jobs | GitHub Actions |
| An older world opens with its blocks | the case of §9; the user |

## 16. Master spec amendments

Pinned in `test/arch/masterSpec.test.ts` with a completeness test reading this list, as earlier SPs do.

1. **§3.9 and §3.14, the rule** (block 2): the limits 12 and 14 and the 16 derived from them go; the 5 × 5 window, the edge rule and the coast's fill come in; risk 10's sentence, which is built from those constants, is rewritten.
2. **§4.11, the runtime** (block 2): the local rule, the kind of a generated flow, the mark, the waking set; SP7c's `held` rule goes.
3. **§6.4's rows** (block 2): the changes and new parts of §8.2.
4. **Saved ticks** (block 2): every sentence saying a generator change drops them, here and in SP7c's D27 and §8.1 and SP7d's §18.
5. **The version** (block 2): `GENERATOR_VERSION` 11 and the stage versions where the master names them.
6. **The sim's four stale comments** (block 2): SP7d left them to this SP's first touch of `src/sim/`: they still call every lake finite.
7. **SP7f's entry in §10, and §7's measured line** (block 3): the entry as built, with the start pass replaced (§10) and the outcome at the end of each "Received from" line (saved ticks are kept, not dropped, §9); §7 gains "Measured in SP7f"; SP12's pointer to `C7.waterWall` says that it is delivered.
8. **The later entries** (block 3): SP7e gets the runtime rule its lava will use; the backlog gets SP7d's option C, the border passes and the sea standing above low lakes, with what the build left open.
9. **§6.4's G1 row and §7's fill** (block 3; the session of §17): the first load with 4 workers goes from 6 to 7 s in both, the user's decision of 2026-12-22 (the Threshold log); the row names `assets/sp7f/`; the fill's T set is 953 columns at RD 12.

## 17. Exit evidence

Filled as the work lands: before and after readings, the measured CI wall, the Threshold log.

### Before (today's generator, version 10)

**The seams** (Task 3; `.out/C7.seams.<job>.json`): the generator's own output on each caves region's interior against the settle of the whole region. A cut front is a group of touching voxels where water or lava stops with open ground ahead (§8.2). With today's limit the generator is exact, so nothing differs, and every cut front comes from the limit itself, not from the window.

| Tier, job | Columns | Wrong, all kinds | Water fronts (voxels) | Lava fronts (voxels) |
|---|---|---|---|---|
| quick, default | 4,704 | 0 | 428 (1,034) | 27 (74) |
| quick, presets | 2,352 | 0 | 211 (484) | 21 (54) |
| quick, biomes | 2,352 | 0 | 274 (706) | 30 (68) |
| full, default | 9,408 | 0 | 533 (1,323) | 53 (140) |
| full, presets | 9,408 | 0 | 673 (1,716) | 107 (298) |
| full, biomes | 7,056 | 0 | 562 (1,482) | 61 (152) |

Quick's three jobs together are the 913 water fronts of §4.

**The hollows** (Task 3; `.out/B4.ponds.<job>.json`, `.out/B4.voxel.json`): no pond on any tier (`largestPond` 0), and `filledHollowCount` 0 on both profiles, quick and full. Of the positions with no 2D water level whose ground lies below 63, the share still dry after settle, cave mouths and lake rims included:

| Tier | default | presets | biomes |
|---|---|---|---|
| quick | 12,475 of 16,936 (0.737) | 2,457 of 3,608 (0.681) | 4,245 of 5,642 (0.752) |
| full | 17,407 of 23,179 (0.751) | 13,488 of 17,677 (0.763) | 21,830 of 29,063 (0.751) |

**The water at rest** (Task 4; `.out/F1.restState.json`): each site's permanent water woken, then its breaks one after another, then 250 random edits, each phase for at most 8,000 ticks after its last edit, the next starting where it stopped. Against the settle of the standing permanent sources without a distance limit, over the interior (20 × 20 columns): *short*, dry where the reference is wet; *behind small*, the same where permanent water arrives only through fuller small water; *weaker*, a thinner level. Quick reads amplified alone, with the same figures.

| Site, phase | At rest | Ticks | Updates | Reference voxels | Short | Behind small | Weaker |
|---|---|---|---|---|---|---|---|
| default, wake | yes | 594 | 147,071 | 7,702 | 1,000 | 0 | 12 |
| default, (617, −4, −31) | yes | 296 | 892 | 8,116 | 1,243 | 0 | 58 |
| default, (647, 10, −48) | yes | 265 | 717 | 8,322 | 1,319 | 0 | 58 |
| default, (399, −8, −131) | yes | 145 | 529 | 8,453 | 1,353 | 0 | 64 |
| default, edits | yes | 5,520 | 272,981 | 8,273 | 1,369 | 0 | 69 |
| amplified, wake | yes | 1,232 | 312,545 | 12,040 | 634 | 234 | 37 |
| amplified, (−594, 72, −21) | **no** | 8,000 | 996,266 | 13,315 | 1,405 | 234 | 119 |
| amplified, (−600, 54, −87) | no | 8,000 | 472,234 | 13,874 | 1,748 | 234 | 119 |
| amplified, (−531, 40, −179) | no | 8,000 | 471,952 | 14,284 | 2,019 | 234 | 119 |
| amplified, (−752, 82, −243) | no | 8,000 | 471,797 | 14,860 | 2,493 | 234 | 119 |
| amplified, (−496, 73, −221) | no | 8,000 | 471,780 | 15,000 | 2,533 | 234 | 126 |
| amplified, edits | no | 12,766 | 757,916 | 15,065 | 2,535 | 0 | 155 |
| floating_islands, wake | yes | 920 | 231,404 | 14,638 | 3,384 | 92 | 39 |
| floating_islands, (−259, 53, −199) | yes | 152 | 287 | 15,461 | 4,104 | 92 | 47 |
| floating_islands, (−175, 49, −180) | **no** | 8,000 | 1,031,664 | 16,104 | 4,414 | 0 | 132 |
| floating_islands, (−128, 84, −240) | no | 8,000 | 556,569 | 16,445 | 4,649 | 0 | 132 |
| floating_islands, (−256, −21, −158) | no | 8,000 | 556,590 | 16,774 | 4,874 | 0 | 133 |
| floating_islands, (−122, 80, −5) | no | 8,000 | 557,187 | 17,044 | 4,917 | 0 | 135 |
| floating_islands, edits | no | 12,766 | 556,857 | 17,448 | 4,927 | 0 | 91 |
| biome region, wake | yes | 422 | 103,626 | 3,754 | 622 | 0 | 26 |
| biome region, edits | yes | 4,766 | 8,306 | 3,875 | 565 | 0 | 18 |

In every phase 0 voxels hold permanent water without a source, and 0 are thinner under fuller small water. No wake changed a voxel. The two breaks in bold are the ones that never rest (§5, D3); the phases after them carry the same flicker, so "no" there says nothing of their own break.

**The small fixtures** (`.out/F1.restFixtures.json`, the same on every tier, 4,000 ticks a step): the pump is not at rest (5,995 writes). The stall rests after the pond is taken (75 ticks) and is not at rest once the plug is broken (5,964 writes): today it pumps too. The mixed pool rests in its three steps (30, 80 and 5 ticks) with 0 changed voxels holding permanent water.

**The kind of a generated flow** (`flowClass` in `.out/A2.permanence.recorded.<job>.json`, quick): flows the permanent sources give without a distance limit, and those of them the runtime reads as small: default 693 of 76,478, presets 133 of 37,793, biomes 328 of 44,994; together 1,154 of 159,265.

**The cost** (Task 5; the laptop, 2026-12-20, the generator and simulation of e746b35b; clocks before and after: 6 threads 4.0-4.1 GHz, 20 threads 2.9 GHz, AC on). The exit reads the same tools with the same workers on the same laptop.

Decorate, ms per column, 784 columns a region. *Bench* is `BENCH_HEAVY=all BENCH_ONLY=decorate.column npm run bench`; *plain Node* is the same loop on a Vite bundle (a scratch script), as a worker runs it.

| Region (quick) | Bench p50 | p99 | worst | Plain Node p50 | p99 | worst |
|---|---|---|---|---|---|---|
| '42' default (−16, −16) | 1.00 | 2.30 | 2.92 | 1.19 | 3.02 | 3.74 |
| '42' default (16, −16) | 1.03 | 2.35 | 2.95 | 1.15 | 2.78 | 3.58 |
| '42' large_biomes | 0.98 | 2.34 | 2.81 | 1.07 | 2.80 | 3.62 |
| '1' default (−16, −16) | 1.12 | 2.46 | 3.13 | 1.35 | 3.11 | 4.03 |
| '1' default (16, −16) | 1.03 | 1.91 | 2.29 | 1.17 | 2.39 | 2.81 |
| '1' large_biomes | 1.03 | 2.12 | 2.87 | 1.17 | 2.50 | 3.56 |
| archipelago | 1.02 | 2.32 | 3.41 | 1.18 | 2.98 | 4.21 |
| **amplified** | 0.88 | **3.56** | 5.00 | 0.95 | **4.67** | 6.61 |
| floating_islands | 0.95 | 2.12 | 2.49 | 1.05 | 2.69 | 3.31 |
| cave_heavy (−16, −16) | 1.00 | 2.40 | 2.89 | 1.12 | 3.14 | 3.87 |
| cave_heavy (16, −16) | 1.07 | 2.59 | 3.25 | 1.22 | 3.28 | 4.21 |
| biome region | 0.96 | 1.93 | 2.34 | 1.03 | 2.56 | 3.02 |

The bench reads p99 15-25 % lower than plain Node, with the same code (on amplified, with the same bundle too); the cause was not found (not Node's flags, the process or the young heap's size). The figures of §6.5 were read in plain Node and agree with its column. So a bench p99 above about 6 ms must be read again in plain Node before it counts as under 8.

Loading to the first fill (`node test/tools/loadCost.ts`: seed '42', default, 6 workers, median of 3 and range; the first 40 s of loads are not recorded, since the laptop's first 25 s or so of work run at a higher clock and read RD 12 at 28 s of CPU):

| RD | CPU, s | Wall, s | Store in use, MiB | Columns T / D / L / MESH |
|---|---|---|---|---|
| 12 | 37.3 (37.1-37.7) | 5.3 (5.2-5.3) | 99.2 | 825 / 705 / 593 / 489 |
| 16 | 54.1 (53.6-54.6) | 8.0 (8.0-8.0) | 158.0 | 1,293 / 1,141 / 997 / 861 |

The exit's limits are therefore 41.8 s and 119.2 MiB at RD 12, 60.6 s and 178.0 MiB at RD 16.

The longest single tick on F2's two floods (a scratch script in plain Node, median of 3 and range), over the same number of busy ticks at the exit:

| Flood | Busy ticks | Longest tick, ms | Where |
|---|---|---|---|
| paste | the first 1,202 | 9.56 (9.37-9.57) | the first tick; the next longest are 6.2-7.3 |
| breach | 67, all it has (at rest at tick 150) | 42.2 (42.2-42.8) | the 38th, 7 updates, where one connection search starts |

`sim-tick.json`'s 8.659 ms for the paste comes from the bench, which leaves out the first two busy ticks.

### The scanned windows and poses (Task 19)

Every window and pose that was found by scanning the old water, read again on SP7f's water (the generator and simulation of Task 18). All are kept; no literal moved.

| Subject | Result | Read again |
|---|---|---|
| DT1's windows, `SETTLE_WINDOWS` | kept | each holds its feature. `coast` S(19, −30): 1,389 sea and 7,037 land positions, 1 spill (27 at its scan; 1 is the least it may hold), 574 settle-made voxels in caves, 1 spring. `contact` S(1, 0): 71 contacts, 4 flowing lava. `streamOverPool` S(0, 0): 43. `SETTLE_WINDOW_GOLDEN` stays |
| R5's windows | kept | no `waterProblems`, fast and quick. `R5_COAST_FAST`: 1,542 sea, 2,137 land, 242 flowing. `R5_COAST`: 13,770, 2,158, 1,118. `R5_LAKE`: 3,413 lake positions |
| F2's floods, `WORST_FLOODS`, `F2_QUICK_FLOOD` | kept | every breach solid, beside its water and the net's air; all at rest, nothing parked, no touched column's 9 × 9 outside its region. Figures below |
| DT1's sim edits, `DT1_SIM_EDITS` | kept | every `expect` matches; 583 updates deferred at the reload (570 at its scan, and 570 again since Task 23e's fixes), 2 tick-only columns; `simDiffs` 0. Since the water-motion batch (2026-12-23): 256 and 4; `simDiffs` 0 |
| F3's lake, `SPILL_REDERIVE_REGION` | kept | 2,077 water voxels, at rest after 31 ticks with all its water woken and after 9 with one edit, 0 voxels changed |
| LR's pose, `BENCH_REVEAL_POSE` | kept | its three falls, the view and the spring of its flight, in `bench.test.ts` |
| L15's and LW's poses, `BENCH_FLOOD_POSE`, `BENCH_WATER_POSE` | kept | `bench.test.ts`; no reveal table within 12 columns of L15's eye |
| The smoke's poses, `FALL_COLUMN`, `SIM_LIVE_POSE`, `SP7A_AT` … `SP7D_AT` | kept | `uiSmoke.test.ts`; the smoke passes 639 of 640 checks, the other being `?selftest=1`, whose goldens wait for Task 21 |

**The coast window's margin** (Task 21; the controller's ruling R56 (c)): `coast` S(19, −30) holds its spill by the least margin, 1 where 1 is the least it may hold. A red there after a later change of generated water is drift of the window's feature, to be re-scanned, not a fault of the gate.

**Dated figures in the harness's comments.** The figures beside `WORST_FLOODS` and the busy times in `test/harness/simScenarios.ts`, and those beside `SETTLE_WINDOWS` in `test/harness/settleWindows.ts`, are the ones of their own scans, on the water of that time (the permanent breach's 671 updates, for one). The table above has them read again on SP7f's water. The comments stay as they are: both files are among those the Node bench's record is stamped with, so an edit there, even of a comment, would make `sim-tick.json` and the baselines stale.

**The fifth golden** (Task 21). Beside the four expected, `sp1.params` moved. It hashes `genKey('42')`, which holds `GENERATOR_VERSION`, and it moved at 8 → 9 and 9 → 10 for the same reason; nothing generated moved with it. The commit message of da2a1200 names "the stage versions" as its cause, which is wrong: `GENERATOR_VERSION` alone.

**F2 is still the worst** (on SP7f's code; *changed 2026-12-23:* not shown for the water-motion batch's, whose new order makes this flood a quarter lighter and which did not read the others again: "After SP7f: the water-motion batch", below). Updates to rest: the full paste 196.1 M in 767,311 ticks (219.3 M in 857,834 at its scan), the quick one 21.5 M in 245,136 ticks (as before), the permanent breach 1,627 in 280 ticks (671 in 187 at its scan). The dearest break known, amplified's (−752, 82, −243), takes 739,797, so no break is heavier than a paste. The paste is also still the heaviest of SP7d's scan: its next three, run again the same way, read 190.2 M (floating_islands' side breach, 211.8 M before), 178.7 M (default (−16, −16), 182.0 M) and 174.4 M (cave_heavy (−16, −16), 177.4 M), each at rest with nothing parked. The quick flood reads the same, so the fall most likely comes from the regions' generated water, not from the engine's rule for pasted water; it was not traced.

### Before the push (Task 20)

The full reading of the generator and simulation of 94cd9065 (block 2 before Task 21: `GENERATOR_VERSION` still 10, 'SP7f' not yet in `STARTED_SPS`, so the new rows are read from their records), on the laptop, 2026-12-20 23:35 to 2026-12-21 02:07, every heavy command alone. Clock check before it (23:32): AC on, 6 threads 4.10 GHz, 20 threads 2.38 GHz at 58 °C. Beside each figure, Task 5's "before" where one exists. After the `sim.tick` fix (Task 20a, a60b414d), the rows it can move were read again on 2026-12-21 between 02:59 and 03:07 (Task 20b; clock check at 02:58: AC on, 6 threads 4.10 GHz, 20 threads 2.42 GHz at 58-59 °C): the full `npm run bench` twice in a row, the decorate p99 of `decorate.column`'s columns with and without the memo, and the longest tick on F2's two floods. The load was not read again: a60b414d changes `fluidSim.ts`, `localFlow.ts` and `simAccess.ts`, none of which the load path runs (its task worker's bundle holds none of them).

**The gates.** `npm run typecheck && npm test`: 8,664 passed, 5 failed, all group A (the four goldens `sp3e.region.T.archipelago`, `sp6b.region.T.biomes`, `sp7a.region.D.water`, `sp7a.springs`, and `revealTable.test.ts`' digest of `sp7a.region.D.water`). Every metric file alone on quick and on full (the caves once per group at 2 workers; full 68 min): all green. The rows that wait for 'SP7f', read from `.out/` after every run: 8 of 8 within their bounds on quick and on full, 4 of 4 on fast. The goldens' four lines: only group A red, `goldensMerge` lists exactly the four keys above, `test/goldens.json` unchanged.

| Part | Quick | Full | Bound |
|---|---|---|---|
| `R5.waterQuadsPerFace` | 0.2809 | 0.2952 | 0.30 (approval I not used) |
| `C7.extraVoxels`; `C7.waterWall` | 0; 0 | 0; 0 | 0; 0 |
| Seams, columns / voxels / fronts: default | 14 / 951 / 8 | 19 / 1,574 / 13 | the pins |
| presets | 7 / 447 / 5 | 45 / 5,481 / 44 | |
| biomes | 20 / 2,099 / 10 | 38 / 3,833 / 21 | |
| `A2.flowClass` (flows; `flowMissing`) | 0 of 198,139 (0 / 37 / 844) | 0 of 402,033 (0 / 42 / 883) | 0 |
| `F1.restState` | 0 (amplified) | 0 (four sites) | 0 |
| `B4.filledHollowShare`; `B4.landTopsBelowSea` | 0.01994; 0.00107 | 0.01943; 0.00115 | 0.023; 0.01 |
| `DT1.settleReference`, `settleIsolated`, `F4.finalBytes` | 0 | 0 (DT1's four windows) | 0 |
| `F4.truncatedColumns`; `A5.springsTruncated` | 0; 0 of 22 | 0; 0 of 69 | 0; 0 |
| `A5.waterfalls` | 41.7 | 41.7 | 25-100 |
| Mesher, amplified's and floating_islands' caves regions revealing | 0 throws, 900 + 900 columns | the same | 0 |

**The water at rest, full** (`F1.restPhases.json` of the full run, kept in the controller's records): every phase of the four sites at rest, with 0 voxels short, behind small water, sourceless or under small water, and 0 changed off a seam. The two breaks that never rested now rest: amplified (−594, 72, −21) after 2,428 ticks and 487,328 updates (8,000 and 996,266 before), floating_islands (−175, 49, −180) after 2,975 ticks and 556,048 updates (8,000 and 1,031,664). The wakes change only seams: default 199 voxels, amplified 0, floating_islands 305, the biome region 854. One voxel reads weaker after default's edits, which `restState` does not count. The small fixtures now rest: the pump after 50 ticks and 44 writes, 5 changed voxels holding permanent water (not at rest before, 5,995 writes); the stall after 70 ticks, and with the plug broken after 40 ticks and 6 writes, 6 of them changed and permanent (5,964 writes before); the mixed pool in 15, 5 and 5 ticks, 0 changed and permanent.

**The places** (plain Node on the generator's own output): `wallFront5` runs from (−107, 62, −27) to y 46 in 81 voxels; `floodedCeiling2` from (180, 13, −144) to y −45 in 445 voxels; `coastFancy2` 0 dry of 493 low positions, none flowing at 63; `coastFancy1` 5 dry of 233, all five cave-tagged air (x 441-445, z 15), none flowing at 63. As the prototype read them.

**The cost.** Decorate, ms per column, 784 columns a region, the same tools as Task 5; *no memo* is plain Node with the memo cleared before each column. In brackets, Task 5's p99. The bench's run over the twelve regions (`BENCH_HEAVY=all`) came after `npm test`, not before it as the plan had it.

| Region (quick) | Bench p50 | p99 | worst | Plain Node p50 | p99 | worst | No memo p99 |
|---|---|---|---|---|---|---|---|
| '42' default (−16, −16) | 1.18 | 3.27 (2.30) | 9.18 | 1.30 | 3.35 (3.02) | 10.18 | 5.82 |
| '42' default (16, −16) | 1.17 | 3.47 (2.35) | 4.29 | 1.26 | 3.33 (2.78) | 4.05 | 4.64 |
| '42' large_biomes | 1.16 | 3.22 (2.34) | 4.87 | 1.27 | 3.23 (2.80) | 6.18 | 5.76 |
| '1' default (−16, −16) | 1.17 | 4.68 (2.46) | 19.00 | 1.31 | 4.48 (3.11) | 20.51 | 7.33 |
| '1' default (16, −16) | 1.25 | 2.23 (1.91) | 2.54 | 1.38 | 2.18 (2.39) | 2.54 | 3.83 |
| '1' large_biomes | 1.10 | 2.64 (2.12) | 2.91 | 1.19 | 2.68 (2.50) | 2.97 | 4.54 |
| archipelago | 1.13 | 2.89 (2.32) | 3.48 | 1.23 | 2.81 (2.98) | 3.34 | 5.13 |
| **amplified** | 1.02 | **5.98** (3.56) | 11.65 | 1.10 | **6.47** (4.67) | 13.60 | 10.39 |
| floating_islands | 1.09 | 2.73 (2.12) | 8.24 | 1.24 | 3.33 (2.69) | 10.50 | 4.45 |
| cave_heavy (−16, −16) | 1.26 | 3.37 (2.40) | 16.90 | 1.43 | 3.90 (3.14) | 21.24 | 6.50 |
| cave_heavy (16, −16) | 1.26 | 3.90 (2.59) | 4.69 | 1.41 | 4.37 (3.28) | 5.18 | 5.87 |
| biome region | 1.08 | 2.41 (1.93) | 7.21 | 1.20 | 2.77 (2.56) | 8.61 | 4.15 |

Every region is under 8 ms at p99 in both columns (R16), with the memo; without it amplified reads 10.39. `decorate.column` (the default columns, a warm memo): p99 1.66 and 2.35 ms on two runs; on a60b414d 1.78 and 1.73 in the two full benches. The same 292 columns in plain Node, median of three: p99 2.04 ms (2.03-3.03) with the memo and **3.44 ms (3.39-3.44) without it**, worst column 3.71: the default columns hold under 8 ms without the memo too. T: `terrain.real` p50 9.91 / p99 15.17 ms (bounds 13 / 20), `terrain.islands` 11.09 / 18.65 (14.5 / 26.5); over every column of floating_islands' quick region in plain Node, p99 27.1 ms and worst 58.9 at (−21, 0), against 22.5 and 32.1 on e76cbb7b's code. That p99 is above the 26.5 ms the gated row uses, while the gated row itself reads 18.65 (19.27 and 18.53 on a60b414d) and passes: the plain-Node figure is not a gate, and goes to the user as information (R29, R57).

| Reading | Before (Task 5) | Now | Limit |
|---|---|---|---|
| Load RD 12: CPU, s; wall, s; store, MiB | 37.3; 5.3; 99.2 | 41.1 (41.1-41.5); 5.8; 114.5 | 41.8; —; 119.2 |
| Load RD 16 | 54.1; 8.0; 158.0 | 59.0 (58.8-59.7); 8.7; 176.3 | 60.6; —; 178.0 |
| Columns at the first fill, T / D / L / MESH, RD 12; RD 16 | 825 / 705 / 593 / 489; 1,293 / 1,141 / 997 / 861 | 953 / 705 / 593 / 489; 1,453 / 1,141 / 997 / 861 | — |
| `sim.tick`, bench, p50 / p95 / p99, ms | 0.573 / 1.19 / 1.84 (e76cbb7b, read again now) | a60b414d, two full benches: 0.648 / 1.193 / 1.665 and 0.640 / 1.174 / 1.676 (94cd9065, three runs: 0.751-0.755 / 1.42-1.46 / 1.75-1.80) | p95 4 |
| `sim.tick`'s kernel ratio in `npm run bench` | within 1.3 × baseline | a60b414d: 1,017,869 and 1,005,615, 1.14 × and 1.13 × 891,605: **passes**, and every other gate of both runs with it (94cd9065: 1,178,075, 1.32 ×, failed) | 1.3 × (a p50 of about 0.737 ms) |
| `sim.classify`, p50 / p95 / p99, ms; class cache p95 / max, bytes | 3.97 / 13.47 / 17.08; 368,640 / 516,096 (e76cbb7b) | a60b414d: 3.99 / 11.59 / 14.22 and 3.92 / 10.96 / 13.27 (94cd9065: 3.93 / 11.41 / 14.24); 221,184 / 294,912 | recorded |
| Longest tick, paste, the first 1,202 busy ticks | 9.56 (9.37-9.57) | a60b414d: 9.47 (9.41-9.69) (94cd9065: 9.43 (9.24-10.10)) | 9.56 |
| Longest tick, breach, the first 67 busy ticks | 42.2 (42.2-42.8) | a60b414d: 13.89 (13.51-13.90) (94cd9065: 13.90 (13.67-13.94)) | 42.2 |
| The breach to rest | 67 busy ticks, at rest at tick 150 | 76 busy ticks, 1,627 updates, at rest at tick 255; longest 13.94 | — |

Loading holds one more ring of T, as §6.2 asks: +10.2 % CPU and +15.3 MiB at RD 12, +9.1 % and +18.3 MiB at RD 16, all within the limits. `sim.tick` is within P1's 4 ms. On 94cd9065 its median was 32 % above SP7d's recorded baseline, so the full bench's regression gate failed on that row by 1.6 % (the gate holds a p50 of about 0.737 ms: 1.3 × 891,605 at the calibration's 0.636 ns); e76cbb7b's code, read the same night, sat on the baseline (0.573 ms). Task 20a (a60b414d: the engine reads a voxel's start value from the world, an offer reads each giver once, `simAccess` reads its imports through top-level aliases; no write changed) brought the median to 0.640-0.648 ms, 1.13-1.14 × the baseline: two full `npm run bench` in a row now pass every gate, with no baseline or bound touched. The paste's and the breach's longest ticks read as before, over the same updates (295,547 and 1,347). 300 voxels parked for a missing class delay no other water (`fluidSim.test.ts`, R47; 19 ms).

Not read here: the GPU cells and the frames (Task 23), and the smoke (Task 19 ran it: 639 of 640).

### The attended session (Task 23)

2026-12-22, 14:18 to 16:07, on 4606d2d9 (block 2 pushed, `GENERATOR_VERSION` 11, plus the fixes after it), the laptop left alone by the user, one run at a time. Before each run: AC on, PRIME on-demand, the session unlocked, eDP-1 primary at 240 Hz, the clock check (6 threads 4.10 GHz at 5 s, 3.10-4.10 at 14 s; 20 threads a mean of 2.35-2.42 GHz at 55-64 °C, once 2.83 at 70), a 1-minute load of at most 1.0 (0.86-0.99) and at least 11,950 MB of free memory. Chrome 158.0.8127.107 on the Iris Xe, native Wayland, a fresh profile, a cold shader cache, fullscreen 1920 × 1080; the pacing probe read 4.200 ms in every run kept.

**History, in part.** The two bench cells, `sim-tick.json` and `test/baselines.json` were recorded again the same evening (The second session, below). What this subsection reads from them is the first session's, in those files as 4a5cf1a2 holds them; its leg and link files are the current ones, and its flight and enter files were until the water-motion batch recorded them again ("After SP7f", below).

**A run refused.** The first `bench` (14:21) opened its window on the external display: the tool read a display interval of 7.000 ms, not 4.165 ± 0.05, refused and wrote nothing. It was run again at 15:45, after the Node passes, and that run is the cell.

**The load during the runs.** It was at most 1.0 at each start and rose above 1 during every cell's run, as in SP7d's session. The tool warned (over 2) on five: `bench` 2.50, w4 2.38, enter 5.57, legs 2.92 and `wallFront5` at RD 16 2.52.

**G1 and G2** (`g1.metric.ts`, 14 of 14 with the first load's new limit; the bench cells of 4a5cf1a2):

| Part | SP7d | SP7f | Limit |
|---|---|---|---|
| Static flight: p95, ms; draw calls; main p95, ms | 4.165; 18; 1.33 | 4.165; 18; 1.295 | 16.7; 100; 6 |
| Streaming: p95; over 33 ms; draw calls; main p95; GPU, MB | 4.165; 0; 16; 2.805; 140.9 | 4.165; 0; 16; 2.795; 138.8 | 16.7; 0; 100; 6; 150 |
| First load with 4 workers, ms | 5,498.1 | **6,349.5** | 7,000 (6,000 until this session) |
| Live: p95; over 33; GPU | 4.165; 0; 117.6 | 4.165; 0; 117.0 | 16.7; 0; 150 |
| Caves: p95; over 33; main p95; culling mean and max, ms | 4.165; 0; 1.485; 0.019, 0.55 | 4.165; 0; 1.515; 0.021, 0.55 | 16.7; 0; 6; 1.0, 1.5 |
| X-ray: p95; over 33; main p95; GPU; draw calls; toggle, ms | 4.165; 0; 1.79; 131.0; 8; 4.165 | 4.165; 0; 1.94; 130.9; 8; 4.165 | 16.7; 0; 6; 150; 100; 33 |
| X-ray by biome: p95; over 33; colour toggle | 4.165; 0; 4.165 | 4.165; 0; 4.165 | 16.7; 0; 33 |
| Water: Fancy's GPU, ms; Fancy p95; tier toggle; under water p95 | 0.239; 4.165; 4.165; 4.165 | 0.641; 4.165; 4.165; 4.165 | 1.2; 16.7; 33; 16.7 |
| Reveal: p95; over 33; main p95; GPU | 4.165; 0; 2.86; 121.9 | 4.165; 0; 2.785; 121.6 | 16.7; 0; 6; 150 |
| Flood: p95; over 33; main p95; tick p95; edit → visible p95 | 4.165; 0; 1.91; 1.34; 18.7 | 4.165; 0; 1.905; 1.65; 10.2 | 16.7; 0; 6; 4; 50 |
| Enter: saved against unsaved | 1.045 | 1.018 | 1.10 |

**Fancy water costs more on the GPU than in any earlier cell:** 0.641 ms against SP7d's 0.239 (limit 1.2), and 0.742 ms in the 4-worker run, where SP7d's reading was not usable (−0.043). SP7c's read 0.306 ms and, with 4 workers, 0.117; the highest before were SP7a's, 0.486 and 0.497. No cause was looked for.

G2: edit → visible p95 29.2 ms (50); flush 0 more long frames (1), p95 + 0 ms (4.17), edit → visible − 1.32 ms (8.33), 21.2 ms (50), reply 2.46 ms (5); paste 0 and 0 long frames (0), p95 + 0 (4.17), the house 153.7 ms (500), the largest 426.5 ms (2,000), a ghost slice 1.70 ms (4).

**The first load's limit.** With 4 workers it read 6,349.5 ms against 6,000, and two short runs the same day, for diagnosis, 6,053.7 and 6,103.1; the user raised the limit to 7,000 (Threshold log, 2026-12-22, with the likely cause). A third short run was made before those two and its reading was lost: a slip in the controller's script wrote over its file. The cell's own load holds a long task of 155 ms on the main thread, where SP7d's holds one of 62 and the two short runs 56 and 59, so part of the 250-300 ms between the cell and the short runs may be that. The cause of the rest stays an inference. With the default 6 workers it reads 4,447.9 ms (SP7d 4,103.3), above master §7's 4 s for them, which no gate holds.

**Enter.** Six pairs, the first discarded; the five kept ratios 0.995-1.133, median 1.018; medians 5,314 ms unsaved and 5,410 ms saved; a new world from the start screen 4,679 ms. Its 13 console lines are Chrome's blocked `beforeunload` panels, as before.

**The links** (2,400 frames each, snapped as G1's): p95 4.200 ms and no frame over 33 ms in the six runs. JS heap, main thread only, RD 12 / 16: `wallFront5` 221.1 / 390.7 MiB, `floodedCeiling2` 176.1 / 299.1, `inlandPond` 178.5 / 306.6.

**The legs alone.** L0-L6, LW, LR and L15 read in band at once. L7-L14 read out of band, was run again by the tool and read out again, so the tool asked for the whole script, which the repeated `bench` is:

| L7-L14 | SP7d's band | First run | Second run | Whole script | New band |
|---|---|---|---|---|---|
| `mediumLiveGpuMB` | 116.453-117.553 | 117.609 | 117.628 | 117.040 | 117.040-118.217 |
| `xrayGpuMB` | 130.682-131.043 | 131.091 | 131.112 | 130.939 | 130.939-131.286 |
| `xrayMainP95` | 1.659-1.861 | 1.785 | 1.895 | 1.940 | 1.631-2.159 |
| `xrayToggleMaxMs` | 4.164-4.165 | 4.165 | 8.330 | 4.165 | unchanged |

The whole script reads inside the old memory and frame bands, and outside the old one of `xrayMainP95` (1.94 against 1.861; its gate is 6). The unit's band is derived again from these cells by SP7d's rule (Threshold log). The frame parts keep theirs: one skipped frame in one run is what the second run is for. The first run also holds one frame of 154.1 ms on L11, with 1.2 ms of main thread; no band covers it.

This was the leg run's first real second run and escalation. The quiet-sim barrier waited 0 s in every unit; only L15's page saw a `ticked` post at all, its first at 5.21 s, so on the others the barrier had nothing to wait for.

**Long frames in the w4 run, recorded and not gated.** `live.frames.over33` is 1: a frame of 162.4 ms on leg L7. It is not alone: L11 154.1 ms, L12 158.3 and 62.5, L14 162.4 and L15 149.9 (`floodOver33` 1), besides L0's first hover frame (70.8), which every run has. In all of them the main thread took 0.5-2.6 ms, the idle-main frames of SP7c's rulings R67, but the frame before L12's 158.3 ms one held the main thread for 160.1 ms. SP7d's w4 run had only L0's; SP7c's had one of the same kind, on L14: 166.6 ms with 1.0 ms of main thread, the frame before it 165.0 ms. So the kind is older than SP7f, and the number of them is new. The default run, which the gates read, has none but L0's (54.1 ms). The cause was not looked for; it is in the backlog.

**Memory** (R60: the full shots run no longer fits in 6 GB). The RD 12 cell while streaming, against SP7d's: JS heap 363.7 MB (369.2), shared memory 131.8 MB (118.8), GPU 138.8 MB (140.9). The 13.0 MB more of shared memory are the wider ring of T, as Task 20 read (+15.3 MiB in the store). Nothing else grew, so this cell shows no growth in the page that would explain the shots run.

**Node.** `npm run bench:record` (15:22), then three `npm run bench` in a row (15:28, 15:33, 15:39), all green. `sim.tick` was recorded at p50 0.664, p95 1.206, p99 1.701 ms, a ratio of 1,042,414: × 1.169 of the old baseline (891,605). Before it was re-recorded, two filtered runs the same day on the same code (`SIM_BENCH_ONLY=1`, which measure five rows and gate nothing) read `sim.tick` at × 1.174 and × 1.190 of the old baseline (R69), inside the 1.3 limit. No full bench ran against the old baseline on this code, and `bench:record` does not compare with it. What shows that the new baseline hides no regression is the comparison of the two files: every row's ratio is × 0.982-1.169 of its old one, `sim.tick` the highest, so none is over 1.3. The three passes read p50 0.657-0.664, p95 1.210-1.214, p99 1.655-1.666 ms (P1: p95 at most 4).

### The second session (Task 25c)

2026-12-22, 18:26 to 19:15, on 49ab21b0. Task 25a changed `src/sim/` after the first session's cells, which left L7-L14 and L15 stale in both bench cells, and the Node bench's record with them (`sim-tick.json`, `test/baselines.json`). L0-L6, LW and LR were not stale, but a gated cell is one run of the whole script, so all of both cells is new. The flight, enter, leg and link files stay the first session's: the flight and enter cells are not stale, and the leg and link files are gated by nothing.

The conditions were the first session's: before each run AC on, PRIME on-demand, the session unlocked, eDP-1 primary at 240 Hz, the clock check (6 threads 4.10 GHz at 5 s, 3.11-4.10 at 14 s; 20 threads a mean of 2.36-2.41 GHz at 52-61 °C), a 1-minute load of at most 1.0 (0.87-0.97) and at least 11,626 MB of free memory. The same Chrome, window and cold shader cache; the pacing probe read 4.200 ms in both runs, and none was refused. The load rose above 1 during both again, and the tool warned (over 2) on both: `bench` 2.44, w4 2.39.

**G1 and G2**, every part the two cells feed, beside the first session's; the static flight and enter are above:

| Part | First session | Second session | Limit |
|---|---|---|---|
| Streaming: p95, ms; over 33 ms; draw calls; main p95, ms; GPU, MB | 4.165; 0; 16; 2.795; 138.8 | 4.165; 0; 16; 2.780; 138.8 | 16.7; 0; 100; 6; 150 |
| First load with 4 workers, ms | 6,349.5 | **6,114.2** | 7,000 |
| Live: p95; over 33; GPU | 4.165; 0; 117.0 | 4.165; 0; 117.6 | 16.7; 0; 150 |
| Caves: p95; over 33; main p95; culling mean and max, ms | 4.165; 0; 1.515; 0.021, 0.55 | 4.165; 0; 1.490; 0.021, 0.55 | 16.7; 0; 6; 1.0, 1.5 |
| X-ray: p95; over 33; main p95; GPU; draw calls; toggle, ms | 4.165; 0; 1.940; 130.9; 8; 4.165 | 4.165; 0; 1.930; 131.1; 8; 4.165 | 16.7; 0; 6; 150; 100; 33 |
| X-ray by biome: p95; over 33; colour toggle | 4.165; 0; 4.165 | 4.165; 0; 4.165 | 16.7; 0; 33 |
| Water: Fancy's GPU, ms; Fancy p95; tier toggle; under water p95 | 0.641; 4.165; 4.165; 4.165 | 0.296; 4.165; 4.165; 4.165 | 1.2; 16.7; 33; 16.7 |
| Reveal: p95; over 33; main p95; GPU | 4.165; 0; 2.785; 121.6 | 4.165; 0; 2.735; 121.6 | 16.7; 0; 6; 150 |
| Flood: p95; over 33; main p95; tick p95; edit → visible p95 | 4.165; 0; 1.905; 1.650; 10.2 | 4.165; 0; 1.890; 1.475; 10.0 | 16.7; 0; 6; 4; 50 |
| G2, edit → visible p95, ms | 29.2 | 25.2 | 50 |
| G2, flush: long frames added; p95 added; edit → visible added; edit → visible; reply, ms | 0; 0; −1.32; 21.2; 2.46 | 0; 0; −0.27; 21.1; 2.20 | 1; 4.17; 8.33; 50; 5 |
| G2, paste: long frames, paste and sweep; p95 added; the house; the largest; a ghost slice, ms | 0, 0; 0; 153.7; 426.5; 1.70 | 0, 0; 0; 155.3; 426.2; 2.21 | 0, 0; 4.17; 500; 2,000; 4 |

**The first load.** With 4 workers 6,114.2 ms, with the default 6 workers 4,512.5 ms (6,349.5 and 4,447.9 in the first session). The user's limit of 7,000 ms is unchanged, and still needed: this reading too is over the 6,000 before it. It is close to the first session's two short runs (6,053.7 and 6,103.1), and its longest main-thread task is 55 ms, not 155.

**Fancy water** costs 0.296 ms more than Fast on the GPU, and 0.302 with 4 workers, against the first session's 0.641 and 0.742. Fancy itself did not get cheaper (GPU p50 2.80 ms in each run, against 2.79 and 2.92): most of the difference is that Fast read higher (2.50 in both runs, against 2.15 and 2.18). No cause was looked for.

**Long frames in the w4 run.** Two, both on L0, the hover: one of 149.9 ms, with 1.5 ms of main thread and 1.0 in the frame before it, and the first hover frame every run has (50.0 ms). L7-L15 have none, where the first session's run had six on five of those legs. So the kind comes and goes on this machine, and the cause is still unknown (the backlog; since 2026-12-26 it holds a probable one, the laptop's drive waking). The default run, which the gates read, has only L0's first hover frame (50.0 ms).

**The sentinel band of L7-L14** was derived from the first session's cells, the whole script's among them. The new default cell reads inside it, as every other unit's part does inside its own, so no band moves.

**Memory.** The RD 12 cell while streaming: JS heap 355.5 MB, shared memory 130.8, GPU 138.8 (363.7, 131.8 and 138.8 in the first session).

**Node.** `npm run bench:record` (18:54), then three full `npm run bench` in a row (19:00, 19:06, 19:12), all green. `sim.tick` was recorded at p50 0.667, p95 1.207, p99 1.695 ms, a ratio of 1,047,408: × 1.175 of the OLD baseline, `origin/main`'s (891,605; limit 1.3). The three passes read p50 0.658-0.665, p95 1.206-1.217, p99 1.656-1.717 ms, and ratios × 1.160-1.170 of the old baseline. That comparison is arithmetic on the two files, not a gate's verdict: the three passes were gated against the new baseline, `bench:record` compares with none, and no full bench ran against the old one on this code. By the same arithmetic every row of the new baseline is × 0.946-1.175 of `origin/main`'s ratio, `sim.tick` the highest, so none is over 1.3.

### CI's exit pair (Task 26)

The second cold full pair, on ac73982c (§10 has the first, which missed, and what moved between them). Walls from the run's creation to its last update: **5:22** and **5:32**. Seconds of each job, with the CPU it drew (*not read*: the script found no CPU line in that job's log):

| Job | 51151155001 | CPU | 51152406616 | CPU |
|---|---|---|---|---|
| `metrics-quick (region-params)` | 284 | EPYC 7763 | 226 | EPYC 9V74 |
| `metrics-fast (caves-clipboard-dt1)` | 259 | EPYC 7763 | 281 | Xeon Platinum 8370C |
| `check` | 266 | EPYC 9V74 | 278 | EPYC 7763 |
| `metrics-fast (terrain-surface)` | 263 | EPYC 9V74 | 274 | EPYC 7763 |
| `metrics-quick (caves-presets-params)` | 218 | EPYC 9V74 | 274 | EPYC 9V74 |
| `unit (heavy-a)` | 266 | EPYC 7763 | 175 | Xeon 6975P-C |
| `metrics-quick (terrain-surface-large-slice-1)` | 242 | EPYC 9V74 | 256 | EPYC 7763 |
| `metrics-quick (rest)` | 151 | EPYC 9V45 | 254 | EPYC 7763 |
| `metrics-quick (caves-biomes-edit)` | 225 | not read | 246 | Xeon Platinum 8370C |
| `metrics-fast (rest)` | 241 | not read | 171 | EPYC 9V45 |
| `unit (rest)` | 155 | Xeon 6973P-C | 239 | EPYC 9V74 |
| `unit (heavy-c)` | 220 | not read | 225 | not read |
| `metrics-quick (persist-render)` | 224 | EPYC 9V74 | 223 | EPYC 9V74 |
| `metrics-quick (terrain-surface-default)` | 209 | EPYC 9V74 | 213 | EPYC 9V74 |
| `metrics-quick (terrain-surface-large-slice-0)` | 211 | not read | 133 | EPYC 9V45 |
| `metrics-quick (waterfalls-light-slice-0)` | 199 | EPYC 9V74 | 180 | Xeon 6975P-C |
| `unit (heavy-b)` | 197 | EPYC 9V74 | 175 | Xeon 6975P-C |
| `metrics-quick (waterfalls-caves-slice-1)` | 149 | EPYC 9V45 | 193 | EPYC 9V74 |
| `metrics-quick (caves)` | 169 | Xeon 6975P-C | 174 | Xeon 6975P-C |
| `unit (liveness)` | 155 | EPYC 9V45 | 159 | EPYC 9V45 |
| `changes` | 13 | EPYC 9V74 | 15 | Xeon 6975P-C |
| `metrics-merge` | 11 | Xeon 6973P-C | 13 | EPYC 9V74 |
| `ci-ok` | 3 | not read | 3 | EPYC 9V74 |

The jobs started 28 and 39 s after the run. No quick `rest` job passed 254 s, where it read 321 and 322 before; `check` read 278 s on an EPYC 7763, 275 projected. Fast `rest` read 241 and 171 s, and neither reading is known to be a 7763's, so its projected 292 s there is still open.

### The full pass (Task 25)

On eca38623 (its only difference from ac73982c, CI's second exit pair, is this document), the laptop, 2026-12-22 23:00 to 2026-12-23 00:44, one command at a time. Clock check before it: AC on, 6 threads 4.10 GHz, 20 threads 2.49 (P) and 2.20 (E) GHz at 62-63 °C. All 36 lines exit 0 and the tree stayed clean: typecheck; `npm test` (8,761 passed, 24 skipped, 1 expected fail); a full regeneration of the goldens, the file unchanged; the full caves metrics in their three groups and the 23 other metric files; three more seeds; Bun; the smoke. Chrome's cells were current (`staleCells` empty), so none was measured again.

**The water at rest.** Every phase of the four sites comes to rest, `restState` 0, nothing changed off a seam. The wakes change 242, 0, 305 and 844 voxels (default, amplified, floating_islands, the biome region); 199, 0, 305 and 854 on 94cd9065, before the later fixes of the simulation. floating_islands' (−175, 49, −180) rests after 2,965 ticks and 556,866 updates, amplified's (−594, 72, −21) after 2,428 and 491,339.

**Three seeds no bound was set on** (`METRICS_SEAM_SEEDS=4,5,6`, recorded, not gated; 2,352 / 2,352 / 1,568 columns a seed for default / presets / biomes). No voxel too many, too full or of the wrong fluid on any. The cuts that remain:

| Seed | Wrong columns | Missing voxels | Weaker | Water fronts | Bit 6 alone |
|---|---|---|---|---|---|
| 4 | 31 / 18 / 21 | 2,762 / 327 / 4,146 | 12 / 8 / 33 | 18 / 12 / 10 | 0 / 0 / 0 |
| 5 | 12 / 29 / 12 | 1,186 / 4,710 / 1,112 | 0 / 30 / 0 | 10 / 12 / 10 | 0 / 0 / 0 |
| 6 | 10 / 2 / 14 | 1,046 / 108 / 968 | 2 / 0 / 15 | 5 / 2 / 7 | 189 / 7 / 95 |

*Bit 6 alone* counts voxels with the right fluid at the right level whose "water meets lava here" mark (§6.1) differs from the whole region's settle. It makes no column wrong and nothing gates it; the gated full sample holds 17, in the biome region.

**F2's longest tick is not comparable here.** The metric reads 10.72 ms over the paste's whole drain, 758,067 busy ticks inside the test runner; the criterion's limit was read, and is met, over the first 1,202 in plain Node.

**An undo is slower than in SP7d**, seen after the second session by comparing the two SPs' committed Chrome cells (Iris Xe, 6 workers; one session each, not an A/B run). No gate reads it. Undoing a paste over nine columns takes 188-204 ms against 102-108, over 22 columns 276-292 against 186-196; the pastes did not move. Undoing a terrain Apply takes 1,687 ms near the camera and 4,725 in full, against 1,092 and 3,846. The paste's likely cause, not profiled, is the wake each undone edit asks for (§7.4). (It was, and SP7e's rule of waking only near fluid brought both times back to SP7d's: its spec §24.6.)

### The merge and production (Task 27)

2026-12-23. The record is `assets/sp7f/production-check.json`, its shots are in `assets/sp7f/production/`.

- **The merge.** The user's go-ahead: "Sí, guarda los mundos de prueba y fusiona". `main` went from 9461e03b to 16acc9fe by fast-forward, no merge commit, no force push.
- **`main`'s CI:** run 51253092598, 23 jobs green, **5:22** created → updated. The longest jobs: fast `rest` 4:47, quick `caves-presets-params` and `terrain-surface-default` 4:37 each, all three on an EPYC 7763. So fast `rest` reads 287 s on a 7763, where the exit pair left the projected 292 open.
- **The build.** Production serves `index-CVNvyp8c.js`, the same as a local build of `main`: `index.html` and 59 of 59 files equal.
- **Chrome** (the agent's own, headful, on production; the clock check healthy before each run; page and console errors 0). 20 of 21 steps passed; `bigRim` failed and is left failed. Before any edit, every link's box equals `main`'s generator voxel for voxel.

| Link | Reading |
|---|---|
| `wallFront1`-`5` | each front reaches its end; `wallFront5` runs 81 voxels, to y 46 |
| `floodedCeiling2` | 445 voxels, to y −45 |
| `coastFancy1`, `coastFancy2`, `inlandPond` | dry positions below y 63: 5 of 233, 0 of 493, 9 of 297; the 5 and the 9 are cave air, which D5 leaves dry |
| `seam` | untouched it stops; touched, 1,209 voxels newly wet, to y −50, none cut in mid-air; at rest after 8,466 ticks, about 7 minutes, with 395 of the front's 396 water voxels lower than before: the stream has dried |
| `bigRim` | **failed**: its lake is small water and drains (below) |
| the rim at default (−1408, 33, 1526), not one of the 14 links | open until the water rests: 0 of the lake's 1,924 standing voxels lowered, 804 newly wet; plugged: 0 voxels changed |
| `floatingBreak` | at rest after 2,971 ticks; 0 of the 8,083 voxels of the lake at the break lowered; up to 3,462 updates deferred on the way |
| `lowLakeRim` | as generated, nothing moves |
| `springFall` | cut and let out again: 0 of the lake's 65,935 standing voxels lowered; the stone taken out: 0 voxels differ from before the cut |
| `?selftest=1` | 68/68; "IndexedDB contract: 10/10 passed" |

- **What the production check showed to be wrong in this document:** three things, all in its text and none a fault of the simulation. They are marked *As observed on production* in §5 (D2, D3) and §12.
  - *`bigRim`'s lake is not a big lake.* Its 2,041 voxels are 599 standing ones and 1,442 of the falls and streams that leave it. The rule counts standing water only (SP7d's limit of 1,000), so the lake is small water. Plugged at 30 s, 64 standing voxels stay lower; open to rest, 136 of 599, and a second plug brings nothing back. The simulation in Node, on the same region, drains it the same way.
  - *D3 holds for lakes that are permanent.* In Node the nine rims of other lakes in Task 22's scan, the table's among them, were each broken and plugged. Broken: no permanent standing water sinks at any. Plugged: none sinks at eight; the ninth, default (616, −1, −31), was not classified.
  - *Small lakes near a break sink too.* `floatingBreak`: 757 standing voxels, in four lakes (192 of 422, 340 of 365, 212 of 212, 12 of 53) and one single voxel. `seam`: 229, in three (159 of 359, 61 of 80, 9 of 10). The check read this from the boxes and inferred "small" from the size; the review then read the rule's inputs from `main`'s generator, in a scratch script and not with the simulation's own classifier, and all of them are small water.
- **Old worlds** (§9), three saved on production by version 10 before the merge and opened on version 11. All three show the "older generator" badge and the notice, keep every player block, and are stored again at version 11.
  - *A, at rest* (`wallFront5`, a stone ahead of the front and a dam): nothing moves; 0 voxels differ from version 11's terrain with its 12 saved entries on top.
  - *B, draining* (a small cave's pond, 1,158 saved ticks): the ticks go on and it comes to rest.
  - *C, two small stone rooms in `inlandPond`'s hollow, dry in version 10:* they open full of water, 10 of 10 air voxels, with 88 of 88 blocks in place, and nothing moves. That water is permanent. The bucket's take is refused. A stone replaces the water, and when the stone is broken the water comes back; a broken wall block fills with water. By hand, such a room is only emptied by filling it with blocks.

### The user's check (Task 27)

In the user's own Firefox (161.0) on production, 2026-12-23, by hand (§12). Production served the build of 16acc9fe. The user's words, verbatim; "[Image #1]" is their capture, `assets/sp7f/production/firefox-floating-break-running.png` (256 colours, full resolution):

> 1, 2 y 3 todo bien. En el 4 hay que vigilar las caídas de lagos/cascadas cercanas porque se empiezan a calcular muchos movimientos (+3000 deferred) y cuando se mueven las corrientes a veces hay bugs de iluminación del agua [Image #1]. Para el backlog. Al final, el agua se queda quieta y funciona correctamente.
>
> El resto de puntos ha ido bien.

A few minutes later they added, about the lighting of point 4:

> la claridad vs oscuridad del agua se nota sobre todo cuando hay muchos movimientos de corrientes y se notan saltos en la iluminación, donde parece pasar del mínimo al máximo, para que lo tengas en cuenta cuando lo reproduzcas

What they were asked, point by point, and what they answered (the "resto de puntos" is read as points 5 to 8):

| | Asked | Answer |
|---|---|---|
| 1 | the falls: `wallFront1`, `wallFront2`, `wallFront5` | "todo bien" |
| 2 | the coast and a lagoon: `coastFancy1`, `coastFancy2`, `inlandPond` | "todo bien" |
| 3 | the rim of a big lake, default (−1408, 33, 1526), 1,924 standing voxels, not `bigRim`'s: break it, wait about half a minute, plug it with stone; the lake should stay full | "todo bien" |
| 4 | the floating-islands break, (−175, 49, −180), followed until it rests; they were told that some small lakes nearby sink | it comes to rest and works; the finding, below |
| 5 | a fall cut with a stone and restored, at `springFall`'s outlet (−653, 105, −113) | went well |
| 6 | walking and flying at RD 12 and 16 | went well |
| 7 | one of their own older worlds, exported first | went well |
| 8 | `?selftest=1` | went well; the JSON they pasted reads 68 of 68 goldens equal and IndexedDB 10/10 |

- **The links of points 3, 4 and 5** were aimed at the block to click. Their poses were computed on `main`'s generated voxels, and the controller did not open them first.
- **Not known,** because the words do not say: which older world they opened and what it holds, how long they walked and flew, how long the break took to rest in Firefox. `floodedCeiling2`, the seam and the lake at 61 were not among the points; the Chrome check reads them.
- **The capture's figures,** one moment of point 4 with the water still moving, at RD 12 with 6 workers on the RegionMesh renderer: 145 fps, frame p50 7.0 ms and p95 8.0; "sim 20.0 TPS · tick p95 3.4 ms · 256 upd · +3268 deferred".

**The finding.** Two things, both while the water still moves:
- *Thousands of updates wait.* A tick makes at most 256 (`SIM_MAX_UPDATES`), and the rest is deferred to later ticks: the flood takes longer, and the ticks keep their pace. Chrome read the same at this break: +3025 at 60 s, 3,462 at most.
- *The water's colour jumps between light and dark blue,* which the user saw as lighting. By their second message it seems to go from the least light to the most, mostly while many streams move. The capture is one still frame, so it cannot show a jump; it shows pale blue slabs among dark falls, and that these are the same fault is inferred. The cause was not looked for in this check; the one found afterwards was entered in `docs/backlog.md` ("Moving water jumps between its lightest and its darkest blue"), and that entry left it with the water-motion batch ("After SP7f: the water-motion batch", below), which leaves a smaller one there.

**The verdict:** the check passed with one finding, and nothing is fixed in SP7f. By the user's word ("Para el backlog") the finding goes to `docs/backlog.md`. `GENERATOR_VERSION` stays 11. With this check, SP7f is complete ("docs: SP7f complete").

### The exit criteria (§15)

One row per criterion. The user's check, Firefox and one of the user's own worlds were read in Task 27; no row is pending.

| Criterion | Reading | State |
|---|---|---|
| `wallFront5` and `floodedCeiling2` reach their ends; both coast places filled | `wallFront5` to y 46 in 81 voxels, `floodedCeiling2` to y −45 in 445; `coastFancy2` 0 dry of 493 low positions, `coastFancy1` 5 dry of 233, all five cave air; the same on production. The user looked at `wallFront5` and at both coasts: "todo bien" | met |
| Every gate of §8.2 within its bound; `extraVoxels`, `A2.flowClass`, `DT1`, `F4` at 0 | all within, quick and full, those four at 0 (Task 20, on 94cd9065); fast and quick again on 4606d2d9, after the later fixes; all of them again in the full pass on eca38623, with 0 extra and 0 of the wrong fluid on seeds 4, 5 and 6 too | met |
| All permanent water woken: at rest, only seams change; `F1.restState` 0 | at rest on the four sites; 242, 0, 305 and 844 voxels change, all on seams; `restState` 0 (the full pass) | met |
| The break that never rests today comes to rest | (−175, 49, −180) in floating_islands after 2,975 ticks and 556,048 updates; amplified's (−594, 72, −21) after 2,428 and 487,328; both on 94cd9065. On 4606d2d9, after the later fixes, amplified's again after 2,428 ticks, 491,339 updates; floating_islands', which only the full tier reads, not then; in the full pass, on eca38623, floating_islands' after 2,965 ticks and 556,866 updates; on production after 2,971 ticks, and the user saw it come to rest | met |
| Decorate p99 under 8 ms in every caves region, or the user's word | the dearest, amplified: 5.98 ms in the bench, 6.47 in plain Node | met |
| Loading at RD 12 and 16 within +12 % of CPU and +20 MB of today | RD 12: 41.1 s (+10.2 %), +15.3 MiB; RD 16: 59.0 s (+9.1 %), +18.3 MiB | met |
| P1 within 4 ms; no single tick above today's worst on F2's two floods | `sim.tick` p95 1.207 ms as recorded, 1.206-1.217 in the three passes (the second session); longest tick, on the final simulation (941f9b39, 2026-12-22 17:46, after the clock check; only comments of `src/sim/` changed since), three runs each as before: the paste 9.395, **10.022** and 9.449 ms, median 9.449 (limit 9.56, itself a median of three, 9.37-9.57); the breach 15.236, 13.899 and 13.679 ms, median 13.899 (limit 42.2). On a60b414d the medians read 9.47 and 13.89 | P1 met; the longest ticks met by their medians, with one of the paste's three runs over the limit by 0.46 ms |
| Frames at RD 12 and 16 within G1's bounds | the bench: p95 4.165 ms, no frame over 33 ms; the three links at both distances: p95 4.200, none over 33. The first load with 4 workers, 6,114.2 ms (6,349.5 in the first session), passes only the limit the user raised to 7,000 | met, with one limit raised |
| 68 goldens equal in Node, Bun, Chrome and Firefox | Node: all equal, the file unchanged by a full regeneration on 4606d2d9. Chrome: all 68 equal in the smoke's `?selftest=1` on Task 22's code; no generated byte has changed since; in the full pass on eca38623 Node's regeneration leaves the file unchanged, Bun matches 68 of 68 (JavaScriptCore) and the smoke's `?selftest=1` all 68 in Chrome. On production, 16acc9fe: 68 of 68 in Chrome, and 68 of 68 in the user's Firefox 161.0 | met |
| CI at or under 6:00 on two cold runs, 20 jobs | the first pair, on 63eefb2b: 6:25 (51141843065) and 6:01 (51143338472), over by quick `rest`, 321 and 322 s, and in the first by 55 s of wait before the jobs; two integration files moved since (§10). The second, on ac73982c: **5:22** (51151155001) and **5:32** (51152406616), the longest job 284 and 281 s. `main`'s run after the merge: 5:22 | met by the second pair |
| An older world opens with its blocks | the case of §9 passes; three worlds saved on production by version 10 open on version 11 with every block in place; one of the user's own went well, by their word | met |

### After SP7f: the water-motion batch (2026-12-23)

Not a part of SP7f: a batch of its own, before SP7e, on branch `water/motion` from aa842b92, in `main` since 2026-12-24. The user's go-ahead: "Sí, empieza con la tanda de los tres arreglos del agua". It takes up the two halves of the finding above and a lost redraw found in the second look at SP7: the hanging water and the redraw are fixed, and the colour jumps are much fewer, not gone. `GENERATOR_VERSION` stays 11; no generated byte, saved format, golden, gate or bound changes. Seven sentinel bands, which are not gates, are wider, with the user's approval (below).

**1. Water hanging in mid-air: what waits longest is evaluated first** (1c235214, 3d057956; the SP7c spec §4.2, "The queue"). The engine in Node, cap 256:

| Site | Longest hang, before → now | Voxels hanging 5 s or more | Ticks to rest | Most deferred |
|---|---|---|---|---|
| the floating-islands break, (−175, 49, −180) | 91 s → **0.75 s** | 135 → 0 | 2,965 → 3,120 (+5 %) | 3,462 → 3,149 |
| amplified's break, (−594, 72, −21) | 48 s → **0.75 s** | 50 → 0 | 2,430 → 2,645 (+9 %) | 2,562 → 3,043 |
| F2's quick paste | 0.3 s → 0.5 s | 0 → 0 | 245,130 → 245,835 | 2,009 → 2,431 |

- *What it costs:* the water rests 5-9 % later at the two breaks. While much water waits, the water of a new edit queues too, up to about 0.7 s at these breaks. After a very large paste it can be about 16 s, by arithmetic, not measured: 83,995 updates waiting (as the Chrome bench's paste once showed, in SP7c) at 5,120 a second. Before, new water started at once in the north; in the south it could wait a minute at these breaks, and as long as now after such a paste. A tick costs about 10 % more per update: `sim.tick` in three benches each, alternating, p50 0.669-0.675 → 0.731-0.735 ms, p95 1.250-1.275 → 1.405-1.431, p99 1.751-1.847 → 1.867-1.974 (limit 4); its ratio reads 1.10 × the baseline (limit 1.3). The three changes together, one bench on 07290554: p50 0.706, p95 1.377, p99 1.797 ms, 1.059 × the baseline.
- *F2's flood* (the full tier, on 07290554) rests after 584,906 ticks and 146.5 M updates; SP7f's last full run read 758,666 and 194.0 M. The next heaviest floods were not read again, so that it is still the heaviest is not shown for this code.
- *DT1's sim run,* capped at 64, ends elsewhere on purpose: its hash goes from a7a66dfdab1ac57e to 650d5935173e2014, which nothing gates, and all five runs agree on it (two region orders, 1 and 4 threads, cold and cached, a reload at tick 200).

**2. A wake that a reload did differently** (2cd684a3; §7.4). An older fault that the new order brought to light in DT1, fixed on its own.

**3. The colour of moving water: far fewer jumps, not none** (2c375851; the complete change b2c37850, d997a222, 75d6b902 and 9f116a86, merged in ad60550a; the SP4a spec §5.5). Water was coloured by the length of its vertical run, so a fall that broke or joined again changed colour all at once. The rule now, for each vertical column of water:

| Water | Depth, which gives the colour |
|---|---|
| falling | 5, whatever the fall's length |
| standing small water only (bit 7 in every voxel of the run), right over falling water or over a dry voxel water can fall into | 5, whatever the run's length |
| other standing water right over falling water | its own run, at least 5 |
| any other standing water | its own run |

Small water that comes down a shaft packed tight rests on full water, so it does not carry the falling bit. Read as a standing column 12-15 deep, it blinked dark blue; the second row ends that.

**The user's decisions.** The tone, among light (3), medium (5) and dark (8), on five sheets of before and after: "Tono medio, aplícalo y sigue". The second row, told its figures and its side effects (*Known limits*, below, says which): "Sí, incluye el cambio completo y sigue" (2026-12-23).

**The result, the complete change.** Pixels that jump clearly (by 25 or more of luma) over the 621 steps of the floating-islands break (590 on production's update order), in a software replay of the real meshes at the user's view; the percentages against production:

| | Fancy | Fast |
|---|---|---|
| production before the batch | 71,064 | 81,710 |
| the three fixes, without the second row | 17,928 (−75 %) | 9,678 (−88 %) |
| **the complete change: this batch** | **13,133 (−82 %)** | **415 (−99 %)** |
| for comparison: every depth drawn as 5 | 13,171 | 411 |

- *What still jumps clearly there* is almost all water moving, not its colour: with one depth for all water the count is nearly the same (13,171 and 411). Smaller colour steps remain: at 10 or more of luma, 33,759 in Fancy and 19,270 in Fast, against 31,283 and 6,291 with one depth. The dark patches that blinked 30-40 s after the break are gone in the replay's pictures.
  - *Corrected 2026-12-24:* "almost all water moving" holds only for luma, which is all that was counted. One more layer of water changes the blue, hardly the luma. Counted by colour (dE 10 or more), the same replay has 342,801 jumps in Fancy, and in 25 % of them the pixel keeps the same water faces and only the draw order changed ("After SP7f: the water-order fix", below).
- *What looks different at rest:* long falls are no longer navy; the lip where a lake spills over is paler than a deep lake; falls shorter than 5 blocks, as in streams that go down in steps, are a little darker (28 % of the falling voxels in five areas sampled). Lakes, the sea and rivers keep their colour: 7,149 of 1,078,226 standing voxels change, all of them over or under a fall. Lava does not change. The second row adds nothing at rest at the floating-islands break and 57 voxels at amplified's, a pool over a fall, from 6-10 to 5. Deep water poured over a fall looks paler too.
- *Limits of the figures:* one view, a replay without ripples, fog or ambient occlusion, and luma only.
- `GENERATED_HASHES` (`test/unit/meshFluid.test.ts`) moved on purpose with the tone: it hashes a scene with falls, and only `depth` differs. The second row does not move it: generated water never has bit 7. For the same reason R5 cannot move with it: on the complete change (c37fb736) it reads 0.2804 on quick and 0.2942 on full (limit 0.30), the full one as on 49e43090, before the part over air was added.

**Known limits.** The first two were put to the user before the yes; the other two come from the lane's reports.
- *Still water over air changes colour.* Pasted, cut or moved water waits until something touches it (the SP7c spec D12), and its bytes are those of water coming down, so the mesher cannot tell them apart. Over air a pool 12 deep turns paler, with a straight edge where its floor ends; water 1-4 deep turns a little darker. It lasts until something moves the water. SP7e, which gives paste, cut and move their ticks, should end it. By reading only, hanging water in a save from before SP7c does the same, and so does small water that waits outside the simulated area.
- *One block broken under a deep pool blinks more:* the surface block over the hole stands over air at one step and over full water at the next. Jumps of 3 or more in its depth: under a pool 12 deep with a shaft of 20 blocks, 23 against 14, the last at 68 s against 17 s; under one 4 deep with a shaft of 6 it is better, 16 against 27.
- *A flooded cave that drains through one hole* (DT1's) is no better: 1,346 jumps of 5 or more in depth against 1,274 (+6 %), up to tick 6,000, in the same 12 voxels of the hole's column.
- *The colour can change after a reload,* by reading only: a small lake's voxel that drained and filled again has bit 7 while the world runs, but its saved entry is dropped (the SP7c spec D16), so right over a fall a deep run is pale before the reload and dark after.

**History: the figures before the complete change.** The same replay, kept as the record of how the tone was chosen.

*What the user chose the tone from:* the update order from before fix 1, 590 steps.

| Old update order | Fancy | Fast |
|---|---|---|
| before | 71,064 | 81,710 |
| light, 3 | 5,991 | 1,744 |
| medium, 5 | 5,772 (−92 %) | 1,247 (−98 %) |
| dark, 8 | 7,748 | 8,469 |

*The three fixes merged, without the complete change* (07290554, 621 steps). Fix 1 changes the order, and more water moves at once in view, so the figures are higher:

| New update order | Fancy | Fast |
|---|---|---|
| old colour | 110,534 | 130,869 |
| light, 3 | 19,722 | 12,390 |
| medium, 5 | 17,928 (−75 %) | 9,678 (−88 %) |
| dark, 8 | 18,257 | 10,337 |

Medium still had the fewest jumps in both tiers. About three quarters of what was left in Fancy, and nearly all in Fast, fell between 30 and 40 s after the break: the dark patches that the complete change ends.

**4. The lost redraw** (ed667417, d2211934; the SP7c spec §5.3). Moving water could stay drawn as it was after an edit nearby.

**Pictures that predate the change.** Every review shot of `assets/sp7f/` with a fall in it shows the old colour: `review-spring-fall-*`, `review-wall-front1`-`5`, `review-floating-break-*`, `review-big-rim-*` and `review-seam-*` at least, and their counterparts in `production/`, the user's capture among them. They stay as the record of SP7f. `coastFancy2` was compared: no pixel moves by more than 4 of 255.

**Checks this makes stale.** The Chrome cells of `assets/sp7f/`, `sim-tick.json` and `test/baselines.json`. The six `frames-*` files are not in the selector's list; `wallFront5`'s view does change.

**The laptop session, 2026-12-23, 21:28 to 22:30, and the bench cell repeated until 22:43, on 14917ee0,** and a comparison with the published code in the night after it. Before each run, as in SP7f's sessions: AC on, PRIME on-demand, the session unlocked, eDP-1 primary at 240 Hz and no external monitor, a healthy clock check, a 1-minute load of at most 1.0 and at least 11,357 MB of free memory. Chrome 158.0.8127.107 on the Iris Xe, native Wayland, a cold shader cache; the pacing probe read 4.200 ms. The load rose above 2 during the bench, w4 and enter runs, and the tool warned.

- *Its own bench cell was red, twice, so by the rule it failed.* The first run (21:30) had three gated frames over 33 ms: two in the stream (L1 149.9 ms, L3 145.8) and one in the paste (L12 158.3). The rule repeats a cell once, and a long frame that comes back is a failure (SP7b R12, SP7c R67). They came back (22:33): one in the stream (L1 145.8) and three in the paste (L12 149.9, 149.9 and 141.6). In six of the seven the main thread was idle (1.5-2.1 ms, and 0.9-1.8 in the frame before); the seventh, the first run's paste, came after a frame that held it for 159.5 ms. The two runs hold four more, on L11, L14 and LW, where no gate failed. The w4 run between them (21:43) has none but L0's first hover frame, which every run has.
- *The comparison.* The user then approved a run of the published code (aa842b92) against this batch (14917ee0), alternated, the default bench only. The first, 22:52 to 00:31, eight runs: a fault in the script lost the results of six. The stream's figure is in all eight logs, 0 frames over 33 ms, and the two cells that were saved have no gated long frame. The second, 2026-12-24, 00:35 to 02:14, eight runs, four of each, all saved: no gated long frame in any.
- *What it shows.* The stalls came in both evening runs of the default bench and in none of the later ones, as far as those were saved. The comparison shows no difference between the two versions. Both red runs were of this batch's code, and the published code was not run that evening before 22:52. The stalls did not come back for either version, so the comparison does not rule this batch out as their cause. **The cause of the stalls is not shown.** (Since 2026-12-26 there is a probable one, the laptop's drive waking: `docs/backlog.md`, "Performance".)
- *Edit to visible under the flood* (`floodEditVisibleP95`), second comparison: 10.5-21.0 ms on the published code, 10.2-21.1 on this batch (limit 50).
- *The committed files.* `bench-iris-chrome.json` is the first run of this batch's code in the second comparison (00:47 to 00:57). It was chosen before any result of that comparison was read: the first, not the best. Its load rose to 2.99 during the run, and the tool warned, as it did in every bench run. The w4 bench, the flight, the enter route, `sim-tick.json` and `test/baselines.json` are the session's. The red runs are not committed. SP7f's own cells are in git: the bench cells and the Node files at da9925fd, the flight and enter at 4a5cf1a2.

**G1 and G2** on the committed files (`g1.metric.ts`, 14 of 14), beside SP7f's last cells:

| Part | SP7f | This batch | Limit |
|---|---|---|---|
| Static flight: p95, ms; draw calls; main p95, ms | 4.165; 18; 1.295 | 4.165; 18; 1.340 | 16.7; 100; 6 |
| Streaming: p95, ms; over 33 ms; draw calls; main p95, ms; GPU, MB | 4.165; 0; 16; 2.780; 138.8 | 4.165; 0; 16; 2.735; 138.8 | 16.7; 0; 100; 6; 150 |
| First load with 4 workers, ms | 6,114.2 | 6,073.4 | 7,000 |
| Live: p95; over 33; GPU | 4.165; 0; 117.6 | 4.165; 0; 117.0 | 16.7; 0; 150 |
| Caves: p95; over 33; main p95; culling mean and max, ms | 4.165; 0; 1.490; 0.021, 0.55 | 4.165; 0; 1.430; 0.020, 0.545 | 16.7; 0; 6; 1.0, 1.5 |
| X-ray: p95; over 33; main p95; GPU; draw calls; toggle, ms | 4.165; 0; 1.930; 131.1; 8; 4.165 | 4.165; 0; 1.765; 130.9; 8; 4.165 | 16.7; 0; 6; 150; 100; 33 |
| X-ray by biome: p95; over 33; colour toggle | 4.165; 0; 4.165 | 4.165; 0; 4.165 | 16.7; 0; 33 |
| Water: Fancy's GPU, ms; Fancy p95; tier toggle; under water p95 | 0.296; 4.165; 4.165; 4.165 | 0.395; 4.165; 4.165; 4.165 | 1.2; 16.7; 33; 16.7 |
| Reveal: p95; over 33; main p95; GPU | 4.165; 0; 2.735; 121.6 | 4.165; 0; 2.770; 121.9 | 16.7; 0; 6; 150 |
| Flood: p95; over 33; main p95; tick p95; edit → visible p95 | 4.165; 0; 1.890; 1.475; 10.0 | 4.165; 0; 2.040; 1.380; 10.3 | 16.7; 0; 6; 4; 50 |
| Enter: saved against unsaved | 1.018 | 1.009 | 1.10 |
| G2, edit → visible p95, ms | 25.2 | 29.2 | 50 |
| G2, flush: long frames added; p95 added; edit → visible added; edit → visible; reply, ms | 0; 0; −0.27; 21.1; 2.20 | 0; 0; −0.30; 21.1; 2.92 | 1; 4.17; 8.33; 50; 5 |
| G2, paste: long frames, paste and sweep; p95 added; the house; the largest; a ghost slice, ms | 0, 0; 0; 155.3; 426.2; 2.21 | 0, 0; 0; 149.1; 426.6; 1.61 | 0, 0; 4.17; 500; 2,000; 4 |

**Node.** The bench ran first against SP7f's baseline (22:04) and was green: `sim.tick` p50 0.708, p95 1.371, p99 1.834 ms, × 1.062. Then `npm run bench:record` (22:09) and three `npm run bench` in a row, all green (p95 1.361-1.389). `sim.tick` is recorded at p50 0.717, p95 1.393, p99 1.936 ms (limit 4), a ratio of 1,126,073: × 1.075 of SP7f's baseline, the highest row, and **× 1.263 of SP7d's** (891,605). Each record passed on its own, but the two together use most of the 1.3 that one bench allows; the absolute limit has room.

**The sentinel bands: seven parts wider, approved by the user on 2026-12-24** ("De acuerdo, apruebo ensanchar las siete bandas y fusionar", told that the cause of the stalls is still not known). They are data for leg runs, never a gate. The new bench cell reads two parts of L7-L14 out of band (`cullMainMaxMs` 0.545, `xrayGpuMB` 130.918). It is not alone: twelve whole-script runs were saved, the session's two, two of the first comparison and eight of the second, and against the bands of SP7f all five of the published code read some part out, and six of the seven of this batch's. The change widens the seven parts below and no other. c is the unit alone's reading in SP7f's leg file, s the max − min over the twelve runs, and the band is c ± s joined with the old one, so no side gets narrower. With the old bands `benchFiles.test.ts` is red on the committed cell, so this batch could not pass CI unless the bands or the cell changed. The committed cell is one of the twelve runs the bands come from, so its reading in band is no proof of its own.

| Unit | Part | Published code, 5 runs | This batch, 7 runs | c ± s | Old band | New band |
|---|---|---|---|---|---|---|
| L0-L6 | `mediumGpuMB` | 138.761-140.406 | 138.278-140.454 | 138.784 ± 2.176 | 138.528-144.147 | 136.608-144.147 |
| L7-L14 | `mediumLiveGpuMB` | 117.019-117.519 | 117.019-117.628 | 117.628 ± 0.609 | 117.040-118.217 | 117.019-118.238 |
| L7-L14 | `cullMainMaxMs` | 0.550-0.570 | 0.545-0.565 | 0.570 ± 0.025 | 0.550-0.590 | 0.545-0.595 |
| L7-L14 | `xrayGpuMB` | 130.908-131.018 | 130.905-131.294 | 131.112 ± 0.388 | 130.939-131.286 | 130.723-131.501 |
| LW | `waterFancyGpuMs` | 0.057-0.620 | −0.005-0.472 | 0.476 ± 0.625 | 0.156-1.347 | 0-1.347 |
| L15 | `floodMainP95` | 1.870-1.955 | 1.860-2.040 | 1.990 ± 0.180 | 1.885-2.455 | 1.810-2.455 |
| L15 | `floodEditVisibleP95` | 10.460-21.010 | 10.045-21.130 | 10.155 ± 11.085 | 1.135-18.715 | 0-21.240 |

- *Three readings stay out of band.* `waterFancyGpuMs` −0.005, because a band starts at 0 at the lowest. `cullMainMeanMs` 0.0189 on the published code: the rule gives the band it already has, 0.019-0.023. And `mediumLiveP95` 8.33 ms, one skipped frame, also on the published code: the frame-time and over-33 parts keep their bands, because one skipped frame is what they exist to catch.
- *What it costs:* with a band that starts at 0, `waterFancyGpuMs` and `floodEditVisibleP95` no longer show a reading that is too low, only one that is too high.

**Not measured again:** the six `frames-*` files. They read a still view with no edit, after the reveals, so no simulation runs and no column is drawn again; the colour changes a number per face, not the shader. No gate reads them. The leg file stays SP7f's too, and no gate reads it. No new review shots were taken.

**CI.** The branch's run on 14917ee0, 51429799503: 23 jobs green, **5:27** created → updated (limit 6:00), the longest job fast `terrain-surface`, 286 s. The run on 00114de3, 51482590441, which adds the measured files and the bands: 23 jobs green, **5:21**, the longest quick `region-params`, 285 s. The commit with the user's approval, 277482c0 (51502191853): green, 6:36 with nine jobs only; it was a selected push, whose `check` job also runs `caveSavedWorld` and `loadRun` (§10), and the limit is read on full passes. `main`'s run on the same commit, a full pass, 51504297690: 23 jobs green, **6:06, six seconds over the limit**. The longest job was quick `caves-presets-params`, 327 s on an EPYC 9V74 against 190 and 249 s in the two runs above: `params.metric.ts` alone took 311 s, against 173 and 233, on the same `src/`. The limit stays 6:00; the backlog has it.

**Production, 2026-12-24** (Chrome on the Iris Xe, eDP-1 at 240 Hz, started by the agent; edits through the page's test hook). Production serves a local build of 277482c0: `index.html` and 59 of 59 files equal.
- *The floating-islands break* rests 3,126 ticks after the edit (the engine in Node: 3,120; 2,965 before the batch), with at most 3,149 updates waiting, the engine's own figure. The lake keeps its level, and at rest no water is newly cut in mid-air.
- *No water hangs.* About 45 s after the break the box was read twice, about 30 ticks apart: 35 voxels of water stood over air with the same value in both. The check, written that night, allowed 5 and was red. The limit was wrong: in the engine, at the same ticks and 30 apart, the new code gives 30-34, and none of them keeps its value at every step between, so it is water passing, not hanging; the code before the batch gives 144-147, of which 144-146 do.
- *The rest:* `springFall` cut, plugged and opened again ends as generated, no voxel different; `wallFront3` and `coastFancy2` equal the generator voxel for voxel; the selftest reads 68 of 68 and IndexedDB 10 of 10; no page or console error. The falls in the shots have the medium tone, with no dark patches. The lost redraw was not looked for there: its tests hold it.

**What it leaves** is in `docs/backlog.md`: the places where the water's colour still changes, an edit that can stay undrawn when an Apply drops its mesh and is undone, the flood that never ends, and the cut cave stream under load.

### After SP7f: the water-order fix (2026-12-24)

A small fix after the water-motion batch, for Firefox (RegionMesh), on branch `water/order` from 86b4dacf: d4703a66. No generated byte, saved format, simulation, shader, golden, gate or bound changes, and Chrome's renderer draws as before.

**The user's verdict on the water-motion batch** (Firefox, production of 86b4dacf, 2026-12-24, with two captures 6 s apart):

> Confirmo que el agua no se queda colgada. Aun así, en el renderizado, se notan saltos cada pocos ticks, aunque no tan graves como antes, revisa la diferencia entre capturas [...] Por lo demás, las físicas del agua, el rendimiento y el tono intermedio, me parece correcto

Later the same day, after looking in Chrome:

> Lo he comprobado también en Chrome y es cierto que ahí no se nota este fallo

After the video of the fix (`?renderer=mesh` in headless Chrome, at the places of their captures):

> Tiene buena pinta el arreglo según se ve en el vídeo, con eso ya me valdría

And to merging it and publishing it if every test passes: "Sí". They were told that Firefox's performance is not measured and that the Chrome cells stay stale until SP7e.

**The cause.** Water writes depth and is drawn in one pass, so the layers of water that show at a pixel depend on the order of the index buffer. RegionMesh gave a column's new mesh the first free place in its region's buffer. So each new mesh could change the order, and tall strips of a fall went from deep to pale blue and back where no water had moved. Chrome's RegionBatch sorts its sections back to front and hardly has the fault.

**How it was shown.**
- *Why it was missed:* the counts of the water-motion batch read luma, and one more layer of water changes the blue, hardly the luma. Between the two captures 0.3 % of the falls' pixels differ by 10 or more of luma, and 13.5 % by 10 or more of colour difference (CIE76 dE). From here on a *visible jump* is a pixel that changes by dE 10 or more in one water step (5 ticks).
- *Replay of the floating-islands break, the same water with only the order changed:* the jumps where a pixel keeps its water faces and shows other layers drop to 0 in the three views tried, with each of the fixed orders tried. They were 25, 32 and 53 % of the visible jumps there (two of those cameras stood inside rock), and 3 % with one of the cameras turned 20 degrees.
- *The captures rebuilt in the page:* with the old order the second one fits to 4.2 % of its pixels; with the fix no step gets under 11.5 %, because that look exists only when the columns are drawn in another order.

**The fix.** In each water arena of RegionMesh the shown columns are drawn from the farthest to the nearest, seen from the camera's column (the SP4b spec §4.3). A new mesh goes where the old one was. A region is put in order again only when the camera's column changes in a way that changes its order. Terrain, glass and the X-ray keep their places.

**The result at the user's two places.** The page with `?renderer=mesh`, Fancy, RD 12, every water step of the window; the pixels are counted inside the user's crop. In these runs a column is sometimes drawn a step or more late; at the F3 place the late one was outside the crop. A *tall strip* is a connected jump of 148 rows or more of 961.

| | First two captures, 51 steps (105-118 s after the break): before → fix | The F3 capture, 47 steps (50-62 s): before → fix |
|---|---|---|
| Visible jumps, pixels | 929,276 → **184,564 (−80 %)** | 888,186 → **399,668 (−55 %)** |
| Strong jumps (dE 25+), pixels | 1,016 → 989 | 127,706 → 126,282 (−1 %) |
| Tall strips | 68 → **0** | 38 → **0** |

- *The strips' zero depends on the height chosen:* at 75 rows the F3 place goes from 100 to 41, the other from 102 to 0.
- *Against Chrome's renderer,* another run, 50 to 57.5 s after the break, at half size: 74,967 visible jumps with the fix and 73,182 in Chrome at the F3 place; 144,568 and 116,503 at the other.
- *These runs used the prototype of the fix.* The built code gives equal counts in the replay, at the four views below; its own page runs are under "The proof on the built code", and there the gain at the first two captures' place is smaller.

**Four open-air views of the same break,** one facing each way, in the replay, the whole run, with the built code:

| View | Visible jumps: before → fix | Tall strips (4 blocks or more): before → fix |
|---|---|---|
| north | 259,355 → 243,123 (−6 %) | 41 → 32 |
| south-east | 527,669 → 462,011 (−12 %) | 82 → 83 |
| south | 108,690 → 68,391 (−37 %) | 53 → 31 |
| north-west | 626,758 → 134,090 (−79 %) | 1,048 → 81 |

So the gain depends on where one stands.

**The cost, in index bytes sent to the GPU** (Node, not a browser):

| | Before | Fix |
|---|---|---|
| A water step in the falls, median | 87 KB | **44-45 KB** |
| The same, worst | 158 KB | 100-150 KB |
| The camera crosses a column border in the falls: median; worst | 0 | **133-145; 320-360 KB** |
| Flight at 384 blocks/s, diagonal, the default world (the dearest case tried): mean per frame; worst | 13; 85 KB | **74; 371 KB** |
| Loading the falls' 113 water columns (simulated) | 0.34 MB | **1.2 MB** |
| Loading a region with water in its 64 columns, one at a time (one synthetic region) | 0.05-0.09 MB | **0.31-1.11 MB** |

- *A new mesh costs less; loading and crossing a border cost more.* A crossing takes 0.05 ms of CPU (median) in the falls. In that synthetic region the worst swap is dearer too, 98 KB against 5.
- *On a crossing,* the regions put in order are drawn for that frame even when out of view. A camera that trembles on a border pays this every frame.
- *Memory:* none more on the GPU; one buffer of 98,304 bytes on the CPU, larger if an arena grows.

**What stays.** Water that really moves still changes from step to step: in the replay of the user's two places, everything left comes from water that changed. That is why the strong jumps at the F3 place do not move. At rest, 18 places were shot with the prototype (and again with the built code, with the same reading), but five of the first six could not show a change of order at all. Of the rest, a lake seen from the south changes most, 1 % of the picture (dE 5 or more); two views of a fall over a pool change by 885 and 559 pixels of 1,260,000, and the lake from the north by 565.

**Rejected.**
- *One fixed order for the columns, whatever the camera (D1).* It gains about the same, but from some sides it draws near to far, and a fall then hides the pool behind it.
- *Filling the gaps of a broken fall (F).* It calms the falls more, but it draws water where there is none (about 61 blocks a step with gaps of one block) and would change Chrome's picture too. With the fix, RegionMesh, measured in headless Chrome, is about level with Chrome's renderer at the F3 place and has 24 % more visible jumps at the other (the figures above); in Chrome the user sees no fault.
- *Drawing only the nearest surface, or every layer without depth, or no back faces:* the first changes the approved tone and hides the pool; the other two add strong or visible jumps in some views.

**Not measured.** Firefox itself, a real GPU, the main thread in the page, and how long Firefox takes to send these bytes. **The Chrome cells and the Node bench's two records are stale by fingerprint only:** `bench-iris-chrome.json`, `bench-iris-chrome-w4.json`, `flight-iris-chrome.json`, `enter-iris-chrome.json`; and `sim-tick.json` and `test/baselines.json`. None of them runs RegionMesh, and on their path only comments change. They are to be measured again with SP7e.

**CI.** Expected: about 1.7 s more of test time (1.3 in `regionMesh.test.ts`, 0.4 in `zeroAlloc.test.ts`), no new file and no new job.

**The proof on the built code** (d4703a66 against 86b4dacf; the page in headless Chrome with `?renderer=mesh`, the same water at every step):

| Place | Visible jumps: before → fix | Chrome's renderer |
|---|---|---|
| North, 33-40 s | 338,333 and 330,171 → 306,951 (−9 and −7 %) | 307,313 |
| South-east | 1,440,346 and 1,479,273 → 1,265,664 (−12 and −14 %) | 1,174,983 |
| South | 204,588 and 218,874 → 153,860 (−25 and −30 %) | 136,582 |
| North-west | 907,456 and 738,444 → 344,645 (−62 and −53 %) | 344,729 |
| The F3 capture, 54-57 s | 263,494 → 110,183 (−58 %) | 108,350 |
| The first two captures, 105-118 s | 215,815 and 330,433 → 192,069 (−11 and −42 %) | not run |

- *The old picture depended on the session, the new one does not.* Before the fix two runs with the same water differ in 93 of 116 pictures, because the layers depended on the order in which the columns had been loaded and meshed. With the fix 116 of 116 are equal, and 53 of 53 at the first two captures' place.
- *Not reproduced:* the constant switching at that place (34 of 51 steps in the table of the user's two places, 929,276 pixels). These two runs had one such step or none, and which load order causes it was not found. The fixed picture is about the same in both sets of runs (184,564 and 192,069).
- *Across column borders* (seven paths beside the stopped break, and at rest) and region borders (at rest only) nothing jumps that did not jump before.
- *The default renderer draws the same bytes as before* in 116 of 116 moving shots and 3 of 3 at rest.
- *Commands, nothing recorded:* typecheck, build, arch, the 37 unit, integration and metrics-fast files that `select.ts` names, its five quick metric files and the whole Node bench pass. Two tests of `shards.test.ts` failed first on scratch copies left under `test/`, and pass without them.

**CI on the branch** (run 51636861970, 138c4a43): green, 5:15.

**The merge and production** (2026-12-24). `main` moved by fast-forward from 86b4dacf to 574443c6; its CI run 51646312769, a full pass, is green in 5:17. Production serves that commit: its 60 files are byte-equal to a local build. In headless Chrome (SwiftShader, RD 6) the floating-islands link revealed with `?renderer=mesh` and with the default renderer, its block was broken and the falls ran for 30 s, with no page error. The previous version and this one, side by side in the same way with `?renderer=mesh`: 742 k and 741 k triangles, new and old, 11 draw calls and 10 fps at the median in both. The user's look in Firefox came with SP7e's check, on 2026-12-28: fine (the SP7e spec §24.8).

## Threshold log

In SP7d's format: one line per change, naming TIGHTEN or LOOSEN and its approval. Every new row is `activeFrom: 'SP7f'`: recorded until 'SP7f' joins `STARTED_SPS` in block 2's push (§14). Readings are the final build's, default / presets / biomes where a group is not named.

- 2026-12-20 — SP7f Task 18: C7.waterWall max 3.3 → 0 (TIGHTEN; spec §8.2), read on the whole region's settle whatever bit 6 says; 0 on the three tiers.
- 2026-12-20 — SP7f Task 18: C7.extraVoxels max 0 added, every tier (TIGHTEN; spec §8.2); 0 on 9,408 quick and 25,872 full columns.
- 2026-12-20 — SP7f Task 18: C7.seamColumns max 1 added, quick and full (TIGHTEN; spec §8.2), over SEAM_PINS.quick 16 / 8 / 23 and SEAM_PINS.full 21 / 51 / 43; read 14 / 7 / 20 and 19 / 45 / 38.
- 2026-12-20 — SP7f Task 18: C7.seamVoxels max 1 added, quick and full (TIGHTEN; spec §8.2), over 1,093 / 514 / 2,413 and 1,810 / 6,303 / 4,407; read 951 / 447 / 2,099 and 1,574 / 5,481 / 3,833.
- 2026-12-20 — SP7f Task 18: C7.seamFronts max 1 added, quick and full (TIGHTEN; spec §8.2), over 9 / 6 / 11 and 14 / 50 / 24; read 8 / 5 / 10 and 13 / 44 / 21, all water.
- 2026-12-20 — SP7f Task 18: the eighteen SEAM_PINS counts join the lock (TIGHTEN; spec §8.2): raising or removing one is a LOOSEN.
- 2026-12-20 — SP7f Task 18: A2.flowClass max 0 added, every tier (TIGHTEN; spec §8.2); 0 of 198,139 flows on quick, 0 of 402,033 on full.
- 2026-12-20 — SP7f Task 18: F1.restState max 0 added, quick and full (TIGHTEN; spec §8.2); 0 on the four sites. The wake covers one ring of columns more than the interior that is audited: without it a seam just outside left one voxel of the biome region dry at the interior's edge.
- 2026-12-20 — SP7f Task 18: B4.filledHollowShare max 0.023 added, every tier (TIGHTEN; spec §8.2, approval II); read 0.01962 fast, 0.01994 quick, 0.01943 full.
- 2026-12-20 — SP7f Task 18: B4.landTopsBelowSea no longer counts the hollows §6.6 fills (approval II: a change of what it means; bound 0.01 unchanged, no lock change); 0.00135 fast, 0.00107 quick, 0.00115 full.
- 2026-12-20 — SP7f Task 18: DT1.settleReference and F4.finalBytes compare with the slow reference over the column's own 5 × 5, not the whole region's settle (approval III: a change of what they mean; max 0 unchanged, no lock change), DT1 on a fourth window, large_biomes S(−2, −2), where §6.3's rule decides 112 voxels of column (−11, −9); both 0.
- 2026-12-20 — SP7f Task 18: A5.springsTruncated counts the springs of the three kinds whose run leaves their 3 × 3, over those springs, instead of bit 6 (spec §8.2; max 0 unchanged, no lock change); 0 of 22 on quick, 0 of 69 on full.
- 2026-12-21 — SP7f Task 21: startedSps gains 'SP7f' (TIGHTEN; spec §14), in block 2's push with `GENERATOR_VERSION` 11: every row above, `activeFrom: 'SP7f'`, gates from here.
- 2026-12-22 — SP7f Task 23g: G1.mediumFill4wMs max 6000 → 7000 (LOOSEN, the user: to "¿Subo el límite de la primera carga con 4 procesos de 6,0 a 7,0 s y sigo con el cierre de SP7f?", "Sí, sube el límite a 7,0 s y sigue"). The first load at RD 12 with 4 workers reads 6,349.5 ms in the cell (stage T done at 5,889.6), and 6,053.7 and 6,103.1 in two short runs the same day (`--route flight --workers 4`: diagnosis, not cells); SP7d's cell read 5,498.1. With the default 6 workers it reads 4,447.9 against 4,103.3. Cause, an inference: the 5 × 5 window asks for one more ring of T, 953 columns against 825 at RD 12, × 1.155, the same ratio as the cell's to SP7d's; SP7d's code was not run the same day, so there is no A/B reading. The cell's load also holds a main-thread task of 155 ms (62 in SP7d's cell, 56 and 59 in the short runs), so its ratio may overstate the ring's share: the short runs give × 1.10-1.11 and the 6-worker cell × 1.084. A third short run's reading was lost. No other limit moved.
- 2026-12-22 — SP7f Task 23g: sentinel band, L7-L14, derived again (the unit read out of band twice alone, in a healthy session; §17, The attended session) by SP7d's rule: the unit alone's second reading ± SP7d's spread for the part (its two Iris cells) × the calibration ratio, never narrower than the same-code spread over the first reading, the second and the whole script. mediumLiveGpuMB [116.453, 117.553] → [117.04, 118.217] (117.628 ± 0.588), caveMainP95 [1.266, 1.584] → [1.215, 1.605] (1.41 ± 0.195), cullMainMeanMs [0.018, 0.022] → [0.019, 0.023] (0.0208 ± 0.0013), cullMainMaxMs [0.55, 0.6] → [0.55, 0.59] (0.57 ± 0.02), xrayMainP95 [1.659, 1.861] → [1.631, 2.159] (1.895 ± SP7d's 0.27 × 0.977), xrayGpuMB [130.682, 131.043] → [130.939, 131.286] (131.112 ± 0.173); the draw calls read 8 everywhere; every frame-time and over-33 part keeps its band, xrayToggleMaxMs with them. Data for leg runs, never a gate.
- 2026-12-22 — SP7f Task 23g: test/baselines.json and assets/sp7f/sim-tick.json re-recorded on SP7f's code (sim.tick p50 0.664 ms, p95 1.206, p99 1.701; × 1.169 of the old baseline, the highest; every row × 0.982-1.169 of its old ratio), not a gate change; no bound, sample or tolerance changed.
- 2026-12-22 — SP7f Task 25c: test/baselines.json and assets/sp7f/sim-tick.json re-recorded on the final simulation, after Task 25a changed `src/sim/` (sim.tick p50 0.667 ms, p95 1.207, p99 1.695; × 1.175 of `origin/main`'s baseline, the highest; every row × 0.946-1.175 of its ratio there), not a gate change; no bound, sample, tolerance or sentinel band changed.
- 2026-12-23 — the water-motion batch, after SP7f: test/baselines.json and assets/sp7f/sim-tick.json re-recorded on its code, 14917ee0, after `src/sim/` and `src/mesh/` changed (sim.tick p50 0.717 ms, p95 1.393, p99 1.936; × 1.075 of SP7f's baseline, the highest; every row × 0.916-1.075 of its ratio there). The drift since SP7d's baseline (76a7c189) is × 1.263 for sim.tick, the highest, and × 0.924-1.092 for every other row. Not a gate change: the limits stay 1.3 × the baseline and 4 ms.
- 2026-12-24 — the water-motion batch, after SP7f: sentinel bands, seven parts wider (a LOOSEN of the bands, not of a gate; the user: "De acuerdo, apruebo ensanchar las siete bandas y fusionar"; §17, "After SP7f"), only those that one of twelve whole-script runs read out of band, on this batch's code or on the published one: c, the unit alone's reading in SP7f's leg file, ± s, the max − min over the twelve, joined with the band before. mediumGpuMB [138.528, 144.147] → [136.608, 144.147], mediumLiveGpuMB [117.04, 118.217] → [117.019, 118.238], cullMainMaxMs [0.55, 0.59] → [0.545, 0.595], xrayGpuMB [130.939, 131.286] → [130.723, 131.501], waterFancyGpuMs [0.156, 1.347] → [0, 1.347], floodMainP95 [1.885, 2.455] → [1.81, 2.455], floodEditVisibleP95 [1.135, 18.715] → [0, 21.24]; every other part keeps its band, the frame-time and over-33 ones on purpose. Data for leg runs, never a gate: no G1, G2 or F2 gate moves.
