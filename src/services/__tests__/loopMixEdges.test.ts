import { describe, expect, it } from 'vitest';
import { mixLoops } from '../loopMix';

describe('mixLoops edges', () => {
  it('gives two empty channels for no loop', () => {
    const [left, right] = mixLoops([], 1);
    expect(left).toBeInstanceOf(Float32Array);
    expect(right).toBeInstanceOf(Float32Array);
    expect(left.length).toBe(0);
    expect(right.length).toBe(0);
  });

  it('repeats a short mono loop on both sides under a long stereo one', () => {
    const [left, right] = mixLoops(
      [
        { channels: [new Float32Array([1, 2])], volume: 1 },
        { channels: [new Float32Array([0, 0, 0, 0, 0]), new Float32Array([10, 10, 10, 10, 10])], volume: 1 },
      ],
      1,
    );
    expect(Array.from(left)).toEqual([1, 2, 1, 2, 1]);
    expect(Array.from(right)).toEqual([11, 12, 11, 12, 11]);
  });
});
