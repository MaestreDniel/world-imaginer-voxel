# SP8c, part 1: effects and ambience — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The world sounds: steps, blocks, water and lava, 16 places that follow the player, an echo under a roof, and volumes, all made by our own code.

**Architecture:** Pure recipes (`src/audio/synth/`) run in a worker of their own. Pure rules (`src/audio/model/`) decide what sounds, and when. Only `src/sound/` touches WebAudio. `src/ui/world/worldSound.ts` joins them, behind one guard. No new dependency.

**Spec:** `docs/superpowers/specs/2027-01-01-sp8c1-effects-and-ambience-design.md`, approved with 1a, 2a, 3a; cited **D §n**. Binding. The master spec `2026-09-26-architecture-design.md` is **M:line**. Code is cited at 7fb80ad4; follow the symbol if a line moved.

**Before task 1:** `main` takes SP8b1 (the controller, at the user's word), then `sp8c1/sound` takes `main`. Nobody starts before both.

**Sources, read only.** `$MAIN` is the main checkout (first line of `git worktree list`), `$WORK` the folder outside the projects' one where all that is generated goes (the controller gives its path), and `$S` is `$WORK/wiv-sp8c1-samples`. Port the recipe and its numbers; never the file.

| What | Where |
|---|---|
| Fast kit, places' beds, player | `$S/trials/layers-pOQP/`: `k2.src.mjs`; `amb.src.mjs` (furnace, jungle, cave), `rest.src.mjs` (the others); `play.mjs`; `det.mjs` (`log`, `pow`, `tan`, `tanh`); `an.mjs`, `orig.mjs`, `sweep.mjs` (measures) |
| The river, clear again (the user's choice) | `$S/samples/ronda7/final/`: `NOTE.md`, `trial/rio.det.mjs`; its measures in `../judge/lib.mjs` |
| The chosen blocks | `$S/samples/`: `ronda2/blocks-1.mjs` (stone 2, sand 3, snow 2), `ronda2/blocks-2.mjs` (wood 2, glass 3), `blocks/sounds.mjs` (grass 1, water 1: its `A`) |
| The chosen places: figures, loose sounds | `$S/samples/ronda3/{open,wet,deep}.mjs`, `ronda5/horno.mjs` (`horno-a`); `kit.mjs` |
| Browser trials; readings | `$S/trials/audiolab.lzxo/`; `$MAIN/.superpowers/sp8c1/{layers,seams,browser}.md` |

**Amends D** (details; nothing the user approved changes):
- §4.2: −19.5 dB holds at Ambience 50, so the bus is −7.5 dB at 100 (§7.2's "100 is 12 dB more").
- §5.1: the old and new block come from the reply's entries (`prev`, `next`), and from the generated value where an entry is `NO_ENTRY`. So the three exceptions come out right; they stay as tests.
- §5.3: the high wind is the mountain's lowest loop at a place's loudness, −20 LUFS, less 4 dB. Nobody has heard it: it is in the midway clips.
- §4.2: the user heard four places by layers. Jungle, volcano and cave stay as they were; the river had lost its clarity, and its mended version was accepted. So a bed may have two channels (`stereo`), and the river has three such beds, 2.27 MB. The second voice of a one-channel bed plays at pitch 1, as in what was accepted, not at 0.97.
- §5.3: the first answer, in a world or after a teleport, asks for its places at once. The 0.5 s of waiting, half of §9's 1 s, are for borders.
- §8.1, §9: every new unit file goes to **`heavy-b`**, the lock's too (no arch test). `shards.test.ts` sends a file of unknown cost to the shard with the least cost. That is `heavy-b`: 4:44 on an EPYC 7763, set by `surfaceFuzz` alone, with about 40 s idle on its other workers.
- §9: the two metric files go to **`waterfalls-light-slice-0`** (4:26 at most on a 7763, about 6 s more, of 4:40). As SP8b1 leaves the table, `terrain-surface-large-slice-1` and `region-params` take nothing more.
- §9: no sound in the flight, in an enter-bench load or with `shot=1`.
- §10: AU1 and AU2, which no task there names, are 21b.

## Order

D's numbers; thirteen of its tasks are cut in two or three. Lanes: **A** synthesis, **B** player and page, **C** listener, rules, some places.

| Wave | A | B | C |
|---|---|---|---|
| 1 | 2 | 1a → 1b | 18a |
| 2 | 3a → 4a | 8a | 20a → 18b |
| 3 | 4b → 5a | 7 → 8b | 20b → 19 |
| 4 | 5b → 6 | 22a → 22b | 21a → 3b |
| 5 | 9 → 10 | 8c, once 9 is merged | – |
| 6 | 11 → 12 → 15a | 23a | 13 → 14 |
| 7 | 15b | 23b | – |
| 8 | 21b | 16a → 16b | 24a |
| 9 | 17, with the user | – | – |
| 10 | 24b → 24c → 25 | – | – |

**A task needs** the makers of what it uses from its interface blocks, and the task before it in its lane. Besides: 8a 3a, 8b 4b, 15b all the places, 18b 20a, 21b 18b, 22a 7, 24b 17. **S** runs only if `check` asks for it.

- **Battery** after every fifth merge, on the merged branch, whatever the wave: eight, the last in 25.
- **A lane:** `git worktree add $WORK/wiv-sp8c1-t<n> -b sp8c1/t<n> sp8c1/sound`, `node_modules` linked to the main checkout's. Within a wave the lists of files meet only in the shared files.
- **Shared files.** `unitShards.mjs`, `metricShards.mjs`, `shards.test.ts`: keep both sides' names, then correct the counts. **The place five** (`src/audio/places/index.ts`, `src/audio/synth/index.ts`, `src/audio/synth/draws.ts`, `test/harness/soundFigures.ts`, `test/sounds.lock.json`): one row a sound, keep both. The two lock files are written by their commands alone: at a merge take a side and accept again.
- **Merging and pushing.** The controller merges one lane at a time, reruns its tests, **pushes `sp8c1/sound` after each merge** (never a lane's branch) and reads its CI run before it merges a task that needs that one. **No push while a cold pair of CI runs is measured.** 4a, 7, 16a, 23a and 24b change a file that selects every test; 1a, 2 and 18a select about half.
- **Jobs the controller reads,** with the processor each log names; the limits are for an EPYC 7763:
  - `check` after 2, 4a and 23a: over 4:55, task S at once;
  - `heavy-b` after 4a, 7, 23a and 16a: over 4:50, the new files' seconds go into `FILE_COST` in one commit, and the files where `shards.test.ts` then says;
  - `waterfalls-light-slice-0` after 23a: over 4:40, or any job over 5:00, the user decides.
- **Midway stops nobody.** Only 24b to 25 wait for the answer; a place rejected is a new task (D §10).
- **If it runs over, drop in order** (D §10): the horn's slide (15b), own recipes for the six relatives (6), making ahead of need (23a).
- **At 25 minutes** stop adding, commit what passes and report the rest, which becomes a task. The likeliest, with what may be left: 10 `clips`; 15a the coast; 16a the layer buttons and echo switches; 19 ahead of need; 23a the page's seams; 23b the smoke; 24a the tools.

## Global constraints

The controller gives each agent its task, this section, the commands, the interface blocks its **Interfaces** line names, and **Recipes** where that line says so.

- **No gate, sample or golden is loosened.** A missed bound (D §9) goes to the user, with its number. `GENERATOR_VERSION` and every golden stay as they are.
- **No audio file in the repository or a worktree,** not for a moment: `test/arch/banned.test.ts` refuses it. They go under `$S`.
- **Determinism:** `src/audio/` uses only `+ − × ÷`, `MATH_ALLOWED` (`test/arch/rules/banned.ts`) and `core/detMath`. Sounds are seeded from `AUDIO_SEED` and the key, never from the world. Random play takes a `Rand` given by the caller: in `ui/`, `createRand(Math.random() * 2 ** 32 >>> 0)`.
- **Layers** are held by `test/arch/rules/imports.ts`: `audio` imports `core`, `audio` and `world/blocks` alone; `engine` takes `audio` as types only and starts the worker; WebAudio names stay in `sound/`.
- **The main bundle holds no recipe:** nothing in `src/` but `soundHandler.ts` imports `audio/synth/`. `createRand` is outside it, in `src/audio/rand.ts`. A file the bundle does hold needs a browser row or a line in `NO_BROWSER_ROW` (`test/harness/browserMap.ts`), or arch is red.
- **Nothing in the sound may end the world** (D §7.4), and nothing of it calls `setTimeout` or `setInterval`.
- **At rest no allocation:** what runs each frame writes into arrays and objects made once. `zeroAlloc`'s bound stays.
- **CI:** 360 s on two cold full passes, every job under 5:00, 20 jobs; none of the three is raised and **no job is added**. **A task that adds a unit file** names it in `heavy-b`, in `.github/scripts/unitShards.mjs` and in `test/unit/shards.test.ts` (its list and count), which its Files list does not repeat; if that test names another shard, in that one. It writes nothing in `test/harness/fileCost.ts`: a change there selects all 510 rows. The new unit files together stay under 20 s on the laptop of waiting time, with six workers (the user's rulings of 2027-01-02, D §9).
- **Laptop:** a task runs only the tests it touches, one heavy command at a time under `H`; the rest runs on GitHub. Never touch a process you did not start; start no system service; ports 5183, 4190, 4211 and 4173 are taken.
- **Browser windows.** The smoke is headless. `laptopParts.ts` L3 to L6, LA and LS open Chrome: **no agent runs them,** but the controller or the user, after the user's yes.
- **Git:** stage explicit paths; no force push; no merge into `main` without the user's word. No person's name, e-mail or home path in a file. Commits end with the session's attribution lines.

## Commands

Before wave 1 the controller writes `$MAIN/.superpowers/sp8c1/h.sh`:

```bash
#!/bin/bash
exec flock "$(dirname "$0")/../sdd/heavy.lock" systemd-run --user --scope -q -p MemoryMax=6G -p MemorySwapMax=512M "$@"
```

`H <command>` stands for `bash $MAIN/.superpowers/sp8c1/h.sh <command>`; write `$MAIN`, `$S` and `H` out in every call. `free -m` must show 6,000 MB available. `laptopParts.ts` takes the lock itself: never under `H`.

```bash
npx vitest run --project unit test/unit/<file>            # one file: no H
npx vitest run --project arch
npm run typecheck
node test/tools/select.ts --base sp8c1/sound              # what the change touches
H npm test -- --maxWorkers=6 && H npm run build           # battery
H npx vitest run --project metrics-quick --maxWorkers=6 test/metrics/<file>
npm run test:accept-sounds        # from 4a; also test:accept-thresholds
H node test/tools/uiSmoke.ts      # headless: 16a, 16b, 23b, 24b
```

**The usual checks,** before every commit: typecheck, arch, and the unit files of the task's list. All pass.

**Clock check,** before the bench: `/sys/class/power_supply/ADP1/online` is 1; 16 s of 20 busy threads, clocks read while busy. Near 1.3 GHz below 70 °C, stop and ask for the reset.

## Review Focus

The failures most likely to bite, and the task whose tests hold each:
1. Hide, show, K and a click within one 50 ms fade: a late fade suspends a tab that came back, or a click wakes a muted game (22b).
2. The wrong block heard: undo with `generatedExpect`, `revert` with `still` over generated ice, a click on generated ice, a bucket answered `'permanent'` (20b).
3. Five ticks in a frame, teleport, F, late snap, unstuck: a false landing, or a 60-block fall that lands silent (21a).
4. Flight at 384 blocks a second, or a worker that dies between two places: places made and dropped without end, or the forest heard in the abyss (7, 19, 23b).
5. A throw in the sound ends the world, or a failed load leaves beds and a worker alive (23b).
6. y 400 and y −65, where `lightAt` throws `RangeError` (18a).

## Interfaces

Names and signatures are final: a task that must change one stops and tells the controller. All are exported. Fields are `readonly`, but in the objects filled again and again: `SoundAsk`, `Scene`, `SoundCounts`, and what the director, the feet and the frame are given. Seconds, dB and blocks. Each block: its file, its maker → its users.

**Keys** · `src/audio/keys.ts` · 2 → all
```ts
const SOUND_SETS = ['stone', 'grass', 'sand', 'wood', 'snow', 'glass', 'dirt', 'gravel', 'abyss', 'wool', 'mud', 'ash'] as const;
const BLOCK_ACTS = ['step', 'break', 'place'] as const; const ECHO_IDS = ['tunnel', 'cave', 'air'] as const;
const PLACES = ['meadow', 'forest', 'forest-night', 'jungle', 'swamp', 'savanna', 'desert', 'snow', 'mountain', 'coast',
  'river', 'volcano', 'cave', 'lush-cave', 'dripstone-cave', 'abyss'] as const;
const UNITS = [...PLACES, 'sky'] as const; // the index of a weight; 'sky': the high wind
type SoundSet = (typeof SOUND_SETS)[number]; // likewise BlockAct, EchoId, PlaceId, UnitId
type FluidKind = 'water' | 'lava'; type SoundKey = `block.${SoundSet}.${BlockAct}` | `fluid.${FluidKind}.${'splash' | 'stroke'}` | `echo.${EchoId}` | `ambient.${PlaceId}.${string}`;
const BLOCK_KEY: Readonly<Record<SoundSet, Readonly<Record<BlockAct, SoundKey>>>>; // a step builds no string
function variantsOf(key: SoundKey): number; // steps 4, breaks 2, places 2; water 3 splashes, 3 strokes, lava 1, 2; echoes 1; throws on `ambient.`
const AUDIO_SEED: Seed64; // seedFromInput('sp8c-audio')
function soundSeed(key: SoundKey, variant: number, draw: number): number; // deriveSeed(AUDIO_SEED, '<key>/<variant>/<draw>')
```

**Shapes** · `src/audio/types.ts` · 2 → all
```ts
type Rate = 8000 | 12000 | 16000 | 24000 | 48000; interface SoundRef { key: SoundKey; variant: number } // variant from 0
/** Two channels for echoes, the abyss and `stereo` beds, else one. Blocks are at their final level; beds and loose sounds take `level`. */
interface MadeSound { rate: Rate; channels: readonly Float32Array[] }
interface SoundAsk { key: SoundKey; gainDb: number; delayS: number; cutS: number /* fades out there in 30 ms; 0: whole */ } // the engine picks variant, pitch and ±2 dB
interface Rand { (): number; range(a: number, b: number): number; log(a: number, b: number): number;
  int(a: number, b: number): number; chance(p: number): boolean; pick<T>(list: readonly T[]): T; fork(name: string): Rand } // int: both ends in

type Span = readonly [number, number]; type At = (x: number, y: number, z: number) => number; type Movement =
  | { kind: 'still' }
  | { kind: 'drift'; hz: Span; apart: boolean } // apart: each side its own
  | { kind: 'press'; hz: Span } // one for all the layers
  | { kind: 'spell'; part: 'wind' | 'horn'; at: number } // this loop's colour, 0…1
  | { kind: 'wave'; part: 'surf' | 'foam' | 'wash'; at: number };
interface BedSpec {
  layer: string; rate: Rate; seconds: number; // the lap
  level: number; // gain on the samples, before AMBIENCE_DB (D §4.2)
  width: number; // 0…1: of the two voices; 0 and not used with `stereo`
  stereo?: true; // both voices play both channels, and neither is panned
  movement: Movement; depth: number; // dB, top to bottom
  hop: boolean; warmNights?: true; // silent in taiga
}
interface LooseSpec {
  layer: string; rate: Rate; variants: number; seconds: number; stereo?: true; perMinute: number; minGap: number; level: number; vary: Span; // dB
  pan: number; // −pan…pan
  echo: { to: 'air' | 'place'; db: number } | null; // 'place': tunnel and cave; null: in the samples
  run: { count: Span; gap: Span; fall: Span;
    end?: { layer: string; variants: number; seconds: number; chance: number; db: number } } | null;
}
interface PlaceSpec { place: PlaceId; beds: readonly BedSpec[]; loose: readonly LooseSpec[] }
type PlaceTable = Readonly<Partial<Record<PlaceId, PlaceSpec>>>; interface Scene { // director to engine, each frame
  weight: Float32Array; // by UNITS: 0…1, with fade, roof, distance and the fixed −4 dB in it
  wanted: Uint8Array; // by UNITS: 0 no, 1 ahead of need, 2 needed (for 0.5 s)
  warmNight: number; // 0…1, on the beds with `warmNights`
  tunnel: number; cave: number; // sends 0…1; 1 is 13 dB under the dry sound
}
```

**The core** · `src/audio/rand.ts`, `src/audio/synth/kit.ts` · 3a → 4a–6, 8a, 9–16a, 21b, 23a; `src/audio/synth/layers.ts` · 3b → 10–15b
```ts
function createRand(seed: number): Rand; // Xoshiro128; fork(name) is seeded by its path, not by the draws made
function kitAt(rate: Rate): Kit; // the trial's, without its global rate
interface Kit { rate: Rate; secs(s: number): number; /* samples */
  white(n: number, r: Rand): Float32Array; /* … */
  limit(x: Float32Array, o: { ceiling: number /* dBFS */; ms?: number /* 5 */; loop?: boolean }): Float32Array; // look-ahead, samples/kit.mjs:424
  limitPair(x: readonly [Float32Array, Float32Array], o: { ceiling: number; ms?: number /* 4 */; loop?: boolean }): [Float32Array, Float32Array] } // both turned down together: `press` in rio.det.mjs
const db: (d: number) => number; // dB to a factor, by detExp
```

`Kit` keeps `k2.src.mjs`'s names, arguments and units: `rms peak gain toRms unit white pink brown onePole lp hp bp modal smooth decay points fade drift draw dbs place put moments sow puff add many saturate smear`. Filters take `{ loop: true }` for a lap. `layers.ts` has, with the trial's arguments after a first `k: Kit`: `bubble pat drop air leaves saw` (`amb.src.mjs`) and `hiss blades narrow crickets` (`rest.src.mjs`).

**Making and the lock** · `src/audio/synth/index.ts`, `draws.ts`, `test/harness/soundLock.ts` · 4a → 4b–7, 10–16a, 21b
```ts
function makeSound(ref: SoundRef, draw?: number): MadeSound; // draw: DRAWS' by default; RangeError on an unknown key or variant
type Recipe = (r: Rand, variant: number) => MadeSound; const RECIPES: ReadonlyMap<SoundKey, { variants: number; make: Recipe }>; // each recipe file adds its rows
function allRefs(): SoundRef[]; const DRAWS: Readonly<Partial<Record<SoundKey, readonly number[]>>>; // a draw a variant, by `seeds`; 0 if absent
const GAINS: Readonly<Partial<Record<SoundKey, readonly number[]>>>; // dB a variant, by `levels`; makeSound applies them
// soundLock.ts: { format: 1, sounds: { '<key>#<variant>': hex64 } } over the rate and the bytes, little end first
function soundPrint(s: MadeSound): string; // in synth/index.ts: the worker runs it too
function currentSoundLock(): SoundLock; function readSoundLock(path?: string): SoundLock | null; function soundLockDiff(a: SoundLock | null, b: SoundLock): string[];
```

`npm run test:accept-sounds` = `ACCEPT_SOUNDS=1 vitest run --project unit test/unit/soundLock.test.ts`.

**Measures, figures, mixer** · `test/harness/` · 4b, 5a, 10 → 5b–15b, 21b
```ts
// soundMeasure.ts (4b): no imports, as plain Node loads it
const THIRDS: readonly number[]; // Hz, 63 … 5000
function loudness(x: readonly Float32Array[], rate: number): { integrated: number; max: number }; // LUFS; max: loudest 0.4 s
function thirds(x: readonly Float32Array[], rate: number): number[]; // dB, by THIRDS
function peakDb(x: readonly Float32Array[]): number; function toRate(x: Float32Array, from: number, to: number): Float32Array; // a straight line between samples, as Chrome
function faults(x: Float32Array, o: { loop: boolean }): string[]; // 'not finite' 'peak' 'offset' 'ends' 'seam'
// soundToolRun.ts (4b): Recipes' table of levels; the tool, giving the exit code
function levelTarget(ref: SoundRef): { by: 'integrated' | 'max' | 'peak'; db: number } | null; function run(argv: readonly string[]): number;
// soundFigures.ts (5a): numbers only, pasted from $S/tools/figures.mjs
interface Figure { thirds: readonly number[]; lufs: number; loudest: number; perMinute?: Readonly<Record<string, number>> }
const FIGURES: Readonly<Record<string, Figure>>; // 'block.stone.step', 'place.cave', 'loose.forest.creak'; 'layer.cave.still': lufs alone
/** At one loudness, over the thirds that count: within 20 dB of the loudest; from 100 Hz for blocks and loose sounds. */
function compare(got: readonly number[], f: Figure, fromHz: number): { mean: number; worst: number; atHz: number };
// soundMixer.ts (10): 48 kHz stereo, by the rules of 9
interface MixOptions { seconds: number; seed: number; coldNight?: boolean }
function mixPlace(u: UnitId, o: MixOptions): [Float32Array, Float32Array]; // 'sky': wind0 at SKY_DB, steady
function mixLayer(spec: PlaceSpec, layer: string, o: MixOptions): [Float32Array, Float32Array]; // with its echo
```

**Command lines** · `test/tools/sound.ts` (bundles `soundToolRun.ts` with Vite, as `loadCost.ts` does) · 4b, 5a, 10
```
node test/tools/sound.ts levels [--key <prefix>]                       # 4b: measured level, target, the constant to write
node test/tools/sound.ts seeds --key <prefix> [--draws 16]             # 5a: the best draws, as rows of draws.ts
node test/tools/sound.ts clips --out <dir> [--place <id>] [--blocks] [--seconds 120]   # 10: WAV; exit 2 if <dir> is in a git work tree
node $S/tools/figures.mjs --repo <root> [--key <prefix>]               # 5a, outside the repository: rows of soundFigures.ts
```

**Worker and client** · `src/workers/protocol.ts`, `soundHandler.ts`, `src/engine/soundClient.ts` · 7 → 16a, 23a, 23b
```ts
interface MakeSoundMsg { type: 'makeSound'; id: number; key: string; variant: number }
interface SoundMadeMsg { type: 'soundMade'; id: number; rate: number; channels: readonly Float32Array[]; print: string; ms: number }
interface SoundFailedMsg { type: 'soundFailed'; id: number; error: string } function parseFromSounds(m: unknown): SoundMadeMsg | SoundFailedMsg | null;
function handleSounds(m: unknown, now: () => number): { msg: SoundMadeMsg | SoundFailedMsg; transfer: ArrayBuffer[] }; // never throws
type SoundWorkerLike = TextureWorkerLike; interface SoundClient {
  make(ref: SoundRef): void; // throws while busy
  busy: boolean; workers: 0 | 1; stop(): void; // twice is fine; a late reply is dropped
  waited(dt: number): void; // 24f: each frame; 15 s without an answer are a death
}
function createSoundClient(o: { spawn?: () => SoundWorkerLike;
  made(ref: SoundRef, s: MadeSound, print: string, ms: number): void; failed(ref: SoundRef, error: string): void; // the recipe threw: not asked again
  dead(error: string): void }): SoundClient; // the worker died twice
```

**Stock** · `src/audio/places/index.ts`, `src/audio/model/stock.ts` · 7 → 8c, 10–16a, 23a
```ts
const PLACE_SPECS: PlaceTable; // places/index.ts: empty in 7; 10 to 15b add a row each
type StockUnit = UnitId | 'blocks' | 'echoes'; const PLACES_MAX_BYTES = 8_000_000;
function unitRefs(u: StockUnit, specs?: PlaceTable): readonly SoundRef[]; // blocks: steps first. A place without a row: none. specs: PLACE_SPECS
function unitBytes(u: UnitId, specs?: PlaceTable): number; // rate × seconds × channels × 4, before it is made
interface Stock {
  wish(needed: readonly StockUnit[], ahead: readonly StockUnit[]): void; // most urgent first; replaces both
  hold(u: UnitId, held: boolean, nowS: number): void; // never dropped while held; let go at nowS
  next(): SoundRef | null; // what to make now, and marks it as asked
  stored(ref: SoundRef): void; failed(ref: SoundRef): void; ready(u: StockUnit): boolean; // all stored, the failed ones aside
  takeDropped(): readonly SoundRef[] | null; // the caller unloads them
  bytes: number;
}
function createStock(specs?: PlaceTable): Stock;
```

**Pieces, movements, moments** · `src/audio/model/` · 9 → 8c, 10–15b, 21b
```ts
const CROSS_S = 1.5; const SKY_DB = 6; // movement.ts: the high wind is `wind0` at this gain, with no mover
interface Piece { at: number; from: number; len: number } // at: audio clock; from: in the lap; len 5…9, then the cross
function nextPiece(r: Rand, lap: number, last: Piece | null, now: number): Piece; // last === null: starts at now
// slow gains: factors, pure in t; side 0 left, 1 right; pitch: the horn's, else 1
interface Mover { gain(bed: number, side: 0 | 1, t: number): number; pitch(bed: number, t: number): number } function createMover(spec: PlaceSpec, r: Rand): Mover;
interface Shot { layer: string; variant: number; at: number; pitch: number; db: number; pan: number }
interface Moments { next(): readonly Shot[] } // the next event or run; `at` rises
function createMoments(l: LooseSpec, r: Rand, from: number): Moments;
```

**Engine** · `src/sound/engine.ts`, `volumes.ts`, `echoes.ts`, `decode.ts` · 8a (1), 8b (2), 8c (3), 16b → 10, 16a, 16b, 21b, 22b, 23a, 24a
```ts
const VOLUME_KINDS = [{ id: 'master', label: 'Master', hint: '', start: 100 }, { id: 'effects', label: 'Effects', hint: 'Blocks, steps and water', start: 100 },
  { id: 'ambience', label: 'Ambience', hint: '', start: 50 }] as const;
type VolumeKind = (typeof VOLUME_KINDS)[number]['id']; type Volumes = Readonly<Record<VolumeKind, number>>; // 0…100
function volumeGain(v: number): number; // (v / 100)²
const AMBIENCE_DB = -19.5; // at Ambience 50; the bus is 12 dB higher at 100
/** echoes.ts (8b): the wet gain that puts tunnel and cave 13 dB under the dry sound; air 0. */
const ECHO_DB: Readonly<Record<EchoId, number>>;
/** decode.ts (16b). 48,000 Hz, one or two channels; rejects what it cannot read. */
function decodeFile(bytes: ArrayBuffer): Promise<MadeSound>;
interface SoundCounts { voices: number; beds: number; sources: number; contexts: number; workers: number; played: number } // played: effects since the start

interface SoundEngine {
  /* 1 */ state: 'running' | 'suspended' | 'closed'; resume(): void; // the browser may refuse: `state` tells
  quiet(done: () => void): void; // drops what is scheduled, fades 50 ms, then `done`
  suspend(): void; unquiet(): void; // takes a fade back
  play(ask: SoundAsk): boolean; // false: it will not sound
  setVolumes(v: Volumes): void; counts(): SoundCounts; stop(): void; // twice is fine
  /* 2 */ load(ref: SoundRef, s: MadeSound): void; // copied by `frame`, at most 1 MB a call; then `stored(ref)`
  unload(refs: readonly SoundRef[]): void; has(ref: SoundRef): boolean; setUnder(under: boolean): void; setMenu(open: boolean): void;
  /* 3 */ setScene(s: Scene): void; // read at once, not kept
  frame(): void; // copies, pieces and moments 0.3 s ahead, gains
}
/** For `ui/`, which may not write `AudioContext`. */
type SoundContext = AudioContext;
/** Throws when there is no AudioContext. */
function createSoundEngine(o: { rand: Rand; stored(ref: SoundRef): void; changed(): void; context?: () => SoundContext; specs?: PlaceTable /* PLACE_SPECS */ }): SoundEngine;
// test/harness/falseAudio.ts (8a)
function createFalseAudio(o?: { refuseResume?: boolean }): { context: AudioContext; advance(seconds: number): void;
  sources(): number; gainAt(node: AudioNode, t: number): number };
```

**Listener** · `src/world/store/store.ts`, `src/audio/model/listen.ts` · 18a → 18b, 19, 23a
```ts
// VoxelStore gains (no view, no throw):
caveAt(bx: number, by: number, bz: number): number; // the cave byte; 0 outside −64…319; −1 not Published
surfaceBiomeAt(bx: number, bz: number): number; // the biome id; −1 not Published
interface ListenReader { blockAt: At; fluidAt: At; lightAt: At; caveAt: At; surfaceBiomeAt(x: number, z: number): number;
  publishedAt(x: number, z: number): boolean; heightAt(kind: 'worldSurfaceWG' | 'motionBlocking', x: number, z: number): number | null }
const WHERE = { open: 0, room: 1, cave: 2, abyss: 3 } as const;
/** Indices into the answer. Lengths in 1/64 block; NONE: not in the grid. */
const HEARD = { where: 0, caveBiome: 1, sky: 2, blocked: 3 /* of 14 rays */, mean: 4, fluid: 5 /* 0, FLUID_WATER, FLUID_LAVA */, loaded: 6,
  naturalY: 7, groundY: 8, passes: 9 /* whole grids read */, seaX: 10, seaZ: 11, riverX: 12, riverZ: 13, landX: 14, landZ: 15,
  deep: 16 /* 1: the nearest sea is deep */, cells: 17 /* land points within 16 blocks */, biome: 18 /* + id, under 32: their count */,
  near: 50 /* + id: the same over the whole grid */,
  ice: 82 /* points of a water biome under ice at the sea's level, within 16 blocks: in `cells`, not under their biome */, nearIce: 83 /* the same over the whole grid */ } as const;
const NONE = 0x7fffffff; type WaterKinds = Uint8Array; // by biome id: 0 land, 1 sea, 2 deep sea, 3 river
function createHeard(): Int32Array; // the answer, then the listener's own state
/** A frame's share: two rays and a row of the grid, inside a read section. Any y. `jumped`: afresh. */
function listen(r: ListenReader, water: WaterKinds, x: number, y: number, z: number, jumped: boolean, heard: Int32Array): void;
```

**Director** · `src/audio/model/biomePlaces.ts`, `director.ts` · 19 → 23a
```ts
// the caller gives SURFACE_BIOMES
interface BiomeTable { water: WaterKinds; place: Uint8Array /* index in PLACES */; coldNight: Uint8Array; high: Uint8Array } // high: the mountain's wind may take it
function createBiomeTable(names: readonly string[]): BiomeTable;
interface DirectorInput { heard: Int32Array; x: number; y: number; z: number; night: number /* 1 − dayFactor(t) */; dt: number; jumped: boolean;
  ready(unit: number): boolean } // an index of UNITS
interface Director { step(i: DirectorInput): Scene } function createDirector(t: BiomeTable): Director;
```

**Blocks, edits, feet** · `src/audio/model/` · 20a → 20b, 21a; 20b, 21a → 21b, 23a, 24a
```ts
// blockSounds.ts (20a), by state id
const STATE_SET: Uint8Array; // index in SOUND_SETS; 255: air
const STATE_DB: Int8Array; const STATE_CUT_S: Float32Array; // 0: whole
const STATE_STEP_DB: Int8Array; // on top, for steps
const STATE_STEPS: Uint8Array; // 1: can be walked or climbed on
// editSounds.ts (20b). EditLike, OutcomeLike: the fields of `Edit` and `EditOutcome` it reads
const NO_ENTRY_VALUE = 0xffffffff;
// values, state << 8 | fluid: the entry; `generated` where it is NO_ENTRY; where that is −1, the edit's `expect` or `value`
function oldAndNew(e: EditLike, prev: number, next: number, generated: At): [number, number];
function editSounds(edits: readonly EditLike[], out: OutcomeLike, generated: At, r: Rand): SoundAsk[];
// src/player/walk.ts (21a): WalkState gains
medium: 0 | 1 | 2 | 3; // none, water, lava, ladder
placed: number; // rises when the feet are put somewhere, not walked there
// feet.ts (21a)
interface FeetInput { x: number; y: number; z: number; onGround: boolean; medium: number; placed: number; snapPending: boolean; walking: boolean /* not flying */; moving: boolean /* a movement key is held */ }
interface FeetTracker { frame(i: FeetInput, blockAt: At, nowS: number): SoundAsk | null } function createFeetTracker(): FeetTracker;
```

**Settings, rule, world** · 22a → 22b, 23a; 22b → 23a; 23a → 23b, 24a
```ts
// src/ui/settings.ts (22a): WorldSettings gains.
volumes: Volumes; muted: boolean;
// settingsPanel.ts (22a): tab `settings-tab-audio`; rows `setting-volume-<kind>`, `setting-muted`; SettingsPanel gains
setMuted(on: boolean): void;
// keymap.ts (22a): Action 'mute', KeyK, ctrl: false
// src/sound/runRule.ts (22b)
interface RunRule { set(o: { muted?: boolean; visible?: boolean }): void; gesture(): void; changed(): void /* the engine's */;
  waiting: boolean /* the sign shows */; stop(): void }
function createRunRule(e: Pick<SoundEngine, 'state' | 'resume' | 'quiet' | 'unquiet' | 'suspend'>, sign: (show: boolean) => void): RunRule;
// src/ui/world/soundSign.ts (22b)
function mountSoundSign(host: HTMLElement): { show(on: boolean): void; dispose(): void }; // #sound-sign, "Click to turn the sound on"
// frameStep.ts (23a): FrameStepDeps gains, called in the second read section, after eyeFluid
listen?(read: FrameReader): void;
// src/ui/world/worldSound.ts (23a; `guard` and `stop` whole in 23b)
interface SoundFrame { dtMs: number; t: number; eyeFluid: number; paused: boolean; walk: WalkState; walking: boolean; moving: boolean; x: number; y: number; z: number /* the eye */ }
interface WorldSound {
  revealed(): void; // from here the blocks and places are made
  listen(read: FrameReader, eye: Readonly<{ x: number; y: number; z: number }>): void; frame(f: SoundFrame): void; jumped(): void; // jumped: a teleport
  wrap(path: EditPath): EditPath; // its replies sound
  settings(s: Pick<WorldSettings, 'volumes' | 'muted' | 'ambienceTurns'>): void; play(ask: SoundAsk): void; counts(): SoundCounts; stop(): void; // the four ends; twice is fine
  readonly over: boolean; // 24f: off for good
}
// while the world loads: the context and the echoes. Never throws: a throw inside turns the sound off, with one `notice`
function createWorldSound(o: { store: VoxelStore; biomes: readonly string[]; generated: At;
  settings: Pick<WorldSettings, 'volumes' | 'muted' | 'ambienceTurns'>; host: HTMLElement; notice(text: string): void;
  spawn?: () => SoundWorkerLike; context?: () => SoundContext; rand?: Rand }): WorldSound;
```

**Hooks, ends and bench** · 1b → 18b, 20a, 21b; 16a; 23b; 24a
```ts
// thresholds.ts (1b), activeFrom 'SP8c1': parked until 21b
AU1: { mismatches: { max: 0 }, faults: { max: 0 } }, AU2: { value: { max: 24 } }, AU3: { value: { min: 0.95 } }, AU4: { value: { min: 1 } }
// /?sounds (16a): #sounds-status with data-state 'making' | 'done' | 'failed' and data-wrong, the keys that differ from the lock
// __wiTest (23b): WiTest gains
sound(): SoundCounts; // contexts and workers 1 in a live world; all but `played` 0 after an end
// worldPage.ts (23b): releaseOnFailure's `o` gains `sound?: { stop(): void } | null`; handleContextLoss's `o` gains `stopSound?(): void`;
// WiTestInstall gains `sound(read: () => SoundCounts): void`, as `attach` comes too late for a failed load
// bench.ts (24a): `&sound=1`.
sound?: { asked: number; played: number; p95Ms: number; worstMs: number }; // played < asked: the run does not count
// measureChrome.ts (24a): `--sound`, on `--route bench` only; the artifact's name ends `-sound`
```

## Recipes: hot files, draws, levels, places

- **Hot files.** In `src/audio/synth/` an imported value is used only through a top-level alias (`const KIT = kitAt;`), and `import * as` is refused (task 2), as in `src/textures/`.
- **Order of draws.** Port the order in which a recipe draws from `r` and the names it gives `fork`; a number given to `fork` becomes a string. Every `sin`, `cos`, `exp`, `log`, `pow`, `tan`, `tanh` is `core/detMath`'s.
- **Two tables in `draws.ts`, printed by the tool, never by hand:** first `DRAWS` (`seeds`), then `GAINS` (`levels`).

| Sound | What `GAINS` brings it to |
|---|---|
| block, water, lava | loudest 0.4 s at `LEVEL` + `TRIM` (`$S/samples/blocks/sounds.mjs:307`): step −26, break −23, place −25, splash −23, stroke −27; glass and sand −1, grass and snow −1.5; a relative as its parent |
| bed | the lap at −26 LUFS, integrated |
| loose sound | loudest 0.4 s at −30 LUFS; the volcano's ember: peaks by its size, the biggest at −7.5 dBFS |
| echo | none: its level is `ECHO_DB` |

- **`level`** of a bed or loose sound lifts it from there to the LUFS of its task's table. That is the layer's own loudness in the −20 mix, **with its movement**: `levels` takes it from the mixer (10).
- **In the tables,** unless a row says otherwise: beds have `hop`, width 0.9 and `drift` 0.03–0.12 Hz with `apart`; loose sounds have `vary` [−2, 2], pan 0.6 and no run. [g]: nobody has heard it.

- **Learnt from the first layered clips** (`$S/samples/ronda6/trial/play.mjs`, marks `R6`: port that one, not `layers-pOQP`'s): a loose sound levelled in mono and then panned comes out 3 dB low, so `level` is measured **after** the pan; the ember's level follows the ember's size, not chance; the jungle's drops lie at −25 LUFS.
- **A lap may be heard coming round** inside one long piece: at worst the furnace's `breath` (3.8 s), then the river's `run` and `small` (4.9 and 5.0 s). If the user hears it, that layer's lap is made longer, within `PLACES_MAX_BYTES`.

- **What blurs small sounds:** one channel played from two points gives each ear its own stream, so single bubbles get lost (the first river: 8.6 a second stood out, against 16.4 in the chosen one). A bed made of small sounds that one can tell apart needs `stereo`. `bubbles` and the ears' likeness of `$S/samples/ronda7/judge/lib.mjs` show it; the thirds do not.

**The steps of a place** (11 to 15b), which its task does not repeat:
1. `node $S/tools/figures.mjs --repo <root> --key place.<id>` (also `loose.<id>.` and `layer.<id>.`) into `soundFigures.ts`; the rows in the data file and in `PLACE_SPECS`. See `soundPlaces.test.ts` fail: `RangeError` on the first layer.
2. The recipes, one function a layer, and their rows in `RECIPES`.
3. `sound.ts seeds --key ambient.<id>` for the loose sounds, then `levels --key ambient.<id>`; paste; `npm run test:accept-sounds`.
4. Every third that counts within 3 dB. A miss is retuned. One that stays is reported with its number and told at midway; no bound moves, and only the controller writes it in `MISSES`.
5. `soundLock`, `soundBank`, `soundPlaces`, the usual checks.

## Tasks

Every task: the tests first, **seen failing** for the reason expected; the code; **the usual checks**, and the whole smoke where `uiSmoke.ts` is on its list; one commit, `<type>(<scope>): <title> (SP8c1)`, type `docs` for 1a and 1b, `test` for 4b, 5a, 18b, 21b, 24b and S, else `feat`.

### Task 1a: The ids SP8c1 to SP8c3, and the master's entry in three
**Files:** *Modify:* `src/core/ids.ts`, `test/harness/sp.ts`, the master. *Test:* `test/arch/sp.test.ts`, `test/arch/masterSpec.test.ts`.
**Interfaces:** none.
- [ ] **Tests.** `sp.test.ts`: 35 sub-projects, `'SP8b3', 'SP8c1', 'SP8c2', 'SP8c3', 'SP8d'` in order; the two cases on a parallel SP8c (79, 84) say SP8c1; SP8c3 without SP8c1 gives `SP8c3 started before its dependency SP8c1`. `masterSpec.test.ts`: a describe `master spec amendments (SP8c1 §12)` after SP8b1's (7050), in its form: three headers in place of `**SP8c — Audio**`, the union, the parts table, the order, and a table that gives each phrase of the old entry to exactly one of the three.
- [ ] **Every old pin that names SP8c as an id or an entry** changes here, or arch is red at once: `grep -n SP8c`, and typecheck finds the calls. `spEntry('SP8b3', 'SP8c')` now ends at SP8c1 (1579, 2312, 3434, 3462, 4391, 7078). `spEntry('SP8c', 'SP8d')` becomes the part that holds the phrase (1604, 1800, 2313, 3435, 3463, 3811, 4392, 5123, 6627; the pair in 2210). Also 1891, 3828 and the union in 7065. None is deleted.
- [ ] **Ids.** `SP_DEPS`: SP8c1 `['SP7a', 'SP5a']`, SP8c2 and SP8c3 `['SP8c1']`. `STARTED_SPS` and `CURRENT_SP` stay (21b).
- [ ] **The master** (M:416, 534, 1874's cut line, 2110, 2120, 2123–2134, 2203, 2217, 2225). Share the entry's lines by D §12's last paragraph; "Received from" lines are cut where they mix (SP7a's: muffling to SP8c1, emitters and AU2's scene to SP8c2). SP7b's goes whole and unchanged to SP8c2: SP7b's spec quotes it (5181). Exits: D §8.3's "Here" to SP8c1, its "Later" to the other two. Each other line ends `(amended by SP8c1)`.

### Task 1b: The master's other lines, and the parked rows
**Files:** *Modify:* the master, `docs/backlog.md`, `test/thresholds.ts`, `test/thresholds.lock.json`; comments in `src/persist/idb.ts`, `src/persist/kv.ts` (packs: SP8c3) and `src/core/params/graphicsPresets.ts` (SP8c1). *Test:* `test/arch/masterSpec.test.ts`.
**Interfaces:** Hooks, ends and bench (the rows).
- [ ] **Tests.** An `AMENDED` table as SP8b1's, `[what, head, now[], gone[]]`, a row a line of D §12's table. `gone`: `AUDIO_SYNTH ≤ 1` (M:1058), birds, abyss drone and rumbles (M:1350–1364), mesh jobs as the source of emitters (M:492, 1366). `now`: echoes of 0.5, 1.0 and 2.2 s; the tab's Master, Effects, Ambience and Mute; AU3's label "sky light 0 under the surface", mouths left out; `audio/` in the determinism rules (M:254–262).
- [ ] **Amend.** Older pins on the same lines change in this commit (1292, 1296, 1421, 1991, 2599, 6913). M:94, 1331 and 1407 say SP8c1; the music's share of M:1349–1364 names SP8c3. Backlog: a line for each thing D §12 sends to SP8c2, SP8c3, SP8d and SP8b2.
- [ ] **Rows,** every tier; `npm run test:accept-thresholds`: the lock's diff names AU1 to AU4 alone. AU1's `faults` are NaN or a peak over 0.99.

### Task 2: Exact `log`, `pow`, `tan`, `tanh`; `audio/` under the rules; keys and types
**Files:** *Create:* `src/audio/keys.ts`, `src/audio/types.ts`, `test/arch/fixtures/banned/bad/src/audio/trig.ts`. *Modify:* `src/core/detMath.ts`, `test/arch/rules/banned.ts`. *Test:* `test/unit/detMath.test.ts`, `test/unit/detmathOracle.test.ts` (run, not changed), `test/arch/banned.test.ts`, `test/unit/soundKeys.test.ts`.
**Interfaces:** Keys; Shapes. Produces `detLog`, `detPow(a, b)`, `detTan`, `detTanh`.
- [ ] **Tests,** in `detMath.test.ts`, 2^16 draws each, against `Math`; in brackets the trial's error:
  - detLog: |err| ≤ 1e-12 · max(1, |ln x|) for x = 2^[−1000, 1000], and in [0.5, 2] (4.5e-13); rising over 2^16 neighbours round 1 and round 2
  - detPow: relative ≤ 5e-9 for a = 2^[−20, 20], b in [−8, 8] (2.0e-9)
  - detTan: relative ≤ 1e-8 for |x| ≤ 1.5 (5.8e-9). detTanh: absolute ≤ 2.5e-9 for |x| ≤ 25 (1.0e-9)
  - Special values, in T-DM2's table: log ±0 → −Infinity, −1 and NaN → NaN, Infinity → Infinity, 1 → 0, 5e-324 → −744.4400719213812 (to 1e-9)
  - pow(0, 2) 0; pow(x, 0) 1, x = 0 too; pow(−1, 2) NaN. tanh(±20) ±1, tanh(0) 0
  `soundKeys.test.ts`: 105 sounds by `variantsOf`; `variantsOf('ambient.cave.still')` throws; `soundSeed` differs by key, variant and draw, two values written out. `banned.test.ts`: the fixture's `Math.sin`, `'src/audio/trig.ts:1 math-member'`, heads the expected list.
- [ ] **The functions,** from `det.mjs`, operation by operation; a subnormal is multiplied by 2^54 first. T-DM7's count of 29 rises by their coefficients. The existing six are not touched, and the new ones do **not** join `DETMATH_FNS`: each name there adds a golden.
- [ ] **The rules.** `'audio/'` joins `DET_DIRS`. `HOT_PREFIXES` spreads `DET_DIRS`: write its list out, so that only `'audio/synth/'` is hot.

### Task 3a: The synthesis core
**Files:** *Create:* `src/audio/rand.ts`, `src/audio/synth/kit.ts`. *Test:* `test/unit/soundKit.test.ts`.
**Interfaces:** The core; Shapes (`Rand`); Recipes.
- [ ] **Tests,** at 8,000, 16,000 and 48,000 Hz:
```ts
test('the same seed, the same bytes; fork by name, whatever was drawn before', () => {
  const a = createRand(7), b = createRand(7); b(); b();
  expect(a.fork('x')()).toBe(b.fork('x')()); expect(a.fork('x')()).not.toBe(a.fork('y')()); });
test('int takes both ends; log stays in its range', …);
test.each(['lp', 'hp', 'bp', 'onePole'])('%s on a lap: the seam is no larger than the largest step inside', …);   // pink noise, { loop: true }
test('lp 1,000 Hz: −3 dB ±0.3 at 1,000, under −22 at 4,000', …);
test('a moving cutoff equal to a fixed one gives the same within 1e-6; modal leaves out a mode over 0.45 of the rate; no NaN at 0.49', …);
test('drift stays in lo…hi and closes; place wraps, put cuts; moments keep minGap', …);
test('limit: no sample over the ceiling, a quiet signal untouched, a lap still closed; limitPair: the same gain on both channels', …);
```
- [ ] **Port `k2.src.mjs`.** `kitAt(rate)` returns one frozen object a rate, made once: `SR` becomes its `rate`. The short warm-ups and the 16-sample step of the coefficients stay: they are the speed. `createRand`: `nextFloat` of `Xoshiro128`; `fork(name)` is seeded by `fnv1a32('<path>/<name>')`, the root's path being its seed in decimals.

### Task 3b: Small sounds and noise layers
**Files:** *Create:* `src/audio/synth/layers.ts`. *Test:* `test/unit/soundLayers.test.ts`.
**Interfaces:** The core; Recipes.
- [ ] **Tests.** At 16,000 Hz, each function with the arguments one place gives it (`makers` in the two trial files):
```ts
test.each(LAPS)('%s closes on itself', (_, make) => {        // air leaves saw hiss blades narrow crickets; 3 s
  const x = make(kitAt(16000), createRand(7));
  expect(x.length).toBe(48000); expect(x.every(Number.isFinite)).toBe(true); expect(seamStep(x)).toBeLessThanOrEqual(largestStep(x)); });
test.each(SHOTS)('%s starts and ends in silence', …);        // bubble pat drop: first and last sample under 0.001, peak over 0.05
test('the same seed, the same samples; another seed, others', …);
test('air lies round its band', …);                          // f [330, 430], top 1500: more energy at 400 Hz than at 3 kHz
```
- [ ] **Port** `amb.src.mjs:8-38` and `rest.src.mjs:5-11`.

### Task 4a: `makeSound`, the three echoes, the lock
**Files:** *Create:* `src/audio/synth/index.ts`, `src/audio/synth/echoes.ts`, `src/audio/synth/draws.ts`, `test/harness/soundLock.ts`, `test/sounds.lock.json`. *Modify:* `package.json`, `test/harness/impactMap.ts`, `test/arch/rules/imports.ts`. *Test:* `test/unit/soundLock.test.ts`, `test/unit/impactMap.test.ts`.
**Interfaces:** Making and the lock; Recipes.
- [ ] **Tests.** `soundLock.test.ts`, in the form of `test/arch/textures.test.ts`:
  'test/sounds.lock.json holds the print of every sound' (ACCEPT_SOUNDS=1 writes it and prints the changed names); 'ten sounds again, in another order: the same prints' (spread over allRefs(), last first; all while there are fewer); 'soundLockDiff: a changed print its name, a missing lock every name'; 'one sample changed by one bit changes the print; so does the rate'; 'the echoes: 48,000 Hz, two channels; 0.502, 2.220 and 1.012 s; first sample 0, last 50 ms falling to 0'; 'unknown key, variant 1 of an echo: RangeError'.
  `impactMap.test.ts`: `selectRows(map, [M('test/sounds.lock.json')])` has `full` null and selects `unit:test/unit/soundLock.test.ts`.
- [ ] **Echoes.** Port `impulse` (`samples/kit.mjs:361`), its gain of 1 between 200 and 2,000 Hz included; exported with a `Kit`, for the abyss. The 300 Hz high-pass and the 13 dB are 8b's, **not** in the samples.

| | t60 | bright | pre | tone | bounces [ms, dB, pan] |
|---|---|---|---|---|---|
| tunnel | 0.5 | 0.28 | 2 | 5000 | [5.5, −3, −0.5] [9, −5, 0.5] [12.5, −7, −0.3] [18, −9, 0.4] [26, −12, 0] |
| cave | 2.2 | 0.8 | 20 | 3800 | [27, −7, −0.7] [43, −9, 0.6] [68, −11, 0.1] |
| air | 1.0 | 0.35 | 12 | 3600 | [60, −14, −0.6] [110, −17, 0.6] |

- [ ] **`makeSound`:** the recipe with `createRand(soundSeed(key, variant, draw))`, then `GAINS`; then, for blocks, fluids and loose sounds alone, `limit` at −7.5 dBFS if the peak is over it. `soundPrint`: `createFnv64` over the rate, the channel count and the channels' bytes.
- [ ] **The maps.** The script in `package.json`; in `impactMap.ts` `NO_ROW_PATHS`, `DATA_EDGES['test/harness/soundLock.ts']` and `LOCKS`; in `imports.ts` `TEST_IMPORT_EXCEPTIONS`, for `ui`; each beside the textures'. In the same edit, as each one selects every test, two edges of later files (`mapProblems` skips a reader that is not there yet): `BUNDLE_EDGES['test/tools/sound.ts']`: `['test/harness/soundToolRun.ts']` (4b); `DATA_EDGES['test/unit/soundsPage.test.ts']`: `['src/ui/sounds/sounds.css']` (16a). Then accept: three names.

### Task 4b: Measures, the checks on every sound, the level tool
**Files:** *Create:* `test/harness/soundMeasure.ts`, `test/harness/soundToolRun.ts`, `test/tools/sound.ts`. *Test:* `test/unit/soundMeasure.test.ts`, `test/unit/soundBank.test.ts`.
**Interfaces:** Measures, figures, mixer; Command lines; Making and the lock; Recipes.
- [ ] **Tests.** `soundMeasure.test.ts`:
  - loudness: a 997 Hz sine at −20 dBFS, mono, 5 s: −20 LUFS ±0.1 (mono counts as both speakers); at 12,000 Hz ±0.2
  - a 0.1 s burst: the same max with silence round it; silence: −Infinity or under −100, never NaN
  - thirds: white noise rises 1 dB a third ±0.5; a 1,000 Hz sine is loudest at 1,000. toRate 24,000 → 48,000: every second sample exact
  - faults, each planted alone gives its own name alone: peak over −7 dBFS, mean over 1e-3, an end of a shot over 1e-3, a lap whose step from last to first is over the largest inside
  `soundBank.test.ts` walks `allRefs()` but the echoes, one test a key: no `faults`, and the level within 0.2 dB of `levelTarget`.
- [ ] **Write.** `loudness` from `samples/kit.mjs:403`: its weighting is for 48 kHz, so other rates pass `toRate` first. `thirds` from `an.mjs` (4,096 points, Hann), a short sound padded.
- [ ] **`levels`** prints a line a variant, then the rows of `GAINS`. Where the limiter works, it repeats until within 0.05 dB, at most 5 times.

### Task 5a: The chosen figures and the seed tool
**Files:** *Create:* `test/harness/soundFigures.ts`; outside the repository `$S/tools/figures.mjs`. *Modify:* `test/harness/soundToolRun.ts`, `test/tools/sound.ts`. *Test:* `test/unit/soundMeasure.test.ts`.
**Interfaces:** Measures, figures, mixer; Command lines; Recipes.
- [ ] **Tests:**
  - compare: the same figure → 0, 0; all 6 dB louder → still 0; 4 dB more at 1,000 Hz alone → worst about 4, atHz 1000; a third 21 dB under the loudest does not count; fromHz 100 leaves 63 and 80 out
  - pickDraws on a made-up recipe whose draw sets its tone: finds the planted draws, and the same twice
- [ ] **`figures.mjs`,** plain Node, loading `<root>/test/harness/soundMeasure.ts`. It runs the chosen recipes at 48 kHz and prints rows:
  - `block.*`: `sound(k, mat, act, v)` of stone 2, sand 3, snow 2 (`ronda2/blocks-1.mjs`), wood 2, glass 3 (`blocks-2.mjs`); grass and water `sound('a', …)` of `blocks/sounds.mjs` (`enter` is our splash). Steps and strokes: variants 1 to 3, averaged in power, each brought to one loudness first.
  - `place.*`: the scene at −20 LUFS (caves −22, −22, −23; the abyss as it is), as `orig.mjs` does.
  - `loose.*`: the recipe alone, dry, averaged over the approved ones; `loudest` as it stands in its scene; `perMinute` from `PLAN` where it has the sound (jungle, cave, furnace), else from this plan's tables, where the test only catches a slip.
  - `layer.*`: `PLAN` in `play.mjs`, `BEDS` in `rest.src.mjs`; coast and mountain from 15a's and 15b's tables.

  This task pastes the blocks' rows alone.
- [ ] **`seeds`:** `pickDraws(key, draws)`. From draw 0 for each variant, change one at a time to the draw that brings the average nearest to the figure (least mean, then least worst), until a round changes nothing. It prints mean, worst and the two rows; exit 1 without a figure.

### Task 5b: Blocks: stone, wood, glass, water
**Files:** *Create:* `src/audio/synth/blocks/shared.ts`, `src/audio/synth/blocks/hard.ts`, `src/audio/synth/blocks/water.ts`. *Modify:* `src/audio/synth/index.ts`, `src/audio/synth/draws.ts`, `test/sounds.lock.json`. *Test:* `test/unit/soundBank.test.ts`.
**Interfaces:** The core; Making and the lock; Measures, figures, mixer; Recipes. Produces `blocks/shared.ts` for 6.
- [ ] **Tests,** for every key with a `block.` or `fluid.` figure:
```ts
const c = compare(meanThirds(key), FIGURES[key]!, 100); expect(c.mean).toBeLessThanOrEqual(2); expect(c.worst).toBeLessThanOrEqual(5);
test('a step keeps its two contacts', …);      // stone: two rises of the 5 ms level, 0.088 to 0.104 s apart
test('no sound of a block goes on after it has fallen 50 dB', …);
```
- [ ] **The shared tools,** once for the three originals: `sum body hump env thump breath hit late burst rough churn taps crumbs bubbles`. `body`'s amplitudes, 0.55–1.2 in `blocks-1`, 0.6–1.15 in `blocks-2`, are an argument. `finish(k, x, { hp, out })` ends each: high-pass, cut where it has fallen 50 dB (5 ms steps), fade in 0.0008 s and out.
- [ ] **The recipes,** 48 kHz: `TWO.stone` (high-pass 65, out 0.012), `V.wood[2]` and `V.glass[3]` (70, 0.015), `A.water` (70, 0.012). Pitch by variant 1, 0.95, 1.05, 0.98.
- [ ] **Seeds** for the three and `fluid.water`, levels, accept. Expected: 0.3 to 1.3 dB in the mean, 3.6 at most.

### Task 6: Blocks: grass, sand, snow, the six relatives, lava
**Files:** *Create:* `src/audio/synth/blocks/soft.ts`, `src/audio/synth/blocks/relatives.ts`. *Modify:* `src/audio/synth/index.ts`, `src/audio/synth/draws.ts`, `test/sounds.lock.json`. *Test:* `test/unit/soundBank.test.ts`.
**Interfaces:** as 5b.
- [ ] **Tests** (the figures' test takes the three by itself):
```ts
test.each([['dirt', 'grass'], ['mud', 'dirt'], ['gravel', 'sand'], ['ash', 'sand'], ['abyss', 'stone'], ['wool', 'snow']])
  ('%s is duller than %s, each act', …);        // centre of the thirds, in octaves: at least 0.15 lower
test('lava is duller than water', …);
test('105 sounds, at most 7.5 MB', …);
```
- [ ] **The three:** `A.grass` (high-pass 105), `THREE.sand` and `TWO.snow` (95), out 0.012. Seeds.
- [ ] **The relatives** [g]: the parent's recipe with its own key's seed and these changes; no figure, so draw 0 and `levels` alone. Wool's −3 dB is `STATE_DB`'s (20a).

| Set | Parent | Pitch × | Then |
|---|---|---|---|
| dirt / mud | grass | 0.9 / 0.75 | low-pass 1,800 Hz / 1,100, `thump` +3 dB |
| gravel / ash | sand | 0.65 / 0.8 | grains 1.8 times as long, half as many / low-pass 2,200 |
| abyss / wool | stone / snow | 0.78 / 0.95 | low-pass 1,500 / 1,400 |
| lava, 1 splash, 2 strokes | water | 0.55 | low-pass 900; a third of the bubbles, twice as long |

The parents of two are ready (5b): `STONE` of `hard.ts`, and `water({ share: 1 / 3, long: 2, pitch: 0.55 })` of `water.ts`, whose acts take 0.55 as `p` too: `p` moves the wash, `pitch` the bubbles.

### Task 6b: The dull sounds at 24 kHz, and the bank's size
Added on 2027-01-02: the 105 sounds of Task 6 take 7,815,936 bytes, over the 7,500,000 of its test. The bound stays; the rate of six sets gives way.
**Files:** *Modify:* `src/audio/synth/blocks/relatives.ts`, `src/audio/synth/draws.ts`, `test/sounds.lock.json`, D §4.2 and §4.5 (their figures). *Test:* `test/unit/soundBank.test.ts`.
**Interfaces:** as 5b.
- [ ] **Tests:** `test('105 sounds, at most 7.5 MB', …)`: the samples' bytes, every channel, at most 7,500,000. The other tests of the file stay as they are, and hold at the new rate.
- [ ] **Write.** Dirt, mud, ash, abyss, wool and lava, which a low-pass of 2,400 Hz or less closes, are made at 24,000 Hz; the others stay at 48,000. Gravel has no low-pass and stays too. Nothing else of a recipe changes. Draws only where a test asks for another; then `levels`, accept. Expected: about 6.3 MB.
- [ ] **Compare** each of the six with its 48 kHz sound (thirds to 10 kHz, one loudness): within 1 dB where it is under 40 dB below its loudest third. Report the figures.

### Task 7: The worker, its client and the stock
**Files:** *Create:* `src/workers/sounds.worker.ts`, `src/workers/soundHandler.ts`, `src/engine/soundClient.ts`, `src/audio/model/stock.ts`, `src/audio/places/index.ts` (the empty table). *Modify:* `src/workers/protocol.ts`, `test/harness/browserMap.ts`. *Test:* `test/unit/soundClient.test.ts`, `test/unit/soundStock.test.ts`.
**Interfaces:** Worker and client; Stock; Making and the lock; Shapes.
- [ ] **Tests, client,** with `fakeWorker()` as in `textureClient.test.ts`:
  - the answer reaches `made` with its ref, print and ms; a second `make` while busy throws;
  - a death is `onerror`, `onmessageerror`, an answer that does not parse, a `postMessage` or `spawn` that throws. The first: a new worker and **the same request again**; the second: `dead` once, `workers` 0;
  - `soundFailed` calls `failed` and the worker lives on; an old `id`, or an answer after `stop()`, calls nothing.
- [ ] **Tests, handler:** `makeSound`'s samples, its print, the channels' buffers to transfer; an unknown key, variant 99 and `null` give `soundFailed`.
- [ ] **Tests, stock** (D §4.4, §4.5), with made-up places of 2 MB each:
```ts
expect(unitRefs('blocks').findIndex((r) => !r.key.endsWith('.step'))).toBe(4 * SOUND_SETS.length);   // steps first
// Review Focus 4. A border, two places wanted in turn each frame for 60 s: every ref asked once, nothing dropped
// A flight, a new needed place each 0.1 s: bytes ≤ PLACES_MAX_BYTES always; a place still kept is not asked for again
// Four places fit; the fifth, needed: the one let go longest ago is dropped. The fifth, ahead: nothing is dropped, next() === null
// All four held: needed gets null, and the next unit of the list goes on
// A place dropped while one of its sounds is being made: after stored() it comes out of takeDropped() again
// The mountain dropped while 'sky' is held: takeDropped() leaves wind0 out, and 'sky' stays ready
// unitBytes: a `stereo` bed counts twice what the same bed does without it
```
- [ ] **Write.** A place's bytes count whole from its first `next()`. When room is needed, a place not finished and no longer wished goes first. `'sky'` is the one ref `ambient.mountain.wind0`, counted once. A unit without refs is ready.
- [ ] **Browser map:** `src/audio/`, `src/sound/` (8a's; the page reaches it in 22a), `sounds.worker.ts` and `soundHandler.ts` into `NO_BROWSER_ROW`, reason "the bench is silent by default".

### Task 8a: The engine: context, buses, voices, fades, stop
**Files:** *Create:* `src/sound/engine.ts`, `src/sound/voices.ts`, `src/sound/volumes.ts`, `test/harness/falseAudio.ts`. *Test:* `test/unit/soundEngine.test.ts`.
**Interfaces:** Engine, part 1, with `load` and `has` only as far as `play` needs them; Keys; Shapes; The core (`createRand`, in tests). D §7.1.
- [ ] **The false context first,** with the nodes of 8a to 8c, each with its `kind` and `outs`; as unkind as the browsers:
  - its clock moves only by `advance` and only while `running`; `ended` fires only then, never once suspended or closed;
  - `resume()` refused: the promise stays open and the state `suspended`; after `close()` it rejects;
  - a gain is worth 1 until its first event, and a ramp whose start has passed when it is scheduled is **lost**: the value jumps. `gainAt` is the node's own value.
- [ ] **Tests:**
```ts
expect(volumeGain(50)).toBe(0.25);
// One context, 48,000 Hz, made by createSoundEngine. A `context` that throws: createSoundEngine throws
// A voice: source → level → fade → bus; with a stall of 10 ms the fade still reads 0 at its first sample, 1 after 10 ms
// 24 effects sounding, one more: the oldest fades 10 ms and voices stay 24. Three equal asks in 50 ms play, the fourth is false; later it plays
// 200 asks of a key with 4 variants: never one twice running, pitch 0.94…1.06, ±2 dB; delayS 0.1 starts 0.1 s + the lead later
// cutS 0.12: 1 at 0.12 s, 0 at 0.15 s
// quiet(done): scheduled starts dropped, all at 0 after 50 ms, done once. unquiet() before that: done never comes, the gain is 1 again
// play() while not running: false, `played` unchanged
// stop() suspended, running, in a fade; twice: every count but played 0, context closed, later calls do nothing
// setVolumes: only setTargetAtTime (15 ms), never `.value`
```
- [ ] **Write.** Lead 20 ms, fade 10 ms, constants. A stolen voice uses its fade gain alone. Counters go down on `ended`; `stop` zeroes them. `quiet` has a gain of its own before the limiter, and ends by the `ended` of a silent 50 ms source. Limiter: D §7.1, knee 0.

### Task 8b: The engine: copies, echoes, under water, menus
**Files:** *Create:* `src/sound/echoes.ts`. *Modify:* `src/sound/engine.ts`, `test/harness/falseAudio.ts`. *Test:* `test/unit/soundEngine.test.ts`.
**Interfaces:** Engine, part 2 and `ECHO_DB`; in tests, Making and the lock (the echoes) and Measures, figures, mixer (`loudness`).
- [ ] **Tests:**
  - 2.5 MB loaded: three `frame()` calls of at most 1 MB each (`copyToChannel`'s third argument), then `stored` once, `has` true only from then; `unload` before the end leaves nothing and calls nothing;
  - **one echo a `frame()`** and nothing else in it, as it blocks 5 to 10 ms;
  - an effect with `tunnel` 1 goes dry to its bus and, after its own volume, to the tunnel's send; sends move with `setTargetAtTime` and **are set to exactly 0** under −80 dB;
  - `setUnder(true)`: low-pass 500 Hz (20,000 when out) by `setTargetAtTime` of 50 ms, the ambience 4 dB lower; `setMenu(true)` 6 dB lower; both 10;
  - ambience bus at Ambience 50: −19.5 dB; at 100: −7.5 dB.
- [ ] **Write.** `normalize = false` **before** `buffer`. Effects reach tunnel and cave through a 300 Hz high-pass. The air echo has none; its share is `LooseSpec.echo.db`.
- [ ] **13 dB.** In Node convolve tunnel and cave with one reference, 0.25 s of seeded noise falling 60 dB in 0.12 s, through the high-pass; `ECHO_DB` is the gain at which the echo's loudest 0.4 s lies 13 dB under the dry sound's. A test holds it within 0.3 dB.

### Task 8c: The engine: beds and loose sounds
**Files:** *Create:* `src/sound/beds.ts`. *Modify:* `src/sound/engine.ts`, `test/harness/falseAudio.ts`. *Test:* `test/unit/soundBeds.test.ts`.
**Interfaces:** Engine, part 3; Pieces, movements, moments; Shapes (`Scene`); Stock (`PLACE_SPECS`).
- [ ] **Tests,** with `specs` made up (one hopping bed, one loose sound of 6 a minute):
  - weight 1: two sources a bed, panned −width and +width, both at pitch 1; with `stereo`, two sources of both channels, no panner, the second at pitch 0.97; weight 0: after 1 s no source of that place is left;
  - pieces cross with equal power for `CROSS_S`; a stall of 2 s over a piece's end leaves no hole;
  - `hop: false` loops one lap; with two channels it is one source, straight to the bus (a file);
  - starts lie 0.3 s ahead or more, the first 20 ms; a stall of 250 ms moves none;
  - loose sounds count as voices, beds do not. At 24, a new effect or loose sound takes the oldest loose one; a new loose one does not start if all 24 are effects;
  - `echo` `'air'` sends to air at its dB, `'place'` to tunnel and cave as blocks, `null` nowhere;
  - `'sky'` is `wind0` at `SKY_DB`, steady, whatever the mountain does beside it;
  - after `quiet` and a resume 60 s later: at most one event in the first second;
  - 10,000 frames at a steady weight: the counts stay level; `stop()` in the middle of a cross: 0.
- [ ] **Write.** A source is `loop = true` and gets its `stop` only when the next piece is scheduled. A mover's gain is a ramp to a point 0.5 s ahead, each 0.25 s; the weight a `setTargetAtTime` of 0.1 s, when it changed by over 0.1 dB.

### Task 9: Pieces, movements and moments
**Files:** *Create:* `src/audio/model/pieces.ts`, `src/audio/model/movement.ts`, `src/audio/model/moments.ts`. *Test:* `test/unit/soundRules.test.ts`.
**Interfaces:** Pieces, movements, moments; Shapes; The core (`createRand`).
- [ ] **Tests:**
  - pieces, 10,000 of a lap of 4.7 s: len in 5…9, `from` in [0, lap), each `at` the last one's at + len; late (now past it): at = now
  - movers: the same t twice, in any order, the same value; every gain in [db(−depth), 1] over 10 h; still: always 1; drift with `apart`: the sides differ; without: equal. press: three beds move as one, each by its own depth; spell, wave: over 10 h each has its peak over 0.9 and its trough; no step of gain of 0.0183 or more in 10 ms (the user's ruling of 2027-01-02, Task 24i, in place of 0.1 dB); drift and press: no step over 0.1 dB in 10 ms
  - 10 hours of moments, each LooseSpec of this plan's tables and a run: events a minute within 4 %; no gap under minGap, over 3 times the mean, or within 15 % of the one before; never a variant twice running; pitch 0.94…1.06; db within vary plus the run's fall; |pan| ≤ pan; `at` never falls; a run: count, gaps and `end` in their ranges, one pan for all of it
- [ ] **Moments.** `perMinute` counts events, a run being one. Gap = `minGap` + an exponential wait, cut at 3 × the mean gap M and drawn again when within 15 % of the last. As the cut shortens the mean, solve once `θ − L/(e^(L/θ) − 1) = M − minGap`, `L = 3M − minGap`, for θ by 60 halvings; the rate then comes out 0 to 2.6 % low. The first event: `from` + a random part of M. `vary` is drawn once an event, `fall` once a shot.
- [ ] **Movers:** pure in `t`, no allocation; all that is random is drawn in `createMover`.
  - **Slow curve** (`slow` in `play.mjs`): five sines at a·(b/a)^((i+r)/5) Hz with weights f^−½; `s = 0.5 + 0.5·clamp(1.5·sum/weights, −1, 1)`. `drift` and `press`: `db(depth·(s − 1))`.
  - **`spell`:** the curve through (0, 0.35) (3, 1) (11, 1) (17.5, 0) (24.2, 0) (32, 1) (37, 1) (40, 0.35), each stretch × 0.8–1.25 [g]; 64 rounds drawn, then again from the first. `g = e·(0.5 + 0.5·storm) + (1 − e)·0.26·rest`; storm is a slow curve at 0.045–0.55 Hz to the power 1.1, rest one at 0.075–0.15 Hz. `wind`, k = 2·at: `cos(min(1, |2g − k|)·π/2)·db(20(g − 1))`. `horn`: gain `0.03 + 0.97·g^1.2`, pitch `1.35^g`.
  - **`wave`:** 256 waves, 6.8–7.5 s apart, strength 0.75–1. A wave rises in a line for 2.6 s and falls for 4.6, to the power 1.5; `e` is their sum, at most 1. `surf`, k = 2·at: `cos(min(1, |2e − k|)·π/2)·(0.09 + 0.91e)`. `foam`: from 0.5 s before the crest, up in 1.1 s and down by 6.1, squared, × strength, + 0.03. `wash`: `0.15 + 0.85(1 − e)`.

### Task 10: The mixer in Node, the clips tool, the cave
**Files:** *Create:* `test/harness/soundMixer.ts`, `src/audio/places/caves.ts`, `src/audio/synth/places/caves.ts`. *Modify:* `test/harness/soundToolRun.ts`, `test/tools/sound.ts`, the place five. *Test:* `test/unit/soundPlaces.test.ts`.
**Interfaces:** Shapes; The core; Making and the lock; Measures, figures, mixer; Command lines; Stock; Pieces, movements, moments; Engine (`ECHO_DB`); Recipes.
- [ ] **Tests.** `soundPlaces.test.ts` walks `PLACE_SPECS`; 120 s, seed 1:
  - each place: compare(thirds(mix), FIGURES['place.<id>'], 63).worst ≤ 3, but for MISSES; |integrated − lufs| ≤ 0.5 (not the abyss); loudest within 3 dB
  - each loose sound: perMinute equals the figure's; against its `loose.` figure from 100 Hz: mean ≤ 2, worst ≤ 5
  - every layer has its recipe and every ambient recipe its row; rate, seconds (±1 sample) and variants agree
  - const MISSES: Readonly<Record<string, readonly [db: number, why: string]>> = {}; // '<place>@<Hz>'; the miss stays within 0.5 dB of its number
  On a made-up place: the same seed, the same bytes; `coldNight` silences `warmNights`; an echo sounds after its shot.
- [ ] **The mixer.** As 8c plays: the second voice of a `stereo` bed at pitch 0.97, equal-power crosses, straight lines between samples; a mover's gain each 10 ms, a line between. Shots: pitch, `level` + `db`, pan. Echoes: **convolve each variant once** (`samples/kit.mjs:337`), at pitch 1, and add that at every shot; `'air'` at `echo.db + ECHO_DB.air`; `'place'` at `echo.db + ECHO_DB.cave`, through the 300 Hz high-pass.
- [ ] **`levels` for `ambient.`** also prints each `level`, from `mixLayer` against the `layer.` figure, else against `loose.…loudest`; then what the whole place lacks goes evenly to all its levels.
- [ ] **`clips`:** 16-bit WAV, each place at its own loudness, with `forest-night-cold.wav` and, once the mountain is there, `sky.wav`. `--blocks`: a file a set, and water and lava: four steps 0.35 s apart, a break, a place. When `git -C <dir> rev-parse --is-inside-work-tree` says true it exits 2 and writes nothing.
- [ ] **The cave,** by the steps of a place. `cueva` in `amb.src.mjs`, `cueva()` in `deep.mjs:89`.
  - Bed `still`: 12 k, 6.8 s, −22 LUFS, width 1, `drift` without `apart`, 5 dB.
  - Loose `drop`: 16 k, 6 × 0.55 s (1180, 940, 1420, 1050, 1120, 980 Hz; the last two [g]), 6 a minute, `minGap` 4, loudest −28.6, echo `{ to: 'place', db: 0 }`.
- [ ] **Report** the seconds `soundPlaces` takes a place: 49 beds follow, at about 62 ms each.

### Task 10b: The echo 13 dB under what is heard
Added on 2027-01-02. Task 8b took `ECHO_DB` with a falling white noise, much of which the echo does not give back. With the real sounds the echo lies only 0 to 7 dB under them, where D §6 asks for 13, the distance chosen by ear. The design stays; the reference changes.
**Files:** *Modify:* `src/sound/echoes.ts`, `src/audio/places/caves.ts`, D §6 (one sentence: the reference). *Test:* `test/unit/soundEngine.test.ts`, `test/unit/soundPlaces.test.ts`.
**Interfaces:** Engine (`ECHO_DB`); Measures, figures, mixer (`loudness`); Making and the lock.
- [ ] **The reference** is stone's break, the sound eco-3 was chosen on: both its variants, pitch 1, through the 300 Hz high-pass. `ECHO_DB` of tunnel and cave is the gain at which the echo's loudest 0.4 s lies 13 dB under the dry sound's, the mean of the two. 8b's test holds it within 0.3 dB with this reference in place of the noise. Expected near −13.9 and −13.2.
- [ ] **A new test, each set:** stone, wood, snow, glass, grass and sand, the mean of a step's variants, in tunnel and cave: at least 11.5 dB under the dry sound. A miss is reported with its number.
- [ ] **The cave's drops** go back to 13 dB under by Task 10's test: `echo.db` up by what `ECHO_DB.cave` lost (near +1.9), and `level` taken again with `levels`. No sample changes, so the lock stays as it is.

### Task 11: Lush cave, dripstone cave, abyss
**Files:** *Modify:* `src/audio/places/caves.ts`, `src/audio/synth/places/caves.ts`, the place five. *Test:* `test/unit/soundPlaces.test.ts`.
**Interfaces:** as 10, without the Engine.

`cueva-frondosa`, `cueva-espeleotemas` in `rest.src.mjs`; loose: `ronda3/deep.mjs`.

| Bed | Rate | Lap s | LUFS | Depth dB |
|---|---|---|---|---|
| lush-cave `still`, `leaves` | 12 k, **24 k** | 5.8, 5.0 | −23, −28 | 4, 8 |
| dripstone-cave `still` | 12 k | 5.8 | −27 | 5 |

| Loose, `vary` [−1, 1] | Recipe | A minute, least gap | Loudest | Echo |
|---|---|---|---|---|
| lush `drop`, 16 k, 5 × 0.55 s | `drop`, `far` 1500, 860 760 960 810 900 Hz, splashes 0, 1 in turn | 4.5; 4 s | −28.7 | place, 0 |
| dripstone `stone`, 24 k, 8 × 0.65 s | `onStone`, `STONES`, `RING` 1.75: each stone twice | 7.5; 3 s | −26.5 | place, 0 |
| abyss `far`, 12 k, **stereo**, 4 × 5.5 s, pan 0 | two `farDrop`, two `knocks`, their echo inside | 5.5; 4 s | −27 | null |

- [ ] **The echo (the controller, 2027-01-02):** `place, 0` above is a start. Each loose sound's own `echo.db` is the one at which Task 10's test reads 13 dB under it; then `level` is taken again.
- [ ] **The steps of a place.** The abyss has **no bed**. Its echo: `impulse` with `{ t60: 6.5, bright: 1.2, pre: 140, tone: 2600, echoes: [[260, −8, −0.8], [560, −11, 0.8], [980, −15, −0.4]] }`, drop wet 2 and dry −14, knocks wet 4 and dry −20 (`deep.mjs:122-130`), cut at 5.5 s with a fade of 1 s. The knocks lie 4 dB under the drops: `levelTarget` gives variants 2 and 3 −34.
- [ ] **Known:** lush leaves 3 dB short at 5 kHz; dripstone within 2. The abyss is 2.1 MB by `unitBytes`; report if it takes over 0.15 s to make.

### Task 12: Meadow, forest, night wood
**Files:** *Create:* `src/audio/places/woods.ts`, `src/audio/synth/places/woods.ts`. *Modify:* the place five. *Test:* `test/unit/soundPlaces.test.ts`.
**Interfaces:** as 11.

`pradera`, `bosque`, `bosque-noche-con` in `rest.src.mjs`; `creak` in `ronda3/open.mjs:34`; the leaf in `noche()`, `ronda3/wet.mjs:96`.

| Bed | Rate | Lap s | LUFS | Depth dB |
|---|---|---|---|---|
| meadow `grass`, `air` | **48 k**, 16 k | 4.7, 4.0 | −20, −28 | 9, 6 |
| forest `crown`, `air` | **48 k**, 12 k | 5.0, 4.3 | −20.5, −27.5 | 9, 6 |
| forest-night `low`, `crowns`, `leaves` | 8 k, 12 k, 16 k | 5.6, 4.6, 5.0 | −22, −23, −24.5 | 5, 6, 8 |
| forest-night `cricket0` / `cricket1`, `warmNights` | 24 k | 4.7, 4.0 | −32.5, −33.5 | 8 |

| Loose, `vary` [g] | Variants | A minute, least gap | Loudest | Echo |
|---|---|---|---|---|
| forest `creak`, 12 k | 4 × 1.1 s: `{ T: 0.8, from: 34, to: 19 }`, `{ T: 0.55, from: 27, to: 22, body: 0.86 }`, each twice | 3; 8 s [g] | −24.5 | air −4.5 |
| forest-night `leaf`, 16 k | 3 × 1.5 s, 16 puffs | 3; 8 s [g] | by its figure | air −5 |

- [ ] **One more test:** with `coldNight` the night wood keeps its loudness within 1 dB.
- [ ] **The steps of a place.** The night wood fell 3.4 dB short at 5 kHz, in its crickets: if that third counts, raise `crickets`' last low-pass from 4,600 Hz.

### Task 13: Desert, snow, savanna
**Files:** *Create:* `src/audio/places/dry.ts`, `src/audio/synth/places/dry.ts`. *Modify:* the place five. *Test:* `test/unit/soundPlaces.test.ts` (run, not changed).
**Interfaces:** as 11.

`desierto`, `nieve`, `sabana-con` in `rest.src.mjs`; `snowFall` in `ronda3/open.mjs:45`.

| Bed | Rate | Lap s | LUFS | Depth dB |
|---|---|---|---|---|
| desert `air`, `sand` | 12 k, **48 k** | 5.3, 4.1 | −21, −24.5 | 7, 17 |
| snow `low`, `high` | **24 k** | 5.2, 4.4 | −21.5, −26.5 | 11, 13 |
| savanna `warm`, `dry`, `stems` | 16 k, **48 k**, 16 k | 4.3, 4.7, 5.2 | −25, −22, −28 | 5, 8, 9 |
| savanna `cicada0`, `cicada1` | 24 k | 3.7, 4.4 | −31, −32 | 20 |

Loose, snow only: `snow`, 24 k, 3 × 2.2 s, 1.5 a minute, `minGap` 12, loudest −24, echo air −8; its gap, `vary` and pan are [g].

- [ ] **The steps of a place.** Snow's small unrest (`un`, 0.8 to 5 Hz) stays in the samples. Snow starts 4 dB short at 4 kHz: raise both veils' low-pass from 2,300 Hz until it fits.

### Task 14: Jungle, swamp, river
**Files:** *Create:* `src/audio/places/wet.ts`, `src/audio/synth/places/wet.ts`. *Modify:* the place five. *Test:* `test/unit/soundPlaces.test.ts` (run, not changed).
**Interfaces:** as 11.

`selva-con` in `amb.src.mjs`, `rio` in `$S/samples/ronda7/final/trial/rio.det.mjs`, `pantano-sin` in `rest.src.mjs`.

| Bed | Rate | Lap s | LUFS | Width | Movement, depth dB |
|---|---|---|---|---|---|
| jungle `damp` | 12 k | 5.5 | −24 | 1 | drift, not `apart`, 4 |
| jungle `big`, `small` | 16 k, **48 k** | 5.0, 4.0 | −23, −28.5 | 0.85 | drift, 6 / 7 |
| jungle `insect0…2` | 24 k | 3.2, 3.7, 4.4 | −33.8 each | 0.9 | drift 0.025–0.12 Hz, not `apart`, 16 |
| swamp `still`, `reeds` | 8 k, 16 k | 5.0, 5.3 | −27.5, −28 | 0.9 | drift, 3 / 9 |
| swamp `water0`, `water1`, `small` | 12 k, 12 k, 16 k | 5.5, 4.6, 5.8 | −26.5, −26.5, −30.5 | 0.9 | still |
| river `run`, `small`, `big`, all **`stereo`** | 24 k, 24 k, 8 k | 4.9, 5.0, 5.8 | −21.5, −24.1, −28.1, after the pressing | – | still |

| Loose, 8 variants | A minute, least gap | Level, `vary` | Pan | Echo | Run |
|---|---|---|---|---|---|
| jungle `pat`, 24 k | 20; 1.2 s | −25 LUFS; [−9, 0] | 0.9 | air −6 | 2–4, gap 0.11–0.42, fall [−5, 0]; `end`: `puddle`, 3 variants, chance 0.3, −3 dB |
| swamp `bubble`, 16 k | 12 families; 2 s [g] | −23.7 LUFS; [0, 0] | 0.7 [g] | air −7 | 1–4, gap 0.2–0.62, fall [−6, 0] |

- [ ] **The steps of a place.** The engine has no limiter a layer, so `limit` works in the samples: river `small` and `big` (`limitPair`, `loop`) at 13.5 and 14.3 dB over the unpressed lap's own loudness, jungle `pat` so that it peaks at −8 dBFS in the mix. `wet.ts` gains `rim`, `edge` and `calm` of `rio.det.mjs`.
- [ ] **The river's draw.** `seeds` compares thirds and cannot see clarity. For `small`, try 16 draws and take the one nearest to 17.8 bubbles a second over 12 dB and 3.6 over 15 in the mixed place (`bubbles` of `judge/lib.mjs`), then the nearest thirds. The mixed river keeps the ears' likeness at 1–3 kHz at 0.45 or more (chosen 0.52–0.57, the blurred one 0.16).
- [ ] **The swamp,** whose `water0`, `water1` and `small` are small sounds too: the same two measures against the chosen clip. If either falls as the first river's did, those beds become `stereo`; report the bytes.
- [ ] **Known:** jungle within 0.8 dB, river about 1. `unitBytes('jungle')` at most 2.5 MB.

### Task 15a: Coast and volcano
**Files:** *Create:* `src/audio/places/shore.ts`, `src/audio/synth/places/shore.ts`. *Modify:* the place five. *Test:* `test/unit/soundPlaces.test.ts`.
**Interfaces:** as 11; Pieces, movements, moments.

`costa` in `rest.src.mjs`; `horno-a` in `amb.src.mjs` (its `SET`, `tremble`, `licks`, `level`, `blunt`, `tick`, `crack`, `lava`, `pit`).

| Bed | Rate | Lap s | LUFS | Width | Movement, depth dB |
|---|---|---|---|---|---|
| coast `surf0`, `surf1`, `surf2` | 8 k, 12 k, 24 k | 5.5, 5.0, 4.3 | −20.5, the three together | 0.9 | `wave` `surf`, at 0 / 0.5 / 1 |
| coast `foam` | 24 k | 3.5 | 4.5 under the surf | 0.9 | `wave` `foam` |
| coast `hush`, `wash` | 12 k | 4.6, 5.8 | −30, −33 | 0.9 | `drift` 0.05–0.3 Hz, 4.4 / `wave` `wash` |
| volcano `deep`, `body` | 12 k | 6.5 | −24.5, −22.5 | 0.6, 0.45 | `press` 0.025–0.1 Hz, 4.8 / 4 |
| volcano `breath` | 24 k | 3.8 | −32 | 1 | the same `press`, 1.2 |

| Loose, echo null (`pit` puts it in) | Level | A minute, least gap | Pan | Run |
|---|---|---|---|---|
| volcano `ember`, 24 k, 8 × 0.6 s | the biggest peaks at −6 in the mix, each by its size (the R6 player's list), `vary` [−1.5, 1.5] | 11.4 groups, 28.5 embers; 0.6 s [g] | 0.65 | 1–4, gap 0.12–0.9, fall [0, 0] [g] |
| volcano `bubble`, 16 k, 5 × 2.0 s | loudest −19.3, `vary` [−1, 0.8] | 12; 1.5 s | 0.6 | – |

- [ ] **The moving colour** (D §8.2), a new test: a surf made as `sweep.mjs` does, one filter moving from 380 to 1,900 Hz, against the three loops with the mover's gains, on the same wave. In each octave from 100 to 6,400 Hz, over the 0.2 s blocks within 25 dB of the loudest, the mean difference is at most 1.5 dB.
- [ ] **The steps of a place.** The three surf loops keep their natural difference, which `GAINS` takes away: `level` = one common number − its `GAINS`. The furnace's `deep` and `body` share one trembling: both come from the fork `shared` and have one lap. Furnace known within 0.6 dB.

### Task 15b: Mountain and the high wind; the sixteen together
**Files:** *Create:* `src/audio/places/mountain.ts`, `src/audio/synth/places/mountain.ts`. *Modify:* the place five. *Test:* `test/unit/soundPlaces.test.ts`, `test/unit/soundStock.test.ts`.
**Interfaces:** as 15a.

`montana` in `rest.src.mjs`; the whole, in `ronda3/open.mjs`. No loose sound.

| Bed | Rate | Lap s | LUFS | Movement |
|---|---|---|---|---|
| `wind0`, `wind1`, `wind2` (480, 900, 1700 Hz) | 12 k, 16 k, 24 k | 5.0, 4.6, 3.7 | −20.5, the three together | `spell` `wind`, at 0 / 0.5 / 1 |
| `horn` (430 Hz) | 12 k | 5.5 | −25 | `spell` `horn` |

- [ ] **Tests:**
  - the moving colour, as 15a's: one band-pass moving from 480 to 1,700 Hz (q 0.7) against the three loops
  - the horn slides: its loudest third at g over 0.9 lies above that at g under 0.1
  - mixPlace('sky'): −20 LUFS ±0.5
  - PLACE_SPECS has the 16, and only 'abyss' has no bed
  - soundStock: unitBytes add up to 25.5 MB at most (24.5 until 2027-01-02, by these tables' estimate; the places as made read 25,190,272 bytes, and the controller set 25,500,000: it is the sum of all sixteen, never held at once, and PLACES_MAX_BYTES, which bounds what is, stays); any three places and 'sky' fit in PLACES_MAX_BYTES
- [ ] **The steps of a place.** The winds keep their natural difference, as the surf's.
- [ ] **The sixteen.** One run of all the sound unit files, with their seconds in the report. Bound: 10 s together. If it is missed, no clip is shortened and no figure loosened: the user chooses.

### Task 15c: The sound tests' seconds, and the jungle's bytes
Added on 2027-01-02. Two bounds missed by Tasks 10 to 15a: the sound unit files take about 20 s together where the plan allows 10, and `unitBytes('jungle')` is 2,547,968 where it allows 2,500,000. Neither bound moved here; on 2027-01-02 the user ruled 20 s in place of 10 (D §9, Task 24i).
**Files:** *Modify:* `test/harness/soundMixer.ts`, `test/harness/soundMeasure.ts`, the sound unit files, `src/audio/places/wet.ts`, `src/audio/synth/places/wet.ts`, `src/audio/synth/draws.ts`, `test/sounds.lock.json`. *Test:* `test/unit/soundPlaces.test.ts`.
- [ ] **Seconds.** Profile first (`node --cpu-prof`), then take out what is computed twice or slowly: a mix, a filter or a sound made again for another assertion, per-sample closures, generic resampling where a plain loop does. Every place keeps its 120 s, its seed and every assertion, and every measured number stays equal to 1e-3 dB before and after (report the largest difference). Report the seconds of each sound file before and after, on a quiet machine, twice. If 10 s is still missed, say by how much and on what: the user chooses.
- [ ] **Bytes.** Jungle `small` goes from a lap of 4.0 s to 3.72 (no other lap of the place divides it): about 2,494,000 bytes. Its level and thirds are taken again by the steps of a place; a test holds `unitBytes('jungle')` at 2,500,000 at most.

### Task 16a: `/?sounds`: cards, switches, fingerprints
**Files:** *Create:* `src/ui/sounds/soundsPage.ts`, `src/ui/sounds/soundsModel.ts`, `src/ui/sounds/sounds.css`. *Modify:* `src/main.ts`, `test/tools/uiSmoke.ts`, `test/harness/browserMap.ts` (`src/ui/sounds/` into `NO_BROWSER_ROW`). *Test:* `test/unit/soundsPage.test.ts`, `test/unit/uiSmoke.test.ts`.
**Interfaces:** Hooks, ends and bench; Keys; The core (`createRand`); Worker and client; Stock; Engine. Model: `src/ui/textures/galleryPage.ts`. Produces `mountSoundsPage(root, o?: { spawn?; context? }): { dispose(): void }`. D §7.3.
- [ ] **Tests,** by `domShim`, `fakeWorker` and the false context:
  - a card for each of `SOUND_SETS`, water, lava and each of `PLACES`; a set's buttons are its acts and **Walk** (a step each 0.35 s by `delayS`, no timer);
  - `wrongKeys(prints, lock)` gives the `<key>#<variant>` that differ **or are missing**; `data-state` goes `making` → `done`, or `failed` when the worker dies twice; `data-wrong` and the text name the keys;
  - a place's card: Play, a button a layer, day or night (the woods), its making time; one place at a time. Echo size (2 to 8 blocks) and amount and Under water reach the engine;
  - after `dispose()`: no listener, `contexts` and `workers` 0.
- [ ] **Write.** Order: echoes, blocks, the place asked for, the rest. Every sound is made for its print; only the place heard is kept. One layer alone: stop the engine and make another whose `specs` holds that layer. `#sounds-times`: the worker's ms for echoes, blocks and each place (25 reads it). Route in `main.ts` beside `textures`.
- [ ] **Smoke.** Step `sounds` after `textures`, as `runTextures`: `done` within 120 s, `data-wrong` empty, a click on a step and on a place, no page error, no wider than `PHONE_VIEWPORT`. The smoke's Chrome gains `--mute-audio`.

### Task 16b: `/?sounds`: compare with a file, and its links
**Files:** *Create:* `src/ui/sounds/compare.ts`, `src/sound/decode.ts`. *Modify:* `src/ui/sounds/soundsPage.ts`, `src/ui/sounds/sounds.css`, `src/ui/worldsMenu.ts`, `src/ui/help.ts`, `src/ui/palette.ts`, `test/tools/uiSmoke.ts`. *Test:* `test/unit/soundsPage.test.ts`, `test/unit/help.test.ts`, `test/unit/palette.test.ts`, `test/unit/uiSmoke.test.ts`.
**Interfaces:** Engine (`decodeFile`, `specs`); Shapes.
- [ ] **Tests:**
  - `clipTarget(name)`: `amb-<clip>.mp3` and `bloque-<material>-<n>.mp3` give their card. In `PLACES`' order: pradera, bosque, bosque-noche-con, selva-con, pantano-sin, sabana-con, desierto, nieve, montana, costa, rio, horno-a, cueva, cueva-frondosa, cueva-espeleotemas, abismo; blocks piedra-2, hierba-1, arena-3, madera-2, nieve-2, cristal-3, agua-1. Any other: null, the user picks;
  - `matchGain(ours, file)` brings two signals 12 dB apart within 0.5 dB, and lowers the louder one rather than pass a peak of −1 dBFS;
  - the file plays through the engine, as a made-up place with one `still` bed, `hop: false`; the switch fades one to the other. An undecodable file gives a line on the card;
  - the links `start-sounds`, `help-sounds`, `palette-sounds`, each after its Textures link; `START_BUTTONS` gains one.
- [ ] **Write.** Two inputs: one file, and one with `webkitdirectory`. Loudness here: BS.1770's two filters and the mean power, no gating.
- [ ] **Smoke:** a short WAV in the OS's temporary folder, given by `DOM.setFileInputFiles`; the card says it is ready. After `H npm run build`, `find dist -iname '*.wav' -o -iname '*.mp3' -o -iname '*.ogg'` prints nothing.

### Task 17: Midway: the user listens
**Files:** nothing in the repository; clips and the private page under `$S/midway/`.
**Interfaces:** Command lines; Recipes (for the repairs).
- [ ] **Clips.** `H node test/tools/sound.ts clips --out $S/midway/wav --blocks`, then MP3 with ffmpeg. Each place beside the chosen clip, at one loudness; alone, the high wind and lava; the relatives beside their parents.
- [ ] **Page,** from `$S/samples/ronda6/page/index.html`, in Spanish, for a phone, in the order of D §11 item 1, with a note where a figure missed. The controller publishes it as a private artifact.
- [ ] **To listen for,** told on the page, as the thirds cannot show it (5b):
  - *Stone* is pressed harder than the approved takes, as the level table asks: steps at −26.0 LUFS against −26.9, −28.4 and −26.6, place at −25.0 against −27.1. In 5 ms levels the toe peaks 0 to 1 dB from the heel (approved: 2 to 3 under it), and the heel dies more slowly. Does a step still sound like heel, then toe?
  - *Glass, break:* its draws are the best of 32, not of 16 (D §8.2): mean 0.77 dB and worst 3.17, where 16 leave 1.16 and 5.56, over the bound of 5.
- [ ] **The long metrics once:** the controller runs `gh workflow run ci.yml --ref sp8c1/sound -f full=true`, not while a cold pair is measured.
- [ ] **The message,** in Spanish, by the controller: both links, what nobody has heard yet, and the questions of D §11 item 1.
- [ ] **The answer** goes word for word into `$MAIN/.superpowers/sp8c1/notes.md`.

### Task 18a: Two reads of the store, and the listener
**Files:** *Create:* `src/audio/model/listen.ts`. *Modify:* `src/world/store/store.ts`. *Test:* `test/unit/soundListen.test.ts`, `test/unit/zeroAlloc.test.ts`.
**Interfaces:** Listener.
- [ ] **The store,** tests on a store made as in `zeroAlloc.test.ts:1578`; then both reads beside `lightAt` and `heightAt` (`store.ts:913-957`), through `FINAL_CAVE`, and `REC_AUX_A` with `AUX_A_OFFSETS.surfaceBiome`; both in `VoxelStore`:
```ts
expect(s.caveAt(x, 400, z)).toBe(0); expect(s.caveAt(x, -65, z)).toBe(0);       // lightAt throws there
expect(s.caveAt(absent, 20, z)).toBe(-1); expect(s.surfaceBiomeAt(absent, z)).toBe(-1);
expect(s.caveAt(x, 20, z)).toBe(written); expect(s.surfaceBiomeAt(x, z)).toBe(writtenBiome);   // negative x too
```
- [ ] **The listener's tests.** A reader over a function `(x, y, z) => block`, sky light by column; `settle()` calls `listen` 40 times.
  the answer is right for each of [['open field', 'open'], ['yard of walls, no roof', 'open'], ['closed house', 'room'], ['tunnel, 6 blocks in', 'cave'], ['tunnel, 1 block in', 'open'], ['dug tunnel in abyss rock', 'abyss'], ['cave byte abyss', 'abyss']]; 'a house that opens stays a room until sky 14 or half the rays'; 'a dug tunnel keeps the last kind of cave; the first one is plain'; 'y %i: no throw; over 319 open' for each of [400, -65, -100]; 'a column that is not published keeps the last answer, loaded 0'; 'nearest sea, river, land; deep; a frozen, drained or covered sea is not water; `near` counts a biome 60 blocks away, `biome` does not'; 'an answer after 7 calls; a grid after 33, and nothing of it before; `jumped` starts afresh'.
- [ ] **Write.** What D §6 leaves open:
  - **Rays:** the 6 axes and the 8 corners, whose height is 0.6 of their side, from the centre of the eye's voxel. A ray is shut when it meets a block of `COLLIDE`, or reaches 24 blocks where sky light is 0. `mean` is over all 14, an open one counting 24.
  - **Range:** y is held to −64…319 before `lightAt`; above, sky is 15; below, 0.
  - **Abyss:** `caveBiomeOf(byte) === CAVE_BIOME.abyss` (`core/constants.ts`), or byte 0, sky 0 and over 7 rays ending on `SOUND_ABYSS`. **Shut in:** D §6, 0.7 being 10 rays and 0.5 seven. Cave against room: the eye's y against `worldSurfaceWG` (`naturalY`); `groundY` is `motionBlocking`.
  - **Grid:** centred on the eye at the pass's start. Water is a `WaterKinds` other than 0 **and** water at `fluidAt(x, 63, z)`; any other point counts under its own biome, in `near`, and in `biome` within 16 blocks. The pass writes to the array's second half and copies at its end.
- [ ] **No allocation:** in `zeroAlloc.test.ts`, 10,000 `listen` calls on a loaded column beside an absent one, by `expectAtRest`.

### Task 18b: AU3, and the metric files' place in CI
**Files:** *Create:* `test/metrics/listen.metric.ts`. *Modify:* `.github/scripts/metricShards.mjs`. *Test:* `test/unit/shards.test.ts`.
**Interfaces:** Listener; Hooks, ends and bench (the rows).
- [ ] **The metric:** the share of right answers. Seed 42, the default profile whatever `METRICS_PROFILES` says; three `genRegion` windows of 6 × 6 chunks, `upTo: 'L'`, `threads: 1`: round `findSpawn`'s column; one rich in caves and one in abyss, near chunk (−104, 96), picked once. **All three are literals in the file.** It imports neither `caveSites.ts` nor anything else that reaches `src/sim/` (`region.ts` and `spawn.ts` do not): a change in the sim would select it, and CI's first job would fail.
  - **Places:** 2,000 from `Xoshiro128`, air or water, in the middle 48 × 48 blocks; `createHeard()` and 7 calls each.
  - **Labels, without the listener:** water at the eye: fluid. The cave byte's biome is abyss: abyss. Sky light 0 under `worldSurfaceWG`: cave. Sky light 15 at or over it: open. Anything else is a cave's mouth: drawn again. `expect.soft`: at least 200 places a label.
  - On `fast` the file holds one skipped test (`currentTier()`).
- [ ] **Run it.** Parked, it ends *skipped, value recorded*: `test/metrics/.out/AU3.json` is at least 0.95. Below it, mend the listener, not the label.
- [ ] **CI.** `shards.test.ts` first; then the file beside `sound.metric.ts`, in `files` and `whole` of `waterfalls-light-slice-0`, with the job's comment; if it holds more than three by now, the controller decides, by D §9. `node .github/scripts/changes.mjs --self-test` passes.

### Task 19: The biome table and the director
**Files:** *Create:* `src/audio/model/biomePlaces.ts`, `src/audio/model/director.ts`. *Test:* `test/unit/soundDirector.test.ts`, `test/unit/zeroAlloc.test.ts`.
**Interfaces:** Director; Listener; Shapes (`Scene`); Keys.
- [ ] **The table's tests,** over `SURFACE_BIOMES`: each of the 28 has the place of D §5.4, written out in the test; an unknown name throws; `water` is 1 for ocean, warm and frozen ocean, 2 for deep ocean, 3 for river and frozen river, else 0, the beaches too; `coldNight` is taiga alone; `high` is every land but the volcano.
- [ ] **The director's tests.** `scene(over)` fills a `heard` by hand; `run(seconds)` steps at 60 a second with a `ready` the test controls.
  'a border of 60 and 40 % gives both, and the squares add up to 1'; 'the wood turns at night; taiga without crickets: warmNight 0'; 'ground at 150 is mountain, at 110 is not; an eye at 150 over a plain is not'; 'sea: nothing at 64 blocks, alone at 8; the deep one 4 dB less when land is 64 away'; 'a river adds to the land and takes nothing from it'; 'climb to y 400: places 0, sky 0.63, and back' (−4 dB); 'roof: −15 dB in a closed house, 0 in a cave, where the cave is 1'; 'echo: tunnel alone at mean 2 blocks, cave alone at 8, both 0 in a field'; '384 blocks a second over borders: `wanted` 2 only after 0.5 s, never a fourth place; at once for the first answer and after `jumped`'; 'a place that never comes: the old one is silent after 3 s and its fade' (Review Focus 4: forest, then abyss with ready false); '%s cave: %s at 1, alone' for each of [['plain', 'cave'], ['lush', 'lush-cave'], ['dripstone', 'dripstone-cave'], ['abyss', 'abyss']]; 'ahead: the plain cave, and a desert 50 blocks away'; '10 h of random scenes: at most 3 places over 0, land and sea squares at most 1, no NaN'.
- [ ] **Write.** The sums, in this order, on **power** (the square of the weight):
  1. Cave or abyss: that place at 1, nothing else. `loaded` 0 or a fluid: the last target stays.
  2. Land by `biome` over `cells`. Dry points of a water biome count only if their place is snow: a drained sea is silent. Forest splits by `night`; `warmNight` is the part of its points without `coldNight`. Of the places marked `high`, a part rising evenly from `naturalY` 110 to 150 goes to the mountain.
  3. Sea: `n = clamp((64 − d) / 56)`, d straight to y 63; coast gains `n`, land keeps `1 − n`. Deep: −4 dB × `clamp((dLand − 32) / 32)`. River gains its own `n`.
  4. Height over `naturalY`, 24 to 96 as h: places × `1 − h`, `sky` gains `h`, at −4 dB.
  5. Roof, on outdoor places and `sky`: −15 dB × `(1 − sky/15) × blocked/14`.
  - **Moves:** power goes in a straight line to its target in 3.5 s, in 1 s after `jumped` and for the first answer; the weight is its root, by the dB of 3 to 5. A fourth place waits at 0 until one of the three is there; `sky` is not counted.
  - **Not ready:** what is there stays, at most 3 s from when the want began, whatever is wanted next, then fades.
  - **Ahead (1):** the plain cave; the places of `near`; the coast or the river when the grid holds one; the other half of the wood.
  - **Echo:** `a = (1 − sky/15) × blocked/14`, `t = clamp((log2(mean in blocks) − 1) / 2)`; tunnel `a·cos(πt/2)`, cave `a·sin(πt/2)`; each smoothed over 0.7 s.
- [ ] **No allocation:** 10,000 `step` calls in `zeroAlloc.test.ts`.

### Task 20a: The block table, and AU4
**Files:** *Create:* `src/audio/model/blockSounds.ts`, `test/metrics/sound.metric.ts`. *Modify:* `.github/scripts/metricShards.mjs`. *Test:* `test/unit/soundBlocks.test.ts`, `test/unit/shards.test.ts`.
**Interfaces:** Blocks, edits, feet; Keys; Hooks, ends and bench (the rows).
- [ ] **Tests.** `of(name)` is `SOUND_SETS[STATE_SET[REGISTRY.parseStateKey(name)]!]`:
```ts
test('every state but air has a set', () => { for (let s = 0; s < REGISTRY.stateCount; s++) expect(STATE_SET[s] === 255, String(s)).toBe(s === AIR); });
test.each([['stone', 'stone'], ['obsidian', 'stone'], ['grass_block', 'grass'], ['oak_leaves', 'grass'], ['sand', 'sand'], ['oak_planks', 'wood'], ['ice', 'glass'],
  ['mud', 'mud'], ['clay', 'mud'], ['dirt', 'dirt'], ['gravel', 'gravel'], ['abyss_ash', 'ash'], ['abyss_stone', 'abyss']])(…);
test('plants −6 dB and cut at 0.12 s [g] ("short and quiet", D §5.1); torches −6, wool −3; the rest 0 and whole; ice, packed ice and the ladder step at −4 [g]', …);
test('plants and torches are not stepped on; the ladder is, though it does not collide', …);
```
- [ ] **Write:** one loop over the states at load, by `SOUND` (`src/world/blocks/index.ts`), then D §4.1's and §5.1's exceptions by type: mud, clay, abyss ash. `STATE_STEPS` is `COLLIDE` or `CLIMBABLE`.
- [ ] **AU4:** of the states with `STATE_STEPS` 1, and of every other state with a set for `break` and `place`, the share whose `BLOCK_KEY` has `variantsOf` over 0. Parked: `test/metrics/.out/AU4.json` reads 1. The file reaches nothing in `src/sim/`, here or in 21b (18b says why).
- [ ] **CI:** `shards.test.ts` first (it holds the whole table and the count of `rest`), then the file in `files` and `whole` of `waterfalls-light-slice-0`; `changes.mjs --self-test`.

### Task 20b: Edits, buckets, tools, undo
**Files:** *Create:* `src/audio/model/editSounds.ts`. *Test:* `test/unit/soundEdits.test.ts`.
**Interfaces:** Blocks, edits, feet; Keys; Shapes.
- [ ] **Tests** (Review Focus 2). Values are `state << 8 | fluid`; `heard(edits, out)` gives the keys.
  'NO_ENTRY_VALUE is the sim's NO_ENTRY'; a case for each row of D §5.1's table of edits, and: the undo of a bucket of lava is a lava splash; a fill from the sea (`ok` false, `permanent`, 8 eighths) a water splash; a take of 5 eighths, and a pour that added nothing (`prev` equals `next`), silent; 'a click on generated ice: glass, then a small splash' (prev NO_ENTRY, next air | water); 'a tool on generated ice: glass alone' (next dry air); 'undo with generatedExpect: the old block is the generated one, not expect 0'; 'revert with still over generated ice: air, so no place' (next is an entry of dry air); 'the same over generated stone: next NO_ENTRY, so the stone is placed'; 'generated answers −1: the edit's own expect and value'; '32,768 edits: 3 or 4 sounds within 0.15 s, the commonest first, at most 256 `generated` calls a side'.
- [ ] **Write:**
  - **First the bucket:** one edit with `bucket: 'take'`, `ok` or `'permanent'`: a splash of `takenFluid` at 8 `takenEighths`; under 8 the bucket stays empty: silent.
  - Then refused, or `prev[k] === next[k]`: silent. The rest by `oldAndNew`'s two values alone: same state and another fluid, a splash of the new one, or of the old if none is left; new state air, `break` of the old; else `place` of the new.
  - Old ice or packed ice, new air **with water**: a second ask, splash, −8 dB, 0.08 s later [g].
  - Gain and cut are `STATE_DB` and `STATE_CUT_S`. Under 3 edits each has its own; from 3, evenly spaced cells counted by set and act into one array made once, then the 3 or 4 commonest at 0, 0.05, 0.10 and 0.15 s. Ties go to the first seen.

### Task 21a: Steps, landing, water, ladder
**Files:** *Create:* `src/audio/model/feet.ts`. *Modify:* `src/player/walk.ts`. *Test:* `test/unit/soundFeet.test.ts`, `test/unit/walk.test.ts`, `test/unit/zeroAlloc.test.ts`.
**Interfaces:** Blocks, edits, feet; Keys; Shapes.
- [ ] **The walk:** `medium` is 1 in water, 2 in lava, 3 on a ladder, 0 on land; water wins over a ladder in it. `placed` rises by one in `setFeet`, in `arriveFeet` and again at its late snap, and in an unstuck that moves the body; by none in 200 ticks of walking, falling or swimming. The late snap calls no `setFeet`, so it counts by itself.
- [ ] **The tracker's tests** (Review Focus 3). `walkTo(points)` feeds frames; the floor is a function.
  '16 blocks walked: 10 steps, of the block under the feet; a current with no key held: none'; 'on an edge, the centre over air: the nearest block under the body'; 'fall of 2, 5 and 60 blocks: louder each, 60 at +6 dB, one ask'; 'a fall that begins and ends inside one frame of 5 ticks still lands'; '%s from 60 blocks up: no landing, no step' for each of ['teleport', 'F', 'late snap', 'unstuck'] (`placed` changes, or snapPending); 'into water: a splash, louder from higher; out: a small one; five crossings in 0.4 s: one'; 'swimming: strokes by distance; lava has its own keys; a ladder: a soft step each 1.6 blocks up or down'; 'not walking, or a block not loaded (−1): null'.
- [ ] **Write.**
  - **Afresh** when `placed` changed, while `snapPending`, when `walking` is false: distance 0, highest y = y, `medium` taken without a splash.
  - **Ground:** the block at y − 0.5 under the centre; if `STATE_STEPS` is 0, the nearest other of the up to four under a body 0.6 wide. None: no sound.
  - **Landing:** `onGround` now, and the highest y since the last ground, that one included, more than 1 above y: 6 dB × `clamp((fall − 1) / 9)` [g]. It counts as a step.
  - **Water:** in, −6 dB rising to 0 at a fall of 5 blocks; out, −9 dB; 0.4 s apart. Strokes each 1.8 blocks in three dimensions, `moving` only; up and down counts only past the last block of height swum through (24g). All [g].
  - **Order in a frame:** splash, landing, step or stroke; one ask at most.
- [ ] **No allocation:** 10,000 `frame` calls, steps among them, in `zeroAlloc.test.ts`.

### Task 21b: AU1 and AU2; SP8c1 counts as started
**Files:** *Modify:* `test/metrics/sound.metric.ts`, `test/harness/sp.ts` (`STARTED_SPS`; `CURRENT_SP` stays SP8b1, as SP8b2 has not started), `src/core/ids.ts` (its comment), `test/thresholds.lock.json`. *Test:* `test/arch/sp.test.ts`.
**Interfaces:** Making and the lock; Engine (`createFalseAudio`, `SoundCounts`); Blocks, edits, feet; Shapes (`Scene`, filled by hand); Hooks, ends and bench (the rows).
- [ ] **AU1.** Every ref made once, last first. `mismatches`: prints that differ from the lock, and names on one side only. `faults`: sounds with a value that is not finite or over 0.99; for the echoes, the first alone.
- [ ] **AU2.** One hour on `createFalseAudio`, 20 frames a second, jungle and volcano at weight 1 in turn; runs at 3.6 steps a second through the tracker, a click each 0.25 s and 32,768 edits each 10 s through `editSounds`, a splash each 5 s. The value is the largest `counts().voices`. `expect.soft`: at least 12, and `played` grew each minute.
- [ ] **Run them parked.** Over 6 s, fewer frames a second, never a shorter hour.
- [ ] **Started.** `sp.test.ts` first: `STARTED_SPS.slice(-3)` is `['SP8a', 'SP8b1', 'SP8c1']`, `CURRENT_SP` and `currentSpOf(STARTED_SPS)` still `'SP8b1'`. Then the change and `npm run test:accept-thresholds`. All four gate now: run both metric files again.

### Task 22a: The volumes, the Audio tab, the key K
**Files:** *Modify:* `src/ui/settings.ts`, `src/ui/settingsPanel.ts`, `src/player/keymap.ts`, `src/ui/world/worldPage.ts` (the action's case beside `nightVision`), `src/ui/styles.css`. *Test:* `test/unit/settings.test.ts`, `test/unit/settingsPanel.test.ts`, `test/unit/keymap.test.ts`, `test/unit/help.test.ts`, `test/unit/worldPage.test.ts`.
**Interfaces:** Settings, rule, world; Engine (`VOLUME_KINDS`). D §7.2. Produces `toggleMute` beside `toggleNightVision`.
- [ ] **Tests:**
```ts
expect(normalizeSettings({ rd: 8 })).toMatchObject({ volumes: { master: 100, effects: 100, ambience: 50 }, muted: false });   // old settings
expect(normalizeSettings({ volumes: { master: 140, effects: 33.4, ambience: 'x' }, muted: 1 })).toMatchObject({ volumes: { master: 100, effects: 33, ambience: 50 }, muted: false });
```
  - the panel: three tabs, one section at a time, a row for each of `VOLUME_KINDS` with its hint; a slider calls `onSettings` with the whole new `volumes` and no other change; `setMuted(true)` only ticks the box;
  - KeyK resolves `mute`, with Ctrl nothing; the help lists it; `toggleMute` saves, ticks the box and shows "Sound off" or "Sound on".
- [ ] **Write.** Freeze `volumes` in `SETTINGS_DEFAULTS` too. `rangeInput` is keyed by `SETTING_RANGES`, and the volumes take their rows from `VOLUME_KINDS`, 0 to 100, step 1. `since: 'SP8c1'`, group `view`.

### Task 22b: Start and stop, the hidden tab, the sign
**Files:** *Create:* `src/sound/runRule.ts`, `src/ui/world/soundSign.ts`. *Modify:* `src/ui/styles.css`. *Test:* `test/unit/soundRun.test.ts`.
**Interfaces:** Settings, rule, world; Engine, part 1. The tests run the rule over the real engine on the false context.
- [ ] **Tests** (D §7.2):
  - Chrome: it runs at once, with no sign. Firefox (`refuseResume`): the sign shows; a `gesture()` resumes, and it goes at `changed()`;
  - muted from the start: no `resume` and no sign at any gesture; then unmuted: it runs;
  - hidden: one fade, then one `suspend` at its end; visible again: `resume`, no gesture needed;
  - **Review Focus 1.** Every order of `{ visible: false }`, `{ visible: true }`, `{ muted: true }`, `{ muted: false }` and `gesture()` inside one 50 ms fade, all 120, then 1 s more: `running` exactly if the last `muted` is false and the last `visible` true. No `suspend` follows a wish to run, no `resume` a mute;
  - a fade that ends after `stop()` calls nothing; the sign is off.
- [ ] **Write.** One function reads the facts; every event and every fade's `done` calls it. `resume()` is called again in **every** gesture until `running`: one that waits does not wake at the click. The sign appears by a CSS animation after 0.5 s, lest Chrome flash it, and lets clicks through.

### Task 23a: In the world: making, listening, edits, steps
**Files:** *Create:* `src/ui/world/worldSound.ts`. *Modify:* `src/ui/world/worldPage.ts`, `src/ui/world/frameStep.ts`, `test/harness/browserMap.ts`. *Test:* `test/unit/worldSound.test.ts`, `test/unit/frameStep.test.ts`, `test/unit/zeroAlloc.test.ts`.
**Interfaces:** Settings, rule, world; The core (`createRand`); Worker and client; Stock; Engine; Listener; Director; Blocks, edits, feet. D §4.4, §5.1, §5.2.
- [ ] **K under the map (the controller, 2027-01-02):** the ambience goes on under the map, so `mute` joins `map` in `src/player/input.ts`' exception: it acts while the map owns the controls, and `nightVision` still does not. A test of each; text fields stay safe.
- [ ] **Tests,** with a false worker that answers at once, the false context and a small store:
  - before `revealed()` only the three echoes are asked for; after it: the needed places, the echoes still missing, the blocks with steps first, the places ahead; one request at a time;
  - `wrap(path).post(e)` **is the promise of `path.post(e)`**; an accepted stone gives one place sound, a refusal none, an edit while suspended none, also after the resume; `pending` and `enabled` stay live;
  - a scripted walk gives the tracker's steps, one `played` each; none with `paused`, flying, or after `jumped()`;
  - `eyeFluid` ≠ 0 reaches `setUnder`, `paused` `setMenu`, `settings({ muted: true })` the rule;
  - what `takeDropped()` gives is unloaded, never a place that sounds;
  - `zeroAlloc.test.ts`: `frame` and `listen` of a player at rest, under the bound as it is;
  - `frameStep`: `listen` is called once a frame, in the second read section, after `eyeFluid` is written.
- [ ] **Write `worldSound.ts`.** One `ListenReader`, made once, over `store`; its `fluidAt` is `read.fluidAt`, which hides water not yet revealed. `frame` runs after the read section: the tracker's `blockAt` goes inside an `enterRead`/`exitRead` of its own. `night` is `1 - dayFactor(t)`. Wanted 2 goes to `needed`, heaviest first, wanted 1 to `ahead`. Gestures: `keydown`, `pointerdown`, `pointerup` on `window`, captured and passive; `visibilitychange` on `document`; all added in `createWorldSound`.
- [ ] **The page's seams,** in `worldPage.ts`:

| Where | What |
|---|---|
| after `await workers.attachStore(…)` (4954) | create it, unless `opts.flight`, `opts.bench`, `q.enterBench` or `q.shot` |
| `state = 'revealed'` (5234) | `revealed()` |
| `createWorldNotices(host, reloader)` (5876) | comes after the reveal: until then keep the sound's one line, and show it here |
| the streaming `createEditPath` (5887) | `wrap`, before `countAccepted` and the history take it: undo, redo and the tools sound |
| `applySettings`, the `mute` case | `settings(…)` |
| `onArrive` of the streaming `createTeleport` | `jumped()` |
| the streaming `createFrameStep` | `listen`, with `fly` as the eye; `frame(f)` from `onRendered`, one reused object |
| `teardown` | `stop()` (23b does the other ends) |

- [ ] `worldSound.ts` and `soundSign.ts` into `NO_BROWSER_ROW`; `H npm run build`.

### Task 23b: In the world: the four ends, the guard, failures
**Files:** *Modify:* `src/ui/world/worldSound.ts`, `src/ui/world/worldPage.ts`, `test/tools/uiSmoke.ts`. *Test:* `test/unit/worldSound.test.ts`, `test/unit/worldPage.test.ts`, `test/unit/uiSmoke.test.ts`.
**Interfaces:** Hooks, ends and bench; Settings, rule, world. D §7.2 "Four ends", §7.4.
- [ ] **Seen (the controller, 2027-01-02):** one headless screenshot each of the Audio tab, with its hint line, and of the sign under the centre, at 1280×720 and 800×600; mend what overlaps or is cut. Nobody has seen either in a browser.
- [ ] **Tests, the guard** (Review Focus 5). Plant a throw in turn in `createSoundEngine`, `createGain` at the 1st, 10th and 100th call, `unitRefs`, `store.caveAt`, the director, the tracker, `editSounds`, `counts`, and a `visibilitychange`. Each time: no method of `WorldSound` throws, `notice` is called **once** with "The sound stopped working; the world goes on", every count but `played` is 0, listeners and sign are gone, and the wrapped path still answers.
  - A worker that dies twice: the same line once, and the engine goes on with what it has; a place that never comes is silent after 3 s. No `AudioContext`: the line, and nothing else.
- [ ] **Tests, the ends:** `releaseOnFailure` stops the sound even if the pool's `terminate` throws; `handleContextLoss` stops it before the notice; the streaming `failAfterReveal`'s release list has it; `stop()` twice, and while a sound is being made or copied: 0.
- [ ] **Write.** One `guard(f)` round the body of every method, listener and callback. `stop`: listeners, rule, sign, client, engine. The `onended` of a voice, of a bed's piece and of a fade (`voices.ts`, `beds.ts`, `engine.ts`) is called by the browser: since Task 24c the engine keeps what one throws, and its next `frame`, inside the guard, throws it.
- [ ] **Smoke,** in the step `world` or one beside it: after a click `contexts` and `workers` are 1 and, within 30 s, `beds` > 0. Then 0 in every field but `played` after `forceFatal`, after `WEBGL_lose_context`, and after **a failed load**: a script given by `Page.addScriptToEvaluateOnNewDocument` wraps `window.Worker` and sends an `error` event to the first `task.worker` once `__wiTest.sound().contexts` is 1. A throw planted in the live page's `AudioContext.prototype.createGain`, then an edit: the notice shows and `__wiWorld.frames` goes on rising.

### Task 23c: The whole frame with the sound, under its 256 bytes
Added on 2027-01-02. `frame` and `listen` at rest read 35 to 50 B a call, held at 78 by a limit Task 23a set itself; the whole walking frame with the sound read 250 to 267 B where every frame step is held at 256 (`FRAME_STEP_ALLOC_MAX`).
**Files:** *Modify:* `src/ui/world/worldSound.ts`, `src/audio/model/feet.ts`, `src/sound/beds.ts`, `src/sound/engine.ts`, `src/audio/model/director.ts`, `src/ui/styles.css` as needed. *Test:* `test/unit/zeroAlloc.test.ts`, `test/unit/worldSound.test.ts`.
- [ ] **Test first:** the walking frame step at rest with the world's sound hooked in (`listen`, `frame`), two places sounding, holds `FRAME_STEP_ALLOC_MAX` as it is, and does so wherever the test stands in the file (run it first, in its place and last).
- [ ] **Write.** Take out boxed numbers: state in a `Float64Array`, no number handed through a call that is not inlined, `===` before `sameLevel` for each layer. No bound of the file moves; 23a's 78 comes down to what is then read, if lower.
- [ ] **The Audio tab:** the Mute box stands at the left of its column, in line with the sliders, at any width.

### Task 24a: The bench with sound
**Files:** *Modify:* `src/ui/world/bench.ts`, `src/ui/world/worldPage.ts` (the bench's own edit path and frame step), `test/tools/measureChrome.ts`, `test/tools/laptopParts.ts`. *Test:* `test/unit/bench.test.ts`, `test/unit/measureChrome.test.ts`, `test/unit/laptopParts.test.ts`.
**Interfaces:** Hooks, ends and bench; Settings, rule, world (`WorldSound`). D §9.
- [ ] **Tests:**
```ts
expect(benchSound(new URLSearchParams('bench=medium&sound=1'))).toBe(true);            // beside benchSimRd
expect(summarizeBench(rec, FIXED).stream).not.toHaveProperty('sound');                 // a silent run's JSON is today's
expect(withSound.stream.sound).toEqual({ asked: 185, played: 185, p95Ms: 0.2, worstMs: 1.5 });   // and edit.sound over L10
expect(outputName(parse('--route bench --gpu iris --legs L7-L14 --sound'))).toBe('bench-iris-chrome-legs-L0-L6+L7-L14-sound.json');
expect(routePath(parse('--route bench --sound'))).toBe('/?bench=medium&sound=1');
expect(() => parse('--route flight --sound')).toThrow('--sound applies to --route bench only');   // nor with --shot
expect(chromeArgs(sound, dir)).toEqual(expect.arrayContaining(['--mute-audio', '--autoplay-policy=no-user-gesture-required']));   // neither when silent
expect(soundProblem('L0-L6', { stream: { sound: { asked: 185, played: 184 } } })).toContain('184 of 185');   // no `sound` at all: a problem too
```
  `laptopParts.test.ts`: the part `LS` after `LA`.
- [ ] **The record.** `BENCH_FIELDS` gains `soundMs`, filled as `playerMs` is: a frame's `listen`, `frame` and `play` together. Through L1 to L4, the legs that fly (65 s), a step each 0.35 s of script time, the first at 0.35, `BLOCK_KEY`'s sets in turn, by `WorldSound.play`: 185. L10 asks once for each edit accepted. `played` is the rise of `counts().played` over the legs; L11 and L12 sound and are not counted.
- [ ] **The page,** in the bench's branch (5301), only with `sound=1`: `createWorldSound`, `revealed()` at once, `wrap` round `benchEdits` (5362) before its hooks take it, `listen` in its frame step, `frame` in `onRendered` with `walking: false` and `paused: false`, `jumped()` at its teleports, `stop()` in `stop`, in its `failAfterReveal`'s list and in `teardown`.
- [ ] **The tools.** `--sound` is written beside `--sim rd`, whose refusal of `--legs` is not copied. `soundProblem` is printed after each unit, and one makes the exit code 1, the file kept. `LS`: `--route bench --gpu iris --legs L7-L14 --sound`; `LA` is the same in silence. `ASSETS` and `RUNS` say `sp8c1`, with their pins (`measureChrome.test.ts` 138 and 191, `laptopParts.test.ts` 164 and 168); `COMMITTED_CELLS`, the gates and `OLDER_RECORD` (L8) keep their folders. **The agent does not run `LA` or `LS`.**
- [ ] **Controller, with the user's yes to the window, after the clock check:** `node test/tools/laptopParts.ts LA`, then `LS`. Bounds: p95 ≤ 0.3, worst ≤ 3 ms, no frame over 33 ms, `load.revealMs` ≤ 7,000 (6 workers here; the gate's own cell, with 4, stays silent). `load.revealMs` says nothing of the sound, which the bench makes after the reveal: Task 25 times that. The sound's figure leaves out the sounds of the edits (D §9).

### Task 24b: The review links
**Files:** *Create:* `docs/superpowers/specs/assets/sp8c1/links.examples.json`. *Modify:* `test/tools/uiSmoke.ts` (`--links sp8c1`), `test/tools/laptopParts.ts` (L7), `test/harness/impactMap.ts` (the folder in `DATA_EDGES['test/unit/uiSmoke.test.ts']`, or arch is red). *Test:* `test/unit/uiSmoke.test.ts`, `test/unit/laptopParts.test.ts`.
**Interfaces:** Director (`createBiomeTable`, in tests); Hooks, ends and bench. Produces `SP8C1_POSES`, `SP8C1_READINGS`, `sp8c1Link(id)`, `SP8C1_LINK_SET`, shaped as SP8b1's (`uiSmoke.ts` 2690–2865, 8822).
- [ ] **Tests,** copying SP8b1's block: constants equal the JSON; `LINK_SET_NAMES` ends `'sp8c1'`; each pose, generated in Node, has the biome or cave its row expects.

| Ids | Where (seed 42, default, at walking height unless said) |
|---|---|
| `beachForest`, `river`, `frozenSea` | 8 to 20 blocks from the water; `frozenSea` may take SP8b1's `seaEdge` |
| `mountain`, `volcano` | ground at y ≥ 150; the volcano's biome |
| `openSea`, `climb` | deep ocean, over 64 blocks from land; over a forest, 20 blocks up, to climb from |
| `tunnel`, `abyss`, `underWater` | a passage 2 to 3 wide that opens into a cave of over 8; the abyss's biome at the eye; the eye at y ≤ 58 in the sea |

- [ ] **Find the sites** with a throwaway script in the scratch folder. The pages carry **no** `shot=1`. Readings: voxels, as now, and a new kind `{ kind: 'beds', atS, min, max }` from `__wiTest.sound()` after a click: at least 2, and 0 in `abyss`. `L7` gains `--skip-build --links sp8c1`. Run `H node test/tools/uiSmoke.ts --links sp8c1`.

### Task 24c: The reviews' minors
**Files:** those the minors name, and their tests. **Interfaces:** the blocks of those files.
- [ ] The small findings the controller kept from every review, each with its file and line, in one commit, `fix`. Over 30 minutes of them: two tasks.

### Task 24d: `surfaceFuzz.test.ts` in two
Added on 2027-01-02. `unit (heavy-b)` read 297 s of 300 on an EPYC 7763 (run 53266917444): `surfaceFuzz` alone 250 s, its three long fuzzes 82, 100 and 66 s one after the other on one worker.
**Files:** *Create:* `test/unit/surfaceFuzzFloors.test.ts`; a harness file for what both need, if it is more than imports. *Modify:* `test/unit/surfaceFuzz.test.ts`, `.github/scripts/unitShards.mjs`, `test/unit/shards.test.ts`, `test/harness/fileCost.ts`, `test/harness/impactMap.ts` if arch asks.
**Interfaces:** none; `surfaceFuzzCaves.test.ts` shows how SP7c Task 35d did the same.
- [ ] **Move** the fuzz "with run-top-gated floor leaves", unchanged, to the new file: no tree, column, seed, assertion or bound changes. Show it: the number of tests before and after, and a fault planted in the fast path that the moved fuzz catches in its new home.
- [ ] **Place** the new file in `heavy-c` (199 s in that run) with a `FILE_COST` of its own, and take as much off `surfaceFuzz`'s, by the seconds above. The rule of `shards.test.ts` must still hold: the files without a cost stay in the shard with the least sum; say in the report which one that is, and move nothing else without need.

### Task 24e: Sea ice that is silent, and a world that opens under water
Found by Task 24b's links. **Files:** `src/audio/model/listen.ts`, its tests, and `biomePlaces.ts` or `director.ts` only if the first rule needs it; `test/metrics/g1.metric.ts`; repo `CLAUDE.md`; the design's 5.4.
- [ ] **Ice on any sea or river sounds like snow** (D §14: "frozen seas and rivers sound like snow"). Today a dry point of a water biome sounds only in `frozen_ocean` and `frozen_river`, yet the ice also lies over `ocean` and other water biomes: total silence 40 blocks west and 56 south of (1432, 1710) in 24b's world. Rule: a grid point of a water biome with `ICE` or `PACKED_ICE` at the sea's level counts as the frozen biome of its kind. A drained or covered sea stays silent. Failing tests first: an all-ice sheet over `ocean` gives snow alone; the same drained gives nothing; half ice, half open water gives snow and coast. No allocation, and AU3's bound as it stands.
- [ ] **A world that opens under shallow water is not a cave.** With no answer before, an eye in water is judged by sky light and rays as if dry, and the water's own dimming makes it `cave`: (742, 57.5, 1658) and (734, 57.5, 1650) in 24b's world. Rule: in that case an eye outside a natural cave, whose column has nothing but water from the eye to the surface, is `open`. An underwater natural cave stays a cave; once there is an answer, nothing changes. Failing tests first, both points' shape and a flooded cave.
- [ ] **24b's links still pass:** `npx vitest run --project unit test/unit/uiSmoke.test.ts`; put the silent place above into that file's Node check as a place that must have snow.
- [ ] `g1.metric.ts` finds gated cells in `assets/sp8c1/` first, when the folder has them, as it did for each part before. `CLAUDE.md`'s `?textures` line gets the wording its `?sounds` line has (the start screen's link opens in the same tab).
- [ ] Commit `fix(sound): sea ice sounds like snow, and a world that opens under water is no cave`.

### Task 24f: Branch review, the engine and the page's wires
**Files:** `src/sound/engine.ts`, `src/engine/soundClient.ts`, `src/ui/world/worldSound.ts`, `src/ui/world/worldPage.ts`, `src/ui/sounds/soundsPage.ts` (the silent worker), their tests; D §7.4. A failing test first for each.
- [ ] **Mute or a hidden tab leaves nothing begun behind** (P1, P2): at the fade's end, before the context is suspended, and where the context is not running, voices and beds are cleared. After the resume: no old tail, no bed of the place left. Back within the fade: nothing is lost. The echoes' frozen tail is accepted and written down in §7.4.
- [ ] **A failure after the reveal stops the sound at once** (P5), not after the last save's wait.
- [ ] **K after the sound turned itself off for good** (P6) does not say "Sound on": it shows the sound's own notice; the setting is still saved.
- [ ] **A sounds' worker that never answers** (M1) counts as dead after 15 s of frame time (each frame at most 0.25 s), in the world and on `/?sounds`: one restart, then the one line. No timer.
- [ ] **The page's eight wires are pinned** (A2), as the four ends are: `settings` from K and from the panel, `jumped` on arrival, `revealed`, the edits' wrap, `listen`, `frame`, `paused`. Each removed by hand must fail a test.
- [ ] Commit `fix(sound): nothing old is heard after a mute, and the branch review's engine points`.

### Task 24g: Branch review, what is heard
**Files:** `src/audio/model/{feet,director,listen,editSounds}.ts`, their tests, `test/unit/zeroAlloc.test.ts`; D §5.2-5.4, §6. A failing test first for each, through the real modules.
- [ ] **Afloat with the jump key held there is no splash at each bob** (R1; now one each 0.85 s): the leaving splash comes only once the body has really left: over 0.5 block from where it came out, up or down, in the air (the ground and a ladder play their own step: 24k). Back in the same fluid first: neither splash. A waterfall and a fall from above keep theirs. Swimming strokes stay, but for a bob in place: up and down within one block is no stroke.
- [ ] **High ground is the natural ground** (R2): the director reads `naturalY`, so a tower or a bridge over a plain brings no storm wind. Plan lines on `groundY` corrected.
- [ ] **A world that opens under open water** (R3) gets neither the roof's drop nor a cave's echo.
- [ ] **A hole in a frozen sea is not a sea** (R4): an open-water point about to be the nearest, with ice at one of its 4 neighbours at the sea's level, counts as ice.
- [ ] **A batch that is only one fluid's splashes is one splash** (R5) where it has at most 8 edits (a bucket's take undone or redone); larger ones keep the 3 or 4.
- [ ] **After a jump the old place goes on for 3 s at most** (P4) while the new one is not known; then silence until it is.
- [ ] **The first answer does not wait for 33 frames:** while there is no whole grid yet, two rows a call. First ambience ≤ 1 s at 30 frames a second too. AU3 as it stands; the listener's time a call in Node before and after.
- [ ] Commit `fix(sound): no splash at each bob, and the branch review's rules`.

### Task 24h: Branch review, words, cards and the cap's place
**Files:** `src/core/params/graphicsPresets.ts`, `src/sound/voices.ts`, `src/ui/sounds/{compare,soundsPage}.ts`, `CLAUDE.md`, `docs/backlog.md`, the design, the master, this plan's Tasks 24a and 25, and the tests that pin them.
- [ ] **`audioVoices: 24`** in the presets' shape and in Medium, read by `voices.ts` (A3). Spatialisation and reverb rows stay with SP11, as nothing reads them: the master's three places say so.
- [ ] **Words made true:** AU2 reads the busiest hour (15) and the unit tests hold the cap of 24 (A6); the bench's sound figure leaves the edits out, with the Node reading of a full paste (P3); LS's `load.revealMs` says nothing of the sound (A1); `CLAUDE.md` names `--links sp8c1` (A7).
- [ ] **Task 25 gains:** the time to the world at RD 12 with 4 workers, by turns plain and with `&enterBench=1`, three each, the difference added to the 4-worker cell (A1); LA and LS must run, as `src/` changed since 24a; `CLAUDE.md`'s status line among the documents.
- [ ] **`/?sounds`:** a file with an unknown name reads `<file>: choose the card to compare it with` (A8); each card is a labelled section and its buttons carry the card's name for a screen reader (A9).
- [ ] **Backlog:** K and L do nothing while a panel has the focus (A4); a world opened under an ice sheet may sound like a cave; the "shut in" rule under a dense wood goes to SP8b2; a slow computer, a 44.1 kHz output, a phone and Safari are not tried.
- [ ] Commit `docs(sound): the branch review's words, and the cap in the presets`.

### Task 24i: Two bounds as the user ruled them
The user's word on 2027-01-02: the movers' bound is a step of gain, and the sound tests' 20 s on the laptop stand.
**Files:** `test/unit/soundRules.test.ts`, this plan (Tasks 9 and 15c), the design (§9's line on the unit tests' seconds), `docs/backlog.md` if it names either. No file under `src/`.
- [ ] **The movers' bound.** Why: 0.1 dB in 10 ms is a ratio, so it is broken where a sound is near silence and nothing can be heard. In its place: no step of gain of 0.0183 or more in 10 ms, for the five curves, with the seeds of both of today's tests (the default and 2), over at least the reach that the `test.fails` read (10 h). The five `test.fails` go; the measured steps stay in a comment, in gain and in dB. No curve changes. A jump planted in a mover must fail the test, for each of the two seeds. If the 10 h miss 0.0183 on some curve, stop and report its number: the bound is not moved.
- [ ] **The seconds.** The design's "under 10 s together" becomes 20 s on the laptop, with the user's ruling and date, and a new reading of the sound unit files together, alone on the machine. Over 20 s: report it, do not raise it.
- [ ] Commit `test(sound): the movers' step as a gain, and the tests' seconds, as the user ruled`.

### Task 24j: The first worker may take longer to arrive
Not the sound's: since SP0 a slow connection makes the page refuse to start (`docs/backlog.md`, "Browsers"). The user's word on 2027-01-02: more time for that download.
**Files:** `src/engine/capabilities.ts`, `src/engine/capabilityRules.ts`, `test/unit/capabilityRules.test.ts`, a unit test for the probe with a false `Worker` (new file only if none fits; then its home in `unitShards.mjs`), `docs/backlog.md`.
- [ ] **30 s in place of 5** (`WORKER_TIMEOUT_MS`), as the wait holds the script's download too. One constant feeds the message, which says the seconds, that the connection may be slow, and to reload. A script that fails to load, or a page or worker without its headers, is still told at once, with today's words.
- [ ] **Tests:** an answer after 12 s starts the page; none in 30 s gives `worker-timeout`, the worker stopped and no timer left; an error is told at once. Find who else counts on 5 s (`grep` in `src`, `test` and `CLAUDE.md`), the smoke's and the bench's own waits among them: none may give up before the page does without saying why.
- [ ] **What is seen meanwhile:** the world page shows its loading panel during the probe. Check it in the code for the world and for the spike page, and report; add nothing.
- [ ] The backlog's entry goes, but for what stays open (a button to try again). Commit `fix(engine): the first worker has 30 s to arrive`.

### Task 24k: Landing after a swim plays the block
The user, walking the world on 2027-01-02: "cuando salgo de nadar del agua y aterrizo en un bloque sólido, suena un chapuzón en vez del bloque en sí". Since Task 24g the leaving splash waits until the body is away, and the ground counted as away: it came late and in place of the block.
**Files:** `src/audio/model/feet.ts`, `test/unit/soundFeet.test.ts`; D §5.2; Task 24g's line where it speaks of the ground.
- [ ] **Out of a fluid onto the ground:** the first frame on the ground with the feet dry plays the block under the feet, once, and no splash: also where the drop is of a block or less, and where the body had already splashed in the air on its way (over 0.5 block away). A landing from over a block keeps its loudness by height. The next step comes 1.6 blocks on. Onto a ladder: the ladder's soft step, no splash.
- [ ] **What stays:** the splash on the way in, and its loudness; the small one of a body that leaves in the air, over 0.5 block up or down (a waterfall, a jump well clear); no splash at each bob afloat, with Space held; strokes. Wading: walking out of shallow water plays the step where it used to play the splash; the feet still in water are in water. The same for lava.
- [ ] **Tests** first, seen failing, by hand and fed by the real walk (the file has both): swimming to a bank and climbing it with Space and W; a shore that rises a block at a time; a jump out onto a bank one block up; in and out again in under 0.4 s; lava. Each: what sounds, how many, in which order. `zeroAlloc` stays as it is.
- [ ] Commit `fix(sound): landing after a swim plays the block`.

### Task 24l: How often the ambience sounds, the rule
The user on 2027-01-02: between always and never "faltan algunas opciones intermedias". Chosen: the four steps of the master's music setting (D10), the place entered is heard, "Frequent" to start with, and the stretches shorter than first proposed; later that day, after a walk with them, both halved (the figures below).
**Files:** *Create:* `src/audio/model/turns.ts`. *Test:* `test/unit/soundTurns.test.ts` (in `heavy-b`, and the list and count of `shards.test.ts`); `browserMap.ts` if arch asks for a row. D gains §5.6.
**Interfaces:** Produces
```ts
/** How often the ambience sounds. */
export type AmbienceTurns = 'always' | 'frequent' | 'standard' | 'never';
/** Seconds of sound and of silence, drawn anew each time, evenly. */
export const TURNS: Readonly<Record<'frequent' | 'standard', { readonly on: readonly [number, number]; readonly off: readonly [number, number] }>> = {
  frequent: { on: [60, 90], off: [15, 30] },
  standard: { on: [30, 60], off: [60, 90] },
};
export interface Turns {
  /** Once a frame, after the director: multiplies the scene's weights by the turn's gain, in place. */
  step(scene: Scene, dt: number, jumped: boolean): void;
  set(often: AmbienceTurns): void;
}
export function createTurns(rand: Rand, often: AmbienceTurns): Turns;   // Rand as `createRand` gives it
```
- [ ] **The rule.** A world opens sounding. A stretch of sound, a fade out of 8 s, a silence, a fade in of 5 s, and again; the fades are outside the two stretches, and have no step of gain over 0.0183 in 10 ms.
- [ ] **The place entered is heard.** The place is the strongest of the scene's weights before the gain, the river left out, `forest` and `forest-night` being one. Another one for 2 s on end, in a silence or a fade out, starts a new stretch of sound, with its fade in from where the gain is. In a stretch of sound it changes nothing: the director crosses them. A jump counts as entering. Nothing heard at all (every weight 0) is no place, and the last one stands.
- [ ] **The setting changed:** to `always`, it fades in and stays; to `never`, it fades out and stays; from `never` to another, a new stretch of sound begins; between `frequent` and `standard`, what is left of the present stretch is cut to the new one's longest.
- [ ] **What it leaves alone:** the two echo sends, `warmNight`, and `wanted`, so that what is silent stays made; but with `never`, once silent, `wanted` is 0 for all.
- [ ] **Tests:** ten simulated hours at 60 and at 30 frames a second for each setting: every stretch in its range, no two neighbours alike by rule of the draw, the same seed the same turns; the place entered, at 1.9 s and at 2.1 s; to and fro over a border; each change of setting in each of the four states; the sends and `wanted`; NaN and dt 0 do no harm; no allocation in `step` (as `zeroAlloc` reads the others).
- [ ] Commit `feat(sound): how often the ambience sounds`.

### Task 24m: How often the ambience sounds, in the game
**Files:** `src/ui/settings.ts`, `src/ui/settingsPanel.ts`, `src/ui/styles.css` if needed, `src/ui/world/worldSound.ts`, `src/ui/world/worldPage.ts` (the bench), their tests, `test/unit/help.test.ts` if it lists the tab, `test/tools/uiSmoke.ts` where it reads the Audio tab; D §5.6, §7.2, §14; `README.md`'s line on the sound; `docs/backlog.md`.
**Interfaces:** Task 24l's.
- [ ] **The setting** `ambienceTurns`, `'frequent'` to start with and for settings stored before it or with an unknown value. In the Audio tab, under the volumes, as the panel does its other choices of a few: "Ambience plays": Always, Frequent, Standard, Never, with a hint that says what the chosen one does ("60 to 90 s, then 15 to 30 s of silence"), its numbers taken from `TURNS`. A change is heard at once and saved.
- [ ] **In the world:** `turns.step` after `director.step`, before the scene is given on. Beds and loose sounds fall silent together; blocks, steps, water and echoes go on. In a silence no bed plays on at gain 0 and none is made again when it ends. `worldSound`'s own 8 B a frame stand.
- [ ] **The bench** with `&sound=1` and every metric or smoke that waits for a bed run with `always`, or they would measure a silence: find them all (`SETTINGS_DEFAULTS`, AU1, AU2, `benchSound`, the smoke's sound checks). `/?sounds` has no turns.
- [ ] **Documents:** D §5.6 and §14 (the user's words and choice); the master's D10 keeps the music's setting for SP8c3, which takes the same four words: one line there says so, with its pins.
- [ ] Commit `feat(sound): the ambience's turns in the Audio tab`.

### Task S: `apply.test.ts` in two, only if `check` passes 4:55
**Files:** *Create:* `test/harness/applyWorld.ts`, `test/integration/applyFluids.test.ts`. *Modify:* `test/integration/apply.test.ts`, `test/harness/impactMap.ts` (`BUNDLE_EDGES`: the new harness file takes the entry), `test/harness/fileCost.ts`. *Test:* `test/unit/fileCost.test.ts` (its order of the longest).
D §9. It is the longest file of `check` (167 to 224 s), on one worker.
- [ ] **Move** the world, its helpers, `beforeAll` and `afterAll` (37–459) to `applyWorld.ts`, unchanged. The first case (the first fill) and the last (every pool slot free) become functions: both files run them first and last.
- [ ] **Share the other nine,** in their order: `apply.test.ts` keeps the terrain Apply to D7, which undoes the case before it; `applyFluids.test.ts` takes the aquifer, the spring and the ores, which use the spring's window. No case, assertion or bound is dropped: 11 cases become 13.
- [ ] **Homes:** both stay in the project `integration`, so in `check`, which finds its files by itself. Both times, each file alone under `H`, go into `FILE_COST`: the longest starts first.

### Task 25: Exit
**Files:** *Create:* the bench's records in `docs/superpowers/specs/assets/sp8c1/`. *Modify:* the design (its exit evidence), the master (readings), `README.md`, `CLAUDE.md`, `docs/backlog.md`.
- [ ] **Battery,** push, a green CI run.
- [ ] **Two cold full passes,** one after the other, nothing else pushed: delete the branch's region caches (`gh cache list --ref refs/heads/sp8c1/sound --key regions- --limit 100`, `gh cache delete <id>` each), then `gh workflow run ci.yml --ref sp8c1/sound -f full=true`. Each ≤ 360 s, 20 jobs, all under 5:00.
- [ ] **The laptop,** after the clock check, one part at a time: L2, L7, FP7. L8 is left out: no save and no version changes. LA and LS must run, with the user's yes to the window: `src/` changed since 24a (Tasks 24c to 24h).
- [ ] **What no bench reads:**
  - samples in memory: the three largest places that fit, blocks and echoes, by a throwaway Node script: ≤ 17 MB;
  - first ambience ≤ 1 s: in a world in headless Chrome, from the reveal to `beds` over 0, `__wiTest.sound()` read each 50 ms, three loads;
  - the time to the world with the sound (D §9, 7,000 ms with 4 workers): headless, the same place at RD 12 with `&workers=4`, by turns plain and with `&enterBench=1`, which makes no sound, three loads each, each timed until `__wiWorld.revealed`. The difference of the medians is added to the reading of the gate's 4-worker cell, as headless times are not the gate's;
  - all blocks ≤ 3 s: that time and the blocks' ms of `#sounds-times`, added;
  - the audio thread: `threads` and `diff` of `$S/trials/audiolab.lzxo/lib.mjs`, headless and muted, on `/?sounds` with the jungle, all echoes up and steps going: ≤ 160 ms a second over 20 s.
- [ ] **Firefox:** the user opens `/?sounds`. A key that differs is mended before the exit.
- [ ] **Documents.** The design gains "As built": each bound of D §9 with its reading, each [g] and [e] now known, what was dropped, what midway changed. The master: AU1 to AU4's readings, SP8c1's status. `README.md`: the tab, K, `/?sounds`, the counts. `CLAUDE.md`: its status line, with SP8c1. The backlog: what stays open of D §15. Commit `docs: SP8c1 as built`; battery; green CI.
- [ ] **The user's check,** a message in Spanish by the controller: 24b's links, D §11 items 2 and 3, **a house to build by hand** (no link holds one), how to move the clock to dusk and night, D §14's 13 calls, what was not established, and that the line "The sound stopped working" also shows when only the maker of sounds died and the ones already made go on.
- [ ] **STOP.** No merge, no tag, no branch deleted, without the user's word.
