// A recorder returns a little less sound than the time it ran (1.98 s
// of a 2 s loop in Chromium). The loop keeps its length, so its end
// would be silent, heard at each turn. These fill that end with the
// sound recorded just before it, so a held note goes on to the turn.

/** How far past the gap to look for a lag that follows the sound's period: 20 ms (a 50 Hz note). */
const MAX_PERIOD_SECONDS = 0.02;
/** How much of the recording's end to compare when matching a lag: 20 ms. */
const WINDOW_SECONDS = 0.02;

/**
 * The lag, in samples, whose copy best continues the end of the
 * sound: one of `gap` to `gap` plus about a period, the one whose
 * samples before the end look most like the end itself, across all
 * channels. Never below 1, never above `filled`.
 */
export const continuationLag = (
  channels: Float32Array[],
  filled: number,
  gap: number,
  sampleRate: number,
): number => {
  const minLag = Math.max(1, Math.min(gap, filled));
  const maxLag = Math.max(minLag, Math.min(filled, gap + Math.ceil(sampleRate * MAX_PERIOD_SECONDS)));
  let best = minLag;
  let bestScore = -Infinity;
  for (let lag = minLag; lag <= maxLag; lag++) {
    const window = Math.min(filled - lag, Math.max(2, Math.round(sampleRate * WINDOW_SECONDS)));
    if (window <= 0) {
      if (bestScore === -Infinity) best = lag;
      continue;
    }
    let cross = 0;
    let energyEnd = 0;
    let energyLag = 0;
    for (const data of channels) {
      for (let i = filled - window; i < filled; i++) {
        const a = data[i];
        const b = data[i - lag];
        cross += a * b;
        energyEnd += a * a;
        energyLag += b * b;
      }
    }
    const energy = Math.sqrt(energyEnd * energyLag);
    const score = energy > 0 ? cross / energy : 0;
    if (score > bestScore + 1e-9) {
      best = lag;
      bestScore = score;
    }
  }
  return best;
};

/**
 * Fills `channels` from sample `filled` to their end with the sound
 * recorded before it, repeated at the lag that best follows its
 * period, the same lag on every channel. Nothing changes when the
 * recording already reaches the end, or holds nothing.
 */
export const fillLoopTail = (channels: Float32Array[], filled: number, sampleRate: number): void => {
  if (channels.length === 0) return;
  const length = channels[0].length;
  if (filled <= 0 || filled >= length) return;
  const gap = length - filled;
  const lag = continuationLag(channels, filled, gap, sampleRate);
  for (const data of channels) {
    for (let i = filled; i < length; i++) {
      data[i] = data[i - lag];
    }
  }
};
