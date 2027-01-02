import { readFileSync } from 'node:fs';
import { PerspectiveCamera } from 'three';
import { afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import { Color } from 'three';
import {
  createCoordinator, createCoordinatorCounts, type Coordinator, type CoordinatorJobs, type StreamSink, type StreamStore,
} from '../../src/engine/coordinator';
import { appliedDraftOf, regenFrom } from '../../src/engine/invalidation';
import type { Stage } from '../../src/engine/rings';
import { createThrottle } from '../../src/engine/throttle';
import type { ColumnMeshPayload } from '../../src/mesh/column';
import { createMaterialSystem, fogRange } from '../../src/render/materials/index';
import { createXrayControl } from '../../src/render/renderer';
import { createFlatColorArray } from '../../src/render/textureArray';
import { createEpochs } from '../../src/ui/world/applyControl';
import { applyWaterSetting, cavePlace, createCaveFind, createPageXray, NIGHT_VISION_NOTICE_MS, nightVisionNotice, toggleMute, toggleNightVision, waterTierOf, xrayColorNotice, XRAY_NOTICE_MS, xrayNotice, xrayRadiusOf } from '../../src/ui/world/worldPage';
import type { FindCaveRequest, FindCaveResult } from '../../src/engine/workerPool';
import { easeNightVision } from '../../src/ui/world/frameStep';
import { SOUND_NOTICE } from '../../src/ui/world/worldSound';
import { bandSet, createXrayStrip, XRAY_ALL } from '../../src/ui/world/xrayStrip';
import { createCavesTab } from '../../src/ui/map/cavesTab';
import { createToolbar } from '../../src/ui/map/toolbar';
import { LAYER_COUNT } from '../../src/textures/layers';
import { evaluateWorldCapabilities, type CapabilityReport } from '../../src/engine/capabilityRules';
import type { StreamEvent } from '../../src/engine/coordinator';
import { defaultRenderDistance, lowerRd } from '../../src/engine/renderDistance';
import { WorldSession, type SessionListener } from '../../src/engine/session';
import { validateParamTrees } from '../../src/gen/trees';
import { DEFAULT_KEYMAP } from '../../src/player/keymap';
import { applyRenderDistance, cameraFar, type WorldRenderer } from '../../src/render/renderer';
import { mountHelp } from '../../src/ui/help';
import type { DriverStatus } from '../../src/ui/map/previewDriver';
import { loadSettings, saveSettings, SETTINGS_DEFAULTS, SETTINGS_KEY, type WorldSettings } from '../../src/ui/settings';
import { mountSettingsPanel } from '../../src/ui/settingsPanel';
import { StoreCorrupt } from '../../src/world/store/pool';
import { JobCancelled, WorkerFailed } from '../../src/engine/workerPool';
import { SIM_THREAD } from '../../src/world/store/reclaim';
import { createBenchDriver, simQuiet } from '../../src/ui/world/bench';
import { createFogEase } from '../../src/ui/world/fogEase';
import { createNotices } from '../../src/ui/common/notice';
import { URL_HASH_MAX, URL_OVERSIZE_NOTICE, createUrlWriter, oversizeNotice } from '../../src/ui/common/urlWriter';
import { DEFAULT_MAP_STATE, decodeMapState, openMapSession, type MapView } from '../../src/ui/map/mapState';
import { ownerOf, WORLD_MAP_BPP, worldMapView } from '../../src/ui/world/mapOverlay';
import { AIR, DIRT, GLASS, LADDER, OBSIDIAN, REGISTRY, STONE } from '../../src/world/blocks/index';
import { FLUID_FINITE, FLUID_LAVA, LAVA_SOURCE, NO_FLUID, packFluid, WATER_SOURCE } from '../../src/world/blocks/fluid';
import { createHotbar } from '../../src/player/hotbar';
import { SPEED_DEFAULT, type FlyState } from '../../src/player/fly';
import { attachInput } from '../../src/player/input';
import { advanceTime, clockHours } from '../../src/daynight/dayNight';
import { EYE, createWalkState } from '../../src/player/walk';
import { NEAR_FLY, NEAR_WALK } from '../../src/render/renderer';
import { createReloader, createWorldUrl, savedWorldUrl, worldHash, type HereState } from '../../src/ui/world/reload';
import {
  closeOverlays, countPendingTimers, countTileCalls, createAim, createClickPost, createClickQueue, createHookEdit, createHookTake, createHookTool, createRdControl, createUndoNotice, createWorldNotices, everyFrameUntil, failBeforeReveal, flushOnPageHide, handleContextLoss,
  benchSetTime, benchWalk, handleStreamEvent, settingsChange, installRepeatStop, installUndoKeys, installWiTest, mapKey, offerLowerRd, paletteFirst, onDriverStatus, onSimFailure, pushCoordinatorTeardown, rdShownOnLoad, releaseOnFailure, reloadRd, runTeardown, speedKey, stopAfterFailure, switchMode,
  UNDO_NOTICE_MS, editPathNotices, hookFlushed, markOlderGenerator, type WiTest, type WiTestPage, clipboardHash, selectionHooks, valueRead,
  CLIPBOARD_FAILED_MS, NO_GHOST, SELECTION_TOO_LARGE, SELECTION_UNLOADED, TOOL_DONE_MS, TOOL_NOTICE_MS, aimReach, createClipboardKv, createSelectActions,
  markTwoCorners, pageKeyName, placeEditable, routeButton, selectToolAction, toolClicks, type ClickTool,
} from '../../src/ui/world/worldPage';
import { CLIPBOARD_KEY, clipboardOps, decodeClipboard, encodeClipboard } from '../../src/persist/clipboard';
import { createClipboardStore, NO_STORAGE_NOTICE, type ClipboardStore } from '../../src/ui/world/clipboardStore';
import { SELECT_REACH, createSelectTool, type Corner } from '../../src/ui/world/selectTool';
import { GHOST_CYAN, REFUSED_RED, SELECTION_YELLOW } from '../../src/render/selection';
import { turnClipboard, type Clipboard } from '../../src/ui/world/clipboard';
import { FACE_UP } from '../../src/world/blocks/kinds';
import { bodyOf, BUCKET_LAVA, BUCKET_WATER, emptyBucketAt, type BodyBox, type Slot } from '../../src/player/interaction';
import { createRayHit } from '../../src/player/raycast';
import type { Action } from '../../src/player/keymap';
import { createEditLatency } from '../../src/ui/world/editLatency';
import { EDIT_FULL_NOTICE, createEditPath, type EditOutcome } from '../../src/ui/world/editPath';
import { createActionPost, createBlockHistory, LAVA_MOVED_UNDO, TURNED_TO_ROCK_UNDO, type BlockStep } from '../../src/ui/world/blockHistory';
import { createBucketPost } from '../../src/ui/world/bucketSlot';
import { createHoldRepeat } from '../../src/ui/world/holdRepeat';
import { mountPalette } from '../../src/ui/palette';
import { PLACE_SAVED_NOTICE, PLACES_FULL_NOTICE, createPlaces } from '../../src/ui/world/places';
import { mountPlaceDialog } from '../../src/ui/world/placeDialog';
import { BACKUP_NOTICE_MS, backupFailureReason, createModifyMode, createModifySwitch } from '../../src/ui/world/modifyMode';
import { TELEPORT_FAILED_MS, TELEPORT_FAILED_NOTICE } from '../../src/ui/world/teleport';
import { MAX_STEP_EDITS } from '../../src/sim/editLimits';
import { NO_ENTRY } from '../../src/sim/diffStore';
import { editedValue } from '../../src/sim/edits';
import type { CopiedMsg, Edit, EditedMsg, FlushedMsg, TickedMsg } from '../../src/workers/protocol';
import { hex64, parseHex64 } from '../../src/core/hash';
import { migrate, MIGRATIONS, SCHEMA_VERSION, type JsonObject } from '../../src/core/params/migrate';
import { genKey, paramsHash, stageHashes } from '../../src/core/stage/hash';
import { GENERATOR_VERSION } from '../../src/core/constants';
import type { KV, KvEvent } from '../../src/persist/kv';
import { createMemoryKV, type MemoryKV } from '../../src/persist/memory';
import { decodeColumnDiff, encodeColumnDiff } from '../../src/persist/diffCodec';
import {
  createSaves, createStepIds, currentSchema, historyOps, loadParams, newState, NO_VALUE, olderGenerator, parseWorldRecord, todayStateTable, wholeWrite, writeRecord, type HistoryRecord, type HistoryWrite, type HotbarRecord, type Place, type StateRecord, type ToolKind, type WorldRecord,
} from '../../src/persist/saves';
import {
  EDIT_FAILED_NOTICE, HISTORY_RESET_NOTICE, SAVED_EDIT_FAILED_NOTICE, STATE_RESET_NOTICE, countAccepted, createPageAutosave, hotbarStorage, lastFlush, leaveAfterSave,
  installWorldLock, lowerRdHref, newWorldRecord, OLDER_GENERATOR_NOTICE, OLDER_GENERATOR_NOTICE_MS, olderGeneratorRecord, openOlderGenerator, openRequest, openSavedWorld,
  readSavedWorld, refuseOpen, restoreMode, restoredStart, revealOlderGenerator, revealOpenOf, savePlaceKey, savedWorldUrlRules, settingsKey, timeOfHours, addPlaceAt,
  worldIgnoresKeys, CLOSED_NOTICE, QUOTA_NOTICE, watchStorage,
  UNSAVED_NOTICE, unsavedNoticeOf, windowCanStore, askLeaveUnsaved, LEAVE_UNSAVED_NOTICE, type WorldPageOptions,
} from '../../src/ui/world/worldPage';
import { installTiles, settledTiles, TEXTURES_FAILED_NOTICE } from '../../src/ui/world/worldPage';
import type { PaintedTiles } from '../../src/textures/paint';
import { BLOCKED_NOTICE, noticeOfQuery, REFUSAL_REASON_KEY, RELOAD_NOTICE, UNSAVED_NO_STORAGE_NOTICE, type OpenRefusal, type StorageLike } from '../../src/ui/worldsMenu';
import type { LockManagerLike } from '../../src/ui/world/worldLock';
import { resolveProfile } from '../../src/core/params/profiles';
import { seedFromInput } from '../../src/core/seed';
import { SimFailed, createSimClient } from '../../src/engine/simClient';
import { findSpawn } from '../../src/gen/column/spawn';
import { createGenContext } from '../../src/gen/context';
import { createSimHandler } from '../../src/workers/simHandler';
import { createStore, type VoxelStore } from '../../src/world/store/store';
import { cutBatch, pasteBatch, type Box } from '../../src/ui/world/pasteBatch';
import { gv9SurfaceTrees } from '../harness/gv9Trees';
import { inProcessSimWorker } from '../harness/inProcessSim';
import { openPersistWorld } from '../harness/persistWorld';
import { genRegion } from '../harness/region';
import { readerAt } from '../harness/schemaReader';
import { parseWorldQuery } from '../../src/ui/world/query';
import { STATE_BOUNDS } from '../../src/ui/world/stateBounds';
import { AUTOSAVE_MS, snapshotState } from '../../src/ui/world/autosave';
import { colKey, colKeyCx, colKeyCz, inSimDisc } from '../../src/core/coords';
import { createBenchSave, createSimApplyGate, createSimDisc, createSimFigures, editsCounted, simHoldSet, startSim } from '../../src/ui/world/worldPage';
import { routeSimDirty } from '../../src/ui/world/editPath';
import { installDom, type FakeElement } from './fixtures/domShim';
import { densityTree } from './fixtures/editedTrees';

const MIB = 1 << 20;
/** A capability report of the dev laptop: the RD control's and the help's (rdMax 16, "Default (12)"). */
const REPORT: CapabilityReport = {
  secureContext: true, pageIsolated: true, workerProbe: 'ok', workerIsolated: true, sabShared: true,
  growableSab: true, reservation: { blockBytes: 768 * MIB, byteBytes: 512 * MIB },
  webgl2: true, multiDraw: true, timerQuery: true, maxArrayTextureLayers: 2048, maxTextureSize: 16384,
  renderer: 'Mesa Intel(R) Graphics (ADL GT2)', vendor: 'Intel', hardwareConcurrency: 20, deviceMemory: 8,
};

/** A frame scheduler that queues callbacks; `flush` runs one frame. */
function frames() {
  const queue: Array<() => void> = [];
  return {
    request: (cb: () => void): void => { queue.push(cb); },
    pending: () => queue.length,
    flush: (): void => { queue.shift()?.(); },
  };
}

describe('everyFrameUntil (the load build loop, SP4a spec §8.3)', () => {
  test('calls the step once per frame and resolves when it returns true', async () => {
    const f = frames();
    let calls = 0;
    const done = everyFrameUntil(f.request, () => ++calls === 3);
    expect(calls).toBe(0);
    f.flush();
    f.flush();
    expect(calls).toBe(2);
    f.flush();
    await expect(done).resolves.toBeUndefined();
    expect(calls).toBe(3);
    expect(f.pending()).toBe(0);
  });

  test('a throwing step rejects with its error and requests no further frame', async () => {
    const f = frames();
    const boom = new Error('addGeometry: the batch is full');
    let calls = 0;
    const done = everyFrameUntil(f.request, () => {
      calls++;
      if (calls === 2) throw boom;
      return false;
    });
    f.flush();
    f.flush();
    await expect(done).rejects.toBe(boom);
    expect(f.pending()).toBe(0);
  });
});

describe('releaseOnFailure (the failure panel frees the load, final review B-M4)', () => {
  test('disconnects the long-task observer, disposes the sim, terminates the pool and disposes the renderer, each once', () => {
    const longTasks = { disconnect: vi.fn() };
    const sim = { dispose: vi.fn() };
    const pool = { terminate: vi.fn() };
    const renderer = { dispose: vi.fn() };
    releaseOnFailure({ longTasks, sim, pool, renderer }, (e) => { throw e; });
    expect(longTasks.disconnect).toHaveBeenCalledTimes(1);
    expect(sim.dispose).toHaveBeenCalledTimes(1);
    expect(pool.terminate).toHaveBeenCalledTimes(1);
    expect(renderer.dispose).toHaveBeenCalledTimes(1);
  });

  test('a failure before the pool or the renderer exists releases what there is', () => {
    expect(() => releaseOnFailure({ longTasks: null, pool: null, renderer: null }, (e) => { throw e; })).not.toThrow();
  });

  test('each release is guarded: a pool whose terminate throws still has the renderer disposed, and the error is reported (final review UI-6)', () => {
    const boom = new Error('terminate failed');
    const renderer = { dispose: vi.fn() };
    const onError = vi.fn<(e: unknown) => void>();
    releaseOnFailure({ longTasks: { disconnect: () => { throw new Error('observer'); } }, pool: { terminate: () => { throw boom; } }, renderer }, onError);
    expect(renderer.dispose).toHaveBeenCalledTimes(1);
    expect(onError).toHaveBeenCalledTimes(2);
    expect(onError.mock.calls[1]![0]).toBe(boom);
  });

  test('the sound stops, also when the pool\'s terminate throws, and one whose stop throws skips nothing (SP8c1 spec §7.2)', () => {
    const sound = { stop: vi.fn() }, pool = { terminate: vi.fn(() => { throw new Error('terminate failed'); }) }, onError = vi.fn<(e: unknown) => void>();
    releaseOnFailure({ longTasks: null, sound, pool, renderer: null }, onError);
    expect([sound.stop.mock.calls.length, onError.mock.calls.length]).toEqual([1, 1]);
    sound.stop.mockImplementation(() => { throw new Error('stop failed'); });
    releaseOnFailure({ longTasks: null, sound, pool, renderer: null }, onError);
    expect([pool.terminate.mock.calls.length, onError.mock.calls.length]).toEqual([2, 3]);
  });
});

describe('the sound\'s four ends in the page (SP8c1 spec §7.2)', () => {
  // `mountWorldPage` cannot run in the unit project, so its source is pinned; the smoke's `world-sound` step runs them.
  const src = readFileSync(new URL('../../src/ui/world/worldPage.ts', import.meta.url), 'utf8');
  const between = (from: string, to: string): string => { const a = src.indexOf(from); return a < 0 ? '' : src.slice(a, src.indexOf(to, a)); };

  test('a load already over makes no sound; what is made ends at the teardown', () => {
    expect(src).toMatch(/await workers\.attachStore\(store\.handles\(\)\);\n(\s+\/\/.*\n)*\s+if \(state !== 'loading'\) return;/);
    expect(src).toMatch(/teardown\.push\(\(\) => sound\.stop\(\)\)/);
  });

  test('a failed load, a failure after the reveal and a lost context', () => {
    expect(between('    failBeforeReveal({', '    });')).toMatch(/release: \{ longTasks, sound: liveSound, sim, pool, renderer \}/);
    expect(between('      // The HUD\'s timer would read the disposed renderer', '        ],').replace(/\s+/g, ' ')).toContain('() => sound?.stop(), () => pool?.terminate()');
    expect(between('    handleContextLoss(world, {', '    });')).toMatch(/stopSound: \(\) => sound\?\.stop\(\),/);
  });

  test('a failure after the reveal stops the sound with the frames, before the last save is waited for (spec §7.4)', () => {
    const order: string[] = [];
    stopAfterFailure({
      stop: () => { order.push('stop'); }, save: () => { order.push('save'); return new Promise(() => {}); },
      show: () => { order.push('panel'); }, release: [() => { order.push('release'); }], onError: () => {},
    });
    expect(order).toEqual(['stop', 'save']); // a stop in the release list alone would wait
    expect(between('    let stopped = false;\n    const stop = ', '    };')).toMatch(/stopped = true;\s+cancelAnimationFrame\(raf\);\s+sound\?\.stop\(\);/);
    expect(between('    failAfterReveal = ', '        release: [')).toMatch(/stopAfterFailure\(\{\s+stop,/);
  });

  test('the page\'s eight wires: K, the panel, a landing, the reveal, the edits, the listener, the frame and its pause', () => {
    // Without the lines that are comments, on one line.
    const code = src.replace(/^\s*\/\/.*$/gm, '').replace(/\s+/g, ' ');
    const part = (from: string, to: string): string => {
      const a = code.indexOf(from);
      expect([from, a >= 0, code.indexOf(from, a + 1)]).toEqual([from, true, -1]);
      return code.slice(a, code.indexOf(to, a));
    };
    expect(part("case 'mute':", 'break;')).toMatch(/settings = toggleMute\(.*\); sound\?\.settings\(settings\); $/);
    expect(part('const applySettings = (', ' };')).toContain('; saveSettings(storage, settings); sound?.settings(settings);');
    expect(part('mountSettingsPanel(host, {', '});')).toContain(' onSettings: applySettings,');
    expect(part('onArrive: (_x, _z, landing) => {', '},')).toContain(' sound?.jumped();');
    expect(code).toContain(" state = 'revealed'; sound?.revealed(); ");
    expect(code).toContain(' const editPath = sound === null ? quietPath : sound.wrap(quietPath); ');
    expect(code.split('quietPath')).toHaveLength(4); // nothing else posts by the silent one
    const told = part('const soundFrame = (dtMs: number): void => {', ' };');
    for (const line of [
      'heardFrame.dtMs = dtMs;', 'heardFrame.t = frame.t;', 'heardFrame.eyeFluid = frame.eyeFluid;', "heardFrame.walking = fly.mode === 'walk';",
      'heardFrame.moving = movementHeld(input.held);', 'heardFrame.x = fly.x;', 'heardFrame.y = fly.y;', 'heardFrame.z = fly.z;', 'sound.frame(heardFrame);',
    ]) expect(told).toContain(` ${line}`);
    const step = code.slice(code.indexOf('const soundFrame = ('));
    expect(step).toContain(' aim: (read, paused) => { heardFrame.paused = paused; pageAim.aim(read, paused); }, ');
    expect(step).toContain(' ...(sound === null ? {} : { listen: (read) => sound.listen(read, fly) }), ');
    expect(step).toContain(' onRendered: (dtMs) => { frames.push(dtMs); soundFrame(dtMs); ');
  });

  test('the bench makes its own, only under `&sound=1`: its edits, its frames and its teleports reach it, and it ends with the script, a failure and the teardown (SP8c1 spec §9)', () => {
    const bench = between('      const bench = opts.bench;\n', '\n    }\n\n    // Every navigation the page starts');
    expect(bench).toContain('const benchSound = bench.sound ? makeSound(() => {}) : null;');
    // Its ambience makes no pause: the bench would measure a silence (spec §5.6).
    expect(src).toContain("opts.bench === undefined ? loadSettings(storage) : { ...SETTINGS_DEFAULTS, ambienceTurns: 'always' };");
    expect(between('    const makeSound = ', '    });')).toContain(' settings, host, notice,');
    expect(bench).toContain('teardown.push(() => benchSound?.stop());\n      benchSound?.revealed();');
    expect(bench).toMatch(/const stop = \(\): void => \{\s+stopped = true;\s+cancelAnimationFrame\(raf\);\s+benchSound\?\.stop\(\);\s+\};/);
    expect(bench.slice(bench.indexOf('release: ['), bench.indexOf('onError:'))).toContain('() => benchSound?.stop(),');
    expect(bench).toContain('const benchEdits = benchSound === null ? quietEdits : benchSound.wrap(quietEdits);');
    expect(bench.indexOf('const benchEdits = ')).toBeLessThan(bench.indexOf('edits: benchEdits,'));
    expect(bench).toMatch(/onArrive: \(\) => \{\s+landing = false;\s+benchSound\?\.jumped\(\);\s+\},/);
    expect(bench).toContain('listen: (read) => timedBenchSound.listen(read, fly)');
    // Before the recorder takes the row, so that the frame's main time holds the sound's.
    // The timed `frame`, then the record, then the time back to 0: each row holds its own frame's.
    expect(bench).toMatch(/\n\s+timedBenchSound\.frame\(heardFrame\);\s+if \(bench\.record\.n < bench\.record\.capacity\) bench\.record\.soundMs\[bench\.record\.n\] = soundTiming\[0\]!;\s+soundTiming\[0\] = 0;\s+\}\s+recorder\.frame\(/);
    // A camera on a script: no feet and no menu, and nothing sets either later.
    expect(bench).toContain('const heardFrame: SoundFrame = { dtMs: 0, t: 0, eyeFluid: 0, paused: false, walk, walking: false, moving: false,');
    expect(bench).not.toMatch(/heardFrame\.(?:paused|walking|moving) = /);
    expect(bench).toContain('sound: { play: timedBenchSound.play, played: () => benchSound.counts().played },');
  });
});

describe('reloadRd (the reloads after the reveal: the failure panel\'s and the context loss\'s, final review UI-3)', () => {
  test('without a query rd the setting applies (null); a query rd is replaced by the RD in force', () => {
    expect(reloadRd(null, 10)).toBeNull();
    // The loading screen's "lower RD" link opened /?rd=6 after a StoreFull at 8: the Reload keeps 6, not the failed 8.
    expect(reloadRd(6, 6)).toBe(6);
    // Changed live to 10 since the load: the reload keeps 10.
    expect(reloadRd(6, 10)).toBe(10);
  });
});

describe('failBeforeReveal (a failure before the reveal, SP4a spec §8.3; final review UI-6)', () => {
  test('the loading screen\'s panel shows first, then the releases, then the page settles; a release that throws hides nothing', () => {
    const order: string[] = [];
    const onError = vi.fn<(e: unknown) => void>();
    const lost = new Error('the renderer\'s context is gone');
    failBeforeReveal({
      show: () => { order.push('panel'); },
      release: {
        longTasks: { disconnect: () => { order.push('longTasks'); } },
        pool: { terminate: () => { order.push('pool.terminate'); } },
        renderer: { dispose: () => { order.push('renderer.dispose'); throw lost; } },
      },
      settle: () => { order.push('settle'); },
      onError,
    });
    expect(order).toEqual(['panel', 'longTasks', 'pool.terminate', 'renderer.dispose', 'settle']);
    expect(onError).toHaveBeenCalledTimes(1);
    expect(onError.mock.calls[0]![0]).toBe(lost);
  });

  test('a panel that throws still releases the load and settles', () => {
    const order: string[] = [];
    const onError = vi.fn<(e: unknown) => void>();
    failBeforeReveal({
      show: () => { throw new Error('no host'); },
      release: { longTasks: null, pool: { terminate: () => { order.push('pool'); } }, renderer: { dispose: () => { order.push('renderer'); } } },
      settle: () => { order.push('settle'); },
      onError,
    });
    expect(order).toEqual(['pool', 'renderer', 'settle']);
    expect(onError).toHaveBeenCalledTimes(1);
  });
});

describe('runTeardown (the page\'s dispose, rulings R5 (b))', () => {
  test('a StoreCorrupt from the coordinator\'s dispose skips none of the later steps; each error is reported', () => {
    const order: string[] = [];
    const corrupt = new StoreCorrupt('the pool lock is held by dead thread 2');
    const onError = vi.fn<(e: unknown) => void>();
    runTeardown([
      () => { order.push('input'); },
      () => { order.push('coordinator'); throw corrupt; },
      () => { order.push('loading.dispose'); },
      () => { order.push('renderer.dispose'); throw new Error('lost context'); },
      () => { order.push('pool.terminate'); },
      () => { order.push('root.replaceChildren'); },
    ], onError);
    expect(order).toEqual(['input', 'coordinator', 'loading.dispose', 'renderer.dispose', 'pool.terminate', 'root.replaceChildren']);
    expect(onError).toHaveBeenCalledTimes(2);
    expect(onError.mock.calls[0]![0]).toBe(corrupt);
  });

  test('the page\'s teardown stops the sim before the coordinator\'s dispose, whose sweep ignores the sim\'s pins (rulings R42)', () => {
    const order: string[] = [];
    const sim = { dispose: () => { order.push('sim.dispose'); } };
    const coordinator = { dispose: () => { order.push('coordinator.dispose'); } };
    // Thread 15 marked dead once the sim is stopped: a pool lock its terminated worker left held is a StoreCorrupt in
    // the coordinator's sweep (which its dispose swallows), not a spin that never ends (task 40b review I1).
    const store = { markDead: (t: number) => { order.push(`markDead(${t})`); } };
    // As the page: the sim's own step when it is created, others between, then the coordinator's.
    const teardown: Array<() => void> = [() => sim.dispose(), () => { order.push('between'); }];
    pushCoordinatorTeardown(teardown, coordinator, sim, store);
    teardown.push(() => { order.push('later'); });
    runTeardown(teardown.splice(0).reverse(), (e) => { throw e; });
    expect(order).toEqual(['later', 'sim.dispose', `markDead(${SIM_THREAD})`, 'coordinator.dispose', 'between', 'sim.dispose']);
    expect(SIM_THREAD).toBe(15);
    // Each its own guarded step: a sim whose dispose throws is still marked dead, and the coordinator still disposed.
    const failing: Array<() => void> = [];
    const onError = vi.fn<(e: unknown) => void>();
    order.length = 0;
    pushCoordinatorTeardown(failing, coordinator, { dispose: () => { throw new Error('sim'); } }, store);
    runTeardown(failing.splice(0).reverse(), onError);
    expect(order).toEqual([`markDead(${SIM_THREAD})`, 'coordinator.dispose']);
    expect(onError).toHaveBeenCalledTimes(1);
    // The flight route has no sim: only the coordinator's step, and no thread marked dead.
    order.length = 0;
    pushCoordinatorTeardown(failing, coordinator, null, store);
    runTeardown(failing.splice(0).reverse(), (e) => { throw e; });
    expect(order).toEqual(['coordinator.dispose']);
    // The page's dispose runs its teardown reversed, and the coordinator's step is pushed through the helper, with the
    // page's store.
    const src = readFileSync(new URL('../../src/ui/world/worldPage.ts', import.meta.url), 'utf8');
    expect(src).toMatch(/^\s*\.\.\.teardown\.splice\(0\)\.reverse\(\),$/m);
    expect(src).toMatch(/^\s*pushCoordinatorTeardown\(teardown, coordinator, simClient, store\);$/m);
    expect(src.slice(src.indexOf('async function run(')).match(/coordinator\.dispose\(\)\)/g)).toBeNull();
  });
});

describe('stopAfterFailure (a failure after the reveal, SP4b spec §7.4; Task 21 review M2)', () => {
  test('the loop stops first, the panel shows next, then every release step runs; a release that throws hides nothing', () => {
    const order: string[] = [];
    const onError = vi.fn<(e: unknown) => void>();
    const lost = new Error('the renderer\'s context is gone');
    stopAfterFailure({
      stop: () => { order.push('stop'); },
      show: () => { order.push('panel'); },
      release: [
        () => { order.push('hud'); },
        () => { order.push('coordinator'); throw new StoreCorrupt('the pool lock is held by dead thread 2'); },
        () => { order.push('pool.terminate'); },
        () => { order.push('renderer.dispose'); throw lost; },
      ],
      onError,
    });
    expect(order).toEqual(['stop', 'panel', 'hud', 'coordinator', 'pool.terminate', 'renderer.dispose']);
    expect(onError).toHaveBeenCalledTimes(2);
    expect(onError.mock.calls[1]![0]).toBe(lost);
  });

  test('a panel that throws still releases the workers and the renderer', () => {
    const released: string[] = [];
    const onError = vi.fn<(e: unknown) => void>();
    stopAfterFailure({
      stop: () => {},
      show: () => { throw new Error('no host'); },
      release: [() => { released.push('pool'); }, () => { released.push('renderer'); }],
      onError,
    });
    expect(released).toEqual(['pool', 'renderer']);
    expect(onError).toHaveBeenCalledTimes(1);
  });
});

describe('the map overlay draws with the frame step\'s live state (SP4c spec §2.2; Task 16 review I1)', () => {
  // The page's post-reveal wiring cannot be mounted in the unit project, so its source is pinned: the warm-up helper
  // `frameState()` rewrites `frame.t` with the opening time and `eyeSky` with the raw sky light, so passing it to the
  // overlay would rewind the day/night clock at every mode-B layout change and bypass D13's eye light.
  test('createMapOverlay gets `frameState: () => frame`, not the pre-reveal helper', () => {
    const src = readFileSync(new URL('../../src/ui/world/worldPage.ts', import.meta.url), 'utf8');
    // The streaming route's overlay and the bench's (L14, SP6a spec §10.6), each up to its closing `});`.
    const starts = [...src.matchAll(/createMapOverlay\(\{/g)].map((m) => m.index);
    expect(starts).toHaveLength(2);
    for (const start of starts) {
      const args = src.slice(start, src.indexOf('});', start));
      expect(args).toMatch(/^\s*frameState: \(\) => frame,$/m);
      expect(args).not.toMatch(/^\s*frameState,$/m);
    }
  });
});

describe('the bench\'s L14 map is created at L0, after the reveal, and premounted by the overlay itself as the product\'s (SP6a, Tasks 48, 48e)', () => {
  // The bench route's wiring cannot be mounted in the unit project, so its source is pinned: one creator, called by
  // L14's open and once at L0's second recorded frame; never at bind (48i run C: a mount at bind slowed the 6-worker
  // reveal from 3.7 s to 4.26 s). No bench-only premount (Task 48e): the overlay's own MAP_PRELOAD_MS step mounts the
  // tool hidden, as the product's overlay does after its reveal, so L1-L14 model the product.
  test('benchMapCreate() is called only by benchMapOpen and by `if (bench.record.n === 1) benchMapCreate();` in onRendered; the page calls no premount', () => {
    const src = readFileSync(new URL('../../src/ui/world/worldPage.ts', import.meta.url), 'utf8');
    const calls = [...src.matchAll(/benchMapCreate\(\)/g)].map((m) => m.index);
    expect(calls).toHaveLength(2);
    expect(src).toContain('const benchMapOpen = (): void => benchMapCreate().open();');
    const rendered = src.slice(src.indexOf('onRendered: (dtMs) => {'));
    const body = rendered.slice(0, rendered.indexOf('recorder.frame('));
    expect(body).toContain('benchMap?.tick(counts);\n            if (bench.record.n === 1) benchMapCreate();\n');
    expect(src).not.toContain('.premount()');
    // The overlay is built inside the creator only (the streaming route's is the other `createMapOverlay`).
    const creator = src.slice(src.indexOf('const benchMapCreate = (): MapOverlay => {'), src.indexOf('const benchMapOpen = '));
    expect(creator).toContain('createMapOverlay({');
  });
});

describe('the map overlay on a fatal error or a context loss (SP4c spec §1.3, §2.1, D27)', () => {
  let dom: ReturnType<typeof installDom>;
  beforeEach(() => { dom = installDom(); });
  afterEach(() => { vi.unstubAllGlobals(); });

  /** An open overlay whose dispose records whether a failure panel or the context-loss notice was already shown. */
  const openOverlay = (order: string[]) => ({
    shown: true,
    dispose: vi.fn(() => {
      order.push(`overlay.dispose (panel shown: ${dom.document.getElementById('world-failed') !== null || dom.document.getElementById('world-context-lost') !== null})`);
    }),
  });

  test('a fatal with the overlay open disposes it before the failure panel shows', () => {
    const order: string[] = [];
    const notices = createWorldNotices(dom.body as unknown as HTMLElement, createReloader(vi.fn(), vi.fn()));
    const overlay = openOverlay(order);
    stopAfterFailure({
      stop: () => { order.push('stop'); },
      closeMap: () => overlay.dispose(),
      show: () => {
        notices.failed('Streaming stopped: x', 'details', '/?at=0,0');
        order.push('panel');
      },
      release: [() => { order.push('pool.terminate'); }],
      onError: () => {},
    });
    expect(order).toEqual(['stop', 'overlay.dispose (panel shown: false)', 'panel', 'pool.terminate']);
    expect(overlay.dispose).toHaveBeenCalledTimes(1);
  });

  test('an overlay whose dispose throws still lets the failure panel show and the releases run', () => {
    const order: string[] = [];
    const onError = vi.fn<(e: unknown) => void>();
    stopAfterFailure({
      stop: () => {},
      closeMap: () => { throw new Error('the tool\'s dispose failed'); },
      show: () => { order.push('panel'); },
      release: [() => { order.push('pool.terminate'); }],
      onError,
    });
    expect(order).toEqual(['panel', 'pool.terminate']);
    expect(onError).toHaveBeenCalledTimes(1);
  });

  test('the same for a context loss: the loop stops, the overlay is disposed, then the notice shows; a second loss does nothing', () => {
    const order: string[] = [];
    let lost: (() => void) | null = null;
    const notices = createWorldNotices(dom.body as unknown as HTMLElement, createReloader(vi.fn(), vi.fn()));
    const overlay = openOverlay(order);
    const onError = vi.fn<(e: unknown) => void>();
    handleContextLoss({ onContextLost: (fn) => { lost = fn; } }, {
      stop: () => { order.push('stop'); },
      closeMap: () => overlay.dispose(),
      notices,
      hereHref: () => { order.push('href'); return '/?at=1,2'; },
      onError,
    });
    expect(order).toEqual([]);
    lost!();
    expect(order).toEqual(['stop', 'overlay.dispose (panel shown: false)', 'href']);
    expect(dom.el('world-context-lost').textContent).toContain('The graphics context was lost');
    lost!();
    expect(overlay.dispose).toHaveBeenCalledTimes(1);
    expect(onError).not.toHaveBeenCalled();
  });

  test('a context loss stops the sound before the notice, also when that throws (SP8c1 spec §7.2)', () => {
    for (const throws of [false, true]) {
      const order: string[] = [], onError = vi.fn<(e: unknown) => void>();
      let lost: (() => void) | null = null;
      const notices = createWorldNotices(dom.body as unknown as HTMLElement, createReloader(vi.fn(), vi.fn()));
      handleContextLoss({ onContextLost: (fn) => { lost = fn; } }, {
        stop: () => { order.push('stop'); },
        stopSound: () => { order.push('sound'); if (throws) throw new Error('stop failed'); },
        closeMap: () => { order.push('map'); },
        notices,
        hereHref: () => { order.push('notice'); return '/?at=1,2'; },
        onError,
      });
      lost!();
      lost!();
      expect(order).toEqual(['stop', 'sound', 'map', 'notice']);
      expect(onError).toHaveBeenCalledTimes(throws ? 1 : 0);
    }
  });

  test('a context loss whose overlay dispose throws still shows the notice', () => {
    let lost: (() => void) | null = null;
    const notices = createWorldNotices(dom.body as unknown as HTMLElement, createReloader(vi.fn(), vi.fn()));
    const onError = vi.fn<(e: unknown) => void>();
    handleContextLoss({ onContextLost: (fn) => { lost = fn; } }, {
      stop: () => {},
      closeMap: () => { throw new Error('the tool\'s dispose failed'); },
      notices,
      hereHref: () => '/?at=1,2',
      onError,
    });
    lost!();
    expect(dom.el('world-context-lost').textContent).toContain('The graphics context was lost');
    expect(onError).toHaveBeenCalledTimes(1);
  });

  // Final review UI-2: the palette (inset 0, z-index 3) covers the notices (z-index 2), so a fatal or a context loss
  // with it open would leave the failure panel or the context-loss Reload under it.
  test('a fatal with the palette open closes it (without the lock) before the failure panel shows, then disposes the map overlay', () => {
    const order: string[] = [];
    const requestLock = vi.fn();
    const palette = mountPalette(dom.body as unknown as HTMLElement, { hotbar: createHotbar(null), requestLock, onClose: () => {} });
    palette.open();
    const notices = createWorldNotices(dom.body as unknown as HTMLElement, createReloader(vi.fn(), vi.fn()));
    const overlay = openOverlay(order);
    stopAfterFailure({
      stop: () => {},
      closeMap: () => closeOverlays(palette, overlay),
      show: () => {
        order.push(`panel (palette open: ${palette.isOpen})`);
        notices.failed('Streaming stopped: x', 'details', '/?at=0,0');
      },
      release: [],
      onError: (e) => { throw e; },
    });
    expect(order).toEqual(['overlay.dispose (panel shown: false)', 'panel (palette open: false)']);
    expect(requestLock).not.toHaveBeenCalled();
    palette.dispose();
  });

  test('a context loss with the palette open closes it before the notice shows; a palette whose close throws still lets the map close', () => {
    let lost: (() => void) | null = null;
    const palette = mountPalette(dom.body as unknown as HTMLElement, { hotbar: createHotbar(null), requestLock: () => {}, onClose: () => {} });
    palette.open();
    const notices = createWorldNotices(dom.body as unknown as HTMLElement, createReloader(vi.fn(), vi.fn()));
    const order: string[] = [];
    handleContextLoss({ onContextLost: (fn) => { lost = fn; } }, {
      stop: () => {},
      closeMap: () => closeOverlays(palette, null),
      notices,
      hereHref: () => { order.push(`href (palette open: ${palette.isOpen})`); return '/?at=1,2'; },
      onError: (e) => { throw e; },
    });
    lost!();
    expect(order).toEqual(['href (palette open: false)']);
    expect(dom.el('world-context-lost').textContent).toContain('The graphics context was lost');
    palette.dispose();
    const overlay = openOverlay(order);
    expect(() => closeOverlays({ isOpen: true, close: () => { throw new Error('no host'); } }, overlay)).toThrow('no host');
    expect(overlay.dispose).toHaveBeenCalledTimes(1);
    // A closed palette and no overlay (the map never opened): nothing to do.
    expect(() => closeOverlays({ isOpen: false, close: () => { throw new Error('closed twice'); } }, null)).not.toThrow();
  });

  test('both of the streaming route\'s paths close the palette, B\'s dialog, the Settings screen and the map through closeOverlays', () => {
    const src = readFileSync(new URL('../../src/ui/world/worldPage.ts', import.meta.url), 'utf8');
    expect(src.match(/^\s*closeMap: \(\) => closeOverlays\(paletteRef, mapRef, placeDialogRef, settingsRef\),$/gm)).toHaveLength(2);
    expect(src).not.toMatch(/closeMap: \(\) => mapRef\?\.dispose\(\)/);
    expect(src).toMatch(/^\s*let paletteRef: Palette \| null = null;$/m);
    expect(src).toMatch(/^\s*paletteRef = palette;$/m);
    expect(src).toMatch(/^\s*let placeDialogRef: PlaceDialog \| null = null;$/m);
    expect(src).toMatch(/^\s*placeDialogRef = placeDialog;$/m);
    expect(src).toMatch(/^\s*let settingsRef: SettingsPanel \| null = null;$/m);
    expect(src).toMatch(/^\s*settingsRef = settingsPanel;$/m);
  });

  test('the open Settings screen closes with the overlays, after B\'s dialog and before the map; a palette whose close throws still closes it (SP5b spec §1.4)', () => {
    const order: string[] = [];
    const panel = mountSettingsPanel(dom.body as unknown as HTMLElement, {
      settings: SETTINGS_DEFAULTS, onSettings: () => {}, rdMax: 16, defaultRd: 12, onClose: () => { order.push('settings.close'); },
    });
    panel.open();
    const dialog = { isOpen: true, close: () => { dialog.isOpen = false; order.push('dialog.close'); } };
    const overlay = openOverlay(order);
    closeOverlays({ isOpen: true, close: () => { order.push('palette.close'); } }, overlay, dialog, panel);
    expect(order).toEqual(['palette.close', 'dialog.close', 'settings.close', 'overlay.dispose (panel shown: false)']);
    expect(panel.isOpen).toBe(false);
    const second = openOverlay(order);
    panel.open();
    expect(() => closeOverlays({ isOpen: true, close: () => { throw new Error('no host'); } }, second, null, panel)).toThrow('no host');
    expect(panel.isOpen).toBe(false);
    expect(second.dispose).toHaveBeenCalledTimes(1);
    panel.dispose();
  });

  test('B\'s open dialog closes with the palette, without requesting the lock, and before the map (SP5b spec §3.7, D12)', () => {
    const order: string[] = [];
    const requestLock = vi.fn();
    const dialog = mountPlaceDialog(dom.body as unknown as HTMLElement, { requestLock, onClose: () => { order.push('dialog.close'); } });
    const save = vi.fn();
    dialog.open('Place 1 (0, 70, 0)', save);
    const overlay = openOverlay(order);
    closeOverlays({ isOpen: true, close: () => { order.push('palette.close'); } }, overlay, dialog);
    expect(order).toEqual(['palette.close', 'dialog.close', 'overlay.dispose (panel shown: false)']);
    expect(dialog.isOpen).toBe(false);
    expect(requestLock).not.toHaveBeenCalled();
    expect(save).not.toHaveBeenCalled();
    // A palette whose close throws still closes the dialog and the map; a closed dialog is left alone.
    const second = openOverlay(order);
    dialog.open('Place 1 (0, 70, 0)', save);
    expect(() => closeOverlays({ isOpen: true, close: () => { throw new Error('no host'); } }, second, dialog)).toThrow('no host');
    expect(dialog.isOpen).toBe(false);
    expect(second.dispose).toHaveBeenCalledTimes(1);
    expect(() => closeOverlays(null, null, dialog)).not.toThrow();
    dialog.dispose();
  });
});

describe('handleStreamEvent (SP4b spec §3.6, §7.4, D12)', () => {
  let dom: ReturnType<typeof installDom>;
  beforeEach(() => { dom = installDom(); });
  afterEach(() => { vi.unstubAllGlobals(); });

  function setup() {
    const notices = createWorldNotices(dom.body as unknown as HTMLElement, createReloader(vi.fn(), vi.fn()));
    const fail = vi.fn<(cause: string, e: unknown) => void>();
    const lower = vi.fn<(rd: number) => void>();
    return { notices, fail, lower, o: { notices, fail, lower } };
  }
  const byId = (id: string): FakeElement[] => dom.body.querySelectorAll('div').filter((d: FakeElement) => d.id === id);

  test('a fatal stream event calls fail with its message and cause', () => {
    const { fail, o } = setup();
    const cause = new StoreCorrupt('the pool lock is held by dead thread 2');
    handleStreamEvent({ kind: 'fatal', message: 'MESH at (3, 4) failed: StoreCorrupt', cause }, o);
    expect(fail).toHaveBeenCalledTimes(1);
    expect(fail.mock.calls[0]![0]).toContain('MESH at (3, 4) failed: StoreCorrupt');
    expect(fail.mock.calls[0]![1]).toBe(cause);
    expect(dom.body.textContent).toBe('');
  });

  test('a skipped event shows one dismissible notice with Copy details (a second skipped shows nothing new)', () => {
    const { fail, lower, o } = setup();
    const skipped: StreamEvent = { kind: 'skipped', cx: -7, cz: 12 };
    handleStreamEvent(skipped, o);
    const panel = dom.el('world-skipped-notice');
    expect(panel.textContent).toContain('Some terrain could not be generated');
    expect(dom.el('world-skipped-copy').textContent).toBe('Copy details');
    handleStreamEvent({ kind: 'skipped', cx: 1, cz: 1 }, o);
    expect(byId('world-skipped-notice')).toHaveLength(1);
    dom.el('world-skipped-dismiss').click();
    expect(byId('world-skipped-notice')).toHaveLength(0);
    // Shown once: a later skipped column after the dismissal shows nothing either.
    handleStreamEvent({ kind: 'skipped', cx: 2, cz: 2 }, o);
    expect(byId('world-skipped-notice')).toHaveLength(0);
    expect(fail).not.toHaveBeenCalled();
    expect(lower).not.toHaveBeenCalled();
  });

  test('the skipped notice\'s Copy details copies the column it names', async () => {
    const writeText = vi.fn<(text: string) => Promise<void>>(() => Promise.resolve());
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    const { o } = setup();
    handleStreamEvent({ kind: 'skipped', cx: -7, cz: 12 }, o);
    dom.el('world-skipped-copy').click();
    expect(writeText).toHaveBeenCalledTimes(1);
    expect(writeText.mock.calls[0]![0]).toContain('(-7, 12)');
    await Promise.resolve();
    expect(dom.el('world-skipped-copy').textContent).toBe('Copied');
  });

  test('a storeFull event with lowerRd 10 shows the notice whose button calls lower(10); with lowerRd null, no button', () => {
    const { fail, lower, o } = setup();
    handleStreamEvent({ kind: 'storeFull', lowerRd: 10 }, o);
    const panel = dom.el('world-store-full');
    expect(panel.textContent).toContain('The world store is full');
    const button = dom.el('world-store-full-lower');
    expect(button.tagName).toBe('BUTTON');
    expect(button.textContent).toBe('Lower to RD 10');
    button.click();
    expect(lower).toHaveBeenCalledTimes(1);
    expect(lower).toHaveBeenCalledWith(10);
    expect(fail).not.toHaveBeenCalled();
    // A second pause replaces the notice rather than stacking one more.
    handleStreamEvent({ kind: 'storeFull', lowerRd: null }, o);
    expect(byId('world-store-full')).toHaveLength(1);
    expect(() => dom.el('world-store-full-lower')).toThrow();
    expect(dom.el('world-store-full-dismiss').textContent).toBe('Dismiss');
    dom.el('world-store-full-dismiss').click();
    expect(byId('world-store-full')).toHaveLength(0);
  });
});

describe('createRdControl (SP4b spec §5, D18; Review Focus 5)', () => {
  let dom: ReturnType<typeof installDom>;
  beforeEach(() => { dom = installDom(); });
  afterEach(() => { vi.unstubAllGlobals(); });

  /**
   * The control over fakes at RD `rd`: the coordinator and the Settings screen record their calls, the world's
   * `setRenderDistance` is Task 18's `applyRenderDistance` on a real camera, the fog is the real easing, and `save`
   * records what the page would store. A navigation would go through `location.assign` (stubbed to record it).
   */
  function rig(rd = 8, panel: { setRd(rd: number | null): void } = { setRd: vi.fn() }) {
    const coordinator = { setRenderDistance: vi.fn<(rd: number) => void>() };
    const camera = new PerspectiveCamera(70, 16 / 9, 0.1, cameraFar(rd));
    const world = { camera, setRenderDistance: vi.fn((r: number) => applyRenderDistance(camera, r)) };
    const fog = createFogEase(rd);
    const saved: Array<number | null> = [];
    const assign = vi.fn();
    vi.stubGlobal('location', { assign, href: '/' });
    const control = createRdControl({ coordinator, world, fog, panel, save: (r) => { saved.push(r); }, defaultRd: 12 });
    return { control, coordinator, world, camera, fog, saved, panel, assign };
  }

  test('apply(10) applies live: coordinator.setRenderDistance(10), world.setRenderDistance(10), fog target 10, saved 10, no navigation, and camera.far 288', () => {
    const r = rig(8);
    r.control.apply(10);
    expect(r.coordinator.setRenderDistance).toHaveBeenCalledTimes(1);
    expect(r.coordinator.setRenderDistance).toHaveBeenLastCalledWith(10);
    expect(r.world.setRenderDistance).toHaveBeenCalledTimes(1);
    expect(r.world.setRenderDistance).toHaveBeenLastCalledWith(10);
    expect(r.fog.target).toBe(10);
    expect(r.saved).toEqual([10]);
    expect(r.panel.setRd).toHaveBeenLastCalledWith(10);
    expect(r.assign).not.toHaveBeenCalled();
    expect(r.camera.far).toBe(288);
  });

  test('apply(null) after RD 8 applies the default 12 and saves null', () => {
    const r = rig(8);
    r.control.apply(null);
    expect(r.coordinator.setRenderDistance).toHaveBeenLastCalledWith(12);
    expect(r.world.setRenderDistance).toHaveBeenLastCalledWith(12);
    expect(r.fog.target).toBe(12);
    expect(r.saved).toEqual([null]);
    expect(r.panel.setRd).toHaveBeenLastCalledWith(null);
    expect(r.camera.far).toBe(cameraFar(12));
  });

  test('apply(12) then apply(10) before the fog settles: the last setRenderDistance on the coordinator and the world is 10, and camera.far is 288', () => {
    const r = rig(8);
    r.control.apply(12);
    expect(r.camera.far).toBe(cameraFar(12));
    // 30 frames into the easing (the fog end at 128 of 176).
    let fogRd = 8;
    for (let i = 0; i < 30; i++) fogRd = r.fog.step(16.667, 12);
    expect((fogRd - 1) * 16).toBeCloseTo(128, 2);
    r.control.apply(10);
    expect(r.coordinator.setRenderDistance.mock.calls.map((c) => c[0])).toEqual([12, 10]);
    expect(r.world.setRenderDistance.mock.calls.map((c) => c[0])).toEqual([12, 10]);
    expect(r.fog.target).toBe(10);
    expect(r.camera.far).toBe(288);
    expect(r.saved).toEqual([12, 10]);
    // The fog stays where it is and eases on to the new end (fogEase.test.ts pins the frames).
    expect(r.fog.step(0, 12)).toBe(fogRd);
    for (let i = 0; i < 60; i++) fogRd = r.fog.step(16.667, 12);
    expect((fogRd - 1) * 16).toBe(144);
  });

  test('the bench under a reservation cap of 10: coordinator.setRenderDistance never sees an RD above 10 over the whole script (Task 26b, review M3)', () => {
    const r = rig(10);
    // The coordinator throws above its rdMax, as the real one does (`setRenderDistance`'s RangeError).
    r.coordinator.setRenderDistance.mockImplementation((rd) => {
      if (rd > 10) throw new RangeError(`rd ${rd} above rdMax 10`);
    });
    const driver = createBenchDriver({ shot: null, capacity: 64, publish: { result() {}, shotReady() {} } });
    // The live legs settle at once (L7-L9 run one frame each), at the cap like the timed script; L10 finds no surface
    // (heightAt null), so it posts nothing and flies on.
    driver.bind({
      rdMax: 10,
      heightAt: () => null,
      live: { set() {}, undo() {}, teleport: () => Promise.resolve(true), settled: () => true },
      edit: {
        post: () => Promise.resolve({ ok: true, prev: new Uint32Array(0), next: new Uint32Array(0), gathered: new Int32Array(0), gatheredPrev: new Uint32Array(0), gatheredNext: new Uint32Array(0), takenFluid: 0, takenEighths: 0 }),
        editState: () => 0, read: () => 0,
      },
      setTime() {},
      walk() {},
    });
    // The page's loop: the script's RD applied through the control when it differs from the live one.
    let liveRd = 10;
    const pose = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0 };
    for (let t = 0; ; t += 1 / 60) {
      const want = driver.pose(t, pose, liveRd);
      if (want === null) break;
      if (want !== liveRd) {
        r.control.apply(want);
        liveRd = want;
      }
    }
    expect(r.coordinator.setRenderDistance.mock.calls.map((c) => c[0])).toEqual([8, 10]);
    expect(driver.rdClampedTo).toBe(10);
    expect(r.camera.far).toBe(cameraFar(10));
  });

  test('the slow notice\'s action lowers the RD live to lowerRd(rd)', () => {
    const navigate = vi.fn<(url: string) => void>();
    const disarm = vi.fn();
    const notices = createWorldNotices(dom.body as unknown as HTMLElement, createReloader(navigate, disarm));
    const r = rig(12);
    offerLowerRd(notices, 12, r.control);
    expect(dom.el('world-slow-notice').textContent).toContain('Frames are slow at RD 12');
    const button = dom.el('world-slow-lower');
    expect(button.textContent).toBe(`Lower to RD ${lowerRd(12)}`);
    // Never automatic: nothing applies before the click.
    expect(r.coordinator.setRenderDistance).not.toHaveBeenCalled();
    button.click();
    expect(r.coordinator.setRenderDistance).toHaveBeenCalledTimes(1);
    expect(r.coordinator.setRenderDistance).toHaveBeenLastCalledWith(10);
    expect(r.world.setRenderDistance).toHaveBeenLastCalledWith(10);
    expect(r.fog.target).toBe(10);
    expect(r.saved).toEqual([10]);
    expect(r.camera.far).toBe(288);
    expect(navigate).not.toHaveBeenCalled();
    expect(disarm).not.toHaveBeenCalled();
    // At RD 4 there is no lower RD: no notice.
    dom.body.replaceChildren();
    const at4 = createWorldNotices(dom.body as unknown as HTMLElement, createReloader(navigate, disarm));
    offerLowerRd(at4, 4, r.control);
    expect(() => dom.el('world-slow-notice')).toThrow();
  });

  test('after the slow notice lowers 12 → 10, changing the FOV in the Settings screen keeps RD 10 (no setRenderDistance(12)) and #setting-rd shows 10', () => {
    const notices = createWorldNotices(dom.body as unknown as HTMLElement, createReloader(vi.fn(), vi.fn()));
    // The page's settings as it keeps them: `save` writes the rd, and its onSettings applies an rd that differs.
    let page: WorldSettings = { ...SETTINGS_DEFAULTS, rd: 12 };
    let control: { apply(rd: number | null): void } | null = null;
    const panel = mountSettingsPanel(dom.body as unknown as HTMLElement, {
      settings: page,
      onSettings: (s) => {
        const rdChanged = s.rd !== page.rd;
        page = s;
        if (rdChanged) control!.apply(s.rd);
      },
      rdMax: 16,
      defaultRd: defaultRenderDistance(REPORT),
      onClose: () => {},
    });
    const r = rig(12, panel);
    control = createRdControl({
      coordinator: r.coordinator, world: r.world, fog: r.fog, panel,
      save: (rd) => { page = { ...page, rd }; }, defaultRd: 12,
    });
    expect(dom.el('setting-rd').value).toBe('12');
    offerLowerRd(notices, 12, control);
    dom.el('world-slow-lower').click();
    expect(r.coordinator.setRenderDistance.mock.calls.map((c) => c[0])).toEqual([10]);
    expect(dom.el('setting-rd').value).toBe('10');
    const fov = dom.el('setting-fov');
    fov.value = '90';
    fov.dispatchEvent(new Event('input'));
    expect(page.fov).toBe(90);
    expect(page.rd).toBe(10);
    expect(r.coordinator.setRenderDistance.mock.calls.map((c) => c[0])).toEqual([10]);
    expect(r.world.setRenderDistance.mock.calls.map((c) => c[0])).toEqual([10]);
    expect(dom.el('setting-rd').value).toBe('10');
    expect(r.camera.far).toBe(288);
    // The screen's select itself applies live too.
    const rd = dom.el('setting-rd');
    rd.value = '14';
    rd.dispatchEvent(new Event('change'));
    expect(r.coordinator.setRenderDistance).toHaveBeenLastCalledWith(14);
    expect(page.rd).toBe(14);
  });

  describe('the Settings screen\'s RD select shows the RD in force (rulings R8)', () => {
    test('on load: the URL\'s RD on a ?rd= load, else the saved setting (null: Default)', () => {
      expect(rdShownOnLoad(4, 4, 6)).toBe(4);
      expect(rdShownOnLoad(4, 4, null)).toBe(4);
      expect(rdShownOnLoad(null, 6, 6)).toBe(6);
      expect(rdShownOnLoad(null, 12, null)).toBeNull();
    });

    test('a change from the screen keeps the saved rd unless the rd differs from the RD in force', () => {
      const saved: WorldSettings = { ...SETTINGS_DEFAULTS, rd: 6 };
      // A FOV change from a screen showing RD 4: saved with rd 6 kept, no rd applied.
      expect(settingsChange(saved, { ...saved, rd: 4, fov: 90 }, 4)).toEqual({ settings: { ...saved, fov: 90 }, applyRd: false });
      // The saved value, different from the RD in force, applies.
      expect(settingsChange(saved, { ...saved, rd: 6 }, 4)).toEqual({ settings: saved, applyRd: true });
      expect(settingsChange(saved, { ...saved, rd: null }, 4).applyRd).toBe(true);
      // The RD in force is a no-op.
      expect(settingsChange(saved, { ...saved, rd: 4 }, 4)).toEqual({ settings: saved, applyRd: false });
    });

    test('?rd=4 with 6 saved: #setting-rd shows 4; a FOV change keeps 6 saved; choosing 4 is a no-op; choosing 6 applies RD 6 live and saves it', () => {
      // The page's wiring: the screen gets the RD in force, its onSettings goes through settingsChange, and the RD
      // control's panel tracks what the select shows.
      let page: WorldSettings = { ...SETTINGS_DEFAULTS, rd: 6 };
      let shown = rdShownOnLoad(4, 4, page.rd);
      const stored: WorldSettings[] = [];
      let control: { apply(rd: number | null): void } | null = null;
      const panel = mountSettingsPanel(dom.body as unknown as HTMLElement, {
        settings: { ...page, rd: shown },
        onSettings: (s) => {
          const c = settingsChange(page, s, shown);
          page = c.settings;
          stored.push(page);
          if (c.applyRd) control!.apply(s.rd);
        },
        rdMax: 16,
        defaultRd: defaultRenderDistance(REPORT),
        onClose: () => {},
      });
      const r = rig(4);
      control = createRdControl({
        coordinator: r.coordinator, world: r.world, fog: r.fog,
        panel: { setRd: (v) => { shown = v; panel.setRd(v); } },
        save: (v) => { page = { ...page, rd: v }; stored.push(page); }, defaultRd: 12,
      });
      const select = dom.el('setting-rd');
      expect(select.value).toBe('4');
      const fov = dom.el('setting-fov');
      fov.value = '90';
      fov.dispatchEvent(new Event('input'));
      expect(stored.at(-1)).toEqual({ ...SETTINGS_DEFAULTS, rd: 6, fov: 90 });
      expect(select.value).toBe('4');
      select.value = '4';
      select.dispatchEvent(new Event('change'));
      expect(r.coordinator.setRenderDistance).not.toHaveBeenCalled();
      expect(stored.at(-1)!.rd).toBe(6);
      select.value = '6';
      select.dispatchEvent(new Event('change'));
      expect(r.coordinator.setRenderDistance.mock.calls.map((c) => c[0])).toEqual([6]);
      expect(r.world.setRenderDistance).toHaveBeenLastCalledWith(6);
      expect(r.fog.target).toBe(6);
      expect(stored.at(-1)).toEqual({ ...SETTINGS_DEFAULTS, rd: 6, fov: 90 });
      expect(select.value).toBe('6');
      expect(shown).toBe(6);
      expect(r.assign).not.toHaveBeenCalled();
    });

    test('after the mode switch to split, a FOV change from the Settings screen keeps mapMode: \'split\' and watchLive: false (SP4c spec §2.5)', () => {
      // The screen's copy of the settings is the one it saw at mount (full, watching live); the map's header changes the
      // saved settings afterwards, and the screen has no control for either field.
      let page: WorldSettings = { ...SETTINGS_DEFAULTS };
      const stored: WorldSettings[] = [];
      mountSettingsPanel(dom.body as unknown as HTMLElement, {
        settings: page,
        onSettings: (s) => {
          page = settingsChange(page, s, null).settings;
          stored.push(page);
        },
        rdMax: 16,
        defaultRd: defaultRenderDistance(REPORT),
        onClose: () => {},
      });
      // The mode switch and the Watch live checkbox (the overlay's header) save at once.
      page = { ...page, mapMode: 'split', watchLive: false };
      const fov = dom.el('setting-fov');
      fov.value = '90';
      fov.dispatchEvent(new Event('input'));
      expect(stored.at(-1)).toEqual({ ...SETTINGS_DEFAULTS, fov: 90, mapMode: 'split', watchLive: false });
      expect(settingsChange(page, { ...page, mapMode: 'full', watchLive: true, fov: 80 }, null).settings)
        .toEqual({ ...SETTINGS_DEFAULTS, fov: 80, mapMode: 'split', watchLive: false });
    });
  });
});

describe('onDriverStatus (the configure driver after the reveal, SP4c spec §4.3)', () => {
  const status = (error: string | null): DriverStatus => ({
    lastLatencyMs: null, pending: false, queued: false, settled: true, poolEpoch: 3, sessionEpoch: 2, error,
  });

  test('a status with an error calls fail (the failure panel with Copy details); a status without one calls nothing', () => {
    const failed: Array<[string, unknown]> = [];
    const fail = (cause: string, e: unknown): void => { failed.push([cause, e]); };
    onDriverStatus(status(null), fail);
    onDriverStatus({ ...status(null), pending: true, queued: true }, fail);
    expect(failed).toEqual([]);
    onDriverStatus(status('BAD_PARAMS: density.defs refused'), fail);
    expect(failed).toHaveLength(1);
    expect(failed[0]![0]).toContain('BAD_PARAMS: density.defs refused');
    expect(failed[0]![1]).toBeInstanceOf(Error);
    expect((failed[0]![1] as Error).message).toBe('BAD_PARAMS: density.defs refused');
  });

  test('rulings R3: a spawn error (the map\'s spawn-marker query) does not stop the world; a configure error, WorkerFailed included, still does', () => {
    const failed: Array<[string, unknown]> = [];
    const fail = (cause: string, e: unknown): void => { failed.push([cause, e]); };
    onDriverStatus(status('spawn: worker 2 died'), fail);
    onDriverStatus({ ...status('spawn: JOB_FAILED: no land'), pending: true }, fail);
    expect(failed).toEqual([]);
    onDriverStatus(status('worker 3 died'), fail);
    expect(failed).toHaveLength(1);
    expect(failed[0]![0]).toBe('Live editing stopped: worker 3 died');
  });
});

describe('the world\'s URL (createWorldUrl, SP4c spec §1.6, D20)', () => {
  /** The page's URL rules on fakes: a real session, the camera, a recording writer and a location. */
  function rig(search = '?rd=8&renderer=mesh') {
    const session = openMapSession(DEFAULT_MAP_STATE, () => [1, 2]);
    const camera: HereState & { x: number; y: number; z: number } = { x: 100.4, y: 90, z: -40.2, yaw: 30, pitch: -10 };
    let tool: { view: MapView } | null = null;
    const written: string[] = [];
    const url = createWorldUrl({
      session,
      // The page's view: the tool's, or camera-centred before the first M.
      view: () => worldMapView(tool, camera),
      camera,
      writer: { set: (u) => { written.push(u); } },
      loc: { pathname: '/', search },
    });
    const hashOf = (u: string) => decodeMapState(u.slice(u.indexOf('#')));
    const searchOf = (u: string) => u.slice(u.indexOf('?'), u.indexOf('#'));
    return { session, camera, written, url, hashOf, searchOf, mount: (v: MapView) => { tool = { view: v }; }, setView: (v: MapView) => { tool = { view: v }; } };
  }

  test('after an Apply of `density.detailAmpHi` 4.0, `here()` (the context-loss Reload\'s href) decodes to the edited patch', () => {
    const r = rig();
    // The hash the page was loaded with carries no patch.
    expect(r.hashOf(r.url.here(null)).state.patch).toEqual({});
    expect(r.session.set('density.detailAmpHi', 4.0).ok).toBe(true);
    r.url.applied();
    const href = r.url.here(null);
    const decoded = r.hashOf(href);
    expect(decoded.error).toBeNull();
    expect(decoded.state.patch).toEqual({ density: { detailAmpHi: 4 } });
    expect(decoded.state.seed).toBe('42');
    // Around the camera now, in hereUrl's format, with the RD the Reload passes.
    expect(href.slice(0, href.indexOf('#'))).toBe('/?at=100,-40&y=90&yaw=30.0&pitch=-10.0');
    r.camera.x = 600;
    expect(r.url.here(10).slice(0, r.url.here(10).indexOf('#'))).toBe('/?at=600,-40&y=90&yaw=30.0&pitch=-10.0&rd=10');
  });

  test('the URL written after the Apply is `pathname + search + \'#\' + hash`, never `?map`', () => {
    const r = rig();
    r.session.set('density.detailAmpHi', 4.0);
    r.url.applied();
    expect(r.written).toEqual([`/?rd=8&renderer=mesh#${worldHash(r.session, worldMapView(null, r.camera))}`]);
    expect(r.written[0]).not.toContain('map#');
    expect(new URLSearchParams(r.searchOf(r.written[0]!)).has('map')).toBe(false);
    // No search at all (entered from the start screen): the path and the hash.
    const bare = rig('');
    bare.url.applied();
    expect(bare.written[0]).toBe(`/#${worldHash(bare.session, worldMapView(null, bare.camera))}`);
  });

  test('`viewChanged` writes the new view in the hash', () => {
    const r = rig();
    const v: MapView = { x: 2048, z: -512, bpp: 16, layer: 'relief' };
    r.mount(v);
    r.url.viewChanged();
    expect(r.hashOf(r.written.at(-1)!).state.view).toEqual(v);
    r.setView({ ...v, x: 4096, bpp: 0.5 });
    r.url.viewChanged();
    expect(r.hashOf(r.written.at(-1)!).state.view).toEqual({ ...v, x: 4096, bpp: 0.5 });
    expect(r.written).toHaveLength(2);
  });

  test('before the first M the hash\'s view is centred on the camera at 4 blocks/px', () => {
    const r = rig();
    r.camera.x = 300;
    r.camera.z = -75;
    r.url.applied();
    expect(WORLD_MAP_BPP).toBe(4);
    expect(r.hashOf(r.written[0]!).state.view).toEqual({ x: 300, z: -75, bpp: 4, layer: DEFAULT_MAP_STATE.view.layer });
    // A camera past the hash's window (±524,288) is clamped to ±500,000, so the reload still decodes.
    r.camera.x = 600_000;
    r.camera.z = -600_000;
    r.url.applied();
    const far = r.hashOf(r.written[1]!);
    expect(far.error).toBeNull();
    expect([far.state.view.x, far.state.view.z]).toEqual([500_000, -500_000]);
  });

  test('`arrived` rewrites the search\'s `at` to the arrival, and nothing else does (a flight of 500 blocks does not)', () => {
    const r = rig('?at=0,0&y=80&yaw=0.0&pitch=0.0&rd=8');
    // A flight of 500 blocks, then an Apply and a view change: the search is the one the page was loaded with.
    r.camera.x += 500;
    r.url.applied();
    r.url.viewChanged();
    expect(r.written.map(r.searchOf)).toEqual(['?at=0,0&y=80&yaw=0.0&pitch=0.0&rd=8', '?at=0,0&y=80&yaw=0.0&pitch=0.0&rd=8']);
    // A teleport arrives: the URL is written with the arrival's place, rd kept in place.
    r.url.arrived({ x: 1000.5, y: 110, z: -2000.5, yaw: 45, pitch: -5 });
    expect(r.searchOf(r.written.at(-1)!)).toBe('?at=1001,-2000&y=110&yaw=45.0&pitch=-5.0&rd=8');
    // Flying on and applying again keeps the teleport's place, so F5 returns there.
    r.camera.x += 500;
    r.url.applied();
    expect(r.searchOf(r.written.at(-1)!)).toBe('?at=1001,-2000&y=110&yaw=45.0&pitch=-5.0&rd=8');
    expect(r.written).toHaveLength(4);
  });

  describe('the URL-oversize notice in the world', () => {
    let dom: ReturnType<typeof installDom>;
    beforeEach(() => { dom = installDom(); });
    afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

    const rows = () => dom.el('world-notices').querySelectorAll('div');

    test('`oversizeNotice(worldNotices)` shows and hides its notice in `.world-notices`', () => {
      const notices = createWorldNotices(dom.body as unknown as HTMLElement, createReloader(vi.fn(), vi.fn()));
      expect(dom.el('world-notices').className).toBe('world-notices');
      const onOversize = oversizeNotice(notices);
      onOversize(true);
      expect(rows()).toHaveLength(1);
      expect(rows()[0]!.textContent).toContain(URL_OVERSIZE_NOTICE);
      // Shown again with the same text: replaced, not repeated.
      onOversize(true);
      expect(rows()).toHaveLength(1);
      onOversize(false);
      expect(rows()).toHaveLength(0);
      // Through the page's writer: a hash over 64 KiB is not written and shows the notice; one that fits hides it.
      vi.useFakeTimers();
      const write = vi.fn<(u: string) => void>();
      const writer = createUrlWriter(write, 200, 1000, oversizeNotice(notices));
      writer.set(`/#${'a'.repeat(URL_HASH_MAX + 1)}`);
      vi.advanceTimersByTime(200);
      expect(write).not.toHaveBeenCalled();
      expect(rows().map((d) => d.textContent)).toEqual([expect.stringContaining(URL_OVERSIZE_NOTICE)]);
      writer.set('/#short');
      vi.advanceTimersByTime(200);
      expect(write).toHaveBeenCalledWith('/#short');
      expect(rows()).toHaveLength(0);
    });

    test('show is Notices-shaped: kind, actions, a dismiss button and a timeout; dispose clears its timers', () => {
      vi.useFakeTimers();
      const notices = createWorldNotices(dom.body as unknown as HTMLElement, createReloader(vi.fn(), vi.fn()));
      const run = vi.fn();
      notices.show('Could not teleport', { kind: 'error', actions: [{ label: 'Retry', run }] });
      const row = rows()[0]!;
      expect(row.className).toBe('world-notice world-notice-error');
      const [retry, dismiss] = row.querySelectorAll('button');
      expect(retry!.textContent).toBe('Retry');
      retry!.click();
      expect(run).toHaveBeenCalledTimes(1);
      expect(rows()).toHaveLength(0);
      notices.show('Undo', { timeoutMs: 1500 });
      expect(rows()[0]!.className).toBe('world-notice');
      vi.advanceTimersByTime(1499);
      expect(rows()).toHaveLength(1);
      vi.advanceTimersByTime(1);
      expect(rows()).toHaveLength(0);
      notices.show('Undo', { timeoutMs: 1500 });
      rows()[0]!.querySelectorAll('button')[0]!.click();
      expect(rows()).toHaveLength(0);
      expect(dismiss!.textContent).toBe('Dismiss');
      notices.show('Redo', { timeoutMs: 1500 });
      notices.dispose();
      expect(vi.getTimerCount()).toBe(0);
    });
  });

  test('the page wires it: the overlay\'s `viewChanged`, the teleport\'s `onArrive`, the writer\'s dispose; no `hashchange` and no mount-time hash in the Reloads', () => {
    // The page's post-reveal wiring cannot be mounted in the unit project, so its source is pinned.
    const src = readFileSync(new URL('../../src/ui/world/worldPage.ts', import.meta.url), 'utf8');
    expect(src).not.toMatch(/['"]hashchange['"]/);
    expect(src).not.toMatch(/hereUrl\(fly, [^)]*, hash\)/);
    expect(src).toMatch(/viewChanged: \(\) => worldUrl\.viewChanged\(\)/);
    expect(src).toMatch(/onArrive: \(_x, _z, landing\) => \{\s*worldUrl\.arrived\(fly\);/);
    expect(src).toMatch(/teardown\.push\(\(\) => urlWriter\.dispose\(\)\)/);
  });

  test('Task 20b: `flushOnPageHide` flushes the writer on every pagehide until its remover runs; the page wires it to the world\'s writer and its teardown', () => {
    const listeners = new Map<string, Set<() => void>>();
    const win = {
      addEventListener: (type: string, fn: () => void) => { if (!listeners.has(type)) listeners.set(type, new Set()); listeners.get(type)!.add(fn); },
      removeEventListener: (type: string, fn: () => void) => { listeners.get(type)?.delete(fn); },
    };
    const fire = (type: string) => { for (const fn of [...(listeners.get(type) ?? [])]) fn(); };
    let flushes = 0;
    const remove = flushOnPageHide(win, { flush: () => { flushes++; } });
    expect([...listeners.keys()]).toEqual(['pagehide']);
    fire('pagehide');
    fire('pagehide');
    expect(flushes).toBe(2);
    remove();
    expect(listeners.get('pagehide')!.size).toBe(0);
    fire('pagehide');
    expect(flushes).toBe(2);
    // A debounced write pending at pagehide (F5 within 200 ms of an Apply) reaches the URL.
    vi.useFakeTimers();
    try {
      const write = vi.fn<(u: string) => void>();
      const writer = createUrlWriter(write, 200, 1000, () => {});
      const off = flushOnPageHide(win, writer);
      writer.set('/?rd=8#applied');
      fire('pagehide');
      expect(write.mock.calls).toEqual([['/?rd=8#applied']]);
      off();
      writer.dispose();
    } finally {
      vi.useRealTimers();
    }
    const src = readFileSync(new URL('../../src/ui/world/worldPage.ts', import.meta.url), 'utf8');
    expect(src).toMatch(/teardown\.push\(flushOnPageHide\(window, urlWriter\)\)/);
  });

  test('Task 20b: the teleport is disposed in the page\'s teardown (a landing pending at teardown settles silently)', () => {
    const src = readFileSync(new URL('../../src/ui/world/worldPage.ts', import.meta.url), 'utf8');
    expect(src).toMatch(/teardown\.push\(\(\) => teleporter\.dispose\(\)\)/);
  });

  test('ruling R5: a failure after the reveal also disposes the teleport, before the pool is terminated (no "Could not teleport" beside the failure panel)', () => {
    // pool.terminate rejects a landing in flight with WorkerFailed, which would call onFail; a disposed teleport settles
    // it silently (Task 20b). The page's post-reveal wiring cannot be mounted in the unit project, so its source is pinned.
    const src = readFileSync(new URL('../../src/ui/world/worldPage.ts', import.meta.url), 'utf8');
    // The streaming route's (the bench's own, earlier, has no map and no teleport).
    const start = src.indexOf('\n    failAfterReveal = (cause, shown) => {');
    expect(start).toBeGreaterThan(-1);
    const block = src.slice(start, src.indexOf('\n    };', start + 1));
    expect(block).toMatch(/closeMap: \(\) => closeOverlays\(paletteRef, mapRef, placeDialogRef, settingsRef\)/);
    const release = block.slice(block.indexOf('release: ['));
    expect(release).toMatch(/^\s*\(\) => teleport\?\.dispose\(\),$/m);
    expect(release.indexOf('teleport?.dispose()')).toBeLessThan(release.indexOf('pool?.terminate()'));
    // The page's one teleport is the one the release list reaches.
    expect(src).toMatch(/^\s*let teleport: Teleport \| null = null;$/m);
    expect(src).toMatch(/^\s*teleport = teleporter;$/m);
  });
});

describe('the smoke\'s test hook, window.__wiTest under ?wiTest=1 (SP4c spec §8.6)', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  /** A window's four timer functions, over the fake clock. */
  const timerWindow = () => ({
    setTimeout: ((fn: () => void, ms?: number, ...args: unknown[]) => globalThis.setTimeout(fn, ms, ...args)) as unknown as Window['setTimeout'],
    clearTimeout: ((id?: number) => globalThis.clearTimeout(id)) as Window['clearTimeout'],
    setInterval: ((fn: () => void, ms?: number, ...args: unknown[]) => globalThis.setInterval(fn, ms, ...args)) as unknown as Window['setInterval'],
    clearInterval: ((id?: number) => globalThis.clearInterval(id)) as Window['clearInterval'],
  });

  test('countPendingTimers counts the timeouts not yet fired or cleared and the intervals not yet cleared', () => {
    const win = timerWindow();
    const pending = countPendingTimers(win);
    expect(pending()).toBe(0);
    const fired = vi.fn();
    const a = win.setTimeout(fired, 100, 'x', 2);
    const b = win.setTimeout(() => {}, 300);
    const i = win.setInterval(() => {}, 50);
    expect(pending()).toBe(3);
    vi.advanceTimersByTime(100);
    // The handler runs with its arguments, and the timer is no longer pending.
    expect(fired).toHaveBeenCalledWith('x', 2);
    expect(pending()).toBe(2);
    win.clearTimeout(b);
    win.clearTimeout(a);
    expect(pending()).toBe(1);
    vi.advanceTimersByTime(500);
    expect(pending()).toBe(1);
    win.clearInterval(i);
    expect(pending()).toBe(0);
    // The ids are the real ones: a cleared timer never fires.
    const never = vi.fn();
    win.clearTimeout(win.setTimeout(never, 10));
    vi.advanceTimersByTime(20);
    expect(never).not.toHaveBeenCalled();
    expect(pending()).toBe(0);
  });

  test('countTileCalls counts the pool\'s tile calls and passes everything else through, getters included', async () => {
    let epoch = 3;
    const pool = {
      get epoch() { return epoch; },
      size: 4,
      tile: vi.fn(async (req: { tx: number }, priority: number) => ({ req, priority })),
      point: vi.fn(async (x: number) => x * 2),
    };
    let n = 0;
    const counted = countTileCalls(pool, () => { n++; });
    expect(await counted.tile({ tx: 1 }, 5)).toEqual({ req: { tx: 1 }, priority: 5 });
    await counted.tile({ tx: 2 }, 6);
    expect(n).toBe(2);
    expect(pool.tile).toHaveBeenCalledTimes(2);
    expect(await counted.point(4)).toBe(8);
    expect(n).toBe(2);
    expect(counted.size).toBe(4);
    epoch = 7;
    expect(counted.epoch).toBe(7);
  });

  test('the page plays the reveal (SP7b spec §4.5, §5.2; Task 18): one manager over the section renderer\'s reveal writes, hearing its staging and stepped by the renderer\'s frame, its done offsets on every MESH request and its static remeshes on the coordinator\'s ordinary lane; live where each route lifts the loading screen; the flight route writes its clamped rendered step (the source)', () => {
    const src = readFileSync(new URL('../../src/ui/world/worldPage.ts', import.meta.url), 'utf8');
    expect(src.match(/createRevealManager\(/g)).toHaveLength(1);
    expect(src).toContain('    const reveal = createRevealManager({\n      backend: { writeQuads: (cx, cz, row, quads, from, n, originals) => sections.writeRevealQuads(cx, cz, row, quads, from, n, originals) },\n      remesh: (cx, cz) => coordinator.requestRemesh(cx, cz),\n      // The bench\'s `&sim=rd` runs it at the RD (SP7b spec §13.4).\n      simDistance: () => revealSimDistance(opts.bench, settings.simDistance, rd ?? loadRd),\n      rd: () => rd ?? loadRd,\n    });\n    teardown.push(sections.addColumnListener(reveal));\n    world.setReveal(reveal);\n');
    // The bench's renderer steps the same manager with its step timed (SP7b spec §13.4, LR's `revealStepMainP95`).
    expect(src).toContain('        world.setReveal(timedRevealStep(reveal, () => performance.now(), revealTiming));\n');
    expect(src).toContain('      jobs: worldJobsOf(workers, benchLog?.sim ?? simClient, (cx, cz) => reveal.revealDone(cx, cz)),\n');
    // The tint of a column (SP8a spec §4.5) is written in the same call that shows it, before the reveal's listener hears it.
    const tint = src.indexOf('    teardown.push(sections.addColumnListener(createTintListener(store, world.tint)));\n');
    expect(tint).toBeGreaterThan(0);
    expect(tint).toBeLessThan(src.indexOf('    teardown.push(sections.addColumnListener(reveal));\n'));
    // The manager exists before the coordinator issues its first MESH.
    expect(src.indexOf('const reveal = createRevealManager(')).toBeLessThan(src.indexOf('const coordinator = createCoordinator('));
    // Live on each route once its loading screen goes: the flight, the bench and the streaming route (one each).
    expect(src.match(/reveal\.setLive\(true\);/g)).toHaveLength(3);
    expect(src).toContain('      loading.dispose();\n      reveal.setLive(true);\n      // The reveal\'s clock');
    expect(src).toContain('      const bench = opts.bench;\n      loading.dispose();\n      reveal.setLive(true);\n');
    expect(src).toContain('    reveal.setLive(true);\n    if (overlay) {\n      void loading.fadeOut(FADE_MS);');
    expect(src).toContain('          frame.stepS = renderedAt === renderedAt ? Math.min((now - renderedAt) / 1000, MAX_STEP_S) : 0;\n          renderedAt = now;\n          world.frame(frameState());\n');
  });

  test('installWiTest puts the hook on the window: timers at once; the page\'s parts after attach (throwing before, edit, take and blockAt included, and the build and walk steps\' reads); lastLanding with null water for −∞', async () => {
    const win: ReturnType<typeof timerWindow> & { __wiTest?: WiTest } = timerWindow();
    const install = installWiTest(win);
    const hook = install.hook;
    expect(win.__wiTest).toBe(hook);
    win.setTimeout(() => {}, 100);
    expect(hook.timers()).toBe(1);
    expect(() => hook.owner()).toThrow(/not attached/);
    expect(() => hook.blockAt(0, 0, 0)).toThrow(/not attached/);
    expect(() => hook.take(0, 0, 0)).toThrow(/not attached/);
    expect(() => hook.tool('cut', [0, 0, 0], [1, 1, 1], 0)).toThrow(/not attached/);
    expect(() => hook.valueAt(0, 0, 0)).toThrow(/not attached/);
    expect(() => hook.feet()).toThrow(/not attached/);
    expect(hook.tileRequests()).toBe(0);
    expect(hook.lastLanding()).toBeNull();
    // The sound's counts come before the page attaches: a failed load is read too (SP8c1 spec §7.2).
    expect(hook.sound()).toEqual({ voices: 0, beds: 0, sources: 0, contexts: 0, workers: 0, played: 0 });
    const counts = { voices: 1, beds: 2, sources: 3, contexts: 1, workers: 1, played: 4 };
    install.sound(() => counts);
    expect(hook.sound()).toBe(counts);
    const page: WiTestPage = {
      listenerCount: () => 2,
      closeOverlay: vi.fn(),
      disposeTool: vi.fn(),
      forceFatal: vi.fn(),
      owner: () => 'map',
      stale: () => 17,
      rd: () => 12,
      filled: () => 11,
      revealActive: () => 3,
      edit: vi.fn(async (x: number, y: number, z: number, state: number, fluid: number) => `${x} ${y} ${z} ${state} ${fluid}`),
      take: vi.fn(async (x: number, y: number, z: number) => ({ reply: `take ${x} ${y} ${z}`, takenFluid: 1, takenEighths: 8 })),
      tool: vi.fn(async (kind: 'cut' | 'paste', from: readonly number[], to: readonly number[], value: number) => `${kind} ${from.join(' ')} ${to.join(' ')} ${value}`),
      blockAt: (x, y, z) => x + y + z,
      valueAt: (x, y, z) => x * y * z,
      mode: () => 'walk',
      aim: () => ({ hit: true, x: 4, y: 69, z: -2, face: 4, outline: false }),
      hotbar: () => ({ active: 2, slots: ['Stone', 'Dirt', 'Bricks'] }),
      blockHistory: () => ({ size: 3, redo: 1 }),
      lightAt: (x, y, z) => x * 100 + y + z,
      feet: () => ({ x: 0.5, y: 70, z: -3.5, onGround: true, snapPending: false, snapY: null }),
      heightAt: (x, z) => (x === 0 ? null : x + z),
      worldId: () => 'w1',
      flushNow: async () => ({ ok: true, flushSeq: 4 }),
      places: () => [{ id: 'p1', name: 'Home', colour: 2, x: 1, y: 70, z: -3, yaw: 45, pitch: -10 }],
      modify: vi.fn(),
      worldHash: async () => '0123456789abcdef',
      pose: () => ({ x: 1.25, y: 71.62, z: -3.5, yaw: 45, pitch: -10 }),
      clock: () => ({ t: 0.25, speedIndex: 1 }),
      fov: () => 80,
      markOlderGenerator: vi.fn(async () => {}),
      selection: () => ({ mode: 'select', corner1: [1, 2, 3], corner2: null }),
      clipboard: async () => ({ w: 4, h: 3, d: 2, hash: 'feedfacecafebeef' }),
      ghost: () => ({ shown: true, anchor: [5, 70, -6], turns: 1, refusal: null }),
      select: vi.fn(),
      placeGhost: vi.fn(),
      confirmPaste: vi.fn(async () => 'ok'),
      simTicked: () => 5,
      simTicks: () => 120,
    };
    expect(() => hook.selection()).toThrow(/not attached/);
    expect(() => hook.simTicked()).toThrow(/not attached/);
    expect(() => hook.simTicks()).toThrow(/not attached/);
    install.attach(page);
    expect([hook.listenerCount(), hook.owner(), hook.stale()]).toEqual([2, 'map', 17]);
    // The review shots' stream wait (SP6a, Task 48e): the live RD and the revealed radius around the camera.
    expect([hook.rd(), hook.filled()]).toEqual([12, 11]);
    const src = readFileSync(new URL('../../src/ui/world/worldPage.ts', import.meta.url), 'utf8');
    expect(src).toContain('      rd: () => liveRd,\n      filled: () => filledRadius(Math.floor(fly.x) >> 4, Math.floor(fly.z) >> 4, liveRd, isRevealed),\n');
    // The smoke's reveal wait (SP7b spec §4.5, Task 18): the page's reveal manager's `active`, 0 when idle.
    expect(hook.revealActive()).toBe(3);
    expect(src).toContain('      revealActive: () => reveal.active,\n');
    // The SP5a parts (spec §6.4): the edit and the read-back pass through to the page.
    expect(await hook.edit(1, 70, -3, 25, 0)).toBe('1 70 -3 25 0');
    // The empty bucket's take (SP7d §9.3) passes through to the page too.
    expect(await hook.take(2, 71, -4)).toEqual({ reply: 'take 2 71 -4', takenFluid: 1, takenEighths: 8 });
    expect((page.take as ReturnType<typeof vi.fn>).mock.calls).toEqual([[2, 71, -4]]);
    expect(hook.blockAt(1, 2, 3)).toBe(6);
    // The review links' tool batch and value read (SP7e, Task 72) pass through to the page.
    expect(await hook.tool('paste', [1, 2, 3], [4, 5, 6], 256)).toBe('paste 1 2 3 4 5 6 256');
    expect(hook.valueAt(2, 3, 4)).toBe(24);
    // The build and walk steps' reads (spec §6.4) pass through to the page too.
    expect(hook.mode()).toBe('walk');
    expect(hook.aim()).toEqual({ hit: true, x: 4, y: 69, z: -2, face: 4, outline: false });
    expect(hook.hotbar()).toEqual({ active: 2, slots: ['Stone', 'Dirt', 'Bricks'] });
    expect(hook.blockHistory()).toEqual({ size: 3, redo: 1 });
    expect(hook.lightAt(1, 2, 3)).toBe(105);
    expect(hook.feet()).toEqual({ x: 0.5, y: 70, z: -3.5, onGround: true, snapPending: false, snapY: null });
    expect([hook.heightAt(0, 5), hook.heightAt(2, 5)]).toEqual([null, 7]);
    // The saved-world parts (SP5b spec §6.5) pass through to the page as well.
    expect(hook.worldId()).toBe('w1');
    expect(await hook.flushNow()).toEqual({ ok: true, flushSeq: 4 });
    expect(hook.places().map((p) => p.name)).toEqual(['Home']);
    hook.modify(true);
    expect((page.modify as ReturnType<typeof vi.fn>).mock.calls).toEqual([[true]]);
    expect(await hook.worldHash()).toBe('0123456789abcdef');
    expect(hook.pose()).toEqual({ x: 1.25, y: 71.62, z: -3.5, yaw: 45, pitch: -10 });
    expect(hook.clock()).toEqual({ t: 0.25, speedIndex: 1 });
    expect(hook.fov()).toBe(80);
    await hook.markOlderGenerator('w2');
    expect((page.markOlderGenerator as ReturnType<typeof vi.fn>).mock.calls).toEqual([['w2']]);
    // The selection tool's parts (SP5c spec §10.8) pass through to the page.
    expect(hook.selection()).toEqual({ mode: 'select', corner1: [1, 2, 3], corner2: null });
    expect(await hook.clipboard()).toEqual({ w: 4, h: 3, d: 2, hash: 'feedfacecafebeef' });
    expect(hook.ghost()).toEqual({ shown: true, anchor: [5, 70, -6], turns: 1, refusal: null });
    hook.select(1, 2, 3, 4, 5, 6);
    expect((page.select as ReturnType<typeof vi.fn>).mock.calls).toEqual([[1, 2, 3, 4, 5, 6]]);
    hook.placeGhost(7, 8, 9);
    expect((page.placeGhost as ReturnType<typeof vi.fn>).mock.calls).toEqual([[7, 8, 9]]);
    expect(await hook.confirmPaste()).toBe('ok');
    // The smoke's sim step (SP7c spec §13.1): the sim's `ticked` posts with changes, passed through.
    expect(hook.simTicked()).toBe(5);
    // The review shots' clock (SP7c spec §13.1): the ticks the sim's posts carried, passed through.
    expect(hook.simTicks()).toBe(120);
    hook.closeOverlay();
    hook.disposeTool();
    hook.forceFatal();
    expect([page.closeOverlay, page.disposeTool, page.forceFatal].map((f) => (f as ReturnType<typeof vi.fn>).mock.calls.length)).toEqual([1, 1, 1]);
    const pool = install.countTiles({ tile: async () => 1 });
    await pool.tile();
    expect(hook.tileRequests()).toBe(1);
    install.landed({ surface: 66, water: Number.NEGATIVE_INFINITY, y: 90 });
    expect(hook.lastLanding()).toEqual({ surface: 66, water: null, y: 90 });
    install.landed({ surface: 40, water: 63, y: 87 });
    expect(hook.lastLanding()).toEqual({ surface: 40, water: 63, y: 87 });
  });

  test('the hook\'s selection parts (SP5c spec §10.8): the tool\'s mode and corners, the clipboard read from storage with its sizes and hash, the ghost, the corners set, the ghost pinned, the page\'s confirm', async () => {
    const tool = createSelectTool();
    const kv = createMemoryKV();
    const clipboard = createClipboardStore({ kv: async () => kv, notices: { show() {} } });
    let pinned: unknown[] | null = null;
    let state: { box: { x0: number; y0: number; z0: number; w: number; h: number; d: number } | null; refusal: { why: 'unloaded' } | null; counts: null; shown: boolean } = {
      box: null, refusal: null, counts: null, shown: false,
    };
    const actions = {
      ghostState: () => state,
      placeAt: (x: number, y: number, z: number, pin?: boolean) => { pinned = [x, y, z, pin]; },
      confirm: vi.fn(async () => 'ok'),
    };
    const h = selectionHooks({ tool, actions, clipboard });
    expect(h.selection()).toEqual({ mode: 'off', corner1: null, corner2: null });
    // The corners are set only in `select` (Q first), as LMB and RMB would mark them.
    h.select(1, 70, 2, 4, 72, 5);
    expect(h.selection()).toEqual({ mode: 'off', corner1: null, corner2: null });
    tool.toggle();
    h.select(4, 72, 5, 1, 70, 2);
    expect(h.selection()).toEqual({ mode: 'select', corner1: [4, 72, 5], corner2: [1, 70, 2] });
    expect(tool.selection()).toEqual({ x0: 1, y0: 70, z0: 2, w: 4, h: 3, d: 4 });
    // The clipboard: null with none stored; else its sizes and the values' hash, read from storage (not a memory copy).
    expect(await h.clipboard()).toBeNull();
    const values = Uint32Array.from({ length: 2 * 1 * 3 }, (_, i) => (i === 4 ? (STONE << 8) | WATER_SOURCE : i % 2 === 0 ? STONE << 8 : 0));
    await kv.write(clipboardOps(encodeClipboard(2, 1, 3, values)));
    expect(await h.clipboard()).toEqual({ w: 2, h: 1, d: 3, hash: clipboardHash(values) });
    expect(clipboardHash(values)).toMatch(/^[0-9a-f]{16}$/);
    expect(clipboardHash(values)).not.toBe(clipboardHash(values.map((v, i) => (i === 4 ? STONE << 8 : v))));
    // The ghost: its min corner, the tool's turns, the refusal as its text.
    expect(h.ghost()).toEqual({ shown: false, anchor: null, turns: 0, refusal: null });
    expect(tool.place('paste')).toBe(true);
    tool.turn(1);
    state = { box: { x0: 3, y0: 66, z0: -4, w: 3, h: 1, d: 2 }, refusal: { why: 'unloaded' }, counts: null, shown: true };
    expect(h.ghost()).toEqual({ shown: true, anchor: [3, 66, -4], turns: 1, refusal: 'part of it is not loaded' });
    // placeGhost pins the ghost's min corner; confirmPaste is the page's own confirm.
    h.placeGhost(8, 70, -2);
    expect(pinned).toEqual([8, 70, -2, true]);
    expect(await h.confirmPaste()).toBe('ok');
    expect(actions.confirm).toHaveBeenCalledTimes(1);
  });

  test('the page wires the hook only when given one: the overlay\'s pool counted, the landing recorded, the page\'s parts attached', () => {
    // The page's post-reveal wiring cannot be mounted in the unit project, so its source is pinned.
    const src = readFileSync(new URL('../../src/ui/world/worldPage.ts', import.meta.url), 'utf8');
    // The page itself never reads the window's hook: without the flag there is none, and with it main.ts hands it over.
    expect(src.slice(src.indexOf('export function mountWorldPage('))).not.toMatch(/__wiTest/);
    expect(src).toMatch(/pool: opts\.wiTest\?\.countTiles\(workers\) \?\? workers,/);
    expect(src).toMatch(/opts\.wiTest\?\.landed\(landing\);/);
    expect(src).toMatch(/opts\.wiTest\?\.attach\(\{/);
    expect(src).toMatch(/opts\.wiTest\?\.sound\(\(\) => sound\.counts\(\)\);/);
    const main = readFileSync(new URL('../../src/main.ts', import.meta.url), 'utf8');
    expect(main).toMatch(/query\.get\('wiTest'\) === '1'/);
    expect(main).toMatch(/installWiTest\(window\)/);
  });
});

describe('the world\'s notices over the map (SP4c spec §2.1, D27)', () => {
  let dom: ReturnType<typeof installDom>;
  beforeEach(() => { dom = installDom(); });
  afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

  /** The world's notices in `.world-notices`, and a tool's notice row (`createNotices`, as the map tool's). */
  function setup() {
    const notices = createWorldNotices(dom.body as unknown as HTMLElement, createReloader(vi.fn(), vi.fn()));
    const toolRow = dom.document.createElement('div');
    dom.body.append(toolRow);
    const tool = createNotices(toolRow as unknown as HTMLElement);
    const world = () => dom.el('world-notices').children.map((d) => d.textContent);
    const row = () => toolRow.children.map((d) => d.textContent);
    return { notices, tool, world, row };
  }
  /** The page's three transient notices: StoreFull, the URL oversize, "Could not teleport" (as the page's `onFail`). */
  const showAll = (notices: ReturnType<typeof createWorldNotices>, apply: () => void): void => {
    notices.storeFull(6, apply);
    oversizeNotice(notices)(true);
    notices.show('Could not teleport', { kind: 'warn', timeoutMs: 4000 });
  };

  test('while routed, storeFull, the URL-oversize notice and `Could not teleport` show in the tool\'s row and not in `.world-notices`; unrouted, the reverse', () => {
    vi.useFakeTimers();
    const s = setup();
    const apply = vi.fn();
    s.notices.route(s.tool);
    showAll(s.notices, apply);
    expect(s.world()).toEqual([]);
    expect(s.row()).toHaveLength(3);
    expect(s.row()[0]).toContain('The world store is full: new terrain is paused.');
    expect(s.row()[1]).toContain(URL_OVERSIZE_NOTICE);
    expect(s.row()[2]).toContain('Could not teleport');
    // StoreFull's "Lower to RD 6" works from the tool's row.
    const lower = dom.body.querySelectorAll('button').find((b: FakeElement) => b.textContent === 'Lower to RD 6');
    lower!.click();
    expect(apply).toHaveBeenCalledTimes(1);
    // "Could not teleport" goes after 4 s; the oversize notice is hidden when the hash fits again.
    vi.advanceTimersByTime(4000);
    oversizeNotice(s.notices)(false);
    expect(s.row()).toEqual([]);

    s.notices.route(null);
    showAll(s.notices, apply);
    expect(s.row()).toEqual([]);
    expect(s.world()).toHaveLength(3);
    expect(s.world()[0]).toContain('The world store is full: new terrain is paused.');
    expect(s.world()[1]).toContain(URL_OVERSIZE_NOTICE);
    expect(s.world()[2]).toContain('Could not teleport');
  });

  test('a notice shown before the route is still hidden by its condition\'s end while routed (and the reverse)', () => {
    const s = setup();
    oversizeNotice(s.notices)(true);
    s.notices.route(s.tool);
    oversizeNotice(s.notices)(false);
    expect(s.world()).toEqual([]);
    oversizeNotice(s.notices)(true);
    s.notices.route(null);
    oversizeNotice(s.notices)(false);
    expect(s.row()).toEqual([]);
  });

  test('a notice that stays (StoreFull, the URL oversize) moves with every route change, both ways, shown once (final review WLD-2)', () => {
    vi.useFakeTimers();
    const s = setup();
    const apply = vi.fn();
    // Mode A covers the 3D: StoreFull and the oversize notice go to the tool's row, "Could not teleport" too (4 s).
    s.notices.route(s.tool);
    showAll(s.notices, apply);
    expect(s.row()).toHaveLength(3);
    // The map closes: the two that stay come back to `.world-notices` (StoreFull with its own ids and its Lower button)
    // and leave the hidden row; the timed one comes too, for the time it has left (SP5b spec D11).
    s.notices.route(null);
    expect(s.world()).toHaveLength(3);
    expect(s.world()[0]).toContain('The world store is full: new terrain is paused.');
    expect(s.world()[1]).toContain(URL_OVERSIZE_NOTICE);
    expect(s.world()[2]).toContain('Could not teleport');
    expect(s.row()).toEqual([]);
    vi.advanceTimersByTime(4000);
    expect(s.world()).toHaveLength(2);
    expect(s.row()).toEqual([]);
    // M again: both go to the row, none stays under the opaque overlay.
    s.notices.route(s.tool);
    expect(s.world()).toEqual([]);
    expect(s.row()).toHaveLength(2);
    s.notices.route(null);
    expect(s.row()).toEqual([]);
    expect(s.world()).toHaveLength(2);
    dom.el('world-store-full-lower').click();
    expect(apply).toHaveBeenCalledTimes(1);
    // The condition's end takes the oversize notice down wherever it is; a dismissed StoreFull does not come back.
    oversizeNotice(s.notices)(false);
    s.notices.route(s.tool);
    s.notices.route(null);
    expect(s.world()).toEqual([]);
    expect(s.row()).toEqual([]);
  });

  test('a timed notice moves with every route change, for the time it has left: D11\'s backup notice through the Watch-live close (SP5b spec D11)', () => {
    vi.useFakeTimers();
    const s = setup();
    const text = "Backup saved as 'My world (before the change)'";
    // The copy commits while the full-screen map covers the 3D: the notice goes to the tool's row.
    s.notices.route(s.tool);
    s.notices.show(text, { kind: 'info', timeoutMs: BACKUP_NOTICE_MS });
    expect(s.row()).toEqual([`${text}×`]);
    expect(s.world()).toEqual([]);
    // Watch live closes the map about 250 ms later: the notice leaves the hidden row and shows in `.world-notices`.
    vi.advanceTimersByTime(250);
    s.notices.route(null);
    expect(s.row()).toEqual([]);
    expect(s.world()).toHaveLength(1);
    expect(s.world()[0]).toContain(text);
    // M again before it ends: back in the tool's row, once; the map closes again: back in the world.
    vi.advanceTimersByTime(1000);
    s.notices.route(s.tool);
    expect(s.world()).toEqual([]);
    expect(s.row()).toEqual([`${text}×`]);
    s.notices.route(null);
    expect(s.row()).toEqual([]);
    expect(s.world()).toHaveLength(1);
    // It ends 6 s after it was first shown, wherever it is then, and does not come back.
    vi.advanceTimersByTime(BACKUP_NOTICE_MS - 1250 - 1);
    expect(s.world()).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(s.world()).toEqual([]);
    expect(s.row()).toEqual([]);
    s.notices.route(s.tool);
    s.notices.route(null);
    expect(s.world()).toEqual([]);
    expect(s.row()).toEqual([]);
  });

  test('a timed notice dismissed in the tool\'s row or in `.world-notices`, or hidden, does not come back on a route change', () => {
    vi.useFakeTimers();
    const s = setup();
    s.notices.route(s.tool);
    s.notices.show('Could not teleport', { kind: 'warn', timeoutMs: 4000 });
    dom.body.querySelectorAll('button').find((b: FakeElement) => b.textContent === '×')!.click();
    expect(s.row()).toEqual([]);
    s.notices.route(null);
    expect(s.world()).toEqual([]);
    s.notices.show('Could not teleport', { kind: 'warn', timeoutMs: 4000 });
    expect(s.world()).toHaveLength(1);
    dom.body.querySelectorAll('button').find((b: FakeElement) => b.textContent === 'Dismiss')!.click();
    expect(s.world()).toEqual([]);
    s.notices.route(s.tool);
    expect(s.row()).toEqual([]);
    // `hide` ends it too, wherever it is.
    s.notices.show('Could not teleport', { kind: 'warn', timeoutMs: 4000 });
    s.notices.hide('Could not teleport');
    s.notices.route(null);
    expect(s.world()).toEqual([]);
    expect(s.row()).toEqual([]);
  });

  test('a notice shown in `.world-notices` before M moves to the tool\'s row; dismissed there, it does not come back', () => {
    const s = setup();
    s.notices.storeFull(6, vi.fn());
    oversizeNotice(s.notices)(true);
    s.notices.route(s.tool);
    expect(s.world()).toEqual([]);
    expect(s.row()).toHaveLength(2);
    // The user dismisses both in the tool's row (its ×).
    for (const b of dom.body.querySelectorAll('button').filter((x: FakeElement) => x.textContent === '×')) b.click();
    expect(s.row()).toEqual([]);
    s.notices.route(null);
    expect(s.world()).toEqual([]);
  });

  test('the failure panel and the context-loss notice never route', () => {
    const s = setup();
    s.notices.route(s.tool);
    s.notices.failed('Streaming stopped: x', 'details', '/?at=0,0');
    s.notices.contextLost('/?at=0,0');
    expect(s.row()).toEqual([]);
    expect(dom.el('world-failed').textContent).toContain('The world stopped.');
    expect(dom.el('world-context-lost').textContent).toContain('The graphics context was lost');
  });

  test('the page wires them: "Could not teleport" as a 4 s warning, the overlay gets the notices, `onApplied` calls the undo notice', () => {
    // The page's post-reveal wiring cannot be mounted in the unit project, so its source is pinned.
    const src = readFileSync(new URL('../../src/ui/world/worldPage.ts', import.meta.url), 'utf8');
    expect(src).toMatch(/onFail: \(\) => notices\.show\(TELEPORT_FAILED_NOTICE, \{ kind: 'warn', timeoutMs: TELEPORT_FAILED_MS \}\)/);
    // "Could not teleport" for 4 s, shared with "+ Add at the pin"'s failed landing (SP5b spec §3.7).
    expect([TELEPORT_FAILED_NOTICE, TELEPORT_FAILED_MS]).toEqual(['Could not teleport', 4000]);
    // The streaming route's overlay (the bench's L14 creates one of its own with no notices, SP6a spec §10.6).
    const start = src.indexOf('const mapOverlay = createMapOverlay({');
    expect(start).toBeGreaterThan(0);
    expect(src.slice(start, src.indexOf('\n    });', start))).toMatch(/^\s*notices,$/m);
    expect(src).toMatch(/undoNotice\.applied\(from\)/);
    expect(src).toMatch(/stale: c\.stale,/);
    expect(src).toMatch(/needed: c\.MESH\.needed,/);
  });
});

describe('mapKey: M with the help open (SP4c spec §1.6, §2.4; final review WLD-1)', () => {
  /** The help and the overlay as fakes that log their calls in order. */
  function setup(helpOpen: boolean, shown: boolean) {
    const log: string[] = [];
    const help = { isOpen: helpOpen, close: () => { help.isOpen = false; log.push('help.close'); } };
    const map = { shown, toggle: () => { map.shown = !map.shown; log.push(`map.toggle (help open: ${help.isOpen})`); } };
    return { help, map, log };
  }

  test('opening the map closes the help first, as the help\'s "Map (M)" does, so the overlay never covers an open help', () => {
    const s = setup(true, false);
    mapKey(s.help, s.map);
    expect(s.log).toEqual(['help.close', 'map.toggle (help open: false)']);
    expect(s.map.shown).toBe(true);
  });

  test('closing the map leaves the help as it is (mode B shows it on the 3D half); with the help closed M only toggles', () => {
    const b = setup(true, true);
    mapKey(b.help, b.map);
    expect(b.log).toEqual(['map.toggle (help open: true)']);
    const plain = setup(false, false);
    mapKey(plain.help, plain.map);
    expect(plain.log).toEqual(['map.toggle (help open: false)']);
  });

  test('before the overlay exists M does nothing, the help included', () => {
    const s = setup(true, false);
    mapKey(s.help, null);
    expect(s.log).toEqual([]);
    expect(s.help.isOpen).toBe(true);
  });

  test('the page\'s M goes through it', () => {
    const src = readFileSync(new URL('../../src/ui/world/worldPage.ts', import.meta.url), 'utf8');
    // Through the palette's close first since SP5a (spec §4.4); the help and the Settings screen as one panel (SP5b
    // spec §1.4), so the map opens over neither.
    expect(src).toMatch(/get isOpen\(\): boolean \{\s+return help\.isOpen \|\| settingsPanel\.isOpen;\s+\},\s+close\(\): void \{\s+help\.close\(\);\s+settingsPanel\.close\(\);/);
    expect(src).toMatch(/case 'map': paletteFirst\(palette, \(\) => mapKey\(panels, mapRef\)\); break;/);
  });
});

describe('paletteFirst: M and H with the palette open (SP5a spec §4.4, D10)', () => {
  /** The palette, the help and the map overlay as fakes that log their calls in order. */
  function setup(paletteOpen: boolean) {
    const log: string[] = [];
    const palette = { isOpen: paletteOpen, close: () => { palette.isOpen = false; log.push('palette.close'); } };
    const help = { isOpen: false, close: () => { help.isOpen = false; log.push('help.close'); } };
    const map = { shown: false, toggle: () => { map.shown = !map.shown; log.push(`map.toggle (palette open: ${palette.isOpen})`); } };
    return { palette, help, map, log };
  }

  test('M with the palette open closes it, then toggles the map', () => {
    const s = setup(true);
    paletteFirst(s.palette, () => mapKey(s.help, s.map));
    expect(s.log).toEqual(['palette.close', 'map.toggle (palette open: false)']);
    expect(s.map.shown).toBe(true);
    // With the palette closed M only toggles.
    const plain = setup(false);
    paletteFirst(plain.palette, () => mapKey(plain.help, plain.map));
    expect(plain.log).toEqual(['map.toggle (palette open: false)']);
  });

  test('H with the palette open closes it, then opens the help', () => {
    const s = setup(true);
    paletteFirst(s.palette, () => {
      s.help.isOpen = true;
      s.log.push(`help.open (palette open: ${s.palette.isOpen})`);
    });
    expect(s.log).toEqual(['palette.close', 'help.open (palette open: false)']);
    expect(s.help.isOpen).toBe(true);
  });

  test('the page\'s M and H go through it, E closes the help before opening the palette, and the frame step\'s `paused` includes `palette.isOpen`', () => {
    // The page's post-reveal wiring cannot be mounted in the unit project, so its source is pinned.
    const src = readFileSync(new URL('../../src/ui/world/worldPage.ts', import.meta.url), 'utf8');
    expect(src).toMatch(/case 'map': paletteFirst\(palette, \(\) => mapKey\(panels, mapRef\)\); break;/);
    expect(src).toMatch(/case 'help':\s+paletteFirst\(palette, \(\) => \{/);
    expect(src).toMatch(/case 'palette':\s+if \(!palette\.isOpen\) \{\s+if \(help\.isOpen\) help\.close\(\);\s+settingsPanel\.close\(\);\s+palette\.open\(\);/);
    expect(src).toMatch(/paused: \(\) => help\.isOpen \|\| palette\.isOpen \|\| placeDialog\.isOpen \|\| settingsPanel\.isOpen \|\| mapOverlay\.owner === 'map',/);
  });
});

describe('B saves a place in a saved world (SP5b spec §3.7, D12; rulings P33, R9)', () => {
  let dom: ReturnType<typeof installDom>;
  beforeEach(() => { dom = installDom(); });
  afterEach(() => { vi.unstubAllGlobals(); });

  const camera = { x: 312.7, y: 88.2, z: -1540.1, yaw: 35, pitch: -12 };
  /** `n` places at (i, 70, 0). */
  const placesOf = (n: number): Place[] => Array.from({ length: n }, (_, i) => ({ id: `q${i}`, name: `Q${i}`, colour: 0, x: i, y: 70, z: 0, yaw: 0, pitch: 0 }));

  /**
   * B as the page wires it: the palette, the help and the Settings screen as fakes, the real dialog, the places model
   * and the notices' log.
   */
  function setup(o: { paletteOpen?: boolean; helpOpen?: boolean; settingsOpen?: boolean; initial?: Place[]; saved?: boolean } = {}) {
    const log: string[] = [];
    const palette = { isOpen: o.paletteOpen ?? false, close: () => { palette.isOpen = false; log.push('palette.close'); } };
    const help = { isOpen: o.helpOpen ?? false };
    const settings = { isOpen: o.settingsOpen ?? false };
    const requestLock = vi.fn();
    const dialog = mountPlaceDialog(dom.body as unknown as HTMLElement, { requestLock, onClose: () => {} });
    let n = 0;
    const places = createPlaces(o.initial ?? [], () => `p${++n}`);
    const shown: Array<[string, number]> = [];
    const press = (): void => savePlaceKey({
      palette, help, settings, dialog, places: o.saved === false ? null : places, camera, notices: { show: (text, ms) => { shown.push([text, ms]); } },
    });
    return { log, palette, help, settings, dialog, places, shown, press, requestLock };
  }
  const enter = (): void => { dom.document.dispatchEvent(Object.assign(new Event('keydown', { cancelable: true }), { code: 'Enter', key: 'Enter', repeat: false })); };

  test('B with the palette open closes it and opens the dialog; with the help open B does nothing; with nothing open it opens the dialog and pauses the world', () => {
    // The palette open: it closes first (without requesting the lock), then the dialog opens.
    const s = setup({ paletteOpen: true });
    s.press();
    expect(s.log).toEqual(['palette.close']);
    expect(s.palette.isOpen).toBe(false);
    expect(s.dialog.isOpen).toBe(true);
    s.dialog.dispose();
    // The help open: nothing, the help stays.
    const h = setup({ helpOpen: true });
    h.press();
    expect(h.dialog.isOpen).toBe(false);
    expect(h.help.isOpen).toBe(true);
    expect(h.shown).toEqual([]);
    h.dialog.dispose();
    // Nothing open: the dialog, the mouse released, with the camera's position rounded down as the proposal.
    const p = setup();
    const canvas = dom.document.createElement('canvas');
    dom.document.setPointerLock(canvas);
    p.press();
    expect(p.dialog.isOpen).toBe(true);
    expect(dom.document.pointerLockElement).toBe(null);
    expect(dom.el('place-name').value).toBe('Place 1 (312, 88, -1541)');
    // The frame step's `paused` includes the dialog (pinned below): the world pauses behind it.
    const src = readFileSync(new URL('../../src/ui/world/worldPage.ts', import.meta.url), 'utf8');
    expect(src).toMatch(/paused: \(\) => help\.isOpen \|\| palette\.isOpen \|\| placeDialog\.isOpen \|\| settingsPanel\.isOpen \|\| mapOverlay\.owner === 'map',/);
    // B again while it is open does nothing (the proposal stays as typed).
    dom.el('place-name').value = 'Lookout';
    p.press();
    expect(dom.el('place-name').value).toBe('Lookout');
    // Enter keeps the camera's exact position and look, red, and shows "Place saved" for 1.5 s.
    enter();
    expect(p.dialog.isOpen).toBe(false);
    expect(p.places.list).toEqual([{ id: 'p1', name: 'Lookout', colour: 0, x: 312.7, y: 88.2, z: -1540.1, yaw: 35, pitch: -12 }]);
    expect(p.shown).toEqual([[PLACE_SAVED_NOTICE, 1500]]);
    expect(PLACE_SAVED_NOTICE).toBe('Place saved');
    expect(p.requestLock).toHaveBeenCalledTimes(1);
    p.dialog.dispose();
    // An unsaved world keeps SP5a's world (D29): B does nothing.
    const u = setup({ saved: false });
    u.press();
    expect(u.dialog.isOpen).toBe(false);
    expect(u.shown).toEqual([]);
    u.dialog.dispose();
  });

  test('with the Settings open, B does nothing (ruling P33)', () => {
    const s = setup({ settingsOpen: true });
    s.press();
    expect(s.dialog.isOpen).toBe(false);
    expect(s.settings.isOpen).toBe(true);
    expect(s.shown).toEqual([]);
    expect(s.places.list).toEqual([]);
    s.dialog.dispose();
    // The page passes its Settings screen to B's guard.
    const src = readFileSync(new URL('../../src/ui/world/worldPage.ts', import.meta.url), 'utf8');
    expect(src).toMatch(/savePlaceKey\(\{\s+palette, help, settings: settingsPanel, dialog: placeDialog, places, camera: fly,/);
  });

  test('B with 256 places shows `A world holds at most 256 places` and no dialog', () => {
    const s = setup({ initial: placesOf(256) });
    s.press();
    expect(s.dialog.isOpen).toBe(false);
    expect(s.shown).toEqual([['A world holds at most 256 places', 4000]]);
    expect(s.shown[0]![0]).toBe(PLACES_FULL_NOTICE);
    expect(s.places.list).toHaveLength(256);
    s.dialog.dispose();
    // 255: the dialog opens, and the 256th is kept.
    const t = setup({ initial: placesOf(255) });
    t.press();
    expect(t.dialog.isOpen).toBe(true);
    enter();
    expect(t.places.list).toHaveLength(256);
    expect(t.places.list[255]!.name).toBe('Place 256 (312, 88, -1541)');
    t.dialog.dispose();
  });

  test('a place added is in the next post\'s state', async () => {
    const posted: StateRecord[] = [];
    let n = 0;
    const places = createPlaces(placesOf(1), () => `p${++n}`);
    const hotbarRecord = STATE_BOUNDS.normalizeHotbar(null);
    const autosave = createPageAutosave({
      worldId: 'w1', fly: { x: 1, y: 80, z: 2, yaw: 0, pitch: 0, mode: 'fly', speed: SPEED_DEFAULT }, frame: { t: 0.25 }, speedIndex: () => 0,
      storedTime: null, hotbar: () => hotbarRecord,
      blockHistory: { snapshot: () => ({ done: [], undone: [] }), version: 0 },
      places: () => places.list,
      sim: {
        flush(state) {
          posted.push(state);
          return Promise.resolve({ type: 'flushed', id: posted.length, ok: true, flushSeq: posted.length, columns: 0, bytes: 0, syncMs: 0, commitMs: 0 });
        },
      },
      settled: () => Promise.resolve(), editsSince: () => 0, now: () => 1_700_000_000_000,
      clock: {
        now: () => 0,
        setInterval: () => 0,
        clearInterval: () => {},
        setTimeout: (f, ms) => setTimeout(f, ms) as unknown as number,
        clearTimeout: (id) => clearTimeout(id),
      },
      events: { on: () => () => {}, hidden: () => false }, onResult() {},
    });
    // The page's wiring: every change of the places marks the autosave changed.
    const off = places.subscribe(() => autosave.markChanged());
    await autosave.flushNow();
    expect(posted.at(-1)!.places).toEqual(placesOf(1));
    // Nothing changed: the tick posts nothing.
    await autosave.tick();
    expect(posted).toHaveLength(1);
    const added = places.add({ name: 'Camp', colour: 3, x: 10.5, y: 72, z: -4.25, yaw: 90, pitch: 5 });
    await autosave.tick();
    expect(posted).toHaveLength(2);
    expect(posted[1]!.places).toEqual([...placesOf(1), added]);
    // An edit and a removal are posted the same way.
    places.edit('q0', 'Home', 1);
    await autosave.tick();
    expect(posted[2]!.places.map((p) => [p.name, p.colour])).toEqual([['Home', 1], ['Camp', 3]]);
    places.remove('q0');
    await autosave.tick();
    expect(posted[3]!.places).toEqual([added]);
    off();
    autosave.dispose();
    // The page wires it so: the model from the opened state, its changes marking the autosave.
    const src = readFileSync(new URL('../../src/ui/world/worldPage.ts', import.meta.url), 'utf8');
    expect(src).toMatch(/const places = saved !== null \? createPlaces\(saved\.state\.places, \(\) => crypto\.randomUUID\(\)\) : null;/);
    expect(src).toMatch(/places: \(\) => worldPlaces\.list,/);
    expect(src).toMatch(/teardown\.push\(worldPlaces\.subscribe\(\(\) => a\.markChanged\(\)\)\);/);
    expect(src).toMatch(/case 'savePlace':\s+savePlaceKey\(\{/);
  });
});

describe('G and the Settings screen in the world (SP5b spec §1.4, D9; ruling P33)', () => {
  let dom: ReturnType<typeof installDom>;
  beforeEach(() => { dom = installDom(); });
  afterEach(() => { vi.unstubAllGlobals(); });

  const SRC = (): string => readFileSync(new URL('../../src/ui/world/worldPage.ts', import.meta.url), 'utf8');
  const keydown = (code: string, key: string) => Object.assign(new Event('keydown', { cancelable: true }), { code, key, repeat: false });

  test('G opens the panel and pauses the world; a slider focused in it gets the arrow keys (the world handles none)', () => {
    const log: string[] = [];
    const panel = mountSettingsPanel(dom.body as unknown as HTMLElement, {
      settings: SETTINGS_DEFAULTS, onSettings: () => {}, rdMax: 16, defaultRd: 12, onClose: () => { log.push('panel.close'); },
    });
    // G with the palette and the help open: the palette closes first, then the help, then the screen opens, the mouse
    // released.
    const palette = { isOpen: true, close: () => { palette.isOpen = false; log.push('palette.close'); } };
    const help = { isOpen: true, close: () => { help.isOpen = false; log.push('help.close'); } };
    const dialog = { isOpen: false };
    const canvas = dom.document.createElement('canvas');
    dom.document.setPointerLock(canvas);
    const g = (): void => settingsKey({ palette, help, dialog, panel, releasePointer: () => dom.document.exitPointerLock() });
    g();
    expect(log).toEqual(['palette.close', 'help.close']);
    expect(panel.isOpen).toBe(true);
    expect(dom.el('settings-panel').hidden).toBe(false);
    expect(dom.document.pointerLockElement).toBe(null);
    // The frame step's `paused` includes the screen: the world pauses behind it.
    expect(SRC()).toMatch(/paused: \(\) => help\.isOpen \|\| palette\.isOpen \|\| placeDialog\.isOpen \|\| settingsPanel\.isOpen \|\| mapOverlay\.owner === 'map',/);
    // The world's input as the page attaches it: a slider focused in the screen keeps every key; the world handles none
    // (no action, nothing held, nothing default-prevented, so the browser moves the slider and presses the button).
    const actions: string[] = [];
    const input = attachInput(canvas as unknown as HTMLElement, {
      onAction: (a) => actions.push(a),
      onLook: () => {},
      isTextFocus: () => worldIgnoresKeys(dom.document.activeElement, [{ panel, root: dom.el('settings-panel') }]),
      active: () => true,
      doc: dom.document as unknown as Pick<Document, 'addEventListener' | 'removeEventListener' | 'pointerLockElement'>,
      win: new EventTarget() as unknown as Pick<Window, 'addEventListener' | 'removeEventListener'>,
    });
    dom.el('setting-fov').focus();
    for (const [code, key] of [['ArrowLeft', 'ArrowLeft'], ['ArrowRight', 'ArrowRight'], ['ArrowUp', 'ArrowUp'], ['ArrowDown', 'ArrowDown'], ['Space', ' '], ['KeyW', 'w'], ['KeyG', 'g'], ['KeyH', 'h'], ['KeyE', 'e']] as const) {
      const e = keydown(code, key);
      dom.document.dispatchEvent(e);
      expect(e.defaultPrevented, code).toBe(false);
    }
    expect(actions).toEqual([]);
    expect(input.held.size).toBe(0);
    expect(panel.isOpen).toBe(true);
    // A focused select and a focused button (Space presses it) too.
    for (const id of ['setting-rd', 'settings-close']) {
      dom.el(id).focus();
      const space = keydown('Space', ' ');
      dom.document.dispatchEvent(space);
      expect(space.defaultPrevented, id).toBe(false);
    }
    expect(actions).toEqual([]);
    // With the focus back on the page, G reaches the world again and closes the screen.
    dom.el('settings-close').blur();
    const gKey = keydown('KeyG', 'g');
    dom.document.dispatchEvent(gKey);
    expect(gKey.defaultPrevented).toBe(true);
    expect(actions).toEqual(['settings']);
    g();
    expect(panel.isOpen).toBe(false);
    expect(log).toEqual(['palette.close', 'help.close', 'panel.close']);
    // Closed, a focused slider is no longer the screen's: H and F1 work there as before (final review C-I2).
    dom.el('setting-fov').focus();
    const h = keydown('KeyH', 'h');
    dom.document.dispatchEvent(h);
    expect(h.defaultPrevented).toBe(true);
    expect(actions).toEqual(['settings', 'help']);
    input.dispose();
    panel.dispose();
  });

  test('a control left focused in a closed panel, hidden, is no open panel\'s: after the Settings screen or the palette closes, H opens and closes the help and G reaches the world (review I1)', () => {
    // The page's panels and its H, G and E, as `worldPage.ts` wires them.
    const panel = mountSettingsPanel(dom.body as unknown as HTMLElement, {
      settings: SETTINGS_DEFAULTS, onSettings: () => {}, rdMax: 16, defaultRd: 12, onClose: () => {},
    });
    const help = mountHelp(dom.body as unknown as HTMLElement, {
      map: DEFAULT_KEYMAP, report: REPORT, evaluation: evaluateWorldCapabilities(REPORT, LAYER_COUNT), rdMax: 16,
      openMap: () => {}, openSettings: () => panel.open(), worldsMenu: () => {}, onFullscreen: () => {}, onClose: () => {},
    });
    const palette = mountPalette(dom.body as unknown as HTMLElement, { hotbar: createHotbar(null), requestLock: () => {}, onClose: () => {} });
    const actions: string[] = [];
    const canvas = dom.document.createElement('canvas');
    const input = attachInput(canvas as unknown as HTMLElement, {
      onAction: (a) => {
        actions.push(a);
        if (a === 'help') {
          paletteFirst(palette, () => {
            if (help.isOpen) help.close();
            else {
              panel.close();
              help.open();
            }
          });
        } else if (a === 'settings') {
          settingsKey({ palette, help, dialog: { isOpen: false }, panel, releasePointer: () => {} });
        } else if (a === 'palette' && !palette.isOpen) {
          if (help.isOpen) help.close();
          panel.close();
          palette.open();
        }
      },
      onLook: () => {},
      isTextFocus: () => worldIgnoresKeys(dom.document.activeElement, [
        { panel: help, root: dom.el('world-help') },
        { panel, root: dom.el('settings-panel') },
        { panel: palette, root: dom.el('world-palette') },
      ]),
      active: () => true,
      doc: dom.document as unknown as Pick<Document, 'addEventListener' | 'removeEventListener' | 'pointerLockElement'>,
      win: new EventTarget() as unknown as Pick<Window, 'addEventListener' | 'removeEventListener'>,
    });
    const press = (code: string, key: string): void => {
      dom.document.dispatchEvent(keydown(code, key));
    };
    // G, the FOV slider focused, Esc: the screen closes and the slider keeps the focus, hidden.
    press('KeyG', 'g');
    expect(panel.isOpen).toBe(true);
    dom.el('setting-fov').focus();
    press('Escape', 'Escape');
    expect(panel.isOpen).toBe(false);
    expect(dom.document.activeElement).toBe(dom.el('setting-fov'));
    // H opens the help, and H closes it again: the hidden slider is not the help's.
    press('KeyH', 'h');
    expect(help.isOpen).toBe(true);
    press('KeyH', 'h');
    expect(help.isOpen).toBe(false);
    // E, a swatch clicked (a button takes the focus), E: the palette closes from the keyboard, the swatch focused.
    press('KeyE', 'e');
    expect(palette.isOpen).toBe(true);
    dom.el('palette-slot-bricks').focus();
    dom.el('palette-slot-bricks').click();
    press('KeyE', 'e');
    expect(palette.isOpen).toBe(false);
    expect(dom.document.activeElement).toBe(dom.el('palette-slot-bricks'));
    // H opens the help; with it open, G reaches the world (the help closes, the screen opens), then H again.
    press('KeyH', 'h');
    expect(help.isOpen).toBe(true);
    press('KeyG', 'g');
    expect(help.isOpen).toBe(false);
    expect(panel.isOpen).toBe(true);
    press('Escape', 'Escape');
    press('KeyH', 'h');
    expect(help.isOpen).toBe(true);
    press('KeyH', 'h');
    expect(help.isOpen).toBe(false);
    expect(actions).toEqual(['settings', 'help', 'help', 'palette', 'help', 'settings', 'help', 'help']);
    input.dispose();
    help.close();
    palette.dispose();
    panel.dispose();
  });

  test('`worldIgnoresKeys`: a text-entry control always; a select, a slider, a checkbox or a button only inside a panel open now', () => {
    type T = { tagName: string; type?: string; isContentEditable?: boolean };
    const rootOf = (...inside: T[]) => ({ contains: (o: T | null) => o !== null && inside.includes(o) });
    for (const t of [{ tagName: 'INPUT', type: 'text' }, { tagName: 'TEXTAREA' }, { tagName: 'DIV', isContentEditable: true }] as T[]) {
      expect(worldIgnoresKeys(t, []), JSON.stringify(t)).toBe(true);
      expect(worldIgnoresKeys(t, [{ panel: { isOpen: false }, root: rootOf(t) }]), JSON.stringify(t)).toBe(true);
    }
    for (const t of [{ tagName: 'INPUT', type: 'range' }, { tagName: 'INPUT', type: 'checkbox' }, { tagName: 'SELECT' }, { tagName: 'BUTTON' }] as T[]) {
      // No panel, or the control in a closed panel (hidden, still focused) while another panel is open: the world's.
      expect(worldIgnoresKeys(t, []), JSON.stringify(t)).toBe(false);
      expect(worldIgnoresKeys(t, [{ panel: { isOpen: false }, root: rootOf(t) }]), JSON.stringify(t)).toBe(false);
      expect(worldIgnoresKeys(t, [
        { panel: { isOpen: false }, root: rootOf(t) },
        { panel: { isOpen: true }, root: rootOf() },
      ]), JSON.stringify(t)).toBe(false);
      // Inside a panel open now: its own keys.
      expect(worldIgnoresKeys(t, [
        { panel: { isOpen: true }, root: rootOf() },
        { panel: { isOpen: true }, root: rootOf(t) },
      ]), JSON.stringify(t)).toBe(true);
      expect(worldIgnoresKeys(t, [{ panel: { isOpen: true }, root: null }]), JSON.stringify(t)).toBe(false);
    }
    for (const t of [{ tagName: 'BODY' }, { tagName: 'CANVAS' }, null] as (T | null)[]) {
      expect(worldIgnoresKeys(t, [{ panel: { isOpen: true }, root: rootOf(...(t === null ? [] : [t])) }]), JSON.stringify(t)).toBe(false);
    }
    // The page's input: every panel counts (the help, the Settings screen, the palette, B's dialog), each by its
    // root in the host.
    expect(SRC()).toMatch(/isTextFocus: \(\) => worldIgnoresKeys\(document\.activeElement as HTMLElement \| null, keyPanels\),/);
    expect(SRC()).toMatch(/const keyPanels: readonly KeyPanel<HTMLElement>\[\] = \[\s+\{ panel: help, root: host\.querySelector\('#world-help'\) \},\s+\{ panel: settingsPanel, root: host\.querySelector\('#settings-panel'\) \},\s+\{ panel: palette, root: host\.querySelector\('#world-palette'\) \},\s+\{ panel: placeDialog, root: host\.querySelector\('#place-dialog'\) \},\s+\];/);
  });

  test('G with the screen open closes it; with B\'s dialog open G does nothing; the page\'s G, the help\'s "Settings (G)" and the RD control go to the screen', () => {
    const order: string[] = [];
    const panel = { isOpen: true, open: () => { panel.isOpen = true; order.push('open'); }, close: () => { panel.isOpen = false; order.push('close'); } };
    const palette = { isOpen: false, close: () => {} };
    const help = { isOpen: false, close: () => { order.push('help.close'); } };
    settingsKey({ palette, help, dialog: { isOpen: false }, panel, releasePointer: () => { order.push('release'); } });
    expect(order).toEqual(['close']);
    settingsKey({ palette, help, dialog: { isOpen: true }, panel, releasePointer: () => { order.push('release'); } });
    expect(order).toEqual(['close']);
    expect(panel.isOpen).toBe(false);
    const src = SRC();
    expect(src).toMatch(/case 'settings':\s+settingsKey\(\{ palette, help, dialog: placeDialog, panel: settingsPanel, releasePointer: \(\) => document\.exitPointerLock\(\) \}\);/);
    expect(src).toMatch(/openSettings: \(\) => settingsPanel\.open\(\),/);
    expect(src).toMatch(/panel: \{\s+setRd\(r\) \{\s+shownRd = r;\s+settingsPanel\.setRd\(r\);/);
    expect(src).toMatch(/const settingsPanel: SettingsPanel = mountSettingsPanel\(host, \{\s+settings: \{ \.\.\.settings, rd: shownRd \},\s+onSettings: applySettings,\s+rdMax,\s+defaultRd: defaultRenderDistance\(caps\),/);
    expect(src).toMatch(/teardown\.push\(\(\) => settingsPanel\.dispose\(\)\);/);
  });
});

describe('"+ Add at the pin" opens B\'s dialog on the pin\'s ground (SP5b spec §3.7, D13; ruling P34)', () => {
  let dom: ReturnType<typeof installDom>;
  beforeEach(() => { dom = installDom(); });
  afterEach(() => { vi.unstubAllGlobals(); });

  const camera = { yaw: 140.5, pitch: -22.25 };
  /** The page's `addAt` over the real dialog and places model, a scripted landing and the notices' log. */
  function setup(o: { landing: () => Promise<{ surface: number; water: number }>; initial?: Place[] }) {
    const requestLock = vi.fn();
    const dialog = mountPlaceDialog(dom.body as unknown as HTMLElement, { requestLock, onClose: () => {} });
    let n = 0;
    const places = createPlaces(o.initial ?? [], () => `p${++n}`);
    const asked: Array<[number, number]> = [];
    const shown: Array<[string, unknown]> = [];
    const palette = { isOpen: false, close() { this.isOpen = false; } };
    const help = { isOpen: false };
    const settings = { isOpen: false };
    const addAt = (x: number, z: number): Promise<boolean> => addPlaceAt({
      pool: { landing: (bx, bz) => { asked.push([bx, bz]); return o.landing(); } },
      palette, help, settings,
      dialog, places, camera, notices: { show: (text, opts) => { shown.push([text, opts]); } },
    }, x, z);
    return { dialog, places, asked, shown, addAt, palette, help, settings };
  }
  const enter = (): void => { dom.document.dispatchEvent(Object.assign(new Event('keydown', { cancelable: true }), { code: 'Enter', key: 'Enter', repeat: false })); };

  test('the dialog for the pin\'s column standing on its ground, looking where the camera looks; Save keeps it', async () => {
    const s = setup({ landing: () => Promise.resolve({ surface: 70, water: -Infinity }) });
    await expect(s.addAt(100.3, -20.7)).resolves.toBe(true);
    // The landing at the pin's block, as the teleport asks it; the feet on its ground, the eye EYE above.
    expect(s.asked).toEqual([[100, -21]]);
    expect(s.dialog.isOpen).toBe(true);
    expect(dom.el('place-name').value).toBe('Place 1 (100, 72, -21)');
    enter();
    expect(s.places.list).toEqual([{ id: 'p1', name: 'Place 1 (100, 72, -21)', colour: 0, x: 100.5, y: 71 + EYE, z: -20.5, yaw: 140.5, pitch: -22.25 }]);
    expect(s.shown).toEqual([[PLACE_SAVED_NOTICE, { timeoutMs: 1500 }]]);
    s.dialog.dispose();
    // Over the sea, standing on the water as a walking teleport arrives (feet max(surface, water) + 1).
    const sea = setup({ landing: () => Promise.resolve({ surface: 40, water: 62 }) });
    await sea.addAt(-7, 9);
    enter();
    expect(sea.places.list[0]!.y).toBe(63 + EYE);
    sea.dialog.dispose();
  });

  test('the page\'s addAt with a rejecting `pool.landing` opens no dialog and shows the teleport\'s failure notice', async () => {
    const s = setup({ landing: () => Promise.reject(new WorkerFailed('boom')) });
    await expect(s.addAt(5, 6)).resolves.toBe(false);
    expect(s.dialog.isOpen).toBe(false);
    expect(s.places.list).toEqual([]);
    expect(s.shown).toEqual([['Could not teleport', { kind: 'warn', timeoutMs: 4000 }]]);
    s.dialog.dispose();
    // A cancel is asked again as the teleport asks it; a fourth fails the same way.
    let calls = 0;
    const c = setup({ landing: () => { calls++; return Promise.reject(new JobCancelled()); } });
    await expect(c.addAt(5, 6)).resolves.toBe(false);
    expect(calls).toBe(4);
    expect(c.dialog.isOpen).toBe(false);
    expect(c.shown).toEqual([['Could not teleport', { kind: 'warn', timeoutMs: 4000 }]]);
    c.dialog.dispose();
  });

  test('with 256 places, `A world holds at most 256 places` and no landing or dialog; with the dialog already open, nothing', async () => {
    const full = setup({ landing: () => Promise.resolve({ surface: 70, water: -Infinity }), initial: Array.from({ length: 256 }, (_, i) => ({ id: `q${i}`, name: `Q${i}`, colour: 0, x: i, y: 70, z: 0, yaw: 0, pitch: 0 })) });
    await expect(full.addAt(1, 2)).resolves.toBe(false);
    expect([full.asked, full.dialog.isOpen]).toEqual([[], false]);
    expect(full.shown).toEqual([[PLACES_FULL_NOTICE, { timeoutMs: 4000 }]]);
    full.dialog.dispose();
    const open = setup({ landing: () => Promise.resolve({ surface: 70, water: -Infinity }) });
    open.dialog.open('B\'s own', () => {});
    await expect(open.addAt(1, 2)).resolves.toBe(false);
    expect(dom.el('place-name').value).toBe('B\'s own');
    open.dialog.dispose();
  });

  test('as B: the palette closes first; nothing over the help or the Settings screen, also when one opened during the landing (PAGE-5)', async () => {
    const s = setup({ landing: () => Promise.resolve({ surface: 70, water: -Infinity }) });
    s.settings.isOpen = true;
    await expect(s.addAt(1, 2)).resolves.toBe(false);
    s.settings.isOpen = false;
    s.help.isOpen = true;
    await expect(s.addAt(1, 2)).resolves.toBe(false);
    expect([s.asked, s.dialog.isOpen]).toEqual([[], false]);
    s.help.isOpen = false;
    // The Settings screen opened (G) while the landing was asked: no dialog over it.
    let land: ((l: { surface: number; water: number }) => void) | null = null;
    const slow = setup({ landing: () => new Promise((resolve) => { land = resolve; }) });
    const pending = slow.addAt(1, 2);
    await vi.waitFor(() => expect(land).not.toBeNull());
    slow.settings.isOpen = true;
    land!({ surface: 70, water: -Infinity });
    await expect(pending).resolves.toBe(false);
    expect(slow.dialog.isOpen).toBe(false);
    slow.dialog.dispose();
    // The palette open: closed first, then the dialog opens.
    s.palette.isOpen = true;
    await expect(s.addAt(1, 2)).resolves.toBe(true);
    expect([s.palette.isOpen, s.dialog.isOpen]).toEqual([false, true]);
    s.dialog.dispose();
  });

  test('the page hands the overlay its places: the model, the colours, the place teleport and `addAt`', () => {
    const src = readFileSync(new URL('../../src/ui/world/worldPage.ts', import.meta.url), 'utf8');
    const overlay = src.slice(src.indexOf('    const mapOverlay = createMapOverlay({'));
    expect(overlay.slice(0, overlay.indexOf('    });'))).toMatch(/places: places === null \? null : \{\s+places,\s+colours: PLACE_COLOURS,\s+toPlace,\s+addAt: \(x, z\) => addPlaceAt\(\{/);
    expect(src).toContain('setFeet: (x, feetY, z) => setFeet(walk, x, feetY, z),');
    // The ↗ and the Caves tab's Find both go this way, and the sound hears of it (SP8c1 spec §5.3).
    expect(src).toMatch(/const toPlace = \(p: Place\): void => \{\s+teleporter\.toPlace\(p\);\s+sound\?\.jumped\(\);\s+\};/);
    expect(src.split('teleporter.toPlace(')).toHaveLength(2);
  });
});

describe('createUndoNotice (SP4c spec §2.4, §4.3; D15, D26)', () => {
  /** A real session, the map's visibility and the notices' `show` as a spy. */
  function setup(shown = false) {
    const session = new WorldSession(() => [1, 2], { validateParams: validateParamTrees });
    let mapShown = shown;
    const show = vi.fn<(text: string, ms: number) => void>();
    const notice = createUndoNotice({ subscribe: (l: SessionListener) => session.subscribe(l), mapShown: () => mapShown, show });
    return { session, show, notice, setShown: (v: boolean) => { mapShown = v; } };
  }
  const edit = (session: WorldSession, v: number): void => {
    const r = session.set('climate.scaleMul', v);
    if (!r.ok) throw new Error(`the edit was refused: ${JSON.stringify(r.issues)}`);
  };

  test('an undo with the map hidden shows `Undo` from its Apply for 1,500 ms, a redo `Redo`; with the map shown, nothing; a typed edit\'s Apply shows nothing', () => {
    expect(UNDO_NOTICE_MS).toBe(1500);
    const s = setup();
    edit(s.session, 2);
    s.notice.applied('T');
    expect(s.show).not.toHaveBeenCalled();
    s.session.undo();
    // Nothing before its Apply.
    expect(s.show).not.toHaveBeenCalled();
    s.notice.applied('T');
    expect(s.show.mock.calls).toEqual([['Undo', 1500]]);
    s.session.redo();
    s.notice.applied('T');
    expect(s.show.mock.calls).toEqual([['Undo', 1500], ['Redo', 1500]]);
    // An undo that rebuilds nothing (from null) shows it too.
    s.session.undo();
    s.notice.applied(null);
    expect(s.show.mock.calls.at(-1)).toEqual(['Undo', 1500]);
    // A later Apply with no new change does not repeat it.
    s.notice.applied(null);
    expect(s.show).toHaveBeenCalledTimes(3);

    const shown = setup(true);
    edit(shown.session, 2);
    shown.notice.applied('T');
    shown.session.undo();
    shown.notice.applied('T');
    shown.session.redo();
    shown.notice.applied('T');
    expect(shown.show).not.toHaveBeenCalled();
  });
});

describe('onSimFailure (the sim\'s failure, SP5a spec §2.1)', () => {
  let dom: ReturnType<typeof installDom>;
  beforeEach(() => { dom = installDom(); });
  afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

  test('`onSimFailure` marks 15 dead, unpins all, shows the notice with no timeout, and a later `post` resolves `failed`', async () => {
    vi.useFakeTimers();
    const notices = createWorldNotices(dom.body as unknown as HTMLElement, createReloader(vi.fn(), vi.fn()));
    const store = { markDead: vi.fn<(t: number) => void>() };
    const coordinator = {
      editState: () => 0 as const,
      simPin: vi.fn(),
      simUnpin: vi.fn(),
      markEdited: vi.fn(),
      simUnpinAll: vi.fn(),
    };
    const sim = { failed: false, edits: vi.fn(() => new Promise<never>(() => {})) };
    const editPath = createEditPath({ sim, coordinator, latency: createEditLatency(), now: () => 0, notices: { show: vi.fn(), hide: vi.fn() } });
    onSimFailure({ store, coordinator, editPath, notices });
    expect(store.markDead.mock.calls).toEqual([[15]]);
    expect(coordinator.simUnpinAll).toHaveBeenCalledTimes(1);
    const text = () => dom.el('world-notices').children.map((d: FakeElement) => d.textContent).join('\n');
    expect(text()).toContain('Editing stopped: the edit worker failed; this session\'s edits are lost');
    // No timeout: still shown a minute later.
    vi.advanceTimersByTime(60_000);
    expect(text()).toContain('Editing stopped: the edit worker failed; this session\'s edits are lost');
    expect(await editPath.post([{ x: 3, y: 70, z: 4, op: 'set', value: 1 << 8, expect: 0 }])).toEqual({ ok: false, why: 'failed' });
    expect(sim.edits).not.toHaveBeenCalled();
    expect(coordinator.simPin).not.toHaveBeenCalled();
  });
});

describe('editPathNotices: the streaming route\'s edit path notices (SP5c spec §3.4, D23)', () => {
  let dom: ReturnType<typeof installDom>;
  beforeEach(() => { dom = installDom(); });
  afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

  test('through `editPathNotices` over a `createWorldNotices` (fake timers), a 32,768-edit batch whose reply comes at 1,500 ms: `Working on 32,768 blocks…` shown at 300 ms and still at 1,000 ms, gone at the reply', async () => {
    vi.useFakeTimers();
    const notices = createWorldNotices(dom.body as unknown as HTMLElement, createReloader(vi.fn(), vi.fn()));
    const text = () => dom.el('world-notices').children.map((d: FakeElement) => d.textContent).join('\n');
    let answer: ((m: EditedMsg) => void) | null = null;
    const sim = { failed: false, edits: vi.fn(() => new Promise<EditedMsg>((r) => { answer = r; })) };
    const coordinator = { editState: () => 0 as const, simPin: vi.fn(), simUnpin: vi.fn(), markEdited: vi.fn() };
    const editPath = createEditPath({ sim, coordinator, latency: createEditLatency(), now: () => Date.now(), notices: editPathNotices(notices) });
    const edits: Edit[] = Array.from({ length: 32768 }, (_, i) => ({ x: i & 15, y: 70, z: (i >> 4) & 15, op: 'set', value: STONE << 8, expect: 0 }));
    const p = editPath.post(edits);
    vi.advanceTimersByTime(300);
    expect(text()).toContain('Working on 32,768 blocks…');
    vi.advanceTimersByTime(700);
    expect(text()).toContain('Working on 32,768 blocks…');
    vi.advanceTimersByTime(500);
    answer!({
      type: 'edited', id: 1, prev: new Uint32Array(32768), next: new Uint32Array(32768), dirty: new Float64Array(0),
      entryAdded: new Float64Array(0), entryRemoved: new Float64Array(0), refused: null, relightMs: 0, editMs: 0, limboMax: 0, subBatchMaxMs: 0, pending: 0,
      gathered: new Int32Array(0), gatheredPrev: new Uint32Array(0), gatheredNext: new Uint32Array(0),
      takenFluid: 0, takenEighths: 0,
    });
    expect(await p).toMatchObject({ ok: true });
    expect(text()).not.toContain('Working on');
    expect(editPath.bulkPending()).toBe(false);
  });

  test('`editPathNotices`\' `show(text, 4000)` still takes its notice down at 4,000 ms', () => {
    vi.useFakeTimers();
    const notices = createWorldNotices(dom.body as unknown as HTMLElement, createReloader(vi.fn(), vi.fn()));
    const text = () => dom.el('world-notices').children.map((d: FakeElement) => d.textContent).join('\n');
    editPathNotices(notices).show('Could not edit: memory full', 4000);
    vi.advanceTimersByTime(3999);
    expect(text()).toContain('Could not edit: memory full');
    vi.advanceTimersByTime(1);
    expect(text()).not.toContain('Could not edit: memory full');
  });
});

describe('createAim: the DDA and the outline (SP5a spec §3.5, §6.2; Task 23 review I1)', () => {
  /** Stone at (0, 68, 0) under an eye at (0.5, 70.5, 0.5) looking straight down; the floating origin at (16, 0, −32). */
  function rig(o: { hud: boolean; locked?: boolean; stone?: boolean }) {
    const calls: string[] = [];
    const world = {
      origin: { x: 16, y: 0, z: -32 },
      setOutline: (...b: number[]) => { calls.push(`set ${b.join(',')}`); },
      hideOutline: () => { calls.push('hide'); },
    };
    const fly = { x: 0.5, y: 70.5, z: 0.5, yaw: 0, pitch: -90, mode: 'fly' as const };
    const read = {
      blockAt: (x: number, y: number, z: number) => (o.stone !== false && x === 0 && y === 68 && z === 0 ? STONE : AIR),
      fluidAt: () => 0,
    };
    const aim = createAim({ fly, world: world as never, locked: () => o.locked ?? true, hud: o.hud });
    return { aim, calls, read };
  }
  /** The stone's cell relative to the origin. */
  const BOX = [-16, 68, 32, -15, 69, 33];

  test('with the HUD, the lock and a hit: the outline set to the hit\'s cell relative to the floating origin', () => {
    const r = rig({ hud: true });
    r.aim.aim(r.read, false);
    expect([r.aim.hit.hit, r.aim.hit.x, r.aim.hit.y, r.aim.hit.z]).toEqual([true, 0, 68, 0]);
    expect(r.calls).toEqual([`set ${BOX.join(',')}`]);
    expect([...r.aim.box]).toEqual(BOX);
    // The smoke's `aim().outline` (spec §6.4).
    expect(r.aim.outlined).toBe(true);
  });

  test('paused, the pointer free, no target, or no HUD: the outline hidden', () => {
    const cases = [rig({ hud: true }), rig({ hud: true, locked: false }), rig({ hud: true, stone: false }), rig({ hud: false })];
    cases[0]!.aim.aim(cases[0]!.read, true);
    for (const r of cases.slice(1)) r.aim.aim(r.read, false);
    expect(cases.map((r) => r.calls)).toEqual([['hide'], ['hide'], ['hide'], ['hide']]);
    expect(cases.map((r) => r.aim.outlined)).toEqual([false, false, false, false]);
    expect(cases[2]!.aim.hit.hit).toBe(false);
  });

  test('without the HUD (the bench) a hit still runs the outline update: the box is computed but not drawn', () => {
    const r = rig({ hud: false });
    r.aim.aim(r.read, false);
    expect(r.aim.hit.hit).toBe(true);
    expect([...r.aim.box]).toEqual(BOX);
    expect(r.calls).toEqual(['hide']);
    expect(r.aim.outlined).toBe(false);
  });
});

describe('createClickQueue: the queued clicks run in the aim (SP5a spec §4.1, §4.2)', () => {
  /**
   * The rig of the aim above: stone at (0, 68, 0) under an eye looking straight down from 4.5 blocks up (the body's feet
   * 1.12 above the voxel a place targets); `setStone(false)` removes it, `setWater(true)` puts water at (0, 69, 0).
   */
  function rig() {
    let stone = true;
    let water = false;
    let editable = true;
    const posted: unknown[] = [];
    const world = { origin: { x: 0, y: 0, z: 0 }, setOutline: () => {}, hideOutline: () => {} };
    const fly = { x: 0.5, y: 72.5, z: 0.5, yaw: 0, pitch: -90, mode: 'fly' as const };
    const read = {
      blockAt: (x: number, y: number, z: number) => (stone && x === 0 && y === 68 && z === 0 ? STONE : AIR),
      fluidAt: (x: number, y: number, z: number) => (water && x === 0 && y === 69 && z === 0 ? WATER_SOURCE : 0),
    };
    const hotbar = createHotbar(null);
    const times: Array<number | undefined> = [];
    const slots: number[] = [];
    const clicks = createClickQueue({ post: (e, t, slot) => { posted.push(e); times.push(t); slots.push(slot); }, hotbar, fly, walk: createWalkState(), editable: () => editable });
    const aim = createAim({ fly, world: world as never, locked: () => true, hud: true, clicks });
    return {
      aim, clicks, read, posted, hotbar, times, slots,
      setStone: (on: boolean) => { stone = on; },
      setWater: (on: boolean) => { water = on; },
      setEditable: (on: boolean) => { editable = on; },
    };
  }
  const BREAK = { x: 0, y: 68, z: 0, op: 'set', looseFluid: true, value: AIR << 8, expect: STONE << 8 };
  const OAK_PLANKS = REGISTRY.stateOf(REGISTRY.typeId('oak_planks'));

  test('an LMB press posts one break of the voxel aimed at the next frame, `expect` read then; later frames post nothing', () => {
    const r = rig();
    r.clicks.push(0);
    expect(r.posted).toEqual([]);
    r.aim.aim(r.read, false);
    expect(r.posted).toEqual([BREAK]);
    r.aim.aim(r.read, false);
    expect(r.posted).toHaveLength(1);
  });

  test('each queued press posts with its own press time (the HUD\'s edit latency starts at the click, spec §4.6; final review UI-3)', () => {
    const r = rig();
    r.clicks.push(0, 1000.25);
    r.clicks.push(0);
    r.aim.aim(r.read, false);
    expect(r.posted).toEqual([BREAK, BREAK]);
    expect(r.times).toEqual([1000.25, undefined]);
    // The page stamps each queued press (a mousedown, a hold repeat) on the edit path's clock and passes it through.
    const src = readFileSync(new URL('../../src/ui/world/worldPage.ts', import.meta.url), 'utf8');
    expect(src).toContain('post: createBucketPost({');
    expect(src).toMatch(/^\s*queue: \(b\) => clicks\.push\(b, performance\.now\(\)\),$/m);
  });

  test('each press posts with the slot active when it was run (the bucket\'s, SP7e spec §7.7)', () => {
    const r = rig();
    r.hotbar.select(7);
    r.clicks.push(2);
    r.aim.aim(r.read, false);
    r.hotbar.select(3);
    r.clicks.push(2);
    r.aim.aim(r.read, false);
    expect(r.posted).toHaveLength(2);
    expect(r.slots).toEqual([7, 3]);
  });

  test('two presses in one frame post two breaks with the same `expect` (the sim refuses the second as changed)', () => {
    const r = rig();
    r.clicks.push(0);
    r.clicks.push(0);
    r.aim.aim(r.read, false);
    expect(r.posted).toEqual([BREAK, BREAK]);
  });

  test('a paused frame drops the queue unrun; a miss empties it', () => {
    const r = rig();
    r.clicks.push(0);
    r.clicks.push(2);
    r.aim.aim(r.read, true);
    r.aim.aim(r.read, false);
    expect(r.posted).toEqual([]);
    r.setStone(false);
    r.clicks.push(0);
    r.clicks.push(2);
    r.aim.aim(r.read, false);
    expect(r.aim.hit.hit).toBe(false);
    r.setStone(true);
    r.aim.aim(r.read, false);
    expect(r.posted).toEqual([]);
  });

  test('RMB places the hotbar\'s active slot across the hit face; a column that is not editable refuses it', () => {
    const r = rig();
    r.clicks.push(2);
    r.aim.aim(r.read, false);
    expect(r.posted).toEqual([{ x: 0, y: 69, z: 0, op: 'set', looseFluid: true, value: STONE << 8, expect: AIR << 8 }]);
    r.hotbar.select(3);
    r.setEditable(false);
    r.clicks.push(2);
    r.aim.aim(r.read, false);
    expect(r.posted).toHaveLength(1);
    r.setEditable(true);
    r.clicks.push(2);
    r.aim.aim(r.read, false);
    expect(r.posted[1]).toEqual({ x: 0, y: 69, z: 0, op: 'set', looseFluid: true, value: OAK_PLANKS << 8, expect: AIR << 8 });
  });

  test('RMB with a bucket: the water slot places 8/8 finite water (144, SP7c §6.4); the empty bucket takes the first fluid on the ray (`bucket: \'take\'`)', () => {
    const r = rig();
    r.hotbar.select(7);
    r.clicks.push(2);
    r.aim.aim(r.read, false);
    expect(r.posted).toEqual([{ x: 0, y: 69, z: 0, op: 'set', looseFluid: true, value: (AIR << 8) | WATER_SOURCE | FLUID_FINITE, expect: AIR << 8 }]);
    r.setWater(true);
    r.hotbar.assign({ tool: 'emptyBucket' });
    r.clicks.push(2);
    r.aim.aim(r.read, false);
    expect(r.posted[1]).toEqual({ x: 0, y: 69, z: 0, op: 'set', looseFluid: true, bucket: 'take', value: AIR << 8, expect: (AIR << 8) | WATER_SOURCE });
  });

  test('`edits` (the unmasked store): the clicks\' `expect` reads it, the empty bucket\'s ray the masked reader (SP7b spec §7 "Edits need no mask", §5.5; Task 20 review I1)', () => {
    // The store holds an unarrived fall's water at (0, 69, 0), above the stone; the frame step's masked reader hides it.
    const world = { origin: { x: 0, y: 0, z: 0 }, setOutline: () => {}, hideOutline: () => {} };
    const fly = { x: 0.5, y: 72.5, z: 0.5, yaw: 0, pitch: -90, mode: 'fly' as const };
    const store = {
      blockAt: (x: number, y: number, z: number) => (x === 0 && y === 68 && z === 0 ? STONE : AIR),
      fluidAt: (x: number, y: number, z: number) => (x === 0 && y === 69 && z === 0 ? WATER_SOURCE : 0),
    };
    const masked = { blockAt: store.blockAt, fluidAt: () => 0 };
    const rigWith = (edits: typeof store | undefined) => {
      const posted: Array<{ x: number; y: number; z: number; expect: number }> = [];
      const hotbar = createHotbar(null);
      const clicks = createClickQueue({ post: (e) => { posted.push(e as never); }, hotbar, fly, walk: createWalkState(), editable: () => true });
      const aim = createAim({ fly, world: world as never, locked: () => true, hud: true, clicks, edits });
      return { posted, hotbar, clicks, aim };
    };
    // A block placed into the hidden fall's voxel: posted with the store's value as `expect`, the very value the sim's
    // `validate` compares (src/sim/edits.ts:345), so it is accepted and its `markEdited` finishes the reveal.
    const r = rigWith(store);
    r.hotbar.select(3);
    r.clicks.push(2);
    r.aim.aim(masked, false);
    expect(r.posted).toEqual([{ x: 0, y: 69, z: 0, op: 'set', looseFluid: true, value: OAK_PLANKS << 8, expect: (AIR << 8) | WATER_SOURCE }]);
    expect(r.posted[0]!.expect).toBe(((store.blockAt(0, 69, 0) << 8) | store.fluidAt(0, 69, 0)) >>> 0);
    // Without `edits` the masked reader's air is the `expect`: the sim would refuse it as 'changed' until the hop comes.
    const bare = rigWith(undefined);
    bare.hotbar.select(3);
    bare.clicks.push(2);
    bare.aim.aim(masked, false);
    expect(bare.posted).toEqual([{ x: 0, y: 69, z: 0, op: 'set', looseFluid: true, value: OAK_PLANKS << 8, expect: AIR << 8 }]);
    // The empty bucket aims with the masked reader (D8: the crosshair passes through what has not appeared): the hidden
    // water drains nothing; read unmasked, the same click drains it with the store's `expect`.
    const b = rigWith(store);
    b.hotbar.assign({ tool: 'emptyBucket' });
    b.clicks.push(2);
    b.aim.aim(masked, false);
    expect(b.posted).toEqual([]);
    b.clicks.push(2);
    b.aim.aim(store, false);
    expect(b.posted).toEqual([{ x: 0, y: 69, z: 0, op: 'set', looseFluid: true, bucket: 'take', value: AIR << 8, expect: (AIR << 8) | WATER_SOURCE }]);
  });

  describe('a full bucket\'s ray (SP7e spec §7.6)', () => {
    const WATER_SLOT = 7;
    const LAVA_SLOT = 8;
    /**
     * A pool of endless lava at y 69 and 70 over a stone floor at y 68, `top` the fluid at y 71, under the eye of the rig
     * above. The aim reads the masked world, which hides the lava with `hidden`; the edits read the store.
     */
    function poolRig(o: { hidden?: boolean; top?: number } = {}) {
      const store = {
        blockAt: (_x: number, y: number, _z: number) => (y <= 68 ? STONE : AIR),
        fluidAt: (_x: number, y: number, _z: number) => (y === 69 || y === 70 ? LAVA_SOURCE : y === 71 ? o.top ?? 0 : 0),
      };
      const masked = o.hidden === true ? { blockAt: store.blockAt, fluidAt: () => 0 } : store;
      const posted: Edit[] = [];
      const hotbar = createHotbar(null);
      const fly = { x: 0.5, y: 72.5, z: 0.5, yaw: 0, pitch: -90, mode: 'fly' as const };
      const clicks = createClickQueue({ post: (e) => { posted.push(e); }, hotbar, fly, walk: createWalkState(), editable: () => true });
      const aim = createAim({ fly, world: { origin: { x: 0, y: 0, z: 0 }, setOutline: () => {}, hideOutline: () => {} } as never, locked: () => true, hud: true, clicks, edits: store });
      return {
        hotbar, aim,
        /** One RMB press, run at the next frame: what it posted, null for nothing. */
        press(): Edit | null {
          posted.length = 0;
          clicks.push(2);
          aim.aim(masked, false);
          expect(posted.length).toBeLessThanOrEqual(1);
          return posted[0] ?? null;
        },
      };
    }
    const pour = (y: number, byte: number, over: number) => ({ x: 0, y, z: 0, op: 'set', looseFluid: true, value: (AIR << 8) | byte, expect: (AIR << 8) | over });

    test('a full bucket pours on top of a pool, not at its floor', () => {
      const r = poolRig();
      r.hotbar.select(WATER_SLOT);
      expect(r.press()).toEqual(pour(71, BUCKET_WATER, 0));
      r.hotbar.select(LAVA_SLOT);
      expect(r.press()).toEqual(pour(71, BUCKET_LAVA, 0));
      // The frame's own hit, which the outline and the break use, is still the floor.
      expect([r.aim.hit.hit, r.aim.hit.y]).toEqual([true, 68]);
    });

    test('through water over the pool: the lava bucket replaces the water on the lava, the water bucket does nothing', () => {
      const r = poolRig({ top: WATER_SOURCE });
      r.hotbar.select(LAVA_SLOT);
      expect(r.press()).toEqual(pour(71, BUCKET_LAVA, WATER_SOURCE));
      r.hotbar.select(WATER_SLOT);
      expect(r.press()).toBeNull();
    });

    test('lava that is not shown yet is passed', () => {
      const r = poolRig({ hidden: true });
      r.hotbar.select(WATER_SLOT);
      expect(r.press()).toEqual(pour(69, BUCKET_WATER, LAVA_SOURCE));
      // The lava bucket finds the store's lava at the floor: nothing to do.
      r.hotbar.select(LAVA_SLOT);
      expect(r.press()).toBeNull();
    });

    test('a stone placed over a pool still goes to the floor', () => {
      const r = poolRig();
      r.hotbar.select(0);
      expect(r.press()).toEqual({ ...pour(69, 0, LAVA_SOURCE), value: STONE << 8 });
    });

    test('the empty bucket still casts \'fluid\'', () => {
      // Water over the lava, which a full bucket's ray passes: the take is the water's.
      const r = poolRig({ top: WATER_SOURCE });
      r.hotbar.assign({ tool: 'emptyBucket' });
      expect(r.press()).toEqual({ ...pour(71, 0, WATER_SOURCE), bucket: 'take' });
    });
  });

  test('MMB picks the aimed type: the slot holding it becomes active, else the active slot takes it; nothing is posted', () => {
    const r = rig();
    r.hotbar.select(4);
    r.clicks.push(1);
    r.aim.aim(r.read, false);
    expect(r.hotbar.active).toBe(0);
    r.hotbar.assign({ type: 'dirt', pinned: {} });
    r.hotbar.select(5);
    r.clicks.push(1);
    r.aim.aim(r.read, false);
    expect([r.hotbar.active, r.hotbar.slots[5]]).toEqual([5, { type: 'stone', pinned: {} }]);
    expect(r.posted).toEqual([]);
  });
});

describe('block undo and redo by who has the controls (SP5a spec §4.5, D13)', () => {
  afterEach(() => { vi.unstubAllGlobals(); });
  const keydown = (key: string, mods: Record<string, boolean> = {}) =>
    Object.assign(new Event('keydown', { cancelable: true }), { key, ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, ...mods });
  const src = (): string => readFileSync(new URL('../../src/ui/world/worldPage.ts', import.meta.url), 'utf8');

  /**
   * A fake edit path that accepts every batch (a set leaves its value as the entry, a revert none), the real block
   * history and the page's recording post in front of it, and the undo keys on a stubbed window with the world owning.
   */
  function rig() {
    const posted: Edit[][] = [];
    const post = (edits: readonly Edit[]): Promise<EditOutcome> => {
      posted.push([...edits]);
      const next = Uint32Array.from(edits, (e) => (e.op === 'revert' ? NO_ENTRY : e.value));
      return Promise.resolve({ ok: true, prev: new Uint32Array(edits.length).fill(NO_ENTRY), next, gathered: new Int32Array(0), gatheredPrev: new Uint32Array(0), gatheredNext: new Uint32Array(0), takenFluid: 0, takenEighths: 0 });
    };
    const history = createBlockHistory({
      post, read: () => AIR << 8, generated: () => -1, pending: () => false, settled: () => Promise.resolve(), notices: { show() {} },
    });
    const actions = createActionPost({ post, record: history.record });
    const win = new EventTarget();
    vi.stubGlobal('window', win);
    const session = { undo: vi.fn(() => true), redo: vi.fn(() => true) };
    const dispose = installUndoKeys({ owner: () => 'world', blocks: history, session });
    return { posted, history, actions, win, session, dispose };
  }

  test('the page: owner \'world\' → the block history, \'map\' → `session.undo()`', () => {
    const win = new EventTarget();
    vi.stubGlobal('window', win);
    let owner: 'world' | 'map' = 'world';
    const log: string[] = [];
    const dispose = installUndoKeys({
      owner: () => owner,
      blocks: { undo: () => { log.push('blocks.undo'); }, redo: () => { log.push('blocks.redo'); } },
      session: { undo: () => { log.push('session.undo'); return true; }, redo: () => { log.push('session.redo'); return true; } },
    });
    const press = () => {
      for (const k of [keydown('z', { ctrlKey: true }), keydown('y', { ctrlKey: true }), keydown('Z', { ctrlKey: true, shiftKey: true })]) {
        win.dispatchEvent(k);
        expect(k.defaultPrevented).toBe(true);
      }
    };
    press();
    owner = 'map';
    press();
    expect(log).toEqual(['blocks.undo', 'blocks.redo', 'blocks.redo', 'session.undo', 'session.redo', 'session.redo']);
    dispose();
    win.dispatchEvent(keydown('z', { ctrlKey: true }));
    expect(log).toHaveLength(6);
    // The page installs it with the overlay's owner, its block history and the session.
    expect(src()).toMatch(/installUndoKeys\(\{ owner: \(\) => mapOverlay\.owner, blocks: blockHistory, session \}\)/);
  });

  test('a place, then Ctrl+Z with the world owning, posts its `revert`', async () => {
    const r = rig();
    // The click queue's place (stone under the eye, the hotbar's stone placed above it), posted through the recording post.
    const world = { origin: { x: 0, y: 0, z: 0 }, setOutline: () => {}, hideOutline: () => {} };
    const fly = { x: 0.5, y: 72.5, z: 0.5, yaw: 0, pitch: -90, mode: 'fly' as const };
    const read = {
      blockAt: (x: number, y: number, z: number) => (x === 0 && y === 68 && z === 0 ? STONE : AIR),
      fluidAt: () => 0,
    };
    const clicks = createClickQueue({ post: (edit) => { void r.actions([edit]); }, hotbar: createHotbar(null), fly, walk: createWalkState(), editable: () => true });
    const aim = createAim({ fly, world: world as never, locked: () => true, hud: true, clicks });
    clicks.push(2);
    aim.aim(read, false);
    await flushMicrotasks();
    expect(r.history.size).toBe(1);
    r.win.dispatchEvent(keydown('z', { ctrlKey: true }));
    await flushMicrotasks();
    expect(r.posted).toEqual([
      [{ x: 0, y: 69, z: 0, op: 'set', looseFluid: true, value: STONE << 8, expect: AIR << 8 }],
      [{ x: 0, y: 69, z: 0, op: 'revert', value: 0, expect: STONE << 8 }],
    ]);
    expect([r.history.size, r.history.redoSize]).toEqual([0, 1]);
    expect(r.session.undo).not.toHaveBeenCalled();
    r.dispose();
    // The page's clicks post through it, by the bucket's post (SP7e spec §7.7).
    expect(src()).toContain('post: createBucketPost({ hotbar, action: createClickPost({ post: actionPost, notices: editPathNotices(notices) }), stopRepeat: () => holdRepeat.up(2, nowS()) }),');
  });

  test.each([
    ['the lava has moved', (AIR << 8) | packFluid(FLUID_LAVA, 6, false, false, true), LAVA_MOVED_UNDO],
    ['it turned to rock', OBSIDIAN << 8, TURNED_TO_ROCK_UNDO],
  ])('undo of a lava bucket whose voxel changed since (%s): the notice, nothing written (SP7e spec §7.6)', async (_what, since, notice) => {
    // The voxel the bucket pours into, (0, 69, 0) on the stone, generated as air; the sim's own rule answers each post.
    let voxel = AIR << 8;
    const posted: Edit[] = [];
    const post = (edits: readonly Edit[]): Promise<EditOutcome> => {
      const e = edits[0]!;
      posted.push(e);
      const v = editedValue(e, voxel, AIR << 8);
      if (v < 0) return Promise.resolve({ ok: false, why: 'changed' });
      const entry = (value: number): number => (value === AIR << 8 ? NO_ENTRY : value);
      const prev = Uint32Array.of(entry(voxel));
      voxel = v;
      return Promise.resolve({
        ok: true, prev, next: Uint32Array.of(entry(v)), gathered: new Int32Array(0), gatheredPrev: new Uint32Array(0), gatheredNext: new Uint32Array(0),
        takenFluid: 0, takenEighths: 0,
      });
    };
    const shown: Array<[string, number]> = [];
    const history = createBlockHistory({
      post, read: () => voxel, generated: () => AIR << 8, pending: () => false, settled: () => Promise.resolve(),
      notices: { show: (text, ms) => { shown.push([text, ms]); } },
    });
    const action = createActionPost({ post, record: history.record });
    const fly = { x: 0.5, y: 72.5, z: 0.5, yaw: 0, pitch: -90, mode: 'fly' as const };
    const read = {
      blockAt: (_x: number, y: number, _z: number) => (y === 68 ? STONE : y === 69 ? voxel >>> 8 : AIR),
      fluidAt: (_x: number, y: number, _z: number) => (y === 69 ? voxel & 0xFF : 0),
    };
    const hotbar = createHotbar(null);
    hotbar.select(8);
    const clicks = createClickQueue({ post: (e) => { void action([e]); }, hotbar, fly, walk: createWalkState(), editable: () => true });
    const aim = createAim({ fly, world: { origin: { x: 0, y: 0, z: 0 }, setOutline: () => {}, hideOutline: () => {} } as never, locked: () => true, hud: true, clicks });
    clicks.push(2);
    aim.aim(read, false);
    await flushMicrotasks();
    expect([voxel, history.size]).toEqual([(AIR << 8) | BUCKET_LAVA, 1]);
    voxel = since;
    history.undo();
    await history.drained();
    expect(shown).toEqual([[notice, 4_000]]);
    // The undo was posted and refused: the voxel keeps what came.
    expect(posted[1]).toEqual({ x: 0, y: 69, z: 0, op: 'revert', value: 0, expect: (AIR << 8) | BUCKET_LAVA });
    expect([posted.length, voxel, history.size, history.redoSize]).toEqual([2, since, 0, 0]);
  });

  test('a click refused `regenerating` shows it for 4 s; any other outcome shows nothing here (SP7e spec §6.4)', async () => {
    const shown: Array<[string, number]> = [];
    const outs: EditOutcome[] = [
      { ok: false, why: 'regenerating' }, { ok: false, why: 'changed' }, { ok: false, why: 'unloaded' }, { ok: false, why: 'full' },
      { ok: false, why: 'permanent', takenFluid: 2, takenEighths: 8 },
    ];
    const posted: unknown[] = [];
    let next = 0;
    const post = createClickPost({ post: (edits, t) => { posted.push([edits, t]); return Promise.resolve(outs[next++]!); }, notices: { show: (text, ms) => { shown.push([text, ms]); } } });
    const edit: Edit = { x: 1, y: 2, z: 3, op: 'set', value: 0, expect: STONE << 8, looseFluid: true };
    for (const out of outs) expect(await post([edit], 7)).toBe(out);
    expect(posted).toEqual(outs.map(() => [[edit], 7]));
    expect(shown).toEqual([['Can\'t edit here: the world is regenerating', 4_000]]);
  });

  test('a break, a place, a pour and a take in a column that an Apply regenerates each show that notice once, post nothing and leave the hotbar; not loaded, nothing shows; open, each is posted', async () => {
    // The page's own wiring: the click queue, the bucket's post, the clicks' post, the action post and the edit path.
    let state: 0 | 1 | 2 = 2;
    let water = false;
    const sent: Edit[] = [];
    const steps: unknown[] = [];
    const shown: Array<[string, number]> = [];
    const notices = { show: (text: string, ms: number) => { shown.push([text, ms]); }, hide: () => {} };
    const coordinator = { editState: () => state, simPin: () => {}, simUnpin: () => {}, markEdited: () => {} };
    const sim = { failed: false, edits: (edits: readonly Edit[]) => { sent.push(...edits); return new Promise<EditedMsg>(() => {}); } };
    const path = createEditPath({ sim, coordinator, latency: createEditLatency(), now: () => 0, notices });
    const hotbar = createHotbar(null);
    const post = createBucketPost({
      hotbar, action: createClickPost({ post: createActionPost({ post: path.post, record: (s) => { steps.push(s); } }), notices }), stopRepeat: () => {},
    });
    const fly = { x: 0.5, y: 72.5, z: 0.5, yaw: 0, pitch: -90, mode: 'fly' as const };
    const read = {
      blockAt: (x: number, y: number, z: number) => (x === 0 && y === 68 && z === 0 ? STONE : AIR),
      fluidAt: (x: number, y: number, z: number) => (water && x === 0 && y === 69 && z === 0 ? WATER_SOURCE : 0),
    };
    const clicks = createClickQueue({ post, hotbar, fly, walk: createWalkState(), editable: placeEditable(coordinator) });
    const aim = createAim({ fly, world: { origin: { x: 0, y: 0, z: 0 }, setOutline: () => {}, hideOutline: () => {} } as never, locked: () => true, hud: true, clicks });
    const STONES: Slot = { type: 'stone', pinned: {} };
    const actions: ReadonlyArray<readonly [what: string, button: 0 | 2, slot: Slot, water: boolean]> = [
      ['a break', 0, STONES, false], ['a place', 2, STONES, false], ['a palette bucket\'s pour', 2, { fluid: 'water' }, false],
      ['a filled bucket\'s pour', 2, { fluid: 'lava', once: true }, false], ['a take', 2, { tool: 'emptyBucket' }, true],
    ];
    const NOTICE = ['Can\'t edit here: the world is regenerating', 4_000];
    for (const [now, notice, posts] of [[2, [NOTICE], 0], [1, [], 0], [0, [], 1]] as const) {
      state = now;
      for (const [i, [what, button, slot, wet]] of actions.entries()) {
        // A slot of its own: a take or a filled bucket's pour without a reply holds its slot.
        hotbar.select(i);
        hotbar.set(i, slot);
        water = wet;
        shown.length = sent.length = 0;
        clicks.push(button);
        aim.aim(read, false);
        await flushMicrotasks();
        expect([shown, sent.length, hotbar.slots[i]], `${what}, editState ${now}`).toEqual([notice, posts, slot]);
      }
    }
    expect(steps).toEqual([]);
    expect(src()).toContain('editable: placeEditable(coordinator),');
  });

  test('a hook edit (`WiTest.edit`) then Ctrl+Z posts the revert', async () => {
    const r = rig();
    const edit = createHookEdit(r.actions, () => AIR << 8);
    expect(await edit(3, 70, 4, STONE, 0)).toBe('ok');
    expect(r.history.size).toBe(1);
    r.win.dispatchEvent(keydown('z', { ctrlKey: true }));
    await flushMicrotasks();
    expect(r.posted).toEqual([
      [{ x: 3, y: 70, z: 4, op: 'set', value: STONE << 8, expect: AIR << 8 }],
      [{ x: 3, y: 70, z: 4, op: 'revert', value: 0, expect: STONE << 8 }],
    ]);
    r.dispose();
    // The page's hook edits through the recording post, and the history reads the voxel's value now.
    expect(src()).toMatch(/edit: createHookEdit\(actionPost, \(x, y, z\) => voxelValue\(store, x, y, z\)\),/);
    expect(src()).toMatch(/read: \(x, y, z\) => voxelValue\(store, x, y, z\),/);
  });

  test('createHookTake posts the empty bucket\'s edit, its expect the voxel\'s value now: \'ok\' or the refusal, with what the take gave (SP7e spec §7.7)', async () => {
    const posted: Edit[][] = [];
    const replies: EditOutcome[] = [
      {
        ok: true, prev: Uint32Array.of(NO_ENTRY), next: Uint32Array.of(NO_ENTRY),
        gathered: new Int32Array(0), gatheredPrev: new Uint32Array(0), gatheredNext: new Uint32Array(0),
        takenFluid: 1, takenEighths: 5,
      },
      { ok: false, why: 'permanent', takenFluid: 1, takenEighths: 8 },
      { ok: false, why: 'changed' },
    ];
    const reads: Array<[number, number, number]> = [];
    const take = createHookTake(
      (edits) => { posted.push([...edits]); return Promise.resolve(replies.shift()!); },
      (x, y, z) => { reads.push([x, y, z]); return (AIR << 8) | 0x93; },
    );
    expect(await take(1, 70, 2)).toEqual({ reply: 'ok', takenFluid: 1, takenEighths: 5 });
    expect(await take(1, 70, 2)).toEqual({ reply: 'permanent', takenFluid: 1, takenEighths: 8 });
    expect(await take(1, 70, 2)).toEqual({ reply: 'changed', takenFluid: 0, takenEighths: 0 });
    expect(reads).toEqual([[1, 70, 2], [1, 70, 2], [1, 70, 2]]);
    const edit = { x: 1, y: 70, z: 2, op: 'set', value: AIR << 8, expect: (AIR << 8) | 0x93, looseFluid: true, bucket: 'take' };
    expect(posted).toEqual([[edit], [edit], [edit]]);
    // `emptyBucketAt`'s shape (the sim gathers for exactly this one-edit batch, SP7d §9.3).
    expect(posted[0]).toEqual([emptyBucketAt({ ...createRayHit(), hit: true, x: 1, y: 70, z: 2 }, { blockAt: () => AIR, fluidAt: () => 0x93 })]);
    // The page's hook takes through the recording post, so the take and its gathered voxels are one history step.
    expect(src()).toMatch(/take: createHookTake\(actionPost, \(x, y, z\) => voxelValue\(store, x, y, z\)\),/);
  });

  test('the hook\'s `tool` posts one batch of the page\'s own `cutBatch` or `pasteBatch` with the tool\'s kind: \'ok\', or the refusal (SP7e, Task 72)', async () => {
    const posts: Array<{ edits: Edit[]; tClick: number | undefined; tool: string | undefined }> = [];
    const copies: Array<{ box: Box; generated: boolean }> = [];
    const SEA = (AIR << 8) | WATER_SOURCE;
    // Two voxels of water, one of stone and one dry, over generated values that only a cut asks for.
    let values: Uint32Array | null = Uint32Array.of(SEA, STONE << 8, 0, SEA);
    let reply: EditOutcome = { ok: false, why: 'changed' };
    const tool = createHookTool(
      (box, generated) => { copies.push({ box, generated }); return Promise.resolve({ values, generated: generated && values !== null ? new Uint32Array(4) : null }); },
      (edits, tClick, kind) => { posts.push({ edits: [...edits], tClick, tool: kind }); return Promise.resolve(reply); },
    );
    // The corners in any order make one box; a cut reads the generated values too and leaves the dry cell out.
    const box: Box = { x0: 5, y0: 60, z0: -4, w: 2, h: 1, d: 2 };
    expect(await tool('cut', [6, 60, -4], [5, 60, -3], 0)).toBe('changed');
    expect(copies).toEqual([{ box, generated: true }]);
    expect(posts).toEqual([{ edits: cutBatch(box, values, new Uint32Array(4)), tClick: undefined, tool: 'cut' }]);
    expect(posts[0]!.edits.map((e) => [e.x, e.z, e.value, e.still, e.tool])).toEqual([[5, -4, 0, true, true], [6, -4, 0, true, true], [6, -3, 0, true, true]]);
    // A paste fills the box with `value`, the cells that hold it already left out.
    const none = new Uint32Array(0);
    reply = { ok: true, prev: none, next: none, gathered: new Int32Array(0), gatheredPrev: none, gatheredNext: none, takenFluid: 0, takenEighths: 0 };
    expect(await tool('paste', [5, 60, -4], [6, 60, -3], STONE << 8)).toBe('ok');
    expect(copies[1]).toEqual({ box, generated: false });
    expect(posts[1]).toEqual({ edits: pasteBatch({ w: 2, h: 1, d: 2, values: new Uint32Array(4).fill(STONE << 8) }, 0, box, values), tClick: undefined, tool: 'paste' });
    expect(posts[1]!.edits.length).toBe(3);
    // A box over a column that is not loaded, or a batch over the cap, posts nothing.
    values = null;
    expect(await tool('cut', [5, 60, -4], [6, 60, -3], 0)).toBe('unloaded');
    const big = MAX_STEP_EDITS + 1;
    values = new Uint32Array(big);
    expect(await tool('paste', [0, 60, 0], [big - 1, 60, 0], STONE << 8)).toBe('tooMany');
    expect(posts.length).toBe(2);
    // The page's hook copies through the sim client and posts through the recording post.
    expect(src()).toContain('tool: createHookTool((b, generated) => simClient!.copy(b, generated), actionPost),');
  });

  test('the hook\'s `valueAt` answers `state << 8 | fluid`, and −1 off the loaded area', () => {
    const store = createStore({ shared: false });
    expect(valueRead(store, 5, 60, -4)).toBe(-1);
    let open = 0;
    const read = valueRead({
      enterRead: () => { open++; }, exitRead: () => { open--; },
      blockAt: () => { expect(open).toBe(1); return STONE; }, fluidAt: () => 0x93,
    }, 5, 60, -4);
    expect([read, open]).toEqual([(STONE << 8) | 0x93, 0]);
    expect(src()).toContain('valueAt: (x, y, z) => valueRead(store, x, y, z),');
  });
});

describe('hold to repeat in the page (SP5a spec §4.1, D6; Review Focus 1, rulings R18)', () => {
  afterEach(() => { vi.unstubAllGlobals(); });
  const src = (): string => readFileSync(new URL('../../src/ui/world/worldPage.ts', import.meta.url), 'utf8');
  const key = (x: number, y: number, z: number): string => `${x},${y},${z}`;

  /**
   * The page's aim over a stone floor at y 68 (air above) under an eye 4.5 blocks up looking straight down, which moves
   * east 0.05 blocks a frame, so the aimed voxel moves each frame; frames every 10 ms. A fake edit path answers each
   * post `replyS` later, checking every `expect` against the voxels then as the sim does (a mismatch is `changed`) and
   * applying an accepted set; `pending()` is true until the reply. The page's recording post in front of it, with a
   * fake block history (`record`); the hold repeat queues into the real click queue, and the aim ticks it at the frame's
   * time before the queued clicks run. `paused` is the page's (the palette open, the map owning the controls).
   */
  function rig(o: { enabled: boolean; replyS?: number }) {
    const replyS = o.replyS ?? 0.05;
    let t = 0;
    const set = new Map<string, number>();
    const valueAt = (x: number, y: number, z: number): number => set.get(key(x, y, z)) ?? (y === 68 ? STONE << 8 : AIR << 8);
    const read = {
      blockAt: (x: number, y: number, z: number) => valueAt(x, y, z) >>> 8,
      fluidAt: (x: number, y: number, z: number) => valueAt(x, y, z) & 0xff,
    };
    const replies: { due: number; edits: readonly Edit[]; resolve(out: EditOutcome): void }[] = [];
    const posts: { t: number; edit: Edit }[] = [];
    const post = (edits: readonly Edit[]): Promise<EditOutcome> => {
      for (const edit of edits) posts.push({ t, edit });
      return new Promise((resolve) => { replies.push({ due: t + replyS, edits, resolve }); });
    };
    const deliver = (): void => {
      while (replies.length > 0 && replies[0]!.due <= t + 1e-9) {
        const r = replies.shift()!;
        if (r.edits.some((e) => valueAt(e.x, e.y, e.z) !== e.expect)) {
          r.resolve({ ok: false, why: 'changed' });
          continue;
        }
        const prev = Uint32Array.from(r.edits, () => NO_ENTRY);
        for (const e of r.edits) set.set(key(e.x, e.y, e.z), e.value);
        r.resolve({ ok: true, prev, next: Uint32Array.from(r.edits, (e) => e.value), gathered: new Int32Array(0), gatheredPrev: new Uint32Array(0), gatheredNext: new Uint32Array(0), takenFluid: 0, takenEighths: 0 });
      }
    };
    const record = vi.fn<(step: BlockStep) => void>();
    const actionPost = createActionPost({ post, record });
    const outcomes: EditOutcome[] = [];
    const clicks = createClickQueue({
      post: (edit) => { void actionPost([edit]).then((out) => { outcomes.push(out); }); },
      hotbar: createHotbar(null),
      fly: { x: 0, y: 0, z: 0, yaw: 0, pitch: -90, mode: 'fly' },
      walk: createWalkState(),
      editable: () => true,
    });
    const hold = createHoldRepeat({ enabled: () => o.enabled, pending: () => replies.length > 0, queue: (b) => clicks.push(b) });
    const fly = { x: 0.5, y: 72.5, z: 0.5, yaw: 0, pitch: -90, mode: 'fly' as const };
    const world = { origin: { x: 0, y: 0, z: 0 }, setOutline: () => {}, hideOutline: () => {} };
    const state = { paletteOpen: false, owner: 'world' as 'world' | 'map' };
    const aim = createAim({ fly, world: world as never, locked: () => true, hud: true, clicks, repeat: { hold, now: () => t } });
    /** Runs the frames from `fromMs` to `toMs` (10 ms apart): the replies due, their continuations, then the aim. */
    const frames = async (fromMs: number, toMs: number): Promise<void> => {
      for (let ms = fromMs; ms <= toMs; ms += 10) {
        t = ms / 1000;
        deliver();
        await flushMicrotasks();
        fly.x = 0.5 + ms * 0.005;
        aim.aim(read, state.paletteOpen || state.owner === 'map');
      }
    };
    const at = (ms: number): void => { t = ms / 1000; };
    return { hold, frames, at, posts, record, outcomes, state, now: () => t };
  }

  test('Review Focus 1: on, held LMB for 1.0 s with each reply 50 ms after its post: 4 breaks posted at 0, 0.3, 0.6 and 0.9 s, each after the previous reply, to 4 distinct voxels aimed that frame; 4 history steps; no `changed` refusal', async () => {
    const r = rig({ enabled: true });
    r.at(0);
    r.hold.down(0, 0);
    await r.frames(0, 1000);
    r.hold.up(0, r.now());
    await r.frames(1010, 1500);
    expect(r.posts.map((p) => p.t)).toEqual([0, 0.3, 0.6, 0.9]);
    // Each the voxel under the eye at its frame: x = floor(0.5 + 5 t), so the target moved between them.
    expect(r.posts.map((p) => [p.edit.x, p.edit.y, p.edit.z])).toEqual([[0, 68, 0], [2, 68, 0], [3, 68, 0], [5, 68, 0]]);
    expect(r.posts.every((p) => p.edit.op === 'set' && p.edit.value === AIR << 8 && p.edit.expect === STONE << 8)).toBe(true);
    expect(r.record).toHaveBeenCalledTimes(4);
    expect(r.record.mock.calls.map(([step]) => step.edits.map((e) => e.x))).toEqual([[0], [2], [3], [5]]);
    expect(r.outcomes.map((out) => out.ok)).toEqual([true, true, true, true]);
  });

  test('a slow reply holds the repeat: with each reply 350 ms after its post, the breaks go at 0, 0.35 and 0.7 s and none is refused', async () => {
    const r = rig({ enabled: true, replyS: 0.35 });
    r.at(0);
    r.hold.down(0, 0);
    await r.frames(0, 1000);
    r.hold.up(0, r.now());
    await r.frames(1010, 1500);
    expect(r.posts.map((p) => p.t)).toEqual([0, 0.35, 0.7]);
    expect(r.outcomes.map((out) => out.ok)).toEqual([true, true, true]);
    expect(r.record).toHaveBeenCalledTimes(3);
  });

  test('with the setting off, one LMB press posts one break', async () => {
    const r = rig({ enabled: false });
    r.at(0);
    r.hold.down(0, 0);
    await r.frames(0, 1000);
    r.hold.up(0, r.now());
    await r.frames(1010, 1500);
    expect(r.posts).toHaveLength(1);
    expect(r.record).toHaveBeenCalledTimes(1);
    // The page's mouse buttons go through the hold repeat (with the selection tool off): a press queues once, a release
    // ends the hold (`routeButton`, tested with the tool).
    expect(src()).toMatch(/onButton: routeButton\(\{ toolOn: \(\) => tool\.mode !== 'off', clicks, hold: holdRepeat, now: nowS,/);
    expect(src()).toMatch(/enabled: \(\) => settings\.holdRepeat,\s+pending: editPath\.pending,\s+queue: \(b\) => clicks\.push\(b, performance\.now\(\)\),/);
  });

  test('with the setting on and LMB held, opening the palette, releasing the lock (a `pointerlockchange` to none) and opening the map each call `stop`: no break is queued after them', async () => {
    const dom = installDom();
    const canvas = dom.document.createElement('canvas');
    const palette = mountPalette(dom.body as unknown as HTMLElement, { hotbar: createHotbar(null), requestLock: () => {}, onClose: () => {} });
    const cases: Record<string, (r: ReturnType<typeof rig>) => Promise<void>> = {
      // The palette releases the lock and pauses the frame; closed, a click on the canvas takes the lock back.
      palette: async (r) => {
        palette.open();
        r.state.paletteOpen = palette.isOpen;
        await r.frames(160, 200);
        palette.close();
        r.state.paletteOpen = palette.isOpen;
        void canvas.requestPointerLock();
      },
      // The lock released and taken back between two frames: only the `pointerlockchange` saw it.
      lock: async () => {
        dom.document.exitPointerLock();
        void canvas.requestPointerLock();
      },
      // The map owning the controls pauses the frame (here without touching the lock, as a paused frame alone).
      map: async (r) => {
        r.state.owner = 'map';
        await r.frames(160, 200);
        r.state.owner = 'world';
      },
    };
    for (const [name, open] of Object.entries(cases)) {
      const r = rig({ enabled: true });
      void canvas.requestPointerLock();
      const remove = installRepeatStop({ doc: dom.document as unknown as Document, canvas, repeat: r.hold });
      r.at(0);
      r.hold.down(0, 0);
      await r.frames(0, 150);
      await open(r);
      expect(dom.document.pointerLockElement, name).toBe(canvas);
      await r.frames(210, 2000);
      // Only the press's own break: the button is still physically held, but nothing repeats after the stop.
      expect(r.posts.map((p) => p.t), name).toEqual([0]);
      remove();
    }
    // Removed, a lock release no longer stops it.
    const r = rig({ enabled: true });
    const remove = installRepeatStop({ doc: dom.document as unknown as Document, canvas, repeat: r.hold });
    remove();
    r.at(0);
    r.hold.down(0, 0);
    dom.document.exitPointerLock();
    await r.frames(0, 300);
    expect(r.posts.map((p) => p.t)).toEqual([0, 0.3]);
    // The page installs it on the canvas, and F (a mode switch) stops it too.
    expect(src()).toMatch(/teardown\.push\(installRepeatStop\(\{ doc: document, canvas, repeat: holdRepeat \}\)\);/);
    expect(src()).toMatch(/case 'toggleWalk': switchMode\(\{ fly, walk, world, repeat: holdRepeat \}\); break;/);
    // The queued clicks' edits read the unmasked store (SP7b spec §7 "Edits need no mask"; Task 20 review I1).
    expect(src()).toMatch(/createAim\(\{\s+fly, world, locked: \(\) => document\.pointerLockElement === canvas, hud, clicks, repeat: \{ hold: holdRepeat, now: nowS \},\s+reach: \(\) => aimReach\(tool, fly\), selection: selectActions, edits: store,\s+\}\)/);
  });
});

describe('modes in the page: F, the near plane, the reach, the wheel and + / − (SP5a spec §3.1, §3.3, §3.5, D1)', () => {
  const src = (): string => readFileSync(new URL('../../src/ui/world/worldPage.ts', import.meta.url), 'utf8');
  const flyAt = (o: Partial<FlyState> = {}): FlyState => ({
    x: 0.5, y: 80, z: 0.5, yaw: 0, pitch: -90, vx: 0, vy: 0, vz: 0, speed: SPEED_DEFAULT, mode: 'fly', ...o,
  });

  test('the near plane follows the mode: F sets 0.05 walking and 0.1 flying, and stops the held button\'s repeat', () => {
    const fly = flyAt({ y: 100 });
    const walk = createWalkState();
    const near: number[] = [];
    const repeat = { stop: vi.fn() };
    switchMode({ fly, walk, world: { setNear: (n) => { near.push(n); } }, repeat });
    expect([fly.mode, walk.y]).toEqual(['walk', 100 - EYE]);
    switchMode({ fly, walk, world: { setNear: (n) => { near.push(n); } }, repeat });
    expect(fly.mode).toBe('fly');
    expect(near).toEqual([NEAR_WALK, NEAR_FLY]);
    expect([NEAR_WALK, NEAR_FLY]).toEqual([0.05, 0.1]);
    expect(repeat.stop).toHaveBeenCalledTimes(2);
  });

  test('the bench\'s review scenes (SP5a spec §6.5): `benchSetTime` fixes the clock at the hour and pauses it; `benchWalk` takes F\'s path once', () => {
    const state = { t: 0.3 };
    const clock = { speed: 60 };
    benchSetTime(state, clock, 12);
    expect([state.t, clock.speed]).toEqual([0.25, 0]);
    expect(clockHours(state.t)).toBe(12);
    benchSetTime(state, clock, 0);
    expect([state.t, clockHours(state.t)]).toEqual([0.75, 0]);
    // A paused clock keeps the hour.
    expect(advanceTime(state.t, 1000, clock.speed)).toBe(0.75);

    const fly = flyAt({ y: 100 });
    const walk = createWalkState();
    const near: number[] = [];
    const repeat = { stop: vi.fn() };
    const o = { fly, walk, world: { setNear: (n: number) => { near.push(n); } }, repeat };
    benchWalk(o, true);
    expect([fly.mode, walk.y, near]).toEqual(['walk', 100 - EYE, [NEAR_WALK]]);
    // Already walking: nothing switches back.
    benchWalk(o, true);
    expect([fly.mode, near]).toEqual(['walk', [NEAR_WALK]]);
    benchWalk(o, false);
    expect([fly.mode, near]).toEqual(['fly', [NEAR_WALK, NEAR_FLY]]);
    expect(repeat.stop).toHaveBeenCalledTimes(2);
    // The bench's world hooks: the clock it steps the frame with, its walk through the page's mode switch.
    expect(src()).toMatch(/timeSpeed: \(\) => benchClock\.speed,/);
    expect(src()).toMatch(/setTime: \(hours\) => benchSetTime\(frame, benchClock, hours\),/);
    expect(src()).toMatch(/walk: \(on\) => benchWalk\(\{ fly, walk, world, repeat: NO_REPEAT \}, on\),/);
  });

  test('a load opens in flight: the page\'s camera starts with `mode: \'fly\'` and a fresh walk state (D1: an unsaved world\'s mode is not remembered; a saved world\'s speed is, its walk applied after the reveal, SP5b spec §3.4 step 5)', () => {
    expect(src()).toMatch(/const fly: FlyState = \{ x: at\.x, y: clamp\(view\.y, Y_MIN, Y_MAX\), z: at\.z, yaw: view\.yaw, pitch: view\.pitch, vx: 0, vy: 0, vz: 0, speed: restored\?\.speed \?\? SPEED_DEFAULT, mode: 'fly' \};\s+const walk = createWalkState\(\);/);
    // Both frame steps (the streaming route's and the bench's) get the page's walk state.
    expect(src().match(/createFrameStep\(\{\s+fly,\s+walk,/g)).toHaveLength(2);
  });

  test('moving water pushes the walking body only while the canvas holds the pointer lock (SP7e spec §8): the page\'s frame step says so, the bench\'s does not', () => {
    expect(src().match(/carried: \(\) => document\.pointerLockElement === canvas,/g)).toHaveLength(1);
    expect(src()).toMatch(/createFrameStep\(\{\s+fly,\s+walk,\s+held: \(\) => input\.held,\s+(?:\/\/[^\n]*\s+)*carried: \(\) => document\.pointerLockElement === canvas,/);
  });

  test('reach 6 walking, 10 flying', () => {
    // Stone straight below the eye at y 80.5, its top face 4.5 or 6.5 blocks down.
    const world = { origin: { x: 0, y: 0, z: 0 }, setOutline: () => {}, hideOutline: () => {} };
    const hits = (mode: FlyState['mode'], stoneY: number): boolean => {
      const fly = flyAt({ y: 80.5, mode });
      const read = { blockAt: (x: number, y: number, z: number) => (x === 0 && y === stoneY && z === 0 ? STONE : AIR), fluidAt: () => 0 };
      const aim = createAim({ fly, world: world as never, locked: () => true, hud: true });
      aim.aim(read, false);
      return aim.hit.hit;
    };
    expect([hits('walk', 75), hits('fly', 75)]).toEqual([true, true]);
    expect([hits('walk', 73), hits('fly', 73)]).toEqual([false, true]);
    // A place's body walking is the walk state's current tick (rulings R23): feet in the target voxel refuse it.
    const posted: unknown[] = [];
    const fly = flyAt({ y: 72.5, mode: 'walk' });
    const walk = createWalkState();
    walk.x = 0.5;
    walk.y = 69;
    walk.z = 0.5;
    const read = { blockAt: (x: number, y: number, z: number) => (x === 0 && y === 68 && z === 0 ? STONE : AIR), fluidAt: () => 0 };
    const clicks = createClickQueue({ post: (e) => { posted.push(e); }, hotbar: createHotbar(null), fly, walk, editable: () => true });
    const aim = createAim({ fly, world: world as never, locked: () => true, hud: true, clicks });
    clicks.push(2);
    aim.aim(read, false);
    expect(posted).toEqual([]);
    walk.y = 70.5;
    clicks.push(2);
    aim.aim(read, false);
    expect(posted).toEqual([{ x: 0, y: 69, z: 0, op: 'set', looseFluid: true, value: STONE << 8, expect: AIR << 8 }]);
  });

  test('Ctrl+wheel steps the slot while walking, the speed while flying', () => {
    const fly = flyAt();
    const walk = createWalkState();
    const hotbar = createHotbar(null);
    const target = Object.assign(new EventTarget(), { requestPointerLock: () => Promise.resolve() });
    const doc = Object.assign(new EventTarget(), { pointerLockElement: null as unknown });
    const input = attachInput(target as unknown as HTMLElement, {
      onAction: (a) => {
        if (a === 'speedUp') speedKey(fly, 1);
        else if (a === 'slotPrev') hotbar.step(-1);
      },
      onLook: () => {},
      // The page's predicate.
      wheelCtrlAsSlot: () => fly.mode === 'walk',
      isTextFocus: () => false,
      active: () => true,
      doc: doc as unknown as Pick<Document, 'addEventListener' | 'removeEventListener' | 'pointerLockElement'>,
      win: new EventTarget() as unknown as Pick<Window, 'addEventListener' | 'removeEventListener'>,
    });
    const ctrlWheelUp = () => Object.assign(new Event('wheel', { cancelable: true }), { deltaY: -100, deltaX: 0, deltaMode: 0, ctrlKey: true });
    target.dispatchEvent(ctrlWheelUp());
    expect([fly.speed, hotbar.active]).toEqual([SPEED_DEFAULT * 1.25, 0]);
    switchMode({ fly, walk, world: { setNear: () => {} }, repeat: { stop: () => {} } });
    target.dispatchEvent(ctrlWheelUp());
    expect([fly.speed, hotbar.active]).toEqual([SPEED_DEFAULT * 1.25, 8]);
    input.dispose();
    expect(src()).toMatch(/wheelCtrlAsSlot: \(\) => fly\.mode === 'walk',/);
  });

  test('`+` does nothing while walking; flying it steps the speed', () => {
    const fly = flyAt({ mode: 'walk' });
    speedKey(fly, 1);
    speedKey(fly, -1);
    speedKey(fly, -1);
    expect(fly.speed).toBe(SPEED_DEFAULT);
    fly.mode = 'fly';
    speedKey(fly, 1);
    expect(fly.speed).toBe(SPEED_DEFAULT * 1.25);
    speedKey(fly, -1);
    expect(fly.speed).toBe(SPEED_DEFAULT);
    expect(src()).toMatch(/case 'speedUp': speedKey\(fly, 1\); break;\s+case 'speedDown': speedKey\(fly, -1\); break;/);
  });
});

describe('opening a saved world (SP5b spec §3.4 steps 2-3, D14, D22)', () => {
  const FIXTURE = new URL('../fixtures/sp5bWorldParams.json', import.meta.url);
  const fixture = (): { schemaVersion: number; params: JsonObject } =>
    JSON.parse(readFileSync(FIXTURE, 'utf8')) as { schemaVersion: number; params: JsonObject };
  const key = (() => {
    const p = loadParams({ ...fixture(), profile: 'default' });
    if (!p.ok) throw new Error('fixture');
    return hex64(genKey([1, 2], stageHashes(p.value)));
  })();
  const ID = 'w1';
  const record = (over: Partial<WorldRecord> = {}): WorldRecord => ({
    id: ID, name: 'My world', seedText: 'hello', seed: [1, 2], profile: 'default', params: fixture().params,
    schemaVersion: fixture().schemaVersion, paramsHash: '0123456789abcdef', generatorVersion: 5, genKey: key,
    stateTable: todayStateTable(), created: 1_000, backupOf: null, ...over,
  });
  /** A world created as the menu's Create writes it: `worlds` and `state`, no `history` (§1.2). */
  async function created(over: Partial<WorldRecord> = {}): Promise<{ kv: MemoryKV; saves: ReturnType<typeof createSaves> }> {
    const kv = createMemoryKV();
    const saves = createSaves(kv);
    expect((await saves.create(record(over), newState(ID, STATE_BOUNDS))).status).toBe('complete');
    return { kv, saves };
  }
  const put = (kv: KV, store: 'worlds' | 'state' | 'history', value: unknown) => kv.write([{ op: 'put', store, key: ID, value }]);
  const everything = (kv: MemoryKV) => (['worlds', 'state', 'history', 'diffs', 'meta'] as const).map((st) => [st, kv.dump(st)]);
  /** Today's table with ids 1 and 2 swapped: stored 1 is today's 2 and stored 2 today's 1. */
  const permuted = (): string[] => {
    const t = todayStateTable();
    [t[1], t[2]] = [t[2]!, t[1]!];
    return t;
  };
  const random = (): [number, number] => [7, 7];
  /** `unreadable` with `reason` (the menu shows "This world could not be opened: <reason>"). */
  const unreadable = (reason: string) => ({ ok: false, refusal: { notice: 'unreadable', reason } });
  /** A `sessionStorage` over a Map. */
  function sessionStore(): StorageLike & { readonly map: Map<string, string> } {
    const map = new Map<string, string>();
    return { map, getItem: (k) => map.get(k) ?? null, setItem: (k, v) => { map.set(k, v); }, removeItem: (k) => { map.delete(k); } };
  }
  /** The page's `refuseOpen` of an ordinary (not enter-bench) load: the URL it leaves for, and the session storage. */
  function refused(refusal: OpenRefusal) {
    const storage = sessionStore();
    const left: string[] = [];
    const failed: string[] = [];
    refuseOpen(refusal, { enterBench: false, storage, leave: (url) => left.push(url), fail: (t) => failed.push(t) });
    expect(failed).toEqual([]);
    return { left, storage };
  }
  /** A lock manager that grants every request at once; `held()` counts the holds not yet released. */
  function freeLocks() {
    let held = 0;
    const locks: LockManagerLike = {
      request(_name, _o, cb) {
        held++;
        return Promise.resolve().then(() => cb({})).finally(() => { held--; });
      },
    };
    return { locks, held: () => held };
  }
  let free = freeLocks();
  beforeEach(() => {
    free = freeLocks();
  });
  /** Lets the promise jobs queued so far run. */
  const jobs = async (): Promise<void> => {
    for (let i = 0; i < 20; i++) await Promise.resolve();
  };

  test('the hook\'s flushNow: a committed flush\'s flushSeq; a failed flush or no sim is not ok (SP5b spec §6.5)', () => {
    expect(hookFlushed({ type: 'flushed', id: 3, ok: true, flushSeq: 9, columns: 2, bytes: 100, syncMs: 0.1, commitMs: 4 })).toEqual({ ok: true, flushSeq: 9 });
    expect(hookFlushed({ type: 'flushed', id: 3, ok: false, status: 'abort', errorName: 'QuotaExceededError' })).toEqual({ ok: false, flushSeq: null });
    expect(hookFlushed(null)).toEqual({ ok: false, flushSeq: null });
  });

  test('the hook\'s markOlderGenerator writes only `worlds[id]` under its lock, with a genKey never today\'s; a held lock or a missing record writes nothing (ruling P50)', async () => {
    const { kv, saves } = await created();
    const before = everything(kv);
    const ops = kv.opCount;
    await markOlderGenerator(kv, free.locks, ID);
    expect(free.held()).toBe(0);
    const [raw] = await kv.read([{ op: 'get', store: 'worlds', key: ID }]);
    const p = parseWorldRecord(raw);
    if (!p.ok) throw new Error(p.reason);
    // Every hex digit complemented: still 16 hex digits, and not the stored (today's) one.
    expect(p.world.genKey).toMatch(/^[0-9a-f]{16}$/);
    expect(p.world.genKey).not.toBe(key);
    expect(p.world).toEqual({ ...record(), genKey: p.world.genKey });
    const pl = loadParams(p.world);
    expect(pl.ok && olderGenerator(p.world, pl.value)).toBe(true);
    // One put: the state and every other store as they were.
    expect(kv.opCount - ops).toBe(1);
    expect(everything(kv).filter(([st]) => st !== 'worlds')).toEqual(before.filter(([st]) => st !== 'worlds'));
    expect((await saves.list()).map((r) => !r.broken && r.world.genKey)).toEqual([p.world.genKey]);

    // Another tab holds it: rejected with D7's notice, nothing written.
    const heldLocks: LockManagerLike = { request: (_name, _o, cb) => Promise.resolve().then(() => cb(null)) };
    const after = everything(kv);
    await expect(markOlderGenerator(kv, heldLocks, ID)).rejects.toThrow(/This world is open in another tab/);
    expect(everything(kv)).toEqual(after);
    // No such world: rejected, nothing written.
    await expect(markOlderGenerator(kv, free.locks, 'nope')).rejects.toThrow(/nope/);
    expect(everything(kv)).toEqual(after);
  });

  test('Review Focus 2: with a lock manager that never grants, the page navigates to `/?notice=locked` (the menu shows `This world is open in another tab`), reads nothing, and the in-process sim receives no `load`', async () => {
    const { kv } = await created();
    const ops = kv.opCount;
    let opens = 0;
    const open = (): Promise<KV> => {
      opens++;
      return Promise.resolve(kv);
    };
    // Another tab keeps the world past the page's wait: the request ends with the wait's abort, never granted.
    const requests: Array<{ name: string; signal: boolean }> = [];
    const never: LockManagerLike = {
      request(name, o) {
        requests.push({ name, signal: o.signal instanceof AbortSignal });
        return Promise.reject(new DOMException('The lock request timed out', 'TimeoutError'));
      },
    };
    const types: string[] = [];
    const handler = createSimHandler({ openKV: async () => kv });
    const sim = createSimClient(() => inProcessSimWorker({
      ...handler,
      handle(msg, post) {
        types.push((msg as { type: string }).type);
        handler.handle(msg, post);
      },
    }, () => 0), { onFailure() {} });
    // The page's run(): the open first, the sim's `load` only from an opened world (`saved.load`), a refusal to the menu.
    const left: string[] = [];
    const storage = sessionStore();
    const page = async (locks: LockManagerLike) => {
      const r = await openSavedWorld({ locks, open, db: 'wi10', id: ID, bounds: STATE_BOUNDS, random });
      if (r.ok) void sim.load(r.opened.load).catch(() => {});
      else refuseOpen(r.refusal, { enterBench: false, storage, leave: (url) => left.push(url), fail: () => { throw new Error('not an enter bench load'); } });
      await jobs();
      return r;
    };
    expect(await page(never)).toEqual({ ok: false, refusal: { notice: 'locked' } });
    expect(left).toEqual(['/?notice=locked']);
    expect(noticeOfQuery(new URLSearchParams('notice=locked'), storage)).toBe('This world is open in another tab');
    expect(requests).toEqual([{ name: 'wi10.world.w1', signal: true }]);
    expect([opens, kv.opCount - ops]).toEqual([0, 0]);
    await vi.waitFor(() => expect(types).toEqual([]));
    // The same page with the lock granted reads the world and posts its `load`.
    const r = await page(free.locks);
    expect(r.ok).toBe(true);
    expect(opens).toBe(1);
    await vi.waitFor(() => expect(types).toEqual(['load']));
    if (r.ok) r.opened.lock.release();
    sim.dispose();
  });

  test('without Web Locks (an insecure context\'s `navigator.locks` undefined) the open is refused as saving not available, nothing read', async () => {
    const { kv } = await created();
    const ops = kv.opCount;
    const r = await openSavedWorld({ locks: null, open: () => Promise.resolve(kv), db: 'wi10', id: ID, bounds: STATE_BOUNDS, random });
    expect(r).toEqual(unreadable('Saving is not available in this browser window'));
    expect(kv.opCount).toBe(ops);
  });

  test('`readSavedWorld` of a created world → ok with `newState`\'s defaults and `notices` `[]`', async () => {
    const { saves } = await created();
    const r = await readSavedWorld(saves, ID, STATE_BOUNDS);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.world).toEqual(record());
    expect(r.state).toEqual(newState(ID, STATE_BOUNDS));
    // A new world has no `history` record: none, and no notice (it is not an unreadable one).
    expect(r.history).toEqual({ worldId: ID, done: [], undone: [] });
    expect(r.notices).toEqual([]);
    const p = loadParams(record());
    expect(p.ok && r.params).toEqual(p.ok ? p.value : null);
  });

  test('a missing record → `{ok: false}`', async () => {
    const { saves } = await created();
    const r = await readSavedWorld(saves, 'nope', STATE_BOUNDS);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toBe('no saved world has this id');
  });

  test('a record `parseWorldRecord` refuses → `{ok: false}` with its reason', async () => {
    const { kv, saves } = await created();
    const bad = { ...record(), seed: [1] };
    await put(kv, 'worlds', bad);
    const r = await readSavedWorld(saves, ID, STATE_BOUNDS);
    const parsed = parseWorldRecord(bad);
    expect(parsed.ok).toBe(false);
    expect(r).toEqual({ ok: false, reason: parsed.ok ? '' : parsed.reason });
    expect(r.ok ? '' : r.reason).toContain('seed');
  });

  test('a record a newer build saved → `{ok: false}`, its reason says so; any other refusal of its params names the issue', async () => {
    const { kv, saves } = await created();
    await put(kv, 'worlds', record({ schemaVersion: SCHEMA_VERSION + 1 }));
    expect(await readSavedWorld(saves, ID, STATE_BOUNDS)).toEqual({ ok: false, reason: 'made by a newer version of world-imaginer-voxel' });
    await put(kv, 'worlds', record({ schemaVersion: 0 }));
    expect(await readSavedWorld(saves, ID, STATE_BOUNDS)).toEqual({ ok: false, reason: 'invalid params (<root> MIGRATION_FAILED)' });
  });

  test('a state `\'garbage\'` → the reset notice and defaults; a history `7` → the history notice and none', async () => {
    const { kv, saves } = await created();
    await put(kv, 'state', 'garbage');
    await put(kv, 'history', 7);
    const r = await readSavedWorld(saves, ID, STATE_BOUNDS);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.state).toEqual(newState(ID, STATE_BOUNDS));
    expect(r.history).toEqual({ worldId: ID, done: [], undone: [] });
    expect(r.notices).toEqual([STATE_RESET_NOTICE, HISTORY_RESET_NOTICE]);
    expect(STATE_RESET_NOTICE).toBe('This world\'s position, time, hotbar and places could not be read and were reset');
    expect(HISTORY_RESET_NOTICE).toBe('This world\'s undo history could not be read');
  });

  test('a permuted `stateTable`: the history\'s values remapped', async () => {
    const { kv, saves } = await created({ stateTable: permuted() });
    const history: HistoryRecord = {
      worldId: ID,
      done: [{ edits: [{ x: 1, y: 64, z: 2, before: NO_VALUE, after: 1 << 8 }, { x: 1, y: 65, z: 2, before: (2 << 8) | 3, after: 0 }] }],
      undone: [{ edits: [{ x: -5, y: 70, z: 9, before: 0, after: 2 << 8 }] }],
    };
    await put(kv, 'history', history);
    const r = await readSavedWorld(saves, ID, STATE_BOUNDS);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.history).toEqual({
      worldId: ID,
      done: [{ edits: [{ x: 1, y: 64, z: 2, before: NO_VALUE, after: 2 << 8 }, { x: 1, y: 65, z: 2, before: (1 << 8) | 3, after: 0 }] }],
      undone: [{ edits: [{ x: -5, y: 70, z: 9, before: 0, after: 1 << 8 }] }],
    });
    expect(r.notices).toEqual([]);
    // Today's table: the values as stored.
    await put(kv, 'worlds', record());
    const same = await readSavedWorld(saves, ID, STATE_BOUNDS);
    expect(same.ok && same.history).toEqual(history);
  });

  test('params a tree validator refuses (`openSavedSession(…).initNotice` set) → not opened: the reason in sessionStorage and `/?notice=unreadable`; nothing written, no `load` posted', async () => {
    const tree = densityTree();
    tree['root'].b.x = { op: 'bogus' };
    const params = fixture().params;
    const { kv } = await created({ params: { ...params, density: { ...(params['density'] as JsonObject), defs: tree } } });
    const before = everything(kv);
    const ops = kv.opCount;
    const r = await openSavedWorld({ locks: free.locks, open: () => Promise.resolve(kv), db: 'wi10', id: ID, bounds: STATE_BOUNDS, random });
    const reason = 'invalid patch (density.defs.root.b.x UNKNOWN_OP); opened the default profile with no changes';
    expect(r).toEqual(unreadable(reason));
    if (!r.ok) {
      const { left, storage } = refused(r.refusal);
      expect(left).toEqual(['/?notice=unreadable']);
      expect(storage.map.get(REFUSAL_REASON_KEY)).toBe(reason);
      expect(noticeOfQuery(new URLSearchParams('notice=unreadable'), storage)).toBe(`This world could not be opened: ${reason}`);
    }
    // Only an opened world carries the `load` the page posts after the attach.
    expect('opened' in r).toBe(false);
    expect(everything(kv)).toEqual(before);
    expect(kv.opCount).toBe(ops);
    // The refusal closed the page's connection and released the world's lock.
    expect((await put(kv, 'state', 'x')).status).toBe('closed');
    await jobs();
    expect(free.held()).toBe(0);
  });

  test('a missing or refused record and an opener that rejects or throws → not opened (`/?notice=unreadable` with the reason), nothing written (ruling P6)', async () => {
    const { kv } = await created();
    const before = everything(kv);
    const open = (id: string, o: () => Promise<KV>) => openSavedWorld({ locks: free.locks, open: o, db: 'wi10', id, bounds: STATE_BOUNDS, random });
    const missing = await open('nope', () => Promise.resolve(kv));
    expect(missing).toEqual(unreadable('no saved world has this id'));
    if (!missing.ok) {
      const { left, storage } = refused(missing.refusal);
      expect(left).toEqual(['/?notice=unreadable']);
      expect(storage.map.get(REFUSAL_REASON_KEY)).toBe('no saved world has this id');
    }
    expect(everything(kv)).toEqual(before);
    const storage = unreadable('Saving is not available in this browser window');
    expect(await open(ID, () => Promise.reject(new Error('blocked')))).toEqual(storage);
    expect(await open(ID, () => { throw new ReferenceError('indexedDB is not defined'); })).toEqual(storage);
    // Each refusal released the world's lock.
    await jobs();
    expect(free.held()).toBe(0);
  });

  test('a `?world=` page whose storage cannot open takes the `/?notice=unreadable` redirect, the menu saying `This world could not be opened: Saving is not available in this browser window` (D14; ruling P37)', async () => {
    const { kv } = await created();
    const before = everything(kv);
    const r = await openSavedWorld({ locks: free.locks, open: () => Promise.reject(new DOMException('denied', 'SecurityError')), db: 'wi10', id: ID, bounds: STATE_BOUNDS, random });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    const { left, storage } = refused(r.refusal);
    expect(left).toEqual(['/?notice=unreadable']);
    expect(noticeOfQuery(new URLSearchParams('notice=unreadable'), storage)).toBe('This world could not be opened: Saving is not available in this browser window');
    expect(everything(kv)).toEqual(before);
    await jobs();
    expect(free.held()).toBe(0);
  });

  test('an opened world: its session from the record, the `load` the page posts and the kept record', async () => {
    const { kv } = await created();
    await put(kv, 'state', { ...newState(ID, STATE_BOUNDS), flushSeq: 4, updated: 9_000 });
    const r = await openSavedWorld({ locks: free.locks, open: () => Promise.resolve(kv), db: 'wi10', id: ID, bounds: STATE_BOUNDS, random });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const o = r.opened;
    expect(o.kv).toBe(kv);
    expect([o.session.initNotice, o.session.state.seedText, o.session.state.profile]).toEqual([null, 'hello', 'default']);
    // The session's params are the record's (`loadParams`): today's genKey for the record's seed is its stored one.
    const p = loadParams(record());
    expect(p.ok && o.session.state.params).toEqual(p.ok ? p.value : null);
    expect(hex64(genKey([1, 2], stageHashes(o.session.state.params)))).toBe(key);
    expect(o.load).toEqual({ db: 'wi10', worldId: ID, flushSeq: 4, genKey: key, updated: 9_000, stateTable: todayStateTable(), rewrite: { world: currentSchema(record()), history: null }, fluidSim: false, lavaSim: false });
    // The fixture is at schema 2: the open writes it at 9 (SP7e spec §12.1).
    expect(o.load.rewrite!.world.schemaVersion).toBe(9);
    // A record without `fluidSim` and `lavaSim` is an old save's (SP7c D38, SP7e §12.3): the kept record carries both from the open.
    expect(o.kept).toEqual({ ...currentSchema(record()), fluidSim: 1, lavaSim: 1 });
    expect(o.notices).toEqual([]);
    // The opened world holds its lock until the page releases it (§3.5).
    await jobs();
    expect(free.held()).toBe(1);
    o.lock.release();
    await jobs();
    expect(free.held()).toBe(0);
  });

  test('a saved world\'s session is not writable after the open; an unsaved world\'s is (SP5b spec §3.6, D10, D25; ruling P29)', async () => {
    const { kv } = await created();
    const r = await openSavedWorld({ locks: free.locks, open: () => Promise.resolve(kv), db: 'wi10', id: ID, bounds: STATE_BOUNDS, random });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const s = r.opened.session;
    const opened = s.state;
    expect(s.writable).toBe(false);
    // The modification mode is off at the open: a terrain change changes nothing.
    s.setSeedText('77');
    expect(s.state).toBe(opened);
    r.opened.lock.release();
    // An unsaved world's session (run()'s `openMapSession`) edits live.
    const unsaved = openMapSession(DEFAULT_MAP_STATE, random);
    expect(unsaved.writable).toBe(true);
    expect(unsaved.setSeedText('77').seedText).toBe('77');
  });

  test('after a permuted-table open, the kept record\'s `stateTable` equals `todayStateTable()`', async () => {
    const { kv } = await created({ stateTable: permuted() });
    const history: HistoryRecord = { worldId: ID, done: [{ edits: [{ x: 0, y: 64, z: 0, before: NO_VALUE, after: 1 << 8 }] }], undone: [] };
    await put(kv, 'history', history);
    const r = await openSavedWorld({ locks: free.locks, open: () => Promise.resolve(kv), db: 'wi10', id: ID, bounds: STATE_BOUNDS, random });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const { kept, load } = r.opened;
    expect(kept.stateTable).toEqual(todayStateTable());
    expect(kept).toEqual({ ...currentSchema(record()), stateTable: todayStateTable(), fluidSim: 1, lavaSim: 1 });
    // The sim reads the stored ids through the stored table and writes today's record and the remapped history (D22).
    expect(load.stateTable).toEqual(permuted());
    // The history as a whole write (SP5c spec §5): every step under the id the page keeps for it, all stored by the rewrite.
    expect(load.rewrite).toEqual({ world: kept, history: { worldId: ID, done: [0], undone: [], steps: [{ id: 0, edits: [{ x: 0, y: 64, z: 0, before: NO_VALUE, after: 2 << 8 }] }] } });
    expect(r.opened.history).toEqual(writeRecord(load.rewrite!.history!));
    expect(r.opened.historyIds.of.get(r.opened.history.done[0]!)).toBe(0);
    expect([...r.opened.historyIds.stored]).toEqual([0]);
  });

  test('`openRequest`: an equal table at today\'s schema → no rewrite; a prefix → today\'s record and no history; another → both; each rewrite at 9 with migrated params', () => {
    const state = { ...newState(ID, STATE_BOUNDS), flushSeq: 2, updated: 5 };
    const history: HistoryRecord = { worldId: ID, done: [], undone: [] };
    const today = currentSchema(record());
    const equal = openRequest('db', today, state, history);
    expect(equal.load.rewrite).toBeNull();
    expect(equal.kept).toEqual({ ...today, fluidSim: 1, lavaSim: 1 });
    // A prefix rewrite writes `worlds` alone: it keeps the stored `fluidSim` (none), which the next flush writes with
    // the migrated entries (SP7c D38); a non-prefix one re-encodes every column, migrated, in the same transaction.
    const prefix = openRequest('db', record({ stateTable: todayStateTable().slice(0, -1) }), state, history);
    expect(prefix.load.rewrite).toEqual({ world: today, history: null });
    expect(prefix.kept).toEqual({ ...today, fluidSim: 1, lavaSim: 1 });
    const other = openRequest('db', record({ stateTable: permuted() }), state, history);
    expect(other.load.rewrite).toEqual({ world: { ...today, fluidSim: 1, lavaSim: 1 }, history: { ...history, steps: [] } });
    expect(other.load).toMatchObject({ db: 'db', worldId: ID, flushSeq: 2, updated: 5, genKey: key, stateTable: permuted() });
    // The fixture's schema 2 params through every step (SP7e spec §12.1).
    const m = migrate(record().params, record().schemaVersion);
    expect(m.ok).toBe(true);
    if (!m.ok) return;
    expect(m.value).not.toEqual(record().params);
    for (const { load } of [prefix, other]) expect([load.rewrite!.world.schemaVersion, load.rewrite!.world.params]).toEqual([9, m.value]);
  });

  describe('the schema number at the open (SP7e spec §12.1)', () => {
    const state = newState(ID, STATE_BOUNDS);
    const history: HistoryRecord = { worldId: ID, done: [], undone: [] };
    /** A world SP7f saved: today's table, number 6. */
    const stored = record({ schemaVersion: 6, fluidSim: 1 });
    /** A world SP7e saved: number 7. */
    const sp7e: WorldRecord = { ...currentSchema(record({ fluidSim: 1, lavaSim: 1 })), schemaVersion: 7 };
    /** A world SP8a saved: number 8. */
    const sp8a: WorldRecord = { ...sp7e, schemaVersion: 8 };

    test.each([['6', stored], ['7', sp7e], ['8', sp8a]])('an equal table at number %s is written at the open, with 9', (_number, world) => {
      const { load, kept } = openRequest('wi10', world, state, history);
      expect(load.rewrite).toEqual({ world: { ...world, schemaVersion: 9 }, history: null });
      expect(kept.schemaVersion).toBe(9);
      expect(openRequest('wi10', load.rewrite!.world, state, history).load.rewrite).toBeNull();
    });

    test.each([
      ['SP7e saved, its table without SP8a\'s five states and SP8b1\'s 14', sp7e, 66],
      ['SP8a saved, its table without SP8b1\'s 14 states', sp8a, 71],
    ])('a world %s, opens with its params and genKey as they were', (_what, saved, states) => {
      const old = { ...saved, stateTable: todayStateTable().slice(0, states) };
      const { load, kept } = openRequest('wi10', old, state, history);
      expect(load.rewrite).toEqual({ world: { ...old, schemaVersion: 9, stateTable: todayStateTable() }, history: null });
      expect([load.genKey, kept.params]).toEqual([old.genKey, old.params]);
      const params = loadParams(kept);
      expect(params).toEqual(loadParams(old));
      expect(params.ok && olderGenerator(kept, params.value)).toBe(false);
    });

    test('a rewrite for the number alone keeps the stored `fluidSim`, missing included: the columns of a save from before SP7c are still to migrate', () => {
      const old = record({ schemaVersion: 6 });
      const { load, kept } = openRequest('wi10', old, state, history);
      expect('fluidSim' in load.rewrite!.world).toBe(false);
      expect([load.fluidSim, kept.fluidSim]).toEqual([false, 1]);
      expect(openRequest('wi10', load.rewrite!.world, state, history).load.fluidSim).toBe(false);
      expect(openRequest('wi10', stored, state, history).load.rewrite!.world.fluidSim).toBe(1);
    });

    test.each([6, 7, 8])('a reader whose current version is %i refuses the opened record', (current) => {
      const w = openRequest('wi10', stored, state, history).load.rewrite!.world;
      const r = migrate(w.params, w.schemaVersion, MIGRATIONS.slice(0, current - 1));
      expect(r.ok ? null : r.issues[0]!.message).toBe(`cannot migrate from version 9 (current ${current})`);
    });

    test.each([
      [7, 'SP8a', sp7e, 'oak_leaves'],
      [8, 'SP8b1', sp8a, 'coal_ore'],
    ] as const)('a page at schema %i, a build from before %s, refuses the opened world and leaves the store as it was; it opens one of its own number', async (version, _sp, own, block) => {
      const { kv } = await created(openRequest('wi10', own, state, history).load.rewrite!.world);
      const unknown = { sy: Uint8Array.of(8), idx: Uint16Array.of(77), value: Uint32Array.of(REGISTRY.parseStateKey(block) << 8) };
      expect((await kv.write([{ op: 'put', store: 'diffs', key: [ID, colKey(0, 0)], value: encodeColumnDiff(unknown, [0, 0]) }])).status).toBe('complete');
      const before = everything(kv);
      const write = vi.spyOn(kv, 'write');
      vi.resetModules();
      vi.doMock('../../src/core/params/migrate', async (original) => readerAt(version, await original()));
      try {
        const old = await import('../../src/ui/world/worldPage');
        const open = (store: MemoryKV) => old.openSavedWorld({ locks: free.locks, open: () => Promise.resolve(store), db: 'wi10', id: ID, bounds: STATE_BOUNDS, random });
        expect(await open(kv)).toEqual(unreadable('made by a newer version of world-imaginer-voxel'));
        expect(write).not.toHaveBeenCalled();
        expect(everything(kv)).toEqual(before);
        await jobs();
        expect(free.held()).toBe(0);
        const r = await open((await created(own)).kv);
        expect(r.ok && r.opened.kept.schemaVersion).toBe(version);
        if (r.ok) r.opened.lock.release();
      } finally {
        vi.doUnmock('../../src/core/params/migrate');
        vi.resetModules();
      }
    });

    test('the sim writes the number before it answers `loaded`, and touches no column', async () => {
      const kv = createMemoryKV();
      expect((await createSaves(kv).create(stored, state)).status).toBe('complete');
      const entry = { sy: Uint8Array.of(8), idx: Uint16Array.of(77), value: Uint32Array.of(STONE << 8) };
      expect((await kv.write([{ op: 'put', store: 'diffs', key: [ID, colKey(0, 0)], value: encodeColumnDiff(entry, [0, 0]) }])).status).toBe('complete');
      const diffs = kv.dump('diffs');
      const got: unknown[] = [];
      createSimHandler({ openKV: async () => kv }).handle({ type: 'load', id: 1, ...openRequest('wi10', stored, state, history).load }, (m) => got.push(m.msg));
      await vi.waitFor(() => expect(got).toHaveLength(1));
      expect(got[0]).toMatchObject({ type: 'loaded', entries: 1 });
      expect(kv.dump('worlds')).toEqual([[ID, currentSchema(stored)]]);
      expect(kv.dump('diffs')).toEqual(diffs);
    });
  });

  test('`openRequest` of a record without `fluidSim` gives `load.fluidSim` false and `kept.fluidSim` 1; with it, true (SP7c §8.2, D38)', () => {
    const state = { ...newState(ID, STATE_BOUNDS), flushSeq: 2, updated: 5 };
    const history: HistoryRecord = { worldId: ID, done: [], undone: [] };
    const old = openRequest('db', record(), state, history);
    expect([old.load.fluidSim, old.kept.fluidSim]).toEqual([false, 1]);
    const marked = openRequest('db', record({ fluidSim: 1 }), state, history);
    expect([marked.load.fluidSim, marked.kept.fluidSim]).toEqual([true, 1]);
    expect(marked.kept).toEqual({ ...currentSchema(record({ fluidSim: 1 })), lavaSim: 1 });
    // A prefix rewrite of a marked world keeps its mark.
    expect(openRequest('db', record({ fluidSim: 1, stateTable: todayStateTable().slice(0, -1) }), state, history).load.rewrite?.world).toEqual(currentSchema(record({ fluidSim: 1 })));
  });

  test('`openRequest` of a record without `lavaSim`: `load.lavaSim` false, the kept record 1, and a rewrite of `worlds` alone does not carry it; with it, true (SP7e §12.3)', () => {
    const state = { ...newState(ID, STATE_BOUNDS), flushSeq: 2, updated: 5 };
    const history: HistoryRecord = { worldId: ID, done: [], undone: [] };
    // A world SP7f saved: at the number 6, and with a prefix of today's table.
    for (const stored of [record({ schemaVersion: 6, fluidSim: 1 }), record({ fluidSim: 1, stateTable: todayStateTable().slice(0, -1) })]) {
      const { load, kept } = openRequest('db', stored, state, history);
      expect([load.fluidSim, load.lavaSim, kept.fluidSim, kept.lavaSim]).toEqual([true, false, 1, 1]);
      expect(load.rewrite!.world.fluidSim).toBe(1);
      expect('lavaSim' in load.rewrite!.world, 'a tab closed before the first flush migrates again').toBe(false);
      expect(openRequest('db', load.rewrite!.world, state, history).load.lavaSim).toBe(false);
    }
    // Another table: every column is re-encoded, migrated, in the rewrite's transaction, so its record carries it.
    expect(openRequest('db', record({ fluidSim: 1, stateTable: permuted() }), state, history).load.rewrite!.world.lavaSim).toBe(1);
    const marked = openRequest('db', currentSchema(record({ fluidSim: 1, lavaSim: 1 })), state, history);
    expect([marked.load.lavaSim, marked.load.rewrite]).toEqual([true, null]);
    expect(marked.kept).toEqual(currentSchema(record({ fluidSim: 1, lavaSim: 1 })));
  });

  test('an old save\'s history values gain bit 7 and its `stored` set is empty; an old bucket step (`after` `0x90` now) still undoes against the migrated entry (SP7c §6.5, §8.2, D38)', async () => {
    const { kv } = await created();
    // The old save: a bucket step (no entry → a water source, bit 7 clear) and a stone step, stored step by step (wi10
    // v2), and the bucket's entry in its column.
    const [x, y, z] = [3, 70, 5];
    const bucket = (AIR << 8) | WATER_SOURCE;
    const stone = { edits: [{ x: 4, y: 70, z: 5, before: NO_VALUE, after: STONE << 8 }] };
    const stored: HistoryRecord = { worldId: ID, done: [{ edits: [{ x, y, z, before: NO_VALUE, after: bucket }] }, stone], undone: [] };
    expect((await kv.write(historyOps(ID, wholeWrite(stored)))).status).toBe('complete');
    const entry = { sy: Uint8Array.of((y + 64) >> 4), idx: Uint16Array.of((((y + 64) & 15) << 8) | ((z & 15) << 4) | (x & 15)), value: Uint32Array.of(bucket) };
    expect((await kv.write([{ op: 'put', store: 'diffs', key: [ID, colKey(0, 0)], value: encodeColumnDiff(entry, [0, 0]) }])).status).toBe('complete');
    const r = await openSavedWorld({ locks: free.locks, open: () => Promise.resolve(kv), db: 'wi10', id: ID, bounds: STATE_BOUNDS, random });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const o = r.opened;
    expect(o.load.fluidSim).toBe(false);
    expect(o.history.done).toEqual([{ edits: [{ x, y, z, before: NO_VALUE, after: bucket | FLUID_FINITE }] }, stone]);
    // Each step keeps its id; none counts as stored (the plan), so the first flush writes every step whole.
    expect(o.history.done.map((s) => o.historyIds.of.get(s))).toEqual([0, 1]);
    expect([...o.historyIds.stored]).toEqual([]);
    expect(createStepIds(o.historyIds).write(ID, o.history.done, o.history.undone, false).steps.map((s) => s.id)).toEqual([0, 1]);
    // The sim's load of the same save migrates the entry to the same value.
    const handler = createSimHandler({ openKV: async () => kv });
    const got: unknown[] = [];
    handler.handle({ type: 'load', id: 1, ...o.load }, (m) => got.push(m.msg));
    await vi.waitFor(() => expect(got).toHaveLength(1));
    handler.handle({ type: 'diff', id: 2, cx: 0, cz: 0 }, (m) => got.push(m.msg));
    const migrated = (got[1] as { value: Uint32Array }).value[0];
    expect(migrated).toBe(bucket | FLUID_FINITE);
    // Undo of the stone, then of the bucket: the bucket's revert expects the migrated entry, which the world holds.
    const world = new Map([[`${x},${y},${z}`, migrated!], ['4,70,5', STONE << 8]]);
    const posted: Edit[][] = [];
    const post = (edits: readonly Edit[]): Promise<EditOutcome> => {
      posted.push([...edits]);
      const ok = edits.every((e) => world.get(`${e.x},${e.y},${e.z}`) === e.expect);
      return Promise.resolve(ok
        ? { ok: true, prev: Uint32Array.from(edits, (e) => e.expect), next: new Uint32Array(edits.length).fill(NO_ENTRY), gathered: new Int32Array(0), gatheredPrev: new Uint32Array(0), gatheredNext: new Uint32Array(0), takenFluid: 0, takenEighths: 0 }
        : { ok: false, why: 'changed' });
    };
    const history = createBlockHistory({ post, read: () => AIR << 8, generated: () => -1, pending: () => false, settled: () => Promise.resolve(), notices: { show() {} } });
    history.restore(o.history.done, o.history.undone);
    history.undo();
    await history.drained();
    history.undo();
    await history.drained();
    expect(posted.at(-1)).toEqual([{ x, y, z, op: 'revert', value: 0, expect: bucket | FLUID_FINITE }]);
    expect([history.size, history.redoSize], 'both undone: none refused').toEqual([0, 2]);
    o.lock.release();
  });

  test('a new world\'s record carries `fluidSim: 1` and `lavaSim: 1` (SP7c §8.2, D38; SP7e §12.3)', async () => {
    const session = openMapSession(DEFAULT_MAP_STATE, random);
    const w = newWorldRecord('n1', 'New', session.state, 1);
    expect([w.fluidSim, w.lavaSim]).toEqual([1, 1]);
    expect(parseWorldRecord(w)).toEqual({ ok: true, world: w });
    // Opened, it is never migrated: its `load` carries both true and the kept record is the record.
    const kv = createMemoryKV();
    expect((await createSaves(kv).create(w, newState('n1', STATE_BOUNDS))).status).toBe('complete');
    const r = await openSavedWorld({ locks: free.locks, open: () => Promise.resolve(kv), db: 'wi10', id: 'n1', bounds: STATE_BOUNDS, random });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect([r.opened.load.fluidSim, r.opened.load.lavaSim, r.opened.kept]).toEqual([true, true, w]);
    r.opened.lock.release();
    // The enter bench's world is a `newWorldRecord` too (the menu's Create: `worldsMenu.test.ts`).
    expect(readFileSync(new URL('../../src/ui/world/bench.ts', import.meta.url), 'utf8')).toContain('newWorldRecord(crypto.randomUUID(), \'Enter bench\', session, Date.now())');
  });

  test('an enter bench\'s load (`?enterBench=1`) is refused in place, on the failure panel, so the bench records the error; the page hands every refusal to `refuseOpen` and leaves with `location.replace`', () => {
    const left: string[] = [];
    const failed: string[] = [];
    const storage = sessionStore();
    const o = { enterBench: true, storage, leave: (url: string) => left.push(url), fail: (t: string) => failed.push(t) };
    refuseOpen({ notice: 'locked' }, o);
    refuseOpen({ notice: 'unreadable', reason: 'no saved world has this id' }, o);
    expect(failed).toEqual(['This world is open in another tab', 'This world could not be opened: no saved world has this id']);
    expect([left, storage.map.size]).toEqual([[], 0]);
    const src = readFileSync(new URL('../../src/ui/world/worldPage.ts', import.meta.url), 'utf8');
    const run = src.slice(src.indexOf('const r = await openSavedWorld('), src.indexOf('saved = r.opened;'));
    expect(run).toMatch(/if \(!r\.ok\) \{\n\s+refuseOpen\(r\.refusal, \{\n\s+enterBench: q\.enterBench,\n\s+storage: sessionStorageOrNull\(\),/);
    expect(run).toMatch(/location\.replace\(url\);/);
    expect(run).toMatch(/fail: \(text\) => fail\(text, null\),/);
  });
});

describe('a world from an older generator (SP5b spec §3.4 step 4, §3.6, D8)', () => {
  const FIXTURE = new URL('../fixtures/sp5bWorldParams.json', import.meta.url);
  const fixture = (): { schemaVersion: number; params: JsonObject } =>
    JSON.parse(readFileSync(FIXTURE, 'utf8')) as { schemaVersion: number; params: JsonObject };
  const loaded = (() => {
    const p = loadParams({ ...fixture(), profile: 'default' });
    if (!p.ok) throw new Error('fixture');
    return p.value;
  })();
  /** Today's genKey and paramsHash for the record's seed and params (what the first configure's `ReadyMsg` carries). */
  const today = hex64(genKey([1, 2], stageHashes(loaded)));
  const todayHash = hex64(paramsHash(loaded));
  const STALE = 'ffffffffffffffff';
  const ID = 'w1';
  /** A world with both fluid fields, so the older-generator cases see no old-save migration (SP7c D38, SP7e §12.3). */
  const record = (over: Partial<WorldRecord> = {}): WorldRecord => ({
    id: ID, name: 'My world', seedText: 'hello', seed: [1, 2], profile: 'default', params: fixture().params,
    schemaVersion: fixture().schemaVersion, paramsHash: '0123456789abcdef', generatorVersion: 4, genKey: STALE,
    stateTable: todayStateTable(), created: 1_000, backupOf: null, fluidSim: 1, lavaSim: 1, ...over,
  });
  /** The same world saved before SP7c: neither field. */
  const oldRecord = (over: Partial<WorldRecord> = {}): WorldRecord => {
    const r = record(over);
    delete r.fluidSim;
    delete r.lavaSim;
    return r;
  };
  const locks: LockManagerLike = { request: (_name, _o, cb) => Promise.resolve().then(() => cb({})) };
  const SRC = (): string => readFileSync(new URL('../../src/ui/world/worldPage.ts', import.meta.url), 'utf8');

  /**
   * The saved world's page from the open to the reveal, as `run()` composes it: `openSavedWorld` over a MemoryKV holding
   * `world`, the sim (the real handler, in process) loaded, `openOlderGenerator` with today's genKey as the first
   * configure's `ReadyMsg` carries it, the autosave (its timer's tick driven by the test), and `revealOlderGenerator`;
   * an old save's (no `fluidSim` or no `lavaSim`) `record` after the load and its change at the reveal. `cols` are stored
   * as the world's `diffs` first, and `history`'s steps one by one (wi10 v2). `types` lists every message the sim receives.
   */
  async function openPage(world: WorldRecord, cols: ReadonlyArray<readonly [key: number, bytes: Uint8Array]> = [], history: HistoryRecord | null = null) {
    const kv = createMemoryKV();
    expect((await createSaves(kv).create(world, newState(ID, STATE_BOUNDS))).status).toBe('complete');
    if (cols.length > 0) expect((await kv.write(cols.map(([key, bytes]) => ({ op: 'put' as const, store: 'diffs' as const, key: [ID, key], value: bytes })))).status).toBe('complete');
    if (history !== null) expect((await kv.write(historyOps(ID, wholeWrite(history)))).status).toBe('complete');
    const r = await openSavedWorld({ locks, open: () => Promise.resolve(kv), db: 'wi10', id: ID, bounds: STATE_BOUNDS, random: () => [7, 7] });
    if (!r.ok) throw new Error('not opened');
    const opened = r.opened;
    const types: string[] = [];
    const handler = createSimHandler({ openKV: async () => kv });
    const failures: Error[] = [];
    const sim = createSimClient(() => inProcessSimWorker({
      ...handler,
      handle(msg, post) {
        types.push((msg as { type: string }).type);
        handler.handle(msg, post);
      },
    }, () => 0), { onFailure: (e) => { failures.push(e); } });
    expect((await sim.load(opened.load)).type).toBe('loaded');
    const generator = openOlderGenerator({ kept: opened.kept, readyGenKey: today, sim });
    if ((!opened.load.fluidSim || !opened.load.lavaSim) && !generator.older) sim.record(generator.kept);
    const results: FlushedMsg[] = [];
    const autosave = createPageAutosave({
      worldId: ID,
      fly: { x: 0.5, y: 100, z: 0.5, yaw: 0, pitch: 0, mode: 'fly', speed: SPEED_DEFAULT },
      frame: { t: 0.5 },
      speedIndex: () => 0,
      storedTime: null,
      hotbar: () => opened.state.hotbar,
      // The history as opened (restored, never moved here), its ids, and an old save's migrated history owed (D38).
      blockHistory: { snapshot: () => ({ done: opened.history.done.slice(), undone: opened.history.undone.slice() }), version: 0 },
      historyIds: opened.historyIds,
      historyOwed: opened.historyOwed,
      sim,
      settled: () => Promise.resolve(),
      editsSince: () => 0,
      now: () => 1_700_000_000_000,
      clock: {
        now: () => performance.now(),
        setInterval: () => 0,
        clearInterval: () => {},
        setTimeout: (f, ms) => setTimeout(f, ms) as unknown as number,
        clearTimeout: (id) => clearTimeout(id),
      },
      events: { on: () => () => {}, hidden: () => false },
      onResult: (res) => { results.push(res); },
    });
    const shown: Array<[string, unknown]> = [];
    revealOlderGenerator(generator, { notices: { show: (text, o) => { shown.push([text, o]); } }, autosave });
    if (!opened.load.fluidSim || !opened.load.lavaSim) autosave.markChanged();
    return {
      kv, opened, generator, autosave, results, shown, types, failures,
      close() {
        autosave.dispose();
        sim.dispose();
        opened.lock.release();
      },
    };
  }

  test('D8\'s notice text and its 8 s', () => {
    expect(OLDER_GENERATOR_NOTICE).toBe('This world was made with an earlier generator version; it opens with today\'s terrain and your blocks stay at their coordinates.');
    expect(OLDER_GENERATOR_NOTICE_MS).toBe(8000);
  });

  test('`olderGeneratorRecord`: an equal genKey → null; another → the kept record with today\'s genKey, `GENERATOR_VERSION` and the params\' `paramsHash`', () => {
    expect(olderGeneratorRecord(record({ genKey: today }), today)).toBeNull();
    expect(olderGeneratorRecord(currentSchema(record()), today)).toEqual(currentSchema(record({ genKey: today, generatorVersion: GENERATOR_VERSION, paramsHash: todayHash })));
  });

  test('`olderGeneratorRecord` of a kept record at 5: 9, with migrated params (SP7e spec §12.1)', () => {
    // The GV9 default surface tree, which 5 → 6 maps to today's.
    const params = { ...fixture().params, surface: { ...(fixture().params['surface'] as JsonObject), rules: gv9SurfaceTrees().default as JsonObject } };
    const kept = record({ schemaVersion: 5, params });
    const m = migrate(params, 5);
    if (!m.ok) throw new Error('fixture');
    expect(m.value).not.toEqual(params);
    const sent = olderGeneratorRecord(kept, today)!;
    expect([sent.schemaVersion, sent.genKey]).toEqual([9, today]);
    expect(sent.params).toEqual(m.value);
  });

  test('a stored genKey ≠ today\'s → the notice once (8 s), one `record` with today\'s genKey and version, posted with the next tick', async () => {
    const p = await openPage(record());
    expect(p.generator.older).toBe(true);
    expect(p.shown).toEqual([[OLDER_GENERATOR_NOTICE, { kind: 'info', timeoutMs: OLDER_GENERATOR_NOTICE_MS }]]);
    await vi.waitFor(() => expect(p.types.filter((t) => t === 'record')).toEqual(['record']));
    // Sent, not yet written: the stored record is the open's (the old one at today's schema) until a flush commits it.
    expect(p.kv.dump('worlds')).toEqual([[ID, currentSchema(record())]]);
    // The first tick after the reveal posts (the record counts as a change), and its flush writes the record.
    await p.autosave.tick();
    await vi.waitFor(() => expect(p.results.map((r) => r.ok)).toEqual([true]));
    expect(p.kv.dump('worlds')).toEqual([[ID, currentSchema(record({ genKey: today, generatorVersion: GENERATOR_VERSION, paramsHash: todayHash }))]]);
    // Nothing else changed: the next tick posts nothing, and no second `record` or notice follows.
    await p.autosave.tick();
    await new Promise((r) => setTimeout(r, 10));
    expect(p.types.filter((t) => t === 'flush' || t === 'record')).toEqual(['record', 'flush']);
    expect(p.shown).toHaveLength(1);
    expect(p.failures).toEqual([]);
    p.close();
  });

  test('equal → no notice, no `record`', async () => {
    const p = await openPage(record({ genKey: today, generatorVersion: GENERATOR_VERSION }));
    expect(p.generator).toEqual({ older: false, kept: p.opened.kept });
    expect(p.shown).toEqual([]);
    await p.autosave.tick();
    await new Promise((r) => setTimeout(r, 10));
    expect(p.types).toEqual(['load']);
    expect(p.results).toEqual([]);
    p.close();
  });

  test('after an older-generator open, the page\'s kept record carries today\'s genKey (and today\'s table after a rewrite)', async () => {
    const p = await openPage(record());
    expect(p.generator.kept).toEqual(currentSchema(record({ genKey: today, generatorVersion: GENERATOR_VERSION, paramsHash: todayHash })));
    p.close();
    const t = todayStateTable();
    [t[1], t[2]] = [t[2]!, t[1]!];
    const q = await openPage(record({ stateTable: t }));
    expect(q.generator.kept).toEqual(currentSchema(record({ genKey: today, generatorVersion: GENERATOR_VERSION, paramsHash: todayHash, stateTable: todayStateTable() })));
    q.close();
  });

  test('the page wires it: the check after the load and the first configure, the notice and the change at the autosave\'s creation', () => {
    const src = SRC();
    expect(src).toMatch(/const firstReady = await workers\.configure\(session\.state\.seedText, session\.state\.params\);\n\s+await simAttached;\n\s+if \(state !== 'loading'\) return;\n(\s+\/\/.*\n)+\s+const generator = saved === null \? null : openOlderGenerator\(\{ kept: saved\.kept, readyGenKey: firstReady\.genKey, sim: simClient! \}\);/);
    expect(src).toMatch(/teardown\.push\(worldLock!\.onRelease\(\(\) => a\.dispose\(\)\)\);\n(\s+\/\/.*\n)*\s+revealOlderGenerator\(generator!, \{ notices, autosave: a \}\);/);
    // An old save (SP7c D38): its record right after the generator check, its change right after the notice's.
    expect(src).toMatch(/openOlderGenerator\(\{ kept: saved\.kept, readyGenKey: firstReady\.genKey, sim: simClient! \}\);\n(\s+\/\/.*\n)+\s+if \(saved !== null && \(!saved\.load\.fluidSim \|\| !saved\.load\.lavaSim\) && !generator!\.older\) simClient!\.record\(generator!\.kept\);/);
    expect(src).toMatch(/revealOlderGenerator\(generator!, \{ notices, autosave: a \}\);\n(\s+\/\/.*\n)+\s+if \(!opened\.load\.fluidSim \|\| !opened\.load\.lavaSim\) a\.markChanged\(\);/);
    // Its migrated history owed to the first flush (D38).
    expect(src).toMatch(/historyIds: opened\.historyIds,\n(\s+\/\/.*\n)*\s+historyOwed: opened\.historyOwed,\n\s+sim: simClient!,/);
  });

  test('an old save (no `fluidSim`): one `record` with `fluidSim: 1` after the load, written by the first tick\'s flush with the migrated entries in one transaction (SP7c §8.2, D38)', async () => {
    const bucket = (AIR << 8) | WATER_SOURCE;
    const entry = { sy: Uint8Array.of(8), idx: Uint16Array.of(77), value: Uint32Array.of(bucket) };
    const world = currentSchema(oldRecord({ genKey: today, generatorVersion: GENERATOR_VERSION }));
    const p = await openPage(world, [[colKey(0, 0), encodeColumnDiff(entry, [0, 0])]]);
    expect([p.opened.load.fluidSim, p.generator.older]).toEqual([false, false]);
    await vi.waitFor(() => expect(p.types.filter((t) => t === 'record')).toEqual(['record']));
    // Sent, not yet written: the stored record is the old one until a flush commits it.
    expect(p.kv.dump('worlds')).toEqual([[ID, world]]);
    const write = vi.spyOn(p.kv, 'write');
    await p.autosave.tick();
    await vi.waitFor(() => expect(p.results.map((r) => r.ok)).toEqual([true]));
    expect(write).toHaveBeenCalledTimes(1);
    const stores = write.mock.calls[0]![0].map((op) => `${op.op} ${op.store}`);
    expect(stores).toContain('put worlds');
    expect(stores).toContain('put diffs');
    expect(p.kv.dump('worlds')).toEqual([[ID, { ...world, fluidSim: 1, lavaSim: 1 }]]);
    const [[, bytes]] = p.kv.dump('diffs') as Array<[unknown, Uint8Array]>;
    expect([...decodeColumnDiff(bytes!, todayStateTable().length).diff.value]).toEqual([bucket | FLUID_FINITE]);
    expect(p.shown, 'no older-generator notice').toEqual([]);
    p.close();
  });

  test('a save without `lavaSim` alone: one `record` with it after the load, and the first tick\'s one transaction holds it, the small lava and the history, owed with no edit; reopened, nothing is left to do (SP7e §12.3)', async () => {
    const [x, y, z] = [3, 70, 5];
    const small = LAVA_SOURCE | FLUID_FINITE;
    const entry = { sy: Uint8Array.of((y + 64) >> 4), idx: Uint16Array.of((((y + 64) & 15) << 8) | ((z & 15) << 4) | (x & 15)), value: Uint32Array.of(LAVA_SOURCE) };
    const world = currentSchema(record({ genKey: today, generatorVersion: GENERATOR_VERSION }));
    delete world.lavaSim;
    const stored: HistoryRecord = { worldId: ID, done: [{ edits: [{ x, y, z, before: NO_VALUE, after: LAVA_SOURCE }], tool: 'paste' }], undone: [] };
    const p = await openPage(world, [[colKey(0, 0), encodeColumnDiff(entry, [0, 0])]], stored);
    expect([p.opened.load.fluidSim, p.opened.load.lavaSim, p.opened.historyOwed, p.generator.older]).toEqual([true, false, true, false]);
    await vi.waitFor(() => expect(p.types.filter((t) => t === 'record')).toEqual(['record']));
    expect(p.kv.dump('worlds')).toEqual([[ID, world]]);
    const write = vi.spyOn(p.kv, 'write');
    await p.autosave.tick();
    await vi.waitFor(() => expect(p.results.map((r) => r.ok)).toEqual([true]));
    expect(write).toHaveBeenCalledTimes(1);
    expect(p.kv.dump('worlds')).toEqual([[ID, { ...world, lavaSim: 1 }]]);
    const [[, bytes]] = p.kv.dump('diffs') as Array<[unknown, Uint8Array]>;
    expect([...decodeColumnDiff(bytes!, todayStateTable().length).diff.value]).toEqual([small]);
    expect(p.kv.dump('historySteps')).toEqual([[[ID, 0], { edits: [{ x, y, z, before: NO_VALUE, after: small }], tool: 'paste' }]]);
    p.close();
    const r = await openSavedWorld({ locks, open: () => Promise.resolve(p.kv), db: 'wi10', id: ID, bounds: STATE_BOUNDS, random: () => [7, 7] });
    if (!r.ok) throw new Error('not reopened');
    expect([r.opened.load.lavaSim, r.opened.historyOwed, r.opened.load.rewrite]).toEqual([true, false, null]);
    r.opened.lock.release();
  });

  test('an old save\'s migrated history is written by the first tick with no edit, beside `fluidSim: 1` and the migrated entries; reopened, the old bucket step undoes and redoes against the entry (SP7c §6.5, §8.2, D38)', async () => {
    const [x, y, z] = [3, 70, 5];
    const bucket = (AIR << 8) | WATER_SOURCE;
    const stone = { edits: [{ x: 4, y: 70, z: 5, before: NO_VALUE, after: STONE << 8 }] };
    const stored: HistoryRecord = { worldId: ID, done: [{ edits: [{ x, y, z, before: NO_VALUE, after: bucket }] }, stone], undone: [] };
    const entry = { sy: Uint8Array.of((y + 64) >> 4), idx: Uint16Array.of((((y + 64) & 15) << 8) | ((z & 15) << 4) | (x & 15)), value: Uint32Array.of(bucket) };
    const world = oldRecord({ genKey: today, generatorVersion: GENERATOR_VERSION });
    const q = await openPage(world, [[colKey(0, 0), encodeColumnDiff(entry, [0, 0])]], stored);
    const kv = q.kv;
    expect([q.opened.load.fluidSim, q.opened.historyOwed]).toEqual([false, true]);
    const write = vi.spyOn(kv, 'write');
    // The first tick, no edit and no history change: one transaction holds the record, the entries and every step.
    await q.autosave.tick();
    await vi.waitFor(() => expect(q.results.map((r) => r.ok)).toEqual([true]));
    expect(write).toHaveBeenCalledTimes(1);
    const ops = write.mock.calls[0]![0];
    const stores = ops.map((op) => `${op.op} ${op.store}`);
    expect(stores).toContain('put worlds');
    expect(stores).toContain('put diffs');
    expect(stores).toContain('put history');
    expect(kv.dump('historySteps')).toEqual([
      [[ID, 0], { edits: [{ x, y, z, before: NO_VALUE, after: bucket | FLUID_FINITE }] }],
      [[ID, 1], stone],
    ]);
    // Committed: the next tick posts nothing.
    await q.autosave.tick();
    await new Promise((r) => setTimeout(r, 10));
    expect(q.results).toHaveLength(1);
    q.close();
    // Reopened (`fluidSim` now 1): nothing more to migrate or owe, the bucket step reads 0x90 as stored.
    const r = await openSavedWorld({ locks, open: () => Promise.resolve(kv), db: 'wi10', id: ID, bounds: STATE_BOUNDS, random: () => [7, 7] });
    if (!r.ok) throw new Error('not reopened');
    const o = r.opened;
    expect([o.load.fluidSim, o.historyOwed, [...o.historyIds.stored]]).toEqual([true, false, [0, 1]]);
    expect(o.history.done[0]!.edits[0]!.after).toBe(bucket | FLUID_FINITE);
    const handler = createSimHandler({ openKV: async () => kv });
    const got: unknown[] = [];
    handler.handle({ type: 'load', id: 1, ...o.load }, (m) => got.push(m.msg));
    await vi.waitFor(() => expect(got).toHaveLength(1));
    handler.handle({ type: 'diff', id: 2, cx: 0, cz: 0 }, (m) => got.push(m.msg));
    const migrated = (got[1] as { value: Uint32Array }).value[0]!;
    expect(migrated).toBe(bucket | FLUID_FINITE);
    // Undo of the stone, then of the bucket (an `expect` equal to the entry), then redo of the bucket (its `before`).
    const held = new Map([[`${x},${y},${z}`, migrated], ['4,70,5', STONE << 8]]);
    const posted: Edit[][] = [];
    const post = (edits: readonly Edit[]): Promise<EditOutcome> => {
      posted.push([...edits]);
      if (!edits.every((e) => held.get(`${e.x},${e.y},${e.z}`) === e.expect)) return Promise.resolve({ ok: false, why: 'changed' });
      for (const e of edits) held.set(`${e.x},${e.y},${e.z}`, e.op === 'revert' ? AIR << 8 : e.value);
      return Promise.resolve({ ok: true, prev: Uint32Array.from(edits, (e) => e.expect), next: new Uint32Array(edits.length).fill(NO_ENTRY), gathered: new Int32Array(0), gatheredPrev: new Uint32Array(0), gatheredNext: new Uint32Array(0), takenFluid: 0, takenEighths: 0 });
    };
    const history = createBlockHistory({ post, read: () => AIR << 8, generated: () => -1, pending: () => false, settled: () => Promise.resolve(), notices: { show() {} } });
    history.restore(o.history.done, o.history.undone);
    history.undo();
    await history.drained();
    history.undo();
    await history.drained();
    expect(posted.at(-1)).toEqual([{ x, y, z, op: 'revert', value: 0, expect: bucket | FLUID_FINITE }]);
    expect([history.size, history.redoSize], 'both undone: none refused').toEqual([0, 2]);
    // The redo places the bucket's water finite again (`after` 0x90), never as a permanent source.
    history.redo();
    await history.drained();
    expect(posted.at(-1)).toEqual([{ x, y, z, op: 'set', value: bucket | FLUID_FINITE, expect: AIR << 8 }]);
    expect([history.size, history.redoSize], 'the bucket redone').toEqual([1, 1]);
    o.lock.release();
  });
});

describe('the unsaved world\'s notice (SP5b spec Point 2, §1.1, D14)', () => {
  const query = (s: string) => parseWorldQuery(new URLSearchParams(s));

  test('an unsaved `?at` world shows Point 2\'s notice; a saved world, the bench and an `?at=…&enterBench=1` load do not', () => {
    expect(UNSAVED_NOTICE).toBe('This world is not saved: it was opened from a link. Use New world on the start screen to keep one.');
    expect(unsavedNoticeOf(query('at=10,20'), {})).toBe(UNSAVED_NOTICE);
    expect(unsavedNoticeOf(query('rd=8'), {})).toBe(UNSAVED_NOTICE);
    expect(unsavedNoticeOf(query('workers=4'), {})).toBe(UNSAVED_NOTICE);
    expect(unsavedNoticeOf(query('world=w1'), {})).toBeNull();
    expect(unsavedNoticeOf(query('world=w1&rd=8'), {})).toBeNull();
    expect(unsavedNoticeOf(query('at=10,20&enterBench=1'), {})).toBeNull();
    expect(unsavedNoticeOf(query('at=10,20&shot=1'), {})).toBeNull();
    // The bench and the flight (their routes' options).
    const bench = { bench: {} as NonNullable<WorldPageOptions['bench']> };
    expect(unsavedNoticeOf(query('rd=12'), bench)).toBeNull();
    expect(unsavedNoticeOf(query('rd=12'), { flight: () => {} })).toBeNull();
    // The page shows it with the world's notices, until dismissed.
    const src = readFileSync(new URL('../../src/ui/world/worldPage.ts', import.meta.url), 'utf8');
    expect(src).toMatch(/const unsaved = unsavedNoticeOf\(q, opts, windowCanStore\(\)\);\n\s+if \(unsaved !== null\) notices\.show\(unsaved, \{ kind: 'warn' \}\);/);
  });

  test('an in-place unsaved world with `unsavedNotice` shows that text instead', () => {
    const text = 'This world is not saved: this browser window cannot store data.';
    expect(unsavedNoticeOf(query(''), { unsavedNotice: text })).toBe(text);
    expect(unsavedNoticeOf(query(''), { unsavedNotice: null })).toBeNull();
    // A saved world never shows it.
    expect(unsavedNoticeOf(query('world=w1'), { unsavedNotice: text })).toBeNull();
  });

  test('in a window that cannot store a world, a reload of a teleport\'s `?at` URL shows `This world is not saved: this browser window cannot store data.`, never Point 2\'s advice (final review MENU-6)', () => {
    expect(unsavedNoticeOf(query('at=10,20&y=80&yaw=0&pitch=0'), {}, false)).toBe(UNSAVED_NO_STORAGE_NOTICE);
    expect(unsavedNoticeOf(query('rd=8'), {}, false)).toBe(UNSAVED_NO_STORAGE_NOTICE);
    expect(unsavedNoticeOf(query('at=10,20'), {}, true)).toBe(UNSAVED_NOTICE);
    // The bench, a saved world and an in-place mount's own text are as before.
    expect(unsavedNoticeOf(query('at=10,20&shot=1'), {}, false)).toBeNull();
    expect(unsavedNoticeOf(query('world=w1'), {}, false)).toBeNull();
    expect(unsavedNoticeOf(query(''), { unsavedNotice: null }, false)).toBeNull();
    // The check opens nothing: Web Locks, IndexedDB and the site's data (`localStorage`, which throws when it is blocked).
    const locks = { request: () => Promise.resolve() };
    const win = (o: { locks?: unknown; storage?: () => unknown }) => ({
      navigator: o.locks === undefined ? {} : { locks: o.locks },
      get localStorage(): unknown { return (o.storage ?? (() => ({})))(); },
    });
    expect(windowCanStore(win({ locks }), () => true)).toBe(true);
    expect(windowCanStore(win({}), () => true)).toBe(false);
    expect(windowCanStore(win({ locks }), () => false)).toBe(false);
    expect(windowCanStore(win({ locks, storage: () => { throw new DOMException('blocked', 'SecurityError'); } }), () => true)).toBe(false);
    expect(windowCanStore(win({ locks, storage: () => null }), () => true)).toBe(false);
    // The page asks it.
    const src = readFileSync(new URL('../../src/ui/world/worldPage.ts', import.meta.url), 'utf8');
    expect(src).toMatch(/const unsaved = unsavedNoticeOf\(q, opts, windowCanStore\(\)\);/);
  });
});

describe('revealOpenOf: an opened world or a new one, for the reveal (SP7b spec §5.3, D5; Review Focus 3; Spec correction 11)', () => {
  const ID = 'w1';
  const fly = { x: 100.5, y: 80.25, z: -40.75, yaw: 90, pitch: -20, mode: 'fly' as const, speed: 12 };
  const autosaved = (f: typeof fly): StateRecord => snapshotState({
    worldId: ID, fly: f, time: { t: 0.5, speedIndex: 0 }, hotbar: STATE_BOUNDS.normalizeHotbar(null), places: [], updated: 1,
  });

  test('a world just created by the menu (its record `newState`\'s, `player: null`, then `?world=<id>` in a new page) → \'new\'; the same record after an autosave wrote a pose → \'opened\' (a reload, or a menu Play of a world flown in before)', () => {
    const created = newState(ID, STATE_BOUNDS);
    expect(created.player).toBeNull();
    expect(revealOpenOf({ saved: { state: created }, route: 'world' })).toBe('new');
    const posed = autosaved(fly);
    expect(posed.player).not.toBeNull();
    expect(revealOpenOf({ saved: { state: posed }, route: 'world' })).toBe('opened');
    // A bad pose saves no player (the spawn): it opens as new, its spawn's falls replayed (accepted as rare).
    const bad = autosaved({ ...fly, x: Number.NaN });
    expect(bad.player).toBeNull();
    expect(revealOpenOf({ saved: { state: bad }, route: 'world' })).toBe('new');
  });

  test('`?flight`, `?bench` and a review link\'s fresh world (no saved world) → \'new\'', () => {
    expect(revealOpenOf({ saved: null, route: 'flight' })).toBe('new');
    expect(revealOpenOf({ saved: null, route: 'bench' })).toBe('new');
    expect(revealOpenOf({ saved: null, route: 'world' })).toBe('new');
    // The page asks it once, and opens the disc where the streaming route lifts the loading screen, before reveals may
    // start (the flight's and the bench's worlds are new).
    const src = readFileSync(new URL('../../src/ui/world/worldPage.ts', import.meta.url), 'utf8');
    expect(src).toMatch(/const revealOpen = revealOpenOf\(\{ saved, route: /);
    expect(src.match(/reveal\.openDisc\(\);/g)).toHaveLength(1);
    expect(src).toMatch(/if \(revealOpen === 'opened'\) reveal\.openDisc\(\);\n\s*reveal\.setLive\(true\);\n\s*if \(overlay\) \{/);
  });
});

describe('restoring the player in a saved world: pose, mode, flying speed, time (SP5b spec §3.4 step 5, D4)', () => {
  const ID = 'w1';
  const query = (s: string) => parseWorldQuery(new URLSearchParams(s));
  const player = { x: 100.5, y: 80.25, z: -40.75, yaw: 90, pitch: -20, mode: 'walk' as const, speed: 30 };
  const withPlayer = (): StateRecord => ({ ...newState(ID, STATE_BOUNDS), player: { ...player } });

  test('player `{x: 100.5, y: 80.25, z: -40.75, yaw: 90, pitch: -20, mode: \'walk\', speed: 30}` → centre (100.5, −40.75), view `{y: 80.25, yaw: 90, pitch: -20}`, speed 30, walk true', () => {
    const s = restoredStart(withPlayer(), query(`world=${ID}`), null);
    expect(s.centre).toEqual({ x: 100.5, z: -40.75 });
    expect(s.view).toEqual({ y: 80.25, yaw: 90, pitch: -20 });
    expect([s.speed, s.walk]).toEqual([30, true]);
    // Flying when left flying.
    expect(restoredStart({ ...withPlayer(), player: { ...player, mode: 'fly' } }, query(`world=${ID}`), null).walk).toBe(false);
  });

  test('`?at=1,2&y=5&yaw=10&pitch=3` beside `?world` is ignored', () => {
    const q = query(`world=${ID}&at=1,2&y=5&yaw=10&pitch=3`);
    expect([q.at, q.y, q.yaw, q.pitch]).toEqual([{ x: 1, z: 2 }, 5, 10, 3]);
    expect(restoredStart(withPlayer(), q, null)).toEqual(restoredStart(withPlayer(), query(`world=${ID}`), null));
    // With no saved pose: the spawn search and `firstView`'s own choices, not the query's.
    const fresh = restoredStart(newState(ID, STATE_BOUNDS), q, null);
    expect(fresh.centre).toBeNull();
    expect(fresh.view).toEqual({ y: null, yaw: null, pitch: null });
  });

  test('`player: null` → centre null, speed 12, flying, `t` 1/12, `speedIndex` 0', () => {
    const s = restoredStart(newState(ID, STATE_BOUNDS), query(`world=${ID}`), null);
    expect(s).toEqual({ centre: null, view: { y: null, yaw: null, pitch: null }, speed: 12, t: 1 / 12, speedIndex: 0, walk: false, saveClock: true });
    expect(s.speed).toBe(SPEED_DEFAULT);
  });

  test('`time {t: 0.5, speedIndex: 2}` → 0.5 and 2', () => {
    const s = restoredStart({ ...withPlayer(), time: { t: 0.5, speedIndex: 2 } }, query(`world=${ID}`), null);
    expect([s.t, s.speedIndex, s.saveClock]).toEqual([0.5, 2, true]);
  });

  test('a `?shot=1&time=12` capture (`fixedT` 0.25): `t` 0.25, `saveClock` false', () => {
    const q = query(`world=${ID}&shot=1&time=12`);
    expect([q.shot, q.time]).toEqual([true, 12]);
    const fixedT = timeOfHours(q.time!);
    expect(fixedT).toBe(0.25);
    const s = restoredStart({ ...withPlayer(), time: { t: 0.5, speedIndex: 2 } }, q, fixedT);
    expect([s.t, s.saveClock]).toEqual([0.25, false]);
    // The stored speed index is still restored; under `fixedT` the clock does not run (`timeSpeed` is 0).
    expect(s.speedIndex).toBe(2);
  });

  test('the page\'s helper that applies `walk` after the reveal calls `switchMode` exactly once', () => {
    const fake = vi.fn();
    restoreMode(restoredStart(withPlayer(), query(`world=${ID}`), null), fake);
    expect(fake).toHaveBeenCalledTimes(1);
    const flying = vi.fn();
    restoreMode(restoredStart(newState(ID, STATE_BOUNDS), query(`world=${ID}`), null), flying);
    expect(flying).not.toHaveBeenCalled();
    // Through F's path: the feet at the saved eye − EYE, with no snap (the pose exactly as left).
    const fly: FlyState = { x: player.x, y: player.y, z: player.z, yaw: player.yaw, pitch: player.pitch, vx: 0, vy: 0, vz: 0, speed: player.speed, mode: 'fly' };
    const walk = createWalkState();
    const near: number[] = [];
    restoreMode({ walk: true }, () => switchMode({ fly, walk, world: { setNear: (n) => { near.push(n); } }, repeat: { stop() {} } }));
    expect([fly.mode, walk.x, walk.y, walk.z, walk.snapPending, near]).toEqual(['walk', 100.5, 80.25 - EYE, -40.75, false, [NEAR_WALK]]);
    // The page applies it once, in the streaming route, after the hold repeat exists.
    const src = readFileSync(new URL('../../src/ui/world/worldPage.ts', import.meta.url), 'utf8');
    expect(src.match(/restoreMode\(/g)).toHaveLength(2);
    expect(src).toMatch(/if \(restored !== null\) restoreMode\(restored, \(\) => switchMode\(\{ fly, walk, world, repeat: holdRepeat \}\)\);/);
  });
});

/** Lets every pending promise job run (a macrotask comes after them all). */
function flushMicrotasks(): Promise<void> {
  return new Promise((r) => setTimeout(r, 0));
}

describe('autosave in the saved world: Reloads reopen /?world, navigations and failures save first (SP5b spec §3.2, §3.4 step 7, D4, D14)', () => {
  let dom: ReturnType<typeof installDom>;
  beforeEach(() => {
    dom = installDom();
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  const SRC = (): string => readFileSync(new URL('../../src/ui/world/worldPage.ts', import.meta.url), 'utf8');
  /** Lets the promise jobs queued so far (and the ones they queue) run, without moving the fake clock. */
  const jobs = async (): Promise<void> => {
    for (let i = 0; i < 20; i++) await Promise.resolve();
  };
  const OK = (id: number): FlushedMsg => ({ type: 'flushed', id, ok: true, flushSeq: id, columns: 0, bytes: 0, syncMs: 0, commitMs: 0 });

  /** The page's autosave over a fake sim whose `flush` replies the test settles by hand, on vi's fake timers. */
  function saving(o: { stored?: { t: number; speedIndex: number } | null } = {}) {
    const flushes: Array<{ state: StateRecord; history: HistoryWrite | null; resolve(m: FlushedMsg): void }> = [];
    const fly = { x: 100.5, y: 80.25, z: -40.75, yaw: 90, pitch: -20, mode: 'fly' as const, speed: 30 };
    const frame = { t: 0.5 };
    let hotbarRecord: HotbarRecord = STATE_BOUNDS.normalizeHotbar(null);
    const hotbar = createHotbar(hotbarStorage(() => hotbarRecord, (r) => { hotbarRecord = r; }));
    const history = createBlockHistory({
      post: (): Promise<EditOutcome> => Promise.resolve({ ok: false, why: 'failed' }),
      read: () => 0,
      generated: () => -1,
      pending: () => false,
      settled: () => Promise.resolve(),
      notices: { show() {} },
    });
    let edits = 0;
    const autosave = createPageAutosave({
      worldId: 'w 1',
      fly,
      frame,
      speedIndex: () => 2,
      storedTime: o.stored ?? null,
      hotbar: () => hotbarRecord,
      blockHistory: history,
      sim: { flush: (state, history) => new Promise<FlushedMsg>((resolve) => { flushes.push({ state, history, resolve }); }) },
      settled: () => Promise.resolve(),
      editsSince: () => edits,
      now: () => 1_700_000_000_000,
      clock: {
        now: () => Date.now(),
        setInterval: (f, ms) => setInterval(f, ms) as unknown as number,
        clearInterval: (id) => clearInterval(id),
        setTimeout: (f, ms) => setTimeout(f, ms) as unknown as number,
        clearTimeout: (id) => clearTimeout(id),
      },
      events: { on: () => () => {}, hidden: () => false },
      onResult: () => {},
    });
    return { autosave, flushes, fly, frame, hotbar, history, edit: () => { edits++; } };
  }

  test('in a saved world the failure panel\'s Reload, the context loss\'s Reload and the lower-RD link are `savedWorldUrl`s, never `/?at=`', () => {
    const navigate = vi.fn<(url: string) => void>();
    const notices = createWorldNotices(dom.body as unknown as HTMLElement, createReloader(navigate, () => {}));
    // The page's URL rules in a saved world: `here` reopens the world, with the RD a Reload carries.
    const url = savedWorldUrlRules('w 1');
    expect(url.here(null)).toBe(savedWorldUrl('w 1', null));
    expect(url.here(10)).toBe('/?world=w%201&rd=10');
    // No writer: an Apply, a view change and a teleport's arrival write nothing (the address stays `/?world=<id>`).
    expect(() => { url.applied(); url.viewChanged(); url.arrived({ x: 1, y: 2, z: 3, yaw: 0, pitch: 0 }); }).not.toThrow();
    notices.failed('Streaming stopped: x', 'details', url.here(reloadRd(12, 8)));
    expect(dom.el('world-failed-reload').href).toBe('/?world=w%201&rd=8');
    let lost: (() => void) | null = null;
    handleContextLoss({ onContextLost: (fn) => { lost = fn; } }, {
      stop: () => {}, closeMap: () => {}, notices, hereHref: () => url.here(reloadRd(null, 8)), onError: (e) => { throw e; },
    });
    lost!();
    expect(dom.el('world-context-reload').href).toBe('/?world=w%201');
    dom.el('world-context-reload').click();
    expect(navigate.mock.calls).toEqual([['/?world=w%201']]);
    // The loading failure's lower-RD link: the saved world at the RD below; an unsaved world keeps `?rd`, `?at` and the hash.
    expect(lowerRdHref(12, { x: 5, z: -7 }, '#abc', 'w 1')).toBe('/?world=w%201&rd=10');
    expect(lowerRdHref(12, { x: 5, z: -7 }, '#abc', null)).toBe('/?rd=10&at=5,-7#abc');
    expect(lowerRdHref(4, { x: 5, z: -7 }, '', 'w 1')).toBeNull();
    expect(lowerRdHref(null, null, '', 'w 1')).toBeNull();
    // The page: the saved world's rules in place of `createWorldUrl` (whose writer is not created), `here` read from them,
    // and the loading screen's link with the query's world.
    const src = SRC();
    expect(src).toMatch(/worldUrl = savedWorldUrlRules\(q\.world\)/);
    const unsaved = src.slice(src.indexOf('if (q.world === null) {\n      const urlWriter'), src.indexOf('worldUrl = savedWorldUrlRules(q.world)'));
    expect(unsaved).toMatch(/createUrlWriter\(/);
    expect(unsaved).toMatch(/worldUrl = createWorldUrl\(\{/);
    expect(src.match(/createUrlWriter\(/g)).toHaveLength(1);
    expect(src).toMatch(/const here = \(rdOf: number \| null\): string => worldUrl\.here\(rdOf\);/);
    expect(src).toMatch(/show: \(\) => notices\.failed\(cause, shown, here\(reloadRd\(q\.rd, liveRd\)\)\),/);
    expect(src).toMatch(/hereHref: \(\) => here\(reloadRd\(q\.rd, liveRd\)\),/);
    expect(src).toMatch(/lowerRd: lowerRdHref\(rd, centre, hashPart, q\.world\)/);
  });

  test('a navigation waits for `beforeLeave`: the URL is set after `flushed`, or after 1,000 ms', async () => {
    const s = saving();
    const navigate = vi.fn<(url: string) => void>();
    const disarm = vi.fn();
    const reloader = createReloader(leaveAfterSave(() => s.autosave, navigate), disarm);
    reloader.reload('/?world=w%201');
    // The guard is disarmed and a flush posted at once; the URL waits for its `flushed`.
    expect(disarm).toHaveBeenCalledTimes(1);
    expect(s.flushes).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(400);
    expect(navigate).not.toHaveBeenCalled();
    s.flushes[0]!.resolve(OK(1));
    await jobs();
    expect(navigate.mock.calls).toEqual([['/?world=w%201']]);
    // A reload whose flush is never answered navigates at 1,000 ms.
    const t = saving();
    const later = vi.fn<(url: string) => void>();
    createReloader(leaveAfterSave(() => t.autosave, later), () => {}).reload('/?world=w%201&rd=8');
    expect(t.flushes).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(999);
    expect(later).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(later.mock.calls).toEqual([['/?world=w%201&rd=8']]);
    // No autosave (an unsaved world): at once.
    const now = vi.fn<(url: string) => void>();
    createReloader(leaveAfterSave(() => null, now), () => {}).reload('/?at=1,2');
    expect(now.mock.calls).toEqual([['/?at=1,2']]);
    // The page's reloader goes through it, with the page's autosave.
    expect(SRC()).toMatch(/const reloader = createReloader\(leaveAfterSave\(\(\) => autosave, \(url\) => navigateTo\(url, location\), .*\), disarm\);/);
  });

  /** A 32,768-edit paste (SP5c's largest batch) of stone into air, 32 × 32 × 32 from (0, 70, 0). */
  const PASTE: readonly Edit[] = Array.from({ length: 32768 }, (_, i): Edit => ({
    x: i & 31, y: 70 + (i >> 10), z: (i >> 5) & 31, op: 'set', value: STONE << 8, expect: 0,
  }));

  /**
   * The page's saving over a real edit path (SP5c spec §2.8, D23): a fake sim whose `edits` reply comes `replyMs` after
   * the post and whose `flush` replies the test settles by hand; `countAccepted`, the block history and its recording
   * post; and the page's autosave with the edit path's `settled` and `bulkPending`, its page events kept in `events`, on
   * vi's fake timers (`at`: ms since the fixture was made).
   */
  function bulkSaving(replyMs: number) {
    const t0 = Date.now();
    const flushes: Array<{ at: number; history: HistoryWrite | null; resolve(m: FlushedMsg): void }> = [];
    const sim = {
      failed: false,
      edits: (edits: readonly Edit[]) => new Promise<EditedMsg>((resolve) => {
        setTimeout(() => resolve({
          type: 'edited', id: 1, prev: new Uint32Array(edits.length), next: Uint32Array.from(edits, (e) => e.value), dirty: new Float64Array(0),
          entryAdded: new Float64Array(0), entryRemoved: new Float64Array(0), refused: null, relightMs: 0, editMs: 0, limboMax: 0, subBatchMaxMs: 0, pending: 0,
          gathered: new Int32Array(0), gatheredPrev: new Uint32Array(0), gatheredNext: new Uint32Array(0),
          takenFluid: 0, takenEighths: 0,
        }), replyMs);
      }),
    };
    const editPath = createEditPath({
      sim, coordinator: { editState: () => 0 as const, simPin() {}, simUnpin() {}, markEdited() {} }, latency: createEditLatency(), now: () => Date.now(),
      notices: { show() {}, hide() {} },
    });
    const accepted = countAccepted(editPath.post);
    const blockHistory = createBlockHistory({ post: accepted.post, read: () => 0, generated: () => -1, pending: editPath.pending, settled: editPath.settled, notices: { show() {} } });
    const actionPost = createActionPost({ post: accepted.post, record: blockHistory.record });
    const fly = { x: 100.5, y: 80.25, z: -40.75, yaw: 90, pitch: -20, mode: 'fly' as const, speed: 30 };
    const events = new Map<string, () => void>();
    const autosave = createPageAutosave({
      worldId: 'w 1',
      fly,
      frame: { t: 0.5 },
      speedIndex: () => 2,
      storedTime: null,
      hotbar: () => STATE_BOUNDS.normalizeHotbar(null),
      blockHistory,
      sim: { flush: (_state, history) => new Promise<FlushedMsg>((resolve) => { flushes.push({ at: Date.now() - t0, history, resolve }); }) },
      settled: editPath.settled,
      bulkPending: editPath.bulkPending,
      editsSince: accepted.count,
      now: () => 1_700_000_000_000,
      clock: {
        now: () => Date.now(),
        setInterval: (f, ms) => setInterval(f, ms) as unknown as number,
        clearInterval: (id) => clearInterval(id),
        setTimeout: (f, ms) => setTimeout(f, ms) as unknown as number,
        clearTimeout: (id) => clearTimeout(id),
      },
      events: { on: (type, f) => { events.set(type, f); return () => { events.delete(type); }; }, hidden: () => false },
      onResult: () => {},
    });
    return { autosave, flushes, actionPost, editPath, blockHistory, fly, events };
  }

  test('a 32,768-edit paste whose reply comes at 1,500 ms; `leaveAfterSave` (Load world) at 10 ms: the flush is posted only after the reply and carries the paste\'s step, and the navigation happens only after `flushed`', async () => {
    const s = bulkSaving(1500);
    const paste = s.actionPost(PASTE);
    await vi.advanceTimersByTimeAsync(10);
    expect(s.editPath.bulkPending()).toBe(true);
    // Load world: the page leaves for the Worlds menu (`/`) through `leaveAfterSave`.
    const navigate = vi.fn<(url: string) => void>();
    let left: boolean | null = null;
    void leaveAfterSave(() => s.autosave, navigate)('/').then((l) => { left = l; });
    await vi.advanceTimersByTimeAsync(1489);
    expect(s.flushes).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(1);
    expect(await paste).toMatchObject({ ok: true });
    expect(s.blockHistory.size).toBe(1);
    // Posted at the reply, after the step was recorded: the flush's history holds the paste's step.
    expect(s.flushes.map((f) => f.at)).toEqual([1500]);
    expect(s.flushes[0]!.history?.done).toHaveLength(1);
    expect(s.flushes[0]!.history!.steps[0]!.edits).toHaveLength(32768);
    await vi.advanceTimersByTimeAsync(300);
    expect(navigate).not.toHaveBeenCalled();
    s.flushes[0]!.resolve(OK(1));
    await jobs();
    expect(navigate.mock.calls).toEqual([['/']]);
    expect(left).toBe(true);
    s.autosave.dispose();
    // The page's saved world and the bench's autosave pass their edit path's `bulkPending` (ruling P3), and its
    // `pending`, so the waits also last while a post is in flight (SP5c spec §2.8; the block history is passed whole).
    const src = SRC();
    expect(src).toMatch(/settled: editPath\.settled,\n\s+bulkPending: editPath\.bulkPending,\n\s+pending: editPath\.pending,\n\s+editsSince: accepted\.count,/);
    expect(src).toMatch(/readonly edits: Pick<EditPath, 'post' \| 'pending' \| 'settled' \| 'bulkPending'>;/);
    expect(src).toMatch(/settled: o\.edits\.settled,\n\s+bulkPending: o\.edits\.bulkPending,\n\s+pending: o\.edits\.pending,\n\s+editsSince: accepted\.count,/);
  });

  test('the same through `createReloader`\'s Reload link', async () => {
    const s = bulkSaving(1500);
    const navigate = vi.fn<(url: string) => void>();
    const disarm = vi.fn();
    const notices = createWorldNotices(dom.body as unknown as HTMLElement, createReloader(leaveAfterSave(() => s.autosave, navigate), disarm));
    notices.failed('Streaming stopped: x', 'details', '/?world=w%201');
    const paste = s.actionPost(PASTE);
    await vi.advanceTimersByTimeAsync(10);
    dom.el('world-failed-reload').click();
    expect(disarm).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1489);
    expect(s.flushes).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(1);
    expect(await paste).toMatchObject({ ok: true });
    expect(s.flushes.map((f) => f.at)).toEqual([1500]);
    expect(s.flushes[0]!.history?.done).toHaveLength(1);
    expect(s.flushes[0]!.history!.steps[0]!.edits).toHaveLength(32768);
    await vi.advanceTimersByTimeAsync(300);
    expect(navigate).not.toHaveBeenCalled();
    s.flushes[0]!.resolve(OK(1));
    await jobs();
    expect(navigate.mock.calls).toEqual([['/?world=w%201']]);
    s.autosave.dispose();
  });

  test('`pagehide` at 10 ms posts at once with no wait (unchanged)', async () => {
    const s = bulkSaving(1500);
    const paste = s.actionPost(PASTE);
    await vi.advanceTimersByTimeAsync(10);
    expect(s.editPath.bulkPending()).toBe(true);
    // The pose moved: something to save.
    s.fly.x += 1;
    s.events.get('pagehide')!();
    // Posted at once, before the paste's reply: its step is not recorded yet, so the history is not posted.
    expect(s.flushes.map((f) => f.at)).toEqual([10]);
    expect(s.flushes[0]!.history).toBeNull();
    await vi.advanceTimersByTimeAsync(1490);
    expect(await paste).toMatchObject({ ok: true });
    expect(s.flushes).toHaveLength(1);
    s.autosave.dispose();
  });

  test('Worlds menu saves, then navigates to `/`, after `flushed` or 1,000 ms (SP5b spec D31)', async () => {
    // The help as the page mounts it: "Worlds menu" leaves through the page's reloader (`leaveAfterSave`).
    const helpWith = (reloader: ReturnType<typeof createReloader>) => mountHelp(dom.body as unknown as HTMLElement, {
      map: DEFAULT_KEYMAP, report: REPORT, evaluation: evaluateWorldCapabilities(REPORT, LAYER_COUNT), rdMax: 16,
      openMap: () => {}, openSettings: () => {}, worldsMenu: () => reloader.reload('/'), onFullscreen: () => {}, onClose: () => {},
    });
    const s = saving();
    const navigate = vi.fn<(url: string) => void>();
    const disarm = vi.fn();
    const help = helpWith(createReloader(leaveAfterSave(() => s.autosave, navigate), disarm));
    help.open();
    dom.el('help-worlds-menu').click();
    // The guard is disarmed and a flush posted at once; `/` waits for its `flushed`.
    expect(disarm).toHaveBeenCalledTimes(1);
    expect(s.flushes).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(400);
    expect(navigate).not.toHaveBeenCalled();
    s.flushes[0]!.resolve(OK(1));
    await jobs();
    expect(navigate.mock.calls).toEqual([['/']]);
    // A second click navigates no second time (the reloader leaves once).
    dom.el('help-worlds-menu').click();
    await jobs();
    expect(navigate).toHaveBeenCalledTimes(1);
    help.close();
    dom.body.replaceChildren();
    // A flush that is never answered: `/` at 1,000 ms.
    const t = saving();
    const later = vi.fn<(url: string) => void>();
    helpWith(createReloader(leaveAfterSave(() => t.autosave, later), () => {}));
    dom.el('help-worlds-menu').click();
    expect(t.flushes).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(999);
    expect(later).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(later.mock.calls).toEqual([['/']]);
    dom.body.replaceChildren();
    // An unsaved world (no autosave): `/` at once.
    const now = vi.fn<(url: string) => void>();
    helpWith(createReloader(leaveAfterSave(() => null, now), () => {}));
    dom.el('help-worlds-menu').click();
    expect(now.mock.calls).toEqual([['/']]);
    // The page's help leaves through the page's reloader.
    expect(SRC()).toMatch(/worldsMenu: \(\) => reloader\.reload\('\/'\),/);
  });

  test('Worlds menu after a flush that is not saved (the storage full): the page asks in its notice row and does not navigate; Cancel or Dismiss keeps the page, its Ctrl+W guard armed and the menu working; Leave navigates (final review MENU-1)', async () => {
    const helpWith = (reloader: ReturnType<typeof createReloader>) => mountHelp(dom.body as unknown as HTMLElement, {
      map: DEFAULT_KEYMAP, report: REPORT, evaluation: evaluateWorldCapabilities(REPORT, LAYER_COUNT), rdMax: 16,
      openMap: () => {}, openSettings: () => {}, worldsMenu: () => reloader.reload('/'), onFullscreen: () => {}, onClose: () => {},
    });
    const QUOTA = (id: number): FlushedMsg => ({ type: 'flushed', id, ok: false, status: 'abort', errorName: 'QuotaExceededError' });
    const s = saving();
    const navigate = vi.fn<(url: string) => void>();
    let armed = true;
    const arm = vi.fn(() => { armed = true; });
    const disarm = vi.fn(() => { armed = false; });
    const notices = createWorldNotices(dom.body as unknown as HTMLElement, createReloader(vi.fn(), vi.fn()));
    const help = helpWith(createReloader(leaveAfterSave(() => s.autosave, navigate, () => askLeaveUnsaved(notices, arm, disarm)), disarm));
    const asked = () => dom.el('world-notices').children.find((p) => p.textContent.includes(LEAVE_UNSAVED_NOTICE)) ?? null;
    const press = (label: string) => asked()!.querySelectorAll('button').find((b) => b.textContent === label)!.click();
    help.open();
    dom.el('help-worlds-menu').click();
    expect(armed).toBe(false);
    s.flushes[0]!.resolve(QUOTA(1));
    await jobs();
    // Not saved: no navigation, the question in the page's notice row, and the guard armed again while it is asked.
    expect(navigate).not.toHaveBeenCalled();
    expect(asked()).not.toBeNull();
    expect(asked()!.className).toContain('world-notice-error');
    expect(armed).toBe(true);
    // Cancel: the page stays, the guard stays armed, and the menu runs again (another flush is posted).
    press('Cancel');
    await jobs();
    expect(asked()).toBeNull();
    expect([navigate.mock.calls.length, armed]).toEqual([0, true]);
    dom.el('help-worlds-menu').click();
    expect([s.flushes.length, armed]).toEqual([2, false]);
    s.flushes[1]!.resolve(QUOTA(2));
    await jobs();
    // Dismiss counts as Cancel.
    press('Dismiss');
    await jobs();
    expect([navigate.mock.calls.length, armed]).toEqual([0, true]);
    // Leave: the guard disarmed and `/` opened, once.
    dom.el('help-worlds-menu').click();
    s.flushes[2]!.resolve(QUOTA(3));
    await jobs();
    press('Leave');
    await jobs();
    expect(navigate.mock.calls).toEqual([['/']]);
    expect(armed).toBe(false);
    dom.el('help-worlds-menu').click();
    await jobs();
    expect([navigate.mock.calls.length, s.flushes.length]).toEqual([1, 3]);
    // A flush that comes back saved, or none in time (the tests above), still navigates without asking.
    // The page: the reloader asks through the page's notices, with the page's guard.
    expect(SRC()).toMatch(/const reloader = createReloader\(leaveAfterSave\(\(\) => autosave, \(url\) => navigateTo\(url, location\), \(\) => askLeaveUnsaved\(notices, armGuard, disarm\)\), disarm\);/);
  });

  test('a failure after the reveal posts one flush and releases the sim only after `flushed` (or 1,000 ms); a failure of the sim itself posts none', async () => {
    const run = (s: ReturnType<typeof saving>, sim: { failed: boolean }) => {
      const order: string[] = [];
      stopAfterFailure({
        stop: () => { order.push('stop'); },
        closeMap: () => { order.push('closeMap'); },
        save: () => lastFlush(s.autosave, sim, { setTimeout: (f, ms) => setTimeout(f, ms) as unknown as number, clearTimeout: (id) => clearTimeout(id) }),
        show: () => { order.push('panel'); },
        release: [() => { order.push('autosave.dispose'); s.autosave.dispose(); }, () => { order.push('sim.dispose'); }],
        onError: (e) => { throw e; },
      });
      return order;
    };
    // `flushed` at 300 ms: the panel and the releases then, the sim's dispose after it.
    const a = saving();
    const order = run(a, { failed: false });
    expect(order).toEqual(['stop', 'closeMap']);
    await jobs();
    expect(a.flushes).toHaveLength(1);
    expect(a.flushes[0]!.state.player).toEqual({ x: 100.5, y: 80.25, z: -40.75, yaw: 90, pitch: -20, mode: 'fly', speed: 30 });
    await vi.advanceTimersByTimeAsync(300);
    expect(order).toEqual(['stop', 'closeMap']);
    a.flushes[0]!.resolve(OK(1));
    await jobs();
    expect(order).toEqual(['stop', 'closeMap', 'panel', 'autosave.dispose', 'sim.dispose']);
    expect(a.flushes).toHaveLength(1);
    // Never answered: released at 1,000 ms.
    const b = saving();
    const slow = run(b, { failed: false });
    await jobs();
    expect(b.flushes).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(999);
    expect(slow).toEqual(['stop', 'closeMap']);
    await vi.advanceTimersByTimeAsync(1);
    expect(slow).toEqual(['stop', 'closeMap', 'panel', 'autosave.dispose', 'sim.dispose']);
    // The sim itself failed: nothing posted, released at once.
    const c = saving();
    const dead = run(c, { failed: true });
    await jobs();
    expect(c.flushes).toHaveLength(0);
    expect(dead).toEqual(['stop', 'closeMap', 'panel', 'autosave.dispose', 'sim.dispose']);
    // Without `save` (an unsaved world) the release is synchronous, as SP4b's.
    const sync: string[] = [];
    stopAfterFailure({ stop: () => { sync.push('stop'); }, show: () => { sync.push('panel'); }, release: [() => { sync.push('sim.dispose'); }], onError: () => {} });
    expect(sync).toEqual(['stop', 'panel', 'sim.dispose']);
    // The page: the streaming route's failure saves through `lastFlush` in a saved world, and disposes the autosave
    // before the sim.
    const src = SRC();
    const start = src.indexOf('\n    failAfterReveal = (cause, shown) => {');
    const block = src.slice(start, src.indexOf('\n    };', start + 1));
    expect(block).toMatch(/save: saving === null \? undefined : \(\) => lastFlush\(saving, simClient!, window\),/);
    const release = block.slice(block.indexOf('release: ['));
    expect(release).toMatch(/^\s*\(\) => saving\?\.dispose\(\),$/m);
    expect(release.indexOf('saving?.dispose()')).toBeLessThan(release.indexOf('simClient?.dispose()'));
  });

  test('the saved world\'s sim notice is `SAVED_EDIT_FAILED_NOTICE`', () => {
    expect(SAVED_EDIT_FAILED_NOTICE).toBe('Editing stopped: the edit worker failed; changes after the last save (at most 2 s) are lost');
    const notices = createWorldNotices(dom.body as unknown as HTMLElement, createReloader(vi.fn(), vi.fn()));
    const coordinator = { editState: () => 0 as const, simPin: vi.fn(), simUnpin: vi.fn(), markEdited: vi.fn(), simUnpinAll: vi.fn() };
    const editPath = createEditPath({ sim: { failed: false, edits: vi.fn() }, coordinator, latency: createEditLatency(), now: () => 0, notices: { show: vi.fn(), hide: vi.fn() } });
    onSimFailure({ store: { markDead: () => {} }, coordinator, editPath, notices, saved: true });
    const text = () => dom.el('world-notices').children.map((d: FakeElement) => d.textContent).join('\n');
    expect(text()).toContain(SAVED_EDIT_FAILED_NOTICE);
    expect(text()).not.toContain(EDIT_FAILED_NOTICE);
    // An unsaved world keeps SP5a's (D29).
    expect(EDIT_FAILED_NOTICE).toBe('Editing stopped: the edit worker failed; this session\'s edits are lost');
    expect(SRC()).toMatch(/simFailure = \(\) => onSimFailure\(\{ store, coordinator, editPath, notices, saved: saved !== null, simDisc: simDisc! \}\);/);
  });

  test('the page\'s autosave: the pose, the running clock (the stored time while a capture fixes it), the hotbar, the block history, the edits counted from the accepted replies', async () => {
    const s = saving();
    s.frame.t = 0.75;
    s.fly.x = 200.5;
    s.hotbar.select(3);
    void s.autosave.flushNow();
    const posted = s.flushes[0]!;
    expect(posted.state.player).toMatchObject({ x: 200.5, mode: 'fly', speed: 30 });
    expect(posted.state.time).toEqual({ t: 0.75, speedIndex: 2 });
    expect(posted.state.hotbar).toMatchObject({ v: 1, active: 3 });
    expect([posted.state.worldId, posted.state.updated, posted.state.places]).toEqual(['w 1', 1_700_000_000_000, []]);
    // The history as opened is not posted; a recorded step moves its version, and the next post carries both sides.
    expect(posted.history).toBeNull();
    const step: BlockStep = { edits: [{ x: 1, y: 70, z: 2, before: NO_ENTRY, after: STONE << 8 }] };
    s.history.record(step);
    void s.autosave.flushNow();
    expect(s.flushes[1]!.history).toEqual({ worldId: 'w 1', done: [0], undone: [], steps: [{ id: 0, edits: step.edits }] });
    // A `?shot=1&time=` capture: the stored time is saved unchanged, whatever the frame's clock reads.
    const shot = saving({ stored: { t: 0.1, speedIndex: 1 } });
    void shot.autosave.flushNow();
    expect(shot.flushes[0]!.state.time).toEqual({ t: 0.1, speedIndex: 1 });
    // The edit path's post, counted: an accepted non-empty batch counts one; a refusal and an empty batch none; the
    // promise returned is the path's own.
    const replies: EditOutcome[] = [
      { ok: true, prev: Uint32Array.of(0), next: Uint32Array.of(256), gathered: new Int32Array(0), gatheredPrev: new Uint32Array(0), gatheredNext: new Uint32Array(0), takenFluid: 0, takenEighths: 0 },
      { ok: false, why: 'changed' },
      { ok: true, prev: new Uint32Array(0), next: new Uint32Array(0), gathered: new Int32Array(0), gatheredPrev: new Uint32Array(0), gatheredNext: new Uint32Array(0), takenFluid: 0, takenEighths: 0 },
    ];
    const results = replies.map((r) => Promise.resolve(r));
    let k = 0;
    const counted = countAccepted(() => results[k++]!);
    const edit: Edit = { x: 1, y: 70, z: 2, op: 'set', value: 256, expect: 0 };
    expect(counted.post([edit])).toBe(results[0]);
    void counted.post([edit]);
    void counted.post([]);
    await jobs();
    expect(counted.count()).toBe(1);
    expect(SRC()).toMatch(/const accepted = countAccepted\(editPath\.post\);/);
  });
});

describe('the block history kept across reloads (SP5b spec §3.2, §3.4 step 6, D6, D32)', () => {
  const FIXTURE = new URL('../fixtures/sp5bWorldParams.json', import.meta.url);
  const ID = 'w1';
  let store: VoxelStore;
  /** The centre column of the 5 × 3 region (its 3 × 3 Published, and its x neighbours' too: Review Focus 5's columns). */
  let C: [number, number] = [0, 0];
  beforeAll(async () => {
    const params = resolveProfile('default');
    const sp = findSpawn(createGenContext(seedFromInput('42'), params));
    C = [sp.x >> 4, sp.z >> 4];
    store = (await genRegion({ seed: '42', params, cx0: C[0] - 2, cz0: C[1] - 1, w: 5, h: 3, upTo: 'L', order: 'spiral', threads: 1, shared: true })).view.store;
  }, 120_000);
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  const val = (state: number): number => (state << 8) >>> 0;
  const valueAt = (x: number, y: number, z: number): number => ((store.blockAt(x, y, z) << 8) | store.fluidAt(x, y, z)) >>> 0;
  const ctrlZ = () => Object.assign(new Event('keydown', { cancelable: true }), { key: 'z', ctrlKey: true, metaKey: false, shiftKey: false, altKey: false });
  /** Moves vi's fake clock 1 ms at a time until `p` settles. */
  async function settle<T>(p: Promise<T>): Promise<T> {
    let done = false;
    p.then(() => { done = true; }, () => { done = true; });
    for (let i = 0; i < 5000 && !done; i++) await vi.advanceTimersByTimeAsync(1);
    return p;
  }

  /** A world as the menu's Create writes it: `worlds` and `state`, no `history` (§1.2). */
  async function created(): Promise<MemoryKV> {
    const fixture = JSON.parse(readFileSync(FIXTURE, 'utf8')) as { schemaVersion: number; params: JsonObject };
    const p = loadParams({ ...fixture, profile: 'default' });
    if (!p.ok) throw new Error('fixture');
    const record: WorldRecord = {
      id: ID, name: 'My world', seedText: 'hello', seed: [1, 2], profile: 'default', params: fixture.params, schemaVersion: fixture.schemaVersion,
      paramsHash: '0123456789abcdef', generatorVersion: 5, genKey: hex64(genKey([1, 2], stageHashes(p.value))), stateTable: todayStateTable(), created: 1_000,
      backupOf: null,
    };
    const kv = createMemoryKV();
    expect((await settle(createSaves(kv).create(record, newState(ID, STATE_BOUNDS)))).status).toBe('complete');
    return kv;
  }

  /**
   * The saved world's page as `run()` composes it from the open on: `readSavedWorld`, the sim (the real handler over
   * `kv`, in process, each message handled `delay()` ms after its post, so its reply comes then) attached to the region's
   * store and loaded, the edit path, the block history restored from the read and the recording post in front of it,
   * the autosave, and the undo keys with the world owning. `posted` holds every batch the edit path sends the sim.
   */
  async function openPage(kv: MemoryKV, delay: () => number) {
    const read = await settle(readSavedWorld(createSaves(kv), ID, STATE_BOUNDS));
    if (!read.ok) throw new Error(read.reason);
    const failures: Error[] = [];
    const sim = createSimClient(() => inProcessSimWorker(createSimHandler({ openKV: async () => kv }), delay), { onFailure: (e) => { failures.push(e); } });
    await settle(sim.attach(store.handles()));
    await settle(sim.load(openRequest('wi10', read.world, read.state, read.history).load));
    const posted: Edit[][] = [];
    const editPath = createEditPath({
      sim: { get failed() { return sim.failed; }, edits: (e) => { posted.push([...e]); return sim.edits(e); } },
      coordinator: { editState: () => 0, simPin() {}, simUnpin() {}, markEdited() {} },
      latency: createEditLatency(),
      now: () => performance.now(),
      notices: { show() {}, hide() {} },
    });
    const accepted = countAccepted(editPath.post);
    const shown: string[] = [];
    const blockHistory = createBlockHistory({
      post: accepted.post, read: valueAt, generated: () => -1, pending: editPath.pending, settled: editPath.settled, notices: { show: (text) => { shown.push(text); } },
    });
    blockHistory.restore(read.history.done, read.history.undone);
    const actionPost = createActionPost({ post: accepted.post, record: blockHistory.record });
    const flushes: Array<HistoryWrite | null> = [];
    const results: FlushedMsg[] = [];
    const events = new Map<string, () => void>();
    // D14's storage notices as the page shows them (`watchStorage`), the texts up in `visible`.
    const visible = new Set<string>();
    const storage = watchStorage({ show: (text) => { visible.add(text); }, hide: (text) => { visible.delete(text); } }, kv);
    const autosave = createPageAutosave({
      worldId: ID,
      fly: { x: 0.5, y: 100, z: 0.5, yaw: 0, pitch: 0, mode: 'fly', speed: SPEED_DEFAULT },
      frame: { t: 0.5 },
      speedIndex: () => 0,
      storedTime: null,
      hotbar: () => read.state.hotbar,
      blockHistory,
      historyIds: read.historyIds,
      sim: { flush: (state, history) => { flushes.push(history); return sim.flush(state, history); } },
      settled: editPath.settled,
      editsSince: accepted.count,
      now: () => Date.now(),
      clock: {
        now: () => performance.now(),
        setInterval: (f, ms) => setInterval(f, ms) as unknown as number,
        clearInterval: (id) => clearInterval(id),
        setTimeout: (f, ms) => setTimeout(f, ms) as unknown as number,
        clearTimeout: (id) => clearTimeout(id),
      },
      events: { on: (type, f) => { events.set(type, f); return () => { events.delete(type); }; }, hidden: () => false },
      onResult: (r) => {
        results.push(r);
        storage.flushed(r);
      },
    });
    const win = new EventTarget();
    vi.stubGlobal('window', win);
    const undoKeys = installUndoKeys({ owner: () => 'world', blocks: blockHistory, session: { undo: () => false, redo: () => false } });
    return {
      editPath, blockHistory, actionPost, autosave, flushes, results, events, posted, shown, win, failures, sim, visible,
      /** The page's teardown: the keys, the storage notices, the autosave, the sim. */
      close() {
        undoKeys();
        storage.dispose();
        autosave.dispose();
        sim.dispose();
      },
    };
  }

  /** Moves vi's fake clock 1 ms at a time until `done()` holds (at most 10 s). */
  async function until(done: () => boolean): Promise<void> {
    for (let i = 0; i < 10_000 && !done(); i++) await vi.advanceTimersByTimeAsync(1);
    expect(done()).toBe(true);
  }

  test('Review Focus 5: `failAt(0, \'QuotaExceededError\')` on three successive flushes: the world keeps editing, `Not saving: the browser\'s storage is full. Free space, or export your worlds from Load world.` stays, every tick and `pagehide` post again; the fourth flush commits the union of the dirty columns, the latest history and the pending `record` with `flushSeq` + 1 and the notice hides; a `closed` connection shows `Not saving: this browser\'s storage was closed. Reload to continue.` and the tick stops posting', async () => {
    vi.useFakeTimers();
    const kv = await created();
    const p = await openPage(kv, () => 0);
    /** A voxel just above the surface of column C + (dcx, 0), at (lx, lz) in it. */
    const spot = (dcx: number, lx: number, lz: number) => {
      const x = 16 * (C[0] + dcx) + lx;
      const z = 16 * C[1] + lz;
      return { x, y: store.heightAt('worldSurface', x, z)! + 1, z };
    };
    const set = (v: { x: number; y: number; z: number }, value: number): Edit => ({ ...v, op: 'set', value, expect: valueAt(v.x, v.y, v.z) });
    const step = (v: { x: number; y: number; z: number }, before: number, after: number) => ({ edits: [{ ...v, before, after }] });
    const stateOf = () => kv.dump('state')[0]![1] as StateRecord;
    expect(stateOf().flushSeq).toBe(0);
    const [A, B, D] = [spot(0, 3, 3), spot(1, 5, 5), spot(-1, 7, 7)];
    const failed = { type: 'flushed', ok: false, status: 'abort', errorName: 'QuotaExceededError' };
    // A pending `record` (as an older generator's open sends), for the next committed flush.
    const world = kv.dump('worlds')[0]![1] as WorldRecord;
    p.sim.record({ ...world, name: 'Renamed' });
    // 1: the 2 s tick after a step on A (column C), refused for quota.
    kv.failAt(0, 'QuotaExceededError');
    expect(await settle(p.actionPost([set(A, val(STONE))]))).toMatchObject({ ok: true });
    await until(() => p.results.length === 1);
    expect(p.results[0]).toMatchObject(failed);
    expect([...p.visible]).toEqual([QUOTA_NOTICE]);
    expect(QUOTA_NOTICE).toBe('Not saving: the browser\'s storage is full. Free space, or export your worlds from Load world.');
    // 2: the next tick posts again with nothing new (the failed flush counts as changed); refused again.
    kv.failAt(0, 'QuotaExceededError');
    await until(() => p.results.length === 2);
    expect(p.results[1]).toMatchObject(failed);
    expect(p.flushes).toHaveLength(2);
    // The world keeps editing: a step on B (column C + (1, 0)); 3: `pagehide` posts at once, refused.
    expect(await settle(p.actionPost([set(B, val(GLASS))]))).toMatchObject({ ok: true });
    kv.failAt(0, 'QuotaExceededError');
    p.events.get('pagehide')!();
    expect(p.flushes).toHaveLength(3);
    await until(() => p.results.length === 3);
    expect(p.results[2]).toMatchObject(failed);
    expect([...p.visible]).toEqual([QUOTA_NOTICE]);
    // Nothing reached the KV: still the state as created.
    expect([kv.dump('diffs'), kv.dump('history'), stateOf().flushSeq, (kv.dump('worlds')[0]![1] as WorldRecord).name]).toEqual([[], [], 0, 'My world']);
    // 4: a step on D (column C + (−1, 0)); the next tick commits the union, the latest history and the record.
    expect(await settle(p.actionPost([set(D, val(DIRT))]))).toMatchObject({ ok: true });
    await until(() => p.results.length === 4);
    expect(p.results[3]).toMatchObject({ type: 'flushed', ok: true, flushSeq: 1, columns: 3 });
    expect(kv.dump('diffs').map(([k]) => k)).toEqual(
      [colKey(C[0], C[1]), colKey(C[0] + 1, C[1]), colKey(C[0] - 1, C[1])].sort((a, b) => a - b).map((k) => [ID, k]),
    );
    // The history step by step (SP5c spec §5): the index and each step's record, none of the failed flushes' kept.
    expect(kv.dump('history')).toEqual([[ID, { worldId: ID, done: [0, 1, 2], undone: [] }]]);
    expect(kv.dump('historySteps')).toEqual([[[ID, 0], step(A, NO_ENTRY, val(STONE))], [[ID, 1], step(B, NO_ENTRY, val(GLASS))], [[ID, 2], step(D, NO_ENTRY, val(DIRT))]]);
    expect(stateOf().flushSeq).toBe(1);
    expect((kv.dump('worlds')[0]![1] as WorldRecord).name).toBe('Renamed');
    expect([...p.visible]).toEqual([]);
    // The browser closes the connection (site data cleared): the next tick's flush answers `closed`, the notice shows,
    // and nothing posts after it, neither the tick nor `pagehide`.
    expect(await settle(p.actionPost([set(A, val(GLASS))]))).toMatchObject({ ok: true });
    kv.closeNow();
    await until(() => p.results.length === 5);
    expect(p.results[4]).toMatchObject({ type: 'flushed', ok: false, status: 'closed' });
    expect([...p.visible]).toEqual([CLOSED_NOTICE]);
    expect(CLOSED_NOTICE).toBe('Not saving: this browser\'s storage was closed. Reload to continue.');
    const posts = p.flushes.length;
    expect(await settle(p.actionPost([set(B, val(STONE))]))).toMatchObject({ ok: true });
    await vi.advanceTimersByTimeAsync(3 * AUTOSAVE_MS);
    p.events.get('pagehide')?.();
    await vi.advanceTimersByTimeAsync(10);
    expect(p.flushes.length).toBe(posts);
    expect(p.failures).toEqual([]);
    p.close();
  });

  test('Review Focus 1: one step on voxel A recorded and flushed first; then three steps on voxel B (distinct values) posted 50 ms apart, each reply 70 ms late; `pagehide` at 110 ms posts at once (no settled wait), its history holding A\'s step and B\'s first; after a reopen from the KV, Ctrl+Z ×3: B\'s first step dropped with `Can\'t undo there: the blocks changed`, A\'s step undone, and the third press finds nothing', async () => {
    vi.useFakeTimers();
    const kv = await created();
    let delay = 0;
    const one = await openPage(kv, () => delay);
    /** A voxel just above the surface of the centre column, at (lx, lz) in it. */
    const spot = (lx: number, lz: number) => {
      const x = 16 * C[0] + lx;
      const z = 16 * C[1] + lz;
      return { x, y: store.heightAt('worldSurface', x, z)! + 1, z };
    };
    const A = spot(3, 3);
    const B = spot(9, 12);
    const genA = valueAt(A.x, A.y, A.z);
    const genB = valueAt(B.x, B.y, B.z);
    const set = (v: { x: number; y: number; z: number }, value: number, expectV: number): Edit => ({ ...v, op: 'set', value, expect: expectV });
    // A: one step, recorded at its reply, then flushed with it.
    expect(await settle(one.actionPost([set(A, val(STONE), genA)]))).toMatchObject({ ok: true });
    expect(one.blockHistory.size).toBe(1);
    expect(await settle(one.autosave.flushNow())).toMatchObject({ ok: true });
    const stepA = { edits: [{ ...A, before: NO_ENTRY, after: val(STONE) }] };
    expect(one.flushes).toEqual([{ worldId: ID, done: [0], undone: [], steps: [{ id: 0, edits: stepA.edits }] }]);
    // B: three steps posted 50 ms apart, each reply 70 ms after its post (at 70, 120 and 170 ms).
    delay = 70;
    const values = [val(GLASS), val(DIRT), val(STONE)];
    const t0 = performance.now();
    const outs = [one.actionPost([set(B, values[0]!, genB)])];
    await vi.advanceTimersByTimeAsync(50);
    outs.push(one.actionPost([set(B, values[1]!, values[0]!)]));
    await vi.advanceTimersByTimeAsync(50);
    outs.push(one.actionPost([set(B, values[2]!, values[1]!)]));
    await vi.advanceTimersByTimeAsync(10);
    // 110 ms: B's first reply is in and its step recorded; the second and third are still out.
    expect(performance.now() - t0).toBe(110);
    expect([one.blockHistory.size, one.editPath.pending()]).toEqual([2, true]);
    one.events.get('pagehide')!();
    // Posted at once, with no settled wait: its history A's step and B's first.
    const stepB1 = { edits: [{ ...B, before: NO_ENTRY, after: values[0]! }] };
    expect(one.flushes).toHaveLength(2);
    // A's step was stored by the first flush: only B's first goes (SP5c spec §5, D28's lever 3).
    expect(one.flushes[1]).toEqual({ worldId: ID, done: [0, 1], undone: [], steps: [{ id: 1, edits: stepB1.edits }] });
    // The sim handles it after B's third edit (at 180 ms): the column with B's third value, the history as posted.
    await vi.advanceTimersByTimeAsync(100);
    expect((await Promise.all(outs)).map((o) => o.ok)).toEqual([true, true, true]);
    expect(one.results.map((r) => r.ok)).toEqual([true, true]);
    expect(kv.dump('history')).toEqual([[ID, { worldId: ID, done: [0, 1], undone: [] }]]);
    expect(kv.dump('historySteps')).toEqual([[[ID, 0], stepA], [[ID, 1], stepB1]]);
    one.close();
    expect(valueAt(B.x, B.y, B.z)).toBe(values[2]);
    // Reopened from the KV: the two saved steps.
    delay = 0;
    const two = await openPage(kv, () => delay);
    expect([two.blockHistory.size, two.blockHistory.redoSize]).toEqual([2, 0]);
    for (let i = 0; i < 3; i++) two.win.dispatchEvent(ctrlZ());
    await vi.advanceTimersByTimeAsync(50);
    // B's first step expects its glass, which B's third edit replaced: refused as changed, dropped; A's step undone;
    // the third press finds nothing and posts nothing.
    expect(two.posted).toEqual([
      [{ ...B, op: 'revert', value: 0, expect: values[0] }],
      [{ ...A, op: 'revert', value: 0, expect: val(STONE) }],
    ]);
    expect(two.shown).toEqual(['Can\'t undo there: the blocks changed', 'Undo · blocks']);
    expect([two.blockHistory.size, two.blockHistory.redoSize]).toEqual([0, 1]);
    expect([valueAt(A.x, A.y, A.z), valueAt(B.x, B.y, B.z)]).toEqual([genA, values[2]]);
    expect([...one.failures, ...two.failures]).toEqual([]);
    two.close();
  });

  test('the page restores a saved world\'s history, and creates its hotbar over `hotbarStorage` of the world\'s record (an unsaved world\'s stays in this browser, D29), which the autosave saves', () => {
    const src = readFileSync(new URL('../../src/ui/world/worldPage.ts', import.meta.url), 'utf8');
    expect(src).toMatch(/if \(saved !== null\) blockHistory\.restore\(saved\.history\.done, saved\.history\.undone\);\n\s+const actionPost = createActionPost/);
    expect(src).toMatch(/let worldHotbar: HotbarRecord = saved !== null \? saved\.state\.hotbar : STATE_BOUNDS\.normalizeHotbar\(null\);/);
    expect(src).toMatch(/const hotbar = createHotbar\(saved !== null \? hotbarStorage\(\(\) => worldHotbar, \(h\) => \{ worldHotbar = h; \}\) : storage\);/);
    expect(src).toMatch(/hotbar: \(\) => worldHotbar,\n\s+blockHistory,\n\s+historyIds: opened\.historyIds,\n(\s+\/\/.*\n)*\s+historyOwed: opened\.historyOwed,\n\s+sim: simClient!,/);
  });
});

describe('the world\'s lock in the page (SP5b spec §3.5, D24)', () => {
  const pageEvent = (type: 'pagehide' | 'pageshow', persisted: boolean): Event => Object.assign(new Event(type), { persisted });

  /** The page's lock on `win` and its autosave, whose `pagehide` trigger goes through the lock's `onPageHide`. */
  function page() {
    const order: string[] = [];
    const cleared: number[] = [];
    const win = new EventTarget();
    let reloads = 0;
    const lock = installWorldLock(win, { release: () => { order.push('release'); } }, () => { reloads++; });
    const hotbar = STATE_BOUNDS.normalizeHotbar(null);
    const blockHistory = createBlockHistory({
      post: (): Promise<EditOutcome> => Promise.resolve({ ok: false, why: 'failed' }),
      read: () => 0,
      generated: () => -1,
      pending: () => false,
      settled: () => Promise.resolve(),
      notices: { show() {} },
    });
    const autosave = createPageAutosave({
      worldId: 'w1',
      fly: { x: 0.5, y: 100, z: 0.5, yaw: 0, pitch: 0, mode: 'fly', speed: SPEED_DEFAULT },
      frame: { t: 0.5 },
      speedIndex: () => 0,
      storedTime: null,
      hotbar: () => hotbar,
      blockHistory,
      sim: { flush: () => { order.push('flush'); return new Promise<FlushedMsg>(() => {}); } },
      settled: () => Promise.resolve(),
      editsSince: () => 0,
      now: () => 1_700_000_000_000,
      clock: { now: () => 0, setInterval: () => 7, clearInterval: (id) => { cleared.push(id); }, setTimeout: () => 0, clearTimeout() {} },
      events: {
        on(type, f) {
          if (type === 'pagehide') return lock.onPageHide(f);
          win.addEventListener(type, f);
          return () => win.removeEventListener(type, f);
        },
        hidden: () => false,
      },
      onResult: () => {},
    });
    // As the page: the autosave stops once the lock is released at a `pagehide`.
    lock.onRelease(() => autosave.dispose());
    return { order, win, lock, autosave, reloads: () => reloads, cleared };
  }

  test('`pagehide` posts the flush before `release`; with nothing changed it only releases', () => {
    const changed = page();
    changed.autosave.markChanged();
    changed.win.dispatchEvent(pageEvent('pagehide', false));
    expect(changed.order).toEqual(['flush', 'release']);
    const same = page();
    same.win.dispatchEvent(pageEvent('pagehide', true));
    expect(same.order).toEqual(['release']);
  });

  test('a save that throws on `pagehide` still releases the lock', () => {
    const order: string[] = [];
    const win = new EventTarget();
    const lock = installWorldLock(win, { release: () => { order.push('release'); } }, () => {});
    lock.onPageHide(() => { throw new Error('boom'); });
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    win.dispatchEvent(pageEvent('pagehide', false));
    expect(order).toEqual(['release']);
    expect(errors).toHaveBeenCalledTimes(1);
    errors.mockRestore();
  });

  test('`pageshow` with `persisted` reloads; without it nothing', () => {
    const p = page();
    p.win.dispatchEvent(pageEvent('pageshow', false));
    expect(p.reloads()).toBe(0);
    p.win.dispatchEvent(pageEvent('pageshow', true));
    expect(p.reloads()).toBe(1);
  });

  test('a page restored from the back/forward cache posts nothing more: `pagehide` (persisted), `pageshow` (persisted), `markChanged`, `beforeunload` and `pagehide`', async () => {
    const p = page();
    p.autosave.markChanged();
    p.win.dispatchEvent(pageEvent('pagehide', true));
    expect(p.order).toEqual(['flush', 'release']);
    // The 2,000 ms timer stopped with the release, before the page is frozen.
    expect(p.cleared).toEqual([7]);
    p.win.dispatchEvent(pageEvent('pageshow', true));
    expect(p.reloads()).toBe(1);
    // The reload's unload: its `beforeunload` and second `pagehide`; the resumed timer's tick; a failure's flush.
    p.autosave.markChanged();
    p.win.dispatchEvent(new Event('beforeunload'));
    p.win.dispatchEvent(pageEvent('pagehide', false));
    await p.autosave.tick();
    expect(await p.autosave.flushNow()).toBeNull();
    expect(p.order).toEqual(['flush', 'release']);
  });

  test('the lock\'s saves and stops run once, at the first `pagehide`: a later one finds the lock released and runs nothing', () => {
    const order: string[] = [];
    const win = new EventTarget();
    const lock = installWorldLock(win, { release: () => { order.push('release'); } }, () => {});
    lock.onPageHide(() => { order.push('save'); });
    lock.onRelease(() => { order.push('stop'); });
    win.dispatchEvent(pageEvent('pagehide', true));
    expect(order).toEqual(['save', 'release', 'stop']);
    win.dispatchEvent(pageEvent('pagehide', false));
    expect(order).toEqual(['save', 'release', 'stop']);
  });

  test('the teardown releases and removes both listeners: a later `pagehide` posts nothing, a later `pageshow` reloads nothing', () => {
    const p = page();
    p.autosave.markChanged();
    p.lock.dispose();
    expect(p.order).toEqual(['release']);
    p.win.dispatchEvent(pageEvent('pagehide', false));
    p.win.dispatchEvent(pageEvent('pageshow', true));
    expect(p.order).toEqual(['release']);
    expect(p.reloads()).toBe(0);
  });

  test('the page wires it: the lock first in the open, before the sim exists; the autosave\'s `pagehide` through `onPageHide`; the teardown', () => {
    const src = readFileSync(new URL('../../src/ui/world/worldPage.ts', import.meta.url), 'utf8');
    const run = src.slice(src.indexOf('async function run(): Promise<void> {'));
    expect(run.indexOf('random: cryptoSeed, locks: navigatorLocks() });')).toBeGreaterThan(0);
    expect(run.indexOf('random: cryptoSeed, locks: navigatorLocks() });')).toBeLessThan(run.indexOf('createBrowserSim('));
    expect(run).toMatch(/const lock = installWorldLock\(window, saved\.lock, \(\) => location\.reload\(\)\);\n\s+worldLock = lock;\n\s+teardown\.push\(\(\) => lock\.dispose\(\)\);/);
    expect(run).toMatch(/if \(type === 'pagehide'\) return worldLock!\.onPageHide\(f\);/);
    expect(run).toMatch(/autosave = a;\n\s+teardown\.push\(\(\) => a\.dispose\(\)\);\n\s+\/\/[^\n]*\n\s+teardown\.push\(worldLock!\.onRelease\(\(\) => a\.dispose\(\)\)\);/);
    // A page disposed while it waited releases what the open took.
    expect(run).toMatch(/if \(state !== 'loading'\) \{\n\s+if \(r\.ok\) \{\n\s+r\.opened\.kv\.close\(\);\n\s+r\.opened\.lock\.release\(\);/);
  });
});

describe('D14\'s storage notices during play (`watchStorage`, SP5b spec §2.1, §3.8)', () => {
  /** A connection whose events the test emits, and the notices up. */
  function watched() {
    const listeners = new Set<(e: KvEvent) => void>();
    const kv: Pick<KV, 'onEvent'> = { onEvent: (f) => { listeners.add(f); return () => { listeners.delete(f); }; } };
    const visible = new Set<string>();
    const shows: string[] = [];
    const w = watchStorage({ show: (text) => { visible.add(text); shows.push(text); }, hide: (text) => { visible.delete(text); } }, kv);
    const emit = (e: KvEvent) => { for (const f of [...listeners]) f(e); };
    return { w, emit, visible, shows, listeners };
  }
  const ok: FlushedMsg = { type: 'flushed', id: 1, ok: true, flushSeq: 1, columns: 0, bytes: 0, syncMs: 0, commitMs: 0 };
  const abort = (errorName: string | null): FlushedMsg => ({ type: 'flushed', id: 1, ok: false, status: 'abort', errorName });

  test('`versionchange` shows `Reload to continue`; `blocked`, `Close other tabs of world-imaginer-voxel`; `closed`, the closed notice', () => {
    const { w, emit, visible, listeners } = watched();
    emit('versionchange');
    expect([...visible]).toEqual(['Reload to continue']);
    expect(RELOAD_NOTICE).toBe('Reload to continue');
    emit('blocked');
    expect(BLOCKED_NOTICE).toBe('Close other tabs of world-imaginer-voxel');
    emit('closed');
    expect([...visible]).toEqual([RELOAD_NOTICE, BLOCKED_NOTICE, CLOSED_NOTICE]);
    w.dispose();
    expect(listeners.size).toBe(0);
  });

  test('the quota notice shows once per run of failed flushes and hides at the next ok; another abort shows nothing of its own', () => {
    const { w, visible, shows } = watched();
    w.flushed(abort('AbortError'));
    w.flushed(abort(null));
    expect(shows).toEqual([]);
    w.flushed(abort('QuotaExceededError'));
    w.flushed(abort('QuotaExceededError'));
    // Another abort between them keeps it up (it hides only when a flush succeeds).
    w.flushed(abort('AbortError'));
    expect([...visible]).toEqual([QUOTA_NOTICE]);
    expect(shows).toEqual([QUOTA_NOTICE]);
    w.flushed(ok);
    expect([...visible]).toEqual([]);
    w.flushed(abort('QuotaExceededError'));
    expect(shows).toEqual([QUOTA_NOTICE, QUOTA_NOTICE]);
    w.flushed({ type: 'flushed', id: 2, ok: false, status: 'closed', errorName: null });
    expect([...visible]).toEqual([QUOTA_NOTICE, CLOSED_NOTICE]);
  });

  test('the page wires it: every `flushed` and the page\'s connection after the reveal, and `blocked` while the connection opens', () => {
    const src = readFileSync(new URL('../../src/ui/world/worldPage.ts', import.meta.url), 'utf8');
    expect(src).toMatch(/const storageNotices = watchStorage\(notices, saved\.kv\);/);
    expect(src).toMatch(/onResult: \(r\) => storageNotices\.flushed\(r\),/);
    expect(src).toMatch(/openIdbKV\(db, undefined, \(\) => loading\.warn\(BLOCKED_NOTICE\)\)/);
  });
});

describe('the selection tool in the page I: Q, the corners, the box and Ctrl+C (SP5c spec §1.1-§1.4, §2.1; D1, D2, D3, D5)', () => {
  const src = (): string => readFileSync(new URL('../../src/ui/world/worldPage.ts', import.meta.url), 'utf8');
  const SAVED_KEY = (a: Action): string => pageKeyName(a);
  /** The fake world the fake sim's `copy` reads: stone at y ≤ 69, air above. */
  const valueAt = (_x: number, y: number, _z: number): number => (y <= 69 ? STONE << 8 : AIR << 8);
  const boxValues = (b: { x0: number; y0: number; z0: number; w: number; h: number; d: number }): Uint32Array => {
    const v = new Uint32Array(b.w * b.h * b.d);
    let i = 0;
    for (let y = 0; y < b.h; y++) for (let z = 0; z < b.d; z++) for (let x = 0; x < b.w; x++) v[i++] = valueAt(b.x0 + x, b.y0 + y, b.z0 + z);
    return v;
  };
  type CopyBox = { x0: number; y0: number; z0: number; w: number; h: number; d: number };

  /**
   * `createSelectActions` over a fake sim (each `copy` answered from `valueAt`, or `unloaded`, or held until `release`),
   * the real clipboard store over a `MemoryKV` (or none), a recording view and notices, a fixed origin (movable).
   */
  function selectRig(o: { kv?: MemoryKV | null; editState?: 0 | 1 | 2 } = {}) {
    const tool = createSelectTool();
    const shown: Array<[string, number]> = [];
    const notices = { show: (text: string, ms: number) => { shown.push([text, ms]); } };
    const calls: unknown[][] = [];
    const labels: Array<string | null> = [];
    const view = {
      setSelectionBox: (...b: number[]) => { calls.push(['set', ...b]); },
      hideSelectionBox: () => { calls.push(['hide']); },
      setSelectLabel: (t: string | null) => { labels.push(t); },
    };
    const copies: Array<CopyBox & { gen: boolean }> = [];
    const held: Array<() => void> = [];
    const st = { hold: false, unloaded: false, fail: null as Error | null };
    const sim = {
      copy: (b: CopyBox, gen: boolean): Promise<CopiedMsg> => {
        copies.push({ x0: b.x0, y0: b.y0, z0: b.z0, w: b.w, h: b.h, d: b.d, gen });
        return new Promise<CopiedMsg>((resolve, reject) => {
          const go = (): void => {
            if (st.fail !== null) reject(st.fail);
            else if (st.unloaded) resolve({ type: 'copied', id: copies.length, values: null, generated: null, why: 'unloaded' });
            else resolve({ type: 'copied', id: copies.length, values: boxValues(b), generated: null, why: null });
          };
          if (st.hold) held.push(go);
          else go();
        });
      },
    };
    const kv = o.kv === undefined ? createMemoryKV() : o.kv;
    const clipboard = createClipboardStore({ kv: () => Promise.resolve(kv), notices });
    const origin = { x: 0, y: 0, z: 0 };
    const stopRepeat = vi.fn();
    const release = vi.fn();
    const editState = o.editState ?? 0;
    const actions = createSelectActions({
      tool, sim, editState: () => editState, clipboard, actionPost: () => Promise.resolve({ ok: false, why: 'failed' }), notices,
      keyName: SAVED_KEY, view, ghost: NO_GHOST, origin, body: () => ({ minX: 0, minY: 0, minZ: 0, maxX: 0, maxY: 0, maxZ: 0 }),
      stopRepeat, release,
    });
    const hit = createRayHit();
    const frame = (paused = false): void => actions.frame(hit, paused);
    const c = (x: number, y: number, z: number): Corner => ({ x, y, z });
    /** The stored clipboard, decoded, or null. */
    const stored = async () => {
      if (kv === null) return null;
      const [raw] = await kv.read([{ op: 'get', store: 'meta', key: CLIPBOARD_KEY }]);
      if (raw === undefined) return null;
      const d = decodeClipboard(raw);
      return d.ok ? { w: d.w, h: d.h, d: d.d, values: Array.from(d.values) } : 'unreadable';
    };
    const releaseHeld = async (): Promise<void> => {
      st.hold = false;
      for (const go of held.splice(0)) go();
      await flushMicrotasks();
    };
    return { tool, actions, shown, calls, labels, copies, st, kv, clipboard, origin, stopRepeat, release, frame, c, stored, releaseHeld };
  }

  /** Q, then corner 1 at (0, 60, 0) and corner 2 at (2, 61, 3): a 3 × 2 × 4 selection. */
  function selected(r: ReturnType<typeof selectRig>): void {
    r.actions.toggle();
    r.tool.mark(0, r.c(0, 60, 0));
    r.tool.mark(2, r.c(2, 61, 3));
  }

  describe('the click queue and the aim', () => {
    /** A stone floor at y 68 (or none) under an eye 4.5 blocks up looking straight down; the tool's clicks spied. */
    function clickRig() {
      let floor = true;
      const posted: Edit[] = [];
      const world = { origin: { x: 0, y: 0, z: 0 }, setOutline: () => {}, hideOutline: () => {} };
      const fly = { x: 0.5, y: 72.5, z: 0.5, yaw: 0, pitch: -90, mode: 'fly' as const };
      const read = {
        blockAt: (_x: number, y: number) => (floor && y === 68 ? STONE : AIR),
        fluidAt: () => 0,
      };
      const r = selectRig();
      const hotbar = createHotbar(null);
      const reached: number[] = [];
      const inner = toolClicks(r.tool, r.actions);
      const tool: ClickTool = {
        get mode() { return inner.mode; },
        mark: (b, h) => { reached.push(b); inner.mark(b, h); },
        confirm: () => { reached.push(2); inner.confirm(); },
        cancel: () => { reached.push(0); inner.cancel(); },
      };
      const clicks = createClickQueue({ post: (e) => { posted.push(e); }, hotbar, fly, walk: createWalkState(), editable: () => true, tool });
      let t = 0;
      const hold = createHoldRepeat({ enabled: () => true, pending: () => false, queue: (b) => clicks.push(b) });
      const stop = vi.spyOn(hold, 'stop');
      const aim = createAim({
        fly, world: world as never, locked: () => true, hud: true, clicks, repeat: { hold, now: () => t },
        reach: () => aimReach(r.tool, fly), selection: r.actions,
      });
      const onButton = routeButton({ toolOn: () => r.tool.mode !== 'off', clicks, hold, now: () => t, clickTime: () => t * 1000 });
      /** Frames 10 ms apart from `fromMs` to `toMs`. */
      const frames = (fromMs: number, toMs: number): void => {
        for (let ms = fromMs; ms <= toMs; ms += 10) {
          t = ms / 1000;
          aim.aim(read, false);
        }
      };
      return { ...r, posted, fly, read, aim, clicks, hotbar, reached, hold, stop, onButton, frames, setFloor: (on: boolean) => { floor = on; } };
    }

    test('with the tool on, LMB marks corner 1 and RMB corner 2 at the hit; a miss changes nothing; MMB does nothing; with the tool off the queue breaks and places as before', () => {
      const r = clickRig();
      r.actions.toggle();
      r.clicks.push(0);
      r.aim.aim(r.read, false);
      expect(r.tool.corner1).toEqual({ x: 0, y: 68, z: 0 });
      r.fly.x = 3.5;
      r.clicks.push(2);
      r.aim.aim(r.read, false);
      expect(r.tool.corner2).toEqual({ x: 3, y: 68, z: 0 });
      // MMB picks nothing into the hotbar.
      const slots = JSON.stringify(r.hotbar.slots);
      r.clicks.push(1);
      r.aim.aim(r.read, false);
      expect([JSON.stringify(r.hotbar.slots), r.hotbar.active]).toEqual([slots, 0]);
      // A miss marks nothing.
      r.setFloor(false);
      r.fly.x = 7.5;
      r.clicks.push(0);
      r.clicks.push(2);
      r.aim.aim(r.read, false);
      expect([r.tool.corner1, r.tool.corner2]).toEqual([{ x: 0, y: 68, z: 0 }, { x: 3, y: 68, z: 0 }]);
      expect(r.posted).toEqual([]);
      // The tool off: LMB breaks and RMB places, as before.
      r.setFloor(true);
      r.actions.toggle();
      r.clicks.push(0);
      r.aim.aim(r.read, false);
      expect(r.posted).toEqual([{ x: 7, y: 68, z: 0, op: 'set', looseFluid: true, value: AIR << 8, expect: STONE << 8 }]);
      r.clicks.push(2);
      r.aim.aim(r.read, false);
      expect(r.posted).toHaveLength(2);
      expect([r.posted[1]!.x, r.posted[1]!.y, r.posted[1]!.z, r.posted[1]!.expect]).toEqual([7, 69, 0, AIR << 8]);
      expect([r.tool.corner1, r.tool.corner2]).toEqual([{ x: 0, y: 68, z: 0 }, { x: 3, y: 68, z: 0 }]);
    });

    test('placing, RMB confirms and LMB cancels; MMB does nothing', () => {
      const r = clickRig();
      const confirm = vi.spyOn(r.actions, 'confirm');
      r.tool.place('paste');
      r.clicks.push(1);
      r.clicks.push(2);
      r.aim.aim(r.read, false);
      expect(confirm).toHaveBeenCalledTimes(1);
      expect(r.tool.mode).toBe('place');
      r.clicks.push(0);
      r.aim.aim(r.read, false);
      expect(r.tool.mode).toBe('select');
      expect(r.posted).toEqual([]);
    });

    test('with the tool on and hold repeat on, a held RMB over 2 s of frames queues exactly one press', () => {
      const r = clickRig();
      r.actions.toggle();
      r.onButton(2, true);
      r.frames(0, 2000);
      r.onButton(2, false);
      r.frames(2010, 2500);
      expect(r.reached).toEqual([2]);
      expect(r.tool.corner2).toEqual({ x: 0, y: 68, z: 0 });
      expect(r.posted).toEqual([]);
    });

    test('RMB held placing blocks with hold repeat on, then Q: over 2 s of frames no RMB reaches the tool (no corner 2 marked; `holdRepeat.stop()` called)', () => {
      for (const withStop of [true, false]) {
        const r = clickRig();
        // The page's `stopRepeat` is `holdRepeat.stop`; without it the held RMB keeps queuing into the tool.
        if (withStop) r.stopRepeat.mockImplementation(() => r.hold.stop());
        r.onButton(2, true);
        r.frames(0, 100);
        expect(r.posted).toHaveLength(1);
        selectToolAction('selectTool', r.actions);
        expect(r.tool.mode).toBe('select');
        expect(r.stopRepeat).toHaveBeenCalledTimes(1);
        r.frames(110, 2100);
        if (withStop) {
          expect(r.stop).toHaveBeenCalledTimes(1);
          expect(r.reached).toEqual([]);
          expect(r.tool.corner2).toBeNull();
        } else {
          // The case the stop exists for: a repeat already held keeps reaching the tool with no new press.
          expect(r.reached.length).toBeGreaterThan(1);
        }
      }
    });

    test('`routeButton`: with the tool off a press goes to the hold repeat; on, to the click queue at the click\'s time; a release always to the hold repeat', () => {
      const pushed: Array<[number, number | undefined]> = [];
      const hold = { down: vi.fn(), up: vi.fn() };
      let on = false;
      const route = routeButton({ toolOn: () => on, clicks: { push: (b, t) => { pushed.push([b, t]); } }, hold, now: () => 1.5, clickTime: () => 1500 });
      route(0, true);
      expect(hold.down).toHaveBeenCalledWith(0, 1.5);
      on = true;
      route(2, true);
      route(2, false);
      expect(pushed).toEqual([[2, 1500]]);
      expect(hold.down).toHaveBeenCalledTimes(1);
      expect(hold.up).toHaveBeenCalledWith(2, 1.5);
    });

    test('the aim casts with reach 32 while the tool is on (a block 20 away is hit), 6 and 10 otherwise', () => {
      const world = { origin: { x: 0, y: 0, z: 0 }, setOutline: () => {}, hideOutline: () => {} };
      const tool = createSelectTool();
      /** A single stone `below` blocks under the eye. */
      const cast = (below: number, mode: 'fly' | 'walk', on: boolean): boolean => {
        if ((tool.mode !== 'off') !== on) tool.toggle();
        const fly = { x: 0.5, y: 80.5, z: 0.5, yaw: 0, pitch: -90, mode };
        const read = { blockAt: (x: number, y: number, z: number) => (x === 0 && z === 0 && y === 80 - below ? STONE : AIR), fluidAt: () => 0 };
        const aim = createAim({ fly, world: world as never, locked: () => true, hud: true, reach: () => aimReach(tool, fly) });
        aim.aim(read, false);
        return aim.hit.hit;
      };
      expect([cast(20, 'fly', true), cast(20, 'walk', true), cast(31, 'walk', true), cast(33, 'fly', true)]).toEqual([true, true, true, false]);
      expect([cast(20, 'fly', false), cast(20, 'walk', false)]).toEqual([false, false]);
      expect([cast(9, 'fly', false), cast(9, 'walk', false), cast(5, 'walk', false)]).toEqual([true, false, true]);
      expect([aimReach({ mode: 'select' }, { mode: 'walk' }), aimReach({ mode: 'place' }, { mode: 'fly' })]).toEqual([SELECT_REACH, 32]);
      expect([aimReach({ mode: 'off' }, { mode: 'walk' }), aimReach({ mode: 'off' }, { mode: 'fly' })]).toEqual([6, 10]);
    });

    test('a paused frame (help, palette, place dialog, Settings, the map owning the controls) hides the box and clears queued clicks', () => {
      const r = clickRig();
      selected(r);
      r.aim.aim(r.read, false);
      expect(r.calls.at(-1)).toEqual(['set', 0, 60, 0, 3, 62, 4, SELECTION_YELLOW]);
      r.clicks.push(0);
      r.aim.aim(r.read, true);
      expect(r.calls.at(-1)).toEqual(['hide']);
      r.aim.aim(r.read, false);
      // The queued LMB was dropped unrun: corner 1 is still (0, 60, 0); the box shows again.
      expect(r.tool.corner1).toEqual({ x: 0, y: 60, z: 0 });
      expect(r.calls.at(-1)).toEqual(['set', 0, 60, 0, 3, 62, 4, SELECTION_YELLOW]);
      expect(src()).toMatch(/paused: \(\) => help\.isOpen \|\| palette\.isOpen \|\| placeDialog\.isOpen \|\| settingsPanel\.isOpen \|\| mapOverlay\.owner === 'map',/);
    });

    test('with the pointer free and with hud false the box still shows (rulings P25)', () => {
      for (const [locked, hud] of [[false, true], [true, false]] as const) {
        const r = selectRig();
        selected(r);
        const world = { origin: { x: 0, y: 0, z: 0 }, setOutline: () => {}, hideOutline: vi.fn() };
        const fly = { x: 0.5, y: 72.5, z: 0.5, yaw: 0, pitch: -90, mode: 'fly' as const };
        const read = { blockAt: (_x: number, y: number) => (y === 68 ? STONE : AIR), fluidAt: () => 0 };
        const aim = createAim({ fly, world: world as never, locked: () => locked, hud, reach: () => aimReach(r.tool, fly), selection: r.actions });
        aim.aim(read, false);
        expect(world.hideOutline).toHaveBeenCalled();
        expect(r.calls).toEqual([['set', 0, 60, 0, 3, 62, 4, SELECTION_YELLOW]]);
        // A miss still runs the frame step.
        r.tool.mark(0, r.c(1, 60, 0));
        aim.aim({ blockAt: () => AIR, fluidAt: () => 0 }, false);
        expect(r.calls.at(-1)).toEqual(['set', 1, 60, 0, 3, 62, 4, SELECTION_YELLOW]);
      }
    });
  });

  describe('Ctrl+C', () => {
    test('a copy: `Copied 3 × 2 × 4` for 1.5 s, one `copy` of the box without generated values, the clipboard written', async () => {
      const r = selectRig();
      selected(r);
      await r.actions.copy();
      expect(r.copies).toEqual([{ x0: 0, y0: 60, z0: 0, w: 3, h: 2, d: 4, gen: false }]);
      expect(r.shown).toEqual([['Copied 3 × 2 × 4', 1_500]]);
      expect(await r.stored()).toEqual({ w: 3, h: 2, d: 4, values: Array.from(boxValues({ x0: 0, y0: 60, z0: 0, w: 3, h: 2, d: 4 })) });
      expect([TOOL_DONE_MS, TOOL_NOTICE_MS, CLIPBOARD_FAILED_MS]).toEqual([1_500, 4_000, 6_000]);
    });

    test('fewer than two corners: `Mark two corners first: Q, then LMB and RMB` for 4 s and no `copy`', async () => {
      const r = selectRig();
      r.actions.toggle();
      await r.actions.copy();
      r.tool.mark(2, r.c(1, 2, 3));
      await r.actions.copy();
      expect(r.shown).toEqual([['Mark two corners first: Q, then LMB and RMB', 4_000], ['Mark two corners first: Q, then LMB and RMB', 4_000]]);
      expect(markTwoCorners((a) => (a === 'selectTool' ? 'K' : '?'))).toBe('Mark two corners first: K, then LMB and RMB');
      expect(r.copies).toEqual([]);
    });

    test('a side over 64: `The selection is larger than 64 blocks on a side` for 4 s and no `copy`; 64 a side copies', async () => {
      for (const [x1, y1, z1] of [[64, 60, 0], [0, 124, 0], [0, 60, -64]] as const) {
        const r = selectRig();
        r.actions.toggle();
        r.tool.mark(0, r.c(0, 60, 0));
        r.tool.mark(2, r.c(x1, y1, z1));
        await r.actions.copy();
        expect(r.shown).toEqual([['The selection is larger than 64 blocks on a side', 4_000]]);
        expect(r.copies).toEqual([]);
      }
      expect(SELECTION_TOO_LARGE).toBe('The selection is larger than 64 blocks on a side');
      const r = selectRig();
      r.actions.toggle();
      r.tool.mark(0, r.c(0, 0, 0));
      r.tool.mark(2, r.c(63, 63, 63));
      await r.actions.copy();
      expect(r.shown).toEqual([['Copied 64 × 64 × 64', 1_500]]);
    });

    test('a selection reaching an unloaded column: `Part of the selection is not loaded: come closer and try again` for 4 s, the clipboard unwritten', async () => {
      const r = selectRig();
      selected(r);
      r.st.unloaded = true;
      await r.actions.copy();
      expect(r.copies).toHaveLength(1);
      expect(r.shown).toEqual([['Part of the selection is not loaded: come closer and try again', 4_000]]);
      expect(SELECTION_UNLOADED).toBe('Part of the selection is not loaded: come closer and try again');
      expect(await r.stored()).toBeNull();
    });

    test('a failed clipboard write: `Could not keep the clipboard (storage full)` for 6 s, the memory copy kept', async () => {
      const kv = createMemoryKV();
      const r = selectRig({ kv });
      selected(r);
      kv.failAt(0, 'QuotaExceededError');
      await r.actions.copy();
      expect(r.shown).toEqual([[`Could not keep the clipboard (${backupFailureReason('QuotaExceededError')})`, 6_000]]);
      expect(r.shown[0]![0]).toBe('Could not keep the clipboard (storage full)');
      const read = await r.clipboard.read();
      expect([read.clip?.w, read.clip?.h, read.clip?.d]).toEqual([3, 2, 4]);
    });

    test('the first copy without storage: D15\'s notice for 6 s once, and `Copied` each time', async () => {
      const r = selectRig({ kv: null });
      selected(r);
      await r.actions.copy();
      await r.actions.copy();
      expect(r.shown).toEqual([[NO_STORAGE_NOTICE, 6_000], ['Copied 3 × 2 × 4', 1_500], ['Copied 3 × 2 × 4', 1_500]]);
    });

    test('a copy while an Apply regenerates reads and writes the clipboard', async () => {
      const r = selectRig({ editState: 2 });
      selected(r);
      await r.actions.copy();
      expect(r.copies).toHaveLength(1);
      expect(r.shown).toEqual([['Copied 3 × 2 × 4', 1_500]]);
      expect((await r.stored()) !== null).toBe(true);
    });

    test('Ctrl+C with the tool off, or placing, does nothing; with focus in a text field nothing resolves', async () => {
      const r = selectRig();
      r.tool.toggle();
      r.tool.mark(0, r.c(0, 60, 0));
      r.tool.mark(2, r.c(2, 61, 3));
      r.tool.toggle();
      expect(r.tool.mode).toBe('off');
      selectToolAction('copy', r.actions);
      r.tool.place('paste');
      selectToolAction('copy', r.actions);
      await flushMicrotasks();
      expect([r.copies, r.shown]).toEqual([[], []]);
      // Through the input layer: a focused text field resolves nothing; without it Ctrl+C resolves `copy`.
      const resolved: Action[] = [];
      let text = true;
      const target = Object.assign(new EventTarget(), { requestPointerLock: () => Promise.resolve() });
      const doc = Object.assign(new EventTarget(), { pointerLockElement: null as unknown });
      const input = attachInput(target as unknown as HTMLElement, {
        onAction: (a) => resolved.push(a),
        onLook: () => {},
        isTextFocus: () => text,
        active: () => true,
        doc: doc as unknown as Pick<Document, 'addEventListener' | 'removeEventListener' | 'pointerLockElement'>,
        win: new EventTarget() as unknown as Pick<Window, 'addEventListener' | 'removeEventListener'>,
      });
      const ctrlC = () => Object.assign(new Event('keydown', { cancelable: true }), { code: 'KeyC', key: 'c', ctrlKey: true, altKey: false, metaKey: false, shiftKey: false, repeat: false });
      const e = ctrlC();
      doc.dispatchEvent(e);
      expect([resolved, e.defaultPrevented]).toEqual([[], false]);
      text = false;
      doc.dispatchEvent(ctrlC());
      expect(resolved).toEqual(['copy']);
      input.dispose();
    });

    test('a copy rejected with `SimFailed` leaves `busy()` false, shows no notice of its own and raises no unhandled rejection (rulings P2)', async () => {
      const unhandled: unknown[] = [];
      const listener = (e: unknown): void => { unhandled.push(e); };
      process.on('unhandledRejection', listener);
      try {
        const r = selectRig();
        selected(r);
        r.st.fail = new SimFailed('the sim stopped');
        await r.actions.copy();
        await flushMicrotasks();
        expect([r.actions.busy(), r.shown, unhandled]).toEqual([false, [], []]);
        expect(await r.stored()).toBeNull();
      } finally {
        process.off('unhandledRejection', listener);
      }
    });
  });

  describe('the box and the label', () => {
    test('Q, then one mark: a one-block yellow box at the corner and the label `Corner 1 at x, y, z: RMB marks corner 2`; Ctrl+C then shows `Mark two corners first: Q, then LMB and RMB`', async () => {
      const r = selectRig();
      r.frame();
      expect([r.labels, r.calls]).toEqual([[null], []]);
      r.actions.toggle();
      r.frame();
      expect(r.labels.at(-1)).toBe('Selection tool: LMB marks corner 1, RMB corner 2');
      expect(r.calls).toEqual([]);
      r.tool.mark(0, r.c(5, 64, -3));
      r.frame();
      expect(r.calls).toEqual([['set', 5, 64, -3, 6, 65, -2, SELECTION_YELLOW]]);
      expect(r.labels.at(-1)).toBe('Corner 1 at 5, 64, -3: RMB marks corner 2');
      await r.actions.copy();
      expect(r.shown).toEqual([['Mark two corners first: Q, then LMB and RMB', 4_000]]);
      // At rest nothing is written again.
      const n = [r.calls.length, r.labels.length];
      for (let i = 0; i < 100; i++) r.frame();
      expect([r.calls.length, r.labels.length]).toEqual(n);
    });

    test('Q, then two marks: the box shown in yellow and the label `Selection 3 × 2 × 4 (24 blocks) · Ctrl+C copy · Ctrl+X cut · N move · Ctrl+V paste`', () => {
      const r = selectRig();
      selected(r);
      r.frame();
      expect(r.calls).toEqual([['set', 0, 60, 0, 3, 62, 4, SELECTION_YELLOW]]);
      expect(r.labels.at(-1)).toBe('Selection 3 × 2 × 4 (24 blocks) · Ctrl+C copy · Ctrl+X cut · N move · Ctrl+V paste');
    });

    test('a 65-wide selection: the box red and the over-64 label', () => {
      const r = selectRig();
      r.actions.toggle();
      r.tool.mark(0, r.c(-10, 60, 0));
      r.tool.mark(2, r.c(54, 60, 0));
      r.frame();
      expect(r.calls).toEqual([['set', -10, 60, 0, 55, 61, 1, REFUSED_RED]]);
      expect(r.labels.at(-1)).toBe('Selection 65 × 1 × 1: at most 64 blocks on a side');
    });

    test('Q again hides the box and the label; a third Q shows the kept corners\' box and label', () => {
      const r = selectRig();
      selected(r);
      r.frame();
      const label = r.labels.at(-1);
      r.actions.toggle();
      r.frame();
      expect([r.calls.at(-1), r.labels.at(-1)]).toEqual([['hide'], null]);
      r.actions.toggle();
      r.frame();
      expect([r.calls.at(-1), r.labels.at(-1)]).toEqual([['set', 0, 60, 0, 3, 62, 4, SELECTION_YELLOW], label]);
      // Each Q that turns the tool on stops the hold repeat (spec §1.2).
      expect(r.stopRepeat).toHaveBeenCalledTimes(2);
    });

    test('help opened and closed: the box shows again (rulings P8)', () => {
      const r = selectRig();
      selected(r);
      r.frame();
      r.frame(true);
      r.frame(true);
      expect(r.calls).toEqual([['set', 0, 60, 0, 3, 62, 4, SELECTION_YELLOW], ['hide']]);
      // The label is not touched by a paused frame.
      expect(r.labels).toHaveLength(1);
      r.frame();
      expect(r.calls.at(-1)).toEqual(['set', 0, 60, 0, 3, 62, 4, SELECTION_YELLOW]);
      expect(r.labels).toHaveLength(1);
    });

    test('after an origin rebase the box covers the same world cells (rulings P8)', () => {
      const r = selectRig();
      selected(r);
      r.origin.x = 1024;
      r.origin.z = -2048;
      r.frame();
      expect(r.calls).toEqual([['set', -1024, 60, 2048, -1021, 62, 2052, SELECTION_YELLOW]]);
      r.origin.x = 2048;
      r.frame();
      expect(r.calls.at(-1)).toEqual(['set', -2048, 60, 2048, -2045, 62, 2052, SELECTION_YELLOW]);
      r.frame();
      expect(r.calls).toHaveLength(2);
      // The label does not move with the origin.
      expect(r.labels).toHaveLength(1);
    });

    test('`dispose` hides the box and the label, releases the clipboard\'s connection, and the frame and keys do nothing after it (rulings P29)', () => {
      const r = selectRig();
      selected(r);
      r.frame();
      r.actions.dispose();
      expect([r.calls.at(-1), r.labels.at(-1)]).toEqual([['hide'], null]);
      expect(r.release).toHaveBeenCalledTimes(1);
      const n = [r.calls.length, r.labels.length];
      r.actions.toggle();
      r.frame();
      r.actions.dispose();
      expect([r.calls.length, r.labels.length, r.tool.mode]).toEqual([...n, 'select']);
      expect(r.release).toHaveBeenCalledTimes(1);
    });
  });

  describe('one operation at a time (Review Focus 2)', () => {
    test('a second Ctrl+C while the first\'s `copy` is in flight posts no second `copy`; `busy()` is false after its reply and after a refusal', async () => {
      const r = selectRig();
      selected(r);
      r.st.hold = true;
      const first = r.actions.copy();
      expect(r.actions.busy()).toBe(true);
      await r.actions.copy();
      // While busy, Q and the tool's clicks are ignored too.
      r.actions.toggle();
      const clicks = toolClicks(r.tool, r.actions);
      clicks.mark(0, r.c(9, 9, 9));
      expect([r.copies.length, r.tool.mode, r.tool.corner1]).toEqual([1, 'select', { x: 0, y: 60, z: 0 }]);
      await r.releaseHeld();
      await first;
      expect([r.actions.busy(), r.shown]).toEqual([false, [['Copied 3 × 2 × 4', 1_500]]]);
      // A refusal (an unloaded column) also ends it.
      r.st.unloaded = true;
      r.st.hold = true;
      const second = r.actions.copy();
      expect(r.actions.busy()).toBe(true);
      await r.releaseHeld();
      await second;
      expect([r.actions.busy(), r.copies.length]).toEqual([false, 2]);
    });
  });

  describe('the clipboard\'s `kv()` (SP5c spec §4.2, D26; rulings P12)', () => {
    const fakeKv = (): KV & { closed: number } => {
      const kv = createMemoryKV();
      return Object.assign(kv, { closed: 0, close() { (this as { closed: number }).closed++; } });
    };
    test('a saved world\'s own connection, never opened or closed here', async () => {
      const saved = fakeKv();
      const open = vi.fn(() => Promise.resolve(fakeKv()));
      const k = createClipboardKv({ saved, available: () => true, open });
      expect(await k.kv()).toBe(saved);
      k.close();
      expect([open.mock.calls.length, saved.closed]).toEqual([0, 0]);
    });
    test('an unsaved world opens `wi10` once, at the first call, and closes it at `close`; without IndexedDB, null and no open', async () => {
      const opened = fakeKv();
      const open = vi.fn(() => Promise.resolve(opened));
      const k = createClipboardKv({ saved: null, available: () => true, open });
      expect(open).not.toHaveBeenCalled();
      expect(await k.kv()).toBe(opened);
      expect(await k.kv()).toBe(opened);
      expect(open).toHaveBeenCalledTimes(1);
      k.close();
      await flushMicrotasks();
      expect(opened.closed).toBe(1);
      expect(await k.kv()).toBeNull();
      const none = vi.fn(() => Promise.resolve(fakeKv()));
      const n = createClipboardKv({ saved: null, available: () => false, open: none });
      expect([await n.kv(), none.mock.calls.length]).toEqual([null, 0]);
    });
    test('a failed open answers null from then on, with no retry; a close before the open settles closes it when it does', async () => {
      const open = vi.fn(() => Promise.reject(new Error('blocked')));
      const k = createClipboardKv({ saved: null, available: () => true, open });
      expect(await k.kv()).toBeNull();
      expect(await k.kv()).toBeNull();
      expect(open).toHaveBeenCalledTimes(1);
      let resolve!: (kv: KV) => void;
      const late = fakeKv();
      const slow = createClipboardKv({ saved: null, available: () => true, open: () => new Promise<KV>((r) => { resolve = r; }) });
      const pending = slow.kv();
      slow.close();
      resolve(late);
      expect(await pending).toBeNull();
      expect(late.closed).toBe(1);
    });
  });

  test('the page wires it: the tool\'s clicks, `routeButton`, the aim\'s reach and frame step, Q and Ctrl+C, the clipboard\'s `kv()`, the teardown', () => {
    const s = src();
    expect(s).toMatch(/const tool = createSelectTool\(\);/);
    expect(s).toMatch(/const clipboardKv = createClipboardKv\(\{ saved: saved\?\.kv \?\? null, available: idbAvailable, open: \(\) => openIdbKV\(SAVES_DB\) \}\);/);
    expect(s).toMatch(/const clipboardStore = createClipboardStore\(\{ kv: \(\) => clipboardKv\.kv\(\),/);
    expect(s).toMatch(/clipboard: clipboardStore,/);
    // The smoke's hook reads and drives this tool, these actions and this store (SP5c spec §10.8).
    expect(s).toMatch(/\.\.\.selectionHooks\(\{ tool, actions: selectActions, clipboard: clipboardStore \}\),/);
    expect(s).toMatch(/origin: world\.origin,/);
    expect(s).toMatch(/stopRepeat: \(\) => holdRepeat\.stop\(\),/);
    expect(s).toMatch(/release: \(\) => clipboardKv\.close\(\),/);
    expect(s).toMatch(/teardown\.push\(\(\) => selectActions\.dispose\(\)\);/);
    expect(s).toMatch(/case 'selectTool': case 'copy': case 'cut': case 'paste': case 'move':\s+case 'turn': case 'turnBack': case 'raise': case 'lower':\s+selectToolAction\(a, selectActions\);/);
    expect(s).toMatch(/tool: toolClicks\(tool, selectActions\),/);
    expect(s).toMatch(/onButton: routeButton\(\{ toolOn: \(\) => tool\.mode !== 'off', clicks, hold: holdRepeat, now: nowS, clickTime: \(\) => performance\.now\(\) \}\),/);
    expect(s).toMatch(/reach: \(\) => aimReach\(tool, fly\), selection: selectActions,/);
  });
});

describe('the selection tool in the page II: Ctrl+X (SP5c spec §2.2, §10.5; D6, D26)', () => {
  afterEach(() => {
    vi.useRealTimers();
  });
  type CutBox = { x0: number; y0: number; z0: number; w: number; h: number; d: number };
  const val = (state: number, fluid = 0): number => ((state << 8) | fluid) >>> 0;
  /** The 4 × 3 × 5 selection `selected` marks: corners (0, 59, 0) and (3, 61, 4). */
  const SEL: CutBox = { x0: 0, y0: 59, z0: 0, w: 4, h: 3, d: 5 };
  const LADDER_WATER = val(LADDER, WATER_SOURCE);

  /**
   * `createSelectActions` as the page wires its cut: a fake world (generated stone at y ≤ 60, air above, and the
   * DiffStore's entries: a dug hole at (0, 60, 0), a ladder holding water at (1, 61, 1), glass at (2, 61, 3)), a fake sim
   * whose `copy` reads it and whose `edits` apply a batch all or nothing (`'changed'` at the first `expect` that differs,
   * each edit's entry before and after as the sim's `prev` and `next`, a set equal to the generated value leaving no
   * entry), the real edit path with its gate over `st.editState`, the real block history and `createActionPost`, and the
   * real clipboard store over a `MemoryKV` (its `write` spied). `lava` names voxels ("x,y,z") generated as endless lava.
   */
  function cutRig(o: { writeDelayMs?: number; lava?: readonly string[] } = {}) {
    const tool = createSelectTool();
    const shown: Array<[string, number]> = [];
    const notices = { show: (text: string, ms: number) => { shown.push([text, ms]); }, hide: () => {} };
    const st = {
      editState: 0 as 0 | 1 | 2,
      refuse: null as 'changed' | 'full' | 'noProto' | 'unloaded' | 'regenerating' | null,
      failEdits: false,
      unloadedCopy: false,
      /** The sim gives every cell its generated value back, as a cut of a spring's own voxel (SP7e spec §6.4). */
      givesBack: false,
    };
    const key = (x: number, y: number, z: number): string => `${x},${y},${z}`;
    const gen = (x: number, y: number, z: number): number => o.lava?.includes(key(x, y, z)) === true ? val(AIR, LAVA_SOURCE) : y <= 60 ? val(STONE) : val(AIR);
    const entries = new Map<string, number>([[key(0, 60, 0), val(AIR)], [key(1, 61, 1), LADDER_WATER], [key(2, 61, 3), val(GLASS)]]);
    const valueAt = (x: number, y: number, z: number): number => entries.get(key(x, y, z)) ?? gen(x, y, z);
    const read = (b: CutBox, at = valueAt): Uint32Array => {
      const v = new Uint32Array(b.w * b.h * b.d);
      let i = 0;
      for (let y = 0; y < b.h; y++) for (let z = 0; z < b.d; z++) for (let x = 0; x < b.w; x++) v[i++] = at(b.x0 + x, b.y0 + y, b.z0 + z);
      return v;
    };
    const copies: CutBox[] = [];
    const posted: Edit[][] = [];
    const reply = (refused: EditedMsg['refused'], prev: Uint32Array, next: Uint32Array): EditedMsg => ({
      type: 'edited', id: posted.length, prev, next, dirty: new Float64Array(0), entryAdded: new Float64Array(0), entryRemoved: new Float64Array(0),
      refused, relightMs: 0, editMs: 0, limboMax: 0, subBatchMaxMs: 0, pending: 0,
      gathered: new Int32Array(0), gatheredPrev: new Uint32Array(0), gatheredNext: new Uint32Array(0),
      takenFluid: 0, takenEighths: 0,
    });
    const sim = {
      failed: false,
      copy: (b: CutBox, generated: boolean): Promise<CopiedMsg> => {
        copies.push({ x0: b.x0, y0: b.y0, z0: b.z0, w: b.w, h: b.h, d: b.d });
        return Promise.resolve(st.unloadedCopy
          ? { type: 'copied', id: copies.length, values: null, generated: null, why: 'unloaded' }
          : { type: 'copied', id: copies.length, values: read(b), generated: generated ? read(b, gen) : null, why: null });
      },
      edits: (e: readonly Edit[]): Promise<EditedMsg> => {
        posted.push([...e]);
        if (st.failEdits) return Promise.reject(new SimFailed('the sim stopped'));
        if (st.refuse !== null) return Promise.resolve(reply(st.refuse, new Uint32Array(0), new Uint32Array(0)));
        const after = new Map(entries);
        const prev = new Uint32Array(e.length);
        const next = new Uint32Array(e.length);
        for (let i = 0; i < e.length; i++) {
          const { x, y, z } = e[i]!;
          const k = key(x, y, z);
          if ((after.get(k) ?? gen(x, y, z)) !== e[i]!.expect) return Promise.resolve(reply('changed', new Uint32Array(0), new Uint32Array(0)));
          prev[i] = after.get(k) ?? NO_ENTRY;
          if (e[i]!.op === 'revert' || st.givesBack || e[i]!.value === gen(x, y, z)) after.delete(k);
          else after.set(k, e[i]!.value);
          next[i] = after.get(k) ?? NO_ENTRY;
        }
        entries.clear();
        for (const [k, v] of after) entries.set(k, v);
        return Promise.resolve(reply(null, prev, next));
      },
    };
    const editPath = createEditPath({
      sim,
      coordinator: { editState: () => st.editState, simPin() {}, simUnpin() {}, markEdited() {} },
      latency: createEditLatency(),
      now: () => performance.now(),
      notices,
    });
    const blockHistory = createBlockHistory({ post: editPath.post, read: valueAt, generated: () => -1, pending: editPath.pending, settled: editPath.settled, notices });
    const recording = createActionPost({ post: editPath.post, record: blockHistory.record });
    /** Each action post's third argument: the tool it names, or undefined (a click's). */
    const tools: Array<ToolKind | undefined> = [];
    const actionPost: typeof recording = (edits, tClick, kind) => {
      tools.push(kind);
      return recording(edits, tClick, kind);
    };
    const kv = createMemoryKV({ writeDelayMs: o.writeDelayMs ?? 0 });
    const clipboard = createClipboardStore({ kv: () => Promise.resolve(kv), notices });
    const writes = vi.spyOn(clipboard, 'write');
    const actions = createSelectActions({
      tool, sim, editState: () => st.editState, clipboard, actionPost, notices, keyName: pageKeyName,
      view: { setSelectionBox() {}, hideSelectionBox() {}, setSelectLabel() {} }, ghost: NO_GHOST, origin: { x: 0, y: 0, z: 0 },
      body: () => ({ minX: 0, minY: 0, minZ: 0, maxX: 0, maxY: 0, maxZ: 0 }), stopRepeat() {},
    });
    /** The stored clipboard, decoded, or null. */
    const stored = async () => {
      const [raw] = await kv.read([{ op: 'get', store: 'meta', key: CLIPBOARD_KEY }]);
      if (raw === undefined) return null;
      const d = decodeClipboard(raw);
      return d.ok ? { w: d.w, h: d.h, d: d.d, values: Array.from(d.values) } : 'unreadable';
    };
    /** The box's cells now, as a stored clipboard of them would read. */
    const cells = (b: CutBox = SEL) => ({ w: b.w, h: b.h, d: b.d, values: Array.from(read(b)) });
    /** Q, then the two corners (`a` and `b` default to the 4 × 3 × 5 selection's). */
    const select = (a: Corner = { x: 0, y: 59, z: 0 }, b: Corner = { x: 3, y: 61, z: 4 }): void => {
      if (tool.mode === 'off') actions.toggle();
      tool.mark(0, a);
      tool.mark(2, b);
    };
    return { tool, actions, click: recording, shown, st, entries, key, valueAt, copies, posted, tools, blockHistory, kv, clipboard, writes, stored, cells, select };
  }

  /** Real timers: lets every pending promise and zero-delay timer run. */
  async function jobs(): Promise<void> {
    for (let i = 0; i < 5; i++) await flushMicrotasks();
  }

  test('Ctrl+X with one corner: `Mark two corners first: Q, then LMB and RMB` 4 s; with a 65-wide selection: `The selection is larger than 64 blocks on a side` 4 s; neither posts a `copy`', async () => {
    const r = cutRig();
    r.actions.toggle();
    r.tool.mark(2, { x: 1, y: 60, z: 1 });
    await r.actions.cut();
    expect(r.shown).toEqual([['Mark two corners first: Q, then LMB and RMB', 4_000]]);
    r.shown.length = 0;
    r.select({ x: 0, y: 59, z: 0 }, { x: 64, y: 59, z: 0 });
    await r.actions.cut();
    expect(r.shown).toEqual([['The selection is larger than 64 blocks on a side', 4_000]]);
    expect([r.copies, r.posted, r.writes.mock.calls.length]).toEqual([[], [], 0]);
    // A copy answered `unloaded` (a column not Published): D5's notice, nothing written or posted.
    r.shown.length = 0;
    r.select();
    r.st.unloadedCopy = true;
    await r.actions.cut();
    expect(r.shown).toEqual([['Part of the selection is not loaded: come closer and try again', 4_000]]);
    expect([r.copies.length, r.posted, r.writes.mock.calls.length]).toEqual([1, [], 0]);
  });

  test('a cut refused by the cap, by `unloaded` or by `regenerating` leaves the previous clipboard (`clipboard.write` never called), each with its `Can\'t cut: …` text', async () => {
    const cases: Array<[string, (r: ReturnType<typeof cutRig>) => void, string]> = [
      // 64 × 64 × 64 of generated stone (y −3 … 60) but the dug hole at (0, 60, 0): 262,143 changed blocks.
      ['cap', (r) => { r.select({ x: 0, y: -3, z: 0 }, { x: 63, y: 60, z: 63 }); }, 'Can\'t cut: it would change 262,143 blocks; at most 32,768 at once'],
      ['unloaded', (r) => { r.select(); r.st.editState = 1; }, 'Can\'t cut: part of it is not loaded'],
      ['regenerating', (r) => { r.select(); r.st.editState = 2; }, 'Can\'t cut: the world is regenerating'],
    ];
    for (const [name, arrange, text] of cases) {
      const r = cutRig();
      // The previous clipboard: a copy of one block of stone.
      r.select({ x: 9, y: 50, z: 9 }, { x: 9, y: 50, z: 9 });
      await r.actions.copy();
      const previous = await r.stored();
      expect(previous, name).toEqual({ w: 1, h: 1, d: 1, values: [val(STONE)] });
      r.writes.mockClear();
      r.shown.length = 0;
      arrange(r);
      const before = r.cells();
      await r.actions.cut();
      expect(r.shown, name).toEqual([[text, 4_000]]);
      expect([r.writes.mock.calls.length, r.posted.length, r.blockHistory.size], name).toEqual([0, 0, 0]);
      expect(await r.stored(), name).toEqual(previous);
      expect(r.cells(), name).toEqual(before);
      expect(r.actions.busy(), name).toBe(false);
    }
  });

  test('an Apply started while the cut\'s clipboard write is pending (`writeDelayMs` 200; `editState` 2 from 100 ms): `Can\'t cut: the world is regenerating`, no `edits` posted, every cell unchanged, the clipboard holding the selection; a column unloaded meanwhile the same with `part of it is not loaded`', async () => {
    vi.useFakeTimers();
    for (const [state, text] of [[2, 'Can\'t cut: the world is regenerating'], [1, 'Can\'t cut: part of it is not loaded']] as const) {
      const r = cutRig({ writeDelayMs: 200 });
      r.select();
      const before = r.cells();
      setTimeout(() => { r.st.editState = state; }, 100);
      const p = r.actions.cut();
      await vi.advanceTimersByTimeAsync(300);
      await p;
      expect(r.shown).toEqual([[text, 4_000]]);
      expect([r.posted.length, r.blockHistory.size, r.writes.mock.calls.length]).toEqual([0, 0, 1]);
      expect(r.cells()).toEqual(before);
      expect(await r.stored()).toEqual(before);
      // The box as it was.
      expect([r.tool.mode, r.tool.selection()]).toEqual(['select', SEL]);
    }
  });

  test('a failed clipboard write (`failAt(0, \'QuotaExceededError\')`) posts nothing and shows `Could not keep the clipboard (…): nothing was cut` for 6 s', async () => {
    const r = cutRig();
    r.select();
    const before = r.cells();
    r.kv.failAt(0, 'QuotaExceededError');
    await r.actions.cut();
    expect(r.shown).toEqual([['Could not keep the clipboard (storage full): nothing was cut', 6_000]]);
    expect([r.posted.length, r.blockHistory.size, r.writes.mock.calls.length, r.actions.busy()]).toEqual([0, 0, 1, false]);
    expect(r.cells()).toEqual(before);
    expect(await r.stored()).toBeNull();
  });

  test('the post is issued only after the write\'s `complete` (a `MemoryKV` with `writeDelayMs` 200: no `edits` before 200 ms)', async () => {
    vi.useFakeTimers();
    const r = cutRig({ writeDelayMs: 200 });
    r.select();
    const before = r.cells();
    const p = r.actions.cut();
    await vi.advanceTimersByTimeAsync(199);
    // The write is pending (nothing in `meta` yet), and no `edits` is posted.
    expect([r.copies.length, r.writes.mock.calls.length, r.posted.length, r.kv.dump('meta'), r.actions.busy()]).toEqual([1, 1, 0, [], true]);
    await vi.advanceTimersByTimeAsync(1);
    await p;
    expect(r.posted.length).toBe(1);
    expect(await r.stored()).toEqual(before);
    expect(r.shown).toEqual([['Cut 4 × 3 × 5', 1_500]]);
  });

  test('a cut posts as \'cut\', its step\'s mark (SP7e spec §6.3)', async () => {
    const r = cutRig();
    r.select();
    await r.actions.cut();
    expect(r.shown).toEqual([['Cut 4 × 3 × 5', 1_500]]);
    expect(r.tools).toEqual(['cut']);
    expect(r.blockHistory.snapshot().done.map((s) => s.tool)).toEqual(['cut']);
  });

  test('a cut whose every cell the sim gives back shows `Cut 4 × 1 × 5` and is no step (SP7e spec §6.4)', async () => {
    const r = cutRig();
    r.st.givesBack = true;
    r.select({ x: 0, y: 59, z: 0 }, { x: 3, y: 59, z: 4 });
    await r.actions.cut();
    expect(r.shown).toEqual([['Cut 4 × 1 × 5', 1_500]]);
    expect([r.posted.length, r.posted[0]!.length]).toEqual([1, 20]);
    expect([r.blockHistory.size, r.blockHistory.version]).toEqual([0, 0]);
  });

  test('a cut that gives everything back: the notice says Cut, the history and its version do not move, and the next undo takes the step before', async () => {
    const r = cutRig({ lava: ['20,50,20', '21,50,20'] });
    // One click's step, elsewhere.
    expect((await r.click([{ x: 9, y: 61, z: 9, op: 'set', value: val(GLASS), expect: val(AIR), looseFluid: true }])).ok).toBe(true);
    const version = r.blockHistory.version;
    expect(r.blockHistory.size).toBe(1);
    r.st.givesBack = true;
    r.select({ x: 20, y: 50, z: 20 }, { x: 21, y: 50, z: 20 });
    await r.actions.cut();
    expect(r.shown).toEqual([['Cut 2 × 1 × 1', 1_500]]);
    expect(r.posted[1]!.map((e) => [e.x, e.value, e.expect, e.still, e.tool])).toEqual([[20, 0, val(AIR, LAVA_SOURCE), true, true], [21, 0, val(AIR, LAVA_SOURCE), true, true]]);
    expect([r.blockHistory.size, r.blockHistory.version]).toEqual([1, version]);
    r.st.givesBack = false;
    r.blockHistory.undo();
    await jobs();
    expect(r.posted[2]).toEqual([{ x: 9, y: 61, z: 9, op: 'revert', value: 0, expect: val(GLASS) }]);
    expect([r.blockHistory.size, r.valueAt(9, 61, 9)]).toEqual([0, val(AIR)]);
  });

  test('a cut sends the dry cells generated as endless lava, and the clipboard holds what was there (SP7e spec §6.4)', async () => {
    const r = cutRig({ lava: ['20,50,20', '21,50,20'] });
    r.entries.set('20,50,20', val(AIR));
    r.select({ x: 20, y: 50, z: 20 }, { x: 21, y: 50, z: 20 });
    await r.actions.cut();
    expect(r.posted[0]!.map((e) => [e.x, e.expect])).toEqual([[20, val(AIR)], [21, val(AIR, LAVA_SOURCE)]]);
    expect(await r.stored()).toEqual({ w: 2, h: 1, d: 1, values: [val(AIR), val(AIR, LAVA_SOURCE)] });
  });

  test('a sim `\'changed\'` after the write: the clipboard holds the selection, every cell unchanged, `Can\'t cut: the blocks changed; try again`', async () => {
    vi.useFakeTimers();
    const r = cutRig({ writeDelayMs: 200 });
    r.select();
    const selection = r.cells();
    // At 100 ms, while the write is pending, a block of the selection changes (another edit's reply).
    setTimeout(() => { r.entries.set(r.key(3, 59, 4), val(DIRT)); }, 100);
    const p = r.actions.cut();
    await vi.advanceTimersByTimeAsync(300);
    await p;
    expect(r.shown).toEqual([['Can\'t cut: the blocks changed; try again', 4_000]]);
    expect(r.posted.length).toBe(1);
    expect(r.blockHistory.size).toBe(0);
    expect(await r.stored()).toEqual(selection);
    const now = r.cells();
    expect(now.values.filter((v, i) => v !== selection.values[i])).toEqual([val(DIRT)]);
    expect([r.valueAt(1, 61, 1), r.valueAt(2, 61, 3), r.valueAt(0, 59, 0)]).toEqual([LADDER_WATER, val(GLASS), val(STONE)]);
    expect([r.tool.mode, r.tool.selection(), r.actions.busy()]).toEqual(['select', SEL, false]);
  });

  test('an accepted cut is one step and `Cut 4 × 3 × 5`; Ctrl+Z restores every cell; a cut ladder\'s water goes with it (D6: every fluid goes)', async () => {
    const r = cutRig();
    r.select();
    const before = r.cells();
    await r.actions.cut();
    expect(r.shown).toEqual([['Cut 4 × 3 × 5', 1_500]]);
    expect(r.copies).toEqual([SEL]);
    // Every voxel that was not 0 (the dug hole is left out): 20 + 19 stone, the ladder and the glass.
    expect(r.posted.length).toBe(1);
    expect(r.posted[0]!.length).toBe(41);
    const beforeAt = (e: Edit): number => before.values[((e.y - SEL.y0) * SEL.d + (e.z - SEL.z0)) * SEL.w + (e.x - SEL.x0)]!;
    expect(r.posted[0]!.every((e) => e.op === 'set' && e.value === 0 && e.expect === beforeAt(e) && e.expect !== 0)).toBe(true);
    expect(r.cells().values.every((v) => v === 0)).toBe(true);
    // The ladder's water went with it: the voxel is 0, fluid byte included.
    expect(r.valueAt(1, 61, 1)).toBe(0);
    expect(r.posted[0]!.find((e) => e.x === 1 && e.y === 61 && e.z === 1)).toEqual({ x: 1, y: 61, z: 1, op: 'set', value: 0, expect: LADDER_WATER, still: true, tool: true });
    expect(r.blockHistory.size).toBe(1);
    expect(await r.stored()).toEqual(before);
    expect([r.tool.mode, r.tool.selection(), r.actions.busy()]).toEqual(['select', SEL, false]);
    r.blockHistory.undo();
    await jobs();
    expect([r.posted.length, r.blockHistory.size, r.blockHistory.redoSize]).toEqual([2, 0, 1]);
    expect(r.cells()).toEqual(before);
    expect(r.valueAt(1, 61, 1)).toBe(LADDER_WATER);
  });

  test('the sim\'s other refusals after the write: `\'unloaded\'` and `\'noProto\'` read `Can\'t cut: part of it is not loaded`, `\'regenerating\'` `Can\'t cut: the world is regenerating` (SP7e spec §6.4), `\'full\'` only the edit path\'s notice, the sim\'s failure nothing; each leaves the clipboard holding the selection and every cell unchanged', async () => {
    const cases: Array<[string, (r: ReturnType<typeof cutRig>) => void, Array<[string, number]>]> = [
      ['unloaded', (r) => { r.st.refuse = 'unloaded'; }, [['Can\'t cut: part of it is not loaded', 4_000]]],
      ['noProto', (r) => { r.st.refuse = 'noProto'; }, [['Can\'t cut: part of it is not loaded', 4_000]]],
      ['regenerating', (r) => { r.st.refuse = 'regenerating'; }, [['Can\'t cut: the world is regenerating', 4_000]]],
      ['full', (r) => { r.st.refuse = 'full'; }, [[EDIT_FULL_NOTICE, 4_000]]],
      ['failed', (r) => { r.st.failEdits = true; }, []],
    ];
    for (const [name, arrange, notices] of cases) {
      const r = cutRig();
      r.select();
      const before = r.cells();
      arrange(r);
      await r.actions.cut();
      expect(r.shown, name).toEqual(notices);
      expect([r.posted.length, r.blockHistory.size, r.actions.busy()], name).toEqual([1, 0, false]);
      expect(r.cells(), name).toEqual(before);
      expect(await r.stored(), name).toEqual(before);
    }
  });

  test('Review Focus 2: Ctrl+X twice 30 ms apart: one `copy`, one clipboard write, one `edits`, one step', async () => {
    vi.useFakeTimers();
    const r = cutRig({ writeDelayMs: 200 });
    r.select();
    selectToolAction('cut', r.actions);
    await vi.advanceTimersByTimeAsync(30);
    expect(r.actions.busy()).toBe(true);
    selectToolAction('cut', r.actions);
    await vi.advanceTimersByTimeAsync(500);
    expect([r.copies.length, r.writes.mock.calls.length, r.posted.length, r.blockHistory.size]).toEqual([1, 1, 1, 1]);
    expect(r.shown).toEqual([['Cut 4 × 3 × 5', 1_500]]);
    expect(r.actions.busy()).toBe(false);
  });

  test('Ctrl+X does nothing with the tool off or while placing', async () => {
    const r = cutRig();
    await r.actions.cut();
    r.select();
    r.actions.toggle();
    expect(r.tool.mode).toBe('off');
    await r.actions.cut();
    expect([r.shown, r.copies, r.posted]).toEqual([[], [], []]);
  });
});

describe('the selection tool in the page III: Ctrl+V, the ghost, turn, raise and RMB (SP5c spec §2.3, §2.5, §2.7, §2.8; D7, D9, D13, D15, D16)', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });
  type PBox = { x0: number; y0: number; z0: number; w: number; h: number; d: number };
  const val = (state: number, fluid = 0): number => ((state << 8) | fluid) >>> 0;
  const OAK_X = REGISTRY.parseStateKey('oak_log[axis=x]');
  const LADDER_WATER = val(LADDER, WATER_SOURCE);
  /**
   * X: a 3 × 2 × 2 clipboard (index `(y · d + z) · w + x`): stone, stone, glass / stone, dirt, stone on the bottom layer,
   * an x-axis log and a waterlogged ladder among air on the top one.
   */
  const X: Clipboard = {
    w: 3, h: 2, d: 2,
    values: new Uint32Array([
      val(STONE), val(STONE), val(GLASS), val(STONE), val(DIRT), val(STONE),
      val(OAK_X), 0, 0, 0, LADDER_WATER, 0,
    ]),
  };
  /** Y: another clipboard, 2 × 1 × 1 of dirt. */
  const Y: Clipboard = { w: 2, h: 1, d: 1, values: new Uint32Array([val(DIRT), val(DIRT)]) };
  const TAIL = ' · RMB pastes, LMB cancels · Wheel turns · ↑ ↓ raise or lower';

  /**
   * `createSelectActions` as the page wires its paste: a fake world (generated stone at y ≤ 60, air above, and the
   * DiffStore's entries), a fake sim whose `copy` reads it (after `st.copyDelayMs`, at the reply) and whose `edits` apply
   * a batch all or nothing (`'changed'` at the first `expect` that differs), the real edit path, block history and
   * `createActionPost`, the real clipboard store over a `MemoryKV`, a recording ghost host and label, the target reader
   * on the fake timers, and the page's aim (the click queue with `toolClicks`, the hold repeat, the reach) from an eye
   * 4.5 blocks over the ground at (0.5, 65.5, 0.5) looking straight down at the stone voxel (0, 60, 0).
   */
  function pasteRig(o: { kv?: MemoryKV; clipboard?: ClipboardStore; locked?: boolean; hud?: boolean } = {}) {
    const tool = createSelectTool();
    const shown: Array<[string, number]> = [];
    const notices = { show: (text: string, ms: number) => { shown.push([text, ms]); }, hide: () => {} };
    const st = {
      editState: 0 as 0 | 1 | 2,
      refuse: null as 'changed' | 'full' | 'noProto' | 'unloaded' | null,
      copyDelayMs: 0,
      copyFail: null as Error | null,
      unloadedCopy: false,
    };
    const gen = (_x: number, y: number, _z: number): number => (y <= 60 ? val(STONE) : 0);
    const key = (x: number, y: number, z: number): string => `${x},${y},${z}`;
    const entries = new Map<string, number>();
    const valueAt = (x: number, y: number, z: number): number => entries.get(key(x, y, z)) ?? gen(x, y, z);
    const read = (b: PBox): Uint32Array => {
      const v = new Uint32Array(b.w * b.h * b.d);
      let i = 0;
      for (let y = 0; y < b.h; y++) for (let z = 0; z < b.d; z++) for (let x = 0; x < b.w; x++) v[i++] = valueAt(b.x0 + x, b.y0 + y, b.z0 + z);
      return v;
    };
    const readGen = (b: PBox): Uint32Array => {
      const v = new Uint32Array(b.w * b.h * b.d);
      let i = 0;
      for (let y = 0; y < b.h; y++) for (let z = 0; z < b.d; z++) for (let x = 0; x < b.w; x++) v[i++] = gen(b.x0 + x, b.y0 + y, b.z0 + z);
      return v;
    };
    const copies: PBox[] = [];
    // Each `copy`'s `gen` flag, in order (a move's source is read with its generated values, §2.4).
    const gens: boolean[] = [];
    const posted: Edit[][] = [];
    const reply = (refused: EditedMsg['refused'], prev: Uint32Array, next: Uint32Array): EditedMsg => ({
      type: 'edited', id: posted.length, prev, next, dirty: new Float64Array(0), entryAdded: new Float64Array(0), entryRemoved: new Float64Array(0),
      refused, relightMs: 0, editMs: 0, limboMax: 0, subBatchMaxMs: 0, pending: 0,
      gathered: new Int32Array(0), gatheredPrev: new Uint32Array(0), gatheredNext: new Uint32Array(0),
      takenFluid: 0, takenEighths: 0,
    });
    const sim = {
      failed: false,
      copy: (b: PBox, withGen: boolean): Promise<CopiedMsg> => {
        copies.push({ x0: b.x0, y0: b.y0, z0: b.z0, w: b.w, h: b.h, d: b.d });
        gens.push(withGen);
        return new Promise<CopiedMsg>((resolve, reject) => {
          const go = (): void => {
            if (st.copyFail !== null) reject(st.copyFail);
            else if (st.unloadedCopy) resolve({ type: 'copied', id: copies.length, values: null, generated: null, why: 'unloaded' });
            else resolve({ type: 'copied', id: copies.length, values: read(b), generated: withGen ? readGen(b) : null, why: null });
          };
          if (st.copyDelayMs > 0) setTimeout(go, st.copyDelayMs);
          else go();
        });
      },
      edits: (e: readonly Edit[]): Promise<EditedMsg> => {
        posted.push([...e]);
        if (st.refuse !== null) return Promise.resolve(reply(st.refuse, new Uint32Array(0), new Uint32Array(0)));
        const after = new Map(entries);
        const prev = new Uint32Array(e.length);
        const next = new Uint32Array(e.length);
        for (let i = 0; i < e.length; i++) {
          const { x, y, z } = e[i]!;
          const k = key(x, y, z);
          if ((after.get(k) ?? gen(x, y, z)) !== e[i]!.expect) return Promise.resolve(reply('changed', new Uint32Array(0), new Uint32Array(0)));
          prev[i] = after.get(k) ?? NO_ENTRY;
          if (e[i]!.op === 'revert' || e[i]!.value === gen(x, y, z)) after.delete(k);
          else after.set(k, e[i]!.value);
          next[i] = after.get(k) ?? NO_ENTRY;
        }
        entries.clear();
        for (const [k, v] of after) entries.set(k, v);
        return Promise.resolve(reply(null, prev, next));
      },
    };
    const editPath = createEditPath({
      sim,
      coordinator: { editState: () => st.editState, simPin() {}, simUnpin() {}, markEdited() {} },
      latency: createEditLatency(),
      now: () => performance.now(),
      notices,
    });
    const blockHistory = createBlockHistory({ post: editPath.post, read: valueAt, generated: () => -1, pending: editPath.pending, settled: editPath.settled, notices });
    const recording = createActionPost({ post: editPath.post, record: blockHistory.record });
    /** Each action post's third argument: the tool it names, or undefined (a click's). */
    const tools: Array<ToolKind | undefined> = [];
    const actionPost: typeof recording = (edits, tClick, kind) => {
      tools.push(kind);
      return recording(edits, tClick, kind);
    };
    const kv = o.kv ?? createMemoryKV();
    const clipboard = o.clipboard ?? createClipboardStore({ kv: () => Promise.resolve(kv), notices });
    // The ghost host, recorded: `calls` in order (its box, the placements, the hides), the clipboard it was given.
    const g = { calls: [] as unknown[][], build: 'ready' as 'empty' | 'building' | 'ready' | 'tooMany', steps: 0, clip: null as null | { w: number; h: number; d: number; values: number[] } };
    const ghost = {
      setGhostBox: (...b: number[]) => { g.calls.push(['box', ...b]); },
      hideGhostBox: () => { g.calls.push(['hideBox']); },
      setGhost: (w: number, h: number, d: number, values: Uint32Array) => {
        g.calls.push(['ghost', w, h, d]);
        g.clip = { w, h, d, values: Array.from(values) };
      },
      ghostStep: () => { g.steps++; },
      placeGhost: (...p: number[]) => { g.calls.push(['place', ...p]); },
      hideGhost: () => { g.calls.push(['hide']); },
      ghostBuild: () => g.build,
      setReplaced: (x0: number, y0: number, z0: number, cells: Int32Array, count: number) => {
        g.calls.push(['replaced', x0, y0, z0, count, Array.from(cells.subarray(0, 3 * count))]);
      },
      hideReplaced: () => { g.calls.push(['hideReplaced']); },
    };
    const of = (kind: string): unknown[][] => g.calls.filter((c) => c[0] === kind).map((c) => c.slice(1));
    const last = (kind: string): unknown[] | undefined => of(kind).at(-1);
    const labels: Array<string | null> = [];
    const origin = { x: 0, y: 0, z: 0 };
    const fly = { x: 0.5, y: 65.5, z: 0.5, yaw: 0, pitch: -90, mode: 'fly' as const };
    const bodyBox: BodyBox = { minX: 0, minY: 0, minZ: 0, maxX: 0, maxY: 0, maxZ: 0 };
    const stopRepeat = vi.fn();
    const actions = createSelectActions({
      tool, sim, editState: () => st.editState, clipboard, actionPost, notices, keyName: pageKeyName,
      view: { setSelectionBox() {}, hideSelectionBox() {}, setSelectLabel: (t) => { labels.push(t); } },
      ghost, origin,
      body: () => bodyOf('fly', fly.x, fly.y, fly.z, bodyBox),
      stopRepeat: () => stopRepeat(),
      timers: { set: (f, ms) => setTimeout(f, ms) as unknown as number, clear: (id) => { clearTimeout(id); } },
    });
    // The page's aim over the fake world, with its click queue and hold repeat.
    const world = { origin, setOutline: () => {}, hideOutline: () => {} };
    const worldRead = { blockAt: (x: number, y: number, z: number) => valueAt(x, y, z) >>> 8, fluidAt: (x: number, y: number, z: number) => valueAt(x, y, z) & 0xff };
    const hotbar = createHotbar(null);
    const clicks = createClickQueue({
      post: (edit, t) => { void actionPost([edit], t); }, hotbar, fly, walk: createWalkState(), editable: placeEditable({ editState: () => st.editState }),
      tool: toolClicks(tool, actions),
    });
    let t = 0;
    const hold = createHoldRepeat({ enabled: () => true, pending: editPath.pending, queue: (b) => clicks.push(b) });
    stopRepeat.mockImplementation(() => hold.stop());
    const aim = createAim({
      fly, world: world as never, locked: () => o.locked ?? true, hud: o.hud ?? true, clicks, repeat: { hold, now: () => t },
      reach: () => aimReach(tool, fly), selection: actions,
    });
    const onButton = routeButton({ toolOn: () => tool.mode !== 'off', clicks, hold, now: () => t, clickTime: () => t * 1000 });
    /** One rendered frame 10 ms after the last. */
    const frame = (paused = false): void => {
      t += 0.01;
      aim.aim(worldRead, paused);
    };
    /** `ms` of frames, 10 ms apart, the fake timers advanced with them. */
    const run = async (ms: number, paused = false): Promise<void> => {
      for (let i = 0; i < ms; i += 10) {
        frame(paused);
        await vi.advanceTimersByTimeAsync(10);
      }
    };
    /** Ctrl+V, settled. */
    const paste = async (): Promise<void> => {
      const p = actions.paste();
      await vi.advanceTimersByTimeAsync(0);
      await p;
    };
    /** RMB's confirm, settled (`run` frames meanwhile). */
    const confirm = async (ms = 50): Promise<string> => {
      const p = actions.confirm();
      await run(ms);
      return p;
    };
    /** The ghost at the default aim: 3 × 2 × 2 X anchored on the top face of (0, 60, 0) at (−1, 61, −1). */
    const lookAt = (x: number, z: number): void => { fly.x = x + 0.5; fly.z = z + 0.5; fly.pitch = -90; };
    const sky = (): void => { fly.pitch = 90; };
    return {
      tool, actions, shown, st, entries, valueAt, read, copies, gens, posted, tools, blockHistory, actionPost, kv, clipboard, g, of, last, labels,
      origin, fly, stopRepeat, hold, clicks, aim, onButton, frame, run, paste, confirm, lookAt, sky, hotbar,
    };
  }
  type Rig = ReturnType<typeof pasteRig>;
  /** The box of X anchored at the default aim, as the ghost box writes it (x0 … z1). */
  const X_AT = [-1, 61, -1, 2, 63, 1];
  /** The label's last text. */
  const label = (r: Rig): string | null | undefined => r.labels.at(-1);
  /** The X clipboard kept, then Ctrl+V. */
  async function pasted(r: Rig, c: Clipboard = X): Promise<void> {
    await r.clipboard.write(c);
    await r.paste();
  }

  describe('Ctrl+V', () => {
    test('with the tool off it turns the tool on and shows the ghost at the first aim; with no aim since Ctrl+V, RMB does nothing', async () => {
      const r = pasteRig();
      await pasted(r);
      expect([r.tool.mode, r.tool.kind, r.stopRepeat.mock.calls.length]).toEqual(['place', 'paste', 1]);
      expect(r.g.clip).toEqual({ w: 3, h: 2, d: 2, values: Array.from(X.values) });
      // No aim yet: hidden, and RMB does nothing.
      r.sky();
      await r.run(200);
      expect([r.of('place'), r.of('box'), r.actions.ghostState().shown]).toEqual([[], [], false]);
      expect(await r.confirm()).toBe('');
      expect([r.copies, r.posted, r.shown]).toEqual([[], [], []]);
      expect(label(r)).toBe(`Paste 3 × 2 × 2 · counting…${TAIL}`);
      // The first aim: the ghost on the top face of the aimed stone, centred, its box cyan.
      r.lookAt(0, 0);
      r.frame();
      expect(r.of('place')).toEqual([[-1, 61, -1, 0]]);
      expect(r.of('box')).toEqual([[...X_AT, GHOST_CYAN]]);
      expect(r.actions.ghostState()).toEqual({ box: { x0: -1, y0: 61, z0: -1, w: 3, h: 2, d: 2 }, refusal: null, counts: null, shown: true });
      expect(r.g.steps).toBeGreaterThan(0);
    });

    test('the ghost\'s label over a clipboard of water only is the same text as over one of blocks of the same size (SP7e spec §13)', async () => {
      const texts = async (value: number): Promise<Array<string | null>> => {
        const r = pasteRig();
        await pasted(r, { w: 3, h: 2, d: 2, values: new Uint32Array(12).fill(value) });
        r.actions.placeAt(-1, 61, -1, true);
        await r.run(150);
        return r.labels;
      };
      const water = await texts(val(AIR, WATER_SOURCE));
      expect(water).toEqual(await texts(val(DIRT)));
      expect(water.at(-1)).toBe(`Paste 3 × 2 × 2 · 12 blocks change, 0 replaced${TAIL}`);
    });

    test('each paste row of Task 18\'s notice table with its time: no clipboard 4 s, unreadable 4 s, unknown types 6 s, a refusal 4 s, done 1.5 s', async () => {
      const r = pasteRig();
      await r.paste();
      expect(r.shown).toEqual([['The clipboard is empty: select a volume (Q) and copy it (Ctrl+C)', 4_000]]);
      expect([r.tool.mode, r.g.calls]).toEqual(['off', []]);
      r.shown.length = 0;
      await r.kv.write([{ op: 'put', store: 'meta', key: CLIPBOARD_KEY, value: { v: 2 } }]);
      await r.paste();
      expect(r.shown).toEqual([['The kept clipboard could not be read', 4_000]]);
      expect([r.tool.mode, r.g.calls]).toEqual(['off', []]);
      r.shown.length = 0;
      const enc = encodeClipboard(X.w, X.h, X.d, X.values);
      await r.kv.write(clipboardOps({ ...enc, keys: enc.keys.map((k) => (k === REGISTRY.stateKey(DIRT) ? 'dirt_of_a_later_version' : k)) }));
      await r.paste();
      expect(r.shown).toEqual([['1 blocks of unknown types became air', 6_000]]);
      r.shown.length = 0;
      // A refusal: over the body (the ghost pinned into the eye's cell).
      r.actions.placeAt(0, 64, 0, true);
      expect(await r.confirm()).toBe('Can\'t paste here: you are inside it');
      expect(r.shown).toEqual([['Can\'t paste here: you are inside it', 4_000]]);
      r.shown.length = 0;
      r.actions.placeAt(-1, 61, -1, true);
      expect(await r.confirm()).toBe('ok');
      expect(r.shown).toEqual([['Pasted 3 × 2 × 2', 1_500]]);
    });

    test('a clipboard with 3 unknown-key cells shows `3 blocks of unknown types became air` and the ghost, and RMB pastes air there', async () => {
      const r = pasteRig();
      const U: Clipboard = { w: 4, h: 1, d: 1, values: new Uint32Array([val(GLASS), val(DIRT), val(GLASS), val(GLASS)]) };
      const enc = encodeClipboard(U.w, U.h, U.d, U.values);
      await r.kv.write(clipboardOps({ ...enc, keys: enc.keys.map((k) => (k === REGISTRY.stateKey(GLASS) ? 'glass_of_a_later_version' : k)) }));
      await r.paste();
      expect(r.shown).toEqual([['3 blocks of unknown types became air', 6_000]]);
      expect(r.g.clip).toEqual({ w: 4, h: 1, d: 1, values: [0, val(DIRT), 0, 0] });
      expect(r.tool.mode).toBe('place');
      // Pinned into the ground (stone at y 60): the unknown cells write air there.
      r.actions.placeAt(5, 60, 5, true);
      r.frame();
      expect(r.actions.ghostState().shown).toBe(true);
      expect(await r.confirm()).toBe('ok');
      expect(r.posted).toEqual([[
        { x: 5, y: 60, z: 5, op: 'set', value: 0, expect: val(STONE), still: true, tool: true },
        { x: 6, y: 60, z: 5, op: 'set', value: val(DIRT), expect: val(STONE), still: true, tool: true },
        { x: 7, y: 60, z: 5, op: 'set', value: 0, expect: val(STONE), still: true, tool: true },
        { x: 8, y: 60, z: 5, op: 'set', value: 0, expect: val(STONE), still: true, tool: true },
      ]]);
      expect([r.valueAt(5, 60, 5), r.valueAt(6, 60, 5), r.valueAt(7, 60, 5), r.valueAt(8, 60, 5)]).toEqual([0, val(DIRT), 0, 0]);
    });

    test('RMB held placing blocks with hold repeat on, then Ctrl+V and an aim: over 2 s of frames no RMB reaches the tool (no confirm)', async () => {
      const r = pasteRig();
      await r.clipboard.write(X);
      const confirm = vi.spyOn(r.actions, 'confirm');
      const stop = vi.spyOn(r.hold, 'stop');
      r.onButton(2, true);
      await r.run(100);
      const placedBlocks = r.posted.length;
      expect(placedBlocks).toBeGreaterThan(0);
      await r.paste();
      expect([r.tool.mode, r.stopRepeat.mock.calls.length, stop.mock.calls.length]).toEqual(['place', 1, 1]);
      await r.run(2_000);
      expect(confirm).not.toHaveBeenCalled();
      expect(r.posted.length).toBe(placedBlocks);
      expect([r.tool.mode, r.actions.ghostState().shown]).toEqual(['place', true]);
      r.onButton(2, false);
    });

    test('a failed Ctrl+C, then Ctrl+V shows the ghost of what was just copied, not the older stored clipboard (rulings P19)', async () => {
      const r = pasteRig();
      await r.clipboard.write(Y);
      r.actions.toggle();
      r.tool.mark(0, { x: 0, y: 59, z: 0 });
      r.tool.mark(2, { x: 1, y: 61, z: 0 });
      r.kv.failAt(0, 'QuotaExceededError');
      await r.actions.copy();
      expect(r.shown).toEqual([['Could not keep the clipboard (storage full)', 6_000]]);
      await r.paste();
      expect(r.g.clip).toEqual({ w: 2, h: 3, d: 1, values: [val(STONE), val(STONE), val(STONE), val(STONE), 0, 0] });
    });
  });

  describe('placing', () => {
    test('the wheel turns the ghost (the label `turned 90°`, `placeGhost` with q 1) and ↑ raises it by 1 for the rest of the placing', async () => {
      const r = pasteRig();
      await pasted(r);
      r.frame();
      selectToolAction('turn', r.actions);
      // Turned: 2 × 2 × 3, anchored about the same aimed spot.
      expect(r.last('place')).toEqual([-1, 61, -1, 1]);
      expect(r.last('box')).toEqual([-1, 61, -1, 1, 63, 2, GHOST_CYAN]);
      r.frame();
      expect(label(r)).toBe(`Paste 3 × 2 × 2 · turned 90° · counting…${TAIL}`);
      selectToolAction('raise', r.actions);
      expect(r.last('place')).toEqual([-1, 62, -1, 1]);
      // The aim moves: the offset stays.
      r.lookAt(4, 3);
      r.frame();
      expect(r.last('place')).toEqual([3, 62, 2, 1]);
      selectToolAction('turnBack', r.actions);
      selectToolAction('lower', r.actions);
      selectToolAction('lower', r.actions);
      expect(r.last('place')).toEqual([3, 60, 2, 0]);
      expect([r.tool.turns, r.tool.offset]).toEqual([0, -1]);
      // A new placing starts unturned and unraised.
      r.clicks.push(0);
      r.frame();
      await r.paste();
      r.frame();
      expect(r.last('place')).toEqual([3, 61, 2, 0]);
    });

    test('a ghost moved every frame posts no target `copy` until it rests 100 ms', async () => {
      const r = pasteRig();
      await pasted(r);
      for (let i = 0; i < 100; i++) {
        r.lookAt(i, 0);
        await r.run(10);
      }
      expect(r.copies).toEqual([]);
      await r.run(80);
      expect(r.copies).toEqual([]);
      await r.run(30);
      expect(r.copies).toEqual([{ x0: 98, y0: 61, z0: -1, w: 3, h: 2, d: 2 }]);
      await r.run(500);
      expect(r.copies).toHaveLength(1);
    });

    test('LMB and Q cancel with nothing changed: the ghost hidden, no target `copy` afterwards (rulings P24)', async () => {
      for (const how of ['lmb', 'q'] as const) {
        const r = pasteRig();
        await pasted(r);
        await r.run(50);
        expect(r.actions.ghostState().shown).toBe(true);
        if (how === 'lmb') {
          r.clicks.push(0);
          r.frame();
          expect(r.tool.mode).toBe('select');
        } else {
          selectToolAction('selectTool', r.actions);
          expect(r.tool.mode).toBe('off');
        }
        expect(r.actions.ghostState().shown).toBe(false);
        expect([r.of('hide').length, r.of('hideBox').length, r.of('hideReplaced').length]).toEqual([1, 1, 1]);
        await r.run(300);
        expect([r.copies, r.posted, r.shown, r.entries.size]).toEqual([[], [], [], 0]);
      }
    });

    test('Ctrl+V, aim, open and close the help with the aim unchanged: the ghost shows again and one target `copy` is posted 100 ms after the resume', async () => {
      const r = pasteRig();
      await pasted(r);
      await r.run(50);
      await r.run(300, true);
      expect(r.actions.ghostState().shown).toBe(false);
      expect(r.of('hide')).toHaveLength(1);
      expect(r.copies).toEqual([]);
      const places = r.of('place').length;
      r.frame();
      expect(r.of('place')).toHaveLength(places + 1);
      expect(r.last('place')).toEqual([-1, 61, -1, 0]);
      expect(r.actions.ghostState().shown).toBe(true);
      await vi.advanceTimersByTimeAsync(99);
      expect(r.copies).toEqual([]);
      await vi.advanceTimersByTimeAsync(1);
      expect(r.copies).toEqual([{ x0: -1, y0: 61, z0: -1, w: 3, h: 2, d: 2 }]);
    });

    test('a second Ctrl+V of a different-size clipboard at the same aim re-anchors the ghost (its box the new size); Ctrl+V while placing changes nothing (rulings P18)', async () => {
      const r = pasteRig();
      await pasted(r);
      r.frame();
      selectToolAction('turn', r.actions);
      selectToolAction('raise', r.actions);
      // Ctrl+V while placing: no clipboard read, the same ghost, turns and offset.
      const read = vi.spyOn(r.clipboard, 'read');
      const calls = r.g.calls.length;
      selectToolAction('paste', r.actions);
      await r.run(20);
      expect([read.mock.calls.length, r.tool.turns, r.tool.offset, r.g.calls.length]).toEqual([0, 1, 1, calls]);
      // LMB ends the placing; Y kept; Ctrl+V at the same aim: the box Y's size.
      r.clicks.push(0);
      r.frame();
      await r.clipboard.write(Y);
      await r.paste();
      r.frame();
      expect(r.last('box')).toEqual([-1, 61, 0, 1, 62, 1, GHOST_CYAN]);
      expect(r.actions.ghostState().box).toEqual({ x0: -1, y0: 61, z0: 0, w: 2, h: 1, d: 1 });
    });

    test('`placeAt(…, true)` then a wheel turn: the min corner stays pinned while the aim points elsewhere; `confirm()` pastes there', async () => {
      const r = pasteRig();
      await pasted(r);
      r.actions.placeAt(10, 61, 10, true);
      expect(r.last('place')).toEqual([10, 61, 10, 0]);
      selectToolAction('turn', r.actions);
      expect(r.last('place')).toEqual([10, 61, 10, 1]);
      r.lookAt(-5, 7);
      await r.run(50);
      expect(r.last('place')).toEqual([10, 61, 10, 1]);
      expect(r.last('box')).toEqual([10, 61, 10, 12, 63, 13, GHOST_CYAN]);
      expect(await r.confirm()).toBe('ok');
      const turned = turnClipboard(X, 1);
      const want: Edit[] = [];
      let i = 0;
      for (let y = 0; y < 2; y++) for (let z = 0; z < 3; z++) for (let x = 0; x < 2; x++, i++) {
        const v = turned.values[i]!;
        if (v !== 0) want.push({ x: 10 + x, y: 61 + y, z: 10 + z, op: 'set', value: v, expect: 0, still: true, tool: true });
      }
      expect(r.posted).toEqual([want]);
      expect(r.tool.selection()).toEqual({ x0: 10, y0: 61, z0: 10, w: 2, h: 2, d: 3 });
    });

    test('after a rebase the pinned ghost covers the same world cells (rulings P8)', async () => {
      const r = pasteRig();
      await pasted(r);
      r.actions.placeAt(10, 61, 10, true);
      r.frame();
      r.origin.x = 16;
      r.origin.z = -16;
      r.frame();
      expect(r.last('place')).toEqual([-6, 61, 26, 0]);
      expect(r.last('box')).toEqual([-6, 61, 26, -3, 63, 28, GHOST_CYAN]);
      expect(r.actions.ghostState().box).toEqual({ x0: 10, y0: 61, z0: 10, w: 3, h: 2, d: 2 });
    });

    test('after a first aim, a frame whose cast misses (the sky) leaves the ghost and its box where they were and posts no target `copy`', async () => {
      const r = pasteRig();
      await pasted(r);
      await r.run(150);
      expect(r.copies).toHaveLength(1);
      const calls = r.g.calls.length;
      r.sky();
      await r.run(500);
      expect([r.g.calls.length, r.copies.length, r.actions.ghostState().shown]).toEqual([calls, 1, true]);
      expect(r.last('place')).toEqual([-1, 61, -1, 0]);
    });

    test('a paused frame with a miss hides the ghost (rulings P17); with the pointer free and with hud false the ghost still shows (rulings P25)', async () => {
      const r = pasteRig();
      await pasted(r);
      r.frame();
      r.sky();
      r.frame(true);
      expect([r.of('hide').length, r.of('hideBox').length, r.actions.ghostState().shown]).toEqual([1, 1, false]);
      for (const [locked, hud] of [[false, true], [true, false]] as const) {
        const q = pasteRig({ locked, hud });
        await pasted(q);
        q.frame();
        expect(q.actions.ghostState().shown).toBe(true);
        q.actions.placeAt(3, 61, 3);
        expect(q.actions.ghostState().shown).toBe(true);
      }
    });

    test('three boxes refused before any read (rulings P11): its top at y 319 raised with ↑, one reaching past x 524,288, one over an unloaded column: the box red, the reason in the label, no target `copy` after 200 ms', async () => {
      // Its top at 319: X (2 high) on the top face of y 317, then ↑.
      const a = pasteRig();
      await pasted(a);
      const hit = createRayHit();
      Object.assign(hit, { hit: true, x: 0, y: 317, z: 0, face: FACE_UP, state: STONE });
      a.actions.frame(hit, false);
      expect(a.last('box')).toEqual([-1, 318, -1, 2, 320, 1, GHOST_CYAN]);
      selectToolAction('raise', a.actions);
      a.actions.frame(hit, false);
      expect(a.last('box')).toEqual([-1, 319, -1, 2, 321, 1, REFUSED_RED]);
      expect(label(a)).toBe(`Paste 3 × 2 × 2 · it would leave the world (y −64 … 319)${TAIL}`);
      await vi.advanceTimersByTimeAsync(200);
      expect(a.copies).toEqual([]);
      // Past the world's edge.
      const b = pasteRig();
      await pasted(b);
      b.actions.placeAt(524_287, 61, 0);
      b.sky();
      b.frame();
      expect(b.last('box')).toEqual([524_287, 61, 0, 524_290, 63, 2, REFUSED_RED]);
      expect(label(b)).toBe(`Paste 3 × 2 × 2 · it would cross the world's edge${TAIL}`);
      await b.run(200);
      expect(b.copies).toEqual([]);
      // An unloaded column (`editState` 1).
      const c = pasteRig();
      await pasted(c);
      c.st.editState = 1;
      c.frame();
      expect(c.last('box')).toEqual([...X_AT, REFUSED_RED]);
      expect(label(c)).toBe(`Paste 3 × 2 × 2 · part of it is not loaded${TAIL}`);
      await c.run(200);
      expect(c.copies).toEqual([]);
    });

    test('a build that ends `\'tooMany\'` adds `no preview: too many faces` to the label, its box still shown', async () => {
      const r = pasteRig();
      await pasted(r);
      r.frame();
      const labels = r.labels.length;
      r.frame();
      expect(r.labels).toHaveLength(labels);
      r.g.build = 'tooMany';
      r.frame();
      expect(label(r)).toBe(`Paste 3 × 2 × 2 · counting…${TAIL} · no preview: too many faces`);
      expect(r.last('box')).toEqual([...X_AT, GHOST_CYAN]);
      r.frame();
      expect(r.labels).toHaveLength(labels + 1);
    });

    test('`dispose` hides the ghost, its box and the overlay, and a settle that was pending posts no `copy` (rulings P29)', async () => {
      const r = pasteRig();
      await pasted(r);
      await r.run(50);
      r.actions.dispose();
      expect([r.of('hide').length, r.of('hideBox').length, r.of('hideReplaced').length]).toEqual([1, 1, 1]);
      await vi.advanceTimersByTimeAsync(300);
      expect(r.copies).toEqual([]);
    });
  });

  describe('the counts and the replaced cells (SP5c spec §2.5, §6.3, D11)', () => {
    /** The cells of box b (offsets, index order: x, then z, then y) for which `pick` holds, as `setReplaced` takes them. */
    const offsets = (b: PBox, pick: (x: number, y: number, z: number) => boolean): number[] => {
      const out: number[] = [];
      for (let y = 0; y < b.h; y++) for (let z = 0; z < b.d; z++) for (let x = 0; x < b.w; x++) if (pick(b.x0 + x, b.y0 + y, b.z0 + z)) out.push(x, y, z);
      return out;
    };
    /** Z: 4 × 1 × 1 of air, air, dirt, air; pinned at (0, 61, 0) over air, water, air and stone (`zWorld`). */
    const Z: Clipboard = { w: 4, h: 1, d: 1, values: new Uint32Array([0, 0, val(DIRT), 0]) };
    const zWorld = (r: Rig): void => {
      r.entries.set('1,61,0', val(AIR, WATER_SOURCE));
      r.entries.set('3,61,0', val(STONE));
    };

    test('a target reply with 40 replaced among 3,296 changed: the label reads `3,296 blocks change, 40 replaced` and the overlay draws 40', async () => {
      const r = pasteRig();
      // 16 × 13 × 16 of dirt (3,328 cells) over air with 40 stone cells (replaced) and 32 dirt cells (unchanged).
      const C: Clipboard = { w: 16, h: 13, d: 16, values: new Uint32Array(16 * 13 * 16).fill(val(DIRT)) };
      const stone = new Set<string>();
      for (let k = 0; k < 40; k++) stone.add(`${10 + (k % 16)},62,${20 + 5 * Math.floor(k / 16)}`);
      for (const k of stone) r.entries.set(k, val(STONE));
      for (let k = 0; k < 32; k++) r.entries.set(`${10 + (k % 16)},70,${20 + Math.floor(k / 16)}`, val(DIRT));
      await pasted(r, C);
      r.actions.placeAt(10, 61, 20, true);
      await r.run(90);
      expect([r.copies, r.of('replaced'), label(r)]).toEqual([[], [], `Paste 16 × 13 × 16 · counting…${TAIL}`]);
      await r.run(30);
      const box = { x0: 10, y0: 61, z0: 20, w: 16, h: 13, d: 16 };
      expect(r.copies).toEqual([box]);
      expect(label(r)).toBe(`Paste 16 × 13 × 16 · 3,296 blocks change, 40 replaced${TAIL}`);
      expect(r.actions.ghostState().counts).toEqual({ n: 3296, m: 40 });
      // The 40 stone cells in index order (x, then z, then y), offsets from the box's min corner (the origin at zero).
      const cells = offsets(box, (x, y, z) => stone.has(`${x},${y},${z}`));
      expect(cells).toHaveLength(120);
      expect(r.of('replaced')).toEqual([[10, 61, 20, 40, cells]]);
      // A still ghost is read once: the counts and the overlay are not written again.
      await r.run(500);
      expect([r.copies.length, r.of('replaced').length]).toEqual([1, 1]);
    });

    test('a reply for a stale box changes nothing', async () => {
      const r = pasteRig();
      zWorld(r);
      r.st.copyDelayMs = 50;
      await pasted(r, Z);
      r.actions.placeAt(0, 61, 0, true);
      await r.run(120);
      expect(r.copies).toEqual([{ x0: 0, y0: 61, z0: 0, w: 4, h: 1, d: 1 }]);
      // Moved before the reply (at 150 ms): the reply for the old box is dropped.
      r.actions.placeAt(0, 62, 0, true);
      const labels = r.labels.length;
      await r.run(60);
      expect([r.of('replaced'), r.actions.ghostState().counts, r.labels.length, label(r)])
        .toEqual([[], null, labels, `Paste 4 × 1 × 1 · counting…${TAIL}`]);
      // The new box's own read: dirt over air, nothing replaced and no overlay.
      await r.run(200);
      expect(r.copies).toHaveLength(2);
      expect([r.actions.ghostState().counts, r.of('replaced'), label(r)]).toEqual([{ n: 1, m: 0 }, [], `Paste 4 × 1 × 1 · 1 blocks change, 0 replaced${TAIL}`]);
    });

    test('air written over air is neither changed nor replaced; a fluid replaced by air is replaced', async () => {
      const r = pasteRig();
      zWorld(r);
      await pasted(r, Z);
      r.actions.placeAt(0, 61, 0, true);
      await r.run(150);
      // Air over air (x 0): nothing. Air over water (x 1) and over stone (x 3): changed and replaced. Dirt over air (x 2):
      // changed only.
      expect(r.actions.ghostState().counts).toEqual({ n: 3, m: 2 });
      expect(label(r)).toBe(`Paste 4 × 1 × 1 · 3 blocks change, 2 replaced${TAIL}`);
      expect(r.of('replaced')).toEqual([[0, 61, 0, 2, [1, 0, 0, 3, 0, 0]]]);
      // Turned twice (the box 4 × 1 × 1 again): the dirt lands on x 1, over the water; air over the stone at x 3.
      selectToolAction('turn', r.actions);
      selectToolAction('turn', r.actions);
      await r.run(150);
      expect(r.actions.ghostState().counts).toEqual({ n: 2, m: 2 });
      expect(r.of('replaced').at(-1)).toEqual([0, 61, 0, 2, [1, 0, 0, 3, 0, 0]]);
    });

    test('the overlay hides with the ghost and while paused', async () => {
      const r = pasteRig();
      zWorld(r);
      await pasted(r, Z);
      r.actions.placeAt(0, 61, 0, true);
      await r.run(150);
      expect(r.of('replaced')).toHaveLength(1);
      const hides = (): number => r.of('hideReplaced').length;
      // Paused: hidden with the ghost; not drawn again until the box is read again after the resume.
      r.frame(true);
      expect([hides(), r.actions.ghostState().shown]).toEqual([1, false]);
      await r.run(200, true);
      r.frame();
      expect([r.of('replaced').length, hides()]).toEqual([1, 1]);
      await r.run(150);
      expect(r.of('replaced')).toHaveLength(2);
      expect(r.of('replaced').at(-1)).toEqual([0, 61, 0, 2, [1, 0, 0, 3, 0, 0]]);
      // The ghost moved: the overlay hidden at once, until the new box's read.
      r.actions.placeAt(0, 62, 0, true);
      expect([hides(), r.actions.ghostState().counts]).toEqual([2, null]);
      await r.run(150);
      // Air there: nothing to draw, so it stays hidden.
      expect([r.of('replaced').length, hides()]).toEqual([2, 2]);
      r.actions.placeAt(0, 61, 0, true);
      await r.run(150);
      expect(r.of('replaced')).toHaveLength(3);
      // After a rebase it covers the same world cells.
      r.origin.x = 16;
      r.origin.z = -16;
      r.frame();
      expect(r.of('replaced').at(-1)).toEqual([-16, 61, 16, 2, [1, 0, 0, 3, 0, 0]]);
      // LMB ends the placing: hidden with the ghost.
      const before = hides();
      r.clicks.push(0);
      r.frame();
      expect([r.tool.mode, r.actions.ghostState().shown, hides()]).toEqual(['select', false, before + 1]);
    });
  });

  describe('RMB', () => {
    test('a refusal keeps the ghost; a paste over the player\'s body is refused `you are inside it` and `confirm()` resolves its text', async () => {
      const r = pasteRig();
      await pasted(r);
      // The eye at (0.5, 65.5, 0.5): the body spans y 63.88 … 65.68; X's stone at its min corner (0, 63, 0).
      r.actions.placeAt(0, 63, 0, true);
      r.frame();
      const p = r.actions.confirm();
      await r.run(50);
      expect(await p).toBe('Can\'t paste here: you are inside it');
      expect(r.shown).toEqual([['Can\'t paste here: you are inside it', 4_000]]);
      expect([r.tool.mode, r.actions.ghostState().shown, r.posted, r.actions.busy()]).toEqual(['place', true, [], false]);
      // No read for the refused box; the kept ghost's target is read once it has stood still 100 ms again.
      expect(r.copies).toEqual([]);
      await r.run(100);
      expect(r.copies).toEqual([{ x0: 0, y0: 63, z0: 0, w: 3, h: 2, d: 2 }]);
    });

    test('an accepted paste is one step, the selection is the pasted box, the mode `select` and `confirm()` resolves `\'ok\'`; the ghost hidden and no target `copy` afterwards (rulings P24); Ctrl+Z takes it back', async () => {
      const r = pasteRig();
      await pasted(r);
      r.frame();
      expect(await r.confirm()).toBe('ok');
      expect(r.copies).toEqual([{ x0: -1, y0: 61, z0: -1, w: 3, h: 2, d: 2 }]);
      expect(r.posted).toHaveLength(1);
      expect(r.blockHistory.size).toBe(1);
      expect(r.shown).toEqual([['Pasted 3 × 2 × 2', 1_500]]);
      expect([r.tool.mode, r.tool.selection(), r.actions.ghostState().shown]).toEqual(['select', { x0: -1, y0: 61, z0: -1, w: 3, h: 2, d: 2 }, false]);
      expect(Array.from(r.read({ x0: -1, y0: 61, z0: -1, w: 3, h: 2, d: 2 }))).toEqual(Array.from(X.values));
      expect([r.of('hide').length, r.of('hideBox').length]).toEqual([1, 1]);
      await r.run(300);
      expect(r.copies).toHaveLength(1);
      expect(label(r)).toBe('Selection 3 × 2 × 2 (12 blocks) · Ctrl+C copy · Ctrl+X cut · N move · Ctrl+V paste');
      r.blockHistory.undo();
      await r.run(20);
      expect(r.entries.size).toBe(0);
    });

    test('a `\'changed\'` reply: `Can\'t paste here: the blocks changed; try again`, the ghost kept', async () => {
      const r = pasteRig();
      await pasted(r);
      r.frame();
      r.st.refuse = 'changed';
      expect(await r.confirm()).toBe('Can\'t paste here: the blocks changed; try again');
      expect(r.shown).toEqual([['Can\'t paste here: the blocks changed; try again', 4_000]]);
      expect([r.tool.mode, r.actions.ghostState().shown, r.blockHistory.size]).toEqual(['place', true, 0]);
    });

    test('the sim\'s other replies: `\'unloaded\'` and `\'noProto\'` read `part of it is not loaded`, `\'full\'` only the edit path\'s notice; a `copy` answered `unloaded` the same; a `copy` rejected with `SimFailed` nothing, `busy()` false (rulings P2)', async () => {
      const cases: Array<[string, (r: Rig) => void, string, Array<[string, number]>]> = [
        ['unloaded', (r) => { r.st.refuse = 'unloaded'; }, 'Can\'t paste here: part of it is not loaded', [['Can\'t paste here: part of it is not loaded', 4_000]]],
        ['noProto', (r) => { r.st.refuse = 'noProto'; }, 'Can\'t paste here: part of it is not loaded', [['Can\'t paste here: part of it is not loaded', 4_000]]],
        ['full', (r) => { r.st.refuse = 'full'; }, EDIT_FULL_NOTICE, [[EDIT_FULL_NOTICE, 4_000]]],
        ['simFailed', (r) => { r.st.copyFail = new SimFailed('the sim stopped'); }, '', []],
        // The target `copy` answered `unloaded` (a column no longer Published at the reply): nothing posted.
        ['copyUnloaded', (r) => { r.st.unloadedCopy = true; }, 'Can\'t paste here: part of it is not loaded', [['Can\'t paste here: part of it is not loaded', 4_000]]],
      ];
      const unhandled: unknown[] = [];
      const onUnhandled = (e: unknown): void => { unhandled.push(e); };
      process.on('unhandledRejection', onUnhandled);
      try {
        for (const [name, arrange, text, notices] of cases) {
          const r = pasteRig();
          await pasted(r);
          r.frame();
          arrange(r);
          expect(await r.confirm(), name).toBe(text);
          expect(r.shown, name).toEqual(notices);
          expect([r.tool.mode, r.actions.ghostState().shown, r.blockHistory.size, r.actions.busy()], name).toEqual(['place', true, 0, false]);
          if (name === 'copyUnloaded' || name === 'simFailed') expect(r.posted, name).toEqual([]);
        }
      } finally {
        process.off('unhandledRejection', onUnhandled);
      }
      expect(unhandled).toEqual([]);
    });

    test('an Apply started after the target `copy` was posted (`editState` 2 at its reply): `Can\'t paste here: the world is regenerating`, nothing posted, the ghost kept', async () => {
      const r = pasteRig();
      await pasted(r);
      r.frame();
      r.st.copyDelayMs = 200;
      setTimeout(() => { r.st.editState = 2; }, 100);
      expect(await r.confirm(300)).toBe('Can\'t paste here: the world is regenerating');
      expect(r.shown).toEqual([['Can\'t paste here: the world is regenerating', 4_000]]);
      expect([r.posted, r.tool.mode, r.blockHistory.size]).toEqual([[], 'place', 0]);
      r.st.editState = 0;
      r.frame();
      expect(r.actions.ghostState().shown).toBe(true);
    });

    test('Review Focus 2: RMB twice 30 ms apart, the target `copy`\'s reply at 200 ms: one target `copy`, one `edits`, one step, `Pasted …` once and no `Can\'t paste here`; LMB at 50 ms changes nothing and the paste lands; Q, the wheel and Ctrl+V while it is in flight change nothing', async () => {
      const r = pasteRig();
      await pasted(r);
      r.frame();
      r.st.copyDelayMs = 200;
      const read = vi.spyOn(r.clipboard, 'read');
      r.clicks.push(2);
      await r.run(30);
      expect(r.actions.busy()).toBe(true);
      r.clicks.push(2);
      await r.run(20);
      r.clicks.push(0);
      r.frame();
      selectToolAction('selectTool', r.actions);
      selectToolAction('turn', r.actions);
      selectToolAction('paste', r.actions);
      expect([r.tool.mode, r.tool.turns, read.mock.calls.length]).toEqual(['place', 0, 0]);
      await r.run(500);
      expect([r.copies.length, r.posted.length, r.blockHistory.size]).toEqual([1, 1, 1]);
      expect(r.shown).toEqual([['Pasted 3 × 2 × 2', 1_500]]);
      expect([r.tool.mode, r.actions.busy()]).toEqual(['select', false]);
      expect(Array.from(r.read({ x0: -1, y0: 61, z0: -1, w: 3, h: 2, d: 2 }))).toEqual(Array.from(X.values));
    });

    test('Review Focus 4: two tabs\' stores over one KV: A pastes exactly the X its ghost showed though B wrote Y meanwhile, and A\'s next Ctrl+V reads Y; a write of Y while A\'s read of X is in flight gives A a whole clipboard', async () => {
      const kv = createMemoryKV();
      const notices = { show() {} };
      const a = createClipboardStore({ kv: () => Promise.resolve(kv), notices });
      const b = createClipboardStore({ kv: () => Promise.resolve(kv), notices });
      const r = pasteRig({ kv, clipboard: a });
      await b.write(X);
      await r.paste();
      expect(r.g.clip).toEqual({ w: 3, h: 2, d: 2, values: Array.from(X.values) });
      await b.write(Y);
      r.frame();
      selectToolAction('turn', r.actions);
      expect(await r.confirm()).toBe('ok');
      const turned = turnClipboard(X, 1);
      expect(Array.from(r.read({ x0: -1, y0: 61, z0: -1, w: 2, h: 2, d: 3 }))).toEqual(Array.from(turned.values));
      await r.paste();
      expect(r.g.clip).toEqual({ w: 2, h: 1, d: 1, values: Array.from(Y.values) });
      // A write of Y while A's read of X is in flight.
      const slow = createMemoryKV({ readDelayMs: 50 });
      const a2 = createClipboardStore({ kv: () => Promise.resolve(slow), notices });
      const b2 = createClipboardStore({ kv: () => Promise.resolve(slow), notices });
      const q = pasteRig({ kv: slow, clipboard: a2 });
      await b2.write(X);
      const p = q.actions.paste();
      await vi.advanceTimersByTimeAsync(10);
      const w = b2.write(Y);
      await vi.advanceTimersByTimeAsync(100);
      await p;
      await w;
      const whole = [{ w: 3, h: 2, d: 2, values: Array.from(X.values) }, { w: 2, h: 1, d: 1, values: Array.from(Y.values) }];
      expect(whole).toContainEqual(q.g.clip);
    });

    test('a paste is refused while regenerating (`Can\'t paste here: the world is regenerating`), never makes a backup (no `beforeApply` call), and works with the mode on or off', async () => {
      installDom();
      const session = new WorldSession(() => [1, 2], { seedText: '42', validateParams: validateParamTrees });
      const sw = createModifySwitch();
      const backup = vi.fn(() => Promise.reject(new Error('no backup expected')));
      const mode = createModifyMode({
        session, tool: () => null, checkbox: sw.checkbox,
        backup: {
          sim: { hasAnyEntries: () => true, backup }, kept: () => { throw new Error('no backup expected'); }, applied: () => session.snapshot,
          build: () => { throw new Error('no backup expected'); }, newId: () => 'never', names: () => Promise.resolve([]), notices: { show() {} },
        },
      });
      const beforeApply = vi.spyOn(mode, 'beforeApply');
      const r = pasteRig();
      await pasted(r);
      r.st.editState = 2;
      r.frame();
      expect(r.last('box')).toEqual([...X_AT, REFUSED_RED]);
      expect(await r.confirm()).toBe('Can\'t paste here: the world is regenerating');
      expect(r.posted).toEqual([]);
      r.st.editState = 0;
      for (const on of [true, false]) {
        mode.set(on);
        r.shown.length = 0;
        if (r.tool.mode !== 'place') await r.paste();
        r.lookAt(on ? 0 : 8, 0);
        r.frame();
        expect(await r.confirm(), String(on)).toBe('ok');
        expect(r.shown, String(on)).toEqual([['Pasted 3 × 2 × 2', 1_500]]);
      }
      expect([beforeApply.mock.calls.length, backup.mock.calls.length, r.blockHistory.size]).toEqual([0, 0, 2]);
      mode.dispose();
    });
  });

  describe('N, the move (the page IV; SP5c spec §1.4, §2.4, §2.7; D8, D13)', () => {
    /** The house: 8 × 5 × 8, a dirt shell with two glass panes in its z0 wall, air inside. */
    const HOUSE = { w: 8, h: 5, d: 8 };
    const houseCell = (x: number, y: number, z: number): number => {
      const shell = x === 0 || x === HOUSE.w - 1 || y === 0 || y === HOUSE.h - 1 || z === 0 || z === HOUSE.d - 1;
      if (!shell) return 0;
      return y === 2 && z === 0 && (x === 3 || x === 4) ? val(GLASS) : val(DIRT);
    };
    /** The house's values in a `copy` reply's order. */
    const house = (): number[] => {
      const v: number[] = [];
      for (let y = 0; y < HOUSE.h; y++) for (let z = 0; z < HOUSE.d; z++) for (let x = 0; x < HOUSE.w; x++) v.push(houseCell(x, y, z));
      return v;
    };
    /** The rig's generated terrain: stone at y ≤ 60, air above. */
    const genAt = (y: number): number => (y <= 60 ? val(STONE) : 0);
    const boxAt = (x0: number, y0: number, z0: number): PBox => ({ x0, y0, z0, ...HOUSE });
    /** The house written into the rig's DiffStore at `b` (an entry where it differs from the generated terrain). */
    function build(r: Rig, b: PBox): void {
      for (let y = 0; y < b.h; y++) {
        for (let z = 0; z < b.d; z++) {
          for (let x = 0; x < b.w; x++) {
            const k = `${b.x0 + x},${b.y0 + y},${b.z0 + z}`;
            const v = houseCell(x, y, z);
            if (v === genAt(b.y0 + y)) r.entries.delete(k);
            else r.entries.set(k, v);
          }
        }
      }
    }
    /** Every cell of `b` (with y in [ya, yb] when given) equals the generated terrain and holds no entry. */
    function generated(r: Rig, b: PBox, ya = b.y0, yb = b.y0 + b.h - 1): boolean {
      for (let y = ya; y <= yb; y++) {
        for (let z = b.z0; z < b.z0 + b.d; z++) {
          for (let x = b.x0; x < b.x0 + b.w; x++) {
            if (r.valueAt(x, y, z) !== genAt(y) || r.entries.has(`${x},${y},${z}`)) return false;
          }
        }
      }
      return true;
    }
    /** Q on, the corners at b's min and max, then N (through the page's action switch), settled. */
    async function nKey(r: Rig, b: PBox): Promise<void> {
      if (r.tool.mode === 'off') r.actions.toggle();
      r.tool.mark(0, { x: b.x0, y: b.y0, z: b.z0 });
      r.tool.mark(2, { x: b.x0 + b.w - 1, y: b.y0 + b.h - 1, z: b.z0 + b.d - 1 });
      selectToolAction('move', r.actions);
      await vi.advanceTimersByTimeAsync(0);
    }
    const MOVE_TAIL = ' · RMB moves, LMB cancels · Wheel turns · ↑ ↓ raise or lower';

    test('a floating house moved 6 blocks down onto the ground with N and RMB: the source air, the target the house, one step, `Moved 8 × 5 × 8`; one Ctrl+Z restores both boxes', async () => {
      const r = pasteRig();
      const src = boxAt(10, 67, 10);
      const at = boxAt(10, 61, 10);
      build(r, src);
      await nKey(r, src);
      // N reads the selection and shows it as the ghost, hidden until the first aim.
      expect([r.tool.mode, r.tool.kind, r.copies, r.gens]).toEqual(['place', 'move', [src], [false]]);
      expect(r.g.clip).toEqual({ ...HOUSE, values: house() });
      expect([r.shown, r.actions.ghostState().shown]).toEqual([[], false]);
      r.actions.placeAt(10, 61, 10, true);
      r.frame();
      expect(r.last('box')).toEqual([10, 61, 10, 18, 66, 18, GHOST_CYAN]);
      expect(label(r)).toBe(`Move 8 × 5 × 8 · counting…${MOVE_TAIL}`);
      expect(await r.confirm()).toBe('ok');
      // RMB reads the source with its generated values and the target, then posts one batch.
      expect([r.copies.slice(1), r.gens.slice(1)]).toEqual([[src, at], [true, false]]);
      expect([r.posted.length, r.blockHistory.size]).toEqual([1, 1]);
      expect(r.shown).toEqual([['Moved 8 × 5 × 8', 1_500]]);
      expect(Array.from(r.read(at))).toEqual(house());
      expect(generated(r, src)).toBe(true);
      // The placing ends (rulings P24): the selection the target, the ghost hidden, no target `copy` afterwards.
      expect([r.tool.mode, r.tool.selection(), r.actions.ghostState().shown]).toEqual(['select', at, false]);
      await r.run(300);
      expect(r.copies).toHaveLength(3);
      // One Ctrl+Z puts the house back where it was.
      r.blockHistory.undo();
      await r.run(20);
      expect(Array.from(r.read(src))).toEqual(house());
      expect(generated(r, at)).toBe(true);
    });

    test('a paste posts as \'paste\' and a move as \'move\', their steps\' marks; a click names no tool (SP7e spec §6.3)', async () => {
      const r = pasteRig();
      await pasted(r);
      r.actions.placeAt(20, 61, 20, true);
      r.frame();
      expect(await r.confirm()).toBe('ok');
      const src = boxAt(10, 67, 10);
      build(r, src);
      await nKey(r, src);
      r.actions.placeAt(10, 61, 10, true);
      r.frame();
      expect(await r.confirm()).toBe('ok');
      expect(r.tools).toEqual(['paste', 'move']);
      await r.actionPost([{ x: 40, y: 61, z: 40, op: 'set', value: val(GLASS), expect: 0 }]);
      expect(r.blockHistory.snapshot().done.map((s) => s.tool)).toEqual(['paste', 'move', undefined]);
    });

    test('the page\'s action post and the bench route\'s pass the tool on (SP7e spec §6.3; `createBenchPaste`\'s and `createBenchSave`\'s own, `bench.test.ts`)', () => {
      const src = readFileSync(new URL('../../src/ui/world/worldPage.ts', import.meta.url), 'utf8');
      expect(src).toMatch(/^\s*actionPost: \(edits, tClick, kind\) => actionPost\(edits, tClick, kind\),$/m);
      expect(src).toMatch(/^\s*actionPost: \(edits, tClick, tool\) => benchSaving\.hooks\.post\(edits, tClick, tool\),$/m);
    });

    test('the page\'s and the bench save\'s block histories know the generated value: a take from an untouched lake is redone over the lake\'s own water (SP7e spec §6.3)', async () => {
      const LAKE = val(AIR, WATER_SOURCE);
      const LEFT = val(AIR, 0x95);
      const posted: Edit[][] = [];
      const saving = createBenchSave({
        worldId: 'b1',
        fly: { x: 0.5, y: 90, z: 0.5, yaw: 0, pitch: 0, mode: 'fly', speed: SPEED_DEFAULT },
        frame: { t: 0.5 },
        edits: {
          post: (edits) => { posted.push([...edits]); return Promise.resolve({ ok: false, why: 'failed' }); },
          pending: () => false, settled: () => Promise.resolve(), bulkPending: () => false,
        },
        read: () => LAKE,
        generated: (x, y, z) => (x === 1 && y === 70 && z === 2 ? LAKE : val(STONE)),
        sim: { flush: () => new Promise<FlushedMsg>(() => {}) },
        clock: { now: () => 0, setInterval: () => 0, clearInterval() {}, setTimeout: () => 0, clearTimeout() {} },
        now: () => 0, wallNow: () => 0, filled: () => true, samples: () => 0, flushed() {}, flushPosted() {}, ticked() {},
      });
      saving.blockHistory.restore([], [{ edits: [{ x: 1, y: 70, z: 2, before: NO_ENTRY, after: LEFT }] }]);
      saving.blockHistory.redo();
      await saving.blockHistory.drained();
      // Without the value the lake's water would read as water that came, and the redo be refused before its post.
      expect(posted).toEqual([[{ x: 1, y: 70, z: 2, op: 'set', value: LEFT, expect: LAKE }]]);
      // The route's two calls, the bench save's and the page's own history's, give the store's.
      const src = readFileSync(new URL('../../src/ui/world/worldPage.ts', import.meta.url), 'utf8');
      expect(src.match(/^\s*generated: \(x, y, z\) => generatedValue\(store, x, y, z\),$/gm)).toHaveLength(2);
    });

    test('a house moved 3 blocks down (overlapping its source): every cell right, one step', async () => {
      const r = pasteRig();
      const src = boxAt(10, 67, 10);
      const at = boxAt(10, 64, 10);
      build(r, src);
      await nKey(r, src);
      r.actions.placeAt(10, 64, 10, true);
      expect(await r.confirm()).toBe('ok');
      expect([r.posted.length, r.blockHistory.size]).toEqual([1, 1]);
      // One edit per voxel.
      const voxels = new Set(r.posted[0]!.map((e) => `${e.x},${e.y},${e.z}`));
      expect(voxels.size).toBe(r.posted[0]!.length);
      expect(Array.from(r.read(at))).toEqual(house());
      expect(generated(r, src, 69, 71)).toBe(true);
      r.blockHistory.undo();
      await r.run(20);
      expect(Array.from(r.read(src))).toEqual(house());
      expect(generated(r, at, 64, 66)).toBe(true);
    });

    test('a buried house moved up: the source cells outside the target equal the generated ground', async () => {
      const r = pasteRig();
      const src = boxAt(10, 52, 10);
      const at = boxAt(10, 55, 10);
      build(r, src);
      await nKey(r, src);
      r.actions.placeAt(10, 55, 10, true);
      expect(await r.confirm()).toBe('ok');
      expect(Array.from(r.read(at))).toEqual(house());
      // y 52 … 54 back to stone, with no entry left: no house-sized hole.
      expect(generated(r, src, 52, 54)).toBe(true);
      expect(r.posted[0]!.filter((e) => e.op === 'revert').every((e) => e.y >= 52 && e.y <= 54)).toBe(true);
      expect(r.posted[0]!.some((e) => e.op === 'revert')).toBe(true);
    });

    test('the clipboard is not changed by a move', async () => {
      const r = pasteRig();
      await r.clipboard.write(X);
      const src = boxAt(10, 67, 10);
      build(r, src);
      await nKey(r, src);
      r.actions.placeAt(10, 61, 10, true);
      expect(await r.confirm()).toBe('ok');
      const kept = await r.clipboard.read();
      expect(kept.clip === null ? null : { w: kept.clip.w, h: kept.clip.h, d: kept.clip.d, values: Array.from(kept.clip.values) })
        .toEqual({ w: 3, h: 2, d: 2, values: Array.from(X.values) });
    });

    test('LMB after N changes nothing; nor does Q', async () => {
      for (const how of ['lmb', 'q'] as const) {
        const r = pasteRig();
        const src = boxAt(10, 67, 10);
        build(r, src);
        const before = new Map(r.entries);
        await nKey(r, src);
        await r.run(50);
        expect(r.actions.ghostState().shown, how).toBe(true);
        if (how === 'lmb') {
          r.clicks.push(0);
          r.frame();
          expect(r.tool.mode).toBe('select');
          expect(r.tool.selection()).toEqual(src);
        } else {
          selectToolAction('selectTool', r.actions);
          expect(r.tool.mode).toBe('off');
        }
        expect(r.actions.ghostState().shown, how).toBe(false);
        await r.run(300);
        const copies = r.copies.length;
        expect([r.posted, r.shown, r.entries, r.blockHistory.size], how).toEqual([[], [], before, 0]);
        await r.run(300);
        expect(r.copies.length, how).toBe(copies);
      }
    });

    test('N with one corner: `Mark two corners first: Q, then LMB and RMB`; with the tool off or while placing a paste N does nothing', async () => {
      const r = pasteRig();
      await r.actions.move();
      expect([r.tool.mode, r.shown, r.copies]).toEqual(['off', [], []]);
      r.actions.toggle();
      r.tool.mark(0, { x: 10, y: 67, z: 10 });
      selectToolAction('move', r.actions);
      await vi.advanceTimersByTimeAsync(0);
      expect(r.shown).toEqual([['Mark two corners first: Q, then LMB and RMB', 4_000]]);
      expect([r.tool.mode, r.copies]).toEqual(['select', []]);
      r.shown.length = 0;
      r.tool.mark(2, { x: 11, y: 67, z: 10 });
      await pasted(r);
      await r.actions.move();
      expect([r.tool.kind, r.shown, r.copies]).toEqual(['paste', [], []]);
    });

    test('N with a 65-wide selection: `The selection is larger than 64 blocks on a side`; over a column not loaded: its notice', async () => {
      const r = pasteRig();
      await nKey(r, { x0: 0, y0: 61, z0: 0, w: 65, h: 1, d: 1 });
      expect(r.shown).toEqual([[SELECTION_TOO_LARGE, 4_000]]);
      expect(SELECTION_TOO_LARGE).toBe('The selection is larger than 64 blocks on a side');
      expect([r.tool.mode, r.copies]).toEqual(['select', []]);
      r.shown.length = 0;
      r.st.unloadedCopy = true;
      await nKey(r, boxAt(10, 67, 10));
      expect(r.shown).toEqual([[SELECTION_UNLOADED, 4_000]]);
      expect([r.tool.mode, r.copies.length, r.g.clip]).toEqual(['select', 1, null]);
    });

    test('a move whose target is refused: `Can\'t move here: <reason>`, nothing posted, the ghost kept', async () => {
      const cases: Array<[string, PBox, [number, number, number], string, number]> = [
        // Its top past y 319: refused before any read.
        ['outsideY', boxAt(10, 67, 10), [10, 316, 10], 'Can\'t move here: it would leave the world (y −64 … 319)', 0],
        // A wall through the player's body (the eye at (0.5, 65.5, 0.5)): refused before any read.
        ['body', boxAt(10, 67, 10), [0, 63, 0], 'Can\'t move here: you are inside it', 0],
        // 64 × 8 × 64 of dirt moved 64 blocks east: 32,768 sets and 32,768 reverts, counted over both boxes.
        ['tooMany', { x0: 0, y0: 70, z0: 100, w: 64, h: 8, d: 64 }, [64, 70, 100], 'Can\'t move here: it would change 65,536 blocks; at most 32,768 at once', 2],
      ];
      for (const [name, src, [x, y, z], text, reads] of cases) {
        const r = pasteRig();
        if (name === 'tooMany') {
          for (let yy = src.y0; yy < src.y0 + src.h; yy++) for (let zz = src.z0; zz < src.z0 + src.d; zz++) for (let xx = src.x0; xx < src.x0 + src.w; xx++) r.entries.set(`${xx},${yy},${zz}`, val(DIRT));
        } else {
          build(r, src);
        }
        const before = new Map(r.entries);
        await nKey(r, src);
        r.actions.placeAt(x, y, z, true);
        expect(await r.confirm(), name).toBe(text);
        expect(r.shown, name).toEqual([[text, 4_000]]);
        expect([r.copies.length - 1, r.posted, r.blockHistory.size, r.tool.mode, r.actions.ghostState().shown, r.actions.busy()], name)
          .toEqual([reads, [], 0, 'place', true, false]);
        expect(r.entries, name).toEqual(before);
      }
    });

    test('the sim\'s replies: `\'changed\'`, `\'unloaded\'` and `\'noProto\'` give their `Can\'t move here` text, `\'full\'` only the edit path\'s notice; a source read answered `unloaded` the same; a `copy` rejected with `SimFailed` nothing (rulings P2)', async () => {
      const cases: Array<[string, (r: Rig) => void, string, Array<[string, number]>]> = [
        ['changed', (r) => { r.st.refuse = 'changed'; }, 'Can\'t move here: the blocks changed; try again', [['Can\'t move here: the blocks changed; try again', 4_000]]],
        ['unloaded', (r) => { r.st.refuse = 'unloaded'; }, 'Can\'t move here: part of it is not loaded', [['Can\'t move here: part of it is not loaded', 4_000]]],
        // A source column whose generated values are gone for a `revert`.
        ['noProto', (r) => { r.st.refuse = 'noProto'; }, 'Can\'t move here: part of it is not loaded', [['Can\'t move here: part of it is not loaded', 4_000]]],
        ['full', (r) => { r.st.refuse = 'full'; }, EDIT_FULL_NOTICE, [[EDIT_FULL_NOTICE, 4_000]]],
        ['copyUnloaded', (r) => { r.st.unloadedCopy = true; }, 'Can\'t move here: part of it is not loaded', [['Can\'t move here: part of it is not loaded', 4_000]]],
        ['simFailed', (r) => { r.st.copyFail = new SimFailed('the sim stopped'); }, '', []],
      ];
      const unhandled: unknown[] = [];
      const onUnhandled = (e: unknown): void => { unhandled.push(e); };
      process.on('unhandledRejection', onUnhandled);
      try {
        for (const [name, arrange, text, notices] of cases) {
          const r = pasteRig();
          const src = boxAt(10, 67, 10);
          build(r, src);
          const before = new Map(r.entries);
          await nKey(r, src);
          r.actions.placeAt(10, 61, 10, true);
          arrange(r);
          expect(await r.confirm(), name).toBe(text);
          expect(r.shown, name).toEqual(notices);
          expect([r.tool.mode, r.actions.ghostState().shown, r.blockHistory.size, r.actions.busy()], name).toEqual(['place', true, 0, false]);
          expect(r.entries, name).toEqual(before);
          if (name === 'copyUnloaded' || name === 'simFailed') expect(r.posted, name).toEqual([]);
        }
        await vi.advanceTimersByTimeAsync(0);
      } finally {
        process.off('unhandledRejection', onUnhandled);
      }
      expect(unhandled).toEqual([]);
    });

    test('a Ctrl+Z of a block inside the source while placing, then RMB: the target holds the source as read at RMB, and the source cells outside the target are generated', async () => {
      const r = pasteRig();
      const src = boxAt(10, 67, 10);
      const at = boxAt(10, 61, 10);
      build(r, src);
      // A glass block placed inside the house, one step.
      expect((await r.actionPost([{ x: 13, y: 69, z: 13, op: 'set', value: val(GLASS), expect: 0 }])).ok).toBe(true);
      await nKey(r, src);
      // The ghost shows the glass (N's read).
      const glassAt = ((69 - 67) * 8 + 3) * 8 + 3;
      expect(r.g.clip!.values[glassAt]).toBe(val(GLASS));
      r.actions.placeAt(10, 61, 10, true);
      r.frame();
      // Ctrl+Z while placing takes the glass away.
      r.blockHistory.undo();
      await r.run(20);
      expect(r.valueAt(13, 69, 13)).toBe(0);
      expect(await r.confirm()).toBe('ok');
      expect(r.valueAt(13, 63, 13)).toBe(0);
      expect(Array.from(r.read(at))).toEqual(house());
      expect(generated(r, src)).toBe(true);
    });

    test('an Apply started after the two `copy`s were posted (`editState` 2 at their replies): `Can\'t move here: the world is regenerating`, nothing posted, both boxes unchanged', async () => {
      const r = pasteRig();
      const src = boxAt(10, 67, 10);
      const at = boxAt(10, 61, 10);
      build(r, src);
      await nKey(r, src);
      r.actions.placeAt(10, 61, 10, true);
      r.frame();
      r.st.copyDelayMs = 200;
      setTimeout(() => { r.st.editState = 2; }, 100);
      const p = r.actions.confirm();
      await vi.advanceTimersByTimeAsync(0);
      // Both reads posted at once, the source's with its generated values.
      expect([r.copies.slice(1), r.gens.slice(1)]).toEqual([[src, at], [true, false]]);
      await r.run(300);
      expect(await p).toBe('Can\'t move here: the world is regenerating');
      expect(r.shown).toEqual([['Can\'t move here: the world is regenerating', 4_000]]);
      expect([r.posted, r.tool.mode, r.blockHistory.size]).toEqual([[], 'place', 0]);
      expect(Array.from(r.read(src))).toEqual(house());
      expect(generated(r, at)).toBe(true);
      r.st.editState = 0;
      r.frame();
      expect(r.actions.ghostState().shown).toBe(true);
    });
  });

  test('the page wires it: the ghost\'s renderer methods, Ctrl+V and the placing keys, the placing context', () => {
    const s = readFileSync(new URL('../../src/ui/world/worldPage.ts', import.meta.url), 'utf8');
    expect(s).toMatch(/case 'selectTool': case 'copy': case 'cut': case 'paste': case 'move':\s+case 'turn': case 'turnBack': case 'raise': case 'lower':\s+selectToolAction\(a, selectActions\);\s+break;/);
    expect(s).toMatch(/placing: \(\) => tool\.mode === 'place',/);
    expect(s).toMatch(/setGhost: \(w, h, d, values\) => world\.setGhost\(w, h, d, values\),/);
    expect(s).toMatch(/ghostStep: \(\) => world\.ghostStep\(\),/);
    expect(s).toMatch(/placeGhost: \(x0, y0, z0, q\) => world\.placeGhost\(x0, y0, z0, q\),/);
    expect(s).toMatch(/hideGhost: \(\) => world\.hideGhost\(\),/);
    expect(s).toMatch(/ghostBuild: \(\) => world\.ghostBuild\(\),/);
    expect(s).toMatch(/setReplaced: \(x0, y0, z0, cells, count\) => world\.setReplaced\(x0, y0, z0, cells, count\),/);
    expect(s).toMatch(/hideReplaced: \(\) => world\.hideReplaced\(\),/);
  });
});

/**
 * A store model, jobs that settle when the test says so (each frame's work), and a sink that shows a staged payload at
 * the next pump (its upload), for the X-ray's Review Focus 1 (SP6a spec §8): T commits a record at Proto, D at
 * Decorated, L at Published, MESH stages a payload; each job resolves with the generation it was issued under; the
 * queued jobs a cancel names leave with `JobCancelled`. The sink keeps, per column, the seq and epoch staged and not yet
 * uploaded and the ones shown; `unstage` drops a payload not yet uploaded (true) or answers that it is shown (false).
 */
function xrayWorld() {
  const slotOf = (cx: number, cz: number): number => (cx & 63) + 64 * (cz & 63);
  const records = new Map<number, { cx: number; cz: number; status: number; block: number; light: number }>();
  const held = (cx: number, cz: number) => {
    const r = records.get(slotOf(cx, cz));
    return r !== undefined && r.cx === cx && r.cz === cz ? r : undefined;
  };
  const store: StreamStore = {
    versionsInto(cx, cz, out) {
      for (let dz = -1; dz <= 1; dz++) {
        for (let dx = -1; dx <= 1; dx++) {
          const k = 2 * (3 * (dz + 1) + (dx + 1));
          const r = held(cx + dx, cz + dz);
          out[k] = r?.block ?? -1;
          out[k + 1] = r?.light ?? -1;
        }
      }
    },
    holder(cx, cz) {
      const r = records.get(slotOf(cx, cz));
      return r === undefined ? 'free' : r.cx === cx && r.cz === cz ? 'self' : 'other';
    },
    freeColumn(cx, cz) {
      if (held(cx, cz) !== undefined) records.delete(slotOf(cx, cz));
    },
    freeProto() {},
  };
  const w = {
    generation: 0,
    epoch: 1,
    /** The sink's operations (stage, unstage, remove), counted. */
    ops: 0,
    queue: [] as Array<{ stage: Stage; cx: number; cz: number; run(): void; cancel(): void }>,
    pending: new Map<number, { seq: number; epoch: number }>(),
    shown: new Map<number, { seq: number; epoch: number }>(),
    /** The last seq staged per column. */
    lastSeq: new Map<number, number>(),
  };
  const jobs: CoordinatorJobs = {
    run(stage, cx, cz) {
      const generation = w.generation;
      return new Promise((resolve, reject) => {
        w.queue.push({
          stage, cx, cz,
          run() {
            const versions = new Int32Array(18);
            store.versionsInto(cx, cz, versions);
            if (stage === 'T') records.set(slotOf(cx, cz), { cx, cz, status: 1, block: 1, light: 0 });
            else if (stage === 'D') { const r = held(cx, cz)!; r.status = 2; r.block++; }
            else if (stage === 'L') { const r = held(cx, cz)!; r.status = 3; r.light++; }
            const payload = stage === 'MESH' ? ({ cx, cz, versions } as unknown as ColumnMeshPayload) : null;
            resolve({ versions: stage === 'L' || stage === 'MESH' ? versions : null, payload, generation });
          },
          cancel: () => reject(new JobCancelled()),
        });
      });
    },
    cancel(pred) {
      const keep = w.queue.filter((j) => !pred(j.stage, j.cx, j.cz));
      for (const j of w.queue) if (!keep.includes(j)) j.cancel();
      w.queue.splice(0, w.queue.length, ...keep);
    },
    liveWorkers: () => 4,
    generation: () => w.generation,
  };
  const sink: StreamSink = {
    stage(p, seq) {
      w.ops++;
      const k = colKey(p.cx, p.cz);
      w.pending.set(k, { seq, epoch: w.epoch });
      w.lastSeq.set(k, seq);
    },
    unstage(cx, cz) {
      w.ops++;
      return w.pending.delete(colKey(cx, cz));
    },
    remove(cx, cz) {
      w.ops++;
      w.pending.delete(colKey(cx, cz));
      w.shown.delete(colKey(cx, cz));
    },
  };
  /** Runs every queued job (those they lead to wait for the next update). */
  const settle = (): void => {
    const due = w.queue.splice(0, w.queue.length);
    for (const j of due) j.run();
  };
  /** The uploads: every staged payload is shown, swapped in whole. */
  const pump = (): void => {
    for (const [k, v] of w.pending) w.shown.set(k, v);
    w.pending.clear();
  };
  return { w, store, jobs, sink, settle, pump };
}

describe('the X-ray in the page: X, PageDown, PageUp and Home, the strip, the HUD line and the notice (SP6a spec §5.3, §7.1, §7.2; D10, D11)', () => {
  let dom: ReturnType<typeof installDom>;
  beforeEach(() => { dom = installDom(); });
  afterEach(() => { vi.unstubAllGlobals(); });
  const SRC = (): string => readFileSync(new URL('../../src/ui/world/worldPage.ts', import.meta.url), 'utf8');

  /** The page's X-ray over a recording renderer, the real strip and the notices shown, the camera at y `camera.y`. */
  const page = (y = 80.5) => {
    const calls: string[] = [];
    const shown: Array<[string, number | undefined]> = [];
    const camera = { y };
    const strip = createXrayStrip(dom.body as unknown as HTMLElement);
    const xray = createPageXray({
      renderer: {
        setXray: (on) => { calls.push(`setXray ${on}`); },
        setXrayBand: (a, b) => { calls.push(`band ${a} ${b}`); },
        setXrayColorMode: (m) => { calls.push(`mode ${m}`); },
      },
      strip,
      notices: { show: (text, o) => { shown.push([text, o?.timeoutMs]); } },
      cameraY: () => camera.y,
      keyName: pageKeyName,
    });
    const box = dom.body.querySelector('#world-xray-strip')!;
    return { xray, calls, shown, camera, box, line: () => box.children[0]!.textContent, strip };
  };
  /** The strip's two legends' `hidden`: [the kinds', the biomes'] (SP6b spec §7.3). */
  const legends = (box: { children: Array<{ hidden: boolean }> }): [boolean, boolean] => [box.children[1]!.hidden, box.children[2]!.hidden];

  test('X toggles `setXray`, the strip and the HUD line; off at the start, at every depth', () => {
    const p = page();
    expect([p.xray.on, p.xray.band, p.xray.hud(), p.box.hidden]).toEqual([false, XRAY_ALL, null, true]);
    p.xray.action('xray');
    expect(p.calls).toEqual(['setXray true']);
    expect([p.xray.on, p.box.hidden, p.line()]).toEqual([true, false, 'X-ray · y −64 … 319 · by cave type']);
    expect(p.xray.hud()).toEqual({ band: XRAY_ALL, mode: 0 });
    expect(p.xray.hud()!.band).toBe(XRAY_ALL);
    p.xray.action('xray');
    expect(p.calls).toEqual(['setXray true', 'setXray false']);
    expect([p.xray.on, p.box.hidden, p.xray.hud()]).toEqual([false, true, null]);
    // The page wires the strip into the top container the HUD mounts into first (SP6b spec §9.5, D8), the HUD's line
    // from `hud()`, and the four keys to `action`.
    const s = SRC();
    expect(s).toMatch(/const worldTop = mountWorldTop\(host\);\n\s+teardown\.push\(\(\) => worldTop\.remove\(\)\);\n\s+const xrayStrip = createXrayStrip\(worldTop\);/);
    expect(s).toMatch(/\? mountWorldHud\(worldTop, \(\) => \{/);
    expect(s).toMatch(/teardown\.push\(\(\) => xrayStrip\.dispose\(\)\);/);
    expect(s).toMatch(/xray: pageXray\.hud\(\),/);
    expect(s).toMatch(/case 'xray': case 'xrayDown': case 'xrayUp': case 'xrayAll': case 'xrayColor': pageXray\.action\(a\); break;/);
    expect(s).toMatch(/renderer: world,\n\s+strip: xrayStrip,/);
    expect(s).toMatch(/cameraY: \(\) => fly\.y,/);
  });

  test('the first X in a page shows the notice once (6 s), its key names from the key map; another page shows it again', () => {
    expect(xrayNotice(pageKeyName)).toBe('X-ray: C colours it by cave type or cave biome; Page Down and Page Up move the depth band, Home shows every depth');
    expect(XRAY_NOTICE_MS).toBe(6000);
    const p = page();
    for (let i = 0; i < 5; i++) p.xray.action('xray');
    p.xray.action('xrayDown');
    p.xray.action('xrayAll');
    expect(p.shown).toEqual([[xrayNotice(pageKeyName), 6000]]);
    // PageDown before any X shows nothing; the next page's first X shows it.
    p.strip.dispose();
    const q = page();
    q.xray.action('xrayDown');
    expect(q.shown).toEqual([]);
    q.xray.action('xray');
    expect(q.shown).toEqual([[xrayNotice(pageKeyName), 6000]]);
  });

  test('PageDown with the X-ray off still moves the band (shown at the next X); PageUp moves it 8 up; Home gives every depth', () => {
    const p = page(80.5);
    p.xray.action('xrayDown');
    expect(p.calls).toEqual(['band 64 95']);
    expect([p.xray.on, p.box.hidden, p.xray.hud(), [p.xray.band.yMin, p.xray.band.yMax]]).toEqual([false, true, null, [64, 95]]);
    p.xray.action('xray');
    expect(p.calls).toEqual(['band 64 95', 'setXray true']);
    expect([p.box.hidden, p.line()]).toEqual([false, 'X-ray · y 64 … 95 · by cave type']);
    expect(p.xray.hud()).toEqual({ band: p.xray.band, mode: 0 });
    // The camera moved: a band that is not all moves by 8 from where it is.
    p.camera.y = -200;
    p.xray.action('xrayUp');
    expect(p.calls.at(-1)).toBe('band 72 103');
    expect(p.line()).toBe('X-ray · y 72 … 103 · by cave type');
    p.xray.action('xrayAll');
    expect(p.calls.at(-1)).toBe('band -64 319');
    expect([p.xray.band, p.line()]).toEqual([XRAY_ALL, 'X-ray · y −64 … 319 · by cave type']);
    // From all again, the first press centres on the camera, clamped inside the world.
    p.xray.action('xrayUp');
    expect(p.calls.at(-1)).toBe('band -64 -33');
  });

  test('C toggles the colour mode with the X-ray off (shown at the next X) and on: `setXrayColorMode`, the strip\'s line and legend, the HUD line, the 1.5 s notice "X-ray by cave biome" / "X-ray by cave type" (SP6b spec §7.3, D7)', () => {
    expect([xrayColorNotice(1), xrayColorNotice(0)]).toEqual(['X-ray by cave biome', 'X-ray by cave type']);
    let changes = 0;
    const calls: string[] = [];
    const shown: Array<[string, number | undefined]> = [];
    const strip = createXrayStrip(dom.body as unknown as HTMLElement);
    const xray = createPageXray({
      renderer: {
        setXray: (on) => { calls.push(`setXray ${on}`); },
        setXrayBand: (a, b) => { calls.push(`band ${a} ${b}`); },
        setXrayColorMode: (m) => { calls.push(`mode ${m}`); },
      },
      strip,
      notices: { show: (text, o) => { shown.push([text, o?.timeoutMs]); } },
      cameraY: () => 80.5,
      keyName: pageKeyName,
      changed: () => { changes++; },
    });
    const box = dom.body.querySelector('#world-xray-strip')!;
    const line = (): string => box.children[0]!.textContent;
    // By cave type at a page's start.
    expect([xray.mode, legends(box)]).toEqual([0, [false, true]]);
    // C with the X-ray off: the mode and the uniform switch, the notice shows, the strip stays hidden; no X-ray toggle.
    xray.action('xrayColor');
    expect(calls).toEqual(['mode 1']);
    expect(shown).toEqual([['X-ray by cave biome', NIGHT_VISION_NOTICE_MS]]);
    expect(NIGHT_VISION_NOTICE_MS).toBe(1500);
    expect([xray.mode, xray.on, box.hidden, xray.hud(), changes]).toEqual([1, false, true, null, 1]);
    // The next X shows it: the line and the biome legend.
    xray.action('xray');
    expect(calls).toEqual(['mode 1', 'setXray true']);
    expect([box.hidden, line(), legends(box)]).toEqual([false, 'X-ray · y −64 … 319 · by cave biome', [true, false]]);
    expect(xray.hud()).toEqual({ band: XRAY_ALL, mode: 1 });
    // C with the X-ray on: back to by cave type at once.
    xray.action('xrayColor');
    expect(calls).toEqual(['mode 1', 'setXray true', 'mode 0']);
    expect(shown.at(-1)).toEqual(['X-ray by cave type', 1500]);
    expect([xray.mode, xray.on, line(), legends(box)]).toEqual([0, true, 'X-ray · y −64 … 319 · by cave type', [false, true]]);
    expect(xray.hud()).toEqual({ band: XRAY_ALL, mode: 0 });
    // A band step keeps the mode; Home too.
    xray.action('xrayColor');
    xray.action('xrayDown');
    expect([line(), legends(box)]).toEqual(['X-ray · y 64 … 95 · by cave biome', [true, false]]);
    xray.action('xrayAll');
    expect([xray.mode, line()]).toEqual([1, 'X-ray · y −64 … 319 · by cave biome']);
    // X off and on keeps it (the mode is page state, never saved).
    xray.action('xray');
    xray.action('xray');
    expect([xray.mode, line(), legends(box)]).toEqual([1, 'X-ray · y −64 … 319 · by cave biome', [true, false]]);
    expect(calls.filter((c) => c.startsWith('mode'))).toEqual(['mode 1', 'mode 0', 'mode 1']);
    // Two notices after the first X's: one per C.
    expect(shown.map(([t]) => t)).toEqual(['X-ray by cave biome', xrayNotice(pageKeyName), 'X-ray by cave type', 'X-ray by cave biome']);
    // The page wires C into the X-ray's keys (pinned in the first test); no setting stores the mode (as the band).
    expect(Object.keys(SETTINGS_DEFAULTS).filter((k) => /xray/i.test(k))).toEqual([]);
  });

  test('keys act only while the world owns the controls: with the map owning, X and PageDown are neither acted on nor prevented (SP6a spec §7.1)', () => {
    const p = page();
    const target = Object.assign(new EventTarget(), { requestPointerLock: () => Promise.resolve() });
    const doc = Object.assign(new EventTarget(), { pointerLockElement: null as unknown });
    let owner: 'world' | 'map' = 'map';
    const input = attachInput(target as unknown as HTMLElement, {
      // As the page's `onAction` routes the four (pinned above).
      onAction: (a) => { if (a === 'xray' || a === 'xrayDown' || a === 'xrayUp' || a === 'xrayAll') p.xray.action(a); },
      onLook() {},
      onButton() {},
      wheelCtrlAsSlot: () => false,
      placing: () => false,
      isTextFocus: () => false,
      active: () => owner === 'world',
      doc: doc as unknown as Pick<Document, 'addEventListener' | 'removeEventListener' | 'pointerLockElement'>,
      win: new EventTarget() as unknown as Pick<Window, 'addEventListener' | 'removeEventListener'>,
    });
    const press = (code: string, key: string): Event => {
      const e = Object.assign(new Event('keydown', { cancelable: true }), { code, key, ctrlKey: false, shiftKey: false, altKey: false, metaKey: false, repeat: false });
      doc.dispatchEvent(e);
      doc.dispatchEvent(Object.assign(new Event('keyup'), { code, key }));
      return e;
    };
    for (const [code, key] of [['KeyX', 'x'], ['PageDown', 'PageDown'], ['PageUp', 'PageUp'], ['Home', 'Home']] as const) {
      expect(press(code, key).defaultPrevented, code).toBe(false);
    }
    expect([p.calls, p.xray.on, p.xray.band]).toEqual([[], false, XRAY_ALL]);
    owner = 'world';
    expect(press('KeyX', 'x').defaultPrevented).toBe(true);
    expect(press('PageDown', 'PageDown').defaultPrevented).toBe(true);
    expect(p.calls).toEqual(['setXray true', 'band 64 95']);
    input.dispose();
    // The page's `active` is the map overlay's owner (SP4c spec §2.3).
    expect(SRC()).toMatch(/active: \(\) => mapRef === null \|\| mapRef\.owner === 'world',/);
  });

  test('with the map split and a band slider focused (the map owns, `ownerOf`), PageDown is neither acted on nor prevented, so only the slider moves (SP6a spec §7.1, §7.3)', () => {
    const p = page();
    const tab = createCavesTab(dom.body as unknown as HTMLElement, {
      onXray: () => {}, onColorMode: () => {}, onBand: (b) => p.xray.setBand(b), openSlice: () => {}, showCaveBiomes: () => {},
      revealParameters: () => {}, revealBiomeParameters: () => {}, highlightCaveBiome: () => {},
      find: () => new Promise(() => {}), cancelFind: () => {}, savePlace: null, camera: () => ({ x: 0, y: 80, z: 0 }),
    });
    const target = Object.assign(new EventTarget(), { requestPointerLock: () => Promise.resolve() });
    const actions: string[] = [];
    const input = attachInput(target as unknown as HTMLElement, {
      onAction: (a) => {
        actions.push(a);
        if (a === 'xray' || a === 'xrayDown' || a === 'xrayUp' || a === 'xrayAll') p.xray.action(a);
      },
      onLook() {},
      onButton() {},
      wheelCtrlAsSlot: () => false,
      placing: () => false,
      // As the page: the map is no panel of `keyPanels`, so a focused map slider is not text entry (the owner guards it).
      isTextFocus: () => worldIgnoresKeys(dom.document.activeElement, []),
      // Mode B shown and not locked: the map owns (SP4c spec §2.3), so the world's keys do not act.
      active: () => ownerOf('split', true, false) === 'world',
      doc: dom.document as unknown as Pick<Document, 'addEventListener' | 'removeEventListener' | 'pointerLockElement'>,
      win: new EventTarget() as unknown as Pick<Window, 'addEventListener' | 'removeEventListener'>,
    });
    const low = dom.el('map-caves-low');
    low.focus();
    expect(dom.document.activeElement).toBe(low);
    expect(worldIgnoresKeys(dom.document.activeElement, [])).toBe(false);
    for (const [code, key] of [['PageDown', 'PageDown'], ['PageUp', 'PageUp'], ['Home', 'Home']] as const) {
      const e = Object.assign(new Event('keydown', { cancelable: true }), { code, key, ctrlKey: false, shiftKey: false, altKey: false, metaKey: false, repeat: false });
      dom.document.dispatchEvent(e);
      dom.document.dispatchEvent(Object.assign(new Event('keyup'), { code, key }));
      expect(e.defaultPrevented, code).toBe(false);
    }
    expect([actions, p.calls, p.xray.band]).toEqual([[], [], XRAY_ALL]);
    // The browser moves the focused slider (its default action): only the slider's band reaches the page.
    low.value = '-56';
    low.dispatchEvent(new Event('input'));
    expect(p.calls).toEqual(['band -56 319']);
    expect(p.xray.band).toEqual(bandSet(-56, 319));
    input.dispose();
    tab.dispose();
    // The page's `active` is the overlay's owner, and its `isTextFocus` the panels of `keyPanels` only.
    const s = SRC();
    expect(s).toMatch(/active: \(\) => mapRef === null \|\| mapRef\.owner === 'world',/);
    expect(s).toMatch(/isTextFocus: \(\) => worldIgnoresKeys\(document\.activeElement as HTMLElement \| null, keyPanels\),/);
  });

  test('Review Focus 5: with the map split and the caveBiome layer\'s y number field focused (owner map, `ownerOf`), C is neither acted on nor prevented (input.ts:132) and the X-ray mode is unchanged; the y slider, which is no text entry, is guarded by the owner alone, and with the world owning C acts and is prevented (SP6b spec §7.3, §9.1)', () => {
    const p = page();
    const bar = dom.document.createElement('div');
    dom.body.append(bar);
    const ys: number[] = [];
    createToolbar(bar as unknown as HTMLElement, {
      session: { state: { seedText: '42', profile: 'default', params: { climate: { scaleMul: 1 } } }, canUndo: false, canRedo: false } as unknown as WorldSession,
      notices: {} as never, layer: 'caveBiome', caveY: 0, onCaveY: (y) => ys.push(y), edit: (_e, fn) => fn(), onLayer: () => {}, onGrid: () => {}, onCut: () => {},
      open3dHref: () => '/?at=0,0', embedded: null,
    });
    const target = Object.assign(new EventTarget(), { requestPointerLock: () => Promise.resolve() });
    const actions: string[] = [];
    let owner: 'world' | 'map' = ownerOf('split', true, false);
    expect(owner).toBe('map');
    const input = attachInput(target as unknown as HTMLElement, {
      onAction: (a) => {
        actions.push(a);
        if (a === 'xray' || a === 'xrayDown' || a === 'xrayUp' || a === 'xrayAll' || a === 'xrayColor') p.xray.action(a);
      },
      onLook() {},
      onButton() {},
      wheelCtrlAsSlot: () => false,
      placing: () => false,
      // As the page: the map is no panel of `keyPanels`, so only a text-entry control counts as text focus (the owner guards the rest).
      isTextFocus: () => worldIgnoresKeys(dom.document.activeElement, []),
      active: () => owner === 'world',
      doc: dom.document as unknown as Pick<Document, 'addEventListener' | 'removeEventListener' | 'pointerLockElement'>,
      win: new EventTarget() as unknown as Pick<Window, 'addEventListener' | 'removeEventListener'>,
    });
    const press = (): Event => {
      const e = Object.assign(new Event('keydown', { cancelable: true }), { code: 'KeyC', key: 'c', ctrlKey: false, shiftKey: false, altKey: false, metaKey: false, repeat: false });
      dom.document.dispatchEvent(e);
      dom.document.dispatchEvent(Object.assign(new Event('keyup'), { code: 'KeyC', key: 'c' }));
      return e;
    };
    const inputs = bar.querySelectorAll('input');
    const field = inputs.find((i) => i.getAttribute('aria-label') === 'Cave biome y value')!;
    const slider = inputs.find((i) => i.getAttribute('aria-label') === 'Cave biome y')!;
    expect([field.type, slider.type, field.parentElement!.hidden]).toEqual(['number', 'range', false]);
    field.focus();
    expect(dom.document.activeElement).toBe(field);
    // A number field is text entry: C types into it, whoever owns the keys.
    expect(worldIgnoresKeys(dom.document.activeElement, [])).toBe(true);
    expect(press().defaultPrevented).toBe(false);
    expect([actions, p.calls, p.shown, p.xray.mode, legends(p.box), ys]).toEqual([[], [], [], 0, [false, true], []]);
    owner = 'world';
    expect(press().defaultPrevented).toBe(false);
    expect([actions, p.calls, p.xray.mode]).toEqual([[], [], 0]);
    // The y slider focused, the map owning: not text entry, so the owner alone keeps C from the world.
    owner = 'map';
    slider.focus();
    expect(worldIgnoresKeys(dom.document.activeElement, [])).toBe(false);
    expect(press().defaultPrevented).toBe(false);
    expect([actions, p.calls, p.xray.mode]).toEqual([[], [], 0]);
    // The world owns again (the pointer locked over the 3D side): C switches the colours and is prevented.
    owner = 'world';
    expect(press().defaultPrevented).toBe(true);
    expect([actions, p.calls, p.xray.mode]).toEqual([['xrayColor'], ['mode 1'], 1]);
    input.dispose();
  });

  test('the Caves tab in step with the page\'s X-ray (SP6a spec §7.3): `changed` after every toggle and band change; the overlay gets the tab\'s deps and the state; the radius is the fog end', () => {
    let changes = 0;
    const strip = createXrayStrip(dom.body as unknown as HTMLElement);
    const xray = createPageXray({
      renderer: { setXray: () => {}, setXrayBand: () => {}, setXrayColorMode: () => {} }, strip, notices: { show: () => {} }, cameraY: () => 80, keyName: pageKeyName,
      changed: () => { changes++; },
    });
    xray.action('xray');
    xray.action('xrayDown');
    xray.action('xrayUp');
    xray.action('xrayAll');
    xray.setBand(bandSet(0, 31));
    xray.action('xray');
    expect(changes).toBe(6);
    // The radius readout: the fog end at the render distance, (rd − 1)·16.
    for (const rd of [2, 8, 12, 16]) expect(xrayRadiusOf(rd), `rd ${rd}`).toBe(fogRange(rd, 64, { start: 0, end: 0 }).end);
    expect(xrayRadiusOf(12)).toBe(176);
    const s = SRC();
    expect(s).toMatch(/const pushXray = \(\): void => mapRef\?\.setXray\(pageXray\.on, pageXray\.band, xrayRadiusOf\(liveRd\)\);/);
    expect(s).toMatch(/keyName: pageKeyName,\n\s+changed: pushXray,\n\s+\}\);/);
    // A render distance moves the readout.
    expect(s).toMatch(/fogStep\.rescan\(\);\n(\s+\/\/.*\n)*\s+pushXray\(\);/);
    const overlay = s.slice(s.indexOf('    const mapOverlay = createMapOverlay({'));
    const args = overlay.slice(0, overlay.indexOf('\n    });'));
    expect(args).toMatch(/caves: \{\n\s+tab: \{\n\s+onXray: \(on\) => \{ if \(on !== pageXray\.on\) pageXray\.action\('xray'\); \},\n\s+onBand: \(b\) => pageXray\.setBand\(b\),/);
    expect(args).toMatch(/camera: \(\) => fly,/);
    expect(args).toMatch(/xray: \(\) => \(\{ on: pageXray\.on, band: pageXray\.band, radius: xrayRadiusOf\(liveRd\) \}\),/);
  });

  /**
   * Review Focus 1's run (SP6a's and SP6b's): the renderer's X-ray over a real material system (`xrayColorMode`'s writes
   * counted), the real strip and the page's X-ray over it, a world at RD 4 filled at epoch 1 and shown; `before` acts on
   * the X-ray before the Apply, `edit` changes the draft's params (asserting the default it moves), then the Apply
   * regenerates from T at epoch 2 over 30 fake frames of 12 updates each, `key(frame)` pressing the X-ray's keys at the
   * frame's start (they must stage, drop or remove nothing). Returns what each test asserts on.
   */
  const regenUnderXray = async (o: {
    before(xray: ReturnType<typeof createPageXray>): void;
    edit(params: Record<string, unknown>): void;
    key(frame: number, xray: ReturnType<typeof createPageXray>): void;
  }) => {
    const flush = (): Promise<void> => new Promise((r) => { setImmediate(r); });
    // The renderer's X-ray over a real material system, the sky dome and a clear colour (no GL context in Node).
    const materials = createMaterialSystem({ variant: 'batch', ao: true, smoothLight: true }, createFlatColorArray());
    // `xrayColorMode`'s writes counted (the X-ray material's uniform is the system's own object).
    const modeUniform = materials.xray.uniforms['xrayColorMode']!;
    let modeValue = modeUniform.value as number;
    let modeWrites = 0;
    Object.defineProperty(modeUniform, 'value', {
      get: () => modeValue,
      set: (v: number) => { modeWrites++; modeValue = v; },
      enumerable: true,
    });
    const sky = { visible: true };
    const clearColor = new Color(0x87ceeb);
    let clearAlpha = 1;
    const clear = {
      getClearColor: (t: Color) => t.copy(clearColor),
      getClearAlpha: () => clearAlpha,
      setClearColor: (c: Color, a = 1) => { clearColor.copy(c); clearAlpha = a; },
    };
    // The world's sink is a fake here: no section renderer to tell (its X-ray batches' draw, Task 48 lever 4c).
    const control = createXrayControl(materials, sky, clear as never, { setXray() {} });
    const fly = { y: 80.5 };
    const shownNotices: string[] = [];
    const strip = createXrayStrip(dom.body as unknown as HTMLElement);
    const xray = createPageXray({
      // The renderer forwards the colour mode to the control (`WorldRenderer.setXrayColorMode`).
      renderer: { ...control, setXrayColorMode: (m) => control.setColorMode(m) },
      strip, notices: { show: (text) => { shownNotices.push(text); } }, cameraY: () => fly.y, keyName: pageKeyName,
    });

    // A world at RD 4 filled at the first draft (epoch 1) and shown.
    const world = xrayWorld();
    const { w } = world;
    const c = createCoordinator({
      jobs: world.jobs, store: world.store, sink: world.sink, throttle: createThrottle({ max: 3 }), rd: 4, rdMax: 16,
      retainAllProtos: true, strict: true, generation: 0, epoch: 1, onEvent: (e) => { throw new Error(`unexpected event ${e.kind}`); },
    });
    const cam = { x: 8.5, z: 8.5, yawDeg: 37.5 };
    const counts = createCoordinatorCounts();
    const work = async (updates: number): Promise<void> => {
      for (let u = 0; u < updates; u++) {
        c.update(cam);
        await flush();
        world.settle();
        await flush();
      }
    };
    for (let i = 0; i < 400 && !(c.firstFill() && w.queue.length === 0 && c.counts(counts).MESH.done === counts.MESH.needed); i++) await work(1);
    world.pump();
    expect(c.firstFill()).toBe(true);
    expect([counts.stale, w.shown.size]).toEqual([0, counts.MESH.needed]);

    o.before(xray);
    // The Apply: the edited draft regenerates from T (`regenFrom`), at epoch 2 under the pool's next generation, as the
    // apply control does it.
    const session = openMapSession(DEFAULT_MAP_STATE, () => [1, 2]);
    const s0 = session.state;
    const next = structuredClone(s0.params) as unknown as Record<string, unknown>;
    o.edit(next);
    const draft = (params: unknown) => {
      const h = stageHashes(params);
      const hex: Record<string, string> = {};
      for (const [k, v] of Object.entries(h)) hex[k] = hex64(v!);
      return appliedDraftOf('seed', { stageHashes: hex, genKey: hex64(genKey(s0.seed, h)) });
    };
    const epochs = createEpochs();
    const a = draft(s0.params);
    const b = draft(next);
    expect(epochs.of(a.genKey)).toBe(1);
    const from = regenFrom(a, b);
    expect(from).toBe('T');
    w.generation = 1;
    c.apply({ epoch: epochs.of(b.genKey), generation: 1, from: from! });
    w.epoch = c.counts(counts).epoch;
    expect(w.epoch).toBe(2);

    const staleAt: number[] = [];
    // Each frame does 12 updates' work (the jobs of each settle before the next): the regeneration is under way from
    // frame 4 and done before frame 30 (stale 64, 33 and 26 at frames 5, 10 and 11 when written).
    for (let frame = 0; frame < 30; frame++) {
      const ops = w.ops;
      o.key(frame, xray);
      // The X-ray's keys write uniforms and the strip only: nothing staged, dropped or removed.
      expect(w.ops, `frame ${frame}`).toBe(ops);
      staleAt.push(c.counts(counts).stale);
      await work(12);
      world.pump();
    }
    c.update(cam);
    c.counts(counts);

    // The keys acted while the world regenerated.
    for (const f of [5, 10, 11]) expect(staleAt[f], `stale at frame ${f}`).toBeGreaterThan(0);
    // Every column shows the Apply's payload, whole: its last staged seq, at epoch 2; nothing waits.
    expect(w.pending.size).toBe(0);
    expect(w.shown.size).toBe(counts.MESH.needed);
    for (const [k, v] of w.shown) expect(v, `column ${k}`).toEqual({ seq: w.lastSeq.get(k), epoch: 2 });
    expect([counts.stale, counts.epoch, counts.MESH.done]).toEqual([0, 2, counts.MESH.needed]);
    const box = dom.body.querySelector('#world-xray-strip')!;
    return { xray, uniforms: materials.xray.uniforms, modeWrites: () => modeWrites, sky, clearColor, shownNotices, box };
  };

  test('Review Focus 1: X on, an Apply of `caves.cheese.offset` 0.5 → 0.20 settling over 30 fake frames with PageDown at frame 5 and X twice at frames 10 and 11: the strip reads the moved band, `xrayOn` is 1 at the end, every column\'s shown seq is the Apply\'s, the stale count reaches 0', async () => {
    const r = await regenUnderXray({
      // X on, before the Apply.
      before: (xray) => { xray.action('xray'); },
      edit: (params) => {
        const caves = params['caves'] as { cheese: { offset: number } };
        expect(caves.cheese.offset).toBe(0.5);
        caves.cheese.offset = 0.2;
      },
      key: (frame, xray) => {
        if (frame === 5) xray.action('xrayDown');
        if (frame === 10 || frame === 11) xray.action('xray');
      },
    });
    const { xray } = r;
    // The strip reads the moved band (PageDown from all at y 80.5: [64, 95]), shown; one notice, at the first X.
    expect([xray.on, xray.band.all, xray.band.yMin, xray.band.yMax]).toEqual([true, false, 64, 95]);
    expect([r.box.hidden, r.box.children[0]!.textContent]).toEqual([false, 'X-ray · y 64 … 95 · by cave type']);
    expect(r.shownNotices).toEqual([xrayNotice(pageKeyName)]);
    // `xrayOn` 1 with the band, the sky hidden and the X-ray's clear colour; no key wrote the colour mode.
    const u = r.uniforms;
    expect([u['xrayOn']!.value, u['xrayYMin']!.value, u['xrayYMax']!.value]).toEqual([1, 64, 95]);
    expect(r.modeWrites()).toBe(0);
    expect(r.sky.visible).toBe(false);
    expect(r.clearColor.getHex()).toBe(new Color().setHex(0x0b0e14, 'srgb').getHex());
  });

  test('Review Focus 1 (SP6b spec §7.3): X on in biome mode, an Apply of `caves.biomes.lush.hMin` 0.4 → 0.2 settling over 30 fake frames with C at frame 5 and X twice at frames 10 and 11: the strip ends \'· by cave type\', `xrayColorMode` is 0 and `xrayOn` 1 at the end, the uniform written once per C, every column\'s shown seq is the Apply\'s', async () => {
    const r = await regenUnderXray({
      // X on, then C: biome mode, before the Apply.
      before: (xray) => {
        xray.action('xray');
        xray.action('xrayColor');
        expect([xray.on, xray.mode]).toEqual([true, 1]);
      },
      edit: (params) => {
        const biomes = (params['caves'] as { biomes: { lush: { hMin: number } } }).biomes;
        expect(biomes.lush.hMin).toBe(0.4);
        biomes.lush.hMin = 0.2;
      },
      key: (frame, xray) => {
        if (frame === 5) xray.action('xrayColor');
        if (frame === 10 || frame === 11) xray.action('xray');
      },
    });
    const { xray } = r;
    // The mode stays as C set it at frame 5 (by cave type) through the two X presses; the band every depth.
    expect([xray.on, xray.mode, xray.band]).toEqual([true, 0, XRAY_ALL]);
    expect(r.box.hidden).toBe(false);
    expect(r.box.children[0]!.textContent.endsWith('· by cave type')).toBe(true);
    expect([r.box.children[1]!.hidden, r.box.children[2]!.hidden]).toEqual([false, true]);
    // `xrayColorMode` 0 and `xrayOn` 1; the uniform written once per C (two Cs), never by X.
    const u = r.uniforms;
    expect([u['xrayColorMode']!.value, u['xrayOn']!.value]).toEqual([0, 1]);
    expect(r.modeWrites()).toBe(2);
    expect(r.shownNotices).toEqual([xrayNotice(pageKeyName), 'X-ray by cave biome', 'X-ray by cave type']);
  });
});

describe('the key K in the page (SP8c1 spec §7.2)', () => {
  let dom: ReturnType<typeof installDom>;
  beforeEach(() => { dom = installDom(); });
  afterEach(() => { vi.unstubAllGlobals(); });

  test('K saves the setting, ticks the Settings box and shows "Sound off" or "Sound on"; the volumes stay', () => {
    const items = new Map<string, string>();
    const storage = { getItem: (k: string) => items.get(k) ?? null, setItem: (k: string, v: string) => { items.set(k, v); } };
    const volumes = { master: 80, effects: 30, ambience: 50 };
    saveSettings(storage, { ...SETTINGS_DEFAULTS, volumes });
    let settings = loadSettings(storage);
    const onSettings = vi.fn<(s: WorldSettings) => void>();
    const panel = mountSettingsPanel(dom.body as unknown as HTMLElement, { settings, onSettings, rdMax: 12, defaultRd: 10, onClose: () => {} });
    const shown: Array<[string, number | undefined]> = [];
    const notices = { show: (text: string, o?: { timeoutMs?: number }) => { shown.push([text, o?.timeoutMs]); } };
    const box = dom.el('setting-muted') as FakeElement & { checked: boolean };
    for (const muted of [true, false]) {
      settings = toggleMute(settings, { save: (s) => saveSettings(storage, s), panel, notices });
      expect(settings).toEqual({ ...SETTINGS_DEFAULTS, volumes, muted });
      expect(loadSettings(storage)).toEqual(settings);
      expect(box.checked).toBe(muted);
    }
    expect(shown).toEqual([['Sound off', 1500], ['Sound on', 1500]]);
    expect(onSettings).not.toHaveBeenCalled();
    const src = readFileSync(new URL('../../src/ui/world/worldPage.ts', import.meta.url), 'utf8');
    expect(src).toMatch(/case 'mute':\s+settings = toggleMute\(settings, \{ save: \(next\) => saveSettings\(storage, next\), panel: settingsPanel, notices, soundOver: sound\?\.over \}\);/);
  });

  test('once the sound has turned itself off for good, K says so in place of "Sound on", and still saves (spec §7.4)', () => {
    const save = vi.fn<(s: WorldSettings) => void>(), panel = { setMuted: vi.fn() }, show = vi.fn();
    const o = { save, panel, notices: { show }, soundOver: true };
    const off = toggleMute(SETTINGS_DEFAULTS, o), on = toggleMute(off, o);
    expect([off.muted, on.muted]).toEqual([true, false]);
    expect(save.mock.calls).toEqual([[off], [on]]);
    expect(panel.setMuted.mock.calls).toEqual([[true], [false]]);
    expect(show.mock.calls).toEqual([['Sound off', { timeoutMs: 1500 }], [SOUND_NOTICE, { kind: 'warn' }]]);
  });
});

describe('night vision in the page: L, the notice, the setting and the Settings checkbox (SP6a spec §6.2, §7.1, §7.2; D15)', () => {
  let dom: ReturnType<typeof installDom>;
  beforeEach(() => { dom = installDom(); });
  afterEach(() => { vi.unstubAllGlobals(); });
  const SRC = (): string => readFileSync(new URL('../../src/ui/world/worldPage.ts', import.meta.url), 'utf8');
  const HZ = 1000 / 60;

  /** The page's L over a memory storage, the real Settings screen and the notices shown. */
  const page = () => {
    const items = new Map<string, string>();
    const storage = { getItem: (k: string) => items.get(k) ?? null, setItem: (k: string, v: string) => { items.set(k, v); } };
    let settings = loadSettings(storage);
    const onSettings = vi.fn<(s: WorldSettings) => void>((s) => {
      settings = s;
      saveSettings(storage, s);
    });
    const panel = mountSettingsPanel(dom.body as unknown as HTMLElement, { settings, onSettings, rdMax: 12, defaultRd: 10, onClose: () => {} });
    const shown: Array<[string, number | undefined]> = [];
    const notices = { show: (text: string, o?: { timeoutMs?: number }) => { shown.push([text, o?.timeoutMs]); } };
    const press = (): void => {
      settings = toggleNightVision(settings, { save: (s) => saveSettings(storage, s), panel, notices });
    };
    const box = () => dom.el('setting-night-vision') as FakeElement & { checked: boolean };
    return { items, storage, settings: () => settings, onSettings, panel, shown, press, box };
  };

  test('L shows the 1.5 s notice "Night vision on" / "Night vision off" and saves the setting; the Settings checkbox follows', () => {
    expect(NIGHT_VISION_NOTICE_MS).toBe(1500);
    expect([nightVisionNotice(true), nightVisionNotice(false)]).toEqual(['Night vision on', 'Night vision off']);
    const p = page();
    expect([p.settings().nightVision, p.box().checked]).toEqual([false, false]);
    p.press();
    expect(p.shown).toEqual([['Night vision on', 1500]]);
    expect([p.settings().nightVision, p.box().checked]).toEqual([true, true]);
    expect(JSON.parse(p.items.get(SETTINGS_KEY)!)).toMatchObject({ nightVision: true });
    expect(loadSettings(p.storage)).toEqual({ ...SETTINGS_DEFAULTS, nightVision: true });
    // The checkbox follows without the screen calling onSettings; the screen's copy has it for a later change.
    expect(p.onSettings).not.toHaveBeenCalled();
    const fov = dom.el('setting-fov');
    fov.value = '80';
    fov.dispatchEvent(new Event('input'));
    expect(p.onSettings).toHaveBeenLastCalledWith({ ...SETTINGS_DEFAULTS, nightVision: true, fov: 80 });
    p.press();
    expect(p.shown).toEqual([['Night vision on', 1500], ['Night vision off', 1500]]);
    expect([p.settings().nightVision, p.box().checked]).toEqual([false, false]);
    expect(loadSettings(p.storage)).toEqual({ ...SETTINGS_DEFAULTS, fov: 80 });
    // The checkbox is the other way in: it changes the setting through onSettings (the page's applySettings).
    p.box().checked = true;
    p.box().dispatchEvent(new Event('change'));
    expect(p.settings().nightVision).toBe(true);
    expect(loadSettings(p.storage).nightVision).toBe(true);
    // The page wires L to `toggleNightVision`, its setting to the frame's ease and the screen to `setNightVision`.
    const s = SRC();
    expect(s).toMatch(/case 'nightVision':\s+settings = toggleNightVision\(settings, \{ save: \(next\) => saveSettings\(storage, next\), panel: settingsPanel, notices \}\);/);
    expect(s.match(/nightVision: \(\) => settings\.nightVision,/g)).toHaveLength(2);
  });

  test('L toggled twice posts no worker message and leaves `litHash` of the loaded columns unchanged', async () => {
    const flush = (): Promise<void> => new Promise((r) => { setImmediate(r); });
    // Loaded columns: the spawn's column generated to L in process.
    const params = resolveProfile('default');
    const sp = findSpawn(createGenContext(seedFromInput('42'), params));
    const { view } = await genRegion({ seed: '42', params, cx0: sp.x >> 4, cz0: sp.z >> 4, w: 1, h: 1, upTo: 'L', order: 'spiral', threads: 1 });
    const lit0 = view.litHash();

    // A streaming world at rest at RD 4: every job the coordinator runs is a worker message, counted.
    const world = xrayWorld();
    const { w } = world;
    let runs = 0;
    const jobs: CoordinatorJobs = { ...world.jobs, run: (stage, cx, cz, protoOnly, edit) => { runs++; return world.jobs.run(stage, cx, cz, protoOnly, edit); } };
    const c = createCoordinator({
      jobs, store: world.store, sink: world.sink, throttle: createThrottle({ max: 3 }), rd: 4, rdMax: 16,
      retainAllProtos: true, strict: true, generation: 0, epoch: 1, onEvent: (e) => { throw new Error(`unexpected event ${e.kind}`); },
    });
    const cam = { x: 8.5, z: 8.5, yawDeg: 37.5 };
    const counts = createCoordinatorCounts();
    for (let i = 0; i < 400 && !(c.firstFill() && w.queue.length === 0 && c.counts(counts).MESH.done === counts.MESH.needed); i++) {
      c.update(cam);
      await flush();
      world.settle();
      await flush();
    }
    world.pump();
    expect(c.firstFill()).toBe(true);

    // The page's frame over a real material system (the lightmap), its L and the Settings screen.
    const materials = createMaterialSystem({ variant: 'batch', ao: true, smoothLight: true }, createFlatColorArray());
    const frame = { t: 0.75, brightness: 0.3, eyeSky: 0, rd: 4, fogBand: 64, nightVision: 0, seconds: 0, eyeFluid: 0, stepS: 0 };
    materials.setFrameUniforms(frame);
    const lightmap = materials.lightmap.texture;
    const before = (lightmap.image.data as Uint8Array).slice();
    const p = page();
    const runs0 = runs;
    const ops0 = w.ops;
    let builds = 0;
    for (let press = 0; press < 2; press++) {
      p.press();
      for (let f = 0; f < 30; f++) {
        c.update(cam);
        await flush();
        world.settle();
        const v = lightmap.version;
        frame.nightVision = easeNightVision(frame.nightVision, p.settings().nightVision, HZ);
        materials.setFrameUniforms(frame);
        builds += lightmap.version - v;
        if (press === 0 && f === 29) expect(frame.nightVision).toBe(1);
      }
    }
    // The lightmap eased up and back (18 rebuilds each way), and is as it was.
    expect(builds).toBe(36);
    expect(frame.nightVision).toBe(0);
    expect(lightmap.image.data as Uint8Array).toEqual(before);
    // No job ran (no worker message), nothing was staged or removed, and the stored light is unchanged.
    expect([runs - runs0, w.ops - ops0, w.queue.length]).toEqual([0, 0, 0]);
    expect(view.litHash()).toBe(lit0);
    expect(p.shown.map(([t]) => t)).toEqual(['Night vision on', 'Night vision off']);
  }, 120_000);
});

describe('the Water setting in the page (SP7a spec §7, D10, D28; ruling P44)', () => {
  let dom: ReturnType<typeof installDom>;
  beforeEach(() => { dom = installDom(); });
  afterEach(() => { vi.unstubAllGlobals(); });
  const SRC = (): string => readFileSync(new URL('../../src/ui/world/worldPage.ts', import.meta.url), 'utf8');

  /** A fake whose every method records its call in `log` (`name.method(args)`), but the properties `own` gives. */
  const recorder = (name: string, log: string[], own: Record<string, unknown> = {}): unknown =>
    new Proxy(own, {
      get: (t, k) => (k in t ? t[k as string] : (...args: unknown[]) => { log.push(`${name}.${String(k)}(${args.join(',')})`); }),
    });

  test('a Water change calls renderer.setWaterTier once with 0 (Fast) or 1 (Fancy) and no other renderer, section-renderer or coordinator method; any other change and the same tier call none', () => {
    expect([waterTierOf('fast'), waterTierOf('fancy')]).toEqual([0, 1]);
    const log: string[] = [];
    const sections = recorder('sections', log);
    const renderer = recorder('renderer', log, { sections }) as Pick<WorldRenderer, 'setWaterTier' | 'setRenderDistance' | 'camera'>;
    const coordinator = recorder('coordinator', log) as Pick<Coordinator, 'setRenderDistance'>;
    // The page's wiring: the screen's onSettings is the page's applySettings (settingsChange, the Water setting, the RD
    // control), every hook a recorder.
    let page: WorldSettings = { ...SETTINGS_DEFAULTS };
    const control = createRdControl({ coordinator, world: renderer, fog: createFogEase(12), panel: { setRd: () => {} }, save: () => {}, defaultRd: 12 });
    mountSettingsPanel(dom.body as unknown as HTMLElement, {
      settings: page,
      onSettings: (s) => {
        const c = settingsChange(page, s, null);
        applyWaterSetting(page, s, renderer);
        page = c.settings;
        if (c.applyRd) control.apply(s.rd);
      },
      rdMax: 16,
      defaultRd: 12,
      onClose: () => {},
    });
    const water = dom.el('setting-water');
    const set = (v: string): void => {
      water.value = v;
      water.dispatchEvent(new Event('change'));
    };
    set('fast');
    expect(log).toEqual(['renderer.setWaterTier(0)']);
    expect(page.water).toBe('fast');
    set('fancy');
    expect(log).toEqual(['renderer.setWaterTier(0)', 'renderer.setWaterTier(1)']);
    // The same tier again and another setting's change: nothing.
    set('fancy');
    const fov = dom.el('setting-fov');
    fov.value = '90';
    fov.dispatchEvent(new Event('input'));
    expect(log).toHaveLength(2);
    expect(page).toEqual({ ...SETTINGS_DEFAULTS, fov: 90 });
    // The page: applySettings applies the Water change before keeping the new settings, and the saved setting is
    // written once at load, right after the renderer is created (the materials start at Fancy).
    const src = SRC();
    expect(src).toMatch(/const applySettings = \(s: WorldSettings\): void => \{[\s\S]*?applyWaterSetting\(settings, s, world\);\n\s+settings = change\.settings;/);
    expect(src).toMatch(/\n\s+wr = world;\n(\s+\/\/[^\n]*\n)+\s+world\.setWaterTier\(waterTierOf\(settings\.water\)\);\n/);
    // The third write is the bench's water segment LW's (`benchWater`, SP7a spec §13.6), never the play page's.
    expect(src).toMatch(/export function benchWater\([\s\S]*?setWaterTier: \(tier\) => o\.renderer\.setWaterTier\(tier\),/);
    expect(src.match(/setWaterTier\(/g)).toHaveLength(3);
  });
});

describe('the Caves tab\'s Find on the page (SP6a spec §7.3, D12, D16; Task 44)', () => {
  const SRC = (): string => readFileSync(new URL('../../src/ui/world/worldPage.ts', import.meta.url), 'utf8');
  /** A pool whose `findCave` records its requests and lets the test settle each; `cancel()` rejects as the pool's. */
  function finder() {
    const reqs: FindCaveRequest[] = [];
    const ends: Array<{ resolve(r: FindCaveResult): void; reject(e: Error): void; cancelled: boolean }> = [];
    const pool = {
      findCave(req: FindCaveRequest) {
        reqs.push(req);
        const end = { resolve: (_r: FindCaveResult): void => undefined, reject: (_e: Error): void => undefined, cancelled: false };
        const promise = new Promise<FindCaveResult>((res, rej) => { end.resolve = res; end.reject = rej; });
        ends.push(end);
        return { promise, cancel: () => { end.cancelled = true; end.reject(new JobCancelled()); } };
      },
    };
    const camera = { x: 20400.5, y: 222.9, z: -4799.5 };
    const arrived: unknown[] = [];
    const f = createCaveFind({ pool, camera, arrive: (p) => { arrived.push(p); } });
    return { f, reqs, ends, camera, arrived };
  }
  const HIT = { x: 20398, y: 196, z: -4798, yaw: 270 };

  test('`cavePlace`: the eye at the hit voxel\'s centre, the cave\'s yaw, pitch 0', () => {
    expect(cavePlace(HIT)).toEqual({ id: '', name: '', colour: 0, x: 20398.5, y: 196.5, z: -4797.5, yaw: 270, pitch: 0 });
  });

  test('a search asks from the camera\'s voxel; a hit moves the camera there (arrive) and resolves with the outcome; a miss moves nothing', async () => {
    const t = finder();
    const p = t.f.find(1);
    expect(t.reqs).toEqual([{ kind: 1, x: 20400, y: 222, z: -4800 }]);
    t.ends[0]!.resolve({ hit: HIT, reason: 'found' });
    await expect(p).resolves.toEqual({ hit: HIT, reason: 'found' });
    expect(t.arrived).toEqual([cavePlace(HIT)]);
    const q = t.f.find(7);
    t.ends[1]!.resolve({ hit: null, reason: 'radius' });
    await expect(q).resolves.toEqual({ hit: null, reason: 'radius' });
    expect(t.arrived).toHaveLength(1);
  });

  test('`cancelFind` rejects the search and moves nothing, also when the pool had answered before the outcome was handled', async () => {
    const t = finder();
    const p = t.f.find(2);
    t.f.cancelFind();
    expect(t.ends[0]!.cancelled).toBe(true);
    await expect(p).rejects.toBeInstanceOf(JobCancelled);
    const q = t.f.find(3);
    t.ends[1]!.resolve({ hit: HIT, reason: 'found' });
    t.f.cancelFind();
    await expect(q).rejects.toBeInstanceOf(JobCancelled);
    expect(t.arrived).toEqual([]);
    // Nothing in flight: a cancel does nothing.
    t.f.cancelFind();
  });

  test('a search the pool cancelled on its own (a configure) resolves `stopped`; another failure rejects', async () => {
    const t = finder();
    const p = t.f.find(6);
    t.ends[0]!.reject(new JobCancelled());
    await expect(p).resolves.toEqual({ hit: null, reason: 'stopped' });
    const q = t.f.find(6);
    t.ends[1]!.reject(new Error('BAD_ARGS: kind'));
    await expect(q).rejects.toThrow('BAD_ARGS');
    expect(t.arrived).toEqual([]);
  });

  test('a new search cancels the one in flight', async () => {
    const t = finder();
    const p = t.f.find(4);
    const q = t.f.find(5);
    expect(t.ends[0]!.cancelled).toBe(true);
    await expect(p).rejects.toBeInstanceOf(JobCancelled);
    t.ends[1]!.resolve({ hit: HIT, reason: 'found' });
    await expect(q).resolves.toMatchObject({ reason: 'found' });
    expect(t.arrived).toEqual([cavePlace(HIT)]);
  });

  test('a biome search (SP6b spec §9.3, D11; Task 48) asks kind 0 with its biome and no radius (the pool\'s 1024) from the camera\'s voxel; a hit moves the camera into the cave (arrive, in flight)', async () => {
    const t = finder();
    const p = t.f.find(0, 3);
    expect(t.reqs).toEqual([{ kind: 0, biome: 3, x: 20400, y: 222, z: -4800 }]);
    expect('radius' in t.reqs[0]!).toBe(false);
    t.ends[0]!.resolve({ hit: HIT, reason: 'found' });
    await expect(p).resolves.toEqual({ hit: HIT, reason: 'found' });
    expect(t.arrived).toEqual([cavePlace(HIT)]);
    // A kind search carries no biome; a new biome search cancels the one in flight.
    const k = t.f.find(2);
    expect('biome' in t.reqs[1]!).toBe(false);
    const q = t.f.find(0, 1);
    expect(t.ends[1]!.cancelled).toBe(true);
    await expect(k).rejects.toBeInstanceOf(JobCancelled);
    t.ends[2]!.resolve({ hit: null, reason: 'radius' });
    await expect(q).resolves.toEqual({ hit: null, reason: 'radius' });
    expect(t.arrived).toHaveLength(1);
  });

  test('the page wires Find, its cancel and "Save as place" (saved worlds only), and arrives in flight', () => {
    const src = SRC();
    expect(src).toContain('          find: (kind, biome) => caveFind.find(kind, biome),');
    expect(src).toContain('          cancelFind: () => caveFind.cancelFind(),');
    expect(src).toContain('          savePlace: places === null ? null : (hit) => savePlaceKey({');
    expect(src).toContain('            palette, help, settings: settingsPanel, dialog: placeDialog, places, camera: cavePlace(hit),');
    expect(src).toContain([
      '      arrive: (p) => {',
      "        if (fly.mode === 'walk') switchMode({ fly, walk, world, repeat: holdRepeat });",
      '        toPlace(p);',
      '      },',
    ].join('\n'));
    expect(src).toContain('    teardown.push(() => caveFind.cancelFind());');
  });
});

describe('the page and the sim disc: holds, `view`, `ticked` and `simResume` (SP7c spec §5.1, §5.2, §5.4, §5.5, §9, D23, D24, D26, D28)', () => {
  const SRC = (): string => readFileSync(new URL('../../src/ui/world/worldPage.ts', import.meta.url), 'utf8');
  /** (dx, dz) of each colKey relative to (cx, cz). */
  const offsets = (keys: Float64Array, cx = 0, cz = 0): Array<[number, number]> => Array.from(keys, (k) => [colKeyCx(k) - cx, colKeyCz(k) - cz]);

  /** A coordinator counting holds per column, and a sim whose `view`s the test resolves by hand; one log for both. */
  function discRig() {
    const log: string[] = [];
    const holds = new Map<number, number>();
    const coordinator = {
      simHold(cx: number, cz: number) {
        const k = colKey(cx, cz);
        holds.set(k, (holds.get(k) ?? 0) + 1);
        log.push('hold');
      },
      simUnhold(cx: number, cz: number) {
        const k = colKey(cx, cz);
        const n = holds.get(k) ?? 0;
        if (n <= 1) holds.delete(k);
        else holds.set(k, n - 1);
        log.push('unhold');
      },
    };
    const views: Array<{ readonly at: string; resolve(): void }> = [];
    const sim = {
      view(cx: number, cz: number, simDistance: number) {
        log.push(`view ${cx},${cz},${simDistance}`);
        return new Promise<void>((resolve) => { views.push({ at: `${cx},${cz},${simDistance}`, resolve }); });
      },
    };
    const disc = createSimDisc({ sim, coordinator });
    /** The held colKeys, ascending. */
    const held = (): number[] => [...holds.keys()].sort((a, b) => a - b);
    /** The log's entries since the last call, holds and unholds counted in runs. */
    let read = 0;
    const since = (): string[] => {
      const out: string[] = [];
      for (const e of log.slice(read)) {
        const last = out[out.length - 1];
        const m = last === undefined ? null : /^(hold|unhold) x(\d+)$/.exec(last);
        if (m !== null && m[1] === e) out[out.length - 1] = `${e} x${Number(m[2]) + 1}`;
        else out.push(e === 'hold' || e === 'unhold' ? `${e} x1` : e);
      }
      read = log.length;
      return out;
    };
    /** Resolves view `i` and lets its continuation run. */
    const resolve = async (i: number): Promise<void> => {
      views[i]!.resolve();
      await new Promise<void>((r) => setTimeout(r, 0));
    };
    return { disc, holds, views, held, since, resolve };
  }
  /** How many of `a`'s columns `b` lacks. */
  const minus = (a: Float64Array, b: Float64Array): number => a.filter((k) => !b.includes(k)).length;

  test('`simHoldSet(0, 0, 2)` holds the 21-column disc dilated by one column: 45 colKeys, ascending, every one within Chebyshev 1 of a column with dx² + dz² ≤ 6, and not (±3, ±3)', () => {
    const keys = simHoldSet(0, 0, 2);
    expect(keys).toBeInstanceOf(Float64Array);
    expect(keys.length).toBe(45);
    for (let i = 1; i < keys.length; i++) expect(keys[i]!).toBeGreaterThan(keys[i - 1]!);
    const disc: Array<[number, number]> = [];
    for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) if (dx * dx + dz * dz <= 6) disc.push([dx, dz]);
    expect(disc).toHaveLength(21);
    const near = (dx: number, dz: number): boolean => disc.some(([x, z]) => Math.abs(x - dx) <= 1 && Math.abs(z - dz) <= 1);
    const got = offsets(keys);
    for (const [dx, dz] of got) expect(near(dx, dz), `${dx},${dz}`).toBe(true);
    for (const c of [[3, 3], [3, -3], [-3, 3], [-3, -3]]) expect(got).not.toContainEqual(c);
    // And every column within Chebyshev 1 of the disc is in it.
    let want = 0;
    for (let dz = -5; dz <= 5; dz++) for (let dx = -5; dx <= 5; dx++) if (near(dx, dz)) want++;
    expect(want).toBe(45);
    // The same shape around another column, through the shared predicate.
    expect(offsets(simHoldSet(-7, 12, 2), -7, 12)).toEqual(got);
    expect(simHoldSet(0, 0, 4).length).toBe(Array.from({ length: 121 }, (_, i) => [(i % 11) - 5, Math.floor(i / 11) - 5])
      .filter(([dx, dz]) => inSimDisc(Math.max(0, Math.abs(dx!) - 1), Math.max(0, Math.abs(dz!) - 1), 4)).length);
  });

  test('`createSimDisc`: the first `update(0, 0, 2)` takes 45 holds and then posts `view(0, 0, 2)`; moving to (1, 0) holds the new set first, posts `view(1, 0, 2)`, and unholds the leftovers only after that view resolves (before it, `held` is the union)', async () => {
    const r = discRig();
    expect(r.disc.held).toBe(0);
    r.disc.update(0, 0, 2);
    expect(r.since()).toEqual(['hold x45', 'view 0,0,2']);
    expect(r.held()).toEqual([...simHoldSet(0, 0, 2)]);
    expect(r.disc.held).toBe(45);
    await r.resolve(0);
    // Nothing to release: the first set is the newest.
    expect(r.since()).toEqual([]);
    r.disc.update(1, 0, 2);
    // The new edge (x = 4, |z| ≤ 2, and (3, ±3)) is held before the view.
    const s0 = simHoldSet(0, 0, 2);
    const s1 = simHoldSet(1, 0, 2);
    expect(minus(s1, s0)).toBe(7);
    expect(r.since()).toEqual(['hold x7', 'view 1,0,2']);
    const union = [...new Set([...s0, ...s1])].sort((a, b) => a - b);
    expect(r.held()).toEqual(union);
    expect(r.disc.held).toBe(52);
    await r.resolve(1);
    expect(r.since()).toEqual([`unhold x${minus(s0, s1)}`]);
    expect(r.held()).toEqual([...simHoldSet(1, 0, 2)]);
    expect(r.disc.held).toBe(45);
    // Every count is 1: a column is held once whatever the moves.
    expect([...r.holds.values()].every((n) => n === 1)).toBe(true);
  });

  test('two moves before the first `viewed`: the first view\'s resolution releases nothing, the second\'s releases down to its own set', async () => {
    const r = discRig();
    r.disc.update(0, 0, 2);
    await r.resolve(0);
    r.since();
    const [s0, s1, s2] = [simHoldSet(0, 0, 2), simHoldSet(1, 0, 2), simHoldSet(2, 0, 2)];
    const union = new Set([...s0, ...s1, ...s2]);
    r.disc.update(1, 0, 2);
    r.disc.update(2, 0, 2);
    expect(r.since()).toEqual(['hold x7', 'view 1,0,2', 'hold x7', 'view 2,0,2']);
    expect(r.disc.held).toBe(union.size);
    await r.resolve(1);
    expect(r.since()).toEqual([]);
    expect(r.disc.held).toBe(union.size);
    await r.resolve(2);
    expect(r.since()).toEqual([`unhold x${union.size - 45}`]);
    expect(r.held()).toEqual([...s2]);
    expect(r.disc.held).toBe(45);
    // A move back: its view's resolution releases what the newest set no longer needs.
    r.disc.update(1, 0, 2);
    expect(r.since()).toEqual([`hold x${minus(s1, s2)}`, 'view 1,0,2']);
    await r.resolve(3);
    expect(r.since()).toEqual([`unhold x${minus(s2, s1)}`]);
    expect(r.held()).toEqual([...s1]);
  });

  test('`update` with an unchanged column and distance posts nothing', async () => {
    const r = discRig();
    r.disc.update(3, -4, 2);
    await r.resolve(0);
    r.since();
    for (let i = 0; i < 5; i++) r.disc.update(3, -4, 2);
    expect(r.since()).toEqual([]);
    expect(r.views).toHaveLength(1);
    // A changed distance alone is a change: the larger disc's new columns held, then its view.
    r.disc.update(3, -4, 3);
    const grown = simHoldSet(3, -4, 3).length - 45;
    expect(r.since()).toEqual([`hold x${grown}`, 'view 3,-4,3']);
  });

  test('`suspend()` (a terrain Apply, SP7c spec §5.2, §8.3) posts a view of the current disc and releases every hold only at its `viewed`; updates meanwhile hold and post nothing; `restore()` holds the newest camera\'s set and posts its view', async () => {
    const r = discRig();
    r.disc.update(0, 0, 2);
    await r.resolve(0);
    r.disc.update(1, 0, 2);
    r.since();
    expect(r.disc.held).toBe(52);
    r.disc.suspend();
    // The lift's view (after the gate's `simPause`): until it resolves the sim may still be in a tick, so the holds stay.
    expect(r.since()).toEqual(['view 1,0,2']);
    expect(r.disc.held).toBe(52);
    // The older move's view resolving now releases nothing: the lift releases all at its own.
    await r.resolve(1);
    expect(r.since()).toEqual([]);
    r.disc.update(2, 0, 2);
    expect(r.since()).toEqual([]);
    await r.resolve(2);
    expect(r.since()).toEqual(['unhold x52']);
    expect([r.holds.size, r.disc.held]).toEqual([0, 0]);
    // A second suspend while suspended posts nothing; updates still hold nothing.
    r.disc.suspend();
    r.disc.update(3, 0, 2);
    expect(r.since()).toEqual([]);
    r.disc.restore();
    expect(r.since()).toEqual(['hold x45', 'view 3,0,2']);
    expect(r.held()).toEqual([...simHoldSet(3, 0, 2)]);
    await r.resolve(3);
    expect(r.since()).toEqual([]);
    // Restored: updates hold and view again.
    r.disc.update(4, 0, 2);
    expect(r.since()).toEqual(['hold x7', 'view 4,0,2']);
  });

  test('a `restore()` before the lift\'s `viewed` cancels the lift: its resolution releases nothing, and the restore\'s view releases down to the newest set', async () => {
    const r = discRig();
    r.disc.update(0, 0, 2);
    await r.resolve(0);
    r.since();
    r.disc.suspend();
    r.disc.update(1, 0, 2);
    r.disc.restore();
    expect(r.since()).toEqual(['view 0,0,2', 'hold x7', 'view 1,0,2']);
    await r.resolve(1);
    expect(r.since()).toEqual([]);
    expect(r.disc.held).toBe(52);
    await r.resolve(2);
    expect(r.since()).toEqual([`unhold x${minus(simHoldSet(0, 0, 2), simHoldSet(1, 0, 2))}`]);
    expect(r.held()).toEqual([...simHoldSet(1, 0, 2)]);
    // Before any `update`: nothing held, nothing posted either way.
    const fresh = discRig();
    fresh.disc.suspend();
    fresh.disc.restore();
    expect([fresh.since(), fresh.disc.held]).toEqual([[], 0]);
    // After `release()`: neither posts.
    r.disc.release();
    r.since();
    r.disc.suspend();
    r.disc.restore();
    expect(r.since()).toEqual([]);
  });

  test('`release()` unholds every held column, and a later `viewed` changes nothing', async () => {
    const r = discRig();
    r.disc.update(0, 0, 2);
    await r.resolve(0);
    r.disc.update(1, 0, 2);
    r.since();
    expect(r.disc.held).toBe(52);
    r.disc.release();
    expect(r.since()).toEqual(['unhold x52']);
    expect(r.holds.size).toBe(0);
    expect(r.disc.held).toBe(0);
    await r.resolve(1);
    expect(r.since()).toEqual([]);
    // Released for good (the sim failed): a later frame's update takes no hold and posts no view.
    r.disc.update(5, 5, 2);
    expect(r.since()).toEqual([]);
    expect(r.holds.size).toBe(0);
  });

  test('a `ticked` with dirty [k1, k2] calls `reveal.markEdited` before `coordinator.markSimEdited`, with the same keys', async () => {
    const log: string[] = [];
    const seen: Float64Array[] = [];
    const reveal = { markEdited(keys: ArrayLike<number>) { log.push('reveal'); seen.push(keys as Float64Array); } };
    const coordinator = { markSimEdited(keys: ArrayLike<number>) { log.push('coordinator'); seen.push(keys as Float64Array); } };
    // The page's sim client: its `onTicked` routes the message through `routeSimDirty` (the page's `simTicked`).
    let onmessage: ((e: { data: unknown }) => void) | null = null;
    const client = createSimClient(() => ({
      postMessage() {},
      get onmessage() { return onmessage; },
      set onmessage(f) { onmessage = f; },
      onerror: null,
      terminate() {},
    }), { onFailure() { throw new Error('no failure expected'); }, onTicked: (m) => routeSimDirty({ reveal, coordinator }, m.dirty) });
    const k1 = colKey(2, -3);
    const k2 = colKey(4, 9);
    const m: TickedMsg = {
      type: 'ticked', dirty: new Float64Array([k1, k2]), entryAdded: new Float64Array([k1]), entryRemoved: new Float64Array(0),
      ticks: 2, tickP95Ms: 0.5, updates: 40, deferred: 0, parked: 0, tps: 20, pending: 0, busyMs: new Float64Array(0), busyHeld: new Uint8Array(0), busyAgoMs: new Float64Array(0),
    };
    onmessage!({ data: m });
    expect(log).toEqual(['reveal', 'coordinator']);
    expect(seen.map((k) => [...k])).toEqual([[k1, k2], [k1, k2]]);
    // The entry set is the client's own (Task 25): no page code.
    expect(client.hasEntries(2, -3)).toBe(true);
    client.dispose();
    // The page's `simTicked`, reassigned once the reveal and the coordinator exist, routes and counts the figures,
    // whose count of posts with dirty columns is the autosave's change (Task 45's review m-1: one count, not two).
    const src = SRC();
    expect(src).toContain('createBrowserSim({ onFailure: () => simFailure(), onTicked: (m) => simTicked(m) })');
    expect(src).toContain([
      '    simTicked = (m) => {',
      '      routeSimDirty({ reveal, coordinator }, m.dirty);',
      '      simFigures.set(m);',
    ].join('\n'));
    // Both routes' autosaves read the count.
    expect(src.match(/simChanged: \(\) => simFigures\.changed,/g)).toHaveLength(2);
    expect(src).not.toContain('simChanges');
  });

  test('a bench route logs every `ticked`\'s busy ticks (`createSimBusyLog`), each stamped on the page\'s clock by its age at the post, which L15\'s `simBusy` reads beside the page\'s clock; other routes keep no log (SP7c spec §12.3, Task 44c; rulings R62)', () => {
    const src = SRC();
    expect(src).toContain('    const benchSimBusy = opts.bench !== undefined ? createSimBusyLog() : null;\n');
    expect(src).toContain([
      '    simTicked = (m) => {',
      '      routeSimDirty({ reveal, coordinator }, m.dirty);',
      '      simFigures.set(m);',
      '      benchSimBusy?.push(m.busyMs, m.busyHeld, m.busyAgoMs, performance.now());',
      '    };',
    ].join('\n'));
    expect(src).toContain('            simBusy: () => benchSimBusy!.view(),\n');
    expect(src).toContain('            now: () => performance.now(),\n          },\n');
  });

  test('`createSimFigures().set` keeps the newest figures and counts posts, `latest` null before the first', () => {
    const f = createSimFigures();
    expect(f.latest).toBeNull();
    const msg = (tps: number, p95: number, updates: number, deferred: number): TickedMsg => ({
      type: 'ticked', dirty: new Float64Array(0), entryAdded: new Float64Array(0), entryRemoved: new Float64Array(0),
      ticks: 2, tickP95Ms: p95, updates, deferred, parked: 0, tps, pending: 0, busyMs: new Float64Array(0), busyHeld: new Uint8Array(0), busyAgoMs: new Float64Array(0),
    });
    f.set(msg(20, 1.25, 300, 0));
    const first = f.latest;
    expect(first).toEqual({ tps: 20, tickP95Ms: 1.25, updates: 300, deferred: 0, posts: 1 });
    f.set(msg(17.5, 3.75, 8192, 1200));
    expect(f.latest).toEqual({ tps: 17.5, tickP95Ms: 3.75, updates: 8192, deferred: 1200, posts: 2 });
    // In place: the same object, no allocation after the first.
    expect(f.latest).toBe(first);
  });

  test('`createSimFigures().last` is the newest `ticked` itself, null before the first, which a bench unit page\'s quiet-sim barrier reads; an L0-L6 unit page\'s L5 refill counts on the timed script\'s clock (SP7d spec §6.2)', () => {
    const f = createSimFigures();
    expect(f.last).toBeNull();
    const msg = (updates: number): TickedMsg => ({
      type: 'ticked', dirty: new Float64Array(0), entryAdded: new Float64Array(0), entryRemoved: new Float64Array(0),
      ticks: 1, tickP95Ms: 0.5, updates, deferred: 0, parked: 0, tps: 20, pending: 0, busyMs: new Float64Array(0), busyHeld: new Uint8Array(0), busyAgoMs: new Float64Array(0),
    });
    const a = msg(4);
    f.set(a);
    expect(f.last).toBe(a);
    const b = msg(0);
    f.set(b);
    expect(f.last).toBe(b);
    const src = SRC();
    expect(src).toContain('            const tS = timing[T_SCRIPT]! - bench.timedFromS;\n');
  });

  test('`createSimFigures().recent(span)` is the newest `ticked` while it is younger than `span` ms, else null: the sim posts only with changes or at its queue\'s end, so a bench unit page\'s quiet-sim barrier reads quiet once no post came for `BENCH_QUIET_SPAN_MS` (SP7d spec §6.2, review I-1)', () => {
    let t = 1000;
    const f = createSimFigures(() => t);
    expect(f.recent(2000)).toBeNull();
    const msg = (updates: number): TickedMsg => ({
      type: 'ticked', dirty: Float64Array.of(1), entryAdded: new Float64Array(0), entryRemoved: new Float64Array(0),
      ticks: 5, tickP95Ms: 0.5, updates, deferred: 0, parked: 0, tps: 20, pending: 0, busyMs: Float64Array.of(0.4), busyHeld: new Uint8Array(1), busyAgoMs: Float64Array.of(10),
    });
    const a = msg(4);
    f.set(a);
    t = 2999;
    expect(f.recent(2000)).toBe(a);
    // A busy post never reads quiet, so without the span the barrier could not pass after any post.
    expect(simQuiet(f.recent(2000), 0)).toBe(false);
    t = 3000;
    expect(f.recent(2000)).toBeNull();
    expect(simQuiet(f.recent(2000), 0)).toBe(true);
    // `last` keeps the post itself.
    expect(f.last).toBe(a);
    // A new post restarts the span.
    const b = msg(7);
    f.set(b);
    t = 4999;
    expect(f.recent(2000)).toBe(b);
    t = 5000;
    expect(f.recent(2000)).toBeNull();
    expect(SRC()).toContain('          lastTicked: () => simFigures.recent(BENCH_QUIET_SPAN_MS),\n');
  });

  test('`createSimFigures().changed` (the hook\'s `simTicked`, SP7c spec §13.1) counts a `ticked` with changes (dirty columns), not one without', () => {
    const f = createSimFigures();
    expect(f.changed).toBe(0);
    const msg = (dirty: number[]): TickedMsg => ({
      type: 'ticked', dirty: new Float64Array(dirty), entryAdded: new Float64Array(0), entryRemoved: new Float64Array(0),
      ticks: 1, tickP95Ms: 0.5, updates: 3, deferred: 0, parked: 0, tps: 20, pending: 0, busyMs: new Float64Array(0), busyHeld: new Uint8Array(0), busyAgoMs: new Float64Array(0),
    });
    f.set(msg([]));
    expect([f.changed, f.latest?.posts]).toEqual([0, 1]);
    f.set(msg([colKey(2, -3)]));
    expect([f.changed, f.latest?.posts]).toEqual([1, 2]);
    f.set(msg([colKey(2, -3), colKey(3, -3)]));
    f.set(msg([]));
    expect([f.changed, f.latest?.posts]).toEqual([2, 4]);
    // The page's hook reads this count, as both routes' autosaves do.
    expect(SRC()).toContain('      simTicked: () => simFigures.changed,\n');
  });

  test('`createSimFigures().pending` is the sim\'s queue as the newest message said it, a `ticked` or an `edited` reply (`editsCounted`), 0 before the first: the bench\'s `simPending` (SP7e spec §14)', async () => {
    const f = createSimFigures();
    expect(f.pending).toBe(0);
    const msg = (pending: number): TickedMsg => ({
      type: 'ticked', dirty: new Float64Array(0), entryAdded: new Float64Array(0), entryRemoved: new Float64Array(0),
      ticks: 1, tickP95Ms: 0.5, updates: 0, deferred: 0, parked: 0, tps: 20, pending, busyMs: new Float64Array(0), busyHeld: new Uint8Array(0), busyAgoMs: new Float64Array(0),
    });
    f.set(msg(12));
    expect(f.pending).toBe(12);
    f.edited(43_008);
    expect(f.pending).toBe(43_008);
    f.set(msg(0));
    expect([f.pending, f.changed]).toEqual([0, 0]);
    // An edit reply is counted before the caller sees it.
    let failed = false;
    const sim = {
      edits: (e: readonly Edit[]) => Promise.resolve({ pending: 7 * e.length } as EditedMsg),
      get failed() { return failed; },
    };
    const counted = editsCounted(sim, f);
    const seen = await counted.edits([{ x: 0, y: 70, z: 0, op: 'set', value: 0, expect: 0 }]).then((r) => [r.pending, f.pending]);
    expect(seen).toEqual([7, 7]);
    expect(counted.failed).toBe(false);
    failed = true;
    expect(counted.failed).toBe(true);
    const src = SRC();
    expect(src).toContain('          sim: editsCounted(simLog.sim, simFigures),\n');
    expect(src).toContain('      sim: editsCounted(simClient!, simFigures),\n');
    expect(src).toContain('          simPending: () => simFigures.pending,\n');
  });

  test('`createSimFigures().ticks` (the hook\'s `simTicks`, the review shots\' clock, SP7c spec §13.1) sums the `ticks` of every `ticked`, with changes or not', () => {
    const f = createSimFigures();
    expect(f.ticks).toBe(0);
    const msg = (ticks: number, dirty: number[]): TickedMsg => ({
      type: 'ticked', dirty: new Float64Array(dirty), entryAdded: new Float64Array(0), entryRemoved: new Float64Array(0),
      ticks, tickP95Ms: 0.5, updates: 3, deferred: 0, parked: 0, tps: 20, pending: 0, busyMs: new Float64Array(0), busyHeld: new Uint8Array(0), busyAgoMs: new Float64Array(0),
    });
    f.set(msg(4, [colKey(2, -3)]));
    f.set(msg(7, []));
    f.set(msg(1, [colKey(3, -3)]));
    expect([f.ticks, f.changed, f.latest?.posts]).toEqual([12, 2, 3]);
    expect(SRC()).toContain('      simTicks: () => simFigures.ticks,\n');
  });

  test('`startSim` attaches at once and posts the first `simResume`, with the session\'s `seedText` and `params`, only at `revealed()`, once; the page reveals right after `setStrict(false)` (rulings R63)', async () => {
    const log: string[] = [];
    const resumes: Array<[string, unknown]> = [];
    let attached!: () => void;
    const sim = {
      attach: vi.fn(() => {
        log.push('attach');
        return new Promise<void>((r) => { attached = r; });
      }),
      simResume: vi.fn((seedText: string, params: unknown) => {
        log.push('simResume');
        resumes.push([seedText, params]);
      }),
      load: () => { log.push('load'); },
    };
    const params = { terrain: { amplitude: 3 } };
    const handles = {} as Parameters<typeof startSim>[1];
    const s = startSim(sim, handles, { seedText: 'lake-rim', params });
    sim.load();
    // No `simResume` before the reveal: the sim runs no tick (its loop arms no timer before the first).
    expect(log).toEqual(['attach', 'load']);
    expect(sim.attach.mock.calls).toEqual([[handles]]);
    // `attaching` is the attach's promise.
    let done = false;
    void s.attaching.then(() => { done = true; });
    await Promise.resolve();
    expect(done).toBe(false);
    attached();
    await s.attaching;
    expect(done).toBe(true);
    expect(log).toEqual(['attach', 'load']);
    s.revealed();
    s.revealed();
    expect(log).toEqual(['attach', 'load', 'simResume']);
    expect(resumes).toEqual([['lake-rim', params]]);
    // The page starts the sim this way on both routes with a sim, before `savedLoad` posts `load`, and lets it tick at
    // the first entry's reveal, right after the coordinator leaves strict mode (Spec correction 3; SP4b D12); the only
    // other `simResume` is the Apply gate's.
    const src = SRC();
    const start = src.indexOf('const simStart = simClient === null ? null : startSim(simClient, store.handles(), session.state);');
    expect(start).toBeGreaterThan(0);
    expect(start).toBeLessThan(src.indexOf('    const savedLoad = simClient === null ? null'));
    expect(src).toContain('    coordinator.setStrict(false);\n    simStart?.revealed();\n');
    expect(src.split('simStart?.revealed()').length).toBe(2);
    // Every `simResume` the page posts is one of these two (rulings R64: the call sites by what posts them, not a raw
    // count): `startSim`'s `revealed()` (the first, once; above) and the Apply gate's resume (its own cases below). Cut
    // out those two functions, the page's source posts none.
    const body = (head: string): string => {
      const at = src.indexOf(head);
      expect(at, head).toBeGreaterThan(0);
      return src.slice(at, src.indexOf('\n}\n', at) + 3);
    };
    const starter = body('export function startSim(');
    const gate = body('export function createSimApplyGate(');
    expect(starter).toContain('sim.simResume(state.seedText, state.params);');
    expect(gate).toContain('o.sim.simResume(p.seedText, p.params);');
    expect(src.replace(starter, '').replace(gate, '')).not.toMatch(/\.simResume\s*\(/);
    expect(src).not.toContain('simClient?.attach(');
  });

  test('a reopened world whose saved water has pending ticks: no `ticked` and no sim MESH before the reveal, which comes with no dropped result; the water moves after it (rulings R63; SP4b D12)', async () => {
    const kv = createMemoryKV();
    const id = 'r63';
    const session = openMapSession({ ...DEFAULT_MAP_STATE, seed: '42', profile: 'default' }, () => [1, 2]);
    const world = newWorldRecord(id, 'R63', session.state, 1_700_000_000_000);
    const state = { ...newState(id, STATE_BOUNDS), player: { x: 8.5, y: 120.25, z: 7.5, yaw: 0, pitch: -12.5, mode: 'fly' as const, speed: 12 } };
    expect((await createSaves(kv).create(world, state)).status).toBe('complete');
    // Saved mid-fall, as a bucket's water left there and flushed: column (0, 0) holds finite water at (8, 300, 7), high
    // above any ground, with its pending tick (the save's own genKey, so the load keeps it, §8.1).
    const y = 300;
    const idx = ((y + 64) << 8) | (7 << 4) | 8;
    expect((await kv.write([{
      op: 'put', store: 'diffs', key: [id, colKey(0, 0)], value: encodeColumnDiff({
        sy: Uint8Array.of(idx >> 12), idx: Uint16Array.of(idx & 0xFFF), value: Uint32Array.of((AIR << 8) | WATER_SOURCE | FLUID_FINITE),
      }, parseHex64(world.genKey), [{ packedPos: idx, dueOffset: 1 }]),
    }])).status).toBe('complete');
    // The open: strict until its first fill (any dropped result there is fatal and throws), and the sim may tick only
    // from the reveal, so nothing ticks and no sim MESH is issued before it.
    const q = await openPersistWorld({ kv, worldId: id, rd: 4, simResume: true });
    try {
      expect([q.centre.cx, q.centre.cz, q.opened.loaded.entries, q.opened.loaded.skippedColumns]).toEqual([0, 0, 1, 0]);
      expect([q.opened.tickedAtReveal, q.opened.simIssuedAtReveal]).toEqual([0, 0]);
      // After it the saved tick runs: the water leaves its voxel, falling.
      const fluidAt = (yy: number): number => {
        q.store.enterRead();
        try {
          return q.store.fluidAt(8, yy, 7);
        } finally {
          q.store.exitRead();
        }
      };
      expect(fluidAt(y)).toBe(WATER_SOURCE | FLUID_FINITE);
      await q.until(() => fluidAt(y) === NO_FLUID, 'the water falling after the reveal');
      expect(q.ticked()).toBeGreaterThan(0);
    } finally {
      q.dispose();
    }
  });

  /** A gate over a sim logging its posts, and the session's state the test changes; `posts()` the log since the last call. */
  function gateRig() {
    const log: string[] = [];
    let state: { seedText: string; params: unknown } = { seedText: 'lake-rim', params: { terrain: { amplitude: 3 } } };
    const resumed: Array<[string, unknown]> = [];
    const sim = {
      simPause: vi.fn(() => { log.push('simPause'); }),
      simResume: vi.fn((seedText: string, params: unknown) => {
        log.push(`simResume ${seedText}`);
        resumed.push([seedText, params]);
      }),
    };
    const reads = { n: 0 };
    const gate = createSimApplyGate({ sim, params: () => { reads.n++; return state; } });
    let read = 0;
    const posts = (): string[] => {
      const out = log.slice(read);
      read = log.length;
      return out;
    };
    return { gate, sim, resumed, reads, posts, set: (s: { seedText: string; params: unknown }) => { state = s; } };
  }

  test('`createSimApplyGate`: `applying()` posts `simPause` once; frames with `regenerating` true post nothing; the first false frame posts `simResume` with the session\'s `seedText` and `params` (read then), once', () => {
    const r = gateRig();
    r.gate.applying();
    expect(r.posts()).toEqual(['simPause']);
    // The apply's own frame and the refill's: nothing, and the params not read yet.
    for (let i = 0; i < 5; i++) r.gate.frame(true);
    expect([r.posts(), r.reads.n]).toEqual([[], 0]);
    // The session changes meanwhile: the resume reads it when it posts.
    const applied = { seedText: 'lake-rim-2', params: { terrain: { amplitude: 4 } } };
    r.set(applied);
    r.gate.frame(false);
    expect(r.posts()).toEqual(['simResume lake-rim-2']);
    expect(r.resumed).toEqual([['lake-rim-2', applied.params]]);
    expect(r.resumed[0]![1]).toBe(applied.params);
    expect(r.reads.n).toBe(1);
    // Once: later frames, false or true, post nothing.
    for (const regenerating of [false, true, false]) r.gate.frame(regenerating);
    expect([r.posts(), r.sim.simPause.mock.calls.length, r.sim.simResume.mock.calls.length]).toEqual([[], 1, 1]);
    // An apply whose own frame reads the refill done already resumes at the next frame.
    r.gate.applying();
    r.gate.frame(false);
    expect(r.posts()).toEqual(['simPause']);
    r.gate.frame(false);
    expect(r.posts()).toEqual(['simResume lake-rim-2']);
  });

  test('`createSimApplyGate`: two applies before the refill: one pause, one resume', () => {
    const r = gateRig();
    r.gate.applying();
    r.gate.frame(true);
    r.gate.frame(true);
    r.gate.applying();
    r.gate.frame(true);
    r.gate.frame(false);
    r.gate.frame(false);
    expect(r.posts()).toEqual(['simPause', 'simResume lake-rim']);
    // A second apply whose own frame reads false: the refill it starts is waited for too (its frame first).
    r.gate.applying();
    r.gate.frame(true);
    r.gate.applying();
    r.gate.frame(false);
    expect(r.posts()).toEqual(['simPause']);
    r.gate.frame(false);
    expect(r.posts()).toEqual(['simResume lake-rim']);
  });

  test('`createSimApplyGate` with the disc (SP7c spec §5.2, §8.3): `applying()` suspends the disc right after `simPause`, once per pause; the resume restores it right before `simResume`', () => {
    const log: string[] = [];
    const sim = { simPause: () => { log.push('simPause'); }, simResume: (seedText: string) => { log.push(`simResume ${seedText}`); } };
    const disc = { suspend: () => { log.push('suspend'); }, restore: () => { log.push('restore'); } };
    const gate = createSimApplyGate({ sim, disc, params: () => ({ seedText: 'lake-rim', params: {} }) });
    gate.applying();
    gate.frame(true);
    gate.applying();
    gate.frame(true);
    expect(log).toEqual(['simPause', 'suspend']);
    gate.frame(false);
    expect(log).toEqual(['simPause', 'suspend', 'restore', 'simResume lake-rim']);
    for (const regenerating of [false, true, false]) gate.frame(regenerating);
    expect(log).toHaveLength(4);
  });

  test('`createSimApplyGate`: no apply: frames post nothing', () => {
    const r = gateRig();
    for (const regenerating of [false, true, true, false, false]) r.gate.frame(regenerating);
    expect([r.posts(), r.reads.n]).toEqual([[], 0]);
  });

  test('both routes gate the sim on their apply control: the apply hook pauses before `coordinator.apply`, each frame step\'s counts resume (SP7c spec §8.3, D40)', () => {
    const src = SRC();
    // One gate, over the sim client, resuming with the draft the last Apply applied.
    expect(src).toContain('const simGate = simClient === null ? null : createSimApplyGate({ sim: simClient, disc: simDisc, params: () => simApplied });');
    const applying = src.slice(src.indexOf('const simApplying = (): void => {'), src.indexOf('};', src.indexOf('const simApplying = (): void => {')));
    expect(applying).toContain('simApplied = session.state;');
    expect(applying.indexOf('simApplied = session.state;')).toBeLessThan(applying.indexOf('simGate?.applying();'));
    // The streaming route's hook (after the reveal's clear) and the bench's, each before `coordinator.apply(a)`.
    expect(src).toContain('apply: (a) => {\n          if (a.from === \'T\') reveal.clear();\n          simApplying();\n          coordinator.apply(a);\n        },');
    expect(src).toContain('coordinator: {\n            apply: (a) => {\n              simApplying();\n              coordinator.apply(a);\n            },\n            adopt: (generation) => coordinator.adopt(generation),\n          },');
    expect(src.match(/simApplying\(\);/g)).toHaveLength(2);
    // Both frame steps' counts, after the aux policy.
    expect(src.match(/updateAuxPolicy\(workers, applyControl\.generation, coversWorld\((benchMap|mapRef)\), c, coordinator\.regenerating\);\n\s+simGate\?\.frame\(coordinator\.regenerating\);/g)).toHaveLength(2);
    expect(src).not.toContain('afterCounts: (c) => updateAuxPolicy(');
  });

  test('the coordinator\'s sink answers `uploading` from the section renderer, so a sim MESH waits for its column\'s last payload to show (SP7c spec §5.3, Task 45b)', () => {
    const src = SRC();
    expect(src).toContain('        remove: (cx, cz) => sections.remove(cx, cz),\n        uploading: (cx, cz) => sections.uploading(cx, cz),\n      },');
    expect(src.match(/createCoordinator\(\{/g)).toHaveLength(1);
  });

  test('each frame step updates the disc at the camera column and the sim distance in effect, then ticks the apply control; the sim\'s failure releases the disc after `simUnpinAll`', () => {
    const src = SRC();
    expect(src).toContain('beforeUpdate: () => {\n            simDisc!.update(Math.floor(fly.x) >> 4, Math.floor(fly.z) >> 4, revealSimDistance(bench, settings.simDistance, rd ?? loadRd));\n            applyControl.tick();\n          },');
    expect(src).toContain('beforeUpdate: () => {\n        simDisc!.update(Math.floor(fly.x) >> 4, Math.floor(fly.z) >> 4, revealSimDistance(opts.bench, settings.simDistance, rd ?? loadRd));\n        applyControl.tick();\n      },');
    const fail = src.slice(src.indexOf('export function onSimFailure('), src.indexOf('export function editPathNotices('));
    expect(fail).toContain('simDisc?: Pick<SimDisc, \'release\'>;');
    expect(fail.indexOf('o.coordinator.simUnpinAll();')).toBeLessThan(fail.indexOf('o.simDisc?.release();'));
    // Its behaviour: the disc released after the pins.
    const log: string[] = [];
    onSimFailure({
      store: { markDead: () => { log.push('dead'); } },
      coordinator: { simUnpinAll: () => { log.push('unpinAll'); } },
      editPath: { disable: () => { log.push('disable'); } },
      notices: { show: () => { log.push('notice'); } },
      simDisc: { release: () => { log.push('release'); } },
    });
    expect(log).toEqual(['dead', 'disable', 'unpinAll', 'release', 'notice']);
  });
});

describe('the painted tiles, and the way out when they fail (SP8a spec §4.4)', () => {
  const TILES: PaintedTiles = { levels: [new Uint8Array(4)] };
  const src = readFileSync(new URL('../../src/ui/world/worldPage.ts', import.meta.url), 'utf8');
  const mount = src.slice(src.indexOf('export function mountWorldPage('));

  test('installTiles: none gives false without a call; a `setTiles` that throws gives false; else true', () => {
    const setTiles = vi.fn<(t: PaintedTiles) => void>();
    expect(installTiles({ setTiles }, null)).toBe(false);
    expect(setTiles).not.toHaveBeenCalled();
    expect(installTiles({ setTiles }, TILES)).toBe(true);
    expect(setTiles.mock.calls).toEqual([[TILES]]);
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const thrown = new Error('texStorage3D');
    expect(installTiles({ setTiles: () => { throw thrown; } }, TILES)).toBe(false);
    // Only the throw is logged: without tiles `settledTiles` has already said why.
    expect(error.mock.calls).toEqual([['The painted tiles could not be uploaded:', thrown]]);
    error.mockRestore();
  });

  test('settledTiles: the tiles with the worker\'s ms (null when not given); a rejection and a synchronous throw both give none', async () => {
    const timed = { ...TILES, ms: 12.5 };
    expect(await settledTiles(() => Promise.resolve(timed))).toEqual({ tiles: timed, ms: 12.5 });
    expect(await settledTiles(() => Promise.resolve(TILES))).toEqual({ tiles: TILES, ms: null });
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const [rejected, thrown] = [new Error('the painting worker failed'), new Error('no Worker')];
    expect(await settledTiles(() => Promise.reject(rejected))).toEqual({ tiles: null, ms: null });
    expect(await settledTiles(() => { throw thrown; })).toEqual({ tiles: null, ms: null });
    // The notice does not say why; the console does.
    expect(error.mock.calls).toEqual([['The tiles could not be painted:', rejected], ['The tiles could not be painted:', thrown]]);
    error.mockRestore();
  });

  test('the painting starts before the loading screen; the tiles go in once the coordinator exists and before the compile', () => {
    // The page cannot be mounted in the unit project, so its source is pinned.
    const order = ['settledTiles(', 'mountLoadingScreen(', 'createCoordinator(', 'await painting;', 'installTiles(', 'await world.compile()'].map((s) => mount.indexOf(s));
    expect(order).not.toContain(-1);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(mount).toContain('settledTiles(opts.paintTiles ?? paintTilesInWorker);');
    expect(mount).toMatch(/const painted = await painting;\n\s+if \(state !== 'loading'\) return;\n\s+stats\.paintMs = painted\.ms;/);
  });

  test('the watchdog is held while the first worker is awaited, so its own 30 s never forestall the probe\'s message', () => {
    expect(mount).toMatch(/loading\.hold\(true\);\n\s+const caps = await probeCapabilities\(\);\n\s+loading\.hold\(false\);/);
  });

  test('a failure\'s notice joins the saved world\'s, as a warning; the captures and the enter bench show none', () => {
    expect(TEXTURES_FAILED_NOTICE).toBe('The block pictures could not be painted, so blocks show plain colours. Reload to try again.');
    expect(mount).toContain('const shownTiles = installTiles(world, painted.tiles) ? painted.tiles : null;');
    expect(mount).toContain('if (shownTiles === null && !q.shot && !q.enterBench) savedNotices.push(TEXTURES_FAILED_NOTICE);');
    expect(mount).toContain('for (const text of savedNotices) notices.show(text, { kind: \'warn\' });');
    // The flight and the bench return before the notices exist.
    const shown = mount.indexOf('for (const text of savedNotices)');
    expect(mount.indexOf('opts.flight({')).toBeLessThan(shown);
    expect(mount.indexOf('bench.done({')).toBeLessThan(shown);
  });

  test('the hotbar and the inventory share one set of pictures, of the tiles that the world shows (SP8a spec §2.1)', () => {
    expect(mount).toContain('const icons = createTileIcons(shownTiles);');
    expect(mount).toContain('mountBuildHud(host, { hotbar, hud, locked: () => document.pointerLockElement === canvas, icons });');
    expect(mount).toContain('mountPalette(host, { hotbar, requestLock, onClose: () => {}, icons });');
  });

  test('the renderer is told when it runs in software, where the tiles keep anisotropy 1', () => {
    expect(mount).toContain('softwareRenderer: caps.renderer !== null && isSoftwareRenderer(caps.renderer),');
  });

  test('the bench gets the painting\'s ms and the anisotropy read back', () => {
    const done = mount.slice(mount.indexOf('bench.done({'));
    expect(done.slice(0, done.indexOf('totals:'))).toContain('paintMs: stats.paintMs, tileAnisotropy: world.tileAnisotropy');
  });
});
