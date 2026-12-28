import { describe, expect, it } from 'vitest';
import { mixLoops } from '../loopMix';

const arr = (...v: number[]) => Float32Array.from(v);

describe('loop mix: a loop placed at its phase, as on Play', () => {
  it('starts a loop at its startSample, its end wrapped before it', () => {
    const [left] = mixLoops(
      [
        { channels: [arr(0, 0, 0, 0, 0, 0)], volume: 1 },
        { channels: [arr(1, 2, 3, 4, 5, 6)], volume: 1, startSample: 2 },
      ],
      1,
    );
    expect(Array.from(left)).toEqual([5, 6, 1, 2, 3, 4]);
  });

  it('wraps a shorter loop with a phase as it repeats', () => {
    const [left, right] = mixLoops(
      [
        { channels: [arr(0, 0, 0, 0, 0, 0, 0, 0)], volume: 1 },
        { channels: [arr(1, 2, 3), arr(11, 12, 13)], volume: 1, startSample: 4 },
      ],
      1,
    );
    // Position at sample i is (i - 4) mod 3.
    expect(Array.from(left)).toEqual([3, 1, 2, 3, 1, 2, 3, 1]);
    expect(Array.from(right)).toEqual([13, 11, 12, 13, 11, 12, 13, 11]);
  });

  it('keeps a loop with no startSample, or 0, at the mix start', () => {
    const [a] = mixLoops([{ channels: [arr(1, 2, 3)], volume: 1 }], 1);
    const [b] = mixLoops([{ channels: [arr(1, 2, 3)], volume: 1, startSample: 0 }], 1);
    expect(Array.from(a)).toEqual([1, 2, 3]);
    expect(Array.from(b)).toEqual([1, 2, 3]);
  });
});
