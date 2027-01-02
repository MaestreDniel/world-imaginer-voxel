/**
 * The SP2b §8 UI smoke test (not in CI): drives the ?map editor in headless Chrome through the DevTools protocol
 * with real pointer and key input, and checks each editor end to end through the page's DOM and its URL state.
 * Run it with `node test/tools/uiSmoke.ts [options]`: Node 24 strips the types, CDP runs over the global
 * WebSocket, and nothing is added to the dependencies.
 *
 * Processes (helpers in cdp.ts, shared with measureChrome.ts), as in mapLatency.ts: `npm run build`; its own
 * `vite preview --host 127.0.0.1 --port <P> --strictPort` on a free port P found by binding port 0 (never 5183), ready
 * only when that child prints its URL; its own headless Chrome with a temporary profile (in the OS temp directory or
 * --profile-dir; Chrome's singleton socket stays in $TMPDIR, whose path must be short), DevTools port 0 and WebGL2
 * through SwiftShader (`SWIFTSHADER_ARGS`, SP4a spec §9.6). At the end it stops only what it started and removes the
 * profile (downloads included).
 *
 * The page is 1400 × 900 CSS px at DPR 1. The steps, in order, each with its checks:
 * - selftest: `?selftest=1` matches every golden in a real module worker, and its IndexedDB section passes the KV contract;
 * - textures: `?textures` (SP8a spec §5) paints every tile, each matches `test/textures.lock.json`, and no page error
 *   comes; at 360 × 740 (`PHONE_VIEWPORT`, put back to `VIEWPORT`) neither the index nor a block's detail is wider than
 *   the window; a search for `oak_log` leaves only its card drawn;
 * - sounds: `?sounds` (SP8c1 spec §7.3) makes every sound within 120 s (`SOUNDS_MADE_MS`), each matches
 *   `test/sounds.lock.json`; a click on a step plays one sound, a click on a place starts its beds; a WAV of one second,
 *   written in the OS's temporary folder and given to the meadow by `DOM.setFileInputFiles`, is ready on its card and then
 *   sounds; at `PHONE_VIEWPORT` the page is no wider than the window; no page error;
 * - load: `?map` at seed 42, the default profile and view (0, 0, 64 blocks/px) settles its first preview;
 * - number: `rivers.gorgeDepth` typed in the Parameters tab;
 * - knot: a knot of `shape.offset` dragged in the spline drawer (one undo step; the statistics refresh);
 * - slider: the biome-size slider dragged from 5 to 8 (one undo step);
 * - box: the desert T interval typed in the Biomes tab (the share chart refreshes);
 * - profile: a switch to large_biomes with the modified draft: the inline confirmation, Switch, then the
 *   notice's Undo;
 * - presets: export to a real download, the JSON patch box applies {}, then the file is imported;
 * - undo/redo: Ctrl+Z through the whole history, then Ctrl+Shift+Z and Ctrl+Y back;
 * - reload: the draft, the controls and the stored layout come back;
 * - cut line: a two-click line on the map and its profile in the drawer's Cross-section tab;
 * - voxels: the tab's Voxels mode (SP3a spec §5.2): a fresh, non-empty slice, its legend (every registry state, water and
 *   the sea line: SP3c spec §6), the hover readout, back to Profile;
 * - tabs: ArrowRight, ArrowLeft, Home and End move the selection and the focus on both tab bars;
 * - rule: the Voxels mode on the mountain line (SP3c spec §6): its summary (`mountainSummaryOk`) and no column whose top
 *   is water (`surfaceWaterSamples`); the pointer on the top solid voxel of a sample (found in the slice image, not at a
 *   fixed height) shows the readout at once, then its surface rule id ` · rule root.…`;
 * - the Density tab (SP3d spec §6 steps 1-7), on that mountain page:
 *   - density tab: opened with the line drawn (the vertical plane), the field set to `density`; the slice hover and the
 *     node form's "value at the hover" (a `fieldProbe` job) agree;
 *   - density node: the `islands` const `root.b.x` edited from −1e6 to −10, committed by the blur of a click on the root
 *     row (no Enter): that one click selects the root; the slice's p1 becomes −10, its share below 0 (solidity) is
 *     unchanged;
 *   - density mute: the `terrain` tap muted from its row (0, under an add) while the root is selected with the field on
 *     `selected`: the selection stays on the root (a row's mute is a plain edit, §3.2), its slice changes and equals the
 *     `density` field's; the URL length with the edited tree;
 *   - density json: an unknown op typed at the islands tap's child: the issue `root.b.x: UNKNOWN_OP`, the session, URL
 *     and slice untouched; Escape reverts the buffer; the toolbar Undo twice: the start state, the default tree rows
 *     and a clean buffer;
 *   - density narrow: the viewport narrowed until the tab is 1,000 px wide (the Slice/JSON sub-tabs, "Slice" shown): a
 *     row selected there, then the JSON sub-tab: the node's highlighted text is inside the editor's view (§3.2, the
 *     scroll owed while the text was hidden), and stays there across a Slice/JSON switch; then at 850 px (the panel
 *     stacked under the map) "Edit in Density" shows the drawer in the window below the side panel, whose selected
 *     tab is clickable (`PANES_APART`; the SP6a user's check, finding 2);
 *   - density horizontal: the horizontal plane; a map click moves its centre (the square's centre cross follows on the
 *     map, a fresh draft arrives: the default tree's 128² horizontal slice at 2048 is refused by the work bound, SP6a
 *     §7.4, so the 32² draft stays with the notice); a cut line drawn while Density is shown keeps it shown;
 *   - density drag: the biome-size slider dragged 5 → 6, held, → 7: over the default (cave) tree nothing is drawn during
 *     the drag (SP6a §7.4, D13: the slice redraws on release), and the release draws the 32² draft it ended on;
 *   - density times: the browser wall times of the vertical 128² slice (a control change, and three tree edits, to the
 *     fresh 128²) and of the horizontal plane at extent 8192 (the same, to the fresh 32² draft and its refusal notice),
 *     and the URL length;
 * - preset profiles (SP3e spec §8): archipelago, amplified and floating_islands, each opened by URL
 *   (`mapHash({...START, profile, view})`) on its 1,024-block line along x centred on its golden window's centre
 *   (`sp3eWindow`, seed 42; the review slice is the line's middle half): the profile select shows it among the five
 *   ready profiles, the URL and the World tab name it, no page error, and the Voxels summary reports a ground top
 *   ≥ 250 (amplified), ≥ 193 (floating_islands) or water on the line (archipelago); floating_islands' line holds an
 *   island over ground whose top voxel takes a surface rule (D21 (b)), and its `islandMask` layer over 4096² blocks
 *   around the window (16 blocks/px) draws ≥ 2 colours; archipelago's `biome` layer there holds ocean and land colours;
 * - the 3D world (SP4a spec §9.6), on pages of their own:
 *   - start (SP5b spec §6.5): bare `/` shows the worlds menu's start screen (`START_BUTTONS`: New world, Load world,
 *     Settings, and the Map, Selftest and Textures links), nothing loading and no page error (`start.png`); `/#<seed 7's hash>`
 *     reads the same (a `#` hash changes nothing);
 *   - world: `/?rd=4` shows no start screen and reveals (`window.__wiWorld.revealed`, set by the page), with no page
 *     error (`world.png`); the canvas's `data-renderer` is the page's choice (`expectedRenderer`: RegionBatch where the
 *     browser has `WEBGL_multi_draw`, SP4b spec §8.6);
 *   - world-sound (SP8c1 spec §7.2, §7.4), at RD 4 inside a cave (the `worm` pose), read with `__wiTest.sound()`, the
 *     ambience set to make no pause (§5.6): after a click one context, one worker and, within 30 s, a bed; a placed
 *     block sounds. Every count but `played` is 0 after a forced fatal, after a lost WebGL context, and after a load
 *     that fails once the sound is there; with `createGain` broken in the live page an edit brings the sound's one
 *     notice, and the world's frames go on;
 *   - world-mesh: `?renderer=mesh` and `?renderer=batch` at RD 4 and two fixed cameras (`PARITY_VIEWS`: seed 42's
 *     spawn, and the ocean site over open water and a shore), in the capture mode (`&shot=1`: 08:00 paused, no HUD, no
 *     overlay), each read back after the reveal and three frames (`__wiWorld.frames`): the canvas's `data-renderer` is
 *     the forced one; per view, at most 1 % of the pixels may differ by more than 2/255 in a channel
 *     (`pixelDiffShare`); `world-mesh.png` and `world-mesh-water.png` are the RegionMesh images;
 *   - stream (SP4b spec §8.6): `/?rd=4&renderer=batch`, then `…=mesh` (`STREAM_RUNS`): `data-renderer` is the forced
 *     one; after the reveal a click on the canvas and W held for 4 s with real key input: the HUD's position moved
 *     more than 40 blocks (12 blocks/s × 4 s ≈ 47) and, within 5 s of releasing W, its `revealed` count grew, with no
 *     page error; then the Settings screen (G; SP5b spec §1.4, ruling P35), whose `#setting-rd` shows the RD in force,
 *     4, even with the batch run's 6 saved (rulings R8), and 6 chosen there: within 30 s the HUD shows `RD 6` and a
 *     larger `revealed`, with no navigation (a token set on `window` after the reveal is still there), and Esc closes it;
 *     `stream.png` and `stream-mesh.png`;
 *   - overlay (SP4c spec §8.6), `/?rd=4&renderer=batch&wiTest=1` at 1920 × 1080 (`OVERLAY_VIEWPORT`, put back to
 *     `VIEWPORT` at the step's end), through the page's test hook `window.__wiTest` (`?wiTest=1` only): the leak
 *     baseline before the first M (CDP's listeners on window and document, the session's listeners, the pending
 *     timers); M opens the map in full screen (one `canvas[data-renderer]`, the tiles within 5 s and the arrow at the
 *     camera with no edit, the Density tab's slice through "Edit in Density"); a click 300 px east of the arrow
 *     teleports (the camera within 1 block of the clicked point, y = min(400, max(surface, water) + 24), the map closed,
 *     the search's `at` rewritten, the revealed count falling then growing within 10 s); side by side (the 3D half the
 *     window, stored; the panel beside the map at 960 px, stacked at 800 px); live edits (`density.detailAmpHi`, Ctrl+Z,
 *     `climate.C`'s wavelength, the desert T bound; then Ctrl+Z and Ctrl+Y from the 3D with their notices), each with
 *     the stale count above 0 then 0 within 30 s; the pointer lock on the 3D half (W moves the camera with the map open,
 *     Esc gives the map the controls with the drawer open; skipped with the reason when refused); the leak check (the
 *     overlay closed through the hook: listeners, session listeners and timers equal the baseline, which holds the
 *     tool premounted hidden (SP6a, Task 48e); no tile request over 1 s; then the tool disposed: no tile request over
 *     1 s and fewer session listeners); a reload keeping side by side and the edits; a forced fatal with the map
 *     open (the overlay closed, the failure panel with "Copy details", no page error);
 *   - overlay-mesh, `…&renderer=mesh&wiTest=1`: the map in full screen, the teleport and the terrain Apply, side by side;
 *     both overlay steps print the in-world preview's `lastLatencyMs` from the toolbar (information only, §6.4);
 * - the saved worlds (SP5b spec §6.5), on the world `menus` creates, through the hook's saved-world parts (`?wiTest=1`:
 *   Create and Play navigate to `/?world=<id>` without it, so the smoke opens `savedWorldQuery(id)` itself):
 *   - menus: New world with seed smoke-7 and amplified → Create → the world reveals at `/?world=<id>`; back to `/`,
 *     Load world lists it first (its title names the preset and the seed), the list's time recorded
 *     (`__wiMenuListMs`); Rename to "Smoke world draft" (Enter), then to "Smoke world" with the Save button beside the
 *     field (SP5c spec §7.1); Settings from the start screen opens, Esc closes it;
 *   - save: 12 stone edits through the hook, a place (B, Enter), F to walk, T to ×10, `flushNow()`; `Page.reload`
 *     brings back every block, the place, the pose (`pose()` within 0.01), walking and the time speed; then one edit and
 *     a reload within 300 ms of its reply: whether it survived is recorded (the `pagehide` flush, spec §3.2), never
 *     gated;
 *   - crash: an edit, `flushNow()`, one more edit, CDP `Page.crash`; a new target on the world opens it with the first
 *     edit back (the second's outcome recorded); the new target becomes the steps' page;
 *   - two tabs (D7, D24): a second target on the same `?world` shows "This world is open in another tab" on the start
 *     screen; after the first target closes, the second opens it; `Page.reload` of its own target reopens it; the
 *     help's Worlds menu → Load world → Play the same world in the same target opens it;
 *   - export/import (§2.4, D15): the world with the hook, its clock paused (T), `flushNow()` and `worldHash()`; Load
 *     world's Export downloads `<name>.wiworld` (CDP's download behaviour, into the run's directory), Delete (confirmed
 *     in the notice row), Import with `DOM.setFileInputFiles` ("Imported '<name>'", a new id); the imported world opens
 *     with `worldHash()` equal; the file imported again and renamed "Older world" (for `modify`'s older-generator row);
 *     the file imported into a database of its own until Load world is taller than the window, which the wheel scrolls
 *     and whose Back is reached (ruling R14); the next steps run on the imported world;
 *   - places (§3.7, D12, D13): flying, a map click 300 px east, a look through the pointer lock when granted; B, a name
 *     typed and the blue swatch, Enter → "Place saved"; M → the Places tab lists both places and the first one's dot is
 *     drawn 300 px west of the arrow; its ↗ teleports to its pose within 0.01 (`pose()`, yaw and pitch included);
 *   - modify (§3.6, D10, D11): off at the open (`#map-modify` unchecked, `density.detailAmpHi` disabled, the titles
 *     shown for it and its label holding "Enable 'Modify terrain' to edit here" (SP5c spec §7.3), the map's Ctrl+Z
 *     inert); on, the notice row holds SP5c's Modify terrain notice (§7.2) and neither title the reminder; that
 *     parameter typed: "Backup saved as 'Smoke world (before the change)'", then applied; off
 *     again, Ctrl+Z leaves it; `markOlderGenerator` on "Older world"; Load world lists the copy with "automatic copy"
 *     and "Older world" with "older generator";
 *   - settings-world (§1.4, D9): G opens the Settings over the world, its two tabs; the field of view 80 with the arrows
 *     on the focused slider applies to the camera (`fov()`); Esc closes it, then T and H/H reach the world; G again,
 *     its Close button, then T reaches the world (no hidden control keeps the world's keys);
 *   - select (SP5c spec §10.8): a house through the hook; Q, the corners, Ctrl+C; Ctrl+V, one turn, the paste; Ctrl+Z,
 *     Ctrl+Y; N moves a floating copy onto the ground; a reload, Ctrl+V again; the turned house's ghost, its water too
 *     (`selectChecks`);
 * - caves (SP6a spec §10.9), `/?rd=4&renderer=batch&wiTest=1` at the entrance's review pose (`CAVE_POSES`, the
 *   committed `assets/sp6a/caves.examples.json`, opened at its corner `CAVE_AT`) pitched 20° up: X shows the strip at
 *   every depth, the F3 HUD's line, and a sky pixel reads the clear colour #0b0e14 (the sky and the terrain hidden);
 *   PageDown gives 32 blocks around the eye, Home every depth; L turns night vision on, the Settings checkbox follows, stored and kept across a reload,
 *   and L turns it off; side by side at 1920 × 1080 (the panel beside the map), the world's map has the Caves tab after
 *   Presets, "Cave slice" opens the Density tab with the horizontal `caves` field and its 128² slice in view without
 *   scrolling anything, "Cave parameters"
 *   shows `caves.cheese.offset`, typed 0.5 → 0.45 it regenerates live (the stale count above 0, then 0) and Ctrl+Z
 *   restores it; with Lowest y focused at 0, PageDown moves only the slider; at 1600 × 900 (the panel stacked under
 *   the map) "Cave slice" shows the drawer in the window below the side panel and scrolls the slice into view under
 *   the stacked tree and form, and "Cave parameters" still works with the drawer open (`cavesChecks`, `PANES_APART`,
 *   `SLICE_IN_VIEW`; the SP6a user's check, finding 2 and R32 c); then SP6b's (SP6b spec §12.8, `caveBiomeChecks`): at
 *   the lush review pose (`LUSH_POSE`) X, then C: the strip ends "· by cave biome" with the biome legend, C's notice and
 *   the HUD's line follow, and `XRAY_BIOME_PIXEL` reads the lush colour, which it did not by cave type; the F3 HUD and
 *   the strip apart full screen in both modes; moss_block copied with Ctrl+C and pasted with Ctrl+V (C with Ctrl is
 *   copy only); over the lush pose, side by side at 1920 × 1080 and 1280 × 720, the Caves tab's Colour by in step with
 *   C and turning the strip, the HUD and the strip apart in both modes (`HUD_STRIP_VIEWS`, Review Focus 5), "Cave
 *   slice" by cave biome opening the horizontal `biome3d` slice, "Nearest lush cave" moving the camera to its hit;
 *   `?map`'s caveBiome layer on `CAVE_MAP`, its y field drawing the lush colour at the canvas centre; `cave_heavy` in
 *   the map's profile select and New world's preset select, and its world generating;
 * - water (SP7a spec §13.9), at SP7a's review poses (`SP7A_POSES`' `coastFancy`, `underwater` and `lavaPool`, from the
 *   committed `water.examples.json`), each on its profile's world at RD 4 on batch with the hook: at `coastFancy` G
 *   opens the Settings, whose Water row is in step with the setting (the stored tier, else Fancy), a change of tier is
 *   stored and live (the mean of a box of far water, `WATER_TIER_BOX`, moves by more than 8 with no reload) and the row
 *   follows it, both ways (`waterTierChecks`); in the capture mode, the centre pixel at `underwater` raised 8 blocks
 *   (the surface reading), then at `underwater` (blue channel dominant, the fog on), then after Space raised the eye
 *   over the surface (back within 8 of the surface reading, the fog off; `underwaterChecks`); in the lava pool
 *   (`lavaSliceQuery`) X's kinds' legend and C's biome legend end with Flooded and Lava, and "Cave slice" cuts the pool,
 *   its legend listing lava (`lavaLegendChecks`);
 * - reveal (SP7b spec §8, §13.6, §19): on the start screen (`/`), Settings shows the Simulation distance row offering
 *   2 … the stored RD ("Default (6)" first; 2 stored from there); at `SIM_LIVE_POSE` at RD 8 (`simLiveQuery`) the row
 *   offers 2 … 8 reading 2, no reveal starts at sim 2, 8 picked starts one with no reload (live), the RD 6 and back
 *   rebuild it to 2 … 6 and 2 … 8 with 8 restored (in step), and the explicit 6 shows as "Default (6)"
 *   (`revealSettingsChecks`); at `waterfall1` at RD 4 in the capture mode (`fallPageQuery`) the fall's pixel column
 *   under the outlet (`fallPixels`, from its link's eye at the page's FOV, `__wiTest.fov()`) reads dry on the first frame after the lift and water once the
 *   reveals ended, SwiftShader's tolerance (`revealFallChecks`); a world created in the menu (seed 42, amplified),
 *   teleported to `waterfall1`'s eye and reloaded opens at its saved pose with `revealActive()` 0 once the loading
 *   screen's fade ends and on every frame for `SIM_IDLE_MS` after: no fall partial (rulings R22, `revealOpenedChecks`);
 * - sim (SP7c spec §12.4, §13.1): at SP7c's `lakeRim` link at RD 4 (`simStepQuery`), once the reveals are idle, the
 *   rim broken through the hook's edit (`SP7C_ACTIONS`, reply 'ok'): a `ticked` post with changes follows within
 *   `SIM_TICKED_MS` (`__wiTest.simTicked()` rises), then the HUD's sim line matching `SIM_HUD_RE` within `SIM_HUD_MS`
 *   (`simChecks`);
 * - console: no exception, console error or failed load, except the known favicon.ico 404 and Chrome's notice that it
 *   blocked a world page's `beforeunload` prompt when a step left it (`leaveGuardLog`); every step ran.
 * With --shots DIR it then writes the spec §12 screenshots into DIR, at seed 42 from a newly loaded page (the
 * repository keeps them re-saved as 256-colour palette PNGs, as SP1 and SP2a did), then the Voxels mode on the
 * mountain line (SP3b spec §7: `cross-section-voxels-mountain.png`; the line text is checked, the slice summary must
 * show a ground top above y 200, and no column's top may be water: the aquifer water of its caves, which the Voxels mode
 * shows since SP7a spec §10.2, is allowed) with the pointer on the rule step's top voxel and its readout
 * showing the surface rule id (SP3c spec §6, §9: "a Voxels-mode screenshot with a hover rule id"), and last the
 * Density tab on the same line with the drawer at its tallest (SP3d spec §6 step 7, §11's review):
 * `density-vertical-hover.png` (the vertical density slice, the pointer on a ground voxel: the readout and the form's
 * value at the hover agree), `density-muted-terrain.png`, `density-broken-json.png` (the issue line, the world
 * untouched), `density-horizontal-8192.png` and `density-stacked-800.png` (the viewport narrowed until the tab is
 * 800 px wide: the stacked layout), and last the SP3e preset shots (spec §8, committed to `assets/sp3e/`):
 * `preset-archipelago.png`, `preset-amplified.png` and `preset-floating_islands.png` (the Voxels mode on each preset's
 * line, the drawer at its tallest, the pointer on a top voxel — floating_islands' on the ground under an island), then
 * `preset-archipelago-map.png` (`biome`) and `preset-floating_islands-islandMask.png` (`islandMask`): 4096 × 4096
 * blocks centred on the window at 16 blocks/px, a 256 × 256 px clip of the map.
 * The `textures` step saves `gallery.png` (the whole page, joined from bands of at most 4096 px: `PAGE_BAND_PX`; no band
 * may repeat another, and the last block's card must read in it as it does in the window) and `gallery-phone.png` (the window at
 * 360 × 740); the `sounds` step `sounds.png` and `sounds-phone.png`.
 * The 3D steps save `start.png`, `world.png`, `world-mesh.png`, `world-mesh-water.png`, `stream.png`,
 * `stream-mesh.png`, `review-overlay-full.png` and `review-overlay-split.png` (SP4c spec §8.7, 1920 × 1080) into DIR as
 * they run, with --shots only; so do the saved-world steps with SP5b's seven (`SP5B_SHOTS`, spec §6.7, 1400 × 900):
 * `review-start.png` and `review-new-world.png` (menus), `review-place-dialog.png` and `review-map-places.png`
 * (places), `review-load-world.png` (modify) and `review-settings-graphics.png` and `review-settings-controls.png`
 * (settings-world). Only those seven are committed, in `assets/sp5b/` (ruling P48). SP5c's five (`SP5C_SHOTS`, spec
 * §10.10, 1400 × 900) follow: `review-rename-save.png` (menus), `review-modify-notice.png` (modify), and
 * `review-selection.png`, `review-ghost.png` and `review-rotated-paste.png` (select, a scene built in front of the
 * camera after the step's checks); only those five are committed, in `assets/sp5c/`. SP6a's fourteen (`SP6A_SHOTS`,
 * spec §10.10, 1400 × 900) close the `caves` step, each at its review pose (`caveShots`); all are committed, in
 * `assets/sp6a/`. SP6b's ten (`SP6B_SHOTS` but the bottom before the floor, SP6b spec §12.8, 1400 × 900) follow them
 * (`caveBiomeShots`, at `SP6B_POSES` on each pose's profile); with the eleventh, from a 441b67d build, all are
 * committed in `assets/sp6b/`. SP7a's twenty (`SP7A_SHOTS`, SP7a spec §13.9, 1400 × 900) close the `water` step
 * (`waterShots`): one at each review link (`sp7aPose`: its eye at its corner `SP7A_AT` on its profile, at RD 12), the
 * X-ray at `floodedUnderSea`, the caves slice through its voxel and the two water tiers at `coastFancy`; all are
 * committed, in `assets/sp7a/`. SP7b's (`SP7B_SHOTS`, SP7b spec §13.6, 1400 × 900) close the `reveal` step
 * (`revealShots`, each page at its link's place at RD 12 in the capture mode, `sp7bShotQuery`): per fall link a
 * sequence at 0, 2, 5 and 12 s after the loading screen lifts (`lavaFall` at 0, 15, 40 and 70 s), `springNotch` at 0
 * and 2 s, then once the reveals ended Fast and Fancy at the coast links, the flooded cave's two poses and
 * `springNotch`, and one shot at each other link; all are committed, in `assets/sp7b/` (the step's two frames of
 * `waterfall1`'s fall, `reveal-fall-dry.png` and `reveal-fall-water.png`, are not). SP7c's (`SP7C_SHOTS`, SP7c spec
 * §13.1, 1400 × 900) close the `sim` step (`simShots`, each page at its link's place at RD 12 in the capture mode,
 * `sp7cShotQuery`, the cave links with night vision): once the stream settled and the reveals ended, the link's action
 * replayed through the hook (`SP7C_ACTIONS`, each edit at its `afterS`) and a shot at each second of its sequence after
 * the first edit (`SP7C_SEQUENCES`: `lakeRim` 0, 15, 60 and 180 s; `springFall` 5, 25 and 45 s; …), `lakeBySea`'s one
 * shot, every time simulated (the sim's ticks at 20 per second, `simSecondsAt`, not the wall clock); all are committed,
 * in `assets/sp7c/`. SP7d's (`SP7D_SHOTS`, SP7d spec §12.1, 1400 × 900) follow them in the `sim` step (`linkShots`,
 * `simShots`' form at `sp7dShotQuery`, the caves with night vision): each link's action replayed through the hook
 * (`SP7D_ACTIONS`: an edit through `__wiTest.edit`, a take through `__wiTest.take`, each reply checked, `bucketPlain`'s
 * take on the lake refused `'permanent'`) and a shot at each second of its sequence (`SP7D_SEQUENCES`: `smallCave` 0,
 * 60 and 120 s; `bucketPlain` 0, 10 and 20 s; …), `lakeBySea`'s one shot; all are committed, in `assets/sp7d/`.
 * SP7f's (`SP7F_SHOTS`, SP7f spec §12, 1400 × 900) follow them through the same `linkShots` at `sp7fShotQuery`
 * (`SP7F_ACTIONS`, `SP7F_SEQUENCES`: `seam` 0 and 30 s, `bigRim` 0, 25 and 60 s, `floatingBreak` 0 and 60 s,
 * `springFall` 5, 25 and 45 s, one shot at each other link); all are committed, in `assets/sp7f/`.
 * SP7e's review links (`SP7E_SHOTS`, SP7e spec §20, 1400 × 900) come last through the same `linkShots` at
 * `sp7eShotQuery`: their actions also cut or fill a box as one tool step (`__wiTest.tool`) and undo it (Ctrl+Z), and
 * each link has readings that must hold (`SP7E_READINGS`): voxels, counts, a box as it was before, and what a current
 * does to the feet (that one under the pointer lock: "not tested here" when headless Chrome does not grant it).
 * Without --shots, `lavaSmall`'s frame times and column meshes a second are recorded too (`SP7E_FRAMES_S`). Their
 * pictures are committed in `assets/sp7e/`. `--links sp7e` runs these links and readings alone, with or without
 * --shots, and no other step: the whole `--shots` run no longer fits in 6 GB. SP8a's 17 links (`SP8A_POSES`, SP8a spec
 * §9, §11) run only by `--links sp8a`, after the `textures` step: `gallery.png` and `SP8A_SHOTS`, at noon; four of them
 * edit the world (`SP8A_ACTIONS`) and have readings (`SP8A_READINGS`), checked with or without --shots. The committed
 * pictures (`assets/sp8a/`) were taken by the same steps on the laptop's Iris Xe, headless; this file draws on SwiftShader.
 * SP8b1's 17 links (`SP8B1_POSES`, SP8b1 spec §10) run only by `--links sp8b1`: each has readings (`SP8B1_READINGS`), two
 * edit the world (`SP8B1_ACTIONS`), one is shot with the X-ray on, and the cut line through ores comes last.
 * SP8c1's 10 links (`SP8C1_POSES`), to be listened to, run only by `--links sp8c1`, outside the capture mode, which is
 * silent: each has voxels to read and, after a click, how many beds of its place sound (`SP8C1_READINGS`).
 * Every command to a page is bounded (`guardedCdp`, SP6a ruling R16): a page-side wait by its own time plus a minute,
 * any other command by 5 minutes, and every command in flight fails at once when the page's renderer crashes
 * (`Inspector.targetCrashed`), so a dead renderer fails its step with a message instead of hanging the smoke.
 * Options: --skip-build, --profile-dir DIR, --shots DIR, --links sp7e|sp8a|sp8b1|sp8c1. The exit code is 0 only when every check passes.
 */
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  connect, freePort, ignoredLog, npmBuild, ROOT, running, sleep, startChrome, startPreview, stopStarted, type Cdp, type ChromeHandle,
} from './cdp.ts';

export const VIEWPORT = { width: 1400, height: 900 } as const;
/** BIOME_SIZE_SCALE[7]: biome-size position 8 (src/ui/map/biomeSize.ts; a unit test keeps them equal). */
export const SIZE_8 = 2.29739670999407;
const SETTLE_MS = 30000;

// ---------------------------------------------------------------- pure parts (unit-tested)

export interface MapUrlView { readonly x: number; readonly z: number; readonly bpp: number; readonly layer: string }
export interface MapUrlState { readonly v: 1; readonly seed: string; readonly profile: string; readonly patch: unknown; readonly view: MapUrlView }

/** JSON with object keys sorted at every level (the page's canonical JSON for the values the smoke test uses). */
export function canonicalJson(v: unknown): string {
  if (v === null || typeof v !== 'object') return JSON.stringify(v);
  if (Array.isArray(v)) return `[${v.map(canonicalJson).join(',')}]`;
  const o = v as Record<string, unknown>;
  return `{${Object.keys(o).filter((k) => o[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${canonicalJson(o[k])}`).join(',')}}`;
}

export const sameJson = (a: unknown, b: unknown): boolean => canonicalJson(a) === canonicalJson(b);

/** The URL fragment the page writes for `s` (without the '#'). */
export function mapHash(s: MapUrlState): string {
  return Buffer.from(canonicalJson(s), 'utf8').toString('base64url');
}

/** The state in a `?map` URL fragment (with or without the '#'), or null when it is not one. */
export function readMapHash(hash: string): MapUrlState | null {
  try {
    const j = JSON.parse(Buffer.from(hash.replace(/^#/, ''), 'base64url').toString('utf8')) as Partial<MapUrlState> | null;
    return j !== null && typeof j === 'object' && j.v === 1 && typeof j.seed === 'string' && typeof j.profile === 'string' && typeof j.view === 'object' ? j as MapUrlState : null;
  } catch {
    return null;
  }
}

/**
 * The number of goldens in test/goldens.json: every key of the build, which `?selftest=1` recomputes (SP3a spec §6.4;
 * this tool runs under plain Node and cannot import `src/` to count `allGoldenKeys()`).
 */
export function goldenCount(goldensJson: string): number {
  const entries = (JSON.parse(goldensJson) as { entries?: unknown }).entries;
  if (entries === null || typeof entries !== 'object') throw new Error('goldens.json has no entries object');
  return Object.keys(entries).length;
}

/** True when the selftest page's summary reports all `count` goldens matching. */
export function selftestAllMatch(summary: string, count: number): boolean {
  const m = /^✓ all (\d+) goldens match/.exec(summary);
  return m !== null && Number(m[1]) === count;
}

/**
 * The KV contract's cases (`KV_CONTRACT.length` in `src/persist/kvContract.ts`; this tool cannot import `src/`, so a unit
 * test keeps them equal), which `?selftest=1`'s IndexedDB section runs on `IdbKV` (SP5b spec §6.4; the ninth, the
 * clipboard's typed arrays in `meta`, SP5c spec §10.7; the tenth, `wi10` v2's `historySteps`, SP5c spec §5).
 */
export const KV_CONTRACT_CASES = 10;
/** The IndexedDB section's line is written and no longer reads `running…`. */
export const KV_SELFTEST_DONE = `(() => { const e = document.querySelector('#selftest-kv'); return e !== null && !e.textContent.endsWith('running…'); })()`;

/** The window of a small phone, at which the gallery must not scroll sideways (SP8a spec §5). */
export const PHONE_VIEWPORT = { width: 360, height: 740 } as const;

/** How long `?sounds` may take to make every sound. */
export const SOUNDS_MADE_MS = 120_000;

/** The tallest band of a page captured at once: a capture past 8192 px repeats its first 8192 rows, with no error. */
export const PAGE_BAND_PX = 4096;

/** The bands a page of `height` px is captured in, top to bottom: all of one height, but the last may be shorter. */
export function pageBands(height: number): Array<{ readonly y: number; readonly height: number }> {
  if (!Number.isInteger(height) || height < 1) throw new RangeError(`a page of ${height} px`);
  const count = Math.ceil(height / PAGE_BAND_PX);
  const step = Math.ceil(height / count);
  return Array.from({ length: count }, (_, i) => ({ y: i * step, height: Math.min(step, height - i * step) }));
}

/** The pairs of bands (RGBA, of one width) that show the same picture over the rows both have. */
export function repeatedBands(bands: readonly Uint8Array[]): Array<readonly [number, number]> {
  const out: Array<readonly [number, number]> = [];
  bands.forEach((b, j) => {
    for (let i = 0; i < j; i++) {
      const n = Math.min(bands[i]!.length, b.length);
      if (Buffer.compare(bands[i]!.subarray(0, n), b.subarray(0, n)) === 0) out.push([i, j]);
    }
  });
  return out;
}

/** True when the selftest page's IndexedDB line reports all `count` contract cases passing. */
export function kvSelftestPassed(line: string, count: number): boolean {
  return line === `IndexedDB contract: ${count}/${count} passed`;
}

/** A surface-rule id (SP3c spec §3.1): `root`, then `.rules[k]` and `.then` steps. */
const RULE_ID = String.raw`root(?:\.rules\[\d+\]|\.then)*`;
const VOXEL_READOUT = String.raw`\(-?\d+, -?\d+, -?\d+\) · (?:[a-z][a-z0-9_]*(?:\[[a-z0-9_=,]+\])?|unknown state \d+) · (?:no fluid|[a-z0-9 ]+, level [0-7](?: \(source\))?(?:, falling)?) · point \d+, \d+\.\d blocks from A`;

/**
 * The Voxels mode's hover readout: `(x, y, z) · block · fluid · point i, D blocks from A` (SP3a spec §5.2), with the
 * optional hover rule suffix ` · rule …` (the probe runs), ` · rule none` or ` · rule <rule id>` (SP3c spec §6).
 */
export function voxelReadoutOk(text: string): boolean {
  return new RegExp(`^${VOXEL_READOUT}(?: · rule (?:…|none|${RULE_ID}))?$`).test(text);
}

/** The rule id a Voxels readout ends with (` · rule root…`), or null while it waits, for none, or without one. */
export function voxelRuleId(text: string): string | null {
  const m = new RegExp(`^${VOXEL_READOUT} · rule (${RULE_ID})$`).exec(text);
  return m === null ? null : m[1]!;
}

/**
 * The Voxels legend's labels the page must show (SP3c spec §6): every state of the state-id lock (`test/stateIds.lock.json`,
 * the canonical keys) in state-id order, then the water and the sea-level keys. Throws when the lock's ids are not 0 … n − 1.
 */
export function voxelLegendLabels(stateIdsLockJson: string): string[] {
  const lock = JSON.parse(stateIdsLockJson) as Record<string, number>;
  const keys = Object.keys(lock).sort((a, b) => lock[a]! - lock[b]!);
  if (!keys.every((k, i) => lock[k] === i)) throw new Error('the state-id lock\'s state ids are not 0 … n − 1');
  return [...keys, 'water, darker with depth', 'sea level 63'];
}

/** Air's colour in the Voxels slice image (`VOXEL_COLORS.sky`; a unit test keeps them equal). */
export const SKY_RGB = [168, 204, 255] as const;

/**
 * The row (0 at y 319) of the top solid voxel of one sample column of the slice image, given as its 384 RGBA pixels top
 * down (`getImageData(i, 0, 1, 384).data`): the first pixel that is not air's colour (on a dry line, the column's ground
 * top), or null when the column is all air.
 */
export function groundTopRow(column: ArrayLike<number>): number | null {
  if (column.length !== 4 * 384) throw new Error(`a sample column of the slice image is 384 RGBA pixels, not ${column.length} bytes`);
  for (let row = 0; row < 384; row++) {
    const k = 4 * row;
    if (column[k] !== SKY_RGB[0] || column[k + 1] !== SKY_RGB[1] || column[k + 2] !== SKY_RGB[2]) return row;
  }
  return null;
}

/** The sample the rule step and the mountain screenshot hover: 40 % of the line's 512 samples. */
export const RULE_SAMPLE = 205;

/**
 * The page point (CSS px) at the centre of the cell (sample i, image row `row`, 0 at y 319) of the 512 × 384 Voxels
 * slice image drawn in `box` (the `.cs-voxels` canvas's box).
 */
export function sliceCellPoint(box: { readonly x: number; readonly y: number; readonly width: number; readonly height: number }, i: number, row: number): [number, number] {
  if (!Number.isInteger(i) || i < 0 || i > 511 || !Number.isInteger(row) || row < 0 || row > 383) throw new RangeError(`sliceCellPoint: cell (${i}, ${row}) outside the 512 × 384 slice`);
  return [box.x + ((i + 0.5) * box.width) / 512, box.y + ((row + 0.5) * box.height) / 384];
}

/** The Voxels mode's summary of a non-empty slice: `ground top y LO to HI · …water…`. */
export function voxelSummaryOk(text: string): boolean {
  return /^ground top y -?\d+ to -?\d+ · (?:no water|water on \d+\.\d % of the line, up to \d+ deep)$/.test(text);
}

/**
 * The Voxels mode's summary of the mountain line (SP3b spec §7, §11): the format of `voxelSummaryOk` and a ground top
 * above y 200 (the review mountain's `topMax` > 200, as `reviewSlices.test` requires). SP3b's "no water" no longer
 * holds: since SP7a the Voxels mode shows the aquifer water of caves (SP7a spec §10.2), and the line's caves hold some
 * ("water on 2.9 % of the line, up to 20 deep", y 109-178 under tops 134-257). That the line stays dry on top (no sea,
 * lake or river on it) is `surfaceWaterSamples`' check on the slice image.
 */
export function mountainSummaryOk(text: string): boolean {
  const m = /^ground top y (-?\d+) to (-?\d+) · /.exec(text);
  return m !== null && voxelSummaryOk(text) && Number(m[2]) > 200;
}

/** A cut line's ends, as the cross-section's line text writes them. */
export interface Segment { readonly ax: number; readonly az: number; readonly bx: number; readonly bz: number }

/** The segment of the cross-section's line text `A (ax, az) → B (bx, bz) · N blocks`, or null. */
export function parseSegment(text: string): Segment | null {
  const m = /^A \((-?\d+), (-?\d+)\) → B \((-?\d+), (-?\d+)\) · [\d ]+ blocks$/.exec(text);
  return m === null ? null : { ax: Number(m[1]), az: Number(m[2]), bx: Number(m[3]), bz: Number(m[4]) };
}

/**
 * The mountain line of the Voxels-mode screenshot (SP3b spec §7 uiSmoke, §11): the review slices' mountain site
 * (`test/harness/reviewSlices.ts`, a highland row with σ > 8 found by a scan; a unit test keeps them equal), from
 * A (−1664, 8) to B (−640, 8), clicked at ± 256 CSS px around the centre of a view at 2 blocks/px.
 */
export const MOUNTAIN_LINE = {
  view: { x: -1152, z: 8, bpp: 2, layer: 'relief' },
  a: [-1664, 8],
  b: [-640, 8],
} as const satisfies { readonly view: MapUrlView; readonly a: readonly [number, number]; readonly b: readonly [number, number] };

// ---------------------------------------------------------------- the draft presets (SP3e spec §8)

/** The page's start state: seed 42, the default profile, view (0, 0, 64 blocks/px) on the biome layer. */
export const START: MapUrlState = { v: 1, seed: '42', profile: 'default', patch: {}, view: { x: 0, z: 0, bpp: 64, layer: 'biome' } };

/** The draft presets, in `PROFILE_IDS` order (a unit test keeps them equal to `WINDOW_PRESETS`). */
export const SMOKE_PRESETS = ['archipelago', 'amplified', 'floating_islands'] as const;
export type SmokePreset = (typeof SMOKE_PRESETS)[number];

/** The profile select's options from SP6b: every ready profile in `PROFILE_IDS` order (`profileOptions()`; a unit test keeps them equal). */
export const READY_PROFILES = ['default', 'large_biomes', 'archipelago', 'amplified', 'floating_islands', 'cave_heavy'] as const;

/**
 * Each draft preset's golden window centre block on seed 42 (`sp3eWindow(p).centreX`, `.centreZ` of
 * `src/metrics/sp3eGoldens.ts`; this tool runs under plain Node and cannot import `src/`, so a unit test keeps them equal).
 */
const PRESET_CENTRES = new Map<SmokePreset, readonly [number, number]>([
  ['archipelago', [128, -128]],
  ['amplified', [-640, 0]],
  ['floating_islands', [-768, -1408]],
]);

/** A cut line the smoke draws: the map view it is drawn on and its ends A and B (blocks). */
export interface SmokeLine { readonly view: MapUrlView; readonly a: readonly [number, number]; readonly b: readonly [number, number] }

/** The window centre block of a draft preset (seed 42). */
export function presetCentre(preset: SmokePreset): readonly [number, number] {
  const c = PRESET_CENTRES.get(preset);
  if (c === undefined) throw new RangeError(`${String(preset)} is not a draft preset`);
  return c;
}

/**
 * A preset's smoke line (SP3e spec §8 "The line"): 1,024 blocks along x centred on its window centre, drawn as the
 * mountain line is (± 256 CSS px around the centre of a view at 2 blocks/px on the relief layer); the review slice's
 * 512 blocks are its middle half.
 */
export function presetLine(preset: SmokePreset): SmokeLine {
  const [x, z] = presetCentre(preset);
  return { view: { x, z, bpp: 2, layer: 'relief' }, a: [x - 512, z], b: [x + 512, z] };
}

/** The URL state opening `profile` at `view`: the start state with that profile (`mapHash({...START, profile, view})`). */
export function presetState(profile: string, view: MapUrlView): MapUrlState {
  return { ...START, profile, view };
}

/** The highest ground top of a Voxels summary `ground top y LO to HI · …`, or null when the text is not a summary. */
export function summaryTopMax(text: string): number | null {
  const m = /^ground top y (-?\d+) to (-?\d+) · /.exec(text);
  return m === null || !voxelSummaryOk(text) ? null : Number(m[2]);
}

/** The lowest highest-ground-top each preset's Voxels summary must report on its line (SP3e spec §8; none for archipelago). */
export const PRESET_TOP_MIN = { amplified: 250, floating_islands: 193 } as const;

/**
 * A preset's Voxels summary on its line (SP3e spec §8): the summary format, then amplified a ground top ≥ 250 (its
 * review line's top ≥ 250 is asserted by `goldens.sp3e.test.ts`), floating_islands a top ≥ 193 (an island: island
 * voxels lie in y 193-263), archipelago water on the line (its window holds sea and land on the line).
 */
export function presetSummaryOk(preset: SmokePreset, text: string): boolean {
  const top = summaryTopMax(text);
  if (top === null) return false;
  if (preset === 'amplified') return top >= PRESET_TOP_MIN.amplified;
  if (preset === 'floating_islands') return top >= PRESET_TOP_MIN.floating_islands;
  return / · water on /.test(text);
}

/** Column `i` of a 512 × 384 RGBA slice image (row-major), as `getImageData(i, 0, 1, 384).data` reads it: 384 pixels top down. */
export function sliceColumn(rgba: ArrayLike<number>, i: number): number[] {
  if (rgba.length !== 4 * 512 * 384) throw new Error(`a slice image is 512 × 384 RGBA pixels, not ${rgba.length} bytes`);
  if (!Number.isInteger(i) || i < 0 || i > 511) throw new RangeError(`sliceColumn: sample ${i} outside 0 … 511`);
  const out = new Array<number>(4 * 384);
  for (let row = 0; row < 384; row++) for (let c = 0; c < 4; c++) out[4 * row + c] = rgba[4 * (row * 512 + i) + c]!;
  return out;
}

/** A water surface's colour in the Voxels slice image (`VOXEL_COLORS.water`; a unit test keeps them equal). */
export const WATER_RGB = [40, 92, 222] as const;

/** True for a water pixel of the slice image: `WATER_RGB` darkened by a factor in [0.3, 1] (`voxelRgb`'s depth fade). */
export function waterPixel(r: number, g: number, b: number): boolean {
  const f = b / WATER_RGB[2];
  return f >= 0.29 && f <= 1 && Math.abs(r - WATER_RGB[0] * f) <= 1 && Math.abs(g - WATER_RGB[1] * f) <= 1;
}

/**
 * The samples of a 512 × 384 Voxels slice image (RGBA, row-major) whose top pixel that is not air's colour is water
 * (`waterPixel`): water over the column's ground (a sea, lake or river), not the aquifer water of a cave under it.
 * In sample order; empty on a line that is dry on top.
 */
export function surfaceWaterSamples(image: ArrayLike<number>): number[] {
  const out: number[] = [];
  for (let i = 0; i < 512; i++) {
    const column = sliceColumn(image, i);
    const row = groundTopRow(column);
    if (row !== null && waterPixel(column[4 * row]!, column[4 * row + 1]!, column[4 * row + 2]!)) out.push(i);
  }
  return out;
}

/** The lowest bottom voxel of an island run (`ISLAND_RUN_MIN_BOTTOM` in `src/core/constants.ts`; a unit test keeps them equal). */
export const ISLAND_MIN_BOTTOM_Y = 181;

/**
 * In one sample column of the Voxels slice image (384 RGBA pixels top down, row 0 at y 319): the highest solid run,
 * when it is an island (its bottom voxel at y ≥ `ISLAND_MIN_BOTTOM_Y`) with only air and water below it down to more
 * ground, and the row of that ground's top voxel (the ground under the island, D21's shadow). Null otherwise.
 */
export function islandOverGround(column: ArrayLike<number>): { readonly islandTop: number; readonly islandBottom: number; readonly groundRow: number } | null {
  if (column.length !== 4 * 384) throw new Error(`a sample column of the slice image is 384 RGBA pixels, not ${column.length} bytes`);
  const sky = (row: number) => column[4 * row] === SKY_RGB[0] && column[4 * row + 1] === SKY_RGB[1] && column[4 * row + 2] === SKY_RGB[2];
  const water = (row: number) => waterPixel(column[4 * row]!, column[4 * row + 1]!, column[4 * row + 2]!);
  let row = 0;
  while (row < 384 && sky(row)) row++;
  if (row === 384 || water(row)) return null;
  const top = row;
  while (row < 384 && !sky(row) && !water(row)) row++;
  const bottom = row - 1;
  if (319 - bottom < ISLAND_MIN_BOTTOM_Y || row === 384) return null;
  while (row < 384 && (sky(row) || water(row))) row++;
  return row === 384 ? null : { islandTop: 319 - top, islandBottom: 319 - bottom, groundRow: row };
}

/** The biome layer's colours (`biomeColor`), with each biome's family, in `SURFACE_BIOMES` order (a unit test keeps them equal). */
export const BIOME_RGB: ReadonlyArray<readonly ['ocean' | 'coast' | 'river' | 'lowland' | 'highland', number]> = [
  ['ocean', 0x1f4f9a], ['ocean', 0x0f2f6a], ['ocean', 0x2a8fb0], ['ocean', 0x8fb4d8],
  ['coast', 0xe8dca0], ['coast', 0xf2f0e6], ['coast', 0x8a8a84],
  ['river', 0x3f76e4], ['river', 0xa0c4f0],
  ['lowland', 0x8db360], ['lowland', 0xa8c96a], ['lowland', 0x3f7a2a], ['lowland', 0x6fa04a], ['lowland', 0x2a4a1c],
  ['lowland', 0x3a6b4a], ['lowland', 0x5a7a6a], ['lowland', 0xe8eef2],
  ['lowland', 0xe0c878], ['lowland', 0xbfb055], ['lowland', 0x4c6b3a], ['lowland', 0x2f8a1e], ['highland', 0xc1653a],
  ['highland', 0x7c8a6a], ['highland', 0xd8e2ea], ['highland', 0x9a9a9a], ['highland', 0xc8d0dc], ['highland', 0xaec4e0],
  ['highland', 0x5a2a24],
];

/**
 * The pixels of an RGBA image whose colour is within `tol` per channel of a biome colour of the ocean family (`ocean`) or
 * of a land family — coast, lowland, highland (`land`); river colours and every other pixel (a tile edge blended by the
 * canvas's scaling, an overlay) count as `other`. The nearest biome colour decides.
 */
export function biomePixels(rgba: ArrayLike<number>, tol = 6): { readonly ocean: number; readonly land: number; readonly other: number } {
  let ocean = 0;
  let land = 0;
  let other = 0;
  for (let k = 0; k + 3 < rgba.length; k += 4) {
    let best = Infinity;
    let family = '';
    for (const [f, c] of BIOME_RGB) {
      const d = Math.max(Math.abs(rgba[k]! - (c >> 16)), Math.abs(rgba[k + 1]! - ((c >> 8) & 255)), Math.abs(rgba[k + 2]! - (c & 255)));
      if (d < best) { best = d; family = f; }
    }
    if (best > tol || family === 'river') other++;
    else if (family === 'ocean') ocean++;
    else land++;
  }
  return { ocean, land, other };
}

/** The biome map region holds both ocean and land: each at least 1 % of its pixels (SP3e spec §8, archipelago's tile). */
export function oceanAndLandOk(counts: { readonly ocean: number; readonly land: number; readonly other: number }): boolean {
  const n = counts.ocean + counts.land + counts.other;
  return n > 0 && counts.ocean >= 0.01 * n && counts.land >= 0.01 * n;
}

/** The number of distinct RGB colours covering at least `minPixels` pixels each (alpha ignored). */
export function distinctColours(rgba: ArrayLike<number>, minPixels = 16): number {
  const n = new Map<number, number>();
  for (let k = 0; k + 3 < rgba.length; k += 4) {
    const c = rgba[k]! * 65536 + rgba[k + 1]! * 256 + rgba[k + 2]!;
    n.set(c, (n.get(c) ?? 0) + 1);
  }
  let out = 0;
  for (const v of n.values()) if (v >= minPixels) out++;
  return out;
}

/** The map region of the preset shots and checks (SP3e spec §8): 4096 × 4096 blocks centred on the window, 16 blocks/px. */
export const PRESET_MAP = { bpp: 16, px: 256 } as const;

/** The five preset screenshots `--shots` writes (SP3e spec §8), in the order they are taken. */
export const PRESET_SHOTS = [
  'preset-archipelago.png', 'preset-amplified.png', 'preset-floating_islands.png', 'preset-archipelago-map.png', 'preset-floating_islands-islandMask.png',
] as const;

/** A page log entry the smoke test does not count: the favicon.ico 404 (index.html declares no icon); shared with measureChrome. */
export { ignoredLog };

/** What is wrong with a downloaded preset file, compared with the draft it was exported from. */
export function presetProblems(text: string, expected: { readonly name: string; readonly profile: string; readonly patch: unknown }): string[] {
  let doc: Record<string, unknown>;
  try {
    doc = JSON.parse(text) as Record<string, unknown>;
  } catch (e) {
    return [`not JSON: ${e instanceof Error ? e.message : String(e)}`];
  }
  const out: string[] = [];
  if (doc['format'] !== 'wi10-preset') out.push(`format ${JSON.stringify(doc['format'])}`);
  if (doc['name'] !== expected.name) out.push(`name ${JSON.stringify(doc['name'])}`);
  if (doc['profile'] !== expected.profile) out.push(`profile ${JSON.stringify(doc['profile'])}`);
  if (typeof doc['schemaVersion'] !== 'number') out.push(`schemaVersion ${JSON.stringify(doc['schemaVersion'])}`);
  if (!sameJson(doc['params'], expected.patch)) out.push('params differ from the draft\'s patch');
  return out;
}

// ---------------------------------------------------------------- the Density tab steps (SP3d spec §6)

/**
 * Every step in its order: a step title is `<id>: <what>`, and the runner checks that the ids come in this order. SP8a's
 * `textures` (SP8a spec §5) and SP8c1's `sounds` (SP8c1 spec §7.3) run beside `selftest`, each on a page of its own. The
 * Density steps run after `rule` and before `console`, on the mountain page the rule step opened, so the earlier
 * history and "4 modified" checks are untouched; SP3e's `preset profiles` step (its own id: `presets` is the preset-file
 * step) follows them on pages of its own. SP4a's 3D steps `start`, `world` and `world-mesh` (spec §9.6) come next, with
 * SP8c1's `world-sound` after `world`, on pages of their own, inside `runSmoke`, then SP4b's `stream` (spec §8.6: one step for both renderers, since the runner
 * refuses a repeated id), then SP4c's `overlay` and `overlay-mesh` (spec §8.6: one step per renderer, each on its own
 * page), then SP5a's `build` and `walk` (SP5a spec §6.4, each on its own page), then SP5b's `menus`, `save`, `crash`,
 * `two tabs`, `export/import`, `places`, `modify` and `settings-world` (SP5b spec §6.5, on the saved world `menus`
 * creates and, from `export/import` on, its import), then SP5c's `select` (SP5c spec §10.8, on that import), then
 * SP6a's `caves` (SP6a spec §10.9, on unsaved pages of its own), then SP7a's `water` (SP7a spec §13.9, on unsaved pages
 * of its own), then SP7b's `reveal` (SP7b spec §13.6, §19), then SP7c's `sim` (SP7c spec §12.4, §13.1, on an unsaved
 * page of its own); `console` stays last, the closing step main() runs after `runSmoke` (ruling P52).
 */
export const SMOKE_STEPS = [
  'selftest', 'textures', 'sounds', 'load', 'number', 'knot', 'slider', 'box', 'profile', 'presets', 'undo/redo', 'reload', 'cut line', 'voxels', 'tabs', 'rule',
  'density tab', 'density node', 'density mute', 'density json', 'density narrow', 'density horizontal', 'density drag', 'density times',
  'preset profiles', 'start', 'world', 'world-sound', 'world-mesh', 'stream', 'overlay', 'overlay-mesh', 'build', 'walk', 'menus', 'save', 'crash', 'two tabs',
  'export/import', 'places', 'modify', 'settings-world', 'select', 'caves', 'water', 'reveal', 'sim', 'console',
] as const;
export type SmokeStep = (typeof SMOKE_STEPS)[number];

/** The step id of a step title `<id>: <what>`. */
export function stepId(title: string): SmokeStep {
  const i = title.indexOf(': ');
  if (i < 0) throw new Error(`a step title is "<step>: <what>", not ${JSON.stringify(title)}`);
  const id = title.slice(0, i);
  const step = SMOKE_STEPS.find((s) => s === id);
  if (step === undefined) throw new Error(`${JSON.stringify(id)} is not a smoke step`);
  return step;
}

// ---------------------------------------------------------------- the 3D world steps (SP4a spec §9.6)

/** The smoke clicks for sound, and the laptop stays silent. */
export const MUTE_ARGS = ['--mute-audio'] as const;

/** The smoke Chrome's WebGL2 through SwiftShader, whatever GPU the machine has (SP4a spec §9.6, ruling P4). */
export const SWIFTSHADER_ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] as const;

/** The `start` step's second URL fragment: `?map`'s encoding of seed 7, the default profile (a unit test decodes it). */
export const START_SEED_7_HASH = `#${mapHash({ ...START, seed: '7' })}`;

/** The render distance of the `world` and `world-mesh` loads: the smallest (spec §8.1), so SwiftShader loads it quickly. */
export const WORLD_RD = 4;

/**
 * The parity view of `world-mesh`: seed 42's spawn (x, z) as `findSpawn` gives it (a unit test pins the literal; this
 * tool cannot import `src/`), with the camera above it looking down across the terrain, so both renderers draw the
 * same opaque, water and sky pixels: 15 blocks above the spawn's ground, pitched 45° down, so the loaded terrain
 * (not the sky or the fog) fills most of the image.
 */
export const PARITY_VIEW = { at: { x: 0, z: 0 }, y: 112, yaw: 45, pitch: -45 } as const;

/**
 * The water parity view of `world-mesh` (final review B-I1): the ocean site of `review-ocean.png` (−939, −782), 11
 * blocks above the sea, looking north-west and 35° down over open water with the shore beside the camera, so both
 * renderers draw translucent water (RegionMesh's water shader, its per-region `renderOrder` and the double-sided
 * two-pass draw) inside RD 4's fog. A unit test checks with the generator's surface estimate that the centre ray meets
 * open water and that land lies near the camera.
 */
export const PARITY_WATER_VIEW = { at: { x: -939, z: -782 }, y: 74, yaw: 311, pitch: -35 } as const;

/** One parity view: its camera, as `?at`, `y`, `yaw` and `pitch` (degrees) give it. */
export type ParityView = { readonly at: { readonly x: number; readonly z: number }; readonly y: number; readonly yaw: number; readonly pitch: number };

/** The views `world-mesh` compares, in order, with the file its RegionMesh image is saved as (--shots). */
export const PARITY_VIEWS: ReadonlyArray<{ readonly name: 'spawn' | 'water'; readonly view: ParityView; readonly file: string }> = [
  { name: 'spawn', view: PARITY_VIEW, file: 'world-mesh.png' },
  { name: 'water', view: PARITY_WATER_VIEW, file: 'world-mesh-water.png' },
];

/**
 * The parity shots' reveal wait (SP7b spec §4.5, Task 18): the page's reveal manager idle (`__wiTest.revealActive`: no
 * set revealing, no static remesh queued). Each parity world opens with its falls revealing; both shots are of their end.
 */
export const REVEALS_IDLE = '__wiTest.revealActive() === 0';
/** How long a parity shot waits for its reveals to end (ms): SwiftShader's frames may each pass the 0.25 s step cap. */
export const REVEALS_IDLE_MS = 60_000;

/** Spec §9.6's parity check: at most 1 % of the pixels may differ by more than 2/255 in a channel. */
export const PARITY_TOL = 2;
export const PARITY_MAX_SHARE = 0.01;

/**
 * The query of one `world-mesh` load: RD 4 at a parity view (the spawn's by default), the section renderer forced, and
 * the capture mode (`shot=1`: no HUD, no overlay, the clock fixed at the opening 08:00; ruling P48).
 */
export function worldMeshQuery(renderer: 'batch' | 'mesh', v: ParityView = PARITY_VIEW): string {
  return `?rd=${WORLD_RD}&renderer=${renderer}&at=${v.at.x},${v.at.z}&y=${v.y}&yaw=${v.yaw}&pitch=${v.pitch}&shot=1`;
}

// ---------------------------------------------------------------- the overlay steps (SP4c spec §8.6)

/** The overlay steps' runs, in order: the step id and the forced section renderer. */
export const OVERLAY_RUNS: ReadonlyArray<{ readonly step: 'overlay' | 'overlay-mesh'; readonly renderer: 'batch' | 'mesh' }> = [
  { step: 'overlay', renderer: 'batch' },
  { step: 'overlay-mesh', renderer: 'mesh' },
];

/** The query of one overlay load: RD 4, the renderer forced, and the page's test hook (`window.__wiTest`). */
export function overlayQuery(renderer: 'batch' | 'mesh'): string {
  return `?rd=${WORLD_RD}&renderer=${renderer}&wiTest=1`;
}

/**
 * The overlay steps' viewport (spec §8.6, 1920 × 1080: each half of mode B 960 px wide, the panel beside the map), set
 * by `Emulation.setDeviceMetricsOverride` and put back to `VIEWPORT` at each step's end, as `density narrow` does.
 */
export const OVERLAY_VIEWPORT = { width: 1920, height: 1080 } as const;
/** The narrowed window of the split check: each half 800 px, under the map's 900 px container query (the panel stacks). */
export const OVERLAY_NARROW_WIDTH = 1600;
/**
 * The narrow split window of the `caves` step's layout check (the SP6a user's check, finding 2): `OVERLAY_NARROW_WIDTH`
 * wide, so the map half stacks its panel under the map, and 900 px high like the smoke's own window (the user's window
 * was 1,687 × 827 CSS px).
 */
export const CAVES_NARROW_VIEWPORT = { width: OVERLAY_NARROW_WIDTH, height: 900 } as const;
/** The `?map` window of the `density narrow` step's layout check: under the map's 900 px container query (the panel stacks). */
export const MAP_NARROW_WIDTH = 850;
/** The review screenshots (`--shots`, spec §8.7): mode A over the world, mode B with the arrow. */
export const OVERLAY_SHOTS = { full: 'review-overlay-full.png', split: 'review-overlay-split.png' } as const;
/** How long the map has to draw its tiles after the first M, without any edit (the replayed source, spec §4.2). */
export const OVERLAY_TILES_MS = 5000;
/** How long the map's arrow has to show once the tiles do: it waits for rendered frames, few a second in SwiftShader. */
export const OVERLAY_ARROW_MS = 5000;
/** How long the HUD's revealed count has to grow again after a teleport. */
export const OVERLAY_REVEAL_MS = 10_000;
/** How long the world has to settle (the stale count back to 0) after a live edit. */
export const OVERLAY_APPLY_MS = 30_000;

/** Blocks above the surface or the water a teleport arrives at (`LANDING_ABOVE` in `src/ui/world/teleport.ts`; a unit test keeps them equal). */
export const LANDING_ABOVE = 24;
/** The arrival's highest y (`LANDING_MAX_Y` in `src/ui/world/teleport.ts`; a unit test keeps them equal). */
export const LANDING_MAX_Y = 400;

/** The camera's y over a landing as `__wiTest.lastLanding()` reports it (`water` null for −∞): min(400, max(surface, water) + 24). */
export function smokeLandingY(l: { readonly surface: number; readonly water: number | null }): number {
  return Math.min(LANDING_MAX_Y, Math.max(l.surface, l.water ?? Number.NEGATIVE_INFINITY) + LANDING_ABOVE);
}

/** The map's zoom at its first opening in the world, blocks per px (`WORLD_MAP_BPP` in `src/ui/world/mapOverlay.ts`; a unit test keeps them equal). */
export const WORLD_MAP_BPP = 4;
/** How far east of the arrow (the canvas centre) the teleport click lands, CSS px. */
export const TELEPORT_EAST_PX = 300;

/**
 * The block a click at page point `click` targets on the map canvas `canvas` (its page box, DPR 1) showing a view
 * centred on `camera` at `bpp` blocks/px (`screenToWorld`).
 */
export function teleportTarget(camera: { readonly x: number; readonly z: number }, canvas: Box, click: { readonly x: number; readonly y: number }, bpp: number): { readonly x: number; readonly z: number } {
  return { x: camera.x + (click.x - canvas.x - canvas.width / 2) * bpp, z: camera.z + (click.y - canvas.y - canvas.height / 2) * bpp };
}

/** The HUD's "stale n / needed" row (SP4c spec §4.5), or null while the world is not stale. */
export function parseHudStale(text: string): { readonly stale: number; readonly needed: number } | null {
  const m = /^stale (\d+) \/ (\d+)$/m.exec(text);
  return m === null ? null : { stale: Number(m[1]), needed: Number(m[2]) };
}

/** The driver's `lastLatencyMs` as the map toolbar's status prints it (`last edit → preview N ms`), or null before one. */
export function previewMs(status: string): number | null {
  const m = /^last edit → preview (\d+) ms(?: · |$)/.exec(status);
  return m === null ? null : Number(m[1]);
}

/** The world settings' `localStorage` key (`SETTINGS_KEY` in `src/ui/settings.ts`; a unit test keeps them equal). */
export const SETTINGS_KEY = 'wi.world.settings';

/** The stored map mode in the world settings' JSON, or null when there is none or it is not one. */
export function storedMapMode(json: string | null): 'full' | 'split' | null {
  if (json === null) return null;
  try {
    const m = (JSON.parse(json) as { mapMode?: unknown } | null)?.mapMode;
    return m === 'full' || m === 'split' ? m : null;
  } catch {
    return null;
  }
}

/** One listener as CDP's `DOMDebugger.getEventListeners` describes it. */
export interface CdpListener {
  readonly type: string;
  readonly useCapture: boolean;
  readonly scriptId: string;
  readonly lineNumber: number;
  readonly columnNumber: number;
}

/** A listener's identity for the leak check: its target, type, phase and handler location. */
export function listenerKey(target: 'window' | 'document', l: CdpListener): string {
  return `${target} ${l.type}${l.useCapture ? ' capture' : ''} @${l.scriptId}:${l.lineNumber}:${l.columnNumber}`;
}

/** The listeners added since the baseline and those gone from it (as multisets), each sorted. */
export function listenerDiff(baseline: readonly string[], now: readonly string[]): { readonly added: string[]; readonly gone: string[] } {
  const left = new Map<string, number>();
  for (const k of baseline) left.set(k, (left.get(k) ?? 0) + 1);
  const added: string[] = [];
  for (const k of now) {
    const n = left.get(k) ?? 0;
    if (n > 0) left.set(k, n - 1);
    else added.push(k);
  }
  const gone: string[] = [];
  for (const [k, n] of left) for (let i = 0; i < n; i++) gone.push(k);
  return { added: added.sort(), gone: gone.sort() };
}

/**
 * The leak check's verdict on the listeners: nothing added, nothing gone, except that the click hint's
 * `pointerlockchange` listener on the document removes itself once the pointer locks (`worldPage.ts`), so it alone may
 * be gone when the step's lock was granted.
 */
export function listenersLeakFree(diff: { readonly added: readonly string[]; readonly gone: readonly string[] }, lockGranted: boolean): boolean {
  if (diff.added.length > 0) return false;
  if (diff.gone.length === 0) return true;
  return lockGranted && diff.gone.length === 1 && diff.gone[0]!.startsWith('document pointerlockchange @');
}

/**
 * What the map tool's dispose removes from window and document, by target, type and phase (SP6a Task 52, minors-2): its
 * P and Escape shortcuts' `keydown` (`installShortcuts`) and the spline drawer's outside-click `pointerdown` capture,
 * both on window. Task 48e's first run shows them beside the click hint's own `pointerlockchange` (gone at the lock,
 * `listenersLeakFree`), so the dispose is diffed against the listeners just before it, not against the baseline.
 */
export const TOOL_DISPOSE_REMOVES: readonly string[] = ['window keydown', 'window pointerdown capture'];
/** The session listeners the page holds with no map tool: Task 48e's and 48f's runs read 11 with the tool, 3 after its dispose. */
export const TOOL_FREE_SESSION_LISTENERS = 3;

/** A listener key without its handler's location: 'window keydown @7:40:3' → 'window keydown'. */
const listenerKind = (key: string): string => key.replace(/ @[^ ]*$/, '');

/** Whether the dispose's diff, against the listeners just before it, removed exactly `TOOL_DISPOSE_REMOVES` and added none. */
export function toolDisposeClean(diff: { readonly added: readonly string[]; readonly gone: readonly string[] }): boolean {
  if (diff.added.length > 0) return false;
  const kinds = diff.gone.map(listenerKind).sort();
  return kinds.length === TOOL_DISPOSE_REMOVES.length && kinds.every((k, i) => k === TOOL_DISPOSE_REMOVES[i]);
}

// ---------------------------------------------------------------- the build and walk steps (SP5a spec §6.4)

/**
 * The `build` page: RD 4 on batch with the test hook, pitched 60° down: the opening −10° from 2 blocks up meets the
 * ground about 11.5 blocks away, past reach 10 (`firstView.ts`); at −60° about 2.3 blocks away.
 */
export const BUILD_QUERY = `?rd=${WORLD_RD}&renderer=batch&wiTest=1&pitch=-60`;
/** The `walk` page: RD 4 on batch with the test hook, facing −z (yaw 0, ruling R30), so W walks the corridor. */
export const WALK_QUERY = `?rd=${WORLD_RD}&renderer=batch&wiTest=1&yaw=0`;
/** The states the steps edit with, and the rocks lava turns to (`test/stateIds.lock.json`; a unit test keeps them the registry's). */
export const SMOKE_STATE = { air: 0, stone: 1, cobblestone: 29, torch: 32, obsidian: 65 } as const;
/** A still water source's fluid byte (`WATER_SOURCE` in `src/world/blocks/fluid.ts`; a unit test keeps them equal). */
export const SMOKE_WATER_SOURCE = 16;
/** A full bucket's fluid byte (SP7c spec §6.4, D6): `WATER_SOURCE | FLUID_FINITE` (a unit test keeps them equal). */
export const SMOKE_FULL_BUCKET = 144;
/** The hit faces (`FACE_*` in `src/world/blocks/kinds.ts`; a unit test keeps them equal). */
export const SMOKE_FACE = { north: 0, east: 1, south: 2, west: 3, up: 4, down: 5 } as const;
/** The palette's swatches: every `PLACEABLE` type (75, SP6b's 7, SP7e's obsidian, SP8a's 5 and SP8b1's 14 among them) and the 3 buckets (a unit test counts them). */
export const PALETTE_SWATCHES = 78;
/**
 * The least block light beside a torch: it emits 14, and the voxel beside it reads one step less (a unit test keeps it
 * the registry's emission − 1). The spot reads below it before the torch.
 */
export const TORCH_MIN_LIGHT = 13;
/** The walk's corridor length along −z, past the feet's own row. */
export const WALK_PATH_BLOCKS = 16;
/** How long F has for the feet to reach the ground, how long W is held, the least it moves the feet, and a jump's least rise. */
export const WALK_GROUND_MS = 3000;
export const WALK_HOLD_MS = 4000;
export const WALK_MIN_MOVE = 12;
export const JUMP_MIN_RISE = 1;

/** The voxel across a hit's face: the face's normal added to the hit voxel (as `interaction.ts` places). */
export function acrossFace(hit: { readonly x: number; readonly y: number; readonly z: number; readonly face: number }): { readonly x: number; readonly y: number; readonly z: number } {
  const f = hit.face;
  return {
    x: hit.x + (f === SMOKE_FACE.east ? 1 : f === SMOKE_FACE.west ? -1 : 0),
    y: hit.y + (f === SMOKE_FACE.up ? 1 : f === SMOKE_FACE.down ? -1 : 0),
    z: hit.z + (f === SMOKE_FACE.south ? 1 : f === SMOKE_FACE.north ? -1 : 0),
  };
}

/** The edit count of the HUD's `edit p95 n ms (k)` row (SP5a spec §4.6), or null before the first edit. */
export function parseHudEdits(text: string): number | null {
  const m = /^edit p95 \d+ ms \((\d+)\)$/m.exec(text);
  return m === null ? null : Number(m[1]);
}

/** One voxel the smoke sets through the hook, with no fluid. */
export interface SmokeEdit { readonly x: number; readonly y: number; readonly z: number; readonly state: number }

/**
 * The walk's corridor (ruling R30): 3 voxels wide centred on the feet's block column, from the feet's own row along −z
 * for `length` more rows; in each cell stone at the feet's level − 1 and air in the 2 layers above it. The feet's
 * level is their y rounded (the swept clip can leave them a hair off the block top).
 */
export function walkCorridor(feet: { readonly x: number; readonly y: number; readonly z: number }, length: number): SmokeEdit[] {
  const bx = Math.floor(feet.x);
  const bz = Math.floor(feet.z);
  const gy = Math.round(feet.y);
  const out: SmokeEdit[] = [];
  for (let k = 0; k <= length; k++) {
    for (let dx = -1; dx <= 1; dx++) {
      out.push({ x: bx + dx, y: gy - 1, z: bz - k, state: SMOKE_STATE.stone });
      out.push({ x: bx + dx, y: gy, z: bz - k, state: SMOKE_STATE.air });
      out.push({ x: bx + dx, y: gy + 1, z: bz - k, state: SMOKE_STATE.air });
    }
  }
  return out;
}

/** The walk's feet as `__wiTest.feet()` returns them (null while flying). */
export interface FeetRead {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly onGround: boolean;
  readonly snapPending: boolean;
  readonly snapY: number | null;
}

/**
 * A walking teleport's landing (SP5a spec §3.4, ruling R29): the snap has cleared and set the feet to `height`
 * (`heightAt('motionBlocking')` at the feet's column); over land (`water` null, the landing's) the feet also rest on
 * the ground within 1e-3. Over water `motionBlocking` counts the fluid, so the snapped body sinks: only the snap's y.
 */
export function walkSnapOk(feet: FeetRead | null, height: number | null, water: number | null): boolean {
  if (feet === null || feet.snapPending || height === null || feet.snapY !== height) return false;
  return water !== null || (feet.onGround && Math.abs(feet.y - height) <= 1e-3);
}

// ---------------------------------------------------------------- the saved-world steps (SP5b spec §6.5)

/** The worlds menu's start screen (`ui/worldsMenu.ts`, SP5b spec §1.1): its three buttons and four links (a unit test mounts it). */
export const START_BUTTONS: ReadonlyArray<{ readonly id: string; readonly text: string; readonly href: string | null }> = [
  { id: 'start-new', text: 'New world', href: null },
  { id: 'start-load', text: 'Load world', href: null },
  { id: 'start-settings', text: 'Settings', href: null },
  { id: 'start-map', text: 'Map', href: '?map' },
  { id: 'start-selftest', text: 'Selftest', href: '?selftest=1' },
  { id: 'start-textures', text: 'Textures', href: '?textures' },
  { id: 'start-sounds', text: 'Sounds', href: '?sounds' },
];

/**
 * A saved world's page with the test hook: Create and Play navigate to `/?world=<id>` without it (`main.ts` installs
 * `__wiTest` only under `?wiTest=1`), so the smoke opens the world again this way after Create and on a new target.
 */
export function savedWorldQuery(id: string): string {
  return `?world=${encodeURIComponent(id)}&wiTest=1`;
}

/** The saved world's id in a URL the page reached (`/?world=<id>`, Create's navigation), else null. */
export function createdWorldId(url: string): string | null {
  try {
    const u = new URL(url, 'http://localhost/');
    return u.pathname === '/' ? u.searchParams.get('world') : null;
  } catch {
    return null;
  }
}

/** The `menus` step's world: the seed typed, the preset chosen, and its Rename. */
export const SMOKE_WORLD = { seed: 'smoke-7', preset: 'amplified', rename: 'Smoke world' } as const;
/**
 * The name `menus`' first Rename keeps with Enter; the second, kept with the Save button (`.world-rename-save`, SP5c
 * spec §7.1, D17), gives the world `SMOKE_WORLD.rename`, the name the later steps read.
 */
export const SMOKE_ENTER_NAME = 'Smoke world draft';

/** Whether a Load world row's title (`.world-title`: "<name> · <preset> · seed <seed>") names `SMOKE_WORLD`'s preset and seed. */
export function rowTitleOk(text: string): boolean {
  return text.endsWith(` · ${SMOKE_WORLD.preset} · seed ${SMOKE_WORLD.seed}`);
}

/**
 * The key codes the saved-world steps and `stream` press (`DEFAULT_KEYMAP`'s, mirrored: a unit test compares them);
 * `select` presses the selection tool's Q and N plain and C and V with Ctrl (SP5c spec §10.8); the X-ray's X, PageDown
 * and Home and night vision's L, all plain (SP6a spec §7.1, §10.9); the X-ray's colours, C plain (SP6b spec §9.4: the
 * code of Ctrl+C's copy, told apart by Ctrl).
 */
export const SMOKE_KEYS = {
  toggleWalk: 'KeyF', timeSpeed: 'KeyT', savePlace: 'KeyB', settings: 'KeyG', help: 'KeyH', selectTool: 'KeyQ', copy: 'KeyC', paste: 'KeyV', move: 'KeyN',
  xray: 'KeyX', xrayDown: 'PageDown', xrayAll: 'Home', nightVision: 'KeyL', xrayColor: 'KeyC',
} as const;

// ---------------------------------------------------------------- the select step (SP5c spec §10.8)

/**
 * The `select` house's states (`test/stateIds.lock.json`; a unit test keeps them the registry's): oak planks, an
 * x-axis oak log, a wall torch facing east and a ladder facing south.
 */
export const SELECT_STATE = { planks: 25, logX: 27, torchEast: 34, ladderSouth: 39 } as const;
/**
 * The turnable states after one turn (one wheel step down, clockwise seen from +y), by name and id: a unit test keeps
 * each `REGISTRY.stateKey(rotateState(s, 1))` of `SELECT_STATE`'s.
 */
export const SELECT_TURNED = {
  logX: { name: 'oak_log[axis=z]', state: 28 },
  torchEast: { name: 'wall_torch[facing=south]', state: 35 },
  ladderSouth: { name: 'ladder[facing=west]', state: 40 },
} as const;
/** The house's sides: W (x) 4, H (y) 3, D (z) 3, so one turn swaps W and D. */
export const SELECT_HOUSE = { w: 4, h: 3, d: 3 } as const;

/**
 * The house's values `state << 8 | fluid`, in the clipboard's order (index `(y · d + z) · w + x`): a floor of planks;
 * on it a row of x-axis logs along the north side, south of it a row of planks with a waterlogged ladder (a water
 * source) facing south on the log behind it, and south of that ladder planks with a dry ladder beside them, facing south
 * too; above, a row of planks over the logs and the wall torch facing east on a plank of its own; air elsewhere.
 *
 * The wet ladder's cell is closed below and on its four sides, inside the house: a paste wakes its water (SP7e spec
 * §6.1), which then has nowhere to go, so the house reads the same at any time after it, its torch included.
 */
export function selectHouse(): number[] {
  const { w, h, d } = SELECT_HOUSE;
  const v = new Array<number>(w * h * d).fill(SMOKE_STATE.air);
  const set = (x: number, y: number, z: number, state: number, fluid = 0): void => { v[(y * d + z) * w + x] = ((state << 8) | fluid) >>> 0; };
  for (let z = 0; z < d; z++) for (let x = 0; x < w; x++) set(x, 0, z, SELECT_STATE.planks);
  for (let x = 0; x < w; x++) {
    set(x, 1, 0, SELECT_STATE.logX);
    set(x, 2, 0, SELECT_STATE.planks);
  }
  set(0, 1, 1, SELECT_STATE.planks);
  set(1, 1, 1, SELECT_STATE.planks);
  set(2, 1, 1, SELECT_STATE.ladderSouth, SMOKE_WATER_SOURCE);
  set(3, 1, 1, SELECT_STATE.planks);
  set(2, 1, 2, SELECT_STATE.planks);
  set(3, 1, 2, SELECT_STATE.ladderSouth);
  set(0, 2, 1, SELECT_STATE.planks);
  set(1, 2, 1, SELECT_STATE.torchEast);
  return v;
}

/**
 * The house's values turned once (the clipboard model's turn, `turnClipboard(c, 1)`; a unit test compares them): a cell
 * (x, y, z) of the W × D box goes to (D − 1 − z, y, x) of the D × W box, its state turned by `SELECT_TURNED`, its fluid
 * byte kept.
 */
export function turnHouse(values: readonly number[]): number[] {
  const { w, h, d } = SELECT_HOUSE;
  const turned: Record<number, number> = {
    [SELECT_STATE.logX]: SELECT_TURNED.logX.state, [SELECT_STATE.torchEast]: SELECT_TURNED.torchEast.state, [SELECT_STATE.ladderSouth]: SELECT_TURNED.ladderSouth.state,
  };
  const out = new Array<number>(values.length).fill(0);
  for (let y = 0; y < h; y++) {
    for (let z = 0; z < d; z++) {
      for (let x = 0; x < w; x++) {
        const v = values[(y * d + z) * w + x]!;
        const s = v >>> 8;
        out[(y * w + x) * d + (d - 1 - z)] = (((turned[s] ?? s) << 8) | (v & 255)) >>> 0;
      }
    }
  }
  return out;
}

/** The page hook's clipboard hash (`clipboardHash`, mirrored: a unit test compares them): FNV-1a 64 over each value's 4 bytes, little-endian. */
export function cellsHash(values: ArrayLike<number>): string {
  let h = 0xcbf29ce484222325n;
  for (let i = 0; i < values.length; i++) {
    const v = values[i]! >>> 0;
    for (let b = 0; b < 32; b += 8) h = ((h ^ BigInt((v >>> b) & 255)) * 0x100000001b3n) & 0xffffffffffffffffn;
  }
  return h.toString(16).padStart(16, '0');
}

/**
 * The clipboard hash of cells holding `states` and no fluid: a box as `cellsNow` reads it once the water the hook
 * placed has receded. The hook writes a value as given, without bit 7, so the shots' house's ladder water is permanent
 * water no source derives (SP7c spec §2.2) and recedes at its first water step (§3.3): `select shots` compares Ctrl+C
 * with this (Task 45b), not with the house as built.
 */
export function standingHash(states: readonly number[]): string {
  return cellsHash(states.map((s) => (s << 8) >>> 0));
}

/** A block footprint: its min corner (x, z) and its sides along x and z. */
export interface Footprint { readonly x: number; readonly z: number; readonly w: number; readonly d: number }

/**
 * The `select` step's four sites around the camera's column, 3-12 blocks from it, apart: the house built through the
 * hook; the first paste (turned once: D × W); the floating copy, moved onto the ground beneath it (W × D); the paste
 * after the reload (turned once).
 */
export function selectSites(pose: { readonly x: number; readonly z: number }): { house: Footprint; paste: Footprint; float: Footprint; again: Footprint } {
  const cx = Math.floor(pose.x);
  const cz = Math.floor(pose.z);
  const { w, d } = SELECT_HOUSE;
  return {
    house: { x: cx + 4, z: cz + 4, w, d },
    paste: { x: cx + 4, z: cz - 8, w: d, d: w },
    float: { x: cx - 9, z: cz + 4, w, d },
    again: { x: cx - 9, z: cz - 8, w: d, d: w },
  };
}

/** Glass (`test/stateIds.lock.json`; a unit test keeps it the registry's): the pane the shots' house adds (SP5c spec §10.10). */
export const SHOT_GLASS = 31;

/**
 * The house of SP5c's review shots (spec §10.10): `selectHouse` with a glass pane of two blocks in the air of the dry
 * ladder's row (cells (0, 1, 2) and (1, 1, 2)), so a turned ghost's face shading and glass frame can be compared with the
 * pasted result: logs, ladders, a wall torch and glass.
 */
export function shotHouse(): number[] {
  const { w, d } = SELECT_HOUSE;
  const v = selectHouse();
  for (const x of [0, 1]) v[(1 * d + 2) * w + x] = (SHOT_GLASS << 8) >>> 0;
  return v;
}

/** How far ahead of the camera the shots' scene stands, blocks (horizontally). */
export const SHOT_RANGE = 16;
/** How far the camera rises (flying, Space held) before the shots, over the hills next to it, blocks. */
const SHOT_RISE = 8;
/** The distance between the shots' three footprints' centres, blocks, across the look. */
const SHOT_SPACING = 7;

/**
 * The shots' three footprints, SHOT_RANGE ahead of the camera along its yaw and SHOT_SPACING apart across it, left to
 * right: the house (W × D), its turned paste and the turned ghost beside it (D × W). They lie outside `selectSites`'.
 */
export function shotSites(pose: { readonly x: number; readonly z: number; readonly yaw: number }): { house: Footprint; paste: Footprint; ghost: Footprint } {
  const r = (pose.yaw * Math.PI) / 180;
  const fx = Math.sin(r);
  const fz = -Math.cos(r);
  const at = (k: number, w: number, d: number): Footprint => ({
    x: Math.round(pose.x + fx * SHOT_RANGE - fz * k * SHOT_SPACING - w / 2),
    z: Math.round(pose.z + fz * SHOT_RANGE + fx * k * SHOT_SPACING - d / 2),
    w,
    d,
  });
  const { w, d } = SELECT_HOUSE;
  return { house: at(-1, w, d), paste: at(0, d, w), ghost: at(1, d, w) };
}

/** The pitch, degrees, that looks at 1.5 blocks above `groundY` SHOT_RANGE ahead from an eye at `eyeY`, within -70° and 30°. */
export function shotPitch(eyeY: number, groundY: number): number {
  const deg = (-Math.atan2(eyeY - groundY - 1.5, SHOT_RANGE) * 180) / Math.PI;
  return Math.min(30, Math.max(-70, deg));
}

/** The `save` step's edits through the hook. */
export const SAVE_EDITS = 12;
/** The day speed's index after one T (`TIME_SPEEDS[1]`, ×10; a unit test compares them). */
export const SAVE_SPEED_INDEX = 1;
/** How far the reopened pose may be from the saved one, per part (x, y, z, yaw, pitch). */
export const POSE_TOL = 0.01;
/** The `pagehide` measurement's reload follows its edit's reply within this, ms (spec §3.2). */
export const PAGEHIDE_RELOAD_MS = 300;
/** D7's notice (`LOCKED_NOTICE`, `ui/world/worldLock.ts`; a unit test compares them). */
export const SMOKE_LOCKED_NOTICE = 'This world is open in another tab';

/** `exportFileName` (`persist/saves.ts`, mirrored: a unit test compares them): the file Export downloads for a world `name`. */
export function exportedFile(name: string): string {
  return `${name.replace(/[^\p{L}\p{Nd} _-]/gu, '_')}.wiworld`;
}

/** The Load world screen's notice after an import (`ui/worldsMenu.ts`; a unit test pins the menu's text). */
export function importedNotice(name: string): string {
  return `Imported '${name}'`;
}

/** The day speed's index of "paused" (`TIME_SPEEDS[3]`, 0: a unit test compares them): `export/import` pauses the clock. */
export const PAUSED_SPEED_INDEX = 3;
/**
 * The name the second import of `export/import`'s file is renamed to: the world the hook's `markOlderGenerator` marks
 * (ruling P50: no tab holds it) for the Load world list's older-generator row (`review-load-world.png`).
 */
export const OLDER_WORLD = 'Older world';
/** The place `places` saves (B, the name typed, the blue swatch, `PLACE_COLOURS[4]`; a unit test compares them). */
export const SMOKE_PLACE = { name: 'Smoke place', colour: 4 } as const;
/** B's confirmation (`PLACE_SAVED_NOTICE`, `ui/world/places.ts`; a unit test compares them). */
export const SMOKE_PLACE_SAVED = 'Place saved';
/** `modify`'s terrain change: the parameter field and the value typed (amplified's 1.5 → 4, as the overlay steps'). */
export const MODIFY_EDIT = { id: 'pp-density.detailAmpHi', value: '4' } as const;
/** The backup copy's name (`backupName` of the imported world's name, D11; a unit test compares them) and its notice. */
export const SMOKE_COPY = `${SMOKE_WORLD.rename} (before the change)`;
export const SMOKE_BACKUP_NOTICE = `Backup saved as '${SMOKE_COPY}'`;
/** The notice at the switch's turn on (`MODIFY_ON_NOTICE`, `ui/world/modifyMode.ts`, SP5c spec §7.2, D18; a unit test compares them). */
export const SMOKE_MODIFY_ON_NOTICE = 'Modify terrain is on: the first terrain change saves a backup copy of this world first, if you have built in it.';
/** The reminder on a disabled terrain control's titled ancestor (`MODE_OFF_TIP`, `ui/common/modeTip.ts`, SP5c spec §7.3, D19; a unit test compares them). */
export const SMOKE_MODE_OFF_TIP = "Enable 'Modify terrain' to edit here";
/** How long the backup notice shows (`BACKUP_NOTICE_MS`, `ui/world/modifyMode.ts`, D11's 6 s; a unit test compares them). */
export const SMOKE_BACKUP_NOTICE_MS = 6000;
/** The Load world rows' badges (`ui/worldsMenu.ts`, D3; a unit test pins the menu's text). */
export const COPY_BADGE = 'automatic copy';
export const OLDER_BADGE = 'older generator';
/** The `save` step's place's colour, the dialog's default (`PLACE_COLOURS[0]`, red; a unit test compares them). */
export const FIRST_PLACE_DOT = '#e5534b';
/** `places`' own place's colour, `SMOKE_PLACE`'s blue (`PLACE_COLOURS[4]`; a unit test compares them). */
export const ADDED_PLACE_DOT = '#4aa3df';
/**
 * `places`' map click south of the arrow after B (final review GOV-11), px: the place B saved sits under the arrow
 * until the camera moves, so the map shot shows both dots only from somewhere else.
 */
export const PLACES_SHOT_SOUTH_PX = 150;
/** The two dots the map shot shows, px from the arrow (east and south positive), once the camera is south of both. */
export const PLACES_SHOT_DOTS = [
  { colour: FIRST_PLACE_DOT, dx: -TELEPORT_EAST_PX, dy: -PLACES_SHOT_SOUTH_PX },
  { colour: ADDED_PLACE_DOT, dx: 0, dy: -PLACES_SHOT_SOUTH_PX },
] as const;

/** Whether two looks differ by more than 1 in yaw or pitch (the ↗'s look check means something only then). */
export const lookDiffers = (a: { readonly yaw: number; readonly pitch: number }, b: { readonly yaw: number; readonly pitch: number }): boolean =>
  Math.abs(a.yaw - b.yaw) > 1 || Math.abs(a.pitch - b.pitch) > 1;

/**
 * Whether the help's Worlds menu is clicked again with `el.click()` (final review GOV-12): only when the document is
 * still the world's and the CDP click never reached the button (`clicks`, the ids the document saw). Once it reached
 * it, the leave is under way (it waits for a flush), and a second click would leave twice.
 */
export const worldsMenuFallback = (clicks: readonly string[] | null, sameDocument: boolean): boolean =>
  sameDocument && !(clicks ?? []).includes('help-worlds-menu');
/** The field of view `settings-world` sets through `#setting-fov` (in `SETTING_RANGES.fov`, not the default 70). */
export const SETTINGS_FOV = 80;

/**
 * SP5b's review screenshots (spec §6.7, D1-D3, D9, D12, D13), saved by the saved-world steps with --shots: the start
 * screen and New world (`menus`), the Load world list with an automatic copy and an older-generator row (`modify`), the
 * Settings' two tabs (`settings-world`), B's dialog and the map with its place dots and Places tab (`places`).
 */
export const SP5B_SHOTS = {
  start: 'review-start.png',
  newWorld: 'review-new-world.png',
  loadWorld: 'review-load-world.png',
  settingsGraphics: 'review-settings-graphics.png',
  settingsControls: 'review-settings-controls.png',
  placeDialog: 'review-place-dialog.png',
  mapPlaces: 'review-map-places.png',
} as const;

/**
 * SP5c's review screenshots (spec §10.10), 1400 × 900 as SP5b's, saved with --shots: the selection box with its label
 * and a ghost before a paste with its replaced cells and counts (`select`), a turned house as a ghost beside the same
 * house pasted (`select`), the Rename field with Save (`menus`) and the Modify terrain notice (`modify`).
 */
export const SP5C_SHOTS = {
  selection: 'review-selection.png',
  ghost: 'review-ghost.png',
  rotatedPaste: 'review-rotated-paste.png',
  renameSave: 'review-rename-save.png',
  modifyNotice: 'review-modify-notice.png',
} as const;

// ---------------------------------------------------------------- the caves step (SP6a spec §10.9, §10.10)

/**
 * SP6a's review screenshots (spec §10.10, risk 11's visual review), 1400 × 900, saved by the `caves` step with --shots
 * and committed in `assets/sp6a/`: the X-ray at every depth and with a band (the cheese pose); the entrance from the
 * surface; a ravine, a cheese cavern with pillars, a spaghetti 3D tunnel, a spaghetti 2D layer, a noodle and a worm with
 * its flat floor (each at its review pose, with night vision, since a cave's walls at the light floor read almost
 * black); a cave at the light floor without and with night vision (the large interior); the night surface with the
 * floor (seed 42's spawn view at midnight); the `caves` slice on a vertical plane (`?map`, `CAVE_LINE`) and on the
 * horizontal one ("Cave slice" in the world's map).
 */
export const SP6A_SHOTS = {
  xray: 'review-xray.png',
  xrayBand: 'review-xray-band.png',
  entrance: 'review-entrance.png',
  ravine: 'review-ravine.png',
  cheesePillars: 'review-cheese-pillars.png',
  spaghetti3d: 'review-spaghetti3d.png',
  spaghetti2d: 'review-spaghetti2d.png',
  noodle: 'review-noodle.png',
  worm: 'review-worm.png',
  lightFloor: 'review-light-floor.png',
  nightVision: 'review-night-vision.png',
  nightSurface: 'review-night-surface.png',
  sliceVertical: 'review-slice-vertical.png',
  sliceHorizontal: 'review-slice-horizontal.png',
} as const;

/**
 * A review pose (`CavePose` of `test/harness/caveMetrics.ts`): the eye at a voxel's centre, yaw and pitch in degrees;
 * `at`, when given, the integer column a link opens it at (`CAVE_AT`), else ⌊x⌋, ⌊z⌋.
 */
export interface CaveExamplePose {
  readonly x: number; readonly y: number; readonly z: number; readonly yaw: number; readonly pitch: number;
  readonly at?: readonly [number, number];
}

/**
 * The review poses at seed '42' on the default profile (spec §10.1, §10.10, D16): `caves.metric.ts`' quick-tier
 * `caves.examples.json`, run at push B's generator and committed as
 * `docs/superpowers/specs/assets/sp6a/caves.examples.json` (this tool cannot import `src/` or read the harness; a unit
 * test keeps every pose equal to the committed file's).
 */
export const CAVE_POSES = {
  cheese: { x: 96.5, y: -15.5, z: -51.5, yaw: 90, pitch: 0 },
  pillars: { x: -17.5, y: 83.5, z: 41.5, yaw: 0, pitch: 0 },
  spaghetti3d: { x: 25.5, y: -24.5, z: -50.5, yaw: 0, pitch: 0 },
  spaghetti2d: { x: -94.5, y: 40.5, z: -79.5, yaw: 0, pitch: 0 },
  noodle: { x: -33.5, y: -39.5, z: -32.5, yaw: 270, pitch: 0 },
  entrance: { x: 38.5, y: 84.5, z: -15.5, yaw: 315, pitch: -60 },
  worm: { x: 57.5, y: -22.5, z: -4.5, yaw: 90, pitch: 0 },
  ravine: { x: -223.5, y: 14.5, z: -133.5, yaw: 0, pitch: 0 },
  undergroundWorm: { x: -29.5, y: -46.5, z: -40.5, yaw: 0, pitch: 0 },
  interior: { x: 174.5, y: -9.5, z: 32.5, yaw: 0, pitch: 0 },
} as const satisfies Record<string, CaveExamplePose>;
export type CavePoseId = keyof typeof CAVE_POSES;

/**
 * Where a review link puts each pose's eye (spec §10.10): `at` takes integers, so the eye stands on a corner of the
 * pose's voxel, not at its centre. Of the corners (x, z), (x + 1, z), (x, z + 1), (x + 1, z + 1) of voxel (x, z), the
 * first whose four voxels of the eye's row are air; failing that, the first whose rock lies strictly behind the view.
 * An eye on a rock face's plane with the rock ahead opens inside the rock, whose faces are culled from behind, so the
 * view shows the sky through the ground (Task 49's first pillars shot, at (−4, 4) on the pillar's face).
 * `uiSmoke.test.ts` computes each corner from the generator (`solidAt`).
 */
export const CAVE_AT = {
  cheese: [97, -52],
  pillars: [-18, 41],
  spaghetti3d: [25, -51],
  spaghetti2d: [-95, -80],
  noodle: [-34, -33],
  entrance: [38, -16],
  worm: [58, -5],
  ravine: [-224, -134],
  undergroundWorm: [-29, -41],
  interior: [174, 32],
} as const satisfies Record<CavePoseId, readonly [number, number]>;

/** A review pose with its link's corner (`CAVE_AT`). */
export function reviewPose(id: CavePoseId): CaveExamplePose {
  return { ...CAVE_POSES[id], at: CAVE_AT[id] };
}

/**
 * The review links (spec §10.10, D16), in D16's order: one per kind (the entrance from the surface, pillars as a kind)
 * and a large interior.
 */
export const CAVE_LINKS: readonly CavePoseId[] = ['cheese', 'pillars', 'spaghetti3d', 'spaghetti2d', 'noodle', 'entrance', 'worm', 'ravine', 'interior'];

/** The world page's hash of seed 42 on the default profile with no patch (`mapHash(START)`, the page's own encoding). */
export const SEED_42_HASH = `#${mapHash(START)}`;

/** Degrees as `hereUrl` writes them (`src/ui/world/reload.ts`): one decimal, without "-0.0". */
function degText(v: number): string {
  const s = v.toFixed(1);
  return s === '-0.0' ? '0.0' : s;
}

/**
 * The query opening seed 42's default world at `pose` (spec §10.10): `?at=<x>,<z>&y=<y>&yaw=…&pitch=…`, then
 * `extra`, then `SEED_42_HASH`. `at` takes integers (`parseWorldQuery`), so x and z are the pose's corner (`at`,
 * `CAVE_AT` through `reviewPose`), or without one ⌊x⌋, ⌊z⌋ (the eye on the voxel's low corner); y is the eye's, used
 * exactly (`firstView.ts`); yaw and pitch in `hereUrl`'s format. An unsaved world opens in flight. `hash` another
 * world's (SP6b's `cave_heavy` pose, `profileHash`).
 */
export function caveQuery(pose: CaveExamplePose, extra = '', hash = SEED_42_HASH): string {
  const [ax, az] = pose.at ?? [Math.floor(pose.x), Math.floor(pose.z)];
  return `?at=${ax},${az}&y=${pose.y}&yaw=${degText(pose.yaw)}&pitch=${degText(pose.pitch)}${extra}${hash}`;
}

/** A review link as the Exit evidence writes it: `/` and `caveQuery(pose)` at the shots' RD (`SHOT_RD`, Task 48e). */
export function caveLink(pose: CaveExamplePose): string {
  return `/${caveQuery(pose, `&rd=${SHOT_RD}`)}`;
}

/** The query of a `caves` page at `pose`: RD 4, the batch renderer and the test hook. */
export function cavePageQuery(pose: CaveExamplePose): string {
  return caveQuery(pose, `&rd=${WORLD_RD}&renderer=batch&wiTest=1`);
}

/**
 * The render distance of SP6a's review shots and links (Task 48e, the user's check: at WORLD_RD 4 the fog closed in
 * within about 64 blocks, so the night-vision and light-floor shots were mostly fog colour): the bench's medium RD 12
 * (this machine's product default is not higher). The rest of the smoke stays at WORLD_RD.
 */
export const SHOT_RD = 12;

/** The query of a review shot's page at `pose`: SHOT_RD, the batch renderer and the test hook. */
export function caveShotQuery(pose: CaveExamplePose): string {
  return caveQuery(pose, `&rd=${SHOT_RD}&renderer=batch&wiTest=1`);
}

/**
 * The night surface shot's page: `worldMeshQuery`'s spawn view (`PARITY_VIEW`, capture mode) at SHOT_RD on batch, at
 * midnight (`time=0`), with the test hook for the stream wait.
 */
export function nightSurfaceQuery(): string {
  const v = PARITY_VIEW;
  return `?rd=${SHOT_RD}&renderer=batch&at=${v.at.x},${v.at.z}&y=${v.y}&yaw=${v.yaw}&pitch=${v.pitch}&shot=1&time=0&wiTest=1`;
}

/**
 * A review shot's stream wait (Task 48e; Task 49's caveShot minor): the live RD at least SHOT_RD and every column within
 * it revealed around the camera (`__wiTest.filled`), so no fog of an unloaded edge and no unloaded terrain is in view.
 */
export const STREAM_SETTLED = `__wiTest.rd() >= ${SHOT_RD} && __wiTest.filled() === __wiTest.rd()`;
/** How long a review shot waits for its stream to settle (ms). */
export const STREAM_SETTLED_MS = 60_000;

/**
 * The `caves` step's page (spec §10.9): `cavePageQuery` at the entrance's review pose pitched `CAVES_STEP_PITCH` up
 * (its position and yaw kept), so that the sky over the opening fills the top of the view, where the X check reads its
 * sky pixel.
 */
export const CAVES_STEP_PITCH = 20;
export function cavesStepQuery(): string {
  return cavePageQuery({ ...reviewPose('entrance'), pitch: CAVES_STEP_PITCH });
}

/** How far above the entrance pose's eye the entrance shot looks from (blocks). */
export const ENTRANCE_SHOT_UP = 12;
/**
 * The entrance shot's pose: `ENTRANCE_SHOT_UP` blocks above the entrance pose's eye and moved back along its yaw, so
 * that its own −60° pitch looks down at the opening (the pose itself stands on the opening's lip, whose view is the
 * grass beside it). Yaw 0 faces −z, 90 faces +x (`player/fly.ts`).
 */
export function entranceShotPose(): CaveExamplePose {
  const e = CAVE_POSES.entrance;
  const back = ENTRANCE_SHOT_UP / Math.tan((-e.pitch * Math.PI) / 180);
  const yaw = (e.yaw * Math.PI) / 180;
  return { x: e.x - Math.sin(yaw) * back, y: e.y + ENTRANCE_SHOT_UP, z: e.z + Math.cos(yaw) * back, yaw: e.yaw, pitch: e.pitch };
}

/** The X-ray's clear colour #0b0e14 (`XRAY_CLEAR` in `src/render/renderer.ts`, spec §5.3; a unit test keeps them equal). */
export const XRAY_CLEAR_RGB = [0x0b, 0x0e, 0x14] as const;
/**
 * The `caves` step's sky pixel (CSS px at DPR 1): the top right, in the 0.5rem gutter right of the top container
 * `.world-top` (SP6b spec §9.5), so clear of the HUD and the strip whatever their widths (at x 1250 the strip, centred
 * in the room the HUD leaves since SP6b D8, covered it).
 */
export const XRAY_SKY_PIXEL = { x: 1396, y: 40 } as const;
/** How far a channel may read from the clear colour (SwiftShader's rounding). */
export const XRAY_CLEAR_TOL = 2;

/** Whether (r, g, b) is the X-ray's clear colour within `XRAY_CLEAR_TOL` per channel. */
export function clearColour(rgb: readonly number[]): boolean {
  return XRAY_CLEAR_RGB.every((c, i) => Math.abs((rgb[i] ?? -1000) - c) <= XRAY_CLEAR_TOL);
}

/** A y as the X-ray strip writes it: a negative one with the minus sign U+2212 (`stripText`). */
const stripY = (y: number): string => (y < 0 ? `−${-y}` : String(y));

/**
 * The strip's line for the band `yMin` … `yMax` by cave type, or by cave biome with `mode` 1 (`stripText` of
 * `src/ui/world/xrayStrip.ts`; a unit test pins it).
 */
export function xrayStripText(yMin: number, yMax: number, mode: 0 | 1 = 0): string {
  return `X-ray · y ${stripY(yMin)} … ${stripY(yMax)} · ${mode === 1 ? 'by cave biome' : 'by cave type'}`;
}

/** The strip's line at every depth (−64 … 319). */
export const XRAY_ALL_TEXT = xrayStripText(-64, 319);

/** The band a strip line names, or null when the text is not one. */
export function parseStripBand(text: string): { readonly yMin: number; readonly yMax: number } | null {
  const m = /^X-ray · y (−?\d+) … (−?\d+) · by cave type$/.exec(text);
  if (m === null) return null;
  const y = (s: string): number => (s.startsWith('−') ? -Number(s.slice(1)) : Number(s));
  return { yMin: y(m[1]!), yMax: y(m[2]!) };
}

/** Whether `band` is a first PageDown's from every depth with the eye at `eyeY`: 32 blocks holding ⌊eyeY⌋ (spec §5.3). */
export function firstStepBandOk(band: { readonly yMin: number; readonly yMax: number } | null, eyeY: number): boolean {
  return band !== null && band.yMax - band.yMin + 1 === 32 && band.yMin <= Math.floor(eyeY) && Math.floor(eyeY) <= band.yMax;
}

/** The cave parameter the step changes live (spec §10.9): Cave parameters' leaf, typed from its default 0.5. */
export const CAVE_EDIT = { id: 'pp-caves.cheese.offset', value: '0.45' } as const;
/** The Lowest y the slider check starts from (the band 0 … 319), so that a PageDown the world took would show. */
export const SLIDER_LOW_START = 0;

/**
 * The vertical `caves` slice shot's cut line (`?map`, drawn as the mountain line is, on a view at 2 blocks/px with the
 * ends ± 128 CSS px around its centre): 512 blocks along x through the cheese pose's row z = −52, in seed 42's default
 * region (−16, −16), which holds every kind.
 */
export const CAVE_LINE = {
  view: { x: 96, z: -52, bpp: 2, layer: 'relief' },
  a: [-160, -52],
  b: [352, -52],
} as const satisfies SmokeLine;

// ---------------------------------------------------------------- SP6b's review links and screenshots (SP6b spec §12.8, D14)

/**
 * SP6b's review poses (spec §12.8, D14), in D14's order: a cave of each biome in seed 42's default biome region (the
 * floor voxel inside its zone with the most of the biome's skin within 12 blocks, room for the eye and floor and ceiling
 * in view, ruling U13; the yaw along the floor), a biome border (plain cave looking into the abyss), the widest cavern
 * at the bottom (the rock floor's relief) and `cave_heavy`'s spawn. The `caves-biomes` run's
 * `.out/caveBiomes.examples.json` merged with the `caves` run's `bottomCavern`, committed as
 * `docs/superpowers/specs/assets/sp6b/caveBiomes.examples.json` (a unit test keeps every pose equal to it); each pose
 * opens on its own profile's world (`profileHash`). SP6a's `CAVE_POSES` stay as they are beside them.
 */
export const SP6B_POSES = {
  lush: { x: -1678.5, y: 49.5, z: 1744.5, yaw: 270, pitch: 0, profile: 'default' },
  dripstone: { x: -1524.5, y: 0.5, z: 1583.5, yaw: 135, pitch: 0, profile: 'default' },
  abyss: { x: -1315.5, y: -33.5, z: 1519.5, yaw: 270, pitch: 0, profile: 'default' },
  biomeBorder: { x: -1541.5, y: -51.5, z: 1349.5, yaw: 180, pitch: 0, profile: 'default' },
  bottomCavern: { x: 185.5, y: -38.5, z: -21.5, yaw: 45, pitch: -15, profile: 'default' },
  caveHeavySpawn: { x: 0.5, y: 101.5, z: 0.5, yaw: 0, pitch: 0, profile: 'cave_heavy' },
} as const satisfies Record<string, CaveExamplePose & { readonly profile: 'default' | 'cave_heavy' }>;
export type Sp6bPoseId = keyof typeof SP6B_POSES;
/** The SP6b poses in D14's order. */
export const SP6B_POSE_IDS = Object.keys(SP6B_POSES) as readonly Sp6bPoseId[];

/**
 * Where an SP6b link puts each pose's eye: `CAVE_AT`'s rule (the first corner of the pose's voxel whose four voxels of
 * the eye's row are open, else the first whose rock lies behind the view), on the pose's own profile (`uiSmoke.test.ts`
 * computes each with `solidAt`); for a pose in `SP6B_RAISED`, in the row one block up. bottomCavern's low corner
 * (185, −22) stands on the face of the x = 184 deepslate column, where the near plane cut into the wall and showed the
 * clear colour (Tasks 24-25's shots); its clear corner does not.
 */
export const SP6B_AT = {
  lush: [-1679, 1744],
  dripstone: [-1525, 1583],
  abyss: [-1316, 1519],
  biomeBorder: [-1542, 1349],
  bottomCavern: [186, -22],
  caveHeavySpawn: [0, 0],
} as const satisfies Record<Sp6bPoseId, readonly [number, number]>;

/**
 * The poses no corner of whose eye's row `CAVE_AT`'s rule accepts (every corner has rock beside the eye, not behind it):
 * the biome border's voxel is the floor of a one-wide slot under an open cave, so its link raises the eye one block,
 * into the cave, and takes the corner in that row (`uiSmoke.test.ts` checks both with `solidAt`). The biome poses have
 * the 3 × 3 voxels around them clear by their rule (ruling U13), so none is raised.
 */
export const SP6B_RAISED: readonly Sp6bPoseId[] = ['biomeBorder'];

/** An SP6b review pose as its link opens it: its corner (`SP6B_AT`), the eye one block up if raised, its profile. */
export function sp6bPose(id: Sp6bPoseId): CaveExamplePose & { readonly profile: 'default' | 'cave_heavy' } {
  const pose = SP6B_POSES[id];
  return { ...pose, y: pose.y + (SP6B_RAISED.includes(id) ? 1 : 0), at: SP6B_AT[id] };
}

/** The world page's hash of seed 42 on `profile` with no patch (`SEED_42_HASH` for the default profile). */
export function profileHash(profile: Sp7aProfile): string {
  return `#${mapHash({ ...START, profile })}`;
}

/** An SP6b review link as the Exit evidence writes it: its pose on its profile's world, in flight at `SHOT_RD`. */
export function sp6bLink(id: Sp6bPoseId): string {
  const pose = sp6bPose(id);
  return `/${caveQuery(pose, `&rd=${SHOT_RD}`, profileHash(pose.profile))}`;
}

/** The query of an SP6b review shot's page: the link's place at SHOT_RD on batch with the test hook, at `pitch`. */
export function sp6bShotQuery(id: Sp6bPoseId, pitch: number = SP6B_POSES[id].pitch): string {
  const pose = sp6bPose(id);
  return caveQuery({ ...pose, pitch }, `&rd=${SHOT_RD}&renderer=batch&wiTest=1`, profileHash(pose.profile));
}

/**
 * The X-ray shot's pitch at the dripstone pose (degrees, up): 20° up fills the view with the walls around the cave,
 * dripstone's, plain's and the abyss's below at the left.
 */
export const SP6B_XRAY_PITCH = 20;

/**
 * SP6b's review screenshots (spec §12.8), 1400 × 900, committed in `assets/sp6b/`: a lush, a dripstone cave and a
 * biome border with night vision (their walls read almost black at the light floor); the abyss at the light floor, then
 * with night vision; the widest bottom cavern before the rock floor (taken from a build of 441b67d, SP6a's generator,
 * at the same pose: not by `--shots`) and after it, with night vision; the X-ray by cave biome; the F3 HUD beside the
 * strip in their top container (§9.5); the horizontal Cave biome slice (`biome3d`, "Cave slice" by cave biome); the
 * map's caveBiome layer over the biome region (`SP6B_MAP`).
 */
export const SP6B_SHOTS = {
  lush: 'review-lush.png',
  dripstone: 'review-dripstone.png',
  abyss: 'review-abyss.png',
  abyssNightVision: 'review-abyss-night-vision.png',
  biomeBorder: 'review-biome-border.png',
  bottomBefore: 'review-bottom-before.png',
  bottomAfter: 'review-bottom-after.png',
  xrayBiome: 'review-xray-biome.png',
  sliceBiome3d: 'review-slice-biome3d.png',
  mapCaveBiome: 'review-map-cave-biome.png',
  hudStrip: 'review-hud-strip.png',
} as const;

/**
 * The map shot (SP6b spec §9.1): `?map` at seed 42 on the caveBiome layer over the biome region (`BIOME_REGION`, chunk
 * origin (−112, 80), 32 × 32 chunks), at a y holding all three biomes (a unit test checks with `caveBiomeIdAt`).
 */
export const SP6B_MAP = { view: { x: -1536, z: 1536, bpp: 4, layer: 'caveBiome' }, y: -32 } as const;

// ---------------------------------------------------------------- SP7a's review links and screenshots (SP7a spec §13.9, D16)

/** The profiles SP7a's review poses open on, each its own world (`profileHash`). */
export type Sp7aProfile = 'default' | 'large_biomes' | 'archipelago' | 'amplified' | 'floating_islands' | 'cave_heavy';

/**
 * SP7a's review poses at seed '42' (spec §13.9, D16), in §13.9's order, each on its own profile, as the harness computed
 * them: the caves runs' quick-tier `.out/sp7a.examples.<group>.json` merged (rulings P22: per pose the nearest its
 * profile's spawn over the three groups), committed as `docs/superpowers/specs/assets/sp7a/water.examples.json` (a unit
 * test keeps every pose equal to it). `waterfall1`-`waterfall3` the three tallest visible falls within 2 km of spawn
 * (the eye 24 blocks out at the fall's mid-height, facing it); `islandFall`; `lavaFall` and `lavaPool` (the abyss; night
 * vision suggested); `floodedUnderSea` (opened with the X-ray on: `review-xray-flooded.png`); `dryBelowSea`; `lake`;
 * `coastFancy`; `underwater` (6 blocks under the sea surface); `spillSlope` (Task 24's); `wallFront1`-`wallFront5`
 * (§13.9's water-wall fronts, the eye 16 blocks out on the dry side). No group found a `riverMouth`, and no water spring
 * is counted by `A5.springsTruncated` (no `truncatedN`): the file says so. The water step reads `coastFancy`,
 * `underwater` and `lavaPool` here (rulings P55); a link opens at `sp7aPose`.
 */
export const SP7A_POSES = {
  waterfall1: { x: -652.5, y: 85, z: -88.5, yaw: 0, pitch: 0, profile: 'amplified' },
  waterfall2: { x: -510.5, y: 115, z: -114.5, yaw: 90, pitch: 0, profile: 'amplified' },
  waterfall3: { x: -491.5, y: 164.5, z: -132.5, yaw: 180, pitch: 0, profile: 'amplified' },
  islandFall: { x: -314.5, y: 165.5, z: 60.5, yaw: 180, pitch: 0, profile: 'floating_islands' },
  lavaFall: { x: -1424.5, y: -45, z: 1435.5, yaw: 90, pitch: 0, profile: 'default' },
  lavaPool: { x: -1354.5, y: -49.5, z: 1328.5, yaw: 90, pitch: -30, profile: 'default' },
  floodedUnderSea: { x: 189.5, y: 38.5, z: -133.5, yaw: 90, pitch: 0, profile: 'archipelago' },
  dryBelowSea: { x: 13.5, y: 40.5, z: 0.5, yaw: 90, pitch: 0, profile: 'default' },
  lake: { x: -186.5, y: 131, z: 80.5, yaw: 0, pitch: -45, profile: 'large_biomes' },
  coastFancy: { x: 199.5, y: 65.5, z: -87.5, yaw: 0, pitch: -10, profile: 'archipelago' },
  underwater: { x: 208.5, y: 58, z: -90.5, yaw: 0, pitch: 0, profile: 'archipelago' },
  spillSlope: { x: -441, y: 128, z: 74, yaw: 0, pitch: -26.6, profile: 'amplified' },
  wallFront1: { x: 41.5, y: 29.5, z: 3.5, yaw: 270, pitch: 0, profile: 'cave_heavy' },
  wallFront2: { x: 0.5, y: 48.5, z: 14.5, yaw: 180, pitch: 0, profile: 'cave_heavy' },
  wallFront3: { x: -77.5, y: -36.5, z: -10.5, yaw: 90, pitch: 0, profile: 'default' },
  wallFront4: { x: -77.5, y: -5.5, z: 13.5, yaw: 270, pitch: 0, profile: 'cave_heavy' },
  wallFront5: { x: -106.5, y: 62.5, z: -42.5, yaw: 180, pitch: 0, profile: 'cave_heavy' },
} as const satisfies Record<string, CaveExamplePose & { readonly profile: Sp7aProfile }>;
export type Sp7aPoseId = keyof typeof SP7A_POSES;
/** The SP7a poses in §13.9's order. */
export const SP7A_POSE_IDS = Object.keys(SP7A_POSES) as readonly Sp7aPoseId[];

/**
 * The eyes a link opens at in place of a computed pose that shows nothing of what it names (the file's `eye` beside
 * the pose, with why): the fronts at the eyes the controller checked by screenshot and the user visited at Task 47
 * (§13.9's level pose stood inside rock or faced away for some); `lavaFall` at Task 26's aimed eye (the computed one,
 * 16 blocks out, is inside rock); `waterfall1` and `lavaPool` at `shots.mjs`' aimed eyes, a clear line of air to the
 * pose's voxel (the fall's computed eye stands in the lake at its foot, whose water hides it; the pool, one lava voxel
 * at the foot of a slot right under its computed eye, is out of that view).
 */
export const SP7A_EYES = {
  waterfall1: { x: -632, y: 99.5, z: -100, yaw: 301.4, pitch: -9.5 },
  lavaFall: { x: -1405, y: -42.5, z: 1447, yaw: 347.7, pitch: -9.6 },
  lavaPool: { x: -1350, y: -47.5, z: 1329, yaw: 276.3, pitch: -33.5 },
  wallFront1: { x: 32, y: 39.5, z: -14, yaw: 200.4, pitch: -28.2 },
  wallFront2: { x: 20, y: 52.5, z: 41, yaw: 298.3, pitch: -10.2 },
  wallFront3: { x: -65, y: -36.5, z: -13, yaw: 125.5, pitch: 0 },
  wallFront4: { x: -110, y: 6.5, z: 28, yaw: 48.7, pitch: -28.6 },
  wallFront5: { x: -128, y: 64.5, z: -23, yaw: 80.8, pitch: -5.2 },
} as const satisfies Partial<Record<Sp7aPoseId, CaveExamplePose>>;

/**
 * Where an SP7a link puts its eye (`SP7A_EYES`' where given, else the pose's): `CAVE_AT`'s rule on the eye's voxel
 * (⌊x⌋, ⌊y⌋, ⌊z⌋), on the pose's own profile (`uiSmoke.test.ts` computes each with `terrainSolidAt`): the first corner
 * whose four voxels of the eye's row are open, else the first whose rock lies behind the view.
 */
export const SP7A_AT = {
  waterfall1: [-632, -100],
  waterfall2: [-511, -115],
  waterfall3: [-492, -133],
  islandFall: [-315, 60],
  lavaFall: [-1405, 1447],
  lavaPool: [-1350, 1329],
  floodedUnderSea: [190, -134],
  dryBelowSea: [13, 0],
  lake: [-187, 80],
  coastFancy: [199, -88],
  underwater: [208, -91],
  spillSlope: [-441, 74],
  wallFront1: [32, -14],
  wallFront2: [20, 41],
  wallFront3: [-65, -13],
  wallFront4: [-110, 28],
  wallFront5: [-128, -23],
} as const satisfies Record<Sp7aPoseId, readonly [number, number]>;

/** An SP7a review pose as its link opens it: its eye (`SP7A_EYES`' or the pose's) at its corner (`SP7A_AT`), its profile. */
export function sp7aPose(id: Sp7aPoseId): CaveExamplePose & { readonly profile: Sp7aProfile } {
  const eyes: Partial<Record<Sp7aPoseId, CaveExamplePose>> = SP7A_EYES;
  const pose = SP7A_POSES[id];
  return { ...pose, ...eyes[id], at: SP7A_AT[id] };
}

/** An SP7a review link as the Exit evidence writes it: its pose on its profile's world, in flight at `SHOT_RD`. */
export function sp7aLink(id: Sp7aPoseId): string {
  const pose = sp7aPose(id);
  return `/${caveQuery(pose, `&rd=${SHOT_RD}`, profileHash(pose.profile))}`;
}

/** The query of an SP7a review shot's page: the link's place at SHOT_RD on batch with the test hook. */
export function sp7aShotQuery(id: Sp7aPoseId): string {
  const pose = sp7aPose(id);
  return caveQuery(pose, `&rd=${SHOT_RD}&renderer=batch&wiTest=1`, profileHash(pose.profile));
}

/**
 * The poses shot with night vision: the caves, whose walls read almost black at the light floor (as SP6b's shots). The
 * abyss's are shot without it, so that its darkness and the lava's light show.
 */
export const SP7A_NIGHT_VISION: readonly Sp7aPoseId[] = [
  'floodedUnderSea', 'dryBelowSea', 'wallFront1', 'wallFront2', 'wallFront3', 'wallFront4', 'wallFront5',
];

/**
 * SP7a's review screenshots (spec §13.9), 1400 × 900, committed in `assets/sp7a/`: one per link, `review-` and the
 * pose's id in kebab case (`spillSlope`'s is `review-spill-slope.png`), then the X-ray at `floodedUnderSea`, the
 * horizontal caves slice through its voxel (the aquifer's water) and the two water tiers at `coastFancy` (Fast on the
 * left half, Fancy on the right, each the centre 700 × 900 of its tier's frame: rulings P52).
 */
export const SP7A_SHOTS = {
  waterfall1: 'review-waterfall1.png',
  waterfall2: 'review-waterfall2.png',
  waterfall3: 'review-waterfall3.png',
  islandFall: 'review-island-fall.png',
  lavaFall: 'review-lava-fall.png',
  lavaPool: 'review-lava-pool.png',
  floodedUnderSea: 'review-flooded-under-sea.png',
  dryBelowSea: 'review-dry-below-sea.png',
  lake: 'review-lake.png',
  coastFancy: 'review-coast-fancy.png',
  underwater: 'review-underwater.png',
  spillSlope: 'review-spill-slope.png',
  wallFront1: 'review-wall-front1.png',
  wallFront2: 'review-wall-front2.png',
  wallFront3: 'review-wall-front3.png',
  wallFront4: 'review-wall-front4.png',
  wallFront5: 'review-wall-front5.png',
  xrayFlooded: 'review-xray-flooded.png',
  sliceAquifer: 'review-slice-aquifer.png',
  fastVsFancy: 'review-fast-vs-fancy.png',
} as const satisfies Record<Sp7aPoseId, string> & Record<string, string>;

/** Each tier's half of `review-fast-vs-fancy.png`: the centre 700 × 900 of its 1400 × 900 frame (rulings P52). */
export const FAST_FANCY_CLIP = { x: VIEWPORT.width / 4, y: 0, width: VIEWPORT.width / 2, height: VIEWPORT.height } as const;

// ---------------------------------------------------------------- SP7b's review links and shot sequences (SP7b spec §13.6, D15)

/**
 * SP7b's review poses at seed '42' (spec §13.6, D15), in §13.6's order and then R27 item 3's ramp, each on its own
 * profile, committed as `docs/superpowers/specs/assets/sp7b/water.examples.json` (rulings P42: each pose with its own
 * tier and head; a unit test keeps every pose equal to it). `waterfall1`-`waterfall3`, `islandFall` and `lavaFall` are
 * SP7a's (re-checked at head: each still faces its fall), each opening a fresh world whose fall plays when the loading
 * screen lifts; `approach1` the eye 9 chunks from `waterfall1`'s spring column, facing it, outside the default
 * simulation distance; `coastFancy1` and `coastFancy2` the user's screenshots' eyes (Task 24's yaw and pitch, rulings
 * P44); `floodedCeiling` the flooded pocket whose ceiling steps (Task 22's scan: no spot of the slit seen before 71161d7
 * is recorded) and, the pocket being small, `floodedCeiling2` closer over its edge; `springNotch` the nearest water
 * spring to spawn whose outlet is in view from the open, the eye 8 blocks out facing the notch; `riverMouth` (Task 26);
 * `slopedRamp` close over the largest merged sloped water top of the coast (rulings R27 item 3). A link opens at
 * `sp7bPose`.
 */
export const SP7B_POSES = {
  waterfall1: { x: -652.5, y: 85, z: -88.5, yaw: 0, pitch: 0, profile: 'amplified' },
  waterfall2: { x: -510.5, y: 115, z: -114.5, yaw: 90, pitch: 0, profile: 'amplified' },
  waterfall3: { x: -491.5, y: 164.5, z: -132.5, yaw: 180, pitch: 0, profile: 'amplified' },
  islandFall: { x: -314.5, y: 165.5, z: 60.5, yaw: 180, pitch: 0, profile: 'floating_islands' },
  lavaFall: { x: -1424.5, y: -45, z: 1435.5, yaw: 90, pitch: 0, profile: 'default' },
  approach1: { x: -524, y: 150.5, z: -60, yaw: 291.7, pitch: -28.3, profile: 'amplified' },
  coastFancy1: { x: 432.8, y: 72.7, z: 13.3, yaw: 90, pitch: -65, profile: 'archipelago' },
  coastFancy2: { x: 209.2, y: 65.6, z: -76.3, yaw: 290, pitch: -20, profile: 'archipelago' },
  floodedCeiling: { x: 189, y: 24.6, z: -151, yaw: 184.8, pitch: -6, profile: 'archipelago' },
  floodedCeiling2: { x: 189, y: 25.4, z: -147, yaw: 194.4, pitch: -35.4, profile: 'archipelago' },
  springNotch: { x: -370, y: 128.5, z: 296, yaw: 93.6, pitch: -20.5, profile: 'default' },
  riverMouth: { x: 63.5, y: 80, z: 447.5, yaw: 0, pitch: -60, profile: 'archipelago' },
  slopedRamp: { x: 424, y: 67.5, z: 18, yaw: 187.1, pitch: -44.1, profile: 'archipelago' },
} as const satisfies Record<string, CaveExamplePose & { readonly profile: Sp7aProfile }>;
export type Sp7bPoseId = keyof typeof SP7B_POSES;
/** The SP7b poses in the file's order. */
export const SP7B_POSE_IDS = Object.keys(SP7B_POSES) as readonly Sp7bPoseId[];

/**
 * The eyes SP7b's links open at in place of the computed pose (the file's `eye` beside the pose, with why): SP7a's
 * recorded ones (rulings P43; `SP7A_EYES`'), and `riverMouth`'s, which looks north over the mouth from the river's side
 * where the computed one (17 above its west end, pitch −60) frames mostly open sea (rulings R30 item 2).
 */
export const SP7B_EYES = {
  waterfall1: { x: -632, y: 99.5, z: -100, yaw: 301.4, pitch: -9.5 },
  lavaFall: { x: -1405, y: -42.5, z: 1447, yaw: 347.7, pitch: -9.6 },
  riverMouth: { x: 79, y: 84, z: 472, yaw: 0, pitch: -45 },
} as const satisfies Partial<Record<Sp7bPoseId, CaveExamplePose>>;

/**
 * Where an SP7b link puts its eye (`SP7B_EYES`' where given, else the pose's): `SP7A_AT`'s rule on the eye's voxel, on
 * the pose's own profile (`uiSmoke.test.ts` computes each with `terrainSolidAt`).
 */
export const SP7B_AT = {
  waterfall1: [-632, -100],
  waterfall2: [-511, -115],
  waterfall3: [-492, -133],
  islandFall: [-315, 60],
  lavaFall: [-1405, 1447],
  approach1: [-524, -60],
  coastFancy1: [432, 13],
  coastFancy2: [209, -77],
  floodedCeiling: [189, -151],
  floodedCeiling2: [189, -147],
  springNotch: [-370, 296],
  riverMouth: [79, 472],
  slopedRamp: [424, 18],
} as const satisfies Record<Sp7bPoseId, readonly [number, number]>;

/** An SP7b review pose as its link opens it: its eye (`SP7B_EYES`' or the pose's) at its corner (`SP7B_AT`), its profile. */
export function sp7bPose(id: Sp7bPoseId): CaveExamplePose & { readonly profile: Sp7aProfile } {
  const eyes: Partial<Record<Sp7bPoseId, CaveExamplePose>> = SP7B_EYES;
  return { ...SP7B_POSES[id], ...eyes[id], at: SP7B_AT[id] };
}

/** An SP7b review link as the Exit evidence writes it: its pose on its profile's world, in flight at `SHOT_RD`. */
export function sp7bLink(id: Sp7bPoseId): string {
  const pose = sp7bPose(id);
  return `/${caveQuery(pose, `&rd=${SHOT_RD}`, profileHash(pose.profile))}`;
}

/**
 * The query of an SP7b shot's page: the link's place at SHOT_RD on batch with the hook, in the capture mode (`shot=1`:
 * no HUD, no notices, no loading screen's fade, 08:00 paused), so a sequence's first frame is the first after the lift.
 */
export function sp7bShotQuery(id: Sp7bPoseId): string {
  const pose = sp7bPose(id);
  return caveQuery(pose, `&rd=${SHOT_RD}&renderer=batch&wiTest=1&shot=1`, profileHash(pose.profile));
}

/** The fall links, each shot as a sequence after the loading screen lifts (spec §13.6). */
export const SP7B_FALLS: readonly Sp7bPoseId[] = ['waterfall1', 'waterfall2', 'waterfall3', 'islandFall', 'lavaFall'];
/** The links shot on both water tiers once their reveals ended (spec §13.6: the coast links, the flooded cave, the notch). */
export const SP7B_TIERS: readonly Sp7bPoseId[] = ['coastFancy1', 'coastFancy2', 'floodedCeiling', 'floodedCeiling2', 'springNotch'];
/** The links shot with night vision: the flooded pocket, whose sky light is 0 (Task 22's shots). */
export const SP7B_NIGHT_VISION: readonly Sp7bPoseId[] = ['floodedCeiling', 'floodedCeiling2'];

/**
 * The seconds after the loading screen lifts at which a link's sequence is shot (spec §13.6, rulings P45: the wall
 * clock): a fall's 0, 2, 5 and 12 (lava's 0, 15, 40 and 70, six times slower), `springNotch`'s 0 and 2 (during its
 * reveal); none for the others.
 */
export function shotTimes(id: Sp7bPoseId): readonly number[] {
  if (id === 'lavaFall') return [0, 15, 40, 70];
  if (SP7B_FALLS.includes(id)) return [0, 2, 5, 12];
  return id === 'springNotch' ? [0, 2] : [];
}

/** One SP7b review shot: its link, its second in a sequence (null: once the reveals ended), its tier (null: Fancy, the default, stored explicitly). */
export interface Sp7bShot { readonly pose: Sp7bPoseId; readonly t: number | null; readonly tier: 'fast' | 'fancy' | null; readonly file: string }

/** A shot's file: `review-<link in kebab case>[-<t>s][-fast|-fancy].png` (spec §13.6; `review-lava-fall-15s.png`). */
export function sp7bShotFile(pose: Sp7bPoseId, t: number | null, tier: 'fast' | 'fancy' | null): string {
  const kebab = pose.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
  return `review-${kebab}${t === null ? '' : `-${t}s`}${tier === null ? '' : `-${tier}`}.png`;
}

/**
 * SP7b's review shots (spec §13.6, 1400 × 900, committed in `assets/sp7b/`), per link in order: its sequence
 * (`shotTimes`), then Fast and Fancy for `SP7B_TIERS`, else one shot, unless the link had a sequence of its own.
 */
export const SP7B_SHOTS: readonly Sp7bShot[] = SP7B_POSE_IDS.flatMap((pose): Sp7bShot[] => {
  const seq = shotTimes(pose).map((t) => ({ pose, t, tier: null, file: sp7bShotFile(pose, t, null) }));
  const tiers = SP7B_TIERS.includes(pose)
    ? (['fast', 'fancy'] as const).map((tier) => ({ pose, t: null, tier, file: sp7bShotFile(pose, null, tier) }))
    : seq.length > 0 ? [] : [{ pose, t: null, tier: null, file: sp7bShotFile(pose, null, null) }];
  return [...seq, ...tiers];
});

// ---------------------------------------------------------------- SP7c's review links and shot sequences (SP7c spec §13.1, D14)

/**
 * SP7c's review poses at seed '42' (spec §13.1, D14), in §13.1's order, each on its own profile, committed as
 * `docs/superpowers/specs/assets/sp7c/water.examples.json` (each pose with its tier, head and action; a unit test keeps
 * every pose and action equal to it). Each came from a scratch scan at Task 45's head over the caves metric's quick
 * regions of seed '42' and eight more 32 × 32 regions (the generator's water classified by `createPermanence`), the eye a
 * dry voxel whose 3 × 3 × 3 is dry, seeing the action's voxel (and a second target where named) on a clear line,
 * facing them:
 * - `lakeRim`: the only lake rim found that drains its lake into open air with the whole lake inside the rim column's
 *   3 × 3 (Point 1 (a)'s bound): an 89-voxel lake, a pond in a cliff's pocket and its spill stepping down the face, the
 *   rim beside the spill 6 below the pond (75 lake voxels above the gap); every other lake of those regions is sealed
 *   by ground at least 2 thick. L15's pose is a flooded cave, not a lake rim (rulings R42), so this link is its own;
 * - `springFall`: SP7b's `waterfall1` (its eye, `SP7B_EYES`'), stone placed into the spring's outlet, the voxel the
 *   whole fall hangs from, and broken 20 s later;
 * - `floodedCave`: L15's flood (rulings R42: the closed flooded cave def110k, 110,540 finite voxels in its region,
 *   larger than `floodedUnderSea`'s and `floodedCeiling`'s), its rim (187, −6, −1) opened from 7 blocks away in the
 *   dry net;
 * - `seaIntoCave`: a sea wall 8 below the sea's level, one voxel between the sea and a dry cave of 2,553 voxels;
 * - `bucketPlain`: a flat 5 × 5 at a lake's level, 3 blocks from it: a full bucket (8/8 finite, 144) placed on the
 *   plain and the lake's voxel beside it taken (written as air, no fluid: the hook posts no `bucket: 'take'`);
 * - `seaCave` (re-scanned by Task 45c, rulings R46: the first rim stood beside falling water, which does not spread
 *   sideways, so its break moved nothing): a stone rim beside a resting source of a flooded cave joined to the sea
 *   inside its window (its tagged body of 5,674 voxels all permanent) and dry dark cave air: opened, the water runs out
 *   and falls 5 blocks into the cave (34 voxels newly wet, at rest 98 ticks after the break) while the body stays
 *   full, every change inside the rim column's 3 × 3;
 * - `farSeaCave`: a rim between a finite flooded body (11,698 voxels) whose tagged water the global flood joins to the
 *   sea (its component of 37,740 reaching the sea through other columns' windows) and a dry net;
 * - `lakeBySea`: a lake 15.3 blocks from the sea, seen from above with the sea.
 * The four cave links' yaws are turned off the scan's facing (`floodedCave` −15°, `seaIntoCave` −15°, `seaCave` −15°,
 * `farSeaCave` −15°; the action's voxel still in view): their eyes sit on voxel corners (`SP7C_AT`), so an axis-aligned
 * yaw lays the voxel face planes through or beside the eye along the view, and the frame split at its centre line
 * (Task 45's review I-3: rock faces in the eye's plane drawn edge-on, or a rock wall beside a water body seen
 * through to the open sea; not a renderer fault).
 */
export const SP7C_POSES = {
  lakeRim: { x: -312.5, y: 144.5, z: -25.5, yaw: 352.9, pitch: -68, profile: 'default' },
  springFall: { x: -632, y: 99.5, z: -100, yaw: 301.4, pitch: -9.5, profile: 'amplified' },
  floodedCave: { x: 180.5, y: -4.5, z: -0.5, yaw: 75, pitch: -8.1, profile: 'default' },
  seaIntoCave: { x: -22.5, y: 55.5, z: -493.5, yaw: 56.6, pitch: 0, profile: 'archipelago' },
  bucketPlain: { x: -245.5, y: 126.5, z: 33.5, yaw: 151.4, pitch: -41.3, profile: 'floating_islands' },
  seaCave: { x: -129.5, y: 42.5, z: 494.5, yaw: 151.6, pitch: -28, profile: 'default' },
  farSeaCave: { x: -80.5, y: -39.5, z: 578.5, yaw: 345, pitch: 15.9, profile: 'default' },
  lakeBySea: { x: -644.5, y: 99.5, z: -104.5, yaw: 5.2, pitch: -77.5, profile: 'amplified' },
} as const satisfies Record<string, CaveExamplePose & { readonly profile: Sp7aProfile }>;
export type Sp7cPoseId = keyof typeof SP7C_POSES;
/** The SP7c poses in the file's order. */
export const SP7C_POSE_IDS = Object.keys(SP7C_POSES) as readonly Sp7cPoseId[];

/** One edit of a link's action: voxel `at` set to `state` with fluid byte `fluid`, `afterS` seconds after the first. */
export interface Sp7cAction { readonly at: readonly [number, number, number]; readonly state: number; readonly fluid: number; readonly afterS: number }

/**
 * Each link's action (spec §13.1), through the page's edit path (`__wiTest.edit`), in order: `lakeRim` the rim voxel to
 * air; `springFall` stone into the fall's outlet at 0 s, air at 20 s; `floodedCave`, `seaCave` and `farSeaCave` the rim
 * into the dry space to air; `seaIntoCave` the sea wall's voxel to air; `bucketPlain` 144 (a full bucket: `WATER_SOURCE`
 * with `FLUID_FINITE`) on the plain and the lake's voxel beside it to air; `lakeBySea` none.
 */
export const SP7C_ACTIONS: Readonly<Record<Sp7cPoseId, readonly Sp7cAction[]>> = {
  lakeRim: [{ at: [-313, 131, -27], state: SMOKE_STATE.air, fluid: 0, afterS: 0 }],
  springFall: [{ at: [-653, 105, -113], state: SMOKE_STATE.stone, fluid: 0, afterS: 0 }, { at: [-653, 105, -113], state: SMOKE_STATE.air, fluid: 0, afterS: 20 }],
  floodedCave: [{ at: [187, -6, -1], state: SMOKE_STATE.air, fluid: 0, afterS: 0 }],
  seaIntoCave: [{ at: [-17, 55, -496], state: SMOKE_STATE.air, fluid: 0, afterS: 0 }],
  bucketPlain: [{ at: [-243, 121, 40], state: SMOKE_STATE.air, fluid: SMOKE_FULL_BUCKET, afterS: 0 }, { at: [-243, 120, 37], state: SMOKE_STATE.air, fluid: 0, afterS: 0 }],
  seaCave: [{ at: [-130, 42, 504], state: SMOKE_STATE.air, fluid: 0, afterS: 0 }],
  farSeaCave: [{ at: [-81, -38, 571], state: SMOKE_STATE.air, fluid: 0, afterS: 0 }],
  lakeBySea: [],
};

/**
 * Where an SP7c link puts its eye: `SP7A_AT`'s rule on the eye's voxel, on the pose's own profile (`uiSmoke.test.ts`
 * computes each with `terrainSolidAt`).
 */
export const SP7C_AT = {
  lakeRim: [-313, -26],
  springFall: [-632, -100],
  floodedCave: [180, -1],
  seaIntoCave: [-23, -494],
  bucketPlain: [-246, 33],
  seaCave: [-130, 494],
  farSeaCave: [-81, 578],
  lakeBySea: [-645, -105],
} as const satisfies Record<Sp7cPoseId, readonly [number, number]>;

/** An SP7c review pose as its link opens it: its eye at its corner (`SP7C_AT`), its profile. */
export function sp7cPose(id: Sp7cPoseId): CaveExamplePose & { readonly profile: Sp7aProfile } {
  return { ...SP7C_POSES[id], at: SP7C_AT[id] };
}

/** An SP7c review link as the Exit evidence writes it: its pose on its profile's world, in flight at `SHOT_RD`. */
export function sp7cLink(id: Sp7cPoseId): string {
  const pose = sp7cPose(id);
  return `/${caveQuery(pose, `&rd=${SHOT_RD}`, profileHash(pose.profile))}`;
}

/** The query of an SP7c shot's page: the link's place at SHOT_RD on batch with the hook, in the capture mode (`shot=1`). */
export function sp7cShotQuery(id: Sp7cPoseId): string {
  const pose = sp7cPose(id);
  return caveQuery(pose, `&rd=${SHOT_RD}&renderer=batch&wiTest=1&shot=1`, profileHash(pose.profile));
}

/** The query of the `sim` step's page: `lakeRim`'s place at `WORLD_RD` on batch with the hook (the HUD shown). */
export function simStepQuery(): string {
  const pose = sp7cPose('lakeRim');
  return caveQuery(pose, `&rd=${WORLD_RD}&renderer=batch&wiTest=1`, profileHash(pose.profile));
}

/**
 * The seconds after a link's first action at which its shots are taken (spec §13.1; the plan's): `lakeRim` 0, 15, 60
 * and 180 (the ripple spreading back from the gap, the lake ending at it); `seaCave` and `farSeaCave` 0 and 60 (full,
 * draining); `springFall` 5, 25 and 45 (pulled back, returning, returned); `seaIntoCave` 0 and 10; `floodedCave` 0 and
 * 60; `bucketPlain` 0 and 10. A link with none has one shot 2 s after its action, or once its stream settled with none.
 */
export const SP7C_SEQUENCES: Readonly<Partial<Record<Sp7cPoseId, readonly number[]>>> = {
  lakeRim: [0, 15, 60, 180],
  seaCave: [0, 60],
  farSeaCave: [0, 60],
  springFall: [5, 25, 45],
  seaIntoCave: [0, 10],
  floodedCave: [0, 60],
  bucketPlain: [0, 10],
};

/** The links in a cave, shot with night vision (their sky light is 0). */
export const SP7C_NIGHT_VISION: readonly Sp7cPoseId[] = ['floodedCave', 'seaIntoCave', 'seaCave', 'farSeaCave'];

/** A shot's file: `review-<link in kebab case>[-<t>s].png` (spec §13.1; `review-lake-rim-15s.png`). */
export function sp7cShotFile(pose: Sp7cPoseId, t: number | null): string {
  return `review-${pose.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}${t === null ? '' : `-${t}s`}.png`;
}

/** SP7c's review shots (spec §13.1, 1400 × 900, committed in `assets/sp7c/`), per link in order: its sequence, else one. */
export const SP7C_SHOTS: readonly string[] = SP7C_POSE_IDS.flatMap((id) => (SP7C_SEQUENCES[id] ?? [null]).map((t) => sp7cShotFile(id, t)));

// ---------------------------------------------------------------- SP7d's review links and shot sequences (SP7d spec §12.1, D8)

/**
 * SP7d's review poses at seed '42' (spec §12.1, D8), in the plan's order, each on its own profile, committed as
 * `docs/superpowers/specs/assets/sp7d/water.examples.json` (each pose with its tier, head, action and the scan's note; a
 * unit test keeps every pose and action equal to it). Task 24's scratch scans re-read SP7c Task 45's fourteen regions of
 * seed '42' (its `water.examples.json` `source`), each generated to L through the harness (`genRegion`) and its water
 * classified by `createPermanence` under rule R-A′ (D11) and the shared path (D12):
 * - `smallCave` (new, proposal 2: the small water that still drains, in `floodedCave`'s place; re-posed by Task 24b,
 *   rulings R34, so its level visibly drops): a closed cave body of 632 voxels in default (16, 16), all classed
 *   finite, fitting R-A′'s footprint on both axes, its surface (100 voxels at y 26 and below) open to the cave's air;
 *   its rim (670, 20, 445), a voxel of the body's floor with dry air under it in a net past 30,000 voxels; opened, it
 *   drains (465 voxels lowered by 60 s, at rest at 122 s with 570 lowered). The eye, 8.4 blocks from the surface's
 *   centroid (about 4.5 above the water top) in the cave's air, sees 49 of its voxels, which drop 6.4 blocks on average
 *   by 60 s; no lava in view;
 * - `floodedCave`: SP7c's link (def110k's rim (187, −6, −1)), its body now permanent (larger than 1,000 voxels and
 *   wider than R-A′'s footprint): the rim opens into a flow of at most 12 blocks and the cave stays full;
 * - `springFall`: SP7c's link (SP7b's `waterfall1`), its fall and lake (`lakeBySea`'s) permanent: stone into the outlet
 *   at 0 s, a stone into the cut fall's column at 2 s (§12.1: extra blocks only diverting a stream of at most 12
 *   blocks), the outlet broken at 20 s, so the fall comes back onto the stone and the lake stays full;
 * - `farSeaCave`: SP7c's link, its body now permanent (it drained under SP7c): it stays full;
 * - `bucketPlain`: SP7c's place (a flat 5 × 5 at the lake's level, the lake 3 blocks away, permanent now): a full bucket
 *   on the plain at 0 s, taken back at the same voxel at 15 s (the gather-take, §9.3: nothing left), and a take on the
 *   lake's surface voxel at 16 s, refused `'permanent'` (D4: no dent);
 * - `lakeRim`: SP7c's link, its 89-voxel pond still finite (it fits R-A′'s footprint): it still drains;
 * - `lakeBySea`: SP7c's link, its lake now permanent (it was finite).
 * SP7c's four cave links' yaws (Task 45's review I-3) are kept for the links SP7d re-uses.
 */
export const SP7D_POSES = {
  smallCave: { x: 682.5, y: 31.5, z: 442.5, yaw: 276.8, pitch: -68.4, profile: 'default' },
  floodedCave: { x: 180.5, y: -4.5, z: -0.5, yaw: 75, pitch: -8.1, profile: 'default' },
  springFall: { x: -632, y: 99.5, z: -100, yaw: 301.4, pitch: -9.5, profile: 'amplified' },
  farSeaCave: { x: -80.5, y: -39.5, z: 578.5, yaw: 345, pitch: 15.9, profile: 'default' },
  bucketPlain: { x: -245.5, y: 126.5, z: 33.5, yaw: 151.4, pitch: -41.3, profile: 'floating_islands' },
  lakeRim: { x: -312.5, y: 144.5, z: -25.5, yaw: 352.9, pitch: -68, profile: 'default' },
  lakeBySea: { x: -644.5, y: 99.5, z: -104.5, yaw: 5.2, pitch: -77.5, profile: 'amplified' },
} as const satisfies Record<string, CaveExamplePose & { readonly profile: Sp7aProfile }>;
export type Sp7dPoseId = keyof typeof SP7D_POSES;
/** The SP7d poses in the file's order. */
export const SP7D_POSE_IDS = Object.keys(SP7D_POSES) as readonly Sp7dPoseId[];

/**
 * One edit of an SP7d link's action: `Sp7cAction`'s, or with `take` the empty bucket at `at` (`__wiTest.take`; its
 * `state` and `fluid` unused, air and 0).
 */
export interface Sp7dAction extends Sp7cAction { readonly take?: true }

/**
 * Each link's action (spec §12.1), through the page's edit path (`__wiTest.edit`, or `__wiTest.take` for a take), in
 * order: `smallCave` its rim to air; `floodedCave`, `farSeaCave` and `lakeRim` SP7c's rims to air; `springFall` stone
 * into the outlet at 0 s, stone into the cut fall's column at 2 s, the outlet to air at 20 s; `bucketPlain` a full bucket
 * (`SMOKE_FULL_BUCKET`) on the plain at 0 s, the take at the same voxel at 15 s (reply 'ok') and a take on the lake's
 * surface voxel at 16 s (refused `'permanent'`); `lakeBySea` none.
 */
export const SP7D_ACTIONS: Readonly<Record<Sp7dPoseId, readonly Sp7dAction[]>> = {
  smallCave: [{ at: [670, 20, 445], state: SMOKE_STATE.air, fluid: 0, afterS: 0 }],
  floodedCave: [{ at: [187, -6, -1], state: SMOKE_STATE.air, fluid: 0, afterS: 0 }],
  springFall: [
    { at: [-653, 105, -113], state: SMOKE_STATE.stone, fluid: 0, afterS: 0 }, { at: [-653, 100, -113], state: SMOKE_STATE.stone, fluid: 0, afterS: 2 },
    { at: [-653, 105, -113], state: SMOKE_STATE.air, fluid: 0, afterS: 20 },
  ],
  farSeaCave: [{ at: [-81, -38, 571], state: SMOKE_STATE.air, fluid: 0, afterS: 0 }],
  bucketPlain: [
    { at: [-243, 121, 40], state: SMOKE_STATE.air, fluid: SMOKE_FULL_BUCKET, afterS: 0 },
    { at: [-243, 121, 40], state: SMOKE_STATE.air, fluid: 0, afterS: 15, take: true },
    { at: [-243, 120, 37], state: SMOKE_STATE.air, fluid: 0, afterS: 16, take: true },
  ],
  lakeRim: [{ at: [-313, 131, -27], state: SMOKE_STATE.air, fluid: 0, afterS: 0 }],
  lakeBySea: [],
};

/**
 * Where an SP7d link puts its eye: `SP7A_AT`'s rule on the eye's voxel, on the pose's own profile (`uiSmoke.test.ts`
 * computes each with `terrainSolidAt`; the links SP7d re-uses keep `SP7C_AT`'s).
 */
export const SP7D_AT = {
  smallCave: [682, 442],
  floodedCave: [180, -1],
  springFall: [-632, -100],
  farSeaCave: [-81, 578],
  bucketPlain: [-246, 33],
  lakeRim: [-313, -26],
  lakeBySea: [-645, -105],
} as const satisfies Record<Sp7dPoseId, readonly [number, number]>;

/** An SP7d review pose as its link opens it: its eye at its corner (`SP7D_AT`), its profile. */
export function sp7dPose(id: Sp7dPoseId): CaveExamplePose & { readonly profile: Sp7aProfile } {
  return { ...SP7D_POSES[id], at: SP7D_AT[id] };
}

/** An SP7d review link as the spec's `### Water` writes it: its pose on its profile's world, in flight at `SHOT_RD`. */
export function sp7dLink(id: Sp7dPoseId): string {
  const pose = sp7dPose(id);
  return `/${caveQuery(pose, `&rd=${SHOT_RD}`, profileHash(pose.profile))}`;
}

/** The query of an SP7d shot's page: the link's place at SHOT_RD on batch with the hook, in the capture mode (`shot=1`). */
export function sp7dShotQuery(id: Sp7dPoseId): string {
  const pose = sp7dPose(id);
  return caveQuery(pose, `&rd=${SHOT_RD}&renderer=batch&wiTest=1&shot=1`, profileHash(pose.profile));
}

/**
 * The seconds after a link's first action at which its shots are taken (spec §12.1; the plan's, but `smallCave`'s,
 * rulings R34): `smallCave` 0, 60 and 120 (full, lower, near rest); `floodedCave` 0 and 30 (a flow of at most 12
 * blocks, the cave full); `springFall` 5, 25 and 45 (cut, restored, the lake full); `farSeaCave` 0 and 60 (full);
 * `bucketPlain` 0, 10 and 20 (placed, spread, taken); `lakeRim` 0 and 60 (still drains). `lakeBySea` has none: one shot
 * once its stream settled.
 */
export const SP7D_SEQUENCES: Readonly<Partial<Record<Sp7dPoseId, readonly number[]>>> = {
  smallCave: [0, 60, 120],
  floodedCave: [0, 30],
  springFall: [5, 25, 45],
  farSeaCave: [0, 60],
  bucketPlain: [0, 10, 20],
  lakeRim: [0, 60],
};

/** The links shot with night vision (spec §12.1; the plan's): the caves. */
export const SP7D_NIGHT_VISION: readonly Sp7dPoseId[] = ['smallCave', 'floodedCave', 'farSeaCave'];

/** A shot's file, `sp7cShotFile`'s rule: `review-<link in kebab case>[-<t>s].png` (`review-small-cave-60s.png`). */
export function sp7dShotFile(pose: Sp7dPoseId, t: number | null): string {
  return `review-${pose.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}${t === null ? '' : `-${t}s`}.png`;
}

/** SP7d's review shots (spec §12.1, 1400 × 900, committed in `assets/sp7d/`), per link in order: its sequence, else one. */
export const SP7D_SHOTS: readonly string[] = SP7D_POSE_IDS.flatMap((id) => (SP7D_SEQUENCES[id] ?? [null]).map((t) => sp7dShotFile(id, t)));

// ---------------------------------------------------------------- SP7f's review links and shot sequences (SP7f spec §12)

/**
 * SP7f's review poses at seed '42' (spec §12), in the plan's order, each on its own profile, committed as
 * `docs/superpowers/specs/assets/sp7f/water.examples.json` (each pose with its action, the generated world's `seen` at
 * each action's voxel, its sequence and the before pictures it pairs with; a unit test keeps every pose and action equal
 * to it). Task 22's scratch scans (`.superpowers/sp7f/t22/`, never committed) placed the new ones on GENERATOR_VERSION
 * 11's generated world; the file records each scan's rule and its candidates:
 * - `wallFront1`-`wallFront5`: SP7a's eyes (`SP7A_EYES`), unchanged, before and after;
 * - `floodedCeiling2`, `coastFancy1`, `coastFancy2`: SP7b's poses (`SP7B_POSES`), unchanged;
 * - `inlandPond`: default, over the hollows filled to y 63 at x 664 … 712, z −220 … −180;
 * - `seam`: the cut front of Task 18's quick seam record, in open cave air, whose touch runs on the furthest (cave_heavy
 *   (166, −16, 208)): stone then air at the open voxel beside its last voxel, so the terrain is as generated and the
 *   front is touched;
 * - `bigRim`: the rim of a lake over 1,000 voxels with the largest predicted flow in Task 4's four regions (amplified
 *   (−806, 176, 15), 1,357 voxels): broken, then plugged at 30 s;
 * - `floatingBreak`: floating_islands' break at (−175, 49, −180), which never came to rest before SP7f (spec §5 D3);
 * - `lowLakeRim`: default, the rim of the lake at y 61 over x −3736 … −3680, z 1412 … 1462 (spec §5 D5);
 * - `springFall`: SP7d's pose and action (`SP7D_POSES`, `SP7D_ACTIONS`).
 */
export const SP7F_POSES = {
  wallFront1: { x: 32, y: 39.5, z: -14, yaw: 200.4, pitch: -28.2, profile: 'cave_heavy' },
  wallFront2: { x: 20, y: 52.5, z: 41, yaw: 298.3, pitch: -10.2, profile: 'cave_heavy' },
  wallFront3: { x: -65, y: -36.5, z: -13, yaw: 125.5, pitch: 0, profile: 'default' },
  wallFront4: { x: -110, y: 6.5, z: 28, yaw: 48.7, pitch: -28.6, profile: 'cave_heavy' },
  wallFront5: { x: -128, y: 64.5, z: -23, yaw: 80.8, pitch: -5.2, profile: 'cave_heavy' },
  floodedCeiling2: { x: 189, y: 25.4, z: -147, yaw: 194.4, pitch: -35.4, profile: 'archipelago' },
  coastFancy1: { x: 432.8, y: 72.7, z: 13.3, yaw: 90, pitch: -65, profile: 'archipelago' },
  coastFancy2: { x: 209.2, y: 65.6, z: -76.3, yaw: 290, pitch: -20, profile: 'archipelago' },
  inlandPond: { x: 690.5, y: 87.5, z: -191.5, yaw: 277.6, pitch: -67.4, profile: 'default' },
  seam: { x: 172.5, y: -10.5, z: 202.5, yaw: 236, pitch: -70.8, profile: 'cave_heavy' },
  bigRim: { x: -798.5, y: 183.5, z: 15.5, yaw: 268.5, pitch: -78.1, profile: 'amplified' },
  floatingBreak: { x: -178.5, y: 51.5, z: -169.5, yaw: 20, pitch: -44.9, profile: 'floating_islands' },
  lowLakeRim: { x: -3705.5, y: 88.5, z: 1435.5, yaw: 92.5, pitch: -70.8, profile: 'default' },
  springFall: { x: -632, y: 99.5, z: -100, yaw: 301.4, pitch: -9.5, profile: 'amplified' },
} as const satisfies Record<string, CaveExamplePose & { readonly profile: Sp7aProfile }>;
export type Sp7fPoseId = keyof typeof SP7F_POSES;
/** The SP7f poses in the file's order. */
export const SP7F_POSE_IDS = Object.keys(SP7F_POSES) as readonly Sp7fPoseId[];

/**
 * Each link's action (spec §12), through the page's edit path, `SP7D_ACTIONS`' form: `seam` stone then air at once into
 * the open voxel beside its front's last voxel; `bigRim` the rim to air at 0 s and stone again at 30 s; `floatingBreak`
 * the break to air; `springFall` SP7d's; the others none.
 */
export const SP7F_ACTIONS: Readonly<Record<Sp7fPoseId, readonly Sp7dAction[]>> = {
  wallFront1: [],
  wallFront2: [],
  wallFront3: [],
  wallFront4: [],
  wallFront5: [],
  floodedCeiling2: [],
  coastFancy1: [],
  coastFancy2: [],
  inlandPond: [],
  seam: [{ at: [166, -16, 207], state: SMOKE_STATE.stone, fluid: 0, afterS: 0 }, { at: [166, -16, 207], state: SMOKE_STATE.air, fluid: 0, afterS: 0 }],
  bigRim: [{ at: [-806, 176, 15], state: SMOKE_STATE.air, fluid: 0, afterS: 0 }, { at: [-806, 176, 15], state: SMOKE_STATE.stone, fluid: 0, afterS: 30 }],
  floatingBreak: [{ at: [-175, 49, -180], state: SMOKE_STATE.air, fluid: 0, afterS: 0 }],
  lowLakeRim: [],
  springFall: SP7D_ACTIONS.springFall,
};

/**
 * Where an SP7f link puts its eye: `SP7A_AT`'s rule on the eye's voxel, on the pose's own profile (`uiSmoke.test.ts`
 * computes each with `terrainSolidAt`; the links SP7f re-uses keep `SP7A_AT`'s, `SP7B_AT`'s and `SP7D_AT`'s).
 */
export const SP7F_AT = {
  wallFront1: [32, -14],
  wallFront2: [20, 41],
  wallFront3: [-65, -13],
  wallFront4: [-110, 28],
  wallFront5: [-128, -23],
  floodedCeiling2: [189, -147],
  coastFancy1: [432, 13],
  coastFancy2: [209, -77],
  inlandPond: [690, -192],
  seam: [172, 202],
  bigRim: [-799, 15],
  floatingBreak: [-179, -170],
  lowLakeRim: [-3706, 1435],
  springFall: [-632, -100],
} as const satisfies Record<Sp7fPoseId, readonly [number, number]>;

/** An SP7f review pose as its link opens it: its eye at its corner (`SP7F_AT`), its profile. */
export function sp7fPose(id: Sp7fPoseId): CaveExamplePose & { readonly profile: Sp7aProfile } {
  return { ...SP7F_POSES[id], at: SP7F_AT[id] };
}

/** An SP7f review link as the spec's §12 writes it: its pose on its profile's world, in flight at `SHOT_RD`. */
export function sp7fLink(id: Sp7fPoseId): string {
  const pose = sp7fPose(id);
  return `/${caveQuery(pose, `&rd=${SHOT_RD}`, profileHash(pose.profile))}`;
}

/** The query of an SP7f shot's page: the link's place at SHOT_RD on batch with the hook, in the capture mode (`shot=1`). */
export function sp7fShotQuery(id: Sp7fPoseId): string {
  const pose = sp7fPose(id);
  return caveQuery(pose, `&rd=${SHOT_RD}&renderer=batch&wiTest=1&shot=1`, profileHash(pose.profile));
}

/**
 * The seconds after a link's first action at which its shots are taken (spec §12; the plan's): `seam` 0 and 30
 * (untouched, run on); `bigRim` 0, 25 and 60 (broken, running, plugged); `floatingBreak` 0 and 60; `springFall` SP7d's
 * 5, 25 and 45. The others have none: one shot once the stream settled.
 */
export const SP7F_SEQUENCES: Readonly<Partial<Record<Sp7fPoseId, readonly number[]>>> = {
  seam: [0, 30],
  bigRim: [0, 25, 60],
  floatingBreak: [0, 60],
  springFall: [5, 25, 45],
};

/**
 * How long an SP7f link waits for its reveals to end (ms), in place of `REVEALS_IDLE_MS`: SP7f's generated runs are
 * longer (spec §5 D1), and at `bigRim`'s place, among amplified's tallest falls, the reveals at RD 12 took about 110 s of
 * SwiftShader's wall clock (Task 22: 2 sets for 35 s, then 1 until 110 s). Most likely because water is revealed one hop
 * per `REVEAL_TICKS_WATER` (0.25 s) and a frame counts for 0.25 s at most, while SwiftShader's frames take longer; not
 * traced.
 */
export const SP7F_REVEALS_IDLE_MS = 180_000;

/** The links shot with night vision: SP7a's and SP7b's caves as they were shot, and the new links under rock. */
export const SP7F_NIGHT_VISION: readonly Sp7fPoseId[] = [
  'wallFront1', 'wallFront2', 'wallFront3', 'wallFront4', 'wallFront5', 'floodedCeiling2', 'seam', 'bigRim', 'floatingBreak',
];

/** A shot's file, `sp7dShotFile`'s rule: `review-<link in kebab case>[-<t>s].png` (`review-big-rim-25s.png`). */
export function sp7fShotFile(pose: Sp7fPoseId, t: number | null): string {
  return `review-${pose.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}${t === null ? '' : `-${t}s`}.png`;
}

/** SP7f's review shots (spec §12, 1400 × 900, committed in `assets/sp7f/`), per link in order: its sequence, else one. */
export const SP7F_SHOTS: readonly string[] = SP7F_POSE_IDS.flatMap((id) => (SP7F_SEQUENCES[id] ?? [null]).map((t) => sp7fShotFile(id, t)));

// ---------------------------------------------------------------- SP7e's review links, their readings and shots (SP7e spec §20)

/**
 * SP7e's review poses at seed '42' (spec §20), each on its own profile, committed as
 * `docs/superpowers/specs/assets/sp7e/water.examples.json` (each pose with its action, the generated world's `seen` at
 * each action's voxel, its readings, its sequence and a note for doing it by hand; a unit test keeps them equal to it).
 * The scans were scratch, never committed; the file records each one's rule and candidates:
 * - `slopePaste`: SP7d's `springFall` pose, facing the box: 4 × 3 × 4 of water pasted on the hill's ledge, then undone;
 * - `seaCut`: a 6 × 6 × 6 box of an arm of the sea 7 deep, with a block to mark on at each end (over the open sea the
 *   selection's ray, which passes through water, finds none within its reach);
 * - `seaRoom`: the same water, the eye inside the room that the action builds on its bed;
 * - `torchCorridor`: 39 blocks from `wallFront5`, a corridor dug beside a permanent stream; its rule finds nothing that
 *   floods within 24 blocks of that pose, so this is the nearest stream voxel that does;
 * - `bucketShore`: the nearest bank to the big rim (−1408, 33, 1526) at a lake over 1,000 voxels: the rim's own lake fills
 *   its cave to the roof and has no shore;
 * - `bucketFill`: Task 7's shore, the eye 3 blocks further back so that the sea and the land are both in view;
 * - `currentStream`, `currentFall`, `currentRiver`: the eye 1.62 above the feet, which F puts under it;
 * - `lavaEndless`: a bank of Task 7's endless pool with a fall of 6 blocks outside it (out of Task 7's own bank the lava
 *   falls 13, and some of it is still there at 35 s); the box cut at 40 s lies in the pool, out of view;
 * - `lavaSmall`, `lavaBucket`: Task 7's small pool, and its other one seen from above;
 * - `contacts`: the rock between a stream and a lava lake, 65 obsidian that `naturalContactRock`'s voxel belongs to, seen
 *   from above (lava until SP8b1, whose generator lays the rock);
 * - `lavaFall`: a spring's fall onto a floor 2 blocks wide, where the action brings the water: no lava spring that its
 *   scan read falls on any.
 */
export const SP7E_POSES = {
  slopePaste: { x: -632, y: 99.5, z: -100, yaw: 291, pitch: -14.1, profile: 'amplified' },
  seaCut: { x: -918, y: 65.62, z: -912, yaw: 110, pitch: -25.6, profile: 'default' },
  seaRoom: { x: -910, y: 57.62, z: -909, yaw: 345.4, pitch: -6.8, profile: 'default' },
  torchCorridor: { x: -130, y: 97.1, z: -2, yaw: 265.9, pitch: -5.7, profile: 'cave_heavy' },
  bucketShore: { x: -1412, y: 24.5, z: 1462, yaw: 135, pitch: -34.5, profile: 'default' },
  bucketFill: { x: -945, y: 66.62, z: -940, yaw: 189.5, pitch: -23.3, profile: 'default' },
  currentStream: { x: -654, y: 65.62, z: -113, yaw: 215, pitch: -25, profile: 'amplified' },
  currentFall: { x: -652.5, y: 103.62, z: -112.5, yaw: 60, pitch: -50, profile: 'amplified' },
  currentRiver: { x: 61, y: 63.62, z: 464, yaw: 85.6, pitch: 5, profile: 'default' },
  lavaEndless: { x: -1257, y: -38.5, z: -13960, yaw: 53, pitch: -20.2, profile: 'default' },
  lavaSmall: { x: -1365, y: -5.38, z: 1581, yaw: 141.2, pitch: -68.4, profile: 'default' },
  lavaBucket: { x: -1334, y: -20.38, z: 1558, yaw: 355.6, pitch: -14, profile: 'default' },
  contacts: { x: 150, y: -43.5, z: 12, yaw: 147.2, pitch: -36.5, profile: 'default' },
  lavaFall: { x: -536, y: 10.5, z: -392, yaw: 34.7, pitch: -19.5, profile: 'default' },
} as const satisfies Record<string, CaveExamplePose & { readonly profile: Sp7aProfile }>;
export type Sp7ePoseId = keyof typeof SP7E_POSES;
/** The SP7e poses in the file's order. */
export const SP7E_POSE_IDS = Object.keys(SP7E_POSES) as readonly Sp7ePoseId[];

/**
 * One action of an SP7e link: `Sp7dAction`'s, or with `tool` one tool step over the box `at` … `to` (`__wiTest.tool`: a
 * cut, or a paste of the action's `state` and `fluid` in every cell), or with `undo` Ctrl+Z (`at` the corner of what it
 * undoes, `state` and `fluid` unused).
 */
export interface Sp7eAction extends Sp7dAction { readonly tool?: 'cut' | 'paste'; readonly to?: readonly [number, number, number]; readonly undo?: true }

/**
 * What must hold at a link, `atS` simulated seconds after its first action (spec §20). `smallWater` and `smallLava` carry
 * bit 7; `lavaEighths` adds up the lava's eighths, and `contacts` counts the box's lava that has water beside, above or
 * below it, also water just outside the box.
 */
export type Sp7eReading = { readonly atS: number } & (
  | { readonly kind: 'voxel'; readonly at: readonly [number, number, number]; readonly is: 'dry' | 'water' | 'lava' | { readonly state: number } }
  | {
    readonly kind: 'count'; readonly from: readonly [number, number, number]; readonly to: readonly [number, number, number];
    readonly of: 'water' | 'smallWater' | 'lava' | 'smallLava' | 'lavaEighths' | 'contacts' | { readonly state: number };
    readonly min: number; readonly max: number;
  }
  /** Equal to the values read before the first action. */
  | { readonly kind: 'asBefore'; readonly from: readonly [number, number, number]; readonly to: readonly [number, number, number] }
  /**
   * Walking, no key, over 3 s. 'sideways': at least 0.5 blocks along the ground. 'no': under 0.05 in every direction.
   * 'down': sinks more than 3.6 blocks and less than 8, in the water all the time (1.9 a second with the push, 0.5 without).
   */
  | { readonly kind: 'feet'; readonly moves: 'sideways' | 'down' | 'no' });

/** Each link's action (spec §20), in order, through the page's edit path, its cut and paste, and its undo. */
export const SP7E_ACTIONS: Readonly<Record<Sp7ePoseId, readonly Sp7eAction[]>> = {
  slopePaste: [
    { at: [-660, 91, -112], state: SMOKE_STATE.air, fluid: SMOKE_WATER_SOURCE, afterS: 0, tool: 'paste', to: [-657, 93, -109] },
    { at: [-660, 91, -112], state: SMOKE_STATE.air, fluid: 0, afterS: 10, undo: true },
  ],
  seaCut: [{ at: [-910, 57, -911], state: SMOKE_STATE.air, fluid: 0, afterS: 0, tool: 'cut', to: [-905, 62, -906] }],
  seaRoom: [
    { at: [-914, 55, -914], state: SMOKE_STATE.stone, fluid: 0, afterS: 0, tool: 'paste', to: [-908, 59, -908] },
    { at: [-913, 56, -913], state: SMOKE_STATE.air, fluid: 0, afterS: 0, tool: 'cut', to: [-909, 58, -909] },
    { at: [-912, 56, -912], state: SMOKE_STATE.torch, fluid: 0, afterS: 0 },
    { at: [-912, 56, -912], state: SMOKE_STATE.air, fluid: 0, afterS: 5 },
    { at: [-911, 57, -914], state: SMOKE_STATE.air, fluid: 0, afterS: 15 },
  ],
  torchCorridor: [
    { at: [-134, 96, -2], state: SMOKE_STATE.air, fluid: 0, afterS: 0, tool: 'cut', to: [-140, 97, -2] },
    { at: [-135, 96, -2], state: SMOKE_STATE.torch, fluid: 0, afterS: 0 },
    { at: [-136, 96, -2], state: SMOKE_STATE.torch, fluid: 0, afterS: 0 },
    { at: [-137, 96, -2], state: SMOKE_STATE.torch, fluid: 0, afterS: 0 },
    { at: [-138, 96, -2], state: SMOKE_STATE.torch, fluid: 0, afterS: 0 },
    { at: [-139, 96, -2], state: SMOKE_STATE.torch, fluid: 0, afterS: 0 },
    { at: [-133, 96, -2], state: SMOKE_STATE.air, fluid: 0, afterS: 5 },
  ],
  bucketShore: [
    { at: [-1409, 21, 1465], state: SMOKE_STATE.air, fluid: SMOKE_FULL_BUCKET, afterS: 0 },
    { at: [-1409, 21, 1465], state: SMOKE_STATE.air, fluid: 0, afterS: 3, take: true },
  ],
  bucketFill: [
    { at: [-950, 63, -934], state: SMOKE_STATE.air, fluid: 0, afterS: 0, take: true },
    { at: [-943, 65, -934], state: SMOKE_STATE.air, fluid: SMOKE_FULL_BUCKET, afterS: 2 },
    { at: [-943, 65, -934], state: SMOKE_STATE.air, fluid: 0, afterS: 4, take: true },
  ],
  currentStream: [],
  currentFall: [],
  currentRiver: [],
  lavaEndless: [
    { at: [-1252, -39, -13964], state: SMOKE_STATE.air, fluid: 0, afterS: 0 },
    { at: [-1252, -39, -13964], state: SMOKE_STATE.stone, fluid: 0, afterS: 10 },
    { at: [-1237, -24, -13964], state: SMOKE_STATE.air, fluid: 0, afterS: 40, tool: 'cut', to: [-1235, -23, -13962] },
  ],
  lavaSmall: [{ at: [-1363, -14, 1583], state: SMOKE_STATE.air, fluid: 0, afterS: 0 }],
  lavaBucket: [{ at: [-1335, -22, 1551], state: SMOKE_STATE.air, fluid: SMOKE_FULL_BUCKET, afterS: 0 }],
  contacts: [
    { at: [156, -50, 26], state: SMOKE_STATE.stone, fluid: 0, afterS: 0 },
    { at: [156, -50, 26], state: SMOKE_STATE.air, fluid: 0, afterS: 1 },
  ],
  lavaFall: [
    { at: [-536, 11, -399], state: SMOKE_STATE.stone, fluid: 0, afterS: 0 },
    { at: [-532, 2, -403], state: SMOKE_STATE.air, fluid: SMOKE_WATER_SOURCE, afterS: 0, tool: 'paste', to: [-531, 3, -398] },
    { at: [-536, 11, -399], state: SMOKE_STATE.air, fluid: 0, afterS: 2 },
  ],
};

/** What must hold at each link (spec §20). A red one is a bug or a wrong place: it is never edited to match. */
export const SP7E_READINGS: Readonly<Record<Sp7ePoseId, readonly Sp7eReading[]>> = {
  slopePaste: [
    { atS: 9, kind: 'count', from: [-664, 64, -116], to: [-654, 90, -104], of: 'smallWater', min: 1, max: 3861 },
    { atS: 20, kind: 'asBefore', from: [-660, 91, -112], to: [-657, 93, -109] },
  ],
  seaCut: [
    { atS: 1, kind: 'count', from: [-910, 57, -911], to: [-905, 62, -906], of: 'water', min: 0, max: 215 },
    { atS: 60, kind: 'count', from: [-910, 57, -911], to: [-905, 62, -906], of: 'water', min: 216, max: 216 },
  ],
  seaRoom: [
    { atS: 14, kind: 'count', from: [-913, 56, -913], to: [-909, 58, -909], of: 'water', min: 0, max: 0 },
    { atS: 30, kind: 'count', from: [-913, 56, -913], to: [-909, 58, -909], of: 'water', min: 1, max: 75 },
  ],
  torchCorridor: [
    { atS: 4, kind: 'count', from: [-140, 96, -2], to: [-134, 97, -2], of: { state: SMOKE_STATE.torch }, min: 5, max: 5 },
    { atS: 4, kind: 'count', from: [-140, 96, -2], to: [-134, 97, -2], of: 'water', min: 0, max: 0 },
    { atS: 15, kind: 'count', from: [-140, 96, -2], to: [-134, 97, -2], of: { state: SMOKE_STATE.torch }, min: 0, max: 0 },
    { atS: 15, kind: 'count', from: [-140, 96, -2], to: [-134, 97, -2], of: 'water', min: 1, max: 14 },
  ],
  bucketShore: [{ atS: 45, kind: 'count', from: [-1417, 13, 1457], to: [-1401, 29, 1473], of: 'smallWater', min: 0, max: 0 }],
  bucketFill: [
    { atS: 3, kind: 'voxel', at: [-943, 65, -934], is: 'water' },
    { atS: 5, kind: 'asBefore', from: [-950, 63, -934], to: [-950, 63, -934] },
    { atS: 5, kind: 'voxel', at: [-943, 65, -934], is: 'dry' },
  ],
  currentStream: [{ atS: 0, kind: 'feet', moves: 'sideways' }],
  currentFall: [{ atS: 0, kind: 'feet', moves: 'down' }],
  currentRiver: [{ atS: 0, kind: 'feet', moves: 'no' }],
  lavaEndless: [
    { atS: 9, kind: 'count', from: [-1262, -47, -13970], to: [-1253, -39, -13956], of: 'lava', min: 1, max: 1350 },
    { atS: 35, kind: 'count', from: [-1262, -47, -13970], to: [-1253, -39, -13956], of: 'lava', min: 0, max: 0 },
    { atS: 41, kind: 'count', from: [-1237, -24, -13964], to: [-1235, -23, -13962], of: 'lava', min: 18, max: 18 },
    { atS: 41, kind: 'asBefore', from: [-1237, -24, -13964], to: [-1235, -23, -13962] },
  ],
  lavaSmall: [
    { atS: 60, kind: 'count', from: [-1364, -14, 1580], to: [-1352, -11, 1598], of: 'lavaEighths', min: 1, max: 3103 },
    { atS: 60, kind: 'count', from: [-1364, -14, 1580], to: [-1352, -11, 1598], of: 'smallLava', min: 1, max: 988 },
  ],
  lavaBucket: [
    { atS: 5, kind: 'voxel', at: [-1335, -23, 1551], is: { state: SMOKE_STATE.obsidian } },
    { atS: 5, kind: 'voxel', at: [-1335, -22, 1551], is: 'water' },
  ],
  contacts: [
    { atS: 30, kind: 'count', from: [149, -51, 10], to: [157, -51, 26], of: { state: SMOKE_STATE.obsidian }, min: 65, max: 65 },
    { atS: 30, kind: 'count', from: [149, -51, 10], to: [157, -51, 26], of: 'contacts', min: 0, max: 0 },
  ],
  lavaFall: [
    { atS: 30, kind: 'voxel', at: [-532, 3, -399], is: { state: SMOKE_STATE.stone } },
    { atS: 30, kind: 'voxel', at: [-532, 4, -399], is: 'lava' },
    { atS: 30, kind: 'voxel', at: [-532, 2, -399], is: 'water' },
    { atS: 30, kind: 'count', from: [-532, 3, -397], to: [-531, 3, -397], of: { state: SMOKE_STATE.cobblestone }, min: 1, max: 2 },
  ],
};

/**
 * Where an SP7e link puts its eye: `SP7A_AT`'s rule on the eye's voxel, on the pose's own profile (`uiSmoke.test.ts`
 * computes each with `terrainSolidAt`).
 */
export const SP7E_AT = {
  slopePaste: [-632, -100],
  seaCut: [-918, -912],
  seaRoom: [-910, -909],
  torchCorridor: [-130, -2],
  bucketShore: [-1412, 1462],
  bucketFill: [-945, -940],
  currentStream: [-654, -113],
  currentFall: [-653, -112],
  currentRiver: [61, 464],
  lavaEndless: [-1257, -13960],
  lavaSmall: [-1365, 1581],
  lavaBucket: [-1334, 1558],
  contacts: [150, 12],
  lavaFall: [-536, -392],
} as const satisfies Record<Sp7ePoseId, readonly [number, number]>;

/**
 * The seconds after a link's first action at which its shots are taken: one before the action's effect and one at each
 * reading's time, and `torchCorridor`'s three as the water runs in. The `current` links have none: one shot.
 */
export const SP7E_SEQUENCES: Readonly<Partial<Record<Sp7ePoseId, readonly number[]>>> = {
  slopePaste: [0, 9, 20],
  seaCut: [0, 1, 60],
  seaRoom: [4, 14, 30],
  torchCorridor: [4, 5.5, 6, 7, 15],
  bucketShore: [0, 45],
  bucketFill: [0, 3, 5],
  lavaEndless: [0, 9, 35, 41],
  lavaSmall: [0, 60],
  lavaBucket: [0, 5],
  contacts: [0, 30],
  lavaFall: [0, 30],
};

/**
 * The links whose frames are read, and for how many seconds of the wall clock: at rest before the first action, then from
 * just before it (`watchFrames`). `lavaSmall`: a lava step commits over its 5 ticks (SP7e spec §9.6), so while the pool
 * drains its columns are meshed more often than with one commit a step. Recorded, never checked.
 */
export const SP7E_FRAMES_S: Readonly<Partial<Record<Sp7ePoseId, number>>> = { lavaSmall: 30 };

/** The links shot with night vision: those under rock or inside the room. */
export const SP7E_NIGHT_VISION: readonly Sp7ePoseId[] = [
  'seaRoom', 'torchCorridor', 'bucketShore', 'currentStream', 'lavaEndless', 'lavaSmall', 'lavaBucket', 'contacts', 'lavaFall',
];

/** An SP7e review pose as its link opens it: its eye at its corner (`SP7E_AT`), its profile. */
export function sp7ePose(id: Sp7ePoseId): CaveExamplePose & { readonly profile: Sp7aProfile } {
  return { ...SP7E_POSES[id], at: SP7E_AT[id] };
}

/** An SP7e review link as the spec's §20 lists it: its pose on its profile's world, in flight at `SHOT_RD`. */
export function sp7eLink(id: Sp7ePoseId): string {
  const pose = sp7ePose(id);
  return `/${caveQuery(pose, `&rd=${SHOT_RD}`, profileHash(pose.profile))}`;
}

/** The query of an SP7e link's page in the smoke: the link's place at SHOT_RD on batch with the hook, in the capture mode (`shot=1`). */
export function sp7eShotQuery(id: Sp7ePoseId): string {
  const pose = sp7ePose(id);
  return caveQuery(pose, `&rd=${SHOT_RD}&renderer=batch&wiTest=1&shot=1`, profileHash(pose.profile));
}

/** A shot's file, `sp7fShotFile`'s rule: `review-<link in kebab case>[-<t>s].png` (`review-torch-corridor-5.5s.png`). */
export function sp7eShotFile(pose: Sp7ePoseId, t: number | null): string {
  return `review-${pose.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}${t === null ? '' : `-${t}s`}.png`;
}

/** SP7e's review shots (spec §20, 1400 × 900, committed in `assets/sp7e/`), per link in order: its sequence, else one. */
export const SP7E_SHOTS: readonly string[] = SP7E_POSE_IDS.flatMap((id) => (SP7E_SEQUENCES[id] ?? [null]).map((t) => sp7eShotFile(id, t)));

// ---------------------------------------------------------------- SP8a's review links, their readings and shots (SP8a spec §9, §11)

/**
 * SP8a's review poses at seed '42', all on the default profile, committed as
 * `docs/superpowers/specs/assets/sp8a/links.examples.json` (each with what it must show, its action, the generated
 * world's `seen` at each action's voxel, its readings, its sequence and shots; a unit test keeps them equal to it).
 *
 * First six places the player knows from older links, now with painted blocks. `meadow` is the known spawn view; the
 * others are SP7e's river from over the water (`currentRiver` itself opens under it), the entrance as its shot sees it
 * (from above: the pose itself shows the lip's grass) and SP6b's lush cave, dripstone cave and abyss at their own links'
 * corners. Not SP6b's biome border: its eye now opens in lava, and the picture is all orange.
 *
 * Then task 24a's eleven, each eye at its own corner:
 * - `borderSavanna`, `borderTaiga`, `borderForest`: two biomes' grass side by side, seen from 45 to 60 blocks up: the
 *   colour changes across the view too, where the haze is the same. All three are new places: Task 17's savanna
 *   (5120, 4864) stays too humid to reach the olive, its taiga changed colour only as the haze does,
 *   and its forest's two greens could not be told apart;
 * - `hillside`: grass sides 7 to 14 blocks away and again 60 to 100 away;
 * - `leavesWater`, `plants`: a flat meadow, a pool with leaves in and beside it, and a row of each plant;
 * - `glassFlow`: two springs in a hillside, the wall before one fall, the other bare beside it;
 * - `abyssTorch`: an abyss cave with next to no light in view (one sliver of wall is lit from behind a corner);
 * - `packedIce`: a ridge 38 blocks from the plan's place, where the ground is stone and snow, against the upper sky;
 * - `badlands`: the panorama's place; `savannaAfar`: Task 17's.
 */
export const SP8A_POSES = {
  meadow: { x: 0.5, y: 125, z: 0.5, yaw: 270, pitch: -12, profile: 'default' },
  river: { x: 64, y: 67, z: 467, yaw: 320, pitch: -12, profile: 'default' },
  entrance: { ...entranceShotPose(), profile: 'default' },
  lush: sp6bPose('lush'),
  dripstone: sp6bPose('dripstone'),
  abyss: sp6bPose('abyss'),
  borderSavanna: { x: 5952, y: 155, z: 2240, yaw: 350, pitch: -20, profile: 'default' },
  borderTaiga: { x: -3616, y: 154, z: -3296, yaw: 150, pitch: -22, profile: 'default' },
  borderForest: { x: -3136, y: 133, z: -4288, yaw: 0, pitch: -22, profile: 'default' },
  hillside: { x: -32, y: 75.6, z: 392, yaw: 330, pitch: -5, profile: 'default' },
  leavesWater: { x: -70, y: 74, z: 494, yaw: 340, pitch: -35, profile: 'default' },
  plants: { x: -73, y: 73.4, z: 490, yaw: 0, pitch: -42, profile: 'default' },
  glassFlow: { x: 5341, y: 72, z: 5228, yaw: 190, pitch: -8, profile: 'default' },
  abyssTorch: { x: -1258, y: -36.88, z: 1526, yaw: 210, pitch: -5, profile: 'default' },
  packedIce: { x: 5156, y: 122, z: -883, yaw: 10, pitch: 28, profile: 'default' },
  badlands: { x: -1248, y: 146, z: 2056, yaw: 315, pitch: -10, profile: 'default' },
  savannaAfar: { x: -352, y: 167, z: -480, yaw: 0, pitch: -15, profile: 'default' },
} as const satisfies Record<string, CaveExamplePose & { readonly profile: Sp7aProfile }>;
export type Sp8aPoseId = keyof typeof SP8A_POSES;
/** The SP8a poses in the plan's order. */
export const SP8A_POSE_IDS = Object.keys(SP8A_POSES) as readonly Sp8aPoseId[];

/** The states SP8a's links build with (`test/stateIds.lock.json`; a unit test keeps them the registry's). */
export const SP8A_STATE = { glass: 31, oakLeaves: 66, shortGrass: 67, fern: 68, dandelion: 69, poppy: 70 } as const;

/**
 * What the four links that edit do, in order, as tool steps (`Sp7eAction`): a paste per box, since every step is one
 * frame of a slow page. The tool writes water as finite, so the pool and the poured water are full buckets.
 */
export const SP8A_ACTIONS: Readonly<Partial<Record<Sp8aPoseId, readonly Sp7eAction[]>>> = {
  // A pool 7 × 2 × 5 in the ground; in it 2 × 2 × 2 of leaves with water inside, dry leaves on them, on its bank and in its bank's side.
  leavesWater: [
    { at: [-76, 68, 484], state: SMOKE_STATE.air, fluid: SMOKE_FULL_BUCKET, afterS: 0, tool: 'paste', to: [-70, 69, 488] },
    { at: [-75, 68, 485], state: SP8A_STATE.oakLeaves, fluid: SMOKE_FULL_BUCKET, afterS: 0, tool: 'paste', to: [-74, 69, 486] },
    { at: [-75, 70, 485], state: SP8A_STATE.oakLeaves, fluid: 0, afterS: 0, tool: 'paste', to: [-74, 71, 486] },
    { at: [-72, 70, 483], state: SP8A_STATE.oakLeaves, fluid: 0, afterS: 0, tool: 'paste', to: [-70, 71, 483] },
    { at: [-69, 69, 485], state: SP8A_STATE.oakLeaves, fluid: 0, afterS: 0, tool: 'paste', to: [-69, 70, 487] },
  ],
  // Four rows of six, then 8 full buckets at their west end.
  plants: [
    { at: [-76, 70, 484], state: SP8A_STATE.fern, fluid: 0, afterS: 0, tool: 'paste', to: [-71, 70, 484] },
    { at: [-76, 70, 485], state: SP8A_STATE.dandelion, fluid: 0, afterS: 0, tool: 'paste', to: [-71, 70, 485] },
    { at: [-76, 70, 486], state: SP8A_STATE.poppy, fluid: 0, afterS: 0, tool: 'paste', to: [-71, 70, 486] },
    { at: [-76, 70, 487], state: SP8A_STATE.shortGrass, fluid: 0, afterS: 0, tool: 'paste', to: [-71, 70, 487] },
    { at: [-77, 70, 484], state: SMOKE_STATE.air, fluid: SMOKE_FULL_BUCKET, afterS: 2, tool: 'paste', to: [-77, 71, 487] },
  ],
  // 5 × 9 of glass, one block before the west fall.
  glassFlow: [{ at: [5335, 65, 5237], state: SP8A_STATE.glass, fluid: 0, afterS: 0, tool: 'paste', to: [5339, 73, 5237] }],
  abyssTorch: [{ at: [-1261, -39, 1529], state: SMOKE_STATE.torch, fluid: 0, afterS: 1 }],
};

/**
 * What must hold at each link that edits. A red one is a bug or a wrong place: it is never edited to match. The page
 * takes a reading by itself when its second comes (`watchReadings`), so "at once" is 1 s: at 0 s it could come before
 * the edits.
 */
export const SP8A_READINGS: Readonly<Partial<Record<Sp8aPoseId, readonly Sp7eReading[]>>> = {
  leavesWater: [
    { atS: 2, kind: 'voxel', at: [-75, 69, 485], is: { state: SP8A_STATE.oakLeaves } },
    { atS: 2, kind: 'voxel', at: [-75, 69, 485], is: 'water' },
    // Pasted dry in the pool's side: the pool's water ran into it.
    { atS: 2, kind: 'voxel', at: [-69, 69, 486], is: { state: SP8A_STATE.oakLeaves } },
    { atS: 2, kind: 'voxel', at: [-69, 69, 486], is: 'water' },
    { atS: 2, kind: 'count', from: [-76, 68, 483], to: [-69, 71, 488], of: { state: SP8A_STATE.oakLeaves }, min: 28, max: 28 },
  ],
  plants: [
    { atS: 1, kind: 'count', from: [-76, 70, 484], to: [-71, 70, 487], of: { state: SP8A_STATE.fern }, min: 6, max: 6 },
    { atS: 1, kind: 'count', from: [-76, 70, 484], to: [-71, 70, 487], of: { state: SP8A_STATE.dandelion }, min: 6, max: 6 },
    { atS: 1, kind: 'count', from: [-76, 70, 484], to: [-71, 70, 487], of: { state: SP8A_STATE.poppy }, min: 6, max: 6 },
    { atS: 1, kind: 'count', from: [-76, 70, 484], to: [-71, 70, 487], of: { state: SP8A_STATE.shortGrass }, min: 6, max: 6 },
    // Each row's first voxel: the plant gone, and water there.
    { atS: 6, kind: 'count', from: [-76, 70, 484], to: [-76, 70, 487], of: { state: SMOKE_STATE.air }, min: 4, max: 4 },
    { atS: 6, kind: 'count', from: [-76, 70, 484], to: [-76, 70, 487], of: 'water', min: 4, max: 4 },
  ],
  glassFlow: [
    { atS: 10, kind: 'count', from: [5335, 65, 5237], to: [5339, 73, 5237], of: { state: SP8A_STATE.glass }, min: 45, max: 45 },
    // The fall behind it.
    { atS: 10, kind: 'count', from: [5338, 65, 5238], to: [5338, 73, 5238], of: 'water', min: 9, max: 9 },
  ],
  abyssTorch: [{ atS: 3, kind: 'voxel', at: [-1261, -39, 1529], is: { state: SMOKE_STATE.torch } }],
};

/** The seconds of the links shot twice: the plants before and after the water, the abyss dark and with its torch. The rest have one shot. */
export const SP8A_SEQUENCES: Readonly<Partial<Record<Sp8aPoseId, readonly number[]>>> = { plants: [1, 6], abyssTorch: [0, 3] };

/** The links shot with night vision: the caves, but not `abyssTorch`, which must be dark away from its torch. */
export const SP8A_NIGHT_VISION: readonly Sp8aPoseId[] = ['lush', 'dripstone', 'abyss'];

/** An SP8a review link: its pose on its profile's world, in flight at `SHOT_RD`. */
export function sp8aLink(id: Sp8aPoseId): string {
  const pose = SP8A_POSES[id];
  return `/${caveQuery(pose, `&rd=${SHOT_RD}`, profileHash(pose.profile))}`;
}

/** The query of an SP8a link's page in the smoke, `sp7eShotQuery`'s form, at noon (the capture mode's own clock is 08:00). */
export function sp8aShotQuery(id: Sp8aPoseId): string {
  const pose = SP8A_POSES[id];
  return caveQuery(pose, `&rd=${SHOT_RD}&renderer=batch&wiTest=1&shot=1&time=12`, profileHash(pose.profile));
}

/** A shot's file, `sp7eShotFile`'s rule: `review-textures-<link in kebab case>[-<t>s].png` (`review-textures-plants-6s.png`). */
export function sp8aShotFile(id: Sp8aPoseId, t: number | null = null): string {
  return `review-textures-${id.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}${t === null ? '' : `-${t}s`}.png`;
}

/** SP8a's review shots (1400 × 900), per link in order: its sequence, else one. */
export const SP8A_SHOTS: readonly string[] = SP8A_POSE_IDS.flatMap((id) => (SP8A_SEQUENCES[id] ?? [null]).map((t) => sp8aShotFile(id, t)));

// ---------------------------------------------------------------- SP8b1's review links, their readings and shots (SP8b1 spec §10)

/**
 * SP8b1's review poses at seed '42', all on the default profile, committed as
 * `docs/superpowers/specs/assets/sp8b1/links.examples.json`, in SP8a's form (a unit test keeps them equal to it). Each
 * eye is at its own corner.
 * - `oreCave`, `oreDeep`, `rubies`, `oreHeat`, `oreCliff`: ores in view 6 to 20 blocks away; `rubies` in a dark cave under
 *   a desert, `oreHeat` in one that daylight reaches;
 * - `seaEdge`, `seaBreak`, `seaBelow`: one place, where the nearest cold sea ends; `iceRiver` and `iceLake`: the frozen
 *   river and lake the ice is measured on;
 * - `lavaDesert`, `lavaSavanna`, `lavaBadlands`, `lavaHills`: the first chunk of each biome that holds a lava lake;
 * - `contactRock`: rock between falling water and a lava pool, in the plan's window C42;
 * - `xraySea`: over `seaEdge`, for the X-ray (`SP8B1_XRAY`); `cutOres`: on the line of `SP8B1_CUT_LINE`.
 */
export const SP8B1_POSES = {
  oreCave: { x: 86, y: 50.5, z: 48, yaw: 260, pitch: 19, profile: 'default' },
  oreDeep: { x: 138, y: -29.5, z: 84, yaw: 260, pitch: 10, profile: 'default' },
  rubies: { x: -330, y: 12.5, z: 934, yaw: 200, pitch: 0, profile: 'default' },
  oreHeat: { x: -2126, y: 28.5, z: 232, yaw: 140, pitch: 5, profile: 'default' },
  oreCliff: { x: -384, y: 144.5, z: 368, yaw: 180, pitch: -15, profile: 'default' },
  seaEdge: { x: 2078, y: 70.5, z: -1290, yaw: 180, pitch: -14, profile: 'default' },
  seaBreak: { x: 2092, y: 67.5, z: -1260, yaw: 45, pitch: -32, profile: 'default' },
  seaBelow: { x: 2088, y: 57.5, z: -1262, yaw: 270, pitch: 31, profile: 'default' },
  iceRiver: { x: 4540, y: 72.5, z: 5562, yaw: 190, pitch: -15, profile: 'default' },
  iceLake: { x: 5650, y: 78.5, z: 7864, yaw: 45, pitch: -14, profile: 'default' },
  lavaDesert: { x: -565, y: 80.5, z: 601, yaw: 312, pitch: -29, profile: 'default' },
  lavaSavanna: { x: -5, y: 74.5, z: 464, yaw: 199, pitch: -29, profile: 'default' },
  lavaBadlands: { x: -557, y: 119.5, z: -483, yaw: 158, pitch: -29, profile: 'default' },
  lavaHills: { x: -297, y: 132.5, z: 9, yaw: 72, pitch: -40, profile: 'default' },
  contactRock: { x: -3017, y: -18.5, z: -1734, yaw: 322, pitch: -17, profile: 'default' },
  xraySea: { x: 2076, y: 80.5, z: -1294, yaw: 170, pitch: -30, profile: 'default' },
  cutOres: { x: -302, y: 136.5, z: 3, yaw: 90, pitch: -22, profile: 'default' },
} as const satisfies Record<string, CaveExamplePose & { readonly profile: Sp7aProfile }>;
export type Sp8b1PoseId = keyof typeof SP8B1_POSES;
/** The SP8b1 poses in the file's order. */
export const SP8B1_POSE_IDS = Object.keys(SP8B1_POSES) as readonly Sp8b1PoseId[];

/** The states SP8b1's readings name (`test/stateIds.lock.json`; a unit test keeps them the registry's); `deep…` in deepslate. */
export const SP8B1_STATE = { ice: 41, coal: 71, iron: 72, copper: 73, ruby: 77, deepGold: 81, deepLapis: 82, deepDiamond: 83 } as const;

/**
 * What the two links that edit do: a block of ice broken, and a block of a lava lake's rim. The hook's plain edit writes
 * just the value it names, as an undo does, so the ice's names the water that a player's click leaves there; a cut would
 * leave dry air (SP8b1 spec §4.6).
 */
export const SP8B1_ACTIONS: Readonly<Partial<Record<Sp8b1PoseId, readonly Sp7eAction[]>>> = {
  seaBreak: [{ at: [2096, 63, -1265], state: SMOKE_STATE.air, fluid: SMOKE_WATER_SOURCE, afterS: 0 }],
  lavaHills: [{ at: [-293, 128, 7], state: SMOKE_STATE.air, fluid: 0, afterS: 0 }],
};

/**
 * What must hold at each link. Without an action it is what the generated world has there, so a link whose place moved
 * is red. The count of air in `seaBreak` is the broken voxel alone, which holds water: no other block beside it went.
 */
export const SP8B1_READINGS: Readonly<Record<Sp8b1PoseId, readonly Sp7eReading[]>> = {
  oreCave: [
    { atS: 0, kind: 'voxel', at: [79, 49, 44], is: { state: SP8B1_STATE.copper } },
    { atS: 0, kind: 'voxel', at: [75, 48, 52], is: { state: SP8B1_STATE.iron } },
    { atS: 0, kind: 'voxel', at: [78, 60, 59], is: { state: SP8B1_STATE.coal } },
  ],
  oreDeep: [
    { atS: 0, kind: 'voxel', at: [131, -28, 86], is: { state: SP8B1_STATE.deepLapis } },
    { atS: 0, kind: 'voxel', at: [124, -28, 77], is: { state: SP8B1_STATE.deepDiamond } },
    { atS: 0, kind: 'voxel', at: [125, -31, 77], is: { state: SP8B1_STATE.deepGold } },
  ],
  rubies: [
    { atS: 0, kind: 'voxel', at: [-341, 10, 940], is: { state: SP8B1_STATE.ruby } },
    { atS: 0, kind: 'voxel', at: [-325, 18, 948], is: { state: SP8B1_STATE.ruby } },
    { atS: 0, kind: 'voxel', at: [-335, 11, 947], is: { state: SP8B1_STATE.ruby } },
  ],
  oreHeat: [
    { atS: 0, kind: 'voxel', at: [-2120, 26, 234], is: { state: SP8B1_STATE.ruby } },
    { atS: 0, kind: 'voxel', at: [-2125, 28, 241], is: { state: SP8B1_STATE.ruby } },
    { atS: 0, kind: 'voxel', at: [-2124, 27, 240], is: { state: SP8B1_STATE.ruby } },
  ],
  oreCliff: [
    { atS: 0, kind: 'voxel', at: [-384, 144, 375], is: { state: SP8B1_STATE.coal } },
    { atS: 0, kind: 'voxel', at: [-379, 145, 374], is: { state: SP8B1_STATE.iron } },
    { atS: 0, kind: 'voxel', at: [-393, 141, 375], is: { state: SP8B1_STATE.iron } },
  ],
  seaEdge: [
    { atS: 0, kind: 'voxel', at: [2084, 63, -1270], is: { state: SP8B1_STATE.ice } },
    { atS: 0, kind: 'voxel', at: [2076, 63, -1270], is: 'water' },
  ],
  seaBreak: [
    { atS: 5, kind: 'voxel', at: [2096, 63, -1265], is: 'water' },
    { atS: 5, kind: 'count', from: [2095, 63, -1266], to: [2097, 63, -1264], of: { state: SMOKE_STATE.air }, min: 1, max: 1 },
    { atS: 5, kind: 'count', from: [2095, 63, -1266], to: [2097, 63, -1264], of: { state: SP8B1_STATE.ice }, min: 8, max: 8 },
  ],
  seaBelow: [
    { atS: 0, kind: 'voxel', at: [2082, 63, -1262], is: { state: SP8B1_STATE.ice } },
    { atS: 0, kind: 'voxel', at: [2074, 63, -1262], is: 'water' },
    { atS: 0, kind: 'voxel', at: [2088, 57, -1262], is: 'water' },
  ],
  iceRiver: [
    { atS: 0, kind: 'voxel', at: [4540, 63, 5562], is: { state: SP8B1_STATE.ice } },
    { atS: 0, kind: 'count', from: [4530, 63, 5552], to: [4550, 63, 5572], of: 'water', min: 0, max: 0 },
  ],
  iceLake: [
    { atS: 0, kind: 'voxel', at: [5656, 66, 7836], is: { state: SP8B1_STATE.ice } },
    { atS: 0, kind: 'voxel', at: [5670, 66, 7836], is: { state: SP8B1_STATE.ice } },
  ],
  lavaDesert: [
    { atS: 0, kind: 'count', from: [-573, 75, 594], to: [-568, 75, 598], of: 'lava', min: 24, max: 24 },
  ],
  lavaSavanna: [
    { atS: 0, kind: 'count', from: [-9, 69, 468], to: [-6, 69, 472], of: 'lava', min: 18, max: 18 },
  ],
  lavaBadlands: [
    { atS: 0, kind: 'count', from: [-557, 114, -479], to: [-553, 114, -476], of: 'lava', min: 17, max: 17 },
  ],
  lavaHills: [
    { atS: 20, kind: 'count', from: [-294, 121, 8], to: [-292, 128, 12], of: 'lava', min: 10, max: 40 },
    { atS: 20, kind: 'count', from: [-295, 128, 1], to: [-291, 128, 6], of: 'lava', min: 24, max: 24 },
  ],
  contactRock: [
    { atS: 0, kind: 'voxel', at: [-3016, -22, -1743], is: { state: SMOKE_STATE.cobblestone } },
    { atS: 0, kind: 'voxel', at: [-3018, -23, -1741], is: { state: SMOKE_STATE.obsidian } },
    { atS: 0, kind: 'count', from: [-3030, -26, -1748], to: [-3012, -14, -1736], of: 'contacts', min: 0, max: 0 },
  ],
  xraySea: [
    { atS: 0, kind: 'voxel', at: [2084, 63, -1270], is: { state: SP8B1_STATE.ice } },
    { atS: 0, kind: 'voxel', at: [2076, 63, -1270], is: 'water' },
  ],
  cutOres: [
    { atS: 0, kind: 'voxel', at: [-293, 128, 3], is: 'lava' },
    { atS: 0, kind: 'voxel', at: [-299, -23, 3], is: { state: SP8B1_STATE.deepDiamond } },
    { atS: 0, kind: 'voxel', at: [-341, 28, 3], is: { state: SP8B1_STATE.ruby } },
  ],
};

/**
 * The seconds of the links shot twice: the hole in the ice at once and later; the rim whole, and the lava down the
 * hill. The page's clock moves only with the simulation's posts, and running lava posts every 30 ticks, at 5, 35, 65 …
 * after the edit: the later time is that of a post (tick 425). One more post during a slow capture reads 1.5 s late and
 * passes (`SHOT_LATE_MAX_S`); two do not.
 */
export const SP8B1_SEQUENCES: Readonly<Partial<Record<Sp8b1PoseId, readonly number[]>>> = { seaBreak: [1, 5], lavaHills: [0, 21.25] };

/** The links shot with night vision: the caves without daylight. */
export const SP8B1_NIGHT_VISION: readonly Sp8b1PoseId[] = ['oreCave', 'oreDeep', 'rubies', 'contactRock'];

/** The links shot with the X-ray on. */
export const SP8B1_XRAY: readonly Sp8b1PoseId[] = ['xraySea'];

/** The cut line of `cutOres`' second picture, through `lavaHills`' lake, and that picture's file. */
export const SP8B1_CUT_LINE = { view: { x: -293, z: 3, bpp: 1, layer: 'relief' }, a: [-421, 3], b: [-165, 3], shot: 'review-cut-ores-line.png' } as const satisfies SmokeLine & { readonly shot: string };

/** An SP8b1 review link: its pose on its profile's world, in flight at `SHOT_RD`. */
export function sp8b1Link(id: Sp8b1PoseId): string {
  const pose = SP8B1_POSES[id];
  return `/${caveQuery(pose, `&rd=${SHOT_RD}`, profileHash(pose.profile))}`;
}

/** The query of an SP8b1 link's page in the smoke, `sp8aShotQuery`'s form, at noon. */
export function sp8b1ShotQuery(id: Sp8b1PoseId): string {
  const pose = SP8B1_POSES[id];
  return caveQuery(pose, `&rd=${SHOT_RD}&renderer=batch&wiTest=1&shot=1&time=12`, profileHash(pose.profile));
}

/** A shot's file, `sp7eShotFile`'s rule: `review-<link in kebab case>[-<t>s].png` (`review-lava-hills-21.25s.png`). */
export function sp8b1ShotFile(id: Sp8b1PoseId, t: number | null = null): string {
  return `review-${id.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}${t === null ? '' : `-${t}s`}.png`;
}

/** SP8b1's review shots (1400 × 900): per link in order its sequence, else one; then the cut line's slice. */
export const SP8B1_SHOTS: readonly string[] = [
  ...SP8B1_POSE_IDS.flatMap((id) => (SP8B1_SEQUENCES[id] ?? [null]).map((t) => sp8b1ShotFile(id, t))), SP8B1_CUT_LINE.shot,
];

// ---------------------------------------------------------------- SP8c1's review links and their readings (SP8c1 plan, Task 24b)

/**
 * SP8c1's review poses at seed '42', all on the default profile, to be listened to: committed as
 * `docs/superpowers/specs/assets/sp8c1/links.examples.json`, which says what is heard at each (a unit test keeps them
 * equal to it). Each eye is at its own corner and, where there is ground, at walking height.
 * - `beachForest`, `river`, `frozenSea`: 8 to 20 blocks from open water; `frozenSea` on a snowy beach, with ice between;
 * - `mountain`, `volcano`: high ground; `openSea`: deep sea, no land within 80 blocks; `climb`: 20 blocks over a forest,
 *   under where the high wind starts;
 * - `tunnel`: in a straight passage, 2 wide for 9 blocks to the west and then 3 wide, that opens into a cave over 8 wide
 *   both ways; a lush one, whose place has two beds;
 * - `abyss`: SP6b's; `underWater`: under the sea beside `beachForest`.
 */
export const SP8C1_POSES = {
  beachForest: { x: 818, y: 70.62, z: 1652, yaw: 270, pitch: -20, profile: 'default' },
  river: { x: 64, y: 66.62, z: 352, yaw: 346, pitch: -15, profile: 'default' },
  frozenSea: { x: 1836, y: 68.62, z: -2828, yaw: 313, pitch: -10, profile: 'default' },
  mountain: { x: -368, y: 197.62, z: -44, yaw: 0, pitch: -12, profile: 'default' },
  volcano: { x: -844, y: 242.62, z: -4, yaw: 30, pitch: -12, profile: 'default' },
  openSea: { x: -56, y: 65.62, z: -1872, yaw: 180, pitch: -5, profile: 'default' },
  climb: { x: 276, y: 97, z: 796, yaw: 200, pitch: -12, profile: 'default' },
  tunnel: { x: 686, y: 5.62, z: 1297, yaw: 275, pitch: 0, profile: 'default' },
  abyss: { x: -1316, y: -32.38, z: 1519, yaw: 270, pitch: 0, profile: 'default' },
  underWater: { x: 738, y: 57.5, z: 1654, yaw: 90, pitch: 20, profile: 'default' },
} as const satisfies Record<string, CaveExamplePose & { readonly profile: Sp7aProfile }>;
export type Sp8c1PoseId = keyof typeof SP8C1_POSES;
/** The SP8c1 poses in the file's order. */
export const SP8C1_POSE_IDS = Object.keys(SP8C1_POSES) as readonly Sp8c1PoseId[];

/**
 * A reading of a link that is listened to: `Sp7eReading`'s, or how many beds sound (`__wiTest.sound()`), at least `min`
 * `atS` seconds of the wall clock after a click, and never over `max` from the click until then.
 */
export type Sp8c1Reading = Sp7eReading | { readonly atS: number; readonly kind: 'beds'; readonly min: number; readonly max: number };
export type BedsReading = Extract<Sp8c1Reading, { readonly kind: 'beds' }>;

/**
 * What must hold at each link: the place as generated, then its beds, at most those its places have by day. A red one is
 * a bug or a wrong place: it is never edited to match.
 */
export const SP8C1_READINGS: Readonly<Record<Sp8c1PoseId, readonly Sp8c1Reading[]>> = {
  beachForest: [
    { atS: 0, kind: 'voxel', at: [801, 63, 1652], is: 'water' },
    { atS: 30, kind: 'beds', min: 2, max: 8 },
  ],
  river: [
    { atS: 0, kind: 'voxel', at: [61, 63, 340], is: 'water' },
    { atS: 30, kind: 'beds', min: 2, max: 5 },
  ],
  frozenSea: [
    { atS: 0, kind: 'voxel', at: [1827, 63, -2836], is: { state: 41 } },
    { atS: 0, kind: 'voxel', at: [1823, 63, -2840], is: 'water' },
    { atS: 30, kind: 'beds', min: 2, max: 8 },
  ],
  mountain: [
    { atS: 0, kind: 'voxel', at: [-368, 195, -44], is: { state: 3 } },
    { atS: 30, kind: 'beds', min: 2, max: 4 },
  ],
  volcano: [
    { atS: 0, kind: 'voxel', at: [-844, 240, -4], is: { state: 1 } },
    { atS: 30, kind: 'beds', min: 2, max: 3 },
  ],
  openSea: [
    { atS: 0, kind: 'voxel', at: [-56, 63, -1872], is: 'water' },
    { atS: 30, kind: 'beds', min: 2, max: 6 },
  ],
  climb: [
    { atS: 0, kind: 'voxel', at: [276, 76, 796], is: { state: 3 } },
    { atS: 30, kind: 'beds', min: 2, max: 2 },
  ],
  tunnel: [
    { atS: 0, kind: 'voxel', at: [686, 3, 1297], is: { state: 58 } },
    { atS: 0, kind: 'voxel', at: [685, 5, 1295], is: { state: 17 } },
    { atS: 30, kind: 'beds', min: 2, max: 2 },
  ],
  abyss: [
    { atS: 0, kind: 'voxel', at: [-1316, -35, 1519], is: { state: 64 } },
    { atS: 30, kind: 'beds', min: 0, max: 0 },
  ],
  underWater: [
    { atS: 0, kind: 'voxel', at: [738, 57, 1654], is: 'water' },
    { atS: 0, kind: 'voxel', at: [738, 55, 1654], is: { state: 8 } },
    { atS: 30, kind: 'beds', min: 2, max: 6 },
  ],
};

/** An SP8c1 review link: its pose on its profile's world, in flight at `SHOT_RD`. */
export function sp8c1Link(id: Sp8c1PoseId): string {
  const pose = SP8C1_POSES[id];
  return `/${caveQuery(pose, `&rd=${SHOT_RD}`, profileHash(pose.profile))}`;
}

/** The query of an SP8c1 link's page in the smoke: the link's own with the test hook, never the capture mode, which is silent. */
export function sp8c1ShotQuery(id: Sp8c1PoseId): string {
  const pose = SP8C1_POSES[id];
  return caveQuery(pose, `&rd=${SHOT_RD}&renderer=batch&wiTest=1`, profileHash(pose.profile));
}

/** What the page saw of the sound from a click to a `beds` reading's second: the most beds at once, and the counts at the end. */
export interface BedsTrack { readonly most: number; readonly at: SoundRead }

/** Whether the beds sounded as a reading says, by one context and one worker, and what was read. */
export function bedsReading(r: BedsReading, t: BedsTrack): { readonly ok: boolean; readonly read: string } {
  const { beds, contexts, workers } = t.at;
  return {
    ok: beds >= r.min && t.most <= r.max && contexts === 1 && workers === 1,
    read: `${beds} beds, ${t.most} at most since the click, ${contexts} context(s), ${workers} worker(s)`,
  };
}

/** The voxels a reading reads: its one, or its box's (`contacts`: and one more on every side), y ascending, then z, then x; none for `feet`. */
export function readingVoxels(r: Sp7eReading): Array<[number, number, number]> {
  if (r.kind === 'feet') return [];
  const [from, to] = r.kind === 'voxel' ? [r.at, r.at] : [r.from, r.to];
  const m = r.kind === 'count' && r.of === 'contacts' ? 1 : 0;
  const out: Array<[number, number, number]> = [];
  for (let y = from[1] - m; y <= to[1] + m; y++) for (let z = from[2] - m; z <= to[2] + m; z++) for (let x = from[0] - m; x <= to[0] + m; x++) out.push([x, y, z]);
  return out;
}

/** Whether value `v` (`state << 8 | fluid`; −1 off the loaded area, which is nothing) is what a reading names; small fluid is its bit 7. */
function valueIs(v: number, what: 'dry' | 'water' | 'smallWater' | 'lava' | 'smallLava' | { readonly state: number }): boolean {
  if (v < 0) return false;
  if (typeof what === 'object') return v >>> 8 === what.state;
  const type = (v >> 4) & 3;
  switch (what) {
    case 'dry': return type === 0;
    case 'water': return type === 1;
    case 'smallWater': return type === 1 && (v & 128) !== 0;
    case 'lava': return type === 2;
    case 'smallLava': return type === 2 && (v & 128) !== 0;
  }
}

/** The eighths of lava in value `v`, as the sim counts them: 8 for a falling voxel, else 8 less its level. */
const lavaEighths = (v: number): number => (!valueIs(v, 'lava') ? 0 : (v & 8) !== 0 ? 8 : 8 - (v & 7));

/** The indices of the lava voxels of `r`'s box that have water beside, above or below them, in the box or just outside it. */
function contactsAt(r: { readonly from: readonly number[]; readonly to: readonly number[] }, voxels: ReadonlyArray<readonly [number, number, number]>, values: readonly number[]): number[] {
  const wet = new Set(voxels.filter((_, i) => valueIs(values[i]!, 'water')).map((p) => p.join(',')));
  return voxels.flatMap((p, i) => {
    const [x, y, z] = p;
    const near = [[x - 1, y, z], [x + 1, y, z], [x, y, z - 1], [x, y, z + 1], [x, y + 1, z], [x, y - 1, z]];
    return p.every((v, k) => v >= r.from[k]! && v <= r.to[k]!) && valueIs(values[i]!, 'lava') && near.some((q) => wet.has(q.join(','))) ? [i] : [];
  });
}

const voxelText = (v: readonly number[]): string => `(${v.join(', ')})`;
const valueText = (v: number): string => (v < 0 ? 'not loaded' : `state ${v >>> 8} fluid ${v & 0xFF}`);

/** What a reading asks, as the smoke prints it. */
export function readingText(r: Sp7eReading): string {
  switch (r.kind) {
    case 'voxel': return `${voxelText(r.at)} is ${typeof r.is === 'object' ? `state ${r.is.state}` : r.is}`;
    case 'count': return `${r.min === r.max ? r.min : `${r.min} … ${r.max}`} ${typeof r.of === 'object' ? `of state ${r.of.state}` : r.of} in ${voxelText(r.from)} … ${voxelText(r.to)}`;
    case 'asBefore': return `${voxelText(r.from)} … ${voxelText(r.to)} as before the first action`;
    case 'feet': return r.moves === 'no' ? 'the feet stay' : `the feet are carried ${r.moves}`;
  }
}

/**
 * Whether a reading of voxels holds for `values` (`readingVoxels`' order), and what was read. A voxel off the loaded area
 * fails every kind; `before` are the values `asBefore` compares with.
 */
export function readingHolds(r: Exclude<Sp7eReading, { readonly kind: 'feet' }>, values: readonly number[], before: readonly number[] = []): { readonly ok: boolean; readonly read: string } {
  const voxels = readingVoxels(r);
  const lost = values.filter((v) => v < 0).length;
  if (lost > 0 || values.length !== voxels.length) return { ok: false, read: `${lost} of ${voxels.length} voxels not loaded` };
  /** The first voxels of a list, so a red reading names where. */
  const list = (at: readonly number[]): string => (at.length === 0 ? '' : `: ${at.slice(0, 6).map((i) => `${voxelText(voxels[i]!)} ${valueText(values[i]!)}`).join('; ')}${at.length > 6 ? '; …' : ''}`);
  if (r.kind === 'voxel') return { ok: valueIs(values[0]!, r.is), read: valueText(values[0]!) };
  if (r.kind === 'count') {
    const { of } = r;
    if (of === 'lavaEighths') {
      const sum = values.reduce((n, v) => n + lavaEighths(v), 0);
      return { ok: sum >= r.min && sum <= r.max, read: `${sum} eighths` };
    }
    const at = of === 'contacts' ? contactsAt(r, voxels, values) : values.flatMap((v, i) => (valueIs(v, of) ? [i] : []));
    const ok = at.length >= r.min && at.length <= r.max;
    return { ok, read: `${at.length} of ${values.length}${ok ? '' : list(at)}` };
  }
  const changed = values.flatMap((v, i) => (v === before[i] ? [] : [i]));
  return { ok: changed.length === 0, read: `${changed.length} of ${values.length} changed${list(changed)}` };
}

/**
 * What `watchFrames` read: the seconds from its first frame to its last, the requestAnimationFrame intervals between
 * (ms), the MESH jobs posted to the workers and the ticks the sim's posts carried.
 */
export interface LinkFrames { readonly seconds: number; readonly intervals: readonly number[]; readonly meshes: number; readonly ticks: number }

/** A frames reading as the smoke prints it (percentiles by the nearest rank). */
export function framesText(f: LinkFrames): string {
  const s = [...f.intervals].sort((a, b) => a - b);
  const ms = (p: number): string => (s.length === 0 ? 'n/a' : `${s[Math.ceil(p * s.length) - 1]!.toFixed(1)} ms`);
  return `${s.length} frames in ${f.seconds.toFixed(1)} s: p50 ${ms(0.5)}, p95 ${ms(0.95)}, longest ${ms(1)}; `
    + `${(f.meshes / f.seconds).toFixed(2)} column meshes a second (${f.meshes}); ${(f.ticks / f.seconds).toFixed(1)} ticks a second`;
}

/** How long a `feet` reading walks (s of the walk's own clock), and how long it may take on the wall clock (ms). */
export const FEET_READ_S = 3;
export const FEET_WAIT_MS = 120_000;
/** How long an undone step may take to leave the history (ms). */
export const UNDO_LINK_MS = 10_000;

/** What the page saw of the feet over a `feet` reading: where from and to, the largest move per axis, in water at every frame. */
export interface FeetTrack {
  readonly seconds: number;
  readonly start: readonly number[];
  readonly end: readonly number[];
  readonly max: readonly number[];
  readonly wet: boolean;
}

/** Whether the feet moved as a `feet` reading says (`Sp7eReading`'s bounds), and what was read. */
export function feetReading(moves: 'sideways' | 'down' | 'no', t: FeetTrack): { readonly ok: boolean; readonly read: string } {
  const [dx, dy, dz] = [t.end[0]! - t.start[0]!, t.end[1]! - t.start[1]!, t.end[2]! - t.start[2]!];
  const along = Math.hypot(dx, dz);
  const ok = moves === 'sideways' ? along >= 0.5
    : moves === 'down' ? -dy > 3.6 && -dy < 8 && t.wet
      : t.max.every((d) => d < 0.05);
  return { ok, read: `(${dx.toFixed(2)}, ${dy.toFixed(2)}, ${dz.toFixed(2)}) in ${t.seconds.toFixed(2)} s, ${along.toFixed(2)} along the ground, ${t.wet ? 'in water all the time' : 'not in water all the time'}` };
}

/**
 * The HUD's sim line (SP7c spec §12.4, D13; `simLine` in `src/ui/hud.ts`): "sim 20.0 TPS · tick p95 1.2 ms · 340 upd"
 * with " · +n deferred" while the cap holds work back, or, the figures cut, "sim · +n deferred"; never a bare "sim"
 * (`(?!$)`: a line of neither form).
 */
export const SIM_HUD_RE = /^sim(?!$)( \d+\.\d TPS · tick p95 \d+\.\d ms · \d+ upd)?( · \+\d+ deferred)?$/;
/** How long the `sim` step waits for a `ticked` post with changes after the rim breaks, and then for the HUD's sim line (ms). */
export const SIM_TICKED_MS = 15_000;
export const SIM_HUD_MS = 5_000;
/**
 * The review sequences' clock (spec §13.1): the sim's ticks per second (`SIM_TPS`; a unit test keeps them equal), so a
 * shot named t s shows `SHOT_TPS`·t ticks after its link's first edit at whatever pace the sim runs (SwiftShader starves
 * the sim worker: about 2.5 TPS in Task 45's first run, so wall-clock shots showed about an eighth of their names).
 */
export const SHOT_TPS = 20;
/** No new tick for this long (ms) means the water is at rest: the clock jumps to the time waited for. */
export const SHOT_QUIET_MS = 20_000;
/** The slowest pace a sequence waits for (ticks per second): a wait owing n ticks gives up after `SHOT_QUIET_MS` + n s. */
export const SHOT_MIN_TPS = 1;
/** How often the clock reads the ticks (ms). */
export const SHOT_POLL_MS = 250;

/** A link's simulated clock (`simSecondsAt`): the tick count at its first edit, and the seconds skipped at rest. */
export interface SimClockState { readonly base: number; skipped: number }

/**
 * Waits until a link's simulated clock reads `s` seconds after its first edit (spec §13.1): the ticks the sim's posts
 * carried since `state.base` (`read`: `__wiTest.simTicks()`) at `SHOT_TPS`, plus the seconds skipped at rest. When no
 * new tick comes for `SHOT_QUIET_MS` the water is at rest (a sim at rest ticks no more, and ticks that change nothing
 * reach the count with the next change), so the clock jumps to `s` (`state.skipped` grows: at rest, time passes with no
 * tick) and the frame shows what that time shows. Returns the ticks since the base and whether it ended at rest, or
 * null once the wait passes `SHOT_QUIET_MS` plus the ticks it owed at `SHOT_MIN_TPS`.
 */
export async function simSecondsAt(
  read: () => Promise<number>, state: SimClockState, s: number,
  clock: { now(): number; sleep(ms: number): Promise<void> } = { now: Date.now, sleep },
): Promise<{ readonly ticks: number; readonly rest: boolean } | null> {
  const t0 = clock.now();
  let ticks = await read();
  const seconds = (): number => (ticks - state.base) / SHOT_TPS + state.skipped;
  const bound = SHOT_QUIET_MS + (1000 * Math.max(0, s - seconds()) * SHOT_TPS) / SHOT_MIN_TPS;
  let last = ticks;
  let lastAt = t0;
  for (;;) {
    if (seconds() >= s) return { ticks: ticks - state.base, rest: false };
    const now = clock.now();
    if (ticks !== last) {
      last = ticks;
      lastAt = now;
    } else if (now - lastAt >= SHOT_QUIET_MS) {
      state.skipped += s - seconds();
      return { ticks: ticks - state.base, rest: true };
    }
    if (now - t0 > bound) return null;
    await clock.sleep(SHOT_POLL_MS);
    ticks = await read();
  }
}

/**
 * Waits out what `simSecondsAt` jumped (SP7e's links): after a jump at rest `s` seconds is still ahead on the wall clock,
 * and thin small water dries by timers no tick counts (SP7e spec §7), so a reading at the jump would come too early.
 * `skipped0` is `state.skipped` before that wait; of the seconds it grew by, `SHOT_QUIET_MS` have passed already and the
 * rest is slept. The ticks run meanwhile are the same seconds, so the clock is then set to read `s`.
 */
export async function waitOutRest(
  read: () => Promise<number>, state: SimClockState, s: number, skipped0: number,
  clock: { sleep(ms: number): Promise<void> } = { sleep },
): Promise<void> {
  const owed = 1000 * (state.skipped - skipped0) - SHOT_QUIET_MS;
  if (owed > 0) await clock.sleep(owed);
  state.skipped = s - ((await read()) - state.base) / SHOT_TPS;
}

// ---------------------------------------------------------------- the reveal step (SP7b spec §8, §13.6, §19)

/**
 * The Settings' Simulation distance row (SP7b spec §8, D10; `settingsPanel.ts`, a unit test mounts it): its select's
 * id, its label, the lowest choice (`SIM_MIN`), the default (Medium's 6), the RD select's id and the RD the start
 * screen offers up to with no RD stored (`RD_MAX`).
 */
export const SIM_SETTING = { id: 'setting-sim-distance', label: 'Simulation distance', min: 2, defaultSim: 6, rdId: 'setting-rd', rdMax: 16 } as const;

/** The row's choices under `bound` as the page builds them: "Default (min(6, bound))" valued 6, then 2 … bound. */
export function simOptions(bound: number): { readonly values: string[]; readonly labels: string[] } {
  const values = [String(SIM_SETTING.defaultSim)];
  const labels = [`Default (${Math.min(SIM_SETTING.defaultSim, bound)})`];
  for (let n = SIM_SETTING.min; n <= bound; n++) {
    values.push(String(n));
    labels.push(String(n));
  }
  return { values, labels };
}

/** The start screen's bound (spec §8, §19 "on the start screen"): the stored RD, `RD_MAX` with none stored. */
export function startSimBound(storedRd: number | null): number {
  return Math.min(storedRd ?? SIM_SETTING.rdMax, SIM_SETTING.rdMax);
}

/** The world page's RD for the row's checks (RD 8 → the row offers 2 … 8), the RD it lowers to and back, and the sims set. */
export const REVEAL_RD = 8;
export const REVEAL_RD_LOWER = 6;
export const REVEAL_SIM_LOW = 2;
/**
 * The row's live check's place (amplified, seed '42'): an eye in the sky east of `waterfall1`, in chunk (−34, −2), whose
 * nearest spring column lies √10 chunks away (Task 32's scan of the spring columns the tables list around waterfall1:
 * outside sim 2's start disc, r² ≤ 6, inside sim 8's), so at sim 2 no reveal starts and at sim 8 one does.
 */
export const SIM_LIVE_POSE = { x: -540, y: 208.5, z: -24, yaw: 307.7, pitch: -42.9, at: [-540, -24], profile: 'amplified' } as const;
/** The row's live check's page: `SIM_LIVE_POSE` at `REVEAL_RD` on batch with the hook. */
export function simLiveQuery(): string {
  return caveQuery(SIM_LIVE_POSE, `&rd=${REVEAL_RD}&renderer=batch&wiTest=1`, profileHash(SIM_LIVE_POSE.profile));
}
/** How long sim 2 must keep the reveals idle, and how long sim 8 may take to start one (the stream settled first). */
export const SIM_IDLE_MS = 4000;
export const SIM_START_MS = 30_000;

/**
 * The page's projection of world point `p` (page px) from `pose` at the camera's vertical field of view `fov` (degrees).
 * The caller passes the page's own (`__wiTest.fov()`): the settings are shared by every page of the profile, and
 * `settings-world` leaves `SETTINGS_FOV` 80 stored, not the default 70 (Task 32 review I1).
 */
export function projectPoint(pose: { readonly x: number; readonly y: number; readonly z: number; readonly yaw: number; readonly pitch: number }, p: readonly [number, number, number], fov: number): [number, number] | null {
  const a = (pose.yaw * Math.PI) / 180;
  const b = (pose.pitch * Math.PI) / 180;
  const f = [Math.sin(a) * Math.cos(b), Math.sin(b), -Math.cos(a) * Math.cos(b)];
  const r = [Math.cos(a), 0, Math.sin(a)];
  const u = [-Math.sin(a) * Math.sin(b), Math.cos(b), Math.cos(a) * Math.sin(b)];
  const d = [p[0] - pose.x, p[1] - pose.y, p[2] - pose.z];
  const depth = d[0]! * f[0]! + d[1]! * f[1]! + d[2]! * f[2]!;
  if (depth <= 0) return null;
  const tv = Math.tan((fov * Math.PI) / 360);
  const nx = (d[0]! * r[0]! + d[2]! * r[2]!) / (depth * tv * (VIEWPORT.width / VIEWPORT.height));
  const ny = (d[0]! * u[0]! + d[1]! * u[1]! + d[2]! * u[2]!) / (depth * tv);
  return [((nx + 1) / 2) * VIEWPORT.width, ((1 - ny) / 2) * VIEWPORT.height];
}

/**
 * The fall the reveal step reads at `waterfall1` (Task 32's scan of its listed voxels): the falling column at x −653,
 * z −113 under the outlet (−653, 105, −113), y 102 down to 90 (hops 4 to 16: at least a second after the start), in front
 * of the cliff from the link's eye (rulings P43).
 */
export const FALL_COLUMN = { x: -653, z: -113, yTop: 102, yBottom: 90 } as const;
/** Half the width of the pixel column read, CSS px (the fall is about 26 px wide at its 24 blocks). */
export const FALL_HALF_PX = 6;
/**
 * The pixels the reveal step reads (page px at 1400 × 900): per voxel of `FALL_COLUMN`, its centre projected from
 * `waterfall1`'s link eye (`sp7bPose`: its corner, y, yaw and pitch) at the page's field of view `fov`, and the
 * 2·`FALL_HALF_PX` + 1 pixels across it.
 */
export function fallPixels(fov: number): Array<[number, number]> {
  const pose = sp7bPose('waterfall1');
  const eye = { ...pose, x: pose.at![0], z: pose.at![1] };
  const out: Array<[number, number]> = [];
  for (let y = FALL_COLUMN.yTop; y >= FALL_COLUMN.yBottom; y--) {
    const s = projectPoint(eye, [FALL_COLUMN.x + 0.5, y + 0.5, FALL_COLUMN.z + 0.5], fov);
    if (s === null) continue;
    for (let dx = -FALL_HALF_PX; dx <= FALL_HALF_PX; dx++) out.push([Math.round(s[0]) + dx, Math.round(s[1])]);
  }
  return out;
}
/**
 * The pixels beside the column, `FALL_STRIP_PX` to each side of each of its rows (2·`FALL_HALF_PX` + 1 each): the
 * fog and the cliff around the fall, which its reveal leaves as they are.
 */
export const FALL_STRIP_PX = 48;
export function fallStripPixels(fov: number): Array<[number, number]> {
  return fallPixels(fov).flatMap(([x, y]): Array<[number, number]> => [[x - FALL_STRIP_PX, y], [x + FALL_STRIP_PX, y]]);
}
/**
 * Whether a pixel changed between two frames of one view: its summed |Δr| + |Δg| + |Δb| at least `FALL_DELTA_MIN`.
 * The fall's water darkens the fogged column by 25 to 59 summed (median 39; Task 32's fix run on SwiftShader at RD 4,
 * the column projected at the page's FOV 80), while the strips beside it read the same to the unit (0); the fog itself
 * reads blue, so the reading is the change from the first frame, not a colour.
 */
export const FALL_DELTA_MIN = 15;
export function pixelChanged(a: readonly number[], b: readonly number[]): boolean {
  return Math.abs(a[0]! - b[0]!) + Math.abs(a[1]! - b[1]!) + Math.abs(a[2]! - b[2]!) >= FALL_DELTA_MIN;
}
/**
 * The column dry on the first frame and water at the end: at least `FALL_WATER_MIN` of its pixels changed; and nothing
 * else moved meanwhile: at most `FALL_DRY_MAX` of the strips' (SwiftShader's tolerance).
 */
export const FALL_WATER_MIN = 0.6;
export const FALL_DRY_MAX = 0.1;
/** The longest wait for a link's first reveal to start before a shot taken once the reveals ended. */
export const REVEAL_START_MS = 3000;
/**
 * The latest a sequence frame may be requested after its time, s (read before the capture, which takes about 0.3-0.6 s
 * itself): a frame taken later would show a further-advanced fall under its label (SP7b rulings R38 M7).
 */
export const SHOT_LATE_MAX_S = 1.5;
/** The longest wait for the reveals to end before the water reading (rulings P45). */
export const FALL_REVEAL_MS = 60_000;
/** The reveal step's fall page: `waterfall1`'s link at WORLD_RD on batch with the hook, in the capture mode. */
export function fallPageQuery(): string {
  const pose = sp7bPose('waterfall1');
  return caveQuery(pose, `&rd=${WORLD_RD}&renderer=batch&wiTest=1&shot=1`, profileHash(pose.profile));
}

/**
 * The opened world's check (rulings R22): a world created in the menu (seed 42, amplified), teleported to `waterfall1`'s
 * eye and reloaded, opens with its pose saved, so its falls around the camera are done at the lift (`openDisc`); once
 * the loading screen's fade ends no fall is partial: the reveal manager reads 0 (`revealActive`, which counts the
 * finishing writes still pending).
 */
export const REVEAL_WORLD = { seed: '42', preset: 'amplified' } as const;

// ---------------------------------------------------------------- the caves step's SP6b checks (SP6b spec §12.8)

/**
 * SP6b's lush review pose (SP6b spec §12.8, D14): the `caves-biomes` run's `lush` in `.out/caveBiomes.examples.json`
 * (Task 27's rule as ruling U13 re-picked it: the floor voxel of a lush cave in seed 42's default biome region with the
 * most moss_block and clay within 12 blocks, the yaw along the floor), mirrored as a literal, with its link's corner
 * `at` by `CAVE_AT`'s rule (`uiSmoke.test.ts` computes it with `solidAt`). Task 56 pins the literal against the
 * committed copy.
 */
export const LUSH_POSE = { x: -1678.5, y: 49.5, z: 1744.5, yaw: 270, pitch: 0, at: [-1679, 1744] } as const satisfies CaveExamplePose;

/**
 * The cave biomes' colours by id, plain, lush, dripstone, abyss (`CAVE_BIOME_COLORS` of `src/core/constants.ts`, the
 * X-ray's and the map layer's, mirrored as RGB: a unit test compares them).
 */
export const CAVE_BIOME_RGB = [[0x6f, 0x86, 0xa6], [0x4d, 0xff, 0x7a], [0xff, 0xb3, 0x47], [0xb0, 0x5c, 0xff]] as const;
/** The lush cave biome's id (`CAVE_BIOME.lush`). */
export const LUSH = 1;

/**
 * The fluid tint's rows that end both of the X-ray strip's legends (SP7a spec §10.1, D13: `XRAY_FLUID_LABELS`' labelled
 * entries; a unit test compares them).
 */
export const XRAY_FLUID_LEGEND = ['Flooded', 'Lava'] as const;
/**
 * The X-ray strip's biome legend, in order: `XRAY_BIOME_LABELS`' labelled entries, then the fluid tint's rows
 * (`XRAY_FLUID_LEGEND`; a unit test compares them).
 */
export const XRAY_BIOME_LEGEND = ['Plain cave', 'Lush', 'Dripstone', 'Abyss', 'Surface', ...XRAY_FLUID_LEGEND] as const;
/**
 * The kinds' legend's size: the nine cave kinds and the surface film (`XRAY_LABELS`' labelled entries), then Flooded
 * and Lava (`XRAY_FLUID_LEGEND`).
 */
export const XRAY_KIND_LEGEND_SIZE = 12;
/** C's notices (`xrayColorNotice`): by cave type (mode 0), by cave biome (1). */
export const XRAY_COLOR_NOTICES = ['X-ray by cave type', 'X-ray by cave biome'] as const;

/**
 * The pixel the C check reads at the lush pose (CSS px at DPR 1, 1400 × 900): down and right of the centre, on the lush
 * cave's floor face in front of the eye (re-chosen for ruling U13's pose: every third pixel of the 133 px square around
 * it read lush by cave biome and none of them by cave type, the colour constant within 40 px, rgb 37, 100, 60 by cave
 * biome and 97, 54, 28 by cave type), clear of the HUD, the strip, the pointer prompt, the notices and the hotbar.
 */
export const XRAY_BIOME_PIXEL = { x: 1200, y: 820 } as const;
/** The least excess over the clear colour (summed over the channels) a pixel needs to name a cave biome. */
export const XRAY_BIOME_MIN = 12;

/**
 * The cave biome an X-ray pixel reads (by id), or null when it is too faint (`XRAY_BIOME_MIN`). The walls blend
 * additively over the clear colour (each at alpha 0.14, times the face shade and the fog's fade: `xray.glsl.ts`), so a
 * pixel is the clear colour plus a sum of scaled wall colours: the biome whose colour points the nearest way to the
 * pixel's excess over the clear colour (the largest cosine) is the one its walls mostly have.
 */
export function xrayBiomeOf(rgb: readonly number[]): number | null {
  const ex = XRAY_CLEAR_RGB.map((c, i) => Math.max(0, (rgb[i] ?? 0) - c));
  if (ex[0]! + ex[1]! + ex[2]! < XRAY_BIOME_MIN) return null;
  const cos = (c: readonly number[]): number => (ex[0]! * c[0]! + ex[1]! * c[1]! + ex[2]! * c[2]!) / (Math.hypot(...ex) * Math.hypot(...c));
  let best = 0;
  for (let i = 1; i < CAVE_BIOME_RGB.length; i++) if (cos(CAVE_BIOME_RGB[i]!) > cos(CAVE_BIOME_RGB[best]!)) best = i;
  return best;
}

/**
 * The HUD and strip check's windows (SP6b Review Focus 5, §9.5): 1400 × 900 full screen (`VIEWPORT`), and side by side
 * with the map at 1920 × 1080 (`OVERLAY_VIEWPORT`) and at 1280 × 720 (the world in a 640 px half), F3 and the X-ray on,
 * in both colour modes.
 */
export const HUD_STRIP_VIEWS = [
  { width: 1400, height: 900, split: false },
  { width: 1920, height: 1080, split: true },
  { width: 1280, height: 720, split: true },
] as const;

/** Whether two rects (CSS px) are both shown (positive sizes) and do not overlap (touching edges do not). */
export function rectsApart(
  a: { readonly x: number; readonly y: number; readonly width: number; readonly height: number } | null,
  b: { readonly x: number; readonly y: number; readonly width: number; readonly height: number } | null,
): boolean {
  if (a === null || b === null || a.width <= 0 || a.height <= 0 || b.width <= 0 || b.height <= 0) return false;
  return a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y;
}

/**
 * "Nearest lush cave" (SP6b spec §9.3): its button, and the y the step presses it from, high over the lush pose's column
 * (its ground estimate 143; the rock within 3 blocks of it reaches y 181).
 */
export const FIND_LUSH = { id: 'map-caves-find-biome-1', text: 'Nearest lush cave', fromY: 220 } as const;

/** A biome Find's hit as its result line reads it (`findBiomeText`: "Lush cave at x, y, z · d blocks away"), else null. */
export function parseLushHit(text: string): { readonly x: number; readonly y: number; readonly z: number; readonly d: number } | null {
  const m = /^Lush cave at (-?\d+), (-?\d+), (-?\d+) · (\d+) blocks away$/.exec(text);
  return m === null ? null : { x: Number(m[1]), y: Number(m[2]), z: Number(m[3]), d: Number(m[4]) };
}

/**
 * The map check (SP6b spec §9.1): `?map` at seed 42 on the caveBiome layer, centred on (−1678, 1750) at 2 blocks/px, a
 * lush column 6 blocks from the lush pose: its y control typed to `above` (over the ground there: the greyed relief)
 * and then to `y` (lush), read at the canvas centre. A unit test checks with the generator that the column and the
 * blocks within 16 of it are lush at `y` and above the ground at `above`.
 */
export const CAVE_MAP = { view: { x: -1678, z: 1750, bpp: 2, layer: 'caveBiome' }, y: 48, above: 160 } as const;
/** The caveBiome layer's y number field (`src/ui/map/toolbar.ts`). */
export const CAVE_Y_FIELD = 'input[aria-label="Cave biome y value"]';
/** How far a channel of the map's lush pixel may read from `CAVE_BIOME_RGB`'s. */
export const MAP_RGB_TOL = 2;

/** moss_block (`test/stateIds.lock.json`, SP6b D36; a unit test keeps it the registry's): the new state copied and pasted by key. */
export const SMOKE_MOSS = 58;

/** The `cave_heavy` world's page (SP6b spec §6.2): seed 42 on the profile by its hash, RD 4 on batch with the test hook. */
export function caveHeavyQuery(): string {
  return `?rd=${WORLD_RD}&renderer=batch&wiTest=1#${mapHash({ ...START, profile: 'cave_heavy' })}`;
}

// ---------------------------------------------------------------- the water step (SP7a spec §13.9)

/**
 * The query of a water step page at `pose` on its profile's world: RD 4, the batch renderer and the test hook, then
 * `extra`.
 */
export function waterPageQuery(pose: CaveExamplePose & { readonly profile: Sp7aProfile }, extra = ''): string {
  return caveQuery(pose, `&rd=${WORLD_RD}&renderer=batch&wiTest=1${extra}`, profileHash(pose.profile));
}

/**
 * The Settings' Water row (SP7a spec §7, D10; `settingsPanel.ts`, a unit test mounts it): its select's id, its label,
 * its tiers' values in order, and the tier with nothing stored (Medium's, `SETTINGS_DEFAULTS.water`).
 */
export const WATER_SETTING = { id: 'setting-water', label: 'Water', tiers: ['fast', 'fancy'], defaultTier: 'fancy' } as const;

/**
 * The pixel the underwater checks read (a 1 × 1 box, CSS px at DPR 1, 1400 × 900): the viewport's centre, in the
 * capture mode (`shot=1`: no HUD, no notices and no pointer prompt; the crosshair shows only under the pointer lock).
 */
export const WATER_PIXEL = { x: VIEWPORT.width / 2, y: VIEWPORT.height / 2, width: 1, height: 1 } as const;
/**
 * The box the Water row's toggle reads at `coastFancy` (CSS px at DPR 1, 1400 × 900; its mean, `boxMean`): the far
 * water right of the sand bank, where Fancy's Fresnel lifts the mean red by 25 to 36 over Fast (six Fancy readings 2 s
 * apart, SwiftShader at 08:00), clear of the HUD, the notices, the hotbar and the pointer prompt. A box, not a pixel:
 * Fancy's scrolling ripples move a pixel's red, and even a 21 px window's mean, by about 40 between readings 2 s apart
 * (one such Fancy reading came within 11 of Fast's). The view's centre does not serve: the link opens at the pose's
 * corner (199, −88), whose centre ray meets the sand bank under the pointer prompt.
 */
export const WATER_TIER_BOX = { x: 950, y: 470, width: 400, height: 90 } as const;

/** The mean RGB, rounded, of a capture's pixels in `box` (page px; a 1 × 1 box: the pixel). */
export function boxMean(c: { readonly width: number; readonly rgba: Uint8Array }, box: Box): number[] {
  const sum = [0, 0, 0];
  for (let y = box.y; y < box.y + box.height; y++) {
    for (let x = box.x; x < box.x + box.width; x++) for (let k = 0; k < 3; k++) sum[k]! += c.rgba[(y * c.width + x) * 4 + k]!;
  }
  return sum.map((v) => Math.round(v / (box.width * box.height)));
}

/**
 * How far a channel of two readings of one view may differ and still read the same (SwiftShader's rounding, the
 * surfaced eye's overshoot); a toggle "changes" the reading when some channel moves by more.
 */
export const WATER_PIXEL_TOL = 8;

/** Whether every channel of `a` is within `tol` of `b`'s. */
export function pixelsWithin(a: readonly number[], b: readonly number[], tol: number): boolean {
  return a.length === b.length && a.every((v, i) => Math.abs(v - b[i]!) <= tol);
}

/** Whether a pixel's blue channel is above its red and its green (the underwater fog: SP7a spec §8). */
export function blueDominant(rgb: readonly number[]): boolean {
  return rgb[2]! > rgb[0]! && rgb[2]! > rgb[1]!;
}

/**
 * The eye's y above the surface at the underwater pose: 2 blocks over the sea surface there (y 64, the pose's eye 6
 * blocks under it). The surface reading is taken at the pose raised to it; surfacing rises (Space) until the eye
 * reaches it.
 */
export const SURFACED_Y = SP7A_POSES.underwater.y + 8;

/** The `caves` slice legend's lava row (SP7a spec §10.2: `cavesLegend`'s label; a unit test compares them). */
export const SLICE_LAVA = 'lava';

/**
 * The lava pool's y: its voxel's, 1.5 blocks under the lavaPool pose's eye (`a5Examples`' rule,
 * `test/harness/water.ts`).
 */
export const LAVA_POOL_Y = SP7A_POSES.lavaPool.y - 1.5;

/**
 * The lava slice's page (SP7a spec §10.2): the lavaPool pose with the eye at the middle of the pool's voxel, so that
 * "Cave slice" (the camera's ⌊y⌋ with the band at all, `caveSliceY`) cuts the pool at `LAVA_POOL_Y`.
 */
export function lavaSliceQuery(): string {
  return waterPageQuery({ ...SP7A_POSES.lavaPool, y: LAVA_POOL_Y + 0.5 });
}

/** The camera's pose as the hook reads it (`__wiTest.pose()`). */
export interface PoseRead { readonly x: number; readonly y: number; readonly z: number; readonly yaw: number; readonly pitch: number }

/** Whether `b` is `a` within `tol` in every part (a missing pose or a NaN never is). */
export function poseWithin(a: PoseRead, b: PoseRead | null, tol: number): boolean {
  if (b === null) return false;
  return (['x', 'y', 'z', 'yaw', 'pitch'] as const).every((k) => Math.abs(a[k] - b[k]) <= tol);
}

/**
 * The `save` step's 12 columns: a row of 12 along +x, 3 blocks south of the camera's column (x from 2 west to 9 east),
 * so none is the camera's own and every one is within 9 blocks of it, Published at any render distance; each edit
 * goes 2 above its column's `motionBlocking` top.
 */
export function saveColumns(camera: { readonly x: number; readonly z: number }): Array<{ x: number; z: number }> {
  const cx = Math.floor(camera.x);
  const cz = Math.floor(camera.z);
  return Array.from({ length: SAVE_EDITS }, (_, i) => ({ x: cx - 2 + i, z: cz + 3 }));
}

// ---------------------------------------------------------------- the stream step (SP4b spec §8.6)

/** The section renderer the page draws with (`selectSectionRenderer`, mirrored: a unit test compares them). */
export function expectedRenderer(forced: 'batch' | 'mesh' | null, multiDraw: boolean): 'batch' | 'mesh' {
  return forced ?? (multiDraw ? 'batch' : 'mesh');
}

/** The `stream` step's runs, in order: the forced renderer and the file its image is saved as (--shots). */
export const STREAM_RUNS: ReadonlyArray<{ readonly renderer: 'batch' | 'mesh'; readonly file: string }> = [
  { renderer: 'batch', file: 'stream.png' },
  { renderer: 'mesh', file: 'stream-mesh.png' },
];

/** How long W is held (ms), and the least horizontal distance the HUD's position must move (12 blocks/s × 4 s ≈ 47). */
export const STREAM_HOLD_MS = 4000;
export const STREAM_MIN_MOVE = 40;
/** The render distance chosen live in the help, and how long the HUD has to show it with more columns revealed. */
export const STREAM_RD = 6;
export const STREAM_RD_MS = 30_000;
/**
 * How long, after W is released, the HUD has to show a larger `revealed` (final review GOV-9): the reveals W triggered
 * can land after a single reading on a slow or loaded machine (SwiftShader runs at about 25 fps), so the step polls.
 */
export const STREAM_REVEAL_MS = 5000;
/** How often `hudOnce` reads the HUD: as often as the HUD refreshes. */
export const HUD_POLL_MS = 250;

/** The query of one `stream` load: RD 4, the section renderer forced, the HUD and the overlay as a person sees them. */
export function streamQuery(renderer: 'batch' | 'mesh'): string {
  return `?rd=${WORLD_RD}&renderer=${renderer}`;
}

/** What the `stream` step reads from the world HUD (`src/ui/hud.ts`). */
export interface HudRead {
  readonly revealed: number;
  /** The target RD (`RD <n> (fog …)`), not the fog's. */
  readonly rd: number;
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

const NUM = '(-?\\d+(?:\\.\\d+)?)';
const HUD_REVEALED = /(?<![\w-])revealed (\d+)\b/;
const HUD_RD = /^RD (\d+) \(fog /m;
const HUD_POSITION = new RegExp(`^(?:(?:Walk|Fly) · )?x ${NUM} y ${NUM} z ${NUM} ·`, 'm');

/**
 * The world HUD's text, one row per line, as the page shows it: `revealed <n>` on the columns row, `RD <n> (fog …)`
 * and `x … y … z …`, after the mode's `Fly · ` or `Walk · ` since SP5a (SP5a spec §4.6); null unless all three are
 * there.
 */
export function parseHud(text: string): HudRead | null {
  const revealed = HUD_REVEALED.exec(text);
  const rd = HUD_RD.exec(text);
  const at = HUD_POSITION.exec(text);
  if (revealed === null || rd === null || at === null) return null;
  return { revealed: Number(revealed[1]), rd: Number(rd[1]), x: Number(at[1]), y: Number(at[2]), z: Number(at[3]) };
}

/**
 * The HUD's reading once `pred` holds on it, read every HUD_POLL_MS from now (a missing reading is read again), or
 * null when it has not held after `ms`. `clock` is the real one in the tool and a fake in the tests.
 */
export async function hudOnce(
  read: () => Promise<HudRead | null>, pred: (h: HudRead) => boolean, ms: number,
  clock: { now(): number; sleep(ms: number): Promise<void> } = { now: Date.now, sleep },
): Promise<HudRead | null> {
  for (const t0 = clock.now(); clock.now() - t0 <= ms; await clock.sleep(HUD_POLL_MS)) {
    const h = await read();
    if (h !== null && pred(h)) return h;
  }
  return null;
}

/** The horizontal distance between two HUD positions, blocks. */
export function hudMoved(a: { readonly x: number; readonly z: number }, b: { readonly x: number; readonly z: number }): number {
  return Math.hypot(b.x - a.x, b.z - a.z);
}

/**
 * Chrome's console error when a page's `beforeunload` guard meets a navigation the tool started without a user gesture:
 * the world page arms its Ctrl+W guard after the reveal (SP4a spec §7.1), and the steps leave each world page (every
 * one loaded with `?rd`, or a saved world's `?world`, SP5b spec §1.1) by navigating. It is the guard working, not a
 * page error, so it is ignored for those pages only; the same message from any other page still counts.
 */
export function leaveGuardLog(text: string, url: string | undefined): boolean {
  if (!text.startsWith("Blocked attempt to show a 'beforeunload' confirmation panel") || url === undefined) return false;
  try {
    const u = new URL(url);
    return u.pathname === '/' && (u.searchParams.has('rd') || u.searchParams.has('world')) && !u.searchParams.has('map');
  } catch {
    return false;
  }
}

/**
 * The share of pixels of two same-sized RGBA images where any channel (alpha included) differs by more than `tol`;
 * 0 for two empty images. Throws RangeError when the lengths differ or are not whole pixels.
 */
export function pixelDiffShare(a: Uint8Array, b: Uint8Array, tol: number): number {
  if (a.length !== b.length) throw new RangeError(`images of ${a.length} and ${b.length} bytes`);
  if (a.length % 4 !== 0) throw new RangeError(`${a.length} bytes are not whole RGBA pixels`);
  const n = a.length / 4;
  if (n === 0) return 0;
  let differ = 0;
  for (let i = 0; i < a.length; i += 4) {
    if (Math.abs(a[i]! - b[i]!) > tol || Math.abs(a[i + 1]! - b[i + 1]!) > tol || Math.abs(a[i + 2]! - b[i + 2]!) > tol || Math.abs(a[i + 3]! - b[i + 3]!) > tol) differ++;
  }
  return differ / n;
}

/** BIOME_SIZE_SCALE[6]: biome-size position 7, where the Density step's drag ends (a unit test keeps them equal). */
export const SIZE_7 = 1.74110112659225;
/** How long the Density step's drag holds at 6, a draft's time several times over (SP6a §7.4: the drag is held). */
const DRAG_HOLD_MS = 2000;

/** The slice status line of a fresh n² slice with nothing in flight (`sliceStatusText`: `n²`, else `stale` / `slicing …`). */
export function freshSlice(status: string, n: number): boolean {
  return status === `${n}²`;
}

/** The histogram's statistics as the slice view prints them (`histogramLabels`); `below0` in % (one decimal), null when constant. */
export interface SliceStatsText {
  readonly p1: number;
  readonly p50: number;
  readonly p99: number;
  /** The value of a constant field (p1 = p99), else null. */
  readonly constant: number | null;
  readonly below0: number | null;
}

/** A value as `formatSliceValue` prints it, read back. */
const sliceNumber = (t: string): number => (t === '+∞' ? Infinity : t === '−∞' ? -Infinity : Number(t));

/** The statistics of the slice view's histogram text, or null (no finite value, or not that text). */
export function parseSliceStats(text: string): SliceStatsText | null {
  const lines = text.split('\n');
  const c = /^constant (\S+)$/.exec(lines[0] ?? '');
  if (c !== null) {
    const v = sliceNumber(c[1]!);
    return { p1: v, p50: v, p99: v, constant: v, below0: null };
  }
  const m = /^p1 (\S+) · p50 (\S+) · p99 (\S+)$/.exec(lines[0] ?? '');
  const s = /^sd \S+ · < 0: (\d+\.\d) %$/.exec(lines[1] ?? '');
  if (m === null || s === null) return null;
  return { p1: sliceNumber(m[1]!), p50: sliceNumber(m[2]!), p99: sliceNumber(m[3]!), constant: null, below0: Number(s[1]) };
}

/**
 * The islands const edited from −1e6 to `floor` (SP3d spec §6 step 2): the air values are floored there, so p1 becomes
 * `floor` (the slice holds more than 1 % air), and solidity is unchanged, so the share below 0 stays the same.
 */
export function islandsFloorOk(before: SliceStatsText, after: SliceStatsText, floor: number): boolean {
  return after.constant === null && before.below0 !== null && before.p1 < floor && after.p1 === floor && after.below0 === before.below0;
}

/** The slice hover readout `(x, y, z) · <field> <value>` (`sliceHoverText`), read back; null otherwise. */
export function parseSliceReadout(text: string): { readonly x: number; readonly y: number; readonly z: number; readonly field: string; readonly value: string } | null {
  const m = /^\((-?\d+), (-?\d+), (-?\d+)\) · (density|node|blocks|rule) (\S+)$/.exec(text);
  return m === null ? null : { x: Number(m[1]), y: Number(m[2]), z: Number(m[3]), field: m[4]!, value: m[5]! };
}

/**
 * The slice hover readout and the node form's line `value at the hover: <value> at (x, y, z)` name the same voxel and
 * the same value: the `fieldProbe` job agrees with the slice sample (SP3d spec §3.6, §5.3).
 */
export function hoverAgrees(readout: string, hoverLine: string): boolean {
  const r = parseSliceReadout(readout);
  const m = /^value at the hover: (\S+) at \((-?\d+), (-?\d+), (-?\d+)\)$/.exec(hoverLine);
  return r !== null && m !== null && m[1] === r.value && Number(m[2]) === r.x && Number(m[3]) === r.y && Number(m[4]) === r.z;
}

/**
 * The JSON editor's text of the density tree with the `islands` tap's child op replaced by `bogus` (SP3d spec §6 step
 * 4): the editor then reports `root.b.x: UNKNOWN_OP`. Throws when the text holds no islands tap with an `x` child.
 */
export function brokenIslandsJson(text: string): string {
  const tap = text.indexOf('"name": "islands"');
  const x = tap < 0 ? -1 : text.indexOf('"x": {', tap);
  const op = x < 0 ? -1 : text.indexOf('"op": "', x);
  if (op < 0) throw new Error('the text has no islands tap with an x child');
  const start = op + '"op": "'.length;
  return `${text.slice(0, start)}bogus${text.slice(text.indexOf('"', start))}`;
}

/** An editor issue line `<node path>: CODE — message` at exactly `path` with `code`. */
export function issueLineOk(line: string, path: string, code: string): boolean {
  return line.startsWith(`${path}: ${code} — `);
}

/** The slice extents (`SLICE_EXTENTS`) and the world window's half-size (`WINDOW_HALF`). */
const SLICE_EXTENTS = [256, 512, 1024, 2048, 4096, 8192] as const;
const WINDOW_HALF = 524288;

/**
 * The horizontal plane's centre after a map click at page point (sx, sy) on the map canvas `box` (its page position and
 * its canvas size in px, DPR 1) showing `view` (SP3d spec §3.7): the clicked block, clamped so the square of `extent`
 * stays in the world window, as the page's `withCentre` computes it.
 */
export function clickCentre(view: MapUrlView, box: { readonly x: number; readonly y: number; readonly width: number; readonly height: number }, sx: number, sy: number, extent: number): [number, number] {
  if (!(SLICE_EXTENTS as readonly number[]).includes(extent)) throw new RangeError(`extent ${extent} is not a slice extent`);
  const h = extent / 2;
  const clamp = (v: number) => Math.min(Math.max(Math.floor(v), -WINDOW_HALF + h), WINDOW_HALF - h);
  return [clamp(view.x + (sx - box.x - box.width / 2) * view.bpp), clamp(view.z + (sy - box.y - box.height / 2) * view.bpp)];
}

/** The horizontal slice's axis end labels for the square of `extent` centred on (cx, cz) (`sliceAxisLabels`). */
export function squareLabels(cx: number, cz: number, extent: number): { readonly left: string; readonly right: string; readonly top: string; readonly bottom: string } {
  const h = extent / 2;
  return { left: `x ${cx - h}`, right: `x ${cx + h}`, top: `z ${cz - h}`, bottom: `z ${cz + h}` };
}

/** The colour of the horizontal plane's square and centre cross on the map (`mapView.ts`; a unit test keeps them equal). */
export const SQUARE_RGB = [127, 211, 236] as const;

/**
 * The pixels of the square's colour (within 24 per channel: antialiased edges) in the (2r + 1)² window around (sx, sy)
 * of an RGBA image `width` px wide, clipped at its edges (the map's centre cross is two 11 px strokes 2 px wide).
 */
export function crossPixels(rgba: ArrayLike<number>, width: number, sx: number, sy: number, r = 7): number {
  const height = Math.floor(rgba.length / (4 * width));
  const x0 = Math.round(sx);
  const y0 = Math.round(sy);
  let count = 0;
  for (let y = Math.max(0, y0 - r); y <= Math.min(height - 1, y0 + r); y++) {
    for (let x = Math.max(0, x0 - r); x <= Math.min(width - 1, x0 + r); x++) {
      const k = 4 * (y * width + x);
      if (SQUARE_RGB.every((c, i) => Math.abs(rgba[k + i]! - c) <= 24)) count++;
    }
  }
  return count;
}

/** The viewport width at which the Density tab (`drawer` px wide at `viewport`) is `want` px wide: the drawer spans the page. */
export function viewportForDrawer(now: { readonly viewport: number; readonly drawer: number }, want: number): number {
  if (!(now.drawer > 0) || !(now.viewport > 0)) throw new RangeError(`no drawer width at viewport ${now.viewport}: ${now.drawer}`);
  return now.viewport - now.drawer + want;
}

/** Wall times as `p50 M ms (a, b, …)`: the nearest-rank median and every run sorted, rounded to the ms. */
export function timesText(ms: readonly number[]): string {
  if (ms.length === 0) throw new RangeError('no times');
  const s = [...ms].sort((a, b) => a - b).map((v) => Math.round(v));
  return `p50 ${s[Math.ceil(s.length / 2) - 1]} ms (${s.join(', ')})`;
}

export interface SmokeArgs {
  readonly build: boolean;
  /** The parent of the temporary Chrome profile (default: the OS temp directory). */
  readonly profileDir: string | null;
  /** Where the spec §12 screenshots go; null: none. */
  readonly shots: string | null;
  /** The one set of review links to run in place of every step (`--links sp7e`, `sp8a`, `sp8b1`, `sp8c1`); null: the whole smoke. */
  readonly links: LinkSetName | null;
}

/** The sets of review links `--links` runs alone. */
export const LINK_SET_NAMES = ['sp7e', 'sp8a', 'sp8b1', 'sp8c1'] as const;
export type LinkSetName = (typeof LINK_SET_NAMES)[number];

export function parseArgs(argv: readonly string[]): SmokeArgs {
  let build = true;
  let profileDir: string | null = null;
  let shots: string | null = null;
  let links: LinkSetName | null = null;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    const value = (): string => {
      const v = argv[++i];
      if (v === undefined) throw new Error(`${a} needs a value`);
      return v;
    };
    if (a === '--skip-build') build = false;
    else if (a === '--profile-dir') profileDir = value();
    else if (a === '--shots') shots = value();
    else if (a === '--links') {
      const v = value();
      links = LINK_SET_NAMES.find((n) => n === v) ?? null;
      if (links === null) throw new Error(`--links takes ${LINK_SET_NAMES.slice(0, -1).join(', ')} or ${LINK_SET_NAMES.at(-1)}, not ${v}`);
    } else throw new Error(`unknown argument ${a}`);
  }
  return { build, profileDir, shots, links };
}

// ---------------------------------------------------------------- the page side (sent as source text)

interface Box { readonly x: number; readonly y: number; readonly width: number; readonly height: number }
interface SmokePage {
  /** The URL state, decoded from location.hash. */
  state(): MapUrlState | null;
  status(): string;
  /** The preview has landed and nothing is pending ("last edit → preview N ms"). */
  settled(): boolean;
  /** The World tab's session status. */
  world(): string;
  notices(): string[];
  /** The element's box in CSS px after scrolling it to the middle of its scroll container. */
  box(selector: string): Box | null;
  /** Resolves with the wait in ms once `pred` holds on an animation frame; rejects after `ms`. */
  until(pred: () => boolean, ms: number, what: string): Promise<number>;
  /** As `until`, resolving with `performance.now()` at the frame where `pred` held. */
  untilAt(pred: () => boolean, ms: number, what: string): Promise<number>;
  /** The Density tab's slice view as it reads (SP3d spec §4.3). */
  slice(): SliceRead;
  /** Sets a select's value and fires its change event (headless Chrome has no popup to pick an option from). */
  choose(selector: string, value: string): boolean;
  /** Starts recording every image the slice view draws (its histogram text is rewritten with each), with its size. */
  recordDraws(): boolean;
  /** The draws recorded since `recordDraws`: page time and n (the canvas size). */
  draws(): Array<{ t: number; n: number }>;
  /** The map canvas's RGBA pixels in the (2r + 1)² window around page point (sx, sy) (clipped), and the window's width. */
  mapPixels(sx: number, sy: number, r: number): { rgba: number[]; width: number; cx: number; cy: number };
  /** A PNG (base64), or its region `clip`, decoded by the browser: its size and its RGBA bytes (base64), unconverted and unpremultiplied. */
  pngRgba(png: string, clip?: Box): Promise<{ width: number; height: number; rgba: string }>;
  /** Two PNGs (base64) drawn side by side, `left` at x 0 and `right` after it, as one PNG (base64). */
  pngJoin(left: string, right: string): Promise<string>;
  /** PNGs (base64) of one width drawn one under the other, as one PNG (base64). */
  pngStack(pngs: readonly string[]): Promise<string>;
}

/** The slice view's texts (`.sv`): status, histogram, notice, the four axis labels, the controls, readout and canvas size. */
interface SliceRead {
  readonly status: string;
  readonly stats: string;
  readonly notice: string;
  readonly top: string;
  readonly bottom: string;
  readonly left: string;
  readonly right: string;
  readonly plane: string;
  readonly field: string;
  readonly readout: string | null;
  /** The node form's "value at the hover" line, null while hidden. */
  readonly hover: string | null;
  readonly n: number;
}

/** The Density tab's elements the smoke drives (`sliceView.ts`, `densityTab.ts`, `jsonEditor.ts`). */
const SV_PLANE = '.sv > .sv-controls > label:nth-of-type(1) > select';
const SV_FIELD = '.sv > .sv-controls > label:nth-of-type(2) > select';
const SV_EXTENT = '.sv > .sv-controls > label:nth-of-type(4) > select';
const SV_BOX = '.sv > .sv-body .sv-box';
const ROW = (path: string) => `.it-row[title="density.defs.${path}"]`;
/** The default tree's terrain tap (SP6a §1.1: inside the precave tap, under the root's two cave-slot mins). */
const TERRAIN_ROW = 'root.a.a.a.x.a';
/** Opens the collapsed rows above the terrain tap (depth 2 and below start collapsed) so its row is shown. */
async function showTerrainRow(p: Page): Promise<void> {
  for (const path of ['root.a.a', 'root.a.a.a', 'root.a.a.a.x']) {
    if (await p.eval<string>(`document.querySelector(${JSON.stringify(`${ROW(path)} .it-toggle`)}).textContent`) === '▸') await p.click(`${ROW(path)} .it-toggle`);
  }
}
const FORM_V = '.it-fields input.it-input[aria-label="v"]';
const JE_TEXT = '.je-text';
const DENSITY_SHOWN = `!document.querySelector('.map-drawer').hidden && document.getElementById('map-drawer-tab-density').getAttribute('aria-selected') === 'true'`;

/**
 * The page helpers, installed as `globalThis.__wiSmoke` on every new document from this function's source: it may
 * use nothing outside its body.
 */
function pageHelpers(): SmokePage {
  const q = (sel: string): HTMLElement | null => (sel.startsWith('#') ? document.getElementById(sel.slice(1)) : document.querySelector<HTMLElement>(sel));
  const drawLog: Array<{ t: number; n: number }> = [];
  let observer: MutationObserver | null = null;
  const untilAt = (pred: () => boolean, ms: number, what: string): Promise<number> => new Promise((resolve, reject) => {
    const t0 = performance.now();
    const step = () => {
      let ok = false;
      try { ok = pred(); } catch { ok = false; }
      const now = performance.now();
      if (ok) resolve(now);
      else if (now - t0 > ms) reject(new Error(`no ${what} within ${ms} ms`));
      else requestAnimationFrame(step);
    };
    step();
  });
  return {
    state() {
      const h = location.hash.slice(1);
      if (h === '') return null;
      try {
        const bin = atob(h.replace(/-/g, '+').replace(/_/g, '/'));
        return JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)))) as MapUrlState;
      } catch {
        return null;
      }
    },
    status: () => q('.map-status')?.textContent ?? '',
    settled() {
      const s = q('.map-status')?.textContent ?? '';
      return /preview \d+ ms/.test(s) && !s.includes('pending') && !s.includes('error');
    },
    world: () => document.querySelector('#map-tabpanel-world .map-readout')?.textContent ?? '',
    notices: () => [...document.querySelectorAll('.map-notices .notice-text')].map((n) => n.textContent ?? ''),
    box(sel) {
      const e = q(sel);
      if (e === null) return null;
      e.scrollIntoView({ block: 'center', inline: 'nearest' });
      const r = e.getBoundingClientRect();
      return { x: r.left, y: r.top, width: r.width, height: r.height };
    },
    until(pred, ms, what) {
      const t0 = performance.now();
      return untilAt(pred, ms, what).then((t) => t - t0);
    },
    untilAt,
    slice() {
      const text = (sel: string): string => q(sel)?.textContent ?? '';
      const shown = (sel: string): string | null => { const e = q(sel); return e === null || e.hidden ? null : e.textContent ?? ''; };
      const axes = [...document.querySelectorAll('.sv > .sv-body > .sv-axis')].map((e) => e.textContent ?? '');
      const ends = [...document.querySelectorAll('.sv > .sv-body > .sv-ends > span')].map((e) => e.textContent ?? '');
      return {
        status: text('.sv > .sv-status'), stats: text('.sv > .sv-body .sv-stats'), notice: text('.sv > .sv-notice'),
        top: axes[0] ?? '', bottom: axes[1] ?? '', left: ends[0] ?? '', right: ends[1] ?? '',
        plane: (q('.sv > .sv-controls > label:nth-of-type(1) > select') as HTMLSelectElement | null)?.value ?? '',
        field: (q('.sv > .sv-controls > label:nth-of-type(2) > select') as HTMLSelectElement | null)?.value ?? '',
        readout: shown('.sv > .sv-body .sv-box > .sv-readout'), hover: shown('.it-hover'),
        n: (q('.sv > .sv-body .sv-box > canvas.sv-image') as HTMLCanvasElement | null)?.width ?? 0,
      };
    },
    choose(sel, value) {
      const e = q(sel) as HTMLSelectElement | null;
      if (e === null) throw new Error(`no select ${sel}`);
      if (![...e.options].some((o) => o.value === value && !o.disabled)) throw new Error(`${sel} has no enabled option ${value}`);
      e.focus();
      e.value = value;
      e.dispatchEvent(new Event('input', { bubbles: true }));
      e.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    },
    recordDraws() {
      drawLog.length = 0;
      observer?.disconnect();
      const stats = q('.sv > .sv-body .sv-stats');
      const canvas = q('.sv > .sv-body .sv-box > canvas.sv-image') as HTMLCanvasElement | null;
      if (stats === null || canvas === null) throw new Error('no slice view');
      observer = new MutationObserver(() => { drawLog.push({ t: performance.now(), n: canvas.width }); });
      observer.observe(stats, { childList: true, characterData: true, subtree: true });
      return true;
    },
    draws: () => drawLog.slice(),
    mapPixels(sx, sy, r) {
      const c = q('.map-canvas') as HTMLCanvasElement;
      const b = c.getBoundingClientRect();
      const cx = Math.round(sx - b.left);
      const cy = Math.round(sy - b.top);
      const x0 = Math.max(0, cx - r);
      const y0 = Math.max(0, cy - r);
      const x1 = Math.min(c.width - 1, cx + r);
      const y1 = Math.min(c.height - 1, cy + r);
      const data = c.getContext('2d')!.getImageData(x0, y0, x1 - x0 + 1, y1 - y0 + 1).data;
      return { rgba: Array.from(data), width: x1 - x0 + 1, cx: cx - x0, cy: cy - y0 };
    },
    async pngRgba(png, clip) {
      const bin = atob(png);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      const bmp = await createImageBitmap(new Blob([bytes], { type: 'image/png' }), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
      const { x, y, width, height } = clip ?? { x: 0, y: 0, width: bmp.width, height: bmp.height };
      const c = new OffscreenCanvas(width, height);
      const g = c.getContext('2d', { willReadFrequently: true })!;
      g.drawImage(bmp, -x, -y);
      const data = g.getImageData(0, 0, width, height).data;
      let text = '';
      for (let i = 0; i < data.length; i += 0x8000) text += String.fromCharCode(...data.subarray(i, i + 0x8000));
      return { width, height, rgba: btoa(text) };
    },
    async pngJoin(left, right) {
      const bitmap = (png: string) => {
        const bin = atob(png);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        return createImageBitmap(new Blob([bytes], { type: 'image/png' }), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
      };
      const a = await bitmap(left);
      const b = await bitmap(right);
      const c = new OffscreenCanvas(a.width + b.width, Math.max(a.height, b.height));
      const g = c.getContext('2d')!;
      g.drawImage(a, 0, 0);
      g.drawImage(b, a.width, 0);
      const bytes = new Uint8Array(await (await c.convertToBlob({ type: 'image/png' })).arrayBuffer());
      let text = '';
      for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      return btoa(text);
    },
    async pngStack(pngs) {
      const bmps = await Promise.all(pngs.map((png) => {
        const bin = atob(png);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        return createImageBitmap(new Blob([bytes], { type: 'image/png' }), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
      }));
      const c = new OffscreenCanvas(bmps[0]!.width, bmps.reduce((h, b) => h + b.height, 0));
      // In memory, not on the GPU: the whole picture may be taller than a texture can be.
      const g = c.getContext('2d', { willReadFrequently: true })!;
      let y = 0;
      for (const b of bmps) {
        g.drawImage(b, 0, y);
        y += b.height;
      }
      const bytes = new Uint8Array(await (await c.convertToBlob({ type: 'image/png' })).arrayBuffer());
      let text = '';
      for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      return btoa(text);
    },
  };
}

// ---------------------------------------------------------------- driving the page

/**
 * The longest a page command may go unanswered when it states no wait of its own (SP6a ruling R16): a renderer killed
 * by the kernel (Chrome's 8 GiB data limit) or stuck never answers, and the smoke hung on it instead of failing.
 */
export const CDP_SEND_MS = 300_000;
/**
 * The bound of each evaluation of `goto`'s and `reload`'s readiness polls (SP6a ruling R17 (b)): a new document that has
 * not answered within 5 s counts as not ready yet, so the poll keeps its 30 s instead of waiting `CDP_SEND_MS` on one try.
 */
export const READY_EVAL_MS = 5000;
/** What a page-side wait (`until`, `untilAt`) may take beyond its own `ms` before its evaluation counts as unanswered. */
export const CDP_WAIT_MARGIN_MS = 60_000;

/** The bound of the evaluation behind a page-side wait of `ms`. */
export function untilBoundMs(ms: number): number {
  return ms + CDP_WAIT_MARGIN_MS;
}

/** A page connection whose commands can state their own bound (ms). */
export interface GuardedCdp extends Cdp {
  send(method: string, params?: Record<string, unknown>, ms?: number): Promise<Record<string, unknown>>;
}

/**
 * `c` with every command bounded (SP6a ruling R16): a command unanswered after `ms` (default `defaultMs`) rejects with
 * "<method>: no answer from the page within <s> s (a hung or dead renderer)"; once the page's renderer crashed
 * (`Inspector.targetCrashed`, which needs `Inspector.enable`), every command in flight and every later one rejects with
 * "<method>: the page's renderer crashed (Inspector.targetCrashed)". Events and `close` go to `c`.
 */
export function guardedCdp(c: Cdp, defaultMs: number): GuardedCdp {
  let crashed = false;
  /** The crash rejection of each command in flight. */
  const inFlight = new Set<() => void>();
  const crash = (method: string): Error => new Error(`${method}: the page's renderer crashed (Inspector.targetCrashed)`);
  c.on('Inspector.targetCrashed', () => {
    crashed = true;
    for (const fail of [...inFlight]) fail();
  });
  return {
    send(method, params = {}, ms = defaultMs) {
      if (crashed) return Promise.reject(crash(method));
      return new Promise((resolve, reject) => {
        const settle = (): void => { clearTimeout(timer); inFlight.delete(onCrash); };
        const onCrash = (): void => { settle(); reject(crash(method)); };
        const timer = setTimeout(() => {
          settle();
          reject(new Error(`${method}: no answer from the page within ${ms / 1000} s (a hung or dead renderer)`));
        }, ms);
        inFlight.add(onCrash);
        c.send(method, params).then((r) => { settle(); resolve(r); }, (e: unknown) => { settle(); reject(e); });
      });
    },
    on(method, fn) { c.on(method, fn); },
    close() { c.close(); },
  };
}

/** One page under test (a target of its own): evaluation, waits and real pointer and key input. */
class Page {
  /** Mouse button state for the moves of a drag. */
  private buttons = 0;
  /** The page's connection, every command bounded (`guardedCdp`; the connection has `Inspector.enable`, `wire`). */
  readonly cdp: GuardedCdp;
  readonly base: string;
  /** The page's DevTools target id (`Target.closeTarget`). */
  readonly targetId: string;
  constructor(cdp: Cdp, base: string, targetId: string) {
    this.cdp = guardedCdp(cdp, CDP_SEND_MS);
    this.base = base;
    this.targetId = targetId;
  }

  /** Evaluates `expression` (awaiting a promise), bounded by `ms` (`CDP_SEND_MS` by default). */
  async eval<T>(expression: string, ms = CDP_SEND_MS): Promise<T> {
    const r = await this.cdp.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, ms);
    const ex = r['exceptionDetails'] as { text?: string; exception?: { description?: string } } | undefined;
    if (ex !== undefined) throw new Error(`page: ${ex.exception?.description ?? ex.text ?? 'evaluation failed'}`);
    return (r['result'] as { value?: unknown }).value as T;
  }

  /** Waits until the page expression `pred` holds (checked once per animation frame). */
  until(pred: string, what: string, ms = SETTLE_MS): Promise<number> {
    return this.eval<number>(`__wiSmoke.until(() => (${pred}), ${ms}, ${JSON.stringify(what)})`, untilBoundMs(ms));
  }

  /** Loads `url` as a new document (through about:blank, so that a `?map` hash never becomes a hashchange). */
  async goto(url: string, ready: string): Promise<void> {
    await this.cdp.send('Page.navigate', { url: 'about:blank' });
    await sleep(200);
    await this.cdp.send('Page.navigate', { url });
    for (let i = 0; i < 300; i++) {
      if (await this.eval<boolean>(`typeof __wiSmoke === 'object' && document.readyState === 'complete' && (${ready})`, READY_EVAL_MS).catch(() => false)) return;
      await sleep(100);
    }
    throw new Error(`${url} was not ready after 30 s`);
  }

  async reload(ready: string): Promise<void> {
    await this.cdp.send('Page.reload', {});
    await sleep(300);
    for (let i = 0; i < 300; i++) {
      if (await this.eval<boolean>(`typeof __wiSmoke === 'object' && document.readyState === 'complete' && (${ready})`, READY_EVAL_MS).catch(() => false)) return;
      await sleep(100);
    }
    throw new Error('the page was not ready 30 s after the reload');
  }

  /** As `until`, resolving with the page's `performance.now()` at the frame where `pred` held. */
  untilAt(pred: string, what: string, ms = SETTLE_MS): Promise<number> {
    return this.eval<number>(`__wiSmoke.untilAt(() => (${pred}), ${ms}, ${JSON.stringify(what)})`, untilBoundMs(ms));
  }

  now(): Promise<number> { return this.eval('performance.now()'); }

  /** The page expression "the slice view shows a fresh n² slice with nothing in flight" (`freshSlice`), and `extra`. */
  static fresh(n: number, extra = 'true'): string {
    return `document.querySelector('.sv > .sv-status').textContent === ${JSON.stringify(`${n}²`)} && (${extra})`;
  }

  /**
   * The page expression "the slice view shows the fresh 32² draft with nothing in flight and the full slice's refusal
   * notice", and `extra`: what the default tree gets on a horizontal plane from extent 1024, whose 128² samples share no
   * corner, so the work bound refuses its 128² slice (SP6a §7.4, rulings R7 (d) and R9 (4)); its vertical planes and its
   * horizontal ones at 256 and 512 get the 128² slice (`fresh(128)`).
   */
  static draftRefused(extra = 'true'): string {
    return `${Page.fresh(32, extra)} && document.querySelector('.sv > .sv-notice').textContent.startsWith(${JSON.stringify(`node too heavy for a 128² slice`)})`;
  }

  slice(): Promise<SliceRead> { return this.eval('__wiSmoke.slice()'); }
  choose(selector: string, value: string): Promise<boolean> { return this.eval(`__wiSmoke.choose(${JSON.stringify(selector)}, ${JSON.stringify(value)})`); }

  state(): Promise<MapUrlState | null> { return this.eval('__wiSmoke.state()'); }
  hash(): Promise<string> { return this.eval('location.hash'); }

  /**
   * After an edit: the URL leaves `before`, then the preview settles and the URL stays the same for 300 ms (the
   * page writes it 200 ms after the last change, so a drag can write intermediate states first).
   */
  async changed(before: string, what: string): Promise<MapUrlState> {
    await this.until(`location.hash !== ${JSON.stringify(before)}`, `URL change after ${what}`, 5000);
    for (let i = 0; i < 20; i++) {
      await this.until('__wiSmoke.settled()', `settled preview after ${what}`);
      const h = await this.hash();
      await sleep(300);
      if ((await this.hash()) === h && (await this.eval<boolean>('__wiSmoke.settled()'))) {
        const s = await this.state();
        if (s === null) throw new Error(`no URL state after ${what}`);
        return s;
      }
    }
    throw new Error(`the URL kept changing after ${what}`);
  }

  async center(selector: string): Promise<{ readonly x: number; readonly y: number; readonly box: Box }> {
    const box = await this.eval<Box | null>(`__wiSmoke.box(${JSON.stringify(selector)})`);
    if (box === null) throw new Error(`no element ${selector}`);
    return { x: box.x + box.width / 2, y: box.y + box.height / 2, box };
  }

  mouse(type: 'mousePressed' | 'mouseMoved' | 'mouseReleased', x: number, y: number): Promise<Record<string, unknown>> {
    if (type === 'mousePressed') this.buttons = 1;
    if (type === 'mouseReleased') this.buttons = 0;
    return this.cdp.send('Input.dispatchMouseEvent', {
      type, x, y, button: type === 'mouseMoved' && this.buttons === 0 ? 'none' : 'left', buttons: this.buttons, clickCount: type === 'mouseMoved' ? 0 : 1,
    });
  }

  async clickAt(x: number, y: number): Promise<void> {
    await this.mouse('mouseMoved', x, y);
    await this.mouse('mousePressed', x, y);
    await this.mouse('mouseReleased', x, y);
  }

  async click(selector: string): Promise<void> {
    const c = await this.center(selector);
    await this.clickAt(c.x, c.y);
  }

  /** A drag from (x0, y0) by `steps` moves of (dx, dy), one per animation frame, without the release. */
  async dragBy(x0: number, y0: number, dx: number, dy: number, steps: number): Promise<{ readonly x: number; readonly y: number }> {
    await this.mouse('mouseMoved', x0, y0);
    await this.mouse('mousePressed', x0, y0);
    let x = x0;
    let y = y0;
    for (let i = 0; i < steps; i++) {
      x += dx;
      y += dy;
      await this.mouse('mouseMoved', x, y);
      await sleep(16);
    }
    return { x, y };
  }

  async key(key: string, code: string, keyCode: number, modifiers = 0, text?: string): Promise<void> {
    const base = { key, code, windowsVirtualKeyCode: keyCode, nativeVirtualKeyCode: keyCode, modifiers };
    await this.cdp.send('Input.dispatchKeyEvent', { type: text === undefined ? 'rawKeyDown' : 'keyDown', ...base, ...(text === undefined ? {} : { text, unmodifiedText: text }) });
    await this.cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', ...base });
  }

  enter(): Promise<void> { return this.key('Enter', 'Enter', 13, 0, '\r'); }
  undoKey(): Promise<void> { return this.key('z', 'KeyZ', 90, 2); }
  redoKey(): Promise<void> { return this.key('z', 'KeyZ', 90, 2 | 8); }
  redoKeyY(): Promise<void> { return this.key('y', 'KeyY', 89, 2); }

  /** Clicks a text field, selects its text and types `text` over it (no commit). */
  async typeInto(selector: string, text: string): Promise<void> {
    await this.click(selector);
    await this.eval(`(() => { const e = ${selector.startsWith('#') ? `document.getElementById(${JSON.stringify(selector.slice(1))})` : `document.querySelector(${JSON.stringify(selector)})`}; e.select(); return true; })()`);
    await this.cdp.send('Input.insertText', { text });
  }

  /** Moves focus out of every field, so that Ctrl+Z reaches the page's shortcuts (§3.5). */
  blur(): Promise<boolean> { return this.eval('(document.activeElement instanceof HTMLElement && document.activeElement.blur(), true)'); }

  /** A PNG of the viewport, or of the page region `clip` (CSS px). */
  async shot(path: string, clip?: Box): Promise<void> {
    const r = await this.cdp.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false, ...(clip === undefined ? {} : { clip: { ...clip, scale: 1 } }) });
    writeFileSync(path, Buffer.from(String(r['data']), 'base64'));
  }

  /** A PNG of the whole document, however far it scrolls, joined from `pageBands`, and the bands that repeat another. */
  async wholePage(): Promise<{ readonly png: Buffer; readonly bands: number; readonly repeated: ReadonlyArray<readonly [number, number]> }> {
    const size = await this.eval<{ width: number; height: number }>(`(() => { const e = document.documentElement; return { width: e.clientWidth, height: e.scrollHeight }; })()`);
    const pngs: string[] = [];
    const pixels: Uint8Array[] = [];
    for (const band of pageBands(size.height)) {
      const r = await this.cdp.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { x: 0, width: size.width, ...band, scale: 1 } });
      const png = String(r['data']);
      pngs.push(png);
      pixels.push((await this.pixels(png)).rgba);
    }
    const joined = await this.eval<string>(`__wiSmoke.pngStack(${JSON.stringify(pngs)})`);
    return { png: Buffer.from(joined, 'base64'), bands: pngs.length, repeated: repeatedBands(pixels) };
  }

  /** The RGBA pixels of a PNG (base64), or of its region `clip`, decoded by the page's browser. */
  async pixels(png: string, clip?: Box): Promise<{ readonly width: number; readonly height: number; readonly rgba: Uint8Array }> {
    const d = await this.eval<{ width: number; height: number; rgba: string }>(`__wiSmoke.pngRgba(${JSON.stringify(png)}${clip === undefined ? '' : `, ${JSON.stringify(clip)}`})`);
    return { width: d.width, height: d.height, rgba: new Uint8Array(Buffer.from(d.rgba, 'base64')) };
  }

  /** The viewport as a PNG and as its RGBA pixels (decoded by the page's browser), read back from one capture. */
  async capture(): Promise<{ readonly png: Buffer; readonly width: number; readonly height: number; readonly rgba: Uint8Array }> {
    const r = await this.cdp.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
    const png = String(r['data']);
    return { png: Buffer.from(png, 'base64'), ...await this.pixels(png) };
  }
}

// ---------------------------------------------------------------- the smoke steps

const MAP_READY = `document.querySelector('.map-status') !== null && __wiSmoke.settled()`;

interface Check { readonly step: string; readonly ok: boolean; readonly what: string }

/** More page targets in the smoke's Chrome (SP5b's `crash` and `two tabs`), each wired as the first page is. */
interface Tabs {
  /** A new page target on about:blank, in a window of its own (so the other pages stay visible). */
  open(): Promise<Page>;
  /** Closes `p`'s target (its `beforeunload` prompt accepted) and its connection. */
  close(p: Page): Promise<void>;
}

class Smoke {
  readonly checks: Check[] = [];
  /** The steps begun, in order (their ids). */
  readonly ran: SmokeStep[] = [];
  /** What a step records without gating it (the `pagehide` outcome, spec §3.2), printed again in the summary. */
  readonly recorded: string[] = [];
  private stepName = '';
  /** The page the steps drive: `crash` and `two tabs` move it to a new target (the next steps and the shots use it). */
  page: Page;
  readonly tabs: Tabs | null;
  readonly downloads: string;
  /** The page errors seen so far (exceptions, console errors, failed loads; the favicon 404 aside), appended as they come. */
  readonly errors: string[];
  /** Where the 3D steps save `start.png`, `world.png`, `world-mesh.png` and `world-mesh-water.png` (--shots); null: none. */
  readonly shots: string | null;
  constructor(page: Page, downloads: string, errors: string[], shots: string | null = null, tabs: Tabs | null = null) {
    this.page = page;
    this.downloads = downloads;
    this.errors = errors;
    this.shots = shots;
    this.tabs = tabs;
  }

  /** Records `what` for the report (never a check). */
  record(what: string): void {
    this.recorded.push(`${this.stepName.slice(0, this.stepName.indexOf(': '))}: ${what}`);
    console.log(`  RECORDED ${what}`);
  }

  /** Takes the page errors from `from` on that a step brought about itself out of the list; gives how many. */
  expected(from: number, text: string): number {
    const since = this.errors.splice(from), others = since.filter((e) => !e.includes(text));
    this.errors.push(...others);
    return since.length - others.length;
  }

  /** Saves `png` as `name` in the --shots directory, if one was given. */
  save(name: string, png: Buffer): void {
    if (this.shots === null) return;
    mkdirSync(this.shots, { recursive: true });
    const f = join(this.shots, name);
    writeFileSync(f, png);
    console.log(`  saved ${f}`);
  }

  /** Begins the step titled `<id>: <what>`; its id must come after the last one's in SMOKE_STEPS. */
  step(name: string): void {
    const id = stepId(name);
    const last = this.ran.at(-1);
    this.stepName = name;
    console.log(`\n${name}`);
    if (last !== undefined && SMOKE_STEPS.indexOf(id) <= SMOKE_STEPS.indexOf(last)) this.check(false, `step ${id} runs after ${last}, out of SMOKE_STEPS order`);
    this.ran.push(id);
  }

  check(ok: boolean, what: string, detail?: unknown): void {
    this.checks.push({ step: this.stepName, ok, what });
    console.log(`  ${ok ? 'PASS' : 'FAIL'} ${what}${ok || detail === undefined ? '' : `: ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`}`);
  }
}

const patchOf = (s: MapUrlState): Record<string, unknown> => s.patch as Record<string, unknown>;
const without = (patch: Record<string, unknown>, key: string): Record<string, unknown> => Object.fromEntries(Object.entries(patch).filter(([k]) => k !== key));

/** Saves `gallery.png`, the whole gallery, and checks that it is: no band twice, and its last card as the window shows it. */
async function saveGallery(t: Smoke): Promise<void> {
  const p = t.page;
  const whole = await p.wholePage();
  t.save('gallery.png', whole.png);
  t.check(whole.repeated.length === 0, `textures: gallery.png joins ${whole.bands} bands, none of them twice`, whole.repeated);
  // The last block's card, scrolled into the window, against the same place of the picture.
  const at = await p.eval<{ id: string; page: Box; window: Box }>(`(() => {
    const e = [...document.querySelectorAll('.gallery-card')].at(-1);
    e.scrollIntoView();
    const r = e.getBoundingClientRect();
    const box = { x: Math.ceil(r.left), y: Math.ceil(r.top), width: Math.floor(r.width) - 1, height: Math.floor(r.height) - 1 };
    return { id: e.id, page: { ...box, y: box.y + scrollY }, window: box };
  })()`);
  await sleep(300);
  const shown = await p.pixels((await p.capture()).png.toString('base64'), at.window);
  const saved = await p.pixels(whole.png.toString('base64'), at.page);
  const share = pixelDiffShare(shown.rgba, saved.rgba, PARITY_TOL);
  t.check(share === 0, `textures: gallery.png shows the last card, ${at.id}, as the window does (${at.page.width} × ${at.page.height} px at y ${at.page.y})`, `${(100 * share).toFixed(2)} % of its pixels differ`);
  await p.eval('(scrollTo(0, 0), true)');
}

/** The `textures` step: the gallery at `/?textures`, with its pictures under --shots; alone before SP8a's links (`runLinks`). */
async function runTextures(t: Smoke): Promise<void> {
  const p = t.page;
  t.step('textures: ?textures');
  const errorsBefore = t.errors.length;
  await p.goto(`${p.base}?textures`, `document.getElementById('gallery-status') !== null`);
  await p.until(`document.querySelector('#gallery-status[data-state="done"]') !== null`, 'every tile painted', 60000);
  const gallery = await p.eval<string>(`document.getElementById('gallery-status').textContent`);
  t.check(gallery === 'All tiles match the record', `textures: ${gallery}`, gallery);
  t.record(await p.eval<string>(`document.getElementById('gallery-times').textContent`));
  if (t.shots !== null) await saveGallery(t);
  await setViewport(p, PHONE_VIEWPORT.width, PHONE_VIEWPORT.height);
  const wide = await p.eval<number>('document.documentElement.scrollWidth');
  t.check(wide <= PHONE_VIEWPORT.width, `textures: at ${PHONE_VIEWPORT.width} px the page is ${wide} px wide`, wide);
  if (t.shots !== null) t.save('gallery-phone.png', (await p.capture()).png);
  const detail = await p.eval<{ section: boolean; wide: number }>(`(() => {
    document.getElementById('gallery-card-grass_block').click();
    return { section: document.getElementById('gallery-grass_block') !== null, wide: document.documentElement.scrollWidth };
  })()`);
  t.check(detail.section && detail.wide <= PHONE_VIEWPORT.width, `textures: a click on grass's card opens its detail, and the page is ${detail.wide} px wide`, detail);
  await setViewport(p, VIEWPORT.width, VIEWPORT.height);
  // One card of its group: read from the layout, since a rule of the stylesheet may show what `hidden` hides.
  await p.typeInto('#gallery-search', 'oak_log');
  const found = await p.eval<string[]>(`[...document.querySelectorAll('.gallery-card')].filter((e) => e.getBoundingClientRect().height > 0).map((e) => e.id)`);
  t.check(sameJson(found, ['gallery-card-oak_log']), 'textures: a search for oak_log leaves its card alone on the page', found);
  t.check(t.errors.length === errorsBefore, 'textures: no page error', t.errors.slice(errorsBefore));
}

/** One second of a soft tone: one channel of 16 bits at 48 kHz. */
export function smokeWav(): Buffer {
  const n = 48_000, b = Buffer.alloc(44 + 2 * n);
  b.write('RIFF', 0, 'latin1');
  b.writeUInt32LE(b.length - 8, 4);
  b.write('WAVEfmt ', 8, 'latin1');
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20); // PCM
  b.writeUInt16LE(1, 22);
  b.writeUInt32LE(n, 24);
  b.writeUInt32LE(2 * n, 28);
  b.writeUInt16LE(2, 32);
  b.writeUInt16LE(16, 34);
  b.write('data', 36, 'latin1');
  b.writeUInt32LE(2 * n, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(3000 * Math.sin(2 * Math.PI * 440 * i / n)), 44 + 2 * i);
  return b;
}

/** A file of the user's on the meadow's card (SP8c1 spec §7.3), while the meadow sounds. */
async function compareWithFile(t: Smoke): Promise<void> {
  const p = t.page;
  const dir = mkdtempSync(join(tmpdir(), 'wi10-smoke-clip-'));
  try {
    const file = join(dir, 'smoke.wav');
    writeFileSync(file, smokeWav());
    await pickFile(p, 'sounds-file', file);
    await p.eval(`(() => {
      const e = document.getElementById('sounds-file-card');
      e.value = 'sounds-place-meadow';
      return e.dispatchEvent(new Event('change'));
    })()`);
    const line = `(document.getElementById('sounds-place-meadow-file')?.textContent ?? '')`;
    const ready = await p.until(`${line} === 'smoke.wav: ready'`, 'the file read', 10_000).catch(() => null);
    t.check(ready !== null, 'sounds: a WAV given to the meadow is ready on its card', await p.eval(line));
    await p.eval('(__wiStarts.loops = 0, true)');
    await p.click('#sounds-place-meadow-hear-file');
    const heard = await p.until(`__wiStarts.loops === 1 && ${line}.includes("at the game's loudness")`, 'the file heard', 20_000).catch(() => null);
    t.check(heard !== null, 'sounds: a click on "Hear the file" starts it, once, at the game\'s loudness', { line: await p.eval(line), starts: await p.eval('__wiStarts') });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** The `sounds` step: the sounds' page at `/?sounds`. What plays is counted by the sources the page starts, loops apart. */
async function runSounds(t: Smoke): Promise<void> {
  const p = t.page;
  t.step('sounds: ?sounds');
  const errorsBefore = t.errors.length;
  await p.goto(`${p.base}?sounds`, `document.getElementById('sounds-status') !== null`);
  const ms = await p.until(`document.getElementById('sounds-status').dataset.state !== 'making'`, 'every sound made', SOUNDS_MADE_MS);
  const made = await p.eval<{ state: string; wrong: string; text: string; times: string }>(`(() => {
    const e = document.getElementById('sounds-status');
    return { state: e.dataset.state, wrong: e.dataset.wrong, text: e.textContent, times: document.getElementById('sounds-times').textContent };
  })()`);
  t.check(made.state === 'done' && made.wrong === '', `sounds: ${made.text} (${(ms / 1000).toFixed(1)} s)`, made);
  t.record(made.times);
  await p.eval(`(() => {
    const start = AudioBufferSourceNode.prototype.start;
    window.__wiStarts = { once: 0, loops: 0 };
    AudioBufferSourceNode.prototype.start = function (...a) { __wiStarts[this.loop ? 'loops' : 'once']++; return start.apply(this, a); };
    return true;
  })()`);
  await p.click('#sounds-set-stone-step');
  const step = await p.until('__wiStarts.once === 1', 'the step', 5000).catch(() => null);
  t.check(step !== null, 'sounds: a click on stone\'s step plays one sound', await p.eval('__wiStarts'));
  await p.click('#sounds-place-meadow-play');
  const beds = await p.until('__wiStarts.loops > 0', 'the meadow\'s beds', 5000).catch(() => null);
  const shown = await p.eval<string>(`document.getElementById('sounds-place-meadow-play').textContent`);
  t.check(beds !== null && shown === 'Stop', 'sounds: a click on the meadow starts its beds', { shown, starts: await p.eval('__wiStarts') });
  await compareWithFile(t);
  if (t.shots !== null) t.save('sounds.png', (await p.capture()).png);
  await setViewport(p, PHONE_VIEWPORT.width, PHONE_VIEWPORT.height);
  const wide = await p.eval<number>('document.documentElement.scrollWidth');
  t.check(wide <= PHONE_VIEWPORT.width, `sounds: at ${PHONE_VIEWPORT.width} px the page is ${wide} px wide`, wide);
  if (t.shots !== null) t.save('sounds-phone.png', (await p.capture()).png);
  await setViewport(p, VIEWPORT.width, VIEWPORT.height);
  t.check(t.errors.length === errorsBefore, 'sounds: no page error', t.errors.slice(errorsBefore));
}

async function runSmoke(t: Smoke): Promise<void> {
  const p = t.page;

  t.step('selftest: ?selftest=1');
  await p.goto(`${p.base}?selftest=1`, `document.querySelector('h2 + div') !== null`);
  await p.until(`/^[✓✗]/.test(document.querySelector('h2 + div').textContent)`, 'selftest summary', 180000);
  const summary = await p.eval<string>(`document.querySelector('h2 + div').textContent`);
  const goldens = goldenCount(readFileSync(join(ROOT, 'test/goldens.json'), 'utf8'));
  t.check(selftestAllMatch(summary, goldens), `selftest: ${summary} (test/goldens.json holds ${goldens})`, summary);
  await p.until(KV_SELFTEST_DONE, 'selftest IndexedDB contract', 30000);
  const kv = await p.eval<string>(`document.querySelector('#selftest-kv').textContent`);
  const kvFailures = await p.eval<string[]>(`[...document.querySelectorAll('#selftest-kv + ul li')].map((li) => li.textContent)`);
  t.check(kvSelftestPassed(kv, KV_CONTRACT_CASES), `selftest: ${kv} (KV_CONTRACT holds ${KV_CONTRACT_CASES})`, [kv, ...kvFailures].join('; '));
  // Ruling R14: the page, taller than the window with its goldens, scrolls under the wheel.
  const tall = await p.eval<{ scroll: number; client: number }>(`(() => { const e = document.querySelector('.selftest-page'); return { scroll: e.scrollHeight, client: e.clientHeight }; })()`);
  t.check(tall.scroll > tall.client && await wheelScrolls(p, '.selftest-page', VIEWPORT.width / 2, VIEWPORT.height / 2),
    `selftest: the page (${tall.scroll} px in ${tall.client} px) scrolls under the wheel`, tall);

  await runTextures(t);

  await runSounds(t);

  t.step('load: ?map at seed 42, default profile, view (0, 0, 64 blocks/px)');
  await p.goto(`${p.base}?map#${mapHash(START)}`, MAP_READY);
  const loaded = await p.state();
  t.check(await p.eval<boolean>('crossOriginIsolated'), 'the page is cross-origin isolated');
  t.check(loaded !== null && sameJson(loaded, START), 'the URL holds the state it was opened with', loaded);
  const world0 = await p.eval<string>('__wiSmoke.world()');
  t.check(world0.includes('seed 42') && world0.includes('profile default\n'), 'the World tab shows seed 42, the default profile and no modified parameter', world0);
  t.check(/^last edit → preview \d+ ms$/.test(await p.eval<string>('__wiSmoke.status()')), `the first preview landed (${await p.eval<string>('__wiSmoke.status()')})`);
  const history: MapUrlState[] = [loaded ?? START];

  t.step('number: rivers.gorgeDepth typed in the Parameters tab');
  await p.click('#map-tab-parameters');
  await p.click('.pp-section[data-path="rivers"] > .pp-section-head > .pp-toggle');
  let before = await p.hash();
  await p.typeInto('#pp-rivers.gorgeDepth', '40');
  await p.enter();
  const s1 = await p.changed(before, 'the gorgeDepth edit');
  t.check(sameJson(s1.patch, { rivers: { gorgeDepth: 40 } }), 'the patch is {rivers: {gorgeDepth: 40}}', s1.patch);
  t.check(await p.eval<boolean>(`document.querySelector('.pp-control[data-path="rivers.gorgeDepth"] .pp-dot').classList.contains('on')`), 'the control shows its modified dot');
  t.check(await p.eval<string>(`document.querySelector('.pp-section[data-path="rivers"] .pp-count').textContent`) === '1 modified', 'the Rivers section counts 1 modified');
  t.check((await p.eval<string>('__wiSmoke.world()')).includes('profile default, 1 modified'), 'the World tab counts 1 modified parameter');
  history.push(s1);

  t.step('knot: a shape.offset knot dragged in the spline drawer');
  await p.click('.pp-section[data-path="shape"] > .pp-section-head > .pp-toggle');
  await p.click('.pp-control[data-path="shape.offset"] .pp-edit');
  t.check(await p.eval<boolean>(`!document.querySelector('.map-drawer').hidden && document.getElementById('map-drawer-tab-spline').getAttribute('aria-selected') === 'true'`), 'Edit opens the drawer on the Spline tab');
  await p.until(`document.querySelector('.sd-stats').dataset.state === 'fresh'`, 'fresh spline statistics');
  t.check(true, `statistics: ${await p.eval<string>(`document.querySelector('.sd-stats').textContent`)}`);
  const knots = await p.eval<Array<{ k: number; nested: boolean; x: number; y: number }>>(`[...document.querySelectorAll('.sd-plot circle.sd-knot')].map((c) => { const r = c.getBoundingClientRect(); return { k: Number(c.dataset.k), nested: c.classList.contains('sd-nested'), x: r.left + r.width / 2, y: r.top + r.height / 2 }; })`);
  const knot = knots.find((k) => !k.nested) ?? knots[Math.floor(knots.length / 2)]!;
  before = await p.hash();
  const end = await p.dragBy(knot.x, knot.y, 0, -3, 12);
  t.check(await p.eval<boolean>(`document.querySelector('.sd-stats').dataset.state === 'stale'`), `the statistics are stale during the drag of knot ${knot.k}${knot.nested ? ' (nested: x only)' : ''}`);
  await p.mouse('mouseReleased', end.x, end.y);
  const s2 = await p.changed(before, 'the knot drag');
  t.check(patchOf(s2)['shape'] !== undefined && sameJson(without(patchOf(s2), 'shape'), s1.patch), 'the patch gains shape.offset and keeps gorgeDepth', s2.patch);
  t.check((await p.eval<string>('__wiSmoke.world()')).includes('2 modified'), 'the World tab counts 2 modified parameters');
  await p.until(`document.querySelector('.sd-stats').dataset.state === 'fresh'`, 'fresh statistics after the drag');
  t.check(true, 'the statistics are fresh again once the preview settles');
  before = await p.hash();
  await p.undoKey();
  const s2u = await p.changed(before, 'Ctrl+Z after the drag');
  t.check(sameJson(s2u, s1), 'one Ctrl+Z undoes the whole drag', s2u.patch);
  before = await p.hash();
  await p.redoKey();
  const s2r = await p.changed(before, 'Ctrl+Shift+Z');
  t.check(sameJson(s2r, s2), 'Ctrl+Shift+Z redoes it');
  history.push(s2);

  t.step('slider: the biome-size slider dragged from 5 to 8');
  t.check(await p.eval<string>(`document.querySelector('.map-size').value`) === '5', 'the slider starts at 5');
  const sl = await p.center('.map-size');
  before = await p.hash();
  // Press at the thumb of 5, then move right one frame at a time until the slider shows 8.
  const x5 = sl.box.x + 8 + (4 / 9) * (sl.box.width - 16);
  await p.mouse('mouseMoved', x5, sl.y);
  await p.mouse('mousePressed', x5, sl.y);
  let x = x5;
  for (let i = 0; i < 200 && (await p.eval<string>(`document.querySelector('.map-size').value`)) !== '8'; i++) {
    x += 1;
    await p.mouse('mouseMoved', x, sl.y);
    await sleep(16);
  }
  const during = await p.eval<string>('__wiSmoke.status()');
  await p.mouse('mouseReleased', x, sl.y);
  const s3 = await p.changed(before, 'the slider drag');
  t.check(patchOf(s3)['climate'] !== undefined && sameJson(patchOf(s3)['climate'], { scaleMul: SIZE_8 }), `the patch gains climate.scaleMul ${SIZE_8} (status during the drag: ${during})`, s3.patch);
  t.check(await p.eval<string>(`document.querySelector('.map-size').value + '|' + document.querySelector('.map-approx').textContent`) === '8|', 'the slider shows 8 without "≈"');
  before = await p.hash();
  await p.click('.map-toolbar button[title^="Undo"]');
  const s3u = await p.changed(before, 'the toolbar Undo');
  t.check(sameJson(s3u, s2), 'the toolbar Undo takes back the whole drag', s3u.patch);
  before = await p.hash();
  await p.click('.map-toolbar button[title^="Redo"]');
  const s3r = await p.changed(before, 'the toolbar Redo');
  t.check(sameJson(s3r, s3), 'the toolbar Redo puts it back');
  history.push(s3);

  t.step('box: the desert T interval typed in the Biomes tab');
  await p.click('#map-tab-biomes');
  const was = await p.eval<string>(`document.getElementById('bt-desert-T').value`);
  const [lo, hi] = was.split(',').map((v) => Number(v.trim())) as [number, number];
  const mid = Math.round(((lo + hi) / 2) * 100) / 100;
  before = await p.hash();
  await p.typeInto('#bt-desert-T', `${lo}, ${mid}`);
  await p.enter();
  const s4 = await p.changed(before, 'the box edit');
  const table = (patchOf(s4)['biomes'] as { table?: Record<string, { T?: unknown }> } | undefined)?.table;
  t.check(sameJson(table?.['desert']?.T, [lo, mid]), `desert T ${was} → ${lo}, ${mid} in the patch (the whole table, the leaf is atomic)`, table?.['desert']);
  t.check(await p.eval<boolean>(`document.querySelector('.bt-row[data-biome="desert"] .bt-dot').classList.contains('on')`), 'the desert row shows its modified dot');
  await p.until(`document.querySelector('.bs').dataset.state === 'fresh'`, 'fresh biome shares');
  t.check(true, `the share chart is fresh: ${await p.eval<string>(`document.querySelector('.bs-totals').textContent`)}`);
  history.push(s4);

  t.step('profile: switch to large_biomes with 4 modified parameters, then Undo');
  await p.eval(`document.querySelector('.map-toolbar select[title="Profile"]').focus()`);
  await p.key('ArrowDown', 'ArrowDown', 40);
  await p.until(`__wiSmoke.notices().some((n) => n.startsWith('Switching to'))`, 'the inline confirmation', 5000);
  const confirmText = (await p.eval<string[]>('__wiSmoke.notices()')).find((n) => n.startsWith('Switching to'));
  t.check(confirmText === 'Switching to large_biomes clears 4 modified parameters', `the confirmation: ${confirmText}`, confirmText);
  t.check(await p.eval<string>(`document.querySelector('.map-toolbar select[title="Profile"]').value`) === 'default' && sameJson(await p.state(), s4), 'the select and the draft stay on default until Switch');
  before = await p.hash();
  await p.click('.map-notices .notice-confirm');
  const s5 = await p.changed(before, 'Switch');
  t.check(s5.profile === 'large_biomes' && sameJson(s5.patch, {}), 'Switch loads large_biomes with an empty patch', s5);
  t.check((await p.eval<string>('__wiSmoke.world()')).includes('profile large_biomes\n'), 'the World tab shows large_biomes, nothing modified');
  t.check(await p.eval<boolean>(`[...document.querySelectorAll('.map-notices .notice')].some((n) => n.querySelector('.notice-text').textContent === 'profile switched' && n.querySelector('.notice-action')?.textContent === 'Undo')`), 'the notice "profile switched" offers Undo');
  before = await p.hash();
  await p.eval(`[...document.querySelectorAll('.map-notices .notice')].find((n) => n.querySelector('.notice-text').textContent === 'profile switched').querySelector('.notice-action').scrollIntoView(); true`);
  await p.click('.map-notices .notice-action');
  const s5u = await p.changed(before, 'the notice\'s Undo');
  t.check(sameJson(s5u, s4), 'Undo restores default with the 4 modified parameters', s5u);

  t.step('presets: export, apply {} in the patch box, import the exported file');
  await p.click('#map-tab-presets');
  await p.typeInto('#pt-name', 'smoke test');
  t.check(await p.eval<string>(`document.getElementById('pt-name-hint').textContent`) === 'saves smoke test.wi10-preset.json', 'the name hint names the file');
  await p.click('#pt-export');
  const file = join(t.downloads, 'smoke test.wi10-preset.json');
  for (let i = 0; i < 100 && !existsSync(file); i++) await sleep(100);
  t.check(existsSync(file), `the download arrives: ${file}`);
  const text = existsSync(file) ? readFileSync(file, 'utf8') : '';
  const problems = presetProblems(text, { name: 'smoke test', profile: 'default', patch: s4.patch });
  t.check(problems.length === 0, 'the file is a wi10-preset with the draft\'s profile and patch', problems);
  t.check(await p.eval<string>(`document.getElementById('pt-export-msg').textContent`) === 'exported smoke test.wi10-preset.json', 'the tab says the file was exported');
  before = await p.hash();
  await p.typeInto('#pt-patch', '{}');
  await p.click('#pt-apply');
  const s6 = await p.changed(before, 'Apply patch {}');
  t.check(s6.profile === 'default' && sameJson(s6.patch, {}), 'Apply replaces the whole patch with {}', s6.patch);
  history.push(s6);
  before = await p.hash();
  const doc = await p.cdp.send('DOM.getDocument', { depth: 0 });
  const node = await p.cdp.send('DOM.querySelector', { nodeId: (doc['root'] as { nodeId: number }).nodeId, selector: '#pt-file' });
  await p.cdp.send('DOM.setFileInputFiles', { nodeId: node['nodeId'], files: [file] });
  const s7 = await p.changed(before, 'the import');
  t.check(sameJson(s7, s4), 'the import loads the exported draft', s7.patch);
  t.check(await p.eval<string>(`document.getElementById('pt-import-msg').textContent`) === 'imported smoke test.wi10-preset.json', 'the tab says the file was imported');
  t.check((await p.eval<string[]>('__wiSmoke.notices()')).includes('loaded preset smoke test'), 'the notice "loaded preset smoke test"');
  history.push(s7);

  t.step(`undo/redo: Ctrl+Z through the ${history.length - 1} steps, then Ctrl+Shift+Z and Ctrl+Y back`);
  await p.blur();
  for (let i = history.length - 2; i >= 0; i--) {
    before = await p.hash();
    await p.undoKey();
    const s = await p.changed(before, `Ctrl+Z to step ${i}`);
    t.check(sameJson(s, history[i]), `Ctrl+Z → step ${i}: ${canonicalJson(s.patch).length} bytes of patch`, s.patch);
  }
  t.check(await p.eval<boolean>(`document.querySelector('.map-toolbar button[title^="Undo"]').disabled`), 'Undo is disabled at the first step');
  for (let i = 1; i < history.length; i++) {
    before = await p.hash();
    if (i % 2 === 1) await p.redoKey();
    else await p.redoKeyY();
    const s = await p.changed(before, `redo to step ${i}`);
    t.check(sameJson(s, history[i]), `${i % 2 === 1 ? 'Ctrl+Shift+Z' : 'Ctrl+Y'} → step ${i}`, s.patch);
  }
  t.check(await p.eval<boolean>(`document.querySelector('.map-toolbar button[title^="Redo"]').disabled`), 'Redo is disabled at the last step');

  t.step('reload: the draft, the controls and the layout come back');
  const final = await p.state();
  const typed = await p.eval<string>(`document.getElementById('bt-desert-T').value`);
  await p.reload(MAP_READY);
  t.check(sameJson(await p.state(), final), 'the URL state survives the reload');
  t.check((await p.eval<string>('__wiSmoke.world()')).includes('profile default, 4 modified'), 'the World tab counts 4 modified parameters');
  t.check(await p.eval<string>(`document.getElementById('pp-rivers.gorgeDepth').value`) === '40', 'the gorgeDepth field shows 40');
  t.check(await p.eval<string>(`document.querySelector('.map-size').value`) === '8', 'the slider shows 8');
  t.check(await p.eval<string>(`document.getElementById('bt-desert-T').value`) === typed, `the desert T field shows ${typed}`);
  t.check(await p.eval<boolean>(`document.getElementById('map-tab-presets').getAttribute('aria-selected') === 'true' && !document.getElementById('pp-section-rivers').hidden && !document.getElementById('pp-section-shape').hidden`), 'the Presets tab and the open sections are restored from the stored layout');

  t.step('cut line: two clicks on the map, then the Cross-section tab');
  await p.click('.map-cut');
  t.check(await p.eval<string>(`document.querySelector('.map-cut').textContent`) === 'Cut line: click A', 'Cut line arms the tool');
  const cv = await p.center('.map-canvas');
  await p.clickAt(cv.x - 200, cv.y);
  await p.clickAt(cv.x + 200, cv.y);
  t.check(await p.eval<boolean>(`!document.querySelector('.map-drawer').hidden && document.getElementById('map-drawer-tab-section').getAttribute('aria-selected') === 'true'`), 'the second click opens the drawer on the Cross-section tab');
  await p.until(`document.querySelector('.cs').dataset.state === 'fresh'`, 'a fresh cross-section');
  const line = await p.eval<string>(`document.querySelector('.cs-line').textContent`);
  t.check(/^A \(-?\d+, -?\d+\) → B \(-?\d+, -?\d+\) · [\d ]+ blocks$/.test(line), `the line: ${line}`, line);
  t.check(true, `the profile: ${await p.eval<string>(`document.querySelector('.cs-summary').textContent`)}`);

  t.step('voxels: the Cross-section tab\'s Voxels mode');
  await p.click('.cs-mode[data-mode="voxels"]');
  t.check(await p.eval<boolean>(`document.querySelector('.cs-mode[data-mode="voxels"]').getAttribute('aria-pressed') === 'true' && document.querySelector('.cs').dataset.mode === 'voxels'`), 'the toggle selects Voxels');
  await p.until(`document.querySelector('.cs').dataset.mode === 'voxels' && document.querySelector('.cs').dataset.state === 'fresh'`, 'a fresh voxel slice');
  const sliceSum = await p.eval<string>(`document.querySelector('.cs-summary').textContent`);
  t.check(voxelSummaryOk(sliceSum), `the slice: ${sliceSum}`, sliceSum);
  const colours = await p.eval<number>(`(() => { const c = document.querySelector('.cs-voxels'); if (c.hidden || c.width !== 512 || c.height !== 384) return -1; const d = c.getContext('2d').getImageData(0, 0, 512, 384).data; const s = new Set(); for (let k = 0; k < d.length; k += 4) s.add(d[k] * 65536 + d[k + 1] * 256 + d[k + 2]); return s.size; })()`);
  t.check(colours >= 3, `the 512 × 384 slice shows ${colours} colours (air, stone and bedrock at least)`, colours);
  const legendWant = voxelLegendLabels(readFileSync(join(ROOT, 'test/stateIds.lock.json'), 'utf8'));
  const legendGot = await p.eval<string[]>(`(() => { const l = document.querySelector('.cs-voxel-legend'); return l === null || l.hidden ? [] : [...l.querySelectorAll('.cs-key')].map((k) => k.textContent); })()`);
  t.check(sameJson(legendGot, legendWant), `the legend keys the ${legendWant.length - 2} registry states, water and the sea line (SP3c spec §6)`, legendGot);
  const covered = await p.eval<string[]>(`[...document.querySelectorAll('.cs-plot rect, .cs-plot path')].filter((e) => getComputedStyle(e).fill !== 'none').map((e) => e.getAttribute('class'))`);
  t.check(covered.length === 0, 'nothing in the SVG over the slice is filled', covered);
  const vox = await p.center('.cs-voxels');
  await p.mouse('mouseMoved', vox.x, vox.box.y + vox.box.height * 0.8);
  const voxRead = await p.eval<string>(`document.querySelector('.cs-readout').textContent`);
  t.check(voxelReadoutOk(voxRead), `hover: ${voxRead}`, voxRead);
  await p.mouse('mouseMoved', vox.x, vox.box.y - 200);
  await p.click('.cs-mode[data-mode="profile"]');
  await p.until(`document.querySelector('.cs').dataset.mode === 'profile' && document.querySelector('.cs').dataset.state === 'fresh'`, 'the profile again');
  t.check(await p.eval<boolean>(`document.querySelector('.cs-voxels').hidden && document.querySelector('.cs-plot .cs-offset') !== null`), 'Profile shows the profile again (kept for the same draft)');

  t.step('tabs: the arrow keys, Home and End on both tab bars');
  const shown = (bar: string) => p.eval<string>(`(() => { const s = document.querySelector('${bar} [aria-selected="true"]'); return s === document.activeElement && s.tabIndex === 0 && !document.getElementById(s.getAttribute('aria-controls')).hidden ? s.id : 'focus ' + document.activeElement?.id + ', selected ' + s?.id; })()`);
  await p.eval<boolean>(`(document.getElementById('map-tab-presets').focus(), true)`);
  for (const [name, key, code, keyCode, want] of [
    ['ArrowRight', 'ArrowRight', 'ArrowRight', 39, 'map-tab-world'], ['ArrowRight', 'ArrowRight', 'ArrowRight', 39, 'map-tab-parameters'],
    ['ArrowLeft', 'ArrowLeft', 'ArrowLeft', 37, 'map-tab-world'], ['End', 'End', 'End', 35, 'map-tab-presets'], ['Home', 'Home', 'Home', 36, 'map-tab-world'],
  ] as const) {
    await p.key(key, code, keyCode);
    const got = await shown('.map-tabs');
    t.check(got === want, `${name} on the side panel's tabs selects and focuses ${want}`, got);
  }
  await p.eval<boolean>(`(document.getElementById('map-drawer-tab-section').focus(), true)`);
  await p.key('ArrowLeft', 'ArrowLeft', 37);
  const toSpline = await shown('.map-drawer-tabs');
  t.check(toSpline === 'map-drawer-tab-spline', 'ArrowLeft on the drawer\'s Cross-section tab shows Spline', toSpline);
  await p.key('ArrowRight', 'ArrowRight', 39);
  const toSection = await shown('.map-drawer-tabs');
  t.check(toSection === 'map-drawer-tab-section', 'ArrowRight shows Cross-section again', toSection);

  t.step('rule: the hover rule id of a land top on the mountain line (SP3c spec §6)');
  const { text: lineText, summary: mountain } = await openMountainVoxels(p);
  t.check(mountainSummaryOk(mountain), `the mountain line ${lineText}: ${mountain}`, mountain);
  const wetTops = surfaceWaterSamples(await voxelImage(p));
  t.check(wetTops.length === 0, `no column of the mountain line has water on top (its caves' aquifer water may show, SP7a spec §10.2): ${wetTops.length === 0 ? 'none' : `samples ${wetTops.join(', ')}`}`, wetTops);
  const hover = await hoverTopRule(p);
  t.check(hover !== null, `sample ${RULE_SAMPLE} has a ground top (row ${hover?.row ?? '-'}, y ${hover === null ? '-' : 319 - hover.row})`);
  if (hover !== null) {
    t.check(hover.firstOk, `hover on the top voxel: ${hover.first}`, hover.first);
    t.check(hover.ruledOk, `the rule of the land top: ${hover.ruled}`, hover.ruled);
  }

  await runDensity(t);
  await runPresetProfiles(t);
  await runWorld(t);
  await runOverlay(t);
  await runBuild(t);
  await runWalk(t);
  await runSaved(t);
  await runCaves(t);
  await runWater(t);
  await runReveal(t);
  await runSim(t);
}

const statsOf = (s: SliceRead): SliceStatsText | null => parseSliceStats(s.stats);

/**
 * The pointer on the live slice at (fx, fy) of its box (fractions), until the slice readout and the node form's "value
 * at the hover" line (the `fieldProbe` job) both show a value; then the pointer leaves the box. Null when they do not.
 */
async function hoverSlice(p: Page, fx: number, fy: number, leave = true): Promise<{ readonly readout: string; readonly hover: string } | null> {
  const box = await p.center(SV_BOX);
  await p.mouse('mouseMoved', box.box.x + fx * box.box.width, box.box.y + fy * box.box.height);
  try {
    await p.until(`(() => { const s = __wiSmoke.slice(); return s.readout !== null && s.hover !== null && !s.hover.includes('…') && s.hover.endsWith(s.readout.slice(0, s.readout.indexOf(')') + 1)); })()`, 'the slice readout and the value at the hover', 10000);
  } catch {
    return null;
  }
  const s = await p.slice();
  if (leave) await p.mouse('mouseMoved', box.box.x - 40, box.box.y - 40);
  return s.readout === null || s.hover === null ? null : { readout: s.readout, hover: s.hover };
}
const sliceLabels = (s: SliceRead) => ({ left: s.left, right: s.right, top: s.top, bottom: s.bottom });

/**
 * The Density tab's steps (SP3d spec §6 steps 1-7), on the mountain page the rule step opened: the mountain line drawn,
 * the drawer on Cross-section, nothing modified.
 */
async function runDensity(t: Smoke): Promise<void> {
  const p = t.page;
  const { view: mv, a, b } = MOUNTAIN_LINE;
  const startState = await p.state();

  t.step('density tab: the Density tab with the mountain cut line drawn, the field set to density');
  await p.click('#map-drawer-tab-density');
  t.check(await p.eval<boolean>(DENSITY_SHOWN), 'the drawer shows the Density tab');
  t.check((await p.slice()).plane === 'vertical', 'the first show is the vertical plane (a line exists, §3.7)');
  await p.choose(SV_FIELD, 'density');
  await p.until(Page.fresh(128), 'a fresh 128² density slice');
  const s0 = await p.slice();
  t.check(s0.field === 'density' && s0.n === 128, `field ${s0.field}, ${s0.status}`, s0);
  t.check(s0.left === `A (${a[0]}, ${a[1]})` && s0.right.startsWith(`B (${b[0]}, ${b[1]}) · `) && s0.top === 'y 319' && s0.bottom === 'y -64', `along the line: ${s0.left} … ${s0.right}, ${s0.top} … ${s0.bottom}`, sliceLabels(s0));
  const st0 = statsOf(s0);
  t.check(st0 !== null && st0.constant === null && st0.p1 < -10 && st0.p99 > 0, `the histogram: ${s0.stats.replace(/\n/g, ' · ')}`, s0.stats);
  const hovered = await hoverSlice(p, 0.4, 0.5);
  t.check(hovered !== null && hoverAgrees(hovered.readout, hovered.hover), `the slice hover and the form's value at the hover agree (probe == slice): ${hovered?.readout ?? '-'} | ${hovered?.hover ?? '-'}`, hovered);
  // The start's rows are read with the terrain tap's ancestors open: the mute opens them, and they stay open after the
  // Undo the 'density json' step compares against this list.
  await showTerrainRow(p);
  const rows0 = await p.eval<string[]>(`[...document.querySelectorAll('.it-row')].map((r) => r.title + ' ' + r.textContent)`);
  t.check(rows0.length > 0, `${rows0.length} tree rows`);

  t.step('density node: the islands const root.b.x edited from -1e6 to -10, committed by a click on the root row (no Enter)');
  await p.click(`${ROW('root.b.x')} .it-node`);
  t.check(await p.eval<string>(`document.querySelector('.it-path').textContent`) === 'density.defs.root.b.x', 'the row selects root.b.x');
  t.check(await p.eval<string>(`document.querySelector(${JSON.stringify(FORM_V)}).value`) === '-1000000', 'the form shows v -1000000');
  let before = await p.hash();
  await p.typeInto(FORM_V, '-10');
  // The mousedown blurs the field, whose change commits (the tree's rows change); the click must still reach the row
  // (SP3d final review: the re-rendered rows swallowed it).
  await p.click(`${ROW('root')} .it-node`);
  const n1 = await p.changed(before, 'the islands edit');
  t.check(await p.eval<string>(`document.querySelector('.it-path').textContent`) === 'density.defs.root'
    && await p.eval<string | null>(`document.querySelector('.it-node[aria-current]')?.closest('.it-row')?.title ?? null`) === 'density.defs.root',
  `one click on the root row after the blur commit selects the root (the form: ${await p.eval<string>(`document.querySelector('.it-path').textContent`)})`);
  const tree1 = (patchOf(n1)['density'] as { defs?: { root?: { b?: { x?: { v?: unknown } } } } } | undefined)?.defs;
  t.check(tree1?.root?.b?.x?.v === -10 && Object.keys(patchOf(n1)).join() === 'density', 'the patch holds the edited density tree (islands -10)', patchOf(n1));
  await p.until(Page.fresh(128, `document.querySelector('.sv > .sv-body .sv-stats').textContent !== ${JSON.stringify(s0.stats)}`), 'the density slice after the edit');
  const s1 = await p.slice();
  const st1 = statsOf(s1);
  t.check(st0 !== null && st1 !== null && islandsFloorOk(st0, st1, -10), `the air is floored at -10, solidity unchanged: ${s1.stats.replace(/\n/g, ' · ')}`, s1.stats);

  t.step('density mute: the terrain tap muted from its row, the root selected and the field on selected');
  await p.click(`${ROW('root')} .it-node`);
  await p.choose(SV_FIELD, 'selected');
  await p.until(Page.fresh(128, `document.querySelector('.it-path').textContent === 'density.defs.root'`), 'a fresh slice of the selected root');
  const s1sel = await p.slice();
  t.check(s1sel.stats === s1.stats, `the selected root's slice is the density's: ${s1sel.stats.replace(/\n/g, ' · ')}`, s1sel.stats);
  await showTerrainRow(p);
  before = await p.hash();
  await p.click(`${ROW(TERRAIN_ROW)} .it-mute`);
  const n2 = await p.changed(before, 'the mute');
  const tree2 = (patchOf(n2)['density'] as { defs?: { root?: { a?: { a?: { a?: { x?: { a?: { mute?: unknown } } } } }; b?: { x?: { v?: unknown } } } } } | undefined)?.defs;
  t.check(tree2?.root?.a?.a?.a?.x?.a?.mute === 0 && tree2.root.b?.x?.v === -10, 'the patch mutes terrain to 0 (its parent is an add) and keeps islands -10', tree2);
  t.check(await p.eval<boolean>(`document.querySelector(${JSON.stringify(ROW(TERRAIN_ROW))}).classList.contains('it-muted')`), `the row reads muted: ${await p.eval<string>(`document.querySelector(${JSON.stringify(ROW(TERRAIN_ROW))}).textContent`)}`);
  const current = await p.eval<string | null>(`document.querySelector('.it-node[aria-current]')?.closest('.it-row')?.title ?? null`);
  t.check(current === 'density.defs.root' && await p.eval<string>(`document.querySelector('.it-path').textContent`) === 'density.defs.root',
    `the row's mute keeps the selection on the root (the current row: ${current ?? 'none'})`);
  await p.until(Page.fresh(128, `document.querySelector('.sv > .sv-body .sv-stats').textContent !== ${JSON.stringify(s1.stats)}`), 'the selected root\'s slice after the mute');
  const s2sel = await p.slice();
  await p.choose(SV_FIELD, 'density');
  await p.until(Page.fresh(128, `document.querySelector('.sv > .sv-body .sv-stats').textContent !== ${JSON.stringify(s1.stats)}`), 'the density slice after the mute');
  const s2 = await p.slice();
  t.check(s2.stats !== s1.stats && s2sel.stats === s2.stats, `the slice changed, and the selected root's equals the density's: ${s2.stats.replace(/\n/g, ' · ')}`, [s2sel.stats, s2.stats]);
  const href2 = await p.eval<string>('location.href');
  const hash2 = await p.hash();
  t.check(hash2.length - 1 <= 65536 && !(await p.eval<string[]>('__wiSmoke.notices()')).some((n) => n.includes('too large for the URL')),
    `the URL with the edited density tree: ${href2.length} characters (hash ${hash2.length - 1}), under the 64 KiB cap`);

  t.step('density json: a broken JSON in the editor, Escape, then the toolbar Undo twice');
  const printed = await p.eval<string>(`document.querySelector('${JE_TEXT}').value`);
  t.check(await p.eval<string>(`document.querySelector('.je-status').dataset.status`) === 'clean', 'the editor holds the current tree, clean');
  before = await p.hash();
  await p.click(JE_TEXT);
  await p.eval(`(document.querySelector('${JE_TEXT}').select(), true)`);
  await p.cdp.send('Input.insertText', { text: brokenIslandsJson(printed) });
  await p.until(`document.querySelector('.je-status').dataset.status === 'invalid'`, 'the editor\'s verdict', 5000);
  const issues = await p.eval<string[]>(`[...document.querySelectorAll('.je-issues .je-issue')].map((e) => e.textContent)`);
  t.check(issues.length === 1 && issueLineOk(issues[0]!, 'root.b.x', 'UNKNOWN_OP'), `the issue: ${issues.join(' | ')}`, issues);
  const s3 = await p.slice();
  t.check((await p.hash()) === before && await p.eval<boolean>('__wiSmoke.settled()') && freshSlice(s3.status, 128) && s3.stats === s2.stats,
    `the map stays drawn: the session, the URL and the slice are unchanged (${await p.eval<string>('__wiSmoke.status()')})`);
  await p.key('Escape', 'Escape', 27);
  t.check(await p.eval<boolean>(`document.querySelector('.je-status').dataset.status === 'clean' && document.querySelector('${JE_TEXT}').value === ${JSON.stringify(printed)}`), 'Escape reverts the buffer: clean');
  t.check(await p.eval<boolean>(DENSITY_SHOWN), 'the drawer stays on Density after Escape');
  await p.blur();
  for (const what of ['the mute', 'the islands edit']) {
    before = await p.hash();
    await p.click('.map-toolbar button[title^="Undo"]');
    await p.changed(before, `the toolbar Undo of ${what}`);
  }
  t.check(sameJson(await p.state(), startState), 'both edits are undone: the URL holds the page\'s start state', await p.state());
  const rows = await p.eval<string[]>(`[...document.querySelectorAll('.it-row')].map((r) => r.title + ' ' + r.textContent)`);
  t.check(sameJson(rows, rows0) && await p.eval<number>(`document.querySelectorAll('.it-row.it-muted').length`) === 0
    && await p.eval<string>(`document.querySelector(${JSON.stringify(`${ROW('root.b.x')} .it-summary`)}).textContent`) === 'const -1000000', 'the tree rows show the default (islands -1000000, nothing muted)');
  t.check(await p.eval<string>(`document.querySelector('.je-status').dataset.status`) === 'clean', 'the buffer is clean');
  await p.until(Page.fresh(128, `document.querySelector('.sv > .sv-body .sv-stats').textContent === ${JSON.stringify(s0.stats)}`), 'the default slice again');
  t.check(true, 'the slice is the first one again (same histogram)');

  t.step('density narrow: the tab 1,000 px wide (Slice/JSON sub-tabs), a row selected under Slice, then the JSON sub-tab');
  // The root selected first, in the grid: its text starts the buffer, so the editor is scrolled to the top.
  await p.click(`${ROW('root')} .it-node`);
  await p.until(`document.querySelector('${JE_TEXT}').scrollTop === 0`, 'the editor scrolled to the root', 5000);
  let narrow: number = VIEWPORT.width;
  for (let i = 0; i < 4; i++) {
    const drawer = await p.eval<number>(`Math.round(document.querySelector('.it').getBoundingClientRect().width)`);
    if (drawer === 1000) break;
    narrow = viewportForDrawer({ viewport: narrow, drawer }, 1000);
    await p.cdp.send('Emulation.setDeviceMetricsOverride', { width: narrow, height: VIEWPORT.height, deviceScaleFactor: 1, mobile: false });
    await sleep(500);
  }
  await p.until(`document.querySelector('.it').dataset.layout === 'tabs'`, 'the Slice/JSON sub-tabs at 1,000 px', 10000);
  t.check(await p.eval<boolean>(`document.querySelector('.it-json').hidden && !document.querySelector('.it-slice').hidden && document.querySelector('.it-subtabs button[aria-selected="true"]').textContent === 'Slice'`),
    `viewport ${narrow} px: the tab is ${await p.eval<number>(`Math.round(document.querySelector('.it').getBoundingClientRect().width)`)} px wide, the Slice sub-tab shown first`);
  await p.click(`${ROW('root.b.x')} .it-node`);
  await p.click('.it-subtabs button:nth-of-type(2)');
  await sleep(300);
  /** The highlighted node's text against the editor's view: its line's top in the text, the view's top and height. */
  const MARK_IN_VIEW = `(() => { const t = document.querySelector('${JE_TEXT}'); const pre = document.querySelector('.je-mirror'); const m = pre.querySelector('mark'); const tr = t.getBoundingClientRect(); const mr = m.getBoundingClientRect(); return { line: Math.round(mr.top - pre.getBoundingClientRect().top + pre.scrollTop), scroll: t.scrollTop, height: t.clientHeight, inView: m.textContent.length > 0 && mr.top >= tr.top - 1 && mr.top + 16 <= tr.bottom + 1 }; })()`;
  const mark1 = await p.eval<{ line: number; scroll: number; height: number; inView: boolean }>(MARK_IN_VIEW);
  t.check(!(await p.eval<boolean>(`document.querySelector('.it-json').hidden`)) && mark1.line > mark1.height && mark1.inView,
    `the JSON sub-tab shows root.b.x's highlighted text (its line at ${mark1.line} px, below the first view of ${mark1.height} px): scrolled to ${mark1.scroll} px`, mark1);
  await p.click('.it-subtabs button:nth-of-type(1)');
  await sleep(200);
  await p.click('.it-subtabs button:nth-of-type(2)');
  await sleep(300);
  const mark2 = await p.eval<{ line: number; scroll: number; height: number; inView: boolean }>(MARK_IN_VIEW);
  t.check(mark2.inView && mark2.scroll === mark1.scroll, `a Slice/JSON switch keeps the text's scroll (${mark2.scroll} px)`, mark2);
  await p.click('.it-subtabs button:nth-of-type(1)');
  await p.click(`${ROW('root')} .it-node`);
  // Under the 900 px container query the side panel stacks under the map (the SP6a user's check, finding 2): "Edit in
  // Density" scrolls the drawer into view, and the side panel's rows stay above the drawer, its tabs clickable.
  const shownTab = await p.eval<string>(`document.querySelector('.map-tabs [aria-selected="true"]').id`);
  await setViewport(p, MAP_NARROW_WIDTH, VIEWPORT.height);
  await p.until(`getComputedStyle(document.querySelector('.map')).gridTemplateColumns.trim().split(/\\s+/).length === 1`, `the stacked layout at ${MAP_NARROW_WIDTH} px`, 10000);
  await p.eval(`(document.getElementById('map-tab-parameters').click(), true)`);
  if (!(await p.eval<boolean>(revealParam(`document.querySelector(${JSON.stringify(DENSITY_LINK)})`)))) throw new Error(`no ${DENSITY_LINK}`);
  await p.click(DENSITY_LINK);
  await sleep(300);
  const edited = await panesApart(p);
  t.check(await p.eval<boolean>(DENSITY_SHOWN) && edited !== null && edited.apart && edited.tabHit && edited.drawerInView,
    `?map at ${MAP_NARROW_WIDTH} px: "Edit in Density" shows the drawer in the window, below the stacked side panel, whose selected tab is clickable`, edited);
  await p.eval(`(document.getElementById(${JSON.stringify(shownTab)}).click(), true)`);
  await p.cdp.send('Emulation.setDeviceMetricsOverride', { width: VIEWPORT.width, height: VIEWPORT.height, deviceScaleFactor: 1, mobile: false });
  await p.until(`document.querySelector('.it').dataset.layout === 'grid'`, 'the grid layout again', 10000);
  await p.until(Page.fresh(128), 'a fresh slice in the grid layout');

  t.step('density horizontal: the horizontal plane, a map click moves its centre, a cut line drawn with Density shown');
  await p.choose(SV_PLANE, 'horizontal');
  const sq0 = squareLabels(Math.floor(mv.x), Math.floor(mv.z), 2048);
  // The default tree's horizontal 128² slice at extent 2048 is refused by the work bound (SP6a §7.4): its 32² draft and the notice.
  await p.until(Page.draftRefused(`document.querySelector('.sv > .sv-body > .sv-ends > span').textContent === ${JSON.stringify(sq0.left)}`), 'the horizontal draft and its notice at the view centre');
  t.check(true, `the horizontal plane at 2048: ${(await p.slice()).status} · ${(await p.slice()).notice}`);
  t.check(sameJson(sliceLabels(await p.slice()), sq0), `the square of 2048 at the view's centre (${Math.floor(mv.x)}, ${Math.floor(mv.z)})`, sliceLabels(await p.slice()));
  const mapBox = await p.eval<{ x: number; y: number; width: number; height: number }>(`(() => { const c = document.querySelector('.map-canvas'); const r = c.getBoundingClientRect(); return { x: r.left, y: r.top, width: c.width, height: c.height }; })()`);
  const mid = [mapBox.x + mapBox.width / 2, mapBox.y + mapBox.height / 2] as const;
  const cross = async (sx: number, sy: number): Promise<number> => {
    const w = await p.eval<{ rgba: number[]; width: number; cx: number; cy: number }>(`__wiSmoke.mapPixels(${sx}, ${sy}, 7)`);
    return crossPixels(w.rgba, w.width, w.cx, w.cy);
  };
  const cross0 = await cross(mid[0], mid[1]);
  t.check(cross0 >= 4, `the square's centre cross is drawn at the view centre (${cross0} px; the cut line covers its horizontal arm)`);
  const click = [Math.round(mid[0] + 150), Math.round(mid[1] + 80)] as const;
  const centre = clickCentre(mv, mapBox, click[0], click[1], 2048);
  const sq1 = squareLabels(centre[0], centre[1], 2048);
  await p.clickAt(click[0], click[1]);
  await p.until(Page.draftRefused(`document.querySelector('.sv > .sv-body > .sv-ends > span').textContent === ${JSON.stringify(sq1.left)}`), 'the draft at the clicked centre');
  t.check(sameJson(sliceLabels(await p.slice()), sq1), `the click moves the centre to (${centre[0]}, ${centre[1]}) and a fresh draft arrives`, sliceLabels(await p.slice()));
  await sleep(300);
  const crossNew = await cross(click[0], click[1]);
  const crossOld = await cross(mid[0], mid[1]);
  t.check(crossNew >= 8 && crossOld < 3, `the square overlay follows: its centre cross at the click (${crossNew} px), none at the old centre (${crossOld} px)`);
  const lineBefore = await p.eval<string>(`document.querySelector('.cs-line').textContent`);
  await p.click('.map-cut');
  await p.clickAt(Math.round(mid[0] - 120), Math.round(mid[1] - 60));
  await p.clickAt(Math.round(mid[0] + 120), Math.round(mid[1] - 60));
  t.check(await p.eval<boolean>(DENSITY_SHOWN), 'a cut line drawn while Density is shown keeps Density shown (§3.7)');
  const lineAfter = await p.eval<string>(`document.querySelector('.cs-line').textContent`);
  t.check(lineAfter !== lineBefore && parseSegment(lineAfter) !== null, `the new line: ${lineAfter}`, lineAfter);
  t.check((await p.slice()).plane === 'horizontal', 'the plane stays horizontal');

  t.step('density drag: the biome-size slider dragged 5 → 6, held, then → 7, with Density shown');
  t.check(await p.eval<string>(`document.querySelector('.map-size').value`) === '5', 'the slider starts at 5');
  const sl = await p.center('.map-size');
  // The draft of the step before settles first, so a draw between the press and the release is the drag's.
  await p.until(Page.draftRefused(), 'the horizontal draft settled before the drag');
  before = await p.hash();
  await p.eval('__wiSmoke.recordDraws()');
  let x = sl.box.x + 8 + (4 / 9) * (sl.box.width - 16);
  await p.mouse('mouseMoved', x, sl.y);
  await p.mouse('mousePressed', x, sl.y);
  const pressedAt = await p.now();
  const moveTo = async (value: string): Promise<void> => {
    for (let i = 0; i < 200 && (await p.eval<string>(`document.querySelector('.map-size').value`)) !== value; i++) {
      x += 1;
      await p.mouse('mouseMoved', x, sl.y);
      await sleep(16);
    }
  };
  await moveTo('6');
  // Held at 6 long enough for a draft to arrive if one were asked for (the horizontal draft takes well under a second).
  await sleep(DRAG_HOLD_MS);
  await moveTo('7');
  const releasedAt = await p.now();
  await p.mouse('mouseReleased', x, sl.y);
  const s6 = await p.changed(before, 'the slider drag');
  const during = (await p.eval<Array<{ t: number; n: number }>>('__wiSmoke.draws()')).filter((d) => d.t > pressedAt && d.t < releasedAt);
  t.check(sameJson(patchOf(s6), { climate: { scaleMul: SIZE_7 } }), `the patch gains climate.scaleMul ${SIZE_7}`, s6.patch);
  // SP6a §7.4 (D13, ruling R13): a drag over a tree with the cave terms, as the default tree is, is held: nothing is
  // drawn until the release, which asks for the draft the drag ended on (`createCaveGestureHold`).
  t.check(during.length === 0, `the drag over the cave tree is held: ${during.filter((d) => d.n === 32).length} of 32², ${during.filter((d) => d.n === 128).length} of 128² drawn during it (held ${DRAG_HOLD_MS} ms at 6)`, during);
  const draftAt = await p.untilAt(`__wiSmoke.draws().some((d) => d.n === 32 && d.t > ${releasedAt})`, 'a draft drawn after the release', 15000);
  // Self-checking (ruling R16 (a)): the hold at 6 shows the drag held only if a draft, once asked, lands within it.
  t.check(draftAt - releasedAt < DRAG_HOLD_MS, `the release asks for the draft it ended on: drawn ${Math.round(draftAt - releasedAt)} ms after the release, within the ${DRAG_HOLD_MS} ms hold`, draftAt - releasedAt);
  await p.until(Page.draftRefused(), 'a fresh horizontal draft after the drag');

  t.step('density times: the URL length and the browser wall times of the 128² slices');
  const workers = /workers (\d+)/.exec(await p.eval<string>('__wiSmoke.world()'))?.[1] ?? '?';
  await p.click(`${ROW('root.b.x')} .it-node`);
  /**
   * What the default tree's slice ends at: the fresh 128² slice (the draft first) on a vertical plane; on the horizontal
   * one at 2048 and 8192, the fresh 32² draft with the 128² slice's refusal notice (SP6a §7.4, rulings R7 (d), R9 (4)).
   */
  const settledOn = (plane: 'vertical' | 'horizontal', extra = 'true'): string => (plane === 'vertical' ? Page.fresh(128, extra) : Page.draftRefused(extra));
  /** The time from a control change to the plane's settled slice, in the page's clock. */
  const timeChange = async (plane: 'vertical' | 'horizontal', selector: string, value: string, extra: string): Promise<number> => {
    const t0 = await p.eval<number>(`(() => { const t0 = performance.now(); __wiSmoke.choose(${JSON.stringify(selector)}, ${JSON.stringify(value)}); return t0; })()`);
    return (await p.untilAt(settledOn(plane, extra), `the settled ${plane} slice after ${selector} = ${value}`)) - t0;
  };
  /** The time from a typed islands value (Enter) to the plane's settled slice of the new session epoch. */
  const timeEdit = async (plane: 'vertical' | 'horizontal', v: string): Promise<number> => {
    await p.typeInto(FORM_V, v);
    const t0 = await p.now();
    await p.enter();
    await p.until(`!(${settledOn(plane)})`, 'the slice going stale after the edit', 5000);
    return (await p.untilAt(settledOn(plane), `the settled ${plane} slice after islands ${v}`)) - t0;
  };
  // The vertical slice on the mountain line again (the line of the bench's slice.vertical128), drawn with Density shown.
  await drawMountainLine(p);
  const mountain = await p.eval<string>(`document.querySelector('.cs-line').textContent`);
  t.check(await p.eval<boolean>(DENSITY_SHOWN) && mountain.startsWith(`A (${a[0]}, ${a[1]}) → B (${b[0]}, ${b[1]})`), `the mountain line again: ${mountain}`, mountain);
  const vSwitch = await timeChange('vertical', SV_PLANE, 'vertical', `document.querySelector('.sv > .sv-body > .sv-ends > span').textContent === ${JSON.stringify(`A (${a[0]}, ${a[1]})`)}`);
  const vEdits: number[] = [];
  for (const v of ['-999999', '-1000000', '-999999']) vEdits.push(await timeEdit('vertical', v));
  await p.choose(SV_PLANE, 'horizontal');
  await p.until(settledOn('horizontal'), 'the horizontal draft and its notice');
  const sq8 = squareLabels(centre[0], centre[1], 8192);
  const hSwitch = await timeChange('horizontal', SV_EXTENT, '8192', `document.querySelector('.sv > .sv-body > .sv-ends > span').textContent === ${JSON.stringify(sq8.left)}`);
  const hEdits: number[] = [];
  for (const v of ['-1000000', '-999999', '-1000000']) hEdits.push(await timeEdit('horizontal', v));
  t.check(true, `browser wall times with ${workers} workers, frame-polled: vertical along ${mountain}, change → fresh 128² (32² draft first): plane switch ${Math.round(vSwitch)} ms, after an edit ${timesText(vEdits)}; horizontal extent 8192 at (${centre[0]}, ${centre[1]}), change → the 32² draft and the 128² refusal notice (the default's 128² samples there share no corner): extent switch ${Math.round(hSwitch)} ms, after an edit ${timesText(hEdits)}`);
  // The page writes the URL 200 ms after the last change.
  await sleep(600);
  const href7 = await p.eval<string>('location.href');
  const hash7 = await p.hash();
  t.check(hash7.length - 1 <= 65536, `the URL at the end: ${href7.length} characters (hash ${hash7.length - 1}): ${canonicalJson(await p.state())}`);
}

/**
 * On the open Voxels slice: the pointer on the top solid voxel of sample RULE_SAMPLE, read from the slice image (not a
 * fixed height); the readout at once (`first`: SP3a's format, that voxel's y, not air) and, after waiting for
 * ` · rule root…`, with its rule id (`ruled`: a top voxel's rule is in the sky-open branch, `root.rules[1].then.…`).
 * Null when the sample column is all air.
 */
async function hoverTopRule(p: Page): Promise<{ readonly row: number; readonly first: string; readonly firstOk: boolean; readonly ruled: string; readonly ruledOk: boolean } | null> {
  const column = await p.eval<number[]>(`Array.from(document.querySelector('.cs-voxels').getContext('2d').getImageData(${RULE_SAMPLE}, 0, 1, 384).data)`);
  const row = groundTopRow(column);
  if (row === null) return null;
  await p.mouse('mouseMoved', ...sliceCellPoint((await p.center('.cs-voxels')).box, RULE_SAMPLE, row));
  const first = await p.eval<string>(`document.querySelector('.cs-readout').textContent`);
  const top = new RegExp(`^\\(-?\\d+, ${319 - row}, -?\\d+\\) · (?!air )`);
  await p.until(`/ · rule root\\S*$/.test(document.querySelector('.cs-readout').textContent)`, 'the hover rule id', 10000);
  const ruled = await p.eval<string>(`document.querySelector('.cs-readout').textContent`);
  const id = voxelRuleId(ruled);
  return {
    row, first, firstOk: voxelReadoutOk(first) && top.test(first),
    ruled, ruledOk: voxelReadoutOk(ruled) && top.test(ruled) && id !== null && id.startsWith('root.rules[1].then.'),
  };
}

/** Arms the cut tool and clicks a line's ends on a map showing its view (by default the mountain line). */
async function drawMountainLine(p: Page, line: SmokeLine = MOUNTAIN_LINE): Promise<void> {
  const { view: mv, a, b } = line;
  await p.click('.map-cut');
  const mc = await p.center('.map-canvas');
  const at = (x: number, z: number): [number, number] => [mc.x + (x - mv.x) / mv.bpp, mc.y + (z - mv.z) / mv.bpp];
  await p.clickAt(...at(a[0], a[1]));
  await p.clickAt(...at(b[0], b[1]));
}

/**
 * Opens the Voxels mode on the mountain line (SP3b spec §7, §11): a new page at MOUNTAIN_LINE's view, the cut line
 * clicked at its ends, Voxels selected, a fresh slice. Throws when the line drawn is not the mountain line; returns the
 * line text and the slice summary.
 */
function openMountainVoxels(p: Page): Promise<{ readonly text: string; readonly summary: string }> {
  return openLineVoxels(p, { ...START, view: MOUNTAIN_LINE.view }, MOUNTAIN_LINE, 'the mountain line');
}

/** As `openMountainVoxels`, for the page opened with `state` (its view is `line`'s) and the line `line`, named `name`. */
async function openLineVoxels(p: Page, state: MapUrlState, line: SmokeLine, name: string): Promise<{ readonly text: string; readonly summary: string }> {
  await p.goto(`${p.base}?map#${mapHash(state)}`, MAP_READY);
  await p.click('#map-tab-world');
  await drawMountainLine(p, line);
  const { a, b } = line;
  await p.until(`document.querySelector('.cs').dataset.state === 'fresh'`, `a fresh cross-section of ${name}`);
  const text = await p.eval<string>(`document.querySelector('.cs-line').textContent`);
  const seg = parseSegment(text);
  if (seg === null || Math.max(Math.abs(seg.ax - a[0]), Math.abs(seg.az - a[1]), Math.abs(seg.bx - b[0]), Math.abs(seg.bz - b[1])) > 1) {
    throw new Error(`${name} is ${text}, expected A (${a[0]}, ${a[1]}) → B (${b[0]}, ${b[1]})`);
  }
  await p.click('.cs-mode[data-mode="voxels"]');
  await p.until(`document.querySelector('.cs').dataset.mode === 'voxels' && document.querySelector('.cs').dataset.state === 'fresh'`, `a fresh voxel slice of ${name}`);
  return { text, summary: await p.eval<string>(`document.querySelector('.cs-summary').textContent`) };
}

/** The Voxels slice image (512 × 384 RGBA, row-major) as the page draws it. */
function voxelImage(p: Page): Promise<number[]> {
  return p.eval<number[]>(`Array.from(document.querySelector('.cs-voxels').getContext('2d').getImageData(0, 0, 512, 384).data)`);
}

/** The sample nearest the line's middle whose column holds an island over ground (`islandOverGround`), or null. */
function islandSample(image: ArrayLike<number>): { readonly i: number; readonly islandTop: number; readonly islandBottom: number; readonly groundRow: number } | null {
  const order = [...Array(512).keys()].sort((x, y) => Math.abs(x - 256) - Math.abs(y - 256) || x - y);
  for (const i of order) {
    const hit = islandOverGround(sliceColumn(image, i));
    if (hit !== null) return { i, ...hit };
  }
  return null;
}

/** The sample whose ground top is highest (the first such from A), with its row, or null on an all-air slice. */
function highestSample(image: ArrayLike<number>): { readonly i: number; readonly row: number } | null {
  let best: { i: number; row: number } | null = null;
  for (let i = 0; i < 512; i++) {
    const row = groundTopRow(sliceColumn(image, i));
    if (row !== null && (best === null || row < best.row)) best = { i, row };
  }
  return best;
}

/** The pointer on the cell (sample i, image row `row`) of the Voxels slice; resolves with the readout once it names a rule (or after 10 s). */
async function hoverVoxel(p: Page, i: number, row: number): Promise<string> {
  await p.mouse('mouseMoved', ...sliceCellPoint((await p.center('.cs-voxels')).box, i, row));
  await p.until(`/ · rule (?:root\\S*|none)$/.test(document.querySelector('.cs-readout').textContent)`, 'the hover rule id', 10000).catch(() => undefined);
  return p.eval<string>(`document.querySelector('.cs-readout').textContent`);
}

/** The map canvas's pixels in the PRESET_MAP.px² square centred on the canvas centre (the view centre), RGBA row-major. */
async function presetMapPixels(p: Page): Promise<{ readonly rgba: number[]; readonly clip: Box }> {
  const mc = await p.center('.map-canvas');
  const half = PRESET_MAP.px / 2;
  const w = await p.eval<{ rgba: number[]; width: number; cx: number; cy: number }>(`__wiSmoke.mapPixels(${mc.x}, ${mc.y}, ${half})`);
  // mapPixels reads the (2·half + 1)² window around the centre; keep its first PRESET_MAP.px rows and columns.
  const rgba: number[] = [];
  for (let y = 0; y < PRESET_MAP.px; y++) rgba.push(...w.rgba.slice(4 * y * w.width, 4 * (y * w.width + PRESET_MAP.px)));
  return { rgba, clip: { x: Math.round(mc.x) - half, y: Math.round(mc.y) - half, width: PRESET_MAP.px, height: PRESET_MAP.px } };
}

/**
 * Opens `preset` on its window centre at PRESET_MAP's scale on `layer`, settled, and waits until the map square reads
 * the same twice 500 ms apart (the fine tiles replace the upscaled previews after the first preview lands); resolves
 * with that square.
 */
async function openPresetMap(p: Page, preset: SmokePreset, layer: string): Promise<{ readonly rgba: number[]; readonly clip: Box }> {
  const [x, z] = presetCentre(preset);
  await p.goto(`${p.base}?map#${mapHash(presetState(preset, { x, z, bpp: PRESET_MAP.bpp, layer }))}`, MAP_READY);
  let last = await presetMapPixels(p);
  for (let i = 0; i < 30; i++) {
    await sleep(500);
    await p.until('__wiSmoke.settled()', `the ${layer} map of ${preset}`);
    const now = await presetMapPixels(p);
    if (sameJson(now.rgba, last.rgba)) return now;
    last = now;
  }
  throw new Error(`the ${layer} map of ${preset} kept changing for 15 s`);
}

/**
 * The `preset profiles` step (SP3e spec §8): each draft preset opened by URL with its profile on its line — the select
 * shows it among the ready profiles, the World tab and the URL name it, the Voxels summary holds what the preset
 * promises (`presetSummaryOk`), and no page error; floating_islands' line holds an island over ground whose top voxel
 * takes a surface rule (D21 (b)) and its `islandMask` layer draws ≥ 2 colours; archipelago's `biome` layer around its
 * window holds ocean and land.
 */
async function runPresetProfiles(t: Smoke): Promise<void> {
  const p = t.page;
  t.step('preset profiles: each draft preset opened by URL on its window line, its map layer around the window');
  for (const preset of SMOKE_PRESETS) {
    const errors0 = t.errors.length;
    const line = presetLine(preset);
    const state = presetState(preset, line.view);
    const { text, summary } = await openLineVoxels(p, state, line, `${preset}'s line`);
    const select = await p.eval<{ value: string; options: string[] }>(`(() => { const s = document.querySelector('.map-toolbar select[title="Profile"]'); return { value: s.value, options: [...s.options].filter((o) => !o.disabled).map((o) => o.value) }; })()`);
    t.check(select.value === preset && sameJson(select.options, READY_PROFILES), `${preset}: the profile select shows it among ${select.options.join(', ')}`, select);
    const url = await p.state();
    t.check(url !== null && url.profile === preset && sameJson(url.patch, {}), `${preset}: the URL holds the profile, nothing modified`, url);
    t.check((await p.eval<string>('__wiSmoke.world()')).includes(`profile ${preset}\n`), `${preset}: the World tab shows the profile`);
    t.check(presetSummaryOk(preset, summary), `${preset} on ${text}: ${summary}`, summary);
    if (preset === 'floating_islands') {
      const island = islandSample(await voxelImage(p));
      t.check(island !== null, `an island over ground on the line: ${island === null ? 'none' : `sample ${island.i}, island y ${island.islandBottom}-${island.islandTop}, ground top y ${319 - island.groundRow}`}`);
      if (island !== null) {
        const read = await hoverVoxel(p, island.i, island.groundRow);
        const id = voxelRuleId(read);
        t.check(voxelReadoutOk(read) && read.includes(`, ${319 - island.groundRow}, `) && id !== null, `the ground under the island takes a surface rule (D21 (b)): ${read}`, read);
        await p.mouse('mouseMoved', 5, 5);
      }
      // Each colour must cover >= 1 % of the square: the spawn marker ring (32 px, #ff3b30) is an overlay, not mask data.
      const minPx = Math.ceil(0.01 * PRESET_MAP.px * PRESET_MAP.px);
      const n = distinctColours((await openPresetMap(p, preset, 'islandMask')).rgba, minPx);
      t.check(n >= 2, `floating_islands' islandMask layer around the window (4096² blocks, 16 blocks/px) draws ${n} colours (≥ ${minPx} px = 1 % each)`, n);
    } else if (preset === 'archipelago') {
      const counts = biomePixels((await openPresetMap(p, preset, 'biome')).rgba);
      t.check(oceanAndLandOk(counts), `archipelago's biome layer around the window (4096² blocks): ocean ${counts.ocean}, land ${counts.land}, other ${counts.other} px`, counts);
    }
    t.check(t.errors.length === errors0, `${preset}: no page error`, t.errors.slice(errors0));
  }
}

// ---------------------------------------------------------------- the 3D world (SP4a spec §9.6)

/** The longest wait for a world load at RD 4 under SwiftShader, ms (the page's own watchdog fails a stall after 30 s). */
const WORLD_MS = 240000;
/** The page expression "the world page settled": revealed, or the failure panel or the error screen showing. */
const WORLD_SETTLED = `window.__wiWorld?.revealed === true || (document.getElementById('loading-fail')?.hidden === false) || document.getElementById('error-screen') !== null`;
/** The worlds menu's start screen as it reads (`START_BUTTONS`' ids, each shown or not), its notice row, and whether anything loads. */
const START_READ = `(() => {
  const read = (id) => {
    const e = document.getElementById(id);
    return e === null ? null : { id, text: e.textContent, href: e.tagName === 'A' ? e.getAttribute('href') : null, shown: e.offsetParent !== null };
  };
  return {
    buttons: ${JSON.stringify(START_BUTTONS.map((b) => b.id))}.map(read),
    notice: document.getElementById('start-notice')?.textContent ?? null,
    loading: document.getElementById('loading-screen') !== null, canvas: document.querySelector('canvas') !== null,
  };
})()`;
interface StartRead {
  readonly buttons: ReadonlyArray<{ readonly id: string; readonly text: string; readonly href: string | null; readonly shown: boolean } | null>;
  readonly notice: string | null;
  readonly loading: boolean;
  readonly canvas: boolean;
}

/** Whether the start screen reads as `START_BUTTONS`, each shown. */
const startOk = (r: StartRead): boolean =>
  r.buttons.length === START_BUTTONS.length && START_BUTTONS.every((b, i) => {
    const got = r.buttons[i];
    return got !== null && got !== undefined && got.id === b.id && got.text === b.text && got.href === b.href && got.shown;
  });

/** The world canvas's `data-renderer` values (one canvas expected), read in the page. */
const DRAWN_BY = `[...document.querySelectorAll('canvas[data-renderer]')].map((c) => c.dataset.renderer)`;

/** Whether the page's browser has `WEBGL_multi_draw` on a WebGL2 context, as the page's capability probe asks. */
const MULTI_DRAW = `(() => { const g = document.createElement('canvas').getContext('webgl2'); const ok = g !== null && g.getExtension('WEBGL_multi_draw') !== null; g?.getExtension('WEBGL_lose_context')?.loseContext(); return ok; })()`;

/** The world HUD's rows, one per line (`parseHud`); '' without a HUD. */
const HUD_TEXT = `[...document.querySelectorAll('.world-hud > div')].map((d) => d.textContent).join('\\n')`;

/** Checks that the one world canvas names `expected` in `data-renderer` (SP4b spec §8.6). */
async function checkDrawnBy(t: Smoke, what: string, expected: 'batch' | 'mesh'): Promise<void> {
  const drawn = await t.page.eval<string[]>(DRAWN_BY);
  t.check(drawn.length === 1 && drawn[0] === expected, `${what}: the canvas's data-renderer is ${expected}`, drawn);
}

/** Waits for the world page to settle; true when it revealed, else a failed check names the cause. */
async function worldRevealed(t: Smoke, what: string): Promise<boolean> {
  const p = t.page;
  try {
    const ms = await p.until(WORLD_SETTLED, `${what} settled`, WORLD_MS);
    const revealed = await p.eval<boolean>('window.__wiWorld?.revealed === true');
    const cause = revealed ? '' : await p.eval<string>(`document.getElementById('loading-cause')?.textContent ?? document.getElementById('error-screen')?.textContent ?? ''`);
    t.check(revealed, `${what}: revealed after ${(ms / 1000).toFixed(1)} s`, cause);
    return revealed;
  } catch (e) {
    t.check(false, `${what}: revealed within ${WORLD_MS / 1000} s`, e instanceof Error ? e.message : String(e));
    return false;
  }
}

/** The sound's counts as `__wiTest.sound()` gives them (`SoundCounts` of `src/sound/engine.ts`). */
export interface SoundRead { readonly voices: number; readonly beds: number; readonly sources: number; readonly contexts: number; readonly workers: number; readonly played: number }

/** Whether the sound has ended: every count but `played` is 0 (SP8c1 spec §7.2). */
export function soundEnded(c: SoundRead): boolean {
  return [c.voices, c.beds, c.sources, c.contexts, c.workers].every((n) => n === 0);
}

/** The line for the player when the sound fails: `SOUND_NOTICE` of `src/ui/world/worldSound.ts` (a unit test keeps them equal). */
export const SMOKE_SOUND_NOTICE = 'The sound stopped working; the world goes on';
/** How long after the click the first bed may take, and a placed block's first sound after that (ms). */
export const SOUND_BEDS_MS = 30_000;
export const SOUND_EDIT_MS = 60_000;

/**
 * A page script for a load that fails with the sound already there: once its context is, the first task worker gets an
 * `error` event, as if it had died. `__wiSoundAtFailure` keeps the counts of that moment.
 */
export const FAIL_LOAD_SCRIPT = `(() => {
  const Real = window.Worker;
  let first = true;
  window.Worker = class extends Real {
    constructor(url, options) {
      super(url, options);
      if (!first || !String(url).includes('task.worker')) return;
      first = false;
      const wait = () => {
        const counts = window.__wiTest?.sound();
        if (counts?.contexts !== 1) { requestAnimationFrame(wait); return; }
        window.__wiSoundAtFailure = counts;
        this.dispatchEvent(new ErrorEvent('error', { message: 'a task worker killed by the smoke' }));
      };
      wait();
    }
  };
})()`;

/**
 * Stores how often the ambience sounds (SP8c1 spec §5.6), null for what a page finds with nothing stored, on the current
 * page's origin, for the next page; gives what was stored. A check that waits for a bed stores 'always': the turns of
 * the default would let it meet a silence.
 */
async function storeTurns(p: Page, often: string | null): Promise<string | null> {
  return p.eval<string | null>(`(() => { const k = ${JSON.stringify(SETTINGS_KEY)}; let s = {}; try { s = JSON.parse(localStorage.getItem(k) ?? '{}'); } catch { s = {}; } const was = s.ambienceTurns ?? null; ${often === null ? 'delete s.ambienceTurns;' : `s.ambienceTurns = ${JSON.stringify(often)};`} localStorage.setItem(k, JSON.stringify(s)); return was; })()`);
}

/** The `world-sound` step: the sound in a live world, its ends, and a throw in it (SP8c1 spec §7.2, §7.4). */
async function runWorldSound(t: Smoke): Promise<void> {
  const p = t.page;
  const url = `${p.base}${cavePageQuery(reviewPose('worm'))}`; // a plain cave, whose place does not hang on the spawn's biome
  const counts = (): Promise<SoundRead> => p.eval<SoundRead>('__wiTest.sound()');
  const ended = async (what: string): Promise<void> => {
    await sleep(500); // what would start again after the end has started by then
    const c = await counts();
    t.check(soundEnded(c), `${what}: every count of the sound but \`played\` is 0`, c);
  };
  /** A fresh world with a bed sounding after a click. */
  const sounding = async (what: string): Promise<boolean> => {
    await p.goto(url, `window.__wiWorld !== undefined`);
    if (!(await worldRevealed(t, what))) return false;
    await p.until('window.__wiWorld.frames >= 3', `three frames after the reveal (${what})`, 30_000);
    await p.clickAt(VIEWPORT.width / 2, VIEWPORT.height / 2);
    const ms = await p.until('__wiTest.sound().beds > 0', `a bed after the click (${what})`, SOUND_BEDS_MS).catch(() => null);
    const c = await counts();
    t.check(ms !== null && c.contexts === 1 && c.workers === 1, `${what}: after a click one context, one worker and, within ${SOUND_BEDS_MS / 1000} s, a bed (${ms === null ? 'none' : `${(ms / 1000).toFixed(1)} s`})`, c);
    return ms !== null;
  };

  t.step('world-sound: a click and the beds, an edit that sounds; the counts after a fatal, a lost context and a failed load; a throw in the sound');
  const errors0 = t.errors.length;

  const turns = await storeTurns(p, 'always');
  try {
    if (await sounding('the fatal')) {
      await p.eval('(__wiTest.forceFatal(), true)');
      await p.until(`document.getElementById('world-failed') !== null`, 'the failure panel', 5000);
      await ended('after a forced fatal');
    }

    if (await sounding('the lost context')) {
      await p.eval(`(document.querySelector('canvas[data-renderer]').getContext('webgl2').getExtension('WEBGL_lose_context').loseContext(), true)`);
      await p.until(`document.getElementById('world-context-lost') !== null`, 'the lost context\'s notice', 5000);
      await ended('after a lost WebGL context');
    }

    if (await sounding('the throw')) {
      // A block put and taken where the eye is, in the air, until one sounds: the blocks are made after the place.
      const placed = await p.eval<SoundRead>(`(async () => {
        const at = __wiTest.pose(), x = Math.floor(at.x), y = Math.floor(at.y), z = Math.floor(at.z), until = performance.now() + ${SOUND_EDIT_MS};
        window.__wiSoundEdit = async () => {
          await __wiTest.edit(x, y, z, ${SMOKE_STATE.stone}, 0);
          await __wiTest.edit(x, y, z, ${SMOKE_STATE.air}, 0);
        };
        while (__wiTest.sound().played === 0 && performance.now() < until) await __wiSoundEdit();
        return __wiTest.sound();
      })()`);
      t.check(placed.played > 0, 'the throw: a placed block sounds', placed);
      const errors1 = t.errors.length;
      const frames = await p.eval<number>(`(async () => {
        AudioContext.prototype.createGain = () => { throw new Error('planted by the smoke'); };
        await __wiSoundEdit();
        return window.__wiWorld.frames;
      })()`);
      const seen = await p.until(`document.getElementById('world-notices').textContent.includes(${JSON.stringify(SMOKE_SOUND_NOTICE)})`, 'the sound\'s notice', 10_000).then(() => true, () => false);
      t.check(seen, `the throw: an edit with \`createGain\` broken brings "${SMOKE_SOUND_NOTICE}"`, await p.eval<string>(`document.getElementById('world-notices').textContent`));
      await ended('after the throw');
      const on = await p.until(`window.__wiWorld.frames >= ${frames + 30}`, 'thirty more frames', 30_000).then(() => true, () => false);
      t.check(on, 'the throw: the world\'s frames go on', { frames, now: await p.eval<number>('window.__wiWorld.frames') });
      const told = t.expected(errors1, 'planted by the smoke');
      t.check(told === 1, `the throw: the console tells it once`, told);
    }

    const script = await p.cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: FAIL_LOAD_SCRIPT });
    try {
      await p.goto(url, `window.__wiWorld !== undefined`);
      await p.until(WORLD_SETTLED, 'the failed load settled', WORLD_MS);
      const failed = await p.eval<{ shown: boolean; before: SoundRead | null }>(`({ shown: document.getElementById('loading-fail')?.hidden === false, before: window.__wiSoundAtFailure ?? null })`);
      t.check(failed.shown && failed.before?.contexts === 1, 'a load that fails once the sound is there shows its panel', failed);
      await ended('after a failed load');
      const died = t.expected(errors0, 'a task worker killed by the smoke');
      t.check(died === 1, 'the failed load: the console tells the worker\'s death once', died);
    } finally {
      await p.cdp.send('Page.removeScriptToEvaluateOnNewDocument', { identifier: script['identifier'] });
    }
  } finally {
    await storeTurns(p, turns).catch(() => undefined);
  }
  t.check(t.errors.length === errors0, 'world-sound: no other page error', t.errors.slice(errors0));
}

async function runWorld(t: Smoke): Promise<void> {
  const p = t.page;

  t.step('start: bare / shows the worlds menu (New world, Load world, Settings, Map, Selftest) with nothing loading; a # hash changes nothing');
  let errors0 = t.errors.length;
  await p.goto(p.base, `document.getElementById('start-new') !== null`);
  // The backdrop fetches the panorama manifest; let it land before the console is read.
  await sleep(1000);
  const bare = await p.eval<StartRead>(START_READ);
  t.check(startOk(bare), `bare /: ${START_BUTTONS.map((b) => `#${b.id} "${b.text}"${b.href === null ? '' : ` (${b.href})`}`).join(', ')}`, bare);
  t.check(!bare.loading && !bare.canvas, 'nothing loads while the start screen shows (no loading screen, no canvas)', bare);
  t.check(bare.notice === '', 'no notice on a bare /', bare.notice);
  t.check(t.errors.length === errors0, 'bare /: no page error', t.errors.slice(errors0));
  t.save('start.png', (await p.capture()).png);

  await p.goto(`${p.base}${START_SEED_7_HASH}`, `document.getElementById('start-new') !== null`);
  await sleep(500);
  const seven = await p.eval<StartRead>(START_READ);
  t.check(sameJson(seven, bare), '/#<seed 7>: the same start screen, nothing loading (a # hash changes nothing)', { bare, seven });
  t.check(t.errors.length === errors0, '/#<seed 7>: no page error', t.errors.slice(errors0));

  t.step(`world: /?rd=${WORLD_RD} (no start screen) to the reveal, a clean console, world.png`);
  errors0 = t.errors.length;
  await p.goto(`${p.base}?rd=${WORLD_RD}`, `window.__wiWorld !== undefined`);
  t.check(await p.eval<boolean>(`document.getElementById('start-screen') === null && (document.getElementById('loading-screen') !== null || window.__wiWorld.revealed)`), `/?rd=${WORLD_RD}: the loading screen, no start screen`);
  if (await worldRevealed(t, `/?rd=${WORLD_RD}`)) {
    await checkDrawnBy(t, `/?rd=${WORLD_RD}`, expectedRenderer(null, await p.eval<boolean>(MULTI_DRAW)));
    // Past the 300 ms fade of the overlay.
    await p.until('window.__wiWorld.frames >= 3', 'three frames after the reveal', 30000);
    await sleep(500);
    t.save('world.png', (await p.capture()).png);
  }
  t.check(t.errors.length === errors0, `/?rd=${WORLD_RD}: no page error`, t.errors.slice(errors0));

  await runWorldSound(t);

  t.step('world-mesh: RegionMesh and RegionBatch at the same views (the spawn, the ocean) in the capture mode (08:00, no HUD), read back after the reveal, three frames and the end of the falls\' reveals');
  for (const { name, view, file } of PARITY_VIEWS) {
    const shots: Partial<Record<'mesh' | 'batch', { readonly png: Buffer; readonly width: number; readonly height: number; readonly rgba: Uint8Array }>> = {};
    for (const renderer of ['mesh', 'batch'] as const) {
      errors0 = t.errors.length;
      // The test hook for the reveal wait (SP7b): the capture mode draws the same with it.
      const url = `${p.base}${worldMeshQuery(renderer, view)}&wiTest=1`;
      await p.goto(url, `window.__wiWorld !== undefined`);
      if (!(await worldRevealed(t, `${name}, renderer=${renderer}`))) continue;
      await p.until('window.__wiWorld.frames >= 3', `three frames after the ${name} ${renderer} reveal`, 30000);
      // The falls the world opens with reveal first (SP7b spec §4.5): the shot is taken once every reveal has ended.
      await p.until(REVEALS_IDLE, `the ${name} ${renderer} reveals ended`, REVEALS_IDLE_MS);
      await checkDrawnBy(t, `${name}, renderer=${renderer}`, renderer);
      const bare3d = await p.eval<boolean>(`document.querySelector('.world-hud') === null && document.getElementById('loading-screen') === null && document.getElementById('world-click-hint') === null`);
      t.check(bare3d, `${name}, renderer=${renderer}: no HUD, no overlay, no "Click to fly"`);
      const shot = await p.capture();
      shots[renderer] = shot;
      // Not blank: the lit, fogged terrain and the sky draw many distinct colours (a cleared canvas draws one).
      const colours = distinctColours(shot.rgba, 1);
      t.check(colours >= 256, `${name}, renderer=${renderer}: the view is drawn (${colours} distinct colours)`, colours);
      t.check(t.errors.length === errors0, `${name}, renderer=${renderer}: no page error`, t.errors.slice(errors0));
    }
    const mesh = shots.mesh;
    const batch = shots.batch;
    if (mesh !== undefined && batch !== undefined) {
      const share = pixelDiffShare(mesh.rgba, batch.rgba, PARITY_TOL);
      t.check(share <= PARITY_MAX_SHARE, `parity (${name}): ${(share * 100).toFixed(3)} % of ${mesh.width} × ${mesh.height} pixels differ by more than ${PARITY_TOL}/255 (≤ ${PARITY_MAX_SHARE * 100} %)`, share);
      t.save(file, mesh.png);
    } else {
      t.check(false, `parity (${name}): both renderers revealed`);
    }
  }

  t.step(`stream: /?rd=${WORLD_RD} forced to batch, then mesh: W held ${STREAM_HOLD_MS / 1000} s with real key input (the camera moves, columns reveal), then RD ${STREAM_RD} live in the Settings screen (G; no reload)`);
  for (const { renderer, file } of STREAM_RUNS) {
    const what = `stream, renderer=${renderer}`;
    errors0 = t.errors.length;
    await p.goto(`${p.base}${streamQuery(renderer)}`, `window.__wiWorld !== undefined`);
    if (!(await worldRevealed(t, what))) continue;
    await checkDrawnBy(t, what, renderer);
    await p.until('window.__wiWorld.frames >= 3', `three frames after the ${what} reveal`, 30000);
    const token = `stream-${renderer}-${Date.now()}`;
    await p.eval(`(window.__wiStreamToken = ${JSON.stringify(token)}, true)`);
    const hud = async (): Promise<HudRead | null> => parseHud(await p.eval<string>(HUD_TEXT));
    const start = await hud();
    if (start === null) {
      t.check(false, `${what}: the HUD shows revealed, RD and the position`, await p.eval<string>(HUD_TEXT));
      continue;
    }
    // A click on the canvas (the hint lets it through) asks for the pointer, then W is held with real key input.
    await p.clickAt(VIEWPORT.width / 2, VIEWPORT.height / 2);
    await sleep(300);
    const w = { key: 'w', code: 'KeyW', windowsVirtualKeyCode: 87, nativeVirtualKeyCode: 87 };
    await p.cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', ...w, text: 'w', unmodifiedText: 'w' });
    await sleep(STREAM_HOLD_MS);
    await p.cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', ...w });
    // The HUD refreshes every 250 ms: one reading after the hold gives the position (the camera stopped with W). The
    // reveals W triggered may land later on a slow machine, so the revealed count is polled (final review GOV-9).
    await sleep(600);
    const moved = await hud();
    const dist = moved === null ? 0 : hudMoved(start, moved);
    t.check(dist > STREAM_MIN_MOVE, `${what}: W for ${STREAM_HOLD_MS / 1000} s moved the camera ${dist.toFixed(1)} blocks (> ${STREAM_MIN_MOVE})`, { start, moved });
    const grown = await hudOnce(hud, (h) => h.revealed > start.revealed, STREAM_REVEAL_MS);
    t.check(grown !== null, `${what}: the HUD's revealed grew within ${STREAM_REVEAL_MS / 1000} s of releasing W (${start.revealed} → ${grown?.revealed ?? '?'})`, { start, moved, grown });
    t.check(t.errors.length === errors0, `${what}: no page error while flying`, t.errors.slice(errors0));

    // The Settings screen (G; SP5b spec §1.4), then RD 6 in it: applied live, no reload.
    await p.key('g', SMOKE_KEYS.settings, 71);
    await p.until(`document.getElementById('settings-panel')?.hidden === false`, `${what}: the Settings screen`, 5000);
    // The select shows the RD in force, not the saved one (the mesh run starts with the batch run's 6 saved).
    const shown = await p.eval<string>(`document.getElementById('setting-rd').value`);
    t.check(shown === String(WORLD_RD), `${what}: #setting-rd shows the RD in force, ${WORLD_RD} (rulings R8)`, shown);
    const before = (await hud()) ?? start;
    await p.choose('#setting-rd', String(STREAM_RD));
    const six = await hudOnce(hud, (h) => h.rd === STREAM_RD && h.revealed > before.revealed, STREAM_RD_MS);
    t.check(six !== null && six.rd === STREAM_RD && six.revealed > before.revealed,
      `${what}: RD ${STREAM_RD} chosen in the Settings screen: the HUD shows RD ${six?.rd ?? '?'} and revealed ${before.revealed} → ${six?.revealed ?? '?'} within ${STREAM_RD_MS / 1000} s`, { before, six });
    const same = await p.eval<boolean>(`window.__wiStreamToken === ${JSON.stringify(token)}`);
    t.check(same, `${what}: no navigation (the page's token is still there)`);
    await p.key('Escape', 'Escape', 27);
    await p.until(`document.getElementById('settings-panel')?.hidden === true`, `${what}: Esc closed the Settings screen`, 5000);
    await sleep(500);
    t.save(file, (await p.capture()).png);
    t.check(t.errors.length === errors0, `${what}: no page error`, t.errors.slice(errors0));
  }
}

// ---------------------------------------------------------------- the overlay steps (SP4c spec §8.6)

/**
 * The page expression "the map overlay is shown" (its host in `#app`, neither `display: none` nor premounted with
 * `visibility: hidden` (SP6a, Task 48f), with the tool's canvas).
 */
export const OVERLAY_SHOWN = `(() => { const o = document.getElementById('map-overlay'); return o !== null && o.style.display !== 'none' && o.style.visibility !== 'hidden' && o.querySelector('.map-canvas') !== null; })()`;
/** The page expression "the map overlay is closed" (hidden, premounted with `visibility: hidden`, or removed by a dispose). */
export const OVERLAY_CLOSED = `(() => { const o = document.getElementById('map-overlay'); return o === null || o.style.display === 'none' || o.style.visibility === 'hidden'; })()`;
/** The page expression "mode B is shown" (`#world-host` on the right half). */
const WORLD_SPLIT = `document.getElementById('world-host').classList.contains('split')`;
/** The map canvas's page box (CSS px). */
const MAP_CANVAS_BOX = `(() => { const r = document.querySelector('#map-overlay .map-canvas').getBoundingClientRect(); return { x: r.left, y: r.top, width: r.width, height: r.height }; })()`;
/**
 * The map canvas read in the page: the share of sampled pixels (every 6th px both ways) that are not the empty view's
 * background `#15171b` nor clear, as a blank canvas is (the tiles drawn), and the white pixels of the arrow within 10
 * px of the centre (the camera).
 */
const MAP_DRAWN = `(() => {
  const c = document.querySelector('#map-overlay .map-canvas');
  const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
  let n = 0, drawn = 0, white = 0;
  for (let y = 0; y < c.height; y += 6) for (let x = 0; x < c.width; x += 6) {
    const k = 4 * (y * c.width + x);
    n++;
    if (d[k + 3] !== 0 && (d[k] !== 21 || d[k + 1] !== 23 || d[k + 2] !== 27)) drawn++;
  }
  const cx = Math.floor(c.width / 2), cy = Math.floor(c.height / 2);
  for (let y = cy - 10; y <= cy + 10; y++) for (let x = cx - 10; x <= cx + 10; x++) {
    const k = 4 * (y * c.width + x);
    if (d[k] >= 250 && d[k + 1] >= 250 && d[k + 2] >= 250) white++;
  }
  return { share: n === 0 ? 0 : drawn / n, white, width: c.width, height: c.height };
})()`;
/** The world canvas's width in CSS px. */
const WORLD_CANVAS_WIDTH = `document.querySelector('canvas[data-renderer]').getBoundingClientRect().width`;
/** Whether the tool's side panel sits beside its map view (true), under it (false), or is missing (null). */
const PANEL_BESIDE = `(() => {
  const v = document.querySelector('#map-overlay .map-view')?.getBoundingClientRect();
  const s = document.querySelector('#map-overlay .map-side')?.getBoundingClientRect();
  if (v === undefined || s === undefined || s.width === 0) return null;
  if (s.left >= v.right - 1) return true;
  if (s.top >= v.bottom - 1) return false;
  return null;
})()`;
/**
 * The map's side panel and its open drawer, in the overlay or on `?map` (the SP6a user's check, finding 2; null while
 * the drawer is closed), a pure read (it scrolls nothing): `apart`, the side panel and its shown tab's content (to its
 * scroll height while the stacked layout lets it overflow) end above the drawer's top or start below its bottom (false
 * without a shown tab); `drawerInView`, the drawer's top is inside the window, as "Cave slice" and "Edit in Density"
 * leave it. The side tab's check (`SIDE_TAB_HIT`) scrolls, so `panesApart` runs it after this read.
 */
export const PANES_APART = `(() => {
  const root = document.getElementById('map-overlay') ?? document;
  const side = root.querySelector('.map-side');
  const drawer = root.querySelector('.map-drawer');
  if (side === null || drawer === null || drawer.hidden) return null;
  const s = side.getBoundingClientRect();
  const d = drawer.getBoundingClientRect();
  const drawerInView = d.top >= 0 && d.top < innerHeight;
  const at = { drawerInView, side: [Math.round(s.top), Math.round(s.bottom)], drawer: [Math.round(d.top), Math.round(d.bottom)], window: innerHeight };
  const tab = side.querySelector(':scope > .map-tab:not([hidden])');
  if (tab === null) return { apart: false, ...at, content: null };
  const t = tab.getBoundingClientRect();
  const contentBottom = getComputedStyle(tab).overflowY === 'visible' ? t.top + tab.scrollHeight : t.bottom;
  const apart = Math.max(s.bottom, contentBottom) <= d.top + 0.5 || s.top >= d.bottom - 0.5;
  return { apart, ...at, content: Math.round(contentBottom) };
})()`;
/**
 * Whether the selected tab of the map's side panel, scrolled into view (`block: 'nearest'`: a tab above the window reads
 * no element), is the element under its own centre (not covered by the drawer); false without a selected tab. It
 * scrolls the page, so it runs after the pure reads (`PANES_APART`, `SLICE_IN_VIEW`).
 */
export const SIDE_TAB_HIT = `(() => {
  const root = document.getElementById('map-overlay') ?? document;
  const button = root.querySelector('.map-side .map-tabs [aria-selected="true"]');
  if (button === null) return false;
  button.scrollIntoView({ block: 'nearest' });
  const b = button.getBoundingClientRect();
  const hit = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2);
  return hit !== null && hit.closest('.map-tabs') === button.parentElement;
})()`;
/** The shape `panesApart` reads: `PANES_APART`'s, with `SIDE_TAB_HIT`'s `tabHit`. */
interface PanesApart { readonly apart: boolean; readonly tabHit: boolean; readonly drawerInView: boolean }
/** `PANES_APART` (null while the drawer is closed), then `SIDE_TAB_HIT`, which scrolls: the read first. */
async function panesApart(p: Page): Promise<PanesApart | null> {
  const read = await p.eval<Omit<PanesApart, 'tabHit'> | null>(PANES_APART);
  return read === null ? null : { ...read, tabHit: await p.eval<boolean>(SIDE_TAB_HIT) };
}
/**
 * The Density tab's slice image (its canvas in the slice cell, not a pin's) in the overlay or on `?map`, a pure read
 * (the SP6a user's check, R32 c; null without one): `inView`, at least half its height is visible, inside the window
 * and inside every clipping ancestor (the slice cell, the drawer's tab, the drawer, the stacked page), whose padding
 * boxes cut its rect in turn.
 */
export const SLICE_IN_VIEW = `(() => {
  const root = document.getElementById('map-overlay') ?? document;
  const c = root.querySelector('.map-drawer .it-slice > .sv > .sv-body .sv-box > .sv-image');
  if (c === null) return null;
  const r = c.getBoundingClientRect();
  let top = Math.max(r.top, 0);
  let bottom = Math.min(r.bottom, innerHeight);
  for (let e = c.parentElement; e !== null && e !== document.documentElement && e !== document.body; e = e.parentElement) {
    if (getComputedStyle(e).overflowY === 'visible') continue;
    const b = e.getBoundingClientRect();
    top = Math.max(top, b.top + e.clientTop);
    bottom = Math.min(bottom, b.top + e.clientTop + e.clientHeight);
  }
  const visible = Math.max(0, bottom - top);
  return { inView: r.height > 0 && visible >= r.height / 2, canvas: [Math.round(r.top), Math.round(r.bottom)], visible: Math.round(visible), window: innerHeight };
})()`;
/** The shape `SLICE_IN_VIEW` reads. */
interface SliceInView { readonly inView: boolean; readonly canvas: readonly [number, number]; readonly visible: number }
/**
 * The scroll offsets of the overlay's (or `?map`'s) page: the document, the map's grid (it scrolls in the stacked
 * layout), the Density drawer tab and the slice cell; a pure read, compared around "Cave slice" in the wide layout.
 */
export const PAGE_SCROLLS = `(() => {
  const root = document.getElementById('map-overlay') ?? document;
  const top = (e) => (e === null ? null : Math.round(e.scrollTop));
  return { document: top(document.scrollingElement), map: top(root.querySelector('.map')),
    drawer: top(root.querySelector('#map-drawer-tabpanel-density')), slice: top(root.querySelector('.map-drawer .it-slice')) };
})()`;
/** The density tree's "Edit in Density" link in the Parameters tab. */
const DENSITY_LINK = '.pp-control[data-path="density.defs"] .pp-link';
/** The world notices' texts (`.world-notices`), joined. */
const WORLD_NOTICES = `document.getElementById('world-notices')?.textContent ?? ''`;
/** The stored map mode, read from the page's settings. */
const STORED_MODE = `localStorage.getItem(${JSON.stringify(SETTINGS_KEY)})`;

/** Opens the closed sections of the parameter panel around the element `find` evaluates to, outermost first (a click on each toggle). */
function revealParam(find: string): string {
  return `(() => {
    const e = ${find};
    if (e === null) return false;
    const closed = [];
    for (let b = e.closest('.pp-section-body'); b !== null; b = b.parentElement?.closest('.pp-section-body') ?? null) if (b.hidden) closed.push(b);
    for (const b of closed.reverse()) b.parentElement.querySelector(':scope > .pp-section-head > .pp-toggle').click();
    return true;
  })()`;
}

/** The listeners on `window` and `document` (CDP `DOMDebugger.getEventListeners`), as `listenerKey`s. */
async function pageListeners(p: Page): Promise<string[]> {
  const out: string[] = [];
  for (const target of ['window', 'document'] as const) {
    const r = await p.cdp.send('Runtime.evaluate', { expression: target, returnByValue: false });
    const objectId = (r['result'] as { objectId?: string }).objectId;
    if (objectId === undefined) throw new Error(`no remote object for ${target}`);
    const l = await p.cdp.send('DOMDebugger.getEventListeners', { objectId });
    out.push(...(l['listeners'] as CdpListener[]).map((x) => listenerKey(target, x)));
    await p.cdp.send('Runtime.releaseObject', { objectId });
  }
  return out;
}

async function setViewport(p: Page, width: number, height: number): Promise<void> {
  await p.cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  await sleep(300);
}

/** M with real key input, the focus moved out of every field first (the key map's `map` action, SP4c spec §2.4). */
async function pressM(p: Page): Promise<void> {
  await p.blur();
  await p.key('m', 'KeyM', 77, 0, 'm');
}

/** The leak baseline (spec §8.6 step 1), read on the baseline's document. */
interface LeakBaseline { readonly listeners: string[]; readonly sessionListeners: number; readonly timers: number }

/**
 * Waits until the page's pending timers read the same twice 500 ms apart (the reveal's fade and the map chunk's 2 s
 * preload have fired), then returns that count.
 */
async function steadyTimers(p: Page): Promise<number> {
  let last = await p.eval<number>('__wiTest.timers()');
  for (let i = 0; i < 20; i++) {
    await sleep(500);
    const now = await p.eval<number>('__wiTest.timers()');
    if (now === last) return now;
    last = now;
  }
  return last;
}

/**
 * Steps 2 and 3 of the overlay (spec §8.6), shared by both runs: M opens the map in mode A over the world (switched
 * to it through the header when B is stored), one `canvas[data-renderer]`, the arrow at the camera, the tiles within
 * 5 s without an edit, the Density tab's slice without an edit; then a click 300 px east of the arrow teleports.
 */
async function overlayOpenAndTeleport(t: Smoke, what: string, shot: string | null): Promise<void> {
  const p = t.page;
  const hud = async (): Promise<HudRead | null> => parseHud(await p.eval<string>(HUD_TEXT));
  await pressM(p);
  await p.until(OVERLAY_SHOWN, `${what}: the overlay after M`, 15_000);
  if (await p.eval<boolean>(WORLD_SPLIT)) {
    await p.click('#map-mode-full');
    await p.until(`!(${WORLD_SPLIT})`, `${what}: full screen through the header`, 5000);
    console.log('  (the stored mode was side by side: switched to full screen through the header)');
  }
  t.check(await p.eval<string>('__wiTest.owner()') === 'map', `${what}: M opens the map in full screen, and the map owns the controls`);
  const drawn = await p.eval<string[]>(DRAWN_BY);
  t.check(drawn.length === 1, `${what}: exactly one canvas[data-renderer] with the overlay open (GOV-8)`, drawn);
  try {
    const ms = await p.until(`(${MAP_DRAWN}).share > 0.5`, `${what}: the map's tiles`, OVERLAY_TILES_MS);
    const m = await p.eval<{ share: number; white: number; width: number; height: number }>(MAP_DRAWN);
    t.check(true, `${what}: tiles drawn ${Math.round(ms)} ms after the map showed, without an edit (${(m.share * 100).toFixed(0)} % of the ${m.width} × ${m.height} view)`);
  } catch (e) {
    t.check(false, `${what}: tiles drawn within ${OVERLAY_TILES_MS / 1000} s without an edit`, e instanceof Error ? e.message : String(e));
  }
  // The arrow waits for a rendered frame. The read that finds it is the one judged: the view takes its last height about
  // now, which blanks the canvas until its next frame, so a second read could find it empty.
  const arrowBy = Date.now() + OVERLAY_ARROW_MS;
  let arrow = await p.eval<{ share: number; white: number }>(MAP_DRAWN);
  while (arrow.white < 20 && Date.now() < arrowBy) {
    await sleep(50);
    arrow = await p.eval<{ share: number; white: number }>(MAP_DRAWN);
  }
  t.check(arrow.white >= 20, `${what}: the arrow is drawn at the camera, the view's centre (${arrow.white} white px)`, arrow);
  // The drawer has no tab bar while closed: the panel's "Edit in Density" link opens it (`openTree`, SP3d spec §1.1).
  if (!(await p.eval<boolean>(DENSITY_SHOWN))) {
    await p.click('#map-tab-parameters');
    if (!(await p.eval<boolean>(revealParam(`document.querySelector(${JSON.stringify(DENSITY_LINK)})`)))) throw new Error(`no ${DENSITY_LINK}`);
    await p.click(DENSITY_LINK);
  }
  t.check(await p.eval<boolean>(DENSITY_SHOWN), `${what}: "Edit in Density" opens the drawer's Density tab`);
  try {
    await p.until(`/^\\d+²$/.test(document.querySelector('.sv > .sv-status').textContent)`, `${what}: the Density tab's slice`, 30_000);
    t.check(true, `${what}: the Density tab's slice draws without an edit (${(await p.slice()).status}, ${(await p.slice()).plane})`);
  } catch (e) {
    t.check(false, `${what}: the Density tab's slice draws without an edit`, e instanceof Error ? e.message : String(e));
  }
  if (shot !== null) {
    await sleep(300);
    t.save(shot, (await p.capture()).png);
  }

  // Step 3: the teleport.
  const before = await hud();
  if (before === null) {
    t.check(false, `${what}: the HUD shows the camera before the teleport`, await p.eval<string>(HUD_TEXT));
    return;
  }
  const box = await p.eval<Box>(MAP_CANVAS_BOX);
  const click = { x: Math.round(box.x + box.width / 2 + TELEPORT_EAST_PX), y: Math.round(box.y + box.height / 2) };
  const target = teleportTarget(before, box, click, WORLD_MAP_BPP);
  const search0 = await p.eval<string>('location.search');
  await p.clickAt(click.x, click.y);
  try {
    await p.until(`__wiTest.lastLanding() !== null && (${OVERLAY_CLOSED})`, `${what}: the arrival with the map closed`, 10_000);
  } catch (e) {
    t.check(false, `${what}: the click 300 px east of the arrow teleports and closes the map (full screen)`, e instanceof Error ? e.message : String(e));
    return;
  }
  t.check(true, `${what}: the click 300 px east of the arrow teleports and the map closes (full screen)`);
  // The HUD refreshes every 250 ms.
  await sleep(600);
  const after = await hud();
  const landing = await p.eval<{ surface: number; water: number | null; y: number } | null>('__wiTest.lastLanding()');
  const near = after !== null && Math.abs(after.x - target.x) <= 1 && Math.abs(after.z - target.z) <= 1;
  t.check(near, `${what}: the camera at (${after?.x ?? '?'}, ${after?.z ?? '?'}), within 1 block of the clicked point (${target.x.toFixed(1)}, ${target.z.toFixed(1)})`, { before, after, target });
  const want = landing === null ? null : smokeLandingY(landing);
  t.check(landing !== null && landing.y === want, `${what}: the landing y ${landing?.y ?? '?'} = min(${LANDING_MAX_Y}, max(surface ${landing?.surface ?? '?'}, water ${landing?.water ?? '−∞'}) + ${LANDING_ABOVE})`, landing);
  t.check(after !== null && landing !== null && Math.abs(after.y - landing.y) <= 0.05 + 1e-9, `${what}: the HUD's y ${after?.y ?? '?'} is the landing's ${landing?.y ?? '?'}`, { after, landing });
  if (after !== null) {
    const at = `${Math.round(after.x)},${Math.round(after.z)}`;
    try {
      await p.until(`new URLSearchParams(location.search).get('at') === ${JSON.stringify(at)}`, `${what}: the search's at`, 3000);
      t.check(true, `${what}: the search's at is rewritten to the arrival (${search0} → ${await p.eval<string>('location.search')})`);
    } catch {
      t.check(false, `${what}: the search's at is rewritten to ${at}`, await p.eval<string>('location.search'));
    }
  }
  // The old place is removed (the revealed count falls), then the new place fills (it grows above its lowest reading).
  let low = before.revealed;
  let grown: number | null = null;
  for (const t0 = Date.now(); Date.now() - t0 <= OVERLAY_REVEAL_MS; await sleep(HUD_POLL_MS)) {
    const h = await hud();
    if (h === null) continue;
    if (h.revealed < low) low = h.revealed;
    else if (low < before.revealed && h.revealed > low) {
      grown = h.revealed;
      break;
    }
  }
  t.check(low < before.revealed && grown !== null, `${what}: the revealed count falls (${before.revealed} → ${low}: the old place removed), then grows (→ ${grown ?? '?'}) within ${OVERLAY_REVEAL_MS / 1000} s`, { before: before.revealed, low, grown });
}

/**
 * liveEdit's HUD check (spec §8.6 step 5, D26): the row "stale n / needed" with 0 < n ≤ needed; no row passes only when
 * the world already settled (`stale()` read 0) before the HUD's 250 ms refresh could show it (final review GOV-5).
 */
export function hudStaleRowOk(row: { readonly stale: number; readonly needed: number } | null, settled: boolean): boolean {
  return row === null ? settled : row.stale > 0 && row.stale <= row.needed;
}

/**
 * One live edit (spec §8.6 step 5): `act` changes the session; `notice`, when given, shows in `.world-notices` (it
 * lives 1.5 s from the Apply, so it is waited for right after `act`, before the waits that could outlast it; final
 * review GOV-5); the world's stale count rises above 0, the HUD shows its row (unless the world settled before the
 * HUD's refresh), and the count falls back to 0 within 30 s, with no page error.
 */
async function liveEdit(t: Smoke, what: string, act: () => Promise<void>, notice: string | null = null): Promise<void> {
  const p = t.page;
  const errors0 = t.errors.length;
  await act();
  if (notice !== null) {
    // Bounded as the stale count's rise: the notice shows at the Apply and is only there for its 1.5 s.
    try {
      await p.until(`(${WORLD_NOTICES}).includes(${JSON.stringify(notice)})`, `${what}: "${notice}" in .world-notices`, 15_000);
      t.check(true, `${what}: "${notice}" shows in .world-notices`);
    } catch (e) {
      t.check(false, `${what}: "${notice}" shows in .world-notices`, e instanceof Error ? e.message : String(e));
    }
  }
  let rose = false;
  try {
    await p.until('__wiTest.stale() > 0', `${what}: the stale count above 0`, 15_000);
    rose = true;
    // The HUD's "stale n / needed" row (D26), refreshed every 250 ms, while the world regenerates.
    await p.until(`/^stale \\d+ \\/ \\d+$/m.test(${HUD_TEXT}) || __wiTest.stale() === 0`, `${what}: the HUD's stale row`, OVERLAY_APPLY_MS);
    const row = parseHudStale(await p.eval<string>(HUD_TEXT));
    const settled = row === null && (await p.eval<number>('__wiTest.stale()')) === 0;
    t.check(
      hudStaleRowOk(row, settled),
      row === null && settled
        ? `${what}: the HUD's stale row not read: the world settled before the HUD's 250 ms refresh`
        : `${what}: the HUD shows "stale ${row?.stale ?? '?'} / ${row?.needed ?? '?'}"`,
      row,
    );
    const ms = await p.until('__wiTest.stale() === 0', `${what}: the world settled`, OVERLAY_APPLY_MS);
    t.check(true, `${what}: applies live (the stale count above 0, then 0 after ${(ms / 1000).toFixed(1)} s)`);
  } catch (e) {
    t.check(false, `${what}: the stale count ${rose ? 'back to 0 within 30 s' : 'above 0'}`, e instanceof Error ? e.message : String(e));
  }
  t.check(t.errors.length === errors0, `${what}: no page error`, t.errors.slice(errors0));
}

/** Types `value` into the parameter field `#id` (its sections opened) and commits it with Enter. */
async function typeParam(p: Page, id: string, value: string): Promise<void> {
  await p.click('#map-tab-parameters');
  if (!(await p.eval<boolean>(revealParam(`document.getElementById(${JSON.stringify(id)})`)))) throw new Error(`no parameter field #${id}`);
  await p.typeInto(`#${id}`, value);
  await p.enter();
  await p.blur();
}

/** Prints the driver's lastLatencyMs from the tool's toolbar once the preview landed (information only, spec §6.4). */
async function printPreviewMs(p: Page, what: string): Promise<void> {
  try {
    await p.until('__wiSmoke.settled()', `${what}: the preview`, 30_000);
  } catch { /* printed as unknown below */ }
  const status = await p.eval<string>('__wiSmoke.status()');
  console.log(`  info ${what}: the in-world preview's lastLatencyMs ${previewMs(status) ?? '?'} ms ("${status}"; SwiftShader, information only: it does not decide the cut line, §6.4)`);
}

async function overlayBatch(t: Smoke, what: string): Promise<void> {
  const p = t.page;
  const hud = async (): Promise<HudRead | null> => parseHud(await p.eval<string>(HUD_TEXT));

  // 1. The leak baseline, after the reveal and before the first M (the 2 s premount fired: the tool mounted hidden, SP6a
  // Task 48e).
  await sleep(2500);
  const baseline: LeakBaseline = {
    timers: await steadyTimers(p),
    listeners: await pageListeners(p),
    sessionListeners: await p.eval<number>('__wiTest.listenerCount()'),
  };
  console.log(`  leak baseline: ${baseline.listeners.length} listeners on window and document, ${baseline.sessionListeners} session listeners, ${baseline.timers} pending timers`);

  // 2 and 3.
  await overlayOpenAndTeleport(t, what, OVERLAY_SHOTS.full);

  // 4. Mode B: half the window, stored; the panel beside the map at 960 px, under it at 800 px (the container query).
  await pressM(p);
  await p.until(OVERLAY_SHOWN, `${what}: the overlay after M`, 10_000);
  await p.click('#map-mode-split');
  await p.until(WORLD_SPLIT, `${what}: side by side`, 5000);
  await sleep(500);
  const half = await p.eval<number>(WORLD_CANVAS_WIDTH);
  t.check(Math.abs(half - OVERLAY_VIEWPORT.width / 2) <= 2, `${what}: side by side, the 3D canvas is ${half} px wide (half of ${OVERLAY_VIEWPORT.width} ± 2)`, half);
  t.check(storedMapMode(await p.eval<string | null>(STORED_MODE)) === 'split', `${what}: side by side is stored`, await p.eval<string | null>(STORED_MODE));
  t.check(await p.eval<boolean | null>(PANEL_BESIDE) === true, `${what}: at the ${OVERLAY_VIEWPORT.width / 2} px half the panel sits beside the map`, await p.eval<boolean | null>(PANEL_BESIDE));
  t.save(OVERLAY_SHOTS.split, (await p.capture()).png);
  await setViewport(p, OVERLAY_NARROW_WIDTH, OVERLAY_VIEWPORT.height);
  await sleep(500);
  const narrow = await p.eval<number>(WORLD_CANVAS_WIDTH);
  t.check(Math.abs(narrow - OVERLAY_NARROW_WIDTH / 2) <= 2, `${what}: at a ${OVERLAY_NARROW_WIDTH} px window the half is ${narrow} px (± 2)`, narrow);
  t.check(await p.eval<boolean | null>(PANEL_BESIDE) === false, `${what}: at the ${OVERLAY_NARROW_WIDTH / 2} px half the panel stacks under the map (the container query)`, await p.eval<boolean | null>(PANEL_BESIDE));
  await setViewport(p, OVERLAY_VIEWPORT.width, OVERLAY_VIEWPORT.height);
  await p.until(`Math.abs(${WORLD_CANVAS_WIDTH} - ${OVERLAY_VIEWPORT.width / 2}) <= 2`, `${what}: back at ${OVERLAY_VIEWPORT.width} px`, 5000);

  // 5. Live edits in mode B: terrain, its undo, climate, the biome table; then undo and redo from the 3D.
  await liveEdit(t, `${what}: density.detailAmpHi 1.5 → 4 typed`, () => typeParam(p, 'pp-density.detailAmpHi', '4'));
  await printPreviewMs(p, `${what}: the terrain edit in side by side`);
  await liveEdit(t, `${what}: Ctrl+Z`, async () => {
    await p.blur();
    await p.undoKey();
  });
  const wavelength = await p.eval<string>(`document.getElementById('pp-climate.C.wavelength')?.value ?? ''`);
  await liveEdit(t, `${what}: climate.C's wavelength ${wavelength} → 1800 typed`, () => typeParam(p, 'pp-climate.C.wavelength', '1800'));
  await p.click('#map-tab-biomes');
  const was = await p.eval<string>(`document.getElementById('bt-desert-T').value`);
  const [lo, hi] = was.split(',').map((v) => Number(v.trim())) as [number, number];
  const mid = Math.round(((lo + hi) / 2) * 100) / 100;
  await liveEdit(t, `${what}: the biome table's desert T ${was} → ${lo}, ${mid} typed`, async () => {
    await p.typeInto('#bt-desert-T', `${lo}, ${mid}`);
    await p.enter();
    await p.blur();
  });
  // Undo and redo by who has the controls (SP5a spec §4.5, D13; SP4c spec §2.4): with the map owning, Ctrl+Z undoes
  // the biome bound and Ctrl+Y redoes it, live (no notice while the map shows); M closes the map, and from the 3D Ctrl+Z
  // and Ctrl+Y undo and redo a block placed through the hook; M reopens the map.
  t.check(await p.eval<string>('__wiTest.owner()') === 'map', `${what}: the map owns the controls side by side`);
  await liveEdit(t, `${what}: Ctrl+Z with the map owning`, async () => {
    await p.blur();
    await p.undoKey();
  });
  await liveEdit(t, `${what}: Ctrl+Y with the map owning`, async () => {
    await p.blur();
    await p.redoKeyY();
  });
  await pressM(p);
  await p.until(OVERLAY_CLOSED, `${what}: M closes the map`, 5000);
  t.check(await p.eval<string>('__wiTest.owner()') === 'world', `${what}: M closes the map, and the world owns the controls`);
  await blockUndoFrom3d(t, what);
  await pressM(p);
  await p.until(`${OVERLAY_SHOWN} && ${WORLD_SPLIT}`, `${what}: M reopens the map side by side`, 5000);
  t.check(await p.eval<string>(`document.getElementById('bt-desert-T').value`) === `${lo}, ${mid}`, `${what}: the redone desert T shows in the reopened map`, await p.eval<string>(`document.getElementById('bt-desert-T').value`));

  // 6. The pointer lock in mode B: a click on the 3D half.
  const hint = await p.eval<boolean>(`document.getElementById('world-click-hint') !== null`);
  await p.clickAt(OVERLAY_VIEWPORT.width * 0.75, OVERLAY_VIEWPORT.height / 2);
  await sleep(500);
  const granted = await p.eval<boolean>(`document.pointerLockElement !== null && document.pointerLockElement === document.querySelector('canvas[data-renderer]')`);
  if (!granted) {
    console.log(`  skipped ${what}: the pointer lock: headless Chrome refused it (pointerLockElement ${await p.eval<string>('String(document.pointerLockElement)')}); the headful production check covers W and Esc in mode B (§14)`);
  } else {
    t.check(await p.eval<string>('__wiTest.owner()') === 'world', `${what}: the lock gives the world the controls, the map open`);
    const start = await hud();
    const w = { key: 'w', code: 'KeyW', windowsVirtualKeyCode: 87, nativeVirtualKeyCode: 87 };
    await p.cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', ...w, text: 'w', unmodifiedText: 'w' });
    await sleep(1500);
    await p.cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', ...w });
    await sleep(600);
    const moved = await hud();
    const dist = start === null || moved === null ? 0 : hudMoved(start, moved);
    t.check(dist > 5 && await p.eval<boolean>(OVERLAY_SHOWN), `${what}: W moves the camera ${dist.toFixed(1)} blocks with the map open`, { start, moved });
    await p.key('Escape', 'Escape', 27);
    let released = true;
    try {
      await p.until('document.pointerLockElement === null', `${what}: Esc releases the lock`, 1000);
    } catch {
      released = false;
      console.log(`  info ${what}: CDP's Esc did not release the lock in headless Chrome (the browser's own Esc does that); released through document.exitPointerLock() (§14 records the headful case)`);
      await p.eval('(document.exitPointerLock(), true)');
      await p.until('document.pointerLockElement === null', `${what}: the lock released`, 2000);
    }
    await sleep(300);
    const how = released ? 'Esc' : 'the release';
    t.check(await p.eval<string>('__wiTest.owner()') === 'map', `${what}: ${how} gives the controls back to the map`);
    t.check(await p.eval<boolean>(OVERLAY_SHOWN) && await p.eval<boolean>(DENSITY_SHOWN), `${what}: after ${how} the map is open with the drawer still open`);
  }

  // 7. The leak check, on the baseline's document: the overlay closed (the tool hidden, as the premount left it at the
  // baseline, SP6a Task 48e), compared with the baseline; then the tool disposed through the hook.
  await p.eval('(__wiTest.closeOverlay(), true)');
  await p.until(OVERLAY_CLOSED, `${what}: the overlay closed through the hook`, 5000);
  const tilesHidden = await p.eval<number>('__wiTest.tileRequests()');
  await sleep(1000);
  const tilesHidden1 = await p.eval<number>('__wiTest.tileRequests()');
  t.check(tilesHidden1 === tilesHidden, `${what}: no tile request over 1 s after hide (${tilesHidden} → ${tilesHidden1})`);
  // Transient timers (a notice's timeout, the URL writer's debounce) end within a few seconds; a leaked one does not.
  let listeners = await pageListeners(p);
  let sessionListeners = await p.eval<number>('__wiTest.listenerCount()');
  let timers = await p.eval<number>('__wiTest.timers()');
  for (let i = 0; i < 20 && (timers !== baseline.timers || sessionListeners !== baseline.sessionListeners || !listenersLeakFree(listenerDiff(baseline.listeners, listeners), granted && hint)); i++) {
    await sleep(500);
    listeners = await pageListeners(p);
    sessionListeners = await p.eval<number>('__wiTest.listenerCount()');
    timers = await p.eval<number>('__wiTest.timers()');
  }
  const diff = listenerDiff(baseline.listeners, listeners);
  t.check(listenersLeakFree(diff, granted && hint), `${what}: the listeners on window and document equal the baseline (${listeners.length} vs ${baseline.listeners.length}${diff.gone.length > 0 ? `; the click hint's own pointerlockchange removed at the lock` : ''})`, diff);
  t.check(sessionListeners === baseline.sessionListeners, `${what}: session.listenerCount() equals the baseline (${sessionListeners} vs ${baseline.sessionListeners})`);
  t.check(timers === baseline.timers, `${what}: the pending timers equal the baseline (${timers} vs ${baseline.timers})`);
  await p.eval('(__wiTest.disposeTool(), true)');
  const tilesGone = await p.eval<number>('__wiTest.tileRequests()');
  await sleep(1000);
  const tilesGone1 = await p.eval<number>('__wiTest.tileRequests()');
  t.check(tilesGone1 === tilesGone, `${what}: no tile request over 1 s after dispose (${tilesGone} → ${tilesGone1})`);
  // The dispose reaches every disposer (Task 52): exactly its own window listeners go (against the list just before it,
  // so the click hint's lock-time removal is not counted), its timers end (transient ones within a few seconds) and the
  // session keeps only the page's own listeners (the baseline's hidden tool held its subscriptions).
  let disposed = await pageListeners(p);
  let timersAfter = await p.eval<number>('__wiTest.timers()');
  for (let i = 0; i < 20 && (timersAfter > baseline.timers || !toolDisposeClean(listenerDiff(listeners, disposed))); i++) {
    await sleep(500);
    disposed = await pageListeners(p);
    timersAfter = await p.eval<number>('__wiTest.timers()');
  }
  const disposeDiff = listenerDiff(listeners, disposed);
  t.check(toolDisposeClean(disposeDiff), `${what}: the tool's dispose removes exactly its own listeners on window and document (${TOOL_DISPOSE_REMOVES.join(', ')})`, disposeDiff);
  t.check(timersAfter <= baseline.timers, `${what}: the pending timers after the dispose are at most the baseline's (${timersAfter} vs ${baseline.timers})`);
  const sessionAfter = await p.eval<number>('__wiTest.listenerCount()');
  t.check(sessionAfter === TOOL_FREE_SESSION_LISTENERS, `${what}: the tool disposed leaves the page's ${TOOL_FREE_SESSION_LISTENERS} session listeners (${baseline.sessionListeners} → ${sessionAfter})`);

  // 8. The reload keeps side by side and the edited values (the URL follows the session).
  const kept = await p.state();
  const patch = (kept?.patch ?? {}) as { climate?: { C?: { wavelength?: unknown } }; biomes?: { table?: Record<string, { T?: unknown }> } };
  t.check(patch.climate?.C?.wavelength === 1800 && sameJson(patch.biomes?.table?.['desert']?.T, [lo, mid]), `${what}: the URL carries the edits (climate.C wavelength 1800, desert T ${lo}, ${mid})`, kept?.patch);
  await p.reload('window.__wiWorld !== undefined');
  if (!(await worldRevealed(t, `${what}: the reload`))) return;
  await p.until('window.__wiWorld.frames >= 3', `${what}: three frames after the reload`, 30_000);
  const reloaded = await p.state();
  t.check(reloaded !== null && kept !== null && sameJson(reloaded.patch, kept.patch) && reloaded.seed === kept.seed && reloaded.profile === kept.profile, `${what}: the reload keeps the edited values`, { kept, reloaded });
  t.check(storedMapMode(await p.eval<string | null>(STORED_MODE)) === 'split', `${what}: side by side is still stored after the reload`);

  // 9. A failure with the map open, on the reloaded page (a fresh tool): M opens side by side, Full screen, the fatal.
  await pressM(p);
  await p.until(OVERLAY_SHOWN, `${what}: the overlay after M on the reloaded page`, 15_000);
  t.check(await p.eval<boolean>(WORLD_SPLIT), `${what}: M opens side by side, the stored mode`);
  t.check(await p.eval<string>(`document.getElementById('pp-climate.C.wavelength')?.value ?? ''`) === '1800', `${what}: the reloaded tool shows the edited wavelength`, await p.eval<string>(`document.getElementById('pp-climate.C.wavelength')?.value ?? ''`));
  await p.click('#map-mode-full');
  await p.until(`!(${WORLD_SPLIT})`, `${what}: full screen through the header`, 5000);
  t.check(storedMapMode(await p.eval<string | null>(STORED_MODE)) === 'full', `${what}: the header's Full screen is stored`);
  const errors0 = t.errors.length;
  await p.eval('(__wiTest.forceFatal(), true)');
  try {
    await p.until(`document.getElementById('world-failed') !== null`, `${what}: the failure panel`, 5000);
  } catch { /* checked below */ }
  await sleep(1000);
  const panel = await p.eval<{ shown: boolean; copy: string | null; overlay: boolean }>(`({
    shown: document.getElementById('world-failed') !== null && document.getElementById('world-failed').offsetParent !== null,
    copy: document.getElementById('world-failed-copy')?.textContent ?? null,
    overlay: document.getElementById('map-overlay') !== null,
  })`);
  t.check(!panel.overlay && panel.shown && panel.copy === 'Copy details', `${what}: a forced fatal with the map open: the overlay closed, the failure panel visible with "Copy details"`, panel);
  t.check(t.errors.length === errors0, `${what}: no page error after the fatal`, t.errors.slice(errors0));
}

async function overlayMesh(t: Smoke, what: string): Promise<void> {
  const p = t.page;
  // 2 and 3, the map closed on arrival (full screen; the step switches to it when B is stored).
  await overlayOpenAndTeleport(t, what, null);
  // The terrain Apply of 5, side by side, with the preview's latency printed.
  await pressM(p);
  await p.until(OVERLAY_SHOWN, `${what}: the overlay after M`, 10_000);
  await p.click('#map-mode-split');
  await p.until(WORLD_SPLIT, `${what}: side by side`, 5000);
  await liveEdit(t, `${what}: density.detailAmpHi 1.5 → 4 typed`, () => typeParam(p, 'pp-density.detailAmpHi', '4'));
  await printPreviewMs(p, `${what}: the terrain edit in side by side`);
}

async function runOverlay(t: Smoke): Promise<void> {
  const p = t.page;
  for (const { step, renderer } of OVERLAY_RUNS) {
    const what = `${step}, renderer=${renderer}`;
    t.step(step === 'overlay'
      ? `overlay: ${overlayQuery('batch')} at ${OVERLAY_VIEWPORT.width} × ${OVERLAY_VIEWPORT.height}: the leak baseline, M (tiles and the arrow, no edit), a teleport, side by side, live edits with undo and redo, the pointer lock, the leak check, a reload, a fatal with the map open`
      : `overlay-mesh: ${overlayQuery('mesh')} at ${OVERLAY_VIEWPORT.width} × ${OVERLAY_VIEWPORT.height}: M, a teleport, a terrain Apply side by side`);
    const errors0 = t.errors.length;
    await setViewport(p, OVERLAY_VIEWPORT.width, OVERLAY_VIEWPORT.height);
    try {
      await p.goto(`${p.base}${overlayQuery(renderer)}`, `window.__wiWorld !== undefined`);
      if (!(await worldRevealed(t, what))) continue;
      await checkDrawnBy(t, what, renderer);
      await p.until('window.__wiWorld.frames >= 3', `three frames after the ${what} reveal`, 30_000);
      t.check(await p.eval<boolean>(`typeof window.__wiTest === 'object' && typeof window.__wiTest.forceFatal === 'function'`), `${what}: the test hook is installed (?wiTest=1)`);
      if (step === 'overlay') await overlayBatch(t, what);
      else await overlayMesh(t, what);
    } catch (e) {
      t.check(false, `${what}: the step stopped: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      await setViewport(p, VIEWPORT.width, VIEWPORT.height);
    }
    // The forced fatal is the batch run's last act; any other page error fails the step.
    t.check(t.errors.length === errors0, `${what}: no page error`, t.errors.slice(errors0));
  }
}

// ---------------------------------------------------------------- the build and walk steps (SP5a spec §6.4)

/** The hook's aim (`WiTest.aim`). */
interface AimRead { readonly hit: boolean; readonly x: number; readonly y: number; readonly z: number; readonly face: number; readonly outline: boolean }
type Voxel = { readonly x: number; readonly y: number; readonly z: number };

const xyz = (v: Voxel): string => `${v.x}, ${v.y}, ${v.z}`;
const sameVoxel = (a: Voxel, b: Voxel): boolean => a.x === b.x && a.y === b.y && a.z === b.z;
/** Sets voxel `v` to `state` with fluid byte `fluid` through the hook: 'ok' or the refusal. */
const hookEdit = (p: Page, v: Voxel, state: number, fluid = 0): Promise<string> => p.eval<string>(`__wiTest.edit(${xyz(v)}, ${state}, ${fluid})`);
const hookBlock = (p: Page, v: Voxel): Promise<number> => p.eval<number>(`__wiTest.blockAt(${xyz(v)})`);
const hookAim = (p: Page): Promise<AimRead> => p.eval<AimRead>('__wiTest.aim()');
const hookHistory = (p: Page): Promise<{ size: number; redo: number }> => p.eval('__wiTest.blockHistory()');
const hookFeet = (p: Page): Promise<FeetRead | null> => p.eval<FeetRead | null>('__wiTest.feet()');
/** The page expression "voxel `v` holds `state`". */
const blockIs = (v: Voxel, state: number): string => `__wiTest.blockAt(${xyz(v)}) === ${state}`;
/**
 * The page expression "the block history holds `size` steps to undo and `redo` to redo": an undo's or redo's voxel reads
 * back from the store before the reply moves its step, so a check waits for both.
 */
const historyIs = (size: number, redo: number): string => `(() => { const h = __wiTest.blockHistory(); return h.size === ${size} && h.redo === ${redo}; })()`;
/** Whether the world canvas holds the pointer lock. */
const LOCKED = `document.pointerLockElement !== null && document.pointerLockElement === document.querySelector('canvas[data-renderer]')`;

/** Waits for `n` more rendered frames (`__wiWorld.frames`). */
async function frames(p: Page, n: number, what: string): Promise<void> {
  const f0 = await p.eval<number>('window.__wiWorld.frames');
  await p.until(`window.__wiWorld.frames >= ${f0 + n}`, what, 10_000);
}

/** A mouse button pressed and released at the viewport's centre with no move (the locked pointer's look is untouched). */
async function pressButton(p: Page, button: 'left' | 'right'): Promise<void> {
  const at = { x: VIEWPORT.width / 2, y: VIEWPORT.height / 2 };
  await p.cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', ...at, button, buttons: button === 'left' ? 1 : 2, clickCount: 1 });
  await p.cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...at, button, buttons: 0, clickCount: 1 });
}

/** A click on the canvas centre asks for the pointer lock; true when headless Chrome granted it. */
async function takeLock(p: Page): Promise<boolean> {
  await p.clickAt(VIEWPORT.width / 2, VIEWPORT.height / 2);
  await sleep(500);
  return p.eval<boolean>(LOCKED);
}

/** The HUD's edit count once it is above `n`, polled every HUD_POLL_MS for `ms`; null when it has not grown. */
async function hudEditsAbove(p: Page, n: number, ms: number): Promise<number | null> {
  for (const t0 = Date.now(); Date.now() - t0 <= ms; await sleep(HUD_POLL_MS)) {
    const k = parseHudEdits(await p.eval<string>(HUD_TEXT));
    if (k !== null && k > n) return k;
  }
  return null;
}

/** Waits for the page expression `pred` within `ms`; true when it held, else a failed check `what` with `detail()`. */
async function holds(t: Smoke, pred: string, what: string, ms: number, detail: () => Promise<unknown>): Promise<boolean> {
  try {
    const waited = await t.page.until(pred, what, ms);
    t.check(true, `${what} (${Math.round(waited)} ms)`);
    return true;
  } catch {
    t.check(false, `${what} within ${ms / 1000} s`, await detail());
    return false;
  }
}

/**
 * `overlay`'s block undo from the 3D (SP5a spec §4.5, §6.4): stone through the hook on the camera's column, at the
 * first voxel above its `motionBlocking` top; Ctrl+Z restores the voxel and Ctrl+Y puts the stone back, both one
 * block-history step.
 */
async function blockUndoFrom3d(t: Smoke, what: string): Promise<void> {
  const p = t.page;
  const cam = parseHud(await p.eval<string>(HUD_TEXT));
  const x = Math.floor(cam?.x ?? 0);
  const z = Math.floor(cam?.z ?? 0);
  const top = cam === null ? null : await p.eval<number | null>(`__wiTest.heightAt(${x}, ${z})`);
  if (top === null) {
    t.check(false, `${what}: the camera's column (${x}, ${z}) is Published for the block undo`, cam);
    return;
  }
  const v = { x, y: top, z };
  const was = await hookBlock(p, v);
  const h0 = await hookHistory(p);
  const r = await hookEdit(p, v, SMOKE_STATE.stone);
  t.check(r === 'ok' && await hookBlock(p, v) === SMOKE_STATE.stone, `${what}: stone through the hook at (${xyz(v)}) (was ${was}): ${r}`);
  const history = () => hookHistory(p);
  await p.blur();
  await p.undoKey();
  await holds(t, `${blockIs(v, was)} && ${historyIs(h0.size, 1)}`, `${what}: Ctrl+Z from the 3D undoes the block (stone → ${was}), its step on the redo side`, 5000, history);
  await p.redoKeyY();
  await holds(t, `${blockIs(v, SMOKE_STATE.stone)} && ${historyIs(h0.size + 1, 0)}`, `${what}: Ctrl+Y from the 3D redoes it (→ stone), one block-history step again`, 5000, history);
}

/** The `build` step's checks on the revealed page (spec §6.4). */
async function buildChecks(t: Smoke): Promise<void> {
  const p = t.page;
  // 1. At −60° the aim meets the ground within reach; the voxel across its face is where the hook places.
  await holds(t, '__wiTest.aim().hit', 'build: at pitch −60 the aim hits a block within reach', 10_000, () => hookAim(p));
  const b = await hookAim(p);
  if (!b.hit) return;
  const at = acrossFace(b);
  const was = await hookBlock(p, at);
  console.log(`  aimed (${xyz(b)}) face ${b.face}; the hook edits (${xyz(at)}), which holds ${was}`);
  t.check(await p.eval<string>('__wiTest.owner()') === 'world', 'build: the world owns the controls');

  // 2. Place and break through the hook; the store reads each back, and the HUD's edit count grows.
  const edits0 = parseHudEdits(await p.eval<string>(HUD_TEXT)) ?? 0;
  const placed = await hookEdit(p, at, SMOKE_STATE.stone);
  const stone = await hookBlock(p, at);
  t.check(placed === 'ok' && stone === SMOKE_STATE.stone, `build: stone placed through the hook: ${placed}, blockAt reads ${stone}`);
  const edits1 = await hudEditsAbove(p, edits0, 10_000);
  t.check(edits1 !== null, `build: the HUD's edit count grows (${edits0} → ${edits1 ?? '?'})`, await p.eval<string>(HUD_TEXT));
  const broken = await hookEdit(p, at, SMOKE_STATE.air);
  const air = await hookBlock(p, at);
  t.check(broken === 'ok' && air === SMOKE_STATE.air, `build: broken through the hook: ${broken}, blockAt reads ${air}`);
  const h0 = await hookHistory(p);
  t.check(h0.size === 2 && h0.redo === 0, `build: the hook's place and break are 2 block-history steps (${h0.size}, redo ${h0.redo})`, h0);

  // 3. Ctrl+Z restores the stone, Ctrl+Y breaks it again: the hook's edits are block-history steps.
  await p.blur();
  await p.undoKey();
  await holds(t, `${blockIs(at, SMOKE_STATE.stone)} && ${historyIs(1, 1)}`, 'build: Ctrl+Z restores the stone (1 step to undo, 1 to redo)', 5000, () => hookHistory(p));
  await p.redoKeyY();
  await holds(t, `${blockIs(at, SMOKE_STATE.air)} && ${historyIs(2, 0)}`, 'build: Ctrl+Y breaks it again (2 steps to undo, none to redo)', 5000, () => hookHistory(p));

  // 4. With the mouse when headless Chrome grants the lock: LMB breaks the aimed block, RMB places the slot's stone.
  const granted = await takeLock(p);
  if (!granted) {
    console.log(`  skipped build: the mouse's break and place: headless Chrome refused the pointer lock (pointerLockElement ${await p.eval<string>('String(document.pointerLockElement)')}); the hook's edits stand for them, and the headful production check covers the mouse`);
  } else {
    await p.key('1', 'Digit1', 49, 0, '1');
    const bar = await p.eval<{ active: number; slots: string[] }>('__wiTest.hotbar()');
    t.check(bar.active === 0 && bar.slots[0] === 'Stone', `build: 1 selects slot 1, ${bar.slots[bar.active] ?? '?'}`, bar);
    const target = await hookAim(p);
    if (!target.hit) t.check(false, 'build: a block aimed for the mouse', target);
    else await pressButton(p, 'left');
    if (target.hit && await holds(t, blockIs(target, SMOKE_STATE.air), `build: LMB breaks the aimed block (${xyz(target)})`, 5000, () => hookAim(p))) {
      await p.until(`(() => { const a = __wiTest.aim(); return !a.hit || a.x !== ${target.x} || a.y !== ${target.y} || a.z !== ${target.z}; })()`, 'build: the aim past the broken block', 5000);
      const next = await hookAim(p);
      const dest = acrossFace(next);
      await pressButton(p, 'right');
      if (next.hit) await holds(t, blockIs(dest, SMOKE_STATE.stone), `build: RMB places stone across the aimed face (${xyz(dest)})`, 5000, () => hookAim(p));
      else t.check(false, 'build: a block to place against after the break', next);
    }
  }

  // 5. E opens the palette with every placeable type and the buckets; a swatch click sets the active slot; Esc closes.
  await p.key('e', 'KeyE', 69, 0, 'e');
  if (await holds(t, `document.getElementById('world-palette')?.hidden === false`, 'build: E opens the palette', 5000, () => p.eval<string>('String(document.getElementById(\'world-palette\')?.hidden)'))) {
    const n = await p.eval<number>(`document.querySelectorAll('#world-palette .palette-swatch').length`);
    t.check(n === PALETTE_SWATCHES, `build: the palette lists ${n} swatches (every placeable type and 3 buckets: ${PALETTE_SWATCHES})`, n);
    const before = await p.eval<{ active: number; slots: string[] }>('__wiTest.hotbar()');
    const label = await p.eval<string>(`document.getElementById('palette-slot-bricks').getAttribute('aria-label')`);
    await p.click('#palette-slot-bricks');
    const after = await p.eval<{ active: number; slots: string[] }>('__wiTest.hotbar()');
    t.check(after.active === before.active && after.slots[after.active] === label && after.slots.every((s, i) => i === after.active || s === before.slots[i]),
      `build: the ${label} swatch sets the active slot ${after.active + 1} (${before.slots[before.active] ?? '?'} → ${after.slots[after.active] ?? '?'})`, { before, after });
    await p.key('Escape', 'Escape', 27);
    await holds(t, `document.getElementById('world-palette')?.hidden === true`, 'build: Esc closes the palette', 5000, async () => null);
  }

  // 6. A torch through the hook raises the block light beside it (block light does not depend on the time of day); the
  // spot must read below the torch's light first, or the check would pass without the torch (final review GOV-7).
  const around = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]].map(([dx, dy, dz]) => [at.x + dx!, at.y + dy!, at.z + dz!]);
  const LIT = `Math.max(...${JSON.stringify(around)}.map(([x, y, z]) => { const l = __wiTest.lightAt(x, y, z); return __wiTest.blockAt(x, y, z) === ${SMOKE_STATE.air} && l >= 0 ? l & 15 : -1; }))`;
  const dark = await p.eval<number>(LIT);
  t.check(dark < TORCH_MIN_LIGHT, `build: the block light beside (${xyz(at)}) before the torch is below ${TORCH_MIN_LIGHT}: ${dark}`, dark);
  const torch = await hookEdit(p, at, SMOKE_STATE.torch);
  t.check(torch === 'ok', `build: a torch through the hook at (${xyz(at)}): ${torch}`);
  if (await holds(t, `(${LIT}) >= ${TORCH_MIN_LIGHT}`, `build: the torch raises the block light beside it to ≥ ${TORCH_MIN_LIGHT}`, 5000, () => p.eval<number>(LIT))) {
    console.log(`  the block light beside the torch: ${dark} → ${await p.eval<number>(LIT)}`);
  }
  const unlit = await hookEdit(p, at, SMOKE_STATE.air);
  t.check(unlit === 'ok', `build: the torch broken through the hook: ${unlit}`);

  // 7. A block under water stays aimed: water through the hook across the aimed face, and the aim still reports it.
  await frames(p, 3, 'build: three frames after the torch');
  const u = await hookAim(p);
  if (!u.hit) {
    t.check(false, 'build: a block aimed for the water check', u);
    return;
  }
  const w = acrossFace(u);
  const water = await hookEdit(p, w, SMOKE_STATE.air, SMOKE_WATER_SOURCE);
  t.check(water === 'ok', `build: water through the hook at (${xyz(w)}) over the aimed (${xyz(u)}): ${water}`);
  await frames(p, 3, 'build: three frames after the water');
  const under = await hookAim(p);
  t.check(under.hit && sameVoxel(under, u), `build: the block under water is still aimed (${under.hit ? xyz(under) : 'no hit'})`, { before: u, after: under });
  if (!granted || !(await takeLock(p))) {
    console.log(`  skipped build: the outline of the block under water: ${granted ? 'the lock was not granted again' : 'headless Chrome refused the pointer lock'} (the outline shows only while locked); the headful production check covers it`);
  } else {
    await frames(p, 3, 'build: three frames after the lock');
    const shown = await hookAim(p);
    t.check(shown.hit && sameVoxel(shown, u) && shown.outline, `build: the outline object is visible around the block under water`, shown);
    await p.eval('(document.exitPointerLock(), true)');
  }
}

async function runBuild(t: Smoke): Promise<void> {
  const p = t.page;
  t.step(`build: ${BUILD_QUERY}: place and break through the hook (and the mouse when the lock is granted), the HUD's edit count, Ctrl+Z and Ctrl+Y, the palette (E, a swatch, Esc), a torch's block light, a block under water still aimed`);
  const errors0 = t.errors.length;
  try {
    await p.goto(`${p.base}${BUILD_QUERY}`, `window.__wiWorld !== undefined`);
    if (await worldRevealed(t, 'build')) {
      await p.until('window.__wiWorld.frames >= 3', 'three frames after the build reveal', 30_000);
      await buildChecks(t);
    }
  } catch (e) {
    t.check(false, `build: the step stopped: ${e instanceof Error ? e.message : String(e)}`);
  }
  t.check(t.errors.length === errors0, 'build: no page error', t.errors.slice(errors0));
}

/** The `walk` step's checks on the revealed page (spec §6.4). */
async function walkChecks(t: Smoke): Promise<void> {
  const p = t.page;
  // 1. F: walking, the feet on the ground within 3 s, their y stable.
  await p.blur();
  await p.key('f', 'KeyF', 70, 0, 'f');
  const grounded = `__wiTest.mode() === 'walk' && __wiTest.feet()?.onGround === true`;
  if (!(await holds(t, grounded, 'walk: F walks, and the feet reach the ground', WALK_GROUND_MS, async () => ({ mode: await p.eval<string>('__wiTest.mode()'), feet: await hookFeet(p) })))) return;
  const f0 = await hookFeet(p);
  await sleep(300);
  const f1 = await hookFeet(p);
  t.check(f0 !== null && f1 !== null && f1.onGround && f1.y === f0.y, `walk: the feet stay on the ground at y ${f1?.y ?? '?'}`, { f0, f1 });
  if (f1 === null) return;

  // 2. The corridor (ruling R30), then W for 4 s along it with real key input.
  const corridor = walkCorridor(f1, WALK_PATH_BLOCKS);
  const refused = await p.eval<string[]>(`(async () => {
    const out = [];
    for (const [x, y, z, s] of ${JSON.stringify(corridor.map((e) => [e.x, e.y, e.z, e.state]))}) {
      const r = await __wiTest.edit(x, y, z, s, 0);
      if (r !== 'ok') out.push(x + ', ' + y + ', ' + z + ': ' + r);
    }
    return out;
  })()`);
  t.check(refused.length === 0, `walk: the ${WALK_PATH_BLOCKS}-block stone corridor along −z through the hook (${corridor.length} edits)`, refused);
  const start = (await hookFeet(p)) ?? f1;
  const w = { key: 'w', code: 'KeyW', windowsVirtualKeyCode: 87, nativeVirtualKeyCode: 87 };
  await p.cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', ...w, text: 'w', unmodifiedText: 'w' });
  await sleep(WALK_HOLD_MS);
  await p.cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', ...w });
  await sleep(300);
  const end = await hookFeet(p);
  const moved = end === null ? 0 : hudMoved(start, end);
  if (moved > WALK_MIN_MOVE) {
    t.check(true, `walk: W for ${WALK_HOLD_MS / 1000} s moves the feet ${moved.toFixed(1)} blocks (> ${WALK_MIN_MOVE})`);
  } else {
    const gy = Math.round(start.y);
    const ahead = end === null ? null : await p.eval<number[][]>(`[1, 2, 3].map((k) => [${gy - 1}, ${gy}, ${gy + 1}].map((y) => __wiTest.blockAt(${Math.floor(end.x)}, y, ${Math.floor(end.z)} - k)))`);
    t.check(false, `walk: W for ${WALK_HOLD_MS / 1000} s moves the feet ${moved.toFixed(1)} blocks (> ${WALK_MIN_MOVE})`, { yaw: 0, start, end, ahead });
  }

  // 3. Space jumps: a page-side tracker of the feet's highest y (the HUD's 250 ms refresh would miss the 270 ms rise).
  if (!(await holds(t, grounded, 'walk: the feet on the ground before the jump', WALK_GROUND_MS, () => hookFeet(p)))) return;
  const y0 = (await hookFeet(p))?.y ?? Number.NaN;
  await p.eval(`(() => {
    const s = { max: -Infinity, run: true };
    window.__wiJump = s;
    const track = () => {
      const f = __wiTest.feet();
      if (f !== null && f.y > s.max) s.max = f.y;
      if (s.run) requestAnimationFrame(track);
    };
    requestAnimationFrame(track);
    return true;
  })()`);
  const space = { key: ' ', code: 'Space', windowsVirtualKeyCode: 32, nativeVirtualKeyCode: 32 };
  await p.cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', ...space, text: ' ', unmodifiedText: ' ' });
  await sleep(150);
  await p.cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', ...space });
  await sleep(1000);
  const top = await p.eval<number>('(window.__wiJump.run = false, window.__wiJump.max)');
  t.check(top - y0 > JUMP_MIN_RISE, `walk: Space jumps: the feet rise ${(top - y0).toFixed(2)} (> ${JUMP_MIN_RISE}) above y ${y0}`, { y0, top });

  // 4. A walking teleport: M, full screen, a click 300 px east of the arrow; once the snap clears, the feet stand on
  // heightAt('motionBlocking') (ruling R29).
  await pressM(p);
  await p.until(OVERLAY_SHOWN, 'walk: the overlay after M', 15_000);
  if (await p.eval<boolean>(WORLD_SPLIT)) {
    await p.click('#map-mode-full');
    await p.until(`!(${WORLD_SPLIT})`, 'walk: full screen through the header', 5000);
  }
  const box = await p.eval<Box>(MAP_CANVAS_BOX);
  await p.clickAt(Math.round(box.x + box.width / 2 + TELEPORT_EAST_PX), Math.round(box.y + box.height / 2));
  if (!(await holds(t, `__wiTest.lastLanding() !== null && (${OVERLAY_CLOSED})`, 'walk: a click on the map teleports and the map closes', 10_000, () => p.eval('__wiTest.lastLanding()')))) return;
  t.check(await p.eval<string>('__wiTest.mode()') === 'walk', 'walk: still walking after the teleport');
  if (!(await holds(t, `(() => { const f = __wiTest.feet(); return f !== null && !f.snapPending; })()`, 'walk: the snap clears once the column is Published', 30_000, () => hookFeet(p)))) return;
  const landing = await p.eval<{ surface: number; water: number | null; y: number }>('__wiTest.lastLanding()');
  // On land the next tick's sweep finds the ground.
  if (landing.water === null) {
    try {
      await p.until('__wiTest.feet()?.onGround === true', 'walk: on the ground after the snap', 2000);
    } catch { /* checked below */ }
  }
  const feet = await hookFeet(p);
  const height = feet === null ? null : await p.eval<number | null>(`__wiTest.heightAt(${feet.x}, ${feet.z})`);
  t.check(walkSnapOk(feet, height, landing.water),
    `walk: the walking teleport lands on heightAt('motionBlocking') ${height ?? '?'}: the snap's y ${feet?.snapY ?? '?'}${landing.water === null ? `, the feet at y ${feet?.y ?? '?'} on the ground` : ` (over water at ${landing.water}: the body sinks)`}`,
    { feet, height, landing });
}

async function runWalk(t: Smoke): Promise<void> {
  const p = t.page;
  t.step(`walk: ${WALK_QUERY}: F, the feet on the ground within 3 s, W for 4 s along a ${WALK_PATH_BLOCKS}-block stone corridor, Space jumps, a walking teleport lands on heightAt('motionBlocking')`);
  const errors0 = t.errors.length;
  try {
    await p.goto(`${p.base}${WALK_QUERY}`, `window.__wiWorld !== undefined`);
    if (await worldRevealed(t, 'walk')) {
      await p.until('window.__wiWorld.frames >= 3', 'three frames after the walk reveal', 30_000);
      await walkChecks(t);
    }
  } catch (e) {
    t.check(false, `walk: the step stopped: ${e instanceof Error ? e.message : String(e)}`);
  }
  t.check(t.errors.length === errors0, 'walk: no page error', t.errors.slice(errors0));
}

// ---------------------------------------------------------------- the saved-world steps (SP5b spec §6.5)

/** The page expression "the world page's hook is attached" (it attaches after the reveal; its parts throw until then). */
const HOOK_READY = `(() => { try { __wiTest.worldId(); return true; } catch { return false; } })()`;
/** Marks the document, so that a wait after a reload or a navigation the page starts reads the next one (`NEW_DOCUMENT`). */
const MARK_DOCUMENT = '(window.__wiSmokeOld = true, true)';
const NEW_DOCUMENT = 'window.__wiSmokeOld === undefined';
/** The page expression "the start screen's notice row holds D7's notice". */
const LOCKED_SHOWN = `(document.getElementById('start-notice')?.textContent ?? '').includes(${JSON.stringify(SMOKE_LOCKED_NOTICE)})`;

const hookPose = (p: Page): Promise<PoseRead> => p.eval<PoseRead>('__wiTest.pose()');

/**
 * Polls the page expression `pred` every 100 ms through navigations (an evaluation in a document being replaced fails
 * and is retried): the ms waited, or null after `ms`.
 */
async function polled(p: Page, pred: string, ms: number): Promise<number | null> {
  const t0 = Date.now();
  while (Date.now() - t0 <= ms) {
    const ok = await p.eval<boolean>(`(() => { try { return typeof __wiSmoke === 'object' && document.readyState === 'complete' && !!(${pred}); } catch { return false; } })()`)
      .catch(() => false);
    if (ok) return Date.now() - t0;
    await sleep(100);
  }
  return null;
}

/**
 * After the document changed: the world page revealed, its hook attached, three frames drawn and the loading screen gone;
 * false (a failed check) else.
 */
async function savedRevealed(t: Smoke, what: string): Promise<boolean> {
  const p = t.page;
  if (!(await worldRevealed(t, what))) return false;
  await p.until(HOOK_READY, `${what}: the test hook attached`, 30_000);
  await p.until('window.__wiWorld.frames >= 3', `${what}: three frames after the reveal`, 30_000);
  // The loading screen (fixed, above the Settings screen) fades out over 300 ms after the reveal and takes every click
  // until it is removed: `settings-world`'s click on the Controls tab, at once after G, otherwise lands on it.
  await p.until(`document.getElementById('loading-screen') === null`, `${what}: the loading screen removed`, 5000);
  return true;
}

/** Opens saved world `id` with the hook (`savedWorldQuery`) in the steps' page. */
async function openSaved(t: Smoke, what: string, id: string): Promise<boolean> {
  const p = t.page;
  await p.goto(`${p.base}${savedWorldQuery(id)}`, `window.__wiWorld !== undefined`);
  return savedRevealed(t, what);
}

/** `Page.reload` of the steps' page, then the world page again (D24: the reload waits for its own previous document's lock). */
async function reloadSaved(t: Smoke, what: string): Promise<boolean> {
  const p = t.page;
  await p.eval(MARK_DOCUMENT);
  await p.reload(`${NEW_DOCUMENT} && window.__wiWorld !== undefined`);
  return savedRevealed(t, what);
}

/** The states at voxels `vs`, once every one's column is Published again (−1 for a column still not Published after 30 s). */
async function blocksOnceLoaded(p: Page, vs: readonly Voxel[]): Promise<number[]> {
  const list = JSON.stringify(vs.map((v) => [v.x, v.y, v.z]));
  await p.until(`${list}.every(([x, y, z]) => __wiTest.blockAt(x, y, z) !== -1)`, 'the voxels\' columns Published', 30_000).catch(() => 0);
  return p.eval<number[]>(`${list}.map(([x, y, z]) => __wiTest.blockAt(x, y, z))`);
}

/**
 * `menus` (spec §6.5): New world with seed smoke-7 and amplified → Create → the world reveals at `/?world=<id>`; back to
 * `/`, Load world lists it first (its title names the preset and the seed) and the list's time is recorded
 * (`__wiMenuListMs`); Rename to "Smoke world draft" kept with Enter, then to "Smoke world" kept with the Save button (SP5c
 * spec §7.1, D17); Settings from the start screen opens and closes. With --shots, the start screen and New world filled
 * in are `review-start.png` and `review-new-world.png`, and the second Rename's field with Save `review-rename-save.png`
 * (SP5c spec §10.10). The new world's id, or null when Create did not reach it.
 */
async function menusChecks(t: Smoke): Promise<string | null> {
  const p = t.page;
  await p.goto(p.base, `document.getElementById('start-new') !== null`);
  // Ruling R14: the start screen scrolls when its menu is taller than the window, and keeps its card centred when it fits.
  const card = await p.eval<{ top: number; bottom: number; inner: number }>(`(() => { const r = document.getElementById('start-card').getBoundingClientRect(); return { top: r.top, bottom: r.bottom, inner: innerHeight }; })()`);
  t.check(Math.abs((card.top + card.bottom) / 2 - card.inner / 2) <= 1, `menus: the start card is centred while it fits (${card.top.toFixed(0)}-${card.bottom.toFixed(0)} px of ${card.inner})`, card);
  await reviewShot(t, SP5B_SHOTS.start);
  await p.click('#start-new');
  await p.until(`document.getElementById('new-world')?.hidden === false`, 'menus: New world', 5000);
  await p.typeInto('#new-seed', SMOKE_WORLD.seed);
  await p.choose('#new-preset', SMOKE_WORLD.preset);
  await reviewShot(t, SP5B_SHOTS.newWorld);
  await p.click('#new-create');
  const reached = await polled(p, 'window.__wiWorld !== undefined', 30_000);
  const at = await p.eval<string>('location.pathname + location.search');
  const id = createdWorldId(at);
  t.check(reached !== null && id !== null && at === `/?world=${encodeURIComponent(id)}`, `menus: Create navigates to /?world=<id> (${at})`, at);
  if (id === null || !(await worldRevealed(t, 'menus: the new world'))) return id;

  await p.goto(p.base, `document.getElementById('start-load') !== null`);
  await p.click('#start-load');
  await p.until(`document.getElementById('load-world')?.hidden === false && document.querySelector('#load-list .world-row') !== null`, 'menus: the Load world list', 10_000);
  const first = await p.eval<{ id: string | null; title: string; ms: number | null }>(`(() => {
    const row = document.querySelector('#load-list .world-row');
    return { id: row.dataset.id ?? null, title: row.querySelector('.world-title')?.textContent ?? '', ms: window.__wiMenuListMs ?? null };
  })()`);
  t.check(first.id === id && rowTitleOk(first.title), `menus: Load world lists it first: "${first.title}"`, first);
  t.check(first.ms !== null && Number.isFinite(first.ms), `menus: the list read in ${first.ms?.toFixed(1) ?? '?'} ms (__wiMenuListMs)`, first.ms);
  if (first.ms !== null) t.record(`the Load world list read in ${first.ms.toFixed(1)} ms (1 world)`);

  const row = `.world-row[data-id="${id}"]`;
  const listed = (name: string): string =>
    `document.querySelector('${row} .world-name')?.textContent === ${JSON.stringify(name)} && document.querySelector('${row} .world-name-input') === null`;
  const rowText = () => p.eval(`document.querySelector('${row}')?.textContent ?? null`);
  await p.click(`${row} .world-rename`);
  await p.until(`document.querySelector('${row} .world-name-input') !== null`, 'menus: the name as a text field', 5000);
  await p.typeInto(`${row} .world-name-input`, SMOKE_ENTER_NAME);
  await p.enter();
  await holds(t, listed(SMOKE_ENTER_NAME), `menus: Rename to "${SMOKE_ENTER_NAME}" (Enter) is listed`, 10_000, rowText);
  // SP5c spec §7.1 (D17): a second Rename, typed and kept by clicking the Save button beside the field.
  await p.click(`${row} .world-rename`);
  await p.until(`document.querySelector('${row} .world-name-input') !== null && document.querySelector('${row} .world-rename-save') !== null`,
    'menus: the name as a text field with Save', 5000);
  await p.typeInto(`${row} .world-name-input`, SMOKE_WORLD.rename);
  await reviewShot(t, SP5C_SHOTS.renameSave);
  await p.click(`${row} .world-rename-save`);
  await holds(t, `${listed(SMOKE_WORLD.rename)} && document.querySelector('${row} .world-rename-save') === null`,
    `menus: Rename to "${SMOKE_WORLD.rename}" (the Save button) is listed`, 10_000, rowText);

  await p.click('#load-back');
  await p.until(`document.getElementById('start-card')?.hidden === false`, 'menus: back to the start screen', 5000);
  await p.click('#start-settings');
  await holds(t, `document.getElementById('settings-panel')?.hidden === false`, 'menus: Settings opens over the start screen', 5000, () => p.eval(START_READ));
  await p.key('Escape', 'Escape', 27);
  await holds(t, `document.getElementById('settings-panel')?.hidden === true && document.getElementById('start-card')?.hidden === false`,
    'menus: Esc closes the Settings', 5000, () => p.eval(START_READ));
  return id;
}

/**
 * `save` (spec §6.5, §3.2): in the world, 12 edits through the hook, a place (B, Enter), F to walk, T to ×10; `flushNow()`;
 * `Page.reload` → every block, the place, the pose (within 0.01), walking and the time speed back. Then one edit and a
 * reload within 300 ms of its reply: whether the edit survived is recorded (the `pagehide` flush), never gated. The
 * edits' voxels, for `crash`.
 */
async function saveChecks(t: Smoke, id: string): Promise<Voxel[] | null> {
  const p = t.page;
  if (!(await openSaved(t, 'save', id))) return null;
  t.check(await p.eval<string | null>('__wiTest.worldId()') === id, 'save: the hook names the world');
  const cols = saveColumns(await hookPose(p));
  const edits = await p.eval<Array<{ x: number; y: number; z: number; r: string }>>(`(async () => {
    const out = [];
    for (const { x, z } of ${JSON.stringify(cols)}) {
      const top = __wiTest.heightAt(x, z);
      if (top === null) { out.push({ x, y: -1, z, r: 'not Published' }); continue; }
      out.push({ x, y: top + 2, z, r: await __wiTest.edit(x, top + 2, z, ${SMOKE_STATE.stone}, 0) });
    }
    return out;
  })()`);
  t.check(edits.length === SAVE_EDITS && edits.every((e) => e.r === 'ok'), `save: ${SAVE_EDITS} stone edits through the hook, 2 above each column's top`, edits.filter((e) => e.r !== 'ok'));
  const voxels: Voxel[] = edits.map(({ x, y, z }) => ({ x, y, z }));

  const places0 = await p.eval<number>('__wiTest.places().length');
  await p.blur();
  await p.key('b', SMOKE_KEYS.savePlace, 66, 0, 'b');
  if (!(await holds(t, `document.getElementById('place-dialog')?.hidden === false`, 'save: B opens the place dialog', 5000, () => p.eval('__wiTest.places()')))) return voxels;
  await p.enter();
  await holds(t, `__wiTest.places().length === ${places0 + 1} && document.getElementById('place-dialog')?.hidden === true`, 'save: Enter saves the place', 5000, () => p.eval('__wiTest.places()'));

  await p.blur();
  await p.key('f', SMOKE_KEYS.toggleWalk, 70, 0, 'f');
  const grounded = `__wiTest.mode() === 'walk' && __wiTest.feet()?.onGround === true`;
  if (!(await holds(t, grounded, 'save: F walks, and the feet reach the ground', 15_000, () => hookFeet(p)))) return voxels;
  // At rest before the pose is read: still on the ground 300 ms later.
  await sleep(300);
  await p.until(grounded, 'save: the feet at rest', 5000);
  await p.key('t', SMOKE_KEYS.timeSpeed, 84, 0, 't');
  await holds(t, `__wiTest.clock().speedIndex === ${SAVE_SPEED_INDEX}`, 'save: T sets the time to ×10', 5000, () => p.eval('__wiTest.clock()'));

  const pose = await hookPose(p);
  const places = await p.eval<unknown[]>('__wiTest.places()');
  const flushed = await p.eval<{ ok: boolean; flushSeq: number | null }>('__wiTest.flushNow()');
  t.check(flushed.ok && flushed.flushSeq !== null, `save: flushNow() commits (flushSeq ${flushed.flushSeq ?? '?'})`, flushed);

  if (!(await reloadSaved(t, 'save: the reload'))) return voxels;
  const back = await blocksOnceLoaded(p, voxels);
  t.check(back.every((s) => s === SMOKE_STATE.stone), `save: every one of the ${SAVE_EDITS} blocks is back after the reload`, back);
  const placesBack = await p.eval<unknown[]>('__wiTest.places()');
  t.check(sameJson(placesBack, places), `save: the place is back (${placesBack.length})`, { places, placesBack });
  await holds(t, `__wiTest.mode() === 'walk'`, 'save: walking again', 5000, () => p.eval('__wiTest.mode()'));
  const poseBack = await hookPose(p);
  t.check(poseWithin(pose, poseBack, POSE_TOL), `save: the pose is back within ${POSE_TOL}`, { pose, poseBack });
  const clock = await p.eval<{ t: number; speedIndex: number }>('__wiTest.clock()');
  t.check(clock.speedIndex === SAVE_SPEED_INDEX, `save: the time speed is back (index ${clock.speedIndex}, ×10)`, clock);

  // The `pagehide` outcome (spec §3.2): one edit, then a reload as soon as its reply is in; recorded, never gated.
  const v: Voxel = { x: voxels[0]!.x, y: voxels[0]!.y + 1, z: voxels[0]!.z };
  await p.eval(MARK_DOCUMENT);
  const r = await hookEdit(p, v, SMOKE_STATE.stone);
  const replied = Date.now();
  await p.cdp.send('Page.reload', {});
  const ms = Date.now() - replied;
  t.check(r === 'ok' && ms <= PAGEHIDE_RELOAD_MS, `save: an edit (${r}), then Page.reload ${ms} ms after its reply (≤ ${PAGEHIDE_RELOAD_MS})`, { r, ms });
  await sleep(300);
  const ready = await polled(p, `${NEW_DOCUMENT} && window.__wiWorld !== undefined`, 30_000);
  if (ready === null || !(await savedRevealed(t, 'save: the reload right after an edit'))) return voxels;
  const [kept] = await blocksOnceLoaded(p, [v]);
  t.record(`an edit, then a reload ${ms} ms after its reply: the edit was ${kept === SMOKE_STATE.stone ? 'kept (the pagehide flush committed)' : `not kept (block ${kept}: the pagehide flush did not commit)`}`);
  return voxels;
}

/**
 * `crash` (spec §6.5, §6.2): an edit, `flushNow()`, one more edit, then CDP `Page.crash`; a new target on the world:
 * it opens, and the first edit is back (whether the second came back is recorded). The new target becomes the steps'
 * page and the crashed one is closed.
 */
async function crashChecks(t: Smoke, id: string, voxels: readonly Voxel[]): Promise<void> {
  const p = t.page;
  const tabs = t.tabs;
  if (tabs === null || voxels.length < 3) {
    t.check(false, 'crash: a second target and the save step\'s voxels', { tabs: tabs !== null, voxels: voxels.length });
    return;
  }
  const a: Voxel = { x: voxels[1]!.x, y: voxels[1]!.y + 1, z: voxels[1]!.z };
  const b: Voxel = { x: voxels[2]!.x, y: voxels[2]!.y + 1, z: voxels[2]!.z };
  const ra = await hookEdit(p, a, SMOKE_STATE.stone);
  const flushed = await p.eval<{ ok: boolean; flushSeq: number | null }>('__wiTest.flushNow()');
  const rb = await hookEdit(p, b, SMOKE_STATE.stone);
  t.check(ra === 'ok' && flushed.ok && rb === 'ok', `crash: an edit (${ra}), flushNow() (flushSeq ${flushed.flushSeq ?? '?'}), one more edit (${rb})`, { ra, flushed, rb });
  let crashed = false;
  // `wire` enabled the Inspector on this target, so its crash event arrives (ruling R17 (b)).
  p.cdp.on('Inspector.targetCrashed', () => { crashed = true; });
  await Promise.race([p.cdp.send('Page.crash').catch(() => undefined), sleep(3000)]);
  for (let i = 0; i < 50 && !crashed; i++) await sleep(100);
  t.check(crashed, 'crash: CDP Page.crash crashed the page (Inspector.targetCrashed)');

  const next = await tabs.open();
  t.page = next;
  if (await openSaved(t, 'crash: a new target on the world', id)) {
    const [backA, backB] = await blocksOnceLoaded(next, [a, b]);
    t.check(backA === SMOKE_STATE.stone, 'crash: the edit before the last flush is back', backA);
    t.record(`the edit after the last flush, before Page.crash: ${backB === SMOKE_STATE.stone ? 'back (a later save committed it)' : `not back (block ${backB})`}`);
  }
  await tabs.close(p);
}

/**
 * `two tabs` (spec §6.5, D7, D24): a second target on the same `?world` shows D7's notice on the start screen; after the
 * first target closes, the second opens it; `Page.reload` of its own target reopens it; Worlds menu → Load world →
 * Play the same world in the same target opens it. The second target stays the steps' page.
 */
async function twoTabsChecks(t: Smoke, id: string): Promise<void> {
  const first = t.page;
  const tabs = t.tabs;
  if (tabs === null) {
    t.check(false, 'two tabs: a second target');
    return;
  }
  const second = await tabs.open();
  await second.goto(`${second.base}${savedWorldQuery(id)}`, 'true');
  const refused = await polled(second, `${LOCKED_SHOWN} && window.__wiWorld === undefined && document.getElementById('start-new') !== null`, 20_000);
  t.check(refused !== null, `two tabs: a second target on the same ?world shows "${SMOKE_LOCKED_NOTICE}" on the start screen${refused === null ? '' : ` (${refused} ms)`}`,
    await second.eval('({ href: location.href, notice: document.getElementById(\'start-notice\')?.textContent ?? null })').catch((e: unknown) => String(e)));
  t.check(await first.eval<boolean>(`window.__wiWorld?.revealed === true && ${HOOK_READY}`).catch(() => false), 'two tabs: the first target keeps the world');

  await tabs.close(first);
  t.page = second;
  if (!(await openSaved(t, 'two tabs: after the first target closed, the second opens the world', id))) return;
  if (!(await reloadSaved(t, 'two tabs: Page.reload of the world\'s own target reopens it'))) return;

  const p = second;
  await p.blur();
  await p.key('h', SMOKE_KEYS.help, 72);
  await p.until(`document.getElementById('world-help')?.hidden === false`, 'two tabs: the help', 5000);
  await frames(p, 2, 'two tabs: the help drawn');
  // The clicks the document receives, for the failure's detail.
  await p.eval(`(window.__wiSmokeClicks = [], document.addEventListener('click', (e) => window.__wiSmokeClicks.push(e.target.id || e.target.tagName), true), true)`);
  await p.eval(MARK_DOCUMENT);
  await p.click('#help-worlds-menu');
  const opened = `${NEW_DOCUMENT} && document.getElementById('start-load') !== null`;
  let how = 'the CDP click';
  let menu = await polled(p, opened, 5_000);
  if (menu === null) {
    // The CDP click missed once in Task 32's runs (final review GOV-12): when it never reached the button, the miss is
    // recorded and the button clicked once more with el.click() through Runtime.evaluate. A miss of both is a product bug.
    const miss = await p.eval<{ clicks: string[] | null; same: boolean }>(`({ clicks: window.__wiSmokeClicks ?? null, same: !(${NEW_DOCUMENT}),
      help: document.getElementById('world-help')?.hidden ?? null, visibility: document.visibilityState, focus: document.hasFocus() })`).catch(() => null);
    if (miss !== null && worldsMenuFallback(miss.clicks, miss.same)) {
      t.record(`two tabs: the CDP click on the help's Worlds menu did not reach it within 5 s (${JSON.stringify(miss)}); clicked again with el.click() through Runtime.evaluate`);
      await p.eval(`(document.getElementById('help-worlds-menu').click(), true)`).catch(() => false);
      how = 'el.click() through Runtime.evaluate, after the CDP click missed';
    }
    menu = await polled(p, opened, 15_000);
  }
  t.check(menu !== null, `two tabs: the help's Worlds menu opens the start screen in the same target (${how})`, await p.eval(`({
    href: location.href, clicks: window.__wiSmokeClicks ?? null, help: document.getElementById('world-help')?.hidden ?? null,
    visibility: document.visibilityState, focus: document.hasFocus(),
  })`).catch((e: unknown) => String(e)));
  if (menu === null) return;
  await p.click('#start-load');
  const play = `.world-row[data-id="${id}"] .world-play`;
  await p.until(`document.querySelector('${play}') !== null`, 'two tabs: the world in the Load world list', 10_000);
  await p.eval(MARK_DOCUMENT);
  await p.click(play);
  const reached = await polled(p, `${NEW_DOCUMENT} && window.__wiWorld !== undefined`, 15_000);
  const at = await p.eval<string>('location.pathname + location.search').catch(() => '');
  t.check(reached !== null && createdWorldId(at) === id, `two tabs: Play navigates the same target to /?world=<id> (${at})`, at);
  if (reached !== null) await worldRevealed(t, 'two tabs: Worlds menu → Play the same world in the same target');
}

/** With --shots, the viewport saved as `name` once the screen has drawn (300 ms); nothing without. */
async function reviewShot(t: Smoke, name: string): Promise<void> {
  if (t.shots === null) return;
  await sleep(300);
  t.save(name, (await t.page.capture()).png);
}

/** A place as the hook reads it (`__wiTest.places()`, `persist/saves.ts`' `Place`). */
interface PlaceRead { readonly id: string; readonly name: string; readonly colour: number; readonly x: number; readonly y: number; readonly z: number; readonly yaw: number; readonly pitch: number }

/** The Load world list's rows, in order: the id, the name, the badges. */
const LIST_ROWS = `[...document.querySelectorAll('#load-list .world-row')].map((r) => ({
  id: r.dataset.id ?? '', name: r.querySelector('.world-name')?.textContent ?? null, badges: [...r.querySelectorAll('.world-badge')].map((b) => b.textContent),
}))`;
const LIST_IDS = `[...document.querySelectorAll('#load-list .world-row')].map((r) => r.dataset.id ?? '')`;
const LOAD_NOTICE = `document.getElementById('load-notice')?.textContent ?? ''`;
/**
 * Every notice row's text, joined: the world's (`#world-notices`, class `world-notices`) and the map tool's (`.notices`;
 * a world notice shows in the tool's row while the map covers the 3D), shown or not.
 */
const ALL_NOTICES = `[...document.querySelectorAll('#world-notices, .notices')].map((n) => n.textContent).join('|')`;
/** The page expression "the world's notices are in sight (the map closed, `#world-notices` rendered) and hold `text`". */
const worldNoticeSeen = (text: string): string => `(${OVERLAY_CLOSED} && (() => { const b = document.getElementById('world-notices');
  return b !== null && b.checkVisibility() && b.textContent.includes(${JSON.stringify(text)}); })())`;
/** The page expressions "the Settings screen is shown" and "… hidden". */
const SETTINGS_SHOWN = `document.getElementById('settings-panel')?.hidden === false`;
const SETTINGS_HIDDEN = `document.getElementById('settings-panel')?.hidden === true`;
/** The focused element, for the report: its id, else its tag; and whether it sits inside the (closed) Settings screen. */
const FOCUSED = `(() => { const a = document.activeElement; return { at: a === null ? null : a.id || a.tagName, inSettings: a !== null && document.getElementById('settings-panel').contains(a) }; })()`;

type RowRead = { readonly id: string; readonly name: string | null; readonly badges: readonly string[] };

/** The world page with the hook on saved world `id`: the steps' page when it already is, else `openSaved`. */
async function onSaved(t: Smoke, what: string, id: string): Promise<boolean> {
  const here = await t.page.eval<string | null>(`(() => { try { return window.__wiWorld?.revealed === true ? __wiTest.worldId() : null; } catch { return null; } })()`).catch(() => null);
  return here === id ? true : openSaved(t, what, id);
}

/** The start screen's Load world list, read (at least one row). */
async function loadList(t: Smoke, what: string): Promise<void> {
  const p = t.page;
  await p.goto(p.base, `document.getElementById('start-load') !== null`);
  await p.click('#start-load');
  await p.until(`document.getElementById('load-world')?.hidden === false && document.querySelector('#load-list .world-row') !== null`, `${what}: the Load world list`, 10_000);
}

/** Picks `file` in the file input `id` through CDP (`DOM.setFileInputFiles`, which fires `change`). */
async function pickFile(p: Page, id: string, file: string): Promise<void> {
  const r = await p.cdp.send('Runtime.evaluate', { expression: `document.getElementById(${JSON.stringify(id)})`, returnByValue: false });
  const objectId = (r['result'] as { objectId?: string }).objectId;
  if (objectId === undefined) throw new Error(`no #${id}`);
  await p.cdp.send('DOM.setFileInputFiles', { files: [file], objectId });
  await p.cdp.send('Runtime.releaseObject', { objectId });
}

/** M, the map shown in full screen (through the header when side by side is stored), its tiles drawn. */
async function openFullMap(t: Smoke, what: string): Promise<void> {
  const p = t.page;
  await pressM(p);
  await p.until(OVERLAY_SHOWN, `${what}: the map after M`, 15_000);
  if (await p.eval<boolean>(WORLD_SPLIT)) {
    await p.click('#map-mode-full');
    await p.until(`!(${WORLD_SPLIT})`, `${what}: full screen through the header`, 5000);
  }
  await p.until(`(${MAP_DRAWN}).share > 0.5`, `${what}: the map's tiles`, 15_000).catch(() => 0);
}

/**
 * The map canvas's pixels of colour `hex` (each channel within 3) within 8 px of the view's centre moved `dx` px east and
 * `dy` px south: a place's dot (spec §3.7: filled in its colour, a white rim).
 */
function mapDotPixels(hex: string, dx: number, dy = 0): string {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return `(() => {
    const c = document.querySelector('#map-overlay .map-canvas');
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    const cx = Math.floor(c.width / 2) + ${dx}, cy = Math.floor(c.height / 2) + ${dy};
    let n = 0;
    for (let y = cy - 8; y <= cy + 8; y++) for (let x = cx - 8; x <= cx + 8; x++) {
      if (x < 0 || y < 0 || x >= c.width || y >= c.height) continue;
      const k = 4 * (y * c.width + x);
      if (Math.abs(d[k] - ${r}) <= 3 && Math.abs(d[k + 1] - ${g}) <= 3 && Math.abs(d[k + 2] - ${b}) <= 3) n++;
    }
    return n;
  })()`;
}

/** Renames row `id` of the Load world list to `name` (Rename, typed, Enter), checked as listed. */
async function renameRow(t: Smoke, id: string, name: string, what: string): Promise<boolean> {
  const p = t.page;
  const row = `.world-row[data-id="${id}"]`;
  await p.click(`${row} .world-rename`);
  await p.until(`document.querySelector('${row} .world-name-input') !== null`, `${what}: the name as a text field`, 5000);
  await p.typeInto(`${row} .world-name-input`, name);
  await p.enter();
  return holds(t, `document.querySelector('${row} .world-name')?.textContent === ${JSON.stringify(name)} && document.querySelector('${row} .world-name-input') === null`,
    `${what}: Rename to "${name}" (Enter) is listed`, 10_000, () => p.eval(`document.querySelector('${row}')?.textContent ?? null`));
}

/** Ruling R14's Load world list: a database of its own (the menu's `?enterBench=1&db=`), so the other steps' lists stay as they are. */
const SCROLL_ROWS_DB = 'wi10-smoke-rows';
/** At most this many imports to make Load world taller than the window. */
const SCROLL_ROWS_MAX = 40;

/**
 * Sets `selector`'s scrollTop to 0 and turns the wheel once over (x, y): true when its scrollTop leaves 0 within 2 s, a
 * user's scroll (a programmatic `scrollIntoView` also scrolls a box whose overflow is hidden; the wheel does not).
 */
async function wheelScrolls(p: Page, selector: string, x: number, y: number): Promise<boolean> {
  const box = `document.querySelector(${JSON.stringify(selector)})`;
  await p.eval(`void (${box}.scrollTop = 0)`);
  await p.cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none', buttons: 0 });
  await p.cdp.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x, y, deltaX: 0, deltaY: 400 });
  return (await polled(p, `${box}.scrollTop > 0`, 2000)) !== null;
}

/**
 * Ruling R14: in `SCROLL_ROWS_DB`, `file` imported (up to `SCROLL_ROWS_MAX` times) until the start screen is taller than
 * the window by 200 px; then its scrollHeight exceeds its clientHeight with Back below the fold, the wheel scrolls it,
 * Back is in the window and on top after `scrollIntoView`, and a click on it returns to the start card.
 */
async function loadScrollChecks(t: Smoke, file: string): Promise<void> {
  const p = t.page;
  await p.goto(`${p.base}?enterBench=1&db=${SCROLL_ROWS_DB}`, `document.getElementById('start-load') !== null`);
  await p.click('#start-load');
  await p.until(`document.getElementById('load-world')?.hidden === false && document.querySelector('#load-list .world-row, #load-list .world-empty') !== null`,
    'export/import: the Load world list of the scroll check', 10_000);
  const screen = `document.getElementById('start-screen')`;
  let rows = await p.eval<number>(`document.querySelectorAll('#load-list .world-row').length`);
  while (rows < SCROLL_ROWS_MAX && !(await p.eval<boolean>(`${screen}.scrollHeight > ${screen}.clientHeight + 200`))) {
    await pickFile(p, 'load-import-file', file);
    await p.until(`document.querySelectorAll('#load-list .world-row').length === ${rows + 1}`, `export/import: import ${rows + 1} into ${SCROLL_ROWS_DB}`, 15_000);
    rows++;
  }
  const m = await p.eval<{ scroll: number; client: number; backTop: number; inner: number }>(`(() => {
    const s = ${screen};
    s.scrollTop = 0;
    return { scroll: s.scrollHeight, client: s.clientHeight, backTop: document.getElementById('load-back').getBoundingClientRect().top, inner: innerHeight };
  })()`);
  t.check(m.scroll > m.client && m.backTop >= m.inner,
    `export/import: Load world with ${rows} rows is taller than the window (scrollHeight ${m.scroll} > clientHeight ${m.client}, Back at ${m.backTop.toFixed(0)} px of ${m.inner})`, m);
  t.check(await wheelScrolls(p, '#start-screen', VIEWPORT.width / 2, VIEWPORT.height / 2), 'export/import: the wheel scrolls the Load world screen',
    await p.eval(`getComputedStyle(${screen}).overflowY`));
  const back = await p.eval<{ top: number; bottom: number; inner: number; onTop: boolean }>(`(() => {
    const b = document.getElementById('load-back');
    b.scrollIntoView({ block: 'nearest' });
    const r = b.getBoundingClientRect();
    return { top: r.top, bottom: r.bottom, inner: innerHeight, onTop: document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) === b };
  })()`);
  t.check(back.top >= 0 && back.bottom <= back.inner && back.onTop, `export/import: after scrollIntoView, Back is in the window (${back.top.toFixed(0)}-${back.bottom.toFixed(0)} px of ${back.inner}) and on top`, back);
  await p.click('#load-back');
  await holds(t, `document.getElementById('start-card')?.hidden === false && document.getElementById('load-world')?.hidden === true`,
    'export/import: Back, reached by scrolling, returns to the start card', 5000, () => p.eval(START_READ));
}

/**
 * `export/import` (spec §6.5, §2.4, D15): the world reopened with the hook and its clock paused (T to "paused", so that
 * leaving it saves nothing more), `flushNow()`, then `worldHash()`; on the Load world list, Export downloads
 * `<name>.wiworld` (CDP's download behaviour, into the run's temp directory), Delete (confirmed in the notice row) takes
 * the world off the list, and Import with `DOM.setFileInputFiles` says "Imported '<name>'" and lists it under a new id;
 * that world opens with `worldHash()` equal. A second import of the same file, renamed `OLDER_WORLD`, is the world
 * `modify` marks as from an older generator (ruling P50: no tab holds it); then `loadScrollChecks` (ruling R14). The
 * two imports' ids, or null.
 */
async function exportImportChecks(t: Smoke, id: string): Promise<{ readonly imported: string; readonly older: string | null } | null> {
  const p = t.page;
  if (!(await openSaved(t, 'export/import: the world with the hook', id))) return null;
  await p.blur();
  for (let i = 0; i <= PAUSED_SPEED_INDEX && (await p.eval<number>('__wiTest.clock().speedIndex')) !== PAUSED_SPEED_INDEX; i++) {
    await p.key('t', SMOKE_KEYS.timeSpeed, 84, 0, 't');
    await sleep(100);
  }
  await holds(t, `__wiTest.clock().speedIndex === ${PAUSED_SPEED_INDEX}`, 'export/import: T pauses the clock (leaving then saves nothing more)', 5000, () => p.eval('__wiTest.clock()'));
  // At rest before the save: a walking body settles on the ground.
  await sleep(500);
  const flushed = await p.eval<{ ok: boolean; flushSeq: number | null }>('__wiTest.flushNow()');
  t.check(flushed.ok, `export/import: flushNow() commits (flushSeq ${flushed.flushSeq ?? '?'})`, flushed);
  const hash = await p.eval<string>('__wiTest.worldHash()');
  t.check(/^[0-9a-f]{16}$/.test(hash), `export/import: the world's worldHash() ${hash}`, hash);

  await p.goto(p.base, `document.getElementById('start-load') !== null`);
  await p.click('#start-load');
  const row = `.world-row[data-id="${id}"]`;
  await p.until(`document.querySelector('${row} .world-export') !== null`, 'export/import: the world in the Load world list', 10_000);
  const name = await p.eval<string>(`document.querySelector('${row} .world-name').textContent`);
  const file = join(t.downloads, exportedFile(name));
  await p.cdp.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: t.downloads }).catch(() => undefined);
  await p.click(`${row} .world-export`);
  for (let i = 0; i < 150 && !existsSync(file); i++) await sleep(100);
  const bytes = existsSync(file) ? readFileSync(file).length : 0;
  t.check(bytes > 0, `export/import: Export downloads ${exportedFile(name)} (${bytes} bytes) into the run's directory`, file);
  if (bytes === 0) return null;

  await p.click(`${row} .world-delete`);
  await p.until(`document.querySelector('#load-notice .notice-confirm') !== null`, 'export/import: Delete asks in the notice row', 5000);
  // `[id=…]`, not `#…`: the page helpers read a selector that starts with `#` as a bare id.
  await p.click('[id="load-notice"] .notice-confirm');
  if (!(await holds(t, `document.querySelector('${row}') === null && document.querySelector('#load-list .world-row, #load-list .world-empty') !== null`,
    'export/import: Delete (confirmed) takes the world off the list', 10_000, () => p.eval(LIST_ROWS)))) return null;

  const importOnce = async (what: string, known: readonly string[]): Promise<string | null> => {
    await pickFile(p, 'load-import-file', file);
    const fresh = `(${LIST_IDS}).filter((i) => !${JSON.stringify(known)}.includes(i))`;
    const ok = await holds(t, `(${LOAD_NOTICE}).includes(${JSON.stringify(importedNotice(name))}) && ${fresh}.length === 1`, what, 15_000,
      () => p.eval(`({ notice: ${LOAD_NOTICE}, rows: ${LIST_ROWS} })`));
    return ok ? (await p.eval<string[]>(fresh))[0] ?? null : null;
  };
  const imported = await importOnce(`export/import: Import with DOM.setFileInputFiles says "${importedNotice(name)}" and lists the world under a new id`, [id]);
  if (imported === null) return null;
  const title = await p.eval<string>(`document.querySelector('.world-row[data-id="${imported}"] .world-title')?.textContent ?? ''`);
  t.check(imported !== id && title.startsWith(`${name} · `) && rowTitleOk(title), `export/import: the imported row "${title}"`, { id, imported, title });

  // The Load list shot's older-generator row: the same file imported again, renamed.
  let older = await importOnce('export/import: a second Import of the file lists another world', [id, imported]);
  if (older !== null && !(await renameRow(t, older, OLDER_WORLD, 'export/import: the second import'))) older = null;

  try {
    await loadScrollChecks(t, file);
  } catch (e) {
    t.check(false, `export/import: the Load world scroll check stopped: ${e instanceof Error ? e.message : String(e)}`);
  }

  if (!(await openSaved(t, 'export/import: the imported world', imported))) return { imported, older };
  const back = await p.eval<string>('__wiTest.worldHash()');
  t.check(back === hash, `export/import: the imported world's worldHash() equals the exported world's (${back})`, { hash, back });
  return { imported, older };
}

/**
 * `places` (spec §6.5, §3.7, D12, D13), flying (a place is the camera's exact pose; walking, a place in the air would
 * fall from it): a click on the map 300 px east of the arrow takes the camera away from the `save` step's place, and a
 * look through the pointer lock (when headless Chrome grants it) turns it; B opens the dialog, the name typed and the
 * blue swatch picked (`review-place-dialog.png`), Enter keeps it with "Place saved"; a map click 150 px south of the
 * arrow moves the camera off the new place (final review GOV-11); M → the Places tab lists both, and both dots are
 * drawn, the first 300 px west and 150 px north of the arrow and the new one 150 px north (`review-map-places.png`);
 * the first place's ↗ teleports to its pose within 0.01 (`pose()`; yaw and pitch included when the look before it
 * differs from the place's, else recorded as not tested) and closes the full-screen map.
 */
async function placesChecks(t: Smoke, id: string): Promise<void> {
  const p = t.page;
  if (!(await onSaved(t, 'places: the imported world', id))) return;
  const before = await p.eval<PlaceRead[]>('__wiTest.places()');
  const first = before[0];
  if (first === undefined) {
    t.check(false, 'places: the save step\'s place came with the import', before);
    return;
  }
  if ((await p.eval<string>('__wiTest.mode()')) === 'walk') {
    await p.blur();
    await p.key('f', SMOKE_KEYS.toggleWalk, 70, 0, 'f');
  }
  if (!(await holds(t, `__wiTest.mode() === 'fly'`, 'places: flying (F)', 5000, () => p.eval('__wiTest.mode()')))) return;

  // Away from the first place: the map's click teleport, 300 px (1,200 blocks) east.
  await openFullMap(t, 'places');
  const box = await p.eval<Box>(MAP_CANVAS_BOX);
  await p.clickAt(Math.round(box.x + box.width / 2 + TELEPORT_EAST_PX), Math.round(box.y + box.height / 2));
  if (!(await holds(t, `__wiTest.lastLanding() !== null && (${OVERLAY_CLOSED})`, `places: a map click ${TELEPORT_EAST_PX} px east of the arrow teleports away from the first place`, 10_000,
    () => p.eval('__wiTest.pose()')))) return;
  await sleep(600);
  const look0 = await hookPose(p);
  let turned = false;
  if (await takeLock(p)) {
    for (let i = 1; i <= 10; i++) {
      await p.mouse('mouseMoved', VIEWPORT.width / 2 + 15 * i, VIEWPORT.height / 2 - 4 * i);
      await sleep(16);
    }
    await sleep(200);
    await p.key('Escape', 'Escape', 27);
    await sleep(200);
    const look1 = await hookPose(p);
    turned = Math.abs(look1.yaw - look0.yaw) > 1 || Math.abs(look1.pitch - look0.pitch) > 1;
  }
  t.record(turned ? 'the look turned through the pointer lock before B (the ↗ restores yaw and pitch)' : 'the look did not turn before B (no pointer lock, or no movement under it): the ↗\'s yaw and pitch are the place\'s and the camera\'s alike');

  await p.blur();
  await p.key('b', SMOKE_KEYS.savePlace, 66, 0, 'b');
  if (!(await holds(t, `document.getElementById('place-dialog')?.hidden === false`, 'places: B opens the Save place dialog', 5000, () => p.eval('__wiTest.places()')))) return;
  await p.typeInto('#place-name', SMOKE_PLACE.name);
  await p.click(`[id="place-dialog"] .place-swatch[data-colour="${SMOKE_PLACE.colour}"]`);
  t.check(await p.eval<string | null>(`document.querySelector('#place-dialog .place-swatch[data-colour="${SMOKE_PLACE.colour}"]').getAttribute('aria-pressed')`) === 'true',
    'places: the blue swatch is chosen');
  await reviewShot(t, SP5B_SHOTS.placeDialog);
  const pose = await hookPose(p);
  await p.enter();
  await holds(t, `(${WORLD_NOTICES}).includes(${JSON.stringify(SMOKE_PLACE_SAVED)}) && __wiTest.places().length === ${before.length + 1}`,
    `places: Enter keeps it, "${SMOKE_PLACE_SAVED}"`, 3000, () => p.eval(`({ notices: ${WORLD_NOTICES}, places: __wiTest.places() })`));
  const added = (await p.eval<PlaceRead[]>('__wiTest.places()')).at(-1);
  t.check(added !== undefined && added.name === SMOKE_PLACE.name && added.colour === SMOKE_PLACE.colour && poseWithin(pose, added, POSE_TOL),
    `places: the place keeps the typed name, the blue colour and the camera's pose`, { pose, added });

  // Off the new place, which sits under the arrow until the camera moves: a map click south (final review GOV-11).
  await openFullMap(t, 'places: the map, to move off the new place');
  const box2 = await p.eval<Box>(MAP_CANVAS_BOX);
  await p.clickAt(Math.round(box2.x + box2.width / 2), Math.round(box2.y + box2.height / 2 + PLACES_SHOT_SOUTH_PX));
  if (!(await holds(t, `(${OVERLAY_CLOSED}) && __wiTest.pose().z - ${pose.z} > ${PLACES_SHOT_SOUTH_PX * WORLD_MAP_BPP / 2}`,
    `places: a map click ${PLACES_SHOT_SOUTH_PX} px south of the arrow moves the camera off the new place`, 10_000, () => p.eval('__wiTest.pose()')))) return;
  await sleep(600);

  await openFullMap(t, 'places: the map again');
  await p.click('#map-tab-places');
  await holds(t, `[...document.querySelectorAll('#places-list .place-row .place-name')].map((e) => e.textContent).join('|') === ${JSON.stringify([...before.map((x) => x.name), SMOKE_PLACE.name].join('|'))}`,
    `places: the Places tab lists the ${before.length + 1} places in the order saved`, 5000, () => p.eval(`document.getElementById('places-list')?.textContent ?? null`));
  // The dots redraw with the map's overlays: one more frame for them; the shot gives the tiles 3 s for their full detail.
  await sleep(300);
  if (t.shots !== null) await sleep(3000);
  for (const d of PLACES_SHOT_DOTS) {
    const n = await p.eval<number>(mapDotPixels(d.colour, d.dx, d.dy));
    t.check(n >= 5, `places: the dot ${d.colour} is drawn ${-d.dx} px west and ${-d.dy} px north of the arrow (${n} px)`, n);
  }
  await reviewShot(t, SP5B_SHOTS.mapPlaces);

  // The ↗'s yaw and pitch mean something only when the look differs from the place's (the pointer-lock turn may not
  // happen headless; final review GOV-11): otherwise they are recorded as not tested.
  const look = await hookPose(p);
  const keys = lookDiffers(look, first) ? ['x', 'y', 'z', 'yaw', 'pitch'] : ['x', 'y', 'z'];
  if (keys.length === 3) t.record(`the look before ↗ equals "${first.name}"'s (${look.yaw}, ${look.pitch}): the ↗'s yaw and pitch are not tested`);
  await p.click(`[id="places-list"] .place-row[data-id="${first.id}"] .place-go`);
  const goal = JSON.stringify({ x: first.x, y: first.y, z: first.z, yaw: first.yaw, pitch: first.pitch });
  await holds(t, `(${OVERLAY_CLOSED}) && (() => { const a = __wiTest.pose(), b = ${goal}; return ${JSON.stringify(keys)}.every((k) => Math.abs(a[k] - b[k]) <= ${POSE_TOL}); })()`,
    `places: ↗ teleports to "${first.name}"'s pose within ${POSE_TOL} (${keys.length === 5 ? 'yaw and pitch included' : 'x, y, z; the look never left the place\'s'}) and closes the map`, 5000,
    async () => ({ place: first, pose: await hookPose(p) }));
}

/**
 * The page expression "the title the browser shows over element `el`": the nearest titled ancestor's (`el` included),
 * or null when none has one (SP5c spec §7.3).
 */
const shownTitle = (el: string): string =>
  `(() => { let e = ${el}; while (e !== null && !e.hasAttribute('title')) e = e.parentElement; return e === null ? null : e.title; })()`;

/** Ctrl+Z with the map owning, then 1 s: the field `MODIFY_EDIT.id` still reads `value` and nothing regenerates. */
async function undoInert(t: Smoke, what: string, value: string): Promise<void> {
  const p = t.page;
  const field = `document.getElementById(${JSON.stringify(MODIFY_EDIT.id)})`;
  await p.blur();
  await p.undoKey();
  await sleep(1000);
  const after = await p.eval<{ owner: string; value: string; stale: number }>(`({ owner: __wiTest.owner(), value: ${field}.value, stale: __wiTest.stale() })`);
  t.check(after.owner === 'map' && after.value === value && after.stale === 0, `${what}: Ctrl+Z with the map owning is inert (${MODIFY_EDIT.id} ${after.value}, nothing stale)`, after);
}

/**
 * `modify` (spec §6.5, §3.6, D10, D11): M; off at the open: `#map-modify` unchecked, the `density.detailAmpHi` control
 * disabled, the titles shown for it and its label holding SP5c's reminder (SP5c spec §7.3), the map's Ctrl+Z inert;
 * on: the notice row holds SP5c's Modify terrain notice (§7.2; `review-modify-notice.png`), neither title the reminder,
 * that parameter typed (4), held for the copy, "Backup saved as '<name> (before
 * the change)'" (in the tool's notice row: the map covers the 3D), then applied (Watch live then hides the map while
 * the world regenerates, and the notice must then be in sight in the world's notices, D11's 6 s; M brings the map
 * back); off again, Ctrl+Z leaves the change. Then the hook marks the second import as from an
 * older generator (`markOlderGenerator`), and the Load world list shows the copy with "automatic copy" and that world
 * with "older generator" (`review-load-world.png`).
 */
async function modifyChecks(t: Smoke, ids: { readonly imported: string; readonly older: string | null }): Promise<void> {
  const p = t.page;
  if (!(await onSaved(t, 'modify: the imported world', ids.imported))) return;
  await openFullMap(t, 'modify');
  const field = `document.getElementById(${JSON.stringify(MODIFY_EDIT.id)})`;
  t.check(await p.eval<boolean>(`document.getElementById('map-modify')?.checked === false`), 'modify: off at the open (#map-modify unchecked)');
  await p.click('#map-tab-parameters');
  if (!(await p.eval<boolean>(revealParam(field)))) throw new Error(`no parameter field #${MODIFY_EDIT.id}`);
  const v0 = await p.eval<string>(`${field}.value`);
  t.check(await p.eval<boolean>(`${field}.disabled === true`), `modify: off, the ${MODIFY_EDIT.id} control is disabled`);
  const label = `document.querySelector(${JSON.stringify(`label[for="${MODIFY_EDIT.id}"]`)})`;
  const tips = () => p.eval<{ field: string | null; label: string | null }>(`({ field: ${shownTitle(field)}, label: ${shownTitle(label)} })`);
  const off = await tips();
  t.check(off.field !== null && off.field.includes(SMOKE_MODE_OFF_TIP) && off.label !== null && off.label.includes(SMOKE_MODE_OFF_TIP),
    `modify: off, the titles shown for #${MODIFY_EDIT.id} and its label hold "${SMOKE_MODE_OFF_TIP}" (SP5c spec §7.3)`, off);
  await undoInert(t, 'modify: off', v0);

  await p.click('#map-modify');
  if (!(await holds(t, `document.getElementById('map-modify').checked === true && ${field}.disabled === false`, 'modify: on, the control enabled', 5000,
    () => p.eval(`${field}.disabled`)))) return;
  // SP5c spec §7.2 (D18): the switch's turn on shows its notice, in the tool's row while the map covers the 3D.
  await holds(t, `(${ALL_NOTICES}).includes(${JSON.stringify(SMOKE_MODIFY_ON_NOTICE)})`, `modify: on, the notice row holds "${SMOKE_MODIFY_ON_NOTICE}"`, 2000,
    () => p.eval(ALL_NOTICES));
  await reviewShot(t, SP5C_SHOTS.modifyNotice);
  const on = await tips();
  t.check(!(on.field ?? '').includes(SMOKE_MODE_OFF_TIP) && !(on.label ?? '').includes(SMOKE_MODE_OFF_TIP),
    `modify: on, neither title shown for #${MODIFY_EDIT.id} nor its label's holds the reminder`, on);
  // The copy is written in well under a second and the world then regenerates as fast: a recorder in the page notes, per
  // frame, when the notice first shows and when the stale count first rises.
  await p.eval(`(() => {
    const r = window.__wiSmokeModify = { noticeAt: null, roseAt: null, seenAt: null, done: false };
    const step = () => {
      if (r.done) return;
      const now = performance.now();
      if (r.noticeAt === null && (${ALL_NOTICES}).includes(${JSON.stringify(SMOKE_BACKUP_NOTICE)})) r.noticeAt = now;
      if (r.seenAt === null && ${worldNoticeSeen(SMOKE_BACKUP_NOTICE)}) r.seenAt = now;
      if (r.roseAt === null && __wiTest.stale() > 0) r.roseAt = now;
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
    return true;
  })()`);
  await typeParam(p, MODIFY_EDIT.id, MODIFY_EDIT.value);
  const what = `modify: on, ${MODIFY_EDIT.id} ${v0} → ${MODIFY_EDIT.value} typed`;
  const held = await holds(t, 'window.__wiSmokeModify.noticeAt !== null && window.__wiSmokeModify.roseAt !== null && __wiTest.stale() === 0',
    `${what}: "${SMOKE_BACKUP_NOTICE}", then the world regenerates and settles`, OVERLAY_APPLY_MS, () => p.eval('window.__wiSmokeModify'));
  // D11's 6 s: Watch live closes the full-screen map about 250 ms after the apply, and the notice must not stay behind in
  // the hidden tool's row: it is in sight in the world's notices, within its 6 s.
  const seen = held && await holds(t, 'window.__wiSmokeModify.seenAt !== null',
    `${what}: "${SMOKE_BACKUP_NOTICE}" in sight in the world's notices after the Watch-live close`, SMOKE_BACKUP_NOTICE_MS, () => p.eval('window.__wiSmokeModify'));
  const rec = await p.eval<{ noticeAt: number | null; roseAt: number | null; seenAt: number | null }>('(window.__wiSmokeModify.done = true, window.__wiSmokeModify)');
  if (held) {
    t.check(rec.noticeAt! <= rec.roseAt!, `${what}: the change waits for its copy (the notice ${(rec.roseAt! - rec.noticeAt!).toFixed(0)} ms before the world goes stale)`, rec);
  }
  if (seen) {
    t.check(rec.seenAt! - rec.noticeAt! < SMOKE_BACKUP_NOTICE_MS,
      `${what}: the notice in the world's notices ${(rec.seenAt! - rec.noticeAt!).toFixed(0)} ms after it showed, within its ${SMOKE_BACKUP_NOTICE_MS / 1000} s`, rec);
  }
  // Watch live (SP4c D18, on by default) hides the full-screen map while the world regenerates: M brings it back.
  if (await p.eval<boolean>(OVERLAY_CLOSED)) await openFullMap(t, 'modify: the map again');
  await p.click('#map-tab-parameters');
  await p.click('#map-modify');
  await holds(t, `document.getElementById('map-modify').checked === false && ${field}.disabled === true`, 'modify: off again', 5000, () => p.eval(`${field}.disabled`));
  await undoInert(t, 'modify: off again, the change in the history', MODIFY_EDIT.value);

  if (ids.older !== null) {
    const marked = await p.eval<string>(`__wiTest.markOlderGenerator(${JSON.stringify(ids.older)}).then(() => 'ok', (e) => String(e))`);
    t.check(marked === 'ok', `modify: the hook marks "${OLDER_WORLD}" as from an older generator`, marked);
  } else {
    t.check(false, `modify: "${OLDER_WORLD}" (export/import's second import) to mark`);
  }
  await pressM(p);
  await p.until(OVERLAY_CLOSED, 'modify: M closes the map', 5000);

  await loadList(t, 'modify');
  const rows = await p.eval<RowRead[]>(LIST_ROWS);
  const copy = rows.find((r) => r.name === SMOKE_COPY);
  t.check(copy !== undefined && copy.badges.includes(COPY_BADGE), `modify: the Load world list shows "${SMOKE_COPY}" with "${COPY_BADGE}"`, rows);
  t.check(rows.find((r) => r.id === ids.imported)?.badges.length === 0, 'modify: the world itself has no badge (today\'s generator, no copy)', rows);
  const older = rows.find((r) => r.id === ids.older);
  t.check(older !== undefined && older.badges.includes(OLDER_BADGE) && !older.badges.includes(COPY_BADGE), `modify: "${OLDER_WORLD}" shows "${OLDER_BADGE}"`, rows);
  await reviewShot(t, SP5B_SHOTS.loadWorld);
}

/**
 * `settings-world` (spec §6.5, §1.4, D9): G opens the Settings over the world (`review-settings-graphics.png`, then the
 * Controls tab, `review-settings-controls.png`); the field of view set to 80 with the arrows on the focused slider applies
 * to the camera (`fov()`), and Esc closes it. Closed by Esc, then by its Close button (the focus left on the slider, then
 * on that button, both hidden), the world's keys reach the world again (Task 28's review I1, in Chrome): T moves the day
 * speed; after Esc, H opens the help and H again closes it.
 */
async function settingsWorldChecks(t: Smoke, id: string): Promise<void> {
  const p = t.page;
  if (!(await onSaved(t, 'settings-world: the imported world', id))) return;
  if (!(await p.eval<boolean>(OVERLAY_CLOSED))) {
    await pressM(p);
    await p.until(OVERLAY_CLOSED, 'settings-world: M closes the map', 5000);
  }
  const speed = (): Promise<number> => p.eval<number>('__wiTest.clock().speedIndex');
  const tPress = async (what: string): Promise<void> => {
    const s0 = await speed();
    await p.key('t', SMOKE_KEYS.timeSpeed, 84, 0, 't');
    await holds(t, `__wiTest.clock().speedIndex === ${(s0 + 1) % (PAUSED_SPEED_INDEX + 1)}`, what, 5000, async () => ({ speedIndex: await speed(), focus: await p.eval(FOCUSED) }));
  };
  await p.blur();
  await p.key('g', SMOKE_KEYS.settings, 71, 0, 'g');
  if (!(await holds(t, SETTINGS_SHOWN, 'settings-world: G opens the Settings over the world', 5000, () => p.eval(FOCUSED)))) return;
  t.check(await p.eval<boolean>(`document.getElementById('settings-graphics').hidden === false && document.getElementById('settings-tab-graphics').getAttribute('aria-selected') === 'true'`),
    'settings-world: on the Graphics tab');
  await reviewShot(t, SP5B_SHOTS.settingsGraphics);
  await p.click('#settings-tab-controls');
  await holds(t, `document.getElementById('settings-controls').hidden === false && document.getElementById('settings-graphics').hidden === true`, 'settings-world: the Controls tab', 5000,
    () => p.eval(`document.getElementById('settings-panel').textContent`));
  await reviewShot(t, SP5B_SHOTS.settingsControls);
  await p.click('#settings-tab-graphics');

  // The field of view with real keys on the focused slider (the world handles none of them while the screen is open).
  await p.eval(`(document.getElementById('setting-fov').focus(), true)`);
  const fov0 = Number(await p.eval<string>(`document.getElementById('setting-fov').value`));
  const right = SETTINGS_FOV >= fov0;
  for (let i = 0; i < Math.abs(SETTINGS_FOV - fov0); i++) await p.key(right ? 'ArrowRight' : 'ArrowLeft', right ? 'ArrowRight' : 'ArrowLeft', right ? 39 : 37);
  await holds(t, `__wiTest.fov() === ${SETTINGS_FOV} && document.getElementById('setting-fov').value === '${SETTINGS_FOV}'`,
    `settings-world: the field of view ${fov0} → ${SETTINGS_FOV} with the arrows on the focused slider applies to the camera (fov())`, 5000,
    async () => ({ fov: await p.eval('__wiTest.fov()'), value: await p.eval(`document.getElementById('setting-fov').value`) }));
  await p.key('Escape', 'Escape', 27);
  if (!(await holds(t, SETTINGS_HIDDEN, 'settings-world: Esc closes the Settings', 5000, () => p.eval(FOCUSED)))) return;
  t.record(`after Esc the focus is on ${JSON.stringify(await p.eval(FOCUSED))}`);
  await tPress('settings-world: after Esc, T reaches the world (the day speed moves; no hidden control keeps the keys)');
  await p.key('h', SMOKE_KEYS.help, 72);
  await holds(t, `document.getElementById('world-help')?.hidden === false`, 'settings-world: after Esc, H opens the help', 5000, () => p.eval(FOCUSED));
  await p.key('h', SMOKE_KEYS.help, 72);
  await holds(t, `document.getElementById('world-help')?.hidden === true`, 'settings-world: H again closes it (review I1: a control left in the closed Settings takes no key)', 5000, () => p.eval(FOCUSED));

  await p.key('g', SMOKE_KEYS.settings, 71, 0, 'g');
  if (!(await holds(t, SETTINGS_SHOWN, 'settings-world: G opens the Settings again', 5000, () => p.eval(FOCUSED)))) return;
  await p.click('#settings-close');
  if (!(await holds(t, SETTINGS_HIDDEN, 'settings-world: its Close button closes it', 5000, () => p.eval(FOCUSED)))) return;
  t.record(`after the Close button the focus is on ${JSON.stringify(await p.eval(FOCUSED))}`);
  await tPress('settings-world: after the Close button, T reaches the world');
  t.check(await p.eval<number>('__wiTest.fov()') === SETTINGS_FOV, `settings-world: the field of view stays ${SETTINGS_FOV}`);
}

/** A box's cells and the states they must hold: [x, y, z, state] per cell of `values` placed with its min corner at `at`. */
function boxCells(at: Voxel, size: { readonly w: number; readonly h: number; readonly d: number }, values: readonly number[]): Array<[number, number, number, number]> {
  const out: Array<[number, number, number, number]> = [];
  for (let y = 0; y < size.h; y++) {
    for (let z = 0; z < size.d; z++) {
      for (let x = 0; x < size.w; x++) out.push([at.x + x, at.y + y, at.z + z, values[(y * size.d + z) * size.w + x]! >>> 8]);
    }
  }
  return out;
}

/** The page expression "every cell holds its state". */
const cellsHold = (cells: ReadonlyArray<readonly [number, number, number, number]>): string =>
  `${JSON.stringify(cells)}.every(([x, y, z, s]) => __wiTest.blockAt(x, y, z) === s)`;

/** The cells that do not hold their state, with what they read (at most 8), for a failed check's detail. */
const cellsOff = (p: Page, cells: ReadonlyArray<readonly [number, number, number, number]>): Promise<unknown> =>
  p.eval(`${JSON.stringify(cells)}.filter(([x, y, z, s]) => __wiTest.blockAt(x, y, z) !== s).slice(0, 8).map(([x, y, z, s]) => ({ x, y, z, want: s, read: __wiTest.blockAt(x, y, z) }))`);

/** The states of a box's cells as they read now (each with its own state as the one it must hold again). */
const cellsNow = async (p: Page, at: Voxel, size: { readonly w: number; readonly h: number; readonly d: number }): Promise<Array<[number, number, number, number]>> => {
  const cells = boxCells(at, size, new Array<number>(size.w * size.h * size.d).fill(0));
  const read = await p.eval<number[]>(`${JSON.stringify(cells)}.map(([x, y, z]) => __wiTest.blockAt(x, y, z))`);
  return cells.map(([x, y, z], i) => [x, y, z, read[i]!]);
};

/** The page expression "every column of footprint `f`, and the columns 16 blocks around it, is Published" (the edit gate's 3 × 3). */
const footprintLoaded = (f: Footprint): string =>
  `(() => { for (let x = ${f.x - 16}; x <= ${f.x + f.w + 15}; x += 8) for (let z = ${f.z - 16}; z <= ${f.z + f.d + 15}; z += 8) if (__wiTest.heightAt(x, z) === null) return false; return true; })()`;

/** The highest `heightAt` over footprint `f` (its first free voxel above the ground), once every column is Published; null after 30 s. */
async function groundOver(t: Smoke, what: string, f: Footprint): Promise<number | null> {
  const p = t.page;
  if (!(await holds(t, footprintLoaded(f), `${what}: the columns at (${f.x}, ${f.z}) and around them Published`, 30_000, async () => null))) return null;
  return p.eval<number>(`Math.max(...Array.from({ length: ${f.w * f.d} }, (_, i) => __wiTest.heightAt(${f.x} + i % ${f.w}, ${f.z} + Math.floor(i / ${f.w}))))`);
}

/**
 * A house built through the hook: `values` into `cells`, every cell it differs in (its air included), the wet ones last,
 * so their water finds its walls standing. Returns the refused edits, each with its `why`.
 */
async function buildHouse(p: Page, cells: ReadonlyArray<readonly [number, number, number, number]>, values: readonly number[]): Promise<string[]> {
  const all = values.map((v, i) => [...cells[i]!.slice(0, 3), v] as const);
  const order = [...all.filter((c) => (c[3]! & 255) === 0), ...all.filter((c) => (c[3]! & 255) !== 0)];
  return p.eval<string[]>(`(async () => {
    const out = [];
    for (const [x, y, z, v] of ${JSON.stringify(order)}) {
      if (__wiTest.blockAt(x, y, z) === (v >>> 8) && (v & 255) === 0) continue;
      const r = await __wiTest.edit(x, y, z, v >>> 8, v & 255);
      if (r !== 'ok') out.push(x + ',' + y + ',' + z + ': ' + r);
    }
    return out;
  })()`);
}

type ClipRead = { w: number; h: number; d: number; hash: string } | null;

/** Polls `__wiTest.clipboard()` (an async read from storage) until it holds `want`; a check either way. */
async function clipboardHolds(t: Smoke, what: string, want: { w: number; h: number; d: number; hash: string }, ms: number): Promise<boolean> {
  const p = t.page;
  const t0 = Date.now();
  let got: ClipRead = null;
  while (Date.now() - t0 <= ms) {
    got = await p.eval<ClipRead>('__wiTest.clipboard()');
    if (got !== null && sameJson(got, want)) {
      t.check(true, `${what} (${Date.now() - t0} ms)`);
      return true;
    }
    await sleep(50);
  }
  t.check(false, `${what} within ${ms / 1000} s`, { want, got });
  return false;
}

/** One wheel step down at the viewport's centre (the canvas): `turn` while placing (SP5c spec §1.1). */
async function wheelDown(p: Page): Promise<void> {
  await p.cdp.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: VIEWPORT.width / 2, y: VIEWPORT.height / 2, deltaX: 0, deltaY: 120 });
}

const modeIs = (mode: string): string => `__wiTest.selection().mode === ${JSON.stringify(mode)}`;

/**
 * Ctrl+V (`paste`) or N (`move`), then the ghost pinned at `at`, `turns` wheel steps down, and the page's confirm
 * (rulings P9: each waits for the one before it to settle). True when the confirm said 'ok' and the tool is back in
 * `select`.
 */
async function placeAndConfirm(t: Smoke, what: string, key: 'paste' | 'move', at: Voxel, turns: number): Promise<boolean> {
  const p = t.page;
  if (!(await showGhost(t, what, key, at, turns))) return false;
  const r = await p.eval<string>('__wiTest.confirmPaste()');
  t.check(r === 'ok', `${what}: the page's confirm (RMB's path): ${JSON.stringify(r)}`, r);
  return r === 'ok' && await holds(t, modeIs('select'), `${what}: back in select`, 5000, () => p.eval('__wiTest.selection()'));
}

/**
 * Ctrl+V (`paste`) or N (`move`), then the ghost pinned at `at` and `turns` wheel steps down (rulings P9: each waits
 * for the one before it to settle), each checked. False when a wait failed (the key placed nothing, or no turn).
 */
async function showGhost(t: Smoke, what: string, key: 'paste' | 'move', at: Voxel, turns: number): Promise<boolean> {
  const p = t.page;
  await p.blur();
  if (key === 'paste') await p.key('v', SMOKE_KEYS.paste, 86, 2);
  else await p.key('n', SMOKE_KEYS.move, 78, 0, 'n');
  const label = key === 'paste' ? 'Ctrl+V' : 'N';
  if (!(await holds(t, modeIs('place'), `${what}: ${label} places a ghost`, 10_000, () => p.eval('__wiTest.selection()')))) return false;
  await p.eval(`(__wiTest.placeGhost(${xyz(at)}), true)`);
  type GhostRead = { shown: boolean; anchor: [number, number, number] | null; turns: number; refusal: string | null };
  const g = await p.eval<GhostRead>('__wiTest.ghost()');
  t.check(g.shown && sameJson(g.anchor, [at.x, at.y, at.z]) && g.turns === 0 && g.refusal === null,
    `${what}: the ghost shown, pinned at (${xyz(at)}), no refusal`, g);
  for (let i = 0; i < turns; i++) await wheelDown(p);
  if (turns > 0 && !(await holds(t, `__wiTest.ghost().turns === ${turns}`, `${what}: ${turns} wheel step(s) down turn it ${turns} time(s)`, 5000, () => p.eval('__wiTest.ghost()')))) return false;
  if (turns > 0) {
    const g1 = await p.eval<GhostRead>('__wiTest.ghost()');
    t.check(sameJson(g1.anchor, [at.x, at.y, at.z]) && g1.refusal === null, `${what}: still pinned at (${xyz(at)}) once turned, no refusal`, g1);
  }
  return true;
}

/**
 * `select` (SP5c spec §10.8): in the import of the `save` step's world, a small house through the hook (planks, x-axis
 * logs, a wall torch facing east on its support, ladders facing south, one waterlogged in a closed cell, so no check
 * depends on how many water steps have run), floating 2 above the ground; Q;
 * the corners through the hook; Ctrl+C by CDP (the stored clipboard's sizes and hash); Ctrl+V, the ghost pinned, one
 * wheel step down, the page's confirm: every cell the turned house, the torch, ladders and logs by name; Ctrl+Z and
 * Ctrl+Y exact. A copy pasted 6 blocks above the ground, moved with N onto it: the source empty, the target the house,
 * one Ctrl+Z restoring both. `Page.reload`; the clipboard kept; Ctrl+V and one turn again: a paste equal to the first,
 * and its Ctrl+C the turned house's hash (its fluid included); the ghost of that clipboard shown 8 above, then Q.
 */
async function selectChecks(t: Smoke, id: string): Promise<void> {
  const p = t.page;
  if (!(await onSaved(t, 'select: the imported world', id))) return;
  if (!(await p.eval<boolean>(OVERLAY_CLOSED))) {
    await pressM(p);
    await p.until(OVERLAY_CLOSED, 'select: M closes the map', 5000);
  }
  const sites = selectSites(await hookPose(p));
  const size = SELECT_HOUSE;
  const turnedSize = { w: size.d, h: size.h, d: size.w };
  const house = selectHouse();
  const turned = turnHouse(house);

  // 1. The house through the hook, 2 above the highest ground under it (every cell it differs in, its air included).
  const g0 = await groundOver(t, 'select: the house', sites.house);
  if (g0 === null) return;
  const src: Voxel = { x: sites.house.x, y: g0 + 2, z: sites.house.z };
  const srcCells = boxCells(src, size, house);
  // Its ladder's water as a full bucket's (bit 7, small water): it rests in its closed cell. Set without bit 7 it would
  // recede at its first water step (SP7c §2.2, §3.3), and the copy below would race it.
  const built = await buildHouse(p, srcCells, house.map((v) => ((v & 255) === SMOKE_WATER_SOURCE ? ((v & ~255) | SMOKE_FULL_BUCKET) >>> 0 : v)));
  t.check(built.length === 0 && await p.eval<boolean>(cellsHold(srcCells)), `select: the ${size.w} × ${size.h} × ${size.d} house through the hook at (${xyz(src)})`,
    built.length > 0 ? built : await cellsOff(p, srcCells));

  // 2. Q, the corners through the hook, Ctrl+C by CDP: the stored clipboard is the house (its waterlogged ladder included).
  // The clipboard stores water with bit 7 cleared (SP7c D37), so its hash is the house's as `selectHouse` gives it.
  await p.blur();
  await p.key('q', SMOKE_KEYS.selectTool, 81, 0, 'q');
  if (!(await holds(t, modeIs('select'), 'select: Q turns the tool on', 5000, () => p.eval('__wiTest.selection()')))) return;
  const hi: Voxel = { x: src.x + size.w - 1, y: src.y + size.h - 1, z: src.z + size.d - 1 };
  await p.eval(`(__wiTest.select(${xyz(src)}, ${xyz(hi)}), true)`);
  const sel = await p.eval<{ corner1: unknown; corner2: unknown }>('__wiTest.selection()');
  t.check(sameJson(sel.corner1, [src.x, src.y, src.z]) && sameJson(sel.corner2, [hi.x, hi.y, hi.z]), `select: the corners (${xyz(src)}) and (${xyz(hi)}) through the hook`, sel);
  await p.key('c', SMOKE_KEYS.copy, 67, 2);
  if (!(await clipboardHolds(t, `select: Ctrl+C stores the house (${size.w} × ${size.h} × ${size.d}, hash ${cellsHash(house)})`, { ...size, hash: cellsHash(house) }, 10_000))) return;

  // 3. Ctrl+V, pinned, one turn, the page's confirm: every cell the turned house; the turned states by name.
  const gp = await groundOver(t, 'select: the paste', sites.paste);
  if (gp === null) return;
  const at: Voxel = { x: sites.paste.x, y: gp, z: sites.paste.z };
  const before = await cellsNow(p, at, turnedSize);
  const pasted = boxCells(at, turnedSize, turned);
  const h0 = await hookHistory(p);
  if (!(await placeAndConfirm(t, 'select: the paste', 'paste', at, 1))) return;
  t.check(await p.eval<boolean>(cellsHold(pasted)), `select: every one of the ${pasted.length} pasted cells is the turned house's`, await cellsOff(p, pasted));
  for (const k of ['logX', 'torchEast', 'ladderSouth'] as const) {
    const want = pasted.filter((c) => c[3] === SELECT_TURNED[k].state);
    const read = await p.eval<number[]>(`${JSON.stringify(want)}.map(([x, y, z]) => __wiTest.blockAt(x, y, z))`);
    t.check(want.length > 0 && read.every((s) => s === SELECT_TURNED[k].state), `select: the turned ${k} reads ${SELECT_TURNED[k].name} (${want.length} cell(s))`, read);
  }
  const history = () => hookHistory(p);
  t.check(sameJson(await history(), { size: h0.size + 1, redo: 0 }), `select: the paste is one block-history step (${h0.size} → ${h0.size + 1})`, await history());
  await p.blur();
  await p.undoKey();
  await holds(t, `${cellsHold(before)} && ${historyIs(h0.size, 1)}`, 'select: Ctrl+Z restores every cell the paste changed', 10_000, () => cellsOff(p, before));
  await p.redoKeyY();
  await holds(t, `${cellsHold(pasted)} && ${historyIs(h0.size + 1, 0)}`, 'select: Ctrl+Y pastes it again, exactly', 10_000, () => cellsOff(p, pasted));

  // 4. The motivating case: a copy floating 6 blocks above the ground, moved with N onto it; one Ctrl+Z restores both.
  const gf = await groundOver(t, 'select: the floating copy', sites.float);
  if (gf === null) return;
  const high: Voxel = { x: sites.float.x, y: gf + 6, z: sites.float.z };
  const low: Voxel = { x: sites.float.x, y: gf, z: sites.float.z };
  if (!(await placeAndConfirm(t, 'select: the floating copy', 'paste', high, 0))) return;
  const floating = boxCells(high, size, house);
  t.check(await p.eval<boolean>(cellsHold(floating)), `select: the copy floats at (${xyz(high)}), 6 above the ground`, await cellsOff(p, floating));
  const ground = await cellsNow(p, low, size);
  const h1 = await history();
  if (!(await placeAndConfirm(t, 'select: the move', 'move', low, 0))) return;
  const empty = boxCells(high, size, new Array<number>(house.length).fill(SMOKE_STATE.air));
  const landed = boxCells(low, size, house);
  t.check(await p.eval<boolean>(cellsHold(empty)), 'select: N empties the source (its terrain: air)', await cellsOff(p, empty));
  t.check(await p.eval<boolean>(cellsHold(landed)), `select: the house stands on the ground at (${xyz(low)})`, await cellsOff(p, landed));
  t.check(sameJson(await history(), { size: h1.size + 1, redo: 0 }), `select: the move is one block-history step (${h1.size} → ${h1.size + 1})`, await history());
  await p.blur();
  await p.undoKey();
  await holds(t, `${cellsHold(floating)} && ${cellsHold(ground)} && ${historyIs(h1.size, 1)}`, 'select: one Ctrl+Z restores both: the copy floating again, the ground as it was',
    10_000, async () => ({ source: await cellsOff(p, floating), target: await cellsOff(p, ground) }));

  // 5. A reload: the clipboard kept; Ctrl+V and one turn again paste the first paste's cells.
  const flushed = await p.eval<{ ok: boolean; flushSeq: number | null }>('__wiTest.flushNow()');
  t.check(flushed.ok, `select: flushNow() before the reload (flushSeq ${flushed.flushSeq ?? '?'})`, flushed);
  if (!(await reloadSaved(t, 'select: the reload'))) return;
  if (!(await p.eval<boolean>(OVERLAY_CLOSED))) {
    await pressM(p);
    await p.until(OVERLAY_CLOSED, 'select: M closes the map after the reload', 5000);
  }
  if (!(await clipboardHolds(t, 'select: the clipboard is kept across the reload', { ...size, hash: cellsHash(house) }, 10_000))) return;
  const ga = await groundOver(t, 'select: the paste after the reload', sites.again);
  if (ga === null) return;
  const again: Voxel = { x: sites.again.x, y: ga, z: sites.again.z };
  if (!(await placeAndConfirm(t, 'select: the paste after the reload', 'paste', again, 1))) return;
  const second = boxCells(again, turnedSize, turned);
  t.check(await p.eval<boolean>(cellsHold(second)), `select: after the reload the paste equals the first (${second.length} cells)`, await cellsOff(p, second));
  // Its Ctrl+C: the cells as pasted, fluids included, hash to the turned house's. The paste woke the ladder's water (SP7e
  // spec §6.1), which rests in its closed cell, so it does not matter how many water steps ran before the copy.
  await p.blur();
  await p.key('c', SMOKE_KEYS.copy, 67, 2);
  await clipboardHolds(t, `select: Ctrl+C of it stores the turned house (${turnedSize.w} × ${turnedSize.h} × ${turnedSize.d}, its waterlogged ladder included)`,
    { ...turnedSize, hash: cellsHash(turned) }, 10_000);

  // 6. The ghost of that clipboard, whose ladder is waterlogged, shown over the paste; nothing pasted (SP7e spec §13).
  if (!(await showGhost(t, 'select: the ghost with water', 'paste', { x: again.x, y: again.y + 8, z: again.z }, 0))) return;
  await toolTo(t, 'select: the ghost with water', 'off');
  if (t.shots !== null) await selectShots(t);
}

/** The page expression "the selection tool's label reads `text` at its start, shown". */
const selectLabel = (text: string): string =>
  `(() => { const l = document.getElementById('world-select-label'); return l !== null && !l.hidden && l.textContent.startsWith(${JSON.stringify(text)}); })()`;
/** The page expression "the label's counts are read (not 'counting…'), with at least one replaced cell". */
const COUNTED = `(() => { const m = /([\\d,]+) replaced/.exec(document.getElementById('world-select-label')?.textContent ?? ''); return m !== null && Number(m[1].replace(/,/g, '')) > 0; })()`;
const SELECT_LABEL_TEXT = `document.getElementById('world-select-label')?.textContent ?? null`;

/** Q until the selection tool is in `mode` ('off' or 'select'; Q switches between them, and from 'place' to 'off'). */
async function toolTo(t: Smoke, what: string, mode: 'off' | 'select'): Promise<boolean> {
  const p = t.page;
  for (let i = 0; i < 2; i++) {
    const was = await p.eval<string>('__wiTest.selection().mode');
    if (was === mode) break;
    await p.blur();
    await p.key('q', SMOKE_KEYS.selectTool, 81, 0, 'q');
    await p.until(`__wiTest.selection().mode !== ${JSON.stringify(was)}`, `${what}: Q`, 2000).catch(() => 0);
  }
  return holds(t, modeIs(mode), `${what}: Q leaves the tool ${mode}`, 5000, () => p.eval('__wiTest.selection()'));
}

/**
 * The camera turned to `yaw` and `pitch` (degrees) through the pointer lock: mouse moves, each measured, until both are
 * within 1°; then the lock released. False when headless Chrome refused the lock (the look unchanged).
 */
async function lookTo(p: Page, yaw: number, pitch: number): Promise<boolean> {
  if (!(await takeLock(p))) return false;
  let x = VIEWPORT.width / 2;
  let y = VIEWPORT.height / 2;
  // Degrees per pixel along x (the yaw grows to the right) and y (the pitch falls downwards), measured as it goes.
  let kx = 0.15;
  let ky = 0.15;
  for (let i = 0; i < 8; i++) {
    const now = await hookPose(p);
    const needYaw = ((((yaw - now.yaw) % 360) + 540) % 360) - 180;
    const needPitch = pitch - now.pitch;
    if (Math.abs(needYaw) <= 1 && Math.abs(needPitch) <= 1) break;
    const toX = Math.min(VIEWPORT.width - 1, Math.max(1, Math.round(x + needYaw / kx)));
    const toY = Math.min(VIEWPORT.height - 1, Math.max(1, Math.round(y - needPitch / ky)));
    if (toX === x && toY === y) break;
    const steps = Math.ceil(Math.max(Math.abs(toX - x), Math.abs(toY - y)) / 30);
    const fromX = x;
    const fromY = y;
    for (let k = 1; k <= steps; k++) {
      await p.mouse('mouseMoved', Math.round(fromX + ((toX - fromX) * k) / steps), Math.round(fromY + ((toY - fromY) * k) / steps));
      await sleep(16);
    }
    x = toX;
    y = toY;
    await sleep(150);
    const after = await hookPose(p);
    const movedYaw = ((((after.yaw - now.yaw) % 360) + 540) % 360) - 180;
    if (Math.abs(movedYaw) > 0.5 && toX !== fromX) kx = Math.abs(movedYaw / (toX - fromX));
    if (Math.abs(after.pitch - now.pitch) > 0.5 && toY !== fromY) ky = Math.abs((after.pitch - now.pitch) / (toY - fromY));
  }
  await p.eval('(document.exitPointerLock(), true)');
  await p.until('document.pointerLockElement === null', 'select shots: the lock released', 2000);
  return true;
}

/**
 * SP5c's three `select` review screenshots (spec §10.10), with --shots only, in front of the camera (`shotSites`): the
 * camera raised (flying, Space held) and turned along the axis with the clearest sight of them and at them when headless
 * Chrome grants the pointer lock, the counts (F3) hidden: the shots' house (`shotHouse`: logs,
 * ladders, a wall torch and a glass pane) built on the ground through the hook and its ladder water receded (a sim
 * tick with changes; `standingHash`), Q and its corners: the box with its label (`review-selection.png`); Ctrl+C (the
 * house as it stands), Ctrl+V and the ghost pinned 2 east, 1 down and 1 south of the house, over
 * part of it and of the ground, once its counts are read: its replaced cells and counts (`review-ghost.png`); the house
 * pasted turned once, then Ctrl+V again, turned once and pinned beside it: the turned ghost beside the pasted result
 * (`review-rotated-paste.png`); Q cancels it.
 */
async function selectShots(t: Smoke): Promise<void> {
  const p = t.page;
  if (!(await toolTo(t, 'select shots: the tool off for the look', 'off'))) return;
  // Flying, the camera rises SHOT_RISE blocks (Space held), over the hills next to it; then it looks along the axis
  // with the clearest sight of the scene SHOT_RANGE ahead (the `select` step's sites lie diagonally off its column, off
  // the line of sight), the pitch at the scene's mean ground.
  if ((await p.eval<string>('__wiTest.mode()')) === 'walk') {
    await p.blur();
    await p.key('f', SMOKE_KEYS.toggleWalk, 70, 0, 'f');
  }
  if (!(await holds(t, `__wiTest.mode() === 'fly'`, 'select shots: flying (F)', 5000, () => p.eval('__wiTest.mode()')))) return;
  const y0 = (await hookPose(p)).y;
  const space = { key: ' ', code: 'Space', windowsVirtualKeyCode: 32, nativeVirtualKeyCode: 32 };
  await p.blur();
  await p.cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', ...space, text: ' ', unmodifiedText: ' ' });
  await p.until(`__wiTest.pose().y >= ${y0 + SHOT_RISE}`, 'select shots: Space raises the camera', 3000).catch(() => 0);
  await p.cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', ...space });
  await sleep(300);
  const pose = await hookPose(p);
  t.check(pose.y > y0 + 2, `select shots: Space raises the camera from y ${y0.toFixed(1)} to ${pose.y.toFixed(1)}`, pose);
  const axes = [0, 90, 180, 270].map((a) => ({ yaw: a, sites: shotSites({ x: pose.x, z: pose.z, yaw: a }) }));
  // Per axis: the columns between the eye and each site's centre whose top stands above the sight line to 1.5 blocks
  // over that site's ground (an unloaded column counts 100).
  const scores = await p.eval<number[]>(`${JSON.stringify(axes.map((a) => [a.sites.house, a.sites.paste, a.sites.ghost]))}.map((fs) => {
    let n = 0;
    for (const f of fs) {
      const cx = f.x + f.w / 2, cz = f.z + f.d / 2;
      const g = __wiTest.heightAt(Math.floor(cx), Math.floor(cz));
      if (g === null) { n += 100; continue; }
      for (let i = 3; i <= 17; i++) {
        const k = i / 20, x = ${pose.x} + (cx - ${pose.x}) * k, z = ${pose.z} + (cz - ${pose.z}) * k;
        const h = __wiTest.heightAt(Math.floor(x), Math.floor(z));
        if (h === null) n += 100;
        else if (h > ${pose.y} + (g + 1.5 - ${pose.y}) * k) n++;
      }
    }
    return n;
  })`);
  const near = (a: number): number => Math.abs(((((a - pose.yaw) % 360) + 540) % 360) - 180);
  const best = axes.map((a, i) => ({ ...a, score: scores[i]! })).sort((a, b) => a.score - b.score || near(a.yaw) - near(b.yaw))[0]!;
  const { yaw, sites } = best;
  t.record(`select shots: the camera looks along yaw ${yaw}° (blocked sight per axis 0/90/180/270: ${scores.join('/')})`);
  const gh = await groundOver(t, 'select shots: the house', sites.house);
  const gp = await groundOver(t, 'select shots: the paste', sites.paste);
  const gg = await groundOver(t, 'select shots: the ghost', sites.ghost);
  if (gh === null || gp === null || gg === null) return;
  const pitch = shotPitch(pose.y, (gh + gp + gg) / 3);
  if (await lookTo(p, yaw, pitch)) {
    const now = await hookPose(p);
    t.record(`select shots: the look turned to yaw ${now.yaw.toFixed(1)}°, pitch ${now.pitch.toFixed(1)}° (wanted ${yaw}°, ${pitch.toFixed(1)}°) through the pointer lock`);
  } else {
    t.record(`select shots: headless Chrome refused the pointer lock: the look kept (yaw ${pose.yaw.toFixed(1)}°, pitch ${pose.pitch.toFixed(1)}°), the scene off its axis`);
  }
  // F3 hides the counts over the scene for the shots, and F3 shows them again after.
  const HUD_HIDDEN = `document.querySelector('.world-hud')?.hidden === true`;
  const hudWas = await p.eval<boolean>(HUD_HIDDEN);
  if (!hudWas) {
    await p.blur();
    await p.key('F3', 'F3', 114);
    await holds(t, HUD_HIDDEN, 'select shots: F3 hides the counts', 2000, () => p.eval(HUD_HIDDEN));
  }
  try {
    await selectScene(t, sites, { house: gh, paste: gp, ghost: gg });
  } finally {
    if (!hudWas && await p.eval<boolean>(HUD_HIDDEN)) {
      await p.blur();
      await p.key('F3', 'F3', 114);
    }
  }
}

/** The shots' scene on `sites`, each on its ground `g` (`selectShots`). */
async function selectScene(t: Smoke, sites: ReturnType<typeof shotSites>, g: { readonly house: number; readonly paste: number; readonly ghost: number }): Promise<void> {
  const p = t.page;
  const gh = g.house;
  const gp = g.paste;
  const gg = g.ghost;

  // 1. The house on the ground, Q, its corners: the box with its label.
  const size = SELECT_HOUSE;
  const house = shotHouse();
  const at: Voxel = { x: sites.house.x, y: gh, z: sites.house.z };
  const cells = boxCells(at, size, house);
  const ticked0 = await p.eval<number>('__wiTest.simTicked()');
  const built = await buildHouse(p, cells, house);
  t.check(built.length === 0 && await p.eval<boolean>(cellsHold(cells)), `select shots: the shots' house (a glass pane added) through the hook at (${xyz(at)})`,
    built.length > 0 ? built : await cellsOff(p, cells));
  // The ladder's water, set through the hook without bit 7, is permanent water no source derives (SP7c spec §2.2): it
  // recedes at its first water step (§3.3), a tick with changes. Its post is awaited before the shots, so they and
  // Ctrl+C see the house as it stands (Task 45b). A watch item: the wait ends at any post with changes, not the
  // ladder's own; were other water to move first, the copy could still hold the ladder's water (a false FAIL, never a
  // false pass), but a shot of about 1 s runs between the wait and Ctrl+C while the recede needs about 5 ticks.
  if (!(await holds(t, `__wiTest.simTicked() > ${ticked0}`, `select shots: the sim ticked the house's ladder water (simTicked() above ${ticked0})`, SIM_TICKED_MS,
    () => p.eval('__wiTest.simTicked()')))) return;
  if (!(await toolTo(t, 'select shots: the selection', 'select'))) return;
  const hi: Voxel = { x: at.x + size.w - 1, y: at.y + size.h - 1, z: at.z + size.d - 1 };
  await p.eval(`(__wiTest.select(${xyz(at)}, ${xyz(hi)}), true)`);
  if (!(await holds(t, selectLabel(`Selection ${size.w} × ${size.h} × ${size.d}`), `select shots: the label reads "Selection ${size.w} × ${size.h} × ${size.d} …"`, 5000,
    () => p.eval(SELECT_LABEL_TEXT)))) return;
  await reviewShot(t, SP5C_SHOTS.selection);

  // 2. Ctrl+C; Ctrl+V and the ghost over part of the house and the ground: its replaced cells and counts.
  await p.blur();
  await p.key('c', SMOKE_KEYS.copy, 67, 2);
  const standing = standingHash((await cellsNow(p, at, size)).map((c) => c[3]));
  if (!(await clipboardHolds(t, `select shots: Ctrl+C stores the shots' house as it stands, its ladder water receded (hash ${standing})`, { ...size, hash: standing }, 10_000))) return;
  const over: Voxel = { x: at.x + 2, y: at.y - 1, z: at.z + 1 };
  if (!(await showGhost(t, 'select shots: the ghost', 'paste', over, 0))) return;
  if (!(await holds(t, COUNTED, 'select shots: the ghost\'s counts read, some cells replaced', 10_000, () => p.eval(SELECT_LABEL_TEXT)))) return;
  await sleep(500);
  await reviewShot(t, SP5C_SHOTS.ghost);
  if (!(await toolTo(t, 'select shots: the ghost cancelled', 'off'))) return;
  if (!(await toolTo(t, 'select shots: the tool on again', 'select'))) return;

  // 3. The house pasted turned once; the same, turned, as a ghost beside it.
  const turned = turnHouse(house);
  const turnedSize = { w: size.d, h: size.h, d: size.w };
  const pasteAt: Voxel = { x: sites.paste.x, y: gp, z: sites.paste.z };
  if (!(await placeAndConfirm(t, 'select shots: the turned paste', 'paste', pasteAt, 1))) return;
  const pasted = boxCells(pasteAt, turnedSize, turned);
  t.check(await p.eval<boolean>(cellsHold(pasted)), `select shots: the turned house pasted at (${xyz(pasteAt)})`, await cellsOff(p, pasted));
  const ghostAt: Voxel = { x: sites.ghost.x, y: gg, z: sites.ghost.z };
  if (!(await showGhost(t, 'select shots: the turned ghost', 'paste', ghostAt, 1))) return;
  await holds(t, `(${SELECT_LABEL_TEXT} ?? '').includes(' replaced')`, 'select shots: the turned ghost\'s counts read', 10_000, () => p.eval(SELECT_LABEL_TEXT));
  await sleep(500);
  await reviewShot(t, SP5C_SHOTS.rotatedPaste);
  await toolTo(t, 'select shots: the turned ghost cancelled', 'off');
}

/** SP5b's saved-world steps (spec §6.5), in order, on the world `menus` creates; then SP5c's `select` (spec §10.8). */
async function runSaved(t: Smoke): Promise<void> {
  t.step(`menus: New world (seed ${SMOKE_WORLD.seed}, ${SMOKE_WORLD.preset}) → Create → /?world=<id>; Load world lists it first, the list's time; Rename; Settings from the start screen`);
  let errors0 = t.errors.length;
  let id: string | null = null;
  try {
    id = await menusChecks(t);
  } catch (e) {
    t.check(false, `menus: the step stopped: ${e instanceof Error ? e.message : String(e)}`);
  }
  t.check(t.errors.length === errors0, 'menus: no page error', t.errors.slice(errors0));

  t.step(`save: ${SAVE_EDITS} edits, a place, walking, ×10; flushNow(); a reload brings all back; an edit and a reload within ${PAGEHIDE_RELOAD_MS} ms (recorded)`);
  errors0 = t.errors.length;
  let voxels: Voxel[] | null = null;
  try {
    if (id === null) t.check(false, 'save: the world menus created');
    else voxels = await saveChecks(t, id);
  } catch (e) {
    t.check(false, `save: the step stopped: ${e instanceof Error ? e.message : String(e)}`);
  }
  t.check(t.errors.length === errors0, 'save: no page error', t.errors.slice(errors0));

  t.step('crash: an edit, flushNow(), one more edit, Page.crash; a new target opens the world with the first edit');
  errors0 = t.errors.length;
  try {
    if (id === null || voxels === null) t.check(false, 'crash: the world and the save step\'s voxels');
    else await crashChecks(t, id, voxels);
  } catch (e) {
    t.check(false, `crash: the step stopped: ${e instanceof Error ? e.message : String(e)}`);
  }
  t.check(t.errors.length === errors0, 'crash: no page error', t.errors.slice(errors0));

  t.step('two tabs: a second target is refused with the notice, opens the world once the first closes; a reload and Worlds menu → Play reopen it');
  errors0 = t.errors.length;
  try {
    if (id === null) t.check(false, 'two tabs: the world menus created');
    else await twoTabsChecks(t, id);
  } catch (e) {
    t.check(false, `two tabs: the step stopped: ${e instanceof Error ? e.message : String(e)}`);
  }
  t.check(t.errors.length === errors0, 'two tabs: no page error', t.errors.slice(errors0));

  t.step('export/import: Export downloads the world, Delete, Import with DOM.setFileInputFiles; worldHash() equal');
  errors0 = t.errors.length;
  let ids: { readonly imported: string; readonly older: string | null } | null = null;
  try {
    if (id === null) t.check(false, 'export/import: the world menus created');
    else ids = await exportImportChecks(t, id);
  } catch (e) {
    t.check(false, `export/import: the step stopped: ${e instanceof Error ? e.message : String(e)}`);
  }
  t.check(t.errors.length === errors0, 'export/import: no page error', t.errors.slice(errors0));

  t.step(`places: B saves "${SMOKE_PLACE.name}", the Places tab lists it, ↗ teleports to a place's pose`);
  errors0 = t.errors.length;
  try {
    if (ids === null) t.check(false, 'places: the imported world');
    else await placesChecks(t, ids.imported);
  } catch (e) {
    t.check(false, `places: the step stopped: ${e instanceof Error ? e.message : String(e)}`);
  }
  t.check(t.errors.length === errors0, 'places: no page error', t.errors.slice(errors0));

  t.step('modify: off, the controls disabled and Ctrl+Z inert; on, a terrain change keeps a backup copy, listed');
  errors0 = t.errors.length;
  try {
    if (ids === null) t.check(false, 'modify: the imported world');
    else await modifyChecks(t, ids);
  } catch (e) {
    t.check(false, `modify: the step stopped: ${e instanceof Error ? e.message : String(e)}`);
  }
  t.check(t.errors.length === errors0, 'modify: no page error', t.errors.slice(errors0));

  t.step(`settings-world: G opens, FOV ${SETTINGS_FOV} applies, Esc closes; the world's keys work after each close`);
  errors0 = t.errors.length;
  try {
    if (ids === null) t.check(false, 'settings-world: the imported world');
    else await settingsWorldChecks(t, ids.imported);
  } catch (e) {
    t.check(false, `settings-world: the step stopped: ${e instanceof Error ? e.message : String(e)}`);
  }
  t.check(t.errors.length === errors0, 'settings-world: no page error', t.errors.slice(errors0));

  t.step('select: a house through the hook; Q, the corners, Ctrl+C; Ctrl+V, one turn, the paste by name; Ctrl+Z, Ctrl+Y; N moves a floating copy onto the ground; a reload, Ctrl+V again');
  errors0 = t.errors.length;
  const select0 = Date.now();
  try {
    if (ids === null) t.check(false, 'select: the imported world');
    else await selectChecks(t, ids.imported);
  } catch (e) {
    t.check(false, `select: the step stopped: ${e instanceof Error ? e.message : String(e)}`);
  }
  t.record(`the select step took ${((Date.now() - select0) / 1000).toFixed(1)} s`);
  t.check(t.errors.length === errors0, 'select: no page error', t.errors.slice(errors0));
}

// ---------------------------------------------------------------- the caves step (SP6a spec §10.9, §10.10)

/** The X-ray strip as it reads (`#world-xray-strip`): hidden or not and its line; null without one. */
const STRIP_READ = `(() => { const s = document.getElementById('world-xray-strip'); return s === null ? null : { hidden: s.hidden, text: s.querySelector('.world-xray-line')?.textContent ?? '' }; })()`;
/** The page expression "the strip is shown (or hidden) with the line `text`". */
const stripIs = (shown: boolean, text: string): string =>
  `(() => { const s = ${STRIP_READ}; return s !== null && s.hidden === ${!shown} && s.text === ${JSON.stringify(text)}; })()`;
/** The night-vision setting as stored (`SETTINGS_KEY`), and the Settings' checkbox (null without the panel). */
const NIGHT_VISION_STORED = `(() => { try { return JSON.parse(localStorage.getItem(${JSON.stringify(SETTINGS_KEY)}) ?? '{}').nightVision === true; } catch { return false; } })()`;
const NIGHT_VISION_BOX = `document.getElementById('setting-night-vision')?.checked ?? null`;
/** The Caves tab's band line and its two sliders' values (null before the tab mounts). */
const CAVES_READ = `(() => {
  const band = document.getElementById('map-caves-band');
  const low = document.getElementById('map-caves-low');
  const high = document.getElementById('map-caves-high');
  return band === null || low === null || high === null ? null : { band: band.textContent, low: Number(low.value), high: Number(high.value), focus: document.activeElement?.id ?? null };
})()`;
interface CavesRead { readonly band: string; readonly low: number; readonly high: number; readonly focus: string | null }
/** The world map's side-panel tabs, in order (their button ids). */
const OVERLAY_TABS = `[...document.querySelectorAll('#map-overlay .map-tabs [role="tab"]')].map((b) => b.id)`;

/** The RGB at page point (x, y) of a capture. */
function pixelAt(c: { readonly width: number; readonly rgba: Uint8Array }, x: number, y: number): number[] {
  const i = (y * c.width + x) * 4;
  return [c.rgba[i]!, c.rgba[i + 1]!, c.rgba[i + 2]!];
}

/** Opens a `caves` page at `query` (the viewport `VIEWPORT`): the reveal and three frames; false when it did not reveal. */
async function openCavePage(t: Smoke, query: string, what: string): Promise<boolean> {
  const p = t.page;
  await p.goto(`${p.base}${query}`, `window.__wiWorld !== undefined`);
  if (!(await worldRevealed(t, what))) return false;
  await p.until('window.__wiWorld.frames >= 3', `three frames after the ${what} reveal`, 30_000);
  return true;
}

/** A plain key of the key map's (`SMOKE_KEYS`), the focus moved out of every field first (the world's keys). */
async function worldKey(p: Page, key: string, code: string, keyCode: number): Promise<void> {
  await p.blur();
  await p.key(key, code, keyCode, 0, key.length === 1 ? key : undefined);
}

/** G opens the Settings: the night-vision checkbox reads `want`; Esc closes it. */
async function nightVisionBox(t: Smoke, want: boolean, what: string): Promise<void> {
  const p = t.page;
  await worldKey(p, 'g', SMOKE_KEYS.settings, 71);
  if (!(await holds(t, SETTINGS_SHOWN, `caves: G opens the Settings (${what})`, 5000, () => p.eval(FOCUSED)))) return;
  const box = await p.eval<boolean | null>(NIGHT_VISION_BOX);
  t.check(box === want, `caves: ${what}: the Settings' "Night vision (L)" checkbox is ${want ? 'checked' : 'unchecked'}`, box);
  await p.key('Escape', 'Escape', 27);
  await holds(t, SETTINGS_HIDDEN, `caves: Esc closes the Settings (${what})`, 5000, () => p.eval(FOCUSED));
}

/**
 * The `caves` step's checks (spec §10.9), on `cavesStepQuery()`'s page: X shows the strip at every depth and hides the
 * sky and the terrain (the sky pixel, sky before X, reads the clear colour after), and the HUD gains the strip's line;
 * PageDown makes the band 32 blocks around the eye; Home restores every depth; X again hides the strip. L turns night
 * vision on ("Night vision on"), the Settings checkbox follows, it is stored and survives a reload; L turns it off
 * again. M, side by side: the Caves tab follows Presets in the world's map; "Cave slice" opens the Density tab with the
 * horizontal `caves` field (its 128² slice, in view, nothing scrolled); "Cave parameters" shows the cave leaf, a change of it regenerates live
 * (the stale count rises, then falls to 0) and Ctrl+Z restores it; with the Lowest y slider focused at 0, PageDown
 * moves only the slider (the band follows the slider; a PageDown the world took would give 8 lower, kept 32 wide).
 * Then at the narrow split window (`CAVES_NARROW_VIEWPORT`, the panel stacked under the map), "Cave slice" shows the
 * drawer in the window below the side panel and the slice in view under the stacked tree and form (`SLICE_IN_VIEW`),
 * and "Cave parameters" still works with the drawer open (`PANES_APART`).
 */
async function cavesChecks(t: Smoke): Promise<void> {
  const p = t.page;
  if (!(await openCavePage(t, cavesStepQuery(), 'caves: the entrance pose'))) return;
  t.check(await p.eval<boolean>(stripIs(false, XRAY_ALL_TEXT)), 'caves: the X-ray strip is hidden at the start', await p.eval(STRIP_READ));
  if (await p.eval<boolean>(NIGHT_VISION_STORED)) {
    t.check(false, 'caves: night vision is off at the start (the stored setting)');
    return;
  }

  // X: the strip at every depth; the sky dome and the terrain hidden, the clear colour behind (spec §5.3).
  const sky = (c: { readonly width: number; readonly rgba: Uint8Array }): number[] => pixelAt(c, XRAY_SKY_PIXEL.x, XRAY_SKY_PIXEL.y);
  const before = sky(await p.capture());
  t.check(!clearColour(before), `caves: before X the sky pixel (${XRAY_SKY_PIXEL.x}, ${XRAY_SKY_PIXEL.y}) is not the clear colour (the sky: rgb ${before.join(', ')})`, before);
  await worldKey(p, 'x', SMOKE_KEYS.xray, 88);
  await holds(t, stripIs(true, XRAY_ALL_TEXT), `caves: X shows the strip "${XRAY_ALL_TEXT}"`, 5000, () => p.eval(STRIP_READ));
  await frames(p, 3, 'caves: three frames with the X-ray on');
  const after = sky(await p.capture());
  t.check(clearColour(after), `caves: X hides the sky and the terrain: the sky pixel reads the clear colour #0b0e14 (rgb ${after.join(', ')}, ± ${XRAY_CLEAR_TOL})`, after);
  await holds(t, `(${HUD_TEXT}).split('\\n').includes(${JSON.stringify(XRAY_ALL_TEXT)})`, 'caves: the F3 HUD shows the strip\'s line while the X-ray is on', 5000, () => p.eval(HUD_TEXT));

  // PageDown: the band of 32 blocks around the eye; Home: every depth again.
  const eyeY = (await hookPose(p)).y;
  await worldKey(p, 'PageDown', SMOKE_KEYS.xrayDown, 34);
  await holds(t, `(${STRIP_READ})?.text !== ${JSON.stringify(XRAY_ALL_TEXT)}`, 'caves: PageDown changes the strip\'s band', 5000, () => p.eval(STRIP_READ));
  const stepped = (await p.eval<{ hidden: boolean; text: string } | null>(STRIP_READ))?.text ?? '';
  t.check(firstStepBandOk(parseStripBand(stepped), eyeY), `caves: the first PageDown gives 32 blocks around the eye (y ${eyeY}): "${stepped}"`, stepped);
  await worldKey(p, 'Home', SMOKE_KEYS.xrayAll, 36);
  await holds(t, stripIs(true, XRAY_ALL_TEXT), 'caves: Home restores every depth ("all")', 5000, () => p.eval(STRIP_READ));
  await worldKey(p, 'x', SMOKE_KEYS.xray, 88);
  await holds(t, stripIs(false, XRAY_ALL_TEXT), 'caves: X again turns the X-ray off (the strip hidden)', 5000, () => p.eval(STRIP_READ));

  // L: night vision on, followed by the Settings checkbox, stored and kept across a reload; L again turns it off.
  await worldKey(p, 'l', SMOKE_KEYS.nightVision, 76);
  await holds(t, `(${WORLD_NOTICES}).includes('Night vision on')`, 'caves: L turns night vision on ("Night vision on")', 5000, () => p.eval(WORLD_NOTICES));
  t.check(await p.eval<boolean>(NIGHT_VISION_STORED), 'caves: night vision is stored on (wi.world.settings)');
  await nightVisionBox(t, true, 'after L');
  await p.reload('window.__wiWorld !== undefined');
  if (!(await worldRevealed(t, 'caves: the reload'))) return;
  await p.until('window.__wiWorld.frames >= 3', 'three frames after the caves reload', 30_000);
  await nightVisionBox(t, true, 'after a reload');
  await worldKey(p, 'l', SMOKE_KEYS.nightVision, 76);
  await holds(t, `(${WORLD_NOTICES}).includes('Night vision off')`, 'caves: L again turns night vision off ("Night vision off")', 5000, () => p.eval(WORLD_NOTICES));
  await nightVisionBox(t, false, 'after L again');

  // The world's map, side by side at the overlay steps' 1920 × 1080, where the panel sits beside the map; the narrow
  // window, where it stacks under the map, follows the slider check.
  await setViewport(p, OVERLAY_VIEWPORT.width, OVERLAY_VIEWPORT.height);
  await pressM(p);
  await p.until(OVERLAY_SHOWN, 'caves: the overlay after M', 15_000);
  if (!(await p.eval<boolean>(WORLD_SPLIT))) {
    await p.click('#map-mode-split');
    await p.until(WORLD_SPLIT, 'caves: side by side', 5000);
  }
  t.check(await p.eval<boolean | null>(PANEL_BESIDE) === true, 'caves: side by side, the panel sits beside the map', await p.eval<boolean | null>(PANEL_BESIDE));
  const tabs = await p.eval<string[]>(OVERLAY_TABS);
  t.check(tabs.indexOf('map-tab-caves') === tabs.indexOf('map-tab-presets') + 1 && tabs.includes('map-tab-presets'), `caves: the world's map has the Caves tab after Presets (${tabs.join(', ')})`, tabs);
  await p.click('#map-tab-caves');
  await holds(t, `(${CAVES_READ})?.band === ${JSON.stringify(XRAY_ALL_TEXT)} && document.getElementById('map-caves-xray').checked === false`,
    'caves: the Caves tab shows every depth with the X-ray off', 5000, () => p.eval(CAVES_READ));

  // Cave slice: the Density tab with the horizontal caves field, its 128² slice (admitted at 256 blocks, SP6a §7.4).
  // Side by side the slice cell is already in view: its scroll into view moves nothing (the SP6a user's check, R32 c).
  const scrolls0 = await p.eval<Record<string, number | null>>(PAGE_SCROLLS);
  await p.click('#map-caves-slice');
  await holds(t, `${DENSITY_SHOWN} && document.querySelector(${JSON.stringify(SV_FIELD)}).value === 'caves' && document.querySelector(${JSON.stringify(SV_PLANE)}).value === 'horizontal'`,
    'caves: "Cave slice" opens the Density tab with the horizontal caves field', 5000, () => p.slice());
  await holds(t, Page.fresh(128), 'caves: the cave slice draws its 128² slice', 60_000, () => p.slice());
  const scrolls1 = await p.eval<Record<string, number | null>>(PAGE_SCROLLS);
  const wideSlice = await p.eval<SliceInView | null>(SLICE_IN_VIEW);
  t.check(wideSlice !== null && wideSlice.inView && scrolls1['document'] === scrolls0['document'] && scrolls1['map'] === scrolls0['map'] && scrolls1['drawer'] === 0 && scrolls1['slice'] === 0,
    'caves: side by side "Cave slice" shows the slice without scrolling the page, the drawer or the slice cell', { before: scrolls0, after: scrolls1, slice: wideSlice });

  // Cave parameters: the cave leaf shown; a change applies live, and Ctrl+Z restores it.
  await p.click('#map-tab-caves');
  await p.click('#map-caves-params');
  await holds(t, `document.getElementById('map-tab-parameters').getAttribute('aria-selected') === 'true' && document.getElementById(${JSON.stringify(CAVE_EDIT.id)})?.offsetParent != null`,
    `caves: "Cave parameters" opens Parameters at ${CAVE_EDIT.id.slice(3)}`, 5000, () => p.eval(`document.getElementById(${JSON.stringify(CAVE_EDIT.id)})?.value ?? null`));
  const v0 = await p.eval<string>(`document.getElementById(${JSON.stringify(CAVE_EDIT.id)})?.value ?? ''`);
  await liveEdit(t, `caves: ${CAVE_EDIT.id.slice(3)} ${v0} → ${CAVE_EDIT.value} typed`, () => typeParam(p, CAVE_EDIT.id, CAVE_EDIT.value));
  await liveEdit(t, 'caves: Ctrl+Z', async () => {
    await p.blur();
    await p.undoKey();
  });
  t.check(await p.eval<string>(`document.getElementById(${JSON.stringify(CAVE_EDIT.id)})?.value ?? ''`) === v0, `caves: Ctrl+Z puts ${CAVE_EDIT.id.slice(3)} back to ${v0}`);

  // PageDown on a focused band slider moves only the slider.
  await p.click('#map-tab-caves');
  await p.eval(`(() => { const e = document.getElementById('map-caves-low'); e.value = '${SLIDER_LOW_START}'; e.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
  const fromText = xrayStripText(SLIDER_LOW_START, 319);
  await holds(t, `(${CAVES_READ})?.band === ${JSON.stringify(fromText)} && (${STRIP_READ})?.text === ${JSON.stringify(fromText)}`,
    `caves: Lowest y at ${SLIDER_LOW_START} gives the band ${SLIDER_LOW_START} … 319 (the tab and the world's strip)`, 5000, async () => ({ tab: await p.eval(CAVES_READ), strip: await p.eval(STRIP_READ) }));
  await p.eval(`(document.getElementById('map-caves-low').focus(), true)`);
  await p.key('PageDown', SMOKE_KEYS.xrayDown, 34);
  // The world's keys act in the keydown, before the slider's own step: once the slider moved, a world step would show.
  await holds(t, `(${CAVES_READ})?.low < ${SLIDER_LOW_START}`, 'caves: PageDown on the focused Lowest y steps the slider', 5000, () => p.eval(CAVES_READ));
  const slid = await p.eval<CavesRead | null>(CAVES_READ);
  const worldBand = (await p.eval<{ hidden: boolean; text: string } | null>(STRIP_READ))?.text ?? '';
  const want = slid === null ? '' : xrayStripText(slid.low, 319);
  t.check(slid !== null && slid.focus === 'map-caves-low' && slid.low < SLIDER_LOW_START && slid.high === 319 && slid.band === want && worldBand === want,
    `caves: side by side, PageDown on the focused Lowest y moves only the slider (${SLIDER_LOW_START} → ${slid?.low ?? '?'}; the band "${worldBand}", not the world's step to −8 … 311)`, { slid, worldBand });
  await p.blur();
  await p.click('#map-caves-all');
  await holds(t, `(${STRIP_READ})?.text === ${JSON.stringify(XRAY_ALL_TEXT)}`, 'caves: All depths restores every depth', 5000, () => p.eval(STRIP_READ));

  // The narrow split window (the SP6a user's check, finding 2; the user's was 1,687 px): the map half stacks its panel
  // under the map. "Cave slice" scrolls the drawer into view, then the slice cell inside the drawer, under the stacked
  // tree and form (R32 c); the side panel's rows stay above the drawer and its tabs stay clickable, so "Cave
  // parameters" works after it. The drawer shows Spline while the window narrows, so the Density tab comes back at a
  // width it was not laid out for (the first open of the user's case).
  const { width: nw, height: nh } = CAVES_NARROW_VIEWPORT;
  await p.eval(`(document.getElementById('map-drawer-tab-spline').click(), true)`);
  await setViewport(p, nw, nh);
  await holds(t, `${PANEL_BESIDE} === false`, `caves: at a ${nw} × ${nh} window the panel stacks under the map`, 5000, () => p.eval(PANEL_BESIDE));
  await p.click('#map-tab-caves');
  await p.click('#map-caves-slice');
  await holds(t, `${DENSITY_SHOWN} && document.querySelector(${JSON.stringify(SV_FIELD)}).value === 'caves' && document.querySelector(${JSON.stringify(SV_PLANE)}).value === 'horizontal'`,
    `caves: at ${nw} px "Cave slice" opens the Density tab with the horizontal caves field`, 5000, () => p.slice());
  await sleep(300);
  // Both reads are pure; panesApart's tab check scrolls the page last.
  const sliceShown = await p.eval<SliceInView | null>(SLICE_IN_VIEW);
  const sliced = await panesApart(p);
  t.check(sliced !== null && sliced.apart && sliced.tabHit && sliced.drawerInView,
    `caves: at ${nw} px "Cave slice" shows the drawer in the window, below the stacked side panel, whose Caves tab is clickable`, sliced);
  t.check(sliceShown !== null && sliceShown.inView, `caves: at ${nw} px "Cave slice" scrolls the slice into view, under the stacked tree and form`, sliceShown);
  await p.click('#map-tab-caves');
  await p.click('#map-caves-params');
  await holds(t, `document.getElementById('map-tab-parameters').getAttribute('aria-selected') === 'true' && document.getElementById(${JSON.stringify(CAVE_EDIT.id)})?.offsetParent != null`,
    `caves: at ${nw} px "Cave parameters" opens Parameters at ${CAVE_EDIT.id.slice(3)} with the drawer open`, 5000, () => p.eval(PANES_APART));
  await sleep(300);
  const listed = await panesApart(p);
  t.check(listed !== null && listed.apart && listed.tabHit,
    `caves: at ${nw} px the Parameters list stays above the open drawer, its tab clickable`, listed);
  await setViewport(p, OVERLAY_VIEWPORT.width, OVERLAY_VIEWPORT.height);
  await pressM(p);
  await p.until(OVERLAY_CLOSED, 'caves: M closes the map', 10_000);
  await setViewport(p, VIEWPORT.width, VIEWPORT.height);
}

/** The X-ray strip's two legends' labels in order, each null while hidden (null without the strip). */
const STRIP_LEGENDS = `(() => {
  const s = document.getElementById('world-xray-strip');
  if (s === null) return null;
  const [kinds, biomes] = s.querySelectorAll('.world-xray-legend');
  const labels = (l) => (l === undefined || l.hidden ? null : [...l.querySelectorAll('.world-xray-key')].map((k) => k.textContent));
  return { kinds: labels(kinds), biomes: labels(biomes) };
})()`;
/**
 * The page expression "the strip is shown at every depth in colour mode `mode` (SP6b spec §7.3): its line ends '· by
 * cave type' (0) or '· by cave biome' (1), and only that mode's legend shows: the ten kinds' then Flooded and Lava
 * (`XRAY_KIND_LEGEND_SIZE`), or the five biomes' then Flooded and Lava in order (`XRAY_BIOME_LEGEND`)".
 */
const stripInMode = (mode: 0 | 1): string => `(() => {
  const l = ${STRIP_LEGENDS};
  return ${stripIs(true, xrayStripText(-64, 319, mode))} && l !== null && (${mode === 1}
    ? l.kinds === null && JSON.stringify(l.biomes) === ${JSON.stringify(JSON.stringify(XRAY_BIOME_LEGEND))}
    : l.biomes === null && l.kinds !== null && l.kinds.length === ${XRAY_KIND_LEGEND_SIZE});
})()`;
/** The strip as it reads, with its legends, for a failed check's detail. */
const stripDetail = (p: Page) => async (): Promise<unknown> => ({ strip: await p.eval(STRIP_READ), legends: await p.eval(STRIP_LEGENDS) });
/** The F3 HUD's and the X-ray strip's rects (CSS px), each null when missing or hidden. */
const HUD_STRIP_RECTS = `(() => {
  const r = (e) => { if (e === null || e.hidden) return null; const b = e.getBoundingClientRect(); return { x: b.left, y: b.top, width: b.width, height: b.height }; };
  return { hud: r(document.querySelector('.world-hud')), strip: r(document.getElementById('world-xray-strip')) };
})()`;
/** The Caves tab's Colour by radios as checked (null before the tab mounts). */
const COLOUR_BY = `(() => {
  const type = document.getElementById('map-caves-color-type');
  const biome = document.getElementById('map-caves-color-biome');
  return type === null || biome === null ? null : { type: type.checked, biome: biome.checked };
})()`;
/** The page expression "the Caves tab's Colour by shows mode `mode`" (Cave type 0, Cave biome 1). */
const colourByIs = (mode: 0 | 1): string => `(() => { const c = ${COLOUR_BY}; return c !== null && c.type === ${mode === 0} && c.biome === ${mode === 1}; })()`;
const modeName = (mode: 0 | 1): string => (mode === 1 ? 'by cave biome' : 'by cave type');

/** F3 shows the HUD when it is hidden (a world page starts with it shown): checked shown. */
async function hudOn(t: Smoke, what: string): Promise<void> {
  const p = t.page;
  if (await p.eval<boolean>(`document.querySelector('.world-hud')?.hidden === true`)) await worldKey(p, 'F3', 'F3', 114);
  await holds(t, `document.querySelector('.world-hud')?.hidden === false`, `${what}: the F3 HUD is shown`, 5000, () => p.eval(HUD_TEXT));
}

/** The HUD's and the strip's rects, both shown and apart (`rectsApart`), at the window `view` in colour mode `mode`. */
async function hudStripApart(t: Smoke, view: (typeof HUD_STRIP_VIEWS)[number], mode: 0 | 1): Promise<void> {
  const p = t.page;
  await frames(p, 2, `caves: two frames at ${view.width} × ${view.height}`);
  const r = await p.eval<{ hud: Box | null; strip: Box | null }>(HUD_STRIP_RECTS);
  t.check(rectsApart(r.hud, r.strip),
    `caves: at ${view.width} × ${view.height} ${view.split ? 'side by side' : 'full screen'}, F3 and the X-ray on ${modeName(mode)}, the HUD and the strip are both shown and apart`, r);
}

/**
 * SP6b's C at the lush pose (SP6b spec §7.3, §12.8; `LUSH_POSE`, 1400 × 900): X shows the strip by cave type with the
 * kinds' legend; C turns it to "· by cave biome" with the biome legend, the notice "X-ray by cave biome" and the HUD's
 * line in step, and `XRAY_BIOME_PIXEL` reads the lush colour (`xrayBiomeOf`), which by cave type it did not; the HUD and
 * the strip apart full screen in both modes (C back to by cave type: its notice). Then the new state (moss_block) copied
 * and pasted by key (`mossCopyPaste`).
 */
async function lushXrayChecks(t: Smoke): Promise<void> {
  const p = t.page;
  const full = HUD_STRIP_VIEWS[0];
  if (!(await openCavePage(t, cavePageQuery(LUSH_POSE), 'caves: the lush pose'))) return;
  // Every column within the RD revealed, so no wall the pixel adds up streams in between the two reads.
  await holds(t, `__wiTest.rd() >= ${WORLD_RD} && __wiTest.filled() === __wiTest.rd()`, `caves: the stream settled at RD ${WORLD_RD} at the lush pose`,
    STREAM_SETTLED_MS, () => p.eval('[__wiTest.rd(), __wiTest.filled()]'));
  await hudOn(t, 'caves: the lush pose');
  await worldKey(p, 'x', SMOKE_KEYS.xray, 88);
  await holds(t, stripInMode(0), `caves: X at the lush pose shows the strip "${xrayStripText(-64, 319, 0)}" with the kinds' legend`, 5000, stripDetail(p));
  await frames(p, 3, 'caves: three frames with the X-ray on by cave type');
  const typed = pixelAt(await p.capture(), XRAY_BIOME_PIXEL.x, XRAY_BIOME_PIXEL.y);
  await hudStripApart(t, full, 0);

  await worldKey(p, 'c', SMOKE_KEYS.xrayColor, 67);
  await holds(t, stripInMode(1), `caves: C turns the strip to "${xrayStripText(-64, 319, 1)}" with the biome legend (${XRAY_BIOME_LEGEND.join(', ')})`, 5000, stripDetail(p));
  await holds(t, `(${WORLD_NOTICES}).includes(${JSON.stringify(XRAY_COLOR_NOTICES[1])})`, `caves: C shows "${XRAY_COLOR_NOTICES[1]}"`, 5000, () => p.eval(WORLD_NOTICES));
  await holds(t, `(${HUD_TEXT}).split('\\n').includes(${JSON.stringify(xrayStripText(-64, 319, 1))})`, 'caves: the F3 HUD\'s X-ray line follows C', 5000, () => p.eval(HUD_TEXT));
  await frames(p, 3, 'caves: three frames with the X-ray on by cave biome');
  const biomed = pixelAt(await p.capture(), XRAY_BIOME_PIXEL.x, XRAY_BIOME_PIXEL.y);
  const { x: px, y: py } = XRAY_BIOME_PIXEL;
  t.check(xrayBiomeOf(biomed) === LUSH, `caves: by cave biome the pixel (${px}, ${py}) at the lush pose reads the lush colour (rgb ${biomed.join(', ')})`, { biomed, typed });
  t.check(xrayBiomeOf(typed) !== LUSH, `caves: by cave type it read the kinds' colours, not the lush one (rgb ${typed.join(', ')})`, { biomed, typed });
  await hudStripApart(t, full, 1);
  await worldKey(p, 'c', SMOKE_KEYS.xrayColor, 67);
  await holds(t, stripInMode(0), 'caves: C again turns the strip back by cave type with the kinds\' legend', 5000, stripDetail(p));
  await holds(t, `(${WORLD_NOTICES}).includes(${JSON.stringify(XRAY_COLOR_NOTICES[0])})`, `caves: C again shows "${XRAY_COLOR_NOTICES[0]}"`, 5000, () => p.eval(WORLD_NOTICES));
  await mossCopyPaste(t);
}

/**
 * The new state copied and pasted by key (SP6b spec §12.8, D36, R19): moss_block through the hook 2 above the ground
 * beside the camera, Q, the one-voxel selection through the hook, Ctrl+C (the stored clipboard is that voxel; the
 * X-ray's colours untouched: C with Ctrl is copy only), Ctrl+V pinned on the ground of another column and the page's
 * confirm: that voxel reads moss_block; Q off.
 */
async function mossCopyPaste(t: Smoke): Promise<void> {
  const p = t.page;
  const sites = selectSites(await hookPose(p));
  const one = (f: Footprint): Footprint => ({ x: f.x, z: f.z, w: 1, d: 1 });
  const g0 = await groundOver(t, 'caves: the moss block', one(sites.house));
  if (g0 === null) return;
  const src: Voxel = { x: sites.house.x, y: g0 + 2, z: sites.house.z };
  const r = await hookEdit(p, src, SMOKE_MOSS);
  t.check(r === 'ok' && await hookBlock(p, src) === SMOKE_MOSS, `caves: moss_block (${SMOKE_MOSS}) through the hook at (${xyz(src)})`, r);
  // Headless Chrome hands Ctrl+C, Ctrl+V and Ctrl+X (their raw key-downs) to a page only while its target is in front: the
  // page is `two tabs`' target, brought to front when it opened, and again here so the check does not lean on that.
  await p.cdp.send('Page.bringToFront');
  if (!(await toolTo(t, 'caves: the moss copy', 'select'))) return;
  await p.eval(`(__wiTest.select(${xyz(src)}, ${xyz(src)}), true)`);
  const strip0 = await p.eval(STRIP_READ);
  await p.blur();
  await p.key('c', SMOKE_KEYS.copy, 67, 2);
  if (!(await clipboardHolds(t, `caves: Ctrl+C stores the moss block (1 × 1 × 1, hash ${cellsHash([SMOKE_MOSS << 8])})`, { w: 1, h: 1, d: 1, hash: cellsHash([SMOKE_MOSS << 8]) }, 10_000))) return;
  const strip1 = await p.eval(STRIP_READ);
  t.check(sameJson(strip1, strip0), 'caves: Ctrl+C leaves the X-ray\'s colours as they were (C with Ctrl is copy only)', { before: strip0, after: strip1 });
  const gp = await groundOver(t, 'caves: the moss paste', one(sites.paste));
  if (gp === null) return;
  const at: Voxel = { x: sites.paste.x, y: gp, z: sites.paste.z };
  if (!(await placeAndConfirm(t, 'caves: the moss paste', 'paste', at, 0))) return;
  const read = await hookBlock(p, at);
  t.check(read === SMOKE_MOSS, `caves: Ctrl+V pastes moss_block at (${xyz(at)})`, read);
  await toolTo(t, 'caves: after the moss paste', 'off');
}

/**
 * SP6b's map checks in the world (SP6b spec §9.3, §9.5, §12.8), over the lush pose at `FIND_LUSH.fromY`: X, C (by cave
 * biome), then M side by side at 1920 × 1080: the Caves tab's Colour by shows Cave biome (C before M); at 1920 × 1080
 * and 1280 × 720 each radio turns the strip's mode (its line and legend), and the HUD and the strip stay apart in both
 * modes; "Cave slice" in the biome mode opens the Density tab's horizontal `biome3d` field and draws its 128² slice;
 * "Nearest lush cave" moves the camera to the hit its line names (the eye at the hit voxel's centre), d blocks from where
 * it was.
 */
async function caveBiomeMapChecks(t: Smoke): Promise<void> {
  const p = t.page;
  const [, wide, narrow] = HUD_STRIP_VIEWS;
  const from: CaveExamplePose = { ...LUSH_POSE, y: FIND_LUSH.fromY };
  if (!(await openCavePage(t, cavePageQuery(from), `caves: over the lush pose (y ${FIND_LUSH.fromY})`))) return;
  await hudOn(t, 'caves: over the lush pose');
  await worldKey(p, 'x', SMOKE_KEYS.xray, 88);
  await worldKey(p, 'c', SMOKE_KEYS.xrayColor, 67);
  await holds(t, stripInMode(1), 'caves: X and C over the lush pose: the strip by cave biome', 5000, stripDetail(p));
  await setViewport(p, wide.width, wide.height);
  await pressM(p);
  await p.until(OVERLAY_SHOWN, 'caves: the overlay after M', 15_000);
  if (!(await p.eval<boolean>(WORLD_SPLIT))) {
    await p.click('#map-mode-split');
    await p.until(WORLD_SPLIT, 'caves: side by side', 5000);
  }
  await p.click('#map-tab-caves');
  await holds(t, colourByIs(1), 'caves: C before M: the Caves tab\'s Colour by shows Cave biome', 5000, () => p.eval(COLOUR_BY));

  for (const view of [wide, narrow]) {
    await setViewport(p, view.width, view.height);
    t.check(await p.eval<boolean>(WORLD_SPLIT), `caves: at ${view.width} × ${view.height} the map stays side by side`);
    for (const mode of [0, 1] as const) {
      await p.click(mode === 1 ? '#map-caves-color-biome' : '#map-caves-color-type');
      await holds(t, `${stripInMode(mode)} && ${colourByIs(mode)}`,
        `caves: at ${view.width} × ${view.height} the Colour by radio ${mode === 1 ? 'Cave biome' : 'Cave type'} turns the strip ${modeName(mode)}`, 5000,
        async () => ({ ...(await stripDetail(p)() as object), radios: await p.eval(COLOUR_BY) }));
      await hudStripApart(t, view, mode);
    }
  }
  await setViewport(p, wide.width, wide.height);

  // Cave slice by cave biome: the horizontal biome3d field (SP6b spec §9.2, §9.3).
  await p.click('#map-tab-caves');
  await holds(t, colourByIs(1), 'caves: the Caves tab by cave biome before "Cave slice"', 5000, () => p.eval(COLOUR_BY));
  await p.click('#map-caves-slice');
  await holds(t, `${DENSITY_SHOWN} && document.querySelector(${JSON.stringify(SV_FIELD)}).value === 'biome3d' && document.querySelector(${JSON.stringify(SV_PLANE)}).value === 'horizontal'`,
    'caves: by cave biome "Cave slice" opens the Density tab with the horizontal biome3d field ("Cave biome")', 5000, () => p.slice());
  await holds(t, Page.fresh(128), 'caves: the biome slice draws its 128² slice', 60_000, () => p.slice());

  // Nearest lush cave: the camera moves to the hit (`cavePlace`: the eye at the hit voxel's centre).
  await p.click('#map-tab-caves');
  const start = await hookPose(p);
  t.check(await p.eval<string>(`document.getElementById(${JSON.stringify(FIND_LUSH.id)})?.textContent ?? ''`) === FIND_LUSH.text, `caves: the Find row has "${FIND_LUSH.text}"`);
  await p.click(`#${FIND_LUSH.id}`);
  const RESULT = `document.getElementById('map-caves-find-result')?.textContent ?? ''`;
  await p.until(`/^(Lush cave at |No lush cave|Lush cave search)/.test(${RESULT})`, 'caves: the lush cave search\'s result', 60_000).catch(() => 0);
  const line = await p.eval<string>(RESULT);
  const hit = parseLushHit(line);
  const d = hit === null ? Number.NaN : Math.round(Math.hypot(hit.x + 0.5 - start.x, hit.y + 0.5 - start.y, hit.z + 0.5 - start.z));
  t.check(hit !== null && hit.d === d && d > 0, `caves: "${FIND_LUSH.text}" finds one from (${start.x}, ${start.y}, ${start.z}): "${line}"`, { line, start });
  if (hit !== null) {
    const at = `(() => { const q = __wiTest.pose(); return Math.abs(q.x - ${hit.x + 0.5}) <= ${POSE_TOL} && Math.abs(q.y - ${hit.y + 0.5}) <= ${POSE_TOL} && Math.abs(q.z - ${hit.z + 0.5}) <= ${POSE_TOL}; })()`;
    await holds(t, at, `caves: "${FIND_LUSH.text}" moves the camera to the hit's centre (${hit.x + 0.5}, ${hit.y + 0.5}, ${hit.z + 0.5}), ${d} blocks`, 10_000, () => hookPose(p));
  }
  await pressM(p);
  await p.until(OVERLAY_CLOSED, 'caves: M closes the map', 10_000);
  await setViewport(p, VIEWPORT.width, VIEWPORT.height);
}

/**
 * The caveBiome layer and `cave_heavy` (SP6b spec §6.2, §9.1, §12.8): `?map` on `CAVE_MAP`'s view, whose profile select
 * lists `cave_heavy`; its y field typed to the y over the ground (the canvas centre not lush), then to the lush y (the
 * centre the lush colour within `MAP_RGB_TOL`, the hash's view at that y); New world's preset select lists `cave_heavy`;
 * the `cave_heavy` world opened by its hash generates (revealed, three frames).
 */
async function caveMapAndHeavyChecks(t: Smoke): Promise<void> {
  const p = t.page;
  await p.goto(`${p.base}?map#${mapHash({ ...START, view: CAVE_MAP.view })}`, MAP_READY);
  const profiles = await p.eval<string[]>(`[...document.querySelectorAll('select[title="Profile"] option')].map((o) => o.value)`);
  t.check(profiles.includes('cave_heavy'), `caves: the map's profile select lists cave_heavy (${profiles.join(', ')})`, profiles);
  const mc = await p.center('.map-canvas');
  const centre = `(() => { const w = __wiSmoke.mapPixels(${mc.x}, ${mc.y}, 0); return [w.rgba[0], w.rgba[1], w.rgba[2]]; })()`;
  const lush = CAVE_BIOME_RGB[LUSH];
  const lushAt = `(() => { const c = ${centre}; return __wiSmoke.settled() && ${JSON.stringify(lush)}.every((v, i) => Math.abs(c[i] - v) <= ${MAP_RGB_TOL}); })()`;
  const typeY = async (y: number): Promise<void> => {
    await p.typeInto(CAVE_Y_FIELD, String(y));
    await p.enter();
    await p.until(`__wiSmoke.state()?.view?.caveY === ${y}`, `caves: the map's view at y ${y} (the hash)`, 10_000);
  };
  await typeY(CAVE_MAP.above);
  await p.until('__wiSmoke.settled()', `caves: the caveBiome layer at y ${CAVE_MAP.above}`, 30_000);
  await sleep(1000);
  const over = await p.eval<number[]>(centre);
  t.check(!lush.every((v, i) => Math.abs(over[i]! - v) <= MAP_RGB_TOL), `caves: at y ${CAVE_MAP.above}, over the ground, the caveBiome layer's centre is not lush (rgb ${over.join(', ')})`, over);
  await typeY(CAVE_MAP.y);
  await holds(t, lushAt, `caves: the caveBiome layer's y field at ${CAVE_MAP.y} draws the lush colour #4dff7a at the canvas centre (${CAVE_MAP.view.x}, ${CAVE_MAP.view.z})`, 30_000, () => p.eval(centre));

  await p.goto(p.base, `document.getElementById('start-new') !== null`);
  await p.click('#start-new');
  await p.until(`document.getElementById('new-world')?.hidden === false`, 'caves: New world', 5000);
  const presets = await p.eval<string[]>(`[...document.querySelectorAll('#new-preset option')].map((o) => o.value)`);
  t.check(presets.includes('cave_heavy'), `caves: New world's preset select lists cave_heavy (${presets.join(', ')})`, presets);

  await p.goto(`${p.base}${caveHeavyQuery()}`, `window.__wiWorld !== undefined`);
  if (!(await worldRevealed(t, 'caves: the cave_heavy world'))) return;
  await p.until('window.__wiWorld.frames >= 3', 'three frames after the cave_heavy reveal', 30_000);
}

/** SP6b's parts of the `caves` step (SP6b spec §12.8), after SP6a's: the lush pose, the world's map, then `?map` and cave_heavy. */
async function caveBiomeChecks(t: Smoke): Promise<void> {
  await lushXrayChecks(t);
  await caveBiomeMapChecks(t);
  await caveMapAndHeavyChecks(t);
}

/**
 * With --shots, the viewport saved as `name`: on a world page once the stream settled at the shot's RD
 * (`STREAM_SETTLED`, a failed check when it does not within `STREAM_SETTLED_MS`), then after `settleMs` (the
 * night-vision ease is 0.3 s) and three more frames.
 */
async function caveShot(t: Smoke, name: string, settleMs = 500): Promise<void> {
  if (t.shots === null) return;
  const world = await t.page.eval<boolean>('window.__wiWorld !== undefined');
  if (world) {
    await holds(t, STREAM_SETTLED, `caves shots: the stream settled at RD ${SHOT_RD} before ${name} (every column within it revealed)`,
      STREAM_SETTLED_MS, () => t.page.eval(`[__wiTest.rd(), __wiTest.filled()]`));
  }
  await sleep(settleMs);
  if (world) {
    await clearShotView(t.page);
    await frames(t.page, 3, `caves shots: three frames before ${name}`);
  }
  t.save(name, (await t.page.capture()).png);
}

/**
 * A shot page's view cleared for the review: F3 hides the counts (the HUD; the X-ray strip stays) and the "not saved"
 * notice is dismissed.
 */
async function clearShotView(p: Page): Promise<void> {
  if (await p.eval<boolean>(`document.querySelector('.world-hud')?.hidden === false`)) await worldKey(p, 'F3', 'F3', 114);
  if (await p.eval<boolean>(`document.querySelector('.world-notice-dismiss') !== null`)) await p.click('.world-notice-dismiss');
}

/** The map's drawer dragged to its tallest (60 % of the viewport), as runShots' Density shots do, so its slice reads. */
async function tallDrawer(p: Page): Promise<void> {
  const split = await p.center('.map-split-h');
  const top = await p.dragBy(split.x, split.y, 0, -15, 20);
  await p.mouse('mouseReleased', top.x, top.y);
}

/** Night vision set to `on` with L (a stored setting, so the next pages open with it), waited for in the store. */
async function nightVisionTo(t: Smoke, on: boolean): Promise<void> {
  const p = t.page;
  if ((await p.eval<boolean>(NIGHT_VISION_STORED)) === on) return;
  await worldKey(p, 'l', SMOKE_KEYS.nightVision, 76);
  await p.until(`${NIGHT_VISION_STORED} === ${on}`, `caves shots: night vision ${on ? 'on' : 'off'}`, 5000);
}

/**
 * SP6a's fourteen review screenshots (`SP6A_SHOTS`, spec §10.10), with --shots only, each on a page of its own at its
 * review pose (`cavePageQuery`), the counts hidden and the "not saved" notice dismissed (`clearShotView`): the entrance
 * by day, looked at from above (`entranceShotPose`); the X-ray from the cheese pose at every depth and with the band of a first PageDown (32 blocks around the
 * eye); the large interior at the light floor, then with night vision; the kinds with night vision on (ravine, pillars,
 * spaghetti 3D and 2D, noodle, worm), the horizontal `caves` slice from the worm's pose ("Cave slice", the map in full
 * screen); night vision off; the night surface (seed 42's spawn view, `worldMeshQuery('batch')` at `&time=0`: midnight,
 * no HUD); the vertical `caves` slice on `CAVE_LINE` in `?map`; both slices with the drawer at its tallest
 * (`tallDrawer`).
 */
async function caveShots(t: Smoke): Promise<void> {
  const p = t.page;
  if (!(await openCavePage(t, caveShotQuery(entranceShotPose()), 'caves shots: the entrance'))) return;
  await caveShot(t, SP6A_SHOTS.entrance);

  if (!(await openCavePage(t, caveShotQuery(reviewPose('cheese')), 'caves shots: the X-ray in the cheese cavern'))) return;
  await worldKey(p, 'x', SMOKE_KEYS.xray, 88);
  await p.until(stripIs(true, XRAY_ALL_TEXT), 'caves shots: the X-ray on', 5000);
  await sleep(6500); // X's first notice (6 s) gone
  await caveShot(t, SP6A_SHOTS.xray);
  await worldKey(p, 'PageDown', SMOKE_KEYS.xrayDown, 34);
  await p.until(`(${STRIP_READ})?.text !== ${JSON.stringify(XRAY_ALL_TEXT)}`, 'caves shots: the band around the eye', 5000);
  await caveShot(t, SP6A_SHOTS.xrayBand);
  await worldKey(p, 'Home', SMOKE_KEYS.xrayAll, 36);
  await worldKey(p, 'x', SMOKE_KEYS.xray, 88);

  if (!(await openCavePage(t, caveShotQuery(reviewPose('interior')), 'caves shots: the interior'))) return;
  await caveShot(t, SP6A_SHOTS.lightFloor);
  await nightVisionTo(t, true);
  await caveShot(t, SP6A_SHOTS.nightVision, 1600);

  const kinds: ReadonlyArray<readonly [CavePoseId, string]> = [
    ['ravine', SP6A_SHOTS.ravine], ['pillars', SP6A_SHOTS.cheesePillars], ['spaghetti3d', SP6A_SHOTS.spaghetti3d],
    ['spaghetti2d', SP6A_SHOTS.spaghetti2d], ['noodle', SP6A_SHOTS.noodle], ['worm', SP6A_SHOTS.worm],
  ];
  for (const [id, name] of kinds) {
    if (!(await openCavePage(t, caveShotQuery(reviewPose(id)), `caves shots: ${id}`))) continue;
    await caveShot(t, name);
  }
  // The horizontal caves slice from the worm's pose (its y, the band at all), the map in full screen.
  await pressM(p);
  await p.until(OVERLAY_SHOWN, 'caves shots: the overlay after M', 15_000);
  if (await p.eval<boolean>(WORLD_SPLIT)) {
    await p.click('#map-mode-full');
    await p.until(`!(${WORLD_SPLIT})`, 'caves shots: the map in full screen', 5000);
  }
  await p.click('#map-tab-caves');
  await p.click('#map-caves-slice');
  await tallDrawer(p);
  await p.until(Page.fresh(128, `document.querySelector(${JSON.stringify(SV_FIELD)}).value === 'caves'`), 'caves shots: the horizontal cave slice', 60_000);
  await caveShot(t, SP6A_SHOTS.sliceHorizontal);
  await pressM(p);
  await p.until(OVERLAY_CLOSED, 'caves shots: M closes the map', 10_000);
  await nightVisionTo(t, false);

  await p.goto(`${p.base}${nightSurfaceQuery()}`, 'window.__wiWorld !== undefined');
  if (await worldRevealed(t, 'caves shots: the night surface')) {
    await p.until('window.__wiWorld.frames >= 3', 'three frames after the night surface reveal', 30_000);
    await caveShot(t, SP6A_SHOTS.nightSurface);
  }

  // The vertical caves slice in ?map, on CAVE_LINE.
  await p.goto(`${p.base}?map#${mapHash({ ...START, view: CAVE_LINE.view })}`, MAP_READY);
  await p.click('#map-tab-world');
  await drawMountainLine(p, CAVE_LINE);
  await p.until(`document.querySelector('.cs').dataset.state === 'fresh'`, 'caves shots: a fresh cross-section of the cave line');
  await p.click('#map-drawer-tab-density');
  await tallDrawer(p);
  await p.until(`${DENSITY_SHOWN} && document.querySelector(${JSON.stringify(SV_PLANE)}).value === 'vertical'`, 'caves shots: the Density tab on the vertical plane', 5000);
  await p.choose(SV_FIELD, 'caves');
  await p.until(Page.fresh(128, `document.querySelector(${JSON.stringify(SV_FIELD)}).value === 'caves'`), 'caves shots: the vertical cave slice', 60_000);
  await caveShot(t, SP6A_SHOTS.sliceVertical);
}

/**
 * SP6b's review screenshots (`SP6B_SHOTS`, spec §12.8) but the bottom before the floor, with --shots only, each world
 * page at its pose on its profile (`sp6bShotQuery`), the counts hidden and the "not saved" notice dismissed: the abyss at
 * the light floor, then with night vision; with night vision the lush and dripstone caves, the biome border and the
 * bottom cavern; the X-ray by cave biome from the dripstone pose (X and C, their notices gone), then F3's counts beside
 * the strip, then the horizontal Cave biome slice ("Cave slice" by cave biome, the map in full screen, the drawer at its
 * tallest); night vision off; the map's caveBiome layer on `SP6B_MAP` at its y.
 */
async function caveBiomeShots(t: Smoke): Promise<void> {
  const p = t.page;
  if (!(await openCavePage(t, sp6bShotQuery('abyss'), 'caves shots: the abyss'))) return;
  await nightVisionTo(t, false);
  await caveShot(t, SP6B_SHOTS.abyss);
  await nightVisionTo(t, true);
  await caveShot(t, SP6B_SHOTS.abyssNightVision, 1600);

  const caves: ReadonlyArray<readonly [Sp6bPoseId, string]> = [
    ['lush', SP6B_SHOTS.lush], ['dripstone', SP6B_SHOTS.dripstone], ['biomeBorder', SP6B_SHOTS.biomeBorder], ['bottomCavern', SP6B_SHOTS.bottomAfter],
  ];
  for (const [id, name] of caves) {
    if (!(await openCavePage(t, sp6bShotQuery(id), `caves shots: ${id}`))) continue;
    await caveShot(t, name);
  }

  if (!(await openCavePage(t, sp6bShotQuery('dripstone', SP6B_XRAY_PITCH), 'caves shots: the X-ray by cave biome'))) return;
  await worldKey(p, 'x', SMOKE_KEYS.xray, 88);
  await worldKey(p, 'c', SMOKE_KEYS.xrayColor, 67);
  await p.until(stripInMode(1), 'caves shots: the X-ray on by cave biome', 5000);
  await sleep(6500); // X's and C's notices (6 s) gone
  await caveShot(t, SP6B_SHOTS.xrayBiome);
  await hudOn(t, 'caves shots: the counts beside the strip');
  await frames(p, 3, `caves shots: three frames before ${SP6B_SHOTS.hudStrip}`);
  t.save(SP6B_SHOTS.hudStrip, (await p.capture()).png);

  // The horizontal Cave biome slice from the dripstone pose (its y, the band at all), the map in full screen.
  await pressM(p);
  await p.until(OVERLAY_SHOWN, 'caves shots: the overlay after M', 15_000);
  if (await p.eval<boolean>(WORLD_SPLIT)) {
    await p.click('#map-mode-full');
    await p.until(`!(${WORLD_SPLIT})`, 'caves shots: the map in full screen', 5000);
  }
  await p.click('#map-tab-caves');
  await p.until(colourByIs(1), 'caves shots: the Caves tab by cave biome', 5000);
  await p.click('#map-caves-slice');
  await tallDrawer(p);
  await p.until(Page.fresh(128, `document.querySelector(${JSON.stringify(SV_FIELD)}).value === 'biome3d'`), 'caves shots: the horizontal cave biome slice', 60_000);
  await caveShot(t, SP6B_SHOTS.sliceBiome3d);
  await pressM(p);
  await p.until(OVERLAY_CLOSED, 'caves shots: M closes the map', 10_000);
  await nightVisionTo(t, false);

  // The caveBiome layer over the biome region at SP6B_MAP's y.
  await p.goto(`${p.base}?map#${mapHash({ ...START, view: SP6B_MAP.view })}`, MAP_READY);
  await p.typeInto(CAVE_Y_FIELD, String(SP6B_MAP.y));
  await p.enter();
  await p.until(`__wiSmoke.state()?.view?.caveY === ${SP6B_MAP.y}`, `caves shots: the map's view at y ${SP6B_MAP.y}`, 10_000);
  await p.blur();
  await p.until('__wiSmoke.settled()', `caves shots: the caveBiome layer at y ${SP6B_MAP.y}`, 30_000);
  // The preview settles before every tile of the view is drawn at its own resolution: wait for the view to stop changing.
  let last = (await p.capture()).png;
  let still = false;
  for (let i = 0; i < 60 && !still; i++) {
    await sleep(1000);
    const now = (await p.capture()).png;
    still = now.equals(last);
    last = now;
  }
  t.check(still, `caves shots: the caveBiome map stops changing before ${SP6B_SHOTS.mapCaveBiome}`);
  await caveShot(t, SP6B_SHOTS.mapCaveBiome, 0);
}

async function runCaves(t: Smoke): Promise<void> {
  const p = t.page;
  t.step(`caves: ${cavesStepQuery()} (the entrance pose, pitched up): X (the strip, the clear colour at a sky pixel), PageDown, Home; L and the Settings checkbox across a reload; the Caves tab, Cave slice, a cave parameter live; PageDown on a focused band slider; SP6b: C at the lush pose (the strip, its legend, a lush pixel), the HUD and the strip apart, moss_block copied and pasted, Colour by, the biome slice, Nearest lush cave, the caveBiome layer's y, cave_heavy`);
  const errors0 = t.errors.length;
  await setViewport(p, VIEWPORT.width, VIEWPORT.height);
  try {
    await cavesChecks(t);
  } catch (e) {
    t.check(false, `caves: the step stopped: ${e instanceof Error ? e.message : String(e)}`);
  } finally {
    await setViewport(p, VIEWPORT.width, VIEWPORT.height);
  }
  try {
    await caveBiomeChecks(t);
  } catch (e) {
    t.check(false, `caves: SP6b's checks stopped: ${e instanceof Error ? e.message : String(e)}`);
  } finally {
    await setViewport(p, VIEWPORT.width, VIEWPORT.height);
  }
  t.check(t.errors.length === errors0, 'caves: no page error', t.errors.slice(errors0));
  if (t.shots === null) return;
  try {
    await caveShots(t);
  } catch (e) {
    t.check(false, `caves: the shots stopped: ${e instanceof Error ? e.message : String(e)}`);
  }
  try {
    await caveBiomeShots(t);
  } catch (e) {
    t.check(false, `caves: SP6b's shots stopped: ${e instanceof Error ? e.message : String(e)}`);
  } finally {
    // The stored night vision is left off for whatever runs next.
    if (await t.page.eval<boolean>(`typeof __wiTest === 'object' && ${NIGHT_VISION_STORED}`).catch(() => false)) await nightVisionTo(t, false).catch(() => undefined);
  }
  t.check(t.errors.length === errors0, 'caves: no page error during the shots', t.errors.slice(errors0));
}

// ---------------------------------------------------------------- the water step (SP7a spec §13.9)

/**
 * The Settings' Water row as it reads: its label, its select's value and tiers, shown or not, and the stored tier (null
 * when none is); null without the row.
 */
const WATER_ROW_READ = `(() => {
  const s = document.getElementById(${JSON.stringify(WATER_SETTING.id)});
  if (s === null) return null;
  let stored = null;
  try { stored = JSON.parse(localStorage.getItem(${JSON.stringify(SETTINGS_KEY)}) ?? '{}').water ?? null; } catch { stored = null; }
  return {
    label: s.closest('.help-setting')?.querySelector('.help-setting-label')?.textContent ?? null, value: s.value,
    tiers: [...s.options].map((o) => o.value), shown: s.offsetParent !== null, stored,
  };
})()`;
interface WaterRowRead { readonly label: string | null; readonly value: string; readonly tiers: string[]; readonly shown: boolean; readonly stored: string | null }
/** The tier stored (`SETTINGS_KEY`), null when none is. */
const WATER_STORED = `(() => { try { return JSON.parse(localStorage.getItem(${JSON.stringify(SETTINGS_KEY)}) ?? '{}').water ?? null; } catch { return null; } })()`;
/** The stream settled at the water step's RD: every column within it revealed around the camera. */
const WATER_STREAM_SETTLED = `__wiTest.rd() >= ${WORLD_RD} && __wiTest.filled() === __wiTest.rd()`;
/** The live slice's legend labels in order (`.sv-legend`'s keys). */
const SLICE_LEGEND = `[...document.querySelectorAll('.sv > .sv-body .sv-legend .sv-key')].map((k) => k.textContent)`;
/** The live slice's y control as it reads. */
const SLICE_Y = `document.querySelector('.sv > .sv-controls > label:nth-of-type(3) > input')?.value ?? null`;

/** The mean of a capture's pixels in `box` (`boxMean`), once the stream settled and three frames drew. */
async function waterRead(t: Smoke, box: Box, what: string): Promise<number[]> {
  const p = t.page;
  await holds(t, WATER_STREAM_SETTLED, `water: the stream settled at RD ${WORLD_RD} (${what})`, STREAM_SETTLED_MS, () => p.eval('[__wiTest.rd(), __wiTest.filled()]'));
  await frames(p, 3, `water: three frames (${what})`);
  return boxMean(await p.capture(), box);
}

/**
 * G opens the Settings: the Water row is shown, labelled "Water", Fast then Fancy, and in step with the setting (its
 * value the stored tier, or `WATER_SETTING.defaultTier` with none stored). The Settings stay open; null when they did
 * not.
 */
async function waterRow(t: Smoke, what: string): Promise<WaterRowRead | null> {
  const p = t.page;
  await worldKey(p, 'g', SMOKE_KEYS.settings, 71);
  if (!(await holds(t, SETTINGS_SHOWN, `water: G opens the Settings (${what})`, 5000, () => p.eval(FOCUSED)))) return null;
  const row = await p.eval<WaterRowRead | null>(WATER_ROW_READ);
  const want = row?.stored ?? WATER_SETTING.defaultTier;
  t.check(row !== null && row.shown && row.label === WATER_SETTING.label && sameJson(row.tiers, WATER_SETTING.tiers) && row.value === want,
    `water: ${what}: the Settings' "${WATER_SETTING.label}" row (${WATER_SETTING.tiers.join(', ')}) reads ${want}, the setting's tier (${row?.stored === null ? 'none stored' : 'stored'})`, row);
  return row;
}

/** The Water select set to `tier` (the stored setting follows at once), then Esc closes the Settings. */
async function waterTierTo(t: Smoke, tier: string, what: string): Promise<void> {
  const p = t.page;
  await p.choose(`#${WATER_SETTING.id}`, tier);
  await holds(t, `${WATER_STORED} === ${JSON.stringify(tier)}`, `water: ${what}: the Water select's ${tier} is stored (wi.world.settings)`, 5000, () => p.eval(WATER_ROW_READ));
  await p.key('Escape', 'Escape', 27);
  await holds(t, SETTINGS_HIDDEN, `water: Esc closes the Settings (${what})`, 5000, () => p.eval(FOCUSED));
}

/**
 * The stored Water tier back to `tier` after a stop between two changes (the Chrome profile `--shots` reuses keeps the
 * setting): on a world page whose stored tier differs, the Settings opened with G if hidden, the select set, Esc.
 */
async function waterTierBack(t: Smoke, tier: string): Promise<void> {
  const p = t.page;
  if (!(await p.eval<boolean>(`typeof __wiTest === 'object' && ${WATER_STORED} !== ${JSON.stringify(tier)}`))) return;
  if (!(await p.eval<boolean>(SETTINGS_SHOWN))) {
    await worldKey(p, 'g', SMOKE_KEYS.settings, 71);
    await p.until(SETTINGS_SHOWN, `water: G opens the Settings (the ${tier} tier restored)`, 5000);
  }
  await p.choose(`#${WATER_SETTING.id}`, tier);
  await p.until(`${WATER_STORED} === ${JSON.stringify(tier)}`, `water: the ${tier} tier restored`, 5000);
  await p.key('Escape', 'Escape', 27);
}

/**
 * The Water row (SP7a spec §7, §13.9) at the coastFancy pose: in step with the setting at the open; a change of tier
 * stored and live (`WATER_TIER_BOX`'s mean, on the water ahead, changes by more than `WATER_PIXEL_TOL` with no reload);
 * the row in step with the new tier when the Settings open again; the first tier back, live again. A stop between the
 * two changes still leaves the first tier stored (`waterTierBack`).
 */
async function waterTierChecks(t: Smoke): Promise<void> {
  const p = t.page;
  if (!(await openCavePage(t, waterPageQuery(SP7A_POSES.coastFancy), 'water: the coastFancy pose'))) return;
  const first = await waterRead(t, WATER_TIER_BOX, 'coastFancy');
  const row = await waterRow(t, 'at the open');
  if (row === null) return;
  const t0 = row.value;
  const t1 = t0 === 'fancy' ? 'fast' : 'fancy';
  try {
    await waterTierTo(t, t1, `${t0} → ${t1}`);
    const toggled = await waterRead(t, WATER_TIER_BOX, `coastFancy, ${t1}`);
    t.check(!pixelsWithin(toggled, first, WATER_PIXEL_TOL),
      `water: ${t0} → ${t1} is live: the mean of the ${WATER_TIER_BOX.width} × ${WATER_TIER_BOX.height} px at (${WATER_TIER_BOX.x}, ${WATER_TIER_BOX.y}) on the water at coastFancy changes by more than ${WATER_PIXEL_TOL} (rgb ${first.join(', ')} → ${toggled.join(', ')})`, { first, toggled });
    if ((await waterRow(t, `after ${t0} → ${t1}`)) === null) return;
    await waterTierTo(t, t0, `${t1} → ${t0}`);
    const back = await waterRead(t, WATER_TIER_BOX, `coastFancy, ${t0} again`);
    t.check(!pixelsWithin(back, toggled, WATER_PIXEL_TOL),
      `water: ${t1} → ${t0} is live: the mean changes again by more than ${WATER_PIXEL_TOL} (rgb ${toggled.join(', ')} → ${back.join(', ')})`, { toggled, back });
  } finally {
    await waterTierBack(t, t0).catch(() => undefined);
  }
}

/**
 * The underwater fog (SP7a spec §8, §13.9), in the capture mode (`shot=1`: the clock fixed, no HUD): the surface
 * reading at the underwater pose raised to `SURFACED_Y`; at the underwater pose the centre pixel's blue channel
 * dominant and the pixel off the surface reading by more than `WATER_PIXEL_TOL`; Space held until the eye reaches
 * `SURFACED_Y` (real key input, the same page): the pixel back within `WATER_PIXEL_TOL` of the surface reading.
 */
async function underwaterChecks(t: Smoke): Promise<void> {
  const p = t.page;
  const pose = SP7A_POSES.underwater;
  if (!(await openCavePage(t, waterPageQuery({ ...pose, y: SURFACED_Y }, '&shot=1'), `water: above the underwater pose (y ${SURFACED_Y})`))) return;
  const surface = await waterRead(t, WATER_PIXEL, `y ${SURFACED_Y}, the surface reading`);
  if (!(await openCavePage(t, waterPageQuery(pose, '&shot=1'), 'water: the underwater pose'))) return;
  const under = await waterRead(t, WATER_PIXEL, 'underwater');
  t.check(blueDominant(under) && !pixelsWithin(under, surface, WATER_PIXEL_TOL),
    `water: the underwater fog is on at the underwater pose (y ${pose.y}): the centre pixel's blue channel dominant (rgb ${under.join(', ')}), off the surface reading (rgb ${surface.join(', ')}) by more than ${WATER_PIXEL_TOL}`, { under, surface });
  const space = { key: ' ', code: 'Space', windowsVirtualKeyCode: 32, nativeVirtualKeyCode: 32 };
  await p.blur();
  await p.cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', ...space, text: ' ', unmodifiedText: ' ' });
  await p.until(`__wiTest.pose().y >= ${SURFACED_Y}`, 'water: Space raises the eye out of the water', 5000).catch(() => 0);
  await p.cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', ...space });
  await sleep(300);
  const risen = await hookPose(p);
  t.check(risen.y >= SURFACED_Y, `water: Space raises the eye from y ${pose.y} to ${risen.y.toFixed(2)} (≥ ${SURFACED_Y}, over the surface)`, risen);
  const surfaced = await waterRead(t, WATER_PIXEL, 'surfaced');
  t.check(pixelsWithin(surfaced, surface, WATER_PIXEL_TOL),
    `water: the underwater fog is off after surfacing: the centre pixel (rgb ${surfaced.join(', ')}) back within ${WATER_PIXEL_TOL} of the surface reading (rgb ${surface.join(', ')})`, { surfaced, surface, under });
}

/**
 * The X-ray legends' fluid rows (SP7a spec §10.1) and the slice's lava legend (§10.2), in the lava pool
 * (`lavaSliceQuery`): X shows the kinds' legend ending with Flooded and Lava (`XRAY_FLUID_LEGEND`), C the biome legend
 * ending with them (`XRAY_BIOME_LEGEND`); C and X again turn both back. Then M and the Caves tab's "Cave slice": the
 * horizontal `caves` slice at the pool's y, its 128² slice, whose legend lists lava (`SLICE_LAVA`).
 */
async function lavaLegendChecks(t: Smoke): Promise<void> {
  const p = t.page;
  if (!(await openCavePage(t, lavaSliceQuery(), `water: in the lava pool (y ${LAVA_POOL_Y})`))) return;
  const fluidRows = (which: 'kinds' | 'biomes'): string =>
    `(() => { const l = ${STRIP_LEGENDS}; return l !== null && l.${which} !== null && JSON.stringify(l.${which}.slice(-2)) === ${JSON.stringify(JSON.stringify(XRAY_FLUID_LEGEND))}; })()`;
  await worldKey(p, 'x', SMOKE_KEYS.xray, 88);
  await holds(t, `${stripInMode(0)} && ${fluidRows('kinds')}`, `water: X shows the kinds' legend ending with ${XRAY_FLUID_LEGEND.join(' and ')}`, 5000, stripDetail(p));
  await worldKey(p, 'c', SMOKE_KEYS.xrayColor, 67);
  await holds(t, `${stripInMode(1)} && ${fluidRows('biomes')}`, `water: C shows the biome legend (${XRAY_BIOME_LEGEND.join(', ')})`, 5000, stripDetail(p));
  await worldKey(p, 'c', SMOKE_KEYS.xrayColor, 67);
  await holds(t, stripInMode(0), 'water: C again turns the strip back by cave type', 5000, stripDetail(p));
  await worldKey(p, 'x', SMOKE_KEYS.xray, 88);
  await holds(t, stripIs(false, XRAY_ALL_TEXT), 'water: X again turns the X-ray off', 5000, () => p.eval(STRIP_READ));

  await pressM(p);
  await p.until(OVERLAY_SHOWN, 'water: the overlay after M', 15_000);
  if (await p.eval<boolean>(WORLD_SPLIT)) {
    await p.click('#map-mode-full');
    await p.until(`!(${WORLD_SPLIT})`, 'water: the map in full screen', 5000);
  }
  await p.click('#map-tab-caves');
  await p.click('#map-caves-slice');
  await holds(t, `document.querySelector(${JSON.stringify(SV_FIELD)})?.value === 'caves' && document.querySelector(${JSON.stringify(SV_PLANE)})?.value === 'horizontal' && (${SLICE_Y}) === ${JSON.stringify(String(LAVA_POOL_Y))}`,
    `water: "Cave slice" opens the horizontal caves slice at the pool's y ${LAVA_POOL_Y}`, 5000, async () => ({ slice: await p.slice(), y: await p.eval(SLICE_Y) }));
  await holds(t, Page.fresh(128), 'water: the lava slice draws its 128² slice', 60_000, () => p.slice());
  await holds(t, `(${SLICE_LEGEND}).includes(${JSON.stringify(SLICE_LAVA)})`, `water: the slice through the lava pool lists ${SLICE_LAVA} in its legend`, 5000, () => p.eval(SLICE_LEGEND));
  await pressM(p);
  await p.until(OVERLAY_CLOSED, 'water: M closes the map', 10_000);
}

/**
 * A tier's half of `review-fast-vs-fancy.png` at the open `coastFancy` page: G and the Water select set to `tier` (the
 * stored setting, live), then, once the stream settled at SHOT_RD, the view cleared and three frames drawn, the PNG
 * (base64) of `FAST_FANCY_CLIP`.
 */
async function tierHalf(t: Smoke, tier: string): Promise<string> {
  const p = t.page;
  if ((await waterRow(t, `water shots: before ${tier}`)) !== null) await waterTierTo(t, tier, `water shots: ${tier}`);
  await holds(t, STREAM_SETTLED, `water shots: the stream settled at RD ${SHOT_RD} before the ${tier} half`, STREAM_SETTLED_MS,
    () => p.eval('[__wiTest.rd(), __wiTest.filled()]'));
  await sleep(500);
  await clearShotView(p);
  await frames(p, 3, `water shots: three frames before the ${tier} half`);
  const r = await p.cdp.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false, clip: { ...FAST_FANCY_CLIP, scale: 1 } });
  return String(r['data']);
}

/**
 * SP7a's review screenshots (`SP7A_SHOTS`, spec §13.9), with --shots only, each world page at its link's place on its
 * profile (`sp7aShotQuery`, RD 12), the counts hidden and the notices dismissed: one at each review link, the caves
 * with night vision (`SP7A_NIGHT_VISION`), the rest without; the X-ray at `floodedUnderSea` (its notice gone);
 * the horizontal caves slice from its pose ("Cave slice" at its y, the map in full screen, the drawer at its tallest);
 * night vision off; the two tiers at `coastFancy`, Fast's half left of Fancy's (`tierHalf`, joined in the page), the
 * stored tier put back.
 */
async function waterShots(t: Smoke): Promise<void> {
  const p = t.page;
  for (const id of SP7A_POSE_IDS) {
    if (!(await openCavePage(t, sp7aShotQuery(id), `water shots: ${id}`))) continue;
    const night = SP7A_NIGHT_VISION.includes(id);
    await nightVisionTo(t, night);
    // L's notice ("Night vision on/off") beside the "not saved" one: `clearShotView` dismisses one notice.
    for (let i = 0; i < 3 && (await p.eval<boolean>(`document.querySelectorAll('.world-notice-dismiss').length > 1`)); i++) await p.click('.world-notice-dismiss');
    await caveShot(t, SP7A_SHOTS[id], night ? 1600 : 500);
  }

  if (!(await openCavePage(t, sp7aShotQuery('floodedUnderSea'), 'water shots: the X-ray at floodedUnderSea'))) return;
  await worldKey(p, 'x', SMOKE_KEYS.xray, 88);
  await p.until(stripIs(true, XRAY_ALL_TEXT), 'water shots: the X-ray on', 5000);
  await sleep(6500); // X's first notice (6 s) gone
  await caveShot(t, SP7A_SHOTS.xrayFlooded);
  await worldKey(p, 'x', SMOKE_KEYS.xray, 88);
  // The horizontal caves slice from floodedUnderSea's pose (its y, the band at all), the map in full screen.
  await pressM(p);
  await p.until(OVERLAY_SHOWN, 'water shots: the overlay after M', 15_000);
  if (await p.eval<boolean>(WORLD_SPLIT)) {
    await p.click('#map-mode-full');
    await p.until(`!(${WORLD_SPLIT})`, 'water shots: the map in full screen', 5000);
  }
  await p.click('#map-tab-caves');
  await p.click('#map-caves-slice');
  await tallDrawer(p);
  await p.until(Page.fresh(128, `document.querySelector(${JSON.stringify(SV_FIELD)}).value === 'caves'`), 'water shots: the caves slice through floodedUnderSea', 60_000);
  await caveShot(t, SP7A_SHOTS.sliceAquifer);
  await pressM(p);
  await p.until(OVERLAY_CLOSED, 'water shots: M closes the map', 10_000);
  await nightVisionTo(t, false);

  if (!(await openCavePage(t, sp7aShotQuery('coastFancy'), 'water shots: the two tiers at coastFancy'))) return;
  const stored = await p.eval<string | null>(WATER_STORED);
  const fast = await tierHalf(t, 'fast');
  const fancy = await tierHalf(t, 'fancy');
  t.save(SP7A_SHOTS.fastVsFancy, Buffer.from(await p.eval<string>(`__wiSmoke.pngJoin(${JSON.stringify(fast)}, ${JSON.stringify(fancy)})`), 'base64'));
  if (stored !== null && stored !== 'fancy' && (await waterRow(t, 'water shots: the stored tier back')) !== null) await waterTierTo(t, stored, 'water shots: the stored tier back');
}

async function runWater(t: Smoke): Promise<void> {
  const p = t.page;
  t.step(`water: ${waterPageQuery(SP7A_POSES.coastFancy)} (coastFancy): the Water row in step with the setting and live; the underwater fog on at the underwater pose and off after surfacing; the X-ray legends' Flooded and Lava rows and the lava slice's legend in the lava pool`);
  const errors0 = t.errors.length;
  await setViewport(p, VIEWPORT.width, VIEWPORT.height);
  for (const [part, run] of [['the Water row', waterTierChecks], ['the underwater fog', underwaterChecks], ['the lava legends', lavaLegendChecks]] as const) {
    try {
      await run(t);
    } catch (e) {
      t.check(false, `water: ${part} stopped: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      await setViewport(p, VIEWPORT.width, VIEWPORT.height);
    }
  }
  t.check(t.errors.length === errors0, 'water: no page error', t.errors.slice(errors0));
  if (t.shots === null) return;
  try {
    await waterShots(t);
  } catch (e) {
    t.check(false, `water: the shots stopped: ${e instanceof Error ? e.message : String(e)}`);
  } finally {
    // The stored night vision is left off for whatever runs next.
    if (await p.eval<boolean>(`typeof __wiTest === 'object' && ${NIGHT_VISION_STORED}`).catch(() => false)) await nightVisionTo(t, false).catch(() => undefined);
    await setViewport(p, VIEWPORT.width, VIEWPORT.height);
  }
  t.check(t.errors.length === errors0, 'water: no page error during the shots', t.errors.slice(errors0));
}

// ---------------------------------------------------------------- the reveal step (SP7b spec §8, §13.6, §19)

/** The Simulation distance row as it reads (null when absent), with the stored simulation distance and RD. */
const SIM_ROW_READ = `(() => {
  const s = document.getElementById(${JSON.stringify(SIM_SETTING.id)});
  if (s === null) return null;
  let stored = {};
  try { stored = JSON.parse(localStorage.getItem(${JSON.stringify(SETTINGS_KEY)}) ?? '{}'); } catch { stored = {}; }
  return {
    label: s.closest('.help-setting')?.querySelector('.help-setting-label')?.textContent ?? null, shown: s.offsetParent !== null,
    values: [...s.options].map((o) => o.value), labels: [...s.options].map((o) => o.textContent), value: s.value,
    text: s.selectedOptions[0]?.textContent ?? null, storedSim: stored.simDistance ?? null, storedRd: stored.rd ?? null,
  };
})()`;
interface SimRowRead {
  readonly label: string | null; readonly shown: boolean; readonly values: string[]; readonly labels: string[]; readonly value: string;
  readonly text: string | null; readonly storedSim: number | null; readonly storedRd: number | null;
}
/** Whether the row reads labelled, shown, and offering `simOptions(bound)`. */
const simRowOk = (r: SimRowRead | null, bound: number): boolean => r !== null && r.shown && r.label === SIM_SETTING.label
  && sameJson(r.values, simOptions(bound).values) && sameJson(r.labels, simOptions(bound).labels);

/**
 * The Simulation distance row (SP7b spec §8, D10, §19): on the start screen (`/`), Settings shows it offering 2 … the
 * stored RD (`startSimBound`), and 2 is stored from there; at `SIM_LIVE_POSE` at RD 8 (`simLiveQuery`) G shows it offering
 * 2 … 8 with 2 selected, and with the stream settled the reveals stay idle for `SIM_IDLE_MS` (no spring column within
 * sim 2's disc); 8 picked, the Settings closed, a reveal starts within `SIM_START_MS` with no reload (live); the RD set
 * to 6 rebuilds the row to 2 … 6, back to 8 to 2 … 8 with 8 restored (in step with the RD); the explicit 6 picked shows
 * as "Default (6)", as a stored 6 does (rulings R24). The stored RD is put back as the start screen read it.
 */
async function revealSettingsChecks(t: Smoke): Promise<void> {
  const p = t.page;
  await p.goto(p.base, `document.getElementById('start-settings') !== null`);
  await p.click('#start-settings');
  if (!(await holds(t, SETTINGS_SHOWN, 'reveal: Settings opens over the start screen', 5000, () => p.eval(START_READ)))) return;
  const start = await p.eval<SimRowRead | null>(SIM_ROW_READ);
  const storedRd = start?.storedRd ?? null;
  const bound = startSimBound(storedRd);
  t.check(simRowOk(start, bound) && start!.value === String(start!.storedSim ?? SIM_SETTING.defaultSim),
    `reveal: on the start screen (/), Settings shows the "${SIM_SETTING.label}" row offering 2 … ${bound} (the stored RD: ${storedRd ?? `none, ${SIM_SETTING.rdMax}`}), "Default (${Math.min(SIM_SETTING.defaultSim, bound)})" first`, start);
  // From storing sim 2 on, the finally puts the stored values back whatever throws (SP7b rulings R38 M2).
  try {
    await p.choose(`#${SIM_SETTING.id}`, String(REVEAL_SIM_LOW));
    await holds(t, `(${SIM_ROW_READ})?.storedSim === ${REVEAL_SIM_LOW}`, `reveal: the start screen's ${REVEAL_SIM_LOW} is stored`, 5000, () => p.eval(SIM_ROW_READ));
    await p.key('Escape', 'Escape', 27);
    await holds(t, SETTINGS_HIDDEN, 'reveal: Esc closes the Settings over the start screen', 5000, () => p.eval(START_READ));

    const settings = async (what: string): Promise<SimRowRead | null> => {
      await worldKey(p, 'g', SMOKE_KEYS.settings, 71);
      if (!(await holds(t, SETTINGS_SHOWN, `reveal: G opens the Settings (${what})`, 5000, () => p.eval(FOCUSED)))) return null;
      return p.eval<SimRowRead | null>(SIM_ROW_READ);
    };
    const close = async (what: string): Promise<boolean> => {
      await p.key('Escape', 'Escape', 27);
      return holds(t, SETTINGS_HIDDEN, `reveal: Esc closes the Settings (${what})`, 5000, () => p.eval(FOCUSED));
    };
    if (!(await openCavePage(t, simLiveQuery(), `reveal: the live check's place at RD ${REVEAL_RD}`))) return;
    const settled = `__wiTest.rd() >= ${REVEAL_RD} && __wiTest.filled() === __wiTest.rd()`;
    if (!(await holds(t, settled, `reveal: the stream settled at RD ${REVEAL_RD}`, STREAM_SETTLED_MS, () => p.eval('[__wiTest.rd(), __wiTest.filled()]')))) return;
    const atLow = await settings(`RD ${REVEAL_RD}, sim ${REVEAL_SIM_LOW}`);
    t.check(simRowOk(atLow, REVEAL_RD) && atLow!.value === String(REVEAL_SIM_LOW),
      `reveal: at RD ${REVEAL_RD} the row offers 2 … ${REVEAL_RD} and reads the stored ${REVEAL_SIM_LOW}`, atLow);
    if (!(await close(`sim ${REVEAL_SIM_LOW}`))) return;
    let busy = 0;
    for (const t0 = Date.now(); Date.now() - t0 < SIM_IDLE_MS; await sleep(250)) busy = Math.max(busy, await p.eval<number>('__wiTest.revealActive()'));
    t.check(busy === 0, `reveal: at sim ${REVEAL_SIM_LOW} no reveal starts in ${SIM_IDLE_MS / 1000} s (revealActive() read at most ${busy}: no spring column within its disc)`, busy);
    if ((await settings(`sim ${REVEAL_SIM_LOW} → ${REVEAL_RD}`)) === null) return;
    await p.choose(`#${SIM_SETTING.id}`, String(REVEAL_RD));
    await holds(t, `(${SIM_ROW_READ})?.storedSim === ${REVEAL_RD}`, `reveal: the row's ${REVEAL_RD} is stored`, 5000, () => p.eval(SIM_ROW_READ));
    if (!(await close(`sim ${REVEAL_RD}`))) return;
    await holds(t, '__wiTest.revealActive() > 0', `reveal: sim ${REVEAL_SIM_LOW} → ${REVEAL_RD} is live: a reveal starts with no reload`, SIM_START_MS, () => p.eval('__wiTest.revealActive()'));
    if ((await settings('the RD changes')) === null) return;
    await p.choose(`#${SIM_SETTING.rdId}`, String(REVEAL_RD_LOWER));
    const lower = await p.eval<SimRowRead | null>(SIM_ROW_READ);
    t.check(simRowOk(lower, REVEAL_RD_LOWER) && lower!.storedSim === REVEAL_RD,
      `reveal: the RD ${REVEAL_RD} → ${REVEAL_RD_LOWER} rebuilds the row to 2 … ${REVEAL_RD_LOWER}, the stored ${REVEAL_RD} kept (in step with the RD)`, lower);
    await p.choose(`#${SIM_SETTING.rdId}`, String(REVEAL_RD));
    const back = await p.eval<SimRowRead | null>(SIM_ROW_READ);
    t.check(simRowOk(back, REVEAL_RD) && back!.value === String(REVEAL_RD),
      `reveal: the RD back to ${REVEAL_RD} offers 2 … ${REVEAL_RD} again and restores ${REVEAL_RD}`, back);
    await p.eval(`(() => { const s = document.getElementById(${JSON.stringify(SIM_SETTING.id)}); s.focus(); s.selectedIndex = [...s.options].findIndex((o) => o.textContent === '6'); s.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
    const six = await p.eval<SimRowRead | null>(SIM_ROW_READ);
    t.check(six !== null && six.storedSim === SIM_SETTING.defaultSim && six.text === `Default (${SIM_SETTING.defaultSim})`,
      `reveal: the explicit 6 picked is stored and shows as "Default (${SIM_SETTING.defaultSim})" (rulings R24)`, six);
    await close('the RD changes');
  } finally {
    // The stored RD and simulation distance as the start screen read them (the profile `--shots` keeps).
    await p.eval(`(() => { const k = ${JSON.stringify(SETTINGS_KEY)}; let s = {}; try { s = JSON.parse(localStorage.getItem(k) ?? '{}'); } catch { s = {}; } s.rd = ${JSON.stringify(storedRd)}; s.simDistance = ${start?.storedSim ?? SIM_SETTING.defaultSim}; localStorage.setItem(k, JSON.stringify(s)); return true; })()`).catch(() => undefined);
  }
}

/** The least, median and largest summed |Δr| + |Δg| + |Δb| of `px` between captures `a` and `b` (the calibration's record). */
function changeRange(a: { readonly width: number; readonly rgba: Uint8Array }, b: { readonly width: number; readonly rgba: Uint8Array }, px: ReadonlyArray<readonly [number, number]>): string {
  const d = px.map(([x, y]) => { const u = pixelAt(a, x, y); const v = pixelAt(b, x, y); return Math.abs(u[0]! - v[0]!) + Math.abs(u[1]! - v[1]!) + Math.abs(u[2]! - v[2]!); }).sort((m, n) => m - n);
  return `${d[0]} / ${d[d.length >> 1]} / ${d[d.length - 1]}`;
}

/** The share of `px` that changed between captures `a` and `b` (`pixelChanged`). */
function changedShare(a: { readonly width: number; readonly rgba: Uint8Array }, b: { readonly width: number; readonly rgba: Uint8Array }, px: ReadonlyArray<readonly [number, number]>): number {
  return px.filter(([x, y]) => pixelChanged(pixelAt(a, x, y), pixelAt(b, x, y))).length / px.length;
}

/**
 * Polls the page expression `pred` every 25 ms (bounded by `ms`): its first value that is not null with the wall clock
 * then, or null. For the first frame after the loading screen lifts (`until`'s once-a-frame check runs after it).
 */
async function pollValue<T>(p: Page, pred: string, ms: number): Promise<{ readonly value: T; readonly at: number } | null> {
  for (const t0 = Date.now(); Date.now() - t0 <= ms; await sleep(25)) {
    const value = await p.eval<T | null>(`(() => { try { return ${pred}; } catch { return null; } })()`).catch(() => null);
    if (value !== null) return { value, at: Date.now() };
  }
  return null;
}

/**
 * The reveal at `waterfall1` (spec §13.6, rulings P43, P45), its link at RD 4 in the capture mode (`fallPageQuery`):
 * the first frame after the loading screen lifts, then, once the fall's reveal started and the reveals ended
 * (`REVEALS_IDLE`, at most `FALL_REVEAL_MS`), three frames and the last: the pixel column under the outlet
 * (`fallPixels`) was dry on the first and is water on the last (at least `FALL_WATER_MIN` of it changed,
 * `pixelChanged`), while the strips beside it (`fallStripPixels`) did not move (at most `FALL_DRY_MAX`). With --shots
 * both frames are kept (`reveal-fall-dry.png`, `reveal-fall-water.png`, not committed).
 */
async function revealFallChecks(t: Smoke): Promise<void> {
  const p = t.page;
  await p.goto(`${p.base}${fallPageQuery()}`, 'window.__wiWorld !== undefined');
  const lift = await pollValue<boolean>(p, 'window.__wiWorld.revealed === true || null', WORLD_MS);
  if (lift === null) {
    t.check(false, `reveal: waterfall1's page revealed within ${WORLD_MS / 1000} s`);
    return;
  }
  const first = await p.capture();
  const firstMs = Date.now() - lift.at;
  t.save('reveal-fall-dry.png', first.png);
  // The column is projected at the page's own field of view: the stored one, which `settings-world` leaves at 80.
  const fov = await p.eval<number>('__wiTest.fov()');
  const fovOk = typeof fov === 'number' && fov > 0 && fov < 180;
  t.check(fovOk, `reveal: waterfall1's page reads its field of view (__wiTest.fov() ${fov})`, fov);
  if (!fovOk) return;
  await holds(t, '__wiTest.revealActive() > 0', "reveal: waterfall1's reveal starts", 30_000, () => p.eval('__wiTest.revealActive()'));
  if (!(await holds(t, REVEALS_IDLE, 'reveal: the reveals end', FALL_REVEAL_MS, () => p.eval('__wiTest.revealActive()')))) return;
  await frames(p, 3, 'reveal: three frames after the reveals ended');
  const last = await p.capture();
  t.save('reveal-fall-water.png', last.png);
  const column = changedShare(first, last, fallPixels(fov));
  const strips = changedShare(first, last, fallStripPixels(fov));
  t.record(`the fall's summed change at FOV ${fov}: column ${changeRange(first, last, fallPixels(fov))}, strips ${changeRange(first, last, fallStripPixels(fov))}`);
  t.check(column >= FALL_WATER_MIN,
    `reveal: at waterfall1 (RD ${WORLD_RD}, FOV ${fov}) the fall's pixel column under the outlet was dry on the first frame after the lift (${firstMs} ms after it) and is water once the reveals ended: ${(column * 100).toFixed(1)} % of its ${fallPixels(fov).length} px changed by ≥ ${FALL_DELTA_MIN} (≥ ${FALL_WATER_MIN * 100} %; SwiftShader's tolerance)`, column);
  t.check(strips <= FALL_DRY_MAX,
    `reveal: the strips ${FALL_STRIP_PX} px beside the column did not move meanwhile: ${(strips * 100).toFixed(1)} % changed (≤ ${FALL_DRY_MAX * 100} %), so the change is the fall's`, strips);
}

/**
 * The opened world (rulings R22, spec §5.3): New world with seed 42 and amplified, its page with the hook at RD 4, M and
 * a click teleport to `waterfall1`'s eye, the stream settled and the pose flushed; a reload opens it with its pose saved
 * (`openDisc` at the lift), and at the first reading once the loading screen is removed (the fade ended)
 * `revealActive()` reads 0: no fall is partial; it stays 0 on every frame for `SIM_IDLE_MS` (rulings R38 M1).
 */
async function revealOpenedChecks(t: Smoke): Promise<void> {
  const p = t.page;
  await p.goto(p.base, `document.getElementById('start-new') !== null`);
  await p.click('#start-new');
  await p.until(`document.getElementById('new-world')?.hidden === false`, 'reveal: New world', 5000);
  await p.typeInto('#new-seed', REVEAL_WORLD.seed);
  await p.choose('#new-preset', REVEAL_WORLD.preset);
  await p.click('#new-create');
  const reached = await polled(p, 'window.__wiWorld !== undefined', 30_000);
  const id = createdWorldId(await p.eval<string>('location.pathname + location.search'));
  t.check(reached !== null && id !== null, `reveal: Create (seed ${REVEAL_WORLD.seed}, ${REVEAL_WORLD.preset}) reaches /?world=<id>`, id);
  if (id === null) return;
  await p.goto(`${p.base}${savedWorldQuery(id)}&rd=${WORLD_RD}`, 'window.__wiWorld !== undefined');
  if (!(await savedRevealed(t, 'reveal: the new world'))) return;
  const target = { x: SP7B_AT.waterfall1[0], z: SP7B_AT.waterfall1[1] };
  const cam = await hookPose(p);
  await pressM(p);
  await p.until(OVERLAY_SHOWN, 'reveal: the overlay after M', 15_000);
  if (await p.eval<boolean>(WORLD_SPLIT)) {
    await p.click('#map-mode-full');
    await p.until(`!(${WORLD_SPLIT})`, 'reveal: the map in full screen', 5000);
  }
  const box = await p.eval<Box>(MAP_CANVAS_BOX);
  const click = { x: Math.round(box.x + box.width / 2 + (target.x - cam.x) / WORLD_MAP_BPP), y: Math.round(box.y + box.height / 2 + (target.z - cam.z) / WORLD_MAP_BPP) };
  await p.clickAt(click.x, click.y);
  if (!(await holds(t, `__wiTest.lastLanding() !== null && (${OVERLAY_CLOSED})`, `reveal: the click at waterfall1's eye (${target.x}, ${target.z}) teleports`, 10_000, () => hookPose(p)))) return;
  const landed = await hookPose(p);
  t.check(Math.abs(landed.x - target.x) <= WORLD_MAP_BPP && Math.abs(landed.z - target.z) <= WORLD_MAP_BPP,
    `reveal: the camera at (${landed.x.toFixed(1)}, ${landed.z.toFixed(1)}), within ${WORLD_MAP_BPP} blocks of waterfall1's eye`, { cam, click, landed });
  await holds(t, WATER_STREAM_SETTLED, `reveal: the stream settled at RD ${WORLD_RD} at waterfall1`, STREAM_SETTLED_MS, () => p.eval('[__wiTest.rd(), __wiTest.filled()]'));
  await holds(t, REVEALS_IDLE, "reveal: the new world's reveals end there", FALL_REVEAL_MS, () => p.eval('__wiTest.revealActive()'));
  const flushed = await p.eval<{ ok: boolean }>('__wiTest.flushNow()');
  t.check(flushed.ok, 'reveal: flushNow() saves the pose', flushed);
  await p.eval(MARK_DOCUMENT);
  await p.cdp.send('Page.reload', {});
  const read = await pollValue<{ active: number; frames: number; x: number; z: number }>(p,
    `window.__wiSmokeOld === undefined && window.__wiWorld?.revealed === true && document.getElementById('loading-screen') === null && typeof __wiTest === 'object' ? { active: __wiTest.revealActive(), frames: window.__wiWorld.frames, x: __wiTest.pose().x, z: __wiTest.pose().z } : null`,
    WORLD_MS);
  t.check(read !== null && Math.abs(read.value.x - landed.x) <= 0.5 && Math.abs(read.value.z - landed.z) <= 0.5,
    `reveal: the reload opens the world at its saved pose (${read === null ? '?' : `${read.value.x.toFixed(1)}, ${read.value.z.toFixed(1)}`})`, read);
  t.check(read !== null && read.value.active === 0,
    `reveal: once the loading screen's fade ends the opened world shows no partial fall: revealActive() ${read?.value.active ?? '?'} (frame ${read?.value.frames ?? '?'}; rulings R22)`, read);
  // Held at 0 on every frame (rAF, so a short replay cannot fall between polls) while the stream stays settled: a replay
  // or a capped finishing write starting frames after the fade fails it (SP7b rulings R38 M1).
  if (read !== null && read.value.active === 0) {
    const most = await p.eval<number>(`new Promise((done) => { const t0 = performance.now(); let m = 0; const f = () => { m = Math.max(m, __wiTest.revealActive()); if (performance.now() - t0 < ${SIM_IDLE_MS}) requestAnimationFrame(f); else done(m); }; f(); })`, untilBoundMs(SIM_IDLE_MS));
    t.check(most === 0, `reveal: revealActive() stays 0 for ${SIM_IDLE_MS / 1000} s after the fade (largest ${most}; no fall partial or replaying, rulings R22)`, most);
  }
}

/** The "Frames are slow" notice dismissed if it shows (the capture mode keeps it: SwiftShader at RD 12 trips it). */
async function dismissSlow(p: Page): Promise<void> {
  if (await p.eval<boolean>(`document.getElementById('world-slow-dismiss') !== null`)) await p.click('#world-slow-dismiss');
}

/** Sets the stored night vision and, when given, the water tier, on the current page's origin (the next page opens with them). */
async function storeShotSettings(p: Page, nightVision: boolean, water: 'fast' | 'fancy' | null): Promise<void> {
  await p.eval(`(() => { const k = ${JSON.stringify(SETTINGS_KEY)}; let s = {}; try { s = JSON.parse(localStorage.getItem(k) ?? '{}'); } catch { s = {}; } s.nightVision = ${nightVision}; ${water === null ? '' : `s.water = ${JSON.stringify(water)};`} localStorage.setItem(k, JSON.stringify(s)); return true; })()`);
}

/**
 * SP7b's review shots (`SP7B_SHOTS`, spec §13.6), with --shots only, each on a page of its own at its link's place
 * (`sp7bShotQuery`: RD 12, the capture mode), night vision stored for `SP7B_NIGHT_VISION` and the tier for a tier's
 * shot before the page opens (Fancy, the default, for every other shot): a link's sequence (`shotTimes`) on the wall
 * clock from its loading screen's lift (rulings P45), each frame requested at most `SHOT_LATE_MAX_S` after its time,
 * then its other shots once the stream settled at RD 12 and the reveals ended (`REVEALS_IDLE`). The stored settings are
 * put back as read (an absent tier deleted).
 */
async function revealShots(t: Smoke): Promise<void> {
  const p = t.page;
  const stored = await p.eval<{ nightVision: boolean; water: 'fast' | 'fancy' | null }>(`(() => { let s = {}; try { s = JSON.parse(localStorage.getItem(${JSON.stringify(SETTINGS_KEY)}) ?? '{}'); } catch { s = {}; } return { nightVision: s.nightVision === true, water: s.water ?? null }; })()`);
  try {
    for (const id of SP7B_POSE_IDS) {
      const night = SP7B_NIGHT_VISION.includes(id);
      const times = shotTimes(id);
      if (times.length > 0) {
        await storeShotSettings(p, night, 'fancy');
        await p.goto(`${p.base}${sp7bShotQuery(id)}`, 'window.__wiWorld !== undefined');
        const lift = await pollValue<boolean>(p, 'window.__wiWorld.revealed === true || null', WORLD_MS);
        if (lift === null) {
          t.check(false, `reveal shots: ${id} revealed within ${WORLD_MS / 1000} s`);
          continue;
        }
        const taken: string[] = [];
        for (const s of times) {
          await sleep(lift.at + 1000 * s - Date.now());
          await dismissSlow(p);
          const late = (Date.now() - lift.at) / 1000 - s;
          const r = await p.cdp.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
          taken.push(`${s} s at ${((Date.now() - lift.at) / 1000).toFixed(2)} s`);
          t.save(sp7bShotFile(id, s, null), Buffer.from(String(r['data']), 'base64'));
          t.check(late <= SHOT_LATE_MAX_S, `reveal shots: ${id}'s ${s} s frame requested ${late.toFixed(2)} s after its time (≤ ${SHOT_LATE_MAX_S} s)`, late);
        }
        console.log(`  ${id}'s sequence after the lift: ${taken.join(', ')}`);
      }
      for (const s of SP7B_SHOTS.filter((x) => x.pose === id && x.t === null)) {
        await storeShotSettings(p, night, s.tier ?? 'fancy');
        if (!(await openCavePage(t, sp7bShotQuery(id), `reveal shots: ${s.file}`))) continue;
        await holds(t, STREAM_SETTLED, `reveal shots: the stream settled at RD ${SHOT_RD} before ${s.file}`, STREAM_SETTLED_MS, () => p.eval('[__wiTest.rd(), __wiTest.filled()]'));
        // The reveals start a few frames after the lift (§5.2: every member's 3 × 3 shown): one is waited for (a link
        // with none in its simulation distance waits out the bound), then their end.
        await p.until('__wiTest.revealActive() > 0', `reveal shots: a reveal starts before ${s.file}`, REVEAL_START_MS).catch(() => 0);
        await holds(t, REVEALS_IDLE, `reveal shots: the reveals ended before ${s.file}`, REVEALS_IDLE_MS, () => p.eval('__wiTest.revealActive()'));
        await sleep(night ? 1600 : 500);
        await dismissSlow(p);
        await frames(p, 3, `reveal shots: three frames before ${s.file}`);
        t.save(s.file, (await p.capture()).png);
      }
    }
  } finally {
    // Exactly as read: an absent tier deleted, not left at the last shot's.
    await p.eval(`(() => { const k = ${JSON.stringify(SETTINGS_KEY)}; let s = {}; try { s = JSON.parse(localStorage.getItem(k) ?? '{}'); } catch { s = {}; } s.nightVision = ${stored.nightVision}; ${stored.water === null ? 'delete s.water;' : `s.water = ${JSON.stringify(stored.water)};`} localStorage.setItem(k, JSON.stringify(s)); return true; })()`).catch(() => undefined);
  }
}

async function runReveal(t: Smoke): Promise<void> {
  const p = t.page;
  t.step(`reveal: the Simulation distance row on the start screen (2 … the stored RD) and at RD ${REVEAL_RD} (2 … ${REVEAL_RD}, in step with the RD and live); ${fallPageQuery()} (waterfall1): the fall's pixel column dry on the first frame after the lift and water once the reveals ended; an opened world with no partial fall after the fade`);
  const errors0 = t.errors.length;
  await setViewport(p, VIEWPORT.width, VIEWPORT.height);
  for (const [part, run] of [['the Simulation distance row', revealSettingsChecks], ["waterfall1's fall", revealFallChecks], ['the opened world', revealOpenedChecks]] as const) {
    try {
      await run(t);
    } catch (e) {
      t.check(false, `reveal: ${part} stopped: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  t.check(t.errors.length === errors0, 'reveal: no page error', t.errors.slice(errors0));
  if (t.shots === null) return;
  try {
    await revealShots(t);
  } catch (e) {
    t.check(false, `reveal: the shots stopped: ${e instanceof Error ? e.message : String(e)}`);
  }
  t.check(t.errors.length === errors0, 'reveal: no page error during the shots', t.errors.slice(errors0));
}

// ---------------------------------------------------------------- the sim step (SP7c spec §12.4, §13.1)

/** The HUD line matching `SIM_HUD_RE`, or null (the HUD's lines as `HUD_TEXT` joins them). */
export function simHudLine(hud: string): string | null {
  return hud.split('\n').find((l) => SIM_HUD_RE.test(l)) ?? null;
}

/** The page's sim tick count (`__wiTest.simTicks()`), the review sequences' clock. */
const simTicksOf = (p: Page) => (): Promise<number> => p.eval<number>('__wiTest.simTicks()');

/**
 * Link `id`'s edits with `afterS` in [from, to) replayed through the hook (`SP7C_ACTIONS`), each once the link's
 * simulated clock reads its `afterS` (`simSecondsAt`): the replies ('the sim too slow' for one whose wait gave up).
 */
async function sp7cActions(p: Page, id: Sp7cPoseId, sim: SimClockState, from: number, to: number): Promise<string[]> {
  const out: string[] = [];
  for (const a of SP7C_ACTIONS[id].filter((x) => x.afterS >= from && x.afterS < to)) {
    if ((await simSecondsAt(simTicksOf(p), sim, a.afterS)) === null) out.push('the sim too slow');
    else out.push(await p.eval<string>(`__wiTest.edit(${a.at.join(', ')}, ${a.state}, ${a.fluid})`));
  }
  return out;
}

/**
 * The `sim` step's checks (SP7c spec §12.4, §13.1): `lakeRim`'s place at RD 4 (`simStepQuery`), the reveals idle
 * (`REVEALS_IDLE`), then the rim broken through the hook (`SP7C_ACTIONS.lakeRim`, reply 'ok'): the sim posts a `ticked`
 * with changes (`__wiTest.simTicked()` above its value before the edit) within `SIM_TICKED_MS`, and the HUD (F3 if
 * hidden) shows a sim line matching `SIM_HUD_RE` within `SIM_HUD_MS`.
 */
async function simChecks(t: Smoke): Promise<void> {
  const p = t.page;
  if (!(await openCavePage(t, simStepQuery(), 'sim: the lakeRim pose'))) return;
  if (!(await holds(t, REVEALS_IDLE, 'sim: the reveals idle at lakeRim', REVEALS_IDLE_MS, () => p.eval('__wiTest.revealActive()')))) return;
  const before = await p.eval<number>('__wiTest.simTicked()');
  const replies = await sp7cActions(p, 'lakeRim', { base: await simTicksOf(p)(), skipped: 0 }, 0, Infinity);
  t.check(replies.length === 1 && replies[0] === 'ok', `sim: lakeRim's rim ${SP7C_ACTIONS.lakeRim[0]!.at.join(', ')} broken through the edit path (reply ${replies.join(', ')})`, replies);
  if (replies[0] !== 'ok') return;
  await holds(t, `__wiTest.simTicked() > ${before}`, `sim: a ticked post with changes after the rim broke (simTicked() above ${before})`, SIM_TICKED_MS, () => p.eval('__wiTest.simTicked()'));
  await hudOn(t, 'sim');
  let line: string | null = null;
  for (const t0 = Date.now(); line === null && Date.now() - t0 <= SIM_HUD_MS; await sleep(HUD_POLL_MS)) line = simHudLine(await p.eval<string>(HUD_TEXT));
  t.check(line !== null, `sim: the HUD's sim line (${line ?? 'none'}) matches ${SIM_HUD_RE.source}`, await p.eval<string>(HUD_TEXT));
}

/**
 * SP7c's review shots (`SP7C_SHOTS`, spec §13.1), with --shots only, each link on a page of its own at its place
 * (`sp7cShotQuery`: RD 12, the capture mode), night vision stored for `SP7C_NIGHT_VISION` (Fancy stored for every
 * link), the stream settled at RD 12 and the reveals ended (`REVEALS_IDLE`); then its action replayed (each edit at its
 * `afterS` after the first, reply 'ok') and a shot at each second of its sequence after the first edit (`SP7C_SEQUENCES`),
 * else one 2 s after its action (or at once, with none), every time on the link's simulated clock (`simSecondsAt`: the
 * sim's ticks at `SHOT_TPS`, so a name states the simulated time at any TPS; each frame at most `SHOT_LATE_MAX_S` of
 * ticks late, or the water at rest). The stored settings are put back as read (an absent tier deleted).
 */
async function simShots(t: Smoke): Promise<void> {
  const p = t.page;
  const stored = await p.eval<{ nightVision: boolean; water: 'fast' | 'fancy' | null }>(`(() => { let s = {}; try { s = JSON.parse(localStorage.getItem(${JSON.stringify(SETTINGS_KEY)}) ?? '{}'); } catch { s = {}; } return { nightVision: s.nightVision === true, water: s.water ?? null }; })()`);
  try {
    for (const id of SP7C_POSE_IDS) {
      const night = SP7C_NIGHT_VISION.includes(id);
      await storeShotSettings(p, night, 'fancy');
      if (!(await openCavePage(t, sp7cShotQuery(id), `sim shots: ${id}`))) continue;
      await holds(t, STREAM_SETTLED, `sim shots: the stream settled at RD ${SHOT_RD} at ${id}`, STREAM_SETTLED_MS, () => p.eval('[__wiTest.rd(), __wiTest.filled()]'));
      await p.until('__wiTest.revealActive() > 0', `sim shots: a reveal starts at ${id}`, REVEAL_START_MS).catch(() => 0);
      await holds(t, REVEALS_IDLE, `sim shots: the reveals ended at ${id}`, REVEALS_IDLE_MS, () => p.eval('__wiTest.revealActive()'));
      await sleep(night ? 1600 : 500);
      await dismissSlow(p);
      const actions = SP7C_ACTIONS[id];
      const times = SP7C_SEQUENCES[id] ?? [actions.length === 0 ? 0 : (actions.at(-1)!.afterS + 2)];
      // The link's simulated clock (§13.1): its first edit at tick `base`, each time below in simulated seconds.
      const sim: SimClockState = { base: await simTicksOf(p)(), skipped: 0 };
      const t0 = Date.now();
      const replies: string[] = [];
      const taken: string[] = [];
      let from = 0;
      for (const s of times) {
        replies.push(...await sp7cActions(p, id, sim, from, s + 1e-9));
        from = s + 1e-9;
        const at = await simSecondsAt(simTicksOf(p), sim, s);
        await dismissSlow(p);
        const r = await p.cdp.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
        const after = (await simTicksOf(p)()) - sim.base;
        const file = sp7cShotFile(id, SP7C_SEQUENCES[id] === undefined ? null : s);
        const how = at === null ? 'the sim too slow' : at.rest ? `at rest after ${at.ticks} ticks` : `${at.ticks} ticks`;
        taken.push(`${s} s: ${how} (${after} after the frame), ${((Date.now() - t0) / 1000).toFixed(0)} s of wall clock`);
        t.save(file, Buffer.from(String(r['data']), 'base64'));
        // A frame shows its simulated time: reached by ticks, at most SHOT_LATE_MAX_S late on the link's clock (its
        // ticks since the base plus the seconds skipped at rest before it, so a frame after a rest skip is judged too),
        // or the water at rest.
        const lateS = after / SHOT_TPS + sim.skipped - s;
        t.check(at !== null && (at.rest || lateS <= SHOT_LATE_MAX_S), `sim shots: ${file} at ${s} s simulated: ${how}, ${after} ticks after the frame, ${lateS.toFixed(2)} s late (≤ ${SHOT_LATE_MAX_S} s unless at rest)`, { at, after, lateS });
      }
      replies.push(...await sp7cActions(p, id, sim, from, Infinity));
      t.check(replies.length === actions.length && replies.every((r) => r === 'ok'), `sim shots: ${id}'s action through the edit path (${replies.join(', ') || 'none'})`, replies);
      console.log(`  ${id}'s shots after its first edit: ${taken.join('; ')}`);
    }
  } finally {
    await p.eval(`(() => { const k = ${JSON.stringify(SETTINGS_KEY)}; let s = {}; try { s = JSON.parse(localStorage.getItem(k) ?? '{}'); } catch { s = {}; } s.nightVision = ${stored.nightVision}; ${stored.water === null ? 'delete s.water;' : `s.water = ${JSON.stringify(stored.water)};`} localStorage.setItem(k, JSON.stringify(s)); return true; })()`).catch(() => undefined);
  }
}

/** Ctrl+Z on the world's page: 'ok' once the block history has one step fewer to undo, else why not. */
async function undoLinkStep(p: Page): Promise<string> {
  const { size } = await hookHistory(p);
  if (size === 0) return 'nothing to undo';
  await p.blur();
  await p.undoKey();
  return p.until(`__wiTest.blockHistory().size === ${size - 1}`, 'the undone step', UNDO_LINK_MS).then(() => 'ok', () => 'not undone');
}

/**
 * The edits of `actions` with `afterS` in [from, to) replayed through the hook (an SP7d, SP7f or SP7e link's), each once
 * the link's simulated clock reads its `afterS` (`simSecondsAt`): a tool's box through `__wiTest.tool`, an undo by
 * Ctrl+Z, a take through `__wiTest.take`, any other edit through `__wiTest.edit`; the replies ('the sim too slow' for
 * one whose wait gave up).
 */
async function linkActions(p: Page, actions: readonly Sp7eAction[], sim: SimClockState, from: number, to: number): Promise<string[]> {
  const out: string[] = [];
  for (const a of actions.filter((x) => x.afterS >= from && x.afterS < to)) {
    const at = await simSecondsAt(simTicksOf(p), sim, a.afterS);
    if (at?.rest === true) await tellSkipped(p, sim.skipped);
    if (at === null) out.push('the sim too slow');
    else if (a.tool !== undefined) out.push(await p.eval<string>(`__wiTest.tool('${a.tool}', ${JSON.stringify(a.at)}, ${JSON.stringify(a.to ?? a.at)}, ${(a.state << 8) | a.fluid})`));
    else if (a.undo === true) out.push(await undoLinkStep(p));
    else if (a.take === true) out.push((await p.eval<{ reply: string }>(`__wiTest.take(${a.at.join(', ')})`)).reply);
    else out.push(await p.eval<string>(`__wiTest.edit(${a.at.join(', ')}, ${a.state}, ${a.fluid})`));
  }
  return out;
}

/**
 * The replies a link's actions expect (SP7d spec §12.1, D4): 'ok', but a take aimed at a voxel no earlier edit of the
 * link put water into is a take on generated water, and every generated body the links take from is permanent, so it
 * is refused `'permanent'` (`bucketPlain`'s take on the lake, `bucketFill`'s from the sea).
 */
function sp7dReplies(actions: readonly Sp7dAction[]): string[] {
  const poured = new Set<string>();
  return actions.map((a) => {
    const key = a.at.join(',');
    if (a.take !== true) {
      if (a.fluid !== 0) poured.add(key);
      return 'ok';
    }
    return poured.has(key) ? 'ok' : 'permanent';
  });
}

/**
 * A set of review links `linkShots` shoots (SP7d's, SP7f's, SP7e's, SP8a's, SP8b1's, SP8c1's): the checks' label, the links in order, each
 * link's shot page, action, sequence and file, the links shot with night vision and, for a set that has them, its readings.
 */
interface LinkShotSet<Id extends string> {
  readonly label: string;
  readonly ids: readonly Id[];
  readonly query: (id: Id) => string;
  /** What a link does; one not named does nothing. */
  readonly actions: Readonly<Partial<Record<Id, readonly Sp7eAction[]>>>;
  readonly sequences: Readonly<Partial<Record<Id, readonly number[]>>>;
  /** What must hold at a link, checked at its simulated second (SP7e spec §20); one not named has no reading. The beds come last, after a click. */
  readonly readings?: Readonly<Partial<Record<Id, readonly Sp8c1Reading[]>>>;
  /** The links whose frames are read, and for how many seconds (`SP7E_FRAMES_S`). */
  readonly framesS?: Readonly<Partial<Record<Id, number>>>;
  /** The links shot with the X-ray on. */
  readonly xray?: readonly Id[];
  readonly nightVision: readonly Id[];
  readonly file: (id: Id, t: number | null) => string;
  /** How long a link waits for its reveals to end (ms). */
  readonly revealsIdleMs: number;
}

/** SP7d's review links as `linkShots` shoots them (SP7d spec §12.1). */
const SP7D_LINK_SET: LinkShotSet<Sp7dPoseId> = {
  label: 'SP7d shots', ids: SP7D_POSE_IDS, query: sp7dShotQuery, actions: SP7D_ACTIONS, sequences: SP7D_SEQUENCES,
  nightVision: SP7D_NIGHT_VISION, file: sp7dShotFile, revealsIdleMs: REVEALS_IDLE_MS,
};

/** SP7f's review links as `linkShots` shoots them (SP7f spec §12). */
const SP7F_LINK_SET: LinkShotSet<Sp7fPoseId> = {
  label: 'SP7f shots', ids: SP7F_POSE_IDS, query: sp7fShotQuery, actions: SP7F_ACTIONS, sequences: SP7F_SEQUENCES,
  nightVision: SP7F_NIGHT_VISION, file: sp7fShotFile, revealsIdleMs: SP7F_REVEALS_IDLE_MS,
};

/** SP7e's review links as `linkShots` runs them (SP7e spec §20): each with its readings. */
const SP7E_LINK_SET: LinkShotSet<Sp7ePoseId> = {
  label: 'SP7e links', ids: SP7E_POSE_IDS, query: sp7eShotQuery, actions: SP7E_ACTIONS, sequences: SP7E_SEQUENCES, readings: SP7E_READINGS, framesS: SP7E_FRAMES_S,
  nightVision: SP7E_NIGHT_VISION, file: sp7eShotFile, revealsIdleMs: SP7F_REVEALS_IDLE_MS,
};

/** SP8a's review links as `linkShots` runs them (SP8a spec §9, §11): the places as generated, and four that edit, with their readings. */
export const SP8A_LINK_SET: LinkShotSet<Sp8aPoseId> = {
  label: 'SP8a links', ids: SP8A_POSE_IDS, query: sp8aShotQuery, actions: SP8A_ACTIONS, sequences: SP8A_SEQUENCES, readings: SP8A_READINGS,
  nightVision: SP8A_NIGHT_VISION, file: sp8aShotFile, revealsIdleMs: SP7F_REVEALS_IDLE_MS,
};

/** SP8b1's review links as `linkShots` runs them (SP8b1 spec §10), with their readings; some look through the X-ray. */
export const SP8B1_LINK_SET: LinkShotSet<Sp8b1PoseId> = {
  label: 'SP8b1 links', ids: SP8B1_POSE_IDS, query: sp8b1ShotQuery, actions: SP8B1_ACTIONS, sequences: SP8B1_SEQUENCES, readings: SP8B1_READINGS,
  nightVision: SP8B1_NIGHT_VISION, xray: SP8B1_XRAY, file: sp8b1ShotFile, revealsIdleMs: SP7F_REVEALS_IDLE_MS,
};

/**
 * SP8c1's review links as `linkShots` runs them (SP8c1 plan, Task 24b), with their readings. Dark ones too are shot as the
 * link opens them; the pictures, with the HUD, are for looking at and not committed.
 */
export const SP8C1_LINK_SET: LinkShotSet<Sp8c1PoseId> = {
  label: 'SP8c1 links', ids: SP8C1_POSE_IDS, query: sp8c1ShotQuery, actions: {}, sequences: {}, readings: SP8C1_READINGS,
  nightVision: [], file: (id) => `review-sound-${id.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}.png`, revealsIdleMs: SP7F_REVEALS_IDLE_MS,
};

/** The values (`state << 8 | fluid`, −1 off the loaded area) of a reading's voxels now, in `readingVoxels`' order. */
const readVoxels = (p: Page, reading: Sp7eReading): Promise<number[]> =>
  p.eval<number[]>(`${JSON.stringify(readingVoxels(reading))}.map(([x, y, z]) => __wiTest.valueAt(x, y, z))`);

/**
 * What the page read by itself when a reading's second came: the ticks since the link's first action, the seconds
 * skipped at rest, and the values.
 */
interface TakenReading { readonly ticks: number; readonly skipped: number; readonly values: readonly number[] }

/** How long over its own seconds a frames reading may take (ms): its last frame may be a long one. */
const FRAMES_SLACK_MS = 60_000;
/** How long after a jump at rest the page has to take the readings now due (ms; it looks every 10 ms), before the shot. */
const READING_TAKE_MS = 100;

/** Tells the page the seconds the link's clock has skipped at rest (`SimClockState.skipped`), which its readings' clock adds. */
export async function tellSkipped(p: Pick<Page, 'eval'>, skipped: number): Promise<void> {
  await p.eval(`(() => { window.__wiSkipped = ${skipped}; return true; })()`);
}

/**
 * Has the page take each reading's values by itself once the link's clock reads its second: the ticks the sim's posts
 * have carried since `base`, plus the seconds skipped at rest as the smoke tells them (`tellSkipped`, 0 at the start). A
 * shot between the clock and the reading costs about a second here, and a cut in the sea is full again 1.25 s after it.
 */
export async function watchReadings(p: Pick<Page, 'eval'>, readings: readonly Sp7eReading[], base: number): Promise<void> {
  const due = readings.map((r) => ({ atS: r.atS, voxels: r.kind === 'feet' ? null : readingVoxels(r) }));
  await p.eval(`(() => {
    const due = ${JSON.stringify(due)};
    const taken = due.map(() => null);
    window.__wiReadings = taken;
    window.__wiSkipped = 0;
    const timer = setInterval(() => {
      const ticks = __wiTest.simTicks() - ${base};
      const skipped = window.__wiSkipped;
      due.forEach((d, i) => {
        // A millionth of a second of slack: the skipped seconds are a difference of the same sum.
        if (taken[i] === null && d.voxels !== null && ticks / ${SHOT_TPS} + skipped >= d.atS - 1e-6) taken[i] = { ticks, skipped, values: d.voxels.map(([x, y, z]) => __wiTest.valueAt(x, y, z)) };
      });
      if (due.every((d, i) => d.voxels === null || taken[i] !== null)) clearInterval(timer);
    }, 10);
    return true;
  })()`);
}

/**
 * Has the page read its own frames for `seconds` of the wall clock from the next one (`LinkFrames`, in
 * `window.__wiFrames`, `done` at the end). The meshes are counted as the page posts them: the pool calls each worker's
 * `postMessage` through the prototype, which is put back at the end. A reading still going is ended first, not `done`:
 * its end would put the prototype back in the middle of this one.
 */
export async function watchFrames(p: Pick<Page, 'eval'>, seconds: number): Promise<void> {
  await p.eval(`(() => {
    window.__wiFramesEnd?.();
    const post = Worker.prototype.postMessage;
    let ended = false;
    window.__wiFramesEnd = () => {
      if (!ended) Worker.prototype.postMessage = post;
      ended = true;
    };
    const r = { done: false, seconds: 0, intervals: [], meshes: 0, ticks: 0 };
    window.__wiFrames = r;
    Worker.prototype.postMessage = function (m, ...rest) {
      if (m?.type === 'meshColumn') r.meshes++;
      return post.call(this, m, ...rest);
    };
    const ticks = __wiTest.simTicks();
    let first = null;
    let last = 0;
    const frame = (now) => {
      if (ended) return;
      if (first === null) first = now;
      else r.intervals.push(now - last);
      last = now;
      if (now - first < ${seconds * 1000}) { requestAnimationFrame(frame); return; }
      window.__wiFramesEnd();
      r.seconds = (now - first) / 1000;
      r.ticks = __wiTest.simTicks() - ticks;
      r.done = true;
    };
    requestAnimationFrame(frame);
    return true;
  })()`);
}

/** Waits for the page's reading (`watchFrames`) and records it: a reading, never a check, so one that does not end is recorded too, with why. */
export async function recordFrames(t: Pick<Smoke, 'record'> & { readonly page: Pick<Page, 'eval' | 'until'> }, what: string, seconds: number): Promise<void> {
  const why = await t.page.until('window.__wiFrames.done', `${what}: ${seconds} s of frames`, 1000 * seconds + FRAMES_SLACK_MS)
    .then(() => null, (e: unknown) => (e instanceof Error ? e.message : String(e)));
  t.record(`${what}: ${why === null ? framesText(await t.page.eval<LinkFrames>('window.__wiFrames')) : `its ${seconds} s of frames did not end: ${why}`}`);
}

/**
 * A `feet` reading's walk (SP7e spec §8, §20): the pointer lock taken as the `walk` step takes it (without it no current
 * pushes), the reveals ended (water that has not come yet pushes nobody), then F puts the feet under the eye the link
 * opened at and `FEET_READ_S` of the walk's own clock pass with no key held: each frame's time up to 0.25 s, which is what
 * the walk takes of it, since SwiftShader's frames may take longer. Null when headless Chrome did not grant the lock.
 */
async function feetTrack(t: Smoke, what: string, revealsIdleMs: number): Promise<FeetTrack | null> {
  const p = t.page;
  if (!(await takeLock(p))) return null;
  if (!(await holds(t, REVEALS_IDLE, `${what}: no reveal is running`, revealsIdleMs, () => p.eval('__wiTest.revealActive()')))) return null;
  await p.eval(`(() => {
    const wetAt = (f) => {
      for (const x of [f.x - 0.29, f.x + 0.29]) for (const z of [f.z - 0.29, f.z + 0.29]) for (const y of [f.y, f.y + 0.9, f.y + 1.79]) {
        if (((__wiTest.valueAt(Math.floor(x), Math.floor(y), Math.floor(z)) >> 4) & 3) === 1) return true;
      }
      return false;
    };
    const s = { seconds: 0, start: null, end: null, max: [0, 0, 0], wet: true, locked: true };
    window.__wiFeet = s;
    let last = 0;
    const track = (now) => {
      const f = __wiTest.feet();
      if (f !== null) {
        const at = [f.x, f.y, f.z];
        if (s.start === null) s.start = at;
        else s.seconds += Math.min((now - last) / 1000, 0.25);
        s.end = at;
        for (let i = 0; i < 3; i++) s.max[i] = Math.max(s.max[i], Math.abs(at[i] - s.start[i]));
        s.wet = s.wet && wetAt(f);
        s.locked = s.locked && (${LOCKED});
      }
      last = now;
      if (s.seconds < ${FEET_READ_S}) requestAnimationFrame(track);
    };
    requestAnimationFrame(track);
    return true;
  })()`);
  await p.blur();
  await p.key('f', 'KeyF', 70, 0, 'f');
  await p.until(`window.__wiFeet.seconds >= ${FEET_READ_S}`, `${what}: ${FEET_READ_S} s of walking`, FEET_WAIT_MS);
  const track = await p.eval<FeetTrack & { readonly locked: boolean }>('window.__wiFeet');
  return track.locked ? track : null;
}

/**
 * Checks reading `i` of a link at its second, with the values the page took then (`watchReadings`), else those it holds
 * now; `before` holds what `asBefore` compares with.
 */
async function checkReading(t: Smoke, what: string, reading: Sp7eReading, i: number, before: readonly number[] | undefined, revealsIdleMs: number): Promise<void> {
  if (reading.kind === 'feet') {
    const track = await feetTrack(t, what, revealsIdleMs);
    if (track === null) {
      t.record(`${what}: ${readingText(reading)}: not tested here (headless Chrome did not keep the pointer lock, and a current pushes only under it)`);
      return;
    }
    const r = feetReading(reading.moves, track);
    t.check(r.ok, `${what}: ${readingText(reading)}: ${r.read}`, track);
    return;
  }
  const taken = await t.page.eval<TakenReading | null>(`window.__wiReadings[${i}]`);
  const r = readingHolds(reading, taken?.values ?? await readVoxels(t.page, reading), before);
  const when = taken === null ? 'after the frame: the page never reached its second'
    : `at tick ${taken.ticks}${taken.skipped === 0 ? '' : ` and ${taken.skipped.toFixed(2)} s skipped at rest`}`;
  t.check(r.ok, `${what}: at ${reading.atS} s ${readingText(reading)}: read ${r.read} (${when})`);
}

/** How long over its own seconds a `beds` reading may take (ms): its last frame may be a long one. */
const BEDS_SLACK_MS = 60_000;

/** Clicks in the world, as the sound needs, and checks a `beds` reading: the page looks at the counts at each of its frames until its second. */
async function checkBeds(t: Smoke, what: string, reading: BedsReading): Promise<void> {
  const p = t.page;
  await p.eval(`(() => {
    const track = { most: 0, at: null };
    window.__wiBeds = track;
    const from = performance.now();
    const look = () => {
      const counts = __wiTest.sound();
      track.most = Math.max(track.most, counts.beds);
      if (performance.now() - from < ${reading.atS * 1000}) requestAnimationFrame(look);
      else track.at = counts;
    };
    look();
    return true;
  })()`);
  await p.clickAt(VIEWPORT.width / 2, VIEWPORT.height / 2);
  await p.until('window.__wiBeds.at !== null', `${what}: ${reading.atS} s of sound`, reading.atS * 1000 + BEDS_SLACK_MS);
  const r = bedsReading(reading, await p.eval<BedsTrack>('window.__wiBeds'));
  t.check(r.ok, `${what}: ${reading.atS} s after a click ${reading.min === reading.max ? reading.min : `${reading.min} … ${reading.max}`} beds sound: read ${r.read}`);
}

/**
 * A set's review shots (SP7d's, SP7d spec §12.1; SP7f's, SP7f spec §12; SP7e's; SP8a's, SP8a spec §9), with --shots only,
 * `simShots`' form: each link on a page of its own at its place (`set.query`: RD 12, the capture mode, which
 * is silent, so SP8c1's pages are outside it), night vision stored for `set.nightVision` (Fancy stored for every link),
 * the stream settled at RD 12 and the reveals ended (`REVEALS_IDLE`, within `set.revealsIdleMs`); then its action replayed (each edit or take at its `afterS` after the
 * first, `linkActions`; a reply other than `sp7dReplies`' 'ok', or a take on a permanent body not refused
 * `'permanent'`, fails) and a shot at each second of its sequence after the first edit (`set.sequences`), else one 2 s
 * after its action (or at once, with none), every time on the link's simulated clock (`simSecondsAt`). A set with
 * `readings` (SP7e's, SP7e spec §20; SP8a's, for the links that edit) checks each at its own second, with the values the page took then
 * (`watchReadings`), after that second's shot, and waits out every rest on the wall clock (`waitOutRest`); SP8c1's
 * `beds` are read last of all, after a click and on the wall clock (`checkBeds`). A set with readings runs
 * without --shots too, and then takes no picture and records the frame times of `set.framesS`' links before and from
 * their action. The ambience makes no pause (`storeTurns`). The stored settings are put back as read (an absent tier
 * deleted).
 */
async function linkShots<Id extends string>(t: Smoke, set: LinkShotSet<Id>): Promise<void> {
  const p = t.page;
  const stored = await p.eval<{ nightVision: boolean; water: 'fast' | 'fancy' | null }>(`(() => { let s = {}; try { s = JSON.parse(localStorage.getItem(${JSON.stringify(SETTINGS_KEY)}) ?? '{}'); } catch { s = {}; } return { nightVision: s.nightVision === true, water: s.water ?? null }; })()`);
  const turns = await storeTurns(p, 'always');
  try {
    for (const id of set.ids) {
      const night = set.nightVision.includes(id);
      await storeShotSettings(p, night, 'fancy');
      if (!(await openCavePage(t, set.query(id), `${set.label}: ${id}`))) continue;
      await holds(t, STREAM_SETTLED, `${set.label}: the stream settled at RD ${SHOT_RD} at ${id}`, STREAM_SETTLED_MS, () => p.eval('[__wiTest.rd(), __wiTest.filled()]'));
      await p.until('__wiTest.revealActive() > 0', `${set.label}: a reveal starts at ${id}`, REVEAL_START_MS).catch(() => 0);
      await holds(t, REVEALS_IDLE, `${set.label}: the reveals ended at ${id}`, set.revealsIdleMs, () => p.eval('__wiTest.revealActive()'));
      await sleep(night ? 1600 : 500);
      if (t.shots !== null && set.xray?.includes(id) === true) {
        await worldKey(p, 'x', SMOKE_KEYS.xray, 88);
        await holds(t, stripIs(true, XRAY_ALL_TEXT), `${set.label}: X turns the X-ray on at ${id}`, 5000, stripDetail(p));
        await sleep(6500); // X's first notice (6 s) gone
      }
      await dismissSlow(p);
      const actions = set.actions[id] ?? [];
      const sequence = set.sequences[id];
      const shotTimes = sequence ?? [actions.length === 0 ? 0 : (actions.at(-1)!.afterS + 2)];
      const readings = (set.readings?.[id] ?? []).filter((r) => r.kind !== 'beds');
      const times = [...new Set([...shotTimes, ...readings.map((r) => r.atS)])].sort((a, b) => a - b);
      const before = new Map<Sp7eReading, readonly number[]>();
      for (const r of readings) if (r.kind === 'asBefore') before.set(r, await readVoxels(p, r));
      // A screenshot stops the frames, so they are read only without --shots: the place at rest first.
      const framesS = t.shots === null ? set.framesS?.[id] : undefined;
      if (framesS !== undefined) {
        await watchFrames(p, framesS);
        await recordFrames(t, `${set.label}: ${id}, before its action`, framesS);
      }
      // The link's simulated clock (SP7c §13.1): its first edit at tick `base`, each time below in simulated seconds.
      const sim: SimClockState = { base: await simTicksOf(p)(), skipped: 0 };
      if (framesS !== undefined) await watchFrames(p, framesS);
      if (readings.length > 0) await watchReadings(p, readings, sim.base);
      const t0 = Date.now();
      const replies: string[] = [];
      const taken: string[] = [];
      let from = 0;
      for (const s of times) {
        replies.push(...await linkActions(p, actions, sim, from, s + 1e-9));
        from = s + 1e-9;
        const skipped0 = sim.skipped;
        const at = await simSecondsAt(simTicksOf(p), sim, s);
        if (set.readings !== undefined && at !== null && at.rest) {
          await waitOutRest(simTicksOf(p), sim, s, skipped0);
          await tellSkipped(p, sim.skipped);
          await sleep(READING_TAKE_MS);
        }
        await dismissSlow(p);
        const due = readings.filter((x) => x.atS === s);
        if (t.shots === null || !shotTimes.includes(s)) {
          t.check(at !== null, `${set.label}: ${id} at ${s} s simulated`, 'the sim too slow');
          for (const x of due) await checkReading(t, `${set.label}: ${id}`, x, readings.indexOf(x), before.get(x), set.revealsIdleMs);
          continue;
        }
        const r = await p.cdp.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
        const after = (await simTicksOf(p)()) - sim.base;
        const file = set.file(id, sequence === undefined ? null : s);
        const how = at === null ? 'the sim too slow' : at.rest ? `at rest after ${at.ticks} ticks` : `${at.ticks} ticks`;
        taken.push(`${s} s: ${how} (${after} after the frame), ${((Date.now() - t0) / 1000).toFixed(0)} s of wall clock`);
        t.save(file, Buffer.from(String(r['data']), 'base64'));
        const lateS = after / SHOT_TPS + sim.skipped - s;
        t.check(at !== null && (at.rest || lateS <= SHOT_LATE_MAX_S), `${set.label}: ${file} at ${s} s simulated: ${how}, ${after} ticks after the frame, ${lateS.toFixed(2)} s late (≤ ${SHOT_LATE_MAX_S} s unless at rest)`, { at, after, lateS });
        for (const x of due) await checkReading(t, `${set.label}: ${id}`, x, readings.indexOf(x), before.get(x), set.revealsIdleMs);
      }
      replies.push(...await linkActions(p, actions, sim, from, Infinity));
      if (framesS !== undefined) await recordFrames(t, `${set.label}: ${id}, from its action on`, framesS);
      const expected = sp7dReplies(actions);
      t.check(replies.length === expected.length && replies.every((r, i) => r === expected[i]), `${set.label}: ${id}'s action through the edit path (${replies.join(', ') || 'none'}; expected ${expected.join(', ') || 'none'})`, replies);
      console.log(`  ${id}'s shots after its first edit: ${taken.join('; ')}`);
      for (const r of set.readings?.[id] ?? []) if (r.kind === 'beds') await checkBeds(t, `${set.label}: ${id}`, r);
    }
  } finally {
    await p.eval(`(() => { const k = ${JSON.stringify(SETTINGS_KEY)}; let s = {}; try { s = JSON.parse(localStorage.getItem(k) ?? '{}'); } catch { s = {}; } s.nightVision = ${stored.nightVision}; ${stored.water === null ? 'delete s.water;' : `s.water = ${JSON.stringify(stored.water)};`} localStorage.setItem(k, JSON.stringify(s)); return true; })()`).catch(() => undefined);
    await storeTurns(p, turns).catch(() => undefined);
  }
}

async function runSim(t: Smoke): Promise<void> {
  const p = t.page;
  t.step(`sim: ${simStepQuery()} (lakeRim broken, a ticked post, the HUD's sim line)`);
  const errors0 = t.errors.length;
  await setViewport(p, VIEWPORT.width, VIEWPORT.height);
  try {
    await simChecks(t);
  } catch (e) {
    t.check(false, `sim: the checks stopped: ${e instanceof Error ? e.message : String(e)}`);
  }
  t.check(t.errors.length === errors0, 'sim: no page error', t.errors.slice(errors0));
  if (t.shots === null) return;
  try {
    await simShots(t);
  } catch (e) {
    t.check(false, `sim: the shots stopped: ${e instanceof Error ? e.message : String(e)}`);
  }
  try {
    await linkShots(t, SP7D_LINK_SET);
  } catch (e) {
    t.check(false, `sim: SP7d's shots stopped: ${e instanceof Error ? e.message : String(e)}`);
  }
  try {
    await linkShots(t, SP7F_LINK_SET);
  } catch (e) {
    t.check(false, `sim: SP7f's shots stopped: ${e instanceof Error ? e.message : String(e)}`);
  }
  try {
    await linkShots(t, SP7E_LINK_SET);
  } catch (e) {
    t.check(false, `sim: SP7e's links stopped: ${e instanceof Error ? e.message : String(e)}`);
  }
  t.check(t.errors.length === errors0, 'sim: no page error during the shots', t.errors.slice(errors0));
}

/** `cutOres`' second picture, with --shots only: the Voxels slice under `SP8B1_CUT_LINE`, on the map page. */
async function cutLineShot(t: Smoke): Promise<void> {
  if (t.shots === null) return;
  const { summary } = await openLineVoxels(t.page, { ...START, view: SP8B1_CUT_LINE.view }, SP8B1_CUT_LINE, 'the ores\' line');
  t.check(voxelSummaryOk(summary), `SP8b1 links: the slice under the ores' line: ${summary}`, summary);
  t.save(SP8B1_CUT_LINE.shot, (await t.page.capture()).png);
}

/** `--links`: that set's review links alone, with their readings (and, under --shots, their pictures); SP8a's after the gallery. */
async function runLinks(t: Smoke, links: LinkSetName): Promise<void> {
  if (links === 'sp8a') await runTextures(t);
  t.step(`sim: the review links of ${links} alone (--links)`);
  // The settings are stored on the page's own origin, so a page of it is opened first.
  await t.page.goto(t.page.base, `document.readyState === 'complete'`);
  switch (links) {
    case 'sp7e': return linkShots(t, SP7E_LINK_SET);
    case 'sp8a': return linkShots(t, SP8A_LINK_SET);
    case 'sp8b1':
      await linkShots(t, SP8B1_LINK_SET);
      return cutLineShot(t);
    case 'sp8c1': return linkShots(t, SP8C1_LINK_SET);
  }
}

// ---------------------------------------------------------------- screenshots (spec §12)

async function runShots(p: Page, dir: string): Promise<string[]> {
  mkdirSync(dir, { recursive: true });
  const out: string[] = [];
  const save = async (name: string) => {
    const f = join(dir, name);
    await p.shot(f);
    out.push(f);
    console.log(`  wrote ${f}`);
  };
  console.log('\nscreenshots');
  await p.goto(`${p.base}?map#${mapHash(START)}`, MAP_READY);

  // The panel: the Rivers section with widthMin 12 (modified dot and reset, section count, a noise sub-block).
  await p.click('#map-tab-parameters');
  if (await p.eval<boolean>(`document.getElementById('pp-section-rivers').hidden`)) await p.click('.pp-section[data-path="rivers"] > .pp-section-head > .pp-toggle');
  let before = await p.hash();
  await p.typeInto('#pp-rivers.widthMin', '12');
  await p.enter();
  await p.changed(before, 'the widthMin edit');
  await p.eval(`document.querySelector('.pp-section[data-path="rivers"]').scrollIntoView({ block: 'start' }); true`);
  await sleep(1500);
  await save('panel.png');
  await p.blur();
  before = await p.hash();
  await p.undoKey();
  await p.changed(before, 'Ctrl+Z');

  // The drawer with its overlays: shape.offset at the root, a knot selected.
  if (await p.eval<boolean>(`document.getElementById('pp-section-shape').hidden`)) await p.click('.pp-section[data-path="shape"] > .pp-section-head > .pp-toggle');
  await p.click('.pp-control[data-path="shape.offset"] .pp-edit');
  await p.until(`document.querySelector('.sd-stats').dataset.state === 'fresh'`, 'fresh spline statistics');
  const knots = await p.eval<Array<{ nested: boolean; x: number; y: number }>>(`[...document.querySelectorAll('.sd-plot circle.sd-knot')].map((c) => { const r = c.getBoundingClientRect(); return { nested: c.classList.contains('sd-nested'), x: r.left + r.width / 2, y: r.top + r.height / 2 }; })`);
  const knot = knots.find((k) => !k.nested) ?? knots[Math.floor(knots.length / 2)]!;
  await p.clickAt(knot.x, knot.y);
  await sleep(1500);
  await save('drawer-overlays.png');

  // The map during a drag: the selected knot held 30 px up while the previews land.
  const end = await p.dragBy(knot.x, knot.y, 0, -3, 10);
  await sleep(1200);
  await save('map-drag.png');
  await p.mouse('mouseReleased', end.x, end.y);
  await p.until('__wiSmoke.settled()', 'settled preview after the drag');
  before = await p.hash();
  await p.blur();
  await p.undoKey();
  await p.changed(before, 'Ctrl+Z');
  await p.key('Escape', 'Escape', 27);

  // The share chart, fresh, at the top of the Biomes tab.
  await p.click('#map-tab-biomes');
  await p.until(`document.querySelector('.bs').dataset.state === 'fresh'`, 'fresh biome shares');
  await p.eval(`document.querySelector('.bs').scrollIntoView({ block: 'start' }); true`);
  await sleep(500);
  await save('shares.png');

  // The biome table with a highlighted row: the chart folded, the pointer on the plains row.
  await p.click('.bs-head');
  const row = await p.center('.bt-row[data-biome="plains"]');
  await p.mouse('mouseMoved', row.x, row.y);
  await sleep(1500);
  await save('biome-table-highlight.png');
  await p.mouse('mouseMoved', row.x - 600, row.y);

  // The presets tab with a name typed.
  await p.click('#map-tab-presets');
  await p.typeInto('#pt-name', 'smoke test');
  await sleep(300);
  await save('presets.png');

  // The cross-section: the line of the Task 23 check across a coast with rivers, gorges and a lake (4 blocks/px).
  await p.goto(`${p.base}?map#${mapHash({ ...START, view: { x: 5888, z: 3072, bpp: 4, layer: 'biome' } })}`, MAP_READY);
  await p.click('#map-tab-world');
  await p.click('.map-cut');
  const cv = await p.center('.map-canvas');
  const cx = Math.round(cv.box.x + Math.round(cv.box.width / 2));
  await p.clickAt(cx - 192, Math.round(cv.box.y + Math.round(cv.box.height / 2)));
  await p.clickAt(cx + 192, Math.round(cv.box.y + Math.round(cv.box.height / 2)));
  await p.until(`document.querySelector('.cs').dataset.state === 'fresh'`, 'a fresh cross-section');
  const frame = await p.center('.cs-plot .cs-frame');
  await p.mouse('mouseMoved', frame.box.x + (frame.box.width * 470) / 511, frame.y);
  await sleep(1500);
  await save('cross-section.png');

  // The same line in the Voxels mode (SP3a spec §5.2), the pointer under the sea near B.
  await p.click('.cs-mode[data-mode="voxels"]');
  await p.until(`document.querySelector('.cs').dataset.mode === 'voxels' && document.querySelector('.cs').dataset.state === 'fresh'`, 'a fresh voxel slice');
  const vox = await p.center('.cs-voxels');
  await p.mouse('mouseMoved', vox.box.x + vox.box.width * 0.1, vox.box.y + (vox.box.height * (319 - 50)) / 384);
  await sleep(1000);
  await save('cross-section-voxels.png');

  // The Voxels mode on the mountain line (SP3b spec §7, §11): the real T's peaks, the pointer on the top voxel of the
  // rule step's sample and the readout with its surface rule id (SP3c spec §6, §9).
  const { text, summary } = await openMountainVoxels(p);
  if (!mountainSummaryOk(summary)) throw new Error(`the mountain slice: ${summary} (expected a ground top above y 200)`);
  const wetTops = surfaceWaterSamples(await voxelImage(p));
  if (wetTops.length > 0) throw new Error(`the mountain slice: water on top of samples ${wetTops.join(', ')} (expected none)`);
  console.log(`  mountain line: ${text}; ${summary}`);
  const hover = await hoverTopRule(p);
  if (hover === null || !hover.ruledOk) throw new Error(`the mountain screenshot's hover: ${hover?.ruled ?? `sample ${RULE_SAMPLE} is all air`}`);
  console.log(`  hover: ${hover.ruled}`);
  await sleep(1000);
  await save('cross-section-voxels-mountain.png');

  // The Density tab on the same line (SP3d spec §6 step 7, §11's review): the vertical density slice with the pointer
  // on a ground voxel near the top of sample 51 (40 % of the line), the readout and the form's value at the hover.
  await p.click('#map-drawer-tab-density');
  // The drawer dragged to its tallest (60 % of the viewport), so the slice box is large enough to read.
  const split = await p.center('.map-split-h');
  const top = await p.dragBy(split.x, split.y, 0, -15, 20);
  await p.mouse('mouseReleased', top.x, top.y);
  await p.choose(SV_FIELD, 'density');
  await p.until(Page.fresh(128), 'a fresh 128² density slice of the mountain line');
  console.log(`  drawer ${await p.eval<number>(`Math.round(document.querySelector('.map-drawer').getBoundingClientRect().height)`)} px, slice box ${await p.eval<number>(`Math.round(document.querySelector('${SV_BOX}').getBoundingClientRect().width)`)} px`);
  const groundRow = await p.eval<number>(`(() => { const d = document.querySelector('.sv > .sv-body .sv-box > canvas.sv-image').getContext('2d').getImageData(51, 0, 1, 128).data; for (let r = 0; r < 128; r++) if (d[4 * r] > d[4 * r + 2] + 8) return r; return -1; })()`);
  if (groundRow < 0) throw new Error('sample 51 of the mountain density slice has no solid voxel');
  const fy = (groundRow + 3.5) / 128;
  const vh = await hoverSlice(p, 51.5 / 128, fy, false);
  if (vh === null || !hoverAgrees(vh.readout, vh.hover)) throw new Error(`the Density hover: ${vh?.readout ?? '-'} | ${vh?.hover ?? '-'}`);
  console.log(`  density hover: ${vh.readout} | ${vh.hover}`);
  await sleep(500);
  await save('density-vertical-hover.png');

  // The terrain tap selected and muted from its row (the row's mute keeps the selection, so the form shows the tap):
  // the slice is the detail noise alone; the pointer back on the same voxel.
  await p.mouse('mouseMoved', 5, 5);
  await showTerrainRow(p);
  await p.click(`${ROW(TERRAIN_ROW)} .it-node`);
  await p.click(`${ROW(TERRAIN_ROW)} .it-mute`);
  await p.until(Page.fresh(128, `document.querySelector(${JSON.stringify(ROW(TERRAIN_ROW))}).classList.contains('it-muted')`), 'the slice of the muted terrain');
  const mh = await hoverSlice(p, 51.5 / 128, fy, false);
  console.log(`  muted hover: ${mh?.readout ?? '-'} | ${mh?.hover ?? '-'}`);
  await sleep(500);
  await save('density-muted-terrain.png');

  // A broken JSON (an unknown op at the islands tap's child): the issue with its path, the world untouched.
  await p.mouse('mouseMoved', 5, 5);
  const printed = await p.eval<string>(`document.querySelector('${JE_TEXT}').value`);
  await p.click(JE_TEXT);
  await p.eval(`(document.querySelector('${JE_TEXT}').select(), true)`);
  await p.cdp.send('Input.insertText', { text: brokenIslandsJson(printed) });
  await p.until(`document.querySelector('.je-status').dataset.status === 'invalid'`, 'the editor\'s verdict', 5000);
  await sleep(500);
  await save('density-broken-json.png');
  await p.key('Escape', 'Escape', 27);
  await p.blur();
  before = await p.hash();
  await p.click('.map-toolbar button[title^="Undo"]');
  await p.changed(before, 'the toolbar Undo of the mute');

  // The horizontal plane at extent 8192 around the view centre, the root selected, the pointer at the slice's centre.
  await p.click(`${ROW('root')} .it-node`);
  await p.choose(SV_PLANE, 'horizontal');
  await p.choose(SV_EXTENT, '8192');
  // The default's horizontal 128² slice at 8192 is refused by the work bound (SP6a §7.4): its 32² draft is shown.
  await p.until(Page.draftRefused(`document.querySelector('.sv > .sv-body > .sv-ends > span').textContent === 'x -5248'`), 'the horizontal draft at extent 8192');
  const hh = await hoverSlice(p, 0.5, 0.5, false);
  console.log(`  horizontal hover: ${hh?.readout ?? '-'} | ${hh?.hover ?? '-'}`);
  await sleep(500);
  await save('density-horizontal-8192.png');

  // The stacked layout: the viewport narrowed until the Density tab is 800 px wide, the vertical slice scrolled into view.
  await p.mouse('mouseMoved', 5, 5);
  await p.choose(SV_PLANE, 'vertical');
  await p.until(Page.fresh(128), 'a fresh vertical slice');
  // The narrow page scrolls, so its scrollbar takes width too: the viewport is corrected until the tab is 800 px.
  let width: number = VIEWPORT.width;
  for (let i = 0; i < 4; i++) {
    const drawer = await p.eval<number>(`Math.round(document.querySelector('.it').getBoundingClientRect().width)`);
    if (drawer === 800) break;
    width = viewportForDrawer({ viewport: width, drawer }, 800);
    await p.cdp.send('Emulation.setDeviceMetricsOverride', { width, height: VIEWPORT.height, deviceScaleFactor: 1, mobile: false });
    await sleep(500);
  }
  await p.until(`document.querySelector('.it').dataset.layout === 'stack' && Math.round(document.querySelector('.it').getBoundingClientRect().width) === 800`, 'the stacked layout at 800 px', 10000);
  console.log(`  viewport ${width} × ${VIEWPORT.height}: the Density tab is 800 px wide`);
  await p.eval(`(document.querySelector('.it-slice').scrollIntoView({ block: 'end' }), true)`);
  await p.until(Page.fresh(128), 'a fresh slice in the stacked layout');
  await sleep(1000);
  await save('density-stacked-800.png');
  await p.cdp.send('Emulation.setDeviceMetricsOverride', { width: VIEWPORT.width, height: VIEWPORT.height, deviceScaleFactor: 1, mobile: false });

  // The draft presets (SP3e spec §8): the Voxels mode on each preset's line with the drawer at its tallest — archipelago
  // with the pointer on the top of the line's middle sample, amplified on its highest top, floating_islands on the
  // ground under the island nearest the middle (D21 (b): its palette and rule) —, then the two map layers.
  for (const preset of SMOKE_PRESETS) {
    const line = presetLine(preset);
    const { text: pl, summary: ps } = await openLineVoxels(p, presetState(preset, line.view), line, `${preset}'s line`);
    if (!presetSummaryOk(preset, ps)) throw new Error(`${preset}'s slice: ${ps}`);
    const split = await p.center('.map-split-h');
    const up = await p.dragBy(split.x, split.y, 0, -15, 25);
    await p.mouse('mouseReleased', up.x, up.y);
    await sleep(800);
    const image = await voxelImage(p);
    let at: { i: number; row: number } | null;
    if (preset === 'floating_islands') {
      const island = islandSample(image);
      at = island === null ? null : { i: island.i, row: island.groundRow };
    } else if (preset === 'amplified') {
      at = highestSample(image);
    } else {
      const row = groundTopRow(sliceColumn(image, 256));
      at = row === null ? null : { i: 256, row };
    }
    if (at === null) throw new Error(`${preset}'s line has no sample to hover`);
    const read = await hoverVoxel(p, at.i, at.row);
    console.log(`  ${preset} line: ${pl}; ${ps}; hover: ${read}`);
    await sleep(800);
    await save(`preset-${preset}.png`);
    await p.mouse('mouseMoved', 5, 5);
  }
  for (const [preset, layer, name] of [['archipelago', 'biome', 'preset-archipelago-map.png'], ['floating_islands', 'islandMask', 'preset-floating_islands-islandMask.png']] as const) {
    const { clip } = await openPresetMap(p, preset, layer);
    const f = join(dir, name);
    await p.shot(f, clip);
    out.push(f);
    console.log(`  wrote ${f} (${layer}, ${PRESET_MAP.px * PRESET_MAP.bpp}² blocks around ${presetCentre(preset).join(', ')})`);
  }
  return out;
}

// ---------------------------------------------------------------- main

async function main(argv: readonly string[]): Promise<number> {
  const args = parseArgs(argv);
  let chrome: ChromeHandle | null = null;
  let cdp: Cdp | null = null;
  /** The browser target's connection (`Target.createTarget`, `closeTarget`) and the more pages' (SP5b's steps). */
  let browser: Cdp | null = null;
  const more: Cdp[] = [];
  let profile: string | null = null;
  const pageErrors: string[] = [];
  const ignored: string[] = [];
  const cleanup = async () => {
    cdp?.close();
    for (const c of more) c.close();
    browser?.close();
    if (chrome !== null && running(chrome.proc)) {
      try {
        const b = await connect(chrome.wsUrl);
        await Promise.race([b.send('Browser.close'), sleep(3000)]).catch(() => undefined);
        b.close();
      } catch { /* the stop below still ends it */ }
      if (running(chrome.proc)) await Promise.race([new Promise<void>((r) => chrome!.proc.once('exit', () => r())), sleep(5000)]);
    }
    await stopStarted();
    if (profile !== null) rmSync(profile, { recursive: true, force: true });
  };
  const onSignal = () => { void cleanup().finally(() => process.exit(130)); };
  process.once('SIGINT', onSignal);
  process.once('SIGTERM', onSignal);
  try {
    if (args.build) await npmBuild();
    const port = await freePort();
    const server = await startPreview(port);
    console.log(`vite preview (pid ${server.proc.pid}) on ${server.url}`);
    profile = mkdtempSync(join(resolve(args.profileDir ?? tmpdir()), 'wi10-smoke-chrome-'));
    const downloads = join(profile, 'downloads');
    mkdirSync(downloads);
    chrome = await startChrome({ headless: true, profileDir: profile, args: [`--window-size=${VIEWPORT.width},${VIEWPORT.height}`, ...SWIFTSHADER_ARGS, ...MUTE_ARGS], env: {} });
    console.log(`headless Chrome (pid ${chrome.proc.pid}) with DevTools on port ${chrome.port}, profile ${profile}`);
    const version = await (await fetch(`http://127.0.0.1:${chrome.port}/json/version`)).json() as { Browser?: string };
    const targets = await (await fetch(`http://127.0.0.1:${chrome.port}/json/list`)).json() as Array<{ id: string; type: string; webSocketDebuggerUrl: string }>;
    const target = targets.find((t) => t.type === 'page');
    if (target === undefined) throw new Error('Chrome has no page target');
    // Every page target is wired alike: its errors, the world page's `beforeunload` prompt, the helpers, the viewport.
    const wire = async (c: Cdp): Promise<void> => {
      c.on('Runtime.exceptionThrown', (e) => {
        const d = e['exceptionDetails'] as { text?: string; exception?: { description?: string } };
        pageErrors.push(`exception: ${d.exception?.description ?? d.text ?? ''}`);
      });
      c.on('Runtime.consoleAPICalled', (e) => {
        if (e['type'] !== 'error' && e['type'] !== 'assert') return;
        pageErrors.push(`console.${String(e['type'])}: ${(e['args'] as Array<{ value?: unknown; description?: string }>).map((a) => String(a.value ?? a.description)).join(' ')}`);
      });
      c.on('Log.entryAdded', (e) => {
        const entry = e['entry'] as { level: string; text: string; url?: string };
        if (entry.level !== 'error') return;
        const line = `log: ${entry.text}${entry.url === undefined ? '' : ` (${entry.url})`}`;
        if (ignoredLog(entry.text, entry.url) || leaveGuardLog(entry.text, entry.url)) ignored.push(line);
        else pageErrors.push(line);
      });
      // The world page arms a Ctrl+W guard (`beforeunload`) after its reveal (SP4a spec §7.1): the steps' own navigations
      // and closes leave it, so its prompt is accepted; any other dialog stays unanswered (and the step times out).
      c.on('Page.javascriptDialogOpening', (e) => {
        if (e['type'] !== 'beforeunload') return;
        console.log('  (accepted the page\'s beforeunload prompt)');
        void c.send('Page.handleJavaScriptDialog', { accept: true }).catch(() => undefined);
      });
      await c.send('Runtime.enable');
      // Inspector.targetCrashed reaches the page's guarded commands (SP6a ruling R16) and the crash step.
      await c.send('Inspector.enable');
      await c.send('Page.enable');
      await c.send('Log.enable');
      await c.send('DOM.enable');
      await c.send('Emulation.setDeviceMetricsOverride', { width: VIEWPORT.width, height: VIEWPORT.height, deviceScaleFactor: 1, mobile: false });
      await c.send('Page.addScriptToEvaluateOnNewDocument', { source: `globalThis.__wiSmoke = (${pageHelpers.toString()})();` });
    };
    cdp = await connect(target.webSocketDebuggerUrl);
    await wire(cdp);
    await cdp.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: downloads });
    console.log(`${version.Browser ?? 'Chrome'}, ${VIEWPORT.width} × ${VIEWPORT.height} CSS px at DPR 1`);

    const devtools = chrome.port;
    const tabs: Tabs = {
      async open() {
        browser ??= await connect(chrome!.wsUrl);
        const r = await browser.send('Target.createTarget', { url: 'about:blank', newWindow: true });
        const targetId = String(r['targetId']);
        const c = await connect(`ws://127.0.0.1:${devtools}/devtools/page/${targetId}`);
        more.push(c);
        await wire(c);
        await c.send('Page.bringToFront');
        return new Page(c, server.url, targetId);
      },
      async close(p) {
        browser ??= await connect(chrome!.wsUrl);
        await Promise.race([browser.send('Target.closeTarget', { targetId: p.targetId }).catch(() => undefined), sleep(5000)]);
        for (let i = 0; i < 50; i++) {
          const open = await (await fetch(`http://127.0.0.1:${devtools}/json/list`)).json() as Array<{ id: string }>;
          if (!open.some((o) => o.id === p.targetId)) break;
          await sleep(100);
        }
        p.cdp.close();
      },
    };
    const page = new Page(cdp, server.url, target.id);
    const smoke = new Smoke(page, downloads, pageErrors, args.shots, tabs);
    try {
      if (args.links === null) await runSmoke(smoke);
      else await runLinks(smoke, args.links);
    } catch (e) {
      smoke.check(false, `the step stopped: ${e instanceof Error ? e.message : String(e)}`);
    }
    smoke.step('console: no page errors (the favicon.ico 404 aside)');
    const missing = SMOKE_STEPS.filter((s) => !smoke.ran.includes(s));
    if (args.links === null) smoke.check(missing.length === 0, `every step of SMOKE_STEPS ran (${smoke.ran.length})`, missing);
    for (const l of ignored) console.log(`  ignored ${l}`);
    smoke.check(pageErrors.length === 0, `${pageErrors.length} page error(s)`, pageErrors);
    if (args.shots !== null && args.links === null) await runShots(smoke.page, args.shots);
    if (args.shots !== null && pageErrors.length > 0) smoke.check(false, 'page errors during the screenshots', pageErrors);
    for (const r of smoke.recorded) console.log(`recorded: ${r}`);
    const failed = smoke.checks.filter((c) => !c.ok);
    console.log(`\nsmoke: ${smoke.checks.length - failed.length}/${smoke.checks.length} checks pass${failed.length === 0 ? '' : `; failed: ${failed.map((c) => `${c.step} — ${c.what}`).join('; ')}`}`);
    return failed.length === 0 ? 0 : 1;
  } finally {
    process.off('SIGINT', onSignal);
    process.off('SIGTERM', onSignal);
    await cleanup();
  }
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).then((code) => { process.exitCode = code; }, (e: unknown) => {
    console.error(e);
    process.exitCode = 1;
  });
}
