# SP8a, part 1: textures (Design)

Date: 2026-12-28
Status: **Complete (2026-12-30)**, merged into `main` and published (§15.7); §15 says what was built, what was read and the looks still left to the user, which block nothing. **Approved by the user, 2026-12-29**, with the choices of §2.2. The look, the approach and the scope are the user's decisions of 2026-12-28. The technical calls are listed in §10 for the user to check.
Size: L, 25 plan tasks (§11). One sub-project, one merge. Branch `sp8a/textures`. The generated world does not change: `GENERATOR_VERSION` stays 11.

Parent: the master spec `2026-09-26-architecture-design.md` ("M:n" is its line n at 2461a186), §4.6, §4.7 and the SP8a entry.
Inputs, untracked, in `.superpowers/sp8a/`: `recon/*.md`, `styles/styles/mezcla3.mjs` (the chosen look), `galeria/galeria.html` (all sketches).

Labels: **the user's** = decided by the user. **My call** = filled in here (§10). Numbers: **[m]** measured or counted, **[d]** taken from a document, **[e]** estimated.

## 1. Intent
Today every block is one flat colour. After this part each block shows its material, grass takes the colour of its biome, and leaves, plants and glass are drawn with real holes. The user already recognises the biomes by their colours alone (SP6b spec:1751): textures must add to that, not blur it.

**Goals**
- G1. Every block has 32 × 32 textures on all its faces, in the style the user chose for it.
- G2. No visible repetition: up to 3 variants a tile, and quarter turns where the material has no direction.
- G3. Grass takes the colour of its climate, and so of its biome, on top and in a ragged fringe on the side, and changes smoothly between biomes.
- G4. Oak leaves, short grass, fern, dandelion, poppy and glass work as blocks with holes, placed by hand.
- G5. A gallery inside the game that runs the game's own painters, with a link on the start screen.
- G6. No gate is loosened: first load, frame time, GPU memory, R2 and R5 keep their bounds.

**Non-goals:** block shapes and see-through ice (SP8d); plants and trees in the generated world (SP8b); water colour by biome, moving water and lava, resource packs, quality presets (SP11).

**It is a failure if**
- a tile looks like, or was made from, a tile of Minecraft or of a texture pack;
- a hillside or a wall shows a repeat grid, or far ground turns blotchy or sparkles;
- a biome can no longer be recognised from afar;
- an old saved world opens differently, or shows the "older generator" badge;
- the gallery shows something other than what the game draws.

## 2. The look
### 2.1 The user's decisions
"Slightly retro but immersive and with its own personality": 32 × 32, neither Minecraft's 16 × 16 nor very HD. Chosen block by block from four painted styles:

| Blocks | Style |
|---|---|
| grass, dirt, stone, sand, sandstone, snow; oak log (bark and end), bricks | natural grain |
| cobblestone and all cave blocks: deepslate, moss, dripstone, the five abyss blocks | hand-painted |
| gravel | hand-painted, softened |
| oak planks | carved, with a little more grain |
| every other block | between natural grain and hand-painted |
| the green fringe on the grass side | 3 pixels longer than in the first page (`mezcla3`) |
| the abyss without a light | as dark as today |

Also decided: the game paints the tiles when it opens (§3); the terrain keeps its flat colours and the wools move to tones of our own (§4.8); ice stays opaque until the shapes; painted pictures in the hotbar and inventory; the five new blocks of G4.

### 2.2 Chosen from pictures (the user, 2026-12-29)
From the options pages in `.superpowers/sp8a/opciones/` and `.superpowers/sp8a/clima/`; the sketches there show the look, and the painters are written anew under §2.3 and §4.4.

- **Wool: felt** (`lana.mjs`, option a): pressed wool, almost smooth, with short loose fibres that cross in every direction.
- **Dripstone: fine-grained travertine** (`espeleotema.mjs`, option e): even stone of fine grain, with small pores and short, faint growth lines.
- **Obsidian: small flakes** (`obsidiana.mjs`, option e): many small curved flakes in dark, very close tones, with a faint gleam now and then.

**The 16 wool colours** (task 13):

| Wool | R, G, B | Wool | R, G, B |
|---|---|---|---|
| white | 242, 234, 216 | light gray | 186, 182, 170 |
| orange | 234, 128, 54 | cyan | 48, 134, 126 |
| magenta | 168, 52, 118 | purple | 106, 62, 130 |
| light blue | 122, 170, 198 | blue | 46, 78, 134 |
| yellow | 222, 190, 50 | brown | 98, 59, 39 |
| lime | 156, 180, 62 | green | 60, 104, 66 |
| pink | 222, 142, 150 | red | 180, 48, 44 |
| gray | 112, 110, 118 | black | 24, 17, 12 |

**Grass and leaves by climate: the medium strength** (`colores.json`, option b). Each colour sits at one climate point (temperature, humidity); between points they are blended by the inverse of the distance, to the third power, in sRGB, as the chosen pictures were:

| Climate point | T, H | Grass | Leaves |
|---|---|---|---|
| meadow and plains (today's green) | 0, −0.4 | 95, 159, 53 | 74, 126, 42 |
| cool meadow | 0, 0 | 88, 152, 56 | 67, 118, 44 |
| savanna | 0.4, −0.4 | 160, 151, 70 | 138, 128, 56 |
| taiga | −0.4, 0 | 92, 138, 104 | 74, 114, 86 |
| forest | 0.2, 0.4 | 68, 131, 57 | 50, 100, 44 |
| dark forest | 0.1, 0.8 | 50, 102, 50 | 38, 78, 38 |
| swamp | 0.5, 0.8 | 108, 122, 54 | 82, 95, 42 |
| jungle | 0.8, 0.6 | 56, 146, 38 | 40, 110, 30 |

Known and told to the user: swamp and dark forest share their humidity, so a cool swamp takes the dark forest's green.

### 2.3 Originality (a new written rule)
- Nobody working on a tile, person or agent, opens, copies, traces, measures or imitates a tile of Minecraft or of a texture pack.
- Each painter starts from one sentence about the real material, written above its code, and builds the picture from this project's own noise, cells, lines and seeds.
- Arrangements known from other games are avoided: plank joints, cobble layouts, torch pixels.
- 25 flat colours began as Minecraft's average colours (`src/textures/flatColors.ts:5-6`). The 16 wools move. The other nine stay (§4.8), and so does the log end (`LOG_END_COLOR`, `src/textures/layers.ts`). An average is not a drawing.

### 2.4 Rules every tile must meet (tested)
1. **Mean colour.** Each tile has a target: its block's flat colour, or its own entry in the tile table for a face that differs (log end, grass side, podzol top and side, torch sides and top). The mean of every variant is within 10 of 255 per channel. Tinted tiles are measured after the meadow's tint (§4.5).
2. **Mean from afar.** The same in linear light, which is what the smaller mip levels show: within 12.
3. **Variants match and differ.** Means at most 2 apart, or far hills turn blotchy. Pixels at least 1 of 255 apart on average. The master asks 4 (M:1541), but 16 of the sketched tiles are calmer, snow at 1.2 [m], and the user approved snow, stone, sand and planks as they were sketched (the stone was painted anew on 2026-12-30, softer still: the user's choice "e", §15.2). One exception, for the dandelion alone: the user chose the sketch's white seed clock for its third variant (2026-12-29), so its means may lie 13 apart, nearly all of it in blue.
4. **Edges.** Any variant meets any other: the step across the edge is at most 1.2 × the mean step inside, plus half a level. For turned tiles, also after each quarter turn. The table says on which axes a tile's copies meet: the two fringed sides only left and right, the ladder only up and down, plants and torches on none. Glass is outside this rule too: its frame's dark side lies against the next pane's lit side, and that step is the drawing the user asked for (§15.1).
5. **Turning.** Only tiles without a direction. Never: sand, sandstone, planks, logs, bricks, deepslate, grass side.
6. **Colours.** At most 12 a tile; at most 16 where two materials meet (grass side, podzol side, flowers, torch). Of the 65 sketches, only podzol side (15), grass side and dandelion (14) pass 12 [m].
7. **Same bytes** in Node, Chrome and Firefox.

## 3. How the tiles are made: painted when the game opens
The user's choice (approach A). The other two gave the same picture: a file made at build time (a build step and a check that file and code agree), and image files drawn by hand (rejected: about 200 pictures for each change of taste).

- **Paint time [m]:** all 65 sketch tiles, 191 pictures, take 460 to 581 ms of one core (five runs). The 17 chosen ones take 152 to 157 ms, and 157 to 163 with the project's own sine, cosine and exponential. Node 24, this laptop on mains, other light work running, clock cap not checked. No browser timing exists yet.
- **The room:** the first load reads 6,094 ms with 4 workers against a gate of 7,000, and 4,500 with 6 (`assets/sp7e/`) [m]. The renderer needs the tiles only when it compiles, after the meshes, so painting beside the world's generation has seconds to spare.
- **If the tiles are late** in the midway reading with 4 workers: first speed up the slowest painters; if that is not enough, paint at build time (about two more tasks [e]; the painters are pure functions).

## 4. Design
### 4.1 Names, tiles and layers
- **Tile names** live in the new `src/core/tiles.ts`; a tile's id is its place in the list, and id 0 is "missing" (magenta). `world` may import only `core` and `world`, `textures` only `core` and `textures` (`test/arch/rules/imports.ts:17-19`), so `core` is the only place both can read.
- **`FACE_TEX[6 × state + face]` holds the tile id.** The table exists, is 0 everywhere and is read by nothing but the golden digest (`registry.ts:229`, `sp3aGoldens.ts:55`). With layers in it, as M:314 says, one more variant would renumber it.
- **The layer table** (`src/textures/layers.ts`, which the mesher may import) gives each tile its first layer, 1 to 4 variants, whether it may be turned, its kind (opaque, cutout, tinted) and its target mean.
- About 72 tiles and 210 layers [e]: the 65 sketched, tops for both sandstones, dripstone and shale, a turned bark for a log that lies down, the torch's top, and "missing".
- One layer with its mips takes 5,460 bytes: **1.1 MB** of the 2 MB limit (M:2081), which allows 384.

### 4.2 The mesher and the vertex
- Key A holds the state in 10 bits (`greedy.ts:130-138, 192`); a state id of 1,024 or more would spill into the tint. It now holds the tile's first layer, and one of the free bits 28 to 30 holds the pass.
- The log-end layer, glass's frame bit and "lava is the layer after the states" go (`greedy.ts:71-72, 208-211`). Lava's layer still implies its own light, because its `flags` hold its corner drop. `boxes.ts`, the lava faces of `fluid.ts` and the spike's `stressScene.ts` also write the state as the layer and move to the table. `boxes.ts` draws the torches from a table of pieces (§4.6).
- In the solid word, bit 30 is glass's frame and bit 31 is spare (`packing.ts:54-63`). They become "variants − 1", and the `randomRotate` flag says "may be turned". Both follow from the layer, so they split no quad, and the master's layer-info texture (M:1135) is not needed.
- **Variants and turns are chosen in the shader, never in the vertex.** R2 reads 0.822 against a bound of 0.85 [d]; variants in the vertex would break nearly every merge.

### 4.3 The shader
- **Coordinates** come from the position, as glass's frame does today (`terrain.glsl.ts:126-133`). Before taking the block's cell, the position steps 1/16 of a block inwards: a face lies between two cells, and a ladder's plate is only 1/8 thick.
- **The origin** moves in steps of 512 (`floatingOrigin.ts:9`). A uniform with the origin modulo 1,024 goes into the hash and the tint look-up, or every variant and tint would jump after a long flight.
- **Turning** is done with `textureGrad`, on every tile that may turn (§2.4 rule 5), not only on the hills; no layer is stored turned (set 1 of §6). Tiles with a direction rely on their variants.
- **Slow variation** of ±5 % over 64 blocks (M:1138) goes in the tint texture's fourth byte. It is for all ground, so that texture is read on every opaque pixel (§6).
- **The ghost** turns its mesh after the layer was chosen, so for logs it must also swap the two bark tiles.
- Chrome's and Firefox's renderers share this source: one implementation.

### 4.4 Painters, the worker and the mips
- `src/textures/painters/*.ts`: one file per family (`hill`, `cave`, `built`, `ground`, `look`, `plants`) over one core of seeded noise, palettes and edge rules.
- They join the determinism rules (`DET_DIRS`, `test/arch/rules/banned.ts:28`). The sketches use `atan2`, `hypot`, `cbrt`, `pow` and `**`, all refused there; `core/detMath` has sine, cosine and exponentials only. The missing ones are avoided, or added to `detMath` with their tests.
- **A short-lived worker of its own** paints and ends: its entry in `src/workers/`, started from `src/engine/`, the only layer that may start one (`imports.ts:67`). The generation workers are not used: half a second of painting would cost the load about 0.12 s [e].
- **If the worker fails**, the page fills the same array with the flat colours and says so in the notice row. The world still opens. A torch is then a thin flat stick, clear beside it, and not its whole crossed sheets.
- **Mips are made by the painter**, averaged in linear light. For leaves and plants each level keeps the share of covered pixels, or they would thin out with distance: its pixels are 255 or 0, those of most alpha first and equals in reading order. One exception, for a tile whose outermost pixels are all drawn, today only glass: at 16 × 16 and 8 × 8 its top row and left column stay whole, so the thin frame does not break up from afar. Glass then draws 0.24 of its pixels at 8 × 8, against 0.14 in the tile. They go up in a `CompressedArrayTexture` with `RGBAFormat` and plain data, because three uploads only level 0 of a `DataArrayTexture` (§6).
- Nearest pixels up close, mipmaps from afar, anisotropy 4 at Medium (M:1315). three ignores `anisotropy` when `magFilter` is nearest, so it is set by hand with `gl.texParameterf` after the upload; otherwise it stays at 1 with no error. On a software renderer it is left at 1 on purpose (`tileArray.ts`): more blends the texels up close and costs about 40 % of the frames.

### 4.5 Biome colour
- **Stage D writes `tintTH`** (`aux.ts:25`: 768 bytes, zero today, written by nobody): temperature and humidity per block column. The third byte, the master's "override", stays 0 (below). No golden changes: the only golden of D hashes fluid alone. Written in T, seven would, and the generator version with them, since `regionHash` covers all of aux A (`region.ts:126-128`).
- **D gets its own small sampler:** T and H need 4 of the climate's 12 noises (`climate.ts:53`) at 25 points, about 0.03 to 0.05 ms a column [e]. The full column sample costs 0.33 ms on D's 1.13 ms (`test/baselines.json`): 1.296 × the baseline against a gate of 1.30.
- **`decorate` stays at stage version 3,** against the habit of raising a stage's version when its output changes. The badge compares `genKey`, which hashes the stage versions (`stage/hash.ts:33`, `saves.ts:284`), so raising it would mark every saved world as older though no block moved. This is safe: tint is not saved, is written again on every load, and the test regions' cache is also keyed by the source files (`test/harness/cache.ts:70`).
- **The tint texture** is one 1,024 × 1,024 RGBA8 square that repeats over the world (4 MB), read on every opaque pixel because its fourth byte holds the slow variation (§4.3). A column's 16 × 16 square is uploaded in the frame in which the column appears or changes, or a reveal or an Apply would flash the wrong colour.
- **How it is sent (amended 2026-12-30, §15.6):** three sends the whole square once, at its first use. After that the renderer sends, before each draw, every column written since the last one: its own 16 × 16 texels from a buffer of 1,024 bytes, one `texSubImage2D` a column. Past 200 columns at once it sends the whole square. Never through three's `updateRanges`.
- **Two colour maps,** grass and foliage, 256 × 256, one axis temperature and the other humidity, read only where the vertex says "tinted". Each is blended from a short list of our own colours, each set at one climate point (§2.2).
- **The meadow's point** is the middle of the box that plains and meadow share (temperature 0, humidity −0.4; `biomeDefaults.ts`). There the map holds exactly 95, 159, 53. Away from it the colour drifts towards the neighbours', also inside the meadow: that is the smooth change of G3.
- **No biome override in this part (my call).** The master names one (M:387, M:821) and never defines it. A colour set by `surfaceBiome` would cut a hard, jagged edge, because that is one biome per block column. Temperature and humidity alone change smoothly, also across column borders. The price: swamp, dark forest and jungle share their humid climate, so their grass differs only by temperature; mud and podzol patches still tell them apart.
- **No double tint.** On opaque tiles alpha is the tint mask: all of the grass top, only the fringe of the side. On cutout tiles alpha is the hole, so leaves, short grass and fern are tinted whole and the flowers not at all.

### 4.6 Blocks with holes
- **The five new blocks in one commit,** after `FACE_TEX` is filled: states 66 and up. The names are permanent. They can be placed and picked; the generator places none.
- **Leaves** are drawn also against other leaves (the mesher's table for it is empty, `greedy.ts:88-92`). As written it would draw both faces of the pair on one plane, and the cutout pass is double-sided (`materials/index.ts:109`), so they could flicker. Only the face that looks to +x, +y or +z is drawn, and glass and ice drop theirs towards a leaf.
- **Leaves and water (my call):** a leaf block always keeps its whole faces, at any water level, so a shallow flow (1/9 of a block) opens no hole above the water. Today's rule that drops a cutout face towards water (`greedy.ts:187-189`) does not apply to leaves. The water is drawn as today and shows through the holes. Where both lie on one plane the leaf wins, by a small depth offset on the cutout material, as the ghost's fluids have (`ghost.ts:231`). The fluid mesher does not change for this.
- **If it still flickers** in task 19's shots (full, shallow and falling water): the water's sides step 1/32 of a block inwards inside a leaf block, whose state the water's vertex already carries (`fluid.ts:479`).
- **R1's brute force** gets both leaf rules in task 19, with the mesher.
- **Plants** are two crossed sheets from a small new mesher (`mesh/cross.ts`), with face codes 6 and 7, which today would be shaded as undersides (`FACE_SHADE[min(face, 5)]`). The ± 1/4 shift is applied in the vertex shader, after the texture coordinates. Plants can be aimed at and broken, do not block walking, and flowing water washes them away as it does torches.
- **The torch** (the user, on the midway pictures: it is to look like the sketch's) has a shape of its own: four upright sheets, 2 px from the axis, close into a stick 4 px thick with a dark rag round its head; a lid closes the rag and a small cap the stick's foot; the flame is two crossed sheets through the axis. The wall torch is the same, upright against its wall. Positions are whole eighths and 2 px is half of one, so two free bits of the vertex's `flags` say "half an eighth further" (8 on a side, 1 and 8 for x and z on the cap) and the vertex shader adds it. On a side, bit 1 says that the face's shade does not darken it, so the flame is as bright on both sheets; the lightmap still applies. That is 8 quads (6 before), 7 on a floor or against a wall (5 before): the 2 more buy a single tip, since a flame painted on the four sides shows several. Aiming, outline and placing keep the 8 px box, over which the flame's tip stands 1 px.
- **Glass** becomes a painted tile: thin frame, a few glints, clear inside. **Ice** stays solid with a painted tile.

### 4.7 Where flat colours stay
`flatColors.ts` stays as the average colour of each block, for the map's voxel slices, the inspector's slices and SP11's far views. The X-ray keeps its own flat colours (M:2076). The hotbar and inventory show the painted tile.

### 4.8 The wools move
Today's 16 values began as Minecraft's averages. All of them change in **one task (13)**, to the values of §2.2.

| Place | What it does | In the task |
|---|---|---|
| `src/textures/flatColors.ts:55-70`, comment `:5-9` | the values | changed |
| `voxelPalette.ts:70-85` | the cut line's Voxels slices and legend, the block slices, the test PNGs | follows by itself |
| `buildHud.ts:28`, `palette.ts:100` | hotbar and inventory squares | follows by itself |
| `textureArray.ts:26` | the flat array, and the failure path after task 7 | follows by itself |
| `flatColors.test.ts:61, :120`, `crossSectionVoxels.test.ts:71` | no value is pinned, only distances | must stay green |

- **The limits on the new colours:** at least 24 (summed difference) from every other block, the log end, the sky, water, lava and "unknown"; black wool more than 30 from obsidian, whose nearest colour is pinned as abyss stone at 30.
- **No golden moves.** Nothing under `src/gen`, `src/world` or `src/metrics` reads the table, and no golden hashes a colour.
- **No panorama moves for this reason:** the generator places no wool. All six are shot again at the exit because of the textures.
- **Saved worlds:** they hold block names, not colours. A wall of wool opens with the new tones. The parameters' schema number goes from 7 to 8 with a migration that changes nothing, because a build that does not know the five new blocks (§4.6) would turn them into air, so a world opened once with SP8a is refused, and left as it is, by the published build until SP8a is published (SP7e spec §12.1). SP8b1 takes the number to 9 in the same way, for its 14 ores (amended by SP8b1, its design §4.11).
- **Only the wools move.** Planks, log, bricks, cobblestone, glass, torch, wall torch, ladder and ice keep their values: the user has just approved the look of several of them, painted around those means.

## 5. The gallery
The sketch in `.superpowers/sp8a/galeria/` serves until this replaces it.

- **A route:** `/?textures`, one more branch beside `?map` and `?selftest=1` (`src/main.ts:97-114`). The game is one `index.html` whose address chooses the screen, so neither `vite.config.ts` nor `vercel.json` changes.
- **Reaching it:** a link "Textures" on the start screen beside Map and Selftest (`worldsMenu.ts:264-272`), and a button in the inventory and in the help that opens a new tab, so the world stays open. `/?textures=stone` opens one block.
- **It shows,** in the inventory's groups: each block's faces, large; its variants; a wall of 5 × 5 blocks with variants and turns as in the game; the smaller mip levels; for tinted blocks a choice of climate (§2.2's list). It needs neither WebGL nor shared memory, so it also opens on a phone.
- **As built** it opens with an index, one card a block, and a search by name; faces, variants, wall and levels are in a block's detail, one click away.
- **Why it cannot differ:** it imports the game's painters, layer table and block list and has no list of its own. One thing is a copy: the shader's hash that places variants is written again in TypeScript. Fixed values pin that side; one comparison with the game is done by hand at the exit.
- **Tested:** the build fails if a tile has no painter (`Record<TileName, Painter>`); a unit test fails if a face has no tile, a tile no block, or the gallery leaves out a block.
- It compares each tile's fingerprint with the recorded one and names those that differ: the check for Firefox.
- It is built early (task 8), so the user can follow the painting.

## 6. The trial before the painters
Until this trial nothing measured said what textures cost on the Iris Xe. Before any painter was ported, noise tiles in an array of the real size were read for frame and GPU time at RD 12, 1080p, in one scripted flight. Four questions, no product code kept:
1. `textureGrad` with a turn for each block, against ready-turned layers for the five hill tiles (§4.3).
2. Anisotropy 4 against 2.
3. The tint fetch on every pixel, against only on tinted ones.
4. Which upload path takes our own mips.

**Decision rule (my call):** the richest set whose GPU p95 while streaming is at or below 3.6 ms (my number, no gate). Today's is 2.36 [m]; at 240 Hz a frame lasts 4.17 ms, and past that the screen falls to half its rate. The sets, in order; the first that fits is built:

| Set | Turning | Slow variation | Anisotropy |
|---|---|---|---|
| 1 | every tile that may turn, by `textureGrad` | yes | 4 |
| 2 | the five hill tiles, by ready-turned layers | yes | 4 |
| 3 | as 2 | no (→ SP11); tint read only on tinted pixels | 4 |
| 4 | as 3 | no | 2 |

Turning on the hills is never dropped, because it is what keeps G2: ready-turned layers cost memory, not frame time [e]. If set 4 had also read above 3.6 ms, the work would have stopped before task 3.

**The figures** [m], in ms while streaming (legs L1 to L6): the median of three runs a set, four for the base, with the range of the GPU p95.

| set | GPU p95 | frame p95 | fits |
|---|---|---|---|
| base (flat colours) | 2.470 (2.286-2.486) | 4.17 | – |
| 1 | 2.679 (2.679-2.816) | 4.17 | yes |
| 2 | 2.662 (2.646-2.751) | 4.17 | yes |
| 3 | 2.671 (2.666-2.707) | 4.17 | yes |
| 4 | 2.649 (2.618-2.650) | 4.17 | yes |

**Built: set 1.** It is the first that fits, and 0.21 ms above the base. That understates the extra work: the Iris ran at a higher clock for the textured sets (median 750 MHz against 700).

- **Conditions:** 2026-12-29, 01:39 to 02:29, on mains, Chrome 158 under X11, 6 workers, RegionBatch, 240 Hz (4.17 ms a frame, so the frame p95 is the screen's pace). Renderer: "ANGLE (Intel, Mesa Intel(R) Iris(R) Xe Graphics (ADL GT2), OpenGL 4.6)". Anisotropy read back from WebGL: 4 in sets 1 to 3, 2 in set 4.
- **Every run carries one warning,** the load average after it (3.0 to 4.2, against the tool's 2). The bench raises it by itself: all 16 runs began under 1. They count by the controller's ruling. For the first base run the load of other programs was not sampled.

**The four answers:**
1. **`textureGrad`.** Set 1 reads 0.017 ms above set 2, less than one set's own spread, so the 45 ready-turned layers are not needed.
2. **Anisotropy 4.** No measurable difference from 2 (set 3 against 4: 0.022 ms). It must be set by hand (§4.4).
3. **The tint texture is read on every pixel,** and the slow variation stays. No measurable difference from tinted pixels only (set 2 against 3: −0.009 ms).
4. **`CompressedArrayTexture` with plain data.** Every texel of all six levels was read back and was ours, on the proof page (three layers of flat colour), not from the flights' array of 210 layers. `copyTextureToTexture` from a `Data3DTexture` and direct GL calls work too; `DataArrayTexture.mipmaps` leaves levels 1 to 5 black with no error.

**Not measured:** the cutout pass (leaves, plants, glass), the tint upload per column, caves, water, RD 16, Firefox. The tiles were noise, not the painters' work. In all four sets the grass side's fringe showed greyish pixels from mid distance, probably because the mips average grass and dirt before the tint is applied; the real tiles need an answer. A second fault stood beside it, dots or a line along the block's lower edge, because the repeating tile blends its last row with its first; §15.1 has what was done.

## 7. GPU memory
| Part | MB |
|---|---|
| Streaming peak today (`assets/sp7e/bench-iris-chrome.json`) | 138.8 [m] |
| Tint texture / texture array with mips / two colour maps | 4.0 / 1.1 / 0.5 |
| **Expected** | **144.4 [e], gate 150** |

- Set 1 stores no turned layers, so the array stays at 1.1. The trial's runs of set 1 read 144.4 to 144.5 while streaming [m], with 210 layers and no cutout buffers.
- The edit leg, recorded and not gated, reads 148.9 today [m] and would read about 154.5.
- Each region that holds a cutout block adds 0.11 MB. That buffer is already created on demand (`regionBatch.ts:379`, `regionMesh.ts:578`), so SP4b's note for SP8a is met.
- `gpuEstimateOf` (`renderer.ts:524`) counts one array and the lightmap. It learns each new texture and our own mips **in the task that adds them**, or the gate would not see them.
- Lever, if it reads over 147: a tint square of 512 × 512 is enough at RD 12 and gives back 3 MB.

## 8. Tests, gates and goldens
- **Painters** (unit): §2.4 for every tile and variant, and a fingerprint of the bytes.
- **A lock file instead of goldens.** The governance check refuses a changed or removed golden without a new `GENERATOR_VERSION` (`governance.ts:46-52`), so every later brush stroke, or a new tile for a block, would need one. The fingerprints and the `FACE_TEX` table go into `test/textures.lock.json`. What it must respect:
  - an accept command, `test:accept-textures`, like the three that exist, and a test that fails while file and code differ;
  - `src` may import only `test/goldens.json` from `test/`, in `main` and `ui` (`imports.ts:50-53`): the gallery needs one more line there;
  - it is named in the impact map (`LOCKS`, `DATA_EDGES` and, as built, `NO_ROW_PATHS`, `test/harness/impactMap.ts`), or CI cannot place a change to it.
- **Registry goldens:** the four that hash `FACE_TEX` (`sp3a`, `sp3c`, `sp6b`, `sp7e`) hash 0 in its places from now on, so their values stay equal, and the lock file covers the real table.
- **Changed on purpose:** `decorateStage.test.ts:240` ("tintTH all 0" becomes a comparison with T and H, the third byte still 0); the `FACE_TEX` zeros and the block and state counts in `blockDefs.test.ts`; `meshFluid`'s two hashes; the packing, materials and flat-array tests.
- **R1** (bound 0): its brute force learns leaves (§4.6), crossed plants and "cutout beside fluid", with glass beside a listed flow as a fixture. **R2, R5, M1:** bounds unchanged.
- **The world is untouched:** all 69 goldens equal, and a world saved before this part opens without the badge.

## 9. Measurements and CI
- **Laptop** (mains and clock check first; lengths [d]): the trial (about 15 min [e]; it took 50, 01:39 to 02:29); midway, after task 14, the Chrome bench with 6 and with 4 workers (11 min each), Node's bench (10 min) and the full metrics once; at the exit the same, flight and entering a world (2 min each), selftest and smoke (3 min), and the user's look in Chrome and Firefox. Every Chrome figure goes stale with the first change under `src/render/`, so none is taken in between.
- **CI wall-time impact:** `main`'s last full run took 5:29 against a limit of 6:00, with 20 jobs [d]. This part adds 15 to 40 s of unit time in all [e] and a few seconds to R1, no job, and no test that generates terrain. `unit (rest)` is full (4:23 of 5:00), so every new unit file is named in `heavy-c` first (2:13 [d]), then `heavy-a`. Expected wall time: unchanged within the machines' spread. Exit: at or under 6:00 on two full passes.

## 10. Calls made here, for the user to check
1. **Only the wools change colour.** Planks, log, bricks, cobblestone, glass, torch, ladder and ice keep theirs, though they also began as Minecraft averages (§4.8).
2. A new sub-project, **SP8d, block shapes**, takes everything this part leaves of SP8a. SP9 waits for both.
3. The new blocks are oak only. Birch and spruce leaves come with their logs in SP8b.
4. The gallery is in English, like the rest of the game, and public at the game's address. It also has a button in the inventory and in the help.
5. Colour limits of 12 and 16, and calmer variants than the master asked (§2.4).
6. If painting proves too slow at the opening, the fallback is painting at build time (§3).
7. A lock file, not goldens, for the painters and the face table, and tile ids in `FACE_TEX` (§4.1, §8).
8. `decorate` stays at version 3 (§4.5).
9. Leaves in or beside water keep their whole faces, and the water shows through the holes (§4.6). Between two leaf blocks only one face is drawn, and glass and ice drop theirs towards a leaf.
10. The trial takes the richest set under 3.6 ms, gives up slow variation before sharpness at a slant, never turning on the hills, and stops to ask if nothing fits (§6). What is cut if time runs out: §12.
11. Grass colour comes from temperature and humidity alone, with no colour of its own for any biome. Today's green is exact at the meadow's middle point (§4.5).

## 11. Tasks
Target: 25 to 30 minutes each, 10 to 13 hours. SP7e's median was 52 minutes [d], which would make it about 22. "Battery" = all fast tests, build and arch checks.

| # | Task |
|---|---|
| 1 | The split and the master's lines (§13), the pins that read them, SP8a started |
| 2 | **The trial on the Iris Xe** (§6), and its decision written down |
| 3 | Tile names; `FACE_TEX` filled; the four goldens kept; the lock file and its rules |
| 4 | Layer table; mesher and packing on it, with flat 32 × 32 stand-ins; log-end layer and frame bit gone |
| 5 | Painter core: noise, palettes, mips, the rules of §2.4 as tests. **Battery** |
| 6 | Shader: coordinates, origin, variants, turns, lava; the tint mask, with the meadow's colour everywhere until task 17; the ghost |
| 7 | Worker, upload, filtering, failure path; the GPU estimate learns the array |
| 8 | **The gallery**, its links and its tests |
| 9 | Painters: the hill (grass top and side, dirt, stone, sand, sandstone, snow, gravel) |
| 10 | Painters: the caves (deepslate, moss, five abyss blocks). **Battery** |
| 11 | Painters: planks, log, bricks, cobblestone, glass, torch, ladder |
| 12 | Painters: other soils and rocks, red sand and sandstone, 7 terracottas, ices, lava |
| 13 | **The looks chosen from the options page:** wool with its 16 new flat colours (§4.8), dripstone, obsidian |
| 14 | **Midway:** the user's look; laptop reading with 6 and 4 workers; the long metrics once. **Battery** |
| 15 | D writes T and H with its own sampler; its bench row |
| 16 | Tint texture: upload with the reveal, Apply, teleport, both renderers; the estimate learns it |
| 17 | Colour maps and their list of colours (§2.2), slow variation; shots of three biome borders for the user |
| 18 | The new blocks in one commit: states, flat colours, categories, counts |
| 19 | Leaves: painter, table, light, the two face rules in mesher and brute force, shots in water. **Battery** |
| 20 | Crossed plants: mesher, shift, painters |
| 21 | Crossed plants: aiming, placing, breaking, washing away |
| 22 | R1's rules for plants, and the glass fixture; the X-ray's flat colours pinned |
| 23 | Painted pictures in the hotbar and inventory. **Battery** |
| 24 | Review links and shots; packed ice and the badlands bands judged; panoramas; review minors in one batch |
| 25 | Exit: laptop parts, two CI passes, documents, the user's check in Chrome and Firefox |

Tasks 14 and 25 pass the target by their readings alone: 32 and about 39 minutes of laptop time (§9). Tasks 2 and 4 are the likeliest to overrun among the rest [e].

## 12. What is cut, and where it goes
| Item | Goes to |
|---|---|
| Stairs, slabs, doors and the other shapes, with all their received points; see-through ice | SP8d |
| A kept face beside a neighbour column's flow (M:2079) | SP8b, which already lists it (M:2091) |
| Water colour by biome; moving water and lava textures | SP11 |
| Trees and plants in the world; birch and spruce | SP8b |

**If it runs over, drop in this order:** hotbar pictures (23); slow variation (part of 17) to SP11; crossed plants (20, 21) to SP8b. Biome colour, leaves and the gallery are not dropped. Dropping 23, 20 or 21 undoes something the user agreed to, so the user is asked first.

## 13. What this amends in the master (task 1)
| Lines | Change |
|---|---|
| M:1151, M:1155 | 16 × 16, 4 to 6 colours, "about 15 ms", 2 to 4 variants → 32 × 32, §2.4's colours, about half a second, 1 to 4 variants |
| M:1541 | ≤ 6 colours and variants 4/255 apart → §2.4; one variant is enough for torch and ladder |
| M:314 | `FACE_TEX` holds tile ids; the layer table is `textures/layers.ts` |
| M:1098, M:1101 | bits 30 and 31 hold "variants − 1" |
| M:1071 | one face between two leaves; leaves keep their faces towards water; glass and ice drop theirs towards leaves |
| M:1135-1139 | no layer-info texture; turning by `textureGrad`; slow variation from the tint texture; the origin uniform |
| M:503, M:1781 | the array at 32 px: about 210 layers, 1.1 MB; Medium's textures and tint about 5.6 MB |
| M:146, M:192, M:255 | `core/tiles.ts` beside the painters; the `?textures` page; `textures/painters/` under the determinism rules |
| M:387, M:552, M:821, M:871 | D writes `tintTH`, with its own sampler; the override byte stays 0 |
| M:410, M:2071-2082, M:2109, M:2164, M:2174, M:2183 | the split: a new entry SP8d (SP8a, SP5a) after SP8c, SP9 depends on it, a row in the parts table; the shapes' lines move there, none dropped |
| M:107-108, M:149-153, M:319, M:327, M:1086, M:1260-1271 | "SP8a" → "SP8d" where it means shapes |
| M:1154, M:1209, M:2078 | water and lava frames and the water tint: SP11 |

With them move `src/core/ids.ts`, `test/harness/sp.ts` (SP8d, and SP8a in `STARTED_SPS`, which is part of the thresholds lock), `sp.test.ts`, and the lines of `masterSpec.test.ts` that read the SP8a entry or end at SP9. The originality rule (§2.3) is added to M §4.7 and to `CLAUDE.md`.

## 14. Not established
- What the cutout pass and the tint upload cost on the Iris Xe, and the paint time in a real browser.
- Whether the sketches keep their look when the functions refused by §4.4 are replaced: only the time was measured, and only for three of them.
- Whether the depth offset of §4.6 is enough to keep leaves and water from flickering.

## 15. As built
Written on 2026-12-29 at 50c19dca, §15.5 to §15.7 on 2026-12-30. The figures of §15.4 were read on bdd2fd4c, and `src/` stayed the same up to the fix of §15.6; the bench with 6 workers was read again after it, on 96a027dd. This part is **merged and published** (§15.7); §15.5 has the exit's figures and what is left to the user. "The branch review" is the review of the whole branch, at abe64817.

### 15.1 What differs from the approved text, and why

| Where | As built | Why |
|---|---|---|
| §4.6, the torches | flat sheets of their own, thinner than the box, in place of a painted box; 8 quads a torch, 7 on a floor or against a wall | the user wanted the sketch's torch (§15.2) |
| §2.4 rule 4, glass | a frame one pixel thin, lit above and left, dark below and right; out of the edge rule; kept whole from afar (§4.4) | the user's choice (§15.2); the plain rule for the smaller levels broke the frame up from about 20 blocks |
| §2.4 rule 3, dandelion | its variants' means may lie 13 apart | the user's choice (§15.2) |
| §2.4 rule 1 | the grass side, the podzol top and the torches have a target of their own too | the grass side and the torches show two materials, whose mean is not the block's flat colour; podzol's flat colour looked olive once painted |
| The ladder | its rungs end at columns 4 and 27, a pixel shorter than the sketch's; between two ladders of one state, one over the other, no face is drawn | on the plate's narrow sides a rung's tip would float; the hidden faces showed through the holes as a bar at every joint (the branch review) |
| §4.1 | 73 tiles with "missing", 209 layers | an estimate then (72 and 210) |
| §4.3, the grass side | read half a texel (of the coarser level in use) off the block's upper and lower edge | it takes away the green line along the lower edge from afar (§6). Podzol's side is read as it is: it has no line to mend, and seen aslant it would lose its litter |
| §4.3, the slow variation | in the opaque pass only, lava apart | the blocks of the cutout pass (leaves, plants, glass, ice, ladders, torches) have none |
| An opened world's falls | drawn whole in the first step after the loading screen (`reveal.ts`) | software-drawn frames got dearer with the tiles, so the falls were still being completed when the screen had gone; on the Iris at RD 12 `main` had the same fault |
| Surface rules (`surface.rules`) | a block state must collide and also stop fluid | oak leaves are the first state that collides and lets water through; as a surface block they left dry gaps beside water (the branch review). No built-in world names them |
| §4.8, the save schema | 8, with a migration that changes nothing | without it the published build would open a world saved here and turn the five new blocks into air (the branch review) |
| §2.1, the hotbar | a dark backing behind it | over snow the glass was nearly lost; the user kept it (§15.2) |
| §4.5, D's sampler | 0.023 ms a column | 0.03 to 0.05 was the estimate |

The plants differ from their sketches in small things: the grass is brighter and has seed heads, the fern has a curled young frond, and the poppy's second variant has a bud where the sketch has a second flower.

**Tasks added to §11's list** while building: the falls (7d), the gallery's index and search (8c), the mended looks (14b, 14c), and the branch review's fixes (25a, 25b).

### 15.2 The user's choices while it was built
- **On the midway pictures (2026-12-29):** grass hillsides stay as they are, with their earth showing on steep slopes; podzol goes back to the sketch's reddish brown; the torch is to look like the sketch's, a thin stick with a dark rag and a flame with an outline of its own; the glass's frame is to be thin, as in the sketch.
- **Later the same day** ("Me parece bien 1a y 2a"): the third dandelion gets back the sketch's white seed clock, as an exception for that tile alone, and the hotbar keeps its dark backing. The clock is a little creamier and airier than the sketch's, since a whiter one broke the distance to the tile's target.
- **After the review links (2026-12-30):** the stone and the packed ice looked a little more cracked than the user would like, so both are smoother: the stone has no crack and no pit, the packed ice no dark joints and no white rims. The other tiles stay.
- **Later the same day:** the user kept the packed ice, and asked for the stone without its grey dots, which gave the grid away. Their choice from the pictures is below.
- **On a picture from the game (2026-12-30):** the gravel is to blend in a little better. Its pebbles are closer to each other in colour, its gaps less dark and its lips less bright, and its mean leans up to 4 levels towards the stone's grey; the layout stays. The pictures named in §15.5 show it as it was.
- **On cobblestone (2026-12-30):** it takes the same colours as the stone and keeps more or less its rough texture. The drawing is the same; its ochre, blue and green stones are now three close neutral greys about as light as the stone, and the joints a soft, darker grey.
- **The choice from pictures (2026-12-30): stone "e", gravel "a", cobblestone "b".**
  - Stone "e": pale patches with a crisp edge on an even ground, two greys 5 levels apart; no grain, no dot (`stone`, `painters/hill.ts`).
  - Gravel "a": the calmer gravel above, unchanged.
  - Cobblestone "b": nearer to the stone than the first grey one, with softer joints (`COBBLE`, `painters/built.ts`).

### 15.3 Limits left as they are
- **A standing torch from afar** loses its foot from 60 to 70 blocks on, and hangs about one screen pixel over the floor. Keeping the lower pixels first would cut the stick in two, so it was not done.
- **Ice under a leaf.** Ice drops its face towards a leaf (§4.6) but is still drawn solid, so through the leaf's holes one sees the block under the ice. To look at again in SP8d, with see-through ice.
- **A roof of leaves two thick, from below:** through the holes the upper leaves look brighter than the lower ones, since a face is shaded by its side and not by where it is seen from. To look at in SP8b, with the trees.
- **Firefox with `privacy.resistFingerprinting` on** would show stripes in place of the hotbar's and the inventory's pictures. The setting is off by default (`docs/backlog.md`, "Browsers").
- **A plant on the floor** leaves a hole in the X-ray's surface film, as a torch does (`docs/backlog.md`, "Rendering").
- **The stone keeps a very faint plain line at the joints of blocks,** about two pixels wide and 1.1 levels of 255 under its mean. It is seen only with the contrast raised.
- **Seen on the Iris Xe alone:** anisotropy 4 read back, leaves in water without flicker (the depth offset of §4.6 was enough; the fallback was not used), and the grass side without its line. On the RTX 3060 and in Firefox only the close pictures were judged, and they are as sharp.

### 15.4 The figures read
The 6-worker bench on 2026-12-30 at 96a027dd, after the fix of §15.6 and the smoother stone and packed ice; the other three on 2026-12-29 at bdd2fd4c. Chrome 158 on the Iris Xe, 1920 × 1080, RD 12, mains, cold shader cache. The files are `assets/sp8a/bench-iris-chrome.json` (6 workers), `bench-iris-chrome-w4.json` (4), `flight-iris-chrome.json` and `enter-iris-chrome.json`; SP7e's are those of the same names in `assets/sp7e/`.

| Figure | SP7e | SP8a | Bound |
|---|---|---|---|
| World revealed, 6 workers | 4,500 ms | 4,618 ms | none |
| World revealed, 4 workers | 6,094 ms | 6,274 ms | 7,000 |
| Painting all the tiles, 6 / 4 workers | – | 332 / 314 ms | none; beside the load, in a worker of its own |
| Anisotropy read back, 6 / 4 workers | – | 4 / 4 | 4 |
| Frames over 33 ms while streaming, 6 / 4 workers | 0 / 0 | 0 / 0 | 0 |
| Frame p95 while streaming, 6 / 4 workers | 4.17 / 4.17 ms | 4.17 / 4.17 ms | the screen's pace |
| **GPU p95 while streaming,** 6 / 4 workers | 2.36 / 2.16 ms | **2.88 / 2.85 ms** | none; §6's rule was 3.6 |
| GPU memory while streaming, 6 / 4 workers | 138.8 / 138.8 MB | 144.4 / 144.4 MB | 150 |
| GPU memory in the live legs, 6 / 4 workers | 117.0 / 117.6 MB | 122.6 / 123.2 MB | 150 |
| GPU memory in the edit leg, 6 / 4 workers | 148.9 / 149.1 MB | 154.6 / 154.7 MB | recorded, not gated |
| The flight (L5): frames over 33 ms | 0 | 0 of 14,395 | 0 |
| The flight: GPU p95 | 1.99 ms | 2.89 ms | none |
| Entering a saved world against a new one (L6) | 1.033 × | 1.008 × | 1.10 |

- **The GPU's time rose.** While streaming, its p95 is 0.52 ms higher with 6 workers and 0.69 with 4, more than the 0.21 the trial read with noise tiles; in the flight it is 0.90 higher. How much of it is the tiles, the colour maps or the blocks with holes was not read apart. It stays under the trial's 3.6 ms and under one frame of the 240 Hz screen (4.17). The highest p95 of any part is 3.16 ms, in the X-ray leg at RD 16 with the X-ray off (3.06 in SP7e).
- **Memory** came out as §7 expected: 144.4 MB while streaming, about 154.5 in the edit leg.
- **The default cell was read again on 2026-12-30** (17:56, 96a027dd), because the cell of the day before was from before the fix of §15.6. The user allowed the window. It is clean but for L0's first hover frame (54 ms), which every run has. Against the cell it replaces, every gated figure is about the same: 4,618 ms to the reveal (4,568), GPU p95 2.88 (2.89), 144.4 MB while streaming (144.1). L7's frame p95 is 8.33 ms this time and L9's is back at 4.17; `waterFancyGpuMs` is -0.121 ms (0.316 in SP7e).
  - It used the method of the SP7e spec, §24.6, from the start: a small program beside it made 1,543 direct reads of 4 KB to keep the drive awake, the longest of 123 ms.
  - **Why the method:** on 2026-12-29 a first run (20:25, bdd2fd4c) had seven frames of 142 to 162 ms, two of them while streaming, so it was red; a second one (21:03) with the drive kept awake was clean. Length and pattern are those of the drive waking (`docs/backlog.md`, "Performance"); that is a likeness, not a proof. The first run's file stays outside the repository; the second's was the cell until now and is in its history.
- **The other three needed no help:** the 4-worker bench, the flight and the enter bench are the only run of each on 2026-12-29. They were not read again after the fix.
- **§14's open points:** the paint time in a browser is in the table, and the depth offset is in §15.3. What the cutout pass and the tint's upload cost by themselves was not read.

### 15.5 The exit, 2026-12-30
Read on f05fc410, L2 and L8 on 64f465c7, CI on eef17a20; `src/` is the same in all three as in bdd2fd4c. It changed after that three times: by the fix of §15.6, by the smoother stone and packed ice, and by the stone, the gravel and the cobblestone the user chose ("e", "a" and "b"; both §15.2). CI is green on 96a027dd, which has the first two (247 s), and on 0c9d6ebc, which has all three (250 s). Ticked is done. Two lines stay open: nobody has done them yet, they are for the user, and they block nothing.

- [x] **L2, three times:** all green. `decorate.column` p50 1.236, 1.165 and 1.226 ms against the baseline's 1.1285 (1.03 to 1.10 ×, bound 1.30); `decorate.tint` 0.023 ms.
- [x] **L7, the review links,** headless, drawn in software (SwiftShader): SP7e's 125 of 125 checks, SP8a's 108 of 108. At `abyss` and `abyssTorch`, and at SP7e's `bucketShore`, `lavaSmall` and `lavaBucket`, the reveals end after about 134 s of the 180 allowed.
- [x] **L8, the build before this part** (2461a186): it lists a world opened or imported here, refuses it and leaves its six stores as they were (`assets/sp8a/older-bundle.json`).
- [x] **FP1 to FP7, the full pass:** FP1 9,718 tests passed, 1 expected fail, 31 skipped; FP2 69 of 69 goldens on Node and on Bun; FP3 to FP6, the full metrics, green, with R1 at 0 and R2 at 0.822 (bound 0.85); FP7, the smoke, 648 of 648.
- [x] **Two cold CI passes** on eef17a20: 315 and 331 s (limit 360), 23 jobs, 20 of them test jobs. Before this part `main`'s last full run took 329 s (§9) and SP7e's cold pair 320 and 319, so there is no measurable impact, as §9 expected. The last push, 64f465c7, is green.
- [x] **An old world** (`assets/sp8a/old-world.png`): made by `main` with the 16 wools, a torch and nine blocks of water, it opens here without the "older generator" badge, with the same block states and fluids.
  - **The hash:** the raw `worldHash()` cannot be equal. It covers `schemaVersion` (7 to 8) and `stateTable` (66 to 71 names), which the open rewrites as designed (§4.8). With those two and the count of saves set back, the hash of all the rest is equal.
  - **The wools have their new tones, but the script's own check of them was red,** for 7 of the 16. It compared the drawn colours with the bare tones and forgot the haze: a fault of the check, not of the game. It was not run again; the drawn colours were compared afresh. With one light (a gain and an offset for each channel) fitted on `main`'s 16 wools alone, the 16 drawn here lie 0.6 to 3.2 from their new tones and 5.1 to 62.1 from the old, as a distance over the three channels of 0 to 255.
- [x] **The self-test in Chrome:** 69 of 69 goldens, the IndexedDB contract 10 of 10, and `/?textures` says that all tiles match the record.
- [x] **The gallery against the game** (`assets/sp8a/gallery-wall.png`): 25 of 25 blocks in each of three cases, stone at x 0 and at x 1,024 and deepslate at x 0, show the gallery's variant and turn, and each is nearest to its own cell of the gallery. The game's are a little bluer, by the haze.
- [x] **The pictures:** the links' are `assets/sp8a/review-textures-*.png`, and three biomes from afar are `afar-*.png`. **All of them, `gallery-wall.png` and the start screen's panoramas are from before the stone, the packed ice, the gravel and the cobblestone were painted again** (§15.2); where they show any of them, the game now looks calmer. The other tiles are the final ones.
- [x] **Judged, with pictures;** the recommendation was to keep all as they are, and **the user agreed (2a, 2026-12-30)** for the packed ice against the sky, the badlands' bands and the abyss:
  - packed ice is told apart from the sky (`review-textures-packed-ice.png`), within about 20 blocks; seen again from the same place with the smoother tile, it still is, by its facets and its paler blue;
  - the badlands' thin bands stay lines on steep faces far away, and show in pieces on stepped slopes, which is the terrain's shape (`review-textures-badlands.png`);
  - the abyss is dark without a torch, with faint outlines; one torch shows the cracks near it, and the light floor reads as another material (`review-textures-abyss-torch-0s.png` and `-3s.png`);
  - a plant's outline is clean from 1 to 2 blocks, glass stays sharp in stills taken while the camera moves (they cannot show flicker), and a grass wall seen steeply from above has no grey line (three pictures outside the repository).
- [x] **Asked, and answered (1a, 2026-12-30):** a warm dark forest is olive, nearly the swamp's green (§2.2 told only the reverse case), and it stays so: colour follows climate, and trees will tell the two apart later.
- [x] **Firefox, the self-test (2026-12-31):** the user ran it in Firefox 161 on Linux: 69 of 69 goldens, each equal to the one recorded on `main`, and the IndexedDB contract 10 of 10.
- [x] **Firefox, the gallery** (`/?textures`, 2026-12-31): the user opened it after the self-test: 63 blocks, 72 tiles, "All tiles match the record", painted in 230 ms (slowest `grass_side`, 12.1 ms).
- [ ] **Still to look at, by the user,** not done yet, not blocking: leaves in water and a grass wall from afar on the RTX 3060 and in Firefox, the inventory's icons, dirt from 30 blocks.
- [x] **The user's look (2026-12-30):** they opened every review link and found the textures right, but for the stone and the packed ice (§15.2). They then kept the new packed ice, and chose stone "e", gravel "a" and cobblestone "b" from pictures. They no longer see the flight stutter (§15.6), in Firefox or in Chrome.
- [x] **The user's word for the merge (2026-12-30):** "Voy con 1e, 2a y 3b. Tienes permiso para fusionar en main y publicarla". 1e, 2a and 3b are stone "e", gravel "a" and cobblestone "b" (§15.2).

### 15.6 After the user's check in Firefox (2026-12-30)
**The fault.** In Firefox the flight stuttered with this part and not on `main`. Read in Firefox 161 on the Iris Xe, on RegionMesh, the same flight each time:

| Figure | Before the fix | After the fix |
|---|---|---|
| Sending one column's tint | 0.4 to 23 ms | 0.02 ms |
| Uploading textures in the whole flight (97 s) | 22.8 s | 0.07 s, both runs (`main` 0.01 s) |
| The longest frame of the flying and refilling legs (L1 to L6) | 70 ms | 44 and 41 ms (`main` 29 and 43) |
| Frame p95 in L1 / L3 | 21.0 / 15.7 ms | 5.3 / 5.3 ms, one frame of that screen, as on `main` |

**The cause.** Each column shown queued 16 update ranges of one row. For each range three calls `texSubImage2D` with the whole 4 MB array and `UNPACK_SKIP_ROWS`, and Firefox copies the array from its first byte to that row on every call. So a column cost more the further down the square it lay. The same 16 × 16 texels from a buffer of their own, 1 KB, cost 0.02 ms.

**The fix** (`render/tintTexture.ts`, `upload`; §4.5). The renderer sends the columns itself before each draw, each from a packed buffer of 1,024 bytes. The square's bytes, on the page and on the GPU, are the same as before. More than 200 columns at once go as one whole square, in one call with nothing to skip, so that no frame pays for thousands of calls. In the same Firefox, on a page with only these uploads (medians of 25, at three heights of the square), the whole square cost 1.8 to 2.0 ms in the call and 3.6 to 4.1 ms with the wait for the GPU; one column cost 0.02 ms in the call. By the calls alone the two cost the same at about 100 columns, with the wait counted for the square at about 200. The limit is the higher one, an estimate from those figures and not a measured crossing. A test over three's own state code checks the size of what each column sends ("THE FIREFOX GUARD", `tintTexture.test.ts`).

**Nothing else has this pattern.** No other texture uses update ranges: the lightmap is sent whole when it changes, 1 KB, and the tiles and the colour maps are sent once. The meshes' and the ghost's buffers do use them, but there three gives `bufferSubData` the range's own offset and length, with nothing to skip.

**How it was read.** A copy of Firefox 161 of its own, on an invisible display (Weston, headless), flew the bench's legs L0 to L6 from a build of `main` and from this branch, one after the other. The first display ran at about 190 Hz: `main` twice, the fault once, the fix twice. After each flight with the fix the GPU's square was read back and equalled the page's in all its 4,194,304 bytes. No gate reads Firefox. Chrome's bench with 6 workers was read again after the fix (§15.4); its flight, its 4-worker bench and the enter bench were not.

**What stays: less room on the GPU in Firefox.** On a display of about 318 Hz, where the graphics card sets the pace, two flights of each build gave these frames a second: in the hover at the spawn (L0) 232 and 235 on `main`, 206 and 207 here; on the way east from it (L1) 245 and 241 against 218 and 216, so about a ninth fewer; on the fast way north (L3) 292 and 288 against 285 and 283. So in the heaviest views Firefox does not hold 240 on this card, before this part or with it, and it does so a little less now. RegionMesh sends about 2.4 million triangles there, against about 0.4 million by Chrome's way (`docs/backlog.md`, "Performance").

### 15.7 The merge and production (2026-12-30)
The record is `assets/sp8a/production-check.json`.

- **The merge:** a fast-forward of `main` from 2461a186 to 0c9d6ebc, pushed at 20:05, on the user's word (§15.5). No merge commit, no force push.
- **CI:** run 52818719292 on the branch at 0c9d6ebc, green in 250 s; run 52819576726 on `main`, green in 325 s (limit 360), 23 jobs, 20 of them test jobs.
- **Production serves this build:** `index.html` and the 70 files beside it equal a local build of 0c9d6ebc by sha256.
- **In Chrome on production,** headless on the Iris Xe: 69 of 69 goldens, the IndexedDB contract 10 of 10, `/?textures` says that all tiles match the record, and the 17 review links pass 119 of 119 checks, with no page error.
- **Two old worlds,** saved on production before the merge and opened there before and after it, on a copy of the profile: each has a stone floor, the 16 wools, glass, bricks, cobblestone, gravel, a torch, a cup of water and one of lava. Both are listed with no badge and no warning. In the one at rest all 462 voxels read are equal; in the one with water running every placed block is in place. Its water had already run about 25 s on the old build, and where it went was not compared.
- **Left to the user, not blocking,** and not done by anybody yet (the self-test and the gallery passed in Firefox on 2026-12-31, §15.5): on the RTX 3060 and in Firefox, leaves in water and a grass wall from afar; the inventory's icons; dirt from 30 blocks.
