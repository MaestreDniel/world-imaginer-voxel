/**
 * The map overlay in the world (SP4c spec §1.3, §2.3, §2.4; Review Focus 4), on the DOM shim with a fake pointer lock
 * and a fake tool module (the real tool mounts only in the browser smoke, spec §1.2, §9). The fake tool, as the real
 * one, subscribes to the session and calls `driver.change` (ruling R1), installs P and Escape through `installShortcuts`
 * with the overlay's predicate, and on dispose removes its subscribe before its toolbar ends an open drag.
 */
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createCoordinatorCounts } from '../../src/engine/coordinator';
import { WorldSession, type SessionChange } from '../../src/engine/session';
import type { WorkerPool } from '../../src/engine/workerPool';
import { validateParamTrees } from '../../src/gen/trees';
import { SPEED_DEFAULT, stepFly, type FlyState } from '../../src/player/fly';
import { attachInput, isTextEntry } from '../../src/player/input';
import type { Notices } from '../../src/ui/common/notice';
import type { MapView } from '../../src/ui/map/mapState';
import type { MapTool, MapToolDeps } from '../../src/ui/map/mapTool';
import { createReplayingCanvas, type PreviewDriver } from '../../src/ui/map/previewDriver';
import type { FpsCap } from '../../src/render/fpsLimiter';
import type { FrameState } from '../../src/render/frameState';
import {
  createMapOverlay, followSession, frameCapFor, MAP_PRELOAD_MS, ownerOf, SPLIT_MIN_WIDTH, splitAvailable, WATCH_LIVE_NOTICE,
  WORLD_MAP_BPP, worldMapView, type MapMode, type MapOverlay, type MapOverlayOptions,
} from '../../src/ui/world/mapOverlay';
import { createPlaces, PLACE_COLOURS } from '../../src/ui/world/places';
import type { Place } from '../../src/persist/saves';
import { createModifySwitch } from '../../src/ui/world/modifyMode';
import { bandSet, XRAY_ALL, type XrayBand } from '../../src/ui/world/xrayStrip';
import type { MapCaves } from '../../src/ui/map/mapTool';
import { installDom, type FakeDocument, type FakeElement } from './fixtures/domShim';

interface FakeTool {
  readonly tool: MapTool;
  readonly deps: MapToolDeps;
  readonly host: HTMLElement;
  readonly calls: {
    show: Array<{ x: number; z: number } | undefined>; hide: number; setPlayer: Array<[number, number, number]>; panel: number; drawer: number; disposed: number;
    editable: boolean[]; xray: Array<[boolean, XrayBand, number]>;
  };
}

const fake = vi.hoisted(() => ({ tools: [] as unknown[] }));
vi.mock('../../src/ui/map/mapTool', async () => {
  const { installShortcuts } = await import('../../src/ui/common/keys');
  const { draftOf } = await import('../../src/ui/map/previewDriver');
  return {
    createMapTool(host: HTMLElement, deps: MapToolDeps): MapTool {
      const calls: FakeTool['calls'] = { show: [], hide: 0, setPlayer: [], panel: 0, drawer: 0, disposed: 0, editable: [], xray: [] };
      let view: MapView = deps.initialView;
      const unsubscribe = deps.session.subscribe((s, c) => deps.driver.change(draftOf(s), c, 0));
      const removeKeys = installShortcuts((a) => {
        if (a === 'togglePanel') calls.panel++;
        else if (a === 'closeDrawer') calls.drawer++;
      }, (a) => (a === 'togglePanel' || a === 'closeDrawer') && deps.shortcutsEnabled(a));
      const tool: MapTool = {
        show(c) {
          calls.show.push(c);
          if (c !== undefined) view = { ...view, x: c.x, z: c.z };
          deps.driver.setPreviewWanted(true);
        },
        hide() {
          calls.hide++;
          deps.driver.setPreviewWanted(false);
        },
        setPlayer(x, z, yaw) { calls.setPlayer.push([x, z, yaw]); },
        get view() { return view; },
        notices: {} as MapTool['notices'],
        setView(v) { view = v; },
        setEditable(on) { calls.editable.push(on); },
        setXray(on, band, radius) { calls.xray.push([on, band, radius]); },
        pin: () => null,
        onPin: () => () => {},
        dispose() {
          calls.disposed++;
          // The real tool's disposers run in reverse order: its subscribe goes before its toolbar ends an open drag.
          unsubscribe();
          removeKeys();
          deps.session.endGesture();
        },
      };
      fake.tools.push({ tool, deps, host, calls } satisfies FakeTool);
      return tool;
    },
  };
});

const tools = (): FakeTool[] => fake.tools as FakeTool[];
/** Lets the dynamic import (the mocked module's async factory) and its `then` run: one macrotask. */
const settle = (): Promise<void> => new Promise((resolve) => { setTimeout(resolve, 0); });

const key = (type: 'keydown' | 'keyup', code: string, k: string) =>
  Object.assign(new Event(type, { cancelable: true }), { code, key: k, ctrlKey: false, shiftKey: false, altKey: false, metaKey: false, repeat: false, isComposing: false });

/** A fake driver: every method a spy (the overlay never configures the pool itself). */
function fakeDriver() {
  return {
    change: vi.fn<PreviewDriver['change']>(),
    previewProgress: vi.fn(),
    onSettled: vi.fn(() => () => {}),
    onStatus: vi.fn(() => () => {}),
    status: { lastLatencyMs: null, pending: false, queued: false, settled: true, poolEpoch: 0, sessionEpoch: 0, error: null },
    adopt: vi.fn(),
    setPreviewWanted: vi.fn<PreviewDriver['setPreviewWanted']>(),
    onConfigured: vi.fn(() => () => {}),
    dispose: vi.fn(),
  };
}

/**
 * The overlay's window: a timer queue standing for `setTimeout`, a settable `innerWidth`, and its listeners kept in a
 * map (so a test can count what `dispose` removed).
 */
function fakeTimers(width = 1920) {
  const pending = new Map<number, { fn: () => void; ms: number }>();
  const listeners = new Map<string, Set<EventListenerOrEventListenerObject>>();
  let next = 1;
  return {
    pending,
    listeners,
    innerWidth: width,
    setTimeout: (fn: () => void, ms: number) => { pending.set(next, { fn, ms }); return next++; },
    clearTimeout: (id: number) => { pending.delete(id); },
    addEventListener(type: string, fn: EventListenerOrEventListenerObject) {
      let set = listeners.get(type);
      if (set === undefined) listeners.set(type, set = new Set());
      set.add(fn);
    },
    removeEventListener(type: string, fn: EventListenerOrEventListenerObject) { listeners.get(type)?.delete(fn); },
    /** Sets `innerWidth` and dispatches 'resize' to the listeners. */
    resizeTo(w: number): void {
      this.innerWidth = w;
      const e = new Event('resize');
      for (const fn of [...(listeners.get('resize') ?? [])]) {
        if (typeof fn === 'function') fn(e);
        else fn.handleEvent(e);
      }
    },
    runAll(): void {
      const due = [...pending.values()];
      pending.clear();
      for (const t of due) t.fn();
    },
  };
}

/** The 3D renderer's `resize` and `frame`, logged in order, and the FPS limiter's cap. */
function fakeWorld() {
  const log: string[] = [];
  return {
    log,
    world: {
      resize: vi.fn(() => { log.push('resize'); }),
      frame: vi.fn((_s: FrameState) => { log.push('frame'); }),
    },
  };
}
function fakeLimiter(cap: FpsCap) {
  const l = { cap, setCap: vi.fn((c: FpsCap) => { l.cap = c; }) };
  return l;
}
const STATE: FrameState = { t: 0.25, brightness: 0.3, eyeSky: 15, rd: 8, fogBand: 0.1, nightVision: 0, seconds: 0, eyeFluid: 0, stepS: 0 };

const flyAt = (x: number, z: number, yaw = 0): FlyState => ({ x, y: 80, z, yaw, pitch: 0, vx: 0, vy: 0, vz: 0, speed: SPEED_DEFAULT, mode: 'fly' });

let dom: ReturnType<typeof installDom>;
let keysWin: EventTarget;
beforeEach(() => {
  dom = installDom();
  keysWin = new EventTarget();
  vi.stubGlobal('window', keysWin);
  fake.tools.length = 0;
});
afterEach(() => { vi.unstubAllGlobals(); });

function setup(o: {
  mode?: MapMode; watchLive?: boolean; width?: number; userCap?: FpsCap; fly?: FlyState; input?: { clear(): void }; canvas?: FakeElement;
  teleport?: (x: number, z: number) => Promise<boolean>;
  /** A saved world's modification switch (SP5b spec §3.6); none: an unsaved world. */
  modify?: { readonly element: HTMLElement; on(): boolean };
  /** A saved world's places (SP5b spec §3.7); none: an unsaved world. */
  places?: MapOverlayOptions['places'];
  /** The world's Caves tab (SP6a spec §7.3); none: no Caves tab. */
  caves?: MapOverlayOptions['caves'];
} = {}) {
  const doc: FakeDocument = dom.document;
  const app = doc.createElement('div');
  const worldHost = doc.createElement('div');
  const canvas = o.canvas ?? doc.createElement('canvas');
  worldHost.append(canvas);
  app.append(worldHost);
  doc.body.append(app);
  const session = new WorldSession(() => [1, 2], { validateParams: validateParamTrees });
  const driver = fakeDriver();
  const fly = o.fly ?? flyAt(100, -40, 30);
  const input = o.input ?? { clear: vi.fn() };
  const timers = fakeTimers(o.width);
  const world = fakeWorld();
  const userCap = o.userCap ?? 0;
  const limiter = fakeLimiter(userCap);
  const save = vi.fn();
  const viewChanged = vi.fn();
  // The world's notices: `route` (D27) and the Watch-live notice's `show` and `hide` (D26).
  const notices = {
    route: vi.fn<(target: Notices | null) => void>(),
    show: vi.fn<(text: string) => void>(),
    hide: vi.fn<(text: string) => void>(),
  };
  let now = 0;
  const overlay = createMapOverlay({
    app: app as unknown as HTMLElement,
    worldHost: worldHost as unknown as HTMLElement,
    canvas: canvas as unknown as HTMLCanvasElement,
    session,
    pool: {} as WorkerPool,
    driver: driver as unknown as PreviewDriver,
    relay: createReplayingCanvas(),
    storage: null,
    settings: { mapMode: o.mode ?? 'full', watchLive: o.watchLive ?? true },
    save,
    world: world.world,
    frameState: () => STATE,
    limiter,
    userCap: () => userCap,
    fly,
    input,
    doc: doc as unknown as Document,
    win: timers as unknown as Window,
    now: () => now,
    onTeleport: o.teleport ?? (() => Promise.resolve(false)),
    viewChanged,
    notices,
    modify: o.modify ?? null,
    places: o.places ?? null,
    caves: o.caves ?? null,
  });
  return {
    doc, app, worldHost, canvas, session, driver, fly, input, timers, overlay, world, limiter, save, viewChanged, notices,
    setNow: (t: number) => { now = t; },
    /** The overlay's host (`div.map-overlay`). */
    host: () => app.children.find((c) => c.className.split(' ').includes('map-overlay'))!,
  };
}

/** Opens the overlay and lets the first open's import mount the tool. */
async function openMounted(overlay: MapOverlay): Promise<FakeTool> {
  overlay.open();
  await settle();
  const t = tools().at(-1);
  if (t === undefined) throw new Error('the open mounted no tool');
  return t;
}

describe('ownerOf (SP4c spec §2.3)', () => {
  test('over the 8 combinations: hidden → world; full shown → map; split shown → world when locked, else map', () => {
    const rows: Array<[MapMode, boolean, boolean, 'world' | 'map']> = [
      ['full', false, false, 'world'], ['full', false, true, 'world'], ['full', true, false, 'map'], ['full', true, true, 'map'],
      ['split', false, false, 'world'], ['split', false, true, 'world'], ['split', true, false, 'map'], ['split', true, true, 'world'],
    ];
    for (const [mode, shown, locked, owner] of rows) expect(ownerOf(mode, shown, locked), `${mode} ${shown} ${locked}`).toBe(owner);
  });
});

describe('the overlay host and the tool (SP4c spec §1.3, §1.5)', () => {
  test('the tool\'s onView is the page\'s viewChanged (SP4c spec §1.6, D20): every view change it reports writes the URL', async () => {
    const { overlay, viewChanged } = setup();
    const t = await openMounted(overlay);
    expect(t.deps.onView).not.toBeNull();
    const before = viewChanged.mock.calls.length;
    t.deps.onView!({ ...t.tool.view, bpp: 8 });
    t.deps.onView!({ ...t.tool.view, x: 4096 });
    expect(viewChanged).toHaveBeenCalledTimes(before + 2);
    // After the dispose a late report writes nothing.
    overlay.dispose();
    t.deps.onView!(t.tool.view);
    expect(viewChanged).toHaveBeenCalledTimes(before + 2);
  });

  test('div.map-overlay is appended to #app beside #world-host, hidden until the first open', () => {
    const { app, worldHost } = setup();
    const host = app.children.find((c) => c.className === 'map-overlay');
    expect(host).toBeDefined();
    expect(app.children.indexOf(host!)).toBe(app.children.indexOf(worldHost) + 1);
    expect(worldHost.children.some((c) => c.className === 'map-overlay')).toBe(false);
    expect(host!.style['display']).toBe('none');
  });

  test('the first open imports and mounts once; close and open again do not remount; open re-centres on the camera at the last bpp', async () => {
    const { overlay, fly, app } = setup({ fly: flyAt(100, -40, 30) });
    const t = await openMounted(overlay);
    expect(tools()).toHaveLength(1);
    expect(overlay.tool).toBe(t.tool);
    expect(t.deps.host).toBe('world');
    expect(t.deps.urlSink).toBeNull();
    expect(t.deps.toolbarSlot).not.toBeNull();
    expect(t.deps.initialView).toEqual({ x: 100, z: -40, bpp: WORLD_MAP_BPP, layer: 'biome' });
    expect(t.calls.show).toEqual([{ x: 100, z: -40 }]);
    const host = app.children.find((c) => c.className === 'map-overlay')!;
    expect(t.host).toBe(host as unknown as HTMLElement);
    expect(host.style['display']).toBe('');
    // The user zooms in, closes, flies on, opens again.
    t.tool.setView({ ...t.tool.view, bpp: 0.5 });
    overlay.close();
    expect(t.calls.hide).toBe(1);
    expect(host.style['display']).toBe('none');
    fly.x = 900;
    fly.z = 64;
    overlay.open();
    await settle();
    expect(tools()).toHaveLength(1);
    expect(t.calls.show).toEqual([{ x: 100, z: -40 }, { x: 900, z: 64 }]);
    expect(t.tool.view).toEqual({ x: 900, z: 64, bpp: 0.5, layer: 'biome' });
  });

  test('the premount (SP6a, Task 48e: the product\'s first M): 2 s after the reveal the chunk loads and the tool mounts hidden, never shown; the first open mounts nothing and shows it at once', async () => {
    const { overlay, timers, host } = setup();
    expect([...timers.pending.values()].map((t) => t.ms)).toEqual([MAP_PRELOAD_MS]);
    expect(MAP_PRELOAD_MS).toBe(2000);
    await settle();
    expect(tools()).toHaveLength(0);
    timers.runAll();
    await settle();
    expect(tools()).toHaveLength(1);
    const t = tools()[0]!;
    // Rendered but not visible (Task 48f): its first style and layout are the premount's, not the first M's.
    expect([overlay.shown, overlay.owner, t.calls.show.length, t.calls.hide, host().style['display'], host().style['visibility']])
      .toEqual([false, 'world', 0, 1, '', 'hidden']);
    // The first M only shows the mounted tool, on the M's own frame.
    overlay.open();
    expect(tools()).toHaveLength(1);
    expect([overlay.shown, t.calls.show.length, host().style['display'], host().style['visibility']]).toEqual([true, 1, '', '']);
  });

  test('the premounted tool is rendered hidden (SP6a, Task 48f): visibility hidden in the layout of the mode it will open in, so the first M restyles nothing (the L14 183 ms frame: the first style and layout of the tool\'s subtree, forced by the renderer\'s resize in the open\'s syncLayout); a close hides it with display: none as before', async () => {
    const { overlay, host, worldHost, world } = setup({ mode: 'split' });
    overlay.premount();
    await settle();
    expect(tools()).toHaveLength(1);
    // The host takes its split layout, hidden; the 3D keeps the whole window and is neither resized nor drawn.
    expect([host().style['display'], host().style['visibility'], host().classList.contains('split')]).toEqual(['', 'hidden', true]);
    expect(worldHost.classList.contains('split')).toBe(false);
    expect(world.log).toEqual([]);
    expect(overlay.owner).toBe('world');
    overlay.open();
    expect([host().style['display'], host().style['visibility'], worldHost.classList.contains('split')]).toEqual(['', '', true]);
    overlay.close();
    expect([host().style['display'], host().style['visibility']]).toEqual(['none', '']);
    // An M before any premount mounts shown: nothing is left hidden.
    const b = setup({ mode: 'split' });
    b.overlay.open();
    await settle();
    expect([b.host().style['display'], b.host().style['visibility'] ?? '']).toEqual(['', '']);
  });

  test('the premounted tool is created hidden (Task 52, runtime-1): `createMapTool` gets `hidden: true`, so its canvas requests no tile before the overlay\'s `hide` (SP4c MAP-2); an open\'s mount creates it shown', async () => {
    const { overlay } = setup();
    overlay.premount();
    await settle();
    expect(tools()[0]!.deps.hidden).toBe(true);
    const b = setup();
    b.overlay.open();
    await settle();
    expect(tools()[1]!.deps.hidden).toBe(false);
  });

  test('the premount lays the host out in the mode the next open uses, `modeFor()` at the premount (Task 52, minors-4): a stored B premounted after the window narrowed below SPLIT_MIN_WIDTH gets no split class, and the open shows A', async () => {
    const { overlay, host, timers } = setup({ mode: 'split', width: 1920 });
    timers.resizeTo(SPLIT_MIN_WIDTH - 200);
    overlay.premount();
    await settle();
    expect([host().style['visibility'], host().classList.contains('split')]).toEqual(['hidden', false]);
    overlay.open();
    expect([overlay.mode, host().classList.contains('split')]).toEqual(['full', false]);
    // Widened again before the premount: the split layout.
    const b = setup({ mode: 'split', width: SPLIT_MIN_WIDTH - 200 });
    b.timers.resizeTo(1920);
    b.overlay.premount();
    await settle();
    expect(b.host().classList.contains('split')).toBe(true);
  });

  test('the premount forces the host\'s first style and layout (Task 48f; Task 52, minors-5): it reads `offsetWidth` once, after the host is visibility: hidden, rendered and in its layout', async () => {
    const { overlay, host } = setup({ mode: 'split' });
    const reads: Array<[string | undefined, string | undefined, boolean]> = [];
    Object.defineProperty(host(), 'offsetWidth', {
      get: () => {
        reads.push([host().style['visibility'], host().style['display'], host().classList.contains('split')]);
        return 960;
      },
    });
    overlay.premount();
    await settle();
    expect(tools()).toHaveLength(1);
    expect(reads).toEqual([['hidden', '', true]]);
    overlay.open();
    overlay.close();
    expect(reads).toHaveLength(1);
  });

  test('the URL\'s map view stays camera-centred until the tool was first shown (SP4c spec §1.6; Task 52, runtime-3): the premounted tool is `tool` but not `shownTool`; from the first open its view is the URL\'s, closed or not', async () => {
    const fly = flyAt(100, -40, 30);
    const { overlay } = setup({ fly });
    overlay.premount();
    await settle();
    const t = tools()[0]!;
    expect([overlay.tool, overlay.shownTool]).toEqual([t.tool, null]);
    // The player flies 2 km without pressing M: the URL follows the camera, not the premount's view.
    fly.x = 2100;
    fly.z = 900;
    expect(worldMapView(overlay.shownTool, fly)).toEqual({ x: 2100, z: 900, bpp: WORLD_MAP_BPP, layer: 'biome' });
    expect(t.tool.view).toEqual({ x: 100, z: -40, bpp: WORLD_MAP_BPP, layer: 'biome' });
    overlay.open();
    expect(overlay.shownTool).toBe(t.tool);
    t.tool.setView({ ...t.tool.view, bpp: 0.5 });
    overlay.close();
    fly.x = 5000;
    expect(worldMapView(overlay.shownTool, fly)).toEqual({ x: 2100, z: 900, bpp: 0.5, layer: 'biome' });
    overlay.dispose();
    expect(overlay.shownTool).toBeNull();
    // The page writes its URL from `shownTool`.
    const page = readFileSync(new URL('../../src/ui/world/worldPage.ts', import.meta.url), 'utf8');
    expect(page).toContain('view: () => worldMapView(mapRef?.shownTool ?? null, fly),');
    expect(page).not.toContain('worldMapView(mapRef?.tool');
  });

  test('an M before the premount\'s timer mounts the tool shown; the timer then mounts nothing more', async () => {
    const { overlay, timers } = setup();
    overlay.open();
    await settle();
    expect(tools()).toHaveLength(1);
    timers.runAll();
    await settle();
    expect(tools()).toHaveLength(1);
    expect(tools()[0]!.calls.hide).toBe(0);
  });

  test('premount (SP6a, Task 48): the chunk loads and the tool mounts hidden (never shown, nothing routed, the host still hidden, the world owning); the first open only shows it, on the camera', async () => {
    const { overlay, driver, host, notices, fly, worldHost, world } = setup({ fly: flyAt(100, -40, 30) });
    overlay.premount();
    expect(tools()).toHaveLength(0);
    await settle();
    expect(tools()).toHaveLength(1);
    const t = tools()[0]!;
    expect(overlay.tool).toBe(t.tool);
    expect(overlay.shown).toBe(false);
    expect(overlay.owner).toBe('world');
    expect(t.calls.show).toEqual([]);
    expect(t.calls.hide).toBe(1);
    expect(driver.setPreviewWanted.mock.calls).toEqual([[false]]);
    expect([host().style['display'], host().style['visibility']]).toEqual(['', 'hidden']);
    expect(notices.route).not.toHaveBeenCalled();
    expect(worldHost.classList.contains('split')).toBe(false);
    expect(world.log).toEqual([]);
    // The first M mounts nothing: the tool shows on the camera, in this call.
    fly.x = 900;
    overlay.open();
    expect(tools()).toHaveLength(1);
    expect(t.calls.show).toEqual([{ x: 900, z: -40 }]);
    expect(driver.setPreviewWanted.mock.calls).toEqual([[false], [true]]);
    expect([host().style['display'], host().style['visibility']]).toEqual(['', '']);
    expect(notices.route).toHaveBeenLastCalledWith(t.tool.notices);
    // A second premount does nothing.
    overlay.close();
    overlay.premount();
    await settle();
    expect(tools()).toHaveLength(1);
  });

  test('premount while shown, after the first mount, or with the overlay disposed while the chunk loads mounts nothing more; opened while the premount\'s chunk loads, the tool mounts shown once', async () => {
    const a = setup();
    const t = await openMounted(a.overlay);
    a.overlay.premount();
    await settle();
    expect(tools()).toHaveLength(1);
    expect(t.calls.hide).toBe(0);
    a.overlay.dispose();

    const b = setup();
    b.overlay.premount();
    b.overlay.dispose();
    await settle();
    expect(tools()).toHaveLength(1);
    expect(b.overlay.tool).toBeNull();

    const c = setup();
    c.overlay.premount();
    c.overlay.open();
    await settle();
    expect(tools()).toHaveLength(2);
    const u = tools()[1]!;
    expect(u.calls.show).toHaveLength(1);
    expect(u.calls.hide).toBe(0);
    expect(c.overlay.shown).toBe(true);
  });

  test('closed before the chunk arrived: nothing mounts until the next open', async () => {
    const { overlay } = setup();
    overlay.open();
    overlay.close();
    await settle();
    expect(tools()).toHaveLength(0);
    overlay.open();
    expect(tools()).toHaveLength(1);
  });

  test('before the first M the overlay sets nothing on the driver but the premount\'s hide (no preview wanted, as the page already set it; SP6a, Task 48e); the first open calls the tool\'s show, which wants the preview (Task 13)', async () => {
    const { overlay, driver, timers } = setup();
    timers.runAll();
    await settle();
    overlay.tick(createCoordinatorCounts());
    for (const spy of [driver.change, driver.adopt, driver.onConfigured, driver.dispose]) expect(spy).not.toHaveBeenCalled();
    expect(driver.setPreviewWanted.mock.calls).toEqual([[false]]);
    overlay.open();
    const t = tools()[0]!;
    expect(t.calls.show).toHaveLength(1);
    expect(driver.setPreviewWanted.mock.calls).toEqual([[false], [true]]);
    overlay.close();
    expect(driver.setPreviewWanted.mock.calls).toEqual([[false], [true], [false]]);
  });

  test('shown: 30 rendered ticks while fly.x grows by 64 call setPlayer with the camera\'s x, z and yaw; hidden: none; open calls it once', async () => {
    const { overlay, fly } = setup({ fly: flyAt(10, 20, 45) });
    const counts = createCoordinatorCounts();
    const t = await openMounted(overlay);
    expect(t.calls.setPlayer).toEqual([[10, 20, 45]]);
    for (let i = 1; i <= 30; i++) {
      fly.x = 10 + (64 * i) / 30;
      overlay.tick(counts);
      expect(t.calls.setPlayer.at(-1)).toEqual([fly.x, 20, 45]);
    }
    expect(t.calls.setPlayer).toHaveLength(31);
    expect(fly.x).toBeCloseTo(74, 9);
    overlay.close();
    for (let i = 0; i < 30; i++) {
      fly.x += 2;
      overlay.tick(counts);
    }
    expect(t.calls.setPlayer).toHaveLength(31);
    overlay.open();
    expect(t.calls.setPlayer).toHaveLength(32);
    expect(t.calls.setPlayer.at(-1)).toEqual([fly.x, 20, 45]);
  });

  test('a teleport that resolves true closes the map in full; false keeps it open', async () => {
    let answer = true;
    const { overlay } = setup({ teleport: () => Promise.resolve(answer) });
    const t = await openMounted(overlay);
    answer = false;
    t.deps.onTeleport!(5, 6);
    await settle();
    expect(overlay.shown).toBe(true);
    answer = true;
    t.deps.onTeleport!(5, 6);
    await settle();
    expect([overlay.shown, overlay.owner]).toEqual([false, 'world']);
  });
});

describe('the controls owner (SP4c spec §2.3, §2.4)', () => {
  test('open in full while locked calls exitPointerLock; the map owns and the input is cleared; close gives the world back', async () => {
    const { overlay, doc, canvas, input } = setup({ mode: 'full' });
    doc.setPointerLock(canvas);
    expect(overlay.owner).toBe('world');
    overlay.open();
    expect(doc.exitPointerLockCalls).toBe(1);
    expect(overlay.owner).toBe('map');
    expect(input.clear).toHaveBeenCalledTimes(1);
    overlay.close();
    expect(overlay.owner).toBe('world');
    expect(input.clear).toHaveBeenCalledTimes(2);
    await settle();
  });

  test('P toggles the panel only while the map is shown and owns; with the map hidden, P does nothing', async () => {
    const { overlay, doc, canvas } = setup({ mode: 'split' });
    const t = await openMounted(overlay);
    const p = () => keysWin.dispatchEvent(key('keydown', 'KeyP', 'p'));
    p();
    expect(t.calls.panel).toBe(1);
    // Split and locked: the world owns.
    doc.setPointerLock(canvas);
    expect(overlay.owner).toBe('world');
    p();
    expect(t.calls.panel).toBe(1);
    doc.setPointerLock(null);
    p();
    expect(t.calls.panel).toBe(2);
    overlay.close();
    p();
    expect(t.calls.panel).toBe(2);
  });

  test('Esc closes the drawer only 150 ms after the lock is lost (the wiring of Review Focus 4\'s rule)', async () => {
    const { overlay, doc, canvas, setNow } = setup({ mode: 'split' });
    const t = await openMounted(overlay);
    const esc = () => keysWin.dispatchEvent(key('keydown', 'Escape', 'Escape'));
    doc.setPointerLock(canvas);
    setNow(1000);
    esc();
    doc.setPointerLock(null);
    esc();
    setNow(1100);
    esc();
    expect(t.calls.drawer).toBe(0);
    setNow(1200);
    esc();
    expect(t.calls.drawer).toBe(1);
  });

  /**
   * The world's input on the fake document (its `active` the overlay's owner, as the page's), the overlay over it, and
   * the frame step's fly step behind the page's `paused` (`help.isOpen || owner === 'map'`, the help closed).
   */
  function world(mode: MapMode) {
    let overlay: MapOverlay | null = null;
    // Yaw 90 faces +x: W moves fly.x.
    const fly = flyAt(0, 0, 90);
    const d = dom.document;
    const canvas = d.createElement('canvas');
    const input = attachInput(canvas as unknown as HTMLElement, {
      onAction: () => {},
      onLook: () => {},
      isTextFocus: () => isTextEntry(d.activeElement as unknown as HTMLElement),
      active: () => overlay === null || overlay.owner === 'world',
      doc: d as unknown as Document,
      win: new EventTarget() as unknown as Window,
    });
    const s = setup({ mode, fly, input, canvas });
    overlay = s.overlay;
    const o = s.overlay;
    const paused = (): boolean => o.owner === 'map';
    const step = (): void => { if (!paused()) stepFly(fly, input.held, 1 / 60, { yMin: -64, yMax: 400 }); };
    const w = () => d.dispatchEvent(key('keydown', 'KeyW', 'w'));
    return { ...s, input, canvas, paused, step, w };
  }

  test('Review Focus 4 (wiring): W held while locked in split, then the lock lost: held empty and paused() true from that tick; fly.x unchanged over the next 60 ticks', async () => {
    const w = world('split');
    await openMounted(w.overlay);
    expect([w.overlay.owner, w.paused()]).toEqual(['map', true]);
    // A click on the 3D half takes the lock: the world owns, W flies.
    w.canvas.click();
    expect(w.doc.pointerLockElement).toBe(w.canvas);
    expect([w.overlay.owner, w.paused()]).toEqual(['world', false]);
    w.w();
    expect(w.input.held.has('forward')).toBe(true);
    for (let i = 0; i < 10; i++) w.step();
    expect(w.fly.x).toBeGreaterThan(0);
    // Esc, a blur or H releases the lock while W is still down.
    w.doc.setPointerLock(null);
    expect(w.input.held.size).toBe(0);
    expect([w.overlay.owner, w.paused()]).toEqual(['map', true]);
    // The held key's repeats reach the world no more.
    w.w();
    expect(w.input.held.size).toBe(0);
    const x = w.fly.x;
    for (let i = 0; i < 60; i++) w.step();
    expect(w.fly.x).toBe(x);
    expect(w.overlay.shown).toBe(true);
  });

  test('a click on the 3D half that takes the lock blurs a focused seed field (document.activeElement is the body), so W moves the camera', async () => {
    const w = world('split');
    await openMounted(w.overlay);
    const seed = w.doc.createElement('input');
    seed.type = 'text';
    w.doc.body.append(seed);
    seed.focus();
    expect(w.doc.activeElement).toBe(seed);
    w.canvas.click();
    expect(w.doc.activeElement).toBe(w.doc.body);
    w.w();
    expect(w.input.held.has('forward')).toBe(true);
    for (let i = 0; i < 10; i++) w.step();
    expect(w.fly.x).toBeGreaterThan(0);
  });
});

describe('ruling R1 and the dispose mid-gesture (Task 12 review, minor 2)', () => {
  const kinds = (driver: ReturnType<typeof fakeDriver>): Array<[string, boolean]> =>
    driver.change.mock.calls.map((c) => [(c[1] as SessionChange).kind, (c[1] as SessionChange).urgent]);

  test('before the mount the page\'s subscribe calls driver.change; after a mount one session change gives exactly one call', async () => {
    const { overlay, session, driver } = setup();
    const off = followSession({ session, driver, toolMounted: () => overlay.tool !== null, now: () => 0 });
    session.set('climate.scaleMul', 2);
    expect(kinds(driver)).toEqual([['set', true]]);
    await openMounted(overlay);
    session.set('climate.scaleMul', 1.5);
    expect(kinds(driver)).toEqual([['set', true], ['set', true]]);
    // Hidden, the tool is still the caller.
    overlay.close();
    session.set('climate.scaleMul', 3);
    expect(driver.change).toHaveBeenCalledTimes(3);
    off();
  });

  test('dispose mid-gesture: the urgent gestureEnd reaches driver.change exactly once, while the tool\'s subscribe is live; later changes go through the page', async () => {
    const { overlay, session, driver } = setup();
    const off = followSession({ session, driver, toolMounted: () => overlay.tool !== null, now: () => 0 });
    const t = await openMounted(overlay);
    session.beginGesture();
    session.set('climate.scaleMul', 2);
    expect(kinds(driver)).toEqual([['gestureBegin', false], ['set', false]]);
    const listeners = session.listenerCount();
    overlay.dispose();
    expect(kinds(driver)).toEqual([['gestureBegin', false], ['set', false], ['gestureEnd', true]]);
    expect(session.inGesture).toBe(false);
    expect(t.calls.disposed).toBe(1);
    expect(session.listenerCount()).toBe(listeners - 1);
    expect(overlay.tool).toBeNull();
    session.set('climate.scaleMul', 3);
    expect(driver.change).toHaveBeenCalledTimes(4);
    overlay.dispose();
    expect(t.calls.disposed).toBe(1);
    off();
  });

  test('dispose removes the host and the lock listener and cancels the preload', () => {
    const { overlay, app, timers, doc, canvas, input } = setup({ mode: 'split' });
    overlay.dispose();
    expect(app.children.some((c) => c.className === 'map-overlay')).toBe(false);
    expect(timers.pending.size).toBe(0);
    doc.setPointerLock(canvas);
    expect(input.clear).not.toHaveBeenCalled();
    overlay.open();
    expect(overlay.shown).toBe(false);
  });
});


describe('modes A and B, the covered cap and Watch live (SP4c spec §2.1, §2.2, §2.6; D16, D18)', () => {
  /** The header's controls in the tool's toolbar slot (the fake tool renders no toolbar). */
  const controls = (t: FakeTool) => {
    const slot = t.deps.toolbarSlot as unknown as FakeElement;
    const get = (id: string): FakeElement => {
      const e = slot.querySelector(`#${id}`);
      if (e === null) throw new Error(`no #${id} in the slot`);
      return e;
    };
    return {
      slot,
      full: get('map-mode-full'),
      split: get('map-mode-split'),
      reason: get('map-mode-reason'),
      watchLive: get('map-watch-live'),
      watchLiveBox: get('map-watch-live').querySelector('input')!,
      centre: get('map-centre'),
      close: get('map-close'),
      regen: get('map-regen'),
    };
  };
  const SPLIT_REASON = 'Side by side needs a window at least 1,000 px wide';

  test('splitAvailable(999) false, (1000) true; a stored split at 999 opens full and the switch shows the reason; at 1,000 it opens split', async () => {
    expect(SPLIT_MIN_WIDTH).toBe(1000);
    expect(splitAvailable(999)).toBe(false);
    expect(splitAvailable(1000)).toBe(true);

    const narrow = setup({ mode: 'split', width: 999 });
    const t = await openMounted(narrow.overlay);
    const c = controls(t);
    expect(narrow.overlay.mode).toBe('full');
    expect(narrow.worldHost.classList.contains('split')).toBe(false);
    expect(narrow.host().classList.contains('split')).toBe(false);
    expect(c.split.disabled).toBe(true);
    expect(c.split.title).toBe(SPLIT_REASON);
    expect([c.reason.hidden, c.reason.textContent]).toEqual([false, SPLIT_REASON]);
    expect(c.full.getAttribute('aria-pressed')).toBe('true');
    expect(narrow.world.world.resize).not.toHaveBeenCalled();
    // Opening as full saves nothing: the stored split comes back on a wider window.
    expect(narrow.save).not.toHaveBeenCalled();
    narrow.overlay.dispose();

    const wide = setup({ mode: 'split', width: 1000 });
    const w = await openMounted(wide.overlay);
    const cw = controls(w);
    expect(wide.overlay.mode).toBe('split');
    expect(wide.worldHost.classList.contains('split')).toBe(true);
    expect(wide.host().classList.contains('split')).toBe(true);
    expect([cw.split.disabled, cw.reason.hidden]).toEqual([false, true]);
    expect(cw.split.getAttribute('aria-pressed')).toBe('true');
    // The 3D moved to the right half: resized, then one frame drawn.
    expect(wide.world.log).toEqual(['resize', 'frame']);
    expect(wide.world.world.frame).toHaveBeenCalledWith(STATE);
    // Closing gives the 3D the whole window back, resized and drawn.
    wide.overlay.close();
    expect(wide.worldHost.classList.contains('split')).toBe(false);
    expect(wide.world.log).toEqual(['resize', 'frame', 'resize', 'frame']);
  });

  test('frameCapFor: full shown, user 0 → 60, user 30 → 30, user 144 → 60; split shown or hidden → the user\'s', () => {
    expect(frameCapFor('full', true, 0)).toBe(60);
    expect(frameCapFor('full', true, 30)).toBe(30);
    expect(frameCapFor('full', true, 60)).toBe(60);
    expect(frameCapFor('full', true, 120)).toBe(60);
    expect(frameCapFor('full', true, 144)).toBe(60);
    for (const cap of [0, 30, 60, 120, 144] as const) {
      expect(frameCapFor('split', true, cap)).toBe(cap);
      expect(frameCapFor('split', false, cap)).toBe(cap);
      expect(frameCapFor('full', false, cap)).toBe(cap);
    }
  });

  test('Review Focus 3: user cap 0, A shown → B shown → B locked → A shown → hidden gives limiter caps 60, 0, 0, 60, 0; owners map, map, world, map, world; exitPointerLock on the locked B → A switch; resize() then one frame on each A ↔ B switch', async () => {
    const s = setup({ mode: 'full', userCap: 0 });
    const t = await openMounted(s.overlay);
    const c = controls(t);
    const caps: FpsCap[] = [];
    const owners: string[] = [];
    const record = (): void => {
      caps.push(s.limiter.cap);
      owners.push(s.overlay.owner);
    };
    // A shown.
    record();
    expect(s.world.log).toEqual([]);
    // B shown: the 3D host moves to the right half, then resize and one drawn frame.
    c.split.click();
    record();
    expect(s.overlay.mode).toBe('split');
    expect(s.worldHost.classList.contains('split')).toBe(true);
    expect(s.world.log).toEqual(['resize', 'frame']);
    // B locked: a click on the 3D half takes the lock.
    s.doc.setPointerLock(s.canvas);
    record();
    expect(s.doc.exitPointerLockCalls).toBe(0);
    // A shown: the switch releases the lock; the 3D gets the whole window back.
    c.full.click();
    record();
    expect(s.doc.exitPointerLockCalls).toBe(1);
    expect(s.doc.pointerLockElement).toBeNull();
    expect(s.worldHost.classList.contains('split')).toBe(false);
    expect(s.world.log).toEqual(['resize', 'frame', 'resize', 'frame']);
    // Hidden.
    s.overlay.close();
    record();
    expect(caps).toEqual([60, 0, 0, 60, 0]);
    expect(owners).toEqual(['map', 'map', 'world', 'map', 'world']);
    expect(s.world.log).toEqual(['resize', 'frame', 'resize', 'frame']);
    expect(s.world.world.frame).toHaveBeenCalledTimes(2);
  });

  test('at 999 the switch shows B disabled with the reason; a resize event at 1,000 enables it; dispose removes the listener', async () => {
    const s = setup({ mode: 'full', width: 999 });
    const t = await openMounted(s.overlay);
    const c = controls(t);
    expect([c.split.disabled, c.reason.hidden]).toEqual([true, false]);
    // A disabled B does not switch.
    c.split.click();
    expect(s.overlay.mode).toBe('full');
    s.timers.resizeTo(1000);
    expect([c.split.disabled, c.split.title, c.reason.hidden]).toEqual([false, '', true]);
    c.split.click();
    expect(s.overlay.mode).toBe('split');
    s.timers.resizeTo(999);
    expect([c.split.disabled, c.reason.hidden]).toEqual([true, false]);
    expect(s.timers.listeners.get('resize')?.size).toBe(1);
    s.overlay.dispose();
    expect(s.timers.listeners.get('resize')?.size).toBe(0);
    expect(s.worldHost.classList.contains('split')).toBe(false);
  });

  test('a close with a map field focused blurs it, as a Watch-live Apply after a typed value and Enter (final review MAP-4); a focus outside the map stays', async () => {
    const live = setup({ watchLive: true });
    await openMounted(live.overlay);
    const field = live.doc.createElement('input');
    field.type = 'text';
    live.host().append(field);
    field.focus();
    expect(live.doc.activeElement).toBe(field);
    live.overlay.applied('T');
    expect(live.overlay.shown).toBe(false);
    // The world's keys read the focus (`isTextEntry(document.activeElement)`): the body gives them back at once.
    expect(live.doc.activeElement).toBe(live.doc.body);
    // A field outside the map (the world's own) keeps its focus over an M close.
    live.overlay.open();
    const outside = live.doc.createElement('input');
    live.doc.body.append(outside);
    outside.focus();
    live.overlay.close();
    expect(live.doc.activeElement).toBe(outside);
  });

  test('applied(\'T\') with Watch live in full shown closes the map and the owner becomes world; with Watch live off, in split, or applied(null), the map stays', async () => {
    const live = setup({ mode: 'full', watchLive: true });
    await openMounted(live.overlay);
    live.overlay.applied(null);
    expect([live.overlay.shown, live.overlay.owner]).toEqual([true, 'map']);
    live.overlay.applied('T');
    expect([live.overlay.shown, live.overlay.owner]).toEqual([false, 'world']);
    // Hidden: nothing to close.
    live.overlay.applied('T');
    expect(live.overlay.shown).toBe(false);

    const off = setup({ mode: 'full', watchLive: false });
    await openMounted(off.overlay);
    off.overlay.applied('T');
    expect([off.overlay.shown, off.overlay.owner]).toEqual([true, 'map']);

    const split = setup({ mode: 'split', watchLive: true });
    await openMounted(split.overlay);
    split.overlay.applied('T');
    expect([split.overlay.shown, split.overlay.owner]).toEqual([true, 'map']);

    // Watch live turned off from the header: the next Apply leaves the map up.
    const toggled = setup({ mode: 'full', watchLive: true });
    const tt = await openMounted(toggled.overlay);
    const box = controls(tt).watchLiveBox as FakeElement & { checked: boolean };
    box.checked = false;
    box.dispatchEvent(new Event('change'));
    toggled.overlay.applied('T');
    expect(toggled.overlay.shown).toBe(true);
  });

  test('the mode switch and Watch live are saved at once (save called with the new settings); Watch live shows in full only', async () => {
    const s = setup({ mode: 'full', watchLive: true });
    const t = await openMounted(s.overlay);
    const c = controls(t);
    const box = c.watchLiveBox as FakeElement & { checked: boolean };
    expect([box.checked, c.watchLive.hidden]).toEqual([true, false]);
    c.split.click();
    expect(s.save.mock.calls).toEqual([[{ mapMode: 'split', watchLive: true }]]);
    expect(c.watchLive.hidden).toBe(true);
    expect(c.split.getAttribute('aria-pressed')).toBe('true');
    expect(c.full.getAttribute('aria-pressed')).toBe('false');
    // The pressed mode again changes and saves nothing.
    c.split.click();
    expect(s.save).toHaveBeenCalledTimes(1);
    c.full.click();
    expect(s.save.mock.calls.at(-1)).toEqual([{ mapMode: 'full', watchLive: true }]);
    expect(c.watchLive.hidden).toBe(false);
    box.checked = false;
    box.dispatchEvent(new Event('change'));
    expect(s.save.mock.calls.at(-1)).toEqual([{ mapMode: 'full', watchLive: false }]);
    expect(s.save).toHaveBeenCalledTimes(3);
  });

  test('a teleport from the tool whose onTeleport resolves true closes the map in full (owner world) and keeps it open in split; false keeps it open in both', async () => {
    for (const mode of ['full', 'split'] as const) {
      let answer = false;
      const s = setup({ mode, teleport: () => Promise.resolve(answer) });
      const t = await openMounted(s.overlay);
      // False: "Could not teleport", or superseded by a later click.
      t.deps.onTeleport!(5, 6);
      await settle();
      expect([s.overlay.shown, s.overlay.owner], `${mode} false`).toEqual([true, 'map']);
      answer = true;
      t.deps.onTeleport!(5, 6);
      await settle();
      expect([s.overlay.shown, s.overlay.owner], `${mode} true`).toEqual(mode === 'full' ? [false, 'world'] : [true, 'map']);
      s.overlay.dispose();
    }
  });

  test('Centre on me calls the tool\'s show with the camera\'s x and z (the fake tool\'s view keeps its bpp); ✕ Close (M) hides the map', async () => {
    const s = setup({ fly: flyAt(100, -40, 30) });
    const t = await openMounted(s.overlay);
    const c = controls(t);
    t.tool.setView({ ...t.tool.view, x: 5000, z: 7000, bpp: 0.5 });
    s.fly.x = 321;
    s.fly.z = -654;
    c.centre.click();
    expect(t.calls.show.at(-1)).toEqual({ x: 321, z: -654 });
    expect(t.tool.view).toEqual({ x: 321, z: -654, bpp: 0.5, layer: 'biome' });
    expect(c.close.textContent).toBe('✕ Close (M)');
    c.close.click();
    expect([s.overlay.shown, s.overlay.owner]).toEqual([false, 'world']);
    expect(t.calls.hide).toBe(1);
  });

  test('the header\'s controls: "Full screen | Side by side", "Watch live", "Centre on me", "✕ Close (M)" in the toolbar slot', async () => {
    const s = setup();
    const t = await openMounted(s.overlay);
    const c = controls(t);
    expect([c.full.textContent, c.split.textContent, c.watchLive.textContent, c.centre.textContent, c.close.textContent])
      .toEqual(['Full screen', 'Side by side', 'Watch live', 'Centre on me', '✕ Close (M)']);
    for (const b of [c.full, c.split, c.centre, c.close]) expect(b.type).toBe('button');
    expect(c.watchLiveBox.type).toBe('checkbox');
  });

  test('ruling R2: narrowing below 1,000 px while B is shown switches to A at once (lock released, the covered cap, the route) without saving; widening does not switch back; a stored B returns on the next wide open', async () => {
    const s = setup({ mode: 'split', width: 1920, userCap: 0 });
    const t = await openMounted(s.overlay);
    s.doc.setPointerLock(s.canvas);
    expect([s.overlay.mode, s.overlay.owner, s.limiter.cap]).toEqual(['split', 'world', 0]);
    s.timers.resizeTo(999);
    expect([s.overlay.mode, s.overlay.shown, s.overlay.owner, s.limiter.cap]).toEqual(['full', true, 'map', 60]);
    expect(s.doc.exitPointerLockCalls).toBe(1);
    expect(s.worldHost.classList.contains('split')).toBe(false);
    expect(s.host().classList.contains('split')).toBe(false);
    expect(s.world.log).toEqual(['resize', 'frame', 'resize', 'frame']);
    expect(s.notices.route.mock.calls.at(-1)).toEqual([t.tool.notices]);
    expect(s.save).not.toHaveBeenCalled();
    // Widening again does not switch back by itself.
    s.timers.resizeTo(1200);
    expect(s.overlay.mode).toBe('full');
    // The stored B returns on the next open in a wide window.
    s.overlay.close();
    s.overlay.open();
    expect(s.overlay.mode).toBe('split');
    expect(s.save).not.toHaveBeenCalled();
  });

  test('Task 20b: after R2\'s automatic switch, a click on the pressed "Full screen" saves full (the explicit choice); a second click saves nothing; the next wide open stays in full', async () => {
    const s = setup({ mode: 'split', watchLive: true, width: 1920 });
    const t = await openMounted(s.overlay);
    const c = controls(t);
    s.timers.resizeTo(999);
    expect([s.overlay.mode, c.full.getAttribute('aria-pressed')]).toEqual(['full', 'true']);
    expect(s.save).not.toHaveBeenCalled();
    const log = s.world.log.length;
    c.full.click();
    expect(s.save.mock.calls).toEqual([[{ mapMode: 'full', watchLive: true }]]);
    // Already in full: nothing re-entered (no resize, no frame).
    expect([s.overlay.mode, s.world.log.length]).toEqual(['full', log]);
    c.full.click();
    expect(s.save).toHaveBeenCalledTimes(1);
    s.timers.resizeTo(1920);
    s.overlay.close();
    s.overlay.open();
    expect(s.overlay.mode).toBe('full');
  });

  test('after `applied(\'T\')` with Watch live, the notice shows while stale > 0 and goes at 0; M during it returns to the map and hides the notice', async () => {
    expect(WATCH_LIVE_NOTICE).toBe('Regenerating… near → far · M returns to the map');
    const counts = createCoordinatorCounts();
    // The world regenerates: a MESH in flight.
    counts.MESH.inFlight = 1;
    const s = setup({ mode: 'full', watchLive: true });
    await openMounted(s.overlay);
    // Shown, before any Apply: no notice whatever the count.
    counts.stale = 30;
    s.overlay.tick(counts);
    expect(s.notices.show).not.toHaveBeenCalled();
    s.overlay.applied('T');
    expect(s.overlay.shown).toBe(false);
    for (const stale of [30, 20, 10, 1]) {
      counts.stale = stale;
      s.overlay.tick(counts);
    }
    expect(s.notices.show.mock.calls).toEqual([[WATCH_LIVE_NOTICE]]);
    expect(s.notices.hide).not.toHaveBeenCalled();
    counts.stale = 0;
    s.overlay.tick(counts);
    expect(s.notices.hide.mock.calls).toEqual([[WATCH_LIVE_NOTICE]]);
    // A later stale count without a new Watch-live Apply shows nothing.
    counts.stale = 5;
    s.overlay.tick(counts);
    expect(s.notices.show).toHaveBeenCalledTimes(1);

    // M during it: the map returns and the notice goes; later ticks with stale > 0 show nothing.
    s.overlay.toggle();
    s.overlay.applied('T');
    counts.stale = 12;
    s.overlay.tick(counts);
    expect(s.notices.show).toHaveBeenCalledTimes(2);
    s.overlay.toggle();
    expect(s.overlay.shown).toBe(true);
    expect(s.notices.hide).toHaveBeenCalledTimes(2);
    // Hidden before the route: the notice goes from the world's row, not the tool's.
    expect(s.notices.hide.mock.invocationCallOrder.at(-1)!).toBeLessThan(s.notices.route.mock.invocationCallOrder.at(-1)!);
    s.overlay.tick(counts);
    s.overlay.close();
    s.overlay.tick(counts);
    expect(s.notices.show).toHaveBeenCalledTimes(2);

    // Watch live off: the map stays and no notice.
    const off = setup({ mode: 'full', watchLive: false });
    await openMounted(off.overlay);
    off.overlay.applied('T');
    off.overlay.close();
    off.overlay.tick(counts);
    expect(off.notices.show).not.toHaveBeenCalled();
  });

  test('the readout: stale 12 of 349 → `Regenerating 12 / 349` in the slot; stale 0 → none', async () => {
    const counts = createCoordinatorCounts();
    const s = setup();
    const t = await openMounted(s.overlay);
    const c = controls(t);
    expect(c.regen.hidden).toBe(true);
    // Task 20b: not a polite live region (its text changes almost every frame while the world regenerates).
    expect([c.regen.getAttribute('aria-live'), c.regen.getAttribute('role')]).toEqual(['off', null]);
    counts.stale = 12;
    counts.MESH.needed = 349;
    counts.T.queued = 3;
    s.overlay.tick(counts);
    expect([c.regen.hidden, c.regen.textContent]).toEqual([false, 'Regenerating 12 / 349']);
    counts.stale = 11;
    s.overlay.tick(counts);
    expect(c.regen.textContent).toBe('Regenerating 11 / 349');
    counts.stale = 0;
    s.overlay.tick(counts);
    expect(c.regen.hidden).toBe(true);
  });

  test('stale > 0 with no T, D, L or MESH job in flight or queued (a skipped column\'s neighbours, which nothing regenerates): the readout hides and the Watch-live notice ends; jobs again show the readout, not the notice (final review WLD-3)', async () => {
    const counts = createCoordinatorCounts();
    const s = setup({ mode: 'full', watchLive: true });
    const t = await openMounted(s.overlay);
    const c = controls(t);
    counts.MESH.needed = 349;
    counts.stale = 48;
    counts.T.inFlight = 2;
    counts.MESH.queued = 5;
    s.overlay.applied('T');
    s.overlay.tick(counts);
    expect(s.notices.show.mock.calls).toEqual([[WATCH_LIVE_NOTICE]]);
    expect([c.regen.hidden, c.regen.textContent]).toEqual([false, 'Regenerating 48 / 349']);
    // Each stage's in-flight and queued count keeps it up on its own.
    const stages = [counts.T, counts.D, counts.L, counts.MESH];
    for (const k of stages) { k.inFlight = 0; k.queued = 0; }
    for (const k of stages) {
      for (const f of ['inFlight', 'queued'] as const) {
        k[f] = 1;
        s.overlay.tick(counts);
        expect(c.regen.hidden).toBe(false);
        k[f] = 0;
      }
    }
    expect(s.notices.hide).not.toHaveBeenCalled();
    // Nothing in flight or queued: still stale, nothing regenerates.
    s.overlay.tick(counts);
    expect(c.regen.hidden).toBe(true);
    expect(s.notices.hide.mock.calls).toEqual([[WATCH_LIVE_NOTICE]]);
    // A pan queues jobs again: the readout returns, the watch stays ended.
    counts.D.queued = 4;
    s.overlay.tick(counts);
    expect([c.regen.hidden, c.regen.textContent]).toEqual([false, 'Regenerating 48 / 349']);
    expect(s.notices.show).toHaveBeenCalledTimes(1);
  });

  test('`route` gets the tool\'s notices on opening in full, null on close, on a switch to split and on `dispose`', async () => {
    const s = setup({ mode: 'full' });
    // Not covering before the mount: nothing routed yet.
    s.overlay.open();
    expect(s.notices.route).not.toHaveBeenCalled();
    await settle();
    const t = tools().at(-1)!;
    const n = t.tool.notices;
    expect(s.notices.route.mock.calls).toEqual([[n]]);
    s.overlay.close();
    expect(s.notices.route.mock.calls).toEqual([[n], [null]]);
    s.overlay.open();
    const c = controls(t);
    c.split.click();
    c.full.click();
    expect(s.notices.route.mock.calls).toEqual([[n], [null], [n], [null], [n]]);
    s.overlay.dispose();
    expect(s.notices.route.mock.calls).toEqual([[n], [null], [n], [null], [n], [null]]);

    // Opened in split: nothing routes.
    const split = setup({ mode: 'split' });
    await openMounted(split.overlay);
    split.overlay.close();
    expect(split.notices.route).not.toHaveBeenCalled();
  });
});

describe('the world-modification switch in the header (SP5b spec §3.6, D10)', () => {
  /** A saved world's switch (the page's, `createModifySwitch`) and the mode's state. */
  const savedSwitch = (on: { value: boolean }) => ({ element: createModifySwitch().element, on: () => on.value });
  const slotOf = (t: FakeTool): FakeElement => t.deps.toolbarSlot as unknown as FakeElement;

  test('the header slot holds `#map-modify` before Watch live in a saved world, none in an unsaved one', async () => {
    const saved = setup({ modify: savedSwitch({ value: false }) });
    const t = await openMounted(saved.overlay);
    const slot = slotOf(t);
    const box = slot.querySelector('#map-modify')!;
    expect([box.type, slot.querySelectorAll('input').filter((i) => i.id === 'map-modify').length]).toEqual(['checkbox', 1]);
    // Its label "Modify terrain" stands right before Watch live's.
    const kids = slot.children;
    expect(kids.indexOf(box.parentElement!)).toBe(kids.indexOf(slot.querySelector('#map-watch-live')!) - 1);
    expect(box.parentElement!.textContent).toBe('Modify terrain');
    saved.overlay.dispose();
    const unsaved = setup();
    const u = await openMounted(unsaved.overlay);
    expect(slotOf(u).querySelector('#map-modify')).toBeNull();
  });

  test('a tool mounted while the mode is off gets `setEditable(false)`; in an unsaved world `setEditable` is never called', async () => {
    const off = setup({ modify: savedSwitch({ value: false }) });
    const t = await openMounted(off.overlay);
    expect(t.calls.editable).toEqual([false]);
    // Close and open again: no remount, nothing told again (the mode tells the mounted tool itself).
    off.overlay.close();
    off.overlay.open();
    await settle();
    expect(t.calls.editable).toEqual([false]);
    off.overlay.dispose();
    // A mode switched on before the first M: the tool is mounted editable.
    const on = setup({ modify: savedSwitch({ value: true }) });
    expect((await openMounted(on.overlay)).calls.editable).toEqual([true]);
    on.overlay.dispose();
    const unsaved = setup();
    const u = await openMounted(unsaved.overlay);
    unsaved.overlay.close();
    unsaved.overlay.open();
    expect(u.calls.editable).toEqual([]);
  });
});

describe('a saved world\'s places on its map (SP5b spec §3.7, D13)', () => {
  const home: Place = { id: 'h', name: 'Home', colour: 2, x: 10.5, y: 70.62, z: -3.25, yaw: 90, pitch: -5 };
  /** The page's places as the overlay takes them: the model, the colours, the place teleport and `addAt`'s answer. */
  function savedPlaces(addAnswer: { value: boolean }) {
    const toPlace = vi.fn<(p: Place) => void>();
    const addAt = vi.fn<(x: number, z: number) => Promise<boolean>>(() => Promise.resolve(addAnswer.value));
    const places = createPlaces([home], () => 'n');
    return { places, colours: PLACE_COLOURS, toPlace, addAt };
  }

  test('the tool gets the places only in a saved world; ↗ moves the camera and closes a full-screen map, split keeps it', async () => {
    const unsaved = setup();
    const u = await openMounted(unsaved.overlay);
    expect(u.deps.places).toBeNull();
    unsaved.overlay.dispose();
    for (const mode of ['full', 'split'] as const) {
      const p = savedPlaces({ value: true });
      const s = setup({ mode, places: p });
      const t = await openMounted(s.overlay);
      expect(t.deps.places!.places).toBe(p.places);
      expect(t.deps.places!.colours).toBe(PLACE_COLOURS);
      t.deps.places!.teleport(home);
      expect(p.toPlace.mock.calls).toEqual([[home]]);
      expect([s.overlay.shown, s.overlay.owner], mode).toEqual(mode === 'full' ? [false, 'world'] : [true, 'map']);
      s.overlay.dispose();
    }
  });

  test('"+ Add at the pin" closes a full-screen map once the dialog opened (it would cover it); a failed landing keeps the map', async () => {
    for (const mode of ['full', 'split'] as const) {
      const answer = { value: false };
      const p = savedPlaces(answer);
      const s = setup({ mode, places: p });
      const t = await openMounted(s.overlay);
      t.deps.places!.addAt(7.5, -2.25);
      await settle();
      expect(p.addAt.mock.calls).toEqual([[7.5, -2.25]]);
      expect([s.overlay.shown, s.overlay.owner], `${mode} false`).toEqual([true, 'map']);
      answer.value = true;
      t.deps.places!.addAt(7.5, -2.25);
      await settle();
      expect([s.overlay.shown, s.overlay.owner], `${mode} true`).toEqual(mode === 'full' ? [false, 'world'] : [true, 'map']);
      s.overlay.dispose();
    }
  });
});

describe('the world\'s Caves tab (SP6a spec §7.3, D12)', () => {
  /** The page's Caves deps (recording) and its X-ray state, which the test moves. */
  function caves() {
    const log: string[] = [];
    const tab: MapCaves = {
      onXray: (on) => { log.push(`xray ${on}`); },
      onColorMode: (mode) => { log.push(`mode ${mode}`); },
      onBand: (b) => { log.push(`band ${b.yMin} ${b.yMax}`); },
      find: (kind) => {
        log.push(`find ${kind}`);
        return Promise.resolve({ hit: null, reason: 'radius' as const });
      },
      cancelFind: () => { log.push('cancel'); },
      savePlace: (hit) => { log.push(`save ${hit.x} ${hit.y} ${hit.z}`); },
      camera: () => ({ x: 0, y: 80, z: 0 }),
    };
    const state = { on: true, band: bandSet(10, 41), radius: 176 };
    return { log, tab, state, option: { tab, xray: () => state } satisfies NonNullable<MapOverlayOptions['caves']> };
  }

  test('the world\'s map mounts the tool with the page\'s cave deps and pushes the page\'s X-ray state into it at the mount', async () => {
    const c = caves();
    const { overlay } = setup({ caves: c.option });
    // Before the mount there is no tool: the change is not kept (the mount reads the page's state).
    overlay.setXray(false, XRAY_ALL, 160);
    expect(tools()).toHaveLength(0);
    const t = await openMounted(overlay);
    // The page's deps, "Save as place" wrapped (below).
    const given = t.deps.caves!;
    expect([given.onXray, given.onColorMode, given.onBand, given.find, given.cancelFind, given.camera]).toEqual([c.tab.onXray, c.tab.onColorMode, c.tab.onBand, c.tab.find, c.tab.cancelFind, c.tab.camera]);
    expect(t.calls.xray).toEqual([[true, bandSet(10, 41), 176]]);
    // Every later change of the page's X-ray reaches the tab, shown or hidden.
    overlay.setXray(false, XRAY_ALL, 176);
    overlay.close();
    overlay.setXray(true, bandSet(-64, -33), 240);
    expect(t.calls.xray).toEqual([[true, bandSet(10, 41), 176], [false, XRAY_ALL, 176], [true, bandSet(-64, -33), 240]]);
    // Reopening does not push again (the tab already holds the page's state).
    overlay.open();
    expect(t.calls.xray).toHaveLength(3);
    overlay.dispose();
    overlay.setXray(false, XRAY_ALL, 176);
    expect(t.calls.xray).toHaveLength(3);
    expect(c.log).toEqual([]);
  });

  test('"Save as place" saves through the page\'s, then closes a full-screen map (the place dialog would be under it), as "+ Add at the pin"; split keeps it (Task 44)', async () => {
    for (const mode of ['full', 'split'] as const) {
      const c = caves();
      const s = setup({ mode, caves: c.option });
      const t = await openMounted(s.overlay);
      expect(s.overlay.mode).toBe(mode);
      t.deps.caves!.savePlace!({ x: 1, y: 2, z: 3, yaw: 90 });
      expect(c.log, mode).toEqual(['save 1 2 3']);
      expect(s.overlay.shown, mode).toBe(mode === 'split');
      s.overlay.dispose();
    }
  });

  test('an unsaved world\'s tab has no "Save as place": the overlay passes null on', async () => {
    const c = caves();
    const { overlay } = setup({ caves: { ...c.option, tab: { ...c.tab, savePlace: null } } });
    const t = await openMounted(overlay);
    expect(t.deps.caves!.savePlace).toBeNull();
    overlay.dispose();
  });

  test('without caves the tool gets none and the mount pushes nothing; a later change still reaches the tool, which has no tab to set', async () => {
    const { overlay } = setup();
    const t = await openMounted(overlay);
    expect(t.deps.caves).toBeNull();
    expect(t.calls.xray).toEqual([]);
    overlay.setXray(true, XRAY_ALL, 176);
    expect(t.calls.xray).toEqual([[true, XRAY_ALL, 176]]);
    overlay.dispose();
  });
});
