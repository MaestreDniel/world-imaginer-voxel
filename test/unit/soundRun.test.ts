/** When the sound runs, over the real engine on a false context, and the sign that asks for a click (SP8c1 spec §7.2). */
import { afterEach, describe, expect, test, vi } from 'vitest';
import { createRand } from '../../src/audio/rand';
import type { SoundKey } from '../../src/audio/keys';
import { createSoundEngine, type SoundEngine } from '../../src/sound/engine';
import { createRunRule, type RunRule } from '../../src/sound/runRule';
import { mountSoundSign } from '../../src/ui/world/soundSign';
import { createFalseAudio } from '../harness/falseAudio';
import { installDom } from './fixtures/domShim';

const KEY: SoundKey = 'block.stone.step';
const FADE = 0.05;
/** A promise's turn: the false context changes its state after it. */
const turn = async (): Promise<void> => { for (let i = 0; i < 4; i++) await Promise.resolve(); };

type Call = 'resume' | 'quiet' | 'unquiet' | 'suspend';

interface Rig {
  rule: RunRule;
  engine: SoundEngine;
  audio: ReturnType<typeof createFalseAudio>;
  option: { refuseResume?: boolean };
  /** What the rule called, in order. */
  calls: Call[];
  /** What the sign was told, in order. */
  signs: boolean[];
  /** A turn, `seconds` of the clock, and a turn. */
  pass(seconds: number): Promise<void>;
  plays(): boolean;
}

function rig(option: { refuseResume?: boolean } = {}): Rig {
  const audio = createFalseAudio(option), calls: Call[] = [], signs: boolean[] = [];
  const engine = createSoundEngine({ rand: createRand(1), stored: () => {}, changed: () => rule.changed(), context: () => audio.context });
  engine.load({ key: KEY, variant: 0 }, { rate: 48000, channels: [new Float32Array(4800).fill(0.1)] });
  engine.frame();
  const rule: RunRule = createRunRule({
    get state() { return engine.state; },
    resume() { calls.push('resume'); engine.resume(); },
    quiet(done) { calls.push('quiet'); engine.quiet(done); },
    unquiet() { calls.push('unquiet'); engine.unquiet(); },
    suspend() { calls.push('suspend'); engine.suspend(); },
  }, (show) => signs.push(show));
  return {
    rule, engine, audio, option, calls, signs,
    async pass(seconds) { await turn(); audio.advance(seconds); await turn(); },
    plays: () => engine.play({ key: KEY, gainDb: 0, delayS: 0, cutS: 0 }),
  };
}

/** A game that sounds, in Chrome. */
async function running(): Promise<Rig> {
  const r = rig();
  r.rule.set({ muted: false, visible: true });
  await r.pass(1);
  expect(r.engine.state).toBe('running');
  r.calls.length = r.signs.length = 0;
  return r;
}

describe('the start', () => {
  test('Chrome: it runs at once, and no sign is left', async () => {
    const r = rig();
    r.rule.set({ muted: false, visible: true });
    expect(r.calls).toEqual(['resume']);
    await turn();
    expect([r.engine.state, r.rule.waiting, r.signs.at(-1)]).toEqual(['running', false, false]);
    expect(r.plays()).toBe(true);
    r.rule.gesture();
    await turn();
    expect(r.calls).toEqual(['resume']);
  });

  test('Firefox: the sign shows, every gesture tries again, and it goes when the engine runs', async () => {
    const r = rig({ refuseResume: true });
    r.rule.set({ muted: false, visible: true });
    await r.pass(1);
    expect([r.engine.state, r.rule.waiting, r.signs]).toEqual(['suspended', true, [true]]);
    r.rule.gesture();
    await turn();
    r.rule.gesture();
    await turn();
    expect([r.calls, r.rule.waiting, r.signs]).toEqual([['resume', 'resume', 'resume'], true, [true]]);
    r.option.refuseResume = false;
    r.rule.gesture();
    expect(r.rule.waiting).toBe(true);
    await turn();
    expect([r.engine.state, r.rule.waiting, r.signs]).toEqual(['running', false, [true, false]]);
    expect(r.plays()).toBe(true);
  });

  for (const [first, then] of [[{ visible: true }, { muted: false }], [{ muted: false }, { visible: true }]] as const) {
    test(`nothing until it is told both facts: ${JSON.stringify(first)} alone`, () => {
      const r = rig();
      r.rule.gesture();
      r.rule.changed();
      r.rule.set(first);
      r.rule.gesture();
      expect([r.calls, r.signs]).toEqual([[], []]);
      r.rule.set(then);
      expect(r.calls).toEqual(['resume']);
    });
  }

  test('muted from the start: no resume and no sign at any gesture; then unmuted, it runs', async () => {
    const r = rig();
    r.rule.set({ muted: true, visible: true });
    for (let i = 0; i < 3; i++) { r.rule.gesture(); await r.pass(0.1); }
    expect([r.calls.includes('resume'), r.signs, r.rule.waiting, r.engine.state]).toEqual([false, [], false, 'suspended']);
    r.rule.set({ muted: false });
    await r.pass(0.1);
    expect([r.engine.state, r.rule.waiting, r.plays()]).toEqual(['running', false, true]);
  });

  test('a muted game that the browser starts by itself is stopped again', async () => {
    const r = rig();
    r.rule.set({ muted: true, visible: true });
    await r.audio.context.resume();
    await r.pass(FADE + 0.001);
    expect([r.calls.includes('resume'), r.engine.state]).toEqual([false, 'suspended']);
  });
});

describe('the hidden tab and the mute', () => {
  for (const [name, off, on] of [
    ['hidden', { visible: false }, { visible: true }], ['muted', { muted: true }, { muted: false }],
  ] as const) {
    test(`${name}: one fade, then one suspend at its end; back: it resumes, with no gesture`, async () => {
      const r = await running();
      r.rule.set(off);
      r.rule.set(off);
      r.rule.gesture();
      await r.pass(FADE - 0.001);
      expect([r.calls, r.engine.state]).toEqual([['quiet'], 'running']);
      await r.pass(0.002);
      expect([r.calls, r.engine.state, r.signs]).toEqual([['quiet', 'suspend'], 'suspended', []]);
      r.rule.gesture();
      await r.pass(1);
      expect(r.calls).toEqual(['quiet', 'suspend']);
      r.rule.set(on);
      await r.pass(FADE);
      expect([r.engine.state, r.rule.waiting, r.plays()]).toEqual(['running', false, true]);
      expect(r.calls.slice(2)).not.toContain('suspend');
    });
  }

  test('back between the suspend and its effect: it runs', async () => {
    const r = await running();
    r.rule.set({ visible: false });
    r.audio.advance(FADE + 0.001);
    expect([r.calls, r.engine.state]).toEqual([['quiet', 'suspend'], 'running']);
    r.rule.set({ visible: true });
    expect(r.calls).toEqual(['quiet', 'suspend', 'resume']);
    await r.pass(1);
    expect([r.engine.state, r.rule.waiting, r.plays()]).toEqual(['running', false, true]);
  });

  test('back within the fade: it is taken back at once, and sounds play', async () => {
    const r = await running();
    r.rule.set({ muted: true });
    await r.pass(0.02);
    r.rule.set({ muted: false });
    expect([r.calls, r.plays()]).toEqual([['quiet', 'unquiet'], true]);
    await r.pass(1);
    expect([r.calls, r.engine.state, r.signs]).toEqual([['quiet', 'unquiet'], 'running', []]);
  });

  test('a mute before a resume takes effect: it does not run', async () => {
    const r = rig();
    r.rule.set({ muted: false, visible: true });
    r.rule.set({ muted: true });
    expect(r.signs).toEqual([true, false]);
    await r.pass(1);
    expect([r.engine.state, r.plays()]).toEqual(['suspended', false]);
  });
});

type Event = { visible: boolean } | { muted: boolean } | 'gesture';
const EVENTS: readonly Event[] = [{ visible: false }, { visible: true }, { muted: true }, { muted: false }, 'gesture'];
const orders = (left: readonly Event[]): Event[][] =>
  (left.length === 0 ? [[]] : left.flatMap((e, i) => orders(left.toSpliced(i, 1)).map((rest) => [e, ...rest])));

describe('every order of hide, show, mute, unmute and a click within one fade (Review Focus 1)', () => {
  // 9 ms apart all five are inside the fade that the first one starts; 0: in one turn of the page.
  for (const [name, apart] of [['9 ms apart', 0.009], ['in one turn', 0]] as const) {
    for (const from of ['running', 'not yet running'] as const) {
      test(`${name}, ${from}: it runs exactly if the last word is heard and seen`, async () => {
        const all = orders(EVENTS);
        expect(all).toHaveLength(120);
        for (const order of all) {
          const r = from === 'running' ? await running() : rig();
          const facts = { muted: false, visible: true };
          if (from !== 'running') r.rule.set(facts);
          const wrong: string[] = [];
          let seen = r.calls.length;
          const check = (): void => {
            const wish = !facts.muted && facts.visible;
            for (; seen < r.calls.length; seen++) {
              if (r.calls[seen] === (wish ? 'suspend' : 'resume')) wrong.push(`${r.calls[seen]} with ${JSON.stringify(facts)}`);
            }
          };
          for (const e of order) {
            if (e === 'gesture') r.rule.gesture();
            else { Object.assign(facts, e); r.rule.set(e); }
            check();
            if (apart > 0) { await r.pass(apart); check(); }
          }
          for (let i = 0; i < 10; i++) { await r.pass(0.1); check(); }
          const wish = !facts.muted && facts.visible, label = JSON.stringify(order);
          expect(wrong, label).toEqual([]);
          expect([r.engine.state, r.rule.waiting, r.plays()], label).toEqual([wish ? 'running' : 'suspended', false, wish]);
        }
      });
    }
  }
});

describe('stop', () => {
  test('a fade that ends after it calls nothing, nor does anything else', async () => {
    const r = await running();
    r.rule.set({ visible: false });
    r.rule.stop();
    r.rule.stop();
    await r.pass(1);
    r.rule.set({ muted: false, visible: true });
    r.rule.gesture();
    r.rule.changed();
    expect([r.calls, r.signs, r.rule.waiting]).toEqual([['quiet'], [], false]);
  });

  test('the sign is off', async () => {
    const r = rig({ refuseResume: true });
    r.rule.set({ muted: false, visible: true });
    await turn();
    r.rule.stop();
    expect([r.signs, r.rule.waiting]).toEqual([[true, false], false]);
  });
});

describe('the sign', () => {
  afterEach(() => { vi.unstubAllGlobals(); });

  test('hidden when mounted; `show` shows and hides it; `dispose` removes it', () => {
    const dom = installDom(), sign = mountSoundSign(dom.body as unknown as HTMLElement), box = dom.el('sound-sign');
    expect([box.hidden, box.textContent]).toEqual([true, 'Click to turn the sound on']);
    sign.show(true);
    expect(box.hidden).toBe(false);
    sign.show(false);
    expect(box.hidden).toBe(true);
    sign.dispose();
    expect(dom.document.getElementById('sound-sign')).toBeNull();
  });
});
