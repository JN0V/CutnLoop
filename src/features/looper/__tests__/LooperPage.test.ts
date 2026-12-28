import { beforeEach, describe, expect, it, vi } from 'vitest';

// The Loop Station page, driven as its user does: its pads tapped, its
// Export dialog's export run. The project has no DOM, so the page is
// called once as a function: React's hooks become plain values (one
// render, so its refs keep the clock between taps), the store's hook
// reads the real store, and the audio clock and the file export are
// fakes that record what the page asks of them.
vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react')>();
  const hooks = {
    useState: (init: unknown) => [typeof init === 'function' ? (init as () => unknown)() : init, () => {}],
    useRef: (current: unknown) => ({ current }),
    useCallback: (fn: unknown) => fn,
    useEffect: () => {},
  };
  return { ...actual, ...hooks, default: { ...actual, ...hooks } };
});

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock('../../../stores/looperStore', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../stores/looperStore')>();
  const hook = Object.assign(() => actual.useLooperStore.getState(), actual.useLooperStore);
  return { ...actual, useLooperStore: hook };
});

vi.mock('../../../services/audioExporter', () => ({
  exportAudioBuffer: vi.fn(async () => {}),
}));

import { LooperPage } from '../LooperPage';
import { LoopPad } from '../LoopPad';
import { ExportDialog } from '../../../components/ui/ExportDialog';
import { useLooperStore } from '../../../stores/looperStore';
import { exportAudioBuffer, type ExportFormat } from '../../../services/audioExporter';

// Samples a second, low so a loop is a few samples long.
const SR = 4;

function fakeBuffer(channels: Float32Array[], sampleRate = SR): AudioBuffer {
  return {
    numberOfChannels: channels.length,
    length: channels[0].length,
    sampleRate,
    duration: channels[0].length / sampleRate,
    getChannelData: (c: number) => channels[c],
  } as unknown as AudioBuffer;
}

type FakeSource = {
  buffer: AudioBuffer | null;
  loop: boolean;
  connect: () => void;
  stop: () => void;
  start: ReturnType<typeof vi.fn>;
};

const contexts: FakeAudioContext[] = [];

class FakeAudioContext {
  currentTime = 0;
  sampleRate = SR;
  state = 'running';
  destination = {};
  sources: FakeSource[] = [];
  constructor() {
    contexts.push(this);
  }
  createGain() {
    return { gain: { value: 1 }, connect: () => {} };
  }
  createBufferSource(): FakeSource {
    const source: FakeSource = { buffer: null, loop: false, connect: () => {}, stop: () => {}, start: vi.fn() };
    this.sources.push(source);
    return source;
  }
  createBuffer(channels: number, length: number, sampleRate: number): AudioBuffer {
    return fakeBuffer(Array.from({ length: channels }, () => new Float32Array(length)), sampleRate);
  }
  async resume() {}
  async close() {}
}

type El = { type: unknown; props: Record<string, unknown> };

// Every element of the page's tree of the given component.
function findAll(node: unknown, type: unknown, out: El[] = []): El[] {
  if (Array.isArray(node)) {
    node.forEach((n) => findAll(n, type, out));
    return out;
  }
  if (node && typeof node === 'object' && 'props' in node) {
    const el = node as El;
    if (el.type === type) out.push(el);
    findAll(el.props.children, type, out);
  }
  return out;
}

// The left and right samples of the file the page exports, through its
// Export dialog.
async function exportMix(): Promise<[Float32Array, Float32Array]> {
  const [dialog] = findAll(LooperPage(), ExportDialog);
  const onExport = dialog.props.onExport as (name: string, format: ExportFormat) => Promise<void>;
  await onExport('mix', 'wav');
  const calls = vi.mocked(exportAudioBuffer).mock.calls;
  const mix = calls[calls.length - 1][0];
  return [mix.getChannelData(0), mix.getChannelData(1)];
}

// An 8-sample (2 s) loop on the left only: 1..8, its position plus 1.
const leftLoop = () => fakeBuffer([Float32Array.from([1, 2, 3, 4, 5, 6, 7, 8]), new Float32Array(8)]);
// An 8-sample (2 s) loop on the right only: 101..108, its position plus 101.
const rightLoop = () => fakeBuffer([new Float32Array(8), Float32Array.from([101, 102, 103, 104, 105, 106, 107, 108])]);

beforeEach(() => {
  contexts.length = 0;
  vi.stubGlobal('AudioContext', FakeAudioContext);
  vi.mocked(exportAudioBuffer).mockClear();
  useLooperStore.getState().clearAllPads();
  useLooperStore.setState({ masterVolume: 1, tempo: 120, bars: 2 });
});

describe('Loop Station page: the exported mix', () => {
  // the file matches what Play gives
  // Given pad 1 (shown "1", a 2 s loop, 8 samples, on the left only)
  //   recorded in silence, and pad 3 (shown "3", 2 s, on the right
  //   only) recorded over it, its recording begun 0.75 s (3 samples)
  //   into pad 1's loop: its phase 0.75 in the store.
  // When I export the mix from the Export dialog
  // Then in the file pad 3 falls where Play puts it against pad 1: at
  //   every sample, pad 3 is 3 samples behind pad 1, wrapped round its
  //   loop (pad 1 at 3 has pad 3 at 0; pad 1 at 0 has pad 3 at 5).
  // Clauses: pad 3 recorded over pad 1 (phase 0.75 set through the
  //   store's setPadBuffer); part of the way (3 of 8 samples, not 0);
  //   the same place as on Play (each sample's pair checked: today's
  //   file has pad 3 at pad 1's position, 0 behind, and fails); wrapped
  //   as Play loops it (pad 1 at 0 with pad 3 at 5, failing on a file
  //   that leaves pad 3 silent before its first entry); the whole of
  //   pad 1's loop in the file (all 8 of its positions). Where the file
  //   starts is left free: only pad 3 against pad 1 is checked.
  // Cheapest wrong change: shifting pad 3 the other way (3 ahead) fails
  //   every pair.
  it('places a loop recorded 0.75 s into another where Play puts it', async () => {
    const store = useLooperStore.getState();
    store.setPadBuffer(0, leftLoop(), 0);
    store.setPadBuffer(2, rightLoop(), 0.75);

    const [left, right] = await exportMix();

    const pairs = Array.from(left, (v, i) => [v - 1, right[i] - 101]);
    expect(pairs).toEqual(pairs.map(([k]) => [k, (k - 3 + 8) % 8]));
    expect(new Set(pairs.map(([k]) => k))).toEqual(new Set([0, 1, 2, 3, 4, 5, 6, 7]));
  });

  // loops recorded from the start stay as they are
  // Given pads 1 and 2 (2 s each, pad 1 on the left, pad 2 on the
  //   right), both recorded in silence: both start at the beginning
  //   on Play (phase 0).
  // When I export the mix from the Export dialog
  // Then both start at the beginning of the file, as today: the left
  //   is 1..8 and the right 101..108, sample for sample.
  // Clauses: pad 1 from its first sample at the file's first (left);
  //   pad 2 likewise (right); 8 samples long. A fix that shifts a loop
  //   with no phase fails on sample 0.
  // Kept as today.
  it('keeps two loops recorded from the start at the beginning of the file', async () => {
    const store = useLooperStore.getState();
    store.setPadBuffer(0, leftLoop(), 0);
    store.setPadBuffer(1, rightLoop(), 0);

    const [left, right] = await exportMix();

    expect(Array.from(left)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(Array.from(right)).toEqual([101, 102, 103, 104, 105, 106, 107, 108]);
  });
});

describe('Loop Station page: a pad tapped while another plays', () => {
  // a loop started late joins in time on the page
  // Given pad 1 (a 2 s loop) tapped at 18.506 on the audio clock and
  //   playing, pad 2 an 8 s loop recorded in silence (phase 0)
  // When I tap pad 2 at 21.226, 2.72 s into pad 1's playing
  // Then pad 2 sounds at once (started at a time no later than now)
  //   from 2.72 s into itself, which keeps both loops together.
  // Clauses: pad 1 tapped first and playing (its play handler run
  //   first, on the same page); pad 2 8 s long, so 2.72 is its own
  //   place, failing if wrapped by pad 1's 2 s (0.72); its source's
  //   start offset 2.72 (failing on the page's old start(), which
  //   starts it from its beginning: offset 0); at once (start time
  //   at or before now, failing on a wait for the next bar).
  // Cheapest wrong change: source.start() as before gives offset 0.
  // Kept as today, as a guard of the page's own start of a loop.
  it('starts an 8 s pad tapped 2.72 s into a 2 s loop at once, 2.72 s into itself', () => {
    const store = useLooperStore.getState();
    store.setPadBuffer(0, fakeBuffer([new Float32Array(2 * SR)]), 0);
    store.setPadBuffer(1, fakeBuffer([new Float32Array(8 * SR)]), 0);

    const pads = findAll(LooperPage(), LoopPad);
    const padOf = (id: number) => pads.find((el) => (el.props.pad as { id: number }).id === id)!;

    (padOf(0).props.onPlay as () => void)();
    const ctx = contexts[0];
    // The page's first tap made the clock: set its time back to the tap.
    ctx.currentTime = 18.506;
    ctx.sources.length = 0;
    contexts.length = 0;
    // Replay pad 1's tap at 18.506 on a fresh page, then tap pad 2.
    const page = LooperPage();
    const fresh = findAll(page, LoopPad);
    const freshPad = (id: number) => fresh.find((el) => (el.props.pad as { id: number }).id === id)!;
    (freshPad(0).props.onPlay as () => void)();
    const clock = contexts[0];
    clock.currentTime = 18.506;
    // The context is made on the first tap at time 0: tap pad 1 again
    // at 18.506 so its clock zero is 18.506 (a pad tapped again while
    // it alone plays restarts the clock from it).
    (freshPad(0).props.onPlay as () => void)();
    clock.currentTime = 21.226;

    (freshPad(1).props.onPlay as () => void)();

    const padTwo = clock.sources.filter((s) => s.buffer?.duration === 8);
    expect(padTwo).toHaveLength(1);
    const [when = 0, offset = 0] = padTwo[0].start.mock.calls[0] as number[];
    expect(offset).toBeCloseTo(2.72, 3);
    expect(when).toBeLessThanOrEqual(21.226);
  });
});
