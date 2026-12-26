/**
 * SP7e's lava fixtures over `simWorld.ts` (spec §6.4, §9): `lavaPool`, a pool of endless lava in rock with a box inside it
 * to cut, and `cutBoxOf`, the page's Cut of that box by the sim's rules between two ticks (`returnReadOf` its read).
 */
import { editedValue, returnRules } from '../../src/sim/edits';
import { fluidReturns, springOwnVoxel, type GeneratedRead, type ReturnRead } from '../../src/sim/fluidReturn';
import type { FluidSim } from '../../src/sim/fluidSim';
import { cutBatch } from '../../src/ui/world/pasteBatch';
import { LAVA_SOURCE } from '../../src/world/blocks/fluid';
import { GLASS, STONE } from '../../src/world/blocks/index';
import { voxelKey, type ScenarioBox } from './simScenarios';
import { createSimWorld, type SimWorld } from './simWorld';

/** The voxels of `box`, y ascending, then z, then x (a `copy` reply's order). */
export function* voxels([x0, y0, z0, x1, y1, z1]: ScenarioBox): Generator<readonly [x: number, y: number, z: number]> {
  for (let y = y0; y < y1; y++) for (let z = z0; z < z1; z++) for (let x = x0; x < x1; x++) yield [x, y, z];
}

/**
 * A pool of 24 × 12 × 24 generated lava sources (x, z −12 … 11, y −12 … −1) in a world of stone, endless (the world's
 * default class), and a `box` of 16 × 8 × 16 inside it (x, z −8 … 7, y −10 … −3). `walled` puts glass in every voxel
 * that touches the box from outside, over the generated lava there.
 */
export function lavaPool(walled: boolean): { world: SimWorld; box: ScenarioBox } {
  const world = createSimWorld({ x0: -16, y0: -16, z0: -16, w: 32, h: 20, d: 32 }, () => STONE);
  for (const [x, y, z] of voxels([-12, -12, -12, 12, 0, 12])) world.setFluid(x, y, z, LAVA_SOURCE);
  world.generate();
  const box: ScenarioBox = [-8, -10, -8, 8, -2, 8];
  if (walled) {
    const [x0, y0, z0, x1, y1, z1] = box;
    for (const [x, y, z] of voxels([x0 - 1, y0 - 1, z0 - 1, x1 + 1, y1 + 1, z1 + 1])) {
      const out = [x < x0 || x >= x1, y < y0 || y >= y1, z < z0 || z >= z1].filter(Boolean).length;
      if (out === 1) world.write(x, y, z, GLASS << 8);
    }
  }
  return { world, box };
}

/**
 * What `fluidReturns` reads over `world` for a batch that leaves cell k of `cells` at `left(k)`, as `applyEdits` hands
 * it; the classes are `standingClass`'s.
 */
export function returnReadOf(
  world: SimWorld, cells: readonly (readonly [x: number, y: number, z: number])[], left: (k: number) => number, standingClass: ReturnRead['standingClass'],
): ReturnRead {
  const inBatch = new Map(cells.map((p, k) => [voxelKey(...p), left(k)]));
  const g: GeneratedRead = { value: (x, y, z) => world.generated(x, y, z), cave: (x, y, z) => world.proto.cave(x, y, z) };
  return {
    value: (x, y, z) => inBatch.get(voxelKey(x, y, z)) ?? world.value(x, y, z),
    generated: g.value,
    ownSpring: (x, y, z) => springOwnVoxel(g, x, y, z),
    standingClass,
  };
}

/**
 * The page's Cut of `box` over what `world` holds now, between two ticks, as `applyEdits` runs it: `cutBatch`, each
 * edit's value (`editedValue`), the fluid that comes back over the whole batch (`returnRules`, `fluidReturns`, the
 * classes `world.classOf`'s), then what the changed voxels wake (`FluidSim.editedBatch`). Answers how many cells changed;
 * a refusal throws.
 */
export function cutBoxOf(world: SimWorld, sim: FluidSim, box: ScenarioBox): number {
  const [x0, y0, z0, x1, y1, z1] = box;
  const cells = [...voxels(box)];
  const edits = cutBatch(
    { x0, y0, z0, w: x1 - x0, h: y1 - y0, d: z1 - z0 },
    Uint32Array.from(cells, (p) => world.value(...p)), Uint32Array.from(cells, (p) => world.generated(...p)),
  );
  if (!Array.isArray(edits)) throw new Error(`cutBoxOf: refused, '${edits.why}'`);
  const axis = (ks: readonly number[], a: 'x' | 'y' | 'z'): Int32Array => Int32Array.from(ks, (k) => edits[k]![a]);
  const before = edits.map((e) => world.value(e.x, e.y, e.z));
  const written = edits.map((e, k) => editedValue(e, before[k]!, world.generated(e.x, e.y, e.z)));
  if (written.includes(-1)) throw new Error('cutBoxOf: refused, \'changed\'');
  const rules = edits.map((e, k) => returnRules(e, written[k]!, world.generated(e.x, e.y, e.z)));
  const ks = edits.flatMap((_, k) => (rules[k] === 0 ? [] : [k]));
  const back = fluidReturns(
    { n: ks.length, x: axis(ks, 'x'), y: axis(ks, 'y'), z: axis(ks, 'z'), rules: Uint8Array.from(ks, (k) => rules[k]!) },
    returnReadOf(world, edits.map((e) => [e.x, e.y, e.z] as const), (k) => written[k]!, (x, y, z) => world.classOf(x, y, z)),
  );
  if (back === 'regenerating') throw new Error('cutBoxOf: refused, \'regenerating\'');
  ks.forEach((k, i) => { if (back[i] === 1) written[k] = world.generated(edits[k]!.x, edits[k]!.y, edits[k]!.z); });
  const changed = edits.flatMap((_, k) => (written[k] === before[k] ? [] : [k]));
  for (const k of changed) world.write(edits[k]!.x, edits[k]!.y, edits[k]!.z, written[k]!);
  if (changed.length > 0) {
    sim.editedBatch({
      n: changed.length, x: axis(changed, 'x'), y: axis(changed, 'y'), z: axis(changed, 'z'), before: Uint32Array.from(changed, (k) => before[k]!),
    });
  }
  return changed.length;
}
