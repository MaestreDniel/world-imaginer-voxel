/**
 * When the sound runs (SP8c1 spec §7.2): only while it is not muted, the tab is visible and the browser has had its click
 * or key. One function, `apply`, reads all of it, at every event and when a fade ends: so a late fade cannot suspend a tab
 * that came back, nor a click wake a muted game.
 */
import type { SoundEngine } from './engine';

export interface RunRule {
  /** Nothing runs or stops until it has been told both. */
  set(o: { muted?: boolean; visible?: boolean }): void;
  /** Call it in every click and key: a `resume` that waits does not wake at a later one (Firefox). */
  gesture(): void;
  /** The engine's `changed`. */
  changed(): void;
  /** It should sound and does not: the sign shows. */
  readonly waiting: boolean;
  /** The sign goes, and no fade's end calls anything. The engine is the caller's to stop. */
  stop(): void;
}

export function createRunRule(
  e: Pick<SoundEngine, 'state' | 'resume' | 'quiet' | 'unquiet' | 'suspend'>, sign: (show: boolean) => void,
): RunRule {
  let muted: boolean | null = null;
  let visible: boolean | null = null;
  /**
   * What was last asked of the engine, as `state` follows a turn or more behind: 'open' to run, 'fading' to fade,
   * 'faded' its end has come, 'asleep' to suspend. 'open' at first, as Chrome may start a context by itself.
   */
  let asked: 'open' | 'fading' | 'faded' | 'asleep' = 'open';
  let waiting = false;
  let stopped = false;

  function show(on: boolean): void {
    if (on === waiting) return;
    waiting = on;
    sign(on);
  }

  function apply(): void {
    if (stopped || muted === null || visible === null) return;
    const wanted = visible && !muted;
    if (wanted) {
      if (asked === 'fading' && e.state === 'running') {
        asked = 'open';
        e.unquiet();
      } else if (asked !== 'open' || e.state === 'suspended') {
        asked = 'open';
        e.resume();
      }
    } else if (asked === 'open') {
      asked = 'fading';
      e.quiet(() => { asked = 'faded'; apply(); }); // at once if it does not run: `suspend` then takes a waiting resume back
    } else if (asked === 'faded') {
      asked = 'asleep';
      e.suspend();
    }
    show(wanted && e.state === 'suspended');
  }

  return {
    set(o) {
      muted = o.muted ?? muted;
      visible = o.visible ?? visible;
      apply();
    },
    gesture: apply,
    changed() {
      if (asked === 'asleep' && e.state === 'running') asked = 'open'; // the browser started it after all
      apply();
    },
    get waiting() { return waiting; },
    stop() {
      stopped = true;
      show(false);
    },
  };
}
