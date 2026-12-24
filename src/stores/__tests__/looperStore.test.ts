import { beforeEach, describe, expect, it } from 'vitest';
import { useLooperStore } from '../looperStore';

// The tempo the looper keeps (its tempo state) after a tempo is
// entered through setTempo, which the tempo field calls.
describe('tempo entered outside 60 to 200 BPM', () => {
  // Given a tempo of 120 BPM: set through the store's own setter,
  // and checked, so each test starts from it.
  beforeEach(() => {
    useLooperStore.getState().setTempo(120);
    expect(useLooperStore.getState().tempo).toBe(120);
  });

  // Too slow
  // Given a tempo of 120 BPM
  // When I enter 5
  // Then the tempo used is 60 BPM.
  // Clauses: starts at 120 (beforeEach); 5 entered (setTempo(5));
  // the tempo kept is 60 (toBe 60), failing if 5 is kept, if the
  // old 120 is kept, or if it is clamped to another bound.
  // Cheapest wrong change: ignoring values out of range keeps 120
  // and fails toBe(60).
  it('raises a tempo of 5 BPM to 60 BPM', () => {
    useLooperStore.getState().setTempo(5);

    expect(useLooperStore.getState().tempo).toBe(60);
  });

  // Too fast
  // Given a tempo of 120 BPM
  // When I enter 999
  // Then the tempo used is 200 BPM.
  // Clauses: starts at 120 (beforeEach); 999 entered; the tempo
  // kept is 200 (toBe 200), failing if 999 or 120 is kept.
  // Cheapest wrong change: a lower bound alone keeps 999 and fails.
  it('lowers a tempo of 999 BPM to 200 BPM', () => {
    useLooperStore.getState().setTempo(999);

    expect(useLooperStore.getState().tempo).toBe(200);
  });

  // Negative
  // Given a tempo of 120 BPM
  // When I enter -5
  // Then the tempo used is 60 BPM.
  // Clauses: starts at 120 (beforeEach); -5 entered; the tempo
  // kept is 60 (toBe 60), failing if -5, 5 (absolute value) or
  // 120 is kept.
  // Cheapest wrong change: taking the absolute value gives 5 and
  // fails toBe(60).
  it('raises a negative tempo of -5 BPM to 60 BPM', () => {
    useLooperStore.getState().setTempo(-5);

    expect(useLooperStore.getState().tempo).toBe(60);
  });

  // In range (kept as today)
  // Given a tempo of 120 BPM
  // When I enter 90
  // Then the tempo used is 90 BPM.
  // Clauses: starts at 120 (beforeEach); 90 entered; the tempo
  // kept is 90 (toBe 90), failing if a clamp pushes it to a bound
  // or the old 120 is kept.
  // Cheapest wrong change: clamping every value to 200 or 60 fails.
  it('keeps a tempo of 90 BPM as entered', () => {
    useLooperStore.getState().setTempo(90);

    expect(useLooperStore.getState().tempo).toBe(90);
  });
});
