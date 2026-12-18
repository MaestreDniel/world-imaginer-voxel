/**
 * The Chrome bench units' sentinel bands (SP7d spec §5.2), on their own (SP7d rulings R39): data only, read by
 * `test/tools/measureChrome.ts` (`unitBandVerdict`) and the tests. Kept out of `browserMap.ts`, which the Node bench
 * imports for its provenance, so a band edit never moves the `bench` key's fingerprint (`browserMap.ts`' `keyFiles`)
 * and never re-stales P1's cells (`sim-tick.json`, `test/baselines.json`); the arch test pins that the Node bench's
 * closure never holds this module.
 *
 * It imports only a type (`BenchUnit`, from `browserMap.ts`, relative with `.ts`), so plain Node loads it with the tool.
 */
import type { BenchUnit } from './browserMap.ts';

/**
 * The sentinel bands (SP7d spec §5.2; the controller's ruling of 2026-12-15, plan Task 26 Step 10): per bench unit, each
 * G1 part its legs feed (read at `measureChrome.ts`' `BENCH_PART_PATHS`) as `[lo, hi]`. Derived on 2026-12-18 from the
 * leg calibration `docs/superpowers/specs/assets/sp7d/bench-iris-chrome-legs-L0-L6+L7-L14+LW+LR+L15.json` (each unit
 * alone, Task 26 Step 9) and the whole-script cell `assets/sp7d/bench-iris-chrome.json` (bench2): the unit alone's reading
 * c ± s, where s is SP7c's spread for the part (the max − min over SP7c's committed Iris cells
 * `assets/sp7c/bench-iris-chrome.json` and `bench-iris-chrome-w4.json`, widened by SP7c's ledger where it names a Chrome
 * part: rulings R67's idle-main frames put `mediumStreamOver33` at 0-2 and `floodTickP95` at 2.68-3.14 over four runs)
 * normalised by the calibration ratio (the unit alone ÷ the whole script for the part, 1 when either is 0), and never
 * narrower than the same-code spread Task 26 measured (Task 26 review I-1): the max − min over the unit alone, bench2 and
 * bench1, the whole script on the same tree 13 min before bench2 (`test/metrics/.out/t26-bench1-iris-chrome.json`, not
 * committed; its figures in the spec's `### Laptop session`, e.g. `xrayMainP95` 1.86 against 1.76 alone and 1.79 in
 * bench2, `floodMainP95` 1.885 against 2.17 and 1.91). SP7c's two cells agree to within 0.04 on some continuous parts,
 * which alone would leave a band the same code misses. lo is rounded down and hi up to 0.001, lo at least 0. A snapped
 * frame part (4.165 ms at 240 Hz) or an over-33 count that every reading holds exactly keeps the narrowest band, one
 * rounding step wide at most (`[4.164, 4.165]`, since the reading is 4.16499…): any change there is the frame-rate drop
 * or long frame the sentinel exists to catch. Data for leg runs, never a gate (§5.2, §6.2): `unitBandVerdict` reads
 * them (each edge with a 1e-6 slack for binary rounding), and a unit out of band is re-run once, then escalated to the
 * whole script. A band may reach past the part's G1 bound: LW's `waterFancyGpuMs` [0.156, 1.347] passes G1's 1.2,
 * because LW alone reads 0.751 against the whole script's 0.239 (alone ÷ whole 3.14), so an in-band leg reading says
 * nothing about the gate, which only the whole script's cell decides.
 */
export const BENCH_UNIT_BANDS: Readonly<Record<BenchUnit, Readonly<Record<string, readonly [lo: number, hi: number]>>>> = {
  'L0-L6': {
    mediumStreamP95: [4.164, 4.165], mediumStreamOver33: [0, 2], mediumStreamDrawCalls: [15, 17],
    mediumStreamMainP95: [2.139, 3.431], mediumGpuMB: [138.528, 144.147],
  },
  'L7-L14': {
    mediumLiveP95: [4.164, 4.165], mediumLiveOver33: [0, 0], mediumLiveGpuMB: [116.453, 117.553],
    caveP95: [4.164, 4.165], caveOver33: [0, 0], caveMainP95: [1.266, 1.584], cullMainMeanMs: [0.018, 0.022],
    cullMainMaxMs: [0.55, 0.6], xrayP95: [4.164, 4.165], xrayOver33: [0, 0], xrayMainP95: [1.659, 1.861],
    xrayGpuMB: [130.682, 131.043], xrayDrawCalls: [8, 8], xrayToggleMaxMs: [4.164, 4.165],
    xrayBiomeP95: [4.164, 4.165], xrayBiomeOver33: [0, 0], xrayColorToggleMaxMs: [4.164, 4.165],
  },
  LW: {
    waterFancyGpuMs: [0.156, 1.347], waterFancyP95: [4.164, 4.165], waterTierToggleMaxMs: [4.164, 4.165],
    underwaterP95: [4.164, 4.165],
  },
  LR: {
    revealP95: [4.164, 4.165], revealOver33: [0, 0], revealMainP95: [2.308, 3.792], revealGpuMB: [116.22, 127.632],
  },
  L15: {
    floodP95: [4.164, 4.165], floodOver33: [0, 0], floodMainP95: [1.885, 2.455], floodTickP95: [0.889, 1.821],
    floodEditVisibleP95: [1.135, 18.715],
  },
};
