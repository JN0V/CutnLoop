import { describe, expect, it } from 'vitest';
import { loopOffset, phaseOf } from '../loopClock';

// When a loop's own start (its position 0) next sounds, on the audio
// clock, for a source started at `now` from `offset` into a loop of
// `loopSeconds`: the time the caller of loopOffset would hear it.
const nextStartOf = (now: number, offset: number, loopSeconds: number) =>
  now + ((loopSeconds - offset) % loopSeconds);

// Where a time falls inside a loop that started at `zero`.
const positionIn = (time: number, zero: number, loopSeconds: number) =>
  (((time - zero) % loopSeconds) + loopSeconds) % loopSeconds;

describe('loop clock: a pad tapped while another plays', () => {
  // Second loop joins in time
  // Given pad 1 (a 2 s loop) playing for 0.72 s: the clock's zero is
  //   18.506 (when pad 1 started), now is 19.226.
  // When I tap pad 2 (an 8 s loop, recorded in silence, phase 0)
  // Then pad 2 sounds at once from 0.72 s into itself, and its first
  //   beat falls with pad 1's first beat from then on.
  // Clauses: 0.72 s played (now - zero); pad 2 is 8 s long; offset
  //   is 0.72 (toBeCloseTo 3 decimals), failing on 0 (today's start
  //   from the beginning) or on a wait for the bar; pad 2's own start
  //   next sounds where pad 1's start does (position 0 in pad 1);
  //   and asked again a full 8 s later it is still 0.72 (no drift).
  // Cheapest wrong change: returning 0 fails the first assertion;
  //   returning now - zero without the modulo passes 0.72 but fails
  //   the later tap.
  it('starts an 8 s loop 0.72 s into itself after 0.72 s of a 2 s loop', () => {
    const zero = 18.506;
    const now = 19.226;

    const offset = loopOffset(now, zero, 0, 8);

    expect(offset).toBeCloseTo(0.72, 3);
    expect(positionIn(nextStartOf(now, offset, 8), zero, 2)).toBeCloseTo(0, 3);
    expect(loopOffset(now + 8, zero, 0, 8)).toBeCloseTo(0.72, 3);
  });

  // Any moment
  // Given pad 1 (2 s) playing for 5.3 s: zero 0, now 5.3.
  // When I tap pad 2 (8 s, phase 0)
  // Then pad 2 starts 5.3 s into itself (and a 2 s loop asked at the
  //   same moment is 1.3 s into itself, where pad 1 is).
  // Clauses: 5.3 s after the zero; pad 2 is 8 s -> 5.3, failing if
  //   the offset is wrapped by pad 1's length (1.3) instead of pad
  //   2's own; a 2 s loop -> 1.3, failing if no modulo is taken.
  // Cheapest wrong change: wrapping by the shortest playing loop
  //   gives 1.3 for pad 2 and fails.
  it('starts an 8 s loop 5.3 s into itself after 5.3 s of a 2 s loop', () => {
    expect(loopOffset(5.3, 0, 0, 8)).toBeCloseTo(5.3, 3);
    expect(loopOffset(5.3, 0, 0, 2)).toBeCloseTo(1.3, 3);
  });

  // Stop and start again
  // Given pads 1 (2 s) and 2 (8 s) playing in time from zero 18.506,
  //   pad 2 stopped at 21.0 while pad 1 plays on (the zero is kept).
  // When I tap pad 2 again 3 s later, at 24.0
  // Then it comes back in time with pad 1: its offset is where it
  //   would be had it never stopped, and its start falls on pad 1's.
  // Clauses: same zero kept; tapped 3 s after the stop; offset is
  //   (24.0 - 18.506) mod 8 = 5.494, failing on 0 (restart from the
  //   top) or on the position it was stopped at (2.494); pad 2's
  //   start next falls at pad 1's position 0.
  // Cheapest wrong change: resuming where it stopped gives 2.494.
  it('brings a stopped 8 s loop back in time 3 s after its stop', () => {
    const zero = 18.506;
    const now = 24.0;

    const offset = loopOffset(now, zero, 0, 8);

    expect(offset).toBeCloseTo(5.494, 3);
    expect(positionIn(nextStartOf(now, offset, 8), zero, 2)).toBeCloseTo(0, 3);
  });
});

describe('loop clock: a pad recorded over a playing loop', () => {
  // Recorded over a loop
  // Given pad 1 (a 4 s loop here) playing from zero 10, and pad 3
  //   recorded over it, its recording starting at 13.5, 3.5 s into
  //   pad 1's loop; pad 1 later restarted with the zero at 40.
  // When I tap pad 3 at 41, while pad 1 plays
  // Then pad 3's first note falls 3.5 s into pad 1's loop, where it
  //   was played.
  // Clauses: phase 3.5 (phaseOf), failing if a recording over a loop
  //   gets 0 or the raw clock time; a recording begun in a later
  //   cycle of pad 1 (at 21.5, 11.5 s after the zero) is also 3.5 s
  //   into the loop, failing if the phase is not wrapped (11.5);
  //   offset 1.5 at 41 (failing on 0 or on a negative
  //   41 - 40 - 3.5 = -2.5 not wrapped); pad 3's start next sounds
  //   at pad 1's position 3.5.
  // Cheapest wrong change: ignoring the phase gives offset 1.0 and
  //   fails toBeCloseTo(1.5); phaseOf without the modulo gives 11.5
  //   for the later cycle and fails.
  it('places a loop recorded 3.5 s into a 4 s loop back at 3.5 s', () => {
    const phase = phaseOf(13.5, 10, 4);
    expect(phase).toBeCloseTo(3.5, 3);
    expect(phaseOf(21.5, 10, 4)).toBeCloseTo(3.5, 3);

    const offset = loopOffset(41, 40, phase, 4);

    expect(offset).toBeCloseTo(1.5, 3);
    expect(positionIn(nextStartOf(41, offset, 4), 40, 4)).toBeCloseTo(3.5, 3);
  });

  // Recorded over a loop, with the scenario's own numbers
  // Given pad 1 (2 s) playing from zero 10, pad 3 (2 s) recorded
  //   with its recording starting at 11.5, 1.5 s into pad 1's loop.
  // When I later tap pad 3 at 20.2 while pad 1 plays
  // Then pad 3's first note falls 1.5 s into pad 1's loop.
  // Clauses: phase 1.5; a recording begun in a later cycle (at 21.5,
  //   11.5 s after the zero) is also 1.5, failing if the phase is
  //   not wrapped (11.5); offset (20.2 - 10 - 1.5) mod 2 = 0.7;
  //   pad 3's start next sounds at pad 1's position 1.5, failing if
  //   the phase is dropped (it would fall at 0).
  // Cheapest wrong change: phase kept but subtracted with the wrong
  //   sign gives offset 1.7... wait: (10.2 + 1.5) mod 2 = 1.7, fails.
  it('places a loop recorded 1.5 s into a 2 s loop back at 1.5 s', () => {
    const phase = phaseOf(11.5, 10, 2);
    expect(phase).toBeCloseTo(1.5, 3);
    expect(phaseOf(21.5, 10, 2)).toBeCloseTo(1.5, 3);

    const offset = loopOffset(20.2, 10, phase, 2);

    expect(offset).toBeCloseTo(0.7, 3);
    expect(positionIn(nextStartOf(20.2, offset, 2), 10, 2)).toBeCloseTo(1.5, 3);
  });

  // Recorded over a loop: a recording begun in silence
  // Given no loop playing (zero forgotten: null)
  // When a recording starts at 13.5 in a 4 s loop
  // Then its phase is 0.
  // Clauses: zero null -> 0, failing if 13.5 mod 4 = 1.5 is taken.
  it('gives a recording begun in silence a phase of 0', () => {
    expect(phaseOf(13.5, null, 4)).toBe(0);
  });
});

describe('loop clock: bounds of the offset', () => {
  // Second loop joins in time / Any moment: a loop length of 0
  // Given a loop length of 0
  // When an offset is asked
  // Then it is 0 (never NaN from a modulo by 0).
  it('gives an offset of 0 for a loop length of 0', () => {
    expect(loopOffset(19.226, 18.506, 0, 0)).toBe(0);
  });

  // Any moment: whatever the moment, the offset is a position in the
  // loop: never negative, always below the loop length.
  // Clauses: times before and after the zero, phases above the
  //   elapsed time (a negative difference), several lengths; each
  //   offset >= 0 and < length, failing on JavaScript's signed %.
  it('keeps every offset at or above 0 and below the loop length', () => {
    const cases: Array<[number, number, number, number]> = [
      [41, 40, 3.5, 4],
      [10, 10, 1.9, 2],
      [5, 12, 0, 8],
      [100.25, 0.5, 7.75, 8],
      [16, 0, 0, 4],
    ];
    for (const [now, zero, phase, loopSeconds] of cases) {
      const offset = loopOffset(now, zero, phase, loopSeconds);
      expect(offset).toBeGreaterThanOrEqual(0);
      expect(offset).toBeLessThan(loopSeconds);
    }
  });
});
