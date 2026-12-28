export interface LoopLayer {
  /** The loop's samples, one array per channel (one or two). */
  channels: Float32Array[];
  /** The pad's volume, 0..1. */
  volume: number;
  /**
   * Where the loop's first sample falls in the mix, in samples from its
   * start, which is where Play starts: the pad's phase less the phase of
   * the loop Play starts first, as Play places it. 0 (the default) starts
   * the loop at the mix's first sample; a negative value, or the loop's
   * end before it, wraps round, as it loops.
   */
  startSample?: number;
}

/**
 * The left and right samples of the loop mix, as the Play button plays it:
 * the mix's first sample is the first sample Play sounds, and the mix lasts
 * as long as the longest loop; each loop's first sample falls at its
 * `startSample` counted from there (0, the mix's start, by default), the
 * loop wrapped round so it fills the mix, and
 * every shorter loop repeats until that end and is cut there.
 * Each loop is scaled by its volume times the master volume; a loop with
 * one channel feeds both sides.
 */
export function mixLoops(layers: LoopLayer[], masterVolume: number): [Float32Array, Float32Array] {
  let length = 0;
  for (const layer of layers) {
    const n = layer.channels[0]?.length ?? 0;
    if (n > length) length = n;
  }

  const left = new Float32Array(length);
  const right = new Float32Array(length);

  for (const layer of layers) {
    const l = layer.channels[0];
    if (!l || l.length === 0) continue;
    const r = layer.channels[1] ?? l;
    const gain = layer.volume * masterVolume;
    const n = l.length;
    const start = Number.isFinite(layer.startSample) ? Math.round(layer.startSample!) : 0;
    // The loop's position at the mix's first sample, in [0, n).
    const first = (((-start) % n) + n) % n;
    for (let i = 0; i < length; i++) {
      const j = (first + i) % n;
      left[i] += l[j] * gain;
      right[i] += r[j] * gain;
    }
  }

  return [left, right];
}
