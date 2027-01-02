/**
 * The agents' Chrome cells of the GPU measurements (SP4a spec §1.2, §9.5; SP4b spec §8.3, §8.4, §8.7; SP4c spec §8.4,
 * §8.7; SP5b spec §6.2; not in CI): drives the spike page (`?spike=batch`), the flight route (`?flight=sp4a`), the
 * streaming bench (`?bench=medium`: SP4c's live legs, SP5a's edit, SP5b's save, SP5c's paste, SP6a's cave and X-ray legs,
 * SP7a's water segment, SP7b's reveal leg, SP7c's flood leg) or the
 * enter bench (`?bench=enter`, `runEnter`) in our own headful Chrome on a hardware GPU, or a review link's frames
 * (`--route link`, SP7f spec §10), reads the page's JSON over CDP and writes it into `docs/superpowers/specs/assets/sp8c1/`
 * (every route since SP8c1; SP4a's-SP8b1's files stay in `assets/sp4a/` … `assets/sp8b1/`). With `--shot` the
 * bench freezes at a review shot's moment and the tool saves a 1920 × 1080 PNG there instead (§8.7, amended while
 * planning: the shots need the GPU). A page cannot write files, which is why this tool exists; the Firefox cells are the
 * user's, by hand (the enter bench's `&auto=1` form).
 *
 * Run it with `npm run measure:chrome -- --route spike|flight|bench|enter|link [--gpu iris|rtx] [--workers 4]
 * [--renderer batch|mesh] [--shot <name>] [--skip-build] [--probe-only] [--ozone-platform x11] [--sim rd]
 * [--sound] [--legs <units>] [--link <path> --name <id> --rd 12|16]`. In order:
 * 1. it refuses without DISPLAY or WAYLAND_DISPLAY: headful only, since headless rAF is not tied to the display;
 * 2. it refuses when the 1-minute load average is above MEASURE_LOAD_MAX, printing `uptime` (a quiet machine);
 * 3. it reads the PRIME profile (`prime-select query`, never with an argument) and passes the GPU choice to Chrome as
 *    environment (`launchEnv`, ruling P6): nothing spawns prime-run; the RTX also gets ANGLE's Vulkan backend
 *    (`chromeArgs`, ruling P60); the flight and the bench run on a cold driver shader cache (`shaderCacheOf`, rulings
 *    R11), recorded as the JSON's `shaderCache`;
 * 4. it builds (unless --skip-build), starts its own `vite preview` on a free port (never 5183) and its own headful
 *    Chrome, fullscreen at 1920 × 1080 @ 1, with a fresh temporary profile and no SwiftShader flag; under the Wayland
 *    session that Chrome is a native Wayland client, or an XWayland one with `--ozone-platform x11` (the fallback,
 *    SP7b spec §1.3, recorded in the JSON's `ozonePlatform`);
 * 5. it probes the WebGL renderer and refuses unless it names the expected GPU (`gpuMatches`); it asks for the window
 *    fullscreen (`placeWindow`, ruling P59) and, except under native Wayland, refuses unless it is fullscreen on the
 *    panel eDP-1 at (0, 0) (`windowCheck`: a native Wayland client cannot place its window, so the compositor ignores
 *    CDP's left and top); it refuses unless the viewport is exactly 1920 × 1080 @ 1 (ruling P7); then it measures the
 *    display's frame pacing in the page (`PACE_PROBE`) and refuses unless the median interval is 4.165 ± 0.05 ms, the
 *    panel eDP-1 at 240 Hz (`paceProblem`, SP7b spec §1.3: the gate that proves the display); --probe-only stops here
 *    with exit 0;
 * 6. it records the page's console errors (ruling P8), navigates, and polls the route's result every second (15 min);
 *    every CDP call is bounded, and the poll fails fast when Chrome exits or the tab crashes (`pollResult`, `watchPage`);
 *    the enter route instead loads its setup page, six (a)/(b) pairs (their legs in `enterOrder`'s alternating order),
 *    a new world created from the start screen (`newWorldLeg`) and its end page, each a fresh page load polled for its
 *    own result, recording each pair load's machine telemetry
 *    (`machineTelemetry`; `runEnter`), and summarises them (`enterSummary`); a bench leg run (`--legs`, SP7d spec §6.2)
 *    loads one fresh page per unit (`unitRoutePath`) in the same tab, each polled for its own result (`runLegs`, which
 *    stops once the page or Chrome is lost); the link route opens the link with the test hook at the RD (`linkPath`),
 *    waits until its disc is filled at that `rd()`, a reveal has started and the reveals have ended (`waitLinkReady`,
 *    failing fast on a clamped RD or a failed page), then reads LINK_FRAMES requestAnimationFrame intervals
 *    (`linkFrames`: G1's snapped p95 and over33);
 * 7. it adds who measured, the load averages, the Chrome version, the window (warning when it left eDP-1), the viewport,
 *    the probe's display interval, the console errors and the cell's provenance (`cellProvenanceFor`, SP7d D21: the
 *    commit, the route's source fingerprints and the environment), writes the JSON pretty-printed and prints its path and
 *    summary (ruling P9), one helper building those fields for every JSON route (`toolFields`); a leg run writes one
 *    JSON of those fields, `selectedLegs` and each unit's page JSON under `units` (`bench-<gpu>-chrome-legs-<units>.json`,
 *    never a gated cell; one that loses its page writes what it had measured to `…-lost.json` and fails), with
 *    each unit's sentinel band verdict (`bandVerdicts`, SP7d spec §5.2: a unit out of band or
 *    in error re-run once, its first page under `firstRuns`), its own `displayIntervalMs` (`intervals`) and the units
 *    that erred twice (`errors`, the exit code 1); a link run writes `frames-<gpu>-chrome-<name>-rd<rd>.json`; for a shot it
 *    polls `__wiBench.shotReady` instead, refuses unless the canvas's `data-renderer` is the `--renderer`, and writes `Page.captureScreenshot`'s PNG;
 *    both then warn on the same end-of-run checks
 *    (`endOfRunWarnings`: the load after, the window, the viewport, the run's own `displayIntervalMs` or each unit's,
 *    the console; final review GOV-8);
 * 8. it stops only its own Chrome and preview, then removes the profile.
 *
 * Tools run under plain Node (type stripping), so this file imports no `src/` module.
 */
import { execFileSync, type ChildProcess } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { loadavg, tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { BENCH_UNIT_BANDS } from '../harness/benchUnitBands.ts';
import { BENCH_UNITS, cellProvenance, type BenchUnit, type CellProvenance } from '../harness/browserMap.ts';
import { buildImpactMap } from '../harness/impactMap.ts';
import { SENTINEL_BENCH_UNIT } from '../harness/sentinels.ts';
import { connect, freePort, ignoredLog, npmBuild, ROOT, running, sleep, startChrome, startPreview, stopStarted, type Cdp, type ChromeHandle } from './cdp.ts';

/** The tool refuses to start above this 1-minute load average (SP4a spec §9.5: a quiet machine). */
export const MEASURE_LOAD_MAX = 2;

/** The measured window (SP4a spec §1.2 item 2, §9.5). */
const SCREEN = { width: 1920, height: 1080, dpr: 1 } as const;
const POLL_MS = 1000;
/**
 * How long the result poll waits for the page's JSON: the bench script at every cap is 881 s (883 s of frame capacity at
 * 240 Hz, SP7b's LR and SP7d's re-posed L15 with its paste and quiet barrier included) plus the page's load, so 25 min
 * leaves about 10 min to spare (a tool timeout, not a gate; SP7b rulings R33 (6)).
 */
export const RESULT_TIMEOUT_MS = 25 * 60 * 1000;
/**
 * The longest any one CDP call may take. A send on a closed socket never settles (Node's WebSocket.send returns
 * silently once CLOSED) and a crashed tab never answers Runtime.evaluate, so an unbounded await would hang the tool.
 */
const CDP_CALL_TIMEOUT_MS = 30_000;
/** How long the fullscreen window may take to reach its size before the viewport check refuses. */
const VIEWPORT_SETTLE_MS = 5000;
/** How many times `placeWindow` runs its normal → (0, 0) 1920 × 1080 → fullscreen sequence before the tool refuses. */
export const PLACE_ATTEMPTS = 3;
/** The window's reads while it settles (at start-up, and after each sequence): every WINDOW_POLL_MS, WINDOW_READS times. */
const WINDOW_POLL_MS = 250;
const WINDOW_READS = 8;
/** The pause between two steps of the sequence, so the window manager applies each one before the next. */
const WINDOW_STEP_MS = 300;
/**
 * Where every route writes (SP8c1 spec §9: the bench with and without sound; SP8b1 spec §7 moved them to `assets/sp8b1/`
 * for the new generated world; SP8a spec §9 moved
 * them to `assets/sp8a/` for the painted blocks; SP7e spec §14 to `assets/sp7e/` for SP7e's; SP7f spec §10 to `assets/sp7f/` for SP7f's cells, the leg run and the link frames
 * included; SP7d spec §6.3 to `assets/sp7d/` for SP7d's cells, SP7c spec §12.3 to `assets/sp7c/`, SP7b spec §1.3 to
 * `assets/sp7b/` for SP7b's and the OS cells of Ubuntu 26.04). SP4a's-SP8b1's files stay in `assets/sp4a/`,
 * `assets/sp4b/`, `assets/sp4c/`, `assets/sp5a/`, `assets/sp5b/`, `assets/sp5c/`, `assets/sp6a/`, `assets/sp6b/`,
 * `assets/sp7a/`, `assets/sp7b/`, `assets/sp7c/`, `assets/sp7d/`, `assets/sp7f/`, `assets/sp7e/`, `assets/sp8a/` and `assets/sp8b1/`.
 */
export const ASSETS = 'docs/superpowers/specs/assets/sp8c1';

/**
 * The display's frame interval the cells are measured at (SP7b spec §1.3): the panel eDP-1 at 240 Hz, ± the tolerance.
 * Under native Wayland the tool cannot place its window, so this pacing is the proof of the display (HDMI-1 runs at
 * 143.6 Hz, about 6.96 ms).
 */
export const PACE_TARGET_MS = 4.165;
export const PACE_TOLERANCE_MS = 0.05;
/** The pre-run pacing probe (plan): this many requestAnimationFrame intervals, after PACE_WARMUP_FRAMES frames. */
export const PACE_FRAMES = 240;
export const PACE_WARMUP_FRAMES = 60;

/**
 * The bench's review shots (SP4b spec §8.7; SP4c spec §8.7's `apply-before`, `apply-mid`, `apply-after`, `teleport`;
 * SP5a spec §6.5's review scenes `build-day`, `build-night`, `walk-water`, `glass-water`), mirrored from
 * `src/ui/world/bench.ts`'s `BENCH_SHOTS` (a test pins them).
 */
export const SHOTS = [
  'fly96', 'fly384', 'rd12', 'rd8', 'rd12back', 'first', 'apply-before', 'apply-mid', 'apply-after', 'teleport',
  'build-day', 'build-night', 'walk-water', 'glass-water',
] as const;
export type Shot = (typeof SHOTS)[number];

export interface MeasureArgs {
  readonly route: 'spike' | 'flight' | 'bench' | 'enter' | 'link';
  readonly gpu: 'iris' | 'rtx';
  readonly workers: 4 | null;
  readonly skipBuild: boolean;
  readonly renderer: 'batch' | 'mesh' | null;
  readonly probeOnly: boolean;
  /** A review shot of the bench (SP4b spec §8.7), or null for the JSON. */
  readonly shot: Shot | null;
  /** `--ozone-platform x11`: Chrome on XWayland, the fallback when native Wayland pacing is unstable (SP7b spec §1.3). */
  readonly ozoneX11: boolean;
  /** `--sim rd` (SP7b spec §13.4): the bench's reveal manager at the RD (`&sim=rd`), the worst case, recorded once. */
  readonly simRd: boolean;
  /** `--sound` (SP8c1 spec §9): the bench with its sound made and asked for (`&sound=1`), in a muted Chrome. */
  readonly sound: boolean;
  /**
   * `--legs <unit>,<unit>` (SP7d spec §6.2, D10): the bench units run alone, one fresh page each, in `BENCH_UNITS` order
   * with the sentinel unit L0-L6 first; null for the whole script.
   */
  readonly legs: readonly BenchUnit[] | null;
  /** `--link <path>` (SP7f spec §10): the review link's page path (`/?…`) the link route opens; null on the others. */
  readonly link: string | null;
  /** `--name <id>`: the link's name in the frames file's name (letters, digits and `-`); null off the link route. */
  readonly name: string | null;
  /** `--rd 12|16`: the RD the link route opens the link at; null off the link route. */
  readonly rd: 12 | 16 | null;
}

/**
 * The command line. `--route` is required; `--gpu` defaults to the gate machine's Iris Xe (spec §9.5 writes it as
 * optional). `--workers` takes only 4 and only on the flight and bench routes, the cells with a `-w4` file name.
 * `--shot` belongs to the bench and needs `--renderer`, whose name the shot's file carries. The enter route measures
 * the probe's renderer, as `G1.enter` reads it, so it takes no `--renderer`. `--ozone-platform` takes only x11 (native
 * Wayland is Chrome's own choice under the Wayland session). `--sim` takes only rd and only on the bench route (SP7b spec
 * §13.4), whose file name then carries `-sim-rd`. `--sound` (SP8c1 spec §9) belongs to the bench route too, with `--legs`
 * as without, but not with `--shot`; its file name ends `-sound`. `--legs` (SP7d spec §6.2) takes bench units, comma-separated, each
 * once, on the bench route only and without `--shot`, `--sim` or `--workers`; they are kept in `BENCH_UNITS` order with
 * the sentinel unit (`SENTINEL_BENCH_UNIT`, L0-L6) added when absent. `--route link` (SP7f spec §10) needs `--link` (a page
 * path starting `/?`), `--name` and `--rd` 12 or 16, which no other route takes; it takes no `--workers`, `--renderer`,
 * `--shot`, `--sim` or `--legs` (it opens the link as it is, the RD aside).
 */
export function parseMeasureArgs(argv: readonly string[]): MeasureArgs {
  let route: MeasureArgs['route'] | null = null;
  let gpu: MeasureArgs['gpu'] = 'iris';
  let workers: MeasureArgs['workers'] = null;
  let skipBuild = false;
  let renderer: MeasureArgs['renderer'] = null;
  let probeOnly = false;
  let shot: MeasureArgs['shot'] = null;
  let ozoneX11 = false;
  let simRd = false;
  let sound = false;
  let legs: BenchUnit[] | null = null;
  let link: string | null = null;
  let name: string | null = null;
  let rd: MeasureArgs['rd'] = null;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    const value = (): string => {
      const v = argv[++i];
      if (v === undefined) throw new Error(`${a} needs a value`);
      return v;
    };
    if (a === '--route') {
      const v = value();
      if (v !== 'spike' && v !== 'flight' && v !== 'bench' && v !== 'enter' && v !== 'link') throw new Error(`--route must be spike, flight, bench, enter or link, not ${v}`);
      route = v;
    } else if (a === '--gpu') {
      const v = value();
      if (v !== 'iris' && v !== 'rtx') throw new Error(`--gpu must be iris or rtx, not ${v}`);
      gpu = v;
    } else if (a === '--workers') {
      const v = value();
      if (v !== '4') throw new Error(`--workers takes only 4, not ${v}`);
      workers = 4;
    } else if (a === '--renderer') {
      const v = value();
      if (v !== 'batch' && v !== 'mesh') throw new Error(`--renderer must be batch or mesh, not ${v}`);
      renderer = v;
    } else if (a === '--shot') {
      const v = value();
      const known = SHOTS.find((s) => s === v);
      if (known === undefined) throw new Error(`--shot must be one of ${SHOTS.join(', ')}, not ${v}`);
      shot = known;
    } else if (a === '--ozone-platform') {
      const v = value();
      if (v !== 'x11') throw new Error(`--ozone-platform takes only x11 (native Wayland is the default), not ${v}`);
      ozoneX11 = true;
    } else if (a === '--sim') {
      const v = value();
      if (v !== 'rd') throw new Error(`--sim takes only rd (the simulation distance at the RD), not ${v}`);
      simRd = true;
    } else if (a === '--sound') {
      sound = true;
    } else if (a === '--legs') {
      const given: BenchUnit[] = [];
      for (const u of value().split(',')) {
        const known = BENCH_UNITS.find((b) => b === u);
        if (known === undefined || given.includes(known)) throw new Error(`--legs takes units ${BENCH_UNITS.join(', ')}, not ${u}`);
        given.push(known);
      }
      if (!given.includes(SENTINEL_BENCH_UNIT)) given.push(SENTINEL_BENCH_UNIT);
      legs = BENCH_UNITS.filter((b) => given.includes(b));
    } else if (a === '--link') {
      const v = value();
      if (!v.startsWith('/?')) throw new Error(`--link must be a page path starting with /?, not ${v}`);
      link = v;
    } else if (a === '--name') {
      const v = value();
      if (!/^[A-Za-z0-9-]+$/.test(v)) throw new Error(`--name must be letters, digits and -, not ${v}`);
      name = v;
    } else if (a === '--rd') {
      const v = value();
      if (v !== '12' && v !== '16') throw new Error(`--rd must be 12 or 16, not ${v}`);
      rd = v === '12' ? 12 : 16;
    } else if (a === '--skip-build') skipBuild = true;
    else if (a === '--probe-only') probeOnly = true;
    else throw new Error(`unknown argument ${a}`);
  }
  if (route === null) throw new Error('--route spike|flight|bench|enter|link is required');
  if (workers !== null && (route === 'spike' || route === 'enter' || route === 'link')) throw new Error('--workers 4 applies to --route flight or bench only');
  if (shot !== null && route !== 'bench') throw new Error('--shot applies to --route bench only');
  if (shot !== null && renderer === null) throw new Error('--shot needs --renderer batch|mesh (the shot\'s file names the renderer)');
  if (renderer !== null && route === 'enter') throw new Error('--renderer does not apply to --route enter (the cell is the probe\'s renderer)');
  if (simRd && route !== 'bench') throw new Error('--sim rd applies to --route bench only');
  if (sound && route !== 'bench') throw new Error('--sound applies to --route bench only');
  if (sound && shot !== null) throw new Error('--sound is not taken with --shot');
  if (legs !== null && route !== 'bench') throw new Error('--legs applies to --route bench only');
  if (legs !== null && (shot !== null || simRd || workers !== null)) throw new Error('--legs is not taken with --shot, --sim or --workers');
  if (route !== 'link' && (link !== null || name !== null || rd !== null)) throw new Error('--link, --name and --rd apply to --route link only');
  if (route === 'link' && (link === null || name === null || rd === null)) throw new Error('--route link needs --link <path>, --name <id> and --rd 12|16');
  if (route === 'link' && renderer !== null) throw new Error('--renderer does not apply to --route link (it opens the link as it is)');
  return { route, gpu, workers, skipBuild, renderer, probeOnly, shot, ozoneX11, simRd, sound, legs, link, name, rd };
}

/**
 * The output's file name (SP4a spec §1.2, §9.5; SP4b spec §8.3, §8.7; SP5b spec §6.2): `spike-chrome-<gpu>.json`,
 * `flight-<gpu>-chrome.json`, `bench-<gpu>-chrome.json`, `enter-<gpu>-chrome.json`, `-w4` for a 4-worker run. A forced
 * `--renderer` adds `-<renderer>`, so it never overwrites the cell the probe's renderer selected (G1 reads
 * `flight-iris-chrome.json` and `bench-iris-chrome.json`). `--sim rd` adds `-sim-rd` last, so the worst-case run never
 * overwrites the gated bench cell (SP7b spec §13.4), and `--sound` adds `-sound` after everything, a leg run's units
 * too (SP8c1 spec §9). A shot is `review-<shot>-<renderer>.png`. A leg run (SP7d spec
 * §6.2) is `bench-<gpu>-chrome-legs-<units joined by +>.json`, never a gated name, with `-<renderer>` when forced (as
 * above: never the probe's renderer's file, the committed leg calibration among them). A link run (SP7f spec §10) is
 * `frames-<gpu>-chrome-<name>-rd<rd>.json`, never a gated name.
 */
export function outputName(a: MeasureArgs): string {
  if (a.shot !== null) return `review-${a.shot}-${a.renderer ?? 'auto'}.png`;
  if (a.route === 'link') return `frames-${a.gpu}-chrome-${a.name}-rd${a.rd}.json`;
  const sound = a.sound ? '-sound' : '';
  if (a.legs !== null) return `bench-${a.gpu}-chrome-legs-${a.legs.join('+')}${a.renderer === null ? '' : `-${a.renderer}`}${sound}.json`;
  const base = a.route === 'spike' ? `spike-chrome-${a.gpu}` : `${a.route}-${a.gpu}-chrome`;
  return `${base}${a.workers === null ? '' : `-w${a.workers}`}${a.renderer === null ? '' : `-${a.renderer}`}${a.simRd ? '-sim-rd' : ''}${sound}.json`;
}

/**
 * The file of a leg run that lost its page (`lostRunFile`): the leg run's name with `-lost`, so it never takes the place
 * of a whole run's file.
 */
export function lostOutputName(a: MeasureArgs): string {
  return outputName(a).replace(/\.json$/, '-lost.json');
}

/**
 * The keys a cell's provenance fingerprints (SP7d D21, §6.3; plan): the bench's five units (`BENCH_UNITS`), a leg run's
 * own units (`legs`), the flight's and the enter cell's rows, none for the spike and a link's frames (no gated cell).
 */
export function provenanceKeys(a: MeasureArgs): readonly string[] {
  if (a.legs !== null) return a.legs;
  return a.route === 'bench' ? BENCH_UNITS : a.route === 'flight' ? ['flight'] : a.route === 'enter' ? ['enter'] : [];
}

/**
 * The provenance every JSON cell carries (D21): HEAD, the tree's state, the route's fingerprints and the environment,
 * with the probe's renderer and the panel's Hz from the pace probe (`round(1000 / paceProbeMs, 1)`).
 */
function cellProvenanceFor(a: MeasureArgs, renderer: string, paceProbeMs: number | null): CellProvenance {
  const panelHz = paceProbeMs === null || paceProbeMs <= 0 ? null : Math.round(10_000 / paceProbeMs) / 10;
  return cellProvenance(ROOT, buildImpactMap(ROOT), provenanceKeys(a), { renderer, panelHz });
}

const ROUTE_QUERY: Readonly<Record<Exclude<MeasureArgs['route'], 'link'>, string>> = { spike: 'spike=batch', flight: 'flight=sp4a', bench: 'bench=medium', enter: 'bench=enter' };

/**
 * The page path: `/?spike=batch`, `/?flight=sp4a`, `/?bench=medium` or `/?bench=enter` (the enter bench's setup page),
 * then `&workers=4`, `&renderer=`, `&shot=`, `&sim=rd` and `&sound=1` when given.
 */
export function routePath(a: MeasureArgs): string {
  if (a.route === 'link') return linkPath(a);
  const q = [ROUTE_QUERY[a.route]];
  if (a.workers !== null) q.push(`workers=${a.workers}`);
  if (a.renderer !== null) q.push(`renderer=${a.renderer}`);
  if (a.shot !== null) q.push(`shot=${a.shot}`);
  if (a.simRd) q.push('sim=rd');
  if (a.sound) q.push('sound=1');
  return `/?${q.join('&')}`;
}

/** A leg run's page for `unit` (SP7d spec §6.2): `routePath(a)` and `&legs=<unit>`, e.g. `/?bench=medium&legs=L15`. */
export function unitRoutePath(a: MeasureArgs, unit: BenchUnit): string {
  return `${routePath(a)}&legs=${unit}`;
}

/**
 * The link route's page (SP7f spec §10): the link with the test hook (`wiTest=1`, `__wiTest`'s `filled` and
 * `revealActive`) and the RD (`rd=<rd>`, replacing the link's own), each parameter once; the link's fragment (the
 * world's profile and seed, as the spec's §12 links carry it) kept as it is.
 */
export function linkPath(a: MeasureArgs): string {
  const link = a.link!;
  const hashAt = link.indexOf('#');
  const q = new URLSearchParams(hashAt < 0 ? link.slice(2) : link.slice(2, hashAt));
  q.set('wiTest', '1');
  q.set('rd', String(a.rd));
  return `/?${q.toString()}${hashAt < 0 ? '' : link.slice(hashAt)}`;
}

/** Does the WebGL renderer string name the expected GPU (Iris, or an NVIDIA RTX)? A software renderer never does. */
export function gpuMatches(gpu: 'iris' | 'rtx', renderer: string): boolean {
  if (/swiftshader|llvmpipe|softpipe/i.test(renderer)) return false;
  return gpu === 'iris' ? /\bIris\b/i.test(renderer) : /\bNVIDIA\b/i.test(renderer) && /\bRTX\b/i.test(renderer);
}

/** prime-run's variables: render this process on the NVIDIA GPU under PRIME render offload. */
const NV_OFFLOAD = { __NV_PRIME_RENDER_OFFLOAD: '1', __GLX_VENDOR_LIBRARY_NAME: 'nvidia', __VK_LAYER_NV_optimus: 'NVIDIA_only' } as const;

/** Whether our Chrome's driver may use its on-disk shader cache ('warm') or starts with none ('cold'). */
export type ShaderCache = 'cold' | 'warm';

/**
 * The driver shader cache of a run (rulings R11): cold for the flight and the bench, its shots included, so a run
 * measures what a user meets on a first visit (a program first linked mid-flight stalls that frame); warm for SP4a's
 * spike, as it was measured.
 */
export function shaderCacheOf(a: MeasureArgs): ShaderCache {
  return a.route === 'spike' ? 'warm' : 'cold';
}

/**
 * The environment Chrome gets for the GPU (ruling P6, the spec's "under prime-run" without prime-run installed): none
 * for the Iris Xe; none for the RTX under the 'nvidia' profile (everything renders there); otherwise the offload
 * variables. Whether Chrome really landed on the GPU is checked afterwards by `gpuMatches`, the only gate. On a cold
 * shader cache (rulings R11) the driver's on-disk cache is off for our process only: Mesa's `MESA_SHADER_CACHE_DISABLE`
 * on the Iris Xe, NVIDIA's `__GL_SHADER_DISK_CACHE=0` (its GL and Vulkan both honour it) on the RTX; no user cache is
 * touched. Chrome's own program cache lives in the fresh profile, so it starts empty anyway.
 */
export function launchEnv(gpu: 'iris' | 'rtx', primeProfile: string | null, shaderCache: ShaderCache): Record<string, string> {
  const env: Record<string, string> = gpu === 'rtx' && primeProfile !== 'nvidia' ? { ...NV_OFFLOAD } : {};
  if (shaderCache === 'cold') {
    if (gpu === 'iris') env['MESA_SHADER_CACHE_DISABLE'] = 'true';
    else env['__GL_SHADER_DISK_CACHE'] = '0';
  }
  return env;
}

/**
 * ANGLE's Vulkan backend for the RTX (ruling P60). With the offload variables, ANGLE's default OpenGL backend on X11
 * fails `eglInitialize` ("Invalid visual ID requested") and Chrome has no WebGL2; ANGLE Vulkan renders on the RTX with
 * hardware compositing. `--use-angle=vulkan` alone gives no context: it needs the VulkanFromANGLE feature too. Chrome
 * keeps only the last `--enable-features`, so this list holds the only one.
 */
const RTX_ANGLE_VULKAN = ['--use-angle=vulkan', '--enable-features=Vulkan,VulkanFromANGLE'] as const;

/**
 * The headful window's flags, added after startChrome's own (ruling P4; the `--user-data-dir` repeat is harmless and
 * keeps this list complete on its own). The environment carries the GPU choice (ruling P6); the RTX alone also gets
 * ANGLE's Vulkan backend (ruling P60), while the Iris Xe keeps ANGLE's default OpenGL backend. `--ozone-platform x11`
 * runs Chrome on XWayland (SP7b spec §1.3's fallback). With `--sound` (SP8c1 spec §9) nothing is heard, and the sound
 * runs without the click that Chrome asks of a player.
 */
export function chromeArgs(a: MeasureArgs, profileDir: string): string[] {
  return [
    `--user-data-dir=${profileDir}`,
    '--window-position=0,0',
    `--window-size=${SCREEN.width},${SCREEN.height}`,
    '--start-fullscreen',
    `--force-device-scale-factor=${SCREEN.dpr}`,
    '--ignore-gpu-blocklist',
    '--disable-backgrounding-occluded-windows',
    '--password-store=basic',
    ...(a.gpu === 'rtx' ? RTX_ANGLE_VULKAN : []),
    ...(a.ozoneX11 ? ['--ozone-platform=x11'] : []),
    ...(a.sound ? ['--mute-audio', '--autoplay-policy=no-user-gesture-required'] : []),
  ];
}

/** Null for exactly 1920 × 1080 at dpr 1 (ruling P7), otherwise what is wrong. */
export function viewportProblem(v: { innerWidth: number; innerHeight: number; devicePixelRatio: number }): string | null {
  if (v.innerWidth === SCREEN.width && v.innerHeight === SCREEN.height && v.devicePixelRatio === SCREEN.dpr) return null;
  return `the viewport is ${v.innerWidth}x${v.innerHeight}@${v.devicePixelRatio}, not ${SCREEN.width}x${SCREEN.height}@${SCREEN.dpr}`;
}

/** `Browser.getWindowForTarget`'s bounds, also `Browser.setWindowBounds`'s argument (every field optional in CDP). */
export interface WindowBounds {
  readonly left?: number;
  readonly top?: number;
  readonly width?: number;
  readonly height?: number;
  readonly windowState?: string;
}

/**
 * Null only for a fullscreen window at (0, 0), which is the panel eDP-1 when it is the primary output at +0+0 (HDMI-1
 * then sits at +1920+0): the cells are measured there (ruling P59). Otherwise the bounds and the state. The viewport
 * check alone (ruling P7) cannot tell the panels apart: a window fullscreen on HDMI-1 is 1920 × 1080 @ 1 too, at
 * 143.6 Hz. An X11 (or XWayland) window's rule; under native Wayland `windowCheck` skips it.
 */
export function windowProblem(b: WindowBounds): string | null {
  if (b.left === 0 && b.top === 0 && b.windowState === 'fullscreen') return null;
  return `the window is ${b.windowState ?? 'unknown'} at ${b.left ?? '?'},${b.top ?? '?'} (${b.width ?? '?'}x${b.height ?? '?'}), not fullscreen at 0,0 on eDP-1`;
}

/**
 * Whether our Chrome runs as a native Wayland client (plan): the session has a `WAYLAND_DISPLAY` and the run did not ask
 * for `--ozone-platform x11`. The compositor then ignores CDP's left and top, so the window's position proves nothing.
 */
export function nativeWayland(env: Readonly<Record<string, string | undefined>>, a: Pick<MeasureArgs, 'ozoneX11'>): boolean {
  return (env['WAYLAND_DISPLAY'] ?? '') !== '' && !a.ozoneX11;
}

/**
 * The window check of a run: `windowProblem` on X11 and XWayland; skipped (null) under native Wayland, where a fake
 * (0, 0) would pass vacuously and the pacing gate (`paceProblem`) proves the display instead (SP7b spec §1.3).
 */
export function windowCheck(b: WindowBounds, wayland: boolean): string | null {
  return wayland ? null : windowProblem(b);
}

/**
 * Null when the median of the display's frame intervals lies in PACE_TARGET_MS ± PACE_TOLERANCE_MS (240 Hz on eDP-1),
 * otherwise what is wrong (SP7b spec §1.3). The median, so a few long frames (a GC, a compositor hiccup) do not fail a
 * 240 Hz display; an empty list (no frame drawn) is a problem.
 */
export function paceProblem(intervalsMs: readonly number[]): string | null {
  const m = medianOf(intervalsMs.filter((v) => Number.isFinite(v)));
  const want = `${PACE_TARGET_MS} ± ${PACE_TOLERANCE_MS} (240 Hz eDP-1)`;
  if (m === null) return `no display interval was measured (no requestAnimationFrame interval), not ${want}`;
  // A hair of slack, so 4.115 and 4.215 themselves pass despite binary rounding.
  if (Math.abs(m - PACE_TARGET_MS) <= PACE_TOLERANCE_MS + 1e-9) return null;
  return `the display interval is ${m.toFixed(3)} ms, not ${want}; ≈ 6.96 ms means HDMI-1`;
}

/**
 * Null when exactly one canvas names `expected` in `data-renderer` (the world renderer sets it, SP4b spec §8.6),
 * otherwise what is wrong: a shot's file names its `--renderer`, so the tool checks which section renderer drew it
 * rather than trusting the URL (final review GOV-8).
 */
export function drawnByProblem(expected: 'batch' | 'mesh', drawn: readonly string[]): string | null {
  if (drawn.length === 1 && drawn[0] === expected) return null;
  if (drawn.length === 0) return `no canvas has a data-renderer, so the shot cannot show it was drawn by ${expected}`;
  if (drawn.length > 1) return `${drawn.length} canvases have a data-renderer (${drawn.join(', ')}), not one`;
  return `the canvas's data-renderer is ${drawn[0]}, not ${expected}`;
}

/**
 * The end-of-run checks, the JSON cells' and the shots' alike (final review GOV-8): the load average after the run
 * above MEASURE_LOAD_MAX, the window no longer fullscreen on eDP-1 (`windowCheck`: not under native Wayland), the
 * viewport no longer 1920 × 1080 @ 1, the run's own `displayIntervalMs` (the page's median idle rAF interval; null where
 * the result has none: a shot, the enter route, a leg run, a link) outside the pacing gate (SP7b spec §1.3), a leg run's
 * units' own (`unitIntervals`, `LegRun.intervals`: each unit's page measures its own, SP7d Task 8's M-3), and the
 * console's errors. Each is a warning: the output is written, and the warning says to rerun it.
 */
export function endOfRunWarnings(
  o: {
    readonly loadAvg1After: number; readonly window: WindowBounds; readonly viewport: Viewport; readonly consoleErrors: readonly string[];
    readonly displayIntervalMs: number | null; readonly nativeWayland: boolean;
    readonly unitIntervals?: Partial<Record<BenchUnit, number | null>>;
  },
  what: 'cell' | 'shot',
): string[] {
  const out: string[] = [];
  if (o.loadAvg1After > MEASURE_LOAD_MAX) out.push(`the load average rose to ${o.loadAvg1After.toFixed(2)} during the run; rerun this ${what} on a quiet machine`);
  const movedAway = windowCheck(o.window, o.nativeWayland);
  if (movedAway !== null) out.push(`at the end of the run ${movedAway}; rerun this ${what}`);
  const resized = viewportProblem(o.viewport);
  if (resized !== null) out.push(`at the end of the run ${resized}; rerun this ${what}`);
  const paced = o.displayIntervalMs === null ? null : paceProblem([o.displayIntervalMs]);
  if (paced !== null) out.push(`the run's own displayIntervalMs: ${paced}; rerun this ${what}`);
  for (const [unit, ms] of Object.entries(o.unitIntervals ?? {})) {
    const unitPaced = ms === null || ms === undefined ? null : paceProblem([ms]);
    if (unitPaced !== null) out.push(`${unit}'s own displayIntervalMs: ${unitPaced}; rerun this ${what}`);
  }
  if (o.consoleErrors.length > 0) out.push(`${o.consoleErrors.length} console error(s):\n${o.consoleErrors.join('\n')}`);
  return out;
}

/** The window as `placeWindow` sees it: CDP's Browser domain in the tool, a fake in the tests. */
export interface WindowControl {
  read(): Promise<WindowBounds>;
  set(bounds: WindowBounds): Promise<void>;
  sleep(ms: number): Promise<void>;
}

/** Reads the window until `windowProblem` clears or WINDOW_READS more reads have passed; returns the last bounds. */
async function settledWindow(w: WindowControl, b: WindowBounds): Promise<WindowBounds> {
  for (let i = 0; i < WINDOW_READS && windowProblem(b) !== null; i++) {
    await w.sleep(WINDOW_POLL_MS);
    b = await w.read();
  }
  return b;
}

/**
 * Makes sure the window is fullscreen on eDP-1 (ruling P59). `--window-position=0,0` and `--start-fullscreen` are
 * hints the window manager may ignore: it has left the window maximized (inner height 958), opened it on HDMI-1
 * (maximized, 993; or fullscreen, which the viewport check accepts). A window already placed is left alone, since the
 * sequence itself can leave a placed window normal. Otherwise: normal, then (0, 0) at 1920 × 1080, then fullscreen,
 * re-read until settled, at most `attempts` times. Returns the last bounds and how many sequences ran; the caller
 * refuses on `windowCheck`. Under native Wayland only the fullscreen request takes (the compositor ignores left and
 * top), the caller skips the window check, and the pacing gate proves the display (SP7b spec §1.3).
 */
export async function placeWindow(w: WindowControl, attempts = PLACE_ATTEMPTS): Promise<{ bounds: WindowBounds; attempts: number }> {
  let b = await settledWindow(w, await w.read());
  let i = 0;
  for (; i < attempts && windowProblem(b) !== null; i++) {
    await w.set({ windowState: 'normal' });
    await w.sleep(WINDOW_STEP_MS);
    await w.set({ left: 0, top: 0, width: SCREEN.width, height: SCREEN.height });
    await w.sleep(WINDOW_STEP_MS);
    await w.set({ windowState: 'fullscreen' });
    b = await settledWindow(w, await w.read());
  }
  return { bounds: b, attempts: i };
}

/** A number at `path` in an unknown JSON value, or undefined. */
function numberAt(v: unknown, path: readonly string[]): number | undefined {
  let cur = v;
  for (const k of path) {
    if (typeof cur !== 'object' || cur === null) return undefined;
    cur = (cur as Record<string, unknown>)[k];
  }
  return typeof cur === 'number' && Number.isFinite(cur) ? cur : undefined;
}

/** The flight's one-line summary (ruling P9), read defensively: `n/a` where a field is missing. */
export function flightLine(r: unknown): string {
  const ms = (p: readonly string[]) => { const n = numberAt(r, p); return n === undefined ? 'n/a' : `${n} ms`; };
  const calls = numberAt(r, ['drawCalls', 'max']);
  return `frame p95 ${ms(['frames', 'p95'])}, draw calls max ${calls ?? 'n/a'}, main p95 ${ms(['main', 'p95'])}`;
}

/**
 * Where each G1 part a bench unit's legs feed is read in a page's JSON (SP7d spec §5.2, Task 26): the paths
 * `test/metrics/g1.metric.ts` reads each gated part from (L0-L6's streaming legs, L7-L14's live, cave and X-ray legs,
 * LW's water, LR's reveal and L15's flood parts). `BENCH_UNIT_BANDS` (`benchUnitBands.ts`) holds each unit's band per part.
 */
export const BENCH_PART_PATHS: Readonly<Record<string, readonly string[]>> = {
  mediumStreamP95: ['stream', 'frames', 'p95'],
  mediumStreamOver33: ['stream', 'frames', 'over33'],
  mediumStreamDrawCalls: ['stream', 'drawCalls', 'max'],
  mediumStreamMainP95: ['stream', 'main', 'p95'],
  mediumGpuMB: ['stream', 'gpuMB'],
  mediumLiveP95: ['live', 'frames', 'p95'],
  mediumLiveOver33: ['live', 'frames', 'over33'],
  mediumLiveGpuMB: ['live', 'gpuMB'],
  caveP95: ['caves', 'p95'],
  caveOver33: ['caves', 'over33'],
  caveMainP95: ['caves', 'mainP95'],
  cullMainMeanMs: ['caves', 'cullMainMeanMs'],
  cullMainMaxMs: ['caves', 'cullMainMaxMs'],
  xrayP95: ['xray', 'rd12', 'p95'],
  xrayOver33: ['xray', 'rd12', 'over33'],
  xrayMainP95: ['xray', 'rd12', 'mainP95'],
  xrayGpuMB: ['xray', 'rd12', 'gpuMB'],
  xrayDrawCalls: ['xray', 'rd12', 'drawCallsMax'],
  xrayToggleMaxMs: ['xray', 'rd12', 'toggleMaxMs'],
  xrayBiomeP95: ['xray', 'biome', 'p95'],
  xrayBiomeOver33: ['xray', 'biome', 'over33'],
  xrayColorToggleMaxMs: ['xray', 'biome', 'toggleMaxMs'],
  waterFancyGpuMs: ['water', 'waterFancyGpuMs'],
  waterFancyP95: ['water', 'waterFancyP95'],
  waterTierToggleMaxMs: ['water', 'waterTierToggleMaxMs'],
  underwaterP95: ['water', 'underwaterP95'],
  revealP95: ['reveal', 'revealP95'],
  revealOver33: ['reveal', 'revealOver33'],
  revealMainP95: ['reveal', 'revealMainP95'],
  revealGpuMB: ['reveal', 'revealGpuMB'],
  floodP95: ['flood', 'floodP95'],
  floodOver33: ['flood', 'floodOver33'],
  floodMainP95: ['flood', 'floodMainP95'],
  floodTickP95: ['flood', 'floodTickP95'],
  floodEditVisibleP95: ['flood', 'floodEditVisibleP95'],
};

/** A unit's band verdict (SP7d spec §5.2): in band, or the parts outside their band (a missing part counts as outside). */
export interface UnitBandVerdict {
  readonly unit: BenchUnit;
  readonly inBand: boolean;
  readonly outside: readonly string[];
}

/**
 * A hair of slack on each band edge, far below its 0.001 rounding step (Task 26 review I-1): the same reading carries
 * binary rounding either way (0.55 ms is 0.5500000007 in one cell and 0.5499999998 in another), and a band's edge can be
 * a reading itself (its same-code floor).
 */
const BAND_SLACK = 1e-6;

/**
 * Whether a leg run's page JSON for `unit` holds every part of the unit's sentinel band inside it (SP7d spec §5.2): each
 * part of `bands[unit]` read at `BENCH_PART_PATHS`, outside when it is missing, not finite or past `[lo, hi]` by more than
 * `BAND_SLACK`. Data for leg runs only, never a gate (§6.2): the verdict is printed and stored, and `legRunProblem` still
 * refuses the file.
 */
export function unitBandVerdict(unit: BenchUnit, page: unknown, bands = BENCH_UNIT_BANDS): UnitBandVerdict {
  const outside: string[] = [];
  for (const [part, [lo, hi]] of Object.entries(bands[unit])) {
    const path = BENCH_PART_PATHS[part];
    const v = path === undefined ? undefined : numberAt(page, path);
    if (v === undefined || v < lo - BAND_SLACK || v > hi + BAND_SLACK) outside.push(part);
  }
  return { unit, inBand: outside.length === 0, outside };
}

/** The verdict's line (SP7d spec §5.2): `<unit>: in band`, or `<unit>: out of band (<part> <v> outside [<lo>, <hi>]; …)`. */
export function bandLine(v: UnitBandVerdict, page: unknown, bands = BENCH_UNIT_BANDS): string {
  if (v.inBand) return `${v.unit}: in band`;
  const parts = v.outside.map((part) => {
    const path = BENCH_PART_PATHS[part];
    const value = path === undefined ? undefined : numberAt(page, path);
    const [lo, hi] = bands[v.unit][part]!;
    return `${part} ${value ?? 'n/a'} outside [${lo}, ${hi}]`;
  });
  return `${v.unit}: out of band (${parts.join('; ')})`;
}

/** The bench's one-line summary over its streaming legs (`stream`), read defensively: `n/a` where a field is missing. */
export function benchLine(r: unknown): string {
  const n = (p: readonly string[]) => numberAt(r, ['stream', ...p]) ?? 'n/a';
  const ms = (p: readonly string[]) => { const v = numberAt(r, ['stream', ...p]); return v === undefined ? 'n/a' : `${v} ms`; };
  return `stream frame p95 ${ms(['frames', 'p95'])}, over 33 ms ${n(['frames', 'over33'])}, draw calls max ${n(['drawCalls', 'max'])}, `
    + `main p95 ${ms(['main', 'p95'])}, GPU MB ${n(['gpuMB'])}, partial column frames ${n(['partialColumnFrames'])}`;
}

/** The blocks of a page's JSON whose `sound` each unit's script fills; the other units ask for none. */
const SOUND_BLOCKS: Readonly<Partial<Record<BenchUnit, 'stream' | 'edit'>>> = { 'L0-L6': 'stream', 'L7-L14': 'edit' };

/**
 * Why a page's JSON, measured with `--sound`, does not count (SP8c1 spec §9), or null when it does: a block of `unit`
 * (null: the whole script) has no `sound`, or its script asked for none, or fewer played than it asked for.
 */
export function soundProblem(unit: BenchUnit | null, page: unknown): string | null {
  const blocks = unit === null ? Object.values(SOUND_BLOCKS) : [SOUND_BLOCKS[unit]];
  const problems = blocks.flatMap((block) => {
    if (block === undefined) return [];
    const asked = numberAt(page, [block, 'sound', 'asked']);
    const played = numberAt(page, [block, 'sound', 'played']);
    if (asked === undefined || played === undefined) return [`no \`${block}.sound\` in the page's JSON`];
    return asked > 0 && played >= asked ? [] : [`${played} of ${asked} sounds played in \`${block}\``];
  });
  return problems.length === 0 ? null : `${unit ?? 'the script'}: ${problems.join('; ')}: the run does not count`;
}

// ---------------------------------------------------------------- the tool's fields, the leg run and a link's frames

/** The fields the tool adds to every JSON it writes (ruling P9; SP7d D21's provenance), from `toolFields`. */
export interface ToolFields {
  readonly measuredBy: 'measureChrome';
  readonly loadAvg1Before: number;
  readonly loadAvg1After: number;
  readonly chromeVersion: string;
  readonly shaderCache: ShaderCache;
  readonly ozonePlatform: string;
  readonly paceProbeMs: number | null;
  readonly window: WindowBounds;
  readonly viewport: Viewport;
  readonly consoleErrors: readonly string[];
  readonly provenance: CellProvenance | null;
}

/**
 * The tool's fields of a JSON route (SP7d Task 8's M-1: the whole script's and the leg run's tails were two copies):
 * who measured, the load before and after, Chrome's version, the shader cache, the Ozone platform, the probe's display
 * interval, the window, the viewport, the console's errors (copied) and the cell's provenance.
 */
export function toolFields(o: Omit<ToolFields, 'measuredBy'>): ToolFields {
  return {
    measuredBy: 'measureChrome', loadAvg1Before: o.loadAvg1Before, loadAvg1After: o.loadAvg1After, chromeVersion: o.chromeVersion,
    shaderCache: o.shaderCache, ozonePlatform: o.ozonePlatform, paceProbeMs: o.paceProbeMs, window: o.window, viewport: o.viewport,
    consoleErrors: [...o.consoleErrors], provenance: o.provenance,
  };
}

/** A whole-route cell's JSON: the page's JSON, then the tool's fields (`toolFields`), which win over a page's own. */
export function scriptFile(page: Readonly<Record<string, unknown>>, tool: ToolFields): Record<string, unknown> {
  return { ...page, ...tool };
}

/** One unit's page JSON text, from a fresh page load (`main`'s CDP loop; a fake in the tests). It rejects when no result came. */
export interface LegIo {
  run(unit: BenchUnit): Promise<string>;
  /** Why the page can no longer answer (`PageWatch.dead`: Chrome exited, the tab crashed, DevTools detached), or null. */
  dead(): string | null;
}

/**
 * A leg run (SP7d spec §6.2): each unit's page JSON (`units`, the re-run's when re-run), the first JSON of a unit re-run
 * (`firstRuns`), its sentinel band verdict and whether it was re-run (`bandVerdicts`), the units that erred twice and
 * their last error (`errors`), and each unit's own `displayIntervalMs` (`intervals`, null without one); `soundProblems`,
 * only when there is one, why a unit's sound does not count (`soundProblem`).
 */
export interface LegRun {
  readonly units: Partial<Record<BenchUnit, unknown>>;
  readonly firstRuns: Partial<Record<BenchUnit, unknown>>;
  readonly bandVerdicts: Partial<Record<BenchUnit, UnitBandVerdict & { readonly rerun: boolean }>>;
  readonly errors: Partial<Record<BenchUnit, string>>;
  readonly intervals: Partial<Record<BenchUnit, number | null>>;
  readonly soundProblems?: Partial<Record<BenchUnit, string>>;
}

/**
 * A leg run whose page or Chrome was lost (SP7f rulings R64): the unit it stopped at and why, and what it had measured
 * before (`run`: the units that ended, and in `firstRuns` the first JSON of one lost while it ran again).
 */
export class LegRunLost extends Error {
  readonly unit: BenchUnit;
  readonly why: string;
  readonly run: LegRun;
  constructor(unit: BenchUnit, why: string, error: string | null, run: LegRun) {
    super(`${unit}: the page can no longer answer (${why}); the leg run stops${error === null ? '' : `: ${error}`}`);
    this.unit = unit;
    this.why = why;
    this.run = run;
  }

  /** Whether the run holds any unit's JSON, so that there is something to write. */
  get measured(): boolean {
    return Object.keys(this.run.units).length + Object.keys(this.run.firstRuns).length > 0;
  }
}

/** A page JSON's `error`, or null when it has none. */
function errorOf(page: unknown): string | null {
  return typeof page === 'object' && page !== null && 'error' in page ? String((page as { error: unknown }).error) : null;
}

/**
 * Runs `legs` in order, one fresh page each (`io.run`), and reads each against its sentinel band (SP7d spec §5.2). A unit
 * out of band, or in error (a published `{ error }`, or a page that gave no result: its parts are missing, so it is out
 * of band too), is run once more, its first JSON kept under `firstRuns`; still out of band, the log says to escalate to
 * the whole script (data, never a gate); in error again, the unit is in `errors` (SP7d Task 8's M-2) and the other units
 * still run. A page or Chrome lost (`io.dead()`, before a unit or after its error) is no unit's error: the run rejects
 * with the reason and what it had measured (`LegRunLost`), and no later unit runs against the dead target (Step 3b,
 * tools-runlegs). `log` receives each line the tool prints. `problemOf` (`soundProblem` in a run with sound) is asked of
 * each unit's kept JSON; what it says is printed after the unit, and no unit is run again for it.
 */
export async function runLegs(
  io: LegIo, legs: readonly BenchUnit[], log: (line: string) => void = () => undefined,
  problemOf: (unit: BenchUnit, page: unknown) => string | null = () => null,
): Promise<LegRun> {
  const units: Partial<Record<BenchUnit, unknown>> = {};
  const firstRuns: Partial<Record<BenchUnit, unknown>> = {};
  const bandVerdicts: Partial<Record<BenchUnit, UnitBandVerdict & { readonly rerun: boolean }>> = {};
  const errors: Partial<Record<BenchUnit, string>> = {};
  const intervals: Partial<Record<BenchUnit, number | null>> = {};
  const soundProblems: Partial<Record<BenchUnit, string>> = {};
  const soFar = (): LegRun => ({
    units, firstRuns, bandVerdicts, errors, intervals, ...(Object.keys(soundProblems).length === 0 ? {} : { soundProblems }),
  });
  const lost = (unit: BenchUnit, why: string, error: string | null) => new LegRunLost(unit, why, error, soFar());
  const once = async (unit: BenchUnit, again: boolean): Promise<{ readonly page: unknown; readonly error: string | null }> => {
    const before = io.dead();
    if (before !== null) throw lost(unit, before, null);
    let page: unknown;
    try {
      page = JSON.parse(await io.run(unit));
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      const why = io.dead();
      if (why !== null) throw lost(unit, why, message);
      page = { error: message };
    }
    const error = errorOf(page);
    log(`${unit}: ${error === null ? benchLine(page) : `error${again ? ' again' : ''}: ${error}`}`);
    return { page, error };
  };
  for (const unit of legs) {
    let run = await once(unit, false);
    let verdict = unitBandVerdict(unit, run.page);
    if (run.error === null) log(bandLine(verdict, run.page));
    let rerun = false;
    if (!verdict.inBand) {
      firstRuns[unit] = run.page;
      rerun = true;
      run = await once(unit, true);
      verdict = unitBandVerdict(unit, run.page);
      if (run.error !== null) {
        errors[unit] = run.error;
        log(`${unit}: erred twice; the other units still run, and the run exits 1`);
      } else {
        log(bandLine(verdict, run.page));
        if (!verdict.inBand) log(`${unit}: still out of band; escalate: run the whole script (--route bench without --legs)`);
      }
    }
    units[unit] = run.page;
    bandVerdicts[unit] = { ...verdict, rerun };
    intervals[unit] = numberAt(run.page, ['displayIntervalMs']) ?? null;
    const problem = run.error === null ? problemOf(unit, run.page) : null;
    if (problem !== null) {
      soundProblems[unit] = problem;
      log(problem);
    }
  }
  return soFar();
}

/** A leg run's exit code (SP7d Task 8's M-2): 1 when a unit erred twice or its sound does not count, else 0 (a unit out of band is data, never a gate). */
export function legExitCode(r: LegRun): 0 | 1 {
  return Object.keys(r.errors).length > 0 || r.soundProblems !== undefined ? 1 : 0;
}

/**
 * A leg run's JSON (SP7d spec §6.2; `bench-<gpu>-chrome-legs-<units>.json`, never a gated cell): the tool's fields
 * (`toolFields`, as the whole script's), `selectedLegs`, and the run's `units`, `bandVerdicts`, `intervals`, `errors` and,
 * when a unit was re-run, `firstRuns`; `soundProblems` where a unit has one.
 */
export function legRunFile(r: LegRun, legs: readonly BenchUnit[], tool: ToolFields): Record<string, unknown> {
  return {
    ...tool, selectedLegs: [...legs], units: r.units, bandVerdicts: r.bandVerdicts, intervals: r.intervals, errors: r.errors,
    ...(Object.keys(r.firstRuns).length === 0 ? {} : { firstRuns: r.firstRuns }),
    ...(r.soundProblems === undefined ? {} : { soundProblems: r.soundProblems }),
  };
}

/**
 * The JSON of a leg run that lost its page (`lostOutputName`; SP7f rulings R64): the leg run's file with the units it had
 * measured, `lost` (the unit it stopped at and why), and no window or viewport, which nobody could read at its end.
 * Never a whole run's: `selectedLegs` has G1 and F2 refuse it (`legRunProblem`), and with no key fingerprinted every key
 * of it is stale (`staleCells`); its provenance still names the commit.
 */
export function lostRunFile(e: LegRunLost, legs: readonly BenchUnit[], tool: ToolFields): Record<string, unknown> {
  return {
    ...legRunFile(e.run, legs, tool), window: null, viewport: null, lost: { unit: e.unit, why: e.why },
    provenance: tool.provenance === null ? null : { ...tool.provenance, srcFingerprint: {} },
  };
}

/** How many requestAnimationFrame intervals the link route reads (SP7f spec §10; plan: no route reads frames at a pose). */
export const LINK_FRAMES = 2400;
/** A frame over this many ms counts in `over33` (SP4a's rule, G1's bound: 0). */
const OVER_MS = 33;

/** How far from a multiple of the display interval a delta may be and still snap to it (`frameTiming.ts`' SNAP_MS). */
const SNAP_MS = 1;

/**
 * The frame time of a rAF delta, mirrored from `src/render/frameTiming.ts`' `snapFrameTime` (tools cannot import `src/`;
 * `measureChrome.test.ts` feeds both a table of deltas and expects equal values): k·interval when the delta is within
 * ±SNAP_MS of a multiple k ≥ 1 of the display interval, otherwise the delta unchanged; never rounded.
 */
export function snapFrameMs(delta: number, interval: number): number {
  if (!(interval > 0) || !Number.isFinite(delta)) return delta;
  const k = Math.max(1, Math.round(delta / interval));
  const snapped = k * interval;
  return Math.abs(delta - snapped) <= SNAP_MS ? snapped : delta;
}

/**
 * A link's frames (SP7f spec §10), read as G1 reads its own (Step 3b, tools-link-frames): the p95 (nearest rank; null for
 * none) and the count over 33 ms of the rAF intervals snapped to the pace probe's display interval (`snapFrameMs`; raw
 * when `displayIntervalMs` is null), and the raw intervals.
 */
export function linkFrames(
  intervals: readonly number[], displayIntervalMs: number | null,
): { readonly frameP95: number | null; readonly over33: number; readonly frames: number[] } {
  const times = displayIntervalMs === null ? [...intervals] : intervals.map((ms) => snapFrameMs(ms, displayIntervalMs));
  const sorted = [...times].sort((x, y) => x - y);
  return {
    frameP95: sorted.length === 0 ? null : sorted[Math.ceil(0.95 * sorted.length) - 1]!,
    over33: times.filter((ms) => ms > OVER_MS).length,
    frames: [...intervals],
  };
}

// ---------------------------------------------------------------- the enter route (SP5b spec §6.2, D28)

/**
 * The enter bench's figures and paths, mirrored from `src/ui/world/bench.ts` (`BENCH_DB`, `BENCH_RD`, `ENTER_PAIRS`,
 * `enterOrder`, `enterPaths`, `summarizeEnter`): tools cannot import `src/`, so `enterSummary` is a pinned mirror
 * (ruling P19, after `uiSmoke.ts`'s precedent), and `bench.test.ts` feeds both the same pairs and expects equal JSON,
 * equal paths and the same order.
 */
const ENTER_DB = 'wi10-bench';
const ENTER_RD = 12;
/** The pairs, each load a fresh page load, in `enterOrder`; the first pair (the cold cache) is discarded. */
export const ENTER_PAIRS = 6;
/** The enter bench's end page: `wi10-bench` deleted. */
export const ENTER_END_PATH = '/?bench=enter&phase=end';
/**
 * The new-world leg's start screen (SP5b spec §6.2): the worlds menu over `wi10-bench` (`db` is honoured only with
 * `enterBench=1`), whose Create opens `/?world=<id>&enterBench=1&db=wi10-bench`, so the world is written to and
 * measured in the bench's database.
 */
export const ENTER_NEW_WORLD_PATH = `/?enterBench=1&db=${ENTER_DB}`;
/** How long one page of the enter route (the setup, a world load, the end) may take to publish its result. */
const ENTER_PAGE_TIMEOUT_MS = 5 * 60 * 1000;

/** The setup page's `window.__wiEnter`: the saved world and the pose its state holds. */
export interface EnterSetup {
  readonly worldId: string;
  readonly pose: { readonly x: number; readonly y: number; readonly z: number; readonly yaw: number; readonly pitch: number };
}

/** A world load's `window.__wiEnterResult`, ms (the last three null on an unsaved load). */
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
 * Pair `i`'s legs in the order they load (SP5b spec §6.2, rulings R8): (a) then (b) in the even pairs, (b) then (a) in
 * the odd ones, so a drift of the machine's clock over the run weighs on both legs alike.
 */
export function enterOrder(i: number): readonly [EnterLeg, EnterLeg] {
  return i % 2 === 0 ? ['unsaved', 'saved'] : ['saved', 'unsaved'];
}

/** The machine's state as one load ends (rulings R8): recorded beside the cell, never gated. */
export interface MachineTelemetry {
  /** The mean `scaling_cur_freq` over the CPUs that report one, MHz; null when none can be read. */
  readonly cpuMHz: number | null;
  /** The `x86_pkg_temp` thermal zone, °C; null when there is none or it cannot be read. */
  readonly pkgTempC: number | null;
}

/** One enter load's record in the cell's `loads` (in load order): which pair and leg, when, and the machine then. */
export interface LoadTelemetry extends MachineTelemetry {
  readonly pair: number;
  readonly leg: EnterLeg;
  /** Wall-clock ms (`Date.now()`) when the load's result was read and the telemetry with it. */
  readonly at: number;
}

/** The reads `machineTelemetry` makes: a directory's entries and a file's text, each throwing when unreadable. */
export interface SysFs {
  list(dir: string): readonly string[];
  read(path: string): string;
}

const NODE_SYSFS: SysFs = { list: (dir) => readdirSync(dir), read: (path) => readFileSync(path, 'utf8') };

const CPU_DIR = '/sys/devices/system/cpu';
const THERMAL_DIR = '/sys/class/thermal';

/** A sysfs integer, or null when the file cannot be read or holds no integer. */
function sysInt(fs: SysFs, path: string): number | null {
  try {
    const t = fs.read(path).trim();
    return /^-?\d+$/.test(t) ? Number(t) : null;
  } catch {
    return null;
  }
}

/**
 * The mean of `/sys/devices/system/cpu/cpu<N>/cpufreq/scaling_cur_freq` (kHz) in MHz and `x86_pkg_temp`'s
 * `/sys/class/thermal/thermal_zone<N>/temp` (m°C) in °C; readable without root. Anything unreadable is skipped, and a
 * figure with nothing to read is null, so the run never fails on it.
 */
export function machineTelemetry(fs: SysFs = NODE_SYSFS): MachineTelemetry {
  const list = (dir: string): readonly string[] => {
    try {
      return fs.list(dir);
    } catch {
      return [];
    }
  };
  const khz = list(CPU_DIR).filter((d) => /^cpu\d+$/.test(d)).map((d) => sysInt(fs, `${CPU_DIR}/${d}/cpufreq/scaling_cur_freq`))
    .filter((v): v is number => v !== null);
  let pkgTempC: number | null = null;
  for (const z of list(THERMAL_DIR).filter((d) => /^thermal_zone\d+$/.test(d))) {
    let type = '';
    try {
      type = fs.read(`${THERMAL_DIR}/${z}/type`).trim();
    } catch {
      continue;
    }
    if (type !== 'x86_pkg_temp') continue;
    const m = sysInt(fs, `${THERMAL_DIR}/${z}/temp`);
    pkgTempC = m === null ? null : m / 1000;
    break;
  }
  return { cpuMHz: khz.length === 0 ? null : khz.reduce((a, b) => a + b, 0) / khz.length / 1000, pkgTempC };
}

/** The enter cell's JSON before the tool's own fields (`enter-<gpu>-chrome.json`). */
export interface EnterSummary {
  readonly route: 'bench=enter';
  readonly pairs: EnterPair[];
  readonly kept: number;
  /** Each pair's (b) / (a) `revealMs`, the first included; null where either is missing or (a) is not positive. */
  readonly pairRatios: (number | null)[];
  readonly enterRatio: number | null;
  readonly medianUnsavedMs: number | null;
  readonly medianSavedMs: number | null;
  readonly idbOpenMs: number | null;
  readonly loadMs: number | null;
  readonly decodeMs: number | null;
  readonly newWorldRevealMs: number | null;
  readonly shaderCache: string;
  readonly gpu: string;
  readonly renderer: string | null;
}

/** (a) the same world opened unsaved at the saved pose and (b) the saved world in `wi10-bench`, both at RD 12 (§6.2). */
export function enterPaths(s: EnterSetup): { unsaved: string; saved: string } {
  const p = s.pose;
  return {
    unsaved: `/?at=${p.x},${p.z}&y=${p.y}&yaw=${p.yaw}&pitch=${p.pitch}&rd=${ENTER_RD}&enterBench=1`,
    saved: `/?world=${encodeURIComponent(s.worldId)}&rd=${ENTER_RD}&enterBench=1&db=${ENTER_DB}`,
  };
}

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
 * The enter cell (§6.2): over the pairs after the first (the cold cache), `enterRatio` = the median of the pairs' ratios
 * (b) / (a) (`G1.enter`; rulings R8: a pair's two loads run back to back, so a step in the machine's clock between the
 * legs' medians does not move it), the legs' medians and the (b) loads' medians of `idbOpenMs`, `loadMs` and
 * `decodeMs` (recorded).
 */
export function enterSummary(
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

/** The enter cell's one-line summary (ruling P9). */
export function enterLine(r: EnterSummary): string {
  const ms = (v: number | null) => (v === null ? 'n/a' : `${v.toFixed(1)} ms`);
  return `enterRatio ${r.enterRatio === null ? 'n/a' : r.enterRatio.toFixed(3)}, median (a) ${ms(r.medianUnsavedMs)}, median (b) ${ms(r.medianSavedMs)}, `
    + `(b) idbOpen ${ms(r.idbOpenMs)}, load ${ms(r.loadMs)}, decode ${ms(r.decodeMs)}`;
}

// ---------------------------------------------------------------- the page side

/** The unmasked WebGL renderer string of a fresh webgl2 context (spec §9.5's GPU check). */
const PROBE_RENDERER = `(() => {
  const gl = document.createElement('canvas').getContext('webgl2');
  if (gl === null) return 'no webgl2 context';
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  return String(gl.getParameter(ext === null ? gl.RENDERER : ext.UNMASKED_RENDERER_WEBGL));
})()`;
/**
 * The pre-run pacing probe (SP7b spec §1.3; plan): PACE_WARMUP_FRAMES + PACE_FRAMES requestAnimationFrame intervals in
 * our page, the warm-up ones dropped, so `paceProblem` reads the display's interval before anything is measured.
 */
export const PACE_PROBE = `new Promise((resolve) => {
  const out = [];
  let last = null;
  const step = (now) => {
    if (last !== null) out.push(now - last);
    last = now;
    if (out.length >= ${PACE_WARMUP_FRAMES + PACE_FRAMES}) resolve(out.slice(${PACE_WARMUP_FRAMES}));
    else requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
})`;
/**
 * The link page's state for the link route's wait (`waitLinkReady`): a failure panel's or the error screen's text
 * (`failed`, null when none shows), and the test hook's `rd()`, `filled()` and `revealActive()`, or why it cannot answer
 * yet (`attach`: the hook attaches after the world's reveal and throws until then).
 */
export const LINK_STATE = `(() => {
  const shown = (id) => {
    const e = document.getElementById(id);
    return e === null || e.hidden === true ? null : String(e.textContent ?? '').replace(/\\s+/g, ' ').trim();
  };
  const failed = shown('world-failed') ?? shown('loading-fail') ?? shown('error-screen');
  const t = window.__wiTest;
  if (t === undefined) return { failed, attach: 'no __wiTest hook on the page yet', rd: null, filled: null, revealActive: null };
  try {
    return { failed, attach: null, rd: t.rd(), filled: t.filled(), revealActive: t.revealActive() };
  } catch (e) {
    return { failed, attach: e !== null && typeof e === 'object' && typeof e.message === 'string' ? e.message : String(e), rd: null, filled: null, revealActive: null };
  }
})()`;
/** One read of `LINK_STATE`. */
export interface LinkState {
  readonly failed: string | null;
  readonly attach: string | null;
  readonly rd: number | null;
  readonly filled: number | null;
  readonly revealActive: number | null;
}
/** The link route's frames: LINK_FRAMES requestAnimationFrame intervals in the link's page, from the first frame. */
const LINK_FRAMES_PROBE = `new Promise((resolve) => {
  const out = [];
  let last = null;
  const step = (now) => {
    if (last !== null) out.push(now - last);
    last = now;
    if (out.length >= ${LINK_FRAMES}) resolve(out);
    else requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
})`;
/**
 * The main thread's V8 heap in use, MiB (`performance.memory.usedJSHeapSize`, Chrome only, coarsely bucketed), else null:
 * main-thread V8 heap only (no worker heaps, no SharedArrayBuffers, no GPU memory); information (rulings R61). R60's
 * reading is the RD 12 bench cell's `stream` heapMB/sabMB/gpuMB.
 */
const READ_HEAP_MB = '(performance.memory === undefined ? null : performance.memory.usedJSHeapSize / 1048576)';
/**
 * The link's wait's bounds (tool timeouts, not gates): the poll, the faster poll while a reveal start is awaited, how long
 * the test hook may take to attach, how long a reveal may take to start once the disc is filled (`uiSmoke.ts`'
 * REVEAL_START_MS), and the whole wait.
 */
export interface LinkWaitBounds {
  readonly pollMs: number;
  readonly revealPollMs: number;
  readonly attachMs: number;
  readonly revealStartMs: number;
  readonly timeoutMs: number;
}
export const LINK_WAIT: LinkWaitBounds = { pollMs: POLL_MS, revealPollMs: 100, attachMs: 2 * 60 * 1000, revealStartMs: 3000, timeoutMs: 10 * 60 * 1000 };
/** The bound on the frames' read: LINK_FRAMES frames at 50 ms each. */
const LINK_FRAMES_TIMEOUT_MS = LINK_FRAMES * 50;
const READ_VIEWPORT = '({ innerWidth: window.innerWidth, innerHeight: window.innerHeight, devicePixelRatio: window.devicePixelRatio })';
const RESULT_GLOBAL: Readonly<Record<Exclude<MeasureArgs['route'], 'enter' | 'link'>, string>> = { spike: '__wiSpike', flight: '__wiFlight', bench: '__wiBench' };
const readResult = (a: MeasureArgs & { route: Exclude<MeasureArgs['route'], 'enter' | 'link'> }) => `(() => {
  const r = window.${RESULT_GLOBAL[a.route]}?.result;
  return r === undefined || r === null ? null : JSON.stringify(r);
})()`;
/** A shot's state: 'ready' once `__wiBench.shotReady`, the route's `{ error }` as JSON, or null while it runs. */
const READ_SHOT = `(() => {
  const b = window.__wiBench;
  if (b === undefined) return null;
  if (b.result !== null && b.result !== undefined && 'error' in b.result) return JSON.stringify({ error: b.result.error });
  return b.shotReady === true ? 'ready' : null;
})()`;

/** A page global as JSON, or null while the page has not set it. */
const READ_GLOBAL = (name: string) => `(() => {
  const r = window.${name};
  return r === undefined || r === null ? null : JSON.stringify(r);
})()`;

/** The world canvas's `data-renderer` values (one canvas expected), as the UI smoke reads them. */
const DRAWN_BY = `[...document.querySelectorAll('canvas[data-renderer]')].map((c) => c.dataset.renderer)`;

type Viewport = { innerWidth: number; innerHeight: number; devicePixelRatio: number };

/** `p`, or a rejection naming `what` after `ms`; the timer is cleared either way, so it never holds the process. */
export function withTimeout<T>(p: Promise<T>, ms: number, what: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error(`${what} timed out after ${ms} ms`)), ms); });
  return Promise.race([p, timeout]).finally(() => clearTimeout(timer));
}

/** One CDP call, bounded by CDP_CALL_TIMEOUT_MS or `ms` (cdp.ts's bodies stay as moved, ruling P4: the bound lives here). */
const call = (cdp: Cdp, method: string, params: Record<string, unknown> = {}, ms = CDP_CALL_TIMEOUT_MS) => withTimeout(cdp.send(method, params), ms, method);

async function evaluate<T>(cdp: Cdp, expression: string, ms = CDP_CALL_TIMEOUT_MS): Promise<T> {
  const r = await call(cdp, 'Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, ms);
  const ex = r['exceptionDetails'] as { text?: string; exception?: { description?: string } } | undefined;
  if (ex !== undefined) throw new Error(`page error: ${ex.exception?.description ?? ex.text ?? 'unknown'}`);
  return (r['result'] as { value?: unknown }).value as T;
}

/** The viewport once the fullscreen window has reached 1920 × 1080 @ 1, or its last value after VIEWPORT_SETTLE_MS. */
async function settledViewport(cdp: Cdp): Promise<Viewport> {
  const t0 = Date.now();
  for (;;) {
    const v = await evaluate<Viewport>(cdp, READ_VIEWPORT);
    if (viewportProblem(v) === null || Date.now() - t0 >= VIEWPORT_SETTLE_MS) return v;
    await sleep(250);
  }
}

/** The page's window through the browser target's Browser domain (`getWindowForTarget`, `setWindowBounds`). */
function windowControl(browser: Cdp, targetId: string): WindowControl {
  const get = () => call(browser, 'Browser.getWindowForTarget', { targetId });
  return {
    read: async () => (await get())['bounds'] as WindowBounds,
    set: async (bounds) => { await call(browser, 'Browser.setWindowBounds', { windowId: (await get())['windowId'] as number, bounds: { ...bounds } }); },
    sleep,
  };
}

// ---------------------------------------------------------------- the poll

/** Whether the measured page can still answer, and a promise that rejects the moment it cannot. */
export interface PageWatch {
  /** Rejects with the reason once Chrome exits, the tab crashes or DevTools detaches; never resolves. */
  readonly lost: Promise<never>;
  /** Why the page can no longer answer, or null while it can. */
  dead(): string | null;
}

/**
 * Watches our Chrome and its page target: the process's exit, `Inspector.targetCrashed` (an out-of-memory tab, for
 * example) and `Inspector.detached` (the target closed). The caller enables the Inspector domain.
 */
export function watchPage(cdp: Pick<Cdp, 'on'>, proc: ChildProcess): PageWatch {
  let why: string | null = null;
  let reject: (e: Error) => void = () => undefined;
  const lost = new Promise<never>((_, r) => { reject = r; });
  lost.catch(() => undefined); // observed through dead() as well; never an unhandled rejection
  const mark = (reason: string) => {
    if (why !== null) return;
    why = reason;
    reject(new Error(reason));
  };
  cdp.on('Inspector.targetCrashed', () => mark('the page crashed (Inspector.targetCrashed)'));
  cdp.on('Inspector.detached', (e) => mark(`DevTools detached from the page (${String(e['reason'] ?? 'unknown')})`));
  proc.once('exit', (code: number | null, signal: string | null) => mark(`Chrome exited (${code ?? signal}) during the run`));
  return {
    lost,
    dead: () => why ?? (running(proc) ? null : `Chrome exited (${proc.exitCode ?? proc.signalCode}) during the run`),
  };
}

export interface ResultPoll {
  /** One read of the route's result: its JSON text, or null while the page has none yet. */
  read(): Promise<string | null>;
  /** Why the page can no longer answer (`PageWatch.dead`), or null. */
  dead(): string | null;
  readonly pollMs: number;
  /** The bound on each read. */
  readonly callTimeoutMs: number;
  /** The overall bound (brief step 7: 15 min). */
  readonly timeoutMs: number;
}

const durationText = (ms: number) => (ms % 60_000 === 0 ? `${ms / 60_000} min` : `${ms} ms`);

/**
 * Polls `read` every `pollMs` until it returns a result. Each read is bounded, so the overall timeout is always
 * reached; a dead page fails at once; a read error (a page exception, a timeout) is kept and named in the timeout.
 */
export async function pollResult(o: ResultPoll): Promise<string> {
  const t0 = Date.now();
  let lastError: string | null = null;
  for (;;) {
    const why = o.dead();
    if (why !== null) throw new Error(`no result: ${why}${lastError === null ? '' : `; last read error: ${lastError}`}`);
    if (Date.now() - t0 > o.timeoutMs) {
      throw new Error(`no result within ${durationText(o.timeoutMs)}${lastError === null ? '' : `; last read error: ${lastError}`}`);
    }
    await sleep(o.pollMs);
    try {
      const text = await withTimeout(o.read(), o.callTimeoutMs, 'Runtime.evaluate');
      if (text !== null) return text;
    } catch (e) {
      lastError = e instanceof Error ? e.message : String(e);
    }
  }
}

/**
 * Why the link's wait must stop now (Step 3b, tools-link-ready), or null: a failure panel shows (its text); the test hook
 * has not attached `elapsedMs` into the wait, past `attachMs` (its message); or the page runs at an `rd()` other than the
 * requested RD (the page clamps `?rd` under a smaller store reservation's cap, `renderDistance.ts`), whose disc would
 * never fill at the requested RD.
 */
export function linkProblem(s: LinkState, requested: number, elapsedMs: number, attachMs: number): string | null {
  if (s.failed !== null) return `the page failed: ${s.failed}`;
  if (s.attach !== null) return elapsedMs > attachMs ? `the test hook did not attach within ${durationText(attachMs)}: ${s.attach}` : null;
  if (s.rd !== requested) return `the page runs at rd() ${s.rd}, not the requested RD ${requested} (the page clamped ?rd under a smaller store reservation's cap)`;
  return null;
}

/** The link page's reads (`main`'s CDP calls raced against the page lost; fakes on a fake clock in the unit test). */
export interface LinkWaitIo {
  read(): Promise<LinkState>;
  /** Why the page can no longer answer (`PageWatch.dead`), or null. */
  dead(): string | null;
  sleep(ms: number): Promise<void>;
  now(): number;
}

/**
 * The link route's wait (SP7f spec §10), in uiSmoke's order for its reveal shots: the disc filled at `rd()`, which must
 * be the requested RD; then a reveal started (they start a few frames after the lift), waited for at most
 * `revealStartMs` (a link with no spring column in its simulation distance waits out that bound); then the reveals ended,
 * the disc still filled. It fails at once on a dead page or on `linkProblem`; a read error is kept and named at the
 * overall bound.
 */
export async function waitLinkReady(io: LinkWaitIo, rd: number, b: LinkWaitBounds = LINK_WAIT): Promise<void> {
  const t0 = io.now();
  let lastError: string | null = null;
  let settledAt: number | null = null;
  let started = false;
  const last = () => (lastError === null ? '' : `; last read error: ${lastError}`);
  for (;;) {
    const why = io.dead();
    if (why !== null) throw new Error(`no result: ${why}${last()}`);
    if (io.now() - t0 > b.timeoutMs) throw new Error(`no result within ${durationText(b.timeoutMs)}${last()}`);
    await io.sleep(settledAt !== null && !started ? b.revealPollMs : b.pollMs);
    let s: LinkState;
    try {
      s = await io.read();
    } catch (e) {
      lastError = e instanceof Error ? e.message : String(e);
      continue;
    }
    const problem = linkProblem(s, rd, io.now() - t0, b.attachMs);
    if (problem !== null) throw new Error(problem);
    if (s.attach !== null || s.filled !== s.rd) {
      // Not filled, or no longer: the wait for a reveal to start counts from the fill that lasts.
      settledAt = null;
      continue;
    }
    settledAt ??= io.now();
    if (!started) started = (s.revealActive ?? 0) > 0 || io.now() - settledAt >= b.revealStartMs;
    if (started && s.revealActive === 0) return;
  }
}

/** The new-world leg's page actions, over CDP in `runEnter` and over fakes in the unit test. */
export interface NewWorldIo {
  /** Loads `path` as a fresh page. */
  open(path: string): Promise<void>;
  /** Clicks the element `#id` once it exists and shows. */
  click(id: string): Promise<void>;
  /** The revealed world page's `window.__wiEnterResult` (a page's `{ error }` rejects). */
  result(): Promise<EnterResult>;
}

/**
 * The new world from the start screen (SP5b spec §6.2): `ENTER_NEW_WORLD_PATH`, New world (`#start-new`), Create
 * (`#new-create`) with the proposed name, a random seed and the default preset, then the new world's `revealMs`
 * (`newWorldRevealMs`).
 */
export async function newWorldLeg(io: NewWorldIo): Promise<number | null> {
  await io.open(ENTER_NEW_WORLD_PATH);
  await io.click('start-new');
  await io.click('new-create');
  return (await io.result()).revealMs;
}

/** Clicks `#id` when it exists and no ancestor is hidden; false while it does not. */
const CLICK_SHOWN = (id: string) => `(() => {
  const e = document.getElementById(${JSON.stringify(id)});
  if (e === null || e.closest('[hidden]') !== null) return false;
  e.click();
  return true;
})()`;

/**
 * The enter route's pages (SP5b spec §6.2), each a fresh page load polled for its own global: the setup page
 * (`__wiEnter`: the saved world and its pose), six pairs of (a) and (b) in `enterOrder` (`__wiEnterResult`), each load's
 * `machineTelemetry` read as its result arrives, the new world from the start screen (`newWorldLeg`), then the end page
 * (`wi10-bench` deleted, the new world with it). A page's `{ error }` stops the run.
 */
async function runEnter(o: { readonly cdp: Cdp; readonly base: string; readonly setupPath: string; readonly watch: PageWatch }): Promise<{ pairs: EnterPair[]; loads: LoadTelemetry[]; newWorldRevealMs: number | null }> {
  const open = async (path: string, global: '__wiEnter' | '__wiEnterResult'): Promise<void> => {
    // The previous document's value never answers for the next one.
    await evaluate(o.cdp, `delete window.${global}; true`);
    const url = new URL(path, o.base).href;
    console.log(`navigating to ${url}`);
    await call(o.cdp, 'Page.navigate', { url });
  };
  const poll = async (expression: string, what: string): Promise<string> => pollResult({
    read: () => Promise.race([evaluate<string | null>(o.cdp, expression), o.watch.lost]),
    dead: o.watch.dead,
    pollMs: POLL_MS,
    callTimeoutMs: CDP_CALL_TIMEOUT_MS,
    timeoutMs: ENTER_PAGE_TIMEOUT_MS,
  }).catch((e: unknown) => { throw new Error(`${what}: ${e instanceof Error ? e.message : String(e)}`); });
  const resultOf = async <T>(path: string, global: '__wiEnter' | '__wiEnterResult'): Promise<T> => {
    const v = JSON.parse(await poll(READ_GLOBAL(global), path)) as Record<string, unknown>;
    if ('error' in v) throw new Error(`${path}: ${String(v['error'])}`);
    return v as T;
  };
  const page = async <T>(path: string, global: '__wiEnter' | '__wiEnterResult'): Promise<T> => {
    await open(path, global);
    return resultOf<T>(path, global);
  };
  const setup = await page<EnterSetup>(o.setupPath, '__wiEnter');
  console.log(`saved world ${setup.worldId} at ${setup.pose.x}, ${setup.pose.y}, ${setup.pose.z} (yaw ${setup.pose.yaw}, pitch ${setup.pose.pitch})`);
  const paths = enterPaths(setup);
  const pairs: EnterPair[] = [];
  const loads: LoadTelemetry[] = [];
  const name = (leg: EnterLeg) => (leg === 'unsaved' ? '(a)' : '(b)');
  for (let i = 0; i < ENTER_PAIRS; i++) {
    const got: Partial<Record<EnterLeg, EnterResult>> = {};
    for (const leg of enterOrder(i)) {
      const r = await page<EnterResult>(paths[leg], '__wiEnterResult');
      got[leg] = r;
      const t: LoadTelemetry = { pair: i, leg, at: Date.now(), ...machineTelemetry() };
      loads.push(t);
      console.log(`  ${name(leg)} ${r.revealMs} ms; CPU ${t.cpuMHz === null ? 'n/a' : `${t.cpuMHz.toFixed(0)} MHz`}, package ${t.pkgTempC === null ? 'n/a' : `${t.pkgTempC} °C`}`);
    }
    const p: EnterPair = { unsaved: got.unsaved!, saved: got.saved! };
    pairs.push(p);
    const order = enterOrder(i).map(name).join(' then ');
    console.log(`pair ${i + 1}/${ENTER_PAIRS} (${order}): (a) ${p.unsaved.revealMs} ms, (b) ${p.saved.revealMs} ms${i === 0 ? ' (discarded: the cold cache)' : ''}`);
  }
  const newWorldRevealMs = await newWorldLeg({
    open: (path) => open(path, '__wiEnterResult'),
    click: async (id) => {
      await poll(`(${CLICK_SHOWN(id)}) ? 'clicked' : null`, `#${id}`);
    },
    result: () => resultOf<EnterResult>('the new world', '__wiEnterResult'),
  });
  console.log(`the new world from the start screen: ${newWorldRevealMs} ms`);
  await page<{ ended: true }>(ENTER_END_PATH, '__wiEnter');
  return { pairs, loads, newWorldRevealMs };
}

// ---------------------------------------------------------------- the machine

/** `prime-select query`, trimmed, or null when the command is missing or fails. Never run with an argument. */
function primeProfile(): string | null {
  try {
    const out = execFileSync('prime-select', ['query'], { encoding: 'utf8', timeout: 10000, stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    return out === '' ? null : out;
  } catch {
    return null;
  }
}

function uptimeText(): string {
  try {
    return execFileSync('uptime', [], { encoding: 'utf8', timeout: 5000 }).trim();
  } catch {
    return `load average ${loadavg().map((n) => n.toFixed(2)).join(', ')}`;
  }
}

// ---------------------------------------------------------------- main

async function main(argv: readonly string[]): Promise<number> {
  const a = parseMeasureArgs(argv);
  if ((process.env['DISPLAY'] ?? '') === '' && (process.env['WAYLAND_DISPLAY'] ?? '') === '') {
    console.error('refused: no DISPLAY or WAYLAND_DISPLAY; the cells run headful, since headless rAF is not tied to the display');
    return 2;
  }
  const loadAvg1Before = loadavg()[0]!;
  if (loadAvg1Before > MEASURE_LOAD_MAX) {
    console.error(`refused: the 1-minute load average ${loadAvg1Before.toFixed(2)} is above ${MEASURE_LOAD_MAX}; keep the machine quiet\n${uptimeText()}`);
    return 2;
  }
  const wayland = nativeWayland(process.env, a);
  const ozonePlatform = wayland ? 'wayland' : 'x11';
  const prime = primeProfile();
  const shaderCache = shaderCacheOf(a);
  const env = launchEnv(a.gpu, prime, shaderCache);

  let chrome: ChromeHandle | null = null;
  let cdp: Cdp | null = null;
  let browserCdp: Cdp | null = null;
  let profile: string | null = null;
  const consoleErrors: string[] = [];
  const cleanup = async () => {
    cdp?.close();
    browserCdp?.close();
    if (chrome !== null && running(chrome.proc)) {
      try {
        const browser = await connect(chrome.wsUrl);
        await Promise.race([browser.send('Browser.close'), sleep(3000)]).catch(() => undefined);
        browser.close();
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
    if (!a.skipBuild) await npmBuild();
    const server = await startPreview(await freePort());
    console.log(`vite preview (pid ${server.proc.pid}) on ${server.url}`);
    profile = mkdtempSync(join(tmpdir(), 'wi10-measure-chrome-'));
    chrome = await startChrome({ headless: false, profileDir: profile, args: chromeArgs(a, profile), env });
    const envText = Object.keys(env).length === 0 ? 'no extra environment' : Object.entries(env).map(([k, v]) => `${k}=${v}`).join(' ');
    console.log(`headful Chrome (pid ${chrome.proc.pid}) with DevTools on port ${chrome.port}, profile ${profile}, PRIME ${prime ?? 'unknown'}, ${shaderCache} shader cache, ${envText}, ${wayland ? 'native Wayland' : a.ozoneX11 ? 'XWayland (--ozone-platform=x11)' : 'X11'}`);
    const version = await (await fetch(`http://127.0.0.1:${chrome.port}/json/version`)).json() as { Browser?: string };
    const chromeVersion = version.Browser ?? 'unknown';
    const targets = await (await fetch(`http://127.0.0.1:${chrome.port}/json/list`)).json() as Array<{ type: string; id: string; webSocketDebuggerUrl: string }>;
    const target = targets.find((t) => t.type === 'page');
    if (target === undefined) throw new Error('Chrome has no page target');
    cdp = await connect(target.webSocketDebuggerUrl);
    cdp.on('Runtime.exceptionThrown', (e) => {
      const d = e['exceptionDetails'] as { text?: string; exception?: { description?: string } };
      consoleErrors.push(`exception: ${d.exception?.description ?? d.text ?? ''}`);
    });
    cdp.on('Runtime.consoleAPICalled', (e) => {
      if (e['type'] !== 'error') return;
      consoleErrors.push(`console.error: ${(e['args'] as Array<{ value?: unknown; description?: string }>).map((x) => String(x.value ?? x.description)).join(' ')}`);
    });
    cdp.on('Log.entryAdded', (e) => {
      const entry = e['entry'] as { level: string; text: string; url?: string };
      if (entry.level !== 'error' || ignoredLog(entry.text, entry.url)) return;
      consoleErrors.push(`log: ${entry.text}${entry.url === undefined ? '' : ` (${entry.url})`}`);
    });
    const watch = watchPage(cdp, chrome.proc);
    await call(cdp, 'Runtime.enable');
    await call(cdp, 'Log.enable');
    await call(cdp, 'Inspector.enable');

    const renderer = await evaluate<string>(cdp, PROBE_RENDERER);
    console.log(`renderer: ${renderer}`);
    if (!gpuMatches(a.gpu, renderer)) {
      console.error(`refused: the renderer does not name the ${a.gpu === 'iris' ? 'Iris Xe' : 'NVIDIA RTX'}; PRIME profile: ${prime ?? 'unknown'}`);
      if (a.gpu === 'iris' && prime === 'nvidia') {
        console.error('the Iris Xe needs the PRIME profile on-demand (sudo prime-select on-demand, then log out and in); the user switches it');
      }
      return 1;
    }
    browserCdp = await connect(chrome.wsUrl);
    const win = windowControl(browserCdp, target.id);
    const { bounds: placed, attempts } = await placeWindow(win);
    const how = attempts === 0 ? 'as opened' : `after ${attempts} placement attempt${attempts === 1 ? '' : 's'}`;
    console.log(`window: ${placed.windowState ?? 'unknown'} at ${placed.left ?? '?'},${placed.top ?? '?'} ${placed.width ?? '?'}x${placed.height ?? '?'}, ${how}`);
    if (wayland) console.log('window check skipped: native Wayland ignores CDP\'s left and top; the pacing gate proves the display');
    const misplaced = windowCheck(placed, wayland);
    if (misplaced !== null) {
      console.error(`refused: ${misplaced}, ${how}`);
      return 1;
    }
    const vp = await settledViewport(cdp);
    console.log(`viewport: ${vp.innerWidth}x${vp.innerHeight}@${vp.devicePixelRatio}`);
    const problem = viewportProblem(vp);
    if (problem !== null) {
      console.error(`refused: ${problem}`);
      return 1;
    }
    const paceIntervals = await evaluate<number[]>(cdp, PACE_PROBE);
    const paceProbeMs = medianOf(paceIntervals);
    const sorted = [...paceIntervals].sort((x, y) => x - y);
    const pct = (p: number) => sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))]?.toFixed(3) ?? 'n/a';
    console.log(`display interval: median ${paceProbeMs === null ? 'n/a' : paceProbeMs.toFixed(3)} ms over ${paceIntervals.length} rAF intervals (p5 ${pct(0.05)}, p95 ${pct(0.95)})`);
    const unpaced = paceProblem(paceIntervals);
    if (unpaced !== null) {
      console.error(`refused: ${unpaced}; make eDP-1 the display the window opens on (the user's action)`);
      return 1;
    }
    if (a.probeOnly) return 0;
    // The tool's fields of every JSON this run writes (`toolFields`), read at its end.
    const toolOf = (loadAvg1After: number, windowBounds: WindowBounds, viewport: Viewport): ToolFields => toolFields({
      loadAvg1Before, loadAvg1After, chromeVersion, shaderCache, ozonePlatform, paceProbeMs, window: windowBounds, viewport, consoleErrors,
      provenance: cellProvenanceFor(a, renderer, paceProbeMs),
    });

    if (a.route === 'enter') {
      // A world page's leave guard asks only after a user gesture, which CDP never gives; any dialog is accepted anyway.
      const pageCdp = cdp;
      pageCdp.on('Page.javascriptDialogOpening', () => { void call(pageCdp, 'Page.handleJavaScriptDialog', { accept: true }).catch(() => undefined); });
      await call(cdp, 'Page.enable');
      const run = await runEnter({ cdp, base: server.url, setupPath: routePath(a), watch }).catch((e: unknown) => {
        throw new Error(`${e instanceof Error ? e.message : String(e)}${consoleErrors.length === 0 ? '' : `; console errors:\n${consoleErrors.join('\n')}`}`);
      });
      const loadAvg1After = loadavg()[0]!;
      const viewport = await evaluate<Viewport>(cdp, READ_VIEWPORT);
      const windowBounds = await win.read();
      const result = {
        ...enterSummary(run.pairs, { gpu: a.gpu, renderer, shaderCache, newWorldRevealMs: run.newWorldRevealMs }),
        loads: run.loads,
        ...toolOf(loadAvg1After, windowBounds, viewport),
      };
      const file = join(ROOT, ASSETS, outputName(a));
      mkdirSync(join(ROOT, ASSETS), { recursive: true });
      writeFileSync(file, `${JSON.stringify(result, null, 2)}\n`);
      console.log(`wrote ${file}`);
      console.log(enterLine(result));
      for (const w of endOfRunWarnings({ loadAvg1After, window: windowBounds, viewport, consoleErrors, displayIntervalMs: null, nativeWayland: wayland }, 'cell')) console.warn(`WARNING: ${w}`);
      return 0;
    }
    if (a.route === 'link') {
      // Frames at a review link (SP7f spec §10; never a gated cell): the link with the test hook at the RD, its disc
      // filled and its reveals ended (`waitLinkReady`), then LINK_FRAMES rAF intervals and the main thread's V8 heap
      // (information only, R61).
      const path = linkPath(a);
      const linkUrl = new URL(path, server.url).href;
      console.log(`navigating to ${linkUrl}`);
      // Raced against the page lost, as the leg runner's: a send on a closed socket would wait out its whole bound.
      await Promise.race([call(cdp, 'Page.navigate', { url: linkUrl }), watch.lost]);
      const page = cdp;
      await waitLinkReady({ read: () => Promise.race([evaluate<LinkState>(page, LINK_STATE), watch.lost]), dead: watch.dead, sleep, now: Date.now }, a.rd!).catch((e: unknown) => {
        throw new Error(`the link's disc filled at RD ${a.rd}, its reveals started and ended: ${e instanceof Error ? e.message : String(e)}${consoleErrors.length === 0 ? '' : `; console errors:\n${consoleErrors.join('\n')}`}`);
      });
      const frames = linkFrames(await evaluate<number[]>(cdp, LINK_FRAMES_PROBE, LINK_FRAMES_TIMEOUT_MS), paceProbeMs);
      const jsHeapUsedMB = await evaluate<number | null>(cdp, READ_HEAP_MB);
      const result = {
        route: 'link', name: a.name, link: a.link, path, rd: a.rd, frameP95: frames.frameP95, over33: frames.over33, jsHeapUsedMB, renderer,
        frames: frames.frames, ...toolOf(loadavg()[0]!, await win.read(), await evaluate<Viewport>(cdp, READ_VIEWPORT)),
      };
      const file = join(ROOT, ASSETS, outputName(a));
      mkdirSync(join(ROOT, ASSETS), { recursive: true });
      writeFileSync(file, `${JSON.stringify(result, null, 2)}\n`);
      console.log(`wrote ${file}`);
      console.log(`${a.name} at RD ${a.rd}: frame p95 ${frames.frameP95 === null ? 'n/a' : `${frames.frameP95.toFixed(3)} ms`} and over 33 ms ${frames.over33} of ${frames.frames.length} (snapped to the probe's ${paceProbeMs === null ? 'n/a' : paceProbeMs.toFixed(3)} ms, as G1), JS heap ${jsHeapUsedMB === null ? 'n/a' : `${jsHeapUsedMB.toFixed(1)} MiB`}`);
      for (const w of endOfRunWarnings({ ...result, displayIntervalMs: null, nativeWayland: wayland }, 'cell')) console.warn(`WARNING: ${w}`);
      return 0;
    }
    const route = a.route;
    if (a.legs !== null) {
      // A leg run (SP7d spec §6.2): one fresh page load per unit in the same tab, each polled for its own JSON (the
      // previous document's never answers), read against its band and re-run once when out of band or in error
      // (`runLegs`); never a gated cell. It exits 1 when a unit erred twice or its sound does not count (`legExitCode`),
      // else 0 (data, never a gate).
      const legs = a.legs;
      const page = cdp;
      const run = await runLegs({
        run: async (unit) => {
          // Raced against the page lost: a send on a closed socket would wait out its whole bound (Step 3b).
          await Promise.race([evaluate(page, 'delete window.__wiBench; true'), watch.lost]);
          const unitUrl = new URL(unitRoutePath(a, unit), server.url).href;
          console.log(`navigating to ${unitUrl}`);
          await Promise.race([call(page, 'Page.navigate', { url: unitUrl }), watch.lost]);
          return pollResult({
            read: () => Promise.race([evaluate<string | null>(page, readResult({ ...a, route: 'bench' })), watch.lost]),
            dead: watch.dead,
            pollMs: POLL_MS,
            callTimeoutMs: CDP_CALL_TIMEOUT_MS,
            timeoutMs: RESULT_TIMEOUT_MS,
          });
        },
        dead: watch.dead,
      }, legs, (line) => console.log(line), a.sound ? soundProblem : undefined).catch((e: unknown) => {
        // The page is gone, not what was measured on it: written under a name of its own, then the loss is the run's error.
        if (e instanceof LegRunLost && e.measured) {
          const lostFile = join(ROOT, ASSETS, lostOutputName(a));
          mkdirSync(join(ROOT, ASSETS), { recursive: true });
          writeFileSync(lostFile, `${JSON.stringify(lostRunFile(e, legs, toolOf(loadavg()[0]!, placed, vp)), null, 2)}\n`);
          console.error(`wrote the units measured before the page was lost: ${lostFile}`);
        }
        throw e;
      });
      const loadAvg1After = loadavg()[0]!;
      const viewport = await evaluate<Viewport>(cdp, READ_VIEWPORT);
      const windowBounds = await win.read();
      const result = legRunFile(run, legs, toolOf(loadAvg1After, windowBounds, viewport));
      const file = join(ROOT, ASSETS, outputName(a));
      mkdirSync(join(ROOT, ASSETS), { recursive: true });
      writeFileSync(file, `${JSON.stringify(result, null, 2)}\n`);
      console.log(`wrote ${file}`);
      const warnings = endOfRunWarnings({
        loadAvg1After, window: windowBounds, viewport, consoleErrors, displayIntervalMs: null, nativeWayland: wayland, unitIntervals: run.intervals,
      }, 'cell');
      for (const w of warnings) console.warn(`WARNING: ${w}`);
      const code = legExitCode(run);
      const erred = Object.keys(run.errors);
      if (erred.length > 0) console.error(`${erred.join(', ')} erred twice; the file is written, the run exits 1`);
      if (run.soundProblems !== undefined) console.error(`${Object.values(run.soundProblems).join('\n')}\nthe file is written, the run exits 1`);
      return code;
    }
    const url = new URL(routePath(a), server.url).href;
    console.log(`navigating to ${url}`);
    await call(cdp, 'Page.navigate', { url });
    const page = cdp;
    const file = join(ROOT, ASSETS, outputName(a));
    if (a.shot !== null) {
      // The review shot (SP4b spec §8.7): the bench froze at the shot's moment and stopped its loop, so the canvas holds it.
      const state = await pollResult({
        read: () => Promise.race([evaluate<string | null>(page, READ_SHOT), watch.lost]),
        dead: watch.dead,
        pollMs: POLL_MS,
        callTimeoutMs: CDP_CALL_TIMEOUT_MS,
        timeoutMs: RESULT_TIMEOUT_MS,
      });
      if (state !== 'ready') throw new Error(`the bench failed before the shot: ${state}`);
      // The renderer that drew, not only the one the URL asked for (parseMeasureArgs makes --renderer non-null here).
      const wrongRenderer = drawnByProblem(a.renderer!, await evaluate<string[]>(cdp, DRAWN_BY));
      if (wrongRenderer !== null) {
        console.error(`refused: ${wrongRenderer}; no shot written`);
        return 1;
      }
      const shot = await call(cdp, 'Page.captureScreenshot', { format: 'png' });
      mkdirSync(join(ROOT, ASSETS), { recursive: true });
      writeFileSync(file, Buffer.from(String(shot['data']), 'base64'));
      console.log(`wrote ${file}`);
      const warnings = endOfRunWarnings({
        loadAvg1After: loadavg()[0]!, window: await win.read(), viewport: await evaluate<Viewport>(cdp, READ_VIEWPORT), consoleErrors,
        displayIntervalMs: null, nativeWayland: wayland,
      }, 'shot');
      for (const w of warnings) console.warn(`WARNING: ${w}`);
      return 0;
    }
    const text = await pollResult({
      read: () => Promise.race([evaluate<string | null>(page, readResult({ ...a, route })), watch.lost]),
      dead: watch.dead,
      pollMs: POLL_MS,
      callTimeoutMs: CDP_CALL_TIMEOUT_MS,
      timeoutMs: RESULT_TIMEOUT_MS,
    }).catch((e: unknown) => {
      throw new Error(`${e instanceof Error ? e.message : String(e)}${consoleErrors.length === 0 ? '' : `; console errors:\n${consoleErrors.join('\n')}`}`);
    });
    const loadAvg1After = loadavg()[0]!;
    const viewport = await evaluate<Viewport>(cdp, READ_VIEWPORT);
    const windowBounds = await win.read();
    const result = scriptFile(JSON.parse(text) as Record<string, unknown>, toolOf(loadAvg1After, windowBounds, viewport));
    mkdirSync(join(ROOT, ASSETS), { recursive: true });
    writeFileSync(file, `${JSON.stringify(result, null, 2)}\n`);
    console.log(`wrote ${file}`);
    if (a.route === 'spike') console.log(`verdict: ${JSON.stringify(result['verdict'] ?? null)}`);
    else if (a.route === 'bench') console.log(benchLine(result));
    else console.log(flightLine(result));
    const displayIntervalMs = numberAt(result, ['displayIntervalMs']) ?? null;
    for (const w of endOfRunWarnings({ loadAvg1After, window: windowBounds, viewport, consoleErrors, displayIntervalMs, nativeWayland: wayland }, 'cell')) console.warn(`WARNING: ${w}`);
    const tooFew = a.sound ? soundProblem(null, result) : null;
    if (tooFew === null) return 0;
    console.error(`${tooFew}; the file is written, the run exits 1`);
    return 1;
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
