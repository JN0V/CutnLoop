import { beforeEach, describe, expect, it } from 'vitest';
import { useLooperStore, clampTempo, MIN_TEMPO, MAX_TEMPO } from '../looperStore';

describe('tempo kept between 60 and 200 BPM', () => {
  beforeEach(() => {
    useLooperStore.getState().setTempo(120);
  });

  it('ends at 90 BPM when 90 is typed through 9, as the field stores each keystroke', () => {
    useLooperStore.getState().setTempo(9);
    expect(useLooperStore.getState().tempo).toBe(60);
    useLooperStore.getState().setTempo(90);
    expect(useLooperStore.getState().tempo).toBe(90);
  });

  it('keeps the bounds themselves', () => {
    useLooperStore.getState().setTempo(60);
    expect(useLooperStore.getState().tempo).toBe(60);
    useLooperStore.getState().setTempo(200);
    expect(useLooperStore.getState().tempo).toBe(200);
  });

  it('keeps the current tempo when given a value that is not a number', () => {
    useLooperStore.getState().setTempo(NaN);
    expect(useLooperStore.getState().tempo).toBe(120);
  });

  it('clampTempo uses the 60 to 200 range', () => {
    expect(MIN_TEMPO).toBe(60);
    expect(MAX_TEMPO).toBe(200);
    expect(clampTempo(5)).toBe(60);
    expect(clampTempo(999)).toBe(200);
    expect(clampTempo(-5)).toBe(60);
    expect(clampTempo(90)).toBe(90);
  });
});
