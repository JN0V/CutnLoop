export interface TrackGainInput {
  volume: number;
  startOffset: number;
  duration: number;
  fadeIn: number;
  fadeOut: number;
}

export interface GainPoint {
  time: number;
  gain: number;
}

/**
 * The gain of a mixer track over the mix, as points in seconds of the mix
 * joined by straight lines. Before the first point the gain is the first
 * point's; after the last point, the last point's.
 *
 * Each fade is capped at half the track's duration, so the two never cross.
 */
export function trackGainPoints(track: TrackGainInput): GainPoint[] {
  const { volume, startOffset } = track;
  const duration = Math.max(0, track.duration || 0);
  const half = duration / 2;
  const fadeIn = Math.min(Math.max(0, track.fadeIn || 0), half);
  const fadeOut = Math.min(Math.max(0, track.fadeOut || 0), half);
  const end = startOffset + duration;

  const points: GainPoint[] = [{ time: startOffset, gain: fadeIn > 0 ? 0 : volume }];
  if (fadeIn > 0) {
    points.push({ time: startOffset + fadeIn, gain: volume });
  }
  if (fadeOut > 0) {
    const fadeOutStart = end - fadeOut;
    if (fadeOutStart > points[points.length - 1].time) {
      points.push({ time: fadeOutStart, gain: volume });
    }
    points.push({ time: end, gain: 0 });
  }
  return points;
}

/** The part of an AudioParam the gain points are scheduled on. */
export interface GainParam {
  setValueAtTime(value: number, time: number): unknown;
  linearRampToValueAtTime(value: number, time: number): unknown;
}

/**
 * Schedules the points on a gain: the first one set at its own time (a ramp
 * starts from the previous event's time, so setting it at 0 would start the
 * fade in at 0 s of the mix), the next ones reached by straight ramps.
 */
export function applyGainPoints(param: GainParam, points: GainPoint[]): void {
  if (points.length === 0) return;
  param.setValueAtTime(points[0].gain, Math.max(0, points[0].time));
  for (const point of points.slice(1)) {
    param.linearRampToValueAtTime(point.gain, point.time);
  }
}
