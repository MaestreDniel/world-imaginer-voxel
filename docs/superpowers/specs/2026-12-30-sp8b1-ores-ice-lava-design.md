# SP8b, part 1: ores, ice and surface lava lakes (Design)

Date: 2026-12-30
Status: **Complete (2027-01-02)** (§14). Approved by the user (2026-12-30), with the ruby's place as written: "Apruebo el diseño, con el rubí bajo tierras cálidas y secas".
Mended with the plan (2026-12-30), in details only: §4.4, §4.5, §8, §9 and §10.
Size: L, 26 tasks (§9), one merge. Branch `sp8b1/ores-ice-lava`, from `main` 1a5fde88. The generated world changes: `GENERATOR_VERSION` 11 → 12.

Parent: the master, `2026-09-26-architecture-design.md` ("M:n" is its line n at 1a5fde88).
Inputs, untracked, in `.superpowers/sp8b1/`: `understand.md`; the trials' records `m1/` (ores), `m2/` (ice, lava, first contacts), `m3/` (contacts settled again, made in this design's review), `art/` (pictures).
**The trials' code** is on branches `sp8b1/m1` (8edba9ae), `sp8b1/m2` (3342d9ee) and `sp8b1/art` (d574028c); `m3/rounds.patch` applies on 3342d9ee. Where this text gives no value, theirs is the design's. The branches and `m3/` are kept until the merge.
Labels: **[t]** read in a trial, **[d]** from the code or a document, **[e]** estimated. *My call* = decided here, listed in §12.

## 1. Intent
The user (SP6a): "sería imprescindible la presencia de minerales y de vez en cuando tener acuíferos y fuentes o lagos de lava". On the red mineral (2026-12-30): "En mi mente suele resonar el rubí, a modo de piedra preciosa que potencialmente tendría utilidad el día que quiera añadir elementos de supervivencia/rpg a este proyecto".

**Decided by the user (2026-12-30)**
- Seven ores: coal, iron, copper, gold, lapis, diamond and **ruby**, each at its depth, in stone and in deepslate, seen often: about 5 to 8 ore blocks in sight per 16 × 16 column.
- The abyss's own mineral waits for part 3.
- Ice only where the ground is snowy too. Broken generated ice leaves water.
- Surface lava lakes: rare, about one every 200 to 250 blocks where they may appear; only in dry or rocky places: desert, badlands, savanna and mountains; up to 14 wide; a rim of rock; endless when the rim is broken. No new cave lakes.
- Told, and not objected to: saved worlds keep every build; generated water and lava that touch become rock; the ore pictures are shown before they are final.
- The ore tiles, from the three pictures: "Me quedo con el 2", each mineral its own shape.

**Decided by the user (2026-12-31),** on the readings: "Voy con las opciones recomendadas en las respuestas de SP8b1". (1) Contact rock stays, timed at p99 20 ms in its heavy window (§4.8). (2) Its seams at the chunk borders are accepted, at the readings shown (§6). (3) `R5.waterQuadsPerFace` goes from 0.30 to 0.31 (§6). (4) `S3` gates the ice over the water of the frozen biomes, not over their dry banks (§6). (5) The new lake ice tile stays. (6) Asked again about `C7.extraVoxels`, whose worst group on full reads 326 and not the 189 shown: "Vamos con a", one bound per tier, at its worst group: fast 152, quick 189, full 326 (§6). They turned down one bound of 326 for all: fast and quick could then get worse unseen.

**Decided by the user (2026-12-31),** on the pictures of the new world: "Las texturas están generalmente bien, y estoy de acuerdo en que podemos suavizar ligeramente la pizarra". So deepslate is a little softer: no warm chip stands at the same place in every block, and the chips lie a little nearer to the slate's own colour. Its slanted leaves, the ink between them and its mean stay; the seven ores in it take the new rock (§4.3).

**Decided by the user (2026-12-31),** on the heavy columns of the amplified terrain: "Caras del terreno amplificado: a". `R4.p95Quads` has a bound of its own on quick, 4,229, its reading; fast and full stay at 4,000 (§6). They turned down recording it on quick without a gate, and bringing the faces down.

**What they will notice**
- Coloured ores in cave walls; iron and coal on mountain cliffs; rubies mostly under hot, dry land.
- Snowy seas, rivers and lakes frozen, with ragged floes at the edge. A hole in the ice shows water.
- Now and then a small lava lake in dry or rocky country.
- Obsidian and cobblestone where a generated stream meets lava.

**Goals**
- G1. The user's rates hold, by a metric and not by eye alone.
- G2. Neighbour columns agree on every voxel, in any order and on any thread.
- G3. An edit on ice, ore or contact rock survives a reload and an undo.
- G4. A layer for generated blocks that parts 2 and 3 use as it is.
- G5. No gate is loosened but those the user moved on 2026-12-31 (above), and CI's wall time does not grow.

**Non-goals:** trees, plants, cave decoration, crystals, ores that glow, tools or drops, snow layers, see-through ice, freezing or melting in play, ores or lakes on the 2D map.

**It is a failure if**
- veins or lakes show a pattern, or stop at a chunk's border;
- ice meets green ground, or its edge is a smooth hard cut;
- an ore block shows the grid on a wall, or a mark reads as a crack;
- an old world loses a build.

## 2. Approaches
### 2.1 Ores: stage T or stage D
| | T (chosen) | D (the master's) |
|---|---|---|
| Store at RD 12 / RD 16, over 114.5 / 176.3 MiB [t] | +16.7 / +26.0 MiB | +58.8 / +95.6 MiB |
| New 8 KiB slots a column, default [t] | 1.8 | 9.1 |
| Generated value, goldens, cut line | right with no change | need the new layer; the cut line shows no ore |
| An edit of an ore parameter reruns | T, D, L and mesh | D, L and mesh |

T costs a bit over a quarter of the memory. The price: a slower Apply for ore parameters, and seven region goldens that change.

### 2.2 Ice: D or T
D, after the settle, where the sky exposure and the water are exact. In T the point probes would have to know the sky too. The price is the generated-block layer, which parts 2 and 3 need anyway.

### 2.3 Lava lakes: T or D
T, each lake wholly inside its chunk. The settle reads 5 × 5 columns and D's features 3 × 3, so lakes in D (M:872, M:951) could make neighbours disagree. Lakes across borders could be wider, but need many costly probes. The price: they are small (§4.7).

### 2.4 Contacts: by the old mark or by touch
By touch. The mark (bit 6) misses 266 of the 420 lava voxels that touch water, and 1,997 of the 2,151 marks touch none [t].

**One pass after the settle, or settle again round the rock?** Again. Water and lava are settled apart, each passing through the other, so rock laid afterwards leaves streams that no rule holds. With one pass, waking `F1.restState`'s amplified site wrote 159,121 voxels and the gate went red; settled again in rounds it writes 0, as on `main` [t]. The price is time where much lava meets water (§4.8).

## 3. Order of the steps
- **T:** …, surface pass, springs, **ores**, **lava lakes**, seed sections. Springs choose as today. A lake's rim is laid over any ore, so it is always bare rock (*my call*; the trials ran ores and lakes apart).
- **D:** settle **in rounds with the contacts**, tint (its temperature is kept), *(part 2's plants)*, **freeze**, mark the layers, reveal table, player's edits, final heightmaps.

## 4. The design
### 4.1 The ore table
| Row | Tries a chunk | Mean vein | Height, triangle | In sight per column, tuned / fresh seeds [t] |
|---|---|---|---|---|
| coal | 14 | 14 | 0..160 | 1.84 / 1.81 |
| iron | 10 | 8 | −40..56 | both rows: 2.31 / 1.69 |
| mountain iron | 34 | 8 | 64..288 | |
| copper | 9 | 10 | −8..88 | 1.34 / 0.93 |
| gold | 7 | 7 | −64..0 | 0.56 / 0.47 |
| lapis | 5 | 6 | −32..0 | 0.43 / 0.36 |
| diamond | 12 | 5 | −112..0, cut by bedrock | 0.30 / 0.26 |
| ruby | 2, and 6 more under hot land | 4 | 4..36 | 0.16 / 0.16 |

- **Total [t]:** 6.94 on the tuned seeds, 5.68 on six fresh ones; 8.20 and 7.61 on land columns. It is a mean: the median column shows 3 to 5, and 17 to 22 % of land columns show none, because no cave or cliff opens there.
- **Presets [t], tuned / fresh, all columns:** amplified 8.29 / 7.31, archipelago 4.72 / 3.49, floating islands 6.69 / not run. One table serves all.
- **No discard on air:** it hides ore, and without it a vein needs no neighbour column.
- **Ruby** (approved by the user, 2026-12-30): the last grey stone above the deepslate, with four times as many veins under desert, savanna, badlands and volcano. The land above gives the clue. One was in sight in 32 % (tuned) and 14 % (fresh) of hot columns, against 4.8 and 6.2 % elsewhere [t].
- **The abyss** holds no gold, lapis, diamond or ruby where it fills the deep rock (7 of 84 blocks of 4 × 4 columns [t]), until part 3.

### 4.2 The vein pass (`src/gen/features/ores.ts`)
- Column K applies the veins of its 3 × 3 source chunks. A vein is a pure function of the seed, the row and the source chunk.
- **Nine draws a vein,** always all nine: x, z, two for the height, three for the axis, the elongation, the size.
- **Shape:** an ellipsoid along its axis, its edge roughened by a hash of the voxel's world position (y counted from −64). The elongation, the spread of sizes and the roughness are `sp8b1/m1`'s.
- **Order:** row, source cz, source cx, try. The first vein to reach a voxel keeps it. Bounding box first.
- **It replaces only stone and deepslate** that are solid at that moment. The rock replaced picks the variant, not y, since the two mix over y 1 to 7. Tagged cave voxels are never solid, so no ore hangs in air.
- **The hot rule** reads the biome of the *target* position. Those six tries come last in the row and are drawn everywhere.
- **Half-widths are multiples of 16,** so a band is even over y mod 16. Diamond is the exception: bedrock cuts it.
- **Cost [t]:** 0.09 to 0.19 ms a column (paired median).

### 4.3 Blocks and tiles
- **14 new types, ids 71 to 84,** appended: `coal_ore`, `iron_ore`, `copper_ore`, `gold_ore`, `lapis_ore`, `diamond_ore`, `ruby_ore`, then the seven `deepslate_…`. Opaque full cubes, stone's sound, no light.
- A new palette category, **Ores**, by the suffix `_ore`; the gallery follows it.
- **Tiles:** the host rock's own tile with the mineral over it, so the outer ring of pixels is the rock's and no joint shows. Marks come to 1 px from the edge, never on it; further in, they showed the grid [t].
- **Deepslate itself is softened a little** (the user, §1): its warm chips are each variant's own, since one that every block repeated showed the grid on a wall. `painters.test.ts` holds it.
- **Variants:** three in stone, which also turns (12 looks). Four in deepslate, which cannot turn. That is 49 more layers on 209, 258 in all; about 0.3 MB [e]. The test's 384 is a budget of memory. WebGL2 itself promises only 256 layers in one texture array, so `capabilityRules.ts` stops the 3D page, with a text of its own, on a card that holds fewer than the tiles take; the cards measured hold 2,048. SP8b2 splits the array or frees layers (backlog).
- **Style: the user's choice, number 2, "Cada mineral, su forma":** coal in glossy lumps, iron as rusty ragged metal, copper in knobbly branches going green, gold in thin leaves, lapis in blue clouds with pyrite flecks, diamond in tall pointed crystals, ruby in six-sided tablets. The painters start from `sp8b1/art`.
- **To mend in the final painters:** variant means at most 2 of 255 apart (style 2 reads 2.9 [t]); a target mean per ore; layouts stored, not searched when the game opens; iron in stone checked from afar.
- **Flat colours:** a vivid one per ore, near the mineral, at least 24 from every other, used by the cut line.

### 4.4 Ice
- **Where:** the voxel is the highest of its column that is not dry air; it is still source water, in T's output too; and T_eff is under `surface.snowline` (−0.6). The snow uses the same parameter, so both lines move together.
- **Edge:** a clean line would be a smooth hard cut. For T_eff from snowline − 0.024 up to the snowline, add 0.012 × max(0, 0.6 × patch + 0.8 + 0.3 × (hash − 0.5)), with `patch` the noise `surface.noises.patch` and `hash` in 0..1 by position; freeze if the sum is still under the snowline. That leaves ragged open water about 20 blocks into the cold side and never puts ice past the snow line [t].
- **Open tops:** a source stays open if a dry voxel that fluid can enter lies below it or beside it. This keeps streams fed. The neighbours are read in the protos with the contact rock laid over them, so one that became rock is closed. It costs 0 to 139 tops in a window of 4 × 4 columns, usually none [t].
- **How much [t]:** 18.5 % of sea, 18 % of river and 22 % of lake positions.
- Ice stays opaque until SP8d. **A frozen sea is this tile's first large surface,** so it is judged in pictures before the push (task 17).
- **Its sides and underside.** SP5a's rule for see-through glass (its D12) drew no face of ice towards water or lava, and the fluid's own side stood there instead. Open water ends a ninth below the ice, so every floe's edge and every hole looked into an empty block. While ice is opaque it is solid towards fluids: it draws its face there, and the fluid none on that plane; a lowered top under the ice stays. Glass keeps its rule. One predicate, `iceCovers` (`src/mesh/greedy.ts`), decides it for both meshers, and `bruteFaces` has the same rule of its own. **SP8d, which makes ice see-through, undoes this.** No generated byte changes.

### 4.5 The generated-block layer
- Beside the generated-fluid layer: 24 more ints a record (232 → 256) and a mask in the free int 15. The table grows by 384 KiB.
- D writes a changed section with `replaceBlocks`, then `setGeneratedBlocks(sy)` keeps a counted reference to it. It is cleared and released with the fluid layer.
- `store.generated` reads it where the mask is set, so saves, undo, tools and the sim get the right generated value with no change of their own, but for two readers of the sim: broken ice (§4.6), and `standingProto`, for which a source under contact rock must not stand (today a dug rock there reads as an endless source).
- **The tests' region cache learns the layer.** `test/harness/cache.ts` refuses any column whose final blocks are not the proto's, so today it stops at the first ice or contact rock [t]. Format 7 dumps the mask and its sections, and puts them back with `replaceBlocks` and `setGeneratedBlocks`. This comes before anything in D is tested.
- `place(lx, y, lz, state)` in D takes any block. The priority rule for overlapping features is part 2's.
- **Memory [e]:** about 12 KiB a frozen column; at most 8.3 MiB at RD 12 and 13.4 at RD 16, if every column freezes.

### 4.6 Broken ice
Breaking generated ice with a click leaves the water it froze, stored as a normal edit. It must then behave as if the ice had never been there: a small lake drains, a sea stays full.

**The sim learns it once, where it reads.** `SimAccess.generated` and `generatedLayer` answer T's fluid in air wherever the generated block is ice over T's fluid. `standingProto`, `classAt`, `marked` and the drain map are then right together. The trial patched only the first two. Without the rest, the drain map takes a small lake's water for endless [t], and endless water that runs in becomes small [d].

The raw generated value stays for the saves (`entryFor`). Two readers outside `SimAccess` use the same helper: `sim/edits.ts` (`validate`, `returnRules`, `generatedRead`) and `workers/simHandler.ts` (`currentClass`, the bucket's).

**Which edits** (amended 2027-01-01)**:** a click's break alone. The selection tool (`still` edits: a cut, a clear, a paste of air, a move's source) takes the ice and leaves dry air, the user's answer: "yo ajustaría lo del hielo para que no deje agua en el caso de tocarlo con las herramientas". Nothing in the edit itself brings water back there; water beside the hole still runs in by the ticks, as into any hole beside the sea. Undo and redo write their history exactly, so a cut's undo gives the ice back with no entry. Putting ice back removes the entry.

**Known limits,** all three in the backlog, under Water:
- **A weak stream beside a frozen lake spreads wider once it is touched.** A stream at level 4 to 6 that stops short of the lake was steered by the drop over its water; D settles before the ice is laid, and the sim then sees ice, no drop. Built by hand at column (170, −185); a search of about 8,900 columns found none in the generated world.
- **Ice put into a dry hole where ice was generated** (a drained pond's, or one that a tool left) **breaks into full water.** It equals the generated value, so its entry goes and nothing tells it from the ice that was there.
- **Stone moved from where ice was broken, in a sea frozen on all sides, leaves a dry hole** until ice beside it breaks, as a cut of the ice does: no water next to it runs in, and the water below does not rise.

### 4.7 Lava lakes (`src/gen/fluids/lavaLakes.ts`)
- **At most one a chunk,** from one draw. An outline counts only if the draw is under the chance of the biome at its own centre:

| Biome | Room for one (task 7) | Chance per chunk |
|---|---|---|
| desert | 31.8 % | 1/63 |
| savanna | 29.9 % | 1/59 |
| badlands | 15.8 % | 1/31 |
| windswept hills | 14.4 % | 1/28 |
| stony peaks | 5.7 % | 1/11 |

They aim at one lake per 225 × 225 blocks, 19.8 a km². Task 7 read the room with the rules below, over 1,800 chunks a biome that lie inside it (`test/tools/lavaLakeRoom.ts`; the trial's figures were 26, 29, 11, 18 and 7 %). With these chances a second reading gave 19.1 to 20.9 lakes a km² by biome; `A6` reads the world's own density (§6).
- **Mountains** are read as those last two biomes (*my call*). Jagged peaks, snowy slopes and frozen peaks wear snow; the volcano's lava is SP12's.
- **Shape:** eight outlines of three overlapping discs; the one with most cells wins. A cell needs its *own* surface biome among the five, T_eff at or above the snow line, the ground's top at the lake's level, any solid block below and on four sides (sand too), and a place in a full 3 × 3 of the outline. At least 16 cells, in one piece, with no fluid within 2 in the lake's own chunk (the next chunk's cannot touch it: cells 0 and 15 beside the lava are solid).
- **Lava lies only in cells 1 to 14,** 1 to 3 deep. It takes the ground's own top layers, so no air is opened. Rim and bed then become stone with some cobblestone. Disc sizes, depth by distance, rim width and the cobblestone's share are `sp8b1/m2`'s.
- **Size, told plainly:** usually 5 to 8 blocks wide; the widest found was 12 [t]. The 14 allowed is almost never reached.
- **Endless:** the cave byte is 0, as the springs' is, and such lava is already always endless.
- **Spawn:** always on cell 0 of its chunk, so never in a lake. A test pins this. A teleport may still land in one.
- **Light:** lava opens the scan by itself; a lake adds 0.25 ms to a light job (p50), 1.63 at worst [t].

### 4.8 Contacts to rock
**The rule,** every voxel of a round decided on that round's state:

| Voxel | Becomes |
|---|---|
| lava source with water beside or above | obsidian |
| other lava with water beside or above | cobblestone |
| water right below lava that is not itself turned | stone |

**The rounds,** inside `settleWindow`:
1. Take the pairs that already touch in the protos as rock. The settle never visits them, so each column's list is kept with the seed memo.
2. Settle the 5 × 5 window with the rock solid.
3. Turn whatever touches now, anywhere in the window, and go to 2. Stop when nothing touches. Rock is only ever added, so it ends.
4. SP7f's look at the window's edge is made in every round, before that round's rock is laid. If an offer that depends on what lies outside reaches the column, or wets a voxel that touches the other fluid **anywhere in the window**, the voxels at the edge that it came from read outside from then on, and the look is made again. Rock made far from the column can cut a flow that reaches it. (Amended in task 10a: the trial looked once, after the last round, and only at the column, so two windows could differ. Amended in task 11: it started again from 1, reading outside everywhere; the bytes are the same.) Fluid that stands outside the window is still not followed: a voxel at the window's own edge that touches it does not turn.

**Read in the trial [t]**
- 0 lava voxels left touching water, and 0 voxels different from the same rule run over a whole region, in four windows (inner 12 × 12 columns; 0, 24, 53 and 802 rocks; up to 10 rounds). So neighbours agree there. That is not so everywhere: a column sees 5 × 5 chunks, and where rock is made by fluid from farther away it differs from the whole region's (§6, "Why contact rock leaves seams").
- `F1.restState`: 0 off seam on its four sites, and the wake writes 0, 236, 305 and 17,554 voxels (`main`: 0, 236, 305, 17,694). Three of the four were read before step 1 was added.
- D's p50: 1.07 to 1.16 ms on 256 of the bench's columns; 1.32 to 1.56 and 1.55 to 1.85 in two windows with contacts, where p99 goes from about 2 to 2.8 and 4.5.
- **The heavy case does not fit yet.** In an amplified window full of lava and water (64 columns, 710 rocks) D goes from 2.4 to 9.4 ms at p50 and from 6.8 to 98.8 at p99. The trial starts every round from nothing. **As built** (task 11, two bench runs, clocks checked): p50 3.3 to 3.4 ms, p99 16.6 to 16.7, with the same bytes. The goal below, 8 ms, is missed: with contacts off the worst columns there already take about 6.5 ms, and the settle's first round is the largest piece. Three ordinary amplified windows read 2.3 to 2.9 ms at p99, `default` 2.4; loading an amplified area of render distance 12 takes 14 to 57 ms more with 4 workers [e]. **The user's answer (2026-12-31): contact rock stays,** and `decorate.column.contacts` is gated at p99 20 ms (`DECORATE_CONTACTS_P99_MAX_MS`).

**Task 11 brings that down.** Levers, in order: settle again only the fluids the new rock can reach; look for contacts only where both fluids are near. The target there is the master's figure for D, 8 ms at p99. If it misses, read how much slower amplified loads and **ask the user**: accept it, or leave contacts out of this part. A cap on the rounds is no way out: it leaves water that does not rest.

**What this makes simpler**
- `besideContact` needs no rule for contact rock: taking it out changed nothing in three runs of the edits [t]. Task 13 confirms it.
- The reveal table names no rock, because the last round never wets one [d].
- A broken contact rock lets water and lava in, and they harden again by SP7e's table.

**A fault of today, found here.** Breaking the block at (537, 59, 117), seed 42, leaves one voxel of water weaker than the rule says, with contacts on or off [t]. `F1.restState`'s random edits depend on the world's streams, so the new world draws others: on default, three of six draws leave 1 to 8 such voxels, against one of six today. Only that one was traced. **As built** (task 14, rulings R23): the runtime is not mended. The weak voxel is SP7f §7.2's known limit, a held stream over small water that passes nothing on, so `src/` stays as it was and the limit is in the backlog, under Water. `restState`'s `default` site takes a written list of 250 edits (`test/harness/restStateEdits.ts`), those drawn from seed 777 but for one, `[539, 61, 115, 39]`, which meets that limit; its three other sites draw theirs as before. The bound stays 0.

### 4.9 Parameters and panel
Eleven new leaves, all numbers, scope Terrain: `ores.amount` (1 = the table, 0 = none; 0 to 3, step 0.05), `ores.tries.*` (nine: the eight rows and ruby's hot tries; 0 to 64, step 0.1) and `lavaLakes.amount` (0 to 10, step 0.1). Both groups go after `springs`, and into the `terrain` stage's prefixes. A share of a try is settled by a hash of the row and the source chunk. The panel shows the two groups by itself. Vein sizes, heights and lake chances are frozen tables in `src/core/params/featureTables.ts` (*my call*: each leaf costs CI time in U2). Ice has no parameter of its own.

### 4.10 What else reads the change
- **Cut line:** it draws T, so ores and lava lakes show. Ice and contact rock do not: that water and lava are drawn as today.
- **Hover:** the surface probe runs springs, ores and lakes through the same function as T, and names `ores.<row>` or `lavaLake`. The cut line's rule mask shows surface rules, and an ore is none, so at an ore it keeps the rule of the rock the vein lies in.
- **Heightmaps:** `OCEAN_FLOOR` rises to the ice, so `hasWaterAt` answers no there; only the bench's flight reads it [d].
- **X-ray:** ores stay plain walls. The surface film also covers ice, by a per-state table, under open air at sky light 15; today every frozen sea would be a hole in it [d]. `R1`'s brute force gets the same line of its own, and its fixture a frozen patch.

### 4.11 Versions and old worlds
| Number | Now | Then |
|---|---|---|
| `GENERATOR_VERSION` | 11 | 12 |
| stage `terrain` / `decorate` | 7 / 3 | 8 / 4 |
| `SCHEMA_VERSION` | 8 | 9, an identity step: an older build must refuse, or it would turn placed ores into air |

- An old world opens with the new terrain under its edits, keeps every entry, and shows the "older generator" notice once, as now.
- **Known limit (backlog, Water): a canal dug from a cold sea or lake in an old world can dry.** Where the canal is one block deep, its mouth is ice at version 12. The water in it is the player's and reaches the sea only through that mouth, so it dries when touched, or at once if it was still filling. Breaking the ice at the mouth fills it again. Not tried: an old cellar dug beside what is now a lava lake.
- **One push for all changed bytes.** Until then the new steps sit behind a third, optional argument of `createGenContext`, `{ ores, lavaLakes, contacts, ice }`, all off by default. The page never sets it. The tests' region workers carry it in their start message and in the cache's key, and `SP8B1=1` turns it all on in every test context. The switch-on (task 23) deletes it.

## 5. Determinism
- Seeds come from `deriveSeed` with the names `ores.<row>`, `ores.edge`, `ores.share`, `lavaLakes`, `lavaLakes.rim` and `freeze`. Renaming one changes worlds.
- Only +, −, ×, ÷, `Math.sqrt` and `core/detMath` (the lake trial used `Math.cos`; `detMath`'s cosine replaces it). Cube roots by a fixed number of Newton steps.
- Ice reads K's own scratch, the tint sampler's double (not its byte), and T's output one voxel around.

## 6. Tests, metrics and goldens
**Unit**
- Veins: equal to a direct reference with no bounding box, in any column order; only stone and deepslate change; hot tries place nothing outside hot land.
- Lakes: sealed, no air opened, no water changed, cells 1 to 14, right heightmaps, the spawn rule.
- Layer: share, release, reopen; the store's two fuzz tests.
- Ice: break (water), cut, clear and move (dry air), fill, reload; a closed hole in a frozen sea stays dry, one beside broken ice fills; a small frozen lake drains to rest, a frozen sea does not; undo back to a dry hole; `drainCell` over broken ice; endless water let into a small frozen lake.
- Contact rock: pairs that touch in the protos; the rounds in any order; dug where T has a source; the reveal table names none.
- The region cache: a column with ice and contact rock dumped and loaded.

**The slow reference.** `referenceSettle` stays the settle alone; A1, A3 to A5, C7's other parts, `A2.unsupported` and `A2.unsettled` keep reading it; C7's seam parts follow the rounds with the contacts, over the whole region (`wholeDecorate`). A new `referenceDecorate` runs the rounds and then the ice over it, in its own plain code. `DT1.settleReference`, `F4.finalBytes` and `restState`'s whole settle compare with that, and the permanence parts take their generated values after the contacts. Their bounds stay.

**Metrics** (gated from SP8b1; `O1`, `S3`, `A2.contacts` and `A6` on quick and full)

| Part | Bound | Read in the trials |
|---|---|---|
| `O1.present`: 4 × 4-column blocks with each ore, where its band holds ≥ 500 stone or deepslate voxels a column | ≥ 95 % | 98.8 to 100 % |
| `O1.iron` per column | ≥ 30 | 68 to 157 |
| `O1.outOfBand`, 6 blocks allowed | 0 | 0 |
| `O1.diamondBelow16` | 100 % | 100 % |
| `O1.pattern`: vein *centres* by x, z and y mod 16, y against the band's own shares | p ≥ 0.001 | 0.007 or more; 0.0065 as built, by the exact p |
| `O1.visible`: mean per land column, default, at least 6 seeds pooled | 5 to 10 | 7.6 and 8.2 |
| `S3.iceNoSky`, and ice at or above the snow line | 0 | not read |
| `S3.iceShare`: still water under open sky, T_eff below snowline − 0.024 (the wobble's width) | ≥ 95 % | not read |
| `S3.iceBiomeWet`: frozen ocean and frozen river positions that T tops with source water, with an ice top | ≥ 90 %, the user's (2026-12-31) | 100 % as built. Over the two biomes whole (`S3.iceBiome`, recorded, not gated) 87.7 %, 3,822 of 4,358: the other 536 are dry snow banks of the frozen river |
| `A2.contacts`, redefined: lava touching water in D's output (the old count stays in `.out` as `contactMarks`) | 0 | 0 |
| `A6` (new): lake lava unsealed, touching water, or at a position whose surface biome is not one of the five | 0 | 0 unsealed, 0 touching water |
| `A6.perKm2`: lakes per km² of the listed biomes, over ≥ 100 expected lakes | 14 to 28 | 22.4 as built; the aim is 19.8 |
| `DT1.blocks` (new): D's blocks and fluid over orders, threads and columns alone | 0 | not read |
| `R4` | median ≤ 2,000 on every tier; p95 ≤ 4,000 on fast and full, ≤ 4,229 on quick, the user's (2026-12-31); 4,000 there before | fast 1,293 / 3,191 (32 columns), quick 1,564 / 4,229 (272), full 1,479 / 3,565 (656). Quick read 1,562 / 4,217 before SP8b1, not gated. The amplified window alone takes it over: its own p95 is 6,601 and it holds 14 of quick's 17 columns over 4,000; without it quick reads 3,118. Its 64 columns are 24 % of quick's and 10 % of full's |
| `R5.waterQuadsPerFace`, full | ≤ 0.31, the user's (2026-12-31); 0.30 before | 0.3048 with every step on, 0.2972 off. Ice covers the flat water, the kind that merges best, so what is left takes more quads a face |
| `F4.arrivalMismatch`, `F4.standingAnimated` | ≤ 18, ≤ 14, the user's (2026-12-31); 0 before | 18 and 14, all in the biome region; every other region 0 |
| `C7.seamFronts`, presets on quick | 7 fronts, the user's (2026-12-31); 6 before | 7; the other groups are within SP7f's pins |
| `C7.extraVoxels` | the worst group ≤ 152 on fast, 189 on quick, 326 on full, the user's (2026-12-31); 0 before, and still 0 with the contacts off | default / presets / biomes: fast 0 / – / 152, quick 99 / 40 / 189, full 138 / 41 / 326 |

**Why contact rock leaves seams.** A column's settle sees 5 × 5 chunks. Where fluid from farther away makes rock in the whole region, D does not make it, and what that rock would have stopped runs on: some deep lava or water stays at a chunk border where the region has rock or nothing. Over the slow reference's own 5 × 5, D is right. These parts compare D with the region's rock, so they leave 0 with the contacts on, and only then: with every option off they read 0, as before, and the fronts 8 / 5 / 10.
- `F4`'s two parts are asserted per group too (`contactSeamsMax` in `caves.metric.ts`): a group that reads 0 stays at 0, and so does every group with the contacts off. `F4.finalBytes`, which reads each column's own window, stays at 0.
- **`C7.extraVoxels` has one bound per tier** (the user, 2026-12-31, "Vamos con a"): fast 152, quick 189, full 326. Full is higher because it is a sum over nine regions, not because any place is worse: 152 in the biome region, the worst single region on every tier, and 37, 48, 47 and 42 in `cave_heavy` (seeds 42, 1, 2 and 2). `SEAM_PINS` holds every group at its own reading (`extra`), tighter than the user's three figures, so that no group hides behind a worse one. **The bound counts fluid alone.** Rock that differs is counted beside it, recorded and not gated (`rockOnlyD`, `rockOnlyRegion`, `rockOther` in `.out/C7.seams.<group>.json`): laid only by D, only by the whole region, or of another kind. One reading, seed 42, the inner 4 × 4 of the 8 × 8 chunks from (−88, 90): 179 rocks in both, 30 only in D, 98 only in the region, none of another kind; at 11 of those 128 voxels the fluid bytes are equal, so `extra` does not see them. On quick, only in D / only in the region: default 7 / 85, presets 17 / 23, biomes 30 / 135, and none of another kind. The part reads the voxels above the pin, at most 0; with the contacts off every pin counts as 0, and a group without a pin fails. A reading above its pin goes back to the user.

**Where they read.** `S3`'s ice: four 8 × 8 windows from `m2/ice.json` (sea, river, lake, mountain). `A2.contacts`: three windows from `m2/contacts.json`, run to D. Both as literals in `features.metric.ts`. `A6` computes the draw and the biomes at the outlines' centres first, and runs T only where the draw passes: some hundreds of columns, not the 20,000 or so chunks its area holds.

`R4` starts to gate here and is read again with leaves in part 2. `R2` (0.822 of 0.85) stays, and so does every bound but those the table marks as the user's. If ice misses an `S3` bound, the user is asked; no bound is moved silently.

**Goldens.** New: `sp8b1.registry`, and `sp8b1.region.D`, which hashes D's final blocks *and* fluid over small windows holding ice, contact rock, a lava lake and a vein across a border. Today no golden sees D's blocks. Changed, in the one push: `sp1.params`, the seven `region.T`, `sp7a.region.D.water`.

**Pinned windows [t].** These freeze: `SETTLE_WINDOWS[0]`, `DT1_SIM_REGION` (59 of 96 wet columns), `undoRun` (all 187). These get rock: the contact window (71 voxels), the large_biomes edge window (51), the `simHarness` stream (99), 13 of 64 review links. The cold coast stays, for ice, and a warm one joins it; the others get a new site or new expected values.

**No generated contact is left to find,** so `naturalContact` always throws [t]. It becomes `naturalContactRock`: the first generated obsidian or cobblestone, open in T, with settled water and lava both beside it (if the window has none, a wall opened between the two). Its users break that rock, so both fluids enter and react: `F1`'s and `F3`'s real place in `lavaSim.metric.ts` (whose line 815 also asks for touching lava) and the bench row `sim.lavaContact`, recorded anew with a note. SP7e's `contacts` link and its unit test say rock. `contactsLeft` stays 0.

**Recording.** `sp8b1.region.D` is written in task 19 and first recorded at the switch-on. To record again before the push, first restore `test/goldens.json` from `main`; otherwise version 12 is already there and a changed value is refused.

**Known test work:** with ores on, 45 of 297 golden and stage tests fail [t]; those looked at expect plain rock from the probe.

## 7. Benches and memory
| Row | Bound | Expected |
|---|---|---|
| `terrain.real` p50 / p99 | 13 / 20 ms | about 10.0 ms p50 [t] |
| `decorate.column` p50 | 1.47 ms (1.3 × 1.1285), absolute (`DECORATE_P50_MAX_MS`) since the row was recorded again at 1.231 | up to about 1.35 [e]: SP8a's exit read up to 1.236, and the trial adds up to 9 % |
| `decorate.column.contacts` (new; the amplified window of §4.8) | p99 20 ms, the user's (2026-12-31); the goal was 8 | 16.6 to 16.7 as built, clocks checked (§4.8); 17.5 in one later filtered run whose clocks were not checked; 98.8 before task 11 [t] |
| `light.column`, `light.column.lava` | 4 / 8 ms | unchanged |
| `light.column.lake` (new; 48 columns with a lake) | recorded | 4.04 ms p50 [t] |
| Loading, CPU at RD 12 / 16 | +7 / +5 %, the user's (2027-01-01); +5 % for both as designed | +2.4 / +1.4 % for ores (one run each) [t]; as built, all four features on: +6.3, +6.9 and +5.4 % at RD 12, +4.9 % at RD 16 |
| Store at RD 12 / 16 round (0, 0) | ≤ 135 / 208 MiB | 131.2 / 202.3 with ores alone [t] |
| Store round a frozen sea | recorded | up to 8.3 / 13.4 MiB more [e] |
| GPU memory while streaming | 150 MB | 144.4 today, plus about 0.3 of tiles |

**The Chrome bench with 6 workers took two runs.** The first (2026-12-31, 710601b9) had three frames over 33 ms besides L0's first hover frame: 145.8 ms on L1, 41.7 on L12 and 154.1 on L14, each with a main thread of 1.6 to 3.0 ms, and three gates of G1 and G2 were red. The second (2027-01-01, 681b5eb4, with the ice's sides) ran with the drive kept awake as in SP7e's spec, §24.6 (1,584 reads, the longest 8.9 ms) and is the committed cell: every gate green; outside the gated windows one frame of 33.3 ms on L14. The two long frames are of the length of a read from the drive's deepest sleep (`docs/backlog.md`, "Performance"); the one of 41.7 ms is not explained.

SP7f accepted +20 MB for loading. **This part asks for its own:** for ores, about +17 MiB at RD 12 and +26 at RD 16 everywhere; round a frozen sea, up to about 25 and 39 in all.

## 8. CI wall time (an exit criterion)
Today: 325 s, 20 test jobs. **Limit: 360 s on two cold full passes, no new job, and no job over 5:00 (4:40 if it feeds `metrics-merge`).** Expected: unchanged within the machines' spread. The new work is 1 to 2 minutes of job time in all [e], placed by each job's **worst** reading in the last 15 runs, since the machines differ a lot.

| Test | Goes to (worst reading) |
|---|---|
| New unit files | `heavy-b` (208 s), each named in `unitShards.mjs`; not `liveness` (274) nor `rest` (270). As built, `v11World` runs in `rest` (rulings R49) |
| `painters` grows by 14 tiles | stays in `heavy-c` (250 s); if that passes 4:40, `gallery` moves to `heavy-b` |
| `O1` (the trial's windows on six seeds: 2,688 columns of T, about 27 s of one core here [e]), `S3` ice, `A2.contacts`, `A6` | a new `features.metric.ts`, quick and full, in `caves-biomes-edit` (200 s; no merge reads it) |
| `DT1.blocks` | `regionSettle.metric.ts`, split off `region.metric.ts` with DT1's settle parts, on the settle windows, already generated, with one more run a window in shuffled order (`region-params`, 5:00 at most; DT2 left `region.metric.ts` too, for `dt2.metric.ts` in the same job) |
| U2's eleven leaves | the three `params` parts; each search tests the draw and the biome before it runs T |
| Nothing planned (as built, `render.metric.ts` grew by the frozen patch) | `persist-render` (288 s), `terrain-surface-large-slice-0` (257 s of 280 then; 277 and 291 s later on a Xeon 8370C, and its cut, below) |

**As placed (Task ci).** The slow reference keeps what stands between its rounds, `regionSettle` and `dt2` are files of their own, and three files changed places: `persist` from `persist-render` to `terrain-surface-default`, `clipboard` from there to `rest`, `dt1Sim` from `rest` to `persist-render`. Worst reading on a slow machine (EPYC 7763) in 28 green runs, options off, and the time projected there with the options on, good to about 15 s:

| Job | Read | Projected |
|---|---|---|
| `region-params` | 5:28 | 4:53 (6:25 before Task ci) |
| `persist-render` | 5:04 | 4:50 |
| `terrain-surface-default` | 4:54 | 4:42 |
| `rest` | 4:24 | 4:57 |
| `caves-biomes-edit` | 4:53 | 4:58 |

Every job in the table was projected under 5:00 before the push; `caves-biomes-edit` then read over it (below). `region-params` was held by its longest file until DT2 left it; its three workers now end nearly together, so it has no room left.

**After the push (run 53175487607).** `caves-biomes-edit` read 309 s on an EPYC 7763, over 5:00: `caves` 282 s, `edit` 281 and `features` 228. Two parts left it, unchanged, each in a file of its own. The times are projected from the laptop, each job on four of its CPUs before and after, two runs each:
- **E5's session part** (69 s of `edit`), now `editSession.metric.ts`, runs whole in `terrain-surface-large-slice-1`: 4:12 from 4:07, 4:25 at worst, of its 4:40. `caves-biomes-edit` stayed at 5:02, as `caves` alone is as long.
- **B5's lake windows** (33 s of `caves`), now `lakeWindows.metric.ts`, first went whole to `terrain-surface-large-slice-1` too on quick (since then `terrain-surface-default`, below), and in `caves-clipboard-dt1` on fast. `caves-biomes-edit` comes to **4:32**, under its 5:00, and `terrain-surface-large-slice-1` to **4:38** of its 4:40 (175.0 s against 157.3 on the laptop), 4:51 at worst.

Two other places for the lake windows were dropped. In `waterfalls-caves-slice-1`, which then read 4:35 on a 7763 with its `loadRun` step, they bring 5:02, over its 4:40, and `metrics-merge` waits for it: it has an idle worker but no idle CPU (138.8 s against 121.5). Taking `loadRun` (about 54 s) out of that job first leaves `loadRun` without a place: no other job has 54 s to spare under its limit, by its worst reading or its projection on a 7763 (the unit shards stand at 4:35 to 4:48 there).

**The cold pair on 8714bb5b.** Both green: **380 s** (run 53192346343, over the limit of 360) and **327 s** (run 53193485013). `caves-biomes-edit` read 259 and 264 s on a 7763, and `terrain-surface-large-slice-1` at most 230 s, on other machines. Two jobs held the first run, `caves` and fast `caves-clipboard-dt1`; fast `rest` held the second (it read 203 s in the first, on a Xeon 6975P-C):

| Job | Read | Projected after the changes below |
|---|---|---|
| `caves` (limit 4:40) | 311 s, a Xeon 8370C, first run | 264 s |
| fast `caves-clipboard-dt1` (limit 5:00) | 301 s, an EPYC 7763, first run | 286 s |
| fast `rest` (limit 5:00) | 302 s, a Xeon 8370C, second run | 276 s |

The projection is the job's reading times the laptop's ratio after over before (two runs or more each, on four CPUs, cold cache), set-up apart; good to about 15 s. That error is about the room that `caves` has (16 s) and that `caves-clipboard-dt1` has (14 s), so either can still pass its limit. The second is the one to watch: its 286 s comes from base and head timed in turn (179.0 and 186.0 s against 171.0 and 174.2, 0.945), and replaces a first 274 s, which rested on a slower base pair. No case, sample, seed or threshold changed:
- **Shared terrain** (`test/harness/terrainMemo.ts`). A file that saves a world and opens it again ran the same T jobs at every open: 42 of `caveSavedWorld.test.ts`' 56 s of jobs. An open's first fill now takes each column from the file's earlier opens; one in 16 is generated again and must be equal. The regions those worlds are compared with are still generated on their own. `caveSavedWorld` 69 to 38 s on the laptop; `persist`, `persistCopies` and `clipboard` gain too (`clipboard.metric.ts` 170-176 to 133-134 s inside its fast job).
- **The version 10 world's ticks** come 20 times as fast once the run only waits for the water to rest: the same 145 ticks. All of the gain in `caves` comes from this file's two changes; the job's metric part takes as long as before.
- **Threads in `caves.metric.ts`.** C7's 900,000 carver paths and B3's million grid points ran on one thread each; now on four, with the same values. The defaults' paths, made twice, are made once. In `caves-clipboard-dt1` the file takes 169-172 s, from 177-184; B3's grid gained nothing from its threads there, as the four CPUs are already busy (9.9 s on one thread, 11.2 on four, one run each).

Left: `caveSavedWorld` beside the metric instead of after it, about 27 s less in `caves`. `shards.test.ts` holds that step to come after the record's upload, so that rule would have to change first.

**The cold pair on 7457f6fc.** Both green, **326 s** (run 53216275566) and **357 s** (run 53216957205): the wall held. On an EPYC 7763 the three jobs above read 259, 281 and 267 s. Two other jobs that `metrics-merge` waits for read 303 s on a 7763, over their 4:40: `terrain-surface-large-slice-1` (push run 53213084103) and `waterfalls-caves-slice-1` (the second cold run; 274 s on another 7763 in the first). Again no case, sample, seed or threshold changed:
- **B5's lake windows** run whole in `terrain-surface-default` on quick; on fast they stay in `caves-clipboard-dt1`. They start when terrain or `persist` ends and end before F2's flood.
- **The Apply part's terrain.** `apply.metric.ts` runs one script once for each section renderer, and T was 85 of its 119 s, 58 s of them columns the file had already made. The first run still generates every column, and compares those it makes again; the second takes its columns from the first, but for one in 16, generated again and compared. A T fault that showed only in the second run, on a column not compared, would not be seen there; T does not depend on the renderer. R7's recorded values are the same. The file goes from 183 and 175 s to 125 and 118 s inside its job.
- **`loadRun.test.ts` shares its terrain** in the same way (`test/harness/loadRunWorker.ts`): T was 54 to 61 % of its runs' CPU. The store too small keeps the page's own worker, so STORE_FULL is met as in the page, and `test/tools/loadCost.ts` never shares. The default profile's cases go beside the amplified ones. A worker that fails now fails the run with its own error. 33.5 to 23.3 s on four of the laptop's CPUs.
- **The waterfall sample's scan rejects early.** A chunk whose 5 × 5 quart corners are not steep, 92 % of them, is dropped before the rest of its column sample is built: the same chunks and the same counts for half the scan's CPU.

| Job | Read on a 7763 | Projected |
|---|---|---|
| `terrain-surface-large-slice-1` (limit 4:40) | 303 s | 260 s |
| `waterfalls-caves-slice-1` (limit 4:40) | 274 and 303 s | 241 and 266 s |
| `terrain-surface-default` (limit 5:00) | 251 and 258 s, before `persist` got cheaper | 278 to 285 s |

Projected as above, good to about 15 s. `terrain-surface-default` is the job to watch: two 7763s can differ by 10 %. No merge waits for it, and F2's flood, one serial run, sets its length, so that file is the one to make cheaper.

**bc2cb7ad, with those changes.** The push run was green in 343 s. The first cold run (53227068540, 339 s) was red for one test, `raycast.test.ts`' allocation check: most likely the optimized code came late on a loaded machine, and the test now warms up again after a high reading, with the same bound (backlog). The second was green in **315 s** (53227819748). On a 7763 `terrain-surface-default` read 290 s, `caves` 253 and 256 s, `waterfalls-light-slice-0` 247 s. In the push run (53226375055) **`terrain-surface-large-slice-0`** read 291 s on a Xeon 8370C, over its 4:40 (277 s there before). Three things in it were done twice or needlessly:
- The streaming flight (`stream.metric.ts`) ran once per section renderer and generated the same terrain twice; its second run takes its columns from the first, as the Apply part does.
- One leaf of U2's range 2/3, `caves.biomes.abyss.cMin`, took 31 of its 55 s. Its witness search now skips a column that no changed box can hold by its climate, and does not build the same cave-biome pass twice: the same draws, examined columns and witness. A unit test compares the shortcut with the whole grid for the nine leaves of the three boxes; any other setting takes the whole grid.
- The terrain worker rebuilt each column's ColumnSample for each of its two analyses; now once for both.

R7's values, U2's leaves and the slice's record are the same. On four of the laptop's CPUs the job goes from 159.0 and 158.8 s to 141.0 and 140.8 s: projected 261 to 263 s on the 8370C, good to about 15 s. All five jobs that `metrics-merge` waits for have now had such a cut.

**4c71b74d, with that cut:** the two cold full passes on 4c71b74d were green in **312 s** (53234007315) and **310 s** (53234599419), the push run before them in 326 s (53233351572). `terrain-surface-large-slice-0` read 248 s on a 7763; it has not met an 8370C again. The longest jobs of the pair: unit `heavy-b` 287 s and `metrics-quick (rest)` 286 s, of 300, both on a 7763.

**After the merge: `metrics-quick (rest)`** read 300 s, its whole budget, on a Xeon 8370C (run 53236707630 on `main`), and 286 and 279 s on a 7763. Four of its tests did work they did not need (made on SP8c1's branch, 2027-01-02):
- B4 sampled the lakes at every point and reads them only in the coast band; it now samples them there and at one point in 16, where the biome, C and T must be equal.
- E5.paste's teleports generated 831 columns the file had already made; they take them from the first time. One repeated column in 16 is generated again and must be equal, so a fault of T over a freed record is tried there on one repeat in 16, no longer on all; `pasteStale` never compared the terrain outside the paste, and this does.
- N3 read the field at its points again for every shift. Z2 made a second raster that its first one holds.

The recorded values are equal but for times and one frame count that nothing gates. On four of the laptop's CPUs the job goes from 168.9 and 164.6 s to 148.9 and 145.1. Projected 4:25 to 4:39 of its 5:00 on the 8370C; CI read 252 s on a 7763 (run 53247911033). N2 is most of what is left, 169 s there, with nothing in it computed twice.

If a job still passes its limit, `O1` on quick reads fewer seeds and the six are pooled on full.

## 9. Tasks
Target 25 to 30 minutes each. Every push runs GitHub's tests; the laptop runs only what the task touches. **Battery** = all fast tests, build and arch.

| # | Task |
|---|---|
| 1 | The master's lines (§11), the ids SP8b1 to SP8b3, `sp.ts`, the parked threshold rows, the pins that read them |
| 2 | The 14 blocks with flat stand-in tiles: ids, category, colours, schema 9, locks, `sp8b1.registry` |
| 3 | Painters: the seven ores in both rocks, from the chosen sketches, under SP8a's tile rules |
| 4 | The vein pass and its reference, order and pattern tests |
| 5 | Ores in T behind the option; the probe and the hover line. **Battery** |
| 6 | The lava-lake step and its unit tests |
| 7 | Lakes in T; the room per biome read again; heightmaps; the spawn test; `light.column.lake` |
| 8 | The generated-block layer in the store, with its fuzz tests |
| 9 | The region cache's format 7; `SP8B1=1` in every test context and worker; tests that expected plain rock. **Battery, also with it on** |
| 10 | Contacts in D: the rounds, the pairs in the protos, `decorate.column.contacts` |
| 11 | The rounds' time in the heavy window (§4.8). **Stop here and ask if it misses** |
| 12 | `referenceDecorate`'s contacts; `DT1`, `F4` and `restState` on it |
| 13 | The permanence parts after the contacts; the rest audits on their four sites |
| 14 | The runtime's weak voxel (§4.8). **Battery, also with `SP8B1=1`** |
| 15 | Ice in D: the rule, open tops, the edge; the reference learns it |
| 16 | Broken ice: §4.6; clipboard, undo, reload |
| 17 | The X-ray film; ice and ore walls in pictures, near, far and by torchlight; a tile mended if it shows the grid |
| 18 | `naturalContactRock` and its users |
| 19 | Metrics: `O1`, `S3`, `A2.contacts`, `A6`, `DT1.blocks`; the test of `sp8b1.region.D`. **Battery, also with `SP8B1=1`** |
| 20 | The pinned windows of §6 |
| 21 | The review links and the bench rows that moved |
| 22 | The eleven leaves and U2, with searches of their own for `lavaLakes.amount` (the first chunk whose draw lies between the two chances and whose T changes), ruby (badlands) and mountain iron (cliffs); the parameter doc |
| 23 | **The switch-on,** committed and not yet pushed: versions, the option deleted, SP8b1 started, goldens once |
| 24 | Midway, on that commit: Node's bench, `loadCost`, the quick metrics, a frozen sea at RD 12; then the links and shots. **Battery** |
| 25 | **The user's look at the world in a local build;** what they change; **the one push** and CI; old worlds (the version 10 fixture; a version 11 world with a build beside new ice, rock and a lake) and the older bundle. Chrome's bench opens windows, so it runs once the user has said yes to them |
| 26 | Review minors in one batch; exit: full metrics, laptop parts, two cold CI passes, documents, the user's check. **Battery** |

- One over the user's 25: settling the contacts again adds tasks 11 to 13. The plan cuts eleven of the 26 in two or three, to keep each near its time.
- Tasks 24 to 26 may pass the target by their readings alone (one Chrome bench takes about 11 minutes [d]). The laptop's clock is checked first.
- After the push of task 25 any changed byte takes version 13 and new goldens, so the user looks first.
- **If it runs over, drop in this order:** the fourth deepslate variant; the hover names; the film over ice (each to part 2). Ores, ice and lakes are not dropped; contacts only if the user says so after task 11.

## 10. What the user checks at the end
Links, placed in task 21 and shot in task 24 (`uiSmoke --links sp8b1`):
1. A cave wall with coal, iron and copper; a deep one with gold, lapis and diamond; rubies under a desert; a cliff with iron and coal.
2. The edge of a frozen sea: break ice, look at the water, look up from below. A frozen river and a frozen mountain lake.
3. Four lava lakes: desert, savanna, badlands, windswept hills. Break a rim.
4. Obsidian and cobblestone in a cave, where water met lava.
5. The X-ray over a frozen sea; the cut line through ores; the palette's Ores and `/?textures`.

Then one of their own old worlds, and `?selftest=1` in Firefox.

## 11. What is cut, and the master's amendments
| Cut | Goes to |
|---|---|
| Trees, plants, seagrass; the priority rule; decorate-scope Apply, tuning mode and U1; SP7b's kept faces; the X-ray hole under plants; giant trees' and boulders' cut line | SP8b2 |
| The abyss mineral (O2), crystals, cave decoration, plants in flooded caves, the light scan's gate for generated emitters, floors under spills | SP8b3 |
| Snow layers, see-through ice | SP8d |
| The volcano's crater lava | SP12 |

**Amended in task 1**

| Lines | Change |
|---|---|
| M:2088-2098, M:2177-2179, M:2190, M:413 | SP8b becomes SP8b1 (this), SP8b2 (trees and plants) and SP8b3 (caves), in a chain; every "Received from" line is shared out as above, none dropped; SP9 needs SP8b3 |
| M:903-917 | §4.1's table; ores in T; no discard; ruby in place of redstone; the variant from the rock |
| M:845, M:921 | ice under `surface.snowline`, after the settle with its contacts, with open tops and the wobble; snow layers to SP8d |
| M:872, M:901, M:919-921, M:951 | lava lakes in T, on the surface; D's order as §3; contacts to rock, settled in rounds |
| M:384 and the record table | the generated-block layer: ints 232 to 255, the mask in int 15 |
| M:375, M:398, M:1040 | the page keeps every proto for good; decorate-scope Apply is SP8b2's |
| M:500-502 | ores live in T's slots; the figures of §7 |
| M:1585, M:1591, M:1592, a new `A6`, `DT1` | §6's parts and bounds |
| M:1608, M:1790 | `R4` gates from SP8b1, and is read again with leaves |

With them: the `SP…` patterns in `masterSpec.test.ts`, which do not accept a digit after the letter. `docs/backlog.md`'s SP8b lines name SP8b2.

## 12. Calls made here, for the user to check
1. **Ruby's place:** y 4 to 36, mostly under hot, dry land, volcano included (§4.1).
2. "5 to 8 in sight" is a mean. On land in the default world it reads 7.6 to 8.2, and the test allows 5 to 10; many columns show none, and amplified land shows 9.7 to 9.8. `ores.amount` lowers all of them at once (§4.1).
3. Memory: about +17 MiB at RD 12 and +26 at RD 16 for ores, everywhere; round a frozen sea up to about 25 and 39 in all (§7).
4. Lava lakes are usually 5 to 8 wide, not 14; "mountains" means windswept hills and stony peaks, not the snowy ones (jagged peaks among them) nor the volcano (§4.7).
5. Ice floes: a ragged edge, with open water about 20 blocks into the cold side, more in places (§4.4).
6. Cutting, moving or clearing generated ice left water too. **The user's answer (2027-01-01): dry air;** only a click's break leaves water. Undo gives back exactly what was there (§4.6).
7. The abyss's rock has no ores until part 3 (§4.1).
8. Ores have their own palette group, and none glows (§4.3).
9. The amounts are sliders; heights and vein sizes are not. An ore slider regenerates the terrain (§2.1, §4.9).
10. The cut line shows neither ice nor contact rock (§4.10).
11. Where water and lava meet, the streams are worked out again round the new rock, so some will run differently from today. On amplified, places full of both could load more slowly; if task 11 cannot bring that down, you are asked (§4.8).
12. A fault in today's running water, found on the way, is **not** mended here: it is SP7f §7.2's known limit, kept in the backlog, and the check that met it takes a written list of edits that leaves out the one place (§4.8).
13. The names SP8b1, SP8b2 and SP8b3 (§11).

## 13. Not established
As written with the design; what has been answered since is in §14.7.

- Ores, lakes, ice and contacts together: the ores were tried in one build, the rest in another. Ice and contacts were timed without the clock check, off against on in the same run.
- Whether the rounds can be made fast in the heavy window; how they do with the reveal table, `DT1` and the permanence parts.
- The other voxels the random edits leave short: whether they share the traced fault.
- The real density of lava lakes. How the veins look in the 3D world: nobody has looked yet.
- What a frozen sea costs in quads, frame time and GPU memory.
- Old worlds against the new generation: read in the code, not run.

## 14. As built
Written on 2027-01-01, closed on 2027-01-02. **Complete.** Figures of the full pass are of 62da0d38. What the game does has changed in one thing since, the selection tool on generated ice (44a7d938, §4.6): checked by its own tests, the whole local battery, the smoke (648 of 648) and the links (129 of 129). The CI work after it (§8) changes one file of `src/` that only the metrics read, `src/metrics/liveness.ts`, and its note in `u2Costs.ts`. The last whole battery, on 4c71b74d: 10,098 passed, 1 expected fail, 31 skipped.

### 14.1 What was made
- Seven ores in stone and seven in deepslate (ids 71 to 84; 77 block types, 85 states), coal, iron, copper, gold, lapis, diamond and ruby, each with its tile and a palette group of their own; 258 texture layers.
- Ice on cold water under open sky, with ragged floes; broken by hand, it leaves its water.
- Small lava lakes in desert, savanna, badlands, windswept hills and stony peaks.
- Rock where generated water and lava meet, and the streams worked out again round it.
- The generated-block layer, for SP8b2 and SP8b3 to use as it is; 11 new parameters (U2's 224 leaves).
- `GENERATOR_VERSION` 12 (terrain 8, decorate 4), `SCHEMA_VERSION` 9, 71 goldens, the same under Bun (71 of 71).

### 14.2 The figures of §6
On the full tier, unless the row says another. Source: the metrics' own records (`test/metrics/.out/`), not committed.

| Part | Bound | Read |
|---|---|---|
| `O1.present` / `iron` | ≥ 95 % / ≥ 30 | 100 % / 68.4 |
| `O1.outOfBand` / `diamondBelow16` | 0 / 100 % | 0 / 100 % |
| `O1.pattern` | p ≥ 0.001 | 0.0065 (gold, the lowest) |
| `O1.visible` | 5 to 10 | 7.78 (1,091 land columns of 2,688) |
| `S3.iceNoSky` / `iceShare` | 0 / ≥ 95 % | 0 / 99.8 % |
| `S3.iceBiomeWet`, over the water | ≥ 90 % | 100 % (3,822 of 3,822) |
| `S3.iceBiome`, over the two biomes whole | recorded | 87.7 % (3,822 of 4,358) |
| `A2.contacts` | 0 | 0 (the old count, `contactMarks`, 1,802) |
| `A6.misplaced` / `perKm2` | 0 / 14 to 28 | 0 / 22.4 (114 lakes; 100.7 expected) |
| `DT1.blocks`, `DT1`, `DT1.settleReference` | 0 | 0 |
| `R4` median / p95, full | 2,000 / 4,000 | 1,479 / 3,565 |
| `R4`, quick / fast | 2,000 / 4,229 and 2,000 / 4,000 | 1,564 / 4,229 and 1,293 / 3,191 |
| `R5.waterQuadsPerFace` | ≤ 0.31 | 0.3048 |
| `F4.arrivalMismatch` / `standingAnimated` / `finalBytes` | 18 / 14 / 0 | 18 / 14 / 0 |
| `C7.extraVoxels`: fast, quick, full | 152, 189, 326 | 152, 189, 326 (the biome group) |
| `C7.seamFronts`, presets on quick | 7 | 7 |
| `R1`, `F1.restState` | 0 | 0 |
| `R2` with / without AO | 0.85 / 0.55 | 0.809 / 0.513 |

`R4`'s p95 on quick, `F4`'s two parts and `C7.extraVoxels` stand at their bounds: each bound is its reading, by the user's answer of 2026-12-31.

### 14.3 The figures of §7
The laptop (i7-12700H, Iris Xe). Benches: three runs on 62da0d38. Loading: `load-cost.json` (5c3a0775 against `main`). Chrome: `assets/sp8b1/`.

| Row | Bound | Read |
|---|---|---|
| `terrain.real` p50 / p99 | 13 / 20 ms | 10.10 to 10.12 / 15.3 to 15.5 |
| `decorate.column` p50 | 1.47 ms | 1.14 to 1.17 |
| `decorate.column.contacts` p99 | 20 ms (the goal was 8) | 13.5 |
| `light.column` p50 / p99 | 4 / 8 ms | 3.07 to 3.11 / 4.7 |
| `light.column.lava` p50 / p99 | 4 / 8 ms | 3.47 to 3.48 / 3.9 to 4.0 |
| `light.column.lake` p50 / p99 | recorded | 3.73 to 3.76 / 5.1 |
| Loading, CPU at RD 12 | +7 % | +6.3, +6.9, +5.4 % (wall 5.84 → 6.11 s in the first) |
| Loading, CPU at RD 16 | +5 % | +4.9 % (one reading) |
| Store at RD 12 / 16 | 135 / 208 MiB | 131.5 / 202.6 (`main` 114.5 / 176.3) |
| Store round a frozen sea, RD 12 | recorded | 89.0 MiB; 81.3 without ice, 74.6 on `main` |
| That view: GPU, draw calls | none | 70.4 MB, 18 (`main` 69.1, 13); the same with the ice's sides |
| That view at 240 Hz in a window: p95, over 33 ms | none | 4.17 ms, none of 2,400 |
| GPU memory while streaming (L3) | 150 MB | 144.8 |
| L3: stream p95, frames over 33 ms | G1 | 4.17 ms, none |
| L3: an edit seen, p95 | 50 ms | 29.4 |
| L4, 4 workers: first view | 7,000 ms | 6,460 |
| L5, flight, first run: p95, longest, over 33 ms | p95: G1; the long frames are not gated | 4.17 ms, 154.1 ms, one of 14,361 |
| L5, flight, third run (the committed cell) | the same | 4.17 ms, 8.3 ms, none of 14,396 |
| L6, entering a saved world over a new one | ≤ 1.10 | 1.002 (5,924 ms against 5,914); earlier runs 1.016 and 1.006 |

**The whole pass:** unit, arch and fast 10,079 passed, 1 expected fail, 31 skipped; quick and full green; the smoke 648 of 648; the links 125 of 125 (SP7e), 108 of 108 (SP8a) and 129 of 129 (SP8b1). SP8a's build refuses both worlds saved by this one and leaves the database equal (`older-bundle.json`).

**L3's first run was red** (2026-12-31, 710601b9): frames of 145.8, 41.7 and 154.1 ms, and three gates with them. The two long ones have the length of a read from the drive's deepest sleep (`docs/backlog.md`, "Frames of about 150 ms"); that cause is inferred, not traced. The repeat with the drive kept awake (2027-01-01, 681b5eb4) is clean in the gated windows (one frame of 33.3 ms on L14, outside them) and is the committed cell. **The frame of 41.7 ms stays unexplained;** it did not come back.

**L5 was read three times, and its first run had a long frame** (2026-12-31, 710601b9): one of 154.1 ms, with 1.6 ms of main thread. It has the length of L3's two and was not traced either. The second run, 38 minutes later on the same commit, had none; nor had the third. No gate reads the flight's long frames, so no run was red.

**L4 to L6 and the frozen sea were read again with the ice's sides** (2027-01-01, ffa90ad3, the drive kept awake: 2,808 reads, the longest 11.9 ms). The first readings, of 710601b9 and 5c3a0775, were from before them. Nothing moved: streaming holds 144.7 MB as before, no frame over 33 ms but L0's usual first hover frame (62.5 ms), and the sea's view draws 177.9 k triangles against 177.5 k. Its window run is `frames-iris-chrome-frozen-sea-rd12.json`; its memory and draw calls were read headless on the Iris Xe. Its store and quads were not read again.

### 14.4 CI
The limit is 360 s: the two cold full passes on 4c71b74d were green in **312 s** (53234007315) and **310 s** (53234599419), the push run before them in 326 s (53233351572). No test job passed its limit in the three (300 s; 280 s for the five that `metrics-merge` waits for). How they got there, job by job, is in §8.

### 14.5 What differs from the design
| Where | Designed | Built, and why |
|---|---|---|
| §4.8 contacts | p99 8 ms in the heavy window | Bound 20 ms: the user's answer, 2026-12-31 |
| §4.8 rounds | the window's edge looked at once | Every round: new rock can turn a stream towards the edge |
| §6 `C7`, `F4` | bounds as they were | Their readings: a 5 × 5 window does not see rock made farther away; the user's answer, 2026-12-31 |
| §6 `S3` | one share of the frozen biomes | Gated over their water, recorded over the whole: the rest is dry bank; the user's answer, 2026-12-31 |
| §6 `R5`, `R4` on quick | 0.30; p95 4,000 | 0.31; 4,229: the user's answers, 2026-12-31 |
| §7 loading | +5 % CPU | +7 % at RD 12 alone: the user's answer, 2027-01-01 |
| §7 `decorate.column` | 1.47 ms by its baseline | 1.47 ms as an absolute gate: the baseline, recorded again, would have let it reach 1.60 |
| §4.3 tiles | deepslate as in SP8a | A little softer, no chip that comes back in every block: the user's answer, 2026-12-31 |
| §4.4 ice | SP5a's rule for glass | Its own sides and underside: a floe's edge looked into an empty block. Its tile was painted again, calmer on a large surface |
| §4.6 the selection tool | a cut, a clear and a move's source leave water too | Dry air: the user's answer, 2027-01-01 |
| §4.3 the card | nothing | A card with fewer than 258 texture layers is told so at the start, and keeps the map |
| §6 references | as they were | The permanence one follows lava's own rule, and a flow that is fuller in D than in the reference counts as permanent |
| §10 links | 16 | 17: rubies near a cave mouth |
| §8 files | `region.metric.ts` whole | `regionSettle` and `dt2` split off, and files moved between jobs, to hold 5:00; after the push E5's session part (`editSession`) and B5's lake windows (`lakeWindows`) too, out of `caves-biomes-edit` (§8) |

**Dropped:** nothing. The three things on the cut line (the fourth deepslate variant, the hover names, the X-ray's film over ice) were made.

### 14.6 Known limits
- A weak stream beside a frozen lake spreads wider once it is touched (§4.6).
- In an older world, a canal dug from a cold sea whose mouth is now ice can dry; breaking that ice fills it (§4.11).
- Stone moved from where a frozen sea's ice was broken leaves a dry hole until ice beside it breaks; ice put in a dry hole where ice was generated breaks into full water (§4.6).
- Some deep water or lava stops at a chunk's border, where rock was made beyond the 5 × 5 window (§6). Lava can still touch water there without rock: a study of 17 regions (13,328 columns) found one such pair, seed 5, at (−128, −45, 148), against 332 with the contacts off.
- SP7f §7.2's limit in running water is not mended here (§12, item 12).

### 14.7 Still open
- **The walk (the user, 2027-01-01):** all 17 links, "un resultado satisfactorio". Two notes for later, both in the backlog: the huge flat frozen seas, and the slate's tile, which may change again ("el actual ya me sirve").
- **`?selftest=1` in Firefox 161 (the user, 2027-01-01):** 71 keys, all equal to `test/goldens.json`; IndexedDB 10 of 10.
- **An older world of the user's own was not opened:** they have none at the local address the walk was served from. Older worlds are checked in Node (`v11World`).
- **§12's thirteen calls (the user, 2027-01-01):** all stand but the sixth, which is changed: the selection tool leaves dry air (§4.6). On the fourth, leaving the lava lakes out of the volcano "me parece bien", and the volcano gets lava of its own later, in a form that suits it (backlog).
- **The five committed pictures with the slate from before it was softened stay** (`review-ore-deep.png`, `review-contact-rock.png` and `review-rubies.png` here, `gallery-wall.png` and `review-textures-dripstone.png` in `assets/sp8a/`): the tile may change again, and they are shot then (backlog).
- **The merge (the user, 2027-01-02):** given for that night, once CI held its limits.

Of §13, answered since: the features together (§14.2, §14.3), the rounds' cost, the lakes' density, the frozen sea, and older worlds (`v11World`, in Node).

### 14.8 The merge and production (2027-01-02)
The record is `assets/sp8b1/production-check.json`.

- **The merge:** a fast-forward of `main` from 1a5fde88 to c8b664ad, pushed at 03:35, on the user's word (§14.7). No merge commit, no force push.
- **CI on `main`:** run 53236707630, green in 321 s (limit 360), 23 jobs. `metrics-quick (rest)` read 300 s on a Xeon 8370C, all of its 5:00: it is to be made shorter next (backlog).
- **Production serves this build:** `index.html` and the 70 files beside it equal a local build of c8b664ad by sha256.
- **In Chrome on production,** headless on the Iris Xe: 71 of 71 goldens, the IndexedDB contract 10 of 10, all tiles match the record, and the 17 review links pass 146 of 146 checks. Two of them had to be repeated: the page gave up after 5 s without its first worker while the laptop's network was slow (backlog).
- **Two worlds saved on production before the merge** open after it with every voxel read equal (462 of 462 in the one at rest) and every placed block in place in the one with running water. Both rows say "older generator", as they should.

## Threshold log
In SP7d's format: one line per change of `test/thresholds.lock.json`, naming TIGHTEN or LOOSEN and its approval.

- 2026-12-30 — SP8b1 Task 1a: A6 misplaced max 0, perKm2 14 to 28; O1 present min 0.95, iron min 30, outOfBand max 0, diamondBelow16 min 1, pattern min 0.001, visible 5 to 10; S3 iceNoSky max 0, iceShare min 0.95, iceBiome min 0.9; A2 contacts max 0, all on quick and full; DT1 blocks max 0, every tier (TIGHTEN, new parts, §6), each parked at 'SP8b1' until it starts. R4 medianQuads and p95Quads activeFrom 'SP8b' → 'SP8b1', the first of SP8b's three parts (§11), so no later than before; their bounds stay. The tool prints LOOSEN there only because 'SP8b' is no longer in its order.
- 2026-12-31 — SP8b1 Task ans: S3 iceBiome min 0.9 → iceBiomeWet min 0.9, quick and full (LOOSEN; the user, §1, §6): over the positions that T tops with source water, 1.000; iceBiome, 0.877, is recorded.
- 2026-12-31 — SP8b1 Task ans: R5 waterQuadsPerFace max 0.3 → 0.31, quick and full (LOOSEN; the user, §1, §6): full reads 0.3048 with every step on.
- 2026-12-31 — SP8b1 Task ans: F4 arrivalMismatch max 0 → 18, standingAnimated max 0 → 14, every tier (LOOSEN; the user, §1, §6): the biome region's readings with contact rock, the same on the three tiers; the other groups are held at 0 in the metric.
- 2026-12-31 — SP8b1 Task ans: SEAM_PINS quick presets fronts 6 → 7 (LOOSEN; the user, §1, §6): the reading with contact rock.
- 2026-12-31 — SP8b1 Task c7: SEAM_PINS extra added (LOOSEN; the user, §1, §6): fast 0 / – / 152, quick 99 / 40 / 189, full 138 / 41 / 326 (default / presets / biomes), the readings with every step on. C7 extraVoxels stays max 0 in its row, now over these pins.
- 2026-12-31 — SP8b1 Task 23b: 'SP8b1' joins `STARTED_SPS`, so O1, A6, S3's `iceNoSky`, `iceShare` and `iceBiomeWet`, A2 `contacts`, DT1 `blocks` and R4 gate from here (TIGHTEN, §6); no bound changes.
- 2026-12-31 — SP8b1 Task r4: R4 p95Quads max 4000 → 4229 on quick alone (LOOSEN; the user, §1, §6): its reading with every step on, 4,217 before SP8b1; fast and full stay at 4000, medianQuads at 2000 on every tier.
