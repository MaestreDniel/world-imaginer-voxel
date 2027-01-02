# world-imaginer-voxel — Master Architecture Design

Date: 2026-09-26
Status: Approved (brainstorming + written spec review, 2026-09-26). Moved from the world-imaginer repository (where it was drafted as project "10-voxel-sandbox") into this repository on the same day.
Scope of this document: the **umbrella architecture** of world-imaginer-voxel — "project 10" of the [world-imaginer](https://github.com/MaestreDniel/world-imaginer) lineage; both names mean this repository — its cross-cutting contracts and its decomposition into sub-projects. Every sub-project (SP0…SP12, §10) gets its own spec → plan → implementation cycle that refines the relevant sections here. Where a sub-project spec needs to deviate from this document, it amends this document explicitly.

## Context

[world-imaginer](https://github.com/MaestreDniel/world-imaginer)'s `09-density-terrain` is the reference. A headless analysis (20k+ chunks across several seeds, every claim adversarially re-verified against the code) found these root causes behind the user's pain points:

- **Predictability.** Noise seeds are `seed + k`, so humidity(seed S) is identical to temperature(seed S+1). Every field is exactly 0 at the world origin (all seeds spawn on the same Beach). The 256-entry permutation makes worlds exactly periodic (trees repeat every 640 blocks). Climate fields only span ±0.45 while splines and biome boxes assume ±1 (StonyPeaks 0 %, Mountains 0.33 %, Ocean 37 %, Birch Forest 16 %). The erosion and PV splines contribute < 1 block of sd (placebo). The biome terrain profile flattens all lowlands to y≈13 and creates border steps; terrain is effectively 2.5D (0.14 % of land columns overhang). "Surface" is derived per 16³ chunk (buried grass every 16 blocks, grass on cave floors, iron never generates, coal banded). Trees sit on the Perlin lattice with parity-derived heights; structures always sit at chunk centres.
- **Caves.** Carving strength scales with depth, leaving a sealed 15-19 block shell under the whole surface: **0 real entrances in 20,736 chunks**. With a -16..104 world and land at y≈15 the cave band is y -6..0, and every void ≤ y0 is flooded with flat opaque water. One morphology only; the noodle term never wins; lava is unreachable; cave biomes are defined but unwired.
- **Water.** An opaque solid block that you walk on and that blocks light.
- **Rendering.** 75 % of emitted quads are hidden chunk-seam faces (neighbours meshed as air), no greedy meshing, ~2.3k draw calls at RD16, chunk-local light (sky 15 in 16 % of deep cave air), Lambert sun lighting caves, flat sky, planar fog, white-noise textures, no colour management, FIFO bottom-up streaming, empty chunks as expensive as surface ones, full world teardown on any parameter change (71 s at RD16).
- **Process.** Verification was `npm run build` plus eyeballing; several silent defects survived multiple projects (iron never generated, ice never generated in 07/08, skylight leaks).

Worth keeping from 09: the 6D multi-noise box picker (matches MC's; in practice 5 axes + a constant depth), nested splines + SVG editor, the map view, uniform-driven day/night, the worker pool with transferables, vertex AO with the diagonal flip, presets with export/import, walk mode, the lake-basin idea.

## Decisions log (confirmed by the user, 2026-09-26)

| # | Decision |
|---|---|
| D1 | Project 10 is an **explorer + editing** sandbox (break/place, real-time flowing water after edits). |
| D2 | Edits persist in **IndexedDB** as per-column diffs over the generated world, multiple saves, plus **export/import** of a world file. |
| D3 | **Procedural textures** (high quality, variants) by default + loadable **resource packs**. |
| D4 | **Scalable graphics presets** Low…Ultra + **far-terrain LOD**; 60 fps at Medium on an iGPU. |
| D5 | World **y -64..319** (384 tall), sea level **63**. |
| D6 | **vitest** as a devDependency (unit + metric tests). world-imaginer 01-09 had no tests; this repository is test-gated from SP0. |
| D7 | **three r186 WebGLRenderer + custom GLSL3 ShaderMaterials**; all GLSL isolated in one module (TSL/WebGPU port seam). |
| D8 | Scope includes **rivers, cave biomes, composite (jigsaw-lite) structures, extreme terrains**. |
| D9 | Architecture: **hybrid synthesis** (typed column stage + data-driven 3D density composition, surface rules, features and structure pools as preset data; tooling-first build order). |
| D10 | **Audio is in scope**: block SFX, environmental ambience, positional 3D sources, music. **Procedural by default + loadable sound packs**. Music frequency setting (SP8c3): Always / Frequent / Standard / Never. The ambience has a setting of its own with the same four words and shorter times, "Ambience plays", Frequent to start with (the SP8c1 spec §5.6) (amended by SP8c1). |
| D11 | Hosting: Vite dev/preview, Docker, and **Vercel** (static, headers via `vercel.json`, project linked to the repository root). No header-less hosting. |
| D12 | **u16 block-state ids** (orientation states for stairs, slabs, doors, fences, logs…). |
| D13 | Rivers at sea level + elevated lakes; highland rivers fade into gorges. Mountain streams with local levels are out of scope (seam: `surfaceWaterLevel`). |
| D14 | No sculk. The deep cave biome is the project's own **Abyss**: dark stone variants, an exclusive mineral, faintly glowing dark crystals, suspense-oriented decoration and ambience. |
| D15 | A **creative block palette** (E) assigns any placeable block/state to the hotbar. |
| D16 | Reference machine for performance gates: the developer's laptop — **i7-12700H**, **Intel Iris Xe** (Medium/iGPU gate) and **RTX 3060 Mobile** (High/dGPU gate). |
| D17 | Fresh scaffold; 09 modules are ported deliberately (§1), never copied wholesale. The copyrighted C418 `.ogg` files are **not** copied into this repository. |
| D18 | Runtime fluids are **edit-triggered only**; truncated generation fronts stay frozen until an edit touches them (fallback policy in §8). Generated spring flows are **revealed**, not simulated: the first time a spring's column enters the simulation distance, its settled flow (water or lava) appears voxel by voxel at the tick the flow reaches it from the spring at the sim's speeds (water 5, lava 30 ticks a step at 20 TPS), and ends exactly in the generated state. Nothing is written to the world, the goldens or the saves; standing water and its spills are never animated; a revealed spring does not replay (SP7b; the user, 2026-11-28). Water the sim moves is edit-caused and saved as diffs and pending ticks; a world opens frozen and stays as generated until an edit touches it (SP7c). Since SP7e a paste, a cut, a move and their undo wake the fluid around them as a click does, and lava moves as well as water (amended by SP7e, its spec §6.1, §9). |
| D19 | **Separate public repository** `MaestreDniel/world-imaginer-voxel` (default branch `main`), independent of world-imaginer, with **GitHub Actions CI** (build, `npm test`, quick metrics) on push and PR. |
| D20 | **Determinism references** (confirmed 2026-09-27): V8 (Chrome, Node), SpiderMonkey (Firefox) and JavaScriptCore (Safari). Goldens must match bit-for-bit in all three. Every SP exit checks V8 and SpiderMonkey in the browser and JavaScriptCore through Bun (no dependency added); Safari itself is checked by hand when a Mac is available. XS and QuickJS are not references. |

D1-D20 are decisions. Metric IDs (N*, T*, B*, C*, A*, S*, O*, V*, X*, DT*, R*, L*, F*, E*, U*, P*, G*, M*, AU*, Z*) are listed in §6.4. The single letter D alone denotes the decorate stage.

## 0. Principles and scope

1. **Terrain shape depends only on climate. Biomes only classify.** Biomes choose surface blocks, features and tint; they never reshape terrain. There is no biome-driven profile and no smoothing kernel.
2. **Every stage is a pure function** of (seed, params, column), plus explicitly declared, immutable neighbour inputs. The result does not depend on generation order or on which worker ran the job, and a shuffled-order hash test proves it.
3. **One formulation, two evaluators.** Every field has a bulk (column) path and a point path. The map, LOD, teleport, probe, inspector and structures use the point path, and a batch == point test keeps them equal to the world.
4. **Exact early-outs only.** Work is skipped only when interval bounds prove the result. The probe == bulk test enforces this.
5. **No hidden constants.** Every number that shapes the world lives in `ParamSchema`, with metadata and a regeneration scope. An arch test fails on exported numeric constants in `gen/`.
6. **Every 09 pain point maps to a mechanism and to a metric ID (locked threshold) or a named unit/arch test** (section 6.5). UI-only items (CSS-grid layout) are covered by the SP visual review.
7. **YAGNI exclusions:**
   - mobs and entities, crafting, survival inventory (only a hotbar plus the creative palette);
   - ore veins, MC terrain blending, RGB light, hydraulic erosion;
   - a visual node-graph editor, and `new Function` codegen unless its kill criterion fires;
   - a downhill highland river network / mountain streams (D13);
   - sculk and other MC-signature deep-dark content (D14);
   - region editing tools beyond SP5c's selection tool (sphere fill, brushes);
   - WebGPU/TSL (the materials module is the seam for it), multiplayer, and the C418 music.

## 1. Module layout

```
world-imaginer-voxel/          (repository root)
  README.md CLAUDE.md .gitignore
  .github/workflows/ci.yml   on push and PR, in parallel jobs: check (npm ci → build → arch, integration), the five unit shards (`.github/scripts/unitShards.mjs`), the metrics-fast shards (`.github/scripts/fastShards.mjs`) and the metrics-quick shards (cached); a docs-only change runs build, arch and the unit shards only (amended 2026-10-20: parallel CI jobs; SP4b: the unit shards; SP4c: the metrics-fast shards; SP6b: four unit shards, 20 parallel test jobs; SP7d: five unit shards, three metrics-fast shards, still 20)
  docker-compose.yml         service world-imaginer-voxel, port 5183, default compose network
  docs/superpowers/specs/ plans/   this spec and every SP spec/plan
  package.json        deps: three@~0.186.1 | dev: vite, typescript, vitest, @types/three, @types/node (tests/arch/worker_threads; amended by SP0)
  vite.config.ts      server+preview headers COOP=same-origin, COEP=require-corp; worker.format='es'; port 5183
  vercel.json         the same COOP/COEP headers for all routes (static Vercel deploy linked to the repository root)
  vitest.config.ts    projects: unit | arch | metrics-fast | metrics-quick | metrics-full | bench (amended by SP0)
  Dockerfile          node:24-slim, `npx vite --host 0.0.0.0 --port 5183` (headers from vite.config)
  index.html          CSS-grid shell (toolbar | canvas | side panel), ResizeObserver-driven; no fixed 80px
  public/panoramas/   (SP4a) manifest.json and the loading screen's WebP panoramas, written by `npm run assets:panoramas`
  src/
    core/                       L0 pure: no DOM, three, worker APIs, Math.random, Date.now, console.*
      constants.ts coords.ts    MIN_Y=-64, HEIGHT=384, SECTIONS=24, SEA=63; keys, voxel/quart index math, torus slots
                                (SP3a: coords.ts holds x/y/z ↔ cx/cz/sy/lx/ly/lz, voxel and column indices, colKey, sectionKey,
                                torus slot, quart coordinates and the window check, SP3a spec §1)
      hash.ts rng.ts seed.ts    fmix32, axis pre-mix, hash2/3/4, fnv1a32/64, hashF64, deriveSeed(world,name); xoshiro128** streams; seed text;
                                (SP3a) a streaming FNV-1a 64 equal to fnv1a64 over the concatenated bytes
      detMath.ts                detSin/detCos/detExp/detExp2/detErf/detSmoothstep (pinned domains; SP1 spec §1.5); the only transcendentals allowed in gen
      noise/lattice3.ts         hashed-lattice 3D gradient noise, 12 balanced edge gradients, quintic fade, no table, no period
      noise/octave.ts normal.ts cdf.ts   OctaveNoise (per-octave seed + fractional origin), NormalNoise (337/331), CDF remap
      spline/types.ts validate.ts hermite.ts tangents.ts   nested cubic-Hermite splines compiled to Int32Array code + Float64Array numbers,
                                evaluated by a zero-allocation register-file interpreter; one validator; authoring-time auto tangents
      spline/edit.ts weights.ts (SP2b) pure editor operations (insert, delete, set, nest, flatten, clamped auto tangents) and Hermite path weights
      params/kit.ts schema.ts meta.ts defaults.ts noises.ts profiles.ts presets.ts migrate.ts canonical.ts graphicsPresets.ts json.ts
      params/defaultTrees.ts presetTrees.ts   ParamSchema = single source (types, defaults, UI, scope); defaults referenced by the schema live in core/params
                                (core cannot import gen/); graphicsPresets.ts = the §4.16 preset table as pure data (graphics + audio rows;
                                created by SP4a with the Medium fields it uses; SP8c1 adds `audioVoices`, SP11 the other rows, spatialisation and reverb among them) (amended by SP8c1);
                                json.ts = the `json` leaf kind's tier-1 validator and the tree issue codes (SP3d); defaultTrees.ts =
                                DEFAULT_DENSITY_TREE and DEFAULT_SURFACE_RULES as data, the json leaves' defaults (SP3d); presetTrees.ts =
                                the preset trees of the PROFILES overlays, derived from the default trees by subtree replacements at JSON
                                paths and registered at load (SP3e)
      stage/registry.ts hash.ts StageDef, stageHash, genKey, dirty-stage computation
      streamScore.ts (SP4b: the stage score shared by the coordinator and the section renderers' ready queue)
    world/                      L1 (core only)
      blocks/kinds.ts registry.ts defs.ts index.ts fluid.ts light.ts   (SP3a) u16 block-state ids (<= 4096 used): property kinds
                                and codes, buildRegistry (ids, SoA per-state tables, keys, rotations, mirrors), the definitions, REGISTRY
                                and its table aliases, fluid and light bytes; states.ts, shapes.ts (shape boxes), tags.ts (SP5a) and
                                fluidRules.ts (SP7a; also the fluid surface and corner heights), the rules shared by settle + sim, arrive with
                                the SPs that need them (amended by SP3a);
                                provisionalBoxes.ts (SP5a, provisional until SP8d): the torch, wall-torch and ladder boxes
                                that mesh/boxes.ts and the raycast share, until SP8d's SHAPE_BOXES; aimBoxes.ts, the boxes the
                                raycast and the outline aim by: those and the crossed plants'
      store/pool.ts columnTable.ts section.ts aux.ts epochs.ts store.ts api.ts   (SP3a) SAB store: slab pools over growable buffers
                                (pool.ts replaces slab.ts), the torus table (it holds the versions; no versions.ts), section descriptors,
                                aux slots, per-scope epoch cells; ColumnWriter/ColumnView/NeighborhoodReader; padded.ts arrives in SP4a
                                (the 18³ padded section and the 46 × 384 × 46 light region, copied out of the store for the light and mesh jobs);
                                reclaim.ts (SP4b): deferred reclamation (reader epochs per thread, the limbo lists, the dead-owner mask, the store id)
    gen/                        L1 pure (core + world/api types only)
      context.ts                GenContext per (epoch, paramsHash): noises, splines, compiled density, biome tables, templates, LRUs
      trees.ts                  (SP3d) validateParamTrees: tier 2 of a params document's `density.defs` and `surface.rules`
                                leaves, issues prefixed by the leaf path (the session hook, the worker's configure, the editors)
      column/climate.ts shape.ts rivers.ts lakes.ts steep.ts columnPoint.ts columnStage.ts columnCache.ts surfaceEstimate.ts spawn.ts islands.ts
                                (SP3e: islands.ts, islandMaskAt, the island cluster mask the three column writers call; amended by SP3e)
      map/layers.ts tile.ts palette.ts   pure map-tile painting (SP2a)
      density/expr.ts nodes.ts compile.ts bounds.ts reference.ts beardifier.ts
                                (SP3b: + context.ts, the DensityContext of the compiled expression and its caches, and probe.ts;
                                beardifier.ts arrives with SP9; amended by SP3b)
                                (SP3d: + source.ts, the source model of the `density.defs` leaf (param refs, recip, tap mutes),
                                its tier-2 validation, resolveDensity and resolveDensityNode; the default expression is data,
                                so the builder module of SP3b is removed; amended by SP3d)
      caves/carvers.ts carverCache.ts carve.ts tags.ts (SP6a)
      fluids/aquifer.ts springs.ts settle.ts solidAt.ts (SP7a) reveal.ts (SP7b) lavaLakes.ts (SP8b1)
      inspect/cost.ts fieldSlice.ts   (SP3d) cost.ts: the structural, work and column costs of density and surface-rule
                                trees, one function each, shared by tier-2 validation, the inspector and the worker; fieldSlice.ts:
                                the slice sample geometry (the vertical points injected from metrics/crossSection.ts's
                                segmentPointAt), the horizontal planes' corner samples (columnStage.ts's buildCornerSample) and
                                their per-part memo
      biomes/registry.ts picker.ts zoom.ts caveRegistry.ts cavePicker.ts (SP6b)
      surface/rules.ts conditions.ts compile.ts reference.ts scan.ts bands.ts pass.ts context.ts probe.ts source.ts
                                (SP3c: the rule model and validateRules, the per-condition helpers shared by the compiler and the
                                reference evaluator, the badlands band table, surfacePass (the T stage's and the bench's code path),
                                the SurfaceContext memo and surfaceProbe; amended by SP3c. SP3d: source.ts, the `surface.rules`
                                leaf's source model with parameter refs, its tier-2 validator validateRulesSource and resolveRules;
                                the default tree is data, so the builder module of SP3c is removed; amended by SP3d)
      features/ores.ts freeze.ts column.ts (SP8b1: T's feature steps and D's ice; the springs and the lava lakes are in fluids/;
                amended by SP8b1) placement.ts modifiers.ts decorate.ts priority.ts kinds/{tree,foliage,patch,simpleBlock,
                disk,boulder,dripstone,glowLichen,caveVines,mossPatch,abyssCrystal,deadRoots,fossil}.ts
      structures/sets.ts jigsaw.ts startCache.ts stamp.ts templates/*.ts
      pipeline/terrainStage.ts decorateStage.ts status.ts finalHeightmaps.ts   (SP4a: decorateStage.ts holds the D skeleton;
                                finalHeightmaps.ts writes a final column's WORLD_SURFACE, MOTION_BLOCKING, OCEAN_FLOOR and LIGHT_BLOCKING)
    textures/painters/*.ts palette.ts layers.ts resourcePack.ts flatColors.ts   pure RGBA byte painters + manifest parsing;
                                flatColors.ts (SP4a): the flat block colours of SP4a's 1 × 1 texture array and the Voxels palette
                                layers.ts (SP8a), the layer table; the tile names are in core/tiles.ts (SP8a), which `world` and `textures` can both read
    light/initial.ts relight.ts (SP5a) queue.ts    L2
    mesh/greedy.ts cross.ts fluid.ts shapes.ts packing.ts connectivity.ts lodTile.ts column.ts builder.ts faces.ts boxes.ts (SP5a, provisional until SP8d) xray.ts (SP6a)   L2 (packing exports PACK_LAYOUT; render/materials turns it into #defines;
                                shapes.ts meshes non-cube states, deriving fence/pane/stair connections from neighbours; SP4a: column.ts, one column's
                                sections → the column payload; builder.ts, the growable per-pass buffers; faces.ts, the face geometry, per-vertex light
                                and greedy merge shared by greedy.ts and fluid.ts; SP5a: boxes.ts, the faces of the ladder's box, and
                                the torches, which are pieces of their own, flat sheets thinner than their boxes until SP8d's SHAPE_BOXES; SP6a: xray.ts, the X-ray pass 3 of cave walls and the surface film, PACK_LAYOUT's xray word)
    audio/synth/*.ts                                L2 pure DSP → Float32Array (no WebAudio; node-testable, runs in workers)
    audio/soundPack.ts                              pure manifest parsing (wi10-sounds)
    audio/model/listen.ts biomePlaces.ts director.ts stock.ts pieces.ts movement.ts moments.ts blockSounds.ts editSounds.ts feet.ts (SP8c1) emitterCluster.ts (SP8c2) musicScheduler.ts (SP8c3)   pure decision logic used by sound/ (amended by SP8c1)
                                and by metrics AU2-AU4 (injected clock, NeighborhoodReader-like voxel/light view)
    sim/fluidSim.ts permanence.ts simReader.ts drainMap.ts simAccess.ts (SP7c) edits.ts diffStore.ts (SP5a) simLimits.ts editLimits.ts (SP7d) flowWalk.ts localFlow.ts (SP7f) wake.ts fluidReturn.ts lavaStep.ts (SP7e) underIce.ts (SP8b1)   L2
    persist/kv.ts idb.ts memory.ts kvContract.ts diffCodec.ts wiworld.ts saves.ts (SP5b) clipboard.ts (SP5c)   L2 (IStorage adapter; MemoryKV for tests; kvContract.ts, the contract suite both adapters pass)
    metrics/*.ts                                    pure metric definitions shared by vitest and the in-app dashboard (SP1: noiseStats.ts,
                                sp1Fixtures.ts, sp1Goldens.ts; SP2a: columnStats.ts, sp2aGoldens.ts; SP2b: biomeShares.ts,
                                splineStats.ts, liveness.ts, crossSection.ts, also run by the workers' stats job; SP3a: region.ts
                                (fillColumnT, genRegionInProcess, regionHash) and sp3aGoldens.ts; SP3b: sp3bGoldens.ts; SP3c: sp3cGoldens.ts;
                                SP3e: sp3eGoldens.ts, the preset window search and the sp3e.* goldens, and pointDigest.ts, the
                                column-point digest shared with sp2aGoldens.ts (SP3e spec §6); SP6a: sp6aGoldens.ts, the sp6a.* goldens;
                                SP6b: sp6bGoldens.ts, the sp6b.* goldens; SP7a: sp7aGoldens.ts, the sp7a.* goldens;
                                SP7e: sp7eGoldens.ts, the sp7e.* golden; SP8b1: sp8b1Goldens.ts, the sp8b1.* golden)
    workers/protocol.ts taskHandler.ts task.worker.ts sim.worker.ts simHandler.ts (SP5a) worldJobs.ts spikeStore.worker.ts spikeStoreHandler.ts textures.worker.ts textureHandler.ts (SP8a: they paint the tiles once and end)   (taskHandler: pure message handler, SP2a; SP3a: sliceJob.ts,
                                the slice job with its worker-local store and LRU; SP3b splits a slice across the workers; SP3d:
                                fieldSliceJob.ts, the fieldSlice and fieldProbe jobs' message handling, the evaluation being
                                gen/inspect/fieldSlice.ts, and protocol.ts's planFieldSlice, the work bound's split and refusals;
                                SP4a: worldJobs.ts, the T, D, L and MESH_COLUMN handlers over the attached store; spikeStore.worker.ts and
                                spikeStoreHandler.ts, the week-1 spike's shared-store check)
    engine/                     main thread, no three
      coordinator.ts scheduler.ts (not created: the coordinator holds the scheduler) rings.ts workerPool.ts jobHeap.ts (SP4c) throttle.ts (SP4b) uploadBudget.ts session.ts (SP5b: session.ts's setWritable) invalidation.ts (SP4c with Apply's dirty stages; completed for every scope by SP10) capabilities.ts simClient.ts (SP5a) simRing.ts (SP7c) textureClient.ts (SP8a: starts the painting worker)
      renderDistance.ts spikeStore.ts   (SP4a: the default render distance from the capability report; the spike's shared store)
    render/                     the only place three is imported (ui canvases are 2D; amended by SP0)
      renderer.ts sectionRenderer.ts (interface; SP4b: and UploadGate) regionBatch.ts regionMesh.ts (fallback) floatingOrigin.ts selection.ts (SP5a), the volume box (SP5c) ghost.ts (SP5c) reveal.ts (SP7b)
      fpsLimiter.ts frameState.ts frameTiming.ts regionGrid.ts spike/   (SP4a: the FPS cap; the per-frame inputs of the materials;
                                rAF-delta snapping and percentiles; the region grid both section renderers share; the week-1 spike's stress scene
                                and bench behind `?spike=batch`)
      materials/index.ts uniforms.ts glsl/*.glsl.ts   THE ONLY module that creates ShaderMaterial/GLSL (TSL port seam) (SP5c: the ghost material, a GHOST define) (SP6a: the X-ray material, glsl/xray.glsl.ts)
      lightmap.ts sky.ts clouds.ts shadows.ts textureArray.ts tileArray.ts tintTexture.ts climateMap.ts (SP8a)
      lod/rings.ts fillMask.ts  culling/caveCulling.ts (SP6b; frustum culling is three's per instance)
    player/fly.ts keymap.ts input.ts walk.ts physics.ts raycast.ts interaction.ts hotbar.ts sprintTap.ts (SP5a)   (SP4a: fly.ts, the
                                spectator controller; keymap.ts, the key map as data; input.ts, the DOM input; SP5a: sprintTap.ts,
                                the double-tapped W's sprint, since Ctrl+W closes the tab)
    daynight/dayNight.ts
    sound/                      main thread, the only place WebAudio is used
      engine.ts volumes.ts voices.ts echoes.ts beds.ts decode.ts runRule.ts (SP8c1)   AudioContext (resumed on first user gesture), the buses effects and ambience → master, the rule for start and stop (amended by SP8c1)
      emitters.ts (SP8c2) music.ts (SP8c3, with its bus)
    ui/map/* ui/selftest/*       (SP2a) the standalone ?map page (mounted in-game from SP4c) and ?selftest=1; SP2b makes ?map the editor
                                (SP4c: `mapTool.ts`, the tool both `?map` and the world's M overlay mount); placesTab.ts (SP5b) cavesTab.ts (SP6a)
    ui/textures/*               (SP8a) the `?textures` page: the gallery, which runs the game's own painters and layer table
    ui/common/* paramPanel/* splineEditor/* biomeTable/* presets/* crossSection/*   (SP2b) shared DOM helpers, notices and shortcuts;
                                the parameter panel, spline drawer, biome table, presets tab and cross-section (pure models beside thin DOM);
                                SP3a adds the cross-section's Voxels mode; files.ts (SP5b: downloadBlob, readBinaryFile);
                                modeTip.ts (SP5c): the "Enable 'Modify terrain' to edit here" reminder on the map's disabled controls
    ui/lab/* seedBox.ts          (SP1) the ?lab=noise research page; DOM-free seed-box logic
    ui/world/* ui/loading/* ui/spike/* settings.ts   (SP4a) the 3D page: the start and worlds menus at `/` (SP5b: `ui/worldsMenu.ts`), the world page, the
                                flight (`?flight=sp4a`) and panorama (`?pano`) routes; the loading screen with panoramas, tips and progress; the spike
                                page (`?spike=batch`); the world's small settings block (replaced by SP5b's Settings screen, `ui/settingsPanel.ts`);
                                ui/world/bench.ts (SP4b: the `?bench=medium` route and its JSON); mapOverlay.ts applyControl.ts teleport.ts (SP4c) buildHud.ts blockHistory.ts (SP5a)
                                stateBounds.ts autosave.ts worldLock.ts modifyMode.ts places.ts placeDialog.ts (SP5b)
                                selectTool.ts clipboard.ts clipboardStore.ts pasteBatch.ts pasteBlocks.ts (SP5c) xrayStrip.ts (SP6a)
    ui/inspector/*              (SP3d) the ?map Density tab. Pure: model.ts form.ts jsonText.ts editorModel.ts hoverModel.ts
                                sliceModel.ts; DOM: jsonEditor.ts sliceView.ts densityTab.ts inspector.css (SP10's full probe and
                                further JSON editors go here too)
    ui/shell.ts styles.css mapView/*   (paramPanel, splineEditor and biomeTable became directories in SP2b)
       metricsDashboard.ts worldsMenu.ts settingsPanel.ts (SP5b) palette.ts (SP5a) hud.ts debugOverlay.ts help.ts
    main.ts
  tools/detmath-oracle.py       (SP1) CPython port of detMath, a manual oracle for the detMath goldens
  test/ unit/ metrics/ bench/ arch/ harness/{region,refs,cache,stats,flood}.ts fixtures/ tools/ (SP2b: tools/mapLatency.ts, tools/uiSmoke.ts)
        (SP3a: harness/{region,cache,png,regionWorker,fuzzWorker}.ts; SP3b: harness/densityFuzz.ts, metrics/terrain.metric.ts;
        SP3c: harness/surfaceFuzz.ts, harness/surfaceScatter.ts, harness/surfaceScatterWorker.ts, metrics/surface.metric.ts,
        fixtures/sp3c-default-rules.json)
        (SP3d: harness/legacyTrees.ts, harness/treeMutator.ts, fixtures/preset-v1.json, fixtures/expected-v1.json)
        (SP3e: metrics/presets.metric.ts, harness/terrainScatter.ts, harness/dt2.ts, harness/surfaceAnalysis.ts, harness/heightmaps.ts,
        harness/zMetrics.ts, unit/goldens.sp3e.test.ts)
        (SP4a: metrics/render.metric.ts, metrics/light.metric.ts, metrics/g1.metric.ts, tools/cdp.ts, tools/panoramas.ts, tools/measureChrome.ts)
        (SP4b: metrics/stream.metric.ts, harness/inProcessPool.ts, integration/streaming.test.ts, integration/columnTableFuzz.test.ts)
        (SP4c: metrics/apply.metric.ts, integration/apply.test.ts)
        (SP5a: metrics/edit.metric.ts, integration/edit.test.ts)
        (SP5b: metrics/persist.metric.ts; since SP7f E6 and E7 in metrics/persistCopies.metric.ts, on harness/persistCases.ts)
        (SP5c: metrics/clipboard.metric.ts)
        (SP6a: metrics/caves.metric.ts, bench/inlined.ts)
        (SP6b: R3 in metrics/caves.metric.ts's caves-biomes group, harness/cull.ts; the raycast reference in harness/refs.ts)
        (SP7a: the settle reference in harness/refs.ts; A1-A5 in metrics/caves.metric.ts, A5.waterfalls' steep-land sample in
        metrics/waterfalls.metric.ts)
        (SP7b: the replay reference in harness/refs.ts; F4 in metrics/caves.metric.ts and render.metric.ts)
        (SP7c: the permanence reference in harness/permanenceRef.ts; F1-F3 in metrics/fluidSim.metric.ts (F2's in metrics/fluidSimF2.metric.ts since SP7d), on harness/simWorld.ts and harness/simScenarios.ts; DT1.simDiffs in metrics/dt1Sim.metric.ts)
        (SP7d: the impact map in harness/impactMap.ts, harness/browserMap.ts and harness/sentinels.ts; the selector in tools/select.ts)
        schema-shape.lock.json (SP1) stateIds.lock.json (SP3a)
        thresholds.ts thresholds.lock.json goldens.json baselines.json
```

### Dependency rules

The authoritative layer table (value and type-only edges, worker edges, `light`/`mesh` isolation from the SAB implementation files) is in the SP0 spec `2026-09-26-sp0-scaffold-guardrails-design.md`, §"Dependency table"; the bullets below summarise it.

`test/arch/imports.test.ts` enforces these by regex-scanning imports.

- **Layer order:** `core` ← `world` ← `gen`, then `light`, `mesh`, `sim`, `persist` and `metrics` (L2). `textures` and `audio` depend on `core` only (`audio` may also import `world/blocks` for sound groups and `world/store/api.ts` types). `sound/` (WebAudio) is main-thread only and never imported by workers or pure layers.
- **Pure layers:** none of the layers above imports three, `document`, `window` or `indexedDB`. The exception is `persist/idb.ts`, which runs in the sim worker and, for the worlds menu and the selection tool's clipboard, on the main thread (SP5b, SP5c).
- **`gen/`** imports only `world/store/api.ts` types. It never imports the store implementation, so the harness runs it on plain ArrayBuffers.
- **`workers/*`** import L0-L2.
- **`engine/`** imports L0-L2 types and `workers/protocol`, and never imports three.
- **`render/`** never imports `gen/`. Only `render/materials/**` may reference ShaderMaterial, RawShaderMaterial or GLSL.
- **`ui/`** never imports `render/materials`.

### Banned APIs

`test/arch/banned.test.ts` enforces these:

- In `core`, `world` and `gen`, and in the determinism files of the next rule: `Math.random`, `Date.now`, `performance.now` and `console.*` (amended by SP2b).
- In `core/`, `gen/`, `world/blocks/**` (its ids and tables are hashed into goldens; `world/store/**` keeps only the bans of the previous rule), `textures/**` (SP8a: the tiles of `textures/painters/` are the same bytes in every engine), `audio/**` (SP8c1: every sound is the same bytes in every engine; what is random while playing takes a generator from its caller) and the determinism files (`DET_FILES` in `test/arch/rules/banned.ts`: `metrics/sp1Goldens.ts`, `metrics/sp1Fixtures.ts`, `metrics/sp2aGoldens.ts`, the SP2b metrics shared by the tests, the workers and the UI, `metrics/splineStats.ts`, `metrics/biomeShares.ts`, `metrics/liveness.ts` and `metrics/crossSection.ts`, the SP3a region core and goldens, `metrics/region.ts` and `metrics/sp3aGoldens.ts`, and the SP3b and SP3c goldens, `metrics/sp3bGoldens.ts` and `metrics/sp3cGoldens.ts`, and the SP3e goldens with the preset window search, `metrics/sp3eGoldens.ts`, and the column-point digest they share with SP2a's, `metrics/pointDigest.ts`, and the SP6a goldens, `metrics/sp6aGoldens.ts`, and the SP6b goldens, `metrics/sp6bGoldens.ts`, and the SP7a goldens, `metrics/sp7aGoldens.ts`, and the SP7e golden, `metrics/sp7eGoldens.ts`, and the SP8b1 golden, `metrics/sp8b1Goldens.ts`): only exactly-specified `Math` members (the SP0 allowlist minus `fround`), no `**`; no `Intl`, `localeCompare`, `toLocale*`, `String.prototype.normalize`, `TextEncoder` or `TextDecoder` (amended by SP1, SP2a, SP2b, SP3a, SP3c, SP3e, SP6a, SP6b, SP7a, SP7e, SP8b1 and SP8c1).
- In `core/noise/**`, `core/spline/**`, `metrics/**`, `gen/**`, `world/blocks/**`, `textures/**` (SP8a) and `audio/synth/**` (SP8c1): imported value bindings are referenced only through top-level `const` aliases (vitest's transform turns them into getters; amended by SP1, SP2a, SP3a and SP8c1).
- Exported numeric consts anywhere in `gen/` (fixed world constants live only in `core/constants.ts`).
- Anywhere in the repository: no `.ogg`/`.mp3`/`.wav` files (sound packs are user-supplied, D17) and no import specifier resolving outside the repository (no copy-forward imports from world-imaginer).

### Deliberate ports from 09

These are rewritten against new tests. Everything else is written fresh:

- the AO rule and diagonal flip (`mesher.ts`);
- the interval-distance box fitness (`biomeBoxes.ts`), with ties broken by priority;
- the SVG interaction skeleton of `splineEditor.ts`, re-targeted to nested Hermite splines;
- the uniform-driven day/night concept, with phases re-derived;
- the `walkController.ts` skeleton, rewritten as swept collision;
- the progressive-tile idea of the map view, moved to workers;
- the warped-Voronoi lake basins, redesigned in 3.5.

## 2. Data model

### 2.1 Coordinates and keys

- **World coordinates:** x and z are integers; teleport is clamped to ±500,000 blocks. y ∈ [-64, 319].
- **Indices:** `cx = x>>4` and `sy = (y+64)>>4`. The voxel index inside a section is `ly<<8 | lz<<4 | lx`. Quarts are `qx = x>>2` and `qy = (y+64)>>2`, giving 96 vertical quarts.
- **Column key:** `colKey = (cx+32768)*65536 + (cz+32768)`, a plain number below 2^32. The section key is `colKey*32 + sy`. No string keys are used anywhere.
- **Loaded-column table:** a torus of W = 64 ≥ 2·(24+5)+1 = 59 (RD ≤ 24 plus the unload margin of 5, with slack for teleport prefetch; a power of two so `mod` is `& 63`). `slot = (cx & 63) + 64*(cz & 63)`, and each record stores cx and cz for validation.
- **Directions and faces** (amended by SP3a): north = −z, south = +z, east = +x, west = −x, up = +y. A clockwise quarter turn seen from +y maps a horizontal offset (x, z) to (−z, x): north → east → south → west → north. A face index i ∈ 0..5 follows the `facing6` order: 0 north, 1 east, 2 south, 3 west, 4 up, 5 down; `FULL_FACES` bit i is face i and `FACE_TEX[state·6 + i]` is face i's texture.
- **Terminology:** a *column* (also *chunk*) is one 16×16 block footprint over the full height; a *section* is 16³; a *render region* is 8×8 columns (§4.5); a *structure region* is a spacing cell (§3.13); a *harness region* is a rectangle of columns whose size each metric states (default 32×32).
- **Rendering precision:** a floating render origin snaps to 512 blocks and rebases once the camera is more than 1024 blocks away (SP4b: each region's mesh carries its origin, so a rebase moves regions, not instances).

### 2.2 Block registry and voxel encoding

**Block state id (u16, D12).** The registry declares *block types*; each type declares its **intrinsic properties** and the registry assigns contiguous state ids per type (a global palette, as in MC):

| property | values | used by |
|---|---|---|
| `axis` | x / y / z | logs, basalt-like pillars |
| `facing` | n / e / s / w (4) or +up/down (6) | stairs, doors, trapdoors, wall torches, ladders, furnace-like blocks |
| `half` | bottom / top | stairs, trapdoors, double plants, doors (slabs use only `slabType`) |
| `open` | false / true | doors, trapdoors, fence gates |
| `hinge` | left / right | doors |
| `slabType` | bottom / top / double | slabs |

- **Connection-derived shapes are not stored.** Fence/pane connections and stair inner/outer corners are computed by the mesher (and collision/raycast) from neighbours, so edits never need neighbour state updates.
- Waterlogging is not a property: it is the separate fluid byte.
- **Append-only ids.** State ids are assigned append-only: `test/stateIds.lock.json` records every `(typeName, props) → id` ever published, and a unit test fails if an existing entry changes (new types and props only append: new types with their full property sets append, and a locked type never gains a property or a value; a variant that needs one is a new type, and `withType` converts between them; amended by SP3a). Each `worlds` record stores `stateTable` (the mapping at save time) (kept equal to the ids on disk: rewritten at an open whose table differs from today's, SP5b); load and import remap diffs through it (hotbar slots are stored by type name, §4.12); states whose type no longer exists become AIR, with a warning showing the count.
- A per-type `PLACEABLE` flag and a `category` (from `tags.ts`) drive the creative palette.
- A test asserts at most **4096 used states** (`MAX_STATES`); per-state SoA tables are sized to it. `STATE_TYPE: Uint16Array` maps state → type; `stateOf(type, props)`, `propsOf(state)`, `withProp(state, prop, v)` and `withType(state, type)` (keeps the props both types share, defaults the rest; used by per-biome structure palettes) are pure table lookups; `rotateState(state, quarterTurns)` and `mirrorState` serve structure pieces and placement and the selection tool's turns (SP5c).

Per-state SoA tables:
- `OPACITY`: 0 transparent, 1 filters sky (leaves, ice, water), 15 opaque;
- `PASS`: none / opaque / cutout / translucent;
- `SHAPE`: none (air; amended by SP3a) / cube / cross / fluid / pointed / **box model** (index into `SHAPE_BOXES`, a per-state table built at registry init by transforming the model's canonical boxes — facing north, half bottom, closed, hinge left — by the state's props; connection-derived models store one box list per variant: fence and pane 16 arm masks, stairs straight / inner-left / inner-right / outer-left / outer-right). The 11 models: slab, stairs, door, trapdoor, fence, fence gate, pane, torch, wall torch, lantern, ladder;
- `FULL_FACES` (6-bit mask of faces that fully occlude a neighbour; drives face culling and light blocking for partial shapes). For connection-derived models it is the intersection over all derived variants (stairs: only the full half face, i.e. down for half=bottom and up for half=top; fences, panes and fence gates: 0), so culling never depends on a neighbour's neighbours;
- `EMIT` (0-15), `CARVABLE`, `REPLACEABLE`;
- `COLLIDE`: none / cube / boxes (`boxes` uses `SHAPE_BOXES`, except that fence and closed fence-gate posts extend to 1.5 blocks; torches, wall torches, lanterns, cross, pointed, ladders and open fence gates are none);
- `FLUID_MODE` (shared by settle, the sim and the fluid mesher): `block` (fluid never enters: full solids, double slabs, doors), `hold` (keeps its state and takes the fluid byte: kelp, seagrass, leaves, slabs, stairs, fences, fence gates, panes, trapdoors, ladders), `displace` (flow replaces it with AIR plus fluid: torches, lanterns, plants, snow layers);
- `TINT`: none / grass / foliage / water / fixed;
- `SOUND`: sound group (none, stone, dirt, grass, sand, gravel, wood, snow, glass, leaves, metal, abyss) used by `audio`/`sound`; none is air's and is never played (amended by SP3a).

`FACE_TEX` is a `Uint16Array(MAX_STATES*6)` of tile ids (`core/tiles.ts`; 0 is "missing"); the layer table, `textures/layers.ts`, gives each tile its first texture-array layer and its variants (amended by SP8a). This splits 09's overloaded `solid/transparent` into render pass, light opacity, face culling (opaque full faces only) and collision:
- water: pass translucent, opacity 1, no collision;
- glass: cutout;
- leaves: cutout with opacity 1;
- slabs/stairs: opaque pass, OPACITY 0, culling via `FULL_FACES`. **Light never crosses a face that is set in `FULL_FACES`** of the voxel it leaves or of the voxel it enters — in the initial BFS, the straight-down sky fall, incremental relight and the L1/L3 reference BFS. The sky fall enters a voxel unless its up face is full and stops below a voxel whose down face is full; `LIGHT_BLOCKING` is defined the same way. A fluid voxel has effective opacity 1, so water stops the straight sky fall, and every BFS step entering a voxel costs `max(1, effective opacity)` (SP4a spec §4.1). `slabType=double` is a plain full cube (SHAPE cube, OPACITY 15, FULL_FACES 63).
- **Until SP8d** box-model states use SHAPE cube and FULL_FACES 63 (SP5a: torch, wall torch and ladder use SHAPE box with provisional boxes and FULL_FACES 0, so a torch's light leaves its voxel), and `COLLIDE: boxes` falls back to cube; OPACITY and `COLLIDE: none` (torches, ladders, …) already have their final values.

**Encoding details** (amended by SP3a; SP3a spec §2.1-2.3, frozen from SP3a):
- **Property kinds and values**, in kind order: `axis` (x, y, z), `facing4` (north, east, south, west), `facing6` (north, east, south, west, up, down), `half` (bottom, top), `open` (false, true), `hinge` (left, right), `slabType` (bottom, top, double). A property's code is its value's 0-based index.
- **Enum codes:** every enum table stores the 0-based index of its value in the order written above: `PASS` none 0, opaque 1, cutout 2, translucent 3; `SHAPE` none 0, cube 1, cross 2, fluid 3, pointed 4, box 5; `COLLIDE` none 0, cube 1, boxes 2; `FLUID_MODE` block 0, hold 1, displace 2; `TINT` none 0, grass 1, foliage 2, water 3, fixed 4; `SOUND` none 0, stone 1 … abyss 11, wool 12 (SP5a; a value list only appends, and no code changes).
- **Id order:** type and state ids start at 0 in definition order; a type's states are contiguous with the default first. With the property combinations numbered in mixed radix (properties in declaration order, values in kind order, the last property fastest), combination k of a type whose default is d takes id `base + (k = d ? 0 : k < d ? k + 1 : k)`, and `DEFAULT_STATE[type] = base`.
- **Canonical key:** the bare type name for a type without properties; otherwise `name[p1=v1,p2=v2,…]` with every property in declaration order, defaults included, no spaces, each value spelled as its kind value name. Keys are ASCII and unique, and `parseStateKey(stateKey(s)) = s`; the lock and `stateTable` use them.
- **`withType(state, type)`** keeps a property only when the target declares one with the same name and kind; every other property takes the target's default. **`rotateState(state, q)`** turns clockwise seen from +y by ((q mod 4) + 4) mod 4 quarter turns: horizontal `facing4`/`facing6` values step north → east → south → west, up and down stay, `axis` swaps x ↔ z on odd turns. **`mirrorState(state, 'x' | 'z')`** negates that axis (x: east ↔ west; z: north ↔ south), keeps up and down and flips `hinge`. `half`, `open` and `slabType` never change under either.
- **The table set only grows:** later SPs add block types, the per-state values of new states and new tables (`PLACEABLE` and `category` in SP5a, in `tags.ts`, with `SLIPPERY` and `CLIMBABLE`; `SHAPE_BOXES` in SP8d); an existing table never changes its encoding.

**Terrain palette** (amended by SP3c; the SP3c spec §2 holds the table): 22 types without properties append after bedrock, state ids 3 … 24, in this order: `grass_block`, `dirt`, `coarse_dirt`, `podzol`, `mud`, `sand`, `red_sand`, `sandstone`, `red_sandstone`, `gravel`, `clay`, `calcite`, `snow_block`, `packed_ice`, `deepslate`, `terracotta`, `white_terracotta`, `orange_terracotta`, `yellow_terracotta`, `brown_terracotta`, `red_terracotta`, `light_gray_terracotta`. Common values: `OPACITY` 15, `PASS` opaque, `SHAPE` cube, `FULL_FACES` 63, `EMIT` 0, `REPLACEABLE` false, `COLLIDE` cube, `FLUID_MODE` block, `FACE_TEX` 0 until SP8a; `CARVABLE` true except `packed_ice`; `SOUND` per type (grass, dirt, sand, stone, gravel, snow, and glass for `packed_ice`), `TINT` grass for `grass_block` and none for the rest. `deepslate` has no `axis` (an axis variant would be a new type, converted with `withType`). Ice, snow layers and every cave or decoration block append with the SPs that need them (SP5a appends `ice`). The `sp3c.registry` golden hashes states 3 … 24 with SP3a's registry byte stream. SP6b appends seven types for its cave biomes, ids 58-64, property-less full cubes, carvable, in this order: `moss_block`, `dripstone_block`, `abyss_stone`, `abyss_stone_veined`, `cracked_abyss_stone`, `abyss_shale`, `abyss_ash`; the common values above, `TINT` none, `EMIT` 0 (the abyss stays dark) and `SOUND` grass (`moss_block`), stone (`dripstone_block`) and abyss (the five abyss types); the `sp6b.registry` golden hashes states 58 … 64 (amended by SP6b). SP7e appends `obsidian`, id 65, a property-less full cube, not carvable (the generator never places it): the common values above, `TINT` none and `SOUND` stone; the `sp7e.registry` golden hashes state 65 (amended by SP7e). SP8a appends `oak_leaves`, `short_grass`, `fern`, `dandelion` and `poppy`, ids 66 to 70, placed by hand only, so the registry holds 63 types and 71 states (amended by SP8a). SP8b1 appends the seven ores in stone, then in deepslate, ids 71 to 84, so the registry holds 77 types and 85 states (amended by SP8b1).

**Fluid byte (u8).**

| bits | meaning |
|---|---|
| 0-2 | level (0 = source … 7) |
| 3 | falling |
| 4-5 | type (0 none, 1 water, 2 lava) |
| 6 | `unsettled` (a truncated generation front): never set in the proto; in the final set only on truncated fronts and water/lava contacts (SP7a); in a byte the sim wrote, "endless here, though generated as small" (SP7f; on lava, whose contacts carry the bit, the sim writes the opposite of the generated byte's; amended by SP7e, its spec §9.5) |
| 7 | finite (SP7c): set on water the sim or a user edit writes as finite; never set by generation; read by the sim, and by the mesher for finite water's flat tops and for the depth of a run right over a fall or over a dry voxel water falls into (the SP7c spec D15, §2.2); ignored by every other reader; since SP7e set on small lava too, and read by the walk for the push of a current (amended by SP7e, its spec §8, §9.5) |

A pure fluid voxel is AIR plus a fluid byte. Waterlogging comes free: a state whose `FLUID_MODE` is `hold` plus a fluid byte. Effective opacity is `max(OPACITY[b], fluid?1:0)`, and lava emits 15.

**Light byte (u8):** `sky<<4 | block`.

### 2.3 SharedArrayBuffer store (`world/store`)

**Slabs.** Two slab pools share one allocator implementation parameterised by slot size: the **block pool** (8 KiB slots, one u16 per voxel) and the **byte pool** (4 KiB slots, for light, fluid, the cave channel and the two aux slots; the cave channel amended by SP6a). Each pool's slots live in **one growable buffer** (amended by SP3a): a `SharedArrayBuffer` created with `maxByteLength` (default 768 MiB for blocks, 512 MiB for bytes: reserved address space, not committed memory), or, with the same code, a resizable `ArrayBuffer`. A slot id is the slot's index in its pool.
- Allocation uses an Int32 free stack per pool in a growable buffer, guarded by a CAS spinlock whose critical section is about 10 instructions; the lock word holds its owner's thread index + 1, and a thread spinning on a failed owner's lock throws `StoreCorrupt` (SP4b). Workers allocate and free slots themselves.
- Whichever thread finds the free stack empty grows its pool by 1 MiB (128 block or 256 byte slots) inside the same lock; length-tracking views see the growth in every thread, so there is no page broadcast (amended by SP3a). A pool at its maximum throws `StoreFull`.
- A per-slot `Int32Array` refcount (Atomics) lets proto and final section sets share unmodified slots. Every non-negative descriptor entry and every allocated aux slot holds one reference; one free per reference.

**Final section descriptor**, 5 × int32 per section (the `cave` entry amended by SP6a):

| field | encoding |
|---|---|
| blocks | block-pool slot ≥ 0, or `-1-uniformStateId` |
| light | slot, or `-1-uniformByte` (all 0 in sealed rock and dark caves, all 0xF0 in open sky) |
| fluid | slot, or `-1-uniformByte`; -1 is "no fluid" (byte 0), so a full water section of an ocean costs no slot (amended by SP3a) |
| meta | bits 0-12 nonAir (0-4096), 13 hasOpaque, 14 hasCutout, 15 hasTranslucent (any voxel whose `PASS` is that pass), 16 hasFluid (any fluid type ≠ 0), bits 17-31 stay 0: cave culling reads `connectivity15` from the staging (SP6b), which the mesh job computes and carries in the mesh result (SP4a) (amended by SP3a and SP6b) |
| cave | slot, or `-1-uniformByte`: `cave` (u8 per voxel: the cave kind in bits 0-3; bits 4-7: the cave biome (`CAVE_BIOME`), written by T at tagged voxels (SP6b); written by T, shared from the proto set, never persisted; SP6a; amended by SP6b); -1 is "no cave" (kind 0), so a section with no carved voxel costs no slot; it leaves the meta word alone (amended by SP6a) |

Each channel is stored on its own: uniform when every value of that channel is equal (no slot), dense otherwise; rewriting a descriptor releases what it held. Unwritten descriptors are −1 (uniform air, light byte 0, no fluid). The connectivity bits and `padded.ts` are SP4a's (amended by SP3a).

**Proto section descriptor**, 3 × int32: blocks, fluid and `cave` (amended by SP6a). This is the pre-decoration state (terrain, aquifer, surface rules, carvers). It is immutable once T finishes. D's share (`shareFinal`) makes the final blocks, fluid and `cave` entries reference the proto's slots; `replaceBlocks` (D's diff overlay, the sim's edits) replaces blocks and fluid only, so an edited section keeps its `cave` entry (amended by SP6a).

**Column record** (256 × int32 = 1,024 B; the 64² torus is about 4.2 MB; amended by SP7a and SP8b1):

| ints | fields |
|---|---|
| 0-3 | cx, cz, `status` (Atomics: 0 Absent, 1 Proto, 2 Decorated, 3 Published), `epoch` |
| 4-5 | `blockVersion`, `lightVersion` (Atomics.add on every committed change of that channel; SP4a; never reset by a claim: monotone over the record's life (SP4b)) |
| 6 | protoFlags: bit 0 alive (set by a claim writer's commit, i.e. T's, and by `commitProto`; cleared by `freeProto`; `proto()` is null when clear), bit 1 pinnedByTuning (SP8b2) (amended by SP8b1) |
| 7-8 | auxSlotA, auxSlotB |
| 9-10 | unsettledCount, diffFlag |
| 11 | `claimed` (Atomics: 0 free, 1 held; claiming a held record throws `SlotBusy`, and a read of a record that holds another column returns absent; amended by SP3a) |
| 12 | claim generation (Atomics; even free, odd held; bumped by claim and unclaim; lookups and writers validate it; SP4b) |
| 13 | the generated-fluid mask (bit sy set when the layer holds section sy; SP7a) |
| 14 | `REC_REVEAL`: a byte-pool slot of the reveal table, or −1 (D's step 2b writes it from the proto, published with D's commit and released with the column; SP7b) |
| 15 | the generated-block mask (bit sy set when the layer holds section sy; SP8b1) |
| 16-135 | final descriptors (24 × 5) |
| 136-207 | proto descriptors (24 × 3) |
| 208-231 | the generated-fluid layer (24 fluid entries; SP7a): D's settled fluid of each section its settle changed, before the diff overlay, each a retained reference to the final fluid entry as it stood (a slot, or its uniform code), so it costs a slot of its own only where the overlay rewrote a settled section; released with the final set and by D's `clearGeneratedFluid`; `store.generated(cx, cz)` reads the proto set with this fluid over it (the SP7a spec D23) |
| 232-255 | the generated-block layer (24 block entries; SP8b1): D's blocks of each section where D changed one, before the diff overlay, each a retained reference to the final blocks entry as it stood (a slot, or its uniform code); released with the fluid layer; `store.generated(cx, cz)` reads it over the proto's blocks where int 15 holds the section (the SP8b1 spec §4.5) |

**Aux slot A (exactly 4 KiB):**
- proto heightmaps `WORLD_SURFACE_WG` and `OCEAN_FLOOR_WG` (Int16[256] ×2);
- final heightmaps `WORLD_SURFACE`, `MOTION_BLOCKING`, `OCEAN_FLOOR` and `LIGHT_BLOCKING` (Int16[256] ×4);
- `surfaceBiome` Uint8[256], taken after the Voronoi zoom;
- `tintTH` Uint8[3·256]: T and H per block column, written by D; the third byte, meant for an override, stays 0 (amended by SP8a).

Byte offsets (amended by SP3a): `WORLD_SURFACE_WG` 0, `OCEAN_FLOOR_WG` 512, `WORLD_SURFACE` 1024, `MOTION_BLOCKING` 1536, `OCEAN_FLOOR` 2048, `LIGHT_BLOCKING` 2560, `surfaceBiome` 3072, `tintTH` 3328; per-position arrays use the column index `lz·16 + lx`, and Int16 values are little-endian. A heightmap value is the absolute y of the highest qualifying voxel plus one, −64 when none qualifies: `WORLD_SURFACE_WG` and `WORLD_SURFACE` count a state ≠ air or a fluid type ≠ 0; `OCEAN_FLOOR_WG` and `OCEAN_FLOOR` count `COLLIDE` ≠ none (the fluid byte is ignored); `MOTION_BLOCKING` counts `COLLIDE` ≠ none or a fluid type ≠ 0; `LIGHT_BLOCKING` follows the §2.2 light rule (SP4a spec §4.1: 1 + the highest voxel the fall does not enter).

**Aux slot B:** `caveBiomeQ` Uint8[4·96·4 = 1536] at 0 and `surfaceBiomeQ` Uint8[16] at 1536 (offsets amended by SP3a). The index orders are `surfaceBiomeQ[qz·4 + qx]` (the quart's 2D biome before the zoom) and `caveBiomeQ[(qy·4 + qz)·4 + qx]` with `qy = (y + 64) >> 2`; SP3b's T writes `surfaceBiomeQ` (amended by SP3b; the SP3b spec §4); `caveBiomeQ`: 0 for a quart with no tagged voxel, else 1 + the biome most of its tagged voxels carry; written by T (SP6b). A tie goes to the lower id, and tagged voxels holding water count like dry ones (amended by SP6b). `seedSections` Uint32[1] at 1552: bit sy set for a section holding an in-column seed, written by T after its springs step and rescanned by D's settle (amended by SP7a; the SP7a spec §1.7). Both aux slots are zero-filled when allocated (a recycled slot included), so a field no stage has written reads 0.

**Reclamation.** Every slot release (a descriptor rewritten, shared over or released, an aux slot, a column or proto freed) goes through the post-commit reclamation protocol (`reclaim.ts`; the SP4b spec §2.5) (SP4b). A 192-byte buffer beside the table holds a global epoch, one reader epoch per thread (0 the main thread, the pool's workers 1 … N, SP5a's sim worker 15), the dead-owner mask, the store id and each thread's limbo count. A thread reads the store inside a read section (`enterRead` announces the global epoch, `exitRead` clears it); a release tags itself with the global epoch and is freed at once when no reader is inside a read section (or the store is unshared), otherwise it waits in the releasing thread's limbo list until every reader that could hold it has finished (a drain at `exitRead`, after a worker's reply, and once per frame on the main thread). A dead thread's epoch is cleared (`markDead`), so a failed worker never holds later releases. The pools count limbo slots as used. In SP4b the coordinator's reader pins order the writes it issues, so the protocol is defence in depth; SP5a's sim worker is its first necessary consumer.

**Epoch cell.** A SAB `Int32Array` epoch cell per scope is checked by workers between phases, so a job can abort mid-run. SP3a builds the per-scope cells (terrain 0, decorate 1, light 2, mesh 3); SP4b wires them in place of SP2b's pool-wide cell (every job carries its configure generation and its phase's cell value at issue, `scope`, and stops when the cell moves; `configure` stores the generation into all four; Apply is one `configure`, which moves all four cells past every value a job was issued with; every SP4c leaf is terrain- or climate-scope, so `bumpScope` from the dirty stage waits for SP8b2's decorate-scope Apply, SP4c) (amended by SP3a, SP4a, SP4b and SP4c) (amended by SP8b1).

### 2.4 ColumnSample (worker-local LRU of 1024, not in the SAB)

- **Lattice:** a 7×7 quart grid, the column's 5×5 quart corners plus a one-quart halo for gradients.
- **Raw climate** (kept separately so a spline edit re-derives shape without resampling noise): `C E W T H R` (uniform on [−uMax, uMax], uMax = 0.9973), `PV`.
- **Derived fields:** `offset, sigma, jag, riverDist, riverStrength, lakeMask, lakeLevel, lakeFloor, surfaceWaterLevel, steep, surfaceEst, islandMask, wetMask`, and `surfaceBiomeQ[49]`. `islandMask` is 0 unless `islands.enabled` (the floating_islands preset), which also switches water v0's island rule and the surface scan's sky-open run (the highest run whose bottom voxel is below y 181, so the ground under an island keeps its palette) (amended by SP3e). `wetMask` is 1 inside a lake mask (`lakeMask` 1 with a finite `lakeLevel`) and 0 elsewhere, the sea and rivers included: the finite field the lake roof reads (§3.6) (amended by SP6a and SP7a).
- **Size:** about 6.5 KB.
- **Readout:** fields are bilinear between quart points, so values at 4-aligned corners are exact and every column sharing a corner computes it identically.

### 2.5 Key TypeScript types

```ts
type Seed64 = readonly [lo: number, hi: number];   // u32 words, value = hi·2^32 + lo, normalised with >>> 0 (SP1); Hash64 alike
type RegenScope = 'live' | 'remesh' | 'decorate' | 'terrain' | 'climate';
type SubProjectId = 'SP0'|'SP1'|'SP2a'|'SP2b'|'SP3a'|'SP3b'|'SP3c'|'SP3d'|'SP3e'|'SP4a'|'SP4b'|'SP4c'|'SP5a'|'SP5b'|'SP5c'|'SP6a'|'SP6b'|'SP7a'|'SP7b'|'SP7c'|'SP7d'|'SP7e'|'SP7f'|'SP8a'|'SP8b1'|'SP8b2'|'SP8b3'|'SP8c1'|'SP8c2'|'SP8c3'|'SP8d'|'SP9'|'SP10'|'SP11'|'SP12'; // (amended by SP8c1)
type StageId = 'climate'|'shape'|'surfaceEst'|'biome2d'|'terrain'|'decorate'|'light'|'mesh'|'lod'|'map';
interface ParamMeta { path: string; label: string; doc: string; unit?: string;
  kind: 'number'|'int'|'bool'|'enum'|'noise'|'spline'|'json'|'boxTable'|'featureList'|'structureSets';
  min?: number; max?: number; step?: number; options?: readonly string[]; dims?: 2|3; coords?: readonly SplineCoord[];
  format?: 'density'|'surfaceRules' /* json leaves only (amended by SP3d) */;
  scope: RegenScope; stage?: StageId /* present exactly when scope !== 'live' (SP1) */; effectMetric?: MetricId; }
interface StageDef { id: StageId; version: number; reads: StageId[]; params: string[] /* path prefixes */;
  checkpoint: 'columnSample'|'proto'|'final'|'none'; }
// stageHash = fnv1a64(`${id}|${version}|${canonicalJSON(slice)}|${reads.map(r => hex64(H[r])).join(',')}`) (SP1 spec §5)
interface NoiseDef { wavelength: number; octaves: number; persistence?: number; lacunarity?: number; amplitudes?: number[] | null;
  yScale?: number; double?: boolean /* default true */; remap?: 'none'|'uniform'; clampSigma?: number /* default 3 */ }
// Validated params always hold the complete NoiseDef (persistence 0.5, lacunarity 2, amplitudes null, yScale 1, double true,
// remap 'none', clampSigma 3); only patches may be partial (SP1).
interface SplinePoint { x: number; y: number | NestedSpline; d: number }   // d = dy/dx per unit of the node's coord (explicit data)
interface NestedSpline { coord: 'C'|'E'|'W'|'PV'|'T'|'H'; points: SplinePoint[] }
type ColField = 'C'|'E'|'W'|'PV'|'T'|'H'|'offset'|'sigma'|'jag'|'riverStrength'|'lakeMask'|'lakeFloor'|'islandMask';   // islandMask = the §3.15 cluster mask m, 0 unless `islands.enabled` (the floating_islands preset), which also switches water v0's island rule and the surface scan's sky-open run, a derived ColumnSample field (amended by SP3e)
type Expr =                                  // 3D density composition (preset data), ~22 node types
  | { op:'const'; v:number } | { op:'y' } | { op:'col'; f:ColField }
  | { op:'noise'; name:string } | { op:'noise2'; name:string } | { op:'beard' }
  | { op:'add'|'mul'|'min'|'max'; a:Expr; b:Expr }
  | { op:'neg'|'abs'|'square'|'cube'|'halfNeg'|'quarterNeg'|'squeeze'; a:Expr }
  | { op:'clamp'; a:Expr; lo:number; hi:number } | { op:'smoothstep'; a:Expr; e0:number; e1:number }
  | { op:'yGrad'; y0:number; v0:number; y1:number; v1:number }
  | { op:'rangeChoice'; input:Expr; lo:number; hi:number; inside:Expr; outside:Expr }
  | { op:'intervalSelect'; input:Expr; edges:number[]; cases:Expr[] }
  | { op:'rarityScaled'; noise:string; rarity:Expr; edges:number[]; coordScale:number[]; valueScale:number[] }
  | { op:'interpolated'; a:Expr }            // subgraph evaluated at 4x8x4 corners + trilerp
  | { op:'tap'; name:string; a:Expr; mute?:number }   // named intermediate for inspector/probe/mute
  | { op:'ref'; id:string };
// SP3b implements const, y, col, noise2, noise, add, mul, min, max, neg, abs, square, clamp, slide (x · a piecewise linear s(y)),
// interpolated, rangeChoice, tap and ref, with the field names of its spec §1.1 (col.field, noise.id, the child of a one-child op
// is x, slide.knots: [y, v][], ref.name); the other ops arrive with the SPs that need them (amended by SP3b).
// SP3d adds the source-only op `param` (a numeric `density.*`/`surface.*` leaf or a noise `clampSigma`), the `{param, neg?}` form
// of every numeric field, `recip` (of a constant) and tap `mute`, resolved to the ops above before compilation (amended by SP3d).
// SP6a adds `noiseScaled{id, s}`: z3(x/s, y/s, z/s) of the 3D density noise `id` (one division per axis), s ∈ [1/16, 16] (a
// literal, or a `{param}` whose static range lies inside it); interval ±clampSigma, class and cost weight as `noise`, CSE and
// hash keys include s; the cave formulas' rarity scales are written with it (amended by SP6a).
interface CompiledDensity { cornerFn(ctx, x:number, y:number, z:number): number; voxelFn(ctx, i:number, interp:Float64Array): number;
  boundsCell(ctx, cellX:number, cellY:number, cellZ:number): [number, number]; point(x:number, y:number, z:number, tap?:string): number; }
// SP3b's compileDensity(expr, noises) emits columnFn, positionFn, cornerFn, voxelFn and tapFn closures over its own typed scratch;
// the cell bounds live in bounds.ts and the point evaluation in probe.ts (the SP3b spec §2; amended by SP3b).
// From store.claimColumn(cx, cz, epoch) (amended by SP3a; SP3a spec §3.5), or from store.reopenColumn(cx, cz, from: 1 | 2)
// for the next stage of a committed column (D at Proto, L at Decorated; clears nothing; amended by SP4a, SP4a spec §2.5, D4).
// Each setter copies its 4096-entry arrays. (SP4b: the store also has `reopenProto`, `freeProto`, `holder`, `lightAt`,
// `heightAt`, `enterRead`, `exitRead` and `markDead`; `VoxelStore` lives in `world/store/store.ts`.)
interface ColumnWriter { setProto(sy:number, blocks:Uint16Array, fluid:Uint8Array, cave?:Uint8Array): void /* cave absent: uniform 0 (SP6a) */;
  setFinal(sy:number, blocks:Uint16Array, light:Uint8Array, fluid:Uint8Array): void;
  shareFinal(sy:number, light:Uint8Array): void /* final blocks, fluid and cave (SP6a) share the proto slots */;
  setLight(sy:number, light:Uint8Array): void /* light only; refused over a dense entry within one job; SP5a's relight replaces under the reclamation protocol (SP4a, SP4b) */;
  resetLight(): void /* the 24 light entries to 0, released through reclamation; L's first step (SP4b) */;
  aux(): AuxView; auxB(): AuxBView;
  replaceBlocks(sy:number, blocks:Uint16Array, fluid:Uint8Array): void /* copy-on-write, blocks and fluid only (SP5a) */;
  replaceFluid(sy:number, fluid:Uint8Array): void /* copy-on-write, fluid only: blocks and cave stay shared with the proto; D's settle (SP7a) */;
  setGeneratedFluid(sy:number): void /* the generated-fluid layer's entry of sy references the final fluid entry (retained), its mask bit set (SP7a) */;
  setGeneratedBlocks(sy:number): void /* the generated-block layer's entry of sy references the final blocks entry (retained), its mask bit set; after replaceBlocks, with setGeneratedFluid for the same sy (SP8b1) */;
  clearGeneratedFluid(): void /* releases the 24 entries of both layers through reclamation and clears both masks; D's first step (SP7a, SP8b1) */;
  setRevealTable(words:Uint32Array|null): void /* the reveal table's header and entries into the record's byte-pool slot (int 14), allocated when there is none; null releases it through reclamation; D's step 2b (SP7b) */;
  setDiffFlag(): void /* REC_DIFF_FLAG (SP5a) */;
  commit(status: 1|2|3): void /* blockVersion += 1 when blocks or fluid were written, lightVersion += 1 when light was, then status last;
    a status above the one the writer opened at (SP4b) */ }
interface ProtoWriter { setProto(…): void; aux(): AuxView; auxB(): AuxBView; commitProto(): void }
// (SP4b: `T(protoOnly)`'s writer from `store.reopenProto`; `aux` and `auxB` are discarded scratch)
interface ColumnView { block(lx:number, y:number, lz:number): number; fluid(lx:number, y:number, lz:number): number;
  light(lx:number, y:number, lz:number): number; sectionBlocks(sy:number): Uint16Array|number; sectionFluid(sy:number): Uint8Array|number;
  sectionLight(sy:number): Uint8Array|number /* the final light entry; 0 on a proto view (SP4a: padded.ts copies through it) */;
  sectionCave(sy:number): Uint8Array|number; cave(lx:number, y:number, lz:number): number /* SP6a: the cave channel; a proto view reads the proto set */;
  aux(): AuxView | null; auxB(): AuxBView | null /* null when the column has no such slot; auxB amended by SP3b */;
  revealTable(): Uint32Array|null /* the reveal table's 3 + count words in its slot, null when int 14 is −1 (SP7b) */ }
interface NeighborhoodReader { proto(dx:number, dz:number): ColumnView | null; final(dx:number, dz:number): ColumnView | null;
  protoStamp(dx:number, dz:number): number /* which proto that is, -1 without one: the store's serial × 2^32 + the record's generation; D's seed memo keys on it (SP7f) */;
  versions(): Int32Array /* 3x3 in (dz, dx) order, blockVersion then lightVersion, -1 when absent */;
  versionsInto(out: Int32Array): void /* the same 18 values into a caller's array, allocation-free (SP4b) */ }
interface SectionMesh { secKey:number; pass:0|1|2; quads:number; position:Uint8Array /*Uint8x4*/; data:Uint32Array; index:Uint32Array;
  connectivity:number /* connectivity15, the same on each pass of a section (SP4a) */;
  bounds:[number,number,number,number] /*sphere*/; seq:number; versions:Int32Array /*3x3 block+light*/;
  /* no emitters here: SP8c2 finds the sounds' sources by reading the store round the listener (§4.18) (amended by SP8c1) */ }
interface MetricDef { id: MetricId; run(region: RegionView): Record<string, number> /* value per threshold part */; scope:'column'|'voxel'|'render'|'audio' }
// Thresholds and per-part activeFrom live only in the locked test/thresholds.ts (SP0); SubProjectId and MetricId are declared in src/core/ids.ts.
```

### 2.6 Byte budgets

| item | size |
|---|---|
| non-uniform section channel | blocks 8 KiB (u16); light 4 KiB; fluid 4 KiB |
| column record + aux | 1 + 8 KiB (amended by SP8b1) |
| typical final column (~13 block + ~5 light + ~1.5 fluid slots + aux) | ≈ 138 KiB (104 + 20 + 6 + 8) |
| extra proto slots (the sections D changes: settled fluid, and since SP8b1 ice and contact rock; the ores are T's, in slots that the proto and the final set share) | ≈ 12 KiB a frozen column, at most 8.3 / 13.4 MiB at RD12 / RD16 if every column froze (estimated; the SP8b1 spec §4.5); by §4.2's rule kept only in the outer rings RD+2..RD+4 (RD+2..RD+3 before SP7f's 5 × 5 settle; amended by SP7f) or everywhere in tuning mode, but the page keeps every proto (amended by SP8b1) |
| SAB store at RD12 / RD16 / RD24 (the T set: the RD disc grown by 4 columns in each direction, 953 / 1453 / 2733 columns, SP4a's exact sets grown by SP7f's 5 × 5 settle (by 3 columns, 825 / 1293 / 2509, before it); amended by SP4a from the disc estimates 755 / 1195 / 2376, and by SP7f) | ≈ 145 / 219 / 403 MB (scaled from 115 / 180 / 350 by the exact counts; 126 / 195 / 370 before SP7f; ≈ +55-60 % vs a u8 store; ≈ +20 % of total app memory). SP8b1 (its spec §7): measured at RD12 / RD16, 114.5 / 176.3 MiB without ores and 131.2 / 202.3 with them, bounds 135 / 208 MiB; round a frozen sea up to 8.3 / 13.4 MiB more (estimated) (amended by SP8b1) |
| SAB store worst case inside the RD+5..RD+6 unload hysteresis (the disc of RD + 6: 1,085 / 1,597 / 2,933 columns since SP7f's 5 × 5 settle; 962 / 1452 / 2734 inside RD+4..RD+5 before it; amended by SP7f) | ≈ 164 / 234 / 418 MB (scaled by the counts from 145 / 213 / 390); the ores add ≈ 18 KiB a column (131.2 − 114.5 MiB over the 953 columns of the row above); with every step of SP8b1 on, that row's store reads 131.5 / 202.6 MiB at RD12 / RD16 (amended by SP8b1) |
| vertex | 8 B: `position` Uint8x4 + `data` uint32 |
| quad, indexed | 56 B (4 × 8 B + 6 × Uint32 index, since BatchedMesh copies per-geometry indices) |
| terrain GPU at a median of 1500 quads per column (assumption; R4 permits up to 2000, which would raise these rows by 33 %) (RD12 / RD16 / RD24 meshed: 491 / 855 / 1886 columns) | ≈ 41 / 72 / 158 MB, ×1.3 reservation slack, plus the same again as the CPU copy BatchedMesh keeps |
| texture array (32 px, 258 layers incl. variants, mips; amended by SP8a and SP8b1) | ≈ 1.4 MB |
| tint texture (RGBA8 1024² torus) / fill mask (R8 64²) / lightmap (16² RGBA8) | 4 MB / 4 KB / 1 KB |

### 2.7 Edits, saves, export, presets, session

**Diffs.** Diffs hold **absolute final states** per voxel (block state u16, fluid u8), never deltas. The sim worker's `DiffStore` is authoritative: `Map<colKey, Map<sy, Map<voxelIdx, u32 = state<<8 | fluid>>>>`. On a voxel's first edit its generated value is remembered, so reverting removes the entry (SP5a: an edit equal to the column's current generated value, read from its retained proto, removes the entry).

`ColumnDiffV1` codec, per column:
- header `{v:1, genKey:u32x2, sections:u8}`, its genKey (informative: entries apply under any generator, SP5b);
- per section `u8 sy, u8 fmt, u16 n`:
  - fmt 0 (sparse): n × `{u16 idx, u16 state, u8 fluid}` (5 B);
  - fmt 1 (dense, used when n ≥ 2560): a 512 B edit bitmask, then 8192 B of states and 4096 B of fluid; voxels outside the mask are not edits;
- trailer: a u16 count, then pending runtime fluid ticks `{u32 packedPos, u16 dueOffset}`; the ticks are written from SP7c (`dueOffset`: a pending tick's due tick counted from the last multiple of 30 at encoding (SP7e, its spec §9.2), a parked tick's frozen delay; kept on every open, whatever the world's genKey, and dropped only by a terrain Apply, when it starts: a tick only asks for a voxel to be looked at again, so an old one cannot write anything wrong; amended by SP7f, its spec §9, and by SP7e, its spec §12.4). `packedPos` holds the voxel's index in bits 0-16; since SP7e also bit 17 a drying timer, bits 18-30 the age of a tick that a full step put off, bit 31 lava's turn, all 0 in older records; past 65,535 records the timers are the ones left out (amended by SP7e, its spec §7.4, §9.7).

Sparse entries are sorted by idx, sections by sy, and trailer ticks by packedPos, so encoding is canonical. All multi-byte integers in ColumnDiffV1 and `.wiworld` are **little-endian** (DataView calls pass `littleEndian = true`). Block-state ids follow the append-only rule of §2.2, and every save and export carries its `stateTable`.

**IndexedDB `wi10` v2** (six stores, split by how often they change; SP5b, and `historySteps` by SP5c's version bump, which keeps the other five and their records):
- `worlds`: key `id`, `{id, name, seedText, seed: [lo, hi], profile, params, schemaVersion, paramsHash, generatorVersion, genKey, stateTable: string[], created, backupOf: string | null}` and an optional `fluidSim: 1` (`params` the full document; `fluidSim: 1` marks a world saved from SP7c on: at the open of a record without it, a save from before SP7c, every water entry and saved history value without the finite bit gains it once and the next flush writes the field (SP7c); and an optional `lavaSim: 1`, the same mark for lava (SP7e, its spec §12.3); written at create, rename, Apply, the older-generator open, import, and at an open whose `stateTable` differs from today's or whose schema number is not today's (SP7e));
- `state`: key `worldId`, `{worldId, flushSeq, updated, player: {x, y, z, yaw, pitch, mode, speed} | null, time: {t, speedIndex}, hotbar: {v: 1, active, slots}, places: Place[]}` (written by every flush that has a change);
- `history`: key `worldId`, `{worldId, done: stepId[], undone: stepId[]}`, each ≤ 100 steps (written only when it changed; v1's `{worldId, done: Step[], undone: Step[]}`, its steps inline, still reads, SP5c);
- `diffs`: key `[worldId, colKey]`, `ColumnDiffV1` bytes;
- `meta`: key `'clipboard'`, the selection tool's clipboard, one per browser: `{v: 1, w, h, d, keys, states, fluids}`, its states by state key (SP5c).
- `historySteps`: key `[worldId, stepId]`, one history step `{edits}`, written once when the step is new and deleted when the history drops it, so a flush writes only the steps it adds (SP5c, its D28's lever 3).

`packs` (resource-pack and sound-pack blobs plus manifests, with `kind: 'textures'|'sounds'`) and `presets` are added by a `wi10` version bump when SP8c3's sound packs and SP10's preset library need them (SP5b) (amended by SP8c1).

`genKey = fnv1a64(utf8(`${GENERATOR_VERSION}|${seed[0]}|${seed[1]}|${hex64(stageHash('decorate'))}`))` (seed words as decimal u32, lo first; `hex64` = 16 lower-case hex digits, hi first), where the decorate stageHash covers exactly the decorate-, terrain- and climate-scope params (§5.1). Live and Remesh params never affect genKey. A world whose stored genKey differs from today's opens with today's terrain, its edits at their coordinates, with a notice and an 'older generator' badge in the list (SP5b).

**World-modification mode and backup (SP5b).** Terrain changes from a saved world's map need the world-modification mode, off whenever a world opens; the first terrain change made while the mode is on in a world with edits first copies the world, as it was before the change, to a new world named '<name> (before the change)'; the world keeps its id.

**Export `.wiworld`.** A gzip `CompressionStream` over:
- `"WI10"`, `u32 version` = 2 (1 before SP7e; both are read), `u32 headerLen`;
- header: UTF-8 canonical JSON `{format: 'wi10-world', world, state, history}`: the `worlds` record without `id` (its `stateTable` describes the records' ids), the `state` record without `worldId`, and the `history` record (SP5b);
- records `i32 cx, i32 cz, u32 len, bytes`, one per edited column, sorted by colKey (the stored `ColumnDiffV1`, copied without decoding).

Import validates the magic and version, runs `migrate`, keeps the stored genKey (a world whose stored genKey differs from today's opens as above, SP5b), and creates a new world id. An open and an import both write today's `schemaVersion`, 9, over migrated parameters, so an older build lists the world with Delete only instead of deleting the blocks it does not know (amended by SP7e, its spec §12.1; 8 since SP8a, its design §4.8; 9 since SP8b1, its design §4.11).

**Presets.** Format `{format:'wi10-preset', schemaVersion, name, profile, params}`, where `params` is the minimal patch over `resolveProfile(profile)`. Import checks format → name (profile ids are reserved) → profile → schemaVersion (newer is rejected) → migrate → applyPatch over the profile, showing every error path inline; unknown keys are errors. Import *loads* the preset; export writes the *current draft*. Saves and `.wiworld` store full params and load as migrate → applyPatch over `resolveProfile(profile)` (SP5b). Presets carry `schemaVersion` 2 since SP3d: migration 1 → 2 is the identity, since a version-1 document lacks the `density.defs` and `surface.rules` leaves and a missing leaf takes the profile's value (amended by SP3d). Since SP7e the number is 7: migration 6 → 7 changes nothing, the number itself is the guard (amended by SP7e, its spec §12.1). Since SP8a it is 8, by a migration 7 → 8 that changes nothing either: it guards the five blocks SP8a adds (amended by SP8a, its design §4.8). Since SP8b1 it is 9, by a migration 8 → 9 that changes nothing either: it guards the 14 ores SP8b1 adds (amended by SP8b1, its design §4.11).

**Session.** Settings and panel layout go to localStorage behind try/catch; the open world is in the URL (`/?world=<id>`; SP5b). The world URL `?map#base64url(canonicalJSON({v: 1, seed, profile, patch, view}))`, for the map and for unsaved worlds (SP5b), makes a world shareable: `patch` is the session's minimal patch over the profile and there is no gzip (a full 52-knot offset edit is about 2.3 KB). It replaces `#seed=…&profile=<ProfileId>&p=<base64url(gzip(params diff vs profile))>` (amended by SP2b). An edited tree (`density.defs`, `surface.rules`: atomic `json` leaves of at most 128 KiB of canonical text each) travels whole in the patch, so in the URL and in presets; the map hash is not written above 64 KiB, with a notice to export a preset instead, and a hash longer than 1 MiB is refused on read; the URL keeps `v: 1`, since a URL cannot be migrated and missing leaves are the profile's (amended by SP3d).

## 3. Generation

### 3.0 Stage contract and rings

| stage | input | output | neighbour needs | budget p50 / p95 (Node, dev machine) |
|---|---|---|---|---|
| Column | seed, params, (cx,cz) | `ColumnSample` (cached) | none; the halo is recomputed locally | 0.7 / 1.2 ms (0 on cache hit) |
| T (terrain) | ColumnSample, carver sources, structure starts (all pure) | proto sections (blocks+fluid), proto heightmaps, biome quarts, aux | none | ≤ 10 / 20 ms (SP6a: now gated as p50 ≤ 13, p99 ≤ 20 for `terrain.real` by `TERRAIN_P50_MAX_MS` and `TERRAIN_P99_MAX_MS`, and p50 ≤ 14.5, p99 ≤ 26.5 for `terrain.islands` by `ISLANDS_P50_MAX_MS` and `ISLANDS_P99_MAX_MS` (ruling R14, the SP6a spec's Threshold log; amended by SP6a)) |
| D (decorate) | 3×3 **proto** (read-only; the settle reads the 5 × 5, SP7f), own diff | final blocks+fluid, final heightmaps, tint (SP4a: the skeleton shares the proto into the final set and writes the four final heightmaps; `tintTH` is written by D since SP8a, with its own sampler) | 5 × 5 at ≥ Proto (the settle's window, `SETTLE_RADIUS` 2; 3×3 before SP7f) | ≤ 3 / 8 ms |
| L (light) | 3×3 **final** (read-only) | own light | 3×3 at ≥ Decorated | ≤ 4 / 8 ms |
| Mesh | initial: a whole column (all non-trivial sections, each with its 26 neighbours) in one `MESH_COLUMN` job; edits: single sections | SectionMesh × 3 passes + connectivity | 3×3 at ≥ Published | ≤ 1.0 / 2.5 ms per non-trivial section |

Visible radius RD therefore needs L at RD+1, D at RD+2 and T at RD+4 (RD+3 before SP7f's 5 × 5 settle). Unload uses hysteresis at RD+6 (RD+5 before it; amended by SP7f).

### 3.1 Noise core and seeding (fixes the origin, lattice-zero, aliasing, period and diagonal vices)

Amended by SP1; the SP1 spec (§1-2 there) holds the exact formulas, constants and vectors.

**Seeds.**
- `Seed64 = [lo, hi]` (u32 words). `seedFromInput(text)`: trim only (no Unicode normalisation); an integer in [−2^63, 2^64 − 1] maps to its value mod 2^64, anything else to fnv1a64 of its UTF-8 bytes. An empty box gets a random seed in the UI, written back into the box.
- Every noise gets `deriveSeed(world, name) = fmix32(world[0] ^ fmix32(world[1] ^ fnv1a32(name)))`. Names come from the ParamSchema path (`"climate.T"`; octaves append `#i`, stack B appends `'`, warp components `.x`/`.z`; a leaf's `seedName` keeps an old name after a rename). No `seed+k` derivation remains.
- Positional hashes pre-mix each axis, `ax(v,K) = imul(t ^ (t>>>15), 0x85ebca6b)` with `t = imul(v,K)`: `hash2(s,x,z)`, `hash3(s,x,y,z) = fmix32(s ^ ax(x,KX) ^ ax(y,KY) ^ ax(z,KZ))` and `hash4(s,salt,x,z)`. The plain xor of products was unchanged under (x,z) → (−x,−z) for a third of positions. Feature RNG streams are xoshiro128** seeded via splitmix32.

**`lattice3(s,x,y,z)`.**
- Quintic fade; interpolation along x, then y, then z.
- The corner gradient is one of the **12 cube edges, balanced**: index `((hash3(s,ix,iy,iz) & 0xffff)·12) >>> 16`. GRAD16's 4 repeats gave the vertical derivative 8 % more variance (vertical-plane N5 up to 1.22).
- There is no permutation table and therefore no period.
- 2D fields are 3D noise on a fixed slice: octave i samples at `y = floor(oy_i) + 0.5` (a random integer part, fraction ½). A random fraction made the slice sd vary by ±9 %.
- Closed-form constants: `PERLIN3_SD = √(35054270/480729249)` (3D) and `PERLIN2_SD = √(2052359/24972948)` (2D slice).

**`OctaveNoise`.** `f_0 = 1/wavelength`, `f_i = f_{i−1}·lacunarity`; `a_0 = 1`, `a_i = a_{i−1}·persistence` (or `amplitudes[i]`). Each octave gets its own `deriveSeed(name#i)` and a fractional origin `splitmix32(seed_i)·2^−20` per axis, in lattice units in [0,4096)³, added after frequency scaling. The origin is never special and integer points never align with the lattice.

**`NormalNoise`.**
- `v = A(p) + B(p·R)`, `R = 337/331`; B's octaves are named `name'#i`; `double` defaults to true.
- `S = sqrt(ΣaA² + ΣaB²)`; `z = clamp(v · 1/(SD·S), −clampSigma, clampSigma)` with `SD = PERLIN2_SD` (2D) or `PERLIN3_SD` (3D) and a default clamp of 3, which gives exact interval bounds. A unit test pins both SDs within ±0.5 %.
- Climate fields go through `u = detErf(z * Math.SQRT1_2)`, approximately uniform on [−uMax, uMax] with uMax = detErf(3·SQRT1_2) = 0.9973; `remap: 'uniform'` requires a double stack.
- Density and cave noises use z directly (unit sd).

**Kill criterion (SP1 bench).** If `lattice3` is more than 1.6× slower than a 512-entry per-octave permutation variant (measured in the same bench run, locally aliased), SP1 does not exit and this section is revisited. The permutation variant exists only as a bench comparator: its octave 0 repeats with period 256·λ, so it cannot pass N3.

### 3.2 Climate (column stage, per quart point)

Warps:
- A shared shift warp: `(x,z) += 48·(Nwx,Nwz)` with λ 256 and 3 octaves.
- C gets an extra warp of 180 at λ 1024 with 2 octaves (bays and peninsulas).
- R gets an extra warp of 120 at λ 512 with 2 octaves (meanders).
- Warp noises are NormalNoise z values (unit sd, no remap). Every climate noise uses persistence 0.5 and lacunarity 2 (SP1).

| field | λ₀ (blocks) | octaves | notes |
|---|---|---|---|
| C continentalness | 2400 | 6 | ocean ↔ inland |
| E erosion | 1600 | 5 | flat ↔ mountainous |
| W weirdness | 900 | 5 | `PV = 1 − \|3\|W\| − 2\|` (ridges at \|W\| = 2/3); sign(W) selects variants |
| T temperature | 5000 | 4 | zones about 2× larger than H (09 used 480 for both) |
| H humidity | 2400 | 4 | |
| R rivers | 1000 | 4 | its zero set gives the river lines |

- All six fields are **CDF-uniform** (chosen over MC's 3σ normal so shares are authorable) on [−uMax, uMax] with uMax = 0.9973, so a band inside that range has area share width / 2. Spline knots at ±1 act as end knots. (`X_u` and `X` denote the same uniform field; the suffix is only emphasis.)
- `climate.scaleMul` divides the climate stage's input coordinates before warping, `(x,z) → (x/s, z/s)`: an exact zoom of every climate λ, warp λ and warp amplitude; `large_biomes` sets it to 4.
- The altitude lapse `T_eff(y) = T − 0.006·max(0, y − 80)` is used by surface rules and freezing. SP3c makes the lapse the leaf `surface.lapse` (0.006) and its base `surface.lapseBase` (80) (amended by SP3c), which D's freezing reads too.
- The depth axis for cave biomes is `depth = (surfaceEst − y)/128` (SP6b: `surfaceEst` the 2D mean height read per position, perturbed by `caves.biomes.depthWarp`; the scale is `caves.biomes.depthScale`).

### 3.3 Shape (nested cubic-Hermite splines C → E → PV, outputs in blocks)

**`offset`: target surface y in blocks.** Defaults:
- Ocean and shelf: C −1 → 16, −0.6 → 26, −0.4 → 40, −0.24 → 52 (shelf), −0.16 → 60.
- Coast (C −0.10): E −1 → 70, E 0 → 64, E 1 → 63.
- Near inland (C 0.05): E −1 → PV{−1:72, 0:96, 1:130}; E −0.4 → PV{68, 82, 100}; E 0.2 → PV{65, 72, 80}; E 1 → 66.
- Mid inland (C 0.30): E −1 → PV{80, 125, 175}; E −0.4 → PV{72, 92, 120}; E 0.2 → PV{66, 76, 88}; E 0.6 → 70; E 1 → 66.
- Far inland (C 0.60): E −1 → PV{90, 150, 210}; E −0.4 → PV{76, 104, 140}; E 0.2 → PV{68, 82, 96}; E 1 → 70.

**`sigma` (overhang σ):** the sd, in blocks, of the 3D displacement of the surface. Ocean 3, coast 1.5; inland E −1 → PV{−1:4, 1:16}, E 0 → 3, E 1 → 1.2.

**`jag` (jaggedness, blocks):** 0 except inland with E ≤ −0.5, where it follows PV{0.3:0, 0.7:30, 1.0:55}.

**`steep`:** `|∇offset|` by central differences on the quart halo. It is continuous across columns, which fixes 09's chunk-edge clamped slope, and it feeds surface rules.

There are no downstream multipliers: the editor's y-axis *is* the terrain.

**Spline semantics (SP1).** Outside the end knots the end value holds (no linear extension, unlike MC). Between knots, `f = y0 + t·dy + t(1−t)((1−t)(d0·h − dy) + t(dy − d1·h))` with `h = x1 − x0`, `t = (q − x0)/h`, `dy = y1 − y0`; a nested knot evaluates only the two bracketing children. Tangents are explicit data, never re-derived at compile or evaluation time. The defaults above get their tangents from the hybrid rule when SP2a authors them (PCHIP inside numeric runs; d = 0 at nested knots, their neighbours and end knots inside (−1,1)); it stays inside the hull of each segment's end values up to rounding (≤ 4 ulp), so consumers that need jag, σ ≥ 0 clamp with `max(0, ·)`. Validation: 1-32 points, strictly increasing x with |x| ≤ 2, y within the leaf's range, finite d with |d| ≤ 1e5, no coordinate reused along a path, ≤ 4096 spline objects; with these bounds a spline without issues evaluates finite everywhere (amended by SP2b).

### 3.4 Rivers (column stage; exact on the map and LOD)

- **Distance:** `riverDist = |R_z| / max(|∇R_z|, 1e-4)` in blocks, with ±2-block central differences.
- **Width:** `w = 8 + 12·u2`, where u2 comes from a λ 600 noise (5 + 9·u2 until the SP2a fix of 2026-09-30). `valleyWidth = 30 + 45·(1+E)`.
- **Strengths:** the coastal factor `s = smoothstep(−0.12, −0.02, C)` fades only the valley, so the channel reaches the shore with its floor (rivers stay out of the ocean through the land rule below); the altitude factor `s_alt = 1 − smoothstep(120, 170, offset0)` fades the channel into mountain gorges.
- **Valley:** `t = 1 − detExp(−(max(0, riverDist − w/2)/valleyWidth)²)`. Then `valleyOffset = lerp(min(offset0, 64 + 2t), offset0, t)`, and σ and jag are scaled by t (by s·t overall).
- **Channel** (riverDist < w/2): `channelOffset = 63 − (3 + 3·u2)·(1 − (2·riverDist/w)²)`, σ = 0.5, jag = 0.
- **SP2a amendment:** the valley's strength is `s·s_alt`, so valleys fade on high ground; there the channel cuts a dry gorge `gorgeDepth` (12) below offset0 instead of a valley pulled to sea level (SP2a spec §2.4).
- **Final:** outside the channel `offset = lerp(offset0, valleyOffset, s)`; in the channel `offset = min(lerp(offset0, valleyOffset, s), lerp(offset0, channelOffset, s_alt))`, so the channel keeps its floor of 57-60 all the way to the ocean and continues onto shelves shallower than its floor.
- **Land only** (SP2a fix of 2026-09-30): a river, wet or gorge, exists only where `offset0 ≥ 63`. On the sea floor the channel still lowers shallower shelves (a drowned mouth), but the column stays sea and gets its climate biome (SP2a spec §2.4).
- `surfaceWaterLevel = 63` and the River or Frozen River biome apply only where `offset0 ≥ 63`, `riverDist < w/2 + 2` **and** the channel-centre offset ≤ 62, so rivers are guaranteed wet (08 rivers were 94% dry). Where `s_alt ∈ (0,1)` leaves the channel above 62, the column is a dry **gorge**: it keeps its land biome and surfaceWaterLevel stays −∞.

### 3.5 Lakes at elevation (09 basins [keep], improved with a local water level)

**Cells.** Warped Voronoi: cell 320 blocks, warp amplitude 80 at λ 360. A cell is enabled with p = 0.12 (hash) when its centre has C_u > −0.1, offset0 in [66, 200], and no river.

**Level.** `Lw = floor(min over 8 ring samples at 0.55·R of (offset0 + jag·J)) − 1`. This is deterministic per cell.

**Masks.** The basin mask m comes from the F1 distance, with the rim roughened by a λ 48 noise. Depth is `4 + 10·hash`.
- **Inside** (m ≥ 1): `offset = min(offset, Lw − depth·profile(r))`, σ ×0.3, jag = 0.
- **Rim band** (0 < m < 1): `offset = max(offset, Lw + 2 + 3·σ_rim)` blended toward offset0 at the outer edge, with `σ_rim ≤ 0.5`. Containment then holds by construction: the 3σ-clamped noise cannot breach the rim.

**Water.** `surfaceWaterLevel = Lw` inside the mask, and `lakeFloor = Lw − depth`. The default density DAG suppresses caves, and carvers skip voxels, where `lakeMask > 0 and y > lakeFloor − 8`.

### 3.6 Density DAG (D9: typed column stage + data-driven 3D composition)

**Units.** Density is in blocks; a voxel is solid iff f > 0.

**Compiler (`density/compile.ts`, closures, no `new Function`):**
1. Resolve `ref`s and deduplicate by structural hash (CSE).
2. Classify each node:
   - COLUMN: depends only on `col`, `noise2` or `const`. Evaluated once per column on the 5×5 corners (exact on quarts).
   - CELL: inside `interpolated`. Evaluated at 5×49×5 corners and trilinearly interpolated.
   - VOXEL: everything else (`noise` outside interpolation, `beard`).
3. Validate that `interpolated` contains no VOXEL leaves.
4. Emit `cornerFn` and `voxelFn` closures over typed scratch arrays.

A reference point interpreter (`reference.ts`) must equal the compiled closures bit-exactly: only IEEE `+ − × ÷ √`, `floor` and detMath are used, with fixed evaluation order.

**Exact early-outs (`bounds.ts`).** Every node implements interval evaluation:
- `col` → exact min/max over the cell's 4 corner columns (bilinear, so exact);
- `noise` → ±clampSigma × amplitude;
- `y` → the cell's y range;
- `interpolated` → the hull of its corner bounds;
- arithmetic, min/max, clamp and `rangeChoice` → standard interval rules; `rangeChoice` prunes to one branch when its input interval is decisive.

Per 4×8×4 cell:
- if `hi < 0`, the cell is air (or fluid, by the aquifer) with no corner work;
- if `lo > 0` for the terrain tap *and* the cave taps are bounded ≥ 0, the cell is solid;
- otherwise evaluate corners, and VOXEL nodes only in cells whose interpolated bound straddles 0.

Sky costs about 0, and the probe == bulk test (DT2) proves no voxel changes.

**Default expression (the `density.defs` leaf's default since SP3d, shown as formulas; the cave terms as built by SP6a, its spec §1, amended by SP6a; the rock floor as built by SP6b, its spec §5.2, amended by SP6b):**

```
terrain   = tap('terrain', interpolated( ref body ))      body = col.offset + col.jag·J − y + col.sigma·N3·slide(y)   (defs.body)
            J = (1 − |u|)², u = noise2('jag') / clampSigma (λ 28, 2 oct)     N3 = noise('overhang') λ 32, λy 32, 2 oct, persistence 0.65
            slide(y) = 1 on [−40,240], linear to 0 at −64 and 320; + 2·max(0,−56−y) − 2·max(0,y−296)
detail    = noise('detail') λ 10, 1 oct × amp(E) 0.6-1.5            (VOXEL, only in straddling cells)
detailG   = rangeChoice(interpolated(ref body), −1e9, 16, detail, 0)                   (skipped where T ≥ 16)
T         = ref body at a slot's corner, interpolated(ref body) at voxel level        (the depth below the terrain's own surface)
fl(v)     = max(v, −48)       sky(v) = rangeChoice(T, −1e9, −8, 32, v)       ramp = clamp((10 − T)·2, 0, 32)
rough     = (−0.05 − 0.05·Nrm)·(−0.4 + |Nr|)                                            Nr λ 32, Nrm λ 128, 1 oct
cheese    = 4·L² + clamp(Nch + 0.5 − 0.1·Nra, −1, 1) + clamp((12 − T)/24, 0, 0.5)     Nch λxz 96 λy 144, 3 oct, double; L λxz 96 λy 96, 1 oct; Nra 2D λ 1536, 2 oct
pillars   = (2·Np − 1 − rare)·(0.55 + 0.55·thk)³                                       Np λxz 30 λy 400; rare, thk λxz 60 λy 400
spag3D    = rough + clamp(rm·max(|S1|, |S2|) − 0.13 − 0.0115·thk − 0.05·Nrb, −1, 1)  S1, S2 λ 128 at p/rm, rm 0.75, 1, 1.5, 2 by rarity λ 128; thk λ 64; Nrb 2D λ 1024, 2 oct
spag2D    = clamp(max(rm·|S| + 0.083·tm, (|8·Nel + yGrad(−64→8, 320→−40)| + tm)³), −1, 1), tm = −0.95 − 0.35·thk   S λ 128 at p/rm, rm 0.5, 0.75, 1, 2, 3 by rarity λ 128; Nel 2D λ 256, 2 oct; thk λ 64
noodle    = −0.22 − 0.025·thk + 1.5·max(|Ra|, |Rb|) + 4·max(0, −(Nt − 0.1·Nrb − 1))      Nt λ 64, thk λ 64, Ra/Rb λ 18; each noise its own interpolated slot, combined per voxel; the 1 is `caves.noodles.threshold` (the SP6a spec's user's check, R31: about a third of the noodles, each about twice as thick)
entr      = min(Ne·(1/6) + 0.37 + yGrad(−10→0.3, 30→0), rough + clamp(max(|E1|,|E2|) − 0.08, −1, 1))   Ne λ 64, amps [0.5,1.0]; E1, E2 λ 64
E         = tap('entrances', interpolated( fl(16·entr) + cap_e ))                      (entrances NOT depth-ramped)
C, S3, S2 = tap('cheese' | 'spag3d' | 'spag2d', interpolated( sky( fl(16·f) + ramp + cap_f ) ))
P         = tap('pillars', interpolated( 16·pillars ))      keep = rangeChoice(P·(1/16), −1e9, 0.03, −1e6, P)
caves     = max( min(E, C, S3, S2), keep )
N         = tap('noodle', fl(16·noodle) + cap_n)                                       (VOXEL combine)
floorY(x, z) = caves.floor.y + caves.floor.amp·|Nf|                                   Nf = clamp(noise2('floor'), −3, 3), 2D λ 48, 3 oct (the rock floor, SP6b)
cap_f     = G_f·min(1, g_f + g_w + g_i + g_b) + 128·min(1, h_f + h_i)                  G_f 0.4 (entrances), 5.8 (cheese), 0.5 (spaghetti 3D), 0.3 (spaghetti 2D), 0.4 (noodle)
steep     = S_w + S_b      S_w = 128·h_w, S_b = 128·clamp((floorY + 8 − y)/8, 0, 1)    (defs.steep: the wet roof's and the rock floor's steep parts, VOXEL)
final     = max( min( min( tap('precave', T + detailG), caves + steep ), N + steep ), islands ) + beard
```

- **Floors and caps (D2 of the SP6a spec).** Every family is floored at −48 before its caps, so a cap closes it for every leaf value: wherever a corner's h ≥ 1/2 the slot is ≥ −48 + 64 > 0. With s = `caves.limits.bandSpan` 16, a family's depth band `minY` … `maxY` adds g_f = clamp((minY − y)/s, 0, 1) + clamp((y − maxY)/s, 0, 1) (it narrows over s blocks outside the band) and h_f = clamp((minY − s − y)/8, 0, 1) + clamp((y − maxY − s)/8, 0, 1) (it closes over the next 8); the bands are cheese −55 … 320, spaghetti 3D −55 … 320, spaghetti 2D −55 … 215, noodle −55 … 48, entrances −54 … 320. The `minY` values sit at the edge of the rock floor's shadow (SP6b ruling R10, amended by SP6b: raised from −56, −56, −64, −60 and −64, the least move that lets a U2 step act, with no change to the generated world for any band span ≥ 2).
- **The lake roof (D7, D19 of the SP6a spec; D24 of the SP7a spec)** replaces `lakeRoof`: wet′ = clamp(4·col.wetMask, 0, 1), g_w = wet′·clamp((16 + 8 + s − T)/s, 0, 1) in each cap and h_w = wet′·clamp((16 + 8 − T)/8, 0, 1) in S_w, S_w part of `defs.steep` with S_b (amended by SP6b), at voxel level with wet′ read at the position, with 16 = `caves.limits.waterDepth`, the lake roof's depth. Under a lake caves are closed within 20 blocks of the bed, narrow over the 16 below and are fully open from 40, measured from the terrain's own surface there; under the sea and rivers they are as open as anywhere (SP7a: the aquifer floods them, §3.9); every lake position has wet′ = 1 (the `wetCover` scan) (amended by SP7a).
- **The island cap (D8 of the SP6a spec):** g_i = clamp((y − capTop + 8 + s)/s, 0, 1) and h_i = clamp((y − capTop + 8)/8, 0, 1) with capTop = `caves.limits.capTop` 344, which has no effect while s ≤ 16; floating_islands sets 180, so no noise cave air lies at y ≥ 176.
- **The rock floor (D6 of the SP6b spec, its §5.2; amended by SP6b).** floorY(x, z) = `caves.floor.y` −60 + `caves.floor.amp` 7·|Nf|, Nf the z2 of `caves.noises.floor` clamped to [−3, 3] and read once per position, so floorY runs from −60 (the gullies, where Nf crosses 0) to −39 (the mounds' tops). Every family cap's gentle sum gains g_b = clamp((floorY + 8 + s_b − y)/s_b, 0, 1) with s_b = `caves.floor.span` 8, written once as `defs.floorGentle` (the family narrows over the s_b blocks above floorY + 8), and the steep part S_b = 128·clamp((floorY + 8 − y)/8, 0, 1) is added at voxel level to the caves slot and the noodle through `defs.steep` = S_w + S_b (the root's two `ref steep`, which held the wet roof's S_w alone as `defs.wetSteep`). S_b ≥ 64 > 48 at y ≤ floorY + 4, so no noise-family air lies there and none below `caves.floor.y` + 5 (−55); the carvers' σ_b (§3.8) closes them at y ≤ floorY + 8. Wide caves end on rolling rock, never on the bedrock plane.
- **Continuity (§1.3 of the SP6a spec).** The master's five hard switches are continuous: the surface plane by the ramp, the spaghetti rarity bands by a linear blend within ±0.05 of each band edge, the noodle toggle by `+ 4·max(0, −Nt)`, the noodle's y band by its cap and `lakeRoof` by the wet roof. Every switch left acts on corner values inside an `interpolated` slot (`sky`, the noodle's band gate, the floors) or where it cannot change a voxel's sign (`keep`, `detailG`).
- Entrance air appears wherever the entrance tap is below the pre-cave density, even one block below the surface, and the same field continues downward. This replaces 09's `|base|·cs`, which made carving impossible shallower than 15-19 blocks. The entrance arm is Ne·(1/6): Ne is a unit-sd noise, so the arm opens where Ne < −2.22 at the default offset.
- The noodle is a separate `min` combined per voxel from its four slots, which fixes 09's dead `max()`.
- The cheese roof term keeps big caverns about 12 blocks below the surface; entrances, noodles and carvers still breach it.
- `islands` is `−1e6` except in the floating_islands preset (SP3e) (SP3e spec §3).
- `beard` is the structure term (3.13), evaluated per voxel only near pieces.
- `terrain`, `precave` and `islands` are taps, and every cave family is a tap (SP6a: the shared terms, roughness, the ramp, the caps and the wet roof, are not, so the inspector mutes and probes a family, not a shared term). T writes the winning kind per carved voxel into the `cave` channel (SP6a).

**As built by SP3b** (amended by SP3b; the SP3b spec §1-§3 hold the exact rules):
- **Ops.** `const`, `y`, `col`, `noise2`, `noise`, `add`, `mul`, `min`, `max`, `neg`, `abs`, `square`, `clamp`, `slide`, `interpolated`, `rangeChoice`, `tap` and `ref`; caves add their ops on the same base in SP6a. `slide` is `x · s(y)` with s piecewise linear over half-open segments [y_k, y_{k+1}), constant outside the knots.
- **Evaluation order.** Every binary op evaluates a, then b; arithmetic is IEEE double in the written order, never fused or reassociated. `min(a, b)` is `b < a ? b : a` and `max(a, b)` is `b > a ? b : a`, so ties (+0 against −0 included) return a; −0 is a valid density. Trilinear interpolation lerps along x, then z, then y, with `lerp(a, b, t) = a + t·(b − a)`.
- **Placement.** COLUMN nodes depend only on `const`, `col` and `noise2`; CELL nodes are the other nodes inside `interpolated`, VOXEL nodes the other nodes outside it; `y` and `slide` are never COLUMN. CSE is keyed by (structure, inside-`interpolated` flag). The closures are `columnFn` (the COLUMN nodes CELL nodes read, at the 5 × 5 corner columns, reading lattice values exactly), `positionFn` (the COLUMN nodes VOXEL nodes read, at the 16 × 16 block positions: `col` as the bilinear readout, `noise2` at the integer position), `cornerFn` and `voxelFn`. `interpolated` is never nested.
- **Interval rules.** `noise` and `noise2` are ±clampSigma (amplitude is a `mul`); `col` inside `interpolated` takes the hull of the cell's 4 corner columns; a COLUMN value read at voxel level takes the hull of its 16 position values; `slide` takes s at the cell's ends and at each interior knot. Every interval leaving `interpolated`, and every voxel-level COLUMN interval, is widened by `1e-9 · (1 + max(|lo|, |hi|))`. A cell is non-solid when hi < 0 and solid when lo > 0 (SP6a: the cave taps' intervals come from their noises' ±clampSigma, so underground cells need their corners).
- **`col`** reads finite fields only; SP6a's wet roof reads `wetMask` (1 inside a lake mask since SP7a, the lake roof), so no level-field rule is needed (amended by SP6a and SP7a).
- **Noises.** Density noises sample unscaled world block coordinates (`large_biomes`' `scaleMul` stretches climate only) and have `remap: 'none'`. J uses `u = z / clampSigma`. Jag has 2 octaves, because a third at λ 7 would alias on the 4-block corner lattice. The overhang noise was retuned with the user's approval (SP3b spec §8.4) to λ 32, 2 octaves, persistence 0.65 and yScale 1: its octaves at λy 32 and 16 stay ≥ 2 × the 8-block vertical corner step.
- **As built by SP3d:** the expression is the `density.defs` leaf, with `SLIDE`, the floor and ceiling terms and `islands` = −1e6 as data and `1/clampSigma`, `detailAmpLo` and `detailAmpHi − detailAmpLo` as refs; the SP3d spec §1-§2 hold the exact rules.

### 3.7 surfaceEstimate and surfaceWaterLevel (shared by map, LOD, aquifer, structures, spawn and teleport)

SP2a uses the 2D estimate `surfaceEst = offset` (after rivers and lakes). SP3b adds the 3D estimate below as `surfaceEst3` (`gen/column/surfaceEstimate.ts`), used by T5 and by later consumers (aquifers, structures, spawn, teleport). The ColumnSample's `surfaceEst`, which the map, the biome picker and the column stage read, stays the 2D `offset`, so the `surfaceEst` stage version is not bumped (amended by SP3b; the SP3b spec's Decision 2 and §5).

- **surfaceEstimate(x,z)** (`surfaceEst3`): start at ⌊`offset`⌋ (the bilinear ColumnSample value, clamped to [−64, 319]) and step ±8 blocks through the probe of the `terrain` tap (interpolated, without `detail`) until the sign changes, then bisect the 8-block bracket 3 times to one block. No sign change up to 319 returns 319, none down to −64 returns −64. An 8-step scan can cross a gap and return an overhang's underside; T5 measures single-surface positions only (amended by SP3b).
- Caching on the quart lattice comes with its first consumer (structures, SP9: the aquifer reads the 2D `offset` at its cells' grid columns, SP7a); spawn and teleport query one point each and need none (SP4c) (amended by SP3b, which caches nothing, SP4c and SP7a).
- T5 holds `|est − true top|` to median ≤ 1, p90 ≤ 2, p99 ≤ 6.
- **surfaceWaterLevel:** 63 for ocean and river, Lw for lakes, otherwise −∞.
- **Teleport** (SP4c): in flight, the camera at max(surface, surfaceWaterLevel) + 24, at most 400, the yaw and pitch kept, where surface is max(⌊surfaceEst⌋, `surfaceEst3`) whenever the density tree has a `terrain` tap (the default tree included), else ⌊surfaceEst⌋, from one worker query before the terrain exists (the 3D estimate, so the arrival is never inside a jagged peak; the spawn keeps its own rule); in walk mode (SP5a) the feet at that surface + 1, the look direction kept, snapped to `MOTION_BLOCKING` once the column is published; while unloaded, the player hovers.

### 3.8 Carvers (stage T, after density)

**Sources.** Each source chunk (sx, sz) within R = 11 chunks (23 × 23), R derived from the leaves' maxima (SP6a) (the largest R with 16·R < 16 + L_max + r_max: the longest path, 160 steps, and the widest step radius, 9.5), rolls per kind `Xoshiro128(hash2(deriveSeed(seed, 'caves.' + kind), sx, sz))`, its first draw against the kind's chance (SP6a: the `caves.worms`, `caves.undergroundWorms` and `caves.ravines` leaves):
- cave carver (worm): p = 0.15, plus an underground-only carver (underground worm) with p = 0.07, starting at y −56 … 24 and shrinking to nothing over the 16 blocks below y 40 (`caves.undergroundWorms.maxY`), so none reaches above y 40 (SP6a);
- canyon carver (ravine): p = 0.015.

**Paths** are computed once per source and cached in a worker LRU of 1024 entries (`CARVER_CACHE_PATHS`, one per GenContext, cleared on `configure`), as lists of `{x,y,z,rh,rv,floor}` ellipsoids with an AABB (SP6a). Every draw comes from the source's stream in a fixed order (frozen by the golden `sp6a.carver.paths`), every sine and cosine through detSin/detCos.

**Worm caves** (and underground worms, which take every worm leaf but their chance, start range and `maxY`; SP6a):
- start x, z uniform in the source chunk, y uniform in [−56, 180]; yaw 2π·u, pitch (u − 0.5)/4; n = max(1, 112 − ⌊28·u⌋) steps;
- thickness t = 2·u + u; per step i, rh = (1.5 + detSin(π·i/n)·t)·hMul with hMul ∈ [0.7, 1.4], rv likewise with vMul ∈ [0.8, 1.3], so both ends taper to 1.5·mul;
- floor_level in [−1, −0.4]: a worm carves only above it, giving flat floors;
- a room (SP6a): with chance 0.25 a worm starts with an ellipsoid of horizontal radius (1 + 6·u)·hMul and vertical radius that times yScale ∈ [0.1, 0.9] (Minecraft's room);
- a branch at the midpoint with 25% chance (when t > 1): the trunk ends and two branches leave with yaw ± π/2, thickness 0.5 + 0.5·u;
- yaw and pitch drift (Minecraft's: pitch ·= 0.7; yaw += 0.1·yd; pitch += 0.1·pd; yd = 0.75·yd + (u − u)·u·4; pd = 0.9·pd + (u − u)·u·2), the constants leaves under `caves.worms.shape` (SP6a).

**Canyons** (ravines): start y 10-72, yScale 3, vertical rotation ±0.125, trapezoid thickness 0-6 with plateau 2, rh = 1.5 + detSin(π·i/n)·t, width factors f = 1 + u·u redrawn every 3 blocks (width smoothness 3) multiplying the horizontal term by f², length 84-112 (SP6a).

**Carving rules:**
- A voxel is carved when d = ((x + 0.5 − cx)/rh)²·w + ((z + 0.5 − cz)/rh)²·w + ((y + 0.5 − cy)/rv)² < 1 − σ (w the ravine's f², 1 for worms), in that operation order, and for worms above the floor; σ = max(σ_w, σ_i, σ_u, σ_b), each linear in [0, 1] (SP6a; σ_b SP6b).
- The rock floor's shrink (SP6b, its spec §5.2, D6): σ_b = clamp((floorY + 8 + s_b − y)/s_b, 0, 1) with §3.6's floorY (the same noise, `caves.noises.floor`, read once per position) and s_b = `caves.floor.span` 8, so carvers shrink to nothing at y ≤ floorY + 8 (none below `caves.floor.y` + 9, −51) and are full size from floorY + 16; `carvedAt` reads the same floorY (amended by SP6b).
- Only `CARVABLE` blocks; carvers shrink to nothing under lakes and below `caves.limits.capTop` (from y 172 in floating_islands) (SP6a); structure piece boxes (SP9) shrink them the same way; every tagged (cave) non-solid voxel asks the aquifer in T; untagged air takes the position's `surfaceWaterLevel` (SP7a), and at y ≤ 63 a sea source outside a lake's or its rim's corner (the coast's fill, §3.9; SP7f); carving runs before the surface pass, which skins the carved column (SP6a).
- The shrink under lakes (σ_w) reads the position's density top, the lake roof's depths (`caves.limits.waterDepth`, `bandSpan`) and its wet′ (SP6a; under lakes only, SP7a), so the carvers close where the noise caves close; a voxel two sources carve takes the cave kind of the first source in the window's order (`cave` channel, SP6a).
- Carvers cut the surface, which gives guaranteed openings and all ravines: a ravine floor open to the sky gets the biome's top, a cave floor under a ceiling stone or deepslate, never grass.

### 3.9 Aquifers (per non-solid voxel; replaces "everything ≤ sea level is water")

**Cells.** 16×12×16 cells offset (5,1,5), each with a centre jittered by (0-9, 0-8, 0-9) via `hash3(deriveSeed(seed, 'aquifer.cell'), i, j, k)` (`hash4` is a salted 2D hash). Each voxel takes the 4 nearest centres out of the 2×3×2 neighbourhood; the two nearest decide, a tie to the lower cell index (amended by SP7a).

**Cell level** (SP7a, its spec §1.2-§1.4):
- Near the surface: if the centre lies at most `aquifer.surfaceBand` 12 blocks below the 2D `offset` at the cell's un-jittered grid column (16i, 16k), or above it, the level is ⌊`surfaceWaterLevel`⌋ there: 63 under sea or river, Lw under a lake, −∞ (empty) on land (amended by SP7a: the grid column's `offset`, not a 3D estimate, so no column property is read).
- Otherwise it comes from floodedness Nf in [−1,1] (`aquifer.noises.floodedness`), with thresholds (`aquifer.thresholds.*`) interpolated between inland and under-ocean by the ocean factor t = clamp((63 − offset)/8, 0, 1):
  - fully flooded if Nf > 0.8 inland (> −0.3 under ocean): global level 63;
  - partially flooded if Nf > 0.4 (> −0.8): `floor(y/40)·40 + 20 + 3·round(Nspread·10/3)`;
  - otherwise empty (−∞).
- **Lava:** a partially flooded cell whose level ≤ `aquifer.lavaMaxLevel` −10 and `|Nlava| >` `aquifer.lavaThreshold` 0.3 becomes lava, with Nlava sampled once per 64×40×64 block. Any tagged non-solid voxel below `aquifer.lavaLevel` −50 that no cell fills is lava (under SP6b's rock floor the deepest gullies' y −52 and −51; −54 until the SP7a spec's rulings R23) (amended by SP7a).

**Voxels** (SP7a, its spec §1.7, D17, D19): every tagged (cave) non-solid voxel asks the aquifer in T, after the cave-biome step and before the surface pass (which then sees cave water and barrier rock); it takes its nearest centre's fluid at y ≤ that level (a level is the highest fluid y), air above, keeping its tag and nibble. Untagged air (the sky, overhangs, the gap under a floating island) takes water iff y ≤ ⌊`surfaceWaterLevel`⌋ at the position. **The coast's fill** (SP7f, its spec §6.6): an untagged open voxel at y ≤ 63 also takes a sea source, except where the nearest lattice corner has `lakeMask` > 0 (a lake or its rim), which keeps the rule before; one helper serves `aquiferColumn` and `pointRule`, so DT2 stays 0; `waterLevel` does not change, so the spawn, the map and the teleport read the same level and the map draws the filled hollows as land (amended by SP7f). Neither rule reads the column's `top`, so `fluidAt`, `barrierAt` and `terrainSolidAt` are point functions equal to T, and `WORLD_SURFACE_WG` comes from the highest fluid voxel the step tracks per position. `aquifer.enabled` false leaves cave air dry.

**Barriers.** When the two nearest centres have different statuses and `d2 − d1 <` `aquifer.barrierBand` 30, MC's pressure formula plus the barrier noise (`aquifer.noises.barrier`) decides; a positive result places a barrier: the voxel becomes solid, its tag and nibble cleared, its state the surface pass's (stone, deepslate, rule 4's skin or the abyss's strata) (amended by SP7a).

**Abyss.** In the abyss box of §3.10 as SP6b builds it (E′ ≤ `caves.biomes.abyss.eMax` −0.5, C′ > `caves.biomes.abyss.cMin` −0.1 and depth ≥ `caves.biomes.abyss.depthMin` 1.0, on the perturbed fields), aquifer water is disabled in the abyss and becomes barrier rock in a margin around it on every side (the depth margin 0.1 and a lateral margin); lava is not affected. A voxel whose own cave nibble is the abyss takes air for a water status; one in the margin (E′ ≤ eMax + `aquifer.abyssMargin` 0.06, C′ > cMin − 0.06 and depth > depthMin − 0.1, on the unjittered fields) takes barrier rock where a water status would fill it, so aquifer water never touches abyss air; the Abyss generates no water (a spring's stream or a lake's spill that reaches its air falls into it under the settle's ordinary rules, the SP7a spec's rulings R23) and is lit by lava alone (amended by SP6b and SP7a).

**Fast path.** Cell statuses are cached per T job (the 3 × 35 × 3 cells a column's candidates reach), together with each neighbourhood's highest level and whether one of its cells is lava. A tagged voxel more than 4 blocks above that level (beyond the pressure's reach), with no lava cell among them and not below `aquifer.lavaLevel`, is air without a distance computation (amended by SP7a).

**Borders.** T records the sections holding in-column seeds in aux B; D adds the cross-column seeds (3.14; amended by SP7a, the SP7a spec §1.7, §4.2). No voxel is flagged: the proto carries no bit 6. D settles each column over the 5 × 5 columns of protos around it with the edge rule (3.14; SP7f): the aquifer's water reaches a column from two columns out, never from a guess past that window.

**Parameters** (the `aquifer` group, Terrain scope; SP7a): `aquifer.enabled` true; `surfaceBand` 12; `thresholds.{fullInland 0.8, fullOcean −0.3, partialInland 0.4, partialOcean −0.8}`; `lavaMaxLevel` −10; `lavaThreshold` 0.3; `lavaLevel` −50; `barrierBand` 30; `abyssMargin` 0.06; `noises.{floodedness λ 128, spread λ 32, lava λ 2, barrier λ 8}`, 3D, one octave each.

### 3.10 Biomes

**Surface registry (28; volcano added by SP2a, 2026-09-29):**
- oceans: ocean, deep ocean, warm ocean, frozen ocean;
- coast: beach, snowy beach, stony shore;
- rivers: river, frozen river;
- lowlands: plains, meadow, forest, birch forest, dark forest, taiga, snowy taiga, snowy plains, desert, savanna, swamp, jungle, badlands;
- hills and peaks: windswept hills, snowy slopes, stony peaks, jagged peaks, frozen peaks, volcano (hot peaks: T_u ≥ 0.6, PV > 0.7, low E; its cone is a later column-stage term, SP12 by default).

**Cave registry (3; as built by SP6b, the boxes are the `caves.biomes.*` defaults, read on the perturbed fields C′ = C_u + w·Nb_C, E′, H′ and the perturbed depth; amended by SP6b):**
- lush: H′ ≥ 0.4 and depth 0.2-0.9;
- dripstone: C′ ≥ 0.6 and depth 0.2-0.9;
- abyss (D14): E′ ≤ −0.5, C′ > −0.1 and depth ≥ 1.0, so never under oceans.

Where boxes overlap, the largest margin wins (lush H′ − `hMin`, dripstone C′ − `cMin`, abyss min(`eMax` − E′, C′ − `cMin`)), a tie to the lower id; anything else is plain cave (SP6b).

**Boxes** are authored in uniform bands:
- T and H edges −0.6 / −0.2 / 0.2 / 0.6;
- C: deep ocean < −0.55, ocean < −0.1, coast −0.22..−0.04, then near / mid / far inland. Oceans and coast overlap on the shore band, and the height filter below decides between them (SP2a fix of 2026-09-30: before it, 84 % of coast biomes lay under water);
- E in 7 bands;
- PV valleys < −0.6 up to peaks > 0.7;
- sign(W) selects variants.

Two verifier fixes:
- Windswept and peaks boxes **bound T** (no spruce hills in deserts).
- Beach covers the whole coast band **without a PV restriction** (fixes the coastal mismatch).

**Height filter** (SP2a, 2026-09-30). A column whose offset0 is below sea level takes only the ocean-family boxes; any other column takes only the rest. The shoreline itself, not a C threshold, separates sea biomes from coast and land biomes (the shoreline's C depends on E).

**Fitness.** The unweighted sum of squared overshoots, with ties broken by an explicit `priority` field, not registry order; the table has no weights (amended by SP2b).

**Evaluation:**
- Surface biomes per quart from the ColumnSample; per block via a jittered-Voronoi zoom (hash2-jittered quart centres, nearest of 4).
- Cave biomes per block: per-position climate and depth perturbed by two 2D border noises, chosen at a position and height jittered by ±`edgeJitter` blocks per voxel (SP6b, D16); `caveBiomeQ` summarises them per quart (amended by SP6b).

**Tint.** Stage D writes T and H per block column (quart-bilinear) into `tintTH` in aux, which feeds the tint texture. It has its own sampler, which reads only the noises of T and H. The override byte stays 0: no biome has a colour of its own (amended by SP8a, its spec §4.5).

### 3.11 Surface rules (data condition tree compiled to closures; whole-column scan)

**Scan.** One top-down pass per (x,z) over all 384 voxels of the proto. For every voxel it knows:
- `floorDepth` and `ceilDepth` (distance to the top and bottom of its solid run);
- `runIsSkyOpen`, `waterAbove`, `waterHeight`;
- `steep`, `T_eff(y)`, the biome and the cave biome.

**Conditions:** `biome`, `caveBiome{floor | ceiling | here, biomes}` (SP6b), `stoneDepth{floor|ceiling, offset, addSurfaceDepth}`, `water{offset, runTop}`, `yAbove{minY, runTop}`, `verticalGradient{trueAtAndBelow, falseAtAndAbove}` (hash dither), `steep{min}`, `noiseThreshold{noise, min, max}`, `temperatureBelow`, `skyOpen`, `lake`, `not`; the rule kinds are `sequence`, `condition`, `block` and `bandlands` (amended by SP3c, its spec §3.1: `lake` added, the position's nearest quart corner has a finite lake level, since water v0 levels sea and rivers alike at 63; `water` and `yAbove` take `runTop` (test the run's top instead of the voxel) in place of `mult`; `secondaryDepthRange` is deferred to the SP whose default rules first need it, with its own noise leaf; `abovePreliminarySurface` is dropped, SP3b's `surfaceEst3` serving its purpose); `caveBiome` reads the cave biome of the run's floor (the tagged voxel above its top), of its ceiling (the tagged voxel below its bottom, none for a run resting on the bedrock) or the picker's at the voxel, from 1-4 distinct cave biomes (SP6b spec §3.2, D18); `secondaryDepthRange` is deferred to SP8b3 (amended by SP6b), whose cave decoration may need a noisy depth, since no SP6b rule does (amended by SP8b1); `strata` joins the rule kinds (SP6b): `strata{layers, minLen, maxLen, noise, amp}` yields the block of a 192-entry band table built per world seed and node from 1-16 weighted layers of solid states (runs of minLen … min(maxLen, the layer's maxLen) ≤ 8, never two consecutive runs of one layer), shifted per position by round(amp · z / clampSigma) of a 2D surface noise (SP6b spec §3.3, D19).

**Default rules** (first match wins). **Order** (amended by SP3c, its Decision 6, as in MC): rule 1, then rule 3, then rule 4, then rule 2 for every solid voxel still left, then stone; rule 2 moved after rules 3 and 4, so every sky-open skin voxel at y ≤ 7 (the skin of deep ocean floors below y 0 included) keeps its surface block and deepslate replaces the stone below the skin and in runs without sky. In SP3c's default tree (its §4) rule 1 is `root.rules[0]`, rule 3 `root.rules[1]` and rule 2 `root.rules[2]`; SP6b inserted rule 4 at `root.rules[2]`; the deepslate gradient is `root.rules[3]` (amended by SP6b).
1. Bedrock at y −64, dithered over −63..−60.
2. Deepslate where y ≤ 0, dithered over 1..7 (was y < 0 over 0..8; amended by SP3c). This uses absolute y, so strata stay coherent under mountains.
3. Open-sky top run:
   - `surfaceDepth = max(0, ⌊3 + 2.75·depthMul·Ns + 0.25·hash01⌋)`, with `depthMul` the leaf `surface.depthMul` (1) and range [0, SD_MAX], SD_MAX = ⌊3.25 + 2.75·depthMul·clampSigma⌋ (11 at the defaults); the clamp and the multiplier replace `floor(3 + 2.75·Ns + 0.25·hash01)`, which assumed MC's narrower surface noise and went negative on ≈ 13 % of positions (amended by SP3c).
   - Under fluid: sand (warm ocean, beach, lake shallows), gravel (deep or cold), clay patches, dirt (rivers).
   - `steep ≥ surface.cliffSteep` (1.2) and yTop ≥ `surface.cliffMinY` (80) gives stone, or packed ice in frozen peaks (was `steep > 1.2` and y ≥ 90; amended by SP3c).
   - Snowline: `T_eff < surface.snowline` (−0.6) at the top voxel gives a snow_block top (amended by SP3c: the snow rule is its own top-voxel branch, so S3 never depends on the depth noise).
   - Otherwise the biome palette supplies top / under / sandstone ×4, with noise patches (coarse dirt, podzol, gravel, calcite, mud, packed ice; `surface.noises.patch` against `surface.patchThreshold`) and badlands terracotta bands (red_sand top, the bands, red_sandstone ×4).
4. Lower runs use cave-biome floor and ceiling rules (as built by SP6b, its spec §3.4; every `stoneDepth` without the surface depth, the patch thresholds on `surface.noises.cavePatch`): where the picker gives the abyss (`caveBiome{here}`) every voxel takes the abyss's `strata` (abyss_stone, abyss_shale, cracked_abyss_stone and single-line abyss_stone_veined, shifted by `surface.noises.strataOffset`) and its floors abyss_ash two deep on ≈ 80 %; lush floors moss_block two deep with clay patches on ≈ 20 %; dripstone floors and ceilings dripstone_block two deep with bare stone on ≈ 1/6; lush ceilings moss_block on ≈ 70 %; otherwise stone or deepslate (rule 2) (amended by SP6b); under cave water (`not(water{offset 0, runTop true})`: the aquifer's water directly above the run's top) lush floors clay two deep and plain and dripstone floors gravel one deep, two branches after the abyss's and before the lush floor's (`root.rules[2].rules[1]` and `[2]`), the abyss holding no aquifer water and no such branch; a floor under the settle's water (D) keeps its dry skin, since the rules run in T (amended by SP7a, its spec §5, D12). Rule 4 sits after the sky-open rule, so open-sky floors (a ravine) keep the surface palette. **Grass never appears below the open-sky run.**
5. Ice forms in D (freeze_top_layer), after the settle with its contacts (§3.12), on the highest voxel of its column that is not dry air, if it is still source water there and in T's output, and `T_eff < surface.snowline` (−0.6), the snow's own line, so both move together. In the last 0.024 under that line the edge wobbles, by `surface.noises.patch` and a hash of the position, never past the line; and a source stays open where a dry voxel that fluid can enter lies below or beside it, which keeps the streams fed (the SP8b1 spec §4.4). Snow layers go to SP8d (amended by SP8b1).

**As built by SP3c** (amended by SP3c; the SP3c spec §1-§4 hold the exact rules):
- **T stage.** After density and water v0, T computes the per-block surface biome once (a 256-entry buffer that aux A's `surfaceBiome` reuses) and runs `surfacePass` over the column, writing the final state of every solid voxel at y −63 … 319 (air and water untouched; solidity, the heightmaps and water v0 unchanged). The `terrain` stage is version 3 with `params: ['density', 'surface']`; `GENERATOR_VERSION` 5.
- **Scan.** Per position, top-down from 319 to −63 over the column's own solidity and water: the runs (the topmost is the sky-open one; with `islands.enabled`, the highest run whose bottom voxel is below y 181, amended by SP3e), `floorDepth` and `ceilDepth`, per run yTop, `waterAbove` and `waterTop`; `steep` and `T` as bilinear ColumnSample readouts; the surface biome; `lake`; surfaceDepth; `T_eff(y)` per voxel. Surface noises sample unscaled world block coordinates as z2 (remap 'none'); every hash derives from the world seed through `deriveSeed` and `hash2`/`hash3`, the `verticalGradient` dither salted with its bounds. The scan reads nothing outside its column (§3.16).
- **Compiler and reference.** Rules are JSON data (a `kind` discriminator, every field written, no −0), validated with node paths (depth ≤ 32, ≤ 4096 nodes) and compiled to closures over a preallocated scan context; a tree-walking reference evaluator with the same semantics records the rule ids (the node's path from `root`). A general conservative fast path, computed at compile time, writes the constant y bands of solid voxels deeper than `maxSurfaceDepth` below their run's top (or, in a sky-gated tree, in runs without sky) without evaluating rules; fuzzed against full evaluation on random trees.
- **Bands.** `bandlands` reads a 192-entry table of the seven terracottas drawn once per seed (runs of 1-4), shifted by `round(4·z/clampSigma)` ∈ [−4, 4] of `surface.noises.bandOffset`.
- **Parameters** (the `surface` group, scope Terrain): `noises.depth`, `noises.patch`, `noises.bandOffset`, `depthMul`, `snowline`, `lapse`, `lapseBase`, `cliffSteep`, `cliffMinY`, `patchThreshold`; the tree is the `surface.rules` leaf, its four tunables read through refs, and its block states must collide (amended by SP3d) and stop fluid (`FLUID_MODE` block, so not `oak_leaves`; amended by SP8a).

**As built by SP6b** (amended by SP6b; the SP6b spec §1-§3 hold the exact rules):
- **T stage.** After the tag, T's cave-biome step writes each tagged voxel's cave biome into the `cave` byte's high nibble; the scan reads each run's floor and ceiling cave biome from it and the picker's pass for `caveBiome{here}`; the surface pass then runs rule 4 at `root.rules[2]` of both built-in trees. The `terrain` stage is version 5; `GENERATOR_VERSION` 9.
- **Fast path.** Four output-preserving extensions: ceiling-bounded leaves, a floor bound per class (sky-open and the rest), the biome-gated skip of runs whose floor or ceiling biome no leaf names, and the `caveBiome{here}` classification per position (the abyss's rock surely abyss is taken without evaluation); fuzzed against full evaluation over `caveBiome` and `strata` trees and random cave-biome settings. The rules column cost prices the nodes under `caveBiome{here}` at a whole column; `RULES_COLUMN_COST_MAX` stays 64 × SP6a's default rules.
- **Parameters:** `surface.noises.cavePatch` (λ 12) and `surface.noises.strataOffset` (λ 128), 2 octaves each, after `noises.bandOffset`; rule 4's thresholds, blocks and strata layers are data in `surface.rules`.

**As built by SP7a** (amended by SP7a; the SP7a spec §1 and §5 hold the exact rules):
- **T stage.** After the cave-biome step, T's aquifer step gives every tagged non-solid voxel the aquifer's water, lava or air (barriers as rock); the scan's `waterAbove` and `waterTop` read that water, and the surface pass runs rule 4 with its under-water branches in both built-in trees (floating_islands inherits `root.rules[2]`). The `terrain` stage is version 8 with `params: ['density', 'surface', 'caves', 'aquifer', 'springs', 'ores', 'lavaLakes']`; `GENERATOR_VERSION` 12. SP7a built terrain 6 and `GENERATOR_VERSION` 10; SP7f's one push raised them to 7 and 11, with the `decorate` stage 2 → 3 (its spec §6.7; amended by SP7f), and SP8b1's to 8 and 12, with `decorate` 3 → 4 (its spec §4.11). The last two groups are SP8b1's (its spec §4.9; amended by SP8b1).
- **Fast path.** A water-gated class: a floor-bounded leaf whose path holds a `water` under an odd number of `not`s (it holds only in a run with water directly above its top) has its own bound and cave-biome set, counted only in a run with `waterAbove`, so a dry cave run takes its band state without evaluation as before (SP6b's biome-gated skip kept); fuzzed against full evaluation over trees with `water` gates and flooded cave runs. The rules column cost prices the branches as floor-bounded nodes (the default tree 223 nodes, 3,733,504); `RULES_COLUMN_COST_MAX` unchanged.
- **Saved worlds.** Schema 6's migration maps the GV9 built-in surface trees to today's, so a world saved before SP7a gets the branches; an edited tree is kept (SP7a D34).

### 3.12 Decorate stage (pull model; ores, vegetation, cave decoration, structure stamping)

**Placed feature** = `{kind, config, placement: Modifier[]}`, all preset data. Modifiers:
- counts: `count`, `noiseBasedCount{ratio, factor, offset}`, `rarity{chance}`;
- positions: `inSquare`, `jitteredGrid{cell, minSpacing}`, `heightRange{uniform|triangle|trapezoid}`, `heightmap{WORLD_SURFACE_WG|OCEAN_FLOOR_WG}`, `environmentScan{dir, target, maxSteps}`;
- density: `noiseDensity{noise, lo, hi, gamma}`;
- filters: `biome`, `surfaceWaterDepth{max}`, `blockPredicate`, `survives`.

**Steps:** raw_generation, local_modifications, underground_structures, surface_structures, underground_decoration, vegetal_decoration, top_layer_modification. T places the rest after its surface pass, in this order: fluid_springs (SP7a), underground_ores, lakes (lava lakes, on the surface only) (amended by SP8b1).

**Pull model.** `decorate(K)` receives the 3×3 **proto** (read-only) and the diff of K (SP4a: the skeleton shares the proto into the final set and writes the four final heightmaps; `tintTH` is written by D since SP8a, with its own sampler). For every source chunk S in the 3×3, every step and every feature of the biomes present in S, it computes placements with `rng = xoshiro(hash(seed, S.cx, S.cz, step·1000 + featureIdx))`.

Consistency rules, asserted in dev and proven by DT1:
1. Whole-feature decisions (place or not, height, crown, species) read only S's own proto (heightmaps, blocks, biome) and pure functions (structure pieces, column stage). Every receiver sees the same S.
2. Per-voxel decisions (replace-if-air) read the target voxel and its 1-voxel halo from the proto of K's 3×3.
3. Writes go only to K's scratch column, by the rule `write if prio(new) > prio(cur)` with `prio = step<<24 | featurePriority<<16 | (hash(S, featureIdx, placementIdx) & 0xFFFF)`. Structure blocks beat features within their step, and logs beat leaves.
4. Feature reach is at most 16 blocks outside S.

The result is order-independent and identical in every receiving column. Canopies are never cut, and trees stand on S's real `WORLD_SURFACE_WG` heightmap, so they never float or get buried.

**Trees:**
- Jittered grid with cell 4 and jitter within `1 − minSpacing/cell`.
- Acceptance `p = biomeDensity·(s·√s)` with `s = 0.25 + 0.75·detSmoothstep(−0.5, 0.7, Nforest)` (no `**`) and Nforest at λ 160, which creates groves and clearings. Declared densities are true probabilities.
- Species per biome: oak, fancy oak, birch, spruce, pine, acacia, jungle, dark oak (2×2), swamp oak with vines.
- Shape parameters come from `hash4(seed, species, x, z)`.
- Ground check: the top block is grass, dirt, podzol or snowy grass; water depth is 0; the tree AABB does not intersect any structure piece.

**Plants:**
- Patches of 32 tries within radius 7: flowers, tall grass, ferns.
- Per-surface chances: cactus, sugar cane, lily pad, seagrass, kelp, boulders, mushrooms, dead bush.
- The whole 16×16 is covered, including borders.

**Cave decoration:**
- glow lichen (emits 7), placed by 3D hashing on walls and ceilings (this replaces 09's glowstone columns);
- lush: cave vines with glow berries (emit 14), moss carpet;
- dripstone: pointed dripstone 1-4 long;
- abyss: dark crystal clusters (`abyssCrystal`, emit 2-3, faint violet), hanging dead roots, fossils embedded in walls, and the exclusive abyss mineral (an ore feature restricted to the abyss cave biome). The abyss surface-palette blocks are abyss_stone, abyss_stone_veined, cracked_abyss_stone, abyss_shale and abyss_ash (SP6b); the decoration blocks (crystals, dead roots, fossils, the exclusive mineral) in the SP8b3 spec (amended by SP8b1);
- springs (water in mountain faces, island edges, lava in the abyss) are placed by T (SP7a, the SP7a spec §3) and reach settle as proto sources (amended by SP7a); the lava lakes too are placed by T: small, on the surface of dry or rocky land (desert, savanna, badlands, windswept hills, stony peaks), at most one a chunk and each wholly inside its chunk, in a rim and bed of rock (the SP8b1 spec §4.7) (amended by SP8b1).

**Ores** (placed by T, after the springs and before the lava lakes; the SP8b1 spec §4.1, §4.2). Each vein replaces only solid stone and deepslate, and the rock replaced picks the variant, not y; no vein is cut where it meets air. Ruby is the red mineral. The abyss's rock holds none, until SP8b3's own mineral (amended by SP8b1):

| ore | veins tried a chunk | mean blocks a vein | height (triangle) |
|---|---|---|---|
| coal | 14 | 14 | 0..160 |
| iron | 10 | 8 | −40..56 |
| iron (upper) | 34 | 8 | 64..288 |
| copper | 9 | 10 | −8..88 |
| gold | 7 | 7 | −64..0 |
| lapis | 5 | 6 | −32..0 |
| diamond | 12 | 5 | −112..0, cut by the bedrock |
| ruby | 2, and 6 more under desert, savanna, badlands and volcano | 4 | 4..36 |

**Order inside D:**
1. Nothing in D produces fluid: T places the springs (SP7a) and the lava lakes (amended by SP8b1).
2. Settle (3.14) in rounds with the contacts: a lava source with water beside or above it becomes obsidian, other such lava cobblestone, and water right below lava that did not turn stone; the window settles again round the new rock until nothing touches (the SP8b1 spec §4.8) (amended by SP8b1).
3. Run all other steps, the tint first (its temperature is kept for step 4) (amended by SP8b1).
4. top_layer_modification: freeze_top_layer (§3.11, rule 5) over the settled output; then the generated-fluid and generated-block layers are marked and the reveal table is written (SP7b's step 2b) (amended by SP8b1).
5. Overlay K's diff (absolute states).
6. Write the final heightmaps.

SP7a: step 2 settle; step 5 overlays on settled output (a section the settle changed is rebuilt from its settled fluid, which the generated-fluid layer keeps as the column's generated value; step 6 reads the final blocks and fluid, so WORLD_SURFACE and MOTION_BLOCKING count the waterfalls; amended by SP7a, the SP7a spec §4.2).

### 3.13 Structures (random_spread sets, jigsaw-lite, beardifier)

**Placement.** `region = floor(chunk/spacing)`, `rng = hash(seed, rx, rz, salt)`, and an offset in `[0, spacing − separation)` (linear) or the mean of two draws (triangular). A start is checked against biome, frequency, exclusion zones and `prelim slope ≤ 6` over its footprint.

| set | spacing / separation | biomes | pieces |
|---|---|---|---|
| village | 34 / 8 | plains, meadow, savanna, desert, taiga, snowy plains (4 palettes: plains/meadow, savanna, desert, taiga/snowy plains) | depth ≤ 6, radius ≤ 80: plaza or well, streets (terrain-matching), houses S/M/L, farm, lamp, tower, terminators |
| ruins | 24 / 6 | land except peaks | 2-5 pieces, `bury` 1-4 |
| desert temple | 32 / 8 | desert | 4 pieces, `beard_box` |
| jungle temple | 32 / 8 | jungle | 3 pieces, `beard_box` |
| igloo | 32 / 8 | snowy biomes | 1 piece, `beard_thin` |

**Templates** are TS builders that produce `PieceTemplate{size, palette, blocks: Uint16Array /* block states */, connectors[{pos, facing, pool, target}], projection:'rigid'|'terrain_matching', adaptation, weight}`. Pools are JSON. Pieces use stairs, slabs, doors, fences, panes, lanterns and torches (D12); rotating or mirroring a piece applies `rotateState`/`mirrorState` to every block, so orientations stay correct.

**Assembly.** A BFS over connectors: each tries up to 8 weighted candidates × 4 rotations from the piece RNG. A candidate is accepted if its AABB overlaps no placed piece and stays within depth and radius. Rigid piece y is `surfaceEst` at the piece centre, a pure column function, so every column computes the same layout. Starts are cached per worker (LRU 256 regions).

**Beardifier (a VOXEL `beard` leaf):** `+12·clamp(1 − sdfFoundation/8, 0, 1) − 12·clamp(1 − sdfClear/6, 0, 1)` summed over pieces within 12 blocks. It is evaluated only in columns overlapping an inflated piece AABB. `bury` sinks the piece.

**Stamping** happens in D, step surface_structures, clipped to K. Terrain-matching streets replace K's own top block.

Map markers come from the same start function. Structure starts never lie below `surfaceEst − 4`, so no structures spawn in caves.

### 3.14 Gen-time fluid settle (inside D; exact and neighbour-consistent)

**Input:** the 5 × 5 proto fluid (the 3×3 before SP7f; `SETTLE_RADIUS` 2, its spec §6.2) (T places the springs and the lava lakes, which reach settle as proto sources; SP7a, SP8b1). Since SP8b1 the window settles in rounds with the contacts: water and lava that touch in the protos are rock from the start, whatever touches after a round turns to rock, and the window settles again until nothing touches (§3.12, step 2; the SP8b1 spec §4.8) (amended by SP8b1).

**Rules** (shared `fluidRules.ts`):
- falling is unlimited;
- horizontal spread adds 1 level per block for water (levels 0-7) and 2 for lava (levels 0, 2, 4, 6) (amended by SP7a);
- flow goes toward the nearest drop within 4 (water) or 2 (lava), the search skipping the fluid's own proto sources (amended by SP7a);
- a new source forms for water only, on a passable dry side between ≥ 2 horizontal proto water sources, over a solid block or a proto water source; lava forms no source (amended by SP7a).

**Exactness** (amended by SP7a; the SP7a spec §4.1, D22; amended by SP7f, its spec §6.1-§6.3). Every fluid-deciding read is the proto's, never another front's result. **No distance limit** (SP7f): a voxel's level comes from the best offer of its feeders alone; the level restarts at a fall and runs out after 7 blocks (lava 3), so no front stops at a distance (SP7a's caps 12 / 14, and the 16 built from them with the search, are gone). **The window** (SP7f): D settles K from the **5 × 5** columns of protos around it (`SETTLE_RADIUS` 2; light and mesh keep their 3×3), and follows no stream outside it. **The edge rule** (SP7f, its spec §6.3: never guess): a voxel outside the window matters only when it is nearer than the nearest drop found (in step 2 as near counts too), or no drop was found; the settle (1) runs offering only the sides that every possible content of the unknown voxels would give, (2) runs on with every uncertain offer allowed and, if that cannot change K, keeps the result of (1), (3) otherwise settles again, reading the unknown voxels from T's point functions; a stop request is honoured in every step. Offers only add water, so K can miss water a whole-region settle has (the seams, `C7.seamColumns`, `seamVoxels` and `seamFronts`), never hold more (`C7.extraVoxels` 0); each column reads only terrain, so the result does not depend on the order of generation. The rules are monotone, so the settled world is their least fixed point from the proto, whatever the processing order. Every non-AIR state's `FLUID_MODE` is read from the table (`block` stops fluid, `hold` takes the byte, `displace` becomes AIR plus fluid). Water and lava settle as two fixed points, each treating the other type's proto fluid as `block`, merged per voxel with lava winning (a contact, kept `unsettled` for SP7e's reactions; since SP8b1 D turns each to rock and settles again, §3.12, amended by SP8b1). A water front enters abyss air as any other (no abyss stop; the SP7a spec's rulings R23).

**Seeds** (SP7a): T records the sections holding in-column seeds in aux B (`seedSections`; a fluid voxel whose voxel below, or a horizontal neighbour inside the column, is passable with no fluid); D rescans those sections and adds the cross-column seeds of the 12 boundaries between the 3×3's columns (the 40 between the 5 × 5's since SP7f, the far-seed skip gone; amended by SP7f). D writes the sections whose fluid changed copy-on-write (`replaceFluid`) and keeps them as the generated-fluid layer. The settle runs in two phases (spring seeds withheld, then added; the same fixed point), and D's step 2b records each spring-flow voxel's arrival hop (SP7b).

**Truncation.** A front that reaches the cap keeps `unsettled = 1`. The runtime sim does not tick it until a user-caused block update touches it (D18). A2 bounds the share of unsettled voxels. SP7f: no front reaches a cap any more, so bit 6 of a generated byte means only "water meets lava here" (its spec §6.1; the sim's second meaning, §4.11) (amended by SP7f).

**Budget:** 20k voxel visits per job as a target, with the visits recorded on the D bench row; never a visit cap, which would make the result depend on the window (amended by SP7a).

### 3.15 Extreme presets (data only: splines + climate params + DAG terms; SP3e adds the island cluster mask, water v0's island rule and the sky-open run under islands as code)

The built-in presets are the `PROFILES` entries of `core/params/profiles.ts` (SP1): overlays over the defaults, each hidden in the UI until its `readyFrom` sub-project. The amplified, archipelago and floating_islands rows are drafted in SP3e and finalised in SP12 (amended by SP3d).

| preset | changes |
|---|---|
| default | as above |
| large_biomes | `climate.scaleMul = 4` |
| amplified | `offset' = offset + 0.9·(1 − lakeMask)·max(0, offset − 64)` (`64 + 1.9·(offset − 64)` where offset > 64 outside lakes, the identity below; a lake basin keeps its offset, so it holds water at its level); σ ×2.2 (2.2 − 1.2·lakeMask: the default's σ in a lake basin); jag ×1.6; slide 300-314; ceiling `−3·max(0, y − 270)`; all in `density.defs` (SP3e) |
| archipelago | C λ 840 (×0.35); the φ remap of the SP3e spec §1.3 (shift 0.42: the shore at C_u 0.26-0.32, every C_u < 0.2 ocean, ≈ 63-65 % ocean) on the offset, sigma and jag splines, the coast fade 0.3-0.4, `lakes.minC` 0.32 and the biome boxes' C bounds; near-inland (C 0.47) is the highest C knot, so only the coast and near-inland E splines are used (SP3e) |
| floating_islands | `islands = 20·(NI − 0.9 − 3·q + 4·(m − 1))`, q = ((y − 230)/40)², NI λxz 72 λy 36 over 2 octaves, inside `interpolated` with the gates m ≥ 0.25 and the corners y 192-264 (island voxels in y 193-263); `m = smoothstep(0.55, 0.8, u(λ 700))` clusters islands, u the climate-style uniform at block coordinates (`islands.enabled`); its own surface-rule branch (grass tops, dirt, stone undersides) on every island run, the ground under an island keeping its palette (the sky-open run is the highest run reaching below y 181); water v0 filling the sea under island runs (bottom ≥ 181) (SP3e) |
| cave_heavy | cheese offset 0.5 → 0.30 (the SP6b tuning's, the user's: no value of 0.43, 0.38, 0.33 and 0.30 reached the SP6b spec §6.2's 12 % C1 on the quick tier, 10.3 % at 0.30), entrance offset 0.37 → 0.30, noodle band widened to y ≤ 96 (48 → 96), worm, underground-worm and ravine chance ×1.5 (0.15 → 0.225, 0.07 → 0.105, 0.015 → 0.0225); ready from SP6b; finalised in SP12 (amended by SP6b) |

### 3.16 Cross-column consistency contract

| kind | decided from | reads | writes | why every column agrees |
|---|---|---|---|---|
| density, noise caves, beardifier, islands | world-space pure functions on a world-aligned 4×8×4 lattice | nothing | own proto | shared corners are identical; bounds are exact |
| carvers | source RNG + path (detMath) | nothing | own proto | paths are pure functions of the source |
| aquifer | cell hashes + noise + surfaceEst | nothing | own proto | pure |
| surface rules | own column (whole 384) + column stage | own proto | own proto | column-global depth; steep from the halo |
| features (the ores are T's since SP8b1: §3.12) | source-chunk RNG + S's proto (rule 1) | 3×3 proto (rule 2) | own final | priority writes are order-independent |
| structures | region RNG + surfaceEst | pure | own final (stamp) + beard in T | layout is a pure function |
| settle | 5 × 5 proto (with springs) | 5 × 5 proto, and T's point functions past it (the edge rule) | own final + the generated-fluid layer | every fluid-deciding read from the proto or T's point functions, both pure; no stream followed outside the 5 × 5 (amended by SP7a, SP7f) |
| light | 3×3 final | neighbours at ≥ Decorated (immutable until Published) | own light | light reach ≤ 14 < 15-block padding |
| runtime (edits, fluids, relight) | sim worker, the single writer of Published columns | SAB | SAB + diffs | versions discard stale job results |

### 3.17 Determinism rules

- `gen/` uses float64 only, with no `Math.fround`.
- Arithmetic is limited to what ECMA-262 specifies exactly: `+ − × ÷` (roundTiesToEven per operation, so no FMA contraction), correctly rounded `Math.sqrt`, and the exact `Math` allowlist; `**` and `Math.pow` are implementation-approximated and banned. Transcendentals come only from detMath. Formulas keep their written operation order; a reciprocal multiply is not a substitute for a division unless the formula says so.
- Coefficient literals in detMath and any polynomial kernel are shortest round-trip decimals (≤ 17 significant digits), with their bit patterns pinned by tests.
- There is no iteration over Map or Set in any output path, and plain-object keys in generator output paths are iterated only after sorting; iteration is always over sorted arrays.
- NaN: generator outputs are NaN-free (asserted by DT1/DT2 and the SP1 unit tests); every golden hasher reads Float64 values little-endian and writes any NaN as `0x7FF8000000000000`, because x86 and ARM produce different NaN bits.
- `core/` and `gen/` never call `Intl`, `localeCompare`, `toLocale*`, `String.prototype.normalize`, `TextEncoder` or `TextDecoder`; hashing uses a hand-written UTF-8 encoder (arch-tested).
- Every validated parameter number is normalised with `q15(x) = x === 0 ? 0 : Number(x.toPrecision(15))` (unique printed form, −0 → +0); canonical JSON is RFC 8785 and throws on NaN, ±Infinity and −0.
- Caches are pure memoisation of pure functions.

Proof suite (DT1/DT2):
- shuffled vs spiral order, 1 vs 4 `worker_threads`, cold vs warm cache, two runs, and goldens;
- compiled vs reference bit-exact; probe == bulk; batch == point;
- a browser self-test page (`?selftest=1`), built in SP2a and extended by every later SP with its stage, that recomputes golden hashes (column stage and map tiles from SP2a, proto regions from SP3a, …) in a real module worker, run at every SP exit from SP2a on.

## 4. Engine

### 4.1 Thread topology and ownership

```
Main thread: render (three), input/physics/raycast (reads SAB), Coordinator (state machine + heap), upload budget, UI, sound (WebAudio)
  │ SAB: growable slab pools, slot refcounts, column table, free stacks, epoch cells
  ├─ Task pool: N = clamp(hardwareConcurrency − 2, 2, 6) module workers, each with GenContext + LRUs
  │    jobs: T, D, L, MESH, MESH_COLUMN, LOD_TILE, MAP_TILE, SLICE, METRIC, TEXTURES, AUDIO_SYNTH (music alone, SP8c3; amended by SP8c1)   (message = {jobId, kind, cx, cz, epoch, versions, diff?})
  ├─ Sounds worker (1): the effects and the ambience, one sound at a time; places made on arrival; asleep in between (§4.18) (amended by SP8c1)
  └─ Sim worker (1): edits, runtime fluid ticks (20 TPS), incremental relight, DiffStore + IndexedDB (single writer of Published columns)
```

**Configuration.** Params and seed are sent once per epoch (`configure`), and every worker builds its GenContext from them. Jobs carry about 200 B.

**Single-writer ownership:**
- A column with status < Published belongs to the one T, D or L job currently processing it; stages run strictly in sequence.
- A Published column belongs to the sim worker.
- Mesh jobs and the main thread only read (SP4b: the main thread frees unloaded columns and protos, at zero reader pins; `T(protoOnly)` rewrites only the proto descriptors and alive bit of a Decorated or Published column, never its final set; the sim worker's ownership, SP5a, is of the final set; SP4c's Apply frees a stale column at zero pins and regenerates it from T, rewriting no Published final set, so the sim worker (SP5a) stays its first writer).

**Optimistic concurrency.** Every job records the `blockVersion` and `lightVersion` of the 3×3 it read. The coordinator discards and requeues any result whose versions changed. Every section also carries a monotonically increasing `meshSeq` (SP4b: per column, since one MESH_COLUMN job covers a column's sections; a result of an older seq is dropped), and older mesh results are dropped. The only lock is the slab allocator (the coordinator's reader pins are main-thread counters, not locks; SP4b).

### 4.2 Column state machine, rings and proto retention

**States:** `Absent → Proto(T) → Decorated(D) → Published(L) → sections meshed`.
- D becomes eligible when all 5 × 5 are at ≥ Proto (its settle's window, `SETTLE_RADIUS` 2; the 3×3 before SP7f; amended by SP7f).
- L becomes eligible when all 3×3 are at ≥ Decorated.
- A column is meshed (one `MESH_COLUMN` job covering every section that has, or borders, geometry) when its 3×3 are Published.
- **Atomic column reveal.** A column never becomes visible section by section. Its section meshes are uploaded hidden (`setVisibleAt(false)`) and are shown together in one frame once every non-empty section of that column is uploaded; the LOD fill-mask texel flips in the same frame. Streaming therefore grows in horizontal rings of complete columns, never bottom-up or top-down, so the underground is never revealed before the surface that covers it. After the reveal, cave culling (§4.15) keeps unreachable underground sections undrawn.
- **Re-generation swaps atomically too.** On Apply, a column's new-epoch meshes are staged hidden while the old ones stay visible; when the new set is complete, old instances are hidden and deleted and new ones shown in the same frame (SP4c: the column's voxels are freed and regenerated while its old meshes stay shown; a column whose epoch, the interned genKey of its T's draft, equals the applied one is kept). Edit and fluid remeshes of individual sections replace already visible geometry and are exempt.

**Proto retention.** A proto set stays alive while the column lies in the ring RD+2..RD+4 (RD+2..RD+3 before SP7f's 5 × 5 settle; amended by SP7f), or while any neighbour within the D radius is below Decorated. In tuning mode it stays alive for every loaded column. Otherwise it is freed by dropping refcounts on its slots. If a proto is ever missing when needed (after a big teleport, say), a `T(protoOnly)` job regenerates it; T is pure, so this is safe (SP4b builds the rule and `T(protoOnly)`; the page keeps every proto for good, because a freed proto saves nothing while the final set shares its slots; the decorate-scope Apply, which runs D again over them, is SP8b2's) (amended by SP8b1).

**Unload.** Voxels are freed beyond RD+6 (RD+5 before SP7f's 5 × 5 settle; amended by SP7f), meshes beyond RD+1 (SP4b: at most 16 column frees and 64 columns hidden for mesh removal per frame, their rows released under the upload budget, a column freed only when no in-flight job reads it) (SP4c: a region left with no column is disposed at once, outside the row cap and the structural slot). The column's diff stays in the sim worker's DiffStore.

### 4.3 Scheduling

**Needed sets** come from integer rings `dist² ≤ (R + 0.5)²`. They are recomputed only on a column crossing or an RD change, using the precomputed spiral offsets and zero allocations. The mesh set is the integer disc `dist² ≤ (RD + 0.5)²`; the L, D and T sets are each the previous set grown by the 3 × 3 (T by the settle's 5 × 5 since SP7f), so every job's prerequisites lie in the previous stage's set (discs at RD + 1 … RD + 3 would miss some of them) (amended by SP4a, SP7f).

**Priority** (lower runs first): `score = d_h − 3·max(0, cos θ)·[d_h > 2] − stageBonus`.
- stageBonus: MESH 1.5, L 1.0, D 0.5, T 0.
- Edit remeshes get −1000.
- Four heaps, one per stage, rebuilt in O(n) (n ≤ 5k) on a crossing, an RD change or a turn > 30° (SP4b).

**Caps:**
- In flight per type: T ≤ N−1, MESH ≤ N (SP6a: while the world regenerates after an Apply and no MESH job waits, T, D and L may take the idle MESH slot: T ≤ N and T + D + L ≤ min(N, the throttle's cap + 1); a waiting MESH takes the next slot that frees).
- LOD, MAP, SLICE and METRIC ≤ 1 while any T is pending within RD (SP4c: while the 3D is visible; while the map covers the 3D, map jobs go first and the world streams on the workers left; points, landing and probes go first and are not capped; the pool keeps world jobs in a FIFO lane and the rest in a heap) (SP6a: while the 3D is visible and the world regenerates inside RD after an Apply, the non-interactive aux jobs wait until the refill is done; the map's tiles resume after it). SP8c3's `AUDIO_SYNTH` jobs obey this cap too, for music alone: the effects and the ambience have a worker of their own (amended by SP8c1).

**Adaptive throttle (`engine/throttle.ts`).** If frame p95 over 60 frames exceeds max(16.7 ms, the display interval + 0.5 ms) while generation is in flight, the generation cap (on the T, D and L jobs in flight, in [1, max(1, N − 1)] (SP4b)) drops by 1 (minimum 1). After 120 frames under max(13 ms, the display interval + 0.5 ms) it rises by 1. The thresholds follow the display, so a display below 60 Hz does not read as permanently slow and a 60 Hz display can raise the cap again after a drop; at 144-240 Hz they are 16.7 and 13 ms (the user's decision of 2026-10-24, SP4b).

**Cancellation.**
- Queued jobs that leave the needed set are dropped (SP4b: from the coordinator's heaps and the pool's queue; in-flight jobs finish and are judged at intake).
- In-flight jobs check their epoch cell between phases and abort. SP2b implements the epoch cell as one pool-wide `SharedArrayBuffer` cell for map, spawn and stats jobs (a stopped job replies `ABORTED`); SP4b widens it to per-scope cells (amended by SP2b).
- Stale results are discarded.

**Uploads** are capped at 2 ms and 32 section-meshes per frame (Medium) (SP4b: at most one structural operation per frame while flying: a region's batch or arena created, grown, optimised or compacted; a region with rows written in a frame is drawn unculled in it, so three uploads them under that frame's cap) (SP4c: at most half the row cap on releases while an upload waits) (SP6a: RegionBatch's idle shrink is one more structural operation, at most one batch per pump, §4.5). They are served from a distance-ordered ready queue of whole columns; a column's uploads may span several frames, but its reveal happens in one (§4.2).

**HUD counts** come straight from heap and in-flight maps, so nothing is double-counted.

### 4.4 Meshing and vertex format

**Input.** The job copies an 18³ padded view of blocks, light and fluid from the SAB (about 20 µs). Below the world counts as opaque; above it counts as air with sky 15. Neighbours are always real data, so there are zero seam faces and AO and light are correct at borders. A section is trivial, and skipped, when it and its six face neighbours are all uniform air without fluid (connectivity all 15 bits) or all uniform opaque full cubes (connectivity 0) (SP4a).

**Face visibility.** A neighbour *occludes* a face when it is PASS opaque and its `FULL_FACES` has the facing bit (all six for cubes):
- opaque faces are emitted only against a neighbour that does not occlude them — a partial shape never hides a neighbour's face;
- cutout faces against a neighbour that does not occlude them and is a different block; between two leaf blocks one face is drawn, the one that looks to +x, +y or +z (opaque leaves at Low draw none); a leaf block keeps its whole faces towards water, at any level; glass and ice drop theirs towards a leaf (amended by SP8a, its spec §4.6);
- translucent faces against a non-same-fluid neighbour that does not occlude them, except towards ice, which is drawn opaque until SP8d: it draws the face between, and of the fluid's faces there only a lowered top stays, unless a leaf holds the fluid (water or lava; amended by SP8b1, its spec §4.4);
- a fluid's up face (water's and lava's) whose top is lowered (below the voxel's top at any corner: a source at 8/9, a flowing level; the fluid mesh below) is drawn under an occluder too unless it is a source, which is drawn full (ceiling-full, SP7b), since it never reaches the plane it shares with the block above; a top drawn full (falling) is culled by an occluder as any face; such a lowered top takes its smooth light in its own voxel's plane, since the occluder holds none (amended by SP7a, its spec §6.2; rulings R27 item 3).

In AO, smooth light and connectivity15, "opaque" means PASS opaque with `FULL_FACES` = 63 (`hasOpaque` stays "contains any PASS-opaque state"); slabs, stairs, doors, fences and other partial states count as open.

**Greedy meshing.** Per axis slice with a 16×16 mask of two u32 keys: `(layer, tint, face, ao×4, pass)` (amended by SP8a) and `(sky×4, block×4)`. Quads per visible face with AO on / off: 0.56 / 0.28 were measured on world-imaginer 09's nearly flat terrain; SP3b's density terrain measures 0.70-0.79 / 0.44-0.50 (SP4a Task 18): the geometry alone (keys (layer, face), exact minimum partition) gives 0.42-0.49 and per-corner AO adds ≈ 0.26; the greedy is within 0.7 % of the exact optimum for its keys; R2 is re-baselined at SP6a (caves) and SP8b1 (content; the leaves come with SP8b2) (amended by SP4a) (amended by SP8b1).
- AO uses 09's 3-sample table [1, .8, .6, .45] with the diagonal flip.
- Smooth light (MC "Maximum"): average the 4 air-side voxels per vertex, skipping the corner when both edges are opaque (SP4a: the samples are the face voxel and the non-opaque edge and corner voxels; per channel `v = ⌊(2·sum + n) / (2n)⌋` over the n ≥ 1 samples, rounding half up with integers only, so every engine agrees).
- With AO and smooth light off (Low preset), the key is block-only, giving the "off" ratio above.

**Cross sprites** are 2 quads with a hashed ±0.25 xz offset.

**Box-model shapes** (`mesh/shapes.ts`, D12): each state's `SHAPE_BOXES` entry is a list of axis-aligned boxes; connection-derived variants (fence/pane arms, stair corners) are selected from the 6 neighbours at mesh time. Box faces carry no UVs: like cubes, they sample the position projected onto the face plane (UV-lock) from the layers of tile `FACE_TEX[state*6+face]`, so each shape's textures are painted (and resource-pack images remapped at load) at the texels its box faces project onto. Faces are culled against a neighbour only where the neighbour occludes them (above); a box face on the voxel boundary is also culled when the neighbour is the same model with the same `half`/`slabType` and a coplanar face covers it (slab–slab, stair–stair sides), and R1's brute-force reference applies the same rule (any other hidden shape face is allowed and excluded from R1). Shape quads are never merged greedily; AO uses the cube rule on the box's outer faces and 1.0 inside.

**Shape grid.** Box coordinates are multiples of 1/8 block (1/16 would overflow the Uint8 position, and 2 spare bits cannot hold a 3-axis offset). Quantisation rule: centred thin parts (torch, pane, fence arms, fence-gate bars) are 2/8 thick and span 3/8..5/8; wall-hugging thin parts (door, trapdoor, ladder) are 1/8 thick and flush with their side; the lantern body spans 2/8..6/8; the wall torch is an upright 2/8 stick touching the wall, not tilted; SP8a draws both torches thinner than their boxes, which stay for aiming: a stick 1/8 thick and a flame on two crossed sheets, on half eighths in x and z by the vertex's flags (its spec §4.6). The SP8d spec lists every box, and M1 enforces the grid.

**Fluid mesh:**
- Top corner height (SP7a, its spec §6.1, Minecraft's average): over the up to 4 voxels around the corner at the voxel's y, 1 if any holds the same fluid with the same fluid above, or is a source under a PASS-opaque block with a full down face (ceiling-full, SP7b); else the weighted mean of their heights h (1 when falling, else (8 − level)/9, so a source is 8/9), a height ≥ 0.8 weighing 10 and any other voxel of that fluid 1, a passable fluid-free voxel counting 0 with weight 1, a solid voxel or the other fluid not counted; rounded to ninths as `cornerDrop` = round((1 − h)·9), clamped to 0 … 8. The 4 voxels are read in one world order, so neighbouring quads (and sections) share their corners exactly. A voxel with the same fluid above, a source under such an occluder, or falling, is full height. Flat tops (four equal drops) merge greedily; sloped tops merge only where coplanar (SP7b, its spec §9.3, D12): identical drop tuples merge in the greedy masks under a "sloped" key bit (so never with a flat top), then the slice's remaining single sloped tops grow rectangles while every member's four drops lie on one affine field in ninths, with equal light, `depth` and key C; a sloped top is split along the diagonal joining the two corners of lower summed height (a merged one over its rectangle's corners).
- Sides are emitted only against non-fluid neighbours that do not occlude them (predicate above), and between voxels of one fluid where the neighbour's surface is lower (a side strip; SP7a): its bottom vertices at the neighbour's corner drops on the shared edge, its top vertices at the voxel's, all four positions at the voxel's top. Water draws the same strip against lava where lava's corners on the shared edge are lower (each fluid's corners count the other as solid); its up face under lava stays, and its down face over lava is drawn unless that lava is drawn full (its top on the shared plane at all four corners).
- Lava (SP7a) stays in the opaque pass with the solid word (`LAVA_LAYER`): its corners, side strips and split follow the rules above for lava (a source at 8/9), and its sides against water run from its bottom to its corners; lava's drops in the solid word's `flags` nibble for `LAVA_LAYER`, one per vertex, which the terrain vertex shader subtracts (`flags`·8/9 in 1/8-block units) as the water shader subtracts `cornerDrop`.
- Still surfaces merge greedily (about 0.06 quads per face).
- Reveal meshes (SP7b, its spec §4.1-§4.2, D9, D21, D30): for the 3 × 3 spring offsets a MESH request's `revealDone` leaves not done, every quad of a voxel the reveal tables list carries a reveal key (offset << 12 | hop) in merge key C (water's bits 13 up, lava's whole key; never in a vertex word), so it merges only within one arrival, and the payload lists it (row, quad, show, hide). Front caps close a flow's leading edge: for adjacent voxels u and t of one fluid whose keys differ, t listed, a cap where u is static or earlier on the same offset, and in each direction between two offsets; the cap is u's face toward t as against a dry neighbour (a side up to u's corners, or only from u's bottom up to its strip's bottom vertices where u has a strip toward t; a top at u's corners; a full down face), emitted 1 × 1, never merged, listed with show = u's key (or always) and hide = t's key. A cutout face (and a box face) toward a fluid voxel listed for a not-done offset is kept, as against air (D30). With every offset done no key, cap or kept face is emitted: static meshes are unchanged (amended by SP7b).

**Vertex = 8 B** (`mesh/packing.ts` exports the bit layout as a plain constant object `PACK_LAYOUT`; `render/materials/glsl/packing.glsl.ts` generates the `#define` block from it, and a test checks they match):
- `position`: Uint8x4 of `(x·8, y·8, z·8, 0)` in section-local 1/8-block units. Three's ShaderMaterial prefix declares `in vec3 position`, which also keeps BatchedMesh vertex counts and bounds working.
- `data`: uint32, bound as an integer automatically because it is a Uint32Array.
  - opaque/cutout: `layer10 | face3 | ao2 | sky4 | block4 | tint3 | flags4 (emissive, waving, randomRotate, upper; for `LAVA_LAYER` the vertex's corner drop, SP7a; for the box states emissive is a flame that its face's shade does not darken and upper a side half an eighth further along +x or +z, on an underside the two half an eighth along x and z, SP8a, its spec §4.6) | variants2 (variants − 1)`;
  - fluid: `layer10 | face3 | sky4 | block4 | depth4 | tint3 | cornerDrop4`.
  - X-ray (SP6a, pass 3): `face3 | kind4 | biome4 | fluid2`; `face` 0-2, `kind` 3-6 (the cave kind, `CAVE_KIND`, or 15 the surface film), `biome` 7-10, `fluid` 11-12 (0 dry, 1 water, 2 lava: the fluid type of the hollow voxel a wall bounds, the film's 0; SP7a), spare 13-31. The mesher writes `biome` from the `cave` byte's bits 4-7 (the cave biome, `CAVE_BIOME`; the film's 0) and merges on (kind | biome << 4, face), so a quad splits only where the biome changes inside one kind's walls (amended by SP6b). SP7a's merge key adds the fluid (kind | biome << 4 | fluid << 8, face), so a flooded or lava-filled wall never merges with a dry one, and the X-ray material mixes the wall's colour toward water blue or lava orange by `xrayFluidMix` (0.5) (amended by SP7a).
  - Fields run from bit 0 in the order listed (SP4a): opaque/cutout `layer` 0-9, `face` 10-12, `ao` 13-14, `sky` 15-18, `block` 19-22, `tint` 23-25, `flags` 26-29, `variants` 30-31; fluid `layer` 0-9, `face` 10-12, `sky` 13-16, `block` 17-20, `depth` 21-24, `tint` 25-27, `cornerDrop` 28-31. `cornerDrop` counts ninths of a block below the voxel's top (0 full height; a still source's surface is 8/9, drop 1; flowing levels reach 8).
- UVs are derived in the fragment shader from the interpolated position projected onto the face plane, so greedy quads tile.

**Output.** Up to 3 SectionMeshes per section, each with its own index (Uint32), a precomputed bounding sphere and connectivity15. Buffers are transferred and wrapped with `new BufferAttribute(typed, n)`.

### 4.5 Render structure

**RegionBatch** covers 8×8 columns × full height. It owns 3 BatchedMesh objects (opaque, cutout, translucent), with one instance per section; the instance matrix places the section inside its region, and the region's mesh carries the region origin relative to the floating origin (SP4b).
- Vertex and index capacity are reserved per preset (SP4b; SP4a sizes each region exactly at load) (Medium: opaque 131,072 vertices / 196,608 indices, translucent 16,384 / 24,576, cutout 8,192 / 12,288 on demand, 1,536 instances; when full, `optimize()` at 10 % deleted space or when it would make the waiting rows fit, else ×1.25 or to the waiting rows' fit when that is more, the instance table ×1.5; a batch above its reservation, idle for 240 pumps with ≥ 20 % slack, is compacted and shrunk to its use ×1.1 in the frame's structural slot; amended by SP6a: SP4b's `optimize()` above 40 % deleted space, else ×1.5, let a batch reach about 2.5 × its use); opaque starts at a reservation sized so the sum over regions matches §7 (≈ 100k vertices for a typical region) and grows via `setGeometrySize`.
- Remeshes go through `setGeometryAt` when they fit their power-of-two reservation; otherwise the geometry is deleted and re-added.
- `optimize()` runs when fragmentation reaches 10% (SP6a; 40% before) or would make the waiting rows fit. It is per region, up to about 5 MB at 1500 quads/column (the < 1 ms claim is re-measured in the SP4a spike).
- `geometry.boundingSphere` is set before `addGeometry`, so three clones it instead of scanning positions.

**Fallback.** `capabilities.ts` detects `WEBGL_multi_draw` at startup. If it is missing, or the SP4a spike fails, the `SectionRenderer` interface switches to `RegionMesh`: one merged buffer per region per pass with sub-allocated ranges and `addUpdateRange` (SP4b: an arena per region and pass with column ranges, first-fit, hidden by degenerate indices until the reveal frame, compaction above 40 % free space, else ×1.5), and culling per region (built in SP4a: Firefox exposes `WEBGL_multi_draw` on no GPU, the user's capability check of 2026-10-20; SP4a writes each region's merged buffers once with Uint16 region-local positions, and the sub-allocated ranges and `addUpdateRange` serve SP4b's streaming). Since 2026-12-24 (after SP7f) water's index ranges are not first-fit: the water columns of a region lie back to front from the camera's column (the SP4b spec §4.3).

**Pass order:**
1. LOD tiles (own near/far), then clear depth.
2. Opaque regions (FrontSide, no discard, sorted front to back by region centre).
3. Sky dome.
4. Cutout (DoubleSide; alphaTest, or alphaToCoverage under MSAA).
5. Translucent (blending with depthWrite on; `customSort` back to front by section centre; double-sided water top).
6. Clouds.
7. Selection box, and with the selection tool (SP5c) its volume box and the ghost, drawn after the translucent pass.
8. The X-ray pass (SP6a): cave walls and the surface film, additive, drawn alone while the X-ray is on (in the transparent list after every translucent region and before the ghost; the sky dome and clouds are hidden). Its walls are coloured by cave kind (`xrayPalette[kind]`) or by cave biome (`xrayBiomePalette[biome]`, the `xray` word's `biome` bits), switched by one uniform, `xrayColorMode`, with no remesh; the film keeps its own colour in both (amended by SP6b). While it is on the terrain and water passes draw nothing: RegionBatch's opaque, cutout and translucent batches list no instance (a zero multi-draw count in their `onBeforeRender`) and RegionMesh's terrain and water arenas take the draw range (0, 0) from its one draw-range writer, `applyDrawRange`, never `visible = false`; their rows keep uploading, and the vertex collapse stays as a second guard (amended by SP6b; SP6a collapsed them).

On Ultra, passes 2-4 (after the LOD depth clear) render into a `WebGLRenderTarget` with a `DepthTexture` for Fabulous water.

**Draw calls:** about 16-20 regions × 3 (+1 per region with X-ray rows (SP6a)) plus LOD 4, sky 2, clouds 1 and selection 1 (up to 7 while the selection tool shows a box and a ghost, SP5c), roughly 60 at Medium (target ≤ 100). 09 had about 2.3k at RD16. High adds RD16 regions and the shadow depth pass; its draw calls are recorded, not gated.

### 4.6 Materials (`render/materials`, the only GLSL boundary)

`createMaterialSystem(settings)` returns `terrainOpaque`, `terrainCutout`, `water(tier)` (one program for every tier: a `waterTier` uniform branches, SP7a; at Fancy an up face's derivative normal n is damped to `normalize(mix(±up, n, 0.3))`, the up axis on n's side, before the ripples and the Fresnel, so a spill rim's steep sloped triangles shade like the flat water around them, SP7b, its spec §9.4 and D13), `lava`, `sky`, `clouds`, `lod`, `shadowDepth` and `selection`, plus `setFrameUniforms(frame)`. All are `ShaderMaterial({glslVersion: GLSL3})` and include `batching_pars_vertex` and `batching_vertex`.

**terrain.frag:**
- `layer = base + hash(cell) % variants`: the vertex gives the tile's first layer and its variants, so there is no layer-info texture; `cell` is the block's world cell, taken from the position moved 1/16 of a block inwards, and a uniform with the floating origin modulo 1,024 enters the hash and the tint look-up, so no variant and no tint jumps when the origin moves (amended by SP8a, its spec §4.3);
- a quarter turn from the same hash on every tile that may turn (`randomRotate`), by `textureGrad` (set 1 of the SP8a spec §6's trial);
- `textureGrad(sampler2DArray)` for albedo;
- a slow variation of ±5 % over 64 blocks, from the tint texture's fourth byte (amended by SP8a);
- tint via `texelFetch(tintTexture, floor(xz) mod 1024)` into a colormap, masked by the texture's alpha tint mask (no double tint; the grass side is tinted only in its strip);
- `albedo × faceShade(top 1, bottom 0.5, N/S 0.8, E/W 0.6) × AO × lightmap(sky, block)`;
- the emissive flag, on a torch's flame, cancels only the face's shade: the lightmap still applies (amended by SP8a, its spec §4.6).

**No Lambert and no sun term on terrain.** Caves go dark and block light does not dim at night.

**Fog** is spherical, `f = smoothstep(fogStart, fogEnd, length(viewPos))` (SP4a: end (RD − 0.5)·16, start 64 blocks before; an edge fade around the load centre until SP4b streams. SP4b: end (RD − 1)·16, start 64 blocks before, no edge fade; after a live RD raise the end follows the filled radius outward). Its colour comes from the sky gradient towards the fragment's horizon (`skyGradient(horizonDir)` in `common.glsl`: the sky without the sun's disc and glow, which would paint a stripe on the fogged terrain under a low sun; amended by SP4a) and is darkened by the eye's sky light. When the eye is in a fluid (SP7a, its §8 and D11: `eyeFluid`, from the eye voxel's fluid and surface height), the fog switches to f = 1 − 2^(−8·(d/L)²) (less than 1/256 of the colour left at L): in water L = 56 blocks and the colour is Fast water's deep colour × the lightmap at the eye's sky light; in lava L = 3 blocks and the colour [255, 90, 20] × 0.6. Every fragment, the sky dome's included (at d = `fogEnd`), also mixes 0.25 toward that colour (the tint). The X-ray has no fog.

**Colour management:** textures use `SRGBColorSpace`, output is sRGB, and tints are converted to linear on the CPU.

### 4.7 Textures and resource packs

**Procedural painters** (pure, run when the game opens in a short-lived worker of their own, about half a second for all the tiles) write 32 × 32 RGBA (amended by SP8a, its spec §2.4, §3):
- tileable (period-32) value or Worley noise quantised to a palette of at most 12 colours a tile, 16 where two materials meet;
- real features: cracks, pebbles, sand ripples, ore specks over stone or deepslate, log rings and bark, plank seams, leaves with holes, grass in the meadow's colours with a tint-mask alpha;
- 16-frame water and lava animation → SP11 (amended by SP8a);
- 1 to 4 variants per tile.
- **Originality** (the SP8a spec §2.3; amended by SP8a): Tiles are painted by our own code. Never open, copy, trace, measure or imitate a texture of Minecraft or of a texture pack. Each painter starts from one sentence about the real material, written above its code; arrangements known from other games are avoided (plank joints, cobble layouts, torch pixels).

**Layout.** A `CompressedArrayTexture` of plain RGBA8 with one layer per tile and variant, and the painters' own mips for each, since three uploads only level 0 of a `DataArrayTexture` (amended by SP8a, its spec §4.4). Anisotropy follows the preset.

**Resource packs.** Loaded through `<input webkitdirectory>` or multiple files. The manifest is `{format:'wi10-pack', resolution:16|32, textures:{name: file|[files]}, overlays:{name: file}, colormaps:{grass, foliage}}`.
- Images are decoded with `createImageBitmap` into an OffscreenCanvas and resampled to the tile size.
- Overlays are composited into the tint-mask alpha.
- Missing keys fall back to procedural textures.
- Packs are stored in IDB. Switching is Live: the array is rebuilt, and a remesh happens only if the layer count changes.

### 4.8 Lighting

**Initial light job:**
1. Copy the 3×3 final blocks and fluids for a 46×384×46 region (about 1-2 ms).
2. Seed 15 above `LIGHT_BLOCKING` and let it fall straight down at 15. Propagation (here and in every BFS below) never crosses a face set in `FULL_FACES` of the voxel it leaves or enters (§2.2).
3. Run the BFS with an Int32 ring queue, stepping −max(1, effective opacity). Only boundary seeds are enqueued.
4. Run the block-light BFS from emitters: lava 15, glow berries 14, torch 14, glow lichen 7, abyss crystal 2-3.
5. Write only the centre 16×384×16, turning uniform sections into descriptors.

Because the 15-block padding covers the maximum light reach, the result equals a global BFS (L1).

**Incremental relight** (sim worker, after edits or fluid changes):
- the standard removal BFS followed by a re-add BFS, per channel;
- sky gets a re-seed from the `LIGHT_BLOCKING` delta, so opening or closing a shaft propagates the full height of the shaft;
- it spans at most the 3×3 Published columns (the sim distance is ≤ RD, a user setting; the page holds the sim disc's 3 × 3 (`simHolds`, SP7c));
- it returns the set of dirty sections.

This replaces the ±15-block slab relight rejected in §9. L3 includes shaft cases.

**Lightmap.** A 16×16 `DataTexture` rebuilt on the CPU every frame:
- curve `f/(3(1−f)+1)`;
- the sky axis scaled by the day factor, with a blue night tint and a moon floor;
- warm block light, max-combined;
- a light floor F = 0.02 lifting every texel before the brightness (SP6a);
- a brightness setting;
- night vision normalising each texel to its brightest channel, eased over 0.3 s (SP6a).

**Shadows:**
- High: 1 cascade 1024² over 64 blocks, updated every 2nd frame.
- Ultra: 2 cascades 2048² over 160 blocks.

This is a custom depth pass (the `shadowDepth` material decodes the same vertex format), with an orthographic sun camera snapped to texels and normal-offset bias. The sun term multiplies sky light only, so caves stay dark.

### 4.9 Sky, day/night, clouds

- **Phases** come from sun elevation: dawn and dusk are elevation ∈ (−6°, 10°). This fixes 09's dusk-after-sunset. The default cycle is 20 min (SP4a: the sun on a path tilted 20°, t 0 at sunrise, the world opening at 08:00; T cycles the time speed ×1, ×10, ×60, paused), with controls for cycle length, time, pause and night floor.
- **Sky dome:** zenith and horizon gradient, sun disc with glow, a moon quad opposite the sun with 8 phases, and 1500 stars as Points fading with elevation. `skyColor(dir)` is shared with water; the fog uses its gradient without the sun (`skyGradient`, amended by SP4a).
- **Clouds:** a seeded 256² cell bitmap with 12-block cells at y 192-196, scrolling. Flat and translucent at Medium, greedy boxes 4 blocks thick at High+. Clouds fade with fog.

### 4.10 Water tiers

| tier | technique |
|---|---|
| Fast | alpha 0.72, biome water tint (→ SP11; amended by SP8a), shallow-to-deep colour from the mesher's depth-to-floor (of standing water; falling water has a fixed depth of 5 since 2026-12-23, after SP7f, and so has small water right over it or over air, the SP4a spec §5.5) |
| Fancy | adds Schlick Fresnel (F0 0.02) toward `skyColor(reflect(view, n))`, 2 scrolling procedural ripple-normal octaves (value-noise gradients at λ 4 and 1.7 blocks, no texture; SP7a), on sloped surfaces the normal from `dFdx`/`dFdy` of the world position, alpha 0.6 + 0.3·Fresnel (SP7a); animated texture (SP8a's animation frames) → SP11 (amended by SP8a); vertex waves on ungreedy near-camera water (High+; SP11) |
| Fabulous | adds refraction and Beer-Lambert absorption from the opaque colour/depth copy |

Fast and Fancy are one water program (SP7a, its D28): the `waterTier` uniform (0 Fast, 1 Fancy) branches in the fragment shader and `timeSeconds` (the frame's clock, wrapped every 3,600 s) scrolls the ripples, so a toggle writes one uniform and relinks nothing.

MeshPhysicalMaterial transmission and Reflector are never used.

### 4.11 Runtime fluids (SP7c's sim worker; edit-triggered only; D18)

**Ticks.** 20 TPS; water acts every 5 ticks, lava every 30.

**Scheduled ticks** sit in a heap keyed by `(dueTick, asked step, cz, cx, column-local voxel index)`, a total order, so ties between columns are deterministic, and are deduplicated with a Map. The asked step is the step a tick first asked for before a full step put it off: the oldest goes first, a tick never put off goes last (amended by SP7e, its spec §9.7).

**Rules** (`fluidRules.ts`, shared with settle):
- permanent and finite water (the user's classes, derived from the generator at first touch; generated lake or cave water is permanent when its body is joined to open water, holds more than 1,000 voxels, or does not fit the 3 × 3 window of every column it occupies (R-A′); the search walks lake and cave proto water alike; amended by SP7d);
- volume in eighths in the level bits;
- the rules read the generated proto as it still stands;
- permanent flows by the **local rule** (SP7f, its spec §7.1-§7.3; `localFlow.ts`): a voxel of permanent flow takes the best (fullest) offer of its neighbours by `ruleOffers` over the world as it is now (feeders are higher, or on the same layer and fuller, so no loop feeds itself), receding when none offers; a generated flow is permanent when the **upstream walk** (`flowWalk.ts`) through the generated bytes, each step to a neighbour that offers it its value, reaches a permanent source (the walk parks the voxel where it needs a column that is not loaded, never guessing; a flow at a chunk border whose feeder was not generated is permanent); permanent water feeds only while permanent water feeds it (a generated flow that only small water still gives its byte keeps it and offers nothing); **bit 6** of a sim-written byte means "permanent here, though generated as small water": where permanent water writes exactly the generated byte of a voxel classed finite it sets it, so the stream never stalls (a generated byte's bit 6 means only "water meets lava here", §3.14; a paste clears it);
- finite water falls first, then shares in eighths toward the nearest voxel with room below (the room mask applies only when a room side is a candidate; a wait whose search passed permanent water searches again never through it, SP7d), then follows the drain map toward the openings, each opening's map bounded to its column's 3 × 3 and read from the step's start, so a lake drains down to the gap (Point 1 (a)), empty → air, a layer of 1/8 or 2/8 at rest dries (below; SP7e);
- finite water falling into permanent water is absorbed, and a permanent flow replaces finite water at least as full;
- a new source forms between two sources **of the generated world still standing** (generation: proto sources, §3.14);
- lava by a rule of its own, and the reactions of the two (below; SP7e).

**Drying (SP7e, its spec §7).** Small water of 1/8 or 2/8 that is not falling, and whose byte is not the generated one (bit 7 aside), dries once it rests: after 600 ticks with no write one eighth goes, and the next after 200 more, each up to 15 ticks later by position; a write to the voxel starts the wait again. Permanent water never dries, nor does generated thin water that nobody changed. The wait is a timer beside the heap, so resting water costs no tick, and what dries is counted (`evaporated`), so the volume stays exact.

**Lava (SP7e, its spec §9; `lavaStep.ts`).** Lava acts on every sixth of water's steps (ticks 0-4, 30-34 and so on), from the same heap and under the same cap. One of those steps with lava's work due takes it in equal parts over its 5 ticks, not under 32 evaluations a tick (`LAVA_TICK_MIN`), and each tick that wrote lava commits, that step's water with it; every step that writes no lava commits once, at its end. A full step of lava's still takes up to 160 entries that wait for lava's turn (`LAVA_STEP_PLACES`), and they go first, so a flood holds lava back less (its spec §9.6, §9.7). Endless lava (springs, the generated pools that R-A′ calls endless by their size or their footprint, and what these feed) flows by the local rule with lava's numbers: step 2, last level 6, a search for a drop 2 blocks away, so it reaches 3 blocks, counted again after each fall; two lava sources never make a third. Small lava (the small pools, a bucket's, a paste's) falls, then shares by single eighths with its four sides, with no search for an edge and no drain map; it rests with a slope and a crust down to 1/8, which glows and does not dry. Endless lava absorbs small lava, counted.

**Water meets lava (SP7e, its spec §10).** With water above it or on one of its 4 sides, lava that stands (a source, or small lava of 4/8 or more that is not falling) becomes **obsidian**, and any other lava becomes **cobblestone**, at any water step; the water is not spent. Lava with water right below it, and none above or beside, turns that water into **stone**, on lava's steps. Only fluid in air or in a `displace` state reacts. Where both could enter a dry voxel, water does. The generated contacts (§3.14) turn only from a touch. What turns to rock is counted.

**The bucket (SP7d; amended by SP7e, its spec §7.5, §7.7).** The empty bucket's take on small water or lava holding less than 8/8 gathers up to 8 eighths of the same fluid connected to it within 4 blocks (2 before SP7e), from at most 8 voxels, in the same undo step; the bucket fills when it gathered 8, else it stays empty. On endless water or lava the bucket fills and the world does not change. A bucket filled in the world is empty again once poured; the palette's never run out.

**Activation.** Only block updates caused by user edits (and their consequences) schedule ticks. Truncated `unsettled` generation fronts wake only when such an update touches them (none is generated since SP7f's settle, §3.14). **The waking set** (SP7f, its spec §7.4): when what a voxel lets through changes, or a standing source there does, besides the voxel and its 6 neighbours every water voxel without bit 7 within 4 blocks (Manhattan, horizontal) on layers y and y + 1 has its passable sides scheduled, lava and standing sources left out; it is scheduled where the change is written, in the stepper and in the edit hook, straight into the tick heap, so nothing new is saved; since SP7e (its spec §6.1, §6.2; amended by SP7e) pastes, cuts and moves wake water as a click does, and every edit, undo and redo included, schedules only where water or lava lies near it, now or before the edit (`wake.ts`): its 7 voxels with some within 2 steps, the waking set with some in that set's reach. The set is asked for water and for lava, whose drop search is 2 blocks. Since 2026-12-23 (after SP7f) water whose byte is the generated one but for bit 7 counts as without it (the SP7f spec §7.4). Every change the sim makes is edit-caused and goes into the DiffStore, so the world is always generated state plus diffs, with no lineage bit.

**The reveal (SP7b).** Generated spring flows are replayed, not ticked (D18; the SP7b spec §3-§5). D's step 2b records, from the proto, each spring-flow voxel's arrival hop: the settle runs in two phases (spring seeds withheld, then added; the same fixed point), and a layered search over the rule offers from each spring column gives each voxel that only phase 2 fills its least hop, ties to the lowest world key, with the links between spring columns whose flows meet; the table sits in one byte-pool slot (record int 14, `REC_REVEAL`), hashed by no golden. The mesher keys each listed voxel's quads by (spring offset, hop) for the offsets a MESH request's `revealDone` leaves not done, closes a flow's leading edge with front caps, and lists those quads in the payload. The page's reveal manager (`render/reveal.ts`, on the main thread) keeps each spring column unseen, revealing or done in a session map, linked spring columns sharing one start (T0); a set starts at the first live frame where a member lies within the simulation distance and every column of its members' 3 × 3 inside the MESH disc is shown; its listed quads are written at their hops' times (water 0.25 s a hop, lava 1.5 s) on a clock of clamped drawn-frame steps, through `writeQuads` on RegionBatch and RegionMesh, a hidden quad being six copies of its row's first vertex; once a set is done, each column listing it is remeshed static, one per frame on the ordinary MESH lane (an opened world's, all in its first frame; amended by SP8a). A spring seen in the session never replays; when a saved world with a saved pose is opened, its falls around the camera are shown complete (a world just created, with no pose yet, reveals as a new one), as are the falls an edit touches; nothing is saved.

**Limits:**
- simulation distance: a user setting from 2 to the render distance, never above it (the user, SP7b), default 6 (Medium) clamped to RD; it bounds SP7b's reveal (an unseen fall beyond it shows only its spring's notch) and SP7c's ticks;
- a per-tick update count cap of 256 (`SIM_MAX_UPDATES`, for water and lava together; SP7c lowered it by measurement until the worst flood's tick p95 ≤ 4 ms), with overflow deferred, so the biggest floods move slower than 4 blocks/s and the HUD shows '+n deferred';
- parking and resuming by the disc;
- changes coalesce per tick into dirty sections plus relight;
- `ticked` at ≤ 10 Hz;
- whole-column sim remeshes ≤ 10 Hz per column (hence per section);
- the trailer's `dueOffset` counted from the last multiple of 30 (the phase of water's 5-tick steps and of lava's, every sixth of them, kept across a reload, rulings R59; amended by SP7e, its spec §9.2);
- ticks kept on every open, whatever the world's genKey, and dropped only by a terrain Apply, when it starts, the drying timers with them; what an edit asks for during the Apply is kept (amended by SP7f, its spec §9, and by SP7e, its spec §12.4).

### 4.12 Editing

**Raycast.** Amanatides-Woo DDA against the SAB: reach 6 in walk mode, 10 in fly mode. It passes through fluids and hits cross sprites via their AABB.

**Actions.** LMB breaks, RMB places, MMB picks (the type and its non-orientation props). Hotbar 1-9 (defaults: stone, dirt, grass, planks, glass, log, torch, water bucket, lava bucket) or the scroll wheel. Placement is refused when the new state's collision boxes intersect the player AABB (SP5a: the player's body counts in flight too; one action per click, or, with the 'Hold mouse button to repeat' setting, repeated while held: break every 0.3 s, place every 0.2 s).

**Interactions.** RMB on a door, trapdoor or fence gate toggles `open` (both door halves) instead of placing (SP8d); Shift+RMB always places. A torch item places `torch` on a top face and `wall_torch` with `facing` on a side face, and is refused on a bottom face. Two-voxel states (door, double plant) are placed and broken as one atomic `{edits:[…]}` message, recorded as two diff entries (SP8d). A fluid that enters a torch's voxel washes the torch away: the state becomes air in the same write, as for every `displace` state, while a ladder (`hold`) stays (amended by SP7e, its spec §6.5). There are no support checks: blocks whose support is removed stay in place.

**Orientation on place:** logs take the axis of the clicked face; stairs, doors, trapdoors (SP8d), wall torches and ladders take `facing` from the player's yaw (and the clicked face); stairs and trapdoors take `half` (SP8d), and slabs take `slabType` (SP8d): bottom when clicking a top face, top when clicking a bottom face, and on a side face top iff the hit point's y within the clicked block is ≥ 0.5; placing a slab into the empty half of a same-type slab turns it into `slabType=double` (SP8d); doors take `hinge` from the neighbouring door or the hit point, and place both halves (SP8d).

**Creative palette (E, D15):** a searchable grid of every block type flagged `PLACEABLE`, grouped by `category`; clicking assigns the selection to the active hotbar slot. A hotbar slot is `{type, pinned: Partial<props>} | {fluid:'water'|'lava', once?: true} | {tool:'emptyBucket'}`. Placement computes the orientation props (axis, facing, half, hinge) by the rules above and uses `pinned` only for non-orientation props (e.g. slabType); a small variant picker sets `pinned`. MMB pick stores the type and its non-orientation props. The empty bucket's ray stops at the first fluid voxel and takes that fluid by §4.11's rule; a bucket filled so carries `once` and is empty again once poured. A full bucket's ray passes through water and stops at the first lava voxel, to pour on top of it. The lava bucket pours small lava, 8/8, as the water bucket pours small water (amended by SP7e, its spec §7.6, §7.7). Hotbar slots persist per world by type name (SP5b, in the `state` store), never by state id.

**Block undo** (SP5a): Ctrl+Z / Ctrl+Y undo and redo block edits while the world owns the controls, the last 100 undo and 100 redo steps per world, kept across reloads (SP5b), separate from the map's history.

**Selection tool** (SP5c): Q turns it on; LMB and RMB mark two corners on the aimed blocks (reach 32); Ctrl+C copies, Ctrl+X cuts, N moves, Ctrl+V pastes the clipboard as a ghost resting on the aimed surface, the wheel turns it 90° (`rotateState`), ↑/↓ raise and lower it, RMB pastes, LMB cancels. A selection is at most 64 blocks a side; a cut, paste or move changes at most 32,768 blocks and is one block-history step, applied in the sim in sub-batches of 512, all or nothing; the history holds at most 65,536 changed blocks in all. A move returns the part of its source the target does not cover to the generated terrain. A source cell whose generated value holds a fluid is left dry instead, but for a spring's own voxel, and for standing lava that touches an endless pool, whose source comes back in the same edit; a cut and a paste of air follow the same rule (amended by SP7e, its spec §6.4). The undo or redo of a tool's step accepts what the fluids did in its cells since (a fluid that came, went or changed level, a torch washed away, rock made by a reaction) and writes the stored values back; a block changed by hand refuses the whole step (but for stone, cobblestone or obsidian put by hand where the step left air or fluid, which reads as a reaction's). A click's step keeps the exact comparison (amended by SP7e, its spec §6.3). A paste writes the clipboard's air and fluids, is refused (never clipped) outside y −64 … 319 or the window, over unloaded columns, while regenerating or over the player's body.

**Pipeline:**
1. The main thread posts `{edits:[…]}` to the sim worker (two entries for doors and double plants, applied atomically; SP8d).
2. The sim worker, immediately and not on a tick: validates, writes block and fluid, bumps `blockVersion`, updates heightmaps, relights incrementally, records the diff and schedules fluid ticks for each edited voxel and its 6 neighbours (SP7c; paste, cut and move too since SP7e, and only where fluid is near, §4.11), clicks validated on the block state (`looseFluid`, SP7c).
3. It posts `{dirty: secKeys}`, and the sim posts `ticked` for its own changes (SP7c).
4. The coordinator queues priority −1000 mesh jobs with a new `meshSeq`.
5. Upload happens next frame.

Target: edit → visible ≤ 50 ms p95, measured in the HUD (SP5a: gated from the bench's L10); a large build's paste → visible ≤ 0.5 s p95, the maximum paste ≤ 2 s, with no frame over 33 ms (SP5c, gated from the bench's L12).

### 4.13 Persistence flow

- **World open:** the sim worker loads all of the world's diffs in one key-range read (SP5b; no prefetch).
- **Read-through:** the coordinator obtains the diff for a D job from the sim worker and passes it in the job (SP5a: cloned with the decorate message; only the sim's diff reply is transferred). Edits followed by unload and reload within the flush window can therefore never regenerate from a stale IDB diff (E5).
- **Flush:** every 2 s, and on `visibilitychange` / `pagehide`, the sim worker writes all dirty diffs plus the `state` record (player, time, hotbar, places, `flushSeq`) and, when changed, the `history` record, in **one readwrite transaction**. Commit is confirmed by `oncomplete`, so at most 2 s of edits can be lost. `navigator.storage.persist()` is requested once.
- **Durable backup:** `.wiworld` export.

### 4.14 Far-terrain LOD (Medium short ring; High and Ultra)

**Clipmap rings** centred on the player and snapped to cell size: L0 4 blocks, L1 8, L2 16, L3 32. Tiles are 64×64 cells.

**Tile job** (low priority, ≤ 60 ms): samples `surfaceEstimate`, the biome, `surfaceWaterLevel` and, in floating_islands, the island top and bottom (a coarse 8-block scan of the islands tap). These are the same functions the map uses.

**Mesh.** Blocky column tops merged by equal height and colour, with skirts where heights differ. Vertices are Int16x4 plus a palette index. Colour comes from the biome's top-block average texture colour × tint. There are water planes at each surfaceWaterLevel.

**Fill mask.** An R8 64×64 torus with one texel per column, set in the same frame as the column's atomic reveal (§4.2). LOD fragments discard where the mask is set, so there is no z-fighting and no hole while streaming.

**Depth.** LOD uses its own near/far (depth partition), then depth is cleared. Fog blends the seam.

### 4.15 Culling

- **Frustum:** per instance via BatchedMesh `perObjectFrustumCulled`, using the precomputed spheres.
- **Cave culling (SP6b, its spec §8; amended by SP6b):** a main-thread walk over the shown columns' `connectivity15` (copied from the staging on a reveal or a swap; `render/culling/caveCulling.ts`), from a seed box of the 3 × 3 × 3 sections around the camera's section, each entered by every face, monotone relative to the box (+x only from a section at x ≥ the camera's − 1, likewise on each axis and side), keeping each section's entry faces (a section is popped again when an entry face it lacks arrives), so every section a straight ray from any eye in the box reaches is drawn; no frustum. A column within RD that is not revealed is walked as fully open; nothing above y 319 or below y −64 is stepped into. A section is drawn when `drawAll` is set or the last completed walk, or the one in progress, reached it; `drawAll` (everything drawn) holds while no completed walk covers the eye, after a wall is opened, while the eye is outside y −64 … 319 and through `warmUp`, until a walk that covers the eye and started after it completes. It re-runs on a section change, on a connectivity change and after reveals (at most every 250 ms while they arrive), in 0.5 ms slices per frame. RegionBatch filters its terrain and water batches' multi-draw lists per section in their `onBeforeRender`; RegionMesh gives a region arena (passes 0-2) none of whose columns has a drawn section the draw range (0, 0), re-applied on each frame where the culler's `shown` or `drawAll` changed. Never while the X-ray is on (its pass is never culled; no walk, `drawAll`); the reveal state (`setVisibleAt`, RegionMesh's indices) is untouched, so the reveal probe reads the same.

### 4.16 Graphics presets

| | Low | **Medium (iGPU 60 fps target)** | High | Ultra |
|---|---|---|---|---|
| render distance | 8 | 12 | 16 | 24 |
| LOD | off | 512 (L0-L1) | 1024 | 2048 |
| AO + smooth light | off | on | on | on |
| leaves | opaque | cutout | cutout + waving | cutout + waving |
| water | Fast | Fancy | Fancy | Fabulous |
| clouds | off | flat | 3D | 3D |
| shadows | – | – | 1 cascade | 2 cascades |
| MSAA / pixel ratio | off / 0.85·min(dpr,1) | off / min(dpr,1) | 4× / min(dpr,1.5) | 4× / min(dpr,2) |
| anisotropy | 1 | 4 | 8 | 16 |
| sim distance | 4 | 6 | 8 | 8 |
| audio: emitter+SFX voice cap / spatialisation / reverb | 16 / equal-power / off | 24 / equal-power / on | 32 / HRTF / on | 48 / HRTF / on |
| upload budget | 1.5 ms | 2 ms | 3 ms | 4 ms |

- The sim distance row holds the presets' defaults, each clamped to RD, the user's setting overriding (SP7b: Settings › Graphics' "Simulation distance", 2 … RD, default Medium's 6); only Medium exists until SP11, which adds Low 4, High 8 and Ultra 8.
- Every setting can be overridden individually (SP5b: the Settings screen, G: Graphics with RD, FPS cap, FOV and brightness, the water tier (Fast / Fancy, live from SP7a), the rest greyed until SP11; Controls with mouse sensitivity and hold to repeat): RD, LOD, FOV, brightness, night vision (SP6a), fog start, resolution scale, FPS cap, anisotropy, biome blend, water tier (live from SP7a), shadows, clouds, AO.
- Changes are Live (the render distance live since SP4b, within the reservation's cap), except MSAA (a controlled renderer rebuild that keeps the world store) and AO or leaves (a remesh of loaded sections through mesh jobs).
- Settings persist in localStorage (try/catch).
- `core/params/graphicsPresets.ts` is created by SP4a with the Medium fields it uses; SP8c1 adds `audioVoices`, SP11 the other rows, spatialisation and reverb among them (amended by SP8c1).

### 4.17 Player

- **Fly:** first-person pointer lock, dt-scaled 12 blocks/s (adjust with the wheel and `+`/`-` until SP5a's hotbar took the wheel; Ctrl+wheel and `+`/`-` since SP5a (SP4a)), sprint ×4 on R or a double-tapped W (SP5a; Ctrl until then); creative-style flight: forward along the horizontal projection of the look direction, Space and Shift for height, the horizontal and vertical speeds independent (the user's decision, SP4b).
- **Ladders:** while the player AABB overlaps a ladder, vertical speed is clamped to ±2.35 blocks/s and Space climbs.
- **Walk:**
  - 0.6×1.8 swept AABB with per-axis substeps ≤ 0.35 blocks, terminal velocity 78, step-up 0.6;
  - swimming: fluids never collide, in-water gravity 0.005 per tick and drag 0.8 (SP5a, its Point 5; the alternative: a 0.005 lift while the eye is under water); lava: gravity 0.02, drag 0.5;
  - the push of a current (SP7e, its spec §8): water that is falling or not at level 0 carries a body in it, by the mean push of the voxels it touches times 0.014 blocks per tick each tick (`CURRENT_PUSH`); the sea, rivers and lakes never push, small water only over a difference of 2 eighths or more (at the lip of a fall, not from under 2 eighths), and nothing pushes a body in lava, in ankle-deep water, or while the mouse is not captured;
  - an unloaded column freezes vertical motion instead of counting as solid;
  - unstuck scan at F, after a teleport and on any tick the body intersects a colliding block (SP5a): up at most 3 blocks, then at the same height its own cell and the four beside, then up with no limit but the top of the flight (SP7e); near plane 0.05;
  - the SP5a spec §3.2's per-tick values at a fixed 20 Hz; `SLIPPERY` blocks (ice, packed ice) slip 0.98.
- **FPS limiter:** an accumulator with a ½-frame tolerance, so a cap of 60 on a 60 Hz display renders 60.
- **Keys:** cleared on blur, and ignored while focus is in a text input.
- **Restored per saved world** (SP5b): the player's mode, position, yaw, pitch and flying speed.

### 4.18 Audio (D10)

**Split.** `audio/` is pure (no WebAudio): deterministic DSP generators that write `Float32Array` samples, plus the decision logic in `audio/model/`, on an injected clock (SP8c1: where the listener is, the weight of each place, the moments of the loose sounds, the sounds of edits and steps; SP8c2: the sources of the placed sounds; SP8c3: when the music plays). Both are unit-testable in Node and back the AU metrics. `sound/` is the main-thread WebAudio layer: it only wires `audio/model` decisions to nodes and plays buffers (amended by SP8c1).

**Making the sounds.** The effects and the ambience are made in a worker of their own, which stays alive, and not on the pool; the page keeps the queue and asks for one sound at a time, so an urgent one never waits for more than one. While the loading screen is up: the three echoes alone, and the load does not wait for them. After the first reveal come the place where the player stands, then the blocks, steps first, then the places ahead of need that fit with nothing dropped; every other place is made on arrival. At most 8 MB of places are kept: to make one that is needed, the one unheard for longest goes, never one that sounds. Each layer takes the lowest rate that does it no harm, 8, 12, 16, 24 or 48 kHz by its content; blocks and echoes are at 48 kHz. Sounds are mono, but for the echoes, the abyss's and the beds made of small sounds that one can tell apart. Music (SP8c3) is synthesised on demand as 8-16 s phrases, by `AUDIO_SYNTH` jobs on the pool under §4.3's cap, requested at least one phrase ahead and scheduled with `AudioBufferSourceNode.start(when)` on the context clock (pads are short loops) (amended by SP8c1).

**Engine (`sound/engine.ts`).** One `AudioContext` at 48,000 Hz, made while the world loads, and buses {effects, ambience} → low-pass (under water) → master → limiter, each volume persisted (SP8c3 adds the music's bus). The context runs only if the sound is not muted, the tab is visible and a click or key has been given: it is **resumed on the first user gesture** (click / pointer lock / key) at the latest, and until then, if not muted, a small sign says so (09's context was never resumed). Mute is the key K. A hidden tab fades out and suspends. Settings persist in localStorage. An error in the sound turns it off, with one line in the notice row, and never ends the world (amended by SP8c1).

**Procedural synthesis (`audio/synth/*`).** Each sound is seeded from `deriveSeed(AUDIO_SEED, '<key>/<variant>/<draw>')` with a fixed `AUDIO_SEED`, so the sounds are independent of the world; the music's phrases (SP8c3) use `deriveSeed(world, 'audio.music')`; never the same variant twice running; playback applies ±6 % pitch and ±2 dB gain jitter (the generator comes from the caller, since `audio/` is under the determinism rules) (amended by SP8c1).
- Block sounds: 12 sets, the `SOUND` groups (leaves take grass, metal stone) with `mud` and `ash`; `break` and `place` 2 variants each, `step` 4, and no `hit`, which nothing in the game makes. Natural, not retro: stone, grass, sand, wood, snow and glass as the user chose them by ear, the other six made from those (the SP8c1 spec §2, §5.1). 48 kHz, cut where they have fallen 50 dB (amended by SP8c1).
- Fluids: `splash` (entering and leaving, a bucket) and `stroke` (swimming), of water and of lava; lava's is water's, lower and thicker (amended by SP8c1).
- Ambience (the SP8c1 spec §5.3, §5.4): 16 places, each of beds and loose sounds. A bed is a seamless lap, the laps of 3 to 7 s, each layer with its own, and holds nothing one could recognise; two voices play it from random points, in pieces of 5 to 9 s that cross in 1.5 s, and a slow gain moves it. What one could recognise (creaks, drops, embers, bubbles, falling leaves, snow falls) is one of the loose sounds: 4 to 8 variants at random moments, with a least gap and no beat. No animals, which will be creatures with sounds of their own, but for the insects of the night wood, the jungle and the savanna; the abyss has no bed, only a far drop or knock about each 11 s (amended by SP8c1).
- Echoes: three impulse responses generated procedurally (decaying noise), in three ConvolverNodes: tunnel 0.5 s, open air 1.0 s and cave 2.2 s. The mean length of the listener's rays crosses tunnel and cave, and how shut in the place is sets how much, at full 13 dB under the dry sound; the open-air one serves the loose sounds of the outdoors alone, and the beds send nothing. A send under −80 dB is set to 0, so a silent echo costs nothing; buffers are never swapped at runtime (amended by SP8c1).

**SFX (`sound/`, `audio/model/`).** Blocks broken and put, by hand, bucket, tool, undo or redo: one wrap round the edit path's `post` gives the sound the edits and the sim's reply, and 3 edits or more at once are 3 or 4 sounds. A footstep every 1.6 blocks walked, by the set of the block half a block under the feet. Landing from over one block is a louder step; entering and leaving a fluid splashes, and swimming has strokes. A teleport makes no step, and flying has neither steps nor splashes (amended by SP8c1).

**Ambience (`audio/model/`).** The listener reads, in the frame, two rays and one row of the biome grid a frame: 14 fixed rays of 24 blocks, the light, fluid and cave byte at the eye, the height of the ground below, and the biomes on a grid of 33 × 33 points, 4 blocks apart. It answers, in this order: in a fluid, in the abyss, shut in (a cave below the natural ground, a room at or above it), or open. The director turns the answer into a weight for each place: the biomes within 16 blocks, night in the woods, high ground, the distance to open sea or river (0 at 64 blocks, full at 8), height above the ground, where a soft wind takes over, and the roof. Weights move with equal power over 3 to 4 s, and at most three places sound at once (amended by SP8c1).

**Positional sources (SP8c2).** The sources are found by reading the store round the listener, not by mesh jobs. Kinds: `waterfall` = a run of ≥ 3 falling water voxels; `flow` = non-source water surfaces; `lava` = lava surfaces and lava falls. The river's own sound is a place of SP8c1's ambience. Each is `{kind, centroid, strength}`. `audio/model/emitterCluster.ts` yields exactly 1 candidate per 8-block cluster per kind, and the nearest candidates up to the voice cap (§4.16) play looping sources through `PannerNode` (HRTF at High+, equal-power below) with distance attenuation and occlusion approximated by the listener's enclosure (amended by SP8c1).

**Music (`sound/music.ts`; SP8c3).** Generative: scale/mode chosen from `(seed, biome family, time of day)`, sparse piano phrases (additive/FM with a soft envelope) over slow pads, 2-5 min per piece. The **music frequency** setting schedules the gap between pieces: **Always** = the next piece starts right after the previous one; **Frequent** = gaps of 3-5 min; **Standard** (default) = gaps of 10-15 min; **Never** = music disabled. The first piece starts after one gap drawn from the setting's range, counted from the first user gesture (Always: 5-10 s). Gaps are uniform in the range, drawn from the music RNG. Sound-pack tracks join the rotation with the same weight as procedural pieces. Changing the setting redraws the pending gap (amended by SP8c1).

**Sound packs (SP8c3).** Manifest `{format:'wi10-sounds', sounds:{'block.stone.break':[files], 'ambient.cave.still':[files], …}, music:[files]}`, loaded like resource packs (directory or files), parsed by `audio/soundPack.ts`, decoded with `decodeAudioData` in `sound/`, and stored through `persist/` in IndexedDB `packs` (`kind: 'sounds'`). Keys are exactly the game's own (the SP8c1 spec §4.1): `block.<set>.<step|break|place>`, `fluid.<water|lava>.<splash|stroke>`, `echo.<tunnel|cave|air>` and `ambient.<place>.<layer>`; SP8c2 adds its own for the placed sounds; unknown keys are ignored with a warning, and fallback to procedural is per key. Switching is Live (amended by SP8c1).

## 5. Customization and UI

### 5.1 Parameter model, scopes and invalidation

`core/params/schema.ts` is the single source of types, defaults and `ParamMeta` (label, doc, unit, range, step, scope, stage, effectMetric). The panel, import merge, migrations, stage slicing and the README parameter reference are all generated from it. The U4 `readmeStale` metric part (active since SP1) fails when the README's generated block is stale.

**Stage hashes.** `stageHash = fnv1a64(`${id}|${version}|${canonicalJSON(slice)}|${reads.map(r => hex64(H[r])).join(',')}`)`, with `slice = {[prefix]: getPath(params, prefix)}` over the stage's param prefixes (matched on dot boundaries). It does not depend on the seed and decides exactly which stages re-run; live leaves have no stage and are hashed by none. Real checkpoints are:
- raw climate (in ColumnSample);
- derived shape (in ColumnSample);
- proto (in the outer rings, or everywhere in tuning mode);
- final.

| scope (badge) | examples | re-runs | kept |
|---|---|---|---|
| Live | time of day, fog, graphics, biome blend radius, colours, tint colormaps, packs (same layer count), audio | nothing (uniforms, textures) | all |
| Remesh | AO/smooth light, leaves mode | mesh | all voxels |
| Decorate | features, vegetation, structure sets without beard | D → L → mesh (T re-runs only where the proto is gone; tuning mode keeps every proto) | ColumnSample, proto |
| Terrain | splines, rivers, lakes, island cluster mask, density DAG, caves (`caves.*`), carvers, aquifer, ores and lava lakes (SP8b1), surface rules, biome tables, cave biomes, beard-carrying structures | derived shape → T → … | raw climate noise |
| Climate | seed¹, climate noise defs, warps, scaleMul | everything | nothing |

¹ The seed is WorldSession state, not a leaf; it enters genKey directly. A profile is an overlay, not a leaf: switching profile has the scope of the earliest stage it dirties (`dirtyStages`).

**Apply.** An explicit button, or auto-apply with a 500 ms debounce (SP4c: auto-apply only: a draft is applied once its configure resolved, nothing newer waits, no gesture is open and 150 ms passed since the last change). It bumps the epoch *from the dirty stage onward* and re-queues loaded columns nearest-first.
- **Old meshes stay visible until replaced**, column by column and atomically (§4.2). There is no teardown and no worker restart; workers get one `configure` message.
- Meshing waits until all 3×3 columns share the epoch (SP4c: the column's epoch is the interned genKey of its T's draft; D and L wait the same way).
- Each control shows a scope badge and a modified dot. A header shows "n unapplied changes" plus per-stage progress (`stale/total`) (SP10; SP4c shows the stale count in the HUD).

**Preview.** Column-scope edits re-render the map and LOD coarse-first within about 300 ms, before Apply.

**Since SP4c** the world applies the session's drafts live (the SP4c spec §4); the map previews each draft on the same pool, and the world holds during a gesture. The session's gestures and urgent commits are the hooks Apply and SP5b's world-modification mode attach to (the fork dialog is replaced, the SP5a spec's split).

### 5.2 Panels (CSS grid shell)

- **World:** seed (typed seed is authoritative; separate "Regenerate same seed" and "New seed" buttons), profile, presets, worlds (the start screen's menus, SP5b).
- **Parameters:** sections collapsed by default, slider plus numeric input, reset per parameter and per section, tooltips. Inline dialogs replace `prompt()` and `alert()`.
- **Settings:** Graphics and Controls (SP5b), Audio (SP8c1: Master, Effects, Ambience and Mute, and how often the ambience plays; SP8c3 adds the music's volume, its frequency Always / Frequent / Standard / Never, and the sound pack) (amended by SP8c1).
- **Help:** key map (H / F1).

### 5.3 Spline editor (nested Hermite)

- A tree navigator with breadcrumbs, e.g. `offset › C=0.30 › E=−0.40`.
- SVG with draggable points and tangent handles, numeric entry, add, delete, nest and flatten (editor operations), reset per spline.
- **Tangents are data** (amended by SP2b): moving a knot never changes a tangent; tangents change only by their handle, their numeric field or an explicit auto-tangents action, per node or per spline. A new knot gets the automatic tangent. Automatic tangents are clamped to ±1e5, the validator's bound (§3.3).
- **Undo and redo are global over the draft** (amended by SP2b): one history of 100 steps for every editor, the seed, the profile and preset loads, instead of 50 steps per spline; one drag is one step.
- The axis comes from the typed `NestedSpline.coord`, so there is no title sniffing.
- Overlays show the **histogram of the coordinate's sampled distribution** and per-segment area shares ("covers 7.3% of land"). Under CDF-uniform climate the histogram is flat only for C, E, W, T and H: PV is folded from W, and nested nodes are conditional on their bracket (amended by SP2b).
- The y-axis is in blocks.
- A 1D cross-section profile along a line through the view shows offset ± σ, jag, rivers and lakes from the column stage (SP2b: a two-click line on the map, profiled in a drawer tab).
- The map updates live. Shapes export and import as `{format: 'wi10-shape', leaf, spline}`; `leaf` is optional on import, and a file naming another leaf imports with a notice if it validates against the open leaf (amended by SP2b).

### 5.4 Biome table

- Editable boxes (amended by SP2b): `[lo, hi]` on 5 axes (C, E, PV, T and H, within [−1, 1]), `wSign` (−1, 0, +1) and a unique priority, no weights, for the 26 box rows of the surface biomes. River and frozen river come from the river flag, the height filter narrows the boxes by sea level (§3.10), and the 3 cave biomes arrived in SP6b as `caves.biomes.*` leaves on the parameter panel, not as biome-table rows (SP6b, D15).
- A share preview samples 100k column-stage points on the pool (≈ 270 ms on 6 workers; amended by SP2b) and shows a bar chart.
- Warnings for unreachable (< 0.1%), dominant (> 16%) and tied biomes, an ocean family outside 25-45 % and more than 2 % outside every box (B1's limits).
- Hovering a row highlights that biome on the map.

### 5.5 Density inspector, taps, mutes, probe, slice view

- **Inspector:** the `?map` Density tab (SP3d): a tree of `density.defs` and `surface.rules`, a node form with param refs, and JSON editors for both trees with validation (amended by SP3d).
  - Slice preview: vertical along the cut line (XY@z and ZY@x are its axis-aligned cases) and XZ@y with extent 256-8192; a 32² draft, then 128²; diverging colormap with a 0-contour and a sea-level line.
  - Histogram: p1/p50/p99, sd and % < 0.
  - A mute toggle per tap (SP3d); up to 3 pinned slices side by side, each keeping its own plane, field and node and re-rendered on every edit (SP3d; its cut line, not taken, so nothing moved to SP10; amended by SP3d).
  - The SP3d slice fields are the final density, any density node, and blocks and rule masks on vertical planes; SP6a's slice fields deliver cave type (SP6a) on both planes: each voxel's cave kind in the X-ray's colours, other solid pale grey and open air the sky colour, with a legend; biome3d is delivered as the "Cave biome" field (SP6b) on both planes: each cave voxel's cave biome in the cave-biome colours, other solid pale grey and open air the sky colour, with a legend of the biomes present, redrawn on release as cave type is (amended by SP6b); the other fields arrive with their SPs (amended by SP6a). The hover value comes from the `fieldProbe` worker job.
- **Slice view (L):** any 3D field (final density, each cave term (through the family taps as density nodes, SP6a), carver mask (the cave tag's carver kinds in the cave type field, SP6a), aquifer level and status (→ SP10; the caves field draws aquifer fluid and its hover the cell's status (SP7a), amended by SP7a), biome3d (the "Cave biome" field, SP6b), stone depth, blocks, cave-type tint, light for loaded columns). It re-renders on param edits.
- **Probe:** at the crosshair, map hover or slice hover. It shows climate, shape, every tap, carver hit, aquifer cell / level / status (→ SP10, amended by SP7a), biome 2D and 3D (the probe's cave biome → SP10, amended by SP6b), the **surface-rule branch path taken**, light and stage hashes. A button copies it as JSON. SP3c: `surfaceProbe(sc, x, y, z)` returns the voxel's state and the rule ids from `root` to the leaf that yielded it (`[]` for air, water and unmatched stone), walking the reference evaluator, never the fast path; the branch path reaches the `?map` cross-section's Voxels hover through the `surfaceProbe` worker job, which shows the leaf's id (amended by SP3c).
- **JSON editors** (textarea plus validation) cover surface rules, placed features and structure sets/pools. A visual editor is out of scope.

### 5.6 Map view (M; worker tiles)

- **Tiles:** 256² px, rendered as `MAP_TILE` jobs on the pool through the same column-stage functions, cached by `(layer, zoom, tile, stageHash)` in an LRU, and transferred as ImageBitmap. The LRU holds `max(256, 3 × (visible target-level tiles + visible preview tiles))` entries (the view's level counted once when it is the preview level), recomputed on resize and on every view change, and biome-layer entries hold `{bitmap, ids}` (amended by SP2b).
- **Refinement is coarse-first:** a 256 blocks/px preview (climate, shape and biome only), then 64 → 16 → 4 blocks/px (amended by SP2a). Zoom is continuous from 1/4 to 256 blocks/px, anchored at the cursor.
- **Layers:**
  - biome, shaded relief (surfaceEst), rivers, lakes;
  - raw T/H/C/E/W/PV/R;
  - offset, σ, jag; `islandMask`, the floating_islands cluster mask (shape stage; amended by SP3e);
  - the cave slice at y: the Density tab's horizontal cave-type field, its square on the map (SP6a); a tile layer and carver tunnels → SP10 (amended by SP6a); the cave-biome layer at a chosen y (SP6b);
  - structure starts and pieces; carver tunnels (→ SP10, amended by SP6a);
  - spawn, player with view cone, grid, column-status heatmap, saved places per saved world (SP5b: a section of each saved world's map, one map per saved world; coloured dots; a Places tab; B in the world and '+ Add at the pin' on the map).
- **Hover** uses a sampler cached per epoch. **Click** teleports (3.7) (SP4c: in the world's map a plain click teleports, except while the cut tool is armed; Shift+click sets the pin or the slice centre; on `?map` a click sets the pin).
- The 3D view keeps streaming at reduced priority while the map is open (SP4c: in mode A, map open; in mode B the 3D streams first and the map's jobs are capped as §4.3).

### 5.7 Metrics dashboard

- Runs the `src/metrics` functions that vitest uses, in workers, over a chosen region (default 32×32 chunks at the camera).
- Shows pass/fail against the locked thresholds, histograms, and a "compare with previous params" delta.
- **Seed sweep** (up to 16 seeds) is available for column-scope metrics only: biome shares, heights, rivers, lakes.

### 5.8 Debug HUD and bench

**F3 overlay:**
- position, column, section;
- biome (surface and quart), T/H/C/E/W/PV/depth at the feet;
- sky and block light at the eye;
- block state (id, type and properties) and fluid byte under the cursor.

**Performance HUD (4 Hz):**
- FPS and a frame graph, main-thread ms, GPU ms per pass (`EXT_disjoint_timer_query_webgl2`);
- `renderer.info` draw calls and triangles;
- queues per job type and stage p50/p95;
- column-status histogram, slab usage, SAB and heap MB;
- sim TPS and tick ms, edit latency p95, throttle level.

**HUD counts: SP4a** (F3 toggles them; SP10's overlay replaces them): the fps line, columns T/D/L/meshed, section meshes uploaded, draw calls and triangles, position and column, speed, clock and time speed, RD, workers, the section renderer in use and the renderer string (SP4a spec §6.9); SP4b: the streaming counts (per stage done / needed, in flight and queued; revealed columns, `genCap`, dropped and failed columns, the target and the fog's RD, live workers, regions and the GPU estimate; SP4b spec §7.3).

**Toggles:** chunk / section / region borders, wireframe per pass, freeze culling, light false colour, LOD tint.

**Bench route `?bench=<preset>` (SP4b; SP4a's `?flight=sp4a` measures the static world):** a fixed seed and a scripted flight (SP4b: `?bench=medium`, 95 s, plains, mountains and ocean along straight legs at 20, 96 and 384 blocks/s with turns, a hover and a live RD change; SP6a adds the cave scenario, SP7b the reveal leg (LR), SP7c the flood (L15): a closed flooded cave's rim broken into the dry cave net below it through the edit path, then 20 s flying a loop facing the rim while the water moves, with scripted clicks). SP7d re-poses L15 (its approval II, the SP7d spec §10.1): a 64 × 64 × 8 box of finite water (32,768 voxels) pasted into rock through the edit path, the sim left to go quiet, then a voxel of its shell broken into a dry cave net of 379,017 voxels, with the same loop and clicks (amended by SP7d). It downloads JSON (frame p50/p95/p99, max, fill time, draw calls, GPU ms, memory), which the vitest file check G1 asserts.

### 5.9 Controls

WASD; Space (up/jump); Shift (down/sneak); R or double-tap W (sprint; SP5a, Ctrl+W closes the tab); F (walk/fly); M (map: SP4c's overlay, full screen or side by side); I (inspector); P (params); G (settings; SP5b); B (save a place; SP5b); E (creative palette); Q (selection tool; SP5c); Ctrl+C / Ctrl+X / Ctrl+V (copy, cut, paste; SP5c); N (move the selection; SP5c); while placing a paste, the wheel, ↑, ↓ (turn, raise, lower it; SP5c); X (X-ray; SP6a); PageUp / PageDown / Home (the X-ray band; SP6a); L (night vision; SP6a); C (X-ray colours: cave type or cave biome; SP6b); K (mute; SP8c1); F3 (debug); H/F1 (help); 1-9 and wheel (hotbar), Ctrl+wheel and `+`/`-` (fly speed); LMB / RMB / MMB (break / place / pick); Ctrl+Z / Ctrl+Y (blocks while the world owns the controls, the map's settings while the map does; SP5a); Esc (release pointer); T (time speed, SP4a). Audio volumes (SP8c1) and music frequency (SP8c3) live in Settings (amended by SP8c1).

## 6. Testing

### 6.1 Harness and suites

**Harness** (`test/harness/region.ts`): `genRegion({seed, params, cx0, cz0, w, h, upTo:'T'|'D'|'L'|'MESH', order:'spiral'|'shuffled', threads?:1|4, debugTags?})`.
- It runs the **real stage functions and coordinator prerequisite rules** in-process, on a real SAB store (or a plain ArrayBuffer), with `worker_threads` for the thread matrix.
- It returns a `RegionView` (block, fluid, light, fields, biome, tags) plus per-stage timings. The view reads through the store per column and is never stitched into one array (a 32 × 32 region would be about 300 MB; amended by SP3a).
- SP3a's `genRegion` has `upTo: 'T'` only, plus `cache?` and `shuffleSeed?`, and no coordinator prerequisite rules until SP4a (amended by SP3a).
- SP6a: `debugTags` reads the store's `cave` channel and adds the pillar bit (and, for `C7.switchWall`, the `terrain` tap's value per voxel), both recomputed per column by `caveDebugColumn`; the view's `tag` reads the channel with or without it (amended by SP6a).

**References** (`refs.ts`):
- global reference light BFS;
- brute-force visible-face count;
- flood from sky and connected components;
- 3D sky flood and components; a global carver reference (SP6a);
- the raycast visibility reference: DDA rays in cube-map directions from the eye, the sections they enter (SP6b, `harness/refs.ts`) (amended by SP6a and SP6b).

**Region cache** (`cache.ts`): binary dumps keyed by `genKey + srcKey + REGION_CACHE_FORMAT + region + upTo` (SP4a: upTo 'MESH' meshes the cached 'L' region in process and is not cached; format 3 dumps the final light), in `test/.cache/regions`. `srcKey` hashes the generator sources and the format version is bumped when the dump layout changes, because `genKey` does not track code changes made without a stage bump (amended by SP3a). Format 2 stores each column's aux A and then aux B, and the region hash covers aux B too; CI restores `test/.cache/regions` with `actions/cache` before `npm run test:metrics` (amended by SP3b), with a key of its own in each metrics job (amended 2026-10-20: parallel CI jobs). Format 5 adds the final fluid and the generated-fluid layer of the sections D's settle changed (amended by SP7a). Format 6 adds the reveal table's words after aux B when record int 14 (`REC_REVEAL`) holds a slot, and the slot's presence joins the rebuild check (amended by SP7b). Format 7 adds the generated-block layer's sections (amended by SP8b1).

**Suites:**

| command | contents | time |
|---|---|---|
| `npm test` | unit + arch + fast metrics | < 60 s |
| `npm run test:metrics` | 2 seeds, cached | < 5 min, every SP |
| `npm run test:metrics:full` | 8 seeds | SP exit |
| `npm run bench` | vitest bench vs `baselines.json` (each kernel as a ratio to a calibration kernel measured in the same run, ≥ 4096 evaluations per call; `npm run bench:record` writes the baseline on the reference machine); fails on > 30% regression and prints absolute targets | |

Metric values are written to `test/metrics/.out/*.json` for trends. The harness exports PNG slices and map snapshots for the visual review each SP requires.

### 6.2 Governance

- **Thresholds** live in `test/thresholds.ts`. `thresholds.test.ts` compares a hash against `thresholds.lock.json`, so changing one requires `npm run test:accept-thresholds` and a spec amendment. Agents cannot silently loosen a gate. A part may list the metric tiers it gates on (`tiers`, absent = every tier); on the other tiers its value is recorded, never gated, and dropping a tier counts as loosening (amended by SP3b, whose T3 gates on the full tier only).
- **Goldens** (region hashes per built-in preset, per stage; SP3e: `sp3e.region.T.<preset>` and the column points of archipelago and floating_islands) change only via `npm run test:goldens`. A golden change requires a `GENERATOR_VERSION` bump, which a test checks.
- **Dev saves** whose genKey no longer matches open with today's terrain and a notice (§2.7, SP5b).

### 6.3 Unit tests (selection)

- **Hash/RNG:** published vectors; avalanche 50 ± 2% (fmix32 at 100k per bit, hash2/3/4 at ≥ 20k per word and bit); no hash2 reflection pairs; `deriveSeed` bijective in world[0] and collision-free over all schema names × octaves; `nextInt` has no modulo bias (χ² p > 0.01, modulo as negative control).
- **detMath:** acceptance error ≤ 2e-6; design bounds, special values, symmetry, monotonicity, literal bits and a CPython oracle as in the SP1 spec (T-DM1-T-DM7).
- **Splines:** C0 at every knot of every node (1 ulp either side, < 1e-9); C1 at interior knots on a fixture with non-zero tangents; hold semantics; compiled == reference bit-exact; batch == point; knot-raise linearity; validation paths; zero allocation.
- **Packing:** round-trip, and the GLSL defines equal the TS constants.
- **Store:** slab fuzz (4 threads × 100k alloc/free, 0 double allocations); uniform ↔ dense promotion; refcounted proto/final sharing.
- **Compiler:** DAG validation errors carry the node path; compiled == reference bit-exactly on 100k points for every built-in preset.
- **Scheduler** (SP4a: nearest-first, prerequisites, stale results; SP4b: cancel, zero allocation, throttle; SP4c: Apply; amended by SP4a and SP4b):
  - nearest-first;
  - no D before 3×3 T, no L before 3×3 D, no mesh before 3×3 L;
  - stale epoch, version or `meshSeq` results are dropped;
  - cancel on leaving range;
  - `update()` without movement allocates 0;
  - old meshes are kept on Apply (SP4c);
  - the throttle reacts to a simulated frame p95.
- **Fluid rules:** diamond of radius 7; fall; permanent source; finite volume and thin layers; drain and recede (SP7c); reactions (SP7e); the settle distance cap.
- **Lightmap:** (0,0) = the light floor: > 0 and ≤ 0.3 × the midnight sky-15 texel's luminance at every β, with night vision off (SP6a); block light independent of time; phases match the sign of sun elevation.
- **Rendering setup:** colour-space assertion; glass meshed in the cutout pass; the fog shader uses `length(viewPos)`; water (a fluid byte on air) has effective opacity 1 and no collision, is meshed in the translucent pass, and sky light 3 blocks under open still water is 12 (amended by SP4a).
- **Mesher AO:** the per-vertex 3-sample table [1, .8, .6, .45] and the diagonal flip (quad split chosen by AO sums) on canned 3×3×3 neighbourhoods.
- **FPS limiter:** ≥ 59.5 fps at cap 60 on simulated 60 Hz timestamps.
- **Physics:** swept, step-up, swim, sink in water, unloaded ≠ solid.
- **Presets:** migrations via an injected v1 → v2 list, patch over the profile, reserved names, import order and error paths, import loads, export writes the current draft.
- **Session:** the typed seed is used; "same seed" regenerates the same world; URL round-trip.
- **Invalidation:** stage-run counters per scope (U1).
- **Persistence:** codec, `.wiworld` and fault-injection round-trips (E1-E7).
- **Resource-pack manifest:** fallbacks and overlays.
- **Painters** (the SP8a spec §2.4, for every tile and variant but for the exceptions named there; amended by SP8a): a fingerprint of the bytes; mean within 10/255 per channel of the tile's target, and within 12/255 in linear light; the variants' means ≤ 2/255 apart and their pixels ≥ 1/255 apart on average; the step across any edge ≤ 1.2 × the mean step inside plus half a level, for turned tiles after each quarter turn too; ≤ 12 colours a tile, 16 where two materials meet; one variant is enough for torch and ladder.
- **Block states:** property table round-trips; `rotateState` for every property kind; placement orientation from yaw/hit point; connection-derived fence/pane/stair shapes from neighbour masks; box-model culling against `FULL_FACES`; collision and raycast against boxes.
- **Audio:** DSP generators, by a fingerprint of every key and variant in `test/sounds.lock.json`, with each sound's level, peak, ends and likeness to the chosen one; the blocks' table over every state; steps and edits on scripted walks; the director's weights for canned scenes and the moments of the loose sounds over 10 simulated hours; `sound/engine` on a false AudioContext: `resume()` on the first click, keydown or pointer lock, which clears the sign on `running`, mute, a hidden tab and every end; the sound-pack manifest's fallbacks and the music's schedule per frequency setting (SP8c3) (amended by SP8c1).
- **Palette:** every placeable type and state is reachable through the grid and variant picker; assigning writes the active hotbar slot; hotbar round-trips by type name per world.
- **Selection** (SP5c): the clipboard codec and its remap by state key; positions and states turned together (four turns the identity, the provisional boxes turned); the paste batch (changed cells only, the move's merge, bounds and refusals); the history's caps.

### 6.4 Metric tests (IDs; thresholds locked)

| id | metric | threshold |
|---|---|---|
| N1 | climate CDF-uniformity: per (seed, field) KS D of u vs U(−1,1), 16 seeds × 50k random points in [−2^19, 2^19)²; per-seed \|sd(z) − 1\| | ≤ 0.015; ±2% |
| N2 | \|r\| between schema noises at the same seed, and f([b,0]) vs g([b+k,0]), k = 1..64, n ≥ 100k random points | ≤ 0.02 |
| N3 | aperiodicity: mean\|f(p) − f(p+P·λ0·e)\| for P ∈ {256…4096}, e ∈ {x, z, xz} (+y), all noises incl. single-stack | ≥ 0.9 × random-pair mean |
| N4 | origin: sd of each field at (0,0) over 64 seeds / spawn | ≥ 0.8 × global sd; most common spawn biome ≤ 30%; ≥ 8 distinct spawn biomes; spawn on land 100% |
| N5 | 16-bin gradient-direction histogram (central differences, h = λ_min/128), max/min, noises with ≥ 2 lattice terms; horizontal plane and vertical plane of 3D noises, the vertical one in lattice coordinates (the gradient of z3(x, y / yScale, z), so a noise with yScale ≠ 1 is not failed by construction; amended by SP3b) | ≤ 1.15 each |
| N6 | lattice zeros: P(\|z\| < 1e-6) at integer points and 4×8×4 corners, incl. adversarial single-stack small-λ defs | ≤ 0.1% |
| T1 | land heights: largest 10-block band / p5..p95 span / share y > 120 / share y > 200 | ≤ 25% / ≥ 60 blocks / ≥ 6% / ≥ 0.5% |
| T1lowland | share of land columns with offset0 in [66, 76) on the pure offset (SP2a) | ≤ 40% |
| T2 | land columns with ≥ 2 solid→air transitions above surface − 30 (pre-cave) | ≥ 1.5%, ≥ 10% in peaks/windswept (amplified: Z1) |
| T3 | P(\|Δh\| ≥ 4 across a border between two lowland biomes) / P(within those biomes), stratified by the pair's biomes (SP3b spec §8.2); gates on the full metrics tier only, fast and quick record it | ≤ 1.5 |
| T4 | ocean floor sd per 256² / exposed bedrock under water / floor ≤ −50 (SP7a: the floor is the pre-cave sea bed, the highest voxel solid or tagged, so a cave opened through the bed is not read as the floor; the SP7a spec's rulings R24; amended by SP7a) | ≥ 3 / 0 / 0 |
| T5 | surfaceEst vs true top (single-surface, no canopy); SP3b: `surfaceEst3` vs the voxels' true top at land positions with exactly one solid→air transition above y −56 (amended by SP3b); SP6a: vs the pre-cave top (the top of the `precave` tap's run over the true top), the surface's cave holes being C9's (amended by SP6a) | median ≤ 1, p90 ≤ 2, p99 ≤ 6 |
| T6 | spline gain: raising a knot by 10 blocks, `gain = ΣΔoffset_col / Σw_col` over columns with w_col > 0 (w_col = product of Hermite value-basis weights along the knot path, tangents fixed), one knot per depth | 10 ± 1.5 |
| T7 | steep continuity: border/interior gradient ratio | 0.9-1.1 |
| T8 | per-axis relief in the default profile: sd of land `offset` from varying E_u over [−1,1] (resp. W) at sampled C, W (resp. C, E), on the column-stage point path | E ≥ 10 blocks / PV ≥ 10 blocks |
| B1 | surface biome shares; per profile: archipelago's ocean family 55-80 % with its own parts (`B1.presets`; its minShare floor is 0.25 %, a per-profile floor decided by the user); amplified and floating_islands share the default's B1 inputs (amended by SP3e) | each ≥ 0.3% (rare ≥ 0.1%); largest land biome ≤ 16%; ocean family 25-45%; exact ties 0; outside all boxes ≤ 2% |
| B2 | rivers: water at surface / median connected length / share of land / river-biome columns without surface water (SP2a's 2D statement, kept 2D by SP3b) / river components ≥ 300 blocks that touch ocean water / gorge columns cut ≥ 8 blocks below offset0 per 100 km² of land with offset0 ≥ 120. SP3c's voxel river check `riverChannelWater`: among positions whose nearest quart corner is river-wet and whose bilinear `offset` < 63, the share with water above their top, ≥ 85 % (approved by the user; 94 % of the dry positions are channel-margin tops at y 63-64, so the 2D 95 % does not carry over to the voxels; amended by SP3c) | ≥ 95% / ≥ 300 blocks / 2-7% / 0 / ≥ 50% / ≥ 1 |
| B3 | cave biomes per 8×8 km. SP6b's parts: `lushMin`, `dripstoneMin`, `abyssMin`, the smallest share of cave air (tagged air with no fluid, counted under its cave biome) over the 4 × 4 windows of 8 × 8 km of the default profile's T1 scatter / `windowAir`, the smallest window's cave air (an insufficient sample fails); over the caves passes' 32 × 32-chunk regions, per job, the part the worst job's (the default, presets and biomes jobs, decided from the tuning's dry run; the biomes job's lush, dripstone and abyss \| plain pairs need 2,000 border faces each): `borderLattice`, the border faces between face-adjacent cave-air voxels of different biomes on the planes ≡ 0 (mod 4) over the mean of residues 1-3, per axis, the ratio farthest from 1 / `straightBorder`, the share of border edge length in axis-aligned straight runs ≥ 8 on every 4th horizontal layer / `flatBorder`, the border faces in axis-aligned planar patches ≥ 4 × 4 over all border faces / `abyssRockStraight`, the abyss rock's boundary edges between vertically adjacent exposed wall voxels (abyss rock against other rock) in straight runs ≥ 8 along x or z, over all such edges (the biomes job; the default job records it, its regions holding no abyss rock on a wall) / `zonePeriodicDip`, the picker alone on a 64-block lattice over 64 × 64 km at depths 0.3, 0.6 and 1.1, per biome indicator and axis the smallest over lags L ≥ 1,024 of the indicator's lag ratio at L over its largest at the lags below L (the biomes job; recorded beside it: `zoneAperiodicity`, `zoneClarkEvansMin` and `zoneClarkEvansMax`, `zoneSizeSpread`; the user's choice) (SP6b, its spec §12.1-§12.2; amended by SP6b) | lush, dripstone, abyss each ≥ 0.5% of cave air / ≥ 50,000 voxels / 0.9-1.1 / ≤ 10% / ≤ 5% / ≤ 10% / ≥ 0.9 |
| B4 | hot/cold columns in windswept or spruce / snow in desert / coast-band land columns that are beach, stony shore or snowy beach / land-biome tops below sea level outside rivers and lakes. SP3c's voxel parts: `snowInDesert` (desert land tops that are snow_block), `coastBandBeachVoxel` (coast-band land tops that are sand, red_sand, gravel or stone, or snow_block at a snowy_beach position) and `landTopsBelowSea` (land-family positions with water above a floor below 63, outside lake, lake-rim and river-wet corners); the 2D parts stay (amended by SP3c); SP7f (its spec §6.6, §8.2, approval II): `landTopsBelowSea` leaves out the positions filled only by the coast's fill (the nearest corner's 2D level gives no water there and no water voxel above the floor is cave-tagged), its bound kept, and `filledHollowShare` counts them, gated on every tier at the worst reading of the three tiers × 1.15, the largest pond and the dry share left recorded (amended by SP7f) | < 1% / 0 / ≥ 70% / ≤ 1% / ≤ 0.023 |
| B5 | lakes per km² of land / share with Lw ≥ 70 / lake water with air horizontally adjacent (SP7a: read on T, recorded, not gated, the user's, the settle's spill into a rim's breaches carrying its intent, `B5.lakeSpill`; the SP7a spec's rulings R24; amended by SP7a) | 0.2-2 / ≥ 30% / 0 |
| C1 | cave void / underground (y −56..surface − 8). SP6a's parts: `voidShareMin` / `voidShareMax`, the lowest and the highest profile's share of tagged voxels among the voxels in y −56 … the pre-cave top − 8, over the default and large_biomes regions (amended by SP6a); SP6b's `caveHeavyMin` / `caveHeavyMax`, cave_heavy's share over its regions in the caves-biomes job (two at seed 42 on quick, eight on full), recorded from SP6b, gated in SP12 (amended by SP6b) | 5-15%; cave_heavy 10-22% (recorded from SP6b, gated in SP12) |
| C2 | sky-connected components reaching ≥ 8 below the pre-cave top / sky-connected share of cave air within 40 blocks of the surface. SP6a's parts: `skyComponents` (per km²) / `skyShare`, over the 3D components of tagged air (amended by SP6a) | ≥ 20 per km² / ≥ 20% |
| C3 | per-type volume share (debug tags) / pillars / ravines. SP6a's parts: `cheeseShare`, `spaghettiShare` (3D + 2D), `noodleShare`, `carverShare` (worm + ravine + underground worm), `entranceShare`, each kind's share of the tagged voxels (the `cave` channel) / `pillars`, the 128 × 128-block tiles holding a pillar-bit voxel / `ravines`, `ravinesSky`, the ravine sources carving ≥ 1 voxel, per km² (sky-exposed: one carved voxel sky-connected) / `maxShare`, the largest single kind's share (the SP6a spec D34) (amended by SP6a) | cheese ≥ 20%, spaghetti ≥ 10%, noodle ≥ 0.5% (2% until the SP6a user's check, R31), carvers ≥ 10%, entrances ≥ 2%; pillars in ≥ 90% of 8×8-chunk blocks; ravines ≥ 10/km² (sky-exposed ≥ 3/km²); the largest kind ≤ 70% |
| C4 | carve per 16-block y band −56..40 / largest single y of large-component floors. SP6a's parts: `bands`, the lowest band's carve rate of the underground voxels / `floorPeak`, the largest share one y holds of the floors of components ≥ 10,000 voxels (amended by SP6a) | ≥ 2% each / ≤ 10% |
| C5 | largest component / land columns with carved voxels / median thinnest axis. SP6a's parts: `largest`, the worst region's largest component over its void, gated on quick and full (fast's 16 × 16-chunk regions read it high by their size, the SP6a spec's Threshold log) / `landCarved` / `thinnest`, the median local thickness of the components ≥ 64 voxels that are not mostly noodle (more than half their voxels noodle; noodles are about one voxel wide by design; the SP6a spec's ruling R32, the user's) / `thinnestByKind`, the median thinnest axis of the components mostly cheese over that of those mostly spaghetti 3D (amended by SP6a) | < 60% of void / ≥ 60% / ≥ 4 / ≥ 1.5 |
| C6 | lattice-plane bias: within each 16-block band, the carve rate per lattice residue (y mod 8, x and z mod 4) over the band's mean, the largest over residues and bands (SP6a: `latticeBias`, in place of the max y-plane carve rate over the mean; amended by SP6a); each y residue is read over its lattice-neutral local mean instead of the band's (the rows' carve rate averaged over y − 4 … y + 4 with weights ½, 1, 1, 1, 1, 1, 1, 1, ½ ÷ 8, one period of 8: a period-8 bias reads as over the band's mean, a depth ramp inside a band reads 1), a measurement correction of SP6a's intent "so depth variation is not read as lattice bias", which the rock floor's ramp inside the band −56 … −41 defeated (1.67 on fast as SP6a read it); SP6a's reading is recorded beside it (`latticeBiasAsDefined`) with a floor-face check (`floorFaceLattice`, recorded, not gated); on this reading the 1.1 is ≤ 1.09 (the SP6a tree reads 1.10 on fast and 1.11 on quick, 1.17 and 1.12 as SP6a read it) (SP6b: ruling U1, the user's; amended by SP6b) | ≤ 1.1 (1.25 at SP6a (R21), 1.1 pending (SP12, with the structural levers)) |
| C7 | abrupt cuts (SP6a), its construction parts, gated from SP6a: `carverReference`, interior voxels where the stage's carver-tagged set ≠ the global carver reference's / `reachOverflow`, over 100,000 sources per kind at the defaults and with every carver leaf at its static maximum, paths whose voxel reach (each ellipsoid's centre widened by its own radii) leaves the chunks within R of the source chunk / `endTaper`, over 100,000 sources per kind, path ends (branch points and the start room excluded) whose last ellipsoid is larger than any of the 4 before it or than the path's median / `islandCapAir`, cave air at y ≥ 176 in the floating_islands region (gated on quick and full); its tuning parts, gated from SP6a's tuning: `borderPlaneRatio`, cave-wall faces on the chunk-border planes over those on the planes of the same lattice residue inside the chunk / `verticalStep`, the largest step of the 3-layer smoothed carve rate between adjacent y (default and presets) / `flatWallShare`, cave-wall faces in axis-aligned planar patches ≥ 6 × 6 faces (default and the archipelago sea floor) / `switchWall`, the walls' share in the shell \|T − 8\| < 1 over the shell's share of the rock / `waterWall`, water voxels horizontally adjacent to tagged air, per km² (default and archipelago), read after settle, over truncated fronts with a dry target (no abyss stop, the SP7a spec's rulings R23) (SP7a: the settle reference's fluid on the caves regions' interiors, falls and spill rims excluded; SP6a's count recorded as `waterWallAny`; recorded, not gated, in SP7a, SP7f owning its final definition and bound (→ SP7f), the SP7a spec's rulings R24, the user's); `verticalStep`, `flatWallShare` and `waterWall` are regression guards at the measured worst × 1.15 (the SP6a spec proposed ≤ 1.5, ≤ 0.5 % and ≤ 1), their definitions handed to SP12 (R21) (amended by SP6a); SP6b's bottom parts (the rock floor, its spec §12.3), per group, the worst group's: `bottomPlane`, the flat floor faces at y −63 over all flat faces / `bedrockExposed`, the cave-air voxels face-adjacent to a bedrock voxel / `bottomFloorSpread`, over the cave components ≥ 10k voxels with floor faces at y ≤ −40, the 10th-90th percentile range of the y of their floor faces at y ≤ −32, the median, in blocks / `bottomFlatRatio`, the share of flat floor faces (in ≥ 6 × 6 patches) among the wall faces at y ≤ −40 over the same share at y −39 … 0, a regression guard at the measured full-tier worst × 1.15 (1.78 × 1.15), gated on quick and full (fast's two 16 × 16 regions read it high by their size), re-judged in SP12 (the user's; amended by SP6b); SP7f's parts (its spec §8.2): `waterWall` on the rule itself (the whole region's settle: any stream with open cave air beside it that it should have entered, whatever bit 6 says), gated 0 from SP7f (a TIGHTEN of 3.3 per km²) / `extraVoxels`, D's output on every profile, open air included, bit 6 aside, against the whole region's settle: water that should not exist, fuller than it should be or the wrong fluid, every tier / `seamColumns`, `seamVoxels` and `seamFronts`, the same comparison's columns that differ, voxels missing or weaker and cut fronts, each read as its count over the count pinned for its group and tier in `SEAM_PINS` (`test/thresholds.ts`, under the lock: the final build's reading × 1.15 and at least one above it; quick, default / presets / biomes, 16 / 8 / 23 columns, 1,093 / 514 / 2,413 voxels, 9 / 7 / 11 fronts; full 21 / 51 / 43, 1,810 / 6,303 / 4,407, 14 / 50 / 24), gated on quick and full (amended by SP7f); the presets' 7 fronts on quick are the reading with contact rock, 6 before; `extraVoxels` is read as the voxels above the count pinned there for its group and tier (`extra`; default / presets / biomes, fast 0 / – / 152, quick 99 / 40 / 189, full 138 / 41 / 326), what contact rock leaves at the chunk borders: one bound per tier, at its worst group, the user's of 2026-12-31 (full is a sum over nine regions, the worst single one still 152); with the contacts off every pin counts as 0; the seam parts compare D with the whole region in rounds with the contacts (`wholeDecorate`), and the contact rock that differs is recorded beside them, not gated (amended by SP8b1) | 0 / 0 / 0 / 0 / 0.9-1.1 / ≤ 8.1 / ≤ 3.7% / ≤ 2 / 0 (≤ 3.3 per km² before SP7f) / ≤ 1% / 0 / ≥ 6 / ≤ 2.05 (quick, full) / 0 above its pin / ≤ 1 each over its pin (quick, full) |
| C8 | aperiodicity and spread (SP6a): `aperiodicity`, at y −40, 0 and 40, the mean \|m(p) − m(p + L·e)\| of the tag for lags L of 16, 32, 64 … over the random-pair mean, the smallest / `typeMixVariation`, the median Jensen-Shannon divergence of C3's shares between edge-adjacent 128 × 128 tiles / `sizeSpread`, the log-sd of the component volumes ≥ 64; `aperiodicity` and `sizeSpread` read 32 × 32-chunk regions, so are gated on quick and full; `aperiodicity` and `typeMixVariation` are regression guards at the measured worst × 0.85 (the SP6a spec proposed ≥ 0.9 and ≥ 0.05), and `largeShare`, the share of 32 × 32-chunk regions holding a component ≥ 50k voxels (proposed 10-40 %), is recorded, not gated (it reads 1), their definitions handed to SP12 (R21) (amended by SP6a) | ≥ 0.63 / ≥ 0.021 / ≥ 1.5 |
| C9 | entrances (SP6a): `nearestEntrance`, the p90 over 256 land positions per region (not river) of the horizontal distance to the nearest C2 opening (default and presets) / `entrancesMax`, C2's count per km², gated on quick and full (fast's two 16 × 16-chunk regions quantise it) (SP7a: an opening is a C2 component's voxel face-adjacent to untagged air holding no fluid, and `entrancesMax` counts the C2 components holding one, so a cave opened through the sea or a river bed, sky-connected only through the water, is no entrance; C2 keeps it; the SP7a spec's rulings R24; amended by SP7a) / `holedSurface`, land positions whose pre-cave top voxel is tagged (default and presets) / `thinRoof`, land positions with tagged air within 3 blocks under a solid true top; the user accepted these bounds with the measurements at SP6a's tuning (the SP6a spec D4, R21) (amended by SP6a) | ≤ 192 / ≤ 150 per km² / ≤ 2% / ≤ 5% |
| A1 | dry share of cave air below y 63 not connected to sea or rivers. SP7a: `dryShare`, over the caves regions' interiors (2 chunks in from the edge) read after the global settle reference over each region's T (`harness/refs.ts`' `referenceSettle`), per group, the worst group's: among the tagged non-solid voxels at y ≤ 62 not connected (3D, through tagged non-solid voxels and fluid voxels, all at y ≤ 62: untagged air never links two caves) to sky-open water at positions whose `surfaceWaterLevel` is 63 (sea or river; read from the proto by D19's rule: untagged water at y 63 and none at y 64), the share with no fluid after settle; recorded on T alone and per region; gated from SP7a's tuning on every tier (amended by SP7a) | ≥ 40% |
| A2 | fluid voxels unsupported below or sideways after settle, **counting unsettled** / unsettled share. SP7a: over the caves regions' interiors after the global settle reference, per group: `unsupported`, the fluid voxels the settle's rules (`fluidRules.ts`' `ruleOffers`) would change in one application (a level a feeder would lower, a missing fall, a spread into a passable voxel), counting unsettled ones, over all fluid voxels / `unsettled`, the unsettled share (bit 6 outside the water/lava contacts); recorded by origin (sky-open, aquifer, spring: `harness/refs.ts`' `referenceSettleOrigins`) and per km², the contacts apart (`A2.contacts`, SP7e's reactions); SP7c: `permanenceMismatch`, the runtime water classes against a harness reference per class, gated 0 for spring, sea, river and tagged (cave) water with the flow classes recorded; `connectSearchAtBound` and `farSeaCaveShare` recorded over the caves regions; `classifyParked` recorded in DT1's run; `unsupported` and `unsettled` gated from SP7a's tuning on every tier; SP7d: `farSeaCaveShare` gated 0 on quick caves (0 by construction under R-A′); SP7f (its spec §8.2): `flowClass`, the permanent generated flow the runtime reads as finite, gated 0 on every tier; `unsupported` and `unsettled` kept, though with no limit they have nothing left to read (C7's seam parts and `F1.restState` do their work); SP7e (its spec §9.1, §15): `permanenceLava`, the generated lava voxels, standing and flowing, whose runtime class is not the reference's by R-A′ or is missing, gated 0 on quick in the biomes group and on full in every group; `contacts` recorded until SP8b1 (amended by SP7a, SP7c, SP7d, SP7f, SP7e); SP8b1 (its spec §6): `contacts`, redefined, the lava voxels that touch water in D's output, over three windows, gated 0 on quick and full (the old count, of bit 6's marks, stays in `.out` as `contactMarks`) (amended by SP8b1) | ≤ 0.1% / ≤ 0.1% of fluid voxels; the four permanence parts 0; `farSeaCaveShare` 0; `flowClass` 0; `permanenceLava` 0 (quick, full); `contacts` 0 (quick, full) |
| A3 | 32×32-column harness regions with lava below −54 / aquifer lava above −10 / lava with support / regions where lava touches sky-connected cave air. SP7a: over the caves regions' interiors after the settle reference, per group: `lavaBelow54`, the share of the tagged voxels at y < `aquifer.lavaLevel` (the layer the floor rule fills; the SP7a spec's rulings R23) holding lava, pooled, its population recorded beside it (an empty population reads NaN, recorded as vacuous, not a miss; D31) / `aquiferLavaAbove10`, lava from aquifer cells above y −10 (the proto's tagged lava; springs are untagged), 0 by construction, gated from SP7a / `lavaSupported`, the lava voxels with a solid or lava voxel below (falling lava counts as supported) / `lavaSkyRegions`, the regions where lava touches C2's sky-connected cave air; the three gated from SP7a's tuning on every tier (amended by SP7a) | ≥ 50% / 0 / ≥ 99% / ≥ 25% |
| A4 | aquifer water bodies per 32×32-column harness region. SP7a: `aquiferBodies`, the 3D components of water voxels after the settle reference with a voxel of the region's interior below its position's pre-cave top and no sky-open (untagged) proto water, per region, the fewest; gated from SP7a's tuning on every tier (amended by SP7a) | ≥ 1 |
| A5 | springs and falls: visible waterfalls per km² of steep land / lava falls per 100,000 abyss cave-air voxels / island falls per km² of island area / springs on chunk borders over springs ÷ 60/256 / aquifer water voxels of the abyss nibble / water springs with a truncated front over water springs. SP7a: over the caves regions' interiors after the global settle reference, per group over the group's own regions of each part: `waterfalls` on a fixed default-profile sample of seed '42' holding steep land, not the regions (the lattice chunks (4a, 4b), a, b in −240 … 239, whose column sample holds steep land; the SP7a spec's rulings R20 correction; a visible fall a water spring's outlet with no block above it and a straight fall ≥ 8; steep land a position whose column sample reads `steep` ≥ 1.2 and `offset` ≥ 80) / `lavaFalls` the biome region's and every region's with ≥ 50,000 abyss cave-air voxels (a fall ≥ 4) / `islandFalls` floating_islands' (island area the positions holding a solid run whose bottom ≥ 181) / `borderRatio` every region's / `abyssWater` 0 by construction (the proto's water there; the settle's, which may fall into the abyss since the SP7a spec's rulings R23, recorded as `waterIntoAbyss`), gated from SP7a / `springsTruncated` the default group's and the presets group's amplified region (a spring's voxels by its lone front, truncated when one carries bit 6 outside the water/lava contact set, as A2's unsettled); from SP7a's tuning `waterfalls`, `islandFalls` and `springsTruncated` (in the presets group, whose amplified region holds the water springs; the default group's regions hold none) gated on quick and full; `lavaFalls` at the user's ≥ 0.6 in the presets and biomes groups (those holding its sample) on every tier, and `borderRatio` only in a group holding ≥ 50 springs (the presets group, on full; the user's sample-size rule, the bound unchanged), the SP7a spec's rulings R24; recorded beside them `clarkEvans` of the visible falls, `waterIntoAbyss`, `abyssWaterFace`, `adjacentSprings` (added by SP7a); SP7f (its spec §6.4, §8.2): a spring is placed only when its lone run, settled with no cap, stays inside its 3 × 3 less one block and no column receives more than 700 voxels from its own column's springs (a water spring also by SP7a's prediction, kept as a density rule), and `springsTruncated` counts the springs of the three kinds whose lone run leaves their 3 × 3, over those springs (a run no longer sets bit 6), its bound unchanged (amended by SP7f) | 25-100 (the user's 50) / ≥ 0.6, the user's (SP7a) / ≥ 2 / 0.8-1.25 / 0 / 0, the user's (SP7a) |
| A6 | surface lava lakes (SP8b1, its spec §4.7, §6): `misplaced`, the lake lava unsealed, touching water or at a position whose surface biome is not one of the five / `perKm2`, the lakes per km² of those biomes, over ≥ 100 expected lakes; both on quick and full (amended by SP8b1) | 0 / 14 to 28 |
| S1 | buried surface blocks / grass at sky 0 / surface y mod 16 χ². SP3c's parts: `buried` (grass_block, snow_block or red_sand with a solid voxel directly above); `grassNoSky` (grass_block off the sky-open run, threshold 0) in place of grass at sky 0 until SP4a's light exists (SP6a: `grassSky0` gated from SP6a and `grassNoSky` stays beside it, the SP6a spec D33; amended by SP6a); `ymod16`, the χ² independence of the land top's y mod 16 and its soil depth (SP3c spec §5.2), which targets §6.5's banding (the tops' heights are the density's, not flat mod 16) (amended by SP3c). The grass at sky 0 part (`grassSky0`) is recorded from SP4a and gated from SP6a (amended by SP4a) | 0 / ≤ 0.1% / p ≥ 0.001 |
| S2 | deepslate share of stone below 0 / above 8 / bedrock at −64 (SP3c's parts `deepslateBelow0`, `deepslateAbove8`, `bedrockFloor`, over stone-like voxels: stone and deepslate; amended by SP3c); the SP6b blocks leave `deepslateBelow0`'s counts (moss_block, dripstone_block, the abyss rock and ash are neither stone nor deepslate, and the abyss's strata place no stone; amended by SP6b) | ≥ 95% / ≤ 1% / 100% |
| S3 | ice or snow not sky-exposed / snow at or above snowline(T) / still water under open sky with T_eff below `surface.snowline` − 0.024 (the width of the edge's wobble) that is ice / frozen ocean and frozen river positions that T tops with source water, with an ice top. SP3c's snowline parts: `snowNoSky` (snow_block off the sky-open run) and `snowAboveLine` (non-cliff land tops with T_eff(y_top) < snowline that are snow_block) (amended by SP3c); SP8b1's ice parts (its spec §6), on quick and full: `iceNoSky` (ice off the open sky, and ice at or above the snow line), `iceShare` (the third) and `iceBiomeWet` (the fourth; the share over those biomes whole, dry snow banks among them, is recorded as `iceBiome`); snow layers go to SP8d (amended by SP8b1) | 0 / ≥ 90% / ≥ 95% / ≥ 90% |
| O1 | the ores, on quick and full (SP8b1, its spec §6): `present`, the 4 × 4-column blocks that hold each ore, where its band holds ≥ 500 stone or deepslate voxels a column / `iron`, voxels per column / `outOfBand`, the ore voxels outside their row's band, 6 blocks allowed / `diamondBelow16`, the diamond below y 16 / `pattern`, the vein centres by x, z and y mod 16 (χ²), y against the band's own shares / `visible`, the ore blocks in sight, the mean per land column of the default profile over at least 6 seeds (amended by SP8b1) | ≥ 95% / ≥ 30 / 0 / 100% / p ≥ 0.001 / 5 to 10 |
| O2 | abyss mineral: 8×8-column blocks containing abyss cave air that contain the mineral / mineral voxels outside the abyss cave biome | ≥ 90% / 0 |
| V1 | forest Clark-Evans R / VMR at 64-block quadrats / (x mod 5, z mod 5) residues | 0.9-1.2 / > 1.2 / χ² p ≥ 0.01 |
| V2 | floating trees / buried trunks / missing canopy voxels across borders | 0 / 0 / 0 |
| V3 | border-strip (x mod 16 ∈ {0,15}) vs interior density of trees and decorations | 0.85-1.15 |
| V4 | realised vs declared per placed feature (incl. glow lichen) | ±20% |
| V5 | trunk height vs (x+z)&3 | χ² p ≥ 0.01 |
| V6 | `vegetation.enabled = false` | 0 trees, 0 plants |
| X1 | villages per 100 km² / start x mod 16 / piece overlaps / median pieces per village | ±35% of analytic / χ² p ≥ 0.01 / 0 / ≥ 8 |
| X2 | rigid floor cells supported / clearance above / starts below surfaceEst − 4 | ≥ 95% / ≥ 95% / 0 |
| DT1 | region hash: spiral vs shuffled, 1 vs 4 threads, cold vs warm, 2 runs, goldens. SP4a: the lit region hash over threads and orders (`DT1.light`) (amended by SP4a). SP7a: `settleReference` counts the voxels of the interior 6 × 6 columns of three 10 × 10-chunk settle windows (a coast with its spills and a flooded cave border, a water/lava contact, a stream over a pool the settle made) whose final fluid, each column decorated from its own 3 × 3, ≠ the global settle reference over the window's T (`harness/refs.ts`' `referenceSettle`: the same `fluidRules.ts`, no window); `settleIsolated` counts a column decorated alone whose final fluid ≠ the window's; `DT1.light` re-asserted on the first settle window (amended by SP7a). SP7c: `simDiffs`, the sim's DiffStore and pending ticks after a scripted edit list, over orders, threads, warmth and a mid-run reload (amended by SP7c). SP7f (its spec §8.2, approval III): `settleReference` compares each interior column with the slow reference settled over the **same 5 × 5 window**, no longer the window's whole T, over the three windows and a fourth, column (−11, −9) of large_biomes '42' (`EDGE_SETTLE_WINDOW`), which exercises the edge rule; it can no longer show that the window is big enough, which C7's seam parts do (amended by SP7f). SP7e (its spec §15): `simLavaDiffs`, the same as `simDiffs` over a second region with lava, a reaction and films that dry, of three runs of 400 ticks (straight; shuffled on 4 threads; saved and reloaded at tick 109) those that differ from the first, on quick and full (amended by SP7e). SP8b1 (its spec §6): `blocks`, D's final blocks and fluid over orders, threads and columns decorated alone, the voxels that differ; `settleReference` compares with `referenceDecorate` (the rounds with the contacts, then the ice), its bound unchanged; the windows are four, the last a warm coast, since the cold one freezes, and the edge one (amended by SP8b1) | exact |
| DT2 | probe == bulk / compiled == reference / batch == point (column stage, at quart corners). SP3b's parts: `probeBulk` counts voxels whose probe solidity differs from the block, and voxels the bulk evaluated where `Object.is(probe, bulk)` fails; `compiledReference` counts corner and voxel values where compiled ≠ reference; batch == point stays a unit test (amended by SP3b). SP3c: `probeBulk` compares probe solidity with block ≠ air (palette blocks are solid); `surfaceProbeBulk` counts voxels whose `surfaceProbe` state ≠ the stored block, and `surfaceReference` voxels where the compiled surface rules ≠ the reference evaluator (amended by SP3c). SP3d: `editedDensityReference` and `editedSurfaceReference` count compiled ≠ reference on edited trees (amended by SP3d). SP3e: the four exactness parts, non-finite values, heightmaps and feature-column searches on the presets (`DT2.presets`) (amended by SP3e). SP6b: `caveBiomeProbe` counts tagged voxels whose stored cave biome (bits 4-7 of the `cave` byte) ≠ `caveBiomeAt`, and quarts holding a tagged voxel whose `caveBiomeQ` ≠ 1 + the biome most of their tagged voxels get from `caveBiomeAt`; the surface parts (`surfaceProbeBulk`, `surfaceReference`, `editedSurfaceReference`) are re-asserted with `caveBiome` and `strata` (amended by SP6b). SP7a: `probeBulk` compares the stored solidity with `terrainSolidAt` (the density probe's solidity, or a tagged voxel the aquifer makes a barrier) and `tagProbe` reads 0 where `barrierAt` holds (barriers clear the tag); `aquiferProbe` counts the checked voxels T left non-solid, tagged and untagged, whose stored proto fluid byte ≠ `fluidAt` (both of T's fluid rules are point functions; spring voxels excluded) (amended by SP7a) | 0 mismatches / bit-exact / bit-exact (tightened by SP2a) |
| R1 | hidden seam faces emitted / visible faces missing vs brute force; SP8a: also over a hand-built fixture, with plants, leaves, glass and ice beside a spring's flow (amended by SP8a); SP6b: `xrayBiome` counts the X-ray faces whose `biome` bits (the `xray` word's bits 7-10) ≠ the cave biome in bits 4-7 of the `cave` byte at their hollow voxel (the film's ≠ 0), over both meshings of R1's sites (amended by SP6b); SP7a: `xrayFluid` counts the X-ray faces whose `fluid` bits (the `xray` word's bits 11-12) ≠ the fluid type of their hollow voxel (the film's ≠ 0), over both meshings of R1's sites (amended by SP7a); SP8b1: the sites' fixture also holds a frozen patch, and `xray` takes its film in, since the surface film covers ice (amended by SP8b1) | 0 / 0; `xrayBiome` 0; `xrayFluid` 0 |
| R2 | greedy quads per visible face (AO on / off) | ≤ 0.85 / ≤ 0.55 (retuned from 0.6 / 0.35, which came from 09's nearly flat terrain, to SP3b's density terrain by the user's decision of 2026-10-22, §4.4; re-baselined at SP6a and SP8b1 (amended by SP8b1); amended by SP4a). SP6a's re-baseline: re-measured with caves, 0.775 / 0.484 on quick, the bounds kept (amended by SP6a) |
| R3 | wrongly culled sections vs raycast reference / culled from an underground camera. SP6b's parts, in the caves-biomes job over its regions (`cave_heavy`'s on quick and full, and the biome region): `wronglyCulled`, the sections the raycast reference (§6.1) sees from a pose that cave culling's settled walk does not draw, over the tier's poses (fast 8, quick 32, full 64); `popIn`, the sections the reference sees at a frame that the draw rule hides at that frame, over five pose paths replayed frame by frame with the walk sliced at 2,000 pops a frame (a walk through a doorway into a cavern, flight at two sections per walk, flight y 300 → 400 → 300, a teleport, a wall dug open into a sealed cave); `culledUnderground`, 1 − drawn non-empty sections / non-empty sections in range pooled over the underground poses, gated from D25's culling checkpoint on every tier (SP6b, its spec §12.4-§12.5; amended by SP6b) | 0 / ≥ 50%; `popIn` 0 |
| R7 | atomic reveal during the bench flight (SP4b: `partialColumnFrames`, from the streaming metric's scripted flight in Node; the bench records the same probe) and a terrain Apply (SP4c: `applyPartialColumnFrames` and `mixedEpochFrames`, from the Apply metric's scripted edits and teleport in Node): frames in which a column shows some but not all of its non-empty sections, or mixes old- and new-epoch sections (edit/fluid remeshes, including the static remesh after a reveal, and fluid reveals inside a revealed row excluded; amended by SP7b) | 0 (the flight part SP4b, the Apply part SP4c) |
| R4 | quads per column, incl. cave walls, leaves, water; measured in SP4a, gated from SP8b1 with caves, water and ores, read again with leaves in SP8b2; sets the GPU budget (amended by SP8b1) | median ≤ 2000, p95 ≤ 4000 on fast and full and ≤ 4229 on quick, its reading, by the user's word of 2026-12-31: the amplified window is a quarter of quick's columns |
| R5 | water surface quads per face | ≤ 0.31 on quick and full, fast recorded (recorded from SP4a; gated from SP7b, amended by SP7a, SP7b; 0.30 before SP8b1, whose ice covers the flat water, amended by SP8b1) |
| R6 | fill-mask consistency during the bench flight: columns with the mask set but unmeshed non-empty sections / columns in LOD range with neither mask nor an uploaded LOD tile / LOD island top and bottom vs voxel (floating_islands) | 0 / 0 / ±8 blocks |
| L1 | light vs global reference BFS (sky + block), interior columns (sky from SP4a; block light from the first emitters, unit-tested before; amended by SP4a) | 0 mismatches |
| L2 | enclosed cave air ≥ 16 deep with sky > 0 (SP6a: re-asserted with real caves, most of the enclosed air it counts the caves' and the carvers'; amended by SP6a) | 0 |
| L3 | 500 random edits incl. shaft open/close (SP5c: and pastes up to the maximum, `L3.paste`): incremental vs full recompute | 0 mismatches |
| F1 | fluid rules: a lone permanent source converges to a radius-7 diamond, and a spring to its half diamond / tick log over 2 runs / finite volume / a cut and uncut spring fall / every scenario comes to rest; SP7f: `restState` (its spec §8.2), on real terrain (the quick and full caves regions; fast keeps the three small fixtures, the pump, the stall and the mixed pool), all permanent water woken to rest, then breaks and 250 random edits, then, at rest, against a windowless settle of the standing permanent sources: the streams stopped short and the voxels changed since generation holding permanent water with no permanent source, gated 0 on quick and full; the cut fall of `returnMismatch` a long staircase inside the window; SP7e (its spec §7.3, §15; `lavaSim.metric.ts`, drying off in every part above): `dryRest`, the resting water of 1/8 or 2/8 that could dry and did not, over twelve small basins, with the wide lake's rim on full; and over the fixtures with lava (`LAVA_FIXTURES`) `lavaTickLogDiffs`, the write logs of two runs, `lavaVolumeDrift`, the volume of small water and small lava with all that left it counted, `lavaReturnMismatch`, what a break and its plug, a cut, and a wall opened and closed leave changed (bit 6 aside), `lavaRestState`, endless lava stopped short or with no source, `lavaRestTicks`, the most ticks to rest, and `contactsLeft`, the lava at rest in a touched group that could still react with water; SP8b1 (its spec §6): the wake of `restState` counts a write as a fault only where the generated byte was already `referenceDecorate`'s (the whole region in rounds with the contacts, by its sparse form `wholeDecorate`), its bound unchanged; its `default` site makes a written list of edits, which leaves out the one that meets SP7f §7.2's known limit (amended by SP8b1) (SP7c: `THRESHOLDS` rows from SP7a, inactive until SP7c starts; amended by SP7a, SP7b, SP7c, SP7f, SP7e) | ≤ 40 ticks / identical / 0 drift / 0 mismatches / finite / 0; SP7e's parts 0, `lavaRestTicks` ≤ 20,000 (quick, full) |
| F2 | worst-case flood (SP7d, approval II: the heavier, by updates to rest, of a maximal water paste of 32,768 voxels released by an edit into a ≥ 100k-voxel dry cave net and a big permanent body breached into such a net) (SP7c: `THRESHOLDS` rows from SP7a, inactive until SP7c starts; amended by SP7a, SP7b, SP7c, SP7d) | updates ≤ cap per tick; diff ≤ 5.25 B per changed voxel (the whole encoded records, read once settled); remesh ≤ 10 Hz per section; tick p95 ≤ 4 ms over busy ticks, on the reference machine's bench row |
| F3 | D18: a region with no pending ticks loaded with the sim running 2000 ticks and no edits → ticks executed / DiffStore entries / unsettled voxels changed; one edit adjacent to an unsettled front → ticks scheduled only for a spring's front, within its connected fluid, the edited voxel's neighbours and the neighbours of each voxel its run changes; for a lake spill's front, within the fluid connected to it as it ends, a one-voxel shell, the edited voxel's neighbours and the neighbours of each voxel its run changes; SP7d: `spillRederive` recorded (a big lake's spills run to rest after every water voxel is scheduled, and after one edit inside the lake); SP7e (its spec §15): `lavaIdleTicks` and `lavaIdleDiffEntries`, the ticks with an update and the entries written in 2,000 ticks with no edit over generated lava and its contacts, a dry paste and an older save's thin water and lava; `lavaTicksOutsideFront`, the voxels scheduled outside what two lava fronts may wake (SP7c: `THRESHOLDS` rows from SP7a, inactive until SP7c starts; amended by SP7a, SP7b, SP7c, SP7d, SP7e) | 0 / 0 / 0; exact; SP7e's three parts 0 (quick, full) |
| F4 | the natural reveal (SP7b): over the caves regions' interiors (the default, presets and biomes groups), D's reveal tables against the replay reference (`referenceReveal`, phase 2 of the two-phase global settle reference by synchronous rounds per spring column): `arrivalMismatch` (spring-flow voxels whose arrival hop, spring column or listing differs from the replay's, and columns whose links differ) / `standingAnimated` (listed voxels whose origin is not a spring) / `finalBytes` (listed voxels whose settled byte differs from the replay's fixed point) / `isolated` (a column's table from its own 3 × 3 against the region's) / `springMisses`, `springFalseHits` (the spring predicate against T's springs; adjacent springs stay A5's `adjacentSprings`) / `truncatedColumns` (tables over one slot); its render parts over R1's spring window meshed with no offset done: `endFaces` (R1's `hiddenEmitted` and `visibleMissing` of the revealing mesh in its final state, every listed quad shown and every cap hidden; the cutout faces kept by D30 counted apart) / `capOverlap` (coplanar overlapping fluid quads, listed or unconditional, that can be visible at one moment for some start times of the linked sets); recorded `tableBytesMax`, `tableColumnsShare`, `crossColumnMeets`, `lavaRevealMaxS`, `revealQuadRatio`, `capsPerVoxel`, `cutoutKept` (amended by SP7b); SP7f (its spec §6.4, §8.2, approval III): `finalBytes` against the slow reference over the column's own 5 × 5 window, no longer the whole region's settle; the reveal drops an entry whose spring lies outside the 3 × 3 and shows that water complete, recorded as `droppedEntries` (amended by SP7f); SP8b1 (its spec §6): `finalBytes` compares with `referenceDecorate` over that window (the rounds with the contacts, then the ice), and the replay and the origins are read again with the whole region's contact rock laid, the springs that turned to rock left out (amended by SP8b1) | 0 each; since SP8b1's contact rock, whose seams D's 5 × 5 cannot see, `arrivalMismatch` ≤ 18 and `standingAnimated` ≤ 14, in the biomes group alone (amended by SP8b1) |
| E1-E6 | diff codec; `.wiworld` round-trip hash; reload with edits hash (SP5c: E3 and E5 with pastes, their undo and redo, and the clipboard across a reload); fault-injected aborted flush consistent (flushSeq); edit→unload→reload returns the latest diff (the session part SP5a, the flush part SP5b); an older generator opens with today's terrain and its edits, with the notice and no copy; the first terrain change in the modification mode in a world with edits makes exactly one backup equal to the world before it (redefined by the SP5b spec) | exact |
| E7 | two worlds with the same genKey: edits in one never appear in the other / delete removes every `diffs` key of that worldId / hotbar and player restored per world / time, history and places restored per world / `stateTable` remap on load | exact |
| U1 | stage-run counters: decorate edit re-runs only {D, L, mesh}; terrain edit spares raw climate; climate re-runs all | exact |
| U2 | param liveness: ±15% on each non-live param changes its stage output hash in ≥ 1 of 16 columns. SP2b (its spec §7): perturbations per kind (number and int ±15 % of \|v\| or of the range span, noise wavelength, every numeric spline knot by 15 % of the y span, box intervals shrunk and grown by 15 %); the stage output hash of the leaf's home stage (climate, shape or biome2d); 16 class columns chosen by the lattice conditions under which leaves act (land, coast, channel, gorge, basin, rim and one per lake gate), and bounded witnesses for leaves no class column decides (amended by SP2b). SP3b adds the `terrain` stage: its output hash is the region hash of one column after `fillColumnT`, tried at the land and coast class columns only, with no witness search, and every `density.*` leaf must be decided (amended by SP3b). SP3c adds five class columns for the terrain stage's `surface.*` leaves (`cliffY`, `cliffSteep`, `snowline`, `patch`, `badlands`; 21 class columns), found by a third pass over the same stream after SP2b's two so the existing 16 stay, each accepted only when every leaf it serves changes a voxel of the generated column; every `surface.*` leaf must be decided (amended by SP3c). SP3d: a `json` leaf's perturbation is pinned per leaf (`density.defs`: the `terrain` tap muted to 0; `surface.rules`: the deepslate gradient's upper bound 8 → 12), decided on the land column; U2 covers 68 leaves (amended by SP3d). SP3e: a `bool` leaf's perturbation is its negation; the islands leaves are decided on a floating_islands island column; U2 covers 73 leaves (amended by SP3e); SP6a: the caves.* leaves are decided on the cave class columns (two scan slots) or a bounded witness, the maxY leaves of cheese, spaghetti 3D and the entrances on an amplified base, the island cap's `caves.limits.capTop` on a floating_islands base, the wet roof's `caves.limits.waterDepth` on a bounded lake witness (since SP7a's lake roof: the column holding an enabled lake cell's centre, in a spiral from (0, 0), where a step changes the T column; amended by SP7a), the carver leaves (`caves.worms.*`, `caves.undergroundWorms.*`, `caves.ravines.*`) on a bounded carver witness where the class columns leave them dead; U2 covers 172 leaves (amended by SP6a); SP6b: the caves.biomes.* leaves are decided on the class columns, the cave columns first, else on a bounded biome witness (stream columns whose tagged air holds a cave biome the leaf reads, where a step changes the T column), the floor leaves (`caves.noises.floor`, `caves.floor.*`) on the default base's cave class columns, at the bottom, `surface.noises.cavePatch` and `strataOffset` on the cave class columns, else on a bounded biome witness (stream columns whose tagged air holds a cave biome rule 4 reads the noise in, where a step changes the T column); U2 covers 193 leaves (amended by SP6b); SP7a: the aquifer.* leaves are decided on the class columns, the cave columns first, else on bounded aquifer witnesses (stream columns with cave air under land and sea, a deep cell, a gully below `aquifer.lavaLevel`, an abyss margin), the springs.* leaves on mountain, island and abyss witnesses; U2 covers 213 leaves (amended by SP7a); SP8b1: the ores.* leaves and `lavaLakes.amount` are decided on the class columns, else on a bounded witness of their own (`featureWitness`); U2 covers 224 leaves (amended by SP8b1) | 100% |
| U3 | no-placebo: params with `effectMetric` move that metric by > 0.5% at ±15% | 100% |
| U4 | registry invariants (every leaf has meta and scope, every non-live leaf a covering stage); migration invariant, fixtures and export → import identity; schema-shape lock; README generated block is fresh | exact (0 issues each) |
| Z1 | amplified: land columns with ≥ 2 transitions (T2) / p99 land height. Z1-Z3 are first measured on SP3e's drafts; SP12 stays their final gate (amended by SP3d). SP3e: amplified: among land positions (worldSurfaceWG = oceanFloorWG, top = the highest solid voxel) of uniform chunk columns in ±1024 chunks, the share with ≥ 2 solid → air transitions within 30 blocks below the top / the p99 of those tops; recorded on every tier from SP3e, rows activeFrom SP12 gated on the quick and full tiers (amended by SP3e) | ≥ 8% / ≥ 250 |
| Z2 | archipelago: ocean share / islands ≥ 1 km² per 100 km². SP3e: archipelago: the share of cells with offset0 < 63 on a step-64 raster centred on (0, 0) / 4-connected land components of ≥ 1 km² (border-clipped areas counted) per 100 km² of raster; recorded on every tier from SP3e, rows activeFrom SP12 gated on the quick and full tiers (amended by SP3e) | 60-75% / ≥ 20 |
| Z3 | floating_islands: 8×8 km columns with solid ground at y 190-270 / island top runs that are grass. SP3e: floating_islands: positions holding a solid run whose bottom voxel is at y ≥ 181, over uniform columns in [−4096, 4096)² / the share of those positions whose highest such run's top is grass_block; recorded on every tier from SP3e, rows activeFrom SP12 gated on the quick and full tiers (amended by SP3e) | ≥ 3% / ≥ 90% |
| Z4 | large_biomes: mean surface-biome patch area vs default | ≥ 8× |
| P1 | stage bench vs baselines. SP7c: the `sim.tick` row (the worst flood's busy ticks at the shipping cap, gated ≤ 4 ms through its p99) and the `persist.flush.flood` row (`persist.flush` at the flood's peak of pending ticks, gated ≤ 2 ms p99) (amended by SP7c) | ≤ +30% regression; targets per section 7 |
| G1 | bench JSON at Medium on the reference Iris Xe, and at High on the reference RTX 3060 Mobile (asserted from the committed artifacts, which record the WebGL renderer string). SP4a gates the Medium p95, draw-call and main-thread cells on the static world from the `?flight` artifact (frame times snapped to the display interval); SP4b gates them while streaming with the other cells (amended by SP4a); SP4b gates the Medium cells while streaming from the `?bench=medium` artifacts (no frame > 33 ms as snapped frame times, frames with a structural operation included; the fill as the first entry's reveal with 4 workers; the GPU estimate as the section geometry, the texture array, the lightmap, the sky and the drawing buffer, the SP4b spec §8.4) and re-asserts SP4a's static cells on a re-measured `?flight`; SP4c gates the Medium live cells (p95, no frame > 33 ms, GPU estimate) over the bench's Apply, undo and teleport legs, and re-asserts SP4a's and SP4b's cells on SP4c's code; on the RTX 3060 Mobile, no frame > 33 ms and p95 ≤ 16.7 ms at Medium are checked at SP4b's exit; only the High-preset parts (p95 at High, JS heap + SAB ≤ 450 MB) wait for SP11's High preset; SP6a re-measures every Chrome cell with caves into `assets/sp6a/` and gates the bench's cave leg L13 (`caveP95`, `caveOver33`, `caveMainP95`, `G1.caves`) and its X-ray leg L14 at RD 12 (`xrayP95`, `xrayOver33`, `xrayMainP95`, `xrayGpuMB`, `xrayDrawCalls`, `xrayToggleMaxMs`, `G1.xray`; the RD 16 segment recorded) (the SP6a spec §10.6, D29; amended by SP6a); SP7b re-measures every Chrome cell on its code into `assets/sp7b/` and gates the bench's reveal leg LR (`revealP95`, `revealOver33`, `revealMainP95`, `revealGpuMB`, `G1.reveal`; the run with the simulation distance at the RD recorded) (the SP7b spec §13.4, D24; amended by SP7b); SP7c re-measures every Chrome cell on its code into `assets/sp7c/` and gates the bench's flood leg L15 (`floodP95`, `floodOver33`, `floodMainP95`, `floodTickP95`, `floodEditVisibleP95`, `G1.flood`; `floodTickP95` the sim's busy-tick p95 over the whole flood, held ticks counted, the user's reading of 2026-12-10; its largest 2 s-window tick p95, remesh rate, drops, deferred updates and posts recorded) (the SP7c spec §12.3; amended by SP7c); SP7d re-measures every Chrome cell on its code into `assets/sp7d/` (a gated read takes `assets/sp7d/` when the file is there, else `assets/sp7c/`), with L15 re-posed on the paste flood, its parts and bounds unchanged (the SP7d spec §6.3, §10.1, approval II; amended by SP7d); SP7f re-measures every gated Chrome cell on its code into `assets/sp7f/` (a gated read takes `assets/sp7f/` when the file is there, else `assets/sp7d/`), the legs and their parts unchanged (the SP7f spec §10, §17; amended by SP7f) | Medium: p95 ≤ 16.7 ms, no frame > 33 ms while streaming, draw calls ≤ 100, RD12 fill ≤ 7 s with the 4-worker cap (≤ 6 s until SP7f, the user's decision of 2026-12-22, the SP7f spec's Threshold log; amended by SP7f), the first entry reveals the whole RD at once behind the loading screen (the user's decision of 2026-10-23), GPU estimate ≤ 150 MB, main thread ≤ 6 ms p95; caves: frame p95 ≤ 16.7 ms, no frame > 33 ms, main thread p95 ≤ 6 ms; the X-ray at RD 12: the same, GPU ≤ 150 MB, draw calls ≤ 100, a toggle's frame ≤ 33 ms (SP6a, from L13 and L14; the map's first open in L14 recorded, not gated: `xrayMapOpenMaxMs`, the SP6a spec §10.6); the reveal leg LR: frame p95 ≤ 16.7 ms, no frame > 33 ms, main thread p95 ≤ 6 ms, GPU ≤ 150 MB (SP7b, G1's bounds; its write, upload, remesh and memory figures recorded, the SP7b spec §13.4); the flood leg L15: frame p95 ≤ 16.7 ms, no frame > 33 ms, main thread p95 ≤ 6 ms, the sim's busy-tick p95 over the whole flood ≤ 4 ms, edit → visible p95 ≤ 50 ms during the flood (SP7c, LR's, P1's and G2's bounds, the SP7c spec §12.3). High: p95 ≤ 16.7 ms, no frame > 33 ms while streaming, JS heap + SAB ≤ 450 MB (draw calls recorded, not gated) |
| G2 | edit → visible p95 (the edit part gated from SP5a's bench leg L10) / terrain Apply: first visible change near the player (SP4c records the Apply part from the bench; SP10 gates it) / a paste: no frame > 33 ms, the p95 frame ≤ one interval above the hover, a large build visible ≤ 0.5 s p95, the maximum ≤ 2 s (SP5c, from L12) | ≤ 50 ms / ≤ 0.5 s / 0 frames, ≤ 4.17 ms, ≤ 0.5 s, ≤ 2 s |
| M1 | block-state registry: used states / shape boxes on the 1/8 grid / `rotateState` 4× identity and `withProp` round-trip / `stateIds.lock.json` entries unchanged | ≤ 4096 / 100 % / exact / exact |
| AU1 | the same sounds everywhere: `mismatches`, the fingerprints (one for each key and variant, every sound made once in another order) that differ from `test/sounds.lock.json`, and names on one side only; `faults`, the sounds with a NaN or a peak over 0.99. Read on 2027-01-02: 0 and 0 (amended by SP8c1) | 0 / 0 |
| AU2 | SP8c1: the most voices at once, effects and loose sounds, in the busiest hour of edits, steps and loose sounds, on a false AudioContext. It reads 15, so the cap does not act in it: `soundEngine.test.ts` and `soundBeds.test.ts` hold the cap. SP8c2: the worst scene (waterfall field + currents + lava lake + footsteps) (amended by SP8c1) | ≤ 24 voices, Medium's cap (§4.16; music and ambience beds are exempt) / SP8c2: voices playing ≤ preset cap (the cap counts positional emitters too); clustering yields exactly 1 candidate per 8-block cluster per kind, and the nearest candidates up to the cap play |
| AU3 | ambience classifier at 2000 random air or water positions in three windows of harness regions (upTo 'L'), against independent labels: underwater = eye voxel has water; abyss = cave biome abyss at the eye; cave = sky light 0 under the surface; open surface = sky light 15 at or over the surface; the mouths of caves are left out. "Not connected to the sky" was wrong in the abyss, where 70 % of the places connect somewhere and are caves to the ear. It read 100 % when it was made, and holds its bound in SP8c1's two cold passes (amended by SP8c1) | ≥ 95 % correct labels |
| AU4 | SP8c1: the sound under the feet, for every block state (break and place for the states one does not step on). Read on 2027-01-02: 100 %. SP8c3: the gaps between pieces of music per frequency setting on a simulated clock (amended by SP8c1) | 100 % / SP8c3: within the stated ranges, 0 pieces when Never |

### 6.5 Pain-point traceability (09 defect → mechanism → test)

**Noise and seeding:**
- Same beach spawn, lattice zeros, 480-block Birch grid → random octave origins, hashed lattice, different T/H wavelengths, spawn search → N4, N6, B1.
- seed+k aliasing and LCG-biased shuffle → `deriveSeed` (no permutation table) → N2.
- ±0.45 range, dead spline ends and biomes → NormalNoise + CDF → N1, B1.
- 256-periodicity → hashed lattice → N3.
- Diagonal bias → 12 balanced-gradient 3D noise → N5.

**Terrain shape:**
- Lowland shelf and biome-owned shape → climate-only splines in blocks → T1.
- 2.5D terrain → σ overhang + jag → T2.
- Border steps and the 25-tap blur → no biome shaping → T3.
- Flat bedrock ocean floors → ocean splines + σ, world down to −64 → T4.
- Blobby identical fBm everywhere → warps, PV fold, ridged jag, rivers, lakes → T1, B2, B5, PNG review.
- Placebo splines and hidden constants → direct outputs, arch ban on tunables → T6, T8, U2, U3.
- Chunk-edge-clamped slope → steep from the quart halo → T7.

**Performance and duplication:**
- 2D work recomputed per vertical chunk and costly sky chunks → column jobs, uniform sections, interval early-outs → P1, DT2.
- Map height ≠ world, 5 copy-pasted classifiers → one column stage + surfaceEst → T5, DT2.
- No altitude lapse → `T_eff` → S3, B4.

**Caves and underground:**
- Sealed 15-19 block shell, scratch entrance gate → non-ramped entrances + carvers → C2.
- One percolating morphology and dead noodle → cave family, noodle as a separate min → C3, C5.
- Floor at −6 → −64..320 world, slides → C4.
- Lattice-plane cave bias → random origins → C6.
- Global flood and opaque water → aquifers, fluid byte, translucent pass → A1, R5, physics tests, water pass and water light unit tests.
- No-op or uncontained aquifers → barriers + exact settle → A2, A4.
- Unreachable or 2D lava → lava aquifers, the bottom gullies, abyss lava springs and surface lava lakes (SP8b1) → A3, A6 (amended by SP8b1).
- Chunk-local depth (buried grass, no deepslate, no iron, banding) → whole-column scan + ore features → S1, S2, O1.
- Unused cave biomes and dead depth axis → 3D quart picker → B3.
- Glowstone columns → 3D glow lichen → V4.
- Underground ice → freeze on sky-exposed only → S3.
- Ice never generated (07/08) → freeze_top_layer in D → S3 (ice-presence parts).
- Abyss content (D14) → abyss cave biome + exclusive ore feature → B3, O2, V4, AU3.
- Chunk-local skylight leaks → exact 3×3 light → L1, L2.

**Biomes, vegetation, structures:**
- Order-dependent ties and unreachable biomes → priority tie-break + uniform climate → B1.
- Windswept in deserts, coastal mismatch → T-bounded boxes, beach band → B4.
- Tree lattice, 640-block repeat, parity heights, density ≠ slider, bare borders, cut spruce, floating trees, vegetation toggle ignoring trees → jittered grid on hashes, pull model, real heightmaps → V1-V6.
- Grid-aligned, rare, terrain-unaware structures, structures in caves → sets, jigsaw, beardifier, surfaceEst starts → X1, X2.

**Rendering:**
- 71-77% seam faces → padded 18³ → R1.
- Seams, AO and light at borders → exact light + padded mesh → L1, R1.
- Lighting model (lit caves, sun in caves, block light dims at night, double shading) → lightmap shader with no Lambert → lightmap unit tests.
- NoColorSpace → sRGB assertion.
- FIFO streaming, per-frame Sets, stale results → heap, torus, epochs, versions → scheduler tests.
- 52 B vertices, double copies, DoubleSide + alphaTest everywhere, invisible glass, about 2.3k draw calls → 8 B vertices, 3 passes, RegionBatch → R2, packing test, pass test, G1.
- Planar fog, flat sky, dusk timing → spherical fog, dome, elevation phases → fog and phase unit tests.
- Weak textures and double tint → painters + tint mask → painter hash and quality unit tests, pack tests, visual checklist.
- No LOD or graphics options → presets + LOD + fill mask → T5 on LOD samples, G1.
- FPS limiter and fly speed tied to frame rate → accumulator, dt → unit test.

**UI and history:**
- Full teardown per change → stage hashes, old meshes kept → U1.
- Title sniffing → typed coords → unit test.
- Dead controls → U2, U3.
- Seed, map-refresh and preset bugs → WorldSession, map keyed by stageHash, migrate/applyPatch → session and preset tests.
- Hard-coded 80 px layout → CSS grid.
- Monolithic panel and duplicated schema → ParamSchema → U4.
- Slow main-thread map → worker tiles.
- Walk physics → unit tests.
- All-air memory → uniform sections.
- Music never playing (suspended AudioContext, broken `../public` paths) and copyrighted tracks → `sound/engine` resumes on first gesture, procedural generative music, C418 files not copied → AU4, engine-resume unit test, arch no-audio-assets and no-external-import tests.
- No tests, copy-forward, `Math.random` log in the hot path, stale docs → fresh scaffold, arch bans, generated README, thresholds lock.

## 7. Performance budget

**Targets:**
- 60 fps at 1080p at Medium (RD12 + LOD 512) on the reference **Intel Iris Xe** of the developer's i7-12700H laptop (D16), launched on the integrated GPU (Linux PRIME default). The bench route can cap the pool to 4 workers (overriding N) to emulate a smaller laptop, since the reference CPU has 20 threads.
- No frame over 33 ms while streaming; main thread ≤ 6 ms per frame.
- High (RD16 + 1 km LOD, 1 shadow cascade) is the dGPU target.

**Worker CPU per column** (Node on the reference i7-12700H, D16):

| stage | work | p50 / p95 |
|---|---|---|
| Column | 49 quart points × about 60 noise evaluations + surfaceEst (8 µs × 49) | 0.7 / 1.2 ms |
| T: density corners | up to 1225 corners; about 60% underground or mixed after bounds | 1.5 / 3 |
| T: cave corners | about 700 corners × about 40 evaluations | 3 / 6 |
| T: fill / combine / VOXEL nodes | straddling cells only | 1.2 / 2.5 |
| T: carvers | 17×17 sources, AABB reject, cached | 0.5 / 1.5 |
| T: aquifer | non-solid voxels, fast path | 1.0 / 2.5 |
| T: biomes + surface scan + write | 25 surface + cave quarts, measured at SP6b's start on SP6a's caves at p50 60, p90 177, max 575 quarts holding cave air per column (estimated about 300 before; amended by SP6b); 98k-voxel scan | 1.3 / 2 |
| **T gate** | expected 6-9 ms | **≤ 10 / 20** (09: 150-270 ms per column; SP6a: now gated as p50 ≤ 13, p99 ≤ 20 for `terrain.real` by `TERRAIN_P50_MAX_MS` and `TERRAIN_P99_MAX_MS`, and p50 ≤ 14.5, p99 ≤ 26.5 for `terrain.islands` by `ISLANDS_P50_MAX_MS` and `ISLANDS_P99_MAX_MS` (ruling R14, the SP6a spec's Threshold log; amended by SP6a); SP7a: the gates in force, `terrain.real` ≤ 13 / 20 ms, `terrain.islands` ≤ 14.5 / 26.5 ms; `aquifer.column` ≤ 1.0 / 2.5 ms (SP7a), the aquifer's by `AQUIFER_P50_MAX_MS` and `AQUIFER_P99_MAX_MS` (the SP7a spec's Point 4, D32; amended by SP7a)) |
| D | pull model over 9 sources + settle + stamp + diff | ≤ 3 / 8; with contact rock, over 64 amplified columns full of lava and water (`decorate.column.contacts`), p99 ≤ 20 by `DECORATE_CONTACTS_P99_MAX_MS` (amended by SP8b1) |
| L | region copy 1-2 ms + BFS | ≤ 4 / 8 |
| Mesh | about 9 non-trivial sections × ≤ 1.0 ms | ≈ 9 / 20 |
| **Total** | | **≈ 26 ms per column** |

- **Measured in SP3b** (amended by SP3b): the column stage's ColumnSample p50 0.34 ms (it keeps the 2D surfaceEst, so the row's surfaceEst cost moves to `surfaceEst3`'s consumers); T without caves (`terrain.real`: ColumnSample, density with early-outs, water, 24 sections, aux A and B) p50 1.49-1.74 ms on the SP3b branch (Tasks 14 and 16; the exit run 1.49 ms, p99 2.40 ms; the plan's dry run measured p50 1.42-1.46 ms, p99 2.2-2.4 ms), gated at ≤ 4 ms p50 by `TERRAIN_P50_MAX_MS`; one corner of the default expression ≈ 0.19 µs.
- **Measured in SP3c** (amended by SP3c): `terrain.real` now includes the surface pass (biome buffer, scan and rules): p50 2.25-2.62 ms, p99 3.3-3.5 ms in the plan's dry run (the pre-record, record and exit runs), still under the 4 ms gate; the bench gains `surface.column` (`surfacePass` alone on one column, the stage's code path) at p50 0.75-0.83 ms, p99 0.83-0.92 ms. A pre-record bench run may exempt rows from the +30 % ratio gate by name (`BENCH_EXEMPT`, never the absolute gates or the kill criterion), as SP3c did for `terrain.real`'s rise by design.
- **Measured in SP3e** (amended by SP3e): the bench gains `terrain.islands` (`fillColumnT` on the floating_islands preset at cluster columns: the `terrain.real` candidates whose centre block has islandMask ≥ 0.5, 512 precomputed, 256 timed, each used once), gated at p50 ≤ 4 ms on cluster columns by `TERRAIN_P50_MAX_MS` like `terrain.real`: p50 3.08-3.60 ms, p99 4.4-5.2 ms in the plan's dry run (the pre-record, record and exit runs), `terrain.real` unchanged at p50 2.25-2.27 ms; the amplified preset has no row (`terrain.real`'s closure on its params, with the lake fades: p50 2.298 ms in the plan's dry run and 2.326 ms on the SP3e branch, each the median of three runs).
- **Measured in SP4a** (amended by SP4a): the bench gains `light.column` (§4.2's light job without the store's commit: the neighbourhood, the region copy, the sky fall, seeds and BFS, and the 24 output sections; on the 256 interior columns of an 18 × 18 region at `terrain.real`'s first candidate, generated to D outside the timing, each timed once), gated at p50 ≤ 4 ms, p99 ≤ 8 ms: p50 2.56-2.92 ms, p99 3.9-5.1 ms; and `mesh.section` (one non-trivial section's padded copy, solid and fluid passes and connectivity at the Medium preset's AO and smooth light; 1024 of the 1692 non-trivial sections of the region's 14 × 14 inner columns, whose 3 × 3 is lit to L, evenly spread, each timed once), gated at p50 ≤ 1.0 ms, p99 ≤ 2.5 ms: p50 0.25-0.26 ms, p99 1.18-1.26 ms (Task 32's pre-record, record and exit runs on the SP4a branch; the exit's re-record in the machine's fast state and the run after it: `light.column` p50 2.15-2.16 ms, p99 3.38-3.42 ms, `mesh.section` p50 0.20-0.21 ms, p99 0.90-0.97 ms). So the L row (≤ 4 / 8) and the Mesh row's ≤ 1.0 ms per section hold. `light/` and `mesh/` read their imports through top-level aliases (the hot-import rule now covers them): vitest's bench mode tracks every export-getter read, which made the un-aliased jobs about 5-6× slower there (a production bundle has no such getters).
- **Measured in SP6a** (amended by SP6a): with the cave terms and the carvers in T (Node on the reference i7-12700H, seed 42; the bench at 702559b, every row at turbo; the SP6a spec's Exit evidence holds the earlier runs): `terrain.real` p50 10.60 ms, p99 17.33 ms (p50 10.43-10.93 ms, p99 16.61-17.78 ms in the SP6a spec's bench runs since the carvers), gated at p50 ≤ 13 ms, p99 ≤ 20 ms by `TERRAIN_P50_MAX_MS` and `TERRAIN_P99_MAX_MS`; `terrain.islands` p50 11.89 ms, p99 19.49 ms, gated at p50 ≤ 14.5 ms, p99 ≤ 26.5 ms by `ISLANDS_P50_MAX_MS` and `ISLANDS_P99_MAX_MS` (both set to the measurement after D25's levers, ruling R14 of the SP6a spec's Threshold log); `terrain.caves.warm` (T over a 16 × 16 spiral of neighbours, the carver path cache warm: the streaming case) p50 9.78 ms, p99 15.52 ms, recorded; `carver.paths` (one worm, one ravine and one underground worm, cold) p50 0.026 ms, recorded; `mesh.xray` (the X-ray pass alone) p50 0.083 ms, p99 0.151 ms, recorded, and `mesh.section` with the X-ray pass inside it p50 0.33 ms, p99 0.64 ms within its gates; `slice.caves128` (the horizontal 128² `caves` slice, 256 blocks across, on one thread) p50 280.3 ms, gated at p50 ≤ 300 ms by `SLICE_CAVES_P50_MAX_MS`; `finder.nearest` (the Caves tab's search of one kind, cold, from L13's start) the worst kind's median 967.5 ms (spaghetti 2D), within the job's 2 s budget, recorded, not in `BENCH_ROWS`; the kill criterion: the DAG closures' overhead against the hand-inlined default expression (`density.cornerInlined` and the voxel phase's pair, `test/bench/inlined.ts`) 1.75 ms per column, 16.5 % of `terrain.real`'s p50 (16.1-17.0 % in the SP6a spec's earlier runs), within 25 %, so no `new Function` codegen; the fill: `mediumFill4wMs` 4,995 ms in Chrome on the Iris Xe with 4 workers (`assets/sp6a/bench-iris-chrome-w4.json`), within its 6 s gate.
- **Measured in SP6b** (amended by SP6b): with the cave biomes (the picker, and rule 4 with its fast-path classes) and the rock floor in T (Node on the reference i7-12700H, seed 42; `test/baselines.json` as recorded at the SP6b exit's bench, every row at turbo; the SP6b spec's Exit evidence holds the runs): `terrain.real` p50 9.89 ms, p99 16.92 ms (p50 9.89-10.74 ms in the SP6b spec's four records since D25's levers, against 10.46 ms at 1ac9e7b, so §8 risk 3 gains no sentence), gated at p50 ≤ 13 ms, p99 ≤ 20 ms by `TERRAIN_P50_MAX_MS` and `TERRAIN_P99_MAX_MS`; `terrain.islands` p50 11.52 ms, p99 20.05 ms, gated at p50 ≤ 14.5 ms, p99 ≤ 26.5 ms by `ISLANDS_P50_MAX_MS` and `ISLANDS_P99_MAX_MS`; `caveBiome.column` (T's cave-biome step alone: the column pass and the picks at T's tagged voxels) p50 0.26 ms, recorded; `cull.walk.rd12` and `cull.walk.rd16` (one full walk of cave culling, §4.15, from a cave pose over the shown columns at RD 12 and RD 16) p50 0.354 ms and 0.638 ms, recorded, so one 0.5 ms slice covers an RD 12 walk and two an RD 16 walk; `slice.biome3d128` (the horizontal 128² "Cave biome" slice, 256 blocks across, on one thread) p50 246.0 ms (301.5 ms at a throttled clock in its first, provisional record), gated at p50 ≤ 300 ms by `SLICE_BIOME3D_P50_MAX_MS`; the refill: `xrayApplyRefillMs` (L14's cave Apply with the X-ray on at RD 12) 6,742 ms in Chrome on the Iris Xe (`assets/sp6b/bench-iris-chrome.json`) and 9,400 ms in Firefox (`assets/sp6b/bench-iris-firefox.json`), recorded, not gated: its 6 s target is SP12's (the SP6b spec's Point 3).
- **Measured in SP7a** (amended by SP7a): with the aquifer, the three spring kinds and the settle in D (Node on the reference i7-12700H, seed 42; each p50 from `test/baselines.json` as recorded after the SP7a spec's Task 34r, every row at turbo, each p99 from that record's run unless another run is named; the SP7a spec's Exit evidence holds the runs): `terrain.real` p50 10.15 ms, p99 17.69 ms (15.25-15.52 ms in the three gated runs after the record; p50 11.2 ms at D31's checkpoint, brought back by the SP7a spec's Task 31p, which moved no voxel), gated at p50 ≤ 13 ms, p99 ≤ 20 ms by `TERRAIN_P50_MAX_MS` and `TERRAIN_P99_MAX_MS`; `terrain.islands` p50 11.14 ms, p99 18.12 ms, gated at p50 ≤ 14.5 ms, p99 ≤ 26.5 ms by `ISLANDS_P50_MAX_MS` and `ISLANDS_P99_MAX_MS`; `aquifer.column` (T's aquifer step alone on `terrain.real`'s first 256 candidate columns) p50 0.298 ms, p99 1.00-1.07 ms (the SP7a spec's Task 42 runs), gated at p50 ≤ 1.0 ms, p99 ≤ 2.5 ms by `AQUIFER_P50_MAX_MS` and `AQUIFER_P99_MAX_MS`; `decorate.column` (D with its settle on `light.column`'s 256 interior columns and the 36 of the first settle window) p50 1.17 ms, p99 1.54-1.60 ms (Task 42's runs), with the settle's visits per column p50 7, p99 633, max 750, recorded against the D row's 3 / 8 ms and 20k visits; `light.column.lava` (`light.column`'s job on 256 columns whose light region holds generated lava) p50 3.61 ms, p99 4.10 ms, gated at p50 ≤ 4 ms, p99 ≤ 8 ms by `LIGHT_P50_MAX_MS` and `LIGHT_P99_MAX_MS`; `mesh.section` (its sample gaining the first two settle windows' spills, falls and lava steps) p50 0.346 ms, p99 0.80 ms, gated at p50 ≤ 1.0 ms, p99 ≤ 2.5 ms by `MESH_P50_MAX_MS` and `MESH_P99_MAX_MS`; the water segment (the bench's leg LW at a coast pose, `G1.water`): `waterFancyGpuMs` (Fancy's GPU p50 − Fast's) 0.486 ms in Chrome on the Iris Xe (`assets/sp7a/bench-iris-chrome.json`), gated at ≤ 1.2 ms (the GPU table's water (Fancy) row), with `waterFancyP95` 4.165 ms, `waterTierToggleMaxMs` 4.165 ms and `underwaterP95` 4.165 ms, gated at ≤ 16.7, 33 and 16.7 ms; in Firefox (`assets/sp7a/bench-iris-firefox.json`, recorded, not gated) `waterFancyP95`, `waterTierToggleMaxMs` and `underwaterP95` 8.46 ms each, `waterFancyGpuMs` not measured (no timer query). `terrain.real`'s p50 after the levers of the SP7a spec's Tasks 27-28, 9.98 ms (the median of Task 31r's three gated runs, where Task 28d was kept; that task's `bench:record` row, the latest bench row rulings P51 names read literally, gives 9.59 ms), sits 0.09 ms above SP6b's recorded 9.89 ms, within 0.5 ms (D31), so §8 risk 3 gains no sentence.
- **Measured in SP7b** (amended by SP7b): with the settle in two phases and the arrival search in D, ceiling-full and the sloped-top merge in the mesher, and the reveal manager on the main thread (Node on the reference i7-12700H under Ubuntu 26.04.1, seed 42; each p50 from `test/baselines.json` as recorded at the SP7b spec's Task 27, each p99 from that record's run; the SP7b spec's Exit evidence holds the runs): `decorate.column` (D with the two phases, spring seeds withheld then added, and the arrival search) p50 1.221 ms, p99 1.652 ms (+5.4 % on the ratio re-recorded after the upgrade, a rise by design), recorded against the D row's 3 / 8 ms; `reveal.table` (the arrival search alone on a settle window's spring column) p50 0.071 ms, p99 0.166 ms, recorded; `mesh.section` with L1 and L2 (the static path, on its unchanged sample) p50 0.333 ms, p99 0.906 ms, gated at p50 ≤ 1.0 ms, p99 ≤ 2.5 ms by `MESH_P50_MAX_MS` and `MESH_P99_MAX_MS` (the revealing path beside it p50 0.329 ms, p99 0.700 ms, logged); `reveal.frame` (the manager's per-frame step over 32 revealing spring columns of 1,000 listed quads each, one arrival step for all, the walks capped at 512 quads a frame, the SP7b spec §11's lever) p50 0.017 ms, p99 0.019 ms, gated at p95 ≤ 0.25 ms (read through p99) by `REVEAL_FRAME_P95_MAX_MS` (p99 1.366 ms before the cap); the reveal leg LR (`G1.reveal`: after LW, 10 s hovering facing three falls as they reveal, then 10 s flying over land first visited there) in Chrome on the Iris Xe (`assets/sp7b/bench-iris-chrome.json`): `revealP95` 4.165 ms, `revealOver33` 0, `revealMainP95` 2.94 ms, `revealGpuMB` 121.93 MB, gated at ≤ 16.7 ms, 0, ≤ 6 ms and ≤ 150 MB (G1's bounds); with the simulation distance at the RD (`assets/sp7b/bench-iris-chrome-sim-rd.json`, recorded, not gated) 4.165 ms, 0, 2.895 ms and 122.21 MB.
- **Measured in SP7c** (amended by SP7c): with the water sim in the sim worker (Node on the reference i7-12700H under Ubuntu 26.04.1, seed 42; each p50 from `test/baselines.json` as recorded at the SP7c spec's Task 39, each p99 from that record's run unless another run is named; the SP7c spec's Exit evidence holds the runs): `sim.tick` (the F2 worst flood's busy ticks at `SIM_MAX_UPDATES` 256) p50 1.386 ms, p99 2.806 ms, and on the 5-tick grid with the step's single commit (the SP7c spec's Task 45h) p50 1.080 ms, p95 1.897 ms, p99 3.130 ms (`assets/sp7c/sim-tick.json`), gated at p95 ≤ 4 ms (read through p99) by `SIM_TICK_P95_MAX_MS`; `sim.classify` (one first touch per column: the connection search, p95 2.7-2.8 ms and 43,770 visits, at most 9.8 ms and 83,507 visits, then the derivation and the context build) p50 3.968 ms, p95 9.9-10.6 ms, recorded; `persist.flush.flood` (`persist.flush` at the flood's peak of pending ticks) p50 0.273 ms, p99 0.497 ms, gated at p99 ≤ 2 ms by `PERSIST_FLUSH_P99_MAX_MS`; the flood leg L15 (`G1.flood`: a closed flooded cave's rim broken into the dry cave net below it, then 20 s flying a loop facing the rim, with scripted clicks) in Chrome on the Iris Xe (`assets/sp7c/bench-iris-chrome.json`): `floodP95` 4.165 ms, `floodOver33` 0, `floodMainP95` 2.005 ms, `floodTickP95` 3.140 ms (the sim's busy ticks over the whole flood, counted from its start, held ticks counted, the user's reading of 2026-12-10; the largest 2 s window's p95 7.370 ms, recorded), `floodEditVisibleP95` 12.675 ms, gated at ≤ 16.7 ms, 0, ≤ 6 ms, ≤ 4 ms and ≤ 50 ms (G1's bounds); `floodRemeshHzMax` 6 Hz and `simDropped` 0, recorded; in Firefox (`assets/sp7c/bench-iris-firefox.json`, the user's run on production at the SP7c spec's Task 50, recorded, not gated) `floodP95` 8 ms, `floodOver33` 0, `floodMainP95` 1.5 ms and `floodEditVisibleP95` 22.86 ms, with `floodTickP95` 7.02 ms (about 2.2× Chrome's), recorded.
- **Measured in SP7f** (amended by SP7f): with no distance limit, the 5 × 5 settle and the local rule (Node on the reference i7-12700H, seed 42, 2026-12-20 to 2026-12-22; the SP7f spec's §17 holds the runs): `sim.tick` (the paste flood, as SP7d re-posed it) p50 0.667 ms, p95 1.207 ms, p99 1.695 ms (`assets/sp7f/sim-tick.json`), gated at p95 ≤ 4 ms; `decorate.column` (the default columns, with the seed memo) p50 1.163 ms, p99 1.703 ms; over a whole quick region the dearest profile, amplified, reads p99 5.98 ms in the bench and 6.47 ms in plain Node, against a recorded target of 8 ms; loading to the first fill (`test/tools/loadCost.ts`, 6 workers) takes 41.1 s of CPU and 114.5 MiB of store at RD 12 and 59.0 s and 176.3 MiB at RD 16, about 10 % and 9 % more CPU than before SP7f. In Chrome on the Iris Xe (`assets/sp7f/`): the first load at RD 12 takes 6,114.2 ms with 4 workers, gated at ≤ 7 s, and 4,512.5 ms with 6, over the 4 s below, which no gate holds; every gated leg runs at frame p95 4.165 ms with no frame over 33 ms.
- **Kill criterion:** if DAG closure overhead exceeds 25% of T (measured by bench against a hand-inlined default expression), add `new Function` codegen behind a CSP probe, keeping `reference.ts` as the oracle.
- **Fill:** RD12 needs T 755 / D 660 / L 573 / mesh 491 columns (exact sets: T 825 / D 705 / L 593 / mesh 489; amended by SP4a; T 953 since SP7f's 5 × 5 settle, amended by SP7f) ≈ 16-17 CPU-seconds.
  - Wall time ≤ 7 s on the reference laptop with the bench cap of 4 workers and the throttle (≤ 6 s until SP7f, the user's decision of 2026-12-22; amended by SP7f); ≤ 4 s with the default 6 workers (09 took 71 s at RD16).
  - The first entry reveals the whole RD at once (the user's decision of 2026-10-23 replaced the first-playable target).
  - RD16 ≈ 28 CPU-s, ≤ 6 s on 6 workers.
- **Streaming:** flight at 20 blocks/s at RD12 is about 31 new columns/s, about 0.8 of a worker. SP4b's bench also flies 96 and 384 blocks/s, where generation may lag and empty areas show, never stutter (the user's rule).

**Main thread per frame (Medium):**

| item | budget |
|---|---|
| input, physics, raycast | 0.3 ms |
| coordinator (≤ 1 ms on a crossing) | 0.2 ms |
| result intake and dispatch | 0.3 ms |
| uploads (`setGeometryAt` / `addUpdateRange`) | ≤ 2.0 ms |
| BatchedMesh per-instance culling (about 3k) | 0.6 ms |
| cave culling: the walk (on change, 0.5 ms slices) and RegionBatch's draw filter (SP6b; `cullMainMeanMs`, its spec §8.5; measured on L13 at 0.027 ms per frame on average and 0.58 ms at most in Chrome on the Iris Xe, `assets/sp6b/bench-iris-chrome.json`, gated by G1 at 1.0 and 1.5 ms; with RegionMesh's arenas in Firefox 0.013 and 0.70 ms, `assets/sp6b/bench-iris-firefox.json`) | ≤ 1.0 ms amortised |
| three.js submit (about 60 draws) | 1.5 ms |
| lightmap, uniforms, HUD | 0.2 ms |
| **total** | **≈ 6 ms**, with no per-frame allocation in hot paths |

**GPU per frame (iGPU, Medium, 1080p):**

| pass | budget |
|---|---|
| opaque | ≤ 5 ms |
| cutout | ≤ 1.5 ms |
| water (Fancy) | ≤ 1.2 ms |
| LOD | ≤ 1.0 ms |
| sky and flat clouds | ≤ 0.6 ms |
| **total** | **≤ 9.5-12 ms** |

High adds MSAA, a shadow cascade (about 2 ms), LOD 1 km and RD16 (dGPU target). Fabulous water adds about 1.5 ms.

**Memory:**

| item | Medium | High | Ultra |
|---|---|---|---|
| SAB store (u16 blocks) | ≈ 115 MB (+45 MB tuning mode) | ≈ 180 MB | ≈ 350 MB |
| SAB store, hysteresis worst case | ≈ 145 MB | ≈ 213 MB | ≈ 390 MB |
| terrain GPU (1500 quads/col × 56 B × 1.3) | ≈ 53 MB | ≈ 94 MB | ≈ 205 MB |
| BatchedMesh CPU copy | ≈ 41 MB | ≈ 72 MB | ≈ 158 MB |
| worker caches | ≈ 10 MB each | same | same |
| LOD | ≤ 20 MB | ≤ 25 MB | ≤ 25 MB |
| textures + tint + masks | ≈ 5.9 MB (SP8b1: array 1.4; SP8a: tint texture 4, two colour maps 0.5) | ≈ 10 MB | ≈ 40 MB |

- Medium GPU total ≈ 80 MB, against a brief target < 150 MB.
- JS heap + SAB ≤ 450 MB at High, including the hysteresis worst case (gated by G1). Ultra is desktop-only.
- Audio: SP8c1 at most 17 MB (15.7 by its spec's estimate, §4.5): the 105 sounds of blocks, water and lava 6.3 MB, three stereo echoes (0.5 / 1.0 / 2.2 s, 48 kHz) 1.4 MB, and at most 8 MB of places, of which the three dearest always fit. About 8.3 MB are left for SP8c2's placed sounds and SP8c3's music (at most 2 resident phrases ≈ 6 MB). Audio total ≤ 24 MB (amended by SP8c1).
- R4 measures the quad assumption in SP4a, gates it from SP8b1 with caves, water and ores, and reads it again with leaves in SP8b2 (amended by SP8b1).

**Map, inspector and LOD throughput** (honest figures):
- A 256² map tile at 4 blocks/px with relief ≈ 0.9 s CPU; biome-only ≈ 0.4 s.
- First full-screen coarse image (32 blocks/px) ≤ 0.3 s; full refinement ≤ 6 s on 4 idle workers.
- Inspector slice: a 32² draft, then 128² with the vertical slice ≤ 300 ms p50 on one thread (bench row `slice.vertical128`) and a slice part ≤ 250 ms (`slice.partWorst`); the horizontal 128² at extent 8192 is reported (`slice.horizontal128`); the 256² refinement is SP10's (amended by SP3d).
- LOD L0 ring at 512 ≈ 44k samples ≈ 0.5 s CPU; tile ≤ 60 ms.

**Latency:**
- edit → visible ≤ 50 ms p95; relight ≤ 3 ms;
- a large build's paste → visible ≤ 0.5 s p95; the maximum paste ≤ 2 s (SP5c);
- decorate-scope Apply at RD12 in tuning mode ≤ 3 s;
- terrain Apply: first visible change near the player ≤ 0.5 s (recorded from SP4c's bench; gated by SP10);
- map preview after a spline edit ≤ 300 ms coarse: from the input event to the draw in which every visible level-256 tile of the draft (or a newer one) is drawn, measured as in the SP2b spec §2.8 (amended by SP2b).

## 8. Risks (with mitigations and kill criteria)

1. **COOP/COEP needed for the SAB.**
   - Mitigation: headers in vite.config for dev and preview; Docker runs vite; `vercel.json` sets the same headers on Vercel (D11); a startup `crossOriginIsolated` check with an error screen; packs load from local files only; no cross-origin subresources anywhere (COEP `require-corp`). Isolation also requires a **secure context**: dev, preview and Docker must be opened via `http://localhost:<port>` (or 127.0.0.1) or over HTTPS, and a reverse proxy in front of the container must terminate TLS and pass COOP/COEP through unchanged. When `isSecureContext` is false, the error screen names this cause. Every worker script response (Vite dev `?worker_file` modules, `/node_modules/.vite/deps/*`, built `assets/*.js`) must carry the headers too.
   - Kill: not taken; its window closed at SP5b. No SP of SP3a-SP5b met an isolation or concurrency problem it could not fix, so the store stays on the SAB and the switch to transferable snapshots is not made (amended by SP4b: the split moved Apply's rewrites of Published columns to SP4c, and SP5a's sim worker is deferred reclamation's first necessary consumer; SP4c's Apply frees and regenerates instead of rewriting). SP5b's saved worlds kept the sim worker the only writer of the open world, a Web Lock holds one tab per world, and every flush is one transaction carrying its `flushSeq`; the ordering problems found while planning and reviewing it (a replaced flush's reply, a rewrite at open that does not commit, a page restored from the back/forward cache, a backup's state built before an awaited read) were fixed inside that design. gen/light/mesh already run on plain ArrayBuffers in the harness, so a later switch would change only `store` and the transport.
2. **BatchedMesh with custom GLSL3 and an integer `data` attribute.**
   - Mitigation: an SP4a week-1 spike (stress test at Medium scale: ≈ 3.5k section instances, ≈ 0.75 M quads; remesh churn; `optimize`); pin three to `~0.186.1`; `WEBGL_multi_draw` detection; RegionMesh fallback behind the `SectionRenderer` interface.
3. **T cost of the full cave family in JS, plus DAG closures.**
   - Mitigation: interval early-outs, bench gates per SP, and the codegen kill criterion.
   - Knobs in reserve: octave pruning via amplitude arrays, and 4×8×4 cells for noodles (thinnest-axis metric C5 guards against blurring).
   - Outcome (SP6a; amended by SP6a): the cave tree made T 5-10× slower at D25's prototype (`terrain.real` p50 20-25 ms, the fill 14.8 s), so the SP6a spec §1.6's levers ran, each measured (the SP6a plan's Task 15): lever 4, the families that cannot be the minimum in a cell skipped (7a754d7); lever 5, octave pruning of the cheese and entrance noises (3b44852, the reserve knob, output-changing within push A); lever 6 recorded inert (its threshold never fires at the defaults; the SP6a spec's ruling R12); the Density tab's slices redrawn on release over the cave tree (6fad1f8, 1a5c9f2); seven output-keeping speedups of T (lever 7a: sub-blocks decided by their trilinear hulls, air witnesses, per-y and per-layer caches, the tag from the tap intervals; 23fa77c … f6b697a); and three more (lever 7c: the vertical density slice on the stage's compile, the loading screen that lets the integrated GPU sleep so the workers keep their clock; 30f1ae4, d07e907, 733d892). The fill (4.9 s) and `slice.vertical128` (133 ms) then met their gates; `terrain.real` p50 and `terrain.islands` did not, and their gates were set to the measurement (ruling R14: p50 ≤ 13, p99 ≤ 20 and p50 ≤ 14.5, p99 ≤ 26.5). The carvers' checkpoint (the plan's Task 36) met every gate, so the conditional round of levers (Task 37) was skipped, none being left (ruling R20 (a)). Task 48's render-side levers followed for the X-ray at RD 12 (L14): the RegionBatch policy v2 (compaction at 10 %, growth ×1.25 or to the waiting rows' fit, idle batches shrunk; 88beba2, dbd58fa), the X-ray batches drawing nothing while the X-ray is off (6a6f396), the map tool premounted hidden after the reveal and at idle, its marks hidden with it (59b367c, 06e591f, d486b0c, 12746af), and the refill levers (a) the map's tiles waiting while the world regenerates and (b) T, D and L taking the idle MESH slot (3cd6ca4, be1b61e). The codegen kill criterion did not fire (16.5 % of T, §7); the noodles' 4×8×4 knob was not needed.
4. **Hashed-lattice noise cost.** Kill criterion in 3.1 (measured at 1.06-1.27× the permutation variant in the SP1 spike).
5. **Thread oversubscription on 4-core laptops.** Adaptive throttle, pool ≤ 6, map/LOD/metric jobs ≤ 1 while generating.
6. **Cross-browser determinism.** detMath, IEEE-only arithmetic, arch bans, golden checks in the browser (the SP1 `?lab=noise` determinism panel, then `?selftest=1` from SP2a), a Bun (JavaScriptCore) golden check at every SP exit (D20), and absolute-state diffs.
7. **Concurrency bugs in the shared store.** Single writer by status, version and meshSeq discard, slab fuzz, edits never run beside a light job that reads them (SP5a's edit gate), and L3 checks incremental against full light after random edits.
8. **Memory at High and Ultra.** Uniform elision, proto retention limited to the outer rings, unload hysteresis, HUD slab usage, Ultra documented as desktop-only.
9. **Fluid runaway** (breaking an ocean wall into a cave net). Caps, sim distance, remesh throttle, dense diff format, F2. SP7c (amended by SP7c): finite volume, permanent flows capped at 12, the measured update cap (`SIM_MAX_UPDATES` 256, overflow deferred), the remesh throttle, F2 and L15. SP7f (amended by SP7f): permanent flows have no cap (§4.11's local rule); F2 is unchanged.
10. **Truncated settle fronts that look like walls.** A2 counts them; tune the cap and barriers. Fallback (policy B, only if A2 cannot be met): natural ticks inside sim distance with a lineage bit so only edit-caused flows persist (D18). SP7a (amended by SP7a): the SP7a distance caps (gone since SP7f, below; beside the nearest-drop search 4 / 2) and the A2 readings after settle (`unsupported` = `unsettled`, at most 0.074 % on fast (re-read at the SP7a spec's Task 48), 0.062 % on quick (its Task 31r) and 0.006 % on full (its Task 53's full-tier run, every group; Task 31 read the default group's 0.0034 % before Task 31r), against ≤ 0.1 % on every tier; the SP7a spec's Exit evidence) meet A2, so SP7a takes no fallback; policy B needs SP7c (the sim's ticks); `C7.waterWall`'s final definition and bound are SP7f's (moved from SP7d by the SP7d split, approval I; amended by SP7d), with the user's verdict on the fronts SP7a recorded ("quedan aceptables, anotamos para SP7b"). SP7c (amended by SP7c): policy B not needed (A2 met). SP7f (amended by SP7f): no front is cut by a distance: the caps are gone (a level restarts at a fall and runs out after 7 blocks of water, 3 of lava), and D settles each column over its 5 × 5 with the edge rule and the coast's fill (§3.9, §3.14), so a front can stop short only at that window's seams, which `C7.seamColumns`, `seamVoxels` and `seamFronts` bound against their pins, while `C7.waterWall` gates 0 on the rule itself and the runtime's local rule runs a touched front on to its end (§4.11).
11. **Tuning labour, or "tests pass but it looks bad".** Visual review of PNG slices, map snapshots and bench screenshots in every SP exit; the metrics dashboard; thresholds changed only by spec amendment.
12. **Metric-suite runtime growth.** Region cache keyed by genKey, and tiered suites.
13. **Save and golden churn during development.** An older generator opens with today's terrain (§2.7, SP5b).
14. **LOD mismatch** (overhangs, islands). T5 on LOD samples, fill mask, island terms, fog.
15. **Scope creep.** YAGNI list plus a cut line per SP (see the decomposition). After SP7e the app is a complete explorer and editor with water.
16. **Reveal cost while flying (SP7b).** Index writes and caps on the main thread and the iGPU; `reveal.frame`, the LR leg and every G1 cell (the Iris Xe; `docs/backlog.md`, "Stutter under heavy editing on the Iris Xe").
17. **u16 block states.** +55-60 % store memory and non-cube meshing/collision work. Mitigation: uniform-section elision, 4096-state cap, connection shapes derived rather than stored, `SHAPE_BOXES` restricted to the 11 listed models, shape quads excluded from greedy merging only.
18. **Audio autoplay and CPU.** Browsers suspend AudioContext until a gesture: `sound/engine` resumes on the first pointer-lock/click or key and, until then and only if the sound is not muted, shows a small sign. Effects and ambience are made in a worker of their own, after the first reveal but for the three echoes, and music on demand on the pool, phrase by phrase (SP8c3); the voice cap and, in SP8c2, emitter clustering bound runtime cost (AU2) (amended by SP8c1).
19. **The drain's pace and look (SP7c).** Local rules drain a lake as a ripple from the hole; the pace is judged by the user before tuning (the SP7c spec §13.2), and the drain map's bound stays the opening column's 3 × 3 (the user's 1a).

## 9. Contradictions resolved

| topic | chosen | rejected (why) |
|---|---|---|
| voxel store | SAB, 8 KiB block / 4 KiB byte channels, worker allocation | main-thread canonical store (main-thread gathers, fluid sim on main thread); fixed 16 KB slots with residency eviction (thrash and memory contradiction) |
| decorate contract | pull model over 3×3 proto with priority writes | own column + T-summaries (cannot do cross-border settle or ores) |
| settle | 5 × 5 with no distance cap and the edge rule (amended by SP7a, SP7f) | own column (water walls); 2-cycle CA (not exact); a whole-region settle (no bound on what a column reads) |
| relight | removal/add BFS with heightmap re-seed | ±15 slab (wrong for sky shafts) |
| batching | per-region BatchedMesh, 56 B/quad, real `position` | one batch per pass (whole-world `optimize` stalls); shared index (impossible) |
| tint | tint texture + colormap | per-section UBO (impossible under multi-draw) |
| density | typed column stage + closure DAG for the 3D composition | fixed formula (no structural experiments); full router with codegen (framework-first critical path) |
| noise | hashed lattice with axis pre-mix and 12 balanced gradients (kill criterion) | 256/512-permutation (single-stack periodicity; kept only as a bench comparator); GRAD16 (vertical anisotropy) |
| map | pool jobs, coarse-first | dedicated map worker (idle thread, oversubscription) |
| runtime fluids | edit-triggered only (the reveal replays generated state; it is not natural ticks: SP7b) | natural ticks + lineage bit (sim storms entering sim distance; world ≠ gen + diffs) |
| shadows | custom depth pass inside materials | SunLight (no shadow chunks for custom ShaderMaterial) |
| AO | preset-scaled (off at Low) | always on (the user listed AO as a preset setting) |
| save binding | (generatorVersion, seed, stageHash('decorate'), i.e. generation-scope params only) (SP5b: a mismatch opens with today's terrain and a notice) | (seed, paramsHash) only (silent misalignment after generator changes) |
| block ids | u16 states, connection shapes derived (user decision D12) | u8 ids without states (crude structures) |
| hosting | Vite / Docker / Vercel with headers | coi-sw.js service worker (not needed once Vercel headers are available) |

## 10. Decomposition into sub-projects

Each sub-project runs its own cycle:

1. **Spec** in `docs/superpowers/specs/YYYY-MM-DD-sp<N>-<topic>-design.md`, refining the sections of this document it touches.
2. **Plan** in `docs/superpowers/plans/…`, one checkbox task per commit.
3. **Implementation** with TDD (vitest), conventional commits scoped by area (`feat(gen):`, `feat(render):`, `fix(store):`, `test(metrics):`, `docs(spec):`, …).

**Definition of done** for every sub-project:
- `npm run build`, `npm test` and `npm run test:metrics:full` pass for **every metric ID active at this SP**. Each ID (or ID part) carries `activeFrom: 'SPn'` in `test/thresholds.ts`, set to the first SP that lists it in its exit; once active it stays gated in every later SP. Metrics not yet active are skipped, not failed.
- The bench stays within +30 % of `baselines.json`.
- The visual review is done (PNG slices, map snapshots and screenshots attached to the SP spec).
- From SP2a on, `?selftest=1` matches the goldens in the browser (SP1: the `?lab=noise` determinism panel over the SP1 goldens).
- The app still runs.

Thresholds are locked (`thresholds.lock.json`) and goldens are gated (§6.2). Sizes: S ≈ 2-4 days, M ≈ 1-2 weeks, L ≈ 2-3 weeks of focused work.

**Cut lines.** Every SP names a cut line: what may slip if it overruns. A slipped item moves to a named receiving SP by amending this section, and the receiving SP adds it to its exit. Default receivers: SP0 Vercel preview check → SP4a (not needed: the production deploy was verified, so nothing moved); SP2b share preview and cross-section → SP10 (both delivered in SP2b, so nothing moved); SP3b worker-split slice → SP3d (delivered in SP3b, so nothing moved); SP3d inspector pins → SP10 (delivered in SP3d, so nothing moved); SP3e islands surface branch → SP12 (delivered in SP3e, so nothing moved); SP4a loading-screen panoramas → SP4b (delivered in SP4a, so nothing moved); SP4b deferred-reclamation primitive → SP5 (delivered in SP4b, so nothing moved); SP4c climate-grid cache → SP10 (moved: the in-world preview's `lastLatencyMs` stayed within the SP4c spec §6.4's 500 ms and the user found the map in mode B acceptable); SP4c map's regeneration readout → SP10 (delivered in SP4c, so nothing moved); SP5a palette search → SP10 (delivered in SP5a, so nothing moved); SP5b worlds-menu polish (the Load list's place count) → SP10 (delivered in SP5b, so nothing moved); SP5c replaced-block overlay → SP10 (delivered in SP5c, so nothing moved); SP7a vertex waves → SP11; SP7a X-ray fluid tint → SP10 (delivered in SP7a, so nothing moved); SP7a slice aquifer fluid → SP10 (delivered in SP7a, so nothing moved); SP7a walk fluid height → SP7b (delivered in SP7a, so nothing moved); SP7a bench water segment → SP11 (delivered in SP7a, so nothing moved); SP8a animation frames → SP11; SP8d fence gates and trapdoors → SP12; SP8b1 the fourth deepslate variant, the hover names and the X-ray's film over ice → SP8b2; SP8b2 giant trees and boulders → SP12; SP8b3 fossils → SP12 (amended by SP8b1); SP8c2 HRTF → SP11 (amended by SP8c1); SP9 jungle temple and village depth > 4 → SP12; SP11 Ultra shadows, 3D clouds and Fabulous water → SP12; SP6a underground-only carver and spaghetti-2D rarity bands → SP12 (delivered in SP6a, so nothing moved); SP6a cave finder → SP10 (delivered in SP6a, so nothing moved); SP6b Find-a-cave-biome buttons → SP10 (delivered in SP6b, so nothing moved); SP6b map cave-biome layer → SP10 (delivered in SP6b, so nothing moved); SP6b Cave biome slice field → SP10 (delivered in SP6b, so nothing moved); SP6b RegionMesh region culling → SP11 (delivered in SP6b, so nothing moved); SP7e extra lava reactions → SP12; SP7c HUD sim figures → SP7e (delivered in SP7c, so nothing moved); SP7c floodedCave link → SP7e (delivered in SP7c, so nothing moved); SP7b Fancy facets → SP11 (delivered in SP7b, so nothing moved); SP7b reveal leg → SP11 (delivered in SP7b, so nothing moved); SP7b masked readers → SP7c (delivered in SP7b, so nothing moved); SP7b lava reveal → SP7c (delivered in SP7b, so nothing moved); SP10 seed sweep and column-status heatmap → SP12. SP12's exit requires no open cut-line items, unless the user explicitly dropped one and the impact on its D-decision is recorded.

**SP0 — Scaffold and guardrails** (S; no dependencies)
- Repository scaffold at the root: Vite, TS strict, three `~0.186.1`, vitest projects (unit / arch / metrics-fast / metrics-quick / metrics-full / bench; see the SP0 spec).
- Headers exactly `Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Embedder-Policy: require-corp`, set in vite.config `server.headers` and `preview.headers` and in `vercel.json` with `source: "/(.*)"`. Dockerfile and the repository's own `docker-compose.yml` (service `world-imaginer-voxel`, port 5183, default compose network); README and CLAUDE.md updated with the real commands; GitHub Actions CI (`.github/workflows/ci.yml`: `npm ci`, `npm run build`, `npm test`, `npm run test:metrics`, on push and PR; the region-cache step for `npm run test:metrics` arrives in SP3b, caching `test/.cache/regions` only; amended by SP3a).
- Arch tests (imports, banned APIs, no numeric tunables in `gen/`, no audio assets, no imports outside the project); thresholds-lock (with `activeFrom`) and goldens commands.
- Capability probe: `isSecureContext`, `crossOriginIsolated` in the page **and in a module worker** sharing one SAB, `WEBGL_multi_draw`, timer query, max texture layers, WebGL renderer string; an error screen that names the missing condition.
- CSS-grid shell and HUD.
- **Deliverable:** a page with a sky-coloured three.js canvas and the capability report.
- **Exit:** arch tests green; CI green on `main`; SAB round-trip test across 2 `worker_threads`; thresholds-lock test; build passes; manual check in dev, preview and a Vercel preview deployment (triggered by the user) that both the page and a module worker report `crossOriginIsolated === true` and share one SAB.
- **Cut line:** the Vercel preview check (→ SP4a).

**SP1 — Deterministic math core** (M; SP0)
- hash, rng, seed text, detMath; hashed-lattice `lattice3`, OctaveNoise, NormalNoise, CDF; nested Hermite splines; ParamSchema + meta, profiles skeleton, presets envelope, migrate, canonical JSON, genKey; stage registry and stageHash (spec `2026-09-27-sp1-deterministic-math-core-design.md`).
- **Deliverable:** `?lab=noise` page: inspector and A/B comparison of any schema noise field with its histogram, gradient rose and statistics, plus a browser determinism panel over the SP1 goldens.
- **Exit:** N1, N2, N3, N5, N6, U4 (all parts, including README freshness); detMath error ≤ 2e-6 and its design bounds; spline tests; `PERLIN3_SD` and `PERLIN2_SD` pinned; SP1 goldens recorded; bench baseline recorded; noise kill criterion evaluated (§3.1); the lab's determinism panel green in Chrome and Firefox and the Bun (JavaScriptCore) golden check green (D20).
- **Cut line:** the lab's A/B mode (→ SP10).

**SP2a — Column stage, worker pool and map** (L; SP1). Spec: `2026-09-28-sp2a-column-stage-map-design.md` (the 2026-09-28 split of the former SP2).
- Climate with warps and CDF, PV fold; offset / σ / jag splines in blocks; steep from the halo; rivers (channel, valley, gorges) and lakes (column terms); a 2D `surfaceEst = offset` (SP3b keeps it for the map, the biome picker and the column stage; its 3D `surfaceEst3` is used by the voxel metrics and later consumers; amended by SP3b); surface biome registry, picker and zoom; spawn search; ColumnSample LRU; point reference `columnPoint` and batched `buildColumnSample`, bit-exact at quart corners.
- Task pool and protocol (`MAP_TILE`, `point`, `selftest`); the standalone `?map` page (coarse-first tiles; biome, relief, rivers, lakes, raw fields and offset/σ/jag layers; hover; spawn marker; click shows a coordinate); seed box, ready-profile select and a JSON patch box over `WorldSession`, in the URL hash.
- `?selftest=1` page: recomputes column-stage and map-tile golden hashes in a real module worker.
- **Deliverable:** an interactive world map of the default and large_biomes worlds, parameterised by URL patch.
- **Exit:** B1, B4 (climate parts), N4, T6, T7, T8, T1lowland; a unit test that the terrain does not depend on the biomes (in place of T3 on 2D relief; SP2a spec §12); B2 (length, share, mouths, gorges) and B5 (lakes per km², share with Lw ≥ 70) on the column stage; DT2 batch == point (column stage, bit-exact); two workers produce byte-identical map tiles; P1 Column ≤ 0.7 / 1.2 ms; first coarse map image ≤ 0.3 s; session unit tests; `?selftest=1` green in Chrome and Firefox.
- Received from SP1 (its spec §10): author the `shape.*` defaults with `autoTangents`; clamp jag and σ with `max(0, ·)`; check the lowland band (≈ 34 % of land in [66, 76) on the pure offset) as a diagnostic; add `CURRENT_SP` that hides profiles before their `readyFrom`; put the profile id in the world URL hash.
- **Cut line:** the raw W/T/H/R layers and the spawn fallback refinement (→ SP2b).

**SP2b — Parameter tooling** (M; SP2a)
- Schema-driven parameter panel with scope badges; nested Hermite spline editor (typed coords, histogram overlay, area shares, blocks y-axis, cross-section); biome table with share preview; presets UI over the SP1 envelope (import loads, export writes the draft), all editing `WorldSession`.
- **Deliverable:** the SP2a map updates live while splines and biome boxes are edited; a 1-10 biome-size slider drives `climate.scaleMul = 4^((v − 5)/5)` (5 = default, 10 = large_biomes; user request 2026-09-29).
- **Exit:** U2 for column-scope params; spline-edit map preview ≤ 300 ms; preset unit tests; the SP1 deferred minors reachable through the editor (spline knot/tangent bounds, tiny amplitudes).
- Received from SP2a (amended by SP2b): the raw W/T/H/R layers and the grid overlay exist; the spawn fallback refinement is closed as not needed (N4 spawnOnLand is 100 % over 64 seeds with the SP2a fallback).
- Handed on (SP2b spec Appendix A): SP2a minors 5 and 6 → SP3 (SP3b after the split; SP3b moves minor 6 on to SP3c); the `?lab=noise` minors → SP10.
- **Cut line:** the biome share preview and the cross-section profile (→ SP10). Both were delivered in SP2b, so nothing moved to SP10.

SP3 was split on 2026-10-02 into SP3a, SP3b and SP3c (amended by SP3a; the SP3a spec's Decisions): the context review sized it at 9-12 weeks, three to four times an "L". SP4 and SP6 depend on SP3b; SP3c can run alongside SP4 (now SP4a and SP4b; SP4a depends on SP3b).

SP3b was split on 2026-10-07 into SP3b (density and terrain shape) and a new SP3c (surface rules and terrain palette), and the former SP3c (draft presets, inspector and slice viewer) became SP3d (amended by SP3b; the SP3b spec's Decision 1 and §12). SP4 depends on SP3b and SP6 on SP3c; SP3c and SP3d can run alongside SP4 (now SP4a and SP4b; SP4a depends on SP3b).

SP3d was split on 2026-10-09 into SP3d (editable density and surface rules, inspector and slice viewer) and a new SP3e (the draft presets), at the user's request (the SP3d spec's Decision 1). SP3e depends on SP3d; SP3c, SP3d and SP3e can run alongside SP4 (now SP4a and SP4b; SP4a depends on SP3b).

**SP3a — Block registry, voxel store and region harness** (M; SP2b). Spec: `2026-10-02-sp3a-blocks-store-harness-design.md`.
- SAB store (two slab pools over growable buffers, CAS free stacks, refcounts, torus table, section descriptors, aux, per-scope epoch cells), on a SharedArrayBuffer or a plain ArrayBuffer; the block registry with air, stone and bedrock and `test/stateIds.lock.json`. **The u16 block-state encoding, the fluid byte and the light byte are frozen here, together with the property model, the registry API and the append-only id rule (§2.2).** Frozen means the encoding, the property kinds and the API; later SPs still add block types, SoA columns and per-state values (the block list grows in SP6b, SP8a, SP8b1 to SP8b3 and SP9).
- A provisional T stage that fills columns from the 2D world (bedrock, stone, water up to surfaceWaterLevel, air) through the store API.
- Harness `genRegion` (orders, 1 or 4 threads, region cache keyed by genKey + srcKey + format, PNG slices); the slice job and a Voxels mode in the `?map` cut-line cross-section; `?selftest=1` extended to proto region hashes (`sp3a.*`).
- **Deliverable:** real voxels: the vertical slice of the provisional terrain under the cut line, and the harness PNG slices.
- **Exit:** DT1 on the provisional T; M1 (registry parts); slab fuzz extended to promotion, sharing and the torus (4 threads × 100k ops, both pools, growth; 0 double allocations, 0 lost slots, exact refcounts); `?selftest=1` with the sp3a region hashes.
- **Cut line:** none named by the SP3a spec.

**SP3b — Density and terrain shape** (L; SP3a). Spec: `2026-10-07-sp3b-density-terrain-design.md`.
- Density: Expr, closure compiler with stage placement, reference interpreter, interval bounds with early-outs, probe; the default terrain expression without caves, with the `islands` DAG term (−1e6 by default).
- `surfaceEst3`: the 3D surfaceEstimate by bisection on the `terrain` tap, used by T5 and later consumers; the map, the biome picker and the column stage keep the 2D `surfaceEst` (amended by SP3b).
- The real T stage (air, stone, bedrock and water) with the general v0 water fill so oceans, rivers and lakes are visible early (air with top − 12 < y ≤ surfaceWaterLevel, `top` being the position's highest stone, becomes water sources; everything else stays dry; SP3a's provisional T is its no-overhang case); it writes aux B and bumps the `terrain` stage and `GENERATOR_VERSION`.
- The slice job split across workers; the CI `actions/cache` step for `test/.cache/regions` before `npm run test:metrics` (moved from SP3a, whose provisional T regenerates a 32 × 32 region in about a second).
- **Deliverable:** 3D voxel terrain from the density DAG with water, in the harness slices and the Voxels mode.
- **Exit:** as the SP3b spec §11: DT1 on the real T, DT2 (probe == bulk, compiled == reference bit-exact); T1, T2, T3 (stratified over lowland borders, gated on the full tier), T4 and T5 on voxel terrain (true top from WORLD_SURFACE_WG); every 2D metric still passes; P1 bench: T without caves ≤ 4 ms p50.
- Received from SP3a (its spec §10): T3's redefinition before it gates and T1's lowland band; the cost of the biome height filter on the real `surfaceEst` (settled by keeping the 2D estimate there); the Expr ops' exact semantics and interval rules; SP2a minor 5 (handed to SP3 by SP2b; minor 6 moves to SP3c); the ocean-floor σ/jag stripe.
- **Cut line:** the worker-split slice (→ SP3d). It was not taken: the slice was split across the workers in SP3b, so nothing moved.

**SP3c — Surface rules and terrain palette** (M; SP3b). Spec: `2026-10-07-sp3c-surface-rules-palette-design.md`.
- Surface-rule data tree, compiler with a general fast path, reference evaluator and whole-column scan (§3.11: bedrock, the sky-open skin, deepslate, palettes, snowline, cliffs, badlands bands); bedrock dithered over −63 … −60, deepslate over 1 … 7, in MC's order (§3.11, amended by SP3c).
- The terrain palette (22 types, §2.2) appends to the registry and the lock, with an `sp3c.registry` golden over the appended states and an `sp3c.surface.ops` golden over a fixture tree; `GENERATOR_VERSION` 5.
- B4's voxel parts (snow in desert, coast-band beach/stony shore/snowy beach share, land-biome tops below sea level outside rivers and lakes), a voxel river-water check (SP2a minor 6) and S1 (buried surface blocks, grass off the sky-open run and y mod 16 parts), S2, S3 (snowline part); DT2's surface parts; U2 over every `surface.*` leaf.
- **Deliverable:** biome surfaces on the voxel terrain (the 22-block palette, surface rules, dithered bedrock and deepslate, snowline, cliffs, badlands bands), in the harness slices and the Voxels mode with the hover rule id (amended by SP3c).
- Received from SP3b (its spec §13): the `sp3b.registry` golden named by SP3a, renamed `sp3c.registry`; SP2a minor 6; lake-rim islets and the shoreline zoom fringe (measured on voxels as ungated diagnostics and handed to SP10 by the user's decision, the SP3c spec's Decision 2 and §11).
- **Exit:** as the SP3c spec §9: build, tests and full metrics with DT1, DT2 (`probeBulk`, `surfaceProbeBulk`, `surfaceReference`), S1-S3, the B4 voxel parts and the river check active, T1-T5 still passing and U2 deciding every `surface.*` leaf; CI green; the 22 states appended and `sp3c.registry` recorded; only the allowed goldens change at `GENERATOR_VERSION` 5, `?selftest=1` in Chrome and Firefox and Bun all keys; the bench (every pre-SP3c row within +30 % except `terrain.real`, `terrain.real` p50 ≤ 4 ms, the exit run against the new baseline); the user's visual review, including the 2D-defect decision.
- **Cut line:** `bandlands` (→ SP10, with badlands taking `terracotta` as its under block), decided before its leaf enters the schema lock. It was not taken: `bandlands` shipped in SP3c.

**SP3d — Editable density and surface rules, inspector and slice viewer** (M; SP3c). Spec: `2026-10-09-sp3d-editable-dag-inspector-design.md`.
- `density.defs` and `surface.rules` as editable `json` leaves whose defaults are today's trees as data with parameter refs (SP3b's `SLIDE`, floor and ceiling terms and `islands` included), tap mutes, untrusted-JSON validation (canonical-safe bounds, refs over static ranges in every numeric field, bounds on every def and muted subtree, a column-cost bound, NaN-free magnitude analysis, interval poison, no non-colliding rule states), `SCHEMA_VERSION` 2.
- The Density tab of `?map`: tree, node form, JSON editor, hover value; the slice viewer (final density, any node, blocks and rule masks on vertical slices along the cut line, horizontal XZ slices of 256-8192 blocks; diverging colormap, 0-contour, histogram; a 32² draft then 128²; a deterministic op-weighted work bound) on the new `fieldSlice` and `fieldProbe` jobs.
- **Deliverable:** editable terrain trees with live slices and the node inspector.
- Received from SP3b (its spec §13): the validation of untrusted `density.defs` (delivered: the SP3d spec §1.7, §1.9); from SP3c (its §11): `surface.rules` editable, non-colliding states rejected, the fast-path contract.
- **Exit:** as the SP3d spec §11.
- **Cut line:** inspector pins (→ SP10). It was not taken: up to 3 pinned slices shipped in SP3d, so nothing moved.

**SP3e — Draft presets** (M; SP3d). Spec: `2026-10-16-sp3e-draft-presets-design.md`.
- Draft `floating_islands`, `amplified` and `archipelago` presets on the editable DAG (terms, splines and params; the islands surface-rule branch), so per-preset goldens and SP11's LOD island scan have a target; their profiles become selectable (`readyFrom: 'SP3e'`); the `islands` group and a real `islandMask`; Z1-Z3 measured on the drafts (SP12 stays their final gate); island-edge springs stay with SP8b.
- **Deliverable:** the three selectable draft presets.
- Received from SP3a (its spec §10, moved from SP3d): archipelago's ocean share against B1's 45 % cap (delivered: per-profile B1 parts, archipelago 55-80 %); amplified's offset multiplier and the 320 range (delivered: in the density tree, with the slide at 300-314 and a soft ceiling from 270).
- Received from SP3d (its spec §13): presets as overlays holding whole trees, the islands term and `islandMask` in `COL_FIELD_BOUNDS`, the islands surface-rule branch, Z1-Z3 on the drafts and per-preset goldens (delivered: SP3e spec §1-§6); island-edge springs → SP8b; ref-target widening and the defs-based restructuring closed as not needed (SP3e spec D12-D13); the column-cost maxima unchanged (every preset tree ≤ 1.6 % of them).
- **Exit:** as the SP3e spec §10.
- **Cut line:** the islands' own surface branch (→ SP12). It was not taken: the branch shipped in SP3e, so nothing moved.

SP4 was split on 2026-10-20 into SP4a (the world in 3D, loaded once) and SP4b (streaming and life), at the user's request, so the user sees the world in 3D early (the SP4a spec's Decisions confirmed by the user, item 2).

SP4b was split on 2026-10-23 into SP4b (streaming) and SP4c (the map in the world and live editing), at the user's request, so the world streams without an edge before the map and editing move into it (the SP4b spec's Decisions confirmed by the user, item 1).

SP5 was split on 2026-10-27 into SP5a (build and walk), SP5b (saved worlds) and SP5c (the selection tool), proposed in brainstorming because it grew past M and accepted by the user ("Vamos con esta partición"); each is testable on its own (the SP5a spec's Decisions confirmed by the user, item 1).

SP6 was split on 2026-11-02 into SP6a (the shape of the caves) and SP6b (cave biomes), proposed in brainstorming because it grew past L and accepted by the user ("Sí, partámoslo en SP6a y SP6b"); each is testable on its own (the SP6a spec's "What was agreed", item 1).

SP7 was split on 2026-11-17 into SP7a and SP7b (the user: "Estoy de acuerdo con la forma 1"): SP7a (water in the generated world) and SP7b (fluids that move when you edit), proposed in brainstorming because SP7 grew past L, so SP7a delivers the waterfalls in the first merge and the runtime sim, the riskiest part, comes on its own; each is testable on its own (the SP7a spec's "What was agreed", item 5).

SP7b was split on 2026-11-28 into SP7b, SP7c and SP7d (the user: "Sí, de acuerdo con la división y el orden"): SP7b (the water is seen falling, and the surface is right), SP7c (the water moves when you touch it) and SP7d (the generated water fronts), after the user chose option C for SP7b's scope ("Vamos con la C") and the natural reveal built by approach B ("Sí, vamos con la B"); each is testable on its own (the SP7b spec's "What was agreed", items 1-5).

SP7c was split on 2026-12-04 into SP7c and SP7e (the user: "La A, en dos partes"): SP7c (the water moves when you touch it) and SP7e (lava and the tools meet the water), so the water sim, the riskiest part, lands with its performance gates on its own; SP7c is built by approach A, local per-voxel rules ("Vamos con la A"); each is testable on its own (the SP7c spec's "What was agreed", items 1-5).

SP7d was split on 2026-12-15 into SP7d and SP7f (the user: "Dos SP: primero simplificar el agua y las mediciones"): SP7d (simpler water, lighter measurement) and SP7f (the generated water fronts).

SP8a was split on 2026-12-28 into SP8a (textures) and SP8d (block shapes): textures first, at the user's word.

SP8b was split on 2026-12-30 into SP8b1 (ores, ice and surface lava lakes), SP8b2 (trees and plants) and SP8b3 (decorated caves), in a chain: the three parts proposed below on 2026-12-27, confirmed by the first one's design (the SP8b1 spec §11).

SP8c was split on 2027-01-01 into SP8c1 (effects and ambience), SP8c2 (placed sounds: waterfalls, lava, currents) and SP8c3 (music and sound packs), made in that order: the two parts proposed on 2026-12-27, with the sounds that have a place in the world taken out of the first (the SP8c1 spec §1, §12) (amended by SP8c1).

**SP4a — The world in 3D, loaded once** (L; SP3b). Spec: `2026-10-20-sp4a-static-world-renderer-design.md`.
- The week-1 spike (RegionBatch, the shared store in the browser); RegionMesh as the second `SectionRenderer`, selected without `WEBGL_multi_draw` (Firefox); the one-shot load around the spawn or a chosen point (rings, the coordinator's core, T/D/L/MESH_COLUMN jobs on the shared store); the D skeleton with the final heightmaps; the exact light job (FULL_FACES-aware, water stopping the sky fall and dimming by 1 per block); the padded greedy mesher with `PACK_LAYOUT`, AO, smooth light and connectivity; the still-water mesher; materials v1 with Fast water, the flat-colour array, sky dome with sun, elevation-based day/night, fog; the spectator controller, floating origin, FPS limiter, HUD counts, `ui/help.ts` with the key map as data; a minimal start screen at `/` (the full start and worlds menu is SP5b's); the loading screen with panoramas, tips and progress; the flight route.
- **Deliverable:** fly through the RD12 world around the spawn with day/night and translucent oceans, after a start screen and a loading screen, in Chrome and Firefox.
- **Exit:** as the SP4a spec §11.
- **Cut line:** the panoramas (→ SP4b). It was not taken: the panorama tool and its six panoramas shipped in SP4a, so nothing moved. The RegionMesh fallback was required by the capability probe (Firefox lacks `WEBGL_multi_draw`), so it is not cuttable.

**SP4b — Streaming** (L; SP4a). Spec: `2026-10-23-sp4b-streaming-design.md`.
- The CI unit sharding (first); the store's concurrency fixes (SP3a §10 as the SP4a spec §2.6 hands them over: the claim generation, monotone versions, the alive bit, deferred reclamation, the lock owner, the race fuzz) and the per-scope epoch cells; the streaming coordinator (per-slot states, needed and retained sets around the camera, four heaps with the view term, re-centring, reader pins, cancellation, unload hysteresis, proto retention and `T(protoOnly)`, the adaptive throttle, the upload budget, the per-column atomic reveal); both section renderers' streaming halves (RegionBatch's reservations and region-local instances, RegionMesh's arena with sub-allocated ranges and `addUpdateRange`); horizontal flight; live render distance; the removal of SP4a's edge features; the `?bench=medium` route.
- **Deliverable:** fly anywhere, as far and as fast as the user likes, without stutter while the world streams around the camera, with the render distance changed live.
- **Exit:** as the SP4b spec §10.
- **Cut line:** deferred reclamation's primitive (→ SP5). It was not taken: deferred reclamation shipped in SP4b, so nothing moved.

**SP4c — The map in the world and live editing** (L; SP4b). Spec: `2026-10-25-sp4c-map-in-world-design.md`.
- The map tool shared by `?map` and the M overlay; teleport (instant, no loading screen, nearest-first, 24 blocks above the surface or the water); Apply v1 live (one pool, the world holding while the pool holds an unapplied draft; the per-column epoch as the interned genKey; stale columns freed and regenerated nearest-first while their old meshes stay shown; the renderers' swap; `invalidation.ts`); undo and redo live; the two editing modes, remembered (A full screen with "Watch live", B side by side); the pool's two lanes with the MAP cap by visibility.
- **Deliverable:** teleport from the map and edit the world live in both modes.
- **Exit:** as the SP4c spec §14 (R7's Apply part; the scheduler test "old meshes kept on Apply"; G1's live cells).
- **Cut line:** the climate-grid cache and the map's regeneration readout (→ SP10). The readout was not cut: it shipped in SP4c. The climate-grid cache moved to SP10: in the production check the in-world preview landed within 160 ms of each edit in mode B, against the SP4c spec §6.4's 500 ms, and the user found the map in mode B acceptable.

**SP5a — Build and walk** (L; SP4b, SP4c). Spec: `2026-10-27-sp5a-build-and-walk-design.md`.
- The sim worker owning Published final sets (thread 15); DDA raycast with outline; hotbar; break, place and pick; the creative palette (E) with search; orientation for logs, torches, wall torches and ladders; 25 building and terrain types with provisional torch, wall-torch and ladder boxes; still lava from the bucket; edit-priority remesh (−1000); incremental relight with the sky re-seed; the in-memory DiffStore with read-through; walk controller (swept AABB, step-up, ladders, swimming in water and lava, ice, unloaded ≠ solid, unstuck); walk mode's teleport (the SP4c spec §3.5); block undo and redo by the controls owner.
- **Deliverable:** build and walk in the world; edits kept for the session.
- **Exit:** as the SP5a spec §12 (L3; E5's session part; G2's edit part; relight ≤ 3 ms p95; physics and palette unit tests).
- **Cut line:** palette search (→ SP10). It was not taken: palette search shipped in SP5a, so nothing moved.

**SP5b — Saved worlds** (L; SP5a). Spec: `2026-10-29-sp5b-saved-worlds-design.md`.
- The start and worlds menus at `/`; the Settings screen (G; Graphics and Controls); IndexedDB persistence (diff codec, single-transaction flush every 2 s and on pagehide, `stateTable` remap); `.wiworld` export and import; the world-modification mode and the automatic backup copy in place of the fork dialog; saved places as a section of each saved world's map.
- **Deliverable:** reload and get the same world, export and import in another browser profile.
- **Exit:** as the SP5b spec §12 (E1-E4, E5's flush part, E6 as redefined there, E7; the failure criteria's gates `G2.flush` and `G1.enter`, with the SP5b spec's thresholds; the user's check).
- **Cut line:** the Load list's place count ("· n places" on Load world's rows) (→ SP10). It was not taken: the place count shipped in SP5b, so nothing moved.

**SP5c — The selection tool** (L; SP5b). Spec: `2026-11-01-sp5c-selection-tool-design.md`.
- Select a 3D volume; copy, cut, paste and move with a ghost preview and 90° rotation; the clipboard survives reloads (stored in IndexedDB `wi10`, its `meta` store or a store of its own by a version bump; a paste is one block-history step, which SP5b persists).
- Q (the tool), Ctrl+C / Ctrl+X / Ctrl+V, N (move, the source back to the terrain); a ghost that rests on the aimed surface, turned with the wheel; one clipboard per browser in `meta`; at most 64 blocks a side and 32,768 changed blocks per operation (SP5c).
- **Deliverable:** select, copy, cut, paste and move a volume.
- Received from SP5b (its spec §10; amended by SP5b): the user's notes from SP5b's check (2026-11-01; the user: "Lo podemos arreglar en SP5c"): a Save button for Load world's Rename, which keeps the name only with Enter; a notice, when Modify terrain is switched on, that a terrain change will make a backup copy; a hover tooltip on the map's disabled parameters ("enable 'Modify terrain' to edit here") (delivered: the SP5c spec §7, D17-D19).
- **Exit:** as the SP5c spec §16 (`L3.paste`, `E3.paste`, `E5.paste`; `paste.max`, `paste.maxLit`; `G2.paste` with the SP5c spec's thresholds; the three notes received from SP5b; the user's check).
- **Cut line:** the replaced-block overlay (the red cubes; the label's counts "n blocks change, m replaced" stay) (→ SP10). It was not taken: the overlay shipped in SP5c, so nothing moved.

**SP6a — The shape of the caves** (XL; SP3c, SP5c; walking for in-game review from SP5a). Spec: `2026-11-02-sp6a-cave-shapes-design.md`.
- Cave family terms in the default DAG, one interpolated slot per family (cheese / layer / pillars, spaghetti 2D and 3D with rarity, noodle, entrances, roughness, cheese roof term, the wet roof); worm, underground-worm and ravine carvers (detMath, LRU, a window of 11 chunks); the cave-type tag channel, the X-ray (X, PageUp/PageDown/Home), the cave-type slice field and the Caves tab; the cave parameters (the `caves` group); the light floor and night vision (L).
- **Deliverable:** explorable caves with visible surface entrances and ravines, seen through the X-ray.
- Received from SP3e (its spec §12): exclude cave-detached runs above y 180 from the floating_islands island branch, water v0's island rule and the surface scan's sky-open run under islands when caves reach y ≥ 181 (delivered: the SP6a spec §1.4, D8: no cave air at y ≥ 180, so water v0's island rule and the sky-open run stay exact; except the island branch over cave-hollowed summits → SP12 with the summit caps, the SP6a spec D31 and its Point 2).
- **Exit:** as the SP6a spec §16 (C1-C9; re-asserted with caves: L2, S1 `grassSky0`, DT1, DT2 probe == bulk and the tag; P1 T ≤ 13 ms p50, ≤ 20 ms p99 (`terrain.islands` ≤ 14.5 ms p50, ≤ 26.5 ms p99; set to the measurement after D25's levers, the SP6a spec's Threshold log); the DAG-closure overhead measured; L13 and L14; the user's check).
- **Cut line:** in this order, the Caves tab's Find buttons ("Nearest <kind>"; D16's review links replace them for the user's check; the search job stays for L13) (→ SP10); the spaghetti-2D rarity bands (rm2 = 1 stays; the `spaghetti2d.scales` leaves go with them) (→ SP12); the underground-only carver (with its `undergroundWorms` leaves; C3's carvers share then counts worms and ravines) (→ SP12). Each is cut whole. It was not taken: the Find buttons, the spaghetti-2D rarity bands and the underground-only carver shipped in SP6a, so nothing moved.

**SP6b — Cave biomes** (XL; SP6a). Spec: `2026-11-12-sp6b-cave-biomes-design.md`.
- A cave-biome picker per block from per-position climate, depth and border noises (lush, dripstone, **abyss**) with cave floor and ceiling rules (rule 4); the abyss's rock and palette; seven new blocks; the rock floor above the bedrock; the X-ray coloured by cave biome (C); the map cave-biome layer, the Cave biome slice field and the Caves tab's biome finder; the `cave_heavy` preset; cave culling (§4.15) with R3.
- **Deliverable:** cave biomes recognised by their blocks.
- Received from SP6a (its spec §14; amended by SP6a): the 3D quart cave-biome picker and its registry (§3.10; the depth axis, §3.2) (delivered per block, the SP6b spec D16: per-position climate and depth perturbed by border noises, jittered per voxel; the registry's boxes as `caves.biomes.*` leaves); `caveBiomeQ` in aux B (§2.3) (delivered: written by T beside the `cave` byte's nibble); the `caveBiome` condition and rule 4 before rule 2 (§3.11) (delivered: rule 4 at `root.rules[2]`), with `secondaryDepthRange` if its rules need it (not needed: → SP8b3, the SP6b spec D18); the abyss palette, lush and dripstone blocks (the brief: very dark stone with faint veins, cracked variants, shale strata, ash floors, flat colours until SP8a; the `SOUND` group `abyss`, §2.2) (delivered: the seven blocks, ids 58-64, the SP6b spec D36; the abyss's rock all through by the `strata` rule kind, D19); the X-ray coloured by cave biome (the `xray` pack variant's 4 reserved bits, read from aux B by the mesh job) (delivered: the bits read from the `cave` byte's nibble, D17, in place of aux B; C switches the colours, D7); the map cave-biome layer and the slice view's biome3d field (delivered: the layer at a chosen y, §5.6; the "Cave biome" field, §5.5); `cave_heavy`'s overlay on the SP6a spec §4's leaves, `readyFrom` 'SP6b' (delivered: §3.15); B3 (delivered: per 8 × 8 km window, with its border parts and the abyss rock's boundary, §6.4); C1's cave_heavy 10-22 % recorded (delivered: recorded, gated in SP12); **cave culling** (§4.15) with R3 (§6.4), the raycast visibility reference (§6.1), `connectivity15` in the staging (the SP4b spec :632) and the meta bits 17-31 (§2.3), skipping the X-ray pass while the X-ray is on (delivered: §4.15; the meta bits 17-31 stay 0, the walk reading `connectivity15` from the staging; R3's `wronglyCulled` and `popIn` 0, `culledUnderground` ≥ 50 %); C1-C9, L2, S1, DT1 and DT2 re-asserted (DT2's surface parts with the cave rules) (delivered, with C7's bottom parts and DT2's `caveBiomeProbe`); P1 re-measured with about 300 cave quarts (§7) (delivered: §7's T row as measured); `GENERATOR_VERSION` bumped again (delivered: 9); new block states join the clipboard by state key and turn with `rotateState` (the SP5c spec §14) (delivered: the seven property-less states round-trip by key and turn to themselves); the user's words that cave biomes give "variedad y bloques característicos a las diferentes cuevas", so each zone is recognised by its blocks (built: rule 4's skins and the abyss's rock; the user's check judges it); the abyss really dark from SP6b with SP6a's light floor (0.02, the SP6a spec §6.1) and no other light until SP7's lava and SP8b3's crystals (delivered: no SP6b block emits, `EMIT` 0; L2's `abyssLit` recorded); the `undergroundWorms.chance` × 1.5 in `cave_heavy` (delivered, with the worms' and the ravines'); U2-U4 over its new leaves (§6.4: a part once active stays gated) (delivered: U2 over 193 leaves, §6.4); the CI work item before or at its start (SP6a's runs take 6 min 37 s to 9 min 1 s against the SP6a spec §11's 3 min 30 s, so SP6a's budget is 9 min, the user's decision; the SP6a spec §11's levers 1-2 and the structural split of T1, S1 and caves by profile or seed across more jobs, `unit (rest)` and `check`, raised at SP6b's brainstorming; its sample reductions not taken) (delivered first: Stage 1's levers, the SP6b spec §13, two cold runs at 5:10 and 5:17 against its 5 min 30 s; the exit's runs in its Exit evidence); `C6.latticeBias` at 1.25 for SP6a (measured 1.124-1.185), §6.4's 1.1 still the target, with the structural levers (cell height 4, per-voxel noise for the thin families) (handed on: the 1.1, read as ≤ 1.09 on SP6b's measure, with the structural levers → SP12); `xrayApplyRefillMs` about 8.3-8.4 s on the Iris Xe, recorded, not gated, its 6 s target with the levers left (a frame cap while regenerating, a cached non-cave density), raised at SP6b's brainstorming (handed on by the SP6b spec's Point 3: re-measured in L14, the 6 s target with its levers → SP12); `slice.caves128`'s margin (p50 about 280 ms against 300) and its output-keeping lever, a memo of `deriveSeed` per kind for the source rolls that fail (taken by SP6b: Task 25's lever 25f, the SP6b spec §9.2); `cave_heavy`'s `cheese.offset` 0.20 now 0.30 under the default 0.5, for its overlay (delivered: 0.30, the user's choice at the tuning, §3.15); T ≤ 13 ms p50 as the SP6a spec's Threshold log set it, unless SP6b decides otherwise (kept: 13 / 20 ms, the SP6b spec D27). SP6b writes into this section the user's abyss hand-overs to SP7, SP8b3 and SP8c1 ("Oscuro y silencioso, decorado por elementos con un ligero toque gótico (SP8b3) y puede ser iluminado un poco por gemas o cristales exclusivos de este bioma, y la propia lava que también emite luz"): lava may appear in the abyss (SP7; the user wants lava, not water, to light it a little; §3.9's "the Abyss stays dry and dark" is read as "no water"; SP6b records the abyss's box); the abyss's faintly glowing crystals or gems and its light gothic touch (SP8b3); the abyss silent (SP8c1: little sound, not unsettling music) (each written in SP7's, SP8b3's and SP8c1's "Received from SP6b" lines) (amended by SP8c1).
- Received from SP6a's user check (the SP6a spec §14, ruling R33; amended by SP6a): the user's finding at the production re-check (2026-11-11), handed to SP6b at the user's suggestion: "a menudo se nota demasiado el límite de altura del mundo por debajo y se expone un suelo plano de bedrock en las cuevas amplias" (the world's lower limit often shows too much: wide caves expose a flat bedrock floor). The measured link: SP6a's `C7.flatWallShare` has about a quarter of its flat faces on the bedrock floor y −63 (76,418 of 314,590 on quick at Task 38). Candidate shapes for SP6b's brainstorm: a bottom cap closing the cave families above the floor, as the band caps do; a noisy bedrock layer; a deep fluid floor (lava stays SP7's and SP8's). Delivered by the rock floor (the SP6b spec D6, its §5; Point 2's F1; §3.6 and §3.8): floorY = −60 + 7·|Nf| closes every cave family and carver above the bedrock, so `C7.bedrockExposed` is gated at 0 and `C7.bottomPlane` at ≤ 1 %, and the new floor is no plane either (`C7.bottomFloorSpread` ≥ 6 blocks, `C7.bottomFlatRatio` ≤ 2.05).
- **Exit:** as the SP6b spec §18 (B3 per 8 × 8 km window, its border parts and the abyss rock's boundary; R3 0 / ≥ 50 % with no pop-in; C1's `cave_heavy` part recorded; C1-C9 with C7's bottom parts; L2, S1, DT1, DT2 with the cave rules and `caveBiomeProbe`; P1 T ≤ 13 / 20 ms, `terrain.islands` ≤ 14.5 / 26.5 ms; L13 with culling and L14 with the biome mode; CI ≤ 6 min on cold runs; the user's check).
- **Cut line:** in this order, the Caves tab's "Find a cave biome" buttons, with its "Show cave biomes on the map" and "Cave biome parameters" buttons (D14's review links replace them for the user's check) (→ SP10); the map's cave-biome layer (the slice field and the X-ray by biome still show biomes) (→ SP10); the Cave biome slice field and the Voxels mode's biome colours (→ SP10); RegionMesh's region culling (Firefox then draws unculled; RegionBatch's culling and R3 stay) (→ SP11). Each is cut whole. It was not taken: the biome finder with its two buttons, the map's cave-biome layer, the Cave biome slice field with the Voxels mode's colours and RegionMesh's region culling shipped in SP6b, so nothing moved.

**SP7a — Water in the generated world** (XL; SP6b, SP5a). Spec: `2026-11-17-sp7a-water-design.md`.
- Aquifers (water, lava, barriers, the abyss's water off and lava on, the bottom lava below `aquifer.lavaLevel` −50, fast path); seas, rivers and lakes at their `surfaceWaterLevel`, caves open under the sea and rivers while lakes stay sealed by the lake roof; water springs in mountain faces, island-edge springs and lava springs in the abyss, placed by T (water a spring brings may fall into the abyss); the exact 3 × 3 settle in D with the distance cap 12 / 14 (the caps gone, and the window 5 × 5, since SP7f; amended by SP7f), `FLUID_MODE`, the unsettled flag and the generated-fluid layer; the flowing water and lava mesher; water tiers Fast and Fancy with the live Water setting; underwater and lava fog and tint; the walk's fluid-height rule; rule 4's under-water branches; the X-ray's fluid tint and the caves slice field showing flooded caves; the bench's water segment.
- **Deliverable:** waterfalls from springs on mountains and island edges; translucent oceans, rivers and elevated lakes; flooded caves under the sea, dry caves below sea level under land; deep lava and the abyss's lava falls.
- Received from SP6a (its spec §14; amended by SP6a): aquifers (§3.9) replace the wet roof for oceans and rivers: SP7 decides whether caves may open under water then, and `caves.limits.waterDepth` with it (delivered: caves open under the sea and rivers, lakes stay sealed under the lake roof, `waterDepth` its depth, the SP7a spec §2, D5, D24); `aquifer.fluidAt` per carved voxel (the SP6a spec §2.4) (delivered: every tagged non-solid voxel asks the aquifer in T, untagged air takes the position's `surfaceWaterLevel`, the SP7a spec §1.7, D19); A1-A4 use SP6a's 3D components and the tag (delivered: read after settle, with A5, the SP7a spec §13.1); the cave channel marks water-filled caves as hollow, so the X-ray shows flooded caves (delivered: flooded tagged voxels keep their tag and nibble, with the X-ray's fluid tint, the SP7a spec §10.1); the map's cave slice "plus aquifer fluid" (§5.6): the `caves` slice field shows aquifer fluid in carved voxels (delivered, with the hover's cell status, the SP7a spec §10.2; the slice's "aquifer level and status" field and the crosshair probe's aquifer cell, level and status → SP10); the `wetCover` scan and `C7.waterWall` re-read with aquifers (delivered: `wetCover` over lakes; `C7.waterWall` read after settle and recorded, its final definition and bound → SP7b; SP7d since the SP7b split, the SP7a spec's rulings R24 item 1); the level-field −∞ rule only if aquifers need `col` level fields (the SP6a spec D19) (not needed: the aquifer reads the 2D `offset` at its cells' grid columns, the SP7a spec D18); `surfaceEst3` caching with its first consumer (§3.7) (→ SP9: the aquifer is not its consumer); `dryPitsBelowSea` (SP3c) (delivered: re-read after settle and on T); the bench's flood scenario after L13 (→ SP7b; SP7c since the SP7b split).
- Received from SP6b (its spec §16; amended by SP6b): lava may appear in the abyss and light it a little (the user: "y la propia lava que también emite luz"; no water there, guess, confirmed) (delivered: aquifer lava and lava springs in the abyss, L2's `abyssLit` recorded; the abyss generates no water, though water a stream brings may fall into it, the SP7a spec's rulings R23 item 3); the abyss box (the SP6b spec §1.3) widened by 0.1 depth disables aquifers there (§3.9's **Abyss.**) (delivered: aquifer water becomes air inside the abyss and barrier rock in a margin around it, the depth's 0.1 and `aquifer.abyssMargin` 0.06 to the sides; lava kept, the SP7a spec §1.6); rule 4's under-water branches, clay under cave water in lush and gravel under cave water elsewhere (the SP6b spec D21) (delivered: the SP7a spec §5, D12, D25); under SP6b's rock floor §3.9's "Everything below y −54 is lava" rarely fires, so SP7 places the abyss's lava from aquifer cells or lowers the floor locally (`caves.floor.y` by a lava mask), and re-checks `C7.bedrockExposed` (delivered: the abyss's lava from aquifer cells and lava springs, the bottom lava at `aquifer.lavaLevel` −50, the SP7a spec's rulings R23 item 5; `C7.bedrockExposed` 0 re-asserted); the cave channel's nibble marks flooded caves' biome too (delivered: the SP7a spec §1.7); SP7's exit "P1: T still ≤ 10 ms" predates ruling R14's 13 ms p50 gate (the SP6a spec's Threshold log), which SP6b keeps (the SP6b spec D27): SP7's spec reconciles the two (reconciled: the gates in force, `terrain.real` ≤ 13 / 20 ms, with the aquifer's own row, the SP7a spec's Point 4, D32).
- Received from SP8b (moved by SP7a): springs and island-edge springs feeding settle (island-edge springs on SP3e's islands term, `islandMask` and island runs; SP3e spec §12), placed by T and reaching settle as proto sources (the SP7a spec §3, D21) (delivered: water springs in mountain faces, island-edge springs and lava springs in the abyss); lava lakes stay SP8b1's.
- **Exit:** as the SP7a spec §19 (A1-A5; A2 after settle; B2 voxel; B5 with its third part (recorded on T); R5 recorded (gated in SP7b: the SP7a spec's rulings R26 item 1); DT1 with settle; P1 with the gates in force and the aquifer row (`terrain.real` ≤ 13 / 20 ms, `terrain.islands` ≤ 14.5 / 26.5 ms; `aquifer.column` ≤ 1.0 / 2.5 ms (SP7a)); the Chrome legs with the water segment; CI ≤ 7 min 30 s on the last two cold runs before the exit commit (the user's ruling, the SP7a spec's rulings R29: its §14's 6 min 0 s was missed after its levers; the return to 6 min 0 s → SP7b); the user's check).
- **Cut line:** vertex waves (→ SP11); then, in this order, the X-ray's fluid tint (and its legend rows, `R1.xrayFluid`; flooded caves still show as caves in the X-ray) (→ SP10); the slice field's aquifer fluid and hover lines (the blocks field and the Voxels mode still show aquifer water) (→ SP10); the walk's fluid-height rule (walking keeps SP5a's rule) (→ SP7b); the bench's water segment (Fancy's 1.2 ms measured) (→ SP11). Each is cut whole. Vertex waves moved to SP11 (Fancy's procedural ripples meanwhile); the rest was not taken: the X-ray's fluid tint with `R1.xrayFluid`, the caves slice field's aquifer fluid with its hover, the walk's fluid-height rule and the bench's water segment shipped in SP7a, so nothing moved.

**SP7b — The water is seen falling, and the surface is right** (L; SP7a). Spec: `2026-11-28-sp7b-water-reveal-design.md`.
- At its start, the post-Ubuntu-26.04 machine checks and baselines and the CI work item (back to 6 min 0 s on cold runs with 20 jobs and no sample reductions: `params.metric.ts` out of metrics-quick (rest), metrics-fast (terrain-caves) split, a cost-ordered vitest sequencer, U2 gated on quick and full only (the user's LOOSEN, the SP7b spec's Threshold log) and the levers its Exit evidence records); the natural reveal of spring flows (water and lava), not replayed on revisit (the session's memory, the open disc and edited columns), on both backends with its front caps and the cutout faces kept beside listed flows; the masked readers (the walk, the eye and aim read what is shown); the simulation-distance setting (2 … RD, default 6); ceiling-full and the sloped-top merge; Fancy's damped facets; the bench's reveal leg LR; a `riverMouth` review link. The falls spilled by lakes and flooded caves show complete: D31's stretch, attempted outside the cut line, was dropped (SP7c's note).
- **Deliverable:** "the first time a spring comes within the simulation distance, its water (or lava) is seen falling and ends in the generated state; flooded caves meet their ceilings".
- Received from SP7a (its spec §17; amended by SP7a; redistributed by SP7b): R5's gate and its lever; coastFancy (its cause corrected, §9.5; the fill → SP7d, Point 3 (a)): the shape is the SP7a spec §6.1-§6.2's heights, corners and sloped tops (measured in SP7b: dry pits below sea level beside the sea, `dryPitsBelowSea`, filled only by the settle's capped spill; the slivers are those rims' sloped tops; the fill needs a generator change, → SP7d); the `riverMouth` link; the CI work item.
- **Exit:** as the SP7b spec §19 (the machine checks recorded on Ubuntu 26.04.1, `test/baselines.json` re-recorded and the OS baseline cells of f267c5f; F4's parts 0; `GENERATOR_VERSION` 10 with the 68 goldens unchanged, `DT1.settleReference` and `settleIsolated` 0; R5 ≤ 0.30 on quick and full (the checkpoint's reading rounded up to the next 0.05, the user's Point 2 (a)), fast recorded, R1 0 with ceiling-full; P1 with `reveal.frame` ≤ 0.25 ms p95 and `mesh.section` ≤ 1.0 / 2.5 ms; every G1, G1.enter and G2 cell re-measured on SP7b's code into `assets/sp7b/` and judged against its OS cell, LR's `revealP95` ≤ 16.7, `revealOver33` 0, `revealMainP95` ≤ 6 and `revealGpuMB` ≤ 150; the simulation distance; the smoke's reveal and settings steps; CI ≤ 6 min 0 s on the last two cold runs before the exit commit, 20 jobs, no sample reduction, no gate loosened; the review links with `riverMouth`; the production check (headful: Chrome by the agent, Firefox by the user, recorded with LR); the user's check).
- **Cut line:** in this order, Fancy's damped facets (the coast's facets stay as in the screenshots; only with the user's approval) (→ SP11); the reveal leg LR (G1 with reveals still read on every stream cell) (→ SP11); the masked readers (the walk, the eye and aim read the final world during a reveal) (→ SP7c); lava's reveal (lava falls show complete; only with the user's approval) (→ SP7c). Each is cut whole. None was taken: Fancy's damped facets, the reveal leg LR, the masked readers and lava's reveal shipped in SP7b, so nothing moved.

**SP7c — The water moves when you touch it** (L+; SP7b). Spec: `2026-12-04-sp7c-water-sim-design.md`.
- At its start, the CI reduction (R46); the runtime water sim in the sim worker at 20 TPS on `fluidRules.ts` (approach A); permanent and finite water (the user's classes) with volume in eighths drawn with today's heights; lakes and closed flooded caves that drain; spring and sea flows that keep their reach, pull back when cut and return when uncut; the bucket's one full block; undo's water notice; the simulation distance bounding the sim; the trailer's ticks; the remesh throttle; the bench's flood scenario (L15); the HUD's sim line.
- **Deliverable:** "break a lake rim and watch it drain; block a waterfall and it pulls back, unblock it and it falls again".
- Received from SP7a (via the SP7b and SP7c splits): the runtime sim on `fluidRules.ts` (its single step is the SP7a spec §4.1's); drains (unsupported flow); the caps, sim distance, the trailer's ticks (`src/persist/diffCodec.ts:4-6`, `:15`), coalescing and the remesh throttle; SP5c's paste, cut and move ticks and the 256 cap; the bench's flood scenario (L15) and F1's tick log, F2, F3; truncated fronts wake only on an edit's update (bit 6 in the final set, §2.2); buckets placing flowing water; policy B (§8 risk 10) if SP7a's A2 needed it; from the user's check on production (Task 58; the SP7a spec's Exit evidence, "The user's check (Task 58)"), a larger flooded-cave review example than `floodedUnderSea`'s pocket one or two voxels high (unless SP7b's `floodedCeiling` serves, the SP7b spec §17).
- Received from SP7b (via the SP7c split): the runtime sim on `fluidRules.ts` at 20 TPS with the 8k-updates cap; permanent and finite water and draining lakes, with the user's decisions (the SP7b spec's "What was agreed" item 7) as its rules' brief: "me gusta la idea de que se pueda vaciar, así que aquí tenemos una personalidad diferente de Minecraft donde ya no tendríamos los bloques de "fuente permanente". Es la regla que me gustaría tener por defecto. […]"; "Capas finas que se conservan; mar y manantiales permanentes, sí"; the waterfall into a drained pond, "Elijo la B" (a spring's flow keeps a fixed reach, accumulates nothing and recedes if cut); and the controller's proposals accepted with "Todo ok" (lava on the same model, slower; the bucket's one full block; the thinnest layer 1/8 block; the "lagos como Minecraft" world option, off by default; Minecraft's speeds; undo that does not rewind moved water); the bucket, paste, cut and move ticks; the trailer's ticks; the bench flood (L15) with F1, F2, F3, DT1 with the sim's diffs and P1's tick p95 ≤ 4 ms; truncated fronts waking on an edit; policy B if ever needed; the simulation distance bounding the sim, with §4.8's 3 × 3 reason re-argued at RD; SP7b's replay reference (`referenceReveal`) reusable for F1's tick log; how the reveal and the sim meet (an edit finishes the reveals it touches, and the sim continues from the shown state); the owed decisions the SP7b recon found (a reader serving current world fluid as "proto", a contact step and a drain step; new sources from non-proto sources; the distance caps 12 / 14 at runtime; the tick encoding; ticks after a terrain Apply or an older-generator open; relight budgets per tick; remesh granularity; undo against moving water and whether sim changes enter history; old saves' dry pockets and generated contacts bursting into reactions at depth; multiplayer stays out, §0); the fluid rules' unit tests for drains and reactions, and the HUD's sim TPS and tick ms (the SP7b spec §20's O43, O44); R5's margin (at SP7b's checkpoint full read 0.2880 against the 0.30 bound, quick 0.2643, so about 4 % more top quads trips it: a change to the fluid surface re-reads R5 on quick and full); a CI reduction (SP7b's exit read cold 6:36 and 6:00 against 6 min 0 s, accepted as met at the line by the user, the SP7b spec's Exit evidence, "CI at the exit (Task 38)"; SP7c brings CI back under 6 min 0 s with 20 jobs and no sample reduction, its first candidate U2's `params.metric.ts`, single-threaded over every leaf, split by leaf range, otherwise a structural cut); a note, not an obligation: the falls spilled by lakes and flooded caves animated as spring flows are (D31's stretch, dropped in SP7b because one column's spills overflow its single reveal slot, `F4.truncatedColumns` red; the SP7b spec's Exit evidence, "D31's outcome: the stretch dropped", with what was measured and the levers); the user's observation at SP7b's check on production (the SP7b spec's Exit evidence, "The user's check (Task 41)"): a block placed across a fall and then removed leaves the gap, since SP7b has no runtime flow; the fall flows again with the sim's activation by edits (§4.11), as the user's "Elijo la B" has it (a cut flow recedes, and flows again when uncut).
- **Exit:** as the SP7c spec §19 (CI under 6 min 0 s on two cold runs at the start and two at the exit, 20 jobs; F1, F2 on the worst flood (Point 3 (a)), F3 (approval II) and DT1 with the sim's diffs at 0 or within their bounds; `permanenceMismatch` 0 per gated class; P1 `sim.tick` busy p95 1.897 ms ≤ 4 ms at `SIM_MAX_UPDATES` 256; L15's flood parts within G1's bounds in Chrome on the Iris Xe; `GENERATOR_VERSION` 10 with the 68 goldens unchanged; old saves dry until touched; the drain-pace review answered; the production check; the user's check).
- **Cut line:** in this order, the HUD's sim figures (TPS, tick p95, updates; "+n deferred" stays, the user's 3a) (→ SP7e); the `floodedCave` review link larger than `floodedCeiling` (→ SP7e; nothing moves if `floodedCeiling` serves). Each is cut whole. None was taken: the HUD's sim figures and the `floodedCave` link shipped in SP7c, so nothing moved.

**SP7d — Simpler water, lighter measurement** (M+; SP7c). Spec: `2026-12-15-sp7d-water-simple-measure-design.md`.
- The derived impact map, tiers and sentinels, the Chrome bench per leg, fingerprints, CI on the selector with its levers; big generated water endless (R-A′, > 1,000 voxels), the bucket's gather-take, the shore spread.
- **Deliverable:** "a task measures only what it changes; big lakes stay full, small water still drains, and the bucket leaves nothing behind".
- Received from SP7c (its spec §17; amended by SP7c): the user's remark at SP7c's drain-pace review, "Si la física del agua se vuelve demasiado compleja, estoy dispuesto a simplificar un poco, no persigo el máximo realismo", holds for SP7d's water design. At SP7c's check on production (the SP7c spec's Exit evidence, "The user's check (Task 51)"), the user's observations, rated important ("Este problema sí me parece importante"), are SP7d's first design point: at `springFall` more blocks near a cut fall can "break" the stream, water the user moved that reaches the large lake beside it makes the lake itself fall, and the drain runs at the update cap with about +4,000-5,000 deferred; `floodedCave` shows the same when the volume to drain is large; the user's proposal, "Mi propuesta es simplificar estas físicas y desde ahí avanzar con el SP", with large volumes behaving as `seaCave` does, staying full ("Este es el jsuto comportamiento que me gustaría cuando el volumen de agua que se movería es grande"); in the same work block, the strange thin water placing and taking the bucket leaves at `bucketPlain` ("queda el agua extraña al poner y quitar el cubo").
- **Exit:** as the SP7d spec §16.

**SP7e — Lava and the tools meet the water** (L; SP7d, SP5c). Spec: `2026-12-24-sp7e-lava-and-tools-design.md`.
- The lava sim at about 1/6 of water's speed by a rule of its own (lava springs and abyss falls permanent, big pools endless, small pools finite: they fall, share by eighths and leave a crust); the reactions obsidian, cobblestone and stone, with `obsidian` appended as a state, the generated contacts at depth turning to rock only from a touch; the selection tool's fluid ticks at 256 updates a tick (`SIM_MAX_UPDATES`: a maximum paste of 32,768 voxels takes at least 6.4 s) and an undo that accepts moved fluid; rooms that stay dry under water; torches washed away; evaporation of resting water of 1/8 or 2/8, the bucket's leftover film with it; an empty bucket that fills at endless fluid; the ghost drawing fluids; a pasted generated waterfall flowing until its water is spent; the push of falls, streams and draining water. The "lagos como Minecraft" option is in the backlog. SP7d's classes (R-A′) give lava pools their class by the same rule if SP7e keeps one classifier. It keeps one, which walks lava alone (`permanence.ts`).
- **Deliverable:** "pour water on lava and get obsidian; paste water and it flows; a room under the sea stays dry; a stream carries you".
- Received from SP5c (its spec §14; amended by SP5c) (moved from SP7c by the SP7c split): once fluids flow, a paste's fluid cells and the cells a cut or move empties schedule ticks as edits do (§4.12 step 2), and a maximum paste must fit the 256-updates-per-tick cap with the overflow deferred (§4.11); the ghost may then draw fluids. (Delivered: tools wake fluid as a click does, only where fluid is near, and their undo accepts what it moved, the SP7e spec §6.1-§6.3; the ghost draws fluids, §13; amended by SP7e.)
- Received from SP7a (via the SP7b and SP7c splits): reactions (obsidian, cobblestone, stone; `obsidian` appended as a state); SP5c's paste, cut and move ticks and the 256 cap; the ghost drawing fluids; the current's push in the walk controller; a pasted generated waterfall then flows. (Delivered: the SP7e spec §6, §8, §10, §13; a pasted waterfall runs until its water is spent; amended by SP7e.)
- Received from SP7b (via the SP7c split): permanent and finite water and draining lakes, with the user's decisions (the SP7b spec's "What was agreed" item 7) as its rules' brief: "me gusta la idea de que se pueda vaciar, así que aquí tenemos una personalidad diferente de Minecraft donde ya no tendríamos los bloques de "fuente permanente". Es la regla que me gustaría tener por defecto. […]"; "Capas finas que se conservan; mar y manantiales permanentes, sí"; the waterfall into a drained pond, "Elijo la B" (a spring's flow keeps a fixed reach, accumulates nothing and recedes if cut); and the controller's proposals accepted with "Todo ok" (lava on the same model, slower; the bucket's one full block; the thinnest layer 1/8 block; the "lagos como Minecraft" world option, off by default; Minecraft's speeds; undo that does not rewind moved water); reactions with `obsidian` appended (`test/stateIds.lock.json`, `npm run test:accept-state-ids`); the bucket, paste, cut and move ticks; the ghost drawing fluids (`src/render/ghost.ts:19`); the current's push; a pasted generated waterfall flowing; the owed decisions the SP7b recon found (a reader serving current world fluid as "proto", a contact step and a drain step; new sources from non-proto sources; the distance caps 12 / 14 at runtime; the tick encoding; ticks after a terrain Apply or an older-generator open; relight budgets per tick; remesh granularity; undo against moving water and whether sim changes enter history; old saves' dry pockets and generated contacts bursting into reactions at depth; multiplayer stays out, §0); the fluid rules' unit tests for drains and reactions, and the HUD's sim TPS and tick ms (the SP7b spec §20's O43, O44). (Delivered, with three changes: lava has a rule of its own, thicker than water's model; resting layers of 1/8 and 2/8 dry instead of staying; the "lagos como Minecraft" option is in `docs/backlog.md`. No distance cap applies at runtime since SP7f. The SP7e spec §7, §9, §10; amended by SP7e.)
- Received from SP7c (its spec §17; amended by SP7c): lava on SP7c's model at 30 ticks a step: its springs and abyss falls permanent and its pools finite, through the same classifier, whose connection search reads water only (SP7e states whether a lava pool's class follows the same search); the reactions with `obsidian` appended (`test/stateIds.lock.json`), the generated contacts at depth resolved under SP7c's update cap with deferral and scoped by F3's connected-front rule, `A2.contacts` and the reaction unit tests; the selection tool's ticks: paste, cut and move schedule ticks, the maximum paste of 32,768 under SP7c's update cap, deferred, pasted water already finite (whether a pasted spring stays a spring is SP7e's question; the recommendation passed on: finite); the ghost drawing fluids; a pasted generated waterfall flowing; the current's push (a flow vector from neighbour levels for permanent flows, from the share direction for finite water); "lagos como Minecraft" (one switch with SP7c's classifier, lake → permanent; set at world creation, off by default; the backlog if SP7e grows); the MVP line; the lava bucket's ticks; evaporation of resting thin water (the user's "Evaporación en SP7e" at the drain-pace review: finite water resting at 1/8-2/8 evaporates, each eighth counted as evaporated so the volume's conservation stays exact; SP7c keeps D2's thin layers); finite water's look (the user kept B1's flat tops, "aunque no descarto seguir iterando en un futuro"); a scheduling lever: in the bench's paste leg (L12) the undo and redo keep the sim at its update cap for about 90 s scheduling neighbours that hold no fluid (skip scheduling where no fluid is near); the user's remark at the drain-pace review, "Si la física del agua se vuelve demasiado compleja, estoy dispuesto a simplificar un poco, no persigo el máximo realismo", for its water design. (Delivered: a lava pool's class walks standing lava alone, by size and footprint; the generated contacts turn to rock from a touch, and `A2.contacts` stays recorded, its bound SP8b1's; pasted springs are finite; thin water dries; the scheduling lever is `wake.ts`; "lagos como Minecraft" is in `docs/backlog.md`; finite water keeps its flat tops. The SP7e spec §6-§10; amended by SP7e.)
- Received from SP7d (its spec §18; amended by SP7d): lava pools take their class by R-A′ (permanent when joined to open water, holding more than 1,000 voxels or not fitting the 3 × 3 window of every column they occupy) if SP7e keeps one classifier; the scheduling lever for L12's backlog (the SP7c spec §17) is unchanged; the measurement tiers apply (the derived impact map, `node test/tools/select.ts --base <sha>` per task, the milestone pass at the exit); the bucket's leftover water, found at SP7d's check on production: a take can leave a thin film at a big lake's shore (a pour there always leaves one) and water on a slope, because the gather reaches 2 blocks from the first cell holding water that the look meets and a 1/8 film does not move; three candidate fixes, none chosen: `GATHER_RADIUS` 3 or 4, aiming at the drawn water, or letting a 1/8 film beside permanent water fall in (the user: "los podemos ir arreglando sobre la marcha"; the SP7d spec §9.3, §18). (Delivered: one classifier for both fluids; the lever; the film dries by itself and `GATHER_RADIUS` is 4, the other two candidates not taken, the SP7e spec §7.5; amended by SP7e.)
- Received from SP7f (its spec §16; amended by SP7f): the runtime rule lava will use: the **local rule** (`localFlow.ts`, the SP7f spec §7.1: a voxel of permanent flow takes the best offer of its neighbours by `ruleOffers`, with no distance and no window), written for water only, as are the upstream walk that tells a generated flow's kind (`flowWalk.ts`) and the waking set (`wakeSet`), which leaves lava out; the settle has no limit for lava either since SP7f, so the cap 14 at runtime that SP7c's line gave no longer has anything to follow; **bit 6** has two meanings that lava must keep apart: in a generated byte "water meets lava here", in a byte the sim wrote "permanent here, though generated as small water"; pastes, cuts and moves still scheduled nothing (they wake water since SP7e, §4.11). (Delivered: the local rule, the upstream walk and the waking set take the fluid as a parameter; no cap at runtime for lava; on lava bit 6 written by the sim is the opposite of the generated byte's, the SP7e spec §9.5; amended by SP7e.)
- **Exit:** as the SP7e spec §21: F1-F3 with the cases of lava and drying in parts of their own, `A2.permanenceLava` 0, `DT1` with a lava region; `A2.contacts` stays recorded and goes to SP8b1. Complete on 2026-12-28, after the merge, production and the user's check in Firefox (its §24.8).
- **Cut line:** as the SP7e spec §19, in this order: the ghost's fluids (→ SP11); lava over water makes stone, then the current's push (→ SP12, each only with the user's word). Lava reactions beyond obsidian, cobblestone and stone (→ SP12). None was taken: all three shipped.
- **MVP line:** after SP7e the app is a complete explorer and editor with caves, entrances and real water.

**SP7f — The generated water fronts** (M+; SP7d). Spec: `2026-12-19-sp7f-water-fronts-design.md`.
- Falls and streams, water and lava, run without a distance limit until a body of water or level ground ends them (`wallFront5`, `floodedCeiling2` and the fronts of SP7a's Task 47), each column settled over its 5 × 5 with the edge rule; `C7.waterWall`'s final definition and bound (its row `activeFrom` 'SP7f', approval I of the SP7d spec), with `C7.extraVoxels` and the seam parts, which count the cuts that remain at chunk borders; the coast's fill (the open natural hollows at or below sea level, inland ones included, the rims of lakes apart); at runtime the local rule, the upstream walk, bit 6's mark and the waking set, so water you touch follows the same rule and comes to rest; saved ticks kept on every open; a `GENERATOR_VERSION` bump (10 → 11, terrain 7, decorate 3, the 68 goldens re-recorded once). SP7d's milestone pass of 2026-12-18 at 75228c99, which read the same `src/`, took the place of a pass at this SP's start (its spec §10).
- **Deliverable:** "falls run on to a lake or to level ground, the hollows by the sea are lagoons, and water you touch follows the same rule and comes to rest".
- Received from SP7a (via the SP7b split) (moved from SP7d by the SP7d split): `C7.waterWall`'s final definition and bound (recorded, not gated, in SP7a, its row `activeFrom` 'SP7b': the user, the SP7a spec's rulings R24 item 1; it moved here from SP12's note), with the fronts the user reviews in-world at SP7a's Task 47 (the SP7a spec §13.9's `wallFrontN` links) and the user's verdict on them ("quedan aceptables, anotamos para SP7b", the SP7a spec's Exit evidence) and the user's later observation at SP7a's check on production that at `wallFront5` the water still stops too early where it should keep flowing down ("en el wallFront5 todavía se nota que el agua se corta demasiado pronto cuando esperaría que siguiese fluyendo hacia abajo", Task 58). (Delivered: `C7.waterWall` max 0, read on the rule itself; `wallFront5` runs on to y 46; amended by SP7f.)
- Received from SP7b (its spec §17; amended by SP7b) (moved from SP7d by the SP7d split): R5's margin, as SP7c's line gives it (the coast's fill adds water tops, so R5 is re-read on quick and full with it); the reveal table recomputes with the generator (no SP7b part changes meaning); the user's observation at SP7b's check on production, "Las cascadas a veces se cortan abruptamente" (the SP7b spec's Exit evidence, "The user's check (Task 41)"): near `floodedCeiling2` a flooded cave's spill down a cave staircase ends flat on a step, a generated front of the wallFront family: the settle's horizontal distance accumulates across falls, so the cap 12 (`CAP_WATER`) cuts a staircase after about 8 steps; the proposal: reset the horizontal distance after a fall (as Minecraft's levels do), with this SP's `GENERATOR_VERSION` bump; SP7c wakes such a front on an edit. SP7c's woken spring fronts keep the settle's reach (the SP7c spec §3.3): the reset after a fall changes `fluidRules.ts` for the settle and SP7c's permanent flows together. (Delivered: R5 reads 0.2809 on quick and 0.2952 on full, its bound 0.30 unchanged; the distance limit is gone from both fluids, which is the same as resetting it at each fall; `floodedCeiling2` runs on to y −45; amended by SP7f.)
- Received from SP7c (its spec §17; amended by SP7c) (moved from SP7d by the SP7d split): SP7c's woken spring fronts keep the settle's reach: cap 12 with the horizontal distance accumulating across falls (the SP7c spec §3.3), so the cap-12 staircase cut ("Las cascadas a veces se cortan abruptamente") stays until SP7d's reset after a fall, which changes `fluidRules.ts` for the settle and SP7c's permanent flows together; finite spills have no cap at runtime, so a touched lake or cave spill already runs down a staircase until its volume is spent; SP7d's `GENERATOR_VERSION` bump drops saved ticks by genKey (the SP7c spec §8.1) while the entries stay; the user's remark at SP7c's drain-pace review, "Si la física del agua se vuelve demasiado compleja, estoy dispuesto a simplificar un poco, no persigo el máximo realismo", holds for SP7d's water design. (Delivered: no limit in the settle or at runtime; saved ticks are kept on every open, not dropped, the SP7f spec §9; amended by SP7f.)
- Received from SP7d (its spec §18; amended by SP7d): every item the SP7d spec's §14 item 3 moved here; SP7d's permanent bodies' spills follow the same permanent flows, so the reset after a fall applies to them; the `GENERATOR_VERSION` bump drops saved ticks by genKey and invalidates every committed cell, an environment-class change for the fingerprints (the SP7d spec D21); a milestone pass at its start; and the SP7d spec §18's other items for SP7f: option C of the stall fix (finite water routed around permanent water, the SP7d spec's rulings R21), the leg run's error and warning paths (Task 8's M-1 to M-3), the quiet-sim barrier's first real reading, and the sim's module comments that still call every lake finite. (Delivered: the limit gone for these spills too; saved ticks are kept on every open, not dropped, the SP7f spec §9; SP7d's milestone pass took the place of the one at this SP's start; the leg run's paths and the barrier's first reading, the SP7f spec §17; the module comments corrected; option C not taken, in `docs/backlog.md`; amended by SP7f.)
- **Exit:** as the SP7f spec §15, each criterion with its reading in its §17.

**SP8a — Textures and cutout content** (L; SP4a; the texture parts can run in parallel with SP5a-SP7f). Spec: `2026-12-28-sp8a-textures-design.md`.
- Procedural painters v1 (variants, hash rotation, macro tint, tint-mask alpha); colormaps and the tint texture; cutout content for leaves, glass and plants (the pass exists since SP4a); anisotropy.
- Received from SP6a (its spec §14; amended by SP6a): textures darken albedo under the light floor: the floor's value is re-judged with textures; the X-ray material stays flat-coloured; the abyss's flat colours (SP6b) get painters.
- Received from SP6b (its spec §16; amended by SP6b): painters for the seven flat-colour blocks; the abyss's dark albedos re-judged with textures under the light floor; the X-ray's biome palette stays flat.
- Received from SP7a (its spec §17; amended by SP7a): water and lava animation frames (Fancy's animated texture) → SP11 (amended by SP8a); lava's emissive flag implied by its layer; the water tint per biome (`tint` bits, §4.6) → SP11 (amended by SP8a).
- Received from SP7b (its spec §17; amended by SP7b): once cutout content can sit beside spring flows, a face a column keeps toward a flow a neighbour column lists must survive that set's static remesh (the SP7b spec §4.2's known gap), so the column's record references the neighbour sets its kept faces face; R1's brute force (`bruteFaces`, `test/harness/refs.ts`) gains SP5a's cutout-versus-fluid cull, with a fixture of glass beside a listed flow; the shared occluder tables: `occludesDown` (`src/world/blocks/fluidRules.ts`, the eye's and the walk's ceiling-full test) reads the registry's tables while the mesher reads the injected `MeshTables`, so if SP8a injects different tables the eye and the walk must follow the mesh's.
- **Deliverable:** a textured, biome-tinted world with cutout leaves, glass and plants.
- **Complete (2026-12-30), merged and published:** 72 tiles painted when the game opens, with variants and quarter turns; grass and leaves in the colour of their climate; oak leaves, short grass, fern, dandelion and poppy (ids 66 to 70, placed by hand), glass, ladder and torches with real holes; the wools' own colours; the gallery at `/?textures`; painted pictures in the hotbar and inventory; save schema 8. The generated world does not change (`GENERATOR_VERSION` 11, 69 goldens). What differs from its design, the figures read and the looks left to the user: its spec §15. The light floor and the abyss with textures were judged at the exit, and they stay as they are (the user, "2a", 2026-12-30).
- **Exit:** painter determinism and quality unit tests; texture array ≤ 2 MB; glass meshed in the cutout pass; visual checklist.
- **Cut line:** animation frames (→ SP11).

**SP8b1 — Ores, ice and surface lava lakes** (L; SP7a, SP8a)
- Ores; freeze_top_layer; lava lakes feeding settle (D step 1), which its design places in T (its §2.3). Spec: `2026-12-30-sp8b1-ores-ice-lava-design.md`.
- **Deliverable:** ores everywhere; ice on cold water; small lava lakes on dry land; rock where generated water meets lava.
- Received from SP5a (its spec §10, D20, D23): once D places features, a voxel's generated value is D's output before the diff overlay, not the proto, and that output must stay readable while edits exist.
- Received from SP6a (its spec §14; amended by SP6a): ores in stone, never in tagged air; D's first feature reads the decorated copy (the SP4a spec :735); R4 gated with cave walls; a feature placed in tagged air keeps its voxel's tag (the X-ray treats a non-opaque feature as hollow, an opaque one as wall).
- Received from SP7a (its spec §17; amended by SP7a): lava lakes as a D step-1 feature feeding settle (the SP7a spec §4.2's step 1); freeze_top_layer's ice on sky-exposed water (rule 5, S3's ice parts); the generated-value layer extended from fluid to blocks (the SP7a spec D23).
- Received from SP7e (its spec §19; amended by SP7e): the generated contacts of water and lava turned to rock by the generator, with a `GENERATOR_VERSION` bump, and with it the bound of `A2.contacts`, recorded until then; its lava lakes must place their lava so that two neighbours cannot disagree: the settle reads 5 × 5 columns, stage D sees 3 × 3 (placing them in T, as springs are, avoids it).
- **Complete (2027-01-02).** Seven ores in stone and deepslate, ruby among them, with a palette group of their own; ice on cold water, which leaves its water when broken; small lava lakes in dry or rocky land; rock where generated water and lava meet; the generated-block layer for SP8b2 and SP8b3. `GENERATOR_VERSION` 12, 71 goldens, save schema 9. The figures, what differs from its design and its known limits: its spec §14.
- **Exit:** O1, S3 (all parts), `A6`, `A2.contacts`; R4 asserted with caves and water (if it fails, §2.6 and §7 memory budgets are re-derived by amendment); DT1 with features (`DT1.blocks`); P1: D ≤ 3 ms p50.
- **Cut line:** the fourth deepslate variant, the hover names, the X-ray's film over ice (→ SP8b2).

**SP8b2 — Trees and plants** (L; SP8b1)
- Placed-feature data, modifiers and pull-model priority writes; trees (9 species families) and plant patches, seagrass among them; tuning mode (keep every proto) and the decorate-scope Apply path; the X-ray hole under plants (`docs/backlog.md`).
- **Deliverable:** forests with groves and clearings.
- Received from SP7a (its spec §17; amended by SP7a): plants with `hold`/`displace` in settle (already read from the table); the decorate-scope Apply path (springs stay Terrain scope).
- Received from SP7b (its spec §17; amended by SP7b): SP8a's first two SP7b notes when decorate content (trees and plants beside falls) enters generation: a face kept toward a neighbour column's listed flow survives that set's static remesh, and R1's brute force gains the cutout-versus-fluid cull.
- **Exit:** V1-V6; R4 read again and asserted with caves, water and leaves (if it fails, §2.6 and §7 memory budgets are re-derived by amendment); DT1 with features; U1 (a decorate edit re-runs only D, L and mesh in tuning mode); P1: D ≤ 3 ms p50; AU4 re-run over the block states of SP8b1 and SP8b2 if SP8c1 is already done (amended by SP8c1).
- **Cut line:** jungle and dark-oak giant trees, boulders (→ SP12).

**SP8b3 — Decorated caves** (M; SP8b2)
- Cave decoration (glow lichen, cave vines with berries, moss, dripstone, and the **abyss** decoration set: dark crystals, dead roots, fossils, the exclusive mineral — concrete list in this SP's spec).
- **Deliverable:** decorated lush, dripstone and abyss caves.
- Received from SP5a (its spec §10, D20, D23): generated emitters (glow lichen, glow berries, lava lakes) set `REC_DIFF_FLAG`'s scan gate or replace it.
- Received from SP6a (its spec §14; amended by SP6a): cave decoration (glow lichen, cave vines, moss, dripstone) reads cave floors and ceilings from the scan's lower runs and the tag; block-light emitters lift caves above the floor; a feature placed in tagged air keeps its voxel's tag (the X-ray treats a non-opaque feature as hollow, an opaque one as wall).
- Received from SP6b (its spec §16; amended by SP6b): the abyss's faintly glowing crystals or gems, exclusive to the abyss, and its light gothic touch (the user's words in SP6b's entry); the abyss mineral (O2) placed by the nibble or `caveBiomeQ`; cave decoration (glow lichen, cave vines, pointed dripstone, moss carpets, roots) reads the scan's per-run `floorBiome` and `ceilBiome` and the nibble; `secondaryDepthRange` if its rules need a noisy depth (the SP6b spec D18); emitters lift caves above the light floor.
- Received from SP7a (its spec §17; amended by SP7a): seagrass and kelp in flooded caves; floors under settle's spills re-skinned if wanted (the SP7a spec §5).
- **Exit:** O2; DT1 with features; P1: D ≤ 3 ms p50; AU4 over this SP's own block states, if SP8c1 is already done (amended by SP8c1).
- **Cut line:** fossils (→ SP12).

**SP8c1 — Effects and ambience** (L; SP7a, SP5a; can run in parallel with SP8a and SP8b1 to SP8b3; amended by SP8b1). Spec: `2027-01-01-sp8c1-effects-and-ambience-design.md` (amended by SP8c1).
- `audio/synth` DSP generators, in a worker of their own and not on the pool; `audio/model` pure decision logic; `sound/engine` with buses, gesture resume and persisted volumes; block SFX by `SOUND` group and footsteps; splash/swim/lava; ambience estimator, beds (wind, surf, cave, abyss) and grains (drips, crickets; no birds and no abyss rumbles) with the three fixed reverbs (amended by SP8c1).
- Adds the **Audio** tab to SP5b's `ui/settingsPanel.ts` (Master, Effects, Ambience and Mute, and how often the ambience plays) and, to `core/params/graphicsPresets.ts`, which SP4a created as pure data, the cap on the voices alone (`audioVoices`, 24 at Medium). The sound is as Medium's row says, equal-power and with the echoes on, and nothing reads a field for either: SP11 adds the rows of spatialisation and reverb with the other presets (amended by SP8c1).
- **Deliverable:** an immersive soundscape that follows biome, depth, time and water (amended by SP8c1).
- Received from SP5c (its spec §14; amended by SP5c): a cut, paste or move is one accepted batch and so one break-or-place event (the SP5a spec §10's rule), unless SP8c1 decides a bulk sound (amended by SP8c1).
- Received from SP6a (its spec §14; amended by SP6a): the cave ambience may read the tag and the enclosure; AU3's cave labels (amended by SP8c1).
- Received from SP6b (its spec §16; amended by SP6b): the abyss silent (the user: "Oscuro y silencioso"; little sound, not unsettling music, guess, confirmed); AU3's abyss label from the nibble at the eye; the `SOUND` group `abyss` now assigned to five blocks (footsteps) (amended by SP8c1).
- Received from SP7a (its spec §17; amended by SP7a): underwater muffling from `eyeFluid` (amended by SP8c1).
- **Built on its branch (2027-01-02), not merged:** the merge needs the user's word. 105 sounds of blocks, steps, water and lava, 16 places, three echoes, all made by code; how often the ambience sounds; the page `/?sounds`. No bound of its spec's §9 is missed; the audio thread's worst place was not read. The figures, what differs from its design and what is still open: its spec §16 (amended by SP8c1).
- **Exit:** AU1 and AU3 whole; AU2's cap, at most 24 voices in the busiest hour of edits, steps and loose sounds (the cap itself by the unit tests); AU4's sound under the feet, for every block state; audio unit tests (including engine resume); manual listening checklist (cave, surface, underwater, abyss, footsteps on every group). If SP8b3 finishes later, the abyss items of the checklist and the abyss footstep group are re-checked at SP8b3's exit (amended by SP8b1) (amended by SP8c1).
- **Cut line:** in this order, the slide of the mountain's horn, recipes of their own for the six relatives of the chosen blocks, and places made ahead of need; each leaves its simpler form, so nothing moves (amended by SP8c1).

**SP8c2 — Placed sounds** (S; SP8c1) (amended by SP8c1)
- Positional emitters with clustering and voice caps, found by reading the store round the listener and not by mesh jobs: waterfalls and lava falls, near lava, currents, and lava as it hardens, from a short capped list of the sim's; sounds muffled by rock; left and right for blocks (amended by SP8c1).
- **Deliverable:** a waterfall, a lava fall, lava nearby and a current are heard from where they are (amended by SP8c1).
- Received from SP7a (its spec §17; amended by SP7a): waterfall and lava-fall emitters (the spring list per column, which T can expose in aux B); AU2's waterfall and lava scenes on SP7a's links (amended by SP8c1).
- Received from SP7b (its spec §17; amended by SP7b): waterfall and lava-fall emitters can start their sound at the reveal (the reveal table gives each voxel's arrival, except a truncated column, the SP7b spec §3.5).
- Received from SP7e (its spec §19; amended by SP7e): the sounds of lava that moves, of lava hardening in water, and of a current (amended by SP8c1).
- **Exit:** AU2's waterfalls, lava and clusters; the checklist's waterfall, by ear (amended by SP8c1).
- **Cut line:** HRTF spatialisation (equal-power only; → SP11) (amended by SP8c1).

**SP8c3 — Music and sound packs** (M; SP8c1; after SP8c2) (amended by SP8c1)
- `AUDIO_SYNTH` jobs and generative music with the frequency setting (Always / Frequent / Standard / Never), on a bus of its own; sound packs (`wi10-sounds`) in IndexedDB (the `packs` store, by a `wi10` version bump), whose files take the place of any sound by its key (amended by SP8c1).
- Adds to SP8c1's Audio tab what it leaves out: music volume, music frequency, sound pack (amended by SP8c1).
- **Deliverable:** spaced generative music, and sounds replaced by a pack's files (amended by SP8c1).
- **Exit:** AU4's gaps between pieces of music (amended by SP8c1).
- **Cut line:** none. Sound packs (D10) are **not** cuttable; if they overrun they move to SP11 next to resource packs (same directory loader, same IDB `packs` store), and SP11's exit adds the sound-pack manifest fallback tests (amended by SP8c1).

**SP8d — Block shapes** (L; SP8a, SP5a for collision/raycast/orientation against boxes)
- **Block shapes (D12):** `SHAPE_BOXES` for the 11 models on the 1/8 grid (slab, stairs, door, trapdoor, fence, fence gate, pane, torch, wall torch, lantern, ladder), the shape mesher with neighbour-derived connections, `FULL_FACES` culling and light blocking, `COLLIDE` boxes, raycast against boxes.
- From SP5a (its spec §9, §10): the doors', trapdoors', fence gates', stairs' and slabs' interactions and orientation, the variant picker, and the replacement of SP5a's provisional boxes, glass frame and log-end layer (the last two delivered in SP8a, as painted tiles; amended by SP8a), and ice's translucent look.
- Received from SP5c (its spec §14; amended by SP5c): stairs, doors, trapdoors, fence gates and slabs turn in the clipboard through `rotateState` (their `facing`; `half`, `open`, `hinge` and `slabType` unchanged, §2.2), and their `SHAPE_BOXES` replace the provisional boxes in the ghost as in the world (the ghost uses the same mesher). A selection that cuts a door between its halves copies one half: SP8d decides whether a copy, cut or move extends the box to the whole door or refuses it. Likewise a wall torch or ladder copied without its support pastes floating, as SP5c has no support rule; SP8d's support rules decide whether a paste or move keeps such blocks.
- Received from SP6b (via the SP8a split): the X-ray's biome palette stays flat, on shaped blocks too.
- Received from SP7b (via the SP8a split): the shared occluder tables: `occludesDown` (`src/world/blocks/fluidRules.ts`, the eye's and the walk's ceiling-full test) reads the registry's tables while the mesher reads the injected `MeshTables`, so if SP8d injects different tables the eye and the walk must follow the mesh's.
- Received from SP8b1 (its spec §11; amended by SP8b1): snow layers on open-sky ground (§3.11, rule 5), and see-through ice, as SP8b1's stays opaque: with it goes the rule that makes ice solid towards fluids, `iceCovers` (`src/mesh/greedy.ts`, read by `src/mesh/fluid.ts` too) and its copy in `bruteFaces` (`test/harness/refs.ts`).
- **Deliverable:** stairs, slabs, doors, fences, panes, torches, lanterns and ladders render, collide and orient correctly.
- **Exit:** M1 (shape parts); block-state unit tests; R1 with shapes (same-model culling rule); visual checklist.
- **Cut line:** fence gates and trapdoors (→ SP12).

**SP9 — Structures** (L; SP8b3, SP8a, SP8d)
- random_spread sets; jigsaw-lite with a start cache; templates using block states (village with 4 palettes via `withType`, ruins, desert temple, jungle temple, igloo); state rotation/mirroring per piece; the beardifier DAG leaf; stamping in D; map markers.
- **Deliverable:** villages whose streets follow the terrain; temples with foundations.
- Received from SP6a (its spec §14; amended by SP6a): structures merging with caves without abrupt cuts (the user: "intentaríamos analizar como fusionarlas con la generación"): a structure's piece boxes shrink carvers through the SP6a spec §2.4's shrink term and add a continuous roof term to the noise caves, as the wet roof does, so no carver or cave ends on a box face; the beard term (§3.6) stays the density's join; structures can read the tag to sit in or avoid cave air.
- Received from SP6b (its spec §16; amended by SP6b): structures may read `caveBiomeQ` to choose cave pieces; a structure's boxes shrink the floor's terms as they shrink carvers.
- Received from SP7a (its spec §17; amended by SP7a): structures and aquifers (a piece's box keeps its voxels dry: barriers or a structure term); `surfaceEst3`'s quart cache if structures need it.
- **Exit:** X1, X2; DT1 with structures; T overhead in beard columns ≤ +15 %.
- **Cut line:** jungle temple; village depth > 4 (→ SP12).

**SP10 — Research tooling completion** (M; SP9)
- Full stage-hash invalidation for every scope with badges and progress; probe of all stage outputs including the surface-rule branch; slice view of every 3D field (inspector mutes and pins delivered by SP3d); metrics dashboard (shared metric definitions, compare with previous params, seed sweep for column metrics); complete map layers (structures, carvers, aquifer, status heatmap, teleport snap on the map, on SP4c's teleport); JSON editors with validation of placed features and structure sets/pools (the density and surface-rule editors are delivered by SP3d); full F3 overlay and performance HUD; plus received cut-line items (the generated README parameter reference is already gated since SP1).
- **Deliverable:** the research workbench — tweak, preview, measure and compare without leaving the app.
- Received from SP3c (its spec's Decision 2 and §11; amended by SP3c): the 2D defects inherited from SP2a, measured on voxels in SP3c and not fixed there — the lake-rim islets (ocean-family biome on land at a lake rim; the example is a lake perched at y ≈ 100 in a sea area, x −16384 … −16177, z −10624 … at seed 42, whose rim is a sand-topped stone mesa with staircase edges) and the shoreline zoom fringe; SP3c's ungated diagnostics `lakeRimIslets`, `shorelineFringe`, `shorelineFringeSea` and `oceanBiomeLandTops` measure them.
- Received from SP3d (its spec §13; amended by SP3d): the slice view of the other 3D fields and the 256² refinement; resizable inspector columns; a time-budgeted slice or a per-request abort cell if SP3d's deterministic work bound proves too coarse in use; packed_ice's pale blue close to the sky colour (SP3c's review point, inherited by the slice's blocks field through `VOXEL_COLORS`; with SP8a).
- Received from SP4c (its spec §6.4, §13; amended by SP4c): SP2b's climate-grid cache (a per-worker cache of the climate grid, the SP2b spec §2.9) for the map's preview while the world regenerates: with the 3D visible and T pending the preview runs one tile at a time, a level-256 preview tile about 54 ms, about 6 ms with the cache. SP4c's production check read the in-world preview at 160 ms at most in mode B, and a map pan right after an Apply at RD 8 about 1.5 s slower than at rest while T was pending (cap 1); the user found it acceptable and left the cache to SP10.
- Received from SP5a (its spec §10; amended by SP5a): sneaking (the slow walk and the edge guard of §5.9's Shift); key remapping, with the HUD's key labels read from the merged key map instead of `DEFAULT_KEYMAP` (`src/ui/hud.ts:103`). Palette search, SP5a's cut line, was delivered in SP5a, so nothing moved here.
- Received from SP5b (its spec §10; amended by SP5b): the preset library (master §2.7's `presets` store); touchpad sensitivity in Settings' Controls tab (the SP4a spec :729).
- Received from SP5c (its spec §14; amended by SP5c): key remapping includes SP5c's nine actions (they are in `DEFAULT_KEYMAP`, with the new `ctrl` field on code bindings and the placing context that shares the wheel between slots and turns); Configurable Ctrl+Z / Ctrl+Y for blocks, from the backlog (the user, 2026-11-01): the keys that undo and redo blocks, today fixed (Ctrl+Z, and Ctrl+Y or Ctrl+Shift+Z) and read by `src/ui/common/keys.ts` (shared with `?map`) outside the key map, join it beside SP5c's actions, in the remapping panel or Settings' Controls tab. The replaced-block overlay, SP5c's cut line, was delivered in SP5c, so nothing moved here (the SP5c spec §15).
- Received from SP6a (its spec §14; amended by SP6a): the map cave tile layer and the carver-tunnel layer (the SP6a spec D13); the probe's carver hit and cave kind; full F3 with the kind at the feet; key remapping includes X, PageUp, PageDown, Home and L; the Caves tab's Find buttons, SP6a's first cut-line item, were delivered in SP6a, so nothing moved here (the SP6a spec §15).
- Received from SP6b (its spec §16; amended by SP6b): the F3 line "cave biome at the eye" with the kind; the probe's cave biome and the picker's inputs; a "freeze culling" toggle and the culled count in F3; the map's cave tile layer (SP6a) gains the biome; SP6b's four cut-line items (the SP6b spec §17) were delivered in SP6b, so nothing moved here; `replyDuringFlushP95Ms`'s flake (the SP6b spec D32).
- Received from SP7a (its spec §17; amended by SP7a): the crosshair probe's aquifer cell, level and status; the slice's "aquifer level and status" field; a map aquifer layer; F3's fluid byte line (if SP5a's HUD lacks it).
- **Exit:** U1-U4 (U4 active in full since SP1); G2 (Apply part: first visible change near the player ≤ 0.5 s); dashboard metric == vitest metric (same function, same value); decorate-scope Apply at RD12 ≤ 3 s; inspector slice 256² refinement (128² ≤ 300 ms delivered by SP3d); the climate-grid cache received from SP4c (a level-256 preview tile ≈ 6 ms with it, against ≈ 54 ms without; the SP2b spec §2.9).
- **Cut line:** seed sweep; the column-status heatmap (→ SP12).

**SP11 — Graphics scale-up** (L; SP10 for integration, most parts need only SP8a)
- Presets Low to Ultra: fills SP5b's Graphics tab: the quality preset and the greyed rows (fog distance, clouds, shadows); adds the graphics rows to `core/params/graphicsPresets.ts` (AO scaled by preset); moon and stars; flat and 3D clouds; Fabulous water (colour and depth copy); custom shadow depth pass (High 1 cascade, Ultra 2); MSAA rebuild path; painters v2 with animation; resource packs with overlays and colormaps; LOD clipmap with fill mask and island terms (the islands tap is non-positive outside the corners y 192-264 and where islandMask < 0.25; SP3e spec §12); plus received cut-line items.
- **Deliverable:** 1-2 km vistas (the LOD fill mask flips at SP4b's per-column reveal; RD up to 24, SP4a caps 16); presets that switch live; a user-supplied texture pack.
- **Exit:** G1 in full (Medium on the reference Iris Xe with LOD 512; High on the reference RTX 3060 Mobile); R6; T5 on LOD samples; pack-parser and settings-mapping unit tests.
- Received from SP5c (its spec §14; amended by SP5c): the ghost material is a new GLSL material in `render/materials` (the TSL seam); the quality presets, MSAA rebuild and Fabulous water keep it drawing after the translucent pass; High's draw calls are recorded with it.
- Received from SP6a (its spec §14; amended by SP6a): the X-ray material is a GLSL material in `render/materials` (the TSL seam); the light floor and night vision live in the lightmap and work with the presets; the night fog's tuning (SP4b's user check) with the floor; whether LOD shows ravines and entrances (the LOD samples the surface without carvers).
- Received from SP6b (its spec §16; amended by SP6b): RegionMesh's buffer policy (Firefox geometry 181 MB, the SP6a plan's Task 52) and per-section culling on RegionMesh (index writes or multi-draw), if Firefox needs them (the SP6b spec D23, D32); the X-ray's biome palette is a uniform of the GLSL material (the TSL seam).
- Received from SP7a (its spec §17; amended by SP7a): vertex waves on near water; Fabulous water; the water tier in the quality presets (Low Fast); RegionMesh's per-section translucent sort if the Firefox waterfall look needs it (the SP7a spec §6.6): not needed, the user saw no visible problem at SP7a's Firefox waterfall check (Task 47), so nothing moved; the underwater fog under night vision: in a dark flooded cave with night vision on (L) the underwater fog and tint read grey and hazy rather than blue (at `floodedUnderSea` in SP7a's Task 51 shot, and in a flooded cave at its production check, Task 57; the SP7a spec §8: the fog colour follows the lightmap, which night vision lifts; the cause not measured), judged with the light floor, night vision and the night fog's tuning that SP11 receives from SP6a.
- Received from SP7b (its spec §17; amended by SP7b): R5's renderer lever (`depth` and light sampled in the shader from per-column textures) and R5's 0.1 aim, a proposal (the user's decision, the SP7b spec's Point 2 (a)); the Low, High and Ultra presets' simulation distance (4, 8, 8, clamped to RD); the shared occluder tables if a preset changes which blocks are PASS opaque (opaque leaves at Low: the eye's and the walk's `occludesDown` follow the mesh's tables, SP8a's note); a note for mesh quality: a crack in the opaque mesh that predates SP7b, a thin sky-coloured dotted line on a stone face (probably a greedy-mesh T-junction), seen in SP7a's `review-waterfall2.png` and SP7b's `review-waterfall2-12s.png`.
- Received from SP7c (its spec §17; amended by SP7c): the D31 note (the SP7c spec D32): the falls spilled by lakes and flooded caves animated at their reveal, which needs D-time arrival tables for phase-1 spills and chained reveal slots (one column's spills overflow the 1,021-entry slot, `F4.truncatedColumns`); SP7c's classification is a runtime, first-touch one in the sim worker and gives neither, so the note passes on with SP7b's levers, and after SP7c a touched spill is live water anyway; the section-granular sim remesh lever (the SP7c spec §5.3: L15 did not need it, its flood parts within G1's bounds with whole-column sim remeshes); the presets' simulation distance (Low 4, High 8, Ultra 8, clamped to RD). Firefox's sim cost (the SP7c spec's Exit evidence, "The production check (Task 50)"): in the user's Firefox 161 on the Iris Xe, L15's busy-tick p95 reads 7.02 ms (the largest 2 s window 12.82 ms), about 2.2× Chrome's 3.14 ms on the same machine, recorded, not gated, for the presets and per-browser budgets.
- Received from SP7d (its spec §18; amended by SP7d): per-leg Firefox recordings (`&legs=`, one bench unit per page load) for per-browser budgets; Firefox's sim cost re-read on the re-posed L15 (the SP7d spec's approval II).
- Received from SP7e (its spec §19; amended by SP7e): the look of moving lava, and the cost of its light on weak machines.
- Received from SP8a (its spec §12, §13; amended by SP8a): the animation frames of water and lava (Fancy's animated texture), and the water tint per biome (`tint` bits, §4.6).
- **From SP4b's user check (2026-10-25):** the night fog must hide the streaming reveal as well as the day fog does (by day the reveal is invisible in most places; by night each column's reveal shows); the fog colour and darkening at night are tuned with the night sky. May be pulled earlier as a small tuning.
- **Cut line:** Ultra shadows, 3D clouds, Fabulous water (→ SP12).

**SP12 — Extreme presets and final tuning** (M; SP11)
- Finalise amplified, archipelago, floating_islands, large_biomes and cave_heavy; goldens per preset (SP3e's drafts are pinned by `sp3e.*`; finalising them bumps `GENERATOR_VERSION`); profile gallery in docs; baselines refreshed; README; received cut-line items.
- Received from SP3e (its spec §12): finalise the three drafts with the Z1-Z3 gates active (their rows activate when SP12 starts); Z2's islands part (handed over by the user): 8.20 islands ≥ 1 km² per 100 km² on the quick tier (8.14 on the full tier's four seeds) against ≥ 20, the one Z miss of the drafts: a C-threshold archipelago gives one large island and hundreds of islets and no SP3e lever exceeds 10, so SP12 needs a different coastline mechanism (for example a cluster mask on C, or a second, island-scale C octave set) or the user revises the threshold; the islands coefficients (a = 3, k = 4, c = 0.9) and the core's break-up (Z3's `islandComponents` and `largestFootprint`); the islands `detail` term (8-block facets today); amplified's ceiling (its highest columns cap flat at y 300-310) and `surfaceEst3`'s longer climbs; archipelago's minShare (its own floor of 0.25 %, `frozen_river` at 0.27 %) and its jagged island peaks; B1 on large_biomes and cave_heavy as their presets are finalised; floating_islands' summit grass caps (user decision, 2026-10-20: accepted for the draft): the islands surface branch also gives grass_block tops to the default ground's summits and rocks above y 181, 61 % of them (2,054 positions on seed 42), and the exact fix, a `runBottomAbove` rule condition, changes the `sp3c.surface.ops` golden and needs a `GENERATOR_VERSION` bump (a cluster-mask gate would remove about three quarters).
- Received from SP6a (its spec §14; amended by SP6a): the underground-only carver and the spaghetti-2D rarity bands, SP6a's other cut-line items, were delivered in SP6a, so nothing moved here (the SP6a spec §15); the X-ray refill's 6 s target, handed on by SP6b (its Point 3, the user's: re-measured in SP6b's L14, not chased there) with its levers (a frame cap while regenerating with a scaled upload budget, a cached non-cave density) (the SP6a spec §10.6, §14; amended by SP6b); the final cave tuning with cave_heavy and C1's 10-22 % gate; `C6.latticeBias`'s 1.1 (1.25 at SP6a and SP6b), read as ≤ 1.09 on SP6b's measure (each y residue over its lattice-neutral local mean, the SP6b spec §12.3, ruling U1), with its structural levers (cell height 4, per-voxel noise for the thin families), SP12's (amended by SP6b); the definitions of the cave parts SP6a gates as regression guards or records (ruling R21, the SP6a spec's Threshold log): `C7.verticalStep` (its worst at a sea region's top), `C7.flatWallShare` (its bedrock-floor faces removed by SP6b's rock floor, the SP6b spec §5), `C7.waterWall` (→ SP7f, by the SP7d split: the SP7a spec's rulings R24 item 1; amended by SP7a) (delivered in SP7f, max 0; amended by SP7f), `C8.aperiodicity` (its lag-16 minimum inside one cave; lags ≥ 64 read 0.96-1.03), `C8.typeMixVariation` and `C8.largeShare` (every 32 × 32-chunk region holds a component ≥ 50k voxels), with their proposed bounds; the floating_islands surface predicate over cave-hollowed summits (the SP6a spec D31 and its Point 2), fixed with the summit caps by `runBottomAbove`, shown with SP6a's `islandBranchOnGround` before and after caves; with them, the grass kept under floating_islands' islands that lies at sky 0 under islands wider than about 30 blocks (ruling R19, the SP6a spec §10.4: S1's large-island window, recorded, not pooled); the y mod 16 residue (re-measured in SP6a); SP3b's small floating rocks above peaks (no cave mechanism removes them; the SP3b spec :330).
- Received from SP6b (its spec §16; amended by SP6b): the X-ray refill's 6 s target (the SP6b spec's Point 3, its recommendation) with its levers (a frame cap while regenerating with a scaled upload budget; a cached non-cave density); `C6.latticeBias`'s 1.1, read as ≤ 1.09 on SP6b's measure (the SP6b spec §12.3, ruling U1: the SP6a tree reads 1.10-1.11 on it), with the structural levers (cell height 4, per-voxel noise for the thin families); the `deriveSeed` memo (taken by SP6b: Task 25's lever 25f, the SP6b spec §9.2, so nothing moved); `cave_heavy`'s finalisation with C1's 10-22 % gate; the B3 border bounds and `C7.bottomFlatRatio` re-judged with the final tuning; the cave biomes in the extreme presets.
- Received from SP7a (its spec §17; amended by SP7a): water in mountain gorges (elevated rivers; a proposal, not asked for); the volcano's crater lava on SP7a's generated lava; extra lava reactions (via SP7e).
- Received from SP7c (its spec §17; amended by SP7c): extra lava reactions (via SP7e).
- Received from SP7e (its spec §19; amended by SP7e): lava reactions beyond obsidian, cobblestone and stone, which SP7e delivers. SP7e's cut line was not taken, so nothing else moved here.
- A "continental" profile (user request, 2026-09-29): large continents with islands in open ocean, via a much longer C wavelength (about 8000) and deep-ocean-dominated low C; it stays with SP12 (SP3e did not take it). With it (user request, 2026-09-30): small islands or archipelagos at extremely low C, with no rivers on islets.
- The volcanic cone (reserved by SP2a, its spec §10): sparse cells in hot high ground add a cone and crater to `offset` and assign the volcano biome by mask; lava in the crater uses SP7a's generated lava. It may move to an earlier SP by amending this section.
- **Exit:** Z1-Z4; cave_heavy C1 10-22 %; every other active metric green per preset; DT1 goldens stable; no open cut-line items (unless explicitly dropped by the user with the D-decision impact recorded).

### Critical path and parallelism

Critical path: SP0 → SP1 → SP2a → SP2b → SP3a → SP3b → SP4a → SP4b → SP4c → SP5a → SP5b → SP5c → SP6a → SP6b → SP7a → SP8b1 → SP8b2 → SP8b3 → SP9 → SP10 → SP11 → SP12.

In parallel: SP8a's texture parts after SP4a (alongside SP4b-SP7f; the block shapes are SP8d, after SP8a and SP5a); SP7b and SP7c after SP7a, in that order, then SP7d after SP7c, then SP7e and SP7f after SP7d in either order (alongside SP8a/SP8b1; SP7f and SP8b1 both bump `GENERATOR_VERSION`, and whichever merges second records from the other's push); SP8c1 after SP7a (alongside SP8a/SP8b1), then SP8c2 and SP8c3 after SP8c1 (amended by SP8c1); the persistence codec and `.wiworld` format after SP3a; SP3c, SP3d and SP3e alongside SP4 (done before SP4a started); the cloud parts of SP11 after SP4a and its LOD parts after SP4b (the fill mask flips at SP4b's per-column reveal).

Visible value in every SP: a map in SP2a (edited live in SP2b), voxel slices in SP3a, terrain in SP3b, flight in SP4a, streaming in SP4b, teleport and live editing from the map in SP4c, building and walking in SP5a, saved worlds in SP5b, the selection tool in SP5c, caves and the X-ray in SP6a, cave biomes in SP6b, water in SP7a, the water seen falling in SP7b, lakes that drain and falls that pull back in SP7c, big lakes that stay full and a bucket that leaves nothing behind in SP7d, lava and the tools meeting the water in SP7e, the water fronts in SP7f. The riskiest integrations sit early: the SAB store and the u16 state format in SP3a, BatchedMesh in SP4a week 1, and fluid byte → light → mesh → edit → diff → IDB → reload in SP3a-SP5b. Next come the ores, the ice and the lava lakes in SP8b1; by SP8b3 the trees, the plants and the decorated caves are in too.

### The remaining sub-projects in parts (2026-12-27)

The user expects SP8 and the later sub-projects to be split, as SP7 was (a to f), and asked for this division to be written here. Twelve entries of this section are left after SP7e, with SP8a split in two, SP8b in three and SP8c in three (amended by SP8c1). The parts below are a **first proposal**: each sub-project's design confirms or changes its own, and the entries above stay the list of what each must deliver.

| Sub-project | Parts proposed |
|---|---|
| SP8a | 1. textures: painters, tint, cutout leaves, glass and plants (complete, 2026-12-30) |
| SP8b1 | 1. the decoration stage with ores, ice and lava lakes (complete, 2027-01-02) |
| SP8b2 | 1. trees and plants |
| SP8b3 | 1. decorated caves |
| SP8c1 | 1. effects and ambience (built on its branch, 2027-01-02; not merged) (amended by SP8c1) |
| SP8c2 | 1. placed sounds: waterfalls, lava, currents (amended by SP8c1) |
| SP8c3 | 1. music and sound packs (amended by SP8c1) |
| SP8d | 1. block shapes: stairs, slabs, doors, fences and the like; 2. their collision and turning |
| SP9 | 1. the structure system and the villages; 2. temples, ruins and igloos |
| SP10 | 1. inspection, map layers and the metrics dashboard; 2. key remapping, the preset library and the other controls |
| SP11 | 1. quality presets, sky and clouds; 2. water, shadows and resource packs; 3. far views (LOD) |
| SP12 | 1. the extreme presets; 2. the volcano, the continental profile and the final tuning |

- **Size:** one subject a part, about 20 to 25 tasks, and its own spec, plan and merge. About 18 parts in all (amended by SP8c1).
- **Order:** SP8a (textures) is complete (2026-12-30). SP8d (block shapes) needs it and comes before SP9; it can go before or after SP8b3. SP8b1 (ores, ice and lava lakes) is complete (2027-01-02). SP8b1 needs SP8a, SP8b2 needs SP8b1 and SP8b3 needs SP8b2, and from SP9 on each follows the one before. SP8c1 (effects and ambience) is built on its branch (2027-01-02) and not merged. SP8c1 does not depend on the textures: it can go before or after them. SP8c2 and SP8c3 need SP8c1, and SP8c3 goes after SP8c2 (amended by SP8c1).
- When a part is designed, its entry is written above under its own name, and the points in "Received from" are shared out among the parts, none dropped.
- **Waiting in `docs/backlog.md`, with no sub-project yet** (the user's notes, 2026-12-30; added by SP8a): flatter plains and plateaus, and gentle badlands with the extreme relief as a variant ("Terrain"; best fit SP12, part 2, or before SP9 if the villages should stand on the flatter ground), and the lakes on the map ("Map"; best fit SP10, part 1). A proposal: the user decides.

## 11. Relationship with world-imaginer

- world-imaginer (projects 01-09) stays untouched as the research history. Its README gets one row pointing to this repository as the successor of `09-density-terrain`, and its copy of this spec is removed so there is a single source of truth.
- This repository's `CLAUDE.md` holds its conventions: vitest is mandatory (D6); the app requires cross-origin isolation (COOP/COEP) in a secure context — open it via `http://localhost:<port>` or HTTPS, and a reverse proxy must terminate TLS and pass the headers through; Vercel is linked to the repository root; the D-decisions of this spec are authoritative.
- Code from 09 is ported by rewriting against tests (§1 "Deliberate ports"); nothing is imported or copied wholesale, and the arch tests forbid imports from outside the repository.
- The C418 `.ogg` files remain a world-imaginer matter and never enter this repository (arch test, D17).
