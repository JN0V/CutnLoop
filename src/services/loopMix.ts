export interface LoopLayer {
  /** The loop's samples, one array per channel (one or two). */
  channels: Float32Array[];
  /** The pad's volume, 0..1. */
  volume: number;
}

/**
 * The left and right samples of the loop mix, as the Play button plays it:
 * the mix lasts as long as the longest loop, every loop starts at its
 * beginning, and every shorter loop repeats until that end and is cut there.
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
    for (let i = 0; i < length; i++) {
      const j = i % n;
      left[i] += l[j] * gain;
      right[i] += r[j] * gain;
    }
  }

  return [left, right];
}
