import {
  Color, PerspectiveCamera, Scene, SRGBColorSpace, WebGLRenderer, type BufferGeometry, type Camera, type Material, type Mesh,
  type Object3D, type RenderItem,
} from 'three';
import { HEIGHT, MIN_Y } from '../core/constants';
import { MEDIUM } from '../core/params/graphicsPresets';
import { OPENING_T } from '../daynight/dayNight';
import { flatTiles, type PaintedTiles } from '../textures/paint';
import { createClimateMap } from './climateMap';
import type { CaveCuller } from './culling/caveCulling';
import { firstOrigin, type FloatingOrigin } from './floatingOrigin';
import type { FrameState } from './frameState';
import type { RevealManager } from './reveal';
import {
  createGhost, createGhostFluidsPlaceholder, createGhostPlaceholder, createReplacedOverlay, type Ghost, type GhostBuild,
  type ReplacedOverlay,
} from './ghost';
import { createMaterialSystem, type MaterialSystem } from './materials/index';
import { createSectionRenderer, type SectionRenderer, type SectionRendererKind } from './sectionRenderer';
import { GHOST_CYAN, SELECTION_YELLOW, createSelection, createVolumeBox, type Selection, type VolumeBox } from './selection';
import { createSky } from './sky';
import { createTileArray, uploadTiles } from './tileArray';
import { createTintTexture, type TintTexture } from './tintTexture';

/**
 * The world renderer (SP4a spec §6.1): a `WebGLRenderer` with SP0's defaults (antialias off, pixel ratio
 * min(dpr, pixelRatioCap), output sRGB), a perspective camera (near 0.1, far (RD + 2)·16·1.5), and a scene holding the
 * section renderer's regions (§6.2) and the sky dome (§6.5). SP5a (spec §3.5): the block outline (`selection.ts`) and
 * the near plane per mode (0.05 walking, 0.1 flying). It builds the tile array (flat colours until `setTiles`), the
 * material system and the section renderer itself, because the page (`ui`) may not touch `render/materials/`. It
 * replaces SP0's sky page.
 * SP4b (spec §4.5, §5): the far plane follows a live render distance, the warm-up draws every region unculled, the
 * first floating origin is the snapped spawn, the GPU timer drops every query in flight on a disjoint, and the canvas
 * names its section renderer (`data-renderer`). SP5c (spec §6.1, §6.2, §6.4): the selection tool's two volume boxes,
 * the selection's and the ghost's, each a depth-tested line and a line dimmed through terrain drawn after the water, and
 * the ghost (`ghost.ts`) with its fluids (SP7e spec §13), translucent and depth-tested, drawn after the water and
 * before the dimmed lines.
 *
 * Pass order (master §4.5): opaque (front side, front to back), the sky dome, cutout (double side, alpha test), then
 * translucent (blended, back to front). The first three share three's opaque list, ordered by `opaquePassSort`; the
 * water is in three's transparent list, which draws after it. SP6a (spec §5.2, §5.3): the X-ray pass (additive, in the
 * transparent list at `XRAY_ORDER`) draws alone while the X-ray is on: the terrain and water passes collapse, the sky
 * dome is hidden and the clear colour is `XRAY_CLEAR` (`createXrayControl`).
 * SP6b (spec §8.2): each frame gives the section renderer's cave culler the camera's world position and a 0.5 ms slice
 * of its walk (`createCullStep`) before drawing; the render distance sets its range (`applyRenderDistance`), and `warmUp`
 * holds it so everything draws. The last frame's culled sections and the walk's and the filter's main-thread ms
 * (`culledSections`, `cullMainMs`; spec §8.5, §12.6: L13's figures) are read per frame, as `toolDrawCalls` is.
 */

/** The camera's near plane walking and flying, in blocks (SP5a spec §3.5; flying as SP4a spec §6.1). */
export const NEAR_WALK = 0.05;
export const NEAR_FLY = 0.1;

/** The camera's far plane for render distance `rd`: (rd + 2)·16·1.5 blocks (spec §6.1). */
export function cameraFar(rd: number): number {
  return (rd + 2) * 16 * 1.5;
}

/**
 * Moves the camera's far plane to render distance `rd` (`cameraFar`) and updates its projection (SP4b spec §5); with
 * `culler`, its range follows (SP6b spec §8.2: a column within RD of the walk's centre is walked).
 */
export function applyRenderDistance(camera: PerspectiveCamera, rd: number, culler?: Pick<CaveCuller, 'setRadius'>): void {
  camera.far = cameraFar(rd);
  camera.updateProjectionMatrix();
  culler?.setRadius(rd);
}

/**
 * The cave culler's clock: one closure made once (no allocation per frame); `performance.now` passed unbound throws
 * ("Illegal invocation") when the walk's slice polls it.
 */
const NOW = (): number => performance.now();
/** The walk's slice per frame, ms (SP6b spec §8.2: lowered from the master's 1.5 for `live`'s main-thread p95). */
export const CULL_SLICE_MS = 0.5;

/**
 * The reveal manager's step in the frame (SP7b spec §4.5, D22): `m.step(stepS, x, z)` at the camera's world position, the
 * floating origin plus `camera.position`, floored to its block (the manager reads only the camera's column, and an
 * integer crosses the call unboxed where a fresh double would be boxed every frame: SP4b D25's boxing budget); nothing
 * when there is no manager.
 */
export function stepReveal(
  m: Pick<RevealManager, 'step'> | null,
  stepS: number,
  origin: { readonly x: number; readonly z: number },
  camera: { readonly position: { readonly x: number; readonly z: number } },
): void {
  if (m !== null) m.step(stepS, Math.floor(origin.x + camera.position.x), Math.floor(origin.z + camera.position.z));
}

/**
 * The frame step's cave culling (SP6b spec §8.2), made once: each call gives `culler` the camera's world position (the
 * floating origin plus `camera.position`), then one slice of its walk, `CULL_SLICE_MS` on `clock` (`performance.now` by
 * default; a test passes its own), with no pop limit. The frame calls it before the draw, so the batches' filter reads
 * this frame's state. `setCamera` is called only when the position moved (a repeat changes nothing in the culler), so a
 * frame at rest passes it no fresh double, which V8 would box (SP4b D25's boxing budget).
 */
export function createCullStep(
  culler: Pick<CaveCuller, 'setCamera' | 'frame'>,
  origin: Pick<FloatingOrigin, 'x' | 'y' | 'z'>,
  camera: Pick<Camera, 'position'>,
  clock: () => number = NOW,
): () => void {
  // The last position given, in a typed array: a double kept in a closure would be boxed on each write.
  const last = new Float64Array([Number.NaN, Number.NaN, Number.NaN]);
  return () => {
    const p = camera.position;
    const x = origin.x + p.x;
    const y = origin.y + p.y;
    const z = origin.z + p.z;
    if (x !== last[0] || y !== last[1] || z !== last[2]) {
      last[0] = x;
      last[1] = y;
      last[2] = z;
      culler.setCamera(x, y, z);
    }
    culler.frame(clock(), Number.POSITIVE_INFINITY, clock, CULL_SLICE_MS);
  };
}

/** Moves the camera's near plane to `near` blocks and updates its projection (SP5a spec §3.5). */
export function applyNear(camera: PerspectiveCamera, near: number): void {
  camera.near = near;
  camera.updateProjectionMatrix();
}

/**
 * Fits the view to a `w` × `h` host at device pixel ratio `dpr` (Review Focus 4): the camera's aspect and projection,
 * the pixel ratio min(dpr, cap), then the drawing-buffer size. A collapsed host counts as 1 × 1.
 */
export function applyViewport(
  camera: PerspectiveCamera,
  w: number,
  h: number,
  dpr: number,
  cap: number,
  setSize: (w: number, h: number) => void,
  setPixelRatio: (r: number) => void,
): void {
  const width = Math.max(1, w);
  const height = Math.max(1, h);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  setPixelRatio(Math.min(dpr, cap));
  setSize(width, height);
}

/**
 * Where the cutout pass sits in the opaque list: after the opaque sections (0) and the sky (`SKY_RENDER_ORDER`), before
 * the block outline (`OUTLINE_ORDER` 3, SP5a spec §3.5).
 */
const CUTOUT_ORDER = 2;

/**
 * The opaque list's order (spec §6.1): by three's group order, then by pass (the cutout material at `CUTOUT_ORDER`,
 * everything else at its `renderOrder`: the opaque sections 0, the sky 1, the block outline 3), then front to back.
 * three's default sorts by material before depth, which would draw cutout before the sky.
 */
export function opaquePassSort(m: Pick<MaterialSystem, 'terrainCutout'>): (a: RenderItem, b: RenderItem) => number {
  const order = (i: RenderItem): number => (i.material === m.terrainCutout ? CUTOUT_ORDER : i.renderOrder);
  return (a, b) => a.groupOrder - b.groupOrder || order(a) - order(b) || a.z - b.z || a.id - b.id;
}

/** GPU time per frame through `EXT_disjoint_timer_query_webgl2`. */
export interface GpuTimer {
  /** Starts a time query; a no-op while one is open or too many are pending. */
  begin(): void;
  /** Ends the open query. */
  end(): void;
  /** The GPU ms of the newest frame whose query finished since the last poll; null when none did (or it was disjoint). */
  poll(): number | null;
  /** The draws timed so far: `begin`'s calls, a skipped one included; the newest draw is `draws() − 1`. */
  draws(): number;
  /**
   * Hands every query finished since the last poll or drain to `sink`, oldest first, with the draw it timed (`draws() − 1`
   * at its `begin`), so a sample is attributed to its own frame and not to the later frame that read it (the bench's
   * per-frame GPU ms, SP4b spec §8.4); a disjoint hands nothing over and drops every pending query, as `poll`.
   */
  drain(sink: (draw: number, ms: number) => void): void;
}

export interface WorldRenderer {
  readonly renderer: WebGLRenderer;
  readonly camera: PerspectiveCamera;
  /**
   * The floating origin (spec §6.8), first at the snapped spawn (`WorldRendererOptions.originAt`, SP4b spec §3.4); the
   * page calls `update` and, on true, `sections.setOrigin`.
   */
  readonly origin: FloatingOrigin;
  readonly sections: SectionRenderer;
  /**
   * Compiles every material behind the loading screen (`renderer.compileAsync`, spec §6.4, §8.4), for every built
   * section whether revealed or not: three compiles only visible objects, and a `BatchedMesh` or region mesh needs its
   * own program variant, so the sections are counted visible for the compile's synchronous walk. A pass with no built
   * section is compiled on a stand-in of the section renderer's kind (`compileScene`, rulings R11). The hidden outline
   * and the two hidden volume boxes are counted visible too, with hidden one-cell placeholders of the ghost and of
   * its fluids and the hidden replaced-cell overlay (`compileWorldScene`), so the first Ctrl+V links no program.
   */
  compile(): Promise<void>;
  /**
   * Steps the reveal manager (`setReveal`; SP7b spec §4.5) with the state's `stepS`, sorts the translucent regions from
   * the camera, writes the frame uniforms and renders (inside the GPU timer).
   */
  frame(state: FrameState): void;
  /**
   * The reveal manager the frame steps (SP7b spec §4.5, D22): once per `frame`, after the cave culler's step and before
   * `sortTranslucent`, with the state's `stepS` at the camera's world position; null steps none. `warmUp` steps none.
   */
  setReveal(m: RevealManager | null): void;
  /**
   * One frame behind the opaque loading overlay (spec §8.4 step 5's three frames): as `frame`, with every built section
   * drawn whether revealed or not and every region unculled (three uploads only what passes culling, SP4b spec §4.5),
   * so its buffers reach the GPU before the reveal; the sections stay hidden and culling is restored after it. The cave
   * culler is held through it (`drawAll`, no walk; SP6b spec §8.2, ruling P45), and stays held while reveals are.
   */
  warmUp(state: FrameState): void;
  /**
   * The live render distance's far plane: `camera.far = cameraFar(rd)`, projection updated (SP4b spec §5); the cave
   * culler's range follows (SP6b spec §8.2).
   */
  setRenderDistance(rd: number): void;
  /**
   * Shows the block outline around x0 … x1, y0 … y1, z0 … z1, relative to the floating origin (scene coordinates),
   * enlarged by 0.002 (SP5a spec §3.5).
   */
  setOutline(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): void;
  /** Hides the block outline: no target, the pointer free, paused, or no HUD. */
  hideOutline(): void;
  /**
   * Shows the selection's volume box around x0 … x1, y0 … y1, z0 … z1 in `colour`, relative to the floating origin (scene
   * coordinates, as `setOutline`), seen dimmed through terrain (SP5c spec §6.1, D3). Allocates nothing.
   */
  setSelectionBox(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, colour: number): void;
  /** Hides the selection's volume box: the tool off, no corner, or paused. */
  hideSelectionBox(): void;
  /** Shows the ghost's volume box, as `setSelectionBox` (SP5c spec §6.1, D11). */
  setGhostBox(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, colour: number): void;
  /** Hides the ghost's volume box. */
  hideGhostBox(): void;
  /**
   * Starts the ghost's build from the W × H × D clipboard (`state << 8 | fluid`, index `(y · d + z) · w + x`, unturned);
   * hides the ghost until `placeGhost` (SP5c spec §6.2, D25).
   */
  setGhost(w: number, h: number, d: number, values: Uint32Array): void;
  /** One slice of the ghost's build on `performance.now` (nothing once built); the page calls it once per rendered frame. */
  ghostStep(): void;
  /**
   * Places the ghost with its box's minimum corner at (x0, y0, z0), relative to the floating origin (scene coordinates,
   * as `setOutline`), turned q quarter turns: its matrix and the `ghostTurns` uniform only; allocates nothing.
   */
  placeGhost(x0: number, y0: number, z0: number, q: number): void;
  /** Hides the ghost: the paste ended, no aim, or paused. */
  hideGhost(): void;
  /** The ghost's build: `'tooMany'` shows its box only (D11). */
  ghostBuild(): GhostBuild;
  /** The ghost build's last slice in ms (L12's `ghostSliceMaxMs`, spec §10.4). */
  ghostSliceMs(): number;
  /**
   * The selection tool's objects drawn in the last `frame` (`toolDrawCallsOf`): the two volume boxes (two lines each),
   * the ghost, its fluids and the replaced-cell overlay, at most 7 (SP5c spec §6.4, SP7e spec §13; L12's
   * `toolDrawCallsMax`, SP5c spec §10.4).
   */
  toolDrawCalls(): number;
  /**
   * The X-ray pass's objects drawn in the last `frame` (`createXrayDrawCounter`): its region objects that three passed
   * to its render call (culled ones not). While the X-ray is off RegionBatch's are passed and draw nothing (a zero
   * multi-draw count) and RegionMesh's are invisible, so none is passed (`SectionRenderer.setXray`, Task 52c). L14's
   * `xrayDrawCallsMax` (SP6a spec §10.6), read per frame as `toolDrawCalls` is.
   */
  xrayDrawCalls(): number;
  /**
   * The vertex bytes of the X-ray objects drawn in the last `frame`: each one's position and data arrays, the
   * reservation and its growths included (SP6a spec §5.1, §10.6: L14's `xrayVertexBytes`).
   */
  xrayVertexBytes(): number;
  /**
   * The sections cave culling left undrawn in the last `frame`, one per section and pass of passes 0-2
   * (`SectionRenderer.culledSections`; SP6b spec §12.6: L13's culled sections, L14's `xrayCulledSections`), read per frame
   * as `toolDrawCalls` is.
   */
  culledSections(): number;
  /**
   * The cave culling's main-thread ms in the last `frame` (SP6b spec §8.5: L13's `cullMainMeanMs`, `cullMainMaxMs`): its
   * walk's slice (`createCullStep`) and the section renderer's filter (`cullFilterMs`), both on `performance.now`; 0
   * walk ms after a `warmUp`.
   */
  cullMainMs(): number;
  /**
   * Shows the blocks a paste would replace (SP5c spec §6.3, D11): the first `count` (at most `REPLACED_MAX`) cells of
   * `cells`, x, y, z offset triples from (x0, y0, z0), relative to the floating origin (scene coordinates, as
   * `setOutline`), as red cubes seen through terrain; `count` 0 hides them. Writes the drawn matrices in place.
   */
  setReplaced(x0: number, y0: number, z0: number, cells: Int32Array, count: number): void;
  /** Hides the replaced cells: the ghost moved, hidden or ended, or paused. */
  hideReplaced(): void;
  /** The near plane: `NEAR_WALK` walking, `NEAR_FLY` flying (`applyNear`, SP5a spec §3.5). */
  setNear(near: number): void;
  /**
   * The X-ray on or off (SP6a spec §5.3): the `xrayOn` uniform, the sky dome hidden and the clear colour `XRAY_CLEAR`
   * while on (there are no clouds before SP11); allocates nothing (`createXrayControl`).
   */
  setXray(on: boolean): void;
  /** The X-ray's depth band, world y `yMin` … `yMax` (its two uniforms only; SP6a spec §5.3). */
  setXrayBand(yMin: number, yMax: number): void;
  /**
   * The X-ray's colour mode (SP6b spec §7.2, §7.3): its walls by cave type (0) or by cave biome (1); one uniform, no
   * remesh, allocates nothing (`XrayControl.setColorMode`).
   */
  setXrayColorMode(mode: 0 | 1): void;
  /**
   * The water tier (SP7a spec §7, D28): Fast (0) or Fancy (1); the materials' one uniform, no remesh or relink, allocates
   * nothing (`MaterialSystem.setWaterTier`).
   */
  setWaterTier(tier: 0 | 1): void;
  /**
   * Draws `t` instead of the flat colours (SP8a spec §4.4), before `compile`: uploads its array, gives it to the
   * materials, then frees the old one. When it throws, the array in use stays.
   */
  setTiles(t: PaintedTiles): void;
  /** The painted array's anisotropy as WebGL reads it back (`uploadTiles`); null before `setTiles`. */
  readonly tileAnisotropy: number | null;
  /** The tint texture the terrain reads (SP8a spec §4.5); the page's column listener writes it (`createTintListener`). */
  readonly tint: TintTexture;
  /**
   * Follows the host's size now (aspect, pixel ratio, drawing buffer; `applyViewport`), as the ResizeObserver does a
   * frame later: the map's mode B calls it at the switch, then `frame`, so the painted frame is drawn (SP4c spec §2.2).
   */
  resize(): void;
  /** The GPU memory estimate's parts in bytes (SP4b spec §8.4), written into `out`. */
  gpuEstimate(out: GpuEstimate): GpuEstimate;
  /** The last frame's draw calls and triangles. */
  info(): { calls: number; triangles: number };
  /** The GPU timer, or null without `EXT_disjoint_timer_query_webgl2`; `frame` begins and ends it itself. */
  gpuTimer(): GpuTimer | null;
  /** Calls `fn` on `webglcontextlost`. */
  onContextLost(fn: () => void): void;
  dispose(): void;
}

export interface WorldRendererOptions {
  readonly kind: SectionRendererKind;
  /** Vertical field of view, degrees. */
  readonly fov: number;
  /** Render distance in columns: sets the far plane until `setRenderDistance`. */
  readonly rd: number;
  /** The spawn (or `?at`), in blocks: the first floating origin is it snapped (`firstOrigin`, SP4b spec §3.4). */
  readonly originAt: { readonly x: number; readonly z: number };
  readonly pixelRatioCap: number;
  readonly ao: boolean;
  readonly smoothLight: boolean;
  /** The lightmap's brightness until the first `frame` (spec §6.7). */
  readonly brightness: number;
  /** Whether WebGL runs on a software rasteriser: the painted tiles then keep anisotropy 1 (`uploadTiles`). */
  readonly softwareRenderer: boolean;
}

interface TimerQueryExt {
  readonly TIME_ELAPSED_EXT: number;
  readonly GPU_DISJOINT_EXT: number;
}

/** Queries waiting for their result before `begin` skips a frame. */
const MAX_PENDING_QUERIES = 8;

/**
 * GPU time per frame through `EXT_disjoint_timer_query_webgl2`, or null without it. A disjoint event invalidates every
 * query in flight: `poll` then deletes every pending query, finished or not, and returns null (SP4b spec §4.5).
 */
export function createGpuTimer(gl: WebGL2RenderingContext): (GpuTimer & { dispose(): void }) | null {
  const ext = gl.getExtension('EXT_disjoint_timer_query_webgl2') as TimerQueryExt | null;
  if (ext === null) return null;
  let open: WebGLQuery | null = null;
  // The open query's draw, then each pending query's (parallel to `pending`).
  let openDraw = 0;
  let draws = 0;
  const pending: WebGLQuery[] = [];
  const pendingDraws: number[] = [];
  // The newest finished sample of a `poll` (a typed array: a closure double would be boxed on each write).
  const latest = new Float64Array(1);
  const keepLatest = (_draw: number, ms: number): void => { latest[0] = ms; };
  /** Hands the finished queries to `sink` in order; false on a disjoint (every pending query dropped). */
  const take = (sink: (draw: number, ms: number) => void): boolean => {
    // The finished queries first, then the disjoint flag (the extension's order): an event landing between the two
    // reads is then seen before any of those results is used (final review REN-2).
    let ready = 0;
    while (ready < pending.length && (gl.getQueryParameter(pending[ready]!, gl.QUERY_RESULT_AVAILABLE) as boolean)) ready++;
    // A disjoint event (a clock change, a context switch) invalidates every query in flight, finished or not: an
    // unfinished one kept would report a meaningless time on a later poll.
    if (gl.getParameter(ext.GPU_DISJOINT_EXT) as boolean) {
      for (let i = 0; i < pending.length; i++) gl.deleteQuery(pending[i]!);
      pending.length = 0;
      pendingDraws.length = 0;
      return false;
    }
    for (; ready > 0; ready--) {
      const q = pending[0]!;
      const ms = (gl.getQueryParameter(q, gl.QUERY_RESULT) as number) / 1e6;
      gl.deleteQuery(q);
      pending.shift();
      sink(pendingDraws.shift()!, ms);
    }
    return true;
  };
  return {
    begin() {
      const draw = draws++;
      if (open !== null || pending.length >= MAX_PENDING_QUERIES) return;
      open = gl.createQuery();
      openDraw = draw;
      if (open !== null) gl.beginQuery(ext.TIME_ELAPSED_EXT, open);
    },
    end() {
      if (open === null) return;
      gl.endQuery(ext.TIME_ELAPSED_EXT);
      pending.push(open);
      pendingDraws.push(openDraw);
      open = null;
    },
    poll() {
      latest[0] = Number.NaN;
      if (!take(keepLatest)) return null;
      return Number.isNaN(latest[0]!) ? null : latest[0]!;
    },
    draws: () => draws,
    drain(sink) {
      take(sink);
    },
    dispose() {
      if (open !== null) {
        gl.endQuery(ext.TIME_ELAPSED_EXT);
        gl.deleteQuery(open);
        open = null;
      }
      for (const q of pending) gl.deleteQuery(q);
      pending.length = 0;
      pendingDraws.length = 0;
    },
  };
}

/**
 * Runs `fn` with every hidden object under `root` counted visible, then hides them again, also after a throw: three
 * compiles and draws only visible objects (`compile`, `warmUp`).
 */
export function withSectionsShown<T>(root: Object3D, fn: () => T): T {
  const hidden: Object3D[] = [];
  root.traverse((o) => {
    if (!o.visible) {
      hidden.push(o);
      o.visible = true;
    }
  });
  try {
    return fn();
  } finally {
    for (const o of hidden) o.visible = false;
  }
}

/**
 * The load's compile (SP4a spec §6.4, §8.4; rulings R11): adds the section renderer's stand-ins (`addStandIns`, one
 * hidden triangle of its own object kind per pass with no region object yet), runs `compileAsync` over the scene with
 * every hidden object counted visible (`withSectionsShown`), waits for the programs, then removes the stand-ins, also
 * after a throw. So every pass's program is linked behind the loading screen, built or not: the first water or glass
 * met in flight would otherwise link its program in that frame (about 170 ms on the Iris Xe with a cold driver cache).
 */
export async function compileScene(
  r: { compileAsync(scene: Object3D, camera: Camera): Promise<unknown> },
  scene: Object3D,
  camera: Camera,
  sections: Pick<SectionRenderer, 'root' | 'addStandIns'>,
): Promise<void> {
  const dropStandIns = sections.addStandIns();
  try {
    // compileAsync walks the scene synchronously (`compile`), then only waits for the programs.
    await withSectionsShown(sections.root, () => r.compileAsync(scene, camera));
  } finally {
    dropStandIns();
  }
}

/**
 * Runs `fn` with frustum culling off on every region object under `root` (each `Mesh`, a `BatchedMesh` included), then
 * restores each object's own flag, also after a throw (SP4b spec §4.5): three uploads an object's buffers only when it
 * passes culling (r186 `WebGLRenderer.js:1913-1915`), so the warm-up draws every region. A region the section renderer
 * keeps unculled for its pending upload (§3.9) stays so.
 */
export function withRegionsUnculled<T>(root: Object3D, fn: () => T): T {
  const culled: Object3D[] = [];
  root.traverse((o) => {
    if ((o as Partial<Mesh>).isMesh === true && o.frustumCulled) {
      culled.push(o);
      o.frustumCulled = false;
    }
  });
  try {
    return fn();
  } finally {
    for (const o of culled) o.frustumCulled = true;
  }
}

/** The GPU memory estimate's parts, in bytes (SP4b spec §8.4); `gpuMB` is their sum / 2^20. */
export interface GpuEstimate {
  /** `SectionRenderer.gpuBytes()`. */
  sectionsBytes: number;
  /** The sky geometry's attribute and index arrays. */
  skyBytes: number;
  /** The textures' bytes (`GpuEstimateParts.textures`): the tile array, every mip level included, the tint texture and the two colour maps. */
  textureBytes: number;
  /** The lightmap's data. */
  lightmapBytes: number;
  /** The drawing buffer: canvas width × height × (4 colour + 4 depth-stencil). */
  drawingBufferBytes: number;
}

interface ByteSized {
  readonly array: { readonly byteLength: number };
}

/** The objects `gpuEstimateOf` sizes: structural views of the renderer's own (a test passes fakes). */
export interface GpuEstimateParts {
  readonly sections: { gpuBytes(): number };
  readonly sky: { readonly attributes: Readonly<Record<string, ByteSized>>; readonly index: ByteSized | null };
  /** The bytes of the textures in use now, the lightmap apart. */
  readonly textures: () => number;
  readonly lightmap: { readonly image: { readonly data: { readonly byteLength: number } | null } };
  readonly canvas: { readonly width: number; readonly height: number };
}

/** Each part of the GPU estimate from its object's own sizes (SP4b spec §8.4), written into `out`. */
export function gpuEstimateOf(parts: GpuEstimateParts, out: GpuEstimate): GpuEstimate {
  out.sectionsBytes = parts.sections.gpuBytes();
  let sky = parts.sky.index?.array.byteLength ?? 0;
  for (const name in parts.sky.attributes) sky += parts.sky.attributes[name]!.array.byteLength;
  out.skyBytes = sky;
  out.textureBytes = parts.textures();
  out.lightmapBytes = parts.lightmap.image.data?.byteLength ?? 0;
  out.drawingBufferBytes = parts.canvas.width * parts.canvas.height * 8;
  return out;
}

/**
 * Releases three's renderer and its WebGL context, then detaches the canvas. `dispose()` alone frees three's resources
 * but keeps the context, and browsers cap live contexts at about 16 (final review B-M4).
 */
export function releaseGl(renderer: Pick<WebGLRenderer, 'dispose' | 'forceContextLoss'>, canvas: { remove(): void }): void {
  renderer.dispose();
  renderer.forceContextLoss();
  canvas.remove();
}

/**
 * The world's scene and the overlays the page drives: the block outline, the two volume boxes (SP5c spec §6.1), the
 * ghost (§6.2) and the replaced cells (§6.3).
 */
export interface WorldScene {
  readonly scene: Scene;
  /** The block outline (SP5a spec §3.5). */
  readonly outline: Selection;
  /** The selection's volume box (SP5c D3). */
  readonly selectionBox: VolumeBox;
  /** The ghost's volume box (SP5c D11). */
  readonly ghostBox: VolumeBox;
  /** The ghost (SP5c spec §6.2, D25), over the material system's ghost material. */
  readonly ghost: Ghost;
  /**
   * A one-cell placeholder of the ghost, out of the scene: `compileWorldScene` adds it, counted visible, for the
   * compile's walk only.
   */
  readonly ghostPlaceholder: Mesh;
  /** The same for the ghost's fluids (SP7e spec §13), its material its own. */
  readonly ghostFluidsPlaceholder: Mesh;
  /** The replaced-cell overlay (SP5c spec §6.3, D11). */
  readonly replaced: ReplacedOverlay;
  /**
   * Disposes the outline, the boxes, the ghost and the placeholders' geometries (the ghost material is the material
   * system's), the fluids' materials and the overlay.
   */
  dispose(): void;
}

/**
 * The scene: the sections, the sky, the outline, the two volume boxes, the ghost, its fluids and the replaced cells,
 * each overlay hidden until it is set.
 */
export function createWorldScene(sections: Pick<SectionRenderer, 'root'>, sky: Object3D, materials: MaterialSystem): WorldScene {
  const outline = createSelection();
  const selectionBox = createVolumeBox(SELECTION_YELLOW);
  const ghostBox = createVolumeBox(GHOST_CYAN);
  const ghost = createGhost(materials);
  const ghostPlaceholder = createGhostPlaceholder(materials);
  ghostPlaceholder.visible = false;
  const ghostFluidsPlaceholder = createGhostFluidsPlaceholder(materials);
  const replaced = createReplacedOverlay();
  const scene = new Scene();
  scene.add(sections.root);
  scene.add(sky);
  scene.add(outline.object, selectionBox.object, ghostBox.object, ghost.object, ghost.fluids, replaced.object);
  return {
    scene,
    outline,
    selectionBox,
    ghostBox,
    ghost,
    ghostPlaceholder,
    ghostFluidsPlaceholder,
    replaced,
    dispose() {
      outline.dispose();
      selectionBox.dispose();
      ghostBox.dispose();
      ghost.dispose();
      ghostPlaceholder.geometry.dispose();
      ghostFluidsPlaceholder.geometry.dispose();
      (ghostFluidsPlaceholder.material as Material).dispose();
      replaced.dispose();
    },
  };
}

/**
 * The selection tool's objects the scene draws now (SP5c spec §6.4): each shown volume box's two lines (depth-tested and
 * dimmed), the ghost when placed with a built geometry, its fluids when it has any (SP7e spec §13), and the
 * replaced-cell overlay when shown; the block outline is not the tool's. At most 7.
 */
export function toolDrawCallsOf(w: Pick<WorldScene, 'selectionBox' | 'ghostBox' | 'ghost' | 'replaced'>): number {
  let n = linesShown(w.selectionBox.object) + linesShown(w.ghostBox.object);
  if (w.ghost.object.visible) n++;
  if (w.ghost.fluids.visible) n++;
  if (w.replaced.object.visible && w.replaced.object.count > 0) n++;
  return n;
}

/** A volume box's lines drawn: none while it is hidden. Indexed, so the frame that counts them allocates nothing. */
function linesShown(box: Object3D): number {
  if (!box.visible) return 0;
  let n = 0;
  for (let i = 0; i < box.children.length; i++) if (box.children[i]!.visible) n++;
  return n;
}

/** Runs `fn` with each of `roots` and everything under it counted visible (`withSectionsShown` over each). */
function withAllShown<T>(roots: readonly Object3D[], fn: () => T, i = 0): T {
  return i === roots.length ? fn() : withSectionsShown(roots[i]!, () => withAllShown(roots, fn, i + 1));
}

/**
 * The load's compile over the world's scene (`compileScene`), with the hidden outline and both hidden volume boxes
 * counted visible for the compile's synchronous walk, so their programs link behind the loading screen too, not on the
 * first aimed frame or the first Q (SP5a spec §3.5, SP5c spec §6.1). The ghost's one-cell placeholder joins the scene
 * for the walk, counted visible, and leaves it after, also after a throw: the ghost itself is empty and hidden at load,
 * and its program (the ghost material on a plain `Mesh`) would otherwise link on the first Ctrl+V (SP5c spec §6.2). So
 * does the fluids' placeholder, whose program would otherwise link on the first paste with water (SP7e spec §13).
 * The hidden replaced-cell overlay is counted visible too: three's instancing variant of `MeshBasicMaterial` is new to
 * the page (§6.3).
 */
export async function compileWorldScene(
  r: { compileAsync(scene: Object3D, camera: Camera): Promise<unknown> },
  w: WorldScene,
  camera: Camera,
  sections: Pick<SectionRenderer, 'root' | 'addStandIns'>,
): Promise<void> {
  w.scene.add(w.ghostPlaceholder, w.ghostFluidsPlaceholder);
  try {
    const shown = [
      w.outline.object, w.selectionBox.object, w.ghostBox.object, w.ghostPlaceholder, w.ghostFluidsPlaceholder, w.replaced.object,
    ];
    await withAllShown(shown, () => compileScene(r, w.scene, camera, sections));
  } finally {
    w.scene.remove(w.ghostPlaceholder, w.ghostFluidsPlaceholder);
  }
}

/** The X-ray pass's draws since the last `reset` (`createXrayDrawCounter`). */
export interface XrayDrawCounter {
  /** A frame starts: nothing drawn yet. */
  reset(): void;
  /** The X-ray objects drawn since `reset`. */
  calls(): number;
  /** Their vertex arrays' bytes (position and data). */
  vertexBytes(): number;
}

/** A geometry's vertex arrays in bytes: the section renderers' position and data attributes. */
const vertexBytesOf = (g: BufferGeometry): number =>
  (g.getAttribute('position')?.array.byteLength ?? 0) + (g.getAttribute('data')?.array.byteLength ?? 0);

/**
 * Counts the X-ray pass's draws (SP6a spec §10.6, L14) through `material`'s `onBeforeRender`, which three's
 * `renderObject` calls once for each object it draws with it (after culling: a region object outside the frustum is
 * not counted): each draw adds one call and its geometry's vertex bytes. Allocates nothing per draw.
 */
export function createXrayDrawCounter(material: Material): XrayDrawCounter {
  // [calls, vertex bytes] in a typed array: a double kept in a closure would be boxed on a write.
  const state = new Float64Array(2);
  material.onBeforeRender = (_renderer, _scene, _camera, geometry) => {
    state[0]!++;
    state[1]! += vertexBytesOf(geometry);
  };
  return {
    reset() {
      state[0] = 0;
      state[1] = 0;
    },
    calls: () => state[0]!,
    vertexBytes: () => state[1]!,
  };
}

/** The X-ray's clear colour, sRGB (SP6a spec §5.3: a dark background behind the additive walls). */
export const XRAY_CLEAR = 0x0b0e14;

/** The X-ray's toggle, band and radius over the materials, the sky dome and the clear colour (SP6a spec §5.3). */
export interface XrayControl {
  /**
   * On: `xrayOn` 1, the sky dome hidden, the clear colour `XRAY_CLEAR` (the colour and alpha it replaces kept, read at
   * the switch from off). Off: `xrayOn` 0, the sky dome shown, that colour restored. The band and the radius are written
   * with it. Allocates nothing.
   */
  setXray(on: boolean): void;
  /** The band `yMin` … `yMax` (world y), kept across toggles; writes the two band uniforms only. */
  setXrayBand(yMin: number, yMax: number): void;
  /**
   * The colour mode (SP6b spec §7.2): the walls by kind (0) or by cave biome (1), kept across toggles; writes
   * `xrayColorMode` only (no remesh). Allocates nothing.
   */
  setColorMode(mode: 0 | 1): void;
  /**
   * The radius follows the fog end ((RD − 1)·16, which a live render distance moves), so the X-ray covers the render
   * distance; called once per frame after `setFrameUniforms`, it writes only when the fog end moved. Allocates nothing.
   */
  syncRadius(): void;
}

/**
 * The X-ray's control (SP6a spec §5.3) over `materials`' X-ray uniforms (the radius from their shared `fogEnd`), the
 * sky dome `sky`, the renderer's clear colour `clear` and the section renderer `sections` (its X-ray batches draw nothing
 * while off, Task 48 lever 4c): off, every depth (−64 … 319), until `setXray`.
 */
export function createXrayControl(
  materials: Pick<MaterialSystem, 'setXray' | 'setXrayColorMode' | 'xray'>,
  sky: Pick<Object3D, 'visible'>,
  clear: Pick<WebGLRenderer, 'getClearColor' | 'getClearAlpha' | 'setClearColor'>,
  sections: Pick<SectionRenderer, 'setXray'>,
): XrayControl {
  const fogEnd = materials.xray.uniforms['fogEnd']!;
  const xrayClear = new Color().setHex(XRAY_CLEAR, SRGBColorSpace);
  const saved = new Color();
  // [yMin, yMax, radius, the saved clear alpha] in a typed array: a double kept in a closure would be boxed on a write.
  const state = new Float64Array([MIN_Y, MIN_Y + HEIGHT - 1, fogEnd.value as number, 1]);
  let on = false;
  const write = (): void => materials.setXray(on, state[0]!, state[1]!, state[2]!);
  return {
    setXray(next) {
      if (next && !on) {
        clear.getClearColor(saved);
        state[3] = clear.getClearAlpha();
      }
      if (next !== on) clear.setClearColor(next ? xrayClear : saved, state[3]!);
      on = next;
      sky.visible = !next;
      sections.setXray(next);
      state[2] = fogEnd.value as number;
      write();
    },
    setXrayBand(yMin, yMax) {
      state[0] = yMin;
      state[1] = yMax;
      write();
    },
    setColorMode(mode) {
      materials.setXrayColorMode(mode);
    },
    syncRadius() {
      const end = fogEnd.value as number;
      if (end === state[2]) return;
      state[2] = end;
      write();
    },
  };
}

/** The world renderer in `host`, with the section renderer of `o.kind` over its own materials (spec §6.1). */
export function createWorldRenderer(host: HTMLElement, o: WorldRendererOptions): WorldRenderer {
  // The tile array in use: the flat colours until `setTiles`.
  let tiles = createTileArray(flatTiles());
  let tileAnisotropy: number | null = null;
  const tint = createTintTexture();
  const climate = createClimateMap();
  const materials = createMaterialSystem({ variant: o.kind, ao: o.ao, smoothLight: o.smoothLight }, tiles.texture, { tintMap: tint.texture, climateMap: climate.texture });
  let sections: SectionRenderer;
  try {
    sections = createSectionRenderer(o.kind, materials, NOW);
  } catch (e) {
    materials.dispose();
    tiles.dispose();
    tint.dispose();
    climate.dispose();
    throw e;
  }
  const sky = createSky(materials);
  const world = createWorldScene(sections, sky, materials);
  const { scene, outline: selection, selectionBox, ghostBox, ghost, replaced } = world;
  // The ghost build's clock, made once: `ghostStep` runs every rendered frame (SP4b D25).
  const clock = (): number => performance.now();
  // The first floating origin is the snapped spawn (SP4b spec §3.4), before anything is staged.
  const origin = firstOrigin(o.originAt);
  sections.setOrigin(origin.x, origin.y, origin.z);
  // Valid uniforms for `compile` and any frame before the page's first FrameState: the opening time and the load RD's fog.
  materials.setFrameUniforms({ t: OPENING_T, brightness: o.brightness, eyeSky: 15, rd: o.rd, fogBand: MEDIUM.fogBand, nightVision: 0, seconds: 0, eyeFluid: 0, stepS: 0 });

  const renderer = new WebGLRenderer({ antialias: false });
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.setOpaqueSort(opaquePassSort(materials));
  const canvas = renderer.domElement;
  // Which section renderer draws (the browser smoke asserts it, SP4b spec §8.6).
  canvas.dataset['renderer'] = o.kind;
  // The canvas fills the host in CSS pixels whatever the drawing-buffer size (`setSize` leaves the style alone), so a
  // pixel ratio under 1 scales the image up instead of shrinking the canvas.
  canvas.style.display = 'block';
  canvas.style.width = '100%';
  canvas.style.height = '100%';
  host.appendChild(canvas);
  const xray = createXrayControl(materials, sky, renderer, sections);
  // The X-ray objects each frame draws (`xrayDrawCalls`, `xrayVertexBytes`; L14, SP6a spec §10.6).
  const xrayDraws = createXrayDrawCounter(materials.xray);

  const camera = new PerspectiveCamera(o.fov, 1, NEAR_FLY, cameraFar(o.rd));
  // The load's RD reaches the cave culler too (SP6b spec §8.2), as `setRenderDistance` later.
  applyRenderDistance(camera, o.rd, sections.culler);
  const cull = createCullStep(sections.culler, origin, camera);
  // The last frame's walk slice, ms (`cullMainMs`), in a typed array: a double kept in a closure would be boxed on each
  // write.
  const cullWalkMs = new Float64Array(1);
  const timer = createGpuTimer(renderer.getContext() as WebGL2RenderingContext);

  const resize = (): void =>
    applyViewport(camera, host.clientWidth, host.clientHeight, window.devicePixelRatio, o.pixelRatioCap,
      (w, h) => renderer.setSize(w, h, false), (r) => renderer.setPixelRatio(r));
  const observer = new ResizeObserver(resize);
  observer.observe(host);
  // A move to a monitor with another devicePixelRatio: the query for the current ratio stops matching.
  let dprQuery: MediaQueryList | null = null;
  const onDprChange = (): void => {
    resize();
    watchDpr();
  };
  const watchDpr = (): void => {
    dprQuery?.removeEventListener('change', onDprChange);
    dprQuery = typeof window.matchMedia === 'function' ? window.matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`) : null;
    dprQuery?.addEventListener('change', onDprChange);
  };
  watchDpr();
  resize();

  // The tool's objects drawn by the last frame (`toolDrawCalls`, SP5c spec §10.4).
  let toolCalls = 0;
  // The reveal manager the frame steps (`setReveal`, SP7b spec §4.5).
  let reveal: Pick<RevealManager, 'step'> | null = null;
  const draw = (state: FrameState): void => {
    // The camera in scene coordinates, relative to the floating origin (ruling P17).
    sections.sortTranslucent(camera.position.x, camera.position.y, camera.position.z);
    materials.setFrameUniforms(state);
    materials.setOrigin(origin.x, origin.y, origin.z);
    xray.syncRadius();
    toolCalls = toolDrawCallsOf(world);
    xrayDraws.reset();
    timer?.begin();
    // Inside the timer, as when three sent it: the columns shown since the last draw, so none is drawn in another's colour.
    tint.upload(renderer);
    renderer.render(scene, camera);
    timer?.end();
  };

  // The GPU estimate's parts, made once: the bench reads the estimate every frame (SP4b spec §3.10, §8.4).
  const estimateParts: GpuEstimateParts = { sections, sky: sky.geometry, textures: () => tiles.bytes + tint.bytes + climate.bytes, lightmap: materials.lightmap.texture, canvas };

  const lostListeners: Array<() => void> = [];
  const onLost = (): void => {
    for (const fn of lostListeners) fn();
  };
  canvas.addEventListener('webglcontextlost', onLost);

  return {
    renderer,
    camera,
    origin,
    sections,
    async compile() {
      await compileWorldScene(renderer, world, camera, sections);
    },
    frame(state) {
      const t0 = NOW();
      cull();
      cullWalkMs[0] = NOW() - t0;
      stepReveal(reveal, state.stepS, origin, camera);
      draw(state);
    },
    setReveal(m) {
      reveal = m;
    },
    warmUp(state) {
      // Held, everything draws (SP6b spec §8.2, ruling P45); the hold stays while the reveals are held (the root hidden).
      cullWalkMs[0] = 0;
      sections.culler.setHold(true);
      try {
        withSectionsShown(sections.root, () => withRegionsUnculled(sections.root, () => draw(state)));
      } finally {
        sections.culler.setHold(!sections.root.visible);
      }
    },
    setRenderDistance(rd) {
      applyRenderDistance(camera, rd, sections.culler);
    },
    setOutline(x0, y0, z0, x1, y1, z1) {
      selection.set(x0, y0, z0, x1, y1, z1);
    },
    hideOutline() {
      selection.hide();
    },
    setSelectionBox(x0, y0, z0, x1, y1, z1, colour) {
      selectionBox.set(x0, y0, z0, x1, y1, z1, colour);
    },
    hideSelectionBox() {
      selectionBox.hide();
    },
    setGhostBox(x0, y0, z0, x1, y1, z1, colour) {
      ghostBox.set(x0, y0, z0, x1, y1, z1, colour);
    },
    hideGhostBox() {
      ghostBox.hide();
    },
    setGhost(w, h, d, values) {
      ghost.setClipboard(w, h, d, values);
    },
    ghostStep() {
      ghost.step(clock);
    },
    placeGhost(x0, y0, z0, q) {
      ghost.place(x0, y0, z0, q);
    },
    hideGhost() {
      ghost.hide();
    },
    ghostBuild() {
      return ghost.build;
    },
    ghostSliceMs() {
      return ghost.lastSliceMs;
    },
    toolDrawCalls() {
      return toolCalls;
    },
    xrayDrawCalls() {
      return xrayDraws.calls();
    },
    xrayVertexBytes() {
      return xrayDraws.vertexBytes();
    },
    culledSections() {
      return sections.culledSections();
    },
    cullMainMs() {
      return cullWalkMs[0]! + sections.cullFilterMs();
    },
    setReplaced(x0, y0, z0, cells, count) {
      replaced.set(x0, y0, z0, cells, count);
    },
    hideReplaced() {
      replaced.hide();
    },
    setNear(near) {
      applyNear(camera, near);
    },
    setXray(on) {
      xray.setXray(on);
    },
    setXrayBand(yMin, yMax) {
      xray.setXrayBand(yMin, yMax);
    },
    setXrayColorMode(mode) {
      xray.setColorMode(mode);
    },
    setWaterTier(tier) {
      materials.setWaterTier(tier);
    },
    setTiles(t) {
      const next = createTileArray(t);
      try {
        tileAnisotropy = uploadTiles(renderer, next, o.softwareRenderer);
      } catch (e) {
        next.dispose();
        throw e;
      }
      materials.setAlbedo(next.texture);
      tiles.dispose();
      tiles = next;
    },
    tint,
    get tileAnisotropy() {
      return tileAnisotropy;
    },
    resize,
    gpuEstimate(out) {
      return gpuEstimateOf(estimateParts, out);
    },
    info() {
      return { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles };
    },
    gpuTimer() {
      return timer;
    },
    onContextLost(fn) {
      lostListeners.push(fn);
    },
    dispose() {
      observer.disconnect();
      dprQuery?.removeEventListener('change', onDprChange);
      dprQuery = null;
      canvas.removeEventListener('webglcontextlost', onLost);
      lostListeners.length = 0;
      timer?.dispose();
      sections.dispose();
      scene.clear();
      world.dispose();
      sky.geometry.dispose();
      materials.dispose();
      tiles.dispose();
      tint.dispose();
      climate.dispose();
      // The context-lost listener is already removed, so the forced loss below reaches no handler.
      releaseGl(renderer, canvas);
    },
  };
}
