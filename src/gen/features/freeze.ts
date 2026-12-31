/**
 * Where cold open water freezes (SP8b1 spec §4.4): the rule of D's `freeze` step (`decorateStage.ts`), for one position.
 * Above the snow line water never freezes and well below it always does. In the band between, a wobble of the patch noise
 * and a hash is added to the temperature and never taken from it, so the ice breaks up inside the cold side and never
 * stands beside green ground.
 * Follows the gen determinism rules.
 */

/** How far below the snow line the ice's edge reaches, and the wobble's size there, in T_eff. */
const ICE_EDGE = 0.024;
const ICE_WOBBLE = 0.012;

/** Whether water at temperature `tEff` freezes; `patch` is the patch noise there and `hash` lies in [0, 1). */
export function freezes(tEff: number, snowline: number, patch: number, hash: number): boolean {
  if (tEff >= snowline) return false;
  if (tEff < snowline - ICE_EDGE) return true;
  return tEff + ICE_WOBBLE * Math.max(0, 0.6 * patch + 0.8 + 0.3 * (hash - 0.5)) < snowline;
}
