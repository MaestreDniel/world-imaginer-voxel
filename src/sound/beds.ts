/**
 * The places (SP8c1 spec §5.3, §7.1), each made of layers:
 *
 *   bed, a side:   source ─► cross ─► swing ─► pan ─┐
 *   loose sound:   a voice, panned ─────────────────┴─► the layer's gain ─► ambience
 *                                                             └─► its share of an echo ─► `wet`
 *
 * A layer has nodes only from the weight that wakes it until it has faded out. All times are the context's clock's, and
 * all is scheduled `AHEAD_S` before it is due, so that a stall of the page moves nothing. What a longer stall made late is
 * dropped if it is a loose sound; a bed's piece plays on until the next one comes.
 */
import { UNITS, type SoundKey, type UnitId } from '../audio/keys';
import { createMoments, type Moments, type Shot } from '../audio/model/moments';
import { createMover, SKY_DB, type Mover } from '../audio/model/movement';
import { CROSS_S, nextPiece, type Piece } from '../audio/model/pieces';
import type { BedSpec, LooseSpec, PlaceSpec, PlaceTable, Rand, Scene } from '../audio/types';
import { sameLevel } from './echoes';
import { LEAD_S, type AtEnd, type Voices } from './voices';
import { dbGain } from './volumes';

/** 0.3 s, and as much again for the stall that may come just before. */
const AHEAD_S = 0.6;
/** A slow movement is a line to where it will be in `REACH_S`, drawn anew each `MOVE_S`. */
const REACH_S = 0.5;
const MOVE_S = 0.25;
const WEIGHT_TAU_S = 0.1;
/** From weight 0 to the end of the sources: 69 dB down. */
const REST_S = 0.8;
/** A bed's very first piece comes in this fast: its place has its own, slower fade. */
const FIRST_S = 0.1;
/** The second voice of a `stereo` bed, so that the two never run together. */
const SECOND_PITCH = 0.97;
/** A quarter of a sine in straight lines: two that cross stay within 0.05 dB of equal power. */
const CURVE = Array.from({ length: 9 }, (_, i) => Math.sin(i / 8 * Math.PI / 2));

/** A param that goes in straight lines, each from the end of the one before. */
interface Glide { to(v: number, at: number, now: number): void }

function createGlide(param: AudioParam, start: number): Glide {
  let value = start, end = -Infinity;
  param.value = start;
  return {
    to(v, at, now) {
      if (v === value) return;
      // A line whose start has passed is lost and jumps: after a stall it starts afresh from where the last one ended.
      if (end < now + LEAD_S) param.setValueAtTime(value, now + LEAD_S);
      param.linearRampToValueAtTime(v, at);
      value = v;
      end = at;
    },
  };
}

interface Layer {
  readonly unit: number;
  /** Under the scene's `warmNight` too. */
  readonly warm: boolean;
  /** The spec's, which is in dB, as a factor. */
  readonly level: number;
  /** Null while it is at rest. */
  out: GainNode | null;
  /** Since when its weight is 0. */
  zeroAt: number;
  /** Sources of its own; a loose sound's are its voices'. */
  readonly sources: number;
  readonly isBed: boolean;
  open(out: GainNode, now: number): void;
  play(now: number, moves: boolean): void;
  close(): void;
}

export interface Beds {
  setScene(s: Scene): void;
  /** Each frame in which the clock runs. */
  frame(now: number): void;
  clear(): void;
  /** Beds that sound. */
  readonly beds: number;
  readonly sources: number;
}

/** A piece that sounds. */
interface Playing { readonly source: AudioBufferSourceNode; readonly cross: GainNode; readonly pitch: Glide }

interface Side {
  readonly index: 0 | 1;
  readonly pitch: number;
  readonly swing: GainNode;
  readonly swings: Glide;
  readonly pan: StereoPannerNode | null;
  readonly playing: Playing[];
  piece: Piece | null;
}

export function createBeds(o: {
  context: AudioContext;
  voices: Voices;
  atEnd: AtEnd;
  /** The ambience's bus. */
  bus: AudioNode;
  /** Where the echoes' shares go; each carries the ambience's volume itself. */
  wet: Readonly<Record<'air' | 'place', AudioNode>>;
  specs: PlaceTable;
  rand: Rand;
  bufferOf(key: SoundKey, variant: number): AudioBuffer | undefined;
}): Beds {
  const { context, voices } = o;
  const layers: Layer[] = [];
  let movesAt = -Infinity;

  function bedLayer(unit: number, key: SoundKey, spec: BedSpec, bed: number, mover: Mover, r: Rand): Layer {
    const rands = [r.fork('0'), r.fork('1')] as const;
    const sides: Side[] = [];

    function createSide(index: 0 | 1, panned: boolean, now: number, out: GainNode): Side {
      const swing = context.createGain(), pan = panned ? context.createStereoPanner() : null;
      if (pan === null) swing.connect(out);
      else {
        pan.pan.value = index === 0 ? -spec.width : spec.width;
        swing.connect(pan);
        pan.connect(out);
      }
      return {
        index, swing, pan, piece: null, playing: [], swings: createGlide(swing.gain, mover.gain(bed, index, now)),
        pitch: spec.stereo === true && index === 1 ? SECOND_PITCH : 1,
      };
    }

    function end(s: Side, p: Playing): void {
      const i = s.playing.indexOf(p);
      if (i < 0) return;
      s.playing.splice(i, 1);
      p.source.onended = null;
      p.source.stop();
      p.source.disconnect();
      p.cross.disconnect();
    }

    /** The next piece comes in over the last one, which goes out and then stops: not before is its end known. */
    function start(s: Side, piece: Piece, buffer: AudioBuffer): void {
      const source = context.createBufferSource(), cross = context.createGain(), before = s.playing.at(-1);
      const over = before === undefined ? FIRST_S : CROSS_S;
      source.buffer = buffer;
      source.loop = true;
      cross.gain.value = 0;
      cross.gain.setValueAtTime(0, piece.at);
      for (let i = 1; i < CURVE.length; i++) cross.gain.linearRampToValueAtTime(CURVE[i]!, piece.at + over * i / 8);
      if (before !== undefined) {
        before.cross.gain.setValueAtTime(1, piece.at);
        for (let i = 1; i < CURVE.length; i++) before.cross.gain.linearRampToValueAtTime(CURVE[8 - i]!, piece.at + over * i / 8);
        before.source.stop(piece.at + over);
      }
      source.connect(cross);
      cross.connect(s.swing);
      source.start(piece.at, piece.from);
      const p: Playing = { source, cross, pitch: createGlide(source.playbackRate, s.pitch * mover.pitch(bed, piece.at)) };
      source.onended = o.atEnd(() => end(s, p));
      s.playing.push(p);
      s.piece = piece;
    }

    return {
      unit, warm: spec.warmNights === true, level: dbGain(spec.level), out: null, zeroAt: 0, isBed: true,
      get sources() {
        let n = 0;
        for (let i = 0; i < sides.length; i++) n += sides[i]!.playing.length;
        return n;
      },
      open() {},
      play(now, moves) {
        const buffer = o.bufferOf(key, 0), soon = now + LEAD_S;
        if (sides.length === 0) {
          if (buffer === undefined) return;
          // A file: both its channels, once.
          const whole = !spec.hop && buffer.numberOfChannels === 2, panned = !whole && spec.stereo !== true;
          sides.push(createSide(0, panned, now, this.out!));
          if (!whole) sides.push(createSide(1, panned, now, this.out!));
        }
        for (let i = 0; i < sides.length; i++) {
          const s = sides[i]!, last = s.piece;
          if (buffer !== undefined && (last === null || last.at + last.len < now + AHEAD_S)) {
            start(s, spec.hop ? nextPiece(rands[i]!, buffer.duration, last, soon) : { at: soon, from: i * buffer.duration / 2, len: Infinity }, buffer);
          }
          if (!moves) continue;
          const at = now + REACH_S;
          s.swings.to(mover.gain(bed, s.index, at), at, now);
          for (let j = 0; j < s.playing.length; j++) s.playing[j]!.pitch.to(s.pitch * mover.pitch(bed, at), at, now);
        }
      },
      close() {
        for (const s of sides) {
          for (const p of [...s.playing]) end(s, p);
          s.swing.disconnect();
          s.pan?.disconnect();
        }
        sides.length = 0;
      },
    };
  }

  function looseLayer(unit: number, prefix: string, spec: LooseSpec, r: Rand): Layer {
    const own = `${prefix}${spec.layer}` as SoundKey, tail = `${prefix}${spec.run?.end?.layer ?? ''}` as SoundKey;
    let send: GainNode | null = null;
    let moments: Moments | null = null;
    /** The next event, and the sounds of those begun: a long run may still be playing when the next one starts. */
    let event: readonly Shot[] = [];
    const waiting: Shot[] = [];

    function start(s: Shot, out: GainNode): void {
      const key = s.layer === spec.layer ? own : tail, buffer = o.bufferOf(key, s.variant);
      if (buffer === undefined) return;
      voices.start({ key, buffer, bus: out, gain: dbGain(s.db), pitch: s.pitch, at: s.at, cutS: 0, loose: true, pan: spec.stereo === true ? null : s.pan });
    }

    return {
      unit, warm: false, level: dbGain(spec.level), out: null, zeroAt: 0, isBed: false, sources: 0,
      open(out, now) {
        moments = createMoments(spec, r, now + AHEAD_S);
        event = moments.next();
        if (spec.echo === null) return;
        send = context.createGain();
        send.gain.value = dbGain(spec.echo.db);
        out.connect(send);
        send.connect(o.wet[spec.echo.to]);
      },
      play(now) {
        const until = now + AHEAD_S;
        while (event.length === 0 || event[0]!.at < until) {
          waiting.push(...event);
          event = moments!.next();
        }
        for (let i = 0; i < waiting.length;) {
          const s = waiting[i]!;
          if (s.at >= until) { i++; continue; }
          waiting.splice(i, 1);
          if (s.at >= now + LEAD_S) start(s, this.out!);
        }
      },
      close() {
        voices.dropFrom(this.out!);
        send?.disconnect();
        send = null;
        waiting.length = 0;
      },
    };
  }

  function addUnit(u: UnitId, prefix: string, spec: PlaceSpec, r: Rand): void {
    const unit = UNITS.indexOf(u), mover = createMover(spec, r.fork('movement'));
    spec.beds.forEach((b, i) => layers.push(bedLayer(unit, `${prefix}${b.layer}` as SoundKey, b, i, mover, r.fork(b.layer))));
    for (const l of spec.loose) layers.push(looseLayer(unit, prefix, l, r.fork(l.layer)));
  }
  for (const spec of Object.values(o.specs)) addUnit(spec.place, `ambient.${spec.place}.`, spec, o.rand.fork(spec.place));
  const wind = o.specs.mountain?.beds.find((b) => b.layer === 'wind0');
  if (wind !== undefined) {
    const sky: BedSpec = { ...wind, level: SKY_DB, movement: { kind: 'still' } };
    addUnit('sky', 'ambient.mountain.', { place: 'mountain', beds: [sky], loose: [] }, o.rand.fork('sky'));
  }

  /** By layer, the last one set. Not the layer's own: that is read each frame, and a fraction read from objects of two shapes is boxed. */
  const weights = new Float64Array(layers.length);

  function aim(i: number, now: number): void {
    const l = layers[i]!;
    l.out!.gain.setTargetAtTime(weights[i]! * l.level, now, WEIGHT_TAU_S);
  }

  function close(l: Layer): void {
    if (l.out === null) return;
    l.close();
    l.out.disconnect();
    l.out = null;
  }

  return {
    setScene(s) {
      const now = context.currentTime;
      for (let i = 0; i < layers.length; i++) {
        const l = layers[i]!, to = s.weight[l.unit]! * (l.warm ? s.warmNight : 1);
        // First what has not changed at all, as most layers have not: `sameLevel` may box both its numbers.
        if (weights[i] === to || sameLevel(weights[i]!, to)) continue;
        weights[i] = to;
        if (to === 0) l.zeroAt = now;
        if (l.out !== null) aim(i, now);
      }
    },
    frame(now) {
      const moves = now >= movesAt;
      if (moves) movesAt = now + MOVE_S;
      for (let i = 0; i < layers.length; i++) {
        const l = layers[i]!;
        if (weights[i] === 0) {
          if (l.out !== null && now >= l.zeroAt + REST_S) close(l);
          continue;
        }
        if (l.out === null) {
          l.out = context.createGain();
          l.out.gain.value = 0;
          l.out.connect(o.bus);
          aim(i, now);
          l.open(l.out, now);
        }
        l.play(now, moves);
      }
    },
    clear() { for (const l of layers) close(l); },
    get beds() {
      let n = 0;
      for (let i = 0; i < layers.length; i++) if (layers[i]!.isBed && layers[i]!.sources > 0) n++;
      return n;
    },
    get sources() {
      let n = 0;
      for (let i = 0; i < layers.length; i++) n += layers[i]!.sources;
      return n;
    },
  };
}
