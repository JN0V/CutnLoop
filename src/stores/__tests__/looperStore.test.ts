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

// Recorded over a loop: the phase a pad keeps, where its recording
// began on the Loop Station's clock.
describe('pad phase kept by the looper store', () => {
  // Given fresh pads (clearAllPads, the store's own reset).
  beforeEach(() => {
    useLooperStore.getState().clearAllPads();
  });

  const padPhase = (id: number) =>
    useLooperStore.getState().pads.find((p) => p.id === id)?.phase;

  // Given fresh pads
  // When nothing is recorded, or a buffer is set with no phase
  // Then each pad's phase is 0.
  // Clauses: phase 0 on a fresh pad (fails while it is undefined);
  //   0 after setPadBuffer without a phase.
  it('gives each pad a phase of 0 at first', () => {
    expect(padPhase(0)).toBe(0);
    expect(padPhase(7)).toBe(0);

    useLooperStore.getState().setPadBuffer(1, {} as AudioBuffer);
    expect(padPhase(1)).toBe(0);
  });

  // Given pad 3 recorded over a loop, 1.5 s into it
  // When its buffer is set with setPadBuffer(3, buffer, 1.5)
  // Then pad 3's phase is 1.5, and pad 0's stays 0.
  // Clauses: the phase given is kept (1.5), on that pad only.
  it('keeps the phase given to setPadBuffer on that pad', () => {
    const buffer = {} as AudioBuffer;
    useLooperStore.getState().setPadBuffer(3, buffer, 1.5);

    expect(padPhase(3)).toBe(1.5);
    expect(useLooperStore.getState().pads[3].audioBuffer).toBe(buffer);
    expect(padPhase(0)).toBe(0);
  });

  // Given pad 3 with phase 1.5
  // When it is cleared (clearPad), or all pads are (clearAllPads)
  // Then its phase is back to 0.
  it('puts the phase back to 0 after clearPad and clearAllPads', () => {
    useLooperStore.getState().setPadBuffer(3, {} as AudioBuffer, 1.5);
    expect(padPhase(3)).toBe(1.5);
    useLooperStore.getState().clearPad(3);
    expect(padPhase(3)).toBe(0);

    useLooperStore.getState().setPadBuffer(2, {} as AudioBuffer, 2.25);
    expect(padPhase(2)).toBe(2.25);
    useLooperStore.getState().clearAllPads();
    expect(padPhase(2)).toBe(0);
  });
});
