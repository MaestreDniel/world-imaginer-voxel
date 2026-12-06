/**
 * The permanence classifier's `generated` input over a caves region (SP7c spec §2.3, §12.1; Task 23): a harness module
 * of its own, so a unit test reads it without the region worker's entry (`caveRegionWorker.ts`).
 */
import type { ColumnView } from '../../src/world/store/api';
import { referenceSettleKey } from './refs';
import type { RegionView } from './regionView';

/**
 * Column (cx, cz) of the view's region as its generated value: the proto view (`view.store.proto`) with `fluid` and
 * `sectionFluid` read from `bytes` (`settledBytes(view, …).fl`, the global settle reference's bytes keyed
 * `referenceSettleKey`, standing for D's settled fluid), `revealTable()` null (so rule 2 always derives, never the
 * fast path), every other member delegating to the proto view. `sectionFluid` answers a fresh 4096-byte copy. Throws
 * when the column lies outside the view's region or has no proto set.
 */
export function settledView(view: Pick<RegionView, 'cx0' | 'cz0' | 'w' | 'h' | 'store'>, cx: number, cz: number, bytes: Uint8Array): ColumnView {
  if (cx < view.cx0 || cx >= view.cx0 + view.w || cz < view.cz0 || cz >= view.cz0 + view.h) {
    throw new RangeError(`settledView: column (${cx}, ${cz}) lies outside the view's region`);
  }
  const p = view.store.proto(cx, cz);
  if (p === null) throw new Error(`settledView: column (${cx}, ${cz}) has no proto set`);
  const x0 = 16 * cx;
  const z0 = 16 * cz;
  const fluid = (lx: number, y: number, lz: number): number => bytes[referenceSettleKey(view, x0 + lx, y, z0 + lz)]!;
  return {
    cx, cz,
    block: (lx, y, lz) => p.block(lx, y, lz),
    fluid,
    light: (lx, y, lz) => p.light(lx, y, lz),
    sectionBlocks: (sy) => p.sectionBlocks(sy),
    sectionFluid: (sy) => {
      const out = new Uint8Array(4096);
      const y0 = 16 * sy - 64;
      for (let ly = 0; ly < 16; ly++) {
        for (let lz = 0; lz < 16; lz++) {
          const at = referenceSettleKey(view, x0, y0 + ly, z0 + lz);
          out.set(bytes.subarray(at, at + 16), ly * 256 + lz * 16);
        }
      }
      return out;
    },
    sectionLight: (sy) => p.sectionLight(sy),
    sectionCave: (sy) => p.sectionCave(sy),
    cave: (lx, y, lz) => p.cave(lx, y, lz),
    aux: () => p.aux(),
    auxB: () => p.auxB(),
    revealTable: () => null,
  };
}
