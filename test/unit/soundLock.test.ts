/**
 * The sounds' lock, `makeSound` and the three echoes (SP8c1 spec §8.1, §8.2). `npm run test:accept-sounds`
 * (ACCEPT_SOUNDS=1) rewrites `test/sounds.lock.json` and prints the changed names; a commit that changes the lock names
 * them in its message.
 */
import { writeFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import type { SoundKey } from '../../src/audio/keys';
import { createRand } from '../../src/audio/rand';
import { impulse } from '../../src/audio/synth/echoes';
import { allRefs, atLevel, makeSound, soundPrint } from '../../src/audio/synth/index';
import { db, kitAt } from '../../src/audio/synth/kit';
import type { MadeSound } from '../../src/audio/types';
import {
  currentSoundLock, formatSoundLock, readSoundLock, SOUND_LOCK_PATH, soundLockDiff, soundName, type SoundLock,
} from '../harness/soundLock';

const current = currentSoundLock();
const peak = (x: Float32Array): number => x.reduce((m, v) => Math.max(m, Math.abs(v)), 0);

test('test/sounds.lock.json holds the print of every sound', () => {
  if (process.env.ACCEPT_SOUNDS === '1') {
    const changed = soundLockDiff(readSoundLock(), current);
    if (changed.length > 0) writeFileSync(SOUND_LOCK_PATH, formatSoundLock(current));
    // Not `console.log`: vitest hides a passing test's console when an agent runs it.
    process.stdout.write(`${changed.length > 0 ? changed.join('\n') : 'no changes; lock unchanged'}\n`);
    return;
  }
  expect(Object.keys(current.sounds)).toEqual(allRefs().map(soundName));
  expect(soundLockDiff(readSoundLock(), current)).toEqual([]);
});

test('ten sounds again, in another order: the same prints', () => {
  const refs = allRefs(), n = Math.min(10, refs.length);
  expect(n).toBeGreaterThan(0);
  for (let i = n - 1; i >= 0; i--) {
    const ref = refs[Math.floor((i * (refs.length - 1)) / Math.max(1, n - 1))]!;
    expect(soundPrint(makeSound(ref)), soundName(ref)).toBe(current.sounds[soundName(ref)]);
  }
});

const LOCK: SoundLock = { format: 1, sounds: { 'echo.cave#0': '0123456789abcdef', 'block.stone.step#1': '0123456789abcdee' } };

test('soundLockDiff: a changed print its name, a missing lock every name', () => {
  expect(soundLockDiff(LOCK, structuredClone(LOCK))).toEqual([]);
  expect(soundLockDiff(LOCK, { format: 1, sounds: { ...LOCK.sounds, 'echo.cave#0': '0' } })).toEqual(['echo.cave#0']);
  expect(soundLockDiff(null, LOCK)).toEqual(['echo.cave#0', 'block.stone.step#1']);
  // The new lock's order, then the names only the old one has.
  expect(soundLockDiff(LOCK, { format: 1, sounds: { 'echo.air#0': '1', 'echo.cave#0': '2' } }))
    .toEqual(['echo.air#0', 'echo.cave#0', 'block.stone.step#1']);
});

test('formatSoundLock: two-space JSON, one sound a line, that parses back', () => {
  expect(formatSoundLock(LOCK)).toBe([
    '{',
    '  "format": 1,',
    '  "sounds": {',
    '    "echo.cave#0": "0123456789abcdef",',
    '    "block.stone.step#1": "0123456789abcdee"',
    '  }',
    '}',
    '',
  ].join('\n'));
  expect(JSON.parse(formatSoundLock(LOCK))).toEqual(LOCK);
});

test('one sample changed by one bit changes the print; so does the rate', () => {
  const x = Float32Array.of(0, 0.25, -0.5, 0.125), y = x.slice();
  new Uint32Array(y.buffer)[2]! ^= 1;
  expect(y[2]).not.toBe(x[2]);
  const print = soundPrint({ rate: 24000, channels: [x] });
  expect(print).toMatch(/^[0-9a-f]{16}$/);
  expect(soundPrint({ rate: 24000, channels: [x.slice()] })).toBe(print);
  // A view into a larger buffer: its own bytes alone.
  expect(soundPrint({ rate: 24000, channels: [Float32Array.of(9, ...x, 9).subarray(1, 5)] })).toBe(print);
  expect(soundPrint({ rate: 24000, channels: [y] })).not.toBe(print);
  expect(soundPrint({ rate: 16000, channels: [x] })).not.toBe(print);
  expect(soundPrint({ rate: 24000, channels: [x.subarray(0, 2), x.subarray(2)] })).not.toBe(print);
});

const ECHOES = [['echo.tunnel', 0.502], ['echo.cave', 2.22], ['echo.air', 1.012]] as const;

test('the echoes: 48,000 Hz, two channels; 0.502, 2.220 and 1.012 s; first sample 0, last 50 ms falling to 0', () => {
  for (const [key, seconds] of ECHOES) {
    const { rate, channels } = makeSound({ key, variant: 0 });
    expect(rate).toBe(48000);
    expect(channels).toHaveLength(2);
    expect(channels[0]).not.toEqual(channels[1]);
    for (const x of channels) {
      expect(x).toHaveLength(Math.round(seconds * 48000));
      expect(x.every(Number.isFinite)).toBe(true);
      expect(x[0]).toBe(0);
      // The last five stretches of 10 ms against the 50 ms before them: no louder than the fade's curve at the stretch's
      // start, with half as much again for the noise.
      const k = kitAt(48000), n = x.length, before = k.rms(x.slice(n - 4800, n - 2400));
      for (let i = 0; i < 5; i++) {
        const level = k.rms(x.slice(n - 2400 + 480 * i, n - 1920 + 480 * i));
        expect(level / before, `${key} ${i}`).toBeLessThan(1.5 * (0.5 + 0.5 * Math.cos(Math.PI * i / 5)));
        expect(level, `${key} ${i}`).toBeGreaterThan(0);
      }
      expect(Math.abs(x[x.length - 1]!)).toBeLessThan(before / 1000);
    }
  }
});

test('the echoes: a gain of 1 between 200 and 2,000 Hz; the first bounce at its time, louder on its side', () => {
  const k = kitAt(48000), click = new Float32Array(12000);
  click[0] = 1;
  const middle = (x: Float32Array): number => k.hp(k.lp(x, 2000), 200).reduce((s, v) => s + v * v, 0);
  // The last 50 ms were faded after the gain was set: a little is lost.
  for (const [key] of ECHOES) for (const x of makeSound({ key, variant: 0 }).channels) {
    expect(10 * Math.log10(middle(x) / middle(click)), key).toBeCloseTo(0, 2);
  }
  // One bounce in a tail too faint to matter: silent until 20 ms, then 3 to 1 in amplitude for a pan of −0.6.
  const space = { t60: 0.2, bright: 0.1, pre: 60, tone: 5000, echoes: [[20, 20, -0.6]] } as const;
  const [a, b] = impulse(k, space, createRand(1)), from = k.secs(0.02), to = k.secs(0.04);
  expect(peak(a.subarray(0, from))).toBe(0);
  expect(peak(a.subarray(from, from + 48))).toBeGreaterThan(0);
  const tail = (x: Float32Array): number => k.rms(x.slice(k.secs(0.1), k.secs(0.15)));
  expect(k.rms(a.slice(from, to)) / tail(a)).toBeGreaterThan(2 * k.rms(b.slice(from, to)) / tail(b));
});

test('unknown key, variant 1 of an echo: RangeError', () => {
  expect(() => makeSound({ key: 'echo.hall' as SoundKey, variant: 0 })).toThrow(RangeError);
  for (const variant of [1, -1, 0.5, Number.NaN]) expect(() => makeSound({ key: 'echo.cave', variant })).toThrow(RangeError);
});

test('makeSound: another draw, another sound; draw 0 without a row in DRAWS', () => {
  const ref = { key: 'echo.tunnel', variant: 0 } as const;
  expect(soundPrint(makeSound(ref, 0))).toBe(current.sounds['echo.tunnel#0']);
  expect(soundPrint(makeSound(ref, 1))).not.toBe(current.sounds['echo.tunnel#0']);
});

test('atLevel: the gain; then blocks, fluids and loose sounds alone are kept under −7.5 dBFS, both channels as one', () => {
  const wave = (a: number): Float32Array => Float32Array.from({ length: 2400 }, (_, i) => a * Math.sin(i / 9));
  const one: MadeSound = { rate: 24000, channels: [wave(0.5)] }, two: MadeSound = { rate: 24000, channels: [wave(0.5), wave(0.25)] };
  const top = db(-7.5), loudest = (s: MadeSound): number => Math.max(...s.channels.map(peak));
  expect(atLevel('block.stone.step', 4, one, 0).rate).toBe(24000);
  for (const [key, variants] of [['block.stone.step', 4], ['fluid.lava.splash', 1], ['ambient.forest.creak', 4]] as const) {
    expect(loudest(atLevel(key, variants, one, 6)), key).toBeLessThanOrEqual(top * 1.000001);
    expect(loudest(atLevel(key, variants, one, 6)), key).toBeGreaterThan(top * 0.9);
    // Under the ceiling the gain alone.
    expect(atLevel(key, variants, one, -6).channels[0], key).toEqual(kitAt(24000).gain(one.channels[0]!, db(-6)));
  }
  // A bed has one variant: the limiter would open its seam. An echo is no louder than its convolution makes it.
  for (const key of ['ambient.forest.crown', 'echo.cave'] as const) {
    expect(atLevel(key, 1, one, 6).channels[0], key).toEqual(kitAt(24000).gain(one.channels[0]!, db(6)));
  }
  const [a, b] = atLevel('ambient.abyss.far', 4, two, 0).channels;
  expect(peak(a!)).toBeLessThanOrEqual(top * 1.000001);
  for (let i = 1; i < 2400; i++) expect(b![i]!).toBeCloseTo(a![i]! / 2, 6);
});
