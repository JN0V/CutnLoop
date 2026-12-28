import { beforeEach, describe, expect, it, vi } from 'vitest';

// The Loop Station page's exported file against what its Play button
// sounds, from Play's first sample, when the first pad left was itself
// recorded over another. Driven as LooperPage.test.ts does: no DOM, the
// page called as a function, the audio clock and the export faked.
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
import { Button } from '../../../components/ui/Button';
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

const hasText = (node: unknown, text: string): boolean =>
  node === text ||
  (Array.isArray(node) && node.some((n) => hasText(n, text))) ||
  (!!node && typeof node === 'object' && 'props' in node && hasText((node as El).props.children, text));

// The left and right samples Play sounds from its first sample, for
// `length` samples: the page's Play button pressed with no loop playing,
// each source read from the offset the page starts it at, looped. One
// render: the page's refs (its audio context, its clock) live in it.
function playMix(length: number): [number[], number[]] {
  const play = findAll(LooperPage(), Button).find((el) => hasText(el.props.children, 'common.play'))!;
  (play.props.onClick as () => void)();
  const ctx = contexts[contexts.length - 1];

  const left = new Array<number>(length).fill(0);
  const right = new Array<number>(length).fill(0);
  for (const source of ctx.sources) {
    const buffer = source.buffer!;
    const call = source.start.mock.calls[0] as number[];
    const offset = Math.round((call[1] ?? 0) * buffer.sampleRate);
    const l = buffer.getChannelData(0);
    const r = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : l;
    for (let i = 0; i < length; i++) {
      const j = (offset + i) % buffer.length;
      left[i] += l[j];
      right[i] += r[j];
    }
  }
  return [left, right];
}

async function exportMix(): Promise<[number[], number[]]> {
  const [dialog] = findAll(LooperPage(), ExportDialog);
  const onExport = dialog.props.onExport as (name: string, format: ExportFormat) => Promise<void>;
  await onExport('mix', 'wav');
  const calls = vi.mocked(exportAudioBuffer).mock.calls;
  const mix = calls[calls.length - 1][0];
  return [Array.from(mix.getChannelData(0)), Array.from(mix.getChannelData(1))];
}

// An 8-sample (2 s) loop on the left only: 1..8.
const leftLoop = () => fakeBuffer([Float32Array.from([1, 2, 3, 4, 5, 6, 7, 8]), new Float32Array(8)]);
// An 8-sample (2 s) loop on the right only: 101..108.
const rightLoop = () => fakeBuffer([new Float32Array(8), Float32Array.from([101, 102, 103, 104, 105, 106, 107, 108])]);

beforeEach(() => {
  contexts.length = 0;
  vi.stubGlobal('AudioContext', FakeAudioContext);
  vi.mocked(exportAudioBuffer).mockClear();
  useLooperStore.getState().clearAllPads();
  useLooperStore.setState({ masterVolume: 1, tempo: 120, bars: 2 });
});

describe('Loop Station page: the exported file starts where Play starts', () => {
  it('starts a loop left alone after being recorded over another at its first sample', async () => {
    const store = useLooperStore.getState();
    // Pad 1 recorded in silence, pad 2 recorded 0.75 s (3 samples) into
    // it, then pad 1 cleared: pad 2 alone, its phase 0.75.
    store.setPadBuffer(0, leftLoop(), 0);
    store.setPadBuffer(1, rightLoop(), 0.75);
    useLooperStore.getState().clearPad(0);

    const [left, right] = await exportMix();

    expect(right).toEqual([101, 102, 103, 104, 105, 106, 107, 108]);
    expect(left).toEqual(new Array(8).fill(0));
    expect([left, right]).toEqual(playMix(8));
  });

  it('starts at the first sample of pad 1 when pad 1 was recorded over pad 3', async () => {
    const store = useLooperStore.getState();
    // Pad 3 recorded in silence, pad 1 recorded 0.75 s (3 samples) into it.
    store.setPadBuffer(2, rightLoop(), 0);
    store.setPadBuffer(0, leftLoop(), 0.75);

    const [left, right] = await exportMix();

    // Play starts pad 1 from its beginning and pad 3 3 samples in.
    expect(left).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(right).toEqual([104, 105, 106, 107, 108, 101, 102, 103]);
    expect([left, right]).toEqual(playMix(8));
  });

  it('matches Play with three pads of different phases', async () => {
    const store = useLooperStore.getState();
    store.setPadBuffer(1, leftLoop(), 0.5);
    store.setPadBuffer(2, rightLoop(), 1.25);
    store.setPadBuffer(3, fakeBuffer([Float32Array.from([1000, 2000, 3000, 4000])]), 0.25);

    const mix = await exportMix();

    // Play starts pad 2 from its beginning, pad 4 0.25 s (1 sample) in.
    expect(mix[0][0]).toBe(1 + 2000);
    expect(mix).toEqual(playMix(8));
  });
});
