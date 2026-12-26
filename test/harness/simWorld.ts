/**
 * SP7c's array test world (the SP7c plan, Tasks 10-12): a `SimAccess` over a box of arrays, its proto a `ProtoWorld`
 * (`protoWorld.ts`), its generated values the proto's blocks with `settleWindow`'s bytes (one phase), and its current
 * values written by the test. Outside the box's columns (x0 ≤ x < x0 + w, z0 ≤ z < z0 + d), outside the world's height
 * or in an unpublished column every read is −1 (`entry` `NO_ENTRY`); inside, above the band y0 ≤ y < y0 + h is air and
 * below it stone (`ProtoWorld`'s convention). `columnViews` gives the classifier its inputs (Task 12: `ColumnView`s of
 * the proto and the generated value, with SP7b's reveal tables on request), `uniformSample` its column samples. Task 13
 * makes it the stepper's `StepWorld`: the class function `classOf`, the entry rule modulo bit 7, `classify`,
 * `finiteEighths`, and the round driver `runRounds` with its tick log; Task 17 adds `openWater` from `classify`'s
 * permanence (the stepper's `openWater` option); Task 22b the lake-rim fixture `lakeRimWorld` the stepper's and the
 * engine's tests share; Task 29 `edit`, an edit by the sim's rules (`editedValue`). SP7d (spec §9.3, D23): `edit`'s
 * empty-bucket take gathers by `gatherPlan` over `gatherReadOf`, as the sim's `applyEdits` does.
 */
import { HEIGHT, MIN_Y, REVEAL_HEADER_WORDS } from '../../src/core/constants';
import { colKey, SECTION_VOXELS, sectionBaseY } from '../../src/core/coords';
import { newColumnSample, type ColumnSample } from '../../src/gen/column/columnStage';
import { arrivalTable, createRevealOut, createRevealScratch, findSprings, packRevealWords } from '../../src/gen/fluids/reveal';
import { createSettleScratch, settleWindow } from '../../src/gen/fluids/settle';
import { NO_ENTRY } from '../../src/sim/diffStore';
import { editedValue, gatherPlan, returnRules, type Edit, type GatherRead } from '../../src/sim/edits';
import { fluidReturns, springOwnVoxel, type GeneratedRead, type ReturnRead } from '../../src/sim/fluidReturn';
import { isLavaTick, voxelClass, type ClassOf, type Stepper, type StepWorld } from '../../src/sim/fluidSim';
import type { Turn } from '../../src/sim/lavaStep';
import { CLASS_FINITE, CLASS_MISSING, CLASS_PERMANENT, createPermanence, type Permanence } from '../../src/sim/permanence';
import type { StartView } from '../../src/sim/simReader';
import { FLUID_FINITE, FLUID_WATER, fluidType, volumeOf, WATER_SOURCE } from '../../src/world/blocks/fluid';
import { AIR, FLUID_MODE, STONE } from '../../src/world/blocks/index';
import type { ColumnView } from '../../src/world/store/api';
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

export interface SimWorld extends StepWorld {
  readonly box: SimWorldBox;
  /**
   * The proto (blocks, proto fluid, cave bytes). Written through this world's writers, or straight into its arrays
   * before a `generate` (the column views' kept sections see no other write).
   */
  readonly proto: ProtoWorld;
  /**
   * The untouched voxels' class (`voxelClass`' `classOf`), settable; default every voxel `CLASS_PERMANENT`. The entry
   * rule and `finiteEighths` read it.
   */
  classOf: ClassOf;
  /**
   * Called after each `write` that changes a value, with the value before and after (`runRounds`' tick log); null for
   * none.
   */
  writeHook: ((x: number, y: number, z: number, before: number, after: number) => void) | null;
  /** Writes the current value (`state << 8 | fluid`) of a band voxel. */
  write(x: number, y: number, z: number, value: number): void;
  /**
   * Applies edit `e` by the sim's rules (SP7c Task 29, `editedValue`: a `looseFluid` click checked on the block state
   * and written by the loose rule, a `still` set's fluid finite, a `revert` the generated value, a `still` one without
   * its fluid; the generated fluid that comes back into a voxel the edit empties by `fluidReturns`, SP7e §6.4, its
   * classes `o.standingClass`'s, else all unknown) and answers whether it was accepted: false for an unreadable voxel
   * or a refusal (`'changed'`, `'regenerating'`). An accepted edit whose value is the voxel's writes nothing. It
   * schedules nothing: the caller seeds `runRounds` with the voxel (§6.1). SP7d (spec §9.3, D23): an empty bucket's
   * take (`bucket: 'take'`) with `o.currentClass` given also takes from the connected finite fluid around it,
   * `gatherPlan` over `gatherReadOf(this, o.currentClass)` read before the edit, each planned voxel written after it in
   * take order.
   */
  edit(e: Edit, o?: { standingClass?(x: number, y: number, z: number): number; currentClass?(x: number, y: number, z: number): number }): boolean;
  /**
   * The voxel's DiffStore entry by §2.2's rule: `NO_ENTRY` when the current value equals the generated one, or when it
   * does with bit 7 ignored (`(current & ~FLUID_FINITE) === generated`) and `classOf` is finite there; else the current
   * value. −1 voxels read `NO_ENTRY`.
   */
  entry(x: number, y: number, z: number): number;
  /** The classifier over `columnViews()` and `sample` (`createPermanence`), as a `ClassOf`; `openWater` reads it too. */
  classify(sample: (cx: number, cz: number) => ColumnSample): ClassOf;
  /**
   * Untouched open water at (x, y, z) by the permanence the last `classify` built (`Permanence.openWater`: rule 1's
   * untagged sea or river test); false before any `classify`. The stepper's `openWater` option.
   */
  openWater(x: number, y: number, z: number): boolean;
  /** Σ `volumeOf` over the band's water whose `voxelClass` (by `classOf`) is finite: the finite eighths. */
  finiteEighths(): number;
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
  /**
   * Generated and current ← the proto at x ≥ `x0` (after `generate`): the settle-formed flow there was never generated,
   * as past a column's window (a seam, SP7f spec §8.2).
   */
  dryGenerated(x0: number): this;
  /** The current values as they are now (a copy; the publication as it is now). */
  snapshot(): StartView;
  /** Column (cx, cz) reads −1 until `publish`. */
  unpublish(cx: number, cz: number): void;
  publish(cx: number, cz: number): void;
  /**
   * The classifier's column views (`PermanenceInputs.proto`/`generated`/`hasProto`): views over the arrays, read
   * live, of column (cx, cz)'s proto (blocks, proto fluid, cave bytes) and its generated value (the proto's blocks and
   * cave bytes with the generated fluid); null unless the column lies wholly inside the box and is Published. A
   * section's array is built at its first read and shared until a writer of the world changes what it holds, so it is
   * read only (`KeptSections`). Light 0, `aux`/`auxB` null. `revealTable()` is null unless `reveal`; then it is the
   * column's SP7b table as D builds it (step 2b), from `findSprings` over every proto fluid voxel, the two-phase
   * settle's flow sink with the column as its box, `arrivalTable` and `packRevealWords`, and null when it holds no entry
   * and is not truncated; computed at its first call and kept by these views. `hasProto` answers whether `proto` would
   * answer a view, building none.
   */
  columnViews(o?: { reveal?: boolean }): ColumnViews;
}

/** `SimWorld.columnViews`' answer. */
export interface ColumnViews {
  proto(cx: number, cz: number): ColumnView | null;
  generated(cx: number, cz: number): ColumnView | null;
  hasProto(cx: number, cz: number): boolean;
  /** Always true: the world is built whole, every column decorated (`PermanenceInputs.decorated`, Task 23a). */
  decorated(cx: number, cz: number): boolean;
}

/**
 * A column's section arrays as the views answered them, by section, built once and kept (SP7f Task 23f: the classifier
 * reads its sections again at every query). A writer of the values they hold forgets them and never writes into them, so
 * an array handed out keeps what it held. The cave bytes are the proto's in both views.
 */
interface KeptSections {
  readonly protoBlocks: Uint16Array[];
  readonly protoFluid: Uint8Array[];
  readonly genBlocks: Uint16Array[];
  readonly genFluid: Uint8Array[];
  readonly cave: Uint8Array[];
}

/** The array world behind `SimWorld`. */
class ArrayWorld implements SimWorld {
  readonly box: SimWorldBox;
  readonly proto: ProtoWorld;
  readonly gen: Int32Array;
  cur: Int32Array;
  readonly unpublished = new Set<number>();
  /** The section arrays kept per column (`colKey`); every writer of `proto` or `gen` forgets its columns'. */
  private readonly kept = new Map<number, KeptSections>();
  classOf: ClassOf = () => CLASS_PERMANENT;
  /** The permanence the last `classify` built (`openWater`'s); null before. */
  perm: Permanence | null = null;
  writeHook: ((x: number, y: number, z: number, before: number, after: number) => void) | null = null;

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

  /** `values` at (x, y, z), −1 where it does not read; a band voxel with every column Published, the hot case, at once. */
  private read(values: Int32Array, x: number, y: number, z: number): number {
    const { x0, y0, z0, w, h, d } = this.box;
    const dx = x - x0;
    const dy = y - y0;
    const dz = z - z0;
    if (dx >= 0 && dx < w && dy >= 0 && dy < h && dz >= 0 && dz < d && this.unpublished.size === 0) return values[(dy * d + dz) * w + dx]!;
    return this.readable(x, y, z) ? this.at(values, x, y, z) : -1;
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
  value(x: number, y: number, z: number): number { return this.read(this.cur, x, y, z); }
  protoFluid(x: number, y: number, z: number): number { return this.readable(x, y, z) ? this.proto.fluid(x, y, z) : -1; }
  generated(x: number, y: number, z: number): number { return this.read(this.gen, x, y, z); }
  entry(x: number, y: number, z: number): number {
    const v = this.value(x, y, z);
    if (v < 0) return NO_ENTRY;
    const g = this.generated(x, y, z);
    if (v === g || ((v & ~FLUID_FINITE) === g && this.classOf(x, y, z) === CLASS_FINITE)) return NO_ENTRY;
    return v;
  }

  write(x: number, y: number, z: number, value: number): void {
    const i = this.bandIndex(x, y, z);
    const before = this.cur[i]!;
    this.cur[i] = value;
    if (this.writeHook !== null && before !== value) this.writeHook(x, y, z, before, value);
  }

  edit(e: Edit, o: { standingClass?(x: number, y: number, z: number): number; currentClass?(x: number, y: number, z: number): number } = {}): boolean {
    const current = this.value(e.x, e.y, e.z);
    if (current < 0) return false;
    const generated = this.generated(e.x, e.y, e.z);
    let v = editedValue(e, current, generated);
    if (v < 0) return false;
    // The generated fluid that comes back into an emptied voxel (SP7e spec §6.4), read over the values before the write.
    const rules = returnRules(e, v, generated);
    if (rules !== 0) {
      const one = (n: number): Int32Array => Int32Array.of(n);
      const back = fluidReturns(
        { n: 1, x: one(e.x), y: one(e.y), z: one(e.z), rules: Uint8Array.of(rules) },
        worldReturnRead(this, (x, y, z) => o.standingClass?.(x, y, z) ?? CLASS_MISSING),
      );
      if (back === 'regenerating') return false;
      if (back[0] === 1) v = generated;
    }
    // The gather-take (SP7d spec §9.3), planned over the values before the edit.
    const plan = e.bucket === 'take' && o.currentClass !== undefined
      ? gatherPlan(gatherReadOf(this, (x, y, z) => o.currentClass!(x, y, z)), e.x, e.y, e.z) : null;
    if (v !== current) this.write(e.x, e.y, e.z, v);
    if (plan !== null) for (let i = 0; i < plan.written.length; i++) this.write(plan.pos[3 * i]!, plan.pos[3 * i + 1]!, plan.pos[3 * i + 2]!, plan.written[i]!);
    return true;
  }

  classify(sample: (cx: number, cz: number) => ColumnSample): ClassOf {
    const p = createPermanence({ ...this.columnViews(), sample });
    this.perm = p;
    return (x, y, z) => p.classOf(x, y, z);
  }

  openWater(x: number, y: number, z: number): boolean { return this.perm !== null && this.perm.openWater(x, y, z); }

  finiteEighths(): number {
    const b = this.box;
    let sum = 0;
    for (let i = 0; i < this.cur.length; i++) {
      const v = this.cur[i]!;
      if (fluidType(v & 0xFF) !== FLUID_WATER) continue;
      const x = b.x0 + (i % b.w);
      const z = b.z0 + (((i / b.w) | 0) % b.d);
      const y = b.y0 + ((i / (b.w * b.d)) | 0);
      if (voxelClass(v, this.gen[i]!, this.classOf, x, y, z) === CLASS_FINITE) sum += volumeOf(v & 0xFF);
    }
    return sum;
  }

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
    this.kept.delete(colKey(x >> 4, z >> 4));
    return this;
  }
  /** Generated and current at (x, y, z) ← the proto's value there, just written. */
  private follow(x: number, y: number, z: number): SimWorld {
    this.kept.delete(colKey(x >> 4, z >> 4));
    const i = this.bandIndex(x, y, z);
    this.gen[i] = this.cur[i] = (this.proto.blocks[i]! << 8) | this.proto.fluids[i]!;
    return this;
  }

  generate(seeds: Int32Array = this.proto.seeds()): void {
    const p = this.proto;
    const gen = this.gen;
    const b = this.box;
    this.kept.clear();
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

  dryGenerated(x0: number): this {
    const p = this.proto;
    const b = this.box;
    this.kept.clear();
    for (let i = 0; i < this.gen.length; i++) if (b.x0 + (i % b.w) >= x0) this.gen[i] = this.cur[i] = (p.blocks[i]! << 8) | p.fluids[i]!;
    return this;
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

  columnViews(o: { reveal?: boolean } = {}): ColumnViews {
    const tables = new Map<number, Uint32Array | null>();
    const table = (cx: number, cz: number): Uint32Array | null => {
      if (o.reveal !== true) return null;
      const key = colKey(cx, cz);
      if (!tables.has(key)) tables.set(key, this.revealTableOf(cx, cz));
      return tables.get(key)!;
    };
    return {
      proto: (cx, cz) => this.columnView(cx, cz, false, table),
      generated: (cx, cz) => this.columnView(cx, cz, true, table),
      hasProto: (cx, cz) => this.columnInside(cx, cz),
      decorated: () => true,
    };
  }

  /** Whether column (cx, cz) lies wholly inside the box's columns and is Published. */
  private columnInside(cx: number, cz: number): boolean {
    const b = this.box;
    return 16 * cx >= b.x0 && 16 * cx + 16 <= b.x0 + b.w && 16 * cz >= b.z0 && 16 * cz + 16 <= b.z0 + b.d
      && !this.unpublished.has(colKey(cx, cz));
  }

  /** Column (cx, cz)'s kept sections, none yet after a write. */
  private keptOf(cx: number, cz: number): KeptSections {
    const key = colKey(cx, cz);
    let k = this.kept.get(key);
    if (k === undefined) this.kept.set(key, k = { protoBlocks: [], protoFluid: [], genBlocks: [], genFluid: [], cave: [] });
    return k;
  }

  /** Column (cx, cz)'s view of the proto or (`gen`) the generated value; null as `columnViews` says. */
  private columnView(cx: number, cz: number, gen: boolean, table: (cx: number, cz: number) => Uint32Array | null): ColumnView | null {
    if (!this.columnInside(cx, cz)) return null;
    const p = this.proto;
    const x0 = 16 * cx;
    const z0 = 16 * cz;
    const block = gen
      ? (lx: number, y: number, lz: number): number => this.at(this.gen, x0 + lx, y, z0 + lz) >> 8
      : (lx: number, y: number, lz: number): number => p.block(x0 + lx, y, z0 + lz);
    const fluid = gen
      ? (lx: number, y: number, lz: number): number => this.at(this.gen, x0 + lx, y, z0 + lz) & 0xFF
      : (lx: number, y: number, lz: number): number => p.fluid(x0 + lx, y, z0 + lz);
    const cave = (lx: number, y: number, lz: number): number => p.cave(x0 + lx, y, z0 + lz);
    /** Section `sy` of `read`, voxel index ly << 8 | lz << 4 | lx. */
    const section = <A extends Uint8Array | Uint16Array>(out: A, sy: number, read: (lx: number, y: number, lz: number) => number): A => {
      const yb = sectionBaseY(sy);
      for (let i = 0; i < SECTION_VOXELS; i++) out[i] = read(i & 15, yb + (i >> 8), (i >> 4) & 15);
      return out;
    };
    return {
      cx, cz, block, fluid, cave,
      light: () => 0,
      sectionBlocks: (sy) => this.keptOf(cx, cz)[gen ? 'genBlocks' : 'protoBlocks'][sy] ??= section(new Uint16Array(SECTION_VOXELS), sy, block),
      sectionFluid: (sy) => this.keptOf(cx, cz)[gen ? 'genFluid' : 'protoFluid'][sy] ??= section(new Uint8Array(SECTION_VOXELS), sy, fluid),
      sectionLight: () => 0,
      sectionCave: (sy) => this.keptOf(cx, cz).cave[sy] ??= section(new Uint8Array(SECTION_VOXELS), sy, cave),
      aux: () => null,
      auxB: () => null,
      revealTable: () => table(cx, cz),
    };
  }

  /** Column (cx, cz)'s reveal table as D's step 2b builds it (`columnViews`), over the whole box as the window. */
  private revealTableOf(cx: number, cz: number): Uint32Array | null {
    const p = this.proto;
    const seeds = p.seeds();
    const springs = new Int32Array(Math.max(1, seeds.length));
    const nSprings = findSprings(p, seeds, seeds.length, springs);
    if (nSprings === 0) return null;
    const box = Int32Array.of(16 * cx, 16 * cz, 16 * cx + 16, 16 * cz + 16);
    const keys: number[] = [];
    const types: number[] = [];
    const flow = { flow: (x: number, y: number, z: number, type: number): void => { keys.push(p.key(x, y, z)); types.push(type); } };
    settleWindow(p, seeds, seeds.length, box, { set: () => {} }, createSettleScratch(), () => false, FLUID_MODE, springs, nSprings, flow);
    if (keys.length === 0) return null;
    const out = createRevealOut();
    arrivalTable(p, springs, nSprings, box, Int32Array.from(keys), Uint8Array.from(types), keys.length, out, createRevealScratch());
    if (out.count === 0 && !out.truncated) return null;
    const words = new Uint32Array(REVEAL_HEADER_WORDS + out.count);
    packRevealWords(out, words);
    return words;
  }
}

/**
 * What `fluidReturns` reads over `w` as it stands (`SimWorld.edit`'s; `lavaScenarios.ts`' `returnReadOf` puts a batch's
 * own values over it).
 */
export function worldReturnRead(w: SimWorld, standingClass: ReturnRead['standingClass']): ReturnRead {
  const g: GeneratedRead = { value: (x, y, z) => w.generated(x, y, z), cave: (x, y, z) => w.proto.cave(x, y, z) };
  return { value: (x, y, z) => w.value(x, y, z), generated: g.value, ownSpring: (x, y, z) => springOwnVoxel(g, x, y, z), standingClass };
}

/**
 * The gather-take's read over `w` (SP7d spec §9.3; `SimWorld.edit`'s, and `applyScenarioEdit`'s for the voxels it
 * schedules): `w.value`, `currentClass`, and a column's 3 × 3 Published when each of its columns inside the box is
 * (`w.published`). A column outside the box counts as Published, as the scenarios' engine world (`engineWorld`) reads
 * it, so the box's edge is not a hole in the 3 × 3; its voxels read −1, which the walk never takes.
 */
export function gatherReadOf(w: SimWorld, currentClass: (x: number, y: number, z: number) => number): GatherRead {
  const b = w.box;
  const inBox = (cx: number, cz: number): boolean => cx >= b.x0 >> 4 && cx <= (b.x0 + b.w - 1) >> 4 && cz >= b.z0 >> 4 && cz <= (b.z0 + b.d - 1) >> 4;
  return {
    value: (x, y, z) => w.value(x, y, z),
    currentClass,
    published3x3: (cx, cz) => {
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) if (inBox(cx + dx, cz + dz) && !w.published(cx + dx, cz + dz)) return false;
      return true;
    },
  };
}

/** A `SimWorld` over `box`, its proto block per layer `fill(y)` (default AIR), no fluid, generated = current = proto. */
export function createSimWorld(box: SimWorldBox, fill: (y: number) => number = () => AIR): SimWorld {
  return new ArrayWorld(box, fill);
}

/**
 * A column sampler whose every lattice point holds `lakeMask`, `surfaceWaterLevel` (also the lake level under a lake,
 * else −∞) and the river flag (`flags` bit 0, `riverWetAt`): a fresh sample per call.
 */
export function uniformSample(o: { lakeMask: 0 | 1; surfaceWaterLevel: number; riverWet?: boolean }): (cx: number, cz: number) => ColumnSample {
  return (cx, cz) => {
    const s = newColumnSample();
    s.cx = cx;
    s.cz = cz;
    s.f.lakeMask.fill(o.lakeMask);
    s.f.lakeLevel.fill(o.lakeMask === 1 ? o.surfaceWaterLevel : -Infinity);
    s.f.surfaceWaterLevel.fill(o.surfaceWaterLevel);
    s.flags.fill(o.riverWet === true ? 1 : 0);
    return s;
  };
}

/**
 * Task 18's lake rim above a valley at Task 36's `lakeRim` size (SP7c §3.8; rulings R18), generated and classified,
 * the rim still whole: a 48 × 48 box (x, z 0 … 47: the gap column (1, 1)'s 3 × 3, which is also the lake column's
 * classifier window), y 24 … 34, stone up to y 25; west of the valley (x ≤ 30) stone up to y 32 holding a 12 × 12 × 3
 * lake of proto sources (x, z 18 … 29, y 30 … 32; 3,456 eighths), its east rim at x 30; the valley floor at y 25 for
 * x 31 … 42, z 18 … 29 (144 voxels a layer: the lake's 2,304 eighths at y 31 … 32 fill two), walled up to y 34
 * everywhere else east of the rim. `classOf` is `classify` over a lake sample at level 32. The tests break the rim at
 * (30, 32, 24) and (30, 31, 24), the gap's layers 32 and 31 in column (1, 1).
 */
export function lakeRimWorld(): SimWorld {
  const w = createSimWorld({ x0: 0, y0: 24, z0: 0, w: 48, h: 11, d: 48 }, (y) => (y <= 25 ? STONE : AIR));
  for (let z = 0; z < 48; z++) {
    for (let x = 0; x < 48; x++) {
      const top = x <= 30 ? 32 : x <= 42 && z >= 18 && z <= 29 ? 25 : 34;
      for (let y = 26; y <= top; y++) w.setBlock(x, y, z, STONE);
    }
  }
  for (let y = 30; y <= 32; y++) for (let z = 18; z <= 29; z++) for (let x = 18; x <= 29; x++) w.setFluid(x, y, z, WATER_SOURCE);
  w.generate();
  w.classOf = w.classify(uniformSample({ lakeMask: 1, surfaceWaterLevel: 32 }));
  return w;
}

/** One write of `runRounds`' tick log: its round's tick (round · 5), the voxel, and its value before and after. */
export interface TickLogEntry {
  readonly tick: number;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly before: number;
  readonly after: number;
}

/** The engine's heap order within one dueTick (§4.1): (cz, cx, column-local index (y + 64)·256 + lz·16 + lx). */
function heapOrder(a: readonly [number, number, number], b: readonly [number, number, number]): number {
  const dz = (a[2] >> 4) - (b[2] >> 4);
  if (dz !== 0) return dz;
  const dx = (a[0] >> 4) - (b[0] >> 4);
  if (dx !== 0) return dx;
  return (((a[1] - MIN_Y) << 8) | ((a[2] & 15) << 4) | (a[0] & 15)) - (((b[1] - MIN_Y) << 8) | ((b[2] & 15) << 4) | (b[0] & 15));
}

/**
 * Synchronous rounds of `stepper` over `world` (one round = one water step, round r at tick 5 · r): the seeds and their
 * 6 neighbours are pending for round 1; each round takes `snapshot()`, calls `beginTick`, steps each voxel due once in
 * heap order (`heapOrder`), and what `schedule` names is pending for the next round, or with the turn `'lava'` for the
 * next of lava's (`isLavaTick`: every sixth); a voxel named twice keeps the earlier. Stops when nothing is pending
 * (`atRest`) or after `maxRounds`. `rounds` counts the rounds run, one with nothing due but something waiting too,
 * `lastChange` the last round whose step changed a voxel (0: none), and `log` every write that changed a value, its
 * tick the round's · 5. Voxels outside the world's height are never pending.
 */
export function runRounds(world: SimWorld, stepper: Stepper, seeds: readonly (readonly [number, number, number])[], maxRounds: number): {
  rounds: number;
  lastChange: number;
  atRest: boolean;
  log: TickLogEntry[];
} {
  const log: TickLogEntry[] = [];
  const pending = new Map<number, { readonly at: readonly [number, number, number]; readonly round: number }>();
  let rounds = 0;
  const schedule = (x: number, y: number, z: number, turn: Turn = 'any'): void => {
    if (y < MIN_Y || y >= MIN_Y + HEIGHT) return;
    const key = colKey(x >> 4, z >> 4) * 98_304 + (((y - MIN_Y) << 8) | ((z & 15) << 4) | (x & 15));
    let round = rounds + 1;
    if (turn === 'lava') while (!isLavaTick(5 * round)) round++;
    const had = pending.get(key);
    if (had === undefined || round < had.round) pending.set(key, { at: [x, y, z], round });
  };
  for (const [x, y, z] of seeds) {
    schedule(x, y, z);
    schedule(x - 1, y, z);
    schedule(x + 1, y, z);
    schedule(x, y - 1, z);
    schedule(x, y + 1, z);
    schedule(x, y, z - 1);
    schedule(x, y, z + 1);
  }
  let lastChange = 0;
  let atRest = false;
  const hook = world.writeHook;
  world.writeHook = (x, y, z, before, after) => { log.push({ tick: 5 * rounds, x, y, z, before, after }); };
  try {
    for (;;) {
      if (pending.size === 0) {
        atRest = true;
        break;
      }
      if (rounds >= maxRounds) break;
      rounds++;
      const due: Array<readonly [number, number, number]> = [];
      for (const [key, { at, round }] of pending) {
        if (round > rounds) continue;
        due.push(at);
        pending.delete(key);
      }
      due.sort(heapOrder);
      stepper.beginTick(world.snapshot(), isLavaTick(5 * rounds));
      let changed = false;
      for (const [x, y, z] of due) if (stepper.step(x, y, z, schedule)) changed = true;
      if (changed) lastChange = rounds;
    }
  } finally {
    world.writeHook = hook;
  }
  return { rounds, lastChange, atRest, log };
}
