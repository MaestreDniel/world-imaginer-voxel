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
import { DRAWS, GAINS } from '../../src/audio/synth/draws';
import { makeSound, RECIPES } from '../../src/audio/synth/index';
import { kitAt } from '../../src/audio/synth/kit';
import type { LooseSpec, MadeSound, PlaceSpec, Rand, SoundRef } from '../../src/audio/types';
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

const madeOf = new WeakMap<object, Map<string, MadeSound>>();
/** As `makeSound`, but each sound once: by its row in `RECIPES`, its draw and its gain, which a test may change. Nobody may write on it. */
export function madeOnce(ref: SoundRef): MadeSound {
  const { key, variant } = ref, row = RECIPES.get(key);
  if (row === undefined) return makeSound(ref);
  let of = madeOf.get(row);
  if (of === undefined) madeOf.set(row, of = new Map());
  const name = `${variant} ${DRAWS[key]?.[variant]} ${GAINS[key]?.[variant]}`;
  let s = of.get(name);
  if (s === undefined) of.set(name, s = makeSound(ref));
  return s;
}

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
  const { rate, channels } = madeOnce({ key: `ambient.${spec.place}.${bed.layer}`, variant: 0 });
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
  const step = pitch * rate / RATE, last = x.length - 1, y = new Float32Array(Math.floor(last / step) + 1);
  for (let i = 0; i < y.length; i++) {
    const p = i * step, k = Math.floor(p), a = x[k]!;
    y[i] = a + (p - k) * (x[Math.min(last, k + 1)]! - a);
  }
  return y;
}

/** What comes back of a sound from an echo in a transform of `size`, left and right. */
function echoFor(id: EchoId, size: number): (x: Float32Array) => Stereo {
  const [left, right] = madeOnce({ key: `echo.${id}`, variant: 0 }).channels;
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
    const l = new Float32Array(x.length + left!.length - 1), r = new Float32Array(l.length);
    for (let i = 0; i < l.length; i++) {
      l[i] = re[i]! / size;
      r[i] = -im[i]! / size;
    }
    return [l, r];
  };
}

const echoes = new Map<string, (x: Float32Array) => Stereo>();
/** What comes back of `x`, 48 kHz, from an echo, left and right. Each echo is made ready once for a size. */
export function throughEcho(id: EchoId, x: Float32Array): [Float32Array, Float32Array] {
  const size = 2 ** Math.ceil(Math.log2(x.length + madeOnce({ key: `echo.${id}`, variant: 0 }).channels[0]!.length - 1)), name = `${id}/${size}`;
  let through = echoes.get(name);
  if (through === undefined) echoes.set(name, through = echoFor(id, size));
  return through(x);
}

/** What came back of each sound so far: the places are mixed more than once. */
const returned = new WeakMap<Float32Array, Map<EchoId, Stereo>>();
/** As `throughEcho`, for a channel of a sound as it was made, each sent once: a cave's through its high-pass. */
function echoOnce(id: EchoId, x: Float32Array, rate: number): Stereo {
  let of = returned.get(x);
  if (of === undefined) returned.set(x, of = new Map());
  let y = of.get(id);
  if (y === undefined) {
    const sent = toRate(x, rate, RATE);
    of.set(id, y = throughEcho(id, id === 'cave' ? kitAt(RATE).hp(sent, SEND_HZ) : sent));
  }
  return y;
}

/** One channel is panned; two are played as they are. An echo is fed after the pan, so that it keeps its distance from the dry sound. */
function addLoose(out: Stereo, place: PlaceSpec['place'], l: LooseSpec, { seconds, seed }: MixOptions): void {
  const moments = createMoments(l, createRand(seed).fork(l.layer), 0), { echo } = l;
  const id: EchoId = echo?.to === 'place' ? 'cave' : 'air', share = echo === null ? 0 : dbGain(echo.db + ECHO_DB[id]);
  const soundOf = ({ layer, variant }: Shot): { rate: number; channels: readonly Float32Array[]; wet: Stereo | null } => {
    const key: SoundKey = `ambient.${place}.${layer}`, { rate, channels } = madeOnce({ key, variant }), [a, b] = channels;
    const wet: Stereo | null = echo === null ? null : [echoOnce(id, a!, rate)[0], echoOnce(id, b ?? a!, rate)[1]];
    return { rate, channels, wet };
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
