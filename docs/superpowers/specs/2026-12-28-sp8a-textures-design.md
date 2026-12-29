# SP8a, part 1: textures (Design)

Date: 2026-12-28
Status: **approved by the user, 2026-12-29**, with the choices of §2.2. The look, the approach and the scope are the user's decisions of 2026-12-28. The technical calls are listed in §10 for the user to check.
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
- 25 flat colours began as Minecraft's average colours (`src/textures/flatColors.ts:5-6`). The 16 wools move. The other nine stay (§4.8), and so does the log end (`src/render/textureArray.ts:17`). An average is not a drawing.

### 2.4 Rules every tile must meet (tested)
1. **Mean colour.** Each tile has a target: its block's flat colour, or its own entry in the tile table for a face that differs (log end, podzol side, torch sides and top). The mean of every variant is within 10 of 255 per channel. Tinted tiles are measured after the meadow's tint (§4.5).
2. **Mean from afar.** The same in linear light, which is what the smaller mip levels show: within 12.
3. **Variants match and differ.** Means at most 2 apart, or far hills turn blotchy. Pixels at least 1 of 255 apart on average. The master asks 4 (M:1541), but 16 of the sketched tiles are calmer, snow at 1.2 [m], and the user approved snow, stone, sand and planks as they are. One exception, for the dandelion alone: the user chose the sketch's white seed clock for its third variant (2026-12-29), so its means may lie 13 apart, all of it in blue.
4. **Edges.** Any variant meets any other: the step across the edge is at most 1.2 × the mean step inside, plus half a level. For turned tiles, also after each quarter turn.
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
- `src/textures/painters/*.ts`: one file per family (soil, rock, sand, wood, brick, cloth, cave, cutout) over one core of seeded noise, palettes and edge rules.
- They join the determinism rules (`DET_DIRS`, `test/arch/rules/banned.ts:28`). The sketches use `atan2`, `hypot`, `cbrt`, `pow` and `**`, all refused there; `core/detMath` has sine, cosine and exponentials only. The missing ones are avoided, or added to `detMath` with their tests.
- **A short-lived worker of its own** paints and ends: its entry in `src/workers/`, started from `src/engine/`, the only layer that may start one (`imports.ts:67`). The generation workers are not used: half a second of painting would cost the load about 0.12 s [e].
- **If the worker fails**, the page fills the same array with the flat colours and says so in the notice row. The world still opens.
- **Mips are made by the painter**, averaged in linear light. For leaves and plants each level keeps the share of covered pixels, or they would thin out with distance. They go up in a `CompressedArrayTexture` with `RGBAFormat` and plain data, because three uploads only level 0 of a `DataArrayTexture` (§6).
- Nearest pixels up close, mipmaps from afar, anisotropy 4 at Medium (M:1315). three ignores `anisotropy` when `magFilter` is nearest, so it is set by hand with `gl.texParameterf` after the upload; otherwise it stays at 1 with no error.

### 4.5 Biome colour
- **Stage D writes `tintTH`** (`aux.ts:25`: 768 bytes, zero today, written by nobody): temperature and humidity per block column. The third byte, the master's "override", stays 0 (below). No golden changes: the only golden of D hashes fluid alone. Written in T, seven would, and the generator version with them, since `regionHash` covers all of aux A (`region.ts:126-128`).
- **D gets its own small sampler:** T and H need 4 of the climate's 12 noises (`climate.ts:53`) at 25 points, about 0.03 to 0.05 ms a column [e]. The full column sample costs 0.33 ms on D's 1.13 ms (`test/baselines.json`): 1.296 × the baseline against a gate of 1.30.
- **`decorate` stays at stage version 3,** against the habit of raising a stage's version when its output changes. The badge compares `genKey`, which hashes the stage versions (`stage/hash.ts:33`, `saves.ts:284`), so raising it would mark every saved world as older though no block moved. This is safe: tint is not saved, is written again on every load, and the test regions' cache is also keyed by the source files (`test/harness/cache.ts:70`).
- **The tint texture** is one 1,024 × 1,024 RGBA8 square that repeats over the world (4 MB), read on every opaque pixel because its fourth byte holds the slow variation (§4.3). A column's 16 × 16 square is uploaded in the frame in which the column appears or changes, or a reveal or an Apply would flash the wrong colour.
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
- **Saved worlds:** they hold block names, not colours. A wall of wool opens with the new tones. The parameters' schema number goes from 7 to 8 with a migration that changes nothing, because a build that does not know the five new blocks (§4.6) would turn them into air, so a world opened once with SP8a is refused, and left as it is, by the published build until SP8a is published (SP7e spec §12.1).
- **Only the wools move.** Planks, log, bricks, cobblestone, glass, torch, wall torch, ladder and ice keep their values: the user has just approved the look of several of them, painted around those means.

## 5. The gallery
The sketch in `.superpowers/sp8a/galeria/` serves until this replaces it.

- **A route:** `/?textures`, one more branch beside `?map` and `?selftest=1` (`src/main.ts:97-114`). The game is one `index.html` whose address chooses the screen, so neither `vite.config.ts` nor `vercel.json` changes.
- **Reaching it:** a link "Textures" on the start screen beside Map and Selftest (`worldsMenu.ts:264-272`), and a button in the inventory and in the help that opens a new tab, so the world stays open. `/?textures=stone` opens one block.
- **It shows,** in the inventory's groups: each block's faces, large; its variants; a wall of 5 × 5 blocks with variants and turns as in the game; the smaller mip levels; for tinted blocks a choice of climate (§2.2's list). It needs neither WebGL nor shared memory, so it also opens on a phone.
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

**Built: set 1.** It is the first that fits, and 0.21 ms above the base.

- **Conditions:** 2026-12-29, 01:39 to 02:29, on mains, Chrome 158 under X11, 6 workers, RegionBatch, 240 Hz (4.17 ms a frame, so the frame p95 is the screen's pace). Renderer: "ANGLE (Intel, Mesa Intel(R) Iris(R) Xe Graphics (ADL GT2), OpenGL 4.6)". Anisotropy read back from WebGL: 4 in sets 1 to 3, 2 in set 4.
- **Every run carries one warning,** the load average after it (3.0 to 4.2, against the tool's 2). The bench raises it by itself: all 16 runs began under 1. They count by the controller's ruling. For the first base run the load of other programs was not sampled.

**The four answers:**
1. **`textureGrad`.** Set 1 reads 0.017 ms above set 2, less than one set's own spread, so the 45 ready-turned layers are not needed.
2. **Anisotropy 4.** No measurable difference from 2 (set 3 against 4: 0.022 ms). It must be set by hand (§4.4).
3. **The tint texture is read on every pixel,** and the slow variation stays. No measurable difference from tinted pixels only (set 2 against 3: −0.009 ms).
4. **`CompressedArrayTexture` with plain data.** Every texel of all six levels was read back and was ours. `copyTextureToTexture` from a `Data3DTexture` and direct GL calls work too; `DataArrayTexture.mipmaps` leaves levels 1 to 5 black with no error.

**Not measured:** the cutout pass (leaves, plants, glass), the tint upload per column, caves, water, RD 16, Firefox. The tiles were noise, not the painters' work. In all four sets the grass side's fringe showed greyish pixels from mid distance, probably because the mips average grass and dirt before the tint is applied; the real tiles need an answer.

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
  - it is named in the impact map (`LOCKS` and `DATA_EDGES`, `test/harness/impactMap.ts`), or CI cannot place a change to it.
- **Registry goldens:** the four that hash `FACE_TEX` (`sp3a`, `sp3c`, `sp6b`, `sp7e`) hash 0 in its places from now on, so their values stay equal, and the lock file covers the real table.
- **Changed on purpose:** `decorateStage.test.ts:240` ("tintTH all 0" becomes a comparison with T and H, the third byte still 0); the `FACE_TEX` zeros and the block and state counts in `blockDefs.test.ts`; `meshFluid`'s two hashes; the packing, materials and flat-array tests.
- **R1** (bound 0): its brute force learns leaves (§4.6), crossed plants and "cutout beside fluid", with glass beside a listed flow as a fixture. **R2, R5, M1:** bounds unchanged.
- **The world is untouched:** all 69 goldens equal, and a world saved before this part opens without the badge.

## 9. Measurements and CI
- **Laptop** (mains and clock check first; lengths [d]): the trial (about 15 min [e]); midway, after task 14, the Chrome bench with 6 and with 4 workers (11 min each), Node's bench (10 min) and the full metrics once; at the exit the same, flight and entering a world (2 min each), selftest and smoke (3 min), and the user's look in Chrome and Firefox. Every Chrome figure goes stale with the first change under `src/render/`, so none is taken in between.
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
| 17 | Colour maps and their list of colours (§2.2), slow variation if the trial kept it; shots of three biome borders for the user |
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
| M:1135-1139 | no layer-info texture; turning as the trial decides; slow variation from the tint texture; the origin uniform |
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
