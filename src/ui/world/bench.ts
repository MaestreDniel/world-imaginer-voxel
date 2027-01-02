/**
 * The bench route `?bench=medium` (SP4b spec §8.3, §7.5, D22): seed 42, the default profile, RD 12, the default pool
 * (`?workers` overriding it) and the probe's section renderer (`?renderer` overriding it). The world page loads and
 * reveals as usual, with no HUD, input, help, notices or overlay and the stored settings unread (no FPS cap, FOV 70);
 * then, with this module's driver as `WorldPageOptions.bench`, the page:
 * 1. waits 120 idle frames (nothing rendered), whose median rAF delta is the display interval;
 * 2. runs its own streaming frame (`frameStep.ts`, SP4b spec §7.2: the coordinator, the uploads, the reveals, the
 *    throttle) with the camera's pose set by the script before each step (`benchPose`: 95 s of legs at y 150, pitch −15,
 *    the time from 08:00 at ×60), and records each rendered frame into the preallocated `BenchRecord`
 *    (`createBenchRecorder`), so the bench measures the page and not its own garbage;
 * 2b. then the live legs (SP4c spec §8.4, D22; `BENCH_LIVE`), through the page's own loop and its apply control with a
 *    scripted session and no map: L7 the edit `density.detailAmpHi` 1.5 → 4.0 (one urgent change), L8 its undo, L9 a
 *    teleport 20,000 blocks east through `teleport.ts`; each ends once settled (every column of the RD 12 MESH set
 *    revealed since its Apply, or the teleport's disc filled; `createLiveReveals`) or at its cap (20, 20, 15 s);
 * 2c. then the edit leg L10 (SP5a spec §6.2, D26; `BENCH_EDIT`) at L9's destination: a hover until the RD 12 disc is
 *    filled (at most 60 s), 100 block edits through the page's edit path one every 250 ms, and a closing 6 s flight
 *    east while the pool streams, with 20 more edits; their latency is the page's `editLatency.ts`;
 * 2d. then the save leg L11 (SP5b spec §6.2, D28; `BENCH_SAVE`) back at L10's hover point, in the bench's own saved
 *    world (`wi10-bench`, deleted at the run's start and end): once the RD 12 disc there is filled, one unmeasured
 *    `flushNow()`, then four 30 s parts with autosave off, on, off, on (L11a-L11d), each 150 edits at hold-repeat's
 *    place rate through the page's action post (each recorded in the block history the flushes save); the `persist`
 *    block compares the "on" parts' frames, edit latency and flushes with the "off" parts';
 * 2e. then the paste leg L12 (SP5c spec §10.4; `BENCH_PASTE`) at the same place with autosave on, through the page's
 *    own selection tool (`BenchPasteHooks`): a 10 s baseline (L12a), a 32 × 12 × 32 house pasted, undone, redone, moved
 *    and cut (L12b), the two maximum blocks pasted and undone (L12c), two ghosts swept and cancelled (L12d); the world
 *    ends as it began, and the `paste` block holds each operation's, each part's and the leg's figures;
 * 2f. then the cave leg L13 (SP6a spec §10.6, D29; `BENCH_CAVES`) from L10's hover point, whose RD 12 disc is loaded: the
 *    finder's job (`BenchCaveHooks.find`) for the nearest entrance from the camera, a route through the loaded store's
 *    cave tags from it (`caveRoute`), a flight to the route's start at 64 blocks per second and the route walked at
 *    4.3 blocks per second for 60 s with cave culling on, then its first 20 s again with culling off (SP6b spec §12.6,
 *    `BenchCaveHooks.setCulling`), no physics, while the world streams; the `caves` block holds the walk's figures, its
 *    culling's (the walk's and the filter's main-thread ms, culled sections, triangles, GPU ms, walks per second) and
 *    the culling-off segment's;
 * 2g. then the X-ray leg L14 (SP6a spec §10.6, D10, D29; `BENCH_XRAY`) where L13 left the camera, at RD 12: the page's X
 *    (`BenchXrayHooks`), a hold, the biome segment (SP6b spec §12.6: C, a hold, a 360° sweep, C), a 360° sweep, PageDown
 *    four times, the map opened side by side and a cave parameter changed through the apply control (`BENCH_XRAY_SCRIPT.edit`), the refill awaited, X off, the map closed after
 *    the toggle's frames; then RD 16 (`RD_MAX`)
 *    filled, X on, the hold and the sweep again; the `xray` block holds each segment's figures (the map's open frames
 *    left out, `BENCH_MAP_OPEN_FRAMES`; the biome segment's frames its own), the open's longest frame, the most sections
 *    culled with the X-ray on and the refill's time;
 * 2h. then the water segment LW (SP7a spec §13.6, D36; `BENCH_WATER`), a leg of its own (L0-L6 hold no ocean leg: Spec
 *    correction 17), at RD 12: L14's X-ray off and its edit set back, the teleport to the coast pose's column
 *    (`BENCH_WATER_POSE`), the pose held there until
 *    the disc is revealed, then 10 s with Fast water, 10 s with Fancy (`BenchWaterHooks.setWaterTier`) and 10 s at the
 *    same pose 6 blocks under the sea's surface; the `water` block holds each part's figures, G1's `waterFancyGpuMs`,
 *    `waterFancyP95`, `waterTierToggleMaxMs` and `underwaterP95`, and, recorded, the GPU MB, the draw calls and the
 *    store's fluid slots per column;
 * 2i. then the reveal leg LR (SP7b spec §13.4, D24; `BENCH_REVEAL`), a leg of its own after LW (Spec correction 2), at
 *    RD 12: the teleport to `BENCH_REVEAL_POSE`'s column, the pose held there until the disc is revealed (frames not
 *    counted), then 10 s hovering facing the falls while their reveals run (every fall in view, nearer than the fog's
 *    start) and 10 s flying south-west (230°) at 96 blocks/s at the stream legs' height and pitch over land never visited;
 *    the `reveal` block holds G1's `revealP95`, `revealOver33`, `revealMainP95` (the frame's main-thread time, as G1's
 *    other main parts) and `revealGpuMB` and, recorded, the manager's step with the frame's input and aim, its writes
 *    per frame, its upload bytes, its static remeshes and its peak store. `&sim=rd` (bench only) sets the manager's
 *    simulation distance to the RD for the whole run (§13.4's worst case, recorded once);
 * 2j. then the flood leg L15 (SP7c spec §12.3, re-posed by SP7d approval II; `BENCH_FLOOD`), a leg of its own after
 *    LR, at RD 12: the teleport to `BENCH_FLOOD_POSE`'s column, the pose held there until the disc is revealed (frames
 *    not counted); with a paste (`BENCH_FLOOD_POSE.paste`), its box written with finite water through the page's edit
 *    path and a quiet sim awaited (frames not counted); then the rim between the body's water and the dry cave net the
 *    eye floats in broken through the page's edit path, and 20 s
 *    flying a loop facing the rim while the water moves, with five scripted clicks from 8 s; the `flood` block holds
 *    G1's `floodP95`, `floodOver33`, `floodMainP95`, `floodTickP95` (the sim's own: the p95 of its busy ticks over
 *    the flood, from `ticked`) and `floodEditVisibleP95` and, recorded, the largest 2 s-window tick p95, the busy and
 *    held ticks, the sim's remeshes per column per second, its dropped MESHes, its deferred updates and its posts;
 * 3. hands the driver the run's fixed figures (`done`); the driver publishes `summarizeBench`'s JSON as
 *    `window.__wiBench.result` (read by `measureChrome.ts --route bench`) and a "Download JSON" button (the Firefox
 *    cells, by hand).
 *
 * `&shot=<name>` (plan; spec §8.7, the review screenshots, taken by `measureChrome.ts --shot`): the script freezes at the
 * shot's moment, the camera drops to 32 blocks above the ground under it at pitch −20 (rulings R9), the page renders
 * three more frames and stops, and `window.__wiBench.shotReady` turns true; nothing is drawn over the world and no JSON
 * is published. SP5a's four review scenes (SP5a spec §6.5, `REVIEW_SHOTS`) run L10's hover edits, skip its flight,
 * build a fixed scene at its hover point through the page's edit path (`REVIEW_SITE`, `REVIEW_POOL`, `REVIEW_HOUSE`),
 * fix the clock (and walk) and hold the scene's pose; a scene the edit path refuses publishes `{ route, error }`.
 *
 * `&legs=<unit>` (SP7d spec §6.2, D10; `BENCH_UNIT_LEGS`, taken by `measureChrome.ts --legs`, one fresh page per unit):
 * the page waits for a quiet sim (`simQuiet` on its last `ticked`, none once no post came for `BENCH_QUIET_SPAN_MS`,
 * and on the sim's queue; at most `BENCH_QUIET.maxS`), then runs that unit's legs alone and publishes the same JSON
 * with `unit` set (the legs it did not run hold no frame). A leg run is for development, diagnosis and the sentinels:
 * no gated cell is ever read from it (G1 refuses it).
 *
 * The enter bench `?bench=enter` (SP5b spec §6.2, D28; `mountEnterBench`) measures entering a saved world against the
 * same world opened unsaved at the same pose. Its setup page deletes `BENCH_DB`, writes a world (seed 42, the default
 * profile) with a heavy save (`enterSaveDump`) and its state at a fixed pose beside the spawn, and publishes
 * `window.__wiEnter = { worldId, pose }`; `&phase=end` deletes `BENCH_DB`. Between them `measureChrome.ts --route enter`
 * loads, six times each and alternately, (a) `?at=…&enterBench=1` and (b) `?world=<id>&enterBench=1&db=wi10-bench`
 * (`enterPaths`), each page publishing `window.__wiEnterResult` at its reveal (`worldPage.ts`), and writes
 * `summarizeEnter`'s JSON. With `&auto=1` (a browser with no CDP driver: the user's Firefox) the pages drive themselves
 * through `sessionStorage` (`ENTER_AUTO_KEY`): setup → (a), (b) × 6 → end → a result page that offers the JSON.
 *
 * The world page imports this module's values; this module loads the page with a dynamic `import()`, so the two do not
 * import each other statically.
 */
import { RD_MAX } from '../../engine/renderDistance';
import { discOffsets, type Stage } from '../../engine/rings';
import { medianInterval, percentile, snapFrameTime } from '../../render/frameTiming';
import type { GpuEstimate, WorldRenderer } from '../../render/renderer';
import type { RevealManager } from '../../render/reveal';
import type { RevealProbe, SectionRenderer, SectionRendererCounts, SectionRendererKind, StructuralKind } from '../../render/sectionRenderer';
import { BLOCK_KEY, SOUND_SETS } from '../../audio/keys';
import type { SoundAsk } from '../../audio/types';
import { el } from '../common/dom';
import { downloadText } from '../common/files';
import { CAVE_KIND, MIN_Y } from '../../core/constants';
import { DEFAULTS } from '../../core/params/defaults';
import { chunkCoord, colKey, MAX_Y, SECTION_VOXELS, SECTIONS } from '../../core/coords';
import { parseHex64 } from '../../core/hash';
import { splitmix32 } from '../../core/rng';
import { encodeColumnDiff } from '../../persist/diffCodec';
import { deleteIdb, openIdbKV } from '../../persist/idb';
import { createSaves, DEFAULT_SPEED, newState, type WorldDump, type WorldRecord } from '../../persist/saves';
import { lookVector } from '../../player/fly';
import { BUCKET_LAVA, BUCKET_WATER } from '../../player/interaction';
import { EYE } from '../../player/walk';
import type { ColumnDiff } from '../../world/store/api';
import type { Edit, EditedMsg, TickedMsg } from '../../workers/protocol';
import {
  AIR, BRICKS, COBBLESTONE, GLASS, ICE, OAK_PLANKS, REGISTRY, RED_WOOL, STONE, TORCH, WHITE_WOOL,
} from '../../world/blocks';
import { FLUID_FINITE, hasFluid, WATER_SOURCE } from '../../world/blocks/fluid';
import { isPassable } from '../../world/blocks/fluidRules';
import { DEFAULT_MAP_STATE, encodeMapState, openMapSession } from '../map/mapState';
import { cryptoSeed } from '../seedBox';
import type { EditLatencySamples } from './editLatency';
import type { EditOutcome } from './editPath';
import type { Box } from './pasteBatch';
import { pasteLitBlock, pasteMaxBlock, type PasteBlock } from './pasteBlocks';
import { displayInterval } from './frameStep';
import { parseWorldQuery, type WorldQuery } from './query';
import { AUTOSAVE_MS } from './autosave';
import { STATE_BOUNDS } from './stateBounds';

/** The route's world and camera (spec §8.3). */
export const BENCH_SEED = '42';
/** The benches' database (SP5b spec §6.2): L11's saved world and the enter bench's live here, never in `wi10`. */
export const BENCH_DB = 'wi10-bench';
export const BENCH_PROFILE = 'default';
export const BENCH_RD = 12;
export const BENCH_Y = 150;
export const BENCH_PITCH = -15;
/** The clock's speed while the script runs: a day in 20 s, so the lightmap's change path runs (spec §8.3). */
export const BENCH_TIME_SPEED = 60;
/** The idle frames after the reveal that measure the display interval (spec §8.3). */
export const BENCH_IDLE_FRAMES = 120;
/**
 * The record's frames (SP5a spec §6.2): 95 s, the live legs at their caps (55 s) and L10 at its caps (91 s: the 60 s
 * hover, 25 s of edits and the 6 s flight) at 240 Hz is 241 s, 57,840 frames; 58,368 holds 243 s. SP5b spec §6.2 adds
 * L11's four 30 s parts, 120 s at 240 Hz: 87,168 holds 363 s (its hover back at L10's place, short when the disc there
 * stays filled, uses the slack L10's 60 s hover cap leaves; a full record takes no more frames). SP5c spec §10.4 adds
 * L12's 150 s at its caps (`BENCH_PASTE_LEG`), 36,000 frames: 123,168 holds 513 s, the script's 511 (its fill, as L11's
 * hover, uses that slack). SP6a spec §10.6 adds L13's 90 s at its caps (`BENCH_CAVES_LEG`), 21,600 frames: 144,768 holds
 * 603 s, the script's 601; and L14's 82 s at its caps (`BENCH_XRAY_LEG`), 19,680 frames: 164,448 holds 685 s, the
 * script's 683. SP6b spec §12.6 adds L13's culling-off 20 s and L14's biome segment's 18 s, 9,120 frames: 173,568 holds
 * 723 s, the script's 721. SP7a spec §13.6 adds LW's 50 s at its caps (`BENCH_WATER_LEG`: the arrival's 20 s and its three
 * 10 s parts; ruling P46), 12,000 frames: 185,568 holds 773 s, the script's 771. SP7b spec §13.4 adds LR's 40 s at its
 * caps (`BENCH_REVEAL_LEG`: the refill's 20 s, the hover's 10 s and the flight's 10 s; Spec correction 2), 9,600 frames:
 * 195,168 holds 813 s, the script's 811. SP7c spec §12.3 adds L15's 40 s at its caps (`BENCH_FLOOD_LEG`: the refill's
 * 20 s and the flood's 20 s), 9,600 frames: 204,768 holds 853 s, the script's 851. SP7d approval II adds L15's paste
 * and its quiet-sim barrier, at most `BENCH_QUIET.maxS` (30 s), 7,200 frames: 211,968 holds 883 s, the script's 881.
 */
export const BENCH_FRAME_CAPACITY = 211_968;

export interface BenchLeg {
  readonly name: 'L0' | 'L1' | 'L2' | 'L3' | 'L4' | 'L5' | 'L6' | 'L7' | 'L8' | 'L9' | 'L10' | 'L11' | 'L12' | 'L13' | 'L14' | 'LW' | 'LR' | 'L15';
  readonly seconds: number;
  /** Blocks per second; 0 hovers. */
  readonly speed: number;
  /**
   * The headings flown, in degrees (yaw 0 faces −z, north; 90 faces +x, east; ruling P42), each for an equal share of
   * the leg, turning at once (plan); none for a hover.
   */
  readonly headings: readonly number[];
  /** The render distance from `atS` seconds into the leg; it holds until the next step (BENCH_RD before any). */
  readonly rdSteps: readonly { readonly atS: number; readonly rd: number }[];
}

/** The script (spec §8.3): 95 s, a leg covering [start, end). */
export const BENCH_LEGS: readonly BenchLeg[] = [
  { name: 'L0', seconds: 5, speed: 0, headings: [], rdSteps: [] },
  // East at master §7's streaming budget, 400 blocks.
  { name: 'L1', seconds: 20, speed: 20, headings: [90], rdSteps: [] },
  // Four 90° turns (heap rebuilds); the square closes where L1 stopped.
  { name: 'L2', seconds: 10, speed: 20, headings: [180, 270, 0, 90], rdSteps: [] },
  // North at the user's top speed, 2,880 blocks.
  { name: 'L3', seconds: 30, speed: 96, headings: [0], rdSteps: [] },
  // North at Ctrl × 4, 1,920 blocks: generation falls behind and holes show; the frame must not stutter.
  { name: 'L4', seconds: 5, speed: 384, headings: [0], rdSteps: [] },
  // The refill: the time until the RD 12 disc around the stop is revealed.
  { name: 'L5', seconds: 10, speed: 0, headings: [], rdSteps: [] },
  // Live RD: 12 → 8, hover 5 s, → 12, hover 10 s.
  { name: 'L6', seconds: 15, speed: 0, headings: [], rdSteps: [{ atS: 0, rd: 8 }, { atS: 5, rd: 12 }] },
];

/**
 * The live legs after L6 (SP4c spec §8.4, D22): L7 sets `edit.path` from `from` (the default profile's) to `to` (one
 * urgent change), L8 undoes it, L9 teleports `teleportEast` blocks east of the camera at the same z; `maxS` is each
 * leg's cap, s. They hover at y 150 and pitch −15 (after L9's arrival, at the landing's y).
 */
export const BENCH_LIVE = {
  edit: { path: 'density.detailAmpHi', from: 1.5, to: 4.0 },
  maxS: { L7: 20, L8: 20, L9: 15 },
  teleportEast: 20000,
} as const;

/** L7-L9 as legs (`seconds` the cap): no flight and no RD step; they end on their own, not on a timeline. */
export const BENCH_LIVE_LEGS: readonly BenchLeg[] = [
  { name: 'L7', seconds: BENCH_LIVE.maxS.L7, speed: 0, headings: [], rdSteps: [] },
  { name: 'L8', seconds: BENCH_LIVE.maxS.L8, speed: 0, headings: [], rdSteps: [] },
  { name: 'L9', seconds: BENCH_LIVE.maxS.L9, speed: 0, headings: [], rdSteps: [] },
];

/**
 * The edit leg L10 (SP5a spec §6.2, D26), after L9 at its destination: a hover until the RD 12 disc is filled (L9's
 * `live.settled`), at most `hoverMaxS` s (a timeout ends the leg and is recorded); then `count` edits through the
 * page's edit path, one every `everyMs`, within `radius` blocks of the camera's block column on the surface, alternately
 * a stone placed and broken, every tenth a torch; then (plan) the streaming sample: a closing flight east at
 * `streamingSpeed` blocks/s for `streamingFlightS` s while the pool streams (L9 is a teleport that hovers), posting
 * `streamingCount` edits one every `everyMs` from its first second, each on a column within `radius` blocks whose
 * `editState` is 0.
 */
export const BENCH_EDIT = {
  count: 100, everyMs: 250, radius: 8, hoverMaxS: 60, streamingCount: 20, streamingFlightS: 6, streamingSpeed: 20,
} as const;

/** L10 as a leg (`seconds` its caps: the hover's, the edits' and the flight's); it ends on its own, not on a timeline. */
export const BENCH_EDIT_LEG: BenchLeg = {
  name: 'L10',
  seconds: BENCH_EDIT.hoverMaxS + (BENCH_EDIT.count * BENCH_EDIT.everyMs) / 1000 + BENCH_EDIT.streamingFlightS,
  speed: 0,
  headings: [],
  rdSteps: [],
};

/**
 * The save leg L11 (SP5b spec §6.2, D28), after L10's flight: the camera back at L10's hover point (where its flight
 * started) until the RD 12 disc there is filled (the page's `filledRadius`), at most `hoverMaxS` s (a timeout ends the
 * script, recorded as `persist.timedOut`); then one `flushNow()` that saves L1-L10's edits, waited for and not measured;
 * then the parts `BENCH_SAVE_PARTS`, `partS` s each, autosave paused or running as each says, each posting
 * `editsPerPart` edits one every `everyMs` (hold-repeat's place rate, master §4.12) through the page's action post over
 * the `area` × `area` columns around the hover point's column, on the surface: alternately a stone placed and broken,
 * every `torchEvery`th a torch, each place and torch on a voxel of its own. Besides them, each part posts one more such
 * edit at each autosave timer tick: in the "on" parts right after the tick's flush is posted, so it overlaps that flush
 * and `replyDuringFlushP95Ms` always has samples; in the "off" parts at the tick itself, so the parts stay comparable
 * (final review GOV-1).
 */
export const BENCH_SAVE = { hoverMaxS: 60, partS: 30, editsPerPart: 150, everyMs: 200, area: 4, torchEvery: 10 } as const;

/** L11's parts in order, and whether autosave runs in each (the comparison: "on" minus "off"). */
export const BENCH_SAVE_PARTS = [
  { name: 'L11a', autosave: false },
  { name: 'L11b', autosave: true },
  { name: 'L11c', autosave: false },
  { name: 'L11d', autosave: true },
] as const;
export type SavePartName = (typeof BENCH_SAVE_PARTS)[number]['name'];

/** L11 as a leg (`seconds` its caps: the hover's and the four parts'); it ends on its own, not on a timeline. */
export const BENCH_SAVE_LEG: BenchLeg = {
  name: 'L11',
  seconds: BENCH_SAVE.hoverMaxS + BENCH_SAVE_PARTS.length * BENCH_SAVE.partS,
  speed: 0,
  headings: [],
  rdSteps: [],
};

/**
 * The paste leg L12 (SP5c spec §10.4), after L11 at L10's hover point, in `wi10-bench` with autosave on: a hover until
 * the RD 12 disc there is filled (at most `fillMaxS` s; not counted in the capacity, as L11's hover is not: the disc at
 * L10's point stays filled after L11), then its parts, each ending at its cap at the latest (`hoverS`, `houseMaxS`,
 * `maxMaxS`, `sweepS`; a part that does not end by then, and a fill that never comes, is named in the `paste` block's
 * `timedOut` and ends the script, as L10's and L11's time-outs do):
 * - **L12a** a hover of `hoverS` s with the tool off (the baseline);
 * - **L12b** the house (`benchHouse`, 32 × 12 × 32) pasted through the tool's own path with its ghost shown, pinned on
 *   the surface across a column corner: `houseCycles` cycles of paste (turns = the cycle's index mod 4), undo, redo,
 *   undo; a last paste (turn 1), undo, redo, so the house stands; a move of the house `moveDown` blocks down, undone; a
 *   cut of the house, undone; the last paste undone (28 operations; the world back at its start);
 * - **L12c** `pasteMaxBlock()` and `pasteLitBlock()`, each written to the clipboard first, `maxCycles` cycles of paste
 *   and undo each (12 operations);
 * - **L12d** the house written back to the clipboard, its ghost swept for half of `sweepS`, then a `terrainSide`³
 *   clipboard copied from the terrain under the hover point and its ghost swept for the other half: the anchor pinned
 *   one block further every frame (back and forth over `sweepSpan` blocks), a turn every `turnEveryS` s, then
 *   cancelled; nothing pasted.
 * Every operation of L12b and L12c starts at least `gapS` s after the last one and once every dirty column of the last
 * batch is shown.
 */
export const BENCH_PASTE = { fillMaxS: 60, hoverS: 10, houseMaxS: 80, maxMaxS: 50, sweepS: 10 } as const;

/** L12's script (plan): see `BENCH_PASTE`. */
export const BENCH_PASTE_SCRIPT = {
  gapS: 2, houseCycles: 5, maxCycles: 3, moveDown: 3, turnEveryS: 2, sweepSpan: 64, terrainSide: 64,
} as const;

/** L12's parts in order. */
export const BENCH_PASTE_PARTS = ['L12a', 'L12b', 'L12c', 'L12d'] as const;
export type PastePartName = (typeof BENCH_PASTE_PARTS)[number];

/** L12 as a leg (`seconds` its parts' caps; the fill is not counted); it ends on its own, not on a timeline. */
export const BENCH_PASTE_LEG: BenchLeg = {
  name: 'L12',
  seconds: BENCH_PASTE.hoverS + BENCH_PASTE.houseMaxS + BENCH_PASTE.maxMaxS + BENCH_PASTE.sweepS,
  speed: 0,
  headings: [],
  rdSteps: [],
};

/**
 * The cave leg L13 (SP6a spec §10.6, D29), after L12 at L10's hover point, whose RD 12 disc is loaded (the finder
 * searches from the camera at L13's start, not from the script's start, about 20,000 blocks west, where nothing is
 * loaded): the finder's job for the nearest entrance within `FIND_RADIUS` (512) blocks of the camera, its answer awaited
 * at most `findMaxS` s; the route from its hit (`caveRoute`, `BENCH_CAVE_ROUTE.blocks` blocks) computed from the loaded
 * store's tags as soon as the answer comes; a flight to the route's start at `BENCH_CAVE_ROUTE.flySpeed` blocks per
 * second, at most `flyMaxS` s; then the route walked at `BENCH_CAVE_ROUTE.walkSpeed` blocks per second for `walkS` s
 * (a route shorter than its blocks, the cave air run out, lap after lap from its first point, where it ends), the eye
 * `EYE` above the floor, no physics, while the world streams. A find or a flight still running at its cap is
 * named in the `caves` block's `timedOut` (`'find'`, `'fly'`) and ends the script, as L12's time-outs do; a find with no
 * hit, or a hit with no route, ends it with `stoppedBy`. SP6b spec §12.6: the walk's `walkS` s run with cave culling on;
 * then culling is switched off (`BenchCaveHooks.setCulling(false)`, a bench-only call), the camera back at the route's
 * start, and the route's first `offS` s are walked again; culling is switched on again at L13's end.
 */
export const BENCH_CAVES = { findMaxS: 20, flyMaxS: 10, walkS: 60, offS: 20 } as const;

/**
 * L13's route (SP6a spec §10.6): the flight's speed, blocks per second (plan); the steady walking speed that
 * `walk.ts`' friction and acceleration give, 4.3 blocks per second; the route's length, the walk's 60 s at that speed,
 * 4.3 × 60 = 258 blocks.
 */
export const BENCH_CAVE_ROUTE = { flySpeed: 64, walkSpeed: 4.3, blocks: 258 } as const;

/**
 * L13 as a leg (`seconds` its caps: the find's, the flight's, the walk's and the culling-off segment's); it ends on its
 * own, not on a timeline.
 */
export const BENCH_CAVES_LEG: BenchLeg = {
  name: 'L13',
  seconds: BENCH_CAVES.findMaxS + BENCH_CAVES.flyMaxS + BENCH_CAVES.walkS + BENCH_CAVES.offS,
  speed: 0,
  headings: [],
  rdSteps: [],
};

/**
 * The X-ray leg L14 (SP6a spec §10.6, D10, D29), after L13 where it left the camera (its x, y, z and yaw; the live legs'
 * pitch −15), at RD 12: X on (the page's X, `BenchXrayHooks.toggle`); a hold of `holdS` s; the biome segment (SP6b spec
 * §12.6): C (the page's, `BenchXrayHooks.colorToggle`: by cave biome), a hold of `holdS` s, a 360° sweep over `sweepS`
 * s, C (by cave type); a 360° sweep of the yaw over `sweepS` s; PageDown `BENCH_XRAY_SCRIPT.bandSteps` times, one a
 * second, over `bandS` s; the map opened side by side (mode B) and, once its tool is mounted and the open's `BENCH_MAP_OPEN_FRAMES` frames are past (ruling R27; they leave
 * the frame figures), `BENCH_XRAY_SCRIPT.edit` set through the session and the apply control (the release); the refill awaited (every column of the RD 12 disc swapped since the Apply); X off, at most `refillMaxS` s
 * after the map opened; then, at most `rd16MaxS` s: the X-ray off at RD 12 for `BENCH_XRAY_SCRIPT.offS` s, the map
 * closed in it `BENCH_XRAY_SCRIPT.closeS` s and at least `closeFrames` frames after X off (mode B's close resizes the
 * canvas and draws a frame: outside the toggle's `BENCH_TOGGLE_FRAMES`, so `toggleMaxMs` reads the X-ray alone), RD 16
 * (`RD_MAX`, under the reservation's cap) asked for and its disc's fill awaited at most
 * `BENCH_XRAY_SCRIPT.rd16FillMaxS` s, X on, the hold and the sweep again (recorded, not gated). A map whose tool never
 * mounts (`'map'`, the edit not made), a refill that never settles (`'refill'`) and an RD 16 disc that never fills
 * (`'rd16'`) are named in the `xray` block's `timedOut` at their caps, and the leg goes on: its later parts are
 * recorded.
 */
export const BENCH_XRAY = { holdS: 10, sweepS: 8, bandS: 4, refillMaxS: 20, rd16MaxS: 40 } as const;

/** L14's edit (ruling P44): `caves.cheese.offset` from its default to cave_heavy's 0.20 (DEFAULTS − 0.07 were it 0.20). */
const XRAY_EDIT_FROM = DEFAULTS.caves.cheese.offset;

/** The rows from a toggle on: the toggle's own frame and the two after it (`toggleMaxMs`). */
export const BENCH_TOGGLE_FRAMES = 3;

/**
 * The rows of L14's map open (mode B; ruling R27), left out of the X-ray's frame figures and recorded as
 * `xrayMapOpenMaxMs`: the open's own row, the first at or after the open's script time (the page poses the frame, the
 * driver calls `openMap`, and the overlay's `syncLayout` resizes the canvas and draws an extra frame in that frame's
 * JS: its `mainMs`), and the four after it, whose intervals hold the GPU work the resize and the shown tool's first
 * paint stall (their `rawMs`; Task 47's Iris Xe diagnostic, the edit kept apart: 12.5, 12.5, 25.0 and 16.7 ms, then the
 * display interval). The edit waits past them (`L14_MAP`), so its frame and the frame after it stay in the figures; as
 * the close stays out of `toggleMaxMs` (`BENCH_XRAY_SCRIPT.closeFrames`).
 */
export const BENCH_MAP_OPEN_FRAMES = 5;

/**
 * L14's script (plan; see `BENCH_XRAY`): PageDown's presses; the cave parameter changed with the map side by side; the
 * X-ray off at RD 12 before RD 16, s (the GPU ms with the X-ray off, read from the second frame after the map's close);
 * the map's close after X off, at least `closeS` s and `closeFrames` frames (more than `BENCH_TOGGLE_FRAMES`: the
 * close's resize and extra frame stay out of the toggle's window); RD 16's fill cap, s. `offS + rd16FillMaxS + holdS
 * + sweepS` is `rd16MaxS`.
 */
export const BENCH_XRAY_SCRIPT = {
  bandSteps: 4,
  edit: { path: 'caves.cheese.offset', from: XRAY_EDIT_FROM, to: XRAY_EDIT_FROM === 0.2 ? XRAY_EDIT_FROM - 0.07 : 0.2 },
  offS: 2,
  closeS: 0.5,
  closeFrames: BENCH_TOGGLE_FRAMES + 1,
  rd16FillMaxS: 20,
} as const;

/** L14 as a leg (`seconds` its caps, the biome segment's hold and sweep included); it ends on its own, not on a timeline. */
export const BENCH_XRAY_LEG: BenchLeg = {
  name: 'L14',
  seconds: BENCH_XRAY.holdS + (BENCH_XRAY.holdS + BENCH_XRAY.sweepS) + BENCH_XRAY.sweepS + BENCH_XRAY.bandS + BENCH_XRAY.refillMaxS
    + BENCH_XRAY.rd16MaxS,
  speed: 0,
  headings: [],
  rdSteps: [],
};

/**
 * The water segment LW (SP7a spec §13.6, D36), after L14, a leg of its own: L0-L6 are a hover and straight flights and
 * hold no ocean leg (Spec correction 17), so the timed script, its refill window, the shots' times and G1's stream cells
 * stay as they were. At RD 12 (L14 ends at RD 16), at its first frame: L14's state left first (L14 ends with the X-ray
 * on, under which neither renderer draws terrain or water, so X off; and L14's edit, `BENCH_XRAY_SCRIPT.edit`, set back
 * to its default through the apply control when it was made, so the disc refills on the default world the pose is
 * pinned on: the Apply re-marks the reveals), then the teleport (the page's, as L9's) to `BENCH_WATER_POSE`'s column;
 * the camera left where it is until the teleport arrives, then posed at the coast pose until the RD 12 disc around it
 * is revealed since the teleport and the Apply (`BenchWaterHooks.settled`), and never within the X-off's
 * `BENCH_TOGGLE_FRAMES`, at most `arriveMaxS` s from LW's start (a
 * teleport that never arrives or a disc never revealed is named in the `water` block's `timedOut` as `'arrive'` and
 * ends the script, as L13's time-outs do); then three parts of `partS` s each at the coast pose: Fast water
 * (`setWaterTier(0)` at its first frame, where the store's fluid slots are read once), Fancy (`setWaterTier(1)`, the
 * Medium tier the page started with), and Fancy at the same x, z, yaw and pitch with the eye at `underY`, 6 blocks under
 * the sea's surface at y 64.
 */
export const BENCH_WATER = { arriveMaxS: 20, partS: 10 } as const;

/**
 * LW's coast pose (plan; spec §13.6), at seed '42' in the default profile: found by a scan over chunks −96 … 95 on both
 * axes at T, of the positions whose voxel at y 63 is untagged water under air at y 64 and holds water from y 53 up,
 * with land (a non-air block at y 64) within 32 blocks along one of −x, +x, −z, +z (the first found, nearest first) and
 * such water ahead, away from the land, every 4 blocks to 96 and 8 blocks to each side; the nearest to the origin,
 * (−929, −809), its land 6 blocks east. The eye faces west, away from the land, 2.5 above the surface voxel at pitch −10
 * (the review poses' `coastFancy` view, a grazing view over the water); under water at y 58. `bench.test.ts` pins it on
 * the generated world.
 */
export const BENCH_WATER_POSE = { x: -928.5, y: 65.5, z: -808.5, yaw: 270, pitch: -10, underY: 58 } as const;

/** LW as a leg (`seconds` its caps: the arrival's and the three parts'; ruling P46); it ends on its own, not on a timeline. */
export const BENCH_WATER_LEG: BenchLeg = {
  name: 'LW',
  seconds: BENCH_WATER.arriveMaxS + 3 * BENCH_WATER.partS,
  speed: 0,
  headings: [],
  rdSteps: [],
};

/**
 * The reveal leg LR (SP7b spec §13.4, D24), after LW, a leg of its own as LW is (Spec correction 2): `LEG_STARTS`,
 * `BENCH_SECONDS`, `BENCH_REFILL` and G1's stream cells stay as they were. At RD 12, at its first frame the teleport
 * (the page's, as L9's and LW's) to `BENCH_REVEAL_POSE`'s column; the camera left where it is until the teleport
 * arrives, then posed at the reveal pose until the RD 12 disc around it is revealed since the teleport
 * (`BenchRevealHooks.settled`), at most `refillMaxS` s from LR's start (frames not counted; a teleport that never
 * arrives or a disc never revealed is named in the `reveal` block's `timedOut` as `'refill'` and ends the script, as
 * LW's arrival does); then `hoverS` s at the reveal pose, facing the falls while their reveals run, and `flyS` s from
 * its x and z at `flySpeed` blocks/s on `heading` at `flyY` and `flyPitch` (yaw the heading), over land first visited
 * there. The heading, height and pitch (plan; rulings R34): south-west (230°) at the stream legs' y 150 and pitch
 * −15, so the flight's terrain is the stream's kind (the land along it 62-109, trees included, within a column of the
 * line over the 960 flown; its RD 12 discs at most the hover's 2.83 M triangles, at most 0.52 M drawn, the stream's
 * up to 0.60 M), and another spring column, (−118, 38), outside the pose's simulation disc, enters it within the
 * flight's first 32 blocks, so a reveal starts inside the flight's measured frames whatever the refill took (no member
 * of its linked set lies inside the pose's disc, `bench.test.ts`, rulings R35 item (3)). The
 * first pose's flight, west at y 285 and −68° over steep land, drew 1.80 M and missed G1's 150 MB (rulings R34).
 */
export const BENCH_REVEAL = { refillMaxS: 20, hoverS: 10, flyS: 10, flySpeed: 96, heading: 230, flyY: 150, flyPitch: -15 } as const;

/**
 * LR's pose (plan; SP7b spec §13.4, rulings P52, R34), at seed '42' in the default profile: found by a scan of the
 * column field after D and meshing from `waterfall1`'s (x, z) (an amplified review pose; here only the search's
 * start), of the columns whose simulation disc at its default (6: dx² + dz² ≤ 6.5²) holds at least 2 water spring
 * columns, none of whose linked sets has a member inside the simulation disc of any column L0-L14 or LW pose the
 * camera at, and whose terrain at RD 12 is the stream legs' kind (R34): the RD 12 disc's meshes at most 2.9 M
 * triangles at the hover and along the flight (the stream legs' up to 3.0 M; waterfall1's column, the first pose, 3.9 M
 * and 4.1 M along its flight), at most 0.6 M drawn. The nearest is column (−122, 32), 1.4 km west-south-west of
 * waterfall1, with seven such springs; the eye faces three: (−120, 37), (−121, 38) and (−122, 38), each falling from
 * its outlet at y 89 to the sea at 63. The eye at y 78, 15 blocks over the sea, sees every voxel of the three falls
 * in a clear line, 96 blocks away at most (RD 12's fog starts at 112), all of them in the view at yaw 165 and pitch −1
 * (their bearings 149.2-182.6°, their elevations −11.5 to 8.5°, inside the default 70° field of view on a 16:9
 * window); its disc holds 2.83 M triangles, 0.37 M drawn. `bench.test.ts` pins its springs, the eye's open air, the
 * fog distance, the view, the flight's first visits and the spring it brings in on the generated world.
 */
export const BENCH_REVEAL_POSE = { x: -1942.5, y: 78, z: 527.5, yaw: 165, pitch: -1 } as const;

/** LR as a leg (`seconds` its caps: the refill's, the hover's and the flight's); it ends on its own, not on a timeline. */
export const BENCH_REVEAL_LEG: BenchLeg = {
  name: 'LR',
  seconds: BENCH_REVEAL.refillMaxS + BENCH_REVEAL.hoverS + BENCH_REVEAL.flyS,
  speed: 0,
  headings: [],
  rdSteps: [],
};

/**
 * The quiet-sim barrier's cap (SP7d spec §6.2; plan): a unit page whose sim is not quiet within `maxS` s errors; L15's
 * paste phase (SP7d approval II) ends at it too.
 */
export const BENCH_QUIET = { maxS: 30 } as const;

/**
 * The flood leg L15 (SP7c spec §12.3; M:1453), after LR, a leg of its own as LR is: `LEG_STARTS`, `BENCH_SECONDS`,
 * `BENCH_REFILL` and G1's stream cells stay as they were. At RD 12, at its first frame the teleport (the page's, as LR's)
 * to `BENCH_FLOOD_POSE`'s column; the camera left where it is until the teleport arrives, then posed at the flood pose
 * until the RD 12 disc around it is revealed since the teleport (`BenchFloodHooks.settled`), at most `refillMaxS` s from
 * L15's start (frames not counted; a teleport that never arrives or a disc never revealed is named in the `flood`
 * block's `timedOut` as `'refill'` and ends the script, as LR's refill does). With a paste (`BENCH_FLOOD_POSE.paste`, SP7d
 * approval II), at the frame the disc is found revealed its box is written through the page's edit path (the L10 hooks'
 * `post`: one batch of `MAX_STEP_EDITS` `set`s to finite water, `(AIR << 8) | WATER_SOURCE | FLUID_FINITE`, `expect`
 * the voxel's value now (`read`), `still` and `tool` as the page's paste writes them, `pasteBatch.ts`), the camera at the
 * pose; once the batch is accepted the quiet-sim barrier (`simQuiet`: the page's last `ticked`, the sim's queue) is
 * awaited, both within `BENCH_QUIET.maxS` s of the post (frames not counted; a paste refused, or not accepted and quiet
 * by then, is named in `timedOut` as `'paste'` and ends the script). At the measured start (the flood's first
 * frame) the rim voxel is broken through the page's edit path (AIR, no fluid, a click's edit); then `floodS` s flying a
 * circle of `loopRadius` blocks at `loopSpeed` blocks/s at the pose's y, the eye facing the rim's centre (yaw and pitch)
 * at every point (plan: the circle passes through the pose, its centre `loopRadius` farther from the rim's column along
 * the horizontal line from the rim through the pose, so the pose is the loop's nearest point to the rim and the loop
 * starts perpendicular to that line, which is its radius there); from `clickFromS` s after the measured start, `clicks`
 * edits every `clickEveryS` s through the same path, a stone placed at `click`, then broken, alternately (STONE, AIR,
 * STONE, AIR, STONE), away from the water, each an edit-latency sample (`floodEditVisibleP95`).
 */
export const BENCH_FLOOD = { refillMaxS: 20, floodS: 20, loopRadius: 12, loopSpeed: 6, clickFromS: 8, clicks: 5, clickEveryS: 2 } as const;

/**
 * L15's pose (SP7d approval II, its spec §10.1; SP7c spec §12.3's rules), at seed '42' in the default profile, by Task
 * 21's scratch scan (2026-12-17) over the bench world's caves regions ((−16, −16) and (16, −16), 32 × 32 columns each):
 * SP7c's `def110k` is permanent under R-A′ (a breach lets out at most 12 blocks), so the leg re-poses on the heaviest
 * flood the bench world offers under F2's two kinds whose pose holds Task 43's rules. Every permanent body bordering a
 * ≥ 100k net there rests within 616 updates; the scanned pastes (32,768 voxels of finite water, `MAX_STEP_EDITS`) rest
 * after 56.4 M to 182.0 M updates, and those with a pose (the eye in open air with the rim in sight, every point of the
 * loop in open air, a click) after 70.9 M to 133.2 M. The heaviest of them: `paste`, a 64 × 64 × 8 box at (590, −10,
 * −125) in rock, its one-voxel shell solid and dry, released by `rim`, (654, −10, −123), the shell voxel at its east
 * face's lowest layer with the 379,017-voxel net's dry air east of it (at rest after 524,398 ticks and 133.2 M updates,
 * F2's run, cap 256). The eye floats in the net 29 blocks east and 8 blocks north of the rim and 8 below it, facing the
 * rim's centre (yaw 254.6, pitch 14.9: atan(8 / 30.08)); every point of the loop (centre (695.07, −133.69)) in open air
 * with the rim in sight; `click`, (680, −17, −140), a dry solid voxel under air 9.6 blocks from the eye, outside the rim
 * column's 3 × 3 (column (42, −9) against (40, −8)). Its RD 12 disc meshes 2.58 M triangles (the stream legs' up to
 * 3.0 M, LR's rule), and no reveal table lies within 12 columns of the eye's column (42, −9), so no spring column of its
 * disc reveals during the leg. `bench.test.ts` pins the rim, the paste, the click and the eye on the generated world.
 */
export const BENCH_FLOOD_POSE: {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw: number;
  readonly pitch: number;
  readonly rim: readonly [number, number, number];
  readonly click: readonly [number, number, number];
  readonly paste: readonly [x0: number, y0: number, z0: number, x1: number, y1: number, z1: number] | null;
} = { x: 683.5, y: -17.5, z: -130.5, yaw: 254.6, pitch: 14.9, rim: [654, -10, -123], click: [680, -17, -140], paste: [590, -10, -125, 654, 54, -117] };

/**
 * L15 as a leg (`seconds` its caps: the refill's, the paste's quiet-sim barrier's, SP7d approval II, and the flood's);
 * it ends on its own, not on a timeline.
 */
export const BENCH_FLOOD_LEG: BenchLeg = {
  name: 'L15',
  seconds: BENCH_FLOOD.refillMaxS + BENCH_QUIET.maxS + BENCH_FLOOD.floodS,
  speed: 0,
  headings: [],
  rdSteps: [],
};

/**
 * Every leg, index = the record's `leg` (L0-L6 the timed script, L7-L9 the live legs, L10 the edit leg, L11 the save
 * leg, L12 the paste leg, L13 the cave leg, L14 the X-ray leg, LW the water segment, LR the reveal leg, L15 the flood
 * leg).
 */
export const ALL_LEGS: readonly BenchLeg[] = [
  ...BENCH_LEGS, ...BENCH_LIVE_LEGS, BENCH_EDIT_LEG, BENCH_SAVE_LEG, BENCH_PASTE_LEG, BENCH_CAVES_LEG, BENCH_XRAY_LEG, BENCH_WATER_LEG,
  BENCH_REVEAL_LEG, BENCH_FLOOD_LEG,
];
/** The first live leg's index. */
const FIRST_LIVE = BENCH_LEGS.length;
/** L10's index. */
const EDIT_LEG = FIRST_LIVE + BENCH_LIVE_LEGS.length;
/** L11's index. */
const SAVE_LEG = EDIT_LEG + 1;
/** L12's index. */
const PASTE_LEG = SAVE_LEG + 1;
/** L13's index. */
const CAVES_LEG = PASTE_LEG + 1;
/** L14's index. */
const XRAY_LEG = CAVES_LEG + 1;
/** LW's index. */
const WATER_LEG = XRAY_LEG + 1;
/** LR's index (SP7b spec §13.4: after LW, out of L0-L6's stream cells). */
export const REVEAL_LEG = WATER_LEG + 1;
/** L15's index (SP7c spec §12.3: after LR, out of L0-L6's stream cells). */
const FLOOD_LEG = REVEAL_LEG + 1;

/** Each leg's start, s, and the timed script's length (95 s; the live legs follow it). */
const LEG_STARTS: readonly number[] = BENCH_LEGS.map((_, i) => BENCH_LEGS.slice(0, i).reduce((s, l) => s + l.seconds, 0));
export const BENCH_SECONDS = LEG_STARTS[LEG_STARTS.length - 1]! + BENCH_LEGS[BENCH_LEGS.length - 1]!.seconds;

/**
 * The steps of a run with sound (SP8c1 spec §9): one each `everyS` s of script time while the camera flies, L1 to L4,
 * the first `everyS` after L1's start.
 */
const STEP_EVERY_S = 0.35;
export const BENCH_STEPS = {
  everyS: STEP_EVERY_S, fromS: LEG_STARTS[1]!, count: Math.floor((LEG_STARTS[5]! - LEG_STARTS[1]!) / STEP_EVERY_S),
} as const;
/** The steps asked for, in turn: each set's own. */
const STEP_ASKS: readonly SoundAsk[] = SOUND_SETS.map((set) => ({ key: BLOCK_KEY[set].step, gainDb: 0, delayS: 0, cutS: 0 }));

/** L5's window, where the page measures the refill (spec §8.3: until `filledRadius` at RD 12 is 12). */
export const BENCH_REFILL = { leg: 5, fromS: LEG_STARTS[5]!, toS: LEG_STARTS[5]! + BENCH_LEGS[5]!.seconds, rd: BENCH_RD } as const;

/**
 * The bench's units of selection (SP7d spec §6.2, D10): what `&legs=` runs alone on a page load of its own (and
 * measureChrome's `--legs` selects, one fresh page per unit). L0-L6 is the timed script, L7-L14 one chained group, LW,
 * LR and L15 a leg each. Each unit's legs in script order (`ALL_LEGS`); `test/harness/browserMap.ts` keeps the same
 * table (`bench.test.ts` pins them equal).
 */
export type BenchUnit = 'L0-L6' | 'L7-L14' | 'LW' | 'LR' | 'L15';
export const BENCH_UNIT_LEGS: Readonly<Record<BenchUnit, readonly BenchLeg['name'][]>> = {
  'L0-L6': ['L0', 'L1', 'L2', 'L3', 'L4', 'L5', 'L6'],
  'L7-L14': ['L7', 'L8', 'L9', 'L10', 'L11', 'L12', 'L13', 'L14'],
  LW: ['LW'],
  LR: ['LR'],
  L15: ['L15'],
};
const BENCH_UNIT_NAMES = Object.keys(BENCH_UNIT_LEGS) as BenchUnit[];

/**
 * `&legs=` (SP7d spec §6.2; plan): null without it, else exactly one unit name per page load; anything else (a list,
 * an unknown name) is an `{ error }` the route publishes as the result's `error`.
 */
export function parseBenchLegs(raw: string | null): BenchUnit | null | { readonly error: string } {
  if (raw === null) return null;
  const unit = BENCH_UNIT_NAMES.find((u) => u === raw);
  return unit ?? { error: `&legs= takes one unit per page load, one of ${BENCH_UNIT_NAMES.join(', ')}, not ${raw}` };
}

/**
 * The quiet span of the barrier's hook (SP7d spec §6.2; Task 8's review I-1), in ms: the sim posts a `ticked` only
 * after a tick committed changes or emptied its queue, and either post may carry busy ticks, so the page's hook reads
 * null once no post came for this long. A queue that runs for longer without a change posts nothing either: the barrier
 * reads its count too (`BenchWorld.simPending`, SP7e spec §14). A working sim commits a water step every
 * `REVEAL_TICKS_WATER` ticks (250 ms) and posts within `SIM_POST_MS` of it; 2,000 ms also covers about two full-window
 * searches of held ticks (48 × 48 × 384 voxels at `SIM_SEARCH_VISITS` a tick), which commit nothing.
 */
export const BENCH_QUIET_SPAN_MS = 2000;

/**
 * The quiet-sim barrier's test (SP7d spec §6.2: nothing due in the sim and the since-post window closed), on the page's
 * last `ticked` and the newest count of the sim's queue: false while `pending` is not 0 (SP7e spec §14), else true when
 * no `ticked` arrived (the page's hook also reads none once no post came for `BENCH_QUIET_SPAN_MS`), or when it carried
 * no updates, no deferrals and no busy tick.
 */
export function simQuiet(last: Pick<TickedMsg, 'updates' | 'deferred' | 'busyMs'> | null, pending: number): boolean {
  return pending === 0 && (last === null || (last.updates === 0 && last.deferred === 0 && last.busyMs.length === 0));
}

/** The camera's pose: blocks, and degrees (ruling P42). */
export interface BenchPose {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
}

/** The unit vectors of the four cardinal headings (0, 90, 180, 270), exact, so the square of L2 closes exactly. */
const CARDINAL_X: readonly number[] = [0, 1, 0, -1];
const CARDINAL_Z: readonly number[] = [-1, 0, 1, 0];

/** x of a heading's unit vector (yaw 0 faces −z, 90 faces +x; ruling P42). */
function headingX(deg: number): number {
  const q = deg / 90;
  return Number.isInteger(q) ? CARDINAL_X[((q % 4) + 4) % 4]! : Math.sin((deg * Math.PI) / 180);
}

/** z of a heading's unit vector. */
function headingZ(deg: number): number {
  const q = deg / 90;
  return Number.isInteger(q) ? CARDINAL_Z[((q % 4) + 4) % 4]! : -Math.cos((deg * Math.PI) / 180);
}

/** The yaw before any heading is flown: L0 hovers facing L1's way (plan). */
const FIRST_HEADING = BENCH_LEGS.find((l) => l.headings.length > 0)!.headings[0]!;

/** `benchPose`'s result, reused by every call (the page calls it once per frame and allocates nothing). */
const POSE_RESULT = { leg: 0, rd: BENCH_RD };

/**
 * The script's pose at `tS` seconds from `start` (spec §8.3), written into `out`: x and z flown along the headings so
 * far, y 150, pitch −15, the yaw the current heading (kept while hovering); a leg and each heading's share of it cover
 * [start, end), so at a boundary the pose is the next one's. Past the end the last pose holds. Returns the leg's index
 * and the render distance the script wants; the result object is reused by the next call.
 */
export function benchPose(tS: number, start: { readonly x: number; readonly z: number }, out: BenchPose): { leg: number; rd: number } {
  const t = Math.min(Math.max(tS, 0), BENCH_SECONDS);
  let x = start.x;
  let z = start.z;
  let yaw = FIRST_HEADING;
  let leg = BENCH_LEGS.length - 1;
  let rd = BENCH_RD;
  for (let i = 0; i < BENCH_LEGS.length; i++) {
    const l = BENCH_LEGS[i]!;
    const end = LEG_STARTS[i]! + l.seconds;
    const into = Math.min(t, end) - LEG_STARTS[i]!;
    const share = l.seconds / Math.max(1, l.headings.length);
    for (let h = 0; h < l.headings.length && into >= h * share; h++) {
      const heading = l.headings[h]!;
      const d = l.speed * (Math.min(into, (h + 1) * share) - h * share);
      x += d * headingX(heading);
      z += d * headingZ(heading);
      yaw = heading;
    }
    // Indexed loops: a for-of makes an iterator per call (rulings R7; the page calls this every frame).
    const steps = l.rdSteps;
    if (t < end) {
      leg = i;
      for (let k = 0; k < steps.length; k++) if (into >= steps[k]!.atS) rd = steps[k]!.rd;
      break;
    }
    // A finished leg's last RD step holds after it (only at the clamped end: L6 is the last leg).
    if (steps.length > 0) rd = steps[steps.length - 1]!.rd;
  }
  out.x = x;
  out.y = BENCH_Y;
  out.z = z;
  out.yaw = yaw;
  out.pitch = BENCH_PITCH;
  POSE_RESULT.leg = leg;
  POSE_RESULT.rd = rd;
  return POSE_RESULT;
}

/**
 * The display interval from the idle frames' rAF deltas (spec §8.3): their median through the page's finite fallback
 * (`displayInterval`, 1000/60 when the median is not finite; rulings R5 (a)), so no frame time snaps to NaN.
 */
export function benchInterval(idle: ArrayLike<number>): number {
  return displayInterval(medianInterval(idle));
}

// ---------------------------------------------------------------- L13's route

/** The six moves in the route's tie-break order: −x, +x, −z, +z, down, up (SP6a spec §10.6; plan). */
const ROUTE_MOVES: readonly (readonly [number, number, number])[] = [[-1, 0, 0], [1, 0, 0], [0, 0, -1], [0, 0, 1], [0, -1, 0], [0, 1, 0]];
/** A horizontal move's index is below this in `ROUTE_MOVES`. */
const ROUTE_HORIZONTAL = 4;
const ROUTE_DOWN = 4;
const ROUTE_UP = 5;
/** A voxel's key in the route's visited set: exact for |x|, |z| < 2^20 and y in −64 … 319. */
const routeKey = (x: number, y: number, z: number): number => ((x + 1_048_576) * 2_097_152 + (z + 1_048_576)) * 512 + (y - MIN_Y);
/** The route's preference of a cave kind, lower first: cheese, then spaghetti 3D, then spaghetti 2D, then any kind. */
const routeRank = (kind: number): number =>
  kind === CAVE_KIND.cheese ? 0 : kind === CAVE_KIND.spaghetti3d ? 1 : kind === CAVE_KIND.spaghetti2d ? 2 : 3;

/**
 * L13's route (SP6a spec §10.6, D29; plan): a walk of at most `blocks` moves through dry cave air from `start` (the
 * finder's hit), as the voxels the feet stand in, x y z per point. Pure: the same reads give the same route, so it is
 * the same for the same seed and generator and needs no update after a retune. Cave air is dry (SP7a spec §13.6): its
 * `fluidAt` is 0, so the leg walks what it walked before caves held water, and never a flooded voxel.
 * - The first point is `start` lowered through dry air onto its floor (the first voxel at or below it whose voxel
 *   below is solid or holds fluid); a solid `start`, or one holding fluid, gives no point.
 * - A point after it is cave air (`tagAt` ≠ 0, not `solidAt`, `fluidAt` 0) one block above a floor: its voxel below
 *   solid (on the floor), or, for a step, its voxel below air and the one under that solid. Two steps never follow each other: a
 *   step is entered up from the floor below it only when one of its horizontal neighbours is an unvisited voxel on a
 *   floor (a ledge to climb onto), or sideways off a ledge, and it is left down or onto a ledge.
 * - A drop: off a floor's edge, sideways into cave air deeper than a step, the route falls straight down, one voxel per
 *   point, onto the floor below; it is taken only when every voxel of the fall down to that floor is unvisited cave
 *   air, and a fall moves only down (entrances descend more steeply than a step allows).
 * - Each move goes to the unvisited neighbour of the current point with the best kind (cheese, then spaghetti 3D, then
 *   spaghetti 2D, then any kind), ties in the order −x, +x, −z, +z, down, up; the search never expands a voxel twice.
 * - At a dead end the route walks back along its own path to the last point with an unvisited neighbour, emitting
 *   each voxel it passes again (up a shaft it fell down), so consecutive points are always 6-adjacent (exactly one
 *   block apart).
 * - A walk back to where the walk began (nothing left from there) goes on by a link: the shortest path through cave
 *   air (visited or not, ties in the moves' order) to the nearest unvisited voxel on a floor, from which the walk
 *   begins again; one block per point, like any move. With no such voxel left the route links back to its first point
 *   and ends there, short of `blocks`, so the driver walks it again in laps; a first point the cave air cannot reach
 *   ends the route where it is.
 */
export function caveRoute(
  tagAt: (x: number, y: number, z: number) => number,
  solidAt: (x: number, y: number, z: number) => boolean,
  fluidAt: (x: number, y: number, z: number) => number,
  start: readonly [number, number, number],
  blocks: number,
): Float64Array {
  const [sx, sy0, sz] = start;
  if (solidAt(sx, sy0, sz) || fluidAt(sx, sy0, sz) !== 0) return new Float64Array(0);
  let sy = sy0;
  while (sy - 1 > MIN_Y && !solidAt(sx, sy - 1, sz) && fluidAt(sx, sy - 1, sz) === 0) sy--;
  const onFloor = (x: number, y: number, z: number): boolean => y - 1 >= MIN_Y && solidAt(x, y - 1, z);
  const caveAir = (x: number, y: number, z: number): boolean =>
    y > MIN_Y && y <= MAX_Y && tagAt(x, y, z) !== 0 && !solidAt(x, y, z) && fluidAt(x, y, z) === 0;
  const stepAt = (x: number, y: number, z: number): boolean => y - 2 >= MIN_Y && solidAt(x, y - 2, z);
  const visited = new Set<number>([routeKey(sx, sy, sz)]);
  const out: number[] = [sx, sy, sz];
  // The path from where the walk began to the current point (x y z per voxel): a dead end pops it.
  const path: number[] = [sx, sy, sz];
  /** Whether the step voxel (x, y, z) has a horizontal neighbour, unvisited, cave air on a floor. */
  const ledge = (x: number, y: number, z: number): boolean => {
    for (let m = 0; m < ROUTE_HORIZONTAL; m++) {
      const [dx, , dz] = ROUTE_MOVES[m]!;
      const nx = x + dx;
      const nz = z + dz;
      if (!visited.has(routeKey(nx, y, nz)) && onFloor(nx, y, nz) && caveAir(nx, y, nz)) return true;
    }
    return false;
  };
  /** Whether a drop entered at (x, y, z) falls straight down through unvisited cave air onto a floor. */
  const lands = (x: number, y: number, z: number): boolean => {
    for (let f = y; !onFloor(x, f, z); ) {
      f--;
      if (visited.has(routeKey(x, f, z)) || !caveAir(x, f, z)) return false;
    }
    return true;
  };
  /**
   * The link from (x, y, z): a breadth-first search through cave air, the moves in their order, to the nearest voxel
   * that `goal` accepts; its points after (x, y, z), x y z each, or null when the cave air holds none.
   */
  const link = (x: number, y: number, z: number, goal: (x: number, y: number, z: number) => boolean): number[] | null => {
    const qx: number[] = [x];
    const qy: number[] = [y];
    const qz: number[] = [z];
    const from: number[] = [-1];
    const seen = new Set<number>([routeKey(x, y, z)]);
    for (let h = 0; h < qx.length; h++) {
      for (let m = 0; m < ROUTE_MOVES.length; m++) {
        const [dx, dy, dz] = ROUTE_MOVES[m]!;
        const nx = qx[h]! + dx;
        const ny = qy[h]! + dy;
        const nz = qz[h]! + dz;
        const key = routeKey(nx, ny, nz);
        if (seen.has(key)) continue;
        seen.add(key);
        if (!caveAir(nx, ny, nz) && !(nx === sx && ny === sy && nz === sz)) continue;
        qx.push(nx);
        qy.push(ny);
        qz.push(nz);
        from.push(h);
        if (goal(nx, ny, nz)) {
          const pts: number[] = [];
          for (let k = qx.length - 1; k > 0; k = from[k]!) pts.push(qz[k]!, qy[k]!, qx[k]!);
          return pts.reverse();
        }
      }
    }
    return null;
  };
  const fresh = (x: number, y: number, z: number): boolean => !visited.has(routeKey(x, y, z)) && onFloor(x, y, z) && caveAir(x, y, z);
  const first = (x: number, y: number, z: number): boolean => x === sx && y === sy && z === sz;
  let moves = 0;
  while (moves < blocks) {
    const n = path.length;
    const x = path[n - 3]!;
    const y = path[n - 2]!;
    const z = path[n - 1]!;
    const inAir = !onFloor(x, y, z);
    // In a fall: in the air deeper than a step (a drop's first voxel), or entered from the voxel above it (a step is
    // entered sideways or up).
    const falling = inAir && (!stepAt(x, y, z) || (n >= 6 && path[n - 6] === x && path[n - 5] === y + 1 && path[n - 4] === z));
    let best = -1;
    let bestRank = 4;
    for (let m = 0; m < ROUTE_MOVES.length; m++) {
      if (falling && m !== ROUTE_DOWN) continue;
      const [dx, dy, dz] = ROUTE_MOVES[m]!;
      const nx = x + dx;
      const ny = y + dy;
      const nz = z + dz;
      if (visited.has(routeKey(nx, ny, nz)) || !caveAir(nx, ny, nz)) continue;
      if (!falling && !onFloor(nx, ny, nz)) {
        // Never off a step into the air; down from a step is always onto the floor (the voxel left is air).
        if (inAir) continue;
        if (stepAt(nx, ny, nz)) {
          // A step: up only to a ledge.
          if (m === ROUTE_UP && !ledge(nx, ny, nz)) continue;
        } else if (!lands(nx, ny, nz)) {
          // A drop off the floor's edge (only sideways: up from a floor is a step, down is the floor), landing nowhere.
          continue;
        }
      }
      const rank = routeRank(tagAt(nx, ny, nz));
      if (rank < bestRank) {
        best = m;
        bestRank = rank;
      }
    }
    if (best >= 0) {
      const [dx, dy, dz] = ROUTE_MOVES[best]!;
      visited.add(routeKey(x + dx, y + dy, z + dz));
      path.push(x + dx, y + dy, z + dz);
      out.push(x + dx, y + dy, z + dz);
      moves++;
    } else if (n > 3) {
      // A dead end: back to the voxel before it, which the route passes again.
      path.length = n - 3;
      out.push(path[n - 6]!, path[n - 5]!, path[n - 4]!);
      moves++;
    } else {
      // Back where the walk began: a link to the nearest unvisited floor, else back to the first point, and the end.
      const onward = link(x, y, z, fresh);
      const pts = onward ?? (first(x, y, z) ? [] : link(x, y, z, first));
      if (pts === null) break;
      for (let k = 0; k < pts.length && moves < blocks; k += 3, moves++) out.push(pts[k]!, pts[k + 1]!, pts[k + 2]!);
      if (onward === null || moves >= blocks) break;
      const e = pts.length - 3;
      visited.add(routeKey(pts[e]!, pts[e + 1]!, pts[e + 2]!));
      path.length = 0;
      path.push(pts[e]!, pts[e + 1]!, pts[e + 2]!);
    }
  }
  return Float64Array.from(out);
}

// ---------------------------------------------------------------- the record

/**
 * The per-frame fields, one preallocated column each (spec §8.3). SP4c's live legs (spec §8.4) add `tMs` (the script's
 * time, ms, written by the driver with `leg`), `mark` (1 on a live leg's Apply frame or teleport click) and
 * `revealed2`, `revealed4`, `revealedRd` (the columns within 2 columns of the camera's, of the RD 4 disc and of the live
 * RD's disc revealed since that mark), written by the page (`createLiveReveals`) before the recorder. SP5a (spec §6.2)
 * adds `playerMs`: the frame step's input, walk step and aim (the DDA, the queued clicks, the outline) on the bench's
 * clock, written by the page from the frame step's `timing` before the recorder; L10's `mainP95Ms` is its p95. SP6b
 * (spec §8.5, §12.6) adds `cullMs` (the frame's cave-culling walk and filter, main thread, `WorldRenderer.cullMainMs`),
 * `culled` (the sections culling left undrawn, `WorldRenderer.culledSections`) and `walks` (the culler's last completed
 * walk, `shown`), read by the recorder. SP7b (spec §13.4, LR) adds `revealMs` (the reveal manager's step on the bench's
 * clock, written by the page before the recorder, as `playerMs`), and, read by the recorder from the manager and the
 * section renderer: `revealWrites` (the quads the manager's step wrote, `writesThisFrame`), `revealBytes` (the reveal's
 * index bytes marked for upload since the last row: the backends' update ranges' counts × the index array's
 * `BYTES_PER_ELEMENT`, `SectionRendererCounts.revealUploadBytes`; rulings P53), `revealRemeshes` (the static remeshes the
 * coordinator accepted from the manager since the last row) and `revealStore` (the bytes the manager's store holds).
 * SP8c1 (spec §9) adds `soundMs`: the sound's `listen`, `frame` and `play` of the frame, written as `playerMs` is; 0 in a
 * silent run. What an edit's reply sounds like is not timed: the design's §9 has its reading in Node.
 */
export const BENCH_FIELDS = [
  'leg', 'rawMs', 'snappedMs', 'mainMs', 'coordinatorMs', 'uploadMs', 'rows', 'structuralKind', 'structuralMB', 'gpuMs', 'calls',
  'triangles', 'geometryMB', 'texturesMB', 'drawingBufferMB', 'heapMB', 'sabMB', 'partial', 'mixed', 'genCap',
  'tMs', 'mark', 'revealed2', 'revealed4', 'revealedRd', 'playerMs', 'cullMs', 'culled', 'walks',
  'revealMs', 'revealWrites', 'revealBytes', 'revealRemeshes', 'revealStore', 'soundMs',
] as const;
export type BenchField = (typeof BENCH_FIELDS)[number];

/**
 * The bench's frames: one `Float64Array` column per field and the count `n`, so that recording a frame allocates
 * nothing. `leg` is the leg's index; `structuralKind` 0 for none, 1-6 for create / grow / instances / optimize /
 * compact / shrink (RegionBatch's idle shrink, SP6a Task 48); `gpuMs` the frame's own draw's GPU time, written when its query finishes (1-3 frames later), NaN without a
 * sample; `heapMB` NaN where the browser does not expose it.
 */
export type BenchRecord = { n: number; readonly capacity: number } & { readonly [K in BenchField]: Float64Array };

export function createBenchRecord(capacity: number): BenchRecord {
  const rec: Record<string, unknown> = { n: 0, capacity };
  for (const f of BENCH_FIELDS) rec[f] = new Float64Array(capacity);
  return rec as BenchRecord;
}

/** `structuralKind`'s codes, index = code (0: none). */
const STRUCTURAL_KINDS: readonly (StructuralKind | null)[] = [null, 'create', 'grow', 'instances', 'optimize', 'compact', 'shrink'];

const MIB = 1 << 20;
/** How often the JS heap and the store's SharedArrayBuffers are read, in recorded frames; the last value is carried. */
const MEMORY_SAMPLE_FRAMES = 30;

/** What the recorder reads each frame: structural views of the page's section renderer and world renderer. */
export interface BenchSources {
  /** The section renderer; its cave culler's last completed walk (`shown`, SP6b spec §12.6: walks per second). */
  readonly sections: Pick<SectionRenderer, 'counts' | 'probe'> & { readonly culler: { readonly shown: number } };
  /**
   * The world renderer; `renderer.info.render` is read in place: `WorldRenderer.info()` returns a new object per call
   * (Task 23's notes), which the bench would otherwise measure as its own garbage.
   */
  readonly world: Pick<WorldRenderer, 'gpuEstimate' | 'gpuTimer' | 'culledSections' | 'cullMainMs'> & {
    readonly renderer: { readonly info: { readonly render: { readonly calls: number; readonly triangles: number } } };
  };
  /** The JS heap in MiB, NaN where it is not exposed (read every 30 frames). */
  heapMB(): number;
  /** The store's SharedArrayBuffers in MiB (read every 30 frames). */
  sabMB(): number;
  /**
   * The reveal manager (SP7b spec §13.4, LR): its step's writes, its static remeshes so far and its store's bytes; absent,
   * the reveal's fields read 0.
   */
  readonly reveal?: Pick<RevealManager, 'writesThisFrame' | 'remeshes' | 'storeBytes'>;
}

/**
 * Records one rendered frame per `frame` call at `rec.n`, then `n + 1` (the leg was written there by the driver's
 * `pose`); a full record takes no more. `rawMs` is snapped to `intervalMs` (`snapFrameTime`). Read after the render:
 * the pump's last structural operation (`counts(out).lastStructural`, `lastStructuralBytes`), the probe, the GPU
 * estimate grouped as geometry (the sections and the sky), textures (the texture array and the lightmap) and the
 * drawing buffer (plan), the draw calls and triangles, the cave culling's ms, culled sections and last completed walk
 * (SP6b spec §12.6); every 30 frames the memory. The GPU timer's samples finish 1-3
 * frames after their draw: each frame keeps its draw's tag (`timer.draws() − 1`, the page renders once per recorded
 * frame) and every finished sample is written to the row of the draw it timed (Task 26b), so a structural frame's
 * `gpuMs` is its own; a sample of a draw before the first row (the warm-up, the reveal) has no row and is dropped. The
 * reveal's fields (SP7b spec §13.4): the manager's `writesThisFrame` and `storeBytes` as they are, its `remeshes` and the
 * section renderer's `revealUploadBytes` as their increase since the last recorded frame (both count from creation).
 */
export function createBenchRecorder(rec: BenchRecord, src: BenchSources, intervalMs: number): {
  frame(rawMs: number, mainMs: number, coordinatorMs: number, uploadMs: number, rows: number, genCap: number): void;
} {
  const counts: SectionRendererCounts = {
    columnsStaged: 0, columnsComplete: 0, columnsRevealed: 0, columnsRemoving: 0, regions: 0, rows: 0, vertices: 0, indices: 0,
    structuralOps: 0, structuralMs: 0, lastStructural: null, lastStructuralBytes: 0, revealUploadBytes: 0,
  };
  const probe: RevealProbe = { columns: 0, partial: 0, mixed: 0 };
  const gpu: GpuEstimate = { sectionsBytes: 0, skyBytes: 0, textureBytes: 0, lightmapBytes: 0, drawingBufferBytes: 0 };
  const timer = src.world.gpuTimer();
  // Each row's draw (the timer's tag), increasing with the row.
  const draws = new Float64Array(rec.capacity);
  // The row being recorded, where the sink's search starts.
  let row = 0;
  const toRow = (draw: number, ms: number): void => {
    let j = row;
    while (j >= 0 && draws[j]! > draw) j--;
    if (j >= 0 && draws[j] === draw) rec.gpuMs[j] = ms;
  };
  // The last memory samples, in a typed array (a closure double would be boxed on each write).
  const memory = Float64Array.of(Number.NaN, Number.NaN);
  // [the reveal's upload bytes, the manager's remeshes] at the last recorded frame (counted from creation).
  const revealLast = Float64Array.of(0, 0);
  const reveal = src.reveal ?? null;
  return {
    frame(rawMs, mainMs, coordinatorMs, uploadMs, rows, genCap) {
      const i = rec.n;
      if (i >= rec.capacity) return;
      rec.rawMs[i] = rawMs;
      rec.snappedMs[i] = snapFrameTime(rawMs, intervalMs);
      rec.mainMs[i] = mainMs;
      rec.coordinatorMs[i] = coordinatorMs;
      rec.uploadMs[i] = uploadMs;
      rec.rows[i] = rows;
      src.sections.counts(counts);
      const kind = counts.lastStructural === null ? 0 : STRUCTURAL_KINDS.indexOf(counts.lastStructural);
      rec.structuralKind[i] = kind;
      rec.structuralMB[i] = kind === 0 ? 0 : counts.lastStructuralBytes / MIB;
      rec.gpuMs[i] = Number.NaN;
      if (timer !== null) {
        draws[i] = timer.draws() - 1;
        row = i;
        timer.drain(toRow);
      }
      const info = src.world.renderer.info.render;
      rec.calls[i] = info.calls;
      rec.triangles[i] = info.triangles;
      src.world.gpuEstimate(gpu);
      rec.geometryMB[i] = (gpu.sectionsBytes + gpu.skyBytes) / MIB;
      rec.texturesMB[i] = (gpu.textureBytes + gpu.lightmapBytes) / MIB;
      rec.drawingBufferMB[i] = gpu.drawingBufferBytes / MIB;
      if (i % MEMORY_SAMPLE_FRAMES === 0) {
        memory[0] = src.heapMB();
        memory[1] = src.sabMB();
      }
      rec.heapMB[i] = memory[0]!;
      rec.sabMB[i] = memory[1]!;
      src.sections.probe(probe);
      rec.partial[i] = probe.partial;
      rec.mixed[i] = probe.mixed;
      rec.genCap[i] = genCap;
      rec.cullMs[i] = src.world.cullMainMs();
      rec.culled[i] = src.world.culledSections();
      rec.walks[i] = src.sections.culler.shown;
      rec.revealBytes[i] = counts.revealUploadBytes - revealLast[0]!;
      revealLast[0] = counts.revealUploadBytes;
      if (reveal !== null) {
        rec.revealWrites[i] = reveal.writesThisFrame;
        rec.revealRemeshes[i] = reveal.remeshes - revealLast[1]!;
        revealLast[1] = reveal.remeshes;
        rec.revealStore[i] = reveal.storeBytes;
      }
      rec.n = i + 1;
    },
  };
}

// ---------------------------------------------------------------- the live legs' reveals

/** "Near the player" for the first swap or reveal (spec §8.4, D24): within this many columns of the camera's, on both axes. */
export const LIVE_NEAR_COLUMNS = 2;
/** The disc of `applyNearMs` and `undoNearMs` (D24): RD 4, 69 columns, within 64 blocks of the camera. */
export const LIVE_NEAR_RD = 4;
/** The stamps' window: 25 × 25 columns around the camera, RD 12's disc and the ring slots every column of it maps to. */
const LIVE_WINDOW = 2 * BENCH_RD + 1;

/**
 * Which columns show the new epoch in a live leg (SP4c spec §8.4; plan): read through `sections.onColumnRevealed` into a
 * preallocated per-column stamp, the record's row of the column's last reveal, over a 25 × 25 ring of slots (column
 * (cx, cz) in slot (cx mod 25, cz mod 25), with its coordinates kept, so a column 25k columns away never counts as the
 * camera's). Every payload revealed at or after an Apply frame is the new epoch's (`staleReveals` 0 in R7), so a column
 * shows it once stamped at or after the leg's `mark`.
 */
export interface LiveReveals {
  /** The section renderer's `onColumnRevealed`: stamps the column with the record's current row. */
  revealed(cx: number, cz: number): void;
  /** The leg's mark (its Apply frame, or the teleport's click): reveals from this row on count; `record.mark` gets 1. */
  mark(): void;
  /** A leg's start: nothing counts until its mark. */
  reset(): void;
  /** Writes the row's counts around column (cx, cz), at the live RD `rd` (≤ 12), and updates `filled`. */
  count(cx: number, cz: number, rd: number): void;
  /** Writes zeros for the row (a teleport not yet arrived: the camera is still at the old place). */
  clear(): void;
  /** Whether the last `count` found every column of the RD disc revealed since the mark. */
  readonly filled: boolean;
}

export function createLiveReveals(rec: BenchRecord): LiveReveals {
  const n = LIVE_WINDOW;
  const half = (n - 1) / 2;
  const slotCx = new Int32Array(n * n);
  const slotCz = new Int32Array(n * n);
  const slotRow = new Float64Array(n * n).fill(-1);
  const slot = (cx: number, cz: number): number => (((cx % n) + n) % n) * n + (((cz % n) + n) % n);
  const nearLim = (LIVE_NEAR_RD + 0.5) * (LIVE_NEAR_RD + 0.5);
  let since = -1;
  let filled = false;
  const write = (n2: number, n4: number, nRd: number): void => {
    const i = rec.n;
    if (i >= rec.capacity) return;
    rec.revealed2[i] = n2;
    rec.revealed4[i] = n4;
    rec.revealedRd[i] = nRd;
  };
  return {
    revealed(cx, cz) {
      const s = slot(cx, cz);
      slotCx[s] = cx;
      slotCz[s] = cz;
      slotRow[s] = rec.n;
    },
    mark() {
      since = rec.n;
      filled = false;
      if (rec.n < rec.capacity) rec.mark[rec.n] = 1;
    },
    reset() {
      since = -1;
      filled = false;
    },
    count(cx, cz, rd) {
      if (since < 0) {
        filled = false;
        write(0, 0, 0);
        return;
      }
      const r = Math.min(rd, half);
      const lim = (r + 0.5) * (r + 0.5);
      let n2 = 0;
      let n4 = 0;
      let nRd = 0;
      let need = 0;
      for (let dz = -r; dz <= r; dz++) {
        for (let dx = -r; dx <= r; dx++) {
          const d2 = dx * dx + dz * dz;
          if (d2 > lim) continue;
          need++;
          const x = cx + dx;
          const z = cz + dz;
          const s = slot(x, z);
          if (slotRow[s]! < since || slotCx[s] !== x || slotCz[s] !== z) continue;
          nRd++;
          if (d2 <= nearLim) n4++;
          if (Math.abs(dx) <= LIVE_NEAR_COLUMNS && Math.abs(dz) <= LIVE_NEAR_COLUMNS) n2++;
        }
      }
      filled = nRd === need;
      write(n2, n4, nRd);
    },
    clear() {
      filled = false;
      write(0, 0, 0);
    },
    get filled() {
      return filled;
    },
  };
}

/** `performance.memory.usedJSHeapSize` in MiB (Chrome only), else NaN. */
export function jsHeapMB(): number {
  const memory = (performance as Performance & { readonly memory?: { readonly usedJSHeapSize?: number } }).memory;
  return typeof memory?.usedJSHeapSize === 'number' ? memory.usedJSHeapSize / MIB : Number.NaN;
}

// ---------------------------------------------------------------- the summary

/** What the page knows once, not per frame (spec §8.3): the identity fields, the load, the totals and L5's refill. */
export interface BenchFixed {
  readonly seed: string;
  readonly profile: string;
  readonly rd: number;
  /** The reservation's RD cap when it is below 12: the script's RD steps were clamped to it (Task 26b); else null. */
  readonly rdClampedTo: number | null;
  readonly workers: number;
  readonly sectionRenderer: SectionRendererKind;
  readonly userAgent: string;
  /** As reported (masked on Firefox). */
  readonly renderer: string | null;
  readonly vendor: string | null;
  readonly multiDraw: boolean;
  readonly timerQuery: boolean;
  readonly screen: { readonly width: number; readonly height: number };
  readonly dpr: number;
  /** The drawing buffer's pixel ratio, min(dpr, `pixelRatioCap`). */
  readonly pixelRatio: number;
  /** The median of the idle rAF deltas: the interval the frame times snap to. */
  readonly displayIntervalMs: number;
  readonly load: {
    readonly revealMs: number | null;
    readonly stageMs: Readonly<Record<Stage, number | null>>;
    readonly longTasks: { readonly count: number; readonly maxMs: number } | null;
    /** The page's `stats.first120MaxMs`: the largest delta of the first 120 rendered frames. */
    readonly first120RenderedMaxMs: number | null;
    /** The painting worker's ms (`LoadStats.paintMs`, SP8a spec §4.4); null when the painting failed. */
    readonly paintMs: number | null;
    /** The tile array's anisotropy as WebGL reads it back (`WorldRenderer.tileAnisotropy`); null without painted tiles. */
    readonly tileAnisotropy: number | null;
  };
  /** The coordinator's totals at the end of the script (`editDropped`: its edit MESHes dropped, SP5a spec §4.6). */
  readonly totals: { readonly dropped: number; readonly failed: number; readonly storeFull: number; readonly editDropped: number };
  /** From L5's start to the first frame whose RD 12 disc is revealed; null when L5 ended first. */
  readonly refillMs: number | null;
  /** The canvas's drawing buffer, px (SP4c spec §8.4: the live block's `width` and `height`). */
  readonly canvas: { readonly width: number; readonly height: number };
  /**
   * The page's edit latency at the end of the script (SP5a spec §6.2; `editLatency.ts`): its rings, oldest first, and
   * the `visible` samples recorded (more than the ring holds once it wrapped).
   */
  readonly edit: EditLatencySamples & { readonly count: number };
}

export interface FrameFigures {
  /** Snapped frame times: count, nearest-rank p50 / p95 / p99, max, and the count over 33 ms (SP4a's rule). */
  readonly frames: { readonly count: number; readonly p50: number; readonly p95: number; readonly p99: number; readonly max: number; readonly over33: number };
  /** Main-thread ms per frame, from the rAF callback's start to the render's return. */
  readonly main: { readonly p50: number; readonly p95: number; readonly max: number };
  readonly coordinatorMs: { readonly p95: number; readonly max: number };
  readonly uploadMs: { readonly p95: number; readonly max: number };
  readonly rowsPerFrameMax: number;
  /** Frames holding a structural operation (at most one per frame while flying). */
  readonly structuralOps: number;
  readonly drawCalls: { readonly max: number; readonly mean: number };
  readonly trianglesMax: number;
  /** Frames in which the probe saw a column showing some but not all of its rows / rows of two seqs (R7). */
  readonly partialColumnFrames: number;
  readonly mixedColumnFrames: number;
  readonly genCapMin: number;
}

/** How many sounds a run's script asked for and how many of them the engine played (SP8c1 spec §9). */
export interface BenchSoundCount { readonly asked: number; readonly played: number }
/** The stream's count and L10's; null where the legs that ask did not run. */
export interface BenchSoundRun { readonly stream: BenchSoundCount | null; readonly edit: BenchSoundCount | null }
/** With `played` under `asked` the run does not count. `p95Ms` and `worstMs` are of the frames' `soundMs`, without the edits' sounds. */
export interface SoundFigures extends BenchSoundCount { readonly p95Ms: number; readonly worstMs: number }

export interface StreamFigures {
  readonly frames: FrameFigures['frames'];
  readonly main: FrameFigures['main'];
  readonly coordinatorMs: FrameFigures['coordinatorMs'];
  readonly uploadMs: FrameFigures['uploadMs'];
  readonly rowsPerFrameMax: number;
  readonly structuralOps: number;
  /** GPU ms over the timer's samples, or null without the timer query or a sample. */
  readonly gpuMs: { readonly p50: number; readonly p95: number; readonly max: number; readonly samples: number } | null;
  readonly drawCalls: FrameFigures['drawCalls'];
  readonly trianglesMax: number;
  /** The GPU estimate's peak (spec §8.4's formula), MB, and its breakdown at that frame. */
  readonly gpuMB: number;
  readonly geometryMB: number;
  readonly texturesMB: number;
  readonly drawingBufferMB: number;
  /** The largest JS heap (null where not exposed) and SharedArrayBuffer sizes, MB. */
  readonly heapMB: number | null;
  readonly sabMB: number | null;
  readonly partialColumnFrames: number;
  readonly mixedColumnFrames: number;
  readonly genCapMin: number;
  readonly dropped: number;
  readonly failed: number;
  readonly storeFull: number;
  /** Only in `stream`, of a run with sound. */
  readonly sound?: SoundFigures;
}

/**
 * The live legs' block (SP4c spec §8.4, D22, D24): SP4b's frame fields over L7-L9 and the Apply's, the undo's and the
 * teleport's times, ms, each from its leg's mark (L7's and L8's Apply frame, L9's click) to the first frame where:
 * a column within 2 columns of the camera's was revealed since (`*FirstSwapMs`, `teleportFirstRevealMs`), the 69
 * columns of the RD 4 disc were (`*NearMs`), every column of the live RD's MESH set was (`*FullMs`,
 * `teleportRefillMs`). A time its leg's cap cut short is null, and `timedOut` names each leg whose MESH set never
 * filled (a null D24 time fails the exit check). `width` and `height` are the canvas's.
 */
export type LiveFigures = StreamFigures & {
  readonly applyFirstSwapMs: number | null;
  readonly applyNearMs: number | null;
  readonly applyFullMs: number | null;
  readonly undoFirstSwapMs: number | null;
  readonly undoNearMs: number | null;
  readonly undoFullMs: number | null;
  readonly teleportFirstRevealMs: number | null;
  readonly teleportRefillMs: number | null;
  readonly width: number;
  readonly height: number;
  readonly timedOut: readonly string[];
  /**
   * Why L9's teleport never moved the camera (final review WLD-5): the landing's failure as `name: message`, or "the
   * teleport did not move the camera" for a teleport that resolved false with no cause; null when it arrived or never
   * ran. A null `teleportFirstRevealMs` beside it is the landing's, not the renderer's.
   */
  readonly teleportError: string | null;
};

/**
 * L10's block (SP5a spec §6.2, D26), ms: over the hover's edits, `editVisible*` from the post to the frame the edited
 * column's new mesh is shown (its first reveal after its edit's payload was staged), G2's sample size beside them
 * (`hoverAccepted` the hover's edits the sim accepted, `editSamples` the samples the `editVisible*` figures read: fewer
 * when an accepted edit never revealed; final review UI-6), `editAllVisibleP95` to the last dirty column's, the sim's `relightP95Ms` and `editP95Ms`, and the step budget (plan): `replyP95Ms` (post → the sim's
 * reply), `issueToStagedP95Ms` (reply → staged: the MESH job and its delivery), `stagedToShownP95Ms`; `editDropped` the
 * coordinator's edit MESHes dropped; `mainP95Ms` the p95 over L10's frames of their input, walk step, DDA, queued
 * clicks and outline time (`playerMs`; master §7's 0.3 ms); `editVisibleStreamingP95` over the closing flight's edits
 * and `streamingRefused` its refusals (not gated); `timedOut` ['L10'] when the hover's disc never filled; `frames`
 * SP4b's frame fields over L10. A figure with no sample is null.
 */
export interface EditFigures {
  readonly editVisibleP50: number | null;
  readonly editVisibleP95: number | null;
  readonly editVisibleMax: number | null;
  readonly hoverAccepted: number;
  readonly editSamples: number;
  readonly editAllVisibleP95: number | null;
  readonly relightP95Ms: number | null;
  readonly editP95Ms: number | null;
  readonly replyP95Ms: number | null;
  readonly issueToStagedP95Ms: number | null;
  readonly stagedToShownP95Ms: number | null;
  readonly editDropped: number;
  readonly mainP95Ms: number | null;
  readonly editVisibleStreamingP95: number | null;
  readonly streamingRefused: number;
  readonly timedOut: readonly string[];
  readonly frames: StreamFigures;
  /** Of a run with sound: one asked for each edit accepted. */
  readonly sound?: SoundFigures;
}

/** One L11 part's frame figures (snapped, over its script window) and its edits' `editVisibleP95` (null with none). */
export interface SavePartFigures {
  readonly p95: number;
  readonly p99: number;
  readonly over33: number;
  readonly editVisibleP95: number | null;
}

/**
 * L11's block (SP5b spec §6.2, D28): each part's figures; over the "on" parts (L11b, L11d) the flushes posted in them,
 * `flushes` their count, `flushSyncP95Ms` and `flushSyncMaxMs` (the sim's synchronous part) and `flushCommitP95Ms` over
 * the written ones, `flushMainP95Ms` (the tick's main-thread work) over all, and `replyDuringFlushP95Ms`, post → reply
 * of the parts' edits whose interval overlaps a flush's post → `flushed`, over `replyDuringFlushCount` such edits (final
 * review GOV-1); then what autosave adds: `over33Added` (the
 * "on" parts' sum minus the "off" parts'), `p95AddedMs` and `editVisibleAddedMs` (the "on" parts' mean minus the "off"
 * parts', null when a part has no `editVisibleP95`). A figure with no sample is null; `timedOut` ['L11'] when the disc
 * never filled.
 */
export type PersistFigures = { readonly [K in SavePartName]: SavePartFigures } & {
  readonly flushSyncP95Ms: number | null;
  readonly flushSyncMaxMs: number | null;
  readonly flushCommitP95Ms: number | null;
  readonly replyDuringFlushP95Ms: number | null;
  readonly replyDuringFlushCount: number;
  readonly flushMainP95Ms: number | null;
  readonly flushes: number;
  readonly over33Added: number;
  readonly p95AddedMs: number;
  readonly editVisibleAddedMs: number | null;
  readonly timedOut: readonly string[];
};

/**
 * One L12 operation's figures (SP5c spec §10.4), ms on the page's clock: `pasteVisibleMs` post → the frame the last dirty
 * column's new mesh was shown, `pasteFirstVisibleMs` the first's, `replyMs` post → reply, the sim's `editMs`, `relightMs`,
 * longest sub-batch (`subBatchMaxMs`) and `limboMax` from its own `edited` reply (matched by `id`), `changed` its edits,
 * `dirtyColumns`, `mainPostMs` the batch built and posted. A figure with no value is null (no batch, or never shown).
 */
export interface PasteOpFigures {
  readonly op: BenchPasteOp['op'];
  readonly part: PastePartName;
  readonly answer: string;
  readonly id: number | null;
  readonly pasteVisibleMs: number | null;
  readonly pasteFirstVisibleMs: number | null;
  readonly replyMs: number | null;
  readonly editMs: number | null;
  readonly relightMs: number | null;
  readonly subBatchMaxMs: number | null;
  readonly limboMax: number | null;
  readonly changed: number | null;
  readonly dirtyColumns: number | null;
  readonly mainPostMs: number | null;
}

/**
 * One L12 part's figures (SP5c spec §10.4): its snapped frames' nearest-rank p50, p95, p99, max and the count over 33 ms;
 * over the ghost builds started in it the longest build's slices in all (`ghostBuildMs`) and its frames
 * (`ghostBuildFrames`), and the longest slice (`ghostSliceMaxMs`); the longest target reply's count and overlay fill
 * (`overlayMainMaxMs`); the target `copy`s posted in it (`targetReads`); the whole frame's draw calls' max
 * (`drawCallsMax`, the record's `calls`) and the tool's (`toolDrawCallsMax`, `WorldRenderer.toolDrawCalls`). Null with
 * no sample.
 */
export interface PastePartFigures {
  readonly p50: number | null;
  readonly p95: number | null;
  readonly p99: number | null;
  readonly max: number | null;
  readonly over33: number;
  readonly ghostBuildMs: number | null;
  readonly ghostBuildFrames: number | null;
  readonly ghostSliceMaxMs: number | null;
  readonly overlayMainMaxMs: number | null;
  readonly targetReads: number;
  readonly drawCallsMax: number | null;
  readonly toolDrawCallsMax: number;
}

/**
 * L12's block (SP5c spec §10.4): every operation's figures, each part's, the longest clipboard read and write, the
 * pools' byte lengths before and after L12, and over L12b and L12c the flushes' longest main-thread work and sync part
 * (`flushMainMaxMs`, `flushSyncMaxMs`, a paste's step in the history) and the longest diff read-through wait
 * (`diffWaitMaxMs`); `timedOut` and `stoppedBy` as `BenchPasteRun`'s.
 */
export type PasteFigures = { readonly [K in PastePartName]: PastePartFigures } & {
  readonly ops: readonly PasteOpFigures[];
  readonly clipboardReadMs: number | null;
  readonly clipboardWriteMs: number | null;
  readonly poolBytes: {
    readonly before: { readonly block: number; readonly byte: number } | null;
    readonly after: { readonly block: number; readonly byte: number } | null;
  };
  readonly flushMainMaxMs: number | null;
  readonly flushSyncMaxMs: number | null;
  readonly diffWaitMaxMs: number | null;
  readonly timedOut: readonly string[];
  readonly stoppedBy: string | null;
};

/**
 * The figures of one stretch of L13's walk (SP6a spec §10.6; SP6b spec §8.5, §12.6) over its frames: the snapped frames'
 * nearest-rank p50, p95, p99, max and the count over 33 ms (`caveP95`, `caveOver33`) and the main thread's p95
 * (`caveMainP95`); the cave culling's main-thread ms per frame, its walk's slice plus its filter, mean and max
 * (`cullMainMeanMs`, `cullMainMaxMs`); the sections culling left undrawn and the triangles drawn per frame (nearest-rank
 * p50, max); `gpuMs` p50 and p95 over the timer's samples; the culler's walks completed per second over the frames'
 * span. A figure with no sample is null.
 */
export interface CaveWalkFigures {
  readonly p50: number | null;
  readonly p95: number | null;
  readonly p99: number | null;
  readonly max: number | null;
  readonly over33: number;
  readonly mainP95: number | null;
  readonly cullMainMeanMs: number | null;
  readonly cullMainMaxMs: number | null;
  readonly culledSections: { readonly p50: number; readonly max: number } | null;
  readonly triangles: { readonly p50: number; readonly max: number } | null;
  readonly gpuMs: { readonly p50: number; readonly p95: number } | null;
  readonly walksPerS: number | null;
}

/**
 * L13's block (SP6a spec §10.6, D29): the route's moves (`routeBlocks`, below `BENCH_CAVE_ROUTE.blocks` when the cave
 * air ran out and the walk went round it in laps) and its points per kind (`routeKinds`); the walk's figures over its
 * 60 s with culling on (`CaveWalkFigures`; SP6b spec §12.6: G1's `caveP95`, `caveOver33`, `caveMainP95`, §8.5's
 * `cullMainMeanMs`, `cullMainMaxMs`); `growthEvents`, the frames of L13 (find, flight, walk and the culling-off segment)
 * whose structural operation grew a region's buffers (`'grow'`); `cullOff`, the same figures over the culling-off
 * segment (the route's first 20 s again, every section drawn; empty without it); the finder's answer; `timedOut`
 * (`'find'`, `'fly'`) and `stoppedBy`.
 */
export interface CaveFigures extends CaveWalkFigures {
  readonly routeBlocks: number;
  readonly routeKinds: Readonly<Record<string, number>>;
  readonly growthEvents: number;
  readonly cullOff: CaveWalkFigures;
  readonly find: BenchCaveRun['find'];
  readonly timedOut: readonly string[];
  readonly stoppedBy: string | null;
}

/**
 * One L14 segment's figures (SP6a spec §10.6): `rd` the RD it ran at; over its frames with the X-ray on, the snapped
 * frames' nearest-rank p50, p95, p99, max and the count over 33 ms (G1's `xrayP95`, `xrayOver33`; the map open's
 * `BENCH_MAP_OPEN_FRAMES` rows left out, ruling R27: `XrayFigures.xrayMapOpenMaxMs`), the main thread's
 * p95 (`xrayMainP95`), the GPU estimate's peak (`gpuMB`, the X-ray's buffers included: `xrayGpuMB`) and the whole
 * frame's draw calls' max (`drawCallsMax`, the record's `calls`: `xrayDrawCalls`); `gpuMs` p50 and p95 over the timer's
 * samples with the X-ray on and over its frames with the X-ray off at the same RD (null without a sample);
 * `toggleMaxMs`, the longest snapped frame of the three from each toggle (`xrayToggleMaxMs`); the renderer's X-ray
 * objects drawn in a frame and their vertex bytes, at most (`xrayDrawCallsMax`, `xrayVertexBytes`), and the X-ray's
 * radius in force (blocks); `growthEvents`, the segment's frames (on and off) whose structural operation grew a
 * region's buffers. A figure with no sample is null.
 */
export interface XraySegmentFigures {
  readonly rd: number | null;
  readonly p50: number | null;
  readonly p95: number | null;
  readonly p99: number | null;
  readonly max: number | null;
  readonly over33: number;
  readonly mainP95: number | null;
  readonly gpuMs: {
    readonly on: { readonly p50: number; readonly p95: number } | null;
    readonly off: { readonly p50: number; readonly p95: number } | null;
  };
  readonly gpuMB: number | null;
  readonly drawCallsMax: number | null;
  readonly xrayDrawCallsMax: number | null;
  readonly toggleMaxMs: number | null;
  readonly xrayVertexBytes: number | null;
  readonly radius: number | null;
  readonly growthEvents: number;
}

/**
 * L14's block (SP6a spec §10.6, D10, D29): the RD 12 segment (`rd12`, gated by G1.xray; by cave type: the biome
 * segment's frames left out) and the RD 16 one (`rd16`, recorded); the biome segment (`biome`, SP6b spec §12.6: at RD
 * 12 between its two C presses, by cave biome: G1's `xrayBiomeP95`, `xrayBiomeOver33`, and its `toggleMaxMs` over the
 * three frames from each C, `xrayColorToggleMaxMs`; its `xrayVertexBytes` beside RD 12's, both modes; no frames with
 * the X-ray off); `xrayApplyRefillMs`, from the edit's release to the frame that swapped the last column of the RD 12
 * disc (null when it never did); `xrayMapOpenMaxMs`, the longest snapped frame of the map open's
 * `BENCH_MAP_OPEN_FRAMES` rows, which the segments' frame figures leave out (recorded, not gated: ruling R27; null
 * without an open or a row at or after it); `xrayCulledSections`, the most sections culling left undrawn in a frame
 * with the X-ray on (recorded; 0 by design: nothing is culled while the X-ray is on, SP6b spec §8.2; null without such
 * a frame); the edit made; `timedOut` (`'map'`, `'refill'`, `'rd16'`).
 */
export interface XrayFigures {
  readonly rd12: XraySegmentFigures;
  readonly biome: XraySegmentFigures;
  readonly rd16: XraySegmentFigures;
  readonly xrayApplyRefillMs: number | null;
  readonly xrayMapOpenMaxMs: number | null;
  readonly xrayCulledSections: number | null;
  readonly edit: BenchXrayRun['edit'];
  readonly timedOut: readonly string[];
}

/**
 * One LW part's figures (SP7a spec §13.6) over its frames: the snapped frames' nearest-rank p50, p95, p99, max and the
 * count over 33 ms, the main thread's p95, and `gpuMs` p50 and p95 over the timer's samples. A figure with no sample is
 * null.
 */
export interface WaterPartFigures {
  readonly p50: number | null;
  readonly p95: number | null;
  readonly p99: number | null;
  readonly max: number | null;
  readonly over33: number;
  readonly mainP95: number | null;
  readonly gpuMs: { readonly p50: number; readonly p95: number } | null;
}

/**
 * LW's block (SP7a spec §13.6, D36): the coast pose; `arriveMs`, from LW's start (the teleport's post) to the frame that
 * found the disc revealed (null when it never did); each part's figures (`fast`, `fancy`, `under`); G1's parts:
 * `waterFancyGpuMs`, Fancy's GPU p50 minus Fast's (master's "water (Fancy) ≤ 1.2 ms"), `waterFancyP95` (Fancy's frame
 * p95), `waterTierToggleMaxMs` (the longest snapped frame of each tier write's own frame and the two after it,
 * `BENCH_TOGGLE_FRAMES`), `underwaterP95` (under water's frame p95); recorded over the three parts' frames: `gpuMB` (the
 * GPU estimate's peak), `drawCalls` (max and mean) and `fluidSlotsPerColumn` (the store's dense fluid sections per
 * Published column of the RD 12 disc, read at Fast's start; master §2.6's "~1.5 fluid slots"); `timedOut` (`'arrive'`)
 * and `teleportError` (as L9's `live.teleportError`). A figure with no sample is null.
 */
export interface WaterFigures {
  readonly pose: typeof BENCH_WATER_POSE;
  readonly arriveMs: number | null;
  readonly fast: WaterPartFigures;
  readonly fancy: WaterPartFigures;
  readonly under: WaterPartFigures;
  readonly waterFancyGpuMs: number | null;
  readonly waterFancyP95: number | null;
  readonly waterTierToggleMaxMs: number | null;
  readonly underwaterP95: number | null;
  readonly gpuMB: number | null;
  readonly drawCalls: { readonly max: number; readonly mean: number } | null;
  readonly fluidSlotsPerColumn: number | null;
  readonly timedOut: readonly string[];
  readonly teleportError: string | null;
}

/**
 * LR's block (SP7b spec §13.4, D24): the reveal pose and the flight's heading; `simDistance`, the manager's in effect at
 * LR's start (6 by default, the RD under `&sim=rd`); `refillMs`, from LR's start (the teleport's post) to the frame that
 * found the disc revealed (null when it never did). Over the hover's and the flight's frames (the refill's not counted):
 * G1's parts `revealP95` (the snapped frame p95), `revealOver33` (the frames over 33 ms), `revealMainP95` (the p95 of
 * the frame's main-thread time, `mainMs`, as G1's `mediumStreamMainP95`, `caveMainP95` and `xrayMainP95` read it at the
 * same bound of 6 ms) and `revealGpuMB` (the GPU estimate's peak); recorded: `revealStepMainP95` (the p95 of each
 * frame's manager step plus its input, walk step and aim, as L10's `mainP95Ms` reads the latter), `revealWritesPerFrame`
 * (the quads the manager's step wrote per frame, max and mean) and `revealUploadKB` (the worst frame's reveal index
 * bytes marked for upload, the backends' update ranges' counts × the index array's `BYTES_PER_ELEMENT`, rulings P53).
 * Recorded over the whole leg, its refill included: `revealRemeshes` (§4.5's static remeshes the coordinator accepted)
 * and `revealMainKB` (the manager's store at its peak). `timedOut` (`'refill'`) and `teleportError` (as LW's). A figure
 * with no sample is null.
 */
export interface RevealFigures {
  readonly pose: typeof BENCH_REVEAL_POSE;
  readonly heading: number;
  readonly simDistance: number | null;
  readonly refillMs: number | null;
  readonly revealP95: number | null;
  readonly revealOver33: number;
  readonly revealMainP95: number | null;
  readonly revealGpuMB: number | null;
  readonly revealStepMainP95: number | null;
  readonly revealWritesPerFrame: { readonly max: number; readonly mean: number } | null;
  readonly revealUploadKB: number | null;
  readonly revealRemeshes: number;
  readonly revealMainKB: number | null;
  readonly timedOut: readonly string[];
  readonly teleportError: string | null;
}

/**
 * L15's block (SP7c spec §12.3): the flood pose; `refillMs`, from L15's start (the teleport's post) to the frame that
 * found the disc revealed (null when it never did). Over the flood's 20 s (the refill's frames not counted): G1's parts
 * `floodP95` (the snapped frame p95), `floodOver33` (the frames over 33 ms), `floodMainP95` (the p95 of the frame's
 * main-thread time, as LR's `revealMainP95`), `floodTickP95` (the sim's own figure: the nearest-rank p95 of the busy
 * ticks' durations, held ticks counted, that `ticked` carried during the flood, the user's reading (c) of 2026-12-10;
 * null with none) and `floodEditVisibleP95` (the scripted clicks' edit → visible latency, `editLatency.ts`' rule: the
 * `visible` samples recorded from the first click to the flood's end; null with none); recorded:
 * `floodTickWindowP95Max` (the largest `tickP95Ms`, the sim's busy-tick p95 over its last 2 s, of the `ticked` posts
 * the page saw during the flood; the plan's first, stricter reading; null with none), `floodBusyTicks` and
 * `floodHeldTicks` (the busy ticks `floodTickP95` reads, and the held ones among them), `floodRemeshHzMax` (the most sim MESHes
 * any one column was issued in any 1 s window of the flood; null when no flood ran), `simDropped` (the coordinator's
 * sim MESHes dropped during the flood), `deferredMax` (the largest "+n deferred" of those posts) and `posts` (the posts
 * seen). The edits' outcomes: `rimRefused`, why the edit path did not accept the rim's break (its refusal's `why`, a
 * thrown error as `name: message`, or `'no reply'` when unanswered as the block is written; null when accepted or when
 * no flood ran: a block with it set measured no flood, and `floodFigures` fails it), and `clicksRefused`, the clicks the
 * edit path did not accept (refused, failed or unanswered), which `floodEditVisibleP95` therefore lacks. `timedOut`
 * (`'refill'`; `'paste'`, SP7d approval II: the paste refused, or not accepted and the sim quiet within
 * `BENCH_QUIET.maxS`) and `teleportError` (as LR's). A figure with no sample is null.
 */
export interface FloodFigures {
  readonly pose: typeof BENCH_FLOOD_POSE;
  readonly refillMs: number | null;
  readonly floodP95: number | null;
  readonly floodOver33: number;
  readonly floodMainP95: number | null;
  readonly floodTickP95: number | null;
  readonly floodTickWindowP95Max: number | null;
  readonly floodBusyTicks: number;
  readonly floodHeldTicks: number;
  readonly floodRemeshHzMax: number | null;
  readonly simDropped: number;
  readonly floodEditVisibleP95: number | null;
  readonly deferredMax: number;
  readonly posts: number;
  readonly rimRefused: string | null;
  readonly clicksRefused: number;
  readonly timedOut: readonly string[];
  readonly teleportError: string | null;
}

/** What the driver knows of L10 (SP5a spec §6.2) and hands `summarizeBench`. */
export interface BenchEditRun {
  /**
   * The hover's edits the sim accepted: each opened one latency sample, all before the flight's (its last post is
   * 1.25 s before the flight's first), so they are the first `hoverAccepted` values of each ring (plan).
   */
  readonly hoverAccepted: number;
  /** The flight's edits refused, and its ticks that found no open column within 8 blocks. */
  readonly streamingRefused: number;
  /** ['L10'] when the hover's disc never filled within 60 s. */
  readonly timedOut: readonly string[];
}

/** No L10 (a run that ended before it). */
const NO_EDIT_RUN: BenchEditRun = { hoverAccepted: 0, streamingRefused: 0, timedOut: [] };

/**
 * One autosave flush the page logged (SP5b spec §6.2), on the page's clock (ms): its post and its `flushed`, the sim's
 * `syncMs` and `commitMs` (NaN for a flush not written), and `mainMs`, the main thread's work for it, from its build's
 * start to the post's return (the tick's build, change check and post).
 */
export interface BenchFlush {
  readonly tPost: number;
  readonly tDone: number;
  readonly ok: boolean;
  readonly syncMs: number;
  readonly commitMs: number;
  readonly mainMs: number;
}

/**
 * One L11 part as it ran: its script window [tS0, tS1) (s, the record's `tMs` / 1000), the same window on the page's
 * clock [t0, t1) (ms) and the edit latency's `visible` samples recorded in it, [samples0, samples1).
 */
export interface BenchSavePart {
  readonly tS0: number;
  readonly tS1: number;
  readonly t0: number;
  readonly t1: number;
  readonly samples0: number;
  readonly samples1: number;
}

/** What the driver knows of L11 (SP5b spec §6.2) and hands `summarizeBench`. */
export interface BenchSaveRun {
  /** The `visible` samples recorded before L11 started: L10's flight's end there. */
  readonly samplesFrom: number;
  /** The parts that ran, in order (`BENCH_SAVE_PARTS`). */
  readonly parts: readonly BenchSavePart[];
  /** L11's accepted edits, post and reply on the page's clock (ms). */
  readonly edits: readonly { readonly tPost: number; readonly tReply: number }[];
  /** Every flush the page logged, the unmeasured `flushNow` included. */
  readonly flushes: readonly BenchFlush[];
  /** ['L11'] when the disc at L10's hover point never filled within 60 s. */
  readonly timedOut: readonly string[];
}

/** No L11 (a run that ended before it, or a driver bound without the save hooks). */
const NO_SAVE_RUN: BenchSaveRun = { samplesFrom: Number.POSITIVE_INFINITY, parts: [], edits: [], flushes: [], timedOut: [] };

/**
 * One `edits` batch the bench's sim-client wrapper logged in L12 (SP5c spec §10.4; `createBenchSimLog`), on the page's
 * clock (ms): `id` the sim's reply's (NaN until it replied), `changed` its edits, `tPost` its post, `mainPostMs` the main
 * thread's work for it (from the operation's last awaited step, `mark`, to the post's return: the batch built and
 * posted), and from its `edited` reply (NaN until then) `replyMs` (post → reply), the sim's `editMs`, `relightMs`,
 * `subBatchMaxMs` and `limboMax`, `refused` (null when accepted) and `dirtyColumns`; then `firstVisibleMs` and
 * `visibleMs`, post → the frame the first and the last dirty column's new mesh was shown (a column counts once a payload
 * of it staged after the reply was revealed, `editLatency.ts`'s rule), null until then.
 */
export interface BenchEditsRecord {
  id: number;
  readonly changed: number;
  readonly tPost: number;
  readonly mainPostMs: number;
  replyMs: number;
  editMs: number;
  relightMs: number;
  subBatchMaxMs: number;
  limboMax: number;
  refused: string | null;
  dirtyColumns: number;
  firstVisibleMs: number | null;
  visibleMs: number | null;
}

/** A timed piece of main-thread work L12 logs (page clock, ms): its start and its length. */
export interface BenchTimed {
  readonly t: number;
  readonly ms: number;
}

/** One ghost build (SP5c spec §6.2): its start, its slices' ms in all, its frames (slices) and its longest slice. */
export interface BenchGhostBuild {
  readonly t: number;
  buildMs: number;
  frames: number;
  sliceMaxMs: number;
}

/**
 * What the page logs in L12 (SP5c spec §10.4), on its clock: each ghost build, each target reply's count and overlay
 * fill (the reply → the label written), each clipboard read and write, and each D job's diff read-through wait (post →
 * reply).
 */
export interface BenchPasteLog {
  readonly ghosts: readonly BenchGhostBuild[];
  readonly overlays: readonly BenchTimed[];
  readonly clipboardReads: readonly BenchTimed[];
  readonly clipboardWrites: readonly BenchTimed[];
  readonly diffs: readonly BenchTimed[];
}

/**
 * The bench's sim-client wrapper (SP5c spec §10.4): `sim` forwards to the page's sim client and, once `start`ed (L12),
 * logs every `edits` batch (`BenchEditsRecord`, matched to its `edited` reply by the reply's id) and every `diff`'s wait;
 * the coordinator's `onEditStaged` and the renderer's reveals reach it through `staged` and `revealed`. The page's D
 * jobs read through `sim`, and the bench's edit path posts through it, so L1-L11 are not measured (nothing is logged
 * before `start`).
 */
export interface BenchSimLog {
  readonly sim: {
    edits(e: readonly Edit[]): Promise<EditedMsg>;
    diff(cx: number, cz: number): Promise<ColumnDiff | null>;
    hasEntries(cx: number, cz: number): boolean;
    readonly failed: boolean;
  };
  start(): void;
  /** An operation's step that the next batch is built after (its start, or an awaited reply or write). */
  mark(): void;
  staged(cx: number, cz: number, t: number): void;
  revealed(cx: number, cz: number, t: number): void;
  /** Every dirty column of every logged batch shown since its reply (true with none, or once each is). */
  shown(): boolean;
  readonly edits: readonly BenchEditsRecord[];
  readonly diffs: readonly BenchTimed[];
}

export function createBenchSimLog(
  inner: {
    edits(e: readonly Edit[]): Promise<EditedMsg>;
    diff(cx: number, cz: number): Promise<ColumnDiff | null>;
    hasEntries(cx: number, cz: number): boolean;
    readonly failed: boolean;
  },
  now: () => number,
): BenchSimLog {
  let active = false;
  let markT = Number.NaN;
  const edits: BenchEditsRecord[] = [];
  const diffs: BenchTimed[] = [];
  // The batches whose dirty columns are not all shown: each column's state, 0 waiting for its staged payload, 1 staged.
  const pending: Array<{ readonly rec: BenchEditsRecord; readonly cols: Map<number, number> }> = [];
  const replied = (rec: BenchEditsRecord, r: EditedMsg): void => {
    const t = now();
    rec.id = r.id;
    rec.replyMs = t - rec.tPost;
    rec.editMs = r.editMs;
    rec.relightMs = r.relightMs;
    rec.subBatchMaxMs = r.subBatchMaxMs;
    rec.limboMax = r.limboMax;
    rec.refused = r.refused;
    rec.dirtyColumns = r.dirty.length;
    if (r.dirty.length === 0) {
      rec.firstVisibleMs = rec.visibleMs = rec.replyMs;
      return;
    }
    const cols = new Map<number, number>();
    for (let k = 0; k < r.dirty.length; k++) cols.set(r.dirty[k]!, 0);
    pending.push({ rec, cols });
  };
  return {
    sim: {
      edits(e) {
        if (!active) return inner.edits(e);
        const tPost = now();
        const p = inner.edits(e);
        const tPosted = now();
        const rec: BenchEditsRecord = {
          id: Number.NaN, changed: e.length, tPost, mainPostMs: tPosted - (Number.isNaN(markT) ? tPost : markT),
          replyMs: Number.NaN, editMs: Number.NaN, relightMs: Number.NaN, subBatchMaxMs: Number.NaN, limboMax: Number.NaN,
          refused: null, dirtyColumns: 0, firstVisibleMs: null, visibleMs: null,
        };
        markT = Number.NaN;
        edits.push(rec);
        return p.then((r) => {
          replied(rec, r);
          return r;
        });
      },
      diff(cx, cz) {
        if (!active) return inner.diff(cx, cz);
        const t = now();
        return inner.diff(cx, cz).then((d) => {
          diffs.push({ t, ms: now() - t });
          return d;
        });
      },
      hasEntries: (cx, cz) => inner.hasEntries(cx, cz),
      get failed() {
        return inner.failed;
      },
    },
    start() {
      active = true;
    },
    mark() {
      markT = now();
    },
    staged(cx, cz) {
      if (pending.length === 0) return;
      const key = colKey(cx, cz);
      for (const p of pending) if (p.cols.get(key) === 0) p.cols.set(key, 1);
    },
    revealed(cx, cz, t) {
      if (pending.length === 0) return;
      const key = colKey(cx, cz);
      for (let i = pending.length - 1; i >= 0; i--) {
        const p = pending[i]!;
        if (p.cols.get(key) !== 1) continue;
        p.cols.delete(key);
        p.rec.firstVisibleMs ??= t - p.rec.tPost;
        if (p.cols.size === 0) {
          p.rec.visibleMs = t - p.rec.tPost;
          pending.splice(i, 1);
        }
      }
    },
    shown: () => pending.length === 0,
    edits,
    diffs,
  };
}

/**
 * L12b's house (SP5c spec §10.4: §10.1's house enlarged to a 32 × 12 × 32 shell, about 3,300 changed): the first shell of
 * `pasteLitBlock`'s (§10.3's recon house: oak planks, a glass band, 8 interior wall torches; 3,296 cells).
 */
export function benchHouse(): PasteBlock {
  const lit = pasteLitBlock();
  const w = 32;
  const h = 12;
  const d = 32;
  const values = new Uint32Array(w * h * d);
  for (let y = 0; y < h; y++) {
    for (let z = 0; z < d; z++) values.set(lit.values.subarray((y * lit.d + z) * lit.w, (y * lit.d + z) * lit.w + w), (y * d + z) * w);
  }
  return { w, h, d, values };
}

/**
 * L12's hooks (SP5c spec §10.4): the page's selection tool over its own `createSelectActions` (`createBenchPaste`), in
 * the bench's saved world, whose block history its undo and redo take; the edits log of the bench's sim-client wrapper
 * and the figures the page logs. Absent, the script ends after L11.
 */
export interface BenchPasteHooks {
  /** L12 starts: the tool's frame step runs from here, and the logs record. */
  start(): void;
  /** The `worldSurface` heightmap at (x, z): the highest non-air y + 1; null when not Published. */
  surfaceAt(x: number, z: number): number | null;
  /** Q. */
  toggle(): void;
  mode(): 'off' | 'select' | 'place';
  /** The corners at box b's min (LMB) and max (RMB), in `select` (Q first when off). */
  select(b: Box): void;
  /** Ctrl+C: true when the clipboard was written. */
  copy(): Promise<boolean>;
  /** Ctrl+X: true when the cut's step was recorded. */
  cut(): Promise<boolean>;
  /** Ctrl+V: true when placing. */
  paste(): Promise<boolean>;
  /** N: true when placing. */
  move(): Promise<boolean>;
  /** The wheel while placing: one turn. */
  turn(): void;
  /** The ghost's min corner, pinned (`placeAt(x0, y0, z0, true)`). */
  placeAt(x0: number, y0: number, z0: number): void;
  /** The ghost's build is over (`ghostBuild()` not `'building'`). */
  ghostBuilt(): boolean;
  /** RMB while placing: `'ok'`, a refusal's text, or `''`. */
  confirm(): Promise<string>;
  /** LMB while placing (the paste or move cancelled). */
  cancel(): void;
  /** Ctrl+Z, Ctrl+Y: true when the step moved to the other side. */
  undo(): Promise<boolean>;
  redo(): Promise<boolean>;
  /** The bench writes the clipboard (`ClipboardStore.write`): true when kept. */
  writeClipboard(b: PasteBlock): Promise<boolean>;
  /** The sim log's `shown`. */
  shown(): boolean;
  /** The sim log's batches. */
  edits(): readonly BenchEditsRecord[];
  /** The target `copy`s posted so far (the ghost's throttled reads, never a confirm's). */
  targetReads(): number;
  /** The renderer's `toolDrawCalls()`: the tool's objects drawn in the last frame. */
  toolDrawCalls(): number;
  /** The block pool's and the byte pool's byte lengths. */
  poolBytes(): readonly [number, number];
  log(): BenchPasteLog;
}

/** One L12 operation as it ran: what it was, its part, its answer (`'ok'` or why not), its batch (null when none posted). */
export interface BenchPasteOp {
  readonly op: 'paste' | 'undo' | 'redo' | 'move' | 'cut';
  readonly part: PastePartName;
  readonly answer: string;
  readonly edits: BenchEditsRecord | null;
}

/** One L12 part as it ran: its script window [tS0, tS1) (s), its page-clock window [t0, t1) (ms), its own figures. */
export interface BenchPastePart {
  readonly name: PastePartName;
  readonly tS0: number;
  readonly tS1: number;
  readonly t0: number;
  readonly t1: number;
  readonly targetReads: number;
  readonly toolDrawCallsMax: number;
}

/** What the driver knows of L12 (SP5c spec §10.4) and hands `summarizeBench`. */
export interface BenchPasteRun {
  readonly parts: readonly BenchPastePart[];
  readonly ops: readonly BenchPasteOp[];
  readonly log: BenchPasteLog;
  /** The pools' byte lengths (block, byte) at L12's start and end; null when L12 did not start. */
  readonly poolsBefore: readonly [number, number] | null;
  readonly poolsAfter: readonly [number, number] | null;
  /** 'L12' when the fill never came, and each part that ended at its cap. */
  readonly timedOut: readonly string[];
  /** The first operation that did not succeed, and why (the leg ends there); null when none. */
  readonly stoppedBy: string | null;
}

const NO_PASTE_LOG: BenchPasteLog = { ghosts: [], overlays: [], clipboardReads: [], clipboardWrites: [], diffs: [] };
/** No L12 (a run that ended before it, or a driver bound without the paste hooks). */
const NO_PASTE_RUN: BenchPasteRun = { parts: [], ops: [], log: NO_PASTE_LOG, poolsBefore: null, poolsAfter: null, timedOut: [], stoppedBy: null };

/**
 * L13's hooks (SP6a spec §10.6): the finder's job for the nearest entrance from voxel (x, y, z) (the pool's `findCave`
 * with `CAVE_KIND.entrance`, its default radius and budget: its hit, an air voxel, null unless `reason` is `found`), and
 * the loaded store's reads for `caveRoute`: the cave byte at a voxel (0 where its column is not Published), whether
 * the voxel collides (`physics.ts`' `solidAt`; false where not Published) and its fluid byte (SP7a spec §13.6: the route
 * walks only dry cave air; 0 where not Published); the bench's switch for cave culling (the section renderer's
 * `setCulling`, SP6b spec §12.6: off for the culling-off segment).
 */
export interface BenchCaveHooks {
  find(x: number, y: number, z: number): Promise<{
    readonly hit: { readonly x: number; readonly y: number; readonly z: number; readonly yaw: number } | null;
    readonly reason: string;
  }>;
  tagAt(x: number, y: number, z: number): number;
  solidAt(x: number, y: number, z: number): boolean;
  fluidAt(x: number, y: number, z: number): number;
  setCulling(on: boolean): void;
}

/** What the driver knows of L13 (SP6a spec §10.6) and hands `summarizeBench`. */
export interface BenchCaveRun {
  /** The finder's answer: its reason (or the failure as `name: message`), the script time it took, ms, and its hit. */
  readonly find: { readonly reason: string | null; readonly ms: number | null; readonly hit: { readonly x: number; readonly y: number; readonly z: number } | null };
  /** The route's moves and its points per kind (`CAVE_KIND`'s names, the walk-backs included). */
  readonly routeBlocks: number;
  readonly routeKinds: Readonly<Record<string, number>>;
  /** The walk's script window [tS0, tS1), s; null when the walk never started. */
  readonly walk: { readonly tS0: number; readonly tS1: number } | null;
  /** The culling-off segment's script window [tS0, tS1), s (SP6b spec §12.6); null when it never started. */
  readonly cullOff: { readonly tS0: number; readonly tS1: number } | null;
  /** `'find'` and `'fly'` for a part still running at its cap. */
  readonly timedOut: readonly string[];
  /** Why L13 ended before its walk (no hit, no route); null when it did not. */
  readonly stoppedBy: string | null;
}

/** No L13 (a run that ended before it, or a driver bound without the cave hooks). */
const NO_CAVE_RUN: BenchCaveRun = {
  find: { reason: null, ms: null, hit: null }, routeBlocks: 0, routeKinds: {}, walk: null, cullOff: null, timedOut: [], stoppedBy: null,
};

/**
 * L14's hooks (SP6a spec §10.6): the page's X, C (SP6b spec §7.3, §12.6: the colour mode) and PageDown (its `PageXray`:
 * the renderer's X-ray, the strip); the map
 * overlay opened side by side (mode B, its tool mounted on the first open), whether its tool is mounted and shown, and
 * its close; the edit through the session (the apply control applies it) and whether every column of the RD 12 disc was
 * swapped since its Apply (the live legs' reveals); whether the disc of `rd` around the camera's column is revealed;
 * the renderer's X-ray objects drawn in the last frame and their vertex bytes; the X-ray's radius in force, blocks.
 */
export interface BenchXrayHooks {
  toggle(): void;
  colorToggle(): void;
  bandDown(): void;
  openMap(): void;
  mapReady(): boolean;
  closeMap(): void;
  set(path: string, v: number): void;
  settled(): boolean;
  filled(rd: number): boolean;
  drawCalls(): number;
  vertexBytes(): number;
  radius(): number;
}

/**
 * One L14 segment as it ran (SP6a spec §10.6): its RD; its script windows (s) with the X-ray on and with it off at the
 * same RD (null when there were none); its toggles' script times; the renderer's X-ray figures read with the X-ray on,
 * at most (`drawCallsMax`, `vertexBytesMax`, `radius`; the last frame's, read at each pose).
 */
export interface BenchXraySegment {
  readonly rd: number;
  readonly on: { readonly tS0: number; readonly tS1: number };
  readonly off: { readonly tS0: number; readonly tS1: number } | null;
  readonly toggles: readonly number[];
  readonly drawCallsMax: number;
  readonly vertexBytesMax: number;
  readonly radius: number;
}

/** What the driver knows of L14 (SP6a spec §10.6) and hands `summarizeBench`. */
export interface BenchXrayRun {
  readonly edit: { readonly path: string; readonly from: number; readonly to: number };
  /**
   * The segments that ran (null for one that did not start); `biome` (SP6b spec §12.6) by cave biome at RD 12, its on
   * window and toggles its two C presses, no off window.
   */
  readonly rd12: BenchXraySegment | null;
  readonly biome: BenchXraySegment | null;
  readonly rd16: BenchXraySegment | null;
  /** From the edit's release to the frame that swapped the last column, ms; null without one. */
  readonly applyRefillMs: number | null;
  /** The map's open (mode B), its script time, s; null when the map was never opened. */
  readonly mapOpenS: number | null;
  readonly timedOut: readonly string[];
}

/** No L14 (a run that ended before it, or a driver bound without the X-ray hooks). */
const NO_XRAY_RUN: BenchXrayRun = {
  edit: BENCH_XRAY_SCRIPT.edit, rd12: null, biome: null, rd16: null, applyRefillMs: null, mapOpenS: null, timedOut: [],
};

/**
 * LW's hooks (SP7a spec §13.6): the page's teleport to block column (x, z) (as L9's: true once the camera moved there),
 * whether the RD 12 disc around the camera's column was revealed since that teleport (the live legs' reveals), the
 * renderer's water tier (0 Fast, 1 Fancy: what the Water setting writes, SP7a spec §7), and the store's dense fluid
 * sections per Published column of the RD 12 disc around the camera (recorded).
 */
export interface BenchWaterHooks {
  teleport(x: number, z: number): Promise<boolean>;
  settled(): boolean;
  setWaterTier(tier: 0 | 1): void;
  fluidSlots(): number;
}

/** What the driver knows of LW (SP7a spec §13.6) and hands `summarizeBench`. */
export interface BenchWaterRun {
  /** From LW's start to the frame that found the disc revealed, ms; null when it never did. */
  readonly arriveMs: number | null;
  /** Each part's script window [tS0, tS1), s; null for a part that never started. */
  readonly fast: { readonly tS0: number; readonly tS1: number } | null;
  readonly fancy: { readonly tS0: number; readonly tS1: number } | null;
  readonly under: { readonly tS0: number; readonly tS1: number } | null;
  /** The tier writes' script times, s (Fast's, then Fancy's). */
  readonly toggles: readonly number[];
  /** The store's fluid slots per column, read at Fast's start; null without it. */
  readonly fluidSlots: number | null;
  /** `'arrive'` for an arrival still pending at its cap. */
  readonly timedOut: readonly string[];
  /** Why the teleport did not arrive (`name: message`, or that it did not move the camera); null otherwise. */
  readonly teleportError: string | null;
}

/** No LW (a run that ended before it, or a driver bound without the water hooks). */
const NO_WATER_RUN: BenchWaterRun = {
  arriveMs: null, fast: null, fancy: null, under: null, toggles: [], fluidSlots: null, timedOut: [], teleportError: null,
};

/**
 * LR's hooks (SP7b spec §13.4): the page's teleport to block column (x, z) (as LW's: true once the camera moved there),
 * whether the RD 12 disc around the camera's column was revealed since that teleport, and the reveal manager's
 * simulation distance in effect (recorded).
 */
export interface BenchRevealHooks {
  teleport(x: number, z: number): Promise<boolean>;
  settled(): boolean;
  simDistance(): number;
}

/** What the driver knows of LR (SP7b spec §13.4) and hands `summarizeBench`. */
export interface BenchRevealRun {
  /** From LR's start to the frame that found the disc revealed, ms; null when it never did. */
  readonly refillMs: number | null;
  /** The hover's and the flight's script windows [tS0, tS1), s; null for a part that never started. */
  readonly hover: { readonly tS0: number; readonly tS1: number } | null;
  readonly fly: { readonly tS0: number; readonly tS1: number } | null;
  /** The manager's simulation distance at LR's start; null without it. */
  readonly simDistance: number | null;
  /** `'refill'` for a refill still pending at its cap. */
  readonly timedOut: readonly string[];
  /** Why the teleport did not arrive (`name: message`, or that it did not move the camera); null otherwise. */
  readonly teleportError: string | null;
}

/** No LR (a run that ended before it, or a driver bound without the reveal hooks). */
const NO_REVEAL_RUN: BenchRevealRun = { refillMs: null, hover: null, fly: null, simDistance: null, timedOut: [], teleportError: null };

/**
 * L15's hooks (SP7c spec §12.3): the page's teleport to block column (x, z) (as LR's: true once the camera moved there;
 * rejected with the landing's failure), whether the RD 12 disc around the camera's column was revealed since that
 * teleport, one voxel edit through the page's edit path (`state` and fluid byte `fluid`, its `expect` the voxel's value
 * now, a click's edit; resolves null once accepted, else the refusal's `why`; rejected only with a thrown error), the
 * sim's newest `ticked` figures (`SimFigures`, null before the first post), the busy ticks every `ticked` carried
 * (`SimBusyLog`), cumulative, as (ms, held, t) triples on the page's clock, the sim MESHes the coordinator issued
 * (`onSimIssue`), cumulative, as (cx, cz, ms) triples on the page's clock, the coordinator's `simDropped` so far, and
 * the page's clock (ms, `performance.now()`).
 */
export interface BenchFloodHooks {
  teleport(x: number, z: number): Promise<boolean>;
  settled(): boolean;
  edit(x: number, y: number, z: number, state: number, fluid: number): Promise<string | null>;
  simFigures(): { readonly tickP95Ms: number; readonly deferred: number; readonly posts: number } | null;
  simBusy(): Float64Array /* the sim's busy ticks, cumulative: (ms, held, t) triples */;
  simIssues(): Float64Array /* sim MESH issue times per column, cumulative: (cx, cz, ms) triples */;
  simDropped(): number;
  now(): number;
}

/** What the driver knows of L15 (SP7c spec §12.3) and hands `summarizeBench`. */
export interface BenchFloodRun {
  /** From L15's start to the frame that found the disc revealed, ms; null when it never did. */
  readonly refillMs: number | null;
  /** The flood's script window [tS0, tS1), s; null when it never started. */
  readonly flood: { readonly tS0: number; readonly tS1: number } | null;
  /** The largest `tickP95Ms` of the `ticked` posts seen during the flood; null with none. */
  readonly tickWindowP95Max: number | null;
  /**
   * The busy ticks the `ticked` posts carried during the flood that ran at or after its start, (ms, held) pairs (rulings
   * R62: its first post also carries busy ticks from long before it, left out by their time).
   */
  readonly busy: Float64Array;
  /** The largest `deferred` of the posts seen during the flood (0 with none), and how many were seen. */
  readonly deferredMax: number;
  readonly posts: number;
  /** The sim MESHes issued during the flood, (cx, cz, ms) triples. */
  readonly issues: Float64Array;
  /** The coordinator's sim MESHes dropped during the flood. */
  readonly simDropped: number;
  /** The edit latency's `visible` samples recorded from the first click to the flood's end, [from, to); null without. */
  readonly samples: { readonly from: number; readonly to: number } | null;
  /**
   * Why the rim's break was not accepted (the refusal's `why`, a thrown error as `name: message`, `'no reply'` while
   * unanswered); null once accepted or when the flood never started.
   */
  readonly rimRefused: string | null;
  /** The clicks posted and not accepted (refused, failed, or unanswered when the run is summarised). */
  readonly clicksRefused: number;
  /** `'refill'` for a refill still pending at its cap. */
  readonly timedOut: readonly string[];
  /** Why the teleport did not arrive (`name: message`, or that it did not move the camera); null otherwise. */
  readonly teleportError: string | null;
}

/** No L15 (a run that ended before it, or a driver bound without the flood hooks). */
const NO_FLOOD_RUN: BenchFloodRun = {
  refillMs: null, flood: null, tickWindowP95Max: null, busy: new Float64Array(0), deferredMax: 0, posts: 0, issues: new Float64Array(0), simDropped: 0,
  samples: null, rimRefused: null, clicksRefused: 0, timedOut: [], teleportError: null,
};

/**
 * The page's log of the sim MESHes the coordinator issues (SP7c spec §12.3; `CoordinatorOptions.onSimIssue`): each as
 * (cx, cz, ms) in a growable `Float64Array` (doubled when full), read by L15 through `view` (the triples so far; a later
 * push may move them, so a reader keeps indices, not the array).
 */
export interface SimIssueLog {
  push(cx: number, cz: number, tMs: number): void;
  view(): Float64Array;
}

export function createSimIssueLog(): SimIssueLog {
  let buf = new Float64Array(3 * 1024);
  let n = 0;
  return {
    push(cx, cz, tMs) {
      if (n + 3 > buf.length) {
        const grown = new Float64Array(2 * buf.length);
        grown.set(buf);
        buf = grown;
      }
      buf[n] = cx;
      buf[n + 1] = cz;
      buf[n + 2] = tMs;
      n += 3;
    },
    view: () => buf.subarray(0, n),
  };
}

/**
 * The page's log of the sim's busy ticks (SP7c spec §12.3, Task 44c; `TickedMsg.busyMs`, `busyHeld`, `busyAgoMs`): each
 * `ticked`'s appended as (ms, held, t) triples, t the tick's time on the page's clock (`now`, the page's clock at the
 * post, less the tick's age then; rulings R62: a post can carry busy ticks from long before it), in a growable
 * `Float64Array` (doubled when full), read by L15 through `view` (the triples so far; a later push may move them, so a
 * reader keeps indices, not the array), as `SimIssueLog`.
 */
export interface SimBusyLog {
  push(ms: Float64Array, held: Uint8Array, agoMs: Float64Array, now: number): void;
  view(): Float64Array;
}

export function createSimBusyLog(): SimBusyLog {
  let buf = new Float64Array(3 * 1024);
  let n = 0;
  return {
    push(ms, held, agoMs, now) {
      while (n + 3 * ms.length > buf.length) {
        const grown = new Float64Array(2 * buf.length);
        grown.set(buf);
        buf = grown;
      }
      for (let k = 0; k < ms.length; k++) {
        buf[n++] = ms[k]!;
        buf[n++] = held[k]!;
        buf[n++] = now - agoMs[k]!;
      }
    },
    view: () => buf.subarray(0, n),
  };
}

/** The bench's JSON (spec §8.3; SP4c spec §8.4's `live`; SP5a spec §6.2's `edit`). */
export interface BenchResult {
  readonly route: 'bench=medium';
  /** The unit a `&legs=` page ran alone (SP7d spec §6.2), null for the whole script. */
  readonly unit: BenchUnit | null;
  /**
   * The quiet-sim barrier's reading on a unit page (SP7f spec §10; SP7d's Task 8 left it to the next attended session),
   * on the script's clock (s from the page's first bench frame): `waitS` the barrier's wait (its first frame to the
   * unit's start), `firstTickedS` the first frame at which the page's last `ticked` was not null (before or after the
   * barrier passed; null when none came). Null for the whole script.
   */
  readonly quiet: { readonly waitS: number; readonly firstTickedS: number | null } | null;
  readonly seed: string;
  readonly profile: string;
  readonly rd: number;
  readonly rdClampedTo: number | null;
  readonly workers: number;
  readonly sectionRenderer: SectionRendererKind;
  readonly userAgent: string;
  readonly renderer: string | null;
  readonly vendor: string | null;
  readonly multiDraw: boolean;
  readonly timerQuery: boolean;
  readonly screen: { readonly width: number; readonly height: number };
  readonly dpr: number;
  readonly pixelRatio: number;
  readonly displayIntervalMs: number;
  readonly load: BenchFixed['load'];
  /** L1-L6: the streaming legs. */
  readonly stream: StreamFigures;
  readonly legs: { readonly [K in BenchLeg['name']]: FrameFigures };
  readonly L5: { readonly refillMs: number | null };
  readonly L6: { readonly frames: FrameFigures['frames'] };
  /** L7-L9: the live legs (SP4c spec §8.4). */
  readonly live: LiveFigures;
  /** L10: the edit leg (SP5a spec §6.2). */
  readonly edit: EditFigures;
  /** L11: the save leg (SP5b spec §6.2). */
  readonly persist: PersistFigures;
  /** L12: the paste leg (SP5c spec §10.4). */
  readonly paste: PasteFigures;
  /** L13: the cave leg (SP6a spec §10.6). */
  readonly caves: CaveFigures;
  /** L14: the X-ray leg (SP6a spec §10.6). */
  readonly xray: XrayFigures;
  /** LW: the water segment (SP7a spec §13.6). */
  readonly water: WaterFigures;
  /** LR: the reveal leg (SP7b spec §13.4). */
  readonly reveal: RevealFigures;
  /** L15: the flood leg (SP7c spec §12.3). */
  readonly flood: FloodFigures;
  /** Every frame whose snapped time is over 33 ms: its raw delta and its own and the previous frame's main ms. */
  readonly longFrames: ReadonlyArray<{
    readonly frame: number; readonly leg: string; readonly rawMs: number; readonly snappedMs: number; readonly mainMs: number;
    readonly prevMainMs: number | null;
  }>;
  /**
   * Every frame holding a structural operation: `snappedMs` is its own frame time (the gap ending at its rAF, as in
   * `longFrames`), `nextSnappedMs` the next frame's, the gap this frame's work fills (null for the last frame), and
   * `stutterMs` the larger of the two: the stutter the operation causes, which G1's "≤ 33 ms" check and spec §8.4's
   * tuning read (Task 26b). `gpuMs` is the frame's own draw's (the timer's samples are tagged with their draw).
   */
  readonly structuralFrames: ReadonlyArray<{
    readonly frame: number; readonly leg: string; readonly kind: StructuralKind; readonly renderer: SectionRendererKind; readonly MB: number;
    readonly mainMs: number; readonly gpuMs: number | null; readonly snappedMs: number; readonly nextSnappedMs: number | null;
    readonly stutterMs: number;
  }>;
}

/** A failed route: the page could not load or the script stopped (measureChrome writes it as it is and stops). */
export interface BenchError {
  readonly route: 'bench=medium';
  readonly error: string;
}

/** Spec §8.4 (SP4a's rule): a snapped frame time above 33 ms. */
const LONG_FRAME_MS = 33;

/** The values of `col` at `idx`. */
function pick(col: Float64Array, idx: readonly number[]): Float64Array {
  const out = new Float64Array(idx.length);
  for (let k = 0; k < idx.length; k++) out[k] = col[idx[k]!]!;
  return out;
}

function maxOf(values: ArrayLike<number>): number {
  let m = Number.NEGATIVE_INFINITY;
  for (let i = 0; i < values.length; i++) m = Math.max(m, values[i]!);
  return values.length === 0 ? Number.NaN : m;
}

function minOf(values: ArrayLike<number>): number {
  let m = Number.POSITIVE_INFINITY;
  for (let i = 0; i < values.length; i++) m = Math.min(m, values[i]!);
  return values.length === 0 ? Number.NaN : m;
}

const countIf = (values: ArrayLike<number>, f: (v: number) => boolean): number => {
  let n = 0;
  for (let i = 0; i < values.length; i++) if (f(values[i]!)) n++;
  return n;
};

const finite = (values: Float64Array): Float64Array => values.filter((v) => Number.isFinite(v));

function figuresOf(rec: BenchRecord, idx: readonly number[]): FrameFigures {
  const snapped = pick(rec.snappedMs, idx);
  const main = pick(rec.mainMs, idx);
  const coordinator = pick(rec.coordinatorMs, idx);
  const upload = pick(rec.uploadMs, idx);
  const calls = pick(rec.calls, idx);
  let callSum = 0;
  for (let k = 0; k < calls.length; k++) callSum += calls[k]!;
  return {
    frames: {
      count: idx.length,
      p50: percentile(snapped, 50),
      p95: percentile(snapped, 95),
      p99: percentile(snapped, 99),
      max: maxOf(snapped),
      over33: countIf(snapped, (v) => v > LONG_FRAME_MS),
    },
    main: { p50: percentile(main, 50), p95: percentile(main, 95), max: maxOf(main) },
    coordinatorMs: { p95: percentile(coordinator, 95), max: maxOf(coordinator) },
    uploadMs: { p95: percentile(upload, 95), max: maxOf(upload) },
    rowsPerFrameMax: maxOf(pick(rec.rows, idx)),
    structuralOps: countIf(pick(rec.structuralKind, idx), (v) => v !== 0),
    drawCalls: { max: maxOf(calls), mean: idx.length === 0 ? Number.NaN : callSum / idx.length },
    trianglesMax: maxOf(pick(rec.triangles, idx)),
    partialColumnFrames: countIf(pick(rec.partial, idx), (v) => v > 0),
    mixedColumnFrames: countIf(pick(rec.mixed, idx), (v) => v > 0),
    genCapMin: minOf(pick(rec.genCap, idx)),
  };
}

/** L7-L14's way to its start on a unit page (SP7d spec §6.2): the teleport's arrival and refill cap, s (as LR's and L15's). */
const UNIT_START_MAX_S = 20;
/** A unit page's rows outside its legs (SP7d spec §6.2): the quiet-sim barrier, L7-L14's way to its start; no leg's. */
const UNIT_WAIT = -1;

const legName = (i: number): string => (i === UNIT_WAIT ? 'wait' : ALL_LEGS[i]?.name ?? `L${i}`);

/** SP4b's stream figures over the rows `idx`: the frame figures, the GPU ms, the GPU estimate's peak, the memory. */
function streamFiguresOf(rec: BenchRecord, idx: readonly number[], fixed: BenchFixed): StreamFigures {
  const f = figuresOf(rec, idx);
  let peak = -1;
  let peakMB = Number.NaN;
  for (const i of idx) {
    const mb = rec.geometryMB[i]! + rec.texturesMB[i]! + rec.drawingBufferMB[i]!;
    if (peak < 0 || mb > peakMB) {
      peak = i;
      peakMB = mb;
    }
  }
  const gpu = finite(pick(rec.gpuMs, idx));
  const heap = finite(pick(rec.heapMB, idx));
  const sab = finite(pick(rec.sabMB, idx));
  return {
    frames: f.frames,
    main: f.main,
    coordinatorMs: f.coordinatorMs,
    uploadMs: f.uploadMs,
    rowsPerFrameMax: f.rowsPerFrameMax,
    structuralOps: f.structuralOps,
    gpuMs: gpu.length === 0 ? null : { p50: percentile(gpu, 50), p95: percentile(gpu, 95), max: maxOf(gpu), samples: gpu.length },
    drawCalls: f.drawCalls,
    trianglesMax: f.trianglesMax,
    gpuMB: peakMB,
    geometryMB: peak < 0 ? Number.NaN : rec.geometryMB[peak]!,
    texturesMB: peak < 0 ? Number.NaN : rec.texturesMB[peak]!,
    drawingBufferMB: peak < 0 ? Number.NaN : rec.drawingBufferMB[peak]!,
    heapMB: heap.length === 0 ? null : maxOf(heap),
    sabMB: sab.length === 0 ? null : maxOf(sab),
    partialColumnFrames: f.partialColumnFrames,
    mixedColumnFrames: f.mixedColumnFrames,
    genCapMin: f.genCapMin,
    dropped: fixed.totals.dropped,
    failed: fixed.totals.failed,
    storeFull: fixed.totals.storeFull,
  };
}

/** A live leg's three times (ms from its mark), null where the leg ended first or had no mark. */
interface LegTimes {
  first: number | null;
  near: number | null;
  full: number | null;
}

/** The disc sizes the live times wait for: the RD 4 disc (69) and the live RD's MESH set (489 at RD 12). */
const discSize = (rd: number): number => discOffsets(rd).length;

/**
 * A live leg's times over its rows `idx` (SP4c spec §8.4): from the first row marked 1 to the first row at or after it
 * whose `revealed2` is at least 1, whose `revealed4` reaches the RD 4 disc, and whose `revealedRd` reaches `fullOf`.
 */
function legTimes(rec: BenchRecord, idx: readonly number[], fullOf: number): LegTimes {
  const out: LegTimes = { first: null, near: null, full: null };
  const nearOf = discSize(LIVE_NEAR_RD);
  let m = -1;
  for (const i of idx) {
    if (m < 0) {
      if (rec.mark[i] !== 1) continue;
      m = i;
    }
    const dt = rec.tMs[i]! - rec.tMs[m]!;
    if (out.first === null && rec.revealed2[i]! >= 1) out.first = dt;
    if (out.near === null && rec.revealed4[i]! >= nearOf) out.near = dt;
    if (out.full === null && rec.revealedRd[i]! >= fullOf) out.full = dt;
  }
  return out;
}

/** The nearest-rank percentile `p` of `values`, null with none (JSON has no NaN). */
const percentileOrNull = (values: ArrayLike<number>, p: number): number | null => (values.length === 0 ? null : percentile(values, p));

/**
 * L10's block (SP5a spec §6.2) over its rows `idx`: the hover's figures from the first `run.hoverAccepted` values of
 * each latency ring, the streaming p95 from the `visible` values after them up to `samplesEnd` (L11's start; its own
 * samples follow) (BenchEditRun). A ring that wrapped (more samples than it holds) has lost the hover's first ones, so
 * it is refused.
 */
function editFiguresOf(rec: BenchRecord, idx: readonly number[], fixed: BenchFixed, run: BenchEditRun, samplesEnd: number): EditFigures {
  const s = fixed.edit;
  if (s.count > s.visible.length) throw new Error(`summarizeBench: the edit latency's ring wrapped (${s.count} samples, ${s.visible.length} kept)`);
  const hover = (ring: Float64Array): Float64Array => ring.subarray(0, Math.min(run.hoverAccepted, ring.length));
  const visible = hover(s.visible);
  return {
    editVisibleP50: percentileOrNull(visible, 50),
    editVisibleP95: percentileOrNull(visible, 95),
    editVisibleMax: visible.length === 0 ? null : maxOf(visible),
    hoverAccepted: run.hoverAccepted,
    editSamples: visible.length,
    editAllVisibleP95: percentileOrNull(hover(s.allVisible), 95),
    relightP95Ms: percentileOrNull(hover(s.relight), 95),
    editP95Ms: percentileOrNull(hover(s.edit), 95),
    replyP95Ms: percentileOrNull(hover(s.reply), 95),
    issueToStagedP95Ms: percentileOrNull(hover(s.issueToStaged), 95),
    stagedToShownP95Ms: percentileOrNull(hover(s.stagedToShown), 95),
    editDropped: fixed.totals.editDropped,
    mainP95Ms: percentileOrNull(pick(rec.playerMs, idx), 95),
    editVisibleStreamingP95: percentileOrNull(s.visible.subarray(visible.length, samplesEnd), 95),
    streamingRefused: run.streamingRefused,
    timedOut: [...run.timedOut],
    frames: streamFiguresOf(rec, idx, fixed),
  };
}

/** The block's `sound` over its rows `idx`, as a part to spread; none without a count, so a silent run's JSON is as ever. */
function soundPart(rec: BenchRecord, idx: readonly number[], count: BenchSoundCount | null | undefined): { readonly sound?: SoundFigures } {
  if (count === null || count === undefined) return {};
  const ms = pick(rec.soundMs, idx);
  return { sound: { ...count, p95Ms: percentile(ms, 95), worstMs: maxOf(ms) } };
}

const meanOf = (values: readonly number[]): number => values.reduce((a, v) => a + v, 0) / values.length;

/**
 * L11's block (SP5b spec §6.2) over its rows `idx`: each part's frames are its script window's, its `editVisibleP95` the
 * `visible` samples recorded in it; the flushes and the edits of the "on" parts are those posted in their windows on the
 * page's clock. A part that did not run has no frame and no sample.
 */
function persistFiguresOf(rec: BenchRecord, idx: readonly number[], fixed: BenchFixed, run: BenchSaveRun): PersistFigures {
  const parts = BENCH_SAVE_PARTS.map((def, k) => {
    const p = run.parts[k];
    const rows = p === undefined ? [] : idx.filter((i) => rec.tMs[i]! >= p.tS0 * 1000 && rec.tMs[i]! < p.tS1 * 1000);
    const snapped = pick(rec.snappedMs, rows);
    const figures: SavePartFigures = {
      p95: percentile(snapped, 95),
      p99: percentile(snapped, 99),
      over33: countIf(snapped, (v) => v > LONG_FRAME_MS),
      editVisibleP95: p === undefined ? null : percentileOrNull(fixed.edit.visible.subarray(p.samples0, p.samples1), 95),
    };
    return { def, run: p, figures };
  });
  const on = parts.filter((p) => p.def.autosave);
  const off = parts.filter((p) => !p.def.autosave);
  const inOn = (t: number): boolean => on.some((p) => p.run !== undefined && t >= p.run.t0 && t < p.run.t1);
  const flushes = run.flushes.filter((f) => inOn(f.tPost));
  const written = flushes.filter((f) => f.ok);
  const sync = written.map((f) => f.syncMs);
  const overlapping = run.edits.filter((e) => inOn(e.tPost) && run.flushes.some((f) => e.tPost <= f.tDone && e.tReply >= f.tPost));
  const visible = (ps: typeof parts): number | null => {
    const v = ps.map((p) => p.figures.editVisibleP95);
    return v.some((x) => x === null) ? null : meanOf(v as number[]);
  };
  const visibleOn = visible(on);
  const visibleOff = visible(off);
  return {
    ...(Object.fromEntries(parts.map((p) => [p.def.name, p.figures])) as { [K in SavePartName]: SavePartFigures }),
    flushSyncP95Ms: percentileOrNull(sync, 95),
    flushSyncMaxMs: sync.length === 0 ? null : maxOf(sync),
    flushCommitP95Ms: percentileOrNull(written.map((f) => f.commitMs), 95),
    replyDuringFlushP95Ms: percentileOrNull(overlapping.map((e) => e.tReply - e.tPost), 95),
    replyDuringFlushCount: overlapping.length,
    flushMainP95Ms: percentileOrNull(flushes.map((f) => f.mainMs), 95),
    flushes: flushes.length,
    over33Added: on.reduce((a, p) => a + p.figures.over33, 0) - off.reduce((a, p) => a + p.figures.over33, 0),
    p95AddedMs: meanOf(on.map((p) => p.figures.p95)) - meanOf(off.map((p) => p.figures.p95)),
    editVisibleAddedMs: visibleOn === null || visibleOff === null ? null : visibleOn - visibleOff,
    timedOut: [...run.timedOut],
  };
}

/** The largest of `values`, null with none (JSON has no NaN). */
const maxOrNull = (values: readonly number[]): number | null => {
  const v = values.filter((x) => Number.isFinite(x));
  return v.length === 0 ? null : Math.max(...v);
};
const finiteOrNull = (v: number): number | null => (Number.isFinite(v) ? v : null);

/**
 * L12's block (SP5c spec §10.4) over its rows `idx`: each part's frames are its script window's, its logged figures
 * those started in its page-clock window; the flushes and the diff waits over L12b's and L12c's windows.
 */
function pasteFiguresOf(rec: BenchRecord, idx: readonly number[], run: BenchPasteRun, flushes: readonly BenchFlush[]): PasteFigures {
  const inWindow = (t: number, p: BenchPastePart | undefined): boolean => p !== undefined && t >= p.t0 && t < p.t1;
  const parts = BENCH_PASTE_PARTS.map((name): [PastePartName, PastePartFigures] => {
    const p = run.parts.find((x) => x.name === name);
    const rows = p === undefined ? [] : idx.filter((i) => rec.tMs[i]! >= p.tS0 * 1000 && rec.tMs[i]! < p.tS1 * 1000);
    const snapped = pick(rec.snappedMs, rows);
    const builds = run.log.ghosts.filter((g) => inWindow(g.t, p));
    const longest = builds.reduce<BenchGhostBuild | null>((a, g) => (a === null || g.buildMs > a.buildMs ? g : a), null);
    return [name, {
      p50: percentileOrNull(snapped, 50),
      p95: percentileOrNull(snapped, 95),
      p99: percentileOrNull(snapped, 99),
      max: snapped.length === 0 ? null : maxOf(snapped),
      over33: countIf(snapped, (v) => v > LONG_FRAME_MS),
      ghostBuildMs: longest === null ? null : longest.buildMs,
      ghostBuildFrames: longest === null ? null : longest.frames,
      ghostSliceMaxMs: maxOrNull(builds.map((g) => g.sliceMaxMs)),
      overlayMainMaxMs: maxOrNull(run.log.overlays.filter((o) => inWindow(o.t, p)).map((o) => o.ms)),
      targetReads: p?.targetReads ?? 0,
      drawCallsMax: rows.length === 0 ? null : maxOf(pick(rec.calls, rows)),
      toolDrawCallsMax: p?.toolDrawCallsMax ?? 0,
    }];
  });
  const bc = run.parts.filter((p) => p.name === 'L12b' || p.name === 'L12c');
  const inBc = (t: number): boolean => bc.some((p) => inWindow(t, p));
  const bcFlushes = flushes.filter((f) => inBc(f.tPost));
  const pools = (v: readonly [number, number] | null) => (v === null ? null : { block: v[0], byte: v[1] });
  const ops = run.ops.map((o): PasteOpFigures => {
    const e = o.edits;
    return {
      op: o.op,
      part: o.part,
      answer: o.answer,
      id: e === null ? null : finiteOrNull(e.id),
      pasteVisibleMs: e?.visibleMs ?? null,
      pasteFirstVisibleMs: e?.firstVisibleMs ?? null,
      replyMs: e === null ? null : finiteOrNull(e.replyMs),
      editMs: e === null ? null : finiteOrNull(e.editMs),
      relightMs: e === null ? null : finiteOrNull(e.relightMs),
      subBatchMaxMs: e === null ? null : finiteOrNull(e.subBatchMaxMs),
      limboMax: e === null ? null : finiteOrNull(e.limboMax),
      changed: e === null ? null : e.changed,
      dirtyColumns: e === null ? null : e.dirtyColumns,
      mainPostMs: e === null ? null : finiteOrNull(e.mainPostMs),
    };
  });
  return {
    ...(Object.fromEntries(parts) as { [K in PastePartName]: PastePartFigures }),
    ops,
    clipboardReadMs: maxOrNull(run.log.clipboardReads.map((r) => r.ms)),
    clipboardWriteMs: maxOrNull(run.log.clipboardWrites.map((w) => w.ms)),
    poolBytes: { before: pools(run.poolsBefore), after: pools(run.poolsAfter) },
    flushMainMaxMs: maxOrNull(bcFlushes.map((f) => f.mainMs)),
    flushSyncMaxMs: maxOrNull(bcFlushes.filter((f) => f.ok).map((f) => f.syncMs)),
    diffWaitMaxMs: maxOrNull(run.log.diffs.filter((d) => inBc(d.t)).map((d) => d.ms)),
    timedOut: [...run.timedOut],
    stoppedBy: run.stoppedBy,
  };
}

/** `structuralKind`'s code of a region buffer's growth (`'grow'`). */
const GROW_CODE = STRUCTURAL_KINDS.indexOf('grow');

/** A stretch of L13's walk (SP6a spec §10.6; SP6b spec §8.5, §12.6) over its rows `rows`, in order. */
function caveWalkOf(rec: BenchRecord, rows: readonly number[]): CaveWalkFigures {
  const snapped = pick(rec.snappedMs, rows);
  const cull = pick(rec.cullMs, rows);
  const culled = pick(rec.culled, rows);
  const triangles = pick(rec.triangles, rows);
  const gpu = finite(pick(rec.gpuMs, rows));
  let cullSum = 0;
  for (let k = 0; k < cull.length; k++) cullSum += cull[k]!;
  // The walks completed: the rows whose culler's last completed walk moved on from the row before.
  let walks = 0;
  for (let k = 1; k < rows.length; k++) if (rec.walks[rows[k]!]! !== rec.walks[rows[k - 1]!]!) walks++;
  const spanS = rows.length < 2 ? 0 : (rec.tMs[rows[rows.length - 1]!]! - rec.tMs[rows[0]!]!) / 1000;
  const p50Max = (v: Float64Array): { readonly p50: number; readonly max: number } | null =>
    v.length === 0 ? null : { p50: percentile(v, 50), max: maxOf(v) };
  return {
    p50: percentileOrNull(snapped, 50),
    p95: percentileOrNull(snapped, 95),
    p99: percentileOrNull(snapped, 99),
    max: snapped.length === 0 ? null : maxOf(snapped),
    over33: countIf(snapped, (v) => v > LONG_FRAME_MS),
    mainP95: percentileOrNull(pick(rec.mainMs, rows), 95),
    cullMainMeanMs: cull.length === 0 ? null : cullSum / cull.length,
    cullMainMaxMs: cull.length === 0 ? null : maxOf(cull),
    culledSections: p50Max(culled),
    triangles: p50Max(triangles),
    gpuMs: gpu.length === 0 ? null : { p50: percentile(gpu, 50), p95: percentile(gpu, 95) },
    walksPerS: spanS > 0 ? walks / spanS : null,
  };
}

/**
 * L13's block (SP6a spec §10.6) over its rows `idx`: the walk's frames are its script window's, the culling-off
 * segment's its own window's (SP6b spec §12.6).
 */
function caveFiguresOf(rec: BenchRecord, idx: readonly number[], run: BenchCaveRun): CaveFigures {
  const within = (w: { readonly tS0: number; readonly tS1: number } | null): number[] =>
    w === null ? [] : idx.filter((i) => rec.tMs[i]! >= w.tS0 * 1000 && rec.tMs[i]! < w.tS1 * 1000);
  return {
    routeBlocks: run.routeBlocks,
    routeKinds: { ...run.routeKinds },
    ...caveWalkOf(rec, within(run.walk)),
    growthEvents: countIf(pick(rec.structuralKind, idx), (v) => v === GROW_CODE),
    cullOff: caveWalkOf(rec, within(run.cullOff)),
    find: { reason: run.find.reason, ms: run.find.ms, hit: run.find.hit === null ? null : { ...run.find.hit } },
    timedOut: [...run.timedOut],
    stoppedBy: run.stoppedBy,
  };
}

/**
 * An L14 segment's figures (SP6a spec §10.6) over L14's rows `idx`, the snapped frame figures without the map open's
 * rows `opening` (ruling R27), and every figure of its frames with the X-ray on without those in the window `skip` (RD
 * 12's without the biome segment's, SP6b spec §12.6); every figure null without the segment.
 */
function xraySegmentOf(
  rec: BenchRecord, idx: readonly number[], seg: BenchXraySegment | null, opening: readonly number[],
  skip: { readonly tS0: number; readonly tS1: number } | null = null,
): XraySegmentFigures {
  const inside = (i: number, w: { readonly tS0: number; readonly tS1: number }): boolean => rec.tMs[i]! >= w.tS0 * 1000 && rec.tMs[i]! < w.tS1 * 1000;
  const within = (w: { readonly tS0: number; readonly tS1: number } | null): number[] => (w === null ? [] : idx.filter((i) => inside(i, w)));
  const on = seg === null ? [] : within(seg.on).filter((i) => skip === null || !inside(i, skip));
  const off = seg === null ? [] : within(seg.off);
  const snapped = pick(rec.snappedMs, on.filter((i) => !opening.includes(i)));
  const gpuOf = (rows: readonly number[]): { readonly p50: number; readonly p95: number } | null => {
    const g = finite(pick(rec.gpuMs, rows));
    return g.length === 0 ? null : { p50: percentile(g, 50), p95: percentile(g, 95) };
  };
  // −∞ until a row is read (reported as null).
  let peakMB = Number.NEGATIVE_INFINITY;
  for (const i of on) peakMB = Math.max(peakMB, rec.geometryMB[i]! + rec.texturesMB[i]! + rec.drawingBufferMB[i]!);
  // Each toggle's own row (the first at or after it) and the two after it, among L14's rows.
  let toggleMax = Number.NEGATIVE_INFINITY;
  for (const t of seg?.toggles ?? []) {
    const k = idx.findIndex((i) => rec.tMs[i]! >= t * 1000);
    if (k < 0) continue;
    for (let j = k; j < Math.min(k + BENCH_TOGGLE_FRAMES, idx.length); j++) toggleMax = Math.max(toggleMax, rec.snappedMs[idx[j]!]!);
  }
  return {
    rd: seg?.rd ?? null,
    p50: percentileOrNull(snapped, 50),
    p95: percentileOrNull(snapped, 95),
    p99: percentileOrNull(snapped, 99),
    max: snapped.length === 0 ? null : maxOf(snapped),
    over33: countIf(snapped, (v) => v > LONG_FRAME_MS),
    mainP95: percentileOrNull(pick(rec.mainMs, on), 95),
    gpuMs: { on: gpuOf(on), off: gpuOf(off) },
    gpuMB: finiteOrNull(peakMB),
    drawCallsMax: on.length === 0 ? null : maxOf(pick(rec.calls, on)),
    xrayDrawCallsMax: seg?.drawCallsMax ?? null,
    toggleMaxMs: finiteOrNull(toggleMax),
    xrayVertexBytes: seg?.vertexBytesMax ?? null,
    radius: seg?.radius ?? null,
    growthEvents: countIf(pick(rec.structuralKind, [...on, ...off]), (v) => v === GROW_CODE),
  };
}

/** L14's block (SP6a spec §10.6) over its rows `idx`. */
function xrayFiguresOf(rec: BenchRecord, idx: readonly number[], run: BenchXrayRun): XrayFigures {
  // The map open's rows (`BENCH_MAP_OPEN_FRAMES`): its own, the first at or after its time, and the next, among L14's.
  const open = run.mapOpenS;
  const k = open === null ? -1 : idx.findIndex((i) => rec.tMs[i]! >= open * 1000);
  const opening = k < 0 ? [] : idx.slice(k, k + BENCH_MAP_OPEN_FRAMES);
  // Every row with the X-ray on, in any segment's window (each row once), for the most sections culled.
  const segments = [run.rd12, run.biome, run.rd16];
  const onRows = idx.filter((i) => segments.some((g) => g !== null && rec.tMs[i]! >= g.on.tS0 * 1000 && rec.tMs[i]! < g.on.tS1 * 1000));
  return {
    // The biome segment's window leaves RD 12's figures (SP6b spec §12.6).
    rd12: xraySegmentOf(rec, idx, run.rd12, opening, run.biome?.on ?? null),
    biome: xraySegmentOf(rec, idx, run.biome, opening),
    rd16: xraySegmentOf(rec, idx, run.rd16, opening),
    xrayApplyRefillMs: run.applyRefillMs,
    xrayMapOpenMaxMs: opening.length === 0 ? null : maxOf(pick(rec.snappedMs, opening)),
    xrayCulledSections: onRows.length === 0 ? null : maxOf(pick(rec.culled, onRows)),
    edit: { ...run.edit },
    timedOut: [...run.timedOut],
  };
}

/** One LW part's figures (SP7a spec §13.6) over its rows `rows`. */
function waterPartOf(rec: BenchRecord, rows: readonly number[]): WaterPartFigures {
  const snapped = pick(rec.snappedMs, rows);
  const gpu = finite(pick(rec.gpuMs, rows));
  return {
    p50: percentileOrNull(snapped, 50),
    p95: percentileOrNull(snapped, 95),
    p99: percentileOrNull(snapped, 99),
    max: snapped.length === 0 ? null : maxOf(snapped),
    over33: countIf(snapped, (v) => v > LONG_FRAME_MS),
    mainP95: percentileOrNull(pick(rec.mainMs, rows), 95),
    gpuMs: gpu.length === 0 ? null : { p50: percentile(gpu, 50), p95: percentile(gpu, 95) },
  };
}

/** LW's block (SP7a spec §13.6) over its rows `idx`: each part's frames its own window's. */
function waterFiguresOf(rec: BenchRecord, idx: readonly number[], run: BenchWaterRun): WaterFigures {
  const within = (w: { readonly tS0: number; readonly tS1: number } | null): number[] =>
    w === null ? [] : idx.filter((i) => rec.tMs[i]! >= w.tS0 * 1000 && rec.tMs[i]! < w.tS1 * 1000);
  const rows = [within(run.fast), within(run.fancy), within(run.under)] as const;
  const [fast, fancy, under] = rows.map((r) => waterPartOf(rec, r)) as [WaterPartFigures, WaterPartFigures, WaterPartFigures];
  // Each tier write's own row (the first at or after it) and the two after it, among LW's rows.
  let toggleMax = Number.NEGATIVE_INFINITY;
  for (const t of run.toggles) {
    const k = idx.findIndex((i) => rec.tMs[i]! >= t * 1000);
    if (k < 0) continue;
    for (let j = k; j < Math.min(k + BENCH_TOGGLE_FRAMES, idx.length); j++) toggleMax = Math.max(toggleMax, rec.snappedMs[idx[j]!]!);
  }
  const parts = [...rows[0], ...rows[1], ...rows[2]];
  // −∞ until a row is read (reported as null).
  let peakMB = Number.NEGATIVE_INFINITY;
  let calls = 0;
  for (const i of parts) {
    peakMB = Math.max(peakMB, rec.geometryMB[i]! + rec.texturesMB[i]! + rec.drawingBufferMB[i]!);
    calls += rec.calls[i]!;
  }
  return {
    pose: BENCH_WATER_POSE,
    arriveMs: run.arriveMs,
    fast,
    fancy,
    under,
    waterFancyGpuMs: fast.gpuMs === null || fancy.gpuMs === null ? null : fancy.gpuMs.p50 - fast.gpuMs.p50,
    waterFancyP95: fancy.p95,
    waterTierToggleMaxMs: finiteOrNull(toggleMax),
    underwaterP95: under.p95,
    gpuMB: finiteOrNull(peakMB),
    drawCalls: parts.length === 0 ? null : { max: maxOf(pick(rec.calls, parts)), mean: calls / parts.length },
    fluidSlotsPerColumn: run.fluidSlots,
    timedOut: [...run.timedOut],
    teleportError: run.teleportError,
  };
}

const KIB = 1024;

/** LR's block (SP7b spec §13.4) over its rows `idx`: G1's parts over the hover's and the flight's frames. */
function revealFiguresOf(rec: BenchRecord, idx: readonly number[], run: BenchRevealRun): RevealFigures {
  const within = (w: { readonly tS0: number; readonly tS1: number } | null): number[] =>
    w === null ? [] : idx.filter((i) => rec.tMs[i]! >= w.tS0 * 1000 && rec.tMs[i]! < w.tS1 * 1000);
  const rows = [...within(run.hover), ...within(run.fly)];
  const snapped = pick(rec.snappedMs, rows);
  const step = new Float64Array(rows.length);
  // −∞ until a row is read (reported as null).
  let peakMB = Number.NEGATIVE_INFINITY;
  let writes = 0;
  let writesMax = Number.NEGATIVE_INFINITY;
  let bytesMax = Number.NEGATIVE_INFINITY;
  for (let k = 0; k < rows.length; k++) {
    const i = rows[k]!;
    step[k] = rec.revealMs[i]! + rec.playerMs[i]!;
    peakMB = Math.max(peakMB, rec.geometryMB[i]! + rec.texturesMB[i]! + rec.drawingBufferMB[i]!);
    writes += rec.revealWrites[i]!;
    writesMax = Math.max(writesMax, rec.revealWrites[i]!);
    bytesMax = Math.max(bytesMax, rec.revealBytes[i]!);
  }
  let remeshes = 0;
  let storeMax = Number.NEGATIVE_INFINITY;
  for (const i of idx) {
    remeshes += rec.revealRemeshes[i]!;
    storeMax = Math.max(storeMax, rec.revealStore[i]!);
  }
  return {
    pose: BENCH_REVEAL_POSE,
    heading: BENCH_REVEAL.heading,
    simDistance: run.simDistance,
    refillMs: run.refillMs,
    revealP95: percentileOrNull(snapped, 95),
    revealOver33: countIf(snapped, (v) => v > LONG_FRAME_MS),
    revealMainP95: percentileOrNull(pick(rec.mainMs, rows), 95),
    revealGpuMB: finiteOrNull(peakMB),
    revealStepMainP95: percentileOrNull(step, 95),
    revealWritesPerFrame: rows.length === 0 ? null : { max: writesMax, mean: writes / rows.length },
    revealUploadKB: rows.length === 0 ? null : bytesMax / KIB,
    revealRemeshes: remeshes,
    revealMainKB: idx.length === 0 ? null : storeMax / KIB,
    timedOut: [...run.timedOut],
    teleportError: run.teleportError,
  };
}

/** The sim's remesh rate (SP7c spec §12.3): the most of `issues`' (cx, cz, ms) triples of one column in any 1 s window. */
function remeshHzMax(issues: Float64Array): number {
  const byColumn = new Map<number, number[]>();
  for (let k = 0; k + 2 < issues.length; k += 3) {
    const key = colKey(issues[k]!, issues[k + 1]!);
    const times = byColumn.get(key);
    if (times === undefined) byColumn.set(key, [issues[k + 2]!]);
    else times.push(issues[k + 2]!);
  }
  let most = 0;
  for (const times of byColumn.values()) {
    times.sort((a, b) => a - b);
    // The window [times[i], times[i] + 1000): its first issue is one of the column's.
    for (let i = 0, j = 0; i < times.length; i++) {
      while (j < times.length && times[j]! < times[i]! + 1000) j++;
      most = Math.max(most, j - i);
    }
  }
  return most;
}

/**
 * The (ms, held) pairs of a busy-tick log's (ms, held, t) triples that ran at or after `fromMs` on the page's clock
 * (rulings R62: a `ticked` can carry busy ticks from long before the flood).
 */
const busySince = (log: Float64Array, fromMs: number): Float64Array => {
  let n = 0;
  for (let k = 0; k + 2 < log.length; k += 3) if (log[k + 2]! >= fromMs) n++;
  const out = new Float64Array(2 * n);
  for (let k = 0, o = 0; k + 2 < log.length; k += 3) {
    if (log[k + 2]! >= fromMs) {
      out[o++] = log[k]!;
      out[o++] = log[k + 1]!;
    }
  }
  return out;
};

/** The durations, and the held flags, of a busy-tick log's (ms, held) pairs. */
const busyMsOf = (busy: Float64Array): Float64Array => busy.filter((_, k) => k % 2 === 0);
const heldOf = (busy: Float64Array): Float64Array => busy.filter((_, k) => k % 2 === 1);

/** L15's block (SP7c spec §12.3) over its rows `idx`: G1's frame parts over the flood's frames, the refill's left out. */
function floodFiguresOf(rec: BenchRecord, idx: readonly number[], fixed: BenchFixed, run: BenchFloodRun): FloodFigures {
  const w = run.flood;
  const rows = w === null ? [] : idx.filter((i) => rec.tMs[i]! >= w.tS0 * 1000 && rec.tMs[i]! < w.tS1 * 1000);
  const snapped = pick(rec.snappedMs, rows);
  const s = run.samples;
  return {
    pose: BENCH_FLOOD_POSE,
    refillMs: run.refillMs,
    floodP95: percentileOrNull(snapped, 95),
    floodOver33: countIf(snapped, (v) => v > LONG_FRAME_MS),
    floodMainP95: percentileOrNull(pick(rec.mainMs, rows), 95),
    floodTickP95: percentileOrNull(busyMsOf(run.busy), 95),
    floodTickWindowP95Max: run.tickWindowP95Max,
    floodBusyTicks: run.busy.length / 2,
    floodHeldTicks: countIf(heldOf(run.busy), (v) => v === 1),
    floodRemeshHzMax: w === null ? null : remeshHzMax(run.issues),
    simDropped: run.simDropped,
    floodEditVisibleP95: s === null ? null : percentileOrNull(fixed.edit.visible.subarray(s.from, s.to), 95),
    deferredMax: run.deferredMax,
    posts: run.posts,
    rimRefused: run.rimRefused,
    clicksRefused: run.clicksRefused,
    timedOut: [...run.timedOut],
    teleportError: run.teleportError,
  };
}

/**
 * The bench's JSON from its record and the fixed figures (spec §8.3): `stream` over L1-L6 (the streaming legs; L0's
 * hover only settles the first frames), the same frame figures per leg, L5's refill and L6's frames, `live` over L7-L9
 * (SP4c spec §8.4), `edit` over L10 with the driver's `editRun` (SP5a spec §6.2), `persist` over L11 with the driver's
 * `saveRun` (SP5b spec §6.2), `paste` over L12 with the driver's `pasteRun` and `saveRun`'s flushes (SP5c spec §10.4),
 * `caves` over L13 with the driver's `caveRun` and `xray` over L14 with its `xrayRun` (SP6a spec §10.6), `water` over LW
 * with its `waterRun` (SP7a spec §13.6; its frames are its own leg's, never the stream's), `reveal` over LR with its
 * `revealRun` (SP7b spec §13.4; its frames its own leg's, as LW's), `flood` over L15 with its `floodRun` and the edit
 * latency's samples (SP7c spec §12.3; its frames its own leg's), `stream.sound` and `edit.sound` from the driver's
 * `soundRun` (SP8c1 spec §9), every long frame and every structural frame. `gpuMB` is the largest per-frame sum of the breakdown, which is reported at that
 * frame. The live legs' MESH set is the RD they ran at: 12, or the reservation's
 * cap below it. It throws on a full record (`n` at `capacity`), whose last frames were dropped (final review GOV-7).
 */
export function summarizeBench(
  rec: BenchRecord,
  fixed: BenchFixed,
  teleportError: string | null = null,
  editRun: BenchEditRun = NO_EDIT_RUN,
  saveRun: BenchSaveRun = NO_SAVE_RUN,
  pasteRun: BenchPasteRun = NO_PASTE_RUN,
  caveRun: BenchCaveRun = NO_CAVE_RUN,
  xrayRun: BenchXrayRun = NO_XRAY_RUN,
  waterRun: BenchWaterRun = NO_WATER_RUN,
  revealRun: BenchRevealRun = NO_REVEAL_RUN,
  floodRun: BenchFloodRun = NO_FLOOD_RUN,
  soundRun: BenchSoundRun | null = null,
): BenchResult {
  // A full record dropped the frames after it, so the last legs' figures (L11's parts) would read a cut part (final
  // review GOV-7): an error, not a JSON.
  if (rec.n >= rec.capacity) {
    throw new Error(`the bench's frame record is full (${rec.capacity} frames): the frames after it were not recorded`);
  }
  const all: number[] = [];
  const byLeg: number[][] = ALL_LEGS.map(() => []);
  for (let i = 0; i < rec.n; i++) {
    all.push(i);
    byLeg[rec.leg[i]!]?.push(i);
  }
  const streamRows = all.filter((i) => rec.leg[i]! >= 1 && rec.leg[i]! < FIRST_LIVE);
  const stream: StreamFigures = { ...streamFiguresOf(rec, streamRows, fixed), ...soundPart(rec, streamRows, soundRun?.stream) };

  const fullOf = discSize(fixed.rdClampedTo ?? BENCH_RD);
  const times = BENCH_LIVE_LEGS.map((_, k) => legTimes(rec, byLeg[FIRST_LIVE + k]!, fullOf));
  const [apply, undo, teleport] = times as [LegTimes, LegTimes, LegTimes];
  // A leg that ran and never filled its MESH set ended at its cap.
  const timedOut = BENCH_LIVE_LEGS.filter((_, k) => byLeg[FIRST_LIVE + k]!.length > 0 && times[k]!.full === null).map((l) => l.name);
  const live: LiveFigures = {
    ...streamFiguresOf(rec, all.filter((i) => rec.leg[i]! >= FIRST_LIVE && rec.leg[i]! < EDIT_LEG), fixed),
    applyFirstSwapMs: apply.first,
    applyNearMs: apply.near,
    applyFullMs: apply.full,
    undoFirstSwapMs: undo.first,
    undoNearMs: undo.near,
    undoFullMs: undo.full,
    teleportFirstRevealMs: teleport.first,
    teleportRefillMs: teleport.full,
    width: fixed.canvas.width,
    height: fixed.canvas.height,
    timedOut,
    teleportError,
  };

  const legs = Object.fromEntries(ALL_LEGS.map((l, k) => [l.name, figuresOf(rec, byLeg[k]!)])) as BenchResult['legs'];
  const longFrames: Array<BenchResult['longFrames'][number]> = [];
  const structuralFrames: Array<BenchResult['structuralFrames'][number]> = [];
  for (const i of all) {
    const leg = legName(rec.leg[i]!);
    if (rec.snappedMs[i]! > LONG_FRAME_MS) {
      longFrames.push({ frame: i, leg, rawMs: rec.rawMs[i]!, snappedMs: rec.snappedMs[i]!, mainMs: rec.mainMs[i]!, prevMainMs: i > 0 ? rec.mainMs[i - 1]! : null });
    }
    const kind = STRUCTURAL_KINDS[rec.structuralKind[i]!];
    if (kind !== null && kind !== undefined) {
      const ms = rec.gpuMs[i]!;
      const snappedMs = rec.snappedMs[i]!;
      const nextSnappedMs = i + 1 < rec.n ? rec.snappedMs[i + 1]! : null;
      structuralFrames.push({
        frame: i, leg, kind, renderer: fixed.sectionRenderer, MB: rec.structuralMB[i]!, mainMs: rec.mainMs[i]!,
        gpuMs: Number.isFinite(ms) ? ms : null, snappedMs, nextSnappedMs,
        stutterMs: nextSnappedMs === null ? snappedMs : Math.max(snappedMs, nextSnappedMs),
      });
    }
  }
  return {
    route: 'bench=medium',
    // The whole script's; a unit page's driver sets its unit (SP7d spec §6.2) and its barrier's reading (SP7f spec §10).
    unit: null,
    quiet: null,
    seed: fixed.seed,
    profile: fixed.profile,
    rd: fixed.rd,
    rdClampedTo: fixed.rdClampedTo,
    workers: fixed.workers,
    sectionRenderer: fixed.sectionRenderer,
    userAgent: fixed.userAgent,
    renderer: fixed.renderer,
    vendor: fixed.vendor,
    multiDraw: fixed.multiDraw,
    timerQuery: fixed.timerQuery,
    screen: { width: fixed.screen.width, height: fixed.screen.height },
    dpr: fixed.dpr,
    pixelRatio: fixed.pixelRatio,
    displayIntervalMs: fixed.displayIntervalMs,
    load: {
      revealMs: fixed.load.revealMs,
      stageMs: { ...fixed.load.stageMs },
      longTasks: fixed.load.longTasks,
      first120RenderedMaxMs: fixed.load.first120RenderedMaxMs,
      paintMs: fixed.load.paintMs,
      tileAnisotropy: fixed.load.tileAnisotropy,
    },
    stream,
    legs,
    L5: { refillMs: fixed.refillMs },
    L6: { frames: legs.L6.frames },
    live,
    edit: { ...editFiguresOf(rec, byLeg[EDIT_LEG]!, fixed, editRun, saveRun.samplesFrom), ...soundPart(rec, byLeg[EDIT_LEG]!, soundRun?.edit) },
    persist: persistFiguresOf(rec, byLeg[SAVE_LEG]!, fixed, saveRun),
    paste: pasteFiguresOf(rec, byLeg[PASTE_LEG]!, pasteRun, saveRun.flushes),
    caves: caveFiguresOf(rec, byLeg[CAVES_LEG]!, caveRun),
    xray: xrayFiguresOf(rec, byLeg[XRAY_LEG]!, xrayRun),
    water: waterFiguresOf(rec, byLeg[WATER_LEG]!, waterRun),
    reveal: revealFiguresOf(rec, byLeg[REVEAL_LEG]!, revealRun),
    flood: floodFiguresOf(rec, byLeg[FLOOD_LEG]!, fixed, floodRun),
    longFrames,
    structuralFrames,
  };
}

// ---------------------------------------------------------------- the driver

/** SP5a's review scenes (SP5a spec §6.5), built after L10 at its hover point. */
export const REVIEW_SHOTS = ['build-day', 'build-night', 'walk-water', 'glass-water'] as const;
export type ReviewShot = (typeof REVIEW_SHOTS)[number];

/**
 * The review shots (spec §8.7; plan; SP4c spec §8.7's four live ones; SP5a spec §6.5's four scenes), taken by
 * `measureChrome.ts --route bench --shot <name> --renderer <renderer>`.
 */
export const BENCH_SHOTS = [
  'fly96', 'fly384', 'rd12', 'rd8', 'rd12back', 'first', 'apply-before', 'apply-mid', 'apply-after', 'teleport', ...REVIEW_SHOTS,
] as const;
export type BenchShot = (typeof BENCH_SHOTS)[number];

/** The shots that freeze at a fixed script time. */
type TimedShot = Exclude<BenchShot, 'rd12back' | 'apply-mid' | 'apply-after' | 'teleport' | ReviewShot>;

const isReviewShot = (shot: BenchShot | null): shot is ReviewShot => shot !== null && (REVIEW_SHOTS as readonly string[]).includes(shot);

/**
 * The fixed shots' script times, s (plan): mid-L3 at 96 blocks/s; half a second into L4 at 384, while revealed terrain
 * is still ahead of the camera (by L4 + 1 s generation trails it and every revealed column lies behind, so the frame is
 * sky; rulings R12); half a second before L6's lowering (RD 12), a second after it (RD 8); `first` at the start, before
 * any pose is set (the first view after the reveal); `apply-before` half a second before L7 (SP4c spec §8.7), which
 * starts at the first frame at or after 95 s, the world still the first one.
 */
const SHOT_AT: Readonly<Record<TimedShot, number>> = {
  fly96: LEG_STARTS[3]! + 15,
  fly384: LEG_STARTS[4]! + 0.5,
  rd12: LEG_STARTS[6]! - 0.5,
  rd8: LEG_STARTS[6]! + 1,
  first: 0,
  'apply-before': BENCH_SECONDS - 0.5,
};
/** rd12back: the first frame after the RD is raised back (L6 + 5 s) at which the fog's RD is 12 again, else L6's end. */
const RD12BACK_FROM = LEG_STARTS[6]! + 5;
/** apply-mid: this long after L7's actual start (SP4c spec §8.7). */
const APPLY_MID_AFTER_S = 1;
/** teleport: this long after L9's arrival (SP4c spec §8.7). */
const TELEPORT_SHOT_AFTER_S = 0.3;
/** The frames rendered at the frozen pose before the shot is ready. */
const SHOT_FRAMES = 3;
/**
 * The review shots' camera (rulings R9; spec §8.7): at the frozen moment the camera drops to this many blocks above the
 * ground under it and looks down at this pitch, so the ground the view centre meets (about 88 blocks ahead) lies inside
 * RD 8's fog while the sky stays in the frame; the route's y 150 and pitch −15 show only sky and fog at RD 8.
 */
export const BENCH_SHOT_ABOVE = 32;
export const BENCH_SHOT_PITCH = -20;

// ---------------------------------------------------------------- the review scenes (SP5a spec §6.5)

/**
 * A review scene's voxel: its offset from the scene's anchor (L10's hover point: the camera's block column, at its
 * surface's first free y, `heightAt`) and its value (`state << 8 | fluid`). x grows east, z south; dy 0 is the first
 * layer above the ground.
 */
export type SceneVoxel = readonly [dx: number, dy: number, dz: number, value: number];

/** A voxel value of a state key (no fluid). */
const valueOf = (key: string): number => (REGISTRY.parseStateKey(key) << 8) >>> 0;
const blockValue = (state: number): number => (state << 8) >>> 0;

/**
 * The site (plan): the box cleared to air first, above the ground (dy 0 … 10), so the scene and the poses' eyes are
 * not buried in a hillside; the pool and the house are written over it.
 */
export const REVIEW_SITE = { dx0: -12, dx1: 10, dy0: 0, dy1: 10, dz0: -6, dz1: 11 } as const;

/**
 * The house (plan): 7 × 5 × 7 at dx 2 … 8, dy 0 … 4, dz −3 … 3. Its bottom layer a cobblestone base around a brick
 * floor; oak logs upright at the corners (axis y, dy 1 … 3), and at dy 4 the roof's edge beams along its north and
 * south edges (axis x) and its east and west edges (axis z), each running into one corner (a pinwheel: the south-west
 * and north-east corners axis x, the south-east and north-west axis z), so the build pose, from the south-west, sees an
 * axis-x beam's end face on the west wall's top and an axis-z beam's on the south wall's; oak-plank walls with a stripe
 * of red and white wool at dy 2, a glass window in the south wall (dx 4 … 6) and in the west wall facing the pool
 * (dz −1 … 1); a plank roof; a ladder up the north wall inside; wall torches inside on the east wall and outside on the
 * south and west walls. Outside: a ladder up the south wall at its east corner (dx 8, dy 0 … 2) and an upright log
 * stump beside it (dx 9, dz 4), whose top is the axis-y end face the build pose sees (the posts' tops are under the
 * beams), both on a cobblestone footing at dy −1 (rulings R55): the site clears only dy ≥ 0, so where the terrain is
 * lower than the anchor the sky would show under them.
 */
export const REVIEW_HOUSE: readonly SceneVoxel[] = (() => {
  const planks = blockValue(OAK_PLANKS);
  const glass = blockValue(GLASS);
  const stripe = [blockValue(RED_WOOL), blockValue(WHITE_WOOL)];
  const out: SceneVoxel[] = [];
  for (let dy = 0; dy <= 4; dy++) {
    for (let dz = -3; dz <= 3; dz++) {
      for (let dx = 2; dx <= 8; dx++) {
        const edgeX = dx === 2 || dx === 8;
        const edgeZ = dz === -3 || dz === 3;
        let v: number;
        if (dy === 0) v = edgeX || edgeZ ? blockValue(COBBLESTONE) : blockValue(BRICKS);
        else if (dy === 4) {
          const alongX = edgeX && edgeZ ? (dx === 2) === (dz === 3) : edgeZ;
          v = alongX ? valueOf('oak_log[axis=x]') : edgeX ? valueOf('oak_log[axis=z]') : planks;
        } else if (edgeX && edgeZ) v = valueOf('oak_log[axis=y]');
        else if (!edgeX && !edgeZ) {
          // Inside: the ladder against the north wall, a torch on the east wall, air.
          if (dx === 5 && dz === -2) v = valueOf('ladder[facing=south]');
          else if (dx === 7 && dz === 0 && dy === 2) v = valueOf('wall_torch[facing=west]');
          else v = 0;
        } else if (dy === 2 && ((dz === 3 && dx >= 4 && dx <= 6) || (dx === 2 && dz >= -1 && dz <= 1))) v = glass;
        else if (dy === 2) v = stripe[(dx + dz) & 1]!;
        else v = planks;
        out.push([dx, dy, dz, v]);
      }
    }
  }
  // The outside torches, each against its wall.
  out.push([3, 3, 4, valueOf('wall_torch[facing=south]')], [7, 3, 4, valueOf('wall_torch[facing=south]')]);
  out.push([1, 3, -2, valueOf('wall_torch[facing=west]')], [1, 3, 2, valueOf('wall_torch[facing=west]')]);
  // The outside ladder up the south wall's east corner, and the log stump beside it.
  for (let dy = 0; dy <= 2; dy++) out.push([8, dy, 4, valueOf('ladder[facing=south]')]);
  out.push([9, 0, 4, valueOf('oak_log[axis=y]')]);
  // Their footing (rulings R55).
  out.push([8, -1, 4, blockValue(COBBLESTONE)], [9, -1, 4, blockValue(COBBLESTONE)]);
  return out;
})();

/**
 * The pool and the lava (plan): a 9 × 9 × 4 pit west of the house (dx −10 … −2, dy −4 … −1, dz −4 … 4) of bucket water
 * (small and full; endless water here has no source and runs dry); its south side a glass wall (dz 5) with a trench of
 * air dug beyond it (dz 6 … 9), so the glass shows against the water from the trench's side (the aquarium); an ice block
 * in the east rim (dx −1, dy −1, dz 0); and a 3 × 3 pool of bucket lava in the ground south of the house (dx 4 … 6,
 * dy −1, dz 6 … 8), which lights it at night. Each has its own cobblestone shell (rulings R58), a floor and the walls
 * that are neither glass nor ice, since the ground at L10's hover point is a thin crust over a cave and holds nothing.
 * The shell comes before the fluids, so they are closed in when they arrive and the sim leaves them as they are.
 */
export const REVIEW_POOL: readonly SceneVoxel[] = (() => {
  const out: SceneVoxel[] = [];
  const shell = blockValue(COBBLESTONE);
  for (let dx = -10; dx <= -2; dx++) for (let dz = -4; dz <= 5; dz++) out.push([dx, -5, dz, shell]);
  for (let dy = -4; dy <= -1; dy++) {
    for (let dz = -4; dz <= 4; dz++) out.push([-11, dy, dz, shell], [-1, dy, dz, dy === -1 && dz === 0 ? blockValue(ICE) : shell]);
    for (let dx = -10; dx <= -2; dx++) {
      out.push([dx, dy, -5, shell], [dx, dy, 5, blockValue(GLASS)]);
      for (let dz = 6; dz <= 9; dz++) out.push([dx, dy, dz, 0]);
    }
  }
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 3; j++) out.push([4 + i, -2, 6 + j, shell]);
    out.push([4 + i, -1, 5, shell], [4 + i, -1, 9, shell], [3, -1, 6 + i, shell], [7, -1, 6 + i, shell]);
  }
  for (let dy = -4; dy <= -1; dy++) for (let dx = -10; dx <= -2; dx++) for (let dz = -4; dz <= 4; dz++) out.push([dx, dy, dz, BUCKET_WATER]);
  for (let dz = 6; dz <= 8; dz++) for (let dx = 4; dx <= 6; dx++) out.push([dx, -1, dz, BUCKET_LAVA]);
  return out;
})();

/** The house's centre, which the build shots look at. */
const HOUSE_CENTRE = [5.5, 2.5, 0.5] as const;
/** The build shots' view of the house: from the south-west, facing north-east, 12 blocks from its centre. */
const BUILD_YAW = 45;
const BUILD_PITCH = -20;
const BUILD_DISTANCE = 12;

/** The build shots' pose, relative to the anchor: `BUILD_DISTANCE` back from the house's centre along the look. */
const buildPose = (): BenchPose => {
  const [lx, ly, lz] = lookVector(BUILD_YAW, BUILD_PITCH);
  return {
    x: HOUSE_CENTRE[0] - BUILD_DISTANCE * lx, y: HOUSE_CENTRE[1] - BUILD_DISTANCE * ly, z: HOUSE_CENTRE[2] - BUILD_DISTANCE * lz,
    yaw: BUILD_YAW, pitch: BUILD_PITCH,
  };
};

/**
 * Each review scene's clock (hours, fixed and paused), mode and camera pose relative to the anchor (plan):
 * `build-day` the house from 12 blocks at noon; `build-night` the same at midnight, lit by its torches and the lava;
 * `walk-water` walking, the eye 0.25 above the pool's water at its west end, looking east across it to the house;
 * `glass-water` beyond the trench, looking down at the glass wall against the water, the ice in the rim beside it.
 */
export const REVIEW_SCENES: Readonly<Record<ReviewShot, { readonly hours: number; readonly walk: boolean; readonly pose: Readonly<BenchPose> }>> = {
  'build-day': { hours: 12, walk: false, pose: buildPose() },
  'build-night': { hours: 0, walk: false, pose: buildPose() },
  'walk-water': { hours: 12, walk: true, pose: { x: -8.5, y: 0.25, z: 0.5, yaw: 90, pitch: -8 } },
  'glass-water': { hours: 12, walk: false, pose: { x: -5.5, y: 1.5, z: 10.5, yaw: 0, pitch: -35 } },
};

/** The scene's edits per batch (plan): small batches, so each reply drains the sim's retired slots before the next. */
export const REVIEW_SCENE_BATCH = 64;
/** How long the posed scene renders before its three frozen frames (plan): its remesh and reveals land well within it. */
export const REVIEW_SETTLE_S = 2;

/**
 * The scene's edits at anchor (ax, ay, az) (plan): the site cleared, then the pool, then the house (a later voxel
 * replaces an earlier one), each a `set` whose `expect` is the voxel's value now (`read`), voxels already at their value
 * and voxels outside the world's height left out. An open voxel that a pool's fluid takes is filled with stone first,
 * before the rest: the sim ticks between the batches, and a fluid beside a pit's voxel still open would run into it.
 */
export function reviewSceneEdits(ax: number, ay: number, az: number, read: (x: number, y: number, z: number) => number): Edit[] {
  const want = new Map<string, SceneVoxel>();
  const put = (b: SceneVoxel): void => { want.set(`${b[0]},${b[1]},${b[2]}`, b); };
  const s = REVIEW_SITE;
  for (let dy = s.dy0; dy <= s.dy1; dy++) for (let dz = s.dz0; dz <= s.dz1; dz++) for (let dx = s.dx0; dx <= s.dx1; dx++) put([dx, dy, dz, 0]);
  for (const b of REVIEW_POOL) put(b);
  for (const b of REVIEW_HOUSE) put(b);
  const plugs: Edit[] = [];
  const edits: Edit[] = [];
  for (const [dx, dy, dz, value] of want.values()) {
    const x = ax + dx;
    const y = ay + dy;
    const z = az + dz;
    if (y < MIN_Y || y > MAX_Y) continue;
    let expect = read(x, y, z);
    if (expect === value) continue;
    if (hasFluid(value & 255) && isPassable(expect >>> 8)) {
      plugs.push({ x, y, z, op: 'set', value: STONE_VALUE, expect });
      expect = STONE_VALUE;
    }
    edits.push({ x, y, z, op: 'set', value, expect });
  }
  return [...plugs, ...edits];
}

/** Where the driver's output goes: `window.__wiBench` and the panel in the page, a list in a test. */
export interface BenchPublish {
  result(r: BenchResult | BenchError): void;
  shotReady(): void;
}

/** A live leg's index in the record (SP4c spec §8.4). */
export type LiveLeg = 7 | 8 | 9;

/** The page's sound (SP8c1 spec §9): a sound asked of it, and how many it has played so far, also after its end. */
export interface BenchSoundHooks {
  play(ask: SoundAsk): void;
  played(): number;
}

/** What the page gives the driver once its world exists, before the script's first pose. */
export interface BenchWorld {
  /** The largest RD the store's reservation allows (`reservationRdCap`, capped at RD_MAX). */
  readonly rdMax: number;
  /** The ground's height at block column (x, z): the store's `motionBlocking` heightmap, null when not Published. */
  heightAt(x: number, z: number): number | null;
  /**
   * The live legs' hooks (SP4c spec §8.4): the page's scripted session (`set` an urgent change, `undo`), its teleport
   * (`teleport.go`; true once the camera moved; rejected with the landing's failure, kept as `live.teleportError`), and
   * whether a leg settled (every column of the live RD's MESH set
   * revealed since its Apply; L9's disc filled since the arrival).
   */
  readonly live: {
    set(path: string, v: number): void;
    undo(): void;
    teleport(x: number, z: number): Promise<boolean>;
    settled(leg: LiveLeg): boolean;
  };
  /**
   * L10's hooks (SP5a spec §6.2): the page's edit path (`editPath.ts`: its gate, the sim, the remesh and the latency)
   * and the coordinator's edit gate of a column (0 open, 1 not loaded, 2 regenerating).
   */
  readonly edit: {
    post(edits: readonly Edit[]): Promise<EditOutcome>;
    editState(cx: number, cz: number): 0 | 1 | 2;
    /** The voxel's value now (`state << 8 | fluid`, 0 where not Published): a review scene's `expect` (SP5a spec §6.5). */
    read(x: number, y: number, z: number): number;
  };
  /**
   * L11's hooks (SP5b spec §6.2), over the bench's saved world: the page's action post (the edit path, then the block
   * history's `record`, ruling P11), the autosave's `pause` and `flushNow`, whether the RD disc around the camera's
   * column is revealed (`filledRadius`), the page's clock (ms, the clock of `BenchFlush`) and the edit latency's
   * `visible` samples so far. Absent, the script ends after L10.
   */
  readonly save?: {
    post(edits: readonly Edit[]): Promise<EditOutcome>;
    pause(on: boolean): void;
    flushNow(): Promise<unknown>;
    filled(): boolean;
    now(): number;
    samples(): number;
  };
  /**
   * L12's hooks (SP5c spec §10.4), over the bench's saved world (its autosave and its block history: L11's `save`
   * hooks). Absent, or with no `save`, the script ends after L11.
   */
  readonly paste?: BenchPasteHooks;
  /** L13's hooks (SP6a spec §10.6): the finder's job and the store's reads. Absent, the script ends after L12. */
  readonly caves?: BenchCaveHooks;
  /** L14's hooks (SP6a spec §10.6): the page's X-ray, its map and its edit. Absent, the script ends after L13. */
  readonly xray?: BenchXrayHooks;
  /** LW's hooks (SP7a spec §13.6): the teleport, its disc, the water tier, the fluid slots. Absent, the script ends after L14. */
  readonly water?: BenchWaterHooks;
  /** LR's hooks (SP7b spec §13.4): the teleport, its disc, the simulation distance. Absent, the script ends after LW. */
  readonly reveal?: BenchRevealHooks;
  /** L15's hooks (SP7c spec §12.3): the teleport, its disc, the edit, the sim's figures. Absent, the script ends after LR. */
  readonly flood?: BenchFloodHooks;
  /** With `&sound=1` (SP8c1 spec §9). Absent, the run is silent. An edit's sound comes through `edit.post` by itself. */
  readonly sound?: BenchSoundHooks;
  /**
   * The page's last `ticked` (SP7d spec §6.2), null before the first and once none came for `BENCH_QUIET_SPAN_MS` (the
   * sim posts only with changes, or at its queue's end): the quiet-sim barrier reads it (`simQuiet`). Absent, no `ticked`
   * ever arrives.
   */
  lastTicked?(): Pick<TickedMsg, 'updates' | 'deferred' | 'busyMs'> | null;
  /**
   * The sim's queue as the page last heard it, in a `ticked` or an `edited` reply (SP7e spec §14): the barrier waits
   * until it is 0. It leaves out the parked ticks, and keeps its last value after a `simPause`. Absent: 0.
   */
  simPending?(): number;
  /** The review scenes' clock (SP5a spec §6.5): fixed at `hours` (0 … 24) and paused. */
  setTime(hours: number): void;
  /** The review scenes' mode (SP5a spec §6.5): F's path (`toggleMode`, the near plane) when the mode differs. */
  walk(on: boolean): void;
}

/**
 * The world page's bench hook (`WorldPageOptions.bench`). The page calls `bind` once after the reveal, then `pose`
 * before each frame step, with the camera's current pose in `out` and the fog's RD; `pose` writes the script's pose
 * (the first call fixes the script's start where the camera is) and the frame's leg and time at `record.leg[record.n]`
 * and `record.tMs[record.n]` (and clears `record.mark` there), and returns the RD the script wants, never above `rdMax`
 * (Task 26b: a reservation cap below 12 clamps the script's RD steps, and `rdClampedTo` records the cap), which the page
 * applies live when it changes; null ends the script, and the page then calls `done`. After L6 (95 s) the live legs run
 * (SP4c spec §8.4): L7 calls `live.set` at its start, L8 `live.undo`, L9 `live.teleport(x + 20,000, z)` from the camera's
 * place; each ends when `live.settled(leg)` holds or at its cap. Then L10 (SP5a spec §6.2, `BENCH_EDIT`) posts its edits
 * through `edit.post` and flies east, and the script ends after it; a review scene's shot (SP5a spec §6.5) skips the
 * flight: once L10's posts have replied it posts the scene (`reviewSceneEdits` at the hover point) in batches of
 * `REVIEW_SCENE_BATCH`, each after the last's reply, then calls `setTime` (and `walk`), holds the scene's pose for
 * `REVIEW_SETTLE_S` and freezes there. In L7-L10 the pose keeps x, z and the yaw, sets the
 * pitch −15 and y 150 (after L9's arrival, the teleport's y); L10's flight sets x and the yaw 90. With `save` bound,
 * L11 follows L10's flight (`BENCH_SAVE`): x back at the flight's start, and the page logs every autosave flush through
 * `flushed`. With `paste` bound too, L12 follows L11 there (`BENCH_PASTE`, SP5c spec §10.4): its script runs through
 * the hooks between frames, each step awaited and resumed at a later `pose`. With `caves` bound, L13 follows L12 there
 * (`BENCH_CAVES`, SP6a spec §10.6; never after an L12 time-out): `caves.find` from the camera's voxel at its first
 * frame, the route from the hit, the flight and the walk. With `xray` bound too, L14 follows L13 (`BENCH_XRAY`, never
 * after an L13 time-out) where L13 left the camera; its RD 16 part returns RD 16 (under `rdMax`). With `water` bound too,
 * LW follows L14 (`BENCH_WATER`, SP7a spec §13.6) at RD 12: L14's X-ray off (`xray.toggle`) and its edit set back
 * (`xray.set`), `water.teleport` to the coast pose's column, its parts at the
 * coast pose through `water.setWaterTier`. With `reveal` bound too, LR follows LW (`BENCH_REVEAL`, SP7b spec §13.4; never
 * after LW's time-out): `reveal.teleport` to the reveal pose's column, the refill, the hover and the flight. With `flood`
 * bound too, L15 follows LR (`BENCH_FLOOD`, SP7c spec §12.3; never after LR's time-out): `flood.teleport` to the flood
 * pose's column, the refill, then the rim broken and the clicks through `flood.edit` while the camera loops. `simRd`
 * (`&sim=rd`, bench only) tells the page to run its reveal manager at the RD. The page writes each
 * rendered frame into
 * `record` (`createBenchRecorder`). `fail` ends the script with an error (a failure after the reveal), once. A unit page
 * (`legs`, SP7d spec §6.2) first waits for `simQuiet(lastTicked(), simPending())` (rows of no leg; past
 * `BENCH_QUIET.maxS` it publishes the error and ends), then runs its unit's legs alone: L0-L6 the timed script from the
 * camera's place; L7-L14 the teleport to the timed script's end pose and its disc's reveal (rows of no leg), then L7 on
 * as after L6, ending after L14; LW, LR and L15 each its own leg from its own start (LW with nothing of L14's to undo),
 * ending after it.
 */
export interface BenchDriver {
  readonly record: BenchRecord;
  /** `&sim=rd` (SP7b spec §13.4): the page's reveal manager runs with its simulation distance at the RD. */
  readonly simRd: boolean;
  /** `&sound=1` (SP8c1 spec §9): the page makes its sound and binds it. */
  readonly sound: boolean;
  /** The RD the script's steps were clamped to (the reservation's cap below 12), or null. */
  readonly rdClampedTo: number | null;
  /**
   * The page's script time at which the timed script (L0-L6) starts, s, which L5's refill window counts from: 0 for the
   * whole script, an L0-L6 unit page's quiet frame (SP7d spec §6.2), +∞ before it and on the other units' pages.
   */
  readonly timedFromS: number;
  bind(world: BenchWorld): void;
  pose(tS: number, out: BenchPose, fogRd: number): number | null;
  done(fixed: BenchFixed): void;
  fail(error: string): void;
  /** An autosave flush settled (SP5b spec §6.2): the page logs every one, for L11's `persist` block. */
  flushed(f: BenchFlush): void;
  /**
   * An autosave flush was just posted: in L11's "on" parts the driver posts one scripted edit at once, so it overlaps
   * that flush (final review GOV-1).
   */
  flushPosted(): void;
  /** The autosave's timer fired: in L11's "off" parts the driver posts one scripted edit then (final review GOV-1). */
  autosaveTicked(): void;
}

/**
 * When a timed shot freezes at script time `tS`: the time to freeze the pose at, or null to go on (always null for the
 * live shots, which freeze on the live legs' events, and the review scenes, which freeze once built). rd12back waits for the fog back at the script's top RD (`topRd`:
 * 12, or the reservation's cap below it).
 */
function freezeTime(shot: BenchShot, tS: number, fogRd: number, topRd: number): number | null {
  if (shot === 'apply-mid' || shot === 'apply-after' || shot === 'teleport' || isReviewShot(shot)) return null;
  if (shot !== 'rd12back') return tS >= SHOT_AT[shot] ? SHOT_AT[shot] : null;
  if (tS >= BENCH_SECONDS) return BENCH_SECONDS;
  return tS >= RD12BACK_FROM && fogRd >= topRd ? tS : null;
}

/** A live leg's cap, s. */
const liveCap = (leg: LiveLeg): number => BENCH_LIVE_LEGS[leg - FIRST_LIVE]!.seconds;

/**
 * L10's columns around the camera's block column (plan): the (dx, dz) of the disc of radius `BENCH_EDIT.radius`,
 * nearest first; the edits take them in turn, so each place and each torch has a column of its own.
 */
const EDIT_OFFSETS: readonly (readonly [number, number])[] = (() => {
  const r = BENCH_EDIT.radius;
  const out: Array<[number, number]> = [];
  for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) if (dx * dx + dz * dz <= r * r) out.push([dx, dz]);
  return out.sort((a, b) => a[0] * a[0] + a[1] * a[1] - (b[0] * b[0] + b[1] * b[1]));
})();
/** The voxel values L10 writes (SP5a spec §2.1: `state << 8 | fluid`). */
const STONE_VALUE = (STONE << 8) >>> 0;
const TORCH_VALUE = (TORCH << 8) >>> 0;
/** L10's interval between edits and its edits' span before the flight, s. */
const EDIT_EVERY_S = BENCH_EDIT.everyMs / 1000;
const EDITS_S = BENCH_EDIT.count * EDIT_EVERY_S;
/** L10's phases: the hover for the disc, the edits, the closing flight. */
const L10_HOVER = 0;
const L10_EDITS = 1;
const L10_FLIGHT = 2;
/** A review shot's phase after the edits, in place of the flight (SP5a spec §6.5). */
const L10_SCENE = 3;
/** L11's interval between edits, s, and the tolerance its schedule allows the script's float times. */
const SAVE_EVERY_S = BENCH_SAVE.everyMs / 1000;
const SAVE_EPS_S = 1e-6;
/**
 * L11's edits in all: the parts' 600, and at most one per autosave timer tick in each part beside them (final review
 * GOV-1).
 */
const SAVE_TICK_EDITS = BENCH_SAVE_PARTS.length * (Math.ceil((BENCH_SAVE.partS * 1000) / AUTOSAVE_MS) + 1);
const SAVE_EDITS = BENCH_SAVE_PARTS.length * BENCH_SAVE.editsPerPart + SAVE_TICK_EDITS;
/** The spots an L11 column offers, an 8 × 8 grid two blocks apart, so each place and torch has a voxel of its own. */
const SAVE_SPOTS_PER_COLUMN = 64;
/** L11's phases: the hover back at L10's place for the disc, the unmeasured flush, the parts. */
const L11_HOVER = 0;
const L11_FLUSH = 1;
const L11_PARTS = 2;
/** L12's parts' caps, s, in `BENCH_PASTE_PARTS`' order. */
const PASTE_CAPS: readonly number[] = [BENCH_PASTE.hoverS, BENCH_PASTE.houseMaxS, BENCH_PASTE.maxMaxS, BENCH_PASTE.sweepS];
/** The leg index after the last leg: the script has ended (rulings P51). */
const DONE_LEG = FLOOD_LEG + 1;
/** L13's phases: the finder's answer awaited, the flight to the route's start, the walk, the culling-off segment. */
const L13_FIND = 0;
const L13_FLY = 1;
const L13_WALK = 2;
const L13_OFF = 3;
/**
 * L14's phases: at RD 12 the hold, the biome segment's hold and sweep (SP6b spec §12.6), the sweep, the band steps, the
 * map and the edit's refill, the X-ray off; RD 16's fill, its hold and its sweep.
 */
const L14_HOLD = 0;
const L14_BIOME_HOLD = 1;
const L14_BIOME_SWEEP = 2;
const L14_SWEEP = 3;
const L14_BAND = 4;
const L14_MAP = 5;
const L14_OFF = 6;
const L14_FILL = 7;
const L14_HOLD16 = 8;
const L14_SWEEP16 = 9;
/** L14's segments in the driver's `xraySeg`: RD 12 (by cave type), RD 16, the biome segment (SP6b spec §12.6). */
const SEG_RD12 = 0;
const SEG_RD16 = 1;
const SEG_BIOME = 2;
const SEGMENTS = 3;
/** The tolerance L14's schedule allows the script's float times, s (as L11's). */
const XRAY_EPS_S = 1e-6;
/** LW's phases: the arrival (the teleport and the disc's refill), then its parts: Fast, Fancy, under water. */
const LW_ARRIVE = 0;
const LW_FAST = 1;
const LW_FANCY = 2;
const LW_UNDER = 3;
/** LW's script times in the driver's `waterTimes`: its start, then each part's start (Fast, Fancy, under water), its end. */
const LWT_START = 0;
const LWT_END = 4;
/** LR's phases: the refill (the teleport and the disc's), the hover, the flight. */
const LR_REFILL = 0;
const LR_HOVER = 1;
const LR_FLY = 2;
/** LR's script times in the driver's `revealTimes`: its start, the hover's start, the flight's start, its end. */
const LRT_START = 0;
const LRT_END = 3;
/**
 * L15's script times in the driver's `floodTimes`: its start, the flood's start (the measured start), its end, and the
 * frame the disc was found revealed (the refill's end, where a paste is posted; SP7d approval II).
 */
const L15_START = 0;
const L15_FLOOD = 1;
const L15_END = 2;
const L15_PASTE = 3;
/** One L14 segment's slots in the driver's `xraySeg` (`SEGMENTS` segments): see `BenchXraySegment`. */
const SEG_RD = 0;
const SEG_ON0 = 1;
const SEG_ON1 = 2;
const SEG_OFF0 = 3;
const SEG_OFF1 = 4;
const SEG_TOGGLE0 = 5;
const SEG_TOGGLE1 = 6;
const SEG_DRAWS = 7;
const SEG_BYTES = 8;
const SEG_RADIUS = 9;
const SEG_SLOTS = 10;
/** The yaw of a horizontal move (dx, dz), degrees (yaw 0 faces −z, 90 faces +x; ruling P42). */
const yawOf = (dx: number, dz: number): number => {
  const deg = (Math.atan2(dx, -dz) * 180) / Math.PI;
  return deg < 0 ? deg + 360 : deg;
};
/**
 * L15's loop (SP7c spec §12.3; plan, `BENCH_FLOOD`): the rim's centre (x, y, z), the circle's centre (x, z),
 * `loopRadius` farther from the rim's column than the pose along the horizontal line from the rim through it, and the
 * pose's angle around it (x = centre + r·sin, z = centre + r·cos).
 */
const FLOOD_RIM = [BENCH_FLOOD_POSE.rim[0] + 0.5, BENCH_FLOOD_POSE.rim[1] + 0.5, BENCH_FLOOD_POSE.rim[2] + 0.5] as const;
const FLOOD_LOOP = (() => {
  const hx = BENCH_FLOOD_POSE.x - FLOOD_RIM[0];
  const hz = BENCH_FLOOD_POSE.z - FLOOD_RIM[2];
  const h = Math.hypot(hx, hz);
  const cx = BENCH_FLOOD_POSE.x + (BENCH_FLOOD.loopRadius * hx) / h;
  const cz = BENCH_FLOOD_POSE.z + (BENCH_FLOOD.loopRadius * hz) / h;
  return { cx, cz, a0: Math.atan2(BENCH_FLOOD_POSE.x - cx, BENCH_FLOOD_POSE.z - cz) };
})();
/** The kinds' names by id (`CAVE_KIND`), for the `caves` block's `routeKinds`. */
const CAVE_KIND_NAMES: readonly string[] = (() => {
  const names = Array.from({ length: 16 }, (_, k) => `kind${k}`);
  for (const [name, id] of Object.entries(CAVE_KIND)) names[id] = name;
  return names;
})();
/** L12d's sweep: the anchor's x offset at frame k, one block a frame back and forth over `sweepSpan` blocks. */
const sweepOffset = (k: number): number => {
  const span = BENCH_PASTE_SCRIPT.sweepSpan;
  const m = k % (2 * span);
  return m < span ? m : 2 * span - m;
};

export function createBenchDriver(o: {
  readonly shot: BenchShot | null; readonly capacity?: number; readonly publish: BenchPublish; readonly simRd?: boolean;
  readonly legs?: BenchUnit | null; readonly sound?: boolean;
}): BenchDriver {
  const record = createBenchRecord(o.capacity ?? BENCH_FRAME_CAPACITY);
  const start = { x: 0, z: 0 };
  let started = false;
  let ended = false;
  // A unit page (`&legs=`, SP7d spec §6.2): its unit (null: the whole script) and the index of its last leg; the
  // barrier's first frame (s, NaN before) and the page's last `ticked` (null until `bind`); the unit's start (s, +∞
  // until the sim is quiet; 0 for the whole script); L7-L14's way to the timed script's end pose (whether it is on it,
  // whether its teleport arrived, the pose); whether the page's error was published (`done` then publishes nothing).
  const unit = o.legs ?? null;
  const unitLast = unit === null ? -1 : ALL_LEGS.findIndex((l) => l.name === BENCH_UNIT_LEGS[unit][BENCH_UNIT_LEGS[unit].length - 1]);
  let quietFromS = Number.NaN;
  let lastTicked: NonNullable<BenchWorld['lastTicked']> | null = null;
  let simPending: NonNullable<BenchWorld['simPending']> | null = null;
  // The first frame at which the page's last `ticked` was not null (s; null before), read on every frame of a unit page.
  let firstTickedS: number | null = null;
  let unitFromS = unit === null ? 0 : Number.POSITIVE_INFINITY;
  let unitToStart = false;
  let unitArrived = false;
  const unitStart: BenchPose = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0 };
  let errorPublished = false;
  // A timed shot's frozen script time (−1: none); a live shot frozen at the current place (SP4c spec §8.7).
  let frozenAt = -1;
  let frozenLive = false;
  let frozenFrames = 0;
  // The reservation's RD cap (none until `bind`) and the shot's lowered y (NaN: the route's pose).
  let rdMax = Number.POSITIVE_INFINITY;
  let heightAt: BenchWorld['heightAt'] | null = null;
  let live: BenchWorld['live'] | null = null;
  let shotY = Number.NaN;
  // The live legs (SP4c spec §8.4), L10 and L11: the one running (0 before L7, 12 after the last), its start and L7's,
  // s; L9's arrival: `arrived` set by the teleport's promise, `arrivedS` the first pose after it (NaN before).
  let liveLeg = 0;
  let legStartS = 0;
  let l7StartS = Number.NaN;
  let arrived = false;
  let arrivedS = Number.NaN;
  // Why L9's teleport did not arrive (`live.teleportError`; final review WLD-5): null until it fails.
  let teleportError: string | null = null;
  // L10 (SP5a spec §6.2): its hooks (null until `bind`), its phase and the phase's start (s), the edits posted in the
  // phase, the next of EDIT_OFFSETS, the stone placed and not yet broken (x, y, z; y NaN for none), the flight's start
  // x, and what `summarizeBench` reads (BenchEditRun).
  let edit: BenchWorld['edit'] | null = null;
  let editPhase = L10_HOVER;
  let phaseS = 0;
  let editsPosted = 0;
  let nextOffset = 0;
  const placed = Float64Array.of(0, Number.NaN, 0);
  const at = new Float64Array(3);
  let flightX = 0;
  let hoverAccepted = 0;
  let streamingRefused = 0;
  let editTimedOut = false;
  // A review scene (SP5a spec §6.5): the shot, the page's clock and mode hooks, L10's posts not yet replied, the scene's
  // edits (null until built) and the next to post, its anchor, the time it was posed (NaN before), whether it froze,
  // and why it failed (null while it has not).
  const review = isReviewShot(o.shot) ? o.shot : null;
  let sceneHooks: Pick<BenchWorld, 'setTime' | 'walk'> | null = null;
  let pendingPosts = 0;
  let scene: Edit[] | null = null;
  let sceneNext = 0;
  const anchor = new Float64Array(3);
  let posedS = Number.NaN;
  let sceneFrozen = false;
  let sceneError: string | null = null;
  // L11 (SP5b spec §6.2): its hooks (null until `bind`, and without them no L11), its phase, the flush's settling, the
  // running part (its index, start in s, edits posted, and its page-clock start and sample count), the edits posted in
  // all (their alternation and torches), the next spot, the stone placed and not yet broken, its accepted edits' post
  // and reply times, the parts and flushes logged, the samples before it, and its time-out; its place (x, z): L10's
  // hover point, where L10's flight started.
  let save: NonNullable<BenchWorld['save']> | null = null;
  const savePoint = new Float64Array(2);
  let savePhase = L11_HOVER;
  let saveFlushed = false;
  let savePart = 0;
  // The running part's autosave (null while no part runs) and the tick edits posted (final review GOV-1).
  let partAutosave: boolean | null = null;
  let tickEdits = 0;
  let partS = 0;
  let partPosted = 0;
  const partStart = new Float64Array(2);
  let savePosted = 0;
  let saveSpot = 0;
  const savePlaced = Float64Array.of(0, Number.NaN, 0);
  const saveTimes = new Float64Array(2 * SAVE_EDITS);
  let saveAccepted = 0;
  const saveParts: BenchSavePart[] = [];
  const flushLog: BenchFlush[] = [];
  let samplesFrom = Number.POSITIVE_INFINITY;
  let saveTimedOut = false;
  // L12 (SP5c spec §10.4): its hooks (null until `bind`, and without them no L12), whether its fill came (the script
  // started), whether the script ended (finished, stopped or timed out) and must take no more steps (`aborted`); the
  // script's clock (the last pose's time) and the poses so far; the one condition the script awaits, resolved by the
  // first pose where it holds; the running part; what `summarizeBench` reads (BenchPasteRun); the last operation's start.
  let paste: BenchPasteHooks | null = null;
  let pasteStarted = false;
  let pasteEnded = false;
  let aborted = false;
  let nowS = 0;
  let poses = 0;
  let waiter: { readonly cond: () => boolean; readonly resolve: () => void } | null = null;
  let part: { readonly k: number; readonly tS0: number; readonly t0: number; readonly reads0: number; toolMax: number } | null = null;
  const pasteParts: BenchPastePart[] = [];
  const pasteOps: BenchPasteOp[] = [];
  const pasteTimedOut: string[] = [];
  let pasteStopped: string | null = null;
  let poolsBefore: readonly [number, number] | null = null;
  let poolsAfter: readonly [number, number] | null = null;
  let lastOpS = Number.NEGATIVE_INFINITY;
  // L13 (SP6a spec §10.6): its hooks (null until `bind`, and without them no L13), its phase, whether the find was
  // posted, its answer (null until it comes) and the script times of the find's post, the flight's and the walk's
  // starts, the walk's end (the culling-off segment's start, SP6b spec §12.6) and the culling-off segment's end; the
  // flight's ends (x y z from, x y z to); the route (x y z per point), each point's eye y, whether it is walked in laps
  // (shorter than its blocks) and the walk's yaw; what `summarizeBench` reads (BenchCaveRun).
  let caves: BenchCaveHooks | null = null;
  let cavePhase = L13_FIND;
  let caveAsked = false;
  let caveAnswer: { readonly hit: { readonly x: number; readonly y: number; readonly z: number } | null; readonly reason: string } | null = null;
  const caveTimes = Float64Array.of(Number.NaN, Number.NaN, Number.NaN, Number.NaN, Number.NaN);
  const flyEnds = new Float64Array(6);
  let route: Float64Array = new Float64Array(0);
  let routeEye = new Float64Array(0);
  let routeLaps = false;
  let walkYaw = 0;
  let caveFind: BenchCaveRun['find'] = NO_CAVE_RUN.find;
  let routeKinds: Record<string, number> = {};
  const caveTimedOut: string[] = [];
  let caveStopped: string | null = null;
  // L14 (SP6a spec §10.6): its hooks (null until `bind`, and without them no L14), whether it started, its phase and
  // the phase's start (s), the X-ray's state, the band steps pressed, the camera's pose at its start (x y z yaw pitch),
  // the edit's release (s, NaN before), the last pose's time (s), the refill's time (ms, NaN without one), the map's
  // open (s, NaN before), the frames posed since the open, the frames posed since X off and the one the map closed in
  // (−1 before), the RD the script wants (12, then RD 16's), each segment's slots (`SEG_*`, NaN where not reached; the
  // biome segment's, SP6b spec §12.6, in `SEG_BIOME`) and the time-outs.
  let xray: BenchXrayHooks | null = null;
  let xrayStarted = false;
  let xrayPhase = L14_HOLD;
  let xrayOn = false;
  let bandPressed = 0;
  let offFrames = 0;
  let closedFrame = -1;
  let mapFrames = 0;
  const xrayBase = new Float64Array(5);
  // [the phase's start, the release, the last pose's time, the refill ms, the map's open (s)]
  const xrayTimes = Float64Array.of(0, Number.NaN, Number.NaN, Number.NaN, Number.NaN);
  let scriptRd = BENCH_RD;
  const xraySeg = new Float64Array(SEGMENTS * SEG_SLOTS).fill(Number.NaN);
  const xrayTimedOut: string[] = [];
  // LW (SP7a spec §13.6): its hooks (null until `bind`, and without them no LW), whether it started, the frames it posed,
  // its phase, whether its teleport arrived and why it did not (null until it fails), its script times (`LWT_*`: the
  // start, each part's start in phase order, the end; NaN where not reached), the store's fluid slots (NaN before Fast)
  // and the time-outs.
  let water: BenchWaterHooks | null = null;
  let waterStarted = false;
  let waterFrames = 0;
  let waterPhase = LW_ARRIVE;
  let waterArrived = false;
  let waterError: string | null = null;
  const waterTimes = new Float64Array(5).fill(Number.NaN);
  let fluidSlots = Number.NaN;
  const waterTimedOut: string[] = [];
  // LR (SP7b spec §13.4): its hooks (null until `bind`, and without them no LR), whether it started, its phase, whether
  // its teleport arrived and why it did not, its script times (`LRT_*`: the start, the hover's, the flight's, the end;
  // NaN where not reached), the manager's simulation distance at its start (NaN before) and the time-outs.
  let revealHooks: BenchRevealHooks | null = null;
  let revealStarted = false;
  let revealPhase = LR_REFILL;
  let revealArrived = false;
  let revealError: string | null = null;
  const revealTimes = new Float64Array(4).fill(Number.NaN);
  let revealSim = Number.NaN;
  const revealTimedOut: string[] = [];
  // L15 (SP7c spec §12.3): its hooks (null until `bind`, and without them no L15), whether it started, whether its
  // teleport arrived and why it did not, its script times (`L15_*`: the start, the flood's, the end; NaN where not
  // reached), the clicks posted, and over the flood: the posts' count at its start and the last seen, the largest tick
  // p95 (NaN before a post) and deferred count, the busy-tick log's length and the page's clock at its start and the
  // busy ticks logged that ran from then on, the issue log's length and `simDropped` at its start, the edit latency's
  // samples at the first click and at the end (NaN before), the issues logged and the drops, the edits' outcomes (why
  // the rim's break was not accepted, null once it was or before it was posted; the clicks accepted), and the time-outs.
  let floodHooks: BenchFloodHooks | null = null;
  let floodStarted = false;
  let floodArrived = false;
  let floodError: string | null = null;
  const floodTimes = new Float64Array(4).fill(Number.NaN);
  let floodClicks = 0;
  let floodPosts0 = 0;
  let floodPostsSeen = 0;
  let floodTickMax = Number.NaN;
  let floodDeferredMax = 0;
  let floodBusy0 = 0;
  let floodBusyFromMs = Number.NaN;
  let floodBusy: Float64Array = new Float64Array(0);
  let floodIssues0 = 0;
  let floodDropped0 = 0;
  const floodSamples = Float64Array.of(Number.NaN, Number.NaN);
  let floodIssues: Float64Array = new Float64Array(0);
  let floodDropped = 0;
  let floodRimRefused: string | null = null;
  // The paste's outcome (SP7d approval II): null until it replied, then whether the edit path accepted it.
  let floodPasteAccepted: boolean | null = null;
  let floodClicksAccepted = 0;
  const floodTimedOut: string[] = [];
  // The sound (SP8c1 spec §9): its hooks (null until `bind`, and in a silent run), the steps and L10's edits asked for, and
  // the sounds played at L1's start, at L10's first edit and at the newest reply to an edit of L10 (NaN before).
  let sound: BenchSoundHooks | null = null;
  let stepsAsked = 0;
  let editsAsked = 0;
  const soundsPlayed = new Float64Array(3).fill(Number.NaN);
  const [AT_L1, AT_L10, AT_REPLY] = [0, 1, 2] as const;
  /** The steps due at `tS` of the timed script; a late frame asks for all it missed. */
  const stepSounds = (tS: number): void => {
    if (sound === null || tS < BENCH_STEPS.fromS) return;
    if (Number.isNaN(soundsPlayed[AT_L1]!)) soundsPlayed[AT_L1] = sound.played();
    while (stepsAsked < BENCH_STEPS.count && tS >= BENCH_STEPS.fromS + (stepsAsked + 1) * BENCH_STEPS.everyS) {
      sound.play(STEP_ASKS[stepsAsked++ % STEP_ASKS.length]!);
    }
  };
  const soundRun = (): BenchSoundRun | null => {
    if (sound === null) return null;
    const [l1, l10, reply] = soundsPlayed as unknown as [number, number, number];
    // Nothing between L6 and L10 asks for a sound, so L10's start stands for the stream's end.
    return {
      stream: Number.isNaN(l1) ? null : { asked: stepsAsked, played: (Number.isNaN(l10) ? sound.played() : l10) - l1 },
      edit: Number.isNaN(l10) ? null : { asked: editsAsked, played: Number.isNaN(reply) ? 0 : reply - l10 },
    };
  };
  const capped = (rd: number): number => Math.min(rd, rdMax);

  /** The live legs' pose (SP4c spec §8.4): x, z and the yaw kept; pitch −15; y 150 until L9's arrival, then kept. */
  const livePose = (out: BenchPose): void => {
    if (!arrived) out.y = BENCH_Y;
    out.pitch = BENCH_PITCH;
  };
  /** The record's row for this frame: the leg, the script's time, no mark (the page marks an Apply or a click). */
  const writeRow = (leg: number, tS: number): void => {
    const n = record.n;
    if (n >= record.capacity) return;
    record.leg[n] = leg;
    record.tMs[n] = tS * 1000;
    record.mark[n] = 0;
  };
  /** Starts live leg `leg` at `tS` (its row already written): the edit, its undo or the teleport. */
  const startLeg = (leg: LiveLeg, tS: number, out: BenchPose): void => {
    const hooks = live!;
    if (leg === 7) {
      l7StartS = tS;
      hooks.set(BENCH_LIVE.edit.path, BENCH_LIVE.edit.to);
    } else if (leg === 8) hooks.undo();
    else {
      hooks.teleport(out.x + BENCH_LIVE.teleportEast, out.z).then((ok) => {
        if (ok) arrived = true;
        else teleportError = 'the teleport did not move the camera';
      }, (e: unknown) => {
        teleportError = e instanceof Error ? `${e.name}: ${e.message}` : String(e);
      });
    }
  };
  /**
   * L10's next column around block (bx, bz) whose surface voxel (`heightAt`, the first free y) lies in the world and,
   * with `open`, whose column's `editState` is 0, written into `at` (x, y, z); false when no column of the disc is.
   */
  const nextColumn = (bx: number, bz: number, open: boolean): boolean => {
    for (let tries = 0; tries < EDIT_OFFSETS.length; tries++) {
      const off = EDIT_OFFSETS[nextOffset % EDIT_OFFSETS.length]!;
      nextOffset++;
      const x = bx + off[0];
      const z = bz + off[1];
      if (open && edit!.editState(x >> 4, z >> 4) !== 0) continue;
      const y = heightAt!(x, z);
      if (y === null || y > MAX_Y) continue;
      at[0] = x;
      at[1] = y;
      at[2] = z;
      return true;
    }
    return false;
  };
  /** Posts one voxel edit at (x, y, z); `onOutcome` sees whether the sim accepted it (a post that rejects did not). */
  const postEdit = (x: number, y: number, z: number, value: number, expect: number, onOutcome: (ok: boolean) => void): void => {
    pendingPosts++;
    edit!.post([{ x, y, z, op: 'set', value, expect }]).then((r) => {
      pendingPosts--;
      if (r.ok && sound !== null) {
        // The page's wrap heard this reply first, so its sound is played by now, and none of L11's yet.
        editsAsked++;
        soundsPlayed[AT_REPLY] = sound.played();
      }
      onOutcome(r.ok);
    }, () => {
      pendingPosts--;
      onOutcome(false);
    });
  };
  /** The outcomes of the hover's edits and of the flight's. */
  const accepted = (ok: boolean): void => { if (ok) hoverAccepted++; };
  const streamed = (ok: boolean): void => { if (!ok) streamingRefused++; };
  /**
   * The hover's edit k around the camera's block column (bx, bz): every tenth a torch on a new column; otherwise the
   * stone placed by the last stone edit broken back to air, or a stone placed on a new column (air expected: above
   * the surface no generated state but air collides or holds fluid).
   */
  const hoverEdit = (k: number, bx: number, bz: number): void => {
    if (k % 10 === 9) {
      if (nextColumn(bx, bz, false)) postEdit(at[0]!, at[1]!, at[2]!, TORCH_VALUE, 0, accepted);
    } else if (!Number.isNaN(placed[1]!)) {
      postEdit(placed[0]!, placed[1]!, placed[2]!, 0, STONE_VALUE, accepted);
      placed[1] = Number.NaN;
    } else if (nextColumn(bx, bz, false)) {
      placed.set(at);
      postEdit(at[0]!, at[1]!, at[2]!, STONE_VALUE, 0, accepted);
    }
  };
  /**
   * One frame of L10 at `tS` (SP5a spec §6.2), after `livePose`: the hover until L9's disc is filled (at most 60 s), the
   * edits one every 250 ms, then the closing flight east with its edits; false once it ends (timed out or flown).
   */
  const editStep = (tS: number, out: BenchPose): boolean => {
    if (editPhase === L10_HOVER) {
      if (!live!.settled(9)) {
        if (tS - legStartS < BENCH_EDIT.hoverMaxS) return true;
        editTimedOut = true;
        if (review !== null) sceneError = `the review scene was not built: L10's disc never filled within ${BENCH_EDIT.hoverMaxS} s`;
        return false;
      }
      editPhase = L10_EDITS;
      phaseS = tS;
      editsPosted = 0;
      if (sound !== null) soundsPlayed[AT_L10] = sound.played();
    }
    if (editPhase === L10_EDITS) {
      if (editsPosted < BENCH_EDIT.count) {
        if (tS - phaseS >= editsPosted * EDIT_EVERY_S) hoverEdit(editsPosted++, Math.floor(out.x), Math.floor(out.z));
        return true;
      }
      if (tS - phaseS < EDITS_S) return true;
      editPhase = review === null ? L10_FLIGHT : L10_SCENE;
      phaseS = tS;
      editsPosted = 0;
      flightX = out.x;
    }
    if (editPhase === L10_SCENE) return sceneStep(tS, out);
    const into = tS - phaseS;
    if (into >= BENCH_EDIT.streamingFlightS) return false;
    out.x = flightX + BENCH_EDIT.streamingSpeed * into;
    out.yaw = 90;
    // The streaming sample: from the flight's first second, each on a column whose 3 × 3 is open.
    if (editsPosted < BENCH_EDIT.streamingCount && into >= 1 + editsPosted * EDIT_EVERY_S) {
      editsPosted++;
      if (nextColumn(Math.floor(out.x), Math.floor(out.z), true)) {
        postEdit(at[0]!, at[1]!, at[2]!, STONE_VALUE, 0, streamed);
      } else streamingRefused++;
    }
    return true;
  };
  /** Writes the review scene's pose (relative to its anchor) into `out`. */
  const scenePose = (out: BenchPose): void => {
    const p = REVIEW_SCENES[review!].pose;
    out.x = anchor[0]! + p.x;
    out.y = anchor[1]! + p.y;
    out.z = anchor[2]! + p.z;
    out.yaw = p.yaw;
    out.pitch = p.pitch;
  };
  /**
   * One frame of a review scene at `tS` (SP5a spec §6.5), in place of L10's flight: once every post has replied, the
   * scene built at the camera's block column on its surface and posted batch by batch, each after the last's reply;
   * then the clock fixed (and the walk), the scene's pose held for `REVIEW_SETTLE_S`, and the shot frozen there
   * (`frozenLive`). False on a failure (`sceneError`): no surface, a refused or failed batch.
   */
  const sceneStep = (tS: number, out: BenchPose): boolean => {
    if (sceneError !== null) return false;
    if (pendingPosts > 0) return true;
    if (scene === null) {
      const bx = Math.floor(out.x);
      const bz = Math.floor(out.z);
      const y = heightAt!(bx, bz);
      if (y === null) {
        sceneError = `the review scene was not built: no surface at (${bx}, ${bz})`;
        return false;
      }
      anchor[0] = bx;
      anchor[1] = y;
      anchor[2] = bz;
      scene = reviewSceneEdits(bx, y, bz, (x, vy, z) => edit!.read(x, vy, z));
    }
    if (sceneNext < scene.length) {
      const batch = scene.slice(sceneNext, sceneNext + REVIEW_SCENE_BATCH);
      pendingPosts++;
      edit!.post(batch).then((r) => {
        pendingPosts--;
        if (r.ok) sceneNext += batch.length;
        else sceneError = `the review scene's edits were refused: ${r.why}`;
      }, (e: unknown) => {
        pendingPosts--;
        sceneError = `the review scene's edits failed: ${e instanceof Error ? `${e.name}: ${e.message}` : String(e)}`;
      });
      return true;
    }
    if (Number.isNaN(posedS)) {
      posedS = tS;
      const s = REVIEW_SCENES[review!];
      sceneHooks!.setTime(s.hours);
      if (s.walk) sceneHooks!.walk(true);
    }
    scenePose(out);
    if (tS - posedS >= REVIEW_SETTLE_S) frozenLive = sceneFrozen = true;
    return true;
  };
  /** Posts one L11 voxel edit through the action post; an accepted one's post and reply go to `saveTimes`. */
  const postSave = (x: number, y: number, z: number, value: number, expect: number): void => {
    const hooks = save!;
    const tPost = hooks.now();
    hooks.post([{ x, y, z, op: 'set', value, expect }]).then((r) => {
      if (!r.ok || saveAccepted >= SAVE_EDITS) return;
      saveTimes[2 * saveAccepted] = tPost;
      saveTimes[2 * saveAccepted + 1] = hooks.now();
      saveAccepted++;
    }, () => {});
  };
  /**
   * L11's next spot (plan): spot n lies on column n mod 16 of the 4 × 4 columns around block (bx, bz)'s column (east,
   * then south, from 2 columns west and north of it), at point n / 16 of the column's 8 × 8 grid; its surface voxel
   * (`heightAt`, the first free y) is written into `at`. A spot whose surface is not in the world is skipped; false when
   * none is.
   */
  const nextSaveSpot = (bx: number, bz: number): boolean => {
    const area = BENCH_SAVE.area;
    const columns = area * area;
    const cx0 = (bx >> 4) - area / 2;
    const cz0 = (bz >> 4) - area / 2;
    for (let tries = 0; tries < columns * SAVE_SPOTS_PER_COLUMN; tries++) {
      const n = saveSpot++;
      const c = n % columns;
      const r = Math.floor(n / columns) % SAVE_SPOTS_PER_COLUMN;
      const x = 16 * (cx0 + (c % area)) + 1 + 2 * (r % 8);
      const z = 16 * (cz0 + Math.floor(c / area)) + 1 + 2 * Math.floor(r / 8);
      const y = heightAt!(x, z);
      if (y === null || y > MAX_Y) continue;
      at[0] = x;
      at[1] = y;
      at[2] = z;
      return true;
    }
    return false;
  };
  /**
   * L11's next edit, as L10's hover edits: every tenth a torch on a new spot; otherwise the stone placed by the last
   * stone edit broken back to air, or a stone placed on a new spot (air expected).
   */
  const saveEdit = (): void => {
    const k = savePosted++;
    const bx = Math.floor(savePoint[0]!);
    const bz = Math.floor(savePoint[1]!);
    if (k % BENCH_SAVE.torchEvery === BENCH_SAVE.torchEvery - 1) {
      if (nextSaveSpot(bx, bz)) postSave(at[0]!, at[1]!, at[2]!, TORCH_VALUE, 0);
    } else if (!Number.isNaN(savePlaced[1]!)) {
      postSave(savePlaced[0]!, savePlaced[1]!, savePlaced[2]!, 0, STONE_VALUE);
      savePlaced[1] = Number.NaN;
    } else if (nextSaveSpot(bx, bz)) {
      savePlaced.set(at);
      postSave(at[0]!, at[1]!, at[2]!, STONE_VALUE, 0);
    }
  };
  /** Starts part `k` at `tS`: autosave paused or running as the part says; its page-clock start and sample count. */
  const startPart = (k: number, tS: number): void => {
    const hooks = save!;
    savePart = k;
    partS = tS;
    partPosted = 0;
    partAutosave = BENCH_SAVE_PARTS[k]!.autosave;
    hooks.pause(!partAutosave);
    partStart[0] = hooks.now();
    partStart[1] = hooks.samples();
  };
  /** Ends the running part at `tS`, logging its windows and samples. */
  const endPart = (tS: number): void => {
    const hooks = save!;
    saveParts.push({ tS0: partS, tS1: tS, t0: partStart[0]!, t1: hooks.now(), samples0: partStart[1]!, samples1: hooks.samples() });
  };
  /**
   * One edit beside the part's schedule at an autosave timer tick (final review GOV-1): posted when a part runs whose
   * autosave is `on`, so an "on" part's lands right after its flush's post and an "off" part's at the tick.
   */
  const tickEdit = (on: boolean): void => {
    if (partAutosave !== on || ended || tickEdits >= SAVE_TICK_EDITS) return;
    tickEdits++;
    saveEdit();
  };
  /**
   * One frame of L11 at `tS` (SP5b spec §6.2), after `livePose`, at L10's hover point: the hover until the disc there is
   * filled (at most 60 s), the unmeasured flush, then the four parts, each pausing or running autosave at its start and
   * posting its edits one every 200 ms; false once it ends (timed out, or after L11d, autosave paused again).
   */
  const saveStep = (tS: number, out: BenchPose): boolean => {
    const hooks = save!;
    out.x = savePoint[0]!;
    out.z = savePoint[1]!;
    if (savePhase === L11_HOVER) {
      // On L11's first frame the camera is still where the flight ended: the disc is read from the next one.
      if (tS === legStartS || !hooks.filled()) {
        if (tS - legStartS < BENCH_SAVE.hoverMaxS) return true;
        saveTimedOut = true;
        return false;
      }
      savePhase = L11_FLUSH;
      const settled = (): void => { saveFlushed = true; };
      hooks.flushNow().then(settled, settled);
      return true;
    }
    if (savePhase === L11_FLUSH) {
      if (!saveFlushed) return true;
      savePhase = L11_PARTS;
      startPart(0, tS);
    } else if (tS - partS >= BENCH_SAVE.partS - SAVE_EPS_S) {
      endPart(tS);
      if (savePart + 1 >= BENCH_SAVE_PARTS.length) {
        partAutosave = null;
        hooks.pause(true);
        return false;
      }
      startPart(savePart + 1, tS);
    }
    if (partPosted < BENCH_SAVE.editsPerPart && tS - partS >= partPosted * SAVE_EVERY_S - SAVE_EPS_S) {
      partPosted++;
      saveEdit();
    }
    return true;
  };
  /** Resolves at the first pose where `cond` holds (never once L12 has ended). */
  const until = (cond: () => boolean): Promise<void> => new Promise((resolve) => {
    if (!aborted) waiter = { cond, resolve };
  });
  /** Resolves at the next pose. */
  const nextFrame = (): Promise<void> => {
    const p0 = poses;
    return until(() => poses > p0);
  };
  /** Starts L12's part `k` at the script's time, on the page's clock with the target reads so far. */
  const startPastePart = (k: number): void => {
    part = { k, tS0: nowS, t0: save!.now(), reads0: paste!.targetReads(), toolMax: 0 };
  };
  /** Ends the running part at the script's time, logging its windows and figures. */
  const endPastePart = (): void => {
    const p = part;
    if (p === null) return;
    part = null;
    pasteParts.push({
      name: BENCH_PASTE_PARTS[p.k]!, tS0: p.tS0, tS1: nowS, t0: p.t0, t1: save!.now(), targetReads: paste!.targetReads() - p.reads0,
      toolDrawCallsMax: p.toolMax,
    });
  };
  /** Ends L12's script: the running part ended where it is, no more steps; the leg ends at the next pose. */
  const endPaste = (): void => {
    endPastePart();
    aborted = true;
    waiter = null;
    pasteEnded = true;
  };
  /** An operation or a write that did not succeed (`why`): the script stops there. */
  const stop = (why: string): void => {
    if (aborted) return;
    pasteStopped ??= why;
    endPaste();
  };
  const partName = (): PastePartName => BENCH_PASTE_PARTS[part?.k ?? 0]!;
  /**
   * One operation of L12b or L12c (SP5c spec §10.4): started at least `gapS` after the last one, once every dirty column
   * of the last batch is shown; logged with its answer and its batch (the newest the sim log holds after it, matched by
   * its reply's id); an answer other than `'ok'` stops the script.
   */
  const op = async (kind: BenchPasteOp['op'], run: () => Promise<string>): Promise<boolean> => {
    const hooks = paste!;
    await until(() => nowS - lastOpS >= BENCH_PASTE_SCRIPT.gapS - SAVE_EPS_S && hooks.shown());
    if (aborted) return false;
    lastOpS = nowS;
    const k0 = hooks.edits().length;
    const answer = await run();
    if (aborted) return false;
    const list = hooks.edits();
    pasteOps.push({ op: kind, part: partName(), answer, edits: list.length > k0 ? list[list.length - 1]! : null });
    if (answer === 'ok') return true;
    stop(`${partName()}'s ${kind} (operation ${pasteOps.length}): ${answer === '' ? 'nothing was done' : answer}`);
    return false;
  };
  /**
   * A paste's or a move's steps after Ctrl+V or N (`open`): `turns` turns, the ghost pinned at (x0, y0, z0), shown for a
   * frame and built, then RMB.
   */
  const placeAndConfirm = async (open: () => Promise<boolean>, turns: number, x0: number, y0: number, z0: number): Promise<string> => {
    const hooks = paste!;
    if (!(await open())) return 'nothing to place';
    if (aborted) return '';
    for (let q = 0; q < turns; q++) hooks.turn();
    hooks.placeAt(x0, y0, z0);
    const p0 = poses;
    await until(() => poses > p0 && hooks.ghostBuilt());
    if (aborted) return '';
    return hooks.confirm();
  };
  const undoOp = (): Promise<boolean> => op('undo', async () => ((await paste!.undo()) ? 'ok' : 'nothing was undone'));
  const redoOp = (): Promise<boolean> => op('redo', async () => ((await paste!.redo()) ? 'ok' : 'nothing was redone'));
  /** The bench writes the clipboard; a write not kept stops the script. */
  const writeClipboard = async (b: PasteBlock, what: string): Promise<boolean> => {
    const ok = await paste!.writeClipboard(b);
    if (aborted) return false;
    if (!ok) stop(`${partName()}: ${what} could not be written to the clipboard`);
    return ok;
  };
  /**
   * A box of w × h × d pinned on the surface across a column corner, its footprint east of the camera's column (so it
   * clears the camera's body; P27): x0 8 blocks into the column after the camera's, z0 8 blocks before the camera's
   * column, y0 the highest `worldSurface` over the footprint (the box in air); null after stopping when a column is not
   * Published or the box would leave the world.
   */
  const anchorFor = (w: number, h: number, d: number, what: string): Box | null => {
    const bx = Math.floor(savePoint[0]!);
    const bz = Math.floor(savePoint[1]!);
    const x0 = 16 * ((bx >> 4) + 1) + 8;
    const z0 = 16 * (bz >> 4) - 8;
    let top = MIN_Y;
    for (let z = z0; z < z0 + d; z++) {
      for (let x = x0; x < x0 + w; x++) {
        const y = paste!.surfaceAt(x, z);
        if (y === null) {
          stop(`${partName()}: ${what}'s place is not loaded at (${x}, ${z})`);
          return null;
        }
        if (y > top) top = y;
      }
    }
    if (top + h - 1 > MAX_Y) {
      stop(`${partName()}: ${what} at y ${top} would leave the world`);
      return null;
    }
    return { x0, y0: top, z0, w, h, d };
  };
  /**
   * One of L12d's two sweeps, in its window [s0, s0 + sweepS / 2): Ctrl+V (`open`), then each frame the anchor pinned
   * one block further and a turn every `turnEveryS`, then LMB at the window's end; nothing pasted. A ghost never placed
   * in its window names L12d in `timedOut`.
   */
  const sweep = async (s0: number, open: () => Promise<boolean>, at: Box): Promise<void> => {
    const hooks = paste!;
    const half = BENCH_PASTE.sweepS / 2;
    const ok = await open();
    if (aborted) return;
    if (!ok || nowS - s0 >= half - SAVE_EPS_S) {
      if (!pasteTimedOut.includes('L12d')) pasteTimedOut.push('L12d');
    } else {
      const start = nowS;
      let k = 0;
      let turns = 0;
      while (nowS - s0 < half - SAVE_EPS_S) {
        hooks.placeAt(at.x0 + sweepOffset(k++), at.y0, at.z0);
        for (const due = Math.floor((nowS - start) / BENCH_PASTE_SCRIPT.turnEveryS); turns < due; turns++) hooks.turn();
        await nextFrame();
        if (aborted) return;
      }
    }
    if (hooks.mode() === 'place') hooks.cancel();
    await until(() => nowS - s0 >= half - SAVE_EPS_S);
  };
  /** L12's script (SP5c spec §10.4; `BENCH_PASTE`), from the fill's end. */
  const runPaste = async (): Promise<void> => {
    const hooks = paste!;
    const S = BENCH_PASTE_SCRIPT;
    // L12a: the baseline, the tool off.
    startPastePart(0);
    await until(() => nowS - part!.tS0 >= BENCH_PASTE.hoverS - SAVE_EPS_S);
    if (aborted) return;
    endPastePart();
    // L12b: the house, pasted, undone and redone, moved and cut, the world back at its start.
    startPastePart(1);
    const house = benchHouse();
    const hb = anchorFor(house.w, house.h, house.d, 'the house');
    if (hb === null || !(await writeClipboard(house, 'the house'))) return;
    const pasteHouse = (turns: number): Promise<boolean> => op('paste', () => placeAndConfirm(() => hooks.paste(), turns, hb.x0, hb.y0, hb.z0));
    for (let c = 0; c < S.houseCycles; c++) {
      if (!(await pasteHouse(c % 4)) || !(await undoOp()) || !(await redoOp()) || !(await undoOp())) return;
    }
    if (!(await pasteHouse(1)) || !(await undoOp()) || !(await redoOp())) return;
    // The house stands: N on its box, pinned 3 blocks down (overlapping its source), undone.
    const moved = await op('move', () => {
      hooks.select(hb);
      return placeAndConfirm(() => hooks.move(), 0, hb.x0, hb.y0 - S.moveDown, hb.z0);
    });
    if (!moved || !(await undoOp())) return;
    // Ctrl+X on the house's box (P13, P28: the corners set back to it), undone; then the last paste undone.
    const cut = await op('cut', async () => {
      hooks.select(hb);
      return (await hooks.cut()) ? 'ok' : 'nothing was cut';
    });
    if (!cut || !(await undoOp()) || !(await undoOp())) return;
    await until(() => hooks.shown());
    if (aborted) return;
    endPastePart();
    // L12c: the two maximum blocks, each written to the clipboard first, pasted and undone.
    startPastePart(2);
    for (const [block, what] of [[pasteMaxBlock(), 'paste.max\'s block'], [pasteLitBlock(), 'paste.maxLit\'s block']] as const) {
      const b = anchorFor(block.w, block.h, block.d, what);
      if (b === null || !(await writeClipboard(block, what))) return;
      for (let c = 0; c < S.maxCycles; c++) {
        if (!(await op('paste', () => placeAndConfirm(() => hooks.paste(), 0, b.x0, b.y0, b.z0))) || !(await undoOp())) return;
      }
    }
    await until(() => hooks.shown());
    if (aborted) return;
    endPastePart();
    // L12d: the house's ghost, then a 64³ copy of the terrain under the hover point, each swept; nothing pasted.
    startPastePart(3);
    const s0 = nowS;
    if (!(await writeClipboard(house, 'the house'))) return;
    await sweep(s0, () => hooks.paste(), hb);
    if (aborted) return;
    const side = S.terrainSide;
    const bx = Math.floor(savePoint[0]!);
    const bz = Math.floor(savePoint[1]!);
    const ty = hooks.surfaceAt(bx, bz) ?? 64;
    const terrain: Box = {
      x0: bx - side / 2, y0: Math.min(Math.max(ty - side / 2, MIN_Y), MAX_Y + 1 - side), z0: bz - side / 2, w: side, h: side, d: side,
    };
    await sweep(s0 + BENCH_PASTE.sweepS / 2, async () => {
      hooks.select(terrain);
      return (await hooks.copy()) && !aborted && hooks.paste();
    }, hb);
    if (aborted) return;
    // Q: the tool off (from select; a ghost still placing is cancelled first).
    for (let i = 0; i < 2 && hooks.mode() !== 'off'; i++) hooks.toggle();
    await until(() => nowS - part!.tS0 >= BENCH_PASTE.sweepS - SAVE_EPS_S);
    if (aborted) return;
    endPaste();
  };
  /**
   * One frame of L12 at `tS` (SP5c spec §10.4), after `livePose`, at L10's hover point: the fill (at most `fillMaxS`),
   * then the script, resumed where it awaits (`until`); a part still running at its cap (its awaited step not ready)
   * is named in `timedOut` and ends the script; false once the script has ended (autosave paused again).
   */
  const pasteStep = (tS: number, out: BenchPose): boolean => {
    const hooks = paste!;
    out.x = savePoint[0]!;
    out.z = savePoint[1]!;
    nowS = tS;
    poses++;
    if (!pasteStarted) {
      if (tS === legStartS || !save!.filled()) {
        if (tS - legStartS < BENCH_PASTE.fillMaxS) return true;
        pasteTimedOut.push('L12');
        return false;
      }
      pasteStarted = true;
      // Autosave on for the whole leg; the tool's frame step and the logs from here.
      save!.pause(false);
      hooks.start();
      poolsBefore = hooks.poolBytes();
      runPaste().catch((e: unknown) => stop(`L12's script failed: ${e instanceof Error ? `${e.name}: ${e.message}` : String(e)}`));
      return true;
    }
    if (part !== null) {
      part.toolMax = Math.max(part.toolMax, hooks.toolDrawCalls());
      const ready = waiter !== null && waiter.cond();
      if (!ready && tS - part.tS0 >= PASTE_CAPS[part.k]!) {
        pasteTimedOut.push(BENCH_PASTE_PARTS[part.k]!);
        endPaste();
      }
    }
    if (waiter !== null && waiter.cond()) {
      const w = waiter;
      waiter = null;
      w.resolve();
    }
    if (!pasteEnded) return true;
    poolsAfter = hooks.poolBytes();
    save!.pause(true);
    return false;
  };
  /**
   * L13's route from the finder's hit (SP6a spec §10.6), computed from the loaded store's tags as soon as the answer
   * comes: the points, each point's eye y (`EYE` above its floor: the voxel's bottom, or one lower in the air, a step,
   * a drop or a link, so a drop lowers the eye a block per point) and the points per kind; false (with `stoppedBy`)
   * when it has no move. A route shorter than its blocks ends at its first point and is walked in laps.
   */
  const planRoute = (hit: { readonly x: number; readonly y: number; readonly z: number }): boolean => {
    const hooks = caves!;
    route = caveRoute(
      (x, y, z) => hooks.tagAt(x, y, z), (x, y, z) => hooks.solidAt(x, y, z), (x, y, z) => hooks.fluidAt(x, y, z), [hit.x, hit.y, hit.z],
      BENCH_CAVE_ROUTE.blocks,
    );
    const n = route.length / 3;
    routeEye = new Float64Array(n);
    const counts: Record<string, number> = {};
    const byKind = new Float64Array(16);
    for (let k = 0; k < n; k++) {
      const x = route[3 * k]!;
      const y = route[3 * k + 1]!;
      const z = route[3 * k + 2]!;
      routeEye[k] = (hooks.solidAt(x, y - 1, z) ? y : y - 1) + EYE;
      byKind[hooks.tagAt(x, y, z) & 15]!++;
    }
    for (let id = 0; id < 16; id++) if (byKind[id]! > 0) counts[CAVE_KIND_NAMES[id]!] = byKind[id]!;
    routeKinds = counts;
    // Laps only from the point it ends at, its first (a first point the cave air cannot reach ends it elsewhere: held).
    const e = 3 * n - 3;
    const ring = n >= 2 && route[0] === route[e] && route[1] === route[e + 1] && route[2] === route[e + 2];
    routeLaps = ring && n - 1 < BENCH_CAVE_ROUTE.blocks;
    if (n >= 2) return true;
    caveStopped = `the route from the entrance at (${hit.x}, ${hit.y}, ${hit.z}) has no move`;
    return false;
  };
  /**
   * The camera at `s` blocks along the route (a short route lap after lap from its start, where it ends; else clamped
   * to its end), the eye `EYE` above the floor, looking along it.
   */
  const routePose = (s: number, out: BenchPose): void => {
    const last = route.length / 3 - 1;
    const c = routeLaps ? Math.max(s, 0) % last : Math.min(Math.max(s, 0), last);
    const k = Math.min(Math.floor(c), last - 1);
    const f = c - k;
    const a = 3 * k;
    const dx = route[a + 3]! - route[a]!;
    const dz = route[a + 5]! - route[a + 2]!;
    if (dx !== 0 || dz !== 0) walkYaw = yawOf(dx, dz);
    out.x = route[a]! + 0.5 + f * dx;
    out.y = routeEye[k]! + f * (routeEye[k + 1]! - routeEye[k]!);
    out.z = route[a + 2]! + 0.5 + f * dz;
    out.yaw = walkYaw;
    out.pitch = 0;
  };
  /**
   * One frame of L13 at `tS` (SP6a spec §10.6), after `livePose`: the find posted at its first frame from the camera's
   * voxel, the camera kept at L10's hover point until the answer (at most `findMaxS`); the route planned from the hit;
   * the flight to the route's start, straight, at `flySpeed` (at most `flyMaxS`); the walk for `walkS`; then (SP6b spec
   * §12.6) culling off from the frame at the walk's end, posed back at the route's start, and the route walked again
   * for `offS`, culling on again at the frame that ends the leg. False once the leg has ended (a part at its cap is
   * named in `timedOut`).
   */
  const caveStep = (tS: number, out: BenchPose): boolean => {
    const hooks = caves!;
    if (cavePhase === L13_FIND) {
      out.x = savePoint[0]!;
      out.z = savePoint[1]!;
      if (!caveAsked) {
        caveAsked = true;
        caveTimes[0] = tS;
        hooks.find(Math.floor(out.x), Math.floor(out.y), Math.floor(out.z)).then((r) => {
          caveAnswer = { hit: r.hit === null ? null : { x: r.hit.x, y: r.hit.y, z: r.hit.z }, reason: r.reason };
        }, (e: unknown) => {
          caveAnswer = { hit: null, reason: e instanceof Error ? `${e.name}: ${e.message}` : String(e) };
        });
        return true;
      }
      const answer = caveAnswer;
      if (answer === null) {
        if (tS - caveTimes[0]! < BENCH_CAVES.findMaxS) return true;
        caveTimedOut.push('find');
        return false;
      }
      caveFind = { reason: answer.reason, ms: (tS - caveTimes[0]!) * 1000, hit: answer.hit };
      if (answer.hit === null) {
        caveStopped = `no entrance found (${answer.reason})`;
        return false;
      }
      if (!planRoute(answer.hit)) return false;
      cavePhase = L13_FLY;
      caveTimes[1] = tS;
      flyEnds[0] = out.x;
      flyEnds[1] = out.y;
      flyEnds[2] = out.z;
      flyEnds[3] = route[0]! + 0.5;
      flyEnds[4] = routeEye[0]!;
      flyEnds[5] = route[2]! + 0.5;
    }
    if (cavePhase === L13_FLY) {
      const dx = flyEnds[3]! - flyEnds[0]!;
      const dy = flyEnds[4]! - flyEnds[1]!;
      const dz = flyEnds[5]! - flyEnds[2]!;
      const need = Math.sqrt(dx * dx + dy * dy + dz * dz) / BENCH_CAVE_ROUTE.flySpeed;
      const into = tS - caveTimes[1]!;
      if (into < need) {
        if (into >= BENCH_CAVES.flyMaxS) {
          caveTimedOut.push('fly');
          return false;
        }
        const f = into / need;
        out.x = flyEnds[0]! + f * dx;
        out.y = flyEnds[1]! + f * dy;
        out.z = flyEnds[2]! + f * dz;
        if (dx !== 0 || dz !== 0) out.yaw = yawOf(dx, dz);
        return true;
      }
      cavePhase = L13_WALK;
      caveTimes[2] = tS;
      walkYaw = out.yaw;
    }
    if (cavePhase === L13_WALK) {
      const into = tS - caveTimes[2]!;
      if (into < BENCH_CAVES.walkS) {
        routePose(into * BENCH_CAVE_ROUTE.walkSpeed, out);
        return true;
      }
      // Culling off for the route's first `offS` s again, from this frame (the bench-only switch, SP6b spec §12.6).
      cavePhase = L13_OFF;
      caveTimes[3] = tS;
      hooks.setCulling(false);
    }
    const into = tS - caveTimes[3]!;
    if (into >= BENCH_CAVES.offS) {
      caveTimes[4] = tS;
      hooks.setCulling(true);
      return false;
    }
    routePose(into * BENCH_CAVE_ROUTE.walkSpeed, out);
    return true;
  };
  /** Segment `g`'s slot `k` (`SEG_*`). */
  const segAt = (g: number, k: number): number => xraySeg[g * SEG_SLOTS + k]!;
  const segSet = (g: number, k: number, v: number): void => { xraySeg[g * SEG_SLOTS + k] = v; };
  /** X (the page's), its time kept as segment `g`'s toggle slot `k`. */
  const xrayToggle = (g: number, k: number, tS: number): void => {
    xray!.toggle();
    xrayOn = !xrayOn;
    segSet(g, k, tS);
  };
  /** C (the page's colour mode, SP6b spec §7.3), its time kept as the biome segment's toggle slot `k`. */
  const xrayColor = (k: number, tS: number): void => {
    xray!.colorToggle();
    segSet(SEG_BIOME, k, tS);
  };
  /** The segment whose figures phase `phase`'s frames are. */
  const segOfPhase = (phase: number): number =>
    (phase === L14_BIOME_HOLD || phase === L14_BIOME_SWEEP ? SEG_BIOME : phase < L14_OFF ? SEG_RD12 : SEG_RD16);
  /** With the X-ray on, the renderer's X-ray figures of the last frame into segment `g`'s maxima. */
  const xraySample = (g: number): void => {
    const h = xray!;
    const keepMax = (k: number, v: number): void => segSet(g, k, Number.isNaN(segAt(g, k)) ? v : Math.max(segAt(g, k), v));
    keepMax(SEG_DRAWS, h.drawCalls());
    keepMax(SEG_BYTES, h.vertexBytes());
    keepMax(SEG_RADIUS, h.radius());
  };
  /** L14's pose: its start's, the yaw turned 360° over `sweepS` while it sweeps (`into` s into the sweep). */
  const xrayPose = (out: BenchPose, into: number): void => {
    out.x = xrayBase[0]!;
    out.y = xrayBase[1]!;
    out.z = xrayBase[2]!;
    out.yaw = (xrayBase[3]! + (360 * into) / BENCH_XRAY.sweepS) % 360;
    out.pitch = xrayBase[4]!;
  };
  /** The phase `next` starts at `tS`. */
  const xrayNext = (next: number, tS: number): void => {
    xrayPhase = next;
    xrayTimes[0] = tS;
  };
  /**
   * One frame of L14 at `tS` (SP6a spec §10.6), after `livePose`: X on at its first frame, where the camera is; the hold,
   * the biome segment (SP6b spec §12.6: C at the hold's end, a hold, a sweep, C where the next sweep starts), the sweep,
   * the band steps, the map and the edit, the refill (at most `refillMaxS` from the map's open), X off; the
   * X-ray off at RD 12 and the map closed past the toggle's frames, RD 16 asked for and its fill awaited, X on, the
   * hold and the sweep. False
   * once the leg has ended (a part at its cap is named in `timedOut`, and the leg goes on to its next part).
   */
  const xrayStep = (tS: number, out: BenchPose): boolean => {
    const h = xray!;
    if (!xrayStarted) {
      xrayStarted = true;
      xrayBase[0] = out.x;
      xrayBase[1] = out.y;
      xrayBase[2] = out.z;
      xrayBase[3] = out.yaw;
      xrayBase[4] = BENCH_PITCH;
      scriptRd = BENCH_RD;
      segSet(0, SEG_RD, capped(BENCH_RD));
      segSet(0, SEG_ON0, tS);
      xrayToggle(0, SEG_TOGGLE0, tS);
      xrayNext(L14_HOLD, tS);
    }
    const prevS = xrayTimes[2]!;
    xrayTimes[2] = tS;
    if (xrayOn) xraySample(segOfPhase(xrayPhase));
    let into = tS - xrayTimes[0]!;
    if (xrayPhase === L14_HOLD || xrayPhase === L14_HOLD16) {
      if (into < BENCH_XRAY.holdS - XRAY_EPS_S) {
        xrayPose(out, 0);
        return true;
      }
      if (xrayPhase === L14_HOLD) {
        // The biome segment: C, by cave biome from this frame, at RD 12.
        segSet(SEG_BIOME, SEG_RD, segAt(SEG_RD12, SEG_RD));
        segSet(SEG_BIOME, SEG_ON0, tS);
        xrayColor(SEG_TOGGLE0, tS);
      }
      xrayNext(xrayPhase + 1, tS);
      into = 0;
    }
    if (xrayPhase === L14_BIOME_HOLD) {
      if (into < BENCH_XRAY.holdS - XRAY_EPS_S) {
        xrayPose(out, 0);
        return true;
      }
      xrayNext(L14_BIOME_SWEEP, tS);
      into = 0;
    }
    if (xrayPhase === L14_BIOME_SWEEP) {
      if (into < BENCH_XRAY.sweepS - XRAY_EPS_S) {
        xrayPose(out, into);
        return true;
      }
      // C again, by cave type from this frame, where the sweep starts.
      segSet(SEG_BIOME, SEG_ON1, tS);
      xrayColor(SEG_TOGGLE1, tS);
      xrayNext(L14_SWEEP, tS);
      into = 0;
    }
    if (xrayPhase === L14_SWEEP || xrayPhase === L14_SWEEP16) {
      if (into < BENCH_XRAY.sweepS - XRAY_EPS_S) {
        xrayPose(out, into);
        return true;
      }
      xrayPose(out, 0);
      if (xrayPhase === L14_SWEEP16) {
        segSet(1, SEG_ON1, tS);
        return false;
      }
      xrayNext(L14_BAND, tS);
      bandPressed = 0;
      into = 0;
    }
    xrayPose(out, 0);
    if (xrayPhase === L14_BAND) {
      const every = BENCH_XRAY.bandS / BENCH_XRAY_SCRIPT.bandSteps;
      if (bandPressed < BENCH_XRAY_SCRIPT.bandSteps && into >= bandPressed * every - XRAY_EPS_S) {
        h.bandDown();
        bandPressed++;
      }
      if (into < BENCH_XRAY.bandS - XRAY_EPS_S) return true;
      xrayNext(L14_MAP, tS);
      xrayTimes[4] = tS;
      mapFrames = 0;
      h.openMap();
      return true;
    }
    if (xrayPhase === L14_MAP) {
      mapFrames++;
      let done = false;
      if (Number.isNaN(xrayTimes[1]!)) {
        // The edit once the tool is mounted and the open's frames are past (`BENCH_MAP_OPEN_FRAMES`, ruling R27): its
        // frame and the stall after it are the X-ray's figures, never the open's.
        if (mapFrames >= BENCH_MAP_OPEN_FRAMES && h.mapReady()) {
          xrayTimes[1] = tS;
          h.set(BENCH_XRAY_SCRIPT.edit.path, BENCH_XRAY_SCRIPT.edit.to);
        }
      } else if (h.settled()) {
        // The last column swapped in the frame posed before this one.
        xrayTimes[3] = (prevS - xrayTimes[1]!) * 1000;
        done = true;
      }
      if (!done) {
        if (into < BENCH_XRAY.refillMaxS - XRAY_EPS_S) return true;
        xrayTimedOut.push(Number.isNaN(xrayTimes[1]!) ? 'map' : 'refill');
      }
      xrayToggle(0, SEG_TOGGLE1, tS);
      segSet(0, SEG_ON1, tS);
      offFrames = 0;
      closedFrame = -1;
      xrayNext(L14_OFF, tS);
      return true;
    }
    if (xrayPhase === L14_OFF) {
      offFrames++;
      if (closedFrame < 0) {
        // Mode B's close resizes the canvas and draws a frame: never within the toggle's frames (`toggleMaxMs`).
        if (offFrames >= BENCH_XRAY_SCRIPT.closeFrames && into >= BENCH_XRAY_SCRIPT.closeS - XRAY_EPS_S) {
          h.closeMap();
          closedFrame = offFrames;
        }
        return true;
      }
      // The GPU ms with the X-ray off from the second frame after the close (the close's frame and the next read it).
      if (offFrames === closedFrame + 2) segSet(0, SEG_OFF0, tS);
      if (offFrames < closedFrame + 2 || into < BENCH_XRAY_SCRIPT.offS - XRAY_EPS_S) return true;
      // RD 16 from this frame: the page applies it after this pose; its fill is asked from the next frame.
      scriptRd = RD_MAX;
      segSet(0, SEG_OFF1, tS);
      segSet(1, SEG_RD, capped(RD_MAX));
      segSet(1, SEG_OFF0, tS);
      xrayNext(L14_FILL, tS);
      return true;
    }
    // L14_FILL.
    if (!h.filled(capped(RD_MAX))) {
      if (into < BENCH_XRAY_SCRIPT.rd16FillMaxS - XRAY_EPS_S) return true;
      xrayTimedOut.push('rd16');
    }
    segSet(1, SEG_OFF1, tS);
    segSet(1, SEG_ON0, tS);
    xrayToggle(1, SEG_TOGGLE0, tS);
    xrayNext(L14_HOLD16, tS);
    return true;
  };
  /** LW's pose: the coast pose, the eye under water in its last part. */
  const waterPose = (out: BenchPose, under: boolean): void => {
    out.x = BENCH_WATER_POSE.x;
    out.y = under ? BENCH_WATER_POSE.underY : BENCH_WATER_POSE.y;
    out.z = BENCH_WATER_POSE.z;
    out.yaw = BENCH_WATER_POSE.yaw;
    out.pitch = BENCH_WATER_POSE.pitch;
  };
  /**
   * One frame of LW at `tS` (SP7a spec §13.6), after `livePose`: at its first frame L14's state left (the X-ray off,
   * which L14 ends with on and under which no terrain or water is drawn; L14's edit set back to its default through the
   * apply control, so the teleport's refill, counted from the Apply's mark, is the default world the coast pose is
   * pinned on), then the teleport posted (RD 12 from there), the camera left where it is until it arrives, then the
   * coast pose until the disc is revealed (at most `arriveMaxS` from LW's start, and never within the X-off's
   * `BENCH_TOGGLE_FRAMES`); the Fast part from that frame (the tier written, the fluid slots read), Fancy after `partS`,
   * under water after `partS` more, the end after `partS` more. False once the leg has ended (an arrival at its cap is
   * named in `timedOut`).
   */
  const waterStep = (tS: number, out: BenchPose): boolean => {
    const h = water!;
    const posed = waterFrames++;
    if (!waterStarted) {
      waterStarted = true;
      waterTimes[LWT_START] = tS;
      scriptRd = BENCH_RD;
      // Run alone (SP7d spec §6.2) LW skips L14's undo: nothing of it to undo on a fresh page.
      if (unit === null) {
        if (xrayOn) {
          xray!.toggle();
          xrayOn = false;
        }
        if (!Number.isNaN(xrayTimes[1]!)) xray!.set(BENCH_XRAY_SCRIPT.edit.path, BENCH_XRAY_SCRIPT.edit.from);
      }
      h.teleport(BENCH_WATER_POSE.x, BENCH_WATER_POSE.z).then((ok) => {
        if (ok) waterArrived = true;
        else waterError = 'the teleport did not move the camera';
      }, (e: unknown) => {
        waterError = e instanceof Error ? `${e.name}: ${e.message}` : String(e);
      });
      return true;
    }
    if (waterPhase === LW_ARRIVE) {
      if (waterArrived) waterPose(out, false);
      if (!waterArrived || !h.settled() || posed < BENCH_TOGGLE_FRAMES) {
        if (tS - waterTimes[LWT_START]! < BENCH_WATER.arriveMaxS - XRAY_EPS_S) return true;
        waterTimedOut.push('arrive');
        waterTimes[LWT_END] = tS;
        return false;
      }
      waterPhase = LW_FAST;
      waterTimes[LW_FAST] = tS;
      h.setWaterTier(0);
      fluidSlots = h.fluidSlots();
    }
    // The parts in order, each `partS` long from its first frame.
    while (tS - waterTimes[waterPhase]! >= BENCH_WATER.partS - XRAY_EPS_S) {
      if (waterPhase === LW_UNDER) {
        waterTimes[LWT_END] = tS;
        return false;
      }
      waterPhase++;
      waterTimes[waterPhase] = tS;
      if (waterPhase === LW_FANCY) h.setWaterTier(1);
    }
    waterPose(out, waterPhase === LW_UNDER);
    return true;
  };
  /** LR's reveal pose (SP7b spec §13.4). */
  const revealPose = (out: BenchPose): void => {
    out.x = BENCH_REVEAL_POSE.x;
    out.y = BENCH_REVEAL_POSE.y;
    out.z = BENCH_REVEAL_POSE.z;
    out.yaw = BENCH_REVEAL_POSE.yaw;
    out.pitch = BENCH_REVEAL_POSE.pitch;
  };
  /**
   * One frame of LR at `tS` (SP7b spec §13.4), after `livePose`: at its first frame the teleport posted (RD 12) and the
   * manager's simulation distance read, the camera left where it is until it arrives, then the reveal pose until the
   * disc is revealed (at most `refillMaxS` from LR's start); the hover from that frame for `hoverS`, the flight for
   * `flyS` more (from the pose's x and z along `heading` at `flySpeed`, at `flyY` and `flyPitch`, the yaw the heading),
   * then the end.
   * False once the leg has ended (a refill at its cap is named in `timedOut`).
   */
  const revealStep = (tS: number, out: BenchPose): boolean => {
    const h = revealHooks!;
    if (!revealStarted) {
      revealStarted = true;
      revealTimes[LRT_START] = tS;
      scriptRd = BENCH_RD;
      revealSim = h.simDistance();
      h.teleport(BENCH_REVEAL_POSE.x, BENCH_REVEAL_POSE.z).then((ok) => {
        if (ok) revealArrived = true;
        else revealError = 'the teleport did not move the camera';
      }, (e: unknown) => {
        revealError = e instanceof Error ? `${e.name}: ${e.message}` : String(e);
      });
      return true;
    }
    if (revealPhase === LR_REFILL) {
      if (revealArrived) revealPose(out);
      if (!revealArrived || !h.settled()) {
        if (tS - revealTimes[LRT_START]! < BENCH_REVEAL.refillMaxS - XRAY_EPS_S) return true;
        revealTimedOut.push('refill');
        revealTimes[LRT_END] = tS;
        return false;
      }
      revealPhase = LR_HOVER;
      revealTimes[LR_HOVER] = tS;
    }
    if (revealPhase === LR_HOVER && tS - revealTimes[LR_HOVER]! >= BENCH_REVEAL.hoverS - XRAY_EPS_S) {
      revealPhase = LR_FLY;
      revealTimes[LR_FLY] = tS;
    }
    if (revealPhase === LR_FLY && tS - revealTimes[LR_FLY]! >= BENCH_REVEAL.flyS - XRAY_EPS_S) {
      revealTimes[LRT_END] = tS;
      return false;
    }
    revealPose(out);
    if (revealPhase === LR_FLY) {
      const d = BENCH_REVEAL.flySpeed * (tS - revealTimes[LR_FLY]!);
      out.x += d * headingX(BENCH_REVEAL.heading);
      out.z += d * headingZ(BENCH_REVEAL.heading);
      out.y = BENCH_REVEAL.flyY;
      out.yaw = BENCH_REVEAL.heading;
      out.pitch = BENCH_REVEAL.flyPitch;
    }
    return true;
  };
  /** L15's flood pose (SP7c spec §12.3). */
  const floodPose = (out: BenchPose): void => {
    out.x = BENCH_FLOOD_POSE.x;
    out.y = BENCH_FLOOD_POSE.y;
    out.z = BENCH_FLOOD_POSE.z;
    out.yaw = BENCH_FLOOD_POSE.yaw;
    out.pitch = BENCH_FLOOD_POSE.pitch;
  };
  /** L15's loop `into` s after the measured start: on the circle at the pose's y, facing the rim's centre. */
  const floodLoop = (into: number, out: BenchPose): void => {
    const a = FLOOD_LOOP.a0 + (BENCH_FLOOD.loopSpeed / BENCH_FLOOD.loopRadius) * into;
    out.x = FLOOD_LOOP.cx + BENCH_FLOOD.loopRadius * Math.sin(a);
    out.y = BENCH_FLOOD_POSE.y;
    out.z = FLOOD_LOOP.cz + BENCH_FLOOD.loopRadius * Math.cos(a);
    const dx = FLOOD_RIM[0] - out.x;
    const dz = FLOOD_RIM[2] - out.z;
    out.yaw = yawOf(dx, dz);
    out.pitch = (Math.atan2(FLOOD_RIM[1] - out.y, Math.hypot(dx, dz)) * 180) / Math.PI;
  };
  /** The sim's newest `ticked` figures read once a frame over the flood: a new post's tick p95 and deferred count. */
  const floodSample = (h: BenchFloodHooks): void => {
    const f = h.simFigures();
    if (f === null || f.posts === floodPostsSeen) return;
    floodPostsSeen = f.posts;
    floodTickMax = Number.isNaN(floodTickMax) ? f.tickP95Ms : Math.max(floodTickMax, f.tickP95Ms);
    floodDeferredMax = Math.max(floodDeferredMax, f.deferred);
  };
  /**
   * One frame of L15 at `tS` (SP7c spec §12.3), after `livePose`: at its first frame the teleport posted (RD 12), the
   * camera left where it is until it arrives, then the flood pose until the disc is revealed (at most `refillMaxS` from
   * L15's start); at the flood's first frame (the measured start) the figures' starts read and the rim broken through
   * `edit`; then the loop for `floodS`, each frame the sim's figures read, the clicks posted from `clickFromS` every
   * `clickEveryS` (a stone placed at `click`, then broken, alternately); then the end, where the figures are read.
   * False once the leg has ended (a refill at its cap is named in `timedOut`).
   */
  const floodStep = (tS: number, out: BenchPose): boolean => {
    const h = floodHooks!;
    if (!floodStarted) {
      floodStarted = true;
      floodTimes[L15_START] = tS;
      scriptRd = BENCH_RD;
      h.teleport(BENCH_FLOOD_POSE.x, BENCH_FLOOD_POSE.z).then((ok) => {
        if (ok) floodArrived = true;
        else floodError = 'the teleport did not move the camera';
      }, (e: unknown) => {
        floodError = e instanceof Error ? `${e.name}: ${e.message}` : String(e);
      });
      return true;
    }
    if (Number.isNaN(floodTimes[L15_FLOOD]!)) {
      if (floodArrived) floodPose(out);
      const paste = BENCH_FLOOD_POSE.paste;
      if (Number.isNaN(floodTimes[L15_PASTE]!)) {
        if (!floodArrived || !h.settled()) {
          if (tS - floodTimes[L15_START]! < BENCH_FLOOD.refillMaxS - XRAY_EPS_S) return true;
          floodTimedOut.push('refill');
          floodTimes[L15_END] = tS;
          return false;
        }
        floodTimes[L15_PASTE] = tS;
        // SP7d approval II: the paste's box written with finite water through the page's edit path, as the page's
        // paste writes it (`still` sets of a tool, `pasteBatch.ts`), each `expect` the voxel's value now.
        if (paste !== null) {
          const [x0, y0, z0, x1, y1, z1] = paste;
          const edits: Edit[] = [];
          for (let y = y0; y < y1; y++) {
            for (let z = z0; z < z1; z++) {
              for (let x = x0; x < x1; x++) {
                edits.push({ x, y, z, op: 'set', value: (AIR << 8) | WATER_SOURCE | FLUID_FINITE, expect: edit!.read(x, y, z), still: true, tool: true });
              }
            }
          }
          edit!.post(edits).then((r) => {
            floodPasteAccepted = r.ok;
          }, () => {
            floodPasteAccepted = false;
          });
        }
      }
      // The paste phase: its reply, then the quiet-sim barrier, both within `BENCH_QUIET.maxS` of the post.
      if (paste !== null && (floodPasteAccepted !== true || !simQuiet(lastTicked?.() ?? null, simPending?.() ?? 0))) {
        if (floodPasteAccepted !== false && tS - floodTimes[L15_PASTE]! < BENCH_QUIET.maxS - XRAY_EPS_S) return true;
        floodTimedOut.push('paste');
        floodTimes[L15_END] = tS;
        return false;
      }
      // The measured start: the figures' starts read, then the rim broken.
      floodTimes[L15_FLOOD] = tS;
      floodPosts0 = floodPostsSeen = h.simFigures()?.posts ?? 0;
      floodBusy0 = h.simBusy().length;
      floodBusyFromMs = h.now();
      floodIssues0 = h.simIssues().length;
      floodDropped0 = h.simDropped();
      const [rx, ry, rz] = BENCH_FLOOD_POSE.rim;
      floodRimRefused = 'no reply';
      h.edit(rx, ry, rz, AIR, 0).then((why) => {
        floodRimRefused = why;
      }, (e: unknown) => {
        floodRimRefused = e instanceof Error ? `${e.name}: ${e.message}` : String(e);
      });
    }
    const into = tS - floodTimes[L15_FLOOD]!;
    floodSample(h);
    if (into >= BENCH_FLOOD.floodS - XRAY_EPS_S) {
      floodTimes[L15_END] = tS;
      floodBusy = busySince(h.simBusy().subarray(floodBusy0), floodBusyFromMs);
      floodIssues = h.simIssues().slice(floodIssues0);
      floodDropped = h.simDropped() - floodDropped0;
      if (save !== null && floodClicks > 0) floodSamples[1] = save.samples();
      return false;
    }
    // The clicks: k at `clickFromS + k · clickEveryS`, a stone on even k, air on odd.
    while (floodClicks < BENCH_FLOOD.clicks && into >= BENCH_FLOOD.clickFromS + floodClicks * BENCH_FLOOD.clickEveryS - XRAY_EPS_S) {
      if (floodClicks === 0 && save !== null) floodSamples[0] = save.samples();
      const [cx, cy, cz] = BENCH_FLOOD_POSE.click;
      h.edit(cx, cy, cz, floodClicks % 2 === 0 ? STONE : AIR, 0).then((why) => {
        if (why === null) floodClicksAccepted++;
      }, () => {});
      floodClicks++;
    }
    floodLoop(into, out);
    return true;
  };
  /** LR's part `phase`'s window [its start, the next's or the end), or null when it never started. */
  const revealWindow = (phase: number): { tS0: number; tS1: number } | null => {
    const t0 = revealTimes[phase]!;
    if (Number.isNaN(t0)) return null;
    const t1 = revealTimes[phase + 1]!;
    return { tS0: t0, tS1: Number.isNaN(t1) ? Number.POSITIVE_INFINITY : t1 };
  };
  /** LW's part `phase`'s window [its start, the next's or the end), or null when it never started. */
  const waterWindow = (phase: number): { tS0: number; tS1: number } | null => {
    const t0 = waterTimes[phase]!;
    if (Number.isNaN(t0)) return null;
    const t1 = waterTimes[phase + 1]!;
    return { tS0: t0, tS1: Number.isNaN(t1) ? Number.POSITIVE_INFINITY : t1 };
  };
  /** Segment `g` as it ran (`end` closes a window still open: the script ended inside it), or null before it started. */
  const xraySegment = (g: number, end: number): BenchXraySegment | null => {
    if (Number.isNaN(segAt(g, SEG_ON0)) && Number.isNaN(segAt(g, SEG_OFF0))) return null;
    const span = (k0: number, k1: number): { tS0: number; tS1: number } | null => {
      if (Number.isNaN(segAt(g, k0))) return null;
      return { tS0: segAt(g, k0), tS1: Number.isNaN(segAt(g, k1)) ? end : segAt(g, k1) };
    };
    const toggles = [segAt(g, SEG_TOGGLE0), segAt(g, SEG_TOGGLE1)].filter((t) => !Number.isNaN(t));
    const nanToZero = (v: number): number => (Number.isNaN(v) ? 0 : v);
    return {
      rd: segAt(g, SEG_RD),
      // A segment ended before its X-ray came on (the script ended in RD 16's fill) has no frame with it on.
      on: span(SEG_ON0, SEG_ON1) ?? { tS0: end, tS1: end },
      off: span(SEG_OFF0, SEG_OFF1),
      toggles,
      drawCallsMax: nanToZero(segAt(g, SEG_DRAWS)),
      vertexBytesMax: nanToZero(segAt(g, SEG_BYTES)),
      radius: nanToZero(segAt(g, SEG_RADIUS)),
    };
  };
  /**
   * One frame of the live legs at `tS`: whether a leg ends (settled or at its cap) and the next starts, or the script
   * ends (false); a live shot freezes on its event (`frozenLive`).
   */
  const liveStep = (tS: number, out: BenchPose): boolean => {
    if (live === null) return false;
    if (arrived && Number.isNaN(arrivedS)) arrivedS = tS;
    let next: LiveLeg | 0 = 0;
    // L9 ended: L10 starts.
    let toEdit = false;
    if (liveLeg === 0) next = 7;
    else if (liveLeg >= 7 && liveLeg <= 9) {
      const leg = liveLeg as LiveLeg;
      if (live.settled(leg) || tS - legStartS >= liveCap(leg)) {
        // apply-after: L7's end, before the undo.
        if (leg === 7 && o.shot === 'apply-after') {
          frozenLive = true;
          return true;
        }
        if (leg === 9) toEdit = true;
        else next = (leg + 1) as LiveLeg;
      }
    } else if (liveLeg < EDIT_LEG || liveLeg > FLOOD_LEG) return false;
    if (o.shot === 'apply-mid' && !Number.isNaN(l7StartS) && tS - l7StartS >= APPLY_MID_AFTER_S) frozenLive = true;
    if (o.shot === 'teleport' && !Number.isNaN(arrivedS) && tS - arrivedS >= TELEPORT_SHOT_AFTER_S) frozenLive = true;
    if (frozenLive) return true;
    livePose(out);
    if (next !== 0 || toEdit) {
      liveLeg = toEdit ? EDIT_LEG : next;
      legStartS = tS;
    }
    if (liveLeg === EDIT_LEG && !editStep(tS, out)) {
      // L10's flight ended: L11 follows when its hooks are bound (never after L10's time-out or a review scene).
      if (save === null || editTimedOut || review !== null) {
        liveLeg = DONE_LEG;
        return false;
      }
      liveLeg = SAVE_LEG;
      legStartS = tS;
      samplesFrom = save.samples();
      savePoint[0] = flightX;
      savePoint[1] = out.z;
    }
    if (liveLeg === SAVE_LEG && !saveStep(tS, out)) {
      // L11 ended: L12 follows when its hooks are bound (never after L11's time-out).
      if (paste === null || saveTimedOut) {
        liveLeg = DONE_LEG;
        return false;
      }
      liveLeg = PASTE_LEG;
      legStartS = tS;
    }
    if (liveLeg === PASTE_LEG && !pasteStep(tS, out)) {
      // L12 ended: L13 follows when its hooks are bound (never after an L12 time-out).
      if (caves === null || pasteTimedOut.length > 0) {
        liveLeg = DONE_LEG;
        return false;
      }
      liveLeg = CAVES_LEG;
      legStartS = tS;
    }
    if (liveLeg === CAVES_LEG && !caveStep(tS, out)) {
      // L13 ended: L14 follows when its hooks are bound (never after an L13 time-out), where L13 left the camera.
      if (xray === null || caveTimedOut.length > 0) {
        liveLeg = DONE_LEG;
        return false;
      }
      liveLeg = XRAY_LEG;
      legStartS = tS;
    }
    if (liveLeg === XRAY_LEG && !xrayStep(tS, out)) {
      // L14 ended: LW follows when its hooks are bound (SP7a spec §13.6), never on an L7-L14 unit page.
      if (water === null || unitLast === XRAY_LEG) {
        liveLeg = DONE_LEG;
        return false;
      }
      liveLeg = WATER_LEG;
      legStartS = tS;
    }
    if (liveLeg === WATER_LEG && !waterStep(tS, out)) {
      // LW ended: LR follows when its hooks are bound (SP7b spec §13.4; never after LW's time-out or on LW's unit page).
      if (revealHooks === null || waterTimedOut.length > 0 || unitLast === WATER_LEG) {
        liveLeg = DONE_LEG;
        return false;
      }
      liveLeg = REVEAL_LEG;
      legStartS = tS;
    }
    if (liveLeg === REVEAL_LEG && !revealStep(tS, out)) {
      // LR ended: L15 follows when its hooks are bound (SP7c spec §12.3; never after LR's time-out or on LR's unit page).
      if (floodHooks === null || revealTimedOut.length > 0 || unitLast === REVEAL_LEG) {
        liveLeg = DONE_LEG;
        return false;
      }
      liveLeg = FLOOD_LEG;
      legStartS = tS;
    }
    if (liveLeg === FLOOD_LEG && !floodStep(tS, out)) {
      liveLeg = DONE_LEG;
      return false;
    }
    writeRow(liveLeg, tS);
    if (next !== 0) startLeg(next, tS, out);
    return true;
  };

  /** A unit page's error (SP7d spec §6.2): published once, the script ended. */
  const unitFail = (error: string): null => {
    ended = true;
    errorPublished = true;
    o.publish.result({ route: 'bench=medium', error });
    return null;
  };
  /**
   * One frame of a unit page at `tS` (SP7d spec §6.2): the quiet-sim barrier (the camera left where it is), then the
   * unit from that frame (`unitFromS`): L0-L6 the timed script from the camera's place on its own clock; L7-L14 the
   * teleport to the timed script's end pose, held there once arrived until its disc is revealed (at most
   * `UNIT_START_MAX_S`), then the live legs from L7 as after L6; LW, LR and L15 their own legs from their first frame.
   * The RD wanted, or null once the unit ended or failed.
   */
  const unitPose = (tS: number, out: BenchPose): number | null => {
    const u = unit!;
    if (firstTickedS === null && (lastTicked?.() ?? null) !== null) firstTickedS = tS;
    if (unitFromS === Number.POSITIVE_INFINITY) {
      if (Number.isNaN(quietFromS)) quietFromS = tS;
      if (!simQuiet(lastTicked?.() ?? null, simPending?.() ?? 0)) {
        if (tS - quietFromS >= BENCH_QUIET.maxS) return unitFail(`the sim was not quiet within ${BENCH_QUIET.maxS} s`);
        writeRow(UNIT_WAIT, tS);
        return capped(BENCH_RD);
      }
      // The sim is quiet: the unit starts at this frame, from the camera's place.
      const hooked = u === 'L0-L6' || (u === 'L7-L14' ? live !== null : (u === 'LW' ? water : u === 'LR' ? revealHooks : floodHooks) !== null);
      if (!hooked) return unitFail(`the ${u} unit's hooks are not bound`);
      unitFromS = tS;
      start.x = out.x;
      start.z = out.z;
      if (u === 'L7-L14') {
        unitToStart = true;
        benchPose(BENCH_SECONDS, start, unitStart);
        live!.teleport(unitStart.x, unitStart.z).then((ok) => {
          if (ok) unitArrived = true;
          else teleportError = 'the teleport to the timed script\'s end pose did not move the camera';
        }, (e: unknown) => {
          teleportError = e instanceof Error ? `${e.name}: ${e.message}` : String(e);
        });
        writeRow(UNIT_WAIT, tS);
        return capped(BENCH_RD);
      }
      if (u !== 'L0-L6') {
        liveLeg = unitLast;
        legStartS = tS;
      }
    }
    if (u === 'L0-L6') {
      const uS = tS - unitFromS;
      if (uS >= BENCH_SECONDS) {
        ended = true;
        return null;
      }
      const r = benchPose(uS, start, out);
      writeRow(r.leg, tS);
      stepSounds(uS);
      return capped(r.rd);
    }
    if (unitToStart) {
      if (unitArrived) Object.assign(out, unitStart);
      if (!unitArrived || !live!.settled(9)) {
        if (teleportError !== null) return unitFail(`the L7-L14 unit's start: ${teleportError}`);
        if (tS - unitFromS >= UNIT_START_MAX_S) return unitFail(`the L7-L14 unit's start (the timed script's end pose) was not revealed within ${UNIT_START_MAX_S} s`);
        writeRow(UNIT_WAIT, tS);
        return capped(BENCH_RD);
      }
      // On the end pose with its disc revealed: L7 starts at this frame, as after L6.
      unitToStart = false;
      teleportError = null;
    }
    if (liveStep(tS, out)) return capped(scriptRd);
    ended = true;
    return null;
  };

  return {
    record,
    simRd: o.simRd === true,
    sound: o.sound === true,
    get rdClampedTo() {
      return rdMax < BENCH_RD ? rdMax : null;
    },
    get timedFromS() {
      return unit === null || unit === 'L0-L6' ? unitFromS : Number.POSITIVE_INFINITY;
    },
    bind(world) {
      lastTicked = world.lastTicked === undefined ? null : () => world.lastTicked!();
      simPending = world.simPending === undefined ? null : () => world.simPending!();
      rdMax = world.rdMax;
      heightAt = (x, z) => world.heightAt(x, z);
      live = world.live;
      edit = world.edit;
      save = world.save ?? null;
      paste = world.paste ?? null;
      caves = world.caves ?? null;
      xray = world.xray ?? null;
      water = world.water ?? null;
      revealHooks = world.reveal ?? null;
      floodHooks = world.flood ?? null;
      sound = world.sound ?? null;
      sceneHooks = { setTime: (h) => world.setTime(h), walk: (on) => world.walk(on) };
    },
    pose(tS, out, fogRd) {
      if (ended) return null;
      if (!started) {
        started = true;
        start.x = out.x;
        start.z = out.z;
      }
      if (unit !== null) return unitPose(tS, out);
      if (o.shot !== null && frozenAt < 0 && !frozenLive) frozenAt = freezeTime(o.shot, tS, fogRd, capped(BENCH_RD)) ?? -1;
      if (frozenAt < 0 && !frozenLive) {
        if (tS < BENCH_SECONDS) {
          const r = benchPose(tS, start, out);
          writeRow(r.leg, tS);
          stepSounds(tS);
          return capped(r.rd);
        }
        if (liveStep(tS, out) && !frozenLive) return capped(scriptRd);
        // The script ended: a live shot whose moment never came freezes here (the teleport failed, say); a review
        // scene that was not built publishes why instead of a shot of something else.
        if (!frozenLive) {
          if (o.shot === null) {
            ended = true;
            return null;
          }
          if (review !== null) {
            ended = true;
            o.publish.result({ route: 'bench=medium', error: sceneError ?? 'the review scene was not built' });
            return null;
          }
          frozenLive = true;
        }
      }
      if (frozenFrames >= SHOT_FRAMES) {
        ended = true;
        o.publish.shotReady();
        return null;
      }
      // `first` keeps the first view the page placed at the reveal.
      if (o.shot === 'first') {
        frozenFrames++;
        return capped(BENCH_RD);
      }
      let rd = BENCH_RD;
      // A review scene keeps its own pose.
      if (sceneFrozen) scenePose(out);
      else {
        if (frozenLive) livePose(out);
        else rd = benchPose(frozenAt, start, out).rd;
        // The shot's camera (rulings R9): the ground's height under the frozen pose, read once at the first frozen
        // frame and kept for the three; where it has no value (an unloaded column) the route's pose stays.
        if (frozenFrames === 0 && heightAt !== null) shotY = heightAt(Math.floor(out.x), Math.floor(out.z)) ?? Number.NaN;
        if (!Number.isNaN(shotY)) {
          out.y = shotY + BENCH_SHOT_ABOVE;
          out.pitch = BENCH_SHOT_PITCH;
        }
      }
      frozenFrames++;
      return capped(rd);
    },
    done(fixed) {
      ended = true;
      // A shot publishes no JSON: its script stopped early, and nothing may be drawn over the world. A unit page's
      // error was published already.
      if (o.shot !== null || errorPublished) return;
      let result: BenchResult | BenchError;
      try {
        const edits = Array.from({ length: saveAccepted }, (_, k) => ({ tPost: saveTimes[2 * k]!, tReply: saveTimes[2 * k + 1]! }));
        result = summarizeBench(
          record, fixed, teleportError, { hoverAccepted, streamingRefused, timedOut: editTimedOut ? ['L10'] : [] },
          { samplesFrom, parts: [...saveParts], edits, flushes: [...flushLog], timedOut: saveTimedOut ? ['L11'] : [] },
          {
            parts: [...pasteParts], ops: [...pasteOps], log: paste?.log() ?? NO_PASTE_LOG, poolsBefore, poolsAfter,
            timedOut: [...pasteTimedOut], stoppedBy: pasteStopped,
          },
          {
            find: caveFind, routeBlocks: Math.max(0, route.length / 3 - 1), routeKinds: { ...routeKinds },
            walk: Number.isNaN(caveTimes[2]!) ? null : { tS0: caveTimes[2]!, tS1: Number.isNaN(caveTimes[3]!) ? Number.POSITIVE_INFINITY : caveTimes[3]! },
            cullOff: Number.isNaN(caveTimes[3]!) ? null : { tS0: caveTimes[3]!, tS1: Number.isNaN(caveTimes[4]!) ? Number.POSITIVE_INFINITY : caveTimes[4]! },
            timedOut: [...caveTimedOut], stoppedBy: caveStopped,
          },
          {
            edit: BENCH_XRAY_SCRIPT.edit, rd12: xraySegment(SEG_RD12, Number.POSITIVE_INFINITY), biome: xraySegment(SEG_BIOME, Number.POSITIVE_INFINITY),
            rd16: xraySegment(SEG_RD16, Number.POSITIVE_INFINITY),
            applyRefillMs: Number.isNaN(xrayTimes[3]!) ? null : xrayTimes[3]!,
            mapOpenS: Number.isNaN(xrayTimes[4]!) ? null : xrayTimes[4]!, timedOut: [...xrayTimedOut],
          },
          {
            arriveMs: Number.isNaN(waterTimes[LW_FAST]!) ? null : (waterTimes[LW_FAST]! - waterTimes[LWT_START]!) * 1000,
            fast: waterWindow(LW_FAST), fancy: waterWindow(LW_FANCY), under: waterWindow(LW_UNDER),
            toggles: [waterTimes[LW_FAST]!, waterTimes[LW_FANCY]!].filter((t) => !Number.isNaN(t)),
            fluidSlots: Number.isNaN(fluidSlots) ? null : fluidSlots, timedOut: [...waterTimedOut], teleportError: waterError,
          },
          {
            refillMs: Number.isNaN(revealTimes[LR_HOVER]!) ? null : (revealTimes[LR_HOVER]! - revealTimes[LRT_START]!) * 1000,
            hover: revealWindow(LR_HOVER), fly: revealWindow(LR_FLY), simDistance: Number.isNaN(revealSim) ? null : revealSim,
            timedOut: [...revealTimedOut], teleportError: revealError,
          },
          {
            refillMs: Number.isNaN(floodTimes[L15_PASTE]!) ? null : (floodTimes[L15_PASTE]! - floodTimes[L15_START]!) * 1000,
            flood: Number.isNaN(floodTimes[L15_FLOOD]!) ? null : {
              tS0: floodTimes[L15_FLOOD]!, tS1: Number.isNaN(floodTimes[L15_END]!) ? Number.POSITIVE_INFINITY : floodTimes[L15_END]!,
            },
            tickWindowP95Max: Number.isNaN(floodTickMax) ? null : floodTickMax, busy: floodBusy, deferredMax: floodDeferredMax,
            posts: floodPostsSeen - floodPosts0,
            issues: floodIssues, simDropped: floodDropped,
            samples: Number.isNaN(floodSamples[0]!) || Number.isNaN(floodSamples[1]!) ? null : { from: floodSamples[0]!, to: floodSamples[1]! },
            rimRefused: floodRimRefused, clicksRefused: floodClicks - floodClicksAccepted, timedOut: [...floodTimedOut], teleportError: floodError,
          },
          soundRun(),
        );
        // A unit page's JSON names its unit (SP7d spec §6.2); the whole script's keeps `unit: null`.
        if (unit !== null) result = { ...result, unit, quiet: { waitS: unitFromS - quietFromS, firstTickedS } };
      } catch (e) {
        result = { route: 'bench=medium', error: e instanceof Error ? e.stack ?? e.message : String(e) };
      }
      o.publish.result(result);
    },
    fail(error) {
      if (ended) return;
      ended = true;
      o.publish.result({ route: 'bench=medium', error });
    },
    flushed(f) {
      flushLog.push(f);
    },
    flushPosted() {
      tickEdit(true);
    },
    autosaveTicked() {
      tickEdit(false);
    },
  };
}

// ---------------------------------------------------------------- the route

declare global {
  interface Window {
    /**
     * The bench's JSON once the script has run, or `{ error }` (read by measureChrome.ts over CDP); `shotReady` turns
     * true once a `&shot=` frame is on screen.
     */
    __wiBench?: { result: BenchResult | BenchError | null; shotReady?: boolean };
    /** The enter bench's setup (`{ worldId, pose }`) or end (`{ ended: true }`) page once done, or `{ error }`. */
    __wiEnter?: EnterSetup | { readonly ended: true } | { readonly error: string };
    /** An `?enterBench=1` world load's figures at its reveal (`worldPage.ts`), or `{ error }` when it did not reveal. */
    __wiEnterResult?: EnterResult | { readonly error: string };
  }
}

/**
 * `&sim=rd` (SP7b spec §13.4; plan): the bench's reveal manager runs with its simulation distance at the RD (12), for
 * §13.4's worst case, recorded once. Bench only: the world route never reads it.
 */
export const benchSimRd = (query: URLSearchParams): boolean => query.get('sim') === 'rd';

/** `&sound=1` (SP8c1 spec §9): the bench sounds, muted in the browser by measureChrome. Silent by default. */
export const benchSound = (query: URLSearchParams): boolean => query.get('sound') === '1';

/** The route's query: the given `workers` and `renderer`, RD 12, no position (the spawn), no capture mode. */
export function benchQuery(query: URLSearchParams): WorldQuery {
  const q = parseWorldQuery(query);
  return { at: null, y: null, yaw: null, pitch: null, rd: BENCH_RD, workers: q.workers, renderer: q.renderer, shot: false, time: null, world: null, enterBench: false, db: null };
}

/** The route's `#` hash: seed 42, the default profile, no patch. */
export function benchHash(): string {
  return `#${encodeMapState({ ...DEFAULT_MAP_STATE, seed: BENCH_SEED, profile: BENCH_PROFILE, patch: {} })}`;
}

const browserName = (): string => (/firefox/i.test(navigator.userAgent) ? 'firefox' : /chrome/i.test(navigator.userAgent) ? 'chrome' : 'browser');

/** The status line and, at the end, the "Download JSON" button, over the world (none for a shot). */
function benchPanel(): { say(s: string): void; done(result: BenchResult | BenchError): void } {
  const panel = el('div', 'flight-panel');
  panel.id = 'bench-panel';
  panel.style.cssText = 'position:fixed;left:8px;top:8px;z-index:3;display:flex;gap:8px;align-items:center;padding:4px 8px;'
    + 'background:rgba(15,22,41,.85);border-radius:4px;font:13px/1.4 system-ui,sans-serif;color:#e0e0e0';
  const status = el('span', '', 'Bench: loading the world…');
  panel.append(status);
  document.body.append(panel);
  const say = (s: string): void => { status.textContent = `Bench: ${s}`; };
  return {
    say,
    done(result) {
      if ('error' in result) say(`failed: ${result.error}`);
      else say(`done: stream frame p95 ${result.stream.frames.p95} ms, over 33 ms ${result.stream.frames.over33}, draw calls max ${result.stream.drawCalls.max}`);
      const download = el('button', '', 'Download JSON');
      download.id = 'bench-download';
      download.type = 'button';
      download.addEventListener('click', () => {
        const url = URL.createObjectURL(new Blob([`${JSON.stringify(result, null, 2)}\n`], { type: 'application/json' }));
        const a = el('a');
        a.href = url;
        // The user names the GPU when sending it (spec §8.4).
        a.download = `bench-${browserName()}.json`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 10_000);
      });
      panel.append(download);
    },
  };
}

/**
 * Mounts `?bench=medium` in `app`: the world page with the driver as its bench hook, running one unit alone with
 * `&legs=` (SP7d spec §6.2). A load that fails, an unknown `&shot=`, a `&legs=` that is not one unit, or `&legs=` with a
 * shot publishes `{ route, error }`, so measureChrome stops at once instead of polling for 15 minutes.
 */
export async function mountBenchRoute(app: HTMLElement, query: URLSearchParams): Promise<void> {
  const shotText = query.get('shot');
  const shot = shotText === null ? null : (BENCH_SHOTS as readonly string[]).includes(shotText) ? (shotText as BenchShot) : undefined;
  const panel = shot === null ? benchPanel() : null;
  let published = false;
  const publish: BenchPublish = {
    result(r) {
      published = true;
      window.__wiBench = { ...window.__wiBench, result: r };
      panel?.done(r);
    },
    shotReady() {
      window.__wiBench = { result: window.__wiBench?.result ?? null, shotReady: true };
    },
  };
  if (shot === undefined) {
    publish.result({ route: 'bench=medium', error: `unknown shot ${shotText}; one of ${BENCH_SHOTS.join(', ')}` });
    return;
  }
  const legs = parseBenchLegs(query.get('legs'));
  if (legs !== null && typeof legs === 'object') {
    publish.result({ route: 'bench=medium', error: legs.error });
    return;
  }
  if (legs !== null && shot !== null) {
    publish.result({ route: 'bench=medium', error: '&legs= is not taken with &shot=' });
    return;
  }
  const driver = createBenchDriver({ shot, publish, simRd: benchSimRd(query), legs, sound: benchSound(query) });
  const { mountWorldPage } = await import('./worldPage');
  // The legs after the timed script at their caps: the live legs, L10, L11 (its hover included), L12 (its fill included),
  // L13, L14, LW, LR and L15.
  const liveS = BENCH_LIVE_LEGS.reduce((t, l) => t + l.seconds, 0) + BENCH_EDIT_LEG.seconds + BENCH_SAVE_LEG.seconds
    + BENCH_PASTE.fillMaxS + BENCH_PASTE_LEG.seconds + BENCH_CAVES_LEG.seconds + BENCH_XRAY_LEG.seconds + BENCH_WATER_LEG.seconds
    + BENCH_REVEAL_LEG.seconds + BENCH_FLOOD_LEG.seconds;
  panel?.say(legs !== null
    ? `waiting for a quiet sim, then running the ${legs} unit alone (${BENCH_UNIT_LEGS[legs].join(', ')}) after the reveal (keep this tab in front)…`
    : `running the ${BENCH_SECONDS} s script, then the live, edit, save, paste, cave, X-ray, water, reveal and flood legs (up to ${liveS} s more) after the reveal (keep this tab in front)…`);
  const page = await mountWorldPage(app, benchQuery(query), benchHash(), { hud: false, overlay: false, bench: driver });
  if (page.state !== 'revealed' && !published) publish.result({ route: 'bench=medium', error: `the world did not load (page ${page.state})` });
}

// ---------------------------------------------------------------- the enter bench (SP5b spec §6.2, D28)

/** The saved pose beside the spawn (plan): the eye at y 120, yaw 45, pitch −20, flying at the default speed. */
export const ENTER_POSE = { y: 120, yaw: 45, pitch: -20 } as const;
/** The heavy save's disc: every column within RD 12 + 3 of the pose's column. */
export const ENTER_DISC_RD = BENCH_RD + 3;
/** Every column's sparse entries, in one section (fmt 0). */
export const ENTER_SPARSE = 64;
/** The columns (seeded) that also hold one full section of 4,096 entries at another `sy` (fmt 1; ruling P20). */
export const ENTER_DENSE_COLUMNS = 16;
/** The pairs, each load a fresh page load, in `enterOrder`; the first pair (the cold cache) is discarded. */
export const ENTER_PAIRS = 6;
/**
 * The entries' sections: the world's top two, above the terrain, and every entry air. The (b) world then draws exactly
 * as the (a) one while its open reads, decodes and loads the whole save: the two differ only in persistence (§6.2).
 */
const ENTER_SPARSE_SY = SECTIONS - 2;
const ENTER_DENSE_SY = SECTIONS - 1;
/** The heavy save's seed: the same columns, entries and dense columns every run. */
const ENTER_SAVE_SEED = 42;

/** The saved pose: the eye's x, y, z and the view's degrees (ruling P42). */
export interface EnterPose {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw: number;
  readonly pitch: number;
}

/** What the setup page publishes as `window.__wiEnter`. */
export interface EnterSetup {
  readonly worldId: string;
  readonly pose: EnterPose;
}

/**
 * One world load's figures, ms: `revealMs` as the bench's (`BenchFixed.load.revealMs`, from the page's mount to its
 * reveal) and, for a saved world, the connection's open, the `load`'s round trip and the sim's decode in it (null on an
 * unsaved load).
 */
export interface EnterResult {
  readonly revealMs: number | null;
  readonly idbOpenMs: number | null;
  readonly loadMs: number | null;
  readonly decodeMs: number | null;
}

/** One pair: (a) the unsaved load and (b) the saved one, whichever ran first (`enterOrder`). */
export interface EnterPair {
  readonly unsaved: EnterResult;
  readonly saved: EnterResult;
}

/** A pair's leg: (a) `unsaved` or (b) `saved`, the keys of `EnterPair` and of `enterPaths`. */
export type EnterLeg = 'unsaved' | 'saved';

/**
 * Pair `i`'s legs in the order they load (§6.2): (a) then (b) in the even pairs, (b) then (a) in the odd ones, so a
 * drift of the machine's clock over the run weighs on both legs alike. Mirrored by measureChrome's `enterOrder`.
 */
export function enterOrder(i: number): readonly [EnterLeg, EnterLeg] {
  return i % 2 === 0 ? ['unsaved', 'saved'] : ['saved', 'unsaved'];
}

/** The enter cell's JSON (`enter-<gpu>-<browser>.json`; measureChrome's `enterSummary` is its pinned mirror). */
export interface EnterSummary {
  readonly route: 'bench=enter';
  readonly pairs: EnterPair[];
  /** The pairs the medians read: all but the first. */
  readonly kept: number;
  /** Each pair's (b) / (a) `revealMs`, the first included; null where either is missing or (a) is not positive. */
  readonly pairRatios: (number | null)[];
  /** `G1.enter`: the median of the kept pairs' `pairRatios`; null without any. */
  readonly enterRatio: number | null;
  readonly medianUnsavedMs: number | null;
  readonly medianSavedMs: number | null;
  /** The kept (b) loads' medians (recorded, not gated). */
  readonly idbOpenMs: number | null;
  readonly loadMs: number | null;
  readonly decodeMs: number | null;
  /** A new world from the start screen (Task 20's leg); null while it is not measured. */
  readonly newWorldRevealMs: number | null;
  readonly shaderCache: string;
  readonly gpu: string;
  /** The WebGL renderer string (ruling P42: G1.enter's shape check reads it). */
  readonly renderer: string | null;
}

/**
 * The heavy save (§6.2) of `world` at `pose`, written at `now` (its state's `updated`): every column of the RD 12 + 3
 * disc around the pose's column with `ENTER_SPARSE` air entries at seeded indices in section 22, and
 * `ENTER_DENSE_COLUMNS` seeded columns also with section 23 full of air, each encoded with the world's genKey; the
 * columns in colKey order. The state holds the pose, flying at the default speed; there is no history.
 */
export function enterSaveDump(world: WorldRecord, pose: EnterPose, now: number): WorldDump {
  const key = parseHex64(world.genKey);
  const air = blockValue(AIR);
  const cx0 = chunkCoord(pose.x);
  const cz0 = chunkCoord(pose.z);
  const disc = discOffsets(ENTER_DISC_RD);
  const rand = splitmix32(ENTER_SAVE_SEED);
  // The dense columns: the first ENTER_DENSE_COLUMNS of a seeded partial shuffle of the disc.
  const order = disc.map((_, i) => i);
  for (let i = 0; i < ENTER_DENSE_COLUMNS; i++) {
    const j = i + (rand() % (order.length - i));
    [order[i], order[j]] = [order[j]!, order[i]!];
  }
  const dense = new Set(order.slice(0, ENTER_DENSE_COLUMNS));
  const cols = disc.map(([dx, dz], i) => {
    const picked = new Set<number>();
    while (picked.size < ENTER_SPARSE) picked.add(rand() % SECTION_VOXELS);
    const n = ENTER_SPARSE + (dense.has(i) ? SECTION_VOXELS : 0);
    const sy = new Uint8Array(n);
    const idx = new Uint16Array(n);
    const value = new Uint32Array(n).fill(air);
    let k = 0;
    for (const v of picked) {
      sy[k] = ENTER_SPARSE_SY;
      idx[k++] = v;
    }
    for (; k < n; k++) {
      sy[k] = ENTER_DENSE_SY;
      idx[k] = k - ENTER_SPARSE;
    }
    return { key: colKey(cx0 + dx, cz0 + dz), bytes: encodeColumnDiff({ sy, idx, value }, key) };
  });
  cols.sort((a, b) => a.key - b.key);
  const state = {
    ...newState(world.id, STATE_BOUNDS),
    updated: now,
    player: { x: pose.x, y: pose.y, z: pose.z, yaw: pose.yaw, pitch: pose.pitch, mode: 'fly' as const, speed: DEFAULT_SPEED },
  };
  return { world, state, history: null, cols };
}

/** (a) and (b)'s paths (§6.2): the unsaved world at the pose and the saved one in `BENCH_DB`, both at RD 12; `&auto=1` when self-driving. */
export function enterPaths(s: EnterSetup, auto: boolean): { unsaved: string; saved: string } {
  const p = s.pose;
  const tail = auto ? '&auto=1' : '';
  return {
    unsaved: `/?at=${p.x},${p.z}&y=${p.y}&yaw=${p.yaw}&pitch=${p.pitch}&rd=${BENCH_RD}&enterBench=1${tail}`,
    saved: `/?world=${encodeURIComponent(s.worldId)}&rd=${BENCH_RD}&enterBench=1&db=${BENCH_DB}${tail}`,
  };
}

/** The self-driving form's pages: its setup, its end and its result. */
export const ENTER_AUTO_SETUP_PATH = '/?bench=enter&auto=1';
const ENTER_AUTO_END_PATH = '/?bench=enter&phase=end&auto=1';
const ENTER_AUTO_RESULT_PATH = '/?bench=enter&phase=result&auto=1';

/** The median of `values`, or null for none (an even count: the mean of the middle two). */
function medianOf(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const v = [...values].sort((a, b) => a - b);
  const m = v.length >> 1;
  return v.length % 2 === 1 ? v[m]! : (v[m - 1]! + v[m]!) / 2;
}

const finiteOf = (values: readonly (number | null)[]): number[] => values.filter((v): v is number => v !== null && Number.isFinite(v));

/** Pair `p`'s (b) / (a) `revealMs`, or null without both or with (a) not positive. */
function pairRatio(p: EnterPair): number | null {
  const a = p.unsaved.revealMs;
  const b = p.saved.revealMs;
  return a === null || b === null || !Number.isFinite(a) || !Number.isFinite(b) || a <= 0 ? null : b / a;
}

/**
 * The enter cell's JSON (§6.2): over the pairs after the first (the cold cache), `enterRatio` the median of the pairs'
 * ratios (b) / (a), and the legs' medians. A pinned mirror of measureChrome's `enterSummary` (tools cannot import
 * `src/`; ruling P19): `bench.test.ts` feeds both the same pairs and expects equal JSON.
 */
export function summarizeEnter(
  pairs: readonly EnterPair[],
  o: { readonly gpu: string; readonly renderer: string | null; readonly shaderCache: string; readonly newWorldRevealMs: number | null },
): EnterSummary {
  const kept = pairs.slice(1);
  const medianUnsavedMs = medianOf(finiteOf(kept.map((p) => p.unsaved.revealMs)));
  const medianSavedMs = medianOf(finiteOf(kept.map((p) => p.saved.revealMs)));
  const pairRatios = pairs.map(pairRatio);
  return {
    route: 'bench=enter',
    pairs: pairs.map((p) => ({ unsaved: { ...p.unsaved }, saved: { ...p.saved } })),
    kept: kept.length,
    pairRatios,
    enterRatio: medianOf(finiteOf(pairRatios.slice(1))),
    medianUnsavedMs,
    medianSavedMs,
    idbOpenMs: medianOf(finiteOf(kept.map((p) => p.saved.idbOpenMs))),
    loadMs: medianOf(finiteOf(kept.map((p) => p.saved.loadMs))),
    decodeMs: medianOf(finiteOf(kept.map((p) => p.saved.decodeMs))),
    newWorldRevealMs: o.newWorldRevealMs,
    shaderCache: o.shaderCache,
    gpu: o.gpu,
    renderer: o.renderer,
  };
}

/** The GPU a renderer string names: the Iris Xe, an NVIDIA RTX, or unknown (a masked or software renderer). */
export function gpuOfRenderer(renderer: string): 'iris' | 'rtx' | 'unknown' {
  if (/\b(?:Iris|Xe)\b/i.test(renderer)) return 'iris';
  if (/\b(?:NVIDIA|RTX)\b/i.test(renderer)) return 'rtx';
  return 'unknown';
}

/**
 * The self-driving form's state in `sessionStorage` (plan): the next step, the page that step loads (`path`, final
 * review GOV-6) and the loads' figures so far.
 */
export const ENTER_AUTO_KEY = 'wi.enterAuto';

interface EnterAutoState {
  readonly step: number;
  readonly path: string;
  readonly setup: EnterSetup;
  readonly results: EnterResult[];
}

/**
 * The self-driving form's storage, navigation and page (`sessionStorage`, `location.assign` and `location.pathname +
 * location.search` in the page; fakes in tests).
 */
export interface EnterAutoIo {
  readonly storage: Pick<Storage, 'getItem' | 'setItem'> | null;
  assign(url: string): void;
  here(): string;
}

function readAuto(io: EnterAutoIo): EnterAutoState | null {
  try {
    const text = io.storage?.getItem(ENTER_AUTO_KEY) ?? null;
    if (text === null) return null;
    const v = JSON.parse(text) as Partial<EnterAutoState> | null;
    if (v === null || typeof v !== 'object' || typeof v.step !== 'number' || typeof v.path !== 'string' || !Array.isArray(v.results) || typeof v.setup?.worldId !== 'string') return null;
    return v as EnterAutoState;
  } catch {
    return null;
  }
}

function writeAuto(io: EnterAutoIo, s: EnterAutoState): void {
  if (io.storage === null) throw new Error('sessionStorage is not available in this browser window');
  io.storage.setItem(ENTER_AUTO_KEY, JSON.stringify(s));
}

/** The world load at `step` (0-11: pair `step >> 1`'s legs in `enterOrder`), then the end page. */
function enterAutoUrl(setup: EnterSetup, step: number): string {
  if (step >= 2 * ENTER_PAIRS) return ENTER_AUTO_END_PATH;
  return enterPaths(setup, true)[enterOrder(step >> 1)[step & 1]];
}

/** The setup page's end under `&auto=1`: the state stored, then the first (a) load. */
export function enterAutoStart(io: EnterAutoIo, setup: EnterSetup): void {
  const path = enterAutoUrl(setup, 0);
  writeAuto(io, { step: 0, path, setup, results: [] });
  io.assign(path);
}

/** A path and query as the page's location reads them (`pathname + search`, its query percent-encoded the same way). */
const pageOf = (url: string): string => {
  const u = new URL(url, 'http://page.invalid/');
  return u.pathname + u.search;
};

/**
 * A revealed `enterBench=1&auto=1` load: its figures stored and the next page loaded. False, navigating nowhere, when
 * no self-driving run is waiting for a load (no state, or every load recorded). False too, recording nothing, when the
 * page is not the one the step loads (an F5 or Back after the step's record, or a duplicated tab, which copies
 * `sessionStorage`): the step's page is loaded instead, so no later pair's legs are swapped (final review GOV-6). A
 * page of the step's own leg is recorded as that leg's load, whichever step first loaded it (one leg's pages share a
 * URL), so the pairs still hold an (a) and a (b) each.
 */
export function enterAutoRecorded(io: EnterAutoIo, r: EnterResult): boolean {
  const s = readAuto(io);
  if (s === null || s.step >= 2 * ENTER_PAIRS) return false;
  if (pageOf(io.here()) !== pageOf(s.path)) {
    io.assign(s.path);
    return false;
  }
  const path = enterAutoUrl(s.setup, s.step + 1);
  writeAuto(io, { step: s.step + 1, path, setup: s.setup, results: [...s.results, r] });
  io.assign(path);
  return true;
}

/** The end page's end under `&auto=1`: the result page. */
export function enterAutoEnded(io: EnterAutoIo): void {
  io.assign(ENTER_AUTO_RESULT_PATH);
}

/**
 * The result page's JSON: `summarizeEnter` over the stored loads, the GPU read from the renderer string, the cache
 * unknown (the browser's own) and no new-world leg; null until every load is recorded.
 */
export function enterAutoJson(
  io: EnterAutoIo,
  env: { readonly renderer: string | null; readonly userAgent: string },
): (EnterSummary & { readonly measuredBy: string; readonly userAgent: string }) | null {
  const s = readAuto(io);
  if (s === null || s.results.length < 2 * ENTER_PAIRS) return null;
  const pairs = Array.from({ length: ENTER_PAIRS }, (_, i): EnterPair => {
    const order = enterOrder(i);
    return { unsaved: s.results[2 * i + order.indexOf('unsaved')]!, saved: s.results[2 * i + order.indexOf('saved')]! };
  });
  const summary = summarizeEnter(pairs, { gpu: gpuOfRenderer(env.renderer ?? ''), renderer: env.renderer, shaderCache: 'unknown', newWorldRevealMs: null });
  return { ...summary, measuredBy: 'bench=enter&auto=1', userAgent: env.userAgent };
}

/** The page's `sessionStorage` (null when the accessor throws) and its navigation. */
function browserAutoIo(): EnterAutoIo {
  let storage: Storage | null = null;
  try {
    storage = window.sessionStorage;
  } catch {
    storage = null;
  }
  return { storage, assign: (url) => location.assign(url), here: () => location.pathname + location.search };
}

/** The unmasked WebGL renderer string of a fresh webgl2 context, as measureChrome's probe reads it; null without one. */
function probeRenderer(): string | null {
  const gl = document.createElement('canvas').getContext('webgl2');
  if (gl === null) return null;
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  return String(gl.getParameter(ext === null ? gl.RENDERER : ext.UNMASKED_RENDERER_WEBGL));
}

/**
 * After an `?enterBench=1` world load settles (`main.ts`): a load that did not reveal publishes `{ error }`, so
 * measureChrome stops at once; a revealed one under `&auto=1` stores its figures and loads the next page. Without
 * `auto` nothing navigates.
 */
export function enterLoaded(revealed: boolean, auto: boolean): void {
  if (!revealed) {
    window.__wiEnterResult = { error: 'the world did not load' };
    return;
  }
  const r = window.__wiEnterResult;
  if (auto && r !== undefined && !('error' in r)) enterAutoRecorded(browserAutoIo(), r);
}

const errorOf = (e: unknown): string => (e instanceof Error ? e.message : String(e));

/**
 * The setup's saved world: `BENCH_DB` deleted, then the world of the route's seed and profile at `ENTER_POSE` beside
 * the spawn, with the heavy save, in one write; the connection closed before the first world load opens its own.
 */
async function writeEnterSave(): Promise<EnterSetup> {
  const [{ newWorldRecord }, { createGenContext }, { findSpawn }] = await Promise.all([
    import('./worldPage'), import('../../gen/context'), import('../../gen/column/spawn'),
  ]);
  const session = openMapSession({ ...DEFAULT_MAP_STATE, seed: BENCH_SEED, profile: BENCH_PROFILE, patch: {} }, cryptoSeed).state;
  const spawn = findSpawn(createGenContext(session.seed, session.params));
  const pose: EnterPose = { x: spawn.x, y: ENTER_POSE.y, z: spawn.z, yaw: ENTER_POSE.yaw, pitch: ENTER_POSE.pitch };
  const world = newWorldRecord(crypto.randomUUID(), 'Enter bench', session, Date.now());
  const dump = enterSaveDump(world, pose, Date.now());
  await deleteIdb(BENCH_DB);
  const kv = await openIdbKV(BENCH_DB);
  try {
    const w = await createSaves(kv).writeAll(dump);
    if (w.status !== 'complete') throw new Error(`the saved world could not be written to ${BENCH_DB}: ${w.status} (${w.errorName ?? 'no error name'})`);
  } finally {
    kv.close();
  }
  return { worldId: world.id, pose };
}

/** The enter bench's status line and, on the result page, its "Download JSON" button. */
function enterPanel(app: HTMLElement): { say(s: string): void; offer(name: string, text: string): void } {
  const panel = el('div', 'flight-panel');
  panel.id = 'enter-panel';
  panel.style.cssText = 'display:flex;gap:8px;align-items:center;padding:4px 8px;margin:8px;'
    + 'background:rgba(15,22,41,.85);border-radius:4px;font:13px/1.4 system-ui,sans-serif;color:#e0e0e0';
  const status = el('span', '', 'Enter bench: starting…');
  panel.append(status);
  app.replaceChildren(panel);
  return {
    say: (s) => { status.textContent = `Enter bench: ${s}`; },
    offer(name, text) {
      const download = el('button', '', 'Download JSON');
      download.id = 'enter-download';
      download.type = 'button';
      download.addEventListener('click', () => downloadText(name, text));
      panel.append(download);
    },
  };
}

/**
 * Mounts `?bench=enter` in `app` (§6.2): the setup page (`window.__wiEnter = { worldId, pose }`), `&phase=end`
 * (`BENCH_DB` deleted, `{ ended: true }`) or, under `&auto=1`, `&phase=result` (the JSON offered for download). A
 * failure publishes `{ error }`, so measureChrome stops at once. Only `&auto=1` navigates by itself.
 */
export async function mountEnterBench(app: HTMLElement, query: URLSearchParams): Promise<void> {
  const auto = query.get('auto') === '1';
  const phase = query.get('phase');
  const panel = enterPanel(app);
  try {
    if (phase === 'end') {
      panel.say(`deleting ${BENCH_DB}…`);
      await deleteIdb(BENCH_DB);
      window.__wiEnter = { ended: true };
      panel.say(`done: ${BENCH_DB} deleted`);
      if (auto) enterAutoEnded(browserAutoIo());
      return;
    }
    if (phase === 'result') {
      const json = auto ? enterAutoJson(browserAutoIo(), { renderer: probeRenderer(), userAgent: navigator.userAgent }) : null;
      if (json === null) throw new Error(`no self-driving run to show: open ${ENTER_AUTO_SETUP_PATH}`);
      const ratio = json.enterRatio === null ? 'n/a' : json.enterRatio.toFixed(3);
      panel.say(`done: enterRatio ${ratio}, median (a) ${json.medianUnsavedMs} ms, median (b) ${json.medianSavedMs} ms`);
      panel.offer(`enter-${json.gpu}-${browserName()}.json`, `${JSON.stringify(json, null, 2)}\n`);
      return;
    }
    if (phase !== null) throw new Error(`unknown phase ${phase}; end or result`);
    panel.say(`writing the saved world to ${BENCH_DB}…`);
    const setup = await writeEnterSave();
    window.__wiEnter = setup;
    panel.say(`ready: world ${setup.worldId} at ${setup.pose.x}, ${setup.pose.y}, ${setup.pose.z}`);
    if (auto) enterAutoStart(browserAutoIo(), setup);
  } catch (e) {
    window.__wiEnter = { error: errorOf(e) };
    panel.say(`failed: ${errorOf(e)}`);
  }
}
