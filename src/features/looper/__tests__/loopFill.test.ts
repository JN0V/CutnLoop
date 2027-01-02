import { describe, expect, it } from 'vitest';
import { continuationLag, fillLoopTail } from '../loopFill';

const SR = 48000;

// A sine of `hz`, `filled` samples of it, in a buffer of `length`.
const sine = (hz: number, filled: number, length: number) => {
  const data = new Float32Array(length);
  for (let i = 0; i < filled; i++) data[i] = Math.sin((2 * Math.PI * hz * i) / SR);
  return data;
};

describe('fillLoopTail', () => {
  it('continues a held 440 Hz note through a 20 ms gap, in step with its period', () => {
    const length = 2 * SR;
    const filled = Math.floor(1.98 * SR);
    const data = sine(440, filled, length);

    fillLoopTail([data], filled, SR);

    // No silence left at the end.
    let quietRun = 0;
    let longestQuiet = 0;
    for (let i = filled - 100; i < length; i++) {
      quietRun = Math.abs(data[i]) < 0.05 ? quietRun + 1 : 0;
      longestQuiet = Math.max(longestQuiet, quietRun);
    }
    // A sine passes near zero for a few samples at each crossing, never for long.
    expect(longestQuiet).toBeLessThan(10);
    // The filled part follows the note closely: no jump at the join.
    const ideal = sine(440, length, length);
    let worst = 0;
    for (let i = filled; i < length; i++) worst = Math.max(worst, Math.abs(data[i] - ideal[i]));
    expect(worst).toBeLessThan(0.1);
  });

  it('fills every channel with the same lag', () => {
    const left = Float32Array.from([1, 2, 3, 4, 5, 6, 0, 0]);
    const right = Float32Array.from([-1, -2, -3, -4, -5, -6, 0, 0]);

    fillLoopTail([left, right], 6, 100);

    // Whatever lag was chosen, the right side mirrors the left.
    expect(Array.from(right.subarray(6))).toEqual(Array.from(left.subarray(6)).map((v) => -v));
    expect(left[6]).not.toBe(0);
    expect(left[7]).not.toBe(0);
  });

  it('fills a gap longer than what was recorded by repeating it', () => {
    const data = Float32Array.from([0.5, -0.5, 0, 0, 0, 0, 0]);

    fillLoopTail([data], 2, 100);

    expect(Array.from(data)).toEqual([0.5, -0.5, 0.5, -0.5, 0.5, -0.5, 0.5]);
  });

  it('leaves a full recording, or an empty one, as it is', () => {
    const full = Float32Array.from([1, 2, 3]);
    fillLoopTail([full], 3, 100);
    expect(Array.from(full)).toEqual([1, 2, 3]);

    const empty = new Float32Array(4);
    fillLoopTail([empty], 0, 100);
    expect(Array.from(empty)).toEqual([0, 0, 0, 0]);
  });
});

describe('continuationLag', () => {
  it('picks a lag in step with an alternating note', () => {
    const data = Float32Array.from({ length: 20 }, (_, i) => (i % 2 === 0 ? 0.5 : -0.5));
    expect(continuationLag([data], 20, 3, 100) % 2).toBe(0);
  });
});
