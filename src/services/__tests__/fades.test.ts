import { describe, expect, it } from 'vitest';

type Point = { time: number; gain: number };
type TrackFades = {
  volume: number;
  startOffset: number;
  duration: number;
  fadeIn: number;
  fadeOut: number;
};

// The gain points the export applies to a track. Once the change exists,
// they come from trackGainPoints in src/services/fades.ts. Before that, the
// file is missing, and the export does what doExport in MixerPage.tsx does
// today: it sets the gain to the track's volume and nothing else, so the
// track plays at one steady level from its start. So, on the code as it is,
// each test fails on its own Then, not on a missing import.
async function exportGainPoints(track: TrackFades): Promise<Point[]> {
  const mod: { trackGainPoints?: (t: TrackFades) => Point[] } = await import('../fades').catch(() => ({}));
  if (typeof mod.trackGainPoints === 'function') return mod.trackGainPoints(track);
  return [{ time: track.startOffset, gain: track.volume }];
}

// The gain at a time of the mix, read from the points the way the track's
// gain follows them: before the first point, the first point's gain
// (setValueAtTime); between two points, a straight line
// (linearRampToValueAtTime); after the last point, the last point's gain.
function gainAt(points: Point[], t: number): number {
  expect(points.length).toBeGreaterThan(0);
  if (t <= points[0].time) return points[0].gain;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    if (t <= b.time) {
      if (b.time === a.time) return b.gain;
      return a.gain + ((b.gain - a.gain) * (t - a.time)) / (b.time - a.time);
    }
  }
  return points[points.length - 1].gain;
}

describe('track gain points of the exported mix', () => {
  // Fades in the file
  // Given one 10 s track of steady level with Fade in 4 s and Fade out 4 s
  // (volume 1, starting at 0 s)
  // When its gain points for the export are computed
  // Then the gain is 0 at 0 s, 1 from 4 s to 6 s, and 0 at 10 s.
  // Clauses: silent at 0 s (gain at 0 s is 0); full at 4 s, 5 s and 6 s
  // (gain 1 at each, so the fade in ends at 4 s and the fade out starts at
  // 6 s, not earlier); silent at 10 s (gain 0 at 10 s). The cheapest wrong
  // change, a single point (0, volume) as today, fails the first assertion.
  it('fades in over 4 s and out over the last 4 s of a 10 s track', async () => {
    const points = await exportGainPoints({ volume: 1, startOffset: 0, duration: 10, fadeIn: 4, fadeOut: 4 });
    expect(gainAt(points, 0)).toBeCloseTo(0, 6);
    expect(gainAt(points, 4)).toBeCloseTo(1, 6);
    expect(gainAt(points, 5)).toBeCloseTo(1, 6);
    expect(gainAt(points, 6)).toBeCloseTo(1, 6);
    expect(gainAt(points, 10)).toBeCloseTo(0, 6);
  });

  // Late start
  // Given a 10 s track that starts at 2 s with Fade in 2 s and volume 0.5
  // When its gain points for the export are computed
  // Then the gain is 0 until 2 s and reaches 0.5 at 4 s.
  // Clauses: silent until 2 s (gain 0 at 0 s, 1 s and 2 s, so the fade is
  // placed at the track's start, not at 0 s of the mix); half level at 4 s
  // (gain 0.5, the track's volume, not 1). A fade placed at 0 s fails at
  // 2 s. A fade up to 1 fails at 4 s.
  it('starts the fade in at the track start and ramps to its volume', async () => {
    const points = await exportGainPoints({ volume: 0.5, startOffset: 2, duration: 10, fadeIn: 2, fadeOut: 0 });
    expect(gainAt(points, 0)).toBeCloseTo(0, 6);
    expect(gainAt(points, 1)).toBeCloseTo(0, 6);
    expect(gainAt(points, 2)).toBeCloseTo(0, 6);
    expect(gainAt(points, 4)).toBeCloseTo(0.5, 6);
  });

  // Fades longer than the track
  // Given a 10 s track with 8 in both fade fields (volume 1, start 0 s)
  // When its gain points for the export are computed
  // Then each fade lasts 5 s: up from 0 at 0 s to 1 at 5 s, then down to 0
  // at 10 s.
  // Clauses: 0 at 0 s; the fade in lasts exactly 5 s (gain 0.5 at 2.5 s and
  // 0.9 at 4.5 s, which neither a 4.5 s nor an 8 s fade gives); full at
  // 5 s; the fade out lasts exactly 5 s (gain 0.9 at 5.5 s and 0.5 at
  // 7.5 s); 0 at 10 s. A cap of 4.5 s gives 0.556 at 2.5 s. Uncapped fades
  // give 0.3125 at 2.5 s.
  it('caps each fade at half the track', async () => {
    const points = await exportGainPoints({ volume: 1, startOffset: 0, duration: 10, fadeIn: 8, fadeOut: 8 });
    expect(gainAt(points, 0)).toBeCloseTo(0, 6);
    expect(gainAt(points, 2.5)).toBeCloseTo(0.5, 6);
    expect(gainAt(points, 4.5)).toBeCloseTo(0.9, 6);
    expect(gainAt(points, 5)).toBeCloseTo(1, 6);
    expect(gainAt(points, 5.5)).toBeCloseTo(0.9, 6);
    expect(gainAt(points, 7.5)).toBeCloseTo(0.5, 6);
    expect(gainAt(points, 10)).toBeCloseTo(0, 6);
  });

  // No fade
  // Given a 10 s track starting at 3 s, volume 0.7, both fades at 0
  // When its gain points for the export are computed
  // Then its gain is a steady 0.7 from start to end, as today.
  // Clauses: gain 0.7 before the track, at its start, in its middle and at
  // its end (0 s, 3 s, 8 s and 13 s), with no fade of either kind. A fade
  // added anyway fails at 3 s or at 13 s.
  it('keeps the gain steady at the volume with no fade', async () => {
    const points = await exportGainPoints({ volume: 0.7, startOffset: 3, duration: 10, fadeIn: 0, fadeOut: 0 });
    for (const t of [0, 3, 8, 13]) {
      expect(gainAt(points, t)).toBeCloseTo(0.7, 6);
    }
  });
});
