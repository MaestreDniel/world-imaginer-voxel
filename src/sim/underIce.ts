/**
 * What the simulation reads under generated ice (SP8b1 spec §4.6). D freezes cold open water, so the generated block
 * there is ice, and the saves compare with that (`entryFor`): broken ice is a normal edit, and ice put back removes it.
 * The rules must run as if the ice had never been there, so for them the generated value is T's fluid in air.
 */
import { withFluid } from '../world/blocks/fluidRules';
import { AIR, ICE } from '../world/blocks/index';

// Imported values are read through top-level aliases (hot module: vitest turns an import binding into a getter).
const AIR_ = AIR;
const ICE_ = ICE;
const WITH_FLUID = withFluid;

/**
 * Generated value `generated` (`state << 8 | fluid`) as the simulation reads it: `protoFluid` in air where the generated
 * block is ice and `protoFluid`, the proto's byte there, holds fluid; else `generated`. Either is −1 without a proto.
 */
export function underIce(generated: number, protoFluid: number): number {
  return generated >> 8 === ICE_ && protoFluid > 0 ? WITH_FLUID(AIR_ << 8, protoFluid) : generated;
}
