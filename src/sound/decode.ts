/** A file of the user's, read by the browser (SP8c1 spec §7.3: compare with a file). */
import type { MadeSound } from '../audio/types';

const RATE = 48_000;

/** 48,000 Hz, one or two channels; rejects what it cannot read. `bytes` is the browser's from then on. */
export async function decodeFile(bytes: ArrayBuffer): Promise<MadeSound> {
  const buffer = await new OfflineAudioContext(1, 1, RATE).decodeAudioData(bytes), n = buffer.numberOfChannels;
  if (n > 2) throw new RangeError(`${n} channels, and only one or two can be compared`);
  return { rate: RATE, channels: Array.from({ length: n }, (_, c) => buffer.getChannelData(c)) };
}
