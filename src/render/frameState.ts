/**
 * What the frame loop hands the materials once per frame (SP4a spec §6.4-§6.7): `setFrameUniforms(frame)` turns it into
 * the shared uniforms and the lightmap; the page reuses one object across frames (SP4b spec §3.10). It lives outside
 * `render/materials/` because the page (`ui`) builds it and may not import from there, not even types; the page never
 * constructs a material (`render/renderer.ts` does).
 */
export interface FrameState {
  /** Time of day t ∈ [0, 1), 0 at sunrise (`daynight/dayNight.ts`). */
  readonly t: number;
  /** The lightmap's brightness β ∈ [0, 1] (spec §6.7). */
  readonly brightness: number;
  /** The sky light 0-15 of the camera's voxel: 0 inside terrain, so the fog goes dark there (spec §6.6). */
  readonly eyeSky: number;
  /** The fog's render distance, fractional while a raise eases (spec §5): the fog ends at (rd − 1)·16 (spec §6.3). */
  readonly rd: number;
  /** Blocks from the fog's start to its end (`GraphicsPreset.fogBand`). */
  readonly fogBand: number;
  /**
   * Night vision nv ∈ [0, 1] (SP6a spec §6.2, D15): the setting eased over 0.3 s by the frame step, handed to the
   * lightmap with the day, dusk and brightness; required, so every frame writes it.
   */
  readonly nightVision: number;
  /**
   * The frame's clock in seconds (SP7a spec §7): the rendered deltas summed by the frame step, wrapped every 3,600 s to
   * keep the shader's precision; Fancy water's ripples scroll with it (`timeSeconds`). Not the time of day (`t`);
   * required, so every frame writes it.
   */
  readonly seconds: number;
  /**
   * The fluid at the eye (SP7a spec §8, D29): 0 none, 1 water, 2 lava, by the eye voxel's fluid and its surface height
   * (the frame step's `eyeFluidAt`); the underwater and lava fog follow it. Required, so every frame writes it.
   */
  readonly eyeFluid: number;
  /**
   * The drawn frame's clamped step in seconds (SP7b spec §4.5, D22; the plan's Spec correction 6): min(dt / 1000,
   * `MAX_STEP_S` 0.25) of the frame clock's rendered delta, written on every rendered tick, paused or not, and 0 on a
   * tick the limiter skips; the reveal clock adds it, so a tab back after 30 s advances it by 0.25 s and an FPS cap by
   * the time between drawn frames. Required, so every frame writes it.
   */
  readonly stepS: number;
}
