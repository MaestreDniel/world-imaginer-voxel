/**
 * A false `AudioContext` for the engine's tests (SP8c1 spec §8.2), as unkind as the browsers were measured to be:
 * - its clock moves only by `advance`, and only while it is `running`; `ended` fires only then, so never once it is
 *   suspended or closed. Called between two calls of the engine, `advance` is a stall of the page;
 * - `resume`, `suspend` and `close` take effect after the caller's turn. A refused `resume()` stays open for good, even
 *   if a later one is granted (`refuseResume` is read at each call, so a test grants it by writing it); once closed it
 *   rejects;
 * - a param has its default until its first event, and a ramp whose start has passed when it is scheduled is lost: the
 *   value jumps to the ramp's end. There is no `cancelAndHoldAtTime`, as in Firefox;
 * - what the browsers refuse throws here: a second `start`, a `stop` before it, a second buffer, a rate out of range,
 *   shared memory in `copyToChannel`, an echo at another rate than the context's.
 *
 * It holds the nodes of the whole engine. A test reads a node through `FalseNode`: its `kind`, and `outs`, what it feeds.
 */

export interface ParamEvent {
  /** 'value' is a write of `.value`. */
  readonly kind: 'value' | 'set' | 'ramp' | 'target';
  readonly time: number;
  readonly value: number;
  /** Of a 'target'. */
  readonly tau: number;
}

const refuse = (name: string, text: string): never => { throw new DOMException(text, name); };

export class FalseParam {
  /** What was scheduled and not cancelled, by time. */
  events: ParamEvent[] = [];
  readonly defaultValue: number;
  private readonly clock: { readonly currentTime: number };

  constructor(clock: { readonly currentTime: number }, defaultValue: number) {
    this.clock = clock;
    this.defaultValue = defaultValue;
  }

  get value(): number { return this.at(this.clock.currentTime); }
  set value(v: number) { this.add('value', v, 0, 0); }
  setValueAtTime(v: number, time: number): this { return this.add('set', v, time, 0); }
  setTargetAtTime(v: number, time: number, tau: number): this { return this.add('target', v, time, tau); }

  linearRampToValueAtTime(v: number, time: number): this {
    const now = this.clock.currentTime;
    const before = this.events.findLast((e) => e.time <= time);
    if (before === undefined) this.add('set', this.defaultValue, now, 0);
    else if (before.time < now) return this.add('set', v, now, 0);
    return this.add('ramp', v, time, 0);
  }

  cancelScheduledValues(from: number): this {
    this.events = this.events.filter((e) => e.time < from);
    return this;
  }

  /** The value at `time`, by what is scheduled now. */
  at(time: number): number {
    const i = this.events.findLastIndex((e) => e.time <= time), e = this.events[i], next = this.events[i + 1];
    if (e === undefined || next?.kind !== 'ramp') return this.after(i, time);
    const from = this.after(i, e.time);
    return from + (next.value - from) * (time - e.time) / (next.time - e.time);
  }

  /** The value at `time` if nothing comes after event `i`; -1: the default. */
  private after(i: number, time: number): number {
    const e = this.events[i];
    if (e === undefined) return this.defaultValue;
    if (e.kind !== 'target') return e.value;
    return e.value + (this.after(i - 1, e.time) - e.value) * Math.exp(-(time - e.time) / e.tau);
  }

  /** A time gone by counts as now; an event takes the place of one of its kind at its time. */
  private add(kind: ParamEvent['kind'], value: number, time: number, tau: number): this {
    if (!Number.isFinite(value) || !Number.isFinite(time)) throw new TypeError(`${kind} ${value} at ${time}: not finite`);
    const e: ParamEvent = { kind, value, tau, time: Math.max(time, this.clock.currentTime) };
    const same = this.events.findIndex((o) => o.kind === kind && o.time === e.time);
    if (same >= 0) this.events.splice(same, 1);
    const after = this.events.findIndex((o) => o.time > e.time);
    this.events.splice(after < 0 ? this.events.length : after, 0, e);
    return this;
  }
}

export type FalseKind = 'destination' | 'gain' | 'source' | 'panner' | 'filter' | 'convolver' | 'compressor';

export class FalseNode extends EventTarget {
  readonly kind: FalseKind;
  /** What it feeds. */
  readonly outs: FalseNode[] = [];
  protected readonly owner: FalseContext;

  constructor(owner: FalseContext, kind: FalseKind) {
    super();
    this.owner = owner;
    this.kind = kind;
  }

  connect(to: FalseNode): FalseNode {
    if (to.owner !== this.owner) refuse('InvalidAccessError', 'a node of another context');
    if (!this.outs.includes(to)) this.outs.push(to);
    return to;
  }

  disconnect(from?: FalseNode): void {
    if (from === undefined) { this.outs.length = 0; return; }
    const i = this.outs.indexOf(from);
    if (i < 0) refuse('InvalidAccessError', 'not connected');
    this.outs.splice(i, 1);
  }
}

export class FalseBuffer {
  readonly numberOfChannels: number;
  readonly length: number;
  readonly sampleRate: number;
  readonly duration: number;
  private readonly data: readonly Float32Array[];

  constructor(channels: number, length: number, rate: number) {
    if (channels < 1 || length < 1 || rate < 8000 || rate > 96_000) refuse('NotSupportedError', `a buffer of ${channels} x ${length} at ${rate}`);
    this.numberOfChannels = channels;
    this.length = length;
    this.sampleRate = rate;
    this.duration = length / rate;
    this.data = Array.from({ length: channels }, () => new Float32Array(length));
  }

  getChannelData(channel: number): Float32Array {
    return this.data[channel] ?? refuse('IndexSizeError', `no channel ${channel}`);
  }

  copyToChannel(from: Float32Array, channel: number, start = 0): void {
    if (!(from.buffer instanceof ArrayBuffer)) throw new TypeError('copyToChannel: shared memory');
    this.getChannelData(channel).set(from.subarray(0, Math.max(0, this.length - start)), Math.min(start, this.length));
  }
}

export class FalseGain extends FalseNode {
  readonly gain = new FalseParam(this.owner, 1);
}

export class FalsePanner extends FalseNode {
  readonly pan = new FalseParam(this.owner, 0);
}

export class FalseFilter extends FalseNode {
  type = 'lowpass';
  readonly frequency = new FalseParam(this.owner, 350);
  readonly Q = new FalseParam(this.owner, 1);
  readonly gain = new FalseParam(this.owner, 0);
  readonly detune = new FalseParam(this.owner, 0);
}

export class FalseCompressor extends FalseNode {
  readonly threshold = new FalseParam(this.owner, -24);
  readonly knee = new FalseParam(this.owner, 30);
  readonly ratio = new FalseParam(this.owner, 12);
  readonly attack = new FalseParam(this.owner, 0.003);
  readonly release = new FalseParam(this.owner, 0.25);
}

export class FalseConvolver extends FalseNode {
  normalize = true;
  /** What `normalize` was when the buffer came: the browser scales it then, and not later. */
  normalized = false;
  /** What the buffer held when it came: what is copied into it later is not heard. */
  impulse: readonly Float32Array[] = [];
  private held: FalseBuffer | null = null;

  get buffer(): FalseBuffer | null { return this.held; }
  set buffer(b: FalseBuffer | null) {
    if (b !== null && (b.sampleRate !== this.owner.sampleRate || ![1, 2, 4].includes(b.numberOfChannels))) {
      refuse('NotSupportedError', `an echo of ${b.numberOfChannels} channels at ${b.sampleRate}`);
    }
    this.held = b;
    this.normalized = this.normalize;
    this.impulse = b === null ? [] : Array.from({ length: b.numberOfChannels }, (_, i) => b.getChannelData(i).slice());
  }
}

export class FalseSource extends FalseNode {
  loop = false;
  loopStart = 0;
  loopEnd = 0;
  onended: ((e: Event) => unknown) | null = null;
  readonly playbackRate = new FalseParam(this.owner, 1);
  readonly detune = new FalseParam(this.owner, 0);
  /** On the context's clock, as it was asked; Infinity: not yet. */
  startsAt = Infinity;
  stopsAt = Infinity;
  offset = 0;
  private held: FalseBuffer | null = null;
  private done = false;

  get buffer(): FalseBuffer | null { return this.held; }
  set buffer(b: FalseBuffer | null) {
    if (b !== null && this.held !== null) refuse('InvalidStateError', 'a source takes one buffer');
    this.held = b;
  }

  start(when = 0, offset = 0, duration = Infinity): void {
    if (this.startsAt !== Infinity) refuse('InvalidStateError', 'started twice');
    if (when < 0 || offset < 0 || duration < 0) throw new RangeError('start: a negative time');
    this.startsAt = Math.max(when, this.owner.currentTime);
    this.offset = offset;
    if (duration !== Infinity) this.stopsAt = this.startsAt + duration / this.playbackRate.at(this.startsAt);
  }

  stop(when = 0): void {
    if (this.startsAt === Infinity) refuse('InvalidStateError', 'stopped before its start');
    if (when < 0) throw new RangeError('stop: a negative time');
    this.stopsAt = Math.max(when, this.owner.currentTime);
  }

  /** When it ends by itself or by its `stop`; Infinity: never. */
  get endsAt(): number {
    if (this.startsAt === Infinity) return Infinity;
    const whole = this.loop ? Infinity : ((this.held?.duration ?? 0) - this.offset) / this.playbackRate.at(this.startsAt);
    return Math.min(this.stopsAt, this.startsAt + whole);
  }

  /** Started or about to, and not over. */
  get live(): boolean { return this.startsAt !== Infinity && !this.done && this.endsAt > this.owner.currentTime; }
  get due(): number { return this.done ? Infinity : this.endsAt; }

  end(): void {
    this.done = true;
    const e = new Event('ended');
    this.onended?.(e);
    this.dispatchEvent(e);
  }
}

export class FalseContext extends EventTarget {
  readonly sampleRate = 48_000;
  currentTime = 0;
  state: 'suspended' | 'running' | 'closed' = 'suspended';
  onstatechange: ((e: Event) => unknown) | null = null;
  readonly destination: FalseNode = new FalseNode(this, 'destination');
  readonly made: FalseSource[] = [];
  private readonly o: { refuseResume?: boolean };
  private closing = false;

  constructor(o: { refuseResume?: boolean }) {
    super();
    this.o = o;
  }

  createGain(): FalseGain { return new FalseGain(this, 'gain'); }
  createStereoPanner(): FalsePanner { return new FalsePanner(this, 'panner'); }
  createBiquadFilter(): FalseFilter { return new FalseFilter(this, 'filter'); }
  createConvolver(): FalseConvolver { return new FalseConvolver(this, 'convolver'); }
  createDynamicsCompressor(): FalseCompressor { return new FalseCompressor(this, 'compressor'); }
  createBuffer(channels: number, length: number, rate: number): FalseBuffer { return new FalseBuffer(channels, length, rate); }
  createBufferSource(): FalseSource {
    const s = new FalseSource(this, 'source');
    this.made.push(s);
    return s;
  }

  resume(): Promise<void> {
    if (this.closing) return Promise.reject(new DOMException('closed', 'InvalidStateError'));
    return this.o.refuseResume === true ? new Promise(() => {}) : this.become('running');
  }

  suspend(): Promise<void> {
    return this.closing ? Promise.reject(new DOMException('closed', 'InvalidStateError')) : this.become('suspended');
  }

  close(): Promise<void> {
    if (this.closing) return Promise.reject(new DOMException('closed', 'InvalidStateError'));
    this.closing = true;
    return this.become('closed');
  }

  private async become(state: FalseContext['state']): Promise<void> {
    await Promise.resolve();
    if (this.state === state || this.state === 'closed') return;
    this.state = state;
    const e = new Event('statechange');
    this.onstatechange?.(e);
    this.dispatchEvent(e);
  }
}

export function createFalseAudio(o: { refuseResume?: boolean } = {}): {
  context: AudioContext;
  /** Ends what ends in the span, in its order, each at its own time. */
  advance(seconds: number): void;
  /** Sources that sound or wait for their start: what a leak would leave. */
  sources(): number;
  /** The node's own gain, whatever feeds it. */
  gainAt(node: AudioNode, t: number): number;
} {
  const context = new FalseContext(o);
  return {
    context: context as unknown as AudioContext,
    advance(seconds) {
      const to = context.currentTime + seconds;
      while (context.state === 'running') {
        const next = context.made.reduce<FalseSource | null>((m, s) => (s.due < (m?.due ?? Infinity) ? s : m), null);
        if (next === null || next.due > to) break;
        context.currentTime = Math.max(context.currentTime, next.due);
        next.end();
      }
      if (context.state === 'running') context.currentTime = Math.max(context.currentTime, to);
    },
    sources: () => (context.state === 'closed' ? 0 : context.made.filter((s) => s.live).length),
    gainAt: (node, t) => (node as unknown as FalseGain).gain.at(t),
  };
}
