import { beforeEach, describe, expect, it } from 'vitest';
import { useMixerStore } from '../mixerStore';

// A track as the mixer page adds it: a file, then its duration once
// decoded (and its start, when moved on the timeline), both through
// updateTrack, as MixerPage does.
function addTrack(name: string, duration: number, startOffset = 0): string {
  const file = Object.assign(new Blob(['x'], { type: 'audio/mpeg' }), { name }) as File;
  useMixerStore.getState().addTrack(file);
  const tracks = useMixerStore.getState().tracks;
  const id = tracks[tracks.length - 1].id;
  useMixerStore.getState().updateTrack(id, { duration });
  if (startOffset !== 0) {
    useMixerStore.getState().updateTrack(id, { startOffset });
  }
  return id;
}

// The length of the mix (totalDuration) after a track is removed.
describe('mix length when a track is removed', () => {
  beforeEach(() => {
    useMixerStore.getState().clearTracks();
  });

  // Longest removed
  // Given a 10 s track and a 180 s track
  // When I remove the 180 s track
  // Then the mix is 10 s long.
  // Clauses: two tracks of 10 s and 180 s (setup; the 180 s length is
  // checked before removal); the 180 s one removed (only the 10 s
  // track remains); the mix is 10 s (totalDuration toBe 10).
  // Cheapest wrong change: resetting to 0 on removal fails toBe(10).
  it('shortens the mix to the remaining track when the longest is removed', () => {
    addTrack('short.mp3', 10);
    const long = addTrack('long.mp3', 180);
    expect(useMixerStore.getState().totalDuration).toBe(180);

    useMixerStore.getState().removeTrack(long);

    expect(useMixerStore.getState().totalDuration).toBe(10);
    expect(useMixerStore.getState().tracks.map((t) => t.duration)).toEqual([10]);
  });

  // Shortest removed (kept as today)
  // Given a 10 s track and a 180 s track
  // When I remove the 10 s track
  // Then the mix is still 180 s long.
  // Clauses: the 10 s one removed; the mix stays 180 s (toBe 180).
  // Cheapest wrong change: resetting to 0 on removal fails toBe(180).
  it('keeps the mix as long as the longest track when a shorter one is removed', () => {
    const short = addTrack('short.mp3', 10);
    addTrack('long.mp3', 180);

    useMixerStore.getState().removeTrack(short);

    expect(useMixerStore.getState().totalDuration).toBe(180);
    expect(useMixerStore.getState().tracks.map((t) => t.duration)).toEqual([180]);
  });

  // Last removed
  // Given one track
  // When I remove it
  // Then the mix is 0 s long.
  // Clauses: one track of 30 s (setup, checked at 30); removed (no
  // track left); the mix is 0 s (totalDuration toBe 0).
  // Cheapest wrong change: keeping the old length fails toBe(0).
  it('makes the mix 0 s long when the last track is removed', () => {
    const only = addTrack('only.mp3', 30);
    expect(useMixerStore.getState().totalDuration).toBe(30);

    useMixerStore.getState().removeTrack(only);

    expect(useMixerStore.getState().totalDuration).toBe(0);
    expect(useMixerStore.getState().tracks).toEqual([]);
  });

  // Late start
  // Given a 10 s track starting at 5 s and a 180 s track
  // When I remove the 180 s track
  // Then the mix is 15 s long.
  // Clauses: the 10 s track starts at 5 s (setup via updateTrack);
  // the 180 s one removed; the mix is start + length = 15 s (toBe 15),
  // which fails if the start offset is ignored (10) or the old
  // length is kept (180).
  it('counts the start of the remaining track in the mix length', () => {
    addTrack('late.mp3', 10, 5);
    const long = addTrack('long.mp3', 180);

    useMixerStore.getState().removeTrack(long);

    expect(useMixerStore.getState().totalDuration).toBe(15);
  });
});
