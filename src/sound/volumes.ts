/** The kinds of volume, and what a slider is worth (SP8c1 spec §4.2, §7.2). The Audio tab and the engine read this one table. */
export const VOLUME_KINDS = [
  { id: 'master', label: 'Master', hint: '', start: 100 },
  { id: 'effects', label: 'Effects', hint: 'Blocks, steps and water', start: 100 },
  { id: 'ambience', label: 'Ambience', hint: '', start: 50 },
] as const;

export type VolumeKind = (typeof VOLUME_KINDS)[number]['id'];
/** 0 to 100 each. */
export type Volumes = Readonly<Record<VolumeKind, number>>;

/** A slider counts squared, as the ear hears it. */
export function volumeGain(v: number): number {
  return (v / 100) ** 2;
}

/** What takes the places to the game, at Ambience 50; the bus is 12 dB higher at 100. */
export const AMBIENCE_DB = -19.5;

/** dB to a factor. */
export function dbGain(db: number): number {
  return 10 ** (db / 20);
}

/** Each kind's bus gain. */
export const BUS_GAIN: Readonly<Record<VolumeKind, (v: number) => number>> = {
  master: volumeGain,
  effects: volumeGain,
  ambience: (v) => dbGain(AMBIENCE_DB) * volumeGain(v) / volumeGain(50),
};
