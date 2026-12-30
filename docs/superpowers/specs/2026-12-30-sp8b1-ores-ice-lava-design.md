# SP8b, part 1: ores, ice and surface lava lakes (Design)

Date: 2026-12-30
Status: **Waits for the user's approval.** One choice is still theirs: the style of the ore tiles (§4.3).
Size: L, 21 tasks (§9), one merge. Branch `sp8b1/ores-ice-lava`, from `main` 1a5fde88. The generated world changes: `GENERATOR_VERSION` 11 → 12.

Parent: the master, `2026-09-26-architecture-design.md` ("M:n" is its line n at 1a5fde88).
Inputs, untracked, in `.superpowers/sp8b1/`: `understand.md`; the trials `m1/` (ores), `m2/` (ice, lava, contacts), `art/` (pictures).
Labels: **[t]** read in a trial, **[d]** from the code or a document, **[e]** estimated. *My call* = decided here, listed in §12.

## 1. Intent
The user (SP6a): "sería imprescindible la presencia de minerales y de vez en cuando tener acuíferos y fuentes o lagos de lava". On the red mineral (2026-12-30): "En mi mente suele resonar el rubí, a modo de piedra preciosa que potencialmente tendría utilidad el día que quiera añadir elementos de supervivencia/rpg a este proyecto".

**Decided by the user (2026-12-30)**
- Seven ores: coal, iron, copper, gold, lapis, diamond and **ruby**, each at its depth, in stone and in deepslate, seen often: about 5 to 8 ore blocks in sight per 16 × 16 column.
- The abyss's own mineral waits for part 3.
- Ice only where the ground is snowy too. Broken generated ice leaves water.
- Surface lava lakes: rare, about one every 200 to 250 blocks where they may appear; only in desert, badlands, savanna and mountains; up to 14 wide; a rim of rock; endless when the rim is broken. No new cave lakes.
- Told, and not objected to: saved worlds keep every build; generated water and lava that touch become rock; the ore pictures are shown before they are final.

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
- G5. No gate is loosened, and CI's wall time does not grow.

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

## 3. Order of the steps
- **T:** …, surface pass, springs, **ores**, **lava lakes**, seed sections. Springs choose as today. A lake's rim is laid over any ore, so it is always bare rock (*my call*; the trials ran ores and lakes apart).
- **D:** settle, **contacts**, tint (its temperature is kept), *(part 2's plants)*, **freeze**, mark the layers, reveal table, player's edits, final heightmaps.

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
- **Ruby** (*my call, and the user has not seen it*): the last grey stone above the deepslate, with four times as many veins under desert, savanna, badlands and volcano. The land above gives the clue. One was in sight in 32 % (tuned) and 14 % (fresh) of hot columns, against 4.8 and 6.2 % elsewhere [t].
- **The abyss** holds no gold, lapis, diamond or ruby where it fills the deep rock (7 of 84 blocks of 4 × 4 columns [t]), until part 3.

### 4.2 The vein pass (`src/gen/features/ores.ts`)
- Column K applies the veins of its 3 × 3 source chunks. A vein is a pure function of the seed, the row and the source chunk.
- **Nine draws a vein,** always all nine: x, z, two for the height, three for the axis, the elongation, the size.
- **Shape:** an ellipsoid along its axis, its edge roughened by a hash of the voxel's world position.
- **Order:** row, source cz, source cx, try. The first vein to reach a voxel keeps it. Bounding box first.
- **It replaces only stone and deepslate** that are solid at that moment. The rock replaced picks the variant, not y, since the two mix over y 1 to 7. Tagged cave voxels are never solid, so no ore hangs in air.
- **The hot rule** reads the biome of the *target* position. Those six tries come last in the row and are drawn everywhere.
- **Half-widths are multiples of 16,** so a band is even over y mod 16. Diamond is the exception: bedrock cuts it.
- **Cost [t]:** 0.09 to 0.19 ms a column (paired median).

### 4.3 Blocks and tiles
- **14 new types, ids 71 to 84,** appended: `coal_ore`, `iron_ore`, `copper_ore`, `gold_ore`, `lapis_ore`, `diamond_ore`, `ruby_ore`, then the seven `deepslate_…`. Opaque full cubes, stone's sound, no light.
- A new palette category, **Ores**, by the suffix `_ore`; the gallery follows it.
- **Tiles:** the host rock's own tile with the mineral over it, so the outer ring of pixels is the rock's and no joint shows. Marks come to 1 px from the edge, never on it; further in, they showed the grid [t].
- **Variants:** three in stone, which also turns (12 looks). Four in deepslate, which cannot turn. That is 49 more layers on 209, under the test's 384; about 0.3 MB [e].
- **Style: the user chooses** from `art/minerales-estilos.png` and `minerales-juego.png`. (1) angular nuggets; (2) each mineral its own shape, *recommended*; (3) a short seam. The choice moves only tasks 3 and 4.
- **To mend in the final painters:** variant means at most 2 of 255 apart (style 2 reads 2.9 [t]); a target mean per ore; layouts stored, not searched when the game opens; iron in stone checked from afar.
- **Flat colours:** a vivid one per ore, near the mineral, at least 24 from every other, used by the cut line.

### 4.4 Ice
- **Where:** the voxel is the highest of its column that is not dry air; it is still source water, in T's output too; and T_eff is under `surface.snowline` (−0.6). The snow uses the same parameter, so both lines move together.
- **Edge:** a clean line would be a smooth hard cut. A one-sided wobble of 0.012, about 20 blocks, leaves ragged open water on the cold side and never puts ice past the snow line [t].
- **Open tops:** a source stays open if a dry voxel that fluid can enter lies below it or beside it. This keeps streams fed. It costs 0 to 139 tops in a window of 4 × 4 columns, usually none [t].
- **How much [t]:** 18.5 % of sea, 18 % of river and 22 % of lake positions.
- Ice stays opaque until SP8d. **A frozen sea is this tile's first large surface,** so it is judged in pictures before the push (task 14).

### 4.5 The generated-block layer
- Beside the generated-fluid layer: 24 more ints a record (232 → 256) and a mask in the free int 15. The table grows by 384 KiB.
- D writes a changed section with `replaceBlocks`, then `setGeneratedBlocks(sy)` keeps a counted reference to it. It is cleared and released with the fluid layer.
- `store.generated` reads it where the mask is set, so saves, undo, tools and the sim get the right generated value with no change of their own.
- `place(lx, y, lz, state)` in D takes any block. The priority rule for overlapping features is part 2's.
- **Memory [e]:** about 12 KiB a frozen column; at most 8.3 MiB at RD 12 and 13.4 at RD 16, if every column freezes.

### 4.6 Broken ice
Taking generated ice away leaves the water it froze, stored as a normal edit. Four places learn it (the trial's diff is the model):

| Place | Change |
|---|---|
| `sim/edits.ts` (`validate`, `returnRules`, `generatedRead`) | an edit that empties a voxel of generated ice writes T's fluid there |
| `sim/simReader.ts` (`standingProto`) | under a block of D's, the voxel is compared with T's fluid |
| `sim/fluidSim.ts` (`classAt`) | that water takes the class of the water it was; without this a small frozen lake becomes endless [t] |
| `workers/simHandler.ts` (`currentClass`) | the same for the bucket; the trial has no test of it, so one is written |

It holds for breaking, cutting, moving and filling with air alike (*my call*). Putting ice back removes the entry.

### 4.7 Lava lakes (`src/gen/fluids/lavaLakes.ts`)
- **At most one a chunk.** One draw is compared with the chance of the biome at the outline's centre:

| Biome | Room for one [t] | Chance per chunk |
|---|---|---|
| desert | 26 % | 1/51 |
| savanna | 29 % | 1/57 |
| badlands | 11 % | 1/22 |
| windswept hills | 18 % | 1/36 |
| stony peaks, jagged peaks | 7 % | 1/14 |

They aim at one lake per 225 × 225 blocks: calculated, not yet read (§6, `A6`).
- **Mountains** are read as those last three biomes (*my call*). Snowy slopes and frozen peaks are not dry; the volcano's lava is SP12's.
- **Shape:** eight outlines of three overlapping discs; the one with most cells wins. A cell needs the ground's top at the lake's level, solid rock below and on four sides, and a place in a full 3 × 3 of the outline. At least 16 cells, in one piece, with no fluid within 2.
- **Lava lies only in cells 1 to 14,** 1 to 3 deep. It takes the ground's own top layers, so no air is opened. Rim and bed become stone with some cobblestone.
- **Size, told plainly:** usually 5 to 8 blocks wide; the widest found was 12 [t]. The 14 allowed is almost never reached.
- **Endless:** the cave byte is 0, as the springs' is, and such lava is already always endless.
- **Spawn:** always on cell 0 of its chunk, so never in a lake. A test pins this. A teleport may still land in one.
- **Light:** lava opens the scan by itself; a lake adds 0.25 ms to a light job (p50), 1.63 at worst [t].

### 4.8 Contacts to rock
One pass over the settled state; every voxel is decided on that state, never on another's result.

| Voxel | Becomes |
|---|---|
| lava source with water beside or above | obsidian |
| other lava with water beside or above | cobblestone |
| water right below lava that is not itself turned | stone |

- The settle also reports one ring of voxels round K, so both sides of a border read the same.
- In 1,728 columns, 420 voxels turn (218 obsidian, 202 cobblestone, no stone) and no lava is left touching water [t].
- **The sim:** `flowWalk`'s `besideContact` also asks whether a neighbour is contact rock (generated solid, open in T, not ice). A broken contact rock lets water and lava in, and they harden again by SP7e's table.
- **The reveal table** drops its entries for voxels that became rock. The trial did not do this.
- **Known limit:** 139 voxels in 1,728 columns would move if woken, against 31 today [t]. They move only after an edit nearby. Accepted, unless `F1.restState` or `F1.lavaRestState` goes red; then task 11 mends it. A second settle would cost far more.

### 4.9 Parameters and panel
Eleven new leaves, scope Terrain: `ores.amount` (1 = the table, 0 = none), `ores.tries.*` (nine: the eight rows and ruby's hot tries) and `lavaLakes.amount`. A share of a try is settled by a hash of the chunk. The panel shows the two groups by itself. Vein sizes, heights and lake chances are frozen tables in `src/core/params/featureTables.ts` (*my call*: each leaf costs CI time in U2). Ice has no parameter of its own.

### 4.10 What else reads the change
- **Cut line:** it draws T, so ores and lava lakes show. Ice and contact rock do not: that water and lava are drawn as today.
- **Hover:** the surface probe runs springs, ores and lakes through the same function as T, and names `ores.<row>` or `lavaLake`.
- **Heightmaps:** `OCEAN_FLOOR` rises to the ice, so `hasWaterAt` answers no there; only the bench's flight reads it [d].
- **X-ray:** ores stay plain walls. The surface film also covers ice; today every frozen sea would be a hole in it [d].

### 4.11 Versions and old worlds
| Number | Now | Then |
|---|---|---|
| `GENERATOR_VERSION` | 11 | 12 |
| stage `terrain` / `decorate` | 7 / 3 | 8 / 4 |
| `SCHEMA_VERSION` | 8 | 9, an identity step: an older build must refuse, or it would turn placed ores into air |

- An old world opens with the new terrain under its edits, keeps every entry, and shows the "older generator" notice once, as now.
- **One push for all changed bytes.** Until then the new steps sit behind an internal option of the generator's context, off by default; the tests turn it on, and the switch-on (task 17) removes it.

## 5. Determinism
- Seeds come from `deriveSeed` with the names `ores.<row>`, `ores.edge`, `lavaLakes`, `lavaLakes.rim` and `freeze`. Renaming one changes worlds.
- Only +, −, ×, ÷, `Math.sqrt` and `core/detMath` (the lake trial used `Math.cos`). Cube roots by a fixed number of Newton steps.
- Ice reads K's own scratch, the tint sampler's double (not its byte), and T's output one voxel around.

## 6. Tests, metrics and goldens
**Unit**
- Veins: equal to a direct reference with no bounding box, in any column order; only stone and deepslate change; hot tries place nothing outside hot land.
- Lakes: sealed, no air opened, no water changed, cells 1 to 14, right heightmaps, the spawn rule.
- Layer: share, release, reopen; the store's two fuzz tests.
- Ice: break, undo, redo, cut, fill, reload; a small frozen lake drains, a frozen sea does not.
- Contact rock: dug where T has a source; the reveal table names none.

**The slow reference** learns contacts and ice in its own plain code, so `DT1.settleReference` and `F4.finalBytes` still compare D's whole output.

**Metrics** (gated from SP8b1; `O1`, `S3`, `A2.contacts` and `A6` on quick and full)

| Part | Bound | Read in the trials |
|---|---|---|
| `O1.present`: 4 × 4-column blocks with each ore, where its band holds ≥ 500 stone or deepslate voxels a column | ≥ 95 % | 98.8 to 100 % |
| `O1.iron` per column | ≥ 30 | 68 to 157 |
| `O1.outOfBand`, 6 blocks allowed | 0 | 0 |
| `O1.diamondBelow16` | 100 % | 100 % |
| `O1.pattern`: vein *centres* by x, z and y mod 16, y against the band's own shares | p ≥ 0.001 | 0.007 or more |
| `O1.visible`: mean per land column, default, at least 6 seeds pooled | 5 to 10 | 7.6 and 8.2 |
| `S3.iceNoSky`, and ice at or above the snow line | 0 | not read |
| `S3.iceShare`: still water under open sky, T_eff below snowline − 0.024 (the wobble's width) | ≥ 95 % | not read |
| `S3.iceBiome`: frozen ocean and frozen river columns with an ice top | ≥ 90 % | not read |
| `A2.contacts`, redefined: lava touching water in D's output (it counted the old marks) | 0 | 0 |
| `A6` (new): lake lava unsealed, touching water, or off its biomes | 0 | 0 unsealed, 0 touching water |
| `A6.perKm2`: lakes per km² of the listed biomes, over ≥ 100 expected lakes | 14 to 28 | not read; the aim is 19.8 |
| `DT1.blocks` (new): D's blocks and fluid over orders, threads and columns alone | 0 | not read |
| `R4` | median ≤ 2,000, p95 ≤ 4,000 | last full run 1,479 / 3,565; ores add 0.1 to 0.2 % |

`R4` starts to gate here and is read again with leaves in part 2. `R2` (0.822 of 0.85) and every other bound stay. If ice misses an `S3` bound, the user is asked; no bound is moved silently.

**Goldens.** New: `sp8b1.registry`, and `sp8b1.region.D`, which hashes D's final blocks *and* fluid over small windows holding ice, contact rock, a lava lake and a vein across a border. Today no golden sees D's blocks. Changed, in the one push: `sp1.params`, the seven `region.T`, `sp7a.region.D.water`.

**Pinned windows [t].** These freeze: `SETTLE_WINDOWS[0]`, `DT1_SIM_REGION` (59 of 96 wet columns), `undoRun` (all 187). These get rock: the contact window (71 voxels), the large_biomes edge window (51), the `simHarness` stream (99), 13 of 64 review links. `lavaScenarios` rests on a generated contact that will be rock. The cold coast stays, for ice, and a warm one joins it; the others get a new site or new expected values.

**Known test work:** with ores on, 45 of 297 golden and stage tests fail [t]; those looked at expect plain rock from the probe.

## 7. Benches and memory
| Row | Bound | Expected |
|---|---|---|
| `terrain.real` p50 / p99 | 13 / 20 ms | about 10.0 ms p50 [t] |
| `decorate.column` p50 | 1.47 ms (1.3 × 1.1285) | at most 1.24 [t]; SP8a's exit read up to 1.236 before this |
| `light.column`, `light.column.lava` | 4 / 8 ms | unchanged |
| `light.column.lake` (new; 48 columns with a lake) | recorded | 4.04 ms p50 [t] |
| Loading, CPU at RD 12 / 16 | +5 % | +2.4 / +1.4 % for ores (one run each) [t] |
| Store at RD 12 / 16 round (0, 0) | ≤ 135 / 208 MiB | 131.2 / 202.3 with ores alone [t] |
| Store round a frozen sea | recorded | up to 8.3 / 13.4 MiB more [e] |
| GPU memory while streaming | 150 MB | 144.4 today, plus about 0.3 of tiles |

SP7f accepted +20 MB for loading. **This part asks for its own: about +17 MiB at RD 12 and +26 at RD 16.**

## 8. CI wall time (an exit criterion)
Today: 325 s, 20 test jobs. **Limit: 360 s on two cold full passes, no new job, and no job over 5:00 (4:40 if it feeds `metrics-merge`).** Expected: unchanged within the machines' spread. The new work is 1 to 2 minutes of job time in all [e], put where there is room.

| Test | Goes to |
|---|---|
| New unit files | `liveness` first (180 s), then `rest` (168 s); each named in `unitShards.mjs` |
| `painters` grows by 14 tiles | stays in `heavy-c` (250 s); if that passes 4:40, `gallery` moves to `rest` |
| `O1` (the trial's windows on six seeds: 2,688 columns of T, about 27 s of one core here [e]), `S3` ice, `A2.contacts`, `A6` | a new `features.metric.ts`, quick and full, in `terrain-surface-large-slice-0` (140 s) |
| `DT1.blocks` | `region.metric.ts`, on the settle windows, already generated |
| U2's eleven leaves | the three `params` parts, as today |
| Nothing new | `persist-render` (286 s): 14 s left |

## 9. Tasks
Target 25 to 30 minutes each. Every push runs GitHub's tests; the laptop runs only what the task touches. **Battery** = all fast tests, build and arch.

| # | Task |
|---|---|
| 1 | The master's lines (§11), the ids SP8b1 to SP8b3, `sp.ts`, the parked threshold rows, the pins that read them |
| 2 | The 14 blocks with flat stand-in tiles: ids, category, colours, schema 9, locks, `sp8b1.registry` |
| 3 | Painters: seven ores in stone, in the chosen style, under SP8a's tile rules |
| 4 | Painters: seven in deepslate, four variants; wall pictures in torchlight for the user |
| 5 | The vein pass and its reference, order and pattern tests. **Battery** |
| 6 | Ores in T behind the option; the probe and the hover line; tests that expected plain rock |
| 7 | The lava-lake step and its unit tests |
| 8 | Lakes in T; heightmaps; the spawn test; `light.column.lake` |
| 9 | The generated-block layer in the store, with its fuzz tests |
| 10 | Contacts in D; the settle's ring; the reveal filter; the reference learns them. **Battery** |
| 11 | The sim and contact rock: `besideContact`, digging it, the two rest audits |
| 12 | Ice in D: the rule, open tops, the edge; the reference learns it |
| 13 | Broken ice: §4.6's four places; clipboard, undo, reload |
| 14 | The X-ray film; ice seen from above, afar and below, in pictures; the ice tile mended if it shows the grid |
| 15 | Metrics: `O1`, `S3`, `A2.contacts`, `A6`, `DT1.blocks`; `sp8b1.region.D`. **Battery** |
| 16 | The pinned windows and scenarios of §6 |
| 17 | **The switch-on,** committed and not yet pushed: the leaves and U2, versions, SP8b1 started, goldens once, the parameter doc |
| 18 | Midway, on that commit: Node's bench, `loadCost`, the quick metrics, Chrome's bench once, a frozen sea at RD 12. **Battery** |
| 19 | The links and shots; **the user's look at the world in a local build;** what they change; then **the one push** and CI |
| 20 | Old worlds (the version 10 fixture; a version 11 world with a build beside new ice, rock and a lake); the older bundle; review minors in one batch |
| 21 | Exit: full metrics, laptop parts, two cold CI passes, documents, the user's check. **Battery** |

- Tasks 18 and 21 may pass the target by their readings alone (one Chrome bench takes about 11 minutes [d]). The laptop's clock is checked first.
- After the push of task 19 any changed byte takes version 13 and new goldens, so the user looks first.
- **If it runs over, drop in this order:** the fourth deepslate variant; the hover names; the film over ice (each to part 2). Ores, ice, lakes and contacts are not dropped.

## 10. What the user checks at the end
Links, made in task 19 (`uiSmoke --links sp8b1`):
1. A cave wall with coal, iron and copper; a deep one with gold, lapis and diamond; rubies under a desert; a cliff with iron and coal.
2. The edge of a frozen sea: break ice, look at the water, look up from below. A frozen river and a frozen mountain lake.
3. Four lava lakes: desert, savanna, badlands, mountain. Break a rim.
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
| M:845, M:921 | ice under `surface.snowline`, after the settle and contacts, with open tops and the wobble; snow layers to SP8d |
| M:872, M:901, M:919-921, M:951 | lava lakes in T, on the surface; D's order as §3; contacts to rock |
| M:384 and the record table | the generated-block layer: ints 232 to 255, the mask in int 15 |
| M:375, M:398, M:1040 | the page keeps every proto for good; decorate-scope Apply is SP8b2's |
| M:500-502 | ores live in T's slots; the figures of §7 |
| M:1585, M:1591, M:1592, a new `A6`, `DT1` | §6's parts and bounds |
| M:1608, M:1790 | `R4` gates from SP8b1, and is read again with leaves |

With them: the `SP…` patterns in `masterSpec.test.ts`, which do not accept a digit after the letter. `docs/backlog.md`'s SP8b lines name SP8b2.

## 12. Calls made here, for the user to check
1. **Ruby's place:** y 4 to 36, mostly under hot, dry land, volcano included (§4.1).
2. "5 to 8 in sight" is a mean. Many columns show none, and amplified land shows 9.7 to 9.8 (§4.1).
3. Memory: about +17 MiB at RD 12, +26 at RD 16 (§7).
4. Lava lakes are usually 5 to 8 wide, not 14; "mountains" leaves out the snowy ones and the volcano (§4.7).
5. Ice floes: a ragged edge, with open water about 20 blocks into the cold side, more in places (§4.4).
6. Cutting, moving or clearing generated ice leaves water too (§4.6).
7. The abyss's rock has no ores until part 3 (§4.1).
8. Ores have their own palette group, and none glows (§4.3).
9. The amounts are sliders; heights and vein sizes are not. An ore slider regenerates the terrain (§2.1, §4.9).
10. The cut line shows neither ice nor contact rock (§4.10).
11. A few generated fluids beside new rock may move when something is built near them (§4.8).
12. The names SP8b1, SP8b2 and SP8b3 (§11).

## 13. Not established
- Ores, lakes, ice and contacts together: the ores were tried in one build, the rest in another. Ice and contacts were timed without the clock check.
- The real density of lava lakes. How the veins look in the 3D world: nobody has looked yet.
- What a frozen sea costs in quads, frame time and GPU memory.
- Old worlds against the new generation: read in the code, not run.
- `R4`, `R1` and the rest audits on their own regions with these changes.
