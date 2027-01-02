import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { canonicalJSON } from '../../src/core/params/canonical';
import { applyPatch } from '../../src/core/params/kit';
import { resolveProfile } from '../../src/core/params/profiles';
import { SCHEMA } from '../../src/core/params/schema';
import { allGoldenKeys } from '../../src/metrics/sp2aGoldens';
import { BIOME_SIZE_SCALE } from '../../src/ui/map/biomeSize';
import { decodeMapState, DEFAULT_MAP_STATE, encodeMapState, type MapState } from '../../src/ui/map/mapState';
import { presetText } from '../../src/ui/presets/presetFile';
import { segmentText } from '../../src/ui/crossSection/model';
import { RULE_WAITING, ruleSuffix, sliceRgba, sliceSummary, VOXEL_COLORS, voxelLegend, voxelReadout, voxelRgb } from '../../src/ui/crossSection/voxels';
import { WATER_SOURCE } from '../../src/world/blocks/fluid';
import { AIR, BEDROCK, GRASS_BLOCK, ICE, SNOW_BLOCK, STONE } from '../../src/world/blocks/index';
import { SLICE_SAMPLES, sliceIndex } from '../../src/workers/protocol';
import { DEFAULT_DENSITY_TREE } from '../../src/core/params/defaultTrees';
import type { Segment } from '../../src/metrics/crossSection';
import { checkLeafCandidate, issueText } from '../../src/ui/inspector/editorModel';
import { parseTree, printTree } from '../../src/ui/inspector/jsonText';
import { densityLayout } from '../../src/ui/inspector/model';
import {
  clampCentre, formatSliceValue, histogramLabels, hoverLineText, sliceAxisLabels, sliceGeometryOf, sliceHoverText, sliceStats, sliceStatusText,
  type SliceShown,
} from '../../src/ui/inspector/sliceModel';
import { screenToWorld } from '../../src/ui/map/viewMath';
import { DRAFT_PRESETS, presetReviewSite, REVIEW_SITES, siteLine } from '../harness/reviewSlices';
import { ISLAND_RUN_MIN_BOTTOM } from '../../src/core/constants';
import { biomeColor, biomeFamily, SURFACE_BIOMES } from '../../src/gen/biomes/registry';
import { sp3eWindow, WINDOW_PRESETS } from '../../src/metrics/sp3eGoldens';
import { profileOptions } from '../../src/ui/map/toolbar';
import {
  BIOME_RGB, biomePixels, brokenIslandsJson, canonicalJson, clickCentre, crossPixels, distinctColours, freshSlice, goldenCount, groundTopRow, hoverAgrees, ignoredLog,
  ISLAND_MIN_BOTTOM_Y, islandOverGround, islandsFloorOk, issueLineOk, mapHash, MOUNTAIN_LINE, mountainSummaryOk, oceanAndLandOk, parseArgs, parseSegment, parseSliceReadout,
  parseSliceStats, presetCentre, presetLine, PRESET_MAP, PRESET_SHOTS, PRESET_TOP_MIN, presetProblems, presetState, presetSummaryOk, readMapHash, READY_PROFILES,
  RULE_SAMPLE, sameJson, selftestAllMatch, KV_CONTRACT_CASES, KV_SELFTEST_DONE, kvSelftestPassed, SIZE_7, SIZE_8, SKY_RGB, sliceCellPoint, sliceColumn, SMOKE_PRESETS, SMOKE_STEPS, SQUARE_RGB, squareLabels, START, stepId,
  summaryTopMax, surfaceWaterSamples, timesText, VIEWPORT, viewportForDrawer, voxelLegendLabels, voxelReadoutOk, voxelRuleId, voxelSummaryOk, WATER_RGB, waterPixel, type MapUrlState,
  type SmokePreset, pageBands, PAGE_BAND_PX, repeatedBands, MUTE_ARGS, smokeWav, SOUNDS_MADE_MS, pixelDiffShare, SWIFTSHADER_ARGS, START_SEED_7_HASH, PARITY_VIEW, PARITY_WATER_VIEW, PARITY_VIEWS, WORLD_RD, worldMeshQuery, PARITY_TOL, PARITY_MAX_SHARE, leaveGuardLog,
  expectedRenderer, HUD_POLL_MS, hudMoved, hudOnce, parseHud, STREAM_HOLD_MS, STREAM_MIN_MOVE, STREAM_RD, STREAM_RD_MS, STREAM_REVEAL_MS, STREAM_RUNS, streamQuery,
  type HudRead,
  LANDING_ABOVE as SMOKE_LANDING_ABOVE, LANDING_MAX_Y as SMOKE_LANDING_MAX_Y, listenerDiff, listenerKey, listenersLeakFree, OVERLAY_APPLY_MS, OVERLAY_NARROW_WIDTH, CAVES_NARROW_VIEWPORT, MAP_NARROW_WIDTH, PAGE_SCROLLS, PANES_APART, SIDE_TAB_HIT, SLICE_IN_VIEW, TOOL_DISPOSE_REMOVES, TOOL_FREE_SESSION_LISTENERS, toolDisposeClean,
  OVERLAY_ARROW_MS, OVERLAY_REVEAL_MS, OVERLAY_RUNS, OVERLAY_SHOTS, OVERLAY_TILES_MS, OVERLAY_VIEWPORT, overlayQuery, parseHudStale, hudStaleRowOk, previewMs, smokeLandingY, SETTINGS_KEY as SMOKE_SETTINGS_KEY,
  storedMapMode, TELEPORT_EAST_PX, teleportTarget, WORLD_MAP_BPP as SMOKE_WORLD_MAP_BPP,
  acrossFace, BUILD_QUERY, JUMP_MIN_RISE, PALETTE_SWATCHES, parseHudEdits, SMOKE_FACE, SMOKE_STATE, SMOKE_WATER_SOURCE, TORCH_MIN_LIGHT, WALK_GROUND_MS,
  WALK_HOLD_MS, WALK_MIN_MOVE, WALK_PATH_BLOCKS, WALK_QUERY, walkCorridor, walkSnapOk,
  createdWorldId, PAGEHIDE_RELOAD_MS, POSE_TOL, poseWithin, rowTitleOk, SAVE_EDITS, SAVE_SPEED_INDEX, saveColumns, savedWorldQuery, SMOKE_KEYS,
  cellsHash, SELECT_HOUSE, SELECT_STATE, SELECT_TURNED, selectHouse, selectSites, turnHouse,
  SHOT_GLASS, SHOT_RANGE, shotHouse, shotPitch, shotSites, standingHash, SMOKE_ENTER_NAME, SMOKE_MODE_OFF_TIP, SMOKE_MODIFY_ON_NOTICE, SP5C_SHOTS,
  SMOKE_LOCKED_NOTICE, SMOKE_WORLD, START_BUTTONS,
  COPY_BADGE, exportedFile, FIRST_PLACE_DOT, importedNotice, MODIFY_EDIT, OLDER_BADGE, OLDER_WORLD, PAUSED_SPEED_INDEX, SETTINGS_FOV, SMOKE_BACKUP_NOTICE, SMOKE_BACKUP_NOTICE_MS, SMOKE_COPY,
  SMOKE_PLACE, SMOKE_PLACE_SAVED, SP5B_SHOTS, ADDED_PLACE_DOT, lookDiffers, PLACES_SHOT_DOTS, PLACES_SHOT_SOUTH_PX, worldsMenuFallback,
} from '../tools/uiSmoke';
import { CDP_SEND_MS, CDP_WAIT_MARGIN_MS, guardedCdp, READY_EVAL_MS, untilBoundMs } from '../tools/uiSmoke';
import { SMOKE_SOUND_NOTICE, soundEnded } from '../tools/uiSmoke';
import {
  bedsReading, SP8C1_LINK_SET, SP8C1_POSE_IDS, SP8C1_POSES, SP8C1_READINGS, sp8c1Link, sp8c1ShotQuery, type Sp8c1PoseId, type Sp8c1Reading,
} from '../tools/uiSmoke';
import { PLACES, type PlaceId } from '../../src/audio/keys';
import { createBiomeTable } from '../../src/audio/model/biomePlaces';
import { createDirector } from '../../src/audio/model/director';
import { createHeard, listen } from '../../src/audio/model/listen';
import { PLACE_SPECS } from '../../src/audio/places/index';
import { NO_SOUND, SOUND_NOTICE } from '../../src/ui/world/worldSound';
import {
  CAVE_AT, CAVE_EDIT, CAVE_LINE, CAVE_LINKS, CAVE_POSES, caveLink, cavePageQuery, reviewPose, CAVES_STEP_PITCH, ENTRANCE_SHOT_UP, entranceShotPose, cavesStepQuery, clearColour, firstStepBandOk, parseStripBand, SEED_42_HASH,
  SLIDER_LOW_START, SP6A_SHOTS, XRAY_ALL_TEXT, XRAY_CLEAR_RGB, XRAY_CLEAR_TOL, XRAY_SKY_PIXEL, xrayStripText,
  caveShotQuery, nightSurfaceQuery, SHOT_RD, STREAM_SETTLED, OVERLAY_CLOSED, OVERLAY_SHOWN,
} from '../tools/uiSmoke';
import { EXAMPLE_IDS } from '../harness/caveMetrics';
import { contactRockAt, generatedOf, naturalContactRock } from '../harness/lavaScenarios';
import { genRegion } from '../harness/region';
import { applyScenarioEdit, assertDecoratedReads, createScenarioSim, storeSimRunOf } from '../harness/simScenarios';
import { createSimWorld } from '../harness/simWorld';
import { createDensityContext } from '../../src/gen/density/context';
import { aquiferOf } from '../../src/gen/fluids/aquifer';
import { terrainSolidAt } from '../../src/gen/fluids/solidAt';
import { XRAY_CLEAR } from '../../src/render/renderer';
import { bandSet, bandStep, stripText, XRAY_ALL } from '../../src/ui/world/xrayStrip';
import { CAVE_PARAMETERS_LEAF, sliderBand } from '../../src/ui/map/cavesTab';
import { hereUrl } from '../../src/ui/world/reload';
import type { Cdp } from '../tools/cdp';
import { FACE_DOWN, FACE_EAST, FACE_NORTH, FACE_SOUTH, FACE_UP, FACE_WEST } from '../../src/world/blocks/kinds';
import { COLLIDE, EMIT, REGISTRY } from '../../src/world/blocks/index';
import { PLACEABLE } from '../../src/world/blocks/tags';
import { paletteGroups } from '../../src/ui/palette';
import { LANDING_ABOVE, LANDING_MAX_Y, landingY } from '../../src/ui/world/teleport';
import { WORLD_MAP_BPP } from '../../src/ui/world/mapOverlay';
import { AMBIENCE_TURNS, SETTING_RANGES, SETTINGS_KEY, SETTINGS_DEFAULTS } from '../../src/ui/settings';
import { previewStatusText } from '../../src/ui/map/toolbar';
import { findSpawn } from '../../src/gen/column/spawn';
import { columnPoint } from '../../src/gen/column/columnPoint';
import { SEA_LEVEL } from '../../src/core/constants';
import { lookVector } from '../../src/player/fly';
import { parseWorldQuery } from '../../src/ui/world/query';
import { OPENING_T, TIME_SPEEDS } from '../../src/daynight/dayNight';
import { SPEED_DEFAULT } from '../../src/player/fly';
import { selectSectionRenderer } from '../../src/render/sectionRenderer';
import { mountWorldHud, type HudData } from '../../src/ui/hud';
import { installDom } from './fixtures/domShim';
import { ctxFor } from '../harness/gen';
import { KV_CONTRACT } from '../../src/persist/kvContract';
import { createMemoryKV } from '../../src/persist/memory';
import { createSaves } from '../../src/persist/saves';
import { DEFAULT_KEYMAP } from '../../src/player/keymap';
import { mountWorldsMenu, startModeOf } from '../../src/ui/worldsMenu';
import { LOCKED_NOTICE } from '../../src/ui/world/worldLock';
import { backupName, exportFileName } from '../../src/persist/saves';
import { BACKUP_NOTICE_MS, MODIFY_ON_NOTICE } from '../../src/ui/world/modifyMode';
import { MODE_OFF_TIP } from '../../src/ui/common/modeTip';
import { PLACE_COLOURS, PLACE_SAVED_NOTICE } from '../../src/ui/world/places';
import { turnClipboard } from '../../src/ui/world/clipboard';
import { clipboardHash, createHookEdit, xrayColorNotice } from '../../src/ui/world/worldPage';
import { CAVE_BIOME, CAVE_BIOME_COLORS, caveBiomeOf } from '../../src/core/constants';
import { XRAY_BIOME_LABELS, XRAY_FLUID_LABELS, XRAY_LABELS } from '../../src/render/xrayPalette';
import { findBiomeButtonText, findBiomeText } from '../../src/ui/map/cavesTab';
import { cavePickerOf } from '../../src/gen/biomes/cavePicker';
import { newPointRecord, samplePoint } from '../../src/gen/column/columnPoint';
import { LAVA_LAKE_CHANCE } from '../../src/core/params/featureTables';
import { lavaLakeCentres, lavaLakeDraw } from '../../src/gen/fluids/lavaLakes';
import { caveBiomeIdAt } from '../../src/gen/map/layers';
import { CAVE_Y_MAX, CAVE_Y_MIN } from '../../src/ui/map/mapState';
import {
  CAVE_BIOME_RGB, CAVE_MAP, CAVE_Y_FIELD, caveHeavyQuery, FIND_LUSH, HUD_STRIP_VIEWS, LUSH, LUSH_POSE, MAP_RGB_TOL, parseLushHit, rectsApart, SMOKE_MOSS,
  XRAY_BIOME_LEGEND, XRAY_BIOME_MIN, XRAY_BIOME_PIXEL, XRAY_COLOR_NOTICES, XRAY_KIND_LEGEND_SIZE, xrayBiomeOf,
} from '../tools/uiSmoke';
import { profileHash, SP6B_AT, SP6B_MAP, SP6B_POSE_IDS, SP6B_POSES, SP6B_RAISED, SP6B_SHOTS, SP6B_XRAY_PITCH, sp6bLink, sp6bPose, sp6bShotQuery } from '../tools/uiSmoke';
import {
  blueDominant, boxMean, LAVA_POOL_Y, lavaSliceQuery, pixelsWithin, SLICE_LAVA, SURFACED_Y, WATER_PIXEL, WATER_PIXEL_TOL, WATER_SETTING,
  WATER_TIER_BOX, waterPageQuery, XRAY_FLUID_LEGEND,
} from '../tools/uiSmoke';
import {
  FAST_FANCY_CLIP, SP7A_AT, SP7A_NIGHT_VISION, SP7A_POSE_IDS, SP7A_EYES, SP7A_POSES, SP7A_SHOTS, sp7aLink, sp7aPose, sp7aShotQuery, type Sp7aPoseId, type Sp7aProfile,
} from '../tools/uiSmoke';
import { mountSettingsPanel } from '../../src/ui/settingsPanel';
import { cavesLegend } from '../../src/ui/inspector/sliceModel';
import { FLUID_LAVA, FLUID_WATER, fluidType } from '../../src/world/blocks/fluid';
import { caveSliceY } from '../../src/ui/map/cavesTab';
import { createGenContext } from '../../src/gen/context';
import { seedFromInput } from '../../src/core/seed';
import {
  FALL_COLUMN, FALL_DELTA_MIN, FALL_DRY_MAX, FALL_HALF_PX, FALL_REVEAL_MS, FALL_STRIP_PX, FALL_WATER_MIN, fallPageQuery, fallPixels, fallStripPixels, pixelChanged, projectPoint,
  REVEAL_RD, REVEAL_RD_LOWER, REVEAL_SIM_LOW, REVEAL_START_MS, REVEAL_WORLD, SIM_LIVE_POSE, SIM_SETTING, simLiveQuery, simOptions, SP7B_AT, SP7B_EYES, SP7B_FALLS,
  SHOT_LATE_MAX_S, SP7B_NIGHT_VISION, SP7B_POSE_IDS, SP7B_POSES, SP7B_SHOTS, SP7B_TIERS, sp7bLink, sp7bPose, sp7bShotFile, sp7bShotQuery, shotTimes,
  startSimBound, type Sp7bPoseId,
} from '../tools/uiSmoke';
import {
  SIM_HUD_MS, SIM_HUD_RE, SIM_TICKED_MS, simHudLine, simStepQuery, SMOKE_FULL_BUCKET, SP7C_ACTIONS, SP7C_AT, SP7C_NIGHT_VISION, SP7C_POSE_IDS, SP7C_POSES,
  SP7C_SEQUENCES, SP7C_SHOTS, sp7cLink, sp7cPose, sp7cShotFile, sp7cShotQuery, type Sp7cAction,
  SP7D_ACTIONS, SP7D_AT, SP7D_NIGHT_VISION, SP7D_POSE_IDS, SP7D_POSES, SP7D_SEQUENCES, SP7D_SHOTS, sp7dLink, sp7dPose, sp7dShotFile, sp7dShotQuery,
  type Sp7dAction, type Sp7dPoseId,
  SP7F_ACTIONS, SP7F_AT, SP7F_NIGHT_VISION, SP7F_POSE_IDS, SP7F_POSES, SP7F_REVEALS_IDLE_MS, SP7F_SEQUENCES, SP7F_SHOTS, sp7fLink, sp7fPose, sp7fShotFile,
  sp7fShotQuery, type Sp7fPoseId,
  feetReading, readingHolds, readingVoxels, SP7E_ACTIONS, SP7E_AT, SP7E_NIGHT_VISION, SP7E_POSE_IDS, SP7E_POSES, SP7E_READINGS, SP7E_SEQUENCES, SP7E_SHOTS,
  framesText, recordFrames, SP7E_FRAMES_S, sp7eLink, sp7ePose, sp7eShotFile, sp7eShotQuery, tellSkipped, waitOutRest, watchFrames, watchReadings, type LinkFrames, type Sp7ePoseId,
  type Sp7eReading,
  SP8A_ACTIONS, SP8A_LINK_SET, SP8A_NIGHT_VISION, SP8A_POSE_IDS, SP8A_POSES, SP8A_READINGS, SP8A_SEQUENCES, SP8A_SHOTS, SP8A_STATE, sp8aLink, sp8aShotFile, sp8aShotQuery,
  type CaveExamplePose, type Sp8aPoseId,
  LINK_SET_NAMES, SP8B1_ACTIONS, SP8B1_CUT_LINE, SP8B1_LINK_SET, SP8B1_NIGHT_VISION, SP8B1_POSE_IDS, SP8B1_POSES, SP8B1_READINGS, SP8B1_SEQUENCES, SP8B1_SHOTS, SP8B1_STATE, SP8B1_XRAY,
  sp8b1Link, sp8b1ShotFile, sp8b1ShotQuery, type Sp8b1PoseId,
  SHOT_MIN_TPS, SHOT_POLL_MS, SHOT_QUIET_MS, SHOT_TPS, simSecondsAt, type SimClockState,
} from '../tools/uiSmoke';
import { SIM_TPS } from '../../src/core/constants';
import { SIM_HUD_FIGURES, simLine } from '../../src/ui/hud';
import { FLUID_FINITE } from '../../src/world/blocks/fluid';
import { RD_MAX, RD_MIN, SIM_MIN } from '../../src/engine/renderDistance';
import { fillColumnD, fillColumnT } from '../../src/metrics/region';
import { createStore } from '../../src/world/store/store';
import { type Edit } from '../../src/sim/edits';
import type { EditOutcome } from '../../src/ui/world/editPath';

const EDITED: MapState = {
  v: 1, seed: '42', profile: 'default',
  patch: { rivers: { gorgeDepth: 40, widthMin: 12 }, climate: { scaleMul: BIOME_SIZE_SCALE[7]! } },
  view: { x: 5888, z: -3072, bpp: 4, layer: 'relief' },
};

describe('UI smoke test: pure parts (SP2b spec §8 Tools, §12)', () => {
  test('screenshots and the page run at 1400 × 900 CSS px, as SP2a\'s', () => {
    expect(VIEWPORT).toEqual({ width: 1400, height: 900 });
  });

  test('the slider target is the biome-size table\'s position 8', () => {
    expect(SIZE_8).toBe(BIOME_SIZE_SCALE[7]);
  });

  test('the canonical JSON sorts keys at every level, as the page\'s canonicalJSON does', () => {
    for (const v of [EDITED, { b: [{ d: 1, c: null }, 'x'], a: true }, {}, [], 0.1]) expect(canonicalJson(v)).toBe(canonicalJSON(v));
    expect(sameJson({ a: 1, b: { c: 2, d: 3 } }, { b: { d: 3, c: 2 }, a: 1 })).toBe(true);
    expect(sameJson({ a: 1 }, { a: 2 })).toBe(false);
  });

  test('the URL fragment is the page\'s own encoding of a map state, and reads back', () => {
    for (const s of [DEFAULT_MAP_STATE, EDITED]) {
      expect(mapHash(s as MapUrlState)).toBe(encodeMapState(s));
      expect(readMapHash(`#${encodeMapState(s)}`)).toEqual(s);
      expect(readMapHash(encodeMapState(s))).toEqual(s);
    }
    expect(readMapHash('')).toBeNull();
    expect(readMapHash('#not-base64-json')).toBeNull();
    expect(readMapHash(`#${Buffer.from(JSON.stringify({ ...DEFAULT_MAP_STATE, v: 2 })).toString('base64url')}`)).toBeNull();
  });

  test('only the favicon.ico 404 is ignored among page log errors', () => {
    const notFound = 'Failed to load resource: the server responded with a status of 404 (Not Found)';
    expect(ignoredLog(notFound, 'http://127.0.0.1:40000/favicon.ico')).toBe(true);
    expect(ignoredLog(notFound, 'http://127.0.0.1:40000/assets/task.worker-x.js')).toBe(false);
    expect(ignoredLog(notFound, undefined)).toBe(false);
    expect(ignoredLog('Failed to load resource: net::ERR_CONNECTION_REFUSED', 'http://127.0.0.1:40000/favicon.ico')).toBe(false);
  });

  test('a downloaded preset is checked against the draft it was exported from', () => {
    const patch = { rivers: { gorgeDepth: 40 }, biomes: { zoomJitter: 0.5 } };
    const r = applyPatch(SCHEMA, resolveProfile('default'), patch);
    if (!r.ok) throw new Error('bad test patch');
    const text = presetText('smoke test', 'default', r.value);
    expect(presetProblems(text, { name: 'smoke test', profile: 'default', patch })).toEqual([]);
    expect(presetProblems(text, { name: 'other', profile: 'large_biomes', patch: {} })).toEqual(['name "smoke test"', 'profile "default"', 'params differ from the draft\'s patch']);
    expect(presetProblems('{"format":"x"}', { name: 'a', profile: 'default', patch: {} })).toEqual(['format "x"', 'name undefined', 'profile undefined', 'schemaVersion undefined', 'params differ from the draft\'s patch']);
    expect(presetProblems('{', { name: 'a', profile: 'default', patch: {} })[0]).toMatch(/^not JSON: /);
  });

  // Skipped while `npm run test:goldens` records: test/goldens.json gains the new keys only after the run.
  test.skipIf(process.env.UPDATE_GOLDENS === '1')('test/goldens.json holds every golden key of the build, the count the selftest step expects', () => {
    const text = readFileSync(new URL('../goldens.json', import.meta.url), 'utf8');
    expect(goldenCount(text)).toBe(allGoldenKeys().length);
  });

  test('the selftest step counts the goldens of test/goldens.json and matches the page summary against it', () => {
    expect(goldenCount('{"generatorVersion":3,"entries":{"a":"1","b":"2"}}')).toBe(2);
    expect(() => goldenCount('{"generatorVersion":3}')).toThrow(/entries/);
    expect(selftestAllMatch('✓ all 54 goldens match (3.2 s)', 54)).toBe(true);
    expect(selftestAllMatch('✓ all 52 goldens match (3.2 s)', 54)).toBe(false);
    expect(selftestAllMatch('✗ 1 of 54 goldens differ (3.2 s)', 54)).toBe(false);
    expect(selftestAllMatch('computing 54/54…', 54)).toBe(false);
  });

  test('the `selftest` step waits for `#selftest-kv` and expects `IndexedDB contract: n/n passed` with n = `KV_CONTRACT.length` (SP5b spec §6.4; SP5c spec §10.7: the ninth case)', () => {
    expect(KV_CONTRACT_CASES).toBe(KV_CONTRACT.length);
    expect(KV_CONTRACT_CASES).toBe(10);
    expect(kvSelftestPassed('IndexedDB contract: 10/10 passed', 10)).toBe(true);
    expect(kvSelftestPassed('IndexedDB contract: 9/10 passed', 10)).toBe(false);
    expect(kvSelftestPassed('IndexedDB contract: 9/9 passed', 10)).toBe(false);
    expect(kvSelftestPassed('IndexedDB contract: running…', 10)).toBe(false);
    expect(kvSelftestPassed('IndexedDB contract: could not run: UnknownError', 10)).toBe(false);
    expect(KV_SELFTEST_DONE).toContain(`document.querySelector('#selftest-kv')`);
    const src = readFileSync(new URL('../tools/uiSmoke.ts', import.meta.url), 'utf8');
    const step = src.slice(src.indexOf("t.step('selftest: ?selftest=1');"), src.indexOf("t.step('load: ?map"));
    const goldens = step.indexOf('selftestAllMatch(summary, goldens)');
    const wait = step.indexOf('await p.until(KV_SELFTEST_DONE, ');
    const check = step.indexOf('t.check(kvSelftestPassed(kv, KV_CONTRACT_CASES), ');
    expect([goldens, wait, check].every((i) => i > -1)).toBe(true);
    expect(goldens).toBeLessThan(wait);
    expect(wait).toBeLessThan(check);
  });

  test('pageBands: a tall page in bands of at most 4096 px, of one height but the last, without a gap', () => {
    expect(PAGE_BAND_PX).toBe(4096);
    expect(pageBands(900)).toEqual([{ y: 0, height: 900 }]);
    expect(pageBands(4096)).toEqual([{ y: 0, height: 4096 }]);
    expect(pageBands(4097)).toEqual([{ y: 0, height: 2049 }, { y: 2049, height: 2048 }]);
    const bands = pageBands(30092);
    expect(bands).toHaveLength(8);
    let y = 0;
    for (const b of bands) {
      expect(b.y).toBe(y);
      expect(b.height).toBeLessThanOrEqual(PAGE_BAND_PX);
      y += b.height;
    }
    expect(y).toBe(30092);
    expect(() => pageBands(0)).toThrow(RangeError);
    expect(() => pageBands(10.5)).toThrow(RangeError);
  });

  test('repeatedBands: the bands whose shared rows are an earlier band\'s', () => {
    const band = (...bytes: number[]) => Uint8Array.from(bytes);
    expect(repeatedBands([band(1, 2, 3), band(4, 5, 6), band(7, 8)])).toEqual([]);
    expect(repeatedBands([band(1, 2, 3), band(4, 5, 6), band(1, 2, 3)])).toEqual([[0, 2]]);
    // The last band may be shorter: its rows are compared with the other's first ones.
    expect(repeatedBands([band(1, 2, 3), band(4, 5, 6), band(4, 5)])).toEqual([[1, 2]]);
    expect(repeatedBands([band(1, 2, 3)])).toEqual([]);
  });

  test('the Voxels step reads the page\'s hover readout and summary in the formats the cut line writes (SP3a spec §5.2)', () => {
    const blocks = new Uint16Array(SLICE_SAMPLES);
    const fluid = new Uint8Array(SLICE_SAMPLES);
    for (let i = 0; i < 512; i++) {
      for (let y = -64; y <= 70; y++) {
        blocks[sliceIndex(i, y)] = y === -64 ? BEDROCK : y <= (i < 100 ? 40 : 70) ? STONE : AIR;
        if (i < 100 && y > 40 && y <= 63) fluid[sliceIndex(i, y)] = WATER_SOURCE;
      }
    }
    const s = { blocks, fluid, cave: new Uint8Array(SLICE_SAMPLES) };
    const line = { ax: -2030, az: 7, bx: 1950, bz: -1990 };
    for (const [i, y] of [[0, 63], [0, 64], [0, 40], [511, -64], [300, 319]] as const) {
      const text = voxelReadout(line, s, i, y);
      expect(voxelReadoutOk(text), text).toBe(true);
    }
    expect(voxelReadoutOk('hover the voxels to read a block')).toBe(false);
    expect(voxelReadoutOk('12.0 blocks from A · x 1.0 z 2.0 · offset0 1.00')).toBe(false);
    expect(voxelSummaryOk(sliceSummary(s))).toBe(true);
    expect(voxelSummaryOk(sliceSummary({ blocks: new Uint16Array(SLICE_SAMPLES), fluid: new Uint8Array(SLICE_SAMPLES), cave: new Uint8Array(SLICE_SAMPLES) }))).toBe(false);
    expect(voxelSummaryOk('offset 1.0 to 2.0 blocks · water on 0.0 % of the line')).toBe(false);
  });

  test('the Voxels readout may end with the hover rule id: … while the probe runs, none, or a rule id from root (SP3c spec §6)', () => {
    const blocks = new Uint16Array(SLICE_SAMPLES);
    const fluid = new Uint8Array(SLICE_SAMPLES);
    blocks[sliceIndex(3, 70)] = GRASS_BLOCK;
    const base = voxelReadout({ ax: -2030, az: 7, bx: 1950, bz: -1990 }, { blocks, fluid, cave: new Uint8Array(SLICE_SAMPLES) }, 3, 70);
    expect(base.includes(' · grass_block · ')).toBe(true);
    const grass = ruleSuffix(['root', 'root.rules[1]', 'root.rules[1].then', 'root.rules[1].then.rules[3]', 'root.rules[1].then.rules[3].then',
      'root.rules[1].then.rules[3].then.rules[6]', 'root.rules[1].then.rules[3].then.rules[6].then', 'root.rules[1].then.rules[3].then.rules[6].then.rules[7]']);
    for (const suffix of ['', RULE_WAITING, ruleSuffix([]), grass, ruleSuffix(['root', 'root.rules[2]', 'root.rules[2].then'])]) {
      expect(voxelReadoutOk(base + suffix), base + suffix).toBe(true);
    }
    for (const suffix of [' · rule ', ' · rule stone', ' · rule failed: BAD_ARGS: y', ' · rule root.rules[1] x', ' · rule none · rule none']) {
      expect(voxelReadoutOk(base + suffix), base + suffix).toBe(false);
    }
    expect(voxelRuleId(base + grass)).toBe('root.rules[1].then.rules[3].then.rules[6].then.rules[7]');
    expect(voxelRuleId(base + ruleSuffix(['root', 'root.rules[0]', 'root.rules[0].then']))).toBe('root.rules[0].then');
    for (const text of [base, base + RULE_WAITING, base + ruleSuffix([]), 'hover the voxels to read a block']) expect(voxelRuleId(text)).toBeNull();
  });

  test('the Voxels legend\'s labels: every state of the state-id lock in id order, as the page writes them, then water and the sea line', () => {
    const labels = voxelLegendLabels(readFileSync(new URL('../stateIds.lock.json', import.meta.url), 'utf8'));
    expect(labels).toEqual([...voxelLegend().map((k) => k.label), 'water, darker with depth', 'sea level 63']);
    expect(labels).toHaveLength(87);
    expect(labels.slice(0, 4)).toEqual(['air', 'stone', 'bedrock', 'grass_block']);
    // The 85 state keys (SP5a's 33 appended, then SP6b's 7, SP7e's obsidian, SP8a's 5 and SP8b1's 14), then the two fluid and sea keys.
    expect(labels.slice(56, 58)).toEqual(['red_wool', 'black_wool']);
    expect(() => voxelLegendLabels('{"stone":1,"air":0,"bedrock":3}')).toThrow(/state ids/);
  });

  test('groundTopRow reads the top solid voxel of a sample column from the slice image: the first row not in the sky colour', () => {
    expect(SKY_RGB).toEqual(VOXEL_COLORS.sky);
    const blocks = new Uint16Array(SLICE_SAMPLES);
    const fluid = new Uint8Array(SLICE_SAMPLES);
    for (let y = -64; y <= 140; y++) blocks[sliceIndex(10, y)] = y === -64 ? BEDROCK : y === 140 ? SNOW_BLOCK : STONE;
    blocks[sliceIndex(11, 319)] = GRASS_BLOCK;
    blocks[sliceIndex(12, -64)] = BEDROCK;
    const rgba = sliceRgba({ blocks, fluid, cave: new Uint8Array(SLICE_SAMPLES) });
    // The page reads one sample column, getImageData(i, 0, 1, 384): its 384 pixels top down.
    const column = (i: number) => Array.from({ length: 4 * 384 }, (_, k) => rgba[4 * (Math.floor(k / 4) * 512 + i) + (k % 4)]!);
    expect(groundTopRow(column(10))).toBe(319 - 140);
    expect(groundTopRow(column(11))).toBe(0);
    expect(groundTopRow(column(12))).toBe(383);
    expect(groundTopRow(column(13))).toBeNull();
    expect(() => groundTopRow(new Uint8ClampedArray(16))).toThrow(/384 RGBA pixels/);
  });

  test('the rule step and the mountain screenshot hover the centre of the top voxel\'s cell of sample 205 (40 % of the line, SP3c spec §6, §9)', () => {
    expect(RULE_SAMPLE).toBe(Math.round(0.4 * 512));
    // The slice image drawn 1:1 at (100, 400), then stretched to 1024 × 768.
    expect(sliceCellPoint({ x: 100, y: 400, width: 512, height: 384 }, RULE_SAMPLE, 0)).toEqual([305.5, 400.5]);
    expect(sliceCellPoint({ x: 100, y: 400, width: 512, height: 384 }, 0, 383)).toEqual([100.5, 783.5]);
    expect(sliceCellPoint({ x: 0, y: 0, width: 1024, height: 768 }, 511, 319 - 120)).toEqual([1023, 399]);
    for (const [i, row] of [[-1, 0], [512, 0], [0, -1], [0, 384], [0.5, 0], [0, Number.NaN]] as const) {
      expect(() => sliceCellPoint({ x: 0, y: 0, width: 512, height: 384 }, i, row)).toThrow(RangeError);
    }
  });

  test('the cut line\'s text reads back as its segment', () => {
    for (const seg of [{ ax: -1664, az: 8, bx: -640, bz: 8 }, { ax: 5122, az: 3074, bx: 6658, bz: 3074 }, { ax: -2030, az: 7, bx: 1950, bz: -1990 }]) {
      expect(parseSegment(segmentText(seg))).toEqual(seg);
    }
    expect(parseSegment('')).toBeNull();
    expect(parseSegment('A (1, 2) → B (3, 4)')).toBeNull();
  });

  test('the mountain line (SP3b spec §7 uiSmoke) is the review mountain\'s line, drawn at 2 blocks/px from the view centre', () => {
    const m = REVIEW_SITES.find((s) => s.name === 'mountain')!;
    if (m.kind !== 'vertical') throw new Error('the mountain site is a vertical slice');
    const { view, a, b } = MOUNTAIN_LINE;
    expect(a).toEqual([16 * m.cx0, m.z]);
    expect(b).toEqual([16 * (m.cx0 + m.w), m.z]);
    expect(view).toEqual({ x: (a[0] + b[0]) / 2, z: m.z, bpp: 2, layer: 'relief' });
    // ± 256 CSS px from the canvas centre: inside the map canvas of the 1400 px wide page.
    expect((b[0] - a[0]) / view.bpp).toBe(512);
  });

  test('the mountain slice\'s summary needs a ground top above y 200, not only the format; its caves\' water is allowed (SP3b spec §7, §11; SP7a spec §10.2)', () => {
    // The recorded runs: "ground top y 140 to 257 · no water" and "ground top y 136 to 267 · no water" before SP7a, and
    // since SP7a's aquifer (Task 50's smoke) the same line with its caves' water.
    expect(mountainSummaryOk('ground top y 140 to 257 · no water')).toBe(true);
    expect(mountainSummaryOk('ground top y 136 to 267 · no water')).toBe(true);
    expect(mountainSummaryOk('ground top y -3 to 201 · no water')).toBe(true);
    expect(mountainSummaryOk('ground top y 134 to 257 · water on 2.9 % of the line, up to 20 deep')).toBe(true);
    // Well-formed, but flat (the highest top at or below 200), wet or dry.
    expect(mountainSummaryOk('ground top y 62 to 200 · no water')).toBe(false);
    expect(mountainSummaryOk('ground top y 62 to 90 · no water')).toBe(false);
    expect(mountainSummaryOk('ground top y 20 to 86 · water on 44.5 % of the line, up to 43 deep')).toBe(false);
    // Not the summary's format.
    expect(mountainSummaryOk('ground top y 140 to 257 · water on 3 % of the line, up to 4 deep')).toBe(false);
    expect(mountainSummaryOk('ground top y 140 to 257 · ')).toBe(false);
    expect(mountainSummaryOk('no ground · no water')).toBe(false);
    expect(mountainSummaryOk('')).toBe(false);
    // A real summary of a flat, partly wet slice fails although its format passes.
    const blocks = new Uint16Array(SLICE_SAMPLES);
    const fluid = new Uint8Array(SLICE_SAMPLES);
    for (let i = 0; i < 512; i++) {
      for (let y = -64; y <= 70; y++) {
        blocks[sliceIndex(i, y)] = y === -64 ? BEDROCK : y <= (i < 100 ? 40 : 70) ? STONE : AIR;
        if (i < 100 && y > 40 && y <= 63) fluid[sliceIndex(i, y)] = WATER_SOURCE;
      }
    }
    const flat = sliceSummary({ blocks, fluid, cave: new Uint8Array(SLICE_SAMPLES) });
    expect(voxelSummaryOk(flat)).toBe(true);
    expect(mountainSummaryOk(flat), flat).toBe(false);
  });

  test('surfaceWaterSamples lists the slice image\'s samples whose top is water (a lake over the ground), not a cave\'s water under it (SP7a spec §10.2)', () => {
    // A mountain of tops 150 + i % 100: samples 100-119 hold a cave of water at y 120-129 under their ground, samples
    // 300-304 a lake (water y 251-255 over ground at 250), sample 511 is all air.
    const mountain = (i: number, y: number): readonly [number, boolean] | null => {
      if (i === 511) return null;
      if (y === -64) return [BEDROCK, false];
      if (i >= 300 && i < 305) return y <= 250 ? [STONE, false] : y <= 255 ? [AIR, true] : null;
      if (y > 150 + (i % 100)) return null;
      return i >= 100 && i < 120 && y >= 120 && y < 130 ? [AIR, true] : [STONE, false];
    };
    const s = slice(mountain);
    expect(mountainSummaryOk(sliceSummary(s)), sliceSummary(s)).toBe(true);
    expect(surfaceWaterSamples(sliceRgba(s))).toEqual([300, 301, 302, 303, 304]);
    // Only the cave: dry on top, although the summary lists its water.
    const caveOnly = slice((i, y) => (i >= 300 && i < 305 ? (y <= 250 ? [STONE, false] : null) : mountain(i, y)));
    expect(sliceSummary(caveOnly)).toMatch(/ · water on 3\.9 % of the line, up to 10 deep$/);
    expect(surfaceWaterSamples(sliceRgba(caveOnly))).toEqual([]);
    // A sea over low ground: every sample's top is water; an all-air slice has none.
    expect(surfaceWaterSamples(sliceRgba(slice(islandColumn(40, null))))).toHaveLength(512);
    expect(surfaceWaterSamples(sliceRgba(slice(() => null)))).toEqual([]);
    expect(() => surfaceWaterSamples(new Uint8ClampedArray(16))).toThrow(/512 × 384/);
  });

  test('the sound has ended when every count but `played` is 0, and the smoke waits for the page\'s own line (SP8c1 spec §7.2, §7.4)', () => {
    expect(soundEnded({ ...NO_SOUND, played: 7 })).toBe(true);
    for (const k of ['voices', 'beds', 'sources', 'contexts', 'workers'] as const) expect(soundEnded({ ...NO_SOUND, [k]: 1 }), k).toBe(false);
    expect(SMOKE_SOUND_NOTICE).toBe(SOUND_NOTICE);
  });

  test('the steps run in SMOKE_STEPS order: the Density steps after rule, then preset profiles (SP3e), then start, world and world-mesh (SP4a), then SP4b\'s stream, then SP4c\'s overlay and overlay-mesh, then SP5a\'s build and walk, then SP5b\'s menus, save, crash, two tabs, export/import, places, modify and settings-world, then SP5c\'s select, then SP6a\'s caves, then SP7a\'s water, then SP7b\'s reveal, then SP7c\'s sim before console (SP3d spec §6, SP3e spec §8, SP4a spec §9.6, SP4b spec §8.6, SP4c spec §8.6, SP5a spec §6.4, SP5b spec §6.5, SP5c spec §10.8, SP6a spec §10.9, SP7a spec §13.9, SP7b spec §13.6, SP7c spec §13.1, ruling P52)', () => {
    expect(SMOKE_STEPS).toEqual([
      'selftest', 'textures', 'sounds', 'load', 'number', 'knot', 'slider', 'box', 'profile', 'presets', 'undo/redo', 'reload', 'cut line', 'voxels', 'tabs', 'rule',
      'density tab', 'density node', 'density mute', 'density json', 'density narrow', 'density horizontal', 'density drag', 'density times',
      'preset profiles', 'start', 'world', 'world-sound', 'world-mesh', 'stream', 'overlay', 'overlay-mesh', 'build', 'walk', 'menus', 'save', 'crash', 'two tabs',
      'export/import', 'places', 'modify', 'settings-world', 'select', 'caves', 'water', 'reveal', 'sim', 'console',
    ]);
    expect(SMOKE_STEPS.slice(SMOKE_STEPS.indexOf('walk'), SMOKE_STEPS.indexOf('console') + 1)).toEqual([
      'walk', 'menus', 'save', 'crash', 'two tabs', 'export/import', 'places', 'modify', 'settings-world', 'select', 'caves', 'water', 'reveal', 'sim', 'console',
    ]);
    expect(SMOKE_STEPS.indexOf('textures')).toBe(SMOKE_STEPS.indexOf('selftest') + 1);
    expect(SMOKE_STEPS.indexOf('sounds')).toBe(SMOKE_STEPS.indexOf('textures') + 1); // SP8c1 spec §7.3
    expect(stepId('sounds: ?sounds')).toBe('sounds');
    expect(SMOKE_STEPS.indexOf('density tab')).toBe(SMOKE_STEPS.indexOf('rule') + 1);
    expect(SMOKE_STEPS.indexOf('start')).toBe(SMOKE_STEPS.indexOf('preset profiles') + 1);
    expect(SMOKE_STEPS.indexOf('world')).toBe(SMOKE_STEPS.indexOf('start') + 1);
    expect(SMOKE_STEPS.indexOf('world-sound')).toBe(SMOKE_STEPS.indexOf('world') + 1); // SP8c1 spec §7.2
    expect(stepId('world-sound: a click, the beds, the ends')).toBe('world-sound');
    expect(SMOKE_STEPS.indexOf('stream')).toBe(SMOKE_STEPS.indexOf('world-mesh') + 1);
    expect(SMOKE_STEPS.indexOf('overlay')).toBe(SMOKE_STEPS.indexOf('stream') + 1);
    expect(SMOKE_STEPS.indexOf('build')).toBe(SMOKE_STEPS.indexOf('overlay-mesh') + 1);
    expect(SMOKE_STEPS.indexOf('menus')).toBe(SMOKE_STEPS.indexOf('walk') + 1);
    expect(SMOKE_STEPS.indexOf('export/import')).toBe(SMOKE_STEPS.indexOf('two tabs') + 1);
    expect(SMOKE_STEPS.indexOf('select')).toBe(SMOKE_STEPS.indexOf('settings-world') + 1);
    expect(SMOKE_STEPS.indexOf('caves')).toBe(SMOKE_STEPS.indexOf('select') + 1);
    expect(SMOKE_STEPS.indexOf('water')).toBe(SMOKE_STEPS.indexOf('caves') + 1);
    expect(SMOKE_STEPS.indexOf('reveal')).toBe(SMOKE_STEPS.indexOf('water') + 1);
    expect(SMOKE_STEPS.indexOf('sim')).toBe(SMOKE_STEPS.indexOf('reveal') + 1);
    expect(SMOKE_STEPS.indexOf('sim')).toBe(SMOKE_STEPS.indexOf('console') - 1);
    expect(stepId('textures: ?textures')).toBe('textures');
    expect(stepId('sim: lakeRim broken, a ticked post, the HUD\'s sim line')).toBe('sim');
    expect(stepId('select: a house, Q, Ctrl+C, Ctrl+V, one turn')).toBe('select');
    expect(stepId('caves: X, PageDown, Home, L; the Caves tab, Cave slice, a cave parameter live')).toBe('caves');
    expect(stepId('water: the Water row live; the underwater fog; the X-ray and slice legends')).toBe('water');
    expect(stepId('reveal: the Simulation distance row in step with RD and live; waterfall1 dry, then water')).toBe('reveal');
    expect(stepId('export/import: Export, Delete, Import; worldHash() equal')).toBe('export/import');
    expect(stepId('settings-world: G opens, FOV 80 applies, Esc closes')).toBe('settings-world');
    expect(SMOKE_STEPS.indexOf('console')).toBe(SMOKE_STEPS.length - 1);
    expect(stepId('world-mesh: the parity of mesh and batch')).toBe('world-mesh');
    expect(stepId('world: /?rd=4 to the reveal')).toBe('world');
    expect(stepId('stream: /?rd=4 on both renderers, W held for 4 s, then RD 6 live')).toBe('stream');
    expect(stepId('overlay: /?rd=4&renderer=batch&wiTest=1, M, teleport, split, live edits, leak checks')).toBe('overlay');
    expect(stepId('overlay-mesh: /?rd=4&renderer=mesh&wiTest=1, M, teleport, a terrain Apply')).toBe('overlay-mesh');
    expect(stepId('build: /?rd=4&renderer=batch&wiTest=1&pitch=-60, place, break, undo, the palette')).toBe('build');
    expect(stepId('walk: /?rd=4&renderer=batch&wiTest=1&yaw=0, F, W, Space, a walking teleport')).toBe('walk');
    expect(stepId('menus: New world, Create, Load world, Rename, Settings')).toBe('menus');
    expect(stepId('save: 12 edits, a place, walking, ×10, a flush and a reload')).toBe('save');
    expect(stepId('crash: an edit, a flush, an edit, Page.crash')).toBe('crash');
    // An id with a space, as `density tab`.
    expect(stepId('two tabs: a second target is refused, then opens it')).toBe('two tabs');
    // Its own id: `presets` is the preset-file step.
    expect(stepId('preset profiles: each draft preset opened by URL')).toBe('preset profiles');
    expect(stepId('presets: export, apply {} in the patch box, import the exported file')).toBe('presets');
    expect(stepId('density node: the islands const root.b.x edited from -1e6 to -10')).toBe('density node');
    expect(stepId('undo/redo: Ctrl+Z through the 6 steps')).toBe('undo/redo');
    expect(() => stepId('no step name here')).toThrow(/step title/);
    expect(() => stepId('density: an unknown step')).toThrow(/not a smoke step/);
  });

  test('the Density drag ends at biome-size position 7, after a hold at 6', () => {
    expect(SIZE_7).toBe(BIOME_SIZE_SCALE[6]);
  });

  test('the Density drag over the default (cave) tree draws nothing while held, then a draft after the release (SP6a §7.4, D13, R13)', () => {
    // createCaveGestureHold holds every drag over a tree with SP6a's cave terms, as the default tree is: the step checks
    // the hold (no draw between the press and the release) and the draft the release asks for, not drafts per configure.
    const src = readFileSync(new URL('../tools/uiSmoke.ts', import.meta.url), 'utf8');
    const start = src.indexOf('async function runDensity(');
    expect(start).toBeGreaterThan(-1);
    const body = src.slice(start, src.indexOf('\n}\n', start));
    const step = body.slice(body.indexOf("t.step('density drag:"), body.indexOf("t.step('density times:"));
    expect(step.length).toBeGreaterThan(0);
    expect(step).not.toMatch(/during\.some\(/);
    expect(step).toMatch(/during\.length === 0/);
    const released = step.indexOf("await p.mouse('mouseReleased'");
    const after = step.indexOf('d.n === 32 && d.t > ${releasedAt}');
    expect([released, after].every((i) => i > -1)).toBe(true);
    expect(released).toBeLessThan(after);
    // Self-checking (ruling R16 (a)): the hold at 6 means something only if a draft arrives within DRAG_HOLD_MS, so the
    // release's draft time is asserted below it, not printed.
    expect(step).toMatch(/t\.check\(draftAt - releasedAt < DRAG_HOLD_MS,/);
    expect(step).not.toMatch(/t\.check\(true, `the release asks/);
    expect(readFileSync(new URL('../../src/ui/inspector/sliceView.ts', import.meta.url), 'utf8')).toMatch(/createCaveGestureHold\(/);
  });
});

/** A vertical slice on the mountain line at n, with `values` in sample order, as the page shows it. */
function mountainShown(values: Float64Array<ArrayBuffer>, n: number): SliceShown {
  const line: Segment = { ax: MOUNTAIN_LINE.a[0], az: MOUNTAIN_LINE.a[1], bx: MOUNTAIN_LINE.b[0], bz: MOUNTAIN_LINE.b[1] };
  const g = sliceGeometryOf({ plane: 'vertical', field: 'density', y: 63, extent: 2048, cx: 0, cz: 0 }, line, n);
  if (!g.ok) throw new Error(g.problem);
  return { sessionEpoch: 1, key: 'k', geometry: g.geometry, result: { field: 'density', values, fluid: null, n } };
}

/** Slice-like values: air (negative) above a surface, solid (positive) below, one value per sample. */
function airAndGround(n: number, seed: number): Float64Array<ArrayBuffer> {
  const v = new Float64Array(n * n);
  for (let c = 0; c < n; c++) {
    for (let k = 0; k < n; k++) v[c * n + k] = (k - n / 2 - ((c * seed) % 7)) * 2.37 + ((c * 31 + k * seed) % 11) / 10;
  }
  return v;
}

describe('UI smoke test: the Density tab steps\' pure parts (SP3d spec §6)', () => {
  test('the slice status is fresh at n exactly when it reads "n²" with nothing in flight, as sliceStatusText writes it', () => {
    const shown = mountainShown(airAndGround(128, 3), 128);
    const draft = mountainShown(airAndGround(32, 3), 32);
    const text = (s: SliceShown | null, key: string | null, pending: { sessionEpoch: number; key: string; n: number } | null, epoch: number) =>
      sliceStatusText({ shown: s, key, pending }, epoch);
    expect(freshSlice(text(shown, 'k', null, 1), 128)).toBe(true);
    expect(freshSlice(text(draft, 'k', null, 1), 32)).toBe(true);
    expect(freshSlice(text(draft, 'k', { sessionEpoch: 1, key: 'k', n: 128 }, 1), 128)).toBe(false);
    expect(freshSlice(text(draft, 'k', { sessionEpoch: 1, key: 'k', n: 128 }, 1), 32)).toBe(false);
    expect(freshSlice(text(shown, 'k', null, 2), 128)).toBe(false);
    expect(freshSlice(text(shown, 'other', null, 1), 128)).toBe(false);
    expect(freshSlice(text(null, 'k', { sessionEpoch: 1, key: 'k', n: 32 }, 1), 128)).toBe(false);
  });

  test('the histogram text reads back as the statistics it prints, constant fields included', () => {
    for (const values of [airAndGround(128, 3), airAndGround(32, 5), Float64Array.from([1e-7, 2.5, -1e9, 0.1234567, 7e12, -3])]) {
      const st = sliceStats(values)!;
      const got = parseSliceStats(histogramLabels(st).join('\n'));
      expect(got).toEqual({
        p1: Number(formatSliceValue(st.p1)), p50: Number(formatSliceValue(st.p50)), p99: Number(formatSliceValue(st.p99)),
        constant: null, below0: Number((100 * st.below0).toFixed(1)),
      });
    }
    expect(parseSliceStats(histogramLabels(sliceStats(new Float64Array(16).fill(-1e6))).join('\n'))).toEqual({ p1: -1e6, p50: -1e6, p99: -1e6, constant: -1e6, below0: null });
    expect(parseSliceStats(histogramLabels(sliceStats(Float64Array.from([Number.NaN, 1, Infinity]))).join('\n'))?.constant).toBe(1);
    expect(parseSliceStats('no finite value')).toBeNull();
    expect(parseSliceStats('')).toBeNull();
  });

  test('the islands const at -10 floors the air at -10 and keeps every sign: p1 is -10 and the share below 0 is unchanged', () => {
    const before = airAndGround(128, 3);
    const after = before.map((v) => Math.max(v, -10));
    const b = parseSliceStats(histogramLabels(sliceStats(before)).join('\n'))!;
    const a = parseSliceStats(histogramLabels(sliceStats(after)).join('\n'))!;
    expect(islandsFloorOk(b, a, -10)).toBe(true);
    expect(islandsFloorOk(b, b, -10)).toBe(false);
    // A floor that changed the solidity (here 1: every air value becomes solid) fails.
    const solid = parseSliceStats(histogramLabels(sliceStats(before.map((v) => Math.max(v, 1)))).join('\n'))!;
    expect(islandsFloorOk(b, solid, 1)).toBe(false);
  });

  test('the slice hover readout and the form\'s "value at the hover" line name the same voxel and value (probe == slice)', () => {
    const shown = mountainShown(airAndGround(128, 3), 128);
    for (const [px, py] of [[0, 0], [51, 40], [127, 127], [64, 100]] as const) {
      const h = sliceHoverText(shown, px, py);
      const r = parseSliceReadout(h.text);
      expect(r).not.toBeNull();
      expect([r!.x, r!.y, r!.z]).toEqual([h.voxel.x, h.voxel.y, h.voxel.z]);
      expect(r!.field).toBe('density');
      const line = `value at the hover: ${hoverLineText(h.voxel, r!.value, '')!}`;
      expect(hoverAgrees(h.text, line)).toBe(true);
      expect(hoverAgrees(h.text, `value at the hover: ${hoverLineText({ ...h.voxel, y: h.voxel.y + 1 }, r!.value, '')!}`)).toBe(false);
      expect(hoverAgrees(h.text, `value at the hover: ${hoverLineText(h.voxel, `${r!.value}1`, '')!}`)).toBe(false);
    }
    expect(parseSliceReadout('(1, 2, 3) · density NaN')).toEqual({ x: 1, y: 2, z: 3, field: 'density', value: 'NaN' });
    expect(parseSliceReadout('(1, 2, 3) · node −∞')?.value).toBe('−∞');
    expect(parseSliceReadout('hover the slice')).toBeNull();
    expect(hoverAgrees('(1, 2, 3) · density 4', 'value at the hover: …')).toBe(false);
  });

  test('the broken JSON replaces the islands tap\'s child op: the editor reports root.b.x UNKNOWN_OP (expr.ts reports it at the node)', () => {
    const r = applyPatch(SCHEMA, resolveProfile('default'), {});
    if (!r.ok) throw new Error('bad params');
    // The default tree, and the tree the smoke has at that step: islands -10, terrain muted to 0.
    const stepTree = JSON.parse(JSON.stringify(DEFAULT_DENSITY_TREE)) as { root: { a: { a: { a: { x: { a: Record<string, unknown> } } } }; b: { x: { v: number } } } };
    stepTree.root.b.x.v = -10;
    stepTree.root.a.a.a.x.a['mute'] = 0;
    for (const tree of [DEFAULT_DENSITY_TREE, stepTree]) {
      const text = printTree(tree, 'density').text;
      const broken = brokenIslandsJson(text);
      expect(broken).not.toBe(text);
      const parsed = parseTree(broken, 'density');
      if (!parsed.ok) throw new Error(parsed.error.message);
      const checked = checkLeafCandidate(r.value, 'density.defs', parsed.value);
      expect(checked.issues.map((i) => [i.path, i.code])).toEqual([['root.b.x', 'UNKNOWN_OP']]);
      expect(issueLineOk(issueText(checked.issues[0]!, 'density.defs'), 'root.b.x', 'UNKNOWN_OP')).toBe(true);
    }
    expect(() => brokenIslandsJson('{"root": {"op": "y"}, "defs": {}}')).toThrow(/islands/);
    expect(issueLineOk('root.b.x: UNKNOWN_OPX — unknown op "bogus"', 'root.b.x', 'UNKNOWN_OP')).toBe(false);
    expect(issueLineOk('root.b.x.v: UNKNOWN_OP — unknown op "bogus"', 'root.b.x', 'UNKNOWN_OP')).toBe(false);
  });

  test('a horizontal map click: the centre is the clicked block, clamped for the extent, and the axis labels name its square', () => {
    const view = { x: -1152, z: 8, bpp: 2, layer: 'relief' } as const;
    const box = { x: 0, y: 70, width: 1031, height: 527 };
    for (const [dx, dy] of [[150, 80], [0, 0], [-201.5, 33.25]] as const) {
      const sx = box.x + box.width / 2 + dx;
      const sy = box.y + box.height / 2 + dy;
      const [wx, wz] = screenToWorld(view, box.width, box.height, sx - box.x, sy - box.y);
      expect(clickCentre(view, box, sx, sy, 2048)).toEqual(clampCentre(wx, wz, 2048));
    }
    expect(clickCentre({ ...view, x: 524000 }, box, box.width, box.height / 2, 8192)[0]).toBe(524288 - 4096);
    for (const [cx, cz, e] of [[-852, 168, 2048], [-1152, 8, 8192], [0, 0, 256]] as const) {
      const st = { plane: 'horizontal', field: 'density', y: 63, extent: e, cx, cz } as const;
      expect(squareLabels(cx, cz, e)).toEqual(sliceAxisLabels(st, null));
    }
  });

  test('the square\'s centre cross is counted in the map canvas by its colour, the map view\'s', () => {
    expect(readFileSync(new URL('../../src/ui/map/mapView.ts', import.meta.url), 'utf8')).toContain(`ctx2d.strokeStyle = '#${SQUARE_RGB.map((c) => c.toString(16).padStart(2, '0')).join('')}';`);
    const w = 40;
    const rgba = new Uint8ClampedArray(w * w * 4).fill(30);
    const paint = (x: number, y: number, c: readonly number[]) => { rgba.set([c[0]!, c[1]!, c[2]!, 255], 4 * (y * w + x)); };
    expect(crossPixels(rgba, w, 20, 20)).toBe(0);
    for (let d = -5; d <= 5; d++) { paint(20 + d, 20, SQUARE_RGB); paint(20, 20 + d, SQUARE_RGB); }
    expect(crossPixels(rgba, w, 20, 20)).toBe(21);
    expect(crossPixels(rgba, w, 30, 30)).toBe(0);
    // Antialiased pixels within 24 of the colour per channel count; the cut line's white does not.
    paint(19, 19, [140, 200, 225]);
    paint(21, 21, [255, 255, 255]);
    expect(crossPixels(rgba, w, 20, 20)).toBe(22);
    // The window is clipped at the canvas edges.
    expect(crossPixels(rgba, w, 0, 0)).toBe(0);
  });

  test('the stacked layout\'s screenshot: the viewport that makes the Density tab 800 px wide', () => {
    expect(densityLayout(800)).toBe('stack');
    expect(densityLayout(1400)).toBe('grid');
    expect(viewportForDrawer({ viewport: 1400, drawer: 1400 }, 800)).toBe(800);
    expect(viewportForDrawer({ viewport: 1400, drawer: 1384 }, 800)).toBe(816);
    expect(() => viewportForDrawer({ viewport: 1400, drawer: 0 }, 800)).toThrow(RangeError);
  });

  test('the density steps open the rows above the terrain tap before the start\'s row list is read (SP6a §1.1, Task 4\'s showTerrainRow)', () => {
    // The rows the mute opens stay open after the Undo, so the "tree rows show the default" check compares with a list
    // read with them already open (the smoke's 'density json' failure before push A).
    const src = readFileSync(new URL('../tools/uiSmoke.ts', import.meta.url), 'utf8');
    const start = src.indexOf('async function runDensity(');
    expect(start).toBeGreaterThan(-1);
    const body = src.slice(start, src.indexOf('\n}\n', start));
    const opened = body.indexOf('await showTerrainRow(p);');
    const rows0 = body.indexOf('const rows0 = ');
    const compared = body.indexOf('sameJson(rows, rows0)');
    expect([opened, rows0, compared].every((i) => i > -1)).toBe(true);
    expect(opened).toBeLessThan(rows0);
    expect(rows0).toBeLessThan(compared);
  });

  test('times are reported as their median and every run', () => {
    expect(timesText([300.4, 100.2, 200.7])).toBe('p50 201 ms (100, 201, 300)');
    expect(timesText([5])).toBe('p50 5 ms (5)');
    expect(timesText([4, 1, 3, 2])).toBe('p50 2 ms (1, 2, 3, 4)');
    expect(() => timesText([])).toThrow(RangeError);
  });
});

/** A slice with `fill(i, y)` → [state, water] per sample i and y (air and no fluid where it returns null; no cave tag). */
function slice(fill: (i: number, y: number) => readonly [number, boolean] | null): { blocks: Uint16Array<ArrayBuffer>; fluid: Uint8Array<ArrayBuffer>; cave: Uint8Array<ArrayBuffer> } {
  const blocks = new Uint16Array(SLICE_SAMPLES);
  const fluid = new Uint8Array(SLICE_SAMPLES);
  for (let i = 0; i < 512; i++) {
    for (let y = -64; y <= 319; y++) {
      const v = fill(i, y);
      if (v === null) continue;
      blocks[sliceIndex(i, y)] = v[0];
      if (v[1]) fluid[sliceIndex(i, y)] = WATER_SOURCE;
    }
  }
  return { blocks, fluid, cave: new Uint8Array(SLICE_SAMPLES) };
}

/** Ground (stone, bedrock at −64) up to `ground`, water above it to 63 when `ground` < 63, and an island run [lo, hi] (grass-topped). */
const islandColumn = (ground: number, island: readonly [number, number] | null) => (_i: number, y: number): readonly [number, boolean] | null => {
  if (y === -64) return [BEDROCK, false];
  if (y <= ground) return [STONE, false];
  if (island !== null && y >= island[0] && y <= island[1]) return [y === island[1] ? GRASS_BLOCK : STONE, false];
  if (y <= 63) return [AIR, true];
  return null;
};

describe('UI smoke test: the preset profiles step and the preset shots (SP3e spec §8)', () => {
  test('the presets are the three drafts in PROFILE_IDS order, and the select lists the six ready profiles (cave_heavy from SP6b)', () => {
    expect(SMOKE_PRESETS).toEqual(WINDOW_PRESETS);
    expect(SMOKE_PRESETS).toEqual(DRAFT_PRESETS);
    expect(READY_PROFILES).toEqual(profileOptions());
    expect(READY_PROFILES).toEqual(['default', 'large_biomes', 'archipelago', 'amplified', 'floating_islands', 'cave_heavy']);
  });

  test('each line is 1,024 blocks along x centred on the golden window\'s centre, drawn at 2 blocks/px; the review slice is its middle half', () => {
    for (const preset of SMOKE_PRESETS) {
      const w = sp3eWindow(preset);
      expect(presetCentre(preset)).toEqual([w.centreX, w.centreZ]);
      const { view, a, b } = presetLine(preset);
      expect(view).toEqual({ x: w.centreX, z: w.centreZ, bpp: 2, layer: 'relief' });
      expect(a).toEqual([w.centreX - 512, w.centreZ]);
      expect(b).toEqual([w.centreX + 512, w.centreZ]);
      // ± 256 CSS px from the canvas centre, as the mountain line.
      expect((b[0] - a[0]) / view.bpp).toBe(512);
      const site = siteLine(presetReviewSite(preset, { x: w.centreX, z: w.centreZ }));
      expect(site).toEqual({ z: w.centreZ, x0: a[0] + 256, n: 512 });
    }
    expect(presetLine('amplified').a).toEqual([-1152, 0]);
    expect(() => presetCentre('default' as SmokePreset)).toThrow(RangeError);
    expect(() => presetCentre('toString' as SmokePreset)).toThrow(RangeError);
  });

  test('a preset page opens by URL: mapHash({...START, profile, view}) is the page\'s encoding, and the page accepts the ready profile', () => {
    expect(START).toEqual(DEFAULT_MAP_STATE);
    for (const preset of SMOKE_PRESETS) {
      const [x, z] = presetCentre(preset);
      for (const view of [presetLine(preset).view, { x, z, bpp: PRESET_MAP.bpp, layer: 'biome' }, { x, z, bpp: PRESET_MAP.bpp, layer: 'islandMask' }]) {
        const s = presetState(preset, view);
        expect(s).toEqual({ ...START, profile: preset, view });
        expect(mapHash(s)).toBe(encodeMapState(s as MapState));
        expect(decodeMapState(mapHash(s))).toEqual({ state: s, error: null });
      }
    }
    // cave_heavy is ready from SP6b (its spec §14.1): the page opens it.
    const heavy = presetState('cave_heavy', START.view);
    expect(decodeMapState(mapHash(heavy))).toEqual({ state: heavy, error: null });
  });

  test('the maps cover 4096 × 4096 blocks at 16 blocks/px; the five preset shots in the order they are taken', () => {
    expect(PRESET_MAP.px * PRESET_MAP.bpp).toBe(4096);
    expect(PRESET_SHOTS).toEqual([
      'preset-archipelago.png', 'preset-amplified.png', 'preset-floating_islands.png', 'preset-archipelago-map.png', 'preset-floating_islands-islandMask.png',
    ]);
    expect(PRESET_SHOTS.slice(0, 3)).toEqual(SMOKE_PRESETS.map((p) => `preset-${p}.png`));
  });

  test('the five preset shots are committed in assets/sp3e: the Voxels pages at 1400 × 900, the maps as 256 × 256 clips', () => {
    for (const name of PRESET_SHOTS) {
      const png = readFileSync(new URL(`../../docs/superpowers/specs/assets/sp3e/${name}`, import.meta.url));
      expect(png.subarray(1, 4).toString('latin1'), name).toBe('PNG');
      const size = [png.readUInt32BE(16), png.readUInt32BE(20)];
      expect(size, name).toEqual(name.endsWith('-map.png') || name.endsWith('-islandMask.png') ? [PRESET_MAP.px, PRESET_MAP.px] : [VIEWPORT.width, VIEWPORT.height]);
    }
  });

  test('the Voxels summary: amplified needs a ground top ≥ 250, floating_islands ≥ 193, archipelago water on the line', () => {
    expect(PRESET_TOP_MIN).toEqual({ amplified: 250, floating_islands: 193 });
    const summary = (ground: number, island: readonly [number, number] | null) => sliceSummary(slice(islandColumn(ground, island)));
    expect(summaryTopMax(summary(250, null))).toBe(250);
    expect(summaryTopMax(summary(40, [200, 230]))).toBe(230);
    expect(summaryTopMax('no ground · no water')).toBeNull();
    expect(summaryTopMax('ground top y 1 to 2')).toBeNull();
    expect(presetSummaryOk('amplified', summary(250, null))).toBe(true);
    expect(presetSummaryOk('amplified', summary(249, null))).toBe(false);
    expect(presetSummaryOk('floating_islands', summary(40, [181, 193]))).toBe(true);
    expect(presetSummaryOk('floating_islands', summary(40, [181, 192]))).toBe(false);
    expect(presetSummaryOk('floating_islands', summary(192, null))).toBe(false);
    expect(presetSummaryOk('archipelago', summary(40, null))).toBe(true);
    expect(presetSummaryOk('archipelago', summary(70, null))).toBe(false);
    // Summaries recorded in the before/after sets (Checkpoint M, Task 19).
    expect(presetSummaryOk('amplified', 'ground top y 104 to 308 · no water')).toBe(true);
    expect(presetSummaryOk('floating_islands', 'ground top y 23 to 251 · water on 97.5 % of the line, up to 40 deep')).toBe(true);
    expect(presetSummaryOk('archipelago', 'ground top y 20 to 86 · water on 44.5 % of the line, up to 43 deep')).toBe(true);
    for (const p of SMOKE_PRESETS) expect(presetSummaryOk(p, '')).toBe(false);
  });

  test('a slice image\'s column i is what getImageData(i, 0, 1, 384) reads', () => {
    const rgba = sliceRgba(slice((i, y) => (y <= (i % 50) ? [STONE, false] : null)));
    for (const i of [0, 7, 255, 511]) {
      const col = sliceColumn(rgba, i);
      expect(col).toHaveLength(4 * 384);
      expect(groundTopRow(col)).toBe(319 - (i % 50));
      expect(col.slice(4 * 383, 4 * 384)).toEqual(Array.from(rgba.slice(4 * (383 * 512 + i), 4 * (383 * 512 + i) + 4)));
    }
    expect(() => sliceColumn(rgba, 512)).toThrow(RangeError);
    expect(() => sliceColumn(new Uint8ClampedArray(16), 0)).toThrow(/512 × 384/);
  });

  test('water pixels are the water colour darkened with depth; no block, the sky nor the sea line is water', () => {
    expect(WATER_RGB).toEqual(VOXEL_COLORS.water);
    for (let depth = 0; depth <= 80; depth++) {
      const [r, g, b] = voxelRgb(AIR, WATER_SOURCE, depth);
      expect(waterPixel(r, g, b), `depth ${depth}`).toBe(true);
    }
    for (const k of voxelLegend()) expect(waterPixel(...k.rgb), k.label).toBe(false);
    expect(waterPixel(...VOXEL_COLORS.seaLevel)).toBe(false);
  });

  test('islandOverGround finds an island run (bottom ≥ 181) with air and water under it down to the ground, and the ground\'s top row', () => {
    expect(ISLAND_MIN_BOTTOM_Y).toBe(ISLAND_RUN_MIN_BOTTOM);
    const col = (ground: number, island: readonly [number, number] | null) => sliceColumn(sliceRgba(slice(islandColumn(ground, island))), 3);
    expect(islandOverGround(col(40, [200, 230]))).toEqual({ islandTop: 230, islandBottom: 200, groundRow: 319 - 40 });
    // Over land: only air under the island.
    expect(islandOverGround(col(90, [181, 181]))).toEqual({ islandTop: 181, islandBottom: 181, groundRow: 319 - 90 });
    // A run whose bottom is 180 is ground (a peak or an overhang lip), not an island.
    expect(islandOverGround(col(40, [180, 230]))).toBeNull();
    expect(islandOverGround(col(40, null))).toBeNull();
    expect(islandOverGround(col(150, null))).toBeNull();
    // An island over nothing, and an all-air column.
    expect(islandOverGround(sliceColumn(sliceRgba(slice((_i, y) => (y >= 200 && y <= 230 ? [STONE, false] : null))), 0))).toBeNull();
    expect(islandOverGround(sliceColumn(sliceRgba(slice(() => null)), 0))).toBeNull();
    expect(() => islandOverGround(new Uint8ClampedArray(16))).toThrow(/384 RGBA pixels/);
  });

  test('the biome layer\'s colours and families are the registry\'s; map pixels count as ocean, land or other (river, blends, overlays)', () => {
    expect(BIOME_RGB).toEqual(SURFACE_BIOMES.map((_, id) => [biomeFamily(id), biomeColor(id)]));
    const px = (c: number) => [c >> 16, (c >> 8) & 255, c & 255, 255];
    const color = (n: string) => biomeColor(SURFACE_BIOMES.findIndex((b) => b === n));
    const ocean = color('deep_ocean');
    const plains = color('plains');
    // Within 6 per channel of a colour counts (a smoothed tile edge); half-way between two colours does not.
    const near = [(ocean >> 16) + 5, ((ocean >> 8) & 255) - 4, (ocean & 255) + 6, 255];
    const mid = [16, 8, 0].map((s) => Math.round(((ocean >> s) & 255) / 2 + ((plains >> s) & 255) / 2));
    const rgba = [...px(ocean), ...px(color('warm_ocean')), ...near, ...px(plains), ...px(color('beach')), ...px(color('river')), ...mid, 255, ...px(0xff3b30)];
    expect(biomePixels(rgba)).toEqual({ ocean: 3, land: 2, other: 3 });
    expect(oceanAndLandOk({ ocean: 1, land: 1, other: 98 })).toBe(true);
    expect(oceanAndLandOk({ ocean: 1, land: 0, other: 99 })).toBe(false);
    expect(oceanAndLandOk({ ocean: 0, land: 50, other: 50 })).toBe(false);
    expect(oceanAndLandOk({ ocean: 0, land: 0, other: 0 })).toBe(false);
    // 1 % of 256²: 656 px of ocean among land passes, 655 does not.
    expect(oceanAndLandOk({ ocean: 656, land: 65536 - 656, other: 0 })).toBe(true);
    expect(oceanAndLandOk({ ocean: 655, land: 65536 - 655, other: 0 })).toBe(false);
  });

  test('distinct colours count those covering at least minPixels pixels (a stray overlay pixel does not make a second colour)', () => {
    const img = (counts: ReadonlyArray<readonly [number, number]>) => counts.flatMap(([c, n]) => Array.from({ length: n }, () => [c >> 16, (c >> 8) & 255, c & 255, 255]).flat());
    expect(distinctColours(img([[0x101010, 400]]))).toBe(1);
    expect(distinctColours(img([[0x101010, 400], [0xff3b30, 15]]))).toBe(1);
    expect(distinctColours(img([[0x101010, 400], [0xff3b30, 16]]))).toBe(2);
    expect(distinctColours(img([[0x101010, 4], [0x202020, 4], [0x303030, 4]]), 4)).toBe(3);
    expect(distinctColours([])).toBe(0);
    // A flat mask layer plus the 32-px spawn marker ring is one colour at the 1 % threshold of the 256² square (656 px), not two.
    expect(distinctColours(img([[0x0d0887, 65536 - 32], [0xff3b30, 32]]), 656)).toBe(1);
    expect(distinctColours(img([[0x0d0887, 65536 - 656], [0xf0f921, 656]]), 656)).toBe(2);
  });
});

describe('UI smoke test: the 3D world steps (SP4a spec §9.6)', () => {
  test('pixelDiffShare: the share of pixels where any channel differs by more than tol', () => {
    const a = new Uint8Array([10, 20, 30, 255, 40, 50, 60, 255, 70, 80, 90, 255, 100, 110, 120, 255]);
    expect(pixelDiffShare(a, a.slice(), 2)).toBe(0);
    // Half the pixels differ by 3 (one channel each): 0.5 at tol 2; by 2: 0.
    const by = (d: number) => { const b = a.slice(); b[0]! += d; b[4 + 2]! -= d; return b; };
    expect(pixelDiffShare(a, by(3), 2)).toBe(0.5);
    expect(pixelDiffShare(a, by(2), 2)).toBe(0);
    // Every channel counts, alpha included, and a pixel counts once however many channels differ.
    const all = a.slice();
    for (let i = 0; i < 4; i++) all[12 + i]! -= 9;
    all[3] = 200;
    expect(pixelDiffShare(a, all, 2)).toBe(0.5);
    expect(pixelDiffShare(new Uint8Array(0), new Uint8Array(0), 2)).toBe(0);
    expect(() => pixelDiffShare(a, a.subarray(0, 12), 2)).toThrow(RangeError);
    expect(() => pixelDiffShare(a.subarray(0, 6), a.subarray(0, 6), 2)).toThrow(RangeError);
  });

  test('leaving a revealed world page: Chrome\'s blocked-beforeunload notice is ignored for the world pages only', () => {
    const text = "Blocked attempt to show a 'beforeunload' confirmation panel for a frame that never had a user gesture since its load. https://www.chromestatus.com/feature/5082396709879808";
    expect(leaveGuardLog(text, 'http://127.0.0.1:4000/?rd=4')).toBe(true);
    expect(leaveGuardLog(text, `http://127.0.0.1:4000/${worldMeshQuery('mesh')}`)).toBe(true);
    // A saved world's page (SP5b spec §1.1) is a world page too; its menu (`/`, `/?notice=locked`) is not.
    expect(leaveGuardLog(text, 'http://127.0.0.1:4000/?world=abc&wiTest=1')).toBe(true);
    expect(leaveGuardLog(text, 'http://127.0.0.1:4000/?world=abc')).toBe(true);
    expect(leaveGuardLog(text, 'http://127.0.0.1:4000/?notice=locked')).toBe(false);
    expect(leaveGuardLog(text, 'http://127.0.0.1:4000/')).toBe(false);
    expect(leaveGuardLog(text, 'http://127.0.0.1:4000/?map#abc')).toBe(false);
    expect(leaveGuardLog(text, undefined)).toBe(false);
    expect(leaveGuardLog('Uncaught TypeError: x', 'http://127.0.0.1:4000/?rd=4')).toBe(false);
  });

  test('the smoke Chrome renders through SwiftShader (spec §9.6)', () => {
    expect(SWIFTSHADER_ARGS).toEqual(['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']);
  });
  test('the smoke Chrome is muted, and runs the sounds\' step after the gallery\'s (SP8c1 spec §7.3)', () => {
    expect(MUTE_ARGS).toEqual(['--mute-audio']);
    const src = readFileSync(new URL('../tools/uiSmoke.ts', import.meta.url), 'utf8');
    expect(src).toContain('...SWIFTSHADER_ARGS, ...MUTE_ARGS], env: {} });');
    expect(src).toContain('  await runTextures(t);\n\n  await runSounds(t);\n');
    expect(SOUNDS_MADE_MS).toBe(120_000);
    const wav = smokeWav();
    expect([wav.toString('latin1', 0, 4), wav.readUInt32LE(4), wav.toString('latin1', 8, 16), wav.readUInt32LE(24), wav.readUInt32LE(40)])
      .toEqual(['RIFF', wav.length - 8, 'WAVEfmt ', 48000, wav.length - 44]);
    expect(src).toContain("const dir = mkdtempSync(join(tmpdir(), 'wi10-smoke-clip-'));"); // no audio file in the repository
  });

  test('the start step\'s second hash names seed 7 in ?map\'s encoding', () => {
    const d = decodeMapState(START_SEED_7_HASH);
    expect(d.error).toBeNull();
    expect(d.state.seed).toBe('7');
    expect(d.state.profile).toBe('default');
  });

  test('world-mesh loads at seed 42\'s spawn (the literal is findSpawn\'s) with the capture mode, at RD 4, for both renderers', () => {
    const spawn = findSpawn(ctxFor('42'));
    expect([PARITY_VIEW.at.x, PARITY_VIEW.at.z]).toEqual([spawn.x, spawn.z]);
    expect(WORLD_RD).toBe(4);
    for (const renderer of ['mesh', 'batch'] as const) {
      const url = worldMeshQuery(renderer);
      expect(url.startsWith('?rd=4&')).toBe(true);
      const q = parseWorldQuery(new URLSearchParams(url));
      expect(q).toEqual({
        at: PARITY_VIEW.at, y: PARITY_VIEW.y, yaw: PARITY_VIEW.yaw, pitch: PARITY_VIEW.pitch, rd: 4, workers: null, renderer, shot: true, time: null, world: null, enterBench: false, db: null,
      });
    }
    // The page's own default hour in the capture mode is the opening 08:00 (main.ts: q.time ?? 8).
    expect(PARITY_TOL).toBe(2);
    expect(PARITY_MAX_SHARE).toBe(0.01);
  });
});

describe('UI smoke test: the water parity view (final review B-I1)', () => {
  test('world-mesh also loads the ocean site of review-ocean.png at RD 4, both renderers, saved as world-mesh-water.png', () => {
    expect(PARITY_WATER_VIEW.at).toEqual({ x: -939, z: -782 });
    expect(PARITY_VIEWS.map((v) => [v.name, v.file])).toEqual([['spawn', 'world-mesh.png'], ['water', 'world-mesh-water.png']]);
    expect(PARITY_VIEWS[0]!.view).toBe(PARITY_VIEW);
    expect(PARITY_VIEWS[1]!.view).toBe(PARITY_WATER_VIEW);
    for (const renderer of ['mesh', 'batch'] as const) {
      const q = parseWorldQuery(new URLSearchParams(worldMeshQuery(renderer, PARITY_WATER_VIEW)));
      expect(q).toEqual({
        at: PARITY_WATER_VIEW.at, y: PARITY_WATER_VIEW.y, yaw: PARITY_WATER_VIEW.yaw, pitch: PARITY_WATER_VIEW.pitch, rd: 4, workers: null, renderer, shot: true, time: null, world: null, enterBench: false, db: null,
      });
    }
    // The default view is still the spawn's.
    expect(worldMeshQuery('mesh')).toBe(worldMeshQuery('mesh', PARITY_VIEW));
  });

  test('the water view looks down at open water within the fog (RD 4: 0-56 blocks), with a shore near the camera', () => {
    const ctx = ctxFor('42');
    const v = PARITY_WATER_VIEW;
    expect(v.y).toBeGreaterThan(SEA_LEVEL);
    expect(v.pitch).toBeLessThan(0);
    // The centre ray meets the sea plane well inside the fog's end, over water (the 2D surface estimate below the sea).
    const [lx, ly, lz] = lookVector(v.yaw, v.pitch);
    const t = (SEA_LEVEL - v.y) / ly;
    const hit = { x: v.at.x + lx * t, z: v.at.z + lz * t, d: t };
    expect(hit.d).toBeLessThan(40);
    expect(columnPoint(ctx, Math.round(hit.x), Math.round(hit.z)).surfaceEst).toBeLessThan(SEA_LEVEL - 4);
    // A shore: land above the sea within 24 blocks of the camera.
    let land = false;
    for (let dz = -24; dz <= 24 && !land; dz += 4) for (let dx = -24; dx <= 24 && !land; dx += 4) land = columnPoint(ctx, v.at.x + dx, v.at.z + dz).surfaceEst >= SEA_LEVEL;
    expect(land).toBe(true);
  });
});

/** The world HUD's data as the page passes it, at a camera position, RD and revealed count. */
function hudData(o: { x: number; y: number; z: number; rd: number; revealed: number; kind: 'batch' | 'mesh'; mode?: HudData['mode'] }): HudData {
  const stage = { done: 69, needed: 69, inFlight: 0, queued: 0 };
  return {
    frame: { fps: 9.5, p50: 104.2, p95: 130.9, count: 40 },
    stages: { T: stage, D: stage, L: stage, MESH: stage },
    stale: 0,
    needed: 69,
    sections: 412,
    revealed: o.revealed,
    genCap: 3,
    dropped: 0,
    failed: 0,
    drawCalls: 33,
    triangles: 190_000,
    position: { x: o.x, y: o.y, z: o.z },
    mode: o.mode ?? 'fly',
    speed: SPEED_DEFAULT,
    time: OPENING_T,
    timeSpeed: 1,
    rdTarget: o.rd,
    rdFog: o.rd - 0.25,
    workers: 4,
    liveWorkers: 4,
    regions: 9,
    gpuMB: 31.4,
    sectionRenderer: o.kind,
    renderer: 'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)), SwiftShader driver)',
    edit: null,
    xray: null,
    sim: null,
  };
}

describe('UI smoke test: the stream step and data-renderer (SP4b spec §8.6)', () => {
  let dom: ReturnType<typeof installDom>;
  beforeEach(() => {
    dom = installDom();
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  /** The HUD's rows as the smoke reads them in the page: each row's text, one per line. */
  const hudText = (d: HudData): string => {
    const h = mountWorldHud(dom.body as unknown as HTMLElement, () => d);
    const text = dom.body.querySelectorAll('div').filter((e) => e.className !== 'world-hud').map((e) => e.textContent).join('\n');
    h.dispose();
    return text;
  };

  test('parseHud reads the revealed count, the target RD and the camera position from the real HUD\'s rows', () => {
    expect(parseHud(hudText(hudData({ x: 0.5, y: 112, z: -47.25, rd: 4, revealed: 69, kind: 'batch' })))).toEqual({ revealed: 69, rd: 4, x: 0.5, y: 112, z: -47.3 });
    expect(parseHud(hudText(hudData({ x: -31249.5, y: -12, z: 1024, rd: 6, revealed: 1234, kind: 'mesh' })))).toEqual({ revealed: 1234, rd: 6, x: -31249.5, y: -12, z: 1024 });
  });

  test('parseHud reads the position from a `Fly · x …` and a `Walk · x …` row of `mountWorldHud` (SP5a spec §4.6)', () => {
    const fly = hudText(hudData({ x: 0.5, y: 112, z: -47.25, rd: 4, revealed: 69, kind: 'batch', mode: 'fly' }));
    expect(fly).toMatch(/^Fly · x 0\.5 y 112\.0 z -47\.3 · /m);
    expect(parseHud(fly)).toEqual({ revealed: 69, rd: 4, x: 0.5, y: 112, z: -47.3 });
    const walk = hudText(hudData({ x: -31249.5, y: 65.62, z: 1024, rd: 4, revealed: 69, kind: 'batch', mode: 'walk' }));
    expect(walk).toMatch(/^Walk · x -31249\.5 y 65\.6 z 1024\.0 · /m);
    expect(parseHud(walk)).toEqual({ revealed: 69, rd: 4, x: -31249.5, y: 65.6, z: 1024 });
    // The bare row (SP4b's) still reads; another prefix does not.
    expect(parseHud('revealed 1\nx 1.0 y 2.0 z 3.0 · column 0, 0\nRD 4 (fog 4.0)')).toEqual({ revealed: 1, rd: 4, x: 1, y: 2, z: 3 });
    expect(parseHud('revealed 1\nSwim · x 1.0 y 2.0 z 3.0 · column 0, 0\nRD 4 (fog 4.0)')).toBeNull();
  });

  test('parseHud: the RD is the target\'s (not the fog\'s), and a HUD without its rows reads null', () => {
    const text = hudText(hudData({ x: 1, y: 2, z: 3, rd: 6, revealed: 70, kind: 'batch' }));
    // The fog's 5.8 follows on the same row; the target is 6.
    expect(text).toContain('RD 6 (fog 5.8)');
    expect(parseHud(text)?.rd).toBe(6);
    expect(parseHud('')).toBeNull();
    expect(parseHud('columns T 1/1 · D 1/1 · L 1/1 · meshed 1/1 · revealed 1 · sections 2')).toBeNull();
    expect(parseHud('x 1.0 y 2.0 z 3.0 · column 0, 0\nRD 4 (fog 4.0) · workers 4/4 · batch')).toBeNull();
    // `revealed` alone, not part of another word.
    expect(parseHud('unrevealed 5\nx 1.0 y 2.0 z 3.0 · column 0, 0\nRD 4 (fog 4.0)')).toBeNull();
  });

  test('hudMoved is the horizontal distance: W at 12 blocks/s for 4 s moves about 47 blocks, more than the 40 asserted', () => {
    expect(hudMoved({ x: 0, z: 0 }, { x: 3, z: -4 })).toBe(5);
    expect(hudMoved({ x: 10, z: 10 }, { x: 10, z: 10 })).toBe(0);
    expect(STREAM_HOLD_MS).toBe(4000);
    expect(STREAM_MIN_MOVE).toBe(40);
    expect(SPEED_DEFAULT * (STREAM_HOLD_MS / 1000)).toBeGreaterThan(STREAM_MIN_MOVE);
  });

  test('the stream runs: /?rd=4 forced to batch, then mesh, saved as stream.png and stream-mesh.png; RD 6 within 30 s', () => {
    expect(STREAM_RUNS).toEqual([{ renderer: 'batch', file: 'stream.png' }, { renderer: 'mesh', file: 'stream-mesh.png' }]);
    for (const { renderer } of STREAM_RUNS) {
      expect(streamQuery(renderer)).toBe(`?rd=4&renderer=${renderer}`);
      const q = parseWorldQuery(new URLSearchParams(streamQuery(renderer)));
      expect(q.rd).toBe(4);
      expect(q.renderer).toBe(renderer);
      expect(q.shot).toBe(false);
    }
    expect(STREAM_RD).toBe(6);
    expect(STREAM_RD_MS).toBe(30_000);
  });

  /** A clock whose sleep advances its time, and a HUD whose `revealed` is `at(t)` at time t (null: no HUD rows). */
  const fakeHud = (at: (t: number) => number | null) => {
    let t = 0;
    const reads: number[] = [];
    return {
      reads,
      clock: { now: () => t, sleep: async (ms: number) => { t += ms; } },
      read: async (): Promise<HudRead | null> => {
        reads.push(t);
        const revealed = at(t);
        return revealed === null ? null : { revealed, rd: 4, x: 0, y: 100, z: -48 };
      },
    };
  };

  test('hudOnce: the stream step polls for the reveal W triggered, so a reveal landing after one 600 ms reading still counts (final review GOV-9)', async () => {
    // The reveal lands 1.6 s after W is released (a slow machine): a single reading at 600 ms sees 69, the poll sees 79.
    const h = fakeHud((t) => (t >= 1600 ? 79 : 69));
    const got = await hudOnce(h.read, (r) => r.revealed > 69, STREAM_REVEAL_MS, h.clock);
    expect(got?.revealed).toBe(79);
    expect(h.reads).toEqual([0, 250, 500, 750, 1000, 1250, 1500, 1750]);
    expect(HUD_POLL_MS).toBe(250);
    expect(STREAM_REVEAL_MS).toBe(5000);
  });

  test('hudOnce: a missing HUD row is read again; null when the predicate never holds within the bound', async () => {
    const missing = fakeHud((t) => (t < 500 ? null : 70));
    expect((await hudOnce(missing.read, (r) => r.revealed > 69, STREAM_REVEAL_MS, missing.clock))?.revealed).toBe(70);
    expect(missing.reads).toEqual([0, 250, 500]);
    const never = fakeHud(() => 69);
    expect(await hudOnce(never.read, (r) => r.revealed > 69, STREAM_REVEAL_MS, never.clock)).toBeNull();
    expect(never.reads.at(-1)).toBe(STREAM_REVEAL_MS);
    expect(never.reads).toHaveLength(STREAM_REVEAL_MS / HUD_POLL_MS + 1);
  });

  test('expectedRenderer is the page\'s choice: the forced renderer, else batch with WEBGL_multi_draw and mesh without', () => {
    for (const forced of [null, 'batch', 'mesh'] as const) {
      for (const multiDraw of [true, false]) expect(expectedRenderer(forced, multiDraw)).toBe(selectSectionRenderer({ multiDraw }, forced));
    }
  });
});

describe('UI smoke test: the overlay steps (SP4c spec §8.6)', () => {
  let dom: ReturnType<typeof installDom>;
  beforeEach(() => {
    dom = installDom();
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  test('the overlay runs: overlay on batch, overlay-mesh on mesh, at RD 4 with the test hook; 1920 × 1080, narrowed to 1,600 px for the stacked panel', () => {
    expect(OVERLAY_RUNS).toEqual([{ step: 'overlay', renderer: 'batch' }, { step: 'overlay-mesh', renderer: 'mesh' }]);
    for (const { step, renderer } of OVERLAY_RUNS) {
      expect(SMOKE_STEPS).toContain(step);
      expect(overlayQuery(renderer)).toBe(`?rd=4&renderer=${renderer}&wiTest=1`);
      const q = parseWorldQuery(new URLSearchParams(overlayQuery(renderer)));
      expect(q.rd).toBe(WORLD_RD);
    }
    expect(OVERLAY_VIEWPORT).toEqual({ width: 1920, height: 1080 });
    // Each half of the 1,920 px window is 960 px (the panel beside the map); at 1,600 px it is 800, under the
    // container query's 900 (the panel stacks), and B stays available (≥ 1,000 px).
    expect(OVERLAY_VIEWPORT.width / 2).toBeGreaterThanOrEqual(900);
    expect(OVERLAY_NARROW_WIDTH / 2).toBeLessThan(900);
    expect(OVERLAY_NARROW_WIDTH).toBeGreaterThanOrEqual(1000);
    // The narrow layout checks (the SP6a user's check, finding 2): the split half and `?map` both under 900 px.
    expect(CAVES_NARROW_VIEWPORT).toEqual({ width: OVERLAY_NARROW_WIDTH, height: 900 });
    expect(MAP_NARROW_WIDTH).toBe(850);
    expect(MAP_NARROW_WIDTH).toBeLessThan(900);
    // The caves step keeps its wide part and adds the narrow one; `density narrow` checks `?map` after "Edit in Density".
    const src = readFileSync(new URL('../tools/uiSmoke.ts', import.meta.url), 'utf8');
    const caves = src.slice(src.indexOf('async function cavesChecks('));
    expect(caves.indexOf('setViewport(p, OVERLAY_VIEWPORT.width, OVERLAY_VIEWPORT.height);')).toBeGreaterThan(0);
    expect(caves.indexOf('setViewport(p, nw, nh);')).toBeGreaterThan(caves.indexOf('setViewport(p, OVERLAY_VIEWPORT.width, OVERLAY_VIEWPORT.height);'));
    expect(caves.match(/await panesApart\(p\)/g)).toHaveLength(2);
    const narrow = src.slice(src.indexOf("t.step('density narrow:"), src.indexOf("t.step('density horizontal:"));
    expect(narrow).toContain('await setViewport(p, MAP_NARROW_WIDTH, VIEWPORT.height);');
    expect(narrow).toContain('await p.click(DENSITY_LINK);');
    expect(narrow).toContain('const edited = await panesApart(p);');
    // The side panel's read is pure (Task 55's minor): the tab's scroll is SIDE_TAB_HIT's, run after it; a missing tab
    // or button reads false instead of throwing.
    expect(PANES_APART).not.toContain('scrollIntoView');
    expect(PANES_APART).toContain("if (tab === null) return { apart: false, ...at, content: null };");
    expect(SIDE_TAB_HIT).toContain('if (button === null) return false;');
    expect(SIDE_TAB_HIT).toContain("button.scrollIntoView({ block: 'nearest' });");
    expect(SIDE_TAB_HIT).toContain("return hit !== null && hit.closest('.map-tabs') === button.parentElement;");
    expect(src).toContain("  const read = await p.eval<Omit<PanesApart, 'tabHit'> | null>(PANES_APART);\n  return read === null ? null : { ...read, tabHit: await p.eval<boolean>(SIDE_TAB_HIT) };");
    // "Cave slice" shows the slice (the user's check, R32 c): pure reads, at least half the canvas inside the window and
    // every clipping ancestor; side by side nothing scrolls, at the narrow window it is in view under the tree and form,
    // read before panesApart's scroll, with the Density tab hidden while the window narrowed.
    for (const read of [SLICE_IN_VIEW, PAGE_SCROLLS]) expect(read).not.toContain('scrollIntoView');
    expect(SLICE_IN_VIEW).toContain("root.querySelector('.map-drawer .it-slice > .sv > .sv-body .sv-box > .sv-image')");
    expect(SLICE_IN_VIEW).toContain("if (getComputedStyle(e).overflowY === 'visible') continue;");
    expect(SLICE_IN_VIEW).toContain('inView: r.height > 0 && visible >= r.height / 2,');
    const wide = caves.slice(0, caves.indexOf('setViewport(p, nw, nh);'));
    expect(wide.indexOf('const scrolls0 = await p.eval<Record<string, number | null>>(PAGE_SCROLLS);')).toBeLessThan(wide.indexOf("await p.click('#map-caves-slice');"));
    expect(wide).toContain("wideSlice.inView && scrolls1['document'] === scrolls0['document'] && scrolls1['map'] === scrolls0['map'] && scrolls1['drawer'] === 0 && scrolls1['slice'] === 0");
    const stacked = caves.slice(caves.indexOf('setViewport(p, nw, nh);'));
    expect(caves.indexOf("document.getElementById('map-drawer-tab-spline').click()")).toBeLessThan(caves.indexOf('setViewport(p, nw, nh);'));
    expect(stacked.indexOf('const sliceShown = await p.eval<SliceInView | null>(SLICE_IN_VIEW);')).toBeLessThan(stacked.indexOf('const sliced = await panesApart(p);'));
    expect(stacked).toContain('sliceShown !== null && sliceShown.inView');
    // The smoke's own viewport is unchanged.
    expect(VIEWPORT).toEqual({ width: 1400, height: 900 });
    expect(OVERLAY_SHOTS).toEqual({ full: 'review-overlay-full.png', split: 'review-overlay-split.png' });
    expect([OVERLAY_TILES_MS, OVERLAY_ARROW_MS, OVERLAY_REVEAL_MS, OVERLAY_APPLY_MS]).toEqual([5000, 5000, 10_000, 30_000]);
  });

  test('the landing literals are teleport.ts\'s (24 above the surface or the water, at most 400); smokeLandingY is landingY with null water for −∞', () => {
    expect(SMOKE_LANDING_ABOVE).toBe(LANDING_ABOVE);
    expect(SMOKE_LANDING_MAX_Y).toBe(LANDING_MAX_Y);
    expect([SMOKE_LANDING_ABOVE, SMOKE_LANDING_MAX_Y]).toEqual([24, 400]);
    for (const [surface, water] of [[66, null], [40, 63], [70, 63], [300, null], [390, null], [-20, 63]] as const) {
      expect(smokeLandingY({ surface, water })).toBe(landingY(surface, water ?? Number.NEGATIVE_INFINITY));
    }
    expect(smokeLandingY({ surface: 40, water: 63 })).toBe(87);
    expect(smokeLandingY({ surface: 390, water: null })).toBe(400);
  });

  test('the map opens at WORLD_MAP_BPP blocks/px centred on the camera: a click 300 px east of the arrow targets the block screenToWorld gives', () => {
    expect(SMOKE_WORLD_MAP_BPP).toBe(WORLD_MAP_BPP);
    expect(TELEPORT_EAST_PX).toBe(300);
    const canvas = { x: 0, y: 48, width: 1579, height: 700 };
    const camera = { x: 12.3, z: -40.7 };
    const click = { x: Math.round(canvas.x + canvas.width / 2 + TELEPORT_EAST_PX), y: Math.round(canvas.y + canvas.height / 2) };
    const got = teleportTarget(camera, canvas, click, SMOKE_WORLD_MAP_BPP);
    const [x, z] = screenToWorld({ x: camera.x, z: camera.z, bpp: WORLD_MAP_BPP, layer: 'biome' }, canvas.width, canvas.height, click.x - canvas.x, click.y - canvas.y);
    expect(got.x).toBeCloseTo(x, 9);
    expect(got.z).toBeCloseTo(z, 9);
    // About 1,200 blocks east: the old RD 4 disc is left behind.
    expect(got.x - camera.x).toBeGreaterThan(1190);
  });

  test('parseHudStale reads the real HUD\'s "stale n / needed" row; null while the world is not stale', () => {
    const hudText = (stale: number): string => {
      const h = mountWorldHud(dom.body as unknown as HTMLElement, () => ({ ...hudData({ x: 1, y: 90, z: 2, rd: 4, revealed: 81, kind: 'batch' }), stale, needed: 81 }));
      const text = dom.body.querySelectorAll('div').filter((e) => e.className !== 'world-hud').map((e) => e.textContent).join('\n');
      h.dispose();
      return text;
    };
    expect(parseHudStale(hudText(17))).toEqual({ stale: 17, needed: 81 });
    expect(parseHudStale(hudText(0))).toBeNull();
    expect(parseHud(hudText(17))?.revealed).toBe(81);
    expect(parseHudStale('unstale 3 / 4')).toBeNull();
  });

  test('hudStaleRowOk: the row with 0 < stale ≤ needed, or no row when the world already settled before the HUD\'s refresh (final review GOV-5)', () => {
    expect(hudStaleRowOk({ stale: 17, needed: 81 }, false)).toBe(true);
    expect(hudStaleRowOk({ stale: 81, needed: 81 }, false)).toBe(true);
    expect(hudStaleRowOk({ stale: 0, needed: 81 }, false)).toBe(false);
    expect(hudStaleRowOk({ stale: 82, needed: 81 }, false)).toBe(false);
    // No row: a pass only when stale() already read 0 (an undo that settled inside 250 ms), never while still stale.
    expect(hudStaleRowOk(null, true)).toBe(true);
    expect(hudStaleRowOk(null, false)).toBe(false);
  });

  test('liveEdit waits for the Undo/Redo notice (1.5 s) right after the act, before the stale and HUD waits (final review GOV-5)', () => {
    const src = readFileSync(new URL('../tools/uiSmoke.ts', import.meta.url), 'utf8');
    const start = src.indexOf('async function liveEdit(');
    expect(start).toBeGreaterThan(-1);
    const body = src.slice(start, src.indexOf('\n}\n', start));
    const act = body.indexOf('await act();');
    const noticeWait = body.indexOf('(${WORLD_NOTICES}).includes(');
    const staleWait = body.indexOf("'__wiTest.stale() > 0'");
    const hudWait = body.indexOf('the HUD\'s stale row');
    expect([act, noticeWait, staleWait, hudWait].every((i) => i > -1)).toBe(true);
    expect(act).toBeLessThan(noticeWait);
    expect(noticeWait).toBeLessThan(staleWait);
    expect(staleWait).toBeLessThan(hudWait);
    expect(body).toMatch(/hudStaleRowOk\(row, /);
  });

  test('previewMs reads the driver\'s lastLatencyMs from the toolbar status text (previewStatusText)', () => {
    const base = { lastLatencyMs: 212.4, pending: false, error: null } as const;
    expect(previewMs(previewStatusText(base as Parameters<typeof previewStatusText>[0]))).toBe(212);
    expect(previewMs(previewStatusText({ ...base, pending: true } as Parameters<typeof previewStatusText>[0]))).toBe(212);
    expect(previewMs(previewStatusText({ ...base, lastLatencyMs: null } as Parameters<typeof previewStatusText>[0]))).toBeNull();
    expect(previewMs('')).toBeNull();
  });

  test('storedMapMode reads mapMode from the settings the page saves under SETTINGS_KEY', () => {
    expect(SMOKE_SETTINGS_KEY).toBe(SETTINGS_KEY);
    expect(storedMapMode(JSON.stringify({ ...SETTINGS_DEFAULTS, mapMode: 'split' }))).toBe('split');
    expect(storedMapMode(JSON.stringify(SETTINGS_DEFAULTS))).toBe('full');
    expect(storedMapMode(null)).toBeNull();
    expect(storedMapMode('{nope')).toBeNull();
    expect(storedMapMode('{"mapMode":"wide"}')).toBeNull();
  });

  test('the leak check compares the listeners on window and document by target, type, phase and handler location', () => {
    const l = (type: string, line: number, useCapture = false) => ({ type, useCapture, scriptId: '7', lineNumber: line, columnNumber: 3 });
    expect(listenerKey('document', l('keydown', 10, true))).toBe('document keydown capture @7:10:3');
    const base = [listenerKey('window', l('resize', 1)), listenerKey('document', l('pointerlockchange', 2)), listenerKey('document', l('pointerlockchange', 9))];
    expect(listenerDiff(base, [...base].reverse())).toEqual({ added: [], gone: [] });
    // A listener the tool left behind, and a second copy of one already there, are both added.
    const leaked = [...base, listenerKey('window', l('keydown', 40)), listenerKey('window', l('resize', 1))];
    expect(listenerDiff(base, leaked)).toEqual({ added: ['window keydown @7:40:3', 'window resize @7:1:3'], gone: [] });
    expect(listenersLeakFree(listenerDiff(base, leaked), false)).toBe(false);
    // The click hint removes its own pointerlockchange listener once the pointer locks (worldPage.ts): allowed only
    // when the step's lock was granted, and only that one.
    const hintGone = listenerDiff(base, base.slice(0, 2));
    expect(hintGone).toEqual({ added: [], gone: ['document pointerlockchange @7:9:3'] });
    expect(listenersLeakFree(hintGone, true)).toBe(true);
    expect(listenersLeakFree(hintGone, false)).toBe(false);
    expect(listenersLeakFree(listenerDiff(base, base.slice(1)), true)).toBe(false);
    expect(listenersLeakFree(listenerDiff(base, base), false)).toBe(true);
  });
});

describe('UI smoke test: the map tool\'s dispose in the leak check (SP4c spec §8.6 step 7; SP6a Task 52, minors-2)', () => {
  const l = (type: string, script: string, useCapture = false) => ({ type, useCapture, scriptId: script, lineNumber: 1, columnNumber: 2 });

  test('the dispose, diffed against the listeners just before it, removes exactly the tool\'s window keydown and window pointerdown capture and adds none', () => {
    const before = [
      listenerKey('window', l('resize', '6')), listenerKey('document', l('pointerlockchange', '6')),
      listenerKey('window', l('keydown', '22')), listenerKey('window', l('pointerdown', '41', true)),
    ];
    const after = before.slice(0, 2);
    expect(TOOL_DISPOSE_REMOVES).toEqual(['window keydown', 'window pointerdown capture']);
    expect(toolDisposeClean(listenerDiff(before, after))).toBe(true);
    // A listener the dispose left (here its keydown) or one it added fails; so does one it removed beyond its own.
    expect(toolDisposeClean(listenerDiff(before, [...after, before[2]!]))).toBe(false);
    expect(toolDisposeClean(listenerDiff(before, [...after, listenerKey('window', l('blur', '22'))]))).toBe(false);
    expect(toolDisposeClean(listenerDiff(before, after.slice(1)))).toBe(false);
    expect(toolDisposeClean(listenerDiff(before, before))).toBe(false);
  });

  test('the overlay step checks the dispose\'s listener diff, its timers against the baseline and the tool-free session listeners (3: 11 with the tool in Task 48e\'s and 48f\'s runs)', () => {
    expect(TOOL_FREE_SESSION_LISTENERS).toBe(3);
    const src = readFileSync(new URL('../tools/uiSmoke.ts', import.meta.url), 'utf8');
    const step = src.slice(src.indexOf("  await p.eval('(__wiTest.disposeTool(), true)');"));
    const block = step.slice(0, step.indexOf('  // 8. The reload'));
    expect(block.length).toBeGreaterThan(0);
    expect(block).toContain('toolDisposeClean(listenerDiff(listeners, disposed))');
    expect(block).toContain('timersAfter <= baseline.timers');
    expect(block).toContain('sessionAfter === TOOL_FREE_SESSION_LISTENERS');
  });
});

describe('UI smoke test: the build and walk steps (SP5a spec §6.4)', () => {
  let dom: ReturnType<typeof installDom>;
  beforeEach(() => {
    dom = installDom();
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  test('the build page looks 60° down (the ground about 2.3 blocks away, within reach), the walk page faces −z (yaw 0); both at RD 4 on batch with the test hook', () => {
    expect(BUILD_QUERY).toBe('?rd=4&renderer=batch&wiTest=1&pitch=-60');
    expect(WALK_QUERY).toBe('?rd=4&renderer=batch&wiTest=1&yaw=0');
    const build = parseWorldQuery(new URLSearchParams(BUILD_QUERY));
    expect([build.rd, build.renderer, build.pitch]).toEqual([WORLD_RD, 'batch', -60]);
    const walk = parseWorldQuery(new URLSearchParams(WALK_QUERY));
    expect([walk.rd, walk.renderer, walk.yaw]).toEqual([WORLD_RD, 'batch', 0]);
    // Yaw 0 faces −z (ruling P42): W walks along the corridor.
    const [x, , z] = lookVector(0, 0);
    expect(x).toBeCloseTo(0, 12);
    expect(z).toBeCloseTo(-1, 12);
  });

  test('the palette lists 78 swatches: PLACEABLE\'s 75 types (SP6b\'s 7, obsidian, SP8a\'s 5 and SP8b1\'s 14 among them) and the 3 buckets', () => {
    const placeable = PLACEABLE.reduce((n, v) => n + v, 0);
    expect(placeable).toBe(75);
    expect(PALETTE_SWATCHES).toBe(placeable + 3);
    expect(PALETTE_SWATCHES).toBe(78);
    expect(paletteGroups('').reduce((n, g) => n + g.items.length, 0)).toBe(PALETTE_SWATCHES);
  });

  test('the state and fluid literals are the registry\'s (air, stone, torch, a water source)', () => {
    const stateOf = (id: string) => REGISTRY.stateOf(REGISTRY.typeId(id));
    expect(SMOKE_STATE).toEqual({ air: AIR, stone: STONE, cobblestone: stateOf('cobblestone'), torch: stateOf('torch'), obsidian: stateOf('obsidian') });
    expect(SMOKE_STATE).toEqual({ air: 0, stone: 1, cobblestone: 29, torch: 32, obsidian: 65 });
    expect(SMOKE_WATER_SOURCE).toBe(WATER_SOURCE);
    // The voxel beside a torch reads one step of falloff below its emission (14 → 13; final review GOV-7).
    expect(TORCH_MIN_LIGHT).toBe(EMIT[REGISTRY.stateOf(REGISTRY.typeId('torch'))]! - 1);
    expect(TORCH_MIN_LIGHT).toBe(13);
  });

  test('the torch check needs the spot dark before the torch: `dark < TORCH_MIN_LIGHT` is checked before the torch is posted (final review GOV-7)', () => {
    const src = readFileSync(new URL('../tools/uiSmoke.ts', import.meta.url), 'utf8');
    const read = src.indexOf('const dark = await p.eval<number>(LIT);');
    const dark = src.indexOf('t.check(dark < TORCH_MIN_LIGHT, ');
    const torch = src.indexOf('const torch = await hookEdit(p, at, SMOKE_STATE.torch);');
    expect([read, dark, torch].every((i) => i > -1)).toBe(true);
    expect(read).toBeLessThan(dark);
    expect(dark).toBeLessThan(torch);
  });

  test('acrossFace: the voxel across the hit face, the face literals FACE_*', () => {
    expect(SMOKE_FACE).toEqual({ north: FACE_NORTH, east: FACE_EAST, south: FACE_SOUTH, west: FACE_WEST, up: FACE_UP, down: FACE_DOWN });
    const at = (face: number) => acrossFace({ x: 5, y: 70, z: -3, face });
    expect(at(FACE_NORTH)).toEqual({ x: 5, y: 70, z: -4 });
    expect(at(FACE_SOUTH)).toEqual({ x: 5, y: 70, z: -2 });
    expect(at(FACE_EAST)).toEqual({ x: 6, y: 70, z: -3 });
    expect(at(FACE_WEST)).toEqual({ x: 4, y: 70, z: -3 });
    expect(at(FACE_UP)).toEqual({ x: 5, y: 71, z: -3 });
    expect(at(FACE_DOWN)).toEqual({ x: 5, y: 69, z: -3 });
  });

  test('parseHudEdits reads the edit count of the real HUD\'s "edit p95 n ms (k)" row; null before the first edit', () => {
    const hudText = (edit: HudData['edit']): string => {
      const h = mountWorldHud(dom.body as unknown as HTMLElement, () => ({ ...hudData({ x: 1, y: 90, z: 2, rd: 4, revealed: 81, kind: 'batch' }), edit }));
      const text = dom.body.querySelectorAll('div').filter((e) => e.className !== 'world-hud').map((e) => e.textContent).join('\n');
      h.dispose();
      return text;
    };
    expect(parseHudEdits(hudText({ p95: 41.7, count: 3 }))).toBe(3);
    expect(parseHudEdits(hudText({ p95: 120, count: 12 }))).toBe(12);
    expect(parseHudEdits(hudText(null))).toBeNull();
    expect(parseHudEdits('edit p95 ms (3)')).toBeNull();
  });

  test('walkCorridor: 3 voxels wide centred on the feet\'s column, along −z from the feet\'s row for 16 blocks: stone under the feet\'s level, air in the 2 layers above (ruling R30)', () => {
    expect(WALK_PATH_BLOCKS).toBe(16);
    const edits = walkCorridor({ x: -10.3, y: 70, z: 5.8 }, WALK_PATH_BLOCKS);
    // 17 rows (the feet's and 16 ahead) × 3 columns × 3 layers.
    expect(edits).toHaveLength(17 * 3 * 3);
    const at = (x: number, y: number, z: number) => edits.filter((e) => e.x === x && e.y === y && e.z === z).map((e) => e.state);
    for (let k = 0; k <= 16; k++) {
      for (const x of [-12, -11, -10]) {
        expect(at(x, 69, 5 - k)).toEqual([SMOKE_STATE.stone]);
        expect(at(x, 70, 5 - k)).toEqual([SMOKE_STATE.air]);
        expect(at(x, 71, 5 - k)).toEqual([SMOKE_STATE.air]);
      }
    }
    expect(edits.every((e) => e.x >= -12 && e.x <= -10 && e.z <= 5 && e.z >= -11 && e.y >= 69 && e.y <= 71)).toBe(true);
    // Feet a hair off the block top (the swept clip) still name its level.
    expect(walkCorridor({ x: 0.5, y: 64.0000001, z: 0.5 }, 1)[0]).toEqual({ x: -1, y: 63, z: 0, state: SMOKE_STATE.stone });
    expect(walkCorridor({ x: 0.5, y: 63.9999999, z: 0.5 }, 1)[0]).toEqual({ x: -1, y: 63, z: 0, state: SMOKE_STATE.stone });
  });

  test('the walk\'s pins: the ground within 3 s, W for 4 s moves more than 12 blocks, a jump rises more than 1', () => {
    expect([WALK_GROUND_MS, WALK_HOLD_MS, WALK_MIN_MOVE, JUMP_MIN_RISE]).toEqual([3000, 4000, 12, 1]);
  });

  test('walkSnapOk: once the snap clears, its y is heightAt; on land the feet also rest on the ground within 1e-3 (ruling R29)', () => {
    const feet = (o: Partial<{ y: number; onGround: boolean; snapPending: boolean; snapY: number | null }>) => ({
      x: 3.5, y: 71, z: -2.5, onGround: true, snapPending: false, snapY: 71, ...o,
    });
    expect(walkSnapOk(feet({}), 71, null)).toBe(true);
    expect(walkSnapOk(feet({ y: 71.0000001 }), 71, null)).toBe(true);
    expect(walkSnapOk(feet({ snapPending: true }), 71, null)).toBe(false);
    expect(walkSnapOk(feet({ snapY: null }), 71, null)).toBe(false);
    expect(walkSnapOk(feet({ snapY: 70 }), 71, null)).toBe(false);
    expect(walkSnapOk(feet({}), null, null)).toBe(false);
    // On land: still falling, or off the ground by more than 1e-3.
    expect(walkSnapOk(feet({ onGround: false }), 71, null)).toBe(false);
    expect(walkSnapOk(feet({ y: 71.01 }), 71, null)).toBe(false);
    // Over water (motionBlocking counts the fluid) the snapped body sinks: only the snap's y is checked.
    expect(walkSnapOk(feet({ y: 62.4, onGround: false }), 71, 63)).toBe(true);
    expect(walkSnapOk(null, 71, null)).toBe(false);
  });
});

describe('UI smoke test: the saved-world steps (SP5b spec §6.5)', () => {
  let dom: ReturnType<typeof installDom>;
  beforeEach(() => {
    dom = installDom();
    const local = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => local.get(k) ?? null, setItem: (k: string, v: string) => { local.set(k, v); }, removeItem: (k: string) => { local.delete(k); } });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  /** The worlds menu as `/` mounts it, over a MemoryKV; `navigate` records Create's and Play's URLs. */
  function mountMenu() {
    const navigate = vi.fn<(url: string) => void>();
    let ids = 0;
    const menu = mountWorldsMenu(dom.body as unknown as HTMLElement, {
      saves: createSaves(createMemoryKV()),
      locks: { request: () => Promise.reject(new Error('no lock in this test')) },
      random: () => [7, 0],
      newId: () => `w${++ids}`,
      now: () => 1_700_000_000_000,
      navigate,
      persistStorage: () => Promise.resolve(true),
      enterUnsaved: () => {},
      loadManifest: () => Promise.resolve<unknown>([]),
      rand: () => 0,
      notice: null,
      benchDb: null,
    });
    return { menu, navigate };
  }

  test('`start` reads the menu\'s seven ids: the three buttons and the four links, with their texts (SP5b spec §1.1)', () => {
    const { menu } = mountMenu();
    expect(START_BUTTONS.map((b) => b.id)).toEqual(['start-new', 'start-load', 'start-settings', 'start-map', 'start-selftest', 'start-textures', 'start-sounds']);
    for (const b of START_BUTTONS) {
      const e = dom.el(b.id);
      expect(e.textContent, b.id).toBe(b.text);
      expect(e.tagName === 'A' ? e.href : null, b.id).toBe(b.href);
    }
    menu.dispose();
  });

  test('the world the smoke opens after Create and on a new target is `/?world=<id>&wiTest=1`: Create\'s own URL with the hook\'s flag', async () => {
    const { menu, navigate } = mountMenu();
    dom.el('start-new').click();
    await new Promise<void>((r) => setTimeout(r, 0));
    (dom.el('new-seed') as unknown as { value: string }).value = SMOKE_WORLD.seed;
    (dom.el('new-preset') as unknown as { value: string }).value = SMOKE_WORLD.preset;
    dom.el('new-create').click();
    await vi.waitFor(() => expect(navigate).toHaveBeenCalledTimes(1));
    const url = navigate.mock.calls[0]![0];
    // Create navigates without the hook (main.ts installs `__wiTest` only under `?wiTest=1`).
    expect(url).toBe('/?world=w1');
    expect(createdWorldId(url)).toBe('w1');
    expect(savedWorldQuery('w1')).toBe('?world=w1&wiTest=1');
    expect(`/${savedWorldQuery('w1')}`).toBe(`${url}&wiTest=1`);
    const q = new URLSearchParams(savedWorldQuery('w1'));
    expect(parseWorldQuery(q).world).toBe('w1');
    expect(q.get('wiTest')).toBe('1');
    expect(startModeOf(q)).toBe('world');
    // An id that needs escaping round-trips; a URL that is not a saved world's names none.
    expect(createdWorldId(`/${savedWorldQuery('a b&c')}`)).toBe('a b&c');
    expect(createdWorldId('/')).toBeNull();
    expect(createdWorldId('/?rd=4')).toBeNull();
    expect(createdWorldId('http://127.0.0.1:4000/?world=w9')).toBe('w9');
    menu.dispose();
  });

  test('`menus` types seed smoke-7 and picks amplified, a ready preset; the row\'s title names both', () => {
    expect(SMOKE_WORLD).toEqual({ seed: 'smoke-7', preset: 'amplified', rename: 'Smoke world' });
    expect(profileOptions()).toContain(SMOKE_WORLD.preset);
    expect(rowTitleOk('New world 1 · amplified · seed smoke-7')).toBe(true);
    expect(rowTitleOk('Smoke world · amplified · seed smoke-7')).toBe(true);
    expect(rowTitleOk('New world 1 · default · seed smoke-7')).toBe(false);
    expect(rowTitleOk('New world 1 · amplified · seed smoke-77')).toBe(false);
  });

  test('the keys the steps press are the key map\'s: F walks, T the time speed, B a place, G the Settings, H the help; Q, Ctrl+C, Ctrl+V and N the selection tool\'s (SP5c spec §10.8); X, PageDown, Home and L the X-ray\'s and night vision\'s (SP6a spec §7.1); C the X-ray\'s colours (SP6b spec §9.4)', () => {
    const codeOf = (action: string) => DEFAULT_KEYMAP.find((k) => k.action === action)!.bindings.flatMap((b) => (b.kind === 'code' ? [b.code] : []))[0];
    expect(SMOKE_KEYS).toEqual(Object.fromEntries(Object.keys(SMOKE_KEYS).map((a) => [a, codeOf(a)])));
    expect(Object.keys(SMOKE_KEYS)).toHaveLength(14);
    expect(SMOKE_KEYS).toEqual({
      toggleWalk: 'KeyF', timeSpeed: 'KeyT', savePlace: 'KeyB', settings: 'KeyG', help: 'KeyH', selectTool: 'KeyQ', copy: 'KeyC', paste: 'KeyV', move: 'KeyN',
      xray: 'KeyX', xrayDown: 'PageDown', xrayAll: 'Home', nightVision: 'KeyL', xrayColor: 'KeyC',
    });
    // Ctrl+C and Ctrl+V are the map's Ctrl bindings, Q and N its plain ones: the step presses them with those modifiers.
    const ctrlOf = (action: string) => DEFAULT_KEYMAP.find((k) => k.action === action)!.bindings.some((b) => b.kind === 'code' && b.ctrl === true);
    expect(['selectTool', 'copy', 'paste', 'move'].map(ctrlOf)).toEqual([false, true, true, false]);
    // SP6a's X, PageDown, Home and L are plain (`ctrl: false`): the steps press them without Ctrl.
    const plainOf = (action: string) => DEFAULT_KEYMAP.find((k) => k.action === action)!.bindings.every((b) => b.kind === 'code' && b.ctrl === false);
    expect(['xray', 'xrayDown', 'xrayAll', 'nightVision'].map(plainOf)).toEqual([true, true, true, true]);
  });

  test('`select`: the house\'s states are the registry\'s, and one turn names them oak_log[axis=z], wall_torch[facing=south], ladder[facing=west] (SP5c spec §10.8)', () => {
    expect(SELECT_STATE).toEqual({
      planks: REGISTRY.parseStateKey('oak_planks'), logX: REGISTRY.parseStateKey('oak_log[axis=x]'),
      torchEast: REGISTRY.parseStateKey('wall_torch[facing=east]'), ladderSouth: REGISTRY.parseStateKey('ladder[facing=south]'),
    });
    for (const k of ['logX', 'torchEast', 'ladderSouth'] as const) {
      expect(SELECT_TURNED[k].name, k).toBe(REGISTRY.stateKey(REGISTRY.rotateState(SELECT_STATE[k], 1)));
      expect(SELECT_TURNED[k].state, k).toBe(REGISTRY.rotateState(SELECT_STATE[k], 1));
    }
    expect(Object.values(SELECT_TURNED).map((s) => s.name)).toEqual(['oak_log[axis=z]', 'wall_torch[facing=south]', 'ladder[facing=west]']);
    expect(REGISTRY.rotateState(SELECT_STATE.planks, 1)).toBe(SELECT_STATE.planks);
    expect(SMOKE_WATER_SOURCE).toBe(WATER_SOURCE);
  });

  test('`select`: the house holds planks, an x-axis log, a wall torch facing east on its support, a ladder facing south and a waterlogged one; turned once as the clipboard turns', () => {
    const { w, h, d } = SELECT_HOUSE;
    expect([w, h, d]).toEqual([4, 3, 3]);
    const house = selectHouse();
    expect(house).toHaveLength(w * h * d);
    const at = (x: number, y: number, z: number) => house[(y * d + z) * w + x]!;
    const states = new Set(house.map((v) => v >>> 8));
    expect([...states].sort((a, b) => a - b)).toEqual([AIR, ...Object.values(SELECT_STATE)].sort((a, b) => a - b));
    // The torch's support: the block west of it (it faces east, away from the wall).
    const torch = house.findIndex((v) => v >>> 8 === SELECT_STATE.torchEast);
    const tx = torch % w, tz = Math.floor(torch / w) % d, ty = Math.floor(torch / (w * d));
    expect(at(tx - 1, ty, tz) >>> 8).toBe(SELECT_STATE.planks);
    // Two ladders facing south, one of them waterlogged (a water source's fluid byte), every other cell dry.
    const ladders = house.filter((v) => v >>> 8 === SELECT_STATE.ladderSouth);
    expect(ladders.map((v) => v & 255).sort()).toEqual([0, SMOKE_WATER_SOURCE]);
    expect(house.filter((v) => (v & 255) !== 0)).toHaveLength(1);
    // Each ladder's support: the block north of it; the wet one's cell closed below and on its four sides, in the house.
    const solid = new Set<number>([SELECT_STATE.planks, SELECT_STATE.logX]);
    for (const [i, v] of house.entries()) {
      if (v >>> 8 !== SELECT_STATE.ladderSouth) continue;
      const x = i % w, z = Math.floor(i / w) % d, y = Math.floor(i / (w * d));
      expect(solid.has(at(x, y, z - 1) >>> 8), `the ladder at ${x},${y},${z}`).toBe(true);
      if ((v & 255) === 0) continue;
      expect([x > 0, x < w - 1, y > 0, z > 0, z < d - 1], 'the wet ladder\'s walls are the house\'s own').toEqual([true, true, true, true, true]);
      for (const c of [at(x, y - 1, z), at(x - 1, y, z), at(x + 1, y, z), at(x, y, z + 1)]) expect(solid.has(c >>> 8), `a wall of ${x},${y},${z}`).toBe(true);
    }
    // The tool's turn is the clipboard model's (`turnClipboard`, SP5c spec §2.6).
    const c = { w, h, d, values: Uint32Array.from(house) };
    const t = turnClipboard(c, 1);
    expect(turnHouse(house)).toEqual([...t.values]);
    expect([t.w, t.h, t.d]).toEqual([d, h, w]);
    expect(turnHouse(house).filter((v) => v >>> 8 === SELECT_STATE.logX)).toHaveLength(0);
  });

  test.each([['as built', 0], ['turned once', 1]] as const)('`select`: the house %s, pasted, keeps every value while its woken water runs and once it rests: its Ctrl+C is the same at any time (SP7e spec §6.1)', (_, turns) => {
    const { w, h, d } = SELECT_HOUSE;
    const values = turns === 0 ? selectHouse() : turnHouse(selectHouse());
    const [sw, sd] = turns === 0 ? [w, d] : [d, w];
    const world = createSimWorld({ x0: -16, y0: -4, z0: -16, w: 32, h: 24, d: 32 }, (y) => (y <= 0 ? STONE : AIR));
    const sim = createScenarioSim({ name: 'selectHouse', world, edits: [], seeds: [], meta: { box: [0, 0, 0, 0, 0, 0] } });
    // Once on the ground, once 6 above it, as the step's paste and its floating copy.
    for (const [x0, y0, z0] of [[-2, 1, -2], [6, 7, 6]] as const) {
      const cells = values.map((v, i) => ({ x: x0 + (i % sw), y: y0 + Math.floor(i / (sw * sd)), z: z0 + (Math.floor(i / sw) % sd), v }));
      for (const { x, y, z, v } of cells) applyScenarioEdit(world, sim, { x, y, z, op: 'set', value: v, expect: world.value(x, y, z), still: true, tool: true });
      expect(sim.pendingCount(), 'the paste wakes the ladder\'s water').toBeGreaterThan(0);
      for (let t = 0; t < 400 && sim.pendingCount() > 0; t++) {
        sim.tick();
        // The clipboard stores water with bit 7 cleared (SP7c D37).
        expect(cellsHash(cells.map(({ x, y, z }) => (world.value(x, y, z) & ~FLUID_FINITE) >>> 0)), `at y ${y0}, tick ${t + 1}`).toBe(cellsHash(values));
      }
      expect(sim.pendingCount()).toBe(0);
    }
    expect(world.finiteEighths(), 'no water left the two houses').toBe(16);
  });

  test('`select`: the clipboard hash is the page hook\'s (`clipboardHash`: FNV-1a 64 over the values, 4 bytes little-endian each)', () => {
    const house = selectHouse();
    expect(cellsHash(house)).toBe(clipboardHash(Uint32Array.from(house)));
    expect(cellsHash(turnHouse(house))).toBe(clipboardHash(Uint32Array.from(turnHouse(house))));
    expect(cellsHash([])).toBe('cbf29ce484222325');
    expect(cellsHash([0x01020304])).toBe(clipboardHash(Uint32Array.of(0x01020304)));
    expect(cellsHash(house)).not.toBe(cellsHash(turnHouse(house)));
  });

  test('`select`: the four sites lie within 12 blocks of the camera\'s column, apart, none on it; each footprint as its paste lands', () => {
    const sites = selectSites({ x: -10.3, z: 5.8 });
    const fps = [sites.house, sites.paste, sites.float, sites.again];
    expect([sites.house, sites.float].map((f) => [f.w, f.d])).toEqual([[SELECT_HOUSE.w, SELECT_HOUSE.d], [SELECT_HOUSE.w, SELECT_HOUSE.d]]);
    expect([sites.paste, sites.again].map((f) => [f.w, f.d])).toEqual([[SELECT_HOUSE.d, SELECT_HOUSE.w], [SELECT_HOUSE.d, SELECT_HOUSE.w]]);
    const cells = (f: { x: number; z: number; w: number; d: number }) => Array.from({ length: f.w * f.d }, (_, i) => `${f.x + (i % f.w)},${f.z + Math.floor(i / f.w)}`);
    const all = fps.flatMap(cells);
    expect(new Set(all).size).toBe(all.length);
    for (const c of all) {
      const [x, z] = c.split(',').map(Number) as [number, number];
      expect(Math.max(Math.abs(x - -11), Math.abs(z - 5)), c).toBeLessThanOrEqual(12);
      expect(Math.max(Math.abs(x - -11), Math.abs(z - 5)), c).toBeGreaterThanOrEqual(3);
    }
  });

  test('`save`: 12 edits, T once is ×10, the pose within 0.01, a reload within 300 ms of the last edit', () => {
    expect(SAVE_EDITS).toBe(12);
    expect(TIME_SPEEDS[SAVE_SPEED_INDEX]).toBe(10);
    expect(POSE_TOL).toBe(0.01);
    expect(PAGEHIDE_RELOAD_MS).toBe(300);
  });

  test('saveColumns: 12 distinct columns beside the camera\'s, none its own, all within 16 blocks', () => {
    const cols = saveColumns({ x: -10.3, z: 5.8 });
    expect(cols).toHaveLength(SAVE_EDITS);
    expect(new Set(cols.map((c) => `${c.x},${c.z}`)).size).toBe(SAVE_EDITS);
    expect(cols.some((c) => c.x === -11 && c.z === 5)).toBe(false);
    for (const c of cols) {
      expect(Number.isInteger(c.x) && Number.isInteger(c.z)).toBe(true);
      expect(Math.max(Math.abs(c.x - -11), Math.abs(c.z - 5))).toBeLessThanOrEqual(16);
      expect(Math.max(Math.abs(c.x - -11), Math.abs(c.z - 5))).toBeGreaterThanOrEqual(2);
    }
  });

  test('poseWithin: every part (x, y, z, yaw, pitch) within the tolerance', () => {
    const a = { x: 1.5, y: 70.62, z: -3.25, yaw: 45, pitch: -10 };
    expect(poseWithin(a, a, POSE_TOL)).toBe(true);
    expect(poseWithin(a, { ...a, x: 1.509 }, POSE_TOL)).toBe(true);
    for (const k of ['x', 'y', 'z', 'yaw', 'pitch'] as const) expect(poseWithin(a, { ...a, [k]: a[k] + 0.011 }, POSE_TOL), k).toBe(false);
    expect(poseWithin(a, null, POSE_TOL)).toBe(false);
    expect(poseWithin(a, { ...a, y: Number.NaN }, POSE_TOL)).toBe(false);
  });

  test('`two tabs` waits for D7\'s notice, the world page\'s own text', () => {
    expect(SMOKE_LOCKED_NOTICE).toBe(LOCKED_NOTICE);
  });

  test('`export/import` waits for the export\'s file name and the import\'s notice, the menu\'s own; the time is paused first (×1, ×10, ×60, paused)', () => {
    expect(exportedFile(SMOKE_WORLD.rename)).toBe('Smoke world.wiworld');
    for (const name of [SMOKE_WORLD.rename, OLDER_WORLD, 'a/b:c*d?', 'Ñandú ö 7', 'x.y'] as const) expect(exportedFile(name), name).toBe(exportFileName(name));
    expect(importedNotice(SMOKE_WORLD.rename)).toBe("Imported 'Smoke world'");
    const menu = readFileSync(new URL('../../src/ui/worldsMenu.ts', import.meta.url), 'utf8');
    expect(menu).toContain('loadNotices.show(`Imported \'${r.dump.world.name}\'`');
    expect(TIME_SPEEDS[PAUSED_SPEED_INDEX]).toBe(0);
    expect(PAUSED_SPEED_INDEX).toBe(TIME_SPEEDS.length - 1);
  });

  test('`places` saves a blue place with Enter and waits for "Place saved", the page\'s notice', () => {
    expect(SMOKE_PLACE_SAVED).toBe(PLACE_SAVED_NOTICE);
    expect(SMOKE_PLACE).toEqual({ name: 'Smoke place', colour: 4 });
    expect(PLACE_COLOURS[SMOKE_PLACE.colour]).toBe('#4aa3df');
    // The `save` step's place, saved with the dialog's default colour, is the dot `places` looks for.
    expect(FIRST_PLACE_DOT).toBe(PLACE_COLOURS[0]);
  });

  test('`places` moves the camera south of both places before the map shot, so both dots show beside the arrow (final review GOV-11)', () => {
    expect(ADDED_PLACE_DOT).toBe(PLACE_COLOURS[SMOKE_PLACE.colour]);
    expect(PLACES_SHOT_SOUTH_PX).toBe(150);
    // After a map click 150 px south of the arrow, the first place is 300 px west and 150 px north of it, the new
    // place 150 px north: neither under the arrow, both inside the 1400 × 900 viewport's map.
    expect(PLACES_SHOT_DOTS).toEqual([
      { colour: FIRST_PLACE_DOT, dx: -TELEPORT_EAST_PX, dy: -PLACES_SHOT_SOUTH_PX },
      { colour: ADDED_PLACE_DOT, dx: 0, dy: -PLACES_SHOT_SOUTH_PX },
    ]);
    for (const d of PLACES_SHOT_DOTS) {
      expect(Math.hypot(d.dx, d.dy)).toBeGreaterThan(40);
      expect(Math.abs(d.dx)).toBeLessThan(VIEWPORT.width / 2 - 20);
      expect(Math.abs(d.dy)).toBeLessThan(VIEWPORT.height / 2 - 20);
    }
  });

  test('the ↗\'s yaw and pitch are checked only when the look differs from the place\'s (final review GOV-11)', () => {
    expect(lookDiffers({ yaw: 10, pitch: -5 }, { yaw: 10.5, pitch: -5.5 })).toBe(false);
    expect(lookDiffers({ yaw: 10, pitch: -5 }, { yaw: 12, pitch: -5 })).toBe(true);
    expect(lookDiffers({ yaw: 10, pitch: -5 }, { yaw: 10, pitch: -7 })).toBe(true);
  });

  test('the help\'s Worlds menu is clicked again with el.click() only when the CDP click never reached it on the same document (final review GOV-12)', () => {
    expect(worldsMenuFallback([], true)).toBe(true);
    expect(worldsMenuFallback(null, true)).toBe(true);
    expect(worldsMenuFallback(['CANVAS', 'world-help'], true)).toBe(true);
    // It reached the button: its leave is under way (the flush's wait), so a second click would leave twice.
    expect(worldsMenuFallback(['help-worlds-menu'], true)).toBe(false);
    // The document changed already.
    expect(worldsMenuFallback([], false)).toBe(false);
  });

  test('`modify` changes density.detailAmpHi from amplified\'s 1.5 to 4; the copy is "<name> (before the change)", listed with "automatic copy", and the older-generator row is the second import\'s', () => {
    expect(MODIFY_EDIT).toEqual({ id: 'pp-density.detailAmpHi', value: '4' });
    const density = (resolveProfile(SMOKE_WORLD.preset) as unknown as { density: { detailAmpHi: number } }).density;
    expect(String(density.detailAmpHi)).not.toBe(MODIFY_EDIT.value);
    expect(SMOKE_COPY).toBe(backupName(SMOKE_WORLD.rename, [SMOKE_WORLD.rename, OLDER_WORLD]));
    expect(SMOKE_COPY).toBe('Smoke world (before the change)');
    expect(SMOKE_BACKUP_NOTICE).toBe("Backup saved as 'Smoke world (before the change)'");
    const modify = readFileSync(new URL('../../src/ui/world/modifyMode.ts', import.meta.url), 'utf8');
    expect(modify).toContain('b.notices.show(`Backup saved as \'${name}\'`');
    // The notice must be in sight in the world's notices within its 6 s (D11), after the Watch-live close.
    expect(SMOKE_BACKUP_NOTICE_MS).toBe(BACKUP_NOTICE_MS);
    const page = readFileSync(new URL('../../src/ui/world/worldPage.ts', import.meta.url), 'utf8');
    expect(page).toContain("const box = el('div', 'world-notices');\n  box.id = 'world-notices';");
    const menu = readFileSync(new URL('../../src/ui/worldsMenu.ts', import.meta.url), 'utf8');
    expect(menu).toContain(`el('div', 'world-badge', '${COPY_BADGE}')`);
    expect(menu).toContain(`el('div', 'world-badge', '${OLDER_BADGE}')`);
    expect([COPY_BADGE, OLDER_BADGE]).toEqual(['automatic copy', 'older generator']);
    expect(OLDER_WORLD).toBe('Older world');
  });

  test('`settings-world` sets the field of view to 80, inside the slider\'s range and not the default', () => {
    expect(SETTINGS_FOV).toBe(80);
    expect(SETTINGS_FOV).toBeGreaterThanOrEqual(SETTING_RANGES.fov.min);
    expect(SETTINGS_FOV).toBeLessThanOrEqual(SETTING_RANGES.fov.max);
    expect((SETTINGS_FOV - SETTING_RANGES.fov.min) % SETTING_RANGES.fov.step).toBe(0);
    expect(SETTINGS_FOV).not.toBe(SETTINGS_DEFAULTS.fov);
  });

  test('--shots writes SP5b\'s seven review screenshots (spec §6.7), committed in assets/sp5b at 1400 × 900', () => {
    expect(Object.values(SP5B_SHOTS)).toEqual([
      'review-start.png', 'review-new-world.png', 'review-load-world.png', 'review-settings-graphics.png', 'review-settings-controls.png',
      'review-place-dialog.png', 'review-map-places.png',
    ]);
    for (const name of Object.values(SP5B_SHOTS)) {
      const png = readFileSync(new URL(`../../docs/superpowers/specs/assets/sp5b/${name}`, import.meta.url));
      expect(png.subarray(1, 4).toString('latin1'), name).toBe('PNG');
      expect([png.readUInt32BE(16), png.readUInt32BE(20)], name).toEqual([VIEWPORT.width, VIEWPORT.height]);
    }
  });
});

describe('UI smoke test: SP5c\'s `menus` and `modify` notes and its review screenshots (SP5c spec §7, §10.10)', () => {
  test('`modify`: the notice row after the switch holds `MODIFY_ON_NOTICE`, and the reminder on the disabled parameter is `MODE_OFF_TIP`', () => {
    expect(SMOKE_MODIFY_ON_NOTICE).toBe(MODIFY_ON_NOTICE);
    expect(SMOKE_MODE_OFF_TIP).toBe(MODE_OFF_TIP);
    expect(SMOKE_MODE_OFF_TIP).toBe("Enable 'Modify terrain' to edit here");
    // The later backup wait still tells the two notices apart.
    expect(SMOKE_MODIFY_ON_NOTICE.includes(SMOKE_BACKUP_NOTICE)).toBe(false);
  });

  test('`menus`: the Enter rename names the world `SMOKE_ENTER_NAME`, and the second, saved with `.world-rename-save`, `SMOKE_WORLD.rename`', () => {
    expect(SMOKE_ENTER_NAME).toBe('Smoke world draft');
    expect(SMOKE_ENTER_NAME.trim()).toBe(SMOKE_ENTER_NAME);
    expect(SMOKE_ENTER_NAME).not.toBe(SMOKE_WORLD.rename);
    const menu = readFileSync(new URL('../../src/ui/worldsMenu.ts', import.meta.url), 'utf8');
    expect(menu).toContain("rowButton('world-rename-save', 'Save', () => commit())");
  });

  test('--shots writes SP5c\'s five review screenshots (spec §10.10), committed in assets/sp5c at 1400 × 900', () => {
    expect(Object.values(SP5C_SHOTS)).toEqual([
      'review-selection.png', 'review-ghost.png', 'review-rotated-paste.png', 'review-rename-save.png', 'review-modify-notice.png',
    ]);
    for (const name of Object.values(SP5C_SHOTS)) {
      const png = readFileSync(new URL(`../../docs/superpowers/specs/assets/sp5c/${name}`, import.meta.url));
      expect(png.subarray(1, 4).toString('latin1'), name).toBe('PNG');
      expect([png.readUInt32BE(16), png.readUInt32BE(20)], name).toEqual([VIEWPORT.width, VIEWPORT.height]);
    }
  });

  test('the shots\' house is the `select` house with a glass pane: logs, ladders, a torch and glass, turned as the clipboard turns', () => {
    expect(SHOT_GLASS).toBe(REGISTRY.parseStateKey('glass'));
    const { w, h, d } = SELECT_HOUSE;
    const house = shotHouse();
    expect(house).toHaveLength(w * h * d);
    const plain = selectHouse();
    const differ = house.flatMap((v, i) => (v === plain[i] ? [] : [i]));
    expect(differ.length).toBeGreaterThan(0);
    for (const i of differ) {
      expect(plain[i], `cell ${i}`).toBe(AIR << 8);
      expect(house[i]! >>> 8, `cell ${i}`).toBe(SHOT_GLASS);
    }
    const states = new Set(house.map((v) => v >>> 8));
    for (const s of [SELECT_STATE.logX, SELECT_STATE.ladderSouth, SELECT_STATE.torchEast, SHOT_GLASS]) expect(states.has(s), String(s)).toBe(true);
    const t = turnClipboard({ w, h, d, values: Uint32Array.from(house) }, 1);
    expect(turnHouse(house)).toEqual([...t.values]);
  });

  test('`select shots`: Ctrl+C is compared with the house as it stands once the hook\'s ladder water has receded (`standingHash`; SP7c §2.2, §3.3, Task 45b)', () => {
    // The hook writes the ladder's water as given (no bit 7): permanent water no source derives (SP7c §2.2), so it
    // recedes at its first water step (§3.3). The house as built and as it stands after that step, every cell dry.
    const house = shotHouse();
    const states = house.map((v) => v >>> 8);
    expect(standingHash(states)).toBe(cellsHash(states.map((s) => (s << 8) >>> 0)));
    expect(standingHash(states)).not.toBe(cellsHash(house));
    // The sim's own word for it, the house set as the hook sets it: the water recedes though its cell is closed (SP7e).
    const { w, h, d } = SELECT_HOUSE;
    const world = createSimWorld({ x0: -16, y0: -4, z0: -16, w: 32, h: 24, d: 32 }, (y) => (y <= 0 ? STONE : AIR));
    const sim = createScenarioSim({ name: 'shotHouse', world, edits: [], seeds: [], meta: { box: [0, 0, 0, 0, 0, 0] } });
    const cells = house.map((v, i) => ({ x: i % w, y: 1 + Math.floor(i / (w * d)), z: Math.floor(i / w) % d, v }));
    for (const { x, y, z, v } of cells) applyScenarioEdit(world, sim, { x, y, z, op: 'set', value: v, expect: world.value(x, y, z) });
    const read = (): string => cellsHash(cells.map(({ x, y, z }) => world.value(x, y, z)));
    expect(read()).toBe(cellsHash(house));
    for (let t = 0; t < 400 && sim.pendingCount() > 0; t++) sim.tick();
    expect(sim.pendingCount()).toBe(0);
    expect(read()).toBe(standingHash(states));
    // The two hashes: built, and as it stands (the page's Ctrl+C gave the second in SP7e's run of the smoke).
    expect(cellsHash(house)).toBe('9c80581436507fdc');
    expect(standingHash(states)).toBe('3237fdb5f4ac5d4c');
  });

  test('the shots\' three sites stand side by side in front of the camera at any yaw, apart from each other and from the `select` step\'s', () => {
    for (let yaw = 0; yaw < 360; yaw += 3) {
      for (const [x, z] of [[0.5, 0.5], [-10.3, 5.8], [100.9, -40.1]] as const) {
        const s = shotSites({ x, z, yaw });
        expect([s.house.w, s.house.d], `yaw ${yaw}`).toEqual([SELECT_HOUSE.w, SELECT_HOUSE.d]);
        expect([s.paste.w, s.paste.d, s.ghost.w, s.ghost.d], `yaw ${yaw}`).toEqual([SELECT_HOUSE.d, SELECT_HOUSE.w, SELECT_HOUSE.d, SELECT_HOUSE.w]);
        const sel = selectSites({ x, z });
        const cells = (f: { x: number; z: number; w: number; d: number }) => Array.from({ length: f.w * f.d }, (_, i) => `${f.x + (i % f.w)},${f.z + Math.floor(i / f.w)}`);
        const all = [s.house, s.paste, s.ghost, sel.house, sel.paste, sel.float, sel.again].flatMap(cells);
        expect(new Set(all).size, `yaw ${yaw} at ${x}, ${z}`).toBe(all.length);
        // Each footprint's centre within 40° of the look, about SHOT_RANGE away; the house left of the paste, the ghost right.
        const fx = Math.sin((yaw * Math.PI) / 180), fz = -Math.cos((yaw * Math.PI) / 180);
        const side: number[] = [];
        for (const f of [s.house, s.paste, s.ghost]) {
          const dx = f.x + f.w / 2 - x, dz = f.z + f.d / 2 - z;
          const dist = Math.hypot(dx, dz);
          expect((Math.acos((dx * fx + dz * fz) / dist) * 180) / Math.PI, `yaw ${yaw}`).toBeLessThan(40);
          expect(dist, `yaw ${yaw}`).toBeGreaterThan(SHOT_RANGE - 2);
          expect(dist, `yaw ${yaw}`).toBeLessThan(SHOT_RANGE + 8);
          side.push(dx * -fz + dz * fx);
        }
        expect(side[0]! < side[1]! && side[1]! < side[2]!, `yaw ${yaw}: ${side}`).toBe(true);
      }
    }
  });

  test('the shots\' pitch looks at the ground SHOT_RANGE ahead, within -70° and 30°', () => {
    expect(shotPitch(80, 64)).toBeCloseTo((-Math.atan2(80 - 64 - 1.5, SHOT_RANGE) * 180) / Math.PI, 9);
    expect(shotPitch(66, 64)).toBeLessThan(0);
    expect(shotPitch(60, 64)).toBeCloseTo((Math.atan2(5.5, SHOT_RANGE) * 180) / Math.PI, 9);
    expect(shotPitch(-300, 64)).toBe(30);
    expect(shotPitch(300, 64)).toBe(-70);
  });
});

describe('UI smoke test: arguments', () => {
  test('arguments: build, the OS temp directory and no screenshots by default', () => {
    expect(parseArgs([])).toEqual({ build: true, profileDir: null, shots: null, links: null });
    expect(parseArgs(['--skip-build', '--profile-dir', '/tmp/p', '--shots', 'docs/x'])).toEqual({ build: false, profileDir: '/tmp/p', shots: 'docs/x', links: null });
    expect(() => parseArgs(['--shots'])).toThrow(/--shots needs a value/);
    expect(() => parseArgs(['--what'])).toThrow(/unknown argument --what/);
  });
});

describe('UI smoke test: CDP calls on a dead or hung renderer fail instead of hanging (SP6a ruling R16)', () => {
  /** A page connection whose commands answer only when the test says so, with the events it can fire. */
  const fakeCdp = (): { cdp: Cdp; answer(method: string): void; fire(event: string): void; sent: string[] } => {
    const waiting = new Map<string, (v: Record<string, unknown>) => void>();
    const listeners = new Map<string, Array<(p: Record<string, unknown>) => void>>();
    const sent: string[] = [];
    return {
      sent,
      cdp: {
        send(method) {
          sent.push(method);
          return new Promise((resolve) => { waiting.set(method, resolve); });
        },
        on(method, fn) { listeners.set(method, [...(listeners.get(method) ?? []), fn]); },
        close() {},
      },
      answer(method) { waiting.get(method)?.({ ok: true }); },
      fire(event) { for (const fn of listeners.get(event) ?? []) fn({}); },
    };
  };

  test('the bounds: every command 5 min unless it states its own; a page-side wait gets its wait plus a minute', () => {
    expect(CDP_SEND_MS).toBe(300_000);
    expect(CDP_WAIT_MARGIN_MS).toBe(60_000);
    expect(untilBoundMs(30_000)).toBe(90_000);
    expect(untilBoundMs(240_000)).toBe(300_000);
  });

  test('an answered command resolves with its answer', async () => {
    const f = fakeCdp();
    const g = guardedCdp(f.cdp, 1000);
    const r = g.send('Runtime.evaluate', { expression: '1' });
    f.answer('Runtime.evaluate');
    await expect(r).resolves.toEqual({ ok: true });
  });

  test('a command never answered rejects after its bound, naming the method and the bound', async () => {
    const f = fakeCdp();
    const g = guardedCdp(f.cdp, 1000);
    await expect(g.send('Input.insertText', { text: 'x' }, 20)).rejects.toThrow(/^Input\.insertText: no answer from the page within 0\.02 s \(a hung or dead renderer\)$/);
    await expect(g.send('Runtime.evaluate', {})).rejects.toThrow(/within 1 s/);
  });

  test('the page\'s renderer crashing rejects every command in flight at once, and later ones too', async () => {
    const f = fakeCdp();
    const g = guardedCdp(f.cdp, 60_000);
    const a = g.send('Runtime.evaluate', {});
    const b = g.send('Input.insertText', {});
    f.fire('Inspector.targetCrashed');
    await expect(a).rejects.toThrow(/^Runtime\.evaluate: the page's renderer crashed \(Inspector\.targetCrashed\)$/);
    await expect(b).rejects.toThrow(/^Input\.insertText: the page's renderer crashed/);
    await expect(g.send('Page.navigate', {})).rejects.toThrow(/^Page\.navigate: the page's renderer crashed/);
    // The events and close still reach the connection.
    let heard = 0;
    g.on('Inspector.targetCrashed', () => { heard++; });
    f.fire('Inspector.targetCrashed');
    expect(heard).toBe(1);
  });

  test('goto\'s and reload\'s readiness polls bound each evaluation by READY_EVAL_MS (5 s), and only `wire` enables the Inspector (ruling R17 (b))', () => {
    expect(READY_EVAL_MS).toBe(5000);
    const src = readFileSync(new URL('../tools/uiSmoke.ts', import.meta.url), 'utf8');
    for (const head of ['  async goto(url: string, ready: string): Promise<void> {', '  async reload(ready: string): Promise<void> {']) {
      const start = src.indexOf(head);
      expect(start, head).toBeGreaterThan(-1);
      const body = src.slice(start, src.indexOf('\n  }\n', start));
      // The poll's one evaluation: 300 tries of 100 ms, each answered within 5 s or counted as not ready.
      expect(body.match(/this\.eval<boolean>\(/g), head).toHaveLength(1);
      expect(body, head).toMatch(/\(\$\{ready\}\)`, READY_EVAL_MS\)\.catch\(\(\) => false\)/);
    }
    // `wire` enables it on every page target (Inspector.targetCrashed reaches the guarded commands and `crash`).
    expect(src.match(/send\('Inspector\.enable'\)/g)).toHaveLength(1);
    expect(src.indexOf("await c.send('Inspector.enable');")).toBeGreaterThan(src.indexOf('const wire = async (c: Cdp): Promise<void> => {'));
  });
});

describe('UI smoke test: the caves step, SP6a\'s review links and its review screenshots (SP6a spec §10.9, §10.10, D16)', () => {
  /** The committed copy of `caves.metric.ts`' `.out/caves.examples.json` (git-ignored; the unit jobs read the copy). */
  const readExamples = () => JSON.parse(readFileSync(new URL('../../docs/superpowers/specs/assets/sp6a/caves.examples.json', import.meta.url), 'utf8')) as {
    id: string; tier: string; seed: string; profile: string;
    poses: Record<string, { x: number; y: number; z: number; yaw: number; pitch: number; voxel: [number, number, number]; component: number; region: string } | null>;
  };

  test('the committed caves.examples.json is the quick tier\'s at seed 42 on the default profile, every pose found', () => {
    const examples = readExamples();
    expect([examples.id, examples.tier, examples.seed, examples.profile]).toEqual(['caves.examples', 'quick', '42', 'default']);
    expect(Object.keys(examples.poses)).toEqual([...EXAMPLE_IDS]);
    for (const id of EXAMPLE_IDS) expect(examples.poses[id], id).not.toBeNull();
  });

  test('CAVE_POSES mirror the committed file\'s poses (x, y, z, yaw, pitch), the eye at the voxel\'s centre', () => {
    expect(Object.keys(CAVE_POSES)).toEqual([...EXAMPLE_IDS]);
    const examples = readExamples();
    for (const id of EXAMPLE_IDS) {
      const e = examples.poses[id]!;
      expect(CAVE_POSES[id], id).toEqual({ x: e.x, y: e.y, z: e.z, yaw: e.yaw, pitch: e.pitch });
      expect([e.x, e.y, e.z], id).toEqual([e.voxel[0] + 0.5, e.voxel[1] + 0.5, e.voxel[2] + 0.5]);
    }
  });

  test('each review pose\'s `at` is a corner of its voxel: the first clear at the eye\'s row, else the first whose rock lies behind the view; undergroundWorm\'s voxel, closed by SP6b\'s rock floor, and noodle\'s, closed by SP7a\'s barriers, pinned as closed (ruling P23)', () => {
    // `at` takes integers, so a link's eye stands on a corner of the pose's voxel (x, z). The corners in order (x, z),
    // (x + 1, z), (x, z + 1), (x + 1, z + 1); the four voxels of the eye's row touching a corner; the first corner where
    // all four are air (the generator's solidity after the carvers and the aquifer's barriers, `terrainSolidAt`), else
    // the first where every solid one lies strictly behind the view (its centre's offset from the corner against the
    // yaw's direction). An eye on a rock face with the rock ahead opens inside it, whose faces are culled from behind:
    // the view shows the sky through the ground (Task 49's first pillars shot, at (−4, 4) on the pillar's face).
    expect(Object.keys(CAVE_AT)).toEqual([...EXAMPLE_IDS]);
    const dc = createDensityContext(ctxFor('42'));
    const examples = readExamples();
    // SP6b's rock floor (its spec §5.2, Task 20, ruling P23) closes the SP6a poses whose voxel lies within its reach, and
    // SP7a's aquifer barriers (Task 13, D20) the noodle's: pinned by name as expected-closed, their literals kept (SP7a's
    // review poses are re-taken by its Tasks 24 and 51); the corner rule is checked on the poses still open.
    const CLOSED_BY_FLOOR: readonly string[] = ['noodle', 'undergroundWorm'];
    const closed = EXAMPLE_IDS.filter((id) => { const [vx, vy, vz] = examples.poses[id]!.voxel; return terrainSolidAt(aquiferOf(dc.ctx), dc, vx, vy, vz); });
    expect(closed, 'the SP6a poses whose voxel the live generator fills').toEqual(CLOSED_BY_FLOOR);
    for (const id of EXAMPLE_IDS.filter((i) => !CLOSED_BY_FLOOR.includes(i))) {
      const e = examples.poses[id]!;
      const [vx, vy, vz] = e.voxel;
      const [fx, , fz] = lookVector(e.yaw, 0);
      const corners: Array<[number, number]> = [[vx, vz], [vx + 1, vz], [vx, vz + 1], [vx + 1, vz + 1]];
      const solids = corners.map(([ax, az]) => ([[-1, -1], [0, -1], [-1, 0], [0, 0]] as const)
        .filter(([dx, dz]) => terrainSolidAt(aquiferOf(dc.ctx), dc, ax + dx, vy, az + dz))
        .map(([dx, dz]) => [dx + 0.5, dz + 0.5] as const));
      const clear = solids.findIndex((s) => s.length === 0);
      const behind = solids.findIndex((s) => s.every(([ox, oz]) => ox * fx + oz * fz < -1e-9));
      const k = clear >= 0 ? clear : behind;
      expect(k, `${id}: a corner of its voxel`).toBeGreaterThanOrEqual(0);
      expect(CAVE_AT[id], id).toEqual(corners[k]);
      expect(reviewPose(id), id).toEqual({ ...CAVE_POSES[id], at: CAVE_AT[id] });
    }
    // The pillars' eye in its cavern, 17 open voxels out from a free-standing pillar (caveExamples), all four
    // voxels of its row clear at the low corner.
    expect(CAVE_AT.pillars).toEqual([-18, 41]);
  });

  test('a review link opens seed 42\'s default world at the pose: `at` its corner (CAVE_AT), y exact, yaw and pitch as hereUrl writes them (spec §10.10)', () => {
    expect(CAVE_LINKS).toEqual(['cheese', 'pillars', 'spaghetti3d', 'spaghetti2d', 'noodle', 'entrance', 'worm', 'ravine', 'interior']);
    const hash = decodeMapState(SEED_42_HASH.slice(1));
    expect(hash.error).toBeNull();
    expect(hash.state).toEqual(DEFAULT_MAP_STATE);
    expect(SEED_42_HASH).toBe(`#${encodeMapState(DEFAULT_MAP_STATE)}`);
    for (const id of [...CAVE_LINKS, 'undergroundWorm'] as const) {
      const pose = reviewPose(id);
      const link = caveLink(pose);
      expect(link.startsWith('/?at='), id).toBe(true);
      const url = new URL(link, 'http://127.0.0.1');
      expect(url.hash, id).toBe(SEED_42_HASH);
      const q = parseWorldQuery(url.searchParams);
      expect(q.at, id).toEqual({ x: CAVE_AT[id][0], z: CAVE_AT[id][1] });
      expect([q.y, q.yaw, q.pitch], id).toEqual([pose.y, pose.yaw, pose.pitch]);
      // At the shots' RD (Task 48e: the user's check found RD 4's fog closing in within about 64 blocks).
      expect([q.rd, q.renderer, q.world, q.shot], id).toEqual([SHOT_RD, null, null, false]);
      // The search's yaw and pitch are hereUrl's own (one decimal); its at and y are not (hereUrl rounds y, §10.10 gives it exactly).
      const here = new URL(hereUrl(pose, null, SEED_42_HASH), 'http://127.0.0.1').searchParams;
      expect([url.searchParams.get('yaw'), url.searchParams.get('pitch')], id).toEqual([here.get('yaw'), here.get('pitch')]);
    }
    expect(caveLink(reviewPose('cheese'))).toBe(`/?at=97,-52&y=-15.5&yaw=90.0&pitch=0.0&rd=12${SEED_42_HASH}`);
    // A pose without its corner (the entrance shot's, computed) opens at its column, ⌊x⌋, ⌊z⌋.
    expect(caveLink(CAVE_POSES.cheese)).toBe(`/?at=96,-52&y=-15.5&yaw=90.0&pitch=0.0&rd=12${SEED_42_HASH}`);
  });

  test('the SP6a spec\'s Exit evidence lists every review link: D16\'s nine, then the underground worm, each row from the committed poses', () => {
    const spec = readFileSync(new URL('../../docs/superpowers/specs/2026-11-02-sp6a-cave-shapes-design.md', import.meta.url), 'utf8');
    const head = '### The review links and screenshots (Task 49)';
    const from = spec.indexOf(head);
    expect(from).toBeGreaterThan(0);
    const end = spec.indexOf('\n## ', from);
    const section = spec.slice(from, end < 0 ? undefined : end);
    expect(section).not.toContain('{table}');
    const kinds = {
      cheese: 'cheese', pillars: 'pillars (a cheese cavern with pillars)', spaghetti3d: 'spaghetti 3D', spaghetti2d: 'spaghetti 2D',
      noodle: 'noodle', entrance: 'entrance from the surface', worm: 'worm', ravine: 'ravine', interior: 'a large interior',
      undergroundWorm: 'underground worm (not in D16\'s list)',
    } as const;
    const examples = readExamples();
    const ids = [...CAVE_LINKS, 'undergroundWorm'] as const;
    const rows = ids.map((id) => {
      const e = examples.poses[id]!;
      const voxel = e.voxel.map((v) => String(v).replace('-', '\u2212')).join(', ');
      return `| ${kinds[id]} | (${voxel}) | ${e.component.toLocaleString('en-US')} | \`${caveLink(reviewPose(id))}\` |`;
    });
    const header = '| kind | voxel | its component (voxels) | link |\n|---|---|---|---|\n';
    expect(section).toContain(`${header}${rows.join('\n')}\n`);
  });

  test('the step\'s page: the entrance pose pitched 20° up, at RD 4 on batch with the test hook', () => {
    const url = new URL(`/${cavesStepQuery()}`, 'http://127.0.0.1');
    const q = parseWorldQuery(url.searchParams);
    const e = CAVE_POSES.entrance;
    expect(q.at).toEqual({ x: CAVE_AT.entrance[0], z: CAVE_AT.entrance[1] });
    // Every review page of the tool opens at its pose's corner: no page query from a bare CAVE_POSES entry.
    const tool = readFileSync(new URL('../tools/uiSmoke.ts', import.meta.url), 'utf8');
    expect(tool).not.toMatch(/cavePageQuery\(CAVE_POSES[.[]/);
    expect(tool).not.toMatch(/\.\.\.CAVE_POSES\.entrance, pitch: CAVES_STEP_PITCH/);
    expect([q.y, q.yaw, q.pitch, q.rd, q.renderer]).toEqual([e.y, e.yaw, CAVES_STEP_PITCH, WORLD_RD, 'batch']);
    expect(url.searchParams.get('wiTest')).toBe('1');
    expect(url.hash).toBe(SEED_42_HASH);
    // The sky pixel is above the horizon: half the view's height spans half the field of view (the default or the
    // settings-world step's 80°), so the pixel 410 px above the centre looks at least 20° + 9° up.
    expect(VIEWPORT.height / 2 - XRAY_SKY_PIXEL.y).toBeGreaterThan(400);
    expect(XRAY_SKY_PIXEL.x).toBeGreaterThan(VIEWPORT.width / 2 + 200);
    expect(XRAY_SKY_PIXEL.x).toBeLessThan(VIEWPORT.width);
    // Since SP6b D8 the HUD and the strip are flex items of `.world-top`, 0.5rem (8 px) in from the window's right edge:
    // the pixel lies in that gutter, clear of both whatever their widths (at x 1250 the strip covered it).
    expect(readFileSync(new URL('../../src/ui/styles.css', import.meta.url), 'utf8')).toContain('.world-top { position: absolute; top: .5rem; left: .5rem; right: .5rem;');
    expect(XRAY_SKY_PIXEL.x).toBeGreaterThanOrEqual(VIEWPORT.width - 8);
  });

  test('the review shots at a real render distance (Task 48e, the user\'s check): SHOT_RD ≥ 12 (the bench\'s medium RD), every 3D shot page and the night surface at it, the rest of the smoke at WORLD_RD 4', () => {
    expect(SHOT_RD).toBeGreaterThanOrEqual(12);
    expect(SHOT_RD).toBeLessThanOrEqual(16);
    expect(WORLD_RD).toBe(4);
    for (const id of CAVE_LINKS) {
      const q = parseWorldQuery(new URL(`/${caveShotQuery(reviewPose(id))}`, 'http://127.0.0.1').searchParams);
      expect([q.rd, q.renderer, q.at], id).toEqual([SHOT_RD, 'batch', { x: CAVE_AT[id][0], z: CAVE_AT[id][1] }]);
    }
    const night = new URL(`/${nightSurfaceQuery()}`, 'http://127.0.0.1');
    const nq = parseWorldQuery(night.searchParams);
    expect([nq.rd, nq.renderer, nq.at, night.searchParams.get('time'), night.searchParams.get('shot'), night.searchParams.get('wiTest')])
      .toEqual([SHOT_RD, 'batch', PARITY_VIEW.at, '0', '1', '1']);
    // The step's own page stays at WORLD_RD.
    expect(parseWorldQuery(new URL(`/${cavesStepQuery()}`, 'http://127.0.0.1').searchParams).rd).toBe(WORLD_RD);
    // caveShots opens every page through caveShotQuery or nightSurfaceQuery, none through cavePageQuery or WORLD_RD.
    const tool = readFileSync(new URL('../tools/uiSmoke.ts', import.meta.url), 'utf8');
    const body = tool.slice(tool.indexOf('async function caveShots('), tool.indexOf('\n}\n', tool.indexOf('async function caveShots(')));
    expect(body).not.toContain('cavePageQuery(');
    expect(body).not.toContain('worldMeshQuery(');
    expect(body.match(/openCavePage\(t, caveShotQuery\(/g)?.length).toBe(4);
    expect(body).toContain('nightSurfaceQuery()');
    // Each review link carries the shots' RD.
    for (const id of CAVE_LINKS) expect(caveLink(reviewPose(id)), id).toContain(`&rd=${SHOT_RD}#`);
  });

  test('each 3D shot waits for the stream to settle at its RD (no column within RD unrevealed), not a fixed sleep (Task 48e; closes Task 49\'s caveShot minor)', () => {
    expect(STREAM_SETTLED).toBe(`__wiTest.rd() >= ${SHOT_RD} && __wiTest.filled() === __wiTest.rd()`);
    const tool = readFileSync(new URL('../tools/uiSmoke.ts', import.meta.url), 'utf8');
    const shot = tool.slice(tool.indexOf('async function caveShot('), tool.indexOf('\n}\n', tool.indexOf('async function caveShot(')));
    const wait = shot.indexOf('STREAM_SETTLED');
    expect(wait).toBeGreaterThan(-1);
    expect(wait).toBeLessThan(shot.indexOf('t.save('));
  });

  test('the entrance shot looks down at the entrance voxel from 12 blocks above its eye, along the pose\'s yaw and pitch', () => {
    const e = CAVE_POSES.entrance;
    const s = entranceShotPose();
    expect([s.yaw, s.pitch, s.y]).toEqual([e.yaw, e.pitch, e.y + ENTRANCE_SHOT_UP]);
    // The view ray (lookVector, the page's own) reaches the entrance eye's height at its column.
    const [dx, dy, dz] = lookVector(s.yaw, s.pitch);
    const k = (e.y - s.y) / dy;
    expect(k).toBeGreaterThan(0);
    expect(Math.hypot(s.x + k * dx - e.x, s.z + k * dz - e.z)).toBeLessThan(1e-9);
    // Opened through the page's query, the eye stands within a block of that point (at takes integers).
    const q = parseWorldQuery(new URL(`/${cavePageQuery(s)}`, 'http://127.0.0.1').searchParams);
    expect(Math.hypot(q.at!.x - s.x, q.at!.z - s.z)).toBeLessThan(Math.SQRT2);
  });

  test('the clear colour is the renderer\'s XRAY_CLEAR (#0b0e14), within 2 per channel', () => {
    expect((XRAY_CLEAR_RGB[0] << 16) | (XRAY_CLEAR_RGB[1] << 8) | XRAY_CLEAR_RGB[2]).toBe(XRAY_CLEAR);
    expect(XRAY_CLEAR_TOL).toBe(2);
    expect(clearColour([11, 14, 20])).toBe(true);
    expect(clearColour([13, 12, 22])).toBe(true);
    expect(clearColour([14, 14, 20])).toBe(false);
    expect(clearColour([168, 204, 255])).toBe(false);
  });

  test('the strip\'s line is stripText\'s by cave type (SP6a\'s checks press no C; SP6b\'s, below, turn it by cave biome); a first PageDown from every depth gives 32 blocks around the eye, as bandStep does', () => {
    for (const [a, b] of [[-64, 319], [68, 99], [-12, 19], [0, 0], [-1, 5]] as const) {
      expect(xrayStripText(a, b)).toBe(stripText(bandSet(a, b), 0));
      expect(parseStripBand(xrayStripText(a, b))).toEqual({ yMin: a, yMax: b });
    }
    expect(XRAY_ALL_TEXT).toBe(stripText(XRAY_ALL, 0));
    expect(parseStripBand('X-ray · y 1 … 2')).toBeNull();
    for (const eye of [CAVE_POSES.entrance.y, -63.5, 318.9, 0, -0.5]) {
      const b = bandStep(XRAY_ALL, -1, eye);
      expect(firstStepBandOk(b, eye), String(eye)).toBe(true);
    }
    expect(firstStepBandOk(null, 0)).toBe(false);
    expect(firstStepBandOk({ yMin: -64, yMax: 319 }, 0)).toBe(false);
  });

  test('the slider check: from Lowest y 0, a PageDown the world took would move the band 8 down, which the slider\'s own step cannot give', () => {
    const start = sliderBand('low', SLIDER_LOW_START, 319);
    expect(start).toEqual(bandSet(0, 319));
    const world = bandStep(start, -1, CAVE_POSES.entrance.y);
    expect([world.yMin, world.yMax]).toEqual([-8, 311]);
    // The slider keeps Highest y at 319: a band ending below it is the world's step, never the slider's.
    expect(world.yMax).not.toBe(319);
  });

  test('the live cave edit is Cave parameters\' leaf, typed from its default 0.5 to 0.45 within its range', () => {
    expect(CAVE_EDIT.id).toBe(`pp-${CAVE_PARAMETERS_LEAF}`);
    expect(resolveProfile('default').caves.cheese.offset).toBe(0.5);
    const r = applyPatch(SCHEMA, resolveProfile('default'), { caves: { cheese: { offset: Number(CAVE_EDIT.value) } } });
    expect(r.ok).toBe(true);
  });

  test('the vertical caves slice\'s line: 512 blocks along x through the cheese pose\'s row, drawn ± 128 px around a 2 blocks/px view', () => {
    const { view, a, b } = CAVE_LINE;
    expect(view.bpp).toBe(2);
    expect([a[1], b[1], view.z]).toEqual([Math.floor(CAVE_POSES.cheese.z), Math.floor(CAVE_POSES.cheese.z), Math.floor(CAVE_POSES.cheese.z)]);
    expect([(view.x - a[0]) / view.bpp, (b[0] - view.x) / view.bpp]).toEqual([128, 128]);
    expect(a[0] < CAVE_POSES.cheese.x && CAVE_POSES.cheese.x < b[0]).toBe(true);
  });

  test('the caves step presses the key map\'s X, PageDown, Home and L, plain (SMOKE_KEYS)', () => {
    const src = readFileSync(new URL('../tools/uiSmoke.ts', import.meta.url), 'utf8');
    const start = src.indexOf('async function cavesChecks(');
    expect(start).toBeGreaterThan(-1);
    const body = src.slice(start, src.indexOf('\n}\n', start));
    for (const k of ['xray', 'xrayDown', 'xrayAll', 'nightVision'] as const) expect(body, k).toContain(`SMOKE_KEYS.${k}, `);
    expect(body).not.toMatch(/SMOKE_KEYS\.(xray|xrayDown|xrayAll|nightVision), \d+, [1-9]/);
  });

  test('PageDown on the focused Lowest y: the step waits for the slider to move, then reads the tab and the strip once (Task 52, minors-9)', () => {
    const src = readFileSync(new URL('../tools/uiSmoke.ts', import.meta.url), 'utf8');
    const press = src.indexOf("  await p.key('PageDown', SMOKE_KEYS.xrayDown, 34);");
    expect(press).toBeGreaterThan(-1);
    const read = src.indexOf('  const slid = await p.eval<CavesRead | null>(CAVES_READ);', press);
    expect(read).toBeGreaterThan(press);
    const between = src.slice(press, read);
    expect(between).not.toContain('sleep(');
    expect(between).toContain('await holds(t, `(${CAVES_READ})?.low < ${SLIDER_LOW_START}`, ');
  });

  test('--shots writes SP6a\'s fourteen review screenshots (spec §10.10), committed in assets/sp6a at 1400 × 900', () => {
    expect(Object.values(SP6A_SHOTS)).toEqual([
      'review-xray.png', 'review-xray-band.png', 'review-entrance.png', 'review-ravine.png', 'review-cheese-pillars.png', 'review-spaghetti3d.png',
      'review-spaghetti2d.png', 'review-noodle.png', 'review-worm.png', 'review-light-floor.png', 'review-night-vision.png', 'review-night-surface.png',
      'review-slice-vertical.png', 'review-slice-horizontal.png',
    ]);
    for (const name of Object.values(SP6A_SHOTS)) {
      const png = readFileSync(new URL(`../../docs/superpowers/specs/assets/sp6a/${name}`, import.meta.url));
      expect(png.subarray(1, 4).toString('latin1'), name).toBe('PNG');
      expect([png.readUInt32BE(16), png.readUInt32BE(20)], name).toEqual([VIEWPORT.width, VIEWPORT.height]);
    }
  });
});

describe('UI smoke test: the caves step\'s SP6b checks: C, the HUD and the strip, the map layer, cave_heavy (SP6b spec §12.8)', () => {
  const src = readFileSync(new URL('../tools/uiSmoke.ts', import.meta.url), 'utf8');
  /** The body of the tool's function `name` (to its closing brace at the line start). */
  const body = (name: string): string => {
    const start = src.indexOf(`async function ${name}(`);
    expect(start, name).toBeGreaterThan(-1);
    return src.slice(start, src.indexOf('\n}\n', start));
  };

  test('SMOKE_KEYS.xrayColor is KeyC without Ctrl: the key map\'s C, the code of Ctrl+C\'s copy, told apart by Ctrl', () => {
    expect(SMOKE_KEYS.xrayColor).toBe('KeyC');
    expect(DEFAULT_KEYMAP.find((k) => k.action === 'xrayColor')!.bindings).toEqual([{ kind: 'code', code: 'KeyC', ctrl: false }]);
    expect(DEFAULT_KEYMAP.find((k) => k.action === 'copy')!.bindings).toEqual([{ kind: 'code', code: 'KeyC', ctrl: true }]);
    expect(SMOKE_KEYS.copy).toBe(SMOKE_KEYS.xrayColor);
  });

  test('the step\'s literals are the key map\'s: C pressed plain through SMOKE_KEYS.xrayColor (key code 67), Ctrl+C through SMOKE_KEYS.copy with Ctrl, X plain', () => {
    expect('C'.charCodeAt(0)).toBe(67);
    for (const f of ['lushXrayChecks', 'caveBiomeMapChecks']) {
      expect(body(f), f).toContain("worldKey(p, 'c', SMOKE_KEYS.xrayColor, 67)");
      expect(body(f), f).toContain("worldKey(p, 'x', SMOKE_KEYS.xray, 88)");
      expect(body(f), f).not.toMatch(/SMOKE_KEYS\.xrayColor, \d+, [1-9]/);
    }
    expect(body('mossCopyPaste')).toContain("p.key('c', SMOKE_KEYS.copy, 67, 2)");
  });

  test('the HUD and strip check\'s three windows: 1400 × 900 full screen, 1920 × 1080 and 1280 × 720 side by side (Review Focus 5)', () => {
    expect(HUD_STRIP_VIEWS).toEqual([
      { width: 1400, height: 900, split: false },
      { width: 1920, height: 1080, split: true },
      { width: 1280, height: 720, split: true },
    ]);
    expect([HUD_STRIP_VIEWS[0].width, HUD_STRIP_VIEWS[0].height]).toEqual([VIEWPORT.width, VIEWPORT.height]);
    expect([HUD_STRIP_VIEWS[1].width, HUD_STRIP_VIEWS[1].height]).toEqual([OVERLAY_VIEWPORT.width, OVERLAY_VIEWPORT.height]);
    // Side by side the world takes the window's right half: 640 px at 1280 (Review Focus 5's host).
    expect(HUD_STRIP_VIEWS[2].width / 2).toBe(640);
    // Each window is checked in both colour modes, by C full screen and by the Colour by radios side by side.
    expect(body('lushXrayChecks').match(/await hudStripApart\(t, full, [01]\);/g)).toEqual(['await hudStripApart(t, full, 0);', 'await hudStripApart(t, full, 1);']);
    expect(body('caveBiomeMapChecks')).toContain('for (const view of [wide, narrow]) {');
    expect(body('caveBiomeMapChecks')).toContain('for (const mode of [0, 1] as const) {');
  });

  test('rectsApart: both rects shown and not overlapping; touching edges are apart, a hidden (null) or empty rect never is', () => {
    const r = (x: number, y: number, width: number, height: number) => ({ x, y, width, height });
    expect(rectsApart(r(0, 0, 100, 50), r(110, 0, 100, 50))).toBe(true);
    expect(rectsApart(r(0, 0, 100, 50), r(100, 0, 100, 50))).toBe(true);
    expect(rectsApart(r(0, 0, 100, 50), r(0, 50, 100, 50))).toBe(true);
    expect(rectsApart(r(0, 0, 100, 50), r(99, 49, 10, 10))).toBe(false);
    expect(rectsApart(r(0, 0, 100, 50), r(20, 10, 10, 10))).toBe(false);
    expect(rectsApart(null, r(0, 0, 10, 10))).toBe(false);
    expect(rectsApart(r(0, 0, 0, 10), r(50, 50, 10, 10))).toBe(false);
  });

  test('the lush pose: the eye at its voxel\'s centre on a floor (air, solid below); `at` its corner by CAVE_AT\'s rule; its page at RD 4 on batch with the hook', () => {
    const dc = createDensityContext(ctxFor('42'));
    const [vx, vy, vz] = [Math.floor(LUSH_POSE.x), Math.floor(LUSH_POSE.y), Math.floor(LUSH_POSE.z)];
    expect([LUSH_POSE.x, LUSH_POSE.y, LUSH_POSE.z]).toEqual([vx + 0.5, vy + 0.5, vz + 0.5]);
    expect([LUSH_POSE.yaw, LUSH_POSE.pitch]).toEqual([270, 0]);
    expect([terrainSolidAt(aquiferOf(dc.ctx), dc, vx, vy, vz), terrainSolidAt(aquiferOf(dc.ctx), dc, vx, vy - 1, vz)]).toEqual([false, true]);
    const [fx, , fz] = lookVector(LUSH_POSE.yaw, 0);
    const corners: Array<[number, number]> = [[vx, vz], [vx + 1, vz], [vx, vz + 1], [vx + 1, vz + 1]];
    const solids = corners.map(([ax, az]) => ([[-1, -1], [0, -1], [-1, 0], [0, 0]] as const)
      .filter(([dx, dz]) => terrainSolidAt(aquiferOf(dc.ctx), dc, ax + dx, vy, az + dz))
      .map(([dx, dz]) => [dx + 0.5, dz + 0.5] as const));
    const clear = solids.findIndex((s) => s.length === 0);
    const behind = solids.findIndex((s) => s.every(([ox, oz]) => ox * fx + oz * fz < -1e-9));
    expect(LUSH_POSE.at).toEqual(corners[clear >= 0 ? clear : behind]);
    const q = parseWorldQuery(new URL(`/${cavePageQuery(LUSH_POSE)}`, 'http://127.0.0.1').searchParams);
    expect([q.at, q.y, q.yaw, q.pitch, q.rd, q.renderer]).toEqual([{ x: LUSH_POSE.at[0], z: LUSH_POSE.at[1] }, LUSH_POSE.y, 270, 0, WORLD_RD, 'batch']);
  });

  test('C\'s texts are the page\'s: the strip\'s line in each mode (stripText), the biome legend (XRAY_BIOME_LABELS), the kinds\' legend\'s size, the notices', () => {
    expect(xrayStripText(-64, 319, 1)).toBe(stripText(XRAY_ALL, 1));
    expect(xrayStripText(-64, 319, 0)).toBe(stripText(XRAY_ALL, 0));
    expect(xrayStripText(-12, 19, 1)).toBe(stripText(bandSet(-12, 19), 1));
    // Both legends end with the fluid tint's rows, Flooded and Lava (SP7a spec §10.1, D13).
    expect(XRAY_BIOME_LEGEND).toEqual([...XRAY_BIOME_LABELS.filter((l) => l !== ''), ...XRAY_FLUID_LABELS.filter((l) => l !== '')]);
    expect(XRAY_KIND_LEGEND_SIZE).toBe(XRAY_LABELS.filter((l) => l !== '').length + XRAY_FLUID_LABELS.filter((l) => l !== '').length);
    expect(XRAY_COLOR_NOTICES).toEqual([xrayColorNotice(0), xrayColorNotice(1)]);
  });

  test('the biome colours are CAVE_BIOME_COLORS; LUSH is CAVE_BIOME.lush', () => {
    const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
    expect(CAVE_BIOME_RGB.map((c) => [...c])).toEqual(CAVE_BIOME_COLORS.map(rgb));
    expect(LUSH).toBe(CAVE_BIOME.lush);
  });

  test('xrayBiomeOf names the biome whose colour, shaded and blended additively over the clear colour, a pixel holds; null when faint', () => {
    // The material's blend: the clear colour plus Σ alpha·fade·sRGB(linear colour × face shade), per wall.
    const lin = (c: number) => { const v = c / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
    const srgb = (v: number) => 255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
    const blend = (walls: ReadonlyArray<readonly [number, number, number]>) => XRAY_CLEAR_RGB.map((c, i) =>
      Math.round(c + walls.reduce((sum, [biome, shade, k]) => sum + k * srgb(lin(CAVE_BIOME_RGB[biome]![i]!) * shade), 0)));
    expect(xrayBiomeOf([...XRAY_CLEAR_RGB])).toBeNull();
    for (let b = 0; b < 4; b++) {
      for (const shade of [1, 0.8, 0.6, 0.5]) {
        expect(xrayBiomeOf(blend([[b, shade, 0.14]])), `${b} × ${shade}`).toBe(b);
        expect(xrayBiomeOf(blend([[b, shade, 0.14], [b, 1, 0.07]])), `${b} × ${shade}, twice`).toBe(b);
      }
    }
    // Lush walls with a fainter plain one behind still read lush; the plain ones in the lead read plain.
    expect(xrayBiomeOf(blend([[LUSH, 0.8, 0.14], [LUSH, 0.6, 0.14], [0, 0.6, 0.07]]))).toBe(LUSH);
    expect(xrayBiomeOf(blend([[0, 0.8, 0.14], [0, 0.6, 0.14], [LUSH, 0.6, 0.05]]))).toBe(0);
    // The pixel as the smoke read it at the lush pose (ruling U13's): by cave biome (37, 100, 60), by cave type (97, 54, 28).
    expect(xrayBiomeOf([37, 100, 60])).toBe(LUSH);
    expect(xrayBiomeOf([97, 54, 28])).not.toBe(LUSH);
    // Below XRAY_BIOME_MIN over the clear colour, no biome.
    expect(xrayBiomeOf([XRAY_CLEAR_RGB[0] + 2, XRAY_CLEAR_RGB[1] + 6, XRAY_CLEAR_RGB[2] + 3])).toBeNull();
    expect(2 + 6 + 3).toBeLessThan(XRAY_BIOME_MIN);
    // The pixel lies inside the 1400 × 900 window, right of the HUD's column and below the strip's row.
    expect(XRAY_BIOME_PIXEL.x).toBeLessThan(VIEWPORT.width);
    expect(XRAY_BIOME_PIXEL.y).toBeLessThan(VIEWPORT.height);
  });

  test('"Nearest lush cave": the button\'s id and text are the Caves tab\'s; parseLushHit reads findBiomeText\'s hit line, nothing else', () => {
    expect(FIND_LUSH.text).toBe(findBiomeButtonText(CAVE_BIOME.lush));
    expect(readFileSync(new URL('../../src/ui/map/cavesTab.ts', import.meta.url), 'utf8')).toContain('button(`map-caves-find-biome-${biome}`, findBiomeButtonText(biome))');
    expect(FIND_LUSH.id).toBe(`map-caves-find-biome-${CAVE_BIOME.lush}`);
    const from = { x: LUSH_POSE.at[0], y: FIND_LUSH.fromY, z: LUSH_POSE.at[1] };
    const line = findBiomeText(CAVE_BIOME.lush, { hit: { x: -1749, y: 80, z: 1628, yaw: 90 }, reason: 'found' }, from);
    expect(parseLushHit(line)).toEqual({ x: -1749, y: 80, z: 1628, d: Math.round(Math.hypot(-1748.5 - from.x, 80.5 - from.y, 1628.5 - from.z)) });
    expect(parseLushHit(findBiomeText(CAVE_BIOME.lush, { hit: null, reason: 'budget' }, from))).toBeNull();
    expect(parseLushHit(findBiomeText(CAVE_BIOME.dripstone, { hit: { x: 1, y: 2, z: 3, yaw: 0 }, reason: 'found' }, from))).toBeNull();
    // Pressed from high over the lush pose's column, inside the camera's y range and above the ground there.
    expect(FIND_LUSH.fromY).toBeLessThanOrEqual(400);
    expect(FIND_LUSH.fromY).toBeGreaterThan(columnPoint(ctxFor('42'), LUSH_POSE.at[0], LUSH_POSE.at[1]).surfaceEst);
  });

  test('the map check\'s view: seed 42\'s caveBiome layer; its column and every block within 16 of it lush at y, above the ground at `above` (the generator\'s caveBiomeIdAt)', () => {
    const ctx = ctxFor('42');
    const picker = cavePickerOf(ctx);
    const P = newPointRecord();
    const ids = (y: number): Set<number> => {
      const out = new Set<number>();
      for (let dx = -16; dx <= 16; dx += 4) for (let dz = -16; dz <= 16; dz += 4) out.add(caveBiomeIdAt(picker, samplePoint(ctx, CAVE_MAP.view.x + dx, CAVE_MAP.view.z + dz, false, P), y));
      return out;
    };
    expect([...ids(CAVE_MAP.y)]).toEqual([CAVE_BIOME.lush]);
    expect([...ids(CAVE_MAP.above)]).toEqual([255]);
    // Both on the field's step (4) inside its range; the view decodes as a map state on the caveBiome layer.
    for (const y of [CAVE_MAP.y, CAVE_MAP.above]) {
      expect(Math.abs(y % 4), String(y)).toBe(0);
      expect(y >= CAVE_Y_MIN && y <= CAVE_Y_MAX, String(y)).toBe(true);
    }
    const st = decodeMapState(mapHash({ ...START, view: CAVE_MAP.view }));
    expect(st.error).toBeNull();
    expect(st.state.view).toEqual({ ...CAVE_MAP.view });
    expect(Math.hypot(CAVE_MAP.view.x - LUSH_POSE.x, CAVE_MAP.view.z - LUSH_POSE.z)).toBeLessThan(64);
    expect(MAP_RGB_TOL).toBeLessThanOrEqual(2);
    expect(readFileSync(new URL('../../src/ui/map/toolbar.ts', import.meta.url), 'utf8')).toContain("[yField, 'number', 'Cave biome y value']");
    expect(CAVE_Y_FIELD).toBe('input[aria-label="Cave biome y value"]');
  });

  test('moss_block is the registry\'s state 58 (SP6b D36), a property-less cube; its clipboard values are the state shifted by 8 (no fluid)', () => {
    expect(SMOKE_MOSS).toBe(REGISTRY.parseStateKey('moss_block'));
    expect(REGISTRY.stateKey(SMOKE_MOSS)).toBe('moss_block');
    expect(REGISTRY.rotateState(SMOKE_MOSS, 1)).toBe(SMOKE_MOSS);
    expect(cellsHash([SMOKE_MOSS << 8])).toBe(clipboardHash(new Uint32Array([SMOKE_MOSS << 8])));
  });

  test('cave_heavy: a ready profile in both selects (the map\'s and New world\'s list profileOptions); its page opens seed 42 on it at RD 4 on batch with the hook', () => {
    expect(profileOptions()).toContain('cave_heavy');
    expect(READY_PROFILES).toContain('cave_heavy');
    const url = new URL(`/${caveHeavyQuery()}`, 'http://127.0.0.1');
    const q = parseWorldQuery(url.searchParams);
    expect([q.rd, q.renderer, q.at]).toEqual([WORLD_RD, 'batch', null]);
    expect(url.searchParams.get('wiTest')).toBe('1');
    const st = decodeMapState(url.hash.slice(1));
    expect(st.error).toBeNull();
    expect([st.state.seed, st.state.profile]).toEqual(['42', 'cave_heavy']);
  });
});

describe('UI smoke test: SP6b\'s review links and screenshots (SP6b spec §12.8, D14)', () => {
  type ExamplePose = { x: number; y: number; z: number; yaw: number; pitch: number; voxel: [number, number, number]; component: number; profile: string; region?: string; fallback?: boolean };
  /** The committed merge of the `caves-biomes` run's `.out/caveBiomes.examples.json` and the `caves` run's `bottomCavern`. */
  const readExamples = () => JSON.parse(readFileSync(new URL('../../docs/superpowers/specs/assets/sp6b/caveBiomes.examples.json', import.meta.url), 'utf8')) as {
    id: string; tier: string; seed: string; poses: Record<string, ExamplePose | null>;
  };
  const src = readFileSync(new URL('../tools/uiSmoke.ts', import.meta.url), 'utf8');
  /** The density context of seed 42 on `profile` (the pose's world). */
  const densityOf = (profile: 'default' | 'cave_heavy') => createDensityContext(createGenContext(seedFromInput('42'), resolveProfile(profile)));

  test('the committed caveBiomes.examples.json: the quick tier at seed 42, D14\'s poses in order, each found, cave_heavy\'s spawn no fallback', () => {
    const examples = readExamples();
    expect([examples.id, examples.tier, examples.seed]).toEqual(['caveBiomes.examples', 'quick', '42']);
    expect(SP6B_POSE_IDS).toEqual(['lush', 'dripstone', 'abyss', 'biomeBorder', 'bottomCavern', 'caveHeavySpawn']);
    expect(Object.keys(examples.poses)).toEqual([...SP6B_POSE_IDS]);
    for (const id of SP6B_POSE_IDS) expect(examples.poses[id], id).not.toBeNull();
    expect(SP6B_POSE_IDS.map((id) => examples.poses[id]!.profile)).toEqual(['default', 'default', 'default', 'default', 'default', 'cave_heavy']);
    expect(examples.poses.caveHeavySpawn!.fallback).toBe(false);
  });

  test('SP6B_POSES mirror the committed poses (x, y, z, yaw, pitch, profile), the eye at the voxel\'s centre; Task 55\'s LUSH_POSE is the committed lush pose at its corner', () => {
    expect(Object.keys(SP6B_POSES)).toEqual([...SP6B_POSE_IDS]);
    const examples = readExamples();
    for (const id of SP6B_POSE_IDS) {
      const e = examples.poses[id]!;
      expect(SP6B_POSES[id], id).toEqual({ x: e.x, y: e.y, z: e.z, yaw: e.yaw, pitch: e.pitch, profile: e.profile });
      expect([e.x, e.y, e.z], id).toEqual([e.voxel[0] + 0.5, e.voxel[1] + 0.5, e.voxel[2] + 0.5]);
    }
    const { profile, ...lush } = sp6bPose('lush');
    expect(profile).toBe('default');
    expect(LUSH_POSE).toEqual(lush);
  });

  test('each SP6b pose\'s `at` is CAVE_AT\'s corner on its own profile\'s generator (terrainSolidAt); bottomCavern\'s is not the low corner, whose x = 184 rock put the eye on a wall (Tasks 24-25\'s near-plane patch)', () => {
    expect(Object.keys(SP6B_AT)).toEqual([...SP6B_POSE_IDS]);
    const examples = readExamples();
    const dcs = { default: densityOf('default'), cave_heavy: densityOf('cave_heavy') } as const;
    for (const id of SP6B_POSE_IDS) {
      const pose = SP6B_POSES[id];
      const dc = dcs[pose.profile];
      const [vx, vy, vz] = examples.poses[id]!.voxel;
      expect(terrainSolidAt(aquiferOf(dc.ctx), dc, vx, vy, vz), `${id}: its voxel is open`).toBe(false);
      const [fx, , fz] = lookVector(pose.yaw, 0);
      const corners: Array<[number, number]> = [[vx, vz], [vx + 1, vz], [vx, vz + 1], [vx + 1, vz + 1]];
      /** CAVE_AT's rule in the row y: the first clear corner, else the first whose rock lies behind the view; -1: none. */
      const cornerAt = (y: number): number => {
        const solids = corners.map(([ax, az]) => ([[-1, -1], [0, -1], [-1, 0], [0, 0]] as const)
          .filter(([dx, dz]) => terrainSolidAt(aquiferOf(dc.ctx), dc, ax + dx, y, az + dz))
          .map(([dx, dz]) => [dx + 0.5, dz + 0.5] as const));
        const clear = solids.findIndex((s) => s.length === 0);
        return clear >= 0 ? clear : solids.findIndex((s) => s.every(([ox, oz]) => ox * fx + oz * fz < -1e-9));
      };
      // No corner of the eye's row: the eye one block up, its voxel open and the rule applied in that row (SP6B_RAISED).
      const k0 = cornerAt(vy);
      const raised = k0 < 0;
      expect(SP6B_RAISED.includes(id), `${id}: raised`).toBe(raised);
      if (raised) expect(terrainSolidAt(aquiferOf(dc.ctx), dc, vx, vy + 1, vz), `${id}: the voxel above is open`).toBe(false);
      const k = raised ? cornerAt(vy + 1) : k0;
      expect(k, `${id}: a corner of its voxel`).toBeGreaterThanOrEqual(0);
      expect(SP6B_AT[id], id).toEqual(corners[k]);
      expect(sp6bPose(id), id).toEqual({ ...pose, y: pose.y + (raised ? 1 : 0), at: SP6B_AT[id] });
    }
    // The low corner (185, −22) has the x = 184 deepslate column in the eye's row: an eye there clips the near plane into
    // the wall and shows the clear colour (Task 24's and 25's bottomCavern shots); the link opens at a clear corner.
    expect(terrainSolidAt(aquiferOf(dcs.default.ctx), dcs.default, 184, -39, -22)).toBe(true);
    expect(SP6B_AT.bottomCavern).not.toEqual([185, -22]);
  });

  test('a review link opens seed 42 on the pose\'s profile (its own hash) in flight at RD 12: `at` its corner, y exact, yaw and pitch as hereUrl writes them', () => {
    for (const id of SP6B_POSE_IDS) {
      const pose = sp6bPose(id);
      const link = sp6bLink(id);
      expect(link.startsWith('/?at='), id).toBe(true);
      const url = new URL(link, 'http://127.0.0.1');
      expect(url.hash, id).toBe(profileHash(pose.profile));
      const st = decodeMapState(url.hash.slice(1));
      expect(st.error, id).toBeNull();
      expect(st.state, id).toEqual({ ...DEFAULT_MAP_STATE, profile: pose.profile });
      const q = parseWorldQuery(url.searchParams);
      expect(q.at, id).toEqual({ x: SP6B_AT[id][0], z: SP6B_AT[id][1] });
      expect([q.y, q.yaw, q.pitch], id).toEqual([pose.y, pose.yaw, pose.pitch]);
      expect([q.rd, q.renderer, q.world, q.shot], id).toEqual([SHOT_RD, null, null, false]);
      const here = new URL(hereUrl(pose, null, profileHash(pose.profile)), 'http://127.0.0.1').searchParams;
      expect([url.searchParams.get('yaw'), url.searchParams.get('pitch')], id).toEqual([here.get('yaw'), here.get('pitch')]);
      // The shot's page: the same place at SHOT_RD on batch with the test hook, on the pose's profile.
      const shot = new URL(`/${sp6bShotQuery(id)}`, 'http://127.0.0.1');
      const sq = parseWorldQuery(shot.searchParams);
      expect([sq.at, sq.y, sq.yaw, sq.pitch, sq.rd, sq.renderer, shot.searchParams.get('wiTest'), shot.hash], id)
        .toEqual([q.at, q.y, q.yaw, q.pitch, SHOT_RD, 'batch', '1', url.hash]);
    }
    // The X-ray shot: the dripstone pose's place pitched SP6B_XRAY_PITCH up.
    const xq = parseWorldQuery(new URL(`/${sp6bShotQuery('dripstone', SP6B_XRAY_PITCH)}`, 'http://127.0.0.1').searchParams);
    const dq = parseWorldQuery(new URL(`/${sp6bShotQuery('dripstone')}`, 'http://127.0.0.1').searchParams);
    expect({ ...xq, pitch: 0 }).toEqual({ ...dq, pitch: 0 });
    expect([dq.pitch, xq.pitch]).toEqual([SP6B_POSES.dripstone.pitch, SP6B_XRAY_PITCH]);
    // The default profile's hash is SP6a's SEED_42_HASH; cave_heavy's differs only in its profile.
    expect(profileHash('default')).toBe(SEED_42_HASH);
    expect(profileHash('cave_heavy')).not.toBe(SEED_42_HASH);
  });

  test('--shots writes SP6b\'s review screenshots but the bottom before the floor (a 441b67d build, the same pose); all eleven committed in assets/sp6b at 1400 × 900', () => {
    expect(Object.values(SP6B_SHOTS)).toEqual([
      'review-lush.png', 'review-dripstone.png', 'review-abyss.png', 'review-abyss-night-vision.png', 'review-biome-border.png',
      'review-bottom-before.png', 'review-bottom-after.png', 'review-xray-biome.png', 'review-slice-biome3d.png', 'review-map-cave-biome.png',
      'review-hud-strip.png',
    ]);
    for (const name of Object.values(SP6B_SHOTS)) {
      const png = readFileSync(new URL(`../../docs/superpowers/specs/assets/sp6b/${name}`, import.meta.url));
      expect(png.subarray(1, 4).toString('latin1'), name).toBe('PNG');
      expect([png.readUInt32BE(16), png.readUInt32BE(20)], name).toEqual([VIEWPORT.width, VIEWPORT.height]);
    }
    const start = src.indexOf('async function caveBiomeShots(');
    expect(start).toBeGreaterThan(-1);
    const body = src.slice(start, src.indexOf('\n}\n', start));
    for (const [k, name] of Object.entries(SP6B_SHOTS)) expect(new RegExp(`SP6B_SHOTS\\.${k}[,)\\]]`).test(body), name).toBe(k !== 'bottomBefore');
    // Every world page at its pose's shot query (SHOT_RD), none at WORLD_RD; the abyss at the light floor, then with night vision.
    expect(body).not.toContain('cavePageQuery(');
    expect(body).not.toContain('caveShotQuery(');
    expect(body.match(/openCavePage\(t, sp6bShotQuery\(/g)?.length).toBe(3);
    expect(body).toContain("['lush', SP6B_SHOTS.lush], ['dripstone', SP6B_SHOTS.dripstone], ['biomeBorder', SP6B_SHOTS.biomeBorder], ['bottomCavern', SP6B_SHOTS.bottomAfter],");
    const abyss = body.indexOf('caveShot(t, SP6B_SHOTS.abyss)');
    const on = body.indexOf('await nightVisionTo(t, true);');
    expect(body.indexOf('await nightVisionTo(t, false);')).toBeGreaterThan(-1);
    expect(body.indexOf('await nightVisionTo(t, false);')).toBeLessThan(abyss);
    expect(abyss).toBeLessThan(on);
    expect(on).toBeLessThan(body.indexOf('caveShot(t, SP6B_SHOTS.abyssNightVision'));
    // The X-ray by cave biome (X, then C) from the dripstone pose pitched up; then F3's counts beside the strip, kept in the shot.
    const xray = body.indexOf("openCavePage(t, sp6bShotQuery('dripstone', SP6B_XRAY_PITCH)");
    expect(xray).toBeGreaterThan(-1);
    expect(body.indexOf("worldKey(p, 'c', SMOKE_KEYS.xrayColor, 67)", xray)).toBeLessThan(body.indexOf('caveShot(t, SP6B_SHOTS.xrayBiome)'));
    expect(body.indexOf('await hudOn(t, ')).toBeGreaterThan(body.indexOf('caveShot(t, SP6B_SHOTS.xrayBiome)'));
    expect(body.indexOf('t.save(SP6B_SHOTS.hudStrip, ')).toBeGreaterThan(body.indexOf('await hudOn(t, '));
    // runCaves takes them after SP6a's, with --shots only.
    const run = src.slice(src.indexOf('async function runCaves('), src.indexOf('\n}\n', src.indexOf('async function runCaves(')));
    expect(run.indexOf('await caveBiomeShots(t);')).toBeGreaterThan(run.indexOf('await caveShots(t);'));
    expect(run.indexOf('await caveBiomeShots(t);')).toBeGreaterThan(run.indexOf('if (t.shots === null) return;'));
  });

  test('the map shot\'s view: seed 42\'s caveBiome layer over the biome region (BIOME_REGION\'s 32 × 32 chunks) at a y on the field\'s step that holds all three biomes', () => {
    const ctx = ctxFor('42');
    const picker = cavePickerOf(ctx);
    const P = newPointRecord();
    const seen = new Set<number>();
    for (let dx = -512; dx <= 512; dx += 32) for (let dz = -512; dz <= 512; dz += 32) seen.add(caveBiomeIdAt(picker, samplePoint(ctx, SP6B_MAP.view.x + dx, SP6B_MAP.view.z + dz, false, P), SP6B_MAP.y));
    for (const b of [CAVE_BIOME.lush, CAVE_BIOME.dripstone, CAVE_BIOME.abyss]) expect(seen.has(b), String(b)).toBe(true);
    expect(SP6B_MAP.view.layer).toBe('caveBiome');
    expect(Math.abs(SP6B_MAP.y % 4)).toBe(0);
    expect(SP6B_MAP.y >= CAVE_Y_MIN && SP6B_MAP.y <= CAVE_Y_MAX).toBe(true);
    // The biome region: chunk origin (−112, 80), 32 × 32 chunks (blocks −1792 … −1281, 1280 … 1791).
    expect(SP6B_MAP.view.x >= -1792 && SP6B_MAP.view.x < -1280 && SP6B_MAP.view.z >= 1280 && SP6B_MAP.view.z < 1792).toBe(true);
    expect(decodeMapState(mapHash({ ...START, view: SP6B_MAP.view })).error).toBeNull();
  });

  test('the SP6b spec\'s §12.8 names SP6B_POSES/SP6B_AT (ruling P60) and its Exit evidence lists every review link, each row from the committed poses', () => {
    const spec = readFileSync(new URL('../../docs/superpowers/specs/2026-11-12-sp6b-cave-biomes-design.md', import.meta.url), 'utf8');
    expect(spec).toContain('mirrored in `test/tools/uiSmoke.ts` as `SP6B_POSES`/`SP6B_AT` (each with its profile) beside SP6a\'s `CAVE_POSES`/`CAVE_AT`');
    const head = '### The review links and screenshots (Task 56)';
    const from = spec.indexOf(head);
    expect(from).toBeGreaterThan(0);
    const end = spec.indexOf('\n## ', from);
    const section = spec.slice(from, end < 0 ? undefined : end);
    const what = {
      lush: 'lush', dripstone: 'dripstone', abyss: 'the abyss', biomeBorder: 'a biome border (plain cave into the abyss)',
      bottomCavern: 'the widest bottom cavern', caveHeavySpawn: '`cave_heavy`\'s spawn',
    } as const;
    const examples = readExamples();
    const rows = SP6B_POSE_IDS.map((id) => {
      const e = examples.poses[id]!;
      const voxel = e.voxel.map((v) => String(v).replace('-', '−')).join(', ');
      return `| ${what[id]} | ${e.profile} | (${voxel}) | ${e.component.toLocaleString('en-US')} | \`${sp6bLink(id)}\` |`;
    });
    const header = '| pose | profile | voxel | its component (voxels) | link |\n|---|---|---|---|---|\n';
    expect(section).toContain(`${header}${rows.join('\n')}\n`);
  });
});

describe('the overlay probes (SP6a, Task 48f)', () => {
  /** `expr` evaluated against a document holding `#map-overlay` with `style` (null: no overlay) and a map canvas. */
  const probe = (expr: string, style: { display?: string; visibility?: string } | null): boolean => {
    const host = style === null ? null : { style: { display: '', visibility: '', ...style }, querySelector: () => ({}) };
    const document = { getElementById: (id: string) => (id === 'map-overlay' ? host : null) };
    return new Function('document', `return ${expr};`)(document) as boolean;
  };
  test('a premounted overlay (rendered with visibility: hidden) reads closed, not shown; an open one shown; display: none or none closed', () => {
    const cases: Array<[{ display?: string; visibility?: string } | null, boolean, boolean]> = [
      [null, false, true],
      [{ display: 'none' }, false, true],
      [{ visibility: 'hidden' }, false, true],
      [{}, true, false],
    ];
    for (const [style, shown, closed] of cases) {
      expect([probe(OVERLAY_SHOWN, style), probe(OVERLAY_CLOSED, style)], JSON.stringify(style)).toEqual([shown, closed]);
    }
  });
});

describe('UI smoke test: the water step (SP7a spec §13.9)', () => {
  const src = readFileSync(new URL('../tools/uiSmoke.ts', import.meta.url), 'utf8');
  /** The body of the tool's function `name` (to its closing brace at the line start). */
  const body = (name: string): string => {
    const start = src.indexOf(`async function ${name}(`);
    expect(start, name).toBeGreaterThan(-1);
    return src.slice(start, src.indexOf('\n}\n', start));
  };

  test('the step\'s literals are the page\'s: the Water row (its select, its label, Fast then Fancy, Medium\'s Fancy with none stored), the X-ray legends\' fluid rows, the caves slice\'s lava row (SP7a spec §7, §10.1, §10.2)', () => {
    const dom = installDom();
    try {
      mountSettingsPanel(dom.body as unknown as HTMLElement, {
        settings: SETTINGS_DEFAULTS, onSettings: () => undefined, rdMax: 16, defaultRd: 8, onClose: () => undefined,
      });
      const select = dom.el(WATER_SETTING.id);
      expect(select.tagName).toBe('SELECT');
      expect(select.options.map((o) => o.value)).toEqual([...WATER_SETTING.tiers]);
      expect(select.value).toBe(WATER_SETTING.defaultTier);
      const row = dom.el('settings-graphics').children.find((r) => r.querySelector(`#${WATER_SETTING.id}`) !== null)!;
      expect(row.className).toBe('help-setting');
      expect(row.querySelectorAll('span').filter((sp) => sp.className === 'help-setting-label').map((sp) => sp.textContent)).toEqual([WATER_SETTING.label]);
    } finally {
      vi.unstubAllGlobals();
    }
    expect(SETTINGS_DEFAULTS.water).toBe(WATER_SETTING.defaultTier);
    expect(XRAY_FLUID_LEGEND).toEqual(XRAY_FLUID_LABELS.filter((l) => l !== ''));
    const lava = cavesLegend(Uint8Array.of(1), Uint8Array.of(FLUID_LAVA)).find((k) => sameJson(k.rgb, VOXEL_COLORS.lava));
    expect(lava?.label).toBe(SLICE_LAVA);
    expect(cavesLegend(Uint8Array.of(1), Uint8Array.of(0)).map((k) => k.label)).not.toContain(SLICE_LAVA);
  });

  test('each pose opens on its profile\'s world at its corner (RD 4, batch, the hook); the lava slice\'s eye in the pool\'s voxel, so Cave slice cuts the pool\'s y; the surface reading over the sea, the underwater pose under it', () => {
    // The step's three poses are SP7A_POSES' (rulings P55: the review poses, no literals of the step's own).
    for (const id of ['coastFancy', 'underwater', 'lavaPool'] as const) {
      const pose = SP7A_POSES[id];
      const url = new URL(`/${waterPageQuery(pose)}`, 'http://127.0.0.1');
      const q = parseWorldQuery(url.searchParams);
      expect([q.at, q.y, q.yaw, q.pitch, q.rd, q.renderer, q.shot], id).toEqual([
        { x: Math.floor(pose.x), z: Math.floor(pose.z) }, pose.y, pose.yaw, pose.pitch, WORLD_RD, 'batch', false,
      ]);
      expect(url.searchParams.get('wiTest'), id).toBe('1');
      expect(url.hash, id).toBe(profileHash(pose.profile));
      expect(readMapHash(url.hash), id).toMatchObject({ seed: '42', profile: pose.profile, patch: {} });
      expect(parseWorldQuery(new URL(`/${waterPageQuery(pose, '&shot=1')}`, 'http://127.0.0.1').searchParams).shot, id).toBe(true);
    }
    expect([SP7A_POSES.coastFancy.profile, SP7A_POSES.underwater.profile, SP7A_POSES.lavaPool.profile]).toEqual(['archipelago', 'archipelago', 'default']);
    // The lava pool's voxel: 1.5 under the pose's eye (`a5Examples`' rule); the slice's page puts the eye in its
    // middle.
    expect(Number.isInteger(LAVA_POOL_Y)).toBe(true);
    expect(LAVA_POOL_Y).toBe(SP7A_POSES.lavaPool.y - 1.5);
    const lq = parseWorldQuery(new URL(`/${lavaSliceQuery()}`, 'http://127.0.0.1').searchParams);
    expect([lq.at, lq.y, lq.yaw, lq.pitch]).toEqual([{ x: Math.floor(SP7A_POSES.lavaPool.x), z: Math.floor(SP7A_POSES.lavaPool.z) }, LAVA_POOL_Y + 0.5, 90, -30]);
    expect(caveSliceY(XRAY_ALL, lq.y!)).toBe(LAVA_POOL_Y);
    // Under the sea surface (y 63 + 8/9) at the pose; 2 blocks over it once surfaced.
    expect(SP7A_POSES.underwater.y + 1).toBeLessThan(SEA_LEVEL);
    expect(SURFACED_Y).toBe(SEA_LEVEL + 3);
  });

  test('the reads: the centre pixel and the far-water box inside the viewport; boxMean, pixelsWithin and blueDominant', () => {
    expect(WATER_PIXEL).toEqual({ x: VIEWPORT.width / 2, y: VIEWPORT.height / 2, width: 1, height: 1 });
    for (const b of [WATER_PIXEL, WATER_TIER_BOX]) {
      expect(b.x >= 0 && b.y >= 0 && b.x + b.width <= VIEWPORT.width && b.y + b.height <= VIEWPORT.height, JSON.stringify(b)).toBe(true);
    }
    // A 4 × 2 capture: a 2 × 2 box over (1, 0) … (2, 1) averages its four pixels; a 1 × 1 box reads its pixel.
    const rgba = new Uint8Array(4 * 2 * 4);
    const put = (x: number, y: number, rgb: readonly number[]) => rgba.set([...rgb, 255], (y * 4 + x) * 4);
    put(1, 0, [10, 20, 30]); put(2, 0, [20, 20, 30]); put(1, 1, [30, 21, 30]); put(2, 1, [40, 21, 31]); put(0, 0, [255, 255, 255]); put(3, 1, [255, 255, 255]);
    expect(boxMean({ width: 4, rgba }, { x: 1, y: 0, width: 2, height: 2 })).toEqual([25, 21, 30]);
    expect(boxMean({ width: 4, rgba }, { x: 3, y: 1, width: 1, height: 1 })).toEqual([255, 255, 255]);
    expect(pixelsWithin([168, 204, 245], [160, 212, 245], WATER_PIXEL_TOL)).toBe(true);
    expect(pixelsWithin([168, 204, 245], [159, 204, 245], WATER_PIXEL_TOL)).toBe(false);
    expect(pixelsWithin([1, 2, 3], [1, 2], WATER_PIXEL_TOL)).toBe(false);
    expect(blueDominant([20, 35, 70])).toBe(true);
    expect(blueDominant([20, 70, 70])).toBe(false);
    expect(blueDominant([168, 204, 200])).toBe(false);
  });

  test('the step presses the key map\'s G, X and C plain through SMOKE_KEYS and Space raw (the \'up\' binding); SMOKE_KEYS unchanged', () => {
    expect(Object.keys(SMOKE_KEYS)).toHaveLength(14);
    expect(body('waterRow')).toContain('SMOKE_KEYS.settings, 71);');
    const lava = body('lavaLegendChecks');
    expect(lava).toContain("worldKey(p, 'x', SMOKE_KEYS.xray, 88)");
    expect(lava).toContain("worldKey(p, 'c', SMOKE_KEYS.xrayColor, 67)");
    expect(body('underwaterChecks')).toContain("code: 'Space'");
    expect(DEFAULT_KEYMAP.find((k) => k.action === 'up')!.bindings).toEqual([{ kind: 'code', code: 'Space' }]);
  });
});

describe('UI smoke test: SP7a\'s review links and screenshots (SP7a spec §13.9, D16)', () => {
  type WaterPose = {
    x: number; y: number; z: number; yaw: number; pitch: number; voxel: [number, number, number]; component: number; fall?: number;
    profile: Sp7aProfile; region: string; distance: number; dry?: string[]; side?: string; regionWaterWall?: number;
    eye?: { x: number; y: number; z: number; yaw: number; pitch: number }; eyeNote?: string; verdict?: string;
  };
  /** The committed merge of the caves runs' `.out/sp7a.examples.<group>.json` (rulings P22). */
  const readExamples = () => JSON.parse(readFileSync(new URL('../../docs/superpowers/specs/assets/sp7a/water.examples.json', import.meta.url), 'utf8')) as {
    id: string; tier: string; seed: string; head: string; groups: string[]; poses: Record<string, WaterPose | null>; missing: string[]; truncated: string;
  };
  const src = readFileSync(new URL('../tools/uiSmoke.ts', import.meta.url), 'utf8');
  /** §13.9's links in order: the poses, the water-wall fronts (no `truncatedN`: none is counted). */
  const LINKS = [
    'waterfall1', 'waterfall2', 'waterfall3', 'islandFall', 'lavaFall', 'lavaPool', 'floodedUnderSea', 'dryBelowSea', 'riverMouth', 'lake',
    'coastFancy', 'underwater', 'spillSlope', 'wallFront1', 'wallFront2', 'wallFront3', 'wallFront4', 'wallFront5',
  ];
  const WALL_FRONTS = ['wallFront1', 'wallFront2', 'wallFront3', 'wallFront4', 'wallFront5'] as const;
  const VERDICT = 'acceptable; handed to SP7b\'s C7.waterWall definition (the user, Task 47: "quedan aceptables, anotamos para SP7b")';

  test('the committed water.examples.json: the quick tier at seed 42 and its HEAD, §13.9\'s links in order; no riverMouth found; no truncated spring, which the file says', () => {
    const examples = readExamples();
    expect([examples.id, examples.tier, examples.seed]).toEqual(['sp7a.water.examples', 'quick', '42']);
    expect(examples.head).toMatch(/^[0-9a-f]{40}$/);
    expect(examples.groups).toEqual(['default', 'presets', 'biomes']);
    expect(Object.keys(examples.poses)).toEqual(LINKS);
    expect(examples.missing).toEqual(['riverMouth']);
    expect(examples.poses.riverMouth).toBeNull();
    expect(Object.keys(examples.poses).filter((id) => /^truncated\d/.test(id))).toEqual([]);
    expect(examples.truncated).toMatch(/^none: the scanned seed '42' regions hold no water spring counted by A5\.springsTruncated/);
    // The three tallest visible falls within 2 km of spawn, tallest first; the island's on floating_islands.
    const falls = ['waterfall1', 'waterfall2', 'waterfall3'].map((id) => examples.poses[id]!);
    expect(falls.map((f) => f.fall)).toEqual([...falls.map((f) => f.fall!)].sort((a, b) => b - a));
    for (const f of falls) expect(f.distance).toBeLessThanOrEqual(2000);
    expect(examples.poses.islandFall!.profile).toBe('floating_islands');
    // Each fall's eye 24 blocks out at the fall's mid-height, level, facing it.
    for (const f of falls) {
      const [fx, , fz] = lookVector(f.yaw, 0);
      const target = [f.x + 24 * fx, f.z + 24 * fz];
      expect(f.pitch).toBe(0);
      expect(Math.abs(target[0]! - (f.voxel[0] + 0.5)) + Math.abs(target[1]! - (f.voxel[2] + 0.5))).toBeCloseTo(1, 9);
      expect(f.y).toBe(f.voxel[1] + 0.5 - f.fall! / 2);
    }
    // The fronts: nearest spawn first, no two within 32 blocks, each with Task 47's eye and the user's verdict.
    const fronts = WALL_FRONTS.map((id) => examples.poses[id]!);
    expect(fronts.map((f) => f.distance)).toEqual([...fronts.map((f) => f.distance)].sort((a, b) => a - b));
    for (let i = 0; i < fronts.length; i++) {
      for (let j = 0; j < i; j++) expect(Math.hypot(...fronts[i]!.voxel.map((v, k) => v - fronts[j]!.voxel[k]!))).toBeGreaterThanOrEqual(32);
      expect(fronts[i]!.eye, WALL_FRONTS[i]).toBeDefined();
      expect(fronts[i]!.verdict, WALL_FRONTS[i]).toBe(VERDICT);
    }
  });

  test('SP7A_POSES mirror the committed poses (x, y, z, yaw, pitch, profile) and SP7A_EYES their eyes; a link opens at its eye where one is recorded; the water step reads SP7A_POSES, with no literals of its own (rulings P55)', () => {
    const examples = readExamples();
    expect(SP7A_POSE_IDS).toEqual(LINKS.filter((id) => examples.poses[id] !== null));
    for (const id of SP7A_POSE_IDS) {
      const e = examples.poses[id]!;
      expect(SP7A_POSES[id], id).toEqual({ x: e.x, y: e.y, z: e.z, yaw: e.yaw, pitch: e.pitch, profile: e.profile });
      const eye = (SP7A_EYES as Partial<Record<Sp7aPoseId, unknown>>)[id];
      expect(eye, id).toEqual(e.eye);
      const { at: _at, ...opened } = sp7aPose(id);
      expect(opened, id).toEqual({ ...SP7A_POSES[id], ...e.eye });
    }
    // An eye beside the computed pose only where the computed one shows nothing of the pose, each with why: the fronts
    // (Task 47's eyes, the user's verdict beside each), lavaFall's in rock, waterfall1's in the lake at its foot, the
    // lava pool under its eye's view.
    expect(Object.keys(SP7A_EYES)).toEqual(['waterfall1', 'lavaFall', 'lavaPool', ...WALL_FRONTS]);
    expect(examples.poses.lavaFall!.eyeNote).toMatch(/^the computed eye \(16 blocks out, level\) stands inside rock; /);
    expect(examples.poses.waterfall1!.eyeNote).toMatch(/^the computed eye \(24 blocks out at the fall's mid-height, y 85\) stands in the lake at the fall's foot/);
    expect(examples.poses.lavaPool!.eyeNote).toMatch(/^the pool is one lava voxel at the foot of a one-wide slot right under the computed eye/);
    expect(src).not.toContain('WATER_POSES');
    const step = src.slice(src.indexOf('async function waterTierChecks('), src.indexOf('async function lavaLegendChecks('));
    expect(step).toContain('waterPageQuery(SP7A_POSES.coastFancy)');
    // A stop between the two tier changes leaves the stored tier as it found it (the profile `--shots` reuses; Task 52f).
    expect(step).toMatch(/const t0 = row\.value;[^]*try \{[^]*await waterTierTo\(t, t1, [^]*\} finally \{\n *await waterTierBack\(t, t0\)\.catch\(\(\) => undefined\);\n *\}\n\}/);
    expect(step).toContain('const pose = SP7A_POSES.underwater;');
    expect(src).toContain('export const SURFACED_Y = SP7A_POSES.underwater.y + 8;');
    expect(src).toContain('export const LAVA_POOL_Y = SP7A_POSES.lavaPool.y - 1.5;');
  });

  test('each SP7a link\'s `at` is CAVE_AT\'s corner of its eye\'s voxel on its own profile\'s generator (terrainSolidAt); lavaFall\'s computed eye is in rock', () => {
    expect(Object.keys(SP7A_AT)).toEqual([...SP7A_POSE_IDS]);
    const dcs = new Map<Sp7aProfile, ReturnType<typeof createDensityContext>>();
    const densityOf = (profile: Sp7aProfile) => {
      let dc = dcs.get(profile);
      if (dc === undefined) dcs.set(profile, dc = createDensityContext(createGenContext(seedFromInput('42'), resolveProfile(profile))));
      return dc;
    };
    for (const id of SP7A_POSE_IDS) {
      const pose = sp7aPose(id);
      const dc = densityOf(pose.profile);
      const solid = (x: number, y: number, z: number): boolean => terrainSolidAt(aquiferOf(dc.ctx), dc, x, y, z);
      const [vx, vy, vz] = [Math.floor(pose.x), Math.floor(pose.y), Math.floor(pose.z)];
      expect(solid(vx, vy, vz), `${id}: its eye's voxel is open`).toBe(false);
      const [fx, , fz] = lookVector(pose.yaw, 0);
      const corners: Array<[number, number]> = [[vx, vz], [vx + 1, vz], [vx, vz + 1], [vx + 1, vz + 1]];
      const solids = corners.map(([ax, az]) => ([[-1, -1], [0, -1], [-1, 0], [0, 0]] as const)
        .filter(([dx, dz]) => solid(ax + dx, vy, az + dz))
        .map(([dx, dz]) => [dx + 0.5, dz + 0.5] as const));
      const clear = solids.findIndex((s) => s.length === 0);
      const k = clear >= 0 ? clear : solids.findIndex((s) => s.every(([ox, oz]) => ox * fx + oz * fz < -1e-9));
      expect(k, `${id}: a corner of its eye's voxel`).toBeGreaterThanOrEqual(0);
      expect(SP7A_AT[id], id).toEqual(corners[k]);
      expect(pose.at, id).toEqual(SP7A_AT[id]);
    }
    // lavaFall's computed eye (16 blocks out from its spring, level) stands inside rock, hence the file's `eye`.
    const lava = readExamples().poses.lavaFall!;
    const dc = densityOf('default');
    expect(terrainSolidAt(aquiferOf(dc.ctx), dc, Math.floor(lava.x), Math.floor(lava.y), Math.floor(lava.z))).toBe(true);
  });

  test('a review link opens seed 42 on the pose\'s profile (its own hash) in flight at RD 12: `at` its corner, y exact, yaw and pitch as hereUrl writes them; its shot\'s page the same place on batch with the hook', () => {
    for (const id of SP7A_POSE_IDS) {
      const pose = sp7aPose(id);
      const link = sp7aLink(id);
      expect(link.startsWith('/?at='), id).toBe(true);
      const url = new URL(link, 'http://127.0.0.1');
      expect(url.hash, id).toBe(profileHash(pose.profile));
      const st = decodeMapState(url.hash.slice(1));
      expect(st.error, id).toBeNull();
      expect(st.state, id).toEqual({ ...DEFAULT_MAP_STATE, profile: pose.profile });
      const q = parseWorldQuery(url.searchParams);
      expect(q.at, id).toEqual({ x: SP7A_AT[id][0], z: SP7A_AT[id][1] });
      expect([q.y, q.yaw, q.pitch], id).toEqual([pose.y, pose.yaw, pose.pitch]);
      expect([q.rd, q.renderer, q.world, q.shot], id).toEqual([SHOT_RD, null, null, false]);
      const here = new URL(hereUrl(pose, null, profileHash(pose.profile)), 'http://127.0.0.1').searchParams;
      expect([url.searchParams.get('yaw'), url.searchParams.get('pitch')], id).toEqual([here.get('yaw'), here.get('pitch')]);
      const shot = new URL(`/${sp7aShotQuery(id)}`, 'http://127.0.0.1');
      const sq = parseWorldQuery(shot.searchParams);
      expect([sq.at, sq.y, sq.yaw, sq.pitch, sq.rd, sq.renderer, shot.searchParams.get('wiTest'), shot.hash], id)
        .toEqual([q.at, q.y, q.yaw, q.pitch, SHOT_RD, 'batch', '1', url.hash]);
    }
  });

  test('--shots writes SP7a\'s review screenshots (one per link, the X-ray, the aquifer slice, Fast beside Fancy), all committed in assets/sp7a at 1400 × 900', () => {
    const kebab = (id: string): string => `review-${id.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}.png`;
    expect(Object.keys(SP7A_SHOTS)).toEqual([...SP7A_POSE_IDS, 'xrayFlooded', 'sliceAquifer', 'fastVsFancy']);
    for (const id of SP7A_POSE_IDS) expect(SP7A_SHOTS[id], id).toBe(kebab(id));
    expect([SP7A_SHOTS.spillSlope, SP7A_SHOTS.xrayFlooded, SP7A_SHOTS.sliceAquifer, SP7A_SHOTS.fastVsFancy])
      .toEqual(['review-spill-slope.png', 'review-xray-flooded.png', 'review-slice-aquifer.png', 'review-fast-vs-fancy.png']);
    for (const name of Object.values(SP7A_SHOTS)) {
      const png = readFileSync(new URL(`../../docs/superpowers/specs/assets/sp7a/${name}`, import.meta.url));
      expect(png.subarray(1, 4).toString('latin1'), name).toBe('PNG');
      expect([png.readUInt32BE(16), png.readUInt32BE(20)], name).toEqual([VIEWPORT.width, VIEWPORT.height]);
    }
    // Fast's and Fancy's halves: each the centre 700 × 900 of its 1400 × 900 frame (rulings P52).
    expect(FAST_FANCY_CLIP).toEqual({ x: 350, y: 0, width: 700, height: 900 });
    expect(SP7A_NIGHT_VISION).toEqual(['floodedUnderSea', 'dryBelowSea', ...WALL_FRONTS]);
    const body = src.slice(src.indexOf('async function waterShots('), src.indexOf('\n}\n', src.indexOf('async function waterShots(')));
    expect(body).toContain('for (const id of SP7A_POSE_IDS) {');
    expect(body).toContain('openCavePage(t, sp7aShotQuery(id), ');
    expect(body).toContain('await caveShot(t, SP7A_SHOTS[id], ');
    expect(body).not.toContain('cavePageQuery(');
    const xray = body.indexOf("openCavePage(t, sp7aShotQuery('floodedUnderSea')");
    expect(xray).toBeGreaterThan(-1);
    expect(body.indexOf("worldKey(p, 'x', SMOKE_KEYS.xray, 88)", xray)).toBeLessThan(body.indexOf('caveShot(t, SP7A_SHOTS.xrayFlooded)'));
    expect(body.indexOf("p.click('#map-caves-slice')")).toBeGreaterThan(body.indexOf('caveShot(t, SP7A_SHOTS.xrayFlooded)'));
    expect(body.indexOf('caveShot(t, SP7A_SHOTS.sliceAquifer)')).toBeGreaterThan(body.indexOf("p.click('#map-caves-slice')"));
    const tiers = body.indexOf("openCavePage(t, sp7aShotQuery('coastFancy')");
    expect(body.indexOf("tierHalf(t, 'fast')", tiers)).toBeLessThan(body.indexOf("tierHalf(t, 'fancy')", tiers));
    expect(body).toContain('t.save(SP7A_SHOTS.fastVsFancy, ');
    expect(src).toContain("clip: { ...FAST_FANCY_CLIP, scale: 1 }");
    // runWater takes them after its checks, with --shots only.
    const run = src.slice(src.indexOf('async function runWater('), src.indexOf('\n}\n', src.indexOf('async function runWater(')));
    expect(run.indexOf('await waterShots(t);')).toBeGreaterThan(run.indexOf('if (t.shots === null) return;'));
    expect(run.indexOf('if (t.shots === null) return;')).toBeGreaterThan(run.indexOf("t.check(t.errors.length === errors0, 'water: no page error'"));
  });

  test('the SP7a spec\'s Exit evidence lists every review link from the committed poses, the fronts with the user\'s Task 47 verdict, and says no truncated spring and no riverMouth was found', () => {
    const spec = readFileSync(new URL('../../docs/superpowers/specs/2026-11-17-sp7a-water-design.md', import.meta.url), 'utf8');
    const head = '### The review links and screenshots (Task 51)';
    const from = spec.indexOf(head);
    expect(from).toBeGreaterThan(0);
    const end = spec.indexOf('\n### ', from + head.length);
    const section = spec.slice(from, end < 0 ? undefined : end);
    const examples = readExamples();
    const num = (v: number): string => String(v).replace('-', '−');
    const voxel = (v: readonly number[]): string => `(${v.map(num).join(', ')})`;
    const poses = SP7A_POSE_IDS.filter((id) => !(WALL_FRONTS as readonly string[]).includes(id)).map((id) => {
      const e = examples.poses[id]!;
      return `| \`${id}\` | ${e.profile} | ${voxel(e.voxel)} | ${e.fall ?? '—'} | ${e.distance.toFixed(1)} | \`${SP7A_SHOTS[id as Sp7aPoseId]}\` | \`${sp7aLink(id)}\` |`;
    });
    expect(section).toContain(`| link | profile | voxel | fall | spawn distance | shot | link |\n|---|---|---|---|---|---|---|\n${poses.join('\n')}\n`);
    const fronts = WALL_FRONTS.map((id) => {
      const e = examples.poses[id]!;
      return `| \`${id}\` | ${e.profile} | ${voxel(e.voxel)}, ${e.dry!.join('+')} | ${e.distance.toFixed(1)} | ${e.regionWaterWall!.toFixed(1)} | \`${SP7A_SHOTS[id]}\` | \`${sp7aLink(id)}\` | ${e.verdict} |`;
    });
    expect(section).toContain(`| link | profile | front voxel, dry side | spawn distance | the region's \`C7.waterWall\` (per km², quick) | shot | link | the user's verdict |\n|---|---|---|---|---|---|---|---|\n${fronts.join('\n')}\n`);
    expect(section).toContain('**`truncatedN`: none.**');
    expect(section).toContain('**`riverMouth`: not found.**');
    expect(section).toContain(examples.head);
  });
});

describe('UI smoke test: SP7b\'s review links, shot sequences and the reveal step (SP7b spec §13.6, D15)', () => {
  type Sp7bFilePose = {
    x: number; y: number; z: number; yaw: number; pitch: number; voxel: [number, number, number]; profile: Sp7aProfile; region: string; distance: number;
    tier: string; head: string; eye?: { x: number; y: number; z: number; yaw: number; pitch: number }; eyeNote?: string;
  };
  /** The committed SP7b review poses (rulings P42: Task 26's riverMouth, Task 32's others, each with its tier and head). */
  const readSp7b = () => JSON.parse(readFileSync(new URL('../../docs/superpowers/specs/assets/sp7b/water.examples.json', import.meta.url), 'utf8')) as {
    id: string; seed: string; source: string; poses: Record<string, Sp7bFilePose>;
  };
  const src = readFileSync(new URL('../tools/uiSmoke.ts', import.meta.url), 'utf8');
  /** The body of the tool's function `name` (to its closing brace at the line start). */
  const body = (name: string): string => {
    const start = src.indexOf(`async function ${name}(`);
    expect(start, name).toBeGreaterThan(-1);
    return src.slice(start, src.indexOf('\n}\n', start));
  };
  /** The reveal manager's idle wait, as the tool names it (`REVEALS_IDLE`). */
  const REVEALS_IDLE_TEXT = 'REVEALS_IDLE';
  /** §13.6's links in order, then R27 item 3's ramp; floodedCeiling's second pose beside it (its pocket is small). */
  const LINKS = [
    'waterfall1', 'waterfall2', 'waterfall3', 'islandFall', 'lavaFall', 'approach1', 'coastFancy1', 'coastFancy2', 'floodedCeiling', 'floodedCeiling2',
    'springNotch', 'riverMouth', 'slopedRamp',
  ];

  test('the committed water.examples.json: P42\'s shape (tier "tool" accepted, rulings R30), §13.6\'s links in order; SP7a\'s falls and eyes copied; approach1 9 chunks from waterfall1\'s spring column', () => {
    const file = readSp7b();
    expect([file.id, file.seed]).toEqual(['sp7b.water.examples', '42']);
    expect(Object.keys(file.poses)).toEqual(LINKS);
    for (const [id, e] of Object.entries(file.poses)) {
      expect(Object.keys(e).slice(0, 11), id).toEqual(['x', 'y', 'z', 'yaw', 'pitch', 'voxel', 'profile', 'region', 'distance', 'tier', 'head']);
      expect(Object.keys(e).slice(11).every((k) => k === 'eye' || k === 'eyeNote'), id).toBe(true);
      expect(['tool', 'quick', 'full'], id).toContain(e.tier);
      expect(e.head, id).toMatch(/^[0-9a-f]{40}$/);
      expect(e.distance, id).toBeCloseTo(Math.hypot(e.voxel[0] + 0.5, e.voxel[2] + 0.5), 9);
    }
    const sp7a = JSON.parse(readFileSync(new URL('../../docs/superpowers/specs/assets/sp7a/water.examples.json', import.meta.url), 'utf8')) as { poses: Record<string, Record<string, unknown>> };
    for (const id of SP7B_FALLS) {
      const a = sp7a.poses[id]!;
      const b = file.poses[id] as unknown as Record<string, unknown>;
      for (const k of ['x', 'y', 'z', 'yaw', 'pitch', 'voxel', 'profile', 'region', 'distance', 'eye', 'eyeNote']) expect(b[k], `${id}.${k}`).toEqual(a[k]);
    }
    // approach1: the eye's chunk 9 chunks (8.9 … 9.5) from waterfall1's spring column (−653, −114), so outside the default
    // simulation distance's start disc (chunk distance² ≤ ⌊6.5²⌋), facing the fall; its voxel is waterfall1's.
    const ap = file.poses.approach1!;
    expect(ap.voxel).toEqual(file.poses.waterfall1!.voxel);
    const d = Math.hypot(Math.floor(ap.x / 16) - Math.floor(-653 / 16), Math.floor(ap.z / 16) - Math.floor(-114 / 16));
    expect(d).toBeGreaterThanOrEqual(8.9);
    expect(d).toBeLessThanOrEqual(9.5);
    expect(d * d).toBeGreaterThan(Math.floor(6.5 * 6.5));
    const [fx, , fz] = lookVector(ap.yaw, ap.pitch);
    expect(fx * (-653 - ap.x) + fz * (-114 - ap.z)).toBeGreaterThan(0.9 * Math.hypot(-653 - ap.x, -114 - ap.z) * Math.hypot(fx, fz));
    // The coast links at the user's screenshots' eyes with Task 24's yaw and pitch (rulings P44, R27 item 2).
    expect(['x', 'y', 'z', 'yaw', 'pitch'].map((k) => (file.poses.coastFancy1 as unknown as Record<string, number>)[k])).toEqual([432.8, 72.7, 13.3, 90, -65]);
    expect(['x', 'y', 'z', 'yaw', 'pitch'].map((k) => (file.poses.coastFancy2 as unknown as Record<string, number>)[k])).toEqual([209.2, 65.6, -76.3, 290, -20]);
    // springNotch's eye 8 blocks out from its notch, on the outlet's axis.
    const sn = file.poses.springNotch!;
    expect(Math.abs(sn.x - (sn.voxel[0] + 0.5))).toBe(8.5);
    expect(sn.z).toBe(sn.voxel[2]);
    expect(file.poses.floodedCeiling2!.voxel).toEqual(file.poses.floodedCeiling!.voxel);
  });

  test('SP7B_POSES mirror the committed poses (x, y, z, yaw, pitch, profile) and SP7B_EYES their eyes; a link opens at its eye where one is recorded (rulings P43)', () => {
    const file = readSp7b();
    expect(SP7B_POSE_IDS).toEqual(LINKS);
    for (const id of SP7B_POSE_IDS) {
      const e = file.poses[id]!;
      expect(SP7B_POSES[id], id).toEqual({ x: e.x, y: e.y, z: e.z, yaw: e.yaw, pitch: e.pitch, profile: e.profile });
      expect((SP7B_EYES as Partial<Record<Sp7bPoseId, unknown>>)[id], id).toEqual(e.eye);
      const { at: _at, ...opened } = sp7bPose(id);
      expect(opened, id).toEqual({ ...SP7B_POSES[id], ...e.eye });
    }
    expect(Object.keys(SP7B_EYES)).toEqual(['waterfall1', 'lavaFall', 'riverMouth']);
    // riverMouth keeps Task 26's computed pose (spec §10 item 3) and its tier and head; the link opens at Task 32's eye.
    expect(file.poses.riverMouth!.head).toBe('e0384dd74c0e9454475fb526003f750bf62c0284');
    expect(file.poses.riverMouth!.eyeNote).toMatch(/^the computed eye \(17 above the mouth's west end \(63, 63, 447\), pitch -60\) frames mostly open sea; /);
  });

  test('each SP7b link\'s `at` is SP7A_AT\'s corner of its eye\'s voxel on its own profile\'s generator (terrainSolidAt)', () => {
    expect(Object.keys(SP7B_AT)).toEqual([...SP7B_POSE_IDS]);
    const dcs = new Map<Sp7aProfile, ReturnType<typeof createDensityContext>>();
    const densityOf = (profile: Sp7aProfile) => {
      let dc = dcs.get(profile);
      if (dc === undefined) dcs.set(profile, dc = createDensityContext(createGenContext(seedFromInput('42'), resolveProfile(profile))));
      return dc;
    };
    for (const id of SP7B_POSE_IDS) {
      const pose = sp7bPose(id);
      const dc = densityOf(pose.profile);
      const solid = (x: number, y: number, z: number): boolean => terrainSolidAt(aquiferOf(dc.ctx), dc, x, y, z);
      const [vx, vy, vz] = [Math.floor(pose.x), Math.floor(pose.y), Math.floor(pose.z)];
      expect(solid(vx, vy, vz), `${id}: its eye's voxel is open`).toBe(false);
      const [fx, , fz] = lookVector(pose.yaw, 0);
      const corners: Array<[number, number]> = [[vx, vz], [vx + 1, vz], [vx, vz + 1], [vx + 1, vz + 1]];
      const solids = corners.map(([ax, az]) => ([[-1, -1], [0, -1], [-1, 0], [0, 0]] as const)
        .filter(([dx, dz]) => solid(ax + dx, vy, az + dz))
        .map(([dx, dz]) => [dx + 0.5, dz + 0.5] as const));
      const clear = solids.findIndex((s) => s.length === 0);
      const k = clear >= 0 ? clear : solids.findIndex((s) => s.every(([ox, oz]) => ox * fx + oz * fz < -1e-9));
      expect(k, `${id}: a corner of its eye's voxel`).toBeGreaterThanOrEqual(0);
      expect(SP7B_AT[id], id).toEqual(corners[k]);
      expect(pose.at, id).toEqual(SP7B_AT[id]);
    }
  });

  test('a review link opens seed 42 on the pose\'s profile in flight at RD 12 (`/?at=x,z&y=…&yaw=…&pitch=…&rd=12#<hash>`); its shot\'s page the same place on batch with the hook, in the capture mode', () => {
    for (const id of SP7B_POSE_IDS) {
      const pose = sp7bPose(id);
      const link = sp7bLink(id);
      expect(link, id).toMatch(/^\/\?at=-?\d+,-?\d+&y=-?[\d.]+&yaw=[\d.]+&pitch=-?[\d.]+&rd=12#/);
      const url = new URL(link, 'http://127.0.0.1');
      expect(url.hash, id).toBe(profileHash(pose.profile));
      expect(decodeMapState(url.hash.slice(1)).state, id).toEqual({ ...DEFAULT_MAP_STATE, profile: pose.profile });
      const q = parseWorldQuery(url.searchParams);
      expect(q.at, id).toEqual({ x: SP7B_AT[id][0], z: SP7B_AT[id][1] });
      expect([q.y, q.yaw, q.pitch, q.rd, q.renderer, q.world, q.shot], id).toEqual([pose.y, pose.yaw, pose.pitch, SHOT_RD, null, null, false]);
      const here = new URL(hereUrl(pose, null, profileHash(pose.profile)), 'http://127.0.0.1').searchParams;
      expect([url.searchParams.get('yaw'), url.searchParams.get('pitch')], id).toEqual([here.get('yaw'), here.get('pitch')]);
      const shot = new URL(`/${sp7bShotQuery(id)}`, 'http://127.0.0.1');
      const sq = parseWorldQuery(shot.searchParams);
      expect([sq.at, sq.y, sq.yaw, sq.pitch, sq.rd, sq.renderer, sq.shot, shot.searchParams.get('wiTest'), shot.hash], id)
        .toEqual([q.at, q.y, q.yaw, q.pitch, SHOT_RD, 'batch', true, '1', url.hash]);
    }
  });

  test('--shots writes SP7b\'s sequences and shots (spec §13.6): falls at 0, 2, 5 and 12 s (lavaFall 0, 15, 40, 70), springNotch also at 0 and 2 s, Fast and Fancy at the coast links, the flooded cave and the notch; each PNG committed in assets/sp7b at 1400 × 900', () => {
    expect(SP7B_FALLS).toEqual(['waterfall1', 'waterfall2', 'waterfall3', 'islandFall', 'lavaFall']);
    expect(SP7B_TIERS).toEqual(['coastFancy1', 'coastFancy2', 'floodedCeiling', 'floodedCeiling2', 'springNotch']);
    expect(SP7B_NIGHT_VISION).toEqual(['floodedCeiling', 'floodedCeiling2']);
    expect(shotTimes('waterfall1')).toEqual([0, 2, 5, 12]);
    expect(shotTimes('lavaFall')).toEqual([0, 15, 40, 70]);
    expect(shotTimes('springNotch')).toEqual([0, 2]);
    expect(shotTimes('riverMouth')).toEqual([]);
    expect([sp7bShotFile('lavaFall', 15, null), sp7bShotFile('coastFancy1', null, 'fast'), sp7bShotFile('riverMouth', null, null)])
      .toEqual(['review-lava-fall-15s.png', 'review-coast-fancy1-fast.png', 'review-river-mouth.png']);
    expect(SP7B_SHOTS.map((s) => s.file)).toEqual([
      ...['waterfall1', 'waterfall2', 'waterfall3', 'island-fall'].flatMap((k) => [0, 2, 5, 12].map((t) => `review-${k}-${t}s.png`)),
      ...[0, 15, 40, 70].map((t) => `review-lava-fall-${t}s.png`),
      'review-approach1.png',
      ...['coast-fancy1', 'coast-fancy2', 'flooded-ceiling', 'flooded-ceiling2'].flatMap((k) => [`review-${k}-fast.png`, `review-${k}-fancy.png`]),
      'review-spring-notch-0s.png', 'review-spring-notch-2s.png', 'review-spring-notch-fast.png', 'review-spring-notch-fancy.png',
      'review-river-mouth.png', 'review-sloped-ramp.png',
    ]);
    for (const { file } of SP7B_SHOTS) {
      const png = readFileSync(new URL(`../../docs/superpowers/specs/assets/sp7b/${file}`, import.meta.url));
      expect(png.subarray(1, 4).toString('latin1'), file).toBe('PNG');
      expect([png.readUInt32BE(16), png.readUInt32BE(20)], file).toEqual([VIEWPORT.width, VIEWPORT.height]);
    }
    // runReveal takes them after its checks, with --shots only; each sequence on the wall clock from the lift (rulings P45).
    const run = body('runReveal');
    expect(run.indexOf('await revealShots(t);')).toBeGreaterThan(run.indexOf('if (t.shots === null) return;'));
    const shots = body('revealShots');
    expect(shots).toContain('for (const id of SP7B_POSE_IDS) {');
    expect(shots).toContain('sp7bShotQuery(id)');
    expect(shots).toContain('shotTimes(id)');
    expect(shots).toContain(REVEALS_IDLE_TEXT);
    expect(shots.indexOf("'__wiTest.revealActive() > 0'")).toBeLessThan(shots.indexOf(`holds(t, ${REVEALS_IDLE_TEXT}`));
    expect(REVEAL_START_MS).toBe(3000);
    // Every shot stores its tier, Fancy (the default) unless a tier's shot, and the stored tier is put back exactly, an
    // absent one deleted (R38 M3).
    expect(shots).not.toContain('storeShotSettings(p, night, null)');
    expect(shots).toContain("storeShotSettings(p, night, 'fancy')");
    expect(shots).toContain("storeShotSettings(p, night, s.tier ?? 'fancy')");
    expect(shots).toContain("stored.water === null ? 'delete s.water;'");
    // Each sequence frame requested at most SHOT_LATE_MAX_S after its time, read before the capture (R38 M7).
    expect(SHOT_LATE_MAX_S).toBe(1.5);
    expect(shots).toContain('late <= SHOT_LATE_MAX_S');
    expect(shots.indexOf('const late = ')).toBeGreaterThan(shots.indexOf('await dismissSlow(p);'));
    expect(shots.indexOf('const late = ')).toBeLessThan(shots.indexOf("p.cdp.send('Page.captureScreenshot'"));
  });

  test('the reveal step\'s Simulation distance checks are the page\'s: the start screen offers 2 … the stored RD (16 with none), the world page 2 … its RD (RD 8 → 2 … 8, RD 6 → 2 … 6), "Default (n)" first valued 6 (spec §8, §19)', () => {
    expect([SIM_SETTING.min, SIM_SETTING.defaultSim, SIM_SETTING.rdMax]).toEqual([SIM_MIN, SETTINGS_DEFAULTS.simDistance, RD_MAX]);
    expect(simOptions(8)).toEqual({ values: ['6', '2', '3', '4', '5', '6', '7', '8'], labels: ['Default (6)', '2', '3', '4', '5', '6', '7', '8'] });
    expect(simOptions(4).labels[0]).toBe('Default (4)');
    expect([startSimBound(null), startSimBound(8), startSimBound(12)]).toEqual([16, 8, 12]);
    expect([REVEAL_RD, REVEAL_RD_LOWER, REVEAL_SIM_LOW]).toEqual([8, 6, 2]);
    expect(REVEAL_RD_LOWER).toBeGreaterThanOrEqual(RD_MIN);
    const read = (o: { rd: number | null; rdMax: number | null; defaultRd: number | null }) => {
      const dom = installDom();
      try {
        mountSettingsPanel(dom.body as unknown as HTMLElement, {
          settings: { ...SETTINGS_DEFAULTS, rd: o.rd }, onSettings: () => undefined, rdMax: o.rdMax, defaultRd: o.defaultRd, onClose: () => undefined,
        });
        const select = dom.el(SIM_SETTING.id);
        const row = dom.el('settings-graphics').children.find((r) => r.querySelector(`#${SIM_SETTING.id}`) !== null)!;
        expect(dom.el(SIM_SETTING.rdId).tagName).toBe('SELECT');
        return {
          label: row.querySelectorAll('span').filter((sp) => sp.className === 'help-setting-label').map((sp) => sp.textContent)[0],
          values: select.options.map((x) => x.value), labels: select.options.map((x) => x.textContent), value: select.value,
        };
      } finally {
        vi.unstubAllGlobals();
      }
    };
    // The start screen (`worldsMenu.ts`: rdMax and defaultRd null), with no RD stored and with one.
    for (const rd of [null, 8, 12]) {
      const r = read({ rd, rdMax: null, defaultRd: null });
      expect({ ...r, value: undefined }, String(rd)).toEqual({ label: SIM_SETTING.label, ...simOptions(startSimBound(rd)), value: undefined });
      expect(r.value).toBe('6');
    }
    // The world page at ?rd=8 (the RD in force shown) and at RD 6.
    for (const rd of [REVEAL_RD, REVEAL_RD_LOWER]) expect(read({ rd, rdMax: RD_MAX, defaultRd: 8 }), String(rd)).toMatchObject({ label: SIM_SETTING.label, ...simOptions(rd) });
    // The step: the start screen's row first, then the world page's; the sims through the select, live (no reload).
    const step = body('revealSettingsChecks');
    expect(step.indexOf("p.click('#start-settings')")).toBeLessThan(step.indexOf('simLiveQuery()'));
    expect(step).toContain('startSimBound(');
    expect(step).toContain(`p.choose(\`#\${SIM_SETTING.rdId}\`, String(REVEAL_RD_LOWER))`);
    expect(step).not.toContain('p.reload(');
    // Sim 2 is stored inside the try, so its finally restores the stored values whatever throws after it (R38 M2).
    const choose = step.indexOf('p.choose(`#${SIM_SETTING.id}`, String(REVEAL_SIM_LOW))');
    expect(choose).toBeGreaterThan(0);
    expect(step.indexOf('try {')).toBeLessThan(choose);
  });

  test('the reveal step reads waterfall1\'s fall from its link\'s eye (rulings P43): the pixel column under the outlet, dry on the first frame after the lift and water once the reveals ended (rulings P45); the opened world\'s check (rulings R22)', () => {
    // The projection, at the field of view it is given: the view's centre ray lands on the viewport's centre, a point
    // behind the eye nowhere, and a point fov/2 above the axis on the viewport's top edge, at the default 70 and at the
    // 80 that settings-world leaves stored for every later page (Task 32 review I1).
    const pose = { x: 0, y: 0, z: 0, yaw: 30, pitch: -10 };
    const [fx, fy, fz] = lookVector(pose.yaw, pose.pitch);
    const round = (v: readonly number[] | null): number[] | null => v === null ? null : v.map((c) => Math.round(c * 1e6) / 1e6);
    for (const fov of [SETTINGS_DEFAULTS.fov, SETTINGS_FOV]) {
      expect(round(projectPoint(pose, [10 * fx, 10 * fy, 10 * fz], fov)), String(fov)).toEqual([VIEWPORT.width / 2, VIEWPORT.height / 2]);
      expect(projectPoint(pose, [-10 * fx, -10 * fy, -10 * fz], fov)).toBeNull();
      const up = Math.tan((fov * Math.PI) / 360);
      expect(round(projectPoint({ x: 0, y: 0, z: 0, yaw: 0, pitch: 0 }, [0, 10 * up, -10], fov)), String(fov)).toEqual([VIEWPORT.width / 2, 0]);
    }
    // The column read follows the field of view: at 80 its rows sit lower than at 70 (above the centre they come nearer it).
    expect(fallPixels(SETTINGS_FOV)).not.toEqual(fallPixels(SETTINGS_DEFAULTS.fov));
    // The column's voxels are open in the generator (the fall's), up to the outlet (−653, 105, −113), the spring's voxel
    // (−653, 105, −114) in the rock face behind it; and the column in view.
    const dc = createDensityContext(createGenContext(seedFromInput('42'), resolveProfile('amplified')));
    const solid = (x: number, y: number, z: number): boolean => terrainSolidAt(aquiferOf(dc.ctx), dc, x, y, z);
    for (let y = FALL_COLUMN.yBottom; y <= FALL_COLUMN.yTop + 3; y++) expect(solid(FALL_COLUMN.x, y, FALL_COLUMN.z), String(y)).toBe(false);
    expect(solid(FALL_COLUMN.x, FALL_COLUMN.yTop + 3, FALL_COLUMN.z - 1)).toBe(true);
    for (const fov of [SETTINGS_DEFAULTS.fov, SETTINGS_FOV]) {
      const px = fallPixels(fov);
      expect(px).toHaveLength((FALL_COLUMN.yTop - FALL_COLUMN.yBottom + 1) * (2 * FALL_HALF_PX + 1));
      for (const [x, y] of px) expect(x >= 0 && x < VIEWPORT.width && y >= 0 && y < VIEWPORT.height, `${fov}: ${x}, ${y}`).toBe(true);
      // The strips beside the column, inside the viewport and clear of the fall (about 26 px wide at its 24 blocks).
      const strips = fallStripPixels(fov);
      expect(strips).toHaveLength(2 * px.length);
      for (const [x, y] of strips) expect(x >= 0 && x < VIEWPORT.width && y >= 0 && y < VIEWPORT.height, `${fov}: ${x}, ${y}`).toBe(true);
    }
    expect(FALL_STRIP_PX - FALL_HALF_PX).toBeGreaterThan(26);
    // A changed pixel: the summed channel change at least FALL_DELTA_MIN (Task 32's frames: dry (146, 172, 203), water
    // (132, 159, 194) in the fogged column at RD 4, 36 summed; at the page's FOV 80 the column's least change 25, the strips' 0).
    expect(pixelChanged([146, 172, 203], [132, 159, 194])).toBe(true);
    expect(pixelChanged([146, 172, 203], [139, 166, 201])).toBe(true);
    expect(pixelChanged([146, 172, 203], [142, 168, 201])).toBe(false);
    expect(FALL_DELTA_MIN).toBe(15);
    expect(FALL_DRY_MAX).toBeLessThan(FALL_WATER_MIN);
    expect(FALL_REVEAL_MS).toBe(60_000);
    const fq = parseWorldQuery(new URL(`/${fallPageQuery()}`, 'http://127.0.0.1').searchParams);
    expect([fq.at, fq.y, fq.yaw, fq.pitch, fq.rd, fq.renderer, fq.shot]).toEqual([{ x: -632, z: -100 }, 99.5, 301.4, -9.5, WORLD_RD, 'batch', true]);
    // The live check's place: its eye's voxel and row open (the corner rule's first corner), in chunk (−34, −2).
    const lq = parseWorldQuery(new URL(`/${simLiveQuery()}`, 'http://127.0.0.1').searchParams);
    expect([lq.at, lq.y, lq.rd, lq.renderer]).toEqual([{ x: SIM_LIVE_POSE.at[0], z: SIM_LIVE_POSE.at[1] }, SIM_LIVE_POSE.y, REVEAL_RD, 'batch']);
    expect(SIM_LIVE_POSE.at).toEqual([Math.floor(SIM_LIVE_POSE.x), Math.floor(SIM_LIVE_POSE.z)]);
    expect([Math.floor(SIM_LIVE_POSE.x / 16), Math.floor(SIM_LIVE_POSE.z / 16)]).toEqual([-34, -2]);
    for (const [dx, dz] of [[-1, -1], [0, -1], [-1, 0], [0, 0]] as const) expect(solid(SIM_LIVE_POSE.at[0] + dx, Math.floor(SIM_LIVE_POSE.y), SIM_LIVE_POSE.at[1] + dz)).toBe(false);
    expect(REVEAL_WORLD).toEqual({ seed: '42', preset: 'amplified' });
    const fall = body('revealFallChecks');
    expect(fall).toContain('fallPageQuery()');
    expect(fall.indexOf('const first = await p.capture();')).toBeGreaterThan(fall.indexOf("pollValue<boolean>(p, 'window.__wiWorld.revealed === true || null'"));
    expect(fall.indexOf('const first = await p.capture();')).toBeLessThan(fall.indexOf(REVEALS_IDLE_TEXT));
    expect(fall.indexOf(REVEALS_IDLE_TEXT)).toBeLessThan(fall.indexOf('const last = await p.capture();'));
    // The page's own field of view read after the lift, and both pixel sets projected at it.
    expect(fall).toContain("const fov = await p.eval<number>('__wiTest.fov()');");
    expect(fall.indexOf("'__wiTest.fov()'")).toBeLessThan(fall.indexOf('changedShare('));
    expect(fall).toContain('changedShare(first, last, fallPixels(fov))');
    expect(fall).toContain('changedShare(first, last, fallStripPixels(fov))');
    expect(fall).not.toMatch(/fall(?:Strip)?Pixels\(\)/);
    const open = body('revealOpenedChecks');
    expect(open).toContain('__wiTest.revealActive()');
    expect(open).toContain("getElementById('loading-screen') === null");
    // Then held at 0 on every frame for SIM_IDLE_MS, so a replay or a capped finish starting frames later fails (R38 M1).
    expect(open).toContain('requestAnimationFrame(f)');
    expect(open).toContain('revealActive() stays 0 for ${SIM_IDLE_MS / 1000} s after the fade');
    expect(open.indexOf('requestAnimationFrame(f)')).toBeGreaterThan(open.indexOf("getElementById('loading-screen') === null"));
  });

  test('the SP7b spec\'s Exit evidence lists every review link, one `/?at=x,z&y=…&yaw=…&pitch=…&rd=12#<hash>` per pose', () => {
    const spec = readFileSync(new URL('../../docs/superpowers/specs/2026-11-28-sp7b-water-reveal-design.md', import.meta.url), 'utf8');
    const head = '### The review links and shot sequences (Task 32)';
    const from = spec.indexOf(head);
    expect(from).toBeGreaterThan(0);
    const end = spec.indexOf('\n### ', from + head.length);
    const section = spec.slice(from, end < 0 ? spec.indexOf('\n## ', from) : end);
    for (const id of SP7B_POSE_IDS) expect(section, id).toContain(`| \`${id}\` | ${SP7B_POSES[id].profile} | \`${sp7bLink(id)}\` |`);
  });
});

describe('UI smoke test: SP7c\'s review links, shot sequences and the sim step (SP7c spec §13.1, §12.4, D14)', () => {
  type Sp7cFilePose = {
    x: number; y: number; z: number; yaw: number; pitch: number; voxel: [number, number, number]; profile: Sp7aProfile; region: string; distance: number;
    tier: string; head: string; action: Array<{ at: [number, number, number]; state: number; fluid: number; afterS: number }>; note: string;
  };
  /** The committed SP7c review poses (Task 45's scratch scan; each with its tier, head and action). */
  const readSp7c = () => JSON.parse(readFileSync(new URL('../../docs/superpowers/specs/assets/sp7c/water.examples.json', import.meta.url), 'utf8')) as {
    id: string; seed: string; source: string; poses: Record<string, Sp7cFilePose>;
  };
  const src = readFileSync(new URL('../tools/uiSmoke.ts', import.meta.url), 'utf8');
  /** The body of the tool's function `name` (to its closing brace at the line start). */
  const body = (name: string): string => {
    const start = src.indexOf(`async function ${name}(`);
    expect(start, name).toBeGreaterThan(-1);
    return src.slice(start, src.indexOf('\n}\n', start));
  };
  /** §13.1's links in order. */
  const LINKS = ['lakeRim', 'springFall', 'floodedCave', 'seaIntoCave', 'bucketPlain', 'seaCave', 'farSeaCave', 'lakeBySea'];

  test('the committed water.examples.json: §13.1\'s links in order, each with its tier, head and action; springFall SP7b\'s waterfall1 eye', () => {
    const file = readSp7c();
    expect([file.id, file.seed]).toEqual(['sp7c.water.examples', '42']);
    expect(Object.keys(file.poses)).toEqual(LINKS);
    for (const [id, e] of Object.entries(file.poses)) {
      expect(Object.keys(e), id).toEqual(['x', 'y', 'z', 'yaw', 'pitch', 'voxel', 'profile', 'region', 'distance', 'tier', 'head', 'action', 'note']);
      expect(['tool', 'quick', 'full'], id).toContain(e.tier);
      expect(e.head, id).toMatch(/^[0-9a-f]{40}$/);
      expect(e.distance, id).toBeCloseTo(Math.hypot(e.voxel[0] + 0.5, e.voxel[2] + 0.5), 9);
      // The action's first edit is at the pose's voxel (none for lakeBySea), at 0 s.
      if (e.action.length > 0) expect([e.action[0]!.at, e.action[0]!.afterS], id).toEqual([e.voxel, 0]);
    }
    expect(file.poses.lakeBySea!.action).toEqual([]);
    // springFall opens at SP7b's waterfall1 eye (its fall re-read at Task 45's head).
    const fall = file.poses.springFall!;
    expect([fall.x, fall.y, fall.z, fall.yaw, fall.pitch]).toEqual([SP7B_EYES.waterfall1.x, SP7B_EYES.waterfall1.y, SP7B_EYES.waterfall1.z, SP7B_EYES.waterfall1.yaw, SP7B_EYES.waterfall1.pitch]);
    // floodedCave opens SP7c's L15 rim (rulings R42), (187, −6, −1); SP7d approval II re-posed L15 (Task 21), not this
    // committed SP7c link.
    expect(file.poses.floodedCave!.voxel).toEqual([187, -6, -1]);
  });

  test('SP7C_POSES and SP7C_ACTIONS mirror the committed poses and actions; the actions\' states and fluids are the registry\'s (air, stone, a full bucket)', () => {
    const file = readSp7c();
    expect(SP7C_POSE_IDS).toEqual(LINKS);
    expect(Object.keys(SP7C_ACTIONS)).toEqual(LINKS);
    for (const id of SP7C_POSE_IDS) {
      const e = file.poses[id]!;
      expect(SP7C_POSES[id], id).toEqual({ x: e.x, y: e.y, z: e.z, yaw: e.yaw, pitch: e.pitch, profile: e.profile });
      expect(SP7C_ACTIONS[id], id).toEqual(e.action);
      const { at: _at, ...opened } = sp7cPose(id);
      expect(opened, id).toEqual(SP7C_POSES[id]);
    }
    expect([SMOKE_STATE.air, SMOKE_STATE.stone]).toEqual([AIR, STONE]);
    expect(SMOKE_FULL_BUCKET).toBe(WATER_SOURCE | FLUID_FINITE);
    const states = SP7C_POSE_IDS.flatMap((id) => SP7C_ACTIONS[id].map((a) => `${a.state}/${a.fluid}`));
    expect(new Set(states)).toEqual(new Set([`${AIR}/0`, `${STONE}/0`, `${AIR}/${SMOKE_FULL_BUCKET}`]));
    expect(SP7C_ACTIONS.springFall.map((a) => [a.state, a.afterS])).toEqual([[STONE, 0], [AIR, 20]]);
    expect(SP7C_ACTIONS.springFall[1]!.at).toEqual(SP7C_ACTIONS.springFall[0]!.at);
  });

  test('each SP7c link\'s `at` is SP7A_AT\'s corner of its eye\'s voxel on its own profile\'s generator (terrainSolidAt)', () => {
    expect(Object.keys(SP7C_AT)).toEqual([...SP7C_POSE_IDS]);
    const dcs = new Map<Sp7aProfile, ReturnType<typeof createDensityContext>>();
    const densityOf = (profile: Sp7aProfile) => {
      let dc = dcs.get(profile);
      if (dc === undefined) dcs.set(profile, dc = createDensityContext(createGenContext(seedFromInput('42'), resolveProfile(profile))));
      return dc;
    };
    for (const id of SP7C_POSE_IDS) {
      const pose = sp7cPose(id);
      const dc = densityOf(pose.profile);
      const solid = (x: number, y: number, z: number): boolean => terrainSolidAt(aquiferOf(dc.ctx), dc, x, y, z);
      const [vx, vy, vz] = [Math.floor(pose.x), Math.floor(pose.y), Math.floor(pose.z)];
      expect(solid(vx, vy, vz), `${id}: its eye's voxel is open`).toBe(false);
      const [fx, , fz] = lookVector(pose.yaw, 0);
      const corners: Array<[number, number]> = [[vx, vz], [vx + 1, vz], [vx, vz + 1], [vx + 1, vz + 1]];
      const solids = corners.map(([ax, az]) => ([[-1, -1], [0, -1], [-1, 0], [0, 0]] as const)
        .filter(([dx, dz]) => solid(ax + dx, vy, az + dz))
        .map(([dx, dz]) => [dx + 0.5, dz + 0.5] as const));
      const clear = solids.findIndex((s) => s.length === 0);
      const k = clear >= 0 ? clear : solids.findIndex((s) => s.every(([ox, oz]) => ox * fx + oz * fz < -1e-9));
      expect(k, `${id}: a corner of its eye's voxel`).toBeGreaterThanOrEqual(0);
      expect(SP7C_AT[id], id).toEqual(corners[k]);
      expect(pose.at, id).toEqual(SP7C_AT[id]);
    }
  });

  test('a review link opens seed 42 on the pose\'s profile in flight at RD 12 (`/?at=x,z&y=…&yaw=…&pitch=…&rd=12#<hash>`); its shot\'s page the same place on batch with the hook, in the capture mode; the sim step\'s page lakeRim\'s at RD 4', () => {
    for (const id of SP7C_POSE_IDS) {
      const pose = sp7cPose(id);
      const link = sp7cLink(id);
      expect(link, id).toMatch(/^\/\?at=-?\d+,-?\d+&y=-?[\d.]+&yaw=[\d.]+&pitch=-?[\d.]+&rd=12#/);
      const url = new URL(link, 'http://127.0.0.1');
      expect(url.hash, id).toBe(profileHash(pose.profile));
      expect(decodeMapState(url.hash.slice(1)).state, id).toEqual({ ...DEFAULT_MAP_STATE, profile: pose.profile });
      const q = parseWorldQuery(url.searchParams);
      expect(q.at, id).toEqual({ x: SP7C_AT[id][0], z: SP7C_AT[id][1] });
      expect([q.y, q.yaw, q.pitch, q.rd, q.renderer, q.world, q.shot], id).toEqual([pose.y, pose.yaw, pose.pitch, SHOT_RD, null, null, false]);
      const here = new URL(hereUrl(pose, null, profileHash(pose.profile)), 'http://127.0.0.1').searchParams;
      expect([url.searchParams.get('yaw'), url.searchParams.get('pitch')], id).toEqual([here.get('yaw'), here.get('pitch')]);
      const shot = new URL(`/${sp7cShotQuery(id)}`, 'http://127.0.0.1');
      const sq = parseWorldQuery(shot.searchParams);
      expect([sq.at, sq.y, sq.yaw, sq.pitch, sq.rd, sq.renderer, sq.shot, shot.searchParams.get('wiTest'), shot.hash], id)
        .toEqual([q.at, q.y, q.yaw, q.pitch, SHOT_RD, 'batch', true, '1', url.hash]);
    }
    const sim = new URL(`/${simStepQuery()}`, 'http://127.0.0.1');
    const s = parseWorldQuery(sim.searchParams);
    expect([s.at, s.y, s.yaw, s.pitch, s.rd, s.renderer, s.shot, sim.searchParams.get('wiTest'), sim.hash])
      .toEqual([{ x: SP7C_AT.lakeRim[0], z: SP7C_AT.lakeRim[1] }, SP7C_POSES.lakeRim.y, SP7C_POSES.lakeRim.yaw, SP7C_POSES.lakeRim.pitch, WORLD_RD, 'batch', false, '1', profileHash('default')]);
  });

  test('SIM_HUD_RE matches the HUD\'s sim line in both forms (the figures; "+n deferred" alone) and neither a bare "sim" nor a malformed one; simLine\'s lines match it', () => {
    expect(SIM_HUD_RE.test('sim 20.0 TPS · tick p95 1.2 ms · 340 upd')).toBe(true);
    expect(SIM_HUD_RE.test('sim 20.0 TPS · tick p95 1.2 ms · 340 upd · +57 deferred')).toBe(true);
    expect(SIM_HUD_RE.test('sim · +57 deferred')).toBe(true);
    expect(SIM_HUD_RE.test('sim')).toBe(false);
    expect(SIM_HUD_RE.test('sim  · +57 deferred')).toBe(false);
    expect(SIM_HUD_RE.test('sim 20 TPS · tick p95 1.2 ms · 340 upd')).toBe(false);
    expect(SIM_HUD_RE.test('edits 3 · sim 20.0 TPS · tick p95 1.2 ms · 340 upd')).toBe(false);
    for (const deferred of [0, 57]) {
      const fig = { tps: 19.96, tickP95Ms: 1.234, updates: 340, deferred };
      expect(SIM_HUD_RE.test(simLine(fig, true)!), String(deferred)).toBe(true);
      expect(simLine(fig, SIM_HUD_FIGURES), String(deferred)).toBe(simLine(fig, true));
    }
    expect(SIM_HUD_RE.test(simLine({ tps: 20, tickP95Ms: 1, updates: 3, deferred: 57 }, false)!)).toBe(true);
    expect(simLine({ tps: 20, tickP95Ms: 1, updates: 3, deferred: 0 }, false)).toBeNull();
    expect(simHudLine('revealed 81\nsim 20.0 TPS · tick p95 1.2 ms · 340 upd\nxyz')).toBe('sim 20.0 TPS · tick p95 1.2 ms · 340 upd');
    expect(simHudLine('revealed 81\nsim')).toBeNull();
  });

  test('the sim step (spec §12.4, §13.1): lakeRim at RD 4, the reveals idle, the rim broken through the hook (\'ok\'), then simTicked() above its start within 15 s and the HUD\'s sim line within 5 s; no page error', () => {
    expect([SIM_TICKED_MS, SIM_HUD_MS]).toEqual([15_000, 5_000]);
    const run = body('runSim');
    expect(run).toContain("t.step(`sim: ${simStepQuery()} (lakeRim broken, a ticked post, the HUD's sim line)`);");
    expect(run.indexOf('await simChecks(t);')).toBeLessThan(run.indexOf("t.check(t.errors.length === errors0, 'sim: no page error'"));
    expect(run.indexOf('await simShots(t);')).toBeGreaterThan(run.indexOf('if (t.shots === null) return;'));
    const checks = body('simChecks');
    expect(checks).toContain('openCavePage(t, simStepQuery(), ');
    const idle = checks.indexOf('holds(t, REVEALS_IDLE, ');
    const before = checks.indexOf("const before = await p.eval<number>('__wiTest.simTicked()');");
    const edit = checks.indexOf("sp7cActions(p, 'lakeRim', { base: await simTicksOf(p)(), skipped: 0 }, 0, Infinity)");
    const ticked = checks.indexOf('`__wiTest.simTicked() > ${before}`');
    const hud = checks.indexOf("await hudOn(t, 'sim');");
    expect([idle, before, edit, ticked, hud].every((i) => i > 0)).toBe(true);
    expect(idle).toBeLessThan(before);
    expect(before).toBeLessThan(edit);
    expect(edit).toBeLessThan(ticked);
    expect(ticked).toBeLessThan(hud);
    expect(checks).toContain('SIM_TICKED_MS');
    expect(checks).toContain('simHudLine(await p.eval<string>(HUD_TEXT))');
    expect(checks).toContain("replies[0] === 'ok'");
    // The step runs last before console, after runReveal.
    expect(src).toContain('  await runReveal(t);\n  await runSim(t);\n}');
  });

  test('--shots writes SP7c\'s sequences (spec §13.1): lakeRim 0, 15, 60, 180 s; springFall 5, 25, 45; seaCave, farSeaCave, floodedCave 0, 60; seaIntoCave, bucketPlain 0, 10; lakeBySea one; each PNG committed in assets/sp7c at 1400 × 900', () => {
    expect(SP7C_SEQUENCES).toEqual({
      lakeRim: [0, 15, 60, 180], seaCave: [0, 60], farSeaCave: [0, 60], springFall: [5, 25, 45], seaIntoCave: [0, 10], floodedCave: [0, 60], bucketPlain: [0, 10],
    });
    expect(SP7C_NIGHT_VISION).toEqual(['floodedCave', 'seaIntoCave', 'seaCave', 'farSeaCave']);
    expect([sp7cShotFile('lakeRim', 15), sp7cShotFile('lakeBySea', null)]).toEqual(['review-lake-rim-15s.png', 'review-lake-by-sea.png']);
    expect(SP7C_SHOTS).toEqual([
      ...[0, 15, 60, 180].map((t) => `review-lake-rim-${t}s.png`), ...[5, 25, 45].map((t) => `review-spring-fall-${t}s.png`),
      ...[0, 60].map((t) => `review-flooded-cave-${t}s.png`), ...[0, 10].map((t) => `review-sea-into-cave-${t}s.png`), ...[0, 10].map((t) => `review-bucket-plain-${t}s.png`),
      ...[0, 60].map((t) => `review-sea-cave-${t}s.png`), ...[0, 60].map((t) => `review-far-sea-cave-${t}s.png`), 'review-lake-by-sea.png',
    ]);
    for (const file of SP7C_SHOTS) {
      const png = readFileSync(new URL(`../../docs/superpowers/specs/assets/sp7c/${file}`, import.meta.url));
      expect(png.subarray(1, 4).toString('latin1'), file).toBe('PNG');
      expect([png.readUInt32BE(16), png.readUInt32BE(20)], file).toEqual([VIEWPORT.width, VIEWPORT.height]);
    }
    const shots = body('simShots');
    expect(shots).toContain('for (const id of SP7C_POSE_IDS) {');
    expect(shots).toContain('openCavePage(t, sp7cShotQuery(id), ');
    expect(shots).toContain("storeShotSettings(p, night, 'fancy')");
    expect(shots.indexOf('holds(t, STREAM_SETTLED, ')).toBeLessThan(shots.indexOf('holds(t, REVEALS_IDLE, '));
    expect(shots.indexOf('holds(t, REVEALS_IDLE, ')).toBeLessThan(shots.indexOf('const sim: SimClockState = { base: await simTicksOf(p)(), skipped: 0 };'));
    // Each action replayed at its afterS after the first and each frame taken on the link's simulated clock (the sim's
    // ticks, not the wall clock: rulings of Task 45's review I-2), at most SHOT_LATE_MAX_S of ticks late or at rest.
    expect(shots).toContain('sp7cActions(p, id, sim, ');
    expect(shots).toContain('const at = await simSecondsAt(simTicksOf(p), sim, s);');
    expect(shots.indexOf('const at = await simSecondsAt(')).toBeLessThan(shots.indexOf("p.cdp.send('Page.captureScreenshot'"));
    // Late on the link's clock, the seconds skipped at rest included (Task 45's review nit: a frame after a rest skip).
    expect(shots).toContain('const lateS = after / SHOT_TPS + sim.skipped - s;');
    expect(shots).toContain('at !== null && (at.rest || lateS <= SHOT_LATE_MAX_S)');
    expect(shots).not.toContain('Date.now() - t0) / 1000 - s');
    expect(body('sp7cActions')).toContain('simSecondsAt(simTicksOf(p), sim, a.afterS)');
    expect(shots).toContain("replies.every((r) => r === 'ok')");
    expect(shots).toContain("stored.water === null ? 'delete s.water;'");
  });

  test('`simSecondsAt` (the review sequences\' clock, spec §13.1): simulated seconds from the sim\'s ticks at SIM_TPS; at rest (no tick for SHOT_QUIET_MS) it jumps to the time waited for and later times count from there; below SHOT_MIN_TPS it gives up (null)', async () => {
    expect([SHOT_TPS, SHOT_QUIET_MS, SHOT_MIN_TPS, SHOT_POLL_MS]).toEqual([SIM_TPS, 20_000, 1, 250]);
    /** A fake page: `ticksAt(ms)` the tick count after ms of the fake wall clock, which only `sleep` advances. */
    const rig = (ticksAt: (ms: number) => number) => {
      let now = 0;
      return { read: async () => ticksAt(now), clock: { now: () => now, sleep: async (ms: number) => { now += ms; } }, at: () => now };
    };
    // 2.5 TPS from tick 1,000 (the first edit): 15 s simulated (300 ticks) take 120 s of wall clock.
    const slow = rig((ms) => 1000 + Math.floor(ms / 400));
    const state: SimClockState = { base: 1000, skipped: 0 };
    expect(await simSecondsAt(slow.read, state, 0, slow.clock)).toEqual({ ticks: 0, rest: false });
    expect(await simSecondsAt(slow.read, state, 15, slow.clock)).toEqual({ ticks: 300, rest: false });
    expect(slow.at()).toBe(120_000);
    // The water comes to rest at tick 60 (3 s): the wait for 10 s ends SHOT_QUIET_MS after the last tick, the clock
    // jumps to 10 s, and 12 s then needs 40 more ticks once the water moves again (an edit at 10 s).
    let moving = false;
    const rest = rig((ms) => (moving ? 60 + Math.floor((ms - 100_000) / 50) : Math.min(60, Math.floor(ms / 50))));
    const r: SimClockState = { base: 0, skipped: 0 };
    expect(await simSecondsAt(rest.read, r, 10, rest.clock)).toEqual({ ticks: 60, rest: true });
    expect(rest.at()).toBe(3000 + SHOT_QUIET_MS);
    expect(r.skipped).toBe(7);
    moving = true;
    rest.clock.sleep(100_000 - rest.at());
    expect(await simSecondsAt(rest.read, r, 12, rest.clock)).toEqual({ ticks: 100, rest: false });
    // Ticks crawling below SHOT_MIN_TPS (one every 2.5 s, never quiet for 20 s): 1 s owed (20 ticks, 50 s at this pace)
    // gives up after SHOT_QUIET_MS + 20 s.
    const crawl = rig((ms) => Math.floor(ms / 2500));
    expect(await simSecondsAt(crawl.read, { base: 0, skipped: 0 }, 1, crawl.clock)).toBeNull();
    expect(crawl.at()).toBeGreaterThan(SHOT_QUIET_MS + 20_000);
    expect(crawl.at()).toBeLessThanOrEqual(SHOT_QUIET_MS + 20_000 + SHOT_POLL_MS);
  });

  test('the SP7c spec\'s Measurements list every review link, one `/?at=x,z&y=…&yaw=…&pitch=…&rd=12#<hash>` per pose with its action, how lakeRim was chosen and cut-line item 2\'s outcome', () => {
    const spec = readFileSync(new URL('../../docs/superpowers/specs/2026-12-04-sp7c-water-sim-design.md', import.meta.url), 'utf8');
    const head = '**The review links (Task 45, §13.1, D14).**';
    const from = spec.indexOf(head);
    expect(from).toBeGreaterThan(spec.indexOf('### Measurements (Tasks 36-46)'));
    const section = spec.slice(from, spec.indexOf('\n## ', from));
    const num = (v: number): string => String(v).replace('-', '−');
    const what = (a: Sp7cAction): string => `${a.state === STONE ? 'stone' : a.fluid === SMOKE_FULL_BUCKET ? 'a full bucket (144)' : 'air'} at (${a.at.map(num).join(', ')}), ${a.afterS} s`;
    for (const id of SP7C_POSE_IDS) {
      const action = SP7C_ACTIONS[id].length === 0 ? 'none' : SP7C_ACTIONS[id].map(what).join('; ');
      expect(section, id).toContain(`| \`${id}\` | ${SP7C_POSES[id].profile} | \`${sp7cLink(id)}\` | ${action} |`);
    }
    expect(section).toContain('**Cut-line item 2:');
    expect(section).toContain('`lakeRim`');
  });
});

describe('SP7d\'s review links (SP7d spec §12.1)', () => {
  type Sp7dFilePose = {
    x: number; y: number; z: number; yaw: number; pitch: number; voxel: [number, number, number]; profile: Sp7aProfile; region: string; distance: number;
    tier: string; head: string; action: Array<{ at: [number, number, number]; state: number; fluid: number; afterS: number; take?: true }>;
    class: 'finite' | 'permanent'; voxels: number; fits: boolean; note: string;
  };
  /** The committed SP7d review poses (Task 24's scratch scans; each with its tier, head, action and body). */
  const readSp7d = () => JSON.parse(readFileSync(new URL('../../docs/superpowers/specs/assets/sp7d/water.examples.json', import.meta.url), 'utf8')) as {
    id: string; seed: string; source: string; poses: Record<string, Sp7dFilePose>;
  };
  const src = readFileSync(new URL('../tools/uiSmoke.ts', import.meta.url), 'utf8');
  /** The body of the tool's function `name` (to its closing brace at the line start). */
  const body = (name: string): string => {
    const start = src.indexOf(`async function ${name}(`);
    expect(start, name).toBeGreaterThan(-1);
    return src.slice(start, src.indexOf('\n}\n', start));
  };
  /** The plan's links in order. */
  const LINKS: readonly Sp7dPoseId[] = ['smallCave', 'floodedCave', 'springFall', 'farSeaCave', 'bucketPlain', 'lakeRim', 'lakeBySea'];

  test('SP7D_POSES and SP7D_ACTIONS mirror the committed poses and actions', () => {
    const file = readSp7d();
    expect([file.id, file.seed]).toEqual(['sp7d.water.examples', '42']);
    expect(SP7D_POSE_IDS).toEqual(LINKS);
    expect(Object.keys(file.poses)).toEqual(LINKS);
    expect(Object.keys(SP7D_ACTIONS)).toEqual(LINKS);
    for (const id of SP7D_POSE_IDS) {
      const e = file.poses[id]!;
      expect(Object.keys(e), id).toEqual(['x', 'y', 'z', 'yaw', 'pitch', 'voxel', 'profile', 'region', 'distance', 'tier', 'head', 'action', 'class', 'voxels', 'fits', 'note']);
      expect(['tool', 'quick', 'full'], id).toContain(e.tier);
      expect(e.head, id).toMatch(/^[0-9a-f]{40}$/);
      expect(e.distance, id).toBeCloseTo(Math.hypot(e.voxel[0] + 0.5, e.voxel[2] + 0.5), 9);
      expect(SP7D_POSES[id], id).toEqual({ x: e.x, y: e.y, z: e.z, yaw: e.yaw, pitch: e.pitch, profile: e.profile });
      expect(SP7D_ACTIONS[id], id).toEqual(e.action);
      const { at: _at, ...opened } = sp7dPose(id);
      expect(opened, id).toEqual(SP7D_POSES[id]);
      // The action's first edit is at the pose's voxel (none for lakeBySea), at 0 s.
      if (e.action.length > 0) expect([e.action[0]!.at, e.action[0]!.afterS], id).toEqual([e.voxel, 0]);
    }
    // Every link SP7d re-uses opens SP7c's pose; every body but smallCave's and lakeRim's pond reads permanent now.
    for (const id of ['floodedCave', 'springFall', 'farSeaCave', 'bucketPlain', 'lakeRim', 'lakeBySea'] as const) expect(SP7D_POSES[id], id).toEqual(SP7C_POSES[id]);
    expect(LINKS.map((id) => file.poses[id]!.class)).toEqual(['finite', 'permanent', 'permanent', 'permanent', 'permanent', 'finite', 'permanent']);
    const states = SP7D_POSE_IDS.flatMap((id) => SP7D_ACTIONS[id].map((a) => `${a.state}/${a.fluid}`));
    expect(new Set(states)).toEqual(new Set([`${AIR}/0`, `${STONE}/0`, `${AIR}/${SMOKE_FULL_BUCKET}`]));
    // springFall: SP7c's two edits, plus a stone into the cut fall's column at 2 s.
    expect(SP7D_ACTIONS.springFall.map((a) => [a.state, a.afterS])).toEqual([[STONE, 0], [STONE, 2], [AIR, 20]]);
    expect([SP7D_ACTIONS.springFall[0]!.at, SP7D_ACTIONS.springFall[2]!.at]).toEqual([SP7C_ACTIONS.springFall[0]!.at, SP7C_ACTIONS.springFall[1]!.at]);
    expect([SP7D_ACTIONS.springFall[1]!.at[0], SP7D_ACTIONS.springFall[1]!.at[2]]).toEqual([SP7C_ACTIONS.springFall[0]!.at[0], SP7C_ACTIONS.springFall[0]!.at[2]]);
  });

  test('smallCave is a closed finite body of 200-1,000 voxels that fits R-A′ (the scan\'s record)', () => {
    const e = readSp7d().poses.smallCave!;
    expect(e.voxels).toBeGreaterThanOrEqual(200);
    expect(e.voxels).toBeLessThanOrEqual(1000);
    expect([e.fits, e.class]).toEqual([true, 'finite']);
    expect(SP7D_ACTIONS.smallCave).toEqual([{ at: e.voxel, state: AIR, fluid: 0, afterS: 0 }]);
  });

  test('bucketPlain places, takes, and takes on the big lake', () => {
    expect(SP7D_ACTIONS.bucketPlain.map((a) => [a.afterS, a.take === true])).toEqual([[0, false], [15, true], [16, true]]);
    const [place, take, lake] = SP7D_ACTIONS.bucketPlain as readonly [Sp7dAction, Sp7dAction, Sp7dAction];
    expect(place.fluid).toBe(SMOKE_FULL_BUCKET);
    // The take at the voxel the bucket was poured into; the lake's take at SP7c's lake voxel, its body permanent.
    expect(take.at).toEqual(place.at);
    expect([take.state, take.fluid, lake.state, lake.fluid]).toEqual([AIR, 0, AIR, 0]);
    expect(lake.at).toEqual(SP7C_ACTIONS.bucketPlain[1]!.at);
    expect(readSp7d().poses.bucketPlain!.voxels).toBeGreaterThan(1000);
    expect(SP7D_POSE_IDS.filter((id) => SP7D_ACTIONS[id].some((a) => a.take === true))).toEqual(['bucketPlain']);
  });

  test('each SP7d link\'s `at` is SP7A_AT\'s corner of its eye\'s voxel on its own profile\'s generator (terrainSolidAt)', () => {
    expect(Object.keys(SP7D_AT)).toEqual([...SP7D_POSE_IDS]);
    const dcs = new Map<Sp7aProfile, ReturnType<typeof createDensityContext>>();
    const densityOf = (profile: Sp7aProfile) => {
      let dc = dcs.get(profile);
      if (dc === undefined) dcs.set(profile, dc = createDensityContext(createGenContext(seedFromInput('42'), resolveProfile(profile))));
      return dc;
    };
    for (const id of SP7D_POSE_IDS) {
      const pose = sp7dPose(id);
      const dc = densityOf(pose.profile);
      const solid = (x: number, y: number, z: number): boolean => terrainSolidAt(aquiferOf(dc.ctx), dc, x, y, z);
      const [vx, vy, vz] = [Math.floor(pose.x), Math.floor(pose.y), Math.floor(pose.z)];
      expect(solid(vx, vy, vz), `${id}: its eye's voxel is open`).toBe(false);
      const [fx, , fz] = lookVector(pose.yaw, 0);
      const corners: Array<[number, number]> = [[vx, vz], [vx + 1, vz], [vx, vz + 1], [vx + 1, vz + 1]];
      const solids = corners.map(([ax, az]) => ([[-1, -1], [0, -1], [-1, 0], [0, 0]] as const)
        .filter(([dx, dz]) => solid(ax + dx, vy, az + dz))
        .map(([dx, dz]) => [dx + 0.5, dz + 0.5] as const));
      const clear = solids.findIndex((s) => s.length === 0);
      const k = clear >= 0 ? clear : solids.findIndex((s) => s.every(([ox, oz]) => ox * fx + oz * fz < -1e-9));
      expect(k, `${id}: a corner of its eye's voxel`).toBeGreaterThanOrEqual(0);
      expect(SP7D_AT[id], id).toEqual(corners[k]);
      expect(pose.at, id).toEqual(SP7D_AT[id]);
    }
  });

  test('an SP7d link opens seed 42 on the pose\'s profile in flight at RD 12 (`/?at=x,z&y=…&yaw=…&pitch=…&rd=12#<hash>`); its shot\'s page the same place on batch with the hook, in the capture mode', () => {
    for (const id of SP7D_POSE_IDS) {
      const pose = sp7dPose(id);
      const link = sp7dLink(id);
      expect(link, id).toMatch(/^\/\?at=-?\d+,-?\d+&y=-?[\d.]+&yaw=[\d.]+&pitch=-?[\d.]+&rd=12#/);
      const url = new URL(link, 'http://127.0.0.1');
      expect(url.hash, id).toBe(profileHash(pose.profile));
      expect(decodeMapState(url.hash.slice(1)).state, id).toEqual({ ...DEFAULT_MAP_STATE, profile: pose.profile });
      const q = parseWorldQuery(url.searchParams);
      expect(q.at, id).toEqual({ x: SP7D_AT[id][0], z: SP7D_AT[id][1] });
      expect([q.y, q.yaw, q.pitch, q.rd, q.renderer, q.world, q.shot], id).toEqual([pose.y, pose.yaw, pose.pitch, SHOT_RD, null, null, false]);
      const here = new URL(hereUrl(pose, null, profileHash(pose.profile)), 'http://127.0.0.1').searchParams;
      expect([url.searchParams.get('yaw'), url.searchParams.get('pitch')], id).toEqual([here.get('yaw'), here.get('pitch')]);
      const shot = new URL(`/${sp7dShotQuery(id)}`, 'http://127.0.0.1');
      const sq = parseWorldQuery(shot.searchParams);
      expect([sq.at, sq.y, sq.yaw, sq.pitch, sq.rd, sq.renderer, sq.shot, shot.searchParams.get('wiTest'), shot.hash], id)
        .toEqual([q.at, q.y, q.yaw, q.pitch, SHOT_RD, 'batch', true, '1', url.hash]);
    }
    // The links SP7d re-uses open where SP7c's do.
    for (const id of ['floodedCave', 'springFall', 'farSeaCave', 'bucketPlain', 'lakeRim', 'lakeBySea'] as const) expect(sp7dLink(id), id).toBe(sp7cLink(id));
  });

  test('--shots writes SP7d\'s sequences (spec §12.1; smallCave\'s per rulings R34): smallCave 0, 60, 120 s; floodedCave 0, 30; springFall 5, 25, 45; farSeaCave 0, 60; bucketPlain 0, 10, 20; lakeRim 0, 60; lakeBySea one; each PNG committed in assets/sp7d at 1400 × 900', () => {
    expect(SP7D_SEQUENCES).toEqual({
      smallCave: [0, 60, 120], floodedCave: [0, 30], springFall: [5, 25, 45], farSeaCave: [0, 60], bucketPlain: [0, 10, 20], lakeRim: [0, 60],
    });
    expect(SP7D_NIGHT_VISION).toEqual(['smallCave', 'floodedCave', 'farSeaCave']);
    expect([sp7dShotFile('smallCave', 60), sp7dShotFile('lakeBySea', null)]).toEqual(['review-small-cave-60s.png', 'review-lake-by-sea.png']);
    expect(SP7D_SHOTS).toEqual([
      ...[0, 60, 120].map((t) => `review-small-cave-${t}s.png`), ...[0, 30].map((t) => `review-flooded-cave-${t}s.png`),
      ...[5, 25, 45].map((t) => `review-spring-fall-${t}s.png`), ...[0, 60].map((t) => `review-far-sea-cave-${t}s.png`),
      ...[0, 10, 20].map((t) => `review-bucket-plain-${t}s.png`), ...[0, 60].map((t) => `review-lake-rim-${t}s.png`), 'review-lake-by-sea.png',
    ]);
    for (const file of SP7D_SHOTS) {
      const png = readFileSync(new URL(`../../docs/superpowers/specs/assets/sp7d/${file}`, import.meta.url));
      expect(png.subarray(1, 4).toString('latin1'), file).toBe('PNG');
      expect([png.readUInt32BE(16), png.readUInt32BE(20)], file).toEqual([VIEWPORT.width, VIEWPORT.height]);
    }
    // SP7d's set through `linkShots` (SP7f's plan: one body for SP7d's and SP7f's sets).
    expect(src).toContain('label: \'SP7d shots\', ids: SP7D_POSE_IDS, query: sp7dShotQuery, actions: SP7D_ACTIONS, sequences: SP7D_SEQUENCES,');
    expect(src).toContain('nightVision: SP7D_NIGHT_VISION, file: sp7dShotFile, revealsIdleMs: REVEALS_IDLE_MS,');
    const shots = body('linkShots<Id extends string>');
    expect(shots).toContain('for (const id of set.ids) {');
    expect(shots).toContain('openCavePage(t, set.query(id), ');
    expect(shots).toContain("storeShotSettings(p, night, 'fancy')");
    expect(shots.indexOf('holds(t, STREAM_SETTLED, ')).toBeLessThan(shots.indexOf('holds(t, REVEALS_IDLE, '));
    expect(shots.indexOf('holds(t, REVEALS_IDLE, ')).toBeLessThan(shots.indexOf('const sim: SimClockState = { base: await simTicksOf(p)(), skipped: 0 };'));
    expect(shots).toContain('linkActions(p, actions, sim, ');
    expect(shots).toContain('const at = await simSecondsAt(simTicksOf(p), sim, s);');
    expect(shots).toContain('const lateS = after / SHOT_TPS + sim.skipped - s;');
    expect(shots).toContain('at !== null && (at.rest || lateS <= SHOT_LATE_MAX_S)');
    // The replies checked against 'ok', the lake's take against 'permanent' (sp7dReplies).
    expect(shots).toContain('const expected = sp7dReplies(actions);');
    expect(src).toContain("return poured.has(key) ? 'ok' : 'permanent';");
    // A take replayed through the hook's take, any other edit through its edit.
    const actions = body('linkActions');
    expect(actions).toContain('simSecondsAt(simTicksOf(p), sim, a.afterS)');
    expect(actions).toContain('else if (a.take === true) out.push((await p.eval<{ reply: string }>(`__wiTest.take(${a.at.join(\', \')})`)).reply);');
    expect(actions).toContain('__wiTest.edit(${a.at.join(\', \')}, ${a.state}, ${a.fluid})');
    // The shots run right after SP7c's, under --shots only.
    const run = body('runSim');
    expect(run.indexOf('await linkShots(t, SP7D_LINK_SET);')).toBeGreaterThan(run.indexOf('await simShots(t);'));
    expect(run.indexOf('await simShots(t);')).toBeGreaterThan(run.indexOf('if (t.shots === null) return;'));
  });
});

describe('SP7f\'s review links (SP7f spec §12)', () => {
  type Sp7fFileAction = { at: [number, number, number]; state: number; fluid: number; afterS: number };
  type Sp7fFilePose = {
    x: number; y: number; z: number; yaw: number; pitch: number; profile: Sp7aProfile; from: string; action: Sp7fFileAction[];
    seen: Array<{ state: number; fluid: number }>; sequence: number[] | null; nightVision: boolean; shots: string[]; before: string[]; note: string;
  };
  type Sp7fScan = { rule: string; candidates: Array<Record<string, unknown>> };
  /** The committed SP7f review poses (Task 22's scratch scans; each with its action, `seen`, shots and before pictures). */
  const readSp7f = () => JSON.parse(readFileSync(new URL('../../docs/superpowers/specs/assets/sp7f/water.examples.json', import.meta.url), 'utf8')) as {
    id: string; seed: string; head: string; source: string; scans: { seam: Sp7fScan; bigRim: Sp7fScan }; poses: Record<string, Sp7fFilePose>;
  };
  const src = readFileSync(new URL('../tools/uiSmoke.ts', import.meta.url), 'utf8');
  /** The body of the tool's function `name` (to its closing brace at the line start). */
  const body = (name: string): string => {
    const start = src.indexOf(`async function ${name}(`);
    expect(start, name).toBeGreaterThan(-1);
    return src.slice(start, src.indexOf('\n}\n', start));
  };
  /** The plan's links in order. */
  const LINKS: readonly Sp7fPoseId[] = [
    'wallFront1', 'wallFront2', 'wallFront3', 'wallFront4', 'wallFront5', 'floodedCeiling2', 'coastFancy1', 'coastFancy2', 'inlandPond', 'seam',
    'bigRim', 'floatingBreak', 'lowLakeRim', 'springFall',
  ];
  const WALL_FRONTS = ['wallFront1', 'wallFront2', 'wallFront3', 'wallFront4', 'wallFront5'] as const;
  const SP7B_REUSED = ['floodedCeiling2', 'coastFancy1', 'coastFancy2'] as const;
  /** A pose's fields as `SP7F_POSES` holds them. */
  const poseOf = (e: Sp7fFilePose) => ({ x: e.x, y: e.y, z: e.z, yaw: e.yaw, pitch: e.pitch, profile: e.profile });

  test('SP7F_POSES, SP7F_ACTIONS, SP7F_SEQUENCES and SP7F_NIGHT_VISION mirror the committed poses; each names its shots and the before pictures it pairs with', () => {
    const file = readSp7f();
    expect([file.id, file.seed]).toEqual(['sp7f.water.examples', '42']);
    expect(file.head).toMatch(/^[0-9a-f]{40}$/);
    expect(SP7F_POSE_IDS).toEqual(LINKS);
    expect(Object.keys(file.poses)).toEqual(LINKS);
    expect(Object.keys(SP7F_ACTIONS)).toEqual(LINKS);
    for (const id of SP7F_POSE_IDS) {
      const e = file.poses[id]!;
      expect(Object.keys(e), id).toEqual(['x', 'y', 'z', 'yaw', 'pitch', 'profile', 'from', 'action', 'seen', 'sequence', 'nightVision', 'shots', 'before', 'note']);
      expect(SP7F_POSES[id], id).toEqual(poseOf(e));
      expect(SP7F_ACTIONS[id], id).toEqual(e.action);
      expect(e.seen.length, id).toBe(e.action.length);
      expect(e.sequence, id).toEqual(SP7F_SEQUENCES[id] ?? null);
      expect(e.nightVision, id).toBe(SP7F_NIGHT_VISION.includes(id));
      expect(e.shots, id).toEqual((SP7F_SEQUENCES[id] ?? [null]).map((t) => sp7fShotFile(id, t)));
      const { at: _at, ...opened } = sp7fPose(id);
      expect(opened, id).toEqual(SP7F_POSES[id]);
      for (const before of e.before) expect(() => readFileSync(new URL(`../../docs/superpowers/specs/${before}`, import.meta.url)), `${id}: ${before}`).not.toThrow();
    }
    // The before pictures: the committed ones at the same poses (SP7a's fronts, SP7b's Fancy tier, SP7d's sequence).
    for (const id of WALL_FRONTS) expect(file.poses[id]!.before, id).toEqual([`assets/sp7a/${SP7A_SHOTS[id]}`]);
    for (const id of SP7B_REUSED) expect(file.poses[id]!.before, id).toEqual([`assets/sp7b/${sp7bShotFile(id, null, 'fancy')}`]);
    expect(file.poses.springFall!.before).toEqual(SP7D_SEQUENCES.springFall!.map((t) => `assets/sp7d/${sp7dShotFile('springFall', t)}`));
    for (const id of ['inlandPond', 'seam', 'bigRim', 'floatingBreak', 'lowLakeRim'] as const) expect(file.poses[id]!.before, id).toEqual([]);
  });

  test('the eight re-used poses are SP7a\'s eyes and SP7b\'s poses, unchanged, and springFall is SP7d\'s pose and action', () => {
    for (const id of WALL_FRONTS) {
      expect(SP7F_POSES[id], id).toEqual({ ...SP7A_EYES[id], profile: SP7A_POSES[id].profile });
      expect(SP7F_AT[id], id).toEqual(SP7A_AT[id]);
      expect(sp7fLink(id), id).toBe(sp7aLink(id));
    }
    for (const id of SP7B_REUSED) {
      expect(SP7F_POSES[id], id).toEqual(SP7B_POSES[id]);
      expect(SP7F_AT[id], id).toEqual(SP7B_AT[id]);
      expect(sp7fLink(id), id).toBe(sp7bLink(id));
    }
    expect(SP7F_POSES.springFall).toEqual(SP7D_POSES.springFall);
    expect(SP7F_AT.springFall).toEqual(SP7D_AT.springFall);
    expect(SP7F_ACTIONS.springFall).toEqual(SP7D_ACTIONS.springFall);
    expect(SP7F_SEQUENCES.springFall).toEqual(SP7D_SEQUENCES.springFall);
    expect(sp7fLink('springFall')).toBe(sp7dLink('springFall'));
    expect(readSp7f().poses.springFall!.from).toBe('SP7D_POSES.springFall');
  });

  test('the actions: seam stone then air at once beside its front, bigRim broken at 0 s and plugged at 30 s, floatingBreak broken, as the scans chose them', () => {
    const file = readSp7f();
    const seamHole = SP7F_ACTIONS.seam[0]!.at;
    expect(SP7F_ACTIONS.seam).toEqual([
      { at: seamHole, state: STONE, fluid: 0, afterS: 0 }, { at: seamHole, state: AIR, fluid: 0, afterS: 0 },
    ]);
    const rim = SP7F_ACTIONS.bigRim[0]!.at;
    expect(SP7F_ACTIONS.bigRim).toEqual([{ at: rim, state: AIR, fluid: 0, afterS: 0 }, { at: rim, state: STONE, fluid: 0, afterS: 30 }]);
    expect(SP7F_ACTIONS.floatingBreak).toEqual([{ at: [-175, 49, -180], state: AIR, fluid: 0, afterS: 0 }]);
    for (const id of LINKS.filter((l) => !['seam', 'bigRim', 'floatingBreak', 'springFall'].includes(l))) expect(SP7F_ACTIONS[id], id).toEqual([]);
    // seam: the candidate in open cave air whose touch runs on the furthest; bigRim: the largest predicted flow of a lake over 1,000 voxels.
    const fronts = file.scans.seam.candidates as Array<{ hole: number[]; open: boolean; predicted: number; profile: string }>;
    const front = fronts.filter((c) => c.open).sort((a, b) => b.predicted - a.predicted)[0]!;
    expect([front.hole, front.profile]).toEqual([seamHole, SP7F_POSES.seam.profile]);
    const rims = file.scans.bigRim.candidates as Array<{ rim: number[]; flow: number; lake: number; profile: string }>;
    expect(rims.every((c) => c.lake > 1000)).toBe(true);
    const best = [...rims].sort((a, b) => b.flow - a.flow)[0]!;
    expect([best.rim, best.profile]).toEqual([rim, SP7F_POSES.bigRim.profile]);
    for (const scan of [file.scans.seam, file.scans.bigRim]) expect(scan.rule.length).toBeGreaterThan(0);
  });

  /** The final block and fluid of world voxel (x, y, z) on `profile`'s generator at seed '42': its column decorated from its 5 × 5 at T. */
  const generatedAt = (profile: Sp7aProfile, voxels: ReadonlyArray<readonly [number, number, number]>): Array<{ state: number; fluid: number }> => {
    const ctx = createGenContext(seedFromInput('42'), resolveProfile(profile));
    const store = createStore({ shared: false });
    const never = (): boolean => false;
    const done = new Set<string>();
    const out: Array<{ state: number; fluid: number }> = [];
    for (const [x, y, z] of voxels) {
      const [cx, cz] = [x >> 4, z >> 4];
      if (!done.has(`${cx},${cz}`)) {
        done.add(`${cx},${cz}`);
        for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) if (store.proto(cx + dx, cz + dz) === null) expect(fillColumnT(store, ctx, cx + dx, cz + dz, never)).toBe(true);
        expect(fillColumnD(store, ctx, cx, cz, never)).toBe(true);
      }
      store.enterRead();
      try {
        const v = store.final(cx, cz)!;
        out.push({ state: v.block(x & 15, y, z & 15), fluid: v.fluid(x & 15, y, z & 15) });
      } finally {
        store.exitRead();
      }
    }
    return out;
  };

  test.each(['seam', 'bigRim', 'floatingBreak', 'springFall'] as const)('%s: each action\'s voxel holds the JSON\'s `seen` on the generated world', (id) => {
    const e = readSp7f().poses[id]!;
    expect(e.action.length).toBeGreaterThan(0);
    expect(generatedAt(e.profile, e.action.map((a) => a.at))).toEqual(e.seen);
  });

  test('each SP7f link\'s `at` is SP7A_AT\'s corner of its eye\'s voxel on its own profile\'s generator (terrainSolidAt)', () => {
    expect(Object.keys(SP7F_AT)).toEqual([...SP7F_POSE_IDS]);
    const dcs = new Map<Sp7aProfile, ReturnType<typeof createDensityContext>>();
    const densityOf = (profile: Sp7aProfile) => {
      let dc = dcs.get(profile);
      if (dc === undefined) dcs.set(profile, dc = createDensityContext(createGenContext(seedFromInput('42'), resolveProfile(profile))));
      return dc;
    };
    for (const id of SP7F_POSE_IDS) {
      const pose = sp7fPose(id);
      const dc = densityOf(pose.profile);
      const solid = (x: number, y: number, z: number): boolean => terrainSolidAt(aquiferOf(dc.ctx), dc, x, y, z);
      const [vx, vy, vz] = [Math.floor(pose.x), Math.floor(pose.y), Math.floor(pose.z)];
      expect(solid(vx, vy, vz), `${id}: its eye's voxel is open`).toBe(false);
      const [fx, , fz] = lookVector(pose.yaw, 0);
      const corners: Array<[number, number]> = [[vx, vz], [vx + 1, vz], [vx, vz + 1], [vx + 1, vz + 1]];
      const solids = corners.map(([ax, az]) => ([[-1, -1], [0, -1], [-1, 0], [0, 0]] as const)
        .filter(([dx, dz]) => solid(ax + dx, vy, az + dz))
        .map(([dx, dz]) => [dx + 0.5, dz + 0.5] as const));
      const clear = solids.findIndex((s) => s.length === 0);
      const k = clear >= 0 ? clear : solids.findIndex((s) => s.every(([ox, oz]) => ox * fx + oz * fz < -1e-9));
      expect(k, `${id}: a corner of its eye's voxel`).toBeGreaterThanOrEqual(0);
      expect(SP7F_AT[id], id).toEqual(corners[k]);
      expect(pose.at, id).toEqual(SP7F_AT[id]);
    }
  });

  test('an SP7f link opens seed 42 on the pose\'s profile in flight at RD 12; its shot\'s page the same place on batch with the hook, in the capture mode', () => {
    for (const id of SP7F_POSE_IDS) {
      const pose = sp7fPose(id);
      const link = sp7fLink(id);
      expect(link, id).toMatch(/^\/\?at=-?\d+,-?\d+&y=-?[\d.]+&yaw=[\d.]+&pitch=-?[\d.]+&rd=12#/);
      const url = new URL(link, 'http://127.0.0.1');
      expect(url.hash, id).toBe(profileHash(pose.profile));
      expect(decodeMapState(url.hash.slice(1)).state, id).toEqual({ ...DEFAULT_MAP_STATE, profile: pose.profile });
      const q = parseWorldQuery(url.searchParams);
      expect(q.at, id).toEqual({ x: SP7F_AT[id][0], z: SP7F_AT[id][1] });
      expect([q.y, q.yaw, q.pitch, q.rd, q.renderer, q.world, q.shot], id).toEqual([pose.y, pose.yaw, pose.pitch, SHOT_RD, null, null, false]);
      const shot = new URL(`/${sp7fShotQuery(id)}`, 'http://127.0.0.1');
      const sq = parseWorldQuery(shot.searchParams);
      expect([sq.at, sq.y, sq.yaw, sq.pitch, sq.rd, sq.renderer, sq.shot, shot.searchParams.get('wiTest'), shot.hash], id)
        .toEqual([q.at, q.y, q.yaw, q.pitch, SHOT_RD, 'batch', true, '1', url.hash]);
    }
  });

  test('--shots writes SP7f\'s sequences (seam 0, 30 s; bigRim 0, 25, 60; floatingBreak 0, 60; springFall 5, 25, 45; one shot at each other link) through `linkShots`, each PNG committed in assets/sp7f at 1400 × 900', () => {
    expect(SP7F_SEQUENCES).toEqual({ seam: [0, 30], bigRim: [0, 25, 60], floatingBreak: [0, 60], springFall: [5, 25, 45] });
    expect([sp7fShotFile('bigRim', 25), sp7fShotFile('wallFront1', null)]).toEqual(['review-big-rim-25s.png', 'review-wall-front1.png']);
    expect(SP7F_SHOTS).toEqual([
      ...[1, 2, 3, 4, 5].map((n) => `review-wall-front${n}.png`), 'review-flooded-ceiling2.png', 'review-coast-fancy1.png', 'review-coast-fancy2.png',
      'review-inland-pond.png', ...[0, 30].map((t) => `review-seam-${t}s.png`), ...[0, 25, 60].map((t) => `review-big-rim-${t}s.png`),
      ...[0, 60].map((t) => `review-floating-break-${t}s.png`), 'review-low-lake-rim.png', ...[5, 25, 45].map((t) => `review-spring-fall-${t}s.png`),
    ]);
    for (const file of SP7F_SHOTS) {
      const png = readFileSync(new URL(`../../docs/superpowers/specs/assets/sp7f/${file}`, import.meta.url));
      expect(png.subarray(1, 4).toString('latin1'), file).toBe('PNG');
      expect([png.readUInt32BE(16), png.readUInt32BE(20)], file).toEqual([VIEWPORT.width, VIEWPORT.height]);
    }
    // SP7f's set through the same body as SP7d's, right after it, under --shots only.
    expect(src).toContain('label: \'SP7f shots\', ids: SP7F_POSE_IDS, query: sp7fShotQuery, actions: SP7F_ACTIONS, sequences: SP7F_SEQUENCES,');
    expect(src).toContain('nightVision: SP7F_NIGHT_VISION, file: sp7fShotFile, revealsIdleMs: SP7F_REVEALS_IDLE_MS,');
    // Each set's reveals wait: SP7d's as before, SP7f's 180 s (bigRim's reveals took about 110 s on SwiftShader).
    expect(SP7F_REVEALS_IDLE_MS).toBe(180_000);
    expect(body('linkShots<Id extends string>')).toContain('holds(t, REVEALS_IDLE, `${set.label}: the reveals ended at ${id}`, set.revealsIdleMs, ');
    expect(src).not.toContain('async function sp7dShots(');
    const run = body('runSim');
    expect(run.indexOf('await linkShots(t, SP7F_LINK_SET);')).toBeGreaterThan(run.indexOf('await linkShots(t, SP7D_LINK_SET);'));
    expect(run.indexOf('await linkShots(t, SP7D_LINK_SET);')).toBeGreaterThan(run.indexOf('if (t.shots === null) return;'));
  });
});

/** The final block and fluid of each world voxel on `profile`'s generator at seed '42': its column decorated from its 5 × 5 at T. */
const generatedAt = (profile: Sp7aProfile, voxels: ReadonlyArray<readonly [number, number, number]>): Array<{ state: number; fluid: number }> => {
  const ctx = createGenContext(seedFromInput('42'), resolveProfile(profile));
  const store = createStore({ shared: false });
  const never = (): boolean => false;
  const done = new Set<string>();
  return voxels.map(([x, y, z]) => {
    const [cx, cz] = [x >> 4, z >> 4];
    if (!done.has(`${cx},${cz}`)) {
      done.add(`${cx},${cz}`);
      for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) if (store.proto(cx + dx, cz + dz) === null) expect(fillColumnT(store, ctx, cx + dx, cz + dz, never)).toBe(true);
      expect(fillColumnD(store, ctx, cx, cz, never)).toBe(true);
    }
    store.enterRead();
    try {
      const v = store.final(cx, cz)!;
      return { state: v.block(x & 15, y, z & 15), fluid: v.fluid(x & 15, y, z & 15) };
    } finally {
      store.exitRead();
    }
  });
};

describe('SP7e\'s review links, each with its readings (SP7e spec §20)', () => {
  type P3 = [number, number, number];
  type Sp7eFileAction = { at: P3; state: number; fluid: number; afterS: number; take?: true; tool?: 'cut' | 'paste'; to?: P3; undo?: true };
  type Sp7eFilePose = {
    x: number; y: number; z: number; yaw: number; pitch: number; profile: Sp7aProfile; from: string; action: Sp7eFileAction[];
    seen: Array<{ state: number; fluid: number }>; readings: Sp7eReading[]; sequence: number[] | null; nightVision: boolean; shots: string[]; note: string;
  };
  const readSp7e = () => JSON.parse(readFileSync(new URL('../../docs/superpowers/specs/assets/sp7e/water.examples.json', import.meta.url), 'utf8')) as {
    id: string; seed: string; head: string; source: string; scans: Record<string, { rule: string; candidates: unknown[] }>; poses: Record<string, Sp7eFilePose>;
  };
  const src = readFileSync(new URL('../tools/uiSmoke.ts', import.meta.url), 'utf8');
  /** The body of the tool's function `name` (to its closing brace at the line start). */
  const body = (name: string): string => {
    const start = src.indexOf(`async function ${name}(`);
    expect(start, name).toBeGreaterThan(-1);
    return src.slice(start, src.indexOf('\n}\n', start));
  };
  /** The plan's links in order: the water's (Task 72), then the lava's (Task 53). */
  const LINKS: readonly Sp7ePoseId[] = [
    'slopePaste', 'seaCut', 'seaRoom', 'torchCorridor', 'bucketShore', 'bucketFill', 'currentStream', 'currentFall', 'currentRiver',
    'lavaEndless', 'lavaSmall', 'lavaBucket', 'contacts', 'lavaFall',
  ];
  const poseOf = (e: Sp7eFilePose) => ({ x: e.x, y: e.y, z: e.z, yaw: e.yaw, pitch: e.pitch, profile: e.profile });

  test('the SP7E constants mirror the committed poses; each names its shots and says what to do by hand', () => {
    const file = readSp7e();
    expect([file.id, file.seed]).toEqual(['sp7e.water.examples', '42']);
    expect(file.head).toMatch(/^[0-9a-f]{40}$/);
    expect(SP7E_POSE_IDS).toEqual(LINKS);
    for (const o of [file.poses, SP7E_ACTIONS, SP7E_READINGS, SP7E_AT]) expect(Object.keys(o)).toEqual(LINKS);
    for (const id of SP7E_POSE_IDS) {
      const e = file.poses[id]!;
      expect(Object.keys(e), id).toEqual(['x', 'y', 'z', 'yaw', 'pitch', 'profile', 'from', 'action', 'seen', 'readings', 'sequence', 'nightVision', 'shots', 'note']);
      expect(SP7E_POSES[id], id).toEqual(poseOf(e));
      expect(SP7E_ACTIONS[id], id).toEqual(e.action);
      expect(SP7E_READINGS[id], id).toEqual(e.readings);
      expect(e.seen.length, id).toBe(e.action.length);
      expect(e.sequence, id).toEqual(SP7E_SEQUENCES[id] ?? null);
      expect(e.nightVision, id).toBe(SP7E_NIGHT_VISION.includes(id));
      expect(e.shots, id).toEqual((SP7E_SEQUENCES[id] ?? [null]).map((t) => sp7eShotFile(id, t)));
      expect(e.note.length, id).toBeGreaterThan(40);
      const { at: _at, ...opened } = sp7ePose(id);
      expect(opened, id).toEqual(SP7E_POSES[id]);
    }
    for (const [name, scan] of Object.entries(file.scans)) {
      expect(scan.rule.length, name).toBeGreaterThan(40);
      expect(scan.candidates.length, name).toBeGreaterThan(0);
    }
    // The bucket's link by hand: poured nearer the sea the water runs off, and the sea is within reach only in flight (ruling R11).
    expect(file.poses.bucketFill!.note).toMatch(/x -943 or -942/);
    expect(file.poses.bucketFill!.note).toMatch(/flying/);
  });

  test('every link has a reading that is not only `asBefore`, each at one of its sequence\'s seconds or after its last action', () => {
    for (const id of SP7E_POSE_IDS) {
      const readings = SP7E_READINGS[id];
      expect(readings.some((r) => r.kind !== 'asBefore'), id).toBe(true);
      const last = SP7E_ACTIONS[id].at(-1)?.afterS ?? 0;
      for (const r of readings) expect((SP7E_SEQUENCES[id] ?? []).includes(r.atS) || r.atS >= last, `${id} at ${r.atS} s`).toBe(true);
      // The actions are in the order of their seconds, a tool's box has both corners, and an undo follows a step.
      const at = SP7E_ACTIONS[id].map((a) => a.afterS);
      expect(at, id).toEqual([...at].sort((a, b) => a - b));
      for (const [i, a] of SP7E_ACTIONS[id].entries()) {
        expect(a.tool === undefined, `${id} ${i}`).toBe(a.to === undefined);
        if (a.undo === true) expect(i, id).toBeGreaterThan(0);
      }
    }
    // The table's sizes and seconds (plan, Task 53).
    const size = (a: { readonly at: readonly number[]; readonly to?: readonly number[] }) => a.at.map((v, i) => Math.abs(a.to![i]! - v) + 1);
    expect(size(SP7E_ACTIONS.slopePaste[0]!)).toEqual([4, 3, 4]);
    expect(size(SP7E_ACTIONS.seaCut[0]!)).toEqual([6, 6, 6]);
    expect(SP7E_ACTIONS.seaRoom.slice(0, 2).map(size)).toEqual([[7, 5, 7], [5, 3, 5]]);
    expect(size(SP7E_ACTIONS.torchCorridor[0]!)).toEqual([7, 2, 1]);
    expect(SP7E_ACTIONS.torchCorridor.filter((a) => a.state === SMOKE_STATE.torch).length).toBe(5);
    expect(SP7E_READINGS.seaCut.map((r) => [r.atS, r.kind === 'count' ? [r.min, r.max] : null])).toEqual([[1, [0, 215]], [60, [216, 216]]]);
    expect(SP7E_READINGS.bucketShore.map((r) => r.atS)).toEqual([45]);
  });

  test('the lava links do and read what the plan\'s table says (Task 53)', () => {
    /** An action without its place: the block, the fluid, the second, and a tool's kind and size. */
    const what = (id: Sp7ePoseId) => SP7E_ACTIONS[id].map((a) => [
      a.tool ?? (a.fluid !== 0 ? 'pour' : a.state === SMOKE_STATE.air ? 'break' : 'place'), a.afterS,
      ...(a.to === undefined ? [] : [a.at.map((v, i) => Math.abs(a.to![i]! - v) + 1)]),
    ]);
    const reads = (id: Sp7ePoseId) => SP7E_READINGS[id].map((r) => [r.atS, r.kind === 'voxel' ? r.is : r.kind === 'count' ? r.of : r.kind]);
    // An endless pool's bank opened at 0 and closed at 10, then a 3 × 2 × 3 box cut out of the pool, which is full again.
    expect(what('lavaEndless')).toEqual([['break', 0], ['place', 10], ['cut', 40, [3, 2, 3]]]);
    expect(SP7E_ACTIONS.lavaEndless[1]!.at).toEqual(SP7E_ACTIONS.lavaEndless[0]!.at);
    expect(reads('lavaEndless')).toEqual([[9, 'lava'], [35, 'lava'], [41, 'lava'], [41, 'asBefore']]);
    expect(SP7E_READINGS.lavaEndless.slice(0, 3).map((r) => (r.kind === 'count' ? [r.min > 0, r.max] : null))).toEqual([[true, 1350], [false, 0], [true, 18]]);
    // A small pool: 60 s after its bank is opened fewer eighths are left in it, some of them small lava.
    expect(what('lavaSmall')).toEqual([['break', 0]]);
    expect(reads('lavaSmall')).toEqual([[60, 'lavaEighths'], [60, 'smallLava']]);
    // A full bucket on the pool: obsidian where the lava's top was, the water above it.
    expect(what('lavaBucket')).toEqual([['pour', 0]]);
    expect(SP7E_ACTIONS.lavaBucket[0]!.fluid).toBe(SMOKE_FULL_BUCKET);
    const [top, over] = SP7E_READINGS.lavaBucket as ReadonlyArray<Extract<Sp7eReading, { kind: 'voxel' }>>;
    expect([top!.is, over!.is, top!.atS, over!.atS]).toEqual([{ state: SMOKE_STATE.obsidian }, 'water', 5, 5]);
    expect(over!.at).toEqual(SP7E_ACTIONS.lavaBucket[0]!.at);
    expect(over!.at.map((v, i) => v - top!.at[i]!)).toEqual([0, 1, 0]);
    // One stone put on the rock between a stream and a lava lake and broken again: all the rock is there, and no contact.
    expect(what('contacts')).toEqual([['place', 0], ['break', 1]]);
    expect(SP7E_ACTIONS.contacts[1]!.at).toEqual(SP7E_ACTIONS.contacts[0]!.at);
    expect(reads('contacts')).toEqual([[30, { state: SMOKE_STATE.obsidian }], [30, 'contacts']]);
    // A fall closed at 0 and opened at 2 onto water: stone under the lava, the water still below it, cobblestone at its side.
    expect(what('lavaFall')).toEqual([['place', 0], ['paste', 0, [2, 2, 6]], ['break', 2]]);
    expect(SP7E_ACTIONS.lavaFall[2]!.at).toEqual(SP7E_ACTIONS.lavaFall[0]!.at);
    expect(reads('lavaFall')).toEqual([[30, { state: SMOKE_STATE.stone }], [30, 'lava'], [30, 'water'], [30, { state: SMOKE_STATE.cobblestone }]]);
    const column = SP7E_READINGS.lavaFall.slice(0, 3) as ReadonlyArray<Extract<Sp7eReading, { kind: 'voxel' }>>;
    expect(column.map((r) => r.at.map((v, i) => v - column[0]!.at[i]!))).toEqual([[0, 0, 0], [0, 1, 0], [0, -1, 0]]);
  });

  test('`contacts`\' rock is the generated one of `naturalContactRock`\'s voxel: 65 obsidian joined face to face, in the reading\'s box', async () => {
    const [rock, contacts] = SP7E_READINGS.contacts;
    if (rock?.kind !== 'count' || contacts?.kind !== 'count') throw new Error('two counts');
    // The columns of the lava's window up to the first rock's and its group's, and one more round them: it reads no other.
    const { view } = await genRegion({
      seed: '42', params: resolveProfile('default'), cx0: 5, cz0: -1, w: 6, h: 4, upTo: 'D', order: 'spiral', threads: 1,
    });
    const { store } = view;
    const value = generatedOf({ view });
    const group = new Map<string, Readonly<P3>>();
    const queue: Readonly<P3>[] = [naturalContactRock({ view })];
    store.enterRead();
    try {
      for (let p = queue.pop(); p !== undefined; p = queue.pop()) {
        const [x, y, z] = p;
        if (group.has(p.join(',')) || !contactRockAt({ view }, x, y, z)) continue;
        group.set(p.join(','), p);
        queue.push([x - 1, y, z], [x + 1, y, z], [x, y, z - 1], [x, y, z + 1], [x, y + 1, z], [x, y - 1, z]);
      }
      const rocks = [...group.values()];
      expect(rocks.length).toBe(65);
      expect(rocks.every((p) => value(...p) >> 8 === SMOKE_STATE.obsidian)).toBe(true);
      // The box holds the group and touches it on each side; both readings hold before anything is touched.
      for (const k of [0, 1, 2]) expect([Math.min(...rocks.map((p) => p[k]!)), Math.max(...rocks.map((p) => p[k]!))], `axis ${k}`).toEqual([rock.from[k], rock.to[k]]);
      for (const r of [rock, contacts]) {
        const now = readingHolds(r, readingVoxels(r).map((p) => value(...p)));
        expect(now.ok, `${String(r.of)}: ${now.read}`).toBe(true);
      }
    } finally {
      store.exitRead();
    }
  });

  test.each(LINKS.filter((id) => SP7E_ACTIONS[id].length > 0))('%s: each action\'s voxel holds the JSON\'s `seen` on the generated world', (id) => {
    const e = readSp7e().poses[id]!;
    expect(generatedAt(e.profile, e.action.map((a) => a.at))).toEqual(e.seen);
  });

  test('each SP7e link\'s `at` is SP7A_AT\'s corner of its eye\'s voxel on its own profile\'s generator (terrainSolidAt)', () => {
    const dcs = new Map<Sp7aProfile, ReturnType<typeof createDensityContext>>();
    const densityOf = (profile: Sp7aProfile) => {
      let dc = dcs.get(profile);
      if (dc === undefined) dcs.set(profile, dc = createDensityContext(createGenContext(seedFromInput('42'), resolveProfile(profile))));
      return dc;
    };
    for (const id of SP7E_POSE_IDS) {
      const pose = sp7ePose(id);
      const dc = densityOf(pose.profile);
      const solid = (x: number, y: number, z: number): boolean => terrainSolidAt(aquiferOf(dc.ctx), dc, x, y, z);
      const [vx, vy, vz] = [Math.floor(pose.x), Math.floor(pose.y), Math.floor(pose.z)];
      expect(solid(vx, vy, vz), `${id}: its eye's voxel is open`).toBe(false);
      const corners: Array<[number, number]> = [[vx, vz], [vx + 1, vz], [vx, vz + 1], [vx + 1, vz + 1]];
      const clear = corners.find(([ax, az]) => ([[-1, -1], [0, -1], [-1, 0], [0, 0]] as const).every(([dx, dz]) => !solid(ax + dx, vy, az + dz)));
      expect(clear, `${id}: an open corner of its eye's voxel`).toBeDefined();
      expect(SP7E_AT[id], id).toEqual(clear);
      expect(pose.at, id).toEqual(SP7E_AT[id]);
    }
  });

  test('an SP7e link opens seed 42 on the pose\'s profile in flight at RD 12; its page in the smoke the same place on batch with the hook, in the capture mode', () => {
    for (const id of SP7E_POSE_IDS) {
      const pose = sp7ePose(id);
      const link = sp7eLink(id);
      expect(link, id).toMatch(/^\/\?at=-?\d+,-?\d+&y=-?[\d.]+&yaw=[\d.]+&pitch=-?[\d.]+&rd=12#/);
      const url = new URL(link, 'http://127.0.0.1');
      expect(decodeMapState(url.hash.slice(1)).state, id).toEqual({ ...DEFAULT_MAP_STATE, profile: pose.profile });
      const q = parseWorldQuery(url.searchParams);
      expect(q.at, id).toEqual({ x: SP7E_AT[id][0], z: SP7E_AT[id][1] });
      expect([q.y, q.yaw, q.pitch, q.rd, q.renderer, q.world, q.shot], id).toEqual([pose.y, pose.yaw, pose.pitch, SHOT_RD, null, null, false]);
      const shot = new URL(`/${sp7eShotQuery(id)}`, 'http://127.0.0.1');
      const sq = parseWorldQuery(shot.searchParams);
      expect([sq.at, sq.y, sq.yaw, sq.pitch, sq.rd, sq.renderer, sq.shot, shot.searchParams.get('wiTest'), shot.hash], id)
        .toEqual([q.at, q.y, q.yaw, q.pitch, SHOT_RD, 'batch', true, '1', url.hash]);
    }
  });

  test('--links sp7e runs that set alone, --shots takes its pictures too; each PNG is committed in assets/sp7e at 1400 × 900', () => {
    expect(parseArgs(['--links', 'sp7e'])).toEqual({ build: true, profileDir: null, shots: null, links: 'sp7e' });
    expect(parseArgs(['--skip-build', '--links', 'sp7e', '--shots', '/tmp/x'])).toEqual({ build: false, profileDir: null, shots: '/tmp/x', links: 'sp7e' });
    expect(() => parseArgs(['--links', 'sp7d'])).toThrow(/--links takes sp7e, sp8a, sp8b1 or sp8c1, not sp7d/);
    expect(() => parseArgs(['--links'])).toThrow(/--links needs a value/);
    expect([sp7eShotFile('torchCorridor', 5.5), sp7eShotFile('currentFall', null)]).toEqual(['review-torch-corridor-5.5s.png', 'review-current-fall.png']);
    expect(SP7E_SHOTS).toEqual(SP7E_POSE_IDS.flatMap((id) => readSp7e().poses[id]!.shots));
    for (const file of SP7E_SHOTS) {
      const png = readFileSync(new URL(`../../docs/superpowers/specs/assets/sp7e/${file}`, import.meta.url));
      expect(png.subarray(1, 4).toString('latin1'), file).toBe('PNG');
      expect([png.readUInt32BE(16), png.readUInt32BE(20)], file).toEqual([VIEWPORT.width, VIEWPORT.height]);
    }
    // The set runs through the same body as SP7d's and SP7f's, after them in the `sim` step under --shots only, or alone.
    const run = body('runSim');
    expect(run.indexOf('await linkShots(t, SP7E_LINK_SET);')).toBeGreaterThan(run.indexOf('await linkShots(t, SP7F_LINK_SET);'));
    expect(run.indexOf('await linkShots(t, SP7F_LINK_SET);')).toBeGreaterThan(run.indexOf('if (t.shots === null) return;'));
    expect(body('main')).toContain('if (args.links === null) await runSmoke(smoke);');
    // A tool's step and an undo go through the page's own paths.
    const actions = body('linkActions');
    expect(actions).toContain('`__wiTest.tool(');
    expect(actions).toContain('await undoLinkStep(p)');
    expect(body('undoLinkStep')).toContain('await p.undoKey();');
  });

  test('a reading holds only for the values it names, and says where it does not', () => {
    const water = 16;
    const small = 0x93;
    const at = [1, 2, 3] as const;
    const voxel = (is: 'dry' | 'water' | 'lava' | { readonly state: number }) => ({ atS: 1, kind: 'voxel', at, is }) as const;
    expect(readingVoxels(voxel('dry'))).toEqual([[1, 2, 3]]);
    expect([[0], [STONE << 8], [water], [32], [-1]].map((v) => readingHolds(voxel('dry'), v).ok)).toEqual([true, true, false, false, false]);
    expect([[0], [small], [32]].map((v) => readingHolds(voxel('water'), v).ok)).toEqual([false, true, false]);
    expect([[SMOKE_STATE.torch << 8], [STONE << 8]].map((v) => readingHolds(voxel({ state: SMOKE_STATE.torch }), v).ok)).toEqual([true, false]);
    const box = { from: [0, 5, 0], to: [1, 6, 0] } as const;
    const count = (of: 'water' | 'smallWater' | 'smallLava' | 'lavaEighths', min: number, max: number) => ({ atS: 1, kind: 'count', ...box, of, min, max }) as const;
    expect(readingVoxels(count('water', 0, 0))).toEqual([[0, 5, 0], [1, 5, 0], [0, 6, 0], [1, 6, 0]]);
    expect(readingHolds(count('water', 2, 2), [water, small, 0, 32])).toEqual({ ok: true, read: '2 of 4' });
    expect(readingHolds(count('smallWater', 0, 0), [water, small, 0, 32])).toEqual({ ok: false, read: '1 of 4: (1, 5, 0) state 0 fluid 147' });
    expect(readingHolds(count('smallLava', 1, 4), [water, small, 0, 32]).ok).toBe(false);
    // Lava's eighths: a source is 8, a level 3 is 5, a falling voxel 8 whatever its level, water none.
    expect(readingHolds(count('lavaEighths', 21, 21), [32, 0xA3, 0x2B, water])).toEqual({ ok: true, read: '21 eighths' });
    expect(readingHolds(count('lavaEighths', 1, 20), [32, 0xA3, 0x2B, water])).toEqual({ ok: false, read: '21 eighths' });
    // A contact: lava of the box with water on any of its six sides, also just outside the box, never at a corner.
    const contacts = { atS: 1, kind: 'count', from: [0, 5, 0], to: [1, 5, 0], of: 'contacts', min: 0, max: 0 } as const;
    const cells = readingVoxels(contacts);
    expect(cells.length).toBe(4 * 3 * 3);
    const withWaterAt = (p: readonly number[]) => readingHolds(contacts, cells.map((c) => (c[1] === 5 && c[2] === 0 ? 32 : c.join() === p.join() ? water : 0)));
    for (const p of [[0, 6, 0], [0, 4, 0], [0, 5, 1], [0, 5, -1]]) expect(withWaterAt(p), p.join()).toEqual({ ok: false, read: '1 of 36: (0, 5, 0) state 0 fluid 32' });
    for (const p of [[0, 6, 1], [2, 6, 0]]) expect(withWaterAt(p), p.join()).toEqual({ ok: true, read: '0 of 36' });
    // A voxel off the loaded area is no reading, whatever the bounds.
    expect(readingHolds(count('water', 0, 4), [water, -1, 0, 0])).toEqual({ ok: false, read: '1 of 4 voxels not loaded' });
    const same = { atS: 1, kind: 'asBefore', ...box } as const;
    expect(readingHolds(same, [0, 1, 2, 3], [0, 1, 2, 3]).ok).toBe(true);
    expect(readingHolds(same, [0, 1, 2, 16], [0, 1, 2, 3])).toEqual({ ok: false, read: '1 of 4 changed: (1, 6, 0) state 0 fluid 16' });
  });

  test('a `feet` reading\'s bounds: carried sideways, carried down in the water, or not at all', () => {
    const track = (end: readonly number[], max = end.map(Math.abs), wet = true) => ({ seconds: 3, start: [0, 0, 0], end, max, wet });
    expect([track([0.4, -2, 0.4]), track([0.3, -2, 0.3])].map((t) => feetReading('sideways', t).ok)).toEqual([true, false]);
    // 1.9 blocks a second with the push, 0.5 without it; a free fall is faster, and out of the water it proves nothing.
    expect([track([0, -5.3, 0]), track([0, -1.5, 0]), track([0, -9, 0]), track([0, -5.3, 0], [0, 5.3, 0], false)].map((t) => feetReading('down', t).ok)).toEqual([true, false, false, false]);
    expect([track([0, 0, 0]), track([0, 0, 0], [0, 0.06, 0])].map((t) => feetReading('no', t).ok)).toEqual([true, false]);
    // The lock first (no current pushes without it), then the reveals, then F; without the lock nothing is claimed.
    const feet = body('feetTrack');
    expect(feet.indexOf('takeLock(p)')).toBeLessThan(feet.indexOf('REVEALS_IDLE'));
    expect(feet.indexOf('REVEALS_IDLE')).toBeLessThan(feet.indexOf("p.key('f', 'KeyF'"));
    expect(body('checkReading')).toContain('not tested here');
  });

  test('a rest is waited out on the wall clock, since small water dries by timers no tick counts', async () => {
    const slept: number[] = [];
    // At rest after 40 ticks (2 s): the clock jumped to 45 s after 20 quiet seconds, so 23 s are still ahead.
    const state = { base: 100, skipped: 43 };
    await waitOutRest(async () => 140, state, 45, 0, { sleep: async (ms) => { slept.push(ms); } });
    expect(slept).toEqual([23_000]);
    expect(state.skipped).toBe(43);
    // Ticks run during the wait are the same seconds: the clock still reads 45.
    await waitOutRest(async () => 200, state, 45, 43, { sleep: async (ms) => { slept.push(ms); } });
    expect(slept).toEqual([23_000]);
    expect((200 - state.base) / SHOT_TPS + state.skipped).toBe(45);
  });

  test('the page takes a reading\'s values at its own tick, once, and never those of `feet`', async () => {
    const readings: Sp7eReading[] = [
      { kind: 'voxel', atS: 1, at: [1, 2, 3], is: 'water' }, { kind: 'feet', atS: 0, moves: 'no' }, { kind: 'voxel', atS: 3, at: [1, 2, 3], is: 'dry' },
    ];
    let ticks = 100;
    let value = 16;
    const win: { __wiReadings?: Array<{ ticks: number; skipped: number; values: number[] } | null> } = {};
    const hook = { simTicks: () => ticks, valueAt: () => value };
    vi.useFakeTimers();
    try {
      const page = { eval: async (js: string) => new Function('window', '__wiTest', `return ${js}`)(win, hook) as never };
      await watchReadings(page, readings, 100);
      ticks = 119;
      vi.advanceTimersByTime(50);
      expect(win.__wiReadings).toEqual([null, null, null]);
      ticks = 121;
      vi.advanceTimersByTime(10);
      expect(win.__wiReadings).toEqual([{ ticks: 21, skipped: 0, values: [16] }, null, null]);
      ticks = 160;
      value = 0;
      vi.advanceTimersByTime(10);
      expect(win.__wiReadings).toEqual([{ ticks: 21, skipped: 0, values: [16] }, null, { ticks: 60, skipped: 0, values: [0] }]);
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  test('a reading after a jump of the clock at rest is taken when the clock reads its second, before the shot (`tellSkipped`)', async () => {
    const readings: Sp7eReading[] = [{ kind: 'voxel', atS: 45, at: [1, 2, 3], is: 'dry' }, { kind: 'voxel', atS: 47, at: [1, 2, 3], is: 'dry' }];
    let ticks = 100;
    const win: { __wiReadings?: unknown[] } = {};
    const hook = { simTicks: () => ticks, valueAt: () => 0 };
    vi.useFakeTimers();
    try {
      const page = { eval: async (js: string) => new Function('window', '__wiTest', `return ${js}`)(win, hook) as never };
      await watchReadings(page, readings, 100);
      // At rest after 40 ticks (2 s): no tick comes any more, and the clock jumped the 43 s to 45.
      ticks = 140;
      vi.advanceTimersByTime(50);
      expect(win.__wiReadings).toEqual([null, null]);
      await tellSkipped(page, 43);
      vi.advanceTimersByTime(10);
      expect(win.__wiReadings).toEqual([{ ticks: 40, skipped: 43, values: [0] }, null]);
      // An action then wakes the sim: the ticks go on from the jumped second.
      ticks = 179;
      vi.advanceTimersByTime(10);
      expect(win.__wiReadings![1]).toBeNull();
      ticks = 180;
      vi.advanceTimersByTime(10);
      expect(win.__wiReadings![1]).toEqual({ ticks: 80, skipped: 43, values: [0] });
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
    // The smoke tells the page after each jump: before a second's shot, and before an action the clock jumped to.
    const start = src.indexOf('async function linkShots<');
    expect(start).toBeGreaterThan(-1);
    const links = src.slice(start, src.indexOf('\n}\n', start));
    expect(links.indexOf('await waitOutRest(')).toBeGreaterThan(-1);
    expect(links.indexOf('await tellSkipped(p, sim.skipped);')).toBeGreaterThan(links.indexOf('await waitOutRest('));
    expect(links.indexOf('await dismissSlow(p);', links.indexOf('await waitOutRest('))).toBeGreaterThan(links.indexOf('await tellSkipped(p, sim.skipped);'));
    expect(body('linkActions')).toContain('await tellSkipped(p, sim.skipped);');
  });

  test('`lavaSmall`\'s frames are read for 30 s before its bank is broken and 30 s from the break, recorded and never checked', () => {
    expect(SP7E_FRAMES_S).toEqual({ lavaSmall: 30 });
    const start = src.indexOf('async function linkShots<');
    const links = src.slice(start, src.indexOf('\n}\n', start));
    const at = (what: string, from = 0): number => {
      const i = links.indexOf(what, from);
      expect(i, what).toBeGreaterThan(-1);
      return i;
    };
    // The still place first, before the link's clock starts; then from just before the first action.
    const still = at('await watchFrames(p, framesS);');
    expect(still).toBeLessThan(at('const sim: SimClockState'));
    const draining = at('await watchFrames(p, framesS);', still + 1);
    expect(draining).toBeGreaterThan(at('const sim: SimClockState'));
    expect(draining).toBeLessThan(at('await linkActions('));
    // A screenshot stops the frames, so a run with --shots reads none.
    expect(links).toContain('t.shots === null ? set.framesS?.[id] : undefined');
    expect(body('recordFrames')).toContain('t.record(');
    expect(body('recordFrames')).not.toContain('t.check(');
  });

  test('`recordFrames` records what the page read, and why a reading did not end, so the links after it still run', async () => {
    const recorded: string[] = [];
    const read: LinkFrames = { seconds: 30, intervals: [16], meshes: 0, ticks: 0 };
    const smoke = (until: () => Promise<number>) => ({ page: { until, eval: async () => read }, record: (text: string) => { recorded.push(text); } }) as unknown as Parameters<typeof recordFrames>[0];
    await recordFrames(smoke(async () => 1), 'a link', 30);
    await recordFrames(smoke(async () => { throw new Error('the page crashed'); }), 'a link', 30);
    expect(recorded).toEqual([`a link: ${framesText(read)}`, 'a link: its 30 s of frames did not end: the page crashed']);
  });

  test('`framesText`: the nearest-rank p50 and p95, the longest, and the column meshes and ticks a second', () => {
    const intervals = Array.from({ length: 100 }, (_, i) => 100 - i);
    expect(framesText({ seconds: 20, intervals, meshes: 35, ticks: 400 }))
      .toBe('100 frames in 20.0 s: p50 50.0 ms, p95 95.0 ms, longest 100.0 ms; 1.75 column meshes a second (35); 20.0 ticks a second');
    expect(framesText({ seconds: 30, intervals: [], meshes: 0, ticks: 0 })).toBe('0 frames in 30.0 s: p50 n/a, p95 n/a, longest n/a; 0.00 column meshes a second (0); 0.0 ticks a second');
  });

  test('`watchFrames` counts the frames, the MESH jobs posted to the workers and the ticks of its own seconds only', async () => {
    let now = 1000;
    let ticks = 7;
    let step: ((t: number) => void) | null = null;
    const posted: unknown[] = [];
    class FakeWorker { postMessage(m: unknown): void { posted.push(m); } }
    const real = FakeWorker.prototype.postMessage;
    const win: { __wiFrames?: LinkFrames & { done: boolean } } = {};
    const page = { eval: async (js: string) => new Function('window', '__wiTest', 'Worker', 'requestAnimationFrame', `return ${js}`)(
      win, { simTicks: () => ticks }, FakeWorker, (f: (t: number) => void) => { step = f; }) as never };
    const frame = (ms: number): void => { now += ms; const f = step!; step = null; f(now); };
    const worker = new FakeWorker();
    worker.postMessage({ type: 'meshColumn' });
    await watchFrames(page, 1);
    frame(16);
    worker.postMessage({ type: 'meshColumn' });
    worker.postMessage({ type: 'light' });
    frame(400);
    ticks = 19;
    worker.postMessage({ type: 'meshColumn' });
    expect(win.__wiFrames!.done).toBe(false);
    frame(600);
    expect(win.__wiFrames).toEqual({ done: true, seconds: 1, intervals: [400, 600], meshes: 2, ticks: 12 });
    // Every message reached its worker, and afterwards the page posts as before.
    expect(posted).toHaveLength(4);
    expect(step).toBeNull();
    expect(FakeWorker.prototype.postMessage).toBe(real);
  });

  test('`watchFrames`: a reading still going ends before the next starts, so the next counts its own meshes to its end', async () => {
    let now = 1000;
    let steps: Array<(t: number) => void> = [];
    class FakeWorker { postMessage(_m: unknown): void { /* the real one */ } }
    const real = FakeWorker.prototype.postMessage;
    const win: { __wiFrames?: LinkFrames & { done: boolean } } = {};
    const page = { eval: async (js: string) => new Function('window', '__wiTest', 'Worker', 'requestAnimationFrame', `return ${js}`)(
      win, { simTicks: () => 0 }, FakeWorker, (f: (t: number) => void) => { steps.push(f); }) as never };
    const frame = (ms: number): void => { now += ms; const due = steps; steps = []; for (const f of due) f(now); };
    const worker = new FakeWorker();
    await watchFrames(page, 1);
    frame(16);
    frame(400);
    const first = win.__wiFrames!;
    await watchFrames(page, 1);
    // The first one's second would end here.
    frame(700);
    worker.postMessage({ type: 'meshColumn' });
    frame(1000);
    expect(win.__wiFrames).toEqual({ done: true, seconds: 1, intervals: [1000], meshes: 1, ticks: 0 });
    expect(first).toMatchObject({ done: false, meshes: 0 });
    expect(steps).toEqual([]);
    expect(FakeWorker.prototype.postMessage).toBe(real);
  });
});

describe('SP8a\'s review links (SP8a spec §9)', () => {
  const src = readFileSync(new URL('../tools/uiSmoke.ts', import.meta.url), 'utf8');

  test('--links sp8a runs that set alone', () => {
    expect(parseArgs(['--links', 'sp8a'])).toEqual({ build: true, profileDir: null, shots: null, links: 'sp8a' });
  });

  type P3 = [number, number, number];
  type Sp8aFilePose = {
    x: number; y: number; z: number; yaw: number; pitch: number; profile: 'default'; at: [number, number]; from: string; shows: string;
    action: Array<{ at: P3; state: number; fluid: number; afterS: number; tool?: 'paste'; to?: P3 }>; seen: Array<{ state: number; fluid: number }>;
    readings: Sp7eReading[]; sequence: number[] | null; nightVision: boolean; shots: string[];
  };
  const readSp8a = () => JSON.parse(readFileSync(new URL('../../docs/superpowers/specs/assets/sp8a/links.examples.json', import.meta.url), 'utf8')) as {
    id: string; seed: string; head: string; source: string; poses: Record<string, Sp8aFilePose>;
  };
  /** Task 14's six places, then task 24a's eleven in its table's order. */
  const KNOWN = ['meadow', 'river', 'entrance', 'lush', 'dripstone', 'abyss'] as const;
  const NEW = [
    'borderSavanna', 'borderTaiga', 'borderForest', 'hillside', 'leavesWater', 'plants', 'glassFlow', 'abyssTorch', 'packedIce', 'badlands', 'savannaAfar',
  ] as const;
  /** The links that edit the world. */
  const EDITING = ['leavesWater', 'plants', 'glassFlow', 'abyssTorch'] as const;
  const cornerOf = (pose: CaveExamplePose): readonly [number, number] => pose.at ?? [Math.floor(pose.x), Math.floor(pose.z)];

  test('the SP8a links: six places the player knows and the eleven of task 24a, in that order', () => {
    expect(Object.keys(SP8A_POSES)).toEqual([...KNOWN, ...NEW]);
    expect(SP8A_POSE_IDS).toEqual([...KNOWN, ...NEW]);
    // The abyss with a torch is not here: it must be dark away from it.
    expect(SP8A_NIGHT_VISION).toEqual(['lush', 'dripstone', 'abyss']);
    expect([sp8aShotFile('meadow'), sp8aShotFile('leavesWater'), sp8aShotFile('plants', 6)])
      .toEqual(['review-textures-meadow.png', 'review-textures-leaves-water.png', 'review-textures-plants-6s.png']);
  });

  test('the SP8A constants mirror links.examples.json; each place says what it must show', () => {
    const file = readSp8a();
    expect([file.id, file.seed]).toEqual(['sp8a.links.examples', '42']);
    expect(file.head).toMatch(/^[0-9a-f]{40}$/);
    expect(Object.keys(file.poses)).toEqual(SP8A_POSE_IDS);
    for (const id of SP8A_POSE_IDS) {
      const e = file.poses[id]!;
      expect(Object.keys(e), id).toEqual(['x', 'y', 'z', 'yaw', 'pitch', 'profile', 'at', 'from', 'shows', 'action', 'seen', 'readings', 'sequence', 'nightVision', 'shots']);
      const { at: _at, ...pose }: CaveExamplePose = SP8A_POSES[id];
      expect({ x: e.x, y: e.y, z: e.z, yaw: e.yaw, pitch: e.pitch, profile: e.profile }, id).toEqual(pose);
      expect(e.at, id).toEqual(cornerOf(SP8A_POSES[id]));
      expect(e.action, id).toEqual(SP8A_ACTIONS[id] ?? []);
      expect(e.seen.length, id).toBe(e.action.length);
      expect(e.readings, id).toEqual(SP8A_READINGS[id] ?? []);
      expect(e.sequence, id).toEqual(SP8A_SEQUENCES[id] ?? null);
      expect(e.nightVision, id).toBe(SP8A_NIGHT_VISION.includes(id));
      expect(e.shots, id).toEqual((SP8A_SEQUENCES[id] ?? [null]).map((t) => sp8aShotFile(id, t)));
      expect(e.from.length, id).toBeGreaterThan(10);
      expect(e.shows.length, id).toBeGreaterThan(40);
    }
    expect(SP8A_SHOTS).toEqual(SP8A_POSE_IDS.flatMap((id) => file.poses[id]!.shots));
    expect(new Set(SP8A_SHOTS).size).toBe(SP8A_SHOTS.length);
  });

  test('each picture of the set is committed in assets/sp8a, 1400 × 900', () => {
    for (const file of SP8A_SHOTS) {
      const png = readFileSync(new URL(`../../docs/superpowers/specs/assets/sp8a/${file}`, import.meta.url));
      expect(png.subarray(1, 4).toString('latin1'), file).toBe('PNG');
      expect([png.readUInt32BE(16), png.readUInt32BE(20)], file).toEqual([VIEWPORT.width, VIEWPORT.height]);
    }
  });

  test('each link that edits tells the user how to do it by hand', () => {
    for (const [id, e] of Object.entries(readSp8a().poses)) expect(e.shows.includes('By hand: '), id).toBe(e.action.length > 0);
  });

  test('every link with an action has a reading, each at a second when its actions so far are done; the set runs them', () => {
    expect(Object.keys(SP8A_ACTIONS)).toEqual(EDITING);
    expect(Object.keys(SP8A_READINGS)).toEqual(EDITING);
    for (const id of EDITING) {
      const [actions, readings] = [SP8A_ACTIONS[id]!, SP8A_READINGS[id]!];
      expect(readings.length, id).toBeGreaterThan(0);
      const at = actions.map((a) => a.afterS);
      expect(at, id).toEqual([...at].sort((a, b) => a - b));
      // The page takes a reading by itself when its second comes, so one at an action's own second may be before it.
      for (const r of readings) expect(at.includes(r.atS) || r.atS < at[0]!, `${id} at ${r.atS} s`).toBe(false);
      expect(readings.some((r) => r.atS > at.at(-1)!), id).toBe(true);
      for (const a of actions) expect(a.tool === undefined, id).toBe(a.to === undefined);
    }
    expect([SP8A_LINK_SET.actions, SP8A_LINK_SET.readings, SP8A_LINK_SET.sequences]).toEqual([SP8A_ACTIONS, SP8A_READINGS, SP8A_SEQUENCES]);
  });

  test('the readings are the plan\'s: leaves with water in them, the four plants and then water, the glass, one torch', () => {
    const stateOf = (id: string) => REGISTRY.stateOf(REGISTRY.typeId(id));
    expect(SP8A_STATE).toEqual({
      glass: stateOf('glass'), oakLeaves: stateOf('oak_leaves'), shortGrass: stateOf('short_grass'), fern: stateOf('fern'), dandelion: stateOf('dandelion'), poppy: stateOf('poppy'),
    });
    expect(SP8A_STATE).toEqual({ glass: 31, oakLeaves: 66, shortGrass: 67, fern: 68, dandelion: 69, poppy: 70 });
    const cells = (a: { readonly at: readonly number[]; readonly to?: readonly number[] }) => a.at.reduce((n, v, i) => n * (Math.abs((a.to ?? a.at)[i]! - v) + 1), 1);
    const count = (id: Sp8aPoseId, of: object | string) => SP8A_READINGS[id]!.flatMap((r) => (r.kind === 'count' && JSON.stringify(r.of) === JSON.stringify(of) ? [[r.atS, r.min, r.max]] : []));
    // One voxel holds the block and the water at once.
    const both = SP8A_READINGS.leavesWater!.filter((r) => r.kind === 'voxel');
    expect(both.map((r) => r.is)).toEqual([{ state: 66 }, 'water', { state: 66 }, 'water']);
    expect([both[0]!.at, both[2]!.at]).toEqual([both[1]!.at, both[3]!.at]);
    expect(count('leavesWater', { state: 66 })).toEqual([[2, 28, 28]]);
    expect(SP8A_ACTIONS.leavesWater!.filter((a) => a.state === 66).reduce((n, a) => n + cells(a), 0)).toBe(28);
    // A row of each plant; the water comes after their reading and leaves air with water in each row.
    const rows = SP8A_ACTIONS.plants!.slice(0, 4);
    expect(rows.map((a) => [a.state, cells(a), a.afterS])).toEqual([[68, 6, 0], [69, 6, 0], [70, 6, 0], [67, 6, 0]]);
    for (const { state } of rows) expect(count('plants', { state })).toEqual([[1, 6, 6]]);
    expect(SP8A_ACTIONS.plants!.slice(4).map((a) => [a.state, a.fluid, a.afterS])).toEqual([[0, SMOKE_FULL_BUCKET, 2]]);
    expect([count('plants', { state: 0 }), count('plants', 'water')]).toEqual([[[6, 4, 4]], [[6, 4, 4]]]);
    // The whole wall stands and the fall behind it has its 9 voxels of water.
    expect(SP8A_ACTIONS.glassFlow!.map((a) => [a.state, cells(a)])).toEqual([[31, 45]]);
    expect([count('glassFlow', { state: 31 }), count('glassFlow', 'water')]).toEqual([[[10, 45, 45]], [[10, 9, 9]]]);
    expect(SP8A_ACTIONS.abyssTorch!.map((a) => [a.state, a.to])).toEqual([[SMOKE_STATE.torch, undefined]]);
    expect(SP8A_SEQUENCES).toEqual({ plants: [1, 6], abyssTorch: [0, 3] });
  });

  test.each(EDITING)('%s: each action\'s voxel holds the JSON\'s `seen` on the generated world', (id) => {
    const e = readSp8a().poses[id]!;
    expect(generatedAt(e.profile, e.action.map((a) => a.at))).toEqual(e.seen);
  });

  test('each of the eleven opens at its own corner, open at the eye\'s height (terrainSolidAt)', () => {
    const dc = createDensityContext(createGenContext(seedFromInput('42'), resolveProfile('default')));
    for (const id of NEW) {
      const pose: CaveExamplePose = SP8A_POSES[id];
      expect([pose.x, pose.z], id).toEqual(cornerOf(pose));
      for (const dx of [-1, 0]) for (const dz of [-1, 0]) expect(terrainSolidAt(aquiferOf(dc.ctx), dc, pose.x + dx, Math.floor(pose.y), pose.z + dz), `${id} ${dx},${dz}`).toBe(false);
    }
  });

  test('the borders run from one biome into the other, the savanna\'s to its olive; the other places are in theirs', () => {
    const ctx = createGenContext(seedFromInput('42'), resolveProfile('default'));
    const p = newPointRecord();
    /** The biome, temperature and humidity `d` blocks ahead of a link's eye. */
    const ahead = (id: Sp8aPoseId, d: number) => {
      const { x, z, yaw } = SP8A_POSES[id];
      const r = (yaw * Math.PI) / 180;
      samplePoint(ctx, Math.round(x + d * Math.sin(r)), Math.round(z - d * Math.cos(r)), false, p);
      return { biome: SURFACE_BIOMES[p.biome]!, t: p.T, h: p.H };
    };
    const biomes = (id: Sp8aPoseId) => [...new Set([0, 40, 80, 120, 160].map((d) => ahead(id, d).biome))];
    expect(biomes('borderSavanna')).toEqual(['birch_forest', 'savanna']);
    expect(biomes('borderTaiga')).toEqual(['meadow', 'taiga']);
    expect(biomes('borderForest')).toEqual(['forest', 'dark_forest']);
    expect(biomes('savannaAfar')).toEqual(['savanna']);
    expect([ahead('packedIce', 0).biome, ahead('badlands', 0).biome]).toEqual(['frozen_peaks', 'badlands']);
    // Task 17's place stayed at a humidity of 0.38, green; from about -0.4 down the savanna's grass is olive (ruling C94).
    const dry = ahead('borderSavanna', 160);
    expect(dry.t).toBeGreaterThan(0.4);
    expect(dry.h).toBeLessThan(-0.4);
  });

  test('each known place is an older link\'s or shot\'s, at its own corner; every link opens its place, its page in the smoke at noon in the capture mode', () => {
    const { meadow, river, entrance, lush, dripstone, abyss } = SP8A_POSES;
    expect({ meadow, river, entrance, lush, dripstone, abyss }).toEqual({
      meadow: { x: 0.5, y: 125, z: 0.5, yaw: 270, pitch: -12, profile: 'default' },
      // SP7e's river, seen from over the water: its own link (`currentRiver`) opens under it.
      river: { x: 64, y: 67, z: 467, yaw: 320, pitch: -12, profile: 'default' },
      entrance: { ...entranceShotPose(), profile: 'default' },
      lush: sp6bPose('lush'),
      dripstone: sp6bPose('dripstone'),
      abyss: sp6bPose('abyss'),
    });
    for (const id of SP8A_POSE_IDS) {
      const pose: CaveExamplePose = SP8A_POSES[id];
      const url = new URL(`/${sp8aShotQuery(id)}`, 'http://127.0.0.1');
      expect(decodeMapState(url.hash.slice(1)).state, id).toEqual({ ...DEFAULT_MAP_STATE, profile: 'default' });
      const q = parseWorldQuery(url.searchParams);
      const [x, z] = cornerOf(pose);
      expect([q.at, q.y, q.yaw, q.pitch, q.rd, q.renderer, q.shot, q.time, url.searchParams.get('wiTest')], id)
        .toEqual([{ x, z }, pose.y, pose.yaw, pose.pitch, SHOT_RD, 'batch', true, 12, '1']);
      // The link the user gets: the same place and world, the page as it opens by itself.
      const link = sp8aLink(id);
      expect(link, id).toMatch(/^\/\?at=-?\d+,-?\d+&y=-?[\d.]+&yaw=[\d.]+&pitch=-?[\d.]+&rd=12#/);
      const own = new URL(link, 'http://127.0.0.1');
      const lq = parseWorldQuery(own.searchParams);
      expect([lq.at, lq.y, lq.yaw, lq.pitch, lq.rd, lq.renderer, lq.shot, own.searchParams.get('wiTest'), own.hash], id)
        .toEqual([q.at, q.y, q.yaw, q.pitch, SHOT_RD, null, false, null, url.hash]);
    }
  });

  test('the gallery\'s step runs before the SP8a links, so one command gives its picture too', () => {
    const start = src.indexOf('async function runLinks(');
    const run = src.slice(start, src.indexOf('\n}\n', start));
    const gallery = run.indexOf("if (links === 'sp8a') await runTextures(t);");
    expect(gallery).toBeGreaterThan(-1);
    expect(run.indexOf('t.step(')).toBeGreaterThan(gallery);
    expect(run).toContain("case 'sp8a': return linkShots(t, SP8A_LINK_SET);");
    expect(src).toContain('  await runTextures(t);\n');
  });
});

describe('SP8b1\'s review links (SP8b1 spec §10)', () => {
  const src = readFileSync(new URL('../tools/uiSmoke.ts', import.meta.url), 'utf8');
  type P3 = [number, number, number];
  type Sp8b1FilePose = {
    x: number; y: number; z: number; yaw: number; pitch: number; profile: 'default'; at: [number, number]; from: string; shows: string;
    action: Array<{ at: P3; state: number; fluid: number; afterS: number }>; seen: Array<{ state: number; fluid: number }>;
    readings: Sp7eReading[]; sequence: number[] | null; nightVision: boolean; shots: string[];
  };
  const file = JSON.parse(readFileSync(new URL('../../docs/superpowers/specs/assets/sp8b1/links.examples.json', import.meta.url), 'utf8')) as {
    id: string; seed: string; head: string; source: string; xray: string[]; cutLine: unknown; poses: Record<string, Sp8b1FilePose>;
  };
  const LINKS: readonly Sp8b1PoseId[] = [
    'oreCave', 'oreDeep', 'rubies', 'oreHeat', 'oreCliff', 'seaEdge', 'seaBreak', 'seaBelow', 'iceRiver', 'iceLake',
    'lavaDesert', 'lavaSavanna', 'lavaBadlands', 'lavaHills', 'contactRock', 'xraySea', 'cutOres',
  ];
  /** The links that edit the world. */
  const EDITING = ['seaBreak', 'lavaHills'] as const;
  /** Per link, what the generated world with every step on holds at its actions, its readings' voxels and round its eye. */
  const worlds = new Map<Sp8b1PoseId, { seen: unknown[]; readings: number[][]; eye: Array<{ state: number; fluid: number }> }>();
  const worldOf = (id: Sp8b1PoseId) => {
    let w = worlds.get(id);
    if (w === undefined) {
      const { x, y, z } = SP8B1_POSES[id];
      const actions = (SP8B1_ACTIONS[id] ?? []).map((a) => a.at);
      const eye = [-1, 0].flatMap((dx) => [-1, 0].map((dz): P3 => [x + dx, Math.floor(y), z + dz]));
      const boxes = SP8B1_READINGS[id].map(readingVoxels);
      const all = generatedAt('default', [...actions, ...eye, ...boxes.flat()]);
      let i = actions.length + eye.length;
      const readings = boxes.map((b) => all.slice(i, i += b.length).map((v) => (v.state << 8) | v.fluid));
      worlds.set(id, w = { seen: all.slice(0, actions.length), eye: all.slice(actions.length, actions.length + eye.length), readings });
    }
    return w;
  };

  test('--links sp8b1 runs that set alone', () => {
    expect(LINK_SET_NAMES).toContain('sp8b1');
    expect(parseArgs(['--links', 'sp8b1'])).toEqual({ build: true, profileDir: null, shots: null, links: 'sp8b1' });
    const start = src.indexOf('async function runLinks(');
    const run = src.slice(start, src.indexOf('\n}\n', start));
    expect(run).toMatch(/case 'sp8b1':\n\s+await linkShots\(t, SP8B1_LINK_SET\);\n\s+return cutLineShot\(t\);/);
  });

  test('the SP8B1 constants mirror links.examples.json; each place says what it must show', () => {
    expect([file.id, file.seed]).toEqual(['sp8b1.links.examples', '42']);
    expect(file.head).toMatch(/^[0-9a-f]{40}$/);
    expect(SP8B1_POSE_IDS).toEqual(LINKS);
    expect(Object.keys(file.poses)).toEqual(LINKS);
    expect(file.xray).toEqual(SP8B1_XRAY);
    expect(file.cutLine).toEqual(SP8B1_CUT_LINE);
    for (const id of LINKS) {
      const e = file.poses[id]!;
      expect(Object.keys(e), id).toEqual(['x', 'y', 'z', 'yaw', 'pitch', 'profile', 'at', 'from', 'shows', 'action', 'seen', 'readings', 'sequence', 'nightVision', 'shots']);
      expect({ x: e.x, y: e.y, z: e.z, yaw: e.yaw, pitch: e.pitch, profile: e.profile }, id).toEqual(SP8B1_POSES[id]);
      expect(e.at, id).toEqual([e.x, e.z]);
      expect(e.action, id).toEqual(SP8B1_ACTIONS[id] ?? []);
      expect(e.seen.length, id).toBe(e.action.length);
      expect(e.readings, id).toEqual(SP8B1_READINGS[id]);
      expect(e.sequence, id).toEqual(SP8B1_SEQUENCES[id] ?? null);
      expect(e.nightVision, id).toBe(SP8B1_NIGHT_VISION.includes(id));
      expect(e.shots, id).toEqual((SP8B1_SEQUENCES[id] ?? [null]).map((t) => sp8b1ShotFile(id, t)));
      expect(e.from.length, id).toBeGreaterThan(10);
      expect(e.shows.length, id).toBeGreaterThan(40);
      // A link that edits says how to do it by hand.
      expect(e.shows.includes('By hand: '), id).toBe(e.action.length > 0);
    }
    expect(SP8B1_SHOTS).toEqual([...LINKS.flatMap((id) => file.poses[id]!.shots), 'review-cut-ores-line.png']);
    expect(new Set(SP8B1_SHOTS).size).toBe(SP8B1_SHOTS.length);
    expect([sp8b1ShotFile('oreCave'), sp8b1ShotFile('lavaHills', 21.25)]).toEqual(['review-ore-cave.png', 'review-lava-hills-21.25s.png']);
  });

  test('the states are the registry\'s; every link reads, the two that edit after their edit; the set runs them', () => {
    const stateOf = (id: string) => REGISTRY.stateOf(REGISTRY.typeId(id));
    expect(SP8B1_STATE).toEqual({
      ice: stateOf('ice'), coal: stateOf('coal_ore'), iron: stateOf('iron_ore'), copper: stateOf('copper_ore'), ruby: stateOf('ruby_ore'),
      deepGold: stateOf('deepslate_gold_ore'), deepLapis: stateOf('deepslate_lapis_ore'), deepDiamond: stateOf('deepslate_diamond_ore'),
    });
    expect(Object.keys(SP8B1_ACTIONS)).toEqual(EDITING);
    expect(Object.keys(SP8B1_READINGS)).toEqual(LINKS);
    for (const id of LINKS) {
      const last = SP8B1_ACTIONS[id]?.at(-1)?.afterS;
      expect(SP8B1_READINGS[id].length, id).toBeGreaterThan(0);
      for (const r of SP8B1_READINGS[id]) expect(last === undefined ? r.atS === 0 : r.atS > last, `${id} at ${r.atS} s`).toBe(true);
    }
    expect([SP8B1_LINK_SET.actions, SP8B1_LINK_SET.readings, SP8B1_LINK_SET.sequences, SP8B1_LINK_SET.nightVision, SP8B1_LINK_SET.xray])
      .toEqual([SP8B1_ACTIONS, SP8B1_READINGS, SP8B1_SEQUENCES, SP8B1_NIGHT_VISION, SP8B1_XRAY]);
  });

  test.each(LINKS)('%s: the generated world with every step on holds the JSON\'s `seen` and its readings, or not yet what its action does', (id) => {
    const e = file.poses[id]!;
    const world = worldOf(id);
    expect(world.seen).toEqual(e.seen);
    const holds = SP8B1_READINGS[id].map((r, i) => {
      if (r.kind === 'feet') throw new Error('a reading of voxels');
      return readingHolds(r, world.readings[i]!);
    });
    if (e.action.length === 0) expect(holds.map((h) => h.ok), holds.map((h) => h.read).join('; ')).toEqual(holds.map(() => true));
    else expect(holds[0]!.ok, holds[0]!.read).toBe(false);
  });

  test.each(EDITING)('%s: its action, played through the page\'s own hooks, gives its readings at their seconds', async (id) => {
    const actions = SP8B1_ACTIONS[id]!;
    const [ax, ay, az] = actions[0]!.at;
    const run = await storeSimRunOf({
      seed: '42', profile: 'default', cx0: (ax >> 4) - 2, cz0: (az >> 4) - 2, w: 5, h: 5, workerDir: 'reviewLinkWorker', disc: null, threads: 1, cache: false,
    });
    const { store } = run.view;
    const valueAt = (x: number, y: number, z: number): number => (store.blockAt(x, y, z) << 8) | store.fluidAt(x, y, z);
    // `linkActions`' edit hook over the store: the batch it builds reaches the simulation's own `applyEdits`.
    const none = new Uint32Array(0);
    const post = (edits: readonly Edit[]): Promise<EditOutcome> => {
      run.edit(edits);
      return Promise.resolve({ ok: true, prev: none, next: none, gathered: new Int32Array(0), gatheredPrev: none, gatheredNext: none, takenFluid: 0, takenEighths: 0 });
    };
    const edit = createHookEdit(post, valueAt);
    const hole = (AIR << 8) | WATER_SOURCE;
    if (id === 'seaBreak') {
      // The action writes its value as it is: it must name what a player's click leaves there (SP8b1 spec §4.6).
      const ice = valueAt(ax, ay, az);
      run.edit([{ x: ax, y: ay, z: az, op: 'set', value: AIR << 8, expect: ice, looseFluid: true }]);
      expect(valueAt(ax, ay, az), 'a click\'s break').toBe(hole);
      expect((actions[0]!.state << 8) | actions[0]!.fluid, 'the action\'s value').toBe(hole);
      run.edit([{ x: ax, y: ay, z: az, op: 'revert', value: 0, expect: hole }]);
      expect(valueAt(ax, ay, az), 'the ice back').toBe(ice);
    }
    for (const a of actions) {
      expect([a.afterS, a.take, a.undo, a.tool], 'an edit, at once').toEqual([0, undefined, undefined, undefined]);
      expect(await edit(...a.at, a.state, a.fluid)).toBe('ok');
    }
    // The hole in the ice is full in the first picture too.
    if (id === 'seaBreak') expect(valueAt(ax, ay, az), 'at once').toBe(hole);
    let ticks = 0;
    for (const r of SP8B1_READINGS[id]) {
      if (r.kind === 'feet') throw new Error('a reading of voxels');
      for (; ticks < r.atS * SHOT_TPS; ticks++) run.tick();
      const { ok, read } = readingHolds(r, readingVoxels(r).map(([x, y, z]) => valueAt(x, y, z)));
      expect(ok, `${r.kind} at ${r.atS} s: ${read}`).toBe(true);
    }
    if (id === 'seaBreak') expect(valueAt(ax, ay, az), 'a source, not water that runs in').toBe(hole);
    assertDecoratedReads(run, id);
  });

  test('each link opens at its own corner, open at the eye\'s height (the generated world)', () => {
    for (const id of LINKS) {
      const { eye } = worldOf(id);
      expect(eye.map((v) => v.state), id).toEqual([0, 0, 0, 0]);
      // Only seaBelow's eye is under water.
      expect(eye.every((v) => (v.fluid !== 0) === (id === 'seaBelow')), id).toBe(true);
    }
  });

  test('the places are in their biomes; each lava lake is in a chunk whose draw passes; the contact\'s chunk is in C42', () => {
    const ctx = createGenContext(seedFromInput('42'), resolveProfile('default'));
    const p = newPointRecord();
    const biomeAt = (x: number, z: number) => { samplePoint(ctx, x, z, false, p); return SURFACE_BIOMES[p.biome]!; };
    const { rubies, oreHeat, oreCliff, iceRiver, iceLake, contactRock } = SP8B1_POSES;
    expect([rubies, oreHeat, iceRiver, iceLake].map((e) => biomeAt(e.x, e.z))).toEqual(['desert', 'desert', 'frozen_river', 'snowy_slopes']);
    expect(SP8B1_READINGS.oreCliff.every((r) => r.kind === 'voxel' && r.at[1] >= 110)).toBe(true);
    expect(oreCliff.y).toBeGreaterThan(110);
    const lakes = { lavaDesert: 'desert', lavaSavanna: 'savanna', lavaBadlands: 'badlands', lavaHills: 'windswept_hills' } as const;
    /** The centres of a chunk's eight outlines, x and z in turn. */
    const centres = new Float64Array(16);
    for (const [id, biome] of Object.entries(lakes) as Array<[keyof typeof lakes, 'desert' | 'savanna' | 'badlands' | 'windswept_hills']>) {
      const box = SP8B1_READINGS[id].at(-1)!;
      if (box.kind !== 'count') throw new Error('a count of the lake');
      const [cx, cz] = [box.from[0] >> 4, box.from[2] >> 4];
      expect([box.to[0] >> 4, box.to[2] >> 4], id).toEqual([cx, cz]);
      expect(lavaLakeDraw(ctx.seed, cx, cz), id).toBeLessThan(LAVA_LAKE_CHANCE[biome]!);
      lavaLakeCentres(ctx.seed, cx, cz, centres);
      const own = Array.from({ length: 8 }, (_, k) => biomeAt(cx * 16 + Math.floor(centres[2 * k]!), cz * 16 + Math.floor(centres[2 * k + 1]!)));
      expect(own, id).toContain(biome);
    }
    // The plan's window C42: 6 x 6 columns from (-194, -110).
    expect([Math.floor(contactRock.x / 16) + 194, Math.floor(contactRock.z / 16) + 110].every((d) => d >= 0 && d < 6)).toBe(true);
  });

  test('cutOres stands on the cut line, which goes through lavaHills\' lake and shows the map 1 to 1', () => {
    const { a, b, view } = SP8B1_CUT_LINE;
    const { x, z } = SP8B1_POSES.cutOres;
    expect([a[1], b[1], view.z, z]).toEqual([3, 3, 3, 3]);
    expect([view.x - a[0], b[0] - view.x, view.bpp]).toEqual([128, 128, 1]);
    expect(x).toBeGreaterThan(a[0]);
    for (const r of SP8B1_READINGS.cutOres) expect(r.kind === 'voxel' && r.at[2] === 3 && r.at[0] > a[0] && r.at[0] < b[0]).toBe(true);
  });

  test('every link opens its place in flight at RD 12, its page in the smoke at noon in the capture mode', () => {
    for (const id of LINKS) {
      const pose = SP8B1_POSES[id];
      const shot = new URL(`/${sp8b1ShotQuery(id)}`, 'http://127.0.0.1');
      expect(decodeMapState(shot.hash.slice(1)).state, id).toEqual({ ...DEFAULT_MAP_STATE, profile: 'default' });
      const q = parseWorldQuery(shot.searchParams);
      expect([q.at, q.y, q.yaw, q.pitch, q.rd, q.renderer, q.shot, q.time, shot.searchParams.get('wiTest')], id)
        .toEqual([{ x: pose.x, z: pose.z }, pose.y, pose.yaw, pose.pitch, SHOT_RD, 'batch', true, 12, '1']);
      const link = sp8b1Link(id);
      expect(link, id).toMatch(/^\/\?at=-?\d+,-?\d+&y=-?[\d.]+&yaw=[\d.]+&pitch=-?[\d.]+&rd=12#/);
      const own = new URL(link, 'http://127.0.0.1');
      const lq = parseWorldQuery(own.searchParams);
      expect([lq.at, lq.y, lq.yaw, lq.pitch, lq.rd, lq.renderer, lq.shot, own.searchParams.get('wiTest'), own.hash], id)
        .toEqual([q.at, q.y, q.yaw, q.pitch, SHOT_RD, null, false, null, shot.hash]);
    }
  });
});

describe('SP8c1\'s review links: the sound (SP8c1 plan, Task 24b)', () => {
  const src = readFileSync(new URL('../tools/uiSmoke.ts', import.meta.url), 'utf8');
  type Sp8c1FilePose = {
    x: number; y: number; z: number; yaw: number; pitch: number; profile: 'default'; at: [number, number]; from: string; hear: string;
    places: PlaceId[]; readings: Sp8c1Reading[];
  };
  const file = JSON.parse(readFileSync(new URL('../../docs/superpowers/specs/assets/sp8c1/links.examples.json', import.meta.url), 'utf8')) as {
    id: string; seed: string; head: string; source: string; poses: Record<string, Sp8c1FilePose>;
  };
  const LINKS: readonly Sp8c1PoseId[] = [
    'beachForest', 'river', 'frozenSea', 'mountain', 'volcano', 'openSea', 'climb', 'tunnel', 'abyss', 'underWater',
  ];
  const table = createBiomeTable(SURFACE_BIOMES);
  const voxelsOf = (id: Sp8c1PoseId) => SP8C1_READINGS[id].flatMap((r) => (r.kind === 'voxel' ? [r] : []));
  /** The voxels across which `tunnel`'s cave is measured, on both sides: one more than the 8 it must pass. */
  const ACROSS = 9;
  /** `tunnel`'s walk: this many blocks west of its eye, in the passage's own row. */
  const TUNNEL_WALK = 13;
  /** Per link, the generated columns that its eye, its voxels and, in `tunnel`, its walk lie in. */
  const views = new Map<Sp8c1PoseId, Promise<Awaited<ReturnType<typeof genRegion>>['view']>>();
  const viewOf = (id: Sp8c1PoseId) => {
    let v = views.get(id);
    if (v === undefined) {
      const { x, z } = SP8C1_POSES[id];
      const at = [[x - 1, z - 1], [x, z], ...voxelsOf(id).map((r) => [r.at[0], r.at[2]])];
      if (id === 'tunnel') at.push([x - TUNNEL_WALK - ACROSS, z - 1 - ACROSS], [x + ACROSS, z + ACROSS]);
      const [cx, cz] = [at.map((c) => c[0]! >> 4), at.map((c) => c[1]! >> 4)];
      const [cx0, cz0] = [Math.min(...cx), Math.min(...cz)];
      v = genRegion({
        seed: '42', params: resolveProfile('default'), cx0, cz0, w: Math.max(...cx) - cx0 + 1, h: Math.max(...cz) - cz0 + 1, upTo: 'D', order: 'spiral', threads: 1,
      }).then((r) => r.view);
      views.set(id, v);
    }
    return v;
  };

  test('--links sp8c1 runs that set alone, and it is the last', () => {
    expect(LINK_SET_NAMES).toEqual(['sp7e', 'sp8a', 'sp8b1', 'sp8c1']);
    expect(parseArgs(['--skip-build', '--links', 'sp8c1'])).toEqual({ build: false, profileDir: null, shots: null, links: 'sp8c1' });
    const start = src.indexOf('async function runLinks(');
    expect(src.slice(start, src.indexOf('\n}\n', start))).toMatch(/case 'sp8c1': return linkShots\(t, SP8C1_LINK_SET\);/);
  });

  test('the SP8C1 constants mirror links.examples.json; each place says in words what is heard there', () => {
    expect([file.id, file.seed]).toEqual(['sp8c1.links.examples', '42']);
    expect(file.head).toMatch(/^[0-9a-f]{40}$/);
    expect(SP8C1_POSE_IDS).toEqual(LINKS);
    expect(Object.keys(file.poses)).toEqual(LINKS);
    expect(Object.keys(SP8C1_READINGS)).toEqual(LINKS);
    for (const id of LINKS) {
      const e = file.poses[id]!;
      expect(Object.keys(e), id).toEqual(['x', 'y', 'z', 'yaw', 'pitch', 'profile', 'at', 'from', 'hear', 'places', 'readings']);
      expect({ x: e.x, y: e.y, z: e.z, yaw: e.yaw, pitch: e.pitch, profile: e.profile }, id).toEqual(SP8C1_POSES[id]);
      expect(e.at, id).toEqual([e.x, e.z]);
      expect(e.readings, id).toEqual(SP8C1_READINGS[id]);
      expect(e.from.length, id).toBeGreaterThan(10);
      expect(e.hear.length, id).toBeGreaterThan(40);
    }
    expect([SP8C1_LINK_SET.ids, SP8C1_LINK_SET.readings, SP8C1_LINK_SET.actions]).toEqual([LINKS, SP8C1_READINGS, {}]);
  });

  test('each link reads a voxel at once, and then its beds: at least 2 and no more than its places have by day, none in the abyss', () => {
    for (const id of LINKS) {
      const readings = SP8C1_READINGS[id];
      expect(readings.map((r) => r.kind), id).toEqual([...voxelsOf(id).map(() => 'voxel'), 'beds']);
      expect(voxelsOf(id).length, id).toBeGreaterThan(0);
      expect(voxelsOf(id).every((r) => r.atS === 0), id).toBe(true);
      const beds = readings.at(-1)!;
      if (beds.kind !== 'beds') throw new Error('the beds last');
      const day = file.poses[id]!.places.reduce((n, p) => n + PLACE_SPECS[p]!.beds.filter((b) => b.warmNights !== true).length, 0);
      expect([beds.min, beds.max], id).toEqual(id === 'abyss' ? [0, 0] : [2, day]);
      expect(beds.atS, id).toBeGreaterThan(0);
    }
  });

  test.each(LINKS)('%s: the generated world holds its voxels, its biome or cave, and the place\'s own rule', async (id) => {
    const { x, y, z } = SP8C1_POSES[id];
    const v = await viewOf(id);
    for (const r of voxelsOf(id)) {
      const { ok, read } = readingHolds(r, [(v.block(...r.at) << 8) | v.fluid(...r.at)]);
      expect(ok, `${r.at.join(', ')}: ${read}`).toBe(true);
    }
    const places = file.poses[id]!.places;
    const placeAt = (px: number, pz: number): PlaceId => PLACES[table.place[v.biome(px, pz)]!]!;
    const eyeY = Math.floor(y);
    for (const [dx, dz] of [[-1, -1], [-1, 0], [0, -1], [0, 0]] as const) {
      expect(v.block(x + dx, eyeY, z + dz), 'the eye in the open').toBe(0);
      expect(fluidType(v.fluid(x + dx, eyeY, z + dz)), 'water at the eye').toBe(id === 'underWater' ? FLUID_WATER : 0);
    }
    const biome = SURFACE_BIOMES[v.biome(x, z)]!;
    const cave = caveBiomeOf(v.tag(x, eyeY, z));
    const ground = v.worldSurfaceWG(x, z);
    /** Blocks along the ground from the eye to the link's water voxel. */
    const toWater = (): number => {
      const w = voxelsOf(id).find((r) => r.is === 'water')!;
      expect(w.at[1], 'at the sea\'s level').toBe(SEA_LEVEL);
      return Math.hypot(w.at[0] - x, w.at[2] - z);
    };
    switch (id) {
      case 'beachForest': case 'river':
        expect(places).toEqual(id === 'river' ? ['meadow', 'river'] : ['forest', 'coast']);
        expect(placeAt(x, z)).toBe(places[0]);
        expect(toWater()).toBeGreaterThanOrEqual(8);
        expect(toWater()).toBeLessThanOrEqual(20);
        expect(y - ground, 'at walking height').toBeCloseTo(1.62, 5);
        break;
      case 'frozenSea':
        // The snowy land and the sea, both heard (D §5.4).
        expect([biome, placeAt(x, z), places]).toEqual(['snowy_beach', 'snow', ['snow', 'coast']]);
        expect(toWater()).toBeGreaterThanOrEqual(8);
        expect(toWater()).toBeLessThanOrEqual(20);
        expect(y - ground, 'at walking height').toBeCloseTo(1.62, 5);
        break;
      case 'mountain':
        expect(ground).toBeGreaterThanOrEqual(150);
        expect([table.high[v.biome(x, z)], places]).toEqual([1, ['mountain']]);
        break;
      case 'volcano':
        expect(ground).toBeGreaterThanOrEqual(150);
        expect([biome, places]).toEqual(['volcano', ['volcano']]);
        break;
      case 'openSea': expect([biome, places]).toEqual(['deep_ocean', ['coast']]); break;
      case 'climb':
        expect([placeAt(x, z), places]).toEqual(['forest', ['forest']]);
        expect(y - ground).toBe(20);
        break;
      case 'tunnel': expect([cave, places]).toEqual([CAVE_BIOME.lush, ['lush-cave']]); break;
      case 'abyss': expect([cave, places]).toEqual([CAVE_BIOME.abyss, ['abyss']]); break;
      case 'underWater':
        expect([biome, places]).toEqual(['ocean', ['coast']]);
        expect(y).toBeLessThanOrEqual(58);
        break;
    }
  });

  test('tunnel: 2 to 3 wide round the eye and for 11 blocks of the walk west, which then opens into a cave over 8 wide both ways', async () => {
    const v = await viewOf('tunnel');
    const { x, y, z } = SP8C1_POSES.tunnel;
    const open = (bx: number, by: number, bz: number): boolean => COLLIDE[v.block(bx, by, bz)] === 0 && v.fluid(bx, by, bz) === 0;
    /** The open blocks in a row through a voxel along x or z, as far as `ACROSS` on each side. */
    const across = (bx: number, by: number, bz: number, dx: number, dz: number): number => {
      let n = 1;
      for (const s of [1, -1]) for (let k = 1; k <= ACROSS && open(bx + s * k * dx, by, bz + s * k * dz); k++) n++;
      return n;
    };
    /** At the eye's height over a floor: the narrower and the wider way. */
    const widths = (bx: number, floor: number, bz: number): [number, number] => {
      const [a, b] = [across(bx, floor + 1, bz, 1, 0), across(bx, floor + 1, bz, 0, 1)];
      return [Math.min(a, b), Math.max(a, b)];
    };
    const feet = Math.floor(y - 1.62 + 1e-6);
    for (const [dx, dz] of [[-1, -1], [-1, 0], [0, -1], [0, 0]] as const) {
      const [narrow] = widths(x + dx, feet, z + dz);
      expect(narrow === 2 || narrow === 3, `${narrow} wide at the eye's ${dx}, ${dz}`).toBe(true);
    }
    const walk: Array<[number, number]> = [];
    let floor = feet;
    for (let d = 1; d <= TUNNEL_WALK; d++) {
      const bx = x - d;
      const next = [floor, floor + 1, floor - 1].find((f) => open(bx, f, z - 1) && open(bx, f + 1, z - 1) && !open(bx, f - 1, z - 1));
      if (next === undefined) throw new Error(`no way on foot at ${bx}`);
      if (next > floor) expect(open(bx + 1, floor + 2, z - 1), `room to step up to ${bx}`).toBe(true);
      floor = next;
      expect(caveBiomeOf(v.tag(bx, floor + 1, z - 1)), `lush at ${bx}`).toBe(CAVE_BIOME.lush);
      walk.push(widths(bx, floor, z - 1));
    }
    expect(walk.slice(0, 11).map(([narrow]) => narrow)).toEqual([2, 2, 2, 2, 2, 2, 2, 2, 2, 3, 3]);
    for (const [narrow] of walk.slice(11)) expect(narrow).toBeGreaterThan(8);
  });

  test('openSea is over 64 blocks from land on every side', () => {
    const ctx = createGenContext(seedFromInput('42'), resolveProfile('default'));
    const p = newPointRecord();
    const { x, z } = SP8C1_POSES.openSea;
    const kinds = new Set<number>();
    for (let dz = -80; dz <= 80; dz += 8) for (let dx = -80; dx <= 80; dx += 8) kinds.add(table.water[samplePoint(ctx, x + dx, z + dz, false, p).biome]!);
    // 1 and 2: sea, and deep sea.
    expect([...kinds].filter((k) => k !== 1 && k !== 2), 'land or a river').toEqual([]);
  });

  test('the sea ice 40 blocks west and 56 south of (1432, 1710), over `ocean`, sounds like snow, not only the beach beside it (D §14)', async () => {
    const [x, z] = [1392, 1766];
    // The land within 16 blocks, which is what sounds: 3 × 3 columns. Beyond them nothing is published to the listener.
    const [cx0, cz0] = [(x >> 4) - 1, (z >> 4) - 1];
    const { view: v } = await genRegion({ seed: '42', params: resolveProfile('default'), cx0, cz0, w: 3, h: 3, upTo: 'D', order: 'spiral', threads: 1 });
    expect([SURFACE_BIOMES[v.biome(x, z)], v.block(x, SEA_LEVEL, z)]).toEqual(['ocean', ICE]);
    const publishedAt = (px: number, pz: number): boolean => px >> 4 >= cx0 && px >> 4 < cx0 + 3 && pz >> 4 >= cz0 && pz >> 4 < cz0 + 3;
    const y = v.worldSurfaceWG(x, z) + 1.62;
    const reader = {
      publishedAt,
      blockAt: (px: number, py: number, pz: number) => (publishedAt(px, pz) ? v.block(px, py, pz) : -1),
      fluidAt: (px: number, py: number, pz: number) => (publishedAt(px, pz) ? v.fluid(px, py, pz) : 0),
      // Not lit at this stage: the whole sky.
      lightAt: (px: number, _py: number, pz: number) => (publishedAt(px, pz) ? 0xf0 : -1),
      caveAt: (px: number, py: number, pz: number) => (publishedAt(px, pz) ? v.tag(px, py, pz) : -1),
      surfaceBiomeAt: (px: number, pz: number) => (publishedAt(px, pz) ? v.biome(px, pz) : -1),
      heightAt: (_kind: string, px: number, pz: number) => (publishedAt(px, pz) ? v.worldSurfaceWG(px, pz) : null),
    };
    const heard = createHeard();
    for (let i = 0; i < 33; i++) listen(reader, table.water, x, y, z, false, heard);
    const director = createDirector(table);
    const input = { heard, x, y, z, night: 0, dt: 1 / 60, jumped: false, ready: () => true };
    let scene = director.step(input);
    for (let i = 0; i < 600; i++) scene = director.step(input);
    expect(scene.weight[PLACES.indexOf('snow')]).toBeGreaterThan(0.8);
  });

  test('linkShots reads the beds of every link that has them, last, and checkBeds clicks before it waits', () => {
    const body = (name: string): string => {
      const start = src.indexOf(`async function ${name}`);
      expect(start, name).toBeGreaterThan(-1);
      return src.slice(start, src.indexOf('\n}\n', start));
    };
    expect(body('linkShots<')).toMatch(/\n      for \(const r of set\.readings\?\.\[id\] \?\? \[\]\) if \(r\.kind === 'beds'\) await checkBeds\(t, `\$\{set\.label\}: \$\{id\}`, r\);\n    \}\n  \} finally/);
    expect(body('checkBeds(')).toMatch(/\n  await p\.clickAt\(VIEWPORT\.width \/ 2, VIEWPORT\.height \/ 2\);\n  await p\.until\('window\.__wiBeds\.at !== null'[^\n]*\n  const r = bedsReading\([^\n]*\n  t\.check\(r\.ok, /);
  });

  test('where the smoke waits for a bed the ambience makes no pause, stored before the page opens and put back after (SP8c1 spec §5.6)', () => {
    const body = (name: string): string => src.slice(src.indexOf(`async function ${name}`), src.indexOf('\n}\n', src.indexOf(`async function ${name}`)));
    for (const [name, opens] of [['runWorldSound(', "await sounding('the fatal')"], ['linkShots<', 'await openCavePage(']] as const) {
      const run = body(name), put = run.indexOf("const turns = await storeTurns(p, 'always');\n  try {");
      expect(put, name).toBeGreaterThan(-1);
      expect(run.indexOf(opens), name).toBeGreaterThan(put);
      expect(run.slice(run.lastIndexOf('} finally {')), name).toContain('await storeTurns(p, turns)');
    }
    expect(AMBIENCE_TURNS).toContain('always');
    expect(Object.keys(SETTINGS_DEFAULTS)).toContain('ambienceTurns');
  });

  test('a reading of the beds: enough at its second, never too many on the way, one context and one worker', () => {
    const counts = { voices: 1, beds: 5, sources: 9, contexts: 1, workers: 1, played: 0 };
    const some = { atS: 30, kind: 'beds', min: 2, max: 8 } as const;
    const none = { atS: 30, kind: 'beds', min: 0, max: 0 } as const;
    expect(bedsReading(some, { most: 8, at: counts })).toEqual({ ok: true, read: '5 beds, 8 at most since the click, 1 context(s), 1 worker(s)' });
    expect(bedsReading(some, { most: 5, at: { ...counts, beds: 1 } }).ok).toBe(false);
    expect(bedsReading(some, { most: 9, at: counts }).ok).toBe(false);
    expect(bedsReading(none, { most: 0, at: { ...counts, beds: 0 } }).ok).toBe(true);
    expect(bedsReading(none, { most: 2, at: { ...counts, beds: 0 } }).ok, 'a bed on the way').toBe(false);
    // A sound that is not there has no bed either: that is not the abyss's silence.
    for (const k of ['contexts', 'workers'] as const) expect(bedsReading(none, { most: 0, at: { ...counts, beds: 0, [k]: 0 } }).ok, k).toBe(false);
  });

  test('every link opens its place in flight at RD 12; neither it nor its page in the smoke is in the capture mode, which is silent', () => {
    for (const id of LINKS) {
      const pose = SP8C1_POSES[id];
      const page = new URL(`/${sp8c1ShotQuery(id)}`, 'http://127.0.0.1');
      expect(decodeMapState(page.hash.slice(1)).state, id).toEqual({ ...DEFAULT_MAP_STATE, profile: 'default' });
      const q = parseWorldQuery(page.searchParams);
      expect([q.at, q.y, q.yaw, q.pitch, q.rd, q.renderer, q.shot, page.searchParams.has('shot'), page.searchParams.get('wiTest')], id)
        .toEqual([{ x: pose.x, z: pose.z }, pose.y, pose.yaw, pose.pitch, SHOT_RD, 'batch', false, false, '1']);
      const link = sp8c1Link(id);
      expect(link, id).toMatch(/^\/\?at=-?\d+,-?\d+&y=-?[\d.]+&yaw=[\d.]+&pitch=-?[\d.]+&rd=12#/);
      const own = new URL(link, 'http://127.0.0.1');
      const lq = parseWorldQuery(own.searchParams);
      expect([lq.at, lq.y, lq.yaw, lq.pitch, lq.rd, lq.renderer, lq.shot, own.searchParams.get('wiTest'), own.hash], id)
        .toEqual([q.at, q.y, q.yaw, q.pitch, SHOT_RD, null, false, null, page.hash]);
    }
  });
});
