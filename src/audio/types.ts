/** The shapes the sound's parts hand each other (SP8c1 spec §4.1, §5.3, §7.1). Seconds, dB and blocks. */
import type { PlaceId, SoundKey } from './keys';

export type Rate = 8000 | 12000 | 16000 | 24000 | 48000;

/** One sound of a key; `variant` counts from 0. */
export interface SoundRef { readonly key: SoundKey; readonly variant: number }

/**
 * Two channels for echoes, the abyss and `stereo` beds, else one. Blocks are at their final level; beds and loose sounds
 * take `level`.
 */
export interface MadeSound { readonly rate: Rate; readonly channels: readonly Float32Array[] }

/** A sound asked of the engine, which picks the variant, the pitch and ±2 dB. The asker fills the same object again. */
export interface SoundAsk {
  key: SoundKey;
  gainDb: number;
  delayS: number;
  /** The sound fades out there, in 30 ms; 0: whole. */
  cutS: number;
}

/** Random draws: a call gives [0, 1). */
export interface Rand {
  (): number;
  range(a: number, b: number): number;
  log(a: number, b: number): number;
  /** Both ends in. */
  int(a: number, b: number): number;
  chance(p: number): boolean;
  pick<T>(list: readonly T[]): T;
  fork(name: string): Rand;
}

export type Span = readonly [number, number];
export type At = (x: number, y: number, z: number) => number;

/** How a bed's level or colour moves while it plays. */
export type Movement =
  | { readonly kind: 'still' }
  /** `apart`: each side its own. */
  | { readonly kind: 'drift'; readonly hz: Span; readonly apart: boolean }
  /** One for all the layers. */
  | { readonly kind: 'press'; readonly hz: Span }
  /** `at`: this loop's colour, 0…1. */
  | { readonly kind: 'spell'; readonly part: 'wind' | 'horn'; readonly at: number }
  | { readonly kind: 'wave'; readonly part: 'surf' | 'foam' | 'wash'; readonly at: number };

/** A layer that plays on without a break. */
export interface BedSpec {
  readonly layer: string;
  readonly rate: Rate;
  /** The lap. */
  readonly seconds: number;
  /** Gain on the samples, before AMBIENCE_DB (SP8c1 spec §4.2). */
  readonly level: number;
  /** 0…1: of the two voices; 0 and not used with `stereo`. */
  readonly width: number;
  /** Both voices play both channels, and neither is panned. */
  readonly stereo?: true;
  readonly movement: Movement;
  /** dB, top to bottom. */
  readonly depth: number;
  readonly hop: boolean;
  /** Silent in taiga. */
  readonly warmNights?: true;
}

/** A layer of single sounds at random moments. */
export interface LooseSpec {
  readonly layer: string;
  readonly rate: Rate;
  readonly variants: number;
  readonly seconds: number;
  readonly stereo?: true;
  readonly perMinute: number;
  readonly minGap: number;
  readonly level: number;
  /** dB. */
  readonly vary: Span;
  /** −pan…pan. */
  readonly pan: number;
  /** 'place': tunnel and cave; null: in the samples. */
  readonly echo: { readonly to: 'air' | 'place'; readonly db: number } | null;
  readonly run: {
    readonly count: Span;
    readonly gap: Span;
    readonly fall: Span;
    readonly end?: { readonly layer: string; readonly variants: number; readonly seconds: number; readonly chance: number; readonly db: number };
  } | null;
}

export interface PlaceSpec { readonly place: PlaceId; readonly beds: readonly BedSpec[]; readonly loose: readonly LooseSpec[] }
export type PlaceTable = Readonly<Partial<Record<PlaceId, PlaceSpec>>>;

/** From the director to the engine, each frame: one object, filled again. */
export interface Scene {
  /** By UNITS: 0…1, with fade, roof, distance and the fixed −4 dB in it. */
  weight: Float32Array;
  /** By UNITS: 0 no, 1 ahead of need, 2 needed (for 0.5 s). */
  wanted: Uint8Array;
  /** 0…1, on the beds with `warmNights`. */
  warmNight: number;
  /** Sends, 0…1; 1 is 13 dB under the dry sound. */
  tunnel: number;
  cave: number;
}
