# SP8a part 1: Textures — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every block shows a painted 32 × 32 material, grass and leaves take the colour of their climate, and leaves, plants and glass are drawn with real holes, with no gate loosened and the generated world unchanged.

**Architecture:** `core/tiles.ts` names the tiles, `FACE_TEX` says which tile each face shows, and `textures/layers.ts` turns a tile into array layers. Pure, deterministic painters make the pixels and the mips in a worker that ends when it is done. The mesher writes only the tile's first layer; the shader picks the variant and the turn of each block from a hash of its position. Stage D writes temperature and humidity per block column, and the shader turns them into a tint. The gallery at `/?textures` runs the same painters.

**Tech Stack:** TypeScript (strict, `erasableSyntaxOnly`), Vite, Vitest, three.js 0.186.1 (WebGL2, GLSL3), Node 24, GitHub Actions. No new dependency.

**Spec:** `docs/superpowers/specs/2026-12-28-sp8a-textures-design.md` (approved 2026-12-29), cited as **D §n**. Binding. The master spec `docs/superpowers/specs/2026-09-26-architecture-design.md` is **M:line**. Code lines are cited at 5e5260a4; earlier tasks move them, so follow the named symbol.

## Order and lanes

The tasks are D §11's. Eight are cut (1, 5, 7, 8, 9, 11, 12, 24), so that each part has few files and one test cycle, near the 25 to 30 minutes the user asked for. **Three will pass that, likely 45 to 60 minutes:** 4 (the vertex word cannot change by halves), 10 (eight tiles) and 18 (one commit, D §4.6). 14, 17 and 25 pass it by their readings and pictures. Two small pieces come earlier than in D §11: the layer table in 3, not 4, and the colours by climate in 8a, not 17.

The last column shows sources, harness and locks, and is the plan's file map; each task's Files block adds its tests.

| # | Task | Needs | Files only it may write while it runs |
|---|---|---|---|
| 1a | The split: SP8a started, SP8d's entry | – | master spec, `src/core/ids.ts`, `test/harness/sp.ts`, `test/thresholds.lock.json`, `test/arch/rules/banned.ts` |
| 1b | The master's other lines, the originality rule | 1a | master spec, `CLAUDE.md` |
| 2 | The trial's decision into D §6 | the trial's report | the design file |
| 3 | Tile names, layer table, `FACE_TEX`, lock | 1b, 2 | `core/tiles.ts`, `textures/{look,layers}.ts`, `world/blocks/defs.ts`, `metrics/sp3aGoldens.ts`, the lock's files, `package.json`, `impactMap.ts`, `rules/imports.ts` |
| 4 | Mesher and vertex word on the table; flat stand-ins | 3 | `src/mesh/*`, `render/textureArray.ts`, `render/spike/stressScene.ts`, `materials/glsl/{terrain,packing}.glsl.ts` |
| 5a | The painters' tools, stand-ins, tile rules | 3 | `textures/painters/**`, `test/harness/tileRules.ts` |
| 5b | Mips, assembly, placement, fingerprints. **Battery** | 4, 5a | `textures/paint.ts`, `core/placement.ts`, `painters/core/mips.ts`, `test/harness/textureLock.ts`, `browserMap.ts` |
| 6 | Shader: coordinates, origin, variants, turns, mask, ghost | 5b | `render/materials/**`, `render/renderer.ts` |
| 7a | The painting worker and its client | 5b | `workers/{textures.worker,textureHandler,protocol}.ts`, `engine/textureClient.ts` |
| 7b | The tile array: upload, anisotropy, estimate | 6 | `render/{tileArray,textureArray,renderer}.ts`, `materials/{index,uniforms}.ts` |
| 7c | The page paints; the way out when it fails; bench fields | 7a, 7b | `ui/world/{worldPage,bench}.ts`, `browserMap.ts` |
| 8a | Gallery: climate colours, pixels, model | 5b | `textures/climateColors.ts`, `ui/common/tilePixels.ts`, `ui/textures/galleryModel.ts` |
| 8b | Gallery: page, route, links, smoke step | 8a | `ui/textures/{galleryPage.ts,gallery.css}`, `main.ts`, `ui/{worldsMenu,palette,help}.ts`, `test/tools/uiSmoke.ts`, `browserMap.ts` |
| 9a | Painters: dirt, stone, grass top and side | 5b | `painters/hill.ts` |
| 9b | Painters: sand, sandstone, gravel, snow | 9a | `painters/hill.ts` |
| 10 | Painters: the caves. **Battery** | 5b | `painters/cave.ts` |
| 11a | Painters: wood, cobblestone, bricks | 5b | `painters/built.ts` |
| 11b | Painters: glass, ladder, torches | 11a | `painters/built.ts` |
| 12a | Painters: earths and red sands | 9b | `painters/ground.ts` |
| 12b | Painters: terracottas, ices, calcite, bedrock, lava | 12a | `painters/ground.ts` |
| 13 | Painters: wool, dripstone, obsidian; the 16 colours | 5b | `painters/look.ts`, `textures/flatColors.ts` |
| 14 | Midway: pictures, readings, long metrics. **Battery** | 6-13 | nothing else runs on the laptop |
| 15 | D writes T and H | – | `gen/column/{climate,tintSampler}.ts`, `gen/pipeline/decorateStage.ts`, `core/climateByte.ts`, `test/bench/*`, `test/baselines.json` |
| 16 | Tint texture | 14, 15 | `render/{tintTexture,renderer}.ts`, `materials/{uniforms,index}.ts`, `render/spike/spikeBench.ts`, `ui/world/worldPage.ts` |
| 17 | Colour maps, slow variation, borders and biomes from afar | 16 | `render/{climateMap,renderer}.ts`, `materials/**`, `textures/climateColors.ts`, `test/harness/textureLock.ts` |
| 18 | The five blocks in one commit | 14 | `world/blocks/*`, `core/tiles.ts`, `textures/{layers,flatColors}.ts`, `painters/{plants,index}.ts`, `mesh/greedy.ts`, `voxelPalette.ts`, `test/stateIds.lock.json`, `uiSmoke.ts` |
| 19 | Leaves. **Battery** | 17, 18 | `mesh/greedy.ts`, `test/harness/refs.ts`, `materials/index.ts`, `painters/plants.ts`; if needed `water.glsl.ts` |
| 20 | Crossed plants: mesher, shift, painters | 19 | `mesh/{cross,column}.ts`, `render/ghost.ts`, `terrain.glsl.ts`, `painters/plants.ts` |
| 21 | Crossed plants: aiming, placing, breaking, washing | 18 | `world/blocks/aimBoxes.ts`, `player/raycast.ts`, `render/selection.ts` |
| 22 | R1 for plants, glass fixture, X-ray pin | 20 | `refs.ts`, `test/metrics/render.metric.ts` |
| 23 | Painted pictures in hotbar and inventory. **Battery** | 14, 18 | `ui/common/tileIcons.ts`, `ui/world/{buildHud,worldPage}.ts`, `ui/palette.ts`, `browserMap.ts` |
| 24a | Review links, pictures, judgements | 1-23 | alone |
| 24b | The reviews' minor points in one batch, costs, panoramas | 24a | alone |
| 25 | Exit | 24b | alone |

**What can run at the same time, each in its own worktree** (at most three: the laptop has one heavy lock and 15 GB):

| Wave | Together | Then |
|---|---|---|
| A | 1a → 1b with 15, and 2 once the trial's report exists | 3 |
| B | 4 with 5a | 5b and its battery, alone |
| C | 6 → 7b → 7c, **with two of** 7a (before 7c), 8a → 8b, 9a → 9b → 12a → 12b, 10, 11a → 11b, 13 | 14, alone |
| D | 16 → 17 with 18 → 21 | 19 |
| E | 20 → 22 with 23 (and 21 if it is still open) | 24a, 24b, 25 |

- **While the trial measures** (until `.superpowers/sp8a/trial/report.md` exists) only 1a, 1b and 15 may start, and they **only edit files**: no typecheck, test, build or bench, however small, since the tool wants a load average of at most 2. Nothing of theirs is committed or merged before its tests have run. Once the report is there they reverse the source's diff (`git apply -R`), see the tests fail, apply it again and go on.
- A lane is `git worktree add ../wiv-sp8a-<n> -b sp8a/t<n> sp8a/textures`, with `node_modules` linked to the main checkout's. The controller merges lanes into `sp8a/textures` one at a time and reruns the merged task's own tests.
- **A battery runs on the merged branch, never in a lane.** Task 10's runs once 6, 9b, 10 and 11b are merged; task 23's once 21 and 22 are.
- **Shared files.** `unitShards.mjs` and `shards.test.ts`: keep both names, then raise the counts. `painters.test.ts`: each painter task adds one `describe`; keep them all. `flatColors.test.ts`: 7b owns the describe of the texture array, 13 the one of the colour table; keep both. `browserMap.ts`: 7c and 8b add to different lists; keep both. `package.json`, `impactMap.ts`, `browserMap.ts` and `fileCost.ts` select the whole suite, so only 3, 5b, 7c, 8b, 14, 23 and 24b write them.
- **`test/textures.lock.json` is never merged by hand.** Take either side, run `npm run test:accept-textures`, and check with `git diff` that only the merged task's entries changed.

### Where the plan leaves the design or an approved sketch

Tasks 14 and 25 show the first three to the user beside their sketches and ask about them by name. "As built" (25) records all.

| What | Change | Why |
|---|---|---|
| Torch, wall torch | no leaning flame: a stick 8 px wide with a glowing head | the shader samples by position and the box is 2/8 wide, so a flame narrower than the box would show holes and a wider one is cut |
| Glass | the outer ring is one middle tone; the lit top and left and the dark lower right move one pixel inwards | D §2.4 rule 4: lit against dark would show a step at every joint of a pane |
| Ladder | rails where the sketch has them; the rungs end at columns 4 and 27, one pixel less | the plate's narrow sides show columns 0-3 or 28-31; a rung's tip would float there |
| Own targets (D §2.4 rule 1) | also the grass side and the sides of both torches | their mean is not their block's flat colour |

### What differs by the trial's set

| | Set 1 | Set 2 | Set 3 | Set 4 |
|---|---|---|---|---|
| `TURN_MODE`, `SLOW_VARIATION`, `ANISOTROPY` (`textures/look.ts`) | 'grad', true, 4 | 'layers', true, 4 | 'layers', false, 4 | 'layers', false, 2 |
| `LAYER_COUNT` after 3 / after 18 | 194 / 209 | 239 / 254 | 239 / 254 | 239 / 254 |
| Tiles turned in the game | every tile whose `turns` is true | the five hill tiles | the five | the five |
| Sampling (6) | `textureGrad` | `texture` | `texture` | `texture` |
| `tintMap` read (17) | every opaque pixel | every opaque pixel | tinted pixels | tinted pixels |
| Tile array with mips | 1.1 MB | 1.3 MB | 1.3 MB | 1.3 MB |

Code reads `look.ts` and `LAYER_COUNT` and never holds a set's figures. Tests compute the expected numbers from the table.

## Global Constraints

**From the design**
- `GENERATOR_VERSION` stays 11. **The 69 goldens never change**: none is added, removed or edited, and `test/goldens.json` has no diff in any commit. The four that hash `FACE_TEX` (`sp3a`, `sp3c`, `sp6b`, `sp7e`) hash 0 in its places. A golden that moves is a bug.
- `decorate` stays at stage version 3. An old save opens without the "older generator" badge.
- No gate is loosened: first load 7,000 ms with 4 workers, GPU 150 MB, R1 bound 0, R2 0.85, R5 and M1 as they are, `decorate.column` within 1.30 × its baseline, CI wall at or under 6:00 on two full passes with 20 jobs, texture array at most 2 MB (384 layers).
- **Originality (D §2.3).** Never open, copy, trace, measure or imitate a tile of Minecraft or of a texture pack. Above each painter stands one sentence about the real material. Avoid arrangements known from other games: plank joints, cobble layouts, torch pixels.
- **Tile rules (D §2.4)**, for every variant: mean within 10 of 255 per channel of the target, and within 12 in linear light; variants' means at most 2 apart, their pixels at least 1 of 255 apart on average; step across any edge at most 1.2 × the mean step inside plus 0.5, for turned tiles after every quarter turn too; at most 12 colours, 16 for `grass_side`, `podzol_side`, the two flowers and the two torches; same bytes in Node, Chrome and Firefox.
- Never turned: sand, sandstone, planks, logs, bricks, deepslate, grass side, and any other tile with a direction (terracotta, podzol side, ices, lava).
- Only the 16 wools change their flat colour. The five new blocks add theirs.

**Code rules**
- `src/textures/**` is deterministic (task 1a adds `'textures/'` to `DET_DIRS`). No `Math.random`, dates, `sin`, `cos`, `pow`, `**`, `atan2`, `hypot`, `cbrt`. Allowed: `abs floor ceil round trunc sign min max imul clz32 sqrt` and constants, plus `core/detMath` (`detSin`, `detCos`, `detExp`, `detExp2`, `detSmoothstep`).
- The same entry makes these files, like `mesh/`, `gen/` and `world/blocks/`, read an imported **value** only through a top-level alias: `const NOISE = tileNoise;`.
- Layers (`test/arch/rules/imports.ts`): `world` imports `core`, `world`; `textures` imports `core`, `textures`; `player` imports `core`, `world`, `daynight`; **`engine` imports `textures` only as types**; only `engine` starts a worker; three only in `render`; GLSL only in `render/materials`.
- `src/` uses extensionless relative imports. Modules under `test/tools/` import nothing from `src/`.
- No text through `innerHTML`; no browser dialogs. The interface is in English.
- A master-spec line that a test ties to code changes in the same commit as the code. Run `test/arch/masterSpec.test.ts` whenever a named list changes.

**Commands**
- **H** = `flock /home/maestre/Proyectos/world-imaginer-voxel/.superpowers/sdd/heavy.lock systemd-run --user --scope -q -p MemoryMax=6G -p MemorySwapMax=512M <one command>`, with at least 6,000 MB available in `free -m` first. Variables go before H, or `H env VAR=1 cmd`; several commands as `H sh -c '…'`. One heavy command at a time. `node test/tools/laptopParts.ts` is never run under H: it takes the lock itself.
- Heavy: `npm test`, a metric file, more than one unit file, a bench, a build, the smoke, Chrome. One unit or arch file runs without H. `npm test` and vitest under H always take `--maxWorkers=6`; `caves.metric.ts` and `cavesMetric.test.ts` 2 or 3.
- **The laptop runs only what a task touches:** `npm run typecheck`, `npx vitest run --project arch`, and the unit files the task names.
- **Select** = after the commit, `node test/tools/select.ts --base <parent>`; run the unit and metric files it lists by name. When it prints the whole suite because of `package.json`, `impactMap.ts`, `browserMap.ts` or `fileCost.ts`, do not run it: the next battery does.
- **Battery** (5b, 10, 14, 19, 23 only) = `H npm test -- --maxWorkers=6`, then `H npm run build`. Expected: both end with 0, and `git diff --exit-code HEAD -- test/goldens.json` prints nothing. A failure is fixed in its own commit.
- **Tiers:** fast and quick run in CI; full by hand, once at 14 and once at 25, through `laptopParts.ts`. Each metric part is covered by exactly one `metricTest` call.
- **Locks** change only by their own command: `test:accept-textures` (new), `test:accept-state-ids` (task 18), `test:accept-thresholds` (task 1a). The commit message names the tiles or states that changed.
- **A new unit file** gets its name in `SHARDS` of `.github/scripts/unitShards.mjs`, the same name in the list of `test/unit/shards.test.ts`, and that file's counts raised by one. `heavy-c`: `textureTiles`, `paintCore`, `painters`, `tilePaint`, `textureClient`, `gallery`. `heavy-a`: `climateColors`, `tintTexture`, `meshCross`, `tileIcons`. Their `FILE_COST` rows come in tasks 14 and 24b. A new unit test takes at most 6 s here: CI is about three times slower.
- **EC check** before any bench or Chrome reading: `/sys/class/power_supply/ADP1/online` is 1; 6 then 20 busy threads sampled while busy. 20 threads near 1.3 GHz below 70 °C: STOP and ask for the reset.
- **Chrome with a window** (`measure:chrome`, `laptopParts.ts` L3 to L6) runs only when the dispatch says so. The smoke and its pictures are headless, and so is every other look at a picture in this plan.
- Ports 5183, 4190, 4211 and 4173 are never used. No process you did not start is stopped.

**How the work runs**
- Test first, seen failing for the stated reason. No assertion is loosened to pass. In a test's code, a title followed by `…` or by a comment states the whole assertion: write exactly that.
- Stage explicit paths, never `.superpowers/`. History is not rewritten. The controller pushes; a merge to `main` needs the user's word.
- A reviewer settles its own "cannot verify" items. Minor points of all reviews go in one batch, task 24b.
- **STOP** means: end the task, report the figures, change no bound. The user is asleep during the first run: their look at tasks 14 and 17 is prepared as pictures and does not hold the next task. Set 4 above 3.6 ms does stop the work before task 3.
- If time runs out, drop in D §12's order: 23, then the slow variation, then 20 to 22's plants. 23, 20 and 21 are asked of the user first.
- **Trailer** of every commit: `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>` and `Claude-Session: https://claude.ai/code/session_017KT79LVpwX4NXM4qe2rjpL`.

## Painting a tile (tasks 5a, 9a to 13, 19, 20)

Task 5a makes these tools; the painter tasks use them and add none of their own that is listed here.

```ts
// src/textures/painters/core/standIn.ts, re-exported by painters/index.ts
/** All variants of one tile: each 32 × 32 × 4 bytes, sRGB, row 0 at the top. */
export type Painter = (tile: TileName) => readonly Uint8Array[];     // length TILE_INFO[tile].variants
export const standIn: Painter;                                       // every variant the flat target
// painters/core/noise.ts
export function seedOf(text: string): number;                              // fnv1a32
export function unit(a: number, b: number, c?: number): number;            // [0, 1), a pure hash
export function stream(seed: number): () => number;                        // [0, 1), Xoshiro128
export function tileNoise(x: number, y: number, cx: number, cy: number, seed: number): number;  // −1 … 1, repeats every 32
// painters/core/sheet.ts
export const N = 32;
export interface Sheet {
  readonly px: Uint8Array;                         // N × N palette indices
  readonly shared: number; readonly own: number;   // the seed of all variants, and of this one
  readonly variant: number;
  get(x: number, y: number): number;               // coordinates wrap
  set(x: number, y: number, v: number): void;
  each(fn: (x: number, y: number) => number | undefined): void;
  /** Noise shared at the edges and own inside. 'turn' (default) also survives quarter turns, 'all' does not, 'x' shares left and right only. */
  field(x: number, y: number, cx: number, cy: number, salt: number, mode?: 'turn' | 'all' | 'x'): number;
}
export function sheet(tile: string, variant: number, drawing?: number): Sheet;   // `drawing` picks another drawing
export function edgeDistance(x: number, y: number): number;
export function turnPoint(x: number, y: number, q: number): [number, number];    // (x, y) → (31 − y, x), q times
export function turnTile(rgba: Uint8Array, q: number): Uint8Array;               // clockwise as seen
// painters/core/marks.ts
export interface Site { readonly x: number; readonly y: number; readonly q: number; readonly seed: number; readonly shared: boolean }  // (x, y) before its turn q
export interface SiteOptions { readonly gap: number; readonly band?: number; readonly turned?: boolean; readonly sx?: number; readonly sy?: number; readonly salt?: number }
export function sites(s: Sheet, o: SiteOptions): readonly Site[];
/** The nearest site's place in the list, its distance and the second's, around the wrap; the offset is turned by −slant and divided by (sx, sy) first. */
export function nearestTwo(list: readonly Site[], x: number, y: number, o?: { sx?: number; sy?: number; slant?: number }): readonly [site: number, near: number, second: number];
export function stamp(s: Sheet, list: readonly Site[], draw: (r: () => number, put: (x: number, y: number, v: number) => void, at: Site) => void): void;
export function walk(x: number, y: number, angle: number, length: number, bend: number, r: () => number, put: (x: number, y: number, t: number) => void): void;
// painters/core/palette.ts
export type Ramp = readonly FlatColor[];
export const CLEAR = 255;                                  // the index of a clear pixel
export const LINEAR_OF_BYTE: Float64Array;                 // 256: sRGB byte → linear 0 … 1
export function byteOfLinear(l: number): number;           // nearest byte
/** The ramp moved as a whole until the drawings' common mean is the target; CLEAR pixels do not count. */
export function settle(ramp: Ramp, drawings: readonly Uint8Array[], target: FlatColor): Ramp;
/** Alpha by palette index, 128 when not given. CLEAR gets alpha 0 and the covered pixels' mean colour. */
export function toRgba(px: Uint8Array, ramp: Ramp, alpha?: (i: number) => number): Uint8Array;
export type Tone = readonly [lightness: number, warmth: -1 | 0 | 1];
export function toneRamp(base: FlatColor, tones: readonly Tone[]): Ramp;         // tones of one colour, without OKLab
```

- **Alpha.** Cutout tiles: 0 or 255. Opaque tiles: `128 + 127 × mask`, so 255 where tinted, 128 where not, and **128 throughout on a tile whose `tint` is `none`**. The vertex's tint belongs to the state, so the dirt under a grass block also arrives as "tinted" and only this 128 keeps it brown. An opaque tile never goes under 128: the ghost draws it with the cutout test.
- **Tinted tiles are painted in the meadow's own colours** (grass 95, 159, 53; foliage 74, 126, 42), not in grey: the shader multiplies by climate colour ÷ meadow colour.
- **Edges.** Marks from the shared seed cross the edges; an own mark stays 3 px inside, or its variant would not meet the others. On a tile that turns, light has no fixed side: choose the lit flank per mark.
- **Mean.** All variants of a tile go through one `settle` call to `TILE_INFO[tile].target`, unless the task says otherwise.
- **The sketches** in the main checkout's `.superpowers/sp8a/` show the look. Read them; do not import or copy them. They use refused functions: compare squared distances or use `Math.sqrt`; take directions from `detSin` and `detCos`; compare angles by the dot product of unit vectors; use `toneRamp` for OKLab, `v / (1 + abs(v))` for `tanh`, `detExp` for `exp`.
- **The rules are already tested.** `test/unit/painters.test.ts` checks every tile against D §2.4 and skips only the "variants differ" rule for a stand-in, so a painted tile is tested the moment it replaces one.
- **The look step.** A throwaway `test/unit/zzSheet.test.ts`, never committed, writes with `writePng` (`test/harness/png.ts`) each tile's variants side by side and a 6 × 6 wall (`cellHash`, `variantOf`, and `turnsOf` where `mayTurn`, from `core/placement.ts`), enlarged 4 ×, alpha 255 or clear pixels in sky blue, into the scratch folder, and prints each tile's painting time. Open the pictures: the painter's sentence must be readable in them, no mark may draw a grid on the wall, and no tile may take more than 25 ms.
- **The record step.** `rm test/unit/zzSheet.test.ts`; `npx vitest run --project unit test/unit/painters.test.ts` → all pass; `npm run test:accept-textures` → prints the task's own `tile …` lines and no `face`; `npm run typecheck`; `npx vitest run --project arch` → pass.
- **Steps 2 to 6 of a painter task** (9a to 12b), after its Step 1 has added a `describe` to `painters.test.ts`: **2** `npx vitest run --project unit test/unit/painters.test.ts -t '<the describe's title>'` → FAIL, and "every tile is painted" lists the task's tiles; **3** paint in the order the task gives, running that file after each tile; **4** the look step; **5** the record step; **6** commit with the task's subject, its tiles named in the body. A painter task changes its family's file, `test/textures.lock.json` (by its command) and `test/unit/painters.test.ts`, and nothing else unless it says so.

## Review Focus

Five cases the design implies and no other test would reach.

1. **The painting worker never answers, or answers after the page gave up.** Opening the world must not wait for ever, and a late answer must not replace anything. Task 7a, `textureClient.test.ts`.
2. **The floating origin moves during a long flight, or the block is at a negative coordinate.** Its variant, turn and tint must stay the same. Task 6, `materials.test.ts`.
3. **Columns are written to the tint texture before three has uploaded it once.** three then uploads only the listed ranges and leaves the rest at zero, a cold, dry green. Task 16, `tintTexture.test.ts`.
4. **The selection tool's ghost of a grass block.** The ghost draws opaque blocks with the cutout define, so a tint mask stored as alpha 0 would cut the dirt out of the side. Task 6, `materials.test.ts`.
5. **A leaf or a blade seen from afar.** Averaging thin shapes with the colour of clear pixels gives dark halos, and plain averaged alpha makes them vanish or fill in. Task 5b, `tilePaint.test.ts`.

---

### Task 1a: SP8a starts; block shapes become SP8d

**Files:**
- Modify: `docs/superpowers/specs/2026-09-26-architecture-design.md`, `src/core/ids.ts`, `test/harness/sp.ts`, `test/arch/rules/banned.ts:28`, `test/thresholds.lock.json` (by its command)
- Test: `test/arch/sp.test.ts`, `test/arch/masterSpec.test.ts`, `test/unit/profiles.test.ts:31-32`

**Interfaces:**
- Consumes: nothing.
- Produces: `SubProjectId` with `'SP8d'`; `CURRENT_SP: 'SP8a'`; `SP_DEPS.SP8d = ['SP8a', 'SP5a']`; `SP_DEPS.SP9 = ['SP8b', 'SP8a', 'SP8d']`; `DET_DIRS = ['world/blocks/', 'textures/']`.

- [ ] **Step 1: Change the tests first.**

`sp.test.ts`: the list "covers all 30 sub-projects" becomes 31, with `'SP8d'` between `'SP8c'` and `'SP9'`. The test "SP7e has started, after SP7f; …" becomes:

```ts
test('SP8a has started and is the current SP (SP8a spec §13)', () => {
  expect(STARTED_SPS.slice(-3)).toEqual(['SP7f', 'SP7e', 'SP8a']);
  expect(CURRENT_SP).toBe('SP8a');
  expect(currentSpOf(STARTED_SPS)).toBe('SP8a');
});
test('SP8d (block shapes) needs SP8a and SP5a, and SP9 needs SP8d', () => {
  expect(SP_DEPS.SP8d).toEqual(['SP8a', 'SP5a']);
  expect(SP_DEPS.SP9).toContain('SP8d');
});
```

`profiles.test.ts:32` and `masterSpec.test.ts:6212`: `CURRENT_SP` is `'SP8a'`.

`masterSpec.test.ts`:
- The reads that end at SP9 (`spEntry('SP8c', 'SP9')`: 1576, 1772, 2283, 3405, 3432, 3778, 4349, 5069, 6550; and the tuple at 2181) end at `'SP8d'`.
- These pins move to `spEntry('SP8d', 'SP9')`, or say SP8d: 1567-1573 (the header's `SP5a for collision/raycast/orientation against boxes`), 1577, 1580, 2180 (`rotateState`), and at 4529 only `SP8a fence gates and trapdoors → SP12;`.
- New describe `master spec amendments (SP8a §13)`: the SP8d entry names all 11 shape models, the variant picker, the provisional boxes and `rotateState`; the parts table has a row for SP8d; SP9's header names SP8d.
- [ ] **Step 2: See them fail.** `npx vitest run --project arch test/arch/sp.test.ts test/arch/masterSpec.test.ts`. Expected: FAIL, on `SP8d` and `SP8a`.
- [ ] **Step 3: The code.** `ids.ts`: `| 'SP8d'` after `'SP8c'` in the union and in `SUB_PROJECTS`; `CURRENT_SP = 'SP8a'`; one sentence in the file's comment on the split of 2026-12-28. `sp.ts`: the two `SP_DEPS` rows, and `'SP8a'` at the end of `STARTED_SPS`. `banned.ts`: the `DET_DIRS` entry.
- [ ] **Step 4: The master**, D §13's row "the split":
- SP8a's header becomes `**SP8a — Textures and cutout content** (L; SP4a; the texture parts can run in parallel with SP5a-SP7f)`. Keep the words from "the texture parts" on: four tests read them.
- SP8d goes between SP8c's entry and `**SP9 — `: `**SP8d — Block shapes** (L; SP8a, SP5a for collision/raycast/orientation against boxes)`. It receives the block-shapes bullet (M:2073), SP5a's hand-over (M:2074), and the shape halves of SP5c's and SP6b's lines, the Deliverable, the Exit and the Cut line. Nothing is dropped: afterwards `git diff --word-diff` must show each removed phrase again in SP8d.
- Each `Received from` line that has a part in both entries stays in SP8a, in its order, and gets a twin in SP8d. **SP8a's `Received from SP7b` line is pinned word for word** (`masterSpec.test.ts:5067`): do not touch it.
- M:2164: keep `SP8a's texture parts after SP4a (alongside SP4b-SP7f;`. `its shape collision/raycast parts after SP5a)` becomes `the block shapes are SP8d, after SP8a and SP5a)`, and test 1580 reads that. The critical path does not change.
- M:2174: the row `| SP8a | 1. textures: painters, tint, cutout leaves, glass and plants |`, and after SP8c's `| SP8d | 1. block shapes: stairs, slabs, doors, fences and the like; 2. their collision and turning |`. The test wants `1. ` in every row.
- M:2183: "SP8a comes next, textures first." becomes "SP8a (textures) comes next. SP8d (block shapes) needs it and comes before SP9; it can go before or after SP8b." The rest of the line stays.
- `**SP9 — Structures** (L; SP8b, SP8a, SP8d)`.
- The split's own paragraph beside SP7d's: "SP8a was split on 2026-12-28 into SP8a (textures) and SP8d (block shapes): textures first, at the user's word."
- [ ] **Step 5: The lock.** `npm run test:accept-thresholds`. Expected in `git diff test/thresholds.lock.json`: `SP8a` in `startedSps` and nothing else. This commit's master change is the amendment CI asks for.
- [ ] **Step 6: Pass.** `npm run typecheck`; `npx vitest run --project arch`; `npx vitest run --project unit test/unit/profiles.test.ts`. Expected: all pass. No row of `test/thresholds.ts` names SP8a, so no gate becomes active.
- [ ] **Step 7: Commit** the files above. Subject: `docs(sp8a): SP8a starts; block shapes become SP8d`

### Task 1b: The master's other lines, and the originality rule

**Files:**
- Modify: `docs/superpowers/specs/2026-09-26-architecture-design.md`, `CLAUDE.md`
- Test: `test/arch/masterSpec.test.ts`

**Interfaces:**
- Consumes: the SP8d entry (task 1a).
- Produces: nothing a later task's code reads.

- [ ] **Step 1: The tests first.** In the describe `master spec amendments (SP8a §13)`, one assertion for each row of D §13's table but "the split" (1a) and M:1098, M:1101 (task 4): the new text is there and the old is gone. For example, M §4.7 contains `32 × 32` and no longer `about 15 ms`. The pins 1515-1516 (both `provisional until SP8a`) and 1590-1591 say SP8d.
- [ ] **Step 2: See them fail.** `npx vitest run --project arch test/arch/masterSpec.test.ts`. Expected: FAIL, on the new describe and the four pins.
- [ ] **Step 3: The master.** Make those rows. Decisions the table leaves open:
- Water and lava frames and the water tint: keep SP8a's sentences and append `→ SP11 (amended by SP8a)`; add the matching `Received from SP8a` line to SP11.
- M:1209 (Fancy water) is pinned at `masterSpec.test.ts:3882`: change line and test together.
- Originality (D §2.3) as one bullet in M §4.7 and one line in `CLAUDE.md`: "Tiles are painted by our own code. Never open, copy, trace, measure or imitate a texture of Minecraft or of a texture pack."
- [ ] **Step 4: Pass.** `npx vitest run --project arch`. Expected: all pass.
- [ ] **Step 5: Commit.** Subject: `docs(sp8a): the master follows the textures design; the originality rule`

### Task 2: The trial's decision into the design

**Files:**
- Modify: `docs/superpowers/specs/2026-12-28-sp8a-textures-design.md` (§§4.3, 4.5, 6, 7)

**Interfaces:**
- Consumes: `/home/maestre/Proyectos/world-imaginer-voxel/.superpowers/sp8a/trial/report.md`, written by another job.
- Produces: the chosen set, 1 to 4, in D §6. Task 3 copies its three constants from the header's table "What differs by the trial's set".

This task measures nothing and guesses nothing. `trial/howto.md`, beside the report, explains the variants (`base`, `s1` to `s4`) and when a run counts. A run whose `warnings` is not empty does not count. One case is the controller's to decide before Step 2, in writing: the only warning is the load average **after** the run. The bench raises it by itself: the committed `bench-iris-chrome.json` of SP7a to SP7e began under 1 and ended at 2.4 to 3.5. If `report.md` is absent, tell the controller and wait: task 3 does not start.

- [ ] **Step 1: Check the report.** It must give, for `base` and `s1` to `s4`: GPU p95 while streaming, frame p95, renderer name, refresh rate, AC on line, the date, and the anisotropy read back. A missing figure is written as missing.
- [ ] **Step 2: Apply the rule of D §6 yourself**, from the figures: the first of sets 1, 2, 3, 4 whose GPU p95 is at or below 3.6 ms. If the report names another set, STOP.
- [ ] **Step 3: If set 4 is above 3.6 ms, STOP the work here.** Write the figures into §6, commit, and report. Task 3 is not started.
- [ ] **Step 4: Edit the design.** §6: a table `set | GPU p95 | frame p95 | fits`, then `**Built: set N.**`, and the answers to the four questions; the upload answer is `CompressedArrayTexture` with plain data, and the anisotropy must be set by hand (`trial/howto.md`). §4.3 and §4.5: delete the options the trial rejected, so that one way remains. §7: the figures of the chosen set (layers add 0.25 MB in sets 2 to 4).
- [ ] **Step 5: Check.** `grep -n "The trial decides\|if the trial picks\|or what the trial picks" <the design>` prints nothing. `npx vitest run --project arch test/arch/masterSpec.test.ts` passes.
- [ ] **Step 6: Commit.** Subject: `docs(sp8a): the texture trial's figures and the set they choose`

### Task 3: Tile names, the layer table, `FACE_TEX` and the lock

**Files:**
- Create: `src/core/tiles.ts`, `src/textures/look.ts`, `src/textures/layers.ts`, `test/harness/textureLock.ts`, `test/arch/textures.test.ts`, `test/unit/textureTiles.test.ts`, `test/textures.lock.json` (by its command)
- Modify: `src/world/blocks/defs.ts`, `src/metrics/sp3aGoldens.ts:55`, `test/unit/blockDefs.test.ts` (:155, :204, :232, :244), `package.json`, `test/harness/impactMap.ts` (`DATA_EDGES`, `LOCKS`), `test/arch/rules/imports.ts` (`TEST_IMPORT_EXCEPTIONS`), `.github/scripts/unitShards.mjs`, `test/unit/shards.test.ts`, `CLAUDE.md` (the command's line)

**Interfaces:**
- Consumes: the set of D §6; `FLAT_COLORS`, `LAVA_COLOR`, `FlatColor` (`src/textures/flatColors.ts`).
- Produces:
```ts
// src/core/tiles.ts
export const TILE_NAMES = [/* the table below, in its order */] as const;
export type TileName = (typeof TILE_NAMES)[number];
export const TILE_ID: Readonly<Record<TileName, number>>;   // the place in TILE_NAMES; missing = 0
// src/textures/look.ts, the set of D §6
export const TURN_MODE: 'grad' | 'layers';
export const SLOW_VARIATION: boolean;
export const ANISOTROPY: 4 | 2;
// src/textures/layers.ts
export const LOG_END_COLOR: FlatColor;              // [176, 145, 95], moved here from render/textureArray.ts
export type Family = 'none' | 'hill' | 'cave' | 'built' | 'ground' | 'look' | 'plants';
export interface TileInfo {
  readonly family: Family;
  readonly variants: 1 | 2 | 3 | 4;
  readonly turns: boolean;                          // the material has no direction
  readonly cutout: boolean;                         // alpha is the hole; else alpha is the tint mask
  readonly tint: 'none' | 'grass' | 'foliage';
  readonly edges: 'all' | 'x' | 'y' | 'none';       // the axes on which copies meet (D §2.4, rule 4)
  readonly maxColours: 12 | 16;
  readonly target: FlatColor;
}
export const TILE_INFO: Readonly<Record<TileName, TileInfo>>;
export const HILL_TURNED: readonly TileName[];      // grass_top, dirt, stone, gravel, snow_block
export function mayTurn(t: TileName): boolean;      // turns && (TURN_MODE === 'grad' || HILL_TURNED has t)
export function storedTurns(t: TileName): 1 | 4;    // 4 only in 'layers' mode for HILL_TURNED
export const FIRST_LAYER: Uint16Array;              // by tile id
export const LAYER_COUNT: number;
export const LAYER_TILE: Uint16Array;               // by layer: its tile id
// test/harness/textureLock.ts
export interface TextureLock { readonly format: 1; readonly faces: Record<string, string | readonly string[]>; readonly tiles?: Record<string, string>; readonly climate?: string }
export const TEXTURE_LOCK_PATH: string;
export function currentTextureLock(): TextureLock;
export function readTextureLock(path?: string): TextureLock | null;
export function textureLockDiff(a: TextureLock | null, b: TextureLock): string[];  // 'tile stone', 'face grass_block', 'climate'
export function formatTextureLock(l: TextureLock): string;
```

A tile's layers are `first + variants × turn + variant`; in 'grad' mode only turn 0 is stored. The tiles, with their number of variants; "flat" is the block's colour in `FLAT_COLORS`, read from the map, so task 13's wools follow by themselves:

| Family | Tiles | Target |
|---|---|---|
| none | `missing`: 1 | 255, 0, 255 (no rule applies) |
| hill | `grass_top`: 3, turns, tint grass · `dirt`, `stone`, `gravel`, `snow_block`: 3, turns · `sand`, `sandstone`, `sandstone_top`: 3 | flat of the block |
| | `grass_side`: 3, tint grass, edges x, 16 colours | 106, 109, 54 |
| cave | `moss_block`, `abyss_stone`, `abyss_stone_veined`, `cracked_abyss_stone`, `abyss_shale_top`, `abyss_ash`: 3, turns · `deepslate`, `abyss_shale`: 3 | flat |
| built | `cobblestone`: 3, turns · `oak_planks`, `oak_log`, `oak_log_turned`, `bricks`: 3 · `glass`: 3, cutout · `ladder`: 1, cutout, edges y | flat |
| | `oak_log_end`: 3 | `LOG_END_COLOR` |
| | `torch`, `wall_torch`: 1, cutout, edges none, 16 colours | 169, 125, 64 |
| | `torch_top`: 1, cutout, edges none | 250, 214, 90 |
| ground | `coarse_dirt`, `podzol_top`, `mud`, `clay`, `calcite`, `bedrock`: 3, turns · `red_sand`, `red_sandstone`, `red_sandstone_top`, `ice`, `packed_ice`, the 7 terracottas by block name: 3 | flat |
| | `podzol_side`: 3, edges x, 16 colours | 116, 82, 53 |
| | `lava`: 3 (never turned: its flags hold the corner drop) | `LAVA_COLOR` |
| look | the 16 wools by block name, `dripstone_top`, `obsidian`: 3, turns · `dripstone_block`: 3 | flat |

Defaults: `turns` false, `cutout` false, `tint` none, `edges` all, 12 colours. `TILE_NAMES` follows the table row by row, terracottas and wools in the order of `defs.ts`; task 18 appends. The terracottas do not turn: the chosen sketch has level finger lines, and that is a direction.

The faces (`faceTex` in `defs.ts`, order north, east, south, west, up, down; one number fills all six):

| Blocks | Sides | Up | Down |
|---|---|---|---|
| `grass_block`, `podzol` | `grass_side`, `podzol_side` | `grass_top`, `podzol_top` | `dirt` |
| `sandstone`, `red_sandstone`, `abyss_shale`, `dripstone_block` | own | `…_top` (`dripstone_top`) | same as up |
| `oak_log[axis=y]` | `oak_log` | `oak_log_end` | `oak_log_end` |
| `oak_log[axis=x]` | north, south `oak_log_turned`; east, west `oak_log_end` | `oak_log_turned` | `oak_log_turned` |
| `oak_log[axis=z]` | east, west `oak_log_turned`; north, south `oak_log_end` | `oak_log` | `oak_log` |
| `torch`, every `wall_torch` | own | `torch_top` | `oak_planks` |
| `air` | `missing` | `missing` | `missing` |
| every other block | the tile of its own name on all six | | |

The lock, `test/textures.lock.json`: two-space JSON, one entry a line, faces in state order, tiles in id order. A face is stored by tile name, a string when all six agree, so a new tile renumbers nothing. `tiles` is absent before 5b, `climate` before 17.

```json
{ "format": 1,
  "faces": { "stone": "stone", "grass_block": ["grass_side", "grass_side", "grass_side", "grass_side", "grass_top", "dirt"] },
  "tiles": { "stone": "0123456789abcdef" },
  "climate": "0123456789abcdef" }
```

- [ ] **Step 1: Write `textureTiles.test.ts`.**
```ts
const layersMode = TURN_MODE === 'layers';
test('names are unique, missing is 0, and the count is the plan\'s', () => {
  expect(new Set(TILE_NAMES).size).toBe(TILE_NAMES.length);
  expect(TILE_ID.missing).toBe(0);
  TILE_NAMES.forEach((n, i) => expect(TILE_ID[n]).toBe(i));
  expect([TILE_NAMES.length, LAYER_COUNT]).toEqual([68, layersMode ? 239 : 194]);
  expect(LAYER_COUNT).toBeLessThanOrEqual(384);
});
test('layers follow one another with no gap, and LAYER_TILE is their inverse', () => {
  let next = 0;
  for (const t of TILE_NAMES) {
    expect(FIRST_LAYER[TILE_ID[t]], t).toBe(next);
    const n = TILE_INFO[t].variants * storedTurns(t);
    for (let l = next; l < next + n; l++) expect(LAYER_TILE[l], t).toBe(TILE_ID[t]);
    next += n;
  }
  expect(next).toBe(LAYER_COUNT);
});
test('tiles with a direction never turn', () => {
  for (const t of ['sand', 'red_sand', 'sandstone', 'sandstone_top', 'red_sandstone', 'oak_planks', 'oak_log', 'oak_log_turned', 'oak_log_end', 'bricks', 'deepslate', 'grass_side', 'podzol_side', 'terracotta', 'lava'] as const) expect(mayTurn(t), t).toBe(false);
  for (const t of HILL_TURNED) expect(mayTurn(t), t).toBe(true);
});
test('every face of a non-air state has a tile, and every tile a face', () => {
  const seen = new Set<number>();
  for (let s = 0; s < REGISTRY.stateCount; s++) for (let f = 0; f < 6; f++) {
    const id = REGISTRY.FACE_TEX[6 * s + f]!;
    if (s === AIR) { expect(id).toBe(0); continue; }
    expect(id, `state ${s} face ${f}`).toBeGreaterThan(0);
    seen.add(id);
  }
  expect(TILE_NAMES.filter((_, i) => !seen.has(i))).toEqual(['missing', 'lava']);
});
```

Add `faces of a log`: for each axis the six names of the faces' table; and `targets`: `grass_top` is `FLAT_COLORS.get('grass_block')`, `oak_log_end` is `LOG_END_COLOR`, `lava` is `LAVA_COLOR`, and `grass_side`, `podzol_side`, `torch` and `torch_top` have the targets of the table. In `blockDefs.test.ts` the test 'every face texture is 0 until SP8a' becomes 'grass_block shows its side, top and dirt': `[grass_side ×4, grass_top, dirt]` by `TILE_ID`. The three other assertions that expect six zeros (:204 for SP5a's types, :232 for SP6b's seven, :244 for obsidian) expect the faces' table instead: a helper `facesOf(...six names or one)` maps names through `TILE_ID`, and SP5a's rows are written by state, since a log and a torch show several tiles.
- [ ] **Step 2: See it fail.** `npx vitest run --project unit test/unit/textureTiles.test.ts`. Expected: FAIL, `core/tiles` not found.
- [ ] **Step 3: Write the three modules.** `tiles.ts` is the list and its inverse, nothing else. In `layers.ts` each tile is one row of a literal typed `Record<TileName, …>`, so a forgotten tile fails the typecheck; a row whose block has another name (`grass_top`, `sandstone_top`, …) gives that name. An unknown name throws at load.
- [ ] **Step 4: Fill `faceTex`.** The helpers `terrain` and `cube` default to the tile of their own name and take an optional `faceTex`. `oak_log` is a function of `axis`. `defs.ts` is a determinism file: `const TILE = TILE_ID;` at the top, then `TILE.stone`. The names of states do not move: `test/stateIds.lock.json` has no diff.
- [ ] **Step 5: Keep the goldens.** `sp3aGoldens.ts:55` hashes `updateU16LE(0)` six times a state, with the comment "the goldens were recorded when every face was 0; the faces have their own lock, `test/textures.lock.json` (SP8a)".
- [ ] **Step 6: The lock.** Write `textureLock.ts` and `test/arch/textures.test.ts`, whose test is `expect(textureLockDiff(readTextureLock(), currentTextureLock())).toEqual([])`; with `ACCEPT_TEXTURES=1` it writes the file and prints the changed names. `package.json`: `"test:accept-textures": "ACCEPT_TEXTURES=1 vitest run --project arch test/arch/textures.test.ts"`. A log's states are stored by their canonical state key, as in `stateIds.lock.json`. `textureLockDiff` lists `format` first, then faces, tiles, `climate`, each in the order of `b`, then the names only `a` has. Test it inside `test/arch/textures.test.ts`: equal locks give `[]`; a changed face gives `['face grass_block']`; a null lock names everything. Then `npm run test:accept-textures`; the file has 65 face entries (every state but air) and no `tiles`.
- [ ] **Step 7: The rows.** `'test/textures.lock.json'` in `LOCKS`; `DATA_EDGES['test/harness/textureLock.ts'] = ['test/textures.lock.json']`; in `imports.ts` `{ from: (f) => f.layer === 'ui', target: 'test/textures.lock.json' }`; `textureTiles` in `heavy-c`, the list `HEAVY_C` and its counts (17 → 18, 78 → 79 twice).
- [ ] **Step 8: Pass.** `npm run typecheck`; `npx vitest run --project arch`; `H npx vitest run --project unit --maxWorkers=6 test/unit/{textureTiles,blockDefs,shards,impactMap,flatColors,goldens.sp3a,goldens.sp3c,goldens.sp6b,goldens.sp7e}.test.ts`. Expected: all pass; `git diff --exit-code HEAD -- test/goldens.json test/stateIds.lock.json` prints nothing. `select.ts` will ask for the whole suite because of `package.json` and `impactMap.ts`: do not run it.
- [ ] **Step 9: Commit.** Subject: `feat(sp8a): tile names, the layer table and FACE_TEX, with their lock`

### Task 4: The mesher and the vertex word on the table

**Files:**
- Create: `src/mesh/tiles.ts`
- Modify: `src/mesh/{packing,greedy,boxes,fluid}.ts`, `src/render/textureArray.ts`, `src/render/spike/stressScene.ts:50`, `src/render/materials/glsl/{terrain,packing}.glsl.ts`, the master M:1098 and M:1101
- Test: `test/unit/{packing,meshGreedy,meshBoxes,meshFluid,meshReveal,ghost,stressScene,flatColors,materials}.test.ts`, `test/arch/masterSpec.test.ts:3864`

**Interfaces:**
- Consumes: `FACE_TEX`; `FIRST_LAYER`, `LAYER_TILE`, `TILE_INFO`, `LAYER_COUNT`, `mayTurn` (task 3).
- Produces:
```ts
// src/mesh/tiles.ts
export const FACE_LAYER: Uint16Array;     // MAX_STATES × 6: FIRST_LAYER[FACE_TEX[6s + f]]
export const LAYER_BITS: Uint32Array;     // 1,024, by first layer: flags << 26 | (variants − 1) << 30
export const LAVA_LAYER: number;          // FIRST_LAYER[TILE_ID.lava]; its LAYER_BITS has flags 0
```

- **The solid word** (`PACK_LAYOUT.solid`): `layer` 0-9, `face` 10-12, `ao` 13-14, `sky` 15-18, `block` 19-22, `tint` 23-25, `flags` 26-29, `variants` 30-31 (variants − 1), in place of `frame` in `SolidFields`. In `flags`, bit value 4 (`randomRotate`, word bit 28) says "may be turned", and 8 (`upper`, M:1098) stays 0: nothing reads it. For lava all four bits are the corner drop. The fluid word does not change: water still writes its state as the layer, which no shader reads.
- **Key A** = `KA_PRESENT | FACE_LAYER[6s + f] | tint << 10 | f << 17 | ao << 20 | (cutout ? 1 << 28 : 0)`. `emit` takes the pass from bit 28 and ORs `LAYER_BITS[layer]`. Two states that show one tile now merge.
- `greedy.ts` re-exports `LAVA_LAYER` (tests and `render.metric.ts` import it there). `LOG_END_LAYER`, `LOG_AXIS` and `FRAME_BIT` go. `MeshTables` gains `readonly faceLayer?: Uint16Array` (default `FACE_LAYER`), for tests with invented states.
- `boxes.ts`: `FACE_LAYER[6s + f] | LAYER_BITS[…]` per face. `fluid.ts`: `LAVA_BASE = LAVA_LAYER | LAYER_BITS[LAVA_LAYER]`. `stressScene.ts`: `SOLID_LAYERS` = the distinct values of `FACE_LAYER` over non-air states.
- `createFlatColorArray(): DataArrayTexture` keeps its name (some 20 tests build on it) and becomes 32 × 32 × `LAYER_COUNT`, each layer its tile's target. `flatColorLayers` goes; `LOG_END_COLOR` is re-exported from `layers.ts`.
- `terrain.glsl.ts` only drops the frame discard and `vFrame` here. Glass is a full pane until task 11b paints it.

- [ ] **Step 1: Tests of the word and the table.** `packing.test.ts:40`: `flags: { offset: 26, bits: 4 }, variants: { offset: 30, bits: 2 }`; the lava test's `frame: 0` becomes `variants: 2`; at :23 the solid word's `top` goes from 30 to 31. In `meshGreedy.test.ts`:
```ts
test('LAYER_BITS: variants − 1 and "may be turned" follow from the layer; lava\'s flags stay free for its drop', () => {
  for (const t of TILE_NAMES) {
    const u = unpackSolid(LAYER_BITS[FIRST_LAYER[TILE_ID[t]]!]!);
    expect([u.variants, u.flags], t).toEqual([TILE_INFO[t].variants - 1, mayTurn(t) ? 4 : 0]);
  }
  expect(LAVA_LAYER).toBe(FIRST_LAYER[TILE_ID.lava]);
});
test('two states that show one tile merge; a pass or a tint still splits', …);
```

The second test fills a 16 × 1 × 16 floor with `STONE` on x < 8 and an invented state on x ≥ 8 whose `faceLayer` row is stone's: 1 top quad. With the invented state's pass cutout: 2. With tint 1: 2. Pass the invented rows through `MeshTables`.
- [ ] **Step 2: Rewrite the assertions that read a state as a layer.** A helper `layerOf(state, face)` = `FACE_LAYER[6 * state + face]` replaces the bare state:
- `meshGreedy`: 145, 349, 403, 524-525. The log test (428-456): ends show `oak_log_end`; the tops of an x-log and a z-log show `oak_log_turned` and `oak_log`, so still two quads. 458-466 gives its invented cutout log a `faceLayer`. 468-487 (the frame bit) becomes the `LAYER_BITS` test above.
- `meshBoxes:130`, `meshReveal:408`, `stressScene:90-120` ("layers are real non-air states" becomes "layers are first layers of tiles on some face"), `ghost` 28, 92, 113-138, 231 (the `frameOf` check goes), `meshFluid` 333, 350, 728, 1680.
- `flatColors` 3-4 and 82-128: width and height 32, depth `LAYER_COUNT`; every texel of layer `l` is `TILE_INFO[TILE_NAMES[LAYER_TILE[l]]].target`; alpha 255 for `grass_top` and cutout tiles, 128 for the rest. `flatColorLayers`' test goes; the `LOG_END_COLOR` test stays.
- `materials` 306-325: `vFrame` and `pkS_frame` appear nowhere; `packingGlsl()` contains `pkS_variants`; CUTOUT keeps only `if (base.a < 0.5) discard;`. 328: `LAVA_LAYER` is `FIRST_LAYER[TILE_ID.lava]`. In the ghost test the `inFace` lines go. In 427-444 the length and SHA-256 of SP5a's fragment go, with `SP5A_TERRAIN_FRAGMENT`; its other assertions (no `ghost` without the define, one shared source) stay.
- `masterSpec:3864`: the line ends `| variants2 (variants − 1)`.
- [ ] **Step 3: See them fail.** `npx vitest run --project unit test/unit/packing.test.ts` and `…/meshGreedy.test.ts`. Expected: FAIL on `variants` and on the missing `mesh/tiles`.
- [ ] **Step 4: Write it** as the Interfaces block says. Points that are easy to miss:
- `tiles.ts` imports the registry, `textures/layers` and `packing`, never `greedy`: that would be a cycle.
- `LAYER_BITS` is a `Uint32Array` of 1,024: with 3 variants the value has bit 31 set, so every word built from it ends in `>>> 0`.
- The glass and ice rule in `meshSolid` still compares states; only the key changed.
- `emit` no longer needs the state: pass from bit 28, layer from bits 0-9.
- `fluid.ts` ORs the drop into `flags` over `LAVA_BASE`. Water still writes its state.
- [ ] **Step 5: The pinned fluid hashes.** `GENERATED_HASHES` in `meshFluid.test.ts` must change, because every solid word does. First prove that nothing else did, with an uncommitted edit of `hashOf`: in passes 0 and 1 write each word back to its old form (layer → the state that shows it, lava's → 67; flags cleared except lava's; bits 30-31 cleared; bit 30 set for glass). The four old hashes must come out. Then undo the edit, record the new ones, and add the date and reason to the comment above them. If an old hash does not come back, the mesh changed: find out why.
- [ ] **Step 6: Pass.** `npm run typecheck`; `npx vitest run --project arch`; `H npx vitest run --project unit --maxWorkers=6 test/unit/{packing,meshGreedy,meshBoxes,meshFluid,meshReveal,ghost,stressScene,flatColors,materials,zeroAlloc}.test.ts`. After the commit, what `select.ts` lists, `render.metric.ts` (R1, R2) included, one file at a time under H. Expected: R1 0, R2 at most 0.85, no golden moved.
- [ ] **Step 7: Commit.** Subject: `feat(sp8a): the mesher writes tile layers; bits 30-31 hold the variants`

### Task 5a: The painters' tools, stand-ins for every tile, and the tile rules

**Files:**
- Create: `src/textures/painters/core/{standIn,noise,sheet,marks,palette}.ts`, `src/textures/painters/{index,hill,cave,built,ground,look}.ts`, `test/harness/tileRules.ts`, `test/unit/paintCore.test.ts`, `test/unit/painters.test.ts`
- Modify: `.github/scripts/unitShards.mjs`, `test/unit/shards.test.ts` (both names in `heavy-c`)

**Interfaces:**
- Consumes: `TILE_INFO`, `TILE_NAMES` (task 3); `fnv1a32`, `hash3` (`src/core/hash.ts`); `Xoshiro128` (`src/core/rng.ts`); `detSin`, `detCos` (`src/core/detMath.ts`).
- Produces: every tool of the header's "Painting a tile", with those signatures. `Painter` and `standIn` are defined in `painters/core/standIn.ts`, so that the family files do not import `index.ts`, which imports them. And:
```ts
// src/textures/painters/index.ts
export const PAINTERS: Readonly<Record<TileName, Painter>>;          // { ...BASE, ...HILL, ...CAVE, ...BUILT, ...GROUND, ...LOOK }
export function isStandIn(t: TileName): boolean;                     // PAINTERS[t] === standIn
// src/textures/painters/hill.ts; cave, built, ground and look alike (CaveTile and CAVE, …)
export type HillTile = 'grass_top' | 'dirt' | /* … the family's tiles */ 'grass_side';
export const HILL: Readonly<Record<HillTile, Painter>>;
```

  `index.ts` is complete after this task, so a painter task edits only its own file.
- Produces, `test/harness/tileRules.ts`: `meanOf(rgba, cutout): [number, number, number]`, `linearMeanOf(rgba, cutout): [number, number, number]`, `pixelGap(a, b): number`, `coloursOf(rgba, cutout): number`, `edgeExcess(a, b, axis: 'x' | 'y'): number` = step across − (1.2 × mean step inside + 0.5). All use covered pixels only (alpha ≥ 128 on cutout tiles).

Read `.superpowers/sp8a/styles/mezcla-lib.mjs` in the main checkout to see what these tools must be able to draw. Do not copy it: it uses `hypot`, `cos` and its own hash.

- [ ] **Step 1: Write `paintCore.test.ts`.**
```ts
test('LINEAR_OF_BYTE is the sRGB curve, and byteOfLinear its inverse', () => {
  expect(LINEAR_OF_BYTE[0]).toBe(0);
  expect(LINEAR_OF_BYTE[128]).toBeCloseTo(0.2158605, 7);
  expect(LINEAR_OF_BYTE[188]).toBeCloseTo(0.5028865, 7);
  expect(LINEAR_OF_BYTE[255]).toBe(1);
  for (let b = 0; b < 256; b++) expect(byteOfLinear(LINEAR_OF_BYTE[b]!)).toBe(b);
  expect(byteOfLinear(0.5)).toBe(188);
});
test('noise repeats every 32 and stays within −1 … 1', …);       // (x, y), (x + 32, y), (x, y − 32) equal; 1,024 points for 5 × 5 and 11 × 7
test('four quarter turns are the identity; one takes the top row to the right column', …);
test('field: variants agree on the outer ring and differ in the middle; "turn" gives the ring the same value after a quarter turn', …);
test('sites: every pair at least gap apart around the wrap; shared sites the same for all variants, in groups of four when turned', …);
test('stamp: an own mark never touches the outer ring; a shared one wraps', …);
test('walk: neighbouring pixels only, no doubled corner, t from 0 to 1', …);
test('settle: the drawings\' common mean is the target within 1 on each channel; CLEAR pixels have no weight', …);
test('toRgba: a CLEAR pixel has alpha 0 and the covered pixels\' mean colour; alpha is 128 when not given', …);
test('nearestTwo equals a brute force over the nine wrapped copies, turned sites included, with sx 1.35, sy 1 and slant −0.75', …);
test('toneRamp: [0, 0] is the base within 1; tones come out in the order of their lightness; [0, −1] has less red and more blue than [0, 0]', …);
```

And a test of the measures themselves, on tiles built by hand: a flat tile has excess −0.5; two flat tiles 10 apart 9.5; `meanOf` of a half-clear cutout tile ignores the clear half.
- [ ] **Step 2: Write `painters.test.ts`.** One `test.each` over `TILE_NAMES` without `missing`, whose body checks each rule of D §2.4 on `PAINTERS[t](t)`:

| Check | Bound |
|---|---|
| number of variants, bytes each | `TILE_INFO[t].variants`, 4,096 |
| `meanOf` against the target, each channel | ≤ 10 |
| `linearMeanOf` against `255 × LINEAR_OF_BYTE[target]` | ≤ 12 |
| variants' means, any pair | ≤ 2 |
| `pixelGap`, any pair; skipped for a stand-in | ≥ 1 |
| `coloursOf` | ≤ `maxColours` |
| `edgeExcess` for all ordered pairs, a variant with itself included, on the axes of `edges` | ≤ 0 |
| the same after all 16 pairs of quarter turns when `turns` | ≤ 0 |
| alpha: cutout 0 or 255; opaque ≥ 128, exactly 128 when `tint` is `none` | exact |
| cutout: clear pixels hold the mean colour of the covered ones | ± 1 |
| two calls give the same bytes | equal |

Name each failure by tile, variant and figure. A second test: `Object.keys(PAINTERS)` holds exactly `TILE_NAMES`, and `isStandIn('missing')` is false. No test says which tiles are still stand-ins, because the painter tasks run in parallel and would all edit it.
- [ ] **Step 3: See them fail.** Expected: FAIL, modules not found.
- [ ] **Step 4: Write the core.** Signature and test leave these open:

`noise.ts`: `unit(a, b, c = 0) = hash3(a, b, 0, c) / 2 ** 32` with the constant written `4294967296`. `tileNoise` is value noise on a `cx` × `cy` lattice that wraps, blended by `t² (3 − 2t)`.

`Sheet.field`, the rule that makes any variant meet any other: near the rim all variants read the shared noise, inside each its own.

```ts
const d = mode === 'x' ? Math.min(x, 31 - x) : edgeDistance(x, y);
const w = d >= 9 ? 1 : smooth(d / 9);                                 // 0 on the rim
const mine = tileNoise(x, y, cx, cy, own + salt);
if (w === 1) return mine;
let common = 0;
if (mode === 'turn') {                                                // the sum over the four turns looks the same after each
  for (let q = 0; q < 4; q++) { const [a, b] = turnPoint(x, y, q); common += tileNoise(a, b, cx, cy, shared + salt); }
  common *= 0.55;
} else common = tileNoise(x, y, cx, cy, shared + salt);
return 0.9 * (common * (1 - w) + mine * w) / Math.sqrt(w * w + (1 - w) * (1 - w));   // keeps the contrast even
```

The default mode is `'turn'`; a tile with a direction passes `'all'` or `'x'`. Seeds: `shared = seedOf(`${tile}#${drawing}`)`, `own = seedOf(`${tile}#${drawing}/${variant}`)`; `drawing` (default 0) lets a painter choose another drawing.

`sites`: 900 tries from the shared seed, keeping only places within `band` (default 0.6 × `gap`) of the rim, then 900 from the own seed, keeping only places further in. A place is taken when its squared distance to every place taken is at least `gap²`. With `turned` (default true) a shared place counts four times, once a quarter turn, and all four must be free. `Site.x, y` is the place **before** the turn `q`; `seed` is the mark's own.

`stamp` draws the own sites first, then the shared ones over them. `put` rounds, turns the point by `q` and sets it; an own mark's pixels on the outer ring are dropped. `r` is `stream(at.seed)`.

`walk`: steps of half a pixel for `length` pixels, the direction by `detCos`, `detSin`; the turn rate is `(r() − 0.5) × bend`, drawn again at each step with chance 0.12. A pixel that only cuts a corner between its two neighbours is removed. `t` is the place along the line.

`nearestTwo` and `sites` measure alike: the offset, around the wrap, divided by (sx, sy). A cell with `sy` 6 is six times longer than wide. A site's centre is its (x, y) turned `q` times.

`toneRamp(base, tones)`: in linear light, `L` is the cube root of `0.2126 R + 0.7152 G + 0.0722 B` (12 Newton steps from 1), and a tone of lightness `d` multiplies the three channels by `((L + d) / L)³`. A cool tone (−1) then takes 3 % from red and gives 3 % to blue, a warm one (+1) the reverse.

`LINEAR_OF_BYTE` needs x^2.4 without `pow`: x² · y², where y is the fifth root of x, found by 40 Newton steps (`y = (4y + x / y⁴) / 5`, from 1). `byteOfLinear` searches the table.

`settle`: up to 6 times, move the whole ramp by target − common mean and clamp to 0-255; round at the end.

The step across an edge (`edgeExcess`) is the mean over 32 rows and 3 channels of |a's last column − b's first|; the step inside is the same over all neighbouring columns of a and of b. For `'y'`, rows.
- [ ] **Step 5: Stand-ins.** `standIn(t)` fills every variant with the target and alpha 255 on `grass_top` and cutout tiles, 128 elsewhere. The five family files each export their type and record of their family in `TILE_INFO`, all `standIn`; `index.ts` joins them with `missing`, magenta.
- [ ] **Step 6: Pass.** `npm run typecheck`; `npx vitest run --project arch test/arch/{banned,imports,impactMap}.test.ts`; `npx vitest run --project unit test/unit/paintCore.test.ts`, then `painters`, then `shards`. Expected: PASS. A `hot-import` violation means an imported value is used without its top-level alias.
- [ ] **Step 7: Commit.** Subject: `feat(sp8a): the painters' tools, a stand-in for every tile and the tile rules`

### Task 5b: Mips, assembly, placement and fingerprints (battery)

**Files:**
- Create: `src/textures/painters/core/mips.ts`, `src/textures/paint.ts`, `src/core/placement.ts`, `test/unit/tilePaint.test.ts`
- Modify: `test/harness/textureLock.ts`, `test/textures.lock.json` (by its command), `test/harness/browserMap.ts` (the spine's areas), `.github/scripts/unitShards.mjs`, `test/unit/shards.test.ts`

**Interfaces:**
- Consumes: `PAINTERS`, `turnTile`, `LINEAR_OF_BYTE`, `byteOfLinear` (5a); `FIRST_LAYER`, `LAYER_COUNT`, `storedTurns` (3); `fnv1a64Bytes`, `hex64` (`src/core/hash.ts`).
- Produces:
```ts
// src/textures/paint.ts
export const LEVELS = 6;                                   // 32, 16, 8, 4, 2, 1
export interface PaintedTiles { readonly levels: readonly Uint8Array[] }   // level k: LAYER_COUNT × (32 >> k)² × 4, layer after layer
export function paintTile(t: TileName): readonly Uint8Array[];             // PAINTERS[t](t), kept after the first call
export function buildTiles(): PaintedTiles;
export function flatTiles(): PaintedTiles;                                 // every tile its target; alpha as standIn's
export function tileFingerprint(t: TileName): string;                      // hex64(fnv1a64Bytes) of all variants, each with its six levels
// src/textures/painters/core/mips.ts
export function mipLevels(rgba: Uint8Array, cutout: boolean): readonly Uint8Array[];   // 6, the first the tile itself
// src/core/placement.ts
export const PLACEMENT_PERIOD = 1024;
export const HASH_M1 = 0x7feb352d;                                         // the GLSL is generated from these two
export const HASH_M2 = 0x846ca68b;
export function cellHash(x: number, y: number, z: number): number;         // u32, of the coordinates & 1023
export function variantOf(h: number, variants: number): number;            // ((h & 0xffff) * variants) >>> 16
export function turnsOf(h: number): number;                                // h >>> 30
export function crossShift(x: number, z: number, out: Float64Array): void; // [dx, dz], each −1/4 … 1/4
export function slowVariation(x: number, z: number): number;               // a byte, 128 = none; smooth, 64 blocks a cell
```

- [ ] **Step 1: Write `tilePaint.test.ts`.**
```ts
test('cellHash: pinned values, and a period of 1,024 also below zero', () => {
  expect(cellHash(0, 0, 0)).toBe(0);
  expect(cellHash(1, 2, 3)).toBe(2593612663);
  expect(cellHash(-1, 64, -1025)).toBe(9858148);
  expect(cellHash(511, 70, 512)).toBe(2050482422);
  expect(cellHash(-1, 64, -1025)).toBe(cellHash(1023, 64, 1023));
});
test('variants and turns are shared out evenly', …);     // x, z 0-63, y 0-15: each of 3 variants 1/3 ± 0.01, each turn 1/4 ± 0.01
test('crossShift stays within a quarter; slowVariation is smooth and repeats', …);  // steps ≤ 6 between neighbours, 1 … 255, equal at x + 1,024
test('Review Focus 5: a one-pixel green line keeps its colour and its share at every level', () => {
  const green = [60, 140, 30];
  for (const columns of [[15], [3, 4, 9, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30]]) {
    const rgba = new Uint8Array(4096);                                   // clear black
    for (let y = 0; y < 32; y++) for (const x of columns) rgba.set([...green, 255], 4 * (32 * y + x));
    mipLevels(rgba, true).forEach((level, k) => {
      const n = level.length / 4;
      const covered = Array.from({ length: n }, (_, i) => i).filter((i) => level[4 * i + 3]! >= 128);
      expect(covered.length, `level ${k}`).toBe(Math.round(columns.length / 32 * n));
      for (const i of covered) for (let c = 0; c < 3; c++) expect(Math.abs(level[4 * i + c]! - green[c]!), `level ${k}`).toBeLessThanOrEqual(1);
    });
  }
});
test('opaque: the 1 × 1 level is the linear mean of the tile, ± 1; a mask of 128 stays 128', …);
test('buildTiles: six levels of LAYER_COUNT layers; layer first + variants × turn + variant is turnTile(variant, turn)', …);
test('flatTiles: every texel of every level is the target; alpha 255 on grass_top and cutout tiles, 128 elsewhere', …);
test('a fingerprint is 16 hex digits, repeats, and differs between stone and dirt', …);
```
- [ ] **Step 2: See it fail.** Expected: FAIL, modules not found.
- [ ] **Step 3: Write `placement.ts`.** `cellHash`: `h = (x & 1023) | (y & 1023) << 10 | (z & 1023) << 20`, then `h ^= h >>> 16; h = imul(h, HASH_M1); h ^= h >>> 15; h = imul(h, HASH_M2); h ^= h >>> 16`, as u32. `crossShift`: with `h = cellHash(x, 0, z)`, `dx = ((h & 255) / 255 − 0.5) / 2`, `dz` the same from bits 8-15. `slowVariation`: a 16 × 16 lattice that wraps, value `(cellHash(i, 512, j) & 255) / 127.5 − 1`, blended by `t² (3 − 2t)`; the byte is `128 + Math.round(127 × v)`.
- [ ] **Step 4: Write `mips.ts`.** Each level comes from the one before, 2 × 2 at a time, in linear light. Opaque: colour and alpha are plain averages. Cutout: colour weighted by the unscaled average alpha; then the alphas of each level are scaled so that `round(share at level 0 × pixels)` pixels are at 128 or more and the rest at 127 or less. Between levels keep colour in linear light, multiplied by its weight, and unscaled alpha, both as floats; only the bytes written out are rounded. So rounding does not add up, and the scaling of one level never reaches the next.
```ts
// per level m × m, from the four parents: next = their plain average, of (r·w, g·w, b·w, alpha); w = alpha / 255, or 1 when opaque
const order = Array.from({ length: m * m }, (_, i) => i).sort((i, j) => next[4 * j + 3]! - next[4 * i + 3]! || i - j);
const keep = Math.round(share * m * m);                               // share: covered pixels of level 0 ÷ 1,024
const cut = keep === 0 ? 0 : next[4 * order[keep - 1]! + 3]!;
const scale = cut > 0 ? 128 / cut : 1;
// the first `keep` in order: max(128, min(255, round(a × scale))); the others: min(127, round(a × scale))
```

The ranking settles ties, which a threshold alone cannot. A pixel with weight 0 takes the tile's mean covered colour.
- [ ] **Step 5: Write `paint.ts`** and add `tiles` to `currentTextureLock()`: `tileFingerprint(t)` for every tile but `missing`. `npm run test:accept-textures`; the diff adds 67 lines under `tiles` and changes no face. In `browserMap.ts` the spine's areas gain `'src/textures/'` and `'src/core/placement.ts'`: whichever of 6, 7c and 8b reaches them first, `impactMap.test.ts` then finds every new file placed.
- [ ] **Step 6: Pass.** `npm run typecheck`; `npx vitest run --project arch`; `npx vitest run --project unit test/unit/tilePaint.test.ts`; `…/shards.test.ts`.
- [ ] **Step 7: Commit.** Subject: `feat(sp8a): mips, tile assembly, block placement and the tiles' fingerprints`
- [ ] **Step 8 (controller): the battery** (header), on the merged branch, with nothing else running.

### Task 6: The shader: coordinates, origin, variants, turns, mask and ghost

**Files:**
- Modify: `src/render/materials/glsl/terrain.glsl.ts`, `src/render/materials/uniforms.ts`, `src/render/materials/index.ts`, `src/render/renderer.ts` (`draw`)
- Test: `test/unit/materials.test.ts`, `test/unit/renderer.test.ts`

**Interfaces:**
- Consumes: `cellHash`, `variantOf`, `turnsOf`, `HASH_M1`, `HASH_M2` (5b); `FIRST_LAYER`, `TILE_ID`, `TURN_MODE` (3); `pkS_variants` (4).
- Produces: `SharedUniforms.originMod: IUniform<Vector3>`; `MaterialSystem.setOrigin(x: number, y: number, z: number): void`; `originModOf(v: number): number` in `uniforms.ts` (0 … 1,023); in the GLSL `vTexPos` and `vec3 tintFactor(ivec2 xz)`, which tasks 17 and 20 change.

**Varyings.** `vLayer`, `vFace`, `vVariants`, `vTurn`, `vTint`, flat uints; the existing light, AO and positions; `vTexPos`, a highp vec3, equal to `vWorldPos` until task 20 shifts plants. `vTurn` is 0 when the layer is `LAVA_LAYER`, since lava's drop uses the same bits.

**The fragment shader, in this order:**
1. `face`: with `GHOST`, the side faces turned by `ghostTurns`, as today. Normal `n` by face; zero for faces 6 and 7.
2. `ivec3 cell = (ivec3(floor(vTexPos - n / 16.0)) + ivec3(originMod)) & 1023`; `uint h = cellHash(cell)`.
3. In-face coordinates `p`, continuous, never `fract`: sides `(x or z, −y)`, up and down `(x, z)`; `x` on north, south, up and down, `z` on east and west. Row 0 of a tile is its top.
4. Layer = `vLayer` + the variant of `h`. With `GHOST`, an up or down face of a bark tile swaps `oak_log` and `oak_log_turned` when `ghostTurns` is odd.
5. Sampling by `TURN_MODE`. Both ways wrap by `RepeatWrapping`, so the level of detail has no seam at a block's edge. A turn must show the same picture as `turnTile(rgba, q)`: for one turn `(u, v) → (v, 1 − u)`.
6. `CUTOUT`: `if (base.a < 0.5) discard;`.
7. Tint weight: 0 if `vTint == 0u`; 1 on the cutout material; else `clamp((base.a * 255.0 - 128.0) / 127.0, 0.0, 1.0)`. With `GHOST`, always the last form.
8. `color = base.rgb * mix(vec3(1.0), tintFactor(cell.xz), weight)`, then the shade (`FACE_SHADE[face]`), AO and light of today.

**Known limit.** Tiles repeat, so from afar the last row of `grass_side` and `podzol_side` blends with the first and leaves faint green dots along the block's lower edge (seen in the trial). Task 14 judges it in the pictures; the remedy is task 24b's.

- [ ] **Step 1: Write the tests** in `materials.test.ts`.
```ts
test('Review Focus 2: a block keeps its hash when the floating origin moves, also below zero', () => {
  for (const world of [-1, -1025, 511, 512, 1535]) for (const origin of [-1024, 0, 512, 1024]) {
    const local = world - origin;
    expect(cellHash(local + originModOf(origin), 70, local + originModOf(origin)), `${world} from ${origin}`).toBe(cellHash(world, 70, world));
  }
  expect([-1024, -512, 0, 512, 1536].map(originModOf)).toEqual([0, 512, 0, 512, 512]);
});
test('the GLSL holds the constants of core/placement.ts', () => {
  expect(TERRAIN_FRAGMENT).toContain(`h *= ${HASH_M1}u;`);
  expect(TERRAIN_FRAGMENT).toContain(`h *= ${HASH_M2}u;`);
  expect(TERRAIN_FRAGMENT).toContain('(ivec3(floor(vTexPos - n / 16.0)) + ivec3(originMod)) & 1023');
});
test('setOrigin writes one Vector3 in place, on every terrain material and the ghost', …);
test('Review Focus 4: an opaque tile\'s alpha never goes under 128, and 128 is no tint', () => {
  for (const { levels } of [buildTiles(), flatTiles()]) levels.forEach((level, k) => {
    const texels = (32 >> k) ** 2;
    for (let l = 0; l < LAYER_COUNT; l++) {
      if (TILE_INFO[TILE_NAMES[LAYER_TILE[l]!]!].cutout) continue;
      for (let i = 0; i < texels; i++) if (level[4 * (l * texels + i) + 3]! < 128) throw new Error(`layer ${l} level ${k}`);
    }
  });
  expect(resolveGhost(TERRAIN_FRAGMENT, true)).toContain('clamp((base.a * 255.0 - 128.0) / 127.0, 0.0, 1.0)');
});
test('Review Focus 4: the ghost swaps the two barks on up and down faces, for odd turns only', …);
```

The last one looks for the exact line of step 3 inside `#ifdef GHOST` and mirrors it in JS: `swap(layer, face, q)` changes `oak_log` and `oak_log_turned` into each other for face 4 or 5 and q 1 or 3, and nothing for q 0 or 2, faces 0-3, or `oak_log_end`. Add a test of turning: `turned()` in JS, sampled over a tile of 1,024 distinct pixels at texel centres, equals `turnTile(rgba, q)` for q 0-3.
- [ ] **Step 2: Change the assertions that the new shader breaks.**
- `FACE_SHADE[6]` (302) becomes `FACE_SHADE[8] = float[8](0.8, 0.6, 0.8, 0.6, 1.0, 0.5, 1.0, 1.0)` for the terrain. The X-ray test (507) keeps six: `xray.glsl.ts` imports the TypeScript constant `FACE_SHADE`, so leave that at six entries and append `1, 1` only where the terrain's GLSL is made.
- The lava test (327-346): the flags are read once into a local, `uint flags = pkS_flags(data);`, because `vTurn` needs them too. The drop's line becomes `if (lava) p.y -= float(flags) * (8.0 / 9.0);` after `bool lava = pkS_layer(data) == …u;`.
- The ghost test (393-425): `face` is defined first for both forms (`#ifdef GHOST` turned, `#else` `uint face = vFace;`), so 'uint face' now stands without `GHOST` too (:436); after that line `vFace` does not appear. `FACE_SHADE[min(face, 5u)]` (:408) becomes `FACE_SHADE[face]`, and the whole colour line (:411) `color *= FACE_SHADE[face] * vAo * max(lightmapAt(vBlock, vSky), vec3(0.6));`, after the tint.
- [ ] **Step 3: Write the shader** in the order above. The parts that text and tests leave open:

```glsl
uint cellHash(ivec3 c) {
  uint h = uint(c.x) | uint(c.y) << 10u | uint(c.z) << 20u;
  h ^= h >> 16u; h *= …u; h ^= h >> 15u; h *= …u; h ^= h >> 16u;
  return h;
}
vec2 turned(vec2 v, uint q) { return q == 0u ? v : q == 1u ? vec2(v.y, -v.x) : q == 2u ? -v : vec2(-v.y, v.x); }
// main, after `face`
vec2 p = face >= 4u ? vTexPos.xz : (face & 1u) == 1u ? vec2(vTexPos.z, -vTexPos.y) : vec2(vTexPos.x, -vTexPos.y);
uint first = vLayer;
#ifdef GHOST
if (face >= 4u && (ghostTurns & 1u) == 1u) first = first == LOG ? LOG_TURNED : first == LOG_TURNED ? LOG : first;
#endif
float layer = float(first + ((h & 0xffffu) * (vVariants + 1u) >> 16u));
uint turn = vTurn * (h >> 30u);
```

`'grad'`: `textureGrad(albedo, vec3(turned(p, turn), layer), turned(dFdx(p), turn), turned(dFdy(p), turn))`. The tile repeats, so `−u` is the `1 − u` above. `'layers'`: `texture(albedo, vec3(p, layer + float((vVariants + 1u) * turn)))`. The mode is chosen when the string is built, from `TURN_MODE`; only the chosen form is in the shader.

`vTurn` is `!lava && (flags & 4u) != 0u ? 1u : 0u`. The word "edge" may not appear in any shader, comments included (`materials.test.ts:240`). In this task `tintFactor` returns `vec3(1.0)`.
- [ ] **Step 4: The origin.** `originModOf(v) = ((v % 1024) + 1024) % 1024`. `originMod` goes into `terrainBaseUniforms`. `draw` calls `materials.setOrigin(origin.x, origin.y, origin.z)` right after `materials.setFrameUniforms(state)`. In `renderer.test.ts`, which already reads the source of `renderer.ts`: in the body of `draw`, that call comes before `renderer.render(scene, camera)`.
- [ ] **Step 5: Fail, then pass.** Run steps 1-2's tests before step 3 (FAIL on `originModOf`), and after it: `npm run typecheck`; `npx vitest run --project arch test/arch/{banned,imports}.test.ts`; `H npx vitest run --project unit --maxWorkers=6 test/unit/{materials,renderer,ghost,nightVision,zeroAlloc}.test.ts`.
- [ ] **Step 6: It compiles in a browser.** GLSL errors do not show in Node. `H node test/tools/uiSmoke.ts --shots "$(mktemp -d /tmp/wi10-shots-XXXX)"` builds, runs the whole smoke (it has no way to run one step) and keeps its pictures. Expected: green, no console error, and world pictures in flat colours like those before the task. Ask the controller first whether the laptop is free of the measuring job.
- [ ] **Step 7: Commit.** Subject: `feat(sp8a): the terrain shader places, varies and turns the tiles`

### Task 7a: The painting worker and its client

**Files:**
- Create: `src/workers/textures.worker.ts`, `src/workers/textureHandler.ts`, `src/engine/textureClient.ts`, `test/unit/textureClient.test.ts`
- Modify: `src/workers/protocol.ts`, `.github/scripts/unitShards.mjs`, `test/unit/shards.test.ts`

**Interfaces:**
- Consumes: `PaintedTiles`, `buildTiles`, `LEVELS` (5b).
- Produces:
```ts
// src/workers/protocol.ts
export interface PaintTilesMsg { readonly type: 'paintTiles' }
export interface TilesPaintedMsg { readonly type: 'tilesPainted'; readonly levels: readonly Uint8Array[]; readonly ms: number }   // buffers transferred
export interface TilesFailedMsg { readonly type: 'tilesFailed'; readonly error: string }
export function parseFromTextures(m: unknown): TilesPaintedMsg | TilesFailedMsg | null;
// src/workers/textureHandler.ts
export function handleTextures(m: unknown, now: () => number): { msg: TilesPaintedMsg | TilesFailedMsg; transfer: ArrayBuffer[] };
// src/engine/textureClient.ts
export const TEXTURES_TIMEOUT_MS = 15_000;
export interface TextureWorkerLike { postMessage(m: unknown): void; terminate(): void; onmessage: ((e: { data: unknown }) => void) | null; onerror: ((e: unknown) => void) | null }
export function paintTilesInWorker(o?: { spawn?: () => TextureWorkerLike; timeoutMs?: number }): Promise<PaintedTiles & { readonly ms: number }>;
```

- [ ] **Step 1: Write `textureClient.test.ts`**, with a fake worker that records its calls.
```ts
test('Review Focus 1: a silent worker is given up at the time limit, ended once, and its late answer changes nothing', async () => {
  vi.useFakeTimers();
  const w = fakeWorker();
  const settled = vi.fn();
  const p = paintTilesInWorker({ spawn: () => w });
  p.then(settled, settled);
  await vi.advanceTimersByTimeAsync(TEXTURES_TIMEOUT_MS - 1);
  expect(settled).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);
  await expect(p).rejects.toThrow(/15 s/);
  expect(w.terminate).toHaveBeenCalledTimes(1);
  w.onmessage?.({ data: painted });
  expect(settled).toHaveBeenCalledTimes(1);
  expect(w.terminate).toHaveBeenCalledTimes(1);
  vi.useRealTimers();
});
```

And: a good answer resolves with `levels` and `ms`, ends the worker once and leaves no timer (`vi.getTimerCount()` is 0); `tilesFailed`, `onerror`, a malformed message and a `spawn` that throws each reject and leave no worker running. The handler: `handleTextures({ type: 'paintTiles' }, now)` gives six levels whose buffers are its `transfer` list; any other message gives `tilesFailed`.
- [ ] **Step 2: See it fail**, modules not found, **then write it.** Decisions left:
- `paintTilesInWorker` has one `finish` that clears the timer, sets both handlers to null and ends the worker; every way out goes through it.
- `engine` may import `textures` only as types: the client checks the message with `parseFromTextures`, which looks at the shape (six `Uint8Array`s, a finite `ms`); lengths are `createTileArray`'s to check, on the page.
- `protocol.ts` types the levels itself and imports nothing from `textures`.
- [ ] **Step 3: Pass.** `npm run typecheck`; `npx vitest run --project arch`; `npx vitest run --project unit test/unit/textureClient.test.ts`, then `shards`. `textureClient` joins `heavy-c` and the counts. After the commit, Select.
- [ ] **Step 4: Commit.** Subject: `feat(sp8a): a short-lived worker paints the tiles`

### Task 7b: The tile array: our own mips, the anisotropy, the estimate

**Files:**
- Create: `src/render/tileArray.ts`
- Modify: `src/render/textureArray.ts`, `src/render/renderer.ts`, `src/render/materials/{index,uniforms}.ts`
- Test: `test/unit/{flatColors,renderer,zeroAlloc}.test.ts`

**Interfaces:**
- Consumes: `PaintedTiles`, `flatTiles` (5b); `LAYER_COUNT`, `ANISOTROPY` (3).
- Produces:
```ts
// src/render/tileArray.ts
export interface TileArray { readonly texture: CompressedArrayTexture; readonly bytes: number; dispose(): void }
export function createTileArray(t: PaintedTiles): TileArray;               // RangeError when a level's length is wrong
export function uploadTiles(r: WebGLRenderer, a: TileArray): number;        // sends it, sets the anisotropy, returns the value read back
// src/render/materials: SharedUniforms.albedo is IUniform<DataArrayTexture | CompressedArrayTexture>; MaterialSystem gains
setAlbedo(t: DataArrayTexture | CompressedArrayTexture): void;
// src/render/renderer.ts, WorldRenderer
setTiles(t: PaintedTiles): void;                                            // before compile(); uploads, then disposes the flat array
readonly tileAnisotropy: number | null;                                     // uploadTiles' result; null before setTiles
// GpuEstimateParts.textureArray becomes the bytes of the tile array (tasks 16 and 17 add theirs), summed into textureBytes
readonly textures: () => number;
```

- **Upload path.** three gives a `DataArrayTexture` only its level 0. A `CompressedArrayTexture` with `format = RGBAFormat`, `type = UnsignedByteType` and `mipmaps = [{ data, width, height }, …]` sends all six (read back texel by texel, `trial/howto.md`). `colorSpace` sRGB, `magFilter` nearest, `minFilter` `LinearMipmapLinearFilter`, wrap repeat, `generateMipmaps` false, and **`needsUpdate = true`**: its constructor does not set it, and three sends nothing while `version` is 0. `createFlatColorArray()` returns `createTileArray(flatTiles()).texture`.
- **three ignores `anisotropy` when `magFilter` is nearest** (`WebGLTextures.js:695`). So `uploadTiles` calls `renderer.initTexture`, binds the array through `renderer.state`, calls `gl.texParameterf` with `min(ANISOTROPY, the card's maximum)` and returns `gl.getTexParameter`.

- [ ] **Step 1: Write the tests of the array.** In `flatColors.test.ts`: `createFlatColorArray()` has `mipmaps.length` 6 and `mipmaps[0].data` as in task 4; `format` RGBA, `colorSpace` sRGB, nearest up close, `LinearMipmapLinearFilter` from afar, wrap repeat, `generateMipmaps` false; `texture.version` is over 0; `createTileArray` with one level a byte short throws `RangeError`; `bytes` is `LAYER_COUNT × 5460`. In `renderer.test.ts`:
```ts
test('uploadTiles sets the anisotropy by hand, because three skips it under a nearest filter', …);
```

A fake renderer with `initTexture`, `properties.get`, `state.bindTexture`, `extensions.get`, `capabilities.getMaxAnisotropy` and a context that records `texParameterf` and gives the value back from `getTexParameter`: with a maximum of 16 the call is `(TEXTURE_2D_ARRAY, TEXTURE_MAX_ANISOTROPY_EXT, ANISOTROPY)`, after `initTexture` and the bind, and the result is `ANISOTROPY`; with a maximum of 2 both are 2; without the extension there is no call and the result is 1. From the source of `renderer.ts`: `tileAnisotropy` starts null and `setTiles` keeps what `uploadTiles` returns.

The estimate: in the `parts` of `renderer.test.ts:1065-1092` and `zeroAlloc.test.ts:1649` `textureArray` becomes `textures: () => 1234`, and `textureBytes` is 1234. The test of generated mips goes: nothing generates any now.
- [ ] **Step 2: See them fail, then write it.** Decisions left:
- `CompressedArrayTexture`'s type wants a compressed format: build it, then set `format` through a cast with a comment naming the trial's check.
- `setTiles` builds the new array first, uploads it, calls `materials.setAlbedo`, and only then disposes the old one, so an error leaves the flat array in use. `dispose` frees whichever is current. The estimate reads the current `bytes`.
- [ ] **Step 3: Pass.** `npm run typecheck`; `npx vitest run --project arch`; `H npx vitest run --project unit --maxWorkers=6 test/unit/{flatColors,renderer,zeroAlloc,materials,spikeBench}.test.ts`. After the commit, Select.
- [ ] **Step 4: Commit.** Subject: `feat(render): the tile array, with our own mips and its anisotropy`

### Task 7c: The page paints its tiles, and the way out when that fails

**Files:**
- Modify: `src/ui/world/worldPage.ts`, `src/ui/world/bench.ts` (`BenchFixed.load` and where the result copies it), `test/harness/browserMap.ts` (the spine's areas)
- Test: `test/unit/{worldPage,flight,bench}.test.ts`

**Interfaces:**
- Consumes: `paintTilesInWorker` (7a); `WorldRenderer.setTiles`, `.tileAnisotropy` (7b); `PaintedTiles` (5b).
- Produces:
```ts
// src/ui/world: WorldPageOptions.paintTiles, LoadStats.paintMs, and in bench.ts BenchFixed.load
readonly paintTiles?: () => Promise<PaintedTiles & { readonly ms?: number }>;   // default paintTilesInWorker
paintMs: number | null;                                                     // the worker's ms, in LoadStats and BenchFixed.load
readonly tileAnisotropy: number | null;                                     // BenchFixed.load
// src/ui/world/worldPage.ts
/** 'The block pictures could not be painted, so blocks show plain colours. Reload to try again.' */
export const TEXTURES_FAILED_NOTICE: string;
/** Never rejects, also when `paint` throws at once. */
export function settledTiles(paint: () => Promise<PaintedTiles & { readonly ms?: number }>): Promise<{ readonly tiles: PaintedTiles | null; readonly ms: number | null }>;
/** False when there are none or `setTiles` threw: the flat array stays. */
export function installTiles(world: Pick<WorldRenderer, 'setTiles'>, tiles: PaintedTiles | null): boolean;
```

No unit test mounts the world page (it needs a browser), so the failure path is tested through these two and the page's source.

- [ ] **Step 1: Write the page's tests** in `worldPage.test.ts`. `installTiles`: null gives false without a call; a `setTiles` that throws gives false; else true. `settledTiles`: a rejection and a synchronous throw both give `{ tiles: null, ms: null }`. From the page's source: in `mountWorldPage`, `settledTiles(` stands before `mountLoadingScreen(`; `installTiles(` stands after `createCoordinator(` and before `await world.compile()`; `TEXTURES_FAILED_NOTICE` is shown with `kind: 'warn'` beside `savedNotices`. The notice's text is the one above, word for word. In `bench.test.ts` (:309, :334) `load` gains `paintMs` and `tileAnisotropy`, last, and the result holds the values it was given.
- [ ] **Step 2: See them fail, then write it.** Decisions left:
- `const painting = settledTiles(opts.paintTiles ?? paintTilesInWorker);` near the top; before `compile()` `const painted = await painting;`, then the usual `if (state !== 'loading') return;`, `stats.paintMs = painted.ms` and `installTiles`; the `load:` object given to `bench.done` gets `paintMs` and `world.tileAnisotropy`. When false, the notice's text joins `savedNotices`, so it shows once notices exist. The flight, the benches and the panorama use the same code and show no notice.
- `LoadStats.paintMs` starts null; the typecheck names the fixtures that need it (`flight.test.ts`).
- `browserMap.ts`: the two worker files join the spine's areas, beside `task.worker.ts`.
- [ ] **Step 3: Pass.** `npm run typecheck`; `npx vitest run --project arch`; `H npx vitest run --project unit --maxWorkers=6 test/unit/{worldPage,flight,bench}.test.ts`. `select.ts` prints the whole suite because of `browserMap.ts`: do not run it.
- [ ] **Step 4: See it in the browser**, when the controller says the laptop is free: the smoke, as in task 6. Expected: green; the world opens in the stand-ins' plain colours without the notice. Then once more with a `throw` in the worker's `onmessage` (not committed): in the pictures the world still opens, in the same colours, with the notice. A smoke step that fails only because the notice covers it does not count.
- [ ] **Step 5: Commit.** Subject: `feat(sp8a): the world opens with painted tiles; plain colours and a notice if that fails`

### Task 8a: The gallery's model, and the colours by climate

The gallery (D §5) is a page at `/?textures` that runs the game's own painters and shows every block. This task makes what it shows, without a DOM; 8b makes the page.

**Files:**
- Create: `src/textures/climateColors.ts`, `src/ui/common/tilePixels.ts`, `src/ui/textures/galleryModel.ts`, `test/unit/gallery.test.ts` (`heavy-c`), `test/unit/climateColors.test.ts` (`heavy-a`)
- Modify: `.github/scripts/unitShards.mjs`, `test/unit/shards.test.ts`

**Interfaces:**
- Consumes: `paintTile`, `tileFingerprint` (`textures/paint.ts`); `turnTile` (`painters/core/sheet.ts`); `LINEAR_OF_BYTE`, `byteOfLinear` (`painters/core/palette.ts`); `cellHash`, `variantOf`, `turnsOf` (`core/placement.ts`); `TILE_INFO`, `mayTurn` (`textures/layers.ts`); `TILE_NAMES` (`core/tiles.ts`); `paletteGroups`, `PaletteGroup` (`ui/palette.ts`); `slotName` (`player/hotbar.ts`).
- Produces:
```ts
// src/textures/climateColors.ts
export type TintKind = 'grass' | 'foliage';
export interface ClimatePoint { readonly name: string; readonly t: number; readonly h: number; readonly grass: FlatColor; readonly foliage: FlatColor }
export const CLIMATE_POINTS: readonly ClimatePoint[];                       // D §2.2's eight, the meadow first
export function climateColor(kind: TintKind, t: number, h: number): [number, number, number];   // sRGB, not rounded
export function tintRatio(kind: TintKind, t: number, h: number): [number, number, number];      // linear, climate ÷ meadow
// src/ui/textures/galleryModel.ts, no DOM
export interface GalleryFace { readonly label: string; readonly tile: TileName }                    // equal faces joined: 'Sides', 'Top', …
export interface GalleryBlock { readonly key: string; readonly title: string; readonly group: PaletteGroup; readonly tint: TintKind | null; readonly faces: readonly GalleryFace[] }
export function galleryBlocks(): readonly GalleryBlock[];
export function galleryFocus(q: URLSearchParams): string | null;    // ?textures=stone; null for none or an unknown name
export function wallPixels(t: TileName, w: number, h: number, climate: ClimatePoint | null): Uint8ClampedArray;  // block (x, y, 0)
export function changedTiles(lock: { readonly tiles?: Readonly<Record<string, string>> }): TileName[];
// src/ui/common/tilePixels.ts
export function tilePixels(t: TileName, rgba: Uint8Array, climate: ClimatePoint | null): Uint8ClampedArray;   // mask resolved: opaque tiles leave with alpha 255
```

**Decisions**
- A point's weight is `1 / (d² × sqrt(d²))`, `d²` the squared distance in (T, H); under 1e-9 the point's own colour.
- `src/textures/climateColors.ts` is under the determinism rule: no `**` or `Math.pow`, imported values through a top-level alias. `tintRatio` rounds the climate colour to a byte and divides `LINEAR_OF_BYTE` values, as the map's texels will.
- `tilePixels`: weight 1 on a cutout tile, `(alpha − 128) / 127` on an opaque one, 0 when the tile's `tint` is `none`. Each channel is `byteOfLinear(min(1, linear × (1 + (ratio − 1) × weight)))`. `climate` null is the meadow, which changes nothing.
- `galleryBlocks()`: the blocks of `paletteGroups('')` (its items with a `type`), then `wall_torch`, which is not placeable and so is absent from the palette, in `torch`'s group right after it; then `lava`, group `fluids`, one face "Surface". Titles come from `slotName`.
- Faces come from the block's default state: six equal give "All faces"; four equal sides give "Sides"; up equal to down gives "Top and bottom", else "Top" and "Bottom". A tile that only another state shows (the lying log's) is added as "Lying".
- `wallPixels`: the picture's top row is the highest block (`y = h − 1 − row`); the turn is `mayTurn(t) ? turnsOf(hash) : 0`.

- [ ] **Step 1: the failing tests.** `test/unit/climateColors.test.ts`:
```ts
import { describe, expect, test } from 'vitest';
import { climateColor, CLIMATE_POINTS, tintRatio } from '../../src/textures/climateColors';

describe('colours by climate (SP8a design §2.2)', () => {
  test('eight points, the meadow first, each exact', () => {
    expect(CLIMATE_POINTS).toHaveLength(8);
    expect(CLIMATE_POINTS[0]).toMatchObject({ t: 0, h: -0.4, grass: [95, 159, 53], foliage: [74, 126, 42] });
    for (const p of CLIMATE_POINTS) {
      expect(climateColor('grass', p.t, p.h), p.name).toEqual([...p.grass]);
      expect(climateColor('foliage', p.t, p.h), p.name).toEqual([...p.foliage]);
    }
  });
  test('between points: inverse distance, power 3', () => {
    const [t, h] = [0.3, 0.1];
    const w = CLIMATE_POINTS.map((p) => Math.hypot(t - p.t, h - p.h) ** -3);
    const sum = w.reduce((a, b) => a + b, 0);
    climateColor('grass', t, h).forEach((v, c) =>
      expect(v).toBeCloseTo(CLIMATE_POINTS.reduce((a, p, i) => a + p.grass[c]! * w[i]!, 0) / sum, 9));
  });
  test('the ratio is linear, and 1 in the meadow', () => {
    expect(tintRatio('grass', 0, -0.4)).toEqual([1, 1, 1]);
    expect(tintRatio('foliage', 0, -0.4)).toEqual([1, 1, 1]);
    expect(tintRatio('grass', 0.4, -0.4)[0]).toBeCloseTo(3.07, 2);   // savanna: 160 over 95, in linear light
  });
});
```

`test/unit/gallery.test.ts`:

```ts
describe('the gallery\'s model', () => {
  test('every block type but air is there once, then lava', () => {
    const keys = galleryBlocks().map((b) => b.key);
    expect([...keys].sort()).toEqual([...REGISTRY.TYPE_NAMES.filter((n) => n !== 'air'), 'lava'].sort());
    expect(keys.at(-1)).toBe('lava');
    expect(keys[keys.indexOf('torch') + 1]).toBe('wall_torch');
  });
  test('every tile but missing is on some block', () => {
    const shown = new Set(galleryBlocks().flatMap((b) => b.faces.map((f) => f.tile)));
    expect(TILE_NAMES.filter((t) => t !== 'missing' && !shown.has(t))).toEqual([]);
  });
  test('equal faces are joined', () => {
    const faces = (key: string) => galleryBlocks().find((b) => b.key === key)!.faces.map((f) => [f.label, f.tile]);
    expect(faces('stone')).toEqual([['All faces', 'stone']]);
    expect(faces('grass_block')).toEqual([['Sides', 'grass_side'], ['Top', 'grass_top'], ['Bottom', 'dirt']]);
    expect(faces('oak_log')).toEqual([['Sides', 'oak_log'], ['Top and bottom', 'oak_log_end'], ['Lying', 'oak_log_turned']]);
  });
  test('the focus is a known key or null', () => {
    const f = (q: string) => galleryFocus(new URLSearchParams(q));
    expect([f('textures=stone'), f('textures'), f('textures=nope')]).toEqual(['stone', null, null]);
  });
  test('the wall takes variants and turns from core/placement, the highest row on top', () => {
    for (const t of ['stone', 'oak_planks'] as const) {
      const wall = wallPixels(t, 3, 3, null);
      for (const [x, y] of [[0, 0], [2, 1], [1, 2]] as const) {
        const h = cellHash(x, y, 0);
        const own = tilePixels(t, turnTile(paintTile(t)[variantOf(h, TILE_INFO[t].variants)]!, mayTurn(t) ? turnsOf(h) : 0), null);
        const got = new Uint8ClampedArray(own.length);
        for (let row = 0; row < 32; row++) {
          const from = 4 * (((2 - y) * 32 + row) * 96 + x * 32);
          got.set(wall.subarray(from, from + 128), row * 128);
        }
        expect(got, `${t} ${x},${y}`).toEqual(own);
      }
    }
  });
  test('changedTiles names what differs from the lock', () => {
    const tiles = Object.fromEntries(TILE_NAMES.map((t) => [t, tileFingerprint(t)]));
    expect(changedTiles({ tiles })).toEqual([]);
    expect(changedTiles({ tiles: { ...tiles, dirt: '0'.repeat(16) } })).toEqual(['dirt']);
  });
});

describe('tilePixels', () => {
  const px = (r: number, g: number, b: number, a: number): Uint8Array => Uint8Array.from([r, g, b, a]);
  const savanna = CLIMATE_POINTS.find((p) => p.t === 0.4 && p.h === -0.4)!;
  test('a masked pixel takes the climate, an unmasked one keeps its colour, both leave opaque', () => {
    expect([...tilePixels('grass_side', px(95, 159, 53, 255), savanna)]).toEqual([160, 151, 70, 255]);
    expect([...tilePixels('grass_side', px(122, 88, 58, 128), savanna)]).toEqual([122, 88, 58, 255]);
    expect([...tilePixels('grass_side', px(95, 159, 53, 255), null)]).toEqual([95, 159, 53, 255]);
  });
  test('a cutout tile keeps its holes', () => expect(tilePixels('glass', px(180, 216, 221, 0), null)[3]).toBe(0));
});
```
- [ ] **Step 2: see them fail.** `npx vitest run --project unit test/unit/climateColors.test.ts` → "Failed to resolve import". The same for `gallery.test.ts`.
- [ ] **Step 3: write the three modules.**
- [ ] **Step 4: verify.** `npm run typecheck`; `npx vitest run --project arch`; `npx vitest run --project unit test/unit/gallery.test.ts`, then `climateColors`, then `shards` → all pass.
- [ ] **Step 5: commit** `feat(ui): the gallery's model, and the colours of each climate (SP8a §5)`.

### Task 8b: The gallery's page and its links

**Files:**
- Create: `src/ui/textures/galleryPage.ts`, `src/ui/textures/gallery.css`
- Modify: `src/main.ts` (the route ternary after `query.has('map')`, and the header comment's route list), `src/ui/worldsMenu.ts` (`links`, by `start-selftest`; its header comment), `src/ui/palette.ts` (after the name line under the grid), `src/ui/help.ts` (last in its links `nav`), `test/tools/uiSmoke.ts` (`START_BUTTONS`, `SMOKE_STEPS`, `runSmoke`, header comment), `test/harness/browserMap.ts` (`NO_BROWSER_ROW`)
- Test: `test/unit/gallery.test.ts` (the page), `test/unit/worldsMenu.test.ts` ("the three buttons and the two links"), `test/unit/uiSmoke.test.ts` ("the menu's five ids", now six; the `SMOKE_STEPS` list), `test/unit/palette.test.ts`, `test/unit/help.test.ts`, `test/unit/fixtures/domShim.ts` (a canvas)

**Interfaces:**
- Consumes: 8a's `CLIMATE_POINTS`, `galleryBlocks()`, `galleryFocus(q)`, `wallPixels(t, w, h, climate)`, `changedTiles(lock)`, `tilePixels(t, rgba, climate)`; `paintTile` (`textures/paint.ts`); `mipLevels` (`painters/core/mips.ts`); `test/textures.lock.json` (the import exception is task 3's).
- Produces: `mountGalleryPage(root: HTMLElement, q: URLSearchParams): { dispose(): void }` in `galleryPage.ts`; the smoke step `textures`.

**Decisions**
- **The route** is `query.has('textures')` in `main.ts`, beside `map`. Three links, all to `?textures`: `start-textures` ("Textures", after Selftest, also in `START_BUTTONS`), `palette-textures` and `help-textures` (`target="_blank"`, `rel="noopener"`). The page paints for itself: no worker, WebGL or shared memory.
- The page: a toolbar (`#gallery-climate`, a select with the eight points, meadow first; `#gallery-status`), then one `section` per block, id `gallery-<key>`, under its group's heading. Each has its faces at 8 ×, its variants at 3 ×, a 5 × 5 wall at 2 ×, and the six levels side by side at one size. CSS sets `image-rendering: pixelated`. Only tinted blocks redraw when the climate changes.
- **On a phone** (D §5): rows of pictures wrap, every picture has `max-width: 100%`, and the page never scrolls sideways at 360 px.
- One tile is painted per idle step (`requestIdleCallback`, else `setTimeout`), by `paintTile`. At the end `#gallery-status` gets `data-state="done"` and one of two texts: `All tiles match the record` or `Differ from the record: dirt, stone`. A second line gives the painting time and the three slowest tiles; task 14 reads it. A painter that throws shows its message in its section, and the rest go on.
- `?textures=<key>` scrolls to that block. All text goes through `textContent`. `dispose()` cancels the pending step.

- [ ] **Step 1: the failing tests.** A third `describe` in `gallery.test.ts`, on `installDom()` with fake timers: mounting makes one section per block and paints nothing before the first step; after all steps `#gallery-status` has `data-state` `done`, and its text is `All tiles match the record`; choosing the savanna redraws `gallery-grass_block` and not `gallery-stone` (count the shim's `putImageData` calls); after `dispose()` no timer is left (`vi.getTimerCount()` is 0).

  In the changed tests: `worldsMenu.test.ts` expects `['Textures', '?textures']` on `start-textures`; `START_BUTTONS` has six ids ending in `'start-textures'`; `SMOKE_STEPS` has `'textures'` right after `'selftest'`; `palette-textures` and `help-textures` are links with `href` `?textures`, `target` `_blank`, `rel` `noopener`, and the palette's name line still comes right after the grid.
- [ ] **Step 2: see them fail**, on `galleryPage` and on the missing links.
- [ ] **Step 3: write the page, the route and the links.** In the shim, `FakeElement` gets `width`, `height` and `getContext('2d')`, whose `putImageData` and `drawImage` are counted; `ImageData` is stubbed by `installDom`. `NO_BROWSER_ROW` gains `galleryPage.ts`, `galleryModel.ts`, `gallery.css` and `ui/common/tilePixels.ts`, with the comment "the gallery (`?textures`): a page only the smoke opens"; without them `impactMap.test.ts` names each as an unnamed bundle file. `climateColors.ts` does not go there: the renderer uses it from task 17.
- [ ] **Step 4: the smoke step** `textures: ?textures`, after `selftest`: open the page, wait for `#gallery-status[data-state="done"]` (60 s), check its text is `All tiles match the record` and that no page error came. Then at 360 × 740 (`Emulation.setDeviceMetricsOverride`, put back as `density narrow` does) `document.documentElement.scrollWidth` is at most 360. With `--shots` it also saves `gallery.png`, the whole page (`captureBeyondViewport: true`), and `gallery-phone.png`.
- [ ] **Step 5: verify.** `npm run typecheck`; `npx vitest run --project arch`; then H `npx vitest run --project unit test/unit/{gallery,worldsMenu,uiSmoke,palette,help}.test.ts --maxWorkers=6` → all pass. Then H `npm run build` → ends with no error, and `galleryPage` is a chunk of its own. `select.ts` prints the whole suite because of `browserMap.ts`: do not run it.
- [ ] **Step 6: commit** `feat(ui): the texture gallery (SP8a §5)`.

### Task 9a: Painters, the hill: dirt, stone, grass

Four tiles: what the player sees most.

**Files:**
- Modify: `src/textures/painters/hill.ts`, `test/textures.lock.json` (by its command), `test/unit/painters.test.ts` (one `describe`)

**Interfaces:**
- Consumes: the tools and rules of the header's "Painting a tile"; `detSin`, `detCos` (`core/detMath`).
- Produces: four painters in `HILL: Readonly<Record<HillTile, Painter>>`, the other five still `standIn`; and for task 12a: `dirtGround(s: Sheet): void`, `dirtRamp(): Ramp` (dirt's ramp after `settle`).

**What the sketches show.** Read, do not copy: `.superpowers/sp8a/styles/styles/natural.mjs` (dirt, stone, grass top) and `styles/mezcla-lib.mjs` (grass side).

| Tile | The sentence above its painter | What gives it its look |
|---|---|---|
| `grass_top` (turns, tint) | Grass from above: tufts of blades that open round their root, with shade between them, over an even sward. | Sward: noise 6 × 6 over −0.1 gives tone 3, else 2. Tufts at `sites` gap 6.6, band 3.8: 5 or 6 blades opening over 3.6-5.2 rad, reach 3.8 (45 % small: 2.4) plus 0-1.6; root tone 0, tone 1 within 3 px, then 1 → 3 → 4 along the blade. Variant 1 has one clover, variants 0 and 2 one dry straw. Greens [72,124,46], [82,140,50], [95,159,53], [106,172,58], [122,188,66], straw [138,164,66] |
| `dirt` (turns) | Earth: soft crumbs of a few sizes, a few small stones and a rootlet. | Noise 5 × 5 + 0.8 × noise 11 × 11, cut at −0.45 and 0.5 into tones 2, 3, 4. `sites` gap 4.6, band 3: 13 % stones in their own shade, up to 60 % crumbs of 3-6 px with a broken dark foot, up to 85 % pits. One rootlet, 6.5 px. Nine colours [78,53,34], [96,67,43], [111,79,51], [122,88,58], [133,98,66], [146,110,76]; stones [124,110,95], [150,134,114]; rootlet [168,136,98] |
| `grass_side` (edges x, 16 colours, tint) | The same earth cut upright, with the meadow's blades hanging over it. | `dirtGround` of the same variant; a solid band of 3-4 px, then tufts every 3.5 px (those over the left and right edges shared), 4 or 5 blades each, `(5 + 6.5 × size) × (1 − 0.6 × spread)` + 0-2 px long: the deep fringe the user chose. Two pixels of shade under the blades, on the dirt. Greens [69,115,38], [77,128,43], [84,141,47], [90,150,50], [95,158,53] |
| `stone` (turns) | Bare rock: broad mineral patches of nearly the same grey, a few grains, and a short crack, a pale thread or a pit. | Noise 4 × 4 + 0.55 × noise 9 × 9, cut at −0.5 and 0.3. Grains at gap 5.2, band 3.5. One feature per variant, inside the tile: 0 a crack of 15 px in four runs with one twig, 1 a pale thread of 12 px broken in the middle, 2 a pit. Seven greys [88,86,82] … [158,153,142] |

**`grass_side` is not settled:** it uses `dirtRamp()` and the five greens above, so its earth is the dirt block's own, and its mean falls near 106, 109, 54.

**The sketch's fault to fix.** Variants 0 and 2 of its `grass_top` have 5 pixels without tint, the dry straw, which would stay meadow-coloured in every biome. The straw is a tinted pixel like the others: `grass_top` has alpha 255 everywhere.

- [ ] **Step 1: the failing tests**, added to `test/unit/painters.test.ts`:
```ts
describe('the hill: earth and grass (SP8a task 9a)', () => {
  const alphas = (t: TileName) => paintTile(t).map((p) => p.filter((_, i) => i % 4 === 3));
  test('every tile is painted', () =>
    expect((['dirt', 'stone', 'grass_top', 'grass_side'] as const).filter(isStandIn)).toEqual([]));
  test('the whole grass top takes the tint', () => {
    for (const [v, a] of alphas('grass_top').entries()) expect(a.filter((x) => x !== 255).length, `variant ${v}`).toBe(0);
  });
  test('the grass side: tinted at the top, earth at the foot, the fringe deep and uneven', () => {
    for (const [v, a] of alphas('grass_side').entries()) {
      expect(new Set(a), `variant ${v}`).toEqual(new Set([128, 255]));
      expect(a.subarray(0, 3 * 32).every((x) => x === 255), `variant ${v}: rows 0-2`).toBe(true);
      expect(a.subarray(24 * 32).every((x) => x === 128), `variant ${v}: rows 24-31`).toBe(true);
      const depth = Array.from({ length: 32 }, (_, x) => Array.from({ length: 32 }, (_, y) => a[y * 32 + x]!).lastIndexOf(255) + 1);
      expect(Math.max(...depth) - Math.min(...depth), `variant ${v}`).toBeGreaterThanOrEqual(5);
    }
  });
  test('its earth is the dirt block\'s own', () => {
    const colours = (p: Uint8Array, a: number) => new Set(Array.from({ length: 1024 }, (_, i) => i)
      .filter((i) => p[4 * i + 3] === a).map((i) => p.subarray(4 * i, 4 * i + 3).join()));
    const dirt = new Set(paintTile('dirt').flatMap((p) => [...colours(p, 128)]));
    for (const p of paintTile('grass_side')) for (const c of colours(p, 128)) expect(dirt.has(c), c).toBe(true);
  });
});
```
- [ ] **Steps 2 to 6** (header, "Painting a tile"), in the order dirt, stone, grass top, grass side: see it fail, paint, look, record (four tiles), commit. Subject: `feat(textures): dirt, stone and grass are painted (SP8a §2)`

### Task 9b: Painters, the hill: sands, gravel, snow

**Files:**
- Modify: `src/textures/painters/hill.ts`, `test/textures.lock.json` (by its command), `test/unit/painters.test.ts` (one `describe`)

**Interfaces:**
- Consumes: the tools and rules of the header's "Painting a tile"; `detSin`, `detCos`.
- Produces: the last five painters of `HILL`; and for task 12a: `sandPainter(ramp: Ramp, o?: { lean?: number; specks?: number }): Painter`, `sandstonePainter(ramp: Ramp, beds?: readonly number[]): Painter`. The two optional arguments let red sand and red sandstone differ from the yellow ones in more than colour.

**What the sketches show.** Read, do not copy: `.superpowers/sp8a/styles/styles/natural.mjs` (sand, sandstone, snow) and `styles/mezcla-lib.mjs` (gravel).

| Tile | The sentence above its painter | What gives it its look |
|---|---|---|
| `gravel` (turns) | River gravel: small pebbles of many colours heaped on each other, wet and violet in the gaps. | 54 pebbles laid one over the other, each at the least covered of a few seeded places; radius 2.7-5 for the first 30, 2.7-4.2 after; stretch 1.05-1.4. Three colour families of three tones, pulled 0.7 of the way to the mean; a violet gap tone. One flank shaded beyond 0.68 of the radius, a bright lip on half of them |
| `snow_block` (turns) | Settled snow: almost flat, with shallow blue hollows and single glints. | Noise 4 × 4 + 0.5 × noise 8 × 8, cut at −0.75, −0.35, 0.45. Hollows at gap 7, band 4. Five colours [222,233,247] … [255,255,255]. The calmest tile: its variants still differ by 1 of 255 on average |
| `sand` | Dry sand: fine grain and low wind ripples that break off and start again. | Four ripples a tile (period 8 rows), swaying 3.4 px on noise 3 × 2, shown only where noise 4 × 5 is over −0.25: crest under phase 0.2, trough over 0.8. Grain: 9 % one tone down, 9 % up. Seven specks. Six colours [186,168,120] … [236,227,187]. `lean` tilts the ripples in px per tile (whole numbers, so they still meet) |
| `sandstone` | Old dunes turned to rock: level beds of uneven thickness, one of them with slanted bedding, and small pits. | Beds begin at rows 0, 5, 7, 14, 16, 21, 27, 29, dipping 1.3 px on noise 3 × 1 shared at left and right; the thickest bed holds the slanted lines, period 8; broken dark joints; a rusty lens at another height in variants 0 and 2; four pits. Seven colours |
| `sandstone_top` | One bed of that rock seen from above, worn smooth. | No sketch. Sandstone's ramp and grain, no beds or lines: broad patches from noise 4 × 4 and a few pits |

- [ ] **Step 1: the failing test**, added to `test/unit/painters.test.ts`:
```ts
describe('the hill: sands, gravel, snow (SP8a task 9b)', () => {
  test('every tile is painted', () =>
    expect(TILE_NAMES.filter((t) => TILE_INFO[t].family === 'hill' && isStandIn(t))).toEqual([]));
});
```
- [ ] **Steps 2 to 6** (header, "Painting a tile"), in the table's order: see it fail, paint, look, record (five tiles), commit. Subject: `feat(textures): sand, sandstone, gravel and snow are painted (SP8a §2)`

### Task 10: Painters, the caves. Battery

**Files:**
- Modify: `src/textures/painters/cave.ts`, `test/textures.lock.json` (by its command), `test/unit/painters.test.ts` (one `describe`)

**Interfaces:**
- Consumes: the tools and rules of the header's "Painting a tile", `nearestTwo` among them; `detSin`, `detCos`.
- Produces: `CAVE: Readonly<Record<CaveTile, Painter>>`.

**What the sketches show.** Read, do not copy: `.superpowers/sp8a/styles/styles/painted.mjs` (deepslate, moss, abyss stone, veined) and `galeria/resto/cueva.mjs` (cracked stone, shale, ash). These are painted with strokes, not with noise.

| Tile | The sentence above its painter | What gives it its look |
|---|---|---|
| `deepslate` | Deep slate: leaves of rock pressed on a slant, ink blue between them, a dry warm edge here and there. | 52 overlapping flakes, direction −0.52 rad ± 0.22, 9-18 px long, 2.4-4.4 wide; dark lower flank, a pale edge broken in runs; 22 % of a warm family. Eight colours |
| `moss_block` (turns) | Moss cushions: round pads crowding each other, teal in the clefts, lemon at the growing tips. | 26 cushions, radius 4.2-8 for the first 12, 4.2-6 after; each a dome in four steps (0.86, 0.6, 0.3, 0.02 of its height) broken into dabs of 6-8 lobes that point outwards; dark rim beyond 0.93. Seven colours [34,62,58] … [152,174,84] |
| `abyss_stone` (turns) | Rock black as soot, split into big slabs, long smoky strokes all one way in each slab; hairline splits, a cold pale lip here and there. | Five straight-sided cells; 12 strokes a slab, 8-17 px long, 1.8-4.2 wide, 12 % rust; a split where the two nearest cells are under 0.9 px apart; a lip on every second slab. Variant 1 has one crack of 10-16 px. Eight colours [13,9,22] … [96,92,114] |
| `abyss_stone_veined` (turns) | The same rock with a vein of violet mineral that swells and thins. | Abyss stone's ground and four violets [56,41,82], [80,57,116], [112,80,158], [156,122,204]: 12 colours, the limit. Every side has the vein's stub at its middle (15.5), thin and dim within 2 px of the edge, so it joins after any turn. Between the stubs each variant has its own road: 0 west to east with ribs, 1 west to east with one rib, 2 west to south and north to east. Unused stubs fade out within 5 px |
| `cracked_abyss_stone` (turns) | The abyss's rock after a quake: the same slabs, warmer and duller, split by black jagged cracks that fork, open and close. | Three forks from near the centre, 2.1 rad apart, 9-15 px long, the first two 2 px wide for 60 % of the way and with one branch; all end 2 px from the edge. The worn lip runs along one side of each crack. Eight colours |
| `abyss_shale` | Mud pressed into thin level leaves that split off at the edge; olive and ochre, ink between the leaves. | 58 flakes, 10-22 px long, 1.8-3.6 wide, slope at most 0.21. Eight colours |
| `abyss_shale_top` (turns) | The flat face of one of those leaves, with the outlines of the next ones under it. | No sketch. Shale's ramp; 5 or 6 broad plates one tone apart, thin broken ink outlines, a few ochre flecks |
| `abyss_ash` (turns) | Cold powder lying in soft drifts, almost without contrast, with a few cinders and paler flakes sunk in it. | 40 strokes, 7-15 px long, 2.6-5.2 wide, neighbours one tone apart; 15 marks: cinders, pale flakes, specks of 2 px. Seven colours |

The slabs come from `nearestTwo`. The four abyss rocks stay darker than deepslate: the user confirmed "very dark stone".

- [ ] **Step 1: the failing tests**, added to `test/unit/painters.test.ts`:
```ts
describe('the caves (SP8a task 10)', () => {
  test('every tile is painted', () =>
    expect(TILE_NAMES.filter((t) => TILE_INFO[t].family === 'cave' && isStandIn(t))).toEqual([]));
  test('the abyss rocks stay darker than deepslate', () => {
    const top = (t: TileName) => Math.max(...paintTile(t).flatMap((p) => [...meanOf(p, false)]));
    for (const t of ['abyss_stone', 'abyss_stone_veined', 'cracked_abyss_stone', 'abyss_shale', 'abyss_shale_top'] as const) {
      expect(top(t), t).toBeLessThan(top('deepslate') - 4);
    }
  });
  test('the vein meets every side at its middle, in every variant', () => {
    const violet = (p: Uint8Array, x: number, y: number) => { const i = 4 * (32 * y + x); return p[i + 2]! - p[i + 1]!; };
    for (const [v, p] of paintTile('abyss_stone_veined').entries()) {
      for (const [name, at] of [['west', [0, 1]], ['east', [31, 1]], ['north', [1, 0]], ['south', [1, 31]]] as const) {
        const side = (k: number) => (name === 'west' || name === 'east' ? violet(p, at[0], k) : violet(p, k, at[1]));
        const middle = Math.max(side(15), side(16));
        const rest = [4, 8, 24, 28].map(side);
        expect(middle, `variant ${v}, ${name}`).toBeGreaterThan(Math.max(...rest));
      }
    }
  });
});
```
- [ ] **Steps 2 to 6** (header, "Painting a tile"), in the order deepslate, shale and its top, abyss stone, veined, cracked, ash, moss: see it fail, paint, look, record (eight tiles), commit. The three abyss stones share one private ground function. Look at the abyss tiles once more with every channel × 3, since they are almost black. Subject: `feat(textures): the caves are painted: deepslate, moss and the abyss (SP8a §2)`
- [ ] **Step 7 (controller): the battery** (header), on `sp8a/textures` once tasks 6, 9b, 10 and 11b are merged.

### Task 11a: Painters, the built blocks: wood, cobblestone, bricks

**Files:**
- Modify: `src/textures/painters/built.ts`, `test/textures.lock.json` (by its command), `test/unit/painters.test.ts` (one `describe`)

**Interfaces:**
- Consumes: the tools and rules of the header's "Painting a tile", `nearestTwo` and `turnTile` among them; `detSin`, `detCos`.
- Produces: six painters in `BUILT: Readonly<Record<BuiltTile, Painter>>`, the other five still `standIn`.

**What the sketches show.** Read, do not copy: `.superpowers/sp8a/styles/styles/painted.mjs` (cobblestone), `styles/styles/natural.mjs` (log, log end, bricks) and `styles/mezcla-lib.mjs` (planks). The log end's squarish rings use a sixth power: compare `x²·x²·x² + y²·y²·y²` with the ring's own sixth power, both by multiplying.

| Tile | The sentence above its painter | What gives it its look |
|---|---|---|
| `cobblestone` (turns) | Field stones laid by hand: a few big rounded stones, each its own colour, sunk in dark damp joints. | Nine cells of uneven size (0.8-1.25) and stretch (0.95-1.3); a joint of 1.1 px, the face from 2.5 px; nine strokes a stone, all one way, 1.8-3 px wide; three colour families: cool, plum, green-grey. 11 colours |
| `oak_planks` | Three planed boards of uneven width, a lit upper edge, a dark groove, plane strokes and long thin fibres. | Boards at rows 5, 17 and 26, 12, 9 and 11 high (the last wraps), base tones 5.4, 6.7 and 4.4 of ten; groove in the last row, lit first row; strokes of ± 1.3 tones and fibres of 13-23 px, half of them slipping one row. One butt joint with pegs in variants 0 (board 0, column 21) and 2 (board 1, column 9). Colours [88,63,35] … [200,169,113] |
| `oak_log` | Oak bark: long plates split by deep furrows that part and join. | Upright cells at gap 4.1, band 2.2, six times longer than wide; furrow under 0.35 of the gap, its flank under 0.75; four short cross cracks; lichen in variants 0 and 2. Seven colours |
| `oak_log_turned` | The same bark, lying. | `turnTile(oak_log's variant, 1)`, nothing painted again |
| `oak_log_end` | Sawn oak: uneven rings round a heart that is off centre, drying cracks and a rim of bark. | Bark outside 14.7, dark line to 13.6; heart up to 2.5 px off centre; rings 2.3 px apart; three cracks, one from the heart, two from the rim. Eight colours |
| `bricks` | Hand-made bricks, a long one and a short one by turns; the short ones took more fire. | Courses of 8 rows, bricks 7 high, 19 and 11 wide with a joint of 1; the rows start at columns 6 and 22; 45 % of the corners worn; one darker brick in variants 0 and 1. Ten colours |

`oak_log_turned` takes the settled log. **Originality:** board widths, joints, brick courses and stones follow this table and the sentences, never the memory of another game.

- [ ] **Step 1: the failing tests**, added to `test/unit/painters.test.ts`:
```ts
describe('the built blocks: wood and stone (SP8a task 11a)', () => {
  test('every tile is painted', () =>
    expect((['oak_planks', 'oak_log', 'oak_log_turned', 'oak_log_end', 'cobblestone', 'bricks'] as const).filter(isStandIn)).toEqual([]));
  test('the lying bark is the bark, turned', () =>
    expect(paintTile('oak_log_turned')).toEqual(paintTile('oak_log').map((p) => turnTile(p, 1))));
});
```
- [ ] **Steps 2 to 6** (header, "Painting a tile"), in the table's order: see it fail, paint, look, record (six tiles), commit. Planks and bricks must run on across blocks. Subject: `feat(textures): wood, cobblestone and bricks are painted (SP8a §2)`

### Task 11b: Painters, the built blocks: glass, ladder, torches

Five cutout tiles that follow the boxes the blocks are drawn with.

**Files:**
- Modify: `src/textures/painters/built.ts`, `test/textures.lock.json` (by its command), `test/unit/painters.test.ts` (one `describe`)

**Interfaces:**
- Consumes: the tools and rules of the header's "Painting a tile"; the boxes of `src/world/blocks/provisionalBoxes.ts` (read them).
- Produces: the last five painters of `BUILT`.

**What the sketches show.** Read, do not copy: `.superpowers/sp8a/galeria/resto/recortes.mjs`. The shader samples by position, so these tiles follow the boxes, and leave the sketches where the header's "Where the plan leaves the design or an approved sketch" says, and nowhere else.

| Tile | The sentence above its painter | What gives it its look |
|---|---|---|
| `glass` (cutout) | A pane in a thin bevel, with one or two short slanted glints. | The outer pixel ring is one middle tone [180,216,221] all round, so panes join without a step. The bevel is the second ring, broken: lit [214,238,240] above and left, low [136,181,191] below and right. Glints [226,244,245], other ones in each variant. Bevel and glints together take at most 80 px; the rest is clear |
| `ladder` (cutout, one variant, edges y) | Two hewn rails and four round rungs that pass over them, each tied with a turn of cord. | Rungs at rows 2, 10, 18, 26, 3 px high, lit above and dark below. Seven colours. The rails stand at columns 5-8 and 23-26, as in the sketch; the rungs run from column 4 to 27, so the plate's narrow sides stay clear |
| `torch` (cutout, one variant, edges none) | A split stick, a rag soaked in pitch tied round its head, and the glow that eats it. | **Not the sketch's leaning flame, whose clear pixels the box would show.** Columns 12-19, rows 12-31 all opaque: rows 12-17 glow from pale yellow to orange in uneven tongues, rows 18-21 charred rag with a slanted cord, rows 22-31 split wood with one pale and one dark fibre |
| `wall_torch` (as torch) | The same torch, held by the wall. | Three equal sticks in columns 0-7, 12-19 and 24-31, rows 4-23, each `torch`'s column band moved |
| `torch_top` (cutout, one variant, edges none) | The burning head seen from above. | Nine equal squares of 8 px where both axes are in those three bands: a pale heart, an orange rim |

Which of the wall torch's three sticks shows depends on its facing. **Originality:** the torch's pixels follow this table and the sentence, never the memory of another game.

- [ ] **Step 1: the failing tests**, added to `test/unit/painters.test.ts`:
```ts
describe('the built blocks: glass, ladder, torches (SP8a task 11b)', () => {
  const solid = (t: TileName, v = 0) => (x: number, y: number) => paintTile(t)[v]![4 * (32 * y + x) + 3] === 255;
  const all = (fn: (x: number, y: number) => void) => { for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) fn(x, y); };
  const band = (k: number) => k < 8 || (k >= 12 && k < 20) || k >= 24;
  test('every tile is painted', () =>
    expect(TILE_NAMES.filter((t) => TILE_INFO[t].family === 'built' && isStandIn(t))).toEqual([]));
  test('the torches fill their boxes and nothing else', () => {
    const [torch, wall, top] = [solid('torch'), solid('wall_torch'), solid('torch_top')];
    all((x, y) => {
      expect(torch(x, y), `torch ${x},${y}`).toBe(x >= 12 && x < 20 && y >= 12);
      expect(wall(x, y), `wall_torch ${x},${y}`).toBe(band(x) && y >= 4 && y < 24);
      expect(top(x, y), `torch_top ${x},${y}`).toBe(band(x) && band(y));
    });
  });
  test('the wall torch is the same stick three times', () => {
    const p = paintTile('wall_torch')[0]!;
    const stick = (x0: number) => Array.from({ length: 32 }, (_, y) => [...p.subarray(4 * (32 * y + x0), 4 * (32 * y + x0 + 8))]);
    expect(stick(12)).toEqual(stick(0));
    expect(stick(24)).toEqual(stick(0));
  });
  test('the ladder: two unbroken rails where the sketch has them, nothing at the sides', () => {
    const s = solid('ladder');
    for (let y = 0; y < 32; y++) {
      for (const x of [5, 6, 7, 8, 23, 24, 25, 26]) expect(s(x, y), `${x},${y}`).toBe(true);
      for (const x of [0, 1, 2, 3, 28, 29, 30, 31]) expect(s(x, y), `${x},${y}`).toBe(false);
    }
    expect([s(16, 7), s(4, 11), s(27, 11)]).toEqual([false, true, true]);
  });
  test('glass: a closed frame of one tone, at least 80 % clear', () => {
    for (let v = 0; v < 3; v++) {
      const s = solid('glass', v);
      let clear = 0;
      const ring = new Set<string>();
      all((x, y) => {
        if (!s(x, y)) clear++;
        if (x % 31 === 0 || y % 31 === 0) ring.add(paintTile('glass')[v]!.subarray(4 * (32 * y + x), 4 * (32 * y + x) + 4).join());
      });
      expect(ring.size, `variant ${v}`).toBe(1);
      expect(clear / 1024, `variant ${v}`).toBeGreaterThanOrEqual(0.8);
    }
  });
});
```
- [ ] **Steps 2 to 6** (header, "Painting a tile"), in the table's order: see it fail, paint, look, record (five tiles), commit. Subject: `feat(textures): glass, ladder and torches are painted (SP8a §2)`

### Task 12a: Painters, the other earths and the red sands

Eight tiles, of which three come from task 9b's painters.

**Files:**
- Modify: `src/textures/painters/ground.ts`, `test/textures.lock.json` (by its command), `test/unit/painters.test.ts` (one `describe`)

**Interfaces:**
- Consumes: the tools and rules of the header's "Painting a tile"; from `painters/hill.ts` (tasks 9a, 9b): `dirtGround(s: Sheet): void`, `dirtRamp(): Ramp`, `sandPainter(ramp: Ramp, o?: { lean?: number; specks?: number }): Painter`, `sandstonePainter(ramp: Ramp, beds?: readonly number[]): Painter`; `detSin`, `detCos`.
- Produces: eight painters in `GROUND: Readonly<Record<GroundTile, Painter>>`; the other twelve entries stay `standIn`.

**What the sketches show.** Read, do not copy: `.superpowers/sp8a/galeria/resto/suelos.mjs`. They are lit from the upper left; on a tile that turns, choose the lit side per clod.

| Tile | The sentence above its painter | What gives it its look |
|---|---|---|
| `coarse_dirt` (turns) | Coarse earth: darker than dirt, broken into clods, with a few half-buried stones. | Clods at gap 6.3, band 3.6, radius 1.3-3.2, 36 % of them stones; seven pits. Nine colours |
| `podzol_top` (turns) | The forest floor: fallen needles lying across one another in loose bundles, and a dry leaf here and there. | Two layers of bundles (gaps 7 and 6.4): 2 or 3 needles, 6-10 px, fanning 0.6 rad. One leaf in variants 0 and 1. Seven colours [54,32,18] … [134,70,36] |
| `podzol_side` (edges x, 16 colours) | The dirt block's earth under a ragged edge of that litter. | `dirtGround`; litter down to `5.6 + 2.4 × noise + 1.6 × finer noise` rows, level needles and a few hanging ones; 2 px of shade. **Not settled:** `dirtRamp()` and the litter's settled ramp |
| `mud` (turns) | Wet mud: slow, rounded folds with flat shallow pools that hold a cold sheen. | Noise 5 × 5 + 0.35 × noise 9 × 9 drawn by its slope, cut at 0.2, −0.14, −0.3; a pool in variants 0 and 1. Seven colours |
| `clay` (turns) | Dense and smooth, wiped by a broad tool: long shallow swells, a few short nicks. | Two soft noises (3 × 5, 6 × 10), three nicks of 2-5 px. Six colours |
| `red_sand` | The sand's sister: short crescent ripples that lean, with dark iron grains. | `sandPainter([166,82,28] … [238,152,74], { lean: 8, specks: 12 })` |
| `red_sandstone`, `red_sandstone_top` | Red dunes turned to rock: beds of other thicknesses, one thick one with slanted lines. | `sandstonePainter(ramp, [0, 4, 6, 11, 20, 22, 28])`; the top as `sandstone_top` |

- [ ] **Step 1: the failing tests**, added to `test/unit/painters.test.ts`:
```ts
describe('the other earths (SP8a task 12a)', () => {
  test('every tile is painted', () => expect((['coarse_dirt', 'podzol_top', 'podzol_side', 'mud', 'clay', 'red_sand', 'red_sandstone', 'red_sandstone_top'] as const).filter(isStandIn)).toEqual([]));
  test('the podzol\'s side is litter over the dirt block\'s own earth', () => {
    const row = (p: Uint8Array, y: number) => Array.from({ length: 32 }, (_, x) => p.subarray(4 * (32 * y + x), 4 * (32 * y + x) + 3).join());
    const dirt = new Set(paintTile('dirt').flatMap((p) => Array.from({ length: 32 }, (_, y) => row(p, y)).flat()));
    for (const [v, p] of paintTile('podzol_side').entries()) {
      expect(row(p, 0).filter((c) => dirt.has(c)), `variant ${v}: litter above`).toEqual([]);
      for (let y = 20; y < 32; y++) expect(row(p, y).every((c) => dirt.has(c)), `variant ${v}, row ${y}`).toBe(true);
    }
  });
  test('red is not the yellow one in another colour', () => {
    const order = (t: TileName) => { const p = paintTile(t)[0]!; const m = meanOf(p, false)[0]; return Array.from({ length: 1024 }, (_, i) => p[4 * i]! > m); };
    for (const [a, b] of [['sand', 'red_sand'], ['sandstone', 'red_sandstone']] as const) {
      const [p, q] = [order(a), order(b)];
      expect(p.filter((x, i) => x !== q[i]).length, b).toBeGreaterThan(200);
    }
  });
});
```
- [ ] **Steps 2 to 6** (header, "Painting a tile"), in the table's order: see it fail, paint, look, record (eight tiles), commit. Subject: `feat(textures): the other earths and the red sands are painted (SP8a §2)`

### Task 12b: Painters, terracottas, ices, calcite, bedrock and lava

Twelve tiles; the seven terracottas are one painter.

**Files:**
- Modify: `src/textures/painters/ground.ts`, `test/textures.lock.json` (by its command), `test/unit/painters.test.ts` (one `describe`)

**Interfaces:**
- Consumes: the tools and rules of the header's "Painting a tile", `nearestTwo` and `toneRamp` among them; `detSin`.
- Produces: the last twelve painters of `GROUND`.

**What the sketches show.** Read, do not copy: `.superpowers/sp8a/galeria/resto/colores.mjs` (terracottas), `suelos.mjs` (ices) and `cueva.mjs` (calcite, bedrock, lava). They are lit from the upper left; on a tile that turns, light the block's crown.

| Tile | The sentence above its painter | What gives it its look |
|---|---|---|
| `calcite` (turns) | Long pale crystals that lean together; the joints only hinted. | Slanted cells at gap 6.4, longer than wide by 1.35. Six colours, neighbours one tone apart |
| `bedrock` (turns) | A few huge wedged blocks with black joints and a cold edge of light. Nothing small. | Cells at gap 10.5, band 5. Six colours |
| `packed_ice` | Glacier ice pressed into large splinters, deep blue in the joints, white where an edge catches light. | Cells at gap 11, band 4.4, slant −0.75 rad, stretch 1.7. Six colours |
| `ice` | Lake ice: a smooth pale sheet with slanted reflections; one variant has a white crack, the others trapped air. | Two `detSin` stripes of x + y with whole periods in 32, over noise 4 × 4. Six colours |
| the 7 terracottas | Fired clay, almost smooth: short lines left by the fingers that come and go, a pinhole or two. | One painter, its seed from the name. `toneRamp` of the block's own colour, lightness −0.07 (pinhole), −0.035 (groove), −0.015, 0, +0.014, +0.032 (lip), and a cool and a warm one near 0. Six level grooves that sway one row, come and go along the tile, and are shared at left and right (`field` mode `x` for their place and depth); a pinhole or two well inside |
| `lava` | Plates of cooling crust adrift on the melt. | Six plates; heat between them from noise 3 × 3 shared and 4 × 4 own; 40 crust strokes. Eight colours [96,30,22] … [255,200,78]. Never turned |

- [ ] **Step 1: the failing tests**, added to `test/unit/painters.test.ts`:
```ts
describe('the other ground (SP8a task 12b)', () => {
  const ground = TILE_NAMES.filter((t) => TILE_INFO[t].family === 'ground');
  test('every tile is painted', () => expect(ground.filter(isStandIn)).toEqual([]));
  test('each terracotta has its own drawing', () => {
    const clay = ground.filter((t) => t.endsWith('terracotta'));
    expect(clay).toHaveLength(7);
    const dark = clay.map((t) => { const p = paintTile(t)[0]!; const m = meanOf(p, false)[1]; return Array.from({ length: 1024 }, (_, i) => (p[4 * i + 1]! < m - 2 ? 1 : 0)).join(''); });
    expect(new Set(dark).size).toBe(7);
  });
});
```
- [ ] **Steps 2 to 6** (header, "Painting a tile"), in the table's order: see it fail, paint, look, record (twelve tiles), commit. The seven terracottas must look like one clay in seven colours. Subject: `feat(textures): terracottas, ices, calcite, bedrock and lava are painted (SP8a §2)`

### Task 13: Painters, wool, dripstone and obsidian; the 16 colours

The wools' flat colours and their tiles change in one commit: a tile's target is its flat colour.

**Files:**
- Modify: `src/textures/flatColors.ts` (the 16 wools; the comment that says "Minecraft's average colours"), `src/textures/painters/look.ts`, `test/textures.lock.json` (by its command), `test/unit/flatColors.test.ts`, `test/unit/painters.test.ts` (one `describe`)

**Interfaces:**
- Consumes: the tools and rules of the header's "Painting a tile", `toneRamp` among them; `detSin`, `detCos`, `detExp`; `FLAT_COLORS`.
- Produces: `LOOK: Readonly<Record<LookTile, Painter>>`; the wools' colours of D §2.2.

**What the sketches show.** Read, do not copy: in `.superpowers/sp8a/opciones/`, `lana.mjs` option a, `espeleotema.mjs` option e, `obsidiana.mjs` option e. These three were chosen by the user from pictures.

| Tile | The sentence above its painter | What gives it its look |
|---|---|---|
| the 16 wools (turn) | Pressed wool, almost smooth, with short loose fibres that cross in every direction. | Felt. White grain smeared 5 px along a direction that wanders with noise 5 × 5 (`1.1 + 3.4 × noise` rad), divided by 1.45, plus 0.1 × noise 4 × 4; cut at ± 0.2 and ± 0.52. On top a 5 × 5 scatter of fibres, one in five left out, 3.5-7 px, bend ± 0.3, two of three light. **One drawing for all 16**, seven tones each by `toneRamp`: lightness −0.054, −0.03, −0.014, 0, 0.014, 0.03, 0.052; up to 1.5 × wider for dark colours; shadows a little cooler, lights a little warmer |
| `dripstone_block` | Even stone of fine grain, with small pores and short, faint growth lines. | Travertine. Grain: white noise blurred at 1.9 px (0.55) and 0.75 px (0.7), softly limited. Pores 7, 9 and 5 per variant, 1-4 px, a pale lip on one side. Lines 7, 5 and 8 per variant, 4-7.5 px, light with a faint dark foot. No two features share a place, a row or a column. Seven colours [98,71,73], [117,88,81], [134,104,87], [147,117,94], [159,130,102], [173,146,115], [192,168,136] |
| `dripstone_top` (turns) | The same stone cut across: faint growth rings round a point that is off centre. | No sketch. The block's ramp and grain, three or four broken rings inside the tile, a few pores |
| `obsidian` (turns) | Volcanic glass chipped into many small curved flakes, very close dark tones, a faint gleam now and then. | 60 shared and 90 own shells, radius 2.6-4 and 3-5.4, squashed 0.7-1; each darkest by the blow (−1.1 tones), lightest at the far rim (+1.1). One gleam, in variant 1 only. Six colours [13,5,26], [21,10,37], [28,14,47], [36,19,58], [47,27,72], [62,40,92] |

The sketches' blur becomes one kernel of `detExp`, built once. Own marks stay 4.5 px inside here. The felt's grain near the edge must survive quarter turns: `field(…, 'turn')`. The felt is drawn once and kept: 16 wools must not cost 16 drawings.

- [ ] **Step 1: the failing tests.** In `test/unit/flatColors.test.ts`:
```ts
test('the 16 wools are SP8a\'s own colours (design §2.2); black stays clear of obsidian', () => {
  const wools: Record<string, Rgb> = {
    white: [242, 234, 216], orange: [234, 128, 54], magenta: [168, 52, 118], light_blue: [122, 170, 198],
    yellow: [222, 190, 50], lime: [156, 180, 62], pink: [222, 142, 150], gray: [112, 110, 118],
    light_gray: [186, 182, 170], cyan: [48, 134, 126], purple: [106, 62, 130], blue: [46, 78, 134],
    brown: [98, 59, 39], green: [60, 104, 66], red: [180, 48, 44], black: [24, 17, 12],
  };
  for (const [name, c] of Object.entries(wools)) expect(FLAT_COLORS.get(`${name}_wool`), name).toEqual(c);
  expect([...FLAT_COLORS.keys()].filter((k) => k.endsWith('_wool'))).toHaveLength(16);
  expect(dist(FLAT_COLORS.get('black_wool')!, FLAT_COLORS.get('obsidian')!)).toBeGreaterThan(30);
});
```

  In `test/unit/painters.test.ts`:

```ts
describe('wool, dripstone, obsidian (SP8a task 13)', () => {
  const look = TILE_NAMES.filter((t) => TILE_INFO[t].family === 'look');
  test('every tile is painted', () => expect(look.filter(isStandIn)).toEqual([]));
  test('the wools share one drawing', () => {
    const shape = (t: TileName) => paintTile(t).map((p) => {
      const seen = new Map<string, number>();
      return Array.from({ length: 1024 }, (_, i) => { const c = p.subarray(4 * i, 4 * i + 3).join(); if (!seen.has(c)) seen.set(c, seen.size); return seen.get(c); });
    });
    const white = shape('white_wool');
    for (const t of ['red_wool', 'gray_wool', 'yellow_wool'] as const) expect(shape(t), t).toEqual(white);
  });
  test('felt is almost smooth: its lightest and darkest pixels stay close', () => {
    for (const t of look.filter((n) => n.endsWith('_wool'))) for (const p of paintTile(t)) {
      const g = Array.from({ length: 1024 }, (_, i) => p[4 * i + 1]!);
      expect(Math.max(...g) - Math.min(...g), t).toBeLessThanOrEqual(48);
    }
  });
});
```
- [ ] **Step 2: see them fail.** `npx vitest run --project unit test/unit/flatColors.test.ts` → the wools' test fails on white; the existing distance tests pass. `npx vitest run --project unit test/unit/painters.test.ts -t 'wool, dripstone'` → "every tile is painted" lists 19 names.
- [ ] **Step 3: the colours**, then the comment: SP5a's types keep their values, and the wools are SP8a's own colours (its design §2.2). Run `flatColors.test.ts` and `crossSectionVoxels.test.ts`: every pair stays 24 or more apart (checked while planning: the nearest wool pair is brown at 26 from coarse dirt and podzol).
- [ ] **Step 4: paint**: the felt, then dripstone and its top, then obsidian.
- [ ] **Step 5: the look step** (header), obsidian and black wool once more with every channel × 3. A wool wall must look like one cloth. The first wool, which draws the felt, may take 40 ms.
- [ ] **Step 6: the record step** (header): 19 tiles. Also H `npx vitest run --project unit test/unit/{painters,flatColors,crossSectionVoxels,buildHud,palette}.test.ts --maxWorkers=6` → all pass; `git diff --exit-code -- test/goldens.json` → no output.
- [ ] **Step 7: commit** `feat(textures): our own 16 wools, painted as felt; dripstone and obsidian (SP8a §2, §4.8)`.

### Task 14: Midway: pictures, readings, the long metrics. Battery

Nothing else runs on the laptop. The user is asleep: this task leaves pictures and figures for them, and the next task does not wait for their answer.

**Files:**
- Modify, commit 1: `test/tools/measureChrome.ts` (`ASSETS` and its comments), `test/tools/laptopParts.ts` (`RUNS`), `test/tools/uiSmoke.ts` (the link set `sp8a`)
- Modify, commit 2: `test/metrics/g1.metric.ts` (`ASSETS_SP8A`, `gatedDir`, `othersDir`, `dirLabel`), `test/harness/impactMap.ts` (`SP8A`; `DATA_EDGES` of g1 and `benchFiles`), `test/harness/browserMap.ts` (`COMMITTED_CELLS`), `test/harness/fileCost.ts`
- Test: `test/unit/{measureChrome,laptopParts,uiSmoke}.test.ts` (commit 1); `test/unit/{benchFiles,impactMap}.test.ts` (commit 2)
- Written by the tools: `docs/superpowers/specs/assets/sp8a/bench-iris-chrome.json` and `bench-iris-chrome-w4.json`

**Interfaces:**
- Consumes: `load.paintMs` and `load.tileAnisotropy` in the bench's JSON (task 7c); `#gallery-status` and the smoke step `textures` (task 8b); `node test/tools/laptopParts.ts <id>`.
- Produces: the link set `sp8a` in `uiSmoke.ts`: `LINK_SET_NAMES = ['sp7e', 'sp8a']`, `SP8A_POSES`, `Sp8aPoseId`, `SP8A_NIGHT_VISION: readonly Sp8aPoseId[]`, `sp8aShotFile(id: Sp8aPoseId): string` and `SP8A_LINK_SET`, which task 24a extends.

- [ ] **Step 1: the failing tests.** `measureChrome.test.ts`: `ASSETS` is `docs/superpowers/specs/assets/sp8a` (two places). `laptopParts.test.ts`: `RUNS` is `.superpowers/sp8a/runs` (two places). `uiSmoke.test.ts`: `parseArgs(['--links', 'sp8a'])` gives `links: 'sp8a'`; the error for another name reads `--links takes sp7e or sp8a, not sp7d`; and
```ts
test('the SP8a links: six places the player knows, each one picture', () => {
  expect(Object.keys(SP8A_POSES)).toEqual(['meadow', 'river', 'entrance', 'lush', 'dripstone', 'abyss']);
  expect(SP8A_NIGHT_VISION).toEqual(['lush', 'dripstone', 'abyss']);
  expect(sp8aShotFile('meadow')).toBe('review-textures-meadow.png');
});
```

  See each fail for that reason.
- [ ] **Step 2: write it.** `meadow` is the known spawn view (`x 0.5, y 125, z 0.5, yaw 270, pitch −12`, noon). The other five copy existing poses: `SP7E_POSES.currentRiver`, `CAVE_POSES.entrance`, `SP6B_POSES.lush`, `.dripstone`, `.biomeBorder`. The cave ones open at the corners their own links use (`CAVE_AT`, `SP6B_AT`). The set has no actions, sequences or readings yet. `runLinks('sp8a')` first runs task 8b's `textures` step (made a function, `runTextures`), then the links, so one command gives the gallery's picture too. `uiSmoke.ts` keeps importing nothing from `src/`. Older readings stay in `assets/sp7e/`; `olderBundle.ts` and `sim-tick.json` do not move here.
- [ ] **Step 3: verify and commit 1.** `npm run typecheck`; `npx vitest run --project arch`; H the three unit files → pass. Commit `test(tools): SP8a's readings and review links have their own places (SP8a §9)`.
- [ ] **Step 4: the battery** (header). Keep the reporter's seconds of the new unit files for Step 9.
- [ ] **Step 5: the pictures** (headless, no screen needed). H `node test/tools/uiSmoke.ts --links sp8a --shots .superpowers/sp8a/midway` → `gallery.png`, six `review-textures-*.png`, and no page error. Open every picture and check:
  - no magenta, no tile that draws a grid on a hillside, no seam between blocks;
  - the variants and turns change from block to block;
  - **the faint green dots along the lower edge of `grass_side` and `podzol_side` from afar** (task 6's known limit). If they can be seen at the picture's own size, the remedy goes into task 24b. There is no tint yet, so the grey line under the fringe is judged in task 17;
  - the torch, the ladder and a pane of glass from the gallery, each beside its sketch (`recortes.mjs`, drawn by a throwaway script) at the same size: three pictures `side-{torch,ladder,glass}.png` in the same folder.
- [ ] **Step 6: the Chrome bench**, if the dispatch says it may run, 11 minutes each, never under H: `node test/tools/laptopParts.ts L3`, then `L4`. The tool checks mains, memory, load, screen and clock itself.
  - **Exit 2 (refused)**: mains, the CPU cap, a locked session or an external screen. Never measure round it. Note "not read" with the tool's reason and the commit's hash, put what the user must do first in Step 12's report, and go on with the steps that are not refused. The reading is taken later from a worktree at that commit.
  - A part red for frames of about 150 ms runs once more (the laptop's drive waking, `docs/backlog.md`).

  | Read, from the JSON | SP7e | Bound |
  |---|---|---|
  | L4 `load.revealMs`, 4 workers | 6,094 ms | 7,000 |
  | L4 `load.paintMs`, L3 `load.paintMs` | – | recorded |
  | L3 `load.revealMs`, 6 workers | 4,500 ms | recorded |
  | L3 `load.tileAnisotropy` | – | equal to `ANISOTROPY` in `look.ts`; 1 means the upload path lost it: STOP |
  | L3 `stream.gpuMB` and `live.gpuMB` | 138.8 and 117.0 MB | 150 |
  | L3 `edit.frames.gpuMB` (the edit leg) | 148.9 MB | recorded, not gated (D §7); about 154.5 expected, so a figure over 150 here is no red |
  | L3 `stream.gpuMs.p95` | 2.36 ms | recorded; compare with the trial's figure of the chosen set in D §6 |
  | L3 `stream.frames.p95`, `over33`; the other G1 and G2 rows | in `assets/sp7e/` | as `test/thresholds.ts` |

  **If the tiles are late** (L4 over 7,000 ms with `load.paintMs` over `load.stageMs.MESH`, the moment the renderer could have started): the three slowest tiles are on the gallery's status line. Speed those painters up, with no change of picture (`npm run test:accept-textures` must then change nothing), and read L4 again. If it is still late, STOP: painting at build time (D §3) is about two more tasks and the controller's decision.
- [ ] **Step 7: Node's bench**, three runs of about 3 minutes: `node test/tools/laptopParts.ts L2`, three times → exit 0 each. `BENCH_RECORD` is not set: no baseline moves here.
- [ ] **Step 8: the goldens and the long metrics, once.** One part at a time, never under H, each saved by itself: `node test/tools/laptopParts.ts FP2`, `FP3`, `FP4`, `FP5`, `FP6` → exit 0. Then `git diff --exit-code HEAD -- test/goldens.json` → no output. A red gate is a STOP with its figure. If the laptop is needed before they end, the parts already green are not repeated.
- [ ] **Step 9: record the readings.** If L3 and L4 were read: `gatedDir` gives `assets/sp8a/`, else `assets/sp7e/`, which holds all four gated cells; `othersDir` looks in `assets/sp8a/` first, then as today; `COMMITTED_CELLS` names the two bench cells there and leaves flight, enter and `sim-tick.json` in `assets/sp7e/` until the exit; `DATA_EDGES` lists the two files. The tests first: `benchFiles.test.ts` expects `irisDir('bench-iris-chrome.json')` to be `assets/sp8a/` and a cell not measured there to fall back to `assets/sp7e/` (the leg-run file names `assets/sp7f/` itself, as today); `impactMap.test.ts` expects the new `COMMITTED_CELLS`. If they were not read, only `fileCost.ts` changes here.

  `fileCost.ts`: a row under `unit` for each of `textureTiles`, `paintCore`, `painters`, `tilePaint`, `textureClient`, `gallery` and `climateColors`, with Step 4's seconds, and a comment with the date and "local, 4 workers; read again from CI at the exit".
- [ ] **Step 10: verify.** H `npx vitest run --project unit test/unit/{benchFiles,impactMap,fileCost,shards}.test.ts --maxWorkers=6`; `npx vitest run --project arch`; H `npx vitest run --project metrics-quick test/metrics/g1.metric.ts --maxWorkers=6` → all pass. `select.ts` prints the whole suite because of `impactMap.ts` and `fileCost.ts`; it is not run again.
- [ ] **Step 11: commit 2** `perf(bench): the midway reading with painted blocks (SP8a §9)`: the two JSON files by path, the figures of Step 6 and the conditions in the body.
- [ ] **Step 12: leave it for the user.** In the task's report, for the controller to pass on when the user wakes: the folder of the pictures; the table of Step 6 with today's figures beside SP7e's; what was not read and why; whether the green dots show; and two questions: whether any block should be painted again, and, by name with their `side-*.png`, whether the torch without its flame, the glass with its even outer ring and the ladder are right. Go on to the next task.

### Task 15: Stage D writes temperature and humidity

**Files:**
- Create: `src/core/climateByte.ts`, `src/gen/column/tintSampler.ts`
- Modify: `src/gen/column/climate.ts` (after `sampleClimate`), `src/gen/pipeline/decorateStage.ts` (the header line "`tintTH` stays 0 (SP8a writes it)", and beside `WRITE_HEIGHTMAPS(blockAt, fluidAt, w.aux())`), `test/bench/gates.ts` (`BENCH_ROWS`), `test/bench/noise.bench.ts` (after `decorate.column`), `test/baselines.json`
- Test: `test/unit/climate.test.ts`, `test/unit/decorateStage.test.ts:240`, `test/unit/benchGates.test.ts:395-447`

**Interfaces:**
- Consumes: `buildColumnSample(ctx, cx, cz, out)`, `newColumnSample()`, `readField(s, 'T' | 'H', x, z)` (`gen/column/columnStage.ts`), in tests only.
- Produces:
```ts
// src/core/climateByte.ts
export function climateByte(v: number): number;     // clamp(round(128 + 120 v), 0, 255)
export function climateOfByte(b: number): number;   // (b − 128) / 120
// src/gen/column/climate.ts
export interface ClimateTH { T: number; H: number }
export function sampleTH(ctx: GenContext, x: number, z: number, out: ClimateTH): ClimateTH;   // sampleClimate's T and H, bit for bit
// src/gen/column/tintSampler.ts
export function writeTint(ctx: GenContext, cx: number, cz: number, out: Uint8Array): void;    // 768 bytes
```

  `aux().tintTH` holds `[T, H, 0]` at `3 × (16 lz + lx)` for every decorated column. The 5 × 5 samples stand 4 blocks apart from (16 cx, 16 cz), so the edge points are shared with the neighbour column.

- [ ] **Step 1: the failing tests.** In `climate.test.ts` (it has `pts` and `ctx`):
```ts
test('climateByte: the climate points of the design are whole bytes, and come back', () => {
  expect([-0.4, 0, 0.1, 0.2, 0.4, 0.5, 0.6, 0.8].map(climateByte)).toEqual([80, 128, 140, 152, 176, 188, 200, 224]);
  expect([climateByte(-2), climateByte(2)]).toEqual([0, 255]);
  for (let b = 0; b < 256; b++) expect(climateByte(climateOfByte(b))).toBe(b);
});
test('sampleTH is sampleClimate\'s T and H, bit for bit', () => {
  for (const [x, z] of pts) {
    const c = sampleClimate(ctx, x, z, newClimate());
    expect(sampleTH(ctx, x, z, { T: 0, H: 0 })).toEqual({ T: c.T, H: c.H });
  }
});
test('writeTint: the same edge samples in neighbouring columns, and nothing past its 768 bytes', () => {
  const out = new Uint8Array(769).fill(7);
  writeTint(ctx, -3, 5, out);
  const s = buildColumnSample(ctx, -3, 5, newColumnSample());
  for (let i = 0; i < 256; i++) {
    const [x, z] = [-48 + (i & 15), 80 + (i >> 4)];
    expect([...out.subarray(3 * i, 3 * i + 3)]).toEqual([climateByte(readField(s, 'T', x, z)), climateByte(readField(s, 'H', x, z)), 0]);
  }
  expect(out[768]).toBe(7);
});
```

  In `decorateStage.test.ts`, `'tintTH all 0'` becomes `'tintTH holds T and H of the column sample, the third byte 0'`, with the same loop over `s.final(CX, CZ)!.aux()!.tintTH` and `buildColumnSample(ctx, CX, CZ, …)`. The test of `decorate`'s version 3 beside it stays.
- [ ] **Step 2:** `npx vitest run --project unit test/unit/climate.test.ts` FAILS (no `climateByte`).
- [ ] **Step 3: implement.** `sampleTH` shares `sampleClimate`'s first lines (shiftX, shiftZ, T, H of `prepared(ctx)`; no other noise). `writeTint` samples 5 × 5 points into two module-level `Float64Array(25)`; its bilinear order is `readField`'s (`top`, `bottom`, then `top + (bottom − top) × fz`), so the bytes agree. It never reads `ctx.columns`: the bench would find that cache warm and the game would not. In `decorateStage.ts`: `const WRITE_TINT = writeTint;` and one call with `w.aux().tintTH` in the same `try`, for the plain run and the one with a diff alike.
- [ ] **Step 4:** both unit files PASS. `terrainStage.test.ts` (T leaves `tintTH` at 0) and `finalHeightmaps.test.ts` pass unchanged: run each.
- [ ] **Step 5: the bench row.** `'decorate.tint'` goes right after `'decorate.column'` in `BENCH_ROWS`. In `benchGates.test.ts`: the list, `toHaveLength(51)`, and `slice(-20, -12)` becomes `slice(-21, -12)` with the new name in its place; the other slices count from the end and stay. In `noise.bench.ts`, measured right after `decorate.column` and before `reveal.table`: one evaluation is one `writeTint` over the next column of `decCols`, with `runs('decorate.tint')`, into one reused `Uint8Array(768)`.
- [ ] **Step 6: read it.** EC check, then `H env BENCH_ONLY=decorate.tint,decorate.column npm run bench`. A filtered run records nothing, and `bench:record` would rewrite every row, so **copy the printed ns and ratio of `decorate.tint` into `test/baselines.json` by hand**, in the row's place. The header and `decorate.column` (1,128,527 ns) do not change.
  Expected: `decorate.tint` 30,000-50,000 ns; `decorate.column` within 1.30 × its baseline. `decorate.tint` above 150,000 ns, or `decorate.column` over its gate: **STOP** with the figures.
- [ ] **Step 7:** `npx vitest run --project unit test/unit/benchGates.test.ts` PASS; typecheck, arch; Select. `git diff --exit-code HEAD -- test/goldens.json` prints nothing.
- [ ] **Step 8: commit** `feat(gen): stage D writes temperature and humidity per block (SP8a §4.5)`

### Task 16: The tint texture

**Files:**
- Create: `src/render/tintTexture.ts`, `test/unit/tintTexture.test.ts`
- Modify: `src/render/materials/uniforms.ts` (`SharedUniforms`, `createSharedUniforms`, `terrainBaseUniforms`), `src/render/materials/index.ts` (`createMaterialSystem`), `src/render/renderer.ts` (`WorldRenderer.tint`, the estimate's `textures`, dispose), `src/render/spike/spikeBench.ts` (its two `createMaterialSystem` calls), `src/ui/world/worldPage.ts:5038`, `.github/scripts/unitShards.mjs` (heavy-a)
- Test: also `test/unit/materials.test.ts` (uniform lists), `test/unit/renderer.test.ts:1065-1092` (estimate), `test/unit/shards.test.ts`

**Interfaces:**
- Consumes: `tintTH` (Task 15); `slowVariation(x, z)` (`core/placement.ts`); `SLOW_VARIATION` (`textures/look.ts`); `ColumnListener { staged(p); shown(cx, cz); removed(cx, cz) }` and `addColumnListener(l)`, which returns its disposer (`render/sectionRenderer.ts`); `GpuEstimateParts.textures: () => number` (Task 7b).
- Produces:
```ts
// src/render/tintTexture.ts
export interface TintTexture { readonly texture: DataTexture; readonly bytes: number; writeColumn(cx: number, cz: number, tintTH: Uint8Array): void; dispose(): void }
export function createTintTexture(): TintTexture;
export function createTintListener(store: Pick<VoxelStore, 'enterRead' | 'exitRead' | 'final'>, tint: TintTexture): ColumnListener;
```

- The square: 1,024 × 1,024 RGBA8, R = T, G = H, B = 0, A = `slowVariation` when `SLOW_VARIATION`, else 128. Column (cx, cz) goes to texel `(16 (cx & 63), 16 (cz & 63))`. `shown(cx, cz)` reads `store.final(cx, cz)?.aux()?.tintTH` inside its own `enterRead`/`exitRead` (they nest); `staged` and `removed` do nothing. `shown` fires in the pump, before the frame draws, for reveals, swaps and Applies alike, in both section renderers.
- `SharedUniforms.tintMap: IUniform<DataTexture>`, in `terrainBaseUniforms`; `WorldRenderer.tint: TintTexture`; `createMaterialSystem(s, albedo, maps?: TerrainMaps)` with `export interface TerrainMaps { readonly tintMap?: DataTexture }` in `materials/index.ts` (Task 17 adds `climateMap`). Without `maps`, a 1 × 1 stand-in (128, 80, 0, 128): some 35 tests call it with two arguments and must not each make 4 MB.

- [ ] **Step 1: the failing tests**, `test/unit/tintTexture.test.ts`:
  - `'starts as the meadow'`: 1,024 × 1,024, `RGBAFormat`, `NoColorSpace`, both filters nearest, both wraps repeat, no mipmaps, `bytes` 4,194,304; texels 0 and 1,048,575 are `[128, 80, 0, 128]`.
  - `'before the first upload no range exists, however many columns arrive'` (**Review Focus 3**):

```ts
const t = createTintTexture();
for (let cx = 0; cx < 5; cx++) t.writeColumn(cx, 0, bytesOf(200, 90));
expect(t.texture.updateRanges).toEqual([]);          // three would send only the ranges and leave the rest 0
const v = t.texture.version;
expect(v).toBeGreaterThan(0);
t.texture.onUpdate!(t.texture);                       // three calls it after each upload
t.writeColumn(-1, 65, bytesOf(10, 20));
expect(t.texture.updateRanges).toHaveLength(16);
expect(t.texture.updateRanges[0]).toEqual({ start: 4 * (16 * 1024 + 63 * 16), count: 64 });
expect(t.texture.version).toBe(v + 1);
```

    Ranges count array elements, not texels.
  - `'columns 64 apart share a square: the last one shown wins'`: `writeColumn(3, 7, a)`, then `(67, −57, b)`: the square holds b.
  - `'more than 64 columns between two uploads go as one whole upload'`: after `onUpdate`, 65 columns leave `updateRanges` empty; a 66th adds none; after the next `onUpdate`, one column gives 16.
  - `'alpha'`: `slowVariation(x, z)` of the block when `SLOW_VARIATION`, else 128; `slowVariation` repeats every 1,024 blocks, as the square does.
  - `'the listener reads tintTH inside its own read section'`: a fake store that records its calls gives `['enterRead', 'final 4,-2', 'exitRead']`; a `null` column, or one without aux, writes nothing and still leaves the section; so does a `final` that throws; `staged` and `removed` touch nothing.
  - `renderer.test.ts`: `gpuEstimateOf`'s `textureBytes` is the tile array's bytes + 4,194,304.
  - `materials.test.ts`: `tintMap` is in the uniforms of the opaque, cutout and ghost materials, and in none of water, sky or X-ray.
- [ ] **Step 2:** run the file: FAIL (no module).
- [ ] **Step 3: implement.** One flag, `whole`, holds the upload rule:
```ts
// whole: the next upload sends everything, so no range may exist. True at the start and after an overflow.
writeColumn(cx, cz, tintTH) {
  /* write the 16 × 16 texels at (16 (cx & 63), 16 (cz & 63)) */
  if (!whole && texture.updateRanges.length >= 64 * 16) { texture.clearUpdateRanges(); whole = true; }
  if (!whole) for (let r = 0; r < 16; r++) texture.addUpdateRange(4 * ((z0 + r) * 1024 + x0), 64);
  texture.needsUpdate = true;
}
texture.onUpdate = () => { whole = false; };
```

  Alpha is written per column, never for the whole square at once: a million noise values would hold the page. `spikeBench.ts` passes a real `createTintTexture().texture`, because `texelFetch` outside a 1 × 1 texture reads 0.
- [ ] **Step 4: the page.** `teardown.push(sections.addColumnListener(createTintListener(store, world.tint)));` before the reveal's line at :5038, so both hear the same call. A teleport and an Apply need nothing more: their columns are shown again.
- [ ] **Step 5:** `tintTexture`, `materials`, `renderer`, `shards` and `zeroAlloc` PASS, one file at a time. The frame's budgets in `zeroAlloc` do not change.
- [ ] **Step 6:** Select; commit `feat(render): the tint texture follows the columns shown (SP8a §4.5)`

### Task 17: The colour maps, the slow variation, borders and biomes from afar

**Files:**
- Create: `src/render/climateMap.ts`
- Modify: `src/textures/climateColors.ts` (`climateMaps`, `climateFingerprint`), `src/render/materials/glsl/terrain.glsl.ts` (`tintFactor`), `src/render/materials/{uniforms,index}.ts` (`climateMap` beside `tintMap`, in `TerrainMaps` too), `src/render/renderer.ts` (creation, estimate, dispose), `src/render/spike/spikeBench.ts`, `test/harness/textureLock.ts` and `test/textures.lock.json` (`climate`)
- Test: `test/unit/climateColors.test.ts`, `test/unit/materials.test.ts`, `test/unit/renderer.test.ts`

**Interfaces:**
- Consumes: `CLIMATE_POINTS`, `climateColor(kind, t, h)`, `tintRatio` (Task 8a); `climateOfByte` (Task 15); `LINEAR_OF_BYTE` (Task 5a); `tintMap` and `TerrainMaps` (Task 16); Task 6's tint weight and `vec3 tintFactor(ivec2 xz)`; `SLOW_VARIATION`.
- Produces:
```ts
// src/textures/climateColors.ts
export function climateMaps(): Uint8Array;        // 256 × 256 × 2 × 4, layer 0 grass, 1 foliage, texel (T byte, H byte)
export function climateFingerprint(): string;     // the lock's `climate`
// src/render/climateMap.ts
export function createClimateMap(): { readonly texture: DataArrayTexture; readonly bytes: number; dispose(): void };  // sRGB, nearest
```

  `SharedUniforms.climateMap: IUniform<DataArrayTexture>`, in `terrainBaseUniforms`. From here grass, leaves and short plants take their climate's colour.

- [ ] **Step 1: the failing tests.** `climateColors.test.ts`:
```ts
test('the maps: 256 × 256 × 2, every climate point exact at its own texel', () => {
  const m = climateMaps();
  expect(m.length).toBe(524_288);
  const at = (layer: number, t: number, h: number) => { const i = 4 * ((layer * 256 + climateByte(h)) * 256 + climateByte(t)); return [...m.subarray(i, i + 4)]; };
  for (const p of CLIMATE_POINTS) {
    expect(at(0, p.t, p.h), p.name).toEqual([...p.grass, 255]);
    expect(at(1, p.t, p.h), p.name).toEqual([...p.foliage, 255]);
  }
  expect(at(0, 0, -0.4)).toEqual([95, 159, 53, 255]);
  expect(at(1, 0, -0.4)).toEqual([74, 126, 42, 255]);
});
test('the map changes smoothly: neighbouring texels at most 4 apart on every channel', () => { /* both layers, both axes */ });
```

  Computed from the approved colours, the largest step is 4 in both maps.
  `materials.test.ts`: the terrain fragment holds `MEADOW` as `LINEAR_OF_BYTE` of 95, 159, 53 and 74, 126, 42; `climateMap` is a uniform of opaque, cutout and ghost only; the factor `0.05` stands in the source exactly when `SLOW_VARIATION` is true, and then never on `LAVA_LAYER`; when it is false the `tintMap` read stands inside the test for a tinted vertex. `renderer.test.ts`: the estimate gains 524,288 bytes.
- [ ] **Step 2:** FAIL (no `climateMaps`).
- [ ] **Step 3: implement.** `tintFactor`: `vec4 t = texelFetch(tintMap, xz, 0)`, then `texelFetch(climateMap, ivec3(ivec2(t.rg * 255.0 + 0.5), vTint == 1u ? 0 : 1), 0).rgb / MEADOW[…]`. With `SLOW_VARIATION`, opaque pixels that are not lava are also multiplied by `1 + 0.05 × (t.a × 255 − 128) / 127`, so every opaque pixel reads `tintMap`; without it the read stands inside `if (vTint != 0u)`.
  Map texel: x = T byte, y = H byte, rounded sRGB. The texture is `SRGBColorSpace`, nearest, clamped, without mipmaps, so the card turns it to linear. The gallery keeps `climateColor`, and the test above ties the two together.
- [ ] **Step 4:** `npm run test:accept-textures`; `git diff test/textures.lock.json` shows one new line, `climate`. The three unit files and arch PASS. Typecheck.
- [ ] **Step 5: the pictures.** `H npm run build`, then a throwaway script in `.superpowers/sp8a/shots/` on `test/tools/cdp.ts` (`freePort`, `startPreview`, `startChrome` with the system card, `connect`, `stopStarted`), or the one Task 14 left there. 1600 × 900, seed 42, default profile, `/?rd=12&at=<x>,<z>&y=<y>&yaw=<yaw>&pitch=-20&time=12&shot=1`, eye 45 above the highest ground given, yaw across the border. The places come from a scan of the generator at 32-block steps, dry and mostly grass:

| Border | x, z | Ground y | T, H on each side |
|---|---|---|---|
| forest, savanna | 5120, 4864 | 66-89 | 0.26, 0.42 · 0.44, 0.08 |
| meadow, taiga | 256, 512 | 83-112 | −0.06, −0.26 · −0.30, −0.19 |
| dark forest, forest | −2944, −4416 | 76-100 | 0.25, 0.65 · 0.02, 0.51 |

  Look at each: the colour changes over tens of blocks with no straight line at a column's edge; the dirt of the sides stays brown; no square of the wrong colour after a flight of 1,500 blocks and back. Any of these failing is a bug of Tasks 6, 16 or 17. The slow variation, if built, shows no grid.
- [ ] **Step 6: biomes and hillsides from afar** (D §1's failures), with the same script. Build `main` in a worktree of its own (`git worktree add ../wiv-sp8a-main main`; keep it for task 25) and take every view of this step from both builds.
  - **Can each biome still be named?** RD 12, eye 60 above the ground, pitch −15, noon: savanna, taiga, forest and jungle or swamp, two of them from the places above and the others found with the map (`?map`), each filling the ground from 60 to 170 blocks away. Beside `main`'s picture the biome must be at least as easy to name. One that is not: **STOP** with the pair.
  - **Sparkle and blotches.** A grass hillside and a stone one, 80 to 150 blocks away, each as two frames 0.05° of yaw apart. Sparkle: single pixels on the slope that light up or go out between the frames, where `main`'s pair shows none. Blotches: patches of two or more blocks, lighter or darker, that follow neither the light nor the slow variation. Write down the share of the slope's pixels that change by more than 16 of 255, for both builds. Either fault is a bug of tasks 5b, 6 or 7b (mips, placement, filtering), or a tile whose variants' means differ.
  - **The fringe in other climates.** `grass_side` in savanna and in taiga from 10, 30 and 80 blocks: the grey line under the fringe and the dots along the lower edge (`trial/howto.md`, "Known limits"). What shows goes to task 24b, Step 1, with its pictures.
- [ ] **Step 7:** copy the three borders to `docs/superpowers/specs/assets/sp8a/border-{forest-savanna,meadow-taiga,dark-forest-forest}.png` and the biomes to `afar-<biome>.png` there, for the user. They do not hold Task 19.
- [ ] **Step 8: commit** `feat(render): grass and leaves take the colour of their climate (SP8a §4.5)`

### Task 18: The five blocks, in one commit

**Files:**
- Create: `src/textures/painters/plants.ts` (`PLANTS`, five `standIn`s)
- Modify, source: `src/world/blocks/{defs,index,tags}.ts`, `src/core/tiles.ts`, `src/textures/{layers,flatColors}.ts`, `src/textures/painters/index.ts` (`...PLANTS`), `src/mesh/greedy.ts` (one condition), `src/ui/crossSection/voxelPalette.ts` (five `flat(…)` lines after obsidian: its test reads every type)
- Modify, locks and text: `test/stateIds.lock.json`, `test/textures.lock.json`, master §2.2 "**Terrain palette**" (M:329), `test/tools/uiSmoke.ts` (`PALETTE_SWATCHES` 64)
- Test: the files of Step 1

**Interfaces:**
- Consumes: `cube(name, sound)` and the def style in `defs.ts`.
- Produces: `OAK_LEAVES` 66, `SHORT_GRASS` 67, `FERN` 68, `DANDELION` 69, `POPPY` 70 in `world/blocks/index.ts`; `LEAVES: Uint8Array` in `tags.ts`, by state, 1 for a type whose name ends in `_leaves`; five tiles, `PLANTS`, `PlantTile`.

| State | Block | shape, pass, opacity | collide, fluidMode | tint, sound | Flat colour | Tile |
|---|---|---|---|---|---|---|
| 66 | `oak_leaves` | cube, cutout, 1 | cube, **hold** | foliage, leaves | 74, 126, 42 | 3 variants, cutout, tint foliage |
| 67 | `short_grass` | cross, cutout, 0 | none, displace | grass, grass | 84, 144, 40 | 3, cutout, tint grass, edges none |
| 68 | `fern` | cross, cutout, 0 | none, displace | grass, grass | 66, 118, 28 | 3, cutout, tint grass, edges none |
| 69 | `dandelion` | cross, cutout, 0 | none, displace | none, grass | 131, 146, 58 | 3, cutout, edges none, 16 colours |
| 70 | `poppy` | cross, cutout, 0 | none, displace | none, grass | 131, 82, 44 | 3, cutout, edges none, 16 colours |

All: `fullFaces` 0, `emit` 0, not carvable, not replaceable, no properties, one tile on all six faces, its target the flat colour. `hold` is the master's rule for leaves (M:310): water can stand in a leaf's voxel. They fall in the palette's Terrain group. No support rule, as with torches.

The registry's names are permanent. **Until Task 20 a placed plant is not drawn**, and until Task 21 the ray meets it as a whole block; nobody sees this build but the tests.

- [ ] **Step 1: change the pins first; they are the failing test.**

| File | From → to |
|---|---|
| `blockDefs.test.ts` | 58 → 63 types, 66 → 71 states; `TYPES` gains the five; "the last type is obsidian" → poppy, id 70; the lock's ids; a new test of the table above, row by row, `fullFaces` 0 included |
| `blockTags.test.ts` | `PLACEABLE` 56 → 61; terrain gains the five; obsidian "the last" → before them; new: `LEAVES` is 1 at state 66 alone |
| `flatColors.test.ts` | 57 → 62 names; SP6b's slice `(-8, -1)` → `(-13, -6)`; obsidian's test finds it by name. The rule "every pair ≥ 24 apart" stays |
| `crossSectionVoxels.test.ts:74-75, :90, :131` | 66 → 71, 58 → 63; `4 + 57` → `4 + 62`; the legend's labels (to :129) end with the five names |
| `wiworld.test.ts:602-604` | 66 keys → 71 |
| `palette.test.ts:45-57` | `'oak'` also gives the Terrain group with Oak leaves |
| `palette.test.ts:183-184` | the search box, 'Oak': `['oak_planks', 'oak_log', 'oak_leaves']`, headings `['Building', 'Terrain']` |
| `uiSmoke.test.ts` | swatches 59 → 64, placeable 56 → 61; the Voxels legend's 68 labels → 73 |
| `textureTiles.test.ts` | 73 tiles; layers by `LAYER_COUNT`'s two values, 209 or 254 |
| `masterSpec.test.ts:6438` | the paragraph's new end, below |

  New tests:

```ts
// meshGreedy.test.ts
test('meshSolid draws nothing for a crossed plant, and hides no face behind it', () => {
  const g = mesh(paddedFromMap('@ 8 8 8\nFS', { F: FERN, S: STONE }), ON);
  expect(g.passes[1]).toEqual([]);
  expect(allUnitFaces(g.passes[0])).toHaveLength(6);
});
```
- [ ] **Step 2:** `npx vitest run --project unit test/unit/blockDefs.test.ts` FAILS on the counts.
- [ ] **Step 3: implement.** The five go after `cube('obsidian', 'stone')`, never in the middle. In `meshSolid`, the test `SHAPE_OF[s] === BOX` also skips `SHAPE_CROSS`: plants are pass cutout, and today's test would mesh them as cubes. `provisionalBoxes.ts` needs nothing (it asks for boxes of `SHAPE` box states alone).
  Master text: `… id 65 … (amended by SP7e)` stays, and after it: "SP8a appends `oak_leaves`, `short_grass`, `fern`, `dandelion` and `poppy`, ids 66 to 70, placed by hand only, so the registry holds 63 types and 71 states (amended by SP8a)." Drop the old "58 types and 66 states" count from the SP7e clause.
- [ ] **Step 4: the locks.** `npm run test:accept-state-ids` prints `appended 5 state(s)` with the five keys. `npm run test:accept-textures`: the diff adds five faces and five tiles and changes nothing else.
- [ ] **Step 5:** every file of the table, `meshGreedy`, `painters` and arch PASS, one at a time or through H. The registry goldens hash fixed ranges of states: `npx vitest run --project unit test/unit/goldens.sp7e.test.ts` passes and `test/goldens.json` has no diff.
- [ ] **Step 6:** Select. Commit `feat(blocks): oak leaves, short grass, fern, dandelion and poppy, states 66 to 70 (SP8a §4.6)`

### Task 19: Leaves. **Battery**

**Files:**
- Modify: `src/textures/painters/plants.ts` (`oak_leaves`), `src/mesh/greedy.ts` (`DEFAULT_MESH_TABLES`, the cutout rule in `meshSolid`), `test/harness/refs.ts` (`bruteFaces`), `src/render/materials/index.ts` (the cutout material), `test/textures.lock.json`
- If it flickers (Step 5): `src/render/materials/glsl/water.glsl.ts`
- Test: `test/unit/meshGreedy.test.ts` (:333, :581-606), `test/unit/regionHarness.test.ts` (`bruteFaces`), `test/unit/materials.test.ts`

**Interfaces:**
- Consumes: `LEAVES`, `OAK_LEAVES` (Task 18); the header's "Painting a tile"; `meshSolid(p, o, b, t?, listed?)`; `climateMap` (Task 17), for the pictures.
- Produces: `DEFAULT_MESH_TABLES.leaves = LEAVES`, and three rules in `meshSolid` and, written apart, in `bruteFaces` (task 22 adds the fluid rule there):
  1. leaf against leaf: only faces east, south and up are drawn;
  2. a leaf's face is kept towards water and lava, at any level;
  3. glass and ice draw no face towards a leaf; the leaf draws its own.
- The cutout material gets `polygonOffset: true, polygonOffsetFactor: -1 / 8, polygonOffsetUnits: -1`.

- [ ] **Step 1: the failing mesher tests.** Faces are `x,y,z,face` with 0 north, 1 east, 2 south, 3 west, 4 up, 5 down.
  - `'leaves against leaves: one face between two'`: the injected-table test at :333 now expects 11 faces for `LL`, with `8,8,8,1` and without `9,8,8,3`, and 11 instead of 12 for `GL` (rule 3: the glass-like block drops its face towards the leaf); the same with the default tables and `OAK_LEAVES`; two one above the other keep `8,8,8,4` and not `8,9,8,5`; north to south keeps face 2 alone.
  - `'glass and ice draw nothing towards a leaf, the leaf draws its own'`: `GL` with `GLASS`, `ICE` and `OAK_LEAVES`: 5 faces of the first and 6 of the leaf, on whichever side the leaf stands.
  - `'a leaf keeps its whole face towards a fluid'`: water source, water level 7, falling water and lava east of a leaf: 6 faces, with `listed` null, zero and set. The describe at :581 now says so for leaves; "culled as today" remains for glass.
  - `regionHarness.test.ts`: the same worlds in a hand-built 3 × 3 store: `bruteFaces(...).opaque` equals `meshFaceCounts(mesh).opaque`, key by key, for one block of 3 × 3 × 3 leaves with a glass wall on one side.
  - `materials.test.ts`: `terrainCutout` has `polygonOffset` true, factor −1/8, units −1; `terrainOpaque` and `ghost` do not.
- [ ] **Step 2:** run `meshGreedy`: FAIL, `expected 11, received 12`.
- [ ] **Step 3: the rule**, in place of the body of `if (ps === CUTOUT)`:
```ts
const leaf = leaves !== undefined && leaves[s] !== 0;
if (leaves !== undefined && leaves[ns] !== 0) {
  if (!leaf || !(f === 1 || f === 2 || f === 4)) continue;       // the pair's one face: east, south, up
} else if (!leaf) {
  /* today's three clauses: the same state, glass towards ice, an unlisted fluid */
}
```

  `bruteFaces` states the same rules in its own words, over `FACES`' offsets (`dx + dy + dz > 0`), and shares no code with the mesher.
- [ ] **Step 4: the painter.** Above it: *"The crown of an oak from close by: small lobed leaves in overlapping sprays, the nearest catching the light, the ones behind in shade, and gaps where the sky shows through."* Three depths of leaves, each darkening the edge of what it covers; the leaves that touch the tile's edge are the same in all variants. Target 74, 126, 42 over covered pixels; 8 to 12 colours; between 80 and 92 of 100 pixels covered (the approved sketch has 88). `npx vitest run --project unit test/unit/painters.test.ts` PASSES with it.
- [ ] **Step 5: the pictures**, as in Task 17, with `&wiTest=1` and `window.__wiTest.edit(x, y, z, state, fluid)`. On flat ground: a 5 × 5 × 5 ball of leaves; leaves standing in a source, in water 1/8 deep and beside a fall; leaves against a glass wall. Each from 3, 12 and 60 blocks and once at a grazing angle, with two frames 0.05° of yaw apart.
  Look for: stripes or flicker where a leaf's face and the water share a plane; a hole above shallow water; crowns that thin out or fill in from afar. If it flickers, apply D §4.6's fallback: in `waterVertex`, a side face (`pkF_face(data) < 4u`) whose state (`pkF_layer(data)`: water writes its voxel's state there) is a leaf moves `p` a quarter of an eighth inwards, 1/32 of a block, with a test in `materials.test.ts`, and take them again. If it still flickers: **STOP** with the pictures.
- [ ] **Step 6:** `npm run test:accept-textures` (only `oak_leaves`); typecheck, arch; commit; Select, `render.metric.ts` included. Subject: `feat(mesh): leaves, one face between two and whole towards water (SP8a §4.6)`
- [ ] **Step 7 (controller): the battery** (header), on the merged branch.

### Task 20: Crossed plants: mesher, shift, painters

**Files:**
- Create: `src/mesh/cross.ts`, `test/unit/meshCross.test.ts`
- Modify: `src/mesh/column.ts` and `src/render/ghost.ts:312` (a call after `meshBoxes`), `src/render/materials/glsl/terrain.glsl.ts`, `src/textures/painters/plants.ts` (four painters), `test/textures.lock.json`, `.github/scripts/unitShards.mjs` (heavy-a)
- Test: also `test/unit/materials.test.ts`, `test/unit/ghost.test.ts`, `test/unit/shards.test.ts`

**Interfaces:**
- Consumes: `FACE_LAYER`, `LAYER_BITS` (`mesh/tiles.ts`); `MeshBuilder.quad(pass, corners, words, flip)`; the loop of `meshBoxes` as the pattern; `cellHash` and `crossShift` (TypeScript in `core/placement.ts`; Task 6 generated `cellHash` in GLSL); `originMod`.
- Produces: `export function meshCross(p: PaddedSection, o: MeshOptions, b: MeshBuilder, t?: MeshTables): void` in `src/mesh/cross.ts`. Two quads a plant in the cutout pass (double-sided): face 6 from (1, z 1) to (7, z 7) eighths, face 7 from (1, z 7) to (7, z 1), both y 0-8; the plant's own voxel's light, `ao2` and `flags` 0.
- The shift is applied in the vertex shader after `vTexPos` is written, so coordinates and cell stay the block's own. Corners lie at 1/8 and 7/8, so `floor` of x and z names one block for all four, and the hash takes y 0.

- [ ] **Step 1: the failing tests**, `meshCross.test.ts`:
```ts
test('a fern is two sheets of its voxel, corner to corner, with its own light', () => {
  const b = createMeshBuilder();
  meshCross(paddedFromMap('@ 8 8 8\nF', { F: FERN }, { light: () => 0xA3 }), { ao: true, smoothLight: true }, b);
  const [p, q, ...rest] = quadsOf(b.view(1));
  expect(rest).toEqual([]);
  expect(p!.corners).toEqual([[65, 64, 65], [71, 64, 71], [71, 72, 71], [65, 72, 65]]);
  expect(q!.corners).toEqual([[65, 64, 71], [71, 64, 65], [71, 72, 65], [65, 72, 71]]);
  for (const [quad, face] of [[p!, 6], [q!, 7]] as const) for (const w of quad.words) {
    const f = unpackSolid(w);
    expect([f.face, f.layer, f.ao, f.sky, f.block, f.tint, f.variants, f.flags]).toEqual([face, FIRST_LAYER[TILE_ID.fern], 0, 10, 3, 1, 2, 0]);
  }
});
```

  And: a poppy's `tint` is 0; a torch, a leaf and a stone give nothing; plants in the 26 voxels around the section give nothing; passes 0 and 2 stay empty; `meshColumnPayload` of a column with one plant has 2 quads in pass 1 and no other difference. `ghost.test.ts`: a 1 × 1 × 1 fern builds 2 quads. `materials.test.ts`, on the terrain and ghost vertex shaders: the block of `if (pkS_face(data) >= 6u)` stands after `vTexPos = worldPos4.xyz;` and before `vViewPos = `, `vWorldPos = ` and the X-ray's collapse, and **inside it `gl_Position` is written again** (`gl_Position = ` stands once before the block and once in it: a shift without that moves nothing on screen); the shader holds `cellHash` with `HASH_M1` and `HASH_M2`.
- [ ] **Step 2:** FAIL (no module).
- [ ] **Step 3: implement the mesher.** `t.faceLayer ?? FACE_LAYER`, face 0's layer. Imported values through aliases.
- [ ] **Step 4: the shader.** `vertexPlace` (`common.glsl.ts:148`) declares `worldPos4` and `mvPos4` and already writes `gl_Position`, so the shift moves the first and makes the other two again. Right after it:

```glsl
vTexPos = worldPos4.xyz;                          // unshifted: the coordinates and the cell stay the block's own
if (pkS_face(data) >= 6u) {
  ivec2 at = ivec2(floor(worldPos4.xz)) + ivec2(originMod.xz);
  uint h = cellHash(ivec3(at.x, 0, at.y) & 1023);
  worldPos4.xz += (vec2(float(h & 255u), float((h >> 8u) & 255u)) / 255.0 - 0.5) / 2.0;
  mvPos4 = viewMatrix * worldPos4;
  gl_Position = projectionMatrix * mvPos4;
}
// then vViewPos, vWorldPos and the X-ray's collapse, as today
```

  In the fragment, faces 6 and 7 take `u = (fract(vTexPos.x) − 0.125) × 4/3`, `v = −vTexPos.y`, never turn, and are not clamped or wrapped by hand: `u` runs from 0 to 1 once. A ghost turned a quarter shows the sheets mirrored; that is accepted.
- [ ] **Step 5: the painters**, each under its sentence, 32 × 32, nothing wrapped, no pixel in the clear rows:

| Tile | The real thing | Clear rows | Covered |
|---|---|---|---|
| `short_grass` | A tuft of meadow grass: long arching blades behind, short bright ones in front, and a seed head or two | 0-3 | 25-45 % |
| `fern` | Fronds that arch out of one crown, a rib with paired leaflets that shorten towards the tip, one still curled | 0-3 | 25-45 % |
| `dandelion` | A flat rosette of toothed leaves, a hollow leafless stalk, and a head of many narrow rays | none needed | 20-40 % |
| `poppy` | Four papery petals round a dark heart on a thin hairy stalk, a nodding bud, leaves cut into slips | none needed | 20-40 % |

  Row 31 has covered pixels, or the plant floats. Targets: the flat colours. The sketches' variants differ by up to 14 in their means, so settle the three together to stay within 2. `painters.test.ts` PASSES.
- [ ] **Step 6: a look**, as in Task 17: a field of 12 × 12 of the four, from 2, 15 and 60 blocks, also with the eye 1,500 blocks away from the first origin and back: no plant moves, no row lines up, nothing hangs in the air, and none is cut at a section's edge.
- [ ] **Step 7:** `meshCross`, `ghost`, `materials`, `painters`, `shards` PASS; `npm run test:accept-textures` (four tiles); typecheck, arch; Select. Commit `feat(mesh): crossed plants (SP8a §4.6)`

### Task 21: Crossed plants: aiming, placing, breaking, washing away

**Files:**
- Create: `src/world/blocks/aimBoxes.ts`
- Modify: `src/player/raycast.ts` (`box`, `castRayFrom`), `src/render/selection.ts:157` (`outlineBounds`)
- Test: `test/unit/blockDefs.test.ts` (`aimBox`), `test/unit/raycast.test.ts`, `test/unit/selection.test.ts`, `test/unit/interaction.test.ts`, `test/unit/fluidStep.test.ts:1679-1761`

**Interfaces:**
- Consumes: the five states (Task 18); `boxOf(state, out: Uint8Array): boolean` (`provisionalBoxes.ts`); `crossShift(x, z, out)` (`core/placement.ts`).
- Produces, in `src/world/blocks/aimBoxes.ts`:
```ts
export const CROSS_HEIGHT: Uint8Array;            // by state, eighths: short grass and fern 7, dandelion and poppy 8, others 0
export function aimBox(state: number, x: number, z: number, out: Float64Array): boolean;   // eighths, x0 y0 z0 x1 y1 z1
```

  A `SHAPE` box state gives `boxOf`'s box; a cross state gives `[1, 0, 1, 7, height, 7]`, its x and z moved by 8 × `crossShift(x, z)`; others false. `castRay`, `castRayFrom` and `outlineBounds` keep their signatures.

- [ ] **Step 1: the failing tests.**
```ts
// blockDefs.test.ts
test('aimBox: a plant\'s box follows its shift, a torch keeps its own, a cube has none', () => {
  const d = new Float64Array(2);
  const b = new Float64Array(6);
  for (const [x, z] of [[0, 0], [5, -9], [-1025, 1023]] as const) {
    crossShift(x, z, d);
    expect(aimBox(FERN, x, z, b)).toBe(true);
    expect([...b]).toEqual([1 + 8 * d[0]!, 0, 1 + 8 * d[1]!, 7 + 8 * d[0]!, 7, 7 + 8 * d[1]!]);
  }
  expect(aimBox(TORCH, 5, -9, b)).toBe(true);
  expect([...b]).toEqual([3, 0, 3, 5, 5, 5]);
  expect([STONE, OAK_LEAVES, AIR].map((s) => aimBox(s, 0, 0, b))).toEqual([false, false, false]);
});
// raycast.test.ts
test('a plant is met by its own box, shifted as it is drawn', () => {
  const d = new Float64Array(2);
  crossShift(3, 0, d);
  const r = canned().set(3, 70, 0, FERN).set(4, 70, 0, STONE);
  const h = cast(r, EYE, [1, 0, 0], REACH_WALK);
  expect([h.x, h.y, h.z, h.face, h.state]).toEqual([3, 70, 0, FACE_WEST, FERN]);
  expect(h.px).toBeCloseTo(3 + 1 / 8 + d[0]!, 12);
  // Over its 7/8 the ray goes on to the stone behind.
  expect(hitOf(cast(r, [0.5, 70.95, 0.5], [1, 0, 0], REACH_WALK))![0]).toBe(4);
});
// selection.test.ts
test('outlineBounds: a plant\'s box, shifted', () => {
  const d = new Float64Array(2);
  const out = new Float64Array(6);
  crossShift(10, -5, d);
  outlineBounds(FERN, 10, 70, -5, out);
  [10 + 1 / 8 + d[0]!, 70, -5 + 1 / 8 + d[1]!, 10 + 7 / 8 + d[0]!, 70 + 7 / 8, -5 + 7 / 8 + d[1]!]
    .forEach((v, i) => expect(out[i]).toBeCloseTo(v, 12));
});
```

  - The zero-allocation test of the ray also runs over a cell with a fern.
  - `interaction.test.ts`: each of the four is placed on stone's top as its own state (67 to 70), holding no fluid; into water: `null`; into the walking body: placed, as a torch is; on a wall's side: placed (no support rule); oak leaves into water keep the water (`hold`), and into the body: `null`. Breaking each gives air; picking each gives its type name; a block aimed at a fern's top goes into the voxel above.
  - `fluidStep.test.ts`: the four join `test.each([['torch', TORCH], ['wall_torch', WALL_TORCH]])('takes a %s out…')`; `withFluid(FERN << 8, W)` is `(AIR << 8) | W`; `OAK_LEAVES` joins the ladder's test: standing and waterlogged.
- [ ] **Step 2:** `raycast.test.ts` FAILS (px 3, not the box's side). The tests in `interaction` and `fluidStep` should already pass, since the registry's tables decide them; one that fails is a wrong value from Task 18.
- [ ] **Step 3: implement.** `const box = new Float64Array(6)` and `AIM_BOX(s, x, z, box)` in place of `SHAPE_[s] === BOX_ && BOX_OF(s, box)` in both files, after the test for air. `aimBox` returns false first for cubes, the common case.
  Known and accepted: a plant may lean 1/8 of a block out of its voxel, and a ray that crosses only that sliver misses it.
- [ ] **Step 4:** the five files and `zeroAlloc` PASS, each alone. Select. Commit `feat(player): plants are aimed at, broken and washed away (SP8a §4.6)`

### Task 22: R1 for plants and glass; the X-ray stays flat

**Files:**
- Modify: `test/harness/refs.ts` (`bruteFaces`, `meshFaceCounts`, `revealFinalFaces`), `test/metrics/render.metric.ts` (a fixture inside `measure()`)
- Test: `test/unit/regionHarness.test.ts`, `test/unit/xrayPalette.test.ts`

**Interfaces:**
- Consumes: Task 19's leaf rules in `bruteFaces`; `meshCross` (Task 20); `createStore`, `packRevealEntry`, `setRevealTable` as `tableOf` and `handStore` use them in `test/unit/meshReveal.test.ts:445-500`.
- Produces: `bruteFaces(view, cx, cz, t?, listed?: (x: number, y: number, z: number) => boolean)`; `plantKey(lx, y, lz, face)`.

**Keys.** `faceKey` is `cell × 6 + face`, so faces 6 and 7 would be read as faces 0 and 1 of the next voxel. A sheet's key is `PLANT_KEYS + 2 × cell + (face − 6)`, with `PLANT_KEYS = 384 × 256 × 6 = 589,824`. All plant keys sort after the cubes', in the same `opaque` list. Anything that decodes a key with `% 6` must first ask whether it is under `PLANT_KEYS`.

- [ ] **Step 1: the failing tests**, `regionHarness.test.ts`, on a small hand-built store:
  - a fern beside a stone and one at a section's border: the mesh's keys equal the brute force's, two each, all ≥ 589,824; the stone's six faces stay visible;
  - a fern whose first sheet is left out of the mesh gives one missing key, and one drawn twice gives one hidden: the measure can fail;
  - `'glass beside water'`: the brute force hides the glass face towards an unlisted fluid, shows it towards a listed one, and hides glass towards ice (`GLASS`, `ICE`). Leaves show theirs always.
- [ ] **Step 2:** FAIL: `meshFaceCounts` throws on a position "not on a whole block".
- [ ] **Step 3: implement.** In `bruteFaces`, a `SHAPE_CROSS` state adds its two keys and takes no part in the cube rules, but its voxel's fluid is still looked at. For a cutout cube that is no leaf: hidden towards the same state, towards ice if it is glass, and towards a fluid unless `listed` says so. In the two mesh readers, faces 6 and 7 are handled before the test for whole blocks. States with a box (torch, ladder) stay outside `bruteFaces`' worlds, and its comment says so.
- [ ] **Step 4: the fixture of R1.** In `render.metric.ts`, `glassFixture()`: a 3 × 3 of columns, stone to y 60; a wall of glass and one of leaves across K's +x border; a spring's flow beside both, listed in K's table and in its neighbour's; the same without a table; ice against glass; the four plants, one at the border. Mesh it with `meshColumnPayload(s.neighborhood(0, 0), createMeshScratch(), o)`, with and without AO, once with no offset done and once with all done. Compare with `faceDiff`: `opaque` of `revealFinalFaces(p)` against the brute force with `listed` true for the flow not done, and `water` likewise. The differences add to `hidden` and `missing`, so `hiddenEmitted` and `visibleMissing` hold them at **0**. No new `metricTest`, no change to `thresholds.lock.json`.
  Check that it bites: with the mesher's fluid clause removed by hand, R1 reads more than 0; put it back.
- [ ] **Step 5: the X-ray's pin.** `xrayPalette.test.ts`: `XRAY_BIOME_COLORS.slice(0, 4)` is `['#6f86a6', '#4dff7a', '#ffb347', '#b05cff']`; `XRAY_FRAGMENT` and `xrayVertex('batch')` name none of `albedo`, `tintMap`, `climateMap`, `cellHash`.
- [ ] **Step 6:** both unit files PASS; `H npx vitest run --project metrics-fast test/metrics/render.metric.ts`: R1 0 in all five parts, R2 and R5 as in Task 14's reading. Select. Commit `test(metrics): R1 sees plants, leaves and glass beside a flow (SP8a §8)`

### Task 23: Painted pictures in the hotbar and the inventory. **Battery**

**Files:**
- Create: `src/ui/common/tileIcons.ts`, `test/unit/tileIcons.test.ts`
- Modify: `src/ui/world/buildHud.ts:27-33`, `src/ui/palette.ts:75-110`, their style sheet, `src/ui/world/worldPage.ts` (the painted tiles kept for :6124 and :6184), `test/harness/browserMap.ts` (`tileIcons.ts` in `NO_BROWSER_ROW`, beside `buildHud.ts`), `.github/scripts/unitShards.mjs` (heavy-a)
- Test: also `test/unit/buildHud.test.ts`, `test/unit/palette.test.ts`, `test/unit/shards.test.ts`

**Interfaces:**
- Consumes: `PaintedTiles` (level 0: `LAYER_COUNT` × 4,096 bytes); `FIRST_LAYER`, `TILE_NAMES`, `FACE_TEX`; `tilePixels(t, rgba, null)` (Task 8a), which resolves the mask; `Slot = { type, pinned } | { fluid } | { tool: 'emptyBucket' }`; `swatchColor(slot)`.
- Produces, in `src/ui/common/tileIcons.ts`:
```ts
export interface TileIcons { urlOf(slot: Slot): string | null }     // a data URL; null for buckets and before painting
export function iconTile(slot: Slot): TileName | null;
export function createTileIcons(painted: PaintedTiles | null): TileIcons;
```

- `null` falls back to `swatchColor`. `mountBuildHud(host, { hotbar, hud, locked, icons? })`, `mountPalette(host, { hotbar, requestLock, onClose, icons? })`.

- [ ] **Step 1: the failing tests**, `tileIcons.test.ts` with the DOM shim and a stubbed `canvas` that records `putImageData`:
  - `iconTile`: `grass_block` → `grass_top`, `oak_log` → `oak_log_end`, `stone` → `stone`, `sandstone` → `sandstone_top`, `torch` → `torch`, `ladder` → `ladder`, `fern` → `fern`, `oak_leaves` → `oak_leaves`; the three buckets → `null`; every placeable type gives a tile other than `missing`;
  - the pixels put on the canvas are variant 0 of that tile: for `stone`, `level0.subarray(4096 × FIRST_LAYER[id], …)` with alpha 255; the fern keeps its clear pixels;
  - `urlOf` twice for one type draws once; `createTileIcons(null).urlOf(…)` is `null`; a canvas without a 2D context gives `null`.
  - `buildHud.test.ts` and `palette.test.ts`: with `icons`, stone's element has the picture as its background and the class `pictured`; a bucket keeps `rgb(…)`; without `icons` today's expectations stand unchanged.
- [ ] **Step 2:** FAIL (no module).
- [ ] **Step 3: implement.** The up face for `SHAPE` cube, else the north face, of the type's default state. One 32 × 32 canvas, `toDataURL()`, kept by type. A swatch with a picture gets `style.background = 'center / cover no-repeat url("…")'`; `.pictured { image-rendering: pixelated; }`. Changing slot away from a block removes the class. Nothing is painted again and no worker starts.
- [ ] **Step 4: the page** passes `createTileIcons(painted)`, `painted` being what `setTiles` accepted, or `null` after a failure: flat squares then, as the world has flat blocks.
- [ ] **Step 5:** the four unit files, `worldPage.test.ts` (H), typecheck and arch PASS (`impactMap.test.ts` names `tileIcons.ts` if the browser map lacks it). A look at the inventory in headless Chrome: 61 blocks, no magenta, plants and glass readable on the dark panel. Commit `feat(ui): painted blocks in the hotbar and the inventory (SP8a §2.1)`
- [ ] **Step 6 (controller): the battery** (header), on the merged branch with 21 and 22 in it. Then `H node test/tools/uiSmoke.ts --skip-build`: green, 64 swatches.

### Task 24a: Review links and pictures

Alone on the laptop, after every other task is merged.

**Files:**
- Modify: `test/tools/uiSmoke.ts` (the `SP8A_*` of task 14, on the pattern of `SP7E_*`, :2282-2511 and :8362), `test/unit/uiSmoke.test.ts`, `test/tools/laptopParts.ts` (part L7 runs `--links sp8a`) with its test
- Create: `docs/superpowers/specs/assets/sp8a/links.examples.json`, `docs/superpowers/specs/assets/sp8a/review-textures-*.png`

**Interfaces:**
- Consumes: `SP8A_POSES`, `SP8A_NIGHT_VISION`, `sp8aShotFile(id)`, `SP8A_LINK_SET` (task 14); `linkShots(t, set)`, `linkActions`, `__wiTest.edit` and `.tool`, readings of kind `voxel` and `count` (`uiSmoke.ts`).
- Produces: eleven more poses in `SP8A_POSES` (17 in all), `SP8A_POSE_IDS`, `SP8A_ACTIONS`, `SP8A_READINGS`, `sp8aLink(id: Sp8aPoseId): string`, `SP8A_SHOTS`: the links the user gets in task 25.

- [x] **Step 1: the failing test.** `uiSmoke.test.ts`: the ids are task 14's six and the eleven below, in that order; the constants mirror `links.examples.json`; each PNG of `SP8A_SHOTS` exists in `assets/sp8a/` at 1400 × 900; every link with an action has a reading. FAIL: eleven ids missing.
- [x] **Step 2: the links.** All on seed 42. Find the exact poses, write them to `links.examples.json` with what each must show, and give every link with an action a reading that can fail.

| Id | Where | Action | Reading or look |
|---|---|---|---|
| `borderSavanna`, `borderTaiga`, `borderForest` | Task 17's three places | none | colours change without a line |
| `hillside` | a slope of grass sides seen from 10 and from 80 blocks | none | the fringe; no green dots, no grid |
| `leavesWater` | flat ground: leaves in and beside water | `edit`s | the leaves' voxel holds state 66 and water |
| `plants` | a field of the four | `edit`s, then a source beside it | at 0 s states 67-70; after the flow, air with water |
| `glassFlow` | a glass wall beside a spring's flow | `edit`s | the wall stands; the flow is seen through it |
| `abyssTorch` | an abyss cave, dark and with one torch | one torch | detail by the torch, dark elsewhere |
| `packedIce` | frozen peaks, 5120, −896 | none | the ice against the sky |
| `badlands` | the panorama's place, −1248, 2056 | none | the bands |
| `savannaAfar` | Task 17's savanna from afar | none | the biome is named at a glance |
- [x] **Step 3: the pictures.** `H npm run build`, then `H node test/tools/uiSmoke.ts --skip-build --links sp8a --shots <scratch dir>`; look at every picture before copying it. A red reading is a bug or a wrong place, and is never edited to match. `uiSmoke.test.ts` and `laptopParts.test.ts` PASS.
- [x] **Step 4: judge, in writing**, for the report and the user: packed ice near the sky's colour; the badlands' thin bands; the light floor and the abyss with textures. A new colour, a brighter abyss or another light floor is the user's to decide: give the picture and one recommendation, change nothing.
- [x] **Step 5: commit** `test(smoke): SP8a's review links (SP8a §11)`.

### Task 24b: The reviews' minor points in one batch, costs, panoramas

**Files:**
- Modify: `test/harness/fileCost.ts`, `public/panoramas/*`, and what the minor points name
- If needed (step 1): `src/render/materials/glsl/terrain.glsl.ts`, `src/textures/painters/core/mips.ts`, `test/unit/{materials,tilePaint}.test.ts`, `test/textures.lock.json`

**Interfaces:**
- Consumes: the controller's list of open minor points; the pictures of tasks 14, 17 and 24a (`hillside`).
- Produces: nothing new.

- [ ] **Step 1: the grass side from afar**, only for what task 14, task 17 (Step 6) or `hillside` shows. Take the pictures again after each remedy.
  - Green dots along the lower edge: for `grass_side` and `podzol_side`, clamp `fract(p.y)` to `[0.5 / 32, 1 − 0.5 / 32]` and sample with `textureGrad` and the derivatives of the unclamped `p`. The test in `materials.test.ts` pins the two layer ranges from `FIRST_LAYER`.
  - A line of another colour under the fringe in savanna: the smaller levels average grass and dirt before the tint, which computes up to 13 of 255 too much red there. In `mips.ts`, average an opaque tile's mask weighted by the pixel's linear red (`tilePaint.test.ts` first; fingerprints accepted again). That makes red exact and can add up to 18 of 255 of green in the dark forest, so compare both places, keep the better and say so to the user.
- [ ] **Step 2: the minor points, in one commit.** Every open one from the reviews of tasks 1 to 24a, each fixed or answered with one sentence. A fix that changes behaviour gets its test first. A fix that touches a painter ends with `npm run test:accept-textures` and the names of its tiles.
- [ ] **Step 3: the costs.** `FILE_COST` rows for `tintTexture`, `meshCross` and `tileIcons`, and task 14's rows read again, from the last CI run's logs. This file selects the whole suite; do not run it here, task 25 does.
- [ ] **Step 4: the panoramas**, last, since any change of look makes them old: `H npm run assets:panoramas` (SwiftShader, as the committed ones). Six pictures under 400 KB with the manifest's commit; look at each. `npx vitest run --project unit test/unit/panoramas.test.ts` PASS.
- [ ] **Step 5: two commits**: `fix(sp8a): the reviews' minor points`, `docs(sp8a): the panoramas with textures`.

### Task 25: Exit (controller)

**It ends before the merge.** Nothing here writes to `main`.

**Files:** the design ("As built"), the master (status lines), `CLAUDE.md`, `README.md`, `docs/backlog.md`, `docs/superpowers/specs/assets/sp8a/*.json`; code only for a fix.

**Interfaces:** consumes everything; produces the figures and the message for the user.

- [x] **Step 1: the whole-branch review** (superpowers:requesting-code-review), from the branch's start to HEAD, against the design, this plan and its Review Focus. Also: `git diff <start> HEAD -- test/goldens.json` is empty; `test/thresholds.lock.json` differs only by SP8a's start; `GENERATOR_VERSION` is 11 and `decorate` 3; nothing under `src/textures/` uses a refused function; every painter has its sentence; no name or e-mail in any file. Fixes come first, test-first, before anything is measured.
- [x] **Step 2: the laptop**, everything on one commit, EC check first, each part by itself with `node test/tools/laptopParts.ts <id>`, never under H:

| Parts | What | Must hold |
|---|---|---|
| L2, three times | Node's bench | P1's gates; `decorate.column` ≤ 1.30 × |
| L3, L4 | Chrome, 6 and 4 workers | first load ≤ 7,000 ms with 4; GPU ≤ 150 MB (expected 144-145); GPU time written beside Task 14's and the trial's; anisotropy read back as `ANISOTROPY`. The edit leg (`edit.frames.gpuMB`, 148.9 today, about 154.5 expected) is recorded, not gated |
| L5, L6 | flight, entering a world | their gates |
| L7 | the review links | every reading |
| FP1-FP7 | the full pass: `npm test`, the goldens and Bun, the full metrics, the smoke | all green, R1 0, R2 ≤ 0.85, 69/69 |

  FP1 to FP7 hold the goldens and the one full run of the metrics; neither is repeated. A failure that no task's Select ran is also a bug of the impact map. Over 147 MB, not over 150: D §7's lever (a 512 square) goes to the user as a proposal. Any gate red: **STOP**.
- [x] **Step 3: two cold CI passes**, one after the other has ended, once the branch is pushed:

```bash
gh cache list --ref refs/heads/sp8a/textures --key regions- --limit 100    # then gh cache delete <id> for each listed
gh workflow run ci.yml --ref sp8a/textures -f full=true
```

  Both walls ≤ **6:00**, all jobs green, 20 test jobs. Over it: move the slowest new unit file to the shortest shard and run a new pair; still over: **STOP** with the tables.
- [x] **Step 4: the gallery against the game, by hand.** The gallery's wall shows blocks (x, y, 0) from the south. In a new world on seed 42, with `__wiTest.tool`: cut the box (−1, −1, −1) to (6, 6, 6) at x and z near 0, and paste stone from (0, 0, 0) to (4, 4, 0). Fly to the south of it with night vision on. The 25 blocks show the variants and turns of `/?textures=stone`, one by one. Again at x + 1,024, and once with `deepslate` (variants, no turns). Both pictures side by side go to `assets/sp8a/gallery-wall.png`.
- [x] **Step 5: an old world.** Build `main` in a worktree of its own (task 17's `../wiv-sp8a-main`, or a new one), serve it on a free port with a fresh Chrome profile, make a saved world with coloured wool, a torch and some water, and note `__wiTest.worldHash()`. Stop that server, serve this branch on **the same port** with the same profile. The start screen shows no "older generator" badge; the world opens; the hash is equal; the wool has its new tones. (As read, the raw hash cannot be equal, and all the rest of it is: the design, §15.5.)
- [x] **Step 6: the other engine.** `?selftest=1` in Chrome and in Firefox on a preview: 69/69 and the IndexedDB contract. `/?textures` in both says "All tiles match the record". What no driver runs here in Firefox is left to the user, in writing. (Chrome done, 2026-12-30, and again on production; Firefox is left to the user in writing, the design §15.5, and blocks nothing.)
- [x] **Step 7: the documents as built.** The design: status, "As built" (the trial's set, each figure of Step 2 against its bound, CI's jobs, what differs from the text: the header's table "Where the plan leaves the design", the own targets of the grass side and the torches among it; what is open). The master: SP8a's entry and the parts table. `CLAUDE.md`: status, `?textures`, `test:accept-textures`, `--links sp8a`. `README.md`. `docs/backlog.md`: what the design's §12 sends to SP8b, SP8d and SP11, and what the user must still decide. `npx vitest run --project arch` PASS. Commit `docs(sp8a): textures as built`; the push's CI is green.
- [x] **Step 8: STOP for the user**, one message in Spanish. In it:
  - what they will see, with the pictures of the three borders, the biomes from afar, the leaves in water and the hotbar;
  - the exit's figures against their bounds, and anything that differs from what they approved (the torches, the glass and the ladder, with task 14's `side-*.png`, asked about by name);
  - what to try, **in Chrome and in Firefox**, with a link for each: `/?textures` (does it say that all tiles match?), the links of Task 24a, placing and breaking the five blocks, one of their own old worlds, and frame rate on a long flight;
  - what waits for their word: Step 4 of Task 24a, and the merge.

  **The merge needs the user's explicit go-ahead after this message.** What they said before the work started, or silence, is not it. Their words go into "As built" without a name. After their yes, the controller merges and checks production as SP7e did (its plan, Task 59, Steps 3, 4 and 7). (Done, 2026-12-30: the user's word, the merge and production are in the design, §15.5 and §15.7.)
