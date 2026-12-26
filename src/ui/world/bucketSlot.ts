/**
 * The bucket in the hotbar (SP7e spec §7.7, U9): the empty bucket becomes a full one where a take gives 8 eighths, and a
 * bucket filled in the world empties when it is poured.
 *
 * - **A take** (the empty bucket's edit, `bucket: 'take'`) fills its slot when the reply gives 8 eighths: small fluid the
 *   world lost, or endless fluid refused `'permanent'`, of which the world loses nothing. Fewer than 8, or any other
 *   refusal, leave the bucket empty.
 * - **A once pour** (a slot with `once`, filled by a take) empties its slot when the pour wrote something. The palette's
 *   buckets have no `once` and never run out. Undo and redo change the world, never the hotbar.
 * - **One at a time:** while a slot's take or once pour has no reply, another one from that slot is dropped, not queued:
 *   two takes would lose 16 eighths for one bucket, and two pours make a block of fluid from nothing.
 * - **At the reply:** the slot changes only if it still holds the very object that acted, and then RMB's repeat stops,
 *   which would pour or take the fluid straight back.
 */
import type { Hotbar } from '../../player/hotbar';
import type { Slot } from '../../player/interaction';
import { FLUID_LAVA, FLUID_WATER, hasFluid } from '../../world/blocks/fluid';
import type { Edit } from '../../workers/protocol';
import type { EditOutcome } from './editPath';

/** The eighths a take must give to fill the bucket: one full block. */
const FULL_EIGHTHS = 8;

const EMPTY_BUCKET: Slot = Object.freeze({ tool: 'emptyBucket' as const });
const WATER_ONCE: Slot = Object.freeze({ fluid: 'water' as const, once: true as const });
const LAVA_ONCE: Slot = Object.freeze({ fluid: 'lava' as const, once: true as const });

const isEmptyBucket = (slot: Slot): boolean => 'tool' in slot;
const isOnce = (slot: Slot): boolean => 'fluid' in slot && slot.once === true;

/** The slot after a take that gave `takenEighths` of `takenFluid` (`FLUID_*`); null: leave it. */
export function afterTake(slot: Slot, takenFluid: number, takenEighths: number): Slot | null {
  if (!isEmptyBucket(slot) || takenEighths < FULL_EIGHTHS) return null;
  return takenFluid === FLUID_WATER ? WATER_ONCE : takenFluid === FLUID_LAVA ? LAVA_ONCE : null;
}

/** The slot after a pour; null: leave it. */
export function afterPour(slot: Slot): Slot | null {
  return isOnce(slot) ? EMPTY_BUCKET : null;
}

/**
 * Whether `edit` pours a fluid: a `set` that leaves the block it expects and writes a fluid. Breaking a waterlogged
 * ladder also writes a value with water, but another block.
 */
const pours = (edit: Edit): boolean => edit.op === 'set' && hasFluid(edit.value & 0xFF) && edit.value >>> 8 === edit.expect >>> 8;

/** `acted`'s slot after its edit's reply, or null to leave it. */
function slotAfter(acted: Slot, out: EditOutcome): Slot | null {
  if (isEmptyBucket(acted)) return out.ok || out.why === 'permanent' ? afterTake(acted, out.takenFluid, out.takenEighths) : null;
  // A pour that wrote nothing keeps the bucket full.
  return out.ok && out.prev[0] !== out.next[0] ? afterPour(acted) : null;
}

/**
 * The click queue's post (the module comment): each edit goes to `action` (the page's action post, which records its
 * step) with the slot that was active when its button was run, and a take's or a once pour's reply changes that slot.
 */
export function createBucketPost(o: {
  readonly hotbar: Pick<Hotbar, 'slots' | 'set'>;
  action(edits: readonly Edit[], tClick?: number): Promise<EditOutcome>;
  /** Ends the repeat of RMB, the button that takes and pours, and of no other (`HoldRepeat.up`). */
  stopRepeat(): void;
}): (edit: Edit, tClick: number | undefined, slot: number) => void {
  /** The slots whose take or once pour has no reply yet. */
  const waiting = new Set<number>();
  return (edit, tClick, slot) => {
    const acted = o.hotbar.slots[slot]!;
    if (!(edit.bucket === 'take' ? isEmptyBucket(acted) : isOnce(acted) && pours(edit))) {
      void o.action([edit], tClick);
      return;
    }
    if (waiting.has(slot)) return;
    waiting.add(slot);
    void o.action([edit], tClick).then((out) => {
      const next = slotAfter(acted, out);
      if (next === null || o.hotbar.slots[slot] !== acted) return;
      o.hotbar.set(slot, next);
      o.stopRepeat();
    }).finally(() => { waiting.delete(slot); });
  };
}
