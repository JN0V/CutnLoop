import { describe, expect, it } from 'vitest';

type Layer = { channels: Float32Array[]; volume: number };

// The left and right samples of the exported loop mix. Once the change
// exists, they come from mixLoops in src/services/loopMix.ts. Before that,
// the file is missing, and the mix is what doExport in LooperPage.tsx
// renders today: a file as long as the longest loop, each loop started
// once at 0 s with no repeat, at its volume times the master volume, a
// one-channel loop fed to both sides. So, on the code as it is, the
// repeat tests fail on their own Then, and the "as today" guards pass.
async function exportMix(layers: Layer[], masterVolume: number): Promise<[Float32Array, Float32Array]> {
  const mod: { mixLoops?: (l: Layer[], m: number) => [Float32Array, Float32Array] } = await import(
    '../loopMix'
  ).catch(() => ({}));
  if (typeof mod.mixLoops === 'function') return mod.mixLoops(layers, masterVolume);
  const length = layers.length === 0 ? 0 : Math.max(...layers.map((l) => l.channels[0].length));
  const left = new Float32Array(length);
  const right = new Float32Array(length);
  for (const layer of layers) {
    const l = layer.channels[0];
    const r = layer.channels[1] ?? layer.channels[0];
    const gain = layer.volume * masterVolume;
    for (let i = 0; i < l.length; i++) {
      left[i] += l[i] * gain;
      right[i] += r[i] * gain;
    }
  }
  return [left, right];
}

function closeTo(actual: Float32Array, expected: number[]) {
  expect(actual.length).toBe(expected.length);
  expected.forEach((v, i) => expect(actual[i]).toBeCloseTo(v, 6));
}

describe('loop mix of the export', () => {
  // Short loop repeats
  // Given a 2-sample loop [1, 2] at volume 1 (pad 1) and an 8-sample loop
  // of zeros (pad 2) with its volume at 0, master 1
  // When the mix is computed for the export
  // Then it lasts 8 samples and pad 1 is heard during all of them:
  // 1, 2, 1, 2, 1, 2, 1, 2 on the left and on the right.
  // Clauses: length of the longest loop, even though that pad is silent
  // at volume 0 (8, checked by closeTo's length; a mix that skips silent
  // layers when taking the length gives 2 and fails); the short loop
  // repeats until the end (samples 2..7, zero today); it starts at its
  // beginning (sample 0 is 1); both sides (left and right each checked).
  // Cheapest wrong change, playing it once as today, fails at sample 2.
  it('repeats a short loop until the end of the longest one', async () => {
    const [left, right] = await exportMix(
      [
        { channels: [new Float32Array([1, 2]), new Float32Array([1, 2])], volume: 1 },
        { channels: [new Float32Array(8), new Float32Array(8)], volume: 0 },
      ],
      1,
    );
    closeTo(left, [1, 2, 1, 2, 1, 2, 1, 2]);
    closeTo(right, [1, 2, 1, 2, 1, 2, 1, 2]);
  });

  // Not a multiple
  // Given a 3-sample loop [1, 2, 3] and an 8-sample loop of zeros
  // When the mix is computed for the export
  // Then it lasts 8 samples: the short loop twice, then its first 2
  // samples: 1, 2, 3, 1, 2, 3, 1, 2.
  // Clauses: length 8 (not 9, not padded to a whole repeat); the loop
  // restarts at its beginning each time; cut at the end (last two are
  // 1, 2). A mix lengthened to a whole number of repeats fails on length.
  it('cuts a loop that is not a multiple of the longest at its end', async () => {
    const [left, right] = await exportMix(
      [
        { channels: [new Float32Array([1, 2, 3]), new Float32Array([1, 2, 3])], volume: 1 },
        { channels: [new Float32Array(8), new Float32Array(8)], volume: 1 },
      ],
      1,
    );
    closeTo(left, [1, 2, 3, 1, 2, 3, 1, 2]);
    closeTo(right, [1, 2, 3, 1, 2, 3, 1, 2]);
  });

  // Volumes kept
  // Given a pad at volume 0.5 and the master at 0.5
  // When the mix is computed for the export
  // Then each sample of that pad is at a quarter of its level, as today.
  // Clauses: pad volume applied and master applied, multiplied (0.25,
  // not 0.5 nor 1); on each side with its own samples. Dropping either
  // volume gives 0.5 and fails.
  it('scales a pad by its volume times the master volume', async () => {
    const [left, right] = await exportMix(
      [{ channels: [new Float32Array([0.8, -0.4]), new Float32Array([0.4, 1])], volume: 0.5 }],
      0.5,
    );
    closeTo(left, [0.2, -0.1]);
    closeTo(right, [0.1, 0.25]);
  });

  // One loop
  // Given a single 4-sample loop, distinct on left and right
  // When the mix is computed for the export
  // Then it is that loop once, 4 samples, as today.
  // Clauses: length 4; each sample as it is; left stays left and right
  // stays right. A swap of sides or a doubled length fails.
  it('gives a single loop back as it is', async () => {
    const [left, right] = await exportMix(
      [{ channels: [new Float32Array([0.1, 0.2, 0.3, 0.4]), new Float32Array([-0.1, -0.2, -0.3, -0.4])], volume: 1 }],
      1,
    );
    closeTo(left, [0.1, 0.2, 0.3, 0.4]);
    closeTo(right, [-0.1, -0.2, -0.3, -0.4]);
  });

  // Mono loop
  // Given a loop recorded on one channel
  // When the mix is computed for the export
  // Then it is heard on the left and on the right, as today.
  // Clauses: the left holds the loop; the right holds the same samples
  // (not silence). A mono loop fed to the left only fails on the right.
  it('feeds a one-channel loop to both sides', async () => {
    const [left, right] = await exportMix([{ channels: [new Float32Array([0.5, -0.25, 1])], volume: 1 }], 1);
    closeTo(left, [0.5, -0.25, 1]);
    closeTo(right, [0.5, -0.25, 1]);
  });
});
