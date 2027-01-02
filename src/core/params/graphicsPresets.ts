/**
 * The graphics presets (master §4.16) as pure data. SP4a creates the module with the Medium row's fields it reads
 * (SP4a spec §6.10, D17); SP8c1 adds `audioVoices`, SP11 the Low, High and Ultra rows and the other fields, the sound's
 * spatialisation and reverb among them.
 */

export interface GraphicsPreset {
  /** Render distance in columns. */
  readonly rd: number;
  /** The per-frame upload budget while flying (SP4b; the loading screen uses its own 12 ms). */
  readonly uploadBudgetMs: number;
  /** The most section uploads per frame while flying (SP4b). */
  readonly uploadSections: number;
  readonly ao: boolean;
  readonly smoothLight: boolean;
  /** The water tier (master §4.10): SP4a built Fast only; SP7a adds Fancy, Medium's (spec §7, D10). */
  readonly water: 'fast' | 'fancy';
  /** The pixel ratio is min(devicePixelRatio, pixelRatioCap). */
  readonly pixelRatioCap: number;
  /** Blocks from the fog's start to its end, which is (RD − 1)·16 (SP4b spec §6.3). */
  readonly fogBand: number;
  /**
   * The simulation distance in columns (SP7b spec §8, D10): how far generated falls start revealing (and SP7c's ticks
   * run). The default of the user's setting, which overrides it; clamped to RD at use. SP11 adds Low 4, High 8 and
   * Ultra 8, each clamped to RD.
   */
  readonly simDistance: number;
  /** The most effects and loose sounds at once (SP8c1 spec §7.1); the beds are outside the count. SP11 adds Low 16, High 32 and Ultra 48. */
  readonly audioVoices: number;
}

/** The Medium row (the iGPU 60 fps target), the fields read today. */
export const MEDIUM: GraphicsPreset = Object.freeze({
  rd: 12,
  uploadBudgetMs: 2,
  uploadSections: 32,
  ao: true,
  smoothLight: true,
  water: 'fancy',
  pixelRatioCap: 1,
  fogBand: 64,
  simDistance: 6,
  audioVoices: 24,
});
