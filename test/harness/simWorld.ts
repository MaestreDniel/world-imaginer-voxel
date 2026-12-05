/**
 * SP7c's array test world (the SP7c plan, Tasks 10-12): a `SimAccess` over a box of arrays, its proto a `ProtoWorld`
 * (`protoWorld.ts`), its generated values the proto's blocks with `settleWindow`'s bytes (one phase), and its current
 * values written by the test. Outside the box's columns (x0 ≤ x < x0 + w, z0 ≤ z < z0 + d), outside the world's height
 * or in an unpublished column every read is −1 (`entry` `NO_ENTRY`); inside, above the band y0 ≤ y < y0 + h is air and
 * below it stone (`ProtoWorld`'s convention).
 */
import { HEIGHT, MIN_Y } from '../../src/core/constants';
import { colKey } from '../../src/core/coords';
import { createSettleScratch, settleWindow } from '../../src/gen/fluids/settle';
import { NO_ENTRY } from '../../src/sim/diffStore';
import type { SimAccess, StartView } from '../../src/sim/simReader';
import { AIR } from '../../src/world/blocks/index';
import { ProtoWorld } from './protoWorld';

/** The box: x0 ≤ x < x0 + w, y0 ≤ y < y0 + h, z0 ≤ z < z0 + d, square in plan (w === d, as `settleWindow` needs). */
export interface SimWorldBox {
  readonly x0: number;
  readonly y0: number;
  readonly z0: number;
  readonly w: number;
  readonly h: number;
  readonly d: number;
}

export interface SimWorld extends SimAccess {
  readonly box: SimWorldBox;
  /** The proto (blocks, proto fluid, cave bytes). */
  readonly proto: ProtoWorld;
  /** Writes the current value (`state << 8 | fluid`) of a band voxel. */
  write(x: number, y: number, z: number, value: number): void;
  /** Sets the proto's block (generated and current follow until `generate`). */
  setBlock(x: number, y: number, z: number, state: number): SimWorld;
  /** Sets the proto to AIR holding fluid `byte` (generated and current follow until `generate`). */
  setFluid(x: number, y: number, z: number, byte: number): SimWorld;
  /** Sets the proto's cave byte (before `generate`). */
  setCave(x: number, y: number, z: number, byte: number): SimWorld;
  /**
   * Generated ← the proto's blocks with `settleWindow`'s bytes over the box from `seeds` (settle-packed keys,
   * `ProtoWorld.key`; default every proto fluid voxel), one phase; current ← generated.
   */
  generate(seeds?: Int32Array): void;
  /** Current ← the proto (every settle-formed flow removed). */
  clearFlows(): void;
  /** The current values as they are now (a copy; the publication as it is now). */
  snapshot(): StartView;
  /** Column (cx, cz) reads −1 until `publish`. */
  unpublish(cx: number, cz: number): void;
  publish(cx: number, cz: number): void;
}

/** The array world behind `SimWorld`. */
class ArrayWorld implements SimWorld {
  readonly box: SimWorldBox;
  readonly proto: ProtoWorld;
  readonly gen: Int32Array;
  cur: Int32Array;
  readonly unpublished = new Set<number>();

  constructor(box: SimWorldBox, fill: (y: number) => number) {
    if (box.w !== box.d) throw new Error(`createSimWorld: the box must be square in plan, got ${box.w} × ${box.d}`);
    this.box = box;
    this.proto = new ProtoWorld(box.x0, box.z0, box.w, box.y0, box.h, fill);
    this.gen = new Int32Array(box.w * box.d * box.h);
    for (let i = 0; i < this.gen.length; i++) this.gen[i] = this.proto.blocks[i]! << 8;
    this.cur = this.gen.slice();
  }

  /** Whether (x, y, z) lies inside the box's columns and the world's height. */
  private inside(x: number, y: number, z: number): boolean {
    const b = this.box;
    return x >= b.x0 && x < b.x0 + b.w && z >= b.z0 && z < b.z0 + b.d && y >= MIN_Y && y < MIN_Y + HEIGHT;
  }

  /** Whether (x, y, z) reads: inside, its column Published. */
  private readable(x: number, y: number, z: number): boolean {
    return this.inside(x, y, z) && (this.unpublished.size === 0 || !this.unpublished.has(colKey(x >> 4, z >> 4)));
  }

  /** The band index of an inside voxel, −1 above or below the band. */
  private index(x: number, y: number, z: number): number {
    const b = this.box;
    return y < b.y0 || y >= b.y0 + b.h ? -1 : ((y - b.y0) * b.d + (z - b.z0)) * b.w + (x - b.x0);
  }

  /** `values` at an inside voxel; above or below the band, the proto's block (air or stone) without fluid. */
  private at(values: Int32Array, x: number, y: number, z: number): number {
    const i = this.index(x, y, z);
    return i >= 0 ? values[i]! : this.proto.block(x, y, z) << 8;
  }

  /** The band index of (x, y, z), throwing outside the band (a write). */
  private bandIndex(x: number, y: number, z: number): number {
    const i = this.inside(x, y, z) ? this.index(x, y, z) : -1;
    if (i < 0) throw new Error(`write outside the band at ${x},${y},${z}`);
    return i;
  }

  published(cx: number, cz: number): boolean {
    const b = this.box;
    if (cx < b.x0 >> 4 || cx > (b.x0 + b.w - 1) >> 4 || cz < b.z0 >> 4 || cz > (b.z0 + b.d - 1) >> 4) return false;
    return !this.unpublished.has(colKey(cx, cz));
  }
  value(x: number, y: number, z: number): number { return this.readable(x, y, z) ? this.at(this.cur, x, y, z) : -1; }
  protoFluid(x: number, y: number, z: number): number { return this.readable(x, y, z) ? this.proto.fluid(x, y, z) : -1; }
  generated(x: number, y: number, z: number): number { return this.readable(x, y, z) ? this.at(this.gen, x, y, z) : -1; }
  entry(x: number, y: number, z: number): number {
    const v = this.value(x, y, z);
    return v < 0 || v === this.generated(x, y, z) ? NO_ENTRY : v;
  }

  write(x: number, y: number, z: number, value: number): void { this.cur[this.bandIndex(x, y, z)] = value; }

  setBlock(x: number, y: number, z: number, state: number): SimWorld {
    this.proto.setBlock(x, y, z, state);
    return this.follow(x, y, z);
  }
  setFluid(x: number, y: number, z: number, byte: number): SimWorld {
    this.proto.setFluid(x, y, z, byte);
    return this.follow(x, y, z);
  }
  setCave(x: number, y: number, z: number, byte: number): SimWorld {
    this.proto.setCave(x, y, z, byte);
    return this;
  }
  /** Generated and current at (x, y, z) ← the proto's value there. */
  private follow(x: number, y: number, z: number): SimWorld {
    const i = this.bandIndex(x, y, z);
    this.gen[i] = this.cur[i] = (this.proto.blocks[i]! << 8) | this.proto.fluids[i]!;
    return this;
  }

  generate(seeds: Int32Array = this.proto.seeds()): void {
    const p = this.proto;
    const gen = this.gen;
    const b = this.box;
    for (let i = 0; i < gen.length; i++) gen[i] = (p.blocks[i]! << 8) | p.fluids[i]!;
    const sink = {
      set(x: number, y: number, z: number, byte: number): void {
        const i = ((y - b.y0) * b.d + (z - b.z0)) * b.w + (x - b.x0);
        gen[i] = (p.blocks[i]! << 8) | byte;
      },
    };
    settleWindow(p, seeds, seeds.length, Int32Array.from([p.x0, p.z0, p.x1, p.z1]), sink, createSettleScratch(), () => false);
    this.cur = gen.slice();
  }

  clearFlows(): void {
    const p = this.proto;
    for (let i = 0; i < this.cur.length; i++) this.cur[i] = (p.blocks[i]! << 8) | p.fluids[i]!;
  }

  snapshot(): StartView {
    const values = this.cur.slice();
    const unpublished = new Set(this.unpublished);
    return {
      valueAt: (x: number, y: number, z: number): number =>
        this.inside(x, y, z) && !unpublished.has(colKey(x >> 4, z >> 4)) ? this.at(values, x, y, z) : -1,
    };
  }

  unpublish(cx: number, cz: number): void { this.unpublished.add(colKey(cx, cz)); }
  publish(cx: number, cz: number): void { this.unpublished.delete(colKey(cx, cz)); }
}

/** A `SimWorld` over `box`, its proto block per layer `fill(y)` (default AIR), no fluid, generated = current = proto. */
export function createSimWorld(box: SimWorldBox, fill: (y: number) => number = () => AIR): SimWorld {
  return new ArrayWorld(box, fill);
}
