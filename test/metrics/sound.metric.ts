import { expect } from 'vitest';
import { BLOCK_KEY, SOUND_SETS, variantsOf, type BlockAct } from '../../src/audio/keys';
import { STATE_SET, STATE_STEPS } from '../../src/audio/model/blockSounds';
import { AIR, REGISTRY } from '../../src/world/blocks/index';
import { metricTest } from '../harness/metric';

// The sounds' metrics (SP8c1 spec §8.3), the same on every tier. This file reaches nothing in `src/sim/`: a change there
// would select it.

/**
 * AU4, the sound under the feet: the share of the block states but air that have a sound, a step for those one can walk
 * on or climb, a break and a place for the others. A state without a set counts as silent.
 */
metricTest('AU4', ['value'], () => {
  const silent: string[] = [];
  let states = 0;
  for (let s = 0; s < REGISTRY.stateCount; s++) {
    if (s === AIR) continue;
    states++;
    const set = SOUND_SETS[STATE_SET[s]!];
    const acts: readonly BlockAct[] = STATE_STEPS[s] === 1 ? ['step'] : ['break', 'place'];
    if (set === undefined || !acts.every((act) => variantsOf(BLOCK_KEY[set][act]) > 0)) silent.push(`${REGISTRY.TYPE_NAMES[REGISTRY.STATE_TYPE[s]!]} (${s})`);
  }
  expect.soft(silent, 'states without a sound').toEqual([]);
  return { value: (states - silent.length) / states };
});
