/**
 * A place as the game plays it, mixed in Node to 48 kHz stereo (SP8c1 spec §5.3, §8.2): what the engine does, with the
 * same rules for pieces, movements and moments, and Chrome's straight line between samples. It has been sounding for a
 * while when the mix begins. Its levels are the place's own, before `AMBIENCE_DB`.
 */
import type { EchoId, SoundKey, UnitId } from '../../src/audio/keys';
import { createMoments, type Shot } from '../../src/audio/model/moments';
import { createMover, SKY_DB } from '../../src/audio/model/movement';
import { CROSS_S, nextPiece, type Piece } from '../../src/audio/model/pieces';
import { PLACE_SPECS } from '../../src/audio/places/index';
import { createRand } from '../../src/audio/rand';
import { makeSound, soundPrint } from '../../src/audio/synth/index';
import { kitAt } from '../../src/audio/synth/kit';
import type { LooseSpec, PlaceSpec, Rand } from '../../src/audio/types';
import { ECHO_DB, SEND_HZ } from '../../src/sound/echoes';
import { dbGain } from '../../src/sound/volumes';
import { fourier, toRate } from './soundMeasure';

export interface MixOptions {
  readonly seconds: number;
  readonly seed: number;
  /** A night in the taiga: the beds with `warmNights` are silent. */
  readonly coldNight?: boolean;
}

type Stereo = [Float32Array, Float32Array];

const RATE = 48000;
/** Samples: a mover's gain is read once each of these, with a straight line between. */
const BLOCK = 480;
const CROSS = CROSS_S * RATE;
/** A piece's start; backwards, its end. Their squares add up to 1. */
const RISE = Float32Array.from({ length: CROSS }, (_, i) => Math.sin(Math.PI / 2 * (i + 0.5) / CROSS));
/** The second voice of a stereo bed. */
const SECOND_PITCH = 0.97;

const silence = (seconds: number): Stereo => [new Float32Array(Math.round(seconds * RATE)), new Float32Array(Math.round(seconds * RATE))];
/** Adds `x`, `gain` times, to `out` from sample `at` on. */
function add(out: Float32Array, x: Float32Array, gain: number, at = 0): void {
  for (let i = Math.max(0, -at), end = Math.min(x.length, out.length - at); i < end; i++) out[at + i]! += x[i]! * gain;
}
/** What a panner gives each side of one channel; −1 left, 1 right. */
const sides = (pan: number): readonly [number, number] => [Math.cos((pan + 1) * Math.PI / 4), Math.sin((pan + 1) * Math.PI / 4)];

/** A voice's pieces, from one that is whole when the mix begins. */
function piecesOf(r: Rand, lap: number, seconds: number): Piece[] {
  const list = [nextPiece(r, lap, null, -CROSS_S)];
  for (let last = list[0]!; last.at + last.len < seconds;) list.push(last = nextPiece(r, lap, last, last.at));
  return list;
}

/**
 * Adds one voice over one channel of a lap to each side, `left` and `right` times; `gains` and `steps` (samples of the lap
 * for one of the mix), one a block.
 */
function addVoice(out: Stereo, left: number, right: number, x: Float32Array, rate: number, pieces: readonly Piece[], gains: Float64Array, steps: Float64Array): void {
  const [l, r] = out, m = x.length;
  for (const { at, from, len } of pieces) {
    const start = Math.round(at * RATE), leave = Math.round((at + len) * RATE) - start, end = Math.min(l.length, start + leave + CROSS);
    let p = (from * rate + Math.max(0, -start) * steps[0]!) % m;
    for (let i = Math.max(0, start); i < end;) {
      const b = Math.floor(i / BLOCK), step = steps[b]!, rise = (gains[b + 1]! - gains[b]!) / BLOCK;
      let g = gains[b]! + rise * (i - b * BLOCK);
      for (const stop = Math.min(end, (b + 1) * BLOCK); i < stop; i++) {
        const k = p | 0, a = x[k]!, u = i - start;
        let v = (a + (p - k) * (x[k + 1 === m ? 0 : k + 1]! - a)) * g;
        if (u < CROSS) v *= RISE[u]!;
        else if (u >= leave) v *= RISE[CROSS - 1 - (u - leave)]!;
        l[i]! += v * left;
        r[i]! += v * right;
        g += rise;
        p += step;
        if (p >= m) p -= m;
      }
    }
  }
}

function addBed(out: Stereo, spec: PlaceSpec, index: number, { seconds, seed }: MixOptions): void {
  const bed = spec.beds[index]!, r = createRand(seed), mover = createMover(spec, r.fork('movement'));
  if (!bed.hop) throw new RangeError(`${bed.layer}: only beds that play in pieces are mixed`);
  const { rate, channels } = makeSound({ key: `ambient.${spec.place}.${bed.layer}`, variant: 0 });
  const blocks = Math.ceil(out[0].length / BLOCK) + 1, level = dbGain(bed.level);
  for (const side of [0, 1] as const) {
    const gains = Float64Array.from({ length: blocks }, (_, b) => level * mover.gain(index, side, b * BLOCK / RATE));
    const pitch = bed.stereo === true && side === 1 ? SECOND_PITCH : 1;
    const steps = Float64Array.from({ length: blocks }, (_, b) => pitch * mover.pitch(index, (b + 0.5) * BLOCK / RATE) * rate / RATE);
    const pieces = piecesOf(r.fork(bed.layer).fork(String(side)), channels[0]!.length / rate, seconds);
    if (bed.stereo === true) channels.forEach((x, c) => addVoice(out, 1 - c, c, x, rate, pieces, gains, steps));
    else addVoice(out, ...sides(side === 0 ? -bed.width : bed.width), channels[0]!, rate, pieces, gains, steps);
  }
}

/** `x` at another pitch, as a source that plays it once. */
function pitched(x: Float32Array, rate: number, pitch: number): Float32Array {
  const step = pitch * rate / RATE, last = x.length - 1;
  return Float32Array.from({ length: Math.floor(last / step) + 1 }, (_, i) => {
    const p = i * step, k = Math.floor(p), a = x[k]!;
    return a + (p - k) * (x[Math.min(last, k + 1)]! - a);
  });
}

/** What comes back of a sound of up to `length` samples of 48 kHz from an echo, left and right. */
function echoFor(id: EchoId, length: number): (x: Float32Array) => Stereo {
  const [left, right] = makeSound({ key: `echo.${id}`, variant: 0 }).channels, whole = length + left!.length - 1;
  let size = 1;
  while (size < whole) size *= 2;
  const transform = fourier(size), hRe = new Float64Array(size), hIm = new Float64Array(size);
  // The two sides as one complex signal: a real sound through it comes back with the left as its real part.
  hRe.set(left!);
  hIm.set(right!);
  transform(hRe, hIm);
  return (x) => {
    const re = new Float64Array(size), im = new Float64Array(size);
    re.set(x);
    transform(re, im);
    for (let k = 0; k < size; k++) {
      const a = re[k]!, b = im[k]!;
      re[k] = a * hRe[k]! - b * hIm[k]!;
      im[k] = -(a * hIm[k]! + b * hRe[k]!); // the conjugate: the transform is then the inverse
    }
    transform(re, im);
    const back = (y: Float64Array, sign: number): Float32Array => Float32Array.from({ length: x.length + left!.length - 1 }, (_, i) => sign * y[i]! / size);
    return [back(re, 1), back(im, -1)];
  };
}

/** What came back of each sound so far, by echo, transform and the sound's print: the places are mixed more than once. */
const returned = new Map<string, Stereo>();
const echoes = new Map<string, (x: Float32Array) => Stereo>();

/** As `echoFor`, each echo made ready once and each sound sent once. */
function echoOnce(id: EchoId, length: number, x: Float32Array): Stereo {
  const echo = `${id}/${length}`, key = `${echo}/${soundPrint({ rate: RATE, channels: [x] })}`;
  let y = returned.get(key);
  if (y === undefined) {
    let through = echoes.get(echo);
    if (through === undefined) echoes.set(echo, through = echoFor(id, length));
    returned.set(key, y = through(x));
  }
  return y;
}

/** One channel is panned; two are played as they are. An echo is fed after the pan, so that it keeps its distance from the dry sound. */
function addLoose(out: Stereo, place: PlaceSpec['place'], l: LooseSpec, { seconds, seed }: MixOptions): void {
  const moments = createMoments(l, createRand(seed).fork(l.layer), 0), { echo } = l, longest = Math.max(l.seconds, l.run?.end?.seconds ?? 0);
  const id: EchoId = echo?.to === 'place' ? 'cave' : 'air', high = kitAt(RATE), share = echo === null ? 0 : dbGain(echo.db + ECHO_DB[id]);
  const sent = (x: Float32Array, rate: number): Stereo => {
    const y = toRate(x, rate, RATE);
    return echoOnce(id, Math.ceil(longest * RATE) + 1, id === 'cave' ? high.hp(y, SEND_HZ) : y);
  };
  const made = new Map<string, { rate: number; channels: readonly Float32Array[]; wet: Stereo | null }>();
  const soundOf = ({ layer, variant }: Shot): { rate: number; channels: readonly Float32Array[]; wet: Stereo | null } => {
    const key: SoundKey = `ambient.${place}.${layer}`, name = `${key}#${variant}`;
    let s = made.get(name);
    if (s === undefined) {
      const { rate, channels } = makeSound({ key, variant }), [a, b] = channels;
      const wet: Stereo | null = echo === null ? null : b === undefined ? sent(a!, rate) : [sent(a!, rate)[0], sent(b, rate)[1]];
      made.set(name, s = { rate, channels, wet });
    }
    return s;
  };
  for (let shots = moments.next(); shots[0]!.at < seconds; shots = moments.next()) for (const shot of shots) {
    const { rate, channels, wet } = soundOf(shot), at = Math.round(shot.at * RATE), gain = dbGain(l.level + shot.db);
    const pan = channels.length === 1 ? sides(shot.pan) : [1, 1], played = channels.map((x) => pitched(x, rate, shot.pitch));
    out.forEach((side, c) => {
      add(side, played[c] ?? played[0]!, gain * pan[c]!, at);
      if (wet !== null) add(side, wet[c]!, gain * share * pan[c]!, at);
    });
  }
}

function addLayer(out: Stereo, spec: PlaceSpec, layer: string, o: MixOptions): void {
  const index = spec.beds.findIndex((b) => b.layer === layer), loose = spec.loose.find((l) => l.layer === layer);
  if (index >= 0) {
    if (o.coldNight !== true || spec.beds[index]!.warmNights !== true) addBed(out, spec, index, o);
  } else if (loose !== undefined) addLoose(out, spec.place, loose, o);
  else throw new RangeError(`${spec.place}.${layer}: no such layer`);
}

/** One layer as it lies in its place, with its echo; a run's `end` is part of its loose sound. */
export function mixLayer(spec: PlaceSpec, layer: string, o: MixOptions): [Float32Array, Float32Array] {
  const out = silence(o.seconds);
  addLayer(out, spec, layer, o);
  return out;
}

/** The mountain's lowest wind alone, without its spells: at `SKY_DB`, whatever its level in the mountain, as the engine plays it. */
function skySpec(): PlaceSpec | undefined {
  const wind = PLACE_SPECS.mountain?.beds.find((b) => b.layer === 'wind0');
  return wind && { place: 'mountain', beds: [{ ...wind, level: SKY_DB, movement: { kind: 'still' } }], loose: [] };
}

/** A whole place, or the sky. Throws `RangeError` when it has no row. */
export function mixPlace(u: UnitId, o: MixOptions): [Float32Array, Float32Array] {
  const spec = u === 'sky' ? skySpec() : PLACE_SPECS[u];
  if (spec === undefined) throw new RangeError(`${u}: no such place`);
  const out = silence(o.seconds);
  for (const { layer } of [...spec.beds, ...spec.loose]) addLayer(out, spec, layer, o);
  return out;
}
