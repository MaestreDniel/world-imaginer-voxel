# SP7e — Lava, and the tools meet the water (Design)

Date: 2026-12-24
Status: **Complete (2026-12-28)**, after CI, the merge and the production check of 2026-12-27 and the user's check in Firefox, which passed with nothing fixed in SP7e and two remarks for the backlog (§24.8). **Approved by the user on 2026-12-25**, with A (a), B (a) and the consequences of §3, except number 2, which the user changed: the empty bucket fills at an endless pool (U9, §7.7). Number 1 follows §9.4's rule, read and confirmed the same day: small lava shares by eighths (U10). Revised twice before that (four reviews; three questions from a builder who read it). §24 says what was built and what was read.
Size: **L, 46-62 plan tasks, 70-95 real ones** at the ratio of the last three SPs (estimate, §17). One sub-project, one merge (the user's 1b). Branch `sp7e/lava-and-tools`, at 75bafe4a.

Parent: master spec `2026-09-26-architecture-design.md` ("M"), §10's SP7e entry. Cited: `2026-11-01-sp5c-selection-tool-design.md` ("S5c"), `2026-11-17-sp7a-water-design.md` ("S7a"), `2026-11-28-sp7b-water-reveal-design.md` ("S7b"), `2026-12-04-sp7c-water-sim-design.md` ("S7c"), `2026-12-15-sp7d-water-simple-measure-design.md` ("S7d"), `2026-12-19-sp7f-water-fronts-design.md` ("S7f").

Inputs, untracked, in `.superpowers/sp7e/`: `design-brief.md` (the user's decisions), `recon-*.md` (six reports), `recon-check.md` (corrects them), `scan/lava-scan.md` and `scan/lava-scan-check.md` (the check's figures are the ones quoted here).

How to read the labels:
- **The user's:** decided by the user, with date. Quoted only where the brief has the words.
- **Proposal:** the controller's, shown to the user and not objected to.
- **Builder's call:** filled in while writing this design, with its reason. The user has not seen it before this document.
- **Estimate**, **by reading**, **by hand**: not measured.

## Words used

| Word | Meaning |
|---|---|
| eighth | Fluid volume is counted in eighths of a block. 8/8 is a full block. |
| permanent (endless) fluid | It never runs out: the sea, rivers, springs, big bodies, and what they feed. |
| small fluid | A finite amount. It moves, is shared out, and can run out. The code calls it finite. |
| standing / source | Fluid at level 0 that is not falling. |
| R-A' | S7d's rule for big bodies: permanent when joined to open water, when it holds more than 1,000 voxels, or when it does not fit the 3 × 3 chunk window of every column it occupies. |
| tick / step | The sim runs 20 ticks a second. Water acts every 5 ticks (a step), lava every 30. |
| evaluation | The sim looks at one voxel. At most 256 per tick, for all fluids together (`SIM_MAX_UPDATES`). |
| contact | A generated lava voxel that carries the mark "water meets lava here". |
| entry | One saved voxel that differs from the generated world. |

---

## 1. What you will see

**The tools and the water**
- **Paste water and it flows.** Pasted, cut or moved water no longer hangs in the air. A pasted waterfall runs until its water is spent, because you paste an amount of water, not a spring.
- **Cut a box out of the sea and it fills up again.** Close it with walls first and it stays dry.
- **Cut a box out of a huge lava pool and it is full again at once.** Lava cannot close a hole by flowing, as the sea does. With walls first, or with the whole pool in the box, it stays empty.
- **Dry rooms under water.** Break a block inside a closed room under the sea and the space stays dry. Open the wall and the sea comes in through the hole.
- **Undo of a paste, cut or move** puts those cells back as they were, whatever the water did there. Water that ran elsewhere stays where it ran.
- **Flowing water and lava take torches out.**

**Thin water dries**
- A layer of one or two eighths that has not moved for about 30 seconds begins to dry, and is gone about 10 seconds after that. The thin film left by a bucket on a shore goes with it, one part after another: the last of it can take from one minute to a minute and a half.
- Shallow walled ponds dry too. Deeper ones stay.

**The current**
- Falls, streams and draining water push you. You can swim against a stream slowly. The sea and the rivers do not push, and nothing pushes you while flying.

**Lava**
- **It moves:** one block each 1.5 seconds, six times slower than water.
- **Huge pools never run out.** They hold about 75 % of the lava and about 55 % of its still open surface (default worlds). Open one and it pours for ever, up to 3 blocks along level ground from each landing.
- **Small pools drain** through the hole you open, slowly: often for a few minutes, and the largest for much longer. Thick lava does not level out: it leaves an uneven, glowing crust. The crust does not dry.
- **A lava bucket** pours one block of lava, which spreads over seven cells and stops.

**The empty bucket fills**
- At the sea, a river, a spring or a huge lava pool, the empty bucket becomes a full one and the pool loses nothing. At a small lake or pool it takes the block it finds, as today, and becomes full too.
- A layer thinner than a block is wiped away, as today, and the bucket stays empty.

**Water on lava**
- Water on still lava gives **obsidian**. Water on flowing lava gives **cobblestone**. Lava with water right below it turns that water into **stone**. The water that causes it is not used up.
- **A full bucket, of either fluid, pours on top of a lava pool,** not at its bottom as today.
- Where lava and water already touch deep underground, nothing happens until you touch something near them. Then that group turns to rock, layer by layer.

**Old worlds** open as you left them. Nothing starts to move, dry or react by itself.

## 2. What was agreed

### 2.1 The user's decisions

| # | Date | Decision | Words |
|---|---|---|---|
| U1 | 2026-12-24 | Start SP7e, with the master entry's scope and the backlog's "For SP7e's design". | "Podemos pasar a SP7e mientras tanto" |
| U2 | 2026-12-24 | **Not split.** One sub-project and one merge: tools, thin water, bucket, push, lava and reactions. The controller had recommended two. | option 1b |
| U3 | 2026-12-24 | **Dry rooms.** Permanent water comes back only where the hole touches permanent water, or at a spring's own voxel. | option 2a |
| U4 | 2026-12-24 | **Flowing water takes torches out**, as in Minecraft (the master's `displace` rule). | option 3a |
| U5 | 2026-12-24 | **Undo of paste, cut and move:** the cells the tool changed go back to what they were, whatever the water did there. Water that ran elsewhere stays. Single clicks keep today's rule. | "Me parece bien hacer 1a, 2a y 3a de estas tres últimas decisiones" (1a) |
| U6 | 2026-12-24 | **Evaporation:** resting layers of 1/8 and 2/8 dry, starting after about 30 s at rest. The user knows that shallow walled ponds dry too. On 2026-12-26, asked again with §7.2's figures, the user kept the rule. | same message (2a); "Puedes dejarla como está" |
| U7 | 2026-12-24 | **Push:** falls, streams and draining water. Not the sea, not the rivers. | same message (3a) |
| U8 | 2026-12-24 | **Thick lava.** One block each 1.5 s. Huge pools never run out (R-A' on lava bodies, by size and footprint). Small pools drain, but small lava only falls and shares with its neighbours: no drain map, an uneven crust stays and glows, it does not dry. Bucket lava is a finite amount. This knowingly amends S7b's "same model as water, slower". | "El b" |
| U9 | 2026-12-25 | **Design approved** with the recommended options (A a, B a). **The empty bucket fills at an endless pool** of water or lava without draining it. | "Apruebo con las opciones recomendadas y que en el efecto de que el cubo vacío no recoge agua ni lava, quiero que no vacíe la piscina de agua o lava, pero que la «recoja», pasando a ser un cubo lleno" |
| U10 | 2026-12-25 | **Small lava shares by single eighths** (§9.4). | "Perfecto, confirmo que me parece bien lo de los octavos en los lagos de lava" |

### 2.2 Proposals, shown and not objected to

| # | Proposal |
|---|---|
| P1 | Reactions as in Minecraft. The water is not spent. |
| P2 | Natural contacts turn to rock only when touched. All of them at generation comes later, with SP8b. |
| P3 | Nothing in saved worlds starts by itself. |
| P4 | Pasted springs and falls are a finite amount. |
| P5 | "Lagos como Minecraft" (lakes that never empty, as a world option) goes to the backlog now. |
| P6 | No push while flying. Lava neither pushes nor burns. |

## 3. Points for the user

**Two questions, answered with the approval on 2026-12-25: A (a) and B (a).** They stay here as they were asked.

**A. A world opened by this version, and an older copy of the app** (a deployment rolled back). Without a guard the older copy silently deletes blocks (§12.1). `docs/backlog.md` ("A world written by a newer build") left this as the user's call.
- **a (pick). The older copy refuses the world:** it lists it and offers only Delete, and the world is safe until the newer version is back. *Opening* the world here is enough, even without an edit. Presets exported here are refused by older copies too.
- b. No guard: the older copy opens it, and blocks are lost.
- Opening it there "to look only" cannot be had: the older copies are already written.

**B. Cut or Move on a box that holds a spring** (or a paste of air over one)**.** U3 says that water comes back at a spring's own voxel. So:
- **a (pick). The spring stays,** as when its block is broken by hand. To stop it, put a block on it. A dry room dug around a spring must cover it.
- b. Cut and Move remove the spring. Then it stays dry until a block is placed there and broken.

**If one of these answers changes later**, it costs rework. This is what each one touches (tasks of §17):

| Another answer to | Changes | Settle before |
|---|---|---|
| A (b) | The schema number stays 6: no guard, fixtures, pins or part L8, and the older-build lines of G7, §18 and §21 go. `lavaSim` and the export version stay. | task 13 |
| B (b) | Rule (a) of §6.4 holds for clicks only; the spring tests of Cut and Move turn round; G3 gains an exception. | task 6 |
| 2 | §7.7. | task 9b |
| 3, 8 | Rule (b) of §6.4 for lava: by click (3), by Cut and Move (8). | task 17 |
| 4, 5 | The undo's table (§6.3). | task 5 |
| 6 | Move's rows (§6.4). | task 6 |
| 7 | The third row of §10.1. | task 18 |

**Consequences that go further than what was shown.** The user accepted them on 2026-12-25, except number 2, which the user changed. Number 1 is as §9.4's rule left it, which the user confirmed (U10).

| # | What will happen | The other choice |
|---|---|---|
| 1 | **A small pool does not empty to the last block, and it takes its time.** Lava stops flowing when two neighbours differ by an eighth of a block or less. In a pool one block deep, the lava goes down up to 7 blocks from the hole: 1/8 is left beside it, and one eighth more at each block. Deeper pools leave a slope of about one block in seven. By a model on 52 real pools, half of them rest within 2.5 minutes, nine in ten within about 14, and the slowest takes 2.3 hours (§9.4). | (the draft's) Share by quarters: only the first 3 cells go down, and the lava rests sooner. |
| 2 | **Changed by the user (U9): the empty bucket fills at endless water and lava, and the pool stays full.** The draft had it refused, as on the sea today. | (the draft's) Refused, nothing happens. |
| 3 | **Rock dug out beside endless lava fills with lava again**, and hardens again if water is there: Minecraft's obsidian and cobblestone "machine". | Rock over lava stays dug: a second rule beside U3's. |
| 4 | **Undoing a move of water leaves that water twice** if it had already run away. It follows from U5. | Refuse that undo, as today. |
| 5 | **An undo does not repair what the fluid did outside the pasted cells:** torches washed away and rock formed there stay. It follows from U4 and U5. | Record what the water changes too: much larger steps. |
| 6 | **Moving a box that holds natural water or lava takes that fluid along.** The sea and endless lava close the hole; a small lake loses the water. Today untouched water stays and is copied. | Leave it in place: water from nothing. |
| 7 | **A lava fall into the sea builds a sheet of stone** on the surface, up to 25 blocks for each landing, with lava on top. | Drop stone (P1): the lava then rests on the water. |
| 8 | **A box cut or moved out of an endless lava pool is full again at once,** unless walls close it or the whole pool is in the box. It is U3's rule, as when a block is broken there by hand. | Leave the hole: lava runs in up to 3 blocks from each side, and the hole never closes, as in Minecraft. |

## 4. Intent, goals, non-goals, anti-goals

**Intent.** Since SP7c the water is alive, but the selection tool does not know it, thin water stays for ever and lava is a picture. SP7e closes those three gaps. After it "the app is a complete explorer and editor with caves, entrances and real water" (M §10, the MVP line).

**Goals**
- G1. Every edit, by click or by tool, wakes the fluid around it, and only where there is fluid.
- G2. Undo of a tool's step always works unless someone changed the blocks by hand.
- G3. Dry rooms under permanent water, by click, Cut and Move alike (U3).
- G4. Thin resting water goes away, with the count of volume still exact.
- G5. Lava moves, always comes to rest, and neither appears nor vanishes uncounted.
- G6. Lava and water never lie side by side for long where the player has touched them.
- G7. A saved world survives: old worlds open here, and older builds refuse new ones instead of damaging them.

**Non-goals**
- Generated contacts turned to rock by the generator: SP8b.
- Lava damage, fire, sound: SP8c, SP12 or never.
- Lava pushing the player, boats, items carried by water.
- Touch controls (backlog). "Lagos como Minecraft" (backlog, P5).
- Levelling resting water better than today (backlog entry stays).
- A new look for finite water.

**Anti-goals: it is a failure if**
- an untouched world, new or saved, moves, dries or reacts by itself;
- a dry paste with no fluid near wakes the sim;
- lava never rests, or a pool of either fluid grows from nothing;
- a dry room fills with its walls closed;
- an older build deletes a player's blocks;
- a gate is loosened, a sample cut or a CI job added to make this fit.

## 5. Approaches

### 5.1 Lava (the user's choice)

| | a. Water's full model | **b. Thick lava (chosen)** | c. Endless natural lava |
|---|---|---|---|
| Huge pools | never run out | never run out | never run out |
| Small pools | drain level, with a drain map | drain, leave an uneven crust | never run out |
| Bucket lava | finite | finite | finite |
| Gains | one model for both fluids | feels like lava; one third of the rules to carry over; easy to prove at rest | least work |
| Costs | the drain map, its search and its memory for a second fluid; at 1.5 s a step a pool takes minutes to level | a second, small rule; a hole does not empty a wide shallow pool | a hole in a 10-block puddle pours for ever |

The controller recommended b and the user picked it ("El b"). On default (120 regions, 12 seeds) endless pools are 3.5 % of the bodies, 75 % (71-78) of the volume and 55 % (49-60) of the still open surface. The other presets read about half of the surface too. So c would have changed about half of the open surface. That a player notices is a judgement: the scan did not measure whether a cave can be reached, and nothing moves until it is touched.

### 5.2 The engine (builder's call)

1. **Chosen: extend the running sim.** One queue, one clock, one commit, one saved list of ticks. A lava voxel takes its own branch in the stepper (`src/sim/lavaStep.ts`, new); the permanent rule (`localFlow.ts`), the upstream walk (`flowWalk.ts`) and the classifier (`permanence.ts`) take the fluid type as a parameter.
2. Rejected: a second engine for lava. Reactions need both fluids read at the same moment and written in one commit. Two queues would need an order between them, two sets of saved ticks and two caps.

Reason: the queue, parking, saving and failure paths are the costly, proven part. The rules are the small part.

### 5.3 One sub-project or two

The controller proposed two: tools, thin water and bucket first, lava second. The user chose one (U2). What it costs: a longer branch, and one exit for everything. What this design does about it: blocks A and B of §17 are complete by themselves and are pushed green in order, so the branch is usable at each block's end. Only the exit, the laptop measuring and the merge are shared. Reactions and moving lava (block C) cannot be left half done, because moving lava needs an answer when it meets water.

## 6. The tools and the water

### 6.1 Ticks for paste, cut and move

- A bulk edit wakes fluids as a click does (S7c §6.1, S7f §7.4). The `still` flag keeps its other meaning, "user water becomes small water", and stops meaning "wake nothing".
- Pasted springs and falls are small fluid (P4): bit 7 is set on water today (S7c §6.3), and now on lava too (§12.3).
- **Ticks and the undo rule of §6.3 land in the same push.** Ticks alone would make almost every undo of a paste near water refuse.
- **A tool's edit compares as its undo does** (builder's call). Today paste, cut and move carry the exact byte that was read a moment before, and any changed fluid byte refuses the whole batch. With moving fluid that would refuse them at random. So they carry the tool flag of §6.3 and use its table: a moved fluid, a washed torch or new rock is accepted, a block changed by hand is not. The step records the value really replaced. Test: cut a box while water runs through it.
- Cost to know: 32,768 voxels need at least 6.4 s at 256 a tick. The bench's sealed water paste (64 × 64 × 8, with its shell) is 43,008 evaluations, 168 ticks, 8.4 s (arithmetic). The master's "8k cap" is wrong and is corrected (§22).

### 6.2 The wake lever: nothing where no fluid is near

Today every edited voxel schedules itself and 6 neighbours, whatever they hold, and an undo also reads up to 82 voxels for each edit (`wakeSet`). In the bench's paste leg this keeps the sim at its cap for about 90 s with no water near (S7c §17).

**Rule (builder's call).** For a whole batch, in one read section:
1. Know which voxels hold fluid, before or after the edit. As built, this is kept for each 16³ section, made as the batch reaches it, and never over one box round the batch, since a move's source and target can lie far apart. A section that holds no fluid, with none in the 26 around it, is skipped whole.
2. No fluid marked: schedule nothing. This is the common case and costs one look per section.
3. Otherwise an edited voxel schedules its 7 voxels only when some fluid lies within 2 steps of it (25 voxels), and asks `wakeSet` only when some lies in the set's own reach (4 sideways, on its layer or the one above).

It covers clicks, tools, undo and redo alike. Fluid means water or lava.

*Example.* A stone house is pasted on dry grass 20 blocks from a lake: no tick. The same house 1 block from the lake: only the cells within 2 steps of the water wake.

*Known difference from today:* an old dry pocket 3 or more steps from an edit, beside old water, may not be woken by it, where today a chain of looks can reach it. It wakes when touched nearer. S7c §8.2's case (the block beside the pocket) still passes, because the water lies within 2 steps.

**Decision rule.** Before the lever, task 1 records the undo's profile. After it, an undo over 9 columns must read at or under SP7d's 102-108 ms and over 22 columns at or under 186-196 ms (today 179-204 and 274-292). If not, the profile names the next cause and it is fixed or written down.

**Read (2026-12-26, §24.6):** 101.6-104.6 ms and 177.3-181.1, within the rule. The four figures above are the sim's edit time (`editMs`), as the cells of SP7d and SP7f hold them. By the whole reply (`replyMs`), which the plan's table and the early readings used, it reads 105.3-109.3 and 180.0-184.8.

### 6.3 Undo and redo of a tool's step

**What a step stores.** Today: each changed cell with its entry before and after. New: an optional mark `tool: 'paste' | 'cut' | 'move'` on the step, saved with it. Five places rebuild a step from its edits alone and must keep the mark: `normalizeStep`, `createStepIds`' `recordOf`, `writeRecord`, `historyOps` and `migrateHistoryFluid` (`src/persist/saves.ts`). The mark is tested through flush, reload, backup, export and import. Cells equal to the target are already left out of a paste. As built, every edit that changed nothing is left out of its step, a click's too, and an action that changed nothing records no step.

**What the undo accepts.** For each cell, let E be the value the step left and N the value there now. Where the step left no entry, E is the **generated** value, read by the sim. (Today the page sends the value it reads at that moment, so the sim would compare the world with itself and accept anything. Most cells of a cut above ground are like this.) The cell is accepted when any of these holds:

| Case | E | N |
|---|---|---|
| nothing happened | E | E |
| fluid came, went or changed level | a block state | the same block state with any fluid byte |
| a torch was washed away | a `displace` state | air, with any fluid |
| fluid turned to rock | air or a `displace` state, with or without fluid | obsidian, cobblestone or stone |

Anything else is a real change by hand: the whole step is refused, nothing is written, and the step is dropped as today.

**What it writes.** Exactly the entries from before the step, bit for bit. The sim is not rewound. The cells wake the fluid around them by §6.2.

**Redo** uses the same table with the two sides swapped, and writes the after-entries: where the step had no entry before, E is the generated value there too. Redone pasted water starts to flow again.

**Click steps** keep today's exact rule (U5). So do steps saved before SP7e: they have no mark, and their water had not run.

**After a reload** the step is the same: the mark is saved, and the comparison reads only the world.

**How it travels (builder's call).** The edit gains a flag, bit 2 of the packed flags byte beside `PACKED_STILL`, and a bit 3 for "E is the generated value"; the message guard (`packedOk`) allows both. Paste, cut and move send the first flag too, for the comparison of §6.1. The sim does the comparison in `validate`, where the current value is read under the lock. The page's early check `filledSince` is skipped for marked steps. For click steps it stays and learns two more cases, lava that came back and rock that formed; today it knows only water, and such an undo would lose the lava without a notice.

**Notices**
- Tool step refused: "Can't undo there: the blocks changed". Same with "redo".
- Click step refused by a fluid: today's "the water has moved"; the new "the lava has moved"; and "it turned to rock" when the cell is now obsidian, cobblestone or stone where fluid was expected.

**Known limit.** A stone placed by hand in a cell where the step left air or fluid looks like rock made by a reaction, and the undo overwrites it. It is reachable only when that hand edit has already left the history, since the history undoes the latest step first (a refused undo drops its step).

*Worked examples*
1. Paste a 3 × 3 × 1 slab of water on a hill. It runs down. Undo: the 9 cells become air again; the water down the hill stays.
2. Cut a box of lake water, the lake flows in, undo: the cells get their old bytes back. The lake is fuller by what had flowed in. The volume tests count an undo as an edit, not as drift.
3. Paste a hut with a torch beside a stream; the stream washes the torch away. Undo: accepted. Redo: the hut comes back with its torch, and the stream takes it again.
4. Paste a hut, then replace one wall block by hand; that click's own undo is refused and dropped. The paste's undo is refused too, "the blocks changed".

### 6.4 Dry rooms: when permanent fluid comes back

**The rule (U3), for water and lava.** When an edit empties a voxel whose generated value is standing permanent fluid, that fluid comes back in the edit only if:
- (a) the voxel is **a spring's own voxel**, or
- (b) at least one of its 6 neighbours holds a **standing permanent source of the same kind** once the edit is done.

Otherwise the voxel is left dry. A click uses both for both fluids. Cut, Move and a paste of air use both for lava, and only (a) for water (the table below).

**(b) over many cells at once** (builder's call). A source that the same batch takes away does not count. So the cells that come back are found from the outside in: first those that touch a source the batch does not write, then those that touch one that came back. The order of the edits cannot change the result. A closed dry room has no such source outside its walls, so it stays dry. A box that takes a whole pool leaves it dry too.

**A spring's own voxel** (builder's call, the safer of two tests in the recon): the generated value is a source, the cave byte is 0, and the generated voxels above and below are rock. `springOutlet` alone fails for two springs side by side. The test reads the voxel's own generated column and no class, so (a) also works while classes are unknown (§12.4). A one-high slit of lake or sea water under rock passes it too: a wrong hit only refills, as today.

**When the class is unknown for (b).**
- **Water:** as today (S7c §3.2). The voxel stays dry, and the ticks bring water in later.
- **Lava** (builder's call): no tick can bring a lava source back, so the voxel must not be left dry by mistake. The sim refuses the whole batch as `regenerating`, the answer the page already gives for a column still being refilled (a new value in the sim's reply). It refuses only when a cell generated as standing lava, not a spring's own, touches a standing generated lava source and its class is unknown. By reading, that happens only between an Apply and its resume (§12.4): the class of a standing source needs its column's 3 × 3, which every accepted edit already has.

**By way of editing**

| Action | What it writes in an emptied cell | Then |
|---|---|---|
| Break by click | (a) or (b), else air | wakes the fluid around |
| **Cut**, any cell but the next row's | air, as today; at a spring's own voxel, the spring (point B) | the ticks bring the sea back from the box's sides, if they are open |
| **Cut**, a cell generated as standing lava, also when it is already dry | (a) or (b), else air (new) | nothing to bring back; the lava around flows in where the pool is small |
| **Paste** of an air cell, where it changes something | the same as Cut | the same |
| **Move**, a source cell whose generated value is a block or dry air | the generated value, as today | |
| **Move**, a source cell whose generated value holds water, of either class | air (new); at a spring's own voxel, the spring | the ticks bring back what touches it |
| **Move**, a source cell whose generated value holds lava | as Cut (new) | as Cut |
| Undo, redo | the stored entries, exactly | |

**Why a spring needs its own line.** No tick can bring it back: a dry source no longer counts as one (`standingProto`), a new source needs two beside it (`ruleOffers`), and rock surrounds a spring.

**Why endless lava comes back in the edit and the sea does not.** Water makes a new source between two others, so an open hole in the sea closes by itself. Lava never does (§9.3). With air alone, a cut box in a lava pool would keep flows of 6/8, 4/8 and 2/8 up to 3 blocks in from each side, and its saved entries, for good, while a block broken by hand in the same place gives the pool back. U3 and G3 ask for one rule. A rule in the ticks was rejected (builder's call): it would touch the local rule, the wake set, the return to the generated state and the saves, and it would fill a dry room for good through one opened wall.

*A limit, and a cost.* Taking down the walls of a dry room by hand gives back only the walls' own voxels: lava runs in up to 3 blocks, and the room's inside stays a dent. A Cut over the whole place closes it, which is why Cut also sends its cells that are already dry, when they were generated as standing lava. The cost: the class is asked at the edit, one search for each column, then kept. What that adds to the largest cut is read in task 17, against the 2,000 ms of §14.

**Move's rows** amend S5c §2.4. Today it writes the generated value, which would pour the sea into a whole dry room. Small generated water is left dry too, because writing it back would create volume (builder's call, the same reason as S7c §3.2).

**Untouched fluid in a moved box.** Today `moveBatch` sends no edit for a source cell that still equals its generated value, so untouched water stays and the copy is added. New: every source cell outside the target that holds fluid now, or whose generated value does, gets its edit (`revert` with `still`, the message as it is), and the sim writes by the table. These edits count in the limit of 32,768, so a move out of deep water reaches it sooner. An edit that changes nothing is left out of the step.

This also fixes a case nobody had named: breaking a torch or a ladder in a room made with Cut brings the sea back at that spot today.

**Cut in the open sea.** Each layer fills from its corners: a dry voxel with two standing generated sources beside it and rock or a source below becomes a source again (S7c §3.6). It should end exactly as generated, with no entries left (by reading; not tried).
**Decision rule (task 6):** a 16 × 16 × 16 cut in open sea, in Node. It must end with 0 entries. If it does not, Cut and Move use (b) for water too. The code is the same as lava's.
*Known limit, by reading:* a cut dead end one block wide in a flooded cave has only one source beside it, so it gets running water, not a source, as S7c's rules give any hole there. A click gives the source back.

*Worked examples*
1. A 5 × 5 × 3 glass room on the sea floor, emptied with Cut. Place and break a torch inside: dry. Today: water.
2. Break one wall block: the voxel touches the sea, so it becomes sea, and water flows into the room.
3. Put the wall block back: the water inside is what already came in. It was fed by the sea, so it recedes.
4. Place a block on a spring's voxel, then break it, cut it or move it away: the spring runs again. A test does each, with one spring, with two side by side, and with the classes unknown.
5. A 16 × 16 × 8 box cut from an endless lava pool: every cell is lava again in the same edit, no entry is left and nothing moves. The same box with walls round it: dry. Break one wall block: that voxel is endless lava, and lava runs up to 3 blocks into the room. Put it back: the lava recedes.

### 6.5 Torches and other `displace` states

- **Rule (U4).** Whenever the sim writes a fluid into a voxel whose state is `displace`, the state becomes air in the same write. Today that is `torch` and `wall_torch`. A ladder is `hold` and stays.
- One helper does it, used by every place where the sim writes a fluid (fall, share, drain move, permanent flow, and lava's). A test lists the writers so that a new one cannot skip it.
- Nothing drops; there are no items.
- The settle keeps its own behaviour: the generator places no torches.
- The light goes with the torch, by the relight that any block change gets.
- A click still refuses to place a torch in a fluid, as today.

*Example.* A stream reaches a cave corridor with three torches: each goes dark when the water reaches its voxel, one block each 0.25 s.

## 7. Thin water dries

### 7.1 The rule (U6)

- **What dries:** small water that holds 1/8 or 2/8, is not falling, and whose byte differs from the generated one (bit 7 aside). Never permanent water, never generated thin water that nobody changed, never lava.
- **At rest** means: an evaluation of the voxel changed nothing, and no tick is pending for it.
- **The timer.** Such an evaluation starts a timer of **600 ticks (30 s)** if the voxel has none. Any write to the voxel cancels it. When it runs out and the voxel is still thin and at rest, one eighth goes. If one is left, a new timer of **200 ticks (10 s)** starts.
- Taking an eighth is an ordinary sim write: it wakes the 6 neighbours, so thicker water beside it can flow in. That is why a shallow pond dries as a whole and a deeper one stays.
- The numbers live in `src/sim/simLimits.ts`: `EVAPORATE_MAX_EIGHTHS` 2, `EVAPORATE_REST_TICKS` 600, `EVAPORATE_STEP_TICKS` 200.
- **Spread (builder's call).** Timers end on water's 5-tick grid, plus 0, 5, 10 or 15 ticks by position (`(x + z) & 3`), so that a wide film does not fall due in one tick. An ended timer puts an ordinary tick in the queue, under the shared cap. **It stays in its table, as ended, until the write that takes the eighth is committed.** So neither a save in between nor a refused commit starts the 30 s again.

### 7.2 What stays and what goes

As the engine reads it. In a walled basin the buckets are poured in one step on its first cells, x first, then z; on open ground, in a square:

| Walled basin | Water | What is left |
|---|---|---|
| 3 cells in a row | 1 bucket | nothing |
| 3 × 3 | 3 buckets | nothing |
| 3 × 3 | 4 buckets | nothing |
| 3 × 3 | 5 buckets | all of it |
| 5 × 5 | 8 buckets | nothing |
| 5 × 5 | 12 buckets | nothing |
| 5 × 5 | 15 buckets | all of it |
| open ground | 1, 4 or 16 buckets | nothing |

A full bucket stays in a hole of 1 or 2 cells.

Water at rest keeps a slope of up to 1/8 a block, so a pool holds only when every cell rests at 3/8 or more. That depends on where the buckets go, not only on how many they are. In a 3 × 3 with 4 buckets, 88 of the 126 placements hold; in a 5 × 5, 16 of 40 random ones with 12 buckets, and 39 of 40 with 15.

*Worked example.* 3 cells in a row, one bucket: 3, 3, 2 eighths. After 30 s the third cell goes to 1; its neighbour now has 2 more, so it gives one: 3, 2, 2. The thin cells go on, the thick one keeps feeding them, and all three end dry.

**Beside permanent water** nothing special is needed. The sea offers a dry or thin neighbour on its own level a fuller flow, which replaces the film (S7f §7.1). A film one step higher, on the bank, dries by its timer.

### 7.3 Counting and rest

- A new counter, `evaporated`. The volume check becomes: volume at the start = volume now + absorbed + evaporated + turned to rock (§10.5). `F1.volumeDrift` stays at 0.
- `pendingCount()` and `nextDue()` keep their meaning: ordinary ticks only. Timers have their own `nextTimer()`. So "at rest" still means "nothing moves", and the HUD's figures do not count films that wait.
- **The loop** (`createSimLoop`) stops today when `nextDue()` is −1, so a lone film would never dry. New: with only timers left it sleeps until the next one, then moves the clock forward by the whole ticks that passed. An edit in between wakes it the same way. A drying film costs no tick while it waits.
- `F1`'s existing rest fixtures keep their inputs and bounds, with drying switched off by an engine option that only tests set. Without this, `F1.restTicks` would read a different thing: drying `lakeRimWide` takes 93,130 ticks (read) against its 8,235 to rest and the bound of 20,000. **`F2` and the bench's `sim.tick` run with drying on, as shipped,** so the speed gates read the engine the player gets.
- **Drying must end.** By arithmetic an eighth waits at most 620 ticks after the last write (600, the spread, one step). So a fixture must be finished within 620 ticks for each eighth it starts with, plus its ticks to rest; past that `F1.dryRest` reads a failure. CI runs small basins (§7.2's table); `lakeRimWide` with drying on is on the full tier only.

### 7.4 Saving the timers

- A timer is saved in the column's trailer beside its ticks, as the same 6-byte record with **bit 17 of `packedPos` set** (a spare bit); an ended one has offset 0. A flush encodes the columns that hold timers again whenever ticks ran, as it does for pending ticks; otherwise the file would keep the wait of its last save. Records stay in ascending order of the whole `packedPos`, so the ticks with neither an age nor lava's turn (§9.7) come first, then the timers, then the other ticks. If a column passes 65,535 records, every tick is kept before any timer; a dropped film dries when next touched.
- A timer outside the simulated area stands still, as ticks do, and goes on when the column comes back.
- **Nothing starts by itself (P3).** Loading creates no timer. A film in an older world has none until an evaluation reaches it. So an old world dries only where something is touched.
- Memory: one map entry per thin resting voxel. A 32,768-voxel paste spread thin is about 1-2 MB (estimate) and goes back to 0 as it dries.

### 7.5 The bucket's film

- **Judge it after evaporation**, as the backlog says. Before (S7d's diagnosis): with no take, all 75 pours on a big lake's bank left water. After a take on the poured voxel, 4 of 75 left a 1/8 film; on another wet voxel, 51 of 122.
- **Decision rule (task 9), read and closed.** Run those cases again in Node with drying on. All must be dry within 60 s of the last movement. Then:
  - all dry: `GATHER_RADIUS` stays 2, and the user judges the wait in the final check;
  - some stay wet, or the user still finds the film annoying: `GATHER_RADIUS` goes to 4, which read 0 of 75 and 0 of 122 on the prototype, with the gather's own tests moved. Nothing else is tried in SP7e.
- **What was read:** every film dries in the end, but not all within the 60 s. Of 75 pours left alone, 37 were dry 60 s after the water came to rest, 30 more at 62 s, 3 at about 70 s and the last 5 at 91-92 s. After a take, 1 of 63 and 1 of 122 were still wet at 60 s. So `GATHER_RADIUS` is 4.
- **The user accepted the wait over the 60 s** (2026-12-26: "Elijo a sobre los 60 s del secado"). The drying times stay as they are, and nothing more is built.
- **At the final check (2026-12-28)** the user does not much like that the film stays about 30 s; not blocking (§24.8). The reach is 4 already, so it goes to the backlog.

### 7.6 Buckets and lava

**Where a full bucket pours (builder's call).** Today its ray passes through every fluid and pours across the face of the block it hits. Over a pool that replaces the lava at the pool's floor, out of sight. New, for both full buckets: the ray also stops at the first **lava** voxel, and pours into the voxel in front of the face it entered by. It still passes through water. With the eye inside lava it passes through lava too, as today. It is a third mode of `raycast.ts`, read through the reveal's mask like the others.

| Action | Rule | Status |
|---|---|---|
| Lava bucket on air, or on lava | 8/8 of **small** lava. On top of a pool it runs over the surface, or falls into the pool where there is room; endless lava absorbs it. | finite: the user's (U8) |
| Lava bucket aimed through water | replaces the water voxel at the bottom, as today. It touches water and becomes obsidian. | by §10 |
| Water bucket on lava | 8/8 of small water on top of the lava. The lava under and beside it hardens. | by §10 |
| Either bucket where its own fluid already is | nothing changes, as water on water today | builder's call |
| Take from small lava | up to 8 eighths within `GATHER_RADIUS`, one undo step, as water (note below) | builder's call |
| Take from endless lava | the pool stays full, the bucket fills (§7.7) | the user's (U9) |

Undo of a bucket is a click step: today's exact rule.

**Taking a poured bucket back.** At rest it covers seven cells (§9.4, example 1). With `GATHER_RADIUS` 4 (§7.5) a take aimed at any of the seven gathers all 8 eighths and the bucket fills. Water poured on level ground rests in the same seven cells and does the same.

### 7.7 The empty bucket fills

Today a take never changes the hotbar: the empty bucket stays empty, and on permanent water nothing happens at all.

| The empty bucket on | The world | The bucket | Status |
|---|---|---|---|
| Endless water or lava (sea, river, sea-connected cave, spring and its flow, endless pool) | nothing changes, no undo step | becomes a full bucket of that fluid | the user's (U9) |
| Small water or lava, 8 eighths gathered | loses them, one undo step, as today | becomes full | builder's call: the same act must not behave in two ways |
| Small water or lava, fewer than 8 eighths gathered | loses them, as today | stays empty | builder's call: a film can still be wiped with click after click, and a film is not a block |
| A take refused for any other reason | nothing | stays empty | |

- **The sim still writes nothing** for endless fluid. Its reply `permanent` is what tells the page to fill the bucket; for lava the same reply is added with endless lava (task 17). A voxel whose class is not known yet also answers `permanent`: the bucket fills there and nothing is drained.
- **Small fluid:** the page must learn how many eighths the take gathered. The plan says how the reply carries it.
- **The change is made when the reply arrives**, in the slot that made the take, and only if that slot still holds the empty bucket.
- **A held button stops there.** With "Hold mouse button to repeat" on, the next repeat would pour the fluid straight back.
- **Pouring (the user's, 2026-12-25: "Sigue con a como estaba escrito").** A bucket filled in the world goes back to empty when it is poured, so taking and pouring can go on without the palette. The palette's buckets never run out, as today. The slot keeps a mark for it, which an older build reads as a plain full bucket. *The other choices:* every bucket empties when poured, or none does.
- Undo and redo change the world, never the hotbar.

## 8. The current's push

- **What pushes (U7):** a water voxel that is falling, or whose level is not 0. Sea, rivers and lakes stand at level 0, so they never push.
- **Direction in a stream.** For each of the 4 sides holding water that does not fall: the difference in eighths, this voxel minus that one, along that side. A side that is dry, open, and has water right below counts with this voxel's full volume (the lip of a fall). The sum, made one unit long, is the direction. Zero means no push.
- **Small water** (bit 7) counts a side only when the difference is **2 eighths or more**; at the lip of a fall it counts only from a volume of 2 eighths. Resting small water differs by 1 at most where it can share, so a pond at rest almost never pushes. The exception is small water that rests uneven (SDD rulings R45, in the backlog): 2 eighths or more at a dry lip, or beside water that differs by 2 or more.
- **Falling water** pushes straight down.
- **Strength:** the mean over the water voxels the body touches, at most one unit, times **0.014 blocks per tick each tick** (Minecraft's figure, from memory; in `src/player/walk.ts`).

| In water, blocks per second | No current | With it |
|---|---|---|
| Carried, doing nothing | 0 | 1.4 |
| Swimming sideways, against | 2.0 | 0.6 |
| Swimming sideways, along | 2.0 | 3.4 |
| Sinking, in a fall | 0.5 | 1.9 |
| Space, in a fall | 3.5 | 2.1 |

By arithmetic from today's drag. A player can always climb a fall and leave a stream.

- **Where:** whenever the walk treats the body as in water, walking or swimming. Ankle-deep water (`FLUID_WADE_DEPTH`) does not push. A ladder keeps its own limits.
- **Never:** while flying (P6), in lava (P6), or while the pointer is free, so that an open menu does not let the player drift (builder's call).
- **Reads through the reveal's mask** (`src/ui/world/frameStep.ts`): water not yet shown does not push. The walk now reads bit 7 for this one thing; S7c §2.2 is amended.
- The walk allocates nothing today, and that test stays.
- **Decision rule:** the strength is judged by the user in the final check. If it feels wrong, the one constant moves (0.007-0.020) and the table is written again.

## 9. Lava moves

### 9.1 Kinds

| Lava | Kind |
|---|---|
| Lava springs | endless, always |
| A generated pool: more than 1,000 voxels, or not fitting the 3 × 3 window of every column it occupies | endless (R-A') |
| Any other generated pool | small |
| Generated flows and falls | the kind of what feeds them, by the upstream walk (S7f §7.2) |
| Bucket, paste, move | small |

- The search over a body walks standing lava only. R-A's third test, "joined to open water", never applies to lava.
- On default 141 of the 365 endless pools hold 1,000 voxels or fewer and are endless by their footprint alone (`lava-scan-check.md`).
- The class is asked at the first touch, as for water, with the same search budget and the same wait when a column is missing.

### 9.2 The clock

- Water's steps are 5 ticks long, since a step with more than 256 voxels due runs on into its next ticks. **Every sixth is lava's step:** the ticks where floor(tick ÷ 5) is a multiple of 6, so 30-34, 60-64 and so on.
- On any other step a lava voxel **checks for water only** (§10) and is scheduled again for lava's next step.
- A dry voxel takes water on any step, and lava only on lava's. If lava is offered to it on another step, it too is scheduled again for lava's next step. So is a neighbour that a probe finds about to change by lava. Without this a flow would stop after its first voxel.
- **When a step is full** (1,280 places), lava's work moves to the next *lava* step with room, never to a water step in between, where it could not act. A full lava step still takes up to 160 entries of lava's turn (`LAVA_STEP_PLACES`, §9.7), so lava moves on only once those places are taken too. It keeps the step it first asked for (§9.7). Test: a lava front of more than 1,280 voxels by itself, and one beside a flood.
- **Saving the phase (builder's call).** Saved offsets are counted from the last multiple of 30, not of 5. The record's bytes do not change, and an older save's offsets stay valid. A load works as today, at tick 0, which is a multiple of 30. After the first `setDisc` has sorted the ticks, the clock moves forward to the last multiple of 5 before the first thing due, timers included. Nothing is due in the ticks it skips and nothing is re-based, so both fluids keep their phase and nothing waits longer. Ticks of columns outside the simulated area keep their raw delays, as today. *To prove:* `DT1`'s reload leg with lava in it, compared at the same sim time (§15).

### 9.3 Endless lava's flow

The local rule of S7f §7.1 with lava's numbers, which the generator already uses (`ruleOffers`): step 2, last level 6, search for a drop 2 blocks away. So levels 0, 2, 4, 6: 8/8 at the source and 6/8, 4/8 and 2/8 beyond, 3 blocks of reach on level ground, counted again after each fall. Two lava sources never make a third, so a lava source that is gone comes back only by an edit (§6.4).

- **Block it** with a stone and it recedes, one level per 1.5 s. **Free it** and it comes back. Its steady state is the generated one, and the entries go.
- Endless lava replaces small lava when it brings at least as much; what was there is counted as absorbed.
- The upstream walk uses the same step, last level and 3-block reach.

*Worked example.* A block is broken in an endless pool's bank, above a flat floor two blocks lower. At 1.5 s the hole holds 6/8. Then it falls 2 blocks (3 s) and spreads 3 blocks from the landing (4.5 s). Plugged, all of it is gone about 10 s later.

### 9.4 Small lava: fall and share (U8, U10)

A voxel p holds n eighths. On lava's step, reading current values as small water does (S7c §3.4):
1. **Fall.** The voxel below is dry and open, or small lava with m < 8: move min(n, 8 − m). It holds endless lava: all of p goes in and is counted as absorbed. It holds water: §10.
2. **Share by eighths.** With what is left, while p holds at least 2 eighths and some side is dry and open, or small lava, holding at most (p's current volume − 2): give **1 eighth** to the emptiest such side; ties go W, E, N, S. Endless lava and water are never sides.
3. Nothing else. No search for an edge, no drain map. A voxel whose falling bit has become wrong, because the block below it changed, is written again with the right one, as water does.

`shareEighths` does step 2 as it is: it is water's share. The size of a share is one constant, `LAVA_SHARE_EIGHTHS` = 1. What makes lava thick is the rest: a clock six times slower, and no search, so it holds a slope that water would leave.

**Why eighths.** With coarser shares a real small pool hardly drains: the decision rule below was read, and the user confirmed its result (U10). Small lava can so stand at any of the eight heights, where generated lava has four. By reading, the fluid byte, the mesher, the light and the ghost take every level already, since water uses them all.

**It conserves volume.** Every move takes from one voxel what it gives to another; whatever leaves is counted (absorbed, turned to rock).

**It always comes to rest.** Order the states by: total small volume, then total height, then the sum of the squared volumes. None of the three can go below zero.
- Being absorbed or turned to rock lowers the first.
- A fall keeps the first and lowers the second.
- A share keeps the first two. Giving 1 from a to b with b ≤ a − 2 changes the squares by 2(b − a) + 2, which is −2 or less.

So each move lowers the triple, and it cannot go on for ever. A turn that is held back moves nothing, and §10.2 shows that those end too. Water needs a fourth quantity only for its drain map (the comment in `fluidSim.ts`), and lava has none.

**At rest:** neighbours on one layer that could share differ by 1 eighth at most, and nothing has room below. The thinnest layer is 1/8. It stays, it glows and it does not dry.

*Worked examples* (by a model of the rule in the engine's order)
1. **A bucket on level ground.** First step: p 2, W 2, E 2, N 1, S 1. Second step: W and E give 1 outward each. At rest after 3 s: p 2, and 1 in each of W, E, N, S and the second cells W and E. Seven cells.
2. **A bucket on a step.** 8/8 beside a one-block drop at E. First step: p 2, W 2, E 2, N 1, S 1. Second step: E's 2 fall, and W gives 1 outward. Third step: p gives its last spare eighth to E, which falls one step later. At rest after 7.5 s: 5 eighths above, in p, W, W's west side, N and S, and 3 below, 1 in each cell. Lava does not look for the edge.
3. **A row of 8 full cells, open at one end** over a shaft with room for all that leaves. At rest from the opening: 1, 2, 3, 4, 5, 6, 7, 8. Seven cells went down.
4. **A pool 3 × 3 × 2, a block broken in its floor's centre over a shaft.** The centre column falls and the upper layer empties. On the lower layer the 4 sides end at 1 and the 4 corners at 2: 12 eighths of the 144.

**How far and how long** (the same model). In a pool one block deep, a cell k blocks from the hole, counted along the two axes, rests at k eighths, up to 8. A deeper pool leaves a slope of about one block in seven. On the 52 real pools below, opened with the lava led off at the hole, the median time to rest is 2.5 minutes, the 90th percentile 14, and the longest 2.3 hours (820 voxels). The most evaluations in one step were 1,022 of the 1,280 places.
- That it ends is shown by the proof above, not by a limit in ticks. `F1`'s 20,000 ticks (§15) hold for its fixtures, the slowest of which takes about 6,700. Five of the 52 pools would pass them, so no real pool becomes a fixture.
- *Known effect:* a small pool's generated flow (8, 6, 4, 2) spreads on to 1/8 once touched. Untouched it stays (P3).
- *Known effect:* while a pool drains, a cell at the lip or in the fall can be lava on one step and dry on the next. The user judges it at link 8 (§20).

**Decision rule (task 3), read on 2026-12-25 and closed.** A throwaway model of steps 1-2 ran on 52 real small pools with 9 or more open voxels, opened in the bank at the lowest layer. The rule: if the median share of the volume that stays above the level of the break is over 50 % with shares of a quarter, lava shares by single eighths with water's gap of 2.

| Median share that stays | The lowest layer counted | Without it |
|---|---|---|
| By quarters | 95 % | 68 % |
| **By eighths** | 71 % | 19 % |

Both readings were over 50 %, so the rule gave eighths. With the shaft right outside the bank they part (67 % and 31-36 % by quarters), so it went to the user, who confirmed eighths (U10).

### 9.5 The marks in the byte

Bit 7 (small) becomes legal on lava. Bit 6 has two meanings that collide on lava, because generated contacts *are* lava with bit 6 (S7f §6.1). The cure:
- **"Contact" is read from the generated byte only**, never from the current one.
- When endless lava writes a voxel whose generated kind is endless, bits 0-5 equal to the generated ones, it writes the generated byte exactly, contact mark included. No entry remains.
- Where the generated lava there is small, it writes bit 6 **opposite** to the generated byte's. So the byte differs from the generated one and reads "endless here", as water's mark does.

### 9.6 Light and the reveal

- Lava gives light 15 at any level. So light changes only when lava enters or leaves a voxel, not when its level changes.
- The falls of lava springs are already revealed at 30 ticks a step (S7b). The sim starts from the shown state, and each sim write ends the reveals of its column, as for water.
- **The cost of a lava front in light and meshes has never been measured.** No bench row covers it.
  **Decision rule (task 20):** a recorded Node row, a tick with its relight, for a lava front in a dark cave and for a contact group. The mesh time is read once in Chrome, by hand, outside the gated script. If the tick passes 4 ms at p95, lava's writes of one step are committed over its 5 ticks, which the engine's open steps already allow. The p95 is taken twice, over every busy tick and over the ticks that commit lava, and the larger decides: small lava's long, quiet end would hide the front in the first.
  **The rule fired (2026-12-26, Task 46; the figures in §14), and what was built is narrower than "lava's writes over 5 ticks":**
  - Only a lava step with entries of lava's turn due is spread. Each of its 5 ticks takes an equal part of what is still due, not under 32 evaluations (`LAVA_TICK_MIN`).
  - A tick of a lava step commits before the step's end only when it wrote lava. Water written in that step by then goes with it.
  - It stays one step: its evaluations read the start it opened at, and the autosave, a backup or a move of the simulated area waits for its end (an edit, or the save as the page hides, closes or leaves, commits it at once and ends it: SP7c spec §4.2). Water's own steps still commit once.
  - One natural pool still reads 4.41 ms at p95 against the 4 of this rule. The user accepted it on 2026-12-26 ("Me parece bien 1a y 2a"); a cheaper relight is in the backlog (§14).

### 9.7 One cap, fair shares

- Both fluids share the 256 evaluations a tick and one queue. What has waited longest goes first (the order since 2026-12-23).
- **Decision rule (task 21):** a flood that holds the cap, with a lava stream beside it. If lava's wait passes 60 ticks (two of its steps) at p95, 160 of the 1,280 places of each **lava step** are kept for lava. If not, nothing is added.
  - **Read (2026-12-26, Task 47):** a stream 16 wide, beside the heaviest paste there is falling apart on a plain (32,768 voxels of small water, every step full), over 1,800 ticks. Lava's wait: **p50 90, p95 150, max 150 ticks**, so the 160 places are kept (`LAVA_STEP_PLACES`). With them: **p50 0, p95 89, max 175**, still above 60, and the stream reaches 317 voxels where it reached 176. What asks for lava's step now waits 1 tick at most. The rest, 131 of the 552 evaluations read, are checks for water that a change woke: they wait in water's queue, which the kept places do not touch, and happened to run in a lava step. All 131 fall in the first 1,800 ticks: a scratch probe over 3,600 ticks still counts 131, of 1,132 evaluations. So the p95 of 89 depends on the window read. Beside a paste of 16,384 voxels or fewer (2,048, 3,072, 10,164 and 16,384 were read) the p95 was 60 or less before the places were kept; with them it is 29 or less at the last three, and 2,048 was not read again. **The user accepted it on 2026-12-26 ("Me parece bien 1a y 2a"):** the 60 ticks of this rule are for entries of lava's own turn, which wait 1 tick at p95 and at most. The checks for water that a change wakes (p95 90, max 175) wait in water's queue. No code changed.
- **The flood that never ends** (backlog, 2026-12-23: with steps overfull, `deferDue` always puts the same southern voxels last): **fixed here** (builder's call). Lava makes overfull steps more likely. What is left over is ordered by the step it first asked for, then by place, so the oldest takes the first room. **That age is saved,** or a reload would run things in another order: the steps waited, up to 8,191, go in bits 18-30 of the tick's `packedPos`, which are free; bit 31 says that the tick waits for lava's step (added with the plan: without it, a lava step that was over-full when saved would go on in a water step after the reload). Older saves read 0 in both. A tick that parks drops both, saved or not. The synthetic flood in the backlog becomes the test, with a reload in its middle.
- **A cut cave stream under load** (backlog, same date): **measured, not fixed.** One longer Node run of `wallFront5` under the same load, recorded. If it ends, the entry closes; if not, it stays with the new figure.
- **Notes on columns left behind** (backlog, 2026-12-22, at least 130 KB each by reading): **fixed here**, because lava adds a second set. Columns that hold no tick and no timer and are more than 2 columns outside the simulated area drop their caches, at most 4 a tick, never one whose search is running.

## 10. Water meets lava

### 10.1 The table (P1)

| What meets | Result |
|---|---|
| Water on one of the 4 sides or above a lava voxel; the lava **stands**: an endless source, or small lava with 4/8 or more that is not falling | the lava becomes **obsidian** |
| The same; any other lava: flowing, falling, or a thin crust of 3/8 or less | the lava becomes **cobblestone** |
| Lava with water **right below** it, and none beside or above | the **water** voxel becomes **stone** |

- The water beside or above stays whole. Only the voxel below the lava is lost, as in Minecraft.
- **Stone goes by place, not by the flow rules** (builder's call). Those rules treat the sea as a wall for lava, so they never offer it a fall there; read from them, lava would lie on the water for good. The lava may be endless or small, standing or flowing. The water may be the sea.
- Test for **touching water**, not for the contact mark: only 29 % of the lava that touches water carries it (`lava-scan-check.md`).
- "4/8 or more" and not "exactly full" (builder's call): thick lava rarely rests at 8/8, and obsidian would almost never appear on a small pool. By the model of §9.4, about half of the lava that moved in a drained pool rests at 4/8 or more.
- Only fluid in air or in a `displace` state reacts, on both sides. Lava in a ladder's voxel does not destroy the ladder.

### 10.2 When, and what it reads

- A lava voxel checks at every water step on which it is due, so the reaction comes at most 5 ticks after the water, not 30.
- Stone forms on lava's step only: it stands for lava moving down.
- **What touches, and which rock forms, are read from the state at the step's start.** So the order inside a step cannot change the kind. The amount that turns to rock is read when it is written. If the lava has left the voxel, or the water below has gone, nothing is written.
- **Order:** the queue's own total order (due tick, chunk z, chunk x, index), so a run and its repeat give the same world. A voxel that turned to rock in a step takes no fluid later in that step.
- **Water and lava for one dry voxel: water wins** (builder's call), on lava's steps too. Water already wins on the other five steps of six, so any other rule would make the result hang on the moment of the click. Lava does not enter a dry voxel that water **is about to enter**:
  - endless water is offered to it; or
  - small water above it or beside it would give it something at that water's own next step. The sim asks the water's own plan, which writes nothing (`planFinite`), and only when such water is there. It reads current values, as every move of small fluid does.
- **Held-back lava wakes that water and the dry voxel, and asks again at lava's next step** (builder's call). By then the water has come in, or the world has changed, because woken water acts at a water step in between, or as soon as a step has room. So lava asks again only while something else moves, and it always comes to rest.
- **Water that would not enter holds nothing back.** A small stream that runs past, toward a drop with room, leaves its dry sides alone, even at 2/8 or more and even if nobody ever woke it. Lava enters beside it at its first turn and hardens there, by §10.1. No dry gap is left for good. *Not so over a full generated fall:* a full voxel below counts as no room, so when an edit wakes such a stream it finds no drop and takes its dry sides at tick 5, before any turn of lava's. The lava then meets that water, by §10.1.
- Water in a column that does not tick now takes no turn, so it holds nothing back. If the answer hangs on a class that is missing, lava waits asleep for that data, as water does.
- *Known effect:* a gap opened between endless lava and endless water fills with water, and the lava beside it hardens.
- The block change wakes its surroundings exactly as a placed block does, `wakeSet` included.

### 10.3 Generated contacts (P2)

- A generated contact is never scheduled by itself. An edit, or fluid moved by one, that wakes a voxel of a group turns it; its neighbours wake, and the group turns from there.
- Size: the largest group seen is 235 voxels on default and 276 on cave_heavy. A group with its neighbours is up to 829 and 897 evaluations, more than one tick's 256. If it turns one layer at a time, the widest layer seen is 18 voxels, about 126 evaluations (inferred). The cap holds in any case; what does not fit waits.
- `A2.contacts` counts the generator's output, so play cannot change it. It stays recorded, and SP8b takes it. The exit's "resolved" becomes a runtime check: after a touch, no lava that may react in the touched group still has water beside, above or right below it (§15).

### 10.4 Digging the rock, and standing in it

- Rock made by a reaction is an ordinary block and an ordinary entry.
- **Over a source:** §6.4 decides, for both fluids. Obsidian dug at an endless pool's surface touches endless lava, so lava comes back, and hardens again if water is there. Dug at a small pool: dry.
- **A spring that hardened** runs again when its rock is dug, since it is a spring's own voxel.
- **A player inside new rock** would be lifted by today's `unstuck` to the first free height, with no limit: from a cave, to the surface. New order (builder's call): up, at most 3 blocks; then, at the same height, the body's own cell first and then the 4 cells beside (W, E, N, S), its place in the cell clamped so that the whole body fits inside it; then, as the last resort, today's full lift, so that the player is never left inside rock. Tests: a corridor 2 high under solid rock, open and with the 4 cells closed.

### 10.5 Counting

Two counters beside `absorbed` and `evaporated`: `lavaHardened` (small lava turned to rock) and `waterPetrified` (small water turned to stone), in eighths. `absorbed` is kept per fluid. Endless fluid is not counted. When a commit is refused, all of them, `evaporated` too, give back what that commit held, as `absorbed` does today: the step's share, or in a lava step that has committed a part (§9.6) the share since its last commit; a test refuses one.

*Worked examples*
1. **Water bucket on an endless pool.** The water lands on top (§7.6) and spreads over the lava; each surface voxel it touches becomes obsidian. The lava below touches only rock, so one layer hardens. The water stays on top and, when thin, dries.
2. **A lava spring's stream runs into a lake.** The stream's end voxel becomes cobblestone. The stream stops there or finds another side.
3. **A lava fall into the open sea.** The sea voxel under it becomes stone. The lava now stands on it, one block above the water, with air beside it, so it does not harden. It spreads 3 blocks, and each voxel turns the water under it to stone: up to 25 blocks of stone with flowing lava on top. A fall that ends *inside* water, with water beside it, becomes cobblestone.
4. **One bucket of each, side by side.** Obsidian, and the water is still there.
5. **Lava reaches a small stream nobody has touched.** The stream runs east to a drop, and lava comes from the north. Where the drop has room, the stream gives nothing to its dry north side, so lava enters there. It becomes cobblestone at most 5 ticks later. The stream, now touched, runs on and fills its drop. Where the drop is a full generated fall, the stream takes its dry sides first once it is woken (§10.2): the lava finds water there and hardens at its own place.

## 11. Obsidian

One full-cube state, `obsidian`, appended at the end of the registry as id 65 (57 types and 65 states today). `cobblestone` (29) and `stone` (1) exist. No existing id moves.

What adding it needs, on the pattern of commit bf5e886b:
- `src/world/blocks/defs.ts` and `index.ts`; its flat colour (painted textures are SP8a's); the palette's category; it opens and closes light as stone.
- Flat colour **[32, 16, 52]**, which keeps the distance of 24 to every other (nearest: `abyss_stone`, 30). The more natural [15, 11, 25] fails that test. `src/ui/crossSection/voxelPalette.ts` too.
- `test/stateIds.lock.json`, by `npm run test:accept-state-ids`.
- Counts that move: the texture layers `LOG_END_LAYER` 65 and `LAVA_LAYER` 66, `PALETTE_SWATCHES` 58, and the pins in the tests `blockDefs`, `meshGreedy`, `crossSectionVoxels`, `wiworld`, `materials` (328), `meshFluid` (334), `flatColors` (97-100), `uiSmoke` (1266), with `uiSmoke.ts` itself; `blockTags` is checked.
- A new golden, `sp7e.registry` (68 → 69), in a new `src/metrics/sp7eGoldens.ts`. The file joins `DET_FILES` (`test/arch/rules/banned.ts`) and the master's "Banned APIs" list, or its determinism rules are not checked. The count and positions of the keys are pinned in `revealTable` (77) and in the `goldens.*` tests (`sp2a`, `sp3a`-`sp3e`, `sp6a`, `sp6b`, `sp7a`). No old golden changes.
- The generator never places it.

## 12. Saved worlds

### 12.1 An older build must refuse, not delete

**The danger (by reading `runLoad`):** an older build that opens a world with `obsidian` turns it into air, and **deletes** each column it cannot decode, which any column with small lava is.

**The guard** (the brief requires one; its shape is the builder's call; refusing is question A of §3).
- `SCHEMA_VERSION` goes from 6 to 7, with a migration that changes nothing. Older builds already refuse a higher number: they list the world with Delete only and do not touch it.
- The number is written **in the same transaction as the first new data**. **The open** of a world writes its record whenever the stored number is not 7, whatever the state table says. Today it writes one only for a longer table, an older generator or a missing migration field; each of those must carry 7 too.
- **The import** writes migrated parameters, the number 7 and `lavaSim` (§12.3) together. Today `readWiworld` keeps the file's number but writes today's state table, so an imported world would look current, get no rewrite, and keep 6 with obsidian in it.
- A record that says 7 always holds parameters that went through `migrate`. Raising the number alone would skip migrations.
- By a search of `src/`, the version enters no hash, no generator key and no golden. **To prove first (task 13):** all goldens and the genKey of three saved fixtures are equal before and after. If anything else moves, the code that reads the version there is changed so that it no longer depends on it. The number itself stays: by reading, it is the only guard that older builds already obey.
- **Tested twice.** In CI, in Node: a version 7 record, one from an open and one from an import, is refused by a reader whose current version is 6. Once, on the laptop: a build of the SP7f commit, driven by the Chrome driver of `test/tools/`, opens copies of both worlds. They are listed and refused, and the database is equal byte by byte afterwards. Its record is committed. No CI job runs a browser.

**Export files.** `WIWORLD_VERSION` goes from 1 to 2; both are accepted here. Without it an older build calls a new file "damaged"; with it, "Made by a newer version of world-imaginer-voxel". A file whose world has a newer schema number is refused with the same words, not as damaged (Task 76).

### 12.2 What changes in the data

| Data | Change | Older saves |
|---|---|---|
| Fluid byte | bit 7 legal on lava (`fluidFlagOk`: codec, history, messages) | none have it |
| Column trailer | timers with bit 17; a tick's age in bits 18-30 and lava's turn in bit 31; offsets counted from multiples of 30 | read as they are |
| History step | optional `tool` mark | no mark: the exact rule |
| World record | new optional field `lavaSim: 1` | absent: §12.3 |
| Parameters' schema number | 6 → 7 (§12.1) | raised at the open |
| Export file's number | 1 → 2 (§12.1) | both are read |
| Clipboard | unchanged: 6 bits per fluid | as today |

A new record field is needed because older code keeps `fluidSim` only when it is exactly 1, so a 2 there would read as a save from before SP7c.

### 12.3 Lava placed in older worlds

Bucket and pasted lava in older saves is a plain source with no bit 7. Untreated, it would read as endless. So, as `fluidSim` did for water (S7c §8.2): at the open, before any edit, every lava **entry** gains bit 7, and so does lava in the saved history, columns and history together. The columns are marked dirty and `lavaSim: 1` is written with the same flush. It happens once.

- Nothing moves until touched (P3).
- Known effect, the same as water's: a ladder placed inside natural lava turns that voxel's lava small.
- An export file without the field goes through the same step inside the import, columns and history, before anything is stored.

### 12.4 The Apply pause and old classes

**Today's fault (by reading):** changing the terrain pauses the sim until the refill ends, but its classes and its sampler belong to the old terrain until then, and its ticks are kept through the pause. Water beside the refilled land can freeze, and a class read meanwhile answers for terrain that is gone.

**Fix (builder's call):** at the pause the sim closes the open step, then drops ticks, timers, classes and walks at once, and marks the columns that held ticks dirty, as the resume does today. Until the resume, every class answers "unknown", and each reader takes the path it already has for a missing class; a spring's own voxel needs none, and an edit that needs a lava pool's class is refused (§6.4). The resume builds the new sampler, as today, but no longer drops ticks: the ones there by then come from edits made on the new terrain. This amends S7c §8.3 in when things are dropped, and in keeping those newer ticks.

## 13. The ghost, and unused code

**The ghost draws fluids.** A paste's ghost shows blocks only today. It gains flat, tinted, see-through boxes: water at its height, lava at its height, no animation, no flow. One more draw call (at most 6 with a ghost today, then 7). The rule "building a slice takes at most 4 ms" stays; it reads 1.61.

**Removed, with their tests:**
- `FluidSim.resume`, `LocalFlow.feeds`, and the `start` parameter of `createSimReader`;
- `SimAccess.entry`, with its passage in `fluidSim.ts` and its readers in the tests and `fluidSim.metric.ts`, which read the DiffStore instead;
- `prepareColumns`: by its comment never reached. It is replaced by an assertion that throws in tests and counts in production, so that the guard is not lost.

The backlog's pasted water that changes colour over air ends with §6.1; the test title in `meshFluid.test.ts` that says it stays still is corrected.

## 14. Performance and memory

| What | Published version | SP7e | Where recorded (`assets/sp7f/`, `assets/sp7e/`) | Budget |
|---|---|---|---|---|
| Sim tick p50 / p95 / p99 | 0.717 / 1.393 / 1.936 ms | 0.782 / 1.306 / 1.570 ms | `sim-tick.json` | p95 ≤ 4 ms; the bench's regression gate allows 1.3 × the committed baseline |
| Sim tick, drift since SP7d | × 1.263 | × 1.378 | `test/baselines.json`, the p50's ratio against SP7d's 891,605 | recorded again, no gate |
| Flood tick p95 in Chrome | 1.380 ms | 1.505 ms | `bench-iris-chrome.json` | 4 |
| Flood, edit → visible | 10.3 ms | 21.2 ms | same | 50 |
| Edit → visible p95 | 29.2 ms | 29.3 ms | same | 50 |
| Paste of the house → visible, p95 of 28 | 149.1 ms | 141.3 ms | same; the longest, the first paste, 161.0 and 164.2 | 500 |
| Largest paste → visible | 426.6 ms | 401.3 ms | same, its undos counted | 2,000 |
| Ghost slice | 1.61 ms | 1.91 ms | same | 4 |
| First load, 4 workers | 6,073 ms | 6,094 ms | `bench-iris-chrome-w4.json` | 7,000 |
| GPU memory | 138.8 MB | 138.8 MB | `bench-iris-chrome.json` | 150 |
| JS heap / shared, streaming | 355.5 / 130.8 MB | 358.1 / 129.8 MB | same; the published figure is S7f's second session's | recorded; +10 MB at most (builder's call) |
| Undo, 9 / 22 columns | 179-204 / 274-292 ms | 102-105 / 177-181 ms | same, the edit's time; the whole reply is in §24.6 | §6.2's rule |

SP7e's column was read on 2026-12-26 at 7c4308df, whose `src/` equals cb0e87ff's; how, and on which run, is in §24.6. Every bound holds and none was changed. The flood's edit → visible has doubled in this cell, but not in the 4-worker one (20.9 before, 22.3 now), and the code published before the water-motion batch read 10.5 to 21.0 in four runs of one night (S7f §17).

- **Two unknowns come first:** what the largest paste costs with ticks, and what the bench's sealed paste does. **Decision rule (task 5), two cases:**
  - a **dry** paste with no fluid near schedules **0** ticks. If not, the wake test is wrong and is fixed before anything is built on it;
  - the bench's sealed paste is 32,768 voxels of *water* in rock, so it does tick (§6.1). It must write nothing and be at 0 pending within its 30 s wait; 8.4 s by arithmetic.
- **The bench's wait must read the pending count.** Today it takes "no message from the sim" as quiet, and the sim sends none when nothing changed. The rim would be broken with the queue still full, and L15 would measure something else.
- New recorded Node rows for lava (§9.6). They join no gate and do not lengthen the gated Chrome script. **Read on 2026-12-26** (`LAVA_BENCH=1`, `test/metrics/.out/lava.bench.json`; three fresh runs pooled, two reads). A bigger pool than the two cases of §9.6 passed 4 ms, so §9.6's remedy is in: a step of lava's with entries of lava's turn due takes its evaluations in equal parts over its 5 ticks, and each tick that wrote lava commits. A step in which no lava is written still commits once.

  | p95 in ms | every busy tick | ticks that commit lava | most voxels a commit |
  |---|---|---|---|
  | `sim.lavaFront`: two dark rooms opened | 0.65, 0.64 | 0.75, 0.77 | 23 |
  | `sim.lavaContact`: a contact group touched | 1.84, 1.74 | 2.38, 2.28 | 12 |
  | `sim.lavaPool`: the bank of the review link `lavaSmall` broken at (−1363, −14, 1583), read to tick 2,600 | 3.78, 3.79 | **4.41, 4.41** | 412 |

  - **The pool is still over 4 ms, by a tenth (4.41), and the user accepted it on 2026-12-26** ("Me parece bien 1a y 2a"). Its longest tick is 5.2 ms, of the 50 a tick has. Cheaper relights are in the backlog. With the same words the user accepted lava's wait beside the heaviest paste (§9.7).
  - *By a scratch probe, not in the rows:* the first engine of a process reads 2.8 ms in the last column, every later one 4.3-4.4; the row pools later ones alone. The game's sim worker builds one engine and keeps it. Committed at once, the same probe read 7.0 and 12.0, with up to 1,486 voxels a commit.
  - *The contact's limits:* its longest ticks, the first after each break, read up to 5.3 ms; three runs give 3 of them among 57, just outside the p95. Held ticks search classes, evaluate nothing and are in no row: up to 7.3 ms.
- New memory: timers (§7.4), lava classes (as water's, freed by §9.7), one texture layer.

## 15. Gates, metrics and goldens

**No existing gate is loosened, no sample is cut, no fixture's input changes.** New parts start at their final bound.

**One condition changed, with the user's word (2026-12-26).** `F1.restState` keeps its bound, 0. Each of its phases must also come to rest, and SP7f gave it 8,000 ticks for that, when lava did not move. Water with no lava in itself or its 6 neighbours keeps the 8,000, now checked by itself; lava, and the water beside it, gets 20,000, the bound of `F1.lavaRestTicks` (§24.6).

| Row | Today | SP7e |
|---|---|---|
| `F1.convergeTicks` ≤ 40 | water | unchanged, water only |
| `F1.tickLogDiffs`, `volumeDrift`, `returnMismatch`, `restState` = 0 | water | cases added: an endless lava break and its plug, a box cut from an endless pool (open, and walled), a small pool opened, a bucket, a paste with ticks, drying on |
| `F1.restTicks` ≤ 20,000 | inputs as they are | the same, drying off (§7.3); lava cases added, same bound, among them lava beside a small generated stream that nobody woke (§10.2) |
| **`F1.dryRest`** (new) = 0 | — | resting water of 1/8-2/8 that could dry and did not, when no timer is left or when §7.3's limit passes |
| **`F1.contactsLeft`** (new) = 0 | — | lava that may react (not in a ladder's voxel) in a touched group, with water beside, above or right below it, at rest |
| `F2` (all four) | the heaviest flood | inputs and bounds as they are, with drying on, as shipped. Read once with it off too, to know the difference. |
| `F3` (all four) = 0 | idle world, front | an idle world with contacts and lava pools; a dry paste with no fluid near; an idle older save with films |
| `A2` permanence parts = 0 | water | unchanged |
| **`A2.permanenceLava`** (new) = 0 | — | lava's runtime class against the reference, by R-A'. On quick only in the `biomes` group of `caves.metric.ts`, on full in every group, never on fast (§16.1). |
| `A2.contacts` | recorded | recorded, handed to SP8b |
| `DT1` = 0 | the sim's leg with water | plus lava, a reaction, a timer and a reload in mid-flow, in seed 42's window x 96-191, z 0-95 (71 touching voxels). That is a second region beside today's (chunks 110, −184), in a file of its own, quick and full only, with three runs: straight, shuffled on 4 threads, and saved and reloaded. It runs 400 ticks, so the drying wait is shortened there by the test's option. |
| `R5`, `P1`, `G1`, `G2`, `L3`, `E1-E7` | as they are | same bounds |

- **`GENERATOR_VERSION` stays 11.** By reading: nothing here changes a stage T or D rule. `ruleOffers` is shared with the settle, and lava uses it as it is. The registry only grows at its end, and the generator never places the new state. **The proof is the goldens:** the 68 stay equal at every push; `sp7e.registry` is added. If one of the 68 moves, it is a bug, not a version bump.
- **Tests that pin today's behaviour** and change with it: `permanence` (201, 392, 1254), `fluidStep` (992), `simEdits` (1645-1712, 1775), `simHandler` (1602, 1654-1678, 3136), `diffCodec` (516), `saves` (325), `worldPage` (8182), `meshFluid` (1903), `fluidFinite` (37-42), `protocol` (1183, 1190).
- **Pins for the guard:** `profiles` (95, 496, 553), `presetFile` (94, 98, 213), `wiworld` (155), `test/schema-shape.lock.json`, and new fixtures `preset-v6.json` and `expected-v6.json`, listed in `PRESET_FIXTURES` (`test/harness/impactMap.ts`).
- **What goes stale:** all six committed cells of SP7f, which are already stale by their fingerprints: `bench-iris-chrome.json`, its `-w4`, `flight-…`, `enter-iris-chrome.json`, `sim-tick.json` and `test/baselines.json`. The shader gap in `test/tools/select.ts` (backlog, 2026-12-24) is fixed just before the measuring, because the fix makes the Chrome cells stale by itself.
- 'SP7e' joins `STARTED_SPS` in the first commit, since no waiting row fails at that point (the plan checks the rows that name it). `CURRENT_SP` then moves to 'SP7f' by its own rule.

## 16. CI and the laptop

### 16.1 CI

- **Expected impact: +80 to +155 s of metric time in all** (estimate: the tools 10-25, the lava and drying fixtures 30-90, `DT1`'s lava case about 40, from today's 63 s for five runs), spread so that no job passes its budget. **Exit criterion: wall at or under 6:00 on two cold full passes, 20 jobs.** No job is added: 20 is the limit.
- Last full passes: 5:22 and 5:32 (SP7f's exit), 5:27, 5:21, 6:06 (main, over), 5:17 (main).

| Shard | Seconds, budget 300 unless said | SP7e's load |
|---|---|---|
| quick `persist-render` | 224 and 223 read on an EPYC 9V74; on a 7763, the slow machine, 227, 274, 279 and 285 at most: projections take the 285 | nothing: 309 was projected on a 7763 with the F1 and F3 cases, so both lava files went to `caves-presets-params` |
| quick `rest` | 254 read on a 7763 | nothing: it already holds F1, F3 and `DT1`'s sim part; `DT1`'s lava case would take it past 300 on a 7763 |
| quick `caves-biomes-edit` | 246 read | `A2.permanenceLava`, its three regions, gated there by itself |
| quick `caves` (part 0), `waterfalls-caves-slice-1` | 244 and 256 projected, budget 280: the merge waits for them | nothing |
| quick `caves-presets-params` | 327 read; 217 and 221 on a 7763 once about 20 of U2's 109 leaves had moved out | **the F1 and F3 cases (`lavaSim.metric.ts`, Task 44) and `DT1`'s lava case (`dt1Lava.metric.ts`, rulings R52).** It feeds no merge. The files' times added up give 313, but one of its three workers is idle, and a model of vitest's sequencer gives 201 s of files. The job must read at most 300 on a 7763 in CI, or the file moves: read there at 270 and 269 (§24.6). |
| quick `terrain-surface-large-slice-0` | 227 projected, budget 280 | those leaves (builder's call) |
| quick `region-params` | 285 read | nothing |
| fast `rest`, `terrain-surface`, `caves-clipboard-dt1` | 287, 286, 281 read | **nothing new**: every new fixture is quick and full only |
| the unit shards | up to 266 read | new files go to `liveness` (155-159) and `heavy-b` (175-197) first |
| `check` | 278 read | one integration file at most |

- **Order:** the U2 move is made and read green **before** the first lava fixture lands.
- **Two integration files on a push that selects few metrics (Task 67).** Run 51783628768 (31e15682) was green in **6:25**, over the limit: `check` took 5:49 on an EPYC 7763, 316 s of it vitest. The push selected only some metrics, so the matrix held neither quick shard of SP7f §10, and `caveSavedWorld.test.ts` (120 s) and `loadRun.test.ts` (101 s) ran in `check`, while `unit (heavy-a)`, `(heavy-b)` and `(heavy-c)` took 42-52 s. Each of the two now runs in exactly one place: its quick shard when the matrix holds it (`caves`, `waterfalls-caves-slice-1`); else a unit shard when that matrix does (`heavy-a`, `heavy-b`), alone after its unit files; else `check`; docs-only, nowhere. No job, limit or sample changed, and `shards.test.ts` runs the workflow's own conditions over the combinations. Projected for `check` on a 7763 with both gone: **4:38**, its reading in run 51769924047, where both ran in their quick shards. What remains: a push that selects neither those quick shards nor the heavy unit ones (30 of the 226 `src/` files, each changed alone) still runs both in `check`, 5:49 on a 7763.
- **Read at the exit (2026-12-26): 5:20 and 5:19 on two cold full passes, 20 jobs, no lever used** (§24.6).
- **If the wall still passes 6:00:** first move one of the two lava files to the shortest shard; then run it with fewer worker threads beside a one-thread file. Skipping the fast copies of `persistCopies` (174 s) or `dt1Sim` (63 s) would need the user's word and is not planned.

### 16.2 The laptop, in short parts

Long passes are a problem: one fault once cost almost 4 hours. The cause was a script that wrote over each run's results and showed its fault only at the end. So:
- **Each part saves its result under its own name and time, at once.** Nothing is overwritten. A small ledger file says which parts are done, on which commit.
- **Any part can be repeated alone.** A red part stops itself, not the others.
- Each part starts with its own condition check and refuses to start if one fails: in seconds, except that a part that needs a quiet machine waits up to 4 minutes for the load to fall.
- The ledger and this check are one small script, built in task 1.

| Part | What | Length on record | Needs |
|---|---|---|---|
| L0 | conditions: AC, clock check with 6 and 20 threads, memory, load | 2 to 5 min, with the wait for the load | AC on |
| L1 | Node, sim rows only | about 20 s | L0, load ≤ 1.0, one heavy command at a time in the 6 GB scope |
| L2 | Node, one bench at a time, three times | about 10 min in all, 3 min 15 s each | same |
| L3 | Chrome bench, 6 workers | about 11 min | L0; NVIDIA on demand, unlocked session, internal screen primary at 240 Hz, no external monitor or the X11 flag; laptop left alone |
| L4 | Chrome bench, 4 workers | about 11 min | same |
| L5 | the flight, 6 and 12 | about 1 min 20 s | same |
| L6 | entering a world | about 1 min 30 s | same |
| LA | Chrome, one page with `--legs L7-L14`: the undo's and the pastes' figures (§6.2, §14) | 9 to 16 min | as L3 |
| L7 | the review links' readings | about 23 min | memory, and load ≤ 1.0: it reads frame times |
| L8 | the older bundle's check (§12.1) | about 20 s | memory; a build of SP7f |
| FP1-FP7 | **the full pass**, each a part by itself: `npm test` with at most 6 workers; the goldens and Bun; the caves by their three groups; the other metric files; the smoke | 1 h 44 in all, in 36 commands (S7f §17) | L0, one heavy command at a time |

- A gated Chrome cell must come from one whole run of its script, so L3 cannot be cut below about 11 min.
- The long frames of about 150 ms, seen on 2026-12-23 and again on 2026-12-26, can turn L3 or L5 red. Their cause is, probably, the laptop's drive waking from its deepest sleep (`docs/backlog.md`, "Performance"). That part is run again once. If it is red twice, it is written down with both files and shown to the user; the bound does not move. It came to that on 2026-12-26 (§24.6).
- **The full pass is asked for at the exit** (S7d §5.1; M §10, SP7e). None of its parts needs the user there. If a part passes 20 minutes, it is cut in two by files.
- **In all, at the exit: about 34 minutes of commands for L2-L6** (Chrome and Node, read on 2026-12-26; 65 on record before), with 2 to 5 minutes of conditions before each part, and 1 h 44 for the full pass, plus the new cases. Any order, any day, on the same commit.
- During the build: L1, when a task touches the stepper, and LA once, at the end of block A.

## 17. Order of work

Task numbers are this design's, for its references. The plan sets its own.

**Block A. Ground and tools** (pushed green)
1. Governance: the master's entry, pins, `STARTED_SPS`, unused code. The ledger and condition script (§16.2). Profile of today's undo, in Node.
2. The Apply pause (§12.4). The CI move (§16.1).
3. *Early read:* small lava's rule on real pools (§9.4's decision rule), and the scan for review places (§20).
4. The wake lever (§6.2).
5. Ticks for paste, cut and move, together with the undo rule (§6.1, §6.3). *Early read:* the largest paste, the dry one and the sealed one, in Node; then part LA in Chrome.
6. Dry rooms, springs under every tool, Move's source, the cut in the open sea (§6.4). Rule (b) for lava waits for task 17, as lava has no class before task 15.
7. Torches (§6.5).

**Block B. Thin water** (pushed green)
8. Evaporation, its count, its timers and their saving (§7.1-§7.4).
9. The bucket's film (§7.5).
   9b. The empty bucket fills (§7.7), for water. Lava joins with tasks 17 and 19.
10. The flood that never ends, and the saved age (§9.7).
11. The longer run of the cut cave stream (§9.7).
12. The notes on columns left behind (§9.7).

**Block C. Lava** (13, 14, 15 and 16 are pushed green one by one, with lava still at rest; 17-19 go in one push, after the reads 20 and 21)
13. The save guard, by open and by import, and the export version (§12.1), first of all. It writes the number 7 only; `lavaSim` joins it in task 19, with the step it stands for.
14. Obsidian (§11).
15. The fluid type as a parameter in the class search, the walk, the local rule and the wake set; bit 7; the marks (§9.5).
16. The clock and its saving (§9.2).
17. Endless lava (§9.3), with rule (b) for lava under click, Cut, Move and a paste of air (§6.4). Small lava (§9.4).
18. Reactions (§10), first obsidian and cobblestone, then stone.
19. Older worlds' lava (§12.3). Buckets, with their new aim (§7.6).
20. *Read:* the lava front's cost.
21. *Read:* fairness under a flood.

**Block D. Independent, may fill gaps**
22. The push (§8).
23. The ghost's fluids (§13).

**Block E. The end:** links and shots, the older bundle's check, the select fix, CI's pair, the laptop's parts, the documents, the merge with the user's go-ahead, production, the user's check in Firefox.

| Block | Plan tasks (**estimate**) |
|---|---|
| A | 12-15 |
| B | 7-9 |
| C | 17-24 |
| D | 4-5 |
| E | 6-9 |

The user's Firefox check of the water-order fix joined this SP's final check: fine (2026-12-28, §24.8).

## 18. Risks

| Risk | Guard |
|---|---|
| The SP is the largest since SP7c, with one merge. | Blocks pushed green in order, and block C in five pushes. The cut line helps little (§19). |
| An older build damages a new world, opened or imported. | §12.1, first task of block C, tested in Node and once on the real older bundle. |
| Ticks for tools flood the sim. | §6.2 before §6.1; a dry paste must read 0. |
| Lava on the shared cap slows water, or the reverse. | §9.7's rule; `F2` unchanged. |
| Relighting many lava voxels at once makes a long tick. | §9.6's rule; a contact group in the bench row. |
| Dry rooms break springs that must return. | The spring test of §6.4, with two springs side by side, and `springFall`. |
| Drying removes water a player wants. | Only up to 2/8; §7.2's basins as tests; the user knows about shallow ponds. |
| Reload changes the order of the two fluids, or of what waits. | §9.2 and §9.7's saved age, proved by `DT1` and the flood with a reload. |
| A hole in an endless lava pool never closes, or a dry room in one fills. | §6.4's rule (b), found from the outside in; tests with the box open, walled, and holding the whole pool. |
| A small pool drains for minutes, one in the model for 2.3 hours: relights, and a save of its columns every 2 s meanwhile. | §9.4's proof that it ends; the shared cap; §9.6's reading of the ticks that commit lava. |
| Lava asks for ever beside water that never comes. | §10.2: only water that would really enter holds it back, and it is woken; a case in `F1.restTicks`. |
| Lava never gets its turn under load. | §9.2: held-back lava asks for lava's steps only; two tests. |
| CI passes 6:00. | §16.1's order and levers. |
| A laptop session is lost to one fault. | §16.2. |
| The rules grow too complex. | Lava has no search and no map. If a rule needs a second exception, it goes to the user as a simplification, not into the code. |

## 19. The cut line, and what goes later

**May be cut, in this order** (builder's call):
1. the ghost's fluids → SP11. The user is told;
2. lava over water makes stone (P1; the lava then rests on the water's surface, and hardens to cobblestone if water touches its side) → SP12. **Only with the user's word;**
3. the current's push (U7) → SP12. **Only with the user's word.**

A slipped item is written into the receiving SP's entry in the master, as M §10 asks. The three are about 5-6 of the 46-62 plan tasks, so the cut line cannot save a late block C.

Never cut: ticks with their undo, dry rooms, torches, drying, moving lava with obsidian and cobblestone, the save guard.

**Goes to the backlog now:** "lagos como Minecraft" (P5).

**Handed to later SPs**
- **SP8b:** the generated contacts turned to rock by the generator, with a version bump; `A2.contacts`' bound. Its lava lakes must place lava so that two neighbours cannot disagree (the settle reads 5 × 5).
- **SP8c:** sounds of lava, of hardening, of a current.
- **SP11:** the look of moving lava; the cost of its light on weak machines.
- **SP12:** reactions beyond these three (the master names it for those beyond obsidian and cobblestone; stone is taken here).

**Backlog entries this SP closes:** the slower undo, dry rooms, the frozen water after an Apply, the flood that never ends, the notes on columns left behind, pasted water's colour over air, "For SP7e's design", the shader gap in `select.ts`, and the world written by a newer build (question A, a). *Read again and kept or closed:* the cut cave stream under load, the bucket's film, resting water that is not level.

## 20. Review links for the user

Each link opens at one place, with a written reading of what it must show. The places, how each was picked and what was read there are in `docs/superpowers/specs/assets/sp7e/water.examples.json`, which holds the exact boxes and poses.

| # | What to do | What to see | Place (seed 42; `assets/sp7e/water.examples.json`) |
|---|---|---|---|
| 1 | Paste a block of water on a slope, then undo at 10 s | it runs; the pasted cells go back | amplified, `springFall`'s hill: 4 × 3 × 4 at (−660, 91, −112) |
| 2 | Cut a box from an arm of the sea | it fills again, in a little over 1 s | default, 7 deep: 6 × 6 × 6 at (−910, 57, −911), seen from (−918, 65.6, −912). Not the open sea: a mark needs a block, and the ray passes through water |
| 3 | Break a torch in a room under the sea, then a wall | dry; then the sea comes in | default: a room at (−914, 55, −914) … (−908, 59, −908) |
| 4 | Let a stream into a corridor with torches | five go out, a block each quarter of a second | cave_heavy: a corridor at (−140, 96, −2) … (−134, 97, −2), 39 blocks from `wallFront5`; nearer, no stream enters a corridor |
| 5 | Pour a bucket at a big lake's shore and take it back after 3 s, wait 45 s | no film. A bucket left alone there dries too, within about 92 s, half of them within 60 s of the rest (§7.5) | default: the bank at (−1409, 21, 1465), 62 blocks from the big rim (−1408, 33, 1526), whose own lake has no shore |
| 5b | Take with the empty bucket from the sea, pour on land, take again | the sea unchanged; the bucket full, then empty, then full | default: the sea at (−950, 63, −934), the sand at x −943 |
| 6 | Stand in a stream and in a fall, then in a river | carried, about 2 blocks along the stream and 5-6 down the fall in 3 s; not carried in the river | amplified: the stream at (−654, 64, −113), the fall at (−652.5, 103.6, −112.5); default: a river at (61, 63.6, 464) |
| 7 | Open an endless lava pool and plug it at 10 s; then cut a box from the pool | it falls 6 blocks, then recedes, all gone by 30 s; the box is full again at once | default: the bank block (−1252, −39, −13964); 3 × 2 × 3 at (−1237, −24, −13964) |
| 8 | Open a small lava pool | it drains, over some minutes, and leaves a glowing crust: of the lava in the box that the reading counts, 83 % is left at 1 min, 58 % at 3, 43 % at 5, 29 % at 10 | default: the bank block (−1363, −14, 1583), a pool of 357 lava voxels |
| 9 | Pour a water bucket on a lava pool | obsidian under the water, cobblestone at its sides; the water on top is gone in a minute | default: (−1335, −22, 1551) |
| 10 | Touch a contact group in the abyss | it turns to rock from the touch, all of it within 10 s; a stone in dry air beside it wakes nothing. A contact that meets the group only at a corner stays | default: 65 lava voxels at (149, −51, 10) … (157, −51, 26), the stone at (156, −50, 26) |
| 11 | A lava spring's fall into water pasted under it | stone under it with lava on top; cobblestone where water touches the lava's side | default: the spring at (−536, 11, −399), 2 × 2 × 6 of water at (−532, 2, −403). Of 145 lava springs scanned none falls on water by itself |
| 12 | Open one of the user's older worlds | nothing moves by itself | the user's |

## 21. Exit criteria

| Criterion | Checked by |
|---|---|
| Links 1-12 show what they say | scripted readings and shots; the user in Firefox, but for link 11 and link 7's cut (§24.8) |
| Every row of §15 within its bound, none loosened; `F1.restState`'s time to rest as §15 says | metrics, quick and full |
| The 68 goldens equal, `sp7e.registry` added, in Node, Bun, Chrome and Firefox | the golden tests; `?selftest=1` |
| A dry paste with no fluid near schedules 0 ticks; the sealed water paste writes nothing and is quiet within 30 s; the undo within §6.2's figures | a test; the bench |
| Lava rests in every case; volume exact with all counters | `F1` |
| Reload in mid-flow, with lava and a timer, equals no reload | `DT1`; the flood with a reload |
| The SP7f bundle refuses a new world, opened or imported, and leaves it unchanged | L8, its record committed; a Node test |
| The full pass is green on the merge commit's `src/` | FP1-FP7 |
| An older world opens with its blocks and stays still | integration test; the user |
| Sim tick p95 ≤ 4 ms and within 1.3 × the baseline | L1, L2 |
| G1 and G2 within bounds | L3-L6 |
| CI at or under 6:00 on two cold full passes, 20 jobs, the wall written here: 5:20 and 5:19 (§24.6) | GitHub Actions |

## 22. Amendments to other specs

**Master (M)**
- §4.11: lava's own rule; evaporation, in place of "layers of 1/8 kept"; reactions; the cap written as 256, not "8,192 to start"; activation covers paste, cut and move; offsets counted from multiples of 30; the heap's key gains the asked step (§9.7); the bucket's reach is 4 blocks; ticks dropped at the start of an Apply.
- §4.17: the push of a current, a line of the walk.
- §4.12: Pipeline step 2 ("schedule none until SP7e") and Selection tool (a move's source; undo of a tool's step); the lava bucket; the empty bucket that fills; torches washed away.
- D18: bulk edits wake fluids too, and lava moves.
- §2.2: bits 6 and 7 on lava; the walk reads bit 7.
- §2.7: schema number 7, `lavaSim`, the export file's version 2, the trailer's timers, age and turn.
- §6.4: the twelve new parts of §15, in the rows F1, F3, A2 and DT1.
- §10, SP7e's entry: header, contents, deliverable, exit and cut line rewritten to this design. The "Received from" lines stay as history, each with its outcome. The false parts go: three "8k cap", "cap 14", "`A2.contacts` resolved", "a river's current carries you". Evaporation and the film enter the contents. "Lagos como Minecraft" points to the backlog.
- §10, SP8b, SP8c, SP11 and SP12: the lines of §19. The save schema's version, where it is listed.

**S5c:** §2.2, §2.4 (a spring's own voxel; endless lava that comes back in the edit; a source cell that held other fluid is left dry, also when untouched; the loose comparison); §14 (delivered, with 256 in place of 8k).
**S7b:** "What was agreed" item 7: lava is thick; this replaces "same model as water, slower" (the user, 2026-12-24, "El b"). The same item's "Capas finas que se conservan": resting layers of 1/8 and 2/8 now dry (U6). Its proposal "undo that does not rewind moved water" stays, made precise by §6.3.
**S7c:** D2 and §3.4 step 4 ("Thin layers stay": they dry, U6); §2.2 (bit 7 on lava; the walk reads it); §3.2 (the break's rule, also for lava, and refused while a lava pool's class is unknown); §3.7 (superseded); §4 (the heap's key gains the asked step); §6.1 (tools schedule; the lever); §6.3 and §6.4 (lava; the empty bucket fills, §7.7); §6.5 (tool steps); §8.1 (timers; the base of 30; the saved age; the clock after a load); §8.3 (when things are dropped, and that the resume keeps newer ticks); §17 (each SP7e note with its outcome).
**S7d:** §9.1 (R-A' on lava); §9.3 and §18 (`GATHER_RADIUS` 4, the film's outcome).
**S5b, S7a:** the save schema's number, 7, and the import (§12.1). S5b also the export file's number, 2 (its §2.4).
**S7f:** §6.1 (bit 6 on lava); §7.4 (the waking set covers lava and bulk edits).

**The seven stale pins** in `test/arch/masterSpec.test.ts`, which held the "8k" wording, and the pins of SP7e's entry ("schedule none until SP7e") were rewritten by Tasks 1 and 77. This paragraph gave their line numbers at b7516a46, which no longer say anything. Today's pins of SP7e are in the last describes of that file, 'master spec amendments (SP7e §11)' and 'SP7e: the documents as built (its spec §22)'. The "Received from" lines stay as history.

## 23. Not established

Said so that nobody reads it as known. This is the list as approved; §24.5 answers it point by point, in this order.
- that drying removes every film in the real sim (task 9);
- what a paste costs with ticks (task 5);
- that a cut in the open sea fills to the top, and how long it takes (task 6);
- how much of a real small pool stays as crust in the running sim, and how long it takes (§9.4's figures are a model's);
- how long the class searches make a large cut in an endless lava pool (task 17);
- the light and mesh cost of a lava front (task 20);
- that quick `persist-render` holds the lava files on a slow machine (§16.1);
- how long a flood runs with drying on (`F2`); if it passes its limit, it goes to the user;
- that the schema version moves nothing else (task 13);
- how the push feels: it cannot be tried on a phone, which has no controls yet.

## 24. As built

Written on 2026-12-26: at 4949c2f9 with the code finished, and again at cb0e87ff with the measurements read. Every figure is from the report of the task named beside it, or from the file named. Where a figure is a probe's or a model's, it says so. What was left for the user's check is in §24.7, with its answers, and the check itself, of 2026-12-28, in §24.8. Three things that nobody read, and that nothing waits for, are said where they belong: §24.5's points 3 and 4, and the ghost's cold slice in §24.6.

### 24.1 The decision rules, and what each chose

| Rule | What was read | What it chose | Tasks |
|---|---|---|---|
| §6.2 the wake lever | the waking was 0.363 of an undo over 9 dry columns, and 0.340 once the case stood on the ground; a second step was for a share under 0.14 | one lever, no second step. In Node, before → after: 9 dry columns 45.9 → 29.9 ms, 22 dry 385.9 → 256.0; on the sea 43.2 → 39.6 and 366.6 → 253.5. A dry undo schedules 0 ticks. In Chrome: §24.6 | Tasks 4, 61, 8 |
| §14, a dry paste | 32,768 voxels schedule 0 ticks; the edit takes 137 ms and its light 22 | the wake test is right | Task 12 |
| §14, the sealed paste | 43,008 voxels scheduled and looked at once each, 0 written; at rest after 176 ticks (8.8 s), 4 of them held; longest tick 8.8 ms, the edit 179 ms | the bench waits for the pending count; the paste fits its 30 s | Task 12 |
| §6.4, the sea closes a cut | 16 × 16 × 16 in the open sea at chunk (−61, −52): full again after 219 ticks (11 s), 37,725 evaluations, 0 entries | the table of §6.4 stands: Cut and Move return only a spring's own water | Task 14 |
| §6.4, lava returned in the edit | the largest cut, 32,768 cells in an endless pool: 101.1 ms; harsher shapes 123.9 to 171.4. With the largest paste's 426.6 ms, 527.7 of the 2,000 allowed, 598.0 at worst | the return stays in the edit | Task 38 |
| §7.2 the basins | ten basins, then twelve: thin water dries whole or holds as the corrected table says. `lakeRimWide` rests at tick 7,230 and its last timer ends at 93,130 | the rule stays, the table was corrected (the user: "Puedes dejarla como está") | Tasks 20, 71 |
| §7.5 the bucket's film | §24.2 | `GATHER_RADIUS` 4; the drying times stay (the user, 2026-12-26) | Task 21 |
| §9.4 small lava's share | 52 pools, the median that stays: by quarters 95.0 % with the lowest layer counted and 68.3 % without it; by eighths 70.6 and 18.9. Over 50 % by quarters, the rule asks for eighths | `LAVA_SHARE_EIGHTHS` 1, confirmed by the user | Tasks 7, 37 |
| §9.6 light and commits | the pool of `lavaSmall`: 9.18 and 9.29 ms at p95 over the ticks that commit, against 4. With the step spread: 4.41 in both reads, longest 5.20. The front reads 0.77 at most, the contact 2.38 | a lava step commits over its 5 ticks, not under `LAVA_TICK_MIN` 32 evaluations each; the user accepted the 4.41 (2026-12-26) | Task 46 |
| §9.7, lava beside a flood | its wait at p95: 150 ticks, against 60. With places kept: 89, longest 175; what asks for lava's own step waits 1 tick at most | `LAVA_STEP_PLACES` 160; the user accepted the wait, and the rule's 60 ticks are for lava's own turn (2026-12-26) | Task 47 |
| §9.7, the cut stream under load | it ends: half dry at tick 9,439, all dry at 14,739, everything at rest at 27,601; alone, 5,084 | nothing built; the backlog's entry says slow, not stuck | Task 25 |
| §12.1 the number 7 | no golden and none of the three saved worlds' generator keys moved. An SP7f build lists both new worlds, refuses them and leaves the database equal | the number is the guard | Tasks 27, 28, 54 |
| §16.1 the shard | `persist-render` with the lava files was projected at 309 s on an EPYC 7763, over its 300 | both files run in `caves-presets-params` | Tasks 44, 45 |

`F2`'s quick flood with drying on takes 193,009 ticks and 63.2 s against 246,409 and 74.2 without it, of 1,920,000 ticks allowed (Task 25). `F1.lavaRestTicks` reads 6,720 of 20,000, and every other new part of §15 reads 0 (Tasks 20, 33, 44, 45).

### 24.2 The films of a bucket, by its reach (Task 21)

A bucket poured on a big lake's bank: the cases that still hold water nearby 1,200 ticks (60 s) after it first came to rest.

| Case | Reach 2, no drying | Reach 2, drying | Reach 4, no drying | **Reach 4, drying** | Last film gone, reach 2 (ticks) | Reach 4 |
|---|---|---|---|---|---|---|
| no take | 75 of 75 | 38 of 75 | 75 of 75 | 38 of 75 | 1,835 | 1,835 |
| a take on the poured voxel | 5 of 63 | 1 of 63 | 2 of 63 | 1 of 63 | 1,205 | 1,205 |
| a take on another wet voxel | 42 of 122 | 2 of 122 | 12 of 122 | 1 of 122 | 1,235 | 1,205 |

All of them end dry. SP7d's reading was 75 of 75, 4 of 75 and 51 of 122. The second row has 63 cases, not 75: on 12 banks the poured voxel was already dry at the take.

### 24.3 Choices of the plan that stood

The plan marks with **(plan)** what this spec leaves open. This is a selection, of those that decide how the thing behaves or how it is tested. The rest are in the plan, each at its mark, and were built as written unless §24.4 names them. As these were:

- **The engine.** An entry too late to be prepared joins the oldest group, and throws in tests (Task 2). A voxel written twice in a batch keeps its first `before` (Task 8). One comparison, `editAccepts`, decides every undo (Task 10). `still` edits also write nothing where the value is already right (Task 14). The timers' table is private to the sim (Task 17), and the clock never skips past something due (Task 18). A click's refused undo says that it turned to rock only where that rock is not the generated block (Task 10). An Apply's pause drops the ticks only once the world has been resumed for the first time, so that the ticks of a loaded world live until then (Task 5).
- **Lava.** Only a spring places lava without a tag, so the class asks for no spring there (Task 30). A missing class makes endless lava wait (Task 32). A dry voxel with no lava beside it costs lava nothing. Lava whose neighbour changed in its step is looked at again 5 ticks later, not 30 (both Task 36). Which of lava's ticks wait for which step is decided when they are asked for (Task 35). Lava held back by water wakes all the water above and beside that voxel, not only the water that would enter it (Task 40).
- **Saves.** `currentSchema` gives back the same record when the migration refuses it (Task 27). A tick's saved age is counted from the step it is due in, so it does not change while the tick waits (Task 24).
- **The page.** Obsidian is not carvable and sits in the terrain category (Task 29). A pour that wrote nothing keeps the bucket full (Task 23). A block needs a published column to put a body beside it (Task 41). A bucket pours on lava unless the eye is in lava (Task 43). The ghost's fluids are drawn at half opacity (Task 51).
- **Tests and tools.** The clock check refuses under 1.8 GHz with 20 threads or 2.2 with 6, below 70 °C. L5 is the one gated flight cell (both Task 3). The flood that never ends allows a wait of 200 ticks and reads 30 (Task 24). `DT1_LAVA_REGION` is 17 × 17 chunks at (0, −6), reloaded at tick 109 (Task 45). Link 6 has three ids, and `--links sp7e` runs SP7e's links alone (Task 72).

### 24.4 Departures

From this spec or the plan, each with its reason:

- **Tools and undo.** Marks of where fluid is are kept for each 16³ section, not for the box round a batch (Task 8). The wet undo is measured on the sea, near the worst case (Task 61). The sealed paste runs in a region worked out from its size, 13 × 9 chunks, and rests in 176 ticks where the arithmetic said 168 (Task 12). A broken block's rule also needs that the undo expects a block there, not air (Task 13). A click that changes nothing is no undo step (Tasks 74, 77).
- **Water.** A voxel that turns thin in the step that wrote it is looked at once more before its timer starts (Task 18). When a natural source starts or stops, both fluids beside it wake (Task 36).
- **Saved ticks.** Bits 18-30 of a tick hold its age and bit 31 lava's turn; §9.7 first gave the age bits 18-31 (Tasks 24, 35). Past 65,535 records in a column, ticks are kept before timers (Task 24). After a load the clock does not skip while a tick waits inside the area for a column (Task 34).
- **Lava.** Only a lava step with lava due is spread, and a tick commits early only when it wrote lava: narrower than "lava's writes over 5 ticks" (Task 46). In an over-full lava step lava goes first, up to its places, and every group that is due gets its classes (Task 47). Water over a pool turned five of the test's voxels to obsidian, not one, since it spreads first (Task 39). No rule of lava needed a second exception (Task 40).
- **Contacts.** `F1.contactsLeft` counts only the groups that a run touched. The 479 others stay as generated and are recorded (Task 44).
- **The page and the push.** A body stuck in rock tries its own cell before the four beside (Task 41). The zero-allocation test bounds what the push adds to a step, because the step already allocated (Task 49). A pond at rest does not push at a dry spot under 2 eighths (Task 74). The ghost's fluids draw the step between two heights and are pulled a little toward the eye, so that they do not flicker over the world's water (Tasks 62, 66).
- **Saves.** The import runs water's and lava's pass, each by its own mark (Task 42). A file, or a world in the menu, of a newer schema says so instead of "damaged" (Tasks 74, 76).
- **CI.** U2's twenty moved leaves are taken at even ranks with the costliest among them (Task 6). The lava files' shard is §24.1's last row.
- **Links whose place moved** (§20 has the new ones): the sea's cut is in an arm 7 deep, the corridor is 39 blocks from `wallFront5`, the bucket's shore is at (−1409, 21, 1465) (Task 72); the endless pool opens at (−1252, −39, −13964), and the water under the lava spring is pasted, because none of the 145 springs scanned falls on water (Task 53).

### 24.5 The points of §23, answered

In §23's order:

1. **Films:** drying removes every one of them in the real sim, but not all within 60 s: the last goes 1,835 ticks (92 s) after the rest (Task 21).
2. **A paste with ticks:** 0 ticks when dry, 176 when it is sealed water (Task 12). In Chrome the largest paste takes 387 to 401 ms to show (§24.6).
3. **A cut in the open sea** fills to the top and saves nothing: 219 ticks for 16 × 16 × 16 (Task 14). The largest cut, 32,768 cells, was not timed in the sea.
4. **A small pool's crust:** at the link `lavaSmall`, 83 % of the lava in the reading's box is left at 1 min, 58 % at 3, 43 % at 5 and 29 % at 10 (Task 53). It was not followed to its rest in the running sim; the like fixture `smallPoolOpened` rests at tick 6,720, 5.6 min (Task 44).
5. **The class searches of the largest lava cut:** 101.1 ms for the whole return (Task 38).
6. **A lava front's light and meshes:** the light is in §24.1. In headless Chrome, drawn by software: 4.7 ms a column mesh at p50 for two small rooms, 6.9 at p95; 12.3 and 16.2 for the pool (Task 46). The frames while the pool drains are in §24.6, also drawn by software, and in §24.7 on a real GPU.
7. **`persist-render` does not hold the lava files:** 309 s projected of 300. They run in `caves-presets-params` (Tasks 44, 45), which took 181 s in CI 51969190822 on a Xeon 6975P-C, a fast machine, and 270 and 269 of its 300 on an EPYC 7763, the slow one (job 160683899345 of the same run, and run 51971196990).
8. **A flood with drying** is shorter: 22 % fewer ticks, 20 % fewer evaluations (Task 25).
9. **The schema number moves nothing else** (Task 27).
10. **How the push feels:** fine to the user (§24.7).

### 24.6 The measurements

**The laptop (Task 55), on 2026-12-26.** The parts of §16.2, at 7c4308df; `src/` is the same at cb0e87ff, which holds the files. §14 has the figures beside the bounds.

- **Node.** L1 at 21:00: `sim.tick` 0.809 / 1.355 / 1.618 ms at p50 / p95 / p99, against 4 and 1.811. Then the new baseline (`sim-tick.json`, `test/baselines.json`). Against the old one the highest ratios are `persist.flush.flood` × 1.17 and `sim.tick` × 1.09, of the 1.3 allowed. L2 is green three times in a row (21:07, 21:14, 21:20).
- **The bench with 6 workers (L3) took three runs.** The gates allow no frame over 33 ms but the first hover frame of L0, which every run has.

  | Start | Long frames, L0's apart | What it is |
  |---|---|---|
  | 18:21 | 6, of 146 to 162 ms | red; every other figure within its bound |
  | 19:17 | 7, of 146 to 167 ms | red; the same |
  | 21:49 | none | **the cell**, with the drive kept awake |

  Two reds stop the part by §16.2's rule. The cause was then looked for and, probably, found: the drive waking from its deepest sleep (`docs/backlog.md`, "Performance"). The user was asked whether a run with the drive kept awake may be the cell, if clean, with the bound unchanged, and said on 2026-12-26: "Sí, repite la medida de rendimiento".
  **How the drive was kept awake,** to do it again: a small program beside the run made one direct read of 4 KB (`O_DIRECT`, past the page cache) every 0.5 s, at a random place of Chrome's own program file, until the run ended. It made 1,629 reads; the middle one took 7.6 ms, the longest 8.8 ms. That keeps the drive out of its deepest sleep, where a read takes about 153 ms, but not fully awake, where it takes 0.1.
- **The other Chrome parts needed no help:** the bench with 4 workers (L4, 18:41), the flight (L5, 19:01: 14,398 frames, none over 33 ms) and entering a world (L6, 19:11: a saved world takes 1.033 times a new one, of 1.10 allowed).
- **The undo of the largest paste,** three readings for each size, from the cell of 21:49:

  | ms | SP7d | Published version | SP7e | §6.2's limit |
  |---|---|---|---|---|
  | 9 columns, the edit in the sim (`editMs`) | 102.3-107.9 | 178.9-196.8 | 101.6-104.6 | 108 |
  | 22 columns, the same | 186.4-195.6 | 273.8-289.0 | 177.3-181.1 | 196 |
  | 9 columns, the whole reply (`replyMs`) | 104.0-114.4 | 181.0-200.8 | 105.3-109.3 | |
  | 22 columns, the same | 188.2-198.3 | 277.1-293.9 | 180.0-184.8 | |

  §6.2 took its limits from the first two rows, and there the undo is within them. Held against the same limits, the whole reply passes 108 in two of three readings, by 0.8 and 1.3 ms; SP7d's own reply passed it too. So the undo is back at SP7d's time, and the backlog's entry is closed. What costs most in it now, by the profiles of Task 4 with the waking left out, is the light (`enter`, in the relight): in this cell 40 to 43 ms of the 9-column edit and 115 to 119 of the 22-column one. The early readings of 2026-12-25 (part LA, three runs) were 88.3 to 109.3 and 169.8 to 190.0 ms by the whole reply.
- **The review links (L7, 19:29):** all 125 checks pass. While `lavaSmall`'s pool drains, 30 s: 5.28 column meshes a second and frames of 50.0 ms at p50, 66.7 at p95, 100 at the longest; in the 30 s before, at rest: none, and 50.0, 83.3 and 100. Headless Chrome draws by software, so this says that the draining adds nothing seen there, and nothing about a real GPU (§24.7 does).
- **The older build (L8, 19:55):** the published version (6f64dcac) lists both new worlds, one opened here and one imported, offers only Delete, and leaves its whole database as it was (`older-bundle.json`, `equal` true).
- **The ghost's cold slice over a box of water** was not read in Chrome. In Node, the first build in a fresh process, 64 × 64 × 64 of full water passed 4 ms in 2 of 20 (4.45 at most; Task 62). The bench's slices, 1.91 ms at most, are of its own clipboards. It is in the backlog.

**The full pass (Task 57, 2026-12-26 and 27) is green,** on cb0e87ff; the commits after it change tests, tools and documents, and nothing in `src/`.

| Part | What | Read |
|---|---|---|
| FP1 | types, `npm test` | green, 9,360 passed in 619 s, run by hand with 6 workers. The part's own run, with no limit, was killed for memory after 33 s; the part now sets the limit |
| FP2 | the goldens on Node, and Bun | green in 1,220 s, none moved |
| FP3, FP4, FP5 | the caves: default, presets, biomes | green in 190, 299 and 177 s |
| FP6 | the other metric files | `fluidSim` red at `F1` (below), green on the changed test. The part stops at a red, so the 17 files after it ran by hand: green |
| FP7 | the smoke, with `?selftest=1` in Chrome | green in 386 s |
| Firefox 161, headless | `?selftest=1` | 69 of 69 goldens, IndexedDB 10 of 10 |

**The full pass on cb0e87ff had one red (Task 57, part FP6): `F1` on full, "default, edits: at rest".** The rows read 0; the phase was still moving after its 8,000 ticks.

- **The cause is lava that now moves,** in steps of 30 ticks against water's 5. That phase rests 8,704 ticks after its last edit, and its water with no lava beside it after 3,435. With drying on it is the same (Task 57).
- **The other phases of the four sites** (Task 83, on full): such water is at rest after 3,630 ticks at most, and everything after 7,614 at most (amplified, the edits), then 7,165 (the biome region, the wake).
- **The user was asked** whether lava may have 20,000 ticks, with the water kept at 8,000 and checked by itself, and said on 2026-12-26: "Sí, apruebo los 20.000 pasos para la lava". With it, `fluidSim.metric.ts` is green on quick and on full.
- **A second red, older than Task 83, stood behind it.** A tick needs the protos of the columns up to 4 away; a generated region holds the rings round it, and its dump (`test/.cache/regions/`) does not. Read back from its dump, the biome region kept 5 voxels parked in one column outside the interior, so both its phases read "not at rest". `restState` now generates its regions in every run; no bound, sample or input moves. Full is green twice in a row, with the dumps in place.
- The water's check can fail: with its limit at 1,000 ticks, four of amplified's seven phases are red on quick.

**`sim.tick` during the build** (part L1): between 1.296 and 1.427 ms at p95 in seven runs from Task 8 to Task 47.

**CI (Task 58): two cold full passes on cb0e87ff, both green, 20 jobs that test each, no lever used.** The wall runs from the run's creation to its end, against 6:00.

| Run | Wall | Longest test jobs, in seconds | EPYC 7763, the slow machine |
|---|---|---|---|
| 52008953758 | 5:20 | 268 `waterfalls-caves-slice-1` (7763), 268 `terrain-surface-default` (9V74), 266 fast `caves-clipboard-dt1` (7763) | 4 of 20 |
| 52009622984 | 5:19 | 280 `terrain-surface-default` (7763), 277 fast `rest` (9V74), 257 `heavy-b` (7763) | 2 of 20 |
| 51971196990 | 6:04 | 277 `heavy-a`, 274 `check`, 273 `liveness` and `waterfalls-caves-slice-1` (all 7763) | 7 of 20 |

Each test job of the pair, in seconds, with the CPU that its log names:

| Job | 52008953758 | CPU | 52009622984 | CPU |
|---|---|---|---|---|
| `metrics-quick (terrain-surface-default)` | 268 | EPYC 9V74 | 280 | EPYC 7763 |
| `metrics-fast (rest)` | 195 | Xeon 6975P-C | 277 | EPYC 9V74 |
| `metrics-quick (waterfalls-caves-slice-1)` | 268 | EPYC 7763 | 198 | EPYC 9V74 |
| `metrics-fast (caves-clipboard-dt1)` | 266 | EPYC 7763 | 172 | Xeon 6973P-C |
| `metrics-quick (caves)` | 262 | EPYC 7763 | 213 | EPYC 9V74 |
| `metrics-quick (terrain-surface-large-slice-1)` | 260 | Xeon Platinum 8370C | 167 | Xeon 6975P-C |
| `unit (heavy-b)` | 193 | EPYC 9V74 | 257 | EPYC 7763 |
| `unit (heavy-c)` | 242 | EPYC 7763 | 166 | Xeon 6975P-C |
| `metrics-quick (persist-render)` | 170 | EPYC 9V45 | 229 | EPYC 9V74 |
| `unit (liveness)` | 221 | EPYC 9V74 | 183 | Xeon 6975P-C |
| `metrics-quick (rest)` | 201 | EPYC 9V74 | 218 | Xeon Platinum 8573C |
| `metrics-quick (caves-presets-params)` | 214 | EPYC 9V74 | 204 | EPYC 9V74 |
| `metrics-quick (terrain-surface-large-slice-0)` | 213 | EPYC 9V74 | 200 | EPYC 9V74 |
| `metrics-fast (terrain-surface)` | 209 | EPYC 9V74 | 171 | EPYC 9V45 |
| `unit (rest)` | 187 | Xeon 6973P-C | 209 | EPYC 9V74 |
| `unit (heavy-a)` | 173 | Xeon 6973P-C | 206 | EPYC 9V74 |
| `metrics-quick (waterfalls-light-slice-0)` | 196 | EPYC 9V74 | 198 | EPYC 9V74 |
| `metrics-quick (region-params)` | 189 | Xeon 6973P-C | 187 | EPYC 9V45 |
| `check` | 160 | EPYC 9V45 | 169 | EPYC 9V45 |
| `metrics-quick (caves-biomes-edit)` | 133 | EPYC 9V45 | 158 | Xeon 6973P-C |

- `caves-presets-params`, with the lava files, took 214 and 204 s in the pair, both on an EPYC 9V74.
- **The 6:04** is an earlier cold pass, on 4949c2f9, green and four seconds over. Seven of its jobs drew the slow machine, one of them the last that `metrics-merge` waits for, and the waits and the merge after it took 60 s. None of §16.1's levers touches that; what might is in the backlog.
- Before it, 51969190822 on 4949c2f9, cold: 5:16, with `persist-render` at 279 s on an EPYC 7763.

### 24.7 What was open, and its answers

Three lines waited for Task 59. All are closed.

- **Lava's frames on a real GPU: closed.** At `lavaSmall` on production (2026-12-27, Chrome, the Iris Xe at 240 Hz), 30 s while the pool drains: p95 4.3 ms, longest 10.2 ms, none over 33 ms; at rest before it, 4.3 and 8.3 (`assets/sp7e/production-check.json`, `chrome.lavaSmallFrames`). The user found the pool and its blinking lip fine.
- **The push of a current: closed.** It stays at 0.014 blocks per tick each tick: fine to the user, who asked for no other value.
- **The film's feel at a shore: closed.** It stays as built. The user does not much like it, and it does not block: `docs/backlog.md`, "Water".

### 24.8 The merge, production and the user's check (Task 59)

`main` moved by fast-forward to b0597432 on 2026-12-27, with the user's go-ahead ("Sí, fusiona y publica"); its CI, run 52030354288, is green in 5:29. The production check passed 23 of 23 steps (`assets/sp7e/production-check.json`).

The user tried the links on production in Firefox 161 on Linux. Their words, on 2026-12-28, verbatim:

> Los 6 imprescindibles están bien. El 5 lo único que no me gusta mucho es que siga quedando esa capa fina hasta pasados unos 30 s. No es bloqueante. Los opcionales también están bien, incluyendo el selftest. Otra observación sobre la lava es que puedo soltar un cubo de lava, dejar que esta se extienda y poner un bloque en medio, y en ese caso no puedo recoger lo que queda de un solo clic, que son varias capas finas; necesito varios clics, porque aquí lo que entiendo es que ha desaparecido el bloque de "fuente" de lava. Podemos avanzar a SP8a.

| Point | What it leads to |
|---|---|
| The six essential ones: the water order, the small lava pool, the stream's push, the fall that carries down, the bucket's film, one of their own older worlds | fine. The water-order fix of 2026-12-24 is now seen in Firefox |
| The film that stays about 30 s | the backlog; any change of the drying time is the user's |
| A poured bucket cut apart by a block takes several clicks | the backlog, with the cause: small lava has no "source" block |
| The optional ones: the sea's cut, the paste and its undo, the room under the sea, the torches, the bucket at the sea, the river, the big lava lake, water on lava, lava under water, the lava bucket on the meadow | fine |
| `?selftest=1` | 69 of 69 results equal and IndexedDB 10/10, counted from the report they pasted |

**Not seen by the user:** link 11, the lava fall with water, and link 7's cut in the endless pool. The message with the links left both out. Only the agent checked them, by script and by hand-like input in Chrome.

## Threshold log

- 2026-12-25 — SP7e Task 1: `STARTED_SPS` gains 'SP7e' in `test/thresholds.lock.json`. No row changes; `CURRENT_SP` moves to 'SP7f' by its own rule.
- 2026-12-25 — SP7e Task 33: A2.permanenceLava is new, max 0, quick (the biomes group) and full.
- 2026-12-26 — SP7e Task 20: `F1.dryRest` is new, at its final bound, max 0, quick and full. It reads 0 on both: the ten basins of `DRY_BASINS` on quick, with `lakeRimWide` on full (at rest at tick 7,230, its last timer over at tick 93,130).
- 2026-12-26 — SP7e Task 71: `F1.dryRest` gains two basins, `pool3x3of5` and `pool5x5of15`, which hold; its bound does not change. It reads 0 on quick and full.
- 2026-12-26 — SP7e Task 25, read, no bound moves. **The cut cave stream under load (§9.7):** it ends, so the backlog's entry closes. `wallFront5` cut at (-107, 62, -27), ticks from the stone: alone, at rest at 5,084, 430 voxels dry. With 3,072 voxels of small water poured to its north 40 ticks before, in a region of 29 × 29 chunks that holds all of it: half of the 430 dry at 9,439, all at 14,739, everything at rest at 27,601. In the 17 × 17 chunks planned: 8,352, 10,694 and 12,248, but 654 ticks are parked at the region's edge there, so the load weighs less.
- 2026-12-26 — SP7e Task 25, read, no bound moves. **F2's quick flood without drying and with it** (limit 1,920,000 ticks), to the first rest: 246,409 ticks, 20,787,766 evaluations, 74.2 s, 4.617 bytes a voxel without; 193,009 ticks, 16,730,583 evaluations, 63.2 s, 4.638 with it. Its last film is dry at 213,664 ticks, 16,780,360 evaluations, 63.6 s, 4.616 bytes a voxel. So drying shortens this flood by 22 % in ticks and 20 % in evaluations.
- 2026-12-26 — SP7e Task 44: `F1.lavaTickLogDiffs` is new, max 0, quick and full. The write logs of two runs of each of the nine lava fixtures (`LAVA_FIXTURES`), entry by entry. It reads 0.
- 2026-12-26 — SP7e Task 44: `F1.lavaVolumeDrift` is new, max 0, quick and full. Small water and small lava, each before + edits − after − what left it, over the same fixtures. It reads 0.
- 2026-12-26 — SP7e Task 44: `F1.lavaReturnMismatch` is new, max 0, quick and full. What a break and its plug, a cut, and a wall opened and closed leave changed, bit 6 aside. It reads 0.
- 2026-12-26 — SP7e Task 44: `F1.lavaRestTicks` is new, max 20,000, quick and full: the most ticks to rest of any fixture. It reads 6,720 (`smallPoolOpened`).
- 2026-12-26 — SP7e Task 44: `F1.lavaRestState` is new, max 0, quick and full: endless lava stopped short or with no source round the real place's contact and round an endless pool's bank broken there, less what the generator left so. It reads 0.
- 2026-12-26 — SP7e Task 44: `F1.contactsLeft` is new, max 0, quick and full: lava at rest that could still react with water, over the fixtures and, at the real place, in the contact groups that the run touched. It reads 0; 479 contacts joined to them only through the sea stay as generated (§10.3) and are recorded, not counted.
- 2026-12-26 — SP7e Task 44: `F3.lavaIdleTicks` is new, max 0, quick and full: ticks with an update in 2,000 with no edit, over the generated lava, a dry paste and an older save's thin water and lava. It reads 0.
- 2026-12-26 — SP7e Task 44: `F3.lavaIdleDiffEntries` is new, max 0, quick and full: the entries those ticks write. It reads 0.
- 2026-12-26 — SP7e Task 44: `F3.lavaTicksOutsideFront` is new, max 0, quick and full: voxels pending outside what the fronts of `lavaBreakAndPlug` and `smallPoolOpened` may wake. It reads 0.
- 2026-12-26 — SP7e Task 44: no row; quick `persist-render` read on an EPYC 7763 (Task 20 Step 10). CI 51884918289 (9f1b54e4, before `lavaSim`): persist 185.9 s, persistCopies 166.1, render 259.2, g1 0.4, the files' sum 611.6, vitest 261.2, the job 274. CI 51887570921 (5031e175, with `lavaSim` 0.3): 166.9, 135.9, 203.1, 0.5, sum 506.7, vitest 205.3, the job 227. The laptop (55b5b313): 70.4, 62.8, 83.2, 0.2, `lavaSim` 0.1, sum 216.6, vitest 84.3; so the ratios are 2.82 and 2.34. With this task `lavaSim` takes 12.4 s on the laptop: 274 + 12.3 × 2.82 = 309 s, over the 300 s. It moves to `caves-presets-params`, the shortest quick job on that CPU (217 s in 51887570921, 221 in 51837953842): 221 + 12.4 × 2.82 = 256 s.
- 2026-12-26 — SP7e Task 45: `DT1.simLavaDiffs` is new, max 0, quick and full: of three runs of `DT1_LAVA` (400 ticks in seed 42's window, drying at 60 and 20 ticks), straight, shuffled on 4 threads, and saved and reloaded at tick 109, those whose hash differs from the first's. It reads 0; the reload carries 3 ticks at lava, 7 running timers and 742 ticks put off by a full step, and the run makes 2 voxels of rock.
- 2026-12-26 — SP7e Task 83: `F1.restState` keeps max 0; the time its phases have to rest changes, with the user's word ("Sí, apruebo los 20.000 pasos para la lava"). Water with no lava beside it keeps 8,000 ticks, checked by itself (none pending from then on); lava, and the water beside it, gets 20,000. Read on full: 3,630 at most for that water, 8,704 for everything (default, the edits).
