import { describe, expect, it } from 'vitest';
import { applyGainPoints, trackGainPoints } from '../fades';

function recorder() {
  const calls: [string, number, number][] = [];
  return {
    calls,
    setValueAtTime(value: number, time: number) {
      calls.push(['set', value, time]);
    },
    linearRampToValueAtTime(value: number, time: number) {
      calls.push(['ramp', value, time]);
    },
  };
}

describe('applyGainPoints', () => {
  it('sets the first point at its own time, then ramps to each next one', () => {
    const param = recorder();
    applyGainPoints(param, trackGainPoints({ volume: 0.5, startOffset: 2, duration: 10, fadeIn: 2, fadeOut: 3 }));
    expect(param.calls).toEqual([
      ['set', 0, 2],
      ['ramp', 0.5, 4],
      ['ramp', 0.5, 9],
      ['ramp', 0, 12],
    ]);
  });

  it('holds the volume when there is no fade', () => {
    const param = recorder();
    applyGainPoints(param, trackGainPoints({ volume: 0.7, startOffset: 3, duration: 10, fadeIn: 0, fadeOut: 0 }));
    expect(param.calls).toEqual([['set', 0.7, 3]]);
  });
});
